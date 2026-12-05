/**
 * BillPromptPay.gs — QR พร้อมเพย์ (EMVCo) สำหรับบิล · ฟังก์ชันล้วน ไม่แตะชีต
 *   billPpPayload_(type, id, satang) → ข้อความที่ใส่ใน QR (เงินเป็นสตางค์จำนวนเต็ม ไม่ใช้ทศนิยมลอยตัว)
 *   billQrMatrix_(text)              → ตาราง 0/1 (QR model 2, byte mode, ECC ระดับ M, รุ่น 1–10)
 * ตัวเข้ารหัส QR เขียนเอง ไม่ใช้ไลบรารีภายนอก (ใช้ได้ทั้ง Apps Script และ Cloudflare)
 */

var BILL_PP_TYPE_PHONE = 'เบอร์โทร';
var BILL_PP_TYPE_TAXID = 'เลขบัตร/ผู้เสียภาษี';
var BILL_PP_TYPE_EWALLET = 'e-wallet';

/** CRC16-CCITT (poly 0x1021, init 0xFFFF) ของข้อความ (ตัวอักษร ASCII) → เลข 0–65535 */
function billCrc16_(str) {
  var crc = 0xFFFF;
  for (var i = 0; i < str.length; i++) {
    crc ^= (str.charCodeAt(i) & 0xFF) << 8;
    for (var b = 0; b < 8; b++) crc = (crc & 0x8000) ? (((crc << 1) ^ 0x1021) & 0xFFFF) : ((crc << 1) & 0xFFFF);
  }
  return crc;
}

function billCrcHex_(str) {
  var h = billCrc16_(str).toString(16).toUpperCase();
  while (h.length < 4) h = '0' + h;
  return h;
}

function billPpTlv_(tag, value) {
  var len = String(value.length);
  if (len.length < 2) len = '0' + len;
  return tag + len + value;
}

/** สตางค์ → "บาท.สตางค์" ด้วยเลขจำนวนเต็มล้วน */
function billPpAmount_(satang) {
  var baht = Math.floor(satang / 100), st = satang % 100;
  return String(baht) + '.' + (st < 10 ? '0' : '') + st;
}

/**
 * type: 'เบอร์โทร' | 'เลขบัตร/ผู้เสียภาษี' | 'e-wallet' · id: หมายเลข (ขีด/ช่องว่างตัดทิ้งก่อน) · satang: จำนวนเต็ม > 0
 * ผิดรูปแบบ → throw ข้อความไทย
 */
function billPpPayload_(type, id, satang) {
  var digits = String(id === null || id === undefined ? '' : id).replace(/[\s-]/g, '');
  var sub;
  if (type === BILL_PP_TYPE_PHONE) {
    if (!/^0\d{9}$/.test(digits)) throw new Error('เบอร์พร้อมเพย์ต้องเป็นเลข 10 หลักขึ้นต้นด้วย 0');
    sub = billPpTlv_('01', '0066' + digits.substring(1));
  } else if (type === BILL_PP_TYPE_TAXID) {
    if (!/^\d{13}$/.test(digits)) throw new Error('เลขบัตร/ผู้เสียภาษีสำหรับพร้อมเพย์ต้องเป็นเลข 13 หลัก');
    sub = billPpTlv_('02', digits);
  } else if (type === BILL_PP_TYPE_EWALLET) {
    if (!/^\d{15}$/.test(digits)) throw new Error('หมายเลข e-wallet ต้องเป็นเลข 15 หลัก');
    sub = billPpTlv_('03', digits);
  } else {
    throw new Error('ประเภทพร้อมเพย์ไม่ถูกต้อง');
  }
  if (typeof satang !== 'number' || Math.floor(satang) !== satang || !isFinite(satang) || satang <= 0) {
    throw new Error('ยอดสำหรับ QR พร้อมเพย์ต้องเป็นสตางค์จำนวนเต็มมากกว่า 0');
  }
  if (satang > 99999999999) throw new Error('ยอดสำหรับ QR พร้อมเพย์สูงเกินไป');
  var body = '000201' + '010212' +
    billPpTlv_('29', billPpTlv_('00', BILL_QR_PROMPTPAY_AID) + sub) +
    '5303764' + billPpTlv_('54', billPpAmount_(satang)) + '5802TH' + '6304';
  return body + billCrcHex_(body);
}

