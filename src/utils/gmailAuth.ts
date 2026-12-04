import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import type { GmailAccountInfo } from '../types';
import { auth } from './firebase';

export const SCOPES = ['https://www.googleapis.com/auth/gmail.send'];

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ prompt: 'select_account' });

// Strict in-memory access token cache (never persisted to localStorage/sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;

function mapUserToAccount(user: User): GmailAccountInfo {
  return {
    email: user.email ?? '',
    displayName: user.displayName,
    photoURL: user.photoURL,
  };
}

export function initGmailAuth(
  onAuthChange: (state: {
    user: User | null;
    account: GmailAccountInfo | null;
    token: string | null;
  }) => void,
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      onAuthChange({
        user,
        account: cachedAccessToken ? mapUserToAccount(user) : null,
        token: cachedAccessToken,
      });
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      onAuthChange({
        user: null,
        account: null,
        token: null,
      });
    }
  });
}

export async function connectGmailAccount(): Promise<{
  user: User;
  account: GmailAccountInfo;
  accessToken: string;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        'No se recibió autorización de envío desde Google. Intenta conectar nuevamente.',
      );
    }

    cachedAccessToken = credential.accessToken;
    return {
      user: result.user,
      account: mapUserToAccount(result.user),
      accessToken: cachedAccessToken,
    };
  } finally {
    isSigningIn = false;
  }
}

export function getGmailAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearGmailAccessToken(): void {
  cachedAccessToken = null;
}

export async function disconnectGmailAccount(): Promise<void> {
  cachedAccessToken = null;
  await auth.signOut();
}
