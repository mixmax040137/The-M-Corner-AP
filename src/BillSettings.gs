/**
 * BillSettings.gs — เก็บ/อ่าน/ตรวจสิทธิ์ ของ "ตั้งค่าบิล" (ตาราง Bill* อยู่บน Cloudflare อย่างเดียว)
 * สูตรคำนวณอยู่ที่ BillCalc.gs · ที่นี่ตรวจข้อมูลที่รับเข้า แล้วอ่าน/เขียนตาราง
 * ข้อมูลผิด → throw Error ภาษาไทยที่บอกชื่อช่อง (api() แปลงเป็น ok:false ให้)
 * ห้ามเขียนเลขบัญชี/พร้อมเพย์เต็มลงประวัติการแก้ไข
 */

var BILL_FILE_MAX_BYTES = 400 * 1024;
var BILL_FILE_MIME = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+\/]+={0,2})$/;
var BILL_MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
var BILL_TIER_METHOD = 'คิดตามจริง (แบบขั้นบันได)';
var BILL_FLAT_METHOD = 'เหมาจ่ายรายเดือน';
var BILL_HEAD_METHOD = 'เหมาจ่ายรายหัว';
var BILL_NO_METHOD = 'ไม่เก็บ';
var BILL_OCCUPIED = 'มีผู้เช่า';
var BILL_BUSINESS_TYPES = ['บุคคลธรรมดา', 'นิติบุคคล'];
var BILL_COPY_MODES = ['ต้นฉบับ+สำเนาใน 1 แผ่น', 'ต้นฉบับอย่างเดียว', 'ต้นฉบับและสำเนาแยกแผ่น'];
var BILL_EMAIL_RE = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
var BILL_QR_PROMPTPAY_AID = 'A000000677010111';
/** ช่องของ BillRooms ที่แก้ได้ทีละช่อง (patch) */
var BILL_ROOM_FIELDS = ['rentRoom', 'rentFurniture', 'elecMethod', 'elecRate', 'elecParams',
  'waterMethod', 'waterRate', 'waterParams', 'persons', 'accountId', 'lateFeeMode', 'note'];
/** ช่องตัวเลขในค่าตั้งเพิ่มเติม (elecParams/waterParams) */
var BILL_CFG_NUMBERS = ['rate', 'flat', 'perHead', 'minAmount', 'minUnits', 'minFlat'];

/** ใช้ได้เฉพาะบนระบบหลัก (Cloudflare) — ฝั่ง Apps Script ไม่สร้างตาราง Bill */
function requireBillHost_() {
  if (!onCloudflare_()) throw new Error('ตั้งค่าหอพักใช้ได้บนระบบหลัก (Cloudflare) เท่านั้น');
}

/* ------------------------------------------------------------------ */
/*  ตัวช่วยตรวจข้อมูล                                                   */
/* ------------------------------------------------------------------ */

function billColLabel_(sheet, key) {
  var cols = SCHEMA[sheet] || [];
  for (var i = 0; i < cols.length; i++) if (cols[i].key === key) return cols[i].label;
  return key;
}

function billHasKey_(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

/** ทศนิยมเกิน 2 ตำแหน่งหรือไม่ (เงิน/ราคาต่อหน่วยเก็บเป็นสตางค์ ไม่ปัดเศษให้เงียบ ๆ) */
function billOverTwoDec_(n) {
  return Math.abs(n * 100 - Math.round(n * 100)) > 1e-6;
}

/** ตัวเลขจำกัดค่า (ไม่ใช่ Infinity/NaN) → number · ไม่ใช่ → null */
function billFiniteNum_(v) {
  var n = toNumber_(v);
  return n === null || !isFinite(n) ? null : n;
}

/**
 * ตัวเลข ≥ min · ว่าง → emptyValue · ไม่ใช่ตัวเลข/อนันต์ → error ที่มีชื่อช่อง
 * maxDec: ไม่ระบุ = ทศนิยมได้ไม่เกิน 2 ตำแหน่ง (เงิน/ราคา) · null = ไม่จำกัด (จำนวนหน่วย)
 */
function billCleanNumber_(v, label, min, emptyValue, maxDec) {
  if (v === null || v === undefined || String(v).trim() === '') return emptyValue;
  var n = billFiniteNum_(v);
  if (n === null) throw new Error(label + ': ต้องเป็นตัวเลข');
  if (min !== null && n < min) throw new Error(label + ': ต้องไม่น้อยกว่า ' + min);
  if (maxDec !== null && billOverTwoDec_(n)) throw new Error(label + ': ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง');
  return n;
}

function billCleanText_(v, label, max, required) {
  var s = String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').replace(/^ | $/g, '');
  if (required && !s) throw new Error(label + ': กรุณาระบุ');
  if (s.length > max) throw new Error(label + ': ยาวเกินไป (ไม่เกิน ' + max + ' ตัวอักษร)');
  return s;
}

function billCleanBool_(v) {
  return v === true || String(v).toLowerCase() === 'true';
}

function billCleanOption_(v, options, label, emptyOk) {
  var s = String(v === null || v === undefined ? '' : v).trim();
  if (!s && emptyOk) return '';
  if (options.indexOf(s) < 0) throw new Error(label + ': ค่าที่เลือกไม่ถูกต้อง' + (s ? ' (' + s + ')' : ''));
  return s;
}

/** เลขผู้เสียภาษี/บัตรประชาชน 13 หลัก ตรวจตัวเลขท้าย (หลักที่ 13 = (11 − (Σ หลัก i × (14−i), i=1..12) mod 11) mod 10) */
function billTaxIdValid_(id) {
  var s = String(id === null || id === undefined ? '' : id);
  if (!/^\d{13}$/.test(s)) return false;
  var sum = 0;
  for (var i = 0; i < 12; i++) sum += Number(s.charAt(i)) * (13 - i);
  return (11 - (sum % 11)) % 10 === Number(s.charAt(12));
}

/** รูปส่วนตัว (บัตรประชาชน) รหัสขึ้นต้น PID- — เปิดได้เฉพาะ tenantDoc.* ของผู้ดูแล · ไม่ส่งลง Drive · ใช้เป็นรูปอื่นของบิลไม่ได้ */
function billBlobIsPrivate_(id) { return /^(PID|LSL)-/.test(String(id === null || id === undefined ? '' : id)); }   // LSL- = สลิปจาก LINE (เฟส 3e): ผู้แก้ไขขึ้นไปเปิดผ่าน billFile.get ได้ · ไม่ส่งลง Drive/ไฟล์ส่งออก · ไม่เปิดสาธารณะ

function billFileExists_(id) {
  if (billBlobIsPrivate_(id)) return false;
  return !!billBlobGet_(id);
}

function billCleanFileRef_(v, label) {
  var id = String(v === null || v === undefined ? '' : v).trim();
  if (id && !billFileExists_(id)) throw new Error(label + ': ไม่พบรูปที่อ้างถึง');
  return id;
}

function billLast4_(s) {
  s = String(s || '');
  return s.length > 4 ? s.slice(s.length - 4) : s;
}

function billMask_(s) {
  s = String(s || '');
  return s ? '•••• ' + billLast4_(s) : '';
}

/** แปลง JSON/Object → Object (ว่าง = null) */
function billParseJson_(v, label) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'object') return v;
  try { return JSON.parse(String(v)); }
  catch (e) { throw new Error(label + ': รูปแบบข้อมูลไม่ถูกต้อง'); }
}

