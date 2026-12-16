/**
 * MoveOut.gs — ย้ายออก / ผู้เช่าหนี · ใบย้ายออก RO (เฟส 2e)
 * RO เก็บในตาราง MoveInReceipts (kind 'RO' · Cloudflare อย่างเดียว) · รายละเอียดการเงินอยู่ในช่อง meta (JSON) · เงินเป็นสตางค์จำนวนเต็มตลอด
 * ผู้ดูแลเท่านั้น (moveout.* อยู่ใน ADMIN_ONLY_ACTIONS และตรวจซ้ำที่นี่) · RO สร้าง/แก้/ยืนยัน/ยกเลิกผ่าน moveout.* เท่านั้น (movein.* ปฏิเสธ RO)
 *
 * เงินประกัน D = Σ บรรทัด deposit ของ RD ที่ออกแล้ว (ไม่มี RD = Tenancies.depositSatang จาก Horga)
 *   avail = D − ΣRC ที่หักเงินประกัน · fromDeposit = min(ยอด RO, avail) · extraDue = ยอด RO − fromDeposit
 *   ปกติ: refund = avail − fromDeposit · หนี: forfeit = clamp(ที่ส่งมา ?? ที่เหลือทั้งหมด, 0, ที่เหลือ) · refund = ที่เหลือ − forfeit
 * รายรับ (Finance): เงินประกันที่หัก/ยึดเป็นรายรับ "รายรับอื่น ๆ" ช่องทาง หักเงินประกัน (ไม่ใช่เงินสด ไม่นับ VAT) · ส่วนที่คืนไม่ใช่รายรับ-รายจ่าย
 * ค่าที่คิดจากเซิร์ฟเวอร์ทั้งหมด (ยอดมิเตอร์ ยอดหัก/คืน/ยึด) คำนวณใหม่ตอนบันทึก/ยืนยัน — ค่าจากหน้าจอไม่ถูกเชื่อ
 */

var MOVEOUT_DEDUCT_CHANNEL = 'หักเงินประกัน';
var MOVEOUT_MODES = ['normal', 'abscond'];
var MOVEOUT_REASONS = { normal: 'ย้ายออก', abscond: 'หนี' };
var MOVEOUT_LINE_KEY_RE = /^(clean_\d{1,3}|asset_\d{1,3}|custom|discount)$/;
var MOVEOUT_ITEMS_MAX = 40;

function moveOutAdmin_(role) {
  if (role !== ROLE.ADMIN) throw new Error('เฉพาะผู้ดูแลเท่านั้นที่ทำรายการย้ายออกได้');
}

/* ------------------------------------------------------------------ */
/*  ค่าตั้ง: รายการใบย้ายออก · ราคาทรัพย์สินเสียหาย                          */
/* ------------------------------------------------------------------ */

