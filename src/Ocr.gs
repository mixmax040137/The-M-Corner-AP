/**
 * Ocr.gs — อ่านข้อความจากรูปที่แนบเข้ามา แล้วเดาค่าลงฟอร์มให้
 *
 * วิธีทำงาน: ส่งรูปเข้า Google Drive แบบสั่งให้แปลงเป็นเอกสาร (convert=true)
 * พร้อมเปิดโหมดอ่านตัวอักษร (ocr=true) — เป็นตัวอ่านตัวเดียวกับที่ Google Docs ใช้
 * อ่านข้อความออกมาแล้วลบไฟล์ชั่วคราวทิ้งทันที
 *
 * ⚠️ ค่าที่ได้เป็นแค่ "ข้อเสนอ" หน้าเว็บต้องให้ผู้ใช้ตรวจและแก้ได้เสมอ
 *    ตัวอ่านพลาดได้ โดยเฉพาะลายมือและรูปเอียง
 */

var OCR_ENDPOINT = 'https://www.googleapis.com/upload/drive/v2/files';

/**
 * @param {{dataUrl:string, fileId:string, mimeType:string, context:string}} p
 * @return {{text:string, lines:string[], guess:Object, engine:string}}
 */
function ocrRead_(p) {
  p = p || {};
  if (String(getSetting_('ocr_enabled', 'เปิด')).indexOf('เปิด') !== 0) {
    throw new Error('การอ่านข้อความจากรูปถูกปิดอยู่ — เปิดได้ในหน้าตั้งค่า');
  }

  var blob = ocrBlob_(p);
  if (!blob) throw new Error('ไม่พบรูปที่จะอ่าน');

  var mime = blob.getContentType() || '';
  if (!/^image\/|pdf$/.test(mime)) {
    throw new Error('อ่านได้เฉพาะไฟล์รูปภาพหรือ PDF เท่านั้น');
  }

  var text = ocrExtractText_(blob);
  var lines = ocrLines_(text);
  return {
    text: text,
    lines: lines,
    guess: ocrGuess_(lines, String(p.context || '')),
    engine: 'Google Drive OCR'
  };
}

/** หารูปจาก dataUrl ที่หน้าเว็บส่งมา หรือจากไฟล์ที่อัปโหลดไปแล้ว */
function ocrBlob_(p) {
  if (p.dataUrl) {
    var raw = String(p.dataUrl);
    var base64 = raw.indexOf(',') >= 0 ? raw.split(',')[1] : raw;
    var mime = p.mimeType || (raw.match(/^data:([^;,]+)/) || [])[1] || 'image/jpeg';
    return Utilities.newBlob(Utilities.base64Decode(base64), mime, 'ocr-temp');
  }
  if (p.fileId) {
    return appFileById_(p.fileId).getBlob();   // เฉพาะไฟล์แนบของระบบ ไม่ใช่ไฟล์ไหนก็ได้ใน Drive
  }
  return null;
}

/**
 * เรียก Drive REST v2 ตรง ๆ ด้วย UrlFetchApp
 * ทำแบบนี้เพื่อไม่ต้องเปิดบริการเสริม Drive API ในหน้า Apps Script ให้ยุ่งยาก
 */
function ocrExtractText_(blob) {
  var lang = String(getSetting_('ocr_language', 'th') || 'th').slice(0, 5);
  var token = ScriptApp.getOAuthToken();
  var url = OCR_ENDPOINT + '?uploadType=media&convert=true&ocr=true&ocrLanguage=' +
            encodeURIComponent(lang);

  var res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: blob.getContentType(),
    payload: blob.getBytes(),
    headers: { Authorization: 'Bearer ' + token },
    muteHttpExceptions: true
  });

  if (res.getResponseCode() >= 300) {
    throw new Error('อ่านรูปไม่สำเร็จ (' + res.getResponseCode() + ') — ลองใหม่อีกครั้ง');
  }

  var meta = JSON.parse(res.getContentText());
  var tempId = meta.id;
  try {
    var exportUrl = (meta.exportLinks && meta.exportLinks['text/plain']) ||
      'https://www.googleapis.com/drive/v2/files/' + tempId + '/export?mimeType=text/plain';
    var txt = UrlFetchApp.fetch(exportUrl, {
      headers: { Authorization: 'Bearer ' + token },
      muteHttpExceptions: true
    });
    return txt.getResponseCode() < 300 ? txt.getContentText() : '';
  } finally {
    // ลบไฟล์ชั่วคราวเสมอ ไม่ให้ Drive รก แม้ขั้นตอนก่อนหน้าจะพัง
    try { DriveApp.getFileById(tempId).setTrashed(true); } catch (e) { /* ลบไม่ได้ก็ปล่อย */ }
  }
}

