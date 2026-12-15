// Workspace snapshots.
//
// The bench used to rebuild its scene from the script and the saved imports on every visit, so
// hand edits and deletions were lost. A workspace snapshot keeps the actual scene instead: the
// full object graph, materials, textures and custom lights. Snapshots are structured JSON, which
// is too large for localStorage once textures are involved, so they live in IndexedDB.
const DB_NAME = 'bench.workspace.v1';
const STORE = 'snapshots';
const FALLBACK_PREFIX = 'bench.workspace.';

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') { resolve(null); return; }
    let request;
    try {
      request = indexedDB.open(DB_NAME, 1);
    } catch {
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
  return dbPromise;
}

async function readDb(key) {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readonly');
      const get = tx.objectStore(STORE).get(key);
      get.onsuccess = () => resolve(get.result || null);
      get.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeDb(record) {
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(record);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

function readFallback(key) {
  try {
    const raw = localStorage.getItem(FALLBACK_PREFIX + key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeFallback(record) {
  try {
    localStorage.setItem(FALLBACK_PREFIX + record.key, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

/** Save one named workspace. Resolves false when the device cannot store it. */
export async function saveWorkspace(key, value) {
  if (!key || value === undefined) return false;
  const record = { key, value, at: Date.now() };
  const saved = await writeDb(record);
  if (saved) return true;
  return writeFallback(record);
}

/** Read a saved workspace, or null when there is none. */
export async function loadWorkspace(key) {
  if (!key) return null;
  const record = await readDb(key);
  if (record && record.value !== undefined) return record;
  return readFallback(key);
}

/** Forget one named workspace. */
export async function clearWorkspace(key) {
  const db = await openDb();
  if (db) {
    await new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).delete(key);
        tx.oncomplete = resolve;
        tx.onerror = resolve;
        tx.onabort = resolve;
      } catch {
        resolve();
      }
    });
  }
  try { localStorage.removeItem(FALLBACK_PREFIX + key); } catch { /* ignore */ }
}
