import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from '../src/server/app.ts';
import { PersistentStore } from '../src/server/store.ts';

let appPromise: Promise<ReturnType<typeof createApiApp>> | null = null;

async function getApp() {
  if (!appPromise) {
    appPromise = (async () => {
      const store = new PersistentStore();
      await store.init();
      return createApiApp(store);
    })().catch((err) => {
      appPromise = null;
      throw err;
    });
  }
  return appPromise;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    const app = await getApp();
    app(req, res);
  } catch (err) {
    console.error('Vercel API initialization error:', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        error:
          err instanceof Error
            ? err.message
            : 'Server configuration error. Verify DATABASE_URL and SESSION_SECRET.',
      })
    );
  }
}
