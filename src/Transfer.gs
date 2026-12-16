/**
 * Transfer.gs — ย้ายห้อง (เฟส 2f) · ผู้เช่าคนเดิมย้ายจากห้องหนึ่งไปอีกห้อง
 * ตาราง RoomTransfers (การย้าย) + BillCarryLines (รายการยกยอดไปบิลถัดไปของการเข้าพักใหม่) อยู่บน Cloudflare อย่างเดียว (ไม่ซิงก์ · เข้าไฟล์สำรอง · ไม่มีข้อมูลส่วนบุคคล)
 * ผู้ดูแลเท่านั้น (transfer.* อยู่ใน ADMIN_ONLY_ACTIONS และตรวจซ้ำที่นี่) · เงินเป็นสตางค์จำนวนเต็มตลอด · ไม่ออกใบ RO · เลขเอกสารใหม่มีแค่ RD (เงินประกันส่วนต่าง)
 *
 * หลักการ
 *  - ห้องเดิม: เลขมิเตอร์ตอนย้าย (ชนิด "ย้ายออก" ใช้ moveOutMeterRowsSave_ ของ 2e) · ค่าไฟ/น้ำ/ทำความสะอาด/ทรัพย์สินเสียหายคิดด้วย moveOutCalc_ แล้ว "ยกยอด" เป็นรายการใน BillCarryLines
 *    ของการเข้าพักใหม่ → ไปรวมในใบแจ้งหนี้ใบแรกของห้องใหม่ (ขั้นดึงเข้าบิลอยู่ใน BillInvoices.gs) · "ใช้แล้ว" คำนวณจากบิลที่อ้าง carryId ไม่เก็บซ้ำ
 *  - การเข้าพักใหม่ = ผู้เช่าคนเดิม (tenantId เดิม) ห้องใหม่ วันเข้าพัก = วันย้าย · movedFromTenancyId / การเข้าพักเดิมจบด้วยเหตุผล "ย้ายห้อง" + movedToTenancyId
 *  - เงินประกัน: ยอดคงเหลือของห้องเดิมตามไปห้องใหม่ (เก็บค่าที่ตามไปใน RoomTransfers.meta.deposit.heldSatang) · ส่วนต่าง: เก็บเพิ่ม (RD) / คืน (บันทึกคืน) / ลดในบิลถัดไป (ยกยอดติดลบ) / ไม่ปรับ
 *  - ทำรายการเดียวกันทั้งชุด (ยืนยัน) · พังกลางทาง = ย้อนทุกขั้นที่ทำไปแล้ว (stack ของ undo)
 */

var TRANSFER_REASON = 'ย้ายห้อง';
var TRANSFER_KEY_RE = /^(move_elec|move_water|move_clean|move_aircon|move_damage:.{1,40}|manual)$/;
var TRANSFER_HISTORY_MAX = 30;
var TRANSFER_LABEL_MAX = 80;
var TRANSFER_DEPOSIT_MODES_UP = ['rd', 'none'];
var TRANSFER_DEPOSIT_MODES_DOWN = ['refund', 'carry', 'none'];

function transferAdmin_(role) {
  if (role !== ROLE.ADMIN) throw new Error('เฉพาะผู้ดูแลเท่านั้นที่ทำรายการย้ายห้องได้');
}

/* ------------------------------------------------------------------ */
/*  อ่านข้อมูล / ตัวช่วย                                                   */
/* ------------------------------------------------------------------ */

function transferRows_() {
  return hostSheets_().indexOf(SHEETS.ROOM_TRANSFERS) >= 0 ? readRows_(SHEETS.ROOM_TRANSFERS) : [];
}

function transferCarryRows_() {
  return hostSheets_().indexOf(SHEETS.BILL_CARRY_LINES) >= 0 ? readRows_(SHEETS.BILL_CARRY_LINES) : [];
}

function transferMeta_(row) {
  var m = billInvParse_(row ? row.meta : '', {});
  return m && typeof m === 'object' && !Array.isArray(m) ? m : {};
}

function transferPush_(row, entry) {
  var hist = billInvParse_(row ? row.history : '', []);
  if (!Array.isArray(hist)) hist = [];
  hist.push(entry);
  return JSON.stringify(hist.length > TRANSFER_HISTORY_MAX ? hist.slice(hist.length - TRANSFER_HISTORY_MAX) : hist);
}

function transferDateText_(iso) {
  var p = tenParse_(iso);
  return p ? billInvPad_(p.d) + '/' + billInvPad_(p.m) + '/' + p.y : String(iso || '');
}

/** การย้ายห้องที่ "กำหนดไว้" ของการเข้าพักนี้ · ไม่มี = null */
function transferScheduledFor_(tenancyId, rows) {
  return (rows || transferRows_()).filter(function (r) { return r.status === 'กำหนดไว้' && String(r.fromTenancyId) === String(tenancyId); })[0] || null;
}

/** การย้ายห้องที่ "กำหนดไว้" และกันห้องนี้ไว้ (ยกเว้นรายการ exceptId) · ไม่มี = null */
function transferReserved_(room, exceptId, rows) {
  return (rows || transferRows_()).filter(function (r) { return r.status === 'กำหนดไว้' && String(r.toRoom) === String(room) && String(r.id) !== String(exceptId || ''); })[0] || null;
}

/** ห้องถูกกันไว้ย้ายห้อง → error (ใช้ใน booking.save / เข้าพักใหม่ / ย้ายห้องรายการอื่น) */
function transferCheckRoomFree_(room, exceptId) {
  var r = transferReserved_(room, exceptId);
  if (r) throw new Error('ห้อง ' + room + ' ถูกกันไว้สำหรับย้ายห้อง (ย้ายเข้าวันที่ ' + transferDateText_(r.moveDate) + ') — ยกเลิกการย้ายห้องนั้นก่อน');
}

/** การเข้าพักนี้เกี่ยวข้องกับการย้ายห้องที่ยังไม่ยกเลิกไหม (ต้นทาง/ปลายทาง) */
function transferTenancyLinked_(tenancyId) {
  var id = String(tenancyId);
  return transferRows_().some(function (r) { return r.status !== 'ยกเลิก' && (String(r.fromTenancyId) === id || String(r.toTenancyId) === id); });
}

/** ย้ายออก/หักเงินประกัน/ออกใบ RO ของการเข้าพักที่ย้ายห้องไปแล้วหรือมีการย้ายห้องรออยู่ไม่ได้ */
function transferCheckNoMoveOut_(tn) {
  if (!tn) return;
  if (String(tn.movedToTenancyId || '')) throw new Error('การเข้าพักนี้ย้ายห้องไปแล้ว — ไม่ออกใบย้ายออก (ทำเรื่องเงินประกันที่การเข้าพักห้องใหม่)');
  if (transferScheduledFor_(tn.id)) throw new Error('มีการย้ายห้องที่กำหนดไว้ — ยกเลิกการย้ายห้องก่อนจึงจะทำเรื่องย้ายออกได้');
}

/** การย้ายห้องที่เสร็จแล้วที่สร้างการเข้าพักนี้ · ไม่มี = null */
function transferDoneInto_(tenancyId, rows) {
  return (rows || transferRows_()).filter(function (r) { return r.status === 'เสร็จ' && String(r.toTenancyId) === String(tenancyId); })[0] || null;
}

/** เงินประกันที่ตามมาจากห้องเดิม (สตางค์) ของการเข้าพักที่ย้ายห้องมา · ไม่ใช่การย้ายห้อง = 0 */
function transferInheritedSatang_(tn) {
  if (!tn || !String(tn.movedFromTenancyId || '')) return 0;
  var row = transferDoneInto_(tn.id);
  if (!row) return 0;
  var dep = transferMeta_(row).deposit;
  if (!dep) return 0;
  // เงินประกันที่ตามมา = ฐาน (ยอดคงเหลือของห้องเดิมหลังคืนเงินแล้ว) · ส่วนต่างที่ "ลดในบิลถัดไป" ลดเมื่อหักบิลจริง (RC หักเงินประกัน) ไม่ลดล่วงหน้า
  var base = dep.baseSatang === undefined || dep.baseSatang === null ? Math.round(billNum_(dep.heldSatang)) : Math.round(billNum_(dep.baseSatang));
  return Math.max(0, base);
}

function transferView_(row) {
  var o = {};
  Object.keys(row).forEach(function (k) { if (k !== '_row') o[k] = row[k]; });
  o.meta = transferMeta_(row);
  o.history = billInvParse_(row.history, []);
  o.offsetPending = row.status === 'เสร็จ' ? transferOffsetPending_(row) : 0;
  o.offsetPayments = row.status === 'เสร็จ' ? transferOffsetPayments_(row).map(function (r) { return { id: String(r.id), docNo: String(r.docNo), satang: Math.round(billNum_(r.amount)), date: String(r.payDate).slice(0, 10) }; }) : [];
  return o;
}

/* ------------------------------------------------------------------ */
/*  รายการยกยอด (BillCarryLines)                                          */
/* ------------------------------------------------------------------ */

/** บิล (ร่าง/ออกแล้ว ไม่ยกเลิก) ที่อ้างรายการยกยอดแต่ละรายการ (line.carryId) → { carryId: {invoiceId, docNo, status} } · ไม่มีรายการยกยอด = {} */
function transferCarryUsedMap_(excludeInvId) {
  var carry = transferCarryRows_(), map = {};
  if (!carry.length) return map;
  var ids = {}, tids = {};
  carry.forEach(function (c) { ids[String(c.id)] = true; tids[String(c.tenancyId)] = true; });
  readRows_(SHEETS.BILL_INVOICES).forEach(function (inv) {
    if (inv.status === 'ยกเลิก' || String(inv.id) === String(excludeInvId || '') || String(inv.lines).indexOf('carryId') < 0) return;
    var lines = billInvParse_(inv.lines, []);
    if (!Array.isArray(lines)) return;
    lines.forEach(function (l) { if (l && l.carryId && ids[String(l.carryId)]) map[String(l.carryId)] = { invoiceId: String(inv.id), docNo: String(inv.docNo || ''), status: String(inv.status) }; });
  });
  return map;
}

function transferCarryView_(c, used) {
  var u = used ? used[String(c.id)] : null;
  return { id: String(c.id), tenancyId: String(c.tenancyId), transferId: String(c.transferId || ''), key: String(c.key), label: String(c.label), amountSatang: Math.round(billNum_(c.amountSatang)),
    status: String(c.status), note: String(c.note || ''), used: !!(u && u.status === 'ออกแล้ว'), inInvoice: u || null, updatedAt: String(c.updatedAt || '') };
}

/** รายการยกยอดที่รอ (ยังไม่ถูกบิลอ้าง) ของการเข้าพัก — ให้ขั้นร่างบิลดึงเข้าบิล */
function transferCarryPending_(tenancyId, excludeInvId) {
  var used = transferCarryUsedMap_(excludeInvId);
  return transferCarryRows_().filter(function (c) { return String(c.tenancyId) === String(tenancyId) && c.status === 'รอ' && !used[String(c.id)]; });
}

