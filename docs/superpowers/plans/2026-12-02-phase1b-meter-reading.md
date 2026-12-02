# เฟส 1b จดมิเตอร์ไฟ — แผนลงมือ

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** หน้า "จดมิเตอร์" ในเว็บหลักและเว็บ M Corner Rent — จดเลขไฟรายห้องรายรอบเดือน (ตารางบนคอม / ทีละห้องบนมือถือ / ถ่ายรูปก่อนกรอกทีหลัง / พิมพ์ใบจด) คิดหน่วยและค่าไฟทันที เตือนตัวเลขผิดปกติ เก็บรูปแบบเปิดทีละรูป ข้อมูลอยู่ Cloudflare อย่างเดียว

**Architecture:** ตารางใหม่ `BillMeters` อยู่ใน `BILL_SHEETS` (กลไก Cloudflare-only ของ 1a) · สูตรล้วนอยู่ `src/BillMeterCalc.gs` · เก็บ/ตรวจ/คำสั่ง API อยู่ `src/BillMeters.gs` (ฟังก์ชันระดับรอบ `billMeterRound_` คือตัวเดียวที่ 1c จะใช้) · รูปย้ายไปตาราง SQLite `blobs` ใน Durable Object ที่อ่านทีละรหัส ผ่านฟังก์ชันกลาง `billBlob*_` ที่ `cloudflare/overrides.js` ทับ · หน้าจอ `src/ui/Meters.html` (`ROUTES.meters`)

**Tech Stack:** ES5 ใน `src/*.gs` (รันทั้ง Apps Script และ Cloudflare) · Cloudflare Worker + Durable Object SQLite · HTML/JS หน้าเดียว · ทดสอบ `node` + mock-gas (`test/run.js`) และ Playwright Chromium (`test/cloudflare.js`)

**Spec:** `docs/superpowers/specs/2026-12-02-phase1b-meter-reading-design.md` (อนุมัติ 2 ธ.ค. 2569) — อ่านคู่กับแผนนี้เสมอ

## Global Constraints
- ห้ามเปลี่ยน `SCHEMA_VERSION` (ต้องยังเป็น 10) · รุ่นใหม่ `APP.VERSION = '1.11.0'` (Task 6)
- ตาราง `BillMeters` และตาราง `blobs` ห้ามซิงก์ไป Apps Script ห้ามถูกสร้างใน Google Sheet และห้ามถูกล้างตอนจับคู่ใหม่ (`wipeData`)
- ห้ามฝังตัวเลข/ข้อความธุรกิจ — เกณฑ์เตือนอยู่ใน `DEFAULT_SETTINGS` (`bill_meter_*`) และแก้ได้จากหน้าตั้งค่าบิล
- เลขมิเตอร์เป็นจำนวนเต็ม ≥ 0 เท่านั้น · เงินเป็นสตางค์จำนวนเต็มผ่าน `billUtilityCharge_` ของ 1a (ห้ามคิดเงินเองในหน้าเว็บ)
- ชื่อฟังก์ชันห้ามซ้ำข้ามไฟล์ `.gs` และข้ามไฟล์ `ui/` · ES5 ใน `.gs` · Cloudflare รัน strict mode · ฟังก์ชันหน้าเว็บของหน้านี้ขึ้นต้น `mt`
- หน้าจอ 360–1920px ไม่ล้นด้านข้าง · เนื้อหากว้างไม่เกิน 1320px · ข้อความหน้าจอภาษาไทยไม่ใช้ศัพท์เทคนิค
- คำสั่งที่เขียนข้อมูลต้องลงท้าย `.save` หรือ `.delete` (ให้ `WRITE_ACTIONS` เดิมจับสิทธิ์และล็อก)
- ไฟล์ทดสอบห้ามมีชื่อผู้เช่า/เลขบัญชีจริง (รีโป public)
- ทุก Task จบด้วยชุดทดสอบที่เกี่ยวข้องผ่าน และ Task 6 รันครบทุกชุด: `node build/bundle.js` · `node test/run.js` · `node test/upgrade.js` · `node build/verify-bundle.js` · `node artifact/build.js && node artifact/verify.js` · `node cloudflare/build.js && node test/cloudflare.js` · `cd cloudflare && node e2e.js`
- บน Windows ต้องมี Playwright (`npm install --no-save playwright` ที่ root + `npx playwright install chromium`) และ `cloudflare/node_modules` · รัน `node build/bundle.js` ก่อน `node build/verify-bundle.js` เสมอ

## Review Focus
1. **ส่งซ้ำหลังเน็ตหลุดตอนรอคำตอบ** (เซิร์ฟเวอร์บันทึกแล้วแต่มือถือไม่ได้คำตอบ) → ส่งใหม่ด้วย `base` เดิมและเลขเดิม ต้องถือว่าสำเร็จ ไม่ขึ้น "มีคนบันทึกแล้ว" และไม่เกิดแถวซ้ำ — Task 3
2. **ตัวเลขที่พิมพ์มาแปลก ๆ** ("4,630", " 4630 ", "๔๖๓๐", "4630.7", "-5", "abc") → รับจุลภาค/ช่องว่าง/เลขไทย ปฏิเสธทศนิยม ติดลบ ไม่ใช่ตัวเลข พร้อมข้อความไทยบอกห้อง — Task 3
3. **ข้ามปี** รอบ ธ.ค. 2569 → ขึ้นบิล ม.ค. 2570 · เปิดหน้าวันที่ 1 ม.ค. ได้รอบ ธ.ค. ของปีก่อน · ปุ่ม ‹ › ข้ามปีถูก — Task 1 + Task 4
4. **ห้องในตาราง `Rooms` เปลี่ยน** (มีเลขของห้องที่ไม่อยู่ใน `Rooms` แล้ว / ห้องใหม่ยังไม่มีเลข) → รอบแสดงเฉพาะห้องใน `Rooms` ไม่พัง ห้องใหม่ขึ้นช่องเลขตั้งต้น — Task 3
5. **รูปจากมือถือใหญ่/ชนิดแปลก** (JPEG 5 MB, HEIC) → ย่อก่อนส่งให้ไม่เกิน 400 KB · ชนิดที่เปิดไม่ได้ขึ้นข้อความไทย ไม่ค้าง — Task 5

