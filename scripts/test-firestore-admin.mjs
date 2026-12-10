import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

let admin;
try {
  admin = await import('../src/lib/firestoreAdmin.js');
} catch (err) {
  if (err?.message?.includes('Client Component module') && !process.env.__REACT_SERVER_REEXEC) {
    const res = spawnSync(
      process.execPath,
      ['--conditions=react-server', fileURLToPath(import.meta.url)],
      { stdio: 'inherit', env: { ...process.env, __REACT_SERVER_REEXEC: '1' } }
    );
    process.exit(res.status ?? 1);
  }
  throw err;
}

const {
  getServiceAccount,
  createServiceAccountJwt,
  getAccessToken,
  clearTokenCache,
  encodeValue,
  encodeFields,
  decodeValue,
  decodeFields,
  decodeDocument,
  serverTimestamp,
  increment,
  arrayUnion,
  doc,
  collection,
  where,
  orderBy,
  limit,
  query,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
} = admin;

function base64UrlDecodeToBuffer(b64url) {
  const pad = b64url.length % 4 === 0 ? '' : '='.repeat(4 - (b64url.length % 4));
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/') + pad;
  return Buffer.from(b64, 'base64');
}

async function runTests() {
  // 1. Missing / malformed FIREBASE_SERVICE_ACCOUNT throws clear error
  const prevSa = process.env.FIREBASE_SERVICE_ACCOUNT;
  delete process.env.FIREBASE_SERVICE_ACCOUNT;
  clearTokenCache();
  assert.throws(() => getServiceAccount(), /FIREBASE_SERVICE_ACCOUNT is not configured/);
  await assert.rejects(() => getAccessToken(), /FIREBASE_SERVICE_ACCOUNT is not configured/);

  process.env.FIREBASE_SERVICE_ACCOUNT = '{not-json';
  assert.throws(() => getServiceAccount(), /invalid JSON/);

  process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({ project_id: 'dearadoredb' });
  assert.throws(() => getServiceAccount(), /missing required fields/);

  // 2. Encoder / decoder roundtrip & edge cases
  const sampleDate = new Date('2026-10-01T12:34:56.789Z');
  const encodedFields = encodeFields({
    str: 'hello',
    int: 42,
    negInt: -7,
    flt: 3.14,
    bool: true,
    nil: null,
    undef: undefined,
    dt: sampleDate,
    emptyArr: [],
    arr: ['a', 1, null, { nested: true }],
    map: { a: 'b', c: [1, 2] },
  });

  assert.equal('undef' in encodedFields, false, 'undefined keys must be omitted');
  assert.deepEqual(encodedFields.str, { stringValue: 'hello' });
  assert.deepEqual(encodedFields.int, { integerValue: '42' });
  assert.deepEqual(encodedFields.negInt, { integerValue: '-7' });
  assert.deepEqual(encodedFields.flt, { doubleValue: 3.14 });
  assert.deepEqual(encodedFields.bool, { booleanValue: true });
  assert.deepEqual(encodedFields.nil, { nullValue: null });
  assert.deepEqual(encodedFields.dt, { timestampValue: '2026-10-01T12:34:56.789Z' });
  assert.deepEqual(encodedFields.emptyArr, { arrayValue: {} });

  const decoded = decodeFields(encodedFields);
  assert.deepEqual(decoded, {
    str: 'hello',
    int: 42,
    negInt: -7,
    flt: 3.14,
    bool: true,
    nil: null,
    dt: '2026-10-01T12:34:56.789Z',
    emptyArr: [],
    arr: ['a', 1, null, { nested: true }],
    map: { a: 'b', c: [1, 2] },
  });

  assert.equal(decodeValue({ timestampValue: '2026-01-02T03:04:05Z' }), '2026-01-02T03:04:05.000Z');
  assert.deepEqual(
    decodeDocument({
      name: 'projects/dearadoredb/databases/(default)/documents/products/prod-1',
      fields: { name: { stringValue: 'Lotus' }, price: { integerValue: '99000' } },
    }),
    { id: 'prod-1', name: 'Lotus', price: 99000 }
  );
  assert.deepEqual(encodeValue(['x', undefined]), {
    arrayValue: { values: [{ stringValue: 'x' }, { nullValue: null }] },
  });

  // 3. Dummy RSA keypair generation & RS256 JWT signing + WebCrypto verification
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const dummyServiceAccount = {
    project_id: 'dearadoredb',
    client_email: 'dummy-worker@dearadoredb.iam.gserviceaccount.com',
    private_key: privateKey,
    token_uri: 'https://oauth2.googleapis.com/token',
  };

  const nowSec = 1791000000;
  const jwt = await createServiceAccountJwt(dummyServiceAccount, { nowSeconds: nowSec });
  const parts = jwt.split('.');
  assert.equal(parts.length, 3, 'JWT must have 3 segments');

  const header = JSON.parse(base64UrlDecodeToBuffer(parts[0]).toString('utf8'));
  const payload = JSON.parse(base64UrlDecodeToBuffer(parts[1]).toString('utf8'));
  assert.deepEqual(header, { alg: 'RS256', typ: 'JWT' });
  assert.deepEqual(payload, {
    iss: 'dummy-worker@dearadoredb.iam.gserviceaccount.com',
    scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token',
    iat: nowSec,
    exp: nowSec + 3600,
  });

  const verifyKey = await crypto.subtle.importKey(
    'spki',
    publicKey,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const signatureOk = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    verifyKey,
    base64UrlDecodeToBuffer(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
  );
  assert.equal(signatureOk, true, 'RS256 JWT signature must verify with dummy RSA public key');

  // 4. Token caching + Firestore REST request construction (mocked fetch)
  process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify(dummyServiceAccount);
  clearTokenCache();

  const originalFetch = globalThis.fetch;
  const calls = [];
  let tokenCounter = 0;

  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || 'GET', body: init.body, headers: init.headers });
    if (String(url) === 'https://oauth2.googleapis.com/token') {
      tokenCounter += 1;
      return new Response(
        JSON.stringify({ access_token: `tok-${tokenCounter}`, expires_in: 3600 }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (String(url).endsWith(':runQuery')) {
      return new Response(
        JSON.stringify([
          {
            document: {
              name: 'projects/dearadoredb/databases/(default)/documents/products/p1',
              fields: { name: { stringValue: 'Sakura' }, status: { stringValue: 'Aktif' } },
            },
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (String(url).endsWith('/documents/users/missing')) {
      return new Response(JSON.stringify({ error: { code: 404 } }), { status: 404 });
    }
    if (String(url).endsWith('/documents/users/u1')) {
      return new Response(
        JSON.stringify({
          name: 'projects/dearadoredb/databases/(default)/documents/users/u1',
          fields: { role: { stringValue: 'admin' } },
        }),
        { status: 200 }
      );
    }
    return new Response(JSON.stringify({ writeResults: [{}] }), { status: 200 });
  };

  try {
    const t1 = await getAccessToken();
    const t2 = await getAccessToken();
    assert.equal(t1.accessToken, 'tok-1');
    assert.equal(t2.accessToken, 'tok-1');
    assert.equal(tokenCounter, 1, 'Access token should be cached');

    const missingSnap = await getDoc(doc('users', 'missing'));
    assert.equal(missingSnap.exists(), false);

    const userSnap = await getDoc(doc('users', 'u1'));
    assert.equal(userSnap.exists(), true);
    assert.equal(userSnap.data().role, 'admin');

    const qSnap = await getDocs(
      query(
        collection('products'),
        where('status', '==', 'Aktif'),
        where('tags', 'array-contains', 'floral'),
        orderBy('createdAt', 'desc'),
        limit(5)
      )
    );
    assert.equal(qSnap.size, 1);
    assert.equal(qSnap.docs[0].data().name, 'Sakura');

    const queryCall = calls.find((c) => c.url.endsWith(':runQuery'));
    const parsedQuery = JSON.parse(queryCall.body);
    assert.equal(parsedQuery.structuredQuery.where.compositeFilter.filters.length, 2);
    assert.equal(parsedQuery.structuredQuery.limit, 5);

    // Empty IN array should short-circuit without calling fetch
    const callsBeforeEmptyIn = calls.length;
    const emptyInSnap = await getDocs(query(collection('promocodes'), where('code', 'in', [])));
    assert.equal(emptyInSnap.empty, true);
    assert.equal(calls.length, callsBeforeEmptyIn);

    // setDoc with merge:true + updateDoc with increment & arrayUnion & serverTimestamp
    await setDoc(doc('settings', 'tier_pricing'), { Basic: { price: 89000 } }, { merge: true });
    const mergeCommit = JSON.parse(calls[calls.length - 1].body);
    assert.deepEqual(mergeCommit.writes[0].updateMask.fieldPaths, ['Basic.price']);

    await updateDoc(doc('promocodes', 'p1'), { used: increment(1), updatedAt: serverTimestamp() });
    const transformCommit = JSON.parse(calls[calls.length - 1].body);
    assert.deepEqual(transformCommit.writes[0].currentDocument, { exists: true });
    assert.equal(transformCommit.writes[0].transform.fieldTransforms.length, 2);

    await updateDoc(doc('users', 'u1'), { usedPromos: arrayUnion('ADORE10'), name: 'Abi' });
    const mixedCommit = JSON.parse(calls[calls.length - 1].body);
    assert.deepEqual(mixedCommit.writes[0].updateMask.fieldPaths, ['name']);
    assert.equal(
      mixedCommit.writes[0].updateTransforms[0].appendMissingElements.values[0].stringValue,
      'ADORE10'
    );

    await deleteDoc(doc('drafts', 'd1'));
    assert.equal(calls[calls.length - 1].method, 'DELETE');
  } finally {
    globalThis.fetch = originalFetch;
    clearTokenCache();
    if (prevSa === undefined) {
      delete process.env.FIREBASE_SERVICE_ACCOUNT;
    } else {
      process.env.FIREBASE_SERVICE_ACCOUNT = prevSa;
    }
  }

  console.log('ALL firestoreAdmin unit tests passed!');
}

await runTests();
