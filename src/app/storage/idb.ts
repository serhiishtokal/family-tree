// Минимальная обёртка над IndexedDB — встроенной базой данных браузера.
// Отдельная библиотека не нужна: операций мало, а лишний код увеличивает FamilyTree.html.
//
// Хранилища:
//   trees     — рабочая копия каждого древа (последнее состояние), ключ — id древа
//   snapshots — автокопии (последние 10 на древо)

const DB_NAME = 'family-tree.v2.archives';
const DB_VERSION = 1;

export type StoreName = 'trees' | 'snapshots';

let dbPromise: Promise<IDBDatabase> | null = null;

const promisify = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

export function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB недоступна'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('trees')) db.createObjectStore('trees', { keyPath: 'treeId' });
        if (!db.objectStoreNames.contains('snapshots')) {
          const s = db.createObjectStore('snapshots', { keyPath: 'id', autoIncrement: true });
          s.createIndex('treeId', 'treeId');
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('IndexedDB заблокирована другой вкладкой'));
    });
    // Если открыть не удалось — в следующий раз попробуем снова
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}

async function store(name: StoreName, mode: IDBTransactionMode): Promise<IDBObjectStore> {
  const db = await openDb();
  return db.transaction(name, mode).objectStore(name);
}

export async function idbGet<T>(name: StoreName, key: IDBValidKey): Promise<T | undefined> {
  return promisify((await store(name, 'readonly')).get(key)) as Promise<T | undefined>;
}

export async function idbGetAll<T>(name: StoreName): Promise<T[]> {
  return promisify((await store(name, 'readonly')).getAll()) as Promise<T[]>;
}

export async function idbGetAllByIndex<T>(name: StoreName, index: string, value: IDBValidKey): Promise<T[]> {
  return promisify((await store(name, 'readonly')).index(index).getAll(value)) as Promise<T[]>;
}

// A successful request can still be rolled back, for example when storage
// runs out. Only a completed transaction is a durable recovery point.
async function commit(name: StoreName, change: (store: IDBObjectStore) => void): Promise<void> {
  const db = await openDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(name, 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('Storage write aborted'));
    change(tx.objectStore(name));
  });
}

export function idbPut(name: StoreName, value: unknown, key?: IDBValidKey): Promise<void> {
  return commit(name, (store) => store.put(value, key));
}

export function idbDelete(name: StoreName, key: IDBValidKey): Promise<void> {
  return commit(name, (store) => store.delete(key));
}
