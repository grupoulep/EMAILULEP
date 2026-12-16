import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

function initCrossBrowserFirestore(): Firestore {
  // Prefer durable IndexedDB persistence + multi-tab sync so writes never vanish on reload or brief disconnects
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
        experimentalAutoDetectLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId,
    );
  } catch {
    // Fallback for single-tab or private-browsing contexts where multi-tab IndexedDB is restricted
    try {
      return initializeFirestore(
        app,
        {
          localCache: persistentLocalCache(),
          experimentalAutoDetectLongPolling: true,
        },
        firebaseConfig.firestoreDatabaseId,
      );
    } catch {
      try {
        return initializeFirestore(
          app,
          {
            experimentalAutoDetectLongPolling: true,
          },
          firebaseConfig.firestoreDatabaseId,
        );
      } catch {
        return getFirestore(app, firebaseConfig.firestoreDatabaseId);
      }
    }
  }
}

export const db = initCrossBrowserFirestore();
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

/**
 * Extracts a concise, user-friendly Spanish explanation from a raw or JSON-wrapped Firestore error.
 */
export function formatUserFriendlyFirestoreError(
  err: unknown,
  fallback = 'No se pudo guardar en la base de datos.',
): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  let inner = raw;
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        inner = parsed.error;
      }
    } catch {
      // Ignore parse failure and use raw text
    }
  }

  const lower = inner.toLowerCase();
  if (
    lower.includes('permission-denied') ||
    lower.includes('missing or insufficient permissions')
  ) {
    return 'Permiso denegado en la base de datos. Verifica tu sesión de Google e intenta de nuevo.';
  }
  if (lower.includes('quota') || lower.includes('resource-exhausted')) {
    return 'Se alcanzó la cuota diaria gratuita de Firestore. Se restablece al día siguiente.';
  }
  if (
    lower.includes('maximum') ||
    lower.includes('1048576') ||
    lower.includes('exceeds the maximum allowed size') ||
    lower.includes('longer than')
  ) {
    return 'El contenido es demasiado grande para guardarse (máx. ~700 KB). Reduce el tamaño o cantidad de imágenes.';
  }
  if (lower.includes('offline') || lower.includes('network') || lower.includes('unavailable')) {
    return 'Sin conexión a internet. Los cambios se sincronizarán en cuanto vuelva la conexión.';
  }
  if (inner && !inner.startsWith('{') && inner.length <= 180) {
    return inner;
  }
  return fallback;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
