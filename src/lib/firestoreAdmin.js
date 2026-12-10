import 'server-only';
import { firebaseConfig } from './firebaseConfig.js';

const FIRESTORE_SCOPE = 'https://www.googleapis.com/auth/datastore';
const DEFAULT_TOKEN_URI = 'https://oauth2.googleapis.com/token';
const TOKEN_REFRESH_MARGIN_SECONDS = 60;
const TRANSFORM_SYMBOL = Symbol.for('dearadore.firestoreAdmin.transform');

const FILTER_OP_MAP = {
  '==': 'EQUAL',
  '!=': 'NOT_EQUAL',
  '<': 'LESS_THAN',
  '<=': 'LESS_THAN_OR_EQUAL',
  '>': 'GREATER_THAN',
  '>=': 'GREATER_THAN_OR_EQUAL',
  in: 'IN',
  'not-in': 'NOT_IN',
  'array-contains': 'ARRAY_CONTAINS',
  'array-contains-any': 'ARRAY_CONTAINS_ANY',
};

let cachedToken = null;
let inFlightTokenPromise = null;

/**
 * Clears the in-memory OAuth2 access token cache (primarily for unit tests).
 */
export function clearTokenCache() {
  cachedToken = null;
  inFlightTokenPromise = null;
}

/**
 * Parses and validates the Firebase service account JSON from `FIREBASE_SERVICE_ACCOUNT`.
 * Fails loudly when missing so the server never silently falls back to unauthenticated access.
 */
export function getServiceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw || !String(raw).trim()) {
    throw new Error(
      'FIREBASE_SERVICE_ACCOUNT is not configured. Set the Firebase service account JSON secret before accessing Firestore on the server.'
    );
  }

  let parsed;
  try {
    parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch (error) {
    throw new Error(`FIREBASE_SERVICE_ACCOUNT contains invalid JSON: ${error.message}`);
  }

  if (!parsed || typeof parsed !== 'object' || !parsed.client_email || !parsed.private_key) {
    throw new Error(
      'FIREBASE_SERVICE_ACCOUNT is missing required fields (client_email, private_key).'
    );
  }

  return {
    projectId: parsed.project_id || firebaseConfig.projectId,
    clientEmail: String(parsed.client_email),
    privateKey: String(parsed.private_key).replace(/\\n/g, '\n'),
    tokenUri: parsed.token_uri || DEFAULT_TOKEN_URI,
  };
}

function bytesToBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function base64UrlEncode(input) {
  const bytes =
    typeof input === 'string'
      ? new TextEncoder().encode(input)
      : input instanceof Uint8Array
        ? input
        : new Uint8Array(input);

  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function pemToArrayBuffer(pem) {
  const cleaned = String(pem)
    .replace(/-----BEGIN [^-]+-----/g, '')
    .replace(/-----END [^-]+-----/g, '')
    .replace(/\s+/g, '');

  if (!cleaned) {
    throw new Error('Service account private_key is empty or malformed.');
  }

  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Signs a Google OAuth2 service-account JWT using RS256 and WebCrypto (`crypto.subtle`).
 */
export async function createServiceAccountJwt(serviceAccount, options = {}) {
  const iat = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  const exp = iat + (options.expiresInSeconds ?? 3600);
  const tokenUri = serviceAccount.tokenUri || serviceAccount.token_uri || DEFAULT_TOKEN_URI;
  const clientEmail = serviceAccount.clientEmail || serviceAccount.client_email;
  const privateKeyPem = String(serviceAccount.privateKey || serviceAccount.private_key || '').replace(
    /\\n/g,
    '\n'
  );

  if (!clientEmail || !privateKeyPem) {
    throw new Error('Service account must include client_email and private_key to sign a JWT.');
  }

  const header = { alg: 'RS256', typ: 'JWT' };
  const payload = {
    iss: clientEmail,
    scope: options.scope || FIRESTORE_SCOPE,
    aud: tokenUri,
    iat,
    exp,
  };

  const signingInput = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(JSON.stringify(payload))}`;

  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(privateKeyPem),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    new TextEncoder().encode(signingInput)
  );

  return `${signingInput}.${base64UrlEncode(signature)}`;
}

async function fetchAccessToken(serviceAccount) {
  const jwt = await createServiceAccountJwt(serviceAccount);
  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion: jwt,
  }).toString();

  const response = await fetch(serviceAccount.tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(`Google OAuth2 token exchange failed (${response.status}): ${errorText}`);
  }

  const data = await response.json();
  if (!data?.access_token) {
    throw new Error('Google OAuth2 token response did not include access_token.');
  }

  const ttlSeconds = Math.max(0, (Number(data.expires_in) || 3600) - TOKEN_REFRESH_MARGIN_SECONDS);
  const cacheKey = `${serviceAccount.projectId}:${serviceAccount.clientEmail}`;
  cachedToken = {
    accessToken: data.access_token,
    expiresAt: Date.now() + ttlSeconds * 1000,
    cacheKey,
  };

  return data.access_token;
}

/**
 * Returns a cached OAuth2 access token for Firestore REST v1, refreshing when expired.
 */
export async function getAccessToken() {
  const serviceAccount = getServiceAccount();
  const cacheKey = `${serviceAccount.projectId}:${serviceAccount.clientEmail}`;

  if (cachedToken && cachedToken.cacheKey === cacheKey && Date.now() < cachedToken.expiresAt) {
    return { accessToken: cachedToken.accessToken, projectId: serviceAccount.projectId };
  }

  if (!inFlightTokenPromise) {
    inFlightTokenPromise = fetchAccessToken(serviceAccount).finally(() => {
      inFlightTokenPromise = null;
    });
  }

  const accessToken = await inFlightTokenPromise;
  return { accessToken, projectId: serviceAccount.projectId };
}

function isTransformSentinel(value) {
  return Boolean(value && typeof value === 'object' && value[TRANSFORM_SYMBOL]);
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object') return false;
  if (Array.isArray(value) || value instanceof Date || value instanceof Uint8Array) return false;
  if (isTransformSentinel(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Encodes a JS value into a Firestore REST v1 `Value` object.
 */
export function encodeValue(value) {
  if (isTransformSentinel(value)) {
    throw new Error('FieldValue transforms cannot be encoded directly as a static Firestore Value.');
  }
  if (value === null || value === undefined) {
    return { nullValue: null };
  }
  if (typeof value === 'boolean') {
    return { booleanValue: value };
  }
  if (typeof value === 'number') {
    if (Number.isNaN(value)) return { doubleValue: 'NaN' };
    if (value === Infinity) return { doubleValue: 'Infinity' };
    if (value === -Infinity) return { doubleValue: '-Infinity' };
    if (Number.isInteger(value) && Number.isSafeInteger(value)) {
      return { integerValue: String(value) };
    }
    return { doubleValue: value };
  }
  if (typeof value === 'string') {
    return { stringValue: value };
  }
  if (value instanceof Date) {
    return { timestampValue: value.toISOString() };
  }
  if (value instanceof Uint8Array) {
    return { bytesValue: bytesToBase64(value) };
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return { arrayValue: {} };
    }
    return {
      arrayValue: {
        values: value.map((item) => encodeValue(item === undefined ? null : item)),
      },
    };
  }
  if (typeof value === 'object') {
    return { mapValue: { fields: encodeFields(value) } };
  }
  throw new Error(`Unsupported Firestore value type: ${typeof value}`);
}

/**
 * Encodes a plain JS object into a Firestore REST v1 `fields` map, omitting `undefined` keys.
 */
export function encodeFields(obj) {
  if (!obj || typeof obj !== 'object') return {};
  const fields = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val === undefined) continue;
    fields[key] = encodeValue(val);
  }
  return fields;
}

/**
 * Decodes a Firestore REST v1 `Value` object into plain JS data.
 * Timestamps are serialized as ISO-8601 strings to match prior client/server output.
 */
export function decodeValue(value) {
  if (value == null || typeof value !== 'object') return null;
  if ('nullValue' in value) return null;
  if ('stringValue' in value) return value.stringValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('booleanValue' in value) return Boolean(value.booleanValue);
  if ('timestampValue' in value) {
    const ms = Date.parse(value.timestampValue);
    return Number.isNaN(ms) ? value.timestampValue : new Date(ms).toISOString();
  }
  if ('arrayValue' in value) {
    const values = value.arrayValue?.values;
    return Array.isArray(values) ? values.map(decodeValue) : [];
  }
  if ('mapValue' in value) {
    return decodeFields(value.mapValue?.fields);
  }
  if ('referenceValue' in value) return value.referenceValue;
  if ('geoPointValue' in value) return value.geoPointValue;
  if ('bytesValue' in value) return value.bytesValue;
  return null;
}

export function decodeFields(fields) {
  if (!fields || typeof fields !== 'object') return {};
  const result = {};
  for (const [key, val] of Object.entries(fields)) {
    result[key] = decodeValue(val);
  }
  return result;
}

export function decodeDocument(document) {
  if (!document) return null;
  const docId = document.name ? document.name.split('/').pop() : undefined;
  const decoded = decodeFields(document.fields);
  return docId ? { id: docId, ...decoded } : decoded;
}

// Sentinel helpers
export function serverTimestamp() {
  return { [TRANSFORM_SYMBOL]: { setToServerValue: 'REQUEST_TIME' } };
}

export function increment(n) {
  const num = Number(n);
  if (!Number.isFinite(num)) {
    throw new Error('increment() requires a finite number.');
  }
  return { [TRANSFORM_SYMBOL]: { increment: encodeValue(num) } };
}

export function arrayUnion(...elements) {
  return {
    [TRANSFORM_SYMBOL]: {
      appendMissingElements: {
        values: elements.map((el) => encodeValue(el)),
      },
    },
  };
}

export function arrayRemove(...elements) {
  return {
    [TRANSFORM_SYMBOL]: {
      removeAllFromArray: {
        values: elements.map((el) => encodeValue(el)),
      },
    },
  };
}

function cleanPath(path) {
  return String(path || '')
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean)
    .join('/');
}

function formatFieldSegment(segment) {
  if (/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(segment)) {
    return segment;
  }
  return `\`${segment.replace(/\\/g, '\\\\').replace(/`/g, '\\`')}\``;
}

