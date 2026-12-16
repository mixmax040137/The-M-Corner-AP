/**
 * Backup.gs — สำรองและกู้คืนข้อมูลทั้งระบบ
 * ใช้ย้ายข้อมูลระหว่างเวอร์ชันเว็บกับ Google Sheet ได้สองทาง
 */

/**
 * ชีตที่ห้ามอยู่ในไฟล์สำรองเด็ดขาด
 *
 * Sessions เก็บ "รหัสอ้างอิงที่ใช้งานได้จริง" ของทุกคนที่ล็อกอินค้างไว้
 * ใครได้ไฟล์นี้ไปก็สวมสิทธิ์คนนั้นได้ทันที และเป็นข้อมูลชั่วคราวที่ไม่ต้องกู้คืนอยู่แล้ว
 * (รหัสผ่านในชีต Users เก็บแบบเข้ารหัส จึงสำรองได้ แต่ไฟล์สำรองเปิดให้เฉพาะผู้ดูแล)
 */
var EXPORT_SKIP_SHEETS = [SHEETS.SESSIONS];

function exportable_(name) {
  return EXPORT_SKIP_SHEETS.indexOf(name) < 0;
}

/**
 * แถวลับในชีต Settings (กุญแจกู้ระบบ กุญแจแชร์ รหัสประตู) ห้ามออกไปกับไฟล์สำรอง
 * ไฟล์สำรองถูกเก็บใน Drive และดาวน์โหลดไปเก็บที่อื่นได้ ถ้าหลุดไป
 * คนที่ได้ไฟล์จะเข้าระบบเป็นผู้ดูแลได้ทันทีด้วยกุญแจกู้ระบบ
 * และขาเข้าก็ไม่ยอมให้ไฟล์สำรองเขียนทับค่าพวกนี้ (กันไฟล์ที่ถูกแก้มาฝังกุญแจที่คนอื่นรู้)
 */
function isSecretRow_(sheetName, row) {
  return sheetName === SHEETS.SETTINGS && SECRET_SETTINGS.indexOf(String(row && row.key)) >= 0;
}

/** ส่งออกทุกชีตเป็นก้อน JSON เดียว — เฉพาะผู้ดูแล (ดู ADMIN_ONLY_ACTIONS) */
function exportAll_() {
  var out = { app: APP.NAME, version: APP.VERSION, exportedAt: nowStamp_(), sheets: {} };
  hostSheets_().forEach(function (name) {
    if (!exportable_(name) || name === SHEETS.LINE_BIND_CODES || name === SHEETS.DOC_LINKS) return;   // รหัสผูก LINE (3b): แฮชรหัสไม่ออกไปกับไฟล์ส่งออก
    out.sheets[name] = readRows_(name).filter(function (r) { return !isSecretRow_(name, r); }).map(function (r) {
      var c = {};
      Object.keys(r).forEach(function (key) { if (key !== '_row') c[key] = r[key]; });
      if (name === SHEETS.LINE_MESSAGES || name === SHEETS.LINE_LINKS || name === SHEETS.LINE_SLIPS) { c.userId = ''; c.displayName = ''; if (name === SHEETS.LINE_MESSAGES) c.text = lineStripDocUrls_(c.text); }   // เหมือนไฟล์สำรอง Drive: ไม่เอา userId/ชื่อใน LINE
      return c;
    });
  });
  out.counts = {};
  Object.keys(out.sheets).forEach(function (n) { out.counts[n] = out.sheets[n].length; });
  return out;
}

