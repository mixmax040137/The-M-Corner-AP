/* =====================================================================
   overrides.js — ส่วนที่ฝั่ง Cloudflare ทำต่างจาก Apps Script
   (ถูกวางไว้ "หลัง" โค้ด .gs ทั้งหมดภายใน createApp(HOST) — ฟังก์ชันชื่อเดียวกันตัวหลังชนะ)

   หลักการ: แก้ให้น้อยที่สุด ตรรกะธุรกิจทุกอย่างยังเป็นโค้ดชุดเดียวกับ Apps Script
   ที่ต้องทับมีแค่เรื่องที่ "ที่อยู่" ต่างกัน: ที่อยู่ของเว็บ การส่งข้อมูลไปอีกฝั่ง รุ่นของข้อมูล
   ===================================================================== */

function onCloudflare_() { return true; }

/* ---------- การซิงก์: Durable Object เป็นคนส่ง (เก็บลงคิวในฐานข้อมูลก่อน ส่งไม่ถึงก็ไม่หาย) ---------- */
function syncConfigured_() { return !!(HOST.getProp('SYNC_SECRET') && HOST.getProp('GAS_URL')); }
function syncDeliver_(ops) { HOST.enqueue(ops); return true; }
function syncRetry() { HOST.kick(); return 'กำลังส่งข้อมูลที่ค้างอยู่'; }
function installSyncTrigger_() { /* Durable Object ใช้ alarm ลองใหม่เอง */ }
function syncStatus_() { return HOST.syncStatus(); }

/* ---------- รูปบิล/มิเตอร์: ตาราง blobs เปิดทีละรูปด้วยรหัส (ไม่โหลดทุกรูปเข้าหน่วยความจำ) ----------
   รูปรุ่น 1a ที่ยังอยู่ในชีต BillFiles เปิดได้เหมือนเดิม */
function billBlobPut_(mime, b64, size, idPrefix) {
  var id = uid_(idPrefix || 'IMG');
  HOST.blobPut(id, mime, b64, size);
  return id;
}
function billBlobGet_(id) {
  var b = HOST.blobGet(String(id));
  if (b) return b;
  var f = findRow_(SHEETS.BILL_FILES, id);
  return f ? { mime: f.mime, data: f.data } : null;
}
function billBlobDelete_(id) {
  var gone = HOST.blobDelete(String(id));
  var found = findRow_(SHEETS.BILL_FILES, id);
  if (found) { deleteRow_(SHEETS.BILL_FILES, found._row, found); gone = true; }
  return gone;
}

/* ---------- ที่อยู่ของระบบ = โดเมนของ Cloudflare เสมอ ----------
   ชีต Settings มีแถว webapp_url ที่ Apps Script จดที่อยู่ของตัวเองไว้ (และซิงก์มาถึงที่นี่)
   ลิงก์แชร์ที่สร้างบน Cloudflare ต้องชี้มาที่ Cloudflare ไม่ใช่ Apps Script */
function rawServiceUrl_() { return HOST.origin(); }
function webAppUrl_() { return HOST.origin(); }
function rememberExecUrl_() { /* ไม่ต้องจด — ที่อยู่ไม่เปลี่ยน */ }

/* ---------- รุ่นของข้อมูล: เวลาที่ฐานข้อมูลถูกเขียนล่าสุด (หน้าเว็บใช้ตรวจว่าต้องโหลดใหม่ไหม) ---------- */
function dataVersion_() { return HOST.dataVersion(); }

/* ---------- บัญชี Google ไม่มีบน Cloudflare ----------
   ทางเข้า "เจ้าของชีต" ใช้ไม่ได้ ต้องล็อกอินด้วยบัญชีผู้ใช้หรือกุญแจกู้ระบบเท่านั้น */
function ownerEmail_() { return ''; }
function currentUserEmail_() { return ''; }

/* ย้ายโครงสร้างข้อมูลบน Cloudflare: ทำสำเนาลง Drive ไม่ได้ — ฝั่ง Apps Script ทำสำเนาของตัวเองอยู่แล้ว
   และทุกการย้ายถูกส่งไปอีกฝั่งด้วย (เขียนทั้งชีต) */
