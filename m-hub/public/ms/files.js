// ไฟล์ของงาน (ไฟล์ที่คัดลอก/แยก/สร้าง) เก็บในพื้นที่ส่วนตัวของเบราว์เซอร์ (IndexedDB แยกฐาน) — ไม่แตะไฟล์ต้นฉบับ
// ลบได้ทีละไฟล์ (หลังส่งสำเร็จ) หรือทั้งงาน (ปิดงาน)
const DB = 'larts-mail-files';
let dbp;
const open = () => (dbp ||= new Promise((resolve, reject) => {
  const req = indexedDB.open(DB, 1);
  req.onupgradeneeded = () => { const s = req.result.createObjectStore('files', { keyPath: 'key' }); s.createIndex('job', 'jobId'); };
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
}));
async function tx(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction('files', mode);
    const r = fn(t.objectStore('files'));
    t.oncomplete = () => resolve(r && 'result' in r ? r.result : undefined);
    t.onerror = () => reject(t.error);
  });
}

export const fileKey = (jobId, name) => `${jobId}/${name}`;

/** เก็บไฟล์ของงาน คืนชื่อที่ใช้จริง (ชื่อซ้ำเติม _1, _2) */
export async function putFile(jobId, name, blob, { unique = true } = {}) {
  let n = name;
  if (unique) {
    const m = /^(.*?)(\.[^.]+)?$/.exec(name);
    for (let i = 1; await getFile(jobId, n); i++) n = `${m[1]}_${i}${m[2] || ''}`;
  }
  await tx('readwrite', (s) => s.put({ key: fileKey(jobId, n), jobId, name: n, blob, size: blob.size, type: blob.type, at: Date.now() }));
  return n;
}
export async function getFile(jobId, name) {
  const r = await tx('readonly', (s) => s.get(fileKey(jobId, name)));
  return r ? new File([r.blob], r.name, { type: r.type || r.blob.type }) : null;
}
export async function removeFile(jobId, name) { await tx('readwrite', (s) => s.delete(fileKey(jobId, name))); }
export async function listFiles(jobId) {
  return (await tx('readonly', (s) => s.index('job').getAll(jobId))) || [];
}
export async function removeJobFiles(jobId) {
  const all = await listFiles(jobId);
  await tx('readwrite', (s) => { for (const f of all) s.delete(f.key); });
  return all.length;
}
export async function jobUsage(jobId) {
  const all = await listFiles(jobId);
  return { count: all.length, bytes: all.reduce((a, f) => a + (f.size || 0), 0) };
}