/* ------------------------------------------------------------------ */
/*  แปลงข้อความดิบเป็นค่าที่กรอกฟอร์มได้                                */
/* ------------------------------------------------------------------ */

function ocrLines_(text) {
  return String(text || '')
    .replace(/\r/g, '\n')
    .split('\n')
    .map(function (l) { return l.replace(/\s+/g, ' ').trim(); })
    .filter(function (l) { return l.length > 0; });
}

/** เลขไทย ๐-๙ → 0-9 */
function thaiDigits_(s) {
  return String(s || '').replace(/[๐-๙]/g, function (c) {
    return String('๐๑๒๓๔๕๖๗๘๙'.indexOf(c));
  });
}

var EN_MONTHS = {
  'jan': 1, 'feb': 2, 'mar': 3, 'apr': 4, 'may': 5, 'jun': 6,
  'jul': 7, 'aug': 8, 'sep': 9, 'sept': 9, 'oct': 10, 'nov': 11, 'dec': 12
};

var TH_MONTHS = {
  'ม.ค': 1, 'มกราคม': 1, 'ก.พ': 2, 'กุมภาพันธ์': 2, 'มี.ค': 3, 'มีนาคม': 3,
  'เม.ย': 4, 'เมษายน': 4, 'พ.ค': 5, 'พฤษภาคม': 5, 'มิ.ย': 6, 'มิถุนายน': 6,
  'ก.ค': 7, 'กรกฎาคม': 7, 'ส.ค': 8, 'สิงหาคม': 8, 'ก.ย': 9, 'กันยายน': 9,
  'ต.ค': 10, 'ตุลาคม': 10, 'พ.ย': 11, 'พฤศจิกายน': 11, 'ธ.ค': 12, 'ธันวาคม': 12
};

/** คำที่มักอยู่ข้างหน้ายอดเงินจริง ๆ ในสลิป/ใบเสร็จ */
var AMOUNT_HINTS = /(จำนวนเงิน|ยอดเงิน|ยอดรวม|รวมทั้งสิ้น|รวมเงิน|รวม|สุทธิ|ราคา|total|amount|grand\s*total|net)/i;

/** คำที่บอกว่าเลขบรรทัดนั้นไม่ใช่ยอดเงิน
 *  ค่าธรรมเนียม/คงเหลือ: สลิปโอนเงินมีบรรทัด "ค่าธรรมเนียม 0.00 บาท" และบางธนาคารโชว์ยอดเงินคงเหลือในบัญชี */
var AMOUNT_SKIP = /(เลขที่|อ้างอิง|ref|no\.|บัญชี|โทร|tel|รหัส|barcode|เวลา|time|vat|ภาษี|ค่าธรรมเนียม|fee|คงเหลือ|balance|available|ใช้ได้)/i;

/** สลิปโอนเงิน/จ่ายบิลจากแอปธนาคาร */
var SLIP_HINTS = /(โอนเงินสำเร็จ|ทำรายการสำเร็จ|จ่ายบิลสำเร็จ|ชำระเงินสำเร็จ|เติมเงินสำเร็จ|transfer\s*success|successful|รายการสำเร็จ|e-?slip|พร้อมเพย์|promptpay)/i;

