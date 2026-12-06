/**
 * HorgaImport.gs — นำเข้าประวัติจาก Horga (เฟส 1f)
 * ตารางอยู่บน Cloudflare อย่างเดียว (HorgaInvoices/HorgaReceipts/HorgaTenants ไม่ซิงก์ เข้าไฟล์สำรองอัตโนมัติ)
 * เงินเป็นสตางค์จำนวนเต็ม · นำเข้าซ้ำได้ (upsert ตามเลขเอกสาร) · ไม่ลบแถวที่ไม่มีในไฟล์
 *
 * รูปแถวที่ client ส่งมา (ผ่านการแยกไฟล์ .xlsx ที่ฝั่งเบราว์เซอร์แล้ว · เซิร์ฟเวอร์ตรวจซ้ำทุกช่อง):
 *   kind 'invoices' (ใบแจ้งหนี้)
 *     { docNo: 'INV202612000021', date: 'YYYY-MM-DD', room: '111', customer: 'ชื่อ',
 *       lines: [{ label: 'ค่าเช่าห้อง', satang: 350000 }, ...]   // เฉพาะรายการที่ค่า ≠ 0 (ติดลบได้) ตัด " (non-vat)" ออกแล้ว
 *       totalSatang, vatSatang, netSatang: จำนวนเต็ม (สตางค์),
 *       horgaStatus: 'ชำระเงินแล้ว' | 'ค้างชำระ' | 'แก้ไขบิล' (ข้อความดิบ),
 *       elecPrev, elecCur: ข้อความเลขมิเตอร์ไฟตามไฟล์ (ว่างได้) }
 *     เดือนบิล (month) คิดเองจาก YYYYMM ในเลขเอกสาร — ค่าที่ client ส่งมาไม่ถูกใช้
 *   kind 'receipts' (ใบเสร็จ) — เหมือนใบแจ้งหนี้ แต่ docNo ขึ้นต้น R + อักษรใหญ่ 1 ตัว (RC/RD/RI/RO/RB…)
 *     และไม่มี elecPrev/elecCur · prefix คิดเองจากเลขเอกสาร
 *   kind 'billround' (บิลค่าเช่ารอบล่าสุด · ไม่เก็บตาราง ใช้เติมมิเตอร์ไฟ + เทียบยอด)
 *     { room: '111', month: 'YYYY-MM' (เดือนบิล), elecPrev, elecCur: ข้อความ/ตัวเลข, totalSatang: จำนวนเต็ม }
 *   kind 'tenants' (ไฟล์ผู้เช่าปัจจุบัน · ข้อมูลส่วนบุคคล) — ต้องส่งรายชื่อทั้งหมดในครั้งเดียว (≤ 300 แถว) เพราะห้องที่ไม่อยู่ในชุดนี้จะถูกตั้ง inCurrentList=false
 *     { room, startDate (YYYY-MM-DD · จำเป็น), endDate, contractMonths (จำนวนเต็ม), name, nickname, phone, birthDate, nationality,
 *       idCard (ตัดเว้นวรรค/ขีด · ต้องเป็นเลข 13 หลัก ไม่งั้นไม่เก็บช่องนี้ + เตือน), address, email, facebook, lineId, workplace, faculty, department,
 *       yearPosition, studentId, emergencyName, emergencyRelation, emergencyPhone, vehicles: [ { ... } | 'ข้อความ' ] (≤ 3), keycard, note }
 *   kind 'deposits' (รายงานเงินประกัน) — รวมเข้า HorgaTenants ตามคีย์ room|startDate (ไม่มี → สร้างแถวใหม่ ชื่อจาก tenantName)
 *     { room, startDate (จำเป็น), tenantName, endDate, tenancyStatus ('เช่าอยู่'|'ย้ายออก'), depositSatang, depositDate, depositDocNo,
 *       depositPaidSatang, refundSatang, forfeitSatang (สตางค์จำนวนเต็ม หรือว่าง), moveOutDate, note }
 *   ทั้งสองชนิด: ช่องว่างไม่ลบค่าที่เก็บไว้ · คีย์ id = room|startDate · ผลตอบเพิ่ม warnings: [{ key, reason }] (ช่องที่ไม่เก็บ แต่แถวเก็บ)
 * ผลตอบ { kind, added, updated, unchanged, skipped: [{ key, reason }] }
 *   + เฉพาะ invoices/billround: metersAdded, meterDiffs: [{ room, month, system, horga }], meterSkipped: [{ key, reason }]
 *   + เฉพาะ billround: totalMismatches: [{ room, month, billround, invoice }] (invoice = null ถ้าไม่มีบิลใน HorgaInvoices)
 * มิเตอร์: เติมเลขไฟ "ประจำเดือน" ของเดือนใช้งาน = เดือนบิล − 1 เฉพาะห้อง+ไฟ+เดือนนั้นที่ยังไม่มีแถวใน BillMeters (ทุกชนิด) · ไม่แก้/ทับแถวเดิม
 */

var HORGA_IMPORT_MAX_ROWS = 300;
var HORGA_DOC_RE = /^(INV|R[A-Z])(\d{4})(0[1-9]|1[0-2])(\d{6})$/;
/**
 * บิล Horga ที่ "ค้างชำระ" ในเดือนบิลถึงเดือนนี้ ถือว่าจ่ายแล้ว
 * เป็นการตัดสินใจครั้งเดียวของเจ้าของ (6 ธ.ค. 2569) ตอนย้ายระบบ: ยอดค้างของ Horga ถึงสิ้นปี 2025 เก็บเงินครบแล้ว
 * จึงไม่เอามาคิดเป็นหนี้ค้างในระบบใหม่ — ตั้งใจให้เป็นค่าคงที่ ไม่ใช่ค่าตั้งที่แก้จากหน้าเว็บ (เปลี่ยนแล้วสถานะของบิลเก่าทั้งหมดเปลี่ยนตาม)
 * เดือนบิลหลังจากนี้ที่ยังค้างใน Horga แสดงเป็น "ค้าง (บิล Horga)" ตามจริง
 */
var HORGA_MIGRATED_THROUGH = '2025-12';
var HORGA_MAX_SATANG = 100000000000;

/* ------------------------------------------------------------------ */
/*  ตัวช่วยเลขเอกสาร                                                     */
/* ------------------------------------------------------------------ */

/** แยกเลขเอกสาร Horga → { prefix, month: 'YYYY-MM', seq } · ผิดรูปแบบ → null */
function horgaParseDoc_(docNo) {
  var m = HORGA_DOC_RE.exec(String(docNo || ''));
  return m ? { prefix: m[1], month: m[2] + '-' + m[3], seq: Number(m[4]) } : null;
}

