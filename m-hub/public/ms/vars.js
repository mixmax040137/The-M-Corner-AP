// ตัวแปรในอีเมล {ชื่อ} {ชื่อเต็ม} ... และแปลงเนื้อหาแบบจัดรูปแบบง่าย (**ตัวหนา**, *ตัวเอียง*, - รายการ, ลิงก์) เป็น HTML
import { fullName, normName, EMAIL_RE } from './names.js';
import { thaiDate } from '../core/thai.js';

// คอลัมน์ที่ต้องจับคู่ในขั้นที่ 1
export const COLS = [
  ['title', 'คำนำหน้า', [/คำนำหน้า|title|prefix/i]],
  ['first', 'ชื่อ', [/^ชื่อ$|^ชื่อจริง|first\s*name|^name$|^firstname/i]],
  ['last', 'นามสกุล', [/นามสกุล|last\s*name|surname|lastname/i]],
  ['fullName', 'ชื่อ-นามสกุล (ช่องเดียว)', [/ชื่อ\s*[-–]?\s*นามสกุล|ชื่อ-สกุล|full\s*name|ชื่อเต็ม/i]],
  ['email', 'อีเมล', [/อีเมล|e-?mail|mail/i]],
  ['id', 'รหัส (ถ้ามี)', [/รหัส|^id$|เลขประจำตัว|student\s*id|staff\s*id/i]],
  ['cc', 'CC รายคน (ถ้ามี)', [/^cc$|สำเนา/i]],
  ['bcc', 'BCC รายคน (ถ้ามี)', [/^bcc$/i]],
  ['password', 'รหัสผ่าน PDF (ถ้ามี)', [/รหัสผ่าน|password/i]],
];

// แยก "นางสาวสมหญิง รักไทย" ที่อยู่ช่องเดียว → คำนำหน้า / ชื่อ / นามสกุล
const TITLE_RE = /^(ศาสตราจารย์เกียรติคุณ|รองศาสตราจารย์|ผู้ช่วยศาสตราจารย์|ศาสตราจารย์|ว่าที่ร้อยตรี(?:หญิง)?|(?:ผศ|รศ|ศ|อ)\.\s*(?:ดร\.)?|ดร\.|อาจารย์|นางสาว|น\.ส\.|นาย|นาง|Mr\.?|Mrs\.?|Ms\.?|Miss|Dr\.?|Assoc\.\s*Prof\.?|Asst\.\s*Prof\.?|Prof\.?)\s*/i;
export function splitFullName(s) {
  let t = String(s || '').trim().replace(/\s+/g, ' ');
  let title = '';
  for (let i = 0; i < 3; i++) { const m = t.match(TITLE_RE); if (!m || t.length - m[0].length < 2) break; title += m[1]; t = t.slice(m[0].length); }
  const parts = t.split(' ');
  return { title, first: parts[0] || '', last: parts.slice(1).join(' ') };
}

/** แถวจากไฟล์ → ผู้รับ { rowId, title, first, last, email, id, cc, bcc, password, data, issues[] } */
export function toRecipients(rows, map) {
  const get = (r, k) => (map[k] ? String(r[map[k]] ?? '').trim() : '');
  const list = rows.map((r, i) => {
    let title = get(r, 'title'), first = get(r, 'first'), last = get(r, 'last');
    if (!first && map.fullName) { const s = splitFullName(get(r, 'fullName')); title = title || s.title; first = s.first; last = s.last; }
    const email = get(r, 'email').replace(/^mailto:/i, '').toLowerCase();
    return { rowId: 'r' + (i + 1), title, first, last, email, id: get(r, 'id'), cc: get(r, 'cc'), bcc: get(r, 'bcc'), password: get(r, 'password'), data: r, issues: [] };
  });
  return validateRecipients(list);
}

