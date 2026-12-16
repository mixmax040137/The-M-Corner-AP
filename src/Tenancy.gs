/**
 * Tenancy.gs — ทะเบียนผู้เช่า (Tenants) + การเข้าพัก/สัญญา (Tenancies) (เฟส 2a ขั้นที่ 1: ฝั่งเซิร์ฟเวอร์)
 * ตารางอยู่บน Cloudflare อย่างเดียว (ไม่ซิงก์) · เงินเป็นสตางค์จำนวนเต็ม · วันที่เป็นข้อความ YYYY-MM-DD (ไม่พึ่ง Date เพื่อไม่ให้เขตเวลาเพี้ยน)
 * การเข้าพักผูกกับบิล/ใบเสร็จผ่าน tenancyId (ดู billSameParty_ ใน BillPayments.gs) — ยอดค้าง/เครดิต/ค่าปรับผูกกับการเข้าพัก ไม่ใช่ห้อง
 * ทะเบียนห้อง (ชีต Rooms ที่ซิงก์) ถูกเขียนตามการเข้าพัก active ด้วยคอลัมน์เดิมเท่านั้น (tenant phone moveIn status)
 */

var TENANCY_ACTIVE = 'active';
var TENANCY_ENDED = 'ended';
var TENANCY_VOID_REASON = 'ยกเลิกการย้ายห้อง';      // การเข้าพักห้องใหม่ที่ถูกย้อนการย้ายห้อง — จบแบบ "ว่างเปล่า" ไม่ลบแถว (ไม่แสดงในประวัติ/บิล/รายงาน)
function tenancyVoid_(t) { return !!t && t.status === 'ended' && String(t.endReason || '') === TENANCY_VOID_REASON; }
var TENANCY_ST_OK = 'ยังไม่หมดสัญญา';
var TENANCY_ST_NEAR = 'ใกล้หมดสัญญา';
var TENANCY_ST_EXPIRED = 'หมดสัญญาแล้ว';
var TENANCY_ST_NOEND = 'ไม่มีวันสิ้นสุด';
var TENANCY_WARN_DEFAULT = 60;
var TENANCY_MIGRATED_PROP = 'TENANCY_MIGRATED_AT';
var TENANCY_REMOVED_PROP = 'TENANCY_REMOVED_HORGA';
var TENANCY_HISTORY_MAX = 30;
var TENANCY_REASON_MIN = 3;

/** ช่องของ Tenants + วิธีตรวจ (ตัวเลข = ความยาวสูงสุด · D วันที่ · P เบอร์ · I บัตรประชาชน) — ตรวจด้วย horgaCleanField_ ตัวเดียวกับนำเข้า */
var TENANT_TEXT_SPECS = { prefix: 30, name: 200, nickname: 100, phone: 'P', idCard: 'I', birthDate: 'D', nationality: 60, address: 500, email: 200, facebook: 200, lineId: 100,
  workplace: 200, faculty: 200, department: 200, yearPosition: 100, studentId: 60, emergencyName: 200, emergencyPhone: 'P', emergencyRelation: 100, keycard: 100, note: 500 };

/** ข้อมูลส่วนบุคคล — ตัดออกจากไฟล์สำรองที่ส่ง Drive (ตัดคีย์ทิ้งทั้งช่อง) · เหลือ: id source horgaTenantId วันที่/ผู้สร้าง-ผู้แก้ */
var TENANT_PRIVATE_KEYS = ['prefix', 'name', 'nickname', 'phone', 'idCard', 'birthDate', 'nationality', 'address', 'email', 'facebook', 'lineId',
  'workplace', 'faculty', 'department', 'yearPosition', 'studentId', 'emergencyName', 'emergencyPhone', 'emergencyRelation', 'vehicles', 'keycard', 'note'];

/* ------------------------------------------------------------------ */
/*  ข้อมูลส่วนบุคคล: ไฟล์สำรอง · ปิดบังตามบทบาท                              */
/* ------------------------------------------------------------------ */

function tenantBackupRow_(row) {
  var c = {};
  Object.keys(row).forEach(function (k) { if (TENANT_PRIVATE_KEYS.indexOf(k) < 0) c[k] = row[k]; });
  return c;
}

/** กู้ Tenants จากไฟล์สำรองแบบตัดช่องส่วนบุคคล: แถวที่ไม่มีช่องเหล่านั้นคงค่าเดิมที่เก็บอยู่ (ตามรหัสแถว) */
function tenantRestoreKeepPrivate_(incoming) {
  var have = {};
  readRows_(SHEETS.TENANTS).forEach(function (r) { have[String(r.id)] = r; });
  return incoming.map(function (row) {
    var old = have[String(row.id)], c = {};
    Object.keys(row).forEach(function (k) { c[k] = row[k]; });
    if (old) TENANT_PRIVATE_KEYS.forEach(function (k) { if (!(k in c)) c[k] = old[k]; });
    return c;
  });
}

/** มุมมองผู้เช่า (คน): ผู้ดูแลเห็นเต็ม · คนอื่นเห็นชื่อ (ย่อ) ชื่อเล่น เบอร์ 4 ตัวท้าย เท่านั้น */
function tenantView_(r, admin) {
  if (!r) return null;
  var o = {};
  if (admin) {
    Object.keys(r).forEach(function (k) { if (k !== '_row') o[k] = r[k]; });
    o.vehicles = billInvParse_(r.vehicles, []);
    return o;
  }
  ['id', 'source', 'horgaTenantId', 'createdAt', 'updatedAt'].forEach(function (k) { o[k] = r[k]; });
  o.name = horgaMaskName_(r.name);
  o.nickname = r.nickname || '';
  o.phone = horgaMaskDigits_(r.phone);
  return o;
}

/* ------------------------------------------------------------------ */
/*  วันที่ (ข้อความ YYYY-MM-DD)                                          */
/* ------------------------------------------------------------------ */

function tenIsDate_(s) { return horgaIsDate_(String(s === null || s === undefined ? '' : s)); }

function tenParse_(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
  return m ? { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) } : null;
}

function tenIso_(y, m, d) { return y + '-' + billInvPad_(m) + '-' + billInvPad_(d); }

/** เลขวันนับต่อเนื่อง (billInvDayNum_) → วันที่ */
function tenFromDayNum_(n) {
  var a = n + 32044, b = Math.floor((4 * a + 3) / 146097), c = a - Math.floor(146097 * b / 4);
  var d = Math.floor((4 * c + 3) / 1461), e = c - Math.floor(1461 * d / 4), m = Math.floor((5 * e + 2) / 153);
  return { d: e - Math.floor((153 * m + 2) / 5) + 1, m: m + 3 - 12 * Math.floor(m / 10), y: 100 * b + d - 4800 + Math.floor(m / 10) };
}

function tenDayNum_(iso) {
  var p = tenParse_(iso);
  return p ? billInvDayNum_(p.y, p.m, p.d) : null;
}

function tenAddDays_(iso, n) {
  var p = tenParse_(iso);
  if (!p) return '';
  var r = tenFromDayNum_(billInvDayNum_(p.y, p.m, p.d) + n);
  return tenIso_(r.y, r.m, r.d);
}

/**
 * วันสิ้นสุดสัญญา (นับรวมวันสุดท้าย) = วันครบรอบหลังจบ N เดือน ลบ 1 วัน · 15 ม.ค. 2026 + 12 เดือน → 14 ม.ค. 2027
 * เริ่มวันที่ 1 → วันสุดท้ายของเดือนก่อนวันครบรอบ · เริ่มปลายเดือน/29 ก.พ. → ไม่ล้นเดือนปลายทาง (31 ม.ค. + 1 เดือน → 28 ก.พ.)
 */
function tenContractEnd_(startIso, months) {
  var p = tenParse_(startIso), n = Math.floor(Number(months));
  if (!p || !isFinite(n) || n < 1) return '';
  var total = p.y * 12 + (p.m - 1) + n;
  if (p.d > 1) {
    var y = Math.floor(total / 12), m = total % 12 + 1;
    return tenIso_(y, m, Math.min(p.d - 1, billInvDaysIn_(y, m)));
  }
  var py = Math.floor((total - 1) / 12), pm = (total - 1) % 12 + 1;
  return tenIso_(py, pm, billInvDaysIn_(py, pm));
}

/* ------------------------------------------------------------------ */
/*  อ่านการเข้าพัก                                                       */
/* ------------------------------------------------------------------ */

function tenText_(v) { return String(v === null || v === undefined ? '' : v); }

function tenancyRoomRows_(room, rows) {
  var r = String(room);
  return (rows || readRows_(SHEETS.TENANCIES)).filter(function (t) { return String(t.room) === r && !tenancyVoid_(t); });
}

/** การเข้าพัก active ของห้อง (ไม่มี → null) */
function tenancyActive_(room, rows) {
  var found = null;
  tenancyRoomRows_(room, rows).forEach(function (t) { if (t.status === TENANCY_ACTIVE && !found) found = t; });
  return found;
}

/** ช่วงวันที่ของการเข้าพัก [เริ่ม, สิ้นสุด] · active = ไม่มีวันสิ้นสุด (ยังอยู่) · ended ไม่มีวันย้ายออก → ใช้วันสิ้นสุดสัญญา → วันเริ่ม */
function tenancyRange_(t) {
  var start = tenText_(t.moveInDate || t.contractStart);
  var end = t.status === TENANCY_ACTIVE ? '' : tenText_(t.moveOutDate || t.contractEnd || start);
  if (t.status === TENANCY_ACTIVE && t.moveOutDate) end = tenText_(t.moveOutDate);
  return { start: start, end: end };
}

/** การเข้าพักของห้องที่ครอบวันที่ iso (หลายอัน → เริ่มล่าสุด) · ไม่มี → null */
function tenancyAt_(room, iso, rows) {
  var hit = null;
  tenancyRoomRows_(room, rows).forEach(function (t) {
    var g = tenancyRange_(t);
    if ((g.start && g.start > iso) || (g.end && g.end < iso)) return;
    if (!hit || g.start > tenancyRange_(hit).start) hit = t;
  });
  return hit;
}

function tenancyWarnDays_() {
  var n = Number(billBuildingValues_().tenancy_expiry_warn_days);
  return isFinite(n) && n >= 0 ? Math.floor(n) : TENANCY_WARN_DEFAULT;
}

/** สถานะสัญญา (คำนวณสด ไม่เก็บ) · เฉพาะที่ยังอยู่ (active) — จบแล้ว → '' */
function tenancyContractStatus_(t, today, warnDays) {
  if (t.status !== TENANCY_ACTIVE) return '';
  if (!tenIsDate_(t.contractEnd)) return TENANCY_ST_NOEND;
  var days = tenDayNum_(t.contractEnd) - tenDayNum_(today);
  if (days < 0) return TENANCY_ST_EXPIRED;
  return days <= warnDays ? TENANCY_ST_NEAR : TENANCY_ST_OK;
}