function snapshotBeforeMigrate_() { return ''; }

/* ---------- ฟังก์ชันที่ server.js เรียก ---------- */
var CF_EXPORTS = {
  api: api,
  /** ข้อมูลสำหรับหน้าเว็บ (ทำแบบเดียวกับ doGet) */
  page: function (key) {
    runMigrations_();
    var k = safeKey_(key || '');
    var actor = resolveActor_({ _key: k });
    return {
      appName: APP.NAME, subtitle: APP.SUBTITLE, version: APP.VERSION,
      accessKey: k, role: actor.role, theme: safeTheme_(getSetting_('theme', 'ตามเครื่อง'))
    };
  },
  /** ตรวจสิทธิ์ของคำสั่งที่ต้องส่งต่อให้ Apps Script ทำ (Drive/อีเมล) — คืนสิทธิ์ หรือโยน error */
  roleFor: function (action, payload) { return requireRole_(action, payload || {}); },
  isProxied: function (action) { return SYNC_PROXY_ACTIONS.indexOf(String(action)) >= 0; },
  applyOps: function (ops, opts) { return applySyncOps_(ops, opts); },
  exportAll: function () { return syncExport_(); },
  billSheets: function () { return BILL_SHEETS.slice(); },
  /** ข้อมูลสำรองฝั่งบิล (ตาราง BILL_SHEETS + ค่าตั้งบิล ไม่มีแถวลับ) สำหรับส่งลง Drive */
  billBackupDump: function () { return billBackupDump_(); },
  /** รหัสรูป (ในรายการ) ที่ยังมีที่อ้างถึง — ใช้ตอนล้างรูปกำพร้า (ถ้าอ่านไม่ได้จะ throw) */
  billImageRefsAmong: function (ids) { return billImageRefsAmong_(ids); },
  /** รหัสรูปบัตร (PID-…) ที่ยังมีแถวใช้งานอยู่ — ใช้ตอนล้างรูปบัตรกำพร้า (ถ้าอ่านไม่ได้จะ throw) */
  /** ทางสาธารณะเดียวของหน้าเซ็นสัญญา (sign.view / sign.submit) — ไม่ผ่านระบบสิทธิ์ ใช้เฉพาะจาก /sign/api */
  signPublic: function (body, ctx) { return signPublic_(body, ctx); },
  tenantDocRefsAmong: function (ids) { return tenantDocLiveRefs_(ids); },
  /** LINE OA (เฟส 3): server.mjs เป็นคนเรียก LINE API · ตัวเหล่านี้คือ "ครึ่งที่ไม่ต้องใช้เครือข่าย" (ไม่ผ่านระบบสิทธิ์ — ใช้ภายในเท่านั้น) */
  lineWebhookEvent: function (ev) { return lineWebhookEvent_(ev); },
  lineAdminSetName: function (userId, name) { return lineAdminSetName_(userId, name); },
  lineLinkSetName: function (userId, name) { return lineLinkSetName_(userId, name); },
  lineConfigured: function () { return !!lineProp_(LINE_PROP.TOKEN); },
  lineRemindHour: function () { return lineIntSetting_('bill_line_remind_hour', 9); },
  lineSlipCleanup: function (d) { return lineSlipCleanup_(d); },
  lineSeenMark: function (id) { return lineSeen_(String(id)); },
  lineSlipAttach: lineSlipAttach_,
  lineSlipFail: lineSlipFail_,
  lineRemindRun: function (p) { return lineRemindRun_(p); },
  docPublic: function (body, ctx) { return docPublic_(body, ctx); },
  lineRecipients: function (tenancyId) { return lineRecipients_(tenancyId); },
  lineBindMatch: function (code, nowMs) { return lineBindMatch_(code, nowMs); },
  lineStoreBot: function (bot) { return lineStoreBot_(bot); },
  lineStoreQuota: function (q) { return lineStoreQuota_(q); },
  lineQuotaState: function () { return lineQuotaState_(); },
  lineQueuePending: function (nowMs) { return lineQueuePending_(nowMs); },
  lineMarkResult: function (id, r, nowMs) { return lineMarkResult_(id, r, nowMs); },
  lineMessage: function (key, vars) { return lineMessage_(key, vars); },
  /** จบการเข้าพักที่ถึงวันย้ายออกแล้ว (รอบ alarm รายวัน) */
  tenancyAutoEnd: function () { return tenancyAutoEnd_(); },
  /** ตั้งเวลาสำรอง: ชั่วโมง (เวลาไทย) ตามค่าตั้ง backup_hour — ว่าง/ผิดรูป = ตี 2 */
  billBackupConfig: function () {
    var raw = String(getSetting_('backup_hour', '2')).trim();
    var h = raw === '' ? 2 : Number(raw);
    return { hour: (h >= 0 && h <= 23) ? Math.floor(h) : 2 };
  },
  rowOut: function (name, row) { return syncRowOut_(name, row); },
  readRows: function (name) { return readRows_(name); },
  updateRow: function (name, rowNo, obj) { return updateRow_(name, rowNo, obj); },
  findRow: function (name, k) { return findRow_(name, k, syncKey_(name)); },
  syncKey: function (name) { return syncKey_(name); },
  syncable: function (name) { return syncable_(name); },
  sheetNames: function () { return Object.keys(SHEETS).map(function (k) { return SHEETS[k]; }); },
  ensureAll: function () { Object.keys(SHEETS).forEach(function (k) { ensureSheet_(SHEETS[k]); }); },
  logName: SHEETS.LOG,
  adminKeyOk: function (k) {
    var want = getSetting_('admin_token', '');
    return !!want && safeEqual_(String(k || '').trim(), want);
  },
  log: function (action, target, detail) { syncBegin_(); try { logActivity_(action, target, detail || ''); } finally { syncEnd_(); } },
  /** ตัวเลขสรุปสำหรับเทียบสองฝั่ง (เรียกตรงไม่ผ่านการตรวจสิทธิ์ — ใช้ภายในเท่านั้น) */
  figures: function () {
    var out = {};
    var year = Number(todayIso_().slice(0, 4));
    var probes = {
      'ภาพรวมปีนี้': function () { return dashboard_(year); },
      'หนี้หลัก (ทุกปี)': function () { return debtSummary_(LEDGER_MAIN, 'all'); },
      'หนี้รอง (ทุกปี)': function () { return debtSummary_(LEDGER_SUB, 'all'); },
      'ภาพรวมหนี้': function () { return debtOverview_(); },
      'รายการซื้อของปีนี้': function () { return purchaseSummary_(year); },
      'รายรับ-รายจ่ายปีนี้': function () { return financeSummary_(year); },
      'ซ่อมตึกปีนี้': function () { return buildingSummary_(year); },
      'ล้างแอร์ปีนี้': function () { return acMatrix_(year); },
      'ซ่อมห้องปีนี้': function () { return repairMatrix_(year); },
      'ค่าใช้จ่ายต่อห้อง': function () { return costPerRoom_(year); },
      'ทะเบียนห้อง': function () { return listRooms_(); }
    };
    Object.keys(probes).forEach(function (name) {
      try { out[name] = JSON.parse(JSON.stringify(probes[name](), function (k, v) { return k === '_row' ? undefined : v; })); }
      catch (e) { out[name] = { error: String(e && e.message || e) }; }
    });
    return out;
  },
  headline: function () {
    var main = debtSummary_(LEDGER_MAIN, 'all'), sub = debtSummary_(LEDGER_SUB, 'all');
    return { mainPaid: main.paid, mainRemaining: main.remaining, subPaid: sub.paid, subRemaining: sub.remaining };
  },
  makeDate: function (ms) { return new Date(ms); },
  /** แปลงข้อความที่อ่านจากรูปเป็นค่าที่กรอกฟอร์มได้ ด้วยตัวแยกค่ารุ่นของ Cloudflare เอง */
  ocrGuess: function (lines, context) { return ocrGuess_(lines || [], String(context || '')); },
  schemaVersion: SCHEMA_VERSION,
  version: APP.VERSION,
  internals: { Date: Date, Utilities: Utilities }
};
return CF_EXPORTS;
