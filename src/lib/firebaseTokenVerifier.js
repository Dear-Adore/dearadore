import { firebaseConfig } from './firebaseConfig.js';

const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const DEFAULT_PROJECT_ID = firebaseConfig.projectId || 'dearadoredb';
const CLOCK_SKEW_SECONDS = 60;
const DEFAULT_JWKS_TTL_MS = 300_000;
const MIN_KEY_ROTATION_REFETCH_INTERVAL_MS = 30_000;

let jwksCache = null;
let inFlightJwksPromise = null;

/**
 * Clears the cached Google securetoken JWKS keys (primarily for unit tests).
 */
export function clearJwksCache() {
  jwksCache = null;
  inFlightJwksPromise = null;
}

function base64UrlDecodeToBytes(input) {
  if (typeof input !== 'string' || !input) {
    throw new Error('Empty base64url segment');
  }

  if (!/^[A-Za-z0-9_-]+$/.test(input)) {
    throw new Error('Invalid base64url characters');
  }

  const padLen = (4 - (input.length % 4)) % 4;
  if (padLen === 3) {
    throw new Error('Invalid base64url length');
  }

  const base64 = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }

  return bytes;
}

function decodeJsonSegment(segment) {
  const bytes = base64UrlDecodeToBytes(segment);
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const parsed = JSON.parse(text);

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('JWT segment must be a JSON object');
  }

  return parsed;
}

function parseCacheControlMaxAgeMs(cacheControlHeader) {
  if (!cacheControlHeader || typeof cacheControlHeader !== 'string') {
    return DEFAULT_JWKS_TTL_MS;
  }

  if (/\bno-store\b/i.test(cacheControlHeader)) {
    return 0;
  }

  const match = cacheControlHeader.match(/(?:^|,)\s*max-age\s*=\s*(\d+)/i);
  if (!match) {
    return DEFAULT_JWKS_TTL_MS;
  }

  return Number(match[1]) * 1000;
}

async function importRsaVerifyKey(jwk) {
  if (!jwk || jwk.kty !== 'RSA' || typeof jwk.kid !== 'string' || !jwk.kid || !jwk.n || !jwk.e) {
    return null;
  }

  if (jwk.alg && jwk.alg !== 'RS256') {
    return null;
  }

  if (jwk.use && jwk.use !== 'sig') {
    return null;
  }

  return crypto.subtle.importKey(
    'jwk',
    {
      kty: 'RSA',
      n: jwk.n,
      e: jwk.e,
      alg: 'RS256',
      ext: true,
      key_ops: ['verify'],
    },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
}

async function fetchAndCacheJwks(jwksUrl) {
  const response = await fetch(jwksUrl, {
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch Firebase JWKS (${response.status})`);
  }

  const data = await response.json();
  if (!data || !Array.isArray(data.keys)) {
    throw new Error('Firebase JWKS response missing keys array');
  }

  const keysByKid = new Map();

  for (const jwk of data.keys) {
    try {
      const cryptoKey = await importRsaVerifyKey(jwk);
      if (cryptoKey) {
        keysByKid.set(jwk.kid, cryptoKey);
      }
    } catch {
      // Skip malformed JWK entries rather than failing valid keys
    }
  }

  const fetchedAtMs = Date.now();
  const ttlMs = parseCacheControlMaxAgeMs(response.headers?.get?.('cache-control'));
  jwksCache = {
    jwksUrl,
    keysByKid,
    fetchedAtMs,
    expiresAtMs: fetchedAtMs + ttlMs,
  };

  return jwksCache;
}

async function getJwksCryptoKey(kid, jwksUrl) {
  const nowMs = Date.now();

  if (jwksCache && jwksCache.jwksUrl === jwksUrl && nowMs < jwksCache.expiresAtMs) {
    const cachedKey = jwksCache.keysByKid.get(kid);
    if (cachedKey) {
      return cachedKey;
    }

    // Allow forced refresh for key rotation if the last fetch wasn't recent
    if (nowMs - jwksCache.fetchedAtMs < MIN_KEY_ROTATION_REFETCH_INTERVAL_MS) {
      return null;
    }
  }

  if (!inFlightJwksPromise) {
    inFlightJwksPromise = fetchAndCacheJwks(jwksUrl).finally(() => {
      inFlightJwksPromise = null;
    });
  }

  const freshCache = await inFlightJwksPromise;
  return freshCache.keysByKid.get(kid) || null;
}

/**
 * Verifies a Firebase Auth ID token using WebCrypto RS256 and Google's public JWKS.
 * Returns `{ id, email }` when valid, or `null` when missing/invalid/expired.
 */
export async function verifyFirebaseIdToken(token, options = {}) {
  if (typeof token !== 'string' || !token) {
    return null;
  }

  try {
    const parts = token.split('.');
    if (parts.length !== 3) {
      return null;
    }

    const [headerB64, payloadB64, signatureB64] = parts;
    const header = decodeJsonSegment(headerB64);
    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
      return null;
    }

    const payload = decodeJsonSegment(payloadB64);
    const projectId = options.projectId || DEFAULT_PROJECT_ID;
    const expectedIss = `https://securetoken.google.com/${projectId}`;

    if (payload.aud !== projectId || payload.iss !== expectedIss) {
      return null;
    }

    if (typeof payload.sub !== 'string' || !payload.sub.trim()) {
      return null;
    }

    const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1000);
    const exp = payload.exp;
    const iat = payload.iat;

    if (typeof exp !== 'number' || !Number.isFinite(exp)) {
      return null;
    }

    if (typeof iat !== 'number' || !Number.isFinite(iat)) {
      return null;
    }

    // Allow 60s clock skew tolerance between Google Auth and Cloudflare Workers
    if (exp <= nowSeconds - CLOCK_SKEW_SECONDS) {
      return null;
    }

    if (iat > nowSeconds + CLOCK_SKEW_SECONDS) {
      return null;
    }

    const jwksUrl = options.jwksUrl || JWKS_URL;
    const verifyKey = await getJwksCryptoKey(header.kid, jwksUrl);
    if (!verifyKey) {
      return null;
    }

    const signatureBytes = base64UrlDecodeToBytes(signatureB64);
    const signingInputBytes = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
    const isValidSignature = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      verifyKey,
      signatureBytes,
      signingInputBytes
    );

    if (!isValidSignature) {
      return null;
    }

    return {
      id: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : '',
    };
  } catch (err) {
    if (err?.message?.startsWith('Failed to fetch Firebase JWKS')) {
      console.error('Firebase JWKS fetch error:', err.message);
    }

    return null;
  }
}