/** ธนาคาร — ชื่อที่พบในสลิป → ชื่อย่อที่จดลงหมายเหตุ */
var SLIP_BANKS = [
  [/กสิกร|k\s*plus|kbank|kasikorn|make\s*by\s*kbank/i, 'กสิกรไทย'],
  [/ไทยพาณิชย์|scb\s*easy|\bscb\b|siam\s*commercial/i, 'ไทยพาณิชย์'],
  [/กรุงไทย|krungthai|\bktb\b|เป๋าตัง|paotang/i, 'กรุงไทย'],
  [/กรุงเทพ|bangkok\s*bank|bualuang|\bbbl\b/i, 'กรุงเทพ'],
  [/กรุงศรี|krungsri|\bbay\b|kma/i, 'กรุงศรี'],
  [/ทหารไทยธนชาต|\bttb\b|tmbthanachart/i, 'ทีทีบี'],
  [/ออมสิน|\bgsb\b|mymo/i, 'ออมสิน'],
  [/ธ\.?ก\.?ส|baac/i, 'ธ.ก.ส.'],
  [/ยูโอบี|\buob\b/i, 'ยูโอบี'],
  [/ซีไอเอ็มบี|\bcimb\b/i, 'ซีไอเอ็มบี'],
  [/เกียรตินาคิน|\bkkp\b/i, 'เกียรตินาคินภัทร'],
  [/แลนด์\s*แอนด์\s*เฮ้าส์|lh\s*bank/i, 'แลนด์ แอนด์ เฮ้าส์'],
  [/อาคารสงเคราะห์|\bghb\b/i, 'อาคารสงเคราะห์'],
  [/true\s*money|ทรูมันนี่/i, 'TrueMoney']
];

/** หมวดรายรับ-รายจ่ายที่เดาได้จากคำในสลิป/ใบแจ้งหนี้ (ชื่อต้องตรงกับตัวเลือกใน SCHEMA ชีต Finance) */
var FINANCE_KIND_HINTS = [
  [/การไฟฟ้า|ค่าไฟ|\bpea\b|\bmea\b|electricity/i, 'ค่าไฟฟ้า'],
  [/ประปา|ค่าน้ำ|\bpwa\b|\bmwa\b|waterworks/i, 'ค่าน้ำประปา'],
  [/อินเทอร์เน็ต|อินเตอร์เน็ต|internet|ไฟเบอร์|fiber|fibre|3bb|true\s*online|ais\s*fibre|\bnt\b|โทรคมนาคม/i, 'ค่าอินเทอร์เน็ต'],
  [/ขยะ|garbage/i, 'ค่าเก็บขยะ'],
  [/ภาษีที่ดิน|สิ่งปลูกสร้าง/i, 'ภาษีที่ดินและสิ่งปลูกสร้าง'],
  [/ประกันภัย|insurance/i, 'ค่าประกันภัยอาคาร'],
  [/ค่าเช่า|\brent\b/i, 'รายรับค่าเช่า']
];

/** ดึงตัวเลขเงินทั้งหมดในบรรทัด */
function ocrAmountsIn_(line) {
  return ocrAmountHits_(line).map(function (h) { return h.n; });
}

/**
 * ตัวเลขเงินในบรรทัด พร้อมลักษณะที่บอกว่า "น่าจะเป็นยอดเงินจริง" แค่ไหน
 * @return {{n:number, cur:boolean, dec:boolean, long:boolean}[]}
 *   cur  มี บาท / ฿ / THB ต่อท้าย     dec  มีทศนิยมหรือจุลภาค (1,500.00)
 *   long เลขติดกันยาว ๆ ไม่มีจุลภาค (มักเป็นเลขบัญชี/เลขอ้างอิง ไม่ใช่เงิน)
 */
function ocrAmountHits_(line) {
  var s = thaiDigits_(line);
  var out = [];
  var re = /(?:^|[^\d.,])(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+\.\d{2}|\d{3,})(?![\d.,]*%)(\s*(?:บาท|฿|thb|baht))?/gi;
  var m;
  while ((m = re.exec(s)) !== null) {
    var raw = m[1];
    var n = Number(raw.replace(/,/g, ''));
    if (!isFinite(n) || n <= 0) continue;
    out.push({ n: n, cur: !!m[2], dec: /[.,]/.test(raw), long: /^\d{9,}$/.test(raw) });
  }
  return out;
}

