// เครื่องมือ: รวม / แยก / แปลง PDF (ทำในเครื่อง ไม่ต้องใช้ Acrobat)
import { h, setKids, btn, field, select, toast, progressBar, safeName, splitExt, naturalCompare, dropZone, pickFiles, text, download, tabs, nextFrame, formatBytes, card } from '../core/ui.js';
import { icon } from '../core/icons.js';
import { outputChooser, openSink } from '../core/output.js';
import { pdfLib, openPdf, renderPdfPage, pageLines } from '../core/pdf.js';
import { IMAGE_RE, decodeImage, drawResized, targetSize } from '../core/image.js';

// "1-3, 5, 8-" → [[1,3],[5,5],[8,n]] (เลขหน้าเริ่มที่ 1)
export function parseRanges(spec, n) {
  const s = String(spec || '').replace(/\s/g, '');
  if (!s || /^(all|ทั้งหมด|ทุกหน้า)$/i.test(s)) return [[1, n]];
  const out = [];
  for (const part of s.split(/[,;]/).filter(Boolean)) {
    const m = part.match(/^(\d*)(?:-(\d*))?$/);
    if (!m) throw new Error(`รูปแบบหน้าไม่ถูกต้อง: “${part}”`);
    const a = m[1] ? +m[1] : 1;
    const b = part.includes('-') ? (m[2] ? +m[2] : n) : a;
    if (a < 1 || b > n || a > b) throw new Error(`หน้า “${part}” เกินจำนวนหน้า (มี ${n} หน้า)`);
    out.push([a, b]);
  }
  return out;
}
const expand = (ranges) => ranges.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i - 1));

async function loadPdf(file) {
  const { PDFDocument } = await pdfLib();
  return PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
}

async function copyPages(target, src, indices, rotate) {
  const { degrees } = await pdfLib();
  const pages = await target.copyPages(src, indices);
  for (const p of pages) {
    if (rotate) p.setRotation(degrees((p.getRotation().angle + rotate) % 360));
    target.addPage(p);
  }
}

const rotateSel = (state) => field('หมุนหน้า', select([[0, 'ไม่หมุน'], [90, 'หมุนขวา 90°'], [180, 'กลับหัว 180°'], [270, 'หมุนซ้าย 90°']], state.rotate, (v) => (state.rotate = +v)));