/* ------------------------------------------------------------------ */
/*  ตัวเข้ารหัส QR (model 2 · byte mode · ECC M · รุ่น 1–10)             */
/* ------------------------------------------------------------------ */

/** [ไบต์ข้อมูลรวม, ไบต์แก้ผิดต่อบล็อก, [[จำนวนบล็อก, ไบต์ข้อมูลต่อบล็อก], ...]] ของ ECC ระดับ M รุ่น 1–10 */
var BILL_QR_M_TABLE = [
  null,
  [26, 10, [[1, 16]]],
  [44, 16, [[1, 28]]],
  [70, 26, [[1, 44]]],
  [100, 18, [[2, 32]]],
  [134, 24, [[2, 43]]],
  [172, 16, [[4, 27]]],
  [196, 18, [[4, 31]]],
  [242, 22, [[2, 38], [2, 39]]],
  [292, 22, [[3, 36], [2, 37]]],
  [346, 26, [[4, 43], [1, 44]]]
];
var BILL_QR_ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

var BILL_QR_EXP = null, BILL_QR_LOG = null;

function billQrGfInit_() {
  if (BILL_QR_EXP) return;
  BILL_QR_EXP = []; BILL_QR_LOG = [];
  var x = 1, i;
  for (i = 0; i < 256; i++) BILL_QR_LOG[i] = 0;
  for (i = 0; i < 255; i++) {
    BILL_QR_EXP[i] = x; BILL_QR_LOG[x] = i;
    x <<= 1; if (x & 0x100) x ^= 0x11D;
  }
  for (i = 255; i < 512; i++) BILL_QR_EXP[i] = BILL_QR_EXP[i - 255];
}

function billQrGfMul_(a, b) {
  if (a === 0 || b === 0) return 0;
  return BILL_QR_EXP[BILL_QR_LOG[a] + BILL_QR_LOG[b]];
}

/** ไบต์แก้ผิด Reed–Solomon ของข้อมูล 1 บล็อก */
function billQrRs_(data, ecLen) {
  billQrGfInit_();
  var gen = [1], i, j;
  for (i = 0; i < ecLen; i++) {
    var next = [];
    for (j = 0; j <= gen.length; j++) next.push(0);
    for (j = 0; j < gen.length; j++) {
      next[j] ^= gen[j];
      next[j + 1] ^= billQrGfMul_(gen[j], BILL_QR_EXP[i]);
    }
    gen = next;
  }
  var rem = [];
  for (i = 0; i < ecLen; i++) rem.push(0);
  for (i = 0; i < data.length; i++) {
    var factor = data[i] ^ rem[0];
    rem.shift(); rem.push(0);
    for (j = 0; j < ecLen; j++) rem[j] ^= billQrGfMul_(gen[j + 1], factor);
  }
  return rem;
}

/** ข้อความ → ไบต์ UTF-8 */
function billQrUtf8_(text) {
  var out = [], s = String(text);
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c >= 0xD800 && c < 0xDC00 && i + 1 < s.length) { c = 0x10000 + ((c - 0xD800) << 10) + (s.charCodeAt(i + 1) - 0xDC00); i++; }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xC0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xF0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}

/** รุ่นเล็กสุด (1–10) ที่ใส่ n ไบต์ได้ · ไม่พอ → throw */
function billQrPickVersion_(n) {
  for (var v = 1; v <= 10; v++) {
    var cap = 0, blocks = BILL_QR_M_TABLE[v][2];
    for (var i = 0; i < blocks.length; i++) cap += blocks[i][0] * blocks[i][1];
    var countBits = v < 10 ? 8 : 16;
    if (4 + countBits + 8 * n <= cap * 8) return v;
  }
  throw new Error('ข้อความยาวเกินกว่าที่ QR รองรับ');
}