function tenantMap_() {
  var map = {};
  readRows_(SHEETS.TENANTS).forEach(function (t) { map[String(t.id)] = t; });
  return map;
}

function tenancyMigratedAt_() {
  try { return String(PropertiesService.getScriptProperties().getProperty(TENANCY_MIGRATED_PROP) || ''); } catch (e) { return ''; }
}

function tenancyMigrated_() {
  try { return !!PropertiesService.getScriptProperties().getProperty(TENANCY_MIGRATED_PROP); } catch (e) { return false; }
}

/** ผู้เช่าหลักของการเข้าพัก → ฝ่ายที่ใช้เทียบบิล { name, tenancyId } */
function tenancyParty_(t, tenants) {
  var tn = tenants[String(t.tenantId)];
  return { name: tn ? tenText_(tn.name) : '', tenancyId: String(t.id) };
}

/** ห้อง → ฝ่ายของผู้เช่าปัจจุบัน (เฉพาะห้องที่มีการเข้าพัก active) · ตารางว่าง = {} (ระบบเงินใช้วิธีเดิม เทียบชื่อ) */
function billCurrentParties_() {
  var out = {}, rows = readRows_(SHEETS.TENANCIES).filter(function (t) { return !tenancyVoid_(t); });
  if (!rows.length) return out;
  var tenants = tenantMap_();
  rows.forEach(function (t) {
    if (t.status === TENANCY_ACTIVE && !out[String(t.room)]) out[String(t.room)] = tenancyParty_(t, tenants);
  });
  // ห้องที่ไม่มีผู้เข้าพัก active แต่เคยมีการเข้าพัก: ผู้จ่ายตั้งต้น = การเข้าพักที่จบล่าสุด (ไม่ใช่ "ชื่อว่าง" ที่จับคู่ได้ทุกคน)
  var latest = {};
  rows.forEach(function (t) {
    var k = String(t.room);
    if (out[k]) return;
    var g = tenancyRange_(t), cur = latest[k];
    if (!cur || g.end > cur.end || (g.end === cur.end && g.start > cur.start)) latest[k] = { t: t, end: g.end, start: g.start };
  });
  Object.keys(latest).forEach(function (k) { out[k] = tenancyParty_(latest[k].t, tenants); out[k].ended = true; });
  return out;
}

/** ผู้เช่าปัจจุบันของห้อง: มีการเข้าพัก active → ฝ่ายนั้น · ไม่มี → ชื่อใน Rooms (แบบเดิม) */
function billPartyCurrent_(room, roomRow, parties) {
  var p = parties && parties[String(room)];
  if (p && p.ended && roomRow && billTenantNorm_(roomRow.tenant)) p = null;   // ทะเบียนห้องยังมีชื่อ (ข้อมูลเดิม) → ใช้ชื่อนั้นแบบเดิม
  if (p) return p;
  return { name: roomRow ? tenText_(roomRow.tenant) : '', tenancyId: '' };
}

/* ------------------------------------------------------------------ */
/*  มุมมองการเข้าพัก                                                     */
/* ------------------------------------------------------------------ */

function tenancyView_(t, tenants, role, today, warnDays) {
  var admin = role === ROLE.ADMIN, canEdit = roleRank_(role) >= roleRank_(ROLE.EDITOR);
  var coIds = billInvParse_(t.coTenantIds, []);
  if (!Array.isArray(coIds)) coIds = [];
  var o = {
    id: t.id, room: t.room, tenantId: t.tenantId, coTenantIds: coIds, status: t.status,
    moveInDate: t.moveInDate || '', contractStart: t.contractStart || '', contractMonths: t.contractMonths === '' ? null : t.contractMonths, contractEnd: t.contractEnd || '',
    depositSatang: t.depositSatang === '' ? null : t.depositSatang, depositDocNo: t.depositDocNo || '', meterElecIn: t.meterElecIn || '', meterWaterIn: t.meterWaterIn || '',
    movedFromTenancyId: t.movedFromTenancyId || '', movedToTenancyId: t.movedToTenancyId || '',
    roomHistory: transferChainHistory_(t),
    scheduledTransfer: t.status === TENANCY_ACTIVE ? (function () { var x = transferScheduledFor_(t.id); return x ? { id: String(x.id), toRoom: String(x.toRoom), moveDate: String(x.moveDate) } : null; })() : null,
    carryPending: t.status === TENANCY_ENDED && hostSheets_().indexOf(SHEETS.BILL_CARRY_LINES) >= 0 ? transferCarryPending_(t.id, '').length : 0,
    moveOutDate: t.moveOutDate || '', movingOut: t.status === TENANCY_ACTIVE && tenIsDate_(t.moveOutDate), endReason: t.endReason || '', note: canEdit ? (t.note || '') : '', source: t.source || '', horgaTenantId: t.horgaTenantId || '',
    templateId: t.templateId || '', hasRoomText: !contractIsBlank_(t.contractHtml), contractHtmlAt: t.contractHtmlAt || '',
    terms: billInvParse_(t.terms, []), createdAt: t.createdAt || '', updatedAt: t.updatedAt || '',
    tenant: tenantView_(tenants[String(t.tenantId)], admin),
    coTenants: coIds.map(function (id) { return tenantView_(tenants[String(id)], admin); }).filter(function (x) { return !!x; }),
    contractStatus: tenancyContractStatus_(t, today, warnDays),
    daysToEnd: t.status === TENANCY_ACTIVE && tenIsDate_(t.contractEnd) ? tenDayNum_(t.contractEnd) - tenDayNum_(today) : null
  };
  if (admin) o.depositPending = tenancyDepositPending_(t, today);
  if (admin) { o.history = billInvParse_(t.history, []); o.roId = t.roId || ''; }
  return o;
}

/** จบการเข้าพักแล้วแต่ยังไม่มีใบย้ายออกที่ออก (roId ว่าง) และวันย้ายออกอยู่ในช่วง 90 วันที่ผ่านมา → ยังไม่สรุปเงินประกัน (ข้อความเตือนเท่านั้น) */
var TENANCY_DEPOSIT_PENDING_DAYS = 90;
function tenancyDepositPending_(t, today) {
  if (tenancyVoid_(t)) return false;
  if (t.status !== TENANCY_ENDED || String(t.roId || '') !== '' || !tenIsDate_(t.moveOutDate)) return false;
  if (String(t.movedToTenancyId || '') !== '') return false;          // ย้ายห้อง (เฟส 2f): เงินประกันตามไปห้องใหม่ ไม่ต้องสรุป
  var ago = tenDayNum_(today) - tenDayNum_(t.moveOutDate);
  return ago >= 0 && ago <= TENANCY_DEPOSIT_PENDING_DAYS;
}

/** ชื่อใน Rooms ไม่ตรงกับผู้เช่าปัจจุบัน → { kind, roomTenant, tenancyTenant } · ตรง/ไม่เกี่ยว → null */
function tenancyMismatch_(roomRow, active, tenants, migrated, admin) {
  var rt = billTenantNorm_(roomRow ? roomRow.tenant : '');
  if (active) {
    var tn = tenants[String(active.tenantId)], name = tn ? billTenantNorm_(tn.name) : '';
    if (rt === name) return null;
    return { kind: 'name', roomTenant: roomRow ? tenText_(roomRow.tenant) : '', tenancyTenant: admin ? name : horgaMaskName_(name) };
  }
  if (migrated && rt) return { kind: 'noTenancy', roomTenant: roomRow ? tenText_(roomRow.tenant) : '', tenancyTenant: '' };
  return null;
}

/* ------------------------------------------------------------------ */
/*  เขียนทะเบียนห้อง (Rooms) ตามการเข้าพัก                                 */
/* ------------------------------------------------------------------ */

function tenFloorOf_(room) {
  var floor = '';
  FLOORS.forEach(function (f) { if (f.rooms.indexOf(String(room)) >= 0) floor = f.floor; });
  return floor;
}

/** เขียน Rooms.tenant/phone/moveIn/status ตามการเข้าพัก active ของห้อง (ใช้คอลัมน์เดิมเท่านั้น) · ไม่เปลี่ยนอะไร → ไม่เขียน */
function tenancySyncRoomRow_(room) {
  var roomRow = findRow_(SHEETS.ROOMS, room, 'room');
  var active = tenancyActive_(room), next, tn;
  if (!roomRow) roomRow = { room: String(room), floor: tenFloorOf_(room), status: BILL_OCCUPIED, tenant: '', phone: '', rent: null, moveIn: '', note: '' };
  next = Object.assign({}, roomRow);
  if (active) {
    tn = tenantMap_()[String(active.tenantId)];
    next.tenant = tn ? tenText_(tn.name) : '';
    next.phone = tn ? tenText_(tn.phone) : '';
    next.moveIn = tenText_(active.moveInDate || active.contractStart);
    if (roomRow.status !== 'ปิดปรับปรุง') next.status = BILL_OCCUPIED;      // ห้องปิดปรับปรุงคงสถานะไว้ (เจ้าของเปลี่ยนเอง)
  } else {
    next.tenant = ''; next.phone = ''; next.moveIn = '';
    if (roomRow.status !== 'ปิดปรับปรุง') next.status = 'ว่าง';
  }
  var same = ['tenant', 'phone', 'moveIn', 'status'].every(function (k) { return tenText_(next[k]) === tenText_(roomRow[k]); });
  if (same && roomRow._row) return { room: String(room), changed: false };
  next.updatedAt = new Date();
  if (roomRow._row) updateRow_(SHEETS.ROOMS, roomRow._row, next); else insertRow_(SHEETS.ROOMS, next);
  return { room: String(room), changed: true };
}

/* ------------------------------------------------------------------ */
/*  ตรวจข้อมูลเข้า                                                       */
/* ------------------------------------------------------------------ */

function tenCleanVehicles_(v) {
  var list = v;
  if (typeof v === 'string') list = billInvParse_(v, v.trim() ? null : []);
  if (!Array.isArray(list)) throw new Error('ยานพาหนะ: ต้องเป็นรายการ');
  if (list.length > 10) throw new Error('ยานพาหนะ: ใส่ได้ไม่เกิน 10 คัน');
  return JSON.stringify(list.map(function (x) {
    if (!x || typeof x !== 'object') throw new Error('ยานพาหนะ: ข้อมูลไม่ถูกต้อง');
    return { type: billCleanText_(x.type, 'ชนิดยานพาหนะ', 60, false), plate: billCleanText_(x.plate, 'ทะเบียนรถ', 40, false) };
  }));
}

/** ตรวจช่องของผู้เช่า (คน) เฉพาะช่องที่ส่งมา → { patch } · ผิด → error ภาษาไทย */
function tenantClean_(rec) {
  var patch = {};
  Object.keys(TENANT_TEXT_SPECS).forEach(function (k) {
    if (rec[k] === undefined) return;
    var r = horgaCleanField_(TENANT_TEXT_SPECS[k], rec[k]);
    var label = billColLabel_(SHEETS.TENANTS, k);
    if (r.fail) throw new Error(label + ': ' + r.fail);
    if (r.drop) throw new Error(label + ': ' + r.warn.replace(/ ไม่เก็บ$/, ''));
    patch[k] = r.value;
  });
  if (rec.vehicles !== undefined) patch.vehicles = tenCleanVehicles_(rec.vehicles);
  return patch;
}