function transferCleanCarryKey_(key) {
  var k = String(key === undefined || key === null ? '' : key).trim();
  if (!TRANSFER_KEY_RE.test(k)) throw new Error('ชนิดรายการยกยอด: ไม่ถูกต้อง');
  return k;
}

function transferCleanCarrySatang_(key, v) {
  var n = moveInCleanSatang_(v, 'ยอดรายการยกยอด');             // ติดลบได้ ห้าม 0 · เกินเพดานไม่ได้
  if (n < 0 && key !== 'manual') throw new Error('ยอดรายการยกยอดชนิดนี้ต้องเป็นจำนวนบวก');
  return n;
}

/** calc ของใบย้ายออก (moveOutCalc_) → รายการยกยอด [{key,label,amountSatang}] */
function transferCarryFromCalc_(calc) {
  var out = [];
  calc.lines.forEach(function (l) {
    var sat = Math.round(billNum_(l.satang));
    if (!sat) return;
    var key = String(l.key), ck;
    if (key === 'elec') ck = 'move_elec';
    else if (key === 'water') ck = 'move_water';
    else if (/^clean_/.test(key)) ck = 'move_clean';
    else if (/^asset_/.test(key)) ck = 'move_damage:' + String(l.label).replace(/\s+/g, ' ').slice(0, 40);
    else ck = 'manual';
    out.push({ key: ck, label: String(l.label).slice(0, TRANSFER_LABEL_MAX), amountSatang: sat });
  });
  return out;
}

/* ------------------------------------------------------------------ */
/*  ห้องปลายทาง                                                           */
/* ------------------------------------------------------------------ */

function transferRoomList_() {
  var floorOf = {}, list = [];
  FLOORS.forEach(function (f) { f.rooms.forEach(function (r) { floorOf[r] = f.floor; list.push(r); }); });
  readRows_(SHEETS.ROOMS).forEach(function (r) { var k = String(r.room); if (list.indexOf(k) < 0) { list.push(k); floorOf[k] = r.floor || ''; } });
  list.sort(function (a, b) { return String(a).localeCompare(String(b), 'th', { numeric: true }); });
  return { list: list, floorOf: floorOf };
}

/**
 * ห้องทั้งหมด + เลือกได้ไหมในวันย้าย moveDate · ป้ายตามสเปก: ว่าง · ว่างวันที่ dd/mm/yyyy · มีผู้เช่า · มีการจอง · กันไว้ย้ายห้อง
 * เลือกได้ = ว่างในวันย้าย (ว่างอยู่แล้ว หรือผู้เช่าปัจจุบันออกก่อน/ในวันย้าย) และไม่มีการจอง "จอง" และไม่มีการย้ายห้องอื่นกันไว้
 * fromTn = การเข้าพักต้นทาง (ห้องเดิมไม่อยู่ในรายการ) · exceptId = รหัสการย้ายห้องที่กำลังแก้ (ไม่นับว่ากันไว้)
 */
function transferRoomOptions_(fromTn, moveDate, exceptId) {
  var rooms = transferRoomList_(), tenancies = readRows_(SHEETS.TENANCIES), xfers = transferRows_();
  var books = hostSheets_().indexOf(SHEETS.BOOKINGS) >= 0 ? readRows_(SHEETS.BOOKINGS).filter(function (b) { return b.status === 'จอง'; }) : [];
  var roomRows = {};
  readRows_(SHEETS.ROOMS).forEach(function (r) { roomRows[String(r.room)] = r; });
  var out = [];
  rooms.list.forEach(function (room) {
    if (fromTn && String(room) === String(fromTn.room)) return;
    var o = { room: room, floor: rooms.floorOf[room] || '', selectable: false, label: '', availableFrom: '' };
    var book = books.filter(function (b) { return String(b.room) === room; })[0];
    var res = transferReserved_(room, exceptId, xfers);
    var act = tenancyActive_(room, tenancies);
    var endDate = '';
    if (act) {
      if (tenIsDate_(act.moveOutDate)) endDate = String(act.moveOutDate);
      var sx = transferScheduledFor_(act.id, xfers);
      if (sx && (!endDate || String(sx.moveDate) < endDate) && String(sx.id) !== String(exceptId || '')) endDate = String(sx.moveDate);
    }
    if (book) o.label = 'มีการจอง';
    else if (res) { o.label = 'กันไว้ย้ายห้อง'; o.availableFrom = String(res.moveDate); }
    else if (act && endDate) { o.label = 'ว่างวันที่ ' + transferDateText_(endDate); o.availableFrom = endDate; o.selectable = endDate <= moveDate; }
    else if (act) o.label = 'มีผู้เช่า';
    else if (roomRows[room] && roomRows[room].status === 'มีผู้เช่า') o.label = 'มีผู้เช่า';      // ผังห้องบอกว่ามีผู้เช่า (ยังไม่ผูกทะเบียน) — ไม่ให้ย้ายเข้าทับ
    else { o.label = 'ว่าง'; o.selectable = true; }
    if (roomRows[room] && roomRows[room].status === 'ปิดปรับปรุง') { o.label = 'ปิดปรับปรุง'; o.selectable = false; }
    out.push(o);
  });
  return out;
}

function transferCheckDestination_(fromTn, toRoom, moveDate, exceptId) {
  if (!toRoom) throw new Error('กรุณาเลือกห้องใหม่');
  if (String(toRoom) === String(fromTn.room)) throw new Error('ห้องใหม่ต้องไม่ใช่ห้องเดิม');
  if (ROOMS.indexOf(toRoom) < 0 && !findRow_(SHEETS.ROOMS, toRoom, 'room')) throw new Error('ห้อง ' + toRoom + ': ไม่พบห้องนี้ในทะเบียนห้อง');
  var opt = transferRoomOptions_(fromTn, moveDate, exceptId).filter(function (x) { return String(x.room) === String(toRoom); })[0];
  if (!opt || !opt.selectable) throw new Error('ห้อง ' + toRoom + ' ย้ายเข้าไม่ได้ในวันที่ ' + transferDateText_(moveDate) + ' (' + (opt ? opt.label : 'ไม่พบห้อง') + ')');
  return opt;
}

/** ตรวจการเข้าพักต้นทางว่าย้ายห้องได้ */
function transferCheckSource_(tn) {
  if (!tn) throw new Error('ไม่พบการเข้าพักนี้');
  if (tn.status !== TENANCY_ACTIVE) throw new Error('การเข้าพักนี้จบไปแล้ว — ย้ายห้องไม่ได้');
  if (tenIsDate_(tn.moveOutDate)) throw new Error('มีกำหนดย้ายออกล่วงหน้า (' + tn.moveOutDate + ') อยู่ — ล้างวันย้ายออกก่อนจึงจะย้ายห้องได้');
  var ro = moveOutLiveRo_(tn.id);
  if (ro) throw new Error('การเข้าพักนี้มีใบย้ายออก (RO) ' + (ro.docNo || 'ร่าง') + ' อยู่ — ยกเลิกใบย้ายออกก่อนจึงจะย้ายห้องได้');
}

/* ------------------------------------------------------------------ */
/*  คำนวณ: ห้องเดิม · เงินประกัน                                           */
/* ------------------------------------------------------------------ */

function transferCalcInput_(moveDate, inp) {
  return {
    mode: 'normal', skipCarry: true, moveOutDate: moveDate, meterElecAfter: inp.meterElecAfter, meterWaterAfter: inp.meterWaterAfter,
    elecSatang: inp.elecSatang, waterSatang: inp.waterSatang, lines: inp.lines === undefined || inp.lines === null ? [] : inp.lines
  };
}

/** เงินประกันของการเข้าพักต้นทาง + แผนส่วนต่าง · dinp = { newSatang?, diffMode? } */
function transferDepositPlan_(tn, dinp) {
  dinp = dinp || {};
  var dep = moveOutDeposit_(tn, moveOutRows_()), ded = moveOutDeducted_(tn.id, readRows_(SHEETS.BILL_PAYMENTS), readRows_(SHEETS.BILL_INVOICES));
  var avail = Math.max(0, dep.satang - ded.total);
  var target = moveOutCleanSatangOpt_(dinp.newSatang, 'เงินประกันห้องใหม่');
  if (target === null) target = avail;
  var diff = target - avail;
  var mode = String(dinp.diffMode === undefined || dinp.diffMode === null ? '' : dinp.diffMode).trim();
  if (diff === 0) mode = 'none';
  else if (diff > 0) {
    if (!mode) mode = 'none';
    if (TRANSFER_DEPOSIT_MODES_UP.indexOf(mode) < 0) throw new Error('เงินประกันห้องใหม่สูงกว่าเดิม: เลือก เก็บส่วนต่าง (rd) หรือ ไม่ปรับ (none)');
  } else {
    if (!mode) mode = 'refund';
    if (TRANSFER_DEPOSIT_MODES_DOWN.indexOf(mode) < 0) throw new Error('เงินประกันห้องใหม่ต่ำกว่าเดิม: เลือก คืนเงิน (refund) · ลดในบิลถัดไป (carry) · หรือ ไม่ปรับ (none)');
  }
  var held = avail + (diff < 0 && mode === 'refund' ? diff : 0);      // carry = เงินประกันเต็มไว้ก่อน ลดเมื่อหักบิลจริง
  return { depositSatang: dep.satang, source: dep.source, docNo: dep.docNo, deductedSatang: ded.total, availSatang: avail, targetSatang: target, diffSatang: diff, mode: mode,
    heldSatang: held, newTotalSatang: held + (mode === 'rd' ? diff : 0), refundSatang: mode === 'refund' ? -diff : 0, offsetSatang: mode === 'carry' ? -diff : 0 };
}

