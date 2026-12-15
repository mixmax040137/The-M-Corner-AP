/**
 * Booking.gs — การจองห้อง + ใบเสร็จค่าจอง RB (เฟส 2d)
 * ตาราง Bookings อยู่บน Cloudflare อย่างเดียว (ไม่ซิงก์ · อยู่ใน BILL_SHEETS จึงเข้าไฟล์สำรอง) · เก็บแค่รหัสผู้เช่า (ข้อมูลส่วนตัวอยู่ที่ Tenants)
 * ค่าจองเป็นสตางค์จำนวนเต็ม · วันที่เป็นข้อความ YYYY-MM-DD · หนึ่งห้องมีการจองสถานะ "จอง" ได้ครั้งละหนึ่งรายการ
 * ใบ RB เก็บในตาราง MoveInReceipts (ชนิด RB, ช่อง bookingId) · ค่าจองไม่ใช่รายรับ → ไม่ลง Finance · ออกเลขตอนยืนยัน (movein.confirm) เหมือน RI/RD
 * ค่าจองมากกว่า 0 → ระบบสร้าง/แก้ร่างใบ RB ให้เองตอนบันทึกการจอง · ค่าจอง 0 → ยกเลิกร่าง
 */

var BOOKING_HISTORY_MAX = 30;
var BOOKING_CHANNEL_MAX = 60;
var BOOKING_CHANNELS_MAX = 30;
var BOOKING_NOTE_MAX = 500;
var BOOKING_RB_LABEL_DEFAULT = 'ค่าจองห้องพัก';

function bookingPush_(row, entry) {
  var hist = billInvParse_(row ? row.history : '', []);
  if (!Array.isArray(hist)) hist = [];
  hist.push(entry);
  return JSON.stringify(hist.length > BOOKING_HISTORY_MAX ? hist.slice(hist.length - BOOKING_HISTORY_MAX) : hist);
}

/** ช่องทางการจอง: รับอาร์เรย์ · ข้อความ JSON อาร์เรย์ · หรือหนึ่งบรรทัดต่อหนึ่งช่องทาง → อาร์เรย์ที่ไม่ซ้ำ · ต้องมีอย่างน้อย 1 */
function bookingCleanChannels_(v) {
  var list;
  if (Array.isArray(v)) list = v;
  else {
    var s = String(v === null || v === undefined ? '' : v).replace(/^\s+|\s+$/g, '');
    if (s.charAt(0) === '[') {
      try { list = JSON.parse(s); } catch (e) { throw new Error('ช่องทางการจอง: รูปแบบไม่ถูกต้อง'); }
      if (!Array.isArray(list)) throw new Error('ช่องทางการจอง: รูปแบบไม่ถูกต้อง');
    } else list = s.split(/\r?\n/);
  }
  var out = [], seen = {};
  list.forEach(function (x) {
    if (typeof x !== 'string') throw new Error('ช่องทางการจอง: ต้องเป็นข้อความ');
    var t = x.replace(/\s+/g, ' ').replace(/^ | $/g, '');
    if (!t || seen[t]) return;
    if (t.length > BOOKING_CHANNEL_MAX) throw new Error('ช่องทางการจอง: ชื่อยาวเกินไป (ไม่เกิน ' + BOOKING_CHANNEL_MAX + ' ตัวอักษร)');
    seen[t] = true; out.push(t);
  });
  if (!out.length) throw new Error('ช่องทางการจอง: ต้องมีอย่างน้อย 1 ช่องทาง');
  if (out.length > BOOKING_CHANNELS_MAX) throw new Error('ช่องทางการจอง: มีได้ไม่เกิน ' + BOOKING_CHANNELS_MAX + ' ช่องทาง');
  return out;
}

/** ช่องทางการจองที่ตั้งไว้ (เสีย/ว่าง → ค่าเริ่มต้นจาก DEFAULT_SETTINGS) */
function bookingChannels_() {
  var list = [];
  try { list = bookingCleanChannels_(billBuildingValues_().bill_booking_channels); } catch (e) { list = []; }
  if (!list.length) {
    var d = DEFAULT_SETTINGS.filter(function (x) { return x.key === 'bill_booking_channels'; })[0];
    list = d ? bookingCleanChannels_(d.value) : [];
  }
  return list;
}

/** ค่าจองเริ่มต้น (สตางค์) จากค่าตั้ง bill_booking_fee_default (บาท) · ว่าง/เสีย = 0 */
function bookingFeeDefaultSatang_() {
  var n = toNumber_(billBuildingValues_().bill_booking_fee_default);
  if (n === null || !isFinite(n) || n <= 0) return 0;
  return Math.round(n * 100);
}

/** ค่าจอง (สตางค์ ≥ 0, 0 ได้) */
function bookingCleanFee_(v) {
  var n;
  if (typeof v === 'number') n = v;
  else if (typeof v === 'string' && /^\d+$/.test(v.trim())) n = Number(v.trim());
  else throw new Error('ค่าจอง: ต้องเป็นจำนวนสตางค์ที่เป็นเลขเต็ม (0 ขึ้นไป)');
  if (!isFinite(n) || Math.floor(n) !== n || n < 0) throw new Error('ค่าจอง: ต้องเป็นจำนวนสตางค์ที่เป็นเลขเต็ม (0 ขึ้นไป)');
  if (n > BILL_INV_EXTRA_MAX_BAHT * 100) throw new Error('ค่าจอง: สูงเกินไป (ไม่เกิน ' + BILL_INV_EXTRA_MAX_BAHT + ' บาท)');
  return n;
}

function bookingCheckFresh_(row, expect) {
  if (expect === undefined || expect === null || String(expect) === '') throw new Error('ต้องส่ง expectUpdatedAt (เวลาแก้ไขล่าสุดของการจองที่เห็นบนจอ) — โหลดใหม่แล้วลองอีกครั้ง');
  if (String(expect) !== String(row.updatedAt || '')) throw new Error('การจองนี้ถูกแก้ไขไปแล้วโดยผู้อื่น กรุณาโหลดใหม่ก่อนทำรายการ');
}