function tenCleanDate_(v, label) {
  var s = String(v === null || v === undefined ? '' : v).trim();
  if (!s) return '';
  if (!tenIsDate_(s)) throw new Error(label + ': วันที่ผิดรูปแบบ (YYYY-MM-DD)');
  return s;
}

function tenCleanMonths_(v) {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  var n = Number(v);
  if (!isFinite(n) || Math.floor(n) !== n || n < 1 || n > 120) throw new Error('ระยะเวลาสัญญา (เดือน): ต้องเป็นจำนวนเต็ม 1–120');
  return n;
}

function tenCleanSatang_(v) {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  var n = Number(v);
  if (!isFinite(n) || Math.floor(n) !== n || n < 0 || n > BILL_INV_EXTRA_MAX_BAHT * 100) throw new Error('เงินประกัน: ต้องเป็นสตางค์จำนวนเต็ม ตั้งแต่ 0 ขึ้นไป');
  return n;
}

function tenPush_(row, entry) {
  var hist = billInvParse_(row ? row.history : '', []);
  if (!Array.isArray(hist)) hist = [];
  hist.push(entry);
  return JSON.stringify(hist.length > TENANCY_HISTORY_MAX ? hist.slice(hist.length - TENANCY_HISTORY_MAX) : hist);
}

/** ช่วงวันที่ซ้อนกับการเข้าพักอื่นของห้อง (ชนกันตรงวันเดียว = วันส่งมอบห้อง ไม่นับ) → รายการที่ซ้อน */
function tenancyOverlaps_(room, startIso, endIso, exceptId, rows) {
  if (!startIso) return [];
  var aEnd = endIso || '9999-12-31', out = [];
  tenancyRoomRows_(room, rows).forEach(function (t) {
    if (String(t.id) === String(exceptId || '')) return;
    var g = tenancyRange_(t), bStart = g.start || '0000-01-01', bEnd = g.end || '9999-12-31';
    if (startIso < bEnd && bStart < aEnd) out.push(t);
  });
  return out;
}

function tenCreateTenant_(rec, source, by, nowIso) {
  var patch = tenantClean_(rec || {});
  if (!billTenantNorm_(patch.name)) throw new Error('ชื่อ-นามสกุล: กรุณาระบุ');
  var obj = { id: uid_('TN'), source: source || 'manual', horgaTenantId: '', createdAt: nowIso, createdBy: by, updatedAt: nowIso, updatedBy: by };
  Object.keys(patch).forEach(function (k) { obj[k] = patch[k]; });
  return insertRow_(SHEETS.TENANTS, obj);
}

/* ------------------------------------------------------------------ */
/*  คำสั่ง: ผู้เช่า (คน)                                                  */
/* ------------------------------------------------------------------ */

/** p = { record }: ไม่มี id = เพิ่มคนใหม่ (ผู้แก้ไขขึ้นไป) · มี id = แก้ข้อมูลส่วนบุคคลของคนเดิม (ผู้ดูแลเท่านั้น — คนอื่นเห็นข้อมูลปิดบัง ส่งกลับมาแล้วจะทับของจริง) */
function tenantSave_(p, role, by) {
  requireBillHost_();
  var rec = (p && p.record) || {};
  var nowIso = new Date().toISOString();
  if (!rec.id) return { tenant: tenantView_(tenantFromRow_(tenCreateTenant_(rec, 'manual', by, nowIso)), role === ROLE.ADMIN) };
  if (role !== ROLE.ADMIN) throw new Error('เฉพาะผู้ดูแลเท่านั้นที่แก้ข้อมูลส่วนบุคคลของผู้เช่าที่มีอยู่แล้วได้');
  var row = findRow_(SHEETS.TENANTS, rec.id);
  if (!row) throw new Error('ไม่พบผู้เช่านี้');
  var patch = tenantClean_(rec);
  if (patch.name !== undefined && !billTenantNorm_(patch.name)) throw new Error('ชื่อ-นามสกุล: กรุณาระบุ');
  var obj = Object.assign({}, row, patch, { updatedAt: nowIso, updatedBy: by });
  var saved = updateRow_(SHEETS.TENANTS, row._row, obj);
  // ชื่อ/เบอร์เปลี่ยน → ทะเบียนห้องตามผู้เช่าหลักของห้องที่เขาพักอยู่
  tenancyRowsOfTenant_(saved.id).forEach(function (t) { if (t.status === TENANCY_ACTIVE) tenancySyncRoomRow_(t.room); });
  logActivity_('แก้ข้อมูลผู้เช่า', saved.id, Object.keys(patch).join(','));
  return { tenant: tenantView_(tenantFromRow_(saved), true) };
}

function tenantFromRow_(r) { var o = {}; Object.keys(r).forEach(function (k) { o[k] = r[k]; }); return o; }

/** การเข้าพักที่ active ที่ผู้เช่าคนนี้เป็นผู้เช่าหลัก */
function tenancyRowsOfTenant_(tenantId) {
  return readRows_(SHEETS.TENANCIES).filter(function (t) { return String(t.tenantId) === String(tenantId); });
}

function tenantGet_(p, role) {
  requireBillHost_();
  var row = findRow_(SHEETS.TENANTS, p && p.id);
  if (!row) throw new Error('ไม่พบผู้เช่านี้');
  var stays = readRows_(SHEETS.TENANCIES).filter(function (t) {
    if (tenancyVoid_(t)) return false;
    return String(t.tenantId) === String(row.id) || (billInvParse_(t.coTenantIds, []) || []).indexOf(row.id) >= 0;
  });
  var tenants = tenantMap_(), today = todayIso_(), warn = tenancyWarnDays_();
  return { tenant: tenantView_(row, role === ROLE.ADMIN), tenancies: stays.map(function (t) { return tenancyView_(t, tenants, role, today, warn); }) };
}

/* ------------------------------------------------------------------ */
/*  คำสั่ง: การเข้าพัก                                                    */
/* ------------------------------------------------------------------ */

function tenancyBuildContract_(rec, base) {
  // คืนช่องสัญญาที่ตรวจแล้ว (เฉพาะช่องที่ส่งมา) · วันสิ้นสุดว่าง + มีวันเริ่ม+ระยะ → คำนวณให้
  var out = {};
  var has = function (k) { return rec[k] !== undefined; };
  if (has('moveInDate')) out.moveInDate = tenCleanDate_(rec.moveInDate, 'วันที่เข้าพัก');
  if (has('contractStart')) out.contractStart = tenCleanDate_(rec.contractStart, 'วันที่ทำสัญญา');
  if (has('contractMonths')) out.contractMonths = tenCleanMonths_(rec.contractMonths);
  if (has('contractEnd')) out.contractEnd = tenCleanDate_(rec.contractEnd, 'วันที่สิ้นสุดสัญญา');
  if (has('depositSatang')) out.depositSatang = tenCleanSatang_(rec.depositSatang);
  if (has('depositDocNo')) out.depositDocNo = billCleanText_(rec.depositDocNo, 'เลขที่ใบเสร็จเงินประกัน', 40, false);
  if (has('meterElecIn')) out.meterElecIn = billCleanText_(rec.meterElecIn, 'เลขมิเตอร์ไฟฟ้า (เข้าพัก)', 40, false);
  if (has('meterWaterIn')) out.meterWaterIn = billCleanText_(rec.meterWaterIn, 'เลขมิเตอร์น้ำ (เข้าพัก)', 40, false);
  if (has('note')) out.note = billCleanText_(rec.note, 'หมายเหตุ', BILL_INV_NOTE_MAX, false);
  var merged = Object.assign({}, base || {}, out);
  if (!has('contractEnd') && merged.contractStart && merged.contractMonths && (has('contractStart') || has('contractMonths'))) out.contractEnd = tenContractEnd_(merged.contractStart, merged.contractMonths);
  merged = Object.assign({}, base || {}, out);
  if (merged.contractStart && merged.contractEnd && merged.contractEnd < merged.contractStart) throw new Error('วันที่สิ้นสุดสัญญา: ต้องไม่ก่อนวันที่ทำสัญญา');
  return out;
}

/**
 * p = { record }: ไม่มี id = เข้าพักใหม่ (ห้องต้องไม่มีผู้เข้าพักที่ active · record.tenantId หรือ record.tenant = คนใหม่ที่จะสร้าง)
 * มี id = แก้ข้อมูลสัญญา/วันเข้าพัก/ผู้เช่าหลัก (ไม่เปลี่ยนสถานะ — จบการเข้าพักใช้ tenancy.end)
 */