---

### Task 1: ตาราง `BillMeters` + สูตรคิดหน่วยและคำเตือน

**Files:**
- Modify: `src/Config.gs` (`SHEETS`, `SCHEMA`, `BILL_SHEETS`, `DEFAULT_SETTINGS`, ค่าคงที่ใหม่)
- Create: `src/BillMeterCalc.gs`
- Modify: `build/bundle.js:16` (`GS_ORDER` ใส่ `'BillMeterCalc.gs','BillMeters.gs'` ต่อจาก `'BillSettings.gs'`) · `test/run.js:9` (`order` เหมือนกัน) — สร้าง `src/BillMeters.gs` เป็นไฟล์ว่างที่มีแค่หัวคอมเมนต์ใน Task นี้ เพื่อให้รายการไฟล์ครบ
- Modify: `build/verify-bundle.js:26` (ชีต 19 → 20, ข้อความ "13 เดิม + 7 ตาราง Bill") · `test/run.js:43` (`BILL_SHEETS` 6 → 7)
- Test: `test/run.js` หัวข้อใหม่ "21. จดมิเตอร์ — สูตร"

**Interfaces:**
- Produces:
  - `SHEETS.BILL_METERS = 'BillMeters'` (อยู่ใน `BILL_SHEETS`)
  - `BILL_METER_KINDS = ['ไฟ','น้ำ']` · `BILL_METER_TYPES = ['ตั้งต้น','ถอดมิเตอร์เก่า','มิเตอร์ใหม่','ประจำเดือน']` (ลำดับ = ลำดับจุดในเดือนเดียวกัน)
  - SCHEMA BillMeters (key:type): `id:text, room:text, kind:select[BILL_METER_KINDS], month:text, type:select[BILL_METER_TYPES], value:number, rolloverAt:number, readAt:date, status:text, photo:text, note:multiline, history:text, updatedBy:text, updatedAt:date` (ป้ายไทยตามสเปกข้อ 5.1)
  - `DEFAULT_SETTINGS` เพิ่ม: `bill_meter_spike_pct` '50' ป้าย 'เตือนใช้ไฟพุ่ง: เกินค่าเฉลี่ย 3 รอบล่าสุด (%)' · `bill_meter_spike_min` '30' ป้าย 'เตือนใช้ไฟพุ่ง: เกินค่าเฉลี่ยอย่างน้อย (หน่วย)' · `bill_meter_vacant_max` '5' ป้าย 'ห้องว่างใช้เกินกี่หน่วยจึงเตือน'
  - `billMonthAdd_(month:'YYYY-MM', n:int) -> 'YYYY-MM'` · `billMonthDiff_(from, to) -> int` (to − from เป็นเดือน)
  - `billMeterUnits_(points:[{type,month,value,rolloverAt}], month) -> {cur:number|null, prev:number|null, prevFrom:'ตั้งต้น'|'YYYY-MM'|null, units:number|null, months:int, negative:boolean, text:string}` — จุดของห้องเดียวชนิดเดียว ลำดับไม่จำเป็น
  - `billMeterRoomWarnings_(info, ctx) -> [{code, text}]` — `info` = ผลของ `billMeterUnits_` · `ctx = {occupied:boolean, history:number[] (หน่วยของรอบก่อน ๆ ล่าสุดก่อน), spikePct, spikeMin, vacantMax, startDiff:number|null}` · `code` ∈ `negative, spike, zero, vacant, gap, start-diff`
  - `billMethodUsesUnits_(method) -> boolean` (false สำหรับ 'ไม่เก็บ', 'เหมาจ่ายรายเดือน', 'เหมาจ่ายรายหัว'; ใช้ค่าคงที่เดิมของ 1a `BILL_NO_METHOD`/`BILL_FLAT_METHOD`/`BILL_HEAD_METHOD`)

ขั้นตอนคิดหน่วย (ไม่ชัดจากชื่อฟังก์ชัน จึงเขียนไว้):
เรียงจุดด้วย (month, ลำดับใน `BILL_METER_TYPES`) · `cur` = `value` ของ `ประจำเดือน` เดือน M · "จุดก่อน" = จุดสุดท้ายที่อยู่ก่อน (M, ประจำเดือน) และเป็น `ตั้งต้น` หรือ `ประจำเดือน` ที่มีค่า · `months` = `billMonthDiff_(เดือนจุดก่อน, M)` (+1 ถ้าจุดก่อนเป็น `ตั้งต้น`) · ไล่จุด `ถอดมิเตอร์เก่า`/`มิเตอร์ใหม่` ระหว่างจุดก่อนกับ cur ตามลำดับ แล้วรวมส่วนต่างทีละช่วง: ช่วงปกติ `ปัจจุบัน − ก่อนหน้า` · จุดปลายมี `rolloverAt` → `rolloverAt − ก่อนหน้า + ปัจจุบัน` · ช่วง `ถอดมิเตอร์เก่า → มิเตอร์ใหม่` ไม่นับ · ช่วงใดติดลบ → `negative:true` · ไม่มีจุดก่อน → `units:null, text:'ใส่เลขตั้งต้นก่อน'` · ไม่มี cur → `units:null`