/** ใบ RB ทั้งหมดของการจอง (ใหม่ → เก่า) */
function bookingRbRows_(bookingId) {
  if (hostSheets_().indexOf(SHEETS.MOVEIN_RECEIPTS) < 0) return [];
  var rows = readRows_(SHEETS.MOVEIN_RECEIPTS).filter(function (r) { return r.kind === 'RB' && String(r.bookingId) === String(bookingId); });
  rows.sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
  return rows;
}

/** ใบ RB ที่ใช้งานอยู่ (ร่าง/ออกแล้ว ไม่ยกเลิก) ของการจอง · ไม่มี = null */
function bookingActiveRb_(bookingId) {
  return bookingRbRows_(bookingId).filter(function (r) { return r.status !== 'ยกเลิก'; })[0] || null;
}

/** การเข้าพักที่ยังอยู่ของห้อง (ใช้เตือนตอนจองห้องที่มีคนอยู่) · ไม่มี = null */
function bookingActiveTenancy_(room) {
  if (hostSheets_().indexOf(SHEETS.TENANCIES) < 0) return null;
  return readRows_(SHEETS.TENANCIES).filter(function (t) { return String(t.room) === String(room) && t.status === TENANCY_ACTIVE; })[0] || null;
}

/** มุมมองการจอง: ผู้ดูแลเห็นชื่อ/เบอร์เต็ม · คนอื่นเห็นชื่อ (ย่อ) เบอร์ 4 ตัวท้าย · ข้อมูลเงิน/บันทึกภายในซ่อนจากผู้ดูอย่างเดียว */
function bookingView_(r, role, ctx) {
  var admin = role === ROLE.ADMIN, canEdit = roleRank_(role) >= roleRank_(ROLE.EDITOR);
  var o = {};
  Object.keys(r).forEach(function (k) { if (k !== '_row') o[k] = r[k]; });
  o.history = billInvParse_(r.history, []);
  var t = ctx && ctx.tenants ? ctx.tenants[String(r.tenantId)] : null;
  o.tenantName = t ? (admin ? String(t.name || '') : horgaMaskName_(t.name)) : '';
  o.tenantNickname = t ? String(t.nickname || '') : '';
  o.tenantPhone = t ? (admin ? String(t.phone || '') : horgaMaskDigits_(t.phone)) : '';
  o.leftoverSatang = r.status === 'เข้าพักแล้ว' && !r.settledAt ? bookingLeftover_(r) : 0;
  var rb = ctx && ctx.rbByBooking ? ctx.rbByBooking[String(r.id)] : null;
  o.rb = rb ? { id: rb.id, status: rb.status, docNo: String(rb.docNo || ''), amountSatang: Math.round(billNum_(rb.amountSatang)), payDate: String(rb.payDate || ''), updatedAt: rb.updatedAt } : null;
  if (!canEdit) { o.note = ''; o.history = []; }
  if (!admin) { o.cancelledBy = ''; o.createdBy = ''; o.forfeitFinanceId = ''; o.history = o.history.map(function (h) { var c = Object.assign({}, h); c.by = ''; return c; }); }
  return o;
}

function bookingCtx_() {
  var tenants = {}, rbByBooking = {};
  if (hostSheets_().indexOf(SHEETS.TENANTS) >= 0) readRows_(SHEETS.TENANTS).forEach(function (t) { tenants[String(t.id)] = t; });
  if (hostSheets_().indexOf(SHEETS.MOVEIN_RECEIPTS) >= 0) {
    readRows_(SHEETS.MOVEIN_RECEIPTS).forEach(function (r) {
      if (r.kind !== 'RB' || !r.bookingId) return;
      var cur = rbByBooking[String(r.bookingId)];
      var rk = r.status === 'ยกเลิก' ? 0 : 1, ck = cur ? (cur.status === 'ยกเลิก' ? 0 : 1) : -1;
      if (rk > ck || (rk === ck && String(r.createdAt) > String(cur.createdAt))) rbByBooking[String(r.bookingId)] = r;
    });
  }
  return { tenants: tenants, rbByBooking: rbByBooking };
}

/** p = { room?, status?, from?, to? ('YYYY-MM' ช่วงเดือนของวันที่เข้าพัก), role } */
function bookingList_(p) {
  requireBillHost_();
  p = p || {};
  var room = String(p.room || '').trim(), status = String(p.status || '').trim();
  var from = String(p.from || '').trim(), to = String(p.to || '').trim();
  if (status && BOOKING_STATUSES.indexOf(status) < 0) throw new Error('สถานะ: ไม่ถูกต้อง');
  if (from && !BILL_MONTH_RE.test(from)) throw new Error('เดือนเริ่ม: ต้องเป็นรูปแบบ YYYY-MM');
  if (to && !BILL_MONTH_RE.test(to)) throw new Error('เดือนสิ้นสุด: ต้องเป็นรูปแบบ YYYY-MM');
  var rows = readRows_(SHEETS.BOOKINGS).filter(function (r) {
    var m = String(r.expectedMoveIn || '').slice(0, 7);
    return (!room || String(r.room) === room) && (!status || r.status === status) && (!from || m >= from) && (!to || m <= to);
  });
  rows.sort(function (a, b) { return String(a.expectedMoveIn).localeCompare(String(b.expectedMoveIn)) || String(a.room).localeCompare(String(b.room), 'th', { numeric: true }); });
  var ctx = bookingCtx_();
  return {
    bookings: rows.map(function (r) { return bookingView_(r, p.role, ctx); }),
    config: { feeDefaultSatang: bookingFeeDefaultSatang_(), channels: bookingChannels_() },
    canEdit: roleRank_(p.role) >= roleRank_(ROLE.EDITOR)
  };
}

/** p = { id, role } → { booking, receipts:[ใบ RB ทั้งหมดของการจองนี้ (ผู้แก้ไขขึ้นไป)], warnings } */
function bookingGet_(p) {
  requireBillHost_();
  p = p || {};
  var row = findRow_(SHEETS.BOOKINGS, p.id);
  if (!row) throw new Error('ไม่พบการจองนี้');
  var canEdit = roleRank_(p.role) >= roleRank_(ROLE.EDITOR);
  var warnings = [];
  if (row.status === 'จอง' && bookingActiveTenancy_(row.room)) warnings.push('ห้อง ' + row.room + ' ยังมีผู้เช่าอยู่');
  return {
    booking: bookingView_(row, p.role, bookingCtx_()),
    receipts: canEdit ? bookingRbRows_(row.id).map(function (r) { return moveInView_(r, true, p.role === ROLE.ADMIN); }) : [],
    warnings: warnings
  };
}

