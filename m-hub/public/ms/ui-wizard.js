// หน้างาน: ตัวช่วย 8 ขั้น — รายชื่อ → เอกสาร → จับคู่ → เนื้อหาอีเมล → ตรวจตัวอย่าง → ส่งทดสอบ → ส่งจริง → รายงาน
// กติกาความปลอดภัย: ส่งจริงได้เมื่อ (1) ตรวจตัวอย่างแล้ว (2) ส่งทดสอบถึงตัวเองแล้ว ด้วยเนื้อหาชุดเดียวกัน (3) ยืนยันจำนวนในหน้าจอสุดท้าย
import { h, setKids, btn, toast, field, select, seg, checkbox, num, text, confirmBox, formatBytes, download, debounce } from '../core/ui.js';
import { icon } from '../core/icons.js';
import { dataSource, guessColumn, loadXLSX } from '../core/data.js';
import { db } from './db.js';
import { COLS, toRecipients, validateRecipients, varsFor, renderEmail, unknownVars, usedVars } from './vars.js';
import { getFile, removeJobFiles } from './files.js';
import { DEFAULTS, blockReason, prepareStatuses, counts, sentToday, composeFor, runJob } from './send.js';
import { EMAIL_RE } from './names.js';
import { docsStep, clearDocs } from './ui-docs.js';
import { STATUS_TH } from './ui-jobs.js';
import { getLive, persist, onJob, emitJob, contentHash, gatesOk, runMatch, setDoc, markConflicts, unusedDocs, applyAttachNames, applyPasswords, applyContacts, recordContacts, displayName } from './jobutil.js';

const STEPS = ['รายชื่อผู้รับ', 'เอกสาร', 'จับคู่เอกสาร', 'เนื้อหาอีเมล', 'ตรวจตัวอย่าง', 'ส่งทดสอบ', 'ส่งจริง', 'รายงาน'];
export const ROW_TH = { pending: 'ยังไม่เตรียม', ready: 'รอส่ง', sending: 'กำลังส่ง', sent: 'ส่งแล้ว', failed: 'ล้มเหลว', skipped: 'ข้าม', uncertain: 'ไม่แน่ใจ', 'dry-ok': 'ทดลองผ่าน' };

// ข้อมูลตัวอย่าง (สมมติทั้งหมด) — อีเมลโดเมน example.com ซึ่งไม่มีผู้รับจริง
export const SAMPLE_GRID = [
  ['คำนำหน้า', 'ชื่อ', 'นามสกุล', 'อีเมล', 'รหัส', 'ตำแหน่ง', 'หน่วยงาน', 'รหัสผ่าน'],
  ['นางสาว', 'สมหญิง', 'รักไทย', 'somying.test@example.com', '6401000001', 'นักศึกษา', 'สาขาภาษาอังกฤษ', '1001'],
  ['นาย', 'สมชาย', 'ใจดี', 'somchai.test@example.com', '6401000002', 'นักศึกษา', 'สาขาภาษาญี่ปุ่น', '1002'],
  ['ผศ.ดร.', 'วิภาวรรณ', 'ศรีสุข', 'wipawan.test@example.com', '', 'อาจารย์', 'สาขาภาษาไทย', '1003'],
  ['นาย', 'กิตติ​พงษ์', 'วงศ์ใหญ่', 'Kittipong.Test@Example.com', '', 'วิทยากร', 'บริษัทตัวอย่าง จำกัด', '1004'],
  ['นางสาว', 'ประภาพร', 'มั่นคง', 'prapaporn.test@example.com', '', 'นักศึกษา', 'สาขาภาษาจีน', '1005'],
  ['Mr.', 'Somsak', 'Jaiyen', 'somsak.test@example.com', '', 'Guest speaker', 'Example University', '1006'],
  ['นางสาว', 'สุดารัตน์', 'แสงทอง', 'sudarat.test@example.com', '', 'นักศึกษา', 'สาขาภาษาเกาหลี', '1007'],
  ['นาย', 'ธนากร', 'ไม่มีไฟล์', 'thanakorn.test@example.com', '', 'นักศึกษา', 'สาขาภาษาฝรั่งเศส', '1008'],
  ['นาง', 'มาลี', 'ดอกไม้', 'malee.test@example', '', 'เจ้าหน้าที่', 'งานบริการการศึกษา', '1009'],
];

const BUILTIN_TEMPLATES = [
  { id: 'b-cert', name: 'ส่งเกียรติบัตร', subject: 'เกียรติบัตร {ชื่องาน} — {ชื่อเต็ม}', body: 'เรียน {ชื่อเต็ม}\n\nคณะศิลปศาสตร์ มหาวิทยาลัยธรรมศาสตร์ ขอขอบคุณที่ท่านร่วม**{ชื่องาน}** และขอส่งเกียรติบัตรของท่านตามไฟล์แนบ\n\nหากข้อมูลในเกียรติบัตรไม่ถูกต้อง โปรดตอบกลับอีเมลนี้ภายใน 7 วัน', signature: 'ขอแสดงความนับถือ\nงานสื่อสารองค์กร คณะศิลปศาสตร์ มหาวิทยาลัยธรรมศาสตร์' },
  { id: 'b-letter', name: 'ส่งหนังสือ/เอกสารรายบุคคล', subject: '{ชื่องาน}: เอกสารของ {ชื่อเต็ม}', body: 'เรียน {ชื่อเต็ม}\n\nตามที่ท่านได้{ชื่องาน} คณะฯ ขอส่งเอกสารของท่านตามไฟล์แนบ\n\nรายละเอียด\n- ชื่อเอกสาร: {ไฟล์แนบ}\n- วันที่ส่ง: {วันนี้}', signature: 'ขอแสดงความนับถือ\nคณะศิลปศาสตร์ มหาวิทยาลัยธรรมศาสตร์' },
  { id: 'b-en', name: 'English — certificate', subject: 'Your certificate — {ชื่องาน}', body: 'Dear {ชื่อเต็ม},\n\nThank you for joining **{ชื่องาน}**. Please find your certificate attached.\n\nKind regards,', signature: 'Faculty of Liberal Arts, Thammasat University' },
];

let st; // { app, el, head, steps, body, job, off }

export async function mount(el, app) {
  st = { app, el, head: h('div.pr-stack'), steps: h('div.ms-steps', { role: 'tablist' }), body: h('div.pr-stack.ms-body') };
  el.append(st.head, st.steps, st.body);
  onJob(app, (job) => { if (st.job && job.id === st.job.id && !el.hidden) liveUpdate(); });
}

export async function show(params = {}) {
  const job = params.j ? await getLive(st.app, params.j) : null;
  if (!job) { st.app.go('jobs'); return; }
  st.job = job;
  job.gates ||= {};
  job.docs ||= [];
  const want = +params.step || job.step || 1;
  job.step = st.app.running.has(job.id) ? 7 : Math.min(want, job.maxStep || 1);
  drawHead();
  await drawStep();
}

const saveSoon = debounce(() => st.job && persist(st.job), 400);
async function save(structural = false) {
  const job = st.job;
  if (structural) { markConflicts(job); applyAttachNames(job); }
  await persist(job);
  drawHead();
}

function drawHead() {
  const job = st.job;
  const [label, tone] = STATUS_TH[job.status] || [job.status, ''];
  const running = st.app.running.has(job.id);
  setKids(st.head, h('div.row.wrap',
    btn('งานทั้งหมด', () => st.app.go('jobs'), { ic: 'left', kind: 'ghost sm' }),
    h('h2.ms-title', job.name), h('span.badge' + (tone ? '.' + tone : ''), label)));
  setKids(st.steps, ...STEPS.map((name, i) => {
    const n = i + 1;
    const locked = running ? n < 7 : n > (job.maxStep || 1);
    return h('button.ms-step', { type: 'button', role: 'tab', 'aria-selected': String(job.step === n), disabled: locked, onclick: () => goStep(n) }, h('span.ms-step-n', n), h('span', name));
  }));
}

async function goStep(n) {
  const job = st.job;
  job.step = n;
  job.maxStep = Math.max(job.maxStep || 1, n);
  await persist(job);
  drawHead();
  await drawStep();
  st.el.scrollIntoView({ block: 'start' });
}
const nav = (back, next, { nextLabel = 'ถัดไป', disabled = false, extra = null } = {}) => h('div.row.wrap.ms-nav',
  back ? btn('ย้อนกลับ', () => goStep(back), { ic: 'left' }) : null, h('span.spacer'), extra,
  next ? btn(nextLabel, () => goStep(next), { ic: 'right', kind: 'primary', disabled }) : null);

async function drawStep() {
  const job = st.job;
  const map = { 1: step1, 2: step2, 3: step3, 4: step4, 5: step5, 6: step6, 7: step7, 8: step8 };
  setKids(st.body, h('div.muted', 'กำลังโหลด…'));
  try { setKids(st.body, await map[job.step](job)); }
  catch (e) { console.error(e); setKids(st.body, h('div.note.error', 'แสดงขั้นนี้ไม่สำเร็จ: ' + e.message)); }
}
let liveTimer = 0;
function liveUpdate() {
  if (liveTimer) return;
  liveTimer = setTimeout(async () => { liveTimer = 0; drawHead(); if ([7, 8].includes(st.job.step) && st.liveDraw) st.liveDraw(); }, 250);
}

