// ขั้นที่ 2: เอกสารของแต่ละคน — A โฟลเดอร์ไฟล์รายคน · B PDF ใหญ่ไฟล์เดียว · C สร้างจากเทมเพลต (Word / เกียรติบัตร)
// ไฟล์ต้นฉบับถูกอ่านอย่างเดียว: ระบบคัดลอก/แยก/สร้างไฟล์ไว้ในพื้นที่ของงานนี้ในเบราว์เซอร์ (ลบเมื่อปิดงาน)
import { h, setKids, btn, toast, field, seg, checkbox, num, text, progressBar, pickFiles, dropZone, formatBytes, safeName, confirmBox } from '../core/ui.js';
import { icon } from '../core/icons.js';
import { fsSupported, pickDirectory } from '../core/workspace.js';
import { putFile, getFile, removeFile, removeJobFiles } from './files.js';
import { filesFromDirectory, filesFromPicked, fileOf, hashBlob, readBigPdf, fillDocx, docxPlaceholders } from './sources.js';
import { varsFor } from './vars.js';

export const DOC_TYPES = [
  ['A', 'A · โฟลเดอร์ไฟล์รายคน'],
  ['B', 'B · PDF ไฟล์เดียว รวมทุกคน'],
  ['C', 'C · สร้างจากเทมเพลต'],
  ['none', 'ไม่แนบเอกสาร'],
];

// ตัวแปรแบบ {{ชื่อ}} สำหรับเทมเพลต Word / เกียรติบัตร
const docVars = (r, job, i) => ({ ...varsFor(r, job), ลำดับ: String(i + 1) });
export const eligible = (job) => job.recipients.filter((r) => !r.excluded);

/** ล้างเอกสารเดิมของงาน (ไฟล์ในพื้นที่งาน + ผลจับคู่) */
export async function clearDocs(job) {
  await removeJobFiles(job.id);
  job.docs = [];
  job.matchedAt = '';
  for (const r of job.recipients) Object.assign(r, { docKey: '', fileName: '', attachName: '', fileHash: '', matchLevel: '', matchScore: 0, matchMethod: '', candidates: [], conflict: false, confirmed: false, fileRemoved: false, driveLink: '' });
}

// ไฟล์ตัวอย่าง (ข้อมูลสมมติ) สำหรับลองใช้งาน — ชื่อไฟล์ตั้งให้มีกรณียาก ๆ
export const SAMPLE_FILES = [
  'เกียรติบัตร_นางสาวสมหญิง รักไทย.pdf', '02-นายสมชาย ใจดี.pdf', 'ผศ.ดร. วิภาวรรณ  ศรีสุข.pdf', 'กิตติพงษ์ วงศ์ใหญ่.pdf',
  'ประภาพร มั่นคง.pdf', 'Somsak_Jaiyen.pdf', 'สุดารัตน์ แสงทอง (1).pdf', 'ไฟล์อื่นที่ไม่ใช่ของใคร.pdf',
];
async function samplePdf(title) {
  const { pdfLib } = await import('../core/pdf.js');
  const { PDFDocument, StandardFonts, rgb } = await pdfLib();
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 420]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText('SAMPLE DOCUMENT (fake data for testing)', { x: 60, y: 300, size: 18, font, color: rgb(0.18, 0.31, 0.84) });
  page.drawText('File #' + title, { x: 60, y: 260, size: 14, font });
  doc.setTitle('Sample');
  return new Blob([await doc.save()], { type: 'application/pdf' });
}

