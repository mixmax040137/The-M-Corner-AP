# เฟส 1a หน้าตั้งค่าบิล — แผนลงมือ

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** เมนู "ตั้งค่าบิล" ในเว็บ M Corner Rent (7 แท็บ) ที่เจ้าของแก้ราคา/วิธีคิด/ค่าปรับ/บัญชีรับเงิน/บิลการไฟฟ้า-ประปาได้เอง เก็บบน Cloudflare อย่างเดียว พร้อมสูตรคำนวณกลางที่ 1c จะใช้ต่อ

**Architecture:** เพิ่มตาราง `Bill*` 6 ตารางใน `SCHEMA` ที่ซิงก์ไม่ได้ (ใส่ใน `SYNC_SKIP`) และไม่ถูกสร้าง/อ่านฝั่ง Apps Script · สูตรล้วนอยู่ `src/BillCalc.gs` · เก็บ/อ่าน/ตรวจสิทธิ์อยู่ `src/BillSettings.gs` (API `bill*`) · หน้าจออยู่ `src/ui/BillSettings.html` (ใส่ใน `Index.html` ทุกเว็บ แต่เมนูโชว์เฉพาะตอนรันบน Cloudflare — ทั้งเว็บบิลค่าเช่าและระบบหลัก) · `cloudflare/server.mjs` ไม่ลบตารางชุดนี้ตอนเชื่อมต่อใหม่

**Tech Stack:** Apps Script–style JS (ES5 ใน `src/*.gs`), Cloudflare Worker + Durable Object SQLite (`cloudflare/`), HTML/JS หน้าเดียว, ทดสอบด้วย `node` + mock-gas และ Playwright Chromium (`test/cloudflare.js`)

**Spec:** `docs/superpowers/specs/2026-12-01-phase1a-bill-settings-design.md` (อนุมัติ 1 ธ.ค. 2569)

## Global Constraints
- ห้ามเปลี่ยน `SCHEMA_VERSION` (ต้องยังเป็น 10)
- ตาราง `Bill*` ห้ามซิงก์ไป Apps Script และห้ามถูกสร้างใน Google Sheet; การเชื่อมต่อใหม่/ตรวจเทียบ/ส่งทับ ห้ามลบหรือแตะ
- ห้ามฝังตัวเลข/ข้อความธุรกิจในโค้ด — ค่าเริ่มต้นอยู่ใน `DEFAULT_SETTINGS` และตารางเท่านั้น
- เลขบัญชี/พร้อมเพย์: ห้ามอยู่ในไฟล์รีโป ห้ามลง ActivityLog เต็ม ผู้ใช้ "ดูอย่างเดียว" เห็นแค่ `•••• ` + 4 ตัวท้าย
- ชื่อฟังก์ชันห้ามซ้ำข้ามไฟล์ `.gs` และข้ามไฟล์ `ui/` · โค้ดฝั่ง Cloudflare รันแบบ strict mode · ES5 ใน `.gs`
- หน้าจอ 360–1920px ไม่ล้นด้านข้าง · เนื้อหากว้างไม่เกิน 1320px · ข้อความหน้าจอภาษาไทย
- คำนวณเงินเป็นสตางค์จำนวนเต็ม · ราคาต่อหน่วยจากบิลปัดขึ้นทศนิยม 2 ตำแหน่ง · ยอดรวมทั้งบิลปัดขึ้นเป็นบาทเต็ม (ค่าเริ่ม)
- คำสั่งที่เขียนข้อมูลต้องลงท้าย `.save` หรือ `.delete` (ให้ `WRITE_ACTIONS`/`MUTATING_ACTIONS` เดิมจับสิทธิ์และคิวล็อกให้)
- ชุดทดสอบเดิมทั้งหมดต้องผ่าน: `node build/bundle.js` · `node test/run.js` · `node test/upgrade.js` · `node build/verify-bundle.js` · `node artifact/build.js && node artifact/verify.js` · `node cloudflare/build.js && node test/cloudflare.js` · `cd cloudflare && node e2e.js`
- ครั้งแรกต้องรัน `cd cloudflare && npm install` (ติดตั้งตาม `package.json` ของโปรเจกต์) ก่อนชุด Chromium/Cloudflare

## Review Focus
1. **เชื่อมต่อ Apps Script ใหม่ (`/setup/pair`) ระหว่างมีข้อมูล `Bill*`** → ข้อมูลตั้งค่าบิลต้องอยู่ครบ (ทั้งกรณีสำเร็จและกรณีนำเข้าล้มเหลว) — Task 4
2. **ตัวเลขที่พิมพ์มาแปลก ๆ** ("2,600", "", "-5", "abc", "6.505") ในช่องเงิน/อัตรา → รับแบบมีจุลภาค ปฏิเสธติดลบ/ไม่ใช่ตัวเลขพร้อมข้อความไทยบอกช่อง — Task 3
3. **ห้องที่ยังไม่มีแถว `BillRooms` แล้วบันทึกแค่บางช่อง** → ช่องอื่นต้องไม่ถูกล้าง (patch ทีละช่อง) และค่าห้องตั้งต้นมาจาก `Rooms.rent` — Task 3
4. **รูปใหญ่/ชนิดแปลก** (รูปมือถือ 5 MB, HEIC, PDF) → หน้าเว็บย่อก่อนส่ง เซิร์ฟเวอร์ปฏิเสธเกินขนาด/ไม่ใช่ png-jpeg-webp — Task 3 (เซิร์ฟเวอร์) + Task 7 (หน้าเว็บ)
5. **มือถือ 360px เลือกหลายห้อง** → แถบปุ่มล่างไม่บังการ์ดแถวสุดท้าย และหน้าไม่ล้นด้านข้าง — Task 5

