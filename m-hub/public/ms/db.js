// L'Arts Mail Sender — ที่เก็บข้อมูลในเบราว์เซอร์ (IndexedDB) แยกจากเครื่องมืออื่น
// เก็บงาน รายชื่อ เทมเพลต สมุดรายชื่อ และค่าตั้ง — ไม่เก็บเนื้อหาเอกสาร และไม่เก็บ token ของ Google/Microsoft
const DB_NAME = 'larts-mail-sender';
const STORES = ['jobs', 'templates', 'contacts', 'meta'];

let dbp;
const open = () => (dbp ||= new Promise((resolve, reject) => {
  const req = indexedDB.open(DB_NAME, 1);
  req.onupgradeneeded = () => { for (const s of STORES) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s, { keyPath: 'id' }); };
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
}));
async function run(store, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const r = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(r && 'result' in r ? r.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

const listeners = new Set();
const emit = (t) => { for (const fn of listeners) { try { fn(t); } catch (e) { console.error(e); } } };
export const newId = (p = '') => p + (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

export const db = {
  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  async list(store) { return ((await run(store, 'readonly', (s) => s.getAll())) || []).filter((x) => !x.deleted); },
  async get(store, id) { const x = await run(store, 'readonly', (s) => s.get(id)); return x && !x.deleted ? x : null; },
  async put(store, obj, { silent = false } = {}) {
    const t = new Date().toISOString();
    const rec = { ...obj, id: obj.id || newId(), createdAt: obj.createdAt || t, updatedAt: t };
    await run(store, 'readwrite', (s) => s.put(rec));
    if (!silent) emit(store);
    return rec;
  },
  async remove(store, id) { await run(store, 'readwrite', (s) => s.delete(id)); emit(store); },
  async getMeta(key, fallback) { const x = await run('meta', 'readonly', (s) => s.get(key)); return x ? x.value : fallback; },
  async setMeta(key, value) { await run('meta', 'readwrite', (s) => s.put({ id: key, value })); },
  async exportAll() {
    const data = {};
    for (const s of ['jobs', 'templates', 'contacts']) data[s] = await run(s, 'readonly', (x) => x.getAll());
    const settings = await this.getMeta('settings', {});
    return { app: 'larts-mail-sender', schema: 1, exportedAt: new Date().toISOString(), settings, data };
  },
  async importAll(json) {
    if (!json || json.app !== 'larts-mail-sender') throw new Error('ไม่ใช่ไฟล์สำรองของ L\'Arts Mail Sender');
    let n = 0;
    for (const s of ['templates', 'contacts', 'jobs']) {
      const mine = new Map(((await run(s, 'readonly', (x) => x.getAll())) || []).map((x) => [x.id, x]));
      for (const x of json.data[s] || []) {
        const cur = mine.get(x.id);
        if (!cur || String(x.updatedAt) > String(cur.updatedAt)) { await run(s, 'readwrite', (st) => st.put(x)); n++; }
      }
    }
    if (json.settings) await this.setMeta('settings', { ...(await this.getMeta('settings', {})), ...json.settings });
    emit('*');
    return n;
  },
};