/**
 * ลำดับสูงสุดของเดือนบิล month ในประวัติที่นำเข้า · 'invoices' = INV ทุกแถว · 'receipts' = เฉพาะ RC
 * (ใช้ใน billInvNextNo_/billRcNextNo_ ให้ระบบใหม่ไม่ออกเลขซ้ำกับ Horga) · ไม่มีข้อมูล = 0
 */
function horgaMaxSeq_(kind, month) {
  var map = horgaSeqMap_(kind);
  return map[month] || 0;
}

/**
 * แผนที่ เดือน → ลำดับสูงสุด ของ kind ('invoices' = INV · 'receipts' = RC) — อ่านตารางครั้งเดียวแล้วจำไว้สั้น ๆ
 * (ออกบิลทั้งตึกเรียกทีละห้อง ไม่ให้อ่านทั้งตาราง Horga ซ้ำทุกห้อง) · หมดอายุใน 3 วินาที และล้างทิ้งทุกครั้งที่นำเข้า/กู้ข้อมูล/ตั้งเลข
 */
var HORGA_SEQ_CACHE_ = { invoices: null, receipts: null };
function horgaSeqMap_(kind) {
  var c = HORGA_SEQ_CACHE_[kind === 'receipts' ? 'receipts' : 'invoices'], now = Date.now();
  var sheet = kind === 'receipts' ? SHEETS.HORGA_RECEIPTS : SHEETS.HORGA_INVOICES, n = ensureSheet_(sheet).getLastRow();
  if (c && c.n === n && now - c.at < 3000) return c.map;
  var want = kind === 'receipts' ? 'RC' : 'INV', map = {};
  readRows_(sheet).forEach(function (r) {
    var d = horgaParseDoc_(r.docNo);
    if (d && d.prefix === want && d.seq > (map[d.month] || 0)) map[d.month] = d.seq;
  });
  HORGA_SEQ_CACHE_[kind === 'receipts' ? 'receipts' : 'invoices'] = { at: now, n: n, map: map };
  return map;
}
function horgaSeqReset_() { HORGA_SEQ_CACHE_ = { invoices: null, receipts: null }; }

/**
 * ช่องข้อมูลส่วนบุคคลของ HorgaTenants — เจ้าของตัดสินใจให้อยู่บน Cloudflare เท่านั้น
 * ไฟล์สำรองที่ส่งลง Google Drive (billBackupDump_) ตัดช่องเหล่านี้ออก · ไฟล์ดาวน์โหลดสำรองของผู้ดูแล (exportAll_) เก็บครบ
 * เหลือในไฟล์ Drive: ห้อง วันที่สัญญา อายุสัญญา เงินประกัน/ยอดชำระ/คืน/ยึด ย้ายออก สถานะ เลขใบเสร็จประกัน
 */
var HORGA_TENANT_PRIVATE_KEYS = ['name', 'nickname', 'phone', 'birthDate', 'nationality', 'idCard', 'address', 'email', 'facebook', 'lineId',
  'workplace', 'faculty', 'department', 'yearPosition', 'studentId', 'emergencyName', 'emergencyRelation', 'emergencyPhone', 'vehicles', 'keycard', 'note'];

/** สำเนาแถว HorgaTenants ที่ไม่มีช่องส่วนบุคคล (ตัดคีย์ทิ้งทั้งช่อง ไม่ใช่ใส่ว่าง — ตอนกู้จะได้รู้ว่า "ไม่มีในไฟล์" ไม่ใช่ "ว่าง") */
function horgaTenantBackupRow_(row) {
  var c = {};
  Object.keys(row).forEach(function (k) { if (HORGA_TENANT_PRIVATE_KEYS.indexOf(k) < 0) c[k] = row[k]; });
  return c;
}

/**
 * กู้ HorgaTenants จากไฟล์สำรองแบบตัดช่องส่วนบุคคล (ไฟล์ Drive): แถวที่ไม่มีช่องเหล่านั้นให้คงค่าเดิมที่เก็บอยู่ (ตามรหัสแถว)
 * แถวที่ไม่มีในระบบตอนนี้ได้ช่องว่าง (ข้อมูลส่วนบุคคลไม่เคยอยู่ในไฟล์นั้น) · ไฟล์ดาวน์โหลดเต็มมีช่องครบ ไม่ถูกแตะ
 */
function horgaRestoreKeepPrivate_(incoming) {
  var have = {};
  readRows_(SHEETS.HORGA_TENANTS).forEach(function (r) { have[String(r.id)] = r; });
  return incoming.map(function (row) {
    var old = have[String(row.id)], c = {};
    Object.keys(row).forEach(function (k) { c[k] = row[k]; });
    if (old) HORGA_TENANT_PRIVATE_KEYS.forEach(function (k) { if (!(k in c)) c[k] = old[k]; });
    return c;
  });
}

/** สถานะที่แสดง (คำนวณตอนอ่าน ไม่เก็บ) · kind 'invoice' | 'receipt' · row ต้องมี horgaStatus + month */
function horgaDisplayStatus_(kind, row) {
  var st = String(row && row.horgaStatus || '').trim();
  if (kind === 'receipt') return st === 'ยกเลิกการชำระเงิน' ? 'ยกเลิก' : 'ชำระแล้ว';
  if (st === 'ชำระเงินแล้ว') return 'ชำระแล้ว (Horga)';
  if (st === 'แก้ไขบิล') return 'แก้ไขบิล';
  if (st === 'ค้างชำระ') return String(row.month || '') <= HORGA_MIGRATED_THROUGH ? 'จ่ายแล้ว (นำเข้า)' : 'ค้าง (บิล Horga)';
  return st;
}

/* ------------------------------------------------------------------ */
/*  ตรวจแถว                                                             */
/* ------------------------------------------------------------------ */

function horgaIsDate_(s) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
  if (!m) return false;
  var d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

function horgaIsSatang_(n) {
  return typeof n === 'number' && isFinite(n) && Math.floor(n) === n && Math.abs(n) <= HORGA_MAX_SATANG;
}

/** ข้อความที่ทำความสะอาดแล้ว · ว่าง → '' · ไม่ใช่ข้อความ/ตัวเลข (เช่น object) หรือยาวเกิน → null */
function horgaText_(v, max) {
  if (v === null || v === undefined) return '';
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  var s = String(v).trim();
  return s.length > max ? null : s;
}

