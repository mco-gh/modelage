// Recent works, kept in IndexedDB in this browser only (images are too big
// for localStorage). Only the newest KEEP are kept.

const KEEP = 12;
let dbPromise;

function db() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('modelage', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('works', { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(mode, fn) {
  return db().then((d) => new Promise((resolve, reject) => {
    const t = d.transaction('works', mode);
    const out = fn(t.objectStore('works'));
    t.oncomplete = () => resolve(out?.result ?? out);
    t.onerror = () => reject(t.error);
  }));
}

export async function listWorks() {
  try {
    const all = await tx('readonly', (s) => s.getAll());
    return all.sort((a, b) => b.created - a.created);
  } catch { return []; }
}

export async function saveWork(work) {
  try {
    await tx('readwrite', (s) => s.put(work));
    const all = await listWorks();
    const old = all.slice(KEEP);
    if (old.length) await tx('readwrite', (s) => old.forEach((w) => s.delete(w.id)));
  } catch {}
}

export async function deleteWork(id) {
  try { await tx('readwrite', (s) => s.delete(id)); } catch {}
}