// ---------- รวมไฟล์ ----------
function mergeTab() {
  const files = []; // {file, pages, range}
  const state = { rotate: 0, name: 'รวมไฟล์' };
  const listEl = h('div.list');
  const draw = () => {
    listEl.replaceChildren(...files.map((x, i) => h('div.list-item',
      h('span.muted', i + 1), icon('file'),
      h('span.name', { title: x.file.name }, x.file.name, h('span.muted.small', `  · ${x.pages} หน้า · ${formatBytes(x.file.size)}`)),
      h('input', { type: 'text', value: x.range, placeholder: 'ทุกหน้า', style: { width: '120px' }, title: 'เลือกหน้า เช่น 1-3, 5', oninput: (e) => (x.range = e.target.value) }),
      btn('', () => { if (i) { [files[i - 1], files[i]] = [files[i], files[i - 1]]; draw(); } }, { ic: 'up', kind: 'icon-only sm', title: 'เลื่อนขึ้น' }),
      btn('', () => { if (i < files.length - 1) { [files[i + 1], files[i]] = [files[i], files[i + 1]]; draw(); } }, { ic: 'down', kind: 'icon-only sm', title: 'เลื่อนลง' }),
      btn('', () => { files.splice(i, 1); draw(); }, { ic: 'x', kind: 'icon-only sm', title: 'เอาออก' }))));
    if (!files.length) listEl.append(h('div.muted', 'ยังไม่มีไฟล์'));
  };
  const add = async (entries) => {
    for (const { file } of entries.filter((x) => /\.pdf$/i.test(x.file.name)).sort((a, b) => naturalCompare(a.path, b.path))) {
      try { const d = await loadPdf(file); files.push({ file, pages: d.getPageCount(), range: '' }); }
      catch (e) { toast(`${file.name}: เปิดไม่ได้ (${e.message})`, 'error'); }
    }
    draw();
  };
  const drop = h('div.drop', h('p', 'ลากไฟล์ PDF หลายไฟล์มาวาง หรือ'), btn('เลือกไฟล์ PDF', async () => add(await pickFiles({ accept: '.pdf,application/pdf' })), { kind: 'primary', ic: 'file' }));
  dropZone(drop, add);
  const result = h('div');
  draw();
  return [
    card(null, drop, listEl, h('div.hint', 'ช่อง “ทุกหน้า” ใส่เลขหน้าที่ต้องการได้ เช่น 1-3, 5 · เรียงลำดับไฟล์ด้วยลูกศร'),
      h('div.grid3', field('ชื่อไฟล์ผลลัพธ์', text(state.name, (v) => (state.name = v))), rotateSel(state)),
      h('div.row', btn('รวมเป็นไฟล์เดียว', async () => {
        if (files.length < 1) return toast('เลือกไฟล์ PDF ก่อน', 'warn');
        try {
          const { PDFDocument } = await pdfLib();
          const outDoc = await PDFDocument.create();
          for (const x of files) await copyPages(outDoc, await loadPdf(x.file), expand(parseRanges(x.range, x.pages)), state.rotate);
          const blob = new Blob([await outDoc.save()], { type: 'application/pdf' });
          download(blob, safeName(state.name, 'รวมไฟล์') + '.pdf');
          result.replaceChildren(h('div.note.ok', `รวม ${files.length} ไฟล์ → ${outDoc.getPageCount()} หน้า (${formatBytes(blob.size)})`));
        } catch (e) { toast(e.message, 'error'); }
      }, { kind: 'primary big', ic: 'merge' })), result),
  ];
}

// ---------- แยก / ดึงหน้า / หมุน ----------
// แยกเป็นรายการก่อน (ยังไม่บันทึก) → ดูตัวอย่าง/ข้อความในไฟล์ ตั้งชื่อ หมุน เลือก → บันทึกที่เลือก หรือบันทึกทั้งหมด
async function renderPage(doc, pageNo, width, extra = 0) {
  const page = await doc.getPage(pageNo);
  const rotation = (page.rotate + extra) % 360;
  const vp1 = page.getViewport({ scale: 1, rotation });
  const vp = page.getViewport({ scale: width / vp1.width, rotation });
  const c = h('canvas', { width: Math.round(vp.width), height: Math.round(vp.height) });
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  return c;
}
const rangeLabel = (rs) => rs.map(([a, b]) => (a === b ? a : `${a}-${b}`)).join(',');
const stripPdf = (s) => String(s || '').replace(/\.pdf$/i, '').trim();

export function nameFromPattern(tpl, { base, label, index, total, line }) {
  const w = String(total).length;
  return String(tpl || '').replace(/\{ชื่อไฟล์\}/g, base).replace(/\{หน้า\}/g, label).replace(/\{ลำดับ\}/g, String(index + 1).padStart(w, '0')).replace(/\{ข้อความ\}/g, line || '').replace(/\s+/g, ' ').trim();
}