---

### Task 1: ตาราง `Bill*` และการกันไม่ให้ไป Google

**Files:**
- Modify: `src/Config.gs` (`SHEETS`, `SCHEMA`, `DEFAULT_SETTINGS`, เพิ่ม `BILL_SHEETS`)
- Modify: `src/Util.gs` (เพิ่ม `hostSheets_`, `isBillSheet_`)
- Modify: `src/Sync.gs:28` (`SYNC_SKIP`) · `src/Setup.gs:50` · `src/Backup.gs:32` และใน `importAll_` · `src/Api.gs:178`
- Test: `test/run.js` (หัวข้อใหม่ "ตาราง Bill เก็บบน Cloudflare อย่างเดียว" + แก้เช็ก "สร้างครบทุกชีต" บรรทัด 38)

**Interfaces:**
- Produces: `SHEETS.BILL_ROOMS='BillRooms'`, `BILL_SERVICES='BillServices'`, `BILL_ROOM_SERVICES='BillRoomServices'`, `BILL_ACCOUNTS='BillAccounts'`, `BILL_UTILITIES='BillUtilities'`, `BILL_FILES='BillFiles'` · `BILL_SHEETS: string[]` · `isBillSheet_(name) -> boolean` · `hostSheets_() -> string[]` (ทุกชื่อใน `SHEETS`; ตัด `BILL_SHEETS` ออกเมื่อ `!onCloudflare_()`)
- คอลัมน์ (key:type) ตามสเปกข้อ 5.1:
  - BillRooms: `room:text, rentRoom:money, rentFurniture:money, elecMethod:text, elecRate:number, elecParams:text, waterMethod:text, waterRate:number, waterParams:text, persons:number, accountId:text, lateFeeMode:text, note:multiline, updatedAt:date`
  - BillServices: `id:text, name:text, kind:select[ค่าบริการ,ส่วนลด], calc:select[เหมาต่อเดือน,อ้างอิงมิเตอร์น้ำ,อ้างอิงมิเตอร์ไฟ], parts:text, taxTag:select[ค่าบริการ,ค่าสาธารณูปโภค,ยกเว้น VAT], order:number, active:bool, note:multiline, updatedAt:date`
  - BillRoomServices: `id:text, room:text, serviceId:text, amount:money, updatedAt:date`
  - BillAccounts: `id:text, bank:text, branch:text, accountName:text, accountNo:text, promptpayType:select[เบอร์โทร,เลขบัตร/ผู้เสียภาษี,e-wallet,ไม่มี], promptpayId:text, qrImage:text, qrKind:text, hideFromTenant:bool, isDefault:bool, order:number, note:multiline, updatedAt:date`
  - BillUtilities: `id:text, month:text, kind:select[ไฟ,น้ำ], meter:text, total:money, units:number, periodFrom:date, periodTo:date, tariffType:text, photo:text, note:multiline, updatedAt:date`
  - BillFiles: `id:text, mime:text, data:text, size:number, updatedAt:date`
- `DEFAULT_SETTINGS` เพิ่ม (key · ค่าเริ่ม): `bill_issue_day` 31 · `bill_due_day` 10 · `bill_round_total` `ปัดยอดรวมขึ้นเป็นบาทเต็ม` · `bill_late_mode` `ดอกเบี้ยผิดนัด` · `bill_late_interest` 5 · `bill_late_daily` 0 · `bill_late_cap` 0 · `bill_late_tiers` `[]` · `bill_business_type` `บุคคลธรรมดา` · `bill_name` `The M Corner AP` · `bill_address` '' · `bill_tax_id` '' · `bill_phone` '' · `bill_email` '' · `bill_logo` '' · `bill_signer` '' · `bill_signature` '' · `bill_copy_mode` `ต้นฉบับ+สำเนาใน 1 แผ่น` · `bill_footer_invoice` '' · `bill_footer_receipt` '' · `bill_non_vat_note` `ผู้ออกใบรับไม่ได้จดทะเบียนภาษีมูลค่าเพิ่ม` (ป้ายภาษาไทยของแต่ละคีย์ตามสเปกข้อ 5.2)

- [ ] **Step 1: เขียนเทสต์ที่ล้มก่อน** (หัวข้อใหม่ใน `test/run.js` หลังหัวข้อ 2)
```js
check('BILL_SHEETS มี 6 ตาราง', BILL_SHEETS.length, 6);
check('ตาราง Bill ไม่ซิงก์', BILL_SHEETS.every(n => !syncable_(n)), true);
check('Apps Script ไม่สร้างตาราง Bill', BILL_SHEETS.some(n => !!SpreadsheetApp.getActiveSpreadsheet().getSheetByName(n)), false);
check('ส่งออกให้อีกฝั่งไม่มีตาราง Bill', BILL_SHEETS.some(n => n in syncExport_().sheets), false);
check('สำรอง JSON ฝั่ง Apps Script ไม่มีตาราง Bill', BILL_SHEETS.some(n => n in exportAll_().sheets), false);
check('ค่าเริ่มต้นวันออกบิล 31 / ครบกำหนด 10', [getSetting_('bill_issue_day',''), getSetting_('bill_due_day','')].map(String), ['31','10']);
check('SCHEMA_VERSION ยังเป็น 10', SCHEMA_VERSION, 10);
```
และแก้เช็กบรรทัด 38 ให้เทียบกับ `hostSheets_()` แทน `Object.keys(SHEETS)`
- [ ] **Step 2: รัน `node test/run.js`** — คาดว่าล้มที่ `BILL_SHEETS is not defined`
- [ ] **Step 3: เพิ่มตาราง/ค่าตั้ง/ตัวช่วยตาม Interfaces แล้วเปลี่ยนลูป 5 จุด** (`Setup.gs:50`, `Backup.gs:32`, `importAll_` ข้ามชื่อที่ไม่อยู่ใน `hostSheets_()`, `Api.gs:178`, `Sync.gs` `SYNC_SKIP = [SHEETS.SESSIONS].concat(BILL_SHEETS)`) ให้ใช้ `hostSheets_()`
- [ ] **Step 4: รัน `node test/run.js` และ `node test/upgrade.js`** — ผ่านทั้งหมด (726 เดิม + ใหม่)
- [ ] **Step 5: Commit** — `git commit -m "Add Cloudflare-only Bill tables and keep them out of Apps Script"`