- [ ] **Step 1: เขียนเทสต์ที่ล้มก่อน** (หัวข้อ 21 ใน `test/run.js` ต่อจากหัวข้อ 20)
```js
const P = (type, month, value, rolloverAt) => ({ type, month, value, rolloverAt: rolloverAt || '' });
const U = (pts, m) => billMeterUnits_(pts, m);
check('ปกติ 4512→4630 = 118', U([P('ประจำเดือน','2026-10',4512), P('ประจำเดือน','2026-11',4630)], '2026-11').units, 118);
check('ตั้งต้น 4512 → 4630 = 118', [U([P('ตั้งต้น','2026-11',4512), P('ประจำเดือน','2026-11',4630)], '2026-11').units, U([P('ตั้งต้น','2026-11',4512), P('ประจำเดือน','2026-11',4630)], '2026-11').prevFrom], [118, 'ตั้งต้น']);
check('มิเตอร์วน 9950→30 ที่ 10000 = 80', U([P('ประจำเดือน','2026-10',9950), P('ประจำเดือน','2026-11',30,10000)], '2026-11').units, 80);
check('เปลี่ยนมิเตอร์ 4512→ถอด 4600→ใหม่ 0→25 = 113', U([P('ประจำเดือน','2026-10',4512), P('ถอดมิเตอร์เก่า','2026-11',4600), P('มิเตอร์ใหม่','2026-11',0), P('ประจำเดือน','2026-11',25)], '2026-11').units, 113);
const gap = U([P('ประจำเดือน','2026-09',4400), P('ประจำเดือน','2026-11',4630)], '2026-11');
check('เลขก่อนจาก M−2 → รวม 2 เดือน', [gap.units, gap.months], [230, 2]);
check('ไม่มีเลขก่อน → ยังคิดไม่ได้', [U([P('ประจำเดือน','2026-11',4630)], '2026-11').units, U([P('ประจำเดือน','2026-11',4630)], '2026-11').text], [null, 'ใส่เลขตั้งต้นก่อน']);
check('ถอยหลัง → negative', U([P('ประจำเดือน','2026-10',4630), P('ประจำเดือน','2026-11',4512)], '2026-11').negative, true);
check('ข้ามปี: 2026-12 + 1 = 2027-01 · diff 2026-11→2027-02 = 3', [billMonthAdd_('2026-12', 1), billMonthAdd_('2027-01', -1), billMonthDiff_('2026-11', '2027-02')], ['2027-01', '2026-12', 3]);
const W = (info, ctx) => billMeterRoomWarnings_(info, Object.assign({ occupied: true, history: [], spikePct: 50, spikeMin: 30, vacantMax: 5, startDiff: null }, ctx)).map(w => w.code);
check('พุ่ง: เฉลี่ย 100 ใช้ 151 → spike', W({ units: 151, months: 1 }, { history: [100, 100, 100] }), ['spike']);
check('ไม่พุ่ง: เฉลี่ย 100 ใช้ 150 (ไม่เกิน 50%)', W({ units: 150, months: 1 }, { history: [100, 100, 100] }), []);
check('ไม่พุ่ง: เฉลี่ย 10 ใช้ 39 (ต่างไม่ถึง 30 หน่วย)', W({ units: 39, months: 1 }, { history: [10, 10, 10] }), []);
check('ห้องมีคน 0 หน่วย → zero', W({ units: 0, months: 1 }, {}), ['zero']);
check('ห้องว่าง 6 หน่วย → vacant · 5 หน่วยไม่เตือน', [W({ units: 6, months: 1 }, { occupied: false }), W({ units: 5, months: 1 }, { occupied: false })], [['vacant'], []]);
check('รวม 2 เดือน → gap', W({ units: 230, months: 2 }, {}), ['gap']);
check('ตั้งต้นต่างจากเลขเดือนก่อน 12 → start-diff', W({ units: 118, months: 1 }, { startDiff: 12 }), ['start-diff']);
check('BillMeters เป็นตาราง Cloudflare อย่างเดียว', [BILL_SHEETS.indexOf('BillMeters') >= 0, syncable_('BillMeters')], [true, false]);
check('ค่าเริ่มเกณฑ์เตือน 50/30/5', ['bill_meter_spike_pct','bill_meter_spike_min','bill_meter_vacant_max'].map(k => String(getSetting_(k, ''))), ['50','30','5']);
check('วิธีคิดที่ใช้หน่วย', [billMethodUsesUnits_('คิดตามจริง'), billMethodUsesUnits_('เหมาจ่ายรายเดือน'), billMethodUsesUnits_('ไม่เก็บ')], [true, false, false]);
```
- [ ] **Step 2: รัน `node test/run.js`** — คาดว่าล้มที่ `billMeterUnits_ is not defined`
- [ ] **Step 3: เพิ่มค่าคงที่/ตาราง/ค่าตั้งใน `src/Config.gs` และเขียน `src/BillMeterCalc.gs` ตาม Interfaces** · ข้อความคำเตือนเป็นภาษาไทยตามสเปกข้อ 7 (เช่น spike: `'สูงกว่าปกติ (เฉลี่ย ' + avg + ' หน่วย)'` — เฉลี่ยปัดเป็นจำนวนเต็ม) · ค่าเฉลี่ยใช้ไม่เกิน 3 ค่าแรกของ `history` ที่ไม่ใช่ null · ไม่มีประวัติ → ไม่เตือน spike
- [ ] **Step 4: รัน `node build/bundle.js && node test/run.js && node test/upgrade.js && node build/verify-bundle.js`** — ผ่านทั้งหมด
- [ ] **Step 5: Commit** — `git commit -m "Add the BillMeters table and meter unit and warning formulas"`

### Task 2: ที่เก็บรูปแบบเปิดทีละรูป

**Files:**
- Modify: `src/BillSettings.gs` (`saveBillFile_`, `billFile_` ใช้ฟังก์ชันใหม่ · เพิ่ม `billBlob*_`)
- Modify: `cloudflare/server.mjs` (`SCHEMA_SQL` ตาราง `blobs` · `Store.blobPut/blobGet/blobDelete` · `host` ใน `boot()` และ `memoryApp()` · `MemorySql` รองรับคำสั่งของ `blobs`)
- Modify: `cloudflare/overrides.js` (ทับ `billBlob*_` ให้ใช้ `HOST`)
- Test: `test/run.js` (หัวข้อ 20 ส่วนรูป ยังผ่าน) · `test/cloudflare.js` (หัวข้อใหม่ "14c. รูปเปิดทีละรูป")

**Interfaces:**
- Produces (โค้ดกลาง — ตัวเริ่มต้นใช้ชีต `BillFiles` เหมือน 1a, Cloudflare ทับด้วยตาราง `blobs`):
  - `billBlobPut_(mime, b64, size) -> string` (รหัส `IMG…`)
  - `billBlobGet_(id) -> {mime, data} | null` — บน Cloudflare: หาใน `blobs` ก่อน ไม่เจอค่อยหาใน `BillFiles` (รูปเก่าของ 1a)
  - `billBlobDelete_(id) -> boolean` — ลบทั้งสองที่ถ้ามี
