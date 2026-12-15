/**
 * BillReport.gs — รายงานสรุป (เฟส 1g) · อ่านอย่างเดียว ไม่เขียนข้อมูลใด ๆ
 *   billReport.invoices {month}   บิลค่าเช่ารายเดือนบิล
 *   billReport.utility  {month}   ค่าน้ำ-ค่าไฟที่เก็บ เทียบบิลการไฟฟ้า/ประปา 12 เดือนย้อนหลัง (month = เดือนใช้งานล่าสุด)
 *   billReport.cash     {month}   เงินสดรับ-จ่ายรายวัน (จากชีต Finance)
 *   billReport.tax      {year}    รายได้ตามวันที่รับเงิน แยกป้ายภาษี 12 เดือน + เกณฑ์ VAT (year = ค.ศ.)
 * เฉพาะผู้ดูแล (ADMIN_ONLY_ACTIONS) · เงินเป็นสตางค์จำนวนเต็มตลอด · แหล่งข้อมูลผ่าน billReportSources_ จุดเดียว (ประวัติ Horga ต่อที่นี่แล้ว)
 */

var BILL_RPT_CREDIT_GROUP = 'เครดิต/เงินรับล่วงหน้า';
var BILL_RPT_LATE_GROUP = 'ค่าปรับชำระล่าช้า';
var BILL_RPT_UNTAGGED = 'ไม่ระบุป้าย';
/** ใบเสร็จ RC ที่นำเข้าจาก Horga (เจ้าของยังรับเงินใน Horga ถึงราว มี.ค. 2570) — นับเข้าเกณฑ์ VAT · RD ไม่นับ · RI/RO/RB แสดงแยก (ไม่นับ) */
var BILL_RPT_HORGA_GROUP = 'ใบเสร็จจาก Horga';
/** ค่าเช่าห้องในใบเสร็จ Horga = ยกเว้น VAT เหมือนค่าห้องของระบบใหม่ → แสดงแยก ไม่นับเข้าเกณฑ์ VAT */
var BILL_RPT_HORGA_RENT_GROUP = 'ค่าเช่าจาก Horga (ยกเว้น VAT · ไม่นับ)';

/** แหล่งข้อมูลทั้งหมดของรายงาน (อ่านอย่างเดียว) — จุดเดียวที่เฟส 1f ต่อประวัติที่นำเข้าได้ */
function billReportSources_() {
  requireBillHost_();
  var invoices = readRows_(SHEETS.BILL_INVOICES);
  // ประวัติ Horga (เฟส 1f): แถวบิลรูปเดียวกัน source:'horga' · ห้อง+เดือนที่ระบบใหม่ออกบิลแล้วจะไม่ถูกนับซ้ำ (horgaReportInvoices_)
  invoices = invoices.concat(horgaReportInvoices_(invoices));
  return {
    invoices: invoices,
    payments: readRows_(SHEETS.BILL_PAYMENTS),
    utilities: readRows_(SHEETS.BILL_UTILITIES),
    services: readRows_(SHEETS.BILL_SERVICES),
    finance: readRows_(SHEETS.FINANCE),
    horgaReceipts: readRows_(SHEETS.HORGA_RECEIPTS),
    moveIns: readRows_(SHEETS.MOVEIN_RECEIPTS),
    bookings: readRows_(SHEETS.BOOKINGS),
    tenancies: readRows_(SHEETS.TENANCIES).filter(function (t) { return !tenancyVoid_(t); }),
    rooms: readRows_(SHEETS.ROOMS),
    building: billBuildingValues_()
  };
}

function billReportMonth_(m) {
  m = String(m || '').trim();
  if (!BILL_MONTH_RE.test(m)) throw new Error('เดือน: ต้องเป็นรูปแบบ YYYY-MM เช่น 2026-11');
  return m;
}
function billReportYear_(y) {
  y = String(y || '').trim();
  if (!/^\d{4}$/.test(y) || Number(y) < 2000 || Number(y) > 2200) throw new Error('ปี: ต้องเป็นปี ค.ศ. 4 หลัก เช่น 2026');
  return y;
}

/** ผู้ประกอบการสำหรับหัวรายงาน */
function billReportHead_(b) {
  return { name: b.bill_name || '', taxId: b.bill_tax_id || '', address: b.bill_address || '' };
}

/** บิลที่ "ออกแล้ว" เท่านั้น (ร่าง/ยกเลิกไม่นับ) */
function billReportIssued_(invRows) {
  return invRows.filter(function (r) { return r.status === 'ออกแล้ว'; });
}

/* ------------------------------------------------------------------ */
/*  ตัวช่วยแปลงบรรทัดบิล                                                 */
/* ------------------------------------------------------------------ */

function billReportServiceMap_(services) {
  var map = {};
  services.forEach(function (s) { map[String(s.id)] = s; });
  return map;
}

/** key ของบรรทัด svc-<id>-<i> → {service, partIndex} (id อาจมีขีด จึงจับจากท้าย) */
function billReportSvcOf_(key, svcMap) {
  var k = String(key || '');
  if (k.indexOf('svc-') !== 0) return null;
  var rest = k.slice(4), m = /^(.*)-(\d+)$/.exec(rest);
  if (m && svcMap[m[1]]) return { service: svcMap[m[1]], part: Number(m[2]) };
  if (svcMap[rest]) return { service: svcMap[rest], part: -1 };
  return { service: null, part: -1 };
}

var BILL_RPT_FIXED_LABELS = { rent: 'ค่าเช่าห้อง', furniture: 'ค่าเฟอร์นิเจอร์', elec: 'ค่าไฟฟ้า', water: 'ค่าน้ำประปา', late: BILL_RPT_LATE_GROUP };
var BILL_RPT_EXTRA_LABELS = { extra: 'ค่าใช้จ่ายเพิ่ม', discount: 'ส่วนลด (เพิ่มเอง)', carry: 'ยอดค้างยกมา' };

