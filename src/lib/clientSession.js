'use client';

import { auth } from './firebase';

const SESSION_COOKIE_NAME = 'fb_token';
const LEGACY_COOKIE_NAME = 'firebase_uid';
const SESSION_MAX_AGE_SECONDS = 3600;
const REFRESH_THRESHOLD_SECONDS = 300;

function getSecureFlag() {
  if (typeof window !== 'undefined' && window.location?.protocol === 'http:') {
    return '';
  }

  return '; secure';
}

function decodeJwtExp(token) {
  try {
    const parts = String(token).split('.');
    if (parts.length !== 3) return null;

    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (base64.length % 4)) % 4;
    const padded = base64 + '='.repeat(padLen);
    const payload = JSON.parse(atob(padded));

    return typeof payload?.exp === 'number' ? payload.exp : null;
  } catch {
    return null;
  }
}

export function setSessionTokenCookie(token) {
  if (typeof document === 'undefined' || !token) return;

  const secureFlag = getSecureFlag();
  document.cookie = `${SESSION_COOKIE_NAME}=${token}; path=/; max-age=${SESSION_MAX_AGE_SECONDS}${secureFlag}; samesite=lax`;
  document.cookie = `${LEGACY_COOKIE_NAME}=; path=/; max-age=0`;
}

export function clearSessionCookies() {
  if (typeof document === 'undefined') return;

  const secureFlag = getSecureFlag();
  document.cookie = `${SESSION_COOKIE_NAME}=; path=/; max-age=0${secureFlag}; samesite=lax`;
  document.cookie = `${LEGACY_COOKIE_NAME}=; path=/; max-age=0`;
}

export async function syncSessionFromUser(user, forceRefresh = false) {
  if (!user) {
    clearSessionCookies();
    return null;
  }

  let token = await user.getIdToken(forceRefresh);

  if (!forceRefresh) {
    const exp = decodeJwtExp(token);
    const nowSeconds = Math.floor(Date.now() / 1000);

    if (exp !== null && exp - nowSeconds < REFRESH_THRESHOLD_SECONDS) {
      token = await user.getIdToken(true);
    }
  }

  setSessionTokenCookie(token);
  return token;
}

/**
 * Ensures the `fb_token` cookie holds a fresh Firebase ID token before calling
 * session-authenticated Server Actions.
 */
export async function ensureFreshSession() {
  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady();
  }

  const user = auth.currentUser;
  if (!user) {
    clearSessionCookies();
    return null;
  }

  return syncSessionFromUser(user, false);
}
