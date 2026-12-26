// Lazy Firebase Admin SDK loader for server-side API routes.
// Uses dynamic import() so routes do not crash on Node 26 ESM/CJS boundaries
// (e.g., firebase-admin/auth -> jwks-rsa -> jose) when Admin SDK is unused or unconfigured.
let cachedAppPromise: Promise<import('firebase-admin/app').App> | null = null;

export function hasAdminCredentials(): boolean {
  return Boolean(
    process.env.FIREBASE_SERVICE_ACCOUNT_KEY || process.env.GOOGLE_APPLICATION_CREDENTIALS
  );
}

export async function getAdminApp() {
  if (!cachedAppPromise) {
    cachedAppPromise = (async () => {
      const { initializeApp, getApps, cert } = await import('firebase-admin/app');
      if (getApps().length > 0) return getApps()[0];

      const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
      if (serviceAccount) {
        try {
          const parsed = JSON.parse(serviceAccount);
          return initializeApp({ credential: cert(parsed), projectId: 'punetrail' });
        } catch {
          // Fall through to default credentials
        }
      }

      return initializeApp({ projectId: 'punetrail' });
    })();
  }
  return cachedAppPromise;
}

export async function getAdminAuth() {
  const [app, { getAuth }] = await Promise.all([getAdminApp(), import('firebase-admin/auth')]);
  return getAuth(app);
}

export async function getAdminDb() {
  const [app, { getFirestore }] = await Promise.all([
    getAdminApp(),
    import('firebase-admin/firestore'),
  ]);
  return getFirestore(app);
}