/** ข้อมูลห้องเดิมสำหรับหน้าจอ (มิเตอร์เริ่มนับ · ทรัพย์สิน · บิลค้าง) — รูปแบบเดียวกับ moveOutGet_ */
function transferOldRoomInfo_(tn, moveDate, today) {
  var tenants = tenantMap_(), invRows = readRows_(SHEETS.BILL_INVOICES), payRows = readRows_(SHEETS.BILL_PAYMENTS), meterRows = readRows_(SHEETS.BILL_METERS);
  var party = tenancyParty_(tn, tenants);
  var open = billPayOpenInvoices_(tn.room, invRows, payRows, party).map(function (o) {
    return { id: o.inv.id, docNo: String(o.inv.docNo), month: String(o.inv.month), room: String(o.inv.room), total: Math.round(billNum_(o.inv.total)), paid: o.paid, remaining: o.remaining, dueDate: String(o.inv.dueDate || '') };
  });
  var billRoom = readRows_(SHEETS.BILL_ROOMS).filter(function (r) { return String(r.room) === String(tn.room); })[0];
  var meters = {
    elec: moveOutMeterStartFrom_(meterRows, tn.room, 'ไฟ', moveDate), water: moveOutMeterStartFrom_(meterRows, tn.room, 'น้ำ', moveDate),
    hasWater: !!(billRoom && billRoom.waterMethod && billMethodUsesUnits_(billRoom.waterMethod))
  };
  var prices = moveOutAssetPrices_(), cond = {};
  ['in', 'out'].forEach(function (ph) {
    var rec = roomCondFind_(tn.id, ph), items = rec ? billInvParse_(rec.items, []) : [];
    cond[ph] = { saved: !!rec, updatedAt: rec ? String(rec.updatedAt || '') : '', items: Array.isArray(items) ? items : [] };
  });
  var damaged = cond.out.items.filter(function (it) { return it && (it.present === false || it.ok === false); }).map(function (it) {
    return { label: String(it.label), baht: prices[it.label] === undefined ? 0 : prices[it.label], missing: it.present === false };
  });
  return { openInvoices: open, creditSatang: Math.max(0, billPayCredit_(tn.room, invRows, payRows, '', party)), meters: meters, presets: moveOutPresetItems_(), assetPrices: prices, roomCond: cond, damagedAssets: damaged };
}

function transferChain_(tenancyId) {
  var id = String(tenancyId);
  return transferRows_().filter(function (r) { return String(r.fromTenancyId) === id || String(r.toTenancyId) === id; })
    .sort(function (a, b) { return String(a.createdAt).localeCompare(String(b.createdAt)); }).map(transferView_);
}

/* ------------------------------------------------------------------ */
/*  คำสั่ง: อ่าน                                                          */
/* ------------------------------------------------------------------ */

/**
 * p = { input: { tenancyId?, id?, moveDate?, toRoom?, meterElecAfter?, meterWaterAfter?, elecSatang?, waterSatang?, lines?, deposit?: { newSatang?, diffMode? } }, role }
 * ใช้ id (การย้ายห้อง) หรือ tenancyId (การเข้าพักต้นทาง หรือการเข้าพักปลายทางของการย้ายที่เสร็จแล้ว — ดูประวัติ/รายการยกยอด)
 */
function transferGet_(p) {
  requireBillHost_();
  p = p || {};
  transferAdmin_(p.role);
  var inp = p.input || {};
  tenancyAutoEnd_();
  var today = todayIso_();
  var row = inp.id ? findRow_(SHEETS.ROOM_TRANSFERS, String(inp.id)) : null;
  if (inp.id && !row) throw new Error('ไม่พบการย้ายห้องนี้');
  var tn = findRow_(SHEETS.TENANCIES, row ? String(row.fromTenancyId) : String(inp.tenancyId || ''));
  if (!tn) throw new Error('ไม่พบการเข้าพักนี้');
  var tenants = tenantMap_(), tenant = tenants[String(tn.tenantId)];
  var used = transferCarryUsedMap_('');
  var carry = transferCarryRows_().filter(function (c) { return String(c.tenancyId) === String(tn.id) || (row && String(c.transferId) === String(row.id)); }).map(function (c) { return transferCarryView_(c, used); });
  var scheduled = transferScheduledFor_(tn.id);
  var out = {
    tenancy: { id: tn.id, room: String(tn.room), status: tn.status, tenantName: tenant ? tenText_(tenant.name) : '', moveInDate: tenText_(tn.moveInDate), moveOutDate: tenText_(tn.moveOutDate),
      endReason: tenText_(tn.endReason), movedFromTenancyId: tenText_(tn.movedFromTenancyId), movedToTenancyId: tenText_(tn.movedToTenancyId) },
    today: today, transfer: row ? transferView_(row) : null, scheduled: scheduled ? transferView_(scheduled) : null, chain: transferChain_(tn.id), carry: carry,
    canTransfer: false, blockReason: '', rooms: [], warnings: []
  };
  var rowOpen = !row || row.status === 'กำหนดไว้';
  if (!rowOpen) out.blockReason = 'การย้ายห้องนี้' + row.status + 'แล้ว';
  else { try { transferCheckSource_(tn); out.canTransfer = true; } catch (e) { out.blockReason = e.message; } }
  if (!out.canTransfer) return out;
  var moveDate = inp.moveDate ? cleanDate_(inp.moveDate, 'วันที่ย้ายห้อง', true) : (row ? String(row.moveDate) : (scheduled ? String(scheduled.moveDate) : today));
  var start = tenText_(tn.moveInDate || tn.contractStart);
  if (start && moveDate < start) out.warnings.push('วันที่ย้ายห้องก่อนวันที่เข้าพัก (' + start + ')');
  var toRoom = String(inp.toRoom || (row ? row.toRoom : '') || '').trim();
  Object.assign(out, transferOldRoomInfo_(tn, moveDate, today));
  out.moveDate = moveDate;
  out.ready = moveDate <= today;
  out.rooms = transferRoomOptions_(tn, moveDate, row ? row.id : (scheduled ? scheduled.id : ''));
  out.assetItems = roomAssetItems_();
  out.toRoom = toRoom;
  out.contract = { contractStart: tenText_(tn.contractStart), contractEnd: tenText_(tn.contractEnd), contractMonths: tn.contractMonths === '' ? null : tn.contractMonths, templateId: tenText_(tn.templateId), hasRoomText: !contractIsBlank_(tn.contractHtml) };
  if (toRoom) {
    var cfg = moveInRiLines_(toRoom, moveDate.slice(0, 7));
    out.newRoom = { room: toRoom, configured: cfg.configured, rentSatang: cfg.rentSatang, furnitureSatang: cfg.furnitureSatang, accountId: cfg.accountId, waterUnits: cfg.waterUnits, lines: cfg.lines };
  } else out.newRoom = null;
  out.calc = { ok: false, lines: [], amount: 0, carry: [], error: '' };
  try {
    var calc = moveOutCalc_(tn, transferCalcInput_(moveDate, inp), moveOutRows_(), readRows_(SHEETS.BILL_PAYMENTS), readRows_(SHEETS.BILL_INVOICES), readRows_(SHEETS.BILL_METERS));
    out.calc = { ok: true, lines: calc.lines, amount: calc.amount, carry: transferCarryFromCalc_(calc), error: '', elec: calc.meta.elec, water: calc.meta.water };
  } catch (e2) { out.calc.error = e2.message; }
  try { out.depositPlan = transferDepositPlan_(tn, inp.deposit); } catch (e3) { out.depositPlan = null; out.depositError = e3.message; }
  return out;
}

/* ------------------------------------------------------------------ */
/*  คำสั่ง: กำหนดล่วงหน้า / ยกเลิกที่กำหนดไว้                                 */
/* ------------------------------------------------------------------ */

/**
 * p = { input: { id?, tenancyId, toRoom, moveDate, note?, expectUpdatedAt? }, by, role }
 * สร้าง/แก้การย้ายห้องที่ "กำหนดไว้" (วันย้ายตั้งแต่วันนี้ขึ้นไป) — กันห้องปลายทางไว้ · ไม่แตะการเข้าพัก/มิเตอร์/เงิน
 * ย้ายวันนี้เลย = ใช้ transfer.confirm โดยตรง
 */
function transferSave_(p) {
  requireBillHost_();
  p = p || {};
  transferAdmin_(p.role);
  var inp = p.input || {}, by = String(p.by || ''), nowIso = new Date().toISOString(), today = todayIso_();
  var row = inp.id ? findRow_(SHEETS.ROOM_TRANSFERS, String(inp.id)) : null;
  if (inp.id && !row) throw new Error('ไม่พบการย้ายห้องนี้');
  if (row && row.status !== 'กำหนดไว้') throw new Error('การย้ายห้องนี้' + row.status + 'แล้ว — แก้ไม่ได้');
  if (row && inp.expectUpdatedAt !== undefined && inp.expectUpdatedAt !== null && String(inp.expectUpdatedAt) !== '' && String(inp.expectUpdatedAt) !== String(row.updatedAt || '')) throw new Error('การย้ายห้องนี้ถูกแก้ไขไปแล้วโดยผู้อื่น กรุณาโหลดใหม่ก่อนทำรายการ');
  var tn = findRow_(SHEETS.TENANCIES, row ? String(row.fromTenancyId) : String(inp.tenancyId || ''));
  if (!tn) throw new Error('ไม่พบการเข้าพักนี้');
  transferCheckSource_(tn);
  var other = transferScheduledFor_(tn.id);
  if (other && (!row || other.id !== row.id)) throw new Error('การเข้าพักนี้มีการย้ายห้องที่กำหนดไว้แล้ว — แก้ของเดิมหรือยกเลิกก่อน');
  var moveDate = cleanDate_(inp.moveDate === undefined || inp.moveDate === null || inp.moveDate === '' ? (row ? row.moveDate : '') : inp.moveDate, 'วันที่ย้ายห้อง', true);
  if (moveDate < today) throw new Error('วันที่ย้ายห้อง: ย้อนหลังกำหนดไว้ไม่ได้ — ใช้ยืนยันย้ายห้องโดยตรง');
  var start = tenText_(tn.moveInDate || tn.contractStart);
  if (start && moveDate < start) throw new Error('วันที่ย้ายห้อง: ต้องไม่ก่อนวันที่เข้าพัก');
  var toRoom = String(inp.toRoom === undefined || inp.toRoom === null || inp.toRoom === '' ? (row ? row.toRoom : '') : inp.toRoom).trim();
  transferCheckDestination_(tn, toRoom, moveDate, row ? row.id : '');
  var note = billCleanText_(inp.note === undefined || inp.note === null ? (row ? row.note : '') : inp.note, 'หมายเหตุ', BILL_INV_NOTE_MAX, false);
  var saved;
  if (row) {
    saved = updateRow_(SHEETS.ROOM_TRANSFERS, row._row, Object.assign({}, row, {
      toRoom: toRoom, moveDate: moveDate, note: note, updatedAt: nowIso, history: transferPush_(row, { at: nowIso, by: by, action: 'แก้การย้ายห้องที่กำหนดไว้', toRoom: toRoom, moveDate: moveDate })
    }));
    logActivity_('แก้การย้ายห้องที่กำหนดไว้', tn.room, row.id + ' → ' + toRoom + ' ' + moveDate);
  } else {
    saved = insertRow_(SHEETS.ROOM_TRANSFERS, {
      id: uid_('RT'), fromTenancyId: String(tn.id), toTenancyId: '', fromRoom: String(tn.room), toRoom: toRoom, moveDate: moveDate, status: 'กำหนดไว้', meta: '{}', note: note,
      history: transferPush_(null, { at: nowIso, by: by, action: 'กำหนดการย้ายห้อง', toRoom: toRoom, moveDate: moveDate }), createdAt: nowIso, createdBy: by,
      doneAt: '', doneBy: '', cancelledAt: '', cancelledBy: '', cancelReason: '', updatedAt: nowIso
    });
    logActivity_('กำหนดการย้ายห้อง', tn.room, saved.id + ' → ' + toRoom + ' ' + moveDate);
  }
  return { transfer: transferView_(saved) };
}