### Task 2: สูตรกลาง `src/BillCalc.gs`

**Files:**
- Create: `src/BillCalc.gs`
- Modify: `build/bundle.js:13-16` (`GS_ORDER` ใส่ `BillCalc.gs`, `BillSettings.gs` ก่อน `Api.gs`) · `test/run.js:6-9` (`order` เหมือนกัน)
- Test: `test/run.js` (หัวข้อ "สูตรค่าน้ำ-ค่าไฟ-ค่าปรับ")

**Interfaces:**
- Produces:
  - `BILL_UTIL_METHODS` = `['ไม่เก็บ','เหมาจ่ายรายเดือน','เหมาจ่ายรายหัว','คิดตามจริง','คิดตามจริง (ขั้นต่ำเป็นจำนวนเงิน)','คิดตามจริง (ขั้นต่ำเป็นยูนิต)','คิดตามจริง (บวกส่วนต่างจากราคาขั้นต่ำ)','คิดตามจริง (แบบขั้นบันได)','อ้างอิงตามใบแจ้งหนี้']`
  - `BILL_LATE_MODES` = `['ดอกเบี้ยผิดนัด','รายวัน','ขั้นบันได','ปิด']` · `BILL_ROUND_MODES` = `['ปัดยอดรวมขึ้นเป็นบาทเต็ม','ไม่ปัด','ปัดทุกรายการขึ้น']`
  - `bahtToSatang_(v) -> int` (รับ "2,600"/2600.5; ปัดเศษสตางค์ขึ้น) · `satangToBaht_(s) -> number`
  - `billUtilityCharge_(method, cfg, units, persons) -> {satang:int, incomplete:boolean, text:string}` — `cfg = {rate, flat, perHead, minAmount, minUnits, minFlat, tiers:[{from,to|null,rate?,flat?}], billRate}` (บาท) · `text` คือคำอธิบายบรรทัดเดียวใช้ในปุ่ม "ดูตัวอย่างการคำนวณ"
  - `billRateFromBills_(bills:[{total,units}]) -> number|null` (ผลรวม total ÷ ผลรวม units ปัดขึ้น 2 ตำแหน่ง; ไม่มีบิล/หน่วย 0 → null)
  - `billLateFee_(mode, cfg, overdueSatang, daysLate, daysInMonth) -> int satang` — `cfg = {interest, daily, cap, tiers:[{from,to|null,daily?,flat?}]}`
  - `billSplitParts_(parts:[{name,amount,isWater}], amountSatang) -> int[]` (ตามสัดส่วน เศษให้ตัวสุดท้าย)
  - `billRoundBill_(lineSatangs:int[], mode) -> {lines:int[], total:int, adjust:int}`

