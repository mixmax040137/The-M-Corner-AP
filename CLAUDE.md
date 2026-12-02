# CLAUDE.md — บริบทของโปรเจกต์สำหรับ Claude ทุกเซสชัน

ไฟล์นี้ถูกโหลดอัตโนมัติทุกครั้งที่เปิดเซสชันใหม่บนรีโปนี้ อ่านให้จบก่อนเริ่มงาน
รายละเอียดเพิ่มเติม: `docs/HORGA-RESEARCH.md` (ผลศึกษา Horga + ข้อกฎหมาย + ผลค้นคว้าก่อนเฟส 1 + แผนเฟส) · `README.md` · `docs/DEPLOY.md` · `docs/DATA-MODEL.md`

## เจ้าของงาน
- เจ้าของหอพัก The M Corner AP (24 ห้อง 5 ชั้น) ใช้งานคนเดียว **เขียนโค้ดไม่เป็น**
- **ตอบเป็นภาษาไทยเสมอ** อธิบายแบบไม่ใช้ศัพท์เทคนิค บอกสิ่งที่ต้องกดเองเป็นขั้น ๆ
- ก่อนเริ่มงานใหญ่ให้ศึกษา/วางแผนแบ่งเฟส แล้วรอเจ้าของยืนยัน · ทำเสร็จทุกเฟส: ทดสอบครบ → deploy → ให้เจ้าของลองใช้
- รีโปนี้เป็น **public** — ห้ามใส่ข้อมูลส่วนตัว รหัสผ่าน กุญแจ ลิงก์แดชบอร์ด Horga ชื่อผู้เช่าจริง ลงไฟล์ใด ๆ

## ระบบมี 3 ส่วน (โค้ดธุรกิจชุดเดียวกันใน `src/`)
| ส่วน | ที่อยู่ | บทบาท |
|---|---|---|
| **Cloudflare (ตัวหลัก)** | https://m-corner-ap.mcorner-ap.workers.dev | Worker + Durable Object (SQLite) · `cloudflare/` |
| **M Corner Rent (เว็บบิลค่าเช่า)** | https://m-corner-rent.mcorner-ap.workers.dev | Worker แยก (`rent/`) ส่งต่อทุกคำขอไปตัวหลักผ่าน service binding — **ข้อมูลชุดเดียวกัน** เมนูต่างกัน (`src/ui/Rent.html`) |
| **Apps Script (ตัวสำรอง)** | ลิงก์ /exec ของเจ้าของ | Google Sheet + Drive · ซิงก์สองทางกับตัวหลักแบบ real time |

- งานที่ต้องใช้ Google Drive/อีเมล (แนบไฟล์, อ่านรูป OCR, สำรองข้อมูล, ส่งอีเมล) ตัวหลักส่งต่อให้ Apps Script ทำ (`SYNC_PROXY_ACTIONS` ใน `src/Sync.gs`)
- ซิงก์: `src/Sync.gs` (จด op → ส่ง → รับ) · ฝั่ง Cloudflare: `cloudflare/server.mjs` (outbox + alarm, last-writer-wins, กันส่งซ้ำด้วยเลขลำดับ `_g`/`_o`, กันโค้ดคนละรุ่นด้วย `schemaVersion`)
- `cloudflare/prelude.js` = ของแทน SpreadsheetApp/Utilities ฯลฯ · Date ถูกทับเป็นเวลาไทย (+7) · `cloudflare/overrides.js` = ส่วนที่ต่างจาก Apps Script
- ไม่ซิงก์ชีต Sessions (ล็อกอินแยกแต่ละฝั่ง) แต่คำสั่ง "ออกจากระบบทุกเครื่อง/ยกเลิก PIN" ส่งข้ามฝั่ง

## โครงไฟล์
- `src/*.gs` ตรรกะฝั่งเซิร์ฟเวอร์ (รันทั้ง Apps Script และ Cloudflare) · `src/ui/*.html` หน้าเว็บ (ใช้ร่วมทุกที่)
- `build/` ไฟล์ที่ประกอบแล้วสำหรับวางใน Apps Script (`AllInOne.gs`) — **ห้ามแก้ตรง** แก้ที่ `src/` แล้วรัน bundle
- `cloudflare/` ตัวหลัก · `rent/` เว็บบิลค่าเช่า · `artifact/` เว็บแอปหน้าเดียว · `demo/` หน้าตัวอย่าง
- `test/` ชุดทดสอบ · `test/fixtures/` รูปสลิป/บิลตัวอย่างที่มี QR จริง

