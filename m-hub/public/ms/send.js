// ตัวส่งงาน: เตรียมอีเมลรายคน → ส่งทีละฉบับ หน่วงเวลา, quota/วัน, ทำต่อหลังปิด, ไม่ส่งซ้ำ, ลองใหม่, หยุดเมื่อผิดซ้ำ, dry run
import { db } from './db.js';
import { getFile, removeFile } from './files.js';
import { renderEmail, varsFor } from './vars.js';
import { buildMessage } from './mime.js';
import { encryptPdf } from './pdfcrypt.js';
import { EMAIL_RE } from './names.js';
import { splitEmails } from '../core/eml.js';
import { SendError } from './providers.js';

export const DEFAULTS = { minDelay: 2, maxDelay: 5, dailyQuota: 1500, resumeTime: '08:30', attachLimitMB: 18, retryMs: [5000, 15000, 45000], stopAfterFailures: 3 };

// ---------- ตัวจับเวลาใน Web Worker (แท็บอยู่เบื้องหลังก็ไม่ช้าลง) ----------
let tw, twId = 0;
const twWait = new Map();
export function wait(ms, signal) {
  if (ms <= 0) return Promise.resolve();
  if (!tw && typeof Worker !== 'undefined') {
    tw = new Worker(URL.createObjectURL(new Blob(['onmessage=(e)=>setTimeout(()=>postMessage(e.data.id),e.data.ms)'], { type: 'text/javascript' })));
    tw.onmessage = (e) => { const f = twWait.get(e.data); twWait.delete(e.data); f && f(); };
  }
  return new Promise((resolve) => {
    const id = ++twId;
    twWait.set(id, resolve);
    if (tw) tw.postMessage({ id, ms }); else setTimeout(() => { twWait.delete(id); resolve(); }, ms);
    signal && signal.addEventListener('abort', () => { twWait.delete(id); resolve(); }, { once: true });
  });
}

// ---------- กติกาว่าแถวไหนส่งได้ ----------
export function blockReason(r, job) {
  if (!r.email) return 'ไม่มีอีเมล';
  if (!EMAIL_RE.test(r.email)) return 'อีเมลผิดรูปแบบ';
  if (r.excluded) return 'เลือกไม่ส่งแถวนี้';
  if (job.docType !== 'none') {
    if (!r.fileName) return 'ไม่มีเอกสาร';
    if (r.matchLevel === 'yellow' && !r.confirmed) return 'ยังไม่ได้ยืนยันการจับคู่';
    if (r.matchLevel === 'red') return 'ไม่มีเอกสารที่ตรงกัน';
  }
  if (job.attach && job.attach.pdfPassword && /\.pdf$/i.test(r.fileName || '') && !r.password) return 'ไม่มีรหัสผ่าน PDF ของแถวนี้';
  return '';
}

/** กำหนดสถานะก่อนส่ง: ready / skipped (+เหตุผล) และกันเอกสารเดียวกันถึงคนเดิมซ้ำ */
export function prepareStatuses(job) {
  const seen = new Set();
  for (const r of job.recipients) {
    if (['sent', 'sending', 'uncertain'].includes(r.status)) { seen.add(r.email + '|' + (r.fileHash || r.fileName)); continue; }
    const why = blockReason(r, job);
    const key = r.email + '|' + (r.fileHash || r.fileName || '');
    if (why) { r.status = 'skipped'; r.error = why; continue; }
    if (seen.has(key)) { r.status = 'skipped'; r.error = 'ส่งเอกสารเดียวกันถึงคนนี้ไปแล้วในงานนี้'; continue; }
    seen.add(key);
    if (r.status !== 'failed') { r.status = 'ready'; r.error = ''; }
    r.msgId ||= `${job.id.slice(0, 8)}.${r.rowId}.${Math.random().toString(36).slice(2, 10)}@larts-mail.m-hub`;
  }
  return counts(job);
}

export function counts(job) {
  const c = { total: job.recipients.length, ready: 0, sent: 0, failed: 0, skipped: 0, sending: 0, uncertain: 0, dry: 0, bounced: 0 };
  for (const r of job.recipients) {
    if (r.status === 'dry-ok') c.dry++;
    else if (r.status in c) c[r.status]++;
    if (r.bounced) c.bounced++;
  }
  return c;
}