/** ส่งออกชีตเดียวเป็น CSV (เปิดใน Excel/Sheets ได้) */
function exportCsv_(sheetName) {
  var cols = SCHEMA[sheetName];
  if (!cols) throw new Error('ไม่รู้จักชีต: ' + sheetName);
  if (hostSheets_().indexOf(sheetName) < 0) throw new Error('ชีต ' + sheetName + ' ใช้ได้บนระบบหลัก (Cloudflare) เท่านั้น');
  if (sheetName === SHEETS.BILL_FILES) throw new Error('ตารางรูปภาพส่งออกเป็น CSV ไม่ได้ (เป็นข้อมูลรูป) — ใช้ไฟล์สำรองแบบ JSON แทน');
  if (!exportable_(sheetName) || sheetName === SHEETS.LINE_BIND_CODES || sheetName === SHEETS.DOC_LINKS) throw new Error('ชีตนี้ส่งออกไม่ได้เพราะมีข้อมูลการเข้าใช้งานอยู่');
  var rows = readRows_(sheetName).filter(function (r) { return !isSecretRow_(sheetName, r); });
  if (sheetName === SHEETS.LINE_MESSAGES || sheetName === SHEETS.LINE_LINKS || sheetName === SHEETS.LINE_SLIPS) rows = rows.map(function (r) { var o = Object.assign({}, r, { userId: '', displayName: '' }); if (sheetName === SHEETS.LINE_MESSAGES) o.text = lineStripDocUrls_(o.text); return o; });
  var lines = [cols.map(function (c) { return csvCell_(c.label); }).join(',')];
  rows.forEach(function (r) {
    lines.push(cols.map(function (c) {
      var v = r[c.key];
      if (Array.isArray(v)) v = v.join(' ');
      return csvCell_(v);
    }).join(','));
  });
  return { filename: sheetName + '-' + todayIso_() + '.csv', content: '﻿' + lines.join('\r\n') };
}

function csvCell_(v) {
  var s = String(v == null ? '' : v);
  // ข้อความที่ขึ้นต้นด้วย = + - @ Excel จะรันเป็นสูตรตอนเปิดไฟล์ (CSV injection) — ใส่ ' นำหน้าให้เป็นข้อความ
  // ตัวเลขจริง (เช่น ยอดติดลบ) ไม่แตะ
  if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

/**
 * นำเข้าข้อมูลกลับ
 * @param {{data:Object, mode:'replace'|'merge'}} payload
 */
function importAll_(payload) {
  var data = payload && payload.data;
  var mode = (payload && payload.mode) || 'merge';
  if (!data || !data.sheets) throw new Error('ไฟล์สำรองไม่ถูกต้อง');

  var stat = {};
  Object.keys(data.sheets).forEach(function (name) {
    if (!SCHEMA[name]) return;
    if (hostSheets_().indexOf(name) < 0) return;   // ตาราง Bill* ไม่รับบนฝั่งที่ไม่ใช่ Cloudflare
    if (name === SHEETS.TENANT_DOCS || name === SHEETS.SIGN_LINKS || name === SHEETS.LINE_MESSAGES || name === SHEETS.LINE_LINKS || name === SHEETS.LINE_SLIPS || name === SHEETS.LINE_BIND_CODES || name === SHEETS.DOC_LINKS) { stat[name] = 'ข้าม — ข้อมูลส่วนตัว/กุญแจ/ประวัติ LINE กู้คืนจากไฟล์ไม่ได้ (ของเดิมไม่ถูกแตะ)'; return; }   // ไม่ว่าแบบเพิ่มหรือแทนที่: ไม่แตะรูปบัตร/ลิงก์เซ็น
    if (!exportable_(name)) return;      // ไม่ยอมให้ยัดรหัสอ้างอิงปลอมเข้ามาทางไฟล์สำรอง
    var incoming = (data.sheets[name] || []).filter(function (r) { return r && !isSecretRow_(name, r); });
    // แทนที่บัญชีผู้ใช้ทั้งชุดด้วยไฟล์ที่ไม่มีผู้ดูแลที่ใช้งานได้ = ล็อกทุกคนออกจากระบบ ไม่ยอม
    if (name === SHEETS.USERS && mode === 'replace' && !incoming.some(function (u) {
      return u.role === ROLE.ADMIN && String(u.status || 'ใช้งาน') === 'ใช้งาน';
    })) { stat[name] = 'ข้าม — ไฟล์ไม่มีผู้ดูแลที่ใช้งานได้'; return; }
    if (name === SHEETS.HORGA_TENANTS && data.privacy && data.privacy[name] === 'stripped') incoming = horgaRestoreKeepPrivate_(incoming);   // ไฟล์สำรองจาก Drive ไม่มีช่องส่วนบุคคล — ไม่ล้างของที่เก็บไว้
    if (name === SHEETS.TENANTS && data.privacy && data.privacy[name] === 'stripped') incoming = tenantRestoreKeepPrivate_(incoming);   // ทะเบียนผู้เช่า (เฟส 2a): แบบเดียวกัน
    if (mode === 'replace') {
      horgaSeqReset_();
      clearSheet_(name);
      stat[name] = bulkInsert_(name, incoming);
      return;
    }
    var idKey = syncKey_(name);      // คอลัมน์แรกของตาราง = กุญแจ (room / key / id)
    var existing = {};
    readRows_(name).forEach(function (r) { existing[String(r[idKey])] = true; });
    var fresh = incoming.filter(function (r) { return !existing[String(r[idKey])]; });
    stat[name] = bulkInsert_(name, fresh);
  });
  horgaSeqReset_();
  var billSet = billSettingsRestore_(data.billSettings, mode);
  if (billSet) stat['ค่าตั้งบิล'] = billSet;
  var orphan = billRestoreOrphanRcs_();
  if (orphan.length) stat['คำเตือนใบเสร็จ'] = 'รายรับ ' + orphan.length + ' รายการอ้างเลขใบเสร็จที่ไม่มีในข้อมูลที่กู้คืน (' + orphan.slice(0, 5).join(', ') + (orphan.length > 5 ? ' …' : '') + ') — ตรวจที่หน้ารับเงิน';
  logActivity_('นำเข้าข้อมูลสำรอง', mode, stat);
  return stat;
}

function clearSheet_(name) {
  if (name === SHEETS.TENANCIES) transferChainReset_();      // สายย้ายห้องจำไว้ — แก้ตารางการเข้าพักแล้วต้องอ่านใหม่
  var sh = ensureSheet_(name);
  var last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, SCHEMA[name].length).clearContent();
  syncNoteSheet_(name);
}