// ============ 1. รายชื่อผู้รับ ============
async function step1(job) {
  const locked = job.recipients.some((r) => ['sent', 'sending', 'uncertain'].includes(r.status));
  const current = h('div.pr-stack');
  const mapBox = h('div.pr-stack');
  let pending = null;
  const ds = dataSource({ sample: SAMPLE_GRID, showChips: false, handoff: 'contacts', onChange: (s) => { pending = { headers: [...s.headers], rows: s.rows, source: s.source }; drawMap(); } });

  function drawMap() {
    if (!pending || !pending.rows.length) return setKids(mapBox);
    const hd = pending.headers;
    const map = {};
    const opts = [['', '— ไม่มี —'], ...hd.map((x) => [x, x])];
    const sels = COLS.map(([key, label, pats]) => {
      map[key] = job.columnMap && hd.includes(job.columnMap[key]) ? job.columnMap[key] : guessColumn(hd, pats) || '';
      if (key === 'fullName' && map.first) map.fullName = '';
      return field(label, select(opts, map[key], (v) => { map[key] = v; }));
    });
    setKids(mapBox,
      h('h3.card-title', 'จับคู่คอลัมน์'),
      h('div.grid3', sels),
      h('div.hint', 'ถ้าชื่อและนามสกุลอยู่ช่องเดียว ให้เลือก “ชื่อ-นามสกุล (ช่องเดียว)” และปล่อย “ชื่อ/นามสกุล” ว่าง ระบบจะแยกคำนำหน้าให้เอง · คอลัมน์อื่นทั้งหมดใช้เป็นตัวแปรในอีเมลได้ เช่น {ตำแหน่ง}'),
      h('div.row.wrap', btn(`ใช้รายชื่อนี้ (${pending.rows.length} แถว)`, async () => {
        if (locked) return toast('งานนี้ส่งไปแล้วบางส่วน เปลี่ยนรายชื่อไม่ได้ — ทำสำเนางานจากหน้ารายการงานแทน', 'warn', 6000);
        if (!map.email) return toast('เลือกคอลัมน์อีเมลก่อน', 'warn');
        if (!map.first && !map.last && !map.fullName) return toast('เลือกคอลัมน์ชื่อก่อน', 'warn');
        if (job.recipients.length && !(await confirmBox(`แทนที่รายชื่อเดิม ${job.recipients.length} คน? (ผลการจับคู่เอกสารจะถูกล้าง)`, { ok: 'แทนที่' }))) return;
        const list = toRecipients(pending.rows, map);
        const c = await applyContacts(list);
        job.recipients = list;
        job.headers = pending.headers;
        job.columnMap = map;
        job.recipientSource = pending.source;
        job.matchedAt = '';
        if (job.docType === 'C' && job.docs.length) { await clearDocs(job); toast('รายชื่อเปลี่ยน — สร้างเอกสารรายคนใหม่ในขั้นที่ 2', 'warn', 5000); }
        applyPasswords(job);
        await save(true);
        if (c.filled) toast(`เติมอีเมลจากสมุดรายชื่อ ${c.filled} คน`, 'ok');
        drawCurrent();
      }, { kind: 'primary', ic: 'check' })));
  }

  function drawCurrent() {
    const list = job.recipients;
    if (!list.length) return setKids(current, h('div.muted', 'ยังไม่มีรายชื่อ — เปิดไฟล์ Excel / CSV ด้านบน (หรือลองข้อมูลตัวอย่าง)'));
    const bad = list.filter((r) => r.issues && r.issues.length);
    const blocking = list.filter((r) => !r.email || !EMAIL_RE.test(r.email));
    const rowsEl = (arr) => h('div.table-wrap', h('table.table.ms-table',
      h('thead', h('tr', h('th', '#'), h('th', 'ชื่อ'), h('th', 'อีเมล'), h('th', 'ปัญหา'), h('th', 'ไม่ส่ง'))),
      h('tbody', arr.map((r) => h('tr',
        h('td.muted', r.rowId.slice(1)), h('td', displayName(r)),
        h('td', locked ? r.email : h('input', { type: 'email', value: r.email, 'aria-label': 'อีเมลของ ' + displayName(r), style: { minWidth: '220px' }, onchange: async (e) => { r.email = e.target.value.trim().toLowerCase(); r.outdated = null; validateRecipients(list); await save(true); drawCurrent(); } }),
          r.outdated && r.outdated.replacedBy && !locked ? btn('ใช้ ' + r.outdated.replacedBy, async () => { r.email = r.outdated.replacedBy; r.outdated = null; validateRecipients(list); await save(true); drawCurrent(); }, { kind: 'sm ghost' }) : null),
        h('td', (r.issues || []).map((x) => h('div.small.status-warn', x)), r.emailFrom ? h('div.small.muted', 'อีเมลจาก' + r.emailFrom) : null),
        h('td', h('input', { type: 'checkbox', checked: !!r.excluded, disabled: locked, 'aria-label': 'ไม่ส่งถึง ' + displayName(r), onchange: async (e) => { r.excluded = e.target.checked; await save(true); } })))))));
    setKids(current,
      h('div.note' + (blocking.length ? '.warn' : '.ok'), `รายชื่อ ${list.length} คน${job.recipientSource ? ' จาก ' + job.recipientSource : ''} · ตรวจผ่าน ${list.length - bad.length} · ต้องตรวจ ${bad.length}${blocking.length ? ` (ไม่มีอีเมล/อีเมลผิด ${blocking.length} คน จะไม่ถูกส่ง)` : ''}`),
      bad.length ? h('div.pr-stack', h('b', 'แถวที่ต้องตรวจ — แก้อีเมลในตารางได้เลย'), rowsEl(bad)) : null,
      h('details', h('summary', `ดูรายชื่อทั้งหมด (${list.length})`), rowsEl(list.slice(0, 1000))));
  }
  drawCurrent();

  return h('div.pr-stack',
    h('section.card', h('div.grid2',
      field('ชื่องาน (ใช้ในหน้ารายการงาน)', text(job.name, (v) => { job.name = v; saveSoon(); })),
      field('ชื่อกิจกรรม → ตัวแปร {ชื่องาน}', text(job.eventName, (v) => { job.eventName = v; saveSoon(); }, { placeholder: 'เช่น การสัมมนาวิชาการ ศิลปศาสตร์ 2569' })))),
    h('section.card', h('h3.card-title', icon('table'), 'รายชื่อผู้รับ'),
      locked ? h('div.note.info', 'งานนี้ส่งไปแล้วบางส่วน — ล็อกรายชื่อไว้เพื่อไม่ให้ส่งซ้ำ') : ds.el, mapBox),
    h('section.card', current),
    nav(null, 2, { disabled: false }));
}

// ============ 2. เอกสาร ============
async function step2(job) {
  if (!job.recipients.length) return h('div.pr-stack', h('div.note.warn', 'ใส่รายชื่อในขั้นที่ 1 ก่อน'), nav(1, null));
  const locked = job.recipients.some((r) => ['sent', 'sending', 'uncertain'].includes(r.status));
  if (locked) return h('div.pr-stack', h('div.note.info', `งานนี้ส่งไปแล้วบางส่วน — ล็อกเอกสารไว้ (${job.docs.length} ไฟล์ · ${job.docSource || ''})`), nav(1, 3));
  const ctx = { job, app: st.app, save: async (structural) => { if (structural) job.matchedAt = ''; await save(structural); } };
  return h('div.pr-stack', h('section.card', h('h3.card-title', icon('files'), 'เอกสารของแต่ละคน'), docsStep(ctx)), nav(1, 3));
}

