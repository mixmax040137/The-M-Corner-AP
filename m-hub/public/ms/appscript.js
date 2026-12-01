// ทางสำรองเมื่อมหาวิทยาลัยไม่อนุญาตให้เชื่อมแอป: ส่งออกงานเป็น Google Sheet (Excel) + Apps Script + ไฟล์แนบ
// ผู้ใช้อัปโหลดไฟล์แนบขึ้น Google Drive ของตัวเอง แล้วรันสคริปต์ใน Google Sheet เพื่อส่งจาก Gmail ของตัวเอง
import { getFile } from './files.js';
import { renderEmail } from './vars.js';
import { loadXLSX } from '../core/data.js';

const HEADERS = ['ลำดับ', 'ชื่อ', 'อีเมล', 'CC', 'BCC', 'หัวเรื่อง', 'เนื้อหา (HTML)', 'ไฟล์แนบ', 'สถานะ', 'เวลาที่ส่ง', 'หมายเหตุ'];

export function appsScriptCode(job) {
  const esc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  return `/**
 * L'Arts Mail Sender — สคริปต์สำรองสำหรับส่งจาก Gmail ของคุณเอง (สร้างจาก M Hub)
 * งาน: ${String(job.name || '').replace(/\*\//g, '')}
 *
 * วิธีใช้ (ทำครั้งเดียว):
 * 1) อัปโหลดโฟลเดอร์ "ไฟล์แนบ" ขึ้น Google Drive แล้วคัดลอก ID ของโฟลเดอร์ (ส่วนท้ายของลิงก์ .../folders/<ID>) มาใส่ใน FOLDER_ID
 * 2) เปิดไฟล์ "รายการส่ง.xlsx" ด้วย Google Sheets (ไฟล์ → บันทึกเป็น Google ชีต)
 * 3) ส่วนขยาย → Apps Script → วางโค้ดนี้แทนของเดิม → บันทึก → รันฟังก์ชัน onOpen หนึ่งครั้งเพื่ออนุญาตสิทธิ์
 * 4) กลับมาที่ชีต เมนู "L'Arts Mail Sender" → "ส่งทดสอบถึงตัวเอง" ก่อน แล้วจึง "ส่งจริง"
 *    สคริปต์ส่งได้ครั้งละประมาณ 90 ฉบับ (Google จำกัดเวลาทำงาน 6 นาที) — กดส่งจริงซ้ำได้ ฉบับที่ส่งแล้วจะไม่ถูกส่งซ้ำ
 */
const CONFIG = {
  FOLDER_ID: 'ใส่ ID โฟลเดอร์ไฟล์แนบที่นี่',
  SHEET_NAME: 'รายการส่ง',
  SENDER_NAME: '${esc(job.fromName)}',
  REPLY_TO: '${esc(job.replyTo)}',
  DELAY_MS: ${Math.round(((job.throttle && job.throttle.min) || 3) * 1000)},
  MAX_PER_RUN: 90,
};

function onOpen() {
  SpreadsheetApp.getUi().createMenu("L'Arts Mail Sender")
    .addItem('ส่งทดสอบถึงตัวเอง (ฉบับแรก)', 'sendTest')
    .addItem('ส่งจริง (ต่อจากที่ค้าง)', 'sendAll')
    .addToUi();
}

function rows_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(CONFIG.SHEET_NAME);
  const values = sh.getDataRange().getValues();
  const head = values[0];
  const col = (name) => head.indexOf(name);
  return { sh, values, c: { email: col('อีเมล'), cc: col('CC'), bcc: col('BCC'), subject: col('หัวเรื่อง'), html: col('เนื้อหา (HTML)'), file: col('ไฟล์แนบ'), status: col('สถานะ'), time: col('เวลาที่ส่ง'), note: col('หมายเหตุ') } };
}

function fileBlob_(folder, name) {
  if (!name) return null;
  const it = folder.getFilesByName(name);
  return it.hasNext() ? it.next().getBlob() : undefined;
}

function sendOne_(folder, r, c, to, test) {
  const blob = fileBlob_(folder, r[c.file]);
  if (blob === undefined) throw new Error('ไม่พบไฟล์แนบ ' + r[c.file] + ' ในโฟลเดอร์');
  const html = (test ? '<p style="background:#fdf3e1;padding:8px">อีเมลทดสอบ — ฉบับจริงจะส่งถึง ' + r[c.email] + '</p>' : '') + r[c.html];
  const opts = { htmlBody: html, name: CONFIG.SENDER_NAME || undefined, replyTo: CONFIG.REPLY_TO || undefined };
  if (blob) opts.attachments = [blob];
  if (!test && r[c.cc]) opts.cc = r[c.cc];
  if (!test && r[c.bcc]) opts.bcc = r[c.bcc];
  GmailApp.sendEmail(to, (test ? '[ทดสอบ] ' : '') + r[c.subject], 'เปิดอีเมลนี้ในโปรแกรมที่แสดง HTML ได้', opts);
}

function sendTest() {
  const { values, c } = rows_();
  const folder = DriveApp.getFolderById(CONFIG.FOLDER_ID);
  sendOne_(folder, values[1], c, Session.getActiveUser().getEmail(), true);
  SpreadsheetApp.getUi().alert('ส่งอีเมลทดสอบถึง ' + Session.getActiveUser().getEmail() + ' แล้ว — ตรวจในกล่องจดหมายก่อนส่งจริง');
}

function sendAll() {
  const { sh, values, c } = rows_();
  const folder = DriveApp.getFolderById(CONFIG.FOLDER_ID);
  let sent = 0, failed = 0;
  for (let i = 1; i < values.length; i++) {
    const r = values[i];
    if (r[c.status] === 'ส่งแล้ว' || !r[c.email]) continue;
    if (MailApp.getRemainingDailyQuota() < 1) { SpreadsheetApp.getUi().alert('ครบจำนวนที่ส่งได้วันนี้แล้ว — พรุ่งนี้กดส่งจริงอีกครั้งเพื่อส่งต่อ'); break; }
    if (sent + failed >= CONFIG.MAX_PER_RUN) { SpreadsheetApp.getUi().alert('ส่งไป ' + sent + ' ฉบับแล้ว — กดส่งจริงอีกครั้งเพื่อส่งต่อ'); break; }
    try {
      sendOne_(folder, r, c, r[c.email], false);
      sh.getRange(i + 1, c.status + 1).setValue('ส่งแล้ว');
      sh.getRange(i + 1, c.time + 1).setValue(new Date());
      sh.getRange(i + 1, c.note + 1).setValue('');
      sent++;
    } catch (e) {
      sh.getRange(i + 1, c.status + 1).setValue('ล้มเหลว');
      sh.getRange(i + 1, c.note + 1).setValue(String(e.message || e));
      failed++;
    }
    SpreadsheetApp.flush();
    Utilities.sleep(CONFIG.DELAY_MS);
  }
}
`;
}