/**
 * p = { record: { id?, room, tenantId, bookedAt?, channel, expectedMoveIn, feeSatang?, note?, rbLabel? }, expectUpdatedAt?, by, role }
 * ไม่มี id = จองใหม่ (feeSatang ไม่ส่ง = ค่าจองเริ่มต้นจากตั้งค่า) · มี id = แก้ (ได้เฉพาะสถานะ "จอง")
 * ค่าจอง > 0 → สร้าง/แก้ร่างใบ RB · ค่าจอง = 0 → ยกเลิกร่าง · มี RB ที่ออกแล้ว → ห้ามเปลี่ยนค่าจอง/ห้อง/ผู้จอง (ยกเลิกใบ RB ก่อน)
 */
function bookingSave_(p) {
  requireBillHost_();
  p = p || {};
  if (roleRank_(p.role) < roleRank_(ROLE.EDITOR)) throw new Error('บันทึกการจองได้เฉพาะผู้แก้ไขขึ้นไป');
  var rec = p.record || {};
  var by = String(p.by || ''), nowIso = new Date().toISOString();
  var row = null;
  if (rec.id) {
    row = findRow_(SHEETS.BOOKINGS, rec.id);
    if (!row) throw new Error('ไม่พบการจองนี้');
    if (row.status !== 'จอง') throw new Error('แก้ได้เฉพาะการจองสถานะ "จอง" (การจองนี้' + row.status + 'แล้ว)');
    bookingCheckFresh_(row, p.expectUpdatedAt);
  }
  var room = String(rec.room === undefined || rec.room === null ? (row ? row.room : '') : rec.room).trim();
  if (!room) throw new Error('กรุณาระบุห้อง');
  if (!findRow_(SHEETS.ROOMS, room, 'room')) throw new Error('ไม่พบห้อง ' + room);
  var tenantId = String(rec.tenantId === undefined || rec.tenantId === null ? (row ? row.tenantId : '') : rec.tenantId).trim();
  var tenant = tenantId ? findRow_(SHEETS.TENANTS, tenantId) : null;
  if (!tenant) throw new Error('ไม่พบผู้จอง — เลือกผู้เช่าจากทะเบียนหรือเพิ่มผู้เช่าใหม่ก่อน');
  var bookedAt = cleanDate_(rec.bookedAt === undefined || rec.bookedAt === null || rec.bookedAt === '' ? (row ? row.bookedAt : todayIso_()) : rec.bookedAt, 'วันที่จอง', true);
  var expectedMoveIn = cleanDate_(rec.expectedMoveIn === undefined || rec.expectedMoveIn === null ? (row ? row.expectedMoveIn : '') : rec.expectedMoveIn, 'วันที่เข้าพัก', true);
  var channel = billCleanText_(rec.channel === undefined || rec.channel === null ? (row ? row.channel : '') : rec.channel, 'ช่องทางการจอง', BOOKING_CHANNEL_MAX, true);
  var note = billCleanText_(rec.note === undefined || rec.note === null ? (row ? row.note : '') : rec.note, 'หมายเหตุ', BOOKING_NOTE_MAX, false);
  var fee;
  if (rec.feeSatang === undefined || rec.feeSatang === null || rec.feeSatang === '') fee = row ? Math.round(billNum_(row.feeSatang)) : bookingFeeDefaultSatang_();
  else fee = bookingCleanFee_(rec.feeSatang);
  // หนึ่งห้องมีการจอง "จอง" ได้หนึ่งรายการ (ตรวจฝั่งเซิร์ฟเวอร์ทั้งตอนสร้างและแก้)
  readRows_(SHEETS.BOOKINGS).forEach(function (b) {
    if (b.status === 'จอง' && String(b.room) === room && (!row || b.id !== row.id)) {
      throw new Error('ห้อง ' + room + ' มีการจองที่ยังไม่เข้าพักอยู่แล้ว (เข้าพัก ' + (b.expectedMoveIn || '-') + ') — ยกเลิกหรือแก้การจองเดิมก่อน');
    }
  });
  transferCheckRoomFree_(room, '');                          // ห้องที่กันไว้ย้ายห้อง (เฟส 2f) จองไม่ได้
  var rbs = row ? bookingRbRows_(row.id) : [];
  var active = rbs.filter(function (r) { return r.status !== 'ยกเลิก'; })[0] || null;
  if (active && active.status === 'ออกแล้ว') {
    if (fee !== Math.round(billNum_(active.amountSatang))) throw new Error('ออกใบเสร็จค่าจอง ' + active.docNo + ' แล้ว — เปลี่ยนค่าจองไม่ได้ (ยกเลิกใบ RB ก่อน)');
    if (room !== String(row.room) || tenantId !== String(row.tenantId)) throw new Error('ออกใบเสร็จค่าจอง ' + active.docNo + ' แล้ว — เปลี่ยนห้องหรือผู้จองไม่ได้ (ยกเลิกใบ RB ก่อน)');
  }
  var rbLabel = billCleanText_(rec.rbLabel === undefined || rec.rbLabel === null ? '' : rec.rbLabel, 'ชื่อรายการค่าจอง', MOVEIN_LABEL_MAX, false);
  var warnings = [];
  if (bookingActiveTenancy_(room)) warnings.push('ห้อง ' + room + ' ยังมีผู้เช่าอยู่ — บันทึกการจองให้แล้ว แต่เข้าพักได้เมื่อห้องว่าง');
  var id = row ? row.id : uid_('BK');
  var obj = {
    id: id, room: room, tenantId: tenantId, bookedAt: bookedAt, channel: channel, expectedMoveIn: expectedMoveIn, feeSatang: fee, note: note,
    status: 'จอง', rbId: row ? row.rbId : '', tenancyId: row ? row.tenancyId : '',
    cancelledAt: '', cancelledBy: '', cancelReason: '', refundSatang: 0, refundDate: '', refundChannel: '', forfeitSatang: 0, forfeitFinanceId: '', cancelledDate: '', settledAt: '', settledDate: '', settledBy: '', settleSatang: 0,
    createdAt: row ? row.createdAt : nowIso, createdBy: row ? row.createdBy : by, updatedAt: nowIso
  };
  // ใบ RB: เขียนก่อน (ตรวจครบแล้ว) แล้วค่อยเขียนการจอง — การจองใหม่เขียนพลาด = ยกเลิกร่างที่เพิ่งสร้าง
  var rbSync = bookingSyncRb_(row, obj, tenant, active, rbs, rbLabel, by, nowIso);
  if (rbSync.rb) obj.rbId = rbSync.rb.id;
  var saved;
  try {
    if (row) {
      obj.history = bookingPush_(row, { at: nowIso, by: by, action: 'แก้การจอง', feeSatang: fee });
      saved = updateRow_(SHEETS.BOOKINGS, row._row, obj);
      logActivity_('แก้การจองห้อง', room, id);
    } else {
      obj.history = bookingPush_(null, { at: nowIso, by: by, action: 'จองห้อง', feeSatang: fee });
      saved = insertRow_(SHEETS.BOOKINGS, obj);
      logActivity_('จองห้อง', room, id);
    }
  } catch (e) {
    if (rbSync.created) { try { moveInCancelDraftRow_(rbSync.rb, by, 'บันทึกการจองไม่สำเร็จ — ยกเลิกร่างอัตโนมัติ'); } catch (e2) { console.error('booking rb rollback -> ' + e2); } }
    else if (rbSync.prev) {                      // ร่างเดิมที่ถูกแก้/ยกเลิกตามค่าจอง → คืนสภาพเดิมทั้งแถว
      try { var back = Object.assign({}, rbSync.prev); delete back._row; updateRow_(SHEETS.MOVEIN_RECEIPTS, rbSync.prev._row, back); } catch (e3) { console.error('booking rb restore -> ' + e3); }
    }
    throw e;
  }
  return { booking: bookingView_(saved, p.role, bookingCtx_()), warnings: warnings };
}