function formatFieldPath(segments) {
  return segments.map(formatFieldSegment).join('.');
}

function setNestedEncodedField(rootFields, segments, encodedValue) {
  let cursor = rootFields;
  for (let i = 0; i < segments.length - 1; i += 1) {
    const seg = segments[i];
    if (!cursor[seg] || !cursor[seg].mapValue) {
      cursor[seg] = { mapValue: { fields: {} } };
    }
    cursor = cursor[seg].mapValue.fields;
  }
  cursor[segments[segments.length - 1]] = encodedValue;
}

function assertNoArrayTransforms(arr, fieldPath) {
  for (const item of arr) {
    if (isTransformSentinel(item)) {
      throw new Error(`FieldValue transforms cannot be used inside arrays (${fieldPath}).`);
    }
    if (Array.isArray(item)) {
      assertNoArrayTransforms(item, fieldPath);
    } else if (isPlainObject(item)) {
      for (const [k, v] of Object.entries(item)) {
        if (isTransformSentinel(v)) {
          throw new Error(
            `FieldValue transforms cannot be used inside array elements (${fieldPath}.${k}).`
          );
        }
      }
    }
  }
}

function hasNestedTransforms(value) {
  if (isTransformSentinel(value)) return true;
  if (Array.isArray(value)) return value.some(hasNestedTransforms);
  if (isPlainObject(value)) {
    return Object.values(value).some(hasNestedTransforms);
  }
  return false;
}

function collectSetEntries(obj, prefixSegments, fields, transforms, maskPaths, merge) {
  let wroteRegular = false;

  for (const [key, val] of Object.entries(obj)) {
    if (val === undefined) continue;
    const segments = [...prefixSegments, key];
    const fieldPath = formatFieldPath(segments);

    if (isTransformSentinel(val)) {
      transforms.push({ fieldPath, ...val[TRANSFORM_SYMBOL] });
      continue;
    }

    if (isPlainObject(val)) {
      const keys = Object.keys(val).filter((k) => val[k] !== undefined);
      if (keys.length === 0) {
        setNestedEncodedField(fields, segments, { mapValue: { fields: {} } });
        if (merge) maskPaths.push(fieldPath);
        wroteRegular = true;
        continue;
      }

      const childWroteRegular = collectSetEntries(
        val,
        segments,
        fields,
        transforms,
        maskPaths,
        merge
      );
      if (childWroteRegular) {
        wroteRegular = true;
      }
      continue;
    }

    if (Array.isArray(val)) {
      assertNoArrayTransforms(val, fieldPath);
    }
    setNestedEncodedField(fields, segments, encodeValue(val));
    if (merge) maskPaths.push(fieldPath);
    wroteRegular = true;
  }

  return wroteRegular;
}

