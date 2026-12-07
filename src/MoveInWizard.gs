/**
 * MoveInWizard.gs — ตัวช่วยของหน้าต่าง "เข้าพักรายเดือน" (เฟส 2c ขั้น D)
 * ไม่มีตารางใหม่: ความคืบหน้าของแต่ละขั้นอ่านจากข้อมูลจริง (การเข้าพัก · มิเตอร์ตั้งต้น · สภาพห้อง · ใบ RI/RD) จึงเปิดห้องใหม่แล้วทำต่อได้
 *  - movein.prefill   อ่านอย่างเดียว (ผู้แก้ไขขึ้นไป): ค่าเช่า/ค่าบริการของห้อง → บรรทัดตั้งต้นของใบ RI · สถานะแต่ละขั้น
 *  - movein.meter.save เลขมิเตอร์แรกเข้า → BillMeters ชนิด "ตั้งต้น" เดือนของวันเข้าพัก (ผ่าน saveBillMeters_ เหมือนหน้าจดมิเตอร์) + ข้อความในการเข้าพัก
 */

var MOVEIN_METER_REASON = 'เลขมิเตอร์แรกเข้า (ขั้นตอนเข้าพัก)';

/** จุดมิเตอร์ตั้งต้นของการเข้าพัก (ไฟ/น้ำ) ของเดือนที่เข้าพัก → { month, elec, water } (null = ยังไม่ได้ใส่) */
function moveInMeterState_(tn) {
  var month = String(tn.moveInDate || '').slice(0, 7);
  var out = { month: BILL_MONTH_RE.test(month) ? month : '', elec: null, water: null };
  if (!out.month) return out;
  readRows_(SHEETS.BILL_METERS).forEach(function (m) {
    if (String(m.room) !== String(tn.room) || String(m.month) !== out.month || m.type !== 'ตั้งต้น') return;
    var o = { id: m.id, value: billMeterHasValue_(m.value) ? Number(m.value) : null, readAt: String(m.readAt || ''), updatedAt: String(m.updatedAt || '') };
    if (m.kind === 'ไฟ') out.elec = o; else if (m.kind === 'น้ำ') out.water = o;
  });
  return out;
}

/** บรรทัดตั้งต้นของใบ RI จากตั้งค่าห้อง: ค่าเช่า · เฟอร์นิเจอร์ · ค่าบริการ/ส่วนลดที่ผูกกับห้อง (คิดเต็มเดือน — แก้ในหน้าจอได้) */
function moveInRiLines_(room, month) {
  var br = null;
  readRows_(SHEETS.BILL_ROOMS).forEach(function (r) { if (String(r.room) === String(room)) br = r; });
  var label = billInvMonthLabel_(month);
  var lines = [], rent = br ? bahtToSatang_(br.rentRoom) : 0, furn = br ? bahtToSatang_(br.rentFurniture) : 0;
  if (rent > 0) lines.push({ key: 'rent', label: 'ค่าเช่าห้อง ' + room + ' เดือน ' + label, satang: rent });
  if (furn > 0) lines.push({ key: 'furniture', label: 'ค่าเฟอร์นิเจอร์ห้อง ' + room + ' เดือน ' + label, satang: furn });
  var services = {}, all = {};
  readRows_(SHEETS.BILL_SERVICES).forEach(function (s) { all[String(s.id)] = s; if (s.active !== false) services[String(s.id)] = s; });
  var sl = [];
  billInvServiceLines_(String(room), services, all, readRows_(SHEETS.BILL_ROOM_SERVICES), sl, []);
  sl.forEach(function (l) { if (l.satang) lines.push({ key: l.key, label: l.label, satang: l.satang }); });
  return { configured: !!br, rentSatang: rent, furnitureSatang: furn, accountId: br ? String(br.accountId || '') : '', waterUnits: !!(br && br.waterMethod && billMethodUsesUnits_(br.waterMethod)), lines: lines };
}