export function docsStep(ctx) {
  const { job, save } = ctx;
  job.docs ||= [];
  const el = h('div.pr-stack');
  const prog = progressBar();
  const summary = h('div');
  const body = h('div.pr-stack');
  const typeSeg = seg(DOC_TYPES, job.docType, async (v) => {
    if (v === job.docType) return;
    if (job.docs.length && !(await confirmBox('เปลี่ยนแบบเอกสารจะล้างเอกสารที่เตรียมไว้และผลการจับคู่ทั้งหมด ดำเนินการต่อ?', { ok: 'เปลี่ยนแบบ' }))) { typeSeg.setValue(job.docType); return; }
    await clearDocs(job);
    job.docType = v;
    await save(true);
    draw();
  });

  const drawSummary = () => {
    const n = job.docs.length;
    const bytes = job.docs.reduce((a, d) => a + (d.size || 0), 0);
    const ocr = job.docs.filter((d) => d.ocr).length;
    const dup = n - new Set(job.docs.map((d) => d.hash)).size;
    setKids(summary, n ? h('div.note.ok.row.wrap',
      icon('check'), h('span', `เตรียมเอกสารแล้ว ${n} ไฟล์ (${formatBytes(bytes)})${ocr ? ` · อ่านด้วย OCR ${ocr} ชุด` : ''}${dup ? ` · มีไฟล์เนื้อหาซ้ำกัน ${dup} ไฟล์` : ''}`),
      h('span.spacer'),
      btn('ล้างเอกสารที่เตรียมไว้', async () => {
        if (!(await confirmBox('ล้างเอกสารที่เตรียมไว้ในงานนี้? (ไฟล์ต้นฉบับในเครื่องไม่ถูกแตะต้อง)', { ok: 'ล้าง' }))) return;
        await clearDocs(job); await save(true); draw();
      }, { kind: 'sm ghost', ic: 'trash' }))
      : job.docType === 'none' ? h('div.note.info', 'งานนี้ส่งอีเมลอย่างเดียว ไม่แนบเอกสาร — ข้ามขั้นจับคู่ได้เลย') : h('div.muted', 'ยังไม่ได้เตรียมเอกสาร'));
  };

  // ---------- A ----------
  async function importFiles(list) {
    if (!list.length) return toast('ไม่พบไฟล์เอกสาร (PDF, Word, Excel, รูปภาพ ฯลฯ)', 'warn');
    if (job.docs.length && !(await confirmBox(`แทนที่เอกสารเดิม ${job.docs.length} ไฟล์ ด้วยชุดใหม่ ${list.length} ไฟล์?`, { ok: 'แทนที่' }))) return;
    await clearDocs(job);
    const docs = [];
    for (let i = 0; i < list.length; i++) {
      prog.set(i, list.length, `คัดลอกเข้าพื้นที่งาน ${i + 1} / ${list.length}`);
      const f = await fileOf(list[i]);
      const stored = await putFile(job.id, safeName(f.name, `file-${i + 1}`), f);
      docs.push({ key: 'd' + i, name: stored, orig: f.name, path: list[i].path || f.name, size: f.size, type: f.type, hash: await hashBlob(f) });
    }
    prog.hide();
    job.docs = docs;
    job.docSource = `${list.length} ไฟล์`;
    await save(true);
    toast(`นำเข้า ${docs.length} ไฟล์แล้ว — ไฟล์ต้นฉบับไม่ถูกแก้ไข`, 'ok');
    draw();
  }
  function bodyA() {
    let recursive = true;
    const drop = h('div.drop', icon('folder'), h('div', 'ลากโฟลเดอร์หรือไฟล์มาวางที่นี่'), h('div.muted.small', 'ชื่อไฟล์ควรมีชื่อหรือรหัสของแต่ละคน เช่น “สมหญิง รักไทย.pdf”, “6401234567.pdf”'));
    dropZone(drop, (files) => importFiles(filesFromPicked(files)));
    return h('div.pr-stack',
      h('div.row.wrap',
        fsSupported ? btn('เลือกโฟลเดอร์', async () => {
          try { const dir = await pickDirectory('larts-mail-docs', 'read'); await importFiles(await filesFromDirectory(dir, { recursive })); }
          catch (e) { if (e.name !== 'AbortError') toast(e.message, 'error'); }
        }, { kind: 'primary', ic: 'folder' }) : null,
        btn(fsSupported ? 'เลือกไฟล์' : 'เลือกโฟลเดอร์ / ไฟล์', async () => importFiles(filesFromPicked(await pickFiles({ multiple: true, directory: !fsSupported }))), { ic: 'files' }),
        btn('ลองด้วยไฟล์ตัวอย่าง', async () => {
          const list = [];
          for (const [i, name] of SAMPLE_FILES.entries()) list.push({ file: new File([await samplePdf(i + 1)], name, { type: 'application/pdf' }), path: name });
          await importFiles(list);
        }, { kind: 'ghost' }),
        checkbox('รวมโฟลเดอร์ย่อย', recursive, (v) => (recursive = v))),
      drop,
      h('div.hint', 'รับไฟล์ PDF, Word, Excel, PowerPoint, รูปภาพ, ZIP, TXT — ไฟล์ต้นฉบับไม่ถูกแก้ไข ย้าย หรือลบ'));
  }

  // ---------- B ----------
  function bodyB() {
    let ocr = true;
    const pagesBox = num(job.pagesPer || 1, (v) => { job.pagesPer = Math.max(1, +v || 1); save(); }, { min: 1, max: 50, width: '90px' });
    return h('div.pr-stack',
      h('div.row.wrap',
        field('จำนวนหน้าต่อ 1 คน', pagesBox),
        h('div.field', h('span.field-label', ' '), checkbox('หน้าที่ไม่มีข้อความ (ภาพสแกน) อ่านด้วย OCR ไทย/อังกฤษ', ocr, (v) => (ocr = v)))),
      h('div.row.wrap',
        btn('เลือกไฟล์ PDF และแยกหน้า', async () => {
          const [f] = await pickFiles({ accept: 'application/pdf,.pdf', multiple: false });
          if (!f) return;
          if (job.docs.length && !(await confirmBox(`แทนที่เอกสารเดิม ${job.docs.length} ชุด?`, { ok: 'แทนที่' }))) return;
          await clearDocs(job);
          try {
            const res = await readBigPdf(f.file, { pagesPer: job.pagesPer || 1, ocr, onProgress: (t, p) => prog.set(Math.round(p * 100), 100, t) });
            const docs = [];
            for (const [i, c] of res.chunks.entries()) {
              prog.set(i, res.chunks.length, `แยกไฟล์ ${i + 1} / ${res.chunks.length}`);
              const blob = new Blob([await res.bytesOf(c)], { type: 'application/pdf' });
              const stored = await putFile(job.id, `${safeName(f.file.name.replace(/\.pdf$/i, ''))} - ${c.name}.pdf`, blob);
              docs.push({ key: c.key, name: stored, orig: c.name, pages: c.pages, text: c.text, ocr: c.ocr, size: blob.size, type: 'application/pdf', hash: await hashBlob(blob) });
            }
            job.docs = docs;
            job.docSource = `${f.file.name} (${res.total} หน้า)`;
            await save(true);
            if (res.total % (job.pagesPer || 1)) toast(`จำนวนหน้า (${res.total}) หารด้วย ${job.pagesPer} ไม่ลงตัว — ชุดสุดท้ายมีหน้าน้อยกว่า ตรวจในขั้นจับคู่`, 'warn', 7000);
            else toast(`แยกได้ ${docs.length} ชุด`, 'ok');
          } catch (e) { console.error(e); toast('อ่าน PDF ไม่สำเร็จ: ' + e.message, 'error', 6000); }
          prog.hide();
          draw();
        }, { kind: 'primary', ic: 'file' })),
      h('div.hint', 'ระบบอ่านชื่อ/รหัสจากข้อความในแต่ละชุดหน้า (ไม่อัปโหลดไปที่ใด) แล้วจับคู่กับรายชื่อในขั้นถัดไป · ไฟล์ PDF ต้นฉบับไม่ถูกแก้ไข'));
  }

  // ---------- C ----------
  function bodyC() {
    const sub = h('div.pr-stack');
    const drawSub = () => setKids(sub, job.cMode === 'designer' ? designerBody() : wordBody());
    drawSub();
    return h('div.pr-stack',
      seg([['word', 'เทมเพลต Word {{ชื่อ}}'], ['designer', 'ออกแบบเกียรติบัตร/จดหมาย PDF ใน M Hub']], job.cMode || 'word', async (v) => { job.cMode = v; await save(); drawSub(); }),
      sub);
  }
  function wordBody() {
    const info = h('div');
    const out = job.cOut || 'docx';
    let tplName = job.cTemplate || '';
    const drawInfo = async () => {
      if (!tplName) return setKids(info, h('div.muted', 'ยังไม่ได้เลือกเทมเพลต'));
      const f = await getFile(job.id, tplName);
      if (!f) return setKids(info, h('div.muted', 'ยังไม่ได้เลือกเทมเพลต'));
      const keys = await docxPlaceholders(await f.arrayBuffer());
      const known = new Set(Object.keys(docVars(job.recipients[0] || {}, job, 0)));
      const unknown = keys.filter((k) => !known.has(k));
      setKids(info, h('div.note' + (unknown.length ? '.warn' : '.ok'),
        `เทมเพลต: ${job.cTemplateOrig || tplName} · ช่องที่พบ: ${keys.map((k) => '{{' + k + '}}').join(' ') || '— ไม่พบ {{…}} —'}`,
        unknown.length ? h('div', `ไม่มีข้อมูลสำหรับ: ${unknown.join(', ')} (จะเว้นว่าง)`) : null));
    };
    drawInfo();
    const nameTpl = text(job.cFileName || '{{ชื่อ}} {{นามสกุล}}', (v) => { job.cFileName = v; save(); }, { style: { maxWidth: '320px' } });
    return h('div.pr-stack',
      h('div.row.wrap',
        btn('เลือกไฟล์เทมเพลต .docx', async () => {
          const [f] = await pickFiles({ accept: '.docx', multiple: false });
          if (!f) return;
          if (tplName) await removeFile(job.id, tplName);
          tplName = await putFile(job.id, '__template.docx', f.file);
          job.cTemplate = tplName; job.cTemplateOrig = f.file.name;
          await save(); drawInfo();
        }, { kind: 'primary', ic: 'word' })),
      info,
      field('ตั้งชื่อไฟล์รายคน', nameTpl, 'ใช้ {{ชื่อคอลัมน์}} ได้ เช่น “หนังสือรับรอง - {{ชื่อ}} {{นามสกุล}}”'),
      field('ส่งเป็น', seg([['docx', 'ไฟล์ Word (.docx) ตามเทมเพลต'], ['drive-pdf', 'PDF (แปลงผ่าน Google Drive ของฉัน)']], out, (v) => { job.cOut = v; save(); })),
      h('div.hint', 'แปลงเป็น PDF ผ่าน Google Drive: ระบบอัปโหลดไฟล์ Word ทีละไฟล์ขึ้น Drive ของคุณเอง ให้ Google Docs แปลงเป็น PDF แล้วลบไฟล์ชั่วคราวทิ้งทันที (ต้องเชื่อมบัญชี Google และอนุญาตสิทธิ์ Drive) · เค้าโครงอาจต่างจาก Word เล็กน้อย ถ้าต้องการ PDF ที่ตรงเป๊ะ ให้ใช้ “ออกแบบเกียรติบัตร PDF ใน M Hub” หรือบันทึกเป็น PDF จาก Word เองแล้วใช้แบบ A'),
      h('div.row.wrap', btn('สร้างเอกสารรายคน', async () => {
        if (!tplName) return toast('เลือกเทมเพลตก่อน', 'warn');
        const rows = eligible(job);
        if (!rows.length) return toast('ยังไม่มีรายชื่อในขั้นที่ 1', 'warn');
        const toPdf = (job.cOut || 'docx') === 'drive-pdf';
        const g = ctx.app.google;
        if (toPdf && !(g.connected() && g.has('drive'))) {
          try { await g.connect(['send', 'drive']); } catch (e) { return toast(e.message, 'error', 7000); }
        }
        const tpl = await (await getFile(job.id, tplName)).arrayBuffer();
        // เก็บเทมเพลตไว้ ลบเฉพาะเอกสารรายคนเดิม
        for (const d of job.docs) await removeFile(job.id, d.name);
        job.docs = [];
        const used = new Map();
        try {
          for (const [i, r] of rows.entries()) {
            prog.set(i, rows.length, `${i + 1} / ${rows.length} · ${r.first} ${r.last}`);
            const v = docVars(r, job, i);
            let blob = await fillDocx(tpl, v);
            let ext = '.docx';
            if (toPdf) { blob = await g.docxToPdf(new File([blob], 'doc.docx', { type: blob.type })); ext = '.pdf'; }
            let base = safeName((job.cFileName || '{{ชื่อ}} {{นามสกุล}}').replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_, k) => v[k] ?? ''), `เอกสาร-${i + 1}`);
            const n = (used.get(base) || 0) + 1; used.set(base, n); if (n > 1) base += `-${n}`;
            const stored = await putFile(job.id, base + ext, blob);
            job.docs.push({ key: 'g' + i, name: stored, orig: base + ext, forRow: r.rowId, size: blob.size, type: blob.type, hash: await hashBlob(blob) });
          }
          job.docSource = `เทมเพลต ${job.cTemplateOrig || ''}`;
          toast(`สร้างเอกสาร ${job.docs.length} ไฟล์แล้ว`, 'ok');
        } catch (e) { console.error(e); toast('สร้างไม่สำเร็จ: ' + e.message, 'error', 7000); }
        prog.hide();
        await save(true);
        draw();
      }, { kind: 'primary big', ic: 'play' })));
  }
  function designerBody() {
    const holder = h('div', h('div.muted', 'กำลังโหลดเครื่องมือออกแบบ…'));
    const rowFns = new Set();
    import('../tools/docs-designer.js').then(({ designerTab }) => {
      let map = new Map();
      const shared = {
        rows: () => eligible(job),
        vars: (r, i) => docVars(r, job, i),
        onRows: (fn) => rowFns.add(fn),
        defaultFileName: () => '{{ชื่อ}} {{นามสกุล}}',
        jobSink: async () => {
          for (const d of job.docs) await removeFile(job.id, d.name);
          job.docs = []; map = new Map();
          return {
            async write(name, blob) { const stored = await putFile(job.id, name, blob); map.set(name, { stored, blob }); return stored; },
            async close() { return { count: map.size, where: 'พื้นที่ของงานนี้ (ใช้แนบอีเมล)' }; },
          };
        },
        setGenerated: async (files) => {
          const rows = eligible(job);
          for (const [i, f] of files.entries()) {
            if (!f || !rows[i]) continue;
            const m = map.get(f.name);
            if (!m) continue;
            job.docs.push({ key: 'g' + i, name: m.stored, orig: f.name, forRow: rows[i].rowId, size: m.blob.size, type: m.blob.type, hash: await hashBlob(m.blob) });
          }
          job.docSource = 'ออกแบบใน M Hub';
          await save(true);
          drawSummary();
        },
      };
      setKids(holder, designerTab(shared));
    });
    ctx.onRecipients = () => { for (const fn of rowFns) fn(); };
    return h('div.pr-stack', h('div.note.info', 'ออกแบบด้านล่าง แล้วกด “สร้างไฟล์” — ระบบสร้าง PDF ของทุกคนในรายชื่อ และเก็บไว้ในงานนี้เพื่อแนบอีเมล (ไม่ดาวน์โหลด) · ตัวแปร: {{คำนำหน้า}} {{ชื่อ}} {{นามสกุล}} {{ชื่อเต็ม}} {{ชื่องาน}} {{วันนี้}} และทุกคอลัมน์'), holder);
  }

  function draw() {
    drawSummary();
    typeSeg.setValue(job.docType);
    setKids(body, job.docType === 'A' ? bodyA() : job.docType === 'B' ? bodyB() : job.docType === 'C' ? bodyC() : null);
  }
  draw();
  el.append(typeSeg, body, prog.el, summary,
    h('div.hint', h('b', 'ความเป็นส่วนตัว: '), 'เอกสารถูกอ่านและเตรียมในเบราว์เซอร์นี้เท่านั้น ไม่อัปโหลดไปที่ใด ยกเว้นเป็นไฟล์แนบอีเมล หรือ Google Drive ของคุณเมื่อเลือกส่งเป็นลิงก์/แปลง PDF ผ่าน Drive · ไฟล์ชั่วคราวถูกลบทีละฉบับหลังส่งสำเร็จ และทั้งหมดเมื่อปิดงาน'));
  return el;
}