function collectUpdateEntries(data, fields, transforms, maskPaths) {
  for (const [rawKey, val] of Object.entries(data)) {
    if (val === undefined) continue;
    const segments = rawKey.includes('.') ? rawKey.split('.') : [rawKey];
    const fieldPath = formatFieldPath(segments);

    if (isTransformSentinel(val)) {
      transforms.push({ fieldPath, ...val[TRANSFORM_SYMBOL] });
      continue;
    }

    if (isPlainObject(val) && hasNestedTransforms(val)) {
      collectSetEntries(val, segments, fields, transforms, maskPaths, true);
      continue;
    }

    if (Array.isArray(val)) {
      assertNoArrayTransforms(val, fieldPath);
    }
    setNestedEncodedField(fields, segments, encodeValue(val));
    maskPaths.push(fieldPath);
  }
}

function encodeDocumentPath(path) {
  return cleanPath(path)
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function getFirestoreBaseUrl(projectId) {
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents`;
}

function getFullDocumentName(projectId, docPath) {
  return `projects/${projectId}/databases/(default)/documents/${cleanPath(docPath)}`;
}

async function firestoreFetch(url, options = {}) {
  const { accessToken } = await getAccessToken();
  const headers = {
    ...(options.headers || {}),
    Authorization: `Bearer ${accessToken}`,
  };
  return fetch(url, { ...options, headers });
}

async function commitWrites(writes) {
  const { accessToken, projectId } = await getAccessToken();
  const url = `${getFirestoreBaseUrl(projectId)}:commit`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ writes }),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`Firestore commit failed (${response.status}): ${body}`);
  }

  return response.json();
}

// Reference & query builders (Firestore modular-style API without client SDK)
export function doc(...segments) {
  const path = cleanPath(segments.join('/'));
  const parts = path.split('/');
  if (parts.length < 2 || parts.length % 2 !== 0) {
    throw new Error(`Invalid Firestore document path: "${path}"`);
  }
  return {
    type: 'doc',
    path,
    id: parts[parts.length - 1],
    collectionPath: parts.slice(0, -1).join('/'),
  };
}

export function collection(...segments) {
  const path = cleanPath(segments.join('/'));
  const parts = path.split('/');
  if (parts.length < 1 || parts.length % 2 !== 1) {
    throw new Error(`Invalid Firestore collection path: "${path}"`);
  }
  return {
    type: 'collection',
    path,
    collectionId: parts[parts.length - 1],
    parentPath: parts.slice(0, -1).join('/'),
  };
}

export function where(fieldPath, op, value) {
  if (!FILTER_OP_MAP[op]) {
    throw new Error(`Unsupported Firestore where operator: "${op}"`);
  }
  return { type: 'where', fieldPath, op, value };
}

export function orderBy(fieldPath, direction = 'asc') {
  return {
    type: 'orderBy',
    fieldPath,
    direction: String(direction).toLowerCase() === 'desc' ? 'DESCENDING' : 'ASCENDING',
  };
}

export function limit(count) {
  const n = Number(count);
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error(`limit() must be a positive integer, received: ${count}`);
  }
  return { type: 'limit', limit: n };
}

export function query(target, ...constraints) {
  const base =
    target?.type === 'query'
      ? {
          type: 'query',
          collectionRef: target.collectionRef,
          wheres: [...target.wheres],
          orderBys: [...target.orderBys],
          limitCount: target.limitCount,
        }
      : {
          type: 'query',
          collectionRef: target,
          wheres: [],
          orderBys: [],
          limitCount: null,
        };

  if (!base.collectionRef || base.collectionRef.type !== 'collection') {
    throw new Error('query() requires a collection reference or query.');
  }

  for (const constraint of constraints) {
    if (!constraint) continue;
    if (constraint.type === 'where') base.wheres.push(constraint);
    else if (constraint.type === 'orderBy') base.orderBys.push(constraint);
    else if (constraint.type === 'limit') base.limitCount = constraint.limit;
  }

  return base;
}

function buildFilterNode(clause) {
  const fieldPath = formatFieldPath(clause.fieldPath.split('.'));
  if (clause.op === '==' && clause.value === null) {
    return { unaryFilter: { field: { fieldPath }, op: 'IS_NULL' } };
  }
  if (clause.op === '!=' && clause.value === null) {
    return { unaryFilter: { field: { fieldPath }, op: 'IS_NOT_NULL' } };
  }
  if (clause.op === 'in' || clause.op === 'not-in' || clause.op === 'array-contains-any') {
    if (!Array.isArray(clause.value)) {
      throw new Error(`Operator "${clause.op}" requires an array value.`);
    }
  }
  return {
    fieldFilter: {
      field: { fieldPath },
      op: FILTER_OP_MAP[clause.op],
      value: encodeValue(clause.value),
    },
  };
}

function buildStructuredQuery(q) {
  const structuredQuery = {
    from: [{ collectionId: q.collectionRef.collectionId }],
  };

  if (q.wheres.length === 1) {
    structuredQuery.where = buildFilterNode(q.wheres[0]);
  } else if (q.wheres.length > 1) {
    structuredQuery.where = {
      compositeFilter: {
        op: 'AND',
        filters: q.wheres.map(buildFilterNode),
      },
    };
  }

  if (q.orderBys.length > 0) {
    structuredQuery.orderBy = q.orderBys.map((o) => ({
      field: { fieldPath: formatFieldPath(o.fieldPath.split('.')) },
      direction: o.direction,
    }));
  }

  if (q.limitCount != null) {
    structuredQuery.limit = q.limitCount;
  }

  return structuredQuery;
}

function makeDocSnapshot(docRef, fieldsData) {
  if (!fieldsData) {
    return {
      id: docRef.id,
      ref: docRef,
      exists: () => false,
      data: () => undefined,
    };
  }
  return {
    id: docRef.id,
    ref: docRef,
    exists: () => true,
    data: () => ({ ...fieldsData }),
  };
}

function makeQuerySnapshot(collectionPath, rows) {
  const docs = [];
  for (const row of rows) {
    if (!row || !row.document) continue;
    const rawDoc = row.document;
    const id = rawDoc.name ? rawDoc.name.split('/').pop() : '';
    const ref = doc(collectionPath, id);
    const decoded = decodeFields(rawDoc.fields);
    docs.push(makeDocSnapshot(ref, decoded));
  }

  return {
    empty: docs.length === 0,
    size: docs.length,
    docs,
    forEach: (callback) => docs.forEach(callback),
  };
}

/**
 * Fetches a single document by reference.
 */
export async function getDoc(docRef) {
  const { accessToken, projectId } = await getAccessToken();
  const url = `${getFirestoreBaseUrl(projectId)}/${encodeDocumentPath(docRef.path)}`;
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (response.status === 404) {
    return makeDocSnapshot(docRef, null);
  }

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`Firestore getDoc failed (${response.status}): ${body}`);
  }

  const document = await response.json();
  return makeDocSnapshot(docRef, decodeFields(document.fields));
}

/**
 * Runs a raw Firestore REST `structuredQuery` and returns decoded document objects (`{ id, ...fields }`).
 */
export async function runQuery(structuredQuery, parentPath = '') {
  const { accessToken, projectId } = await getAccessToken();
  const base = getFirestoreBaseUrl(projectId);
  const runQueryUrl = parentPath
    ? `${base}/${encodeDocumentPath(parentPath)}:runQuery`
    : `${base}:runQuery`;

  const response = await fetch(runQueryUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ structuredQuery }),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`Firestore runQuery failed (${response.status}): ${body}`);
  }

  const rows = await response.json();
  if (!Array.isArray(rows)) return [];

  const results = [];
  for (const row of rows) {
    if (row && row.document) {
      results.push(decodeDocument(row.document));
    }
  }
  return results;
}

/**
 * Executes a collection or query read via Firestore REST `runQuery`.
 */
export async function getDocs(target) {
  const q = target?.type === 'collection' ? query(target) : target;
  if (!q || q.type !== 'query') {
    throw new Error('getDocs() requires a collection reference or query.');
  }

  // Firestore rejects empty IN / ARRAY_CONTAINS_ANY filters with 400; return empty snapshot early.
  for (const w of q.wheres) {
    if ((w.op === 'in' || w.op === 'array-contains-any') && w.value.length === 0) {
      return makeQuerySnapshot(q.collectionRef.path, []);
    }
  }

  const structuredQuery = buildStructuredQuery(q);
  const { accessToken, projectId } = await getAccessToken();
  const base = getFirestoreBaseUrl(projectId);
  const runQueryUrl = q.collectionRef.parentPath
    ? `${base}/${encodeDocumentPath(q.collectionRef.parentPath)}:runQuery`
    : `${base}:runQuery`;

  const response = await fetch(runQueryUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ structuredQuery }),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`Firestore getDocs failed (${response.status}): ${body}`);
  }

  const rows = await response.json();
  return makeQuerySnapshot(q.collectionRef.path, Array.isArray(rows) ? rows : []);
}

/**
 * Creates a new document with an auto-generated ID in a collection.
 */
export async function addDoc(colRef, data) {
  const fields = {};
  const transforms = [];
  const maskPaths = [];
  collectSetEntries(data || {}, [], fields, transforms, maskPaths, false);

  if (transforms.length === 0) {
    const { accessToken, projectId } = await getAccessToken();
    const url = `${getFirestoreBaseUrl(projectId)}/${encodeDocumentPath(colRef.path)}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fields }),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new Error(`Firestore addDoc failed (${response.status}): ${body}`);
    }

    const created = await response.json();
    const id = created.name ? created.name.split('/').pop() : '';
    return doc(colRef.path, id);
  }

  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 20);
  const { projectId } = await getAccessToken();
  const docRef = doc(colRef.path, id);
  await commitWrites([
    {
      update: {
        name: getFullDocumentName(projectId, docRef.path),
        fields,
      },
      updateTransforms: transforms,
      currentDocument: { exists: false },
    },
  ]);
  return docRef;
}

