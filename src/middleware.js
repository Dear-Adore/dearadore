import { NextResponse } from 'next/server';

export async function middleware(request) {
  const { pathname, search } = request.nextUrl;

  if (pathname.startsWith('/admin') || pathname.startsWith('/sales')) {
    const token = request.cookies.get('fb_token')?.value;

    if (!token) {
      const loginUrl = new URL('/akun', request.url);
      loginUrl.searchParams.set('next', `${pathname}${search}`);

      return NextResponse.redirect(loginUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
