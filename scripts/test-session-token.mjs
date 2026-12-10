import assert from 'node:assert/strict';
import { verifyFirebaseIdToken, clearJwksCache } from '../src/lib/firebaseTokenVerifier.js';

const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const PROJECT_ID = 'dearadoredb';
const ISSUER = `https://securetoken.google.com/${PROJECT_ID}`;

function base64UrlEncode(input) {
  const bytes =
    typeof input === 'string'
      ? new TextEncoder().encode(input)
      : input instanceof Uint8Array
        ? input
        : new Uint8Array(input);

  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }

  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function generateDummyRsaKeyPair(kid) {
  const keyPair = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify']
  );

  const exportedPub = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
  return {
    kid,
    privateKey: keyPair.privateKey,
    publicJwk: {
      kty: exportedPub.kty,
      n: exportedPub.n,
      e: exportedPub.e,
      alg: 'RS256',
      use: 'sig',
      kid,
    },
  };
}

async function signJwt(header, payload, privateKey) {
  const headerB64 = base64UrlEncode(JSON.stringify(header));
  const payloadB64 = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${headerB64}.${payloadB64}`;

  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    privateKey,
    new TextEncoder().encode(signingInput)
  );

  return `${signingInput}.${base64UrlEncode(signature)}`;
}

async function runTests() {
  const primaryKey = await generateDummyRsaKeyPair('dummy-kid-1');
  const attackerKey = await generateDummyRsaKeyPair('dummy-kid-1');

  const nowSeconds = 1791000000;
  const originalFetch = globalThis.fetch;
  let jwksFetchCount = 0;
  let cacheControlHeader = 'public, max-age=3600, must-revalidate';

  globalThis.fetch = async (url) => {
    if (String(url) !== JWKS_URL) {
      throw new Error(`Unexpected fetch URL in unit test: ${url}`);
    }

    jwksFetchCount += 1;
    return new Response(JSON.stringify({ keys: [primaryKey.publicJwk] }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': cacheControlHeader,
      },
    });
  };

  try {
    clearJwksCache();

    // 1. Token valid -> mengembalikan { id: sub, email }
    const validToken = await signJwt(
      { alg: 'RS256', typ: 'JWT', kid: primaryKey.kid },
      {
        aud: PROJECT_ID,
        iss: ISSUER,
        sub: 'uid-admin-123',
        email: 'admin@dearadore.site',
        iat: nowSeconds - 30,
        exp: nowSeconds + 3600,
      },
      primaryKey.privateKey
    );

    const verified = await verifyFirebaseIdToken(validToken, { nowSeconds });
    assert.deepEqual(verified, {
      id: 'uid-admin-123',
      email: 'admin@dearadore.site',
    });
    assert.equal(jwksFetchCount, 1, 'JWKS should be fetched once');

    // 2. Cache-Control max-age prevents redundant JWKS fetches
    const verifiedAgain = await verifyFirebaseIdToken(validToken, { nowSeconds });
    assert.deepEqual(verifiedAgain, {
      id: 'uid-admin-123',
      email: 'admin@dearadore.site',
    });
    assert.equal(jwksFetchCount, 1, 'JWKS should be served from cache within max-age');

    // 3. Signature salah (ditandatangani kunci RSA lain & payload dimodifikasi)
    const wrongSigToken = await signJwt(
      { alg: 'RS256', typ: 'JWT', kid: primaryKey.kid },
      {
        aud: PROJECT_ID,
        iss: ISSUER,
        sub: 'uid-admin-123',
        email: 'admin@dearadore.site',
        iat: nowSeconds - 30,
        exp: nowSeconds + 3600,
      },
      attackerKey.privateKey
    );
    assert.equal(await verifyFirebaseIdToken(wrongSigToken, { nowSeconds }), null);

    const [h, , s] = validToken.split('.');
    const tamperedPayload = base64UrlEncode(
      JSON.stringify({
        aud: PROJECT_ID,
        iss: ISSUER,
        sub: 'uid-impersonated',
        email: 'impersonator@dearadore.site',
        iat: nowSeconds - 30,
        exp: nowSeconds + 3600,
      })
    );
    assert.equal(await verifyFirebaseIdToken(`${h}.${tamperedPayload}.${s}`, { nowSeconds }), null);

    // 4. aud salah
    const wrongAudToken = await signJwt(
      { alg: 'RS256', typ: 'JWT', kid: primaryKey.kid },
      {
        aud: 'wrong-firebase-project',
        iss: ISSUER,
        sub: 'uid-admin-123',
        email: 'admin@dearadore.site',
        iat: nowSeconds - 30,
        exp: nowSeconds + 3600,
      },
      primaryKey.privateKey
    );
    assert.equal(await verifyFirebaseIdToken(wrongAudToken, { nowSeconds }), null);

    // 5. iss salah
    const wrongIssToken = await signJwt(
      { alg: 'RS256', typ: 'JWT', kid: primaryKey.kid },
      {
        aud: PROJECT_ID,
        iss: 'https://securetoken.google.com/wrong-project',
        sub: 'uid-admin-123',
        email: 'admin@dearadore.site',
        iat: nowSeconds - 30,
        exp: nowSeconds + 3600,
      },
      primaryKey.privateKey
    );
    assert.equal(await verifyFirebaseIdToken(wrongIssToken, { nowSeconds }), null);

    // 6. Expired (melewati toleransi 60s) & dalam toleransi 60s
    const expiredToken = await signJwt(
      { alg: 'RS256', typ: 'JWT', kid: primaryKey.kid },
      {
        aud: PROJECT_ID,
        iss: ISSUER,
        sub: 'uid-admin-123',
        email: 'admin@dearadore.site',
        iat: nowSeconds - 3600,
        exp: nowSeconds - 120,
      },
      primaryKey.privateKey
    );
    assert.equal(await verifyFirebaseIdToken(expiredToken, { nowSeconds }), null);

    const withinToleranceToken = await signJwt(
      { alg: 'RS256', typ: 'JWT', kid: primaryKey.kid },
      {
        aud: PROJECT_ID,
        iss: ISSUER,
        sub: 'uid-admin-123',
        email: 'admin@dearadore.site',
        iat: nowSeconds - 3600,
        exp: nowSeconds - 30,
      },
      primaryKey.privateKey
    );
    assert.deepEqual(await verifyFirebaseIdToken(withinToleranceToken, { nowSeconds }), {
      id: 'uid-admin-123',
      email: 'admin@dearadore.site',
    });

    // 7. iat terlalu jauh di masa depan & sub kosong
    const futureIatToken = await signJwt(
      { alg: 'RS256', typ: 'JWT', kid: primaryKey.kid },
      {
        aud: PROJECT_ID,
        iss: ISSUER,
        sub: 'uid-admin-123',
        email: 'admin@dearadore.site',
        iat: nowSeconds + 120,
        exp: nowSeconds + 3600,
      },
      primaryKey.privateKey
    );
    assert.equal(await verifyFirebaseIdToken(futureIatToken, { nowSeconds }), null);

    const emptySubToken = await signJwt(
      { alg: 'RS256', typ: 'JWT', kid: primaryKey.kid },
      {
        aud: PROJECT_ID,
        iss: ISSUER,
        sub: '   ',
        email: 'admin@dearadore.site',
        iat: nowSeconds - 30,
        exp: nowSeconds + 3600,
      },
      primaryKey.privateKey
    );
    assert.equal(await verifyFirebaseIdToken(emptySubToken, { nowSeconds }), null);

    // 8. Header alg/kid invalid & token rusak
    const wrongAlgToken = await signJwt(
      { alg: 'HS256', typ: 'JWT', kid: primaryKey.kid },
      {
        aud: PROJECT_ID,
        iss: ISSUER,
        sub: 'uid-admin-123',
        iat: nowSeconds - 30,
        exp: nowSeconds + 3600,
      },
      primaryKey.privateKey
    );
    assert.equal(await verifyFirebaseIdToken(wrongAlgToken, { nowSeconds }), null);

    const unknownKidToken = await signJwt(
      { alg: 'RS256', typ: 'JWT', kid: 'unknown-kid' },
      {
        aud: PROJECT_ID,
        iss: ISSUER,
        sub: 'uid-admin-123',
        iat: nowSeconds - 30,
        exp: nowSeconds + 3600,
      },
      primaryKey.privateKey
    );
    assert.equal(await verifyFirebaseIdToken(unknownKidToken, { nowSeconds }), null);
    assert.equal(await verifyFirebaseIdToken('not-a-jwt', { nowSeconds }), null);
    assert.equal(await verifyFirebaseIdToken('', { nowSeconds }), null);
    assert.equal(await verifyFirebaseIdToken(null, { nowSeconds }), null);

    // 9. Cache-Control max-age=0 triggers refetch on subsequent verification
    clearJwksCache();
    cacheControlHeader = 'public, max-age=0';
    const prevCount = jwksFetchCount;
    await verifyFirebaseIdToken(validToken, { nowSeconds });
    await verifyFirebaseIdToken(validToken, { nowSeconds });
    assert.equal(jwksFetchCount, prevCount + 2, 'max-age=0 should not cache JWKS');
  } finally {
    globalThis.fetch = originalFetch;
    clearJwksCache();
  }

  console.log('ALL session token verifier unit tests passed!');
}

await runTests();