// ============ 3. จับคู่ ============
const LEVEL_TH = { green: 'ตรงแน่นอน', yellow: 'ต้องยืนยัน', red: 'ไม่พบเอกสาร' };
async function step3(job) {
  if (job.docType === 'none') return h('div.pr-stack', h('div.note.info', 'งานนี้ไม่แนบเอกสาร — ไม่ต้องจับคู่'), nav(2, 4));
  if (!job.docs.length) return h('div.pr-stack', h('div.note.warn', 'ยังไม่ได้เตรียมเอกสารในขั้นที่ 2'), nav(2, null));
  const locked = job.recipients.some((r) => ['sent', 'sending', 'uncertain'].includes(r.status));
  if (!job.matchedAt && !locked) { runMatch(job); await save(true); }
  let filter = 'need';
  let q = '';
  const tableBox = h('div');
  const statsBox = h('div');
  const unusedBox = h('div');
  const docOf = (k) => job.docs.find((d) => d.key === k);

  const openDoc = async (d) => {
    const f = d && (await getFile(job.id, d.name));
    if (!f) return toast('ไม่พบไฟล์นี้ในพื้นที่งาน (อาจถูกลบหลังส่งแล้ว)', 'warn');
    const url = URL.createObjectURL(f);
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  const choose = async (r, key) => {
    if (key === '__other') { const k = await pickDocDialog(job); if (k == null) return draw(); key = k; }
    if (key === '__none') { setDoc(job, r, ''); r.matchLevel = 'red'; r.confirmed = false; r.matchMethod = 'manual'; }
    else { setDoc(job, r, key); r.matchLevel = 'yellow'; r.confirmed = true; r.matchMethod = 'manual'; r.matchScore = (r.candidates.find((c) => c.fileKey === key) || {}).score || 0; }
    await save(true); draw();
  };
  const stateOf = (r) => (r.excluded ? 'excluded' : r.matchLevel === 'green' ? 'green' : r.matchLevel === 'yellow' && r.confirmed ? 'confirmed' : r.matchLevel === 'yellow' ? 'yellow' : 'red');

  function draw() {
    markConflicts(job);
    const groups = { green: 0, confirmed: 0, yellow: 0, red: 0, excluded: 0 };
    for (const r of job.recipients) groups[stateOf(r)]++;
    const unused = unusedDocs(job);
    setKids(statsBox, h('div.ms-tiles',
      tile('ตรงแน่นอน', groups.green, 'ok'), tile('ยืนยันแล้ว', groups.confirmed, 'ok'), tile('ต้องยืนยัน', groups.yellow, 'warn'),
      tile('ไม่พบเอกสาร', groups.red, 'err'), tile('เลือกไม่ส่ง', groups.excluded, ''), tile('ไฟล์ที่ไม่ตรงกับใคร', unused.length, unused.length ? 'warn' : '')),
    groups.yellow || groups.red ? h('div.note.warn', `ยังมี ${groups.yellow + groups.red} คนที่ยังไม่ยืนยันหรือไม่มีเอกสาร — คนกลุ่มนี้จะไม่ถูกส่งจนกว่าจะยืนยัน`) : h('div.note.ok', 'จับคู่ครบทุกคนแล้ว'));
    const rows = job.recipients.filter((r) => {
      const s = stateOf(r);
      if (filter === 'need' && !(s === 'yellow' || s === 'red' || r.shared)) return false;
      if (filter === 'green' && !(s === 'green' || s === 'confirmed')) return false;
      if (q && !(displayName(r) + ' ' + r.email + ' ' + (docOf(r.docKey) || {}).orig).toLowerCase().includes(q.toLowerCase())) return false;
      return true;
    });
    setKids(tableBox, rows.length ? h('div.table-wrap', h('table.table.ms-table',
      h('thead', h('tr', h('th', ''), h('th', 'ผู้รับ'), h('th', 'เอกสาร'), h('th', 'ความมั่นใจ'), h('th', ''), h('th', 'ไม่ส่ง'))),
      h('tbody', rows.map((r) => {
        const s = stateOf(r);
        const d = docOf(r.docKey);
        const opts = [];
        if (d) opts.push([d.key, d.orig]);
        for (const c of r.candidates || []) if (c.fileKey !== r.docKey && docOf(c.fileKey)) opts.push([c.fileKey, `${docOf(c.fileKey).orig} (${c.score}%)`]);
        if (!d) opts.unshift(['', '— ยังไม่มีเอกสาร —']);
        opts.push(['__other', 'เลือกไฟล์อื่น…'], ['__none', 'ไม่มีเอกสารสำหรับคนนี้']);
        return h('tr', { class: 'ms-' + s, 'data-row': r.rowId },
          h('td', h('span.ms-dot.' + (s === 'confirmed' ? 'green' : s === 'excluded' ? 'grey' : s), { title: LEVEL_TH[r.matchLevel] || '' })),
          h('td', h('div', displayName(r)), h('div.small.muted', r.email || 'ไม่มีอีเมล')),
          h('td', locked || job.docType === 'C' ? (d ? d.orig : '—') : select(opts, r.docKey || '', (v) => choose(r, v)),
            r.shared ? h('div.small.status-warn', 'ไฟล์นี้ถูกให้มากกว่า 1 คน') : null,
            r.conflict && s === 'yellow' ? h('div.small.status-warn', 'ชื่อคล้ายกับคนอื่น ตรวจให้แน่ใจ') : null),
          h('td', s === 'confirmed' ? h('span.status-ok', 'ยืนยันแล้ว') : s === 'green' ? h('span.status-ok', r.matchMethod === 'id' ? 'ตรงรหัส' : r.matchMethod === 'generated' ? 'สร้างให้คนนี้' : 'ชื่อตรงกัน') : s === 'yellow' ? h('span.status-warn', `ใกล้เคียง ${r.matchScore}%`) : s === 'red' ? h('span.status-err', 'ไม่พบ') : h('span.muted', '—')),
          h('td.row', d ? btn('', () => openDoc(d), { ic: 'eye', kind: 'icon-only sm', title: 'เปิดดูเอกสาร' }) : null,
            s === 'yellow' && !locked ? btn('ยืนยัน', async () => { r.confirmed = true; await save(true); draw(); }, { kind: 'primary sm', ic: 'check' }) : null,
            s === 'confirmed' && !locked ? btn('', async () => { r.confirmed = false; await save(true); draw(); }, { ic: 'x', kind: 'icon-only sm', title: 'ยกเลิกการยืนยัน' }) : null),
          h('td', h('input', { type: 'checkbox', checked: !!r.excluded, disabled: locked, 'aria-label': 'ไม่ส่งถึง ' + displayName(r), onchange: async (e) => { r.excluded = e.target.checked; await save(true); draw(); } })));
      })))) : h('div.muted', filter === 'need' ? 'ไม่มีแถวที่ต้องตรวจ 🎉' : 'ไม่พบแถว'));
    setKids(unusedBox, unused.length ? h('details', { open: unused.length <= 10 }, h('summary', `ไฟล์ที่ไม่ตรงกับใคร (${unused.length})`),
      h('div.pr-stack', unused.slice(0, 300).map((d) => h('div.row.wrap', icon('file'), h('span', d.orig), h('span.muted.small', formatBytes(d.size)), btn('', () => openDoc(d), { ic: 'eye', kind: 'icon-only sm', title: 'เปิดดู' }),
        !locked && unused.length <= 40 ? select([['', 'ให้กับ…'], ...job.recipients.filter((r) => !r.docKey && !r.excluded).map((r) => [r.rowId, displayName(r)])], '', async (v) => { if (!v) return; const r = job.recipients.find((x) => x.rowId === v); setDoc(job, r, d.key); r.matchLevel = 'yellow'; r.confirmed = true; r.matchMethod = 'manual'; await save(true); draw(); }) : null)))) : null);
  }
  draw();
  return h('div.pr-stack',
    h('section.card', h('h3.card-title', icon('link'), 'จับคู่ผู้รับกับเอกสาร'),
      h('div.hint', 'สีเขียว = ตรงรหัสหรือชื่อตรงกันพอดี · สีเหลือง = ชื่อใกล้เคียง ต้องกดยืนยันเอง · สีแดง = ไม่พบ — ระบบไม่ส่งถึงคนที่ยังไม่ยืนยันเด็ดขาด'),
      statsBox,
      h('div.row.wrap',
        seg([['need', 'ต้องตรวจ'], ['green', 'พร้อมส่ง'], ['all', 'ทั้งหมด']], filter, (v) => { filter = v; draw(); }),
        h('input', { type: 'search', placeholder: 'ค้นหาชื่อ / อีเมล / ไฟล์', style: { maxWidth: '260px' }, oninput: debounce((e) => { q = e.target.value; draw(); }, 200) }),
        h('span.spacer'),
        !locked ? btn('จับคู่ใหม่ทั้งหมด', async () => { if (!(await confirmBox('จับคู่ใหม่ทั้งหมด? การยืนยันและการเลือกเองจะถูกล้าง', { ok: 'จับคู่ใหม่' }))) return; runMatch(job); await save(true); draw(); }, { ic: 'refresh', kind: 'ghost sm' }) : null),
      tableBox, unusedBox),
    nav(2, 4));
}
function tile(label, value, tone) { return h('div.ms-tile' + (tone ? '.' + tone : ''), h('div.ms-tile-v', String(value)), h('div.ms-tile-l', label)); }

function pickDocDialog(job) {
  return new Promise((resolve) => {
    const list = h('div.ms-picklist');
    const search = h('input', { type: 'search', placeholder: 'พิมพ์ชื่อไฟล์', oninput: () => fillList() });
    const close = (v) => { dlg.close(); dlg.remove(); resolve(v); };
    const fillList = () => setKids(list, job.docs.filter((d) => !search.value || d.orig.toLowerCase().includes(search.value.toLowerCase())).slice(0, 200)
      .map((d) => h('button.ms-pick', { type: 'button', onclick: () => close(d.key) }, icon('file'), h('span', d.orig), h('span.muted.small', formatBytes(d.size)))));
    const dlg = h('dialog.dialog.pr-dialog', h('h3', 'เลือกเอกสาร'), search, list, h('div.row.end', btn('ยกเลิก', () => close(null))));
    dlg.addEventListener('cancel', () => close(null));
    document.body.append(dlg);
    fillList();
    dlg.showModal();
    search.focus();
  });
}

// ============ 4. เนื้อหาอีเมล ============
async function step4(job) {
  const t = job.template;
  const a = job.attach;
  const mine = await db.list('templates');
  let last = null;
  const sample = job.recipients.find((r) => !blockReason(r, job)) || job.recipients[0] || { first: 'ชื่อ', last: 'นามสกุล', title: 'คุณ', data: {} };
  const known = varsFor(sample, job);
  const warnBox = h('div');
  const frame = h('iframe.ms-frame', { title: 'ตัวอย่างอีเมล', sandbox: '' });
  const subj = h('input', { type: 'text', value: t.subject, placeholder: 'เช่น เกียรติบัตร {ชื่องาน} — {ชื่อเต็ม}', oninput: (e) => { t.subject = e.target.value; changed(); }, onfocus: (e) => (last = e.target) });
  const body = h('textarea.ms-body-text', { rows: 12, value: t.body, oninput: (e) => { t.body = e.target.value; changed(); }, onfocus: (e) => (last = e.target) });
  const sig = h('textarea', { rows: 3, value: t.signature, oninput: (e) => { t.signature = e.target.value; changed(); }, onfocus: (e) => (last = e.target) });
  last = body;
  const insert = (s) => {
    const el = last || body;
    const [a0, b0] = [el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length];
    el.value = el.value.slice(0, a0) + s + el.value.slice(b0);
    el.focus(); el.setSelectionRange(a0 + s.length, a0 + s.length);
    el.dispatchEvent(new Event('input'));
  };
  const wrapSel = (mark) => {
    const el = last && last !== subj ? last : body;
    const [a0, b0] = [el.selectionStart, el.selectionEnd];
    const sel = el.value.slice(a0, b0) || 'ข้อความ';
    el.value = el.value.slice(0, a0) + mark + sel + mark + el.value.slice(b0);
    el.focus(); el.dispatchEvent(new Event('input'));
  };
  const drawPreview = debounce(() => {
    applyPasswords(job);
    const e = renderEmail(t, { ...sample, fileName: sample.attachName || sample.fileName || 'เอกสาร.pdf', link: a.mode === 'link' ? 'https://drive.google.com/…' : '' }, job);
    frame.srcdoc = `<!doctype html><meta charset="utf-8"><style>body{margin:12px;background:#fff}</style><div style="font:600 15px sans-serif;margin-bottom:8px;color:#1b1f27">${e.subject.replace(/</g, '&lt;') || '(ไม่มีหัวเรื่อง)'}</div>${e.html}`;
    const unk = [...new Set([...unknownVars(t.subject, known), ...unknownVars(t.body, known), ...unknownVars(t.signature, known)])];
    setKids(warnBox,
      !t.subject.trim() ? h('div.note.warn', 'ยังไม่มีหัวเรื่อง') : null,
      unk.length ? h('div.note.warn', `ไม่รู้จักตัวแปร: ${unk.map((k) => '{' + k + '}').join(' ')} — ตรวจการสะกด หรือเพิ่มคอลัมน์นี้ในไฟล์รายชื่อ`) : null);
  }, 200);
  const changed = () => { saveSoon(); drawPreview(); };
  const vars = ['คำนำหน้า', 'ชื่อ', 'นามสกุล', 'ชื่อเต็ม', 'ชื่องาน', 'อีเมล', 'รหัส', 'วันนี้', 'ไฟล์แนบ', ...(a.mode !== 'file' ? ['ลิงก์เอกสาร'] : []), ...(a.pdfPassword ? ['คำใบ้รหัสผ่าน'] : []), ...(job.headers || []).filter((x) => !Object.values(job.columnMap || {}).includes(x))];

  const tplSel = select([['', '— ใช้เทมเพลต —'], ...BUILTIN_TEMPLATES.map((x) => [x.id, 'สำเร็จรูป: ' + x.name]), ...mine.map((x) => [x.id, x.name])], '', async (id) => {
    const x = BUILTIN_TEMPLATES.find((b) => b.id === id) || mine.find((m) => m.id === id);
    if (!x) return;
    if ((t.subject || t.body) && !(await confirmBox(`แทนที่หัวเรื่องและเนื้อหาปัจจุบันด้วยเทมเพลต “${x.name}”?`, { ok: 'ใช้เทมเพลต' }))) { tplSel.value = ''; return; }
    Object.assign(t, { subject: x.subject || '', body: x.body || '', signature: x.signature ?? t.signature });
    subj.value = t.subject; body.value = t.body; sig.value = t.signature;
    if (x.cc != null) job.cc = x.cc;
    changed(); tplSel.value = '';
  });

  const pwCols = [['', '— ใช้คอลัมน์รหัสผ่านจากขั้นที่ 1 —'], ...(job.headers || []).map((x) => [x, x])];
  const pwBox = h('div.pr-stack');
  const drawPw = () => setKids(pwBox, a.pdfPassword ? h('div.grid3',
    field('รหัสผ่านมาจากคอลัมน์', select(pwCols, a.passwordCol || '', (v) => { a.passwordCol = v; applyPasswords(job); changed(); })),
    field('ใช้ค่า', select([['all', 'ทั้งหมด'], ['last4', '4 ตัวท้าย'], ['last6', '6 ตัวท้าย']], a.passwordTake || 'all', (v) => { a.passwordTake = v; applyPasswords(job); changed(); })),
    field('คำใบ้ในอีเมล → {คำใบ้รหัสผ่าน}', text(a.passwordHint, (v) => { a.passwordHint = v; applyPasswords(job); changed(); }, { placeholder: 'เช่น รหัสผ่านคือเลขประจำตัว 4 ตัวท้าย' }))) : null);
  drawPw();
  drawPreview();

  return h('div.pr-stack',
    h('div.ms-two',
      h('section.card.pr-stack',
        h('div.row.wrap', h('h3.card-title', icon('mail'), 'เนื้อหาอีเมล'), h('span.spacer'), tplSel,
          btn('บันทึกเป็นเทมเพลต', async () => {
            const name = prompt('ตั้งชื่อเทมเพลต', '');
            if (!name) return;
            await db.put('templates', { name: name.trim(), subject: t.subject, body: t.body, signature: t.signature, cc: job.cc || '' });
            toast('บันทึกเทมเพลตแล้ว', 'ok');
          }, { ic: 'save', kind: 'sm' })),
        field('หัวเรื่อง', subj),
        h('div.chips', h('span.muted.small', 'แทรกตัวแปร:'), vars.map((k) => h('button.chip', { type: 'button', onmousedown: (e) => e.preventDefault(), onclick: () => insert('{' + k + '}') }, '{' + k + '}'))),
        h('div.row.wrap', btn('ตัวหนา', () => wrapSel('**'), { kind: 'sm ghost' }), btn('ตัวเอียง', () => wrapSel('*'), { kind: 'sm ghost' }), btn('รายการ', () => insert('\n- '), { kind: 'sm ghost' }),
          h('span.muted.small', '**ตัวหนา** · *ตัวเอียง* · ขึ้นบรรทัดด้วย - เป็นรายการ · ลิงก์ https:// คลิกได้อัตโนมัติ')),
        field('เนื้อหา', body),
        field('ลายเซ็น', sig),
        warnBox),
      h('section.card.pr-stack', h('h3.card-title', icon('eye'), 'ตัวอย่าง: ', displayName(sample)), frame)),
    h('section.card.pr-stack', h('h3.card-title', icon('users'), 'ผู้ส่งและสำเนา'),
      h('div.grid2',
        field('ชื่อผู้ส่งที่แสดง', text(job.fromName, (v) => { job.fromName = v; saveSoon(); }, { placeholder: 'เช่น คณะศิลปศาสตร์ มธ.' })),
        field('ตอบกลับไปที่ (Reply-To)', text(job.replyTo, (v) => { job.replyTo = v.trim(); saveSoon(); }, { placeholder: 'เว้นว่าง = ตอบกลับหาบัญชีที่ส่ง' })),
        field('CC ทุกฉบับ', text(job.cc, (v) => { job.cc = v; saveSoon(); }, { placeholder: 'คั่นด้วย , ได้หลายอีเมล' })),
        field('BCC ทุกฉบับ', text(job.bcc, (v) => { job.bcc = v; saveSoon(); }))),
      h('div.hint', 'CC/BCC รายคน: ใส่คอลัมน์ CC/BCC ในไฟล์รายชื่อ แล้วจับคู่ในขั้นที่ 1 (ใช้ร่วมกับด้านบนได้) · อีเมลทดสอบจะไม่ส่ง CC/BCC')),
    job.docType !== 'none' ? h('section.card.pr-stack', h('h3.card-title', icon('file'), 'ไฟล์แนบ'),
      field('วิธีส่งเอกสาร', seg([['file', 'แนบไฟล์'], ['auto', 'แนบไฟล์ — ถ้าใหญ่เกินกำหนดส่งเป็นลิงก์ Drive'], ['link', 'ลิงก์ Google Drive (ดูอย่างเดียว) ทุกฉบับ']], a.mode, (v) => { a.mode = v; changed(); drawStep(); })),
      a.mode !== 'file' ? h('div.grid2',
        a.mode === 'auto' ? field('ขนาดสูงสุดที่แนบได้ (MB)', num(a.limitMB || DEFAULTS.attachLimitMB, (v) => { a.limitMB = Math.max(1, Math.min(24, +v || 18)); changed(); }, { min: 1, max: 24, width: '90px' })) : null,
        field('ใครเปิดลิงก์ได้', select([['recipient', 'เฉพาะผู้รับคนนั้น (ต้องเข้าด้วยบัญชี Google ของอีเมลนั้น)'], ['anyone', 'ทุกคนที่มีลิงก์ (ดูอย่างเดียว)']], a.linkAccess || 'recipient', (v) => { a.linkAccess = v; changed(); }))) : null,
      a.mode !== 'file' ? h('div.hint', 'ลิงก์ Drive: ระบบอัปโหลดเอกสารขึ้น Google Drive ของคุณเอง (โฟลเดอร์ใหม่ของงานนี้) ตั้งสิทธิ์ดูอย่างเดียว และใส่ลิงก์ในอีเมลเป็น {ลิงก์เอกสาร} (ถ้าไม่ใส่ จะต่อท้ายให้) · ใช้ได้เฉพาะบัญชี Google') : null,
      field('ชื่อไฟล์แนบที่ผู้รับเห็น', text(a.nameTpl || '', (v) => { a.nameTpl = v; applyAttachNames(job); saveSoon(); drawPreview(); }, { placeholder: job.docType === 'B' ? '{ชื่อ} {นามสกุล}' : 'เว้นว่าง = ใช้ชื่อไฟล์เดิม' }), 'ใช้ตัวแปรได้ เช่น “เกียรติบัตร - {ชื่อ} {นามสกุล}” (นามสกุลไฟล์ต่อให้เอง)'),
      checkbox('ตั้งรหัสผ่านไฟล์ PDF รายคน (เข้ารหัส AES-256)', a.pdfPassword, (v) => { a.pdfPassword = v; applyPasswords(job); changed(); drawPw(); }),
      pwBox,
      a.pdfPassword ? h('div.hint', 'ตั้งรหัสได้เฉพาะไฟล์ PDF · แถวที่ไม่มีรหัสผ่านจะไม่ถูกส่ง · ไฟล์ที่ไม่ใช่ PDF จะถูกแนบโดยไม่มีรหัส (จะแจ้งในขั้นตรวจตัวอย่าง)') : null) : null,
    nav(3, 5));
}

// ============ 5. ตรวจตัวอย่าง ============
async function step5(job) {
  applyPasswords(job);
  applyAttachNames(job);
  const list = job.recipients.filter((r) => !['sent'].includes(r.status));
  const sendable = list.filter((r) => !blockReason(r, job));
  const skipped = job.recipients.filter((r) => r.status !== 'sent' && blockReason(r, job));
  const g = gatesOk(job);
  if (!sendable.length) return h('div.pr-stack', h('div.note.warn', 'ยังไม่มีฉบับที่ส่งได้ — ตรวจรายชื่อ เอกสาร และการจับคู่'), skippedBox(job, skipped), nav(4, null));
  // ปัญหาทั้งงาน
  const problems = [];
  const known0 = varsFor(sendable[0], job);
  const unk = new Set();
  for (const r of sendable.slice(0, 2000)) for (const k of [...unknownVars(job.template.subject, varsFor(r, job)), ...unknownVars(job.template.body, varsFor(r, job))]) unk.add(k);
  if (unk.size) problems.push(`ตัวแปรที่ไม่มีข้อมูล: ${[...unk].map((k) => '{' + k + '}').join(' ')}`);
  if (!job.template.subject.trim()) problems.push('ยังไม่มีหัวเรื่อง');
  const empties = usedVars(job.template.body + job.template.subject).filter((k) => k in known0 && sendable.some((r) => !String(varsFor(r, job)[k] ?? '').trim()));
  if (empties.length) problems.push(`บางคนไม่มีข้อมูลในตัวแปร ${empties.map((k) => '{' + k + '}').join(' ')} (จะเว้นว่าง)`);
  if (job.attach.pdfPassword) { const np = sendable.filter((r) => r.fileName && !/\.pdf$/i.test(r.fileName)).length; if (np) problems.push(`${np} ไฟล์ไม่ใช่ PDF — จะแนบโดยไม่มีรหัสผ่าน`); }
  if (job.attach.mode === 'file') {
    const limit = (job.attach.limitMB || DEFAULTS.attachLimitMB) * 1024 * 1024;
    const big = sendable.filter((r) => ((job.docs.find((d) => d.key === r.docKey) || {}).size || 0) > limit);
    if (big.length) problems.push(`${big.length} ไฟล์ใหญ่เกิน ${job.attach.limitMB || DEFAULTS.attachLimitMB} MB อาจส่งไม่ผ่าน — เลือก “แนบไฟล์ — ถ้าใหญ่เกินส่งเป็นลิงก์” ในขั้นที่ 4`);
  }
  let i = 0;
  const seen = new Set(job.gates.seen || []);
  const box = h('div.pr-stack');
  const counter = h('span.muted');
  const jump = select(sendable.slice(0, 1000).map((r, k) => [k, `${k + 1}. ${displayName(r)}`]), 0, (v) => { i = +v; draw(); });
  async function draw() {
    const r = sendable[i];
    jump.value = String(i);
    seen.add(r.rowId);
    counter.textContent = `ฉบับที่ ${i + 1} / ${sendable.length} · ดูแล้ว ${Math.min(seen.size, sendable.length)} ฉบับ`;
    setKids(box, h('div.muted', 'กำลังเตรียม…'));
    try {
      const m = await composeFor(job, r, st.app.providerFor(job), { dry: true });
      const frame = h('iframe.ms-frame.tall', { title: 'ตัวอย่างอีเมล', sandbox: '' });
      frame.srcdoc = `<!doctype html><meta charset="utf-8"><style>body{margin:12px;background:#fff}</style>${m.html}`;
      const cc = [job.cc, r.cc].filter(Boolean).join(', '), bcc = [job.bcc, r.bcc].filter(Boolean).join(', ');
      setKids(box,
        h('table.ms-headers',
          h('tr', h('th', 'ถึง'), h('td', h('b', m.to), ' — ', displayName(r))),
          cc ? h('tr', h('th', 'CC'), h('td', cc)) : null, bcc ? h('tr', h('th', 'BCC'), h('td', bcc)) : null,
          job.replyTo ? h('tr', h('th', 'ตอบกลับ'), h('td', job.replyTo)) : null,
          h('tr', h('th', 'หัวเรื่อง'), h('td', h('b', m.subject))),
          h('tr', h('th', 'เอกสาร'), h('td', m.attachName ? [icon('file'), ' ', m.attachName, h('span.muted', ` · ${formatBytes(m.size)} (รวมทั้งฉบับ)`), job.attach.pdfPassword && /\.pdf$/i.test(m.attachName) ? h('span.badge', 'ใส่รหัสผ่าน: ' + (r.password ? '•'.repeat(Math.min(8, r.password.length)) : '—')) : null,
            ' ', btn('เปิดไฟล์แนบ', async () => { const f = await getFile(job.id, r.fileName); if (!f) return toast('ไม่พบไฟล์', 'warn'); const u = URL.createObjectURL(f); window.open(u, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(u), 60000); }, { kind: 'sm', ic: 'external' })]
            : m.link ? [icon('link'), ' ลิงก์ Google Drive (สร้างตอนส่งจริง)'] : h('span.muted', 'ไม่มี')))),
        frame);
    } catch (e) { setKids(box, h('div.note.error', 'เตรียมฉบับนี้ไม่ได้: ' + e.message)); }
    job.gates.seen = [...seen].slice(0, 5000);
    saveSoon();
  }
  draw();
  return h('div.pr-stack',
    h('section.card.pr-stack',
      h('div.row.wrap', h('h3.card-title', icon('eye'), 'ตรวจตัวอย่างทุกฉบับ'), h('span.spacer'), h('b', `จะส่ง ${sendable.length} ฉบับ`), skipped.length ? h('span.status-warn', `ข้าม ${skipped.length}`) : null),
      problems.length ? h('div.note.warn', problems.map((p) => h('div', '• ' + p))) : h('div.note.ok', 'ไม่พบปัญหาในเนื้อหา'),
      h('div.row.wrap',
        btn('ก่อนหน้า', () => { i = (i - 1 + sendable.length) % sendable.length; draw(); }, { ic: 'left' }),
        btn('ถัดไป', () => { i = (i + 1) % sendable.length; draw(); }, { ic: 'right' }),
        jump, counter),
      box),
    skippedBox(job, skipped),
    h('div.row.wrap.ms-nav',
      btn('ย้อนกลับ', () => goStep(4), { ic: 'left' }), h('span.spacer'),
      g.previewed ? h('span.status-ok', '✓ ตรวจตัวอย่างแล้ว') : null,
      btn('ตรวจแล้ว ถูกต้อง — ไปส่งทดสอบ', async () => {
        job.gates.previewed = contentHash(job); job.gates.previewedAt = new Date().toISOString();
        await persist(job); goStep(6);
      }, { kind: 'primary', ic: 'check' })));
}
function skippedBox(job, skipped) {
  if (!skipped.length) return null;
  const by = new Map();
  for (const r of skipped) { const w = blockReason(r, job); if (!by.has(w)) by.set(w, []); by.get(w).push(r); }
  return h('section.card', h('details', h('summary', `ฉบับที่จะไม่ถูกส่ง (${skipped.length})`),
    h('div.pr-stack', [...by].map(([why, rs]) => h('div', h('b', `${why} (${rs.length})`), h('div.small.muted', rs.slice(0, 50).map(displayName).join(', ') + (rs.length > 50 ? ' …' : '')))))));
}

// ============ 6. ส่งทดสอบ ============
export function needScopes(job) { return ['send', ...(job.attach.mode !== 'file' && job.docType !== 'none' ? ['drive'] : [])]; }
function accountBox(job, { onChange } = {}) {
  const app = st.app;
  const box = h('div.pr-stack');
  const draw = () => {
    const p = app.providerFor(job);
    const cfgOk = job.provider === 'microsoft' ? !!app.settings.msClientId : !!app.settings.googleClientId;
    setKids(box,
      field('ส่งจากบัญชี', seg([['google', 'Google Workspace (Gmail) @arts.tu.ac.th'], ['microsoft', 'Microsoft 365 (Outlook)']], job.provider, async (v) => {
        if (v === 'microsoft' && job.attach.mode !== 'file' && job.docType !== 'none') { toast('ลิงก์ Google Drive ใช้ได้เฉพาะบัญชี Google — เปลี่ยนวิธีส่งเอกสารเป็น “แนบไฟล์” ในขั้นที่ 4 ก่อน', 'warn', 6000); draw(); return; }
        job.provider = v; await persist(job); draw(); onChange && onChange();
      })),
      !cfgOk ? h('div.note.warn', 'ยังไม่ได้ตั้งค่าการเชื่อมบัญชี — ไปที่แท็บ “ตั้งค่าและคู่มือ” (ทำครั้งเดียว ใช้เวลาประมาณ 10 นาที) หรือใช้ทางสำรอง Apps Script ในขั้นรายงาน',
        h('div.row', btn('เปิดหน้าตั้งค่า', () => app.go('settings'), { kind: 'sm', ic: 'gear' })))
        : p.connected() ? h('div.note.ok.row.wrap', icon('check'), h('span', `เชื่อมแล้ว: ${p.account.email}`), job.provider === 'google' && !needScopes(job).every((s) => p.has(s)) ? h('span.status-warn', ' (ต้องอนุญาตสิทธิ์ Drive เพิ่ม)') : null, h('span.spacer'),
          btn('เชื่อมใหม่ / เปลี่ยนบัญชี', async () => { try { p.disconnect(); await p.connect(job.provider === 'google' ? needScopes(job) : undefined, { prompt: 'select_account' }); } catch (e) { toast(e.message, 'error', 8000); } draw(); onChange && onChange(); }, { kind: 'sm ghost' }))
          : h('div.row.wrap', btn('เชื่อมบัญชี', async () => {
            try { await p.connect(job.provider === 'google' ? needScopes(job) : undefined); } catch (e) { toast(e.message, 'error', 8000); }
            draw(); onChange && onChange();
          }, { kind: 'primary', ic: 'link' }), h('span.muted.small', 'หน้าต่างของ Google/Microsoft จะเปิดให้ล็อกอินและอนุญาต — M Hub ไม่เห็นรหัสผ่านของคุณ และไม่เก็บ token ลงเครื่อง')));
  };
  draw();
  box.redraw = draw;
  return box;
}

async function step6(job) {
  const g = gatesOk(job);
  if (!g.previewed) return h('div.pr-stack', h('div.note.warn', 'ต้องตรวจตัวอย่างในขั้นที่ 5 ก่อน (หรือมีการแก้ไขหลังจากตรวจ — ตรวจอีกครั้ง)'), nav(5, null));
  const sendable = job.recipients.filter((r) => r.status !== 'sent' && !blockReason(r, job));
  let nSamples = Math.min(3, sendable.length);
  const p = () => st.app.providerFor(job);
  const toIn = h('input', { type: 'email', value: job.testTo || '', placeholder: 'อีเมลของคุณเอง', style: { maxWidth: '320px' } });
  const pickBox = h('div.row.wrap');
  let picks = sendable.slice(0, 3).map((r) => r.rowId);
  const drawPicks = () => setKids(pickBox, Array.from({ length: nSamples }, (_, k) => select(sendable.slice(0, 500).map((r) => [r.rowId, displayName(r)]), picks[k] || sendable[k].rowId, (v) => (picks[k] = v))));
  drawPicks();
  const result = h('div');
  const acct = accountBox(job, { onChange: () => { if (!toIn.value && p().account) toIn.value = p().account.email; } });
  if (!toIn.value && p().account) toIn.value = p().account.email;
  return h('div.pr-stack',
    h('section.card.pr-stack', h('h3.card-title', icon('link'), 'บัญชีที่ใช้ส่ง'), acct),
    h('section.card.pr-stack', h('h3.card-title', icon('mail'), 'ส่งทดสอบถึงตัวเอง'),
      h('div.hint', 'ส่งตัวอย่าง 1–3 ฉบับ (ของคนจริงในรายชื่อ) เข้ากล่องจดหมายของคุณเอง — หัวเรื่องขึ้นต้นด้วย [ทดสอบ] และไม่ส่ง CC/BCC · เปิดอ่านบนมือถือ/คอมพิวเตอร์ และเปิดไฟล์แนบให้แน่ใจก่อนส่งจริง'),
      h('div.grid2', field('ส่งทดสอบไปที่', toIn, 'แนะนำอีเมลของคุณเอง (ใช้ +tag ได้ เช่น name+test@...)'), field('จำนวนตัวอย่าง', select([[1, '1 ฉบับ'], [2, '2 ฉบับ'], [3, '3 ฉบับ']].slice(0, Math.max(1, Math.min(3, sendable.length))), nSamples, (v) => { nSamples = +v; drawPicks(); }))),
      field('ตัวอย่างของ', pickBox),
      h('div.row.wrap', btn('ส่งอีเมลทดสอบ', async (e) => {
        const b = e.currentTarget;
        const to = toIn.value.trim().toLowerCase();
        if (!EMAIL_RE.test(to)) return toast('ใส่อีเมลที่จะรับฉบับทดสอบ', 'warn');
        const prov = p();
        if (!prov.connected()) return toast('เชื่อมบัญชีก่อน', 'warn');
        if (job.recipients.some((r) => r.email === to) && !(await confirmBox(`${to} อยู่ในรายชื่อผู้รับด้วย — ยืนยันว่าเป็นอีเมลของคุณเองและต้องการส่งทดสอบไปที่นี่?`, { ok: 'ใช่ ส่งทดสอบ' }))) return;
        b.disabled = true;
        job.testTo = to;
        const rows = [...new Set(picks.slice(0, nSamples))].map((id) => job.recipients.find((r) => r.rowId === id)).filter(Boolean);
        const log = [];
        setKids(result, h('div.muted', 'กำลังส่ง…'));
        try {
          for (const r of rows) {
            const m = await composeFor(job, r, prov, { test: { to } });
            await prov.send(prov.id === 'google' ? { raw: m.raw } : m.graph);
            log.push(`✓ ตัวอย่างของ ${displayName(r)} → ${to}`);
          }
          job.gates.tested = contentHash(job); job.gates.testedAt = new Date().toISOString(); job.gates.testTo = to;
          await persist(job);
          setKids(result, h('div.note.ok', log.map((l) => h('div', l)), h('div', h('b', 'เปิดกล่องจดหมายของคุณ ตรวจหัวเรื่อง เนื้อหา และไฟล์แนบ แล้วจึงไปขั้นส่งจริง'))));
        } catch (err) {
          setKids(result, h('div.note.error', log.map((l) => h('div', l)), h('div', 'ส่งทดสอบไม่สำเร็จ: ' + err.message), err.kind === 'blocked' ? h('div', 'ถ้ามหาวิทยาลัยบล็อกการส่งผ่านแอป ดูข้อความสำหรับขอ IT ในหน้าตั้งค่า หรือใช้ทางสำรอง Apps Script') : null));
        }
        b.disabled = false;
        drawHead();
      }, { kind: 'primary', ic: 'mail' }), g.tested ? h('span.status-ok', `✓ ส่งทดสอบแล้วถึง ${job.gates.testTo || ''}`) : null),
      result),
    nav(5, 7, { nextLabel: 'ไปขั้นส่งจริง' }));
}

// ============ 7. ส่งจริง ============
async function step7(job) {
  const app = st.app;
  const wrap = h('div.pr-stack');
  const running = () => app.running.has(job.id);
  let lastSentToday = 0;
  const draw = async () => {
    if (!running() && !['sending'].includes(job.status)) prepareStatuses(job);
    const c = counts(job);
    const g = gatesOk(job);
    const p = app.providerFor(job);
    const S = { ...DEFAULTS, ...app.settings };
    lastSentToday = p.account ? await sentToday(p.account.email) : 0;
    const left = Math.max(0, S.dailyQuota - lastSentToday);
    const avg = ((+job.throttle.min || 0) + (+job.throttle.max || 0)) / 2 + 1.2;
    const eta = Math.round((Math.min(c.ready, left || c.ready) * avg) / 60);
    const prog = c.sent + c.failed + c.dry;
    const total = prog + c.ready + c.sending;
    const reasons = new Map();
    for (const r of job.recipients.filter((x) => x.status === 'skipped')) reasons.set(r.error, (reasons.get(r.error) || 0) + 1);
    const logEl = h('div.ms-log', (job.log || []).slice(-10).reverse().map((l) => h('div', h('span.muted', new Date(l.at).toLocaleTimeString('th-TH') + ' '), l.msg)));
    const isRun = running();
    setKids(wrap,
      h('section.card.pr-stack',
        h('div.ms-tiles', tile('รอส่ง', c.ready, ''), tile('ส่งแล้ว', c.sent, 'ok'), tile('ล้มเหลว', c.failed, c.failed ? 'err' : ''), tile('ข้าม', c.skipped, c.skipped ? 'warn' : ''), c.uncertain ? tile('ไม่แน่ใจ', c.uncertain, 'warn') : null, c.dry ? tile('ทดลองผ่าน', c.dry, '') : null),
        total ? h('div.progress', h('div.progress-track', h('div.progress-bar', { style: { width: (total ? (prog / total) * 100 : 0) + '%' } })), h('span.progress-label', `${prog} / ${total}`)) : null,
        isRun ? h('div.note.info.row.wrap', icon('play'), h('span', job.dryRun ? 'กำลังทดลองส่ง (ไม่ส่งจริง)…' : `กำลังส่ง… หน่วงเวลา ${job.throttle.min}–${job.throttle.max} วินาทีต่อฉบับ — เปิดแท็บนี้ค้างไว้`), h('span.spacer'),
          btn('หยุดชั่วคราว', () => { const ac = app.running.get(job.id); ac && ac.abort(); }, { kind: 'danger sm', ic: 'stop' })) : null,
        job.status === 'paused-auth' && !isRun ? h('div.note.warn.row.wrap', h('span', 'การเชื่อมบัญชีหมดอายุ (Google ให้สิทธิ์ครั้งละประมาณ 1 ชั่วโมง) — กดเชื่อมอีกครั้งแล้วส่งต่อ ฉบับที่ส่งแล้วจะไม่ถูกส่งซ้ำ'),
          btn('เชื่อมบัญชีอีกครั้งและส่งต่อ', async () => { try { await p.connect(job.provider === 'google' ? needScopes(job) : undefined); startJob(app, job.id); } catch (e) { toast(e.message, 'error', 7000); } }, { kind: 'primary sm' })) : null,
        job.status === 'paused-quota' && !isRun ? h('div.note.warn', `ครบจำนวนที่ส่งได้ของวันนี้ — จะส่งต่ออัตโนมัติ ${job.resumeAt ? new Date(job.resumeAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : 'วันถัดไป'} (ต้องเปิดแท็บนี้ไว้ และอาจต้องกดเชื่อมบัญชี)`) : null,
        job.status === 'stopped' && !isRun ? h('div.note.error', 'หยุดงาน: ' + (job.stopReason || 'มีข้อผิดพลาด'), h('div.small', 'ตรวจสาเหตุในบันทึกด้านล่าง แล้วกดส่งต่อเมื่อพร้อม')) : null,
        job.status === 'scheduled' && !isRun ? h('div.note.info.row.wrap', icon('calendar'), h('span', `ตั้งเวลาเริ่มส่ง ${new Date(job.scheduleAt).toLocaleString('th-TH', { dateStyle: 'full', timeStyle: 'short' })} — แท็บนี้ต้องเปิดอยู่ตอนถึงเวลา`), h('span.spacer'),
          btn('ยกเลิกการตั้งเวลา', async () => { job.status = 'ready'; job.scheduleAt = ''; await persist(job, { silent: false }); draw(); }, { kind: 'sm ghost' })) : null,
        job.status === 'done' && !isRun && !c.ready ? h('div.note.ok.row.wrap', icon('check'), h('span', `ส่งเสร็จแล้ว: สำเร็จ ${c.sent} · ล้มเหลว ${c.failed} · ข้าม ${c.skipped}`), h('span.spacer'), btn('ดูรายงาน', () => goStep(8), { kind: 'primary sm', ic: 'table' })) : null,
        c.uncertain ? uncertainBox(job, draw) : null,
        job.lastDry && !isRun ? h('div.note' + (job.lastDry.errors.length || job.lastDry.stopped ? '.warn' : '.ok'),
          `ผลทดลองส่งล่าสุด (${new Date(job.lastDry.at).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })}): เตรียมอีเมลได้ ${job.lastDry.ok} ฉบับ${job.lastDry.errors.length ? ` · มีปัญหา ${job.lastDry.errors.length} ฉบับ` : ' · ไม่พบปัญหา'} — ไม่ได้ส่งจริง`,
          job.lastDry.errors.slice(0, 20).map((x) => h('div.small', `• ${x.name}: ${x.error}`)), job.lastDry.stopped ? h('div.small', job.lastDry.stopped) : null) : null,
        (job.log || []).length ? h('details', { open: isRun }, h('summary', 'บันทึกการทำงาน'), logEl) : null),
      !isRun && c.ready ? h('section.card.pr-stack', h('h3.card-title', icon('shield'), 'ก่อนส่งจริง'),
        h('div.ms-checks',
          check(g.previewed, 'ตรวจตัวอย่างแล้ว (ขั้นที่ 5)', () => goStep(5)),
          check(g.tested, `ส่งทดสอบถึงตัวเองแล้ว${job.gates.testTo ? ' (' + job.gates.testTo + ')' : ''} (ขั้นที่ 6)`, () => goStep(6)),
          check(p.connected(), p.connected() ? `เชื่อมบัญชีแล้ว: ${p.account.email}` : 'ยังไม่ได้เชื่อมบัญชี (ขั้นที่ 6)', () => goStep(6))),
        (!g.previewed || !g.tested) && job.gates.previewed ? h('div.note.warn', 'มีการแก้ไขหลังตรวจตัวอย่าง/ส่งทดสอบ — ต้องทำสองขั้นนี้ใหม่ก่อนส่งจริง') : null,
        h('div.grid3',
          field('หน่วงเวลาต่ำสุด (วินาที)', num(job.throttle.min, (v) => { job.throttle.min = Math.max(1, +v || 2); if (job.throttle.max < job.throttle.min) job.throttle.max = job.throttle.min; saveSoon(); }, { min: 1, max: 120, width: '90px' })),
          field('หน่วงเวลาสูงสุด (วินาที)', num(job.throttle.max, (v) => { job.throttle.max = Math.max(job.throttle.min, +v || 5); saveSoon(); }, { min: 1, max: 300, width: '90px' })),
          field('ส่งได้อีกวันนี้', h('div', h('b', p.account ? `${left} / ${S.dailyQuota} ฉบับ` : `${S.dailyQuota} ฉบับ/วัน`), h('div.small.muted', 'ตั้งค่าเพดานได้ในหน้าตั้งค่า')))),
        p.account && c.ready > left ? h('div.note.warn', `วันนี้ส่งได้อีก ${left} ฉบับ — ที่เหลือ ${c.ready - left} ฉบับจะพักไว้และส่งต่อวันถัดไปเวลา ${S.resumeTime} (ต้องเปิดแท็บไว้)`) : null,
        h('div.muted.small', `ประมาณ ${eta < 1 ? 'ไม่ถึง 1' : eta} นาที สำหรับ ${Math.min(c.ready, left || c.ready)} ฉบับ`),
        h('div.row.wrap',
          btn('ทดลองส่ง (dry run) — ไม่ส่งจริง', async () => { if (!g.previewed) return toast('ตรวจตัวอย่างในขั้นที่ 5 ก่อน', 'warn'); startJob(app, job.id, { dry: true }); }, { ic: 'play', disabled: !g.previewed }),
          h('span.spacer'),
          btn(`ส่งจริง ${c.ready} ฉบับ…`, async () => {
            if (!(g.previewed && g.tested)) return toast('ต้องตรวจตัวอย่างและส่งทดสอบก่อน', 'warn');
            if (!p.connected()) return toast('เชื่อมบัญชีในขั้นที่ 6 ก่อน', 'warn');
            if (!(await finalConfirm(job, c, p))) return;
            try { if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission(); } catch { /* ignore */ }
            startJob(app, job.id);
          }, { kind: 'primary big', ic: 'mail', disabled: !(g.previewed && g.tested && p.connected()) })),
        scheduleBox(job, g, c, draw)) : null,
      !isRun && !c.ready && job.status !== 'done' && !c.uncertain ? h('div.note.info', 'ไม่มีฉบับที่รอส่ง') : null,
      nav(6, 8, { nextLabel: 'ดูรายงาน' }));
  };
  st.liveDraw = draw;
  await draw();
  return wrap;
}
function check(ok, label, go) { return h('div.ms-check' + (ok ? '.ok' : ''), h('span', ok ? '✓' : '✗'), h('span', label), !ok ? btn('ไปทำ', go, { kind: 'sm ghost' }) : null); }

function scheduleBox(job, g, c, redraw) {
  const d = new Date(Date.now() + 3600e3);
  d.setMinutes(0, 0, 0);
  const local = (x) => new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const inp = h('input', { type: 'datetime-local', value: local(d), min: local(new Date()), style: { maxWidth: '240px' } });
  return h('details', h('summary', 'ตั้งเวลาส่ง'),
    h('div.pr-stack', { style: { marginTop: '8px' } },
      h('div.note.warn', 'การตั้งเวลาทำงานเฉพาะตอนที่แท็บ M Hub นี้เปิดอยู่ (ไม่มีเซิร์ฟเวอร์ส่งแทน) — ถ้าปิดเครื่องหรือปิดแท็บ จะยังไม่ส่ง และเมื่อเปิดกลับมาหลังถึงเวลา ระบบจะขอให้กดเชื่อมบัญชีแล้วเริ่มส่ง'),
      h('div.row.wrap', inp, btn('ตั้งเวลา', async () => {
        if (!(g.previewed && g.tested)) return toast('ต้องตรวจตัวอย่างและส่งทดสอบก่อน', 'warn');
        const at = new Date(inp.value);
        if (!(at > new Date())) return toast('เลือกเวลาในอนาคต', 'warn');
        if (!(await confirmBox(`ตั้งเวลาส่งจริง ${c.ready} ฉบับ เวลา ${at.toLocaleString('th-TH', { dateStyle: 'full', timeStyle: 'short' })}?`, { ok: `ตั้งเวลาส่ง ${c.ready} ฉบับ` }))) return;
        job.status = 'scheduled'; job.scheduleAt = at.toISOString(); job.dryRun = false; job.waitingConnect = false;
        await persist(job, { silent: false });
        toast('ตั้งเวลาแล้ว — เปิดแท็บนี้ไว้', 'ok');
        redraw();
      }, { ic: 'calendar' }))));
}

function finalConfirm(job, c, p) {
  return new Promise((resolve) => {
    const close = (v) => { dlg.close(); dlg.remove(); resolve(v); };
    const ok = btn(`ส่งจริง ${c.ready} ฉบับ`, () => close(true), { kind: 'primary big', ic: 'mail' });
    ok.disabled = true;
    const chk = checkbox('ฉันตรวจตัวอย่างและอีเมลทดสอบแล้ว เนื้อหาและไฟล์แนบถูกต้อง', false, (v) => (ok.disabled = !v));
    const dlg = h('dialog.dialog.pr-dialog.ms-final',
      h('div.ms-final-n', `ส่งจริง ${c.ready} ฉบับ`),
      h('table.ms-headers',
        h('tr', h('th', 'จากบัญชี'), h('td', p.account.email)),
        h('tr', h('th', 'งาน'), h('td', job.name)),
        h('tr', h('th', 'หัวเรื่อง'), h('td', job.template.subject)),
        c.skipped ? h('tr', h('th', 'ไม่ส่ง'), h('td', `${c.skipped} ฉบับ (ไม่มีอีเมล/ยังไม่ยืนยันเอกสาร ฯลฯ)`)) : null,
        c.sent ? h('tr', h('th', 'ส่งไปแล้วก่อนหน้า'), h('td', `${c.sent} ฉบับ (จะไม่ส่งซ้ำ)`)) : null,
        h('tr', h('th', 'หน่วงเวลา'), h('td', `${job.throttle.min}–${job.throttle.max} วินาทีต่อฉบับ`))),
      h('div.note.warn', 'ส่งแล้วเรียกคืนไม่ได้ · ระหว่างส่งต้องเปิดแท็บนี้ไว้ (หยุดชั่วคราวได้ทุกเมื่อ)'),
      chk,
      h('div.row.end', btn('ยกเลิก', () => close(false)), ok));
    dlg.addEventListener('cancel', () => close(false));
    document.body.append(dlg);
    dlg.showModal();
  });
}

function uncertainBox(job, redraw) {
  const rows = job.recipients.filter((r) => r.status === 'uncertain');
  const p = st.app.providerFor(job);
  return h('div.note.warn.pr-stack',
    h('b', `ไม่แน่ใจว่าส่งถึงแล้วหรือยัง ${rows.length} ฉบับ (แอปถูกปิดระหว่างส่ง) — ระบบจะไม่ส่งซ้ำจนกว่าคุณจะเลือก`),
    job.provider === 'google' ? h('div.row.wrap', btn('ตรวจในกล่อง “ส่งแล้ว” ของ Gmail ให้', async () => {
      try {
        if (!p.connected() || !p.has('read')) await p.connect([...needScopes(job), 'read']);
        for (const r of rows) { const found = await p.findSent(r.msgId); r.status = found ? 'sent' : 'ready'; r.error = found ? '' : ''; if (found) r.sentAt ||= r.attemptAt; }
        await persist(job);
        toast('ตรวจแล้ว: ฉบับที่พบในกล่องส่งแล้วถูกบันทึกว่าส่งแล้ว ที่ไม่พบจะรอส่ง', 'ok', 6000);
      } catch (e) { toast(e.message, 'error', 7000); }
      redraw();
    }, { kind: 'sm', ic: 'scan' }), h('span.small', '(ขอสิทธิ์อ่านอีเมลเพิ่ม เพื่อค้นหาฉบับนี้ในกล่องส่งแล้วเท่านั้น)')) : null,
    h('div.pr-stack', rows.map((r) => h('div.row.wrap', h('span', displayName(r), ' · ', r.email), h('span.spacer'),
      btn('ถึงแล้ว (ไม่ต้องส่ง)', async () => { r.status = 'sent'; r.sentAt ||= r.attemptAt; r.error = 'ยืนยันเองว่าส่งถึงแล้ว'; await persist(job); redraw(); }, { kind: 'sm' }),
      btn('ยังไม่ถึง ส่งใหม่', async () => { r.status = 'ready'; r.error = ''; await persist(job); redraw(); }, { kind: 'sm ghost' })))));
}

/** เริ่ม/ส่งต่องาน (ใช้ทั้งปุ่มส่งจริง ตัวตั้งเวลา และการส่งต่อวันถัดไป) */
export async function startJob(app, jobId, { auto = false, dry = false } = {}) {
  if (app.running.has(jobId)) return;
  const job = await getLive(app, jobId);
  if (!job) return;
  const p = app.providerFor(job);
  if (!dry) {
    const g = gatesOk(job);
    if (!g.previewed || !g.tested) {
      job.status = 'paused'; (job.log ||= []).push({ at: new Date().toISOString(), msg: 'ไม่เริ่มส่ง: มีการแก้ไขหลังตรวจตัวอย่าง/ส่งทดสอบ — ต้องทำสองขั้นนี้ใหม่' });
      await persist(job, { silent: false }); emitJob(app, job);
      toast(`งาน “${job.name}”: ต้องตรวจตัวอย่างและส่งทดสอบใหม่ก่อนส่ง`, 'warn', 7000);
      return;
    }
    if (!p.connected()) { job.status = 'paused-auth'; await persist(job, { silent: false }); emitJob(app, job); return; }
  }
  job.waitingConnect = false;
  job.dryRun = dry;
  job.maxStep = Math.max(job.maxStep || 1, 8);
  job.keepFiles = !app.settings.deleteEachAfterSend;
  prepareStatuses(job);
  const before = { startedAt: job.startedAt, finishedAt: job.finishedAt, failed: new Set(job.recipients.filter((r) => r.status === 'failed').map((r) => r.rowId)) };
  const ac = new AbortController();
  app.running.set(jobId, ac);
  emitJob(app, job);
  let status;
  try {
    status = await runJob(job, { provider: p, dry, signal: ac.signal, settings: { ...app.settings, minDelay: +job.throttle.min || 2, maxDelay: +job.throttle.max || 5 }, onUpdate: () => emitJob(app, job) });
  } catch (e) {
    console.error(e);
    job.status = 'stopped'; job.stopReason = e.message;
    status = 'stopped';
  } finally {
    app.running.delete(jobId);
  }
  if (dry) {
    // ทดลองส่งไม่ทิ้งร่องรอยในสถานะรายแถว: เก็บผลไว้เป็นสรุป แล้วคืนทุกฉบับเป็น “รอส่ง”
    const errors = job.recipients.filter((r) => r.status === 'failed' && !before.failed.has(r.rowId)).map((r) => ({ rowId: r.rowId, name: displayName(r), error: r.error }));
    const ok = job.recipients.filter((r) => r.status === 'dry-ok').length;
    for (const r of job.recipients) if (r.status === 'dry-ok' || (r.status === 'failed' && !before.failed.has(r.rowId))) { r.status = 'ready'; r.error = ''; }
    job.lastDry = { at: new Date().toISOString(), ok, errors, stopped: status === 'stopped' ? job.stopReason : '' };
    job.status = status === 'paused' ? 'paused' : 'ready';
    job.dryRun = false; job.stopReason = '';
    job.startedAt = before.startedAt; job.finishedAt = before.finishedAt;
    status = status === 'paused' ? 'paused' : 'dry-done';
  }
  if (!dry && job.recipients.some((r) => r.status === 'sent' && !r.contactRecorded)) await recordContacts(job).catch((e) => console.error(e));
  await persist(job, { silent: false });
  emitJob(app, job);
  const c = counts(job);
  const notify = (body) => { try { if (document.hidden && 'Notification' in window && Notification.permission === 'granted') new Notification("L'Arts Mail Sender", { body }); } catch { /* ignore */ } };
  if (status === 'dry-done') toast(`ทดลองส่งเสร็จ: ผ่าน ${job.lastDry.ok} ฉบับ${job.lastDry.errors.length ? ` · มีปัญหา ${job.lastDry.errors.length} ฉบับ` : ''} (ไม่ได้ส่งจริง)`, job.lastDry.errors.length ? 'warn' : 'ok', 8000);
  else if (status === 'done') { const m = `ส่งเสร็จ “${job.name}”: สำเร็จ ${c.sent} · ล้มเหลว ${c.failed}`; toast(m, 'ok', 8000); notify(m); }
  else if (status === 'paused-auth') { toast('การเชื่อมบัญชีหมดอายุ — กดเชื่อมอีกครั้งเพื่อส่งต่อ', 'warn', 8000); notify(`งาน “${job.name}” หยุดรอเชื่อมบัญชีใหม่`); }
  else if (status === 'paused-quota') { toast('ครบจำนวนที่ส่งได้วันนี้ — จะส่งต่อวันถัดไป', 'warn', 8000); notify(`งาน “${job.name}” ครบ quota วันนี้ จะส่งต่อพรุ่งนี้`); }
  else if (status === 'stopped') { toast('หยุดงาน: ' + (job.stopReason || ''), 'error', 10000); notify(`งาน “${job.name}” หยุด: ${job.stopReason || ''}`); }
  return status;
}

// ============ 8. รายงาน ============
async function step8(job) {
  const app = st.app;
  const wrap = h('div.pr-stack');
  let filter = 'all';
  let q = '';
  const draw = async () => {
    const c = counts(job);
    const rows = job.recipients.filter((r) => (filter === 'all' || (filter === 'bounced' ? r.bounced : r.status === filter)) && (!q || (displayName(r) + ' ' + r.email).toLowerCase().includes(q.toLowerCase())));
    const rate = c.sent + c.failed ? Math.round((c.sent / (c.sent + c.failed)) * 1000) / 10 : 0;
    setKids(wrap,
      h('section.card.pr-stack',
        h('div.row.wrap', h('h3.card-title', icon('table'), 'รายงานผลการส่ง'), h('span.spacer'), job.finishedAt ? h('span.muted.small', 'เสร็จ ' + new Date(job.finishedAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })) : null),
        h('div.ms-tiles', tile('ส่งสำเร็จ', c.sent, 'ok'), tile('ล้มเหลว', c.failed, c.failed ? 'err' : ''), tile('ข้าม', c.skipped, c.skipped ? 'warn' : ''), tile('ตีกลับ', c.bounced, c.bounced ? 'err' : ''), c.uncertain ? tile('ไม่แน่ใจ', c.uncertain, 'warn') : null, tile('อัตราสำเร็จ', rate + '%', '')),
        h('div.row.wrap',
          btn('ส่งออก Excel', () => exportReport(job), { ic: 'download', kind: 'primary' }),
          c.failed ? btn(`ส่งใหม่เฉพาะที่ล้มเหลว (${c.failed})`, async () => {
            if (app.running.has(job.id)) return;
            for (const r of job.recipients) if (r.status === 'failed') { r.status = 'ready'; r.error = ''; }
            if (['done', 'stopped'].includes(job.status)) job.status = 'paused';
            await persist(job, { silent: false });
            goStep(7);
          }, { ic: 'refresh' }) : null,
          job.provider === 'google' && c.sent ? btn('ตรวจอีเมลตีกลับ', () => checkBounces(job, draw), { ic: 'scan' }) : null,
          c.bounced ? btn('ส่งออกรายการแก้อีเมล', () => exportBounceFix(job), { ic: 'download', kind: 'ghost' }) : null,
          btn('ทางสำรอง: Apps Script', async () => {
            const { exportAppsScript } = await import('./appscript.js');
            prepareStatuses(job);
            const res = await exportAppsScript(job);
            if (!res.count) return toast('ไม่มีฉบับที่รอส่ง', 'warn');
            download(res.blob, `AppsScript - ${job.name}.zip`);
            toast(`ส่งออก ${res.count} ฉบับเป็นชุด Apps Script แล้ว — อ่านไฟล์ “อ่านก่อน.txt”`, 'ok', 6000);
          }, { ic: 'external', kind: 'ghost' })),
        h('div.row.wrap',
          seg([['all', 'ทั้งหมด'], ['sent', 'ส่งแล้ว'], ['failed', 'ล้มเหลว'], ['skipped', 'ข้าม'], ['bounced', 'ตีกลับ'], ['ready', 'รอส่ง']], filter, (v) => { filter = v; draw(); }),
          h('input', { type: 'search', value: q, placeholder: 'ค้นหา', style: { maxWidth: '220px' }, oninput: debounce((e) => { q = e.target.value; draw(); }, 200) })),
        h('div.table-wrap', h('table.table.ms-table',
          h('thead', h('tr', h('th', '#'), h('th', 'ผู้รับ'), h('th', 'เอกสาร'), h('th', 'สถานะ'), h('th', 'เวลา'), h('th', 'Message ID'), h('th', 'หมายเหตุ'))),
          h('tbody', rows.slice(0, 1000).map((r) => h('tr',
            h('td.muted', r.rowId.slice(1)),
            h('td', h('div', displayName(r)), h('div.small.muted', r.email)),
            h('td.small', r.attachName || r.fileName || (r.driveLink ? 'ลิงก์ Drive' : '—')),
            h('td', h('span.' + ({ sent: 'status-ok', failed: 'status-err', skipped: 'status-warn', uncertain: 'status-warn' }[r.status] || 'muted'), ROW_TH[r.status] || r.status), r.bounced ? h('span.badge.err', 'ตีกลับ') : null),
            h('td.small', r.sentAt ? new Date(r.sentAt).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'medium' }) : ''),
            h('td.small.ms-mono', r.providerId || ''),
            h('td.small', r.bounced ? bounceFix(job, r, draw) : r.error || ''))))),
          rows.length > 1000 ? h('div.muted.small', `แสดง 1,000 แถวแรก จาก ${rows.length} — ส่งออก Excel เพื่อดูทั้งหมด`) : null)),
      h('section.card.pr-stack', h('h3.card-title', icon('shield'), 'ปิดงานและลบไฟล์ชั่วคราว'),
        h('div.hint', 'ไฟล์เอกสารที่คัดลอก/แยก/สร้างไว้ในงานนี้ (ข้อมูลส่วนบุคคล) จะถูกลบออกจากเบราว์เซอร์ · รายงานยังเก็บไว้ · ส่งซ้ำหรือแก้อีเมลตีกลับแล้วส่งใหม่หลังจากนี้จะต้องเตรียมเอกสารใหม่'
          + (app.settings.cleanupDays ? ` · ระบบลบให้อัตโนมัติ ${app.settings.cleanupDays} วันหลังส่งเสร็จ` : '')),
        job.closed ? h('div.note.ok', 'ปิดงานแล้ว — ลบไฟล์ชั่วคราวแล้ว') : btn('ปิดงานและลบไฟล์ชั่วคราว', async () => {
          if (app.running.has(job.id)) return toast('หยุดการส่งก่อน', 'warn');
          if (!(await confirmBox('ปิดงานและลบไฟล์เอกสารชั่วคราวของงานนี้?', { ok: 'ปิดงาน', danger: true }))) return;
          await closeJob(job);
          toast('ปิดงานแล้ว — ลบไฟล์ชั่วคราวแล้ว', 'ok');
          draw();
        }, { kind: 'danger', ic: 'trash' })),
      nav(7, null));
  };
  st.liveDraw = draw;
  await draw();
  return wrap;
}