function splitTab() {
  let src = null, n = 0, jsDoc = null, libDoc = null, base = '';
  const state = { mode: 'each', spec: '', rotate: 0, pattern: '{ชื่อไฟล์} หน้า {หน้า}' };
  let items = []; // { ranges, pages: [เลขหน้า], name, rotate, selected, saved, lines: Map(page → lines) }
  const info = h('div.muted', 'ยังไม่ได้เลือกไฟล์');
  const specWrap = h('span');
  const out = outputChooser('pdf-split');
  const result = h('div');
  const prog = progressBar();
  const listBox = h('div.pdf-split', { hidden: true });
  const drawSpec = () => specWrap.replaceChildren(state.mode === 'each' ? '' : field(state.mode === 'ranges' ? 'ช่วงหน้า (แต่ละช่วงเป็น 1 ไฟล์)' : 'หน้าที่ต้องการ', text(state.spec, (v) => (state.spec = v), { placeholder: state.mode === 'ranges' ? 'เช่น 1-3, 4-6, 7-' : 'เช่น 2, 5-7' })));
  drawSpec();

  let loading = null;
  const load = async (entries) => {
    const f = entries.find((x) => /\.pdf$/i.test(x.file.name));
    if (!f) return;
    info.textContent = `กำลังเปิด ${f.file.name}…`;
    loading = (async () => {
      try {
        const d = await loadPdf(f.file);
        const js = await openPdf(f.file);
        if (jsDoc) jsDoc.destroy();
        src = f.file; n = d.getPageCount(); libDoc = d; jsDoc = js; base = safeName(splitExt(src.name)[0]);
        info.textContent = `${src.name} · ${n} หน้า · ${formatBytes(src.size)}`;
        items = []; listBox.hidden = true; setKids(result);
      } catch (e) { info.textContent = src ? `${src.name} · ${n} หน้า` : 'ยังไม่ได้เลือกไฟล์'; toast('เปิดไม่ได้: ' + e.message, 'error'); }
    })();
    await loading;
    loading = null;
  };
  const drop = h('div.drop', h('p', 'ลากไฟล์ PDF มาวาง หรือ'), btn('เลือกไฟล์ PDF', async () => load(await pickFiles({ accept: '.pdf,application/pdf', multiple: false })), { kind: 'primary', ic: 'file' }));
  dropZone(drop, load);

  // ---------- ข้อความในหน้า (ชั้นข้อความ หรือ OCR เมื่อผู้ใช้เปิดใช้) ----------
  let useOcr = false;
  async function linesOf(pageNo) {
    let lines = await pageLines(jsDoc, pageNo);
    if (!lines.length && useOcr) {
      const { recognizeLines } = await import('../core/ocr.js');
      const c = await renderPage(jsDoc, pageNo, 1800);
      lines = (await recognizeLines(c, { langs: 'tha+eng' })).map((l) => l.text);
      c.width = 0;
    }
    return lines;
  }

  // ---------- สร้างรายการไฟล์ ----------
  async function build() {
    if (loading) await loading; // ไฟล์ยังเปิดไม่เสร็จ รอก่อน
    if (!src) return toast('เลือกไฟล์ PDF ก่อน', 'warn');
    let groups;
    try {
      groups = state.mode === 'each' ? Array.from({ length: n }, (_, i) => [[i + 1, i + 1]])
        : state.mode === 'ranges' ? parseRanges(state.spec, n).map((r) => [r]) : [parseRanges(state.spec, n)];
    } catch (e) { return toast(e.message, 'error'); }
    items = groups.map((rs, i) => ({ ranges: rs, pages: expand(rs).map((x) => x + 1), name: nameFromPattern(state.pattern, { base, label: rangeLabel(rs), index: i, total: groups.length }), rotate: 0, selected: false, saved: false }));
    setKids(result);
    listBox.hidden = false;
    drawList();
    listBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ภาพย่อแบบโหลดเมื่อเลื่อนมาเห็น
  let thumbQ = Promise.resolve();
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((ents) => {
    for (const e of ents) if (e.isIntersecting) { io.unobserve(e.target); e.target.__load(); }
  }, { rootMargin: '200px' }) : null;
  function thumb(it) {
    const box = h('div.pdf-thumb', { title: 'ดูตัวอย่าง', onclick: () => preview(items.indexOf(it)) });
    const rot = (state.rotate + it.rotate) % 360;
    if (it.thumb && it.thumbRot === rot) { box.append(it.thumb); return box; } // ใช้ภาพย่อเดิม ไม่วาดใหม่
    box.__load = () => { thumbQ = thumbQ.then(async () => { if (!box.isConnected) return; try { const c = await renderPage(jsDoc, it.pages[0], 120, rot); it.thumb = c; it.thumbRot = rot; box.replaceChildren(c); } catch { /* ข้าม */ } }); };
    if (io) io.observe(box); else box.__load();
    return box;
  }

  const head = h('div.row.wrap');
  const rows = h('div.list');
  function drawHead() {
    const sel = items.filter((x) => x.selected).length;
    const all = h('input', { type: 'checkbox', 'aria-label': 'เลือกทั้งหมด', checked: sel === items.length && sel > 0, onchange: (e) => { for (const x of items) x.selected = e.target.checked; drawList(); } });
    all.indeterminate = sel > 0 && sel < items.length;
    setKids(head, 
      h('label.check', all, h('span', `เลือก ${sel} / ${items.length} ไฟล์`)),
      h('span.spacer'),
      btn(`บันทึกที่เลือก (${sel})`, () => save(items.filter((x) => x.selected)), { kind: 'primary', ic: 'save', disabled: !sel }),
      btn(`บันทึกทั้งหมด (${items.length})`, () => save(items), { ic: 'download' }));
  }
  function drawList() {
    drawHead();
    const names = new Map();
    for (const x of items) { const k = safeName(stripPdf(x.name), 'x').toLowerCase(); names.set(k, (names.get(k) || 0) + 1); }
    setKids(rows, ...items.map((it, i) => {
      const dup = names.get(safeName(stripPdf(it.name), 'x').toLowerCase()) > 1;
      const rot = (state.rotate + it.rotate) % 360;
      return h('div.list-item.pdf-item' + (it.selected ? '.sel' : ''), { 'data-i': i },
        h('input', { type: 'checkbox', checked: it.selected, 'aria-label': 'เลือก ' + it.name, onchange: (e) => { it.selected = e.target.checked; drawHead(); e.target.closest('.pdf-item').classList.toggle('sel', it.selected); } }),
        thumb(it),
        h('div.pdf-item-main',
          h('div.row.pdf-name', h('input', { type: 'text', value: it.name, 'aria-label': `ชื่อไฟล์ที่ ${i + 1}`, class: dup ? 'dup' : '', onchange: (e) => { it.name = stripPdf(e.target.value) || it.name; drawList(); } }), h('span.muted', '.pdf')),
          h('div.small.muted', `หน้า ${rangeLabel(it.ranges)} · ${it.pages.length} หน้า${rot ? ` · หมุน ${rot}°` : ''}`, dup ? h('span.status-warn', ' · ชื่อซ้ำ (จะต่อท้าย (2))') : null, it.saved ? h('span.status-ok', ' · บันทึกแล้ว') : null)),
        btn('', () => { it.rotate = (it.rotate + 90) % 360; drawList(); }, { ic: 'rotate', kind: 'icon-only sm', title: 'หมุนไฟล์นี้ 90°' }),
        btn('ดู', () => preview(i), { ic: 'eye', kind: 'sm' }),
        btn('', () => save([it]), { ic: 'download', kind: 'icon-only sm', title: 'บันทึกไฟล์นี้' }));
    }));
  }

  const patIn = text(state.pattern, (v) => (state.pattern = v), { 'aria-label': 'รูปแบบชื่อไฟล์' });
  listBox.append(
    h('h3.card-title', icon('files'), 'ไฟล์ที่แยกได้ — ตรวจและตั้งชื่อก่อนบันทึก'),
    h('div.row.wrap.pdf-pattern',
      field('ตั้งชื่อทุกไฟล์ตามรูปแบบ', patIn, 'ใช้ {ชื่อไฟล์} {หน้า} {ลำดับ} และ {ข้อความ} (บรรทัดที่เลือกจากหน้าดูตัวอย่าง)'),
      btn('ใช้รูปแบบนี้', () => applyPattern(), { kind: 'sm' })),
    head, rows,
    h('div.hint', 'กด “ดู” เพื่อเปิดดูทุกหน้าและข้อความในไฟล์ · คลิกบรรทัดข้อความเพื่อใช้เป็นชื่อไฟล์ หรือใช้บรรทัดเดียวกันตั้งชื่อทุกไฟล์ (เช่น ชื่อคนในเกียรติบัตร)'));

  let lineIdx = null; // { offset: ลำดับหน้าในไฟล์, k: ลำดับบรรทัด }
  async function applyPattern() {
    const needLine = /\{ข้อความ\}/.test(state.pattern);
    if (needLine && !lineIdx) return toast('เปิด “ดู” แล้วกด “ใช้บรรทัดนี้กับทุกไฟล์” เพื่อเลือกบรรทัดของ {ข้อความ} ก่อน', 'warn', 6000);
    let empty = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      let line = '';
      if (needLine) {
        prog.set(i, items.length, `อ่านข้อความ ${i + 1} / ${items.length}`);
        const p = it.pages[Math.min(lineIdx.offset, it.pages.length - 1)];
        line = (await linesOf(p))[lineIdx.k] || '';
        if (!line) empty++;
      }
      it.name = nameFromPattern(state.pattern, { base, label: rangeLabel(it.ranges), index: i, total: items.length, line }) || it.name;
    }
    prog.hide();
    drawList();
    toast(empty ? `ตั้งชื่อแล้ว — ${empty} ไฟล์ไม่มีข้อความในบรรทัดนั้น ตรวจชื่ออีกครั้ง` : 'ตั้งชื่อทุกไฟล์แล้ว', empty ? 'warn' : 'ok', 5000);
  }

  // ---------- หน้าดูตัวอย่าง ----------
  function preview(i0) {
    let i = i0, pi = 0;
    const view = h('div.pdf-view');
    const pageNav = h('div.row.wrap');
    const linesBox = h('div.pdf-lines');
    const nameIn = h('input', { type: 'text', 'aria-label': 'ชื่อไฟล์', onchange: () => { items[i].name = stripPdf(nameIn.value) || items[i].name; nameIn.value = items[i].name; drawList(); } });
    const selBox = h('input', { type: 'checkbox', onchange: () => { items[i].selected = selBox.checked; drawList(); } });
    const pos = h('span.muted');
    let token = 0;
    async function draw() {
      const it = items[i];
      const my = ++token;
      nameIn.value = it.name;
      selBox.checked = it.selected;
      pos.textContent = `ไฟล์ ${i + 1} / ${items.length}`;
      const pg = it.pages[pi];
      setKids(pageNav, 
        it.pages.length > 1 ? btn('', () => { pi = (pi - 1 + it.pages.length) % it.pages.length; draw(); }, { ic: 'left', kind: 'icon-only sm', title: 'หน้าก่อน' }) : null,
        h('span', `หน้า ${pi + 1} / ${it.pages.length} ในไฟล์นี้ (หน้า ${pg} ของต้นฉบับ)`),
        it.pages.length > 1 ? btn('', () => { pi = (pi + 1) % it.pages.length; draw(); }, { ic: 'right', kind: 'icon-only sm', title: 'หน้าถัดไป' }) : null,
        h('span.spacer'),
        btn('หมุน 90°', () => { it.rotate = (it.rotate + 90) % 360; drawList(); draw(); }, { ic: 'rotate', kind: 'sm ghost' }));
      setKids(view, h('div.muted', 'กำลังแสดง…'));
      setKids(linesBox, h('div.muted.small', 'กำลังอ่านข้อความ…'));
      const w = Math.min(900, Math.max(320, (dlg.clientWidth || 800) - 48));
      const c = await renderPage(jsDoc, pg, w * Math.min(2, window.devicePixelRatio || 1), (state.rotate + it.rotate) % 360);
      if (my !== token) return;
      c.style.width = '100%';
      setKids(view, c);
      const lines = await linesOf(pg);
      if (my !== token) return;
      setKids(linesBox, 
        h('div.small', h('b', 'ข้อความในหน้านี้'), ' — คลิกบรรทัดเพื่อใช้เป็นชื่อไฟล์'),
        lines.length ? h('div.pdf-line-list', lines.slice(0, 60).map((l, k) => h('div.pdf-line',
          h('button.chip', { type: 'button', title: 'ใช้เป็นชื่อไฟล์นี้', onclick: () => { it.name = safeName(l, it.name); nameIn.value = it.name; drawList(); toast('ตั้งชื่อไฟล์นี้แล้ว', 'ok', 1500); } }, l),
          items.length > 1 ? h('button.linklike.small', { type: 'button', onclick: async () => {
            lineIdx = { offset: pi, k };
            if (!/\{ข้อความ\}/.test(state.pattern)) { state.pattern = '{ข้อความ}'; patIn.value = state.pattern; }
            await applyPattern();
            nameIn.value = items[i].name;
          } }, 'ใช้บรรทัดนี้กับทุกไฟล์') : null)))
          : h('div.pr-stack', h('div.muted.small', 'หน้านี้ไม่มีชั้นข้อความ (อาจเป็นภาพสแกน)'),
            !useOcr ? btn('อ่านข้อความด้วย OCR (ไทย/อังกฤษ)', async () => { useOcr = true; draw(); }, { kind: 'sm', ic: 'scan' }) : h('div.muted.small', 'OCR ไม่พบข้อความ')));
    }
    const close = () => { token++; dlg.close(); dlg.remove(); };
    const go = (d) => { i = (i + d + items.length) % items.length; pi = 0; draw(); };
    const dlg = h('dialog.dialog.pr-dialog.pdf-preview',
      h('div.row.wrap', btn('', () => go(-1), { ic: 'left', kind: 'icon-only sm', title: 'ไฟล์ก่อนหน้า (←)' }), pos, btn('', () => go(1), { ic: 'right', kind: 'icon-only sm', title: 'ไฟล์ถัดไป (→)' }),
        h('span.spacer'), btn('', close, { ic: 'x', kind: 'icon-only sm', title: 'ปิด' })),
      h('div.row.pdf-name', nameIn, h('span.muted', '.pdf')),
      pageNav, view, linesBox,
      h('div.row.wrap', h('label.check', selBox, h('span', 'เลือกไฟล์นี้')), h('span.spacer'),
        btn('บันทึกไฟล์นี้', () => save([items[i]]), { kind: 'primary', ic: 'download' }), btn('ปิด', close)));
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    dlg.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (e.key === 'ArrowRight') { e.preventDefault(); go(1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    });
    document.body.append(dlg);
    dlg.showModal();
    draw();
  }

  // ---------- บันทึก ----------
  async function bytesOf(it) {
    const { PDFDocument } = await pdfLib();
    const o = await PDFDocument.create();
    await copyPages(o, libDoc, it.pages.map((p) => p - 1), (state.rotate + it.rotate) % 360);
    o.setTitle(stripPdf(it.name));
    return new Blob([await o.save()], { type: 'application/pdf' });
  }
  async function save(list) {
    if (!list.length) return toast('ยังไม่ได้เลือกไฟล์', 'warn');
    const fname = (it) => safeName(stripPdf(it.name), `${base} หน้า ${rangeLabel(it.ranges)}`) + '.pdf';
    try {
      if (list.length === 1) {
        const blob = await bytesOf(list[0]);
        download(blob, fname(list[0]));
        list[0].saved = true;
        setKids(result, h('div.note.ok', `บันทึก “${fname(list[0])}” (${list[0].pages.length} หน้า · ${formatBytes(blob.size)}) แล้ว`));
      } else {
        const sink = await openSink(out.mode, { zipName: `${base}-แยกหน้า.zip`, dirId: 'mhub-pdf-out' });
        for (let k = 0; k < list.length; k++) {
          prog.set(k, list.length, `บันทึก ${k + 1} / ${list.length}`);
          await sink.write(fname(list[k]), await bytesOf(list[k]));
          list[k].saved = true;
          if (k % 10 === 9) await nextFrame();
        }
        prog.hide();
        const res = await sink.close();
        setKids(result, h('div.note.ok', `บันทึก ${res.count} ไฟล์ → ${res.where}`));
      }
    } catch (e) { prog.hide(); if (e.name !== 'AbortError') toast(e.message, 'error'); return; }
    drawList();
  }

  return [card(null, drop, info,
    h('div.grid3',
      field('วิธีแยก', select([['each', 'แยกทุกหน้า (หน้าละไฟล์)'], ['ranges', 'แยกตามช่วงหน้า'], ['pick', 'ดึงเฉพาะหน้าที่ต้องการ (ไฟล์เดียว)']], state.mode, (v) => { state.mode = v; drawSpec(); })),
      specWrap, field('หมุนทุกหน้า', select([[0, 'ไม่หมุน'], [90, 'หมุนขวา 90°'], [180, 'กลับหัว 180°'], [270, 'หมุนซ้าย 90°']], state.rotate, (v) => { state.rotate = +v; if (items.length) drawList(); }))),
    h('div.row', btn('แยกไฟล์', build, { kind: 'primary big', ic: 'scissors' }), h('span.muted.small', 'ยังไม่บันทึก — ตรวจ ตั้งชื่อ และเลือกไฟล์ได้ก่อน'))),
  card(null, listBox, out.el, prog.el, result)];
}