/** คอลัมน์ของแท็บบิลค่าเช่า: {key,label} จากบรรทัดบิล (ชื่อไม่ติดเลขห้อง/เดือน) */
function billReportColOf_(line, svcMap) {
  var key = String(line.key || ''), kind = String(line.kind || '');
  if (key === BILL_CREDIT_LINE_KEY || kind === 'credit') return { key: 'credit', label: 'เครดิตยกมา' };
  if (BILL_RPT_FIXED_LABELS[key]) return { key: key, label: BILL_RPT_FIXED_LABELS[key] };
  var sv = billReportSvcOf_(key, svcMap);
  if (sv) {
    var nm = sv.service ? String(sv.service.name || '') : String(line.label || key);
    var label = nm;
    if (sv.service && sv.part >= 0) {
      var parts = billInvParse_(sv.service.parts, []);
      if (Array.isArray(parts) && parts.length > 1 && parts[sv.part]) label = nm + ' · ' + parts[sv.part].name;
    } else if (!sv.service) label = String(line.label || key);
    return { key: key, label: label };
  }
  if (key.indexOf('extra-') === 0) return { key: 'extra:' + kind, label: BILL_RPT_EXTRA_LABELS[kind] || 'รายการเพิ่ม' };
  return { key: 'other:' + key, label: String(line.label || key) };
}

/* ------------------------------------------------------------------ */
/*  แท็บ 1: บิลค่าเช่า                                                    */
/* ------------------------------------------------------------------ */

/** ฟังก์ชันบริสุทธิ์ — srcInvoices/payments/services/rooms เป็นแถวดิบ */
function billReportInvoicesCalc_(month, invRows, payRows, services, rooms) {
  var svcMap = billReportServiceMap_(services), paid = billPayPaidMap_(payRows);
  var tenant = {};
  rooms.forEach(function (r) { tenant[String(r.room)] = r.tenant || ''; });
  var list = billReportIssued_(invRows).filter(function (r) { return String(r.month) === month; });
  list.sort(function (a, b) { return String(a.room).localeCompare(String(b.room), 'en', { numeric: true }); });
  var cols = [], colIdx = {};
  var rows = list.map(function (inv) {
    var lines = billInvParse_(inv.lines, []);
    if (!Array.isArray(lines)) lines = [];
    var cells = {}, sum = 0;
    lines.forEach(function (l) {
      if (!l) return;
      var c = billReportColOf_(l, svcMap), s = Math.round(billNum_(l.satang));
      if (!colIdx[c.key]) { colIdx[c.key] = c; cols.push(c); }
      cells[c.key] = (cells[c.key] || 0) + s; sum += s;
    });
    var total = Math.round(billNum_(inv.total)), adj = total - sum;
    if (adj !== 0) { if (!colIdx.round) { colIdx.round = { key: 'round', label: 'ปัดเศษ' }; cols.push(colIdx.round); } cells.round = adj; }
    var p = Math.min(paid[inv.id] || 0, Math.max(total, 0)), due = Math.max(0, total - (paid[inv.id] || 0));
    // บิล Horga ไม่มีรายการตัดเงินในระบบนี้ → จ่าย/ค้างตามสถานะที่แสดง (ชำระแล้ว/จ่ายแล้ว (นำเข้า) = จ่ายครบ · ค้าง (บิล Horga) = ค้างทั้งใบ)
    if (inv.source === 'horga') { p = inv.horgaSettled ? Math.max(total, 0) : 0; due = inv.horgaSettled ? 0 : Math.max(0, total); }
    var row = { room: String(inv.room), tenant: inv.tenant || tenant[String(inv.room)] || '', docNo: inv.docNo || '', cells: cells, total: total, paid: p, due: due };
    if (inv.source === 'horga') { row.source = 'horga'; row.status = inv.horgaStatus; }
    return row;
  });
  // เรียงคอลัมน์: ค่าห้อง เฟอร์ฯ ไฟ น้ำ → ค่าบริการ → เพิ่มเอง → ค่าปรับ เครดิต ปัดเศษ
  var rank = function (c) {
    var order = ['rent', 'furniture', 'elec', 'water'], i = order.indexOf(c.key);
    if (i >= 0) return i;
    if (c.key.indexOf('svc-') === 0) return 10;
    if (c.key.indexOf('extra:') === 0 || c.key.indexOf('other:') === 0) return 20;
    return { late: 30, credit: 31, round: 32 }[c.key] || 25;
  };
  cols = cols.map(function (c, i) { return { key: c.key, label: c.label, _i: i }; }).sort(function (a, b) { return rank(a) - rank(b) || a._i - b._i; })
    .map(function (c) { return { key: c.key, label: c.label }; });
  var totals = { cells: {}, total: 0, paid: 0, due: 0 };
  rows.forEach(function (r) {
    cols.forEach(function (c) { totals.cells[c.key] = (totals.cells[c.key] || 0) + (r.cells[c.key] || 0); });
    totals.total += r.total; totals.paid += r.paid; totals.due += r.due;
  });
  return { month: month, columns: cols, rows: rows, totals: totals, empty: rows.length === 0 };
}

function billReportInvoices_(p) {
  var month = billReportMonth_(p && p.month), s = billReportSources_();
  var out = billReportInvoicesCalc_(month, s.invoices, s.payments, s.services, s.rooms);
  out.head = billReportHead_(s.building);
  return out;
}

/* ------------------------------------------------------------------ */
/*  แท็บ 2: ค่าน้ำ-ค่าไฟ เทียบบิลจริง                                      */
/* ------------------------------------------------------------------ */