/** ตรวจ 1 แถว → { ok, row } หรือ { ok:false, reason } · คืนค่าที่ทำความสะอาดแล้ว */
function horgaCleanDoc_(kind, raw) {
  if (!raw || typeof raw !== 'object') return { ok: false, reason: 'แถวไม่ถูกต้อง' };
  var d = horgaParseDoc_(raw.docNo);
  if (!d) return { ok: false, reason: 'เลขที่เอกสารผิดรูปแบบ' };
  if (kind === 'invoices' ? d.prefix !== 'INV' : d.prefix === 'INV') return { ok: false, reason: kind === 'invoices' ? 'ไม่ใช่เลขใบแจ้งหนี้ (INV)' : 'ไม่ใช่เลขใบเสร็จ (R…)' };
  if (!horgaIsDate_(raw.date)) return { ok: false, reason: 'วันที่ผิดรูปแบบ (ต้องเป็น YYYY-MM-DD)' };
  var room = horgaText_(raw.room, 20), customer = horgaText_(raw.customer, 200), status = horgaText_(raw.horgaStatus, 60);
  if (!room) return { ok: false, reason: 'ห้องว่างหรือไม่ถูกต้อง' };
  if (customer === null) return { ok: false, reason: 'ชื่อลูกค้าไม่ถูกต้องหรือยาวเกิน' };
  if (status === null) return { ok: false, reason: 'สถานะไม่ถูกต้องหรือยาวเกิน' };
  var money = ['totalSatang', 'vatSatang', 'netSatang'];
  for (var i = 0; i < money.length; i++) if (!horgaIsSatang_(raw[money[i]])) return { ok: false, reason: 'ยอดเงินต้องเป็นสตางค์จำนวนเต็ม (' + money[i] + ')' };
  if (!Array.isArray(raw.lines) || raw.lines.length > 200) return { ok: false, reason: 'รายการต้องเป็นรายการ (ไม่เกิน 200)' };
  var lines = [];
  for (var j = 0; j < raw.lines.length; j++) {
    var l = raw.lines[j];
    var label = l && typeof l === 'object' && !Array.isArray(l) ? horgaText_(l.label, 200) : null;
    if (!label) return { ok: false, reason: 'รายการที่ ' + (j + 1) + ' ไม่มีชื่อ' };
    if (!horgaIsSatang_(l.satang)) return { ok: false, reason: 'รายการ "' + label + '" ยอดไม่ใช่สตางค์จำนวนเต็ม' };
    lines.push({ label: label, satang: l.satang });
  }
  var out = {
    docNo: String(raw.docNo), date: String(raw.date), month: d.month, room: room, customer: customer,
    lines: JSON.stringify(lines), totalSatang: raw.totalSatang, vatSatang: raw.vatSatang, netSatang: raw.netSatang, horgaStatus: status
  };
  if (kind === 'invoices') {
    out.elecPrev = horgaText_(raw.elecPrev, 30);
    out.elecCur = horgaText_(raw.elecCur, 30);
    if (out.elecPrev === null || out.elecCur === null) return { ok: false, reason: 'เลขมิเตอร์ไม่ถูกต้องหรือยาวเกิน' };
  } else {
    out.prefix = d.prefix;
  }
  return { ok: true, row: out, doc: d };
}

/* ------------------------------------------------------------------ */
/*  นำเข้า                                                              */
/* ------------------------------------------------------------------ */

/** เลขเอกสารที่ระบบใหม่ออกไปแล้ว (ชุดสำหรับเช็คชน) */
function horgaOwnDocSet_(kind) {
  var set = {};
  var sheet = kind === 'invoices' ? SHEETS.BILL_INVOICES : SHEETS.BILL_PAYMENTS;
  readRows_(sheet).forEach(function (r) { if (r.docNo) set[String(r.docNo)] = true; });
  return set;
}

function horgaSame_(a, b, keys) {
  for (var i = 0; i < keys.length; i++) {
    if (String(a[keys[i]] === null || a[keys[i]] === undefined ? '' : a[keys[i]]) !== String(b[keys[i]] === null || b[keys[i]] === undefined ? '' : b[keys[i]])) return false;
  }
  return true;
}

function horgaImport_(p) {
  requireBillHost_();
  horgaSeqReset_();     // ล้างตัวจำเลขสูงสุด (ดู horgaSeqMap_) — นำเข้าแล้วต้องอ่านค่าใหม่
  p = p || {};
  var kind = String(p.kind || '');
  if (kind === 'billround') return horgaImportBillround_(p);
  if (kind === 'tenants' || kind === 'deposits') return horgaImportTenants_(p, kind);
  if (kind !== 'invoices' && kind !== 'receipts') {
    throw new Error('ไม่รู้จักชนิดข้อมูลที่นำเข้า: ' + kind);
  }
  if (!Array.isArray(p.rows)) throw new Error('ต้องส่งแถวข้อมูลเป็นรายการ');
  if (p.rows.length > HORGA_IMPORT_MAX_ROWS) throw new Error('ส่งได้ครั้งละไม่เกิน ' + HORGA_IMPORT_MAX_ROWS + ' แถว');
  var sheet = kind === 'invoices' ? SHEETS.HORGA_INVOICES : SHEETS.HORGA_RECEIPTS;
  var cols = SCHEMA[sheet].map(function (c) { return c.key; });
  var cmpKeys = cols.filter(function (k) { return k !== 'importedAt' && k !== 'importedBy'; });
  var by = String(p.by || ''), now = nowStamp_();
  var existing = {};
  readRows_(sheet).forEach(function (r) { existing[r.docNo] = r; });
  var own = horgaOwnDocSet_(kind);
  var res = { kind: kind, added: 0, updated: 0, unchanged: 0, skipped: [] };
  var hw = {};   // เดือน → ลำดับสูงสุดที่นำเข้าสำเร็จ (INV หรือ RC)
  p.rows.forEach(function (raw, idx) {
    var key = raw && typeof raw === 'object' && raw.docNo ? String(raw.docNo) : '#' + (idx + 1);
    var c = horgaCleanDoc_(kind, raw);
    if (!c.ok) { res.skipped.push({ key: key, reason: c.reason }); return; }
    var d = c.doc, row = c.row;
    var ownable = kind === 'invoices' || d.prefix === 'RC';
    if (ownable && own[row.docNo]) { res.skipped.push({ key: key, reason: 'เลขนี้ระบบใหม่ออกไปแล้ว' }); return; }
    row.importedAt = now; row.importedBy = by;
    var old = existing[row.docNo];
    if (!old) {
      existing[row.docNo] = insertRow_(sheet, row);
      res.added++;
    } else if (horgaSame_(old, row, cmpKeys)) {
      res.unchanged++;
    } else {
      existing[row.docNo] = updateRow_(sheet, old._row, row);
      res.updated++;
    }
    if (ownable && d.seq > (hw[d.month] || 0)) hw[d.month] = d.seq;
  });
  Object.keys(hw).forEach(function (m) {
    if (kind === 'invoices') billInvHwSet_(m, hw[m]); else billRcHwSet_(m, hw[m]);
  });
  if (kind === 'invoices') {
    var months = {};
    p.rows.forEach(function (raw) { var d = raw && horgaParseDoc_(raw.docNo); if (d) months[d.month] = true; });
    var fill = horgaFillMeters_(horgaMeterSources_(months));
    res.metersAdded = fill.added; res.meterDiffs = fill.diffs; res.meterSkipped = fill.skipped;
  }
  logActivity_('นำเข้าข้อมูลจาก Horga', kind, 'เพิ่ม ' + res.added + ' · อัปเดต ' + res.updated + ' · ไม่เปลี่ยน ' + res.unchanged + ' · ข้าม ' + res.skipped.length);
  return res;
}