export async function closeJob(job) {
  await removeJobFiles(job.id);
  for (const d of job.docs || []) delete d.text; // ข้อความที่อ่านจาก PDF
  for (const r of job.recipients) if (r.fileName) r.fileRemoved = true;
  job.closed = true; job.closedAt = new Date().toISOString();
  await persist(job, { silent: false });
}

function bounceFix(job, r, redraw) {
  const inp = h('input', { type: 'email', placeholder: 'อีเมลใหม่', style: { width: '200px' } });
  return h('div.pr-stack',
    h('span.status-err', r.bounceInfo || 'อีเมลตีกลับ'),
    job.closed ? null : h('div.row', inp, btn('แก้และเตรียมส่งใหม่', async () => {
      const v = inp.value.trim().toLowerCase();
      if (!EMAIL_RE.test(v)) return toast('อีเมลไม่ถูกต้อง', 'warn');
      // สมุดรายชื่อ: อีเมลเดิมเลิกใช้ → อีเมลใหม่
      const contacts = await db.list('contacts');
      const old = contacts.find((c) => String(c.email).toLowerCase() === r.email);
      if (old) await db.put('contacts', { ...old, outdated: true, replacedBy: v });
      if (!contacts.some((c) => String(c.email).toLowerCase() === v)) await db.put('contacts', { email: v, title: r.title, first: r.first, last: r.last, source: job.name });
      r.prevEmail = r.email; r.email = v; r.bounced = false; r.status = 'pending'; r.error = ''; r.providerId = ''; r.sentAt = ''; r.msgId = ''; r.contactRecorded = false;
      if (['done', 'stopped'].includes(job.status)) job.status = 'paused';
      await persist(job, { silent: false });
      toast('แก้อีเมลแล้ว — ต้องตรวจตัวอย่างและส่งทดสอบอีกครั้ง แล้วจึงส่งฉบับนี้ในขั้นส่งจริง', 'ok', 7000);
      redraw();
    }, { kind: 'sm' })));
}