function billQrDataCodewords_(bytes, version) {
  var bits = [];
  function put(val, len) { for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); }
  var info = BILL_QR_M_TABLE[version], cap = 0, k;
  for (k = 0; k < info[2].length; k++) cap += info[2][k][0] * info[2][k][1];
  put(4, 4);
  put(bytes.length, version < 10 ? 8 : 16);
  for (k = 0; k < bytes.length; k++) put(bytes[k], 8);
  var maxBits = cap * 8;
  for (k = 0; k < 4 && bits.length < maxBits; k++) bits.push(0);
  while (bits.length % 8) bits.push(0);
  var cw = [];
  for (k = 0; k < bits.length; k += 8) {
    var b = 0;
    for (var j = 0; j < 8; j++) b = (b << 1) | bits[k + j];
    cw.push(b);
  }
  for (var pad = 0xEC; cw.length < cap; pad ^= 0xEC ^ 0x11) cw.push(pad);
  return cw;
}

/** แบ่งบล็อก + ใส่ไบต์แก้ผิด + สลับไบต์ข้ามบล็อก */
function billQrInterleave_(data, version) {
  var info = BILL_QR_M_TABLE[version], ecLen = info[1], blocks = [], ecs = [], pos = 0, i, j;
  for (i = 0; i < info[2].length; i++) {
    for (j = 0; j < info[2][i][0]; j++) {
      var blk = data.slice(pos, pos + info[2][i][1]);
      pos += info[2][i][1];
      blocks.push(blk); ecs.push(billQrRs_(blk, ecLen));
    }
  }
  var out = [], maxLen = blocks[blocks.length - 1].length;
  for (i = 0; i < maxLen; i++) for (j = 0; j < blocks.length; j++) if (i < blocks[j].length) out.push(blocks[j][i]);
  for (i = 0; i < ecLen; i++) for (j = 0; j < ecs.length; j++) out.push(ecs[j][i]);
  return out;
}

function billQrBch_(value, poly, degree) {
  var rem = value;
  for (var i = 0; i < degree; i++) rem = (rem << 1) ^ ((rem >>> (degree - 1)) * poly);
  return rem;
}

