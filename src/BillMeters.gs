/**
 * BillMeters.gs — API จดมิเตอร์ (เฟส 1b) · ตาราง BillMeters อยู่บน Cloudflare อย่างเดียว
 * สูตรคิดหน่วยและคำเตือนอยู่ที่ BillMeterCalc.gs
 *
 * billMeterRound_ = ฟังก์ชันระดับรอบตัวเดียว (เฟส 1c ใช้ตัวนี้ ห้ามคิดหน่วย/ค่าไฟที่อื่น)
 * saveBillMeters_ = บันทึกทีละห้องแบบทั้งหมดหรือไม่มีเลย · ข้อมูลผิดคืนเป็น error ของห้องนั้น ห้องอื่นไม่กระทบ
 */

var BILL_METER_PAIR = ['ถอดมิเตอร์เก่า', 'มิเตอร์ใหม่'];
var BILL_METER_NEG_TEXT = 'เลขน้อยกว่าเลขก่อน — เลือก มิเตอร์วน / เปลี่ยนมิเตอร์ / แก้เลข';

/* ------------------------------------------------------------------ */
/*  ตัวช่วย                                                              */
/* ------------------------------------------------------------------ */

function billMeterSide_(kind) { return kind === 'ไฟ' ? 'elec' : 'water'; }

/** เลขมิเตอร์จากที่พิมพ์: ตัดช่องว่าง/จุลภาค เลขไทย → อารบิก · ว่าง → null · ต้องเป็นจำนวนเต็ม ≥ 0 */
function billMeterCleanInt_(v, label) {
  if (v === null || v === undefined) return null;
  var s = String(v).replace(/[๐-๙]/g, function (c) { return String(c.charCodeAt(0) - 0x0E50); }).replace(/[\s,]/g, '');
  if (s === '') return null;
  if (!/^\d+$/.test(s)) throw new Error(label + ': ต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป (ไม่ใส่ทศนิยมหรือเครื่องหมาย)');
  var n = Number(s);
  if (!isFinite(n) || n > 999999999) throw new Error(label + ': เลขมากเกินไป');
  return n;
}

function billMeterParseHistory_(s) {
  if (!s) return [];
  try { var a = JSON.parse(String(s)); return Array.isArray(a) ? a : []; } catch (e) { return []; }
}

function billMeterSameNum_(a, b) {
  var ea = a === null || a === undefined || a === '', eb = b === null || b === undefined || b === '';
  return ea || eb ? ea === eb : Number(a) === Number(b);
}

function billMeterCopy_(r) {
  var o = {};
  Object.keys(r).forEach(function (k) { o[k] = r[k]; });
  return o;
}

function billMeterFind_(rows, kind, month, type) {
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].kind === kind && String(rows[i].month) === month && rows[i].type === type) return rows[i];
  }
  return null;
}

function billMeterCanEdit_(role) { return roleRank_(role) >= roleRank_(ROLE.EDITOR); }

function billMeterCheckMonth_(month) {
  month = String(month || '').trim();
  if (!BILL_MONTH_RE.test(month)) throw new Error('รอบเดือน: ต้องเป็นรูปแบบ YYYY-MM เช่น 2026-11');
  return month;
}

/* ------------------------------------------------------------------ */
/*  สรุปรอบ (ตัวเดียวที่ 1c ใช้)                                          */
/* ------------------------------------------------------------------ */