/** p = { room?, tenancyId?, role } — ผู้แก้ไขขึ้นไป · ไม่มีการเข้าพัก = ห้องว่าง (tenancy: null) */
function moveInPrefill_(p) {
  requireBillHost_();
  p = p || {};
  if (roleRank_(p.role) < roleRank_(ROLE.EDITOR)) throw new Error('บัญชีนี้เปิดดูได้อย่างเดียว');
  var tn = null, bkRow = null;
  if (p.tenancyId) { tn = findRow_(SHEETS.TENANCIES, String(p.tenancyId)); if (!tn) throw new Error('ไม่พบการเข้าพักนี้'); }
  var room = tn ? String(tn.room) : cleanRoom_(p.room, true);
  if (!tn && ROOMS.indexOf(room) < 0 && !findRow_(SHEETS.ROOMS, room, 'room')) throw new Error('ห้อง ' + room + ': ไม่พบห้องนี้ในทะเบียนห้อง');
  if (!tn && p.bookingId) bkRow = bookingCheckConvert_(String(p.bookingId), room, '');   // เข้าพักจากการจอง: ห้องต้องว่าง + การจองยัง "จอง"
  if (!tn) tn = tenancyActive_(room);
  var month = tn ? String(tn.moveInDate || '').slice(0, 7) : '';
  var cfg = moveInRiLines_(room, BILL_MONTH_RE.test(month) ? month : todayIso_().slice(0, 7));
  if (tn && !bkRow && hostSheets_().indexOf(SHEETS.BOOKINGS) >= 0) bkRow = readRows_(SHEETS.BOOKINGS).filter(function (x) { return String(x.tenancyId) === String(tn.id); })[0] || null;
  var out = { booking: bkRow ? bookingConvertInfo_(bkRow, tn, p.role) : null, room: room, tenancy: null, month: BILL_MONTH_RE.test(month) ? month : '', cfg: cfg, meters: null, condition: { saved: false, updatedAt: '' }, receipts: [], steps: { tenant: false, contract: false, meter: false, condition: false, riDraft: false, rdDraft: false, riIssued: false, rdIssued: false } };
  if (!tn) return out;
  out.tenancy = tenancyView_(tn, tenantMap_(), p.role, todayIso_(), tenancyWarnDays_());
  out.meters = moveInMeterState_(tn);
  var rc = roomCondFind_(tn.id, 'in');
  out.condition = { saved: !!rc, updatedAt: rc ? String(rc.updatedAt || '') : '' };
  out.receipts = moveInList_({ tenancyId: tn.id, role: p.role }).receipts;
  var live = function (kind) { return out.receipts.filter(function (r) { return r.kind === kind && r.status !== 'ยกเลิก'; })[0] || null; };
  var ri = live('RI'), rd = live('RD');
  out.steps = {
    tenant: true, contract: true, meter: !!(out.meters.elec || out.meters.water), condition: !!rc,
    riDraft: !!(ri && ri.status === 'รอชำระ'), rdDraft: !!(rd && rd.status === 'รอชำระ'), riIssued: !!(ri && ri.status === 'ออกแล้ว'), rdIssued: !!(rd && rd.status === 'ออกแล้ว')
  };
  return out;
}

/**
 * p = { tenancyId, elec?, water?, by, role } — ผู้แก้ไขขึ้นไป · เลขว่าง = ไม่แตะจุดนั้น · ต้องมีวันที่เข้าพักก่อน
 * เขียนผ่าน saveBillMeters_ (ตรวจเลข/วัน/ประวัติเหมือนหน้าจดมิเตอร์) แล้วจดข้อความลงการเข้าพัก (meterElecIn/meterWaterIn)
 */
function moveInMeters_(p) {
  requireBillHost_();
  p = p || {};
  if (roleRank_(p.role) < roleRank_(ROLE.EDITOR)) throw new Error('บัญชีนี้เปิดดูได้อย่างเดียว จึงแก้ไขข้อมูลไม่ได้');
  var tn = findRow_(SHEETS.TENANCIES, String(p.tenancyId || ''));
  if (!tn) throw new Error('ไม่พบการเข้าพักนี้');
  if (!tenIsDate_(tn.moveInDate)) throw new Error('ยังไม่มีวันที่เข้าพัก — บันทึกขั้นสัญญาก่อน');
  var month = String(tn.moveInDate).slice(0, 7), cur = moveInMeterState_(tn);
  var want = [['ไฟ', 'elec', 'เลขมิเตอร์ไฟฟ้า'], ['น้ำ', 'water', 'เลขมิเตอร์น้ำ']].map(function (k) {
    return { kind: k[0], key: k[1], label: k[2], value: billMeterCleanInt_(p[k[1]], k[2]) };
  }).filter(function (k) { return k.value !== null; });
  if (!want.length) throw new Error('ใส่เลขมิเตอร์อย่างน้อย 1 ชนิด');
  var entries = want.map(function (k) {
    var old = cur[k.key];
    return { room: String(tn.room), kind: k.kind, month: month, type: 'ตั้งต้น', value: k.value, readAt: String(tn.moveInDate), base: old ? old.updatedAt : '', reason: MOVEIN_METER_REASON, note: MOVEIN_METER_REASON };
  });
  var res = saveBillMeters_({ entries: entries, by: String(p.by || ''), role: p.role });
  var bad = (res.results || []).filter(function (r) { return !r.ok; })[0];
  if (bad) throw new Error(bad.error || 'บันทึกเลขมิเตอร์ไม่สำเร็จ');
  var patch = { id: tn.id };
  want.forEach(function (k) { patch[k.key === 'elec' ? 'meterElecIn' : 'meterWaterIn'] = String(k.value); });
  tenancySave_({ record: patch }, p.role, String(p.by || ''));
  return { meters: moveInMeterState_(findRow_(SHEETS.TENANCIES, tn.id)) };
}
