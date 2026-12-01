/**
 * BillCalc.gs — สูตรกลางของระบบบิล (ฟังก์ชันล้วน ไม่อ่าน/เขียนตาราง)
 * ค่าน้ำ-ค่าไฟ · ค่าปรับ · แบ่งรายการย่อย · ปัดเศษ
 * เงินคิดเป็นสตางค์จำนวนเต็มเสมอ · ตัวเลขธุรกิจรับจากพารามิเตอร์เท่านั้น ไม่ฝังในโค้ด
 */

var BILL_UTIL_METHODS = ['ไม่เก็บ', 'เหมาจ่ายรายเดือน', 'เหมาจ่ายรายหัว', 'คิดตามจริง',
  'คิดตามจริง (ขั้นต่ำเป็นจำนวนเงิน)', 'คิดตามจริง (ขั้นต่ำเป็นยูนิต)',
  'คิดตามจริง (บวกส่วนต่างจากราคาขั้นต่ำ)', 'คิดตามจริง (แบบขั้นบันได)', 'อ้างอิงตามใบแจ้งหนี้'];
var BILL_LATE_MODES = ['ดอกเบี้ยผิดนัด', 'รายวัน', 'ขั้นบันได', 'ปิด'];
var BILL_ROUND_MODES = ['ปัดยอดรวมขึ้นเป็นบาทเต็ม', 'ไม่ปัด', 'ปัดทุกรายการขึ้น'];

/** ตัวเลขจากข้อความ/ตัวเลข ("2,600" → 2600) · ไม่ใช่ตัวเลข → 0 */
function billNum_(v) {
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  var n = Number(String(v === null || v === undefined ? '' : v).replace(/,/g, '').replace(/^\s+|\s+$/g, ''));
  return isFinite(n) ? n : 0;
}

/** ตัดเศษลอยตัวจากทศนิยม (เช่น 933.9999999) ก่อนปัดขึ้น/ลง */
function billClean_(x) { return Math.round(x * 1e6) / 1e6; }

/** บาท → สตางค์ (ปัดเศษสตางค์ขึ้น) */
function bahtToSatang_(v) { return Math.ceil(billClean_(billNum_(v) * 100)); }
function satangToBaht_(s) { return Math.round(billNum_(s)) / 100; }

/** ราคาต่อหน่วย (บาท) → สตางค์ต่อหน่วย */
function billRateSatang_(rate) { return Math.round(billClean_(billNum_(rate) * 100)); }

/** สตางค์ → ข้อความบาท "1,234.50" */
function billMoneyText_(satang) {
  var s = (Math.round(satang) / 100).toFixed(2).split('.');
  return s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + s[1];
}

/** จำนวนหน่วยเป็นข้อความ */
function billUnitsText_(u) { return String(billClean_(u)); }

/** ปัดเศษสตางค์ขึ้น (ตัดเศษลอยตัวก่อน) */
function billCeil_(x) { return Math.ceil(billClean_(x)); }

function billHas_(v) { return v !== null && v !== undefined && v !== ''; }

/**
 * ค่าน้ำ/ค่าไฟ → {satang, incomplete, text}
 * cfg (หน่วยบาท) = {rate, flat, perHead, minAmount, minUnits, minFlat, tiers:[{from,to|null,rate?,flat?}], billRate}
 */
