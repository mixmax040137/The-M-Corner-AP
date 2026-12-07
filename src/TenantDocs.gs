/**
 * TenantDocs.gs — รูปบัตรประชาชนผู้เช่า (เฟส 2c ส่วน F · ข้อมูลส่วนบุคคลสูง)
 * ตาราง TenantDocs อยู่บน Cloudflare อย่างเดียว (ไม่ซิงก์) · ตัวรูปเก็บในที่เก็บรูปเดิมด้วยรหัสขึ้นต้น PID-
 * กติกา:
 *  - ทุกคำสั่ง tenantDoc.* ผู้ดูแลเท่านั้น (ตรวจที่ ADMIN_ONLY_ACTIONS และซ้ำในฟังก์ชันนี้) · ผู้ดู/ผู้แก้ไข ไม่มีรายการ ไม่มีรูป
 *  - รหัส PID- เปิดผ่าน billFile.get ไม่ได้ (billFile_ ปฏิเสธทุกบทบาท) ใช้เป็นรูปมิเตอร์/โลโก้/สภาพห้องไม่ได้ (billFileExists_ / roomCondSave_)
 *  - ไม่ถูกส่งลง Drive: ตัวเลือกรูปสำรอง (server.mjs) ข้าม PID- · billBackupDump_ ตัดทั้งตาราง · ล้างกำพร้าแยกเฉพาะ PID- (cleanupPrivateBlobs)
 *  - ลบ = ลบรูปจริงทิ้ง (hard delete) แล้วแถวคงอยู่พร้อม deletedAt/By (blobRef ว่าง) · ทุกการอัปโหลด/เปิดดู/ลบ จดลง history ของแถว
 *  - ไม่จดเลขบัตรหรือเนื้อหารูปลงประวัติกิจกรรมของระบบ
 */

var TENANT_DOC_PREFIX = 'PID';
var TENANT_DOC_KINDS = ['idcard'];
var TENANT_DOC_MAX_ACTIVE = 4;          // ต่อผู้เช่า (หน้า/หลัง + สำรอง)
var TENANT_DOC_HISTORY_MAX = 60;

function tenantDocAdmin_(role) {
  if (role !== ROLE.ADMIN) throw new Error('เฉพาะผู้ดูแลเท่านั้นที่ดู/แนบ/ลบรูปบัตรประชาชนได้');
}

function tenantDocPush_(row, entry) {
  var hist = billInvParse_(row ? row.history : '', []);
  if (!Array.isArray(hist)) hist = [];
  hist.push(entry);
  return JSON.stringify(hist.length > TENANT_DOC_HISTORY_MAX ? hist.slice(hist.length - TENANT_DOC_HISTORY_MAX) : hist);
}

function tenantDocView_(r) {
  return {
    id: r.id, tenantId: String(r.tenantId), kind: r.kind, mime: r.mime || '', size: Number(r.size) || 0,
    uploadedAt: String(r.uploadedAt || ''), uploadedBy: String(r.uploadedBy || ''), history: billInvParse_(r.history, [])
  };
}

function tenantDocActive_(tenantId) {
  return readRows_(SHEETS.TENANT_DOCS).filter(function (r) { return String(r.tenantId) === String(tenantId) && !r.deletedAt; });
}

/** ไบต์แรกของไฟล์ต้องตรงกับชนิดที่ประกาศ (PNG / JPEG / WebP) */
function tenantDocMagicOk_(mime, b64) {
  var h;
  try { h = Utilities.base64Decode(b64.slice(0, 16)); } catch (e) { return false; }
  var u = function (i) { return (h[i] + 256) % 256; };
  if (h.length < 12) return false;
  if (mime === 'image/png') return u(0) === 0x89 && u(1) === 0x50 && u(2) === 0x4e && u(3) === 0x47 && u(4) === 0x0d && u(5) === 0x0a && u(6) === 0x1a && u(7) === 0x0a;
  if (mime === 'image/jpeg') return u(0) === 0xff && u(1) === 0xd8 && u(2) === 0xff;
  if (mime === 'image/webp') return u(0) === 0x52 && u(1) === 0x49 && u(2) === 0x46 && u(3) === 0x46 && u(8) === 0x57 && u(9) === 0x45 && u(10) === 0x42 && u(11) === 0x50;
  return false;
}

/** รหัสรูป PID- ที่ยังมีแถวใช้งานอยู่ (ไม่ลบ) — ล้างกำพร้าเรียกใช้ · คืน { รหัส: true } */
function tenantDocLiveRefs_(ids) {
  var live = {};
  readRows_(SHEETS.TENANT_DOCS).forEach(function (r) { if (!r.deletedAt && r.blobRef) live[String(r.blobRef)] = true; });
  var out = {};
  (ids || []).forEach(function (id) { id = String(id || ''); if (id && live[id]) out[id] = true; });
  return out;
}

/** p = { tenantId, role } → { docs: [...] } (ผู้ดูแลเท่านั้น) */
function tenantDocList_(p) {
  requireBillHost_();
  p = p || {};
  tenantDocAdmin_(p.role);
  var tid = String(p.tenantId || '').trim();
  if (!findRow_(SHEETS.TENANTS, tid)) throw new Error('ไม่พบผู้เช่านี้');
  return { docs: tenantDocActive_(tid).map(tenantDocView_), max: TENANT_DOC_MAX_ACTIVE };
}