/**
 * ค่าไฟ/ค่าน้ำที่เก็บจากผู้เช่าสำหรับ "เดือนใช้งาน" u = บรรทัดในบิลเดือน u+1 (กติกาเดียวกับ billInvDraft_:
 * บิล X = ค่าไฟ/น้ำของเดือนใช้งาน X−1) · ค่าน้ำรวมรายการย่อยของค่าบริการที่ติด isWater เหมือน billWaterCheck_
 */
function billReportUtilityCalc_(lastUsage, invRows, utilRows, services) {
  var svcMap = billReportServiceMap_(services), byBill = {};
  billReportIssued_(invRows).forEach(function (inv) {
    var m = String(inv.month);
    (byBill[m] = byBill[m] || []).push(inv);
  });
  var months = [], i;
  for (i = 11; i >= 0; i--) months.push(billMonthAdd_(lastUsage, -i));
  var rows = months.map(function (u) {
    var acc = { elec: { units: 0, collected: 0, n: 0 }, water: { units: 0, collected: 0, n: 0 } };
    (byBill[billMonthAdd_(u, 1)] || []).forEach(function (inv) {
      var lines = billInvParse_(inv.lines, []);
      if (!Array.isArray(lines)) return;
      lines.forEach(function (l) {
        if (!l) return;
        var key = String(l.key || ''), side = key === 'elec' ? 'elec' : key === 'water' ? 'water' : '';
        if (side) {
          acc[side].collected += Math.round(billNum_(l.satang)); acc[side].n++;
          if (l.meter && l.meter.units !== null && l.meter.units !== undefined) acc[side].units += billNum_(l.meter.units);
          return;
        }
        var sv = billReportSvcOf_(key, svcMap);
        if (sv && sv.service && sv.part >= 0) {
          var parts = billInvParse_(sv.service.parts, []);
          if (Array.isArray(parts) && parts[sv.part] && parts[sv.part].isWater) { acc.water.collected += Math.round(billNum_(l.satang)); acc.water.n++; }
        }
      });
    });
    var row = { month: u };
    [['elec', 'ไฟ'], ['water', 'น้ำ']].forEach(function (pair) {
      var side = pair[0], kind = pair[1], bill = null, billUnits = null;
      utilRows.forEach(function (x) {
        if (String(x.month) !== u || x.kind !== kind) return;
        bill = (bill === null ? 0 : bill) + bahtToSatang_(x.total);
        billUnits = (billUnits === null ? 0 : billUnits) + billNum_(x.units);
      });
      var a = acc[side], state;
      if (bill === null) state = a.n ? 'nobill' : 'none';
      else state = a.collected > bill ? 'over' : 'ok';
      row[side] = { units: Math.round(a.units * 100) / 100, collected: a.collected, bill: bill, billUnits: billUnits, diff: bill === null ? null : bill - a.collected, state: state };
    });
    return row;
  });
  return { lastUsage: lastUsage, months: rows };
}

function billReportUtility_(p) {
  var month = billReportMonth_(p && p.month), s = billReportSources_();
  var out = billReportUtilityCalc_(month, s.invoices, s.utilities, s.services);
  out.head = billReportHead_(s.building);
  return out;
}

/* ------------------------------------------------------------------ */
/*  แท็บ 3: เงินสดรับ-จ่ายรายวัน                                           */
/* ------------------------------------------------------------------ */

/**
 * แหล่ง = ชีต Finance อย่างเดียว (ใบเสร็จ 1e ลงชีตนี้อยู่แล้ว — ไม่อ่าน BillPayments มานับซ้ำ)
 * ยกเลิกใบเสร็จ = ลบแถว Finance (billPayCancel_) · กันตกค้างอีกชั้น: ข้ามแถวที่รหัสตรงกับ financeId ของใบที่ยกเลิก
 * (ใบที่ไม่มี financeId ใช้เลข RC ต้นหมายเหตุ + ต้องเป็นรายรับค่าเช่า) · รายรับที่พิมพ์เองและหมายเหตุขึ้นต้นเลข RC ไม่ถูกข้าม
 */