/**
 * ทำให้ใบ RB ตรงกับค่าจอง → { rb, created }
 * ไม่มีใบใช้งาน: ค่าจอง > 0 → สร้างร่าง (ถ้าเคยมีใบ RB ที่ยกเลิกแล้วมีเลข → ใส่ replacesDocNo) · ร่างเดิม: ค่าจอง = 0 → ยกเลิกร่าง, > 0 → แก้ยอด/ห้อง/ผู้จ่าย
 */
function bookingSyncRb_(oldBooking, b, tenant, active, rbs, label, by, nowIso) {
  var lineLabel = label || BOOKING_RB_LABEL_DEFAULT;
  if (active && active.status === 'ออกแล้ว') return { rb: active, created: false };
  if (active && active.status === 'รอชำระ') {
    if (b.feeSatang <= 0) {
      moveInCancelDraftRow_(active, by, 'ค่าจองเป็น 0 — ยกเลิกร่างใบ RB อัตโนมัติ');
      return { rb: null, created: false, prev: active };
    }
    var oldLines = billInvParse_(active.lines, []);
    var keep = Array.isArray(oldLines) && oldLines[0] && oldLines[0].label ? oldLines[0].label : BOOKING_RB_LABEL_DEFAULT;
    var lines = [{ key: 'booking', label: label || keep, satang: b.feeSatang }];
    var upd = updateRow_(SHEETS.MOVEIN_RECEIPTS, active._row, Object.assign({}, active, {
      room: b.room, payer: String(tenant.name || ''), payDate: b.bookedAt && b.bookedAt <= todayIso_() ? b.bookedAt : '', lines: JSON.stringify(lines), amountSatang: b.feeSatang, updatedAt: nowIso,
      history: moveInPush_(active, { at: nowIso, by: by, action: 'แก้ร่างตามการจอง', amount: b.feeSatang })
    }));
    return { rb: upd, created: false, prev: active };
  }
  if (b.feeSatang <= 0) return { rb: null, created: false };
  var replaces = '';
  rbs.forEach(function (r) { if (!replaces && r.status === 'ยกเลิก' && r.docNo) replaces = String(r.docNo); });
  var payDate = b.bookedAt && b.bookedAt <= todayIso_() ? b.bookedAt : '';
  var created = insertRow_(SHEETS.MOVEIN_RECEIPTS, {
    id: uid_('MI'), kind: 'RB', bookingId: b.id, status: 'รอชำระ', docNo: '', tenancyId: '', room: b.room, payer: String(tenant.name || ''),
    payDate: payDate, lines: JSON.stringify([{ key: 'booking', label: lineLabel, satang: b.feeSatang }]), amountSatang: b.feeSatang, forMonth: '',
    channel: '', accountId: '', slips: [], financeId: '', replacesDocNo: replaces, note: '', confirmedBy: '', confirmedAt: '',
    cancelReason: '', cancelledBy: '', cancelledAt: '',
    history: moveInPush_(null, { at: nowIso, by: by, action: 'สร้างร่างตามการจอง', amount: b.feeSatang }),
    createdAt: nowIso, createdBy: by, updatedAt: nowIso
  });
  return { rb: created, created: true };
}

/** ยกเลิกร่างใบ (ยังไม่มีเลข) ของแถวที่ส่งมา — ใช้ภายใน */
function moveInCancelDraftRow_(row, by, reason) {
  var nowIso = new Date().toISOString();
  return updateRow_(SHEETS.MOVEIN_RECEIPTS, row._row, Object.assign({}, row, {
    status: 'ยกเลิก', cancelReason: reason, cancelledBy: String(by || ''), cancelledAt: nowIso, updatedAt: nowIso,
    history: moveInPush_(row, { at: nowIso, by: String(by || ''), action: 'ยกเลิกร่าง', reason: reason })
  }));
}

/**
 * ตรวจก่อนยืนยัน/ยกเลิกใบ RB — ใบ RB ผูกกับการจองสถานะ "จอง" ที่ยังไม่เข้าพักเท่านั้น
 * mode 'confirm' | 'cancel' → คืนแถวการจอง
 */
