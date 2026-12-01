// จับคู่ชื่อไทย/อังกฤษกับไฟล์เอกสาร: ทำชื่อให้เป็นรูปเดียวกัน → รหัส → ชื่อตรงพอดี → ชื่อใกล้เคียง (มีคะแนนความมั่นใจ)
// ไม่ใช้ AI ทำงานในเบราว์เซอร์ทั้งหมด

// คำนำหน้าที่ตัดออก (เรียงยาวก่อนสั้น) — เทียบหลังตัดช่องว่างแล้ว
const TITLES = [
  'ศาสตราจารย์เกียรติคุณ', 'รองศาสตราจารย์', 'ผู้ช่วยศาสตราจารย์', 'ศาสตราจารย์', 'ว่าที่ร้อยตรีหญิง', 'ว่าที่ร้อยตรี', 'ว่าที่ร.ต.หญิง', 'ว่าที่ร.ต.',
  'ศ.ดร.', 'รศ.ดร.', 'ผศ.ดร.', 'อ.ดร.', 'รศ.', 'ผศ.', 'ศ.', 'อาจารย์', 'ดร.', 'อ.', 'นางสาว', 'น.ส.', 'นาย', 'นาง', 'เด็กชาย', 'เด็กหญิง', 'ด.ช.', 'ด.ญ.', 'คุณ',
  'assoc.prof.dr.', 'asst.prof.dr.', 'assoc.prof.', 'asst.prof.', 'associateprofessor', 'assistantprofessor', 'professor', 'prof.dr.', 'prof.', 'dr.', 'mrs.', 'mr.', 'ms.', 'miss', 'mrs', 'mr', 'ms', 'dr',
];
const ZERO_WIDTH = /[​-‍⁠﻿­]/g;
// ลำดับของเครื่องหมายบน/ล่างตัวอักษรไทย: สระบน/ล่าง → วรรณยุกต์ → ทัณฑฆาต/นิคหิต
const MARK_ORDER = (c) => ('ัิีึืฺุู็'.includes(c) ? 0 : '่้๊๋'.includes(c) ? 1 : 2);
const isMark = (c) => /[ัิ-ฺ็-๎]/.test(c);

/** จัดลำดับสระ/วรรณยุกต์ที่พิมพ์สลับให้เป็นแบบเดียวกัน, รวม ํา → ำ, เเ → แ */
export function fixThaiMarks(s) {
  let t = String(s || '').normalize('NFC').replace(/ำ/g, 'ํา').replace(/เเ/g, 'แ');
  // จัดเรียงกลุ่มเครื่องหมายที่อยู่ติดกัน
  t = t.replace(/[ัิ-ฺ็-๎]{2,}/g, (m) => [...new Set([...m])].sort((a, b) => MARK_ORDER(a) - MARK_ORDER(b)).join(''));
  // นิคหิต + า กลับเป็นสระอำ (วรรณยุกต์มาก่อนสระอำ)
  return t.replace(/ํ([่-๋]?)า/g, '$1ำ').replace(/([่-๋])ํา/g, '$1ำ');
}

function stripTitles(t) {
  let s = t;
  for (let guard = 0; guard < 4; guard++) {
    const hit = TITLES.find((x) => s.startsWith(x) && s.length - x.length >= 2);
    if (!hit) break;
    s = s.slice(hit.length);
  }
  return s;
}