function billMeterRound_(kind, month, role) {
  requireBillHost_();
  kind = String(kind || 'ไฟ').trim();
  if (BILL_METER_KINDS.indexOf(kind) < 0) throw new Error('ชนิดมิเตอร์: ต้องเป็น ไฟ หรือ น้ำ');
  month = billMeterCheckMonth_(month);
  var side = billMeterSide_(kind);
  var vals = billBuildingValues_();
  var settings = { spikePct: billNum_(vals.bill_meter_spike_pct), spikeMin: billNum_(vals.bill_meter_spike_min), vacantMax: billNum_(vals.bill_meter_vacant_max) };

  var byRoom = {};
  readRows_(SHEETS.BILL_METERS).forEach(function (r) {
    if (r.kind !== kind) return;
    (byRoom[String(r.room)] = byRoom[String(r.room)] || []).push(r);
  });
  var billRooms = {}, waterNeeded = false;
  readRows_(SHEETS.BILL_ROOMS).forEach(function (r) { billRooms[String(r.room)] = r; });
  var bills = readRows_(SHEETS.BILL_UTILITIES).filter(function (u) { return String(u.month) === month && u.kind === kind; });
  var billRate = billRateFromBills_(bills);
  var billUnits = null;
  bills.forEach(function (u) { billUnits = (billUnits === null ? 0 : billUnits) + billNum_(u.units); });

  var roomRows = readRows_(SHEETS.ROOMS).slice().sort(function (a, b) {
    var fa = billNum_(a.floor), fb = billNum_(b.floor);
    if (fa !== fb) return fa - fb;
    return String(a.room) < String(b.room) ? -1 : String(a.room) > String(b.room) ? 1 : 0;
  });
  var sum = { total: 0, done: 0, photoOnly: 0, missing: [], unitsTotal: 0, chargeTotalSatang: 0, billUnits: billUnits, overBill: false };
  var rooms = roomRows.map(function (rr) {
    var room = String(rr.room), pts = byRoom[room] || [];
    var info = billMeterUnits_(pts, month);
    var cur = billMeterFind_(pts, kind, month, 'ประจำเดือน');
    var start = billMeterFind_(pts, kind, month, 'ตั้งต้น');
    var oldP = billMeterFind_(pts, kind, month, 'ถอดมิเตอร์เก่า'), newP = billMeterFind_(pts, kind, month, 'มิเตอร์ใหม่');
    var status = cur && cur.status ? cur.status : rr.status;
    var occupied = status === BILL_OCCUPIED;
    var br = billRooms[room];
    if (br && br.waterMethod && billMethodUsesUnits_(br.waterMethod)) waterNeeded = true;

    var history = [];
    for (var i = 1; i <= 3; i++) history.push(billMeterUnits_(pts, billMonthAdd_(month, -i)).units);
    var lastMonthly = null;
    pts.forEach(function (p) {
      if (p.type === 'ประจำเดือน' && billMeterHasValue_(p.value) && String(p.month) < month && (!lastMonthly || String(p.month) > String(lastMonthly.month))) lastMonthly = p;
    });
    var movedOut = null;                                  // เลขตอนย้ายออก (เฟส 2e) ที่ใหม่กว่าเลขประจำเดือนล่าสุด = ฐานเทียบเลขตั้งต้นของผู้เช่าใหม่
    pts.forEach(function (p) {
      if (p.type !== 'ย้ายออก' || !billMeterHasValue_(p.value) || String(p.month) > month) return;
      if (lastMonthly && String(p.month) <= String(lastMonthly.month)) return;
      if (!movedOut || String(p.readAt || '') > String(movedOut.readAt || '')) movedOut = p;
    });
    if (movedOut) lastMonthly = movedOut;
    var startDiff = null;
    if (start && billMeterHasValue_(start.value) && lastMonthly && Number(start.value) !== Number(lastMonthly.value)) startDiff = Number(start.value) - Number(lastMonthly.value);
    var warnings = billMeterRoomWarnings_(info, { occupied: occupied, history: history, spikePct: settings.spikePct, spikeMin: settings.spikeMin, vacantMax: settings.vacantMax, startDiff: startDiff });

    var charge = null, chargeLabel = '';
    var method = br ? br[side + 'Method'] : '';
    if (occupied && br && method) {
      var cfg = billRoomCfg_(br, side);
      if (billRate !== null) cfg.billRate = billRate;
      if (!billMethodUsesUnits_(method)) {
        charge = billUtilityCharge_(method, cfg, 0, br.persons);
        chargeLabel = method === BILL_NO_METHOD ? 'ไม่เก็บ' : 'เหมา';
      } else if (info.units !== null && !info.negative) {
        charge = billUtilityCharge_(method, cfg, info.units, br.persons);
      }
    }
    var hasNumber = !!(cur && billMeterHasValue_(cur.value));
    var isPhotoOnly = !!(cur && !hasNumber && cur.photo);
    sum.total++;
    if (hasNumber) sum.done++; else sum.missing.push(room);
    if (isPhotoOnly) sum.photoOnly++;
    if (info.units !== null && !info.negative) sum.unitsTotal += info.units;
    if (charge) sum.chargeTotalSatang += charge.satang;
    return {
      room: room, floor: rr.floor, status: status, occupied: occupied,
      prev: info.prev, prevFrom: info.prevFrom, cur: info.cur, units: info.units, months: info.months, negative: info.negative,
      charge: charge ? { satang: charge.satang, incomplete: !!charge.incomplete, text: charge.text } : null, chargeLabel: chargeLabel,
      warnings: warnings,
      id: cur ? cur.id : '', photo: cur ? String(cur.photo || '') : '', readAt: cur ? cur.readAt : '', note: cur ? cur.note : '',
      updatedAt: cur ? cur.updatedAt : '', updatedBy: cur ? cur.updatedBy : '',
      history: cur ? billMeterParseHistory_(cur.history) : [],
      start: start ? { id: start.id, value: start.value, updatedAt: start.updatedAt } : null,
      change: oldP && newP ? { oldId: oldP.id, oldEnd: oldP.value, oldAt: oldP.updatedAt, newId: newP.id, newStart: newP.value, newAt: newP.updatedAt, readAt: oldP.readAt } : null,
      rolloverAt: cur && billMeterHasValue_(cur.rolloverAt) ? cur.rolloverAt : null
    };
  });
  sum.overBill = billUnits !== null && sum.unitsTotal > billUnits;
  return { month: month, billMonth: billMonthAdd_(month, 1), kind: kind, canEdit: billMeterCanEdit_(role), waterNeeded: waterNeeded, settings: settings, rooms: rooms, summary: sum };
}

