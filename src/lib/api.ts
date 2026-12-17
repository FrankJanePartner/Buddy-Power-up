import { normalizeWorkspacePayload } from '../shared/finance.ts';
import type {
  PublicArenaStatus,
  PushNotificationStatus,
  StoredPasskeyPublic,
  UserPublic,
  WorkspacePayload,
} from '../shared/types.ts';

// Strictly held in JS/React memory (never written to localStorage/sessionStorage);
// HttpOnly cookie persists standalone PWA sessions across iOS/Android launches.
let memoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export class OfflineNetworkError extends Error {
  constructor(message = 'You are currently offline.') {
    super(message);
    this.name = 'OfflineNetworkError';
  }
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('X-Requested-With', 'RIVAL2027-PWA');
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers,
      credentials: 'include',
    });
  } catch (err) {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new OfflineNetworkError('No network connection. Check Wi-Fi or mobile data and retry.');
    }
    throw err instanceof Error ? new OfflineNetworkError(err.message) : new OfflineNetworkError();
  }

  const text = await res.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text || 'Unexpected server response' };
  }
  if (!res.ok) {
    const errMsg =
      typeof data === 'object' && data && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    throw new ApiError(errMsg, res.status);
  }
  return data as T;
}

async function downloadAuthenticatedFile(path: string, fallbackFileName: string) {
  const headers = new Headers();
  headers.set('X-Requested-With', 'RIVAL2027-PWA');
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }

  const res = await fetch(path, {
    method: 'GET',
    headers,
    credentials: 'include',
  });

  if (!res.ok) {
    const text = await res.text();
    let msg = `Download failed (${res.status})`;
    try {
      const parsed = JSON.parse(text) as { error?: string };
      if (parsed?.error) msg = parsed.error;
    } catch {
      // ignore non-json error
    }
    throw new ApiError(msg, res.status);
  }

  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const fileName = match?.[1] || fallbackFileName;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const api = {
  getPublicStatus: () => apiRequest<PublicArenaStatus>('/api/auth/public-status'),

  getSession: () =>
    apiRequest<{ authenticated: boolean; token?: string; user?: UserPublic }>('/api/auth/session'),

  getInvitePreview: (token: string) =>
    apiRequest<{
      competitionId: string;
      competitionName: string;
      year: number;
      spotsRemaining: number;
      founderName: string;
    }>(`/api/auth/invite/${encodeURIComponent(token)}`),

  register: (body: Record<string, unknown>) =>
    apiRequest<{
      token: string;
      recoveryKey: string;
      user: UserPublic;
      competitionId: string;
    }>('/api/auth/register', { method: 'POST', body: JSON.stringify(body) }),

  login: (body: { identifier: string; password: string }) =>
    apiRequest<{ token: string; user: UserPublic }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getPasskeyRegisterOptions: () =>
    apiRequest<{ challengeId: string; options: unknown }>('/api/auth/passkey/register-options', {
      method: 'POST',
    }),

  verifyPasskeyRegister: (body: { challengeId: string; label?: string; response: unknown }) =>
    apiRequest<{ passkey: StoredPasskeyPublic }>('/api/auth/passkey/register-verify', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getPasskeyLoginOptions: (identifier?: string) =>
    apiRequest<{ challengeId: string; options: unknown }>('/api/auth/passkey/login-options', {
      method: 'POST',
      body: JSON.stringify({ identifier: identifier || '' }),
    }),

  verifyPasskeyLogin: (body: { challengeId: string; response: unknown }) =>
    apiRequest<{ token: string; user: UserPublic }>('/api/auth/passkey/login-verify', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  deletePasskey: (id: string) =>
    apiRequest<{ ok: boolean }>(`/api/auth/passkey/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  logout: () => apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  recoverPassword: (body: { email: string; recoveryKey: string; newPassword: string }) =>
    apiRequest<{ ok: boolean; newRecoveryKey: string; message: string }>(
      '/api/auth/recover-password',
      { method: 'POST', body: JSON.stringify(body) }
    ),

  getVapidPublicKey: () => apiRequest<{ publicKey: string }>('/api/push/vapid-public-key'),

  getPushStatus: () => apiRequest<PushNotificationStatus>('/api/push/status'),

  subscribePush: (body: {
    subscription: PushSubscriptionJSON;
    deviceLabel: string;
    platform: 'android' | 'ios' | 'desktop' | 'unknown';
  }) =>
    apiRequest<{ ok: boolean; subscriptionId: string; count: number }>('/api/push/subscribe', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  unsubscribePush: (body: { endpoint?: string; subscriptionId?: string }) =>
    apiRequest<{ ok: boolean; count: number }>('/api/push/subscribe', {
      method: 'DELETE',
      body: JSON.stringify(body),
    }),

  sendTestPush: () =>
    apiRequest<{ sent: number; failed: number; removedExpired: number }>('/api/push/test', {
      method: 'POST',
    }),

  getWorkspace: async (competitionId?: string): Promise<WorkspacePayload> => {
    const raw = await apiRequest<unknown>(
      competitionId
        ? `/api/workspace?competitionId=${encodeURIComponent(competitionId)}`
        : '/api/workspace'
    );
    return normalizeWorkspacePayload(raw);
  },

  updateProfile: (body: Record<string, unknown>) =>
    apiRequest<{ user: UserPublic }>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  rotateInvite: (competitionId: string) =>
    apiRequest<{ inviteToken: string }>(
      `/api/competitions/${encodeURIComponent(competitionId)}/rotate-invite`,
      { method: 'POST' }
    ),

  proposeAgreement: (body: Record<string, unknown>) =>
    apiRequest('/api/agreement/propose', { method: 'POST', body: JSON.stringify(body) }),

  acceptAgreement: (competitionId: string) =>
    apiRequest('/api/agreement/accept', {
      method: 'POST',
      body: JSON.stringify({ competitionId }),
    }),

  rejectAgreement: (competitionId: string) =>
    apiRequest('/api/agreement/reject', {
      method: 'POST',
      body: JSON.stringify({ competitionId }),
    }),

  createCategory: (body: { name: string; competitionId: string }) =>
    apiRequest('/api/categories', { method: 'POST', body: JSON.stringify(body) }),

  createIncome: (body: Record<string, unknown>) =>
    apiRequest('/api/incomes', { method: 'POST', body: JSON.stringify(body) }),

  updateIncome: (id: string, body: Record<string, unknown>) =>
    apiRequest(`/api/incomes/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  deleteIncome: (id: string) =>
    apiRequest(`/api/incomes/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  acknowledgeIncome: (id: string, note = '') =>
    apiRequest(`/api/incomes/${encodeURIComponent(id)}/acknowledge`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    }),

  createGoal: (body: Record<string, unknown>) =>
    apiRequest('/api/goals', { method: 'POST', body: JSON.stringify(body) }),

  deleteGoal: (id: string) =>
    apiRequest(`/api/goals/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  submitReview: (body: Record<string, unknown>) =>
    apiRequest('/api/reviews', { method: 'POST', body: JSON.stringify(body) }),

  toggleCommitment: (id: string) =>
    apiRequest(`/api/commitments/${encodeURIComponent(id)}/toggle`, { method: 'POST' }),

  acknowledgeCommitment: (id: string) =>
    apiRequest(`/api/commitments/${encodeURIComponent(id)}/acknowledge`, { method: 'POST' }),

  markNotificationsRead: (id?: string) =>
    apiRequest('/api/notifications/read', {
      method: 'POST',
      body: JSON.stringify({ id }),
    }),

  downloadExport: (format: 'csv' | 'json', competitionId: string) =>
    downloadAuthenticatedFile(
      `/api/export/${format}?competitionId=${encodeURIComponent(competitionId)}`,
      `rival-2027-export.${format}`
    ),

  deleteAccount: () => apiRequest('/api/account', { method: 'DELETE' }),
};
