/**
 * BookingCalendar.gs — ข้อมูลปฏิทินห้องว่าง/จอง (เฟส 2d ขั้น 5) · อ่านอย่างเดียว
 * ต่อห้อง: ช่วงเวลา (segments) ชนิด occupied (มีผู้เช่า) · transfer_in (ห้องปลายทางที่กันไว้ย้ายห้อง: จากวันย้ายห้อง · ปลายเปิด) · moving_out (วางแผนย้ายออก: วันนี้ถึงวันย้ายออก) · ending (30 วันก่อนสัญญาสิ้นสุด) · booked (จอง · ปลายเปิด) · ช่วงที่เหลือ = ว่าง (หน้าจอวาดเอง)
 * ชื่อผู้เช่า/ผู้จองมีเฉพาะผู้ดูแล (คนอื่นเห็นแค่ห้อง/สถานะ) · วันที่เป็นข้อความ YYYY-MM-DD
 */

var BOOKING_CAL_MAX_DAYS = 400;
var BOOKING_ENDING_DAYS = 30;

/** p = { from: 'YYYY-MM-DD', to: 'YYYY-MM-DD', role } → { from, to, today, rooms:[{ room, floor, segments }], summary:{ today, upcoming, overdue } } */
function bookingCalendar_(p) {
  requireBillHost_();
  p = p || {};
  if (roleRank_(p.role) < roleRank_(ROLE.EDITOR)) throw new Error('ดูปฏิทินจองห้องได้เฉพาะผู้แก้ไขขึ้นไป');
  var from = cleanDate_(p.from, 'วันเริ่มต้น', true), to = cleanDate_(p.to, 'วันสิ้นสุด', true);
  if (to < from) throw new Error('ช่วงวันที่ไม่ถูกต้อง: วันสิ้นสุดต้องไม่ก่อนวันเริ่มต้น');
  if (tenDayNum_(to) - tenDayNum_(from) > BOOKING_CAL_MAX_DAYS) throw new Error('ดูได้ครั้งละไม่เกิน ' + BOOKING_CAL_MAX_DAYS + ' วัน');
  tenancyAutoEnd_();                       // ถึงวันย้ายออกแล้ว = จบการเข้าพักก่อนวาดปฏิทิน
  var admin = p.role === ROLE.ADMIN, today = todayIso_();
  var tenants = {};
  readRows_(SHEETS.TENANTS).forEach(function (t) { tenants[String(t.id)] = t; });
  var nameOf = function (id) { var t = tenants[String(id)]; return admin && t ? String(t.name || '') : ''; };
  var byRoom = {}, floorOf = {}, roomList = [];
  FLOORS.forEach(function (f) { f.rooms.forEach(function (r) { floorOf[r] = f.floor; roomList.push(r); }); });
  readRows_(SHEETS.ROOMS).forEach(function (r) { var k = String(r.room); if (roomList.indexOf(k) < 0) { roomList.push(k); floorOf[k] = r.floor || ''; } });
  roomList.forEach(function (r) { byRoom[r] = []; });
  var add = function (room, seg) { if (byRoom[room]) byRoom[room].push(seg); };
  var sched = {};                          // การย้ายห้องที่กำหนดไว้ (เฟส 2f): ห้องเดิมว่างตั้งแต่วันย้าย · ห้องใหม่ถูกกันไว้ตั้งแต่วันย้าย
  transferRows_().forEach(function (x) { if (x.status === 'กำหนดไว้' && tenIsDate_(x.moveDate)) sched[String(x.fromTenancyId)] = x; });
  readRows_(SHEETS.TENANCIES).forEach(function (t) {
    if (tenancyVoid_(t)) return;
    var start = String(t.moveInDate || t.contractStart || '');
    if (!tenIsDate_(start)) return;
    var planned = t.status === TENANCY_ACTIVE && tenIsDate_(t.moveOutDate) ? String(t.moveOutDate) : '';     // วางแผนย้ายออกล่วงหน้า (เฟส 2e): ห้องยังมีผู้เช่าจนถึงวันนั้น
    var xf = t.status === TENANCY_ACTIVE ? sched[String(t.id)] : null, byXf = false;
    if (xf && !planned) {
      byXf = true;
      planned = String(xf.moveDate);
      if (planned <= to) add(String(xf.toRoom), { type: 'transfer_in', from: planned, to: '', label: nameOf(t.tenantId), refId: String(xf.id), fromRoom: String(t.room) });
    }
    var end = t.status === TENANCY_ACTIVE ? planned : String(t.moveOutDate || '');
    if (t.status !== TENANCY_ACTIVE && !tenIsDate_(end)) end = tenIsDate_(t.contractEnd) ? String(t.contractEnd) : start;
    var seg = { type: 'occupied', from: start, to: end, label: nameOf(t.tenantId), refId: String(t.id) };
    if ((!seg.to || seg.to >= from) && seg.from <= to) add(String(t.room), seg);
    if (planned) {
      var ms = today < start ? start : (today > planned ? planned : today);
      if (planned >= from && ms <= to) add(String(t.room), { type: 'moving_out', from: ms, to: planned, label: nameOf(t.tenantId), refId: String(t.id), transfer: byXf, toRoom: byXf ? String(xf.toRoom) : '' });
    } else if (t.status === TENANCY_ACTIVE && tenIsDate_(t.contractEnd)) {
      var es = tenAddDays_(t.contractEnd, -(BOOKING_ENDING_DAYS - 1));
      if (es < start) es = start;
      if (t.contractEnd >= from && es <= to) add(String(t.room), { type: 'ending', from: es, to: String(t.contractEnd), label: nameOf(t.tenantId), refId: String(t.id) });
    }
  });
  var open = readRows_(SHEETS.BOOKINGS).filter(function (b) { return b.status === 'จอง'; });
  open.forEach(function (b) {
    var s = String(b.expectedMoveIn || '');
    if (!tenIsDate_(s) || s > to) return;
    add(String(b.room), { type: 'booked', from: s, to: '', label: nameOf(b.tenantId), refId: String(b.id) });
  });
  var rooms = roomList.sort(function (a, b) { return String(a).localeCompare(String(b), 'th', { numeric: true }); }).map(function (r) {
    byRoom[r].sort(function (a, b) { return a.from < b.from ? -1 : a.from > b.from ? 1 : 0; });
    return { room: r, floor: floorOf[r], segments: byRoom[r] };
  });
  var plus7 = tenAddDays_(today, 7);
  var item = function (b) { return { id: String(b.id), room: String(b.room), expectedMoveIn: String(b.expectedMoveIn), feeSatang: Math.round(billNum_(b.feeSatang)), name: nameOf(b.tenantId) }; };
  var sorted = open.slice().sort(function (a, b) { return String(a.expectedMoveIn).localeCompare(String(b.expectedMoveIn)); });
  return {
    from: from, to: to, today: today, rooms: rooms,
    summary: {
      today: sorted.filter(function (b) { return b.expectedMoveIn === today; }).map(item),
      upcoming: sorted.filter(function (b) { return b.expectedMoveIn > today && b.expectedMoveIn <= plus7; }).map(item),
      overdue: sorted.filter(function (b) { return b.expectedMoveIn < today; }).map(item)
    }
  };
}