- `HOST.blobPut(id, mime, data, size)` · `HOST.blobGet(id) -> {mime,data}|null` · `HOST.blobDelete(id) -> boolean` — SQL: `CREATE TABLE IF NOT EXISTS blobs (id TEXT PRIMARY KEY, mime TEXT NOT NULL, data TEXT NOT NULL, size INTEGER NOT NULL, at INTEGER NOT NULL)` · อ่าน/เขียนทีละแถวด้วย id เท่านั้น
- คำสั่ง `billFile.save` / `billFile.get` เดิม ชื่อและรูปแบบผลเหมือนเดิม (กฎผู้ดูห้ามเห็นรูป QR บัญชีคงเดิม)
- `wipeData` ไม่แตะ `blobs`

- [ ] **Step 1: เขียนเทสต์ที่ล้มก่อน** (`test/cloudflare.js` 14c — ใช้ตัวช่วยเรียก API/อ่านฐานข้อมูลแบบเดียวกับ 14b)
  - อัปโหลด 3 รูปผ่าน `billFile.save` → `SELECT COUNT(*) FROM cells WHERE sheet = 'BillFiles'` = 0 และ `SELECT COUNT(*) FROM blobs` = 3
  - `billFile.get` รูปที่ 2 ได้ `mime`/`data` ตรงกับที่ส่ง
  - รูปที่อยู่ใน `BillFiles` แบบ 1a (ใส่แถวตรง) ยังเปิดได้ด้วย `billFile.get`
  - จับคู่ Apps Script ใหม่ (`/setup/pair` แบบ 14b) แล้วรูปทั้ง 3 ยังเปิดได้ และแถว `BillMeters` ที่ใส่ไว้ก่อนจับคู่ยังอยู่
  - ผู้ดูอย่างเดียวขอรูป QR ของบัญชีรับเงิน → ถูกปฏิเสธเหมือนเดิม
- [ ] **Step 2: รัน `node cloudflare/build.js && node test/cloudflare.js`** — คาดว่าล้มที่จำนวนใน `blobs`
- [ ] **Step 3: เพิ่มตาราง/เมธอด/host/ตัวทับ ตาม Interfaces** · `memoryApp()` ให้ host มี `blobPut/blobGet/blobDelete` (เก็บใน `Map` ของ `MemorySql`) เพื่อไม่ให้โค้ดกลางพังตอนคำนวณตัวเลขเทียบสองฝั่ง
- [ ] **Step 4: รัน `node test/run.js && node cloudflare/build.js && node test/cloudflare.js`** — ผ่านทั้งหมด
- [ ] **Step 5: Commit** — `git commit -m "Store bill images one at a time instead of loading every image"`

### Task 3: คำสั่ง API ของมิเตอร์ (`src/BillMeters.gs`)

**Files:**
- Modify: `src/BillMeters.gs` (เขียนเนื้อหา)
- Modify: `src/Api.gs` (4 route) · `src/BillSettings.gs` (`billWaterCheck_` ใช้เลขมิเตอร์น้ำ)
- Modify: `test/run.js:426` (route 95 → 99) · `build/verify-bundle.js:31` (95 → 99)
- Test: `test/run.js` หัวข้อใหม่ "22. จดมิเตอร์ — บันทึกและสิทธิ์"