/* ------------------------------------------------------------------ */
/*  คำสั่ง: ยืนยัน (ย้ายจริง · ทำทั้งชุด)                                      */
/* ------------------------------------------------------------------ */

function transferUndoAll_(undo) {
  for (var i = undo.length - 1; i >= 0; i--) {
    try { undo[i](); } catch (e) { console.error('transfer undo -> ' + e); }
  }
}

/** เก็บแถวของตารางตามเงื่อนไขไว้ก่อน → ฟังก์ชันย้อน: ลบแถวที่เพิ่มมาใหม่ · เขียนคืนแถวที่ถูกแก้ */
function transferSnapshot_(name, filter, keepNumbered) {
  var before = {};
  readRows_(name).filter(filter).forEach(function (r) { before[String(r.id)] = r; });
  return function () {
    var seen = {};
    readRows_(name).filter(filter).sort(function (a, b) { return b._row - a._row; }).forEach(function (r) {
      var old = before[String(r.id)];
      if (!old) { if (!(keepNumbered && r.docNo)) deleteRow_(name, r._row, r); return; }      // ใบที่ออกเลขแล้วไม่ลบ (เลขเอกสารห้ามหาย)
      seen[String(r.id)] = true;
      if (JSON.stringify(Object.assign({}, r, { _row: 0 })) !== JSON.stringify(Object.assign({}, old, { _row: 0 }))) updateRow_(name, r._row, old);
    });
    Object.keys(before).forEach(function (id) { if (!seen[id]) insertRow_(name, Object.assign({}, before[id])); });     // แถวที่ถูกลบไประหว่างทาง → ใส่คืน
  };
}

function transferCleanCondItems_(v) {
  if (v === undefined || v === null || (Array.isArray(v) && !v.length)) return null;
  return v;
}

/** บันทึกสภาพห้อง (in/out) ของการเข้าพัก · ใส่ undo · คืน true ถ้าบันทึกจริง */
function transferCondSave_(tenancyId, phase, items, by, role, undo) {
  var list = transferCleanCondItems_(items);
  if (!list) return false;
  var old = roomCondFind_(tenancyId, phase);
  roomCondSave_({ tenancyId: String(tenancyId), phase: phase, items: list, expectUpdatedAt: old ? String(old.updatedAt || '') : undefined, by: by, role: role });
  var now = roomCondFind_(tenancyId, phase);
  undo.push(function () {
    var cur = roomCondFind_(tenancyId, phase);
    if (!cur) return;
    if (old) updateRow_(SHEETS.ROOM_CONDITIONS, cur._row, old); else deleteRow_(SHEETS.ROOM_CONDITIONS, cur._row, cur);
  });
  return !old && !!now;
}

/**
 * p = { input: { id? | tenancyId, toRoom?, moveDate?, meterElecAfter?, meterWaterAfter?, elecSatang?, waterSatang?, lines?,
 *                newMeterElec?, newMeterWater?, assetOut?, assetIn?,
 *                contract?: { mode: 'keep'|'new', templateId?, contractStart?, contractMonths? },
 *                deposit?: { newSatang?, diffMode?: 'rd'|'refund'|'carry'|'none', rd?: { payDate?, channel, accountId?, slips?, note? }, refund?: { date, channel, note? } },
 *                note? }, by, role }
 * วันย้าย ≤ วันนี้ · ไม่มี id = สร้างและย้ายเลย · มี id (กำหนดไว้) = ทำต่อจากที่กำหนดไว้ · คืน { transfer, tenancy (ใหม่), carry, rd }
 */