## คำสั่ง (ต้องผ่านทั้งหมดก่อน commit/deploy)
```bash
node build/bundle.js                 # ประกอบไฟล์ Apps Script
node test/run.js                     # ตรรกะ (953 ข้อ)
node test/upgrade.js                 # อัปเกรดระบบที่มีข้อมูล (46)
node build/verify-bundle.js          # เปิดหน้าเว็บจริงด้วย Chromium (324) — ต้องมี cloudflare/node_modules (npm install ใน cloudflare/)
node artifact/build.js && node artifact/verify.js   # เว็บแอปหน้าเดียว (30)
node test/gen-demo.js                # สร้าง demo/index.html ใหม่
node cloudflare/build.js && node test/cloudflare.js # Cloudflare + ซิงก์ + เว็บบิลค่าเช่า (530)
cd cloudflare && node e2e.js         # runtime จริงของ Cloudflare (wrangler dev) + Chromium (27)
```
- บน Windows: ต้องติดตั้ง Playwright ก่อนรันชุดทดสอบเบราว์เซอร์ — `npm install --no-save playwright` แล้ว `npx playwright install chromium` · รัน `node build/bundle.js` ก่อน `node build/verify-bundle.js` เสมอ

## Deploy (ทำได้จากเซสชันคลาวด์ที่ใช้ environment "The-M-Corner-AP Cloudflare")
- token ของ Cloudflare อยู่ใน network secret ของ environment นั้น (proxy ใส่ให้เอง) — ใช้ `CLOUDFLARE_API_TOKEN=proxy-injected` และ account id จาก `GET /client/v4/accounts`
- ตัวหลักก่อน: `cd cloudflare && node build.js && npx wrangler deploy` · แล้วเว็บบิลค่าเช่า: `cd rent && ../cloudflare/node_modules/.bin/wrangler deploy`
- ตรวจหลัง deploy: `POST /setup/status` ของตัวหลัก (`paired:true`, `pending:0`)
- โค้ดฝั่ง Apps Script **เจ้าของต้องวาง `build/AllInOne.gs` ทับเอง** แล้ว Deploy → Manage deployments → ✏️ → New version (ไม่ต้องจับคู่ใหม่) — บอกเจ้าของทุกครั้งที่เปลี่ยน `src/*.gs`

## กฎที่ต้องรักษา
- ต่อ protocol ซิงก์แบบ **เข้ากันได้ย้อนหลัง** เสมอ (Apps Script ของเจ้าของอาจยังเป็นโค้ดเก่า) · เปลี่ยน SCHEMA_VERSION = ต้องให้เจ้าของอัปเดต Apps Script ก่อนซิงก์จะเดินต่อ
- ชื่อฟังก์ชันห้ามซ้ำข้ามไฟล์ `.gs` และข้ามไฟล์ `ui/` (bundle.js ตรวจให้) · โค้ดฝั่ง Cloudflare รันแบบ strict mode
- หน้าเว็บต้องใช้ได้ทั้งคอมและมือถือ (ตรวจจอ 360–1920px ไม่ให้ล้นด้านข้าง) · เนื้อหาอยู่กลางจอกว้างไม่เกิน 1320px
- ค่าน้ำ-ไฟ/เงินประกัน/การส่งบิล ต้องเป็นไปตามประกาศ สคบ. พ.ศ. 2568 (สรุปใน `docs/HORGA-RESEARCH.md`)
- **เจ้าของต้องแก้ค่าตั้งต่าง ๆ ได้เองทุกอย่างจากหน้าเว็บ** (ราคา ค่าน้ำ-ไฟรายห้อง ค่าบริการ ค่าปรับ บัญชีรับเงินรายห้อง แม่แบบสัญญา ฯลฯ) — ห้ามฝังตัวเลข/ข้อความธุรกิจไว้ในโค้ด · อัตราค่าไฟ/Ft เปลี่ยนบ่อย ให้คิดจากยอดบิลจริงที่เจ้าของกรอก ไม่ฝังตารางอัตรา
- เงินในระบบบิลเก็บเป็น **สตางค์จำนวนเต็ม** · เลขเอกสาร (INV/RC/RI/RD/RO) ออกจากตัวหลักเท่านั้น เรียงไม่ขาด ไม่ซ้ำ **ยกเลิกแทนการลบ** · ใบเสร็จต้องมีข้อมูลตาม ม.105 ทวิ (ดู `docs/HORGA-RESEARCH.md` หัวข้อ 7.2)
- ห้ามใส่หมายเลขพร้อมเพย์/เลขบัญชี/เลขบัตรของเจ้าของหรือผู้เช่าในไฟล์ใด ๆ ของรีโป — กรอกในหน้าตั้งค่าของระบบเท่านั้น