/** ข้อความหนึ่งบรรทัดต่อหนึ่งรายการ "ชื่อ | บาท" หรือ JSON (อาร์เรย์ {label,baht} / อ็อบเจ็กต์ {ชื่อ: บาท}) → [{label, baht}] */
function moveOutParsePriceList_(v, label) {
  var list;
  if (Array.isArray(v)) list = v;
  else if (v && typeof v === 'object') list = Object.keys(v).map(function (k) { return { label: k, baht: v[k] }; });
  else {
    var s = String(v === null || v === undefined ? '' : v).replace(/^\s+|\s+$/g, '');
    if (s.charAt(0) === '[' || s.charAt(0) === '{') {
      var parsed;
      try { parsed = JSON.parse(s); } catch (e) { throw new Error(label + ': รูปแบบไม่ถูกต้อง'); }
      if (!parsed || typeof parsed !== 'object') throw new Error(label + ': รูปแบบไม่ถูกต้อง');
      return moveOutParsePriceList_(parsed, label);
    }
    list = s ? s.split(/\r?\n/) : [];
  }
  var out = [], seen = {};
  list.forEach(function (x) {
    var name, raw;
    if (typeof x === 'string') {
      if (!x.replace(/\s/g, '')) return;
      var i = x.lastIndexOf('|');
      name = i < 0 ? x : x.slice(0, i);
      raw = i < 0 ? '' : x.slice(i + 1);
    } else if (x && typeof x === 'object') { name = x.label; raw = x.baht; }
    else throw new Error(label + ': รูปแบบไม่ถูกต้อง');
    name = billCleanText_(name, label + ' ชื่อรายการ', MOVEIN_LABEL_MAX, false);
    var rawTxt = String(raw === null || raw === undefined ? '' : raw).trim();
    if (!name) { if (rawTxt) throw new Error(label + ': มีราคาแต่ไม่มีชื่อรายการ'); return; }
    var baht = 0;
    if (rawTxt) {
      baht = billFiniteNum_(rawTxt);
      if (baht === null || baht < 0) throw new Error(label + ': ราคาของ "' + name + '" ต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
      if (billOverTwoDec_(baht)) throw new Error(label + ': ราคาของ "' + name + '" ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง');
      if (baht > BILL_INV_EXTRA_MAX_BAHT) throw new Error(label + ': ราคาของ "' + name + '" สูงเกินไป');
    }
    if (seen[name]) return;
    seen[name] = true;
    out.push({ label: name, baht: baht });
  });
  if (out.length > MOVEOUT_ITEMS_MAX) throw new Error(label + ': มีได้ไม่เกิน ' + MOVEOUT_ITEMS_MAX + ' รายการ');
  return out;
}

function moveOutCleanItems_(v, label) { return moveOutParsePriceList_(v, label); }

function moveOutCleanPrices_(v, label) {
  var map = {};
  moveOutParsePriceList_(v, label).forEach(function (x) { map[x.label] = x.baht; });
  return map;
}

/** รายการใบย้ายออกที่ตั้งไว้ → [{label, baht}] (เสีย = ค่าเริ่มต้น) */
function moveOutPresetItems_() {
  var raw = billBuildingValues_().bill_moveout_items;
  try { return moveOutCleanItems_(raw, 'รายการใบย้ายออก'); } catch (e) { return []; }
}

/** ราคาทรัพย์สินเสียหาย → { ชื่อ: บาท } */
function moveOutAssetPrices_() {
  try { return moveOutCleanPrices_(billBuildingValues_().room_asset_prices, 'ราคาทรัพย์สิน'); } catch (e) { return {}; }
}

/* ------------------------------------------------------------------ */
/*  ตัวช่วยอ่านข้อมูล                                                     */
/* ------------------------------------------------------------------ */

function moveOutRows_() {
  return hostSheets_().indexOf(SHEETS.MOVEIN_RECEIPTS) >= 0 ? readRows_(SHEETS.MOVEIN_RECEIPTS) : [];
}

/** ใบ RO ที่ยังใช้งานของการเข้าพัก (ร่างหรือออกแล้ว — ยกเลิกไม่นับ) */
function moveOutLiveRo_(tenancyId, rows) {
  return (rows || moveOutRows_()).filter(function (r) { return r.kind === 'RO' && String(r.tenancyId) === String(tenancyId) && r.status !== 'ยกเลิก'; })[0] || null;
}

/** ใบ RO ที่ออกแล้วของการเข้าพัก · ไม่มี = null */
function moveOutIssuedFor_(tenancyId) {
  if (!tenancyId || !onCloudflare_()) return null;
  var ro = moveOutLiveRo_(tenancyId);
  return ro && ro.status === 'ออกแล้ว' ? ro : null;
}

function moveOutMeta_(row) {
  var m = billInvParse_(row ? row.meta : '', {});
  return m && typeof m === 'object' && !Array.isArray(m) ? m : {};
}

function moveOutFinanceIds_(row) {
  var ids = moveOutMeta_(row).financeIds;
  return Array.isArray(ids) ? ids.map(String) : [];
}

/** เงินประกัน D (สตางค์) + ที่มา · RD ที่ออกแล้วมาก่อน ไม่มี = เงินประกันในสัญญา (Horga) */
function moveOutDeposit_(tn, rows) {
  if (!tn) return { satang: 0, source: 'none', docNo: '', inherited: 0 };
  var sum = 0, found = false, docs = [];
  var inh = transferInheritedSatang_(tn), moved = String(tn.movedFromTenancyId || '') !== '';     // ย้ายห้องมา (เฟส 2f): เงินประกันคงเหลือของห้องเดิมตามมา + ใบ RD ของห้องนี้
  rows.forEach(function (r) {
    if (r.kind !== 'RD' || r.status !== 'ออกแล้ว' || String(r.tenancyId) !== String(tn.id)) return;
    found = true;
    sum += moveInRowDeposit_(r);
    docs.push(String(r.docNo));
  });
  if (found) return { satang: inh + sum, source: 'RD', docNo: docs.join(', '), inherited: inh };
  if (moved) return { satang: inh, source: 'transfer', docNo: String(tn.depositDocNo || ''), inherited: inh };
  return { satang: Math.max(0, Math.round(billNum_(tn.depositSatang))), source: 'tenancy', docNo: String(tn.depositDocNo || '') };
}

/** RC ที่หักจากเงินประกัน (ยืนยันแล้ว) ของการเข้าพัก → { total, list } */
function moveOutDeducted_(tenancyId, payRows, invRows) {
  var total = 0, list = [], invNo = {};
  (invRows || []).forEach(function (i) { invNo[String(i.id)] = String(i.docNo); });
  payRows.forEach(function (r) {
    if (r.status !== 'ยืนยันแล้ว' || r.channel !== MOVEOUT_DEDUCT_CHANNEL || String(r.payerTenancyId) !== String(tenancyId)) return;
    var sat = Math.round(billNum_(r.amount));
    total += sat;
    list.push({ id: r.id, docNo: String(r.docNo), payDate: String(r.payDate).slice(0, 10), satang: sat, invoices: billPayAllocs_(r).map(function (a) { return String(a.docNo || invNo[a.invId] || ''); }) });
  });
  return { total: total, list: list };
}

/** จุดเริ่มนับมิเตอร์ล่าสุดก่อนวันย้ายออก (ตั้งต้น/ประจำเดือน/ย้ายออก ที่ readAt ≤ วันย้ายออก) · ไม่มี = null · ฟังก์ชันล้วน ใช้ซ้ำใน 2f */
function moveOutMeterStartFrom_(meterRows, room, kind, moveOutDate) {
  var best = null;
  meterRows.forEach(function (m) {
    if (String(m.room) !== String(room) || m.kind !== kind) return;
    var ord = ['ตั้งต้น', 'ประจำเดือน', 'ย้ายออก'].indexOf(m.type);
    if (ord < 0 || !billMeterHasValue_(m.value)) return;
    var at = tenIsDate_(String(m.readAt || '').slice(0, 10)) ? String(m.readAt).slice(0, 10) : String(m.month) + (m.type === 'ประจำเดือน' ? '-31' : '-01');
    if (at > moveOutDate) return;
    if (!best || at > best.at || (at === best.at && ord >= best.ord)) best = { at: at, ord: ord, row: m };
  });
  return best ? { value: billNum_(best.row.value), readAt: best.at, type: best.row.type, month: String(best.row.month) } : null;
}

function moveOutMeterStart_(room, kind, moveOutDate) {
  return moveOutMeterStartFrom_(readRows_(SHEETS.BILL_METERS), room, kind, moveOutDate);
}

/** ค่าน้ำ/ค่าไฟของ units หน่วย ตามวิธีคิดของห้องนั้น (ตัวเดียวกับบิล: billRoomCfg_ + billUtilityCharge_ + ราคาจากบิลจริงของเดือนนั้น) → { satang|null, text, reason } */
function moveOutUtilCharge_(side, kind, room, month, units) {
  var br = readRows_(SHEETS.BILL_ROOMS).filter(function (r) { return String(r.room) === String(room); })[0];
  var name = side === 'elec' ? 'ไฟ' : 'น้ำ';
  var method = br ? br[side + 'Method'] : '';
  if (!method) return { satang: null, text: '', reason: 'ห้อง ' + room + ' ยังไม่ได้ตั้งวิธีคิดค่า' + name };
  if (!billMethodUsesUnits_(method)) return { satang: 0, text: method + ' — ไม่คิดแยกในใบย้ายออก', reason: '' };
  var cfg = billRoomCfg_(br, side);
  var bills = readRows_(SHEETS.BILL_UTILITIES).filter(function (u) { return String(u.month) === month && u.kind === kind; });
  var billRate = billRateFromBills_(bills);
  if (billRate !== null) cfg.billRate = billRate;
  // ใบย้ายออก: หน่วย × ราคาต่อหน่วยเท่านั้น — ไม่ใช้ขั้นต่ำ/เหมา/ขั้นบันได (บิลของผู้เช่าคนถัดไปจัดการเอง) · ไม่มีราคาต่อหน่วย = ให้เจ้าของพิมพ์ยอดเอง
  var unitRate = billNum_(cfg.rate) > 0 ? cfg.rate : (billNum_(cfg.billRate) > 0 ? cfg.billRate : null);
  if (unitRate === null) return { satang: null, text: '', reason: 'ห้อง ' + room + ' ไม่มีราคาต่อหน่วยของค่า' + name + ' (ตั้งไว้เป็นขั้นต่ำ/ขั้นบันได/ตามบิลจริงที่ยังไม่มีบิลเดือนนี้)' };
  var ch = billUtilityCharge_('คิดตามจริง', { rate: unitRate }, units, br.persons);
  if (ch.incomplete) return { satang: null, text: ch.text, reason: 'ค่า' + name + ': ' + ch.text };
  return { satang: ch.satang, text: ch.text, reason: '' };
}

/* ------------------------------------------------------------------ */
/*  คำนวณ (ใช้ซ้ำใน 2f ย้ายห้อง)                                          */
/* ------------------------------------------------------------------ */

/** ฟังก์ชันล้วน: ยอดหัก/คืน/ยึด จากเงินประกัน D · ที่หักไปแล้ว ded · ยอดใบ amount · mode · ยอดยึดที่ส่งมา (หนี) */
function moveOutMoney_(D, ded, amount, mode, forfeitInput) {
  var avail = Math.max(0, D - ded);
  var fromDeposit = Math.min(amount, avail), extraDue = amount - fromDeposit;
  var left = avail - fromDeposit, forfeit = 0, refund = left;
  if (mode === 'abscond') {
    var f = (forfeitInput === null || forfeitInput === undefined) ? left : forfeitInput;
    forfeit = Math.max(0, Math.min(f, left));
    refund = left - forfeit;
  }
  return { avail: avail, fromDeposit: fromDeposit, extraDue: extraDue, forfeit: forfeit, refund: refund };
}

function moveOutCleanSatangOpt_(v, label) {
  if (v === undefined || v === null || v === '') return null;
  var n = typeof v === 'number' ? v : (typeof v === 'string' && /^-?\d+$/.test(v.trim()) ? Number(v.trim()) : NaN);
  if (!isFinite(n) || Math.floor(n) !== n || n < 0) throw new Error(label + ': ต้องเป็นจำนวนสตางค์เต็มตั้งแต่ 0 ขึ้นไป');
  if (n > BILL_INV_EXTRA_MAX_BAHT * 100) throw new Error(label + ': สูงเกินไป (ไม่เกิน ' + BILL_INV_EXTRA_MAX_BAHT + ' บาท)');
  return n;
}

/** บรรทัดที่ผู้ใช้เพิ่ม (ค่าทำความสะอาด/ทรัพย์สิน/อื่น ๆ/ส่วนลด) — elec/water ไม่รับจากหน้าจอ (เซิร์ฟเวอร์สร้างเอง) */
function moveOutCleanUserLines_(v) {
  var list = Array.isArray(v) ? v : billInvParse_(v, []);
  if (!Array.isArray(list)) throw new Error('รายการ: รูปแบบไม่ถูกต้อง');
  var out = [];
  list.forEach(function (l, i) {
    l = l || {};
    if (l.key === 'elec' || l.key === 'water' || /^carry_/.test(String(l.key))) return;
    var n = 'รายการบรรทัดที่ ' + (i + 1);
    var key = String(l.key === undefined || l.key === null ? '' : l.key).trim();
    if (!MOVEOUT_LINE_KEY_RE.test(key)) throw new Error(n + ': รหัสรายการไม่ถูกต้อง');
    var sat = moveInCleanSatang_(l.satang, n);
    if (key === 'discount' ? sat > 0 : (key !== 'custom' && sat < 0)) throw new Error(n + (key === 'discount' ? ': ส่วนลดต้องเป็นจำนวนลบ' : ': ยอดต้องเป็นจำนวนบวก'));
    out.push({ key: key, label: billCleanText_(l.label, n + ' ชื่อ', MOVEIN_LABEL_MAX, true), satang: sat });
  });
  return out;
}

/** มีคู่ ถอดมิเตอร์เก่า/มิเตอร์ใหม่ ของห้อง/ชนิด/เดือนนี้ไหม */
function moveOutMeterSwapped_(meterRows, room, kind, month) {
  return meterRows.some(function (m) { return String(m.room) === String(room) && m.kind === kind && String(m.month) === month && m.type === 'ถอดมิเตอร์เก่า' && billMeterHasValue_(m.value); });
}

/** บรรทัดค่าไฟ/ค่าน้ำ (ฝั่งเซิร์ฟเวอร์) → { line|null, meta|null } */
function moveOutUtilLine_(side, tn, input, moveOutDate, meterRows) {
  var kind = side === 'elec' ? 'ไฟ' : 'น้ำ', name = side === 'elec' ? 'ไฟฟ้า' : 'น้ำประปา';
  var after = billMeterCleanInt_(input[side === 'elec' ? 'meterElecAfter' : 'meterWaterAfter'], 'เลขมิเตอร์' + name + 'ตอนย้ายออก');
  var override = moveOutCleanSatangOpt_(input[side + 'Satang'], 'ยอดค่า' + name);
  if (after === null && override === null) return { line: null, meta: null };
  var start = moveOutMeterStartFrom_(meterRows, tn.room, kind, moveOutDate);
  var meta = { before: start ? start.value : null, after: after, units: null, rateNote: '', override: override !== null };
  // เปลี่ยนมิเตอร์ในเดือนที่ย้ายออก: ระบบนับหน่วยและบันทึกเลขย้ายออกให้เองไม่ได้ → เจ้าของพิมพ์ยอดเอง (จะไม่มีเลข "ย้ายออก" ลงตารางมิเตอร์ของมิเตอร์ชนิดนี้)
  var swapped = moveOutMeterSwapped_(meterRows, tn.room, kind, String(moveOutDate).slice(0, 7));
  if (swapped) {
    if (override === null) throw new Error('ห้อง ' + tn.room + ' เปลี่ยนมิเตอร์' + name + 'ในเดือนที่ย้ายออก — ระบบนับหน่วยให้เองไม่ได้ พิมพ์ยอดค่า' + name + 'เอง (จะไม่บันทึกเลขมิเตอร์ตอนย้ายออกลงตารางมิเตอร์)');
    meta.noMeterRow = true; meta.after = null; after = null;
    meta.rateNote = 'กรอกยอดเอง (เปลี่ยนมิเตอร์ในเดือนนี้)';
    return { line: override > 0 ? { key: side, label: 'ค่า' + name + ' (กรอกยอดเอง · เปลี่ยนมิเตอร์ในเดือนนี้)', satang: override } : null, meta: meta };
  }
  if (after !== null && start) meta.units = after - start.value;
  var satang;
  if (override !== null) {
    satang = override;
    meta.rateNote = 'กรอกยอดเอง';
  } else {
    if (!start) throw new Error('ห้อง ' + tn.room + ' ยังไม่มีเลขมิเตอร์' + name + 'ก่อนวันย้ายออกให้เริ่มนับ — พิมพ์ยอดค่า' + name + 'เอง');
    if (meta.units < 0) throw new Error('เลขมิเตอร์' + name + 'ตอนย้ายออก (' + after + ') น้อยกว่าเลขเริ่มนับ (' + start.value + ') — ตรวจเลข หรือพิมพ์ยอดค่า' + name + 'เอง');
    var ch = moveOutUtilCharge_(side, kind, tn.room, String(moveOutDate).slice(0, 7), meta.units);
    if (ch.satang === null) throw new Error(ch.reason + ' — พิมพ์ยอดค่า' + name + 'เอง');
    satang = ch.satang;
    meta.rateNote = ch.text;
  }
  var label = 'ค่า' + name + (meta.before !== null && after !== null ? ' (เลขมิเตอร์ ' + meta.before + ' → ' + after + (meta.units !== null ? ', ' + meta.units + ' หน่วย' : '') + ')' : '');
  return { line: satang > 0 ? { key: side, label: label, satang: satang } : null, meta: meta };
}

/**
 * คำนวณใบย้ายออกทั้งใบจากข้อมูลล่าสุด (ฟังก์ชันที่ 2f ย้ายห้องใช้ซ้ำ)
 * input = { mode, moveOutDate, meterElecAfter?, meterWaterAfter?, elecSatang?, waterSatang?, lines, forfeitSatang? }
 * → { mode, moveOutDate, lines, amount, meta }  (meta ยังไม่มี financeIds / refund)
 */
function moveOutCalc_(tn, input, rows, payRows, invRows, meterRows) {
  input = input || {};
  var mode = String(input.mode || 'normal').trim();
  if (MOVEOUT_MODES.indexOf(mode) < 0) throw new Error('ประเภทการย้ายออก: ต้องเป็น ย้ายออก หรือ ผู้เช่าหนี');
  var moveOutDate = cleanDate_(input.moveOutDate, 'วันที่ย้ายออก', true);
  var start = tenText_(tn.moveInDate || tn.contractStart);
  if (start && moveOutDate < start) throw new Error('วันที่ย้ายออก: ต้องไม่ก่อนวันที่เข้าพัก');
  var lines = [];
  var el = moveOutUtilLine_('elec', tn, input, moveOutDate, meterRows), wa = moveOutUtilLine_('water', tn, input, moveOutDate, meterRows);
  if (el.line) lines.push(el.line);
  if (wa.line) lines.push(wa.line);
  lines = lines.concat(moveOutCleanUserLines_(input.lines));
  if (!input.skipCarry) lines = lines.concat(transferCarryMoveOutLines_(tn));       // รายการยกยอดจากการย้ายห้องที่ยังรอ (เฟส 2f) เข้าใบย้ายออก
  if (lines.length > MOVEIN_LINES_MAX) throw new Error('รายการ: มีได้ไม่เกิน ' + MOVEIN_LINES_MAX + ' บรรทัด');
  var amount = 0;
  lines.forEach(function (l) { amount += l.satang; });
  if (amount < 0) throw new Error('รายการ: ยอดรวมติดลบไม่ได้ (ส่วนลดมากกว่ายอดรวม)');
  var forfeitInput = moveOutCleanSatangOpt_(input.forfeitSatang, 'ยอดที่ยึดเงินประกัน');
  var dep = moveOutDeposit_(tn, rows), ded = moveOutDeducted_(tn.id, payRows, invRows);
  var money = moveOutMoney_(dep.satang, ded.total, amount, mode, forfeitInput);
  var meta = {
    mode: mode, moveOutDate: moveOutDate, elec: el.meta, water: wa.meta,
    depositSatang: dep.satang, depositSource: dep.source, deductedRc: ded.list.map(function (d) { return { docNo: d.docNo, satang: d.satang }; }), deductedSatang: ded.total,
    availSatang: money.avail, fromDepositSatang: money.fromDeposit, extraDueSatang: money.extraDue, forfeitSatang: money.forfeit, refundSatang: money.refund,
    refund: null, financeIds: [], extraPaid: false,
    input: { meterElecAfter: input.meterElecAfter === undefined ? '' : input.meterElecAfter, meterWaterAfter: input.meterWaterAfter === undefined ? '' : input.meterWaterAfter,
             elecSatang: input.elecSatang === undefined ? '' : input.elecSatang, waterSatang: input.waterSatang === undefined ? '' : input.waterSatang, forfeitSatang: forfeitInput }
  };
  return { mode: mode, moveOutDate: moveOutDate, lines: lines, amount: amount, meta: meta };
}

/** คำนวณใหม่จากร่างที่เก็บไว้ (บรรทัดของผู้ใช้ + ข้อมูลนำเข้าใน meta.input) ด้วยข้อมูลล่าสุด */
function moveOutRecalc_(tn, row) {
  var meta = moveOutMeta_(row), inp = meta.input || {};
  var user = billInvParse_(row.lines, []).filter(function (l) { return l && l.key !== 'elec' && l.key !== 'water' && !/^carry_/.test(String(l.key)); });
  return moveOutCalc_(tn, {
    mode: meta.mode, moveOutDate: tn.status !== TENANCY_ACTIVE && tenIsDate_(tn.moveOutDate) ? String(tn.moveOutDate) : meta.moveOutDate, meterElecAfter: inp.meterElecAfter, meterWaterAfter: inp.meterWaterAfter,
    elecSatang: inp.elecSatang, waterSatang: inp.waterSatang, forfeitSatang: inp.forfeitSatang, lines: user
  }, moveOutRows_(), readRows_(SHEETS.BILL_PAYMENTS), readRows_(SHEETS.BILL_INVOICES), readRows_(SHEETS.BILL_METERS));
}

function moveOutView_(row) { return moveInView_(row, true, true); }

/* ------------------------------------------------------------------ */
/*  คำสั่ง                                                               */
/* ------------------------------------------------------------------ */

function moveOutTenancy_(tenancyId) {
  var tn = findRow_(SHEETS.TENANCIES, String(tenancyId || '').trim());
  if (!tn) throw new Error('ไม่พบการเข้าพักนี้');
  return tn;
}

/** p = { tenancyId, moveOutDate?, role } → ข้อมูลทั้งหมดสำหรับแท็บ "ย้ายออก" */
function moveOutGet_(p) {
  requireBillHost_();
  p = p || {};
  moveOutAdmin_(p.role);
  tenancyAutoEnd_();                                         // ถึงวันย้ายออกแล้วให้จบก่อนแสดง
  var tn = moveOutTenancy_(p.tenancyId);
  var today = todayIso_(), tenants = tenantMap_(), tenant = tenants[String(tn.tenantId)];
  var rows = moveOutRows_(), payRows = readRows_(SHEETS.BILL_PAYMENTS), invRows = readRows_(SHEETS.BILL_INVOICES), meterRows = readRows_(SHEETS.BILL_METERS);
  var dep = moveOutDeposit_(tn, rows), ded = moveOutDeducted_(tn.id, payRows, invRows);
  var party = tenancyParty_(tn, tenants);
  var open = billPayOpenInvoices_(tn.room, invRows, payRows, party).map(function (o) {
    return { id: o.inv.id, docNo: String(o.inv.docNo), month: String(o.inv.month), total: Math.round(billNum_(o.inv.total)), paid: o.paid, remaining: o.remaining, dueDate: String(o.inv.dueDate || '') };
  });
  var live = moveOutLiveRo_(tn.id, rows);
  var issued = live && live.status === 'ออกแล้ว' ? live : null;
  var endedFixed = tn.status !== TENANCY_ACTIVE && tenIsDate_(tn.moveOutDate);      // จบการเข้าพักแล้ว: วันย้ายออกล็อกตามการเข้าพัก
  var moveOut = endedFixed ? String(tn.moveOutDate) : p.moveOutDate ? cleanDate_(p.moveOutDate, 'วันที่ย้ายออก', true) : (live ? String(moveOutMeta_(live).moveOutDate || today) : (tenIsDate_(tn.moveOutDate) ? String(tn.moveOutDate) : today));
  var billRoom = readRows_(SHEETS.BILL_ROOMS).filter(function (r) { return String(r.room) === String(tn.room); })[0];
  var meters = {
    elec: moveOutMeterStartFrom_(meterRows, tn.room, 'ไฟ', moveOut),
    water: moveOutMeterStartFrom_(meterRows, tn.room, 'น้ำ', moveOut),
    hasWater: !!(billRoom && billRoom.waterMethod && billMethodUsesUnits_(billRoom.waterMethod))
  };
  var warnings = [];
  var mo = moveOut.slice(0, 7);
  var prevMo = billMonthAdd_(mo, -1);
  var lateRead = meterRows.some(function (m) { return String(m.room) === String(tn.room) && m.type === 'ประจำเดือน' && (String(m.month) === mo || String(m.month) === prevMo) && billMeterHasValue_(m.value) && tenIsDate_(String(m.readAt || '').slice(0, 10)) && String(m.readAt).slice(0, 10) > moveOut; });
  if (lateRead) warnings.push('มีเลขประจำเดือนหลังวันย้ายออกแล้ว — ใบแจ้งหนี้ของผู้เช่าคนนี้อาจรวมค่าไฟช่วงนี้ไปแล้ว ตรวจก่อนออกใบย้ายออก');
  if (!issued && tenancyDepositPending_(tn, today)) warnings.push('ผู้เช่าย้ายออกเมื่อ ' + tn.moveOutDate + ' แล้ว แต่ยังไม่สรุปเงินประกัน — ออกใบย้ายออกเพื่อหัก/คืนเงินประกัน');
  var prices = moveOutAssetPrices_();
  var cond = {};
  ['in', 'out'].forEach(function (ph) {
    var rec = roomCondFind_(tn.id, ph);
    var items = rec ? billInvParse_(rec.items, []) : [];
    cond[ph] = { saved: !!rec, updatedAt: rec ? String(rec.updatedAt || '') : '', items: Array.isArray(items) ? items : [] };
  });
  var damaged = cond.out.items.filter(function (it) { return it && (it.present === false || it.ok === false); }).map(function (it) {
    return { label: String(it.label), baht: prices[it.label] === undefined ? 0 : prices[it.label], missing: it.present === false };
  });
  var cs = tenancyContractStatus_(Object.assign({}, tn, { status: TENANCY_ACTIVE }), today, tenancyWarnDays_());
  return {
    tenancy: { id: tn.id, room: String(tn.room), status: tn.status, tenantName: tenant ? tenText_(tenant.name) : '', moveInDate: tenText_(tn.moveInDate), moveOutDate: tenText_(tn.moveOutDate), endReason: tenText_(tn.endReason), roId: tenText_(tn.roId) },
    contract: { contractStart: tenText_(tn.contractStart), contractEnd: tenText_(tn.contractEnd), contractMonths: tn.contractMonths === '' ? null : tn.contractMonths, status: cs === TENANCY_ST_EXPIRED ? TENANCY_ST_EXPIRED : (cs === TENANCY_ST_NOEND ? TENANCY_ST_NOEND : TENANCY_ST_OK) },
    deposit: { satang: dep.satang, source: dep.source, docNo: dep.docNo },
    deducted: ded, availSatang: Math.max(0, dep.satang - ded.total),
    openInvoices: open, creditSatang: Math.max(0, billPayCredit_(tn.room, invRows, payRows, '', party)),
    ro: live ? moveOutView_(live) : null, issued: !!issued,
    cancelledRo: rows.filter(function (r) { return r.kind === 'RO' && r.status === 'ยกเลิก' && String(r.tenancyId) === String(tn.id) && r.docNo; }).map(function (r) { return { docNo: String(r.docNo), cancelledAt: String(r.cancelledAt || ''), cancelReason: String(r.cancelReason || '') }; }),
    meters: meters, moveOutDate: moveOut, warnings: warnings,
    presets: moveOutPresetItems_(), assetPrices: prices, damagedAssets: damaged, roomCond: cond,
    modes: MOVEOUT_MODES.slice(), today: today
  };
}

/** p = { tenancyId, invoiceId, satang, by, role } — ออก RC ตัดบิลค้างด้วยเงินประกัน (ช่องทาง หักเงินประกัน) */
function moveOutDeduct_(p) {
  requireBillHost_();
  p = p || {};
  moveOutAdmin_(p.role);
  var tn = moveOutTenancy_(p.tenancyId);
  transferCheckNoMoveOut_(tn);
  var rows = moveOutRows_();
  var live = moveOutLiveRo_(tn.id, rows);
  if (live && live.status === 'ออกแล้ว') throw new Error('ออกใบย้ายออก ' + live.docNo + ' แล้ว — ยกเลิกใบย้ายออกก่อนจึงจะหักบิลจากเงินประกันเพิ่มได้');
  var satang = billPayCleanAmount_(p.satang);
  var payRows = readRows_(SHEETS.BILL_PAYMENTS), invRows = readRows_(SHEETS.BILL_INVOICES);
  var tenants = tenantMap_(), party = tenancyParty_(tn, tenants);
  var open = billPayOpenInvoices_(tn.room, invRows, payRows, party).filter(function (o) { return String(o.inv.id) === String(p.invoiceId); })[0];
  if (!open) throw new Error('ไม่พบบิลค้างชำระใบนี้ของผู้เช่าคนนี้');
  if (satang > open.remaining) throw new Error('หักเกินยอดค้างของบิล ' + open.inv.docNo + ' (ค้าง ' + billMoneyText_(open.remaining) + ' บาท)');
  var dep = moveOutDeposit_(tn, rows), ded = moveOutDeducted_(tn.id, payRows, invRows);
  var avail = Math.max(0, dep.satang - ded.total);
  if (satang > avail) throw new Error('หักเกินเงินประกันคงเหลือ (เงินประกัน ' + billMoneyText_(dep.satang) + ' บาท หักไปแล้ว ' + billMoneyText_(ded.total) + ' บาท คงเหลือ ' + billMoneyText_(avail) + ' บาท)');
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  var row = {
    id: uid_('BP'), status: 'รอตรวจ', docNo: '', room: String(tn.room), payer: party.name, payerTenancyId: String(tn.id), payDate: todayIso_(), amount: satang,
    channel: MOVEOUT_DEDUCT_CHANNEL, accountId: '', slipRef: '', slips: [], allocations: '[]', creditAdded: 0,
    replacesDocNo: '', financeId: '', note: p.note ? String(p.note) : 'หักจากเงินประกัน ห้อง ' + tn.room, confirmedBy: '', confirmedAt: '', cancelReason: '', cancelledBy: '', cancelledAt: '',
    history: '[]', updatedAt: nowIso
  };
  var done = billPayConfirmObj_(row, payRows, invRows, nowIso, by, 'หักจากเงินประกัน', { onlyInvId: open.inv.id, finChannel: MOVEOUT_DEDUCT_CHANNEL });
  var saved;
  try { saved = insertRow_(SHEETS.BILL_PAYMENTS, done.obj); } catch (e) {
    try { deleteFinance_(done.obj.financeId); } catch (e2) { console.error('moveOut deduct rollback -> ' + e2); }
    throw e;
  }
  billRcHwCommit_(done);
  try { logActivity_('หักบิลจากเงินประกัน', tn.room, done.docNo + ' · ' + satang); } catch (e3) { console.error('moveOut deduct log -> ' + e3); }
  return { payment: billPayView_(saved, true), availSatang: avail - satang };
}

/** p = { input: { tenancyId, mode, moveOutDate, meterElecAfter?, meterWaterAfter?, elecSatang?, waterSatang?, lines, forfeitSatang?, note?, expectUpdatedAt? }, by, role } */
function moveOutDraftSave_(p) {
  requireBillHost_();
  p = p || {};
  moveOutAdmin_(p.role);
  var input = p.input || {};
  var tn = moveOutTenancy_(input.tenancyId);
  transferCheckNoMoveOut_(tn);
  if (tn.status !== TENANCY_ACTIVE) {                       // จบการเข้าพักแล้ว (ถึงวันย้ายออก/จบด้วย tenancy.end) แต่ยังไม่มีใบ → ออกใบได้ · วันย้ายออกล็อกตามการเข้าพัก
    if (!tenIsDate_(tn.moveOutDate)) throw new Error('การเข้าพักนี้จบไปแล้วแต่ไม่มีวันย้ายออก — ออกใบย้ายออกไม่ได้');
    if (input.moveOutDate !== undefined && input.moveOutDate !== null && String(input.moveOutDate) !== '' && String(input.moveOutDate).slice(0, 10) !== String(tn.moveOutDate)) throw new Error('จบการเข้าพักแล้ว — วันย้ายออกคือ ' + tn.moveOutDate + ' แก้ไม่ได้');
    input = Object.assign({}, input, { moveOutDate: String(tn.moveOutDate) });
  }
  var rows = moveOutRows_();
  var row = moveOutLiveRo_(tn.id, rows);
  if (row && row.status === 'ออกแล้ว') throw new Error('ออกใบย้ายออก ' + row.docNo + ' แล้ว — ยกเลิกใบนั้นก่อนจึงจะแก้ได้');
  if (row && input.expectUpdatedAt !== undefined && input.expectUpdatedAt !== null && String(input.expectUpdatedAt) !== '') moveInCheckFresh_(row, input.expectUpdatedAt);
  var calc = moveOutCalc_(tn, input, rows, readRows_(SHEETS.BILL_PAYMENTS), readRows_(SHEETS.BILL_INVOICES), readRows_(SHEETS.BILL_METERS));
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  var t = findRow_(SHEETS.TENANTS, tn.tenantId);
  var obj = {
    id: row ? row.id : uid_('MI'), kind: 'RO', bookingId: '', status: 'รอชำระ', docNo: '', tenancyId: String(tn.id), room: String(tn.room), payer: t ? String(t.name || '') : '',
    payDate: '', lines: JSON.stringify(calc.lines), amountSatang: calc.amount, forMonth: '', channel: '', accountId: '', slips: [], financeId: '', replacesDocNo: '',
    note: billCleanText_(input.note, 'หมายเหตุ', BILL_INV_NOTE_MAX, false), confirmedBy: '', confirmedAt: '', cancelReason: '', cancelledBy: '', cancelledAt: '',
    createdAt: row ? row.createdAt : nowIso, createdBy: row ? row.createdBy : by, updatedAt: nowIso, meta: JSON.stringify(calc.meta)
  };
  var saved;
  if (row) {
    obj.history = moveInPush_(row, { at: nowIso, by: by, action: 'แก้ร่าง', amount: calc.amount });
    saved = updateRow_(SHEETS.MOVEIN_RECEIPTS, row._row, Object.assign({}, row, obj));
    logActivity_('แก้ร่างใบ RO', obj.room, obj.id);
  } else {
    obj.history = moveInPush_(null, { at: nowIso, by: by, action: 'สร้างร่าง', amount: calc.amount });
    saved = insertRow_(SHEETS.MOVEIN_RECEIPTS, obj);
    logActivity_('สร้างร่างใบ RO', obj.room, obj.id);
  }
  return { receipt: moveOutView_(saved) };
}

/** เขียนแถวรายรับของใบย้ายออก → รหัสที่เขียน (ล้มกลางทาง = ลบที่เขียนแล้วโยน error) */
function moveOutWriteFinance_(docNo, room, payDate, calc, extraChannel) {
  var ids = [];
  var add = function (amountSatang, channel, note) {
    ids.push(saveFinance_({ date: payDate, flow: 'รายรับ', kind: 'รายรับอื่น ๆ', amount: amountSatang / 100, channel: channel, note: note }).id);
  };
  try {
    var m = calc.meta;
    if (m.fromDepositSatang > 0) add(m.fromDepositSatang, MOVEOUT_DEDUCT_CHANNEL, docNo + ' ห้อง ' + room + ' (หักจากเงินประกัน)');
    if (m.extraDueSatang > 0 && extraChannel) add(m.extraDueSatang, extraChannel, docNo + ' ห้อง ' + room + ' (ส่วนที่เกินเงินประกัน)');
    if (m.forfeitSatang > 0) add(m.forfeitSatang, MOVEOUT_DEDUCT_CHANNEL, 'ยึดเงินประกัน ' + docNo + ' ห้อง ' + room);
  } catch (e) {
    moveOutDeleteFinance_(ids);
    throw e;
  }
  return ids;
}

function moveOutDeleteFinance_(ids) {
  ids.forEach(function (id) { try { if (findRow_(SHEETS.FINANCE, id)) deleteFinance_(id); } catch (e) { console.error('moveOut finance rollback -> ' + e); } });
}

/** ขั้น 3: เขียนเลขมิเตอร์ "ย้ายออก" ลงตารางมิเตอร์ (ทำใน 2e ขั้นที่ 3 พร้อมแก้ billMeterUnits_) */
function moveOutMeterRowsSave_(tn, calc, by, role) {
  var m = calc.meta, ids = [], month = String(m.moveOutDate).slice(0, 7), nowIso = new Date().toISOString();
  var room = findRow_(SHEETS.ROOMS, tn.room, 'room');
  var all = readRows_(SHEETS.BILL_METERS);
  var made = [];
  try {
    [['ไฟ', m.elec], ['น้ำ', m.water]].forEach(function (k) {
      var meta = k[1];
      if (!meta || meta.after === null || meta.after === undefined || meta.noMeterRow) return;
      if (moveOutMeterSwapped_(all, tn.room, k[0], month)) throw new Error('ห้อง ' + tn.room + ' เปลี่ยนมิเตอร์ในเดือนที่ย้ายออก — บันทึกเลขมิเตอร์ตอนย้ายออกอัตโนมัติไม่ได้');
      var row = { id: uid_('MTR'), room: String(tn.room), kind: k[0], month: month, type: 'ย้ายออก', value: meta.after, rolloverAt: '', readAt: String(m.moveOutDate), status: room ? String(room.status || '') : '', photo: '', note: String(tn.id), history: '', updatedBy: String(by || ''), updatedAt: nowIso };
      // เลขตอนย้ายออกต้องไม่ทำให้เลขประจำเดือนที่จดไว้แล้วติดลบ
      var pts = all.filter(function (r) { return String(r.room) === String(tn.room) && r.kind === k[0]; }).concat([row]);
      pts.forEach(function (q) {
        if (q.type !== 'ประจำเดือน' || !billMeterHasValue_(q.value) || String(q.month) < month) return;
        if (billMeterUnits_(pts, String(q.month)).negative) throw new Error('เลขมิเตอร์' + k[0] + 'ตอนย้ายออก (' + meta.after + ') ทำให้เลขประจำเดือน ' + billMonthThai_(String(q.month)) + ' ติดลบ — ตรวจเลขที่กรอก');
      });
      var saved = insertRow_(SHEETS.BILL_METERS, row);
      made.push(saved); ids.push(String(saved.id));
    });
  } catch (e) {
    made.slice().sort(function (a, b) { return b._row - a._row; }).forEach(function (r) { try { deleteRow_(SHEETS.BILL_METERS, r._row, r); } catch (e2) { console.error('moveOut meter rollback -> ' + e2); } });
    throw e;
  }
  return ids;
}
/** ลบเลข "ย้ายออก" ของการเข้าพักนี้ (ผูกด้วยหมายเหตุ = tenancyId) → จำนวนที่ลบ */
function moveOutMeterRowsDelete_(tn, meta) {
  var n = 0;
  readRows_(SHEETS.BILL_METERS).filter(function (r) { return r.type === 'ย้ายออก' && String(r.room) === String(tn.room) && String(r.note) === String(tn.id); })
    .sort(function (a, b) { return b._row - a._row; }).forEach(function (r) { deleteRow_(SHEETS.BILL_METERS, r._row, r); n++; });
  return n;
}

/** p = { id, channel?, accountId?, payDate, slips?, note?, by, role } — ออกเลข RO · ลงรายรับ · บันทึกวันย้ายออก (ถึงวันแล้วจบการเข้าพักทันที) */
function moveOutConfirm_(p) {
  requireBillHost_();
  p = p || {};
  moveOutAdmin_(p.role);
  var row = findRow_(SHEETS.MOVEIN_RECEIPTS, p.id);
  if (!row || row.kind !== 'RO') throw new Error('ไม่พบใบย้ายออกนี้');
  if (row.status !== 'รอชำระ') throw new Error('ยืนยันได้เฉพาะร่าง "รอชำระ" (ใบนี้' + row.status + 'แล้ว)');
  var tn = findRow_(SHEETS.TENANCIES, row.tenancyId);
  if (!tn) throw new Error('ไม่พบการเข้าพักของใบนี้');
  transferCheckNoMoveOut_(tn);
  var wasEnded = tn.status !== TENANCY_ACTIVE;               // จบการเข้าพักไปก่อนออกใบ (ถึงวันย้ายออกแล้ว) → ไม่จบซ้ำ แค่ผูกใบ
  if (wasEnded && !tenIsDate_(tn.moveOutDate)) throw new Error('การเข้าพักนี้จบไปแล้วแต่ไม่มีวันย้ายออก — ยืนยันใบย้ายออกไม่ได้');
  var rows = moveOutRows_();
  var other = rows.filter(function (r) { return r.kind === 'RO' && r.id !== row.id && String(r.tenancyId) === String(tn.id) && r.status === 'ออกแล้ว'; })[0];
  if (other) throw new Error('การเข้าพักนี้มีใบย้ายออก ' + other.docNo + ' อยู่แล้ว');
  var calc = moveOutRecalc_(tn, row), m = calc.meta;
  if (m.moveOutDate > todayIso_()) throw new Error('ออกใบย้ายออกได้ตั้งแต่วันย้ายออก (' + m.moveOutDate + ') — ตั้งวันย้ายออกล่วงหน้าด้วยปุ่มแจ้งย้ายออก');
  var payDate = cleanDate_(p.payDate !== undefined && p.payDate !== null && p.payDate !== '' ? p.payDate : todayIso_(), 'วันที่ออกใบ', true);
  if (payDate > todayIso_()) throw new Error('วันที่ออกใบ: เป็นวันในอนาคตไม่ได้');
  var channel = String(p.channel === undefined || p.channel === null ? '' : p.channel).trim();
  var needPay = m.extraDueSatang > 0 && (m.mode === 'normal' || channel !== '');
  if (needPay && BILL_PAY_CHANNELS.indexOf(channel) < 0) throw new Error('ช่องทางรับเงิน: ต้องเป็น เงินสด หรือ โอน');
  if (m.extraDueSatang > 0 && m.mode === 'normal' && !channel) throw new Error('มียอดเรียกเก็บเพิ่ม ' + billMoneyText_(m.extraDueSatang) + ' บาท — เลือกช่องทางรับเงิน (เงินสด/โอน)');
  var accountId = needPay ? billPayCheckAccount_(channel, p.accountId) : '';
  if (!needPay) channel = '';
  var slips = (p.slips !== undefined && p.slips !== null) ? billPayCleanSlips_(p.slips) : [];
  var note = (p.note !== undefined && p.note !== null) ? billCleanText_(p.note, 'หมายเหตุ', BILL_INV_NOTE_MAX, false) : String(row.note || '');
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  var month = payDate.slice(0, 7);
  var docNo = billDocNextNo_('RO', month, rows);                    // ยังไม่ขยับ high-water — ขยับหลังเขียนแถวสำเร็จ
  var finIds = moveOutWriteFinance_(docNo, row.room, payDate, calc, needPay ? (channel === 'เงินสด' ? 'เงินสด' : 'โอน QR') : '');
  m.financeIds = finIds;
  m.extraPaid = needPay;
  if (wasEnded) m.tenancyEndedBefore = true;
  var meterIds = [];
  var saved;
  try {
    meterIds = moveOutMeterRowsSave_(tn, calc, by, p.role);
    saved = updateRow_(SHEETS.MOVEIN_RECEIPTS, row._row, Object.assign({}, row, {
      status: 'ออกแล้ว', docNo: docNo, payDate: payDate, lines: JSON.stringify(calc.lines), amountSatang: calc.amount, channel: channel, accountId: accountId, slips: slips, note: note,
      confirmedBy: by, confirmedAt: nowIso, updatedAt: nowIso, meta: JSON.stringify(m),
      history: moveInPush_(row, { at: nowIso, by: by, action: 'ยืนยันใบย้ายออก', docNo: docNo, amount: calc.amount })
    }));
  } catch (e) {
    moveOutDeleteFinance_(finIds);
    try { moveOutMeterRowsDelete_(tn, m); } catch (e1) { console.error('moveOut meter rollback -> ' + e1); }
    throw e;
  }
  var roWho = lineCaptureRecipients_(String(row.tenancyId));          // จดผู้รับ LINE ก่อนจบการเข้าพัก (จบแล้วลิงก์จะถูกเลิก)
  var reason = MOVEOUT_REASONS[m.mode];
  try {
    if (wasEnded) updateRow_(SHEETS.TENANCIES, tn._row, Object.assign({}, tn, {
      roId: String(row.id), endReason: tenText_(tn.endReason) || reason, updatedAt: nowIso, updatedBy: by,
      history: tenPush_(tn, { at: nowIso, by: by, action: 'ออกใบย้ายออก ' + docNo, moveOutDate: tn.moveOutDate })
    }));
    else tenancyEndApply_(tn, m.moveOutDate, reason, by, { roId: String(row.id) });
  } catch (e2) {                                                    // จบการเข้าพักไม่สำเร็จ → คืนใบเป็นร่าง ลบรายรับ (เลข RO ยังไม่ถูกใช้: high-water ขยับแล้วเลขข้ามได้ ไม่ซ้ำ)
    try { updateRow_(SHEETS.MOVEIN_RECEIPTS, saved._row, row); } catch (e3) { console.error('moveOut restore -> ' + e3); }
    try { updateRow_(SHEETS.TENANCIES, tn._row, tn); tenancySyncRoomRow_(tn.room); } catch (e6) { console.error('moveOut tenancy restore -> ' + e6); }
    moveOutDeleteFinance_(finIds);
    try { moveOutMeterRowsDelete_(tn, m); } catch (e4) { console.error('moveOut meter rollback -> ' + e4); }
    throw e2;
  }
  try { transferCarryMarkUsed_(calc.lines, String(row.id), by); } catch (eC) { console.error('moveOut carry mark -> ' + eC); }      // รายการยกยอดในใบนี้ = ใช้แล้ว
  billDocHwCommit_('RO', { docNo: docNo, month: month });            // ขยับ high-water หลังทุกขั้นสำเร็จ
  lineAutoReceipt_('RO', docNo, roWho);                              // ส่งใบ RO ทาง LINE (ถ้าเปิดไว้และมีผู้รับ)
  try { logActivity_('ยืนยันใบ RO', row.room, docNo + ' · ' + calc.amount); } catch (e5) { console.error('moveOut log -> ' + e5); }
  return { receipt: moveOutView_(saved), ended: true, meterIds: meterIds };
}

/** p = { id, reason, by, role } — ยกเลิกใบ RO (เลขคงอยู่) · คืนการเข้าพักเป็นใช้งาน · ลบรายรับของใบ */
function moveOutCancel_(p) {
  requireBillHost_();
  p = p || {};
  moveOutAdmin_(p.role);
  var row = findRow_(SHEETS.MOVEIN_RECEIPTS, p.id);
  if (!row || row.kind !== 'RO') throw new Error('ไม่พบใบย้ายออกนี้');
  if (row.status === 'ยกเลิก') throw new Error('ใบนี้ยกเลิกไปแล้ว');
  var issued = row.status === 'ออกแล้ว';
  var reason = billCleanText_(p.reason, 'เหตุผลที่ยกเลิก', 200, issued);
  if (issued && reason.length < 3) throw new Error('เหตุผลที่ยกเลิก: ต้องยาวอย่างน้อย 3 ตัวอักษร');
  if (!reason) reason = 'ยกเลิกร่าง';
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  var meta = moveOutMeta_(row), tn = findRow_(SHEETS.TENANCIES, row.tenancyId);
  var reopen = false;
  if (issued) {
    if (meta.refund) throw new Error('บันทึกการคืนเงินประกันของใบนี้ไว้แล้ว — ล้างการบันทึกคืนเงินก่อนจึงจะยกเลิกใบได้');
    if (tn && String(tn.roId) === String(row.id) && tn.status === TENANCY_ENDED && meta.tenancyEndedBefore !== true) {
      var clash = readRows_(SHEETS.TENANCIES).filter(function (t) { return String(t.room) === String(tn.room) && t.status === TENANCY_ACTIVE && t.id !== tn.id; })[0];
      if (clash) throw new Error('ยกเลิกไม่ได้: ห้อง ' + tn.room + ' มีผู้เช่าคนใหม่เข้าพักแล้ว — จะเปิดการเข้าพักเดิมกลับมาไม่ได้');
      reopen = true;
    }
  }
  var finRows = [];
  moveOutFinanceIds_(row).forEach(function (id) { var f = findRow_(SHEETS.FINANCE, id); if (f) finRows.push(f); });
  var deletedFin = [];
  var restoreFin = function () {
    deletedFin.forEach(function (f) { var back = Object.assign({}, f); delete back._row; try { insertRow_(SHEETS.FINANCE, back); } catch (e2) { console.error('moveOut cancel finance restore -> ' + e2); } });
  };
  try {                                                             // ลบรายรับก่อน — พลาดกลางทาง = ใส่แถวที่ลบไปแล้วคืน · ไม่แตะใบ
    finRows.forEach(function (f) { deleteFinance_(f.id); deletedFin.push(f); });
  } catch (eF) { restoreFin(); throw eF; }
  var saved;
  try {
    saved = updateRow_(SHEETS.MOVEIN_RECEIPTS, row._row, Object.assign({}, row, {
      status: 'ยกเลิก', cancelReason: reason, cancelledBy: by, cancelledAt: nowIso, updatedAt: nowIso,
      meta: JSON.stringify(Object.assign({}, moveOutMeta_(row), { cancelledFinanceIds: moveOutFinanceIds_(row), financeIds: [] })),
      history: moveInPush_(row, { at: nowIso, by: by, action: 'ยกเลิกใบย้ายออก', docNo: row.docNo, reason: reason })
    }));
  } catch (e) { restoreFin(); throw e; }
  if (issued) {
    try { moveOutMeterRowsDelete_(tn, meta); } catch (e3) { console.error('moveOut cancel meter delete -> ' + e3); }
    if (tn && String(tn.roId) === String(row.id)) {
      try {
        updateRow_(SHEETS.TENANCIES, tn._row, Object.assign({}, tn, {
          status: reopen ? TENANCY_ACTIVE : tn.status, moveOutDate: meta.tenancyEndedBefore === true ? tn.moveOutDate : '', endReason: meta.tenancyEndedBefore === true ? tn.endReason : '', roId: '', updatedAt: nowIso, updatedBy: by,
          history: tenPush_(tn, { at: nowIso, by: by, action: reopen ? 'ยกเลิกใบย้ายออก ' + row.docNo + ' — เปิดการเข้าพักกลับมา' : 'ยกเลิกใบย้ายออก ' + row.docNo + ' — ล้างวันย้ายออกล่วงหน้า', reason: reason })
        }));
        if (reopen) tenancySyncRoomRow_(tn.room);
      } catch (e4) {
        try { updateRow_(SHEETS.MOVEIN_RECEIPTS, saved._row, row); } catch (e5) { console.error('moveOut cancel restore -> ' + e5); }
        try { updateRow_(SHEETS.TENANCIES, tn._row, tn); tenancySyncRoomRow_(tn.room); } catch (e7) { console.error('moveOut cancel tenancy restore -> ' + e7); }
        restoreFin();
        throw e4;
      }
    }
  }
  if (issued) { try { transferCarryRelease_(String(row.id), by); } catch (eC) { console.error('moveOut carry release -> ' + eC); } }       // รายการยกยอดกลับเป็นรอ
  try { docLinksRevokeRef_(row.id); } catch (eDl) { console.error('docLinks revoke -> ' + eDl); }      // ยกเลิกเอกสาร → ลิงก์ดูเอกสารทางสาธารณะเลิกใช้ทันที
  try { logActivity_('ยกเลิกใบ RO', row.room, (row.docNo || row.id) + ' · ' + reason); } catch (e6) { console.error('moveOut log -> ' + e6); }
  return { receipt: moveOutView_(saved), reopened: reopen };
}

/** p = { id, date, channel, note, clear?, by, role } — บันทึกว่าคืนเงินประกันให้ผู้เช่าแล้ว (ไม่ลง Finance) · clear = ล้างการบันทึก */
function moveOutRefund_(p) {
  requireBillHost_();
  p = p || {};
  moveOutAdmin_(p.role);
  var row = findRow_(SHEETS.MOVEIN_RECEIPTS, p.id);
  if (!row || row.kind !== 'RO') throw new Error('ไม่พบใบย้ายออกนี้');
  if (row.status !== 'ออกแล้ว') throw new Error('บันทึกการคืนเงินได้เฉพาะใบย้ายออกที่ออกแล้ว');
  var meta = moveOutMeta_(row);
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  if (p.clear === true || p.clear === 'true') {
    if (!meta.refund) throw new Error('ยังไม่มีการบันทึกคืนเงินให้ล้าง');
    meta.refund = null;
  } else {
    if (!(Math.round(billNum_(meta.refundSatang)) > 0)) throw new Error('ใบนี้ไม่มียอดเงินประกันที่ต้องคืนผู้เช่า');
    var date = cleanDate_(p.date, 'วันที่คืนเงิน', true);
    if (date > todayIso_()) throw new Error('วันที่คืนเงิน: เป็นวันในอนาคตไม่ได้');
    var channel = String(p.channel === undefined || p.channel === null ? '' : p.channel).trim();
    if (BILL_PAY_CHANNELS.indexOf(channel) < 0) throw new Error('ช่องทางคืนเงิน: ต้องเป็น เงินสด หรือ โอน');
    meta.refund = { date: date, channel: channel, note: billCleanText_(p.note, 'หมายเหตุ', 200, false), by: by, at: nowIso };
  }
  var saved = updateRow_(SHEETS.MOVEIN_RECEIPTS, row._row, Object.assign({}, row, {
    meta: JSON.stringify(meta), updatedAt: nowIso,
    history: moveInPush_(row, { at: nowIso, by: by, action: meta.refund ? 'บันทึกคืนเงินประกัน' : 'ล้างการบันทึกคืนเงินประกัน', docNo: row.docNo })
  }));
  try { logActivity_(meta.refund ? 'บันทึกคืนเงินประกัน' : 'ล้างบันทึกคืนเงินประกัน', row.room, row.docNo); } catch (e) { console.error('moveOut log -> ' + e); }
  return { receipt: moveOutView_(saved) };
}