function billReportCashCalc_(month, finRows, payRows, moveIns, bookings, tenancies) {
  var cancelledFin = {}, cancelledNoFin = {};
  // RI (เฟส 2c) ลงชีต Finance เหมือน RC → ใช้กฎเดียวกัน (ใบ RI ที่ยกเลิก = ข้ามแถวรายรับของมัน) · ไม่อ่าน MoveInReceipts มานับเป็นรายรับซ้ำ
  payRows.concat((moveIns || []).filter(function (m) { return m.kind === 'RI'; })).forEach(function (r) {
    if (r.status !== 'ยกเลิก' || !r.docNo) return;
    if (r.financeId) cancelledFin[String(r.financeId)] = true;       // รู้รหัสรายรับ → ข้ามเฉพาะแถวนั้น
    else cancelledNoFin[String(r.docNo)] = true;                     // ไม่มีรหัส → ใช้เลข RC ในหมายเหตุ + ต้องเป็นรายรับค่าเช่า
  });
  var items = [], skipped = 0, nc = [], ncTotal = 0;
  finRows.forEach(function (f) {
    var d = String(f.date || '').slice(0, 10);
    if (d.slice(0, 7) !== month) return;
    var m = /^(R[CI]\d{12})\b/.exec(String(f.note || ''));
    if (cancelledFin[String(f.id)] || (m && cancelledNoFin[m[1]] && f.flow === 'รายรับ' && f.kind === 'รายรับค่าเช่า')) { skipped++; return; }
    var amt = bahtToSatang_(f.amount), isIn = f.flow === 'รายรับ';
    if (isIn && String(f.channel || '') === MOVEOUT_DEDUCT_CHANNEL) {      // หักจากเงินประกัน (เฟส 2e): เป็นรายรับแต่ไม่ใช่เงินสดเข้า → แยกบรรทัด ไม่รวมยอดเงินสด/ยอดคงเหลือ
      nc.push({ id: f.id, date: d, desc: String(f.kind || '') + (f.note ? ' · ' + String(f.note) : ''), satang: amt }); ncTotal += amt; return;
    }
    items.push({ id: f.id, date: d, desc: String(f.kind || '') + (f.note ? ' · ' + String(f.note) : ''), flow: isIn ? 'in' : 'out', inSatang: isIn ? amt : 0, outSatang: isIn ? 0 : amt });
  });
  items.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });      // วันเดียวกันคงลำดับที่บันทึก (sort เสถียร)
  var bal = 0, tin = 0, tout = 0, days = [], cur = null;
  items.forEach(function (it) {
    bal += it.inSatang - it.outSatang; tin += it.inSatang; tout += it.outSatang;
    it.balance = bal;
    if (!cur || cur.date !== it.date) { cur = { date: it.date, items: [], inSatang: 0, outSatang: 0, balance: 0 }; days.push(cur); }
    cur.items.push(it); cur.inSatang += it.inSatang; cur.outSatang += it.outSatang; cur.balance = bal;
  });
  // เงินประกันที่รับ (RD ที่ออกแล้ว ไม่ยกเลิก) — ข้อมูลประกอบเท่านั้น ไม่ลง Finance และไม่นับในยอดรวม/ยอดคงเหลือ
  var dep = [], depTotal = 0;
  (moveIns || []).forEach(function (r) {
    if (r.kind !== 'RD' || r.status !== 'ออกแล้ว' || String(r.payDate || '').slice(0, 7) !== month) return;
    var a = moveInRowDeposit_(r);
    dep.push({ date: String(r.payDate).slice(0, 10), docNo: String(r.docNo), room: String(r.room), satang: a, deductSatang: moveInBookingDeductSatang_(r.lines) });      // แสดงยอดรวม (ก่อนหักค่าจอง) + ส่วนที่หักค่าจองไว้
    depTotal += a;
  });
  dep.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.docNo < b.docNo ? -1 : 1); });
  // ค่าจองห้อง (เฟส 2d) — ข้อมูลประกอบเท่านั้น ไม่ลง Finance ไม่นับในยอดรวม: ใบ RB ที่ออกแล้ว + ค่าจองที่คืน (ส่วนที่ยึดลง Finance แล้ว นับอยู่ในยอดข้างบน)
  var bkf = [], bkfTotal = 0, bkr = [], bkrTotal = 0;
  (moveIns || []).forEach(function (r) {
    if (r.kind !== 'RB' || r.status !== 'ออกแล้ว' || String(r.payDate || '').slice(0, 7) !== month) return;
    var a = Math.round(billNum_(r.amountSatang));
    bkf.push({ date: String(r.payDate).slice(0, 10), docNo: String(r.docNo), room: String(r.room), satang: a });
    bkfTotal += a;
  });
  bkf.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.docNo < b.docNo ? -1 : 1); });
  (bookings || []).forEach(function (b) {
    var a = Math.round(billNum_(b.refundSatang));
    if ((b.status !== 'ยกเลิก' && !b.settledAt) || a <= 0 || String(b.refundDate || '').slice(0, 7) !== month) return;
    bkr.push({ date: String(b.refundDate).slice(0, 10), room: String(b.room), satang: a, channel: String(b.refundChannel || '') });
    bkrTotal += a;
  });
  bkr.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  // ย้ายออก (เฟส 2e): ใบ RO ที่ออกแล้วในเดือนนี้ (ข้อมูลประกอบ — ตัวเงินจริงอยู่ใน Finance ข้างบนแล้ว)
  var mo = [], moSum = { amount: 0, fromDeposit: 0, extraDue: 0, forfeit: 0, refund: 0, refundPaid: 0 };
  (moveIns || []).forEach(function (r) {
    if (r.kind !== 'RO' || r.status !== 'ออกแล้ว' || String(r.payDate || '').slice(0, 7) !== month) return;
    var mt = billInvParse_(r.meta, {}) || {}, rf = mt.refund && mt.refund.date ? Math.round(billNum_(mt.refundSatang)) : 0;
    var it = { date: String(r.payDate).slice(0, 10), docNo: String(r.docNo), room: String(r.room), tenant: String(r.payer || ''), mode: String(mt.mode || ''), amount: Math.round(billNum_(r.amountSatang)),
      fromDeposit: Math.round(billNum_(mt.fromDepositSatang)), extraDue: Math.round(billNum_(mt.extraDueSatang)), extraPaid: mt.extraPaid === true, forfeit: Math.round(billNum_(mt.forfeitSatang)), refund: Math.round(billNum_(mt.refundSatang)), refundPaid: rf, refundDate: mt.refund ? String(mt.refund.date || '') : '' };
    mo.push(it);
    ['amount', 'fromDeposit', 'extraDue', 'forfeit', 'refund', 'refundPaid'].forEach(function (k) { moSum[k] += it[k]; });
  });
  mo.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.docNo < b.docNo ? -1 : 1); });
  // เงินประกัน: รับ (RD) / หัก (RC หักเงินประกัน + RO) / ยึด / คืน ในเดือนนี้ + ยอดที่ยังถืออยู่ถึงสิ้นเดือน (ทั้งหมดสะสม)
  var monthEnd = month + '-31', monthOf = function (d) { return String(d || '').slice(0, 7) === month; };
  var heldIn = 0, heldOut = 0, dedRc = 0, dedRcM = 0;
  (moveIns || []).forEach(function (r) {
    if (r.status !== 'ออกแล้ว' || String(r.payDate || '') > monthEnd) return;
    if (r.kind === 'RD') heldIn += moveInRowDeposit_(r);
    if (r.kind === 'RO') { var q = billInvParse_(r.meta, {}) || {}; heldOut += Math.round(billNum_(q.fromDepositSatang)) + Math.round(billNum_(q.forfeitSatang)) + (q.refund && q.refund.date && String(q.refund.date) <= monthEnd ? Math.round(billNum_(q.refundSatang)) : 0); }
  });
  // การเข้าพักที่ไม่มี RD ออกแล้ว: เงินประกันตามข้อมูลการเข้าพัก (กฎเดียวกับ moveOutDeposit_ → ตัวเลขตรงกับหน้าย้ายออก)
  var hasRd = {};
  var hasRo = {};
  (moveIns || []).forEach(function (r) { if (r.kind === 'RD' && r.status === 'ออกแล้ว') hasRd[String(r.tenancyId)] = true; if (r.kind === 'RO' && r.status === 'ออกแล้ว') hasRo[String(r.tenancyId)] = true; });
  (tenancies || []).forEach(function (t) {
    if (String(t.movedFromTenancyId || '')) return;      // ย้ายห้องมา (เฟส 2f): เงินประกันที่ตามมาคือก้อนเดียวกับของห้องเดิม (นับที่ห้องเดิมแล้ว) · ใบ RD ของห้องนี้เองนับข้างบน
    var byTransfer = String(t.movedToTenancyId || '') !== '' && t.status !== TENANCY_ACTIVE;      // จบด้วยการย้ายห้อง: ถือเงินประกันต่อที่ห้องใหม่ จึงนับก้อนนี้ที่นี่ครั้งเดียว
    if (hasRd[String(t.id)] || (t.status !== TENANCY_ACTIVE && !hasRo[String(t.id)] && !byTransfer)) return;      // ที่จบการเข้าพักโดยไม่มีใบย้ายออก = ไม่ทราบว่าคืนแล้วหรือยัง → ไม่นับ
    var from = String(t.moveInDate || t.contractStart || '').slice(0, 10);
    if (from && from > monthEnd) return;
    heldIn += Math.max(0, Math.round(billNum_(t.depositSatang)));
  });
  // ย้ายห้อง: คืนเงินส่วนต่างที่บันทึกแล้ว (นับตั้งแต่วันที่คืน) · ส่วนต่างที่หักบิลเป็น RC หักเงินประกัน นับในบรรทัดข้างล่างตามวันที่ RC
  transferRows_().forEach(function (tr) {
    if (tr.status !== 'เสร็จ' || String(tr.moveDate || '') > monthEnd) return;
    var dp = transferMeta_(tr).deposit || {};
    if (dp.refund && dp.refund.date && String(dp.refund.date) <= monthEnd) heldOut += Math.round(billNum_(dp.refundSatang));
  });
  (payRows || []).forEach(function (p) {
    if (p.status !== 'ยืนยันแล้ว' || String(p.channel || '') !== MOVEOUT_DEDUCT_CHANNEL || String(p.payDate || '') > monthEnd) return;
    var a = Math.round(billNum_(p.amountSatang !== undefined ? p.amountSatang : p.amount)); dedRc += a; if (monthOf(p.payDate)) dedRcM += a;
  });
  var depositSummary = { received: depTotal, deducted: dedRcM + moSum.fromDeposit, deductedBills: dedRcM, deductedRo: moSum.fromDeposit, forfeited: moSum.forfeit, refunded: 0, stillHeld: Math.max(0, heldIn - heldOut - dedRc) };
  (moveIns || []).forEach(function (r) {
    if (r.kind !== 'RO' || r.status !== 'ออกแล้ว') return;
    var q = billInvParse_(r.meta, {}) || {};
    if (q.refund && monthOf(q.refund.date)) depositSummary.refunded += Math.round(billNum_(q.refundSatang));
  });
  var trItems = [], tnMap = {}, tenants = tenantMap_();
  (tenancies || []).forEach(function (t) { tnMap[String(t.id)] = t; });
  transferRows_().forEach(function (tr) {
    if (tr.status !== 'เสร็จ' || String(tr.moveDate || '').slice(0, 7) !== month) return;
    var m = transferMeta_(tr), t0 = tnMap[String(tr.fromTenancyId)], tt = t0 ? tenants[String(t0.tenantId)] : null, dp = m.deposit || {};
    trItems.push({ date: String(tr.moveDate), fromRoom: String(tr.fromRoom), toRoom: String(tr.toRoom), tenant: tt ? String(tt.name || '') : '', charges: Math.round(billNum_((m.charges || {}).amountSatang)), depositDiff: Math.round(billNum_(dp.diffSatang)), depositMode: String(dp.mode || ''), refund: Math.round(billNum_(dp.refundSatang)) });
  });
  trItems.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  return { month: month, transfers: { items: trItems, count: trItems.length, note: 'การย้ายห้องที่ทำเสร็จในเดือนนี้ — ข้อมูลประกอบ (ไม่ใช่ย้ายเข้า/ย้ายออก ไม่มีรายรับในตัวเอง ค่าใช้จ่ายห้องเดิมไปอยู่ในบิลถัดไป)' }, moveOuts: { items: mo, sum: moSum, note: 'ใบย้ายออก (RO) ที่ออกแล้วในเดือนนี้ — ข้อมูลประกอบ ยอดเงินจริงอยู่ในรายงานเงินสดแล้ว' }, depositSummary: depositSummary, days: days, totalIn: tin, totalOut: tout, balance: bal, skippedCancelled: skipped, empty: items.length === 0, deposits: { items: dep, total: depTotal, note: 'เงินประกันรับ (ไม่นับเป็นรายรับ — ไม่รวมในยอดข้างบน)' },
    depositDeducted: { items: nc.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }), total: ncTotal, note: 'หักจากเงินประกัน (เป็นรายรับ แต่ไม่ใช่เงินสดเข้า — ไม่รวมในยอดเงินสดข้างบน)' },
    bookingFees: { items: bkf, total: bkfTotal, note: 'ค่าจองรับ (ไม่นับเป็นรายรับ — ไม่รวมในยอดข้างบน)' },
    bookingRefunds: { items: bkr, total: bkrTotal, note: 'คืนค่าจอง (ไม่นับเป็นรายจ่าย — ไม่รวมในยอดข้างบน) · ค่าจองที่ยึดลงรายรับอื่น ๆ แล้ว นับอยู่ในยอดข้างบน' } };
}