/** p = { tenantId, kind?, dataUrl, by, role } */
function tenantDocSave_(p) {
  requireBillHost_();
  p = p || {};
  tenantDocAdmin_(p.role);
  var tid = String(p.tenantId || '').trim();
  if (!findRow_(SHEETS.TENANTS, tid)) throw new Error('ไม่พบผู้เช่านี้');
  var kind = String(p.kind || 'idcard').trim();
  if (TENANT_DOC_KINDS.indexOf(kind) < 0) throw new Error('ชนิดเอกสาร: ไม่ถูกต้อง');
  if (tenantDocActive_(tid).length >= TENANT_DOC_MAX_ACTIVE) throw new Error('แนบรูปได้ไม่เกิน ' + TENANT_DOC_MAX_ACTIVE + ' รูปต่อผู้เช่า — ลบรูปเก่าก่อน');
  var m = BILL_FILE_MIME.exec(String(p.dataUrl || ''));
  if (!m) throw new Error('รูปภาพ: รับเฉพาะไฟล์ PNG, JPEG หรือ WebP');
  var b64 = m[2], pad = b64.match(/=+$/);
  if (!/^[A-Za-z0-9+\/]+={0,2}$/.test(b64) || b64.length % 4 !== 0) throw new Error('รูปภาพ: ข้อมูลไฟล์ไม่ถูกต้อง');
  if (!tenantDocMagicOk_(m[1], b64)) throw new Error('รูปภาพ: เนื้อไฟล์ไม่ตรงกับชนิดที่ระบุ (รับเฉพาะ PNG, JPEG, WebP จริง)');
  var size = Math.floor(b64.length * 3 / 4) - (pad ? pad[0].length : 0);
  if (size > BILL_FILE_MAX_BYTES) throw new Error('รูปภาพ: ใหญ่เกินไป (ไม่เกิน ' + Math.floor(BILL_FILE_MAX_BYTES / 1024) + ' KB)');
  var by = String(p.by || ''), nowIso = new Date().toISOString();
  var ref = billBlobPut_(m[1], b64, size, TENANT_DOC_PREFIX);
  var saved;
  try {
    saved = insertRow_(SHEETS.TENANT_DOCS, {
      id: uid_('TDC'), tenantId: tid, kind: kind, blobRef: ref, mime: m[1], size: size, uploadedAt: nowIso, uploadedBy: by, deletedAt: '', deletedBy: '',
      history: tenantDocPush_(null, { at: nowIso, by: by, action: 'อัปโหลด' }), updatedAt: nowIso
    });
  } catch (e) { try { billBlobDelete_(ref); } catch (e2) { console.error('tenantDoc rollback -> ' + e2); } throw e; }
  logActivity_('แนบรูปบัตรผู้เช่า', tid, Math.round(size / 1024) + ' KB');
  return { doc: tenantDocView_(saved) };
}

/** p = { id, by, role } → { id, mime, data (base64) } · จดการเปิดดูลงประวัติของแถว */
function tenantDocOpen_(p) {
  requireBillHost_();
  p = p || {};
  tenantDocAdmin_(p.role);
  var row = findRow_(SHEETS.TENANT_DOCS, String(p.id || ''));
  if (!row || row.deletedAt) throw new Error('ไม่พบรูปนี้ (อาจถูกลบแล้ว)');
  var blob = billBlobGet_(row.blobRef);
  if (!blob) throw new Error('ไม่พบไฟล์รูป');
  var nowIso = new Date().toISOString();
  updateRow_(SHEETS.TENANT_DOCS, row._row, Object.assign({}, row, { history: tenantDocPush_(row, { at: nowIso, by: String(p.by || ''), action: 'เปิดดู' }), updatedAt: nowIso }));
  logActivity_('เปิดดูรูปบัตรผู้เช่า', String(row.tenantId), '');
  return { id: row.id, mime: blob.mime, data: blob.data };
}

/** p = { id, by, role } — ลบรูปจริงทิ้ง · แถวคงอยู่ (deletedAt/By) */
function tenantDocDelete_(p) {
  requireBillHost_();
  p = p || {};
  tenantDocAdmin_(p.role);
  var row = findRow_(SHEETS.TENANT_DOCS, String(p.id || ''));
  if (!row) throw new Error('ไม่พบรูปนี้');
  if (row.deletedAt) throw new Error('รูปนี้ถูกลบไปแล้ว');
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  if (row.blobRef) billBlobDelete_(row.blobRef);       // ลบรูปก่อน — พลาด = ไม่แตะแถว (error ถึงผู้เรียก)
  updateRow_(SHEETS.TENANT_DOCS, row._row, Object.assign({}, row, {
    blobRef: '', deletedAt: nowIso, deletedBy: by, updatedAt: nowIso, history: tenantDocPush_(row, { at: nowIso, by: by, action: 'ลบ' })
  }));
  logActivity_('ลบรูปบัตรผู้เช่า', String(row.tenantId), '');
  return { id: row.id };
}