function tenancySave_(p, role, by) {
  requireBillHost_();
  if (!(p && p.record && p.record.id)) tenancyAutoEnd_();             // สร้างการเข้าพักใหม่: ผู้เช่าเดิมที่ถึงวันย้ายออกแล้วต้องจบก่อน
  var rec = (p && p.record) || {};
  var nowIso = new Date().toISOString(), warnings = [], saved, row;
  if (!rec.id) {
    var room = cleanRoom_(rec.room, true);
    if (ROOMS.indexOf(room) < 0 && !findRow_(SHEETS.ROOMS, room, 'room')) throw new Error('ห้อง ' + room + ': ไม่พบห้องนี้ในทะเบียนห้อง');
    if (tenancyActive_(room)) throw new Error('ห้อง ' + room + ' มีผู้เข้าพักอยู่แล้ว — จบการเข้าพักเดิมก่อนจึงจะบันทึกผู้เข้าพักใหม่ได้');
    transferCheckRoomFree_(room, '');                                       // ห้องที่กันไว้ย้ายห้อง (เฟส 2f) เข้าพักทางอื่นไม่ได้
    var fromBooking = null;                     // เข้าพักจากการจอง (เฟส 2d): ผู้เช่า = ผู้จอง · ห้องตรงกับการจอง · การจองต้องยังเป็น "จอง"
    if (rec.bookingId) {
      if (rec.tenant) throw new Error('เข้าพักจากการจอง: ผู้เช่าต้องเป็นผู้จอง');
      fromBooking = bookingCheckConvert_(String(rec.bookingId), room, rec.tenantId ? String(rec.tenantId) : '');
      rec = Object.assign({}, rec, { tenantId: fromBooking.tenantId });
    }
    var contract = tenancyBuildContract_(rec, {});
    var tenantId = String(rec.tenantId || '').trim();
    if (tenantId) { if (!findRow_(SHEETS.TENANTS, tenantId)) throw new Error('ไม่พบผู้เช่าที่เลือก'); }
    else if (!(rec.tenant && typeof rec.tenant === 'object')) throw new Error('ผู้เช่า: กรุณาเลือกหรือกรอกข้อมูลผู้เช่า');
    var start = contract.moveInDate || contract.contractStart || '';
    // ซ้อนกับการเข้าพักเก่า (เช่น ข้อมูล Horga ที่จบแล้วแต่ไม่มีวันย้ายออก ใช้วันสิ้นสุดสัญญา) = เตือน ไม่บล็อก (เหมือนตอนแก้ไข)
    if (tenancyOverlaps_(room, start, '').length) warnings.push('ช่วงวันที่ซ้อนกับการเข้าพักก่อนหน้าของห้อง ' + room + ' — ตรวจวันที่เข้าพัก/ย้ายออกของผู้เช่าเก่า');
    if (!tenantId) tenantId = tenCreateTenant_(rec.tenant, 'manual', by, nowIso).id;      // สร้างคนหลังตรวจทุกอย่างผ่านแล้ว ไม่ทิ้งแถวกำพร้า
    var obj = {
      id: uid_('TC'), room: room, tenantId: tenantId, coTenantIds: '[]', status: TENANCY_ACTIVE, moveInDate: '', contractStart: '', contractMonths: null, contractEnd: '',
      depositSatang: null, depositDocNo: '', meterElecIn: '', meterWaterIn: '', moveOutDate: '', endReason: '', terms: '[]', note: '', source: 'manual', horgaTenantId: '',
      createdAt: nowIso, createdBy: by, updatedAt: nowIso, updatedBy: by, history: tenPush_(null, { at: nowIso, by: by, action: 'บันทึกผู้เข้าพัก' })
    };
    Object.keys(contract).forEach(function (k) { obj[k] = contract[k]; });
    saved = insertRow_(SHEETS.TENANCIES, obj);
    tenancySyncRoomRow_(room);
    logActivity_('บันทึกผู้เข้าพัก', room, saved.id);
    if (fromBooking) {
      try { bookingLinkTenancy_(fromBooking.id, saved.id, by); }
      catch (eLink) { console.error('booking link -> ' + eLink); warnings.push('บันทึกการเข้าพักแล้ว แต่ผูกกับการจองไม่สำเร็จ (' + eLink.message + ') — กดบันทึกขั้นสัญญาอีกครั้งเพื่อผูกใหม่'); }
    }
  } else {
    row = findRow_(SHEETS.TENANCIES, rec.id);
    if (!row) throw new Error('ไม่พบการเข้าพักนี้');
    var patch = tenancyBuildContract_(rec, row);
    var healBooking = null;                     // ลองผูกการจองซ้ำ (ทำซ้ำได้) — ใช้เมื่อสร้างการเข้าพักสำเร็จแต่ผูกการจองไม่สำเร็จในรอบแรก
    if (rec.bookingId) {
      var hb = findRow_(SHEETS.BOOKINGS, String(rec.bookingId));
      if (!hb) throw new Error('ไม่พบการจองนี้');
      if (String(hb.room) !== String(row.room) || String(hb.tenantId) !== String(row.tenantId)) throw new Error('การจองนี้ไม่ตรงกับห้อง/ผู้เช่าของการเข้าพัก');
      if (!(hb.status === 'เข้าพักแล้ว' && String(hb.tenancyId) === String(row.id)) && hb.status !== 'จอง') throw new Error('การจองนี้' + hb.status + 'แล้ว — ผูกกับการเข้าพักไม่ได้');
      healBooking = hb;
    }
    if (rec.tenantId !== undefined && String(rec.tenantId) !== String(row.tenantId)) {
      if (role !== ROLE.ADMIN) throw new Error('เฉพาะผู้ดูแลเท่านั้นที่เปลี่ยนผู้เช่าหลักของการเข้าพักได้');
      if (!findRow_(SHEETS.TENANTS, rec.tenantId)) throw new Error('ไม่พบผู้เช่าที่เลือก');
      patch.tenantId = String(rec.tenantId);
    }
    if (patch.moveInDate !== undefined && String(row.movedFromTenancyId || '') && String(patch.moveInDate) !== String(row.moveInDate || '')) throw new Error('วันที่เข้าพักของการเข้าพักที่ย้ายห้องมาแก้ไม่ได้ (เท่ากับวันย้ายห้อง) — แก้ได้โดยยกเลิกการย้ายห้อง');
    var datePlan = patch.moveInDate !== undefined ? moveInDatePlan_(row, patch.moveInDate) : null;   // ตรวจใบ RI/มิเตอร์ตั้งต้นก่อนเขียน (เปลี่ยนเดือนของวันที่เข้าพัก)
    var merged = Object.assign({}, row, patch);
    if (tenancyOverlaps_(row.room, tenancyRange_(merged).start, tenancyRange_(merged).end, row.id).length) warnings.push('ช่วงวันที่ซ้อนกับการเข้าพักอื่นของห้อง ' + row.room + ' — ตรวจวันที่เข้าพัก/ย้ายออก');
    merged.updatedAt = nowIso; merged.updatedBy = by;
    merged.history = tenPush_(row, { at: nowIso, by: by, action: 'แก้ข้อมูลสัญญา', fields: Object.keys(patch).join(',') });
    saved = updateRow_(SHEETS.TENANCIES, row._row, merged);
    if (datePlan) warnings = warnings.concat(moveInDateApply_(datePlan, saved, by));
    if (saved.status === TENANCY_ACTIVE) tenancySyncRoomRow_(saved.room);
    logActivity_('แก้ข้อมูลสัญญาเช่า', saved.room, saved.id);
    if (healBooking) bookingLinkTenancy_(healBooking.id, saved.id, by);
  }
  return { tenancy: tenancyView_(saved, tenantMap_(), role, todayIso_(), tenancyWarnDays_()), warnings: warnings };
}

/** ต่อสัญญา: วันเริ่มใหม่ = วันสิ้นสุดเดิม + 1 (หรือ p.start) · ระยะ = เท่าเดิม (หรือ p.months) · เก็บทุกรอบใน terms */
function tenancyRenew_(p, role, by) {
  requireBillHost_();
  var row = findRow_(SHEETS.TENANCIES, p && p.id);
  if (!row) throw new Error('ไม่พบการเข้าพักนี้');
  if (row.status !== TENANCY_ACTIVE) throw new Error('ต่อสัญญาได้เฉพาะผู้ที่ยังพักอยู่');
  var months = p.months !== undefined && p.months !== null && String(p.months).trim() !== '' ? tenCleanMonths_(p.months) : (row.contractMonths ? Number(row.contractMonths) : null);
  if (!months) throw new Error('ระยะเวลาสัญญา (เดือน): กรุณาระบุ');
  var start = p.start !== undefined && p.start !== null && String(p.start).trim() !== '' ? tenCleanDate_(p.start, 'วันเริ่มสัญญาใหม่') : (tenIsDate_(row.contractEnd) ? tenAddDays_(row.contractEnd, 1) : '');
  if (!start) throw new Error('วันเริ่มสัญญาใหม่: กรุณาระบุ (สัญญาเดิมไม่มีวันสิ้นสุด)');
  var end = tenContractEnd_(start, months), nowIso = new Date().toISOString();
  var terms = billInvParse_(row.terms, []);
  if (!Array.isArray(terms)) terms = [];
  if (!terms.length && (row.contractStart || row.contractEnd)) terms.push({ start: tenText_(row.contractStart), months: row.contractMonths ? Number(row.contractMonths) : null, end: tenText_(row.contractEnd), at: tenText_(row.createdAt), by: tenText_(row.createdBy) });
  terms.push({ start: start, months: months, end: end, at: nowIso, by: by });
  var obj = Object.assign({}, row, {
    contractStart: start, contractMonths: months, contractEnd: end, terms: JSON.stringify(terms), updatedAt: nowIso, updatedBy: by,
    history: tenPush_(row, { at: nowIso, by: by, action: 'ต่อสัญญา', start: start, months: months, end: end })
  });
  var saved = updateRow_(SHEETS.TENANCIES, row._row, obj);
  logActivity_('ต่อสัญญาเช่า', row.room, start + ' → ' + end);
  return { tenancy: tenancyView_(saved, tenantMap_(), role, todayIso_(), tenancyWarnDays_()) };
}

/** เพิ่มผู้พักร่วม p = { tenancyId, tenantId | tenant:{…} } */
function tenancyAddCo_(p, role, by) {
  requireBillHost_();
  var row = findRow_(SHEETS.TENANCIES, p && (p.tenancyId || p.id));
  if (!row) throw new Error('ไม่พบการเข้าพักนี้');
  if (row.status !== TENANCY_ACTIVE) throw new Error('เพิ่มผู้พักร่วมได้เฉพาะผู้ที่ยังพักอยู่');
  var nowIso = new Date().toISOString(), tenantId = String(p.tenantId || '').trim();
  if (tenantId) { if (!findRow_(SHEETS.TENANTS, tenantId)) throw new Error('ไม่พบผู้เช่าที่เลือก'); }
  else if (p.tenant && typeof p.tenant === 'object') tenantId = tenCreateTenant_(p.tenant, 'manual', by, nowIso).id;
  else throw new Error('ผู้พักร่วม: กรุณาเลือกหรือกรอกข้อมูล');
  if (tenantId === String(row.tenantId)) throw new Error('คนนี้เป็นผู้เช่าหลักอยู่แล้ว');
  var co = billInvParse_(row.coTenantIds, []);
  if (!Array.isArray(co)) co = [];
  if (co.indexOf(tenantId) >= 0) throw new Error('คนนี้เป็นผู้พักร่วมอยู่แล้ว');
  co.push(tenantId);
  var saved = updateRow_(SHEETS.TENANCIES, row._row, Object.assign({}, row, {
    coTenantIds: JSON.stringify(co), updatedAt: nowIso, updatedBy: by, history: tenPush_(row, { at: nowIso, by: by, action: 'เพิ่มผู้พักร่วม' })
  }));
  logActivity_('เพิ่มผู้พักร่วม', row.room, saved.id);
  return { tenancy: tenancyView_(saved, tenantMap_(), role, todayIso_(), tenancyWarnDays_()) };
}

