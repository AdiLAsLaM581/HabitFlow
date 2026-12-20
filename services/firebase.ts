import { initializeApp, getApps, getApp } from 'firebase/app';
import type { FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import type { Auth, User as FirebaseUser } from 'firebase/auth';
import { initializeFirestore, getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import type { Firestore } from 'firebase/firestore';
import appletConfig from '../firebase-applet-config.json';

interface ResolvedFirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
  firestoreDatabaseId?: string;
}

function normalizeDatabaseId(raw?: string): string | undefined {
  const trimmed = (raw || '').trim();
  // Firestore treats "default" (without parentheses) as a nonexistent named database.
  if (!trimmed || trimmed === 'default' || trimmed === '(default)') {
    return undefined;
  }
  return trimmed;
}

const env = import.meta.env;
const envApiKey = (env.VITE_FIREBASE_API_KEY || '').trim();
const envAuthDomain = (env.VITE_FIREBASE_AUTH_DOMAIN || '').trim();
const envProjectId = (env.VITE_FIREBASE_PROJECT_ID || '').trim();
const envAppId = (env.VITE_FIREBASE_APP_ID || '').trim();
const envStorageBucket = (env.VITE_FIREBASE_STORAGE_BUCKET || '').trim();
const envMessagingSenderId = (env.VITE_FIREBASE_MESSAGING_SENDER_ID || '').trim();
const rawEnvDatabaseId = (env.VITE_FIREBASE_DATABASE_ID || '').trim();
const envDatabaseId = normalizeDatabaseId(rawEnvDatabaseId);
const hasExplicitDatabaseOverride = rawEnvDatabaseId.length > 0;

const hasCompleteEnvConfig = Boolean(envApiKey && envAuthDomain && envProjectId && envAppId);
const useEnvProject = hasCompleteEnvConfig && envProjectId !== (appletConfig.projectId || '').trim();

const config: ResolvedFirebaseConfig = useEnvProject
  ? {
      apiKey: envApiKey,
      authDomain: envAuthDomain,
      projectId: envProjectId,
      storageBucket: envStorageBucket || undefined,
      messagingSenderId: envMessagingSenderId || undefined,
      appId: envAppId,
      // Never inherit the provisioned applet database ID when targeting a different project.
      firestoreDatabaseId: envDatabaseId,
    }
  : {
      apiKey: envApiKey || (appletConfig.apiKey || '').trim(),
      authDomain: envAuthDomain || (appletConfig.authDomain || '').trim(),
      projectId: envProjectId || (appletConfig.projectId || '').trim(),
      storageBucket: envStorageBucket || (appletConfig.storageBucket || '').trim() || undefined,
      messagingSenderId: envMessagingSenderId || (appletConfig.messagingSenderId || '').trim() || undefined,
      appId: envAppId || (appletConfig.appId || '').trim(),
      // Explicit VITE_FIREBASE_DATABASE_ID (including "(default)") wins; otherwise use the provisioned applet DB.
      firestoreDatabaseId: hasExplicitDatabaseOverride
        ? envDatabaseId
        : normalizeDatabaseId(appletConfig.firestoreDatabaseId),
    };

export const missingFirebaseEnvVars: string[] = [];
if (!config.apiKey) missingFirebaseEnvVars.push('VITE_FIREBASE_API_KEY');
if (!config.authDomain) missingFirebaseEnvVars.push('VITE_FIREBASE_AUTH_DOMAIN');
if (!config.projectId) missingFirebaseEnvVars.push('VITE_FIREBASE_PROJECT_ID');
if (!config.appId) missingFirebaseEnvVars.push('VITE_FIREBASE_APP_ID');

export const isFirebaseConfigured = missingFirebaseEnvVars.length === 0;

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;
let googleProvider: GoogleAuthProvider | null = null;

if (isFirebaseConfigured) {
  app = getApps().length > 0 ? getApp() : initializeApp({
    apiKey: config.apiKey,
    authDomain: config.authDomain,
    projectId: config.projectId,
    storageBucket: config.storageBucket,
    messagingSenderId: config.messagingSenderId,
    appId: config.appId,
  });

  auth = getAuth(app);
  try {
  db = initializeFirestore(app, { experimentalAutoDetectLongPolling: true });
} catch {
  db = getFirestore(app);
}

  googleProvider = new GoogleAuthProvider();
  googleProvider.setCustomParameters({ prompt: 'select_account' });
}

export { app, auth, db, googleProvider };

/**
 * Ensures the Firebase ID token sent to Firestore carries the latest
 * `email_verified: true` claim. Refreshes the token once when stale.
 */
export async function ensureFreshVerifiedToken(user: FirebaseUser): Promise<boolean> {
  try {
    const initial = await user.getIdTokenResult();
    if (initial.claims.email_verified === true) return true;

    await user.reload().catch(() => {
      // Proceed to token refresh even if reload fails temporarily
    });
    const refreshed = await user.getIdTokenResult(true);
    return refreshed.claims.email_verified === true;
  } catch {
    return false;
  }
}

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

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo = {
    code: (error as { code?: string })?.code ?? 'unknown',
    operationType,
    path,
    databaseId: config.firestoreDatabaseId || '(default)',
    clientEmailVerified: auth?.currentUser?.emailVerified ?? null,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error('Unable to sync with the database. Please try again.');
}

export async function testConnection(): Promise<void> {
  if (!db) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes('the client is offline')) {
      const dbLabel = config.firestoreDatabaseId || '(default)';
      console.error(
        `Unable to reach Cloud Firestore for project "${config.projectId}" (database "${dbLabel}"). Verify Cloud Firestore is enabled and check your Firebase configuration.`
      );
    }
  }
}