- [ ] **Step 1: เขียนเทสต์ที่ล้มก่อน** (ตัวเลขทั้งหมดจากตัวอย่างของ Horga ในสมุดบันทึกหัวข้อ 6)
```js
check('ตามจริง 8.50 × 11 = 93.50', billUtilityCharge_('คิดตามจริง', {rate:8.5}, 11).satang, 9350);
check('ตามจริง 8.50 × 202 = 1,717', billUtilityCharge_('คิดตามจริง', {rate:8.5}, 202).satang, 171700);
check('เหมาเดือน 100', billUtilityCharge_('เหมาจ่ายรายเดือน', {flat:100}, 0).satang, 10000);
check('เหมาหัว 100 × 2 คน', billUtilityCharge_('เหมาจ่ายรายหัว', {perHead:100}, 0, 2).satang, 20000);
check('ขั้นต่ำเงิน 15/หน่วย ขั้นต่ำ 100: 5 หน่วย', billUtilityCharge_('คิดตามจริง (ขั้นต่ำเป็นจำนวนเงิน)', {rate:15,minAmount:100}, 5).satang, 10000);
check('ขั้นต่ำเงิน: 20 หน่วย = 300', billUtilityCharge_('คิดตามจริง (ขั้นต่ำเป็นจำนวนเงิน)', {rate:15,minAmount:100}, 20).satang, 30000);
check('ขั้นต่ำยูนิต 7 เหมา 100: 5/7/8 หน่วย', [5,7,8].map(u => billUtilityCharge_('คิดตามจริง (ขั้นต่ำเป็นยูนิต)', {rate:15,minUnits:7,minFlat:100}, u).satang), [10000,10000,12000]);
check('บวกส่วนต่าง 5 หน่วยเหมา 150 +25: 4/5/6', [4,5,6].map(u => billUtilityCharge_('คิดตามจริง (บวกส่วนต่างจากราคาขั้นต่ำ)', {rate:25,minUnits:5,minFlat:150}, u).satang), [15000,15000,17500]);
check('ขั้นบันได 1–100@8, 101+@7: 200 หน่วย = 1,500', billUtilityCharge_('คิดตามจริง (แบบขั้นบันได)', {tiers:[{from:1,to:100,rate:8},{from:101,to:null,rate:7}]}, 200).satang, 150000);
check('ขั้นบันได 1–5@25, 6+ เหมา 150: 4/5/6', [4,5,6].map(u => billUtilityCharge_('คิดตามจริง (แบบขั้นบันได)', {tiers:[{from:1,to:5,rate:25},{from:6,to:null,flat:150}]}, u).satang), [10000,12500,27500]);
check('อ้างอิงบิล 11.22 × 34 = 381.48', billUtilityCharge_('อ้างอิงตามใบแจ้งหนี้', {billRate:11.22}, 34).satang, 38148);
check('อ้างอิงบิล ยังไม่มีบิล → ไม่สมบูรณ์', billUtilityCharge_('อ้างอิงตามใบแจ้งหนี้', {billRate:null}, 34).incomplete, true);
check('ราคาจากบิล 3,589 ÷ 320 ปัดขึ้น = 11.22', billRateFromBills_([{total:3589,units:320}]), 11.22);
check('ราคาจากบิล 454.75 ÷ 27 ปัดขึ้น = 16.85 (Horga โชว์ 16.84)', billRateFromBills_([{total:454.75,units:27}]), 16.85);
check('ราคาจากบิล 2 มิเตอร์ รวมกันก่อนหาร', billRateFromBills_([{total:1000,units:200},{total:500,units:50}]), 6);
check('ดอกเบี้ยผิดนัด 5%/ปี ยอด 5,000 บาท 1 วัน = 0.69', billLateFee_('ดอกเบี้ยผิดนัด', {interest:5}, 500000, 1, 31), 69);
check('ดอกเบี้ยผิดนัด 30 วัน = 20.55', billLateFee_('ดอกเบี้ยผิดนัด', {interest:5}, 500000, 30, 31), 2055);
check('รายวัน 100 ไม่ตั้งเพดาน เดือน 31 วัน ช้า 40 วัน = 3,100', billLateFee_('รายวัน', {daily:100,cap:0}, 500000, 40, 31), 310000);
check('รายวัน 100 เพดาน 500', billLateFee_('รายวัน', {daily:100,cap:500}, 500000, 8, 31), 50000);
check('ขั้นบันได 1–5@20, 6–10@50 ช้า 8 วัน = 250', billLateFee_('ขั้นบันได', {tiers:[{from:1,to:5,daily:20},{from:6,to:10,daily:50}]}, 500000, 8, 31), 25000);
check('ปิดค่าปรับ = 0', billLateFee_('ปิด', {}, 500000, 8, 31), 0);
check('แบ่งรายการย่อย 100+200 กับยอด 450', billSplitParts_([{name:'น้ำ',amount:100,isWater:true},{name:'เน็ต',amount:200}], 45000), [15000,30000]);
check('แบ่งรายการย่อย เศษให้ตัวสุดท้าย', billSplitParts_([{amount:100},{amount:200}], 10001), [3333,6668]);
check('ปัดยอดรวมขึ้นบาทเต็ม 4,063.50 → 4,064', billRoundBill_([260000,26350,120000], 'ปัดยอดรวมขึ้นเป็นบาทเต็ม'), {lines:[260000,26350,120000], total:406400, adjust:50});
check('ไม่ปัด', billRoundBill_([26350], 'ไม่ปัด').total, 26350);
check('ปัดทุกรายการขึ้น', billRoundBill_([26350,9350], 'ปัดทุกรายการขึ้น').lines, [26400,9400]);
check('bahtToSatang_ "2,600"', bahtToSatang_('2,600'), 260000);
```
- [ ] **Step 2: รัน `node test/run.js`** — ล้มที่ `billUtilityCharge_ is not defined`
- [ ] **Step 3: เขียน `src/BillCalc.gs` ตาม Interfaces** — ฟังก์ชันล้วน ไม่อ่าน/เขียนตาราง · ดอกเบี้ย = `ceil(overdue × interest/100 × days / 365)` · ค่าปรับรายวันไม่ตั้งเพดาน → เพดาน = `daysInMonth × daily` · ขั้นบันไดของน้ำไฟ: ช่วงที่มี `flat` คิดเหมาครั้งเดียวเมื่อหน่วยเข้าช่วงนั้น
- [ ] **Step 4: รัน `node test/run.js`** — ผ่าน
- [ ] **Step 5: Commit** — `git commit -m "Add shared bill formulas for utilities, late fees and rounding"`

### Task 3: เก็บ/อ่าน/ตรวจสิทธิ์ `src/BillSettings.gs`

**Files:**
- Create: `src/BillSettings.gs`
- Modify: `src/Api.gs` (เพิ่ม routes ในกลุ่มใหม่ "ตั้งค่าบิล")
- Test: `test/run.js` (หัวข้อ "ตั้งค่าบิล" — ครอบด้วย `const _cf = onCloudflare_; onCloudflare_ = () => true; … onCloudflare_ = _cf;`)

