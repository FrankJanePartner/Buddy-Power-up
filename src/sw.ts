import { clientsClaim } from 'workbox-core';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { ExpirationPlugin } from 'workbox-expiration';
import { cleanupOutdatedCaches, matchPrecache, precacheAndRoute } from 'workbox-precaching';
import { registerRoute, setCatchHandler } from 'workbox-routing';
import { CacheFirst, NetworkOnly } from 'workbox-strategies';

interface PrecacheEntry {
  url: string;
  revision: string | null;
}

interface SwWindowClient {
  url: string;
  focus(): Promise<SwWindowClient>;
  postMessage(message: unknown): void;
}

interface SwExtendableEvent extends Event {
  waitUntil(promise: Promise<unknown>): void;
}

interface SwExtendableMessageEvent extends SwExtendableEvent {
  data: unknown;
}

interface SwNotificationEvent extends SwExtendableEvent {
  notification: Notification & { data?: { url?: string; actionTab?: string } };
}

interface SwPushEvent extends SwExtendableEvent {
  data: { json(): unknown; text(): string } | null;
}

interface SwScope {
  __WB_MANIFEST: Array<PrecacheEntry | string>;
  location: Location;
  skipWaiting(): Promise<void>;
  registration: ServiceWorkerRegistration;
  clients: {
    claim(): Promise<void>;
    matchAll(options?: { type?: 'window'; includeUncontrolled?: boolean }): Promise<SwWindowClient[]>;
    openWindow(url: string): Promise<SwWindowClient | null>;
  };
  addEventListener(type: 'install' | 'activate', listener: (event: SwExtendableEvent) => void): void;
  addEventListener(type: 'message', listener: (event: SwExtendableMessageEvent) => void): void;
  addEventListener(type: 'push', listener: (event: SwPushEvent) => void): void;
  addEventListener(type: 'notificationclick', listener: (event: SwNotificationEvent) => void): void;
}

declare const self: SwScope;

// Clean old caches and take immediate control so broken/outdated shells cannot outlive API deployments
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
clientsClaim();

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Strictly never cache sensitive financial API calls
registerRoute(
  ({ url }) => url.pathname.startsWith('/api/'),
  new NetworkOnly()
);

// Cache typography assets safely
registerRoute(
  ({ url }) =>
    url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'rival2027-fonts-v1',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 16, maxAgeSeconds: 60 * 60 * 24 * 365 }),
    ],
  })
);

// Offline fallback for navigation requests when shell isn't matched
setCatchHandler(async ({ request }) => {
  if (request.destination === 'document') {
    const cachedOffline = await matchPrecache('/offline.html');
    if (cachedOffline) return cachedOffline;
  }
  return Response.error();
});

// Support explicit SKIP_WAITING messages as well as automatic activation
self.addEventListener('message', (event) => {
  const data = event.data as { type?: string } | undefined;
  if (data?.type === 'SKIP_WAITING') {
    void self.skipWaiting();
  }
});

// Real Web Push handler
self.addEventListener('push', (event) => {
  let payload: {
    title?: string;
    body?: string;
    url?: string;
    tag?: string;
    actionTab?: string;
  } = {};

  if (event.data) {
    try {
      payload = event.data.json() as typeof payload;
    } catch {
      payload = { body: event.data.text() };
    }
  }

  const title = payload.title || 'RIVAL 2027';
  const body = payload.body || 'New competition update waiting.';
  const url = payload.url || '/';
  const tag = payload.tag || 'rival2027-alert';
  const actionTab = payload.actionTab || 'dashboard';

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag,
      data: { url, actionTab },
    })
  );
});

// Deep-link into existing standalone PWA window or open fresh one on tap
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetUrl = data.url || '/';
  const actionTab = data.actionTab || 'dashboard';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url.includes(self.location.origin)) {
            client.postMessage({ type: 'NAVIGATE_TAB', actionTab });
            return client.focus();
          }
        }
        return self.clients.openWindow(targetUrl);
      })
  );
});
