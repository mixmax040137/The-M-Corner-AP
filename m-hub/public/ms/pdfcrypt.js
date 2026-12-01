// ใส่รหัสผ่านเปิดไฟล์ PDF (มาตรฐาน AES-256, PDF 2.0 Standard Security Handler revision 6) ในเบราว์เซอร์
// ใช้ pdf-lib อ่าน/เขียนโครงสร้าง + Web Crypto เข้ารหัส — ไม่ส่งไฟล์ไปไหน
import { PDFDocument, PDFDict, PDFArray, PDFString, PDFHexString, PDFRawStream, PDFName, PDFNumber, PDFBool } from '../vendor/pdf-lib.mjs';

const subtle = globalThis.crypto.subtle;
const rand = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));
const utf8 = (s) => new TextEncoder().encode(String(s ?? '').normalize('NFKC')).slice(0, 127);
const concat = (...arrs) => { const out = new Uint8Array(arrs.reduce((a, x) => a + x.length, 0)); let o = 0; for (const a of arrs) { out.set(a, o); o += a.length; } return out; };
const toHex = (u8) => [...u8].map((b) => b.toString(16).padStart(2, '0')).join('');

async function aesCbc(keyBytes, iv, data) {
  const key = await subtle.importKey('raw', keyBytes, 'AES-CBC', false, ['encrypt']);
  return new Uint8Array(await subtle.encrypt({ name: 'AES-CBC', iv }, key, data));
}
// AES แบบไม่เติม padding (ข้อมูลยาวเป็นทวีคูณของ 16): ตัดบล็อก padding ที่ Web Crypto เติมท้ายออก
const aesNoPad = async (key, iv, data) => (await aesCbc(key, iv, data)).slice(0, data.length);

// อัลกอริทึม 2.B (ISO 32000-2) — แฮชรหัสผ่านแบบวนรอบ
async function hash2B(pwd, salt, udata = new Uint8Array(0)) {
  let k = new Uint8Array(await subtle.digest('SHA-256', concat(pwd, salt, udata)));
  let e = new Uint8Array(0);
  let i = 0;
  while (i < 64 || e[e.length - 1] > i - 32) {
    const block = concat(pwd, k, udata);
    const k1 = new Uint8Array(block.length * 64);
    for (let j = 0; j < 64; j++) k1.set(block, j * block.length);
    e = await aesNoPad(k.slice(0, 16), k.slice(16, 32), k1);
    let sum = 0;
    for (let j = 0; j < 16; j++) sum += e[j];
    k = new Uint8Array(await subtle.digest(['SHA-256', 'SHA-384', 'SHA-512'][sum % 3], e));
    i++;
  }
  return k.slice(0, 32);
}

// เข้ารหัสสตริง/สตรีม: AES-256-CBC, IV สุ่ม 16 ไบต์นำหน้า, PKCS#7
const encryptBytes = async (fileKey, data) => { const iv = rand(16); return concat(iv, await aesCbc(fileKey, iv, data)); };

async function encryptValue(obj, fileKey) {
  if (obj instanceof PDFString || obj instanceof PDFHexString) return PDFHexString.of(toHex(await encryptBytes(fileKey, obj.asBytes())));
  if (obj instanceof PDFDict) {
    if (obj.get(PDFName.of('Type')) === PDFName.of('Sig')) return obj;
    for (const [k, v] of obj.entries()) obj.set(k, await encryptValue(v, fileKey));
    return obj;
  }
  if (obj instanceof PDFArray) {
    for (let i = 0; i < obj.size(); i++) obj.set(i, await encryptValue(obj.get(i), fileKey));
    return obj;
  }
  return obj;
}

/**
 * คืน Uint8Array ของ PDF ที่ต้องใส่รหัสผ่านก่อนเปิด
 * userPassword = รหัสผ่านที่ผู้รับใช้เปิดไฟล์ · ownerPassword (ไม่บังคับ) = สุ่มให้ถ้าไม่ระบุ
 */
export async function encryptPdf(bytes, userPassword, ownerPassword) {
  if (!String(userPassword || '').length) throw new Error('ไม่มีรหัสผ่าน');
  // โหลดและบันทึกใหม่แบบไม่ใช้ object stream ก่อน เพื่อให้ทุกสตรีมเป็นแบบดิบที่เข้ารหัสได้
  const flat = await (await PDFDocument.load(bytes, { updateMetadata: false })).save({ useObjectStreams: false });
  const doc = await PDFDocument.load(flat, { updateMetadata: false });
  const ctx = doc.context;
  const fileKey = rand(32);
  const up = utf8(userPassword);
  const op = ownerPassword ? utf8(ownerPassword) : rand(24);

  // U / UE
  const uvs = rand(8), uks = rand(8);
  const U = concat(await hash2B(up, uvs), uvs, uks);
  const UE = await aesNoPad(await hash2B(up, uks), new Uint8Array(16), fileKey);
  // O / OE
  const ovs = rand(8), oks = rand(8);
  const O = concat(await hash2B(op, ovs, U), ovs, oks);
  const OE = await aesNoPad(await hash2B(op, oks, U), new Uint8Array(16), fileKey);
  // Perms: สิทธิ์ทั้งหมด (P = -4) + EncryptMetadata = true
  const P = -4;
  const perms = new Uint8Array(16);
  new DataView(perms.buffer).setInt32(0, P, true);
  perms.set([0xff, 0xff, 0xff, 0xff, 0x54, 0x61, 0x64, 0x62], 4);
  perms.set(rand(4), 12);
  const Perms = await aesNoPad(fileKey, new Uint8Array(16), perms);

  // เข้ารหัสทุกออบเจกต์ (สตริงและสตรีม)
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    if (obj instanceof PDFRawStream) {
      await encryptValue(obj.dict, fileKey);
      ctx.assign(ref, PDFRawStream.of(obj.dict, await encryptBytes(fileKey, obj.contents)));
    } else if (obj instanceof PDFDict || obj instanceof PDFArray) {
      await encryptValue(obj, fileKey);
    } else if (obj instanceof PDFString || obj instanceof PDFHexString) {
      ctx.assign(ref, await encryptValue(obj, fileKey));
    }
  }

  const hex = (u8) => PDFHexString.of(toHex(u8));
  const stdCF = ctx.obj({ AuthEvent: 'DocOpen', CFM: 'AESV3', Length: 32 });
  const encrypt = ctx.obj({
    Filter: 'Standard', V: 5, R: 6, Length: 256,
    CF: ctx.obj({ StdCF: stdCF }), StmF: 'StdCF', StrF: 'StdCF',
    O: hex(O), U: hex(U), OE: hex(OE), UE: hex(UE), P: PDFNumber.of(P), Perms: hex(Perms),
  });
  encrypt.set(PDFName.of('EncryptMetadata'), PDFBool.True);
  ctx.trailerInfo.Encrypt = ctx.register(encrypt);
  const id = hex(rand(16));
  ctx.trailerInfo.ID = ctx.obj([id, id]);
  return doc.save({ useObjectStreams: false, updateFieldAppearances: false });
}
