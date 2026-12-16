/* =====================================================================
   server.js — ระบบ The M Corner AP บน Cloudflare (ตัวหลัก)

   Worker   รับทุกคำขอแล้วส่งต่อให้ Durable Object ตัวเดียว ("main")
   Durable Object (SQLite ในตัว ใช้ฟรี)
            • เก็บทุกแผ่นงานเป็นแถว ๆ ในตาราง cells — โค้ดธุรกิจชุดเดียวกับ Apps Script
              มองเห็นเป็น "ชีต" ผ่าน prelude.js
            • ทำงานทีละคำขอ คำสั่งของระบบรันจบในรวดเดียว ข้อมูลจึงไม่ชนกัน
            • ทุกการเปลี่ยนแปลงลงคิว outbox ในรายการเดียวกับข้อมูล (บันทึกพร้อมกัน หายไม่ได้)
              แล้วส่งไป Apps Script ทันที ส่งไม่ถึงก็ลองใหม่ด้วย alarm จนสำเร็จ

   เส้นทาง
     GET  /                 หน้าระบบ (เหมือนเปิด /exec ของ Apps Script)
     POST /api              คำสั่งจากหน้าเว็บ { action, payload } → { ok, data | error }
     POST /sync/apply       Apps Script ส่งการเปลี่ยนแปลงมา (ต้องมีรหัสลับร่วม)
     POST /line/webhook     LINE ส่งข้อความ/เหตุการณ์มา (ตรวจลายเซ็น x-line-signature ก่อนทุกครั้ง · เว็บบิลค่าเช่าไม่ส่งต่อ)
     GET  /setup            หน้าเชื่อมต่อ/ย้ายข้อมูล/ตรวจว่าข้อมูลตรงกัน
     POST /setup/*          pair · verify · push · status
     /manifest.webmanifest /sw.js /icon-*.png   ให้ติดตั้งเป็นแอปบนมือถือได้ (PWA)
   ===================================================================== */

import { createApp } from './dist/app.mjs';
import { ASSETS } from './dist/assets.mjs';

const ECHO_WINDOW_MS = 10 * 60 * 1000;   // แก้ฝั่งนี้ไปไม่ถึง 10 นาที แล้วอีกฝั่งส่งแถวเดียวกันมา → ส่งผลสุดท้ายกลับไปยืนยัน
const BATCH_OPS = 100;                    // op ต่อการส่งหนึ่งครั้ง (Apps Script เขียนชีตช้า ก้อนใหญ่จะเกินเวลารอ)
const OUTBOX_ROW_MAX = 1500000;           // SQLite ของ Durable Object เก็บได้ 2 MB ต่อช่อง
const MAX_BODY = 60 * 1024 * 1024;

// LINE OA (เฟส 3): การเรียก LINE ทั้งหมดอยู่ในไฟล์นี้ (โค้ดธุรกิจ .gs เรียกเครือข่ายบน Cloudflare ไม่ได้)
const LINE_API_ORIGIN = 'https://api.line.me';
const LINE_DATA_ORIGIN = 'https://api-data.line.me';
const BLOB_CHUNK = 900000;                       // ตัวอักษร base64 ต่อแถวรูป (แถว SQLite ใน DO ไม่เกิน ~2 MB)
const LINE_SLIP_MAX = 10 * 1024 * 1024;         // สลิปที่ดึงจาก LINE ไม่เกิน 10 MB (นับไบต์ตอนอ่าน)
const LINE_SLIP_MIMES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const LINE_WEBHOOK_MAX = 1024 * 1024;           // เนื้อหา webhook ไม่เกิน 1 MB
const LINE_EVENTS_MAX = 50;                      // เหตุการณ์ต่อคำขอ (LINE ส่งมาไม่กี่รายการ)
const LINE_TOKEN_RE = /^[A-Za-z0-9+\/=_.\-]{40,500}$/;

// สำรองข้อมูลบิลลง Drive (ส่งผ่าน Apps Script)
const TH_OFFSET = 7 * 3600000;                 // เวลาไทย = UTC+7 (ไม่มีเวลาออมแสง) — คิดด้วยเลขล้วน ไม่พึ่ง Date ที่ถูกปรับเป็นเวลาไทยในโค้ดธุรกิจ
const BACKUP_BATCH_B64 = 5 * 1024 * 1024;      // รูปต่อคำขอหนึ่งครั้ง (ตัวอักษร base64 รวมกัน) — รูปเดียวใหญ่กว่านี้ส่งเดี่ยว
const BACKUP_BUDGET_MS = 45000;                // เวลาส่งรูปต่อรอบ — ที่เหลือไปรอบถัดไป (ไม่ให้ alarm ค้างนานจน outbox รอ)
const BACKUP_RETRY_MS = 3600000;               // ล้มเหลว → ลองใหม่ทุก 1 ชั่วโมง
const BACKUP_OLD_GAS_RETRY_MS = 6 * 3600000;   // Apps Script ยังเป็นรุ่นเก่า → เช็กซ้ำทุก 6 ชั่วโมง (ไม่ใช่ความผิดพลาด)
const ORPHAN_MIN_AGE_MS = 30 * 86400000;       // ล้างรูปกำพร้า: ต้องเก่ากว่า 30 วัน (คิวจดมิเตอร์ออฟไลน์อาจถือรหัสรูปไว้นาน ก่อนบันทึกแถว)
const PRIVATE_ORPHAN_MIN_AGE_MS = 86400000;         // ล้างรูปบัตรประชาชนกำพร้า: ต้องเก่ากว่า 1 วัน (แถว TenantDocs เขียนในคำขอเดียวกับรูป)
const BACKUP_JSON_REFRESH_MS = 20 * 3600000;   // ไฟล์ข้อมูลที่ส่งไปแล้วเก่ากว่านี้ ส่งใหม่ แม้รูปบางรูปยังค้าง (รูปเสียรูปเดียวห้ามขวางไฟล์ข้อมูลรายวัน)
const BACKUP_IMG_MAX_FAILS = 5;                // รูปเดียวส่งไม่สำเร็จครบกี่ครั้งแล้วข้าม (ไม่นับว่าสำรองแล้ว — งานล้างรูปกำพร้าจึงไม่ลบ)
const BACKUP_CONTINUE_MS = 120000;             // ส่งรูปยังไม่หมดในรอบเดียว → ทำต่อใน 2 นาที

/* ------------------------------------------------------------------ */
/*  Worker                                                             */
/* ------------------------------------------------------------------ */

export default {
  async fetch(request, env) {
    const stub = env.APP.get(env.APP.idFromName('main'));
    return stub.fetch(request);
  }
};