**Interfaces:**
- Consumes: Task 1 ตาราง/ค่าตั้ง · Task 2 `BILL_UTIL_METHODS`, `BILL_LATE_MODES`, `BILL_ROUND_MODES`, `billSplitParts_`, `bahtToSatang_`
- Produces (ฟังก์ชัน → action):
  - `requireBillHost_()` — `!onCloudflare_()` → throw `'ตั้งค่าบิลใช้ได้บนระบบหลัก (Cloudflare) เท่านั้น'` · ทุกฟังก์ชันข้างล่างเรียกก่อน
  - `billSettingsAll_(role) -> {building:{key:value}, rooms:[{room,floor,status,rent,...BillRooms fields, hasRow:boolean, rentMismatch:boolean}], services:[...], roomServices:[...], accounts:[...], utilities:[...12 เดือนล่าสุด], methods, lateModes, roundModes, canEdit}` → `'billset.get'` · role ดูอย่างเดียว: `accountNo`/`promptpayId` = `'•••• ' + 4 ตัวท้าย`
  - `saveBillBuilding_(values) -> {saved:int}` → `'billBuilding.save'` (รับเฉพาะคีย์ `bill_*` ใน `DEFAULT_SETTINGS` · ตรวจวัน 1–31, ดอกเบี้ย 0–15, ตัวเลือก select, JSON ของ `bill_late_tiers`)
  - `saveBillRooms_(p:{rooms:string[], patch:Object}) -> {rooms:[...]}` → `'billRoom.save'` (patch เฉพาะช่องที่ส่งมา · ห้องไม่มีแถว = สร้างใหม่ ค่าห้องตั้งต้น `Rooms.rent` · ถ้า patch มี `rentRoom`/`rentFurniture` → `Rooms.rent` = ผลรวม · `elecMethod`/`waterMethod` ต้องอยู่ใน `BILL_UTIL_METHODS` · `accountId` ต้องมีอยู่จริง)
  - `saveBillService_(rec) / deleteBillService_(id)` → `'billService.save' / 'billService.delete'` (ลบแล้วลบ `BillRoomServices` ของบริการนั้นด้วย · `parts` ตรวจเป็น JSON array)
  - `saveBillRoomServices_(p:{rooms, serviceId, amount|null}) -> {count}` → `'billRoomService.save'` (`amount:null` = เอาออก)
  - `saveBillAccount_(rec) / deleteBillAccount_(id)` → `'billAccount.save' / 'billAccount.delete'` (ลบไม่ได้ถ้ามีห้องผูก → error บอกเลขห้อง · log ใส่แค่ธนาคาร + 4 ตัวท้าย)
  - `saveBillUtility_(rec) / deleteBillUtility_(id)` → `'billUtility.save' / 'billUtility.delete'` (`month` รูปแบบ `YYYY-MM` · `units` > 0)
  - `saveBillFile_(p:{dataUrl}) -> {id, size}` → `'billFile.save'` (รับ `data:image/(png|jpeg|webp);base64,` เท่านั้น · ไม่เกิน 400 KB) · `billFile_(id) -> {mime,data}` → `'billFile.get'`
  - `billWaterCheck_(month) -> {expectedSatang, billSatang|null, notCounted:int, over:boolean}` → `'billWater.check'` (นับเฉพาะห้องสถานะ `มีผู้เช่า` · เหมาเดือน/เหมาหัว + ส่วน `isWater` ของบริการตามสัดส่วน · ห้องที่คิดน้ำตามหน่วยนับใน `notCounted`)
  - `billQrKind_(payload:string) -> {kind:'พร้อมเพย์ธรรมดา'|'QR ร้านค้า'|'อ่านไม่ได้', promptpayType?, promptpayId?}` → `'billQr.kind'` (tag 29 + AID `A000000677010111` = พร้อมเพย์ธรรมดา และดึง sub-tag 01/02/03 · tag 30/31 หรือ AID อื่น = QR ร้านค้า)
  - `billCalcPreview_(p:{kind:'utility'|'late', method, cfg, units, persons, overdue, days, daysInMonth}) -> {satang, text}` → `'billCalc.preview'` (อ่านอย่างเดียว · เรียก `billUtilityCharge_`/`billLateFee_` ของ Task 2 — หน้าเว็บไม่มีสูตรซ้ำ)

- [ ] **Step 1: เขียนเทสต์ที่ล้มก่อน** (เรียกผ่าน `api(action, {_key: adminKey, ...})` แบบหัวข้อเดิม ๆ ใน `test/run.js`)
  - `billRoom.save` ห้อง ['111','112'] patch `{rentRoom:'2,600', rentFurniture:1200}` → `Rooms.rent` ของ 111 = 3800 และ BillRooms 2 แถว
  - บันทึก `{elecMethod:'คิดตามจริง', elecRate:6.5}` ทีหลัง → `rentRoom` ของ 111 ยังเป็น 2600 (patch ไม่ล้างช่องอื่น)
  - ห้อง 115 ยังไม่มีแถว → `billset.get` ให้ `hasRow:false` และ `rentRoom` = `Rooms.rent` เดิม
  - แก้ `Rooms.rent` ของ 111 ตรง ๆ เป็น 4000 → `billset.get` ให้ `rentMismatch:true`
  - patch `{rentRoom:'-5'}` / `{elecRate:'abc'}` / `{elecMethod:'แบบแปลก'}` → `ok:false` พร้อมข้อความไทยที่มีชื่อช่อง
  - viewer (`view_token` เปิดแชร์) เรียก `billRoom.save` → `ok:false` และ `billset.get` เห็น `accountNo` เป็น `'•••• 6789'`
  - `billAccount.save` เลข `1234566789` แล้ว ActivityLog แถวล่าสุดไม่มี `1234566789`
  - ผูกบัญชีให้ 111 แล้ว `billAccount.delete` → `ok:false` ข้อความมี `111`
  - `billService.delete` → แถว `BillRoomServices` ของบริการนั้นหายหมด
  - `billFile.save` ด้วย `data:application/pdf;base64,...` → `ok:false` · รูป png เกิน 400 KB → `ok:false`
  - `billWater.check('2026-11')`: 115 มีผู้เช่า เหมา 100 · 212 ว่าง เหมา 100 · บริการส่วนกลาง parts น้ำ 100 + เน็ต 200 ผูก 300 ให้ 3 ห้องที่มีผู้เช่า · บิลน้ำ 350 → `{expectedSatang:40000, billSatang:35000, over:true}`
  - `billQr.kind` กับ payload พร้อมเพย์เบอร์ `0066812345678` → `kind:'พร้อมเพย์ธรรมดา', promptpayType:'เบอร์โทร'` · payload ที่มี tag 30 → `'QR ร้านค้า'`
  - `billCalc.preview` `{kind:'utility', method:'คิดตามจริง (บวกส่วนต่างจากราคาขั้นต่ำ)', cfg:{rate:25,minUnits:5,minFlat:150}, units:6}` → `satang:17500` และ `text` มี `175`
  - ฝั่ง Apps Script (`onCloudflare_` จริง = false) `billset.get` → `ok:false` ข้อความ `'ตั้งค่าบิลใช้ได้บนระบบหลัก (Cloudflare) เท่านั้น'` และยังไม่สร้างตาราง Bill