/* ------------------------------------------------------------------ */
/*  สรุป + เลขเอกสารต่อจาก Horga                                          */
/* ------------------------------------------------------------------ */

/** เลขสูงสุดของประวัติที่นำเข้า (เทียบแบบข้อความได้ เพราะรูปแบบความยาวคงที่) · wantPrefix = null → ทุกคำนำหน้า */
function horgaStats_(sheet, wantPrefix) {
  var st = { count: 0, minMonth: '', maxMonth: '', maxDocNo: '' };
  readRows_(sheet).forEach(function (r) {
    st.count++;
    var m = String(r.month || '');
    if (m && (!st.minMonth || m < st.minMonth)) st.minMonth = m;
    if (m && m > st.maxMonth) st.maxMonth = m;
    var d = horgaParseDoc_(r.docNo);
    if (d && (!wantPrefix || d.prefix === wantPrefix) && String(r.docNo) > st.maxDocNo) st.maxDocNo = String(r.docNo);
  });
  return st;
}

/** ค่าเสนอ = สูงกว่าระหว่างค่าปัจจุบันกับเลขสูงสุดที่นำเข้า (ไม่เสนอให้ลดลง) */
function horgaSeedPick_(current, imported) {
  current = String(current || ''); imported = String(imported || '');
  return imported && imported > current ? imported : current;
}

function horgaSummary_() {
  requireBillHost_();
  var inv = horgaStats_(SHEETS.HORGA_INVOICES, 'INV');
  var rc = horgaStats_(SHEETS.HORGA_RECEIPTS, 'RC');
  var all = horgaStats_(SHEETS.HORGA_RECEIPTS, null);
  var cfg = billBuildingValues_();
  var curInv = String(cfg.bill_inv_horga_last || ''), curRc = String(cfg.bill_rc_horga_last || '');
  var sugInv = horgaSeedPick_(curInv, inv.maxDocNo), sugRc = horgaSeedPick_(curRc, rc.maxDocNo);
  return {
    invoices: inv,
    receipts: { count: all.count, minMonth: all.minMonth, maxMonth: all.maxMonth, maxRcDocNo: rc.maxDocNo },
    tenants: { count: readRows_(SHEETS.HORGA_TENANTS).length },
    seeds: {
      inv: { current: curInv, suggested: sugInv, needsApply: sugInv !== curInv },
      rc: { current: curRc, suggested: sugRc, needsApply: sugRc !== curRc }
    }
  };
}

/**
 * ตั้ง bill_inv_horga_last / bill_rc_horga_last เป็นค่าเสนอ · ส่งค่าที่หน้าจอเห็นมายืนยัน (inv, rc — ส่งอันไหนตั้งอันนั้น)
 * ไม่ตรงกับที่คำนวณใหม่ตอนนี้ → ปฏิเสธ (ข้อมูลเปลี่ยนระหว่างรอ) · เขียนผ่าน saveBillBuilding_ (ตรวจรูปแบบเดียวกับหน้าตั้งค่า)
 */
function horgaApplyDocSeeds_(p) {
  requireBillHost_();
  p = p || {};
  var sum = horgaSummary_(), patch = {};
  if (p.inv !== undefined && p.inv !== null && p.inv !== '') {
    if (String(p.inv) !== sum.seeds.inv.suggested) throw new Error('เลขใบแจ้งหนี้ที่เสนอเปลี่ยนไปแล้ว — โหลดหน้าใหม่แล้วตรวจอีกครั้ง');
    patch.bill_inv_horga_last = sum.seeds.inv.suggested;
  }
  if (p.rc !== undefined && p.rc !== null && p.rc !== '') {
    if (String(p.rc) !== sum.seeds.rc.suggested) throw new Error('เลขใบเสร็จที่เสนอเปลี่ยนไปแล้ว — โหลดหน้าใหม่แล้วตรวจอีกครั้ง');
    patch.bill_rc_horga_last = sum.seeds.rc.suggested;
  }
  if (!Object.keys(patch).length) throw new Error('ไม่มีเลขที่จะตั้ง');
  return saveBillBuilding_(patch);
}

/* ------------------------------------------------------------------ */
/*  มิเตอร์ไฟ (เติมเฉพาะที่ยังไม่มี · ไม่ทับของเดิม)                         */
/* ------------------------------------------------------------------ */

/** ใบแจ้งหนี้ที่ใช้เป็นแหล่งเลขมิเตอร์ของแต่ละห้อง+เดือนบิล: ไม่ใช่ "แก้ไขบิล" · เลขเอกสารสูงสุด · คืน { 'ห้อง|เดือน': row } */
function horgaPickInvoices_(monthsSet) {
  var pick = {};
  readRows_(SHEETS.HORGA_INVOICES).forEach(function (r) {
    if (monthsSet && !monthsSet[r.month]) return;
    if (String(r.horgaStatus).trim() === 'แก้ไขบิล') return;
    var k = r.room + '|' + r.month;
    if (!pick[k] || String(r.docNo) > String(pick[k].docNo)) pick[k] = r;
  });
  return pick;
}

function horgaMeterSources_(monthsSet) {
  var pick = horgaPickInvoices_(monthsSet), out = [];
  Object.keys(pick).sort().forEach(function (k) {
    var r = pick[k];
    out.push({ key: r.docNo, room: r.room, billMonth: r.month, cur: r.elecCur, note: 'นำเข้าจาก Horga ' + r.docNo });
  });
  return out;
}

/** เลขมิเตอร์จากไฟล์ → { skip: true, reason?: } หรือ { value } · ว่าง/ศูนย์ ข้ามเฉย ๆ · ทศนิยม ข้ามพร้อมเหตุผล (ระบบจดมิเตอร์ใช้เลขเต็มเท่านั้น) */
function horgaMeterValue_(raw) {
  var t = raw === null || raw === undefined ? '' : String(raw).replace(/[\s,]/g, '');
  if (t === '') return { skip: true };
  if (!/^\d+(\.\d+)?$/.test(t)) return { skip: true, reason: 'เลขมิเตอร์ไม่ใช่ตัวเลข' };
  var n = Number(t);
  if (n === 0) return { skip: true };
  if (Math.floor(n) !== n) return { skip: true, reason: 'เลขมิเตอร์เป็นทศนิยม (ระบบจดมิเตอร์ใช้เลขเต็ม) ไม่เติม' };
  if (n > 999999999) return { skip: true, reason: 'เลขมิเตอร์มากเกินไป' };
  return { value: n };
}