// ---------- quota ต่อวันต่อบัญชี ----------
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export async function sentToday(account) { const m = await db.getMeta('sentCounts', {}); return m[today() + '|' + account] || 0; }
async function addSent(account) { const m = await db.getMeta('sentCounts', {}); const k = today() + '|' + account; m[k] = (m[k] || 0) + 1; await db.setMeta('sentCounts', m); }
export function nextDayAt(hhmm) {
  const [h, m] = String(hhmm || '08:30').split(':').map(Number);
  const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(h || 8, m || 0, 0, 0);
  return d.toISOString();
}

// ---------- เตรียมอีเมล 1 ฉบับ ----------
/**
 * คืน { raw, graph, subject, size, attachName, link } — test: { to } ส่งเข้าอีเมลทดสอบแทนผู้รับจริง (ไม่ใส่ CC/BCC)
 */
export async function composeFor(job, r, provider, { test = null, dry = false } = {}) {
  const account = provider && provider.account ? provider.account : { email: job.fromEmail || 'me@example.com', name: '' };
  let link = r.driveLink || '';
  let attachment = null;
  if (r.fileName) {
    const file = await getFile(job.id, r.fileName);
    if (!file) throw new SendError('bad', 'ไม่พบไฟล์เอกสารของแถวนี้ในงาน (อาจถูกลบไปแล้ว)');
    let data = new Uint8Array(await file.arrayBuffer());
    let name = r.attachName || r.fileName;
    if (job.attach.pdfPassword && /\.pdf$/i.test(r.fileName) && r.password) data = await encryptPdf(data, r.password);
    const limit = (job.attach.limitMB || DEFAULTS.attachLimitMB) * 1024 * 1024;
    const useLink = job.attach.mode === 'link' || (job.attach.mode === 'auto' && data.length > limit);
    if (useLink) {
      if (!link && !dry && !test) {
        if (provider.id !== 'google') throw new SendError('bad', 'แนบเป็นลิงก์ได้เฉพาะบัญชี Google — ไฟล์ใหญ่เกินจะส่งเป็นไฟล์แนบ');
        if (!provider.has('drive')) throw new SendError('auth', 'ต้องอนุญาตสิทธิ์ Google Drive เพื่อส่งเป็นลิงก์ — กดเชื่อมบัญชีอีกครั้ง');
        job.driveFolderId ||= await provider.driveFolder(`L'Arts Mail Sender – ${job.name}`);
        const up = await provider.driveUpload(new File([data], name, { type: file.type || 'application/pdf' }), { folderId: job.driveFolderId });
        await provider.driveShare(up.id, job.attach.linkAccess === 'anyone' ? { anyone: true } : { email: r.email });
        link = r.driveLink = up.webViewLink;
        r.driveFileId = up.id;
      }
      link ||= '(ลิงก์ Google Drive จะสร้างตอนส่งจริง)';
    } else attachment = { name, type: file.type || (/\.pdf$/i.test(name) ? 'application/pdf' : 'application/octet-stream'), data };
  }
  const p = { ...r, fileName: r.attachName || r.fileName || '', link };
  const tpl = { ...job.template };
  if (link && !/\{ลิงก์เอกสาร\}/.test(tpl.body || '')) tpl.body = (tpl.body || '') + '\n\nเอกสารของท่าน (เปิดดูได้ที่ลิงก์นี้): {ลิงก์เอกสาร}';
  if (job.attach.pdfPassword && job.attach.passwordHint && !/\{คำใบ้รหัสผ่าน\}/.test(tpl.body || '')) tpl.body = (tpl.body || '') + '\n\n{คำใบ้รหัสผ่าน}';
  const email = renderEmail(tpl, p, job);
  const to = test ? test.to : r.email;
  let subject = email.subject, text = email.text, html = email.html;
  if (test) {
    subject = '[ทดสอบ] ' + subject;
    const note = `อีเมลทดสอบจาก L'Arts Mail Sender — ฉบับจริงจะส่งถึง ${r.email}${(job.cc || r.cc || job.bcc || r.bcc) ? ' (ฉบับทดสอบไม่ส่ง CC/BCC)' : ''}`;
    text = note + '\n\n' + text;
    html = `<p style="background:#fdf3e1;color:#9a5b00;padding:8px 12px;border-radius:6px;font-family:sans-serif">${note}</p>` + html;
  }
  const cc = test ? [] : splitEmails([job.cc, r.cc].filter(Boolean).join(','));
  const bcc = test ? [] : splitEmails([job.bcc, r.bcc].filter(Boolean).join(','));
  const fromName = job.fromName || account.name || '';
  const headers = { 'X-LArts-Job': job.id };
  const raw = buildMessage({ from: fromName ? `${fromName} <${account.email}>` : account.email, to, cc: cc.join(', '), bcc: bcc.join(', '), replyTo: job.replyTo, subject, text, html, messageId: test ? undefined : r.msgId, headers, attachments: attachment ? [attachment] : [] });
  return { raw, graph: { to, cc, bcc, replyTo: job.replyTo, subject, html, attachments: attachment ? [attachment] : [], headers }, subject, html, text, to, size: raw.length, attachName: attachment ? attachment.name : '', link, vars: email.vars };
}