/** ชื่อแบบเทียบได้: ตัดคำนำหน้า ช่องว่าง จุด ขีด อักขระมองไม่เห็น จัดสระ/วรรณยุกต์ ตัวพิมพ์เล็ก */
export function normName(s, { keepTitles = false } = {}) {
  let t = fixThaiMarks(String(s || '').replace(ZERO_WIDTH, '')).toLowerCase();
  t = t.replace(/[\s_\-–—,;:'"“”‘’()[\]]+/g, '');
  if (!keepTitles) t = stripTitles(t);
  return t.replace(/\./g, '');
}

// ---------- ความคล้าย ----------
export function levenshtein(a, b) {
  const A = [...a], B = [...b];
  if (!A.length) return B.length;
  if (!B.length) return A.length;
  let prev = Array.from({ length: B.length + 1 }, (_, i) => i);
  for (let i = 1; i <= A.length; i++) {
    const cur = [i];
    for (let j = 1; j <= B.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[B.length];
}
export const similarity = (a, b) => (!a || !b ? 0 : 1 - levenshtein(a, b) / Math.max([...a].length, [...b].length));

const bigrams = (s) => { const a = [...s]; const out = new Set(); for (let i = 0; i < a.length - 1; i++) out.add(a[i] + a[i + 1]); return out; };
const dice = (a, b) => { const A = bigrams(a), B = bigrams(b); if (!A.size || !B.size) return 0; let n = 0; for (const x of A) if (B.has(x)) n++; return (2 * n) / (A.size + B.size); };

/**
 * คะแนน 0–100 ว่าข้อความ (ชื่อไฟล์ / บรรทัดในเอกสาร) คือคนนี้แค่ไหน
 * person: { first, last, full, id }
 */
export function scorePerson(text, person) {
  const t = normName(text);
  const tRaw = normName(text, { keepTitles: true });
  const first = normName(person.first), last = normName(person.last);
  const full = first + last;
  if (!full) return 0;
  if (t === full || tRaw === full) return 100;
  if (first && last && (t.includes(full) || tRaw.includes(full))) return 98;
  if (first && last && t.includes(first) && t.includes(last)) return 95;
  // ใกล้เคียง: เทียบทั้งข้อความ และเทียบช่วงที่ยาวเท่าชื่อ (ชื่อไฟล์มักมีคำอื่นปน)
  let best = Math.max(similarity(t, full), similarity(tRaw, full));
  const A = [...t];
  const L = [...full].length;
  if (A.length > L) {
    for (const len of [L - 1, L, L + 1]) {
      if (len < 3) continue;
      for (let i = 0; i + len <= A.length; i++) best = Math.max(best, similarity(A.slice(i, i + len).join(''), full));
    }
  }
  // นามสกุลตรงแต่ชื่อเพี้ยนเล็กน้อย
  if (last && last.length >= 3 && t.includes(last) && first) {
    const rest = t.replace(last, '');
    best = Math.max(best, 0.5 + 0.5 * Math.max(similarity(rest, first), ...[0, 1, 2].map((d) => similarity(rest.slice(0, first.length + d), first))));
  }
  return Math.round(Math.min(best, 0.97) * 100);
}

// ข้อความจากชื่อไฟล์: ตัดนามสกุลไฟล์และคำทั่วไปที่มักใส่ในชื่อไฟล์
const NOISE = /(เกียรติบัตร|หนังสือรับรอง|ใบประกาศ|certificate|cert|letter|final|copy|สำเนา)/gi;
export const fileText = (name) => String(name || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(NOISE, ' ').replace(/^\d{1,4}[\s._-]+/, '');

export const YELLOW = 75, MARGIN = 6;

/**
 * จับคู่ผู้รับกับไฟล์
 * people: [{ key, first, last, id }], files: [{ key, name, text? }]
 * คืน { rows: Map(personKey → {fileKey, score, method, level, candidates:[{fileKey, score}]}), unusedFiles: [fileKey] }
 * level: 'green' | 'yellow' | 'red'
 */
export function matchPeople(people, files, { idInText = true } = {}) {
  const textOf = (f) => (f.text != null ? f.text : fileText(f.name));
  const out = new Map();
  const claims = new Map(); // fileKey → [personKey]
  for (const p of people) {
    const scores = [];
    const idNorm = String(p.id || '').replace(/\s/g, '');
    for (const f of files) {
      const raw = textOf(f);
      let score, method;
      if (idInText && idNorm.length >= 3 && new RegExp(`(^|\\D)${idNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\D|$)`).test(raw.replace(/\s/g, ''))) { score = 100; method = 'id'; }
      else {
        const t = normName(raw);
        // คัดกรองเร็วก่อนคำนวณละเอียด
        const full = normName(p.first) + normName(p.last);
        if (!t.includes(normName(p.last) || '\u0000') && !t.includes(normName(p.first) || '\u0000') && dice(t, full) < 0.25) continue;
        score = scorePerson(raw, p);
        method = score >= 95 ? 'exact' : 'fuzzy';
      }
      if (score >= 50) scores.push({ fileKey: f.key, score, method });
    }
    scores.sort((a, b) => b.score - a.score);
    const top = scores[0];
    const second = scores[1];
    let level = 'red';
    // สีเขียว (ส่งได้ทันที) เฉพาะที่ตรงด้วยรหัสหรือชื่อตรงพอดีและไม่มีตัวเลือกอื่นที่สูสี — ชื่อใกล้เคียงต้องยืนยันเองเสมอ
    if (top && (top.method === 'id' || top.method === 'exact') && (!second || top.score - second.score >= MARGIN || top.method === 'id')) level = 'green';
    else if (top && top.score >= YELLOW) level = 'yellow';
    out.set(p.key, { fileKey: level === 'red' ? null : top.fileKey, score: top ? top.score : 0, method: top ? top.method : null, level, candidates: scores.slice(0, 3) });
    if (level !== 'red') { if (!claims.has(top.fileKey)) claims.set(top.fileKey, []); claims.get(top.fileKey).push(p.key); }
  }
  // ไฟล์เดียวถูกจับกับหลายคน → ทุกคนที่ชนเป็นสีเหลือง ให้ผู้ใช้ตัดสิน
  for (const [, keys] of claims) {
    if (keys.length < 2) continue;
    for (const k of keys) { const r = out.get(k); r.level = 'yellow'; r.conflict = true; }
  }
  const used = new Set([...out.values()].map((r) => r.fileKey).filter(Boolean));
  return { rows: out, unusedFiles: files.filter((f) => !used.has(f.key)).map((f) => f.key) };
}

// ---------- ชื่อเต็มสำหรับแสดง/ตัวแปร ----------
const NO_SPACE = /^(นาย|นาง|นางสาว|คุณ|เด็กชาย|เด็กหญิง)$/;
export function fullName(title, first, last) {
  const t = String(title || '').trim(), f = String(first || '').trim(), l = String(last || '').trim();
  const name = [f, l].filter(Boolean).join(' ');
  if (!t) return name;
  return t + (t.endsWith('.') || NO_SPACE.test(t) ? '' : ' ') + name;
}

export const EMAIL_RE = /^[^\s@,;<>()]+@[^\s@,;<>()]+\.[a-z]{2,}$/i;

/**
 * จับคู่ผู้รับกับหน้าของ PDF ใหญ่ (แบบ B): หาชื่อทีละบรรทัดของหน้า
 * pages: [{ key, name, text }] — คืนรูปแบบเดียวกับ matchPeople
 */
export function matchPages(people, pages) {
  const prepared = pages.map((pg) => {
    const lines = String(pg.text || '').split(/\n+/).map((l) => l.trim()).filter((l) => l.length >= 2 && l.length <= 160);
    return { ...pg, norm: normName(pg.text || '', { keepTitles: true }), digits: String(pg.text || '').replace(/\s/g, ''), lines: lines.map((l) => ({ raw: l, n: normName(l) })) };
  });
  const pseudo = [];
  for (const p of people) {
    const full = normName(p.first) + normName(p.last);
    const idNorm = String(p.id || '').replace(/\s/g, '');
    const scores = [];
    for (const pg of prepared) {
      if (idNorm.length >= 3 && new RegExp(`(^|\\D)${idNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\D|$)`).test(pg.digits)) { scores.push({ fileKey: pg.key, score: 100, method: 'id' }); continue; }
      if (full.length >= 3 && pg.norm.includes(full)) { scores.push({ fileKey: pg.key, score: 99, method: 'exact' }); continue; }
      let best = 0;
      for (const ln of pg.lines) {
        if (!ln.n.includes(normName(p.last) || '\u0000') && dice(ln.n, full) < 0.35) continue;
        best = Math.max(best, scorePerson(ln.raw, p));
      }
      if (best >= 50) scores.push({ fileKey: pg.key, score: Math.min(best, 97), method: 'fuzzy' });
    }
    pseudo.push({ p, scores: scores.sort((a, b) => b.score - a.score) });
  }
  const out = new Map();
  const claims = new Map();
  for (const { p, scores } of pseudo) {
    const [top, second] = scores;
    let level = 'red';
    if (top && (top.method === 'id' || top.method === 'exact') && (!second || second.method === 'fuzzy' || top.method === 'id')) level = 'green';
    else if (top && top.score >= YELLOW) level = 'yellow';
    if (top && second && level === 'green' && second.method !== 'fuzzy' && second.score >= top.score) level = 'yellow';
    out.set(p.key, { fileKey: level === 'red' ? null : top.fileKey, score: top ? top.score : 0, method: top ? top.method : null, level, candidates: scores.slice(0, 3) });
    if (level !== 'red') { if (!claims.has(top.fileKey)) claims.set(top.fileKey, []); claims.get(top.fileKey).push(p.key); }
  }
  for (const [, keys] of claims) if (keys.length > 1) for (const k of keys) { const r = out.get(k); r.level = 'yellow'; r.conflict = true; }
  const used = new Set([...out.values()].map((r) => r.fileKey).filter(Boolean));
  return { rows: out, unusedFiles: pages.filter((f) => !used.has(f.key)).map((f) => f.key) };
}