/** เดาวันที่จากข้อความ คืนรูปแบบ YYYY-MM-DD */
function ocrGuessDate_(lines) {
  var joined = thaiDigits_(lines.join(' \n '));

  // 1 ก.ย. 2569  /  1 กันยายน 2569
  var keys = Object.keys(TH_MONTHS).sort(function (a, b) { return b.length - a.length; });
  for (var i = 0; i < keys.length; i++) {
    var key = keys[i].replace(/\./g, '\\.');
    var re = new RegExp('(\\d{1,2})\\s*' + key + '\\.?\\s*(\\d{2,4})');
    var m = joined.match(re);
    if (m) {
      var y = ocrNormYear_(Number(m[2]));
      return ocrIso_(y, TH_MONTHS[keys[i]], Number(m[1]));
    }
  }

  // 18 Oct 2024 · 18 Oct 24 · 18-Oct-2024 (สลิปภาษาอังกฤษ)
  var me = joined.match(/(?:^|[^\d])(\d{1,2})[\s\-]*(jan|feb|mar|apr|may|jun|jul|aug|sept|sep|oct|nov|dec)[a-z]*\.?[\s,\-]*(\d{2,4})(?![\d])/i);
  if (me) return ocrIso_(ocrNormYear_(Number(me[3])), EN_MONTHS[me[2].toLowerCase()], Number(me[1]));

  // 2026-09-01 — ต้องเช็คก่อนแบบ วัน/เดือน/ปี ไม่งั้น 2026-03-10 จะถูกอ่านเป็น 26-03-10
  var m3 = joined.match(/(?:^|[^\d])(\d{4})-(\d{1,2})-(\d{1,2})(?![\d])/);
  if (m3) return ocrIso_(Number(m3[1]), Number(m3[2]), Number(m3[3]));

  // 01/09/2569 · 01-09-2026 · 1.9.26
  var m2 = joined.match(/(?:^|[^\d])(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})(?![\d])/);
  if (m2) {
    var d = Number(m2[1]), mo = Number(m2[2]);
    if (mo > 12 && d <= 12) { var t = d; d = mo; mo = t; }   // เผื่อสลิปฝรั่งเขียน MM/DD
    if (d <= 31 && mo <= 12) return ocrIso_(ocrNormYear_(Number(m2[3])), mo, d);
  }

  return '';
}

/** พ.ศ. → ค.ศ. และปีสองหลัก → สี่หลัก */
function ocrNormYear_(y) {
  if (y > 2400) return y - 543;          // 2569 = พ.ศ. เต็ม → 2026
  if (y >= 1000) return y;               // 2026 = ค.ศ. อยู่แล้ว
  if (y >= 60) return 2500 + y - 543;    // 69 = พ.ศ. สองหลัก → 2026
  return 2000 + y;                       // 26 = ค.ศ. สองหลัก → 2026
}

function ocrIso_(y, m, d) {
  if (!y || !m || !d || m < 1 || m > 12 || d < 1 || d > 31) return '';
  return y + '-' + ('0' + m).slice(-2) + '-' + ('0' + d).slice(-2);
}

/**
 * เดายอดเงิน — ให้คะแนนตัวเลขแต่ละตัว แล้วเอาตัวคะแนนสูงสุด (เท่ากันเอาค่ามากกว่า เพราะยอดรวมมักใหญ่สุด)
 *   +3 อยู่บรรทัดที่มีคำใบ้ (จำนวนเงิน ยอดรวม รวมทั้งสิ้น …) หรืออยู่บรรทัดถัดจากคำใบ้ที่ไม่มีตัวเลข
 *      (สลิปหลายธนาคารเขียน "จำนวน:" บรรทัดหนึ่ง แล้วยอดเงินอยู่บรรทัดถัดไป)
 *   +3 มี "บาท / ฿ / THB" ต่อท้าย    +1 มีทศนิยม/จุลภาค
 *   −4 อยู่บรรทัดวันที่ (ปี 2567 ไม่ใช่เงิน)   ตัดทิ้ง: เลขยาวติดกันไม่มีจุลภาค (เลขบัญชี/อ้างอิง)
 */