/** วันสุดท้ายของเดือน 'YYYY-MM' (วันที่อ่านเลขของเลขที่เติม — อยู่ในเดือนใช้งาน) */
function horgaLastDay_(month) {
  var y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7)), d = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return month + '-' + (d < 10 ? '0' : '') + d;
}

/** items: [{ key, room, billMonth, cur, note }] → { added, diffs, skipped } */
function horgaFillMeters_(items) {
  var out = { added: 0, diffs: [], skipped: [] };
  if (!items.length) return out;
  var rooms = {};
  readRows_(SHEETS.ROOMS).forEach(function (r) { rooms[String(r.room)] = r; });
  var have = {};   // ห้อง|ไฟ|เดือนใช้งาน → แถวประจำเดือน (ถ้ามี) หรือ true
  readRows_(SHEETS.BILL_METERS).forEach(function (m) {
    if (m.kind !== 'ไฟ') return;
    var k = m.room + '|' + m.month;
    if (m.type === 'ประจำเดือน') have[k] = m; else if (!have[k]) have[k] = true;
  });
  var pts = {};   // ห้อง → จุดอ่านไฟทั้งหมด (ของเดิม + ที่เพิ่งเติม) ไว้ตรวจหน่วยติดลบ/เลขวนแบบเดียวกับตอนบันทึก
  readRows_(SHEETS.BILL_METERS).forEach(function (m) { if (m.kind === 'ไฟ') (pts[String(m.room)] = pts[String(m.room)] || []).push(m); });
  var nowIso = new Date().toISOString();
  items.forEach(function (it) {
    var v = horgaMeterValue_(it.cur);
    if (v.skip) { if (v.reason) out.skipped.push({ key: it.key, reason: v.reason }); return; }
    var roomRow = rooms[it.room];
    if (!roomRow) { out.skipped.push({ key: it.key, reason: 'ไม่มีห้อง ' + it.room + ' ในทะเบียนห้อง' }); return; }
    var use = billMonthAdd_(it.billMonth, -1), k = it.room + '|' + use, ex = have[k];
    if (ex) {
      if (ex !== true && billMeterHasValue_(ex.value) && Number(ex.value) !== v.value) out.diffs.push({ room: it.room, month: use, system: Number(ex.value), horga: v.value });
      return;
    }
    var cand = { id: uid_('MTR'), room: it.room, kind: 'ไฟ', month: use, type: 'ประจำเดือน', value: v.value, rolloverAt: null,
      readAt: horgaLastDay_(use), status: roomRow.status, photo: '', note: it.note, history: '', updatedBy: 'Horga', updatedAt: nowIso };
    var work = (pts[it.room] || []).concat([cand]), writes = {};
    writes[cand.id] = { obj: cand };
    var bad = billMeterRolloverProblem_(work, writes), neg = '';
    if (!bad) {
      var chk = {};
      work.forEach(function (q) { if (q.type === 'ประจำเดือน' && billMeterHasValue_(q.value) && String(q.month) >= use) chk[String(q.month)] = true; });
      Object.keys(chk).sort().forEach(function (m) { if (!neg && billMeterUnits_(work, m).negative) neg = m; });
    }
    if (bad || neg) {
      out.skipped.push({ key: it.key, reason: 'ห้อง ' + it.room + ' ' + use + ': เลขจาก Horga ' + v.value + ' ทำให้หน่วย' + (neg ? 'ติดลบ (รอบ ' + neg + ')' : 'ผิดปกติ (เลขวนกลับ)') + ' เมื่อเทียบกับเลขที่มีอยู่ — ไม่เติม' });
      return;
    }
    insertRow_(SHEETS.BILL_METERS, cand);
    pts[it.room] = work;
    have[k] = true;
    out.added++;
  });
  return out;
}

/* ------------------------------------------------------------------ */
/*  บิลค่าเช่ารอบล่าสุด (billround)                                       */
/* ------------------------------------------------------------------ */

function horgaImportBillround_(p) {
  if (!Array.isArray(p.rows)) throw new Error('ต้องส่งแถวข้อมูลเป็นรายการ');
  if (p.rows.length > HORGA_IMPORT_MAX_ROWS) throw new Error('ส่งได้ครั้งละไม่เกิน ' + HORGA_IMPORT_MAX_ROWS + ' แถว');
  var res = { kind: 'billround', added: 0, updated: 0, unchanged: 0, skipped: [], metersAdded: 0, meterDiffs: [], meterSkipped: [], totalMismatches: [] };
  var items = [], clean = [], months = {};
  p.rows.forEach(function (raw, idx) {
    var room = raw && typeof raw === 'object' ? horgaText_(raw.room, 20) : null;
    var key = (room || '#') + ' ' + (raw && raw.month || '#' + (idx + 1));
    if (!room) { res.skipped.push({ key: key, reason: 'ห้องว่างหรือยาวเกิน' }); return; }
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(raw.month))) { res.skipped.push({ key: key, reason: 'เดือนบิลผิดรูปแบบ (YYYY-MM)' }); return; }
    if (!horgaIsSatang_(raw.totalSatang)) { res.skipped.push({ key: key, reason: 'ยอดรวมต้องเป็นสตางค์จำนวนเต็ม' }); return; }
    months[raw.month] = true;
    clean.push({ room: room, month: String(raw.month), total: raw.totalSatang });
    items.push({ key: key, room: room, billMonth: String(raw.month), cur: raw.elecCur, note: 'นำเข้าจาก Horga (บิลรอบล่าสุด)' });
  });
  var fill = horgaFillMeters_(items);
  res.metersAdded = fill.added; res.meterDiffs = fill.diffs; res.meterSkipped = fill.skipped;
  var pick = horgaPickInvoices_(months);
  clean.forEach(function (c) {
    var inv = pick[c.room + '|' + c.month];
    if (!inv || Number(inv.totalSatang) !== c.total) res.totalMismatches.push({ room: c.room, month: c.month, billround: c.total, invoice: inv ? Number(inv.totalSatang) : null });
  });
  logActivity_('นำเข้าข้อมูลจาก Horga', 'billround', 'มิเตอร์เติม ' + res.metersAdded + ' · ต่าง ' + res.meterDiffs.length + ' · ยอดไม่ตรง ' + res.totalMismatches.length);
  return res;
}

/* ------------------------------------------------------------------ */
/*  ผู้เช่า / เงินประกัน (HorgaTenants · ข้อมูลส่วนบุคคล)                    */
/* ------------------------------------------------------------------ */