/* ------------------------------------------------------------------ */
/*  รุ่นของข้อมูล — ใช้ให้หน้าเว็บรู้ว่ามีการเปลี่ยนแปลงแล้ว              */
/* ------------------------------------------------------------------ */

/**
 * คืนเวลาที่ชีตถูกแก้ล่าสุด (มิลลิวินาที)
 * ครอบคลุมทั้งการแก้ผ่านหน้าเว็บ และการพิมพ์แก้ในชีตโดยตรง
 * หน้าเว็บเรียกค่านี้เป็นระยะ ถ้าเปลี่ยนก็โหลดข้อมูลใหม่ให้อัตโนมัติ
 */
function dataVersion_() {
  try {
    return DriveApp.getFileById(getSpreadsheet_().getId()).getLastUpdated().getTime();
  } catch (e) {
    return Date.now();
  }
}

/* ------------------------------------------------------------------ */
/*  สำรองข้อมูลอัตโนมัติลง Google Drive                                 */
/* ------------------------------------------------------------------ */

var BACKUP_FOLDER = 'สำรองข้อมูล';

function backupFolder_() {
  return subFolder_(ensureDriveFolders_(), BACKUP_FOLDER);
}

/** เขียนไฟล์สำรอง 1 ชุด แล้วลบชุดเก่าที่เกินจำนวนที่ตั้งไว้ */
function backupToDrive_() {
  var dump = exportAll_();
  var name = 'the-m-corner-ap-' +
    Utilities.formatDate(new Date(), APP.TIMEZONE, 'yyyy-MM-dd-HHmm') + '.json';
  var folder = backupFolder_();
  var file = folder.createFile(
    Utilities.newBlob(JSON.stringify(dump, null, 1), 'application/json', name));

  var removed = pruneBackups_(folder);
  logActivity_('สำรองข้อมูลลง Drive', name, dump.counts);

  return {
    name: name,
    url: file.getUrl(),
    at: nowStamp_(),
    counts: dump.counts,
    removed: removed,
    folderUrl: folder.getUrl()
  };
}