function bookingCheckRb_(rb, mode) {
  var b = rb.bookingId ? findRow_(SHEETS.BOOKINGS, rb.bookingId) : null;
  if (!b) throw new Error('ไม่พบการจองของใบ RB นี้');
  if (b.status === 'เข้าพักแล้ว' || String(b.tenancyId || '')) throw new Error('การจองนี้เข้าพักแล้ว — ' + (mode === 'confirm' ? 'ยืนยันรับเงิน' : 'ยกเลิกใบ RB') + 'ไม่ได้ (ค่าจองถูกนำไปหักในใบรับเงินประกัน/ใบแรกเข้าแล้ว)');
  if (mode === 'cancel' && b.status === 'ยกเลิก' && rb.status === 'รอชำระ') return b;      // ร่างค้างของการจองที่ยกเลิกแล้ว: เก็บกวาดได้
  if (b.status !== 'จอง') throw new Error('การจองนี้' + b.status + 'แล้ว — ' + (mode === 'confirm' ? 'ยืนยันรับเงิน' : 'ยกเลิกใบ RB') + 'ไม่ได้');
  return b;
}

/**
 * ยกเลิกการจอง (ผู้ดูแลเท่านั้น) — p = { id, reason, refundSatang?, refundDate?, refundChannel?, expectUpdatedAt, by, role }
 * มีใบ RB ที่ออกแล้ว: ต้องระบุ refundSatang (0..ยอดค่าจอง) · ยึด = ค่าจอง − คืน → ถ้า > 0 ลงรายรับอื่น ๆ ในชีต Finance (วันที่ = วันนี้)
 * ส่วนที่คืนบันทึกที่การจองเท่านั้น (ค่าจองไม่เคยเป็นรายรับ จึงไม่มีแถว Finance ให้ลบ) · ไม่มีใบ RB ที่ออกแล้ว: คืน/ยึด = 0 · ร่าง RB ถูกยกเลิก
 * เขียน Finance ก่อน แล้วเขียนการจอง — เขียนการจองพลาดจะลบแถว Finance คืน · ยกเลิกแล้วเปิดใหม่ไม่ได้
 */
function bookingCancel_(p) {
  requireBillHost_();
  p = p || {};
  if (p.role !== ROLE.ADMIN) throw new Error('เฉพาะผู้ดูแลเท่านั้นที่ยกเลิกการจองได้');
  var row = findRow_(SHEETS.BOOKINGS, p.id);
  if (!row) throw new Error('ไม่พบการจองนี้');
  if (row.status === 'ยกเลิก') throw new Error('การจองนี้ยกเลิกไปแล้ว');
  if (row.status !== 'จอง') throw new Error('ยกเลิกได้เฉพาะการจองสถานะ "จอง" (การจองนี้' + row.status + 'แล้ว)');
  bookingCheckFresh_(row, p.expectUpdatedAt);
  var reason = billCleanText_(p.reason, 'เหตุผลที่ยกเลิก', 200, true);
  if (reason.length < 3) throw new Error('เหตุผลที่ยกเลิก: ต้องยาวอย่างน้อย 3 ตัวอักษร');
  var active = bookingActiveRb_(row.id);
  var issued = active && active.status === 'ออกแล้ว' ? active : null;
  var paid = issued ? Math.round(billNum_(issued.amountSatang)) : 0;
  var plan = bookingMoneyPlan_(p, paid), refund = plan.refund, refundDate = plan.refundDate, refundChannel = plan.refundChannel, forfeit = plan.forfeit;
  var nowDt = new Date(), nowIso = nowDt.toISOString(), by = String(p.by || ''), today = toIsoDate_(nowDt);   // วันที่ยึดค่าจอง (Finance) กับเวลายกเลิกมาจากเวลาเดียวกัน
  var fin = bookingForfeitFinance_(forfeit, issued, row.room, today, '');
  var draftBack = null;                          // ร่าง RB ยกเลิกก่อนเขียนการจอง (พลาดตรงนี้ = ไม่มีอะไรเปลี่ยน) · เขียนการจองพลาด → คืนร่าง + ลบ Finance
  if (active && active.status === 'รอชำระ') {
    try { moveInCancelDraftRow_(active, by, 'ยกเลิกการจอง — ยกเลิกร่างใบ RB อัตโนมัติ'); draftBack = active; }
    catch (e0) { if (fin) { try { deleteFinance_(fin.id); } catch (e00) { console.error('booking cancel finance rollback -> ' + e00); } } throw e0; }
  }
  var saved;
  try {
    saved = updateRow_(SHEETS.BOOKINGS, row._row, Object.assign({}, row, {
      status: 'ยกเลิก', cancelledAt: nowIso, cancelledDate: today, cancelledBy: by, cancelReason: reason,
      refundSatang: refund, refundDate: refundDate, refundChannel: refundChannel, forfeitSatang: forfeit, forfeitFinanceId: fin ? fin.id : '',
      updatedAt: nowIso, history: bookingPush_(row, { at: nowIso, by: by, action: 'ยกเลิกการจอง', reason: reason, refundSatang: refund, forfeitSatang: forfeit })
    }));
  } catch (e) {
    if (fin) { try { deleteFinance_(fin.id); } catch (e2) { console.error('booking cancel finance rollback -> ' + e2); } }
    if (draftBack) { try { var back = Object.assign({}, draftBack); delete back._row; updateRow_(SHEETS.MOVEIN_RECEIPTS, draftBack._row, back); } catch (e3) { console.error('booking cancel draft restore -> ' + e3); } }
    throw e;
  }
  try { logActivity_('ยกเลิกการจองห้อง', row.room, row.id + ' · ยึด ' + forfeit + ' คืน ' + refund); } catch (e4) { console.error('booking log -> ' + e4); }
  return { booking: bookingView_(saved, p.role, bookingCtx_()) };
}