- [ ] **Step 2: รัน `node test/run.js`** — ล้มที่ `ไม่รู้จักคำสั่ง: billset.get`
- [ ] **Step 3: เขียน `src/BillSettings.gs` และ routes ตาม Interfaces** — ใช้ `readRows_`/`insertRow_`/`updateRow_`/`deleteRow_`/`findRow_`/`toNumber_`/`uid_`/`logActivity_`/`getSetting_`/`setSetting_` เดิม · คีย์ของ `BillRoomServices` = `room + '|' + serviceId`
- [ ] **Step 4: รัน `node test/run.js` และ `node build/bundle.js`** — ผ่าน และ bundle ไม่เตือนชื่อฟังก์ชันซ้ำ
- [ ] **Step 5: Commit** — `git commit -m "Add bill settings storage, permissions and water check"`

### Task 4: Cloudflare ไม่ลบตาราง `Bill*` ตอนเชื่อมต่อใหม่

**Files:**
- Modify: `cloudflare/server.mjs:181-190` (`wipeData(keep)`), `:641` และ `:661` (ส่ง `this.app.billSheets()`), `:647` (กรอง op ของตาราง Bill ออก)
- Modify: `cloudflare/overrides.js` (เพิ่ม `billSheets: function () { return BILL_SHEETS.slice(); }`)
- Test: `test/cloudflare.js` (หัวข้อใหม่ก่อนหัวข้อเว็บบิลค่าเช่า)

**Interfaces:**
- Consumes: Task 1 `BILL_SHEETS` · Task 3 `'billRoom.save'`, `'billAccount.save'`
- Produces: `Store.wipeData(keep:string[])` — ลบ `cells`/`sheets`/`rowmeta` เฉพาะชื่อที่ไม่อยู่ใน `keep`

- [ ] **Step 1: ติดตั้งครั้งแรก `cd cloudflare && npm install`** — สำเร็จ ไม่มี error
- [ ] **Step 2: เขียนเทสต์ที่ล้มก่อน**: บันทึก `billRoom.save` (111 rentRoom 2600) + `billAccount.save` บน Cloudflare → เรียก `/setup/pair` ใหม่ (สำเร็จ) → `billset.get` ยังเห็นทั้งสองอย่าง · จำลองนำเข้าล้มเหลว (แบบเทสต์เดิมบรรทัด ~504) → ยังเห็นทั้งสองอย่าง · `/setup/verify` ไม่มีชื่อ `BillRooms` ใน `sheets` · `/setup/push` ส่ง op ที่ไม่มี `s` ขึ้นต้น `Bill` · ฝั่ง Apps Script จำลองไม่มีชีต `BillRooms` หลังซิงก์ · `backup.export` บน Cloudflare **มี** `BillRooms` (เจ้าของดาวน์โหลดสำรองเองได้)
- [ ] **Step 3: รัน `node cloudflare/build.js && node test/cloudflare.js`** — ล้มที่ "ข้อมูลตั้งค่าบิลยังอยู่หลังเชื่อมต่อใหม่"
- [ ] **Step 4: แก้ `wipeData` + จุดเรียก + กรอง op ตาม Interfaces**
- [ ] **Step 5: รันซ้ำ** — ผ่านทั้งหมด (196 เดิม + ใหม่)
- [ ] **Step 6: Commit** — `git commit -m "Keep Cloudflare-only bill data through re-pairing with Apps Script"`

### Task 5: โครงหน้า "ตั้งค่าบิล" + ผังห้องเลือกหลายห้อง + แท็บข้อมูลหอ และค่าเช่าห้อง

**Files:**
- Create: `src/ui/BillSettings.html` (ใส่ใน `src/ui/Index.html` ต่อจาก `ui/Forms` ด้วย `<?!= include('ui/BillSettings'); ?>` — ทุกเว็บได้ไฟล์นี้ · ตรวจว่า `build/bundle.js` และ `cloudflare/build.js` ประกอบ include ใหม่ได้ ถ้ามีรายชื่อไฟล์ ui ให้เพิ่ม)
- Modify: `src/Api.gs` `'app.bootstrap'` คืน `billSettings: onCloudflare_()` · `src/ui/App.html:20-33` (`PAGES` เพิ่ม `{id:'billSettings', ic:'🧾', label:'ตั้งค่าบิล', sub:'ราคา ค่าน้ำ-ไฟ ค่าบริการ ค่าปรับ บัญชีรับเงิน', sec:'ระบบ', cfOnly:true}` ก่อน `settings`; `renderNav` ข้ามหน้า `cfOnly` เมื่อ `!S.boot.billSettings` และ `go()` ไปหน้านั้นไม่ได้) · `src/ui/Rent.html:14-19` (`PAGES` เพิ่มรายการเดียวกัน) · ฟอร์มห้อง (`openRoom`): เมื่อ `S.boot.billSettings` ช่องค่าเช่าเป็นข้อความ + ลิงก์ไปแท็บค่าเช่าห้อง
- Test: `test/cloudflare.js` (หัวข้อเว็บบิลค่าเช่า — คอมและมือถือ + ระบบหลักบน Cloudflare) · `build/verify-bundle.js` (เว็บ Apps Script ไม่มีเมนู "ตั้งค่าบิล")