var HORGA_TEXT_FIELDS = { endDate: 'D', birthDate: 'D', name: 200, nickname: 100, phone: 'P', nationality: 60, idCard: 'I', address: 500, email: 200, facebook: 200, lineId: 100,
  workplace: 200, faculty: 200, department: 200, yearPosition: 100, studentId: 60, emergencyName: 200, emergencyRelation: 100, emergencyPhone: 'P', keycard: 100, note: 500 };
var HORGA_DEPOSIT_TEXT = { endDate: 'D', depositDate: 'D', moveOutDate: 'D', depositDocNo: 40, tenancyStatus: 'S', note: 500 };
var HORGA_DEPOSIT_MONEY = ['depositSatang', 'depositPaidSatang', 'refundSatang', 'forfeitSatang'];
var HORGA_TENANCY = ['เช่าอยู่', 'ย้ายออก'];

function horgaBlank_(v) { return v === null || v === undefined || (typeof v === 'string' && v.trim() === ''); }

/** อ่านช่องข้อความตามชนิด (D วันที่ · P เบอร์ · I บัตรประชาชน · S สถานะเช่า · ตัวเลข = ความยาวสูงสุด) → { value } | { drop, warn } | { fail } */
function horgaCleanField_(spec, raw) {
  if (horgaBlank_(raw)) return { value: '' };
  if (spec === 'D') return horgaIsDate_(raw) ? { value: String(raw) } : { fail: 'วันที่ผิดรูปแบบ (YYYY-MM-DD)' };
  var t = horgaText_(raw, 1000);
  if (t === null) return { fail: 'ข้อมูลไม่ใช่ข้อความ' };
  if (spec === 'P') {
    var ph = t.replace(/[\s\-().]/g, '');
    return /^\+?\d{6,20}$/.test(ph) ? { value: ph } : { drop: true, warn: 'เบอร์โทรไม่ถูกต้อง ไม่เก็บ' };
  }
  if (spec === 'I') {
    var id = t.replace(/[\s-]/g, '');
    return /^\d{13}$/.test(id) ? { value: id } : { drop: true, warn: 'เลขบัตรประชาชนต้องเป็นเลข 13 หลัก ไม่เก็บ' };
  }
  if (spec === 'S') return HORGA_TENANCY.indexOf(t) >= 0 ? { value: t } : { fail: 'สถานะต้องเป็น เช่าอยู่ หรือ ย้ายออก' };
  return t.length > spec ? { fail: 'ข้อความยาวเกิน ' + spec } : { value: t };
}

function horgaCleanSatang_(v) {
  if (horgaBlank_(v)) return { value: null };
  return horgaIsSatang_(v) ? { value: v } : { fail: 'ยอดเงินต้องเป็นสตางค์จำนวนเต็ม' };
}

/** ตรวจแถวผู้เช่า/ประกัน → { ok, patch, warns, id } · patch มีเฉพาะช่องที่ไม่ว่าง */
function horgaCleanTenant_(kind, raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, reason: 'แถวไม่ถูกต้อง' };
  var room = horgaText_(raw.room, 20);
  if (!room) return { ok: false, reason: 'ห้องว่างหรือไม่ถูกต้อง' };
  if (!horgaIsDate_(raw.startDate)) return { ok: false, reason: 'วันเริ่มสัญญาว่างหรือผิดรูปแบบ (YYYY-MM-DD)' };
  var patch = {}, warns = [], specs = kind === 'tenants' ? HORGA_TEXT_FIELDS : HORGA_DEPOSIT_TEXT, k, c;
  if (kind === 'deposits') {
    c = horgaCleanField_(200, raw.tenantName);
    if (c.fail) return { ok: false, reason: 'tenantName: ' + c.fail };
    if (c.value) patch.name = c.value;
    for (var i = 0; i < HORGA_DEPOSIT_MONEY.length; i++) {
      c = horgaCleanSatang_(raw[HORGA_DEPOSIT_MONEY[i]]);
      if (c.fail) return { ok: false, reason: HORGA_DEPOSIT_MONEY[i] + ': ' + c.fail };
      if (c.value !== null) patch[HORGA_DEPOSIT_MONEY[i]] = c.value;
    }
  } else {
    if (!horgaBlank_(raw.contractMonths)) {
      if (typeof raw.contractMonths !== 'number' || Math.floor(raw.contractMonths) !== raw.contractMonths || raw.contractMonths < 0 || raw.contractMonths > 600) return { ok: false, reason: 'อายุสัญญาต้องเป็นจำนวนเต็มเดือน' };
      patch.contractMonths = raw.contractMonths;
    }
    if (!horgaBlank_(raw.vehicles)) {
      if (!Array.isArray(raw.vehicles) || raw.vehicles.length > 3) return { ok: false, reason: 'ยานพาหนะต้องเป็นรายการไม่เกิน 3 คัน' };
      var vs = raw.vehicles.filter(function (x) { return x && (typeof x === 'string' || typeof x === 'object'); });
      var js = JSON.stringify(vs);
      if (js.length > 2000) return { ok: false, reason: 'ข้อมูลยานพาหนะยาวเกิน' };
      if (vs.length) patch.vehicles = js;
    }
  }
  for (k in specs) {
    c = horgaCleanField_(specs[k], raw[k]);
    if (c.fail) return { ok: false, reason: k + ': ' + c.fail };
    if (c.drop) warns.push(k + ': ' + c.warn);
    else if (c.value !== '') patch[k] = c.value;
  }
  return { ok: true, id: room + '|' + raw.startDate, room: room, startDate: String(raw.startDate), patch: patch, warns: warns };
}

