import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup } from 'firebase/auth';
import type { User } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
];

export const app =
  getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

function buildGoogleProvider(forceConsent: boolean): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of DRIVE_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters(
    forceConsent
      ? { prompt: 'select_account consent' }
      : { prompt: 'select_account' }
  );
  return provider;
}

let isSigningIn = false;
// Strictly in-memory OAuth access token cache (never written to localStorage/sessionStorage)
let cachedAccessToken: string | null = null;

export const initAuth = (
  onAuthSuccess?: (user: User, token: string | null) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      onAuthSuccess?.(user, cachedAccessToken);
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
};

export interface AuthErrorDetails {
  isUserCancellation: boolean;
  message: string;
}

export function getGoogleAuthErrorDetails(err: unknown): AuthErrorDetails {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';

  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return {
        isUserCancellation: true,
        message:
          'The Google sign-in window was closed before finishing. Click Sign in with Google when you are ready to connect.',
      };
    case 'auth/popup-blocked':
      return {
        isUserCancellation: true,
        message:
          'Your browser blocked the Google sign-in pop-up. Please allow pop-ups for this window and try again.',
      };
    case 'auth/unauthorized-domain':
      return {
        isUserCancellation: false,
        message:
          'This domain is not authorized for Google Sign-In. Please open the app from its authorized URL and try again.',
      };
    case 'auth/network-request-failed':
      return {
        isUserCancellation: false,
        message:
          'Network error while reaching Google Sign-In. Please check your connection and try again.',
      };
    default:
      return {
        isUserCancellation: false,
        message:
          err instanceof Error && err.message
            ? err.message
            : 'Could not complete Google Sign-In. Please allow pop-ups and try again.',
      };
  }
}

export const googleSignIn = async (options?: {
  forceConsent?: boolean;
}): Promise<{
  user: User;
  accessToken: string;
} | null> => {
  if (isSigningIn) {
    return null;
  }
  try {
    isSigningIn = true;
    const provider = buildGoogleProvider(Boolean(options?.forceConsent));
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        'Could not obtain a Google Drive access token. Please try signing in again.'
      );
    }
    const accessToken = credential.accessToken;
    cachedAccessToken = accessToken;
    return { user: result.user, accessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = (): string | null => cachedAccessToken;

export const clearAccessToken = () => {
  cachedAccessToken = null;
};

export const logout = async () => {
  cachedAccessToken = null;
  await auth.signOut();
};