// ---------- รูปเป็น PDF ----------
function imagesTab() {
  const items = [];
  const state = { page: 'a4auto', margin: 10, name: 'รวมรูป' };
  const info = h('div.muted', 'ยังไม่ได้เลือกรูป');
  const prog = progressBar();
  const result = h('div');
  const add = (entries) => {
    for (const x of entries.filter((e) => IMAGE_RE.test(e.file.name)).sort((a, b) => naturalCompare(a.path, b.path))) items.push(x.file);
    info.textContent = `เลือกแล้ว ${items.length} รูป (เรียงตามชื่อไฟล์)`;
  };
  const drop = h('div.drop', h('p', 'ลากรูปมาวาง หรือ'), h('div.row', { style: { justifyContent: 'center' } },
    btn('เลือกรูป', async () => add(await pickFiles({ accept: 'image/*,.heic,.heif' })), { kind: 'primary', ic: 'image' }),
    btn('ล้าง', () => { items.length = 0; info.textContent = 'ยังไม่ได้เลือกรูป'; }, { kind: 'ghost' })));
  dropZone(drop, add);
  async function run() {
    if (!items.length) return toast('เลือกรูปก่อน', 'warn');
    const { PDFDocument } = await pdfLib();
    const doc = await PDFDocument.create();
    const mm = (v) => (v * 72) / 25.4;
    for (let i = 0; i < items.length; i++) {
      prog.set(i, items.length);
      try {
        const bmp = await decodeImage(items[i]);
        const t = targetSize(bmp.width, bmp.height, { mode: 'long', size: 2480, noUpscale: true });
        const c = drawResized(bmp, bmp.width, bmp.height, t, null, '#ffffff');
        bmp.close();
        const jpg = await doc.embedJpg(await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9)).then((b) => b.arrayBuffer()));
        const land = c.width > c.height;
        let pw, ph;
        if (state.page === 'fit') { pw = (c.width * 72) / 200; ph = (c.height * 72) / 200; }
        else { const portrait = state.page === 'a4p' || (state.page === 'a4auto' && !land); pw = mm(portrait ? 210 : 297); ph = mm(portrait ? 297 : 210); }
        const m = state.page === 'fit' ? 0 : mm(+state.margin || 0);
        const s = Math.min((pw - 2 * m) / c.width, (ph - 2 * m) / c.height);
        const w = c.width * s, hh = c.height * s;
        doc.addPage([pw, ph]).drawImage(jpg, { x: (pw - w) / 2, y: (ph - hh) / 2, width: w, height: hh });
        c.width = 0;
      } catch (e) { toast(`${items[i].name}: ${e.message}`, 'error'); }
      await nextFrame();
    }
    prog.hide();
    const blob = new Blob([await doc.save()], { type: 'application/pdf' });
    download(blob, safeName(state.name, 'รวมรูป') + '.pdf');
    result.replaceChildren(h('div.note.ok', `สร้าง PDF ${doc.getPageCount()} หน้า (${formatBytes(blob.size)})`));
  }
  return [card(null, drop, info,
    h('div.grid3',
      field('ขนาดหน้า', select([['a4auto', 'A4 (แนวตั้ง/นอนตามรูป)'], ['a4p', 'A4 แนวตั้ง'], ['a4l', 'A4 แนวนอน'], ['fit', 'เท่าขนาดรูป']], state.page, (v) => (state.page = v))),
      field('ขอบกระดาษ (มม.)', h('input', { type: 'number', value: state.margin, min: 0, max: 50, oninput: (e) => (state.margin = e.target.value) })),
      field('ชื่อไฟล์', text(state.name, (v) => (state.name = v)))),
    h('div.row', btn('สร้าง PDF', run, { kind: 'primary big', ic: 'play' })), prog.el, result)];
}

