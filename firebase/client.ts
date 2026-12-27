import { getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { Firestore, getFirestore } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions';
// Expo managed runtime: use web SDK auth on all platforms to avoid native registration issues

// TODO: Replace these with your Firebase project's settings
const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: "reactexpguard.appspot.com",
  messagingSenderId: "596601589838",
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID
};

if (!firebaseConfig.apiKey || !firebaseConfig.projectId || !firebaseConfig.appId) {
  console.warn('Firebase config is missing required values. Check app.json extra envs.');
}

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);

// Initialize Auth: use native persistence on RN via dynamic import to avoid TS/packager issues
let authInstance: any;
try {
  // Detect platform at runtime
  const isWeb = typeof window !== 'undefined' && typeof document !== 'undefined';
  if (isWeb) {
    authInstance = getAuth(app);
  } else {
    // Dynamically import auth module to access RN-specific APIs without type errors
    const authMod: any = require('firebase/auth');
    if (authMod && authMod.initializeAuth && authMod.getReactNativePersistence) {
      const AsyncStorage = require('@react-native-async-storage/async-storage').default;
      authInstance = authMod.initializeAuth(app, {
        persistence: authMod.getReactNativePersistence(AsyncStorage),
      });
    } else {
      // Fallback if RN APIs not available
      authInstance = getAuth(app);
    }
  }
} catch (e) {
  console.warn('Auth init fallback to getAuth(app) due to error:', e);
  authInstance = getAuth(app);
}
export const auth = authInstance;

let firestoreInstance: Firestore | null = null;
try {
  if (!firebaseConfig.projectId) {
    console.warn('Firestore disabled: missing projectId in Firebase config');
  } else {
    firestoreInstance = getFirestore(app);
  }
} catch (e) {
  console.warn('Failed to initialize Firestore:', e);
}

if (__DEV__) {
  console.log('Firebase config (sanitized)', {
    apiKey: firebaseConfig.apiKey?.slice(0, 6) + '…',
    authDomain: firebaseConfig.authDomain,
    projectId: firebaseConfig.projectId,
    appId: firebaseConfig.appId?.slice(0, 8) + '…'
  });
}

export const db = firestoreInstance;

// AI features run as Cloud Functions so the Gemini key never ships in the app bundle.
export const functions = getFunctions(app);
const emulatorHost = process.env.EXPO_PUBLIC_FUNCTIONS_EMULATOR_HOST;
if (__DEV__ && emulatorHost) {
  connectFunctionsEmulator(functions, emulatorHost, 5001);
}