function ocrGuessAmount_(lines) {
  var best = null;
  var hintPending = false;

  lines.forEach(function (line) {
    if (AMOUNT_SKIP.test(line)) { hintPending = false; return; }
    var hits = ocrAmountHits_(line).filter(function (h) { return !h.long; });
    var hinted = AMOUNT_HINTS.test(line) || /^(จำนวน|amount)(?![ก-๙a-z])/i.test(line);
    var fromAbove = hintPending;
    hintPending = hinted && !hits.length;
    if (!hits.length) return;
    var dateLine = ocrHasDate_(line);
    hits.forEach(function (h) {
      var score = (hinted || fromAbove ? 3 : 0) + (h.cur ? 3 : 0) + (h.dec ? 1 : 0) - (dateLine && !h.cur ? 4 : 0);
      if (!best || score > best.score || (score === best.score && h.n > best.n)) best = { n: h.n, score: score };
    });
  });

  return best ? best.n : null;
}

/** บรรทัดนี้มีวันที่อยู่ไหม (ชื่อเดือนไทย/อังกฤษ หรือ วัน/เดือน/ปี) */
function ocrHasDate_(line) {
  var s = thaiDigits_(line);
  if (/\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}/.test(s)) return true;
  if (/\d{1,2}\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(s)) return true;
  return Object.keys(TH_MONTHS).some(function (k) { return s.indexOf(k) >= 0; });
}

/** เวลาทำรายการบนสลิป เช่น "14:32 น." คืน "14:32" */
function ocrGuessTime_(lines) {
  for (var i = 0; i < lines.length; i++) {
    var s = thaiDigits_(lines[i]);
    if (!ocrHasDate_(s) && !/(เวลา|time|น\.)/i.test(s)) continue;
    var m = s.match(/(?:^|[^\d])([01]?\d|2[0-3])[:.]([0-5]\d)(?::[0-5]\d)?(?![\d])/);
    if (m) return ('0' + m[1]).slice(-2) + ':' + m[2];
  }
  return '';
}

/** ธนาคารที่ออกสลิป */
function ocrGuessBank_(text) {
  for (var i = 0; i < SLIP_BANKS.length; i++) if (SLIP_BANKS[i][0].test(text)) return SLIP_BANKS[i][1];
  return '';
}

/** หมวดรายรับ-รายจ่าย (เฉพาะคำที่ชัดเจน — ไม่เจอก็ไม่เดา) */
function ocrGuessKind_(text) {
  for (var i = 0; i < FINANCE_KIND_HINTS.length; i++) {
    if (FINANCE_KIND_HINTS[i][0].test(text)) return FINANCE_KIND_HINTS[i][1];
  }
  return '';
}

