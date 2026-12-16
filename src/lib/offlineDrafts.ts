import type { CurrencyCode, IncomeSourceNature } from '../shared/types.ts';

const DB_NAME = 'rival2027_offline_v1';
const DB_VERSION = 1;
const DRAFTS_STORE = 'drafts';
const OUTBOX_STORE = 'pendingIncomes';

export interface PendingOfflineIncome {
  id: string;
  userId: string;
  competitionId: string;
  idempotencyKey: string;
  createdAt: string;
  lastError: string | null;
  payload: {
    competitionId: string;
    streamId: string | null;
    categorySlug: string;
    categoryName: string;
    sourceNature: IncomeSourceNature;
    sourceName: string;
    description: string;
    isSensitiveDescription: boolean;
    currency: CurrencyCode;
    grossAmountMajor: string;
    directExpenseMajor: string;
    exchangeRateMajor?: string;
    dateReceived: string;
    paymentReference: string;
    isRealized: boolean;
    requestVerification: boolean;
    idempotencyKey: string;
  };
}

interface StoredDraftRecord {
  key: string; // `${userId}:${draftId}`
  userId: string;
  updatedAt: string;
  value: unknown;
}

const memoryDrafts = new Map<string, StoredDraftRecord>();
const memoryOutbox = new Map<string, PendingOfflineIncome>();

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(DRAFTS_STORE)) {
          const ds = db.createObjectStore(DRAFTS_STORE, { keyPath: 'key' });
          ds.createIndex('userId', 'userId', { unique: false });
        }
        if (!db.objectStoreNames.contains(OUTBOX_STORE)) {
          const os = db.createObjectStore(OUTBOX_STORE, { keyPath: 'id' });
          os.createIndex('userId', 'userId', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function txPromise<T>(
  db: IDBDatabase,
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req = fn(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveFormDraft(userId: string, draftId: string, value: unknown): Promise<void> {
  const key = `${userId}:${draftId}`;
  const record: StoredDraftRecord = {
    key,
    userId,
    updatedAt: new Date().toISOString(),
    value,
  };
  memoryDrafts.set(key, record);
  const db = await openDb();
  if (!db) return;
  try {
    await txPromise(db, DRAFTS_STORE, 'readwrite', (s) => s.put(record));
  } finally {
    db.close();
  }
}

export async function loadFormDraft<T>(userId: string, draftId: string): Promise<T | null> {
  const key = `${userId}:${draftId}`;
  const db = await openDb();
  if (!db) {
    return (memoryDrafts.get(key)?.value as T) ?? null;
  }
  try {
    const rec = (await txPromise(db, DRAFTS_STORE, 'readonly', (s) =>
      s.get(key)
    )) as StoredDraftRecord | undefined;
    return (rec?.value as T) ?? null;
  } finally {
    db.close();
  }
}

export async function clearFormDraft(userId: string, draftId: string): Promise<void> {
  const key = `${userId}:${draftId}`;
  memoryDrafts.delete(key);
  const db = await openDb();
  if (!db) return;
  try {
    await txPromise(db, DRAFTS_STORE, 'readwrite', (s) => s.delete(key));
  } finally {
    db.close();
  }
}

export async function queueOfflineIncome(
  userId: string,
  competitionId: string,
  payload: PendingOfflineIncome['payload']
): Promise<PendingOfflineIncome> {
  const item: PendingOfflineIncome = {
    id: crypto.randomUUID(),
    userId,
    competitionId,
    idempotencyKey: payload.idempotencyKey,
    createdAt: new Date().toISOString(),
    lastError: null,
    payload,
  };
  memoryOutbox.set(item.id, item);
  const db = await openDb();
  if (!db) return item;
  try {
    await txPromise(db, OUTBOX_STORE, 'readwrite', (s) => s.put(item));
  } finally {
    db.close();
  }
  return item;
}

export async function listPendingOfflineIncomes(
  userId: string,
  competitionId?: string
): Promise<PendingOfflineIncome[]> {
  const db = await openDb();
  let items: PendingOfflineIncome[];
  if (!db) {
    items = Array.from(memoryOutbox.values()).filter((i) => i.userId === userId);
  } else {
    try {
      const all = (await txPromise(db, OUTBOX_STORE, 'readonly', (s) =>
        s.getAll()
      )) as PendingOfflineIncome[];
      items = all.filter((i) => i.userId === userId);
    } finally {
      db.close();
    }
  }
  return items
    .filter((i) => !competitionId || i.competitionId === competitionId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function removePendingOfflineIncome(id: string): Promise<void> {
  memoryOutbox.delete(id);
  const db = await openDb();
  if (!db) return;
  try {
    await txPromise(db, OUTBOX_STORE, 'readwrite', (s) => s.delete(id));
  } finally {
    db.close();
  }
}

export async function updatePendingOfflineIncomeError(
  id: string,
  errorMessage: string | null
): Promise<void> {
  const mem = memoryOutbox.get(id);
  if (mem) mem.lastError = errorMessage;
  const db = await openDb();
  if (!db) return;
  try {
    const rec = (await txPromise(db, OUTBOX_STORE, 'readonly', (s) =>
      s.get(id)
    )) as PendingOfflineIncome | undefined;
    if (rec) {
      rec.lastError = errorMessage;
      await txPromise(db, OUTBOX_STORE, 'readwrite', (s) => s.put(rec));
    }
  } finally {
    db.close();
  }
}

export async function clearUserOfflineData(userId: string): Promise<void> {
  for (const [k, v] of memoryDrafts.entries()) {
    if (v.userId === userId) memoryDrafts.delete(k);
  }
  for (const [k, v] of memoryOutbox.entries()) {
    if (v.userId === userId) memoryOutbox.delete(k);
  }
  const db = await openDb();
  if (!db) return;
  try {
    const drafts = (await txPromise(db, DRAFTS_STORE, 'readonly', (s) =>
      s.getAll()
    )) as StoredDraftRecord[];
    for (const d of drafts) {
      if (d.userId === userId) {
        await txPromise(db, DRAFTS_STORE, 'readwrite', (s) => s.delete(d.key));
      }
    }
    const outbox = (await txPromise(db, OUTBOX_STORE, 'readonly', (s) =>
      s.getAll()
    )) as PendingOfflineIncome[];
    for (const o of outbox) {
      if (o.userId === userId) {
        await txPromise(db, OUTBOX_STORE, 'readwrite', (s) => s.delete(o.id));
      }
    }
  } finally {
    db.close();
  }
}