/* ------------------------------------------------------------------ */
/*  บันทึก                                                              */
/* ------------------------------------------------------------------ */

/** ห้องหนึ่ง: ตรวจทุกรายการก่อน แล้วจึงเขียนทั้งหมด · ผิด → throw (ไม่เขียนอะไรเลย) */
function billMeterSaveRoom_(room, list, mine, roomRow, by) {
  if (!roomRow) throw new Error('ไม่พบห้องนี้ในทะเบียนห้อง');
  var work = mine.map(billMeterCopy_);
  var writes = {}, order = [], touched = {}, conflict = null, nowIso = new Date().toISOString();
  list.forEach(function (e) {
    e = e || {};
    var kind = String(e.kind || '').trim(), month = billMeterCheckMonth_(e.month), type = String(e.type || '').trim();
    if (BILL_METER_KINDS.indexOf(kind) < 0) throw new Error('ชนิดมิเตอร์: ต้องเป็น ไฟ หรือ น้ำ');
    if (BILL_METER_TYPES.indexOf(type) < 0) throw new Error('ชนิดจุดที่อ่าน ไม่ถูกต้อง: ' + type);
    if (type === 'ย้ายออก') throw new Error('เลขตอนย้ายออกระบบบันทึกให้จากใบย้ายออก (RO) — แก้ที่ใบย้ายออกของห้องนั้น');
    var value = billMeterCleanInt_(e.value, 'เลขบนมิเตอร์');
    var rollover = billMeterCleanInt_(e.rolloverAt, 'เลขที่วนกลับเป็น 0');
    if (rollover !== null && value === null) throw new Error('เลขที่วนกลับเป็น 0 ใช้ได้เมื่อมีเลขเดือนนี้เท่านั้น');
    var found = billMeterFind_(work, kind, month, type);
    var photoNew = e.photo === undefined || e.photo === null ? (found ? String(found.photo || '') : '') : billCleanFileRef_(e.photo, 'รูปมิเตอร์');
    if (found && String(e.base || '') !== String(found.updatedAt || '')) {
      if (billMeterSameNum_(found.value, value) && billMeterSameNum_(found.rolloverAt, rollover) && String(found.photo || '') === photoNew) return;   // ส่งซ้ำ
      if (!conflict) conflict = { value: found.value, updatedAt: found.updatedAt, updatedBy: found.updatedBy, rolloverAt: billMeterHasValue_(found.rolloverAt) ? found.rolloverAt : null, photo: !!found.photo };
      return;
    }
    var reason = billCleanText_(e.reason, 'เหตุผล', 300, false);
    var hist = found ? billMeterParseHistory_(found.history) : [];
    var changedFrom = null;
    if (found && billMeterHasValue_(found.value)) {
      if (value === null) throw new Error('ต้องใส่เลขมิเตอร์ (ถ้าไม่ใช้จุดนี้แล้ว ให้ลบจุดแทน)');
      if (value !== Number(found.value)) {
        if (!reason) throw new Error('ต้องใส่เหตุผลที่แก้เลข');
        hist.push({ at: nowStamp_(), by: by, from: Number(found.value), to: value, reason: reason });
        changedFrom = Number(found.value);
      } else if (!billMeterSameNum_(found.rolloverAt, rollover)) {
        // เปลี่ยนเฉพาะเลขที่วนกลับ = แก้หน่วยที่คิดได้ → ต้องมีเหตุผลและเข้าประวัติเหมือนแก้เลข
        if (!reason) throw new Error('ต้องใส่เหตุผลที่แก้เลขที่วนกลับเป็น 0');
        hist.push({ at: nowStamp_(), by: by, from: Number(found.value), to: value, reason: reason + ' (เลขที่วนกลับเป็น 0: ' + (billMeterHasValue_(found.rolloverAt) ? found.rolloverAt : 'ไม่วน') + ' → ' + (rollover === null ? 'ไม่วน' : rollover) + ')' });
        changedFrom = Number(found.value);
      }
    } else if (value === null) {
      if (type !== 'ประจำเดือน' || !photoNew) throw new Error('ต้องใส่เลขมิเตอร์ (ใส่ว่างได้เฉพาะเลขประจำเดือนที่ถ่ายรูปไว้แล้ว)');
    } else if (!found && type === 'ตั้งต้น') {
      var hasPrior = work.some(function (p) { return p.kind === kind && p.type === 'ประจำเดือน' && billMeterHasValue_(p.value) && String(p.month) < month; });
      if (hasPrior) {
        if (!reason) throw new Error('มีเลขประจำเดือนก่อนหน้าแล้ว ต้องใส่เหตุผลที่ตั้งเลขตั้งต้นใหม่');
        hist.push({ at: nowStamp_(), by: by, from: null, to: value, reason: reason });
      }
    }
    var obj = {
      id: found ? found.id : uid_('MTR'), room: room, kind: kind, month: month, type: type,
      value: value, rolloverAt: rollover,
      readAt: e.readAt ? cleanDate_(e.readAt, 'วันที่อ่านเลข', false) : (found && found.readAt ? found.readAt : todayIso_()),
      status: found && found.status ? found.status : roomRow.status,
      photo: photoNew,
      note: e.note === undefined ? (found ? found.note : '') : billCleanText_(e.note, 'หมายเหตุ', 500, false),
      history: hist.length ? JSON.stringify(hist) : '',
      updatedBy: by, updatedAt: nowIso
    };
    if (found) { obj._row = found._row; Object.keys(found).forEach(function (k) { if (!(k in obj)) obj[k] = found[k]; }); }
    var at = work.indexOf(found);
    if (found) work[at] = obj; else work.push(obj);
    if (!writes[obj.id]) order.push(obj.id);
    writes[obj.id] = { obj: obj, old: found, changedFrom: changedFrom, reason: reason };
    touched[kind + '|' + month] = true;
  });
  if (conflict) return { room: room, ok: false, error: 'ห้อง ' + room + ': มีคนบันทึกเลขนี้ไปก่อนแล้ว — โหลดหน้าใหม่แล้วดูอีกครั้ง', conflict: conflict };
  if (!order.length) return { room: room, ok: true };

  // คู่เปลี่ยนมิเตอร์ต้องมาครบ
  Object.keys(touched).forEach(function (k) {
    var kind = k.split('|')[0], month = k.split('|')[1];
    var a = !!billMeterFind_(work, kind, month, BILL_METER_PAIR[0]), b = !!billMeterFind_(work, kind, month, BILL_METER_PAIR[1]);
    if (a !== b) throw new Error('เปลี่ยนมิเตอร์ต้องใส่ทั้งเลขที่ถอดมิเตอร์เก่าและเลขเริ่มของมิเตอร์ใหม่');
  });
  // เลขที่วนกลับเป็น 0 ใช้ได้เฉพาะรอบที่มิเตอร์หมุนครบรอบจริง
  billMeterCheckRollovers_(work, writes);
  // คิดหน่วยของรอบที่แก้ และรอบที่บันทึกแล้วถัดไป ต้องไม่ติดลบ
  BILL_METER_KINDS.forEach(function (kind) {
    var months = Object.keys(touched).filter(function (k) { return k.split('|')[0] === kind; }).map(function (k) { return k.split('|')[1]; }).sort();
    if (!months.length) return;
    var pts = work.filter(function (p) { return p.kind === kind; });
    var check = {};
    pts.forEach(function (p) { if (p.type === 'ประจำเดือน' && billMeterHasValue_(p.value) && String(p.month) >= months[0]) check[String(p.month)] = true; });
    Object.keys(check).sort().forEach(function (m) {
      if (!billMeterUnits_(pts, m).negative) return;
      if (months.indexOf(m) >= 0) throw new Error(BILL_METER_NEG_TEXT);
      throw new Error('ทำให้รอบ ' + billMonthThai_(m) + ' ติดลบ');
    });
  });

  order.forEach(function (id) {
    var w = writes[id], o = w.obj, saved;
    var row = billMeterCopy_(o); delete row._row;
    saved = w.old ? updateRow_(SHEETS.BILL_METERS, w.old._row, row) : insertRow_(SHEETS.BILL_METERS, row);
    if (w.old && w.old.photo && String(w.old.photo) !== String(o.photo || '')) billMeterDropPhoto_(w.old.photo);
    logActivity_(w.changedFrom !== null ? 'แก้เลขมิเตอร์' : 'จดมิเตอร์', room, o.kind + ' ' + o.month + ' ' + (o.value === null ? '(รูป)' : o.value) + (w.reason ? ' (' + w.reason + ')' : ''));
  });
  return { room: room, ok: true };
}