function pruneBackups_(folder) {
  var keep = Number(getSetting_('backup_keep', 30)) || 30;
  var files = [];
  var it = folder.getFiles();
  while (it.hasNext()) {
    var f = it.next();
    files.push({ f: f, at: f.getDateCreated().getTime() });
  }
  files.sort(function (a, b) { return b.at - a.at; });
  var removed = 0;
  files.slice(keep).forEach(function (x) { x.f.setTrashed(true); removed++; });
  return removed;
}

function listBackups_() {
  var out = [];
  try {
    var it = backupFolder_().getFiles();
    while (it.hasNext()) {
      var f = it.next();
      out.push({
        name: f.getName(),
        url: f.getUrl(),
        size: f.getSize(),
        at: Utilities.formatDate(f.getDateCreated(), APP.TIMEZONE, 'yyyy-MM-dd HH:mm')
      });
    }
  } catch (e) { /* ยังไม่มีโฟลเดอร์ */ }
  out.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
  return out.slice(0, 40);
}

/* ---------- เรียกจากเมนูในชีต ---------- */

function backupNow() {
  var r = backupToDrive_();
  var msg = 'สำรองข้อมูลเรียบร้อย\n\n' + r.name +
    '\nเก็บไว้ที่โฟลเดอร์ "' + BACKUP_FOLDER + '"' +
    (r.removed ? '\n(ลบไฟล์เก่าออก ' + r.removed + ' ชุด)' : '');
  alert_(msg);
  return msg;
}

function installBackupTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'backupToDrive_' || t.getHandlerFunction() === 'scheduledBackup') {
      ScriptApp.deleteTrigger(t);
    }
  });
  ScriptApp.newTrigger('scheduledBackup')
    .timeBased().atHour(2).everyDays(1).inTimezone(APP.TIMEZONE).create();

  var msg = 'ตั้งสำรองข้อมูลอัตโนมัติแล้ว — ทุกวันตอนตี 2\n' +
            'เก็บย้อนหลัง ' + getSetting_('backup_keep', 30) + ' ชุด (แก้ได้ในชีต Settings)';
  alert_(msg);
  return msg;
}

function scheduledBackup() {
  return backupToDrive_();
}

/* ------------------------------------------------------------------ */
/*  สำรองข้อมูลบิลลง Google Drive (ตัวหลักบน Cloudflare ส่งมาให้ — งานนี้ต้องใช้ Drive)  */
/* ------------------------------------------------------------------ */

var BILL_BACKUP_FOLDER = 'บิล';
var BILL_BACKUP_IMAGES = 'รูป';

/** ค่าตั้งที่เกี่ยวกับบิล (แถวในชีต Settings) — ไปกับไฟล์สำรองบิลด้วย */
function isBillSettingKey_(key) {
  key = String(key == null ? '' : key);
  return /^bill_/.test(key) || key === 'fan_rooms' || key === 'tenancy_expiry_warn_days';
}

/**
 * ข้อมูลที่ต้องสำรองฝั่งบิล: ทุกตาราง BILL_SHEETS + ค่าตั้งบิล (ไม่มีแถวลับ)
 * ตารางอยู่ใน sheets (กู้ด้วยปุ่ม "กู้คืนจากไฟล์สำรอง" เดิมได้) ส่วนค่าตั้งแยกไว้ที่ billSettings
 * ไม่ยัดเข้า sheets.Settings เพราะการกู้แบบ "แทนที่" จะล้างค่าตั้งอื่นทั้งหมดทิ้ง
 */