/** ชื่อผู้รับเงินบนสลิป — บรรทัดตัวอักษรถัดจาก "ไปยัง / ถึง / To / ผู้รับ" */
function ocrGuessPayee_(lines) {
  for (var i = 0; i < lines.length; i++) {
    var l = lines[i];
    var m = l.match(/^(?:ไปยัง|ไป|ถึง|ผู้รับ(?:เงิน)?|to|recipient)\s*[:：]?\s*(.*)$/i);
    if (!m) continue;
    var cands = [m[1]].concat(lines.slice(i + 1, i + 3));
    for (var j = 0; j < cands.length; j++) {
      var c = String(cands[j] || '').trim();
      if (c.length < 3 || c.length > 60) continue;
      if (/^[\dxX\s\-.,:/*]+$/.test(thaiDigits_(c))) continue;      // เลขบัญชี xxx-x-x1234-x
      if (/^(ธ\.|ธนาคาร|bank|พร้อมเพย์|promptpay)/i.test(c)) continue;
      return c;
    }
  }
  return '';
}

/** เดาชื่อร้าน/ผู้ขาย — บรรทัดแรกที่เป็นตัวอักษรจริง ไม่ใช่เลขล้วน */
function ocrGuessVendor_(lines) {
  for (var i = 0; i < Math.min(lines.length, 6); i++) {
    var l = lines[i];
    if (l.length < 3 || l.length > 60) continue;
    if (/^[\d\s\-.,:/]+$/.test(thaiDigits_(l))) continue;
    if (/(ใบเสร็จ|ใบกำกับ|receipt|invoice|tax)/i.test(l)) continue;
    return l;
  }
  return '';
}

/** บรรทัดนี้เป็นวันที่ล้วน ๆ หรือเปล่า — จะได้ไม่นับเป็นรายการสินค้า */
function ocrLooksLikeDate_(s) {
  return /^\D{0,12}\d{1,4}[\/\-.]\d{1,2}[\/\-.]\d{2,4}\D{0,12}$/.test(s);
}

/**
 * เดาชื่อรายการ — ใบเสร็จมักเขียน "ชื่อของ ... ราคา" โดยราคาอยู่ท้ายบรรทัด
 * จึงตัดเฉพาะตัวเลขท้ายบรรทัดออก ที่เหลือคือชื่อของ
 * (ตัดตัวเลขทุกตัวไม่ได้ เพราะ "ปั๊มน้ำ 750W" จะเหลือแค่ "ปั๊มน้ำ W")
 */
function ocrGuessItems_(lines) {
  var items = [];
  lines.forEach(function (line) {
    if (AMOUNT_SKIP.test(line) || AMOUNT_HINTS.test(line)) return;
    var s = thaiDigits_(line);
    if (ocrLooksLikeDate_(s)) return;

    var m = s.match(/(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+\.\d{2}|\d{3,})\s*(?:บาท|฿|THB)?\s*$/i);
    if (!m) return;

    var price = Number(m[1].replace(/,/g, ''));
    var name = s.slice(0, m.index)
      // ตัด "x2" ที่บอกจำนวนทิ้ง แต่ต้องไม่ไปกิน "2x1.5" ที่เป็นสเปกของสินค้า
      .replace(/(^|[^\d])[x×@]\s*\d{1,3}\s*$/i, '$1')
      .replace(/[\s:.\-]+$/, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (name.length >= 2 && name.length <= 60 && price > 0) {
      items.push({ name: name, price: price });
    }
  });
  return items.slice(0, 20);
}

/** เดาเลขที่อ้างอิง (สลิปโอนเงินมักมี) */
function ocrGuessRef_(lines) {
  for (var i = 0; i < lines.length; i++) {
    var m = thaiDigits_(lines[i]).match(/(?:เลขที่รายการ|เลขที่อ้างอิง|รหัสอ้างอิง|อ้างอิง|transaction\s*(?:id|no\.?|ref\.?)|ref(?:erence)?(?:\s*no)?)[:\s.]*([A-Za-z0-9]{6,30})/i);
    if (m) return m[1];
    // ป้ายอยู่บรรทัดหนึ่ง เลขอยู่บรรทัดถัดไป
    if (/^(เลขที่รายการ|เลขที่อ้างอิง|รหัสอ้างอิง|transaction\s*id|ref(?:erence)?\s*no\.?)\s*[:：]?$/i.test(lines[i]) && lines[i + 1]) {
      var n = thaiDigits_(lines[i + 1]).match(/^([A-Za-z0-9]{6,30})$/);
      if (n) return n[1];
    }
  }
  return '';
}

/**
 * รวมทุกอย่างเป็นชุดค่าที่เอาไปเติมฟอร์มได้
 * @param {string} context ชื่อฟอร์มที่กำลังเปิดอยู่ เช่น 'purchase' | 'payment' | 'repair'
 */
function ocrGuess_(lines, context) {
  var text = lines.join('\n');
  var amount = ocrGuessAmount_(lines);
  var date = ocrGuessDate_(lines);
  var ref = ocrGuessRef_(lines);
  var bank = ocrGuessBank_(text);
  var isSlip = SLIP_HINTS.test(text) || !!(bank && ref);
  var payee = isSlip ? ocrGuessPayee_(lines) : '';
  // สลิปโอนเงิน: "ร้าน" คือผู้รับเงิน ไม่ใช่บรรทัดแรก (บรรทัดแรกของสลิปคือ "โอนเงินสำเร็จ" หรือชื่อธนาคาร)
  var vendor = payee || (isSlip ? '' : ocrGuessVendor_(lines));
  // สลิปไม่มีรายการสินค้า — ตัวเลขบนสลิปคือยอดโอน/ค่าธรรมเนียม ไม่ใช่ของที่ซื้อ
  var items = isSlip ? [] : ocrGuessItems_(lines);

  var g = {
    amount: amount,
    date: date,
    time: ocrGuessTime_(lines),
    vendor: vendor,
    ref: ref,
    bank: bank,
    isSlip: isSlip,
    kind: ocrGuessKind_(text),
    items: items,
    // ชื่อรายการที่แนะนำ — เอารายการที่แพงที่สุด ถ้าไม่มีก็ใช้ชื่อร้าน
    title: items.length
      ? items.reduce(function (a, b) { return b.price > a.price ? b : a; }).name
      : vendor
  };

  // แต่ละฟอร์มใช้ชื่อช่องไม่เหมือนกัน จับคู่ให้ตรงตั้งแต่ที่นี่
  if (context === 'payment') {
    g.fields = { payDate: date, principal: amount, note: ref ? 'อ้างอิง ' + ref : '' };
  } else if (context === 'purchase') {
    g.fields = { buyDate: date, item: g.title, price: amount, vendor: vendor };
  } else if (context === 'finance') {
    g.fields = { date: date, amount: amount, kind: g.kind, note: ref ? 'อ้างอิง ' + ref : '' };
  } else if (context === 'repair' || context === 'building' || context === 'ac') {
    g.fields = { doneDate: date, detail: g.title, cost: amount, vendor: vendor };
  } else {
    g.fields = { date: date, detail: g.title, amount: amount, vendor: vendor };
  }
  return g;
}

/* ------------------------------------------------------------------ */
/*  เช็คสลิปซ้ำ                                                         */
/* ------------------------------------------------------------------ */

/**
 * หารายการที่มีเลขอ้างอิงเดียวกันอยู่แล้ว (ปุ่มสแกนสลิปจดเลขอ้างอิงลงหมายเหตุไว้ทุกครั้ง)
 * กันบันทึกสลิปใบเดียวกันซ้ำสองครั้ง
 * @param {string|string[]} refs    เลขอ้างอิงจาก QR บนสลิปหรือจากตัวอักษร (สั้นกว่า 8 ตัวไม่เช็ค — สั้นไปชนมั่ว)
 * @param {string=} exceptId        รายการที่กำลังแก้อยู่ (ไม่นับตัวเอง)
 */
function slipSeen_(refs, exceptId) {
  var list = (Array.isArray(refs) ? refs : [refs])
    .map(function (r) { return String(r || '').trim(); })
    .filter(function (r) { return /^[A-Za-z0-9]{8,40}$/.test(r); })
    .slice(0, 5);
  if (!list.length) return [];
  var out = [];
  function scan(name, label, fields, titleKey, dateKey) {
    readRows_(name).forEach(function (r) {
      if (exceptId && String(r.id) === String(exceptId)) return;
      var hay = fields.map(function (f) { return String(r[f] || ''); }).join(' ');
      if (list.some(function (ref) { return hay.indexOf(ref) >= 0; })) {
        out.push({ label: label, id: r.id, title: String(r[titleKey] || ''), date: r[dateKey] || '' });
      }
    });
  }
  scan(SHEETS.FINANCE, 'รายรับ-รายจ่าย', ['note'], 'kind', 'date');
  scan(SHEETS.DEBT_PAYMENTS, 'ชำระหนี้', ['note', 'installment'], 'note', 'payDate');
  scan(SHEETS.PURCHASES, 'รายการซื้อของ', ['note', 'orderNo'], 'item', 'buyDate');
  scan(SHEETS.BUILDING_REPAIRS, 'ซ่อมแซมตึก', ['note'], 'title', 'endDate');
  scan(SHEETS.AC_SERVICE, 'ล้างแอร์', ['note'], 'room', 'serviceDate');
  scan(SHEETS.ROOM_REPAIRS, 'ซ่อมแซมห้อง', ['note'], 'room', 'repairDate');
  return out.slice(0, 10);
}
