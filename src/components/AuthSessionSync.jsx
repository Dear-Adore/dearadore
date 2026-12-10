'use client';

import { useEffect } from 'react';
import { onIdTokenChanged } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { clearSessionCookies, syncSessionFromUser } from '../lib/clientSession';

export default function AuthSessionSync() {
  useEffect(() => {
    const unsubscribe = onIdTokenChanged(auth, async (user) => {
      try {
        if (user) {
          await syncSessionFromUser(user);
        } else {
          clearSessionCookies();
        }
      } catch (err) {
        console.error('Failed to synchronize auth session cookie:', err);
      }
    });

    return () => unsubscribe();
  }, []);

  return null;
}