function billReportCash_(p) {
  var month = billReportMonth_(p && p.month), s = billReportSources_();
  var out = billReportCashCalc_(month, s.finance, s.payments, s.moveIns, s.bookings, s.tenancies);
  // ใบเสร็จของเดือนนี้ที่แถวรายรับถูกแก้/ลบนอกระบบ (ซิงก์จาก Apps Script รุ่นเก่า) → เตือน ไม่ปฏิเสธ
  var drift = billPayFinanceDriftCalc_(s.payments, s.finance, s.moveIns, billBookingRows_()).filter(function (d) { return d.payDate.slice(0, 7) === month; });
  out.financeDrift = drift;
  out.warnings = drift.length ? [billPayFinanceDriftText_(drift)] : [];
  out.head = billReportHead_(s.building);
  out.keepNote = 'เก็บเอกสารไว้ 5 ปี';
  return out;
}

/* ------------------------------------------------------------------ */
/*  แท็บ 4: ภาษี                                                         */
/* ------------------------------------------------------------------ */

/**
 * แบ่งยอด amount (สตางค์) ตามน้ำหนัก weights (สตางค์ ติดลบได้) แบบเศษเหลือมากสุด — รวมได้ amount พอดี · ฟังก์ชันบริสุทธิ์
 * น้ำหนักรวมต้อง > 0 (ไม่งั้นคืน null ให้ผู้เรียกจัดการ)
 */