/** จบการเข้าพัก (ข้อมูลล้วน — ขั้นตอนย้ายออกเต็มมาใน 2e) p = { id, moveOutDate, reason } (ผู้ดูแลเท่านั้น) */
function tenancyEnd_(p, role, by) {
  requireBillHost_();
  var row = findRow_(SHEETS.TENANCIES, p && p.id);
  if (!row) throw new Error('ไม่พบการเข้าพักนี้');
  if (row.status !== TENANCY_ACTIVE) throw new Error('การเข้าพักนี้จบไปแล้ว');
  var roIssued = moveOutRows_().filter(function (r) { return r.kind === 'RO' && r.status === 'ออกแล้ว' && String(r.tenancyId) === String(row.id); })[0];
  if (roIssued) throw new Error('ออกใบย้ายออก ' + roIssued.docNo + ' แล้ว — ยกเลิกใบย้ายออกก่อนจึงจะแก้วันย้ายออกได้');
  if (transferScheduledFor_(row.id)) throw new Error('มีการย้ายห้องที่กำหนดไว้ — ยกเลิกการย้ายห้องก่อนจึงจะตั้ง/แก้วันย้ายออกได้');
  if (p.clear === true || p.clear === 'true') return tenancyPlanMoveOut_(row, '', '', role, by);                 // ล้างแผนย้ายออกล่วงหน้า
  var moveOut = tenCleanDate_(p.moveOutDate, 'วันที่ย้ายออก');
  if (!moveOut) throw new Error('วันที่ย้ายออก: กรุณาระบุ');
  var start = tenText_(row.moveInDate || row.contractStart);
  if (start && moveOut < start) throw new Error('วันที่ย้ายออก: ต้องไม่ก่อนวันที่เข้าพัก');
  if (moveOut > todayIso_()) return tenancyPlanMoveOut_(row, moveOut, billCleanText_(p.reason, 'เหตุผล', 200, false), role, by);   // วางแผนล่วงหน้า (เฟส 2e): ยังอยู่จนถึงวันนั้น
  var reason = billCleanText_(p.reason, 'เหตุผล', 200, false);
  var done = tenancyEndApply_(row, moveOut, reason, by, null);
  return { tenancy: tenancyView_(done.saved, tenantMap_(), role, todayIso_(), tenancyWarnDays_()), cancelledDrafts: done.cancelledDrafts };
}

/** วางแผนวันย้ายออกล่วงหน้า (ไม่จบการเข้าพัก · ห้องยังมีผู้เช่า) · moveOut ว่าง = ล้างแผน · มีใบย้ายออก (RO) ที่ออกแล้วต้องยกเลิกใบก่อน */
function tenancyPlanMoveOut_(row, moveOut, reason, role, by) {
  var ro = typeof moveOutIssuedFor_ === 'function' ? moveOutIssuedFor_(row.id) : null;
  if (ro) throw new Error('มีใบย้ายออก ' + ro.docNo + ' แล้ว — ยกเลิกใบย้ายออกก่อนจึงจะเปลี่ยน/ล้างวันย้ายออกได้');
  if (!moveOut && !tenIsDate_(row.moveOutDate)) throw new Error('ยังไม่มีวันย้ายออกล่วงหน้าให้ล้าง');
  var nowIso = new Date().toISOString();
  var saved = updateRow_(SHEETS.TENANCIES, row._row, Object.assign({}, row, {
    moveOutDate: moveOut, endReason: moveOut ? reason : '', updatedAt: nowIso, updatedBy: by,
    history: tenPush_(row, { at: nowIso, by: by, action: moveOut ? 'กำหนดวันย้ายออกล่วงหน้า' : 'ล้างวันย้ายออกล่วงหน้า', moveOutDate: moveOut, reason: reason })
  }));
  logActivity_(moveOut ? 'กำหนดวันย้ายออกล่วงหน้า' : 'ล้างวันย้ายออกล่วงหน้า', saved.room, saved.id + (moveOut ? ' · ' + moveOut : ''));
  return { tenancy: tenancyView_(saved, tenantMap_(), role, todayIso_(), tenancyWarnDays_()), planned: !!moveOut, cancelledDrafts: 0 };
}

/**
 * จบการเข้าพักที่ถึงวันย้ายออกแล้ว (active + moveOutDate ≤ วันนี้) — เรียกแบบขี้เกียจตอนเปิดรายการผู้เช่า/ปฏิทิน/ร่างบิล/บันทึกผู้เช่าใหม่ และจากรอบ alarm รายวันของ Cloudflare
 * ทำซ้ำได้ไม่เสียหาย (จบแล้วไม่ถูกเลือกอีก) · ไม่ใช่ Cloudflare/ยังไม่มีตาราง = ไม่ทำอะไร → จำนวนที่จบ
 */
function tenancyAutoEnd_() {
  if (!onCloudflare_() || hostSheets_().indexOf(SHEETS.TENANCIES) < 0) return 0;
  var today = todayIso_(), n = 0;
  readRows_(SHEETS.TENANCIES).forEach(function (t) {
    if (t.status !== TENANCY_ACTIVE || !tenIsDate_(t.moveOutDate) || String(t.moveOutDate) > today) return;
    try {
      tenancyEndApply_(t, String(t.moveOutDate), String(t.endReason || '') || 'ย้ายออก', 'auto', null);
      n++;
    } catch (e) { console.error('tenancyAutoEnd -> ' + e); }
  });
  return n;
}

/**
 * จบการเข้าพักจริง (ตัวกลางที่ใช้ร่วมกัน: tenancy.end และใบย้ายออก RO เฟส 2e) — ไม่ตรวจวันที่ ผู้เรียกตรวจเอง · patch = ช่องเพิ่มเติม (เช่น roId)
 * @return {{saved:Object, cancelledDrafts:number}}
 */
function tenancyEndApply_(row, moveOut, reason, by, patch) {
  var nowIso = new Date().toISOString();
  var saved = updateRow_(SHEETS.TENANCIES, row._row, Object.assign({}, row, patch || {}, {
    status: TENANCY_ENDED, moveOutDate: moveOut, endReason: reason, updatedAt: nowIso, updatedBy: by,
    history: tenPush_(row, { at: nowIso, by: by, action: 'จบการเข้าพัก', moveOutDate: moveOut, reason: reason })
  }));
  tenancySyncRoomRow_(saved.room);
  var cancelledDrafts = moveInCancelDrafts_(saved.id, by);
  try { lineLinksOnTenancyEnd_(saved.id, 'ย้ายออก'); } catch (eL) { console.error('line unlink -> ' + eL); }   // เฟส 3b: ไม่เหลือผู้เข้าพักในสาย = เลิกผูก LINE
  logActivity_('บันทึกวันย้ายออก', saved.room, saved.id + ' · ' + moveOut);
  return { saved: saved, cancelledDrafts: cancelledDrafts };
}

/** ลบการเข้าพักที่ไม่มีบิล/ใบเสร็จผูกอยู่ (ผู้ดูแล ต้องใส่เหตุผล) — ที่มีบิลผูกแล้วต้องใช้ tenancy.end */
function tenancyRemove_(p, role, by) {
  requireBillHost_();
  var row = findRow_(SHEETS.TENANCIES, p && p.id);
  if (!row) throw new Error('ไม่พบการเข้าพักนี้');
  var reason = billCleanText_(p.reason, 'เหตุผลที่ลบ', 200, true);
  if (reason.length < TENANCY_REASON_MIN) throw new Error('เหตุผลที่ลบ: ต้องยาวอย่างน้อย ' + TENANCY_REASON_MIN + ' ตัวอักษร');
  var id = String(row.id);
  if (transferTenancyLinked_(id)) throw new Error('ลบไม่ได้: การเข้าพักนี้เกี่ยวข้องกับการย้ายห้อง — ยกเลิกการย้ายห้องก่อน');
  var inv = readRows_(SHEETS.BILL_INVOICES).filter(function (r) { return String(r.tenancyId) === id; });
  var pay = readRows_(SHEETS.BILL_PAYMENTS).filter(function (r) { return String(r.payerTenancyId) === id; });
  if (inv.length || pay.length) throw new Error('ลบไม่ได้: มีบิล ' + inv.length + ' ใบ/ใบเสร็จ ' + pay.length + ' ใบผูกกับการเข้าพักนี้ — ใช้ "บันทึกวันย้ายออก" แทน');
  deleteRow_(SHEETS.TENANCIES, row._row, row);
  try { lineLinksOnTenancyEnd_(id, 'ลบการเข้าพัก'); } catch (eL) { console.error('line unlink -> ' + eL); }
  if (row.horgaTenantId) tenRememberRemoved_(row.horgaTenantId);
  if (row.status === TENANCY_ACTIVE) tenancySyncRoomRow_(row.room);       // ลบที่จบแล้วไม่แตะทะเบียนห้อง
  logActivity_('ลบการเข้าพัก', row.room, id + ' · ' + reason);
  return { removed: id, room: String(row.room) };
}

/** ใช้ชื่อจากผู้เช่าเขียนทับทะเบียนห้อง (ผู้ดูแล) p = { room } */
function tenancySyncRoom_(p, role, by) {
  requireBillHost_();
  var room = cleanRoom_(p && p.room, true);
  if (ROOMS.indexOf(room) < 0 && !findRow_(SHEETS.ROOMS, room, 'room')) throw new Error('ห้อง ' + room + ': ไม่พบห้องนี้ในทะเบียนห้อง');
  var res = tenancySyncRoomRow_(room);
  if (res.changed) logActivity_('ปรับทะเบียนห้องตามผู้เช่า', room, '');
  return res;
}

/* ------------------------------------------------------------------ */
/*  อ่าน: รายการผู้เช่า · หน้าต่างห้อง                                       */
/* ------------------------------------------------------------------ */

/** รหัส Horga ของการเข้าพักที่เจ้าของลบทิ้ง — ย้ายข้อมูลซ้ำต้องไม่สร้างกลับมา (เก็บเป็น script property) */
function tenRemovedHorga_() {
  try {
    var v = JSON.parse(PropertiesService.getScriptProperties().getProperty(TENANCY_REMOVED_PROP) || '[]');
    return Array.isArray(v) ? v : [];
  } catch (e) { return []; }
}
function tenRememberRemoved_(horgaId) {
  var list = tenRemovedHorga_();
  if (list.indexOf(String(horgaId)) >= 0) return;
  list.push(String(horgaId));
  try { PropertiesService.getScriptProperties().setProperty(TENANCY_REMOVED_PROP, JSON.stringify(list)); } catch (e) { console.error('tenancy removed list -> ' + e); }
}