/** ตรวจ/คำนวณการคืน-ยึดค่าจอง (ใช้ร่วมกันตอนยกเลิกการจองและตัดค่าจองคงเหลือ) · base = ยอดค่าจองที่ต้องจัดการ (สตางค์) */
function bookingMoneyPlan_(p, base) {
  var refund = 0, refundDate = '', refundChannel = '';
  if (base > 0) {
    if (p.refundSatang === undefined || p.refundSatang === null || p.refundSatang === '') throw new Error('ต้องระบุจำนวนที่คืนค่าจอง (ใส่ 0 ถ้าไม่คืน)');
    refund = bookingCleanFee_(p.refundSatang);
    if (refund > base) throw new Error('คืนค่าจองเกินยอดที่รับไว้ (' + base / 100 + ' บาท) ไม่ได้');
  } else if (p.refundSatang && Number(p.refundSatang) !== 0) throw new Error('การจองนี้ไม่มีใบเสร็จค่าจองที่ออกแล้ว — ไม่มีค่าจองให้คืน');
  if (refund > 0) {
    refundDate = cleanDate_(p.refundDate, 'วันที่คืนค่าจอง', true);
    if (refundDate > todayIso_()) throw new Error('วันที่คืนค่าจอง: เป็นวันในอนาคตไม่ได้');
    refundChannel = String(p.refundChannel === undefined || p.refundChannel === null ? '' : p.refundChannel).trim();
    if (BILL_PAY_CHANNELS.indexOf(refundChannel) < 0) throw new Error('ช่องทางคืนเงิน: ต้องเป็น เงินสด หรือ โอน');
  }
  return { refund: refund, refundDate: refundDate, refundChannel: refundChannel, forfeit: base - refund };
}

/** แถวรายรับ "รายรับอื่น ๆ" ของค่าจองที่ยึด (วันที่ = วันที่ไทยที่ส่งมา) · ไม่ยึด = null */
function bookingForfeitFinance_(forfeit, rb, room, today, suffix) {
  if (!(forfeit > 0)) return null;
  return saveFinance_({
    date: today, flow: 'รายรับ', kind: 'รายรับอื่น ๆ', amount: forfeit / 100,
    channel: rb.channel === 'โอน' ? 'โอน QR' : 'เงินสด', note: 'ยึดค่าจอง ' + rb.docNo + ' ห้อง ' + room + (suffix || '')
  });
}

/** ค่าจองที่ยังไม่ได้หักในใบ RI/RD ของการเข้าพักที่มาจากการจอง (สตางค์) · ไม่มีใบ RB ที่ออกแล้ว/ไม่มีการเข้าพัก = 0 */
function bookingLeftover_(b) {
  if (!b.tenancyId) return 0;
  var rb = bookingIssuedRb_(b.id);
  if (!rb) return 0;
  var ded = 0;
  readRows_(SHEETS.MOVEIN_RECEIPTS).forEach(function (r) {
    if (String(r.tenancyId) !== String(b.tenancyId) || r.status === 'ยกเลิก' || (r.kind !== 'RI' && r.kind !== 'RD')) return;
    ded += moveInBookingDeductSatang_(r.lines);
  });
  return Math.max(0, Math.round(billNum_(rb.amountSatang)) - ded - (b.settledAt ? Math.round(billNum_(b.settleSatang)) : 0));
}

/**
 * ตัดค่าจองคงเหลือหลังเข้าพัก (ผู้ดูแลเท่านั้น · ทำได้ครั้งเดียว) — p = { id, refundSatang, refundDate?, refundChannel?, expectUpdatedAt, by, role }
 * ใช้กับการจองสถานะ "เข้าพักแล้ว" ที่ค่าจองเหลือ > 0 (ยอดใบ RI/RD หักค่าจองไม่ได้หมดเพราะยอดใบติดลบไม่ได้) · คืน/ยึดแบบเดียวกับการยกเลิกการจอง
 */
function bookingSettle_(p) {
  requireBillHost_();
  p = p || {};
  if (p.role !== ROLE.ADMIN) throw new Error('เฉพาะผู้ดูแลเท่านั้นที่ตัดค่าจองคงเหลือได้');
  var row = findRow_(SHEETS.BOOKINGS, p.id);
  if (!row) throw new Error('ไม่พบการจองนี้');
  if (row.status !== 'เข้าพักแล้ว') throw new Error('ตัดค่าจองคงเหลือได้เฉพาะการจองสถานะ "เข้าพักแล้ว" (การจองนี้' + row.status + ')');
  if (row.settledAt) throw new Error('ตัดค่าจองคงเหลือของการจองนี้ไปแล้ว');
  bookingCheckFresh_(row, p.expectUpdatedAt);
  var open = readRows_(SHEETS.MOVEIN_RECEIPTS).filter(function (r) { return String(r.tenancyId) === String(row.tenancyId) && r.status === 'รอชำระ' && (r.kind === 'RI' || r.kind === 'RD'); })[0];
  if (open) throw new Error('ยังมีร่างใบ ' + open.kind + ' ที่ยังไม่ยืนยัน — ยืนยันหรือยกเลิกร่างก่อน (ร่างอาจหักค่าจองที่เหลือได้)');
  var left = bookingLeftover_(row);
  if (!(left > 0)) throw new Error('การจองนี้ไม่มีค่าจองคงเหลือให้ตัด');
  var rb = bookingIssuedRb_(row.id);
  var plan = bookingMoneyPlan_(p, left), forfeit = plan.forfeit;
  var nowDt = new Date(), nowIso = nowDt.toISOString(), by = String(p.by || ''), today = toIsoDate_(nowDt);
  var fin = bookingForfeitFinance_(forfeit, rb, row.room, today, ' (ค่าจองคงเหลือหลังเข้าพัก)');
  var saved;
  try {
    saved = updateRow_(SHEETS.BOOKINGS, row._row, Object.assign({}, row, {
      settledAt: nowIso, settledDate: today, settledBy: by, settleSatang: left,
      refundSatang: plan.refund, refundDate: plan.refundDate, refundChannel: plan.refundChannel, forfeitSatang: forfeit, forfeitFinanceId: fin ? fin.id : '',
      updatedAt: nowIso, history: bookingPush_(row, { at: nowIso, by: by, action: 'ตัดค่าจองคงเหลือ', refundSatang: plan.refund, forfeitSatang: forfeit, leftSatang: left })
    }));
  } catch (e) {
    if (fin) { try { deleteFinance_(fin.id); } catch (e2) { console.error('booking settle finance rollback -> ' + e2); } }
    throw e;
  }
  try { logActivity_('ตัดค่าจองคงเหลือ', row.room, row.id + ' · ยึด ' + forfeit + ' คืน ' + plan.refund); } catch (e4) { console.error('booking log -> ' + e4); }
  return { booking: bookingView_(saved, p.role, bookingCtx_()) };
}