/** ตรวจรายชื่อ: ไม่มีอีเมล / ผิดรูปแบบ / อีเมลซ้ำ / ไม่มีชื่อ / ชื่อซ้ำ / อีเมลเลิกใช้ (จากสมุดรายชื่อ) — เขียนทับ issues ของทุกแถว */
export function validateRecipients(list) {
  const seen = new Map(), names = new Map();
  for (const p of list) {
    const issues = [];
    p.email = String(p.email || '').trim().replace(/^mailto:/i, '').toLowerCase();
    if (!p.email) issues.push('ไม่มีอีเมล');
    else if (!EMAIL_RE.test(p.email)) issues.push('อีเมลผิดรูปแบบ');
    else if (seen.has(p.email)) issues.push(`อีเมลซ้ำกับแถว ${seen.get(p.email)}`);
    else seen.set(p.email, p.rowId.slice(1));
    if (!p.first && !p.last) issues.push('ไม่มีชื่อ');
    else {
      const k = normName(p.first) + '|' + normName(p.last);
      if (names.has(k)) issues.push(`ชื่อซ้ำกับแถว ${names.get(k)}`);
      else names.set(k, p.rowId.slice(1));
    }
    if (p.outdated) issues.push('อีเมลนี้ถูกทำเครื่องหมายว่าเลิกใช้แล้วในสมุดรายชื่อ' + (p.outdated.replacedBy ? ` (อีเมลใหม่: ${p.outdated.replacedBy})` : ''));
    p.issues = issues;
  }
  return list;
}

/** ตัวแปรของผู้รับ 1 คน */
export function varsFor(p, job = {}) {
  const v = {
    คำนำหน้า: p.title, ชื่อ: p.first, นามสกุล: p.last, ชื่อเต็ม: fullName(p.title, p.first, p.last), 'ชื่อ-นามสกุล': [p.first, p.last].filter(Boolean).join(' '),
    อีเมล: p.email, รหัส: p.id, ชื่องาน: job.eventName || job.name || '', วันนี้: thaiDate(), คำใบ้รหัสผ่าน: job.passwordHint || (job.attach && job.attach.pdfPassword ? job.attach.passwordHint || '' : ''),
    ไฟล์แนบ: p.fileName || '', ลิงก์เอกสาร: p.link || '',
  };
  for (const [k, val] of Object.entries(p.data || {})) if (!(k in v)) v[k] = String(val ?? '');
  return v;
}

const VAR_RE = /\{([^{}\n]{1,40})\}/g;
export const usedVars = (s) => [...new Set([...String(s || '').matchAll(VAR_RE)].map((m) => m[1].trim()))];
export function fill(s, vars) {
  return String(s || '').replace(VAR_RE, (m, k) => (k.trim() in vars ? String(vars[k.trim()] ?? '') : m));
}
export const unknownVars = (s, vars) => usedVars(s).filter((k) => !(k in vars));

// ---------- เนื้อหาอีเมล: ข้อความ → HTML แบบง่าย ----------
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function inline(s) {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/(^|[\s(])\*(?!\s)(.+?)\*(?=[\s).,!?]|$)/g, '$1<i>$2</i>')
    .replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, '<a href="$1">$1</a>');
}
export function toHtml(text) {
  const blocks = String(text || '').replace(/\r/g, '').split(/\n{2,}/);
  const html = blocks.map((b) => {
    const lines = b.split('\n');
    if (lines.every((l) => /^\s*[-•]\s+/.test(l))) return '<ul>' + lines.map((l) => '<li>' + inline(l.replace(/^\s*[-•]\s+/, '')) + '</li>').join('') + '</ul>';
    return '<p>' + lines.map(inline).join('<br>') + '</p>';
  }).join('\n');
  return `<div style="font-family:Sarabun,'TH Sarabun New',Tahoma,Arial,sans-serif;font-size:15px;line-height:1.6;color:#1b1f27">${html}</div>`;
}
export const toPlain = (text) => String(text || '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/(^|[\s(])\*(?!\s)(.+?)\*(?=[\s).,!?]|$)/g, '$1$2');

/** อีเมลของคนนี้ → { subject, text, html } */
export function renderEmail(tpl, p, job) {
  const v = varsFor(p, job);
  const body = fill(tpl.body, v) + (tpl.signature ? '\n\n' + fill(tpl.signature, v) : '');
  return { subject: fill(tpl.subject, v).replace(/\s+/g, ' ').trim(), text: toPlain(body), html: toHtml(body), vars: v };
}