function tenRoomCmp_(a, b) {
  var x = String(a), y = String(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

/** p = { scope: 'current'|'former'|'all', q?, contractStatus? } */
function tenantList_(p, role) {
  requireBillHost_();
  tenancyAutoEnd_();
  p = p || {};
  var scope = p.scope === 'former' ? 'former' : p.scope === 'all' ? 'all' : 'current';
  var q = String(p.q || '').trim().toLowerCase(), want = String(p.contractStatus || '').trim();
  var admin = role === ROLE.ADMIN, today = todayIso_(), warn = tenancyWarnDays_(), migrated = tenancyMigrated_();
  var tenants = tenantMap_(), all = readRows_(SHEETS.TENANCIES).filter(function (t) { return !tenancyVoid_(t); });
  var rooms = {};
  readRows_(SHEETS.ROOMS).forEach(function (r) { rooms[String(r.room)] = r; });
  var counts = { current: 0, former: 0, near: 0, expired: 0 };
  var rows = [];
  all.forEach(function (t) {
    var active = t.status === TENANCY_ACTIVE, cs = tenancyContractStatus_(t, today, warn);
    if (active) { counts.current++; if (cs === TENANCY_ST_NEAR) counts.near++; if (cs === TENANCY_ST_EXPIRED) counts.expired++; } else counts.former++;
    if (scope === 'current' && !active) return;
    if (scope === 'former' && active) return;
    if (want && cs !== want) return;
    var tn = tenancyView_(t, tenants, role, today, warn);
    if (q && (String(t.room) + ' ' + (tn.tenant ? tn.tenant.name + ' ' + tn.tenant.nickname : '')).toLowerCase().indexOf(q) < 0) return;   // ผู้ที่ไม่ใช่ผู้ดูแลค้นได้เฉพาะจากชื่อที่ปิดบังแล้ว
    rows.push({
      tenancyId: t.id, tenantId: t.tenantId, room: String(t.room), name: tn.tenant ? tn.tenant.name : '', nickname: tn.tenant ? tn.tenant.nickname : '', phone: tn.tenant ? tn.tenant.phone : '',
      status: t.status, moveInDate: tn.moveInDate, contractStart: tn.contractStart, contractMonths: tn.contractMonths, contractEnd: tn.contractEnd, contractStatus: cs, daysToEnd: tn.daysToEnd,
      moveOutDate: tn.moveOutDate, movingOut: tn.movingOut, depositPending: tn.depositPending === true, source: tn.source,
      mismatch: active ? tenancyMismatch_(rooms[String(t.room)], t, tenants, migrated, admin) : null
    });
  });
  rows.sort(function (a, b) { return tenRoomCmp_(a.room, b.room) || (a.moveInDate < b.moveInDate ? 1 : -1); });
  return { rows: rows, counts: counts, warnDays: warn, migrated: migrated, migratedAt: tenancyMigratedAt_(), today: today, canEdit: roleRank_(role) >= roleRank_(ROLE.EDITOR), isAdmin: admin };
}

/** หน้าต่างห้อง: การเข้าพักปัจจุบัน + ประวัติ + ป้ายชื่อไม่ตรง + บิลของการเข้าพักที่เลือก (ค่าเริ่ม = ปัจจุบัน) · p = { room, tenancyId? } */
function tenancyListRoom_(p, role) {
  requireBillHost_();
  tenancyAutoEnd_();
  var room = cleanRoom_(p && p.room, true);
  var admin = role === ROLE.ADMIN, today = todayIso_(), warn = tenancyWarnDays_(), tenants = tenantMap_();
  var roomRow = findRow_(SHEETS.ROOMS, room, 'room');
  var rows = tenancyRoomRows_(room);
  var active = tenancyActive_(room, rows);
  var views = rows.map(function (t) { return tenancyView_(t, tenants, role, today, warn); })
    .sort(function (a, b) { return a.status === b.status ? (a.moveInDate < b.moveInDate ? 1 : -1) : (a.status === TENANCY_ACTIVE ? -1 : 1); });
  lineDecorateViews_(views);
  var pick = p && p.tenancyId ? rows.filter(function (t) { return String(t.id) === String(p.tenancyId); })[0] : active;
  var bills = pick ? tenancyBills_(pick, tenants) : null;
  return {
    room: room, roomRow: roomRow ? { tenant: roomRow.tenant || '', phone: admin ? (roomRow.phone || '') : horgaMaskDigits_(roomRow.phone), moveIn: roomRow.moveIn || '', status: roomRow.status } : null,
    active: active ? views.filter(function (v) { return v.id === active.id; })[0] : null, tenancies: views,
    mismatch: tenancyMismatch_(roomRow, active, tenants, tenancyMigrated_(), admin), migrated: tenancyMigrated_(), bills: bills, warnDays: warn
  };
}

/** บิลของการเข้าพักหนึ่ง (ออกแล้ว) + ยอดค้าง/เครดิต — ใช้ฟังก์ชันเงินเดิมทั้งหมด */
function tenancyBills_(t, tenants) {
  var invRows = readRows_(SHEETS.BILL_INVOICES), payRows = readRows_(SHEETS.BILL_PAYMENTS), room = String(t.room);
  var party = tenancyParty_(t, tenants), paid = billPayPaidMap_(payRows);
  var list = invRows.filter(function (r) { return billPayRoomOk_(r.room, room, billPartyInv_(r), party) && r.status === 'ออกแล้ว' && billSameParty_(billPartyInv_(r), party); })
    .sort(function (a, b) { return String(a.month).localeCompare(String(b.month)) || String(a.issuedAt).localeCompare(String(b.issuedAt)); })
    .map(function (r) {
      var total = Math.round(billNum_(r.total)), pd = paid[r.id] || 0;
      return { id: r.id, docNo: r.docNo, month: r.month, total: total, paid: pd, remaining: Math.max(0, total - pd), status: total - pd <= 0 ? 'ชำระแล้ว' : (pd > 0 ? 'ชำระบางส่วน' : 'ค้างชำระ') };
    });
  var open = billPayOpenInvoices_(room, invRows, payRows, party), out = 0;
  open.forEach(function (o) { out += o.remaining; });
  return { tenancyId: t.id, invoices: list, outstanding: out, credit: Math.max(0, billPayCredit_(room, invRows, payRows, '', party)) };
}

/* ------------------------------------------------------------------ */
/*  ย้ายข้อมูลเดิม (ครั้งเดียว · ผู้ดูแล) — ตัวอย่าง (ไม่บันทึก) → ยืนยัน · รันซ้ำได้      */
/* ------------------------------------------------------------------ */

function tenMonthOf_(iso) { return String(iso || '').slice(0, 7); }

/** การเข้าพัก t (ฟิลด์ room/status/วันที่) ครอบเดือนบิล m ('YYYY-MM') หรือไม่ */
function tenancyCoversMonth_(t, m) {
  var g = tenancyRange_(t), s = tenMonthOf_(g.start) || '0000-00', e = g.end ? tenMonthOf_(g.end) : '9999-99';
  return s <= m && m <= e;
}

function tenLatestStart_(list) {
  var best = null;
  list.forEach(function (t) { if (!best || tenancyRange_(t).start >= tenancyRange_(best).start) best = t; });
  return best;
}

/** เลือกการเข้าพักสำหรับบิล: ชื่อตรง+ช่วงวันที่ครอบ → ชื่อตรงอย่างเดียว → (เฉพาะบิลที่ไม่มีชื่อ) ช่วงวันที่อย่างเดียว → null */
function tenancyPickForMonth_(name, month, list, nameOf) {
  var nm = billTenantNorm_(name);
  var byName = nm ? list.filter(function (t) { return billTenantNorm_(nameOf(t)) === nm; }) : [];
  var both = byName.filter(function (t) { return tenancyCoversMonth_(t, month); });
  if (both.length) return tenLatestStart_(both);
  if (byName.length) {
    var before = byName.filter(function (t) { return (tenMonthOf_(tenancyRange_(t).start) || '0000-00') <= month; });
    if (before.length) return tenLatestStart_(before);
    var first = null;
    byName.forEach(function (t) { if (!first || tenancyRange_(t).start < tenancyRange_(first).start) first = t; });
    return first;
  }
  if (nm) return null;                       // มีชื่อแต่ไม่ตรงชื่อใครในห้อง → ไม่เดาตามช่วงวันที่ (ค้างไว้ในรายงาน)
  var byRange = list.filter(function (t) { return tenancyCoversMonth_(t, month); });
  return byRange.length ? tenLatestStart_(byRange) : null;
}

/** คีย์ของตัวอย่าง (ผลย่อของสิ่งที่จะเขียน/ยอดก่อน-หลัง) — ยืนยันต้องส่งคีย์เดิมมา ถ้าข้อมูลเปลี่ยนหลังดูตัวอย่างคีย์จะไม่ตรง */
function tenPreviewKey_(rep) {
  var str = JSON.stringify([rep.counts, rep.diffRooms, rep.balances, rep.unlinkedInvoices.map(function (x) { return x.id; }), rep.unlinkedPayments.map(function (x) { return x.id; }),
    rep.conflicts, rep.merged, rep.moveOutsFilled, rep.current]);
  var h = 5381;
  for (var i = 0; i < str.length; i++) h = ((h * 33) ^ str.charCodeAt(i)) >>> 0;
  return 'pk' + h.toString(16) + '-' + str.length;
}

function tenancyMigratePlan_() {
  requireBillHost_();
  var horga = readRows_(SHEETS.HORGA_TENANTS).slice().sort(function (a, b) {
    return tenRoomCmp_(a.room, b.room) || (String(a.startDate) < String(b.startDate) ? -1 : String(a.startDate) > String(b.startDate) ? 1 : 0);
  });
  var exTenants = readRows_(SHEETS.TENANTS), exTenancies = readRows_(SHEETS.TENANCIES);
  var roomRows = readRows_(SHEETS.ROOMS), invRows = readRows_(SHEETS.BILL_INVOICES), payRows = readRows_(SHEETS.BILL_PAYMENTS);
  var roomBy = {};
  roomRows.forEach(function (r) { roomBy[String(r.room)] = r; });
  var tenantBy = {}, used = {}, haveHorga = {};
  exTenants.forEach(function (t) { tenantBy[String(t.id)] = t; used[String(t.id)] = true; });
  exTenancies.forEach(function (t) { used[String(t.id)] = true; if (t.horgaTenantId) haveHorga[String(t.horgaTenantId)] = true; });
  exTenants.forEach(function (t) { if (t.horgaTenantId) haveHorga[String(t.horgaTenantId)] = true; });      // ผู้เช่าที่มีอยู่แล้ว (แม้การเข้าพักถูกลบไป) ไม่สร้างซ้ำ
  tenRemovedHorga_().forEach(function (id) { haveHorga[String(id)] = true; });                              // การเข้าพักที่ลบไปแล้ว ไม่สร้างกลับมา
  var newId = function (prefix) { var id; do { id = uid_(prefix); } while (used[id]); used[id] = true; return id; };
  var nowIso = new Date().toISOString();
  var newTenants = [], newTenancies = [], report = { warnings: [] };

  // ---- 1. จาก HorgaTenants (1 แถว = 1 คน + 1 การเข้าพัก) ----
  var todayP = todayIso_(), merges = [];
  var emptyV = function (v) { return v === '' || v === null || v === undefined; };
  horga.forEach(function (h) {
    if (haveHorga[String(h.id)]) return;
    // ชื่อตรงกับการเข้าพักที่มีอยู่ในห้อง (เช่น บันทึกเองก่อนย้ายข้อมูล) → รวมเข้าอันเดิม เติมเฉพาะช่องว่าง ไม่สร้างซ้ำ
    var nmH = billTenantNorm_(h.name), exHit = null;
    if (nmH) exTenancies.forEach(function (t) {
      if (exHit || String(t.room) !== String(h.room) || t.horgaTenantId) return;
      var tn0 = tenantBy[String(t.tenantId)];
      if (tn0 && billTenantNorm_(tn0.name) === nmH) exHit = t;
    });
    if (exHit) {
      var patch = { horgaTenantId: String(h.id) }, tPatch = {}, tn1 = tenantBy[String(exHit.tenantId)];
      [['moveInDate', h.startDate], ['contractStart', h.startDate], ['contractMonths', h.contractMonths], ['contractEnd', h.endDate], ['depositSatang', h.depositSatang], ['depositDocNo', h.depositDocNo]].forEach(function (q) {
        if (emptyV(exHit[q[0]]) && !emptyV(q[1])) patch[q[0]] = q[1];
      });
      if (emptyV(tn1.horgaTenantId)) tPatch.horgaTenantId = String(h.id);
      TENANT_PRIVATE_KEYS.forEach(function (k) { if (emptyV(tn1[k]) && !emptyV(h[k])) tPatch[k] = h[k]; });
      Object.assign(exHit, patch); Object.assign(tn1, tPatch);
      merges.push({ room: String(h.room), name: tenText_(tn1.name), tenancyId: String(exHit.id), tenantId: String(tn1.id), patch: patch, tenantPatch: tPatch });
      return;
    }
    var tid = newId('TN'), cid = newId('TC');
    var tn = { id: tid, source: 'horga', horgaTenantId: String(h.id), createdAt: nowIso, createdBy: 'ย้ายข้อมูล', updatedAt: nowIso, updatedBy: 'ย้ายข้อมูล' };
    TENANT_PRIVATE_KEYS.forEach(function (k) { if (h[k] !== undefined && h[k] !== null) tn[k] = h[k]; });
    var isActive = h.inCurrentList === true && (!tenText_(h.moveOutDate) || tenText_(h.moveOutDate) > todayP);      // วันย้ายออกในอนาคต = ยังอยู่
    var tc = {
      id: cid, room: String(h.room), tenantId: tid, coTenantIds: '[]', status: isActive ? TENANCY_ACTIVE : TENANCY_ENDED,
      moveInDate: tenText_(h.startDate), contractStart: tenText_(h.startDate), contractMonths: h.contractMonths === '' || h.contractMonths === undefined ? null : h.contractMonths, contractEnd: tenText_(h.endDate),
      depositSatang: h.depositSatang === '' || h.depositSatang === undefined ? null : h.depositSatang, depositDocNo: tenText_(h.depositDocNo), meterElecIn: '', meterWaterIn: '',
      moveOutDate: tenText_(h.moveOutDate), endReason: '', terms: '[]', note: '', source: 'horga', horgaTenantId: String(h.id),
      createdAt: nowIso, createdBy: 'ย้ายข้อมูล', updatedAt: nowIso, updatedBy: 'ย้ายข้อมูล', history: '[]'
    };
    newTenants.push(tn); newTenancies.push(tc); tenantBy[tid] = tn;
  });

  // ---- 3. ห้องที่ได้ active มากกว่า 1 ----
  var conflicts = [];
  var rooms = {};
  newTenancies.forEach(function (t) { (rooms[t.room] = rooms[t.room] || []).push(t); });
  Object.keys(rooms).forEach(function (room) {
    var cands = rooms[room].filter(function (t) { return t.status === TENANCY_ACTIVE; });
    var existing = tenancyActive_(room, exTenancies);
    if (!cands.length || (!existing && cands.length === 1)) return;
    var winner = null, reason = '';
    if (existing) { reason = 'มีผู้เข้าพักปัจจุบันในระบบแล้ว'; }
    else {
      var rn = billTenantNorm_(roomBy[room] ? roomBy[room].tenant : '');
      var byName = rn ? cands.filter(function (t) { return billTenantNorm_(tenantBy[t.tenantId].name) === rn; }) : [];
      if (byName.length) { winner = tenLatestStart_(byName); reason = 'ชื่อตรงกับทะเบียนห้อง'; }
      else { winner = tenLatestStart_(cands); reason = 'วันเริ่มสัญญาล่าสุด'; }
    }
    var kept = existing ? { name: tenText_(tenantBy[String(existing.tenantId)] ? tenantBy[String(existing.tenantId)].name : ''), startDate: tenText_(existing.contractStart || existing.moveInDate) }
      : { name: tenText_(tenantBy[winner.tenantId].name), startDate: winner.contractStart };
    var ended = [];
    cands.forEach(function (t) {
      if (t === winner) return;
      t.status = TENANCY_ENDED;
      t.endReason = 'ข้อมูลซ้อนตอนย้ายข้อมูล';
      var wStart = existing ? tenText_(existing.contractStart || existing.moveInDate) : winner.contractStart;
      if (wStart && t.contractStart && t.contractStart < wStart) t.moveOutDate = tenAddDays_(wStart, -1);
      ended.push({ name: tenText_(tenantBy[t.tenantId].name), startDate: t.contractStart });
    });
    conflicts.push({ room: room, kept: kept, ended: ended, reason: reason });
  });

  // ---- 2. ห้องที่ Rooms มีชื่อแต่ยังไม่มี active ----
  var activeNow = function (room) {
    return exTenancies.some(function (t) { return String(t.room) === room && t.status === TENANCY_ACTIVE; }) ||
      newTenancies.some(function (t) { return t.room === room && t.status === TENANCY_ACTIVE; });
  };
  var fromRooms = [], roomsSkipped = [];
  roomRows.forEach(function (r) {
    var room = String(r.room);
    if (!billTenantNorm_(r.tenant) || activeNow(room)) return;
    if (r.status !== BILL_OCCUPIED) { roomsSkipped.push({ room: room, status: r.status }); return; }
    var tid = newId('TN'), cid = newId('TC');
    var tn = { id: tid, source: 'rooms', horgaTenantId: '', name: tenText_(r.tenant).trim(), phone: tenText_(r.phone), createdAt: nowIso, createdBy: 'ย้ายข้อมูล', updatedAt: nowIso, updatedBy: 'ย้ายข้อมูล' };
    var tc = {
      id: cid, room: room, tenantId: tid, coTenantIds: '[]', status: TENANCY_ACTIVE, moveInDate: tenText_(r.moveIn), contractStart: '', contractMonths: null, contractEnd: '',
      depositSatang: null, depositDocNo: '', meterElecIn: '', meterWaterIn: '', moveOutDate: '', endReason: '', terms: '[]', note: '', source: 'rooms', horgaTenantId: '',
      createdAt: nowIso, createdBy: 'ย้ายข้อมูล', updatedAt: nowIso, updatedBy: 'ย้ายข้อมูล', history: '[]'
    };
    newTenants.push(tn); newTenancies.push(tc); tenantBy[tid] = tn; fromRooms.push(room);
  });

  // ---- Horga ที่จบแต่ไม่มีวันย้ายออก → วันก่อนผู้เข้าพักถัดไปของห้องจะเริ่ม ----
  var moveOutsFilled = [], byRoomAll = {};
  exTenancies.concat(newTenancies).forEach(function (t) { (byRoomAll[String(t.room)] = byRoomAll[String(t.room)] || []).push(t); });
  newTenancies.forEach(function (t) {
    if (t.status !== TENANCY_ENDED || t.moveOutDate || t.source !== 'horga') return;
    var st = tenText_(t.moveInDate || t.contractStart), next = '';
    (byRoomAll[String(t.room)] || []).forEach(function (o) {
      var os = tenText_(o.moveInDate || o.contractStart);
      if (o !== t && os && st && os > st && (!next || os < next)) next = os;
    });
    if (!next) return;
    var d = tenAddDays_(next, -1);
    if (d >= st) { t.moveOutDate = d; moveOutsFilled.push({ room: String(t.room), name: tenText_(tenantBy[t.tenantId].name), moveOutDate: d }); }
  });

  // ---- ผู้เช่าปัจจุบันของแต่ละห้องหลังย้าย + ห้องที่ชื่อไม่ตรง Rooms ----
  var allTenancies = exTenancies.concat(newTenancies);
  var nameOf = function (t) { var tn = tenantBy[String(t.tenantId)]; return tn ? tenText_(tn.name) : ''; };
  var currentBy = {}, mismatches = [], current = [];
  allTenancies.forEach(function (t) { if (t.status === TENANCY_ACTIVE && !currentBy[String(t.room)]) currentBy[String(t.room)] = t; });
  Object.keys(currentBy).sort(tenRoomCmp_).forEach(function (room) {
    var t = currentBy[room];
    current.push({ room: room, name: nameOf(t), source: t.source });
    var rn = billTenantNorm_(roomBy[room] ? roomBy[room].tenant : '');
    if (rn !== billTenantNorm_(nameOf(t))) mismatches.push({ room: room, roomTenant: roomBy[room] ? tenText_(roomBy[room].tenant) : '', tenancyTenant: nameOf(t) });
  });

  // ---- 4. ผูกบิลเดิม ----
  var byRoom = {};
  allTenancies.forEach(function (t) { (byRoom[String(t.room)] = byRoom[String(t.room)] || []).push(t); });
  var invLink = {}, unlinkedInv = [];
  invRows.forEach(function (r) {
    if (String(r.tenancyId || '')) return;
    var hit = tenancyPickForMonth_(r.tenant, String(r.month), byRoom[String(r.room)] || [], nameOf);
    if (hit) invLink[String(r.id)] = String(hit.id); else unlinkedInv.push({ id: r.id, docNo: r.docNo || '', room: String(r.room), month: r.month, status: r.status });
  });
  var invTenancy = {};
  invRows.forEach(function (r) { invTenancy[String(r.id)] = String(r.tenancyId || '') || invLink[String(r.id)] || ''; });

  // ---- 5. ผูกใบเสร็จ ----
  var payLink = {}, unlinkedPay = [];
  payRows.forEach(function (r) {
    if (String(r.payerTenancyId || '')) return;
    var ids = {}, n = 0;
    billPayAllocs_(r).forEach(function (a) { var tid = invTenancy[String(a.invId)]; if (tid && !ids[tid]) { ids[tid] = true; n++; } });
    var list = byRoom[String(r.room)] || [], hit = null;
    if (n === 1) hit = list.filter(function (t) { return ids[String(t.id)]; })[0] || null;
    if (!hit) {
      var nm = billTenantNorm_(r.payer), byName = nm ? list.filter(function (t) { return billTenantNorm_(nameOf(t)) === nm; }) : [];
      var covered = byName.filter(function (t) { return tenancyCoversMonth_(t, tenMonthOf_(r.payDate)); });
      hit = covered.length ? tenLatestStart_(covered) : (byName.length ? tenLatestStart_(byName) : null);
      if (!hit && !nm) {            // ใบเสร็จเดิมไม่มีชื่อผู้จ่าย → การเข้าพักของห้องที่ครอบวันที่รับเงิน
        var pd = String(r.payDate || '').slice(0, 10);
        var cov = list.filter(function (t) { var g = tenancyRange_(t); return (!g.start || g.start <= pd) && (!g.end || pd <= g.end); });
        hit = cov.length ? tenLatestStart_(cov) : null;
      }
    }
    if (hit) payLink[String(r.id)] = String(hit.id); else unlinkedPay.push({ id: r.id, docNo: r.docNo || '', room: String(r.room), payDate: r.payDate, status: r.status });
  });

  // ---- 6. ยอดค้าง/เครดิต/ค่าปรับ ก่อน vs หลัง ----
  var invAfter = invRows.map(function (r) { return Object.assign({}, r, { tenancyId: String(r.tenancyId || '') || invLink[String(r.id)] || '' }); });
  var payAfter = payRows.map(function (r) { return Object.assign({}, r, { payerTenancyId: String(r.payerTenancyId || '') || payLink[String(r.id)] || '' }); });
  var vals = billBuildingValues_(), lateCfg = billInvLateCfg_(vals), today = todayIso_(), billRooms = {};
  readRows_(SHEETS.BILL_ROOMS).forEach(function (r) { billRooms[String(r.room)] = r; });
  var measure = function (room, inv, pay, party) {
    var open = billPayOpenInvoices_(room, inv, pay, party), out = 0, late = 0, mode = billInvLateMode_(billRooms[room], vals);
    open.forEach(function (o) {
      out += o.remaining;
      var lf = billInvLateFor_(o.inv, mode, lateCfg, pay, today);
      late += lf ? lf.satang : 0;
    });
    return { outstanding: out, lateFee: late, credit: Math.max(0, billPayCredit_(room, inv, pay, '', party)) };
  };
  // ยอดรวมทุกฝ่ายของห้อง: ค้าง/ค่าปรับทั้งห้อง + เครดิตรวมของทุกฝ่ายที่พบในบิล/ใบเสร็จ (ไม่ดูแค่ผู้เช่าปัจจุบัน — ผูกผิดคนจะโผล่ตรงนี้)
  var measureAll = function (room, inv, pay) {
    var seen = {}, parties = [], credit = 0;
    var add = function (x) {
      if (!billTenantNorm_(x.name)) return;                 // ชื่อว่างจับคู่ได้ทุกคน — นับซ้ำไม่ได้
      var k = x.tenancyId ? 'T' + x.tenancyId : 'N' + billTenantNorm_(x.name);
      if (!seen[k]) { seen[k] = true; parties.push(x); }
    };
    inv.forEach(function (r) { if (String(r.room) === room && r.status === 'ออกแล้ว') add(billPartyInv_(r)); });
    pay.forEach(function (r) { if (String(r.room) === room && r.status === 'ยืนยันแล้ว') add(billPartyPay_(r)); });
    parties.forEach(function (x) { credit += Math.max(0, billPayCredit_(room, inv, pay, '', x)); });
    var all = measure(room, inv, pay);
    return { outstanding: all.outstanding, lateFee: all.lateFee, credit: credit, parties: parties.length };
  };
  var balances = [], diffs = [], seenRoom = {};
  var roomList = roomRows.map(function (r) { return String(r.room); });
  invRows.concat(payRows).forEach(function (r) { var k = String(r.room); if (roomList.indexOf(k) < 0) roomList.push(k); });
  roomList.sort(tenRoomCmp_).forEach(function (room) {
    if (seenRoom[room]) return;
    seenRoom[room] = true;
    var rr = roomBy[room], cur = currentBy[room];
    var before = measure(room, invRows, payRows, tenText_(rr ? rr.tenant : ''));
    var afterParty = cur ? { name: nameOf(cur), tenancyId: String(cur.id) } : { name: tenText_(rr ? rr.tenant : ''), tenancyId: '' };
    var after = measure(room, invAfter, payAfter, afterParty);
    var allB = measureAll(room, invRows, payRows), allA = measureAll(room, invAfter, payAfter);
    // รายฝ่าย (ตามชื่อบนบิล/ใบเสร็จ): ยอดของแต่ละชื่อ ก่อน (เทียบชื่อ) vs หลัง (เทียบการเข้าพัก) ต้องเท่ากัน — ข้ามชื่อที่มีหลายการเข้าพัก (นับซ้ำ)
    var nameSet = {}, partyDiff = [];
    invRows.forEach(function (r) { if (String(r.room) === room && billTenantNorm_(r.tenant)) nameSet[billTenantNorm_(r.tenant)] = true; });
    payRows.forEach(function (r) { if (String(r.room) === room && billTenantNorm_(r.payer)) nameSet[billTenantNorm_(r.payer)] = true; });
    Object.keys(nameSet).forEach(function (nm) {
      var mine = (byRoom[room] || []).filter(function (t) { return billTenantNorm_(nameOf(t)) === nm; });
      if (mine.length > 1) return;
      var pb = measure(room, invRows, payRows, nm);
      var pa = measure(room, invAfter, payAfter, { name: nm, tenancyId: mine.length ? String(mine[0].id) : '' });
      if (pb.outstanding !== pa.outstanding || pb.credit !== pa.credit || pb.lateFee !== pa.lateFee) partyDiff.push(nm);
    });
    var same = before.outstanding === after.outstanding && before.credit === after.credit && before.lateFee === after.lateFee &&
      allB.outstanding === allA.outstanding && allB.credit === allA.credit && allB.lateFee === allA.lateFee && !partyDiff.length;
    if (before.outstanding || before.credit || before.lateFee || after.outstanding || after.credit || after.lateFee || allB.credit || allA.credit || !same) balances.push({ room: room, before: before, after: after, all: { before: allB, after: allA }, partyDiff: partyDiff, same: same });
    if (!same) diffs.push(room);
  });

  var finishReport = function (rep) { rep.previewKey = tenPreviewKey_(rep); return rep; };
  var counts = {
    tenants: newTenants.length, tenancies: newTenancies.length, fromHorga: newTenancies.filter(function (t) { return t.source === 'horga'; }).length, fromRooms: fromRooms.length,
    invoicesLinked: Object.keys(invLink).length, paymentsLinked: Object.keys(payLink).length
  };
  return {
    plan: { tenants: newTenants, tenancies: newTenancies, invLink: invLink, payLink: payLink, merges: merges },
    report: finishReport({ counts: counts, current: current, conflicts: conflicts, mismatches: mismatches, roomsSkipped: roomsSkipped, unlinkedInvoices: unlinkedInv, unlinkedPayments: unlinkedPay,
      merged: merges.map(function (m) { return { room: m.room, name: m.name, tenancyId: m.tenancyId }; }), moveOutsFilled: moveOutsFilled,
      balances: balances, diffRooms: diffs, balanced: diffs.length === 0, alreadyMigrated: tenancyMigrated_() })
  };
}

/** ดูตัวอย่าง (ไม่บันทึกอะไรเลย) */
function tenancyMigratePreview_() {
  return tenancyMigratePlan_().report;
}

/** ยืนยัน: เขียนผู้เช่า/การเข้าพักใหม่ แล้วผูกบิล/ใบเสร็จ (รันซ้ำไม่สร้างซ้ำ) · ยอดก่อน-หลังไม่เท่ากัน → ไม่ทำ เว้นแต่ p.acceptDifferences === true */
function tenancyMigrateApply_(p, role, by) {
  requireBillHost_();
  var res = tenancyMigratePlan_(), plan = res.plan;
  var given = p && p.previewKey !== undefined && p.previewKey !== null ? String(p.previewKey) : '';
  if (!given) throw new Error('ต้องกด "ดูตัวอย่าง" ก่อน แล้วยืนยันด้วยตัวอย่างนั้น');
  if (given !== res.report.previewKey) throw new Error('ข้อมูลเปลี่ยนไปหลังดูตัวอย่าง — กรุณากด "ดูตัวอย่าง" ใหม่ แล้วตรวจก่อนยืนยันอีกครั้ง');
  if (!res.report.balanced && p && p.acceptDifferences === true && !given) throw new Error('ต้องดูตัวอย่างก่อน แล้วยืนยันด้วยตัวอย่างนั้น (ยอดต่างกันใน ' + res.report.diffRooms.length + ' ห้อง)');
  if (!res.report.balanced && !(p && p.acceptDifferences === true)) {
    throw new Error('ยอดค้าง/เครดิต/ค่าปรับก่อนและหลังย้ายไม่เท่ากันใน ' + res.report.diffRooms.length + ' ห้อง (' + res.report.diffRooms.slice(0, 6).join(', ') + ') — ตรวจตัวอย่างก่อน แล้วค่อยยืนยันทั้งที่ต่างกัน');
  }
  plan.merges.forEach(function (m) {
    var tr = findRow_(SHEETS.TENANCIES, m.tenancyId), tn = findRow_(SHEETS.TENANTS, m.tenantId);
    if (tr && m.patch && m.patch.moveInDate !== undefined) moveInDatePlan_(tr, m.patch.moveInDate);   // เติมวันเข้าพักเปลี่ยนเดือนไม่ได้ถ้ามีใบ RI ที่ออกแล้ว
    if (tr) updateRow_(SHEETS.TENANCIES, tr._row, Object.assign({}, tr, m.patch, { updatedAt: new Date().toISOString(), updatedBy: by }));
    if (tn) updateRow_(SHEETS.TENANTS, tn._row, Object.assign({}, tn, m.tenantPatch, { updatedAt: new Date().toISOString(), updatedBy: by }));
  });
  plan.tenants.forEach(function (t) { insertRow_(SHEETS.TENANTS, t); });
  plan.tenancies.forEach(function (t) { insertRow_(SHEETS.TENANCIES, t); });
  var linkedInv = 0, linkedPay = 0;
  readRows_(SHEETS.BILL_INVOICES).forEach(function (r) {
    var id = plan.invLink[String(r.id)];
    if (!id || String(r.tenancyId || '')) return;
    updateRow_(SHEETS.BILL_INVOICES, r._row, Object.assign({}, r, { tenancyId: id }));    // ไม่แตะ updatedAt (ไม่ให้ร่างที่เปิดค้างชนกัน)
    linkedInv++;
  });
  readRows_(SHEETS.BILL_PAYMENTS).forEach(function (r) {
    var id = plan.payLink[String(r.id)];
    if (!id || String(r.payerTenancyId || '')) return;
    updateRow_(SHEETS.BILL_PAYMENTS, r._row, Object.assign({}, r, { payerTenancyId: id }));
    linkedPay++;
  });
  try { PropertiesService.getScriptProperties().setProperty(TENANCY_MIGRATED_PROP, new Date().toISOString()); } catch (e) { console.error('tenancy migrated flag -> ' + e); }
  logActivity_('ย้ายข้อมูลผู้เช่า', 'ผู้เช่า ' + plan.tenants.length + ' · การเข้าพัก ' + plan.tenancies.length, 'ผูกบิล ' + linkedInv + ' · ใบเสร็จ ' + linkedPay);
  return { created: { tenants: plan.tenants.length, tenancies: plan.tenancies.length }, merged: plan.merges.length, linked: { invoices: linkedInv, payments: linkedPay }, report: res.report };
}
