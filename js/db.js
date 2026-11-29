// Хранилище на IndexedDB. Всё лежит на устройстве.
const DB_NAME = 'konspekt';
const DB_VER = 2;
const STORES = { folders: {}, notebooks: {}, pages: { idx: ['notebookId'] }, assets: {}, fonts: {}, palettes: {}, meta: {}, planner: {} };
let dbp;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const rq = indexedDB.open(DB_NAME, DB_VER);
    rq.onupgradeneeded = () => {
      const d = rq.result;
      for (const [name, cfg] of Object.entries(STORES)) {
        const st = d.objectStoreNames.contains(name) ? rq.transaction.objectStore(name) : d.createObjectStore(name, { keyPath: 'id' });
        (cfg.idx || []).forEach((i) => { if (!st.indexNames.contains(i)) st.createIndex(i, i); });
      }
    };
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  });
  return dbp;
}

function tx(store, mode, fn) {
  return open().then((d) => new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    let out;
    const r = fn(t.objectStore(store));
    if (r && 'onsuccess' in r) r.onsuccess = () => { out = r.result; };
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  }));
}

export const db = {
  open,
  get: (store, id) => tx(store, 'readonly', (s) => s.get(id)),
  all: (store) => tx(store, 'readonly', (s) => s.getAll()),
  put: (store, obj) => tx(store, 'readwrite', (s) => s.put(obj)),
  putMany: (store, arr) => tx(store, 'readwrite', (s) => { arr.forEach((o) => s.put(o)); }),
  del: (store, id) => tx(store, 'readwrite', (s) => s.delete(id)),
  delMany: (store, ids) => tx(store, 'readwrite', (s) => { ids.forEach((i) => s.delete(i)); }),
  clear: (store) => tx(store, 'readwrite', (s) => s.clear()),
  byIndex: (store, index, key) => tx(store, 'readonly', (s) => s.index(index).getAll(key)),
  async getMeta(key, def) { const r = await this.get('meta', key); return r ? r.value : def; },
  setMeta: (key, value) => tx('meta', 'readwrite', (s) => s.put({ id: key, value })),
  async estimate() { try { return await navigator.storage.estimate(); } catch { return null; } },
  async persist() { try { return await navigator.storage.persist(); } catch { return false; } },
};

// ---- Картинки и прочие файлы (Blob) ----
const urlCache = new Map();
export const assets = {
  async put(blob, meta = {}) {
    const id = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    await db.put('assets', { id, blob, type: blob.type, name: meta.name || '', w: meta.w, h: meta.h, kind: meta.kind || 'image' });
    return id;
  },
  async get(id) { return db.get('assets', id); },
  async url(id) {
    if (!id) return '';
    if (urlCache.has(id)) return urlCache.get(id);
    const a = await db.get('assets', id);
    if (!a) return '';
    const u = URL.createObjectURL(a.blob);
    urlCache.set(id, u);
    return u;
  },
  async remove(id) { urlCache.delete(id); return db.del('assets', id); },
};