/** แถวการจองที่มีรายรับยึดค่าจอง (ใช้ตรวจ/ป้ายในหน้ารายรับ-รายจ่าย) — ไม่ใช่ Cloudflare/ไม่มีตาราง = ว่าง */
function billBookingForfeitRows_() {
  if (!onCloudflare_() || hostSheets_().indexOf(SHEETS.BOOKINGS) < 0) return [];
  return readRows_(SHEETS.BOOKINGS).filter(function (b) { return b.forfeitFinanceId; });
}

/* ---------------- เข้าพักจากการจอง (เฟส 2d ขั้น 4) ---------------- */

/** วันที่ YYYY-MM-DD → d/m/ปี พ.ศ. (ใช้ในชื่อบรรทัดหักค่าจอง) */
function bookingThaiDate_(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? Number(m[3]) + '/' + Number(m[2]) + '/' + (Number(m[1]) + 543) : '';
}

/** ใบ RB ที่ออกแล้วของการจอง · ไม่มี = null */
function bookingIssuedRb_(bookingId) {
  return bookingRbRows_(bookingId).filter(function (r) { return r.status === 'ออกแล้ว'; })[0] || null;
}

/** ตรวจก่อนเปลี่ยนการจองเป็นการเข้าพัก → แถวการจอง (ต้องเป็น "จอง" · ห้องตรงกัน · ผู้เช่าตรงกับผู้จองถ้าระบุ) */
function bookingCheckConvert_(bookingId, room, tenantId) {
  var b = findRow_(SHEETS.BOOKINGS, bookingId);
  if (!b) throw new Error('ไม่พบการจองนี้');
  if (b.status !== 'จอง') throw new Error('การจองนี้' + b.status + 'แล้ว — เข้าพักจากการจองนี้ไม่ได้');
  if (room && String(b.room) !== String(room)) throw new Error('การจองนี้เป็นของห้อง ' + b.room + ' — เข้าพักห้อง ' + room + ' จากการจองนี้ไม่ได้');
  if (tenantId && String(tenantId) !== String(b.tenantId)) throw new Error('ผู้เช่าต้องเป็นผู้จอง — เปลี่ยนผู้เช่าไม่ได้เมื่อเข้าพักจากการจอง');
  if (bookingActiveTenancy_(b.room)) throw new Error('ห้อง ' + b.room + ' ยังมีผู้เช่าอยู่ — เข้าพักจากการจองได้เมื่อห้องว่าง');
  transferCheckRoomFree_(b.room, '');
  return b;
}

/**
 * ผูกการจองกับการเข้าพักที่เพิ่งสร้าง: การจอง → "เข้าพักแล้ว" + tenancyId · ใบ RB ที่ไม่ยกเลิกได้ tenancyId · ร่าง RB ถูกยกเลิก (ไม่ได้รับเงินจึงไม่มีอะไรให้หัก)
 * ทำซ้ำได้ (การจองผูกกับการเข้าพักนี้แล้ว = ไม่ทำอะไร) · ผูกกับการเข้าพักอื่นแล้ว = error
 */
function bookingLinkTenancy_(bookingId, tenancyId, by) {
  var b = findRow_(SHEETS.BOOKINGS, bookingId);
  if (!b) throw new Error('ไม่พบการจองนี้');
  if (b.status === 'เข้าพักแล้ว' && String(b.tenancyId) === String(tenancyId)) return b;
  if (b.status !== 'จอง') throw new Error('การจองนี้' + b.status + 'แล้ว — ผูกกับการเข้าพักไม่ได้');
  var nowIso = new Date().toISOString();
  bookingRbRows_(bookingId).forEach(function (r) {
    if (r.status === 'ยกเลิก') return;
    if (r.status === 'รอชำระ') {
      updateRow_(SHEETS.MOVEIN_RECEIPTS, r._row, Object.assign({}, r, {
        status: 'ยกเลิก', tenancyId: String(tenancyId), cancelReason: 'เข้าพักแล้วโดยไม่ได้รับค่าจอง — ยกเลิกร่างใบ RB อัตโนมัติ', cancelledBy: String(by || ''), cancelledAt: nowIso, updatedAt: nowIso,
        history: moveInPush_(r, { at: nowIso, by: String(by || ''), action: 'ยกเลิกร่างอัตโนมัติ (เข้าพักแล้ว)', reason: 'เข้าพักแล้ว' })
      }));
    } else updateRow_(SHEETS.MOVEIN_RECEIPTS, r._row, Object.assign({}, r, { tenancyId: String(tenancyId), updatedAt: nowIso, history: moveInPush_(r, { at: nowIso, by: String(by || ''), action: 'ผูกกับการเข้าพัก', tenancyId: String(tenancyId) }) }));
  });
  // ผูกใบ RB ก่อน แล้วค่อยเปลี่ยนการจองเป็น "เข้าพักแล้ว" — พลาดกลางทางแล้วลองใหม่ยังทำต่อได้ (การจองยัง "จอง")
  return updateRow_(SHEETS.BOOKINGS, b._row, Object.assign({}, b, {
    status: 'เข้าพักแล้ว', tenancyId: String(tenancyId), updatedAt: nowIso,
    history: bookingPush_(b, { at: nowIso, by: String(by || ''), action: 'เข้าพักแล้ว', tenancyId: String(tenancyId) })
  }));
}

/** ข้อมูลค่าจองสำหรับหน้าต่างเข้าพัก: การจอง · ใบ RB ที่ออกแล้ว · ชื่อบรรทัดหักค่าจอง · ยอดที่หักไปแล้วในใบ RI/RD ของการเข้าพัก */
function bookingConvertInfo_(b, tn, role) {
  var rb = bookingIssuedRb_(b.id);
  var t = findRow_(SHEETS.TENANTS, b.tenantId);
  var deducted = 0;
  if (tn && hostSheets_().indexOf(SHEETS.MOVEIN_RECEIPTS) >= 0) {
    readRows_(SHEETS.MOVEIN_RECEIPTS).forEach(function (r) {
      if (String(r.tenancyId) !== String(tn.id) || r.status === 'ยกเลิก' || (r.kind !== 'RI' && r.kind !== 'RD')) return;
      (billInvParse_(r.lines, []) || []).forEach(function (l) { if (l && l.key === 'booking_deduct' && l.satang < 0) deducted += -Math.round(billNum_(l.satang)); });
    });
  }
  return {
    id: b.id, room: String(b.room), tenantId: String(b.tenantId), tenantName: t ? (role === ROLE.ADMIN ? String(t.name || '') : horgaMaskName_(t.name)) : '',
    expectedMoveIn: String(b.expectedMoveIn || ''), feeSatang: Math.round(billNum_(b.feeSatang)), status: b.status,
    rb: rb ? { id: rb.id, docNo: String(rb.docNo || ''), payDate: String(rb.payDate || ''), amountSatang: Math.round(billNum_(rb.amountSatang)),
      label: 'หักค่าจองห้องพัก (' + rb.docNo + ' ลงวันที่ ' + bookingThaiDate_(rb.payDate) + ')' } : null,
    deductedSatang: deducted
  };
}