**Interfaces:**
- Consumes: Task 1 ทั้งหมด · Task 2 `billBlobDelete_` · 1a `requireBillHost_`, `billRoomCfg_`, `billUtilityCharge_`, `billRateFromBills_`, `BILL_MONTH_RE`, `BILL_OCCUPIED`, `actorUsername_`, `logActivity_`
- Produces:
  - `billMeterRound_(kind, month, role) -> {month, billMonth, kind, canEdit, waterNeeded, settings:{spikePct, spikeMin, vacantMax}, rooms:[RoomRow], summary:{total, done, photoOnly, missing:[room], unitsTotal, chargeTotalSatang, billUnits:number|null, overBill:boolean}}` — **ตัวเดียวที่ 1c จะใช้**
    - `RoomRow = {room, floor, status, occupied, prev, prevFrom, cur, units, months, negative, charge:{satang,incomplete,text}|null, chargeLabel:''|'เหมา'|'ไม่เก็บ', warnings:[{code,text}], id, photo, readAt, note, updatedAt, updatedBy, history:[{at,by,from,to,reason}], start:{id,value}|null, change:{oldId,oldEnd,newId,newStart,readAt}|null, rolloverAt}`
    - ห้องเรียงตาม `Rooms` (ชั้น, ห้อง) · แถวของห้องที่ไม่อยู่ใน `Rooms` ไม่แสดง · `status` = ค่าที่จำไว้กับแถว ถ้าไม่มีใช้ `Rooms.status` ปัจจุบัน · `occupied` = status เป็น `BILL_OCCUPIED`
    - `charge` คิดเฉพาะห้อง occupied: `billUtilityCharge_(method, cfg, units, persons)` โดย `cfg = billRoomCfg_(BillRooms row, kind==='ไฟ'?'elec':'water')` และ `cfg.billRate = billRateFromBills_(บิล BillUtilities ชนิดเดียวกัน เดือน M)` · วิธีที่ใช้หน่วย (`billMethodUsesUnits_`) และ units null → charge null · วิธีเหมา/ไม่เก็บ คิดยอดได้เสมอ (ไม่ต้องมีหน่วย) และ `chargeLabel` เป็น 'เหมา'/'ไม่เก็บ'
    - `history` ของคำเตือน spike = หน่วยของ 3 รอบก่อนหน้า (คิดด้วย `billMeterUnits_` ทีละรอบ)
    - `startDiff` = ค่า `ตั้งต้น` ของเดือน M − ค่า `ประจำเดือน` ล่าสุดก่อน M (เมื่อมีทั้งคู่และไม่เท่ากัน) ไม่งั้น null
    - `summary.billUnits` = ผลรวม `units` ของ BillUtilities ชนิดเดียวกันเดือน M (ไม่มี → null) · `overBill = billUnits !== null && unitsTotal > billUnits`
    - `waterNeeded` = มีห้องที่ `billMethodUsesUnits_(waterMethod)`
  - `saveBillMeters_({entries, by, role}) -> {results:[{room, ok, error?, conflict?:{value, updatedAt, updatedBy}}], round}` — ผลเรียงตามห้องที่พบครั้งแรกใน `entries` · `round = billMeterRound_(entries[0].kind, entries[0].month, role)` (entries ว่าง → round null)
    - `entry = {room, kind, month, type, value, rolloverAt, readAt, photo, note, reason, base}` — `base` = `updatedAt` (ข้อความ ISO) ที่เครื่องเห็นตอนพิมพ์ หรือ '' ถ้าเห็นว่ายังไม่มี
    - จัดกลุ่มตามห้อง ประมวลทีละห้องแบบทั้งหมดหรือไม่มีเลย (คู่เปลี่ยนมิเตอร์ต้องมาด้วยกัน) · ห้องอื่นไม่กระทบกัน
    - หาแถวเดิมด้วย (room, kind, month, type) แล้วทับ ไม่เพิ่มแถวใหม่ · `base` ไม่ตรงกับ `updatedAt` ของแถวเดิม: ถ้าเลข/รูปที่ส่งมาเท่ากับของเดิม → ok (ส่งซ้ำ) · ไม่เท่า → `conflict` ไม่บันทึก
    - ทำความสะอาดเลข: ตัดช่องว่าง/จุลภาค แปลงเลขไทยเป็นอารบิก ต้องเป็นจำนวนเต็ม ≥ 0 · ว่างได้เฉพาะ `ประจำเดือน` ที่มี `photo` · ข้อความผิดขึ้นต้น `'ห้อง ' + room + ': '`
    - เลขเดิมมีค่าแล้วเปลี่ยนเป็นค่าอื่น → ต้องมี `reason` และต่อท้าย `history` (`{at, by, from, to, reason}`) · `ตั้งต้น` ของห้องที่มี `ประจำเดือน` ก่อนหน้าแล้ว → ต้องมี `reason`
    - หลังวางค่าใหม่ คิด `billMeterUnits_` ของรอบ M และรอบที่บันทึกแล้วถัดไปทุกชนิดเดียวกัน · รอบ M ติดลบ → `error: 'ห้อง X: เลขน้อยกว่าเลขก่อน — เลือก มิเตอร์วน / เปลี่ยนมิเตอร์ / แก้เลข'` · รอบถัดไปติดลบ → `error: 'ห้อง X: ทำให้รอบ <เดือนไทย> ติดลบ'`
    - `ประจำเดือน` จำ `status` จาก `Rooms` ตอนบันทึก · `readAt` ว่าง → วันนี้ · `updatedBy = by` · เปลี่ยนรูป → `billBlobDelete_(รูปเก่า)`
    - `logActivity_('จดมิเตอร์' | 'แก้เลขมิเตอร์', room, kind + ' ' + month + ' ' + value + (reason ? ' (' + reason + ')' : ''))`
  - `deleteBillMeter_({id, reason, by, role}) -> {round}` — ต้องมี `reason` · ลบคู่เปลี่ยนมิเตอร์ทั้งคู่ · ลบรูป · ลงประวัติการแก้ไข
  - `billMeterEffect_(id) -> {text}` — ข้อความผลกับรอบถัดไป เช่น `'รอบ ธ.ค. 2569 จะไปใช้เลขรอบ ต.ค. 2569 (รวม 2 เดือน)'` / `'รอบ ธ.ค. 2569 จะต้องใส่เลขตั้งต้นก่อน'` / `'ไม่มีรอบถัดไปที่ได้รับผล'`
  - Routes ใน `API_ROUTES`: `'billMeter.get': (p, role) => billMeterRound_(p.kind || 'ไฟ', p.month, role)` · `'billMeter.save': (p, role) => saveBillMeters_({ entries: p.entries, by: actorUsername_(p), role: role })` · `'billMeter.delete': (p, role) => deleteBillMeter_({ id: p.id, reason: p.reason, by: actorUsername_(p), role: role })` · `'billMeter.effect': p => billMeterEffect_(p.id)`
  - `billWaterCheck_(month)`: ห้องที่ `billMethodUsesUnits_(waterMethod)` ใช้ `charge` จาก `billMeterRound_('น้ำ', month)` · ยังไม่มีหน่วย → อยู่ใน `missingRooms`