function transferConfirm_(p) {
  requireBillHost_();
  p = p || {};
  transferAdmin_(p.role);
  var inp = p.input || {}, by = String(p.by || ''), role = p.role;
  tenancyAutoEnd_();                                                   // ผู้เช่าห้องปลายทางที่ถึงวันย้ายออกแล้วต้องจบก่อนตรวจห้อง
  var today = todayIso_();
  var row = inp.id ? findRow_(SHEETS.ROOM_TRANSFERS, String(inp.id)) : null;
  if (inp.id && !row) throw new Error('ไม่พบการย้ายห้องนี้');
  if (row && row.status !== 'กำหนดไว้') throw new Error('การย้ายห้องนี้' + row.status + 'แล้ว — ยืนยันซ้ำไม่ได้');
  var tn = findRow_(SHEETS.TENANCIES, row ? String(row.fromTenancyId) : String(inp.tenancyId || ''));
  if (!tn) throw new Error('ไม่พบการเข้าพักนี้');
  transferCheckSource_(tn);
  var sch = transferScheduledFor_(tn.id);
  if (sch && (!row || sch.id !== row.id)) throw new Error('การเข้าพักนี้มีการย้ายห้องที่กำหนดไว้แล้ว — ทำต่อจากรายการนั้น');
  var moveDate = cleanDate_(inp.moveDate === undefined || inp.moveDate === null || inp.moveDate === '' ? (row ? row.moveDate : today) : inp.moveDate, 'วันที่ย้ายห้อง', true);
  if (moveDate > today) throw new Error('ย้ายห้องได้ตั้งแต่วันย้าย (' + moveDate + ') — กำหนดล่วงหน้าด้วยปุ่มบันทึกการย้ายห้อง');
  var start = tenText_(tn.moveInDate || tn.contractStart);
  if (start && moveDate < start) throw new Error('วันที่ย้ายห้อง: ต้องไม่ก่อนวันที่เข้าพัก');
  var toRoom = String(inp.toRoom === undefined || inp.toRoom === null || inp.toRoom === '' ? (row ? row.toRoom : '') : inp.toRoom).trim();
  transferCheckDestination_(tn, toRoom, moveDate, row ? row.id : '');
  if (tenancyActive_(toRoom)) throw new Error('ห้อง ' + toRoom + ' ยังมีผู้เช่าอยู่');
  var warnings = [];
  if (tenancyOverlaps_(toRoom, moveDate, '', '').length) warnings.push('ช่วงวันที่ซ้อนกับการเข้าพักก่อนหน้าของห้อง ' + toRoom + ' — ตรวจวันที่ย้ายออกของผู้เช่าเก่า');
  var rows = moveOutRows_(), payRows = readRows_(SHEETS.BILL_PAYMENTS), invRows = readRows_(SHEETS.BILL_INVOICES), meterRows = readRows_(SHEETS.BILL_METERS);
  var has = function (v) { return v !== undefined && v !== null && String(v) !== ''; }, yes = function (v) { return v === true || v === 'true'; };
  if (!has(inp.meterElecAfter) && !has(inp.elecSatang) && !yes(inp.noElec)) throw new Error('ค่าไฟห้องเดิม: กรอกเลขมิเตอร์ล่าสุด หรือยอดค่าไฟ หรือเลือก "ไม่คิดค่าไฟ" ก่อนย้ายห้อง');
  var oldBr = readRows_(SHEETS.BILL_ROOMS).filter(function (r) { return String(r.room) === String(tn.room); })[0];
  if (oldBr && oldBr.waterMethod && billMethodUsesUnits_(oldBr.waterMethod) && !has(inp.meterWaterAfter) && !has(inp.waterSatang) && !yes(inp.noWater)) throw new Error('ค่าน้ำห้องเดิม: กรอกเลขมิเตอร์ล่าสุด หรือยอดค่าน้ำ หรือเลือก "ไม่คิดค่าน้ำ" ก่อนย้ายห้อง');
  var calc = moveOutCalc_(tn, transferCalcInput_(moveDate, inp), rows, payRows, invRows, meterRows);
  var carryPlan = transferCarryFromCalc_(calc);
  var dep = transferDepositPlan_(tn, inp.deposit);
  var dIn = inp.deposit || {};
  var rdIn = null;
  if (dep.mode === 'rd') {
    rdIn = dIn.rd || {};
    var ch = String(rdIn.channel === undefined || rdIn.channel === null ? '' : rdIn.channel).trim();
    if (BILL_PAY_CHANNELS.indexOf(ch) < 0) throw new Error('เก็บเงินประกันส่วนต่าง: เลือกช่องทางรับเงิน (เงินสด/โอน)');
    var rdPayDate = cleanDate_(rdIn.payDate === undefined || rdIn.payDate === null || rdIn.payDate === '' ? today : rdIn.payDate, 'วันที่รับเงินประกัน', true);
    if (rdPayDate > today) throw new Error('วันที่รับเงินประกัน: เป็นวันในอนาคตไม่ได้');
    rdIn = { payDate: rdPayDate, channel: ch, accountId: rdIn.accountId, slips: rdIn.slips, note: rdIn.note };
  }
  var refundIn = null;
  if (dep.mode === 'refund' && dIn.refund && dIn.refund.date) refundIn = transferCleanRefund_(dIn.refund, today, by);
  var cin = inp.contract || {}, cmode = String(cin.mode || 'keep').trim();
  if (cmode !== 'keep' && cmode !== 'new') throw new Error('สัญญา: เลือก ใช้สัญญาเดิม (keep) หรือ ทำสัญญาใหม่จากแม่แบบ (new)');
  var cfields = { contractStart: tenText_(tn.contractStart), contractMonths: tn.contractMonths === '' ? null : tn.contractMonths, contractEnd: tenText_(tn.contractEnd), terms: tn.terms, templateId: tenText_(tn.templateId),
    contractHtml: tn.contractHtml || '', contractHtmlAt: tn.contractHtmlAt || '', contractHtmlBy: tn.contractHtmlBy || '' };
  if (cmode === 'new') {
    var tid = String(cin.templateId || '').trim(), tpl = tid ? findRow_(SHEETS.CONTRACT_TEMPLATES, tid) : null;
    if (!tpl) throw new Error('ทำสัญญาใหม่: เลือกแม่แบบสัญญา');
    if (tpl.archived === true) throw new Error('แม่แบบนี้ถูกซ่อนไว้ — เลือกแม่แบบอื่น');
    var cStart = cleanDate_(cin.contractStart === undefined || cin.contractStart === null || cin.contractStart === '' ? moveDate : cin.contractStart, 'วันที่ทำสัญญา', true);
    var months = cin.contractMonths !== undefined && cin.contractMonths !== null && String(cin.contractMonths).trim() !== '' ? tenCleanMonths_(cin.contractMonths) : (tn.contractMonths ? Number(tn.contractMonths) : null);
    cfields = { contractStart: cStart, contractMonths: months, contractEnd: months ? tenContractEnd_(cStart, months) : '', terms: '[]', templateId: tid, contractHtml: '', contractHtmlAt: '', contractHtmlBy: '' };
  }
  var newElec = inp.newMeterElec === undefined || inp.newMeterElec === null || String(inp.newMeterElec) === '' ? null : billMeterCleanInt_(inp.newMeterElec, 'เลขมิเตอร์ไฟฟ้าห้องใหม่');
  var newWater = inp.newMeterWater === undefined || inp.newMeterWater === null || String(inp.newMeterWater) === '' ? null : billMeterCleanInt_(inp.newMeterWater, 'เลขมิเตอร์น้ำห้องใหม่');
  var note = billCleanText_(inp.note === undefined || inp.note === null ? (row ? row.note : '') : inp.note, 'หมายเหตุ', BILL_INV_NOTE_MAX, false);
  var nowIso = new Date().toISOString();
  var transferId = row ? String(row.id) : uid_('RT'), newId = uid_('TC');
  var openAtMove = billPayOpenInvoices_(tn.room, invRows, payRows, tenancyParty_(tn, tenantMap_())).map(function (o) { return { docNo: String(o.inv.docNo), remaining: o.remaining }; });
  var undo = [], meta = {
    moveDate: moveDate, fromRoom: String(tn.room), toRoom: toRoom, charges: { lines: calc.lines, amountSatang: calc.amount }, oldMeter: { elec: calc.meta.elec, water: calc.meta.water, ids: [] },
    newMeter: { elec: newElec, water: newWater, ids: [] }, cond: { outCreated: false, inCreated: false }, carryIds: [], contract: { mode: cmode, templateId: cfields.templateId }, openInvoices: openAtMove,
    deposit: { baseSatang: dep.availSatang - (dep.mode === 'refund' ? dep.refundSatang : 0), availSatang: dep.availSatang, targetSatang: dep.targetSatang, diffSatang: dep.diffSatang, mode: dep.mode, heldSatang: dep.heldSatang, newTotalSatang: dep.newTotalSatang, refundSatang: dep.refundSatang, offsetSatang: dep.offsetSatang, refund: refundIn, rd: null }
  };
  var newTn = null, doneRow = null, rdSaved = null;
  try {
    // 1) เลขมิเตอร์ห้องเดิม (ชนิด ย้ายออก) + สภาพห้องออก
    meta.oldMeter.ids = moveOutMeterRowsSave_(tn, calc, by, role);
    undo.push(function () { moveOutMeterRowsDelete_(tn, calc.meta); });
    meta.cond.outCreated = transferCondSave_(tn.id, 'out', inp.assetOut, by, role, undo);
    // 2) การเข้าพักใหม่ (ผู้เช่าคนเดิม)
    var obj = {
      id: newId, room: toRoom, tenantId: String(tn.tenantId), coTenantIds: tn.coTenantIds || '[]', status: TENANCY_ACTIVE, moveInDate: moveDate,
      contractStart: cfields.contractStart, contractMonths: cfields.contractMonths, contractEnd: cfields.contractEnd,
      depositSatang: dep.newTotalSatang, depositDocNo: tenText_(tn.depositDocNo), meterElecIn: '', meterWaterIn: '', moveOutDate: '', endReason: '',
      terms: cfields.terms || '[]', note: '', source: 'transfer', horgaTenantId: '', createdAt: nowIso, createdBy: by, updatedAt: nowIso, updatedBy: by,
      history: tenPush_(null, { at: nowIso, by: by, action: 'ย้ายห้องมาจากห้อง ' + tn.room, from: String(tn.id) }),
      templateId: cfields.templateId, contractHtml: cfields.contractHtml, contractHtmlAt: cfields.contractHtmlAt, contractHtmlBy: cfields.contractHtmlBy, roId: '',
      movedFromTenancyId: String(tn.id), movedToTenancyId: ''
    };
    newTn = insertRow_(SHEETS.TENANCIES, obj);
    undo.push(function () { transferDropNew_(newId, false, by); });      // ไม่ลบการเข้าพักที่มีใบมีเลขอ้างอิงอยู่ (จบแบบว่างเปล่าแทน)
    tenancySyncRoomRow_(toRoom);
    // 3) จบการเข้าพักห้องเดิม (ห้องเดิมว่างทันที) — ใส่ undo ก่อนทำ (พังกลางการจบก็ย้อนได้) · เก็บร่าง RI/RD ที่จะถูกยกเลิกอัตโนมัติไว้กู้ตอนยกเลิกการย้าย
    undo.push(transferSnapshot_(SHEETS.MOVEIN_RECEIPTS, function (r) { return String(r.tenancyId) === String(tn.id) || String(r.tenancyId) === newId; }, true));
    undo.push(function () { var c = findRow_(SHEETS.TENANCIES, tn.id); if (c) updateRow_(SHEETS.TENANCIES, c._row, tn); tenancySyncRoomRow_(tn.room); });
    meta.cancelledDrafts = moveOutRows_().filter(function (r) { return String(r.tenancyId) === String(tn.id) && r.status === 'รอชำระ' && r.kind !== 'RO'; }).map(function (r) { var o2 = Object.assign({}, r); delete o2._row; return o2; });
    var ended = tenancyEndApply_(tn, moveDate, TRANSFER_REASON, by, { movedToTenancyId: newId });
    // 4) รายการยกยอด (ค่าห้องเดิม + ส่วนลดเงินประกันถ้าเลือก)
    var plan = carryPlan.slice();
    var undoCarry = transferSnapshot_(SHEETS.BILL_CARRY_LINES, function (c) { return String(c.transferId) === transferId || String(c.tenancyId) === String(tn.id) || String(c.tenancyId) === newId; });
    undo.push(undoCarry);
    // รายการยกยอดที่ยังรอของการเข้าพักเดิม (จากการย้ายครั้งก่อน) → ส่งต่อให้การเข้าพักใหม่ · ย้อนได้ด้วย meta.forwardedCarry
    meta.forwardedCarry = [];
    transferCarryPending_(tn.id, '').forEach(function (c) {
      updateRow_(SHEETS.BILL_CARRY_LINES, c._row, Object.assign({}, c, { tenancyId: newId, updatedAt: nowIso, updatedBy: by }));
      meta.forwardedCarry.push(String(c.id));
    });
    plan.forEach(function (c) {
      var saved = insertRow_(SHEETS.BILL_CARRY_LINES, { id: uid_('CL'), tenancyId: newId, transferId: transferId, key: c.key, label: c.label, amountSatang: c.amountSatang, status: 'รอ', note: '', createdAt: nowIso, createdBy: by, updatedAt: nowIso, updatedBy: by });
      meta.carryIds.push(String(saved.id));
    });
    // 5) เลขมิเตอร์ตั้งต้นห้องใหม่ + สภาพห้องเข้า
    if (newElec !== null || newWater !== null) {
      var meterBefore = {}, meterRowsBefore = {};
      readRows_(SHEETS.BILL_METERS).forEach(function (m) { meterBefore[String(m.id)] = true; if (String(m.room) === String(toRoom)) { var o3 = Object.assign({}, m); delete o3._row; meterRowsBefore[String(m.id)] = o3; } });
      undo.push(transferSnapshot_(SHEETS.BILL_METERS, function (m) { return String(m.room) === String(toRoom); }));
      moveInMeters_({ tenancyId: newId, elec: newElec === null ? '' : newElec, water: newWater === null ? '' : newWater, by: by, role: role });
      meta.newMeter.ids = readRows_(SHEETS.BILL_METERS).filter(function (m) { return !meterBefore[String(m.id)]; }).map(function (m) { return String(m.id); });
      meta.newMeter.prior = [];       // แถวมิเตอร์ตั้งต้นเดิมของห้องใหม่ที่ถูกแก้ทับ → เก็บฉบับก่อนแก้ไว้คืนตอนยกเลิกการย้าย
      readRows_(SHEETS.BILL_METERS).forEach(function (m) {
        var b = meterRowsBefore[String(m.id)];
        if (b) { var o4 = Object.assign({}, m); delete o4._row; if (JSON.stringify(o4) !== JSON.stringify(b)) meta.newMeter.prior.push(b); }
      });
    }
    meta.cond.inCreated = transferCondSave_(newId, 'in', inp.assetIn, by, role, undo);
    // 6) บันทึกการย้ายห้อง "เสร็จ" ก่อนออก RD (เงินประกันที่ตามมาอ่านจากแถวนี้)
    var undoRow = row ? (function (r0) { return function () { var c = findRow_(SHEETS.ROOM_TRANSFERS, r0.id); if (c) updateRow_(SHEETS.ROOM_TRANSFERS, c._row, r0); }; })(row)
      : function () { var c = findRow_(SHEETS.ROOM_TRANSFERS, transferId); if (c) deleteRow_(SHEETS.ROOM_TRANSFERS, c._row, c); };
    var rowObj = {
      id: transferId, fromTenancyId: String(tn.id), toTenancyId: newId, fromRoom: String(tn.room), toRoom: toRoom, moveDate: moveDate, status: 'เสร็จ', meta: JSON.stringify(meta), note: note,
      history: transferPush_(row, { at: nowIso, by: by, action: 'ย้ายห้อง', from: String(tn.room), to: toRoom, moveDate: moveDate }),
      createdAt: row ? row.createdAt : nowIso, createdBy: row ? row.createdBy : by, doneAt: nowIso, doneBy: by, cancelledAt: '', cancelledBy: '', cancelReason: '', updatedAt: nowIso
    };
    doneRow = row ? updateRow_(SHEETS.ROOM_TRANSFERS, row._row, rowObj) : insertRow_(SHEETS.ROOM_TRANSFERS, rowObj);
    undo.push(undoRow);
    // 7) เก็บเงินประกันส่วนต่าง (RD ใบเดียว ร่าง → ยืนยัน)
    if (dep.mode === 'rd') {
      var d = moveInDraftSave_({ record: { tenancyId: newId, kind: 'RD', lines: [{ key: 'deposit', label: 'เงินประกันส่วนต่าง (ย้ายห้อง)', satang: dep.diffSatang }], payDate: rdIn.payDate, channel: rdIn.channel, accountId: rdIn.accountId, slips: rdIn.slips, note: rdIn.note }, by: by, role: role });
      var cf;
      try {
        cf = moveInConfirm_({ id: d.receipt.id, payDate: rdIn.payDate, channel: rdIn.channel, accountId: rdIn.accountId, slips: rdIn.slips, note: rdIn.note, expectUpdatedAt: d.receipt.updatedAt, by: by, role: role });
      } catch (eRd) {
        try { moveInCancel_({ id: d.receipt.id, reason: 'ย้ายห้องไม่สำเร็จ — ยกเลิกร่างอัตโนมัติ', by: by, role: role }); } catch (eRd2) { console.error('transfer rd draft cancel -> ' + eRd2); }
        throw eRd;
      }
      rdSaved = cf.receipt;
      undo.push(function () { moveInCancel_({ id: rdSaved.id, reason: 'ย้ายห้องไม่สำเร็จ — ยกเลิกอัตโนมัติ', by: by, role: role }); });
      meta.deposit.rd = { id: String(rdSaved.id), docNo: String(rdSaved.docNo) };
      doneRow = updateRow_(SHEETS.ROOM_TRANSFERS, doneRow._row, Object.assign({}, doneRow, { meta: JSON.stringify(meta) }));
    }
  } catch (e) {
    transferUndoAll_(undo);
    throw e;
  }
  try { logActivity_('ย้ายห้อง', tn.room, transferId + ' → ' + toRoom + ' · ' + calc.amount); } catch (eL) { console.error('transfer log -> ' + eL); }
  var used = transferCarryUsedMap_('');
  return {
    transfer: transferView_(doneRow), tenancy: tenancyView_(findRow_(SHEETS.TENANCIES, newId), tenantMap_(), p.role, todayIso_(), tenancyWarnDays_()),
    carry: transferCarryRows_().filter(function (c) { return String(c.transferId) === transferId; }).map(function (c) { return transferCarryView_(c, used); }), rd: rdSaved, warnings: warnings
  };
}