**Interfaces:**
- Consumes: Task 3 `'billset.get'`, `'billBuilding.save'`, `'billRoom.save'`
- Produces (ใช้ใน Task 6–7): `ROUTES.billSettings` · `BS` state `{tab, data, selected:{room:true}}` · `bsRoomGrid(decorate) -> html` (ใช้ `roomFloors` เดิม + ปุ่ม "เลือกทั้งชั้น/ไม่เลือก" ต่อชั้น + "เลือกทั้งหมด") · `bsActionBar(buttons:[{label, onclick}]) -> html` (แถบล่างค้าง โชว์ "เลือก n ห้อง") · `bsSave(action, payload) -> Promise` (เรียก API → toast → โหลดใหม่) · แท็บ id: `info`, `rent`, `utility`, `service`, `late`, `account`, `bills`

- [ ] **Step 1: เขียนเทสต์ Chromium ที่ล้มก่อน** (ทั้ง "คอม" และ "มือถือ 360px"): เมนูของเว็บบิลค่าเช่า **และ** ระบบหลักบน Cloudflare มี "ตั้งค่าบิล" · หน้าเว็บแบบ Apps Script (`build/verify-bundle.js`) ไม่มี "ตั้งค่าบิล" · เปิดแท็บ `rent` เห็นการ์ด 24 ห้อง · แตะ 111 และ "เลือกทั้งชั้น" ชั้น 2 → แถบล่าง "เลือก 6 ห้อง" · กรอกค่าห้อง 2600 เฟอร์ฯ 1200 แล้วบันทึก → การ์ด 111 โชว์ `3,800` · แท็บ `info` แก้วันครบกำหนดเป็น 5 แล้วบันทึก → โหลดใหม่ยังเป็น 5 · `document.documentElement.scrollWidth <= innerWidth` · การ์ดแถวสุดท้ายไม่ถูกแถบล่างบัง (`getBoundingClientRect().bottom` < ขอบบนแถบ หลังเลื่อนสุด)
- [ ] **Step 2: รัน `node cloudflare/build.js && node test/cloudflare.js`** — ล้มที่ไม่พบเมนู "ตั้งค่าบิล"
- [ ] **Step 3: เขียนหน้าเว็บตาม Interfaces** — แท็บเลื่อนแนวนอนแบบ Horga · ฟอร์มด้วย `openModal`/`fieldsHtml` เดิม · ป้าย "ค่าเช่าในทะเบียนห้องไม่ตรง" เมื่อ `rentMismatch` · แท็บ `info` รอบนี้มีแต่ช่องข้อความ/ตัวเลือก (อัปโหลดโลโก้และลายเซ็นเพิ่มใน Task 7)
- [ ] **Step 4: รันซ้ำ + `node build/verify-bundle.js`** — ผ่าน
- [ ] **Step 5: Commit** — `git commit -m "Add the bill settings page with room multi-select, building info and rents"`

### Task 6: แท็บค่าน้ำ-ค่าไฟ ค่าบริการ-ส่วนลด และค่าปรับ

**Files:**
- Modify: `src/ui/BillSettings.html`
- Test: `test/cloudflare.js`

**Interfaces:**
- Consumes: Task 5 `bsRoomGrid`, `bsActionBar`, `bsSave` · Task 3 `'billRoom.save'`, `'billService.save'`, `'billService.delete'`, `'billRoomService.save'`, `'billBuilding.save'`, `'billCalc.preview'` (ปุ่ม "ดูตัวอย่างการคำนวณ" ส่งตัวเลขที่กรอก + หน่วยตัวอย่าง แล้วโชว์ `text` ที่ได้กลับมา)
- Produces: —

- [ ] **Step 1: เขียนเทสต์ Chromium ที่ล้มก่อน**: แท็บ `utility` เลือก 115 → "กำหนดค่าน้ำ" → เลือก `เหมาจ่ายรายเดือน` 100 → การ์ดโชว์ `100 บาท/เดือน` · "กำหนดค่าไฟ" `คิดตามจริง` 8.5 → การ์ดโชว์ `8.50 บาท/หน่วย` · เลือก `คิดตามจริง (แบบขั้นบันได)` เพิ่ม/ลบช่วงได้ · แท็บ `service` เพิ่ม "ค่าบริการสาธารณูปโภคส่วนกลาง" + รายการย่อย น้ำ 100 (ติ๊กเป็นค่าน้ำ) เน็ต 200 → ผูก 300 ให้ 3 ห้อง และ 450 ให้ 1 ห้อง → ห้อง 450 มีป้าย "ยอดไม่เท่ารายการย่อย" · แท็บ `late` ค่าเริ่ม "ดอกเบี้ยผิดนัด" 5% · เปลี่ยนเป็น "รายวัน" แล้วเห็นข้อความเตือน "ต้องเขียนข้อค่าปรับในสัญญาก่อน" · ผังห้องในแท็บนี้เลือก 511 → "ไม่คิดค่าปรับห้องนี้" → การ์ดโชว์ "ยกเว้น" (`lateFeeMode:'ปิด'`) · "ใช้ค่าทั้งตึก" คืนเป็นว่าง · "ดูตัวอย่างการคำนวณ" ของน้ำแบบบวกส่วนต่าง (25, 5 หน่วย, 150, ใช้ 6) โชว์ `175`
- [ ] **Step 2: รันเทสต์** — ล้ม
- [ ] **Step 3: เขียนแท็บทั้งสาม**
- [ ] **Step 4: รันเทสต์** — ผ่าน (คอม + มือถือ ไม่ล้นข้าง)
- [ ] **Step 5: Commit** — `git commit -m "Add utility, service and late-fee tabs to bill settings"`