function billReportAllocate_(amount, weights) {
  var total = 0, i;
  for (i = 0; i < weights.length; i++) total += weights[i];
  if (!(total > 0) || !weights.length) return null;
  var base = [], rem = [], used = 0;
  for (i = 0; i < weights.length; i++) {
    var num = amount * weights[i], b = Math.floor(num / total);
    base.push(b); rem.push(num - b * total); used += b;
  }
  var left = amount - used;          // 0 ≤ left < n
  var order = weights.map(function (w, k) { return k; }).sort(function (a, b) { return rem[b] - rem[a] || a - b; });
  for (i = 0; i < left; i++) base[order[i]] += 1;
  return base;
}

/** ป้ายภาษีของบรรทัดบิล → ชื่อกลุ่ม (ค่าห้อง=ยกเว้น VAT · เฟอร์ฯ=ค่าบริการ · น้ำ/ไฟ=ค่าสาธารณูปโภค ตาม spec 1a · ค่าบริการตาม taxTag ของรายการ) */
function billReportTagOf_(line, svcMap, tagOpts) {
  var key = String(line.key || ''), kind = String(line.kind || '');
  if (key === BILL_CREDIT_LINE_KEY || kind === 'credit') return BILL_RPT_CREDIT_GROUP;
  if (key === 'late') return BILL_RPT_LATE_GROUP;
  if (key === 'rent') return tagOpts[tagOpts.length - 1];
  if (key === 'furniture') return tagOpts[0];
  if (key === 'elec' || key === 'water') return tagOpts[1];
  var sv = billReportSvcOf_(key, svcMap);
  if (sv && sv.service && sv.service.taxTag && tagOpts.indexOf(sv.service.taxTag) >= 0) return sv.service.taxTag;
  return BILL_RPT_UNTAGGED;
}