/* ------------------------------------------------------------------ */
/*  ที่เก็บข้อมูล: ตาราง SQLite ↔ "ชีต" ที่ prelude.js มองเห็น              */
/* ------------------------------------------------------------------ */

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS sheets (name TEXT PRIMARY KEY, ord INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS cells  (sheet TEXT NOT NULL, r INTEGER NOT NULL, v TEXT NOT NULL, PRIMARY KEY (sheet, r));
CREATE TABLE IF NOT EXISTS props  (k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, ops TEXT NOT NULL, n INTEGER NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS rowmeta (sheet TEXT NOT NULL, k TEXT NOT NULL, t INTEGER NOT NULL, src TEXT NOT NULL, del INTEGER NOT NULL,
                                    PRIMARY KEY (sheet, k));
CREATE TABLE IF NOT EXISTS blobs (id TEXT PRIMARY KEY, mime TEXT NOT NULL, data TEXT NOT NULL, size INTEGER NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS blobsent (id TEXT PRIMARY KEY, at INTEGER NOT NULL);
`;

function isDate(v) { return Object.prototype.toString.call(v) === '[object Date]'; }

export class Store {
  /** @param {{exec:Function}} sql  ctx.storage.sql (หรือตัวจำลองตอนทดสอบ) */
  constructor(sql, transactionSync) {
    this.sql = sql;
    this.tx = transactionSync || (fn => fn());
    sql.exec(SCHEMA_SQL);
    this.reset();
  }

  reset() {
    this.sheets = new Map();   // name → { grid, saved: [json] }
    this.dirty = new Set();
    this.props = null;
    this.pending = [];         // ชุด op ที่รอลง outbox ตอน flush
    this.metaQueue = [];       // rowmeta ที่รอบันทึก
  }

  rows(q, ...b) { return this.sql.exec(q, ...b).toArray(); }

  /* ---------- ชีต ---------- */
  encodeRow(row) {
    return JSON.stringify((row || []).map(v => (isDate(v) ? { $d: v.getTime() } : v)));
  }
  decodeRow(text) {
    return JSON.parse(text).map(v => (v && typeof v === 'object' && '$d' in v ? this.makeDate(v.$d) : v));
  }
  hasSheet(name) { return this.sheets.has(name) || this.rows('SELECT 1 FROM sheets WHERE name = ?', name).length > 0; }
  loadSheet(name) {
    const hit = this.sheets.get(name);
    if (hit) return hit.grid;
    if (!this.rows('SELECT 1 FROM sheets WHERE name = ?', name).length) return null;
    const grid = [], saved = [];
    for (const row of this.rows('SELECT r, v FROM cells WHERE sheet = ? ORDER BY r', name)) {
      while (grid.length < row.r) { grid.push([]); saved.push(null); }
      grid[row.r] = this.decodeRow(row.v);
      saved[row.r] = row.v;
    }
    this.sheets.set(name, { grid, saved });
    return grid;
  }
  createSheet(name) {
    if (this.hasSheet(name)) return this.loadSheet(name);
    const ord = (this.rows('SELECT COALESCE(MAX(ord), 0) + 1 AS n FROM sheets')[0] || { n: 1 }).n;
    this.sql.exec('INSERT INTO sheets (name, ord) VALUES (?, ?)', name, ord);
    const grid = [];
    this.sheets.set(name, { grid, saved: [] });
    this.dirty.add(name);
    return grid;
  }
  touchSheet(name) { this.dirty.add(name); }
  sheetNames() { return this.rows('SELECT name FROM sheets ORDER BY ord').map(r => r.name); }

  /* ---------- รูป: เก็บ/เปิด/ลบทีละแถวด้วยรหัส ไม่ผ่านหน่วยความจำของชีต (wipeData ไม่แตะ) ---------- */
  /* แถวหนึ่งเก็บได้ไม่เกิน ~2 MB (ข้อจำกัดของ SQLite ใน Durable Object) — รูปใหญ่กว่า BLOB_CHUNK ตัวอักษรแบ่งเก็บเป็นแถว id#0 id#1 … แล้วแถวหลักจำแค่จำนวนชิ้น (สลิปจาก LINE ใหญ่ได้ถึง 10 MB) */
  blobChunkCount(id) {
    const r = this.rows('SELECT mime, data FROM blobs WHERE id = ?', String(id));
    const m = r.length ? /^@@chunks:(\d{1,4})$/.exec(String(r[0].data)) : null;
    return m ? Number(m[1]) : 0;
  }
  blobDropChunks(id) {
    const n = this.blobChunkCount(id);
    for (let i = 0; i < n; i++) this.sql.exec('DELETE FROM blobs WHERE id = ?', String(id) + '#' + i);
  }
  blobPut(id, mime, data, size) {
    id = String(id); data = String(data);
    const put = (k, d) => this.sql.exec('INSERT OR REPLACE INTO blobs (id, mime, data, size, at) VALUES (?, ?, ?, ?, ?)', k, String(mime), d, Number(size) || 0, Date.now());
    this.tx(() => {                                   // ทุกชิ้น + แถวหลักสำเร็จพร้อมกันหรือไม่เลย
      this.blobDropChunks(id);
      if (data.length <= BLOB_CHUNK) { put(id, data); return; }
      const n = Math.ceil(data.length / BLOB_CHUNK);
      for (let i = 0; i < n; i++) put(id + '#' + i, data.slice(i * BLOB_CHUNK, (i + 1) * BLOB_CHUNK));
      put(id, '@@chunks:' + n);
    });
  }
  blobGet(id) {
    const r = this.rows('SELECT mime, data FROM blobs WHERE id = ?', String(id));
    if (!r.length) return null;
    const m = /^@@chunks:(\d{1,4})$/.exec(String(r[0].data));
    if (!m) return { mime: r[0].mime, data: r[0].data };
    const parts = [];
    for (let i = 0; i < Number(m[1]); i++) {
      const c = this.rows('SELECT mime, data FROM blobs WHERE id = ?', String(id) + '#' + i);
      if (!c.length) return null;
      parts.push(c[0].data);
    }
    return { mime: r[0].mime, data: parts.join('') };
  }
  blobDelete(id) {
    const had = this.rows('SELECT 1 FROM blobs WHERE id = ?', String(id)).length > 0;
    if (had) { this.blobDropChunks(id); this.sql.exec('DELETE FROM blobs WHERE id = ?', String(id)); }
    this.sql.exec('DELETE FROM blobsent WHERE id = ?', String(id));
    return had;
  }

  /* ---------- รูปที่ส่งลง Drive สำเร็จแล้ว (สำรองบิลแบบส่งเฉพาะที่ยังไม่เคยส่ง · งานล้างรูปกำพร้าใช้ blobBackedUp) ---------- */
  blobMarkSent(ids) {
    const at = Date.now();
    for (const id of ids) this.sql.exec('INSERT OR REPLACE INTO blobsent (id, at) VALUES (?, ?)', String(id), at);
  }
  blobExists(id) { return this.rows('SELECT 1 FROM blobs WHERE id = ?', String(id)).length > 0; }
  blobBackedUp(id) { return this.rows('SELECT 1 FROM blobsent WHERE id = ?', String(id)).length > 0; }
  /** รูปที่ยังไม่เคยส่ง (เก่าสุดก่อน) พร้อมขนาดข้อความ base64 — ยังไม่โหลดตัวรูป */
  blobPending(limit) {
    // รูปส่วนตัว (บัตรประชาชน รหัส PID-…) ไม่เคยถูกเลือกส่งลง Drive
    return this.rows("SELECT id, mime, CASE WHEN data LIKE '@@chunks:%' THEN (SELECT SUM(LENGTH(c.data)) FROM blobs c WHERE c.id LIKE blobs.id || '#%') ELSE LENGTH(data) END AS n FROM blobs WHERE id NOT LIKE '%#%' AND id NOT LIKE 'PID-%' AND id NOT LIKE 'LSL-%' AND id NOT IN (SELECT id FROM blobsent) ORDER BY at, id LIMIT ?", limit);
  }
  blobPendingCount() { return (this.rows("SELECT COUNT(*) AS n FROM blobs WHERE id NOT LIKE '%#%' AND id NOT LIKE 'PID-%' AND id NOT LIKE 'LSL-%' AND id NOT IN (SELECT id FROM blobsent)")[0] || { n: 0 }).n; }
  /** รูปบัตรประชาชน (PID-…) ที่เก่ากว่าเวลาที่กำหนด — ผู้สมัครล้างรูปบัตรกำพร้า (ไม่เกี่ยวกับการสำรอง เพราะไม่เคยถูกสำรอง) */
  blobPrivateIds(before) {
    return this.rows("SELECT id FROM blobs WHERE id LIKE 'PID-%' AND id NOT LIKE '%#%' AND at < ? ORDER BY at, id", Number(before)).map(r => r.id);
  }
  /** รูปที่ส่งลง Drive สำเร็จแล้ว และเก่ากว่าเวลาที่กำหนด — ผู้สมัครล้างรูปกำพร้า (ยังไม่ตรวจว่ามีที่อ้างถึงไหม) */
  blobOrphanCandidates(before) {
    return this.rows("SELECT id FROM blobs WHERE id NOT LIKE '%#%' AND id NOT LIKE 'PID-%' AND at < ? AND id IN (SELECT id FROM blobsent) ORDER BY at, id", Number(before)).map(r => r.id);
  }
  blobCount() { return (this.rows('SELECT COUNT(*) AS n FROM blobs')[0] || { n: 0 }).n; }

  /* ---------- Script Properties ---------- */
  loadProps() {
    if (!this.props) {
      this.props = new Map();
      for (const r of this.rows('SELECT k, v FROM props')) this.props.set(r.k, r.v);
    }
    return this.props;
  }
  getProp(k) { const p = this.loadProps(); return p.has(k) ? p.get(k) : null; }
  setProp(k, v) { this.loadProps().set(k, String(v)); this.sql.exec('INSERT OR REPLACE INTO props (k, v) VALUES (?, ?)', k, String(v)); }
  delProp(k) { this.loadProps().delete(k); this.sql.exec('DELETE FROM props WHERE k = ?', k); }

  /* ---------- rowmeta: เวลาที่แต่ละแถวถูกแก้ล่าสุด และใครแก้ ---------- */
  meta(sheet, k) {
    const r = this.rows('SELECT t, src, del FROM rowmeta WHERE sheet = ? AND k = ?', sheet, String(k));
    return r.length ? r[0] : null;
  }
  setMeta(sheet, k, t, src, del) {
    this.sql.exec('INSERT OR REPLACE INTO rowmeta (sheet, k, t, src, del) VALUES (?, ?, ?, ?, ?)', sheet, String(k), t, src, del ? 1 : 0);
  }

  /* ---------- บันทึกทุกอย่างที่ค้างในหน่วยความจำ (หนึ่งรายการ = ทั้งหมดหรือไม่มีเลย) ---------- */
  flush(keyOf) {
    let wrote = 0;
    this.tx(() => {
      for (const name of this.dirty) {
        const s = this.sheets.get(name);
        if (!s) continue;
        const { grid, saved } = s;
        // ตัดแถวว่างท้ายชีต (ชีตจริงก็ไม่นับ) — ไม่ต้องเก็บ
        while (grid.length && !(grid[grid.length - 1] || []).some(v => v !== '' && v !== null && v !== undefined)) grid.pop();
        for (let i = 0; i < grid.length; i++) {
          const text = this.encodeRow(grid[i]);
          if (saved[i] === text) continue;
          this.sql.exec('INSERT OR REPLACE INTO cells (sheet, r, v) VALUES (?, ?, ?)', name, i, text);
          saved[i] = text; wrote++;
        }
        if (saved.length > grid.length) {
          this.sql.exec('DELETE FROM cells WHERE sheet = ? AND r >= ?', name, grid.length);
          saved.length = grid.length; wrote++;
        }
      }
      this.dirty.clear();
      for (const m of this.metaQueue) this.setMeta(m.s, m.k, m.t, m.src, m.del);
      this.metaQueue = [];
      for (const ops of this.pending) {
        for (const op of ops) {
          if (op.k !== undefined && op.r !== undefined) this.setMeta(op.s, op.k, op.t, 'cf', !op.r);
          else if (op.all && keyOf) { const key = keyOf(op.s); op.all.forEach(r => this.setMeta(op.s, r[key], op.t, 'cf', false)); }
        }
        for (const chunk of splitOps(ops, keyOf)) {
          // at = เวลาของ op ที่เก่าสุดในก้อน — ใช้รู้ว่าแถวไหนแก้แล้วแต่ยังส่งไม่ถึงอีกฝั่ง (ดู undeliveredSince)
          const at = chunk.reduce((m, o) => Math.min(m, Number(o.t) || m), Date.now());
          this.sql.exec('INSERT INTO outbox (ops, n, at) VALUES (?, ?, ?)', JSON.stringify(chunk), chunk.length, at);
        }
        wrote++;
      }
      this.pending = [];
      if (wrote) {
        const prev = Number(this.getProp('__data_version') || 0);
        this.setProp('__data_version', String(Math.max(Date.now(), prev + 1)));
      }
    });
    return wrote;
  }

  outboxCount() { return (this.rows('SELECT COUNT(*) AS n FROM outbox')[0] || { n: 0 }).n; }
  /** เวลาของการแก้ที่เก่าสุดที่ยังส่งไม่ถึงอีกฝั่ง (Infinity = ส่งครบแล้ว) */
  undeliveredSince() {
    const r = this.rows('SELECT MIN(at) AS m FROM outbox')[0];
    return r && r.m != null ? Number(r.m) : Infinity;
  }

  /**
   * ล้างข้อมูลทั้งหมด (ก่อนย้ายข้อมูลจาก Apps Script มาตั้งต้นใหม่) — ค่าตั้งของการเชื่อมต่อยังอยู่
   * @param {string[]} [keep] ชื่อตารางที่ไม่ล้าง (ตาราง Bill* มีแต่บน Cloudflare — ล้างแล้วไม่มีที่ไหนกู้คืน)
   */
  wipeData(keep) {
    const ks = (keep || []).map(String);
    const del = (table, col) => ks.length
      ? this.sql.exec('DELETE FROM ' + table + ' WHERE ' + col + ' NOT IN (' + ks.map(() => '?').join(',') + ')', ...ks)
      : this.sql.exec('DELETE FROM ' + table);
    this.tx(() => {
      del('cells', 'sheet');
      del('sheets', 'name');
      del('rowmeta', 'sheet');
      this.sql.exec('DELETE FROM outbox');
      this.sql.exec("DELETE FROM props WHERE k NOT IN ('SYNC_SECRET','GAS_URL','GAS_SHEET_URL','__data_version') AND k NOT LIKE '__setup%' AND k NOT LIKE '\\_\\_bbk%' ESCAPE '\\' AND k NOT LIKE 'BILL\\_%\\_HW\\_%' ESCAPE '\\' AND k NOT LIKE 'LINE\\_%' ESCAPE '\\' AND k NOT LIKE 'DOC\\_%' ESCAPE '\\'");
    });
    this.reset();
  }
}

/** op ชุดใหญ่เกินช่องเดียวของ SQLite → แบ่งเป็นหลายแถว (ลำดับเดิม) */
function splitOps(ops, keyOf) {
  const out = [];
  let cur = [], size = 2;
  for (const op of ops) {
    let pieces = [op];
    const text = JSON.stringify(op);
    if (text.length > OUTBOX_ROW_MAX && op.all) {
      // เขียนทั้งชีตที่ใหญ่มาก: ส่ง "ล้างแล้วใส่ก้อนแรก" ตามด้วยแถวที่เหลือทีละแถว ผลลัพธ์เหมือนกัน
      const per = Math.max(1, Math.floor(op.all.length * OUTBOX_ROW_MAX / text.length / 2));
      pieces = [{ s: op.s, all: op.all.slice(0, per), t: op.t }];
      const key = keyOf ? keyOf(op.s) : 'id';
      op.all.slice(per).forEach(r => pieces.push({ s: op.s, k: String(r[key]), r, t: op.t }));
    }
    for (const p of pieces) {
      const len = JSON.stringify(p).length + 1;
      if (cur.length && size + len > OUTBOX_ROW_MAX) { out.push(cur); cur = []; size = 2; }
      cur.push(p); size += len;
    }
  }
  if (cur.length) out.push(cur);
  return out;
}

/* ------------------------------------------------------------------ */
/*  Durable Object                                                     */
/* ------------------------------------------------------------------ */

export class MCornerAP {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env || {};
    const st = ctx.storage;
    this.store = new Store(st.sql, st.transactionSync ? fn => st.transactionSync(fn) : null);
    this.origin = '';
    this.delivering = null;
    this.backingUp = null;
    this.bbkArmed = false;
    this.lineDelivering = null;
    this.lineAgain = false;
    this.lineKickPending = false;
    this.bbk = { batch: BACKUP_BATCH_B64, budget: BACKUP_BUDGET_MS };
    this.boot();
  }

  /** สร้างตัวรันโค้ดของระบบ (ทำใหม่หลังย้ายข้อมูล เพื่อล้างค่าที่จำไว้ในหน่วยความจำ) */
  boot() {
    const self = this, store = this.store;
    const host = {
      loadSheet: n => store.loadSheet(n),
      createSheet: n => store.createSheet(n),
      touchSheet: n => store.touchSheet(n),
      sheetNames: () => store.sheetNames(),
      getProp: k => store.getProp(k),
      setProp: (k, v) => store.setProp(k, v),
      delProp: k => store.delProp(k),
      origin: () => self.origin,
      enqueue: ops => { if (ops && ops.length) store.pending.push(ops); },
      kick: () => { self.later(self.deliver()); },
      dataVersion: () => Number(store.getProp('__data_version') || 0),
      blobPut: (id, mime, data, size) => store.blobPut(id, mime, data, size),
      blobGet: id => store.blobGet(id),
      blobDelete: id => store.blobDelete(id),
      blobBackedUp: id => store.blobBackedUp(id),
      syncStatus: () => self.status(true),
      lineKick: () => { self.lineKickPending = true; }   // มีข้อความ LINE เข้าคิว → ส่งหลังบันทึกสำเร็จ (commit)
    };
    this.app = createApp(host);
    store.makeDate = this.app.makeDate;
  }

  later(p) {
    p = Promise.resolve(p).catch(e => console.error('background:', e && e.stack || e));
    if (this.ctx.waitUntil) { try { this.ctx.waitUntil(p); } catch (e) { /* บาง runtime ไม่มี */ } }
    return p;
  }

  paired() { return !!(this.store.getProp('SYNC_SECRET') && this.store.getProp('GAS_URL')); }

  /** บันทึกลงฐานข้อมูล แล้วถ้ามีของต้องส่ง ส่งทันที (ไม่ต้องรอ) + ตั้ง alarm กันพลาด */
  commit() {
    const hadPending = this.store.pending.length > 0;
    try {
      this.store.flush(name => this.app.syncKey(name));
    } catch (e) {
      // บันทึกไม่ผ่าน — ทิ้งของในหน่วยความจำ กลับไปเชื่อฐานข้อมูล
      this.store.reset();
      this.boot();
      throw e;
    }
    if (hadPending && this.paired()) {
      this.later(this.ensureAlarm(20000));
      this.later(this.deliver());
    }
    if (this.lineKickPending) { this.lineKickPending = false; this.later(this.ensureAlarm(60000)); this.later(this.deliverLine()); }   // ตั้ง alarm กันไว้ก่อน (ถ้าโปรเซสหายกลางทาง alarm จะมาส่งต่อ)   // ส่งหลังบันทึกสำเร็จเท่านั้น — ถ้ารอบนั้นถูกย้อนกลับ ข้อความจะไม่ถูกส่ง
  }

  async ensureAlarm(ms) {
    try {
      const cur = await this.ctx.storage.getAlarm();
      const at = Date.now() + ms;
      if (!cur || cur > at) await this.ctx.storage.setAlarm(at);
    } catch (e) { /* ตอนทดสอบไม่มี alarm */ }
  }

  /**
   * alarm ตัวเดียวใช้ทั้งส่ง outbox และสำรองบิล: ส่ง outbox ก่อนเสมอ แล้วตั้ง alarm ลองใหม่ของ outbox "ก่อน" เริ่มสำรอง
   * (การสำรองจำกัดเวลาต่อรอบ และ commit() ส่ง outbox เองทันทีที่มีการแก้ไขอยู่แล้ว — outbox จึงไม่รอการสำรอง)
   */
  async alarm() {
    await this.deliver();
    try { await this.deliverLine(); } catch (e) { console.error('deliverLine:', e && e.stack || e); }   // ข้อความ LINE ที่ค้างคิว (ลองใหม่หลังรอ)
    if (this.store.outboxCount() > 0) {
      const fails = Number(this.store.getProp('__fail_count') || 0);
      await this.ensureAlarm(Math.min(5 * 60000, 15000 * Math.pow(2, Math.min(fails, 5))));
    }
    try {
      if (this.paired()) {
        const next = Number(this.store.getProp('__bbk_next') || 0);
        if (next && Date.now() >= next) await this.billBackupRun({});
      }
    } catch (e) { console.error('billBackup:', e && e.stack || e); }
    try {
      if (this.paired()) {
        const nx = Number(this.store.getProp('__line_next') || 0);
        if (nx && Date.now() >= nx) await this.lineRemindRun();
      }
    } catch (e) { console.error('lineRemind:', e && e.stack || e); }
    try { if (this.paired() && this.app.tenancyAutoEnd() > 0) this.commit(); } catch (e) { console.error('tenancyAutoEnd:', e && e.stack || e); }   // ผู้เช่าที่ถึงวันย้ายออกแล้ว → จบการเข้าพัก (idempotent)
    try { if (this.app.lineSlipCleanup() > 0) this.commit(); } catch (e) { console.error('lineSlipCleanup:', e && e.stack || e); }   // รูปสลิปจาก LINE ที่หมดอายุ/ไม่ใช้แล้ว
    try { if (this.paired()) this.cleanupPrivateBlobs(); } catch (e) { console.error('cleanupPrivateBlobs:', e && e.stack || e); }   // รูปบัตรกำพร้า: ล้างทุกรอบ alarm ไม่ต้องรอสำรอง Drive สำเร็จ
    try { await this.armBackup(true); } catch (e) { /* ตอนทดสอบไม่มี alarm */ }
    try { await this.armLineRemind(); } catch (e) { /* ตอนทดสอบไม่มี alarm */ }
  }

  /* ---------- เตือนบิลทาง LINE รายวัน ---------- */

  /** นัดงานเตือนครั้งถัดไป (ชั่วโมงไทยตามค่าตั้ง bill_line_remind_hour) · มีการตั้ง LINE แล้วเท่านั้น */
  async armLineRemind() {
    if (!this.paired() || !this.app.lineConfigured()) return;
    const s = this.store, hour = this.app.lineRemindHour();
    let next = Number(s.getProp('__line_next') || 0);
    if (!next || s.getProp('__line_hour') !== String(hour)) {
      next = nextBackupAt(Date.now(), hour);
      s.setProp('__line_next', String(next)); s.setProp('__line_hour', String(hour));
    }
    await this.ensureAlarm(Math.max(1000, next - Date.now()));
  }

  /** ถึงเวลานัด: โควตาล่าสุด → ใส่คิวข้อความเตือน → ส่ง · แล้วนัดวันถัดไป (วันที่พลาดไม่ย้อนส่ง) */
  async lineRemindRun() {
    const s = this.store;
    try {
      await this.lineQuotaRefresh();
      this.app.lineRemindRun({});
      this.commit();
      await this.deliverLine();
    } finally {
      s.setProp('__line_next', String(nextBackupAt(Date.now(), this.app.lineRemindHour())));
    }
  }

  /* ---------- สำรองข้อมูลบิล (ตาราง Bill* + รูป) ลง Drive ผ่าน Apps Script ---------- */

  /** จดเวลาสำรองครั้งถัดไป (ถ้ายังไม่มี) และตั้ง alarm ให้ — ทำเฉพาะเมื่อจับคู่แล้ว */
  async armBackup(force) {
    if (!this.paired()) return;
    const s = this.store;
    let next = Number(s.getProp('__bbk_next') || 0);
    const hour = this.app.billBackupConfig().hour;
    // เปลี่ยนชั่วโมงสำรองในตั้งค่า → คำนวณนัดใหม่ทันที (เฉพาะตอนที่นัดเป็นรอบรายวันปกติ ไม่ใช่รอลองใหม่/ทำต่อ)
    const usedHour = s.getProp('__bbk_hour');
    if (!next || (usedHour !== null && usedHour !== String(hour))) {
      next = nextBackupAt(Date.now(), hour);
      s.setProp('__bbk_next', String(next));
      s.setProp('__bbk_hour', String(hour));
      this.bbkArmed = false;
    }
    if (this.bbkArmed && !force) return;
    this.bbkArmed = true;
    await this.ensureAlarm(Math.max(1000, next - Date.now()));
  }

  /** เริ่มสำรอง (ถ้ากำลังสำรองอยู่แล้ว ใช้งานเดิมต่อ ไม่เริ่มซ้อน) */
  billBackupRun(opts) {
    if (this.backingUp) return this.backingUp;
    const run = (async () => {
      await null;
      try { return await this.doBillBackup(!!(opts && opts.manual)); }
      catch (e) {
        // พังกลางทางก่อนจบ (เช่น เตรียมข้อมูลไม่ได้) — ต้องนัดลองใหม่ใน 1 ชม. ไม่งั้น alarm จะวนทุกวินาที
        const msg = String(e && e.message || e).slice(0, 200);
        console.error('billBackup:', e && e.stack || e);
        const s = this.store;
        s.delProp('__bbk_old'); s.delProp('__bbk_hour');
        s.setProp('__bbk_err', stamp() + ' · ' + msg);
        s.setProp('__bbk_next', String(Date.now() + BACKUP_RETRY_MS));
        this.bbkArmed = false;
        try { await this.armBackup(true); } catch (e2) { /* ตอนทดสอบไม่มี alarm */ }
        return { ok: false, error: msg };
      }
    })();
    this.backingUp = run;
    const clear = () => { if (this.backingUp === run) this.backingUp = null; };
    run.then(clear, clear);
    return run;
  }

  /** เลือกรูปที่ยังไม่เคยส่ง รวมกันไม่เกินขนาดต่อคำขอ แล้วโหลดตัวรูปมา */
  nextBlobBatch(skip) {
    const out = [];
    let size = 0;
    for (const r of this.store.blobPending(200 + skip.size)) {
      if (skip.has(r.id)) continue;
      if (out.length && size + r.n > this.bbk.batch) break;
      const b = this.store.blobGet(r.id);
      if (!b) continue;
      out.push({ id: r.id, mime: b.mime, data: b.data });
      size += r.n;
    }
    return out;
  }

  async doBillBackup(manual) {
    const s = this.store, t0 = Date.now();
    if (!this.paired()) return { ok: false, error: 'ยังไม่ได้เชื่อมกับ Apps Script' };
    if (manual) { s.delProp('__bbk_cont'); s.delProp('__bbk_imgfail'); }
    let err = '';
    const fail = e => { err = String(e || 'ไม่สำเร็จ'); };
    // 1) ไฟล์ข้อมูล (ครั้งเดียวต่อรอบ — ถ้าส่งแล้วแต่รูปยังไม่หมด รอบต่อไปส่งเฉพาะรูป ไม่สร้างไฟล์ซ้ำ)
    const contAt = Number(s.getProp('__bbk_cont') || 0);
    if (!contAt || t0 - contAt > BACKUP_JSON_REFRESH_MS) {
      let dump = null;
      try { dump = this.app.billBackupDump(); } catch (e) { fail('เตรียมข้อมูลบิลไม่สำเร็จ: ' + String(e && e.message || e).slice(0, 160)); }
      if (dump) {
        const name = billFileName(Date.now());
        const r = await this.callGas({ op: 'billBackup', kind: 'json', name, content: JSON.stringify(dump), counts: dump.counts });
        if (r.ok) { s.setProp('__bbk_cont', String(Date.now())); s.setProp('__bbk_file', name); } else fail(r.error);
      }
    }
    // 2) รูป: เฉพาะที่ยังไม่เคยส่งสำเร็จ ทีละชุด จนหมดหรือหมดเวลาของรอบนี้
    const fails = this.imgFails();
    const skip = new Set(Object.keys(fails).filter(id => fails[id] >= BACKUP_IMG_MAX_FAILS));
    let imgErr = '';
    while (!err && Date.now() - t0 < this.bbk.budget) {
      const batch = this.nextBlobBatch(skip);
      if (!batch.length) break;
      const r = await this.callGas({ op: 'billBackup', kind: 'images', images: batch });
      if (!r.ok) { fail(r.error); break; }
      const asked = new Set(batch.map(b => b.id));
      const done = new Set((Array.isArray(r.done) ? r.done : []).filter(id => asked.has(id)));
      s.blobMarkSent([...done]);
      for (const b of batch) if (!done.has(b.id)) skip.add(b.id);
      for (const id of done) delete fails[id];
      // นับครั้งที่ล้มทุกรูปที่ไม่สำเร็จ (ทั้งที่ Apps Script บอกว่าล้ม และที่ไม่ได้ตอบมาเลย) — ครบ 5 ครั้งจะข้าม ไม่วนส่งซ้ำไม่จบ
      const notDone = batch.filter(b => !done.has(b.id));
      if (notDone.length) {
        for (const b of notDone) fails[b.id] = (fails[b.id] || 0) + 1;
        s.setProp('__bbk_imgfail', JSON.stringify(fails));
        const listed = Array.isArray(r.failed) ? r.failed.filter(f => f && asked.has(f.id)) : [];
        imgErr = 'ส่งรูปไม่สำเร็จ ' + notDone.length + ' รูป' + (listed.length ? ': ' + listed.slice(0, 2).map(f => f.error).join(' | ') : '');
      } else if (Object.keys(fails).length) {
        s.setProp('__bbk_imgfail', JSON.stringify(fails));
      }
      if (!done.size) { imgErr = imgErr || 'Apps Script ไม่ได้บันทึกรูป'; break; }
    }
    if (!err && imgErr) err = imgErr;

    const now = Date.now();
    let next;
    if (err) {
      const old = /ไม่รู้จักคำสั่ง/.test(err);   // Apps Script รุ่นเก่ายังไม่มีคำสั่งสำรองบิล — ไม่ใช่ซิงก์พัง ไม่แตะ outbox / SYNC_LAST_ERROR
      if (old) { s.setProp('__bbk_old', '1'); s.setProp('__bbk_err', stamp() + ' · รออัปเดต Apps Script'); }
      else { s.delProp('__bbk_old'); s.setProp('__bbk_err', stamp() + ' · ' + err.slice(0, 300)); }
      next = now + (old ? BACKUP_OLD_GAS_RETRY_MS : BACKUP_RETRY_MS);
      s.delProp('__bbk_hour');
    } else if (this.pendingSendable() > 0) {
      next = now + BACKUP_CONTINUE_MS;   // หมดเวลาของรอบนี้ — ทยอยส่งรูปที่เหลือต่อ
      s.delProp('__bbk_hour');
    } else {
      s.setProp('__bbk_ok', stamp());
      s.setProp('__bbk_ok_at', String(now));
      s.delProp('__bbk_err'); s.delProp('__bbk_old'); s.delProp('__bbk_cont');
      this.cleanupOrphanBlobs();   // สำรองครบทั้งไฟล์ข้อมูลและรูปแล้วเท่านั้นจึงล้าง
      const hour = this.app.billBackupConfig().hour;
      next = nextBackupAt(now, hour);
      s.setProp('__bbk_hour', String(hour));
    }
    s.setProp('__bbk_next', String(next));
    this.bbkArmed = false;
    try { await this.armBackup(true); } catch (e) { /* ตอนทดสอบไม่มี alarm */ }
    return { ok: !err, error: err };
  }

  /**
   * ล้างรูปกำพร้าบนตัวหลัก (เรียกท้ายการสำรองรายวันที่สำเร็จครบเท่านั้น)
   * ลบเฉพาะรูปที่ (ก) ไม่มีแถว/ค่าตั้งใดอ้างถึง (ข) เก่ากว่า 30 วัน (ค) ส่งลง Drive สำเร็จแล้ว
   * ตรวจที่อ้างถึงไม่ได้ (error) = ไม่ลบอะไรเลย · รูปรุ่นเก่าในชีต BillFiles ไม่แตะ
   */
  cleanupOrphanBlobs() {
    const s = this.store;
    let nPriv = 0;
    try { nPriv = this.cleanupPrivateBlobs(); } catch (e) { console.error('cleanupPrivateBlobs:', e && e.stack || e); }
    try {
      const cands = s.blobOrphanCandidates(Date.now() - ORPHAN_MIN_AGE_MS);
      if (!cands.length) return 0;
      const refs = this.app.billImageRefsAmong(cands);
      if (!refs || typeof refs !== 'object') return 0;   // ได้ค่าแปลก = ตรวจไม่ได้ ไม่ลบอะไรเลย
      let n = 0;
      for (const id of cands) {
        if (refs[id] === true || !s.blobBackedUp(id)) continue;
        if (s.blobDelete(id)) n++;
      }
      if (n) {
        try { this.app.log('ล้างรูปที่ไม่ได้ใช้บนตัวหลัก', 'รูปบิล/มิเตอร์', 'ลบ ' + n + ' รูป (ไม่มีที่อ้างถึง เก่ากว่า 30 วัน และสำรองลง Drive แล้ว)'); this.commit(); }
        catch (e) { console.error('orphanLog:', e && e.message || e); }
      }
      return n;
    } catch (e) {
      console.error('cleanupOrphanBlobs:', e && e.stack || e);
      return 0;
    }
  }

  /**
   * ล้างรูปบัตรประชาชน (PID-…) ที่ไม่มีแถว TenantDocs ใช้งานอยู่ (ลบแล้ว/แถวหาย) และเก่ากว่า 1 วัน — ไม่ขึ้นกับการสำรอง (รูปเหล่านี้ไม่เคยถูกสำรอง)
   * ตรวจที่อ้างถึงไม่ได้ (error/ค่าแปลก) = ไม่ลบอะไรเลย · รูปที่ยังมีแถวใช้งานอยู่ไม่ถูกแตะเด็ดขาด
   */
  cleanupPrivateBlobs() {
    const s = this.store;
    const ids = s.blobPrivateIds(Date.now() - PRIVATE_ORPHAN_MIN_AGE_MS);
    if (!ids.length) return 0;
    const refs = this.app.tenantDocRefsAmong(ids);
    if (!refs || typeof refs !== 'object') return 0;
    let n = 0;
    for (const id of ids) { if (refs[id] === true) continue; if (s.blobDelete(id)) n++; }
    if (n) { try { this.app.log('ล้างรูปบัตรประชาชนที่ไม่ได้ใช้บนตัวหลัก', 'รูปบัตร', 'ลบ ' + n + ' รูป'); this.commit(); } catch (e) { console.error('privOrphanLog:', e && e.message || e); } }
    return n;
  }

  /** รูปที่เคยส่งไม่สำเร็จ { รหัส: จำนวนครั้ง } — ตัดรหัสที่ไม่มีรูปแล้วหรือส่งสำเร็จแล้วทิ้ง */
  imgFails() {
    let f = {};
    try { f = JSON.parse(this.store.getProp('__bbk_imgfail') || '{}') || {}; } catch (e) { f = {}; }
    const out = {};
    for (const id of Object.keys(f)) if (this.store.blobExists(id) && !this.store.blobBackedUp(id)) out[id] = f[id];
    return out;
  }
  /** รูปที่ถูกข้ามเพราะส่งไม่ได้ครบกำหนด (ไม่ถูกนับว่าสำรองแล้ว) */
  skippedImages() {
    const f = this.imgFails();
    return Object.keys(f).filter(id => f[id] >= BACKUP_IMG_MAX_FAILS).length;
  }
  /** รูปที่ยังรอส่งและยังควรลอง (ไม่รวมที่ถูกข้าม) */
  pendingSendable() { return Math.max(0, this.store.blobPendingCount() - this.skippedImages()); }

  billBackupStatus() {
    const s = this.store;
    const next = Number(s.getProp('__bbk_next') || 0);
    return {
      paired: this.paired(),
      running: !!this.backingUp,
      lastOk: s.getProp('__bbk_ok') || '',
      lastError: s.getProp('__bbk_err') || '',
      oldScript: s.getProp('__bbk_old') === '1',
      lastFile: s.getProp('__bbk_file') || '',
      pendingImages: this.pendingSendable(),
      skippedImages: this.skippedImages(),
      totalImages: s.blobCount(),
      continuing: !!s.getProp('__bbk_cont'),
      next: next ? stamp(next) : '',
      hour: this.paired() ? this.app.billBackupConfig().hour : 2
    };
  }

  /* ---------- ส่ง outbox ไป Apps Script (ทีละชุด ตามลำดับ) ---------- */
  deliver() {
    if (this.delivering) return this.delivering;
    const run = (async () => {
      await null;   // ให้ this.delivering ถูกตั้งก่อนเริ่มทำงานเสมอ
      try {
        while (this.paired()) {
          const rows = this.store.rows('SELECT id, ops, n FROM outbox ORDER BY id LIMIT 200');
          if (!rows.length) break;
          let ops = [], last = 0, size = 0;
          for (const r of rows) {
            if (ops.length && (ops.length + r.n > BATCH_OPS || size + r.ops.length > 8 * OUTBOX_ROW_MAX)) break;
            // _o = เลขแถวในคิว — Apps Script จำเลขที่ทำแล้ว ส่งซ้ำ (คำตอบหาย/เกินเวลา) ก็ไม่ทำซ้ำ
            ops = ops.concat(JSON.parse(r.ops).map(o => Object.assign({ _o: r.id }, o))); last = r.id; size += r.ops.length;
          }
          const res = await this.callGas({ op: 'apply', schemaVersion: this.app.schemaVersion, ops });
          if (!res.ok) {
            this.store.setProp('SYNC_LAST_ERROR', stamp() + ' · ' + res.error);
            this.store.setProp('__fail_count', String(Number(this.store.getProp('__fail_count') || 0) + 1));
            break;
          }
          this.store.sql.exec('DELETE FROM outbox WHERE id <= ?', last);
          this.store.setProp('SYNC_LAST_OK', stamp());
          this.store.delProp('__fail_count');
        }
      } finally {
        if (this.store.outboxCount() > 0) await this.ensureAlarm(15000);
      }
    })();
    this.delivering = run;
    run.then(() => { if (this.delivering === run) this.delivering = null; },
             () => { if (this.delivering === run) this.delivering = null; });
    return run;
  }

  /** POST ไป Apps Script (/exec) — Google ตอบกลับด้วยการพาไปอีกที่อยู่หนึ่ง fetch ตามไปให้เอง */
  async callGas(body, url) {
    url = url || this.store.getProp('GAS_URL');
    if (!url) return { ok: false, error: 'ยังไม่ได้เชื่อมกับ Apps Script' };
    if (body.op !== 'pair') body = Object.assign({ secret: this.store.getProp('SYNC_SECRET') }, body);
    try {
      const res = await fetch(url, {
        method: 'POST', redirect: 'follow',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(body.op === 'export' ? 120000 : 90000)
      });
      const text = await res.text();
      let data;
      try { data = JSON.parse(text); } catch (e) {
        return { ok: false, error: 'Apps Script ตอบกลับไม่ใช่ข้อมูล (HTTP ' + res.status + ') — ตรวจว่า Deploy เป็นเว็บแอปที่ "ทุกคน" เข้าถึงได้ และอัปเดตโค้ดเป็นรุ่นล่าสุดแล้ว' };
      }
      if (!data || typeof data !== 'object') return { ok: false, error: 'Apps Script ตอบกลับไม่ถูกต้อง' };
      if (!data.ok && !data.error) data.error = 'Apps Script ตอบกลับว่าไม่สำเร็จ';
      return data;
    } catch (e) {
      return { ok: false, error: 'ติดต่อ Apps Script ไม่ได้: ' + String(e && e.message || e).slice(0, 200) };
    }
  }

  /* ---------- รับการเปลี่ยนแปลงจาก Apps Script ---------- */
  applyFromPeer(ops) {
    const store = this.store, app = this.app, now = Date.now();
    const sendBack = new Map();   // "ชีต\tรหัส" → ต้องส่งสภาพล่าสุดของฝั่งนี้กลับไป
    // แถวที่ฝั่งนี้แก้แล้วแต่ยังค้างในคิว ถือว่า "ใหม่กว่า" ข้อมูลทั้งชีตที่อีกฝั่งส่งมาเสมอ
    // (เวลาของชุดทั้งชีตคือเวลาที่อ่านชีต ซึ่งอาจหลังการแก้ของเรา แต่ชีตนั้นยังไม่มีการแก้ของเรา)
    const since = store.undeliveredSince();
    const ours = (m, t) => m.t > t || (m.src === 'cf' && m.t >= since);
    const accepted = [];
    const key = (s, k) => s + '\t' + k;
    const opts = {
      accept: op => {
        if (op.k === undefined) return true;
        const m = store.meta(op.s, op.k);
        if (!m || op.t >= m.t) {
          if (m && m.src === 'cf' && now - m.t < ECHO_WINDOW_MS) sendBack.set(key(op.s, op.k), { s: op.s, k: op.k });
          accepted.push(op);
          return true;
        }
        sendBack.set(key(op.s, op.k), { s: op.s, k: op.k });   // ของเราใหม่กว่า — บอกอีกฝั่งให้ตามเรา
        return false;
      },
      keepNewer: (name, k, t) => {
        const m = store.meta(name, k);
        if (m && !m.del && ours(m, t)) { sendBack.set(key(name, k), { s: name, k }); return true; }
        return false;
      },
      dropIncoming: (name, k, t) => {
        const m = store.meta(name, k);
        if (m && m.del && ours(m, t)) { sendBack.set(key(name, k), { s: name, k }); return true; }
        return false;
      },
      failed: []
    };
    let n = 0;
    try {
      n = app.applyOps(ops, opts);
    } catch (e) {
      // applyOps ข้าม op ที่พังทีละตัวอยู่แล้ว มาถึงตรงนี้คือพังทั้งก้อน — บันทึกเท่าที่ทำไปแล้วก่อนโยนต่อ
      this.commit();
      throw e;
    }
    if (opts.failed.length) {
      store.setProp('SYNC_LAST_ERROR', stamp() + ' · ข้าม ' + opts.failed.length + ' รายการที่รับจาก Apps Script: ' +
        opts.failed.slice(0, 3).map(f => f.s + '/' + (f.k || '') + ' ' + f.error).join(' | ').slice(0, 300));
    }
    for (const op of accepted) store.metaQueue.push({ s: op.s, k: op.k, t: op.t, src: 'gas', del: !op.r });
    const settingsTouched = ops.some(o => o && o.s === 'Settings');
    if (sendBack.size) {
      const back = [];
      for (const { s, k } of sendBack.values()) {
        const row = app.findRow(s, k);
        const m = store.meta(s, k);
        back.push({ s, k: String(k), r: row ? app.rowOut(s, row) : null, t: Math.max(m ? m.t : 0, now) });
      }
      // ส่งกลับในนามฝั่งนี้ (เวลาใหม่) — อีกฝั่งจะได้สภาพเดียวกับเรา
      store.pending.push(back);
    }
    this.commit();
    if (settingsTouched) this.later(this.armBackup(true));   // ค่าตั้งเปลี่ยนจากฝั่ง Apps Script (เช่น backup_hour)
    return n;
  }

  /* ---------- สถานะ ---------- */
  status(detail) {
    const s = this.store;
    const url = s.getProp('GAS_URL') || '';
    const out = {
      platform: 'cloudflare',
      paired: this.paired(),
      pending: s.outboxCount(),
      lastOk: s.getProp('SYNC_LAST_OK') || '',
      lastError: s.getProp('SYNC_LAST_ERROR') || '',
      pairedAt: s.getProp('__setup_paired_at') || '',
      version: this.app.version
    };
    out.peer = detail ? url : url.replace(/(\/macros\/s\/.{6}).*(.{6}\/exec)$/, '$1…$2');
    if (detail) out.sheetUrl = s.getProp('GAS_SHEET_URL') || '';
    return out;
  }

  /* ------------------------------------------------------------------ */
  /*  HTTP                                                                */
  /* ------------------------------------------------------------------ */

  async fetch(request) {
    const url = new URL(request.url);
    this.origin = url.origin;
    if (!this.lineRemindArmed) { this.lineRemindArmed = true; this.later(this.armLineRemind()); }   // นัดงานเตือนบิลทาง LINE รายวัน (ครั้งเดียวหลังตื่น)
    if (!this.bbkArmed) this.later(this.armBackup());   // ตั้งเวลาสำรองบิลรายวัน (ทำครั้งเดียวหลังตื่น)
    const path = url.pathname.replace(/\/+$/, '') || '/';
    try {
      if (request.method === 'GET' || request.method === 'HEAD') {
        if (path === '/') return this.page(url, 'main');
        if (path === '/rent') {
          // หน้าเว็บบิลค่าเช่า — เปิดผ่านเว็บ m-corner-rent เท่านั้น (rent/server.mjs ส่งต่อมาพร้อมหัว X-Via-Rent)
          // เปิดตรงที่นี่ = พาไปเว็บนั้น จะได้มี manifest/ไอคอน/การล็อกอินของเว็บบิลค่าเช่าเอง
          if (!request.headers.get('x-via-rent') && this.env.RENT_URL) {
            return Response.redirect(String(this.env.RENT_URL).replace(/\/+$/, '') + '/' + url.search, 302);
          }
          return this.page(url, 'rent');
        }
        if (/^\/d\/[A-Za-z0-9]{1,64}$/.test(path)) return html(ASSETS.docHtml, SIGN_PAGE_HEADERS);   // หน้าดูเอกสารสาธารณะ (ใบแจ้งหนี้ผ่าน LINE): หน้าเปล่าคงที่ ข้อมูลมาทาง POST /d/api ด้วย token
        if (/^\/sign\/[A-Za-z0-9]{1,64}$/.test(path)) return html(ASSETS.signHtml, SIGN_PAGE_HEADERS);   // หน้าเซ็นสัญญา: หน้าเปล่าคงที่ ข้อมูลมาทาง POST /sign/api ด้วยกุญแจเท่านั้น
        if (path === '/setup') return html(ASSETS.setup, { 'Cache-Control': 'no-store' });
        if (path === '/healthz') return json({ ok: true, version: this.app.version, paired: this.paired() });
        const asset = ASSETS.files[path];
        if (asset) return new Response(asset.body, { headers: Object.assign({ 'Content-Type': asset.type, 'Cache-Control': asset.cache }, SECURITY_HEADERS) });
        return new Response('ไม่พบหน้านี้', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
      if (request.method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      if (path === '/line/webhook') return await this.handleLineWebhook(request);   // ก่อน readJson: ต้องใช้เนื้อหาดิบตรวจลายเซ็น
      const body = await readJson(request);
      if (body.adminKey !== undefined) body.adminKey = keyFrom(body.adminKey);
      if (this.pairing && (path === '/api' || path === '/sync/apply')) {
        // กำลังย้ายข้อมูลตั้งต้นใหม่ — ของที่เขียนตอนนี้จะถูกล้างทิ้งพร้อมข้อมูลเก่า จึงไม่รับไว้ก่อน
        // (Apps Script จะเก็บเข้าคิวแล้วส่งใหม่เอง หน้าเว็บขึ้นข้อความให้รอแล้วกดใหม่)
        return json({ ok: false, error: 'ระบบกำลังย้ายข้อมูลจาก Apps Script — รอสักครู่แล้วลองอีกครั้ง' });
      }
      if (path === '/sign/api') return this.handleSign(request, body);
      if (path === '/d/api') return this.handleDoc(request, body);
      if (path === '/api') return json(await this.handleApi(body));
      if (path === '/sync/apply') return json(this.handleSyncApply(body));
      if (path === '/setup/status') return json(await this.setupStatus(body));
      if (path === '/setup/pair') return json(await this.setupPair(body));
      if (path === '/setup/verify') return json(await this.setupVerify(body));
      if (path === '/setup/push') return json(await this.setupPush(body));
      return json({ ok: false, error: 'ไม่พบคำสั่งนี้' }, 404);
    } catch (e) {
      if (!e || !e.status || e.status >= 500) console.error(path, e && e.stack || e);
      return json({ ok: false, error: String(e && e.message || e) }, e && e.status || 500);
    }
  }

  /** @param {'main'|'rent'} edition  ระบบหลัก หรือ เว็บบิลค่าเช่า (ข้อมูลชุดเดียวกัน ต่างกันที่เมนู) */
  page(url, edition) {
    if (!this.paired()) {
      if (edition === 'rent') return new Response('ระบบยังไม่ได้ตั้งค่า', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      return Response.redirect(this.origin + '/setup', 302);
    }
    const vars = this.app.page(url.searchParams.get('key') || '');
    this.commit();
    // ลิงก์ข้ามไปอีกเว็บ (มุมล่างซ้ายของเมนู)
    let links;
    if (edition === 'rent') {
      vars.appName = 'M Corner Rent';
      vars.subtitle = 'ระบบบิลค่าเช่า';
      links = { MAIN_URL: this.origin };
    } else {
      links = { RENT_URL: String(this.env.RENT_URL || '') };
    }
    const inject = '<script>' + Object.keys(links).map(k => 'var ' + k + ' = ' +
      JSON.stringify(links[k]).replace(/</g, '\\u003c') + ';').join('') + '</script>\n';
    const out = (edition === 'rent' ? ASSETS.rentIndex : ASSETS.index)
      .replace(/<\?!=\s*(\w+)\s*\?>/g, (m, k) => String(vars[k] == null ? '' : vars[k]))
      .replace(/<\?=\s*(\w+)\s*\?>/g, (m, k) => escapeHtml(vars[k]))
      .replace('</head>', inject + '</head>');
    return html(out, { 'Cache-Control': 'no-store' });
  }

  /** ทางสาธารณะของหน้าเซ็นสัญญา — รับได้แค่ sign.view / sign.submit (signPublic_ ปฏิเสธอย่างอื่น) ไม่มี session ไม่เข้า api() */
  handleSign(request, body) {
    if (!this.paired()) return json({ ok: false, error: 'ระบบยังไม่พร้อม' }, 503);
    const ip = request.headers.get('cf-connecting-ip');
    const ua = String(request.headers.get('user-agent') || '').slice(0, 200);
    const clean = { action: body.action, token: body.token, photo: body.photo, name: body.name, consent: body.consent, signature: body.signature, contractHash: body.contractHash, conditionHash: body.conditionHash };
    const res = this.app.signPublic(clean, { ip, ua });
    this.commit();
    const out = res.ok ? { ok: true, data: res.data } : { ok: false, error: res.error, changed: res.changed === true };
    const r = json(out, res.ok ? 200 : (res.status || 400));
    r.headers.set('X-Robots-Tag', 'noindex, nofollow');
    return r;
  }

  /** ทางสาธารณะของหน้าดูเอกสาร /d/<token> — รับได้แค่ doc.view ส่ง token เท่านั้น (docPublic_ ปฏิเสธอย่างอื่น) ไม่มี session ไม่เข้า api() */
  handleDoc(request, body) {
    if (!this.paired()) return json({ ok: false, error: 'ลิงก์นี้ใช้ไม่ได้แล้ว' }, 404);
    const ip = request.headers.get('cf-connecting-ip');
    const res = this.app.docPublic({ action: body.action, token: body.token }, { ip });
    this.commit();
    const r = res.ok ? json({ ok: true, data: res.data }) : json({ ok: false, error: res.error }, res.status || 404);
    r.headers.set('X-Robots-Tag', 'noindex, nofollow');
    r.headers.set('Referrer-Policy', 'no-referrer');
    return r;
  }

  async handleApi(body) {
    if (!this.paired()) return { ok: false, error: 'ระบบยังไม่ได้ตั้งค่า — เปิด /setup เพื่อเชื่อมกับ Apps Script ก่อน' };
    const action = String(body.action || '');
    const payload = body.payload && typeof body.payload === 'object' ? body.payload : {};
    if (action === 'backup.billStatus' || action === 'backup.billRun') {
      // สำรองบิลลง Drive — เฉพาะผู้ดูแล (ตรวจสิทธิ์ด้วยกฎ backup.* เดียวกับการสำรองอื่น)
      try { this.app.roleFor(action, payload); }
      catch (e) {
        this.commit();
        const msg = String(e && e.message || e);
        return { ok: false, error: msg, needLogin: /เข้าสู่ระบบก่อน/.test(msg) };
      }
      this.commit();
      if (action === 'backup.billRun' && !this.backingUp) await this.billBackupRun({ manual: true });
      return { ok: true, data: this.billBackupStatus() };
    }
    if (action.indexOf('line.') === 0) return this.handleLineApi(action, payload);   // LINE OA: ต้องเรียกเครือข่ายระหว่างทาง
    if (!this.app.isProxied(action)) {
      const res = this.app.api(action, payload);
      this.commit();
      if ((action === 'billBuilding.save' || action === 'line.settings.save') && res && res.ok) this.later(this.armLineRemind());   // เปลี่ยนชั่วโมงเตือน → นัดใหม่
      if (action === 'settings.save' && res && res.ok) this.later(this.armBackup(true));   // เปลี่ยน backup_hour → นัดสำรองใหม่ทันที
      return res;
    }
    // ใช้ Google Drive/อีเมล → ตรวจสิทธิ์ที่นี่ แล้วให้ Apps Script ทำแทน
    let role;
    try { role = this.app.roleFor(action, payload); }
    catch (e) {
      this.commit();
      const msg = String(e && e.message || e);
      return { ok: false, error: msg, needLogin: /เข้าสู่ระบบก่อน/.test(msg) };
    }
    this.commit();
    const clean = Object.assign({}, payload);
    delete clean._session; delete clean._key;
    const res = await this.callGas({ op: 'api', action, payload: clean, role });
    if (!res.ok) return { ok: false, error: res.error };
    // อ่านรูป: Apps Script อ่านตัวอักษรให้ (ต้องใช้ Google Drive) แต่ตีความยอดเงิน/วันที่/สลิปด้วยโค้ดของฝั่งนี้
    // จะได้ใช้ตัวแยกค่ารุ่นล่าสุดเสมอ แม้โค้ดใน Apps Script ยังไม่ได้อัปเดต
    if (action === 'ocr.read' && res.data && Array.isArray(res.data.lines)) {
      try { res.data.guess = this.app.ocrGuess(res.data.lines, payload.context); } catch (e) { /* ใช้ผลจาก Apps Script */ }
    }
    return { ok: true, data: res.data };
  }

  handleSyncApply(body) {
    const secret = this.store.getProp('SYNC_SECRET');
    if (!secret || !safeEqual(body.secret, secret) || !this.paired()) return { ok: false, error: 'รหัสเชื่อมต่อไม่ถูกต้อง' };
    const sv = body.schemaVersion;
    if (sv !== undefined && sv !== null && sv !== '' && Number(sv) !== Number(this.app.schemaVersion)) {
      return { ok: false, error: 'โค้ดสองฝั่งเป็นคนละรุ่น (รุ่นข้อมูล Cloudflare ' + this.app.schemaVersion + ' / Apps Script ' + sv +
        ') — อัปเดตโค้ดให้ตรงกันก่อน ระหว่างนี้ข้อมูลรอในคิว ไม่หาย' };
    }
    // ส่งซ้ำ (คำตอบรอบก่อนหายระหว่างทาง) — op ที่ทำไปแล้วข้าม ประวัติการแก้ไขจะได้ไม่งอก
    const done = Number(this.store.getProp('__gas_done') || 0);
    let top = done;
    const ops = (Array.isArray(body.ops) ? body.ops : []).filter(op => {
      const g = op && Number(op._g);
      if (!g) return true;
      if (g > top) top = g;
      return g > done;
    });
    const n = this.applyFromPeer(ops);
    if (top > done) this.store.setProp('__gas_done', String(top));
    return { ok: true, applied: n };
  }

  /* ------------------------------------------------------------------ */
  /*  LINE OA (เฟส 3)                                                    */
  /*  โค้ดธุรกิจ (.gs) ตัดสินใจ/จดข้อมูล · ไฟล์นี้เป็นที่เดียวที่เรียก LINE   */
  /* ------------------------------------------------------------------ */

  /**
   * เรียก LINE Messaging API → { ok, status, data, error } (ไม่โยน error · ข้อความ error ไม่มี token)
   * @param {{method?:string, body?:any, data?:boolean, token?:string, retryKey?:string, timeout?:number}} [opts] data = ใช้ api-data.line.me
   */
  async lineApi(path, opts) {
    opts = opts || {};
    const token = opts.token || this.store.getProp('LINE_ACCESS_TOKEN');
    if (!token) return { ok: false, status: -1, error: 'ยังไม่ได้ตั้ง Channel access token' };
    const headers = { Authorization: 'Bearer ' + token };
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    if (opts.retryKey) headers['X-Line-Retry-Key'] = opts.retryKey;   // ส่งซ้ำด้วยรหัสเดิม LINE ไม่ส่งข้อความซ้ำ
    try {
      const res = await fetch((opts.data ? LINE_DATA_ORIGIN : LINE_API_ORIGIN) + path, {
        method: opts.method || 'GET', headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        signal: AbortSignal.timeout(opts.timeout || 15000)
      });
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : {}; } catch (e) { data = null; }
      if (res.ok) return { ok: true, status: res.status, data: data || {} };
      return { ok: false, status: res.status, data, error: lineErrorText(res.status, data, token) };
    } catch (e) {
      return { ok: false, status: 0, error: 'ติดต่อ LINE ไม่ได้ (' + (e && e.name === 'TimeoutError' ? 'หมดเวลา' : 'เครือข่ายขัดข้อง') + ')' };
    }
  }

  /** ถามโควตาข้อความจาก LINE (โควตา + ที่ใช้ไปแล้ว) แล้วจำไว้ — ถามไม่ได้ก็จดว่าไม่ได้ ระบบจะนับเองแทน */
  async lineQuotaRefresh() {
    const a = await this.lineApi('/v2/bot/message/quota');
    const b = a.ok ? await this.lineApi('/v2/bot/message/quota/consumption') : null;
    const ok = !!(a.ok && b && b.ok);
    this.app.lineStoreQuota(ok
      ? { ok: true, type: a.data.type, limit: a.data.value, usage: b.data.totalUsage }
      : { ok: false, err: (a.ok ? b : a).error });
    this.commit();
    return ok;
  }

  /**
   * ส่งข้อความที่ค้างคิว (LineMessages: queued) ทีละข้อความ จดผลทุกข้อความ (commit ทุกครั้ง)
   * ผลชั่วคราว (429/5xx/เครือข่าย) → รอแล้วลองใหม่ด้วย X-Line-Retry-Key เดิม ครบ 3 ครั้งถือว่าล้มเหลว · 409 = เคยรับแล้ว = ส่งแล้ว
   * ถ้ากำลังส่งอยู่ ให้ส่งอีกรอบต่อท้าย (ข้อความที่เพิ่งเข้าคิวระหว่างนั้นไม่ตกหล่น)
   * @param {{now?:number}} [opts] now = เวลาที่ใช้ตัดสินว่า "ถึงเวลาลองใหม่" (ใช้ตอนทดสอบ)
   */
  deliverLine(opts) {
    if (this.lineDelivering) { this.lineAgain = true; return this.lineDelivering; }
    const run = (async () => {
      await null;
      for (;;) {
      do {
        this.lineAgain = false;
        const now = (opts && opts.now) || Date.now();
        for (let pass = 0; pass < 5; pass++) {
          const rows = this.app.lineQueuePending(now);
          if (!rows.length) break;
          for (const row of rows) {
            const res = await this.lineApi('/v2/bot/message/push', { method: 'POST', retryKey: row.id,
              body: { to: row.userId, messages: [{ type: 'text', text: row.text }] } });
            let r;
            if (res.ok || res.status === 409) r = { sent: true };
            else if (res.status === 429 && /monthly limit/i.test(String(res.data && res.data.message || ''))) r = { error: 'โควตาเต็ม — LINE แจ้งว่าใช้ครบโควตารายเดือนแล้ว ส่งไม่ได้จนกว่าจะขึ้นเดือนใหม่' };   // ถาวร ไม่ลองซ้ำ 6 ชั่วโมง
            else if (res.status === 0 || res.status === 429 || res.status >= 500) r = { retry: true, error: res.error };
            else r = { error: res.error };
            this.app.lineMarkResult(row.id, r, now);
            this.commit();
          }
        }
      } while (this.lineAgain);
      // ยังมีข้อความรอลองใหม่ → ตั้ง alarm ให้ตื่นมาส่งต่อ
      let soonest = Infinity;
      for (const m of this.app.readRows('LineMessages')) if (m.status === 'queued') soonest = Math.min(soonest, Number(m.nextAt) || 0);
      if (soonest !== Infinity) await this.ensureAlarm(Math.max(5000, soonest - Date.now()));
      // ปล่อยธงกับตรวจคิวซ้ำในจังหวะเดียวกัน (ไม่มี await คั่น) — ข้อความที่เข้าคิวระหว่างรอบสุดท้ายจะไม่ตกหล่น
      if (this.lineAgain || this.app.lineQueuePending((opts && opts.now) || Date.now()).length) continue;
      this.lineDelivering = null;
      break;
      }
    })();
    this.lineDelivering = run;
    const clear = () => { if (this.lineDelivering === run) this.lineDelivering = null; };
    run.then(clear, clear);
    return run;
  }

  /** ตอบกลับด้วย replyToken (ฟรี ไม่นับโควตา) — ตอบไม่ได้ก็ข้าม (ผู้ใช้พิมพ์ใหม่ได้) */
  async lineReply(replyToken, text) {
    const r = await this.lineApi('/v2/bot/message/reply', { method: 'POST', body: { replyToken, messages: [{ type: 'text', text: String(text).slice(0, 5000) }] } });
    if (!r.ok) console.error('lineReply:', r.status);
    return r.ok;
  }

  /** ดึงรูปข้อความจาก LINE (api-data) · เฉพาะ image/* ไม่เกิน 10 MB นับไบต์ตอนอ่าน (ไม่เชื่อ content-length) → { ok, mime, bytes } | { ok:false, error } */
  async lineContent(messageId) {
    const token = this.store.getProp('LINE_ACCESS_TOKEN');
    if (!token) return { ok: false, error: 'ยังไม่ได้ตั้ง Channel access token' };
    const drop = async res => { try { await res.body.cancel(); } catch (e) { /* ignore */ } };
    try {
      const res = await fetch(LINE_DATA_ORIGIN + '/v2/bot/message/' + encodeURIComponent(String(messageId)) + '/content', {
        headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(25000) });
      if (!res.ok) { await drop(res); return { ok: false, error: lineErrorText(res.status, null, token) }; }
      const mime = String(res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!/^image\//.test(mime)) { await drop(res); return { ok: false, error: 'ไฟล์ที่ได้ไม่ใช่รูปภาพ' }; }
      if (LINE_SLIP_MIMES.indexOf(mime) < 0) { await drop(res); return { ok: false, error: 'ชนิดรูปไม่รองรับ (' + mime + ')' }; }
      if (Number(res.headers.get('content-length') || 0) > LINE_SLIP_MAX) { await drop(res); return { ok: false, error: 'รูปใหญ่เกิน 10 MB' }; }
      const reader = res.body.getReader(), chunks = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > LINE_SLIP_MAX) { try { await reader.cancel(); } catch (e) { /* ignore */ } return { ok: false, error: 'รูปใหญ่เกิน 10 MB' }; }
        chunks.push(value);
      }
      if (!total) return { ok: false, error: 'รูปว่างเปล่า' };
      const bytes = new Uint8Array(total);
      let off = 0;
      for (const c of chunks) { bytes.set(c, off); off += c.byteLength; }
      return { ok: true, mime, bytes };
    } catch (e) {
      return { ok: false, error: 'ติดต่อ LINE ไม่ได้ (' + (e && e.name === 'TimeoutError' ? 'หมดเวลา' : 'เครือข่ายขัดข้อง') + ')' };
    }
  }

  /** ดึงรูปสลิปของแถว LineSlips หนึ่งแถวแล้วเก็บ (หรือจดว่าดึงไม่สำเร็จ) · มี replyToken = ตอบผู้เช่าด้วย (ฟรี) */
  async lineSlipFetch(id, messageId, replyToken) {
    const got = await this.lineContent(messageId);
    let ok = false, error = got.ok ? '' : got.error, reply = '';
    if (got.ok) {
      try {
        let bin = '';
        for (let i = 0; i < got.bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, got.bytes.subarray(i, i + 0x8000));
        const r = this.app.lineSlipAttach({ id, mime: got.mime, data: btoa(bin), size: got.bytes.byteLength });
        this.commit();
        reply = r.reply; ok = true;
      } catch (e) { error = String(e && e.message || e); }
    }
    if (!ok) {
      const r = this.app.lineSlipFail({ id, reason: error });
      this.commit();
      reply = r.reply;
    }
    if (replyToken && reply) await this.lineReply(replyToken, reply);
    return { ok, error };
  }

  /**
   * POST /line/webhook — ตรวจลายเซ็นจากเนื้อหาดิบก่อนทุกอย่าง (HMAC-SHA256 ด้วย channel secret · เทียบแบบเวลาคงที่)
   * ลายเซ็นผิด/ไม่มี secret → 401 เนื้อหาว่าง ไม่ประมวลผลอะไร · ถูก → 200 แล้วจัดการเหตุการณ์ (.gs: lineWebhookEvent_)
   */
  async handleLineWebhook(request) {
    const empty = status => new Response('', { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
    if (Number(request.headers.get('content-length') || 0) > LINE_WEBHOOK_MAX) return empty(413);
    const raw = await readLimitedText(request, LINE_WEBHOOK_MAX);      // นับไบต์ขณะอ่าน (ไม่เชื่อ content-length · แบบ chunked ก็กันได้)
    if (raw === null) return empty(413);
    const secret = this.store.getProp('LINE_CHANNEL_SECRET');
    const sig = request.headers.get('x-line-signature') || '';
    if (!secret || !sig || !(await lineSignatureOk(secret, raw, sig))) return empty(401);
    let body = null;
    try { body = JSON.parse(raw); } catch (e) { return empty(200); }
    const events = Array.isArray(body && body.events) ? body.events.slice(0, LINE_EVENTS_MAX) : [];
    // ตอบ 200 ทันที (LINE รอไม่นาน) — ประมวลผลต่อในเบื้องหลังทีละเหตุการณ์ตามลำดับ · ดึงรูปสลิปทำหลังตอบข้อความทุกอันแล้ว
    const job = (this.lineHookChain || Promise.resolve()).then(() => this.lineHookRun(events)).catch(e => console.error('lineHook:', e && e.message || e));
    this.lineHookChain = job;
    this.later(job);
    return empty(200);
  }

  /** ประมวลผลเหตุการณ์ webhook ทีละอัน · ทุกอันห่อ try/catch แยก (อันหนึ่งพังไม่ฉุดอันอื่น) · จดว่าเสร็จก็ต่อเมื่อทำสำเร็จ */
  async lineHookRun(events) {
    const slipJobs = [];
    for (const ev of events) {
      const id = ev && ev.webhookEventId ? String(ev.webhookEventId) : '';
      if (id && this.lineInflight && this.lineInflight.has(id)) continue;           // ส่งซ้ำมาขณะยังทำอันเดิมอยู่
      if (id) (this.lineInflight = this.lineInflight || new Set()).add(id);
      let ok = false;
      try {
        const res = this.app.lineWebhookEvent(ev);
        this.commit();
        ok = true;
        for (const rep of res.replies || []) await this.lineReply(rep.replyToken, rep.text);
        if (res.profile && res.profile.userId) {
          const p = await this.lineApi('/v2/bot/profile/' + encodeURIComponent(res.profile.userId));
          if (p.ok && p.data && p.data.displayName) {
            if (res.profile.kind === 'link') this.app.lineLinkSetName(res.profile.userId, p.data.displayName);
            else this.app.lineAdminSetName(res.profile.userId, p.data.displayName);
            this.commit();
          }
        }
        if (res.slip && res.slip.id) slipJobs.push(res.slip);
        if (id && res.ignored !== 'dup') { this.app.lineSeenMark(id); this.commit(); }
      } catch (e) {
        console.error('lineWebhookEvent:', e && e.message || e);
        if (!ok) { try { this.commit(); } catch (e2) { /* ignore */ } }
      } finally { if (id) this.lineInflight.delete(id); }
    }
    for (const s of slipJobs) {
      try { await this.lineSlipFetch(s.id, s.messageId, s.replyToken); }
      catch (e) {
        console.error('lineSlipFetch:', e && e.message || e);
        try { this.app.lineSlipFail({ id: s.id, reason: 'ระบบขัดข้อง' }); this.commit(); } catch (e2) { /* ignore */ }
      }
    }
  }

  /** คำสั่ง line.* จากหน้าเว็บ (ผู้ดูแลเท่านั้น): ตรวจสิทธิ์ → งานที่ต้องคุยกับ LINE → ให้ .gs จดผล */
  async handleLineApi(action, payload) {
    try { this.app.roleFor(action, payload); }
    catch (e) {
      this.commit();
      const msg = String(e && e.message || e);
      return { ok: false, error: msg, needLogin: /เข้าสู่ระบบก่อน/.test(msg) };
    }
    this.commit();
    const plain = Object.assign({}, payload);
    delete plain.secret; delete plain.token;
    if (action === 'line.settings.save') {
      this.lineRemindArmed = false;
      const token = String(payload.token || '').trim();
      let bot = null;
      if (token && LINE_TOKEN_RE.test(token)) {
        // token ใหม่ต้องใช้ได้จริงกับ LINE ก่อนถึงจะบันทึก (ผิด = ไม่บันทึกอะไรเลย)
        const info = await this.lineApi('/v2/bot/info', { token });
        if (!info.ok) return { ok: false, error: 'Channel access token ใช้ไม่ได้ — ' + info.error };
        bot = info.data || {};
      }
      const res = this.app.api(action, payload);
      this.commit();
      if (!res.ok) return res;
      if (bot) {
        this.app.lineStoreBot({ displayName: bot.displayName, basicId: bot.basicId });
        this.commit();
        await this.lineQuotaRefresh();
      }
      return this.app.api('line.settings.get', plain);
    }
    if (action === 'line.quota.refresh') {
      await this.lineQuotaRefresh();
      const res = this.app.api(action, plain);
      this.commit();
      return res;
    }
    if (action === 'line.test') {
      await this.lineQuotaRefresh();   // ก่อนส่งต้องรู้โควตาล่าสุด
      const res = this.app.api(action, plain);
      this.commit();
      if (!res.ok) return res;
      await this.deliverLine();
      const ids = new Set(res.data.ids);
      const rows = this.app.readRows('LineMessages').filter(m => ids.has(m.id));
      const count = s => rows.filter(m => m.status === s).length;
      return { ok: true, data: { sent: count('sent'), queued: count('queued'), failed: count('failed'),
        errors: rows.filter(m => m.error).map(m => m.error).filter((e, i, a) => a.indexOf(e) === i) } };
    }
    if (action === 'line.bill.preview') {
      await this.lineQuotaRefresh();
      const res = this.app.api(action, plain);
      this.commit();
      return res;
    }
    if (action === 'line.bill.send') {
      await this.lineQuotaRefresh();   // ก่อนส่งต้องรู้โควตาล่าสุด (ตรวจทั้งชุดก่อนเข้าคิว)
      const res = this.app.api(action, plain);
      this.commit();
      if (!res.ok) return res;
      await this.deliverLine();
      const batch = res.data.batch;
      const rows = this.app.readRows('LineMessages').filter(m => m.batch === batch);
      const count = s => rows.filter(m => m.status === s).length;
      return { ok: true, data: Object.assign({}, res.data, { sent: count('sent'), pending: count('queued'), failed: count('failed'),
        errors: rows.filter(m => m.error).map(m => m.error).filter((e, i, a) => a.indexOf(e) === i) }) };
    }
    if (action === 'line.slip.retry') {
      const prep = this.app.api(action, plain);
      this.commit();
      if (!prep.ok) return prep;
      const r = await this.lineSlipFetch(prep.data.id, prep.data.messageId, '');
      return r.ok ? { ok: true, data: { id: prep.data.id } } : { ok: false, error: 'ดึงรูปไม่สำเร็จ — ' + r.error };
    }
    if (action === 'line.log.retry') {
      await this.lineQuotaRefresh();
      const res = this.app.api(action, plain);
      this.commit();
      if (!res.ok) return res;
      await this.deliverLine();
      const row = this.app.readRows('LineMessages').filter(m => m.id === res.data.id)[0] || {};
      return { ok: true, data: { id: res.data.id, status: row.status || '', error: row.error || '' } };
    }
    if (action === 'line.webhook.setup') {
      const plan = this.app.api(action, plain);
      this.commit();
      if (!plan.ok) return plan;
      const endpoint = plan.data.endpoint;
      const put = await this.lineApi('/v2/bot/channel/webhook/endpoint', { method: 'PUT', body: { endpoint } });
      if (!put.ok) return { ok: false, error: 'ตั้ง webhook ที่ LINE ไม่สำเร็จ — ' + put.error };
      const t = await this.lineApi('/v2/bot/channel/webhook/test', { method: 'POST', body: { endpoint } });
      const d = t.data || {};
      return { ok: true, data: { endpoint, set: true,
        test: t.ok ? { success: d.success === true, statusCode: d.statusCode, reason: String(d.reason || '').slice(0, 100), detail: String(d.detail || '').slice(0, 200) }
                   : { success: false, reason: t.error } } };
    }
    const res = this.app.api(action, payload);
    this.commit();
    return res;
  }

  /* ---------- /setup ---------- */

  /** กันเดากุญแจ: ผิด 8 ครั้งใน 15 นาที → พัก 15 นาที */
  guard(ok) {
    const s = this.store, now = Date.now();
    let g = {};
    try { g = JSON.parse(s.getProp('__setup_guard') || '{}'); } catch (e) { g = {}; }
    if (g.until && now < g.until) {
      const err = new Error('ใส่กุญแจผิดหลายครั้ง — รอ ' + Math.ceil((g.until - now) / 60000) + ' นาทีแล้วลองใหม่');
      err.status = 429; throw err;
    }
    if (ok === undefined) return;
    if (ok) { s.delProp('__setup_guard'); return; }
    if (!g.since || now - g.since > 15 * 60000) g = { since: now, n: 0 };
    g.n++;
    if (g.n >= 8) g.until = now + 15 * 60000;
    s.setProp('__setup_guard', JSON.stringify(g));
  }

  checkAdmin(body) {
    this.guard();
    const ok = this.paired() && this.app.adminKeyOk(body.adminKey);
    this.guard(ok);
    if (!ok) { const e = new Error('กุญแจกู้ระบบไม่ถูกต้อง'); e.status = 403; throw e; }
  }

  async setupStatus(body) {
    if (body && body.adminKey) { this.checkAdmin(body); return Object.assign({ ok: true }, this.status(true), { counts: this.counts() }); }
    return Object.assign({ ok: true }, this.status(false));
  }

  counts() {
    const out = {};
    if (!this.paired()) return out;
    for (const name of this.app.sheetNames()) {
      if (!this.app.syncable(name)) continue;
      out[name] = this.store.hasSheet(name) ? this.app.readRows(name).length : 0;
    }
    return out;
  }

  /**
   * จับคู่กับ Apps Script แล้วย้ายข้อมูลทั้งหมดมาตั้งต้น
   * @param {{gasUrl:string, adminKey:string}} body
   */
  async setupPair(body) {
    const gasUrl = String(body.gasUrl || '').trim();
    const adminKey = String(body.adminKey || '').trim();
    if (!validGasUrl(gasUrl, this.env)) {
      return { ok: false, error: 'ที่อยู่ Apps Script ไม่ถูกต้อง — ต้องเป็นลิงก์ https://script.google.com/macros/s/…/exec' };
    }
    if (!adminKey) return { ok: false, error: 'กรุณาใส่กุญแจกู้ระบบ' };
    if (this.pairing) return { ok: false, error: 'กำลังย้ายข้อมูลอยู่ รอสักครู่' };
    this.guard();
    const wasPaired = this.paired();
    const prevGasUrl = this.store.getProp('GAS_URL');
    if (wasPaired) {
      // จับคู่ใหม่ = ดึงข้อมูลจาก Apps Script มาทับ — ต้องส่งของที่ค้างให้ถึงก่อน ไม่งั้นการแก้ล่าสุดหาย
      this.checkAdmin(body);
      await this.deliver();
      if (this.store.outboxCount() > 0) {
        return { ok: false, error: 'ยังมีการเปลี่ยนแปลงที่ส่งไป Apps Script ไม่สำเร็จ ' + this.store.outboxCount() + ' ชุด — แก้การเชื่อมต่อให้ส่งได้ก่อน แล้วค่อยดึงข้อมูลใหม่' };
      }
    }
    if (this.pairing) return { ok: false, error: 'กำลังย้ายข้อมูลอยู่ รอสักครู่' };
    this.pairing = true;
    try {
      const p = await this.callGas({ op: 'pair', adminKey, cfUrl: this.origin }, gasUrl);
      if (!p.ok) {
        if (/กุญแจ/.test(p.error || '')) this.guard(false);
        return { ok: false, error: p.error };
      }
      this.guard(true);
      // Apps Script เปลี่ยนรหัสลับไปแล้ว — จดตามทันที ถ้าขั้นต่อไปพลาด อย่างน้อยการซิงก์ของเดิมยังเดินต่อได้
      // (ถ้าไม่จด สองฝั่งจะถือรหัสคนละตัว แล้วปฏิเสธกันเงียบ ๆ ทั้งสองทาง)
      if (wasPaired && this.store.getProp('GAS_URL') === gasUrl) this.store.setProp('SYNC_SECRET', p.secret);
      const keep = wasPaired ? ' — ข้อมูลเดิมบน Cloudflare ยังอยู่และซิงก์ต่อตามปกติ ลองกดใหม่ได้' : '';
      const exp = await this.callGas({ op: 'export', secret: p.secret }, gasUrl);
      if (!exp.ok) return { ok: false, error: 'ดึงข้อมูลจาก Apps Script ไม่สำเร็จ: ' + exp.error + keep };
      if (Number(exp.schemaVersion) !== Number(this.app.schemaVersion)) {
        return { ok: false, error: 'โค้ดสองฝั่งเป็นคนละรุ่น (Apps Script รุ่น ' + exp.version + ' / Cloudflare รุ่น ' +
          this.app.version + ') — อัปเดตโค้ดใน Apps Script ให้เป็นรุ่นล่าสุดแล้ว Deploy ใหม่ก่อน' + keep };
      }
      // ตั้งแต่ตรงนี้ไม่มีการรอ (await) — คำขออื่นแทรกกลางไม่ได้ ล้าง-นำเข้า-บันทึก จบในรวดเดียว
      const t = Date.now();
      this.store.wipeData(this.app.billSheets());
      this.store.delProp('SYNC_SECRET');
      this.store.delProp('GAS_URL');        // ยังไม่ถือว่าเชื่อมแล้ว จนกว่าจะนำเข้าครบ
      this.boot();
      try {
        this.store.setProp('SCHEMA_VERSION', String(exp.schemaVersion));
        const bill = this.app.billSheets();
        const ops = Object.keys(exp.sheets || {}).filter(name => bill.indexOf(name) < 0).map(name => ({ s: name, all: exp.sheets[name], t }));
        this.app.applyOps(ops, { strict: true });
        this.app.ensureAll();
        this.store.setProp('SYNC_SECRET', p.secret);
        this.store.setProp('GAS_URL', gasUrl);
        if (prevGasUrl && prevGasUrl !== gasUrl) {
          // Drive ปลายทางเปลี่ยน — รูปทุกรูปต้องส่งใหม่ และรายการ "ส่งแล้ว" ของ Drive เก่าห้ามใช้ตัดสินใจลบรูป
          this.store.sql.exec('DELETE FROM blobsent');
          for (const k of ['__bbk_cont', '__bbk_file', '__bbk_old', '__bbk_err', '__bbk_imgfail', '__bbk_ok', '__bbk_ok_at']) this.store.delProp(k);
        }
        this.store.setProp('GAS_SHEET_URL', p.sheetUrl || '');
        this.store.setProp('__setup_paired_at', stamp());
        this.store.delProp('SYNC_LAST_ERROR');
        this.store.delProp('__gas_done');   // Apps Script นับเลขลำดับต่อจากเดิม แต่ฝั่งนี้เริ่มใหม่หมด
        this.app.log('ย้ายข้อมูลจาก Apps Script มา Cloudflare', gasUrl, '');
        this.commit();
      } catch (e) {
        // นำเข้าไม่ครบ — ไม่ปล่อยให้ระบบเปิดใช้บนข้อมูลครึ่ง ๆ กลาง ๆ
        console.error('pair import', e && e.stack || e);
        this.store.wipeData(this.app.billSheets());
        this.store.delProp('SYNC_SECRET');
        this.store.delProp('GAS_URL');
        this.boot();
        return { ok: false, error: 'ย้ายข้อมูลไม่สำเร็จ: ' + String(e && e.message || e) + ' — กดเชื่อมต่อใหม่อีกครั้ง' };
      }
      return { ok: true, counts: this.counts(), gasVersion: exp.version, version: this.app.version };
    } finally {
      this.pairing = false;
    }
  }

  /** เทียบข้อมูลสองฝั่งทีละแถว + ตัวเลขสรุปบนหน้าระบบ */
  async setupVerify(body) {
    this.checkAdmin(body);
    await this.deliver();
    const exp = await this.callGas({ op: 'export' });
    if (!exp.ok) return { ok: false, error: 'ดึงข้อมูลจาก Apps Script ไม่สำเร็จ: ' + exp.error };
    const mine = this.app.exportAll().sheets;
    const theirs = exp.sheets || {};
    const sheets = [];
    let allSame = true;
    for (const name of Object.keys(mine)) {
      const a = mine[name] || [], b = theirs[name] || [];
      const row = { name, cf: a.length, gas: b.length, same: true, diff: [] };
      if (name === this.app.logName) {
        row.note = 'ประวัติการแก้ไข — เทียบจำนวนอย่างเดียว';
        row.same = true;
      } else {
        const key = this.app.syncKey(name);
        const ma = new Map(a.map(r => [String(r[key]), canon(r)]));
        const mb = new Map(b.map(r => [String(r[key]), canon(r)]));
        for (const [k, v] of ma) if (mb.get(k) !== v) row.diff.push(mb.has(k) ? 'ต่างกัน: ' + k : 'มีเฉพาะ Cloudflare: ' + k);
        for (const k of mb.keys()) if (!ma.has(k)) row.diff.push('มีเฉพาะ Apps Script: ' + k);
        row.same = row.diff.length === 0 && a.length === b.length;
        row.diff = row.diff.slice(0, 20);
      }
      if (!row.same) allSame = false;
      sheets.push(row);
    }
    // ตัวเลขบนหน้าจอ: รันโค้ดชุดเดียวกันกับข้อมูลของอีกฝั่ง (ในหน่วยความจำ) แล้วเทียบผลทุกตัว
    const other = memoryApp(theirs, exp.schemaVersion);
    const fa = this.app.figures(), fb = other.figures();
    const figures = Object.keys(fa).map(name => ({ name, same: canon(fa[name]) === canon(fb[name]) }));
    if (figures.some(f => !f.same)) allSame = false;
    return { ok: true, allSame, sheets, figures, headline: { cf: this.app.headline(), gas: other.headline() } };
  }

  /** ส่งข้อมูลทั้งหมดของฝั่งนี้ไปทับ Apps Script (ใช้ซ่อมเมื่อตรวจแล้วไม่ตรง) */
  async setupPush(body) {
    this.checkAdmin(body);
    const t = Date.now();
    const sheets = this.app.exportAll().sheets;
    const ops = Object.keys(sheets).filter(n => n !== this.app.logName).map(name => ({ s: name, all: sheets[name], t }));
    this.store.pending.push(ops);
    this.commit();
    await this.deliver();
    return { ok: this.store.outboxCount() === 0, pending: this.store.outboxCount(),
             error: this.store.outboxCount() ? (this.store.getProp('SYNC_LAST_ERROR') || 'ยังส่งไม่สำเร็จ') : '' };
  }
}

/* ------------------------------------------------------------------ */
/*  ตัวช่วย                                                             */
/* ------------------------------------------------------------------ */

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer'   // ลิงก์มีกุญแจอยู่ใน ?key= — ห้ามติดไปกับลิงก์ที่กดออกไปเว็บอื่น
};

const SIGN_PAGE_HEADERS = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
};

function html(body, extra) {
  return new Response(body, { headers: Object.assign({ 'Content-Type': 'text/html; charset=utf-8' }, SECURITY_HEADERS, extra || {}) });
}
function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, SECURITY_HEADERS)
  });
}
/** อ่านเนื้อหาเป็นข้อความโดยนับไบต์ — เกิน max คืน null (หยุดอ่านทันที) */
async function readLimitedText(request, max) {
  if (!request.body) return '';
  const reader = request.body.getReader(), chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { try { await reader.cancel(); } catch (e) { /* ignore */ } return null; }
    chunks.push(value);
  }
  const all = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { all.set(c, off); off += c.byteLength; }
  return new TextDecoder().decode(all);
}
async function readJson(request) {
  const len = Number(request.headers.get('content-length') || 0);
  if (len > MAX_BODY) { const e = new Error('ข้อมูลใหญ่เกินไป'); e.status = 413; throw e; }
  const text = await request.text();
  if (text.length > MAX_BODY) { const e = new Error('ข้อมูลใหญ่เกินไป'); e.status = 413; throw e; }
  try { const v = JSON.parse(text || '{}'); return v && typeof v === 'object' ? v : {}; }
  catch (e) { return {}; }
}
/** รับได้ทั้งกุญแจเปล่า ๆ และลิงก์กู้ระบบทั้งเส้น (…/exec?key=XXXX) — ตัดเอาเฉพาะกุญแจ */
function keyFrom(v) {
  const s = String(v == null ? '' : v).trim();
  const m = s.match(/[?&]key=([A-Za-z0-9_-]+)/);
  return m ? m[1] : s;
}
function escapeHtml(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
/** ข้อความ error ภาษาไทยจากรหัสตอบกลับของ LINE (ตัด token ออกจากข้อความของ LINE เผื่อมีติดมา) */
function lineErrorText(status, data, token) {
  const msg = String(data && data.message || '').split(token).join('***').replace(/[\u0000-\u001f]/g, ' ').slice(0, 120);
  if (status === 400) return 'LINE ปฏิเสธคำขอ (400)' + (msg ? ' — ' + msg : '');
  if (status === 401) return 'Token ไม่ถูกต้องหรือหมดอายุ (401) — ตรวจ Channel access token';
  if (status === 403) return 'LINE ไม่อนุญาตให้ทำรายการนี้ (403)' + (msg ? ' — ' + msg : '');
  if (status === 404) return 'ไม่พบข้อมูลที่ LINE (404)';
  if (status === 409) return 'LINE รับรหัสส่งนี้แล้ว (409)';
  if (status === 429) return 'โควตาข้อความเต็มหรือส่งถี่เกินไป (429)';
  if (status >= 500) return 'LINE ขัดข้อง (' + status + ')';
  return 'LINE ตอบกลับผิดปกติ (' + status + ')';
}
/** ลายเซ็น webhook ของ LINE = base64(HMAC-SHA256(channel secret, เนื้อหาดิบ)) */
async function lineSignatureOk(secret, raw, sig) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(raw)));
  let bin = '';
  for (const b of mac) bin += String.fromCharCode(b);
  return safeEqual(btoa(bin), sig);
}
function safeEqual(a, b) {
  a = String(a || ''); b = String(b || '');
  if (!a || a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}
function stamp(ms) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Bangkok', dateStyle: 'short', timeStyle: 'medium' }).format(ms == null ? new Date() : new Date(ms));
}
/** เวลา (มิลลิวินาที) ที่ถึง hour:00 น. เวลาไทย ครั้งถัดไปหลัง now (เลยเวลาแล้ววันนี้ = พรุ่งนี้) */
export function nextBackupAt(now, hour) {
  let t = Math.floor((now + TH_OFFSET) / 86400000) * 86400000 + hour * 3600000 - TH_OFFSET;
  if (t <= now) t += 86400000;
  return t;
}
/** ชื่อไฟล์สำรองบิล bill-YYYY-MM-DD-HHmm.json (เวลาไทย) */
function billFileName(ms) {
  const d = new Date(ms + TH_OFFSET).toISOString();
  return 'bill-' + d.slice(0, 10) + '-' + d.slice(11, 13) + d.slice(14, 16) + '.json';
}
function validGasUrl(u, env) {
  if (/^https:\/\/script\.google\.com\/(a\/[^/]+\/)?macros\/s\/[A-Za-z0-9_-]{20,}\/exec$/.test(u)) return true;
  // ทดสอบในเครื่อง (wrangler dev) เท่านั้น — ตั้งไว้ใน .dev.vars ไม่ได้ตั้งบนระบบจริง
  return !!(env && env.ALLOW_TEST_PEER === '1' && /^http:\/\/(127\.0\.0\.1|localhost):\d+\/[\w/-]*$/.test(u));
}
/** เรียงคีย์ให้เหมือนกันก่อนเทียบ */
function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  return JSON.stringify(v === undefined ? null : v);
}

/** ตัวรันโค้ดชุดเดียวกันบนข้อมูลในหน่วยความจำ — ใช้คำนวณตัวเลขของอีกฝั่งเพื่อเทียบ */
export function memoryApp(sheets, schemaVersion) {
  const mem = new MemorySql();
  const store = new Store(mem, null);
  let app;
  const host = {
    loadSheet: n => store.loadSheet(n), createSheet: n => store.createSheet(n), touchSheet: n => store.touchSheet(n),
    sheetNames: () => store.sheetNames(), getProp: k => store.getProp(k), setProp: (k, v) => store.setProp(k, v),
    delProp: k => store.delProp(k), origin: () => '', enqueue: () => {}, kick: () => {}, dataVersion: () => 0,
    blobPut: (id, mime, data, size) => store.blobPut(id, mime, data, size), blobGet: id => store.blobGet(id), blobDelete: id => store.blobDelete(id),
    blobBackedUp: () => false,
    syncStatus: () => ({})
  };
  app = createApp(host);
  store.makeDate = app.makeDate;
  store.setProp('SCHEMA_VERSION', String(schemaVersion));
  app.applyOps(Object.keys(sheets).map(name => ({ s: name, all: sheets[name], t: 0 })));
  return app;
}

/** SQL ปลอมแบบเล็กที่สุดสำหรับ memoryApp (รองรับเฉพาะคำสั่งที่ Store ใช้) */
class MemorySql {
  constructor() { this.t = { sheets: [], cells: new Map(), props: new Map(), blobs: new Map() }; }
  exec(q, ...b) {
    const t = this.t, s = q.trim();
    const res = rows => ({ toArray: () => rows });
    if (/^CREATE/i.test(s)) return res([]);
    if (s.startsWith('SELECT 1 FROM sheets')) return res(t.sheets.some(x => x.name === b[0]) ? [{ 1: 1 }] : []);
    if (s.startsWith('SELECT COALESCE(MAX(ord)')) return res([{ n: t.sheets.length + 1 }]);
    if (s.startsWith('INSERT INTO sheets')) { t.sheets.push({ name: b[0], ord: b[1] }); return res([]); }
    if (s.startsWith('SELECT name FROM sheets')) return res(t.sheets.slice());
    if (s.startsWith('SELECT r, v FROM cells')) {
      const m = t.cells.get(b[0]) || new Map();
      return res([...m.entries()].sort((x, y) => x[0] - y[0]).map(([r, v]) => ({ r, v })));
    }
    if (s.startsWith('INSERT OR REPLACE INTO cells')) {
      if (!t.cells.has(b[0])) t.cells.set(b[0], new Map());
      t.cells.get(b[0]).set(b[1], b[2]); return res([]);
    }
    if (s.startsWith('DELETE FROM cells WHERE sheet')) {
      const m = t.cells.get(b[0]); if (m) for (const r of [...m.keys()]) if (r >= b[1]) m.delete(r);
      return res([]);
    }
    if (s.startsWith('SELECT k, v FROM props')) return res([...t.props.entries()].map(([k, v]) => ({ k, v })));
    if (s.startsWith('INSERT OR REPLACE INTO props')) { t.props.set(b[0], b[1]); return res([]); }
    if (s.startsWith('DELETE FROM props')) { t.props.delete(b[0]); return res([]); }
    if (s.startsWith('INSERT OR REPLACE INTO blobs')) { t.blobs.set(b[0], { mime: b[1], data: b[2] }); return res([]); }
    if (s.startsWith('SELECT mime, data FROM blobs')) return res(t.blobs.has(b[0]) ? [t.blobs.get(b[0])] : []);
    if (s.startsWith('SELECT 1 FROM blobs')) return res(t.blobs.has(b[0]) ? [{ 1: 1 }] : []);
    if (s.startsWith('DELETE FROM blobsent')) return res([]);
    if (s.startsWith('DELETE FROM blobs')) { t.blobs.delete(b[0]); return res([]); }
    if (/blobsent/.test(s)) return res(/COUNT/.test(s) ? [{ n: 0 }] : []);
    if (/rowmeta|outbox/.test(s)) return res(/COUNT/.test(s) ? [{ n: 0 }] : []);
    throw new Error('MemorySql: ไม่รองรับ ' + s.slice(0, 60));
  }
}
