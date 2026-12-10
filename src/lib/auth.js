import 'server-only';
import { doc, getDoc, setDoc } from './firestoreAdmin';
import { cookies } from 'next/headers';
import { verifyFirebaseIdToken, clearJwksCache } from './firebaseTokenVerifier';

export { verifyFirebaseIdToken, clearJwksCache };

// User yang sedang login (verifikasi Firebase ID token dari cookie fb_token)
export async function getSessionUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get('fb_token')?.value;

  if (!token) return null;

  return verifyFirebaseIdToken(token);
}

// Pastikan baris users ada (fallback).
export async function ensureUserRow(authUser) {
  const userRef = doc('users', authUser.id);
  const userSnap = await getDoc(userRef);
  if (!userSnap.exists()) {
    await setDoc(userRef, {
      id: authUser.id,
      name: authUser.name || 'User',
      email: authUser.email || '',
      role: 'user',
      createdAt: new Date().toISOString()
    });
  }
}

export async function requireRole(roles = ['admin']) {
  const authUser = await getSessionUser();
  if (!authUser) throw new Error('Unauthorized');
  
  let userRef = doc('users', authUser.id);
  let userSnap = await getDoc(userRef);
  
  if (!userSnap.exists()) {
    await ensureUserRow(authUser);
    userSnap = await getDoc(userRef);
  }
  
  const userData = userSnap.data();
  if (!userData || !roles.includes(userData.role)) throw new Error('Forbidden');
  
  authUser.dbRole = userData.role;
  authUser.dbName = userData.name;
  return authUser;
}

export async function getUserWithRole() {
  const authUser = await getSessionUser();
  if (!authUser) return null;
  const userSnap = await getDoc(doc('users', authUser.id));
  if (userSnap.exists()) {
    const userData = userSnap.data();
    authUser.dbRole = userData.role;
    authUser.dbName = userData.name;
  }
  return authUser;
}