/** สร้าง ZIP: รายการส่ง.xlsx + Code.gs + อ่านก่อน.txt + ไฟล์แนบ/ */
export async function exportAppsScript(job) {
  const { zipSync, strToU8 } = await import('../vendor/fflate.mjs');
  const XLSX = await loadXLSX();
  const rows = [];
  const files = {};
  let n = 0;
  for (const r of job.recipients.filter((x) => x.status === 'ready' || x.status === 'failed')) {
    n++;
    let attach = '';
    if (r.fileName) {
      const f = await getFile(job.id, r.fileName);
      if (f) { attach = `${String(n).padStart(3, '0')} - ${r.fileName}`; files['ไฟล์แนบ/' + attach] = new Uint8Array(await f.arrayBuffer()); }
    }
    const e = renderEmail(job.template, { ...r, fileName: r.fileName || '' }, job);
    rows.push([n, [r.title, r.first, r.last].filter(Boolean).join(' '), r.email, [job.cc, r.cc].filter(Boolean).join(','), [job.bcc, r.bcc].filter(Boolean).join(','), e.subject, e.html, attach, '', '', '']);
  }
  const ws = XLSX.utils.aoa_to_sheet([HEADERS, ...rows]);
  ws['!cols'] = [{ wch: 6 }, { wch: 26 }, { wch: 30 }, { wch: 18 }, { wch: 18 }, { wch: 40 }, { wch: 60 }, { wch: 40 }, { wch: 10 }, { wch: 18 }, { wch: 30 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'รายการส่ง');
  const readme = `ทางสำรอง: ส่งจาก Gmail ของคุณผ่าน Google Apps Script\r\n\r\n1) อัปโหลดโฟลเดอร์ "ไฟล์แนบ" ขึ้น Google Drive ของคุณ\r\n2) เปิด "รายการส่ง.xlsx" ใน Google Sheets (ไฟล์ → บันทึกเป็น Google ชีต)\r\n3) ส่วนขยาย → Apps Script → วางโค้ดจาก Code.gs → ใส่ ID โฟลเดอร์ใน FOLDER_ID → บันทึก\r\n4) รันฟังก์ชัน onOpen หนึ่งครั้งและกดอนุญาตสิทธิ์ แล้วใช้เมนู "L'Arts Mail Sender" ในชีต\r\n5) ส่งทดสอบถึงตัวเองก่อนทุกครั้ง แล้วจึงกดส่งจริง (กดซ้ำได้ ฉบับที่ส่งแล้วไม่ถูกส่งซ้ำ)\r\n\r\nไฟล์นี้มีข้อมูลส่วนบุคคล เก็บในที่ปลอดภัยและลบเมื่อส่งเสร็จ\r\n`;
  const zip = zipSync({
    'รายการส่ง.xlsx': new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })),
    'Code.gs': strToU8(appsScriptCode(job)),
    'อ่านก่อน.txt': strToU8(readme),
    ...files,
  });
  return { blob: new Blob([zip], { type: 'application/zip' }), count: rows.length };
}
