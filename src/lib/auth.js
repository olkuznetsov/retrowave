// The site's one Firebase Auth instance (site and player page alike).
// getAuth always sets up Google's sign-in popup helper — an iframe plus ~100 KB of scripts from apis.google.com.
// Firebase loads it at start-up only where it must: on phones and in Safari the popup is blocked unless it opens
// right on the tap, so the helper has to be ready before. Desktop Chrome / Firefox / Edge don't need that, so there
// it loads only when someone signs in with Google (signInWithPopup gets the resolver in AuthContext).
// Same persistence order as getAuth, so signed-in sessions carry over.
import {
  initializeAuth,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  browserPopupRedirectResolver,
} from 'firebase/auth';
import { app } from '../firebase';

const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
const needsHelperEarly = /iPhone|iPad|iPod|Android|Mobile/i.test(ua)
  || (/Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\//.test(ua))
  || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1); // iPad reporting itself as a Mac

export const auth = initializeAuth(app, {
  persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence],
  ...(needsHelperEarly ? { popupRedirectResolver: browserPopupRedirectResolver } : {}),
});