/**
 * จุดที่ใส่ "เลขที่วนกลับเป็น 0" ต้องเป็นรอบวนจริง: เลขจุดนี้ < เลขจุดก่อน และเลขที่วนกลับ > เลขจุดก่อน
 * (ไม่งั้นระบบจะบวกเพิ่มเป็นหมื่นหน่วยเงียบ ๆ) · ตรวจจุดที่เพิ่งเขียน และจุดถัดไปที่ใช้จุดนี้เป็นเลขก่อน
 */
function billMeterCheckRollovers_(work, writes) {
  var bad = billMeterRolloverProblem_(work, writes);
  if (bad) {
    throw new Error('เลขที่วนกลับเป็น 0 ใช้ได้เมื่อมิเตอร์หมุนครบรอบจริงเท่านั้น (เลขเดือนนี้ต้องน้อยกว่าเลขก่อน' +
      (bad.before ? ' ' + bad.before.value : '') + ' และเลขที่วนกลับต้องมากกว่าเลขก่อน) — ถ้าเลขไม่ได้วน ให้เอาเลขที่วนกลับออก');
  }
}

/** จุดของมิเตอร์ชนิดเดียว เรียงตามเดือน/ลำดับจุด (เฉพาะจุดที่มีเลข) */
function billMeterSortedPts_(work, kind) {
  var list = [];
  work.forEach(function (p) {
    var ti = BILL_METER_TYPES.indexOf(p.type);
    if (p.kind !== kind || ti < 0 || !billMeterHasValue_(p.value)) return;
    list.push({ p: p, key: billMeterSortKey_(p) });
  });
  list.sort(function (a, b) { return a.key < b.key ? -1 : a.key > b.key ? 1 : 0; });
  return list;
}

