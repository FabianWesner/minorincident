// One entry per asset and task. Metadata and payload change in one transaction
// so concurrent loads cannot spend the same free space. No dependency on storage.
const version = 'film-2';
const limit = 320 * 1024 * 1024;
type Entry = { key: string; bytes: number; time: number; version: string };
let db: Promise<IDBDatabase | undefined> | undefined;
// Only the page that created the empty database can predict a miss
// without queuing a read behind the previous body's writes. Other tabs can
// add entries concurrently, so a missed opportunity still falls back to conversion.
let writtenHere: Set<string> | undefined;
export const reuse = { hits: 0, misses: 0, writes: 0, errors: 0 };

export async function identity(bytes: ArrayBuffer) {
  try {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
  } catch {
    return undefined;
  }
}

function database() {
  return (db ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('film-prepared', 1);
    req.onupgradeneeded = () => {
      writtenHere = new Set();
      req.result.createObjectStore('values');
      req.result.createObjectStore('sizes', { keyPath: 'key' });
    };
    req.onblocked = req.onerror = () => reject(Error('Storage unavailable'));
    req.onsuccess = () => {
      const store = req.result;
      store.onversionchange = () => store.close();
      resolve(store);
    };
  }).catch(() => {
    reuse.errors++;
    return undefined;
  }));
}

export async function read<T>(key: string): Promise<T | undefined> {
  const store = await database();
  if (!store) return;
  if (writtenHere && !writtenHere.has(key)) {
    reuse.misses++;
    return;
  }
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const req = store
        .transaction('values')
        .objectStore('values')
        .get(version + key);
      req.onsuccess = () => {
        if (req.result) reuse.hits++;
        else reuse.misses++;
        resolve(req.result);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    reuse.errors++;
    return;
  }
}

export function prune(entries: Entry[], next: Entry, capacity = limit) {
  const drop: string[] = [];
  let total = next.bytes;
  for (const item of entries.sort((a, b) => b.time - a.time)) {
    if (item.key === next.key) continue;
    if (item.version !== version || total + item.bytes > capacity) drop.push(item.key);
    else total += item.bytes;
  }
  return drop;
}

export async function remember(key: string, value: unknown, bytes: number) {
  if (bytes > limit || bytes <= 0) return;
  const store = await database();
  if (!store) return;
  try {
    const tx = store.transaction(['sizes', 'values'], 'readwrite');
    writtenHere?.add(key);
    const sizes = tx.objectStore('sizes'),
      values = tx.objectStore('values');
    const next = { key: version + key, bytes, time: Date.now(), version };
    const all = sizes.getAll();
    all.onsuccess = () => {
      try {
        for (const old of prune(all.result, next)) {
          values.delete(old);
          sizes.delete(old);
        }
        sizes.put(next);
        values.put(value, next.key);
      } catch {
        tx.abort();
      }
    };
    tx.oncomplete = () => {
      reuse.writes++;
    };
    tx.onabort = () => {
      reuse.errors++;
    };
  } catch {
    reuse.errors++;
  }
}