function horgaImportTenants_(p, kind) {
  if (!Array.isArray(p.rows)) throw new Error('ต้องส่งแถวข้อมูลเป็นรายการ');
  if (p.rows.length > HORGA_IMPORT_MAX_ROWS) throw new Error('ส่งได้ครั้งละไม่เกิน ' + HORGA_IMPORT_MAX_ROWS + ' แถว');
  if (kind === 'tenants' && !p.rows.length) throw new Error('ไฟล์ผู้เช่าว่าง — ไม่นำเข้า (จะทำให้ไม่มีผู้เช่าปัจจุบัน)');
  var sheet = SHEETS.HORGA_TENANTS, cols = SCHEMA[sheet].map(function (c) { return c.key; });
  var cmpKeys = cols.filter(function (k) { return k !== 'importedAt' && k !== 'importedBy'; });
  var by = String(p.by || ''), now = nowStamp_();
  var existing = {};
  readRows_(sheet).forEach(function (r) { existing[r.id] = r; });
  var res = { kind: kind, added: 0, updated: 0, unchanged: 0, skipped: [], warnings: [] };
  var inList = {};
  p.rows.forEach(function (raw, idx) {
    var key = raw && typeof raw === 'object' && !Array.isArray(raw) && raw.room && raw.startDate ? String(raw.room).trim() + '|' + raw.startDate : '#' + (idx + 1);
    var c = horgaCleanTenant_(kind, raw);
    if (!c.ok) { res.skipped.push({ key: key, reason: c.reason }); return; }
    c.warns.forEach(function (w) { res.warnings.push({ key: c.id, reason: w }); });
    inList[c.id] = true;
    var old = existing[c.id], base = old ? horgaCopy_(old) : { id: c.id, room: c.room, startDate: c.startDate, inCurrentList: false };
    var row = horgaCopy_(base);
    Object.keys(c.patch).forEach(function (k) {
      if (kind === 'deposits' && k === 'name' && !horgaBlank_(row.name)) return;   // ชื่อจากไฟล์ผู้เช่าเป็นหลัก
      row[k] = c.patch[k];
    });
    if (kind === 'tenants') {
      row.inCurrentList = true;
      if (horgaBlank_(row.tenancyStatus)) row.tenancyStatus = 'เช่าอยู่';
    }
    cols.forEach(function (k) { if (!(k in row)) row[k] = ''; });
    if (!old) {
      row.importedAt = now; row.importedBy = by;
      existing[c.id] = insertRow_(sheet, row); res.added++;
    } else if (horgaSame_(old, row, cmpKeys)) {
      res.unchanged++;
    } else {
      row.importedAt = now; row.importedBy = by;
      existing[c.id] = updateRow_(sheet, old._row, row); res.updated++;
    }
  });
  if (kind === 'tenants') {
    res.leftList = 0;
    // มีแถวถูกข้าม (ตรวจไม่ผ่าน) = ไม่รู้ว่าห้องไหนยังอยู่จริง → ไม่ตั้ง inCurrentList=false ให้ใครเลย (กันห้องที่แถวเสียหลุดจากรายการปัจจุบัน)
    if (res.skipped.length) res.warnings.push({ key: '', reason: 'มีแถวที่ถูกข้าม จึงไม่อัปเดตรายการผู้เช่าปัจจุบัน (ห้องที่ไม่อยู่ในไฟล์ยังคงสถานะเดิม) — แก้ไฟล์แล้วนำเข้าใหม่' });
    else Object.keys(existing).forEach(function (id) {
      var r = existing[id];
      if (inList[id] || r.inCurrentList !== true) return;
      var row = horgaCopy_(r); row.inCurrentList = false; delete row._row;
      existing[id] = updateRow_(sheet, r._row, row); res.leftList++;
    });
  }
  logActivity_('นำเข้าข้อมูลจาก Horga', kind, 'เพิ่ม ' + res.added + ' · อัปเดต ' + res.updated + ' · ไม่เปลี่ยน ' + res.unchanged + ' · ข้าม ' + res.skipped.length);   // ไม่ใส่ชื่อ/เลขบัตรลงประวัติ
  return res;
}

function horgaCopy_(r) {
  var o = {};
  Object.keys(r).forEach(function (k) { if (k !== '_row') o[k] = r[k]; });
  return o;
}

/* ------------------------------------------------------------------ */
/*  เทียบผู้เช่ากับผังห้อง (ADMIN)                                         */
/* ------------------------------------------------------------------ */

function horgaCurrentByRoom_() {
  var cur = {};
  readRows_(SHEETS.HORGA_TENANTS).forEach(function (t) {
    if (t.inCurrentList !== true) return;
    var o = cur[t.room];
    if (!o || String(t.startDate) > String(o.startDate)) cur[t.room] = t;
  });
  return cur;
}

function horgaNorm_(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }
function horgaDigits_(s) { return String(s || '').replace(/\D/g, ''); }

function horgaRooms_() {
  requireBillHost_();
  var cur = horgaCurrentByRoom_();
  return readRows_(SHEETS.ROOMS).map(function (r) {
    var t = cur[String(r.room)];
    var out = { room: String(r.room), roomStatus: r.status, system: { tenant: r.tenant || '', phone: r.phone || '' }, horga: null, state: 'missing', nameSame: null, phoneSame: null };
    if (t) {
      out.horga = { name: t.name || '', phone: t.phone || '', startDate: t.startDate };
      out.nameSame = horgaNorm_(t.name) === horgaNorm_(r.tenant);
      out.phoneSame = horgaBlank_(t.phone) || horgaDigits_(t.phone) === horgaDigits_(r.phone);
      out.state = out.nameSame && out.phoneSame ? 'same' : 'different';
    }
    return out;
  });
}

/** อัปเดตเฉพาะ tenant + phone ของห้องนั้น (เบอร์ว่างใน Horga → คงเบอร์เดิม) ผ่าน updateRow_ เหมือน saveRoom_ (จดคิวซิงก์ให้เอง) */
function horgaApplyRoom_(p) {
  requireBillHost_();
  var room = horgaText_(p && p.room, 20);
  if (!room) throw new Error('ต้องระบุห้อง');
  var t = horgaCurrentByRoom_()[room];
  if (!t || horgaBlank_(t.name)) throw new Error('ห้อง ' + room + ' ไม่มีผู้เช่าปัจจุบันจาก Horga');
  var found = findRow_(SHEETS.ROOMS, room, 'room');
  if (!found) throw new Error('ไม่พบห้อง ' + room + ' ในทะเบียนห้อง');
  var next = Object.assign({}, found, { tenant: t.name, phone: horgaBlank_(t.phone) ? found.phone : t.phone, updatedAt: new Date() });
  logActivity_('แก้ไขข้อมูลห้อง', room, 'อัปเดตชื่อ/เบอร์จาก Horga');
  var saved = updateRow_(SHEETS.ROOMS, found._row, next);
  return { room: room, tenant: saved.tenant, phone: saved.phone };
}

/* ------------------------------------------------------------------ */
/*  อ่านประวัติ (ทุกบทบาทที่เข้าสู่ระบบ) · ปิดข้อมูลส่วนบุคคลที่เซิร์ฟเวอร์       */
/* ------------------------------------------------------------------ */

/** ชื่อต้น + อักษรแรกของนามสกุล + "…" · ชื่อคำเดียว → อักษรแรก + "…" */
function horgaMaskName_(name) {
  var parts = horgaNorm_(name).split(' ').filter(String);
  if (!parts.length) return '';
  if (parts.length === 1) return parts[0].charAt(0) + '…';
  return parts[0] + ' ' + parts[1].charAt(0) + '…';
}

/** '•••' + 4 ตัวท้าย · สั้นกว่า/เท่ากับ 4 ตัว → '•••' อย่างเดียว */
function horgaMaskDigits_(v) {
  var d = horgaDigits_(v);
  if (!d) return '';
  return d.length <= 4 ? '•••' : '•••' + d.slice(-4);
}

var HORGA_TENANT_MASKED_KEEP = ['id', 'room', 'startDate', 'endDate', 'contractMonths', 'tenancyStatus', 'inCurrentList',
  'depositSatang', 'depositDate', 'depositDocNo', 'depositPaidSatang', 'refundSatang', 'forfeitSatang', 'moveOutDate'];