/** คืนจุดแรกที่เลขวนกลับไม่สมเหตุสมผล { p, before } หรือ null ถ้าไม่มีปัญหา */
function billMeterRolloverProblem_(work, writes) {
  var found = null;
  BILL_METER_KINDS.forEach(function (kind) {
    var list = billMeterSortedPts_(work, kind);
    list.forEach(function (it, i) {
      if (found) return;
      var p = it.p, before = i > 0 ? list[i - 1].p : null;
      if (!billMeterHasValue_(p.rolloverAt)) return;
      if (!writes[p.id] && !(before && writes[before.id])) return;
      var legOk = before && !(p.type === 'มิเตอร์ใหม่') && !(before.type === 'ถอดมิเตอร์เก่า' && p.type === 'มิเตอร์ใหม่') &&
        Number(p.value) < Number(before.value) && Number(p.rolloverAt) > Number(before.value);
      if (!legOk) found = { p: p, before: before };
    });
  });
  return found;
}

/**
 * ถ้าลบจุดเหล่านี้ (victims) จุดถัดไปที่ใส่ "เลขที่วนกลับเป็น 0" จะยังเป็นรอบวนจริงอยู่ไหม
 * คืนข้อความภาษาไทยบอกห้อง/เดือนที่ต้องแก้ก่อน หรือ '' ถ้าลบได้
 */
