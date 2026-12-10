import { NextResponse } from 'next/server';
import { bustCatalogCache, getCloudflareEnvSafe } from '../../../../lib/catalogStore';

async function safeCompare(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) {
    return false;
  }
  const encoder = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(a)),
    crypto.subtle.digest('SHA-256', encoder.encode(b)),
  ]);
  const viewA = new Uint8Array(hashA);
  const viewB = new Uint8Array(hashB);
  let diff = 0;
  for (let i = 0; i < viewA.length; i += 1) {
    diff |= viewA[i] ^ viewB[i];
  }
  return diff === 0;
}

export async function POST(request) {
  const cfEnv = await getCloudflareEnvSafe();
  const expectedKey = cfEnv?.CATALOG_REVALIDATE_KEY || process.env.CATALOG_REVALIDATE_KEY || '';
  const providedKey = request.headers.get('x-revalidate-key') || '';

  const isAuthorized = await safeCompare(providedKey, expectedKey);
  if (!isAuthorized) {
    return NextResponse.json(
      { success: false, error: 'Unauthorized' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const busted = await bustCatalogCache();
  return NextResponse.json(
    { success: true, revalidated: true, busted },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}