/**
 * Writes or merges a document by reference. Supports `{ merge: true }` and field transforms.
 */
export async function setDoc(docRef, data, options = {}) {
  const merge = Boolean(options?.merge);
  const fields = {};
  const transforms = [];
  const maskPaths = [];

  collectSetEntries(data || {}, [], fields, transforms, maskPaths, merge);

  const { projectId } = await getAccessToken();
  const docName = getFullDocumentName(projectId, docRef.path);

  if (!merge) {
    const write = {
      update: { name: docName, fields },
    };
    if (transforms.length > 0) {
      write.updateTransforms = transforms;
    }
    await commitWrites([write]);
    return;
  }

  if (maskPaths.length > 0) {
    const write = {
      update: { name: docName, fields },
      updateMask: { fieldPaths: maskPaths },
    };
    if (transforms.length > 0) {
      write.updateTransforms = transforms;
    }
    await commitWrites([write]);
    return;
  }

  if (transforms.length > 0) {
    await commitWrites([
      {
        transform: {
          document: docName,
          fieldTransforms: transforms,
        },
      },
    ]);
    return;
  }

  await commitWrites([
    {
      update: { name: docName, fields: {} },
      updateMask: { fieldPaths: [] },
    },
  ]);
}

/**
 * Updates specific fields of an existing document (fails if the document does not exist).
 * Supports dot-notation paths and `increment` / `arrayUnion` / `arrayRemove` / `serverTimestamp`.
 */
