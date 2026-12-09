import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import { auth } from '../firebase';

export const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
];

const provider = new GoogleAuthProvider();
for (const scope of GOOGLE_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({
  prompt: 'select_account',
});

const TOKEN_STORAGE_KEY = 'socializor_google_access_token_v1';

let isSigningIn = false;
let cachedAccessToken: string | null = (() => {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
})();

function saveAccessTokenToStorage(token: string | null): void {
  cachedAccessToken = token;
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (existingUser: User | null) => void
) => {
  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
      const activeToken = cachedAccessToken || (() => {
        try {
          return localStorage.getItem(TOKEN_STORAGE_KEY);
        } catch {
          return null;
        }
      })();

      if (activeToken) {
        cachedAccessToken = activeToken;
        onAuthSuccess?.(user, activeToken);
      } else if (!isSigningIn) {
        // Active Firebase user session exists, but access token missing/expired
        onAuthFailure?.(user);
      }
    } else {
      saveAccessTokenToStorage(null);
      onAuthFailure?.(null);
    }
  });
};

export const googleSignIn = async (): Promise<{ user: User; accessToken: string }> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Failed to obtain Google Drive access token from sign-in.');
    }
    saveAccessTokenToStorage(credential.accessToken);
    return { user: result.user, accessToken: credential.accessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = (): string | null => {
  if (!cachedAccessToken) {
    try {
      cachedAccessToken = localStorage.getItem(TOKEN_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  return cachedAccessToken;
};

export const clearAccessToken = (): void => {
  saveAccessTokenToStorage(null);
};

export const getServerAuthToken = async (): Promise<string | null> => {
  if (auth.currentUser) {
    return auth.currentUser.getIdToken();
  }
  return getAccessToken();
};

export const logout = async (): Promise<void> => {
  saveAccessTokenToStorage(null);
  await auth.signOut();
};
