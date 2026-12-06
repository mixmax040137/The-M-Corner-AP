/** ตัวสร้างไฟล์ .xlsx สำหรับเทสต์ (zlib · ข้อมูลสมมติ) — ใช้ร่วมกับ test/cloudflare.js */
const zlib = require('zlib');
/* ---------- ตัวสร้าง .xlsx ---------- */
const crcTable = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = buf => { let c = 0xFFFFFFFF; for (const x of buf) c = crcTable[(c ^ x) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zip(files, stored) {
  const parts = [], central = []; let off = 0;
  Object.keys(files).forEach(name => {
    const raw = Buffer.from(files[name], 'utf8'), data = stored ? raw : zlib.deflateRawSync(raw), nb = Buffer.from(name, 'utf8');
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0, 6); lh.writeUInt16LE(stored ? 0 : 8, 8); lh.writeUInt32LE(crc32(raw), 14);
    lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(nb.length, 26);
    parts.push(lh, nb, data);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(stored ? 0 : 8, 10); ch.writeUInt32LE(crc32(raw), 16);
    ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(off, 42);
    central.push(ch, nb); off += lh.length + nb.length + data.length;
  });
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat(parts.concat([cd, end]));
}
const colName = i => { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - m) / 26); } return s; };
const xe = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** rows: [[ค่า…]] · string = sharedStrings · {i:'..'} = inlineStr · number = ตัวเลข · null/'' = ไม่มีเซลล์ */
function xlsx(sheetName, rows, opts) {
  opts = opts || {};
  const shared = [], si = s => { let k = shared.indexOf(s); if (k < 0) { k = shared.length; shared.push(s); } return k; };
  const rx = rows.map((r, ri) => '<row r="' + (ri + 1) + '">' + r.map((v, ci) => {
    if (v === null || v === undefined || v === '') return '';
    const ref = colName(ci) + (ri + 1);
    if (typeof v === 'number') return '<c r="' + ref + '"><v>' + v + '</v></c>';
    if (typeof v === 'object') return '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + xe(v.i) + '</t></is></c>';
    return '<c r="' + ref + '" t="s"><v>' + si(v) + '</v></c>';
  }).join('') + '</row>').join('');
  const files = {
    '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>',
    'xl/workbook.xml': '<?xml version="1.0"?><workbook xmlns="x" xmlns:r="y"><sheets><sheet name="' + xe(sheetName) + '" sheetId="1" r:id="rId7"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0"?><Relationships><Relationship Id="rId7" Type="t" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': '<?xml version="1.0"?><worksheet><sheetData>' + rx + '</sheetData></worksheet>',
    'xl/sharedStrings.xml': '<?xml version="1.0"?><sst>' + shared.map(s => '<si><t xml:space="preserve">' + xe(s) + '</t></si>').join('') + '</sst>'
  };
  return zip(files, opts.stored);
}
module.exports = { xlsx, zip };