function transferCleanRefund_(r, today, by) {
  var date = cleanDate_(r.date, 'วันที่คืนเงิน', true);
  if (date > today) throw new Error('วันที่คืนเงิน: เป็นวันในอนาคตไม่ได้');
  var channel = String(r.channel === undefined || r.channel === null ? '' : r.channel).trim();
  if (BILL_PAY_CHANNELS.indexOf(channel) < 0) throw new Error('ช่องทางคืนเงิน: ต้องเป็น เงินสด หรือ โอน');
  return { date: date, channel: channel, note: billCleanText_(r.note, 'หมายเหตุ', 200, false), by: by, at: new Date().toISOString() };
}

/* ------------------------------------------------------------------ */
/*  คำสั่ง: ยกเลิก (ที่กำหนดไว้ / ที่เสร็จแล้ว)                               */
/* ------------------------------------------------------------------ */

/** p = { id, reason?, by, role } — กำหนดไว้ → ยกเลิก (ไม่ต้องมีเหตุผล) · เสร็จแล้ว → ย้อนทั้งชุดถ้าไม่มีบิล/ใบเสร็จ/รายการยกยอดที่ใช้แล้ว (ต้องมีเหตุผล) */
function transferCancel_(p) {
  requireBillHost_();
  p = p || {};
  transferAdmin_(p.role);
  var row = findRow_(SHEETS.ROOM_TRANSFERS, String(p.id || ''));
  if (!row) throw new Error('ไม่พบการย้ายห้องนี้');
  if (row.status === 'ยกเลิก') throw new Error('การย้ายห้องนี้ยกเลิกไปแล้ว');
  var done = row.status === 'เสร็จ';
  var reason = billCleanText_(p.reason, 'เหตุผลที่ยกเลิก', 200, done);
  if (done && reason.length < 3) throw new Error('เหตุผลที่ยกเลิก: ต้องยาวอย่างน้อย 3 ตัวอักษร');
  if (!reason) reason = 'ยกเลิกการย้ายห้องที่กำหนดไว้';
  var by = String(p.by || ''), nowIso = new Date().toISOString();
  if (!done) {
    var saved0 = updateRow_(SHEETS.ROOM_TRANSFERS, row._row, Object.assign({}, row, {
      status: 'ยกเลิก', cancelReason: reason, cancelledBy: by, cancelledAt: nowIso, updatedAt: nowIso,
      history: transferPush_(row, { at: nowIso, by: by, action: 'ยกเลิกการย้ายห้องที่กำหนดไว้', reason: reason })
    }));
    logActivity_('ยกเลิกการย้ายห้องที่กำหนดไว้', row.fromRoom, row.id);
    return { transfer: transferView_(saved0), reversed: false };
  }
  // ---- ย้อนการย้ายที่เสร็จแล้ว ----
  var meta = transferMeta_(row);
  var newTn = findRow_(SHEETS.TENANCIES, String(row.toTenancyId)), oldTn = findRow_(SHEETS.TENANCIES, String(row.fromTenancyId));
  if (!newTn || !oldTn) throw new Error('ไม่พบการเข้าพักของการย้ายห้องนี้ — ย้อนไม่ได้');
  if (newTn.status !== TENANCY_ACTIVE) throw new Error('การเข้าพักห้องใหม่ (' + newTn.room + ') จบไปแล้ว — ย้อนการย้ายห้องไม่ได้');
  if (String(oldTn.movedToTenancyId) !== String(newTn.id)) throw new Error('ข้อมูลการย้ายห้องไม่ตรงกัน — ย้อนไม่ได้');
  var used = transferCarryUsedMap_('');
  var fwd = Array.isArray(meta.forwardedCarry) ? meta.forwardedCarry.map(String) : [];
  var carryRows = transferCarryRows_().filter(function (c) { return String(c.transferId) === String(row.id) || String(c.tenancyId) === String(newTn.id); });
  var usedCarry = carryRows.filter(function (c) { return used[String(c.id)]; })[0];
  if (usedCarry) throw new Error('รายการยกยอด "' + usedCarry.label + '" ถูกใช้ในบิล ' + (used[String(usedCarry.id)].docNo || 'ร่าง') + ' แล้ว — ยกเลิกบิลนั้นก่อนจึงจะย้อนการย้ายห้องได้');
  var inv = readRows_(SHEETS.BILL_INVOICES).filter(function (r) { return String(r.tenancyId) === String(newTn.id) && r.status !== 'ยกเลิก'; })[0];
  if (inv) throw new Error('การเข้าพักห้องใหม่มีบิล ' + (inv.docNo || 'ร่าง') + ' แล้ว — ยกเลิก/ลบบิลก่อนจึงจะย้อนการย้ายห้องได้');
  var pay = readRows_(SHEETS.BILL_PAYMENTS).filter(function (r) { return String(r.payerTenancyId) === String(newTn.id) && r.status !== 'ยกเลิก' && r.status !== 'ปฏิเสธ'; })[0];
  if (pay) throw new Error('การเข้าพักห้องใหม่มีใบเสร็จ/รายการรับเงิน ' + (pay.docNo || 'รอตรวจ') + ' แล้ว — ยกเลิกก่อนจึงจะย้อนการย้ายห้องได้');
  var anyRc = moveOutRows_().filter(function (r) { return String(r.tenancyId) === String(newTn.id) && r.status !== 'ยกเลิก'; })[0];
  if (anyRc) throw new Error('การเข้าพักห้องใหม่มีใบ ' + anyRc.kind + ' ' + (anyRc.docNo || '(ร่าง)') + ' อยู่ในระบบแล้ว — ย้อนการย้ายห้องไม่ได้ (ใบที่มีเลข/ร่างอ้างอิงการเข้าพักนี้ ไม่ลบ)');
  if (hostSheets_().indexOf(SHEETS.SIGN_LINKS) >= 0 && readRows_(SHEETS.SIGN_LINKS).some(function (s) { return String(s.tenancyId) === String(newTn.id); })) throw new Error('การเข้าพักห้องใหม่มีลิงก์เซ็นสัญญาออนไลน์แล้ว — ย้อนการย้ายห้องไม่ได้');
  if (transferScheduledFor_(newTn.id)) throw new Error('การเข้าพักห้องใหม่มีการย้ายห้องต่อที่กำหนดไว้ — ยกเลิกก่อน');
  if (meta.deposit && meta.deposit.refund) throw new Error('บันทึกการคืนเงินประกันของการย้ายนี้ไว้แล้ว — ล้างการบันทึกคืนเงินก่อนจึงจะย้อนได้');
  var clash = tenancyActive_(oldTn.room);
  if (clash) throw new Error('ห้องเดิม (' + oldTn.room + ') มีผู้เช่าคนใหม่เข้าพักแล้ว — ย้อนการย้ายห้องไม่ได้');
  if (hostSheets_().indexOf(SHEETS.BOOKINGS) >= 0 && readRows_(SHEETS.BOOKINGS).some(function (b) { return b.status === 'จอง' && String(b.room) === String(oldTn.room); })) throw new Error('ห้องเดิม (' + oldTn.room + ') มีการจองห้องแล้ว — ย้อนการย้ายห้องไม่ได้ (ยกเลิกการจองก่อน)');
  transferCheckRoomFree_(oldTn.room, '');
  var undo = [];
  try {
    // ลบเลขมิเตอร์ที่การย้ายสร้าง
    undo.push(transferSnapshot_(SHEETS.BILL_METERS, function (m) { return String(m.room) === String(oldTn.room) || String(m.room) === String(newTn.room); }));
    moveOutMeterRowsDelete_(oldTn, meta);
    readRows_(SHEETS.BILL_METERS).filter(function (m) { return (meta.newMeter && Array.isArray(meta.newMeter.ids) ? meta.newMeter.ids : []).indexOf(String(m.id)) >= 0; })
      .sort(function (a, b) { return b._row - a._row; }).forEach(function (m) { deleteRow_(SHEETS.BILL_METERS, m._row, m); });
    (meta.newMeter && Array.isArray(meta.newMeter.prior) ? meta.newMeter.prior : []).forEach(function (pm) {       // คืนเลขตั้งต้นเดิมของห้องใหม่ที่ถูกแก้ทับตอนย้าย
      var cur = findRow_(SHEETS.BILL_METERS, String(pm.id));
      if (cur) updateRow_(SHEETS.BILL_METERS, cur._row, pm); else insertRow_(SHEETS.BILL_METERS, Object.assign({}, pm));
    });
    // สภาพห้อง
    undo.push(transferSnapshot_(SHEETS.ROOM_CONDITIONS, function (c) { return String(c.tenancyId) === String(newTn.id) || (meta.cond && meta.cond.outCreated && String(c.tenancyId) === String(oldTn.id) && c.phase === 'out'); }));
    readRows_(SHEETS.ROOM_CONDITIONS).filter(function (c) { return String(c.tenancyId) === String(newTn.id) || (meta.cond && meta.cond.outCreated && String(c.tenancyId) === String(oldTn.id) && c.phase === 'out'); })
      .sort(function (a, b) { return b._row - a._row; }).forEach(function (c) { deleteRow_(SHEETS.ROOM_CONDITIONS, c._row, c); });
    // รายการยกยอด → ยกเลิก
    undo.push(transferSnapshot_(SHEETS.BILL_CARRY_LINES, function (c) { return String(c.transferId) === String(row.id) || String(c.tenancyId) === String(newTn.id) || fwd.indexOf(String(c.id)) >= 0; }));
    carryRows.forEach(function (c) {          // รายการที่ส่งต่อมาจากการเข้าพักเดิม → คืนให้การเข้าพักเดิม (ไม่ยกเลิก)
      if (fwd.indexOf(String(c.id)) >= 0) updateRow_(SHEETS.BILL_CARRY_LINES, c._row, Object.assign({}, c, { tenancyId: String(oldTn.id), updatedAt: nowIso, updatedBy: by }));
    });
    carryRows.forEach(function (c) { if (fwd.indexOf(String(c.id)) < 0 && c.status !== 'ยกเลิก') updateRow_(SHEETS.BILL_CARRY_LINES, c._row, Object.assign({}, c, { status: 'ยกเลิก', updatedAt: nowIso, updatedBy: by, note: 'ยกเลิกการย้ายห้อง' })); });
    // ร่างใบ RI/RD ของการเข้าพักเดิมที่ถูกยกเลิกอัตโนมัติตอนย้าย → กู้คืนเป็นร่าง · การเข้าพักห้องใหม่ → ลบ
    undo.push(transferSnapshot_(SHEETS.MOVEIN_RECEIPTS, function (r) { return String(r.tenancyId) === String(oldTn.id); }, true));
    (Array.isArray(meta.cancelledDrafts) ? meta.cancelledDrafts : []).forEach(function (d0) {
      var cur = findRow_(SHEETS.MOVEIN_RECEIPTS, String(d0.id));
      if (cur && cur.status === 'ยกเลิก' && !cur.docNo) updateRow_(SHEETS.MOVEIN_RECEIPTS, cur._row, d0);
    });
    var newBefore = newTn;
    transferDropNew_(newTn.id, true, by);      // จบแบบว่างเปล่า (ไม่ลบแถว) — ออกจากสายย้ายห้อง/ประวัติ/บิล/รายงาน
    undo.push(function () { var c = findRow_(SHEETS.TENANCIES, newBefore.id); if (c) updateRow_(SHEETS.TENANCIES, c._row, newBefore); tenancySyncRoomRow_(newBefore.room); });
    // การเข้าพักห้องเดิมกลับมา active
    var oldBefore = oldTn;
    var restored = updateRow_(SHEETS.TENANCIES, oldTn._row, Object.assign({}, oldTn, {
      status: TENANCY_ACTIVE, moveOutDate: '', endReason: '', movedToTenancyId: '', updatedAt: nowIso, updatedBy: by,
      history: tenPush_(oldTn, { at: nowIso, by: by, action: 'ยกเลิกการย้ายห้อง — เปิดการเข้าพักกลับมา', reason: reason })
    }));
    undo.push(function () { var c = findRow_(SHEETS.TENANCIES, oldBefore.id); if (c) updateRow_(SHEETS.TENANCIES, c._row, oldBefore); tenancySyncRoomRow_(oldBefore.room); });
    tenancySyncRoomRow_(restored.room);
    tenancySyncRoomRow_(newBefore.room);
  } catch (e) {
    transferUndoAll_(undo);
    throw e;
  }
  var saved = updateRow_(SHEETS.ROOM_TRANSFERS, row._row, Object.assign({}, row, {
    status: 'ยกเลิก', cancelReason: reason, cancelledBy: by, cancelledAt: nowIso, updatedAt: nowIso,
    history: transferPush_(row, { at: nowIso, by: by, action: 'ยกเลิกการย้ายห้อง (ย้อนทั้งชุด)', reason: reason })
  }));
  try { logActivity_('ยกเลิกการย้ายห้อง', row.fromRoom, row.id + ' · ' + reason); } catch (eL) { console.error('transfer log -> ' + eL); }
  return { transfer: transferView_(saved), reversed: true, tenancy: tenancyView_(findRow_(SHEETS.TENANCIES, oldTn.id), tenantMap_(), p.role, todayIso_(), tenancyWarnDays_()) };
}