/** แบ่งเงินที่รับ (ใบเสร็จที่ยืนยันแล้ว ตามวันที่รับเงิน) เข้ากลุ่มป้ายภาษี · ฟังก์ชันบริสุทธิ์ */
function billReportTaxCalc_(year, invRows, payRows, services, threshold, horgaReceipts, moveIns, bookings) {
  var tagOpts = fieldOptions_(SHEETS.BILL_SERVICES, 'taxTag'), exempt = tagOpts[tagOpts.length - 1];
  var svcMap = billReportServiceMap_(services), invById = {}, groups = [], months = [], mi;
  billReportIssued_(invRows).forEach(function (r) { invById[r.id] = r; });
  var addGroup = function (g) { if (groups.indexOf(g) < 0) groups.push(g); };
  for (mi = 0; mi < 12; mi++) months.push({ month: year + '-' + (mi < 9 ? '0' : '') + (mi + 1), groups: {}, total: 0 });
  var warnings = [], untagged = 0;
  var put = function (m, g, s) { if (!s) return; addGroup(g); months[m].groups[g] = (months[m].groups[g] || 0) + s; months[m].total += s; if (g === BILL_RPT_UNTAGGED) untagged += s; };
  payRows.forEach(function (pay) {
    if (pay.status !== 'ยืนยันแล้ว') return;
    var pd = String(pay.payDate || '');
    if (pd.slice(0, 4) !== year) return;
    var m = Number(pd.slice(5, 7)) - 1;
    if (!(m >= 0 && m < 12)) return;
    billPayAllocs_(pay).forEach(function (a) {
      var amt = Math.round(billNum_(a.satang)), inv = invById[a.invId];
      if (!amt) return;
      var lines = inv ? billInvParse_(inv.lines, []) : [], g = {}, order = [];
      if (!Array.isArray(lines)) lines = [];
      lines.forEach(function (l) {
        if (!l) return;
        var t = billReportTagOf_(l, svcMap, tagOpts);
        if (g[t] === undefined) { g[t] = 0; order.push(t); }
        g[t] += Math.round(billNum_(l.satang));
      });
      var w = order.map(function (t) { return g[t]; }), split = order.length ? billReportAllocate_(amt, w) : null;
      if (!split) { put(m, BILL_RPT_UNTAGGED, amt); return; }
      order.forEach(function (t, k) { put(m, t, split[k]); });
    });
    var cr = Math.round(billNum_(pay.creditAdded));
    if (cr) put(m, BILL_RPT_CREDIT_GROUP, cr);
  });
  // ใบแรกเข้า (เฟส 2c): RI ที่ออกแล้ว = รายได้ตามวันที่รับเงิน แบ่งตามบรรทัด (ค่าเช่า=ยกเว้น · เฟอร์ฯ · ค่าบริการตามป้าย · บรรทัดอื่น/ติดลบ = ไม่ระบุป้าย)
  // RD = เงินประกัน ไม่นับเป็นรายรับ → รวมเป็นยอดรายเดือนแยกให้ตรวจ (ใบที่ยกเลิกไม่นับ)
  var dep = { total: 0, months: [] }, bkr = { total: 0, months: [] }, bkf = { total: 0, months: [] };      // bkr = ค่าจองรับ (RB) · bkf = ค่าจองที่ยึด (ยกเลิกการจอง) — ไม่นับเข้ายอดรายได้/เกณฑ์ VAT รอนักบัญชีตัดสิน
  for (mi = 0; mi < 12; mi++) { dep.months.push(0); bkr.months.push(0); bkf.months.push(0); }
  (moveIns || []).forEach(function (mv) {
    if (mv.status !== 'ออกแล้ว') return;
    var pd = String(mv.payDate || '');
    if (pd.slice(0, 4) !== year) return;
    var m = Number(pd.slice(5, 7)) - 1;
    if (!(m >= 0 && m < 12)) return;
    if (mv.kind === 'RD') { var da = moveInRowDeposit_(mv); dep.total += da; dep.months[m] += da; return; }
    if (mv.kind === 'RB') { var ba = Math.round(billNum_(mv.amountSatang)); bkr.total += ba; bkr.months[m] += ba; return; }
    if (mv.kind !== 'RI') return;
    var mlines = billInvParse_(mv.lines, []);
    if (!Array.isArray(mlines)) mlines = [];
    mlines.forEach(function (l) {
      if (!l) return;
      var sat = Math.round(billNum_(l.satang));
      if (!sat || l.key === 'booking_deduct') return;      // ค่าเช่าที่หักจากค่าจองนับเต็ม (รายรับตอนออก RI) — ไม่เอาบรรทัดหักมาลบ
      var key = String(l.key || '').replace(/^svc:/, 'svc-');
      var t = l.taxTag && tagOpts.indexOf(l.taxTag) >= 0 ? l.taxTag : billReportTagOf_({ key: key }, svcMap, tagOpts);
      put(m, t, sat);
    });
  });
  (bookings || []).forEach(function (b) {
    var fa = Math.round(billNum_(b.forfeitSatang));
    var ca = String(b.status === 'ยกเลิก' ? (b.cancelledDate || (b.cancelledAt ? toIsoDate_(new Date(b.cancelledAt)) : '')) : b.settledDate || '').slice(0, 10);      // วันที่ไทย (เท่ากับวันที่แถวรายรับยึดค่าจอง)
    if ((b.status !== 'ยกเลิก' && !b.settledAt) || fa <= 0 || ca.slice(0, 4) !== year) return;
    var fm = Number(ca.slice(5, 7)) - 1;
    if (fm >= 0 && fm < 12) { bkf.total += fa; bkf.months[fm] += fa; }
  });
  // ใบเสร็จ Horga ตามวันที่ในใบ: RC ที่ไม่ยกเลิก = รายได้ (กลุ่มแยก นับเข้าเกณฑ์) · RD ไม่นับ · RI/RO/RB ไม่นับ แต่แสดงยอดแยกให้ตรวจ
  var exc = { total: 0, byPrefix: {}, months: [] };
  for (mi = 0; mi < 12; mi++) exc.months.push(0);
  (horgaReceipts || []).forEach(function (h) {
    if (String(h.date || '').slice(0, 4) !== year || horgaDisplayStatus_('receipt', h) === 'ยกเลิก') return;
    var m = Number(String(h.date).slice(5, 7)) - 1, amt = Math.round(billNum_(h.netSatang)), pre = String(h.prefix || '');
    if (!(m >= 0 && m < 12) || !amt || pre === 'RD') return;
    if (pre === 'RC') {
      // แบ่งยอดตามรายการในใบ: ค่าเช่าห้อง = ยกเว้น (กลุ่มแยก ไม่นับ) · เฟอร์ฯ/ไฟ/น้ำ = ป้ายเดียวกับระบบใหม่ · รายการอื่นที่ไม่รู้จัก = นับไว้ก่อน (กลุ่ม Horga)
      var hl = billInvParse_(h.lines, []), hg = {}, ho = [];
      if (!Array.isArray(hl)) hl = [];
      hl.forEach(function (l) {
        if (!l) return;
        var hk = HORGA_LINE_KEYS[l.label], t = hk === 'rent' ? BILL_RPT_HORGA_RENT_GROUP : hk ? billReportTagOf_({ key: hk }, svcMap, tagOpts) : BILL_RPT_HORGA_GROUP;
        if (hg[t] === undefined) { hg[t] = 0; ho.push(t); }
        hg[t] += Math.round(billNum_(l.satang));
      });
      var hw = ho.map(function (t) { return hg[t]; }), hs = ho.length ? billReportAllocate_(amt, hw) : null;
      if (!hs) { put(m, BILL_RPT_HORGA_GROUP, amt); return; }
      ho.forEach(function (t, k) { put(m, t, hs[k]); });
      return;
    }
    exc.total += amt; exc.months[m] += amt; exc.byPrefix[pre] = (exc.byPrefix[pre] || 0) + amt;
  });
  // ใบย้ายออกของระบบใหม่ (RO ที่ออกแล้ว) — จัดกลุ่มเดียวกับ RO จาก Horga: ไม่นับเข้าเกณฑ์ VAT แสดงยอดแยกให้ตรวจกับนักบัญชี
  (moveIns || []).forEach(function (mv) {
    if (mv.kind !== 'RO' || mv.status !== 'ออกแล้ว' || String(mv.payDate || '').slice(0, 4) !== year) return;
    var m = Number(String(mv.payDate).slice(5, 7)) - 1, amt = Math.round(billNum_(mv.amountSatang));
    if (!(m >= 0 && m < 12) || !amt) return;
    exc.total += amt; exc.months[m] += amt; exc.byPrefix.RO = (exc.byPrefix.RO || 0) + amt;
  });
  var rank = function (g) { var i = tagOpts.indexOf(g); return i >= 0 ? i : g === BILL_RPT_HORGA_RENT_GROUP ? 8 : g === BILL_RPT_HORGA_GROUP ? 9 : g === BILL_RPT_LATE_GROUP ? 10 : g === BILL_RPT_CREDIT_GROUP ? 11 : 12; };
  groups.sort(function (a, b) { return rank(a) - rank(b); });
  var counted = function (g) { return (tagOpts.indexOf(g) >= 0 && g !== exempt) || g === BILL_RPT_CREDIT_GROUP || g === BILL_RPT_HORGA_GROUP; };      // นับเข้าเกณฑ์ VAT = ป้ายที่ไม่ใช่ "ยกเว้น VAT" + เครดิตรับล่วงหน้า (นับไว้ก่อนเพื่อความปลอดภัย)
  months.forEach(function (mo) { mo.vat = 0; groups.forEach(function (g) { if (counted(g)) mo.vat += mo.groups[g] || 0; }); });
  var sum = function (from, to) {
    var r = { groups: {}, total: 0, vat: 0 };
    for (var i = from; i <= to; i++) {
      groups.forEach(function (g) { r.groups[g] = (r.groups[g] || 0) + (months[i].groups[g] || 0); });
      r.total += months[i].total; r.vat += months[i].vat;
    }
    return r;
  };
  var half = sum(0, 5), full = sum(0, 11);
  var thrSatang = Math.round(billNum_(threshold) * 100), pct = thrSatang > 0 ? full.vat / thrSatang : 0;
  if (untagged) warnings.push('มียอดที่ไม่มีป้ายภาษี (' + billMoneyText_(untagged) + ' บาท) รวมไว้ในกลุ่ม "' + BILL_RPT_UNTAGGED + '" (รายการเพิ่มเอง ส่วนลดที่เพิ่มเอง ยอดค้างยกมา และบิลที่หาไม่พบ) — ตรวจรายการในบิลก่อนส่งนักบัญชี');
  return {
    year: year, groups: groups, months: months, half: half, full: full, countedGroups: groups.filter(counted),
    vat: { counted: full.vat, thresholdSatang: thrSatang, pct: pct, level: thrSatang > 0 && pct >= 1 ? 'over' : thrSatang > 0 && pct >= 0.8 ? 'warn' : 'ok',
      message: thrSatang > 0 && pct >= 1 ? 'ยอดนับเข้าเกณฑ์เกินแล้ว — ต้องจด VAT ภายใน 30 วันนับจากวันที่เกิน' : '' },
    horgaExcluded: exc, depositReceived: dep, bookingReceived: bkr, bookingForfeit: bkf, warnings: warnings, empty: full.total === 0 && exc.total === 0 && dep.total === 0 && bkr.total === 0 && bkf.total === 0
  };
}