### Task 7: แท็บบัญชีรับเงิน บิลการไฟฟ้า-ประปา และรูปภาพ

**Files:**
- Modify: `src/ui/BillSettings.html`
- Test: `test/cloudflare.js`

**Interfaces:**
- Consumes: Task 5 ตัวช่วยหน้า · Task 3 `'billAccount.save'`, `'billAccount.delete'`, `'billUtility.save'`, `'billUtility.delete'`, `'billFile.save'`, `'billFile.get'`, `'billWater.check'`, `'billQr.kind'` · ตัวอ่าน QR จากรูปที่ปุ่มสแกนสลิปใช้อยู่แล้ว
- Produces: `bsShrinkImage(file, maxBytes) -> Promise<string dataUrl>` (วาดลง canvas ลดขนาด/คุณภาพจนไม่เกิน `maxBytes`; ไฟล์ที่ไม่ใช่รูปหรือเบราว์เซอร์เปิดไม่ได้ → reject ข้อความไทย)

- [ ] **Step 1: เขียนเทสต์ Chromium ที่ล้มก่อน**: แท็บ `info` อัปโหลดโลโก้และรูปลายเซ็น → โหลดใหม่ยังเห็นรูป (`bill_logo`/`bill_signature` เป็น id) · เพิ่มบัญชี (ธนาคาร/ชื่อ/เลข/พร้อมเพย์เบอร์) → การ์ดโชว์ `•••• ` + 4 ตัวท้าย · เลือก 111,112 → "ผูกบัญชี" → การ์ดห้องโชว์ชื่อบัญชี · อัปโหลดรูป PNG 2,000×2,000 → ส่งได้ (ถูกย่อ) และ `billFile.get` คืนรูปไม่เกิน 400 KB · อัปโหลดไฟล์ .pdf → ข้อความเตือน ไม่ส่ง · แท็บ `bills` กรอกบิลไฟ 3,589 บาท 320 หน่วย → โชว์ `11.22 บาท/หน่วย` · กรอกบิลน้ำ 350 → กล่องเทียบค่าน้ำขึ้นสีแดงเมื่อค่าน้ำที่จะเก็บ 400
- [ ] **Step 2: รันเทสต์** — ล้ม
- [ ] **Step 3: เขียนแท็บทั้งสองและ `bsShrinkImage`** — อ่าน QR ในรูปที่อัปโหลดด้วยตัวอ่านเดิม แล้วส่งข้อความไป `billQr.kind` เพื่อเติมชนิด/เลขพร้อมเพย์ให้ (แก้ได้)
- [ ] **Step 4: รันเทสต์** — ผ่าน
- [ ] **Step 5: Commit** — `git commit -m "Add payment accounts, utility bills and image uploads to bill settings"`

### Task 8: รุ่น เอกสาร ทดสอบทั้งชุด และขึ้นเว็บจริง

**Files:**
- Modify: `src/Config.gs:11` (`APP.VERSION` → `1.10.0`) · `CHANGELOG.md` · `README.md` (หัวข้อเว็บบิลค่าเช่า) · `CLAUDE.md` (สถานะล่าสุด + จำนวนเทสต์) · `docs/HORGA-RESEARCH.md` หัวข้อ 4 (ติ๊ก 1a)
- Rebuild: `build/AllInOne.gs`, `build/Code.gs`, `demo/index.html`, `artifact/`

- [ ] **Step 1: รันทุกคำสั่งใน Global Constraints** — ผ่านทั้งหมด จดจำนวนข้อใหม่
- [ ] **Step 2: ตรวจรีโปไม่มีข้อมูลส่วนตัว** — `grep -rnE "0[689][0-9]{8}|[0-9]{10,13}" src docs` ไม่เจอเลขจริง (นอกจาก AID มาตรฐาน)
- [ ] **Step 3: Commit + push** — `git commit -m "Release 1.10.0: bill settings for M Corner Rent"` แล้ว push ขึ้น `claude/m-corner-ap-system-18u8bz`
- [ ] **Step 4: เชื่อม Cloudflare จากเครื่องนี้** — รัน `cd cloudflare && npx wrangler login` แล้วให้เจ้าของกด "Allow" ในหน้าเว็บของ Cloudflare เอง (Claude ไม่กรอกรหัสหรือ token ใด ๆ) · ตรวจ `npx wrangler whoami`
- [ ] **Step 5: Deploy** — `cd cloudflare && node build.js && npx wrangler deploy` แล้ว `cd rent && ../cloudflare/node_modules/.bin/wrangler deploy`
- [ ] **Step 6: ตรวจหลัง deploy** — `POST /setup/status` ของตัวหลักได้ `paired:true`, `pending:0` · เปิดเว็บบิลค่าเช่าเห็นเมนู "ตั้งค่าบิล"
- [ ] **Step 7: บอกเจ้าของ** — ขั้นตอนลองใช้ทีละแท็บ (ภาษาไทยไม่ใช้ศัพท์เทคนิค) · ไม่ต้องวางโค้ด Apps Script รอบนี้