function horgaViewTenants_(role) {
  requireBillHost_();
  var admin = role === ROLE.ADMIN;
  return readRows_(SHEETS.HORGA_TENANTS).map(function (r) {
    var o = {};
    if (admin) { Object.keys(r).forEach(function (k) { if (k !== '_row') o[k] = r[k]; }); return o; }
    HORGA_TENANT_MASKED_KEEP.forEach(function (k) { o[k] = r[k]; });
    o.name = horgaMaskName_(r.name);
    o.phone = horgaMaskDigits_(r.phone);
    o.idCard = horgaMaskDigits_(r.idCard);
    o.emergencyPhone = horgaMaskDigits_(r.emergencyPhone);
    return o;
  }).sort(function (a, b) { return a.room < b.room ? -1 : a.room > b.room ? 1 : (a.startDate < b.startDate ? 1 : -1); });
}

function horgaTypeLabel_(kind, prefix) {
  if (kind === 'invoice') return 'ค่าเช่ารายเดือน';
  return prefix === 'RC' ? 'ค่าเช่า' : prefix === 'RD' ? 'ค่าประกัน' : prefix;
}

/** ประวัติบัญชี Horga {type:'invoice'|'receipt', from, to, q} — สิทธิ์และการแสดงชื่อเหมือนรายการบิลในระบบ (ทุกบทบาทที่เข้าสู่ระบบ) */
function horgaViewDocs_(p) {
  requireBillHost_();
  p = p || {};
  var kind = p.type === 'receipt' ? 'receipt' : p.type === 'invoice' ? 'invoice' : '';
  if (!kind) throw new Error('ชนิดเอกสารต้องเป็น invoice หรือ receipt');
  var from = horgaBlank_(p.from) ? '' : String(p.from), to = horgaBlank_(p.to) ? '' : String(p.to);
  if ((from && !horgaIsDate_(from)) || (to && !horgaIsDate_(to))) throw new Error('วันที่ผิดรูปแบบ (YYYY-MM-DD)');
  var q = String(p.q || '').trim().toLowerCase();
  var rows = readRows_(kind === 'invoice' ? SHEETS.HORGA_INVOICES : SHEETS.HORGA_RECEIPTS).filter(function (r) {
    if (from && r.date < from) return false;
    if (to && r.date > to) return false;
    if (q && (String(r.docNo) + ' ' + r.room + ' ' + r.customer).toLowerCase().indexOf(q) < 0) return false;
    return true;
  }).map(function (r) {
    var prefix = horgaParseDoc_(r.docNo) ? horgaParseDoc_(r.docNo).prefix : '';
    return { docNo: r.docNo, date: r.date, month: r.month, room: r.room, customer: r.customer, type: horgaTypeLabel_(kind, prefix), prefix: prefix,
      lines: billInvParse_(r.lines, []), totalSatang: r.totalSatang, vatSatang: r.vatSatang, netSatang: r.netSatang,
      horgaStatus: r.horgaStatus, status: horgaDisplayStatus_(kind, r), imported: true };
  });
  rows.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : (a.docNo < b.docNo ? 1 : -1); });
  return { type: kind, rows: rows };
}

/* ------------------------------------------------------------------ */
/*  ต่อเข้ารายงาน 1g (billReportSources_)                                  */
/* ------------------------------------------------------------------ */

var HORGA_LINE_KEYS = { 'ค่าเช่าห้อง': 'rent', 'ค่าเช่าเฟอร์นิเจอร์': 'furniture', 'ค่าเฟอร์นิเจอร์': 'furniture',
  'ค่าไฟฟ้า': 'elec', 'ค่าน้ำ': 'water', 'ค่าน้ำประปา': 'water' };

/** เลขมิเตอร์ไฟจากไฟล์ → หน่วยที่ใช้ (ใช้เฉพาะเมื่อทั้งสองเลขเป็นตัวเลขและเลขล่าสุด ≥ เลขก่อน) · ไม่ได้ → null */
function horgaElecUnits_(prev, cur) {
  var a = horgaMeterNum_(prev), b = horgaMeterNum_(cur);
  return a !== null && b !== null && b >= a ? Math.round((b - a) * 100) / 100 : null;
}
function horgaMeterNum_(v) {
  var t = String(v === null || v === undefined ? '' : v).replace(/[\s,]/g, '');
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}

/**
 * ใบแจ้งหนี้ Horga ในรูปแถวบิลที่รายงาน 1g ใช้ (source:'horga') · ไม่นำ "แก้ไขบิล"
 * ไม่นับซ้ำ: ห้อง+เดือนที่ระบบใหม่มีบิล "ออกแล้ว" อยู่แล้ว → ใช้ของระบบใหม่ ทิ้งของ Horga (ร่าง/ยกเลิกไม่บัง)
 * horgaSettled = จ่ายแล้วตามสถานะที่แสดง (ชำระแล้ว (Horga) / จ่ายแล้ว (นำเข้า)) — บิล Horga ไม่มีรายการตัดเงิน จึงใช้ค่านี้แทนยอดรับ
 * รายการบิล: ชื่อ → key (ค่าเช่า/เฟอร์ฯ/ไฟ/น้ำ) · อื่น ๆ เป็นคอลัมน์ของตัวเอง key 'horga:<ชื่อ>' (ยอดติดลบรวมได้ถูกต้อง)
 */
function horgaReportInvoices_(newInvoices) {
  var taken = {};
  newInvoices.forEach(function (r) { if (r.status === 'ออกแล้ว') taken[r.room + '|' + r.month] = true; });
  var out = [];
  readRows_(SHEETS.HORGA_INVOICES).forEach(function (r) {
    if (String(r.horgaStatus).trim() === 'แก้ไขบิล' || taken[r.room + '|' + r.month]) return;
    var units = horgaElecUnits_(r.elecPrev, r.elecCur);
    var lines = billInvParse_(r.lines, []).map(function (l) {
      var key = HORGA_LINE_KEYS[l.label] || 'horga:' + l.label;
      var o = { key: key, kind: HORGA_LINE_KEYS[l.label] || 'other', label: l.label, satang: l.satang };
      if (key === 'elec' && units !== null) o.meter = { units: units };
      return o;
    });
    var st = horgaDisplayStatus_('invoice', r);
    out.push({ id: 'HORGA-' + r.docNo, status: 'ออกแล้ว', month: r.month, room: r.room, tenant: r.customer, docNo: r.docNo, issueDate: r.date,
      lines: JSON.stringify(lines), total: r.netSatang, source: 'horga', horgaStatus: st, horgaSettled: st === 'ชำระแล้ว (Horga)' || st === 'จ่ายแล้ว (นำเข้า)' });
  });
  return out;
}
