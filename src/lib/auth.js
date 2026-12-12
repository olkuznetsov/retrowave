// The site's one Firebase Auth instance (site and player page alike).
// initializeAuth instead of getAuth: getAuth also sets up Google's popup helper, which loads an iframe and
// ~100 KB of scripts from apis.google.com on every page view — now that only happens when someone signs in
// with Google (signInWithPopup gets the helper there). Same persistence order as getAuth, so signed-in
// sessions carry over.
import {
  initializeAuth,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
} from 'firebase/auth';
import { app } from '../firebase';

export const auth = initializeAuth(app, {
  persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence],
});
