import { initializeApp } from 'firebase/app';
import { browserLocalPersistence, browserPopupRedirectResolver, connectAuthEmulator, indexedDBLocalPersistence, initializeAuth } from 'firebase/auth';
import { connectFirestoreEmulator, initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore';

// These identify the project to Firebase and are meant to be public. Access is decided by firestore.rules.
const app = initializeApp({
  projectId: 'circuitspace',
  appId: '1:697504533383:web:07a9990a3354d7d5712122',
  apiKey: 'AIzaSyAoTS6kq1V_n-v5nH-_V3dAc_Jv_ZSASZk',
  authDomain: 'circuitspace.firebaseapp.com',
  storageBucket: 'circuitspace.firebasestorage.app',
  messagingSenderId: '697504533383',
});

export const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence], popupRedirectResolver: browserPopupRedirectResolver });
/** Keeps a copy on the device, so a launch field without signal is no problem. */
export const db = initializeFirestore(app, { ignoreUndefinedProperties: true, localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });

if (import.meta.env.DEV && import.meta.env.VITE_EMULATORS) {
  connectAuthEmulator(auth, 'http://localhost:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, 'localhost', 8080);
}