## สถานะล่าสุด
- รุ่น 1.11.0 (SCHEMA_VERSION 10) · ตัวหลักจับคู่กับ Apps Script ของเจ้าของแล้ว ซิงก์ปกติ
- ฟีเจอร์ล่าสุด: แนบรูปสลิป/ใบเสร็จแล้วอ่านยอดเงิน-วันที่-QR กรอกให้อัตโนมัติ · ปุ่มสแกนสลิป · เตือนสลิปซ้ำ · เว็บ M Corner Rent (ภาพรวมค่าเช่า ผังห้อง)
- เจ้าของยังไม่ได้วาง `AllInOne.gs` รุ่นล่าสุดใน Apps Script (รอบแก้ซิงก์ + อ่านสลิป) — เตือนได้
- ศึกษา Horga ครบทุกเมนูแล้ว (1 ธ.ค. 2569) ผลอยู่ใน `docs/HORGA-RESEARCH.md` หัวข้อ 1 และ 6 · แพ็กเกจ Horga หมดราว 25 มี.ค. 2570
- ค้นคว้าก่อนเฟส 1 เสร็จแล้ว (1 ธ.ค. 2569): กฎหมาย สคบ. 2568 · ภาษี/ใบเสร็จ/PDPA · ค่าไฟค่าน้ำ กฟน./กปน. · QR พร้อมเพย์/ตรวจสลิป · LINE/ไฟล์บิล · คู่มือ Horga/คู่แข่ง — สรุปอยู่ใน `docs/HORGA-RESEARCH.md` หัวข้อ 3 และ 7 · รายงานฉบับเต็มอยู่ในเครื่องเจ้าของเท่านั้น (`reports/`, `research_notes/` — ไม่ขึ้น git)
- เจ้าของตอบรายการตัดสินใจ 9 ข้อแล้ว (1 ธ.ค. 2569 — `docs/HORGA-RESEARCH.md` หัวข้อ 1): คงค่าไฟรายห้องเดิม · ค่าน้ำเหมาแต่คุมยอดรวมไม่เกินบิลประปา · ค่าส่วนกลางแยกรายการให้เติมเอง · **ปัดเศษขึ้น** · ไม่ใช้บริการตรวจสลิป (เจ้าของยืนยันเอง) · บิลแบบเดียวตามใบแจ้งหนี้ Horga + QR · **เลขเอกสารนับต่อจาก Horga** · พิมพ์เลขผู้เสียภาษีบนใบเสร็จ
- ค่าปรับ: เลือกได้ 2 แบบในหน้าตั้งค่า ค่าเริ่มต้น = ดอกเบี้ยผิดนัด 5%/ปี (ป.พ.พ. ม.224) อีกแบบ = ค่าปรับรายวัน/ขั้นบันไดแบบ Horga
- **เฟส 1a (ตั้งค่าบิล) ทำเสร็จแล้ว** (รุ่น 1.10.0, 2 ธ.ค. 2569): เมนู "ตั้งค่าบิล" 7 แท็บ ในเว็บหลักและเว็บ M Corner Rent (ซ่อนในเว็บ Apps Script) · ข้อมูลอยู่ Cloudflare เท่านั้น ไม่ซิงก์ชีต (มีแผนสำรองลง Drive ทุกวันก่อนเฟส 1c) · **deploy ขึ้นทั้ง 2 เว็บแล้ว (2 ธ.ค. 2569) — รอเจ้าของลองใช้** ก่อนไปเฟส 1b · งานเก็บตกจาก 1a อยู่ใน `docs/HORGA-RESEARCH.md` หัวข้อ 4 (ใต้ 1f)
- **เฟส 1b (จดมิเตอร์ไฟ) ทำเสร็จแล้ว** (รุ่น 1.11.0, 2 ธ.ค. 2569): เมนู "จดมิเตอร์" ในเว็บหลักและเว็บ M Corner Rent · ตารางรายชั้น + โหมดห้องเดียวบนมือถือ + รูปมิเตอร์ + คิวส่งเมื่อสัญญาณหลุด · เกณฑ์เตือนแก้ได้ที่ ตั้งค่าบิล › ค่าน้ำ-ค่าไฟ · ข้อมูลอยู่ Cloudflare เท่านั้น (ตาราง `BillMeters`/`blobs` ไม่ซิงก์) · **รอ deploy + เจ้าของลองใช้** ก่อนไปเฟส 1c · งานเก็บตกจาก 1b อยู่ใน `docs/HORGA-RESEARCH.md` หัวข้อ 4
- `src/*.gs` เปลี่ยนในรุ่น 1.11.0 (ฟีเจอร์บิลทำงานบน Cloudflare เท่านั้น SCHEMA_VERSION ยังเป็น 10) — เจ้าของควรวาง `build/AllInOne.gs` ใหม่ใน Apps Script ภายหลัง (ไม่เร่งด่วน)
- deploy จากเครื่องเจ้าของ (Windows): `wrangler login` แล้ว — บัญชี Cloudflare มีมากกว่า 1 บัญชี ต้องตั้ง `CLOUDFLARE_ACCOUNT_ID` เป็นบัญชีส่วนตัวของเจ้าของ (บัญชีที่มี worker `m-corner-ap` — ตรวจด้วย `wrangler deployments list`) เฉพาะตอนรันคำสั่ง ห้ามเขียนลงไฟล์
- **งานปัจจุบัน (เดิม):** เจ้าของสั่งเริ่มเฟส 1 แล้ว (1 ธ.ค. 2569) — ทำตามร่างหัวข้อ 4 ของ `docs/HORGA-RESEARCH.md` ทีละส่วน เริ่ม 1a หน้าตั้งค่า · ทุกส่วน: ทดสอบครบ → deploy → ให้เจ้าของลองก่อนไปส่วนถัดไป
- branch หลัก: `claude/m-corner-ap-system-18u8bz` (เป็น default ของรีโป) · มี branch อื่นของงาน M Hub/L'Arts ที่ไม่เกี่ยวกับหอพัก (`claude/fervent-bell-aiypch`) อย่าไปแก้