function billMeterDeleteBlock_(found, rows, victims) {
  var gone = {};
  victims.forEach(function (v) { gone[v.id] = true; });
  var mine = rows.filter(function (r) { return String(r.room) === String(found.room); });
  var after = mine.filter(function (r) { return !gone[r.id]; });
  var writes = {};
  BILL_METER_KINDS.forEach(function (kind) {
    var oldList = billMeterSortedPts_(mine, kind), prevOf = {};
    oldList.forEach(function (it, i) { prevOf[it.p.id] = i > 0 ? oldList[i - 1].p.id : null; });
    var newList = billMeterSortedPts_(after, kind);
    newList.forEach(function (it, i) {
      var pid = i > 0 ? newList[i - 1].p.id : null;
      if (prevOf[it.p.id] !== pid) writes[it.p.id] = true;   // จุดที่เลขก่อนหน้าเปลี่ยนไป
    });
  });
  var bad = billMeterRolloverProblem_(after, writes);
  if (!bad) return '';
  return 'ลบเลขนี้ไม่ได้ เพราะห้อง ' + found.room + ' รอบ ' + billMonthThai_(String(bad.p.month)) +
    ' ใส่ "เลขที่วนกลับเป็น 0" ไว้ และจะไม่ตรงกับเลขก่อนหน้าหลังลบ (หน่วยจะผิด) — ไปแก้รอบ ' + billMonthThai_(String(bad.p.month)) +
    ' ของห้อง ' + found.room + ' ก่อน (เอาเลขที่วนกลับออก หรือแก้เลขให้ถูก) แล้วค่อยลบ';
}

function billMeterDropPhoto_(id) {
  try { billBlobDelete_(id); } catch (e) { console.log('billMeterDropPhoto_: ลบรูปไม่ได้ ' + id + ' — ' + e.message); }
}

function saveBillMeters_(p) {
  requireBillHost_();
  p = p || {};
  if (!Array.isArray(p.entries)) throw new Error('ไม่มีรายการเลขมิเตอร์ที่จะบันทึก');
  var by = String(p.by || '');
  var roomsMap = {};
  readRows_(SHEETS.ROOMS).forEach(function (r) { roomsMap[String(r.room)] = r; });
  var order = [], groups = {};
  p.entries.forEach(function (e) {
    var room = String((e && e.room) || '').trim();
    if (!groups[room]) { groups[room] = []; order.push(room); }
    groups[room].push(e);
  });
  var all = readRows_(SHEETS.BILL_METERS);
  var results = order.map(function (room) {
    try {
      var mine = all.filter(function (r) { return String(r.room) === room; });
      return billMeterSaveRoom_(room, groups[room], mine, roomsMap[room], by);
    } catch (err) {
      return { room: room, ok: false, error: 'ห้อง ' + room + ': ' + err.message };
    }
  });
  var first = p.entries[0] || null;
  var round = null;
  if (first) {
    try { round = billMeterRound_(first.kind || 'ไฟ', first.month, p.role); } catch (e2) { round = null; }
  }
  return { results: results, round: round };
}

/* ------------------------------------------------------------------ */
/*  ลบ / ผลกับรอบถัดไป                                                    */
/* ------------------------------------------------------------------ */

/** แถวที่จะหายไปพร้อมกัน: แถวนั้น + คู่ของมันถ้าเป็นจุดเปลี่ยนมิเตอร์ */
function billMeterVictims_(found, rows) {
  var out = [found];
  if (BILL_METER_PAIR.indexOf(found.type) >= 0) {
    rows.forEach(function (r) {
      if (r.id !== found.id && r.room === found.room && r.kind === found.kind && String(r.month) === String(found.month) && BILL_METER_PAIR.indexOf(r.type) >= 0) out.push(r);
    });
  }
  return out;
}