async function checkBounces(job, redraw) {
  const p = st.app.providerFor(job);
  try {
    if (!p.connected() || !p.has('read')) await p.connect([...needScopes(job), 'read']);
    const days = Math.max(1, Math.min(60, Math.ceil((Date.now() - Date.parse(job.startedAt || job.createdAt)) / 864e5) + 1));
    const list = await p.listBounces(days);
    let n = 0;
    for (const r of job.recipients) {
      if (r.status !== 'sent' || r.bounced) continue;
      const hit = list.find((b) => String(b.failed).toLowerCase().includes(r.email) || String(b.text).toLowerCase().includes(r.email));
      if (!hit) continue;
      r.bounced = true; r.bounceAt = hit.date || new Date().toISOString(); n++;
      // เก็บเฉพาะเหตุผลสั้น ๆ ไม่เก็บเนื้อหาอีเมลตีกลับ
      const why = /does not exist|no such user|user unknown|not found|ไม่มีผู้ใช้/i.test(hit.text) ? 'ไม่มีอีเมลนี้' : /mailbox (is )?full|quota/i.test(hit.text) ? 'กล่องจดหมายเต็ม' : /blocked|rejected|spam/i.test(hit.text) ? 'ปลายทางปฏิเสธ' : 'ส่งไม่ถึง';
      r.bounceInfo = 'ตีกลับ: ' + why;
    }
    job.bounceCheckedAt = new Date().toISOString();
    await persist(job, { silent: false });
    if (n) {
      const contacts = await db.list('contacts');
      for (const r of job.recipients.filter((x) => x.bounced)) { const c = contacts.find((x) => String(x.email).toLowerCase() === r.email); if (c && !c.bouncedAt) await db.put('contacts', { ...c, bouncedAt: r.bounceAt }, { silent: true }); }
    }
    toast(n ? `พบอีเมลตีกลับ ${n} ฉบับ` : 'ไม่พบอีเมลตีกลับของงานนี้', n ? 'warn' : 'ok', 6000);
  } catch (e) { toast(e.message, 'error', 7000); }
  redraw();
}