/* ------------------------------------------------------------------ */
/*  คำสั่ง: บันทึกคืนเงินประกัน · แก้รายการยกยอด                              */
/* ------------------------------------------------------------------ */

/** p = { id, date, channel, note, clear?, by, role } — บันทึกว่าคืนเงินประกันส่วนต่างให้ผู้เช่าแล้ว (ไม่ลง Finance · ไม่มีเลขเอกสาร) · clear = ล้างการบันทึก */
function transferRefund_(p) {
  requireBillHost_();
  p = p || {};
  transferAdmin_(p.role);
  var row = findRow_(SHEETS.ROOM_TRANSFERS, String(p.id || ''));
  if (!row) throw new Error('ไม่พบการย้ายห้องนี้');
  if (row.status !== 'เสร็จ') throw new Error('บันทึกการคืนเงินได้เฉพาะการย้ายห้องที่เสร็จแล้ว');
  var meta = transferMeta_(row), dep = meta.deposit || {};
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  if (p.clear === true || p.clear === 'true') {
    if (!dep.refund) throw new Error('ยังไม่มีการบันทึกคืนเงินให้ล้าง');
    dep.refund = null;
  } else {
    if (!(Math.round(billNum_(dep.refundSatang)) > 0)) throw new Error('การย้ายห้องนี้ไม่มียอดเงินประกันที่ต้องคืนผู้เช่า');
    dep.refund = transferCleanRefund_({ date: p.date, channel: p.channel, note: p.note }, todayIso_(), by);
  }
  meta.deposit = dep;
  var saved = updateRow_(SHEETS.ROOM_TRANSFERS, row._row, Object.assign({}, row, {
    meta: JSON.stringify(meta), updatedAt: nowIso,
    history: transferPush_(row, { at: nowIso, by: by, action: dep.refund ? 'บันทึกคืนเงินประกัน' : 'ล้างการบันทึกคืนเงินประกัน' })
  }));
  try { logActivity_(dep.refund ? 'บันทึกคืนเงินประกัน (ย้ายห้อง)' : 'ล้างบันทึกคืนเงินประกัน (ย้ายห้อง)', row.fromRoom, row.id); } catch (e) { console.error('transfer log -> ' + e); }
  return { transfer: transferView_(saved) };
}

/**
 * p = { input: { id? | (tenancyId, label, amountSatang), label?, amountSatang?, delete? }, by, role }
 * แก้/ลบ (ยกเลิก) รายการยกยอดที่ยังรอ · เพิ่มรายการเอง (ชนิด manual) ให้การเข้าพักที่ย้ายห้องมา · รายการที่บิลอ้างแล้ว (ร่าง/ออกแล้ว) แก้ในบิลแทน
 */
function transferCarrySave_(p) {
  requireBillHost_();
  p = p || {};
  transferAdmin_(p.role);
  var inp = p.input || {}, by = String(p.by || ''), nowIso = new Date().toISOString();
  var row = inp.id ? findRow_(SHEETS.BILL_CARRY_LINES, String(inp.id)) : null;
  if (inp.id && !row) throw new Error('ไม่พบรายการยกยอดนี้');
  var used = transferCarryUsedMap_('');
  if (row) {
    if (row.status !== 'รอ') throw new Error('รายการยกยอดนี้ยกเลิกแล้ว — แก้ไม่ได้');
    if (used[String(row.id)]) throw new Error('รายการนี้ถูกใช้ในบิล ' + (used[String(row.id)].docNo || 'ร่าง') + ' แล้ว — แก้ในบิลแทน (หรือยกเลิกบิลก่อน)');
    var saved;
    if (inp.delete === true || inp.delete === 'true') {
      saved = updateRow_(SHEETS.BILL_CARRY_LINES, row._row, Object.assign({}, row, { status: 'ยกเลิก', updatedAt: nowIso, updatedBy: by }));
      logActivity_('ลบรายการยกยอด', String(row.tenancyId), row.id + ' · ' + row.label);
    } else {
      var label = inp.label === undefined || inp.label === null ? String(row.label) : billCleanText_(inp.label, 'ชื่อรายการ', TRANSFER_LABEL_MAX, true);
      var amount = inp.amountSatang === undefined || inp.amountSatang === null || inp.amountSatang === '' ? Math.round(billNum_(row.amountSatang)) : transferCleanCarrySatang_(String(row.key), inp.amountSatang);
      saved = updateRow_(SHEETS.BILL_CARRY_LINES, row._row, Object.assign({}, row, { label: label, amountSatang: amount, updatedAt: nowIso, updatedBy: by }));
      logActivity_('แก้รายการยกยอด', String(row.tenancyId), row.id + ' · ' + amount);
    }
    return { carry: transferCarryView_(saved, used) };
  }
  var tn = findRow_(SHEETS.TENANCIES, String(inp.tenancyId || ''));
  if (!tn) throw new Error('ไม่พบการเข้าพัก');
  if (tn.status !== TENANCY_ACTIVE || !String(tn.movedFromTenancyId || '')) throw new Error('เพิ่มรายการยกยอดได้เฉพาะการเข้าพักที่ยังอยู่และย้ายห้องมา');
  var done = transferDoneInto_(tn.id);
  var key = 'manual', amt = transferCleanCarrySatang_(key, inp.amountSatang);
  var ins = insertRow_(SHEETS.BILL_CARRY_LINES, {
    id: uid_('CL'), tenancyId: String(tn.id), transferId: done ? String(done.id) : '', key: key, label: billCleanText_(inp.label, 'ชื่อรายการ', TRANSFER_LABEL_MAX, true), amountSatang: amt, status: 'รอ', note: '',
    createdAt: nowIso, createdBy: by, updatedAt: nowIso, updatedBy: by
  });
  logActivity_('เพิ่มรายการยกยอด', String(tn.room), ins.id + ' · ' + amt);
  return { carry: transferCarryView_(ins, used) };
}

/* ------------------------------------------------------------------ */
/*  สายการย้ายห้อง (เฟส 2f ขั้น 3): การเข้าพักในสายเดียวกัน = ฝ่ายเดียวกัน       */
/* ------------------------------------------------------------------ */

var TRANSFER_CHAIN_CACHE_ = null;
function transferChainReset_() { TRANSFER_CHAIN_CACHE_ = null; }

/**
 * ดัชนีสาย: { from: {id: การเข้าพักก่อนหน้า}, to: {id: การเข้าพักถัดไป}, info: {id: {room, status}} } เฉพาะแถวที่มีลิงก์ย้ายห้อง
 * จำไว้สั้น ๆ (จำนวนแถว + 2 วินาที) เพราะถูกเรียกต่อบิลหลายครั้ง · ผู้ย้าย/ยกเลิกย้ายเรียก transferChainReset_
 */
function transferChainIndex_() {
  var empty = { from: {}, to: {}, info: {}, any: false };
  if (hostSheets_().indexOf(SHEETS.TENANCIES) < 0) return empty;
  var n = ensureSheet_(SHEETS.TENANCIES).getLastRow(), now = Date.now(), c = TRANSFER_CHAIN_CACHE_;
  if (c && c.n === n && now - c.at < 2000) return c.idx;
  var idx = { from: {}, to: {}, info: {}, any: false };
  readRows_(SHEETS.TENANCIES).forEach(function (t) {
    var f = String(t.movedFromTenancyId || ''), to = String(t.movedToTenancyId || '');
    if (!f && !to) return;
    idx.any = true;
    var id = String(t.id);
    idx.info[id] = { room: String(t.room), status: String(t.status) };
    if (f) { idx.from[id] = f; if (!idx.to[f]) idx.to[f] = id; }
    if (to) { idx.to[id] = to; if (!idx.from[to]) idx.from[to] = id; }
  });
  TRANSFER_CHAIN_CACHE_ = { n: n, at: now, idx: idx };
  return idx;
}