function billBackupDump_() {
  var out = { app: APP.NAME, version: APP.VERSION, kind: 'bill', exportedAt: nowStamp_(), sheets: {}, billSettings: [] };
  BILL_SHEETS.forEach(function (name) {
    if (name === SHEETS.TENANT_DOCS) return;   // รูปบัตรประชาชน (เฟส 2c F): ทั้งตารางไม่ไปกับไฟล์สำรองที่ส่ง Drive (ไม่ใส่คีย์ — กู้แบบแทนที่จะได้ไม่ล้างตารางจริง)
    out.sheets[name] = readRows_(name).filter(function (r) { return !(name === SHEETS.BILL_FILES && billBlobIsPrivate_(r.id)); }).map(function (r) {   // รูปบัตร (PID-) ไม่ติดไฟล์สำรองแม้อยู่ในชีตรุ่นเก่า
      var c = {};
      Object.keys(r).forEach(function (key) { if (key !== '_row') c[key] = r[key]; });
      if (name === SHEETS.LINE_MESSAGES || name === SHEETS.LINE_LINKS || name === SHEETS.LINE_SLIPS) { c.userId = ''; c.displayName = ''; if (name === SHEETS.LINE_MESSAGES) c.text = lineStripDocUrls_(c.text); return c; }
      if (name === SHEETS.LINE_BIND_CODES) { c.codeHash = ''; return c; }
      if (name === SHEETS.DOC_LINKS) { c.tokenHash = ''; return c; }   // ลิงก์ดูเอกสาร: ไม่เอาแฮช token ไปกับไฟล์สำรอง   // รหัสผูก LINE (3b): ไม่เอาแฮชรหัสไปกับไฟล์สำรอง   // ล็อกข้อความ LINE (เฟส 3): ไม่เอา userId/ชื่อใน LINE ไปกับไฟล์สำรอง
      if (name === SHEETS.SIGN_LINKS) { c.tokenHash = ''; return c; }   // ลิงก์เซ็นออนไลน์ (2c G): ไม่เอาแฮชกุญแจไปกับไฟล์สำรอง
      if (name === SHEETS.TENANTS) return tenantBackupRow_(c);   // ทะเบียนผู้เช่า (เฟส 2a): ข้อมูลส่วนบุคคลอยู่ Cloudflare เท่านั้น
      return name === SHEETS.HORGA_TENANTS ? horgaTenantBackupRow_(c) : c;   // ไฟล์ที่ไปอยู่ Drive: ข้อมูลส่วนบุคคลของผู้เช่าจาก Horga อยู่บน Cloudflare เท่านั้น
    });
  });
  out.privacy = {};
  out.privacy[SHEETS.HORGA_TENANTS] = 'stripped';
  out.privacy[SHEETS.TENANTS] = 'stripped';
  out.privacy[SHEETS.TENANT_DOCS] = 'excluded';
  out.privacy[SHEETS.SIGN_LINKS] = 'stripped';
  out.privacy[SHEETS.LINE_MESSAGES] = 'stripped';
  out.privacy[SHEETS.LINE_LINKS] = 'stripped';
  out.privacy[SHEETS.LINE_SLIPS] = 'stripped';
  out.privacy[SHEETS.LINE_BIND_CODES] = 'stripped';
  out.privacy[SHEETS.DOC_LINKS] = 'stripped';
  readRows_(SHEETS.SETTINGS).forEach(function (r) {
    if (!isBillSettingKey_(r.key) || isSecretRow_(SHEETS.SETTINGS, r)) return;
    var c = {};
    Object.keys(r).forEach(function (key) { if (key !== '_row') c[key] = r[key]; });
    out.billSettings.push(c);
  });
  out.counts = {};
  Object.keys(out.sheets).forEach(function (n) { out.counts[n] = out.sheets[n].length; });
  out.counts['ค่าตั้งบิล'] = out.billSettings.length;
  return out;
}

/** กู้ค่าตั้งบิลจากไฟล์สำรอง — แบบเพิ่ม: เติมเฉพาะที่ยังไม่มี · แบบแทนที่: เขียนทับ (เฉพาะค่าตั้งบิล ไม่แตะอย่างอื่น) */
function billSettingsRestore_(rows, mode) {
  if (!Array.isArray(rows) || !onCloudflare_()) return 0;
  var have = {};
  readRows_(SHEETS.SETTINGS).forEach(function (r) { have[String(r.key)] = true; });
  var n = 0;
  rows.forEach(function (r) {
    if (!r || !isBillSettingKey_(r.key) || isSecretRow_(SHEETS.SETTINGS, r)) return;
    if (have[String(r.key)] && mode !== 'replace') return;
    setSetting_(String(r.key), r.value == null ? '' : r.value);
    n++;
  });
  return n;
}