export async function updateDoc(docRef, data) {
  const fields = {};
  const transforms = [];
  const maskPaths = [];

  collectUpdateEntries(data || {}, fields, transforms, maskPaths);

  const { projectId } = await getAccessToken();
  const docName = getFullDocumentName(projectId, docRef.path);

  if (maskPaths.length > 0) {
    const write = {
      update: { name: docName, fields },
      updateMask: { fieldPaths: maskPaths },
      currentDocument: { exists: true },
    };
    if (transforms.length > 0) {
      write.updateTransforms = transforms;
    }
    await commitWrites([write]);
    return;
  }

  if (transforms.length > 0) {
    await commitWrites([
      {
        transform: {
          document: docName,
          fieldTransforms: transforms,
        },
        currentDocument: { exists: true },
      },
    ]);
    return;
  }

  await commitWrites([
    {
      update: { name: docName, fields: {} },
      updateMask: { fieldPaths: [] },
      currentDocument: { exists: true },
    },
  ]);
}

/**
 * Deletes a document by reference.
 */
export async function deleteDoc(docRef) {
  const { projectId } = await getAccessToken();
  const url = `${getFirestoreBaseUrl(projectId)}/${encodeDocumentPath(docRef.path)}`;
  const response = await firestoreFetch(url, { method: 'DELETE' });

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`Firestore deleteDoc failed (${response.status}): ${body}`);
  }
}