function billUtilityCharge_(method, cfg, units, persons) {
  cfg = cfg || {};
  var u = Math.max(0, billNum_(units));
  var rate = billRateSatang_(cfg.rate);
  var out = { satang: 0, incomplete: false, text: '' };
  var uTxt = billUnitsText_(u);
  var rTxt = billMoneyText_(rate);
  var real = billCeil_(rate * u);
  var i;

  if (BILL_UTIL_METHODS.indexOf(method) < 0) {
    out.incomplete = true;
    out.text = 'ไม่รู้จักวิธีคิด: ' + method;
    return out;
  }
  if (method === 'เหมาจ่ายรายเดือน') {
    out.satang = bahtToSatang_(cfg.flat);
    out.text = 'เหมาจ่ายรายเดือน ' + billMoneyText_(out.satang) + ' บาท';
  } else if (method === 'เหมาจ่ายรายหัว') {
    var p = Math.max(0, billNum_(persons)), ph = bahtToSatang_(cfg.perHead);
    out.satang = billCeil_(ph * p);
    out.text = billMoneyText_(ph) + ' บาท × ' + billUnitsText_(p) + ' คน = ' + billMoneyText_(out.satang) + ' บาท';
  } else if (method === 'คิดตามจริง') {
    out.satang = real;
    out.text = rTxt + ' บาท × ' + uTxt + ' หน่วย = ' + billMoneyText_(out.satang) + ' บาท';
  } else if (method === 'คิดตามจริง (ขั้นต่ำเป็นจำนวนเงิน)') {
    var minAmt = bahtToSatang_(cfg.minAmount);
    out.satang = Math.max(real, minAmt);
    out.text = rTxt + ' บาท × ' + uTxt + ' หน่วย = ' + billMoneyText_(real) + ' บาท' +
      (real < minAmt ? ' (ต่ำกว่าขั้นต่ำ ' + billMoneyText_(minAmt) + ' บาท) คิด ' : ' (ไม่ต่ำกว่าขั้นต่ำ) คิด ') +
      billMoneyText_(out.satang) + ' บาท';
  } else if (method === 'คิดตามจริง (ขั้นต่ำเป็นยูนิต)') {
    var minU = billNum_(cfg.minUnits), minF = bahtToSatang_(cfg.minFlat);
    if (u <= minU) {
      out.satang = minF;
      out.text = uTxt + ' หน่วย ไม่เกิน ' + billUnitsText_(minU) + ' หน่วย เหมา ' + billMoneyText_(minF) + ' บาท';
    } else {
      out.satang = real;
      out.text = rTxt + ' บาท × ' + uTxt + ' หน่วย = ' + billMoneyText_(real) + ' บาท';
    }
  } else if (method === 'คิดตามจริง (บวกส่วนต่างจากราคาขั้นต่ำ)') {
    var minU2 = billNum_(cfg.minUnits), minF2 = bahtToSatang_(cfg.minFlat);
    if (u <= minU2) {
      out.satang = minF2;
      out.text = uTxt + ' หน่วย ไม่เกิน ' + billUnitsText_(minU2) + ' หน่วย เหมา ' + billMoneyText_(minF2) + ' บาท';
    } else {
      out.satang = minF2 + billCeil_(rate * (u - minU2));
      out.text = 'เหมา ' + billMoneyText_(minF2) + ' บาท + (' + rTxt + ' บาท × ' + billUnitsText_(u - minU2) +
        ' หน่วยที่เกิน) = ' + billMoneyText_(out.satang) + ' บาท';
    }
  } else if (method === 'คิดตามจริง (แบบขั้นบันได)') {
    var tiers = cfg.tiers || [], parts = [], sum = 0;
    for (i = 0; i < tiers.length; i++) {
      var t = tiers[i], lower = billNum_(t.from) - 1;
      if (u <= lower) continue;
      if (billHas_(t.flat)) {
        var f = bahtToSatang_(t.flat);
        sum += f;
        parts.push('เหมา ' + billMoneyText_(f));
      } else {
        var inTier = (billHas_(t.to) ? Math.min(u, billNum_(t.to)) : u) - lower;
        if (inTier <= 0) continue;
        var tr = billRateSatang_(t.rate), amt = billCeil_(tr * inTier);
        sum += amt;
        parts.push(billMoneyText_(tr) + ' × ' + billUnitsText_(inTier) + ' = ' + billMoneyText_(amt));
      }
    }
    out.satang = sum;
    out.text = parts.length ? parts.join(' + ') + ' = ' + billMoneyText_(sum) + ' บาท'
      : 'ไม่มีช่วงที่ตรงกับ ' + uTxt + ' หน่วย = 0.00 บาท';
  } else if (method === 'อ้างอิงตามใบแจ้งหนี้') {
    if (!(billNum_(cfg.billRate) > 0)) {
      out.incomplete = true;
      out.text = 'ยังไม่มีบิลจริงของเดือนนี้ — กรอกยอดบิลการไฟฟ้า/การประปาก่อน';
    } else {
      var brs = billRateSatang_(cfg.billRate);
      out.satang = billCeil_(brs * u);
      out.text = billMoneyText_(brs) + ' บาท (จากบิลจริง) × ' + uTxt + ' หน่วย = ' + billMoneyText_(out.satang) + ' บาท';
    }
  } else if (method === 'ไม่เก็บ') {
    out.text = 'ไม่เก็บ = 0.00 บาท';
  } else {
    out.incomplete = true;
    out.text = 'ไม่รู้จักวิธีคิด: ' + method;
  }
  return out;
}