async function exportReport(job) {
  const XLSX = await loadXLSX();
  const head = ['ลำดับ', 'คำนำหน้า', 'ชื่อ', 'นามสกุล', 'อีเมล', 'เอกสาร', 'สถานะ', 'ตีกลับ', 'เวลาที่ส่ง', 'Message ID', 'หมายเหตุ'];
  const aoa = [head, ...job.recipients.map((r) => [+r.rowId.slice(1), r.title, r.first, r.last, r.email, r.attachName || r.fileName || '', ROW_TH[r.status] || r.status, r.bounced ? 'ตีกลับ' : '', r.sentAt ? new Date(r.sentAt).toLocaleString('th-TH') : '', r.providerId || '', r.bounceInfo || r.error || ''])];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [{ wch: 6 }, { wch: 10 }, { wch: 16 }, { wch: 18 }, { wch: 30 }, { wch: 34 }, { wch: 12 }, { wch: 8 }, { wch: 20 }, { wch: 20 }, { wch: 40 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'รายงาน');
  const c = counts(job);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['งาน', job.name], ['ชื่อกิจกรรม', job.eventName || ''], ['หัวเรื่อง', job.template.subject], ['ส่งจากบัญชี', job.provider], ['เริ่ม', job.startedAt ? new Date(job.startedAt).toLocaleString('th-TH') : ''], ['เสร็จ', job.finishedAt ? new Date(job.finishedAt).toLocaleString('th-TH') : ''], ['ผู้รับทั้งหมด', c.total], ['ส่งสำเร็จ', c.sent], ['ล้มเหลว', c.failed], ['ข้าม', c.skipped], ['ตีกลับ', c.bounced]]), 'สรุป');
  download(new Blob([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `รายงาน - ${job.name}.xlsx`);
}
async function exportBounceFix(job) {
  const XLSX = await loadXLSX();
  const rows = job.recipients.filter((r) => r.bounced);
  const ws = XLSX.utils.aoa_to_sheet([['ลำดับ', 'คำนำหน้า', 'ชื่อ', 'นามสกุล', 'อีเมลเดิม (ตีกลับ)', 'เหตุผล', 'อีเมลใหม่'], ...rows.map((r) => [+r.rowId.slice(1), r.title, r.first, r.last, r.email, r.bounceInfo || '', ''])]);
  ws['!cols'] = [{ wch: 6 }, { wch: 10 }, { wch: 16 }, { wch: 18 }, { wch: 30 }, { wch: 20 }, { wch: 30 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'แก้อีเมลแล้วส่งใหม่');
  download(new Blob([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `แก้อีเมลแล้วส่งใหม่ - ${job.name}.xlsx`);
}

