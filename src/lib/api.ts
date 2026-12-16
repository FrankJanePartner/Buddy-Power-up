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
    throw new Error(errMsg);
  }
  return data as T;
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

  getWorkspace: (competitionId?: string) =>
    apiRequest<WorkspacePayload>(
      competitionId
        ? `/api/workspace?competitionId=${encodeURIComponent(competitionId)}`
        : '/api/workspace'
    ),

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

  createCompetition: (body: { name: string; year: number; sourceCompetitionId?: string }) =>
    apiRequest<{ competitionId: string }>('/api/competitions', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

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

  verifyIncome: (id: string, body: { action: string; note?: string }) =>
    apiRequest(`/api/incomes/${encodeURIComponent(id)}/verification`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  uploadEvidence: (
    incomeId: string,
    body: { fileName: string; mimeType: string; dataBase64: string; redactedNote?: string }
  ) =>
    apiRequest(`/api/incomes/${encodeURIComponent(incomeId)}/evidence`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  createStream: (body: Record<string, unknown>) =>
    apiRequest('/api/streams', { method: 'POST', body: JSON.stringify(body) }),

  updateStream: (id: string, body: Record<string, unknown>) =>
    apiRequest(`/api/streams/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  deleteStream: (id: string) =>
    apiRequest(`/api/streams/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  createGoal: (body: Record<string, unknown>) =>
    apiRequest('/api/goals', { method: 'POST', body: JSON.stringify(body) }),

  contributeGoal: (id: string, amountMajor: string) =>
    apiRequest(`/api/goals/${encodeURIComponent(id)}/contribute`, {
      method: 'POST',
      body: JSON.stringify({ amountMajor }),
    }),

  deleteGoal: (id: string) =>
    apiRequest(`/api/goals/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  submitReview: (body: Record<string, unknown>) =>
    apiRequest('/api/reviews', { method: 'POST', body: JSON.stringify(body) }),

  toggleCommitment: (id: string) =>
    apiRequest(`/api/commitments/${encodeURIComponent(id)}/toggle`, { method: 'POST' }),

  acknowledgeCommitment: (id: string) =>
    apiRequest(`/api/commitments/${encodeURIComponent(id)}/acknowledge`, { method: 'POST' }),

  createQuest: (body: Record<string, unknown>) =>
    apiRequest('/api/quests', { method: 'POST', body: JSON.stringify(body) }),

  updateQuest: (id: string, body: Record<string, unknown>) =>
    apiRequest(`/api/quests/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  deleteQuest: (id: string) =>
    apiRequest(`/api/quests/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  createOpportunity: (body: Record<string, unknown>) =>
    apiRequest('/api/opportunities', { method: 'POST', body: JSON.stringify(body) }),

  updateOpportunity: (id: string, body: Record<string, unknown>) =>
    apiRequest(`/api/opportunities/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  bookmarkOpportunity: (id: string) =>
    apiRequest(`/api/opportunities/${encodeURIComponent(id)}/bookmark`, { method: 'POST' }),

  addComment: (body: { targetType: string; targetId: string; body: string; competitionId: string }) =>
    apiRequest('/api/comments', { method: 'POST', body: JSON.stringify(body) }),

  reactActivity: (id: string, emoji: string) =>
    apiRequest(`/api/activities/${encodeURIComponent(id)}/react`, {
      method: 'POST',
      body: JSON.stringify({ emoji }),
    }),

  markNotificationsRead: (id?: string) =>
    apiRequest('/api/notifications/read', {
      method: 'POST',
      body: JSON.stringify({ id }),
    }),

  updateAchievementThreshold: (id: string, threshold: number) =>
    apiRequest(`/api/achievements/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ threshold }),
    }),

  deleteAccount: () => apiRequest('/api/account', { method: 'DELETE' }),
};

export function connectRealtime(
  token: string,
  handlers: {
    onRefresh: () => void;
    onPresence: (onlineUserIds: string[]) => void;
  }
) {
  let closed = false;
  let ws: WebSocket | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  const connect = () => {
    if (closed) return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    ws.onopen = () => {
      ws?.send(JSON.stringify({ type: 'auth', token }));
    };
    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as {
          type?: string;
          data?: { onlineUserIds?: string[] };
        };
        if (msg.type === 'workspace:refresh') {
          handlers.onRefresh();
        } else if (msg.type === 'presence:update' && Array.isArray(msg.data?.onlineUserIds)) {
          handlers.onPresence(msg.data.onlineUserIds);
        }
      } catch {
        // ignore
      }
    };
    ws.onclose = () => {
      if (!closed) {
        retryTimer = setTimeout(connect, 3000);
      }
    };
  };

  connect();

  return () => {
    closed = true;
    if (retryTimer) clearTimeout(retryTimer);
    ws?.close();
  };
}