function deleteBillMeter_(p) {
  requireBillHost_();
  p = p || {};
  var reason = billCleanText_(p.reason, 'เหตุผล', 300, false);
  if (!reason) throw new Error('ต้องใส่เหตุผลที่ลบเลขมิเตอร์');
  var found = findRow_(SHEETS.BILL_METERS, p.id);
  if (!found) throw new Error('ไม่พบเลขมิเตอร์: ' + p.id);
  if (found.type === 'ย้ายออก') throw new Error('เลขตอนย้ายออกลบเองไม่ได้ — ยกเลิกใบย้ายออก (RO) ของห้องนั้นแทน');
  var allRows = readRows_(SHEETS.BILL_METERS);
  var victims = billMeterVictims_(found, allRows);
  var block = billMeterDeleteBlock_(found, allRows, victims);
  if (block) throw new Error(block);
  victims.slice().sort(function (a, b) { return b._row - a._row; }).forEach(function (v) { deleteRow_(SHEETS.BILL_METERS, v._row, v); });
  victims.forEach(function (v) {
    if (v.photo) billMeterDropPhoto_(v.photo);
    logActivity_('ลบเลขมิเตอร์', v.room, v.kind + ' ' + v.month + ' ' + v.type + ' ' + (billMeterHasValue_(v.value) ? v.value : '(รูป)') + ' (' + reason + ')' + (p.by ? ' โดย ' + p.by : ''));
  });
  return { round: billMeterRound_(found.kind, found.month, p.role) };
}

/** ถ้าลบจุดนี้ รอบถัดไปที่ได้รับผลจะเป็นอย่างไร (ข้อความให้หน้ายืนยันการลบ) */
function billMeterEffect_(id) {
  requireBillHost_();
  var rows = readRows_(SHEETS.BILL_METERS);
  var found = null;
  rows.forEach(function (r) { if (String(r.id) === String(id)) found = r; });
  if (!found) throw new Error('ไม่พบเลขมิเตอร์: ' + id);
  var gone = {};
  billMeterVictims_(found, rows).forEach(function (v) { gone[v.id] = true; });
  var pts = rows.filter(function (r) { return r.room === found.room && r.kind === found.kind && !gone[r.id]; });
  var next = null;
  pts.forEach(function (r) {
    if (r.type !== 'ประจำเดือน' || !billMeterHasValue_(r.value)) return;
    var m = String(r.month);
    if (found.type === 'ประจำเดือน' ? m <= String(found.month) : m < String(found.month)) return;
    if (next === null || m < next) next = m;
  });
  var block = billMeterDeleteBlock_(found, rows, billMeterVictims_(found, rows));
  if (block) return { text: block, blocked: true };
  if (next === null) return { text: 'ไม่มีรอบถัดไปที่ได้รับผล' };
  var info = billMeterUnits_(pts, next), label = 'รอบ ' + billMonthThai_(next);
  if (info.units === null) return { text: label + ' จะต้องใส่เลขตั้งต้นก่อน' };
  if (info.negative) return { text: label + ' จะติดลบ (เลขน้อยกว่าเลขก่อน)' };
  var src = info.prevFrom === 'ตั้งต้น' ? 'เลขตั้งต้น' : 'เลขรอบ ' + billMonthThai_(info.prevFrom);
  return { text: label + ' จะไปใช้' + src + (info.months > 1 ? ' (รวม ' + info.months + ' เดือน)' : '') };
}

/**
 * งานล้างรูปกำพร้า (B4): บอกว่ารหัสรูปไหนในรายการ "ยังมีที่อ้างถึง" — คืน { รหัส: true }
 * ที่อ้างถึงได้: BillMeters.photo (+ประวัติการแก้ history), BillUtilities.photo, BillAccounts.qrImage,
 * ค่าตั้ง bill_logo / bill_signature — สแกนทุกเซลล์ของทุกตารางบิล (ยกเว้น BillFiles) + ทั้งชีต Settings แบบหาข้อความ
 * (ฝั่งปลอดภัย: จับคู่แบบข้อความย่อย รหัสที่โผล่ตรงไหนก็ถือว่ายังใช้อยู่ — ตั้งใจให้พลาดไปทางเก็บไว้มากกว่าลบ) · ถ้าอ่านตารางไม่ได้ให้ throw — ผู้เรียกต้องไม่ลบอะไรเลย
 */
function billImageRefsAmong_(ids) {
  var parts = [];
  var add = function (rows) {
    rows.forEach(function (r) {
      Object.keys(r).forEach(function (k) {
        var v = r[k];
        if (v !== null && v !== undefined && v !== '') parts.push(String(v));
      });
    });
  };
  BILL_SHEETS.forEach(function (name) {
    if (name === SHEETS.BILL_FILES) return;
    add(readRows_(name));
  });
  add(readRows_(SHEETS.SETTINGS));
  var hay = parts.join('\n');
  var out = {};
  (ids || []).forEach(function (id) {
    id = String(id || '');
    if (id && hay.indexOf(id) >= 0) out[id] = true;
  });
  return out;
}