- [ ] **Step 1: เขียนเทสต์ที่ล้มก่อน** (หัวข้อ 22 · ใช้ `bs`/`vs` แบบหัวข้อ 20 ภายใต้ `onCloudflare_ = () => true` · เตรียม: ห้อง 111–113 สถานะ `มีผู้เช่า`, 114 สถานะ `ว่าง` (แก้ `Rooms` ด้วย `updateRow_`) และ `billRoom.save` ห้อง 111–114 ไฟ `คิดตามจริง` อัตรา 6.5 · เช็ก Apps Script ปฏิเสธ `billMeter.get` ใส่ในบล็อก Apps Script ของหัวข้อ 20 ก่อน `onCloudflare_ = () => true`)
```js
const ms = (entries) => bs('billMeter.save', { entries: entries.map(e => Object.assign({ kind: 'ไฟ', month: '2026-11', type: 'ประจำเดือน', base: '' }, e)) });
const row = (room, m) => bs('billMeter.get', { kind: 'ไฟ', month: m || '2026-11' }).data.rooms.filter(r => r.room === room)[0];
check('ไม่มีเลขก่อน → ใส่เลขตั้งต้น', row('111').units, null);
check('ตั้งต้น + เลขเดือนนี้ บันทึกพร้อมกัน', ms([{ room: '111', type: 'ตั้งต้น', value: 4512 }, { room: '111', value: '4,630' }]).data.results[0].ok, true);
check('หน่วย 118 ค่าไฟ 767.00', [row('111').units, row('111').charge.satang], [118, 76700]);
check('ส่งซ้ำด้วย base เก่า เลขเดิม → ok ไม่ซ้ำแถว', [ms([{ room: '111', value: 4630 }]).data.results[0].ok, readRows_(SHEETS.BILL_METERS).filter(r => r.room === '111' && r.type === 'ประจำเดือน').length], [true, 1]);
check('ส่งเลขอื่นด้วย base เก่า → conflict', !!ms([{ room: '111', value: 4700 }]).data.results[0].conflict, true);
check('แก้เลขไม่มีเหตุผล → ปฏิเสธ', ms([{ room: '111', value: 4640, base: row('111').updatedAt }]).data.results[0].ok, false);
check('แก้เลขมีเหตุผล → เก็บประวัติ', (ms([{ room: '111', value: 4640, base: row('111').updatedAt, reason: 'พิมพ์ผิด' }]), [row('111').cur, row('111').history.length, row('111').history[0].reason]), [4640, 1, 'พิมพ์ผิด']);
check('เลขถอยหลัง → error บอกทางเลือก', /มิเตอร์วน/.test(ms([{ room: '112', type: 'ตั้งต้น', value: 9950 }, { room: '112', value: 30 }]).data.results[0].error), true);
check('มิเตอร์วนที่ 10000 → 80 หน่วย', (ms([{ room: '112', type: 'ตั้งต้น', value: 9950 }, { room: '112', value: 30, rolloverAt: 10000 }]), row('112').units), 80);
check('ทศนิยม/ติดลบ/ตัวอักษร → ปฏิเสธพร้อมห้อง', ['4630.7', '-5', 'abc'].map(v => /^ห้อง 113: /.test(ms([{ room: '113', type: 'ตั้งต้น', value: v }]).data.results[0].error)), [true, true, true]);
check('เลขไทย/ช่องว่างรับได้', (ms([{ room: '113', type: 'ตั้งต้น', value: ' ๔๕๑๒ ' }]), row('113').prev), 4512);
// แก้รอบก่อนจนรอบถัดไปติดลบ → ปฏิเสธ
ms([{ room: '111', month: '2026-12', value: 4700 }]);
check('แก้ พ.ย. เป็น 4800 ทำให้ ธ.ค. ติดลบ → ปฏิเสธ', /ติดลบ/.test(ms([{ room: '111', value: 4800, base: row('111').updatedAt, reason: 'x' }]).data.results[0].error), true);
check('ผลการลบบอกรอบถัดไป', /ธ\.ค\. 2569/.test(bs('billMeter.effect', { id: row('111').id }).data.text), true);
check('ลบต้องมีเหตุผล', bs('billMeter.delete', { id: row('111').id }).ok, false);
check('ผู้ดู: ดูได้ บันทึกไม่ได้', [vs('billMeter.get', { month: '2026-11' }).ok, vs('billMeter.save', { entries: [] }).ok, vs('billMeter.get', { month: '2026-11' }).data.canEdit], [true, false, false]);
check('ห้องที่ไม่มีใน Rooms ไม่แสดง ไม่พัง', (insertRow_(SHEETS.BILL_METERS, { id: 'MTRx', room: '999', kind: 'ไฟ', month: '2026-11', type: 'ประจำเดือน', value: 1 }), bs('billMeter.get', { month: '2026-11' }).data.rooms.some(r => r.room === '999')), false);
check('รวมเกินบิลการไฟฟ้า → overBill', (bs('billUtility.save', { record: { month: '2026-11', kind: 'ไฟ', total: 100, units: 50 } }), bs('billMeter.get', { month: '2026-11' }).data.summary.overBill), true);
check('ห้องว่าง: มีหน่วย ไม่มีค่าไฟ', (ms([{ room: '114', type: 'ตั้งต้น', value: 10 }, { room: '114', value: 20 }]), [row('114').units, row('114').charge]), [10, null]);
check('ตั้งต้นใหม่ทับเลขเดือนก่อนต้องมีเหตุผล และเตือนส่วนต่าง', (ms([{ room: '111', month: '2027-01', type: 'ตั้งต้น', value: 4712, reason: 'ลอกจาก Horga' }]), row('111', '2027-01').warnings.some(w => w.code === 'start-diff')), true);
```
เพิ่มเทสต์: ห้องที่ค่าไฟ `เหมาจ่ายรายเดือน` ยังไม่มีเลข → `charge.satang` เท่ายอดเหมา และ `chargeLabel` = 'เหมา' · คู่เปลี่ยนมิเตอร์ส่งครึ่งเดียว → ปฏิเสธ · ส่งคู่ครบ → 113 หน่วย · เปลี่ยนรูปแล้ว `billBlobGet_(รูปเก่า)` เป็น null · ถ่ายรูปอย่างเดียว (value ว่าง + photo) → ok และ `summary.photoOnly` = 1 · `billWaterCheck_` ห้องน้ำคิดตามหน่วยที่มีเลข → นับยอด ไม่มีเลข → อยู่ใน `missingRooms` · จำนวน route = 99
- [ ] **Step 2: รัน `node test/run.js`** — คาดว่าล้มที่ `ไม่รู้จักคำสั่ง: billMeter.get`
- [ ] **Step 3: เขียน `src/BillMeters.gs` และเพิ่ม route ตาม Interfaces** · ชื่อเดือนไทยใช้ตัวช่วยเดิมของโปรเจกต์ถ้ามี (ค้น `เดือน` ใน `src/Util.gs`) ไม่งั้นเพิ่ม `billMonthThai_(month) -> 'พ.ย. 2569'` ใน `BillMeterCalc.gs`
- [ ] **Step 4: รัน `node build/bundle.js && node test/run.js && node test/upgrade.js && node build/verify-bundle.js`** — ผ่านทั้งหมด
- [ ] **Step 5: Commit** — `git commit -m "Add meter reading save, edit history and round summary"`

### Task 4: หน้า "จดมิเตอร์" แบบตาราง (คอม) + เมนู + ใบจด

**Files:**
- Create: `src/ui/Meters.html`
- Modify: `src/ui/App.html:30` (เพิ่ม `{ id:'meters', ic:'⚡', label:'จดมิเตอร์', sub:'จดเลขมิเตอร์ไฟรายห้อง แนบรูป พิมพ์ใบจด', cfOnly:true }` ต่อจาก `rooms`) · `src/ui/Rent.html:16` (แบบเดียวกัน + `tab:'มิเตอร์'`)
- Modify: `src/ui/Index.html` (include `ui/Meters`) · `build/bundle.js:42,58,104,118` และ `cloudflare/build.js:33` (เพิ่ม `'Meters'` ต่อจาก `'BillSettings'`)
- Modify: `test/cloudflare.js:652` (เมนูเว็บค่าเช่า 5 → 6 หน้า มี "จดมิเตอร์")
- Test: `test/cloudflare.js` (หัวข้อใหม่ในลูป คอม/มือถือ + ระบบหลัก + ผู้ดู) · `build/verify-bundle.js` (ถ้าเช็กรายการไฟล์ ui)