function billBackupFolder_() { return subFolder_(backupFolder_(), BILL_BACKUP_FOLDER); }
function billImageFolder_() { return subFolder_(billBackupFolder_(), BILL_BACKUP_IMAGES); }

function billImageExt_(mime) {
  var m = String(mime || '').toLowerCase();
  if (m === 'image/jpeg' || m === 'image/jpg') return 'jpg';
  if (m === 'image/png') return 'png';
  if (m === 'image/webp') return 'webp';
  if (m === 'image/gif') return 'gif';
  if (m === 'image/heic') return 'heic';
  if (m === 'application/pdf') return 'pdf';
  return 'bin';
}

/** ชื่อไฟล์รูปใน Drive = <รหัส>.<นามสกุล> (ชื่อเดิม = ส่งซ้ำแล้วข้าม) */
function billImageName_(id, mime) {
  return String(id).replace(/[^A-Za-z0-9_-]/g, '_') + '.' + billImageExt_(mime);
}

/**
 * รับคำสั่ง billBackup จากตัวหลัก (op ใน syncHandle_)
 *   kind 'json'   { name, content, counts }  เขียนไฟล์ข้อมูลบิล แล้วลบชุดเก่าเกินจำนวนที่ตั้ง
 *   kind 'images' { images: [{ id, mime, data(base64) }] }  เขียนเป็นไฟล์รูป ชื่อเดิมมีแล้วข้าม
 */
function billBackupReceive_(body) {
  var kind = String(body.kind || '');
  if (kind === 'json') {
    var name = String(body.name || '');
    if (!/^bill-\d{4}-\d{2}-\d{2}-\d{4}\.json$/.test(name)) return { ok: false, error: 'ชื่อไฟล์สำรองบิลไม่ถูกต้อง' };
    var content = String(body.content || '');
    if (content.length < 2) return { ok: false, error: 'ไฟล์สำรองบิลว่างเปล่า' };
    var folder = billBackupFolder_();
    var file = folder.createFile(Utilities.newBlob(content, 'application/json', name));
    var removed = pruneBackups_(folder);
    try {
      syncBegin_();
      try { withScriptLock_(function () { logActivity_('สำรองข้อมูลบิลลง Drive', name, body.counts || ''); }, 25000); }
      finally { syncEnd_(); }
    } catch (e) { /* บันทึกประวัติไม่ได้ ก็ไม่ทำให้การสำรองล้มเหลว */ }
    return { ok: true, name: name, url: file.getUrl(), removed: removed, folderUrl: folder.getUrl() };
  }
  if (kind === 'images') {
    var imgFolder = billImageFolder_();
    var done = [], failed = [], created = 0, existed = 0;
    (body.images || []).forEach(function (im) {
      var id = String(im && im.id || '');
      try {
        if (!id) throw new Error('ไม่มีรหัสรูป');
        var fname = billImageName_(id, im.mime);
        if (imgFolder.getFilesByName(fname).hasNext()) { done.push(id); existed++; return; }
        var bytes = Utilities.base64Decode(String(im.data || ''));
        if (!bytes || !bytes.length) throw new Error('ข้อมูลรูปว่างเปล่า');
        imgFolder.createFile(Utilities.newBlob(bytes, String(im.mime || 'application/octet-stream'), fname));
        done.push(id); created++;
      } catch (e) {
        failed.push({ id: id, error: String(e && e.message || e).slice(0, 120) });
      }
    });
    return { ok: true, done: done, failed: failed, created: created, existed: existed };
  }
  return { ok: false, error: 'ชนิดคำขอสำรองบิลไม่ถูกต้อง' };
}
