// ตัวช่วยของงาน: เก็บงานที่เปิดอยู่ในหน่วยความจำ (ตัวเดียวกันทั้งหน้าจอและตัวส่ง), บันทึก, ลายนิ้วมือเนื้อหา, จับคู่, ชื่อไฟล์แนบ, รหัสผ่าน PDF
import { db } from './db.js';
import { matchPeople, matchPages, normName, fullName } from './names.js';
import { varsFor, fill, validateRecipients } from './vars.js';
import { safeName } from '../core/ui.js';

// ---------- งานที่เปิดอยู่ ----------
export async function getLive(app, id) {
  app.live ||= new Map();
  if (app.live.has(id)) return app.live.get(id);
  const j = await db.get('jobs', id);
  if (j) app.live.set(id, j);
  return j;
}
export async function persist(job, { silent = true } = {}) {
  job.updatedAt = new Date().toISOString();
  await db.put('jobs', job, { silent });
}
export function onJob(app, fn) { (app.jobListeners ||= new Set()).add(fn); return () => app.jobListeners.delete(fn); }
export function emitJob(app, job) { for (const fn of app.jobListeners || []) { try { fn(job); } catch (e) { console.error(e); } } }

// ---------- ลายนิ้วมือเนื้อหา: แก้อะไรหลังตรวจตัวอย่าง/ส่งทดสอบ ต้องทำสองขั้นนั้นใหม่ ----------
function cyrb53(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0, ch; i < str.length; i++) { ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
export function contentHash(job) {
  return cyrb53(JSON.stringify({
    t: job.template, cc: job.cc, bcc: job.bcc, rt: job.replyTo, fn: job.fromName, a: job.attach, d: job.docType, e: job.eventName, n: job.name, p: job.provider,
    r: job.recipients.map((r) => [r.rowId, r.email, r.cc, r.bcc, r.fileName, r.fileHash, r.attachName, r.excluded ? 1 : 0, r.confirmed ? 1 : 0, r.matchLevel, r.password]),
  }));
}
export function gatesOk(job) {
  const hsh = contentHash(job);
  return { hash: hsh, previewed: !!job.gates && job.gates.previewed === hsh, tested: !!job.gates && job.gates.tested === hsh };
}

// ---------- จับคู่ผู้รับ ↔ เอกสาร ----------
export function setDoc(job, r, docKey) {
  const d = docKey ? (job.docs || []).find((x) => x.key === docKey) : null;
  r.docKey = d ? d.key : ''; r.fileName = d ? d.name : ''; r.fileHash = d ? d.hash : '';
}
export function runMatch(job) {
  const docs = job.docs || [];
  const people = job.recipients.map((r) => ({ key: r.rowId, first: r.first, last: r.last, id: r.id }));
  if (job.docType === 'C') {
    for (const r of job.recipients) {
      const d = docs.find((x) => x.forRow === r.rowId);
      setDoc(job, r, d && d.key);
      Object.assign(r, { matchLevel: d ? 'green' : 'red', matchScore: d ? 100 : 0, matchMethod: d ? 'generated' : '', candidates: d ? [{ fileKey: d.key, score: 100 }] : [], conflict: false, confirmed: false });
    }
  } else if (job.docType === 'A' || job.docType === 'B') {
    const res = job.docType === 'B'
      ? matchPages(people, docs.map((d) => ({ key: d.key, name: d.orig, text: d.text || '' })))
      : matchPeople(people, docs.map((d) => ({ key: d.key, name: d.orig })));
    for (const r of job.recipients) {
      const m = res.rows.get(r.rowId);
      setDoc(job, r, m && m.fileKey);
      Object.assign(r, { matchLevel: m ? m.level : 'red', matchScore: m ? m.score : 0, matchMethod: m ? m.method || '' : '', candidates: m ? m.candidates : [], conflict: !!(m && m.conflict), confirmed: false });
    }
  } else {
    for (const r of job.recipients) Object.assign(r, { docKey: '', fileName: '', fileHash: '', matchLevel: '', candidates: [], confirmed: false });
  }
  job.matchedAt = new Date().toISOString();
  markConflicts(job);
  applyAttachNames(job);
}
/** ไฟล์เดียวถูกให้หลายคน → แจ้งเตือนทุกแถวที่ชนกัน */
export function markConflicts(job) {
  const by = new Map();
  for (const r of job.recipients) if (r.docKey && !r.excluded) by.set(r.docKey, (by.get(r.docKey) || 0) + 1);
  for (const r of job.recipients) r.shared = !!(r.docKey && by.get(r.docKey) > 1);
}
export const unusedDocs = (job) => { const used = new Set(job.recipients.map((r) => r.docKey).filter(Boolean)); return (job.docs || []).filter((d) => !used.has(d.key)); };

// ---------- ชื่อไฟล์แนบที่ผู้รับเห็น ----------
export function applyAttachNames(job) {
  const tpl = (job.attach && job.attach.nameTpl) || (job.docType === 'B' ? '{ชื่อ} {นามสกุล}' : '');
  for (const r of job.recipients) {
    const d = r.docKey && (job.docs || []).find((x) => x.key === r.docKey);
    if (!d) { r.attachName = ''; continue; }
    const ext = (/(\.[a-z0-9]{2,5})$/i.exec(d.name) || ['', ''])[1];
    r.attachName = tpl ? safeName(fill(tpl, varsFor(r, job)), 'เอกสาร') + ext : d.orig || d.name;
  }
}

// ---------- รหัสผ่าน PDF จากคอลัมน์ ----------
export function applyPasswords(job) {
  const a = job.attach || {};
  const col = a.passwordCol || (job.columnMap && job.columnMap.password) || '';
  for (const r of job.recipients) {
    if (!a.pdfPassword) continue;
    let v = col ? String((r.data || {})[col] ?? '').trim() : r.password || '';
    if (a.passwordTake === 'last4') v = v.replace(/\s|-/g, '').slice(-4);
    else if (a.passwordTake === 'last6') v = v.replace(/\s|-/g, '').slice(-6);
    r.password = v;
  }
  job.passwordHint = a.pdfPassword ? a.passwordHint || '' : '';
}

// ---------- สมุดรายชื่อ ----------
/** เติมอีเมลที่ขาดจากสมุดรายชื่อ และเตือนอีเมลที่ถูกทำเครื่องหมายว่าเลิกใช้ */
export async function applyContacts(list) {
  const contacts = await db.list('contacts');
  const byEmail = new Map(contacts.map((c) => [String(c.email).toLowerCase(), c]));
  const byName = new Map();
  for (const c of contacts) {
    if (c.outdated) continue;
    const k = normName(c.first) + '|' + normName(c.last);
    if (!c.first && !c.last) continue;
    byName.set(k, byName.has(k) ? null : c); // ชื่อซ้ำในสมุด → ไม่เดา
  }
  let filled = 0, outdated = 0;
  for (const r of list) {
    if (!r.email) {
      const c = byName.get(normName(r.first) + '|' + normName(r.last));
      if (c) { r.email = c.email; r.emailFrom = 'สมุดรายชื่อ'; filled++; }
    }
    const c = r.email && byEmail.get(r.email);
    r.outdated = c && c.outdated ? { replacedBy: c.replacedBy || '' } : null;
    if (r.outdated) outdated++;
  }
  validateRecipients(list);
  return { filled, outdated };
}

/** หลังส่ง: บันทึก/อัปเดตผู้รับลงสมุดรายชื่อ */
export async function recordContacts(job) {
  const contacts = await db.list('contacts');
  const byEmail = new Map(contacts.map((c) => [String(c.email).toLowerCase(), c]));
  for (const r of job.recipients) {
    if (r.status !== 'sent' || !r.email || r.contactRecorded) continue;
    const c = byEmail.get(r.email) || { email: r.email, title: r.title, first: r.first, last: r.last, sentCount: 0, source: job.name };
    c.title ||= r.title; c.first ||= r.first; c.last ||= r.last;
    c.lastSentAt = r.sentAt; c.sentCount = (c.sentCount || 0) + 1; c.lastJob = job.name;
    if (r.bounced) { c.bouncedAt = r.bounceAt || new Date().toISOString(); }
    byEmail.set(r.email, await db.put('contacts', c, { silent: true }));
    r.contactRecorded = true;
  }
}

export const displayName = (r) => fullName(r.title, r.first, r.last) || r.email || r.rowId;
