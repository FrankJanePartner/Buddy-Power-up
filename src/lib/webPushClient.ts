import { api } from './api.ts';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function detectClientPlatform(): {
  platform: 'android' | 'ios' | 'desktop' | 'unknown';
  deviceLabel: string;
} {
  if (typeof navigator === 'undefined') {
    return { platform: 'unknown', deviceLabel: 'Browser' };
  }
  const ua = navigator.userAgent.toLowerCase();
  const isIOS =
    /iphone|ipad|ipod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIOS) {
    return {
      platform: 'ios',
      deviceLabel: /ipad/.test(ua) ? 'iPad Safari' : 'iPhone Safari',
    };
  }
  if (/android/.test(ua)) {
    return { platform: 'android', deviceLabel: 'Android Chrome' };
  }
  if (/macintosh|windows|linux/.test(ua)) {
    return { platform: 'desktop', deviceLabel: 'Desktop Browser' };
  }
  return { platform: 'unknown', deviceLabel: 'Mobile Browser' };
}

export async function getBrowserPushSubscription(): Promise<PushSubscription | null> {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    return null;
  }
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.getSubscription();
}

export async function enableBrowserWebPush(): Promise<{
  permission: NotificationPermission;
  subscribed: boolean;
  count: number;
}> {
  if (
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    throw new Error('Web Push is not supported in this browser mode.');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { permission, subscribed: false, count: 0 };
  }

  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();

  if (!subscription) {
    const { publicKey } = await api.getVapidPublicKey();
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }

  const { platform, deviceLabel } = detectClientPlatform();
  const res = await api.subscribePush({
    subscription: subscription.toJSON(),
    deviceLabel,
    platform,
  });

  return { permission, subscribed: true, count: res.count };
}

export async function disableBrowserWebPush(): Promise<number> {
  const existing = await getBrowserPushSubscription();
  const endpoint = existing?.endpoint;
  if (existing) {
    await existing.unsubscribe();
  }
  const res = await api.unsubscribePush(endpoint ? { endpoint } : {});
  return res.count;
}
