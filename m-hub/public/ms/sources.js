// แหล่งเอกสาร 3 แบบ — อ่านในเครื่อง ไม่แก้ไฟล์ต้นฉบับ
// A: โฟลเดอร์ไฟล์รายคน · B: PDF ใหญ่ไฟล์เดียว (แยกหน้า อ่านชื่อ, OCR เฉพาะหน้าที่ไม่มีข้อความ) · C: เติมเทมเพลต Word รายคน
import { walkDirectory } from '../core/workspace.js';
import { openPdf, pdfLib } from '../core/pdf.js';
import { repairThaiMarks } from '../core/thai.js';

export const DOC_RE = /\.(pdf|docx?|xlsx?|pptx?|jpe?g|png|webp|heic|zip|txt|odt)$/i;

// ---------- A ----------
export async function filesFromDirectory(dir, { recursive = true } = {}) {
  const list = await walkDirectory(dir, { recursive, accept: (name) => DOC_RE.test(name) && !name.startsWith('~$') && !name.startsWith('.') });
  return list.map(({ file, handle, path }, i) => ({ key: 'f' + i, name: file.name, path, handle, file, size: file.size }));
}
export function filesFromPicked(picked) {
  return picked.filter((x) => DOC_RE.test(x.file.name)).map((x, i) => ({ key: 'f' + i, name: x.file.name, path: x.path || x.file.name, file: x.file, size: x.file.size }));
}
export async function fileOf(entry) { return entry.file || (entry.file = await entry.handle.getFile()); }

// SHA-256 ของไฟล์ (ใช้กันส่งเอกสารเดียวกันถึงคนเดิมซ้ำ)
export async function hashBlob(blob) {
  const buf = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

// ---------- B ----------
async function pageText(doc, p) {
  const page = await doc.getPage(p);
  const tc = await page.getTextContent();
  let out = '', lastY = null;
  for (const it of tc.items) {
    if (!('str' in it)) continue;
    const y = it.transform[5];
    if (lastY !== null && Math.abs(y - lastY) > 4) out += '\n';
    out += it.str;
    lastY = y;
    if (it.hasEOL) { out += '\n'; lastY = null; }
  }
  return repairThaiMarks(out.replace(/ํา/g, 'ำ')).trim();
}

/**
 * แยก PDF ใหญ่ทีละ N หน้า และอ่านข้อความของแต่ละชุด (ข้อความในไฟล์ก่อน OCR เฉพาะหน้าที่ไม่มีข้อความ)
 * คืน [{ key, name, pages: [from, to], text, ocr: bool }] + ฟังก์ชัน bytesOf(chunk) สำหรับสร้างไฟล์แยก
 */
export async function readBigPdf(file, { pagesPer = 1, onProgress, ocr = true } = {}) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const doc = await openPdf(bytes);
  const n = doc.numPages;
  const chunks = [];
  for (let s = 1, i = 0; s <= n; s += pagesPer, i++) {
    const e = Math.min(n, s + pagesPer - 1);
    onProgress && onProgress(`อ่านหน้า ${s}${e > s ? '–' + e : ''} / ${n}`, (s - 1) / n);
    let text = '';
    for (let p = s; p <= e; p++) text += (await pageText(doc, p)) + '\n';
    let usedOcr = false;
    if (ocr && text.replace(/\s/g, '').length < 12) {
      const { recognizeLines } = await import('../core/ocr.js');
      const { renderPdfPage } = await import('../core/pdf.js');
      const canvas = await renderPdfPage(doc, s, 1800);
      onProgress && onProgress(`หน้า ${s} ไม่มีข้อความ — อ่านด้วย OCR ภาษาไทย/อังกฤษ`, (s - 1) / n);
      const lines = await recognizeLines(canvas, { langs: 'tha+eng' });
      text = lines.map((l) => l.text).join('\n');
      canvas.width = 0;
      usedOcr = true;
    }
    chunks.push({ key: 'p' + i, name: `หน้า ${s}${e > s ? '-' + e : ''}`, pages: [s, e], text, ocr: usedOcr });
  }
  doc.destroy();
  const { PDFDocument } = await pdfLib();
  const src = await PDFDocument.load(bytes, { updateMetadata: false });
  const bytesOf = async (chunk) => {
    const out = await PDFDocument.create();
    const idx = [];
    for (let p = chunk.pages[0]; p <= chunk.pages[1]; p++) idx.push(p - 1);
    for (const pg of await out.copyPages(src, idx)) out.addPage(pg);
    return out.save();
  };
  return { chunks, total: n, bytesOf };
}

// ---------- C: เทมเพลต Word ----------
export async function fillDocx(templateBuf, vars) {
  const { Docxtemplater, PizZip } = await import('../vendor/docx.mjs');
  const zip = new PizZip(templateBuf);
  const doc = new Docxtemplater(zip, { paragraphLoop: true, linebreaks: true, delimiters: { start: '{{', end: '}}' }, nullGetter: () => '' });
  doc.render(vars);
  return doc.getZip().generate({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}
export async function docxPlaceholders(templateBuf) {
  const { PizZip } = await import('../vendor/docx.mjs');
  const zip = new PizZip(templateBuf);
  const xml = Object.keys(zip.files).filter((f) => /^word\/(document|header\d*|footer\d*)\.xml$/.test(f)).map((f) => zip.file(f).asText()).join('').replace(/<[^>]+>/g, '');
  return [...new Set([...xml.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)].map((m) => m[1]))];
}