/**
 * ตรวจขั้นบันได → คืนรายการที่จัดรูปแล้ว
 * kind 'util' = rate|flat · 'late' = daily|flat · from เป็นจำนวนเต็มเริ่ม 1 ต่อเนื่องไม่ซ้อนไม่เว้น
 * เฉพาะช่วงสุดท้ายที่ to = null ได้ · แต่ละช่วงมี rate/daily หรือ flat อย่างใดอย่างหนึ่ง ≥ 0
 */
function billCheckTiers_(tiers, label, kind) {
  if (tiers === null || tiers === undefined || tiers === '') return [];
  if (!Array.isArray(tiers)) throw new Error(label + ': ขั้นบันไดต้องเป็นรายการ');
  var per = kind === 'late' ? 'daily' : 'rate';
  var perLabel = kind === 'late' ? 'ค่าปรับต่อวัน' : 'ราคาต่อหน่วย';
  var out = [], prevTo = 0;
  for (var i = 0; i < tiers.length; i++) {
    var t = tiers[i], at = label + ' ช่วงที่ ' + (i + 1);
    if (!t || typeof t !== 'object') throw new Error(at + ': ข้อมูลไม่ถูกต้อง');
    var from = toNumber_(t.from);
    if (from === null || Math.floor(from) !== from || from < 1) throw new Error(at + ': "ตั้งแต่" ต้องเป็นจำนวนเต็มตั้งแต่ 1');
    if (from !== prevTo + 1) {
      throw new Error(at + ': "ตั้งแต่" ต้องเป็น ' + (prevTo + 1) + (i === 0 ? ' (ช่วงแรกเริ่มที่ 1)' : ' ต่อจากช่วงก่อนหน้าไม่เว้นไม่ซ้อน'));
    }
    var to = null;
    if (t.to !== null && t.to !== undefined && String(t.to).trim() !== '') {
      to = toNumber_(t.to);
      if (to === null || Math.floor(to) !== to || to < from) throw new Error(at + ': "ถึง" ต้องเป็นจำนวนเต็มไม่น้อยกว่า "ตั้งแต่"');
    } else if (i < tiers.length - 1) {
      throw new Error(at + ': เฉพาะช่วงสุดท้ายเท่านั้นที่ไม่ใส่ "ถึง" ได้');
    }
    var hasPer = t[per] !== null && t[per] !== undefined && String(t[per]).trim() !== '';
    var hasFlat = t.flat !== null && t.flat !== undefined && String(t.flat).trim() !== '';
    if (hasPer === hasFlat) throw new Error(at + ': ต้องใส่ ' + perLabel + ' หรือ ยอดเหมา อย่างใดอย่างหนึ่งเท่านั้น');
    var val = billFiniteNum_(hasPer ? t[per] : t.flat);
    if (val === null || val < 0) throw new Error(at + ': ' + (hasPer ? perLabel : 'ยอดเหมา') + ' ต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
    if (billOverTwoDec_(val)) throw new Error(at + ': ' + (hasPer ? perLabel : 'ยอดเหมา') + ' ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง');
    var rec = { from: from, to: to };
    rec[hasPer ? per : 'flat'] = val;
    out.push(rec);
    prevTo = to === null ? from : to;
  }
  return out;
}

/** ค่าตั้งเพิ่มเติมค่าน้ำ/ไฟ → Object ที่จัดรูปแล้ว (เก็บเป็น JSON) */
function billCleanUtilCfg_(raw, label, allowBillRate) {
  var obj = billParseJson_(raw, label);
  if (obj === null) return {};
  if (typeof obj !== 'object' || Array.isArray(obj)) throw new Error(label + ': รูปแบบข้อมูลไม่ถูกต้อง');
  var out = {}, keys = BILL_CFG_NUMBERS.slice();
  if (allowBillRate) keys.push('billRate');
  keys.forEach(function (k) {
    if (!billHasKey_(obj, k)) return;
    var n = billCleanNumber_(obj[k], label + ' (' + k + ')', 0, null);
    if (n !== null) out[k] = n;
  });
  if (billHasKey_(obj, 'tiers')) out.tiers = billCheckTiers_(obj.tiers, label, 'util');
  return out;
}

/** ค่าตั้งของห้องหนึ่งฝั่ง ('elec'|'water') → cfg สำหรับ billUtilityCharge_ */
function billRoomCfg_(row, side) {
  var cfg = {}, params = {};
  try { params = billParseJson_(row[side + 'Params'], '') || {}; } catch (e) { params = {}; }
  Object.keys(params).forEach(function (k) { cfg[k] = params[k]; });
  var rate = row[side + 'Rate'];
  if (rate !== null && rate !== undefined && rate !== '') cfg.rate = rate;
  var method = row[side + 'Method'];
  // เหมาจ่าย: ยอดอยู่ในค่าตั้งเพิ่มเติม ถ้าไม่ได้ใส่ ใช้ช่องอัตราแทน
  if (method === BILL_FLAT_METHOD && !billHas_(cfg.flat) && billHas_(rate)) cfg.flat = rate;
  if (method === BILL_HEAD_METHOD && !billHas_(cfg.perHead) && billHas_(rate)) cfg.perHead = rate;
  return cfg;
}

/* ------------------------------------------------------------------ */
/*  อ่านทั้งหมด                                                         */
/* ------------------------------------------------------------------ */

function billSettingMap_() {
  var map = {};
  readRows_(SHEETS.SETTINGS).forEach(function (r) { map[String(r.key)] = String(r.value === null || r.value === undefined ? '' : r.value); });
  return map;
}

/** ค่าตั้งระดับหอพักที่แก้ในหน้าตั้งค่าหอพัก: ขึ้นต้น bill_ + ค่าเตือนสัญญาใกล้หมด (เฟส 2a) */
function billBuildingKey_(key) {
  key = String(key);
  return key.indexOf('bill_') === 0 || key === 'tenancy_expiry_warn_days' || key === 'room_asset_items' || key === 'room_asset_prices';
}

/** ค่าทั้งตึก: ค่าในตารางตั้งค่าถ้ามี ไม่งั้นค่าเริ่มต้นจาก DEFAULT_SETTINGS */
function billBuildingValues_() {
  var map = billSettingMap_(), out = {};
  DEFAULT_SETTINGS.forEach(function (d) {
    if (!billBuildingKey_(d.key)) return;
    out[d.key] = billHasKey_(map, d.key) ? map[d.key] : String(d.value);
  });
  return out;
}

/** ค่าทั้งตึก — ผู้ดูอย่างเดียวเห็นเลขผู้เสียภาษี 4 ตัวท้ายเท่านั้น */
function billBuildingForRole_(canEdit) {
  var b = billBuildingValues_();
  if (!canEdit) b.bill_tax_id = billMask_(b.bill_tax_id);
  return b;
}

function billRoomView_(roomRow, billRow) {
  var has = !!billRow;
  var base = billRow || {};
  var out = { room: roomRow.room, floor: roomRow.floor, status: roomRow.status, rent: roomRow.rent === undefined ? null : roomRow.rent };
  BILL_ROOM_FIELDS.forEach(function (k) { out[k] = has ? base[k] : null; });
  if (!has) {
    out.rentRoom = roomRow.rent === null || roomRow.rent === undefined ? 0 : roomRow.rent;
    out.rentFurniture = 0;
    ['elecMethod', 'waterMethod', 'elecParams', 'waterParams', 'accountId', 'lateFeeMode', 'note'].forEach(function (k) { out[k] = ''; });
  }
  out.persons = has ? base.persons : null;
  out.updatedAt = has ? base.updatedAt : '';
  out.hasRow = has;
  var sum = Math.round((billNum_(out.rentRoom) + billNum_(out.rentFurniture)) * 100);
  out.rentMismatch = has && sum !== Math.round(billNum_(roomRow.rent) * 100);
  return out;
}

function billSettingsAll_(role) {
  requireBillHost_();
  var canEdit = roleRank_(role) >= roleRank_(ROLE.EDITOR);
  var billRows = {};
  readRows_(SHEETS.BILL_ROOMS).forEach(function (r) { billRows[String(r.room)] = r; });
  var rooms = readRows_(SHEETS.ROOMS).map(function (r) { return billRoomView_(r, billRows[String(r.room)]); });

  var services = readRows_(SHEETS.BILL_SERVICES).map(function (s) {
    var list = [];
    try { list = billParseJson_(s.parts, '') || []; } catch (e) { list = []; }
    s.partsList = Array.isArray(list) ? list : [];
    return s;
  }).sort(function (a, b) { return billNum_(a.order) - billNum_(b.order); });

  var accounts = readRows_(SHEETS.BILL_ACCOUNTS).map(function (a) {
    if (!canEdit) { a.accountNo = billMask_(a.accountNo); a.promptpayId = billMask_(a.promptpayId); a.qrImage = ''; }
    return a;
  }).sort(function (a, b) { return billNum_(a.order) - billNum_(b.order); });

  var utils = readRows_(SHEETS.BILL_UTILITIES);
  var months = {};
  utils.forEach(function (u) { months[String(u.month)] = true; });
  var keep = Object.keys(months).sort().reverse().slice(0, 12);
  utils = utils.filter(function (u) { return keep.indexOf(String(u.month)) >= 0; })
    .sort(function (a, b) { return String(b.month).localeCompare(String(a.month)); });

  return {
    building: billBuildingForRole_(canEdit),
    rooms: rooms,
    services: services,
    roomServices: readRows_(SHEETS.BILL_ROOM_SERVICES),
    accounts: accounts,
    utilities: utils,
    methods: BILL_UTIL_METHODS.slice(),
    lateModes: BILL_LATE_MODES.slice(),
    roundModes: BILL_ROUND_MODES.slice(),
    businessTypes: BILL_BUSINESS_TYPES.slice(),
    copyModes: BILL_COPY_MODES.slice(),
    serviceKinds: fieldOptions_(SHEETS.BILL_SERVICES, 'kind'),
    serviceCalcs: fieldOptions_(SHEETS.BILL_SERVICES, 'calc'),
    serviceTaxTags: fieldOptions_(SHEETS.BILL_SERVICES, 'taxTag'),
    promptpayTypes: fieldOptions_(SHEETS.BILL_ACCOUNTS, 'promptpayType'),   // ตัวสุดท้าย = "ไม่มี"
    utilityKinds: fieldOptions_(SHEETS.BILL_UTILITIES, 'kind'),
    canEdit: canEdit
  };
}

/* ------------------------------------------------------------------ */
/*  ค่าทั้งตึก                                                          */
/* ------------------------------------------------------------------ */

function billCleanBuildingValue_(key, raw) {
  var label = settingMeta_(key).label;
  if (key.indexOf('bill_line_tpl_') === 0) return lineCleanTemplate_(raw, label);   // ข้อความ LINE: เก็บการขึ้นบรรทัดใหม่ไว้ (ยาวสุด 5000)
  var v = String(raw === null || raw === undefined ? '' : raw).trim();
  var n;
  if (key.indexOf('bill_line_') === 0) { var lv = lineCleanSetting_(key, v, label); if (lv !== null) return lv; }
  switch (key) {
    case 'bill_issue_day':
    case 'bill_due_day':
      n = toNumber_(v);
      if (n === null || Math.floor(n) !== n || n < 1 || n > 31) throw new Error(label + ': ต้องเป็นวันที่ 1–31');
      return String(n);
    case 'bill_late_interest':
      n = billFiniteNum_(v);
      if (n === null || n < 0 || n > 15) throw new Error(label + ': ต้องอยู่ระหว่าง 0–15');
      if (billOverTwoDec_(n)) throw new Error(label + ': ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง');
      return String(n);
    case 'bill_late_daily':
    case 'bill_late_cap':
      n = billFiniteNum_(v);
      if (n === null || n < 0) throw new Error(label + ': ต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
      if (billOverTwoDec_(n)) throw new Error(label + ': ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง');
      return String(n);
    case 'bill_vat_threshold':
      n = billFiniteNum_(v);
      if (n === null || n < 0) throw new Error(label + ': ต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
      if (billOverTwoDec_(n)) throw new Error(label + ': ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง');
      return String(n);
    case 'bill_meter_spike_pct':
    case 'bill_meter_spike_min':
    case 'bill_meter_vacant_max':
      n = billFiniteNum_(v);
      if (n === null || n < 0) throw new Error(label + ': ต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
      if (billOverTwoDec_(n)) throw new Error(label + ': ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง');
      return String(n);
    case 'tenancy_expiry_warn_days':
      n = toNumber_(v);
      if (n === null || Math.floor(n) !== n || n < 0 || n > 365) throw new Error(label + ': ต้องเป็นจำนวนวันเต็ม 0–365');
      return String(n);
    case 'bill_inv_horga_last':
      if (v && !BILL_INV_NO_RE.test(v)) throw new Error(label + ': ต้องเป็นรูปแบบ INV + ปี 4 หลัก + เดือน 01–12 + ลำดับ 6 หลัก เช่น INV202612000005');
      return v;
    case 'bill_rc_horga_last':
      if (v && !BILL_RC_NO_RE.test(v)) throw new Error(label + ': ต้องเป็นรูปแบบ RC + ปี 4 หลัก + เดือน 01–12 + ลำดับ 6 หลัก เช่น RC202612000005');
      return v;
    case 'room_asset_items':
      var assets = roomCondCleanLabels_(v);
      if (!assets.length) throw new Error(label + ': ต้องมีอย่างน้อย 1 รายการ');
      return JSON.stringify(assets);
    case 'bill_ri_horga_last':
      if (v && !/^RI\d{4}(0[1-9]|1[0-2])\d{6}$/.test(v)) throw new Error(label + ': ต้องเป็นรูปแบบ RI + ปี 4 หลัก + เดือน 01–12 + ลำดับ 6 หลัก เช่น RI202612000005');
      return v;
    case 'bill_ro_horga_last':
      if (v && !/^RO\d{4}(0[1-9]|1[0-2])\d{6}$/.test(v)) throw new Error(label + ': ต้องเป็นรูปแบบ RO + ปี 4 หลัก + เดือน 01–12 + ลำดับ 6 หลัก เช่น RO202612000005');
      return v;
    case 'bill_moveout_items':
      return JSON.stringify(moveOutCleanItems_(v, label));
    case 'room_asset_prices':
      return JSON.stringify(moveOutCleanPrices_(v, label));
    case 'bill_rb_horga_last':
      if (v && !/^RB\d{4}(0[1-9]|1[0-2])\d{6}$/.test(v)) throw new Error(label + ': ต้องเป็นรูปแบบ RB + ปี 4 หลัก + เดือน 01–12 + ลำดับ 6 หลัก เช่น RB202612000005');
      return v;
    case 'bill_booking_fee_default':
      if (v === '') return '';
      n = billFiniteNum_(v);
      if (n === null || n < 0) throw new Error(label + ': ต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป (หรือเว้นว่าง)');
      if (billOverTwoDec_(n)) throw new Error(label + ': ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง');
      if (n > BILL_INV_EXTRA_MAX_BAHT) throw new Error(label + ': สูงเกินไป (ไม่เกิน ' + BILL_INV_EXTRA_MAX_BAHT + ' บาท)');
      return n === 0 ? '' : String(n);
    case 'bill_booking_channels':
      return JSON.stringify(bookingCleanChannels_(v));
    case 'bill_rd_horga_last':
      if (v && !/^RD\d{4}(0[1-9]|1[0-2])\d{6}$/.test(v)) throw new Error(label + ': ต้องเป็นรูปแบบ RD + ปี 4 หลัก + เดือน 01–12 + ลำดับ 6 หลัก เช่น RD202612000005');
      return v;
    case 'bill_round_total':
      return billCleanOption_(v, BILL_ROUND_MODES, label, false);
    case 'bill_late_mode':
      return billCleanOption_(v, BILL_LATE_MODES, label, false);
    case 'bill_business_type':
      return billCleanOption_(v, BILL_BUSINESS_TYPES, label, false);
    case 'bill_copy_mode':
      return billCleanOption_(v, BILL_COPY_MODES, label, false);
    case 'bill_tax_id':
      v = v.replace(/[\s-]/g, '');
      if (v && !billTaxIdValid_(v)) throw new Error(label + ': ต้องเป็นเลข 13 หลักและตัวเลขตรวจสอบต้องถูกต้อง');
      return v;
    case 'bill_email':
      if (v && !BILL_EMAIL_RE.test(v)) throw new Error(label + ': รูปแบบอีเมลไม่ถูกต้อง');
      return billCleanText_(v, label, 500, false);
    case 'bill_late_tiers':
      return JSON.stringify(billCheckTiers_(billParseJson_(v, label), label, 'late'));
    case 'bill_logo':
    case 'bill_signature':
      return billCleanFileRef_(v, label);
    default:
      return billCleanText_(v, label, 500, false);
  }
}

function saveBillBuilding_(values) {
  requireBillHost_();
  values = values || {};
  var known = {};
  DEFAULT_SETTINGS.forEach(function (d) { if (billBuildingKey_(d.key)) known[d.key] = true; });
  var clean = {};
  Object.keys(values).forEach(function (k) {
    if (!known[k]) throw new Error('ไม่รู้จักค่าตั้งบิล: ' + k);
    clean[k] = billCleanBuildingValue_(k, values[k]);
  });
  var current = billBuildingValues_(), changed = [];
  Object.keys(clean).forEach(function (k) {
    if (String(current[k]) === clean[k]) return;
    setSetting_(k, clean[k]);
    changed.push(settingMeta_(k).label);
  });
  // ไม่ใส่ค่าลงประวัติ (มีเลขผู้เสียภาษี/ที่อยู่) — ใส่เฉพาะชื่อช่องที่เปลี่ยน
  if (changed.length) logActivity_('แก้ไขค่าตั้งบิล', changed.join(', '), '');
  return { saved: changed.length };
}

/* ------------------------------------------------------------------ */
/*  ค่าเช่า/วิธีคิดน้ำ-ไฟรายห้อง                                          */
/* ------------------------------------------------------------------ */

function billCleanRoomPatch_(patch) {
  patch = patch || {};
  var out = {};
  Object.keys(patch).forEach(function (k) {
    if (BILL_ROOM_FIELDS.indexOf(k) < 0) throw new Error('ไม่รู้จักช่อง: ' + k);
    var v = patch[k], label = billColLabel_(SHEETS.BILL_ROOMS, k);
    switch (k) {
      case 'rentRoom':
      case 'rentFurniture':
        if (v === null || v === undefined || String(v).trim() === '') throw new Error(label + ': กรุณากรอกตัวเลข (ไม่ใช้ค่าว่าง)');
        out[k] = billCleanNumber_(v, label, 0, 0); break;
      case 'elecRate':
      case 'waterRate':
        out[k] = billCleanNumber_(v, label, 0, null); break;
      case 'persons':
        out[k] = billCleanNumber_(v, label, 0, null);
        if (out[k] !== null && Math.floor(out[k]) !== out[k]) throw new Error(label + ': ต้องเป็นจำนวนเต็ม');
        break;
      case 'elecMethod':
      case 'waterMethod':
        out[k] = billCleanOption_(v, BILL_UTIL_METHODS, label, false); break;
      case 'elecParams':
      case 'waterParams':
        out[k] = JSON.stringify(billCleanUtilCfg_(v, label, false)); break;
      case 'accountId':
        out[k] = String(v === null || v === undefined ? '' : v).trim();
        if (out[k] && !findRow_(SHEETS.BILL_ACCOUNTS, out[k])) throw new Error(label + ': ไม่พบบัญชีธนาคารนี้');
        break;
      case 'lateFeeMode':
        out[k] = billCleanOption_(v, BILL_LATE_MODES, label, true); break;
      default:
        out[k] = billCleanText_(v, label, 500, false);
    }
  });
  return out;
}

/** ตรวจรายชื่อห้องกับทะเบียนห้อง → [{room, row}] */
function billResolveRooms_(rooms) {
  if (!Array.isArray(rooms) || !rooms.length) throw new Error('ห้อง: กรุณาเลือกอย่างน้อย 1 ห้อง');
  var byRoom = {};
  readRows_(SHEETS.ROOMS).forEach(function (r) { byRoom[String(r.room)] = r; });
  var seen = {}, out = [];
  rooms.forEach(function (r) {
    var key = String(r);
    if (!byRoom[key]) throw new Error('ห้อง: ไม่พบห้อง ' + key + ' ในทะเบียนห้อง');
    if (seen[key]) return;
    seen[key] = true;
    out.push(byRoom[key]);
  });
  return out;
}

function saveBillRooms_(p) {
  requireBillHost_();
  p = p || {};
  var targets = billResolveRooms_(p.rooms);
  var patch = billCleanRoomPatch_(p.patch);
  var keys = Object.keys(patch);
  if (!keys.length) throw new Error('ไม่มีช่องที่จะบันทึก');
  var existing = {};
  readRows_(SHEETS.BILL_ROOMS).forEach(function (r) { existing[String(r.room)] = r; });

  // ตรวจทุกห้องก่อนเขียนจริง
  var plan = targets.map(function (roomRow) {
    var found = existing[String(roomRow.room)] || null;
    var base = found ? Object.assign({}, found) : {
      room: roomRow.room,
      rentRoom: roomRow.rent === null || roomRow.rent === undefined ? 0 : roomRow.rent,
      rentFurniture: 0
    };
    var merged = Object.assign(base, patch);
    ['elec', 'water'].forEach(function (side) {
      if (merged[side + 'Method'] !== BILL_TIER_METHOD) return;
      if (!billHas_(patch[side + 'Method']) && !billHas_(patch[side + 'Params'])) return;
      var cfg = billCleanUtilCfg_(merged[side + 'Params'], billColLabel_(SHEETS.BILL_ROOMS, side + 'Params'), false);
      if (!cfg.tiers || !cfg.tiers.length) {
        throw new Error(billColLabel_(SHEETS.BILL_ROOMS, side + 'Params') + ': วิธีขั้นบันไดต้องมีอย่างน้อย 1 ช่วง (ห้อง ' + roomRow.room + ')');
      }
    });
    merged.updatedAt = new Date();
    return { roomRow: roomRow, found: found, merged: merged };
  });

  var rentChanged = billHasKey_(patch, 'rentRoom') || billHasKey_(patch, 'rentFurniture');
  var result = [];
  plan.forEach(function (it) {
    var saved = it.found ? updateRow_(SHEETS.BILL_ROOMS, it.found._row, it.merged) : insertRow_(SHEETS.BILL_ROOMS, it.merged);
    var roomRow = it.roomRow;
    if (rentChanged) {
      var total = round2_(billNum_(saved.rentRoom) + billNum_(saved.rentFurniture));
      var fresh = findRow_(SHEETS.ROOMS, roomRow.room, 'room');
      updateRow_(SHEETS.ROOMS, fresh._row, Object.assign({}, fresh, { rent: total, updatedAt: new Date() }));
      roomRow = findRow_(SHEETS.ROOMS, roomRow.room, 'room');
    }
    result.push(billRoomView_(roomRow, saved));
  });

  var labels = keys.map(function (k) { return billColLabel_(SHEETS.BILL_ROOMS, k); });
  logActivity_('แก้ไขค่าตั้งบิลรายห้อง', targets.map(function (r) { return r.room; }).join(','), labels.join(', '));
  return { rooms: result };
}

/* ------------------------------------------------------------------ */
/*  ค่าบริการ/ส่วนลด                                                    */
/* ------------------------------------------------------------------ */

function billCleanParts_(raw, label) {
  var list = billParseJson_(raw, label);
  if (list === null) return [];
  if (!Array.isArray(list)) throw new Error(label + ': ต้องเป็นรายการ');
  return list.map(function (it, i) {
    var at = label + ' รายการที่ ' + (i + 1);
    if (!it || typeof it !== 'object') throw new Error(at + ': ข้อมูลไม่ถูกต้อง');
    return {
      name: billCleanText_(it.name, at + ' ชื่อ', 80, true),
      amount: billCleanNumber_(it.amount, at + ' จำนวนเงิน', 0, 0),
      isWater: billCleanBool_(it.isWater)
    };
  });
}

function billPick_(rec, found, key) {
  if (billHasKey_(rec, key)) return rec[key];
  return found ? found[key] : undefined;
}

function saveBillService_(rec) {
  requireBillHost_();
  rec = rec || {};
  var found = rec.id ? findRow_(SHEETS.BILL_SERVICES, rec.id) : null;
  if (rec.id && !found) throw new Error('ไม่พบค่าบริการ: ' + rec.id);
  var S = SHEETS.BILL_SERVICES;
  var opt = function (key) { return fieldOptions_(S, key); };
  var kindV = billPick_(rec, found, 'kind'), calcV = billPick_(rec, found, 'calc'), tagV = billPick_(rec, found, 'taxTag');
  var obj = {
    id: found ? found.id : uid_('SVC'),
    name: billCleanText_(billPick_(rec, found, 'name'), billColLabel_(S, 'name'), 80, true),
    kind: billCleanOption_(kindV === undefined || kindV === '' ? opt('kind')[0] : kindV, opt('kind'), billColLabel_(S, 'kind'), false),
    calc: billCleanOption_(calcV === undefined || calcV === '' ? opt('calc')[0] : calcV, opt('calc'), billColLabel_(S, 'calc'), false),
    parts: JSON.stringify(billCleanParts_(billPick_(rec, found, 'parts'), billColLabel_(S, 'parts'))),
    taxTag: billCleanOption_(tagV === undefined || tagV === '' ? opt('taxTag')[0] : tagV, opt('taxTag'), billColLabel_(S, 'taxTag'), false),
    active: billHasKey_(rec, 'active') ? billCleanBool_(rec.active) : (found ? found.active : true),
    note: billCleanText_(billPick_(rec, found, 'note'), billColLabel_(S, 'note'), 500, false),
    updatedAt: new Date()
  };
  var order = billPick_(rec, found, 'order');
  if (order === undefined || order === null || order === '') {
    var max = 0;
    readRows_(S).forEach(function (r) { if (billNum_(r.order) > max) max = billNum_(r.order); });
    order = found ? found.order : max + 1;
  }
  obj.order = billCleanNumber_(order, billColLabel_(S, 'order'), 0, 0);
  var saved = found ? updateRow_(S, found._row, obj) : insertRow_(S, obj);
  logActivity_(found ? 'แก้ไขค่าบริการบิล' : 'เพิ่มค่าบริการบิล', saved.id, saved.name);
  return saved;
}

function deleteBillService_(id) {
  requireBillHost_();
  var found = findRow_(SHEETS.BILL_SERVICES, id);
  if (!found) throw new Error('ไม่พบค่าบริการ: ' + id);
  var links = readRows_(SHEETS.BILL_ROOM_SERVICES).filter(function (r) { return String(r.serviceId) === String(id); });
  links.sort(function (a, b) { return b._row - a._row; });      // ลบจากล่างขึ้นบน เลขแถวไม่เลื่อน
  links.forEach(function (r) { deleteRow_(SHEETS.BILL_ROOM_SERVICES, r._row, r); });
  deleteRow_(SHEETS.BILL_SERVICES, found._row, found);
  logActivity_('ลบค่าบริการบิล', id, found.name);
  return { id: id, removedRooms: links.length };
}

function saveBillRoomServices_(p) {
  requireBillHost_();
  p = p || {};
  var service = findRow_(SHEETS.BILL_SERVICES, p.serviceId);
  if (!service) throw new Error('รหัสค่าบริการ: ไม่พบค่าบริการ ' + (p.serviceId || ''));
  var targets = billResolveRooms_(p.rooms);
  var remove = p.amount === null;
  var amount = 0;
  if (!remove) {
    if (p.amount === undefined || String(p.amount).trim() === '') throw new Error('จำนวนเงิน: กรุณาระบุ (หรือ null เพื่อเอาออก)');
    amount = billCleanNumber_(p.amount, billColLabel_(SHEETS.BILL_ROOM_SERVICES, 'amount'), 0, 0);
  }
  targets.forEach(function (roomRow) {
    var id = roomRow.room + '|' + service.id;
    var found = findRow_(SHEETS.BILL_ROOM_SERVICES, id);     // อ่านใหม่ทุกห้อง — ลบแล้วเลขแถวเลื่อน
    if (remove) {
      if (found) deleteRow_(SHEETS.BILL_ROOM_SERVICES, found._row, found);
      return;
    }
    var obj = { id: id, room: roomRow.room, serviceId: service.id, amount: amount, updatedAt: new Date() };
    if (found) updateRow_(SHEETS.BILL_ROOM_SERVICES, found._row, obj);
    else insertRow_(SHEETS.BILL_ROOM_SERVICES, obj);
  });
  logActivity_(remove ? 'เอาค่าบริการออกจากห้อง' : 'ตั้งยอดค่าบริการรายห้อง', service.name,
    targets.map(function (r) { return r.room; }).join(',') + (remove ? '' : ' = ' + amount));
  return { count: targets.length };
}

/* ------------------------------------------------------------------ */
/*  บัญชีรับเงิน                                                        */
/* ------------------------------------------------------------------ */

function billDigits_(v) { return String(v === null || v === undefined ? '' : v).replace(/[\s\-]/g, ''); }

function saveBillAccount_(rec) {
  requireBillHost_();
  rec = rec || {};
  var A = SHEETS.BILL_ACCOUNTS;
  var found = rec.id ? findRow_(A, rec.id) : null;
  if (rec.id && !found) throw new Error('ไม่พบบัญชีธนาคาร: ' + rec.id);
  var types = fieldOptions_(A, 'promptpayType');
  var typeV = billPick_(rec, found, 'promptpayType');
  var noV = billPick_(rec, found, 'accountNo'), ppV = billPick_(rec, found, 'promptpayId');
  // หน้าเว็บโชว์เลขที่ปิดบังไว้ (•••• 1234) — ส่งกลับมาทั้งอย่างนั้น = ไม่แก้ ใช้ค่าเดิม
  if (found && String(noV).charAt(0) === '•') noV = found.accountNo;
  if (found && String(ppV).charAt(0) === '•') ppV = found.promptpayId;
  var accountNo = billDigits_(noV), ppId = billDigits_(ppV);
  if (accountNo && !/^\d{6,20}$/.test(accountNo)) throw new Error(billColLabel_(A, 'accountNo') + ': ต้องเป็นตัวเลข 6–20 หลัก');
  var type = billCleanOption_(typeV === undefined || typeV === '' ? types[types.length - 1] : typeV, types, billColLabel_(A, 'promptpayType'), false);
  if (type === types[types.length - 1]) ppId = '';
  else if (!/^\d{9,15}$/.test(ppId)) throw new Error(billColLabel_(A, 'promptpayId') + ': ต้องเป็นตัวเลข 9–15 หลัก');
  var bank = billCleanText_(billPick_(rec, found, 'bank'), billColLabel_(A, 'bank'), 60, true);
  var obj = {
    id: found ? found.id : uid_('ACC'),
    bank: bank,
    branch: billCleanText_(billPick_(rec, found, 'branch'), billColLabel_(A, 'branch'), 60, false),
    accountName: billCleanText_(billPick_(rec, found, 'accountName'), billColLabel_(A, 'accountName'), 120, true),
    accountNo: accountNo,
    promptpayType: type,
    promptpayId: ppId,
    qrImage: billCleanFileRef_(billPick_(rec, found, 'qrImage'), billColLabel_(A, 'qrImage')),
    qrKind: billCleanText_(billPick_(rec, found, 'qrKind'), billColLabel_(A, 'qrKind'), 40, false),
    hideFromTenant: billCleanBool_(billPick_(rec, found, 'hideFromTenant')),
    isDefault: billCleanBool_(billPick_(rec, found, 'isDefault')),
    note: billCleanText_(billPick_(rec, found, 'note'), billColLabel_(A, 'note'), 500, false),
    updatedAt: new Date()
  };
  var order = billPick_(rec, found, 'order');
  if (order === undefined || order === null || order === '') {
    var max = 0;
    readRows_(A).forEach(function (r) { if (billNum_(r.order) > max) max = billNum_(r.order); });
    order = found ? found.order : max + 1;
  }
  obj.order = billCleanNumber_(order, billColLabel_(A, 'order'), 0, 0);
  var saved = found ? updateRow_(A, found._row, obj) : insertRow_(A, obj);
  if (saved.isDefault) {       // มีบัญชีหลักได้บัญชีเดียว
    readRows_(A).forEach(function (r) {
      if (String(r.id) !== String(saved.id) && r.isDefault) updateRow_(A, r._row, Object.assign({}, r, { isDefault: false, updatedAt: new Date() }));
    });
  }
  logActivity_(found ? 'แก้ไขบัญชีรับเงิน' : 'เพิ่มบัญชีรับเงิน', saved.id, saved.bank + ' ลงท้าย ' + billLast4_(saved.accountNo));
  return saved;
}

function deleteBillAccount_(id) {
  requireBillHost_();
  var found = findRow_(SHEETS.BILL_ACCOUNTS, id);
  if (!found) throw new Error('ไม่พบบัญชีธนาคาร: ' + id);
  var used = readRows_(SHEETS.BILL_ROOMS).filter(function (r) { return String(r.accountId) === String(id); })
    .map(function (r) { return r.room; });
  if (used.length) throw new Error('ลบบัญชีนี้ไม่ได้ ยังผูกกับห้อง ' + used.join(', ') + ' — ย้ายห้องไปบัญชีอื่นก่อน');
  deleteRow_(SHEETS.BILL_ACCOUNTS, found._row, found);
  logActivity_('ลบบัญชีรับเงิน', id, found.bank + ' ลงท้าย ' + billLast4_(found.accountNo));
  return true;
}

/* ------------------------------------------------------------------ */
/*  บิลการไฟฟ้า-ประปา                                                   */
/* ------------------------------------------------------------------ */

function saveBillUtility_(rec) {
  requireBillHost_();
  rec = rec || {};
  var U = SHEETS.BILL_UTILITIES;
  var found = rec.id ? findRow_(U, rec.id) : null;
  if (rec.id && !found) throw new Error('ไม่พบบิลการไฟฟ้า/ประปา: ' + rec.id);
  var month = String(billPick_(rec, found, 'month') || '').trim();
  if (!BILL_MONTH_RE.test(month)) throw new Error(billColLabel_(U, 'month') + ': ต้องเป็นรูปแบบ YYYY-MM เช่น 2026-11');
  var units = billCleanNumber_(billPick_(rec, found, 'units'), billColLabel_(U, 'units'), 0, null, null);
  if (units === null || units <= 0) throw new Error(billColLabel_(U, 'units') + ': ต้องมากกว่า 0');
  var total = billCleanNumber_(billPick_(rec, found, 'total'), billColLabel_(U, 'total'), 0, null);
  if (total === null) throw new Error(billColLabel_(U, 'total') + ': กรุณาระบุตัวเลข');
  var from = cleanDate_(billPick_(rec, found, 'periodFrom'), billColLabel_(U, 'periodFrom'), false);
  var to = cleanDate_(billPick_(rec, found, 'periodTo'), billColLabel_(U, 'periodTo'), false);
  if (from && to && from > to) throw new Error(billColLabel_(U, 'periodTo') + ': ต้องไม่ก่อนวันเริ่มรอบบิล');
  var obj = {
    id: found ? found.id : uid_('UTL'),
    month: month,
    kind: billCleanOption_(billPick_(rec, found, 'kind'), fieldOptions_(U, 'kind'), billColLabel_(U, 'kind'), false),
    meter: billCleanText_(billPick_(rec, found, 'meter'), billColLabel_(U, 'meter'), 80, false),
    total: total,
    units: units,
    periodFrom: from,
    periodTo: to,
    tariffType: billCleanText_(billPick_(rec, found, 'tariffType'), billColLabel_(U, 'tariffType'), 80, false),
    photo: billCleanFileRef_(billPick_(rec, found, 'photo'), billColLabel_(U, 'photo')),
    note: billCleanText_(billPick_(rec, found, 'note'), billColLabel_(U, 'note'), 500, false),
    updatedAt: new Date()
  };
  var saved = found ? updateRow_(U, found._row, obj) : insertRow_(U, obj);
  logActivity_(found ? 'แก้ไขบิลการไฟฟ้า/ประปา' : 'เพิ่มบิลการไฟฟ้า/ประปา', saved.id, saved.kind + ' ' + saved.month);
  return saved;
}

function deleteBillUtility_(id) {
  requireBillHost_();
  var found = findRow_(SHEETS.BILL_UTILITIES, id);
  if (!found) throw new Error('ไม่พบบิลการไฟฟ้า/ประปา: ' + id);
  deleteRow_(SHEETS.BILL_UTILITIES, found._row, found);
  logActivity_('ลบบิลการไฟฟ้า/ประปา', id, found.kind + ' ' + found.month);
  return true;
}

/* ------------------------------------------------------------------ */
/*  รูปภาพ                                                              */
/* ------------------------------------------------------------------ */

function saveBillFile_(p) {
  requireBillHost_();
  var url = String((p && p.dataUrl) || '');
  var m = BILL_FILE_MIME.exec(url);
  if (!m) throw new Error('รูปภาพ: รับเฉพาะไฟล์ PNG, JPEG หรือ WebP');
  var b64 = m[2];
  var pad = b64.match(/=+$/);
  var size = Math.floor(b64.length * 3 / 4) - (pad ? pad[0].length : 0);
  if (size > BILL_FILE_MAX_BYTES) throw new Error('รูปภาพ: ใหญ่เกินไป (ไม่เกิน ' + Math.floor(BILL_FILE_MAX_BYTES / 1024) + ' KB)');
  var id = billBlobPut_(m[1], b64, size);
  logActivity_('อัปโหลดรูปตั้งค่าบิล', id, Math.round(size / 1024) + ' KB');
  return { id: id, size: size };
}

/* ที่เก็บรูป: ตัวเริ่มต้นใช้ชีต BillFiles · Cloudflare ทับให้เก็บเป็นตาราง blobs เปิดทีละรูป (overrides.js) */
function billBlobPut_(mime, b64, size, idPrefix) {
  return insertRow_(SHEETS.BILL_FILES, { id: uid_(idPrefix || 'IMG'), mime: mime, data: b64, size: size, updatedAt: new Date() }).id;
}

function billBlobGet_(id) {
  var f = findRow_(SHEETS.BILL_FILES, id);
  return f ? { mime: f.mime, data: f.data } : null;
}

function billBlobDelete_(id) {
  var found = findRow_(SHEETS.BILL_FILES, id);
  if (!found) return false;
  deleteRow_(SHEETS.BILL_FILES, found._row, found);
  return true;
}

function billFile_(id, role) {
  requireBillHost_();
  if (/^LSL-/.test(String(id))) {
    if (roleRank_(role) < roleRank_(ROLE.EDITOR)) throw new Error('สลิปจาก LINE เปิดดูได้เฉพาะผู้แก้ไขขึ้นไป');
    var sf = billBlobGet_(id);
    if (!sf) throw new Error('ไม่พบรูปภาพ: ' + id);
    return sf;
  }
  if (billBlobIsPrivate_(id)) throw new Error('รูปนี้เปิดได้เฉพาะผู้ดูแลผ่านหน้าผู้เช่า');   // ทางเปิดรูปด้วยรหัสทั่วไปห้ามให้รูปบัตรผ่านเด็ดขาด (ทุกบทบาท)
  var f = billBlobGet_(id);
  if (!f) throw new Error('ไม่พบรูปภาพ: ' + id);
  if (roleRank_(role) < roleRank_(ROLE.EDITOR)) {
    var isQr = readRows_(SHEETS.BILL_ACCOUNTS).some(function (a) { return String(a.qrImage) === String(id); });
    if (isQr) throw new Error('บัญชีนี้เปิดดูได้อย่างเดียว จึงดูรูป QR บัญชีธนาคารไม่ได้');
  }
  return f;
}

/* ------------------------------------------------------------------ */
/*  เทียบค่าน้ำที่จะเก็บ กับบิลการประปา                                    */
/* ------------------------------------------------------------------ */

/** ชื่อประเภท "ส่วนลด" ของค่าบริการ — ตัวเลือกสุดท้ายใน schema */
function billDiscountKind_() {
  var opts = fieldOptions_(SHEETS.BILL_SERVICES, 'kind');
  return opts[opts.length - 1];
}

/**
 * ค่าน้ำ/ค่าไฟของห้องหนึ่ง ตามวิธีคิดของห้อง (ตัวเดียวที่ใช้ทั้งเทียบบิลการประปาและออกบิล)
 * side 'elec'|'water' · r = แถว BillRooms (หรือ null) · mr = ห้องนั้นในผลของ billMeterRound_ (ใช้เฉพาะวิธีที่คิดตามหน่วย)
 * คืน {state, satang, text, reason}: state = 'unset' (ยังไม่ตั้งวิธีคิด) | 'skip' (ตั้งใจไม่เก็บ) | 'missing' (ข้อมูลยังไม่ครบ — reason บอกเหตุ) | 'ok'
 */
function billUtilRoomCharge_(side, r, mr) {
  var name = side === 'elec' ? 'ไฟ' : 'น้ำ';
  var out = { state: 'unset', satang: 0, text: '', reason: 'ยังไม่ได้ตั้งวิธีคิดค่า' + name };
  var method = r ? r[side + 'Method'] : '';
  if (!method) return out;
  out.reason = '';
  if (method === BILL_NO_METHOD) { out.state = 'skip'; out.text = 'ไม่เก็บ'; return out; }
  if (method === BILL_FLAT_METHOD) {
    var f = billUtilityCharge_(method, billRoomCfg_(r, side), 0, 0);
    out.state = 'ok'; out.satang = f.satang; out.text = f.text;
    return out;
  }
  if (method === BILL_HEAD_METHOD) {
    var persons = billNum_(r.persons);
    if (!(persons > 0)) { out.state = 'missing'; out.reason = 'ค่า' + name + 'เหมาจ่ายรายหัว แต่ยังไม่ได้ใส่จำนวนคนของห้อง'; return out; }
    var h = billUtilityCharge_(method, billRoomCfg_(r, side), 0, persons);
    out.state = 'ok'; out.satang = h.satang; out.text = h.text;
    return out;
  }
  // คิดตามหน่วย — ใช้ค่าที่คิดจากเลขมิเตอร์ (billMeterRound_) · ยังไม่มีเลข/คิดไม่ครบ → missing
  out.state = 'missing';
  if (mr && mr.charge && !mr.charge.incomplete) { out.state = 'ok'; out.satang = mr.charge.satang; out.text = mr.charge.text; return out; }
  if (mr && mr.charge && mr.charge.incomplete) out.reason = 'ค่า' + name + ': ' + mr.charge.text;
  else if (mr && mr.negative) out.reason = 'เลขมิเตอร์' + name + 'น้อยกว่าเลขก่อน (หน่วยติดลบ)';
  else if (!mr || mr.cur === null || mr.cur === undefined) out.reason = 'ยังไม่ได้จดเลขมิเตอร์' + name;
  else if (mr.units === null) out.reason = 'มิเตอร์' + name + ': ยังไม่มีเลขตั้งต้น';
  else out.reason = 'คิดค่า' + name + 'ไม่ได้ (สถานะห้องตอนจดมิเตอร์ไม่ใช่ "' + BILL_OCCUPIED + '")';
  return out;
}

function billWaterCheck_(month) {
  requireBillHost_();
  month = String(month || '').trim();
  if (!BILL_MONTH_RE.test(month)) throw new Error('เดือนที่ใช้: ต้องเป็นรูปแบบ YYYY-MM เช่น 2026-11');
  var occupied = {}, occList = [];
  readRows_(SHEETS.ROOMS).forEach(function (r) {
    if (r.status === BILL_OCCUPIED) { occupied[String(r.room)] = true; occList.push(String(r.room)); }
  });
  var byRoom = {};
  readRows_(SHEETS.BILL_ROOMS).forEach(function (r) { byRoom[String(r.room)] = r; });
  var expected = 0, missingRooms = [], waterRound = null;

  // ห้องที่มีผู้เช่าทุกห้องต้องถูกนับ หรือขึ้นรายชื่อ "ยังไม่รวม" (ไม่ปล่อยเงียบ)
  occList.forEach(function (room) {
    var r = byRoom[room];
    var wr = waterRound ? waterRound.rooms.filter(function (x) { return x.room === room; })[0] : null;
    if (!waterRound && r && r.waterMethod && billMethodUsesUnits_(r.waterMethod)) {
      waterRound = billMeterRound_('น้ำ', month, ROLE.VIEWER);
      wr = waterRound.rooms.filter(function (x) { return x.room === room; })[0];
    }
    var res = billUtilRoomCharge_('water', r, wr);
    if (res.state === 'ok') expected += res.satang;
    else if (res.state !== 'skip') missingRooms.push(room);   // ยังไม่ตั้งวิธีคิด / ข้อมูลยังไม่ครบ
  });

  var services = {};
  readRows_(SHEETS.BILL_SERVICES).forEach(function (s) { if (s.active !== false && s.kind !== billDiscountKind_()) services[String(s.id)] = s; });
  readRows_(SHEETS.BILL_ROOM_SERVICES).forEach(function (rs) {
    var s = services[String(rs.serviceId)];
    if (!s || !occupied[String(rs.room)]) return;
    var parts = [];
    try { parts = billParseJson_(s.parts, '') || []; } catch (e) { parts = []; }
    if (!Array.isArray(parts) || !parts.length) return;
    var split = billSplitParts_(parts, bahtToSatang_(rs.amount));
    parts.forEach(function (part, i) { if (part.isWater) expected += split[i]; });
  });

  var bill = null;
  readRows_(SHEETS.BILL_UTILITIES).forEach(function (u) {
    if (String(u.month) !== month || u.kind !== 'น้ำ') return;
    bill = (bill === null ? 0 : bill) + bahtToSatang_(u.total);
  });
  return { expectedSatang: expected, billSatang: bill, notCounted: missingRooms.length, missingRooms: missingRooms, over: bill !== null && expected > bill };
}

/* ------------------------------------------------------------------ */
/*  อ่านชนิด QR (EMV)                                                   */
/* ------------------------------------------------------------------ */

/** แตกข้อมูลแบบ tag(2) ความยาว(2) ค่า → {tag: value} · ผิดรูปแบบ → null */
function billTlv_(s) {
  var out = [], i = 0;
  while (i < s.length) {
    if (i + 4 > s.length) return null;
    var tag = s.substr(i, 2), len = s.substr(i + 2, 2);
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(len)) return null;
    var n = Number(len);
    if (i + 4 + n > s.length) return null;
    out.push({ tag: tag, value: s.substr(i + 4, n) });
    i += 4 + n;
  }
  return out;
}

function billQrKind_(payload) {
  requireBillHost_();
  var s = String(payload === null || payload === undefined ? '' : payload).replace(/^\s+|\s+$/g, '');
  var top = s.length > 2000 ? null : billTlv_(s);
  if (!top || !top.length) return { kind: 'อ่านไม่ได้' };
  var merchant = top.filter(function (t) { return Number(t.tag) >= 26 && Number(t.tag) <= 51; });
  if (!merchant.length) return { kind: 'อ่านไม่ได้' };
  for (var i = 0; i < merchant.length; i++) {
    if (merchant[i].tag !== '29') continue;
    var sub = billTlv_(merchant[i].value);
    if (!sub) continue;
    var aid = '', got = {};
    sub.forEach(function (t) { if (t.tag === '00') aid = t.value; else got[t.tag] = t.value; });
    if (aid !== BILL_QR_PROMPTPAY_AID) continue;
    var types = { '01': 'เบอร์โทร', '02': 'เลขบัตร/ผู้เสียภาษี', '03': 'e-wallet' };
    var k = ['01', '02', '03'].filter(function (x) { return got[x]; })[0];
    var out = { kind: 'พร้อมเพย์ธรรมดา' };
    if (k) {
      out.promptpayType = types[k];
      out.promptpayId = (k === '01' && /^0066/.test(got[k])) ? '0' + got[k].slice(4) : got[k];
    }
    return out;
  }
  return { kind: 'QR ร้านค้า' };
}

/* ------------------------------------------------------------------ */
/*  ตัวอย่างการคำนวณ (อ่านอย่างเดียว — ใช้สูตรกลางของ BillCalc.gs)             */
/* ------------------------------------------------------------------ */

function billCalcPreview_(p) {
  requireBillHost_();
  p = p || {};
  if (p.kind === 'utility') {
    var method = billCleanOption_(p.method, BILL_UTIL_METHODS, 'วิธีคิด', false);
    var cfg = billCleanUtilCfg_(p.cfg, 'ค่าตั้ง', true);
    var units = billCleanNumber_(p.units, 'จำนวนหน่วย', 0, 0, null);
    var persons = billCleanNumber_(p.persons, 'จำนวนคน', 0, 0);
    var r = billUtilityCharge_(method, cfg, units, persons);
    return { satang: r.satang, text: r.text, incomplete: !!r.incomplete };
  }
  if (p.kind === 'late') {
    var mode = billCleanOption_(p.method, BILL_LATE_MODES, 'วิธีคิดค่าปรับ', false);
    var c = p.cfg || {};
    var lateCfg = {
      interest: billCleanNumber_(c.interest, 'ดอกเบี้ย (% ต่อปี)', 0, 0),
      daily: billCleanNumber_(c.daily, 'ค่าปรับรายวัน', 0, 0),
      cap: billCleanNumber_(c.cap, 'เพดานค่าปรับ', 0, 0),
      tiers: billCheckTiers_(c.tiers, 'ค่าปรับแบบขั้นบันได', 'late')
    };
    var overdue = bahtToSatang_(billCleanNumber_(p.overdue, 'ยอดค้าง', 0, 0));
    var days = billCleanNumber_(p.days, 'จำนวนวันที่เลยกำหนด', 0, 0);
    var now = new Date();
    var dim = billCleanNumber_(p.daysInMonth, 'จำนวนวันในเดือน', 1, new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate());
    var fee = billLateFee_(mode, lateCfg, overdue, days, dim);
    return { satang: fee, text: 'ค่าปรับ ' + billMoneyText_(fee) + ' บาท (เลยกำหนด ' + billUnitsText_(days) + ' วัน)' };
  }
  throw new Error('ประเภทตัวอย่าง: ต้องเป็น utility หรือ late');
}