/** ราคาต่อหน่วยจากบิลจริง = ผลรวมยอดบิล ÷ ผลรวมหน่วย ปัดขึ้น 2 ตำแหน่ง · ไม่มีบิล/หน่วย 0 → null */
function billRateFromBills_(bills) {
  var tot = 0, units = 0, i;
  bills = bills || [];
  for (i = 0; i < bills.length; i++) {
    tot += bahtToSatang_(bills[i].total);
    units += billNum_(bills[i].units);
  }
  if (!(units > 0) || !(tot > 0)) return null;
  return Math.ceil(billClean_(tot / units)) / 100;
}

/**
 * ค่าปรับ (สตางค์) · cfg = {interest, daily, cap, tiers:[{from,to|null,daily?,flat?}]}
 * overdueSatang = ยอดค้าง · daysLate = วันที่เลยกำหนด · daysInMonth = วันในเดือนของบิล
 */
function billLateFee_(mode, cfg, overdueSatang, daysLate, daysInMonth) {
  cfg = cfg || {};
  if (BILL_LATE_MODES.indexOf(mode) < 0) throw new Error('ไม่รู้จักแบบค่าปรับ: ' + mode);
  var days = Math.floor(billNum_(daysLate));
  if (days <= 0) return 0;
  var i;
  if (mode === 'ดอกเบี้ยผิดนัด') {
    var overdue = Math.max(0, Math.round(billNum_(overdueSatang)));
    return Math.ceil(billClean_(overdue * billNum_(cfg.interest) / 100 * days / 365));
  }
  if (mode === 'รายวัน') {
    var daily = bahtToSatang_(cfg.daily);
    var cap = bahtToSatang_(cfg.cap);
    if (cap <= 0) {
      var dim = Math.floor(billNum_(daysInMonth));
      if (!(dim >= 1)) throw new Error('ค่าปรับรายวัน: ไม่ได้ตั้งเพดาน จึงต้องระบุจำนวนวันในเดือนของบิลเพื่อคิดเพดาน');
      cap = dim * daily;
    }
    return Math.min(days * daily, cap);
  }
  if (mode === 'ขั้นบันได') {
    var tiers = cfg.tiers || [], sum = 0;
    for (i = 0; i < tiers.length; i++) {
      var t = tiers[i], from = billNum_(t.from);
      if (days < from) continue;
      if (billHas_(t.flat)) {
        sum += bahtToSatang_(t.flat);
      } else {
        var n = (billHas_(t.to) ? Math.min(days, billNum_(t.to)) : days) - (from - 1);
        if (n > 0) sum += n * bahtToSatang_(t.daily);
      }
    }
    return sum;
  }
  return 0;
}

/** แบ่งยอดรวม (สตางค์) ให้รายการย่อยตามสัดส่วนจำนวนเงิน · เศษให้ตัวสุดท้าย */
function billSplitParts_(parts, amountSatang) {
  parts = parts || [];
  var total = Math.round(billNum_(amountSatang)), weights = [], sum = 0, i;
  for (i = 0; i < parts.length; i++) { weights.push(bahtToSatang_(parts[i].amount)); sum += weights[i]; }
  var out = [], used = 0;
  for (i = 0; i < parts.length; i++) {
    if (i === parts.length - 1) { out.push(total - used); break; }
    var share = sum > 0 ? Math.floor(total * weights[i] / sum) : 0;
    out.push(share);
    used += share;
  }
  return out;
}

/** ปัดเศษบิล → {lines, total, adjust} (สตางค์) · adjust = ส่วนที่บวกเพิ่มจากการปัด */
function billRoundBill_(lineSatangs, mode) {
  if (BILL_ROUND_MODES.indexOf(mode) < 0) throw new Error('ไม่รู้จักแบบปัดเศษ: ' + mode);
  var src = lineSatangs || [], lines = [], sum = 0, i;
  for (i = 0; i < src.length; i++) { lines.push(Math.round(billNum_(src[i]))); sum += lines[i]; }
  if (mode === 'ปัดยอดรวมขึ้นเป็นบาทเต็ม') {
    var total = Math.ceil(sum / 100) * 100;
    return { lines: lines, total: total, adjust: total - sum };
  }
  if (mode === 'ปัดทุกรายการขึ้น') {
    var up = [], t = 0;
    for (i = 0; i < lines.length; i++) { up.push(Math.ceil(lines[i] / 100) * 100); t += up[i]; }
    return { lines: up, total: t, adjust: t - sum };
  }
  return { lines: lines, total: sum, adjust: 0 };
}