**Interfaces:**
- Consumes: Task 3 routes และรูปแบบ `RoomRow`/`summary`
- Produces: `ROUTES.meters = {load, render, after}` · สถานะ `MT = {kind, month, data, mode:'table'|'card', edits:{[room]:{value, start, reason}}, results:{[room]:{error, conflict}}}` · `mtDefaultMonth(date:Date) -> 'YYYY-MM'` (= เดือนของ วันนั้น − 15 วัน) · `mtMonthLabel(month) -> 'พ.ย. 2569'` · `mtEntriesFromEdits() -> entry[]` · `mtSaveAll() -> Promise` · `mtPrint()` · `mtOpenMenu(room)` (เมนู ⋯) — Task 5 เพิ่มโหมด card และรูปเข้าไปใน `MT`

- [ ] **Step 1: เขียนเทสต์ที่ล้มก่อน** (`test/cloudflare.js` · เตรียมข้อมูลผ่าน API: 111 มีเลข ต.ค., 112 ไม่มีเลขก่อน)
  - `mtDefaultMonth(new Date('2026-12-01'))` = '2026-11' · `mtDefaultMonth(new Date('2027-01-01'))` = '2026-12' · `mtDefaultMonth(new Date('2026-11-30'))` = '2026-11' (ประเมินใน `page.evaluate`)
  - ทั้งเว็บหลักและเว็บค่าเช่ามีเมนู "จดมิเตอร์" · หัวหน้ามีข้อความ "ขึ้นบิลเดือน" ของเดือนถัดไป และปุ่ม ‹ › ข้ามปีได้ (ธ.ค. 2569 → ม.ค. 2570)
  - จอ 1920 และ 360: `document.documentElement.scrollWidth <= innerWidth`
  - ห้อง 112 มีช่อง "เลขตั้งต้น" · พิมพ์เลข 111 แล้วกด Enter โฟกัสไปช่องห้องถัดไป · แถบล่างขึ้น "บันทึก (1 ห้อง)"
  - บันทึกทั้งหน้าโดยมีห้องหนึ่งเลขถอยหลัง → ข้อความ "บันทึกแล้ว 1 ห้อง · ต้องแก้ 1 ห้อง" แถวที่ผิดมีปุ่ม "มิเตอร์วน" "เปลี่ยนมิเตอร์" "แก้เลข" · กด "มิเตอร์วน" ใส่ 10000 → บันทึกได้ หน่วยถูก
  - เมนู ⋯ › เปลี่ยนมิเตอร์: ใส่เลขสุดท้ายเครื่องเก่า เลขเริ่มเครื่องใหม่ วันที่ → หน้าต่างโชว์หน่วยรวมก่อนยืนยัน → บันทึกแล้วหน่วยตรงกับ `billMeter.get`
  - หัวหน้าแสดง "จดแล้ว x/y" และ "ยังไม่ได้จด n ห้อง" ตรงกับ `summary` · กล่องสรุปมีหน่วยรวมและเตือนเมื่อ `overBill`
  - แก้เลขที่บันทึกแล้ว → ต้องกรอกเหตุผลก่อนบันทึก · เมนู ⋯ › ประวัติ เห็นเหตุผล
  - ปุ่มพิมพ์ใบจด → หน้าพิมพ์มีเลขเดือนก่อนของ 111 และช่องว่าง (ตรวจด้วย `page.emulateMedia({ media: 'print' })`)
  - ผู้ดูอย่างเดียว: ไม่มีช่องกรอกและไม่มีปุ่มบันทึก
  - มีห้องที่ค่าน้ำคิดตามหน่วย → แท็บ "น้ำ" ขึ้น · ไม่มี → ไม่ขึ้น
- [ ] **Step 2: รัน `node build/bundle.js && node cloudflare/build.js && node test/cloudflare.js`** — คาดว่าล้มที่ไม่มีเมนู "จดมิเตอร์"
- [ ] **Step 3: สร้าง `src/ui/Meters.html` ตามภาพร่างสเปกข้อ 6 (คอม)** · ใช้ส่วนประกอบหน้าตาที่มีแล้วใน `Style.html`/`BillSettings.html` · เตือนก่อนออกจากหน้าเมื่อมีที่ยังไม่บันทึก · เหตุผลของห้องที่แก้หลายห้องพร้อมกันถามครั้งเดียวในหน้าต่างเดียว · ลบเลข: เรียก `billMeter.effect` แล้วแสดงในหน้าต่างยืนยันพร้อมช่องเหตุผล · เมนู ⋯ › หมายเหตุ มีช่อง "วันที่จด" (`readAt`) ให้แก้ได้
- [ ] **Step 4: รันชุดเดียวกับ Step 2 และ `node build/verify-bundle.js`** — ผ่านทั้งหมด
- [ ] **Step 5: Commit** — `git commit -m "Add the meter reading page with the floor table and print sheet"`

### Task 5: โหมดมือถือทีละห้อง + รูป + ค้างส่งในเครื่อง

**Files:**
- Modify: `src/ui/Meters.html`
- Modify: `src/ui/BillSettings.html:1130` (`bsShrinkImage(file, maxBytes, side)` — พารามิเตอร์ที่ 3 ไม่ใส่ = `BS_IMG_SIDE` เดิม)
- Test: `test/cloudflare.js` (หัวข้อมือถือ 360px)