// ---------- ส่งทั้งงาน ----------
/**
 * runJob(job, { provider, settings, onUpdate, dry, signal })
 * คืนสถานะงานเมื่อจบ: done / paused-quota / paused-auth / stopped / paused
 */
export async function runJob(job, { provider, settings = {}, onUpdate = () => {}, dry = false, signal } = {}) {
  const S = { ...DEFAULTS, ...settings };
  const save = async () => { await db.put('jobs', job, { silent: true }); onUpdate(job); };
  const log = (msg) => { (job.log ||= []).push({ at: new Date().toISOString(), msg }); if (job.log.length > 300) job.log.shift(); };
  let wakeLock = null;
  try { wakeLock = navigator.wakeLock ? await navigator.wakeLock.request('screen') : null; } catch { wakeLock = null; }
  job.status = 'sending';
  job.stopReason = '';
  job.startedAt ||= new Date().toISOString();
  log(dry ? 'เริ่มทดลองส่ง (dry run)' : 'เริ่มส่งจริง');
  await save();
  let consecutive = 0;
  const account = dry ? 'dry-run' : provider.account.email;
  try {
    const queue = job.recipients.filter((r) => r.status === 'ready');
    for (let qi = 0; qi < queue.length; qi++) {
      const r = queue[qi];
      if (signal && signal.aborted) { job.status = 'paused'; log('หยุดชั่วคราวโดยผู้ใช้'); return job.status; }
      if (r.status !== 'ready') continue; // ป้องกันซ้ำ
      if (!dry && (await sentToday(account)) >= S.dailyQuota) {
        job.status = 'paused-quota'; job.resumeAt = nextDayAt(S.resumeTime);
        log(`ครบ quota ${S.dailyQuota} ฉบับของวันนี้ — จะส่งต่อ ${new Date(job.resumeAt).toLocaleString('th-TH')}`);
        return job.status;
      }
      let attempt = 0;
      for (;;) {
        try {
          if (dry) {
            const m = await composeFor(job, r, provider, { dry: true });
            r.status = 'dry-ok'; r.size = m.size; r.error = '';
            break;
          }
          if (!provider.connected()) throw new SendError('auth', 'การเชื่อมบัญชีหมดอายุ — กด “เชื่อมบัญชีอีกครั้ง” เพื่อส่งต่อ');
          const m = await composeFor(job, r, provider);
          // บันทึก “กำลังส่ง” ก่อนเรียกผู้ให้บริการ: ถ้าเครื่องค้างตรงนี้ จะไม่ส่งซ้ำอัตโนมัติ
          r.status = 'sending'; r.attemptAt = new Date().toISOString();
          await save();
          const res = await provider.send(provider.id === 'google' ? { raw: m.raw } : m.graph);
          r.status = 'sent'; r.sentAt = new Date().toISOString(); r.providerId = res.id || ''; r.error = ''; r.attempts = attempt + 1;
          await addSent(account);
          consecutive = 0;
          // ส่งแล้ว ลบสำเนาเอกสารในพื้นที่ของงานทันที (ข้อมูลส่วนบุคคล)
          // (ถ้าไฟล์เดียวกันยังต้องส่งให้คนอื่นอีก เก็บไว้ก่อน)
          if (r.fileName && !job.keepFiles && !job.recipients.some((x) => x !== r && x.fileName === r.fileName && !['sent', 'skipped'].includes(x.status))) {
            await removeFile(job.id, r.fileName).catch(() => {});
            for (const x of job.recipients) if (x.fileName === r.fileName) x.fileRemoved = true;
          }
          break;
        } catch (e) {
          const kind = e instanceof SendError ? e.kind : 'temp';
          if (r.status === 'sending') r.status = 'ready';
          if (kind === 'auth') { job.status = 'paused-auth'; log(e.message); await save(); return job.status; }
          if (kind === 'quota') { job.status = 'paused-quota'; job.resumeAt = nextDayAt(S.resumeTime); log(e.message); await save(); return job.status; }
          if (kind === 'blocked') { job.status = 'stopped'; job.stopReason = e.message; log('หยุดงาน: ' + e.message); await save(); return job.status; }
          if ((kind === 'temp' || kind === 'rate') && attempt < S.retryMs.length) {
            log(`ฉบับของ ${r.email}: ${e.message} — ลองใหม่ครั้งที่ ${attempt + 1}`);
            await wait((e.retryAfter ? e.retryAfter * 1000 : 0) || S.retryMs[attempt], signal);
            attempt++;
            if (signal && signal.aborted) { job.status = 'paused'; await save(); return job.status; }
            continue;
          }
          r.status = 'failed'; r.error = e.message; r.attempts = attempt + 1; r.failedAt = new Date().toISOString();
          consecutive++;
          log(`ส่งไม่สำเร็จ ${r.email}: ${e.message}`);
          if (consecutive >= S.stopAfterFailures) {
            job.status = 'stopped';
            job.stopReason = `ส่งไม่สำเร็จติดกัน ${consecutive} ฉบับ — หยุดงานไว้ก่อนเพื่อความปลอดภัย ตรวจสาเหตุแล้วกดส่งต่อ`;
            log(job.stopReason);
            await save();
            return job.status;
          }
          break;
        }
      }
      await save();
      if (!dry && qi < queue.length - 1) {
        const ms = (S.minDelay + Math.random() * Math.max(0, S.maxDelay - S.minDelay)) * 1000;
        await wait(ms, signal);
      }
    }
    const c = counts(job);
    job.status = c.ready ? 'paused' : 'done';
    if (job.status === 'done') { job.finishedAt = new Date().toISOString(); log(dry ? `ทดลองส่งครบ ${c.dry} ฉบับ (ไม่ได้ส่งจริง)` : `ส่งเสร็จ: สำเร็จ ${c.sent} · ล้มเหลว ${c.failed} · ข้าม ${c.skipped}`); }
    return job.status;
  } finally {
    await save();
    try { wakeLock && (await wakeLock.release()); } catch { /* ignore */ }
  }
}

/** เปิดแอปใหม่: งานที่ค้าง “กำลังส่ง” → หยุดชั่วคราว และแถว “กำลังส่ง” → “ไม่แน่ใจ” (ไม่ส่งซ้ำอัตโนมัติ) */
export function recoverJob(job) {
  let changed = false;
  if (job.status === 'sending') { job.status = 'paused'; changed = true; (job.log ||= []).push({ at: new Date().toISOString(), msg: 'แอปถูกปิดระหว่างส่ง — หยุดไว้ให้ตรวจก่อนส่งต่อ' }); }
  for (const r of job.recipients || []) if (r.status === 'sending') { r.status = 'uncertain'; r.error = 'แอปปิดระหว่างส่งฉบับนี้ — ไม่แน่ใจว่าส่งถึงหรือยัง'; changed = true; }
  return changed;
}

export { varsFor };