/** วาดโครงสร้างคงที่ (finder, timing, alignment, ข้อมูลรุ่น) · mod/fn เป็นตาราง size×size */
function billQrFunctionPatterns_(mod, fn, version, size) {
  var i, j;
  function set(x, y, dark) { mod[y][x] = dark ? 1 : 0; fn[y][x] = 1; }
  for (i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  function finder(cx, cy) {
    for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
      var x = cx + dx, y = cy + dy;
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      var d = Math.max(Math.abs(dx), Math.abs(dy));
      set(x, y, d !== 2 && d !== 4);
    }
  }
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  var al = BILL_QR_ALIGN[version];
  for (i = 0; i < al.length; i++) for (j = 0; j < al.length; j++) {
    if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) continue;
    for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) {
      set(al[i] + dx, al[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }
  billQrFormat_(mod, fn, size, 0);   // จองที่ไว้ก่อน (ใส่ค่าจริงทีหลัง)
  if (version >= 7) {
    var vbits = (version << 12) | billQrBch_(version, 0x1F25, 12);
    for (i = 0; i < 18; i++) {
      var bit = (vbits >>> i) & 1, a = size - 11 + (i % 3), b = Math.floor(i / 3);
      set(a, b, bit); set(b, a, bit);
    }
  }
}

/** ข้อมูลรูปแบบ (ECC M = 00 + หมายเลข mask) ทั้งสองชุด + จุดดำคงที่ */
function billQrFormat_(mod, fn, size, mask) {
  var data = (0 << 3) | mask;
  var bits = ((data << 10) | billQrBch_(data, 0x537, 10)) ^ 0x5412, i;
  function set(x, y, dark) { mod[y][x] = dark ? 1 : 0; fn[y][x] = 1; }
  function bit(k) { return (bits >>> k) & 1; }
  for (i = 0; i <= 5; i++) set(8, i, bit(i));
  set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
  for (i = 9; i < 15; i++) set(14 - i, 8, bit(i));
  for (i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
  for (i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
  set(8, size - 8, 1);
}

function billQrPlaceData_(mod, fn, size, codewords) {
  var bitIdx = 0, total = codewords.length * 8, right, vert, j, x, y, up;
  for (right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (vert = 0; vert < size; vert++) {
      for (j = 0; j < 2; j++) {
        x = right - j;
        up = ((right + 1) & 2) === 0;
        y = up ? size - 1 - vert : vert;
        if (!fn[y][x] && bitIdx < total) {
          mod[y][x] = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
          bitIdx++;
        }
      }
    }
  }
}

function billQrMaskBit_(mask, x, y) {
  switch (mask) {
    case 0: return (x + y) % 2 === 0;
    case 1: return y % 2 === 0;
    case 2: return x % 3 === 0;
    case 3: return (x + y) % 3 === 0;
    case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
    case 5: return (x * y) % 2 + (x * y) % 3 === 0;
    case 6: return ((x * y) % 2 + (x * y) % 3) % 2 === 0;
    default: return ((x + y) % 2 + (x * y) % 3) % 2 === 0;
  }
}

function billQrApplyMask_(mod, fn, size, mask) {
  for (var y = 0; y < size; y++) for (var x = 0; x < size; x++) {
    if (!fn[y][x] && billQrMaskBit_(mask, x, y)) mod[y][x] ^= 1;
  }
}

/** คะแนนโทษของ mask ตามกติกา 4 ข้อ (N1=3, N2=3, N3=40, N4=10) */
function billQrPenalty_(mod, size) {
  var score = 0, x, y, run, i, line, dark = 0;
  var pA = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0], pB = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
  for (var pass = 0; pass < 2; pass++) {
    for (y = 0; y < size; y++) {
      line = [];
      for (x = 0; x < size; x++) line.push(pass === 0 ? mod[y][x] : mod[x][y]);
      run = 1;
      for (x = 1; x <= size; x++) {
        if (x < size && line[x] === line[x - 1]) run++;
        else { if (run >= 5) score += 3 + (run - 5); run = 1; }
      }
      for (x = 0; x + 11 <= size; x++) {
        var ma = true, mb = true;
        for (i = 0; i < 11; i++) { if (line[x + i] !== pA[i]) ma = false; if (line[x + i] !== pB[i]) mb = false; }
        if (ma) score += 40;
        if (mb) score += 40;
      }
    }
  }
  for (y = 0; y < size; y++) for (x = 0; x < size; x++) {
    if (mod[y][x]) dark++;
    if (x + 1 < size && y + 1 < size && mod[y][x] === mod[y][x + 1] && mod[y][x] === mod[y + 1][x] && mod[y][x] === mod[y + 1][x + 1]) score += 3;
  }
  var total = size * size;
  score += 10 * (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1);
  return score;
}

/** ข้อความ → ตาราง 0/1 (แถว y คอลัมน์ x · ไม่รวมขอบขาว) · ข้อความยาวเกินรุ่น 10 → throw */
function billQrMatrix_(text) {
  var bytes = billQrUtf8_(text);
  var version = billQrPickVersion_(bytes.length);
  var size = version * 4 + 17;
  var codewords = billQrInterleave_(billQrDataCodewords_(bytes, version), version);
  var base = [], fn = [], y;
  for (y = 0; y < size; y++) {
    var r1 = [], r2 = [];
    for (var x = 0; x < size; x++) { r1.push(0); r2.push(0); }
    base.push(r1); fn.push(r2);
  }
  billQrFunctionPatterns_(base, fn, version, size);
  billQrPlaceData_(base, fn, size, codewords);
  var best = null, bestScore = -1;
  for (var mask = 0; mask < 8; mask++) {
    var m = [];
    for (y = 0; y < size; y++) m.push(base[y].slice());
    billQrApplyMask_(m, fn, size, mask);
    billQrFormat_(m, fn, size, mask);
    var sc = billQrPenalty_(m, size);
    if (best === null || sc < bestScore) { best = m; bestScore = sc; }
  }
  return best;
}