**Interfaces:**
- Consumes: Task 4 `MT`, `mtSaveAll`, `mtEntriesFromEdits` · Task 3 `billMeter.save` (ผลรายห้อง + `conflict`) · `billFile.save`/`billFile.get`
- Produces: `MT.mode = 'card'` (ค่าเริ่มเมื่อจอกว้าง < 768px) · `MT.cardRoom` · `mtSaveOne(room) -> Promise` · `mtAttachPhoto(room, file) -> Promise` (ย่อด้าน 1600px ไม่เกิน 400 KB) · `mtOpenPhoto(room)` (รูปใหญ่ + ช่องกรอก) · คิวในเครื่อง `mtQueue` — เลขใน `localStorage` คีย์ `mt-queue-v1`, รูปใน IndexedDB ฐาน `mt-photos` (ทุกการอ่าน/เขียนครอบ try/catch) · `mtQueueFlush() -> Promise` เรียกตอนโหลดหน้า, เหตุการณ์ `online`, และทุก 30 วินาทีเมื่อมีคิว

- [ ] **Step 1: เขียนเทสต์ที่ล้มก่อน** (Playwright จอ 360 · บริบทเบราว์เซอร์เดียวกันตลอด)
  - เปิดหน้าแล้วอยู่โหมดทีละห้อง ปุ่มห้องด้านบนมีสี 3 แบบตามสถานะ · มีปุ่ม "ดูเป็นตาราง"
  - พิมพ์เลข → "บันทึก แล้วไปห้อง …" → เซิร์ฟเวอร์มีเลข และหน้าย้ายไปห้องถัดไป
  - แนบรูปด้วย `setInputFiles` (รูปตัวอย่างใน `test/fixtures/`) โดยไม่กรอกเลข → บันทึกได้ ปุ่มห้องเป็นสี "มีรูปรอกรอก"
  - รูป JPEG ขนาดใหญ่ (สร้างด้วย canvas ~4000px) → ขนาดที่ส่งไม่เกิน 400 KB · ไฟล์ที่ไม่ใช่รูป → ข้อความไทย ไม่ค้าง
  - `context.setOffline(true)` → บันทึก → ป้าย "รอส่ง 1 ห้อง" → โหลดหน้าใหม่ป้ายยังอยู่ → `setOffline(false)` → ส่งสำเร็จ ป้ายหายและเซิร์ฟเวอร์มีเลข
  - คิวค้างในเครื่องด้วยเลข A ระหว่างนั้นบันทึกเลข B ห้องเดียวกันผ่าน API → ต่อเน็ต → หน้าต่างถาม "มีเลข … บันทึกไว้แล้ว — ใช้เลขไหน" · เลือกเลขในเครื่อง → เซิร์ฟเวอร์เป็น A และประวัติมีเหตุผล
  - จอคอม: กดรูปของห้องที่มีรูปรอกรอก → เห็นรูปใหญ่และช่องกรอก · Enter → ไปห้องถัดไปที่มีรูปรอกรอก
- [ ] **Step 2: รัน `node build/bundle.js && node cloudflare/build.js && node test/cloudflare.js`** — คาดว่าล้มที่ไม่พบโหมดทีละห้อง
- [ ] **Step 3: เขียนโหมดทีละห้อง รูป และคิวตาม Interfaces** · ปุ่มถ่ายรูปใช้ `<input type="file" accept="image/*" capture="environment">` · เลือกเลขในเครื่องตอนชนกัน → ส่งใหม่ด้วย `base` ของเซิร์ฟเวอร์และ `reason: 'เลือกใช้เลขจากเครื่องที่ส่งค้าง'`
- [ ] **Step 4: รันชุดเดียวกับ Step 2 และ `node test/run.js && node build/verify-bundle.js`** — ผ่านทั้งหมด
- [ ] **Step 5: Commit** — `git commit -m "Add one-room phone mode, meter photos and an offline send queue"`

### Task 6: กล่องเกณฑ์เตือนในตั้งค่าบิล + ทดสอบ runtime จริง + ออกรุ่น 1.11.0

**Files:**
- Modify: `src/ui/BillSettings.html` (แท็บ "ค่าน้ำ-ค่าไฟ" เพิ่มกล่อง "การเตือนตอนจดมิเตอร์" 3 ช่อง บันทึกด้วย `billBuilding.save`)
- Modify: `cloudflare/e2e.js` (อัปโหลดรูปขนาดใกล้ 400 KB และจดมิเตอร์ 1 ห้องบน `wrangler dev` จริง)
- Modify: `src/Config.gs` (`APP.VERSION = '1.11.0'`) · `build/` (ผลจาก `node build/bundle.js`) · `CLAUDE.md` (สถานะ: 1b ทำแล้ว รอเจ้าของลอง · จำนวนเทสต์ใหม่) · `docs/HORGA-RESEARCH.md` หัวข้อ 4 (1b ✅ และงานเก็บตกที่ทำแล้ว: ทดสอบอัปโหลด 400 KB บน runtime จริง, โหลดรูปทีละรูป)
- Test: `test/cloudflare.js` · `cloudflare/e2e.js`

- [ ] **Step 1: เขียนเทสต์ที่ล้มก่อน** — `test/cloudflare.js`: แท็บค่าน้ำ-ค่าไฟมีกล่องเกณฑ์ 3 ช่องค่าเริ่ม 50/30/5 · แก้ spike_pct เป็น 80 แล้วบันทึก → `billMeter.get` คืน `settings.spikePct` = 80 และคำเตือนพุ่งเปลี่ยนตาม · ผู้ดูเห็นแต่แก้ไม่ได้ · `cloudflare/e2e.js`: รูป ~390 KB ผ่าน `billFile.save` แล้ว `billFile.get` ได้ขนาดเท่าเดิม · `billMeter.save` 1 ห้องสำเร็จ
- [ ] **Step 2: รันชุดที่เกี่ยวข้อง** — คาดว่าล้มที่ไม่พบกล่องเกณฑ์
- [ ] **Step 3: เพิ่มกล่องและเทสต์ runtime · เปลี่ยนรุ่น · อัปเดตเอกสาร**
- [ ] **Step 4: รันครบทุกชุดใน Global Constraints** — ผ่านทั้งหมด (จดจำนวนข้อของแต่ละชุดลง `CLAUDE.md`)
- [ ] **Step 5: Commit** — `git commit -m "Release 1.11.0: meter reading for M Corner Rent"` (push และ deploy เป็นงานของผู้คุมงานหลังตรวจภาพรวม)