/**
 * ใบ RI/RD: บรรทัด booking_deduct ต้องติดลบ · รวมต้องไม่เกินใบ RB ที่ออกแล้ว (ไม่มีใบ RB ที่ออกแล้ว/ไม่ได้มาจากการจอง = หักไม่ได้)
 * excludeId = ร่างที่กำลังแก้ (ไม่นับซ้ำ)
 */
/** การจองที่ผูกกับการเข้าพักนี้ถูกตัดค่าจองคงเหลือแล้วหรือยัง */
function bookingSettledForTenancy_(tenancyId) {
  if (!tenancyId || hostSheets_().indexOf(SHEETS.BOOKINGS) < 0) return false;
  return readRows_(SHEETS.BOOKINGS).some(function (x) { return String(x.tenancyId) === String(tenancyId) && !!x.settledAt; });
}

/**
 * ก่อนยืนยัน RI/RD ของการเข้าพักที่มาจากการจองที่มีใบ RB ออกแล้ว: หลังยืนยันใบนี้ ถ้าไม่เหลือร่าง RI/RD อื่นที่จะรับส่วนที่เหลือ
 * แต่ยอดหักค่าจองรวมยังน้อยกว่าค่าจอง → ปฏิเสธ (ค่าจองที่รับไว้จะค้างไม่ถูกหัก)
 */
function bookingCheckUnused_(tenancyId, confirmingId, confirmingAmount) {
  if (hostSheets_().indexOf(SHEETS.BOOKINGS) < 0) return;
  var b = readRows_(SHEETS.BOOKINGS).filter(function (x) { return String(x.tenancyId) === String(tenancyId); })[0];
  var rb = b ? bookingIssuedRb_(b.id) : null;
  if (!rb) return;
  var fee = Math.round(billNum_(rb.amountSatang)) - (b.settledAt ? Math.round(billNum_(b.settleSatang)) : 0), ded = 0, otherOpen = false;      // ตัดค่าจองคงเหลือแล้ว: เพดาน = ค่าจอง − ยอดที่ตัด
  readRows_(SHEETS.MOVEIN_RECEIPTS).forEach(function (r) {
    if (String(r.tenancyId) !== String(tenancyId) || r.status === 'ยกเลิก' || (r.kind !== 'RI' && r.kind !== 'RD')) return;
    if (r.status === 'รอชำระ' && String(r.id) !== String(confirmingId)) otherOpen = true;
    (billInvParse_(r.lines, []) || []).forEach(function (l) { if (l && l.key === 'booking_deduct' && l.satang < 0) ded += -Math.round(billNum_(l.satang)); });
  });
  // ใบที่ยืนยันมียอด 0 แล้ว = หักเพิ่มไม่ได้อีก (ยอดใบติดลบไม่ได้) → ปล่อยผ่าน ค่าจองที่เหลือไปตัดที่การจอง (booking.settle)
  if (!otherOpen && ded < fee && Number(confirmingAmount) > 0) throw new Error('ค่าจองที่ยังไม่ได้หัก ' + ((fee - ded) / 100) + ' บาท (' + rb.docNo + ') — เพิ่มบรรทัดหักค่าจองห้องพักให้ครบ ' + (fee / 100) + ' บาท ในใบนี้หรือใบแรกเข้าอีกใบก่อนยืนยัน');
}

function bookingCheckDeductCap_(tn, lines, excludeId) {
  var mine = 0, has = false;
  lines.forEach(function (l) {
    if (l.key !== 'booking_deduct') return;
    has = true;
    if (!(l.satang < 0)) throw new Error('หักค่าจองห้องพัก: ต้องเป็นจำนวนติดลบ (หักออกจากยอด) — ใส่ค่าจองที่หักเป็นเลขติดลบ');
    mine += -l.satang;
  });
  if (!has) return;
  var b = hostSheets_().indexOf(SHEETS.BOOKINGS) >= 0 ? readRows_(SHEETS.BOOKINGS).filter(function (x) { return String(x.tenancyId) === String(tn.id); })[0] : null;
  if (!b) throw new Error('หักค่าจองห้องพัก: การเข้าพักนี้ไม่ได้มาจากการจอง — หักค่าจองไม่ได้ (ถ้าต้องการลดยอด ใช้บรรทัดส่วนลดอื่น)');
  var rb = bookingIssuedRb_(b.id);
  if (!rb) throw new Error('หักค่าจองห้องพัก: การจองนี้ยังไม่มีใบเสร็จค่าจองที่ออกแล้ว — หักค่าจองไม่ได้');
  var other = 0;
  readRows_(SHEETS.MOVEIN_RECEIPTS).forEach(function (r) {
    if (String(r.tenancyId) !== String(tn.id) || r.status === 'ยกเลิก' || String(r.id) === String(excludeId || '') || (r.kind !== 'RI' && r.kind !== 'RD')) return;
    (billInvParse_(r.lines, []) || []).forEach(function (l) { if (l && l.key === 'booking_deduct' && l.satang < 0) other += -Math.round(billNum_(l.satang)); });
  });
  var cap = Math.round(billNum_(rb.amountSatang)) - (b.settledAt ? Math.round(billNum_(b.settleSatang)) : 0);      // ตัดค่าจองคงเหลือแล้ว: เพดาน = ค่าจอง − ยอดที่ตัด
  if (mine + other > cap) throw new Error('หักค่าจองห้องพักรวมเกินค่าจองที่รับไว้ (' + cap / 100 + ' บาท · ' + rb.docNo + ')');
}