/** anc เป็นการเข้าพักก่อนหน้า (ย้ายห้องต่อกันมา) ของ id หรือไม่ */
function transferChainAncestor_(anc, id) {
  anc = String(anc || ''); id = String(id || '');
  if (!anc || !id || anc === id) return false;
  var idx = transferChainIndex_();
  if (!idx.any) return false;
  var cur = id, guard = 0;
  while (idx.from[cur] && guard++ < 50) { cur = idx.from[cur]; if (cur === anc) return true; }
  return false;
}

/** การเข้าพักสองรหัส (ต่างกัน) อยู่ในสายย้ายห้องเดียวกันหรือไม่ */
function transferChainSame_(a, b) {
  return transferChainAncestor_(a, b) || transferChainAncestor_(b, a);
}

/** การเข้าพักนี้มีการเข้าพักถัดไปในสาย (ย้ายห้องต่อไปแล้ว) หรือไม่ */
function transferChainHasDescendant_(tenancyId) {
  var idx = transferChainIndex_(), id = String(tenancyId || '');
  return !!(id && idx.any && idx.to[id]);
}

/**
 * ห้องของการเข้าพักสุดท้ายในสาย (ไม่ว่ายัง active หรือจบแล้ว) เมื่ออยู่คนละห้องกับของ tenancyId · ไม่มีการเข้าพักถัดไป/ห้องเดียวกัน → ''
 * ใช้ตัดสินว่ายอดค้าง/เครดิตของฝ่ายนี้ไปแสดงที่ห้องไหน
 */
function transferChainActiveRoom_(tenancyId) {
  var idx = transferChainIndex_(), id = String(tenancyId || '');
  if (!id || !idx.any || !idx.to[id]) return '';
  var cur = id, guard = 0;
  while (idx.to[cur] && guard++ < 50) cur = idx.to[cur];
  var last = idx.info[cur], own = idx.info[id];
  return last && cur !== id && (!own || own.room !== last.room) ? last.room : '';
}

/* ------------------------------------------------------------------ */
/*  รายการยกยอดที่ค้างเมื่อการเข้าพักจบด้วยการย้ายออก (2e)                       */
/* ------------------------------------------------------------------ */

/** รายการยกยอดที่รอของการเข้าพัก → บรรทัดใบ RO (key carry_<id> · ติดลบได้เฉพาะลดเงินประกัน/รายการเอง) */
function transferCarryMoveOutLines_(tn) {
  if (!tn || hostSheets_().indexOf(SHEETS.BILL_CARRY_LINES) < 0) return [];
  return transferCarryPending_(tn.id, '').map(function (c) { return { key: 'carry_' + c.id, label: String(c.label), satang: Math.round(billNum_(c.amountSatang)) }; });
}

/** บรรทัด carry_ ในใบ RO ที่ยืนยัน → รายการยกยอดเป็น "ใช้ในใบย้ายออก" (note = รหัสใบ) */
function transferCarryMarkUsed_(lines, roId, by) {
  var nowIso = new Date().toISOString();
  (Array.isArray(lines) ? lines : []).forEach(function (l) {
    var m = /^carry_(.+)$/.exec(String(l && l.key));
    if (!m) return;
    var c = findRow_(SHEETS.BILL_CARRY_LINES, m[1]);
    if (c && c.status === 'รอ') updateRow_(SHEETS.BILL_CARRY_LINES, c._row, Object.assign({}, c, { status: 'ใช้ในใบย้ายออก', note: String(roId), updatedAt: nowIso, updatedBy: String(by || '') }));
  });
}

/** ยกเลิกใบ RO → รายการยกยอดที่ใบนี้ใช้กลับเป็นรอ */
function transferCarryRelease_(roId, by) {
  if (hostSheets_().indexOf(SHEETS.BILL_CARRY_LINES) < 0) return;
  var nowIso = new Date().toISOString();
  transferCarryRows_().forEach(function (c) {
    if (c.status === 'ใช้ในใบย้ายออก' && String(c.note) === String(roId)) updateRow_(SHEETS.BILL_CARRY_LINES, c._row, Object.assign({}, c, { status: 'รอ', note: '', updatedAt: nowIso, updatedBy: String(by || '') }));
  });
}

/** ประวัติห้องของสายย้ายห้อง (เก่า → ใหม่) ของการเข้าพัก · ไม่มีลิงก์ย้ายห้อง = [] */
function transferChainHistory_(tn) {
  var idx = transferChainIndex_(), id = String(tn.id);
  if (!idx.any || (!idx.from[id] && !idx.to[id])) return [];
  var first = id, guard = 0;
  while (idx.from[first] && guard++ < 50) first = idx.from[first];
  var out = [], cur = first;
  guard = 0;
  while (cur && guard++ < 50) {
    var t = findRow_(SHEETS.TENANCIES, cur);
    if (!t) break;
    out.push({ id: String(t.id), room: String(t.room), moveInDate: tenText_(t.moveInDate), moveOutDate: tenText_(t.moveOutDate), status: String(t.status), current: String(t.id) === id });
    cur = idx.to[cur] || '';
  }
  return out.length > 1 ? out : [];
}

/** การเข้าพักห้องใหม่ที่ถูกย้อน/พังกลางทาง: ไม่มีใบมีเลข (และไม่บังคับ) = ลบแถว · ไม่งั้นจบแบบว่างเปล่า (endReason ยกเลิกการย้ายห้อง · ตัดจากสายย้ายห้อง) */
function transferDropNew_(newId, forceEnd, by) {
  var c = findRow_(SHEETS.TENANCIES, String(newId));
  if (!c) return;
  // ลิงก์ LINE + รหัสผูกที่ผูกไว้กับการเข้าพักใหม่ ต้องกลับไปอยู่กับการเข้าพักเดิม (ไม่งั้นผู้เช่าไม่ได้รับข้อความ)
  if (c.movedFromTenancyId) { try { lineRepoint_(String(newId), String(c.movedFromTenancyId)); } catch (eL) { console.error('line repoint -> ' + eL); } }
  var numbered = moveOutRows_().some(function (r) { return String(r.tenancyId) === String(newId) && r.docNo; });
  if (!forceEnd && !numbered) deleteRow_(SHEETS.TENANCIES, c._row, c);
  else {
    var nowIso = new Date().toISOString();
    updateRow_(SHEETS.TENANCIES, c._row, Object.assign({}, c, {
      status: TENANCY_ENDED, moveOutDate: tenText_(c.moveInDate), endReason: TENANCY_VOID_REASON, movedFromTenancyId: '', movedToTenancyId: '', updatedAt: nowIso, updatedBy: String(by || ''),
      history: tenPush_(c, { at: nowIso, by: String(by || ''), action: 'ยกเลิกการย้ายห้อง — การเข้าพักนี้เป็นโมฆะ' })
    }));
  }
  tenancySyncRoomRow_(c.room);
}

/** ส่วนต่างเงินประกัน (เลือก "ลดในบิลถัดไป") ที่ยังรอหักบิล · สตางค์ */
function transferOffsetPayments_(row) {
  var marker = transferOffsetMarker_(row);
  return readRows_(SHEETS.BILL_PAYMENTS).filter(function (r) {
    return r.status === 'ยืนยันแล้ว' && r.channel === MOVEOUT_DEDUCT_CHANNEL && String(r.payerTenancyId) === String(row.toTenancyId) && String(r.note || '').indexOf(marker) >= 0;
  });
}
function transferOffsetMarker_(row) { return '[ส่วนต่างเงินประกัน ' + row.id + ']'; }
/** คำนวณจากใบ RC ที่ยืนยันอยู่จริง (ยกเลิก RC แล้วส่วนต่างกลับมารอหัก) — ไม่เก็บยอดที่หักไว้ซ้ำ */
function transferOffsetPending_(row) {
  var dep = transferMeta_(row).deposit || {}, left = Math.round(billNum_(dep.offsetSatang));
  if (left <= 0) return 0;
  transferOffsetPayments_(row).forEach(function (r) { left -= Math.round(billNum_(r.amount)); });
  return Math.max(0, left);
}

/**
 * p = { id (การย้ายห้อง), invoiceId, satang, by, role } — หักส่วนต่างเงินประกันจากบิลค้างของสายนี้: ออก RC ช่องทาง หักเงินประกัน (ใช้ moveOutDeduct_ ของ 2e เป๊ะ — นับเป็นรายรับค่าเช่าวันที่ออก RC · เงินประกันที่ถือลดลงตามนั้น)
 */
function transferOffset_(p) {
  requireBillHost_();
  p = p || {};
  transferAdmin_(p.role);
  var row = findRow_(SHEETS.ROOM_TRANSFERS, String(p.id || ''));
  if (!row) throw new Error('ไม่พบการย้ายห้องนี้');
  if (row.status !== 'เสร็จ') throw new Error('หักส่วนต่างเงินประกันได้เฉพาะการย้ายห้องที่เสร็จแล้ว');
  var pending = transferOffsetPending_(row);
  if (pending <= 0) throw new Error('การย้ายห้องนี้ไม่มีส่วนต่างเงินประกันรอหักบิล');
  var newTn = findRow_(SHEETS.TENANCIES, String(row.toTenancyId));
  if (!newTn || newTn.status !== TENANCY_ACTIVE) throw new Error('การเข้าพักห้องใหม่จบไปแล้ว — หักบิลจากเงินประกันไม่ได้');
  var satang = billPayCleanAmount_(p.satang);
  if (satang > pending) throw new Error('หักเกินส่วนต่างที่รอหัก (เหลือ ' + billMoneyText_(pending) + ' บาท)');
  var res = moveOutDeduct_({ tenancyId: newTn.id, invoiceId: p.invoiceId, satang: satang, by: p.by, role: p.role, note: 'หักส่วนต่างเงินประกัน ห้อง ' + newTn.room + ' ' + transferOffsetMarker_(row) });      // ยอดที่หักอ่านจาก RC นี้โดยตรง (ไม่เก็บใน meta)
  var nowIso = new Date().toISOString();
  var saved = updateRow_(SHEETS.ROOM_TRANSFERS, row._row, Object.assign({}, row, {
    updatedAt: nowIso, history: transferPush_(row, { at: nowIso, by: String(p.by || ''), action: 'หักส่วนต่างเงินประกันจากบิล', satang: satang, docNo: String(res.payment.docNo || '') })
  }));
  return { transfer: transferView_(saved), payment: res.payment };
}