// ---------- PDF เป็นรูป ----------
function toImagesTab() {
  let src = null;
  const state = { format: 'jpg', width: 2000 };
  const info = h('div.muted', 'ยังไม่ได้เลือกไฟล์');
  const out = outputChooser('pdf-images');
  const prog = progressBar();
  const result = h('div');
  const load = (entries) => { const f = entries.find((x) => /\.pdf$/i.test(x.file.name)); if (f) { src = f.file; info.textContent = src.name; } };
  const drop = h('div.drop', h('p', 'ลากไฟล์ PDF มาวาง หรือ'), btn('เลือกไฟล์ PDF', async () => load(await pickFiles({ accept: '.pdf,application/pdf', multiple: false })), { kind: 'primary', ic: 'file' }));
  dropZone(drop, load);
  async function run() {
    if (!src) return toast('เลือกไฟล์ PDF ก่อน', 'warn');
    let sink;
    try { sink = await openSink(out.mode, { zipName: `${safeName(splitExt(src.name)[0])}-รูป.zip`, dirId: 'mhub-pdf-out' }); }
    catch (e) { if (e.name !== 'AbortError') toast(e.message, 'error'); return; }
    const doc = await openPdf(src);
    const base = safeName(splitExt(src.name)[0]);
    for (let p = 1; p <= doc.numPages; p++) {
      prog.set(p - 1, doc.numPages);
      const c = await renderPdfPage(doc, p, +state.width);
      const blob = await new Promise((r) => c.toBlob(r, state.format === 'png' ? 'image/png' : 'image/jpeg', 0.9));
      await sink.write(`${base}-หน้า-${String(p).padStart(2, '0')}.${state.format}`, blob);
      c.width = 0;
    }
    prog.hide();
    const res = await sink.close();
    result.replaceChildren(h('div.note.ok', `ได้รูป ${res.count} ไฟล์ → ${res.where}`));
  }
  return [card(null, drop, info,
    h('div.grid3',
      field('รูปแบบ', select([['jpg', 'JPG'], ['png', 'PNG']], state.format, (v) => (state.format = v))),
      field('ความกว้าง (px)', select([[1240, '1240 (ดูบนจอ)'], [2000, '2000 (แนะนำ)'], [3508, '3508 (พิมพ์ A4 300 dpi)']], state.width, (v) => (state.width = +v)))),
    out.el, h('div.row', btn('แปลงเป็นรูป', run, { kind: 'primary big', ic: 'image' })), prog.el, result)];
}

export function mount(root) {
  const t = tabs([
    { id: 'merge', label: 'รวมไฟล์', icon: 'merge', render: mergeTab },
    { id: 'split', label: 'แยก / ดึงหน้า / หมุน', icon: 'scissors', render: splitTab },
    { id: 'images', label: 'รูปเป็น PDF', icon: 'image', render: imagesTab },
    { id: 'toimg', label: 'PDF เป็นรูป', icon: 'files', render: toImagesTab },
  ]);
  root.append(h('p.intro', 'จัดการไฟล์ PDF ในเครื่องโดยไม่ต้องอัปโหลดไปเว็บอื่น — เหมาะกับเอกสารภายในที่ไม่ควรส่งออกนอกหน่วยงาน'), t.el);
}
