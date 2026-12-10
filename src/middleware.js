import { NextResponse } from 'next/server';

const PUBLIC_CACHE_CONTROL = 'public, s-maxage=30, stale-while-revalidate=300';

export async function middleware(request) {
  const response = NextResponse.next();
  const { pathname } = request.nextUrl;

  const isPublicCatalogRoute =
    pathname === '/' || pathname === '/katalog' || pathname.startsWith('/katalog/');
  const isSafeMethod = request.method === 'GET' || request.method === 'HEAD';
  const isServerAction = request.headers.has('next-action');
  const isPrefetch = request.headers.has('x-middleware-prefetch');

  // Only public, non-personalized catalog pages are safe to edge-cache.
  if (isPublicCatalogRoute && isSafeMethod && !isServerAction && !isPrefetch) {
    response.headers.set('Cache-Control', PUBLIC_CACHE_CONTROL);
  }

  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