function billReportTax_(p) {
  var year = billReportYear_(p && p.year), s = billReportSources_();
  var out = billReportTaxCalc_(year, s.invoices, s.payments, s.services, s.building.bill_vat_threshold, s.horgaReceipts, s.moveIns, s.bookings);
  out.head = billReportHead_(s.building);
  out.disclaimer = 'ตัวเลขเพื่อเตรียมให้นักบัญชี ไม่ใช่คำแนะนำภาษี';
  out.notes = ['ใบเสร็จ RC จากประวัติ Horga นับเป็นรายได้ตามวันที่ในใบ (ใบที่ยกเลิกไม่นับ) แบ่งตามรายการในใบ — ค่าเช่าห้อง (ยกเว้น VAT) แสดงแยกและไม่นับเข้าเกณฑ์ VAT · รายการอื่นนับ · RD (เงินประกัน) ไม่นับ · RI/RO/RB ไม่นับ แสดงยอดแยกไว้ให้ตรวจกับนักบัญชี','เงินรับล่วงหน้า (เครดิต) นับเข้าเกณฑ์ VAT ไว้ก่อนเพื่อความปลอดภัย', 'ค่าปรับชำระล่าช้าไม่นับเข้าเกณฑ์ VAT — ให้นักบัญชียืนยัน', 'ใบเสร็จแรกเข้า (RI) นับเป็นรายได้ตามวันที่รับเงิน แบ่งตามรายการในใบ · เงินประกัน (RD) ไม่นับเป็นรายรับ แสดงยอดแยกไว้ในหัวข้อ "เงินประกันรับ" (ยึด/หักตอนย้ายออกจึงนับเป็นรายได้ — เฟส 2e)', 'ค่าจองห้อง (RB) ไม่นับเป็นรายรับ แสดงยอดแยกไว้ · ค่าจองที่ยึดตอนยกเลิกการจองเป็นรายรับอื่น ๆ (อยู่ในรายงานเงินสด) แต่ไม่นับเข้าเกณฑ์ VAT ในหน้านี้ — แสดงยอดแยกให้ตรวจกับนักบัญชี'];
  return out;
}
