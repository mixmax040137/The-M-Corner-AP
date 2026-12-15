/**
 * The M Corner AP — ระบบบริหารหอพัก
 * ไฟล์นี้สร้างอัตโนมัติจากโฟลเดอร์ src/ เมื่อ 2026-12-15 14:44 UTC
 *
 * ⚠️ อย่าแก้ไฟล์นี้โดยตรง — แก้ที่ src/ แล้วรัน  node build/bundle.js
 *
 * ประกอบด้วย: Config.gs, Util.gs, Setup.gs, Users.gs, Auth.gs, Settings.gs, Drive.gs, Ocr.gs, Seed.gs, Finance.gs, Migrate.gs, Backup.gs, Debt.gs, Purchase.gs, Maintenance.gs, Building.gs, Dashboard.gs, BillCalc.gs, BillSettings.gs, BillMeterCalc.gs, BillMeters.gs, BillInvoices.gs, BillPayments.gs, BillReport.gs, BillPromptPay.gs, BillDoc.gs, HorgaImport.gs, Tenancy.gs, Contract.gs, Booking.gs, BookingCalendar.gs, MoveIn.gs, MoveOut.gs, Transfer.gs, MoveInWizard.gs, RoomCondition.gs, TenantDocs.gs, Sign.gs, Api.gs, Sync.gs, Notify.gs, Web.gs
 */


/* ══════════════════════════════════════════════════════════════
   Config.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * The M Corner AP — ระบบบริหารหอพัก
 * Config.gs — ค่าคงที่ / โครงสร้างตารางทั้งหมดของระบบ
 *
 * ทุกอย่างที่ต้องแก้เพื่อปรับระบบให้เข้ากับหอพัก อยู่ในไฟล์นี้ไฟล์เดียว
 */

var APP = {
  NAME: 'The M Corner AP',
  SUBTITLE: 'ระบบบริหารหอพัก',
  VERSION: '1.23.0',
  TIMEZONE: 'Asia/Bangkok',
  CURRENCY: 'THB'
};

/** ชื่อ Property ที่เก็บใน Script Properties (ตั้งค่าครั้งเดียวตอนติดตั้ง) */
var PROP = {
  SPREADSHEET_ID: 'SPREADSHEET_ID',   // ไอดีของ Google Sheet ที่ใช้เก็บข้อมูล
  DRIVE_FOLDER_ID: 'DRIVE_FOLDER_ID', // โฟลเดอร์หลักเก็บรูป/สลิป
  ALLOWED_EMAILS: 'ALLOWED_EMAILS',   // อีเมลที่เข้าใช้ได้ คั่นด้วย , (ว่าง = เจ้าของคนเดียว)
  NOTIFY_EMAIL: 'NOTIFY_EMAIL',       // อีเมลรับการแจ้งเตือน
  LINE_TOKEN: 'LINE_TOKEN'            // LINE Messaging API token (ถ้ามี)
};

/** 24 ห้องของหอพัก จัดกลุ่มตามชั้น */
var FLOORS = [
  { floor: 1, rooms: ['111', '112', '114', '115'] },
  { floor: 2, rooms: ['211', '212', '214', '215', '216'] },
  { floor: 3, rooms: ['311', '312', '314', '315', '316'] },
  { floor: 4, rooms: ['411', '412', '414', '415', '416'] },
  { floor: 5, rooms: ['511', '512', '514', '515', '516'] }
];

/** รายชื่อห้องแบบแบน ['111','112',...] — 24 ห้อง */
var ROOMS = FLOORS.reduce(function (acc, f) { return acc.concat(f.rooms); }, []);

/** ชื่อชีต (แท็บ) ทั้งหมดที่ระบบสร้างและใช้งาน */
var SHEETS = {
  DEBTS: 'Debts',                     // ก้อนหนี้ (หลัก/รอง)
  DEBT_PAYMENTS: 'DebtPayments',      // รายการโอนใช้หนี้
  PURCHASES: 'Purchases',             // รายการซื้อของ
  ROOMS: 'Rooms',                     // ทะเบียนห้อง
  AC_SERVICE: 'AcService',            // ล้างแอร์
  ROOM_REPAIRS: 'RoomRepairs',        // แจ้งซ่อมตามห้อง
  BUILDING_REPAIRS: 'BuildingRepairs',// ซ่อมแซมตึกโดยรวม
  ASSETS: 'RoomAssets',               // ทรัพย์สินประจำห้อง
  FINANCE: 'Finance',                 // รายรับ-รายจ่ายประจำเดือนของหอ
  USERS: 'Users',                     // บัญชีผู้ใช้และรหัสผ่าน
  SESSIONS: 'Sessions',               // การเข้าใช้งานที่ยังไม่หมดอายุ + อุปกรณ์ที่ตั้ง PIN ไว้
  SETTINGS: 'Settings',               // ค่าตั้งต้น / ข้อมูลอาคาร
  LOG: 'ActivityLog',                 // ประวัติการแก้ไข
  // ตารางตั้งค่าบิล — เก็บบน Cloudflare อย่างเดียว ไม่ซิงก์ ไม่สร้างใน Google Sheet (ดู BILL_SHEETS)
  BILL_ROOMS: 'BillRooms',            // ราคาและวิธีคิดค่าน้ำ-ไฟรายห้อง
  BILL_SERVICES: 'BillServices',      // ค่าบริการ/ส่วนลดที่เจ้าของสร้างเอง
  BILL_ROOM_SERVICES: 'BillRoomServices', // ห้อง x ค่าบริการ
  BILL_ACCOUNTS: 'BillAccounts',      // บัญชีรับเงิน
  BILL_UTILITIES: 'BillUtilities',    // บิลการไฟฟ้า/การประปา
  BILL_FILES: 'BillFiles',            // รูปภาพ (โลโก้ QR รูปบิล) แยกเก็บ
  BILL_METERS: 'BillMeters',          // เลขมิเตอร์ไฟ/น้ำ แต่ละจุดที่อ่าน (เฟส 1b)
  BILL_INVOICES: 'BillInvoices',      // ใบแจ้งหนี้รายห้องรายเดือน (เฟส 1c)
  BILL_PAYMENTS: 'BillPayments',      // รับเงิน/ใบเสร็จ RC (เฟส 1e)
  HORGA_INVOICES: 'HorgaInvoices',    // ประวัติใบแจ้งหนี้ที่นำเข้าจาก Horga (เฟส 1f)
  HORGA_RECEIPTS: 'HorgaReceipts',    // ประวัติใบเสร็จที่นำเข้าจาก Horga (เฟส 1f)
  HORGA_TENANTS: 'HorgaTenants',      // ผู้เช่า/สัญญา/เงินประกันจาก Horga (เฟส 1f · ข้อมูลส่วนบุคคล)
  TENANTS: 'Tenants',                 // ทะเบียนผู้เช่า (คน) (เฟส 2a · ข้อมูลส่วนบุคคล)
  TENANCIES: 'Tenancies',             // การเข้าพัก + ข้อมูลสัญญา (เฟส 2a)
  CONTRACT_TEMPLATES: 'ContractTemplates', // แม่แบบสัญญาเช่า (เฟส 2b)
  MOVEIN_RECEIPTS: 'MoveInReceipts',  // ใบเสร็จแรกเข้า RI / ใบรับเงินประกัน RD (เฟส 2c)
  ROOM_CONDITIONS: 'RoomConditions',  // บันทึกสภาพห้อง แนบท้ายสัญญา (เฟส 2c)
  SIGN_LINKS: 'SignLinks',            // ลิงก์เซ็นสัญญาออนไลน์ (เฟส 2c ส่วน G) — เก็บเฉพาะค่าแฮชของกุญแจ
  BOOKINGS: 'Bookings',               // การจองห้อง (เฟส 2d) — Cloudflare อย่างเดียว · เก็บแค่รหัสผู้เช่า
  ROOM_TRANSFERS: 'RoomTransfers',    // การย้ายห้อง (เฟส 2f) — Cloudflare อย่างเดียว · ไม่มีข้อมูลส่วนบุคคล
  BILL_CARRY_LINES: 'BillCarryLines', // รายการยกยอดไปบิลถัดไปของการเข้าพักใหม่ (เฟส 2f)
  TENANT_DOCS: 'TenantDocs'           // รูปบัตรประชาชนผู้เช่า (เฟส 2c ส่วน F) — ผู้ดูแลเท่านั้น · ไม่ส่งลง Drive
};

/** ตารางที่อยู่บน Cloudflare อย่างเดียว — ห้ามซิงก์ ห้ามสร้างใน Google Sheet (ประกาศที่เดียว ใช้ทุกจุด) */
var BILL_SHEETS = [
  SHEETS.BILL_ROOMS, SHEETS.BILL_SERVICES, SHEETS.BILL_ROOM_SERVICES,
  SHEETS.BILL_ACCOUNTS, SHEETS.BILL_UTILITIES, SHEETS.BILL_FILES, SHEETS.BILL_METERS, SHEETS.BILL_INVOICES, SHEETS.BILL_PAYMENTS,
  SHEETS.HORGA_INVOICES, SHEETS.HORGA_RECEIPTS, SHEETS.HORGA_TENANTS, SHEETS.TENANTS, SHEETS.TENANCIES, SHEETS.CONTRACT_TEMPLATES, SHEETS.MOVEIN_RECEIPTS, SHEETS.ROOM_CONDITIONS, SHEETS.SIGN_LINKS, SHEETS.TENANT_DOCS, SHEETS.BOOKINGS, SHEETS.ROOM_TRANSFERS, SHEETS.BILL_CARRY_LINES
];

/** มิเตอร์ที่จด · ชนิดจุดอ่าน (ลำดับ = ลำดับจุดในเดือนเดียวกัน) */
var BILL_METER_KINDS = ['ไฟ', 'น้ำ'];
var BILL_METER_TYPES = ['ตั้งต้น', 'ถอดมิเตอร์เก่า', 'มิเตอร์ใหม่', 'ประจำเดือน', 'ย้ายออก'];

/** สถานะใบแจ้งหนี้ (เฟส 1c) */
var BILL_INV_STATUSES = ['ร่าง', 'ออกแล้ว', 'ยกเลิก'];
/** สถานะการรับเงิน (เฟส 1e) */
var BILL_PAY_STATUSES = ['รอตรวจ', 'ยืนยันแล้ว', 'ปฏิเสธ', 'ยกเลิก'];
/** ใบเสร็จแรกเข้า (เฟส 2c): ชนิด RI = ใบเสร็จแรกเข้า · RD = ใบรับเงินประกัน */
var MOVEIN_KINDS = ['RI', 'RD', 'RB', 'RO'];
var MOVEIN_STATUSES = ['รอชำระ', 'ออกแล้ว', 'ยกเลิก'];
/** การจองห้อง (เฟส 2d): RB = ใบเสร็จค่าจองห้อง (เก็บใน MoveInReceipts) */
var BOOKING_STATUSES = ['จอง', 'เข้าพักแล้ว', 'ยกเลิก'];
/** ย้ายห้อง (เฟส 2f) · รายการยกยอด (ใช้แล้ว = คำนวณจากบิล ไม่เก็บ) */
var TRANSFER_STATUSES = ['กำหนดไว้', 'เสร็จ', 'ยกเลิก'];
var CARRY_STATUSES = ['รอ', 'ยกเลิก', 'ใช้ในใบย้ายออก'];

/**
 * โครงสร้างคอลัมน์ของแต่ละชีต
 * key   = ชื่อฟิลด์ที่ใช้ในโค้ด (อังกฤษ)
 * label = หัวตารางภาษาไทยที่แสดงในชีต
 * type  = text | number | money | date | select | multiline | files | bool
 */
var SCHEMA = {};

SCHEMA[SHEETS.DEBTS] = [
  { key: 'id',        label: 'รหัส',            type: 'text' },
  { key: 'ledger',    label: 'ประเภทบัญชี',      type: 'select', options: ['หนี้หลัก', 'หนี้รอง'] },
  { key: 'title',     label: 'รายการหนี้',       type: 'text' },
  { key: 'parentId',  label: 'เป็นส่วนหนึ่งของ',  type: 'text' },
  { key: 'creditor',  label: 'เจ้าหนี้',         type: 'text' },
  { key: 'startDate', label: 'วันที่ก่อหนี้',     type: 'date' },
  { key: 'principal', label: 'ยอดหนี้ตั้งต้น',   type: 'money' },
  { key: 'interestPerMonth', label: 'ดอกเบี้ย/เดือน', type: 'money' },
  { key: 'dueDay',    label: 'กำหนดชำระ (วันที่)', type: 'number' },
  { key: 'planPerMonth', label: 'ยอดผ่อนต่อเดือน', type: 'money' },
  { key: 'status',    label: 'สถานะ',           type: 'select', options: ['กำลังผ่อน', 'ปิดหนี้แล้ว', 'พักชำระ'] },
  { key: 'alsoIn',    label: 'แสดงในบัญชีด้วย',  type: 'select', options: ['หนี้หลัก', 'หนี้รอง'] },
  { key: 'note',      label: 'หมายเหตุ',        type: 'multiline' },
  { key: 'updatedAt', label: 'แก้ไขล่าสุด',      type: 'date' }
];

SCHEMA[SHEETS.DEBT_PAYMENTS] = [
  { key: 'id',       label: 'รหัส',          type: 'text' },
  { key: 'debtId',   label: 'รหัสหนี้',       type: 'text' },
  { key: 'ledger',   label: 'ประเภทบัญชี',    type: 'select', options: ['หนี้หลัก', 'หนี้รอง'] },
  { key: 'payDate',  label: 'วันที่ชำระ',      type: 'date' },
  { key: 'year',     label: 'ปี (ค.ศ.)',      type: 'number' },
  { key: 'installment', label: 'งวดที่',      type: 'text' },
  { key: 'principal', label: 'เงินต้น',       type: 'money' },
  { key: 'interest', label: 'ดอกเบี้ย',       type: 'money' },
  { key: 'amount',   label: 'รวมที่โอน',      type: 'money' },
  { key: 'channel',  label: 'ช่องทาง',        type: 'select', options: ['โอน QR', 'โอนธนาคาร', 'เงินสด', 'บัตรเครดิต', 'อื่น ๆ', 'ปรับยอด'] },
  { key: 'payer',    label: 'ผู้ชำระ',        type: 'text' },
  { key: 'slips',    label: 'สลิปการโอน',     type: 'files' },
  { key: 'note',     label: 'หมายเหตุ',       type: 'multiline' },
  { key: 'updatedAt', label: 'แก้ไขล่าสุด',   type: 'date' }
];

SCHEMA[SHEETS.PURCHASES] = [
  { key: 'id',          label: 'รหัส',            type: 'text' },
  { key: 'buyDate',     label: 'วันที่ซื้อ',        type: 'date' },
  { key: 'year',        label: 'ปี (ค.ศ.)',        type: 'number' },
  { key: 'item',        label: 'รายการสินค้า',     type: 'multiline' },
  { key: 'category',    label: 'หมวดหมู่',         type: 'select', options: [
      'เครื่องใช้ไฟฟ้า', 'เฟอร์นิเจอร์', 'วัสดุก่อสร้าง', 'อุปกรณ์ช่าง',
      'ระบบไฟฟ้า/แสงสว่าง', 'ระบบน้ำ/สุขภัณฑ์', 'CCTV/ระบบความปลอดภัย',
      'IT/เครือข่าย', 'ค่าบริการ/ค่าธรรมเนียม', 'อื่น ๆ'] },
  { key: 'qty',         label: 'จำนวน',           type: 'number' },
  { key: 'unit',        label: 'หน่วย',           type: 'text' },
  { key: 'lines',       label: 'รายการในบิล',      type: 'multiline' },
  { key: 'shipping',    label: 'ค่าส่ง',           type: 'money' },
  { key: 'discount',    label: 'ส่วนลด',           type: 'money' },
  { key: 'price',       label: 'ราคารวม',         type: 'money' },
  { key: 'orderNo',     label: 'เลขที่คำสั่งซื้อ',   type: 'text' },
  { key: 'vendor',      label: 'แหล่งที่ซื้อ',      type: 'text' },
  { key: 'payer',       label: 'ผู้ชำระ',          type: 'text' },
  { key: 'warrantyMonths', label: 'ประกัน (เดือน)', type: 'number' },
  { key: 'warrantyEnd', label: 'ประกันหมดอายุ',   type: 'date' },
  { key: 'room',        label: 'ห้อง/พื้นที่',      type: 'text' },
  { key: 'photos',      label: 'ภาพประกอบ',       type: 'files' },
  { key: 'slips',       label: 'สลิปการโอน',      type: 'files' },
  { key: 'note',        label: 'หมายเหตุ',        type: 'multiline' },
  { key: 'updatedAt',   label: 'แก้ไขล่าสุด',      type: 'date' }
];

SCHEMA[SHEETS.ROOMS] = [
  { key: 'room',     label: 'ห้อง',        type: 'text' },
  { key: 'floor',    label: 'ชั้น',        type: 'number' },
  { key: 'status',   label: 'สถานะ',      type: 'select', options: ['มีผู้เช่า', 'ว่าง', 'ปิดปรับปรุง'] },
  { key: 'tenant',   label: 'ชื่อผู้เช่า',  type: 'text' },
  { key: 'phone',    label: 'เบอร์ติดต่อ',  type: 'text' },
  { key: 'rent',     label: 'ค่าเช่า/เดือน', type: 'money' },
  { key: 'moveIn',   label: 'วันที่เข้าอยู่', type: 'date' },
  { key: 'note',     label: 'หมายเหตุ',    type: 'multiline' },
  { key: 'updatedAt', label: 'แก้ไขล่าสุด', type: 'date' }
];

SCHEMA[SHEETS.AC_SERVICE] = [
  { key: 'id',          label: 'รหัส',           type: 'text' },
  { key: 'room',        label: 'ห้อง',           type: 'select', options: ROOMS },
  { key: 'year',        label: 'ปี (ค.ศ.)',       type: 'number' },
  { key: 'round',       label: 'รอบที่',          type: 'number' },
  { key: 'bookDate',    label: 'วันที่นัดล้างแอร์', type: 'date' },
  { key: 'serviceDate', label: 'วันที่ดำเนินการ',  type: 'date' },
  { key: 'status',      label: 'สถานะ',          type: 'select', options: ['นัดหมายแล้ว', 'ดำเนินการแล้ว', 'เลื่อนนัด', 'ยกเลิก'] },
  { key: 'technician',  label: 'ช่าง/ผู้ให้บริการ', type: 'text' },
  { key: 'cost',        label: 'ค่าใช้จ่าย',      type: 'money' },
  { key: 'photos',      label: 'ภาพประกอบ',      type: 'files' },
  { key: 'note',        label: 'หมายเหตุ',       type: 'multiline' },
  { key: 'updatedAt',   label: 'แก้ไขล่าสุด',     type: 'date' }
];

SCHEMA[SHEETS.ROOM_REPAIRS] = [
  { key: 'id',          label: 'รหัส',            type: 'text' },
  { key: 'room',        label: 'ห้อง',            type: 'select', options: ROOMS },
  { key: 'year',        label: 'ปี (ค.ศ.)',        type: 'number' },
  { key: 'reportDate',  label: 'วันที่แจ้ง',       type: 'date' },
  { key: 'bookDate',    label: 'วันนัดซ่อมแซม',    type: 'date' },
  { key: 'repairDate',  label: 'วันเข้าซ่อมแซม',   type: 'date' },
  { key: 'category',    label: 'ประเภทงาน',       type: 'select', options: [
      'ระบบน้ำ/สุขภัณฑ์', 'ระบบไฟฟ้า', 'แอร์', 'เครื่องทำน้ำอุ่น', 'ตู้เย็น',
      'ประตู/หน้าต่าง/กุญแจ', 'สี/ผนัง/ฝ้า', 'เฟอร์นิเจอร์', 'ทำความสะอาด', 'อื่น ๆ'] },
  { key: 'items',       label: 'รายการที่ต้องซ่อมแซม', type: 'multiline' },
  { key: 'priority',    label: 'ความเร่งด่วน',     type: 'select', options: ['ปกติ', 'ด่วน', 'ด่วนมาก'] },
  { key: 'status',      label: 'สถานะ',           type: 'select', options: ['รอดำเนินการ', 'นัดหมายแล้ว', 'กำลังซ่อม', 'เสร็จสิ้น', 'ยกเลิก'] },
  { key: 'technician',  label: 'ช่างผู้ซ่อม',      type: 'text' },
  { key: 'cost',        label: 'ค่าใช้จ่าย',       type: 'money' },
  { key: 'photosBefore', label: 'ภาพก่อนซ่อม',    type: 'files' },
  { key: 'photosAfter', label: 'ภาพหลังซ่อม',     type: 'files' },
  { key: 'note',        label: 'หมายเหตุ',        type: 'multiline' },
  { key: 'updatedAt',   label: 'แก้ไขล่าสุด',      type: 'date' }
];

SCHEMA[SHEETS.BUILDING_REPAIRS] = [
  { key: 'id',          label: 'รหัส',           type: 'text' },
  { key: 'year',        label: 'ปี (ค.ศ.)',       type: 'number' },
  { key: 'zone',        label: 'ส่วนของอาคาร',    type: 'select', options: [
      'ดาดฟ้า/กันซึม', 'โครงสร้าง/ผนังภายนอก', 'ระบบน้ำประปา', 'ท่อน้ำเสีย/ท่อระบายน้ำ',
      'ปั๊มน้ำ/ถังเก็บน้ำ', 'ระบบไฟฟ้าส่วนกลาง', 'ลิฟต์', 'บันได/ทางหนีไฟ',
      'โถงทางเดิน/พื้นที่ส่วนกลาง', 'CCTV/คีย์การ์ด', 'ที่จอดรถ', 'รั้ว/ประตูรั้ว',
      'สวน/ภูมิทัศน์', 'กำจัดปลวก/แมลง', 'อื่น ๆ'] },
  { key: 'title',       label: 'รายการซ่อมแซม',   type: 'multiline' },
  { key: 'bookDate',    label: 'วันที่นัด',        type: 'date' },
  { key: 'startDate',   label: 'วันที่เริ่มดำเนินการ', type: 'date' },
  { key: 'endDate',     label: 'วันที่แล้วเสร็จ',   type: 'date' },
  { key: 'status',      label: 'สถานะ',          type: 'select', options: ['รอดำเนินการ', 'นัดหมายแล้ว', 'กำลังดำเนินการ', 'เสร็จสิ้น', 'ยกเลิก'] },
  { key: 'contractor',  label: 'ผู้รับเหมา/ร้าน',  type: 'text' },
  { key: 'cost',        label: 'ค่าใช้จ่าย',      type: 'money' },
  { key: 'nextDue',     label: 'ครบกำหนดรอบถัดไป', type: 'date' },
  { key: 'photos',      label: 'ภาพประกอบ',      type: 'files' },
  { key: 'slips',       label: 'ใบเสร็จ/สลิป',    type: 'files' },
  { key: 'note',        label: 'หมายเหตุ',       type: 'multiline' },
  { key: 'updatedAt',   label: 'แก้ไขล่าสุด',     type: 'date' }
];

SCHEMA[SHEETS.ASSETS] = [
  { key: 'id',         label: 'รหัส',           type: 'text' },
  { key: 'room',       label: 'ห้อง',           type: 'text' },
  { key: 'name',       label: 'ทรัพย์สิน',       type: 'text' },
  { key: 'brand',      label: 'ยี่ห้อ/รุ่น',      type: 'text' },
  { key: 'serial',     label: 'Serial No.',     type: 'text' },
  { key: 'installDate', label: 'วันที่ติดตั้ง',   type: 'date' },
  { key: 'purchaseId', label: 'อ้างอิงรายการซื้อ', type: 'text' },
  { key: 'warrantyEnd', label: 'ประกันหมดอายุ',  type: 'date' },
  { key: 'status',     label: 'สถานะ',          type: 'select', options: ['ใช้งานปกติ', 'ต้องซ่อม', 'ปลดระวาง'] },
  { key: 'note',       label: 'หมายเหตุ',       type: 'multiline' },
  { key: 'updatedAt',  label: 'แก้ไขล่าสุด',     type: 'date' }
];

SCHEMA[SHEETS.FINANCE] = [
  { key: 'id',       label: 'รหัส',           type: 'text' },
  { key: 'date',     label: 'วันที่',          type: 'date' },
  { key: 'year',     label: 'ปี (ค.ศ.)',       type: 'number' },
  { key: 'month',    label: 'เดือน',          type: 'number' },
  { key: 'flow',     label: 'ประเภท',         type: 'select', options: ['รายรับ', 'รายจ่าย'] },
  { key: 'kind',     label: 'รายการ',         type: 'select', options: [
      'รายรับค่าเช่า', 'รายรับอื่น ๆ',
      'ค่าไฟฟ้า', 'ค่าน้ำประปา', 'ค่าอินเทอร์เน็ต', 'ค่าเก็บขยะ',
      'ภาษีที่ดินและสิ่งปลูกสร้าง', 'ค่าประกันภัยอาคาร', 'ใบอนุญาต/ค่าธรรมเนียม',
      'ค่าระบบบริหารหอพัก', 'เงินเดือน/ค่าแรง', 'ค่าใช้จ่ายอื่น ๆ'] },
  { key: 'amount',   label: 'จำนวนเงิน',      type: 'money' },
  { key: 'billMonth', label: 'รอบบิลเดือน',    type: 'text' },
  { key: 'channel',  label: 'ช่องทาง',        type: 'select', options: ['โอน QR', 'โอนธนาคาร', 'เงินสด', 'บัตรเครดิต', 'หักบัญชีอัตโนมัติ', 'อื่น ๆ', 'หักเงินประกัน'] },
  { key: 'slips',    label: 'สลิป/ใบเสร็จ',    type: 'files' },
  { key: 'note',     label: 'หมายเหตุ',       type: 'multiline' },
  { key: 'updatedAt', label: 'แก้ไขล่าสุด',    type: 'date' }
];

/** บทบาทผู้ใช้ เรียงจากสิทธิ์มากไปน้อย */
var ROLES = ['ผู้ดูแล', 'แก้ไขได้', 'ดูอย่างเดียว'];

SCHEMA[SHEETS.USERS] = [
  { key: 'username',  label: 'ชื่อผู้ใช้',      type: 'text' },
  { key: 'name',      label: 'ชื่อที่แสดง',     type: 'text' },
  { key: 'role',      label: 'บทบาท',          type: 'select', options: ROLES },
  { key: 'passHash',  label: 'รหัสผ่าน (เข้ารหัส)', type: 'text' },
  { key: 'passSalt',  label: 'ค่าสุ่มรหัสผ่าน',  type: 'text' },
  { key: 'status',    label: 'สถานะ',          type: 'select', options: ['ใช้งาน', 'ระงับ'] },
  { key: 'mustChange', label: 'ต้องเปลี่ยนรหัสผ่าน', type: 'bool' },
  { key: 'failCount', label: 'ใส่รหัสผิดติดกัน', type: 'number' },
  { key: 'lockUntil', label: 'ล็อกถึงเวลา',     type: 'text' },
  { key: 'lastLogin', label: 'เข้าใช้ล่าสุด',    type: 'text' },
  { key: 'note',      label: 'หมายเหตุ',       type: 'multiline' },
  { key: 'updatedAt', label: 'แก้ไขล่าสุด',     type: 'date' }
];

SCHEMA[SHEETS.SESSIONS] = [
  { key: 'token',     label: 'รหัสอ้างอิง',     type: 'text' },
  { key: 'username',  label: 'ชื่อผู้ใช้',      type: 'text' },
  { key: 'kind',      label: 'ประเภท',         type: 'select', options: ['เข้าใช้งาน', 'อุปกรณ์'] },
  { key: 'pinHash',   label: 'PIN (เข้ารหัส)',  type: 'text' },
  { key: 'pinSalt',   label: 'ค่าสุ่ม PIN',     type: 'text' },
  { key: 'failCount', label: 'ใส่ PIN ผิดติดกัน', type: 'number' },
  { key: 'device',    label: 'อุปกรณ์',        type: 'text' },
  { key: 'expiresAt', label: 'หมดอายุ',        type: 'text' },
  { key: 'createdAt', label: 'สร้างเมื่อ',      type: 'text' },
  { key: 'lastSeen',  label: 'ใช้งานล่าสุด',    type: 'text' }
];

SCHEMA[SHEETS.SETTINGS] = [
  { key: 'key',   label: 'คีย์',      type: 'text' },
  { key: 'label', label: 'รายการ',    type: 'text' },
  { key: 'value', label: 'ค่า',       type: 'text' },
  { key: 'note',  label: 'หมายเหตุ',  type: 'multiline' }
];

SCHEMA[SHEETS.LOG] = [
  { key: 'at',     label: 'เวลา',      type: 'date' },
  { key: 'user',   label: 'ผู้ใช้',     type: 'text' },
  { key: 'action', label: 'การกระทำ',  type: 'text' },
  { key: 'target', label: 'รายการ',    type: 'text' },
  { key: 'detail', label: 'รายละเอียด', type: 'multiline' }
];

/* ---------- ตาราง Bill* (Cloudflare อย่างเดียว) ---------- */
SCHEMA[SHEETS.BILL_ROOMS] = [
  { key: 'room',          label: 'ห้อง',                 type: 'text' },
  { key: 'rentRoom',      label: 'ค่าห้อง',               type: 'money' },
  { key: 'rentFurniture', label: 'ค่าเฟอร์นิเจอร์',        type: 'money' },
  { key: 'elecMethod',    label: 'วิธีคิดค่าไฟ',          type: 'text' },
  { key: 'elecRate',      label: 'อัตราค่าไฟ',            type: 'number' },
  { key: 'elecParams',    label: 'ค่าตั้งเพิ่มเติมค่าไฟ',   type: 'text' },
  { key: 'waterMethod',   label: 'วิธีคิดค่าน้ำ',          type: 'text' },
  { key: 'waterRate',     label: 'อัตราค่าน้ำ',            type: 'number' },
  { key: 'waterParams',   label: 'ค่าตั้งเพิ่มเติมค่าน้ำ',   type: 'text' },
  { key: 'persons',       label: 'จำนวนคน',              type: 'number' },
  { key: 'accountId',     label: 'บัญชีรับเงิน',           type: 'text' },
  { key: 'lateFeeMode',   label: 'วิธีคิดค่าปรับของห้อง',   type: 'text' },
  { key: 'note',          label: 'หมายเหตุ',              type: 'multiline' },
  { key: 'updatedAt',     label: 'แก้ไขล่าสุด',            type: 'date' }
];

SCHEMA[SHEETS.BILL_SERVICES] = [
  { key: 'id',        label: 'รหัส',          type: 'text' },
  { key: 'name',      label: 'ชื่อรายการ',     type: 'text' },
  { key: 'kind',      label: 'ประเภท',        type: 'select', options: ['ค่าบริการ', 'ส่วนลด'] },
  { key: 'calc',      label: 'วิธีคิด',        type: 'select', options: ['เหมาต่อเดือน', 'อ้างอิงมิเตอร์น้ำ', 'อ้างอิงมิเตอร์ไฟ'] },
  { key: 'parts',     label: 'รายการย่อย',     type: 'text' },
  { key: 'taxTag',    label: 'ป้ายภาษี',       type: 'select', options: ['ค่าบริการ', 'ค่าสาธารณูปโภค', 'ยกเว้น VAT'] },
  { key: 'order',     label: 'ลำดับ',         type: 'number' },
  { key: 'active',    label: 'เปิดใช้',        type: 'bool' },
  { key: 'note',      label: 'หมายเหตุ',       type: 'multiline' },
  { key: 'updatedAt', label: 'แก้ไขล่าสุด',     type: 'date' }
];

SCHEMA[SHEETS.BILL_ROOM_SERVICES] = [
  { key: 'id',        label: 'รหัส',          type: 'text' },
  { key: 'room',      label: 'ห้อง',          type: 'text' },
  { key: 'serviceId', label: 'รหัสค่าบริการ',   type: 'text' },
  { key: 'amount',    label: 'จำนวนเงิน',      type: 'money' },
  { key: 'updatedAt', label: 'แก้ไขล่าสุด',     type: 'date' }
];

SCHEMA[SHEETS.BILL_ACCOUNTS] = [
  { key: 'id',             label: 'รหัส',            type: 'text' },
  { key: 'bank',           label: 'ธนาคาร',          type: 'text' },
  { key: 'branch',         label: 'สาขา',            type: 'text' },
  { key: 'accountName',    label: 'ชื่อบัญชี',         type: 'text' },
  { key: 'accountNo',      label: 'เลขที่บัญชี',       type: 'text' },
  { key: 'promptpayType',  label: 'ประเภทพร้อมเพย์',   type: 'select', options: ['เบอร์โทร', 'เลขบัตร/ผู้เสียภาษี', 'e-wallet', 'ไม่มี'] },
  { key: 'promptpayId',    label: 'หมายเลขพร้อมเพย์',  type: 'text' },
  { key: 'qrImage',        label: 'รูป QR',          type: 'text' },
  { key: 'qrKind',         label: 'ชนิด QR',         type: 'text' },
  { key: 'hideFromTenant', label: 'ซ่อนจากผู้เช่า',    type: 'bool' },
  { key: 'isDefault',      label: 'บัญชีหลัก',        type: 'bool' },
  { key: 'order',          label: 'ลำดับ',           type: 'number' },
  { key: 'note',           label: 'หมายเหตุ',         type: 'multiline' },
  { key: 'updatedAt',      label: 'แก้ไขล่าสุด',       type: 'date' }
];

SCHEMA[SHEETS.BILL_UTILITIES] = [
  { key: 'id',         label: 'รหัส',            type: 'text' },
  { key: 'month',      label: 'เดือนที่ใช้',       type: 'text' },
  { key: 'kind',       label: 'ประเภท',          type: 'select', options: ['ไฟ', 'น้ำ'] },
  { key: 'meter',      label: 'มิเตอร์หลัก',       type: 'text' },
  { key: 'total',      label: 'ยอดรวมตามบิล',     type: 'money' },
  { key: 'units',      label: 'จำนวนหน่วย',       type: 'number' },
  { key: 'periodFrom', label: 'รอบบิลตั้งแต่',      type: 'date' },
  { key: 'periodTo',   label: 'รอบบิลถึง',        type: 'date' },
  { key: 'tariffType', label: 'ประเภทผู้ใช้บนบิล',  type: 'text' },
  { key: 'photo',      label: 'รูปบิล',           type: 'text' },
  { key: 'note',       label: 'หมายเหตุ',         type: 'multiline' },
  { key: 'updatedAt',  label: 'แก้ไขล่าสุด',       type: 'date' }
];

SCHEMA[SHEETS.BILL_METERS] = [
  { key: 'id',         label: 'รหัส',               type: 'text' },
  { key: 'room',       label: 'ห้อง',               type: 'text' },
  { key: 'kind',       label: 'ชนิดมิเตอร์',         type: 'select', options: BILL_METER_KINDS },
  { key: 'month',      label: 'รอบเดือนที่ใช้',       type: 'text' },
  { key: 'type',       label: 'ชนิดจุดที่อ่าน',       type: 'select', options: BILL_METER_TYPES },
  { key: 'value',      label: 'เลขบนมิเตอร์',        type: 'number' },
  { key: 'rolloverAt', label: 'เลขที่วนกลับเป็น 0',   type: 'number' },
  { key: 'readAt',     label: 'วันที่อ่านเลข',        type: 'date' },
  { key: 'status',     label: 'สถานะห้องตอนจด',      type: 'text' },
  { key: 'photo',      label: 'รูปมิเตอร์',          type: 'text' },
  { key: 'note',       label: 'หมายเหตุ',           type: 'multiline' },
  { key: 'history',    label: 'ประวัติการแก้',        type: 'text' },
  { key: 'updatedBy',  label: 'บันทึกโดย',          type: 'text' },
  { key: 'updatedAt',  label: 'แก้ไขล่าสุด',          type: 'text' }     // ข้อความ ISO มีเวลา — ใช้เทียบหาคนแก้ชนกัน
];
SCHEMA[SHEETS.BILL_INVOICES] = [
  { key: 'id',          label: 'รหัส',              type: 'text' },
  { key: 'month',       label: 'เดือนบิล',           type: 'text' },
  { key: 'room',        label: 'ห้อง',              type: 'text' },
  { key: 'tenant',      label: 'ผู้เช่า (ตอนออกบิล)',  type: 'text' },
  { key: 'status',      label: 'สถานะ',             type: 'select', options: BILL_INV_STATUSES },
  { key: 'docNo',       label: 'เลขที่เอกสาร',        type: 'text' },
  { key: 'issueDate',   label: 'วันที่ออกบิล',        type: 'text' },
  { key: 'dueDate',     label: 'วันครบกำหนดชำระ',     type: 'text' },
  { key: 'lines',       label: 'รายการในบิล (JSON)',  type: 'text' },
  { key: 'extras',      label: 'รายการที่เจ้าของเพิ่ม (JSON)', type: 'text' },
  { key: 'note',        label: 'หมายเหตุ',           type: 'multiline' },
  { key: 'subtotal',    label: 'ยอดก่อนปัด (สตางค์)',  type: 'number' },
  { key: 'roundAdjust', label: 'เศษที่ปัดขึ้น (สตางค์)', type: 'number' },
  { key: 'total',       label: 'ยอดรวม (สตางค์)',     type: 'number' },
  { key: 'issuedBy',    label: 'ออกบิลโดย',          type: 'text' },
  { key: 'issuedAt',    label: 'ออกบิลเมื่อ',         type: 'text' },
  { key: 'cancelReason', label: 'เหตุผลที่ยกเลิก',     type: 'text' },
  { key: 'cancelledBy', label: 'ยกเลิกโดย',          type: 'text' },
  { key: 'cancelledAt', label: 'ยกเลิกเมื่อ',         type: 'text' },
  { key: 'replacedBy',  label: 'ถูกแทนที่ด้วยบิล',     type: 'text' },
  { key: 'history',     label: 'ประวัติการแก้ (JSON)', type: 'text' },
  { key: 'updatedAt',   label: 'แก้ไขล่าสุด',         type: 'text' },
  { key: 'sentAt',      label: 'ส่งบิลให้ผู้เช่าเมื่อ',   type: 'text' },
  { key: 'sentBy',      label: 'ส่งบิลโดย',           type: 'text' },
  { key: 'tenancyId',   label: 'รหัสการเข้าพัก',       type: 'text' }
];
SCHEMA[SHEETS.BILL_PAYMENTS] = [
  { key: 'id',            label: 'รหัส',               type: 'text' },
  { key: 'status',        label: 'สถานะ',              type: 'select', options: BILL_PAY_STATUSES },
  { key: 'docNo',         label: 'เลขที่ใบเสร็จ',        type: 'text' },
  { key: 'room',          label: 'ห้อง',               type: 'text' },
  { key: 'payer',         label: 'ผู้จ่าย (ตอนรับเงิน)',  type: 'text' },
  { key: 'payDate',       label: 'วันที่รับเงิน',        type: 'text' },
  { key: 'amount',        label: 'ยอดรับ (สตางค์)',      type: 'number' },
  { key: 'channel',       label: 'ช่องทาง',             type: 'text' },
  { key: 'accountId',     label: 'บัญชีที่รับ',          type: 'text' },
  { key: 'slipRef',       label: 'เลขอ้างอิงสลิป',       type: 'text' },
  { key: 'slips',         label: 'รูปสลิป',             type: 'files' },
  { key: 'allocations',   label: 'การตัดบิล (JSON)',     type: 'text' },
  { key: 'creditAdded',   label: 'เครดิตที่เพิ่ม (สตางค์)', type: 'number' },
  { key: 'replacesDocNo', label: 'ออกแทนใบเลขที่',       type: 'text' },
  { key: 'financeId',     label: 'รหัสรายรับ',          type: 'text' },
  { key: 'note',          label: 'หมายเหตุ',            type: 'multiline' },
  { key: 'confirmedBy',   label: 'ยืนยันโดย',           type: 'text' },
  { key: 'confirmedAt',   label: 'ยืนยันเมื่อ',          type: 'text' },
  { key: 'cancelReason',  label: 'เหตุผลที่ยกเลิก/ปฏิเสธ', type: 'text' },
  { key: 'cancelledBy',   label: 'ยกเลิก/ปฏิเสธโดย',     type: 'text' },
  { key: 'cancelledAt',   label: 'ยกเลิก/ปฏิเสธเมื่อ',    type: 'text' },
  { key: 'history',       label: 'ประวัติ (JSON)',       type: 'text' },
  { key: 'updatedAt',     label: 'แก้ไขล่าสุด',          type: 'text' },
  { key: 'payerTenancyId', label: 'รหัสการเข้าพักของผู้จ่าย', type: 'text' }
];
SCHEMA[SHEETS.HORGA_INVOICES] = [
  { key: 'docNo',       label: 'เลขที่เอกสาร',        type: 'text' },
  { key: 'date',        label: 'วันที่',              type: 'text' },
  { key: 'month',       label: 'เดือนบิล',            type: 'text' },
  { key: 'room',        label: 'ห้อง',               type: 'text' },
  { key: 'customer',    label: 'ชื่อลูกค้า',           type: 'text' },
  { key: 'lines',       label: 'รายการ (JSON)',       type: 'text' },
  { key: 'totalSatang', label: 'รวม (สตางค์)',         type: 'number' },
  { key: 'vatSatang',   label: 'ภาษีมูลค่าเพิ่ม (สตางค์)', type: 'number' },
  { key: 'netSatang',   label: 'รวมสุทธิ (สตางค์)',     type: 'number' },
  { key: 'horgaStatus', label: 'สถานะใน Horga',       type: 'text' },
  { key: 'elecPrev',    label: 'เลขมิเตอร์ไฟก่อนหน้า',  type: 'text' },
  { key: 'elecCur',     label: 'เลขมิเตอร์ไฟล่าสุด',    type: 'text' },
  { key: 'importedAt',  label: 'นำเข้าเมื่อ',          type: 'text' },
  { key: 'importedBy',  label: 'นำเข้าโดย',           type: 'text' }
];
SCHEMA[SHEETS.HORGA_RECEIPTS] = [
  { key: 'docNo',       label: 'เลขที่เอกสาร',        type: 'text' },
  { key: 'prefix',      label: 'ประเภท (คำนำหน้า)',    type: 'text' },
  { key: 'date',        label: 'วันที่',              type: 'text' },
  { key: 'month',       label: 'เดือน',               type: 'text' },
  { key: 'room',        label: 'ห้อง',               type: 'text' },
  { key: 'customer',    label: 'ชื่อลูกค้า',           type: 'text' },
  { key: 'lines',       label: 'รายการ (JSON)',       type: 'text' },
  { key: 'totalSatang', label: 'รวม (สตางค์)',         type: 'number' },
  { key: 'vatSatang',   label: 'ภาษีมูลค่าเพิ่ม (สตางค์)', type: 'number' },
  { key: 'netSatang',   label: 'รวมสุทธิ (สตางค์)',     type: 'number' },
  { key: 'horgaStatus', label: 'สถานะใน Horga',       type: 'text' },
  { key: 'importedAt',  label: 'นำเข้าเมื่อ',          type: 'text' },
  { key: 'importedBy',  label: 'นำเข้าโดย',           type: 'text' }
];
SCHEMA[SHEETS.HORGA_TENANTS] = [
  { key: 'id',                label: 'รหัส (ห้อง|วันเริ่มสัญญา)', type: 'text' },
  { key: 'room',              label: 'ห้อง',               type: 'text' },
  { key: 'startDate',         label: 'วันเริ่มสัญญา',        type: 'text' },
  { key: 'endDate',           label: 'วันสิ้นสุดสัญญา',      type: 'text' },
  { key: 'contractMonths',    label: 'อายุสัญญา (เดือน)',    type: 'number' },
  { key: 'name',              label: 'ชื่อ-นามสกุล',         type: 'text' },
  { key: 'nickname',          label: 'ชื่อเล่น',            type: 'text' },
  { key: 'phone',             label: 'เบอร์โทร',            type: 'text' },
  { key: 'birthDate',         label: 'วันเกิด',             type: 'text' },
  { key: 'nationality',       label: 'สัญชาติ',             type: 'text' },
  { key: 'idCard',            label: 'เลขบัตรประชาชน',       type: 'text' },
  { key: 'address',           label: 'ที่อยู่',             type: 'multiline' },
  { key: 'email',             label: 'อีเมล',               type: 'text' },
  { key: 'facebook',          label: 'Facebook',           type: 'text' },
  { key: 'lineId',            label: 'Line ID',            type: 'text' },
  { key: 'workplace',         label: 'สถาบัน/ที่ทำงาน',      type: 'text' },
  { key: 'faculty',           label: 'คณะ/แผนก',            type: 'text' },
  { key: 'department',        label: 'ภาควิชา',             type: 'text' },
  { key: 'yearPosition',      label: 'ชั้นปี/ตำแหน่ง',       type: 'text' },
  { key: 'studentId',         label: 'รหัสนักศึกษา/พนักงาน',  type: 'text' },
  { key: 'emergencyName',     label: 'ผู้ติดต่อฉุกเฉิน',      type: 'text' },
  { key: 'emergencyRelation', label: 'ความสัมพันธ์',         type: 'text' },
  { key: 'emergencyPhone',    label: 'เบอร์ฉุกเฉิน',         type: 'text' },
  { key: 'vehicles',          label: 'ยานพาหนะ (JSON)',     type: 'text' },
  { key: 'keycard',           label: 'รหัสคีย์การ์ด',        type: 'text' },
  { key: 'note',              label: 'หมายเหตุ',            type: 'multiline' },
  { key: 'depositSatang',     label: 'เงินประกัน (สตางค์)',   type: 'number' },
  { key: 'depositDate',       label: 'วันที่รับเงินประกัน',   type: 'text' },
  { key: 'depositDocNo',      label: 'เลขที่ใบเสร็จเงินประกัน', type: 'text' },
  { key: 'depositPaidSatang', label: 'ยอดชำระเงินประกัน (สตางค์)', type: 'number' },
  { key: 'refundSatang',      label: 'คืนเงินประกัน (สตางค์)', type: 'number' },
  { key: 'forfeitSatang',     label: 'ยึดเงินประกัน (สตางค์)', type: 'number' },
  { key: 'moveOutDate',       label: 'วันที่ย้ายออก',        type: 'text' },
  { key: 'tenancyStatus',     label: 'สถานะ (เช่าอยู่/ย้ายออก)', type: 'text' },
  { key: 'inCurrentList',     label: 'อยู่ในไฟล์ผู้เช่าปัจจุบันล่าสุด', type: 'bool' },
  { key: 'importedAt',        label: 'นำเข้าเมื่อ',          type: 'text' },
  { key: 'importedBy',        label: 'นำเข้าโดย',           type: 'text' }
];
SCHEMA[SHEETS.TENANTS] = [
  { key: 'id',                label: 'รหัส',               type: 'text' },
  { key: 'prefix',            label: 'คำนำหน้า',            type: 'text' },
  { key: 'name',              label: 'ชื่อ-นามสกุล',         type: 'text' },
  { key: 'nickname',          label: 'ชื่อเล่น',            type: 'text' },
  { key: 'phone',             label: 'เบอร์โทร',            type: 'text' },
  { key: 'idCard',            label: 'เลขบัตรประชาชน',       type: 'text' },
  { key: 'birthDate',         label: 'วันเกิด',             type: 'text' },
  { key: 'nationality',       label: 'สัญชาติ',             type: 'text' },
  { key: 'address',           label: 'ที่อยู่',             type: 'multiline' },
  { key: 'email',             label: 'อีเมล',               type: 'text' },
  { key: 'facebook',          label: 'Facebook',           type: 'text' },
  { key: 'lineId',            label: 'Line ID',            type: 'text' },
  { key: 'workplace',         label: 'สถาบัน/ที่ทำงาน',      type: 'text' },
  { key: 'faculty',           label: 'คณะ/แผนก',            type: 'text' },
  { key: 'department',        label: 'ภาควิชา',             type: 'text' },
  { key: 'yearPosition',      label: 'ชั้นปี/ตำแหน่ง',       type: 'text' },
  { key: 'studentId',         label: 'รหัสนักศึกษา/พนักงาน',  type: 'text' },
  { key: 'emergencyName',     label: 'ผู้ติดต่อฉุกเฉิน',      type: 'text' },
  { key: 'emergencyPhone',    label: 'เบอร์ฉุกเฉิน',         type: 'text' },
  { key: 'emergencyRelation', label: 'ความสัมพันธ์',         type: 'text' },
  { key: 'vehicles',          label: 'ยานพาหนะ (JSON)',     type: 'text' },
  { key: 'keycard',           label: 'รหัสคีย์การ์ด',        type: 'text' },
  { key: 'note',              label: 'หมายเหตุ',            type: 'multiline' },
  { key: 'source',            label: 'ที่มา',               type: 'text' },
  { key: 'horgaTenantId',     label: 'รหัสผู้เช่า Horga (ห้อง|วันเริ่มสัญญา)', type: 'text' },
  { key: 'createdAt',         label: 'สร้างเมื่อ',           type: 'text' },
  { key: 'createdBy',         label: 'สร้างโดย',            type: 'text' },
  { key: 'updatedAt',         label: 'แก้ไขล่าสุด',          type: 'text' },
  { key: 'updatedBy',         label: 'แก้ไขโดย',            type: 'text' }
];
SCHEMA[SHEETS.TENANCIES] = [
  { key: 'id',            label: 'รหัส',                 type: 'text' },
  { key: 'room',          label: 'ห้อง',                 type: 'text' },
  { key: 'tenantId',      label: 'รหัสผู้เช่าหลัก',        type: 'text' },
  { key: 'coTenantIds',   label: 'ผู้พักร่วม (JSON)',      type: 'text' },
  { key: 'status',        label: 'สถานะ',                type: 'select', options: ['active', 'ended'] },
  { key: 'moveInDate',    label: 'วันที่เข้าพัก',          type: 'text' },
  { key: 'contractStart', label: 'วันที่ทำสัญญา',         type: 'text' },
  { key: 'contractMonths', label: 'ระยะเวลาสัญญา (เดือน)', type: 'number' },
  { key: 'contractEnd',   label: 'วันที่สิ้นสุดสัญญา',     type: 'text' },
  { key: 'depositSatang', label: 'เงินประกัน (สตางค์)',    type: 'number' },
  { key: 'depositDocNo',  label: 'เลขที่ใบเสร็จเงินประกัน', type: 'text' },
  { key: 'meterElecIn',   label: 'เลขมิเตอร์ไฟตอนเข้าพัก', type: 'text' },
  { key: 'meterWaterIn',  label: 'เลขมิเตอร์น้ำตอนเข้าพัก', type: 'text' },
  { key: 'moveOutDate',   label: 'วันที่ย้ายออก',          type: 'text' },
  { key: 'endReason',     label: 'เหตุผลที่จบการเข้าพัก',   type: 'text' },
  { key: 'terms',         label: 'ประวัติการต่อสัญญา (JSON)', type: 'text' },
  { key: 'note',          label: 'หมายเหตุ',              type: 'multiline' },
  { key: 'source',        label: 'ที่มา',                 type: 'text' },
  { key: 'horgaTenantId', label: 'รหัสผู้เช่า Horga (ห้อง|วันเริ่มสัญญา)', type: 'text' },
  { key: 'createdAt',     label: 'สร้างเมื่อ',             type: 'text' },
  { key: 'createdBy',     label: 'สร้างโดย',              type: 'text' },
  { key: 'updatedAt',     label: 'แก้ไขล่าสุด',            type: 'text' },
  { key: 'updatedBy',     label: 'แก้ไขโดย',              type: 'text' },
  { key: 'history',       label: 'ประวัติการแก้ไข (JSON)',  type: 'text' },
  { key: 'templateId',    label: 'แม่แบบสัญญาที่เลือก',     type: 'text' },
  { key: 'contractHtml',  label: 'ข้อความสัญญาเฉพาะห้อง (HTML)', type: 'multiline' },
  { key: 'contractHtmlAt', label: 'แก้ข้อความสัญญาเมื่อ',   type: 'text' },
  { key: 'contractHtmlBy', label: 'แก้ข้อความสัญญาโดย',    type: 'text' },
  { key: 'roId',          label: 'รหัสใบย้ายออก (RO)',     type: 'text' },
  { key: 'movedFromTenancyId', label: 'ย้ายห้องมาจากการเข้าพัก', type: 'text' },
  { key: 'movedToTenancyId',   label: 'ย้ายห้องไปการเข้าพัก',    type: 'text' }
];
SCHEMA[SHEETS.MOVEIN_RECEIPTS] = [
  { key: 'id',            label: 'รหัส',                 type: 'text' },
  { key: 'kind',          label: 'ชนิด (RI/RD/RB/RO)',    type: 'select', options: MOVEIN_KINDS },
  { key: 'bookingId',     label: 'รหัสการจอง (RB)',        type: 'text' },
  { key: 'status',        label: 'สถานะ',                type: 'select', options: MOVEIN_STATUSES },
  { key: 'docNo',         label: 'เลขที่เอกสาร',          type: 'text' },
  { key: 'tenancyId',     label: 'รหัสการเข้าพัก',        type: 'text' },
  { key: 'room',          label: 'ห้อง',                 type: 'text' },
  { key: 'payer',         label: 'ผู้จ่าย (ตอนทำรายการ)',  type: 'text' },
  { key: 'payDate',       label: 'วันที่รับเงิน',         type: 'text' },
  { key: 'lines',         label: 'รายการ (JSON สตางค์)',  type: 'text' },
  { key: 'amountSatang',  label: 'ยอดรวม (สตางค์)',       type: 'number' },
  { key: 'forMonth',      label: 'เดือนค่าเช่า (RI)',      type: 'text' },
  { key: 'channel',       label: 'ช่องทาง',               type: 'text' },
  { key: 'accountId',     label: 'บัญชีที่รับ',            type: 'text' },
  { key: 'slips',         label: 'รูปสลิป',               type: 'files' },
  { key: 'financeId',     label: 'รหัสรายรับ',            type: 'text' },
  { key: 'replacesDocNo', label: 'ออกแทนใบเลขที่',         type: 'text' },
  { key: 'note',          label: 'หมายเหตุ',              type: 'multiline' },
  { key: 'confirmedBy',   label: 'ยืนยันโดย',             type: 'text' },
  { key: 'confirmedAt',   label: 'ยืนยันเมื่อ',            type: 'text' },
  { key: 'cancelReason',  label: 'เหตุผลที่ยกเลิก',        type: 'text' },
  { key: 'cancelledBy',   label: 'ยกเลิกโดย',             type: 'text' },
  { key: 'cancelledAt',   label: 'ยกเลิกเมื่อ',            type: 'text' },
  { key: 'history',       label: 'ประวัติ (JSON)',         type: 'text' },
  { key: 'createdAt',     label: 'สร้างเมื่อ',             type: 'text' },
  { key: 'createdBy',     label: 'สร้างโดย',              type: 'text' },
  { key: 'updatedAt',     label: 'แก้ไขล่าสุด',            type: 'text' },
  { key: 'meta',          label: 'ข้อมูลเพิ่มเติม (JSON · ใบย้ายออก RO)', type: 'text' }
];
SCHEMA[SHEETS.BOOKINGS] = [
  { key: 'id',             label: 'รหัส',                  type: 'text' },
  { key: 'room',           label: 'ห้อง',                  type: 'text' },
  { key: 'tenantId',       label: 'รหัสผู้เช่า (ผู้จอง)',     type: 'text' },
  { key: 'bookedAt',       label: 'วันที่จอง',              type: 'text' },
  { key: 'channel',        label: 'ช่องทางการจอง',          type: 'text' },
  { key: 'expectedMoveIn', label: 'วันที่เข้าพัก (คาดว่า)',   type: 'text' },
  { key: 'feeSatang',      label: 'ค่าจอง (สตางค์)',        type: 'number' },
  { key: 'note',           label: 'หมายเหตุ',               type: 'multiline' },
  { key: 'status',         label: 'สถานะ',                 type: 'select', options: BOOKING_STATUSES },
  { key: 'rbId',           label: 'รหัสใบ RB',              type: 'text' },
  { key: 'tenancyId',      label: 'รหัสการเข้าพัก (หลังเข้าพัก)', type: 'text' },
  { key: 'cancelledAt',    label: 'ยกเลิกเมื่อ',             type: 'text' },
  { key: 'cancelledBy',    label: 'ยกเลิกโดย',              type: 'text' },
  { key: 'cancelReason',   label: 'เหตุผลที่ยกเลิก',         type: 'text' },
  { key: 'refundSatang',   label: 'คืนค่าจอง (สตางค์)',      type: 'number' },
  { key: 'refundDate',     label: 'วันที่คืนค่าจอง',         type: 'text' },
  { key: 'refundChannel',  label: 'ช่องทางคืนค่าจอง',        type: 'text' },
  { key: 'forfeitSatang',  label: 'ยึดค่าจอง (สตางค์)',      type: 'number' },
  { key: 'forfeitFinanceId', label: 'รหัสรายรับยึดค่าจอง',    type: 'text' },
  { key: 'cancelledDate',   label: 'วันที่ยกเลิก (ไทย)',     type: 'date' },
  { key: 'settledAt',       label: 'ตัดค่าจองคงเหลือเมื่อ',   type: 'text' },
  { key: 'settledDate',     label: 'วันที่ตัดค่าจองคงเหลือ (ไทย)', type: 'date' },
  { key: 'settledBy',       label: 'ตัดค่าจองคงเหลือโดย',    type: 'text' },
  { key: 'settleSatang',    label: 'ค่าจองคงเหลือที่ตัด (สตางค์)', type: 'number' },
  { key: 'history',        label: 'ประวัติ (JSON)',          type: 'multiline' },
  { key: 'createdAt',      label: 'สร้างเมื่อ',              type: 'text' },
  { key: 'createdBy',      label: 'สร้างโดย',               type: 'text' },
  { key: 'updatedAt',      label: 'แก้ไขล่าสุด',             type: 'text' }
];
SCHEMA[SHEETS.ROOM_TRANSFERS] = [
  { key: 'id',             label: 'รหัส',                  type: 'text' },
  { key: 'fromTenancyId',  label: 'การเข้าพักห้องเดิม',      type: 'text' },
  { key: 'toTenancyId',    label: 'การเข้าพักห้องใหม่',      type: 'text' },
  { key: 'fromRoom',       label: 'ห้องเดิม',               type: 'text' },
  { key: 'toRoom',         label: 'ห้องใหม่',               type: 'text' },
  { key: 'moveDate',       label: 'วันที่ย้ายห้อง',          type: 'text' },
  { key: 'status',         label: 'สถานะ',                 type: 'select', options: TRANSFER_STATUSES },
  { key: 'meta',           label: 'ข้อมูลเพิ่มเติม (JSON)',   type: 'text' },
  { key: 'note',           label: 'หมายเหตุ',               type: 'multiline' },
  { key: 'history',        label: 'ประวัติ (JSON)',          type: 'multiline' },
  { key: 'createdAt',      label: 'สร้างเมื่อ',              type: 'text' },
  { key: 'createdBy',      label: 'สร้างโดย',               type: 'text' },
  { key: 'doneAt',         label: 'ย้ายเสร็จเมื่อ',           type: 'text' },
  { key: 'doneBy',         label: 'ย้ายเสร็จโดย',            type: 'text' },
  { key: 'cancelledAt',    label: 'ยกเลิกเมื่อ',             type: 'text' },
  { key: 'cancelledBy',    label: 'ยกเลิกโดย',              type: 'text' },
  { key: 'cancelReason',   label: 'เหตุผลที่ยกเลิก',         type: 'text' },
  { key: 'updatedAt',      label: 'แก้ไขล่าสุด',             type: 'text' }
];
SCHEMA[SHEETS.BILL_CARRY_LINES] = [
  { key: 'id',             label: 'รหัส',                  type: 'text' },
  { key: 'tenancyId',      label: 'รหัสการเข้าพัก (ที่จะเก็บเงิน)', type: 'text' },
  { key: 'transferId',     label: 'รหัสการย้ายห้อง',         type: 'text' },
  { key: 'key',            label: 'ชนิดรายการ',             type: 'text' },
  { key: 'label',          label: 'ชื่อรายการ',             type: 'text' },
  { key: 'amountSatang',   label: 'ยอด (สตางค์)',           type: 'number' },
  { key: 'status',         label: 'สถานะ',                 type: 'select', options: CARRY_STATUSES },
  { key: 'note',           label: 'หมายเหตุ',               type: 'text' },
  { key: 'createdAt',      label: 'สร้างเมื่อ',              type: 'text' },
  { key: 'createdBy',      label: 'สร้างโดย',               type: 'text' },
  { key: 'updatedAt',      label: 'แก้ไขล่าสุด',             type: 'text' },
  { key: 'updatedBy',      label: 'แก้ไขโดย',              type: 'text' }
];
SCHEMA[SHEETS.ROOM_CONDITIONS] = [
  { key: 'id',         label: 'รหัส',                type: 'text' },
  { key: 'tenancyId',  label: 'รหัสการเข้าพัก',        type: 'text' },
  { key: 'room',       label: 'ห้อง',                type: 'text' },
  { key: 'phase',      label: 'ช่วง (in เข้า / out ออก)', type: 'text' },
  { key: 'items',      label: 'รายการสภาพห้อง (JSON)',  type: 'multiline' },
  { key: 'recordedAt', label: 'บันทึกเมื่อ',           type: 'text' },
  { key: 'recordedBy', label: 'บันทึกโดย',            type: 'text' },
  { key: 'history',    label: 'ประวัติ (JSON)',        type: 'multiline' },
  { key: 'updatedAt',  label: 'แก้ไขล่าสุด',           type: 'text' }
];
SCHEMA[SHEETS.SIGN_LINKS] = [
  { key: 'id',               label: 'รหัส',                    type: 'text' },
  { key: 'tenancyId',        label: 'รหัสการเข้าพัก',           type: 'text' },
  { key: 'tokenHash',        label: 'แฮชของกุญแจ (ไม่เก็บกุญแจจริง)', type: 'text' },
  { key: 'createdAt',        label: 'สร้างเมื่อ',               type: 'text' },
  { key: 'createdBy',        label: 'สร้างโดย',                type: 'text' },
  { key: 'expiresAt',        label: 'หมดอายุ',                 type: 'text' },
  { key: 'revokedAt',        label: 'ยกเลิกเมื่อ',              type: 'text' },
  { key: 'revokedBy',        label: 'ยกเลิกโดย',               type: 'text' },
  { key: 'usedAt',           label: 'เซ็นเมื่อ',                type: 'text' },
  { key: 'signerName',       label: 'ชื่อที่พิมพ์ตอนเซ็น',       type: 'text' },
  { key: 'signatureBlobRef', label: 'รหัสรูปลายเซ็น',           type: 'text' },
  { key: 'contractHash',     label: 'แฮชสัญญาที่แสดง',          type: 'text' },
  { key: 'conditionHash',    label: 'แฮชบันทึกสภาพห้องที่แสดง',  type: 'text' },
  { key: 'userAgent',        label: 'เบราว์เซอร์',              type: 'text' },
  { key: 'ipHash',           label: 'แฮชที่อยู่ IP',            type: 'text' },
  { key: 'updatedAt',        label: 'แก้ไขล่าสุด',              type: 'text' }
];
SCHEMA[SHEETS.TENANT_DOCS] = [
  { key: 'id',         label: 'รหัส',                  type: 'text' },
  { key: 'tenantId',   label: 'รหัสผู้เช่า',            type: 'text' },
  { key: 'kind',       label: 'ชนิด (idcard)',          type: 'text' },
  { key: 'blobRef',    label: 'รหัสรูป (PID-…)',        type: 'text' },
  { key: 'mime',       label: 'ชนิดไฟล์',              type: 'text' },
  { key: 'size',       label: 'ขนาด (ไบต์)',            type: 'number' },
  { key: 'uploadedAt', label: 'อัปโหลดเมื่อ',           type: 'text' },
  { key: 'uploadedBy', label: 'อัปโหลดโดย',            type: 'text' },
  { key: 'deletedAt',  label: 'ลบเมื่อ',                type: 'text' },
  { key: 'deletedBy',  label: 'ลบโดย',                 type: 'text' },
  { key: 'history',    label: 'ประวัติการเข้าถึง (JSON)', type: 'multiline' },
  { key: 'updatedAt',  label: 'แก้ไขล่าสุด',           type: 'text' }
];
SCHEMA[SHEETS.CONTRACT_TEMPLATES] = [
  { key: 'id',        label: 'รหัส',            type: 'text' },
  { key: 'name',      label: 'ชื่อแม่แบบ',        type: 'text' },
  { key: 'html',      label: 'ข้อความสัญญา (HTML)', type: 'multiline' },
  { key: 'isDefault', label: 'ค่าเริ่มต้น',        type: 'bool' },
  { key: 'archived',  label: 'ซ่อน',             type: 'bool' },
  { key: 'createdAt', label: 'สร้างเมื่อ',         type: 'text' },
  { key: 'createdBy', label: 'สร้างโดย',          type: 'text' },
  { key: 'updatedAt', label: 'แก้ไขล่าสุด',        type: 'text' },
  { key: 'updatedBy', label: 'แก้ไขโดย',          type: 'text' },
  { key: 'history',   label: 'รุ่นก่อนหน้า (JSON)',  type: 'multiline' }
];
SCHEMA[SHEETS.BILL_FILES] = [
  { key: 'id',        label: 'รหัส',        type: 'text' },
  { key: 'mime',      label: 'ชนิดไฟล์',     type: 'text' },
  { key: 'data',      label: 'ข้อมูลรูป',     type: 'text' },
  { key: 'size',      label: 'ขนาด (ไบต์)',   type: 'number' },
  { key: 'updatedAt', label: 'แก้ไขล่าสุด',   type: 'date' }
];

/** ชีตที่มีคอลัมน์ปี — ใช้ทำตัวกรอง "แยกตามปี" */
var YEAR_SHEETS = [
  SHEETS.DEBT_PAYMENTS, SHEETS.PURCHASES,
  SHEETS.AC_SERVICE, SHEETS.ROOM_REPAIRS, SHEETS.BUILDING_REPAIRS, SHEETS.FINANCE
];

/**
 * รุ่นของโครงสร้างข้อมูล — เพิ่มเลขนี้เมื่อมีการย้ายคอลัมน์
 * เพื่อให้ตัวย้ายข้อมูลทำงานครั้งเดียวตอนอัปเดตโค้ด
 */
var SCHEMA_VERSION = 10;

/** รายการที่เป็น "รายรับ" — ใช้แยกฝั่งรายรับ/รายจ่ายอัตโนมัติ */
var INCOME_KINDS = ['รายรับค่าเช่า', 'รายรับอื่น ๆ'];

/** ค่าตั้งต้นของชีต Settings (ค่าที่เป็นความลับ เช่น รหัสประตู ให้กรอกเองในชีต) */
var DEFAULT_SETTINGS = [
  { key: 'building_name',   label: 'ชื่ออาคาร',              value: 'The M Corner AP', note: '' },
  { key: 'building_address', label: 'ที่อยู่',               value: '', note: '' },
  { key: 'total_rooms',     label: 'จำนวนห้องทั้งหมด',       value: String(ROOMS.length), note: '' },
  { key: 'door_code',       label: 'รหัสเข้าตึก',            value: '', note: 'ข้อมูลลับ — กรอกในชีตเท่านั้น อย่าใส่ในโค้ด' },
  { key: 'admin_code',      label: 'รหัสดูแลระบบคีย์การ์ด',   value: '', note: 'ข้อมูลลับ — กรอกในชีตเท่านั้น' },
  { key: 'ac_cycle_months', label: 'รอบล้างแอร์ (เดือน)',     value: '6',  note: 'ใช้คำนวณห้องที่ถึงกำหนดล้างแอร์' },
  { key: 'fan_rooms',       label: 'ห้องพัดลม (ไม่มีแอร์)',   value: '',   note: 'เลขห้องคั่นด้วยจุลภาค — ไม่เตือนล้างแอร์ · เปลี่ยนได้ที่หน้าข้อมูลห้องหรือหน้าล้างแอร์' },
  { key: 'warranty_alert_days', label: 'แจ้งเตือนก่อนประกันหมด (วัน)', value: '30', note: '' },
  { key: 'overdue_alert_days',  label: 'แจ้งเตือนงานซ่อมค้างเกิน (วัน)', value: '7', note: '' },
  { key: 'admin_token',     label: 'กุญแจผู้ดูแล (แก้ไขได้)',  value: '', note: 'สร้างอัตโนมัติตอนติดตั้ง — อย่าแชร์ให้ใคร' },
  { key: 'view_token',      label: 'กุญแจแชร์ (ดูอย่างเดียว)', value: '', note: 'สร้างอัตโนมัติ — แชร์ลิงก์นี้ให้คนอื่นดูได้' },
  { key: 'admin_emails',    label: 'อีเมลผู้ดูแลเพิ่มเติม',     value: '', note: 'คั่นด้วยเครื่องหมายจุลภาค เว้นว่างได้' },
  { key: 'webapp_url',      label: 'Web app URL (ลงท้าย /exec)', value: '', note: 'ระบบจำให้เองตอนเปิดเว็บครั้งแรก · หรือวางเองจาก Deploy > Manage deployments' },
  { key: 'backup_keep',     label: 'เก็บไฟล์สำรองย้อนหลัง (ชุด)', value: '30', note: '' },
  { key: 'refresh_seconds', label: 'ตรวจข้อมูลใหม่อัตโนมัติ', value: '300', note: 'ระบบจะไม่โหลดทับตอนที่คุณกำลังกรอกข้อมูลอยู่ · กดบันทึกแล้วอัปเดตให้ทันทีเสมอ' },
  { key: 'share_link_enabled', label: 'เปิดลิงก์แชร์แบบไม่ต้องล็อกอิน', value: 'ปิด', note: 'เปิด = ใครมีลิงก์แชร์ก็ดูได้เลย · ปิด = ต้องล็อกอินทุกคน' },
  { key: 'session_hours',   label: 'อยู่ในระบบได้นาน (ชั่วโมง)', value: '12', note: 'ครบแล้วต้องล็อกอินหรือใส่ PIN ใหม่' },
  { key: 'device_days',     label: 'จำอุปกรณ์ที่ตั้ง PIN ไว้ (วัน)', value: '90', note: '' },
  { key: 'login_max_fail',  label: 'ใส่รหัสผิดได้กี่ครั้งก่อนล็อก', value: '5', note: '' },
  { key: 'login_lock_minutes', label: 'ล็อกนานกี่นาทีเมื่อผิดครบ', value: '15', note: '' },
  { key: 'ocr_enabled',     label: 'เปิดใช้การอ่านข้อความจากรูป', value: 'เปิด', note: 'แนบรูปแล้วระบบเดาข้อความ/ตัวเลขให้ แก้ไขเองได้เสมอ' },
  { key: 'ocr_language',    label: 'ภาษาที่ใช้อ่านข้อความจากรูป', value: 'th', note: 'th = ไทย · en = อังกฤษ' },
  { key: 'ocr_autofill',    label: 'เมื่อแนบรูปสลิป/ใบเสร็จ', value: 'เติมให้เลย', note: 'เติมให้เลย = อ่านยอดเงินและวันที่แล้วกรอกให้ทันที (ไม่ทับช่องที่พิมพ์เอง) · ให้กดเติมเอง = แสดงค่าที่อ่านได้ให้กดเติม · ไม่เติม = ไม่อ่านเอง' },
  { key: 'theme',           label: 'ธีมสีหน้าจอ',              value: 'ตามเครื่อง', note: 'ตามเครื่อง = สลับสว่าง/มืดตามระบบของอุปกรณ์' },
  { key: 'accent',          label: 'สีเน้นของระบบ',            value: 'ฟ้าคราม', note: '' },
  { key: 'number_format',   label: 'รูปแบบตัวเลขเงิน',          value: '1,234.56', note: '' },
  { key: 'date_format',     label: 'รูปแบบปีที่แสดง',           value: 'ค.ศ. (2026)', note: 'ข้อมูลในชีตเก็บเป็น ค.ศ. เสมอ ตรงนี้เลือกได้ว่าจะให้หน้าจอแสดงปีแบบไหน' },
  { key: 'start_page',      label: 'หน้าแรกเมื่อเปิดระบบ',       value: 'แดชบอร์ด', note: '' },
  { key: 'due_soon_days',   label: 'เตือนก่อนถึงกำหนดชำระ (วัน)', value: '5', note: '' },
  { key: 'notify_email',    label: 'อีเมลรับสรุปแจ้งเตือน',      value: '', note: 'เว้นว่าง = ส่งเข้าอีเมลเจ้าของชีต' },
  { key: 'notify_weekday',  label: 'ส่งสรุปทุกวัน',             value: 'จันทร์', note: '' },
  { key: 'currency',        label: 'สกุลเงิน',                 value: 'บาท', note: '' },
  { key: 'default_due_day', label: 'วันครบกำหนดชำระประจำเดือน',  value: '20', note: 'ใช้เป็นค่าตั้งต้นตอนเพิ่มก้อนหนี้ใหม่' },
  { key: 'late_fee',        label: 'ค่าปรับชำระล่าช้า (บาท)',    value: '0', note: 'ใส่ 0 ถ้าไม่มี' },
  { key: 'backup_hour',     label: 'สำรองข้อมูลอัตโนมัติตอนกี่โมง', value: '2', note: '0–23 · ค่าเริ่มต้นคือตีสอง' },
  // ตั้งค่าบิลค่าเช่า (ระบบบิล) — ขึ้นต้น bill_ ไม่ชนกับ late_fee / default_due_day ของระบบหนี้
  { key: 'bill_issue_day',     label: 'วันออกบิล (ในเดือนก่อนเดือนบิล)', value: '31', note: 'ถ้าเดือนนั้นมีวันน้อยกว่า ใช้วันสุดท้ายของเดือน' },
  { key: 'bill_due_day',       label: 'วันครบกำหนดชำระ (ในเดือนบิล)', value: '10', note: '' },
  { key: 'bill_meter_spike_pct', label: 'เตือนใช้ไฟพุ่ง: เกินค่าเฉลี่ย 3 รอบล่าสุด (%)', value: '50', note: '' },
  { key: 'bill_meter_spike_min', label: 'เตือนใช้ไฟพุ่ง: เกินค่าเฉลี่ยอย่างน้อย (หน่วย)', value: '30', note: '' },
  { key: 'bill_meter_vacant_max', label: 'ห้องว่างใช้เกินกี่หน่วยจึงเตือน', value: '5', note: '' },
  { key: 'bill_inv_horga_last', label: 'เลขที่ใบแจ้งหนี้ล่าสุดจาก Horga', value: '', note: 'เช่น INV202612000005 · ใช้นับต่อจากเดือนนั้น ว่างได้' },
  { key: 'bill_rc_horga_last', label: 'เลขที่ใบเสร็จล่าสุดจาก Horga', value: '', note: 'เช่น RC202612000005 · ใช้นับต่อจากเดือนนั้น ว่างได้' },
  { key: 'room_asset_items', label: 'รายการทรัพย์สินในห้อง (บันทึกสภาพห้อง)', value: JSON.stringify(['แอร์', 'เครื่องทำน้ำอุ่น', 'ซิงค์', 'เก้าอี้', 'โต๊ะ', 'ตู้เสื้อผ้า', 'ตู้เย็น 2 ประตู', 'ผ้าม่าน', 'ชั้นวางห้องน้ำ', 'คีย์การ์ดตึก', 'คีย์การ์ดเครื่องซักผ้า', 'กุญแจห้อง', 'รีโมทแอร์', 'เตียง 5 ฟุต', 'เตียง 3.5 ฟุต', 'พัดลมติดผนัง']), note: 'หนึ่งรายการต่อหนึ่งบรรทัดในหน้าตั้งค่า · ใช้ในบันทึกสภาพห้องแนบท้ายสัญญา' },
  { key: 'bill_ri_horga_last', label: 'เลขที่ใบเสร็จแรกเข้า (RI) ล่าสุดจาก Horga', value: '', note: 'เช่น RI202612000005 · ใช้นับต่อจากเดือนนั้น ว่างได้' },
  { key: 'bill_rb_horga_last', label: 'เลขที่ใบเสร็จค่าจองห้อง (RB) ล่าสุดจาก Horga', value: '', note: 'เช่น RB202612000005 · ใช้นับต่อจากเดือนนั้น ว่างได้' },
  { key: 'bill_booking_fee_default', label: 'ค่าจองห้องเริ่มต้น (บาท)', value: '', note: 'ว่าง = ไม่เก็บค่าจอง · แก้ตอนจองแต่ละห้องได้' },
  { key: 'bill_booking_channels', label: 'ช่องทางการจอง', value: JSON.stringify(['จองโดยตรงกับที่พัก']), note: 'หนึ่งช่องทางต่อหนึ่งบรรทัด' },
  { key: 'bill_ro_horga_last', label: 'เลขที่ใบย้ายออก (RO) ล่าสุดจาก Horga', value: '', note: 'เช่น RO202612000005 · ใช้นับต่อจากเดือนนั้น ว่างได้' },
  { key: 'bill_moveout_items', label: 'รายการใบเสร็จย้ายออก (ค่าทำความสะอาด ฯลฯ)', value: JSON.stringify([{ label: 'ค่าทำความสะอาด', baht: 0 }, { label: 'ค่าล้างแอร์', baht: 0 }]), note: 'หนึ่งรายการต่อหนึ่งบรรทัด: ชื่อ | ราคา (บาท)' },
  { key: 'room_asset_prices', label: 'ค่าปรับทรัพย์สินเสียหาย (บาท ต่อรายการ)', value: '{}', note: 'หนึ่งรายการต่อหนึ่งบรรทัด: ชื่อทรัพย์สิน | ราคา (บาท) · ใช้เติมในใบย้ายออก แก้ได้' },
  { key: 'bill_rd_horga_last', label: 'เลขที่ใบรับเงินประกัน (RD) ล่าสุดจาก Horga', value: '', note: 'เช่น RD202612000005 · ใช้นับต่อจากเดือนนั้น ว่างได้' },
  { key: 'bill_round_total',   label: 'การปัดเศษยอดบิล',          value: 'ปัดยอดรวมขึ้นเป็นบาทเต็ม', note: 'ปัดยอดรวมขึ้นเป็นบาทเต็ม · ไม่ปัด · ปัดทุกรายการขึ้น' },
  { key: 'bill_late_mode',     label: 'วิธีคิดค่าปรับชำระล่าช้า',    value: 'ดอกเบี้ยผิดนัด', note: 'ดอกเบี้ยผิดนัด · รายวัน · ขั้นบันได · ปิด' },
  { key: 'bill_late_interest', label: 'ดอกเบี้ยผิดนัด (% ต่อปี)',   value: '5', note: '' },
  { key: 'bill_late_daily',    label: 'ค่าปรับรายวัน (บาท/วัน)',    value: '0', note: '' },
  { key: 'bill_late_cap',      label: 'เพดานค่าปรับ (บาท)',        value: '0', note: '0 = เพดานเท่ากับจำนวนวันในเดือน × ค่าปรับรายวัน' },
  { key: 'bill_late_tiers',    label: 'ค่าปรับแบบขั้นบันได',        value: '[]', note: 'ตั้งจากหน้าตั้งค่าบิล' },
  { key: 'bill_business_type', label: 'ประเภทผู้ออกบิล',          value: 'บุคคลธรรมดา', note: '' },
  { key: 'bill_name',          label: 'ชื่อที่แสดงบนบิล',          value: 'The M Corner AP', note: '' },
  { key: 'bill_address',       label: 'ที่อยู่บนบิล',              value: '', note: '' },
  { key: 'bill_tax_id',        label: 'เลขประจำตัวผู้เสียภาษี',     value: '', note: 'กรอกในหน้าตั้งค่าบิลเท่านั้น' },
  { key: 'bill_phone',         label: 'เบอร์โทรบนบิล',            value: '', note: '' },
  { key: 'bill_email',         label: 'อีเมลบนบิล',               value: '', note: '' },
  { key: 'bill_logo',          label: 'โลโก้บนบิล',               value: '', note: 'รหัสรูปในตารางรูปภาพ' },
  { key: 'bill_signer',        label: 'ชื่อผู้วางบิล/ผู้รับเงิน',    value: '', note: '' },
  { key: 'bill_signature',     label: 'รูปลายเซ็น',               value: '', note: 'รหัสรูปในตารางรูปภาพ' },
  { key: 'bill_copy_mode',     label: 'รูปแบบต้นฉบับ/สำเนา',       value: 'ต้นฉบับ+สำเนาใน 1 แผ่น', note: '' },
  { key: 'bill_footer_invoice', label: 'ข้อความท้ายใบแจ้งหนี้',     value: '', note: '' },
  { key: 'bill_footer_receipt', label: 'ข้อความท้ายใบเสร็จ',        value: '', note: '' },
  { key: 'bill_vat_threshold', label: 'เกณฑ์รายได้ที่ต้องจด VAT (บาท/ปี)', value: '1800000', note: 'ใช้เทียบยอดสะสมในรายงานสรุป › ภาษี' },
  { key: 'bill_non_vat_note',  label: 'ข้อความกรณีไม่จด VAT',      value: 'ผู้ออกใบรับไม่ได้จดทะเบียนภาษีมูลค่าเพิ่ม', note: '' },
  // เฟส 2a: เตือนสัญญาใกล้หมด (ไม่ขึ้นต้น bill_ แต่ถือเป็นค่าตั้งหอพักที่แก้ในหน้าตั้งค่าหอพัก — ดู billBuildingKey_)
  { key: 'tenancy_expiry_warn_days', label: 'จำนวนวันการแจ้งเตือนใกล้หมดสัญญา', value: '60', note: 'เหลือกี่วันก่อนวันสิ้นสุดสัญญาจึงขึ้น "ใกล้หมดสัญญา"' }
];


/* ══════════════════════════════════════════════════════════════
   Util.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * Util.gs — ตัวช่วยกลาง: อ่าน/เขียนชีต, แปลงวันที่, แปลงตัวเลข, log
 */

/* ---------- Spreadsheet ---------- */

function props_() {
  return PropertiesService.getScriptProperties();
}

function getSpreadsheet_() {
  var id = props_().getProperty(PROP.SPREADSHEET_ID);
  if (id) {
    try { return SpreadsheetApp.openById(id); } catch (e) { /* ตกไปใช้ active */ }
  }
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (!active) {
    throw new Error('ยังไม่ได้ตั้งค่า SPREADSHEET_ID — เปิดเมนู "The M Corner AP" > "ติดตั้งระบบ" ก่อน');
  }
  return active;
}

/**
 * คืนชีตตามชื่อ สร้างใหม่พร้อมหัวตารางถ้ายังไม่มี
 *
 * ⚠️ กฎเหล็ก: ถ้าชีตมีข้อมูลอยู่แล้วและหัวตารางไม่ตรงกับ SCHEMA
 * ห้ามเขียนหัวใหม่ทับเฉย ๆ เพราะข้อมูลจะยังอยู่ตำแหน่งเดิมแล้วเลื่อนคอลัมน์ทั้งแผง
 * ต้องย้ายข้อมูลตามชื่อหัวตารางเดิมก่อนเสมอ
 */
/**
 * ทำงานใต้ล็อกของสคริปต์ (ทีละคำสั่งทั้งระบบ) — เรียกซ้อนกันได้ในคำสั่งเดียวกัน
 * ใช้กับทุกอย่างที่ล้าง/เขียนชีตเป็นก้อน: คำสั่งบันทึก การย้ายข้อมูล การจัดคอลัมน์ใหม่
 */
var LOCK_DEPTH_ = 0;
function withScriptLock_(fn, waitMs) {
  if (LOCK_DEPTH_ > 0) return fn();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(waitMs || 30000)) {
    throw new Error('ระบบกำลังบันทึกรายการของคนอื่นอยู่ — รอสักครู่แล้วกดอีกครั้ง');
  }
  LOCK_DEPTH_++;
  try {
    return fn();
  } finally {
    LOCK_DEPTH_--;
    lock.releaseLock();
  }
}

/** ชื่อตารางนี้เป็นตาราง Bill* (Cloudflare อย่างเดียว) หรือไม่ */
function isBillSheet_(name) { return BILL_SHEETS.indexOf(name) >= 0; }

/** รายชื่อตารางที่ฝั่งนี้ต้องมี — ทุกตารางใน SHEETS ตัดตาราง Bill* ออกเมื่อไม่ได้รันบน Cloudflare */
function hostSheets_() {
  var onCf = onCloudflare_();
  return Object.keys(SHEETS).map(function (k) { return SHEETS[k]; })
    .filter(function (n) { return onCf || !isBillSheet_(n); });
}

function ensureSheet_(name) {
  var ss = getSpreadsheet_();
  var sh = ss.getSheetByName(name);
  var cols = SCHEMA[name];
  if (!cols) throw new Error('ไม่พบ schema ของชีต: ' + name);
  if (!sh) sh = ss.insertSheet(name);

  var headers = cols.map(function (c) { return c.label; });
  var lastCol = sh.getLastColumn();
  var existing = lastCol > 0 ? sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h == null ? '' : h).trim();
  }) : [];

  if (headersMatch_(existing, headers)) return sh;

  // หัวตารางไม่ตรง = ต้องจัดคอลัมน์ใหม่ (ล้างแล้วเขียนทั้งชีต) — ทำทีละคน
  // แล้วอ่านหัวตารางอีกรอบ เผื่อคนก่อนหน้าจัดให้เสร็จไปแล้วระหว่างรอ
  return withScriptLock_(function () {
    var lc = sh.getLastColumn();
    var now = lc > 0 ? sh.getRange(1, 1, 1, lc).getValues()[0].map(function (h) {
      return String(h == null ? '' : h).trim();
    }) : [];
    if (headersMatch_(now, headers)) return sh;
    return relayoutSheet_(sh, name, now, headers);
  }, 60000);
}

function headersMatch_(existing, headers) {
  for (var i = 0; i < headers.length; i++) {
    if (existing[i] !== headers[i]) return false;
  }
  return true;
}

function relayoutSheet_(sh, name, existing, headers) {
  var hasData = sh.getLastRow() > 1;
  var hasHeader = existing.filter(String).length > 0;

  if (hasData && hasHeader) {
    remapSheet_(sh, name, existing);   // ย้ายข้อมูลตามชื่อหัวตาราง แล้วค่อยเขียนหัวใหม่
    syncNoteSheet_(name);
    return sh;
  }

  writeHeaderRow_(sh, headers);
  return sh;
}

function writeHeaderRow_(sh, headers) {
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  sh.getRange(1, 1, 1, headers.length)
    .setFontWeight('bold')
    .setBackground('#1f2a44')
    .setFontColor('#ffffff')
    .setVerticalAlignment('middle');
  sh.setFrozenRows(1);
}

/**
 * ย้ายข้อมูลจากหัวตารางเดิมมาเรียงตาม SCHEMA ปัจจุบัน
 * คอลัมน์ที่เพิ่มใหม่จะว่าง คอลัมน์ที่ถูกตัดออกจะหายไป
 */
function remapSheet_(sh, name, existing) {
  var cols = SCHEMA[name];
  var lastRow = sh.getLastRow();
  var lastCol = Math.max(sh.getLastColumn(), cols.length);
  var values = lastRow > 1 ? sh.getRange(2, 1, lastRow - 1, existing.length).getValues() : [];

  var idx = {};
  existing.forEach(function (h, i) { if (h && !(h in idx)) idx[h] = i; });

  var matrix = [];
  values.forEach(function (row) {
    if (row.every(function (v) { return v === '' || v === null; })) return;
    matrix.push(cols.map(function (c) {
      var i = idx[c.label];
      return i === undefined ? '' : row[i];
    }));
  });

  sh.getRange(1, 1, lastRow, lastCol).clearContent();
  writeHeaderRow_(sh, cols.map(function (c) { return c.label; }));
  if (matrix.length) sh.getRange(2, 1, matrix.length, cols.length).setValues(matrix);
  console.log('remapSheet_: ย้ายคอลัมน์ชีต ' + name + ' จำนวน ' + matrix.length + ' แถว');
  return matrix.length;
}

/** อ่านทั้งชีตออกมาเป็น array ของ object ตาม schema (แนบ _row = เลขแถวจริง) */
function readRows_(name) {
  var sh = ensureSheet_(name);
  var cols = SCHEMA[name];
  var last = sh.getLastRow();
  if (last < 2) return [];
  var values = sh.getRange(2, 1, last - 1, cols.length).getValues();
  var out = [];
  for (var r = 0; r < values.length; r++) {
    var row = values[r];
    if (row.every(function (v) { return v === '' || v === null; })) continue;
    var obj = { _row: r + 2 };
    for (var c = 0; c < cols.length; c++) {
      obj[cols[c].key] = normalizeValue_(row[c], cols[c].type);
    }
    out.push(obj);
  }
  return out;
}

/** แปลงค่าที่อ่านจากชีตให้เป็นชนิดที่ client ใช้ได้ */
function normalizeValue_(v, type) {
  if (v === '' || v === null || v === undefined) {
    return (type === 'number' || type === 'money') ? null : '';
  }
  if (type === 'date') return toIsoDate_(v);
  if (type === 'number' || type === 'money') return toNumber_(v);
  if (type === 'files') return splitList_(v);
  if (type === 'bool') return v === true || String(v).toUpperCase() === 'TRUE';
  return textFromCell_(v);
}

/**
 * ช่องข้อความที่ชีตแอบแปลงเป็นวันที่ไปแล้ว
 *
 * พิมพ์ "7/2569" ลงชีตตรง ๆ ชีตจะเดาว่าเป็นวันที่ 1 ก.ค. ปี 2569 แล้วเก็บเป็นวันที่
 * พออ่านกลับมาเป็นข้อความจะได้ "Sat Jul 01 2569 00:00:00 GMT+0700 ..." แทน
 * วันที่ 1 ของเดือนแปลงกลับเป็น "เดือน/ปี" (รูปแบบของช่องงวด) วันอื่นเป็น yyyy-mm-dd
 * รวมถึงข้อความยาว ๆ แบบนั้นที่เคยถูกเขียนกลับลงชีตไปแล้วด้วย
 */
var JS_DATE_TEXT = /^(?:Sun|Mon|Tue|Wed|Thu|Fri|Sat) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{2}) (\d{4}) (\d{2}):(\d{2}):(\d{2}) GMT/;
var MONTH_ABBR = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

/*
 * แปลงกลับเฉพาะ "วันล้วน" (เวลา 00:00:00) เท่านั้น เพราะนั่นคือร่องรอยของการที่ชีตเดาข้อความเป็นวันที่
 * ค่าที่มีเวลาด้วย (เช่น เวลาหมดอายุของการเข้าใช้งาน เวลาปลดล็อกบัญชี) ห้ามตัดเวลาทิ้ง
 * คืนเป็น ISO เต็ม ๆ ที่ new Date() อ่านได้ตรงเวลาเดิมทุกวินาที
 */
function textFromCell_(v) {
  var y, m, d;
  if (Object.prototype.toString.call(v) === '[object Date]') {
    if (isNaN(v.getTime())) return '';
    var stamp = Utilities.formatDate(v, APP.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
    if (stamp.slice(11) !== '00:00:00') return v.toISOString();
    y = Number(stamp.slice(0, 4)); m = Number(stamp.slice(5, 7)); d = Number(stamp.slice(8, 10));
  } else {
    var s = String(v);
    var hit = s.match(JS_DATE_TEXT);
    if (!hit) return s;
    if (hit[4] + hit[5] + hit[6] !== '000000') {
      var t = new Date(s);
      return isNaN(t.getTime()) ? s : t.toISOString();
    }
    y = Number(hit[3]); m = MONTH_ABBR.indexOf(hit[1]) + 1; d = Number(hit[2]);
  }
  if (d === 1) return m + '/' + y;
  return y + '-' + (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d;
}

/**
 * ข้อความที่ชีตจะแอบตีความเอง ต้องใส่ ' นำหน้าตอนเขียน ชีตจะเก็บเป็นข้อความตามที่พิมพ์
 * (เครื่องหมาย ' ไม่ถูกเก็บเป็นส่วนหนึ่งของค่า อ่านกลับมาได้ข้อความเดิม)
 *   • หน้าตาเหมือนตัวเลข/วันที่ ("7/2026", "0812345678") — กันชีตแปลงเป็นวันที่หรือตัดเลข 0 ข้างหน้า
 *   • เวลาแบบ ISO ("2026-10-22T03:00:00.000Z") — เวลาหมดอายุ/ปลดล็อก ต้องคงเป็นข้อความเดิมเป๊ะ
 *   • ขึ้นต้นด้วย = + - @ — ไม่งั้นชีตถือเป็นสูตร ใครพิมพ์ =IMPORTDATA(...) ลงช่องหมายเหตุ
 *     สูตรจะไปทำงานในชีตของเจ้าของหอ (formula injection)
 */
var LOOKS_NUMERIC = /^[\d\s.,:\/+\-]+$/;
var ISO_STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
var FORMULA_LEAD = /^[=+\-@]/;

function needsSheetQuote_(s) {
  return (LOOKS_NUMERIC.test(s) && /\d/.test(s)) || ISO_STAMP.test(s) || FORMULA_LEAD.test(s);
}

function asSheetText_(s) {
  return needsSheetQuote_(s) ? "'" + s : s;
}

/** ค่าที่เพิ่งเขียน → ค่าที่ client เห็น (ถอด ' ที่ asSheetText_ ใส่ไว้) */
function echoCell_(cell, type) {
  if (typeof cell === 'string' && cell.charAt(0) === "'" && needsSheetQuote_(cell.slice(1))) cell = cell.slice(1);
  return normalizeValue_(cell, type);
}

/** แปลงค่าจาก client ให้พร้อมเขียนลงชีต */
function serializeValue_(v, type) {
  if (v === null || v === undefined) return '';
  if (type === 'date') {
    var d = toDate_(v);
    return d ? d : '';
  }
  if (type === 'number' || type === 'money') {
    var n = toNumber_(v);
    return n === null ? '' : n;
  }
  if (type === 'files') {
    if (Array.isArray(v)) return v.filter(String).join('\n');
    return String(v || '');
  }
  return asSheetText_(String(v));
}

/** เพิ่มแถวใหม่ คืน object ที่บันทึกแล้ว */
function insertRow_(name, obj) {
  if (name === SHEETS.TENANCIES) transferChainReset_();      // สายย้ายห้องจำไว้ — แก้ตารางการเข้าพักแล้วต้องอ่านใหม่
  var sh = ensureSheet_(name);
  var cols = SCHEMA[name];
  var row = cols.map(function (c) { return serializeValue_(obj[c.key], c.type); });
  sh.appendRow(row);
  var saved = {};
  cols.forEach(function (c, i) { saved[c.key] = echoCell_(row[i], c.type); });
  saved._row = sh.getLastRow();
  syncNote_(name, saved);
  return saved;
}

/** เขียนทับแถวเดิมทั้งแถว */
function updateRow_(name, rowNumber, obj) {
  if (name === SHEETS.TENANCIES) transferChainReset_();      // สายย้ายห้องจำไว้ — แก้ตารางการเข้าพักแล้วต้องอ่านใหม่
  var sh = ensureSheet_(name);
  rowNumber = verifyRow_(sh, name, rowNumber, obj);
  var cols = SCHEMA[name];
  var row = cols.map(function (c) { return serializeValue_(obj[c.key], c.type); });
  sh.getRange(rowNumber, 1, 1, cols.length).setValues([row]);
  var saved = {};
  cols.forEach(function (c, i) { saved[c.key] = echoCell_(row[i], c.type); });
  saved._row = rowNumber;
  syncNote_(name, saved);
  return saved;
}

/** @param {Object=} expect แถวที่อ่านมา (ใส่ไว้เพื่อตรวจว่ายังเป็นรายการเดิมก่อนลบ) */
function deleteRow_(name, rowNumber, expect) {
  if (name === SHEETS.TENANCIES) transferChainReset_();      // สายย้ายห้องจำไว้ — แก้ตารางการเข้าพักแล้วต้องอ่านใหม่
  var sh = ensureSheet_(name);
  var at = verifyRow_(sh, name, rowNumber, expect);
  var key = sh.getRange(at, 1).getValue();       // รหัสของแถวที่ลบจริง (ส่งให้อีกฝั่งลบตาม)
  sh.deleteRow(at);
  syncNote_(name, null, normalizeValue_(key, 'text'));
}

/**
 * ยืนยันว่าแถวที่จะเขียน/ลบ ยังเป็นรายการเดิมอยู่ (เทียบคอลัมน์แรก = รหัสของแถว)
 *
 * เลขแถวได้มาตอนอ่าน ถ้าระหว่างนั้นมีคนอื่นลบแถวข้างบนไป แถวทั้งหมดจะเลื่อนขึ้น
 * เขียนลงเลขเดิมตรง ๆ = ทับรายการของคนอื่น · ลบเลขเดิม = ลบผิดรายการ
 * ถ้าไม่ตรง หาแถวของรหัสนั้นใหม่ · หาไม่เจอแปลว่าถูกลบไปแล้ว ไม่เขียนอะไรทั้งนั้น
 */
function verifyRow_(sh, name, rowNumber, obj) {
  var col = SCHEMA[name] && SCHEMA[name][0];
  if (!col || col.type !== 'text' || !obj) return rowNumber;
  var want = String(obj[col.key] == null ? '' : obj[col.key]).trim();
  if (!want) return rowNumber;
  var last = sh.getLastRow();
  if (rowNumber >= 2 && rowNumber <= last &&
      String(normalizeValue_(sh.getRange(rowNumber, 1).getValue(), 'text')).trim() === want) return rowNumber;
  if (last >= 2) {
    var vals = sh.getRange(2, 1, last - 1, 1).getValues();
    for (var i = 0; i < vals.length; i++) {
      if (String(normalizeValue_(vals[i][0], 'text')).trim() === want) return i + 2;
    }
  }
  throw new Error('รายการนี้ถูกลบหรือย้ายไปแล้วโดยคนอื่น — โหลดหน้าใหม่แล้วลองอีกครั้ง');
}

/** หาแถวจาก id (คอลัมน์ 'id' หรือ 'room' สำหรับชีต Rooms) */
function findRow_(name, idValue, idKey) {
  idKey = idKey || 'id';
  var rows = readRows_(name);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][idKey]) === String(idValue)) return rows[i];
  }
  return null;
}

/** เขียนหลายแถวรวดเดียว (ใช้ตอน seed — เร็วกว่า appendRow ทีละแถว) */
function bulkInsert_(name, objects) {
  if (!objects || !objects.length) return 0;
  var sh = ensureSheet_(name);
  var cols = SCHEMA[name];
  var matrix = objects.map(function (o) {
    return cols.map(function (c) { return serializeValue_(o[c.key], c.type); });
  });
  sh.getRange(sh.getLastRow() + 1, 1, matrix.length, cols.length).setValues(matrix);
  matrix.forEach(function (row) {
    var saved = {};
    cols.forEach(function (c, i) { saved[c.key] = echoCell_(row[i], c.type); });
    syncNote_(name, saved);
  });
  return matrix.length;
}

/* ---------- ค่า / วันที่ ---------- */

/** '1,234.50' | 1234.5 | '' -> number | null */
function toNumber_(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return isNaN(v) ? null : v;
  var s = String(v).replace(/[,\s฿]/g, '').replace(/บาท/g, '');
  if (s === '' || s === '-') return null;
  var n = Number(s);
  return isNaN(n) ? null : n;
}

/**
 * สร้าง Date จากปี/เดือน/วัน แล้วตรวจว่าวันนั้นมีอยู่จริง
 *
 * new Date(2026, 1, 31) ไม่ error แต่เลื่อนไปเป็น 3 มี.ค. เงียบ ๆ
 * พิมพ์ผิดเป็น 31/02 จึงกลายเป็นรายการของเดือนมีนาคมโดยไม่มีใครรู้
 * ซึ่งในสมุดบัญชีคือยอดไปโผล่ผิดเดือน — ไม่มีวันนั้นก็ต้องบอกว่าไม่มี
 */
function mkDate_(y, mo, d) {
  var out = new Date(y, mo - 1, d);
  if (out.getFullYear() !== y || out.getMonth() !== mo - 1 || out.getDate() !== d) return null;
  return out;
}

/** รับได้ทั้ง Date, 'YYYY-MM-DD', 'DD/MM/YY', 'DD/MM/YYYY' (ค.ศ. หรือ พ.ศ.) */
function toDate_(v) {
  if (!v && v !== 0) return null;
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return isNaN(v.getTime()) ? null : v;
  }
  var s = String(v).trim();
  if (!s) return null;

  var m = s.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/);
  if (m) return mkDate_(Number(m[1]), Number(m[2]), Number(m[3]));

  m = s.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{2,4})$/);
  if (m) {
    var a = Number(m[1]), b = Number(m[2]), y = Number(m[3]);
    if (y < 100) y += 2000;
    if (y > 2400) y -= 543;            // พ.ศ. -> ค.ศ.
    // ชีตเดิมมีทั้งแบบ วัน/เดือน/ปี และ เดือน/วัน/ปี (จาก Google Sheets รูปแบบอเมริกัน)
    // ถ้าตัวที่สองมากกว่า 12 แปลว่าเป็นวัน จึงต้องสลับให้ตัวแรกเป็นเดือน
    var d = a, mo = b;
    if (b > 12 && a <= 12) { d = b; mo = a; }
    if (mo > 12 || d > 31) return null;
    return mkDate_(y, mo, d);
  }
  var parsed = new Date(s);
  return isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * ตรวจวันที่ที่ผู้ใช้กรอกมา แล้วคืนเป็น 'YYYY-MM-DD'
 *
 * ถ้าอ่านไม่ออกต้องบอกกลับไปเลย ห้ามเก็บเป็นค่าว่างเงียบ ๆ
 * เพราะแถวนั้นจะยังถูกนับในยอดรวมของปี (ปีถูกเดาจากค่าสำรอง)
 * แต่ไม่โผล่ในเดือนไหนเลย ทำให้ตัวเลขสรุปกับกราฟไม่ตรงกัน
 * โดยที่เจ้าของหอไม่มีทางรู้ว่าหายไปไหน
 *
 * @param {*} value ค่าที่กรอกมา
 * @param {string} label ชื่อช่อง ใช้ในข้อความบอกผู้ใช้
 * @param {boolean=} required ต้องกรอกหรือไม่
 */
function cleanDate_(value, label, required) {
  var raw = String(value == null ? '' : value).trim();
  if (!raw) {
    if (required) throw new Error('กรุณาระบุ' + label);
    return '';
  }
  var d = toDate_(raw);
  if (!d) throw new Error(label + 'ไม่ถูกต้อง: "' + raw + '" — ไม่มีวันนี้อยู่จริง');
  return toIsoDate_(d);
}

/** Date -> 'YYYY-MM-DD' (โซนเวลาไทย) */
/**
 * เลขห้อง / ชื่อพื้นที่ — ตรวจทุกครั้งก่อนบันทึก
 * ค่านี้ไปโผล่ในผังห้อง ปุ่ม และลิงก์ของทุกหน้า ถ้าปล่อยอักขระอย่าง < > " ' ` \ เข้าไป
 * อาจถูกใช้ฝังโค้ดในหน้าเว็บของคนอื่น (หน้าเว็บ escape แล้ว ตรงนี้กันซ้ำอีกชั้น)
 */
function cleanRoom_(v, required) {
  var s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  if (!s) {
    if (required) throw new Error('กรุณาระบุห้อง');
    return '';
  }
  if (s.length > 40) throw new Error('ชื่อห้อง/พื้นที่ยาวเกินไป (ไม่เกิน 40 ตัวอักษร)');
  if (/[<>"'`\\\u0000-\u001f]/.test(s)) throw new Error('ชื่อห้อง/พื้นที่มีอักขระที่ใช้ไม่ได้: < > " \' ` \\');
  return s;
}

/**
 * กรองตามปีที่เลือกดู โดย "งานที่ยังไม่ปิด" ของปีอื่นยังเห็นอยู่เสมอเมื่อดูปีปัจจุบัน
 *
 * ปีของงานคิดจากวันนัด/วันทำ นัดซ่อมไว้ 1 ม.ค. ปีหน้า งานจึงเป็นของปีหน้า
 * ถ้ากรองตามปีตรง ๆ พอบันทึกเสร็จงานจะหายไปจากหน้าจอทันที (ดูปีนี้อยู่) เหมือนบันทึกไม่ติด
 * แล้วคนก็กรอกซ้ำ งานค้างจากปีก่อนที่ยังไม่ได้ทำก็หายแบบเดียวกัน
 * แถวที่ยืมมาจากปีอื่นติด otherYear ไว้ให้หน้าเว็บติดป้ายบอก และไม่เอาไปรวมยอดเงินของปีที่ดู
 *
 * @param {function(Object):*} yearOfRow  ปีของแถว
 * @param {function(Object):boolean} isOpen  แถวนี้ยังไม่ปิดงานหรือไม่
 */
function inYearOrOpen_(rows, year, yearOfRow, isOpen) {
  if (!year || year === 'all') return rows;
  var viewingNow = String(year) === String(new Date().getFullYear());
  return rows.filter(function (r) {
    var y = String(yearOfRow(r) || '');
    if (y === String(year)) return true;
    if (viewingNow && isOpen(r)) { r.otherYear = y; return true; }
    return false;
  });
}

/** จำนวนเงินแบบมีจุลภาค ไม่มีทศนิยม — ใช้ในข้อความ (อีเมลสรุป ปฏิทิน) */
function fmtMoney_(n) {
  return (Number(n) || 0).toLocaleString('en-US', { maximumFractionDigits: 0 });
}

function toIsoDate_(v) {
  var d = toDate_(v);
  if (!d) return '';
  return Utilities.formatDate(d, APP.TIMEZONE, 'yyyy-MM-dd');
}

function yearOf_(v) {
  var d = toDate_(v);
  return d ? d.getFullYear() : null;
}

function todayIso_() {
  return Utilities.formatDate(new Date(), APP.TIMEZONE, 'yyyy-MM-dd');
}

function nowStamp_() {
  return Utilities.formatDate(new Date(), APP.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
}

/** บวกเดือนแบบไม่ให้วันล้น (31 ม.ค. + 1 เดือน = 28/29 ก.พ.) */
function addMonths_(dateLike, months) {
  var d = toDate_(dateLike);
  if (!d || !months) return d;
  var day = d.getDate();
  var target = new Date(d.getFullYear(), d.getMonth() + Number(months), 1);
  var lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, lastDay));
  return target;
}

function daysBetween_(fromIso, toIso) {
  var a = toDate_(fromIso), b = toDate_(toIso);
  if (!a || !b) return null;
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

function splitList_(v) {
  if (Array.isArray(v)) return v;
  return String(v || '').split(/[\n,]+/).map(function (s) { return s.trim(); }).filter(String);
}

/**
 * ไบต์สุ่มสำหรับรหัสลับ (รหัสการเข้าใช้งาน กุญแจ ค่าสุ่มรหัสผ่าน รหัสเชื่อมต่อ)
 *
 * ห้ามใช้ Math.random() — มันไม่ได้ออกแบบมาให้เดาไม่ได้ ใครเห็นค่าที่สุ่มออกมาไม่กี่ค่า
 * อาจเดาค่าถัดไปได้ · Cloudflare (และ Node ตอนทดสอบ) มี crypto.getRandomValues
 * · Apps Script ไม่มี จึงใช้ Utilities.getUuid() ซึ่งสุ่มด้วยตัวสุ่มที่ปลอดภัยของ Java
 *   (ตัดไบต์ที่ 6 และ 8 ทิ้ง เพราะมีบิตคงที่บอกรุ่นของ UUID)
 */
function secureBytes_(n) {
  var out = [];
  if (typeof crypto !== 'undefined' && crypto && typeof crypto.getRandomValues === 'function') {
    var a = new Uint8Array(n);
    crypto.getRandomValues(a);
    for (var i = 0; i < n; i++) out.push(a[i]);
    return out;
  }
  while (out.length < n) {
    var hex = Utilities.getUuid().replace(/-/g, '');
    for (var j = 0; j < 16; j++) {
      if (j === 6 || j === 8) continue;
      out.push(parseInt(hex.substr(j * 2, 2), 16));
    }
  }
  return out.slice(0, n);
}

/** สตริงสุ่มจากตัวอักษรที่กำหนด · ตัดไบต์ที่เกินช่วงทิ้ง จะได้ทุกตัวอักษรมีโอกาสเท่ากัน */
function randomString_(abc, len) {
  var limit = 256 - (256 % abc.length);
  var out = '';
  while (out.length < len) {
    secureBytes_(len * 2).forEach(function (b) {
      if (out.length < len && b < limit) out += abc.charAt(b % abc.length);
    });
  }
  return out;
}

function uid_(prefix) {
  var t = Date.now().toString(36).toUpperCase();
  var r = Math.floor(Math.random() * 1679616).toString(36).toUpperCase();
  return (prefix || 'ID') + '-' + t + r;
}

function sum_(arr, pick) {
  return arr.reduce(function (a, x) {
    var v = pick ? pick(x) : x;
    return a + (toNumber_(v) || 0);
  }, 0);
}

function round2_(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * รายชื่อห้องที่ต้องแสดงผล = ทะเบียนห้อง + ห้องที่โผล่ในข้อมูลแต่ไม่อยู่ในทะเบียน
 *
 * ถ้าใช้ ROOMS ตรง ๆ ห้องที่ยังไม่ได้ลงทะเบียน (เพิ่มห้องใหม่ ปรับเลขห้อง
 * หรือพิมพ์เลขห้องผิด) จะหายไปจากภาพรวมทั้งที่ยังถูกนับรวมในยอดรวม
 * ตัวเลขจึงไม่ลงกันและงานนั้นก็กดเข้าไปดูไม่ได้เลย
 *
 * @param {...Array} lists รายการข้อมูลที่มีคอลัมน์ room
 */
function roomsInPlay_() {
  var seen = {}, out = [];
  ROOMS.forEach(function (r) { seen[String(r)] = true; out.push(String(r)); });
  for (var i = 0; i < arguments.length; i++) {
    (arguments[i] || []).forEach(function (r) {
      var room = String((r && r.room) != null ? r.room : r).trim();
      if (!room || seen[room]) return;
      seen[room] = true;
      out.push(room);
    });
  }
  return out;
}

/* ---------- Log ---------- */

function logActivity_(action, target, detail) {
  try {
    insertRow_(SHEETS.LOG, {
      at: new Date(),
      user: currentUserEmail_() || 'ไม่ทราบผู้ใช้',
      action: action,
      target: target,
      detail: typeof detail === 'string' ? detail : JSON.stringify(detail || {})
    });
  } catch (e) {
    console.warn('logActivity_ failed: ' + e);
  }
}

/**
 * อีเมลของคนที่กำลังใช้งาน — คืนค่าว่างถ้าไม่รู้
 *
 * ต้องเป็นค่าว่าง ไม่ใช่คำแทนอย่าง 'unknown' เพราะ resolveActor_ เอาค่านี้
 * ไปเทียบกับอีเมลเจ้าของชีต ถ้าคืนคำแทนที่ทั้งสองฝั่งบังเอิญตรงกัน
 * คนที่ไม่ได้ล็อกอินจะกลายเป็นผู้ดูแลทันที — ไม่รู้ต้องแปลว่าไม่ผ่าน
 */
function currentUserEmail_() {
  try { return Session.getActiveUser().getEmail() || ''; }
  catch (e) { return ''; }
}

/** 'YYYY-MM-DD' -> '26 เม.ย. 2026' (ใช้ในข้อความแจ้งเตือน/อีเมล) */
var TH_MONTHS_ = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];

/**
 * แปลงปี ค.ศ. เป็นปีที่จะแสดงบนหน้าจอ ตามที่ตั้งไว้ในหน้าตั้งค่า
 *
 * ข้อมูลในชีตเก็บเป็น ค.ศ. เสมอ ไม่ว่าจะตั้งค่าเป็นอะไร
 * ตรงนี้แปลงตอนแสดงผลเท่านั้น จะได้ไม่มีทางที่ข้อมูลจริงเพี้ยนไป
 */
function displayYear_(ceYear) {
  return useBuddhistYear_() ? Number(ceYear) + 543 : Number(ceYear);
}

function useBuddhistYear_() {
  return String(getSetting_('date_format', 'ค.ศ. (2026)')).indexOf('พ.ศ.') === 0;
}

function thDate_(v) {
  var d = toDate_(v);
  if (!d) return '–';
  return d.getDate() + ' ' + TH_MONTHS_[d.getMonth()] + ' ' + displayYear_(d.getFullYear());
}


/* ══════════════════════════════════════════════════════════════
   Setup.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * Setup.gs — ติดตั้งระบบครั้งแรก และเมนูใน Google Sheet
 */

/** ปิดเสียงกล่องข้อความชั่วคราว ตอนตัวติดตั้งรวบยอดเรียกหลายขั้นตอนต่อกัน */
var QUIET_ = false;

function alert_(msg) {
  if (QUIET_) { console.log(msg); return msg; }
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { console.log(msg); }
  return msg;
}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('🏢 ' + APP.NAME)
    .addItem('🚀 ติดตั้งทั้งหมดในคลิกเดียว', 'START_HERE')
    .addSeparator()
    .addItem('⚙️ ติดตั้งระบบ (สร้างชีตทั้งหมด)', 'setupSystem')
    .addItem('🌱 นำเข้าข้อมูลเดิม (Seed)', 'seedHistoricalData')
    .addSeparator()
    .addItem('🔔 ส่งสรุปแจ้งเตือนตอนนี้', 'sendDigestNow')
    .addItem('⏰ ตั้งแจ้งเตือนอัตโนมัติรายสัปดาห์', 'installWeeklyTrigger')
    .addSeparator()
    .addItem('🔗 แสดงลิงก์เข้าใช้งาน', 'showWebAppUrl')
    .addItem('🔁 ออกลิงก์แชร์ใหม่ (ยกเลิกลิงก์เดิม)', 'rotateShareLink')
    .addItem('🔑 แสดงเฉพาะกุญแจ (เอาไปต่อท้าย URL เอง)', 'showKeysOnly')
    .addSeparator()
    .addItem('🩺 ซ่อมข้อมูลที่คอลัมน์เลื่อน', 'REPAIR')
    .addSeparator()
    .addItem('🔐 ตั้งรหัสผ่านผู้ดูแลใหม่', 'resetAdminPassword')
    .addSeparator()
    .addItem('💾 สำรองข้อมูลลง Drive ตอนนี้', 'backupNow')
    .addItem('🗓️ ตั้งสำรองข้อมูลอัตโนมัติทุกวัน', 'installBackupTrigger')
    .addToUi();
}

/**
 * สร้างชีตทั้งหมด + ทะเบียนห้อง 24 ห้อง + โฟลเดอร์ Drive
 * เรียกซ้ำได้ ไม่ลบข้อมูลเดิม
 */
function setupSystem() {
  var ss = SpreadsheetApp.getActiveSpreadsheet() || getSpreadsheet_();
  props_().setProperty(PROP.SPREADSHEET_ID, ss.getId());

  // ต้องย้ายข้อมูลก่อนที่ ensureSheet_ จะไปแตะหัวตาราง ไม่งั้นคอลัมน์จะเลื่อน
  runMigrations_();

  var created = [];
  hostSheets_().forEach(function (name) {
    var existed = !!ss.getSheetByName(name);
    ensureSheet_(name);
    applyFormatting_(name);
    if (!existed) created.push(name);
  });

  seedRooms_();
  seedSettings_();
  ensureTokens_();
  ensureFirstAdmin_();     // ต้องมีผู้ดูแลอย่างน้อยหนึ่งคนเสมอ ไม่งั้นไม่มีใครเข้าระบบได้
  ensureDriveFolders_();

  var msg = 'ติดตั้งระบบเรียบร้อย\n\n' +
    'ชีตที่สร้างใหม่: ' + (created.length ? created.join(', ') : '(ไม่มี — มีครบอยู่แล้ว)') + '\n' +
    'ห้องทั้งหมด: ' + ROOMS.length + ' ห้อง\n' +
    'โฟลเดอร์ไฟล์แนบ: ' + (props_().getProperty(PROP.DRIVE_FOLDER_ID) || '-');
  return alert_(msg);
}

/** จัดรูปแบบคอลัมน์ (วันที่/เงิน) + ความกว้าง + dropdown */
function applyFormatting_(name) {
  var sh = ensureSheet_(name);
  var cols = SCHEMA[name];
  var maxRows = Math.max(sh.getMaxRows() - 1, 1);

  cols.forEach(function (c, i) {
    var col = i + 1;
    var range = sh.getRange(2, col, maxRows, 1);
    if (c.type === 'date') {
      range.setNumberFormat('yyyy-mm-dd');
      sh.setColumnWidth(col, 110);
    } else if (c.type === 'money') {
      range.setNumberFormat('#,##0.00');
      sh.setColumnWidth(col, 120);
    } else if (c.type === 'number') {
      range.setNumberFormat('#,##0');
      sh.setColumnWidth(col, 90);
    } else if (c.type === 'multiline' || c.type === 'files') {
      sh.setColumnWidth(col, 260);
      range.setWrap(true);
    } else {
      sh.setColumnWidth(col, 140);
    }

    if (c.type === 'select' && c.options && c.options.length && c.options.length <= 500) {
      var rule = SpreadsheetApp.newDataValidation()
        .requireValueInList(c.options, true)
        .setAllowInvalid(true)
        .build();
      range.setDataValidation(rule);
    }
  });
}

/** เติมห้อง 24 ห้องลงชีต Rooms (ไม่ทับของเดิม) */
function seedRooms_() {
  var existing = readRows_(SHEETS.ROOMS);
  var have = {};
  existing.forEach(function (r) { have[String(r.room)] = true; });

  var toAdd = [];
  FLOORS.forEach(function (f) {
    f.rooms.forEach(function (room) {
      if (have[room]) return;
      toAdd.push({
        room: room, floor: f.floor, status: 'มีผู้เช่า',
        tenant: '', phone: '', rent: null, moveIn: '', note: '', updatedAt: new Date()
      });
    });
  });
  bulkInsert_(SHEETS.ROOMS, toAdd);
  return toAdd.length;
}

function seedSettings_() {
  var existing = readRows_(SHEETS.SETTINGS);
  var have = {};
  existing.forEach(function (r) { have[String(r.key)] = true; });
  var toAdd = DEFAULT_SETTINGS.filter(function (s) { return !have[s.key]; });
  bulkInsert_(SHEETS.SETTINGS, toAdd);
  return toAdd.length;
}

/** เขียนค่าลงชีต Settings (สร้างแถวใหม่ถ้ายังไม่มีคีย์นั้น) */
function setSetting_(key, value) {
  var sh = ensureSheet_(SHEETS.SETTINGS);
  var rows = readRows_(SHEETS.SETTINGS);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].key) === String(key)) {
      sh.getRange(rows[i]._row, 3).setValue(serializeValue_(String(value), 'text'));   // ใส่ ' กันรหัส 0 นำหน้าหาย/กลายเป็นสูตร
      syncNote_(SHEETS.SETTINGS, Object.assign({}, rows[i], { value: String(value) }));
      return value;
    }
  }
  var meta = settingMeta_(key);
  insertRow_(SHEETS.SETTINGS, { key: key, label: meta.label || key, value: String(value), note: meta.note || '' });
  return value;
}

function getSetting_(key, fallback) {
  var rows = readRows_(SHEETS.SETTINGS);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].key) === key) {
      var v = String(rows[i].value || '').trim();
      return v === '' ? fallback : v;
    }
  }
  return fallback;
}

function showWebAppUrl() {
  ensureTokens_();
  return alert_(linksMessage_());
}

/** ข้อความบอกลิงก์ — จัดการกรณีที่ยังหา URL จริงไม่เจอด้วย */
function linksMessage_() {
  var admin = getSetting_('admin_token', '');
  var view = getSetting_('view_token', '');
  var url = webAppUrl_();

  if (url && !isTestUrl_(url)) {
    return '━━━━━━━━━━━━━━━━━━━━━━\n' +
      '🔗 ลิงก์เข้าใช้งาน (ใช้ลิงก์นี้เป็นหลัก — ส่งให้ทุกคนได้)\n' + url + '\n' +
      '   เข้าด้วยชื่อผู้ใช้และรหัสผ่าน แล้วตั้ง PIN 6 หลักไว้ใช้ครั้งต่อไป\n\n' +
      '🆘 ลิงก์กู้ระบบ (ใช้ตอนลืมรหัสผ่านจนเข้าไม่ได้ — ห้ามส่งต่อ)\n' + url + '?key=' + admin + '\n\n' +
      '👀 ลิงก์ดูอย่างเดียวแบบไม่ต้องล็อกอิน\n' + url + '?key=' + view + '\n' +
      '   ใช้ได้ต่อเมื่อเปิดสวิตช์ "เปิดลิงก์แชร์แบบไม่ต้องล็อกอิน" ในหน้าตั้งค่า\n' +
      '━━━━━━━━━━━━━━━━━━━━━━\n\n' +
      'เปิดในมือถือแล้วกด "เพิ่มลงหน้าจอโฮม" เพื่อใช้เหมือนแอป';
  }

  return 'ยังหาลิงก์จริงไม่เจอ (ที่เห็นตอนนี้ลงท้ายด้วย /dev ซึ่งเป็นลิงก์ทดสอบ\n' +
    'เปิดได้เฉพาะบัญชีคุณ และแชร์ให้คนอื่นไม่ได้)\n\n' +
    'เกิดได้ 2 กรณี — ทำตามนี้ได้เลยทั้งคู่:\n\n' +
    '① ถ้ายังไม่เคยกด Deploy\n' + deploySteps_() + '\n\n' +
    '② ถ้า Deploy ไปแล้ว (getUrl จะคืน /dev เสมอเมื่อรันจากหน้าแก้ไขโค้ด — เป็นเรื่องปกติ)\n' +
    '   กด Deploy → Manage deployments → คัดลอก "Web app URL" ที่ลงท้ายด้วย /exec\n\n' +
    '━━━━━━━━━━━━━━━━━━━━━━\n' +
    'ได้ URL มาแล้ว เอามาต่อท้ายด้วยกุญแจข้างล่างนี้:\n\n' +
    '🔑 ผู้ดูแล  ?key=' + admin + '\n' +
    '👀 แชร์     ?key=' + view + '\n\n' +
    'ตัวอย่าง\n' +
    'https://script.google.com/macros/s/AKfy..../exec?key=' + admin + '\n' +
    '━━━━━━━━━━━━━━━━━━━━━━\n\n' +
    '💡 ทางลัด: วาง Web app URL ลงในชีต Settings แถว webapp_url\n' +
    '   แล้วรันเมนูนี้อีกครั้ง ระบบจะประกอบลิงก์เต็มให้เอง\n' +
    '   (หรือแค่เปิดลิงก์ /exec สักครั้ง ระบบก็จะจำเอง)';
}

function deployMessage_() { return deploySteps_(); }

function deploySteps_() {
  return 'วิธี Deploy ให้ได้ลิงก์ที่แชร์ได้:\n' +
    '1. กด Deploy (มุมขวาบน) → New deployment\n' +
    '2. กดเฟือง ⚙️ ข้าง Select type → เลือก Web app\n' +
    '3. Execute as   = Me (อีเมลของคุณ)\n' +
    '4. Who has access = Anyone   ← ไม่ใช่ "Anyone with Google account"\n' +
    '5. กด Deploy → กด Done จนหน้าต่างปิด';
}

function rotateShareLink() {
  var r = rotateViewToken_();
  return alert_('ออกลิงก์แชร์ชุดใหม่แล้ว — ลิงก์เดิมใช้ไม่ได้อีกต่อไป\n\n' + r.url);
}


/* ------------------------------------------------------------------ */
/*  ตัวติดตั้งรวบยอด — รันฟังก์ชันเดียวจบ                                */
/* ------------------------------------------------------------------ */

/**
 * START_HERE — รันฟังก์ชันนี้ฟังก์ชันเดียวหลังวางโค้ดเสร็จ
 *
 * ทำให้ครบในรอบเดียว:
 *   1. สร้างชีต 11 แท็บ + ทะเบียน 24 ห้อง + โฟลเดอร์ไฟล์แนบใน Drive
 *   2. นำเข้าข้อมูลเดิมทั้งหมด (ข้ามให้เองถ้าชีตมีข้อมูลอยู่แล้ว)
 *   3. สุ่มกุญแจผู้ดูแลกับกุญแจแชร์
 *   4. ตั้งสำรองข้อมูลลง Drive อัตโนมัติทุกวัน
 *   5. ตั้งแจ้งเตือนสรุปงานเข้าอีเมลทุกวันจันทร์
 *   6. บอกลิงก์เข้าใช้งาน (ถ้า deploy แล้ว) หรือบอกว่าต้องทำอะไรต่อ
 *
 * รันซ้ำได้ ไม่ทำข้อมูลซ้ำและไม่สร้าง trigger ซ้ำ
 */
function START_HERE() {
  var log = [];
  var wasQuiet = QUIET_;
  QUIET_ = true;

  try {
    setupSystem();
    log.push('✅ สร้างชีต 11 แท็บ · ทะเบียน 24 ห้อง · โฟลเดอร์ไฟล์แนบ');

    var before = readRows_(SHEETS.PURCHASES).length;
    seedHistoricalData();
    var after = readRows_(SHEETS.PURCHASES).length;
    log.push(after > before
      ? '✅ นำเข้าข้อมูลเดิมครบทุกโมดูล'
      : '✅ ข้อมูลเดิมมีอยู่แล้ว (' + after + ' รายการซื้อ) — ข้ามการนำเข้า');

    log.push('✅ ออกกุญแจผู้ดูแลและกุญแจแชร์แล้ว');
    log.push('✅ เปิดระบบล็อกอิน · ตั้งค่า · อ่านข้อความจากรูป');

    try { installBackupTrigger(); log.push('✅ สำรองข้อมูลลง Drive อัตโนมัติ ทุกวันตี 2'); }
    catch (e) { log.push('⚠️ ตั้งสำรองอัตโนมัติไม่ได้: ' + e.message); }

    try { installWeeklyTrigger(); log.push('✅ แจ้งเตือนสรุปงานเข้าอีเมล ทุกวันจันทร์ 08:00'); }
    catch (e) { log.push('⚠️ ตั้งแจ้งเตือนอีเมลไม่ได้: ' + e.message); }
  } finally {
    QUIET_ = wasQuiet;
  }

  return alert_('The M Corner AP — ติดตั้งเรียบร้อย\n\n' + log.join('\n') + '\n\n' +
    firstAdminMessage_() + linksMessage_());
}

/**
 * รหัสผ่านของผู้ดูแลคนแรก — แสดงครั้งเดียวแล้วลบออกจากที่เก็บชั่วคราวทันที
 * ตัวรหัสผ่านจริงถูกเก็บแบบเข้ารหัสในชีต Users อ่านย้อนกลับไม่ได้
 * ถ้าพลาดไม่ได้จด ให้ใช้เมนู "ตั้งรหัสผ่านผู้ดูแลใหม่"
 */
function firstAdminMessage_() {
  var pw = props_().getProperty('FIRST_ADMIN_PASSWORD');
  if (!pw) return '';
  props_().deleteProperty('FIRST_ADMIN_PASSWORD');
  return '━━━━━━━━━━━━━━━━━━━━━━\n' +
    '👤 บัญชีผู้ดูแลคนแรก (จดไว้ก่อนปิดหน้าต่างนี้)\n\n' +
    '   ชื่อผู้ใช้  admin\n' +
    '   รหัสผ่าน  ' + pw + '\n\n' +
    'ระบบจะให้เปลี่ยนรหัสผ่านทันทีที่ล็อกอินครั้งแรก\n' +
    'ข้อความนี้แสดงครั้งเดียว — ถ้าพลาด ใช้เมนู 🔐 ตั้งรหัสผ่านผู้ดูแลใหม่\n' +
    '━━━━━━━━━━━━━━━━━━━━━━\n\n';
}

/**
 * ตั้งรหัสผ่านผู้ดูแลใหม่ เมื่อเข้าระบบไม่ได้จริง ๆ
 * เรียกจากเมนูในชีตเท่านั้น (คนเรียกต้องเปิดชีตได้อยู่แล้ว)
 */
function resetAdminPassword() {
  var u = findUser_('admin');
  if (!u) {
    var made = ensureFirstAdmin_();
    return alert_('สร้างบัญชี admin ใหม่แล้ว\n\nชื่อผู้ใช้  admin\nรหัสผ่าน  ' + made.password);
  }
  var pw = randomToken_(12);
  var salt = randomToken_(16);
  updateRow_(SHEETS.USERS, u._row, Object.assign({}, u, {
    passSalt: salt, passHash: hashSecret_(pw, salt),
    mustChange: true, status: 'ใช้งาน', failCount: 0, lockUntil: '', updatedAt: new Date()
  }));
  revokeAllSessions_('admin');
  logActivity_('ตั้งรหัสผ่านผู้ดูแลใหม่จากเมนูชีต', 'admin', '');
  return alert_('ตั้งรหัสผ่านใหม่ให้บัญชี admin แล้ว\n\n' +
    '   ชื่อผู้ใช้  admin\n   รหัสผ่าน  ' + pw + '\n\n' +
    'อุปกรณ์ที่เคยตั้ง PIN และหน้าที่ล็อกอินค้างไว้ ถูกให้ออกจากระบบทั้งหมดแล้ว\n' +
    'ระบบจะให้เปลี่ยนรหัสผ่านทันทีที่ล็อกอิน');
}

/** ชื่อไทยของ START_HERE เผื่อหาในรายการฟังก์ชันง่ายขึ้น */
function ติดตั้งทั้งหมด() { return START_HERE(); }


/** แสดงแค่กุญแจ ไว้ใช้ตอนมี Web app URL อยู่ในมือแล้ว */
function showKeysOnly() {
  ensureTokens_();
  return alert_(
    'กุญแจของระบบ — เอาไปต่อท้าย Web app URL ที่ลงท้ายด้วย /exec\n\n' +
    '🔑 ผู้ดูแล (แก้ไขได้)\n?key=' + getSetting_('admin_token', '') + '\n\n' +
    '👀 แชร์ (ดูอย่างเดียว)\n?key=' + getSetting_('view_token', '') + '\n\n' +
    'หา Web app URL ได้ที่  Deploy → Manage deployments');
}


/* ══════════════════════════════════════════════════════════════
   Users.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * Users.gs — บัญชีผู้ใช้ รหัสผ่าน การเข้าใช้งาน และ PIN
 *
 * แนวคิด
 *   1. ล็อกอินด้วยชื่อผู้ใช้ + รหัสผ่าน → ได้ "รหัสอ้างอิงการเข้าใช้งาน" (session)
 *      เก็บไว้ในเครื่อง แล้วแนบไปกับทุกคำสั่ง
 *   2. ตั้ง PIN 6 หลักบนเครื่องที่ใช้ประจำได้ → ได้ "รหัสอุปกรณ์" (device token)
 *      คราวหน้าใส่แค่ PIN ก็เข้าได้ ไม่ต้องพิมพ์รหัสผ่านยาว ๆ
 *   3. PIN ใช้เดี่ยว ๆ ไม่ได้ ต้องคู่กับรหัสอุปกรณ์ที่อยู่ในเครื่องนั้นเท่านั้น
 *      ใส่ผิดครบโควตาเมื่อไหร่ รหัสอุปกรณ์ถูกยกเลิก ต้องกลับไปใช้รหัสผ่าน
 *
 * เรื่องที่ต้องรู้ตามตรง
 *   Apps Script ไม่มี bcrypt/argon2 ให้ใช้ จึงใช้ SHA-256 วนซ้ำหลายพันรอบ
 *   พร้อมค่าสุ่มประจำผู้ใช้ (salt) ซึ่งแข็งแรงพอสำหรับระบบภายในขนาดนี้
 *   แต่ไม่เท่า bcrypt — อย่าใช้รหัสผ่านซ้ำกับบัญชีสำคัญอื่น
 */

var HASH_ROUNDS = 2000;

/* ------------------------------------------------------------------ */
/*  การเข้ารหัส                                                        */
/* ------------------------------------------------------------------ */

function randomToken_(len) {
  return randomString_('ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789', len || 32);
}

function sha256_(text) {
  return Utilities.base64Encode(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text), Utilities.Charset.UTF_8));
}

/** SHA-256 วนซ้ำพร้อม salt — ใช้ทั้งกับรหัสผ่านและ PIN */
function hashSecret_(secret, salt, rounds) {
  rounds = rounds || HASH_ROUNDS;
  var out = String(salt) + '|' + String(secret);
  for (var i = 0; i < rounds; i++) out = sha256_(out + '|' + i);
  return out;
}

/** เทียบสองสตริงโดยใช้เวลาเท่ากันเสมอ ไม่ให้เดาได้จากเวลาที่ใช้ */
function safeEqual_(a, b) {
  a = String(a || ''); b = String(b || '');
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/* ------------------------------------------------------------------ */
/*  ผู้ใช้                                                             */
/* ------------------------------------------------------------------ */

/** ค่าที่ถือว่า "ใช่" — dropdown ในหน้าเว็บส่งมาเป็นข้อความ ไม่ใช่ boolean */
function truthy_(v) {
  if (v === true) return true;
  var s = String(v == null ? '' : v).trim().toLowerCase();
  return s === 'true' || s === 'ใช่' || s === '1' || s === 'yes';
}

function normUsername_(u) {
  return String(u || '').trim().toLowerCase();
}

function findUser_(username) {
  var u = normUsername_(username);
  if (!u) return null;
  var rows = readRows_(SHEETS.USERS);
  for (var i = 0; i < rows.length; i++) {
    if (normUsername_(rows[i].username) === u) return rows[i];
  }
  return null;
}

function listUsers_() {
  return readRows_(SHEETS.USERS).map(function (u) {
    return {
      username: u.username, name: u.name, role: u.role, status: u.status,
      mustChange: truthy_(u.mustChange),
      lastLogin: u.lastLogin, note: u.note,
      locked: isLocked_(u),
      devices: countDevices_(u.username)
    };
  });
}

function isLocked_(user) {
  var until = String(user.lockUntil || '').trim();
  if (!until) return false;
  return new Date(until).getTime() > Date.now();
}

function countDevices_(username) {
  return readRows_(SHEETS.SESSIONS).filter(function (s) {
    return s.kind === 'อุปกรณ์' && normUsername_(s.username) === normUsername_(username) && !isExpired_(s);
  }).length;
}

/**
 * สร้าง/แก้ไขผู้ใช้ — ผู้ดูแลเท่านั้น
 * ใส่ password ว่างไว้ = ไม่เปลี่ยนรหัสผ่านเดิม
 */
function saveUser_(obj, actingRole) {
  if (actingRole !== 'ผู้ดูแล') throw new Error('เฉพาะผู้ดูแลเท่านั้นที่จัดการผู้ใช้ได้');

  var username = normUsername_(obj.username);
  if (!/^[a-z0-9_.-]{3,24}$/.test(username)) {
    throw new Error('ชื่อผู้ใช้ต้องเป็น a-z 0-9 _ . - ยาว 3–24 ตัว');
  }
  if (ROLES.indexOf(obj.role) < 0) throw new Error('บทบาทไม่ถูกต้อง');

  var existing = findUser_(username);
  var pwd = String(obj.password || '');
  if (!existing && pwd.length < 8) throw new Error('รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร');
  if (pwd && pwd.length < 8) throw new Error('รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร');

  var salt = existing ? existing.passSalt : randomToken_(16);
  var hash = existing ? existing.passHash : '';
  if (pwd) { salt = randomToken_(16); hash = hashSecret_(pwd, salt); }

  var rec = {
    username: username,
    name: obj.name || username,
    role: obj.role,
    passHash: hash, passSalt: salt,
    status: obj.status || 'ใช้งาน',
    mustChange: truthy_(obj.mustChange),
    failCount: 0, lockUntil: '',
    lastLogin: existing ? existing.lastLogin : '',
    note: obj.note || '',
    updatedAt: new Date()
  };

  if (existing) {
    // กันไม่ให้เหลือผู้ดูแลศูนย์คน
    if (existing.role === 'ผู้ดูแล' && rec.role !== 'ผู้ดูแล' && countAdmins_() <= 1) {
      throw new Error('ต้องเหลือผู้ดูแลอย่างน้อย 1 คน');
    }
    if (existing.role === 'ผู้ดูแล' && rec.status === 'ระงับ' && countAdmins_() <= 1) {
      throw new Error('ระงับผู้ดูแลคนสุดท้ายไม่ได้');
    }
    logActivity_('แก้ไขผู้ใช้', username, rec.role + (pwd ? ' · เปลี่ยนรหัสผ่าน' : ''));
    return sanitizeUser_(updateRow_(SHEETS.USERS, existing._row, Object.assign({}, existing, rec)));
  }
  logActivity_('เพิ่มผู้ใช้', username, rec.role);
  return sanitizeUser_(insertRow_(SHEETS.USERS, rec));
}

function countAdmins_() {
  return readRows_(SHEETS.USERS).filter(function (u) {
    return u.role === 'ผู้ดูแล' && u.status !== 'ระงับ';
  }).length;
}

function sanitizeUser_(u) {
  return { username: u.username, name: u.name, role: u.role, status: u.status };
}

function deleteUser_(username, actingRole, actingUsername) {
  if (actingRole !== 'ผู้ดูแล') throw new Error('เฉพาะผู้ดูแลเท่านั้นที่จัดการผู้ใช้ได้');
  var u = findUser_(username);
  if (!u) throw new Error('ไม่พบผู้ใช้: ' + username);
  if (normUsername_(username) === normUsername_(actingUsername)) throw new Error('ลบบัญชีตัวเองไม่ได้');
  if (u.role === 'ผู้ดูแล' && countAdmins_() <= 1) throw new Error('ต้องเหลือผู้ดูแลอย่างน้อย 1 คน');

  revokeAllSessions_(username);
  deleteRow_(SHEETS.USERS, u._row, u);
  logActivity_('ลบผู้ใช้', username, '');
  return true;
}

/* ------------------------------------------------------------------ */
/*  การเข้าใช้งาน                                                      */
/* ------------------------------------------------------------------ */

function isExpired_(s) {
  var e = String(s.expiresAt || '').trim();
  if (!e) return true;
  return new Date(e).getTime() <= Date.now();
}

function findSession_(token) {
  var t = String(token || '').trim();
  if (!t) return null;
  var rows = readRows_(SHEETS.SESSIONS);
  for (var i = 0; i < rows.length; i++) {
    if (safeEqual_(rows[i].token, t)) return rows[i];
  }
  return null;
}

function createSession_(username, kind, hours, extra) {
  var token = randomToken_(40);
  var rec = Object.assign({
    token: token, username: normUsername_(username), kind: kind,
    pinHash: '', pinSalt: '', failCount: 0, device: '',
    expiresAt: new Date(Date.now() + hours * 3600000).toISOString(),
    createdAt: new Date().toISOString(),
    lastSeen: new Date().toISOString()
  }, extra || {});
  insertRow_(SHEETS.SESSIONS, rec);
  return token;
}

function revokeSession_(token) {
  var s = findSession_(token);
  if (s) deleteRow_(SHEETS.SESSIONS, s._row, s);
  return true;
}

/**
 * ออกจากระบบทุกเครื่องของผู้ใช้ (รวมอุปกรณ์ที่ตั้ง PIN ไว้)
 * @param {string[]=} keepTokens รหัสที่ไม่ต้องลบ — เช่น เครื่องที่กำลังเปลี่ยนรหัสผ่านอยู่ และ PIN ของเครื่องนั้น
 * @return {number} จำนวนที่ลบ
 */
function revokeAllSessions_(username, keepTokens) {
  var u = normUsername_(username);
  var keep = (keepTokens || []).map(String).filter(String);
  var rows = readRows_(SHEETS.SESSIONS);
  var n = 0;
  for (var i = rows.length - 1; i >= 0; i--) {
    if (normUsername_(rows[i].username) !== u) continue;
    if (keep.some(function (t) { return safeEqual_(rows[i].token, t); })) continue;
    deleteRow_(SHEETS.SESSIONS, rows[i]._row, rows[i]); n++;
  }
  // อีกระบบ (Cloudflare ⇄ Apps Script) มีการเข้าใช้งานแยกของตัวเอง ต้องให้ออกจากระบบที่นั่นด้วย
  // เครื่องที่ยกเว้นไว้ (keepTokens) อยู่ฝั่งนี้เท่านั้น ฝั่งโน้นออกทั้งหมด
  syncNoteRevoke_(username, false);
  return n;
}

/** ลบรายการที่หมดอายุทิ้ง ไม่ให้ชีตบวม */
function purgeSessions_() {
  var rows = readRows_(SHEETS.SESSIONS);
  var removed = 0;
  for (var i = rows.length - 1; i >= 0; i--) {
    if (isExpired_(rows[i])) { deleteRow_(SHEETS.SESSIONS, rows[i]._row, rows[i]); removed++; }
  }
  return removed;
}

/** ล็อกอินด้วยรหัสผ่าน */
function login_(username, password) {
  var u = findUser_(username);
  var fail = 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง';
  if (!u) { hashSecret_('x', 'y', 50); throw new Error(fail); }   // หน่วงเท่ากันไม่ให้เดาว่ามีชื่อนี้ไหม
  if (u.status === 'ระงับ') throw new Error('บัญชีนี้ถูกระงับการใช้งาน');
  if (isLocked_(u)) {
    var mins = Math.ceil((new Date(u.lockUntil).getTime() - Date.now()) / 60000);
    throw new Error('ใส่รหัสผิดหลายครั้ง กรุณารออีก ' + mins + ' นาที');
  }

  if (!safeEqual_(hashSecret_(password, u.passSalt), u.passHash)) {
    var maxFail = Number(getSetting_('login_max_fail', 5)) || 5;
    var lockMin = Number(getSetting_('login_lock_minutes', 15)) || 15;
    var n = (toNumber_(u.failCount) || 0) + 1;
    var patch = { failCount: n };
    if (n >= maxFail) {
      patch.failCount = 0;
      patch.lockUntil = new Date(Date.now() + lockMin * 60000).toISOString();
    }
    updateRow_(SHEETS.USERS, u._row, Object.assign({}, u, patch));
    logActivity_('ล็อกอินไม่สำเร็จ', u.username, 'ครั้งที่ ' + n);
    throw new Error(fail);
  }

  purgeSessions_();
  var hours = Number(getSetting_('session_hours', 12)) || 12;
  var token = createSession_(u.username, 'เข้าใช้งาน', hours);
  updateRow_(SHEETS.USERS, u._row, Object.assign({}, u, {
    failCount: 0, lockUntil: '', lastLogin: new Date().toISOString()
  }));
  logActivity_('ล็อกอิน', u.username, u.role);

  return {
    session: token,
    user: { username: u.username, name: u.name, role: u.role },
    mustChange: truthy_(u.mustChange)
  };
}

/** เปลี่ยนรหัสผ่านของตัวเอง */
function changePassword_(username, oldPassword, newPassword) {
  var u = findUser_(username);
  if (!u) throw new Error('ไม่พบผู้ใช้');
  if (!safeEqual_(hashSecret_(oldPassword, u.passSalt), u.passHash)) {
    throw new Error('รหัสผ่านเดิมไม่ถูกต้อง');
  }
  if (String(newPassword || '').length < 8) throw new Error('รหัสผ่านใหม่ต้องยาวอย่างน้อย 8 ตัวอักษร');

  var salt = randomToken_(16);
  updateRow_(SHEETS.USERS, u._row, Object.assign({}, u, {
    passSalt: salt, passHash: hashSecret_(newPassword, salt), mustChange: false, updatedAt: new Date()
  }));
  logActivity_('เปลี่ยนรหัสผ่าน', u.username, '');
  return true;
}

/* ------------------------------------------------------------------ */
/*  PIN ประจำอุปกรณ์                                                   */
/* ------------------------------------------------------------------ */

/** ตั้ง PIN บนอุปกรณ์นี้ — ต้องล็อกอินอยู่แล้ว */
function setPin_(sessionToken, pin, deviceName) {
  if (!/^\d{6}$/.test(String(pin || ''))) throw new Error('PIN ต้องเป็นตัวเลข 6 หลัก');
  if (/^(\d)\1{5}$/.test(pin) || pin === '123456' || pin === '654321') {
    throw new Error('PIN นี้เดาง่ายเกินไป กรุณาเลือกใหม่');
  }
  var s = findSession_(sessionToken);
  if (!s || isExpired_(s)) throw new Error('กรุณาล็อกอินใหม่ก่อนตั้ง PIN');

  var days = Number(getSetting_('device_days', 90)) || 90;
  var salt = randomToken_(16);
  var token = createSession_(s.username, 'อุปกรณ์', days * 24, {
    pinHash: hashSecret_(pin, salt), pinSalt: salt,
    device: String(deviceName || '').slice(0, 80)
  });
  logActivity_('ตั้ง PIN บนอุปกรณ์', s.username, deviceName || '');
  return { device: token };
}

/** ปลดล็อกด้วย PIN — ต้องมีรหัสอุปกรณ์คู่กันเสมอ */
function unlockWithPin_(deviceToken, pin) {
  var d = findSession_(deviceToken);
  if (!d || d.kind !== 'อุปกรณ์') throw new Error('อุปกรณ์นี้ยังไม่ได้ตั้ง PIN — กรุณาล็อกอินด้วยรหัสผ่าน');
  if (isExpired_(d)) { deleteRow_(SHEETS.SESSIONS, d._row, d); throw new Error('ครบกำหนดยืนยันตัวตนใหม่ — กรุณาล็อกอินด้วยรหัสผ่าน'); }

  var u = findUser_(d.username);
  if (!u || u.status === 'ระงับ') { deleteRow_(SHEETS.SESSIONS, d._row, d); throw new Error('บัญชีนี้ใช้งานไม่ได้แล้ว'); }

  if (!safeEqual_(hashSecret_(pin, d.pinSalt), d.pinHash)) {
    var n = (toNumber_(d.failCount) || 0) + 1;
    if (n >= 5) {
      deleteRow_(SHEETS.SESSIONS, d._row, d);
      logActivity_('PIN ผิดครบโควตา ยกเลิกอุปกรณ์', d.username, '');
      throw new Error('ใส่ PIN ผิด 5 ครั้ง ยกเลิก PIN บนเครื่องนี้แล้ว — กรุณาล็อกอินด้วยรหัสผ่าน');
    }
    updateRow_(SHEETS.SESSIONS, d._row, Object.assign({}, d, { failCount: n }));
    throw new Error('PIN ไม่ถูกต้อง เหลืออีก ' + (5 - n) + ' ครั้ง');
  }

  updateRow_(SHEETS.SESSIONS, d._row, Object.assign({}, d, {
    failCount: 0, lastSeen: new Date().toISOString()
  }));
  var hours = Number(getSetting_('session_hours', 12)) || 12;
  var token = createSession_(u.username, 'เข้าใช้งาน', hours);
  logActivity_('ปลดล็อกด้วย PIN', u.username, d.device || '');

  return { session: token, user: { username: u.username, name: u.name, role: u.role } };
}

/** รายชื่ออุปกรณ์ที่ตั้ง PIN ไว้ของผู้ใช้คนหนึ่ง (ไม่คืนค่า PIN ออกไป) */
function listDevices_(username) {
  var u = normUsername_(username);
  return readRows_(SHEETS.SESSIONS).filter(function (r) {
    return r.kind === 'อุปกรณ์' && normUsername_(r.username) === u && !isExpired_(r);
  }).map(function (r) {
    return {
      device: r.device || 'อุปกรณ์ไม่ระบุชื่อ',
      createdAt: r.createdAt,
      lastSeen: r.lastSeen,
      expiresAt: r.expiresAt
    };
  });
}

function forgetDevice_(deviceToken) {
  var d = findSession_(deviceToken);
  if (d) { deleteRow_(SHEETS.SESSIONS, d._row, d); logActivity_('ยกเลิก PIN บนอุปกรณ์', d.username, d.device || ''); }
  return true;
}

/** ยกเลิกอุปกรณ์ทั้งหมดของผู้ใช้ (เช่นทำเครื่องหาย) */
function forgetAllDevices_(username) {
  var u = normUsername_(username);
  var rows = readRows_(SHEETS.SESSIONS);
  var n = 0;
  for (var i = rows.length - 1; i >= 0; i--) {
    if (rows[i].kind === 'อุปกรณ์' && normUsername_(rows[i].username) === u) {
      deleteRow_(SHEETS.SESSIONS, rows[i]._row, rows[i]); n++;
    }
  }
  logActivity_('ยกเลิกอุปกรณ์ทั้งหมด', username, n + ' เครื่อง');
  syncNoteRevoke_(username, true);   // ยกเลิก PIN ในอีกระบบด้วย
  return n;
}

/* ------------------------------------------------------------------ */
/*  ตรวจสิทธิ์จาก session                                              */
/* ------------------------------------------------------------------ */

/** คืนข้อมูลผู้ใช้จากรหัสอ้างอิง หรือ null ถ้าใช้ไม่ได้ */
function sessionUser_(token) {
  var s = findSession_(token);
  if (!s || s.kind !== 'เข้าใช้งาน' || isExpired_(s)) return null;
  var u = findUser_(s.username);
  if (!u || u.status === 'ระงับ') return null;
  return { username: u.username, name: u.name, role: u.role, _row: s._row };
}

/** สร้างผู้ดูแลคนแรกตอนติดตั้ง คืนรหัสผ่านที่สุ่มให้ (แสดงครั้งเดียว) */
function ensureFirstAdmin_() {
  if (readRows_(SHEETS.USERS).length) return null;
  var password = randomToken_(12);
  var salt = randomToken_(16);
  insertRow_(SHEETS.USERS, {
    username: 'admin', name: 'ผู้ดูแลระบบ', role: 'ผู้ดูแล',
    passHash: hashSecret_(password, salt), passSalt: salt,
    status: 'ใช้งาน', mustChange: true, failCount: 0, lockUntil: '',
    lastLogin: '', note: 'บัญชีแรกที่ระบบสร้างให้ตอนติดตั้ง', updatedAt: new Date()
  });
  // เก็บไว้ให้ START_HERE แสดงครั้งเดียวแล้วลบทิ้ง ไม่เขียนลงชีต
  props_().setProperty('FIRST_ADMIN_PASSWORD', password);
  logActivity_('สร้างผู้ดูแลคนแรก', 'admin', '');
  return { username: 'admin', password: password };
}


/* ══════════════════════════════════════════════════════════════
   Auth.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * Auth.gs — ใครเข้าได้ และทำอะไรได้บ้าง
 *
 * ทางเข้าระบบมี 3 ทาง เรียงตามลำดับที่ตรวจ
 *   1. บัญชีผู้ใช้  — ล็อกอินด้วยรหัสผ่านหรือ PIN แล้วได้รหัสอ้างอิง (แนะนำให้ใช้ทางนี้)
 *   2. ลิงก์แชร์    — เปิด/ปิดได้ในหน้าตั้งค่า ใครมีลิงก์ก็ดูได้อย่างเดียว ไม่ต้องล็อกอิน
 *   3. กุญแจกู้ระบบ — ลิงก์ ?key=<admin_token> เก็บไว้เผื่อลืมรหัสผ่านจนเข้าไม่ได้
 *
 * ⚠️ การกันสิทธิ์ทำที่ฝั่งเซิร์ฟเวอร์ในฟังก์ชัน api() ก่อนทำงานทุกครั้ง
 *    ไม่ใช่แค่ซ่อนปุ่มในหน้าเว็บ
 */

var ROLE = { ADMIN: 'ผู้ดูแล', EDITOR: 'แก้ไขได้', VIEWER: 'ดูอย่างเดียว', NONE: 'none' };

/** คำสั่งที่เปิดให้เรียกได้โดยยังไม่ได้ล็อกอิน */
var PUBLIC_ACTIONS = /^auth\.(login|unlock|me|ping)$/;

/**
 * คำสั่งที่เปลี่ยนแปลงข้อมูลหรือใช้พื้นที่ของเจ้าของ — ต้องเป็นผู้ดูแลหรือแก้ไขได้
 * รวม upload/trash ด้วย เพราะเป็นการเขียนและลบไฟล์ใน Google Drive ของเจ้าของ
 * และ ocr.read ที่สร้างไฟล์ชั่วคราวใน Drive ทุกครั้งที่เรียก
 */
var MUTATING_ACTIONS = /^ocr\.read$|\.(save|delete|savePayment|deletePayment|bulkBook|import|send|rotateToken|backupNow|upload|trash|toggle|setStatus|setCooling|reconcile|saveDraft|issue|markSent|record|confirm|reject|cancel|edit|setLate|applyDocSeeds|applyRoom|renew|addCo|end|remove|migrateApply|syncRoom|setDefault|saveRoomText|resetRoomText|setTemplate|openLogged|deduct|refund)$/;

/**
 * คำสั่งที่เฉพาะผู้ดูแลเท่านั้น
 * backup.* ทั้งหมดอยู่ในนี้เพราะไฟล์สำรองมีข้อมูลบัญชีผู้ใช้ติดไปด้วย
 */
var ADMIN_ONLY_ACTIONS = /^(user\.|share\.|billInv\.cancel|billPay\.cancel|movein\.(confirm|cancel)|moveout\.|transfer\.|booking\.(cancel|settle)|billReport\.|horga\.|tenancy\.(end|remove|migrate|syncRoom)|contractTpl\.(save|remove|setDefault)|tenantDoc\.|signLink\.|contract\.(saveRoomText|resetRoomText|setTemplate)|settings\.save|backup\.|sync\.|auth\.forgetAllDevices)/;

/** ระดับสิทธิ์ ยิ่งมากยิ่งทำได้เยอะ */
function roleRank_(role) {
  if (role === ROLE.ADMIN) return 3;
  if (role === ROLE.EDITOR) return 2;
  if (role === ROLE.VIEWER) return 1;
  return 0;
}

/**
 * หาว่าคำสั่งนี้ถูกเรียกโดยใคร
 * @return {{role:string, username:string, name:string, via:string}}
 */
function resolveActor_(payload) {
  payload = payload || {};

  var u = sessionUser_(payload._session);
  if (u) return { role: u.role, username: u.username, name: u.name, via: 'บัญชีผู้ใช้' };

  var key = String(payload._key || '').trim();
  if (key) {
    if (safeEqual_(key, getSetting_('admin_token', ''))) {
      return { role: ROLE.ADMIN, username: '', name: 'กุญแจกู้ระบบ', via: 'กุญแจกู้ระบบ' };
    }
    if (shareLinkEnabled_() && safeEqual_(key, getSetting_('view_token', ''))) {
      return { role: ROLE.VIEWER, username: '', name: 'ผู้ชมผ่านลิงก์แชร์', via: 'ลิงก์แชร์' };
    }
  }

  // เจ้าของชีตเข้าได้เสมอ เผื่อกรณีเข้าไม่ได้จริง ๆ
  var email = String(currentUserEmail_() || '').toLowerCase();
  if (email && email === String(ownerEmail_() || '').toLowerCase()) {
    return { role: ROLE.ADMIN, username: '', name: 'เจ้าของชีต', via: 'บัญชี Google เจ้าของชีต' };
  }

  return { role: ROLE.NONE, username: '', name: '', via: '' };
}

function shareLinkEnabled_() {
  return String(getSetting_('share_link_enabled', 'ปิด')).trim().indexOf('เปิด') === 0;
}

var REQUEST_ACTOR_ = null;

function requireRole_(action, payloadOrKey) {
  var payload = (payloadOrKey && typeof payloadOrKey === 'object') ? payloadOrKey : { _key: payloadOrKey };
  if (PUBLIC_ACTIONS.test(action)) return ROLE.NONE;

  var actor = resolveActor_(payload);
  REQUEST_ACTOR_ = actor;      // คำสั่งที่ต้องรู้ว่าใครเรียก ใช้ตัวนี้ได้เลย ไม่ต้องอ่านชีตการเข้าใช้งานซ้ำ
  if (actor.role === ROLE.NONE) throw new Error('กรุณาเข้าสู่ระบบก่อนใช้งาน');

  if (ADMIN_ONLY_ACTIONS.test(action) && actor.role !== ROLE.ADMIN) {
    throw new Error('เฉพาะผู้ดูแลเท่านั้นที่ทำรายการนี้ได้');
  }
  if (MUTATING_ACTIONS.test(action) && roleRank_(actor.role) < roleRank_(ROLE.EDITOR)) {
    throw new Error('บัญชีนี้เปิดดูได้อย่างเดียว จึงแก้ไขข้อมูลไม่ได้');
  }
  return actor.role;
}

/** ใช้ในหน้าเว็บ เพื่อรู้ว่ากำลังเปิดด้วยสิทธิ์อะไร */
function whoAmI(payload) {
  var actor = resolveActor_(payload && typeof payload === 'object' ? payload : { _key: payload });
  return {
    role: actor.role,
    canEdit: roleRank_(actor.role) >= roleRank_(ROLE.EDITOR),
    isAdmin: actor.role === ROLE.ADMIN,
    signedIn: actor.role !== ROLE.NONE,
    username: actor.username,
    name: actor.name || (actor.role === ROLE.NONE ? '' : actor.role),
    via: actor.via,
    label: actor.role === ROLE.NONE ? 'ยังไม่ได้เข้าสู่ระบบ' : actor.role
  };
}

function ownerEmail_() {
  try {
    var o = getSpreadsheet_().getOwner();
    if (o) return o.getEmail();
  } catch (e) { /* ชีตใน Shared Drive ไม่มีเจ้าของรายบุคคล */ }
  try { return Session.getEffectiveUser().getEmail(); } catch (e2) { return ''; }
}

/** สุ่มกุญแจใหม่ (ตัวอักษรที่อ่านง่าย ไม่มี 0/O/1/l ปนกัน) */
function newToken_(len) {
  return randomString_('ABCDEFGHJKLMNPQRSTUVWXYZ23456789abcdefghijkmnpqrstuvwxyz', len || 22);
}

/** สร้างกุญแจตอนติดตั้ง ถ้ายังไม่มี */
function ensureTokens_() {
  var made = [];
  [['admin_token', 26], ['view_token', 22]].forEach(function (pair) {
    if (!getSetting_(pair[0], '')) {
      setSetting_(pair[0], newToken_(pair[1]));
      made.push(pair[0]);
    }
  });
  return made;
}

/** ออกกุญแจแชร์ชุดใหม่ — ลิงก์แชร์เดิมจะใช้ไม่ได้ทันที */
function rotateViewToken_() {
  var t = newToken_(22);
  setSetting_('view_token', t);
  logActivity_('ออกกุญแจแชร์ใหม่', 'view_token', '');
  return { token: t, url: shareUrl_(t) };
}

/**
 * URL ของเว็บแอป
 *   ลงท้าย /exec = ลิงก์จริง ใช้ได้กับทุกคน แชร์ได้
 *   ลงท้าย /dev  = ลิงก์ทดสอบ เปิดได้เฉพาะเจ้าของสคริปต์ แชร์ไม่ได้
 *
 * หมายเหตุสำคัญ: ScriptApp.getService().getUrl() คืน /dev เสมอเมื่อเรียกจากหน้าแก้ไขโค้ด
 * ถึงจะ deploy ไปแล้วก็ตาม จึงต้องหา URL จริงจากทางอื่นด้วย
 */
function rawServiceUrl_() {
  try { return ScriptApp.getService().getUrl() || ''; } catch (e) { return ''; }
}

/** URL ที่ใช้ประกอบลิงก์จริง — เอาที่ลงท้าย /exec ก่อนเสมอ */
function webAppUrl_() {
  var saved = String(getSetting_('webapp_url', '') || '').trim();
  if (saved && !isTestUrl_(saved)) return saved.replace(/\?.*$/, '');
  var live = rawServiceUrl_();
  return live;
}

/**
 * จำ URL จริงไว้ตอนที่มีคนเปิดเว็บแอป
 * เพราะตอนโค้ดทำงานอยู่ใน /exec ตัว getUrl() จะคืน /exec ให้
 */
function rememberExecUrl_() {
  try {
    var u = rawServiceUrl_();
    if (!u || isTestUrl_(u)) return;
    u = u.replace(/\?.*$/, '');
    if (u !== String(getSetting_('webapp_url', '') || '').trim()) setSetting_('webapp_url', u);
  } catch (e) { /* ไม่สำคัญพอจะขัดจังหวะการเปิดหน้า */ }
}

function isTestUrl_(url) {
  return /\/dev(\?|$)/.test(String(url || ''));
}

function shareUrl_(token) {
  var base = webAppUrl_();
  return base ? base + '?key=' + token : '(ยังไม่ได้ deploy)';
}


/* ══════════════════════════════════════════════════════════════
   Settings.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * Settings.gs — หน้าตั้งค่าของระบบ
 *
 * ค่าทั้งหมดเก็บอยู่ในชีต Settings เหมือนเดิม ไฟล์นี้แค่จัดกลุ่มให้อ่านง่าย
 * บอกชนิดของช่องกรอก และกันไม่ให้ค่าที่ไม่ควรแก้ผ่านเว็บหลุดออกไป
 *
 * ⚠️ ค่าที่เป็นความลับ (รหัสเข้าตึก / กุญแจต่าง ๆ) ไม่ส่งออกไปหน้าเว็บ
 *    และแก้ได้ในชีตเท่านั้น
 */

/** ค่าที่ห้ามอ่านและห้ามเขียนผ่านหน้าเว็บเด็ดขาด */
var SECRET_SETTINGS = ['door_code', 'admin_code', 'admin_token', 'view_token'];

/**
 * ผังหน้าตั้งค่า — เรียงตามลำดับที่อยากให้เห็น
 * type: text | number | select | multiline
 *
 * options ของ select ใส่ได้ 2 แบบ
 *   'ข้อความ'                   — ค่าที่เก็บกับข้อความที่เห็นเป็นตัวเดียวกัน
 *   { value: '300', label: '…' } — เก็บค่าหนึ่ง แต่ให้ผู้ใช้เห็นอีกข้อความหนึ่ง
 */
var SETTINGS_FORM = [
  {
    group: 'ข้อมูลหอพัก', icon: '🏢',
    items: [
      { key: 'building_name', type: 'text' },
      { key: 'building_address', type: 'multiline' },
      { key: 'total_rooms', type: 'number', readOnly: true, note: 'นับจากทะเบียนห้องอัตโนมัติ' }
    ]
  },
  {
    group: 'หน้าตาและการแสดงผล', icon: '🎨',
    items: [
      { key: 'theme', type: 'select', options: ['ตามเครื่อง', 'สว่าง', 'มืด'] },
      { key: 'accent', type: 'select', options: ['ฟ้าคราม', 'เขียวมรกต', 'ม่วง', 'ส้มอิฐ'] },
      { key: 'number_format', type: 'select', options: ['1,234.56', '1,234'] },
      { key: 'date_format', type: 'select', options: ['พ.ศ. (2569)', 'ค.ศ. (2026)'] },
      { key: 'start_page', type: 'select', options: ['แดชบอร์ด', 'รายการสรุปรวม', 'หนี้สิน', 'รายการซื้อของ', 'ซ่อมแซมตามห้อง'] },
      { key: 'refresh_seconds', type: 'select', options: [
        { value: '0',    label: 'ปิด — โหลดใหม่เองเมื่อกดปุ่ม ↻' },
        { value: '60',   label: 'ทุก 1 นาที' },
        { value: '300',  label: 'ทุก 5 นาที (แนะนำ)' },
        { value: '900',  label: 'ทุก 15 นาที' },
        { value: '1800', label: 'ทุก 30 นาที' }
      ] }
    ]
  },
  {
    group: 'การแจ้งเตือน', icon: '🔔',
    items: [
      { key: 'ac_cycle_months', type: 'number', min: 1, max: 24 },
      { key: 'warranty_alert_days', type: 'number', min: 1, max: 365 },
      { key: 'overdue_alert_days', type: 'number', min: 1, max: 365 },
      { key: 'due_soon_days', type: 'number', min: 0, max: 60 },
      { key: 'notify_email', type: 'text' },
      { key: 'notify_weekday', type: 'select', options: ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์', 'อาทิตย์'] }
    ]
  },
  {
    group: 'การเงิน', icon: '💰',
    items: [
      { key: 'currency', type: 'text' },
      { key: 'default_due_day', type: 'number', min: 1, max: 31 },
      { key: 'late_fee', type: 'number', min: 0, max: 100000 }
    ]
  },
  {
    group: 'ความปลอดภัยและการเข้าใช้งาน', icon: '🔐',
    items: [
      { key: 'share_link_enabled', type: 'select', options: ['ปิด', 'เปิด'] },
      { key: 'session_hours', type: 'number', min: 1, max: 720 },
      { key: 'device_days', type: 'number', min: 1, max: 365 },
      { key: 'login_max_fail', type: 'number', min: 3, max: 20 },
      { key: 'login_lock_minutes', type: 'number', min: 1, max: 1440 }
    ]
  },
  {
    group: 'อ่านข้อความจากรูป (OCR)', icon: '🔎',
    items: [
      { key: 'ocr_enabled', type: 'select', options: ['เปิด', 'ปิด'] },
      { key: 'ocr_language', type: 'select', options: ['th', 'en'] },
      { key: 'ocr_autofill', type: 'select', options: ['เติมให้เลย', 'ให้กดเติมเอง', 'ไม่เติม'] }
    ]
  },
  {
    group: 'สำรองข้อมูล', icon: '💾',
    items: [
      { key: 'backup_keep', type: 'number', min: 1, max: 365 },
      { key: 'backup_hour', type: 'number', min: 0, max: 23, note: '0–23 นาฬิกา' }
    ]
  }
];

/** ค่าที่เก็บจริงของตัวเลือกหนึ่งอัน (รองรับทั้งแบบข้อความล้วนและแบบมีป้ายกำกับ) */
function optionValue_(o) {
  return (o && typeof o === 'object') ? String(o.value) : String(o);
}

/** ป้ายชื่อของแต่ละคีย์ เอามาจาก DEFAULT_SETTINGS เพื่อไม่ให้เขียนซ้ำสองที่ */
function settingMeta_(key) {
  for (var i = 0; i < DEFAULT_SETTINGS.length; i++) {
    if (DEFAULT_SETTINGS[i].key === key) return DEFAULT_SETTINGS[i];
  }
  return { key: key, label: key, value: '', note: '' };
}

/** คีย์ทั้งหมดที่หน้าตั้งค่าแก้ได้ (ไม่รวมช่องอ่านอย่างเดียวและค่าลับ) */
function editableSettingKeys_() {
  var out = {};
  SETTINGS_FORM.forEach(function (g) {
    g.items.forEach(function (it) {
      if (!it.readOnly && SECRET_SETTINGS.indexOf(it.key) < 0) out[it.key] = it;
    });
  });
  return out;
}

/** ส่งผังหน้าตั้งค่าพร้อมค่าปัจจุบันให้หน้าเว็บ */
function listSettings_(role) {
  var current = {};
  readRows_(SHEETS.SETTINGS).forEach(function (r) {
    if (SECRET_SETTINGS.indexOf(String(r.key)) < 0) current[String(r.key)] = String(r.value || '');
  });
  if ('ocr_autofill' in current) current.ocr_autofill = ocrAutofillMode_();   // ค่ารุ่นเก่า "ถามก่อนเติม" → ชื่อใหม่

  var groups = SETTINGS_FORM.map(function (g) {
    return {
      group: g.group,
      icon: g.icon,
      items: g.items.map(function (it) {
        var meta = settingMeta_(it.key);
        return {
          key: it.key,
          label: meta.label,
          note: it.note || meta.note || '',
          type: it.type,
          min: it.min != null ? it.min : null,
          max: it.max != null ? it.max : null,
          options: it.options ? it.options.map(function (o) {
            return (o && typeof o === 'object')
              ? { value: String(o.value), label: String(o.label) }
              : { value: String(o), label: String(o) };
          }) : null,
          readOnly: !!it.readOnly,
          value: current[it.key] !== undefined ? current[it.key] : String(meta.value || '')
        };
      })
    };
  });

  return {
    groups: groups,
    canEdit: role === ROLE.ADMIN,
    // เตือนไว้ให้เห็นในหน้าเว็บ ว่าค่าลับอยู่ในชีตนะ ไม่ได้หายไปไหน
    secretNote: 'รหัสเข้าตึกและกุญแจลิงก์ไม่แสดงที่นี่เพื่อความปลอดภัย — แก้ได้ในชีต Settings โดยตรง'
  };
}

/** บันทึกค่าจากหน้าตั้งค่า — รับเฉพาะคีย์ที่อยู่ในผังเท่านั้น */
function saveSettings_(values) {
  values = values || {};
  var allowed = editableSettingKeys_();
  var changed = [];

  Object.keys(values).forEach(function (k) {
    var spec = allowed[k];
    if (!spec) return;                       // คีย์แปลกปลอมหรือค่าลับ — ข้ามเงียบ ๆ

    var v = String(values[k] === null || values[k] === undefined ? '' : values[k]).trim();

    if (spec.type === 'number') {
      var n = toNumber_(v);
      if (n === null) throw new Error(settingMeta_(k).label + ': ต้องเป็นตัวเลข');
      // ช่วงที่ใช้งานได้จริง — เช่น "ใส่รหัสผิดได้กี่ครั้ง" = -1 จะล็อกทุกคนตั้งแต่พิมพ์ผิดครั้งแรก
      // ตรวจเฉพาะค่าที่เปลี่ยน: ค่าเก่าที่บันทึกไว้ก่อนมีกติกานี้ ต้องไม่ทำให้บันทึกช่องอื่นไม่ได้
      var changedNow = String(getSetting_(k, '')) !== String(n);
      if (changedNow && ((spec.min != null && n < spec.min) || (spec.max != null && n > spec.max))) {
        throw new Error(settingMeta_(k).label + ': ต้องอยู่ระหว่าง ' + spec.min + '–' + spec.max);
      }
      v = String(n);
    }
    if (spec.type === 'select' && spec.options &&
        spec.options.map(optionValue_).indexOf(v) < 0) {
      throw new Error(settingMeta_(k).label + ': ค่าที่เลือกไม่ถูกต้อง');
    }
    if (v.length > 500) throw new Error(settingMeta_(k).label + ': ข้อความยาวเกินไป');

    if (String(getSetting_(k, '')) !== v) {
      setSetting_(k, v);
      changed.push(settingMeta_(k).label);
    }
  });

  if (changed.length) logActivity_('แก้ไขการตั้งค่า', changed.join(', '), '');
  return { saved: changed.length, changed: changed };
}

/**
 * แนบรูปสลิป/ใบเสร็จแล้วให้ทำอะไร
 *   เติมให้เลย    อ่านยอดเงิน วันที่ แล้วกรอกให้ทันที (ไม่ทับช่องที่ผู้ใช้พิมพ์เอง) — ค่าตั้งต้น
 *   ให้กดเติมเอง  แสดงค่าที่อ่านได้ ให้กดเติมทีละช่อง
 *   ไม่เติม       ไม่อ่านเองตอนแนบรูป (ยังกดปุ่มสแกนสลิปได้)
 * ค่าเดิม "ถามก่อนเติม" เคยเป็นค่าตั้งต้นที่ซ่อนการอ่านไว้หลังปุ่ม จนผู้ใช้ไม่รู้ว่ามีระบบอ่านรูป
 * จึงถือเป็น "เติมให้เลย" (คนที่อยากกดเองเลือก "ให้กดเติมเอง" ได้ในหน้าตั้งค่า)
 */
function ocrAutofillMode_() {
  var v = String(getSetting_('ocr_autofill', 'เติมให้เลย') || '').trim();
  return (v === 'ให้กดเติมเอง' || v === 'ไม่เติม') ? v : 'เติมให้เลย';
}


/* ══════════════════════════════════════════════════════════════
   Drive.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * Drive.gs — จัดการไฟล์แนบ (ภาพประกอบ / สลิปการโอน)
 *
 * โครงสร้างโฟลเดอร์:
 *   The M Corner AP - ไฟล์แนบ/
 *     ├── รายการซื้อของ/
 *     ├── สลิปโอนใช้หนี้/
 *     ├── ล้างแอร์/
 *     ├── ซ่อมแซมห้อง/
 *     └── ซ่อมแซมตึก/
 */

var DRIVE_SUBFOLDERS = {
  purchases: 'รายการซื้อของ',
  debt: 'สลิปโอนใช้หนี้',
  ac: 'ล้างแอร์',
  roomRepair: 'ซ่อมแซมห้อง',
  building: 'ซ่อมแซมตึก',
  misc: 'อื่น ๆ'
};

function ensureDriveFolders_() {
  var id = props_().getProperty(PROP.DRIVE_FOLDER_ID);
  var root;
  if (id) {
    try { root = DriveApp.getFolderById(id); } catch (e) { root = null; }
  }
  if (!root) {
    var name = APP.NAME + ' - ไฟล์แนบ';
    var it = DriveApp.getFoldersByName(name);
    root = it.hasNext() ? it.next() : DriveApp.createFolder(name);
    props_().setProperty(PROP.DRIVE_FOLDER_ID, root.getId());
  }
  Object.keys(DRIVE_SUBFOLDERS).forEach(function (k) {
    subFolder_(root, DRIVE_SUBFOLDERS[k]);
  });
  return root;
}

function subFolder_(parent, name) {
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function folderFor_(bucket) {
  var root = ensureDriveFolders_();
  return subFolder_(root, DRIVE_SUBFOLDERS[bucket] || DRIVE_SUBFOLDERS.misc);
}

/**
 * อัปโหลดไฟล์จากหน้าเว็บ
 * @param {{bucket:string, files:Array<{name:string, mimeType:string, dataUrl:string}>}} payload
 * @return {Array<{id:string,name:string,url:string,thumb:string}>}
 */
var UPLOAD_MAX_BYTES = 12 * 1024 * 1024;   // ให้ตรงกับที่หน้าเว็บกันไว้
var UPLOAD_MAX_FILES = 20;

/**
 * ดูชนิดไฟล์จาก "เนื้อไฟล์" (ไบต์แรก ๆ) ไม่เชื่อชื่อหรือชนิดที่หน้าเว็บบอกมา
 * ไฟล์แนบถูกแชร์แบบใครมีลิงก์ก็เปิดได้ ถ้ารับทุกชนิด คนที่มีสิทธิ์แก้ไข
 * จะอัปโหลดหน้าเว็บหลอก/ไฟล์อันตรายไปฝากไว้ใน Drive ของเจ้าของหอ แล้วส่งลิงก์ต่อได้
 * รับเฉพาะรูปกับ PDF (สลิป ใบเสร็จ ภาพประกอบ) · คืน mime ที่ถูกต้อง หรือ '' ถ้าไม่รับ
 */
function sniffUpload_(bytes) {
  var b = [];
  for (var i = 0; i < Math.min(16, bytes.length); i++) b.push(bytes[i] & 0xff);
  var ascii = function (from, to) { return String.fromCharCode.apply(null, b.slice(from, to)); };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && ascii(1, 4) === 'PNG') return 'image/png';
  if (ascii(0, 4) === 'GIF8') return 'image/gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (ascii(0, 5) === '%PDF-') return 'application/pdf';
  if (ascii(0, 2) === 'BM') return 'image/bmp';
  if (ascii(4, 8) === 'ftyp' && /^(heic|heix|hevc|heim|heis|mif1|msf1|avif)$/.test(ascii(8, 12))) {
    return ascii(8, 12) === 'avif' ? 'image/avif' : 'image/heic';
  }
  return '';
}

function uploadFiles_(payload) {
  var bucket = (payload && payload.bucket) || 'misc';
  var files = ((payload && payload.files) || []).filter(function (f) { return f && f.dataUrl; });
  if (files.length > UPLOAD_MAX_FILES) throw new Error('แนบได้ครั้งละไม่เกิน ' + UPLOAD_MAX_FILES + ' ไฟล์');

  // ตรวจครบทุกไฟล์ก่อน ค่อยสร้างไฟล์จริง — ไม่ให้เหลือไฟล์ครึ่ง ๆ กลาง ๆ ถ้ามีไฟล์หนึ่งไม่ผ่าน
  var ready = files.map(function (f) {
    var base64 = String(f.dataUrl).indexOf(',') >= 0
      ? String(f.dataUrl).split(',')[1]
      : String(f.dataUrl);
    var bytes = Utilities.base64Decode(base64);
    var name = String(f.name || 'file');
    if (bytes.length > UPLOAD_MAX_BYTES) throw new Error('ไฟล์ใหญ่เกิน 12 MB: ' + name);
    var mime = sniffUpload_(bytes);
    if (!mime) throw new Error('แนบได้เฉพาะรูปภาพ (JPG PNG WEBP HEIC GIF) หรือ PDF — ไฟล์นี้ใช้ไม่ได้: ' + name);
    return { bytes: bytes, mime: mime, name: name };
  });

  var folder = folderFor_(bucket);
  var out = [];
  ready.forEach(function (f) {
    var safeName = f.name
      .replace(/[\\/:*?"<>|]/g, '_')
      .slice(0, 90);
    var stamped = Utilities.formatDate(new Date(), APP.TIMEZONE, 'yyyyMMdd-HHmmss') + '-' + safeName;
    var blob = Utilities.newBlob(f.bytes, f.mime, stamped);
    var file = folder.createFile(blob);
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (e) { /* Shared Drive บางประเภทตั้งไม่ได้ — ข้ามไป */ }
    out.push(fileInfo_(file));
  });
  return out;
}

function fileInfo_(file) {
  var id = file.getId();
  return {
    id: id,
    name: file.getName(),
    url: 'https://drive.google.com/file/d/' + id + '/view',
    thumb: 'https://drive.google.com/thumbnail?id=' + id + '&sz=w600',
    mime: file.getMimeType()
  };
}

/** แปลง URL/ID ที่เก็บในชีต ให้เป็นข้อมูลพร้อมแสดงผล */
function toFileRefs_(list) {
  return splitList_(list).map(function (raw) {
    var id = extractDriveId_(raw);
    // ลิงก์อื่นที่ไม่ใช่ไฟล์ Drive รับเฉพาะ https — กัน javascript: ที่ถูกพิมพ์ใส่ช่องไฟล์แนบ
    if (!id) return { id: '', name: raw, url: /^https:\/\//i.test(String(raw).trim()) ? String(raw).trim() : '', thumb: '' };
    return {
      id: id,
      name: '',
      url: 'https://drive.google.com/file/d/' + id + '/view',
      thumb: 'https://drive.google.com/thumbnail?id=' + id + '&sz=w600'
    };
  });
}

function extractDriveId_(raw) {
  var s = String(raw || '').trim();
  if (!s) return '';
  var m = s.match(/\/d\/([a-zA-Z0-9_-]{20,})/) ||
          s.match(/[?&]id=([a-zA-Z0-9_-]{20,})/) ||
          s.match(/^([a-zA-Z0-9_-]{20,})$/);
  return m ? m[1] : '';
}

/**
 * ไฟล์นี้อยู่ในโฟลเดอร์ไฟล์แนบของระบบหรือไม่ (ไล่ขึ้นไปตามโฟลเดอร์แม่)
 *
 * สคริปต์ทำงานด้วยสิทธิ์ของเจ้าของ เข้าถึง Drive ของเจ้าของได้ทั้งหมด
 * ถ้ารับรหัสไฟล์อะไรก็ได้ คนที่มีสิทธิ์แก้ไขจะลบไฟล์ส่วนตัวของเจ้าของทิ้ง
 * หรือส่งเอกสารส่วนตัวไปอ่านข้อความ (OCR) แล้วได้เนื้อหากลับไปได้
 * จึงยอมเฉพาะไฟล์ที่ระบบเป็นคนอัปโหลดไว้เอง
 */
function isAppFile_(file) {
  var rootId = props_().getProperty(PROP.DRIVE_FOLDER_ID);
  if (!rootId || !file || typeof file.getParents !== 'function') return false;
  var queue = [], seen = {};
  var it = file.getParents();
  while (it.hasNext()) queue.push({ f: it.next(), depth: 1 });
  while (queue.length) {
    var cur = queue.shift();
    var id = cur.f.getId();
    if (id === rootId) return true;
    if (seen[id] || cur.depth >= 6) continue;
    seen[id] = true;
    var up = cur.f.getParents();
    while (up.hasNext()) queue.push({ f: up.next(), depth: cur.depth + 1 });
  }
  return false;
}

/** เปิดไฟล์ของระบบตามรหัส — ไฟล์นอกโฟลเดอร์ไฟล์แนบถือว่าไม่มี */
function appFileById_(fileId) {
  var id = extractDriveId_(fileId) || String(fileId || '').trim();
  if (!id) throw new Error('ไม่พบไฟล์');
  var file;
  try { file = DriveApp.getFileById(id); } catch (e) { throw new Error('ไม่พบไฟล์'); }
  if (!isAppFile_(file)) throw new Error('ไฟล์นี้ไม่ได้อยู่ในโฟลเดอร์ไฟล์แนบของระบบ');
  return file;
}

/** ลบไฟล์ (ย้ายลงถังขยะ) — เฉพาะไฟล์แนบของระบบ */
function trashFile_(fileId) {
  var file = appFileById_(fileId);
  try { file.setTrashed(true); return true; }
  catch (e) { return false; }
}


/* ══════════════════════════════════════════════════════════════
   Ocr.gs
   ══════════════════════════════════════════════════════════════ */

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


/* ══════════════════════════════════════════════════════════════
   Seed.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * Seed.gs — นำเข้าข้อมูลเดิมจาก Google Sheet "รายรับ-รายจ่าย 2026 ธิติวุฒิ"
 *
 * ข้อมูลชุดนี้ถอดมาจากชีตเดิมและตรวจยอดตรงกันแล้ว:
 *   • โอนใช้หนี้หลัก   32 รายการ  รวม 5,049,654 บาท  (ตรงกับ "ยอดผ่อนชำระรวม")
 *   • รายการซื้อของ    94 รายการ  รวม 856,404 บาท    (ตรงกับ "ยอดรวมทั้งหมด")
 *   • ล้างแอร์         41 ครั้ง
 *   • ซ่อมแซมตามห้อง   42 รายการ
 *
 * เรียก seedHistoricalData() ครั้งเดียวหลังติดตั้งระบบ — กันซ้ำด้วย flag ใน Script Properties
 */

var SEED_FLAG = 'SEEDED_V1';

/** ก้อนหนี้ตั้งต้น (ยอดรวม 13,151,000 = "ยอดก่อสร้างรวม" ในชีตเดิม) */
var SEED_DEBTS = [
  { ledger: 'หนี้หลัก', title: 'ซื้อที่ดิน The M Corner AP', creditor: 'ครอบครัว',
    startDate: '2018-03-07', principal: 4700000, interestPerMonth: null, dueDay: 20,
    planPerMonth: 80000, status: 'กำลังผ่อน', note: 'ยืมป้าตา 1 ล้านบาท (บันทึกแยกไว้ในบัญชีหนี้รอง)' },
  { ledger: 'หนี้หลัก', title: 'ค่าก่อสร้าง The M Corner AP', creditor: 'ครอบครัว',
    startDate: '2021-01-04', principal: 8400000, interestPerMonth: null, dueDay: 20,
    planPerMonth: 80000, status: 'กำลังผ่อน', note: '' },
  { ledger: 'หนี้หลัก', title: 'ค่าเขียนแบบ The M Corner AP', creditor: 'ครอบครัว',
    startDate: '2021-01-04', principal: 51000, interestPerMonth: null, dueDay: 20,
    planPerMonth: null, status: 'กำลังผ่อน', note: '' },
  { ledger: 'หนี้รอง', title: 'เงินยืมป้าตา (ทุนซื้อที่ดิน)', creditor: 'ป้าตา',
    startDate: '2018-03-07', principal: 1000000, interestPerMonth: 2200, dueDay: 20,
    planPerMonth: null, status: 'กำลังผ่อน', note: 'ชำระดอกเบี้ยเดือนละ 2,200 บาท' }
];

/** รายการโอนใช้หนี้หลัก (จากชีตเดิม) */
var SEED_DEBT_PAYMENTS = [
  { payDate: "2022-04-14", amount: 1104641, installment: "3/2022" },
  { payDate: "2022-04-14", amount: 309000, installment: "4/2022" },
  { payDate: "2018-04-23", amount: 1278000, installment: "2019" },
  { payDate: "2022-05-18", amount: 100000, installment: "2022" },
  { payDate: "2022-06-10", amount: 100000, installment: "2022" },
  { payDate: "2023-04-19", amount: 98000, installment: "2023" },
  { payDate: "2023-04-26", amount: 100013, installment: "2023" },
  { payDate: "2023-05-14", amount: 90000, installment: "2023" },
  { payDate: "2024-03-06", amount: 60000, installment: "3/2024" },
  { payDate: "2024-04-26", amount: 70000, installment: "4/2024" },
  { payDate: "2024-07-16", amount: 80000, installment: "6/2024" },
  { payDate: "2024-09-05", amount: 160000, installment: "8/2024" },
  { payDate: "2024-09-16", amount: 80000, installment: "9/2024" },
  { payDate: "2024-10-18", amount: 80000, installment: "10/2024" },
  { payDate: "2024-11-26", amount: 80000, installment: "11/2024" },
  { payDate: "2024-12-20", amount: 80000, installment: "12/2024" },
  { payDate: "2025-01-21", amount: 80000, installment: "01/2025" },
  { payDate: "2025-01-20", amount: 80000, installment: "02/2025" },
  { payDate: "2025-05-20", amount: 80000, installment: "05/2025" },
  { payDate: "2025-06-20", amount: 80000, installment: "06/2025" },
  { payDate: "2025-08-07", amount: 80000, installment: "07/2025" },
  { payDate: "2025-08-20", amount: 80000, installment: "08/2025" },
  { payDate: "2025-09-20", amount: 80000, installment: "09/2025" },
  { payDate: "2025-10-25", amount: 80000, installment: "10/2025" },
  { payDate: "2025-12-25", amount: 80000, installment: "12/2025" },
  { payDate: "2026-01-21", amount: 80000, installment: "1/2026" },
  { payDate: "2026-03-13", amount: 80000, installment: "3/2026" },
  { payDate: "2026-04-20", amount: 50000, installment: "4/2026" },
  { payDate: "2026-05-19", amount: 80000, installment: "5/2026" },
  { payDate: "2026-06-15", amount: 70000, installment: "6/2026" },
  { payDate: "2026-07-13", amount: 70000, installment: "7/2026" },
  { payDate: "2026-10-08", amount: 30000, installment: "" },
];

/** รายการชำระดอกเบี้ยหนี้รอง (ป้าตา) */
var SEED_INTEREST_PAYMENTS = [
  { payDate: "2026-01-20", amount: 2200 },
  { payDate: "2026-02-23", amount: 2200 },
  { payDate: "2026-03-31", amount: 2200 },
  { payDate: "2026-04-07", amount: 2200 },
  { payDate: "2026-05-20", amount: 2200 },
  { payDate: "2026-06-20", amount: 2200 },
  { payDate: "2026-07-20", amount: 2200 },
  { payDate: "2026-08-30", amount: 32200 },
];

/** รายการซื้อของ 94 รายการ [วันที่, ปี, รายการ, จำนวน, ราคารวม, ร้าน, หมวดหมู่, ประกัน(เดือน)] */
var SEED_PURCHASES = [
  ["2026-01-13",2026,"ไฟเพดาน Randy 22๐ 2400LW",15,879,"Shopee","ระบบไฟฟ้า/แสงสว่าง",null],
  ["2026-01-23",2026,"สายท่อน้ำทิ้ง 1.65m",10,275,"Shopee","ระบบน้ำ/สุขภัณฑ์",null],
  ["2026-02-02",2026,"ก๊อกอ่างล้างจาน 304",10,464,"Shopee","ระบบน้ำ/สุขภัณฑ์",null],
  ["2026-03-02",2026,"ค่าระบบ Horganice",1,6148,"","ค่าบริการ/ค่าธรรมเนียม",null],
  ["2026-02-13",2026,"ค่าธรรมเนียมเก็บขยะมูลฝอย",1,1200,"","ค่าบริการ/ค่าธรรมเนียม",null],
  ["2026-04-18",2026,"ชั้นวางของในห้องน้ำ MARINE TS-02MAX",1,306,"Shopee","ระบบน้ำ/สุขภัณฑ์",null],
  ["2026-01-05",2026,"จระเข้ Flex Shield 4kg",1,481,"Shopee","วัสดุก่อสร้าง",null],
  ["2026-11-05",2026,"Yale ลูกบิดประตูห้องน้ำ + ฝักบัว Hafele",7,1239,"Shopee","ระบบน้ำ/สุขภัณฑ์",null],
  ["2026-11-05",2026,"Chaindrite 500ml",1,360,"Shopee","วัสดุก่อสร้าง",null],
  ["2026-11-05",2026,"Maybuck เครื่องพ่นยา 20 ลิตร",1,600,"Shopee","อุปกรณ์ช่าง",null],
  ["2026-05-16",2026,"สีทาผนัง (เทา) + อุปกรณ์ถังน้ำ",null,1697,"ไทวัสดุ","วัสดุก่อสร้าง",null],
  ["2026-05-17",2026,"IMOU Ranger Mini กล้องวงจรปิด",4,2130,"Shopee","CCTV/ระบบความปลอดภัย",null],
  ["2026-05-17",2026,"IMOU Ranger Mini กล้องวงจรปิด",4,2130,"Shopee","CCTV/ระบบความปลอดภัย",null],
  ["2026-05-24",2026,"พัดลม DEWALT พัดลมไร้สาย 7\" 20V รุ่น DCE512-N + คีมและน้ำยากันคลาย",null,3107,"ไทวัสดุ","เครื่องใช้ไฟฟ้า",null],
  ["2026-05-25",2026,"LG เครื่องวักผ้า FB1207S6W",1,6538,"Shopee","เครื่องใช้ไฟฟ้า",null],
  ["2026-05-26",2026,"สีรองพื้นกันซึม Jotun Ultra Primer 3.7L + Nippon A200 เคลือบผิว",2,1122,"Shopee","วัสดุก่อสร้าง",null],
  ["2025-04-04",2025,"ระบบกล้องวงจรปิด (เพิ่มเติม) 1.Dahua XVR5104HS-5M-I3 4 ช่อง (AI) = 1 เครื่อง 2.สาย Glink GLDC+BNC 15 เมตร สาย COAXIAL CABLE สาย RG6 สำเร็จรูป = 4 เส้น 3.Glink GAC-104 adapter for cctv 12v5a 1 out 4 = 1 ชุด 4.Glink PDU09K-BLACK รางปลั๊กไฟ 8 ช่อง = 1 ชุด 5.Dahua HAC-HFW1500TLMP-IL-A กล้องวงจรปิด 5MP = 4 ชุด",11,5384,"","เครื่องใช้ไฟฟ้า",null],
  ["2025-04-19",2025,"เตียงเหล็ก 5f พร้อมฟูก 5f 6 นิ้วสีเทาเข้ม ร้าน ฟาฮาน่า แมทเทรส 2560 จำกัด",2,11800,"","วัสดุก่อสร้าง",null],
  ["2025-04-30",2025,"ไฟ LED 10 ดวง",10,347,"","ระบบไฟฟ้า/แสงสว่าง",null],
  ["2025-05-05",2025,"TP-Link RE305 AC1200",1,1079,"","IT/เครือข่าย",null],
  ["2025-05-05",2025,"HP 680 OG Black",2,349,"","IT/เครือข่าย",null],
  ["2025-05-05",2025,"กล่องกล้องวงจรปิด NANO 200",5,139,"","CCTV/ระบบความปลอดภัย",null],
  ["2025-05-05",2025,"Mouse Logi M196",1,299,"","IT/เครือข่าย",null],
  ["2025-05-05",2025,"โต๊ะไม้สัก 45*45*50 2 ชั้น",2,922,"","เฟอร์นิเจอร์",null],
  ["2025-05-05",2025,"Microwave 20 ลิตร TOSHIBA MWP-MM20P (BK)",2,2776,"","เครื่องใช้ไฟฟ้า",null],
  ["2025-05-05",2025,"เก้าอี้สำนักงาน KATIFIA",5,1644,"","เฟอร์นิเจอร์",null],
  ["2025-06-06",2025,"เครื่องทำน้ำอุ่น SHARP WH-34",2,3131,"","เครื่องใช้ไฟฟ้า",null],
  ["2024-11-03",2024,"ค่าบริการ Horganice 2024",1,1499,"","ค่าบริการ/ค่าธรรมเนียม",null],
  ["2024-06-17",2024,"TCL TAC-XAL18CH",1,12790,"","เครื่องใช้ไฟฟ้า",null],
  ["2024-07-07",2024,"แผงหลอดไฟ Lamton Mini module LED 20W",10,849,"","ระบบไฟฟ้า/แสงสว่าง",null],
  ["2023-01-15",2023,"สีกันซึม Nippon Roofshield 5G",1,12250,"","วัสดุก่อสร้าง",null],
  ["2023-03-15",2023,"เก้าอี้สำนักงาน",1,518,"","เฟอร์นิเจอร์",null],
  ["2023-03-15",2023,"หมึกเครื่องปริ้น HP",2,547,"","IT/เครือข่าย",null],
  ["2023-04-04",2023,"Sandisk 32GB Sdxc",3,500,"","CCTV/ระบบความปลอดภัย",null],
  ["2023-05-05",2023,"ป้าย Exit ทางเดินหนีไฟ",5,1770,"","วัสดุก่อสร้าง",null],
  ["2023-05-28",2023,"ซื้อประตู ปรับปรุงห้องพัก",null,6000,"","วัสดุก่อสร้าง",null],
  ["2023-07-07",2023,"Hoco 10.5 w USB A หัวปลํ๊ก C106",4,242,"","อื่น ๆ",null],
  ["2023-07-19",2023,"ชำระค่าธรรมเนียมเก็บขยะมูลฝอย (เดือนพ.ค.-ธ.ค.66)",8,800,"","ค่าบริการ/ค่าธรรมเนียม",null],
  ["2023-08-19",2023,"เก้าอี้สำนักงาน KUMALL 902-1BK",2,1066,"","เฟอร์นิเจอร์",null],
  ["2023-04-10",2023,"เครื่องขัดผนัง ขัดฝ้า ไร้ฝุ่น 7\" OKURA DWS-180L",1,1698,"","อุปกรณ์ช่าง",null],
  ["2023-05-10",2023,"ชุดไขควงกระแทก Dewalt Dewalt ไขควงกระแทกไร้สาย ไร้แปรงถ่าน 20V Max Atomic (เฉพาะตัวเครื่อง) รุ่น DCF850N-B1 DEWALT แบตเตอรี่ Lithium-ion 5.0Ah 18โวลต์ รุ่น DCB184-B1 DEWALT รุ่น DCB1104-B1 แท่นชาร์จ 12V/20V Max 4A",3,6746,"","อุปกรณ์ช่าง",null],
  ["2023-10-10",2023,"DEWALT สว่านกระแทกไร้สาย (เฉพาะตัวเครื่อง) 18 โวลต์ รุ่น DCD996N-KR",1,3748,"","อุปกรณ์ช่าง",null],
  ["2023-11-11",2023,"ไฟ Solar cell Philip Essential 5 ตัว รับประกัน 1 ปี",5,3915,"","ระบบไฟฟ้า/แสงสว่าง",12],
  ["2023-11-11",2023,"ชั้นวางของเหล็ก Home mark 100*150*30 4 ชั้น",1,931,"","เฟอร์นิเจอร์",null],
  ["2022-02-03",2022,"เครื่องทาบบัตรประตูคีย์การ์ดกันน้ำจากจีน",1,0,"","CCTV/ระบบความปลอดภัย",null],
  ["2022-03-02",2022,"ระบบไฟเครื่องทาบบัตรประตูคีย์การ์ดกันน้ำ",1,0,"","CCTV/ระบบความปลอดภัย",null],
  ["2022-04-30",2022,"Lenovo IdeaCenter 27",1,28900,"","IT/เครือข่าย",null],
  ["2022-04-30",2022,"สายฉีดนำแรงดันสุง (ล้างท่อ)",1,990,"","อื่น ๆ",null],
  ["2022-05-05",2022,"SD Card Micam กล้องวงจรปิด ชั้น 4",1,167,"","CCTV/ระบบความปลอดภัย",null],
  ["2022-05-05",2022,"Queen ชั้นวางของในห้องน้ำ",10,4050,"","ระบบน้ำ/สุขภัณฑ์",null],
  ["2022-05-18",2022,"เก้าอี้สำนักงาน ห้อง 512",1,765,"","เฟอร์นิเจอร์",null],
  ["2022-08-08",2022,"Zinsano ZN1101",1,2580,"","อุปกรณ์ช่าง",null],
  ["2022-10-10",2022,"เครื่องซักผ้า TOSHIBA AW-J800AT(WW)",1,4892,"","เครื่องใช้ไฟฟ้า",null],
  ["2021-05-01",2021,"PANASONIC TIMER SWITCH สวิทช์ตั้งเวลา เครื่องตั้งเวลา นาฬิกาตั้งเวลา พานาโซนิค รุ่น 178NE5T เปิด-ปิดไฟ 24ชั่วโมง 3 เดือน มีการรับประกัน",1,520,"","เครื่องใช้ไฟฟ้า",3],
  ["2021-05-01",2021,"บัตร RFID Card 1.8mm, บัตร Proximity ID Card125 KHz แบบหนา 1.8mm, บัตรคีย์การ์ด 1.8mm จำนวน 50 ใบ (อ่านอย่างเดียว)",2,620,"","CCTV/ระบบความปลอดภัย",null],
  ["2021-01-28",2021,"ตลับเมตรวัดระยะ 20เมตร (สีเหลือง)",1,260,"","อุปกรณ์ช่าง",null],
  ["2021-01-09",2021,"ผ้าม่านติดภายในห้อง",32,0,"","เฟอร์นิเจอร์",null],
  ["2021-01-09",2021,"3.5x6 sc+s 315 ซิป ฟูก",20,40000,"","เฟอร์นิเจอร์",null],
  ["2021-01-09",2021,"5x6 sc+s 315 ซิป ฟูก",15,42000,"","เฟอร์นิเจอร์",null],
  ["2021-11-11",2021,"HIP CMG601 เครื่องทาบบัตรประตูคีย์การ์ดกันน้ำ พร้อมกลอน 270กก. และเครื่องสำรองไฟ 10 ชม. Waterproof Access Control Proximity Card 2000 Users with Magnetic Door Lock and UPS 10 Hrs. 1 ปี การรับประกันจากโรงงานในประเทศ",1,1800,"","ระบบไฟฟ้า/แสงสว่าง",12],
  ["2020-01-28",2020,"LINK, สาย RG6 6/U Cable Shield 95% สีดำ ความยาว 100 เมตร ใช้กับงาน กล้องวงจรปิด รุ่น CB-0106A-1 จัดส่งฟรีทั่วประเทศ, สินค้ารับประกันศูนย์ยาวนาน 30 ปี, รับติดตั้งวางระบบกล้องวงจรปิด ระบบกันขโมย ระบบ Network",1,485,"","CCTV/ระบบความปลอดภัย",360],
  ["2020-01-28",2020,"สปริงดัดท่อ สปริงดัดท่อPVC สปริงดัดท่อร้อยสายไฟ เกรด A Nano ขนาด 16มม. 20มม. 25มม. 32มม. 3หุน 4หุน 6หุน 1นิ้ว",1,78,"","ระบบไฟฟ้า/แสงสว่าง",null],
  ["2020-01-28",2020,"กล่องกันน้ำพลาสติก Nano 4x4 สีขาว บ็อกกันน้ำ บ๊อกกันน้ำ บ็อกพัก บ๊อกพัก กล่องกันน้ำ Junction box",15,390,"","วัสดุก่อสร้าง",null],
  ["2020-02-12",2020,"กันชนประตูกันชนแบบติดผนัง 120CM",2,128,"","วัสดุก่อสร้าง",null],
  ["2020-12-02",2020,"หัว BNC F-Type x 50",50,290,"","CCTV/ระบบความปลอดภัย",null],
  ["2020-04-26",2020,"BOSCH เครื่องเจียร์ BOSCH GWS 060 +ใบตัดเพชร 4นิ้ว +ใบเจียร 4นิ้ว 6mm.+ใบตัดเหล็ก 4นิ้ว 2.5mm.แถมฟรี!! และแว่นนิรภัย YS120 ของแท้ 100% ส่งฟรี KERRY ร้านเป็นตัวแทนจำหน่ายโดยตรง 6 เดือน การรับประกันจากโรงงานในประเทศ",1,969,"","อุปกรณ์ช่าง",6],
  ["2020-07-05",2020,"เครื่องปรับอากาศ Diakin",21,294000,"","เครื่องใช้ไฟฟ้า",null],
  ["2020-06-21",2020,"LINNMON N TBL TP 100X60 WHITE AP ท๊อปโต๊ะ",24,8376,"","เฟอร์นิเจอร์",null],
  ["2020-06-21",2020,"ไฟเพดาน LAMPTAN LED CEILING LIGHT STAR/14W/DL",135,43065,"","ระบบไฟฟ้า/แสงสว่าง",null],
  ["2020-06-28",2020,"เตียงเหล็กคอนโด ขนาด 3.5",1,2950,"","เฟอร์นิเจอร์",null],
  ["2020-06-28",2020,"เตียงเหล็กคอนโด ขนาด 5",1,3950,"","เฟอร์นิเจอร์",null],
  ["2020-06-28",2020,"เตียงเหล็กคอนโด ขนาด 3.5",19,15000,"","เฟอร์นิเจอร์",null],
  ["2020-06-28",2020,"เตียงเหล็กคอนโด ขนาด 5",14,15000,"","เฟอร์นิเจอร์",null],
  ["2020-09-09",2020,"SHARP เครื่องทำน้ำอุ่น (3500 วัตต์) รุ่น WH-34",8,13504,"","เครื่องใช้ไฟฟ้า",null],
  ["2020-09-09",2020,"TOSHIBA ตูู้เย็น 2 ประตู (6.4 คิว, สีเงิน) รุ่น GR-B22KP(SS)",8,44784,"","เครื่องใช้ไฟฟ้า",null],
  ["2020-09-09",2020,"TOSHIBA ตูู้เย็น 2 ประตู (6.4 คิว, สีเงิน) รุ่น GR-B22KP(SS)",10,55980,"","เครื่องใช้ไฟฟ้า",null],
  ["2020-09-09",2020,"Sharp เครื่องทำน้ำอุ่น 3500 วัตต์ รุ่น WH-34 5 ปี มีการรับประกัน",5,8450,"","เครื่องใช้ไฟฟ้า",60],
  ["2020-09-09",2020,"Sharp เครื่องทำน้ำอุ่น 3500 วัตต์ รุ่น WH-34 5 ปี มีการรับประกัน",10,16900,"","เครื่องใช้ไฟฟ้า",60],
  ["2020-09-09",2020,"Sharp เครื่องทำน้ำอุ่น 3500 วัตต์ รุ่น WH-34 5 ปี มีการรับประกัน",15,25350,"","เครื่องใช้ไฟฟ้า",60],
  ["2020-10-10",2020,"Toshiba ตู้เย็น 2 ประตู ขนาด 6.4 คิว รุ่น GR-B22KP(SS) 1 ปี การรับประกันจากโรงงานในประเทศ",1,5539,"","เครื่องใช้ไฟฟ้า",12],
  ["2020-10-10",2020,"Toshiba ตู้เย็น 2 ประตู ขนาด 6.4 คิว รุ่น GR-B22KP(SS) 1 ปี การรับประกันจากโรงงานในประเทศ",5,27395,"","เครื่องใช้ไฟฟ้า",12],
  ["2020-11-11",2020,"Sandisk Micro Ultra Lite Speed 100MB , 32GB ,C10, UHS-1,R, 3x5 - (SDSQUNR-032G-GN3MN) 7 ปี มีการรับประกัน",2,230,"","CCTV/ระบบความปลอดภัย",84],
  ["2020-11-11",2020,"(2020 รุ่นใหม่ล่าสุด) กล้องวงจรปิด cctv Xiaomi IMILAB CCTV A1 ถ่ายได้360องศา ความชัด3ล้านพิกเซ่ล ถ่ายกลางคืนชัด อัพเกรดจากรุ่น2019 Mijia Camera 1 ปี การรับประกันโดยผู้ขายจากต่างประเทศ",2,1633,"","เครื่องใช้ไฟฟ้า",12],
  ["2020-11-11",2020,"MITSUBISHI พัดลมติดผนังแบบเชือกดึง 16 นิ้ว รุ่น W16-GZ รับประกันมอเตอร์ 5 ปี อะไหล่ทั่วไป 1 ปี",3,4270,"","เครื่องใช้ไฟฟ้า",60],
  ["2020-11-11",2020,"Seagate 2TB SkyHawk HDD CCTV Internal ST2000VX008 BY N.T Computer 3 ปี มีการรับประกันจากผู้ให้บริการ",1,1540,"","เครื่องใช้ไฟฟ้า",36],
  ["2020-11-11",2020,"Mitsubishi Mitsubishi พัดลมติดผนัง /ใบพัด 16 นิ้ว (ควบคุมแบบเชือก) รุ่น W16-GZ 1 ปี การรับประกันจากโรงงานในประเทศ",8,11520,"","เครื่องใช้ไฟฟ้า",12],
  ["2020-11-11",2020,"HIP CMG601 เครื่องทาบบัตรประตูคีย์การ์ดกันน้ำ พร้อมกลอน 270กก. และเครื่องสำรองไฟ 10 ชม. Waterproof Access Control Proximity Card 2000 Users with Magnetic Door Lock and UPS 10 Hrs. 1 ปี การรับประกันจากโรงงานในประเทศ",1,4275,"","ระบบไฟฟ้า/แสงสว่าง",12],
  ["2020-11-11",2020,"Dahua กล้องวงจรปิดต้าหัว ชุดกล้อง 8 ตัว 2 ล้านพิกเซล XVR5108HS-X + HFW1239TLM-A-LED Full-color starlight ภาพสีตลอดเวลา ไม่รวม Adaptor รับประกันศูนย์ไทย 3 ปี 3 ปี มีการรับประกัน",8,7400,"","ระบบไฟฟ้า/แสงสว่าง",36],
  ["2020-12-17",2020,"12V 2A Adapter อะแดพเตอร์มาตรฐาน มีไฟ LED บอกสถานะ จ่ายไฟเต็ม",5,288,"","ระบบไฟฟ้า/แสงสว่าง",null],
  ["2020-12-17",2020,"กันชนประตูกันชนแบบติดผนัง 95CM",18,1172,"","วัสดุก่อสร้าง",null],
  ["2020-12-17",2020,"MAKITA สว่านไร้สาย 68V 3ระบบ (งานไต้หวันAAA) 3 เดือน มีการรับประกันจากผู้ขาย",1,943,"","อุปกรณ์ช่าง",3],
  ["2020-12-24",2020,"กรรไกรตัดท่อ PVC SOLO No.A5542 (รุ่นอัพเกรด ปี2020)",1,192,"","อุปกรณ์ช่าง",null],
  ["2020-12-24",2020,"คอนเน็ตเตอร์ ข้อต่อเข้ากล่อง ท่อขาว UPVC 16 มิล",30,185,"","วัสดุก่อสร้าง",null],
  ["2020-12-28",2020,"อุปกรณ์ลวดร้อยสายไฟ พร้อมสายเคเบิลสำหรับดึง 10M",1,214,"","ระบบไฟฟ้า/แสงสว่าง",null],
];

/** ประวัติล้างแอร์ [ห้อง, วันที่ดำเนินการ] */
var SEED_AC = [
  ["112","2025-03-30"],
  ["114","2025-03-30"],
  ["211","2024-12-10"],
  ["211","2025-03-30"],
  ["212","2025-03-30"],
  ["212","2026-04-26"],
  ["214","2025-03-30"],
  ["214","2026-05-23"],
  ["215","2025-07-28"],
  ["215","2026-03-25"],
  ["216","2026-05-23"],
  ["311","2024-03-09"],
  ["311","2025-03-30"],
  ["311","2026-03-01"],
  ["312","2024-03-09"],
  ["312","2025-03-30"],
  ["312","2026-04-05"],
  ["314","2025-03-30"],
  ["314","2026-08-23"],
  ["315","2025-03-30"],
  ["316","2025-03-30"],
  ["316","2026-03-01"],
  ["411","2025-03-30"],
  ["411","2026-03-01"],
  ["412","2026-08-23"],
  ["414","2025-08-03"],
  ["414","2026-04-05"],
  ["415","2026-03-08"],
  ["416","2025-03-30"],
  ["416","2026-08-23"],
  ["511","2025-03-30"],
  ["511","2026-08-23"],
  ["512","2025-03-30"],
  ["512","2026-04-04"],
  ["514","2024-01-14"],
  ["514","2026-04-04"],
  ["515","2025-07-28"],
  ["515","2026-03-08"],
  ["516","2024-01-14"],
  ["516","2025-08-03"],
  ["516","2026-04-04"],
];

/** ประวัติซ่อมแซมตามห้อง [ห้อง, ปี, วันที่ซ่อม, รายการ] */
var SEED_ROOM_REPAIRS = [
  ["111",2025,"2025-06-28","1.ยาแนว 2.เก็บสีห้อง 3.เก็บสีเฟอร์นิเจอร์"],
  ["112",2024,"","1.ยาแนว 2.เก็บสีห้อง 3.เก็บสีเฟอร์นิเจอร์"],
  ["112",2025,"2025-06-28","1.ยาแนว 2.เก็บสีห้อง 3.เก็บสีเฟอร์นิเจอร์"],
  ["114",2024,"","1.ยาแนว 2.เก็บสีห้อง 3.เก็บสีเฟอร์นิเจอร์"],
  ["114",2025,"2025-06-28","1.ยาแนว 2.เก็บสีห้อง 3.เก็บสีเฟอร์นิเจอร์"],
  ["211",2025,"2025-06-28","1.ยาแนว 2.เก็บสีห้อง 3.เก็บสีเฟอร์นิเจอร์"],
  ["212",2025,"2025-06-28","1.ยาแนว 2.เก็บสีห้อง 3.เก็บสีเฟอร์นิเจอร์"],
  ["212",2026,"2026-04-26","1.ทาสี 2.ท่อน้ำทิ้ง 3.ทำความสะอาด"],
  ["214",2025,"2025-06-28","1.ยาแนว 2.เก็บสีห้อง 3.เก็บสีเฟอร์นิเจอร์"],
  ["215",2024,"2024-09-13","1.เปลี่ยนหัวฉีดชำระ"],
  ["215",2025,"2025-06-28","1.ยาแนว 2.เก็บสีห้อง 3.เก็บสีเฟอร์นิเจอร์"],
  ["311",2026,"2026-02-15","1.ทาสี 2.ทำความสะอาด 3.ล้างแอร์ 4.เปลี่ยนก๊อกน้ำล้างจาน+ท่อน้ำทิ้ง 5.ตาข่ายกันนก"],
  ["312",2024,"2024-08-28","1.เปลี่ยนสายชำระ 2.หัวฉีดชำระ"],
  ["312",2025,"2025-06-28","1.ยาแนว 2.เก็บสีห้อง 3.เก็บสีเฟอร์นิเจอร์"],
  ["314",2025,"2025-06-28","1.เปลี่ยนประตูห้องน้ำและอุปกรณ์ 2.ยาแนว 3.เก็บสีห้อง 4.เก็บสีเฟอร์นิเจอร์"],
  ["314",2026,"2026-02-15","1.ทำความสะอาด 2.ล้างแอร์ 3.เปลี่ยนก๊อกน้ำล้างจาน+ท่อน้ำทิ้ง 4.ยาแนว"],
  ["315",2024,"2024-05-25","1.ยาแนวอ่างล้างหน้า"],
  ["315",2024,"2024-09-15","1.ยาแนว 2.เก็บสีห้อง 3.เก็บสีเฟอร์นิเจอร์"],
  ["316",2024,"2024-07-06",""],
  ["316",2024,"","1.ยาแนว 2.เก็บสีห้อง 3.เก็บสีเฟอร์นิเจอร์ 4.เปลี่ยนหลอดไฟห้อง ด้านหน้า+ห้องน้ำ"],
  ["316",2025,"","1.ยาแนว 2.เก็บสีห้อง 3.เก็บสีเฟอร์นิเจอร์"],
  ["411",2026,"2026-02-15","1.ทาสี 2.ทำความสะอาด 3.ล้างแอร์ 4.ทาสี Furniture 5.เปลี่ยนหัว+สายฉีดชำระ 6.เปลี่ยนก๊อกน้ำล้างจาน+ท่อน้ำทิ้ง 7.ตาข่ายกันนก"],
  ["412",2025,"2025-06-12","1.เปลี่ยนเครื่องทำน้ำอุ่น 2.เปลี่ยนก๊อกอ่างล้างหน้า"],
  ["414",2023,"2023-07-05","1.เปลี่ยนก๊อกน้ำ"],
  ["414",2024,"","1.ยาแนว 2.เก็บสีห้อง 3.เก็บสีเฟอร์นิเจอร์"],
  ["415",2024,"2024-01-14","1.เปลี่ยนสายยางน้ำเข้าซิงค์ล้างจาน"],
  ["415",2024,"2024-09-13","1.เปลี่ยนหัวฉีดชำระ"],
  ["415",2025,"","1.ยาแนว 2.เก็บสีห้อง 3.เก็บสีเฟอร์นิเจอร์"],
  ["415",2026,"2026-03-01","1.ทาสี 2.ทำความสะอาด 3.ล้างแอร์ 4.ไฟเพดาน 1 ดวง"],
  ["416",2024,"2024-06-02","1.เปลี่ยนสายยางน้ำเข้าซิงค์ล้างจาน"],
  ["416",2024,"","1.ยาแนว 2.เก็บสีห้อง 3.เก็บสีเฟอร์นิเจอร์"],
  ["511",2023,"","1.เปลี่ยนสายยางน้ำฉีดชำระ"],
  ["511",2025,"","1.ยาแนว 2.เก็บสีห้อง 3.เก็บสีเฟอร์นิเจอร์"],
  ["512",2025,"","1.ยาแนว 2.เก็บสีห้อง 3.เก็บสีเฟอร์นิเจอร์"],
  ["514",2023,"2023-07-05","1.เปลี่ยนหัวฉีดชำระชักโครก 2.สายซิงค์ล้างจาน 3.เก็บสีห้อง"],
  ["514",2025,"","1.ยาแนว 2.เก็บสีห้อง 3.เก็บสีเฟอร์นิเจอร์"],
  ["514",2026,"2026-04-26","1.ทำความสะอาด 2.ล้างแอร์ 3.ทาสี"],
  ["515",2026,"2026-03-08","1.ทำความสะอาด 2.ล้างแอร์ 3.เปลี่ยนก๊อกน้ำล้างจาน+ท่อน้ำทิ้ง 4.ยาแนว 5.ทาสี"],
  ["516",2024,"2024-06-08",""],
  ["516",2024,"","1.ยาแนว 2.เก็บสีห้อง 3.เก็บสีเฟอร์นิเจอร์"],
  ["516",2025,"","1.ยาแนว 2.เก็บสีห้อง 3.เก็บสีเฟอร์นิเจอร์"],
  ["516",2026,"2026-04-26","1.ทำความสะอาด 2.ล้างแอร์ 3.ทาสี"],
];

/** งานซ่อมแซมตึกโดยรวมที่บันทึกไว้เดิม */
var SEED_BUILDING = [
  { year: 2023, zone: 'ดาดฟ้า/กันซึม', title: 'ทากันซึมดาดฟ้า', endDate: '', status: 'เสร็จสิ้น', note: 'ใช้สีกันซึม Nippon Roofshield 5G' },
  { year: 2023, zone: 'ท่อน้ำเสีย/ท่อระบายน้ำ', title: 'ล้างท่อน้ำเสียตึกทั้งอาคาร', endDate: '', status: 'เสร็จสิ้น', note: 'ครอบคลุมทั้ง 24 ห้อง' },
  { year: 2026, zone: 'ดาดฟ้า/กันซึม', title: 'ทากันซึมดาดฟ้า (รอบที่ 2)', endDate: '', status: 'เสร็จสิ้น', note: '' },
  { year: 2026, zone: 'ระบบน้ำประปา', title: 'ค่าติดตั้งการประปาส่วนภูมิภาค', endDate: '2026-08-07', status: 'เสร็จสิ้น', note: 'ค่าใช้จ่าย 3,036 บาท' }
];


/** รายรับ-รายจ่ายประจำเดือนของหอ 32 รายการ [วันที่, รายการ, จำนวนเงิน, หมายเหตุ] */
var SEED_FINANCE = [
  ["2026-01-19","ค่าน้ำประปา",677.36,"ค่าน้ำเดือน ธ.ค."],
  ["2026-01-25","ค่าอินเทอร์เน็ต",1923.86,""],
  ["2026-01-31","ค่าไฟฟ้า",8500.43,""],
  ["2026-02-10","รายรับค่าเช่า",82866.8,""],
  ["2026-02-19","ค่าน้ำประปา",629.98,"ค่าน้ำเดือน ม.ค."],
  ["2026-02-25","ค่าอินเทอร์เน็ต",1685.7,""],
  ["2026-03-10","ค่าไฟฟ้า",9121.35,""],
  ["2026-03-10","รายรับค่าเช่า",82731.8,""],
  ["2026-03-10","รายรับค่าเช่า",82879.1,""],
  ["2026-03-10","รายรับค่าเช่า",91298,""],
  ["2026-03-19","ค่าน้ำประปา",495.75,"ค่าน้ำเดือน ก.พ."],
  ["2026-04-07","ค่าอินเทอร์เน็ต",1602.86,""],
  ["2026-04-10","ค่าไฟฟ้า",10929.77,""],
  ["2026-04-19","ค่าน้ำประปา",548.87,"ค่าน้ำเดือน มี.ค."],
  ["2026-05-08","ค่าอินเทอร์เน็ต",1602.86,""],
  ["2026-05-11","ค่าไฟฟ้า",10487.01,""],
  ["2026-05-19","ค่าน้ำประปา",548.87,"ค่าน้ำเดือน เม.ย."],
  ["2026-05-20","รายรับค่าเช่า",93195,""],
  ["2026-05-25","ค่าอินเทอร์เน็ต",1602.86,""],
  ["2026-06-15","ค่าน้ำประปา",797.73,"ค่าน้ำเดือน พ.ค."],
  ["2026-06-25","ค่าอินเทอร์เน็ต",1602.86,""],
  ["2026-06-30","ค่าไฟฟ้า",15540.51,""],
  ["2026-07-19","ค่าน้ำประปา",1019.07,"ค่าน้ำเดือน มิ.ย."],
  ["2026-07-31","ค่าอินเทอร์เน็ต",1602.86,"[บัตรเครดิต]"],
  ["2026-08-02","ค่าอินเทอร์เน็ต",1602.86,"[บัตรเครดิต]"],
  ["2026-08-02","ค่าไฟฟ้า",17599.37,""],
  ["2026-08-10","รายรับค่าเช่า",119513,""],
  ["2026-08-16","ค่าน้ำประปา",1293.93,"ค่าน้ำเดือนกรกฎาคม"],
  ["2026-08-31","ค่าไฟฟ้า",14345.52,""],
  ["2026-09-10","รายรับค่าเช่า",123127,""],
  ["2026-10-06","ค่าไฟฟ้า",13151.54,""],
  ["2026-10-07","รายรับค่าเช่า",134952,""],
];

/* ------------------------------------------------------------------ */
/*  ตัวรันการนำเข้า                                                     */
/* ------------------------------------------------------------------ */

/**
 * นำเข้าข้อมูลเดิมทั้งหมด — รันครั้งเดียวหลัง setupSystem()
 * ถ้าอยากรันซ้ำ ให้ลบ Property 'SEEDED_V1' ก่อน (หรือเรียก resetSeedFlag())
 */
function seedHistoricalData() {
  if (props_().getProperty(SEED_FLAG) === 'done') {
    var already = 'นำเข้าข้อมูลเดิมไปแล้ว — ถ้าต้องการนำเข้าซ้ำ ให้รัน resetSeedFlag() ก่อน';
    alert_(already);
    return already;
  }

  setupSystem();

  // กันข้อมูลซ้ำ: ถ้าชีตมีข้อมูลอยู่แล้ว (เช่นได้ไฟล์ที่เตรียมมาให้) ไม่ต้องนำเข้าอีก
  var existing = readRows_(SHEETS.PURCHASES).length + readRows_(SHEETS.DEBT_PAYMENTS).length;
  if (existing > 0) {
    props_().setProperty(SEED_FLAG, 'done');
    var msg0 = 'ชีตนี้มีข้อมูลอยู่แล้ว (' + existing + ' รายการ) จึงข้ามการนำเข้าเพื่อไม่ให้ข้อมูลซ้ำ\n\n' +
               'ถ้าต้องการนำเข้าใหม่จริง ๆ ให้ลบข้อมูลในชีตก่อน แล้วรัน resetSeedFlag() ตามด้วย seedHistoricalData()';
    alert_(msg0);
    return msg0;
  }

  var stat = {
    debts: seedDebts_(),
    payments: seedDebtPayments_(),
    purchases: seedPurchases_(),
    ac: seedAc_(),
    roomRepairs: seedRoomRepairs_(),
    building: seedBuilding_(),
    finance: seedFinance_(),
    assets: seedAssetsFromPurchases_()
  };

  props_().setProperty(SEED_FLAG, 'done');
  logActivity_('seed', 'ทั้งระบบ', stat);

  var msg = 'นำเข้าข้อมูลเดิมเรียบร้อย\n\n' +
    '• ก้อนหนี้: ' + stat.debts + ' รายการ\n' +
    '• รายการโอนใช้หนี้: ' + stat.payments + ' รายการ\n' +
    '• รายการซื้อของ: ' + stat.purchases + ' รายการ\n' +
    '• ล้างแอร์: ' + stat.ac + ' ครั้ง\n' +
    '• ซ่อมแซมตามห้อง: ' + stat.roomRepairs + ' รายการ\n' +
    '• ซ่อมแซมตึกโดยรวม: ' + stat.building + ' รายการ\n' +
    '• รายรับ-รายจ่ายรายเดือน: ' + stat.finance + ' รายการ\n' +
    '• ทรัพย์สินประจำห้อง: ' + stat.assets + ' รายการ';
  alert_(msg);
  return msg;
}

function resetSeedFlag() {
  props_().deleteProperty(SEED_FLAG);
  return 'ล้าง flag แล้ว — เรียก seedHistoricalData() ได้อีกครั้ง (ระวังข้อมูลซ้ำ)';
}

function seedDebts_() {
  var rows = SEED_DEBTS.map(function (d) {
    return {
      id: uid_('DEBT'), ledger: d.ledger, title: d.title, parentId: '', creditor: d.creditor,
      startDate: d.startDate, principal: d.principal, interestPerMonth: d.interestPerMonth,
      dueDay: d.dueDay, planPerMonth: d.planPerMonth, status: d.status,
      note: d.note, updatedAt: new Date()
    };
  });

  // เงินยืมป้าตาคือทุนที่ใช้ซื้อที่ดิน จึงเป็นส่วนหนึ่งของหนี้ซื้อที่ดิน ไม่ใช่หนี้อีกก้อน
  var land = null, pata = null;
  rows.forEach(function (d) {
    if (!land && d.title.indexOf('ซื้อที่ดิน') >= 0) land = d;
    if (!pata && d.title.indexOf('ป้าตา') >= 0) pata = d;
  });
  if (land && pata) pata.parentId = land.id;

  return bulkInsert_(SHEETS.DEBTS, rows);
}

function seedDebtPayments_() {
  var main = SEED_DEBT_PAYMENTS.map(function (p) {
    return {
      id: uid_('PAY'), debtId: '', ledger: 'หนี้หลัก',
      payDate: p.payDate, year: Number(p.payDate.slice(0, 4)),
      installment: p.installment, principal: p.amount, interest: 0, amount: p.amount,
      channel: 'โอนธนาคาร', payer: '', slips: [],
      note: 'นำเข้าจากชีตเดิม', updatedAt: new Date()
    };
  });
  var sub = SEED_INTEREST_PAYMENTS.map(function (p) {
    return {
      id: uid_('PAY'), debtId: '', ledger: 'หนี้รอง',
      payDate: p.payDate, year: Number(p.payDate.slice(0, 4)),
      installment: '', principal: 0, interest: p.amount, amount: p.amount,
      channel: 'โอน QR', payer: '', slips: [],
      note: 'ดอกเบี้ยป้าตา — นำเข้าจากชีตเดิม', updatedAt: new Date()
    };
  });
  return bulkInsert_(SHEETS.DEBT_PAYMENTS, main.concat(sub));
}

function seedPurchases_() {
  var rows = SEED_PURCHASES.map(function (p) {
    var buyDate = p[0], year = p[1], item = p[2], qty = p[3],
        price = p[4], vendor = p[5], category = p[6], warrantyMonths = p[7];
    var end = '';
    if (buyDate && warrantyMonths && warrantyMonths < 900) {
      end = toIsoDate_(addMonths_(buyDate, warrantyMonths));
    }
    return {
      id: uid_('BUY'), buyDate: buyDate, year: year, item: item, category: category,
      qty: qty, unit: '', price: price, vendor: vendor, payer: '',
      warrantyMonths: (warrantyMonths && warrantyMonths >= 900) ? null : warrantyMonths,
      warrantyEnd: end, room: '', photos: [], slips: [],
      note: (warrantyMonths && warrantyMonths >= 900) ? 'รับประกันตลอดอายุการใช้งาน' : '',
      updatedAt: new Date()
    };
  });
  return bulkInsert_(SHEETS.PURCHASES, rows);
}

function seedAc_() {
  var perRoomYear = {};
  var rows = SEED_AC.map(function (a) {
    var room = a[0], date = a[1];
    var year = Number(date.slice(0, 4));
    var key = room + '|' + year;
    perRoomYear[key] = (perRoomYear[key] || 0) + 1;
    return {
      id: uid_('AC'), room: room, year: year, round: perRoomYear[key],
      bookDate: date, serviceDate: date, status: 'ดำเนินการแล้ว',
      technician: '', cost: null, photos: [],
      note: 'นำเข้าจากชีตเดิม', updatedAt: new Date()
    };
  });
  return bulkInsert_(SHEETS.AC_SERVICE, rows);
}

function seedRoomRepairs_() {
  var rows = SEED_ROOM_REPAIRS.map(function (r) {
    var room = r[0], year = r[1], date = r[2], items = r[3];

    // ชีตเดิมเขียนรวมบรรทัดเดียวว่า "1.ยาแนว 2.เก็บสีห้อง" — เก็บเป็นเช็คลิสต์เลย
    // งานเก่าทั้งหมดซ่อมจบไปแล้ว จึงติ๊กครบทุกข้อ
    var todo = parseTodo_(items);
    todo.forEach(function (t) { t.done = true; });

    return {
      id: uid_('FIX'), room: room, year: year,
      reportDate: '', bookDate: date, repairDate: date,
      category: guessRepairCategory_(items),
      // ชีตเดิมบางแถวไม่ได้ระบุรายการ — ปล่อยว่างไว้ ไม่ใส่ข้อความแทน
      // ไม่งั้นข้อความนั้นจะกลายเป็นงานค้างหนึ่งข้อในเช็คลิสต์
      items: todo.length ? formatTodo_(todo) : '',
      priority: 'ปกติ', status: 'เสร็จสิ้น', technician: '', cost: null,
      photosBefore: [], photosAfter: [],
      note: date ? 'นำเข้าจากชีตเดิม' : 'นำเข้าจากชีตเดิม (ชีตเดิมระบุเฉพาะปี ไม่มีวันที่)',
      updatedAt: new Date()
    };
  });
  return bulkInsert_(SHEETS.ROOM_REPAIRS, rows);
}

function guessRepairCategory_(text) {
  var s = String(text || '');
  if (/ก๊อก|ท่อน้ำ|ซิงค์|ฉีดชำระ|สายชำระ|ชักโครก|อ่างล้าง|ยาแนว/.test(s)) return 'ระบบน้ำ/สุขภัณฑ์';
  if (/น้ำอุ่น/.test(s)) return 'เครื่องทำน้ำอุ่น';
  if (/แอร์/.test(s)) return 'แอร์';
  if (/หลอดไฟ|ไฟเพดาน|ไฟฟ้า/.test(s)) return 'ระบบไฟฟ้า';
  if (/ประตู|กุญแจ|ลูกบิด/.test(s)) return 'ประตู/หน้าต่าง/กุญแจ';
  if (/สี|ทาสี|ฝ้า|ผนัง/.test(s)) return 'สี/ผนัง/ฝ้า';
  if (/เฟอร์นิเจอร์|ชั้นวาง|เตียง|โต๊ะ/.test(s)) return 'เฟอร์นิเจอร์';
  if (/ทำความสะอาด/.test(s)) return 'ทำความสะอาด';
  return 'อื่น ๆ';
}

function seedBuilding_() {
  var rows = SEED_BUILDING.map(function (b) {
    return {
      id: uid_('BLD'), year: b.year, zone: b.zone, title: b.title,
      bookDate: '', startDate: '', endDate: b.endDate, status: b.status,
      contractor: '', cost: null, nextDue: '', photos: [], slips: [],
      note: b.note, updatedAt: new Date()
    };
  });
  return bulkInsert_(SHEETS.BUILDING_REPAIRS, rows);
}

/**
 * สร้างทะเบียนทรัพย์สินประจำห้องจากรายการซื้อของที่เป็นเครื่องใช้ไฟฟ้าติดห้อง
 * (แอร์ 21 ตัว, เครื่องทำน้ำอุ่น, ตู้เย็น — ซื้อเป็นล็อตปี 2020)
 * ใส่เป็นโครงว่างให้เจ้าของกรอกยี่ห้อ/ซีเรียลเพิ่มภายหลัง
 */
function seedAssetsFromPurchases_() {
  var rows = [];
  ROOMS.forEach(function (room) {
    rows.push(asset_(room, 'เครื่องปรับอากาศ', 'Daikin', '2020-07-05'));
    rows.push(asset_(room, 'เครื่องทำน้ำอุ่น', 'Sharp WH-34', '2020-09-09'));
    rows.push(asset_(room, 'ตู้เย็น', 'Toshiba GR-B22KP', '2020-09-09'));
  });
  return bulkInsert_(SHEETS.ASSETS, rows);
}

function asset_(room, name, brand, installDate) {
  return {
    id: uid_('AST'), room: room, name: name, brand: brand, serial: '',
    installDate: installDate, purchaseId: '', warrantyEnd: '',
    status: 'ใช้งานปกติ', note: 'สร้างอัตโนมัติตอนนำเข้าข้อมูล — แก้ไขได้', updatedAt: new Date()
  };
}

function seedFinance_() {
  var rows = SEED_FINANCE.map(function (f) {
    var date = f[0], kind = f[1], amount = f[2], note = f[3];
    var d = toDate_(date);
    return {
      id: uid_('FIN'), date: date, year: d.getFullYear(), month: d.getMonth() + 1,
      flow: isIncome_(kind) ? 'รายรับ' : 'รายจ่าย', kind: kind, amount: amount,
      billMonth: note.replace(/^ค่าน้ำเดือน\s*/, ''), channel: 'โอน QR', slips: [],
      note: note, updatedAt: new Date()
    };
  });
  return bulkInsert_(SHEETS.FINANCE, rows);
}


/* ══════════════════════════════════════════════════════════════
   Finance.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * Finance.gs — รายรับ-รายจ่ายประจำเดือนของหอพัก
 *   ค่าเช่าที่เก็บได้ · ค่าไฟ · ค่าน้ำ · ค่าเน็ต · ภาษี · ค่าธรรมเนียม
 * ใช้ดูกำไรขาดทุนจากการดำเนินงานจริงในแต่ละเดือน/ปี
 */

function isIncome_(kind) {
  return INCOME_KINDS.indexOf(String(kind)) >= 0;
}

function listFinance_(year, kind) {
  var rows = readRows_(SHEETS.FINANCE);
  if (year && year !== 'all') {
    rows = rows.filter(function (r) { return String(r.year || yearOf_(r.date)) === String(year); });
  }
  if (kind && kind !== 'all') rows = rows.filter(function (r) { return r.kind === kind; });
  rows.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
  var links = typeof billPayFinanceLinks_ === 'function' ? billPayFinanceLinks_() : {};
  return rows.map(function (r) { r.slipRefs = toFileRefs_(r.slips); if (links[String(r.id)]) r.rcNo = links[String(r.id)]; return r; });
}

var TH_MONTH_NAMES = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
                      'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

function financeSummary_(year) {
  var all = readRows_(SHEETS.FINANCE);
  var scope = (year && year !== 'all')
    ? all.filter(function (r) { return String(r.year || yearOf_(r.date)) === String(year); })
    : all;

  var income = sum_(scope.filter(function (r) { return isIncome_(r.kind); }), function (r) { return r.amount; });
  var expense = sum_(scope.filter(function (r) { return !isIncome_(r.kind); }), function (r) { return r.amount; });

  // แยกรายเดือน
  var byMonthMap = {};
  scope.forEach(function (r) {
    var m = r.month || (toDate_(r.date) ? toDate_(r.date).getMonth() + 1 : null);
    if (!m) return;
    if (!byMonthMap[m]) byMonthMap[m] = { month: Number(m), label: TH_MONTH_NAMES[m - 1], income: 0, expense: 0 };
    var amt = toNumber_(r.amount) || 0;
    if (isIncome_(r.kind)) byMonthMap[m].income += amt; else byMonthMap[m].expense += amt;
  });
  var byMonth = [];
  for (var m = 1; m <= 12; m++) {
    var row = byMonthMap[m] || { month: m, label: TH_MONTH_NAMES[m - 1], income: 0, expense: 0 };
    row.net = round2_(row.income - row.expense);
    row.income = round2_(row.income);
    row.expense = round2_(row.expense);
    byMonth.push(row);
  }

  // แยกตามรายการ
  var byKindMap = {};
  scope.forEach(function (r) {
    var k = r.kind || 'ค่าใช้จ่ายอื่น ๆ';
    if (!byKindMap[k]) byKindMap[k] = { kind: k, total: 0, count: 0, income: isIncome_(k) };
    byKindMap[k].total += toNumber_(r.amount) || 0;
    byKindMap[k].count++;
  });
  var byKind = Object.keys(byKindMap).map(function (k) { return byKindMap[k]; })
    .sort(function (a, b) { return b.total - a.total; });

  // แยกตามปี
  var byYearMap = {};
  all.forEach(function (r) {
    var y = r.year || yearOf_(r.date);
    if (!y) return;
    if (!byYearMap[y]) byYearMap[y] = { year: Number(y), income: 0, expense: 0 };
    var amt = toNumber_(r.amount) || 0;
    if (isIncome_(r.kind)) byYearMap[y].income += amt; else byYearMap[y].expense += amt;
  });
  var byYear = Object.keys(byYearMap).map(function (k) {
    var y = byYearMap[k];
    y.net = round2_(y.income - y.expense);
    y.income = round2_(y.income); y.expense = round2_(y.expense);
    return y;
  }).sort(function (a, b) { return b.year - a.year; });

  var monthsWithData = byMonth.filter(function (m) { return m.income || m.expense; }).length;

  return {
    year: year || 'all',
    years: uniqueYears_(all, ['date']),
    income: round2_(income),
    expense: round2_(expense),
    net: round2_(income - expense),
    margin: income > 0 ? round2_((income - expense) / income * 100) : 0,
    avgIncome: monthsWithData ? round2_(income / monthsWithData) : 0,
    avgExpense: monthsWithData ? round2_(expense / monthsWithData) : 0,
    monthsWithData: monthsWithData,
    count: scope.length,
    byMonth: byMonth,
    byKind: byKind,
    byYear: byYear
  };
}

function saveFinance_(obj) {
  obj.date = cleanDate_(obj.date, 'วันที่', true);
  var d = toDate_(obj.date);
  obj.year = d.getFullYear();
  obj.month = d.getMonth() + 1;
  obj.flow = isIncome_(obj.kind) ? 'รายรับ' : 'รายจ่าย';
  obj.updatedAt = new Date();

  if (obj.id) {
    var found = findRow_(SHEETS.FINANCE, obj.id);
    if (found) {
      logActivity_('แก้ไขรายรับ-รายจ่าย', obj.id, obj.kind + ' ' + obj.amount);
      return updateRow_(SHEETS.FINANCE, found._row, Object.assign({}, found, obj));
    }
  }
  obj.id = obj.id || uid_('FIN');
  logActivity_('เพิ่มรายรับ-รายจ่าย', obj.id, obj.kind + ' ' + obj.amount);
  return insertRow_(SHEETS.FINANCE, obj);
}

function deleteFinance_(id) {
  var found = findRow_(SHEETS.FINANCE, id);
  if (!found) throw new Error('ไม่พบรายการ: ' + id);
  deleteRow_(SHEETS.FINANCE, found._row, found);
  logActivity_('ลบรายรับ-รายจ่าย', id, found.kind);
  return true;
}

/** บิลที่ยังไม่ได้บันทึกของเดือนปัจจุบัน — ใช้เตือนบนแดชบอร์ด */
function missingBills_() {
  var now = new Date();
  var y = now.getFullYear(), m = now.getMonth() + 1;
  var rows = readRows_(SHEETS.FINANCE).filter(function (r) {
    return String(r.year) === String(y) && String(r.month) === String(m);
  });
  var have = {};
  rows.forEach(function (r) { have[r.kind] = true; });
  var expect = ['รายรับค่าเช่า', 'ค่าไฟฟ้า', 'ค่าน้ำประปา', 'ค่าอินเทอร์เน็ต'];
  return {
    year: y, month: m, label: TH_MONTH_NAMES[m - 1] + ' ' + displayYear_(y),
    missing: expect.filter(function (k) { return !have[k]; })
  };
}


/* ══════════════════════════════════════════════════════════════
   Migrate.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * Migrate.gs — ย้ายโครงสร้างคอลัมน์เมื่ออัปเดตโค้ด โดยไม่ทำข้อมูลเดิมหาย
 *
 * ปัญหาที่ต้องแก้: ถ้าเพิ่ม/ลบ/สลับคอลัมน์ใน SCHEMA แล้วเขียนหัวตารางทับเฉย ๆ
 * ข้อมูลในแถวเดิมจะเลื่อนไปอยู่ผิดคอลัมน์ทันที ตัวนี้จึงอ่านข้อมูลเดิม
 * "โดยอ้างจากชื่อหัวตาราง" แล้วเขียนกลับตามลำดับใหม่
 */

/** เรียกทุกครั้งที่ติดตั้ง — ทำงานจริงเฉพาะตอนรุ่นโครงสร้างเปลี่ยน */
function runMigrations_() {
  var from = Number(props_().getProperty('SCHEMA_VERSION') || 0);
  if (from >= SCHEMA_VERSION) return { migrated: false, from: from, to: SCHEMA_VERSION };

  // หลัง deploy ถ้ามีคนเปิดเว็บพร้อมกันสองเครื่อง ทั้งคู่จะเข้ามาย้ายข้อมูลพร้อมกัน
  // การย้ายบางรุ่นล้างทั้งชีตแล้วเขียนใหม่ ถ้าซ้อนกันแถวหายหรือซ้ำได้ — ให้ทำทีละคนเท่านั้น
  return withScriptLock_(function () {
    // คนก่อนหน้าอาจย้ายเสร็จไปแล้วระหว่างที่รอล็อก
    from = Number(props_().getProperty('SCHEMA_VERSION') || 0);
    if (from >= SCHEMA_VERSION) return { migrated: false, from: from, to: SCHEMA_VERSION };

    var snapshot = snapshotBeforeMigrate_(from);

    var done = [];
    if (from < 2) done.push(migrateV2SplitPayment_());
    if (from < 3) done.push(migrateV3DebtParent_());
    if (from < 4) done.push(migrateV4Users_());
    if (from < 5) done.push(migrateV5RefreshRate_());
    if (from < 7) done.push(migrateV7RepairTodo_());
    if (from < 8) done.push(migrateV8ChristianYear_());
    if (from < 9) done.push(migrateV9InstallmentText_());
    if (from < 10) done.push(migrateV10ShareConstruction_());
    if (snapshot) done.unshift('สำเนาก่อนย้าย: ' + snapshot);

    props_().setProperty('SCHEMA_VERSION', String(SCHEMA_VERSION));
    logActivity_('ย้ายโครงสร้างข้อมูล', from + ' → ' + SCHEMA_VERSION, done);
    return { migrated: true, from: from, to: SCHEMA_VERSION, steps: done };
  }, 120000);
}

/**
 * ทำสำเนาไฟล์ Google Sheet ทั้งไฟล์ (ค่าดิบทุกช่อง) ไว้ในโฟลเดอร์สำรองก่อนย้ายข้อมูล
 * ถ้าการย้ายรุ่นไหนพลาด ยังเปิดสำเนานี้ดูหรือคัดลอกกลับได้ครบ
 * ไม่ใช้ exportAll_ เพราะมันอ่านผ่านโครงคอลัมน์ใหม่ คอลัมน์เก่าที่กำลังจะย้ายจะไม่ติดไปด้วย
 * ติดตั้งครั้งแรก (ยังไม่มีข้อมูล) ไม่ต้องทำ · ทำไม่สำเร็จก็ย้ายต่อ (แอปต้องใช้งานได้) แต่จดไว้
 */
function snapshotBeforeMigrate_(from) {
  if (!from) return '';
  try {
    var name = 'สำเนาก่อนย้ายข้อมูล-รุ่น' + from + '-' +
      Utilities.formatDate(new Date(), APP.TIMEZONE, 'yyyy-MM-dd-HHmm');
    // สร้างไฟล์ชีตใหม่แล้วคัดลอกทีละแผ่น — ไม่ใช้ makeCopy ทั้งไฟล์
    // เพราะ makeCopy คัดลอกโค้ด Apps Script ที่ผูกกับชีตไปด้วย ทุกครั้งที่ย้ายข้อมูล
    // จะเกิดโปรเจกต์ชื่อเดียวกันเพิ่มอีกอันในรายการโปรเจกต์ จนไม่รู้ว่าอันไหนของจริง
    // แผ่น Sessions ไม่คัดลอก (มีรหัสการเข้าใช้งานที่ยังใช้ได้อยู่ ไม่ควรไปอยู่ในไฟล์สำรอง)
    var src = getSpreadsheet_();
    var dest = SpreadsheetApp.create(name);
    var blank = dest.getSheets();
    src.getSheets().forEach(function (sh) {
      if (!exportable_(sh.getName())) return;
      sh.copyTo(dest).setName(sh.getName());
    });
    blank.forEach(function (sh) { if (dest.getSheets().length > 1) dest.deleteSheet(sh); });
    try { DriveApp.getFileById(dest.getId()).moveTo(backupFolder_()); } catch (e) { /* อยู่ที่ My Drive ก็ยังใช้กู้ได้ */ }
    return name;
  } catch (e) {
    console.warn('snapshotBeforeMigrate_: ' + e);
    return '';
  }
}

/**
 * รุ่น 2 — แยก "จำนวนเงิน + ประเภทการชำระ" ออกเป็น "เงินต้น" กับ "ดอกเบี้ย"
 *
 *   ประเภทเดิม = ดอกเบี้ย        → ดอกเบี้ย = ยอดเดิม
 *   ประเภทเดิม = ค่าธรรมเนียม    → ดอกเบี้ย = ยอดเดิม (ต่อท้ายหมายเหตุไว้)
 *   ประเภทเดิม = เงินต้น / ว่าง   → เงินต้น = ยอดเดิม
 */
function migrateV2SplitPayment_() {
  var name = SHEETS.DEBT_PAYMENTS;
  var old = readByHeader_(name);
  if (!old) return name + ': ไม่มีชีต ข้ามไป';

  var rows = old.rows.map(function (r) {
    var amt = toNumber_(r['จำนวนเงิน']);
    if (amt === null) amt = toNumber_(r['รวมที่โอน']);
    var kind = String(r['ประเภทการชำระ'] || '').trim();

    var principal = toNumber_(r['เงินต้น']);
    var interest = toNumber_(r['ดอกเบี้ย']);

    // ถ้ายังไม่เคยแยก ให้แยกจากประเภทเดิม
    if (principal === null && interest === null) {
      if (kind === 'ดอกเบี้ย' || kind === 'ค่าธรรมเนียม') { interest = amt; principal = 0; }
      else { principal = amt; interest = 0; }
    }
    principal = principal || 0;
    interest = interest || 0;

    var note = String(r['หมายเหตุ'] || '');
    if (kind === 'ค่าธรรมเนียม' && note.indexOf('ค่าธรรมเนียม') < 0) {
      note = (note ? note + ' · ' : '') + 'เดิมบันทึกเป็นค่าธรรมเนียม';
    }

    return {
      id: r['รหัส'], debtId: r['รหัสหนี้'], ledger: r['ประเภทบัญชี'],
      payDate: r['วันที่ชำระ'], year: r['ปี (ค.ศ.)'], installment: r['งวดที่'],
      principal: principal, interest: interest, amount: round2_(principal + interest),
      channel: r['ช่องทาง'], payer: r['ผู้ชำระ'], slips: r['สลิปการโอน'],
      note: note, updatedAt: r['แก้ไขล่าสุด']
    };
  });

  rewriteSheet_(name, rows);
  return name + ': แยกเงินต้น/ดอกเบี้ย ' + rows.length + ' รายการ';
}

/**
 * รุ่น 3 — ก้อนหนี้ผูกกันเป็นแม่-ลูกได้ (คอลัมน์ "เป็นส่วนหนึ่งของ")
 *
 * ผูกให้อัตโนมัติ: เงินยืมป้าตา เป็นส่วนหนึ่งของหนี้ซื้อที่ดิน
 * เพราะเงินก้อนนั้นคือทุนที่ใช้ซื้อที่ดิน ไม่ใช่หนี้เพิ่มอีกก้อน
 */
function migrateV3DebtParent_() {
  var name = SHEETS.DEBTS;
  var old = readByHeader_(name);
  if (!old) return name + ': ไม่มีชีต ข้ามไป';

  var rows = old.rows.map(function (r) {
    return {
      id: r['รหัส'], ledger: r['ประเภทบัญชี'], title: r['รายการหนี้'],
      parentId: r['เป็นส่วนหนึ่งของ'] || '',
      creditor: r['เจ้าหนี้'], startDate: r['วันที่ก่อหนี้'],
      principal: r['ยอดหนี้ตั้งต้น'], interestPerMonth: r['ดอกเบี้ย/เดือน'],
      dueDay: r['กำหนดชำระ (วันที่)'], planPerMonth: r['ยอดผ่อนต่อเดือน'],
      status: r['สถานะ'], note: r['หมายเหตุ'], updatedAt: r['แก้ไขล่าสุด']
    };
  });

  var land = null, pata = null;
  rows.forEach(function (d) {
    var t = String(d.title || '');
    if (!land && t.indexOf('ซื้อที่ดิน') >= 0) land = d;
    if (!pata && t.indexOf('ป้าตา') >= 0) pata = d;
  });
  var linked = '';
  if (land && pata && !String(pata.parentId || '').trim() && land.id !== pata.id) {
    pata.parentId = land.id;
    linked = ' · ผูก "' + pata.title + '" เข้ากับ "' + land.title + '"';
  }

  rewriteSheet_(name, rows);
  return name + ': เพิ่มคอลัมน์แม่-ลูก ' + rows.length + ' รายการ' + linked;
}

/* ------------------------------------------------------------------ */
/*  ตัวช่วย                                                            */
/* ------------------------------------------------------------------ */

/**
 * อ่านทั้งชีตโดยใช้ "หัวตารางที่มีอยู่จริง" เป็นกุญแจ
 * คืน null ถ้ายังไม่มีชีตนั้น
 */
function readByHeader_(name) {
  var ss = getSpreadsheet_();
  var sh = ss.getSheetByName(name);
  if (!sh) return null;

  var lastRow = sh.getLastRow();
  var lastCol = sh.getLastColumn();
  if (lastRow < 1 || lastCol < 1) return { headers: [], rows: [] };

  var headers = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h).trim(); });
  var values = lastRow > 1 ? sh.getRange(2, 1, lastRow - 1, lastCol).getValues() : [];

  var rows = [];
  values.forEach(function (row) {
    if (row.every(function (v) { return v === '' || v === null; })) return;
    var o = {};
    headers.forEach(function (h, i) { if (h) o[h] = row[i]; });
    rows.push(o);
  });
  return { headers: headers, rows: rows };
}

/**
 * เขียนทั้งชีตใหม่ตามลำดับคอลัมน์ปัจจุบันของ SCHEMA
 * เข้าถึงชีตตรง ๆ ไม่ผ่าน ensureSheet_ เพราะตอนนี้กำลังย้ายข้อมูลอยู่
 * ถ้าเรียก ensureSheet_ จะไปกระตุ้นการย้ายซ้อนกันเอง
 */
function rewriteSheet_(name, objects) {
  var ss = getSpreadsheet_();
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  var cols = SCHEMA[name];

  var lastRow = sh.getLastRow();
  var lastCol = Math.max(sh.getLastColumn(), cols.length);
  if (lastRow > 0) sh.getRange(1, 1, lastRow, lastCol).clearContent();

  writeHeaderRow_(sh, cols.map(function (c) { return c.label; }));
  if (objects.length) {
    var matrix = objects.map(function (o) {
      return cols.map(function (c) { return serializeValue_(o[c.key], c.type); });
    });
    sh.getRange(2, 1, matrix.length, cols.length).setValues(matrix);
  }
  syncNoteSheet_(name);
  return objects.length;
}

/* ================================================================== */
/*  REPAIR — กู้ข้อมูลที่คอลัมน์เลื่อน                                   */
/* ================================================================== */

/**
 * แก้อาการ "ยอดกลายเป็น 0 และข้อมูลเลื่อนคอลัมน์"
 *
 * สาเหตุ: โค้ดรุ่นก่อนเขียนหัวตารางใหม่ทับ "ก่อน" ที่ตัวย้ายข้อมูลจะได้อ่าน
 * ตัวย้ายจึงอ่านชื่อหัวใหม่ไปเทียบกับข้อมูลตำแหน่งเก่า ทุกคอลัมน์เลยเลื่อนไป 1 ช่อง
 *
 * ตัวนี้จะ
 *   1. สำรองสภาพปัจจุบันลง Drive ก่อนแตะอะไรทั้งสิ้น
 *   2. เลื่อนคอลัมน์กลับที่เดิม
 *   3. กู้ค่าที่หายระหว่างทาง (เงินต้น/ดอกเบี้ย และช่องทาง) จากข้อมูลตั้งต้น
 *   4. ตรวจยอดแล้วรายงานผล
 *
 * รันซ้ำได้ ถ้าไม่มีอะไรเสียจะไม่แตะข้อมูล
 */
function REPAIR() {
  var report = [];
  var backup = null;
  try { backup = backupToDrive_(); } catch (e) { report.push('⚠️ สำรองข้อมูลก่อนซ่อมไม่สำเร็จ: ' + e.message); }
  if (backup) report.push('💾 สำรองสภาพปัจจุบันไว้แล้ว: ' + backup.name);

  report.push(repairDebtsSheet_());
  report.push(repairPaymentsSheet_());

  props_().setProperty('SCHEMA_VERSION', String(SCHEMA_VERSION));

  var main = debtSummary_(LEDGER_MAIN, 'all');
  var sub = debtSummary_(LEDGER_SUB, 'all');
  report.push('');
  report.push('ตรวจยอดหลังซ่อม');
  report.push('  ยอดหนี้หลัก   ' + fmtMoney_(main.totalDebt) + (Math.round(main.totalDebt) === 13151000 ? '  ✅' : '  ⚠️ ควรเป็น 13,151,000'));
  report.push('  ชำระแล้ว      ' + fmtMoney_(main.paid) + (Math.round(main.paid) === 5049654 ? '  ✅' : '  ⚠️ ควรเป็น 5,049,654'));
  report.push('  ยอดหนี้รอง    ' + fmtMoney_(sub.totalDebt) + (Math.round(sub.totalDebt) === 1000000 ? '  ✅' : '  ⚠️ ควรเป็น 1,000,000'));
  report.push('  ดอกเบี้ยที่จ่าย ' + fmtMoney_(sub.interestPaid));

  logActivity_('ซ่อมข้อมูลที่คอลัมน์เลื่อน', '', report.join(' | '));
  return alert_('ซ่อมข้อมูลเรียบร้อย\n\n' + report.join('\n'));
}

/**
 * ชีตก้อนหนี้: ค่าทุกช่องเลื่อนไป 1 ตำแหน่งตั้งแต่คอลัมน์ "เป็นส่วนหนึ่งของ"
 *
 * ต้องอ่านค่าดิบจากชีตตรง ๆ ไม่ผ่าน readRows_ เพราะ readRows_ จะแปลงชนิดข้อมูล
 * ตาม SCHEMA เช่นบังคับช่องเงินให้เป็นตัวเลข ข้อความอย่าง "กำลังผ่อน"
 * ที่บังเอิญไปตกอยู่ในช่องเงินจะถูกทิ้งกลายเป็นค่าว่างตั้งแต่ตอนอ่าน
 */
function repairDebtsSheet_() {
  var name = SHEETS.DEBTS;
  var raw = readByHeader_(name);
  if (!raw || !raw.rows.length) return 'ก้อนหนี้: ไม่มีข้อมูล ข้ามไป';

  var ids = {};
  raw.rows.forEach(function (r) { ids[String(r['รหัส'])] = true; });
  var shifted = raw.rows.some(function (r) {
    var p = String(r['เป็นส่วนหนึ่งของ'] || '').trim();
    return p && !ids[p];          // ค่าที่ไม่ใช่รหัสก้อนหนี้ = ค่าที่เลื่อนมา
  });
  if (!shifted) return 'ก้อนหนี้: ปกติดี ไม่ต้องซ่อม';

  var fixed = raw.rows.map(function (r) {
    return {
      id: r['รหัส'], ledger: r['ประเภทบัญชี'], title: r['รายการหนี้'],
      parentId: '',
      creditor: r['เป็นส่วนหนึ่งของ'],
      startDate: r['เจ้าหนี้'],
      principal: sheetSerialToNumber_(r['วันที่ก่อหนี้']),
      interestPerMonth: r['ยอดหนี้ตั้งต้น'],
      dueDay: r['ดอกเบี้ย/เดือน'],
      planPerMonth: r['กำหนดชำระ (วันที่)'],
      status: r['ยอดผ่อนต่อเดือน'],
      note: r['สถานะ'],
      updatedAt: r['หมายเหตุ']
    };
  });

  // ผูกเงินยืมป้าตาเข้ากับหนี้ซื้อที่ดินอีกครั้ง
  var land = null, pata = null;
  fixed.forEach(function (d) {
    var t = String(d.title || '');
    if (!land && t.indexOf('ซื้อที่ดิน') >= 0) land = d;
    if (!pata && t.indexOf('ป้าตา') >= 0) pata = d;
  });
  if (land && pata && land !== pata) pata.parentId = land.id;

  rewriteSheet_(name, fixed);
  applyFormatting_(name);
  return 'ก้อนหนี้: เลื่อนคอลัมน์กลับที่เดิม ' + fixed.length + ' รายการ';
}

/**
 * ยอดตั้งต้นถูกจับใส่ช่องวันที่ Google Sheets เลยเก็บเป็นวันที่ไปแล้ว
 * แปลงกลับเป็นตัวเลขด้วยหลักเลขลำดับวันของ Sheets (นับจาก 30 ธ.ค. 1899)
 */
function sheetSerialToNumber_(v) {
  var n = toNumber_(v);
  if (n !== null) return n;
  var d = toDate_(v);
  if (!d) return null;
  var days = Math.round((d.getTime() - Date.UTC(1899, 11, 30)) / 86400000);
  return days > 0 ? days : null;
}

/** ชีตรายการชำระ: ช่องทาง/ผู้ชำระ/สลิป/หมายเหตุ เลื่อนไป 1 ตำแหน่ง (อ่านค่าดิบเช่นกัน) */
function repairPaymentsSheet_() {
  var name = SHEETS.DEBT_PAYMENTS;
  var raw = readByHeader_(name);
  if (!raw || !raw.rows.length) return 'รายการชำระ: ไม่มีข้อมูล ข้ามไป';

  // สัญญาณของการเลื่อน: ช่องหมายเหตุกลายเป็นวันที่ และช่องแก้ไขล่าสุดว่าง
  var suspicious = raw.rows.filter(function (r) {
    return !String(r['แก้ไขล่าสุด'] || '').trim() && !!toDate_(r['หมายเหตุ']);
  }).length;
  if (suspicious < Math.ceil(raw.rows.length / 2)) return 'รายการชำระ: ปกติดี ไม่ต้องซ่อม';

  // ข้อมูลตั้งต้นไว้เทียบว่ารายการไหนเป็นดอกเบี้ย และช่องทางเดิมคืออะไร
  var interestKey = {}, principalKey = {};
  SEED_INTEREST_PAYMENTS.forEach(function (p) { interestKey[p.payDate + '|' + p.amount] = true; });
  SEED_DEBT_PAYMENTS.forEach(function (p) { principalKey[p.payDate + '|' + p.amount] = true; });

  var toInterest = 0;
  var fixed = raw.rows.map(function (r) {
    var amount = toNumber_(r['เงินต้น']) || 0;
    var key = toIsoDate_(r['วันที่ชำระ']) + '|' + amount;
    var isInterest = !!interestKey[key];
    if (isInterest) toInterest++;

    return {
      id: r['รหัส'], debtId: r['รหัสหนี้'], ledger: r['ประเภทบัญชี'],
      payDate: r['วันที่ชำระ'], year: r['ปี (ค.ศ.)'], installment: r['งวดที่'],
      principal: isInterest ? 0 : amount,
      interest: isInterest ? amount : (toNumber_(r['ดอกเบี้ย']) || 0),
      amount: amount,
      channel: isInterest ? 'โอน QR' : (principalKey[key] ? 'โอนธนาคาร' : ''),
      payer: r['ช่องทาง'],
      slips: r['ผู้ชำระ'],
      note: r['สลิปการโอน'],
      updatedAt: r['หมายเหตุ']
    };
  });

  rewriteSheet_(name, fixed);
  applyFormatting_(name);
  return 'รายการชำระ: เลื่อนคอลัมน์กลับที่เดิม ' + fixed.length + ' รายการ · กู้เป็นดอกเบี้ย ' + toInterest + ' รายการ';
}

/**
 * รุ่น 7 — เปลี่ยนรายการที่ต้องซ่อมให้เป็นเช็คลิสต์ติ๊กได้
 *
 * ของเดิมเขียนรวมบรรทัดเดียวว่า "1.ยาแนว 2.เก็บสีห้อง 3.ทาสี"
 * แปลงเป็นบรรทัดละงาน พร้อมช่องติ๊ก
 *   [ ] ยาแนว
 *   [ ] เก็บสีห้อง
 *   [ ] ทาสี
 *
 * งานที่ปิดไปแล้ว (เสร็จสิ้น) ติ๊กให้ครบทุกข้อ เพราะซ่อมจบไปแล้วจริง
 * ส่วนประเภทงานของแต่ละข้อ ปล่อยว่างไว้ให้เจ้าของหอมาเลือกเองทีหลัง
 * เพราะเดาแทนไม่ได้ว่าข้อไหนเป็นงานประเภทใด
 */
function migrateV7RepairTodo_() {
  var name = SHEETS.ROOM_REPAIRS;
  var old = readByHeader_(name);
  if (!old) return name + ': ไม่มีชีต ข้ามไป';

  var changed = 0;
  var rows = old.rows.map(function (r) {
    var text = String(r['รายการที่ต้องซ่อมแซม'] || '');

    // แถวที่ชีตเดิมไม่ได้ระบุรายการ เคยเติมข้อความแทนไว้
    // ถ้าปล่อยไว้มันจะกลายเป็นงานหนึ่งข้อในเช็คลิสต์ จึงล้างให้ว่าง
    if (text.trim() === '(ไม่ได้ระบุรายการ)') { text = ''; changed++; }

    var todo = parseTodo_(text);

    if (todo.length) {
      if (String(r['สถานะ'] || '') === 'เสร็จสิ้น') {
        todo.forEach(function (t) { t.done = true; });
      }
      var formatted = formatTodo_(todo);
      if (formatted !== text) changed++;
      r['รายการที่ต้องซ่อมแซม'] = formatted;
    } else {
      r['รายการที่ต้องซ่อมแซม'] = text;
    }

    var out = {};
    SCHEMA[name].forEach(function (c) { out[c.key] = r[c.label]; });
    return out;
  });

  rewriteSheet_(name, rows);
  applyFormatting_(name);
  return 'งานซ่อมห้อง: แปลงเป็นเช็คลิสต์ ' + changed + ' รายการ';
}

/**
 * รุ่น 8 — แสดงปีเป็น ค.ศ. ให้ตรงกับปีที่เก็บในชีตและปฏิทินสากล
 *
 * ข้อมูลในชีตเก็บเป็น ค.ศ. มาตลอดอยู่แล้ว (2026-01-19) ไม่มีอะไรต้องแปลง
 * ที่เป็น พ.ศ. คือหน้าจอเท่านั้น — และช่องตั้งค่า "รูปแบบปีที่แสดง"
 * ก็มีมาตั้งแต่แรกแต่ไม่มีโค้ดไหนอ่านค่ามันเลย กดเปลี่ยนแล้วไม่มีอะไรเกิดขึ้น
 *
 * รุ่นนี้ทำให้ช่องนั้นใช้งานได้จริง และตั้งค่าเดิมของทุกเครื่องเป็น ค.ศ.
 * ใครอยากกลับไปใช้ พ.ศ. ก็เลือกได้เองในหน้าตั้งค่า
 */
function migrateV8ChristianYear_() {
  var before = getSetting_('date_format', '');
  setSetting_('date_format', 'ค.ศ. (2026)');

  // ช่อง "งวดที่" ของรายการโอนใช้หนี้เป็นช่องข้อความ ชีตเดิมกรอกเป็น พ.ศ. ไว้
  // เช่น "7/2569" หรือ "2565" — อันนี้เป็นข้อมูลจริง ไม่ใช่แค่การแสดงผล จึงต้องแปลง
  var changed = installmentsToCE_();
  return 'ปีที่แสดง: ' + (before || '(ยังไม่เคยตั้ง)') + ' → ค.ศ. · แปลงช่องงวดที่ ' + changed + ' รายการ';
}

/**
 * รุ่น 9 — ช่องงวดที่ชีตแอบแปลงเป็นวันที่
 *
 * "7/2569" ที่กรอกลงชีตตรง ๆ ถูกชีตเก็บเป็นวันที่ 1 ก.ค. 2569 รุ่น 8 จึงมองไม่เห็นว่าเป็น พ.ศ.
 * และหน้าเว็บแสดงเป็น "Sat Jul 01 2569 00:00:00 GMT+0700" ตอนนี้ readRows_ อ่านค่าพวกนี้
 * กลับเป็น "7/2569" ได้แล้ว จึงแปลงเป็น ค.ศ. อีกรอบ แล้วเขียนกลับเป็นข้อความถาวร
 * (ไม่แตะการตั้งค่าปีที่แสดง ใครเลือก พ.ศ. ไว้ก็ยังเป็น พ.ศ.)
 */
function migrateV9InstallmentText_() {
  return 'ช่องงวดที่: แปลงเป็น ค.ศ. ' + installmentsToCE_(true) + ' รายการ · เขียนกลับเป็นข้อความทั้งชีต';
}

/**
 * รุ่น 10 — ก้อนหนี้แสดงได้สองหน้า (คอลัมน์ "แสดงในบัญชีด้วย")
 *
 * ค่าก่อสร้างยังต้องผ่อนต่อ เจ้าของหออยากเห็นในหน้าหนี้สินด้วย
 * เป็นก้อนเดียวกัน ไม่ได้คัดลอก — บันทึกการชำระจากหน้าไหนก็เข้าก้อนเดียวกัน
 * ตั้งให้เฉพาะก้อนค่าก่อสร้างที่ยังไม่เคยตั้งค่าไว้ ใครปิดเองภายหลังก็ไม่ถูกตั้งทับ
 */
function migrateV10ShareConstruction_() {
  var rows = readRows_(SHEETS.DEBTS);    // ensureSheet_ เพิ่มคอลัมน์ใหม่ให้เองตามหัวตาราง
  var hit = rows.filter(function (d) {
    return d.ledger === LEDGER_MAIN && String(d.title || '').indexOf('ค่าก่อสร้าง') >= 0 && !String(d.alsoIn || '').trim();
  })[0];
  if (!hit) return 'ก้อนหนี้: เพิ่มคอลัมน์แสดงในบัญชีด้วย (ไม่พบก้อนค่าก่อสร้างที่ต้องตั้ง)';
  hit.alsoIn = LEDGER_SUB;
  updateRow_(SHEETS.DEBTS, hit._row, hit);
  return 'ก้อนหนี้: "' + hit.title + '" แสดงในหน้าหนี้สินด้วย';
}

/** แปลงช่องงวดที่ทั้งชีตเป็น ค.ศ. คืนจำนวนแถวที่เปลี่ยน · force = เขียนทับทั้งชีตแม้ค่าไม่เปลี่ยน */
function installmentsToCE_(force) {
  var name = SHEETS.DEBT_PAYMENTS;
  var rows = readRows_(name);
  var changed = 0;
  rows.forEach(function (r) {
    var next = installmentToCE_(r.installment);
    if (next !== String(r.installment == null ? '' : r.installment)) { r.installment = next; changed++; }
  });
  // เขียนทับเสมอเมื่อ force เพราะเซลล์ที่เป็นวันที่อยู่ ถึงค่าที่อ่านได้จะไม่เปลี่ยน ก็ต้องเขียนกลับเป็นข้อความ
  if (changed || (force && rows.length)) rewriteSheet_(name, rows.map(function (r) {
    var out = {};
    SCHEMA[name].forEach(function (c) { out[c.key] = r[c.key]; });
    return out;
  }));
  return changed;
}

/**
 * "7/2569" -> "7/2026" และ "2565" -> "2022"
 *
 * ผูกกับทั้งข้อความพอดี ไม่ใช่ค้นหาเลขลอย ๆ ตรงกลาง
 * เพราะมีชื่อร้านอย่าง "ฟาฮาน่า แมทเทรส 2560 จำกัด" และรหัสรายการ
 * อย่าง "BUY-MTL6QOVE2531" ที่มีเลขคล้ายปีอยู่ข้างใน ห้ามไปแตะ
 */
function installmentToCE_(text) {
  var raw = String(text == null ? '' : text).trim();
  var m = raw.match(/^(\d{1,2}\/)?(25\d{2})$/);
  if (!m) return raw;
  return (m[1] || '') + (Number(m[2]) - 543);
}

/**
 * รุ่น 5 — ยืดรอบตรวจข้อมูลใหม่ให้ห่างขึ้น
 *
 * ของเดิมตั้งไว้ 25 วินาที ซึ่งถี่เกินไปจนรบกวนตอนกรอกข้อมูล
 * ขยับเฉพาะเครื่องที่ยังใช้ค่าถี่ ๆ อยู่ ใครตั้งเป็น 0 (ปิด) ไว้เองก็ปล่อยตามนั้น
 */
function migrateV5RefreshRate_() {
  var cur = toNumber_(getSetting_('refresh_seconds', '300'));
  if (cur !== null && cur > 0 && cur < 60) {
    setSetting_('refresh_seconds', '300');
    return 'ตรวจข้อมูลใหม่: ' + cur + ' วินาที → 5 นาที';
  }
  return 'ตรวจข้อมูลใหม่: ใช้ค่าเดิม (' + cur + ' วินาที)';
}

/**
 * รุ่น 4 — เพิ่มระบบบัญชีผู้ใช้
 *
 * สร้างชีต Users กับ Sessions ถ้ายังไม่มี แล้วตั้งผู้ดูแลคนแรกให้
 * ไม่แตะข้อมูลเดิมเลย เป็นการเพิ่มชีตใหม่ล้วน ๆ
 */
function migrateV4Users_() {
  ensureSheet_(SHEETS.USERS);
  ensureSheet_(SHEETS.SESSIONS);
  seedSettings_();                       // เติมค่าตั้งค่าใหม่ที่เพิ่มมาพร้อมรุ่นนี้
  // บัญชีผู้ดูแลคนแรกสร้างใน setupSystem() ไม่ใช่ที่นี่
  // เพราะต้องมีให้ครบทุกครั้งที่ติดตั้ง ไม่ใช่เฉพาะตอนย้ายรุ่น
  return 'สร้างชีตผู้ใช้และชีตการเข้าใช้งาน';
}


/* ══════════════════════════════════════════════════════════════
   Backup.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * Backup.gs — สำรองและกู้คืนข้อมูลทั้งระบบ
 * ใช้ย้ายข้อมูลระหว่างเวอร์ชันเว็บกับ Google Sheet ได้สองทาง
 */

/**
 * ชีตที่ห้ามอยู่ในไฟล์สำรองเด็ดขาด
 *
 * Sessions เก็บ "รหัสอ้างอิงที่ใช้งานได้จริง" ของทุกคนที่ล็อกอินค้างไว้
 * ใครได้ไฟล์นี้ไปก็สวมสิทธิ์คนนั้นได้ทันที และเป็นข้อมูลชั่วคราวที่ไม่ต้องกู้คืนอยู่แล้ว
 * (รหัสผ่านในชีต Users เก็บแบบเข้ารหัส จึงสำรองได้ แต่ไฟล์สำรองเปิดให้เฉพาะผู้ดูแล)
 */
var EXPORT_SKIP_SHEETS = [SHEETS.SESSIONS];

function exportable_(name) {
  return EXPORT_SKIP_SHEETS.indexOf(name) < 0;
}

/**
 * แถวลับในชีต Settings (กุญแจกู้ระบบ กุญแจแชร์ รหัสประตู) ห้ามออกไปกับไฟล์สำรอง
 * ไฟล์สำรองถูกเก็บใน Drive และดาวน์โหลดไปเก็บที่อื่นได้ ถ้าหลุดไป
 * คนที่ได้ไฟล์จะเข้าระบบเป็นผู้ดูแลได้ทันทีด้วยกุญแจกู้ระบบ
 * และขาเข้าก็ไม่ยอมให้ไฟล์สำรองเขียนทับค่าพวกนี้ (กันไฟล์ที่ถูกแก้มาฝังกุญแจที่คนอื่นรู้)
 */
function isSecretRow_(sheetName, row) {
  return sheetName === SHEETS.SETTINGS && SECRET_SETTINGS.indexOf(String(row && row.key)) >= 0;
}

/** ส่งออกทุกชีตเป็นก้อน JSON เดียว — เฉพาะผู้ดูแล (ดู ADMIN_ONLY_ACTIONS) */
function exportAll_() {
  var out = { app: APP.NAME, version: APP.VERSION, exportedAt: nowStamp_(), sheets: {} };
  hostSheets_().forEach(function (name) {
    if (!exportable_(name)) return;
    out.sheets[name] = readRows_(name).filter(function (r) { return !isSecretRow_(name, r); }).map(function (r) {
      var c = {};
      Object.keys(r).forEach(function (key) { if (key !== '_row') c[key] = r[key]; });
      return c;
    });
  });
  out.counts = {};
  Object.keys(out.sheets).forEach(function (n) { out.counts[n] = out.sheets[n].length; });
  return out;
}

/** ส่งออกชีตเดียวเป็น CSV (เปิดใน Excel/Sheets ได้) */
function exportCsv_(sheetName) {
  var cols = SCHEMA[sheetName];
  if (!cols) throw new Error('ไม่รู้จักชีต: ' + sheetName);
  if (hostSheets_().indexOf(sheetName) < 0) throw new Error('ชีต ' + sheetName + ' ใช้ได้บนระบบหลัก (Cloudflare) เท่านั้น');
  if (sheetName === SHEETS.BILL_FILES) throw new Error('ตารางรูปภาพส่งออกเป็น CSV ไม่ได้ (เป็นข้อมูลรูป) — ใช้ไฟล์สำรองแบบ JSON แทน');
  if (!exportable_(sheetName)) throw new Error('ชีตนี้ส่งออกไม่ได้เพราะมีข้อมูลการเข้าใช้งานอยู่');
  var rows = readRows_(sheetName).filter(function (r) { return !isSecretRow_(sheetName, r); });
  var lines = [cols.map(function (c) { return csvCell_(c.label); }).join(',')];
  rows.forEach(function (r) {
    lines.push(cols.map(function (c) {
      var v = r[c.key];
      if (Array.isArray(v)) v = v.join(' ');
      return csvCell_(v);
    }).join(','));
  });
  return { filename: sheetName + '-' + todayIso_() + '.csv', content: '﻿' + lines.join('\r\n') };
}

function csvCell_(v) {
  var s = String(v == null ? '' : v);
  // ข้อความที่ขึ้นต้นด้วย = + - @ Excel จะรันเป็นสูตรตอนเปิดไฟล์ (CSV injection) — ใส่ ' นำหน้าให้เป็นข้อความ
  // ตัวเลขจริง (เช่น ยอดติดลบ) ไม่แตะ
  if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

/**
 * นำเข้าข้อมูลกลับ
 * @param {{data:Object, mode:'replace'|'merge'}} payload
 */
function importAll_(payload) {
  var data = payload && payload.data;
  var mode = (payload && payload.mode) || 'merge';
  if (!data || !data.sheets) throw new Error('ไฟล์สำรองไม่ถูกต้อง');

  var stat = {};
  Object.keys(data.sheets).forEach(function (name) {
    if (!SCHEMA[name]) return;
    if (hostSheets_().indexOf(name) < 0) return;   // ตาราง Bill* ไม่รับบนฝั่งที่ไม่ใช่ Cloudflare
    if (name === SHEETS.TENANT_DOCS || name === SHEETS.SIGN_LINKS) { stat[name] = 'ข้าม — ข้อมูลส่วนตัว/กุญแจ กู้คืนจากไฟล์ไม่ได้ (ของเดิมไม่ถูกแตะ)'; return; }   // ไม่ว่าแบบเพิ่มหรือแทนที่: ไม่แตะรูปบัตร/ลิงก์เซ็น
    if (!exportable_(name)) return;      // ไม่ยอมให้ยัดรหัสอ้างอิงปลอมเข้ามาทางไฟล์สำรอง
    var incoming = (data.sheets[name] || []).filter(function (r) { return r && !isSecretRow_(name, r); });
    // แทนที่บัญชีผู้ใช้ทั้งชุดด้วยไฟล์ที่ไม่มีผู้ดูแลที่ใช้งานได้ = ล็อกทุกคนออกจากระบบ ไม่ยอม
    if (name === SHEETS.USERS && mode === 'replace' && !incoming.some(function (u) {
      return u.role === ROLE.ADMIN && String(u.status || 'ใช้งาน') === 'ใช้งาน';
    })) { stat[name] = 'ข้าม — ไฟล์ไม่มีผู้ดูแลที่ใช้งานได้'; return; }
    if (name === SHEETS.HORGA_TENANTS && data.privacy && data.privacy[name] === 'stripped') incoming = horgaRestoreKeepPrivate_(incoming);   // ไฟล์สำรองจาก Drive ไม่มีช่องส่วนบุคคล — ไม่ล้างของที่เก็บไว้
    if (name === SHEETS.TENANTS && data.privacy && data.privacy[name] === 'stripped') incoming = tenantRestoreKeepPrivate_(incoming);   // ทะเบียนผู้เช่า (เฟส 2a): แบบเดียวกัน
    if (mode === 'replace') {
      horgaSeqReset_();
      clearSheet_(name);
      stat[name] = bulkInsert_(name, incoming);
      return;
    }
    var idKey = syncKey_(name);      // คอลัมน์แรกของตาราง = กุญแจ (room / key / id)
    var existing = {};
    readRows_(name).forEach(function (r) { existing[String(r[idKey])] = true; });
    var fresh = incoming.filter(function (r) { return !existing[String(r[idKey])]; });
    stat[name] = bulkInsert_(name, fresh);
  });
  horgaSeqReset_();
  var billSet = billSettingsRestore_(data.billSettings, mode);
  if (billSet) stat['ค่าตั้งบิล'] = billSet;
  var orphan = billRestoreOrphanRcs_();
  if (orphan.length) stat['คำเตือนใบเสร็จ'] = 'รายรับ ' + orphan.length + ' รายการอ้างเลขใบเสร็จที่ไม่มีในข้อมูลที่กู้คืน (' + orphan.slice(0, 5).join(', ') + (orphan.length > 5 ? ' …' : '') + ') — ตรวจที่หน้ารับเงิน';
  logActivity_('นำเข้าข้อมูลสำรอง', mode, stat);
  return stat;
}

function clearSheet_(name) {
  if (name === SHEETS.TENANCIES) transferChainReset_();      // สายย้ายห้องจำไว้ — แก้ตารางการเข้าพักแล้วต้องอ่านใหม่
  var sh = ensureSheet_(name);
  var last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, SCHEMA[name].length).clearContent();
  syncNoteSheet_(name);
}

/* ------------------------------------------------------------------ */
/*  รุ่นของข้อมูล — ใช้ให้หน้าเว็บรู้ว่ามีการเปลี่ยนแปลงแล้ว              */
/* ------------------------------------------------------------------ */

/**
 * คืนเวลาที่ชีตถูกแก้ล่าสุด (มิลลิวินาที)
 * ครอบคลุมทั้งการแก้ผ่านหน้าเว็บ และการพิมพ์แก้ในชีตโดยตรง
 * หน้าเว็บเรียกค่านี้เป็นระยะ ถ้าเปลี่ยนก็โหลดข้อมูลใหม่ให้อัตโนมัติ
 */
function dataVersion_() {
  try {
    return DriveApp.getFileById(getSpreadsheet_().getId()).getLastUpdated().getTime();
  } catch (e) {
    return Date.now();
  }
}

/* ------------------------------------------------------------------ */
/*  สำรองข้อมูลอัตโนมัติลง Google Drive                                 */
/* ------------------------------------------------------------------ */

var BACKUP_FOLDER = 'สำรองข้อมูล';

function backupFolder_() {
  return subFolder_(ensureDriveFolders_(), BACKUP_FOLDER);
}

/** เขียนไฟล์สำรอง 1 ชุด แล้วลบชุดเก่าที่เกินจำนวนที่ตั้งไว้ */
function backupToDrive_() {
  var dump = exportAll_();
  var name = 'the-m-corner-ap-' +
    Utilities.formatDate(new Date(), APP.TIMEZONE, 'yyyy-MM-dd-HHmm') + '.json';
  var folder = backupFolder_();
  var file = folder.createFile(
    Utilities.newBlob(JSON.stringify(dump, null, 1), 'application/json', name));

  var removed = pruneBackups_(folder);
  logActivity_('สำรองข้อมูลลง Drive', name, dump.counts);

  return {
    name: name,
    url: file.getUrl(),
    at: nowStamp_(),
    counts: dump.counts,
    removed: removed,
    folderUrl: folder.getUrl()
  };
}

function pruneBackups_(folder) {
  var keep = Number(getSetting_('backup_keep', 30)) || 30;
  var files = [];
  var it = folder.getFiles();
  while (it.hasNext()) {
    var f = it.next();
    files.push({ f: f, at: f.getDateCreated().getTime() });
  }
  files.sort(function (a, b) { return b.at - a.at; });
  var removed = 0;
  files.slice(keep).forEach(function (x) { x.f.setTrashed(true); removed++; });
  return removed;
}

function listBackups_() {
  var out = [];
  try {
    var it = backupFolder_().getFiles();
    while (it.hasNext()) {
      var f = it.next();
      out.push({
        name: f.getName(),
        url: f.getUrl(),
        size: f.getSize(),
        at: Utilities.formatDate(f.getDateCreated(), APP.TIMEZONE, 'yyyy-MM-dd HH:mm')
      });
    }
  } catch (e) { /* ยังไม่มีโฟลเดอร์ */ }
  out.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
  return out.slice(0, 40);
}

/* ---------- เรียกจากเมนูในชีต ---------- */

function backupNow() {
  var r = backupToDrive_();
  var msg = 'สำรองข้อมูลเรียบร้อย\n\n' + r.name +
    '\nเก็บไว้ที่โฟลเดอร์ "' + BACKUP_FOLDER + '"' +
    (r.removed ? '\n(ลบไฟล์เก่าออก ' + r.removed + ' ชุด)' : '');
  alert_(msg);
  return msg;
}

function installBackupTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'backupToDrive_' || t.getHandlerFunction() === 'scheduledBackup') {
      ScriptApp.deleteTrigger(t);
    }
  });
  ScriptApp.newTrigger('scheduledBackup')
    .timeBased().atHour(2).everyDays(1).inTimezone(APP.TIMEZONE).create();

  var msg = 'ตั้งสำรองข้อมูลอัตโนมัติแล้ว — ทุกวันตอนตี 2\n' +
            'เก็บย้อนหลัง ' + getSetting_('backup_keep', 30) + ' ชุด (แก้ได้ในชีต Settings)';
  alert_(msg);
  return msg;
}

function scheduledBackup() {
  return backupToDrive_();
}

/* ------------------------------------------------------------------ */
/*  สำรองข้อมูลบิลลง Google Drive (ตัวหลักบน Cloudflare ส่งมาให้ — งานนี้ต้องใช้ Drive)  */
/* ------------------------------------------------------------------ */

var BILL_BACKUP_FOLDER = 'บิล';
var BILL_BACKUP_IMAGES = 'รูป';

/** ค่าตั้งที่เกี่ยวกับบิล (แถวในชีต Settings) — ไปกับไฟล์สำรองบิลด้วย */
function isBillSettingKey_(key) {
  key = String(key == null ? '' : key);
  return /^bill_/.test(key) || key === 'fan_rooms' || key === 'tenancy_expiry_warn_days';
}

/**
 * ข้อมูลที่ต้องสำรองฝั่งบิล: ทุกตาราง BILL_SHEETS + ค่าตั้งบิล (ไม่มีแถวลับ)
 * ตารางอยู่ใน sheets (กู้ด้วยปุ่ม "กู้คืนจากไฟล์สำรอง" เดิมได้) ส่วนค่าตั้งแยกไว้ที่ billSettings
 * ไม่ยัดเข้า sheets.Settings เพราะการกู้แบบ "แทนที่" จะล้างค่าตั้งอื่นทั้งหมดทิ้ง
 */
function billBackupDump_() {
  var out = { app: APP.NAME, version: APP.VERSION, kind: 'bill', exportedAt: nowStamp_(), sheets: {}, billSettings: [] };
  BILL_SHEETS.forEach(function (name) {
    if (name === SHEETS.TENANT_DOCS) return;   // รูปบัตรประชาชน (เฟส 2c F): ทั้งตารางไม่ไปกับไฟล์สำรองที่ส่ง Drive (ไม่ใส่คีย์ — กู้แบบแทนที่จะได้ไม่ล้างตารางจริง)
    out.sheets[name] = readRows_(name).filter(function (r) { return !(name === SHEETS.BILL_FILES && billBlobIsPrivate_(r.id)); }).map(function (r) {   // รูปบัตร (PID-) ไม่ติดไฟล์สำรองแม้อยู่ในชีตรุ่นเก่า
      var c = {};
      Object.keys(r).forEach(function (key) { if (key !== '_row') c[key] = r[key]; });
      if (name === SHEETS.SIGN_LINKS) { c.tokenHash = ''; return c; }   // ลิงก์เซ็นออนไลน์ (2c G): ไม่เอาแฮชกุญแจไปกับไฟล์สำรอง
      if (name === SHEETS.TENANTS) return tenantBackupRow_(c);   // ทะเบียนผู้เช่า (เฟส 2a): ข้อมูลส่วนบุคคลอยู่ Cloudflare เท่านั้น
      return name === SHEETS.HORGA_TENANTS ? horgaTenantBackupRow_(c) : c;   // ไฟล์ที่ไปอยู่ Drive: ข้อมูลส่วนบุคคลของผู้เช่าจาก Horga อยู่บน Cloudflare เท่านั้น
    });
  });
  out.privacy = {};
  out.privacy[SHEETS.HORGA_TENANTS] = 'stripped';
  out.privacy[SHEETS.TENANTS] = 'stripped';
  out.privacy[SHEETS.TENANT_DOCS] = 'excluded';
  out.privacy[SHEETS.SIGN_LINKS] = 'stripped';
  readRows_(SHEETS.SETTINGS).forEach(function (r) {
    if (!isBillSettingKey_(r.key) || isSecretRow_(SHEETS.SETTINGS, r)) return;
    var c = {};
    Object.keys(r).forEach(function (key) { if (key !== '_row') c[key] = r[key]; });
    out.billSettings.push(c);
  });
  out.counts = {};
  Object.keys(out.sheets).forEach(function (n) { out.counts[n] = out.sheets[n].length; });
  out.counts['ค่าตั้งบิล'] = out.billSettings.length;
  return out;
}

/** กู้ค่าตั้งบิลจากไฟล์สำรอง — แบบเพิ่ม: เติมเฉพาะที่ยังไม่มี · แบบแทนที่: เขียนทับ (เฉพาะค่าตั้งบิล ไม่แตะอย่างอื่น) */
function billSettingsRestore_(rows, mode) {
  if (!Array.isArray(rows) || !onCloudflare_()) return 0;
  var have = {};
  readRows_(SHEETS.SETTINGS).forEach(function (r) { have[String(r.key)] = true; });
  var n = 0;
  rows.forEach(function (r) {
    if (!r || !isBillSettingKey_(r.key) || isSecretRow_(SHEETS.SETTINGS, r)) return;
    if (have[String(r.key)] && mode !== 'replace') return;
    setSetting_(String(r.key), r.value == null ? '' : r.value);
    n++;
  });
  return n;
}

function billBackupFolder_() { return subFolder_(backupFolder_(), BILL_BACKUP_FOLDER); }
function billImageFolder_() { return subFolder_(billBackupFolder_(), BILL_BACKUP_IMAGES); }

function billImageExt_(mime) {
  var m = String(mime || '').toLowerCase();
  if (m === 'image/jpeg' || m === 'image/jpg') return 'jpg';
  if (m === 'image/png') return 'png';
  if (m === 'image/webp') return 'webp';
  if (m === 'image/gif') return 'gif';
  if (m === 'image/heic') return 'heic';
  if (m === 'application/pdf') return 'pdf';
  return 'bin';
}

/** ชื่อไฟล์รูปใน Drive = <รหัส>.<นามสกุล> (ชื่อเดิม = ส่งซ้ำแล้วข้าม) */
function billImageName_(id, mime) {
  return String(id).replace(/[^A-Za-z0-9_-]/g, '_') + '.' + billImageExt_(mime);
}

/**
 * รับคำสั่ง billBackup จากตัวหลัก (op ใน syncHandle_)
 *   kind 'json'   { name, content, counts }  เขียนไฟล์ข้อมูลบิล แล้วลบชุดเก่าเกินจำนวนที่ตั้ง
 *   kind 'images' { images: [{ id, mime, data(base64) }] }  เขียนเป็นไฟล์รูป ชื่อเดิมมีแล้วข้าม
 */
function billBackupReceive_(body) {
  var kind = String(body.kind || '');
  if (kind === 'json') {
    var name = String(body.name || '');
    if (!/^bill-\d{4}-\d{2}-\d{2}-\d{4}\.json$/.test(name)) return { ok: false, error: 'ชื่อไฟล์สำรองบิลไม่ถูกต้อง' };
    var content = String(body.content || '');
    if (content.length < 2) return { ok: false, error: 'ไฟล์สำรองบิลว่างเปล่า' };
    var folder = billBackupFolder_();
    var file = folder.createFile(Utilities.newBlob(content, 'application/json', name));
    var removed = pruneBackups_(folder);
    try {
      syncBegin_();
      try { withScriptLock_(function () { logActivity_('สำรองข้อมูลบิลลง Drive', name, body.counts || ''); }, 25000); }
      finally { syncEnd_(); }
    } catch (e) { /* บันทึกประวัติไม่ได้ ก็ไม่ทำให้การสำรองล้มเหลว */ }
    return { ok: true, name: name, url: file.getUrl(), removed: removed, folderUrl: folder.getUrl() };
  }
  if (kind === 'images') {
    var imgFolder = billImageFolder_();
    var done = [], failed = [], created = 0, existed = 0;
    (body.images || []).forEach(function (im) {
      var id = String(im && im.id || '');
      try {
        if (!id) throw new Error('ไม่มีรหัสรูป');
        var fname = billImageName_(id, im.mime);
        if (imgFolder.getFilesByName(fname).hasNext()) { done.push(id); existed++; return; }
        var bytes = Utilities.base64Decode(String(im.data || ''));
        if (!bytes || !bytes.length) throw new Error('ข้อมูลรูปว่างเปล่า');
        imgFolder.createFile(Utilities.newBlob(bytes, String(im.mime || 'application/octet-stream'), fname));
        done.push(id); created++;
      } catch (e) {
        failed.push({ id: id, error: String(e && e.message || e).slice(0, 120) });
      }
    });
    return { ok: true, done: done, failed: failed, created: created, existed: existed };
  }
  return { ok: false, error: 'ชนิดคำขอสำรองบิลไม่ถูกต้อง' };
}


/* ══════════════════════════════════════════════════════════════
   Debt.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * Debt.gs — บัญชีหนี้หลัก (รายการสรุปรวม) และหนี้รอง (หนี้สิน)
 *
 * โครงคิด
 *   Debts        = ก้อนหนี้ (ยอดตั้งต้น)
 *   DebtPayments = รายการโอนใช้หนี้แต่ละครั้ง แยกเงินต้นกับดอกเบี้ย
 *
 * ก้อนหนี้ผูกกันเป็นแม่-ลูกได้ผ่านคอลัมน์ "เป็นส่วนหนึ่งของ" (parentId)
 * ใช้กับกรณีที่เงินก้อนหนึ่งเป็น "ทุน" ของอีกก้อน เช่น
 *
 *   ซื้อที่ดิน 4,700,000            ← ก้อนแม่
 *     └─ เงินยืมป้าตา 1,000,000     ← ก้อนลูก (เป็นส่วนหนึ่งของ 4.7 ล้านนั้น)
 *
 * กติกาที่ตามมา
 *   1. จ่ายคืนลูก 1 บาท = แม่ลดลง 1 บาทด้วย (ยอดชำระไหลขึ้นตามสายเสมอ)
 *   2. ยอดตั้งต้นของลูก "อยู่ใน" ยอดของแม่แล้ว ตอนรวมยอดทั้งระบบ
 *      จึงนับเฉพาะก้อนที่ไม่มีแม่ ไม่งั้นจะนับซ้ำ
 *   3. ดอกเบี้ยไม่ไหลขึ้น เพราะเป็นค่าใช้จ่าย ไม่ได้ลดเงินต้นของแม่
 */

var LEDGER_MAIN = 'หนี้หลัก';
var LEDGER_SUB = 'หนี้รอง';

/** บัญชีอื่นที่ก้อนนี้ไปแสดงด้วย ('' = ไม่มี) — ตั้งเป็นบัญชีเดียวกับตัวเองไม่มีผล */
function sharedLedger_(d) {
  var also = String((d && d.alsoIn) || '').trim();
  return also && also !== d.ledger && (also === LEDGER_MAIN || also === LEDGER_SUB) ? also : '';
}

/** ก้อนหนี้นี้แสดงในหน้าของบัญชีนี้หรือไม่ (บัญชีตัวเอง หรือตั้งให้แสดงร่วมไว้) */
function debtInLedger_(d, ledger) {
  return d.ledger === ledger || sharedLedger_(d) === ledger;
}

function listDebts_(ledger) {
  var rows = readRows_(SHEETS.DEBTS);
  if (ledger) rows = rows.filter(function (d) { return debtInLedger_(d, ledger); });
  return rows;
}

/**
 * รายการชำระที่แสดงในหน้าของบัญชีหนึ่ง
 * = ของบัญชีตัวเอง + รายการจากบัญชีอื่นที่ไปตัดก้อนที่ตั้งให้แสดงที่นี่ด้วย
 * เป็นแถวเดียวกันในชีต แก้/ลบจากหน้าไหนก็เปลี่ยนทั้งสองหน้า
 */
function ledgerPayments_(ledger, year) {
  var debts = readRows_(SHEETS.DEBTS);
  var all = listDebtPayments_(null, 'all');
  debtGraph_(debts, all);
  var byId = {};
  debts.forEach(function (d) { byId[String(d.id)] = d; });
  return all.filter(function (p) {
    if (year && year !== 'all' && String(p.year || yearOf_(p.payDate)) !== String(year)) return false;
    if (p.ledger === ledger) return true;
    var hit = (p._toDebts || []).some(function (id) { return byId[id] && sharedLedger_(byId[id]) === ledger; });
    if (hit) p.sharedFrom = p.ledger;
    return hit;
  });
}

/** @param {string|null} ledger ใส่ null เพื่อเอาทุกบัญชี */
function listDebtPayments_(ledger, year) {
  var rows = readRows_(SHEETS.DEBT_PAYMENTS);
  if (ledger) rows = rows.filter(function (p) { return p.ledger === ledger; });
  if (year && year !== 'all') {
    rows = rows.filter(function (p) { return String(p.year || yearOf_(p.payDate)) === String(year); });
  }
  rows.sort(function (a, b) { return String(b.payDate).localeCompare(String(a.payDate)); });
  return rows.map(function (p) {
    p.slipRefs = toFileRefs_(p.slips);
    return p;
  });
}

/* ------------------------------------------------------------------ */
/*  เครื่องคิดยอด — ปันส่วนการชำระ แล้วไหลขึ้นตามสายแม่-ลูก              */
/* ------------------------------------------------------------------ */

/** ช่องทางของรายการ "ปรับยอดให้ตรงกับยอดจริง" — ไม่ใช่เงินที่โอนจริง จึงไม่นับเป็นยอดผ่อนรายปี */
var ADJUST_CHANNEL = 'ปรับยอด';

function isAdjustment_(p) { return String(p && p.channel || '') === ADJUST_CHANNEL; }

/**
 * ปันส่วนรายการชำระให้แต่ละก้อนหนี้
 *   ระบุก้อนหนี้ไว้     → เข้าก้อนนั้นเต็มจำนวน
 *   ไม่ได้ระบุ          → ตัดก้อนที่เริ่มก่อนให้หมดก่อน แล้วค่อยไหลไปก้อนถัดไป
 *                        (ก้อนที่เริ่มวันเดียวกัน ตัดก้อนเล็กก่อน)
 *   ก้อนไหนได้เกินยอดตั้งต้น → ส่วนเกินไหลต่อไปก้อนถัดไป ไม่หายไปเฉย ๆ
 *                        (เช่น จ่ายคืนป้าตาครบตอนที่ค่าที่ดินเต็มไปแล้ว)
 *
 * ทำไมไม่เฉลี่ยตามสัดส่วน: ของจริงคือจ่ายค่าที่ดินจนหมดก่อนค่อยมาผ่อนค่าก่อสร้าง
 * ถ้าเฉลี่ย ค่าที่ดินจะไม่มีวันปิดได้เลยทั้งที่จ่ายครบแล้ว และค่าก่อสร้างจะดูเหมือนจ่ายไปเกินจริง
 * ผลสุดท้ายไม่ขึ้นกับลำดับวันที่ของรายการ — ยอดชำระรวมเท่าเดิม แค่เติมก้อนเก่าให้เต็มก่อน
 */
function debtGraph_(debts, payments) {
  var byId = {};
  debts.forEach(function (d) { byId[String(d.id)] = d; });

  function parentOf(d) {
    var pid = String((d && d.parentId) || '').trim();
    return pid && byId[pid] && byId[pid] !== d ? byId[pid] : null;
  }

  /** ก้อนระดับบนสุด "ของบัญชีนั้น" — ไม่มีแม่ หรือแม่อยู่คนละบัญชี */
  function isLedgerRoot(d) {
    var p = parentOf(d);
    return !p || p.ledger !== d.ledger;
  }

  var children = {};
  debts.forEach(function (d) {
    var p = parentOf(d);
    if (p) (children[String(p.id)] = children[String(p.id)] || []).push(d);
  });

  // ลำดับการตัดของแต่ละบัญชี: เริ่มก่อน → ก้อนเล็กก่อน → ลำดับในชีต
  // ก้อนที่ตั้ง "แสดงในบัญชีอื่นด้วย" ไว้ อยู่ในคิวของบัญชีนั้นด้วย
  // บันทึกการชำระจากหน้าไหนก็ไหลมาลงก้อนเดียวกัน
  var queue = {};
  debts.forEach(function (d, i) {
    if (!isLedgerRoot(d)) return;
    (queue[d.ledger] = queue[d.ledger] || []).push({ d: d, i: i });
    var also = sharedLedger_(d);
    if (also) (queue[also] = queue[also] || []).push({ d: d, i: i });
  });
  Object.keys(queue).forEach(function (k) {
    queue[k] = queue[k].sort(function (a, b) {
      var sa = toIsoDate_(a.d.startDate) || '9999', sb = toIsoDate_(b.d.startDate) || '9999';
      if (sa !== sb) return sa < sb ? -1 : 1;
      var pa = toNumber_(a.d.principal) || 0, pb = toNumber_(b.d.principal) || 0;
      if (pa !== pb) return pa - pb;
      return a.i - b.i;
    }).map(function (x) { return x.d; });
  });

  var own = {};
  debts.forEach(function (d) { own[String(d.id)] = { principal: 0, interest: 0 }; });

  /** เงินต้นที่ลงก้อนนี้ไปแล้ว รวมก้อนลูกทุกชั้น */
  function allocated(d, guard) {
    guard = guard || 0;
    if (guard > 20) return 0;
    var sum = own[String(d.id)].principal;
    (children[String(d.id)] || []).forEach(function (c) { sum += allocated(c, guard + 1); });
    return sum;
  }

  function principalOf(d) { return toNumber_(d.principal) || 0; }

  // 1) รายการที่ระบุก้อนไว้ เข้าก้อนนั้นตรง ๆ · ที่ไม่ได้ระบุ รอเทลงคิวของบัญชีตัวเอง
  var loose = [];
  payments.forEach(function (p) {
    var id = String(p.debtId || '').trim();
    p._toDebts = [];
    p._split = {};
    if (id && own[id]) {
      own[id].principal += toNumber_(p.principal) || 0;
      own[id].interest += toNumber_(p.interest) || 0;
      p._toDebts.push(id);
      p._split[id] = toNumber_(p.principal) || 0;
    } else {
      loose.push(p);
    }
  });

  // 2) ก้อนที่ได้เกินยอดตั้งต้นแล้ว (เช่น จ่ายคืนก้อนย่อยทีหลังตอนที่ก้อนแม่เต็มไปแล้ว)
  //    ส่วนที่เกินไม่ได้หายไปไหน ไหลไปก้อนถัดไปในคิวของบัญชีนั้น
  var spill = {};
  debts.forEach(function (d) {
    if (!isLedgerRoot(d)) return;
    var over = allocated(d) - principalOf(d);
    if (over > 0) { own[String(d.id)].principal -= over; spill[d.ledger] = (spill[d.ledger] || 0) + over; }
  });

  /** เทเงินลงคิวจนเต็มทีละก้อน คืนรหัสก้อนที่ได้รับ · เกินทุกก้อนพักไว้ก้อนสุดท้าย */
  function pour(roots, amount, split) {
    var got = [];
    roots.forEach(function (d, k) {
      if (amount <= 0) return;
      var room = Math.max(0, principalOf(d) - allocated(d));
      var take = k === roots.length - 1 ? amount : Math.min(amount, room);
      if (take <= 0) return;
      own[String(d.id)].principal += take;
      amount -= take;
      got.push(String(d.id));
      if (split) split[String(d.id)] = take;
    });
    return got;
  }

  /** ยอดติดลบ (ปรับยอดหนี้ขึ้น) คืนจากก้อนท้าย ๆ ก่อน */
  function drain(roots, amount, split) {
    var got = [];
    for (var k = roots.length - 1; k >= 0 && amount < 0; k--) {
      var mine = own[String(roots[k].id)].principal;
      var back = k === 0 ? amount : Math.max(amount, -Math.max(0, mine));
      if (!back) continue;
      own[String(roots[k].id)].principal += back;
      amount -= back;
      got.push(String(roots[k].id));
      if (split) split[String(roots[k].id)] = back;
    }
    return got;
  }

  Object.keys(spill).forEach(function (ledger) { pour(queue[ledger] || [], spill[ledger]); });

  // 3) ไล่ตามวันที่ชำระ จะได้รู้ว่าแต่ละรายการไปตัดก้อนไหน (ใช้แสดงรายการในหน้าที่ก้อนนั้นแสดงอยู่)
  //    ยอดรวมแต่ละก้อนไม่ขึ้นกับลำดับ เพราะเติมก้อนเก่าให้เต็มก่อนเสมอ
  loose.sort(function (a, b) {
    return String(toIsoDate_(a.payDate)).localeCompare(String(toIsoDate_(b.payDate)));
  });
  var positive = loose.filter(function (p) { return (toNumber_(p.principal) || 0) >= 0; });
  var negative = loose.filter(function (p) { return (toNumber_(p.principal) || 0) < 0; });
  positive.concat(negative).forEach(function (p) {
    var roots = queue[p.ledger] || [];
    if (!roots.length) return;
    var pr = toNumber_(p.principal) || 0;
    var got = pr >= 0 ? pour(roots, pr, p._split) : drain(roots, pr, p._split);
    if (!got.length) {
      // ดอกเบี้ยอย่างเดียว: ผูกกับก้อนแรกที่ยังไม่เต็ม
      var open = roots.filter(function (d) { return allocated(d) < principalOf(d); })[0] || roots[roots.length - 1];
      got.push(String(open.id));
    }
    // ดอกเบี้ยไม่ได้ลดยอดหนี้ ลงก้อนแรกที่รายการนี้ไปตัดไว้เฉย ๆ
    own[got[0]].interest += toNumber_(p.interest) || 0;
    p._toDebts = got;
  });

  /** ยอดของก้อนหนึ่ง = ของตัวเอง + เงินต้นของลูกทุกชั้น */
  function paidOf(d, guard) {
    guard = guard || 0;
    if (guard > 20) return { principal: 0, interest: 0, fromChildren: 0 };
    var mine = own[String(d.id)] || { principal: 0, interest: 0 };
    var fromChildren = 0;
    (children[String(d.id)] || []).forEach(function (c) {
      var r = paidOf(c, guard + 1);
      fromChildren += r.principal;
    });
    return {
      principal: mine.principal + fromChildren,
      interest: mine.interest,
      fromChildren: fromChildren
    };
  }

  /** บัญชีทั้งหมดที่รายการชำระนี้ส่งผลถึง (ไล่ขึ้นตามสายแม่) */
  function ledgersTouched(p) {
    var set = {};
    (p._toDebts || []).forEach(function (id) {
      var d = byId[id], guard = 0;
      while (d && guard++ < 20) {
        set[d.ledger] = true;
        if (sharedLedger_(d)) set[sharedLedger_(d)] = true;
        d = parentOf(d);
      }
    });
    if (!Object.keys(set).length) set[p.ledger] = true;
    return set;
  }

  /**
   * เงินต้นของรายการนี้ที่ "เป็นของ" บัญชีหนึ่ง
   * รายการของบัญชีตัวเองนับเต็ม · รายการจากบัญชีอื่นนับเฉพาะส่วนที่ไปตัดก้อนที่เกี่ยวกับบัญชีนี้
   * (งวดที่คร่อมสองก้อน เช่น ครึ่งหนึ่งปิดค่าเขียนแบบ อีกครึ่งเข้าค่าก่อสร้าง จะได้ไม่นับเกิน)
   */
  function principalFor(p, ledger) {
    if (p.ledger === ledger) return toNumber_(p.principal) || 0;
    var sum = 0;
    Object.keys(p._split || {}).forEach(function (id) {
      var set = {}, d = byId[id], guard = 0;
      while (d && guard++ < 20) {
        set[d.ledger] = true;
        if (sharedLedger_(d)) set[sharedLedger_(d)] = true;
        d = parentOf(d);
      }
      if (set[ledger]) sum += p._split[id];
    });
    return sum;
  }

  return {
    byId: byId, children: children, parentOf: parentOf, principalFor: principalFor,
    isLedgerRoot: isLedgerRoot, paidOf: paidOf, ledgersTouched: ledgersTouched
  };
}

/**
 * สรุปยอดของบัญชีหนี้หนึ่งบัญชี
 * @param {string} ledger 'หนี้หลัก' | 'หนี้รอง'
 * @param {string|number} year ปี ค.ศ. หรือ 'all'
 */
function debtSummary_(ledger, year) {
  var allDebts = readRows_(SHEETS.DEBTS);
  var allPayments = listDebtPayments_(null, 'all');
  var g = debtGraph_(allDebts, allPayments);

  // ก้อนของบัญชีนี้ + ก้อนจากบัญชีอื่นที่ตั้งให้แสดงที่นี่ด้วย (ข้อมูลชุดเดียวกัน ไม่ได้คัดลอก)
  var debts = allDebts.filter(function (d) { return debtInLedger_(d, ledger); });
  var byId = g.byId;

  /** รายการนี้ไปตัดก้อนที่ยืมมาแสดงในบัญชีนี้ — นับเหมือนเป็นของบัญชีนี้ทุกอย่าง รวมดอกเบี้ย */
  function paysShared(p) {
    if (p.ledger === ledger) return false;
    return (p._toDebts || []).some(function (id) { return byId[id] && sharedLedger_(byId[id]) === ledger; });
  }
  function ownsInterest(p) { return p.ledger === ledger || paysShared(p); }

  // รายการชำระที่ส่งผลถึงบัญชีนี้
  //   • ของบัญชีตัวเอง และที่ไปตัดก้อนที่แสดงร่วม — เอาทั้งหมด
  //   • ของก้อนลูกที่อยู่คนละบัญชี — เอาเฉพาะที่มีเงินต้น เพราะดอกเบี้ยของลูก
  //     ไม่ได้ลดยอดหนี้ของแม่ ถ้านับมาด้วยจำนวนรายการกับยอดรายปีจะเกินจริง
  //   เงินต้นที่นับใช้ _mine = ส่วนที่เป็นของบัญชีนี้จริง (งวดที่คร่อมสองก้อนนับแค่ส่วนของก้อนที่นี่)
  var scoped = allPayments.filter(function (p) {
    p._mine = g.principalFor(p, ledger);
    if (p.ledger === ledger) return true;
    if (paysShared(p)) return p._mine !== 0 || !!(toNumber_(p.interest) || 0);
    if (!(p._mine > 0)) return false;
    return !!g.ledgersTouched(p)[ledger];
  });
  // รายการปรับยอดลดหนี้จริง แต่ไม่ใช่เงินที่โอนในปีนั้น — ไม่เอาไปนับเป็นยอดผ่อนรายปีหรือคาดการณ์
  var adjustments = scoped.filter(isAdjustment_);
  var adjusted = sum_(adjustments, function (p) { return p._mine; });
  scoped = scoped.filter(function (p) { return !isAdjustment_(p); });

  var totalDebt = sum_(debts, function (d) { return d.principal; });

  var principalPaid = 0;
  debts.forEach(function (d) {
    var parent = g.parentOf(d);
    if (parent && debtInLedger_(parent, ledger)) return;   // ก้อนลูกที่แม่อยู่ในหน้านี้ ถูกนับผ่านแม่แล้ว
    principalPaid += g.paidOf(d).principal;
  });
  var interestPaid = sum_(allPayments.filter(ownsInterest), function (p) { return p.interest; });

  var remaining = totalDebt - principalPaid;
  var percent = totalDebt > 0 ? Math.min(100, (principalPaid / totalDebt) * 100) : 0;

  // แยกตามปี
  var byYearMap = {};
  scoped.forEach(function (p) {
    var y = p.year || yearOf_(p.payDate);
    if (!y) return;
    if (!byYearMap[y]) byYearMap[y] = { year: Number(y), principal: 0, interest: 0, count: 0 };
    byYearMap[y].principal += p._mine;
    byYearMap[y].interest += (ownsInterest(p) ? (toNumber_(p.interest) || 0) : 0);
    byYearMap[y].count++;
  });
  var byYear = Object.keys(byYearMap)
    .map(function (k) { return byYearMap[k]; })
    .sort(function (a, b) { return b.year - a.year; });

  var asc = byYear.slice().sort(function (a, b) { return a.year - b.year; });
  var run = 0;
  asc.forEach(function (y) { run += y.principal; y.cumulative = round2_(run); });

  // ความคืบหน้ารายก้อนหนี้
  var perDebt = debts.map(function (d) {
    var r = g.paidOf(d);
    var principal = toNumber_(d.principal) || 0;
    var paid = round2_(r.principal);
    var parent = g.parentOf(d);
    var kids = (g.children[String(d.id)] || []);
    return {
      id: d.id, title: d.title, creditor: d.creditor, ledger: d.ledger,
      startDate: d.startDate, status: d.status, note: d.note,
      interestPerMonth: d.interestPerMonth, dueDay: d.dueDay, planPerMonth: d.planPerMonth,
      principal: principal,
      paid: Math.min(paid, principal),
      remaining: round2_(Math.max(0, principal - paid)),
      percent: principal > 0 ? Math.min(100, (paid / principal) * 100) : 0,
      paidFromChildren: round2_(r.fromChildren),
      parentId: String(d.parentId || ''),
      alsoIn: sharedLedger_(d),
      sharedFrom: d.ledger !== ledger ? d.ledger : '',
      settled: principal > 0 && paid >= principal - 0.005,
      parentTitle: parent ? parent.title : '',
      children: kids.map(function (c) {
        var cr = g.paidOf(c);
        var cp = toNumber_(c.principal) || 0;
        return {
          id: c.id, title: c.title, ledger: c.ledger, creditor: c.creditor,
          principal: cp, paid: round2_(Math.min(cr.principal, cp)),
          remaining: round2_(Math.max(0, cp - cr.principal)),
          percent: cp > 0 ? Math.min(100, (cr.principal / cp) * 100) : 0
        };
      })
    };
  });

  var forecast = forecastPayoff_(scoped, remaining);

  var yearFiltered = (year && year !== 'all')
    ? scoped.filter(function (p) { return String(p.year || yearOf_(p.payDate)) === String(year); })
    : scoped;

  return {
    ledger: ledger,
    totalDebt: round2_(totalDebt),
    paid: round2_(principalPaid),
    remaining: round2_(remaining),
    percent: round2_(percent),
    interestPaid: round2_(interestPaid),
    paymentCount: scoped.length,
    adjusted: round2_(adjusted),
    adjustmentCount: adjustments.length,
    years: byYear.map(function (y) { return y.year; }),
    byYear: byYear,
    debts: perDebt,
    forecast: forecast,
    selectedYear: year || 'all',
    selectedYearPaid: round2_(sum_(yearFiltered, function (p) { return p._mine; })),
    selectedYearInterest: round2_(sum_(yearFiltered.filter(ownsInterest),
      function (p) { return p.interest; })),
    selectedYearCount: yearFiltered.length
  };
}

/**
 * ยอดรวมทั้งระบบแบบไม่นับซ้ำ — นับเฉพาะก้อนหนี้ที่ไม่มีแม่
 * ใช้บนแดชบอร์ด เพราะการเอายอดของแต่ละบัญชีมาบวกกันตรง ๆ
 * จะนับก้อนลูกซ้ำกับที่อยู่ในก้อนแม่อยู่แล้ว
 */
function debtOverview_() {
  var allDebts = readRows_(SHEETS.DEBTS);
  var allPayments = listDebtPayments_(null, 'all');
  var g = debtGraph_(allDebts, allPayments);

  var total = 0, paid = 0;
  allDebts.forEach(function (d) {
    if (g.parentOf(d)) return;                  // ยอดของลูกอยู่ในแม่แล้ว
    total += toNumber_(d.principal) || 0;
    paid += g.paidOf(d).principal;
  });
  var interest = sum_(allPayments, function (p) { return p.interest; });

  return {
    totalDebt: round2_(total),
    paid: round2_(Math.min(paid, total)),
    remaining: round2_(Math.max(0, total - paid)),
    percent: total > 0 ? round2_(Math.min(100, paid / total * 100)) : 0,
    interestPaid: round2_(interest)
  };
}

/** ประเมินว่าอีกกี่เดือนจะปิดหนี้ จากค่าเฉลี่ยการชำระ 12 เดือนล่าสุด */
function forecastPayoff_(payments, remaining) {
  if (remaining <= 0) return { monthsLeft: 0, avgPerMonth: 0, payoffDate: '' };
  var cutoff = addMonths_(new Date(), -12);
  var recent = payments.filter(function (p) {
    var d = toDate_(p.payDate);
    return d && cutoff && d >= cutoff;
  });
  var total = sum_(recent, function (p) { return p._mine != null ? p._mine : p.principal; });
  var avg = total / 12;
  if (avg <= 0) return { monthsLeft: null, avgPerMonth: 0, payoffDate: '' };
  var months = Math.ceil(remaining / avg);
  return {
    monthsLeft: months,
    avgPerMonth: round2_(avg),
    payoffDate: toIsoDate_(addMonths_(new Date(), months))
  };
}

/* ---------- CRUD ---------- */

/** กันผูกวน เช่น A เป็นลูกของ B แล้ว B เป็นลูกของ A */
function assertNoCycle_(debtId, parentId) {
  if (!parentId) return;
  if (String(parentId) === String(debtId)) {
    throw new Error('ก้อนหนี้ผูกเป็นส่วนหนึ่งของตัวเองไม่ได้');
  }
  var byId = {};
  readRows_(SHEETS.DEBTS).forEach(function (d) { byId[String(d.id)] = d; });
  var cur = byId[String(parentId)], guard = 0;
  while (cur && guard++ < 20) {
    if (String(cur.id) === String(debtId)) {
      throw new Error('ผูกแบบนี้จะวนกลับมาหาตัวเอง — เลือกก้อนหนี้อื่น');
    }
    cur = byId[String(cur.parentId || '')];
  }
}

function saveDebt_(obj) {
  var now = new Date();
  obj.parentId = String(obj.parentId || '').trim();
  obj.alsoIn = sharedLedger_({ ledger: obj.ledger, alsoIn: obj.alsoIn });
  if (obj.parentId) assertNoCycle_(obj.id, obj.parentId);
  if (obj.id) {
    var found = findRow_(SHEETS.DEBTS, obj.id);
    if (found) {
      var merged = Object.assign({}, found, obj, { updatedAt: now });
      logActivity_('แก้ไขก้อนหนี้', obj.id, obj.title);
      return updateRow_(SHEETS.DEBTS, found._row, merged);
    }
  }
  obj.id = obj.id || uid_('DEBT');
  obj.updatedAt = now;
  logActivity_('เพิ่มก้อนหนี้', obj.id, obj.title);
  return insertRow_(SHEETS.DEBTS, obj);
}

function deleteDebt_(id) {
  var found = findRow_(SHEETS.DEBTS, id);
  if (!found) throw new Error('ไม่พบก้อนหนี้: ' + id);
  // ลบก้อนที่ยังมีของผูกอยู่ ยอดจะย้ายไปก้อนอื่นเงียบ ๆ — ให้ย้าย/ลบของที่ผูกก่อน
  var pays = readRows_(SHEETS.DEBT_PAYMENTS).filter(function (p) { return String(p.debtId) === String(id); }).length;
  if (pays) throw new Error('ก้อนนี้มีรายการชำระผูกอยู่ ' + pays + ' รายการ — ลบหรือเปลี่ยน "ผูกกับก้อนหนี้" ของรายการเหล่านั้นก่อน');
  var kids = readRows_(SHEETS.DEBTS).filter(function (d) { return String(d.parentId) === String(id); }).length;
  if (kids) throw new Error('มีก้อนหนี้ ' + kids + ' ก้อนที่เป็นส่วนหนึ่งของก้อนนี้ — ปลดการผูกของก้อนเหล่านั้นก่อน');
  deleteRow_(SHEETS.DEBTS, found._row, found);
  logActivity_('ลบก้อนหนี้', id, found.title);
  return true;
}

function saveDebtPayment_(obj) {
  var now = new Date();
  obj.payDate = cleanDate_(obj.payDate, 'วันที่ชำระ', true);
  obj.year = yearOf_(obj.payDate);
  obj.ledger = obj.ledger || LEDGER_MAIN;
  // ผูกกับก้อนหนี้ไว้ → รายการเป็นของบัญชีที่ก้อนนั้นอยู่จริงเสมอ ไม่ว่าจะกดบันทึกจากหน้าไหน
  // (เช่น บันทึกค่าก่อสร้างจากหน้าหนี้สิน ก็ยังเข้ายอดของรายการสรุปรวมด้วย)
  var debtId = String(obj.debtId || '').trim();
  if (debtId) {
    var debt = findRow_(SHEETS.DEBTS, debtId);
    // ก้อนที่ผูกไว้ถูกลบไปแล้ว (ข้อมูลเก่า) ไม่ให้แก้รายการไม่ได้ — ปลดการผูก ให้ระบบตัดก้อนเก่าก่อนแทน
    if (debt) obj.ledger = debt.ledger;
    else obj.debtId = '';
  }
  // "รวมที่โอน" คิดให้เองเสมอ เพื่อให้ตรงกับสลิปและกันกรอกไม่ตรงกัน
  obj.principal = toNumber_(obj.principal) || 0;
  obj.interest = toNumber_(obj.interest) || 0;
  obj.amount = round2_(obj.principal + obj.interest);

  if (obj.id) {
    var found = findRow_(SHEETS.DEBT_PAYMENTS, obj.id);
    if (found) {
      var merged = Object.assign({}, found, obj, { updatedAt: now });
      logActivity_('แก้ไขรายการชำระหนี้', obj.id, 'เงินต้น ' + obj.principal + ' · ดอกเบี้ย ' + obj.interest);
      return updateRow_(SHEETS.DEBT_PAYMENTS, found._row, merged);
    }
  }
  obj.id = obj.id || uid_('PAY');
  obj.updatedAt = now;
  logActivity_('เพิ่มรายการชำระหนี้', obj.id, obj.ledger + ' เงินต้น ' + obj.principal + ' · ดอกเบี้ย ' + obj.interest);
  return insertRow_(SHEETS.DEBT_PAYMENTS, obj);
}

function deleteDebtPayment_(id) {
  var found = findRow_(SHEETS.DEBT_PAYMENTS, id);
  if (!found) throw new Error('ไม่พบรายการชำระ: ' + id);
  deleteRow_(SHEETS.DEBT_PAYMENTS, found._row, found);
  logActivity_('ลบรายการชำระหนี้', id, found.amount);
  return true;
}

/**
 * ปรับยอดคงเหลือของก้อนหนี้ให้ตรงกับยอดจริง
 *
 * ใช้ตอนที่ยอดในระบบกับยอดที่เจ้าหนี้แจ้งไม่ตรงกัน เช่น มีบางงวดที่ไม่ได้บันทึกไว้
 * หรือเจ้าหนี้ยกให้บางส่วน — แทนที่จะไปแก้ยอดตั้งต้น (ซึ่งทำให้ประวัติเพี้ยน)
 * ระบบบันทึก "รายการปรับยอด" เท่าส่วนต่างผูกกับก้อนนั้น ตรวจย้อนหลังได้และลบทิ้งได้
 *
 * @param {{debtId:string, actualRemaining:number, payDate?:string, note?:string}} p
 */
function reconcileDebt_(p) {
  var debt = findRow_(SHEETS.DEBTS, p.debtId);
  if (!debt) throw new Error('ไม่พบก้อนหนี้: ' + p.debtId);
  var actual = toNumber_(p.actualRemaining);
  if (actual === null || actual < 0) throw new Error('กรอกยอดคงเหลือจริงเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
  var principal = toNumber_(debt.principal) || 0;
  if (actual > principal) throw new Error('ยอดคงเหลือจริงมากกว่ายอดหนี้ตั้งต้น (' + principal + ') — แก้ยอดตั้งต้นของก้อนนี้แทน');

  // ใช้ยอดที่ยังไม่ตัดเพดาน ไม่งั้นก้อนที่จ่ายเกินจะปรับลงไม่ได้
  var g = debtGraph_(readRows_(SHEETS.DEBTS), listDebtPayments_(null, 'all'));
  var current = principal - g.paidOf(debt).principal;
  var diff = round2_(current - actual);
  if (Math.abs(diff) < 0.005) throw new Error('ยอดคงเหลือตรงกับยอดจริงอยู่แล้ว ไม่ต้องปรับ');

  var note = 'ปรับยอดคงเหลือ ' + round2_(current) + ' → ' + actual +
    (p.note ? ' · ' + String(p.note).trim() : '');
  var saved = saveDebtPayment_({
    ledger: debt.ledger, debtId: debt.id, payDate: p.payDate || todayIso_(),
    principal: diff, interest: 0, channel: ADJUST_CHANNEL, note: note
  });
  logActivity_('ปรับยอดหนี้ให้ตรงยอดจริง', debt.id, debt.title + ' · ' + note);
  return saved;
}


/* ══════════════════════════════════════════════════════════════
   Purchase.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * Purchase.gs — รายการซื้อของ + การติดตามระยะประกัน
 */

function listPurchases_(year, opts) {
  opts = opts || {};
  var rows = readRows_(SHEETS.PURCHASES);

  if (year && year !== 'all') {
    rows = rows.filter(function (p) { return String(p.year || yearOf_(p.buyDate)) === String(year); });
  }
  if (opts.category) rows = rows.filter(function (p) { return p.category === opts.category; });
  if (opts.room) rows = rows.filter(function (p) { return String(p.room) === String(opts.room); });
  if (opts.q) {
    var q = String(opts.q).toLowerCase();
    rows = rows.filter(function (p) {
      return (String(p.item) + ' ' + String(p.vendor) + ' ' + String(p.note)).toLowerCase().indexOf(q) >= 0;
    });
  }

  rows.sort(function (a, b) {
    var d = String(b.buyDate || '').localeCompare(String(a.buyDate || ''));
    return d !== 0 ? d : (Number(b.year || 0) - Number(a.year || 0));
  });

  var today = todayIso_();
  return rows.map(function (p) {
    p.photoRefs = toFileRefs_(p.photos);
    p.slipRefs = toFileRefs_(p.slips);
    p.warranty = warrantyState_(p, today);
    p.bill = billOf_(p);
    return p;
  });
}

/** สถานะประกัน: ไม่มี | เหลืออีก n วัน | ใกล้หมด | หมดอายุแล้ว */
function warrantyState_(p, today) {
  var end = p.warrantyEnd || (p.buyDate && p.warrantyMonths ? toIsoDate_(addMonths_(p.buyDate, p.warrantyMonths)) : '');
  if (!end) return { has: false, end: '', daysLeft: null, state: 'ไม่ระบุ' };
  var left = daysBetween_(today, end);
  var alertDays = Number(getSetting_('warranty_alert_days', 30)) || 30;
  var state = left < 0 ? 'หมดอายุแล้ว' : (left <= alertDays ? 'ใกล้หมดประกัน' : 'อยู่ในประกัน');
  return { has: true, end: end, daysLeft: left, state: state };
}

/** สรุปรายการซื้อของ พร้อมยอดแยกตามปีและหมวดหมู่ */
function purchaseSummary_(year) {
  var all = readRows_(SHEETS.PURCHASES);
  var today = todayIso_();

  var byYearMap = {};
  all.forEach(function (p) {
    var y = p.year || yearOf_(p.buyDate);
    if (!y) return;
    if (!byYearMap[y]) byYearMap[y] = { year: Number(y), total: 0, count: 0 };
    byYearMap[y].total += toNumber_(p.price) || 0;
    byYearMap[y].count++;
  });
  var byYear = Object.keys(byYearMap).map(function (k) { return byYearMap[k]; })
    .sort(function (a, b) { return b.year - a.year; });

  var scope = (year && year !== 'all')
    ? all.filter(function (p) { return String(p.year || yearOf_(p.buyDate)) === String(year); })
    : all;

  var byCatMap = {};
  scope.forEach(function (p) {
    var c = p.category || 'อื่น ๆ';
    if (!byCatMap[c]) byCatMap[c] = { category: c, total: 0, count: 0 };
    byCatMap[c].total += toNumber_(p.price) || 0;
    byCatMap[c].count++;
  });
  var byCategory = Object.keys(byCatMap).map(function (k) { return byCatMap[k]; })
    .sort(function (a, b) { return b.total - a.total; });

  var byVendorMap = {};
  scope.forEach(function (p) {
    var v = String(p.vendor || 'ไม่ระบุ');
    if (!byVendorMap[v]) byVendorMap[v] = { vendor: v, total: 0, count: 0 };
    byVendorMap[v].total += toNumber_(p.price) || 0;
    byVendorMap[v].count++;
  });
  var byVendor = Object.keys(byVendorMap).map(function (k) { return byVendorMap[k]; })
    .sort(function (a, b) { return b.total - a.total; }).slice(0, 10);

  var warrantyActive = 0, warrantyExpiring = 0, warrantyExpired = 0;
  all.forEach(function (p) {
    var w = warrantyState_(p, today);
    if (!w.has) return;
    if (w.state === 'อยู่ในประกัน') warrantyActive++;
    else if (w.state === 'ใกล้หมดประกัน') warrantyExpiring++;
    else warrantyExpired++;
  });

  return {
    grandTotal: round2_(sum_(all, function (p) { return p.price; })),
    grandCount: all.length,
    yearTotal: round2_(sum_(scope, function (p) { return p.price; })),
    yearCount: scope.length,
    years: byYear.map(function (y) { return y.year; }),
    byYear: byYear,
    byCategory: byCategory,
    byVendor: byVendor,
    warranty: { active: warrantyActive, expiring: warrantyExpiring, expired: warrantyExpired },
    selectedYear: year || 'all'
  };
}

/** รายการที่ประกันกำลังจะหมด (ใช้ในหน้า Dashboard และการแจ้งเตือน) */
function expiringWarranties_(days) {
  days = Number(days || getSetting_('warranty_alert_days', 30));
  var today = todayIso_();
  return readRows_(SHEETS.PURCHASES)
    .map(function (p) { p.warranty = warrantyState_(p, today); return p; })
    .filter(function (p) {
      return p.warranty.has && p.warranty.daysLeft !== null &&
             p.warranty.daysLeft >= 0 && p.warranty.daysLeft <= days;
    })
    .sort(function (a, b) { return a.warranty.daysLeft - b.warranty.daysLeft; });
}

/* ---------- CRUD ---------- */

/* ------------------------------------------------------------------ */
/*  บิลเดียวหลายรายการ (ซื้อออนไลน์)                                    */
/* ------------------------------------------------------------------ */

/**
 * ซื้อออนไลน์ทีเดียวมักได้ของหลายอย่างจากร้านเดียว
 * จึงเก็บรายการย่อยไว้ในช่องเดียว บรรทัดละหนึ่งรายการ คั่นด้วย |
 *
 *   ชื่อสินค้า | จำนวน | หน่วย | ราคาต่อหน่วย
 *   ปั๊มน้ำ 750W | 1 | เครื่อง | 4250
 *   สายไฟ VAF 2x1.5 | 20 | เมตร | 17.5
 *
 * ตั้งใจเก็บเป็นข้อความ ไม่ใช่ JSON เพราะเจ้าของหอเปิดชีตแก้เองได้ด้วย
 * อ่านรู้เรื่องและพิมพ์แก้ในชีตได้ทันที
 *
 * ยอดรวมของบิล = ผลรวมรายการย่อย + ค่าส่ง − ส่วนลด
 * ซึ่งจะถูกเขียนลงช่อง "ราคารวม" ให้อัตโนมัติ รายงานทุกตัวจึงใช้ค่าเดิมได้เลย
 */
function parseLines_(text) {
  return String(text == null ? '' : text)
    .split(/\r?\n/)
    .map(function (raw) { return String(raw).trim(); })
    .filter(function (raw) { return raw.length > 0; })
    .map(function (raw) {
      var parts = raw.split('|').map(function (x) { return String(x).trim(); });
      var name = parts[0] || '';
      var qty = 1, unit = '', unitPrice = 0;

      if (parts.length >= 4) {
        qty = toNumber_(parts[1]);
        unit = parts[2] || '';
        unitPrice = toNumber_(parts[3]);
      } else if (parts.length === 3) {
        // ชื่อ | จำนวน | ราคาต่อหน่วย  (ไม่ได้ระบุหน่วย)
        qty = toNumber_(parts[1]);
        unitPrice = toNumber_(parts[2]);
      } else if (parts.length === 2) {
        // ชื่อ | ราคา  (ชิ้นเดียว)
        unitPrice = toNumber_(parts[1]);
      }

      if (qty === null || !isFinite(qty)) qty = 1;
      if (unitPrice === null || !isFinite(unitPrice)) unitPrice = 0;

      return {
        name: name,
        qty: qty,
        unit: unit,
        unitPrice: unitPrice,
        total: round2_(qty * unitPrice)
      };
    })
    .filter(function (l) { return l.name || l.total; });
}

/** เขียนกลับเป็นข้อความรูปแบบเดียวกันเสมอ เพื่อให้ชีตอ่านง่าย */
function formatLines_(list) {
  return (list || []).map(function (l) {
    return [
      String(l.name || '').replace(/\|/g, '/'),   // กัน | ในชื่อสินค้าไม่ให้ทำโครงสร้างพัง
      l.qty == null ? 1 : l.qty,
      String(l.unit || '').replace(/\|/g, '/'),
      l.unitPrice == null ? 0 : l.unitPrice
    ].join(' | ');
  }).join('\n');
}

function linesTotal_(list) {
  return round2_((list || []).reduce(function (a, l) { return a + (Number(l.total) || 0); }, 0));
}

/**
 * ยอดรวมของบิลหนึ่งใบ
 * @return {{lines:Array, itemsTotal:number, shipping:number, discount:number, grand:number, count:number}}
 */
function billOf_(p) {
  var lines = parseLines_(p.lines);
  var itemsTotal = linesTotal_(lines);
  var shipping = toNumber_(p.shipping) || 0;
  var discount = toNumber_(p.discount) || 0;
  return {
    lines: lines,
    count: lines.length,
    itemsTotal: itemsTotal,
    shipping: shipping,
    discount: discount,
    grand: round2_(itemsTotal + shipping - discount)
  };
}

function savePurchase_(obj) {
  if (obj.room != null) obj.room = cleanRoom_(obj.room, false);
  obj.buyDate = cleanDate_(obj.buyDate, 'วันที่ซื้อ', true);
  obj.year = yearOf_(obj.buyDate);
  if (obj.buyDate && obj.warrantyMonths) {
    obj.warrantyEnd = toIsoDate_(addMonths_(obj.buyDate, obj.warrantyMonths));
  }

  // ถ้ากรอกรายการย่อยไว้ ให้ยอดรวมกับจำนวนคิดจากรายการย่อยเสมอ
  // จะได้ไม่มีทางที่ยอดรวมกับรายละเอียดในบิลไม่ตรงกัน
  var lines = parseLines_(obj.lines);
  if (lines.length) {
    obj.lines = formatLines_(lines);
    var bill = billOf_(obj);
    obj.price = bill.grand;
    obj.qty = lines.reduce(function (a, l) { return a + (Number(l.qty) || 0); }, 0);
    if (!String(obj.unit || '').trim()) obj.unit = 'รายการ';
    if (!String(obj.item || '').trim()) obj.item = summarizeLines_(lines);
  }

  obj.updatedAt = new Date();

  if (obj.id) {
    var found = findRow_(SHEETS.PURCHASES, obj.id);
    if (found) {
      logActivity_('แก้ไขรายการซื้อ', obj.id, obj.item);
      return updateRow_(SHEETS.PURCHASES, found._row, Object.assign({}, found, obj));
    }
  }
  obj.id = obj.id || uid_('BUY');
  logActivity_('เพิ่มรายการซื้อ', obj.id, obj.item);
  return insertRow_(SHEETS.PURCHASES, obj);
}

/** ตั้งชื่อบิลให้อัตโนมัติจากรายการย่อย เช่น "ปั๊มน้ำ 750W และอีก 3 รายการ" */
function summarizeLines_(lines) {
  if (!lines.length) return '';
  var first = lines[0].name || 'สินค้า';
  return lines.length === 1 ? first : first + ' และอีก ' + (lines.length - 1) + ' รายการ';
}

function deletePurchase_(id) {
  var found = findRow_(SHEETS.PURCHASES, id);
  if (!found) throw new Error('ไม่พบรายการซื้อ: ' + id);
  deleteRow_(SHEETS.PURCHASES, found._row, found);
  logActivity_('ลบรายการซื้อ', id, found.item);
  return true;
}


/* ══════════════════════════════════════════════════════════════
   Maintenance.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * Maintenance.gs — งานซ่อมบำรุงระดับห้อง
 *   • ล้างแอร์ (AcService)      — 1 ห้องมีได้หลายรอบต่อปี
 *   • แจ้งซ่อมตามห้อง (RoomRepairs)
 *   • ทะเบียนห้อง + ทรัพย์สินประจำห้อง
 */

/* ---------- ห้อง ---------- */

function listRooms_() {
  var rows = readRows_(SHEETS.ROOMS);
  var map = {};
  rows.forEach(function (r) { map[String(r.room)] = r; });
  var fans = fanRooms_();
  var xfTag = {};      // ป้ายย้ายห้องที่กำหนดไว้ (เฟส 2f) — ไม่ใช่คอลัมน์ในชีต
  (typeof transferRows_ === 'function' ? transferRows_() : []).forEach(function (x) {      // เว็บแอปหน้าเดียว (artifact) ไม่มี Transfer.gs
    if (x.status !== 'กำหนดไว้') return;
    xfTag[String(x.fromRoom)] = { kind: 'out', date: String(x.moveDate), other: String(x.toRoom) };
    xfTag[String(x.toRoom)] = { kind: 'in', date: String(x.moveDate), other: String(x.fromRoom) };
  });

  // เติมห้องที่ยังไม่มีในชีตให้ครบ 24 ห้องเสมอ
  return FLOORS.map(function (f) {
    return {
      floor: f.floor,
      rooms: f.rooms.map(function (room) {
        var r = map[room] || { room: room, floor: f.floor, status: 'มีผู้เช่า', tenant: '', phone: '', rent: null, moveIn: '', note: '' };
        r.cooling = coolingOf_(room, fans);
        r.transferTag = xfTag[String(room)] || null;
        return r;
      })
    };
  });
}

function saveRoom_(obj) {
  obj.room = cleanRoom_(obj.room, true);
  obj.updatedAt = new Date();
  var cooling = obj.cooling;   // ไม่ได้เก็บในชีต Rooms — เก็บเป็นรายการห้องพัดลมในชีต Settings
  var saved;
  var found = findRow_(SHEETS.ROOMS, obj.room, 'room');
  if (found) {
    logActivity_('แก้ไขข้อมูลห้อง', obj.room, obj.tenant);
    saved = updateRow_(SHEETS.ROOMS, found._row, Object.assign({}, found, obj));
  } else {
    logActivity_('เพิ่มห้อง', obj.room, '');
    saved = insertRow_(SHEETS.ROOMS, obj);
  }
  if (cooling) setRoomCooling_(obj.room, cooling);
  saved.cooling = coolingOf_(obj.room);
  return saved;
}

/* ---------- ห้องแอร์ / ห้องพัดลม ----------
   ห้องพัดลมไม่มีแอร์ให้ล้าง → ไม่นับในตารางล้างแอร์และไม่เตือนครบรอบ
   ติดตั้งหรือถอดแอร์ภายหลังเปลี่ยนได้ ประวัติการล้างเดิมยังอยู่ครบ

   เก็บเป็นรายการเลขห้องในชีต Settings (fan_rooms) แทนการเพิ่มคอลัมน์ในชีต Rooms
   เพราะ Apps Script ที่ยังเป็นโค้ดรุ่นก่อนจะซิงก์ชีต Settings ต่อได้ตามปกติ
   (ถ้าเพิ่มคอลัมน์ ฝั่งที่ยังเป็นรุ่นเก่าจะเขียนแถวห้องทับโดยไม่มีค่านี้ แล้วค่าหาย) */
var COOLING_AC = 'แอร์';
var COOLING_FAN = 'พัดลม';

function fanRooms_() {
  var seen = {};
  return String(getSetting_('fan_rooms', '') || '').split(/[\s,]+/).map(function (r) {
    return String(r).trim();
  }).filter(function (r) {
    if (!r || seen[r]) return false;
    seen[r] = true;
    return true;
  });
}

function coolingOf_(room, fans) {
  return (fans || fanRooms_()).indexOf(String(room)) >= 0 ? COOLING_FAN : COOLING_AC;
}

function setRoomCooling_(room, cooling) {
  room = cleanRoom_(room, true);
  cooling = String(cooling || '').trim();
  if (cooling !== COOLING_AC && cooling !== COOLING_FAN) throw new Error('เลือกได้แค่ "' + COOLING_AC + '" หรือ "' + COOLING_FAN + '"');
  var list = fanRooms_();
  var has = list.indexOf(room) >= 0;
  var fan = cooling === COOLING_FAN;
  if (fan === has) return { room: room, cooling: cooling, changed: false };

  list = fan ? list.concat([room]) : list.filter(function (r) { return r !== room; });
  var order = function (r) { var i = ROOMS.indexOf(r); return i < 0 ? 9999 : i; };
  list.sort(function (a, b) { return order(a) - order(b) || String(a).localeCompare(String(b)); });
  var value = list.join(',');
  if (readRows_(SHEETS.SETTINGS).some(function (r) { return String(r.key) === 'fan_rooms'; })) {
    setSetting_('fan_rooms', value);
  } else {
    var def = DEFAULT_SETTINGS.filter(function (s) { return s.key === 'fan_rooms'; })[0] || { label: 'fan_rooms', note: '' };
    insertRow_(SHEETS.SETTINGS, { key: 'fan_rooms', label: def.label, value: value, note: def.note });
  }
  logActivity_(fan ? 'ตั้งเป็นห้องพัดลม (ไม่มีแอร์)' : 'ตั้งเป็นห้องแอร์', room, '');
  return { room: room, cooling: cooling, changed: true };
}

/* ---------- ล้างแอร์ ---------- */

function acYear_(r) { return r.year || yearOf_(r.serviceDate) || yearOf_(r.bookDate); }
/** นัดไว้แล้วแต่ยังไม่ได้ล้าง (และไม่ได้ยกเลิก) */
function acOpen_(r) { return !r.serviceDate && !!r.bookDate && r.status !== 'ยกเลิก'; }

function listAcService_(year, room) {
  var rows = readRows_(SHEETS.AC_SERVICE);
  rows = inYearOrOpen_(rows, year, acYear_, acOpen_);
  if (room && room !== 'all') rows = rows.filter(function (r) { return String(r.room) === String(room); });

  rows.sort(function (a, b) {
    var da = a.serviceDate || a.bookDate || '';
    var db = b.serviceDate || b.bookDate || '';
    var c = String(db).localeCompare(String(da));
    return c !== 0 ? c : String(a.room).localeCompare(String(b.room));
  });
  return rows.map(function (r) { r.photoRefs = toFileRefs_(r.photos); return r; });
}

/**
 * ตารางล้างแอร์: 1 แถวต่อ 1 ห้อง แสดงทุกรอบของปีที่เลือก + วันที่ล้างล่าสุด
 * ใช้กับหน้า "ล้างแอร์" ที่ต้องดูภาพรวมทั้ง 24 ห้องพร้อมกัน
 */
function acMatrix_(year) {
  var all = readRows_(SHEETS.AC_SERVICE);
  var cycle = Number(getSetting_('ac_cycle_months', 6)) || 6;
  var today = todayIso_();
  var fans = fanRooms_();

  var byRoom = {};
  var roomList = roomsInPlay_(all);
  roomList.forEach(function (r) { byRoom[r] = []; });
  all.forEach(function (r) { byRoom[String(r.room)].push(r); });

  var rows = roomList.map(function (room) {
    var list = byRoom[room].slice().sort(function (a, b) {
      return String(b.serviceDate || b.bookDate || '').localeCompare(String(a.serviceDate || a.bookDate || ''));
    });
    var inYear = inYearOrOpen_(list, year, acYear_, acOpen_);

    var done = list.filter(function (r) { return r.serviceDate; });
    var last = done.length ? done[0].serviceDate : '';
    var fan = fans.indexOf(String(room)) >= 0;   // ห้องพัดลม: ไม่มีกำหนดล้าง
    var nextDue = last && !fan ? toIsoDate_(addMonths_(last, cycle)) : '';
    var overdueDays = nextDue ? -daysBetween_(today, nextDue) : null;

    return {
      room: room,
      floor: floorOf_(room),
      records: inYear.map(function (r) { r.photoRefs = toFileRefs_(r.photos); return r; }),
      roundsInYear: inYear.filter(function (r) { return r.serviceDate; }).length,
      bookedInYear: inYear.filter(function (r) { return !r.serviceDate && r.bookDate; }).length,
      lastService: last,
      nextDue: nextDue,
      overdueDays: overdueDays,
      fan: fan,
      state: fan ? 'ห้องพัดลม' : (!last ? 'ยังไม่เคยล้าง' : (overdueDays > 0 ? 'เกินกำหนด' : 'ปกติ'))
    };
  });

  var years = uniqueYears_(all, ['serviceDate', 'bookDate']);
  var acRows = rows.filter(function (r) { return !r.fan; });
  return {
    year: year || 'all',
    years: years,
    cycleMonths: cycle,
    rooms: rows,
    acRooms: acRows.length,
    fanRooms: rows.filter(function (r) { return r.fan; }).map(function (r) { return r.room; }),
    doneInYear: rows.reduce(function (a, r) { return a + r.roundsInYear; }, 0),
    roomsDoneInYear: acRows.filter(function (r) { return r.roundsInYear > 0; }).length,
    roomsPending: acRows.filter(function (r) { return r.roundsInYear === 0; }).map(function (r) { return r.room; }),
    overdue: rows.filter(function (r) { return r.state === 'เกินกำหนด' || r.state === 'ยังไม่เคยล้าง'; })
  };
}

function saveAcService_(obj) {
  // แก้รายการเดิมที่ไม่ได้ส่งห้องมา = ใช้ห้องเดิม · รายการใหม่ต้องมีห้องเสมอ
  if (obj.room !== undefined || !obj.id) obj.room = cleanRoom_(obj.room, true);
  obj.year = yearOf_(obj.serviceDate) || yearOf_(obj.bookDate) || obj.year || new Date().getFullYear();
  obj.status = obj.status || (obj.serviceDate ? 'ดำเนินการแล้ว' : 'นัดหมายแล้ว');
  obj.updatedAt = new Date();

  if (!obj.round) {
    var same = readRows_(SHEETS.AC_SERVICE).filter(function (r) {
      return String(r.room) === String(obj.room) && String(r.year) === String(obj.year) && String(r.id) !== String(obj.id || '');
    });
    obj.round = same.length + 1;
  }

  if (obj.id) {
    var found = findRow_(SHEETS.AC_SERVICE, obj.id);
    if (found) {
      logActivity_('แก้ไขล้างแอร์', obj.id, obj.room);
      return updateRow_(SHEETS.AC_SERVICE, found._row, Object.assign({}, found, obj));
    }
  }
  // กันกรอกซ้ำ: นัดล้างห้องเดียวกันวันเดียวกันที่ยังไม่ได้ล้าง
  if (!obj.serviceDate && obj.bookDate) {
    var twin = readRows_(SHEETS.AC_SERVICE).filter(function (r) {
      return acOpen_(r) && String(r.room) === String(obj.room) && String(r.bookDate) === String(toIsoDate_(obj.bookDate));
    })[0];
    if (twin) throw new Error('ห้อง ' + obj.room + ' มีนัดล้างแอร์วันที่ ' + thDate_(twin.bookDate) + ' อยู่แล้ว — ไม่ได้บันทึกซ้ำ');
  }
  obj.id = obj.id || uid_('AC');
  logActivity_('เพิ่มล้างแอร์', obj.id, obj.room + ' ' + (obj.serviceDate || obj.bookDate));
  return insertRow_(SHEETS.AC_SERVICE, obj);
}

/**
 * เปลี่ยนสถานะล้างแอร์จากตารางโดยตรง ไม่ต้องเปิดฟอร์ม
 *
 * เจ้าของหอเปลี่ยนสถานะบ่อยกว่าแก้ช่องอื่นมาก การต้องกดดินสอ เปิดฟอร์ม
 * แก้ช่องเดียว แล้วกดบันทึกทุกครั้ง ช้าเกินไปเมื่อต้องไล่อัปเดตหลายห้อง
 *
 * @param {{id:string, status:string}} p
 */
function setAcStatus_(p) {
  var found = findRow_(SHEETS.AC_SERVICE, p && p.id);
  if (!found) throw new Error('ไม่พบรายการล้างแอร์: ' + (p && p.id));

  // รับเฉพาะสถานะที่มีอยู่จริงในระบบ ไม่ให้ยัดค่าอะไรก็ได้เข้ามา
  var allowed = fieldOptions_(SHEETS.AC_SERVICE, 'status');
  var next = String((p && p.status) || '').trim();
  if (allowed.indexOf(next) < 0) throw new Error('สถานะไม่ถูกต้อง: ' + next);

  var patch = { status: next, updatedAt: new Date() };

  // เลือก "ดำเนินการแล้ว" ทั้งที่ยังไม่เคยกรอกวันที่ดำเนินการ = เพิ่งล้างเสร็จวันนี้
  // ต้องเติมวันที่ให้ด้วย ไม่งั้นช่องห้องจะยังขึ้นว่า "ยังไม่เคยล้าง" และรอบถัดไป
  // ก็คำนวณไม่ได้ ทั้งที่แถวในตารางบอกว่าล้างแล้ว — ตัวเลขจะไม่ตรงกันเอง
  // ส่วนขาเปลี่ยนกลับ ไม่ลบวันที่ทิ้ง เพราะนั่นคือการทำลายข้อมูลที่เคยบันทึกไว้
  var filledDate = '';
  if (next === 'ดำเนินการแล้ว' && !found.serviceDate) {
    filledDate = todayIso_();
    patch.serviceDate = filledDate;
    patch.year = yearOf_(filledDate);
  }

  logActivity_('เปลี่ยนสถานะล้างแอร์', found.id,
               found.room + ' รอบที่ ' + (found.round || 1) + ': ' + found.status + ' → ' + next);
  var saved = updateRow_(SHEETS.AC_SERVICE, found._row, Object.assign({}, found, patch));
  saved.filledDate = filledDate;   // ให้หน้าเว็บบอกผู้ใช้ได้ว่าเติมวันที่ให้ด้วย
  return saved;
}

function deleteAcService_(id) {
  var found = findRow_(SHEETS.AC_SERVICE, id);
  if (!found) throw new Error('ไม่พบรายการล้างแอร์: ' + id);
  deleteRow_(SHEETS.AC_SERVICE, found._row, found);
  logActivity_('ลบล้างแอร์', id, found.room);
  return true;
}

/** สร้างนัดล้างแอร์หลายห้องพร้อมกัน (เช่น นัดช่างมาล้างทั้งชั้น) */
function bulkBookAc_(payload) {
  var rooms = (payload && payload.rooms) || [];
  var bookDate = payload && payload.bookDate;
  if (!rooms.length || !bookDate) throw new Error('ต้องระบุห้องและวันที่นัด');
  bookDate = cleanDate_(bookDate, 'วันที่นัด', true);
  var existing = readRows_(SHEETS.AC_SERVICE);
  // ตัดห้องที่ติ๊กซ้ำ และข้ามห้องที่มีนัดวันนี้อยู่แล้ว (กดสร้างนัดซ้ำสองรอบจะได้ไม่เกิดนัดซ้อน)
  var seen = {};
  rooms = rooms.map(function (r) { return cleanRoom_(r, true); }).filter(function (room) {
    if (seen[room]) return false;
    seen[room] = true;
    return !existing.some(function (r) {
      return acOpen_(r) && String(r.room) === String(room) && String(r.bookDate) === String(bookDate);
    });
  });
  if (!rooms.length) throw new Error('ทุกห้องที่เลือกมีนัดล้างแอร์วันที่ ' + thDate_(bookDate) + ' อยู่แล้ว');

  var year = yearOf_(bookDate);
  var rows = rooms.map(function (room) {
    var same = existing.filter(function (r) {
      return String(r.room) === String(room) && String(r.year) === String(year);
    });
    return {
      id: uid_('AC'), room: room, year: year, round: same.length + 1,
      bookDate: bookDate, serviceDate: '', status: 'นัดหมายแล้ว',
      technician: payload.technician || '', cost: toNumber_(payload.cost),
      photos: [], note: payload.note || '', updatedAt: new Date()
    };
  });
  var n = bulkInsert_(SHEETS.AC_SERVICE, rows);
  logActivity_('นัดล้างแอร์หลายห้อง', rooms.join(','), bookDate);
  return n;
}

/* ---------- แจ้งซ่อมตามห้อง ---------- */

function repairYear_(r) { return r.year || yearOf_(r.repairDate) || yearOf_(r.bookDate) || yearOf_(r.reportDate); }
function repairOpen_(r) { return r.status !== 'เสร็จสิ้น' && r.status !== 'ยกเลิก'; }

function listRoomRepairs_(year, room, status) {
  var rows = readRows_(SHEETS.ROOM_REPAIRS);
  rows = inYearOrOpen_(rows, year, repairYear_, repairOpen_);
  if (room && room !== 'all') rows = rows.filter(function (r) { return String(r.room) === String(room); });
  if (status && status !== 'all') rows = rows.filter(function (r) { return r.status === status; });

  rows.sort(function (a, b) {
    var da = a.repairDate || a.bookDate || a.reportDate || '';
    var db = b.repairDate || b.bookDate || b.reportDate || '';
    var c = String(db).localeCompare(String(da));
    return c !== 0 ? c : String(a.room).localeCompare(String(b.room));
  });
  return rows.map(function (r) {
    r.beforeRefs = toFileRefs_(r.photosBefore);
    r.afterRefs = toFileRefs_(r.photosAfter);
    r.todo = parseTodo_(r.items);
    r.progress = todoStats_(r.todo);
    return r;
  });
}

/** ภาพรวมงานซ่อมรายห้องของปีที่เลือก */
function repairMatrix_(year) {
  var all = readRows_(SHEETS.ROOM_REPAIRS);
  // shown = งานของปีที่ดู + งานที่ยังไม่เสร็จของปีอื่น (เห็นในผังห้องเสมอ)
  // scope = เฉพาะของปีที่ดู ใช้รวมจำนวนงานและค่าใช้จ่ายของปีนั้น
  var shown = inYearOrOpen_(all, year, repairYear_, repairOpen_);
  var scope = shown.filter(function (r) { return !r.otherYear; });

  var byRoom = {};
  var roomList = roomsInPlay_(shown);
  roomList.forEach(function (r) { byRoom[r] = []; });
  shown.forEach(function (r) { byRoom[String(r.room)].push(r); });

  var rooms = roomList.map(function (room) {
    var list = byRoom[room].sort(function (a, b) {
      return String(b.repairDate || b.bookDate || '').localeCompare(String(a.repairDate || a.bookDate || ''));
    });
    list.forEach(function (r) {
      r.beforeRefs = toFileRefs_(r.photosBefore);
      r.afterRefs = toFileRefs_(r.photosAfter);
      r.todo = parseTodo_(r.items);
      r.progress = todoStats_(r.todo);
    });

    var open = list.filter(function (r) { return r.status !== 'เสร็จสิ้น' && r.status !== 'ยกเลิก'; });
    return {
      room: room,
      floor: floorOf_(room),
      count: list.length,
      openCount: open.length,
      cost: round2_(sum_(list.filter(function (r) { return !r.otherYear; }), function (r) { return r.cost; })),
      last: list.length ? (list[0].repairDate || list[0].bookDate || '') : '',
      records: list,
      // นับ "จุด" ที่ยังไม่ได้ทำ ไม่ใช่จำนวนใบงาน — ใบเดียวอาจเหลืออีกหลายจุด
      openTasks: sum_(open, function (r) { return r.progress.pending; })
    };
  });

  return {
    year: year || 'all',
    years: uniqueYears_(all, ['repairDate', 'bookDate', 'reportDate']),
    rooms: rooms,
    totalJobs: scope.length,
    openJobs: shown.filter(repairOpen_).length,
    totalCost: round2_(sum_(scope, function (r) { return r.cost; })),
    openTasks: sum_(rooms, function (r) { return r.openTasks; })
  };
}

/* ------------------------------------------------------------------ */
/*  เช็คลิสต์งานซ่อมในหนึ่งครั้ง                                        */
/* ------------------------------------------------------------------ */

/**
 * เข้าซ่อมห้องหนึ่งครั้ง มักซ่อมหลายจุดพร้อมกัน และแต่ละจุดคนละประเภทงาน
 * จึงเก็บเป็นเช็คลิสต์ บรรทัดละหนึ่งงาน
 *
 *   [x] ยาแนวห้องน้ำ | ระบบน้ำ/สุขภัณฑ์
 *   [ ] เก็บสีห้อง | สี/ผนัง/ฝ้า
 *   [ ] เปลี่ยนก๊อกน้ำล้างจาน | ระบบน้ำ/สุขภัณฑ์
 *
 * ใช้ [x] / [ ] เพราะอ่านออกทันทีว่าอันไหนเสร็จแล้ว
 * และเจ้าของหอเปิดชีตพิมพ์ x เองเพื่อติ๊กก็ได้
 *
 * ตัวอ่านยอมรับของเดิมด้วย ทั้งแบบ "1.ยาแนว 2.เก็บสีห้อง" และแบบบรรทัดเปล่า ๆ
 * ข้อมูลเก่าจึงกลายเป็นเช็คลิสต์ได้เองโดยไม่ต้องพิมพ์ใหม่
 */
function parseTodo_(text) {
  var raw = String(text == null ? '' : text);
  if (!raw.trim()) return [];

  var lines = raw.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);

  // ของเดิมเขียนรวมบรรทัดเดียวว่า "1.ยาแนว 2.เก็บสีห้อง 3.ทาสี" — แตกออกให้
  if (lines.length === 1 && /\d\s*[.)]/.test(lines[0]) && !/^\[/.test(lines[0])) {
    lines = lines[0].split(/\s*\d+\s*[.)]\s*/).map(function (x) { return x.trim(); }).filter(Boolean);
  }

  return lines.map(function (line) {
    var done = false;
    var m = line.match(/^\[\s*([xX✓])?\s*\]\s*(.*)$/);
    if (m) { done = !!m[1]; line = m[2]; }

    // ตัดเลขลำดับหน้าบรรทัดทิ้ง ("1. ยาแนว" -> "ยาแนว")
    line = line.replace(/^\d+\s*[.)]\s*/, '').trim();

    var parts = line.split('|');
    return {
      done: done,
      name: String(parts[0] || '').trim(),
      category: String(parts[1] || '').trim()
    };
  }).filter(function (t) { return t.name; });
}

/** เขียนกลับเป็นข้อความรูปแบบเดียวกันเสมอ เพื่อให้ชีตอ่านง่าย */
function formatTodo_(list) {
  return (list || [])
    .filter(function (t) { return String(t.name || '').trim(); })
    .map(function (t) {
      var name = String(t.name).replace(/\|/g, '/').trim();
      var cat = String(t.category || '').replace(/\|/g, '/').trim();
      return '[' + (t.done ? 'x' : ' ') + '] ' + name + (cat ? ' | ' + cat : '');
    }).join('\n');
}

/** ความคืบหน้าของเช็คลิสต์หนึ่งชุด */
function todoStats_(list) {
  var total = (list || []).length;
  var done = (list || []).filter(function (t) { return t.done; }).length;
  return {
    total: total,
    done: done,
    pending: total - done,
    percent: total ? round2_((done / total) * 100) : 0
  };
}

/**
 * ปรับสถานะงานให้ตามเช็คลิสต์
 *
 * @param {boolean=} fromToggle มาจากการติ๊กในเช็คลิสต์หรือเปล่า
 *
 * ตอนกดบันทึกในฟอร์ม (fromToggle = false) จะเดินหน้าอย่างเดียว ไม่ดึงถอยหลัง
 * เพราะผู้ใช้อาจตั้งสถานะเองไว้แล้ว เช่นเลือก "เสร็จสิ้น" ทั้งที่ยังไม่ได้ติ๊กทีละข้อ
 * ระบบไม่ควรไปเถียงกับสิ่งที่เขาเลือกเอง
 *
 * แต่ตอนติ๊กในเช็คลิสต์ (fromToggle = true) การติ๊กคือเจตนาโดยตรง
 * ติ๊กออกจากงานที่ปิดแล้ว จึงดึงกลับมาเป็น "กำลังซ่อม" ได้
 */
function statusFromTodo_(current, stats, fromToggle) {
  if (current === 'ยกเลิก') return current;              // ยกเลิกแล้วคือจบ
  if (!stats.total) return current;
  if (stats.done === stats.total) return 'เสร็จสิ้น';
  if (stats.done > 0 && (current === 'รอดำเนินการ' || current === 'นัดหมายแล้ว')) return 'กำลังซ่อม';
  if (fromToggle && current === 'เสร็จสิ้น' && stats.pending > 0) return 'กำลังซ่อม';
  return current;
}

function saveRoomRepair_(obj) {
  // แก้รายการเดิมที่ไม่ได้ส่งห้องมา = ใช้ห้องเดิม · รายการใหม่ต้องมีห้องเสมอ
  if (obj.room !== undefined || !obj.id) obj.room = cleanRoom_(obj.room, true);
  obj.year = yearOf_(obj.repairDate) || yearOf_(obj.bookDate) || yearOf_(obj.reportDate) || obj.year || new Date().getFullYear();
  obj.status = obj.status || (obj.repairDate ? 'เสร็จสิ้น' : (obj.bookDate ? 'นัดหมายแล้ว' : 'รอดำเนินการ'));
  obj.priority = obj.priority || 'ปกติ';

  // เช็คลิสต์เป็นตัวตั้ง — สถานะกับประเภทงานของทั้งใบตามความคืบหน้าของรายการย่อย
  var todo = parseTodo_(obj.items);
  if (todo.length) {
    obj.items = formatTodo_(todo);
    var stats = todoStats_(todo);
    obj.status = statusFromTodo_(obj.status, stats);
    // ประเภทงานของทั้งใบ ใช้ประเภทที่พบบ่อยที่สุดในเช็คลิสต์ ถ้ายังไม่ได้เลือกเอง
    if (!String(obj.category || '').trim()) obj.category = topCategory_(todo);
  }

  obj.updatedAt = new Date();

  if (obj.id) {
    var found = findRow_(SHEETS.ROOM_REPAIRS, obj.id);
    if (found) {
      logActivity_('แก้ไขงานซ่อมห้อง', obj.id, obj.room);
      return updateRow_(SHEETS.ROOM_REPAIRS, found._row, Object.assign({}, found, obj));
    }
  }
  // กันกรอกซ้ำ: งานที่ยังไม่เสร็จ ห้องเดียวกัน รายการเดียวกัน วันนัดเดียวกัน = งานเดิม
  var twin = readRows_(SHEETS.ROOM_REPAIRS).filter(function (r) {
    return repairOpen_(r) && String(r.room) === String(obj.room) &&
      String(r.items || '') === String(obj.items || '') &&
      String(r.bookDate || '') === String(toIsoDate_(obj.bookDate) || '');
  })[0];
  if (twin) {
    throw new Error('มีงานนี้อยู่แล้ว: ห้อง ' + obj.room + (twin.bookDate ? ' นัด ' + thDate_(twin.bookDate) : '') +
      ' — ไม่ได้บันทึกซ้ำ (งานที่ยังไม่เสร็จดูได้ในผังห้องและในกระดิ่งแจ้งเตือน)');
  }
  obj.id = obj.id || uid_('FIX');
  logActivity_('เพิ่มงานซ่อมห้อง', obj.id, obj.room + ' ' + String(obj.items || '').slice(0, 40));
  return insertRow_(SHEETS.ROOM_REPAIRS, obj);
}

/** ประเภทงานที่พบบ่อยที่สุดในเช็คลิสต์ ใช้เป็นประเภทของทั้งใบ */
function topCategory_(todo) {
  var count = {}, best = '', max = 0;
  (todo || []).forEach(function (t) {
    var c = String(t.category || '').trim();
    if (!c) return;
    count[c] = (count[c] || 0) + 1;
    if (count[c] > max) { max = count[c]; best = c; }
  });
  return best;
}

/**
 * ติ๊กงานทีละรายการจากหน้ารายการโดยไม่ต้องเปิดฟอร์ม
 * @param {{id:string, index:number, done:boolean}} p
 */
function toggleRepairItem_(p) {
  var found = findRow_(SHEETS.ROOM_REPAIRS, p && p.id);
  if (!found) throw new Error('ไม่พบงานซ่อม: ' + (p && p.id));

  var todo = parseTodo_(found.items);
  var i = Number(p.index);
  if (!(i >= 0 && i < todo.length)) throw new Error('ไม่พบรายการที่ ' + (i + 1) + ' ในงานนี้');

  todo[i].done = !!p.done;
  var stats = todoStats_(todo);

  var patch = {
    items: formatTodo_(todo),
    status: statusFromTodo_(found.status, stats, true),
    updatedAt: new Date()
  };
  logActivity_(p.done ? 'ติ๊กงานซ่อมเสร็จ' : 'ยกเลิกติ๊กงานซ่อม', found.id,
               found.room + ' · ' + todo[i].name);

  var saved = updateRow_(SHEETS.ROOM_REPAIRS, found._row, Object.assign({}, found, patch));
  saved.todo = todo;
  saved.progress = stats;
  return saved;
}

function deleteRoomRepair_(id) {
  var found = findRow_(SHEETS.ROOM_REPAIRS, id);
  if (!found) throw new Error('ไม่พบงานซ่อม: ' + id);
  deleteRow_(SHEETS.ROOM_REPAIRS, found._row, found);
  logActivity_('ลบงานซ่อมห้อง', id, found.room);
  return true;
}

/* ---------- ทรัพย์สินประจำห้อง ---------- */

function listAssets_(room) {
  var rows = readRows_(SHEETS.ASSETS);
  if (room && room !== 'all') rows = rows.filter(function (a) { return String(a.room) === String(room); });
  return rows;
}

function saveAsset_(obj) {
  // แก้รายการเดิมที่ไม่ได้ส่งห้องมา = ใช้ห้องเดิม · รายการใหม่ต้องมีห้องเสมอ
  if (obj.room !== undefined || !obj.id) obj.room = cleanRoom_(obj.room, true);
  obj.updatedAt = new Date();
  if (obj.id) {
    var found = findRow_(SHEETS.ASSETS, obj.id);
    if (found) return updateRow_(SHEETS.ASSETS, found._row, Object.assign({}, found, obj));
  }
  obj.id = obj.id || uid_('AST');
  return insertRow_(SHEETS.ASSETS, obj);
}

function deleteAsset_(id) {
  var found = findRow_(SHEETS.ASSETS, id);
  if (!found) throw new Error('ไม่พบทรัพย์สิน: ' + id);
  deleteRow_(SHEETS.ASSETS, found._row, found);
  return true;
}

/* ---------- ประวัติรวมของ 1 ห้อง ---------- */

/** ทุกอย่างที่เคยเกิดกับห้องนี้ เรียงตามเวลา — ใช้ในหน้ารายละเอียดห้อง */
function roomProfile_(room) {
  var info = findRow_(SHEETS.ROOMS, room, 'room') ||
             { room: room, floor: floorOf_(room), status: '', tenant: '', phone: '', rent: null, moveIn: '', note: '' };
  info.cooling = coolingOf_(room);

  var ac = listAcService_('all', room);
  var repairs = listRoomRepairs_('all', room, 'all');
  var assets = listAssets_(room);
  var purchases = readRows_(SHEETS.PURCHASES).filter(function (p) { return String(p.room) === String(room); });

  var timeline = []
    .concat(ac.map(function (r) {
      return { date: r.serviceDate || r.bookDate, type: 'ล้างแอร์', title: 'ล้างแอร์ รอบที่ ' + (r.round || 1),
               detail: r.note || '', status: r.status, cost: r.cost, photos: r.photoRefs, id: r.id };
    }))
    .concat(repairs.map(function (r) {
      // ส่งเช็คลิสต์ไปเป็นรายการ ไม่ใช่ข้อความดิบ ไม่งั้นในไทม์ไลน์จะเห็นเป็น "[x] ยาแนว [x] เก็บสี"
      return { date: r.repairDate || r.bookDate || r.reportDate, type: 'ซ่อมแซม', title: r.category || 'งานซ่อม',
               detail: '', todo: r.todo || [], progress: r.progress || null,
               status: r.status, cost: r.cost,
               photos: (r.afterRefs || []).concat(r.beforeRefs || []), id: r.id };
    }))
    .concat(purchases.map(function (p) {
      return { date: p.buyDate, type: 'ซื้อของเข้าห้อง', title: p.item, detail: p.vendor || '',
               status: '', cost: p.price, photos: toFileRefs_(p.photos), id: p.id };
    }))
    .filter(function (e) { return e.date; })
    .sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });

  return {
    info: info,
    timeline: timeline,
    assets: assets,
    acCount: ac.filter(function (r) { return r.serviceDate; }).length,
    lastAc: ac.filter(function (r) { return r.serviceDate; }).map(function (r) { return r.serviceDate; }).sort().pop() || '',
    repairCount: repairs.length,
    openRepairs: repairs.filter(function (r) { return r.status !== 'เสร็จสิ้น' && r.status !== 'ยกเลิก'; }).length,
    totalCost: round2_(sum_(repairs, function (r) { return r.cost; }) + sum_(ac, function (r) { return r.cost; }))
  };
}

/* ---------- helpers ---------- */

function floorOf_(room) {
  for (var i = 0; i < FLOORS.length; i++) {
    if (FLOORS[i].rooms.indexOf(String(room)) >= 0) return FLOORS[i].floor;
  }
  return Number(String(room).charAt(0)) || null;
}

function uniqueYears_(rows, dateKeys) {
  var set = {};
  rows.forEach(function (r) {
    var y = r.year;
    if (!y) {
      for (var i = 0; i < dateKeys.length && !y; i++) y = yearOf_(r[dateKeys[i]]);
    }
    if (y) set[Number(y)] = true;
  });
  var cur = new Date().getFullYear();
  set[cur] = true;
  return Object.keys(set).map(Number).sort(function (a, b) { return b - a; });
}


/* ══════════════════════════════════════════════════════════════
   Building.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * Building.gs — รายการซ่อมแซมตึกโดยรวม (งานส่วนกลาง ไม่ผูกกับห้องใดห้องหนึ่ง)
 */

function listBuildingRepairs_(year, zone, status) {
  var rows = readRows_(SHEETS.BUILDING_REPAIRS);
  rows = inYearOrOpen_(rows, year,
    function (r) { return r.year || yearOf_(r.endDate) || yearOf_(r.startDate) || yearOf_(r.bookDate); },
    function (r) { return r.status !== 'เสร็จสิ้น' && r.status !== 'ยกเลิก'; });
  if (zone && zone !== 'all') rows = rows.filter(function (r) { return r.zone === zone; });
  if (status && status !== 'all') rows = rows.filter(function (r) { return r.status === status; });

  rows.sort(function (a, b) {
    var da = a.endDate || a.startDate || a.bookDate || String(a.year || '');
    var db = b.endDate || b.startDate || b.bookDate || String(b.year || '');
    return String(db).localeCompare(String(da));
  });

  var today = todayIso_();
  return rows.map(function (r) {
    r.photoRefs = toFileRefs_(r.photos);
    r.slipRefs = toFileRefs_(r.slips);
    r.dueInDays = r.nextDue ? daysBetween_(today, r.nextDue) : null;
    return r;
  });
}

function buildingSummary_(year) {
  var all = readRows_(SHEETS.BUILDING_REPAIRS);
  var today = todayIso_();

  var scope = (year && year !== 'all')
    ? all.filter(function (r) { return String(r.year || yearOf_(r.endDate)) === String(year); })
    : all;

  var byZoneMap = {};
  scope.forEach(function (r) {
    var z = r.zone || 'อื่น ๆ';
    if (!byZoneMap[z]) byZoneMap[z] = { zone: z, count: 0, cost: 0, open: 0 };
    byZoneMap[z].count++;
    byZoneMap[z].cost += toNumber_(r.cost) || 0;
    if (r.status !== 'เสร็จสิ้น' && r.status !== 'ยกเลิก') byZoneMap[z].open++;
  });
  var byZone = Object.keys(byZoneMap).map(function (k) { return byZoneMap[k]; })
    .sort(function (a, b) { return b.cost - a.cost; });

  var byYearMap = {};
  all.forEach(function (r) {
    var y = r.year || yearOf_(r.endDate) || yearOf_(r.startDate);
    if (!y) return;
    if (!byYearMap[y]) byYearMap[y] = { year: Number(y), count: 0, cost: 0 };
    byYearMap[y].count++;
    byYearMap[y].cost += toNumber_(r.cost) || 0;
  });
  var byYear = Object.keys(byYearMap).map(function (k) { return byYearMap[k]; })
    .sort(function (a, b) { return b.year - a.year; });

  var upcoming = all.filter(function (r) {
    if (!r.nextDue) return false;
    var d = daysBetween_(today, r.nextDue);
    return d !== null && d <= 90;
  }).map(function (r) {
    r.dueInDays = daysBetween_(today, r.nextDue);
    return r;
  }).sort(function (a, b) { return a.dueInDays - b.dueInDays; });

  return {
    year: year || 'all',
    years: uniqueYears_(all, ['endDate', 'startDate', 'bookDate']),
    total: all.length,
    yearCount: scope.length,
    yearCost: round2_(sum_(scope, function (r) { return r.cost; })),
    grandCost: round2_(sum_(all, function (r) { return r.cost; })),
    openCount: scope.filter(function (r) { return r.status !== 'เสร็จสิ้น' && r.status !== 'ยกเลิก'; }).length,
    // งานที่ยังไม่ปิดทุกปี (งานที่เปิดไว้ตั้งแต่ปีก่อนก็ยังต้องทำ) — ศูนย์แจ้งเตือนใช้ ไม่ต้องอ่านชีตซ้ำ
    openJobs: all.filter(function (r) { return r.status !== 'เสร็จสิ้น' && r.status !== 'ยกเลิก'; }),
    byZone: byZone,
    byYear: byYear,
    upcoming: upcoming
  };
}

function saveBuildingRepair_(obj) {
  obj.year = yearOf_(obj.endDate) || yearOf_(obj.startDate) || yearOf_(obj.bookDate) || obj.year || new Date().getFullYear();
  obj.status = obj.status || (obj.endDate ? 'เสร็จสิ้น' : (obj.startDate ? 'กำลังดำเนินการ' : (obj.bookDate ? 'นัดหมายแล้ว' : 'รอดำเนินการ')));
  obj.updatedAt = new Date();

  if (obj.id) {
    var found = findRow_(SHEETS.BUILDING_REPAIRS, obj.id);
    if (found) {
      logActivity_('แก้ไขงานซ่อมตึก', obj.id, obj.title);
      return updateRow_(SHEETS.BUILDING_REPAIRS, found._row, Object.assign({}, found, obj));
    }
  }
  // กันกรอกซ้ำ: งานชื่อเดียวกัน วันนัด/วันเริ่มเดียวกัน ที่ยังไม่เสร็จ
  var twin = readRows_(SHEETS.BUILDING_REPAIRS).filter(function (r) {
    return r.status !== 'เสร็จสิ้น' && r.status !== 'ยกเลิก' &&
      String(r.title || '').trim() === String(obj.title || '').trim() &&
      String(r.bookDate || '') === String(toIsoDate_(obj.bookDate) || '') &&
      String(r.startDate || '') === String(toIsoDate_(obj.startDate) || '');
  })[0];
  if (twin && String(obj.title || '').trim()) throw new Error('มีงาน "' + twin.title + '" ที่ยังไม่เสร็จอยู่แล้ว — ไม่ได้บันทึกซ้ำ');
  obj.id = obj.id || uid_('BLD');
  logActivity_('เพิ่มงานซ่อมตึก', obj.id, obj.title);
  return insertRow_(SHEETS.BUILDING_REPAIRS, obj);
}

function deleteBuildingRepair_(id) {
  var found = findRow_(SHEETS.BUILDING_REPAIRS, id);
  if (!found) throw new Error('ไม่พบงานซ่อมตึก: ' + id);
  deleteRow_(SHEETS.BUILDING_REPAIRS, found._row, found);
  logActivity_('ลบงานซ่อมตึก', id, found.title);
  return true;
}


/* ══════════════════════════════════════════════════════════════
   Dashboard.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * Dashboard.gs — หน้าแรก: ตัวเลขสำคัญและสิ่งที่ต้องทำ
 */

function dashboard_(year) {
  var y = year && year !== 'all' ? String(year) : String(new Date().getFullYear());
  var today = todayIso_();

  var main = debtSummary_(LEDGER_MAIN, y);
  var sub = debtSummary_(LEDGER_SUB, y);
  var overview = debtOverview_();   // ยอดรวมจริง ไม่นับก้อนลูกซ้ำกับก้อนแม่
  var buy = purchaseSummary_(y);
  var ac = acMatrix_(y);
  var fix = repairMatrix_(y);
  var bld = buildingSummary_(y);
  var fin = financeSummary_(y);

  var openRepairs = openRepairs_();
  var overdueRepairs = overdueRepairs_(openRepairs, today);

  var rooms = readRows_(SHEETS.ROOMS);
  var occupied = rooms.filter(function (r) { return r.status === 'มีผู้เช่า'; }).length;
  var vacant = rooms.filter(function (r) { return r.status === 'ว่าง'; }).length;

  var spendThisYear = round2_(
    (buy.yearTotal || 0) +
    sum_(listRoomRepairs_(y, 'all', 'all'), function (r) { return r.cost; }) +
    sum_(listAcService_(y, 'all'), function (r) { return r.cost; }) +
    (bld.yearCost || 0)
  );

  return {
    year: y,
    years: mergeYears_([main.years, sub.years, buy.years, ac.years, fix.years, bld.years]),
    building: {
      name: getSetting_('building_name', APP.NAME),
      totalRooms: ROOMS.length,
      occupied: occupied,
      vacant: vacant,
      occupancy: ROOMS.length ? round2_((occupied / ROOMS.length) * 100) : 0
    },
    debtAll: overview,
    debtMain: {
      total: main.totalDebt, paid: main.paid, remaining: main.remaining,
      percent: main.percent, thisYear: main.selectedYearPaid, forecast: main.forecast
    },
    debtSub: {
      total: sub.totalDebt, paid: sub.paid, remaining: sub.remaining,
      percent: sub.percent, thisYear: sub.selectedYearPaid, interestThisYear: sub.selectedYearInterest
    },
    purchases: {
      yearTotal: buy.yearTotal, yearCount: buy.yearCount,
      grandTotal: buy.grandTotal, grandCount: buy.grandCount,
      topCategory: buy.byCategory[0] || null, warranty: buy.warranty
    },
    ac: {
      doneInYear: ac.doneInYear, roomsDone: ac.roomsDoneInYear, acRooms: ac.acRooms,
      roomsPending: ac.roomsPending.length, pendingList: ac.roomsPending,
      overdue: ac.overdue.length, cycleMonths: ac.cycleMonths
    },
    repairs: {
      totalJobs: fix.totalJobs, openJobs: fix.openJobs, totalCost: fix.totalCost,
      overdue: overdueRepairs.length
    },
    buildingRepairs: {
      yearCount: bld.yearCount, yearCost: bld.yearCost,
      openCount: bld.openCount, upcoming: bld.upcoming.length
    },
    finance: {
      income: fin.income, expense: fin.expense, net: fin.net, margin: fin.margin,
      avgIncome: fin.avgIncome, avgExpense: fin.avgExpense,
      byMonth: fin.byMonth, monthsWithData: fin.monthsWithData
    },
    spendThisYear: spendThisYear,
    upcoming: upcomingSchedule_(60),
    // รายการเดียวกับกล่องแจ้งเตือน (งานที่ยังค้างทุกงาน ไม่ใช่แค่ที่เลยกำหนด) ปุ่ม "ดูทั้งหมดในแดชบอร์ด" จึงตรงกัน
    alerts: buildAlerts_(overdueRepairs, ac, bld, today, { openRepairs: openRepairs, openBuilding: bld.openJobs })
  };
}

/** งานซ่อมที่ยังไม่ปิด (ทุกปี) */
function openRepairs_() {
  return listRoomRepairs_('all', 'all', 'all').filter(function (r) {
    return r.status !== 'เสร็จสิ้น' && r.status !== 'ยกเลิก';
  });
}

/** งานซ่อมที่ค้างเกินกำหนดที่ตั้งไว้ */
function overdueRepairs_(openList, today) {
  var overdueDays = Number(getSetting_('overdue_alert_days', 7)) || 7;
  return (openList || []).filter(function (r) {
    var ref = r.bookDate || r.reportDate;
    if (!ref) return false;
    var d = daysBetween_(ref, today);
    return d !== null && d > overdueDays;
  });
}

/**
 * ศูนย์แจ้งเตือน — ใช้กับตัวเลขบนเมนูและกล่องแจ้งเตือนบนแถบหัว
 *
 * ตั้งใจให้เบากว่า dashboard_() มาก เพราะหน้าเว็บเรียกบ่อย
 * (ตอนเปิดระบบ · หลังกดบันทึกทุกครั้ง · ทุกรอบตรวจข้อมูล)
 * จึงคิดเฉพาะสิ่งที่ต้องใช้จริง ไม่แตะยอดหนี้ ยอดซื้อ หรือกราฟรายเดือน
 *
 * @return {{counts:Object, total:number, items:Array}}
 */
/** รายการแจ้งเตือนทั้งหมดของวันนี้ — ที่เดียวที่กล่องแจ้งเตือนและตัวเลขบนเมนูใช้ */
function collectAlerts_() {
  var today = todayIso_();
  var y = String(new Date().getFullYear());
  var open = openRepairs_();
  var bld = buildingSummary_(y);
  return buildAlerts_(overdueRepairs_(open, today), acMatrix_(y), bld, today,
    { openRepairs: open, openBuilding: bld.openJobs });
}

var ALERT_LIST_CAP = 40;   // รายละเอียดที่ส่งไปต่อหน้า (กล่องแสดงหน้าละ 8) — ตัวเลขยังนับครบทุกเรื่อง

function alertCenter_(payload) {
  var items = collectAlerts_();

  // ตัวเลขบนเมนูกับรายการในกล่องแจ้งเตือนมาจากรายการชุดเดียวกันเสมอ
  // (เดิมนับคนละแบบ เมนูบอก "ซ่อมแซม 4" แต่ในกล่องไม่มีงานซ่อมเลยสักรายการ)
  var counts = { repairs: 0, ac: 0, building: 0, purchases: 0, finance: 0 };
  items.forEach(function (a) { counts[a.module] = (counts[a.module] || 0) + 1; });

  // ผู้ใช้แต่ละคนเห็นแล้วหรือยัง — ตัวเลขบนกระดิ่ง = เฉพาะเรื่องที่ยังไม่เคยเห็น
  // เปิดดูแล้วตัวเลขหายไป แต่รายการยังอยู่ในกล่องจนกว่าจะแก้ที่ต้นเหตุ
  var who = alertViewer_(payload);
  var seen = who ? seenAlertKeys_(who) : {};
  items.forEach(function (a) { a.seen = alertKeySeen_(a.key, seen); });
  var unseen = items.filter(function (a) { return !a.seen; });
  var unseenByModule = {};
  unseen.forEach(function (a) { unseenByModule[a.module] = (unseenByModule[a.module] || 0) + 1; });

  // ส่งรายละเอียดไม่เกินหน้าละ ALERT_LIST_CAP แต่ส่ง "ดัชนี" ของทุกเรื่องไปด้วย (สั้นมาก)
  // หน้าเว็บจะได้นับเรื่องใหม่และจดเห็นแล้วได้ครบทุกเรื่อง แม้เรื่องที่ไม่ได้แสดงรายละเอียด
  var shown = {}, list = [];
  items.forEach(function (a) {
    shown[a.module] = (shown[a.module] || 0) + 1;
    if (shown[a.module] <= ALERT_LIST_CAP) list.push(a);
  });

  return {
    counts: counts,
    alertsByModule: counts,
    unseenByModule: unseenByModule,
    total: items.length,
    unseen: unseen.length,
    urgent: items.filter(function (a) { return a.level === 'danger'; }).length,
    // จำ "เห็นแล้ว" ไว้ที่บัญชี (ข้ามเครื่องได้) · เข้าด้วยกุญแจ/ลิงก์แชร์ไม่มีบัญชี ให้หน้าเว็บจำเอง
    seenStore: who ? 'account' : 'device',
    index: items.map(function (a) { return { key: a.key, module: a.module, level: a.level, seen: a.seen }; }),
    items: list,
    at: nowStamp_()
  };
}

/** ชื่อผู้ใช้ที่ใช้จำว่าเห็นการแจ้งเตือนแล้ว ('' = เข้าโดยไม่มีบัญชี) */
function alertViewer_(payload) {
  if (REQUEST_ACTOR_) return REQUEST_ACTOR_.username || '';
  try { return resolveActor_(payload || {}).username || ''; } catch (e) { return ''; }
}

/*
 * รหัสการแจ้งเตือน = "ต้นเรื่อง#ระดับ" เช่น repairs:R12#2
 * เห็นแล้ว = เคยเห็นต้นเรื่องเดียวกันที่ระดับเท่านี้หรือหนักกว่า
 *   เรื่องหนักขึ้น (ระดับสูงขึ้น) → เตือนอีกครั้ง · เรื่องเบาลง (เช่น งานเลยกำหนดถูกนัดใหม่) → ไม่เตือนซ้ำ
 * หน้าเว็บใช้กติกาเดียวกันใน alertKeySeen()
 */
function alertBase_(key) { var i = String(key).lastIndexOf('#'); return i < 0 ? String(key) : String(key).slice(0, i); }
function alertRank_(key) { var i = String(key).lastIndexOf('#'); return i < 0 ? 0 : Number(String(key).slice(i + 1)) || 0; }
function alertKeySeen_(key, seenMap) {
  if (seenMap[key]) return true;
  var base = alertBase_(key), rank = alertRank_(key);
  return Object.keys(seenMap).some(function (k) { return alertBase_(k) === base && alertRank_(k) >= rank; });
}

/*
 * "เห็นแล้ว" เก็บใน Script Properties แยกตามชื่อผู้ใช้ — ไม่เก็บในชีต
 * เพราะทุกครั้งที่ชีตถูกเขียน เวลาแก้ไขล่าสุดของไฟล์ขยับ ทุกเครื่องที่เปิดอยู่จะคิดว่า
 * "มีคนแก้ข้อมูล" แล้วโหลดใหม่หมด (รวมคนที่กำลังกรอกฟอร์มค้างอยู่) แค่เพราะมีคนเปิดดูกระดิ่ง
 * และไม่ต้องเข้าคิวเขียนชีต การเปิดกระดิ่งจึงไม่ไปถ่วงการบันทึกของคนอื่น
 */
var ALERT_SEEN_PREFIX = 'alertSeen:';
var ALERT_SEEN_MAX_CHARS = 8000;   // ค่าหนึ่งช่องของ Properties เก็บได้ราว 9 KB

function seenAlertKeys_(username) {
  var out = {};
  try {
    var list = JSON.parse(props_().getProperty(ALERT_SEEN_PREFIX + username) || '[]');
    if (Array.isArray(list)) list.forEach(function (k) { out[String(k)] = true; });
  } catch (e) { /* ค่าเสีย ถือว่ายังไม่เคยเห็น */ }
  return out;
}

/**
 * จดว่าผู้ใช้เห็นการแจ้งเตือนเหล่านี้แล้ว (เรียกตอนเปิดกล่องแจ้งเตือน)
 * @param {{keys:string[], live:string[]}} payload  live = รหัสของทุกเรื่องที่ยังค้างตอนนี้
 *   เก็บเฉพาะเรื่องที่ยังค้าง เรื่องที่แก้ไปแล้วถูกตัดทิ้งเอง จึงไม่บวมขึ้นเรื่อย ๆ
 *   (เป็นข้อมูลส่วนตัวของผู้ใช้คนนั้นเอง ส่งค่าแปลก ๆ มาก็กระทบแค่ตัวเอง)
 */
function markAlertsSeen_(payload) {
  var who = alertViewer_(payload);
  if (!who) return { stored: false };
  // ตัดทิ้งตาม "ต้นเรื่อง" ที่ยังค้าง ไม่ใช่รหัสเป๊ะ ๆ — เรื่องที่เบาลงยังจำได้ว่าเคยเห็นระดับที่หนักกว่า
  var live = {};
  ((payload && payload.live) || []).forEach(function (k) { live[alertBase_(k)] = true; });
  // หน้าเว็บส่ง "ทุกเรื่องที่เห็นแล้ว" มาทุกครั้ง (ไม่ใช่แค่ส่วนที่เพิ่ม) คำขอสองอันที่ส่งซ้อนกัน
  // จึงไม่ทับกันจนบางเรื่องหายไป
  var keep = {};
  Object.keys(seenAlertKeys_(who)).forEach(function (k) { if (live[alertBase_(k)]) keep[k] = true; });
  ((payload && payload.keys) || []).forEach(function (k) { k = String(k).slice(0, 200); if (live[alertBase_(k)]) keep[k] = true; });
  var list = Object.keys(keep);
  // ตัดของเก่าออกจนพอดีที่เก็บได้ (นับความยาวครั้งเดียว แล้วลบออกทีละรายการ)
  var size = JSON.stringify(list).length;
  while (list.length && size > ALERT_SEEN_MAX_CHARS) size -= JSON.stringify(list.shift()).length + 1;
  props_().setProperty(ALERT_SEEN_PREFIX + who, JSON.stringify(list));
  return { stored: true, seen: list.length };
}

/**
 * รายการ "สิ่งที่ต้องทำ" รวมทุกโมดูล เรียงตามความสำคัญ
 *
 * ทุกรายการมี key คงที่ = โมดูล + ต้นเรื่อง + ระดับ
 * เรื่องเดิมที่ยังไม่แก้ → key เดิม → ถือว่าเห็นแล้ว ไม่เด้งตัวเลขซ้ำ
 * เรื่องเดิมที่หนักขึ้น (เช่น งานซ่อมเพิ่งเลยกำหนด) → key ใหม่ → เด้งตัวเลขให้เห็นอีกครั้ง
 *
 * @param {Object=} extra  { openRepairs, openBuilding } — ใส่มาเพื่อให้ทุกงานที่ยังค้างขึ้นในรายการ
 *                         (แดชบอร์ดไม่ใส่ จะเห็นเฉพาะเรื่องที่ถึงกำหนด/เลยกำหนดเหมือนเดิม)
 */
function buildAlerts_(overdueRepairs, ac, bld, today, extra) {
  extra = extra || {};
  var alerts = [];
  var overdueIds = {};

  overdueRepairs.forEach(function (r) {
    overdueIds[String(r.id)] = true;
    var days = daysBetween_(r.bookDate || r.reportDate, today);
    var urgent = r.priority === 'ด่วนมาก';
    alerts.push({
      level: urgent ? 'danger' : 'warn',
      icon: '🔧', module: 'repairs',
      title: 'ห้อง ' + r.room + ' — งานซ่อมค้าง ' + days + ' วัน',
      detail: String(r.items || '').slice(0, 80),
      // สถานะจริง (เลยกำหนด/ยังไม่เลย × ด่วน/ไม่ด่วน) ไม่ใช่สีของป้าย — สองสถานะบางคู่สีเดียวกัน
      // ระดับ: ค้าง 1 · เลยกำหนด 2 · ด่วนมาก 3 · ด่วนมากและเลยกำหนด 4
      ref: r.id, key: 'repairs:' + r.id + '#' + (urgent ? 4 : 2)
    });
  });
  (extra.openRepairs || []).forEach(function (r) {
    if (overdueIds[String(r.id)]) return;
    var urgent = r.priority === 'ด่วนมาก';
    alerts.push({
      level: urgent ? 'warn' : 'info', icon: '🔧', module: 'repairs',
      title: 'ห้อง ' + r.room + ' — ' + (r.status || 'รอดำเนินการ') +
        (r.bookDate ? ' · นัด ' + thDate_(r.bookDate) : ''),
      detail: String(r.items || '').slice(0, 80),
      ref: r.id, key: 'repairs:' + r.id + '#' + (urgent ? 3 : 1)
    });
  });

  ac.overdue.forEach(function (r) {
    var never = r.state === 'ยังไม่เคยล้าง';
    alerts.push({
      level: never ? 'warn' : 'info',
      icon: '❄️', module: 'ac',
      title: 'ห้อง ' + r.room + ' — ' + (never ? 'ยังไม่เคยบันทึกการล้างแอร์' : 'ถึงกำหนดล้างแอร์'),
      detail: r.lastService ? ('ล้างล่าสุด ' + thDate_(r.lastService) + ' · ครบกำหนด ' + thDate_(r.nextDue)) : 'ยังไม่มีประวัติการล้าง',
      // ผูกกับวันครบกำหนด: ล้างแล้วรอบหน้าครบอีก = เรื่องใหม่
      ref: r.room, key: 'ac:' + r.room + ':' + (r.nextDue || 'never') + '#1'
    });
  });

  expiringWarranties_().forEach(function (p) {
    alerts.push({
      level: 'info', icon: '🛡️', module: 'purchases',
      title: 'ประกันใกล้หมด: ' + String(p.item).slice(0, 50),
      detail: 'หมดอายุ ' + thDate_(p.warranty.end) + ' (อีก ' + p.warranty.daysLeft + ' วัน)',
      ref: p.id, key: 'purchases:' + p.id + ':' + p.warranty.end + '#1'
    });
  });

  var dueIds = {};
  bld.upcoming.forEach(function (r) {
    dueIds[String(r.id)] = true;
    var late = r.dueInDays < 0;
    alerts.push({
      level: late ? 'warn' : 'info', icon: '🏢', module: 'building',
      title: 'งานตึก: ' + r.title,
      detail: 'ครบกำหนดรอบถัดไป ' + thDate_(r.nextDue) + (late ? ' (เลยกำหนดแล้ว)' : ' (อีก ' + r.dueInDays + ' วัน)'),
      ref: r.id, key: 'building:' + r.id + ':' + r.nextDue + '#' + (late ? 2 : 1)
    });
  });
  (extra.openBuilding || []).forEach(function (r) {
    if (dueIds[String(r.id)]) return;
    alerts.push({
      level: 'info', icon: '🏢', module: 'building',
      title: 'งานตึก: ' + r.title + ' — ' + (r.status || 'รอดำเนินการ'),
      detail: [r.zone, r.contractor, r.bookDate ? 'นัด ' + thDate_(r.bookDate) : ''].filter(String).join(' · '),
      ref: r.id, key: 'building:' + r.id + ':open#1'
    });
  });

  var bills = missingBills_();
  if (bills.missing.length) {
    alerts.push({
      level: 'info', icon: '🧾', module: 'finance',
      title: 'ยังไม่ได้บันทึกบิลเดือน ' + bills.label,
      detail: 'ขาด: ' + bills.missing.join(' · '),
      // หนึ่งเรื่องต่อเดือน — บันทึกบิลไปบางส่วน (เรื่องเล็กลง) ไม่ควรเด้งเตือนว่าเป็นเรื่องใหม่
      ref: '', key: 'finance:bills:' + bills.year + '-' + bills.month + '#1'
    });
  }

  var order = { danger: 0, warn: 1, info: 2 };
  alerts.sort(function (a, b) { return order[a.level] - order[b.level]; });
  return alerts;
}

function mergeYears_(lists) {
  var set = {};
  lists.forEach(function (l) { (l || []).forEach(function (y) { if (y) set[Number(y)] = true; }); });
  set[new Date().getFullYear()] = true;
  return Object.keys(set).map(Number).sort(function (a, b) { return b - a; });
}

/** ค้นหาข้ามทุกโมดูล */
function globalSearch_(q) {
  var s = String(q || '').trim().toLowerCase();
  if (s.length < 2) return [];
  var out = [];

  function scan(rows, module, label, fields) {
    rows.forEach(function (r) {
      var hay = fields.map(function (f) { return String(r[f] || ''); }).join(' ').toLowerCase();
      if (hay.indexOf(s) >= 0) {
        out.push({
          module: module, label: label, id: r.id || r.room,
          title: String(r[fields[0]] || r.room || ''),
          detail: [r.room, r.year, r.buyDate || r.repairDate || r.payDate || r.endDate || r.date].filter(String).join(' · ')
        });
      }
    });
  }

  scan(readRows_(SHEETS.PURCHASES), 'purchases', 'รายการซื้อของ', ['item', 'lines', 'vendor', 'orderNo', 'note', 'category']);
  scan(readRows_(SHEETS.ROOM_REPAIRS), 'repairs', 'ซ่อมแซมห้อง', ['items', 'note', 'technician', 'category']);
  scan(readRows_(SHEETS.BUILDING_REPAIRS), 'building', 'ซ่อมแซมตึก', ['title', 'note', 'contractor', 'zone']);
  scan(readRows_(SHEETS.AC_SERVICE), 'ac', 'ล้างแอร์', ['note', 'technician']);
  scan(readRows_(SHEETS.DEBT_PAYMENTS), 'debt', 'ชำระหนี้', ['installment', 'note', 'payer']);
  scan(readRows_(SHEETS.ROOMS), 'rooms', 'ห้อง', ['tenant', 'phone', 'note']);
  scan(readRows_(SHEETS.FINANCE), 'finance', 'รายรับ-รายจ่าย', ['kind', 'note', 'billMonth', 'channel']);

  return out.slice(0, 60);
}

/**
 * ปฏิทินงานที่กำลังจะถึงภายใน N วัน — รวมทุกโมดูล
 * ใช้ตอบคำถาม "อาทิตย์นี้ต้องทำอะไรบ้าง"
 */
function upcomingSchedule_(days) {
  days = Number(days || 60);
  var today = todayIso_();
  var out = [];

  listAcService_('all', 'all').forEach(function (r) {
    if (r.serviceDate || !r.bookDate) return;
    var d = daysBetween_(today, r.bookDate);
    if (d === null || d < -30 || d > days) return;
    out.push({ date: r.bookDate, daysLeft: d, icon: '❄️', module: 'ac',
               title: 'ล้างแอร์ ห้อง ' + r.room, detail: r.technician || '', id: r.id });
  });

  listRoomRepairs_('all', 'all', 'all').forEach(function (r) {
    if (r.repairDate || !r.bookDate) return;
    var d = daysBetween_(today, r.bookDate);
    if (d === null || d < -30 || d > days) return;
    out.push({ date: r.bookDate, daysLeft: d, icon: '🔧', module: 'repairs',
               title: 'ซ่อม ห้อง ' + r.room, detail: String(r.items || '').slice(0, 60), id: r.id });
  });

  listBuildingRepairs_('all', 'all', 'all').forEach(function (r) {
    var ref = r.endDate ? r.nextDue : (r.bookDate || r.nextDue);
    if (!ref) return;
    var d = daysBetween_(today, ref);
    if (d === null || d < -30 || d > days) return;
    out.push({ date: ref, daysLeft: d, icon: '🏢', module: 'building',
               title: r.title, detail: r.zone || '', id: r.id });
  });

  out.sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
  return out;
}

/** ค่าใช้จ่ายสะสมรายห้อง — ซ่อม + ล้างแอร์ + ของที่ซื้อเข้าห้อง */
function costPerRoom_(year) {
  var repairs = listRoomRepairs_(year, 'all', 'all');
  var ac = listAcService_(year, 'all');
  var purchases = listPurchases_(year, {});

  var map = {};
  // รวมห้องที่โผล่ในข้อมูลแต่ยังไม่อยู่ในทะเบียนด้วย ไม่งั้นค่าใช้จ่ายของห้องนั้นหายไปเฉย ๆ
  // ส่วนรายการซื้อของที่ไม่ได้ระบุห้อง (ของส่วนกลาง) ไม่นับเข้าห้องไหน เหมือนเดิม
  var roomList = roomsInPlay_(repairs, ac, purchases.filter(function (p) { return p.room; }));
  roomList.forEach(function (r) {
    map[r] = { room: r, floor: floorOf_(r), repair: 0, ac: 0, purchase: 0, total: 0, jobs: 0 };
  });
  repairs.forEach(function (r) {
    if (!map[r.room]) return;
    map[r.room].repair += toNumber_(r.cost) || 0;
    map[r.room].jobs++;
  });
  ac.forEach(function (r) {
    if (!map[r.room]) return;
    map[r.room].ac += toNumber_(r.cost) || 0;
  });
  purchases.forEach(function (p) {
    if (!map[p.room]) return;
    map[p.room].purchase += toNumber_(p.price) || 0;
  });

  var rows = roomList.map(function (r) {
    var x = map[r];
    x.total = round2_(x.repair + x.ac + x.purchase);
    x.repair = round2_(x.repair); x.ac = round2_(x.ac); x.purchase = round2_(x.purchase);
    return x;
  });
  var total = sum_(rows, function (r) { return r.total; });
  return {
    year: year || 'all',
    rooms: rows.slice().sort(function (a, b) { return b.total - a.total; }),
    total: round2_(total),
    average: rows.length ? round2_(total / rows.length) : 0
  };
}

/* ------------------------------------------------------------------ */
/*  ปฏิทินงานรวม                                                       */
/* ------------------------------------------------------------------ */

/**
 * เหตุการณ์ทั้งหมดของเดือนหนึ่ง รวมทุกโมดูล — ไม่ผูกกับตัวเลือกปีบนแถบหัว
 * เลื่อนข้ามปีได้ต่อเนื่อง งานที่นัดไว้ปีหน้าจึงเห็นได้โดยไม่ต้องสลับปี
 *
 * state: done = ทำแล้ว · due = ยังไม่ถึง/ถึงกำหนดวันนี้ · late = เลยวันแล้วยังไม่ได้ทำ
 *
 * @param {string} ym 'YYYY-MM' (ว่าง = เดือนนี้)
 */
function calendarMonth_(ym) {
  var today = todayIso_();
  var m = String(ym || '').match(/^(\d{4})-(\d{2})$/);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12 || Number(m[1]) < 2000 || Number(m[1]) > 2100) {
    ym = today.slice(0, 7);
    m = ym.match(/^(\d{4})-(\d{2})$/);
  }
  var y = Number(m[1]), mo = Number(m[2]);
  var lastDay = new Date(y, mo, 0).getDate();
  var events = [];

  function inMonth(d) { return !!d && String(d).slice(0, 7) === ym; }
  function add(date, module, icon, title, detail, done, ref) {
    if (!inMonth(date)) return;
    events.push({
      date: String(date).slice(0, 10), module: module, icon: icon,
      title: title, detail: detail || '', ref: ref || '',
      state: done ? 'done' : (String(date).slice(0, 10) < today ? 'late' : 'due')
    });
  }

  // งานซ่อมห้อง: วันที่ซ่อมจริงถ้าเสร็จแล้ว ไม่งั้นวันนัด
  readRows_(SHEETS.ROOM_REPAIRS).forEach(function (r) {
    if (r.status === 'ยกเลิก') return;
    var detail = parseTodo_(r.items).map(function (t) { return t.name; }).join(' · ').slice(0, 90);
    if (!repairOpen_(r)) add(r.repairDate || r.bookDate, 'repairs', '🔧', 'ซ่อม ห้อง ' + r.room, detail, true, r.id);
    else add(r.bookDate, 'repairs', '🔧', 'นัดซ่อม ห้อง ' + r.room, detail, false, r.id);
  });

  // ล้างแอร์: ล้างแล้ว / นัดไว้ / ครบรอบที่ยังไม่ได้นัด
  var booked = {};
  readRows_(SHEETS.AC_SERVICE).forEach(function (r) {
    if (r.status === 'ยกเลิก') return;
    if (r.serviceDate) add(r.serviceDate, 'ac', '❄️', 'ล้างแอร์ ห้อง ' + r.room, r.technician, true, r.id);
    else if (r.bookDate) {
      booked[String(r.room)] = true;
      add(r.bookDate, 'ac', '❄️', 'นัดล้างแอร์ ห้อง ' + r.room, r.technician, false, r.id);
    }
  });
  acMatrix_('all').rooms.forEach(function (r) {
    if (!r.nextDue || booked[String(r.room)]) return;       // นัดไว้แล้วไม่ต้องเตือนซ้ำ
    add(r.nextDue, 'ac', '❄️', 'ครบรอบล้างแอร์ ห้อง ' + r.room, 'ล้างล่าสุด ' + thDate_(r.lastService), false, r.room);
  });

  // งานตึก: เสร็จแล้ว / นัดหรือเริ่ม / ครบกำหนดรอบถัดไป
  readRows_(SHEETS.BUILDING_REPAIRS).forEach(function (r) {
    if (r.status === 'ยกเลิก') return;
    var open = r.status !== 'เสร็จสิ้น';
    if (!open) add(r.endDate || r.startDate || r.bookDate, 'building', '🏢', r.title, r.zone, true, r.id);
    else add(r.bookDate || r.startDate, 'building', '🏢', 'นัดงานตึก: ' + r.title, r.zone, false, r.id);
    if (r.nextDue) add(r.nextDue, 'building', '🏢', 'ครบรอบ: ' + r.title, r.zone, false, r.id);
  });

  // หนี้: รายการที่โอนจริง + วันครบกำหนดผ่อนของก้อนที่ยังไม่ปิด (เดือนนี้เป็นต้นไป)
  var debts = readRows_(SHEETS.DEBTS);
  var pays = listDebtPayments_(null, 'all');
  var g = debtGraph_(debts, pays);
  var paidThisMonth = {};
  pays.forEach(function (p) {
    if (!inMonth(p.payDate)) return;
    (p._toDebts || []).forEach(function (id) { paidThisMonth[id] = true; });
    if (isAdjustment_(p)) return;
    add(p.payDate, 'debt', '💰', 'โอนใช้หนี้ ' + fmtMoney_(p.amount) + ' บาท',
      p.installment ? 'งวด ' + p.installment : '', true, p.id);
  });
  if (ym >= today.slice(0, 7)) {
    debts.forEach(function (d) {
      var day = toNumber_(d.dueDay);
      if (!day || d.status === 'ปิดหนี้แล้ว' || d.status === 'พักชำระ') return;
      var principal = toNumber_(d.principal) || 0;
      if (principal > 0 && g.paidOf(d).principal >= principal - 0.005) return;   // ชำระครบแล้ว
      var date = ym + '-' + ('0' + Math.min(Math.max(1, day), lastDay)).slice(-2);
      add(date, 'debt', '💰', 'ครบกำหนดผ่อน: ' + d.title,
        d.planPerMonth ? 'แผนผ่อน ' + fmtMoney_(d.planPerMonth) + ' บาท' : '', !!paidThisMonth[String(d.id)], d.id);
    });
  }

  // ประกันหมดอายุ
  readRows_(SHEETS.PURCHASES).forEach(function (p) {
    var w = warrantyState_(p, today);
    if (!w.has || !w.end) return;
    add(w.end, 'purchases', '🛡️', 'ประกันหมด: ' + String(p.item).slice(0, 50), p.vendor, w.end < today, p.id);
  });

  var rank = { late: 0, due: 1, done: 2 };
  events.sort(function (a, b) {
    return a.date.localeCompare(b.date) || rank[a.state] - rank[b.state] || a.module.localeCompare(b.module);
  });
  return { ym: ym, year: y, month: mo, days: lastDay, today: today, events: events };
}


/* ══════════════════════════════════════════════════════════════
   BillCalc.gs
   ══════════════════════════════════════════════════════════════ */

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


/* ══════════════════════════════════════════════════════════════
   BillSettings.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * BillSettings.gs — เก็บ/อ่าน/ตรวจสิทธิ์ ของ "ตั้งค่าบิล" (ตาราง Bill* อยู่บน Cloudflare อย่างเดียว)
 * สูตรคำนวณอยู่ที่ BillCalc.gs · ที่นี่ตรวจข้อมูลที่รับเข้า แล้วอ่าน/เขียนตาราง
 * ข้อมูลผิด → throw Error ภาษาไทยที่บอกชื่อช่อง (api() แปลงเป็น ok:false ให้)
 * ห้ามเขียนเลขบัญชี/พร้อมเพย์เต็มลงประวัติการแก้ไข
 */

var BILL_FILE_MAX_BYTES = 400 * 1024;
var BILL_FILE_MIME = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+\/]+={0,2})$/;
var BILL_MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
var BILL_TIER_METHOD = 'คิดตามจริง (แบบขั้นบันได)';
var BILL_FLAT_METHOD = 'เหมาจ่ายรายเดือน';
var BILL_HEAD_METHOD = 'เหมาจ่ายรายหัว';
var BILL_NO_METHOD = 'ไม่เก็บ';
var BILL_OCCUPIED = 'มีผู้เช่า';
var BILL_BUSINESS_TYPES = ['บุคคลธรรมดา', 'นิติบุคคล'];
var BILL_COPY_MODES = ['ต้นฉบับ+สำเนาใน 1 แผ่น', 'ต้นฉบับอย่างเดียว', 'ต้นฉบับและสำเนาแยกแผ่น'];
var BILL_EMAIL_RE = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
var BILL_QR_PROMPTPAY_AID = 'A000000677010111';
/** ช่องของ BillRooms ที่แก้ได้ทีละช่อง (patch) */
var BILL_ROOM_FIELDS = ['rentRoom', 'rentFurniture', 'elecMethod', 'elecRate', 'elecParams',
  'waterMethod', 'waterRate', 'waterParams', 'persons', 'accountId', 'lateFeeMode', 'note'];
/** ช่องตัวเลขในค่าตั้งเพิ่มเติม (elecParams/waterParams) */
var BILL_CFG_NUMBERS = ['rate', 'flat', 'perHead', 'minAmount', 'minUnits', 'minFlat'];

/** ใช้ได้เฉพาะบนระบบหลัก (Cloudflare) — ฝั่ง Apps Script ไม่สร้างตาราง Bill */
function requireBillHost_() {
  if (!onCloudflare_()) throw new Error('ตั้งค่าหอพักใช้ได้บนระบบหลัก (Cloudflare) เท่านั้น');
}

/* ------------------------------------------------------------------ */
/*  ตัวช่วยตรวจข้อมูล                                                   */
/* ------------------------------------------------------------------ */

function billColLabel_(sheet, key) {
  var cols = SCHEMA[sheet] || [];
  for (var i = 0; i < cols.length; i++) if (cols[i].key === key) return cols[i].label;
  return key;
}

function billHasKey_(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

/** ทศนิยมเกิน 2 ตำแหน่งหรือไม่ (เงิน/ราคาต่อหน่วยเก็บเป็นสตางค์ ไม่ปัดเศษให้เงียบ ๆ) */
function billOverTwoDec_(n) {
  return Math.abs(n * 100 - Math.round(n * 100)) > 1e-6;
}

/** ตัวเลขจำกัดค่า (ไม่ใช่ Infinity/NaN) → number · ไม่ใช่ → null */
function billFiniteNum_(v) {
  var n = toNumber_(v);
  return n === null || !isFinite(n) ? null : n;
}

/**
 * ตัวเลข ≥ min · ว่าง → emptyValue · ไม่ใช่ตัวเลข/อนันต์ → error ที่มีชื่อช่อง
 * maxDec: ไม่ระบุ = ทศนิยมได้ไม่เกิน 2 ตำแหน่ง (เงิน/ราคา) · null = ไม่จำกัด (จำนวนหน่วย)
 */
function billCleanNumber_(v, label, min, emptyValue, maxDec) {
  if (v === null || v === undefined || String(v).trim() === '') return emptyValue;
  var n = billFiniteNum_(v);
  if (n === null) throw new Error(label + ': ต้องเป็นตัวเลข');
  if (min !== null && n < min) throw new Error(label + ': ต้องไม่น้อยกว่า ' + min);
  if (maxDec !== null && billOverTwoDec_(n)) throw new Error(label + ': ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง');
  return n;
}

function billCleanText_(v, label, max, required) {
  var s = String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').replace(/^ | $/g, '');
  if (required && !s) throw new Error(label + ': กรุณาระบุ');
  if (s.length > max) throw new Error(label + ': ยาวเกินไป (ไม่เกิน ' + max + ' ตัวอักษร)');
  return s;
}

function billCleanBool_(v) {
  return v === true || String(v).toLowerCase() === 'true';
}

function billCleanOption_(v, options, label, emptyOk) {
  var s = String(v === null || v === undefined ? '' : v).trim();
  if (!s && emptyOk) return '';
  if (options.indexOf(s) < 0) throw new Error(label + ': ค่าที่เลือกไม่ถูกต้อง' + (s ? ' (' + s + ')' : ''));
  return s;
}

/** เลขผู้เสียภาษี/บัตรประชาชน 13 หลัก ตรวจตัวเลขท้าย (หลักที่ 13 = (11 − (Σ หลัก i × (14−i), i=1..12) mod 11) mod 10) */
function billTaxIdValid_(id) {
  var s = String(id === null || id === undefined ? '' : id);
  if (!/^\d{13}$/.test(s)) return false;
  var sum = 0;
  for (var i = 0; i < 12; i++) sum += Number(s.charAt(i)) * (13 - i);
  return (11 - (sum % 11)) % 10 === Number(s.charAt(12));
}

/** รูปส่วนตัว (บัตรประชาชน) รหัสขึ้นต้น PID- — เปิดได้เฉพาะ tenantDoc.* ของผู้ดูแล · ไม่ส่งลง Drive · ใช้เป็นรูปอื่นของบิลไม่ได้ */
function billBlobIsPrivate_(id) { return /^PID-/.test(String(id === null || id === undefined ? '' : id)); }

function billFileExists_(id) {
  if (billBlobIsPrivate_(id)) return false;
  return !!billBlobGet_(id);
}

function billCleanFileRef_(v, label) {
  var id = String(v === null || v === undefined ? '' : v).trim();
  if (id && !billFileExists_(id)) throw new Error(label + ': ไม่พบรูปที่อ้างถึง');
  return id;
}

function billLast4_(s) {
  s = String(s || '');
  return s.length > 4 ? s.slice(s.length - 4) : s;
}

function billMask_(s) {
  s = String(s || '');
  return s ? '•••• ' + billLast4_(s) : '';
}

/** แปลง JSON/Object → Object (ว่าง = null) */
function billParseJson_(v, label) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'object') return v;
  try { return JSON.parse(String(v)); }
  catch (e) { throw new Error(label + ': รูปแบบข้อมูลไม่ถูกต้อง'); }
}

/**
 * ตรวจขั้นบันได → คืนรายการที่จัดรูปแล้ว
 * kind 'util' = rate|flat · 'late' = daily|flat · from เป็นจำนวนเต็มเริ่ม 1 ต่อเนื่องไม่ซ้อนไม่เว้น
 * เฉพาะช่วงสุดท้ายที่ to = null ได้ · แต่ละช่วงมี rate/daily หรือ flat อย่างใดอย่างหนึ่ง ≥ 0
 */
function billCheckTiers_(tiers, label, kind) {
  if (tiers === null || tiers === undefined || tiers === '') return [];
  if (!Array.isArray(tiers)) throw new Error(label + ': ขั้นบันไดต้องเป็นรายการ');
  var per = kind === 'late' ? 'daily' : 'rate';
  var perLabel = kind === 'late' ? 'ค่าปรับต่อวัน' : 'ราคาต่อหน่วย';
  var out = [], prevTo = 0;
  for (var i = 0; i < tiers.length; i++) {
    var t = tiers[i], at = label + ' ช่วงที่ ' + (i + 1);
    if (!t || typeof t !== 'object') throw new Error(at + ': ข้อมูลไม่ถูกต้อง');
    var from = toNumber_(t.from);
    if (from === null || Math.floor(from) !== from || from < 1) throw new Error(at + ': "ตั้งแต่" ต้องเป็นจำนวนเต็มตั้งแต่ 1');
    if (from !== prevTo + 1) {
      throw new Error(at + ': "ตั้งแต่" ต้องเป็น ' + (prevTo + 1) + (i === 0 ? ' (ช่วงแรกเริ่มที่ 1)' : ' ต่อจากช่วงก่อนหน้าไม่เว้นไม่ซ้อน'));
    }
    var to = null;
    if (t.to !== null && t.to !== undefined && String(t.to).trim() !== '') {
      to = toNumber_(t.to);
      if (to === null || Math.floor(to) !== to || to < from) throw new Error(at + ': "ถึง" ต้องเป็นจำนวนเต็มไม่น้อยกว่า "ตั้งแต่"');
    } else if (i < tiers.length - 1) {
      throw new Error(at + ': เฉพาะช่วงสุดท้ายเท่านั้นที่ไม่ใส่ "ถึง" ได้');
    }
    var hasPer = t[per] !== null && t[per] !== undefined && String(t[per]).trim() !== '';
    var hasFlat = t.flat !== null && t.flat !== undefined && String(t.flat).trim() !== '';
    if (hasPer === hasFlat) throw new Error(at + ': ต้องใส่ ' + perLabel + ' หรือ ยอดเหมา อย่างใดอย่างหนึ่งเท่านั้น');
    var val = billFiniteNum_(hasPer ? t[per] : t.flat);
    if (val === null || val < 0) throw new Error(at + ': ' + (hasPer ? perLabel : 'ยอดเหมา') + ' ต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
    if (billOverTwoDec_(val)) throw new Error(at + ': ' + (hasPer ? perLabel : 'ยอดเหมา') + ' ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง');
    var rec = { from: from, to: to };
    rec[hasPer ? per : 'flat'] = val;
    out.push(rec);
    prevTo = to === null ? from : to;
  }
  return out;
}

/** ค่าตั้งเพิ่มเติมค่าน้ำ/ไฟ → Object ที่จัดรูปแล้ว (เก็บเป็น JSON) */
function billCleanUtilCfg_(raw, label, allowBillRate) {
  var obj = billParseJson_(raw, label);
  if (obj === null) return {};
  if (typeof obj !== 'object' || Array.isArray(obj)) throw new Error(label + ': รูปแบบข้อมูลไม่ถูกต้อง');
  var out = {}, keys = BILL_CFG_NUMBERS.slice();
  if (allowBillRate) keys.push('billRate');
  keys.forEach(function (k) {
    if (!billHasKey_(obj, k)) return;
    var n = billCleanNumber_(obj[k], label + ' (' + k + ')', 0, null);
    if (n !== null) out[k] = n;
  });
  if (billHasKey_(obj, 'tiers')) out.tiers = billCheckTiers_(obj.tiers, label, 'util');
  return out;
}

/** ค่าตั้งของห้องหนึ่งฝั่ง ('elec'|'water') → cfg สำหรับ billUtilityCharge_ */
function billRoomCfg_(row, side) {
  var cfg = {}, params = {};
  try { params = billParseJson_(row[side + 'Params'], '') || {}; } catch (e) { params = {}; }
  Object.keys(params).forEach(function (k) { cfg[k] = params[k]; });
  var rate = row[side + 'Rate'];
  if (rate !== null && rate !== undefined && rate !== '') cfg.rate = rate;
  var method = row[side + 'Method'];
  // เหมาจ่าย: ยอดอยู่ในค่าตั้งเพิ่มเติม ถ้าไม่ได้ใส่ ใช้ช่องอัตราแทน
  if (method === BILL_FLAT_METHOD && !billHas_(cfg.flat) && billHas_(rate)) cfg.flat = rate;
  if (method === BILL_HEAD_METHOD && !billHas_(cfg.perHead) && billHas_(rate)) cfg.perHead = rate;
  return cfg;
}

/* ------------------------------------------------------------------ */
/*  อ่านทั้งหมด                                                         */
/* ------------------------------------------------------------------ */

function billSettingMap_() {
  var map = {};
  readRows_(SHEETS.SETTINGS).forEach(function (r) { map[String(r.key)] = String(r.value === null || r.value === undefined ? '' : r.value); });
  return map;
}

/** ค่าตั้งระดับหอพักที่แก้ในหน้าตั้งค่าหอพัก: ขึ้นต้น bill_ + ค่าเตือนสัญญาใกล้หมด (เฟส 2a) */
function billBuildingKey_(key) {
  key = String(key);
  return key.indexOf('bill_') === 0 || key === 'tenancy_expiry_warn_days' || key === 'room_asset_items' || key === 'room_asset_prices';
}

/** ค่าทั้งตึก: ค่าในตารางตั้งค่าถ้ามี ไม่งั้นค่าเริ่มต้นจาก DEFAULT_SETTINGS */
function billBuildingValues_() {
  var map = billSettingMap_(), out = {};
  DEFAULT_SETTINGS.forEach(function (d) {
    if (!billBuildingKey_(d.key)) return;
    out[d.key] = billHasKey_(map, d.key) ? map[d.key] : String(d.value);
  });
  return out;
}

/** ค่าทั้งตึก — ผู้ดูอย่างเดียวเห็นเลขผู้เสียภาษี 4 ตัวท้ายเท่านั้น */
function billBuildingForRole_(canEdit) {
  var b = billBuildingValues_();
  if (!canEdit) b.bill_tax_id = billMask_(b.bill_tax_id);
  return b;
}

function billRoomView_(roomRow, billRow) {
  var has = !!billRow;
  var base = billRow || {};
  var out = { room: roomRow.room, floor: roomRow.floor, status: roomRow.status, rent: roomRow.rent === undefined ? null : roomRow.rent };
  BILL_ROOM_FIELDS.forEach(function (k) { out[k] = has ? base[k] : null; });
  if (!has) {
    out.rentRoom = roomRow.rent === null || roomRow.rent === undefined ? 0 : roomRow.rent;
    out.rentFurniture = 0;
    ['elecMethod', 'waterMethod', 'elecParams', 'waterParams', 'accountId', 'lateFeeMode', 'note'].forEach(function (k) { out[k] = ''; });
  }
  out.persons = has ? base.persons : null;
  out.updatedAt = has ? base.updatedAt : '';
  out.hasRow = has;
  var sum = Math.round((billNum_(out.rentRoom) + billNum_(out.rentFurniture)) * 100);
  out.rentMismatch = has && sum !== Math.round(billNum_(roomRow.rent) * 100);
  return out;
}

function billSettingsAll_(role) {
  requireBillHost_();
  var canEdit = roleRank_(role) >= roleRank_(ROLE.EDITOR);
  var billRows = {};
  readRows_(SHEETS.BILL_ROOMS).forEach(function (r) { billRows[String(r.room)] = r; });
  var rooms = readRows_(SHEETS.ROOMS).map(function (r) { return billRoomView_(r, billRows[String(r.room)]); });

  var services = readRows_(SHEETS.BILL_SERVICES).map(function (s) {
    var list = [];
    try { list = billParseJson_(s.parts, '') || []; } catch (e) { list = []; }
    s.partsList = Array.isArray(list) ? list : [];
    return s;
  }).sort(function (a, b) { return billNum_(a.order) - billNum_(b.order); });

  var accounts = readRows_(SHEETS.BILL_ACCOUNTS).map(function (a) {
    if (!canEdit) { a.accountNo = billMask_(a.accountNo); a.promptpayId = billMask_(a.promptpayId); a.qrImage = ''; }
    return a;
  }).sort(function (a, b) { return billNum_(a.order) - billNum_(b.order); });

  var utils = readRows_(SHEETS.BILL_UTILITIES);
  var months = {};
  utils.forEach(function (u) { months[String(u.month)] = true; });
  var keep = Object.keys(months).sort().reverse().slice(0, 12);
  utils = utils.filter(function (u) { return keep.indexOf(String(u.month)) >= 0; })
    .sort(function (a, b) { return String(b.month).localeCompare(String(a.month)); });

  return {
    building: billBuildingForRole_(canEdit),
    rooms: rooms,
    services: services,
    roomServices: readRows_(SHEETS.BILL_ROOM_SERVICES),
    accounts: accounts,
    utilities: utils,
    methods: BILL_UTIL_METHODS.slice(),
    lateModes: BILL_LATE_MODES.slice(),
    roundModes: BILL_ROUND_MODES.slice(),
    businessTypes: BILL_BUSINESS_TYPES.slice(),
    copyModes: BILL_COPY_MODES.slice(),
    serviceKinds: fieldOptions_(SHEETS.BILL_SERVICES, 'kind'),
    serviceCalcs: fieldOptions_(SHEETS.BILL_SERVICES, 'calc'),
    serviceTaxTags: fieldOptions_(SHEETS.BILL_SERVICES, 'taxTag'),
    promptpayTypes: fieldOptions_(SHEETS.BILL_ACCOUNTS, 'promptpayType'),   // ตัวสุดท้าย = "ไม่มี"
    utilityKinds: fieldOptions_(SHEETS.BILL_UTILITIES, 'kind'),
    canEdit: canEdit
  };
}

/* ------------------------------------------------------------------ */
/*  ค่าทั้งตึก                                                          */
/* ------------------------------------------------------------------ */

function billCleanBuildingValue_(key, raw) {
  var label = settingMeta_(key).label;
  var v = String(raw === null || raw === undefined ? '' : raw).trim();
  var n;
  switch (key) {
    case 'bill_issue_day':
    case 'bill_due_day':
      n = toNumber_(v);
      if (n === null || Math.floor(n) !== n || n < 1 || n > 31) throw new Error(label + ': ต้องเป็นวันที่ 1–31');
      return String(n);
    case 'bill_late_interest':
      n = billFiniteNum_(v);
      if (n === null || n < 0 || n > 15) throw new Error(label + ': ต้องอยู่ระหว่าง 0–15');
      if (billOverTwoDec_(n)) throw new Error(label + ': ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง');
      return String(n);
    case 'bill_late_daily':
    case 'bill_late_cap':
      n = billFiniteNum_(v);
      if (n === null || n < 0) throw new Error(label + ': ต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
      if (billOverTwoDec_(n)) throw new Error(label + ': ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง');
      return String(n);
    case 'bill_vat_threshold':
      n = billFiniteNum_(v);
      if (n === null || n < 0) throw new Error(label + ': ต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
      if (billOverTwoDec_(n)) throw new Error(label + ': ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง');
      return String(n);
    case 'bill_meter_spike_pct':
    case 'bill_meter_spike_min':
    case 'bill_meter_vacant_max':
      n = billFiniteNum_(v);
      if (n === null || n < 0) throw new Error(label + ': ต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
      if (billOverTwoDec_(n)) throw new Error(label + ': ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง');
      return String(n);
    case 'tenancy_expiry_warn_days':
      n = toNumber_(v);
      if (n === null || Math.floor(n) !== n || n < 0 || n > 365) throw new Error(label + ': ต้องเป็นจำนวนวันเต็ม 0–365');
      return String(n);
    case 'bill_inv_horga_last':
      if (v && !BILL_INV_NO_RE.test(v)) throw new Error(label + ': ต้องเป็นรูปแบบ INV + ปี 4 หลัก + เดือน 01–12 + ลำดับ 6 หลัก เช่น INV202612000005');
      return v;
    case 'bill_rc_horga_last':
      if (v && !BILL_RC_NO_RE.test(v)) throw new Error(label + ': ต้องเป็นรูปแบบ RC + ปี 4 หลัก + เดือน 01–12 + ลำดับ 6 หลัก เช่น RC202612000005');
      return v;
    case 'room_asset_items':
      var assets = roomCondCleanLabels_(v);
      if (!assets.length) throw new Error(label + ': ต้องมีอย่างน้อย 1 รายการ');
      return JSON.stringify(assets);
    case 'bill_ri_horga_last':
      if (v && !/^RI\d{4}(0[1-9]|1[0-2])\d{6}$/.test(v)) throw new Error(label + ': ต้องเป็นรูปแบบ RI + ปี 4 หลัก + เดือน 01–12 + ลำดับ 6 หลัก เช่น RI202612000005');
      return v;
    case 'bill_ro_horga_last':
      if (v && !/^RO\d{4}(0[1-9]|1[0-2])\d{6}$/.test(v)) throw new Error(label + ': ต้องเป็นรูปแบบ RO + ปี 4 หลัก + เดือน 01–12 + ลำดับ 6 หลัก เช่น RO202612000005');
      return v;
    case 'bill_moveout_items':
      return JSON.stringify(moveOutCleanItems_(v, label));
    case 'room_asset_prices':
      return JSON.stringify(moveOutCleanPrices_(v, label));
    case 'bill_rb_horga_last':
      if (v && !/^RB\d{4}(0[1-9]|1[0-2])\d{6}$/.test(v)) throw new Error(label + ': ต้องเป็นรูปแบบ RB + ปี 4 หลัก + เดือน 01–12 + ลำดับ 6 หลัก เช่น RB202612000005');
      return v;
    case 'bill_booking_fee_default':
      if (v === '') return '';
      n = billFiniteNum_(v);
      if (n === null || n < 0) throw new Error(label + ': ต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป (หรือเว้นว่าง)');
      if (billOverTwoDec_(n)) throw new Error(label + ': ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง');
      if (n > BILL_INV_EXTRA_MAX_BAHT) throw new Error(label + ': สูงเกินไป (ไม่เกิน ' + BILL_INV_EXTRA_MAX_BAHT + ' บาท)');
      return n === 0 ? '' : String(n);
    case 'bill_booking_channels':
      return JSON.stringify(bookingCleanChannels_(v));
    case 'bill_rd_horga_last':
      if (v && !/^RD\d{4}(0[1-9]|1[0-2])\d{6}$/.test(v)) throw new Error(label + ': ต้องเป็นรูปแบบ RD + ปี 4 หลัก + เดือน 01–12 + ลำดับ 6 หลัก เช่น RD202612000005');
      return v;
    case 'bill_round_total':
      return billCleanOption_(v, BILL_ROUND_MODES, label, false);
    case 'bill_late_mode':
      return billCleanOption_(v, BILL_LATE_MODES, label, false);
    case 'bill_business_type':
      return billCleanOption_(v, BILL_BUSINESS_TYPES, label, false);
    case 'bill_copy_mode':
      return billCleanOption_(v, BILL_COPY_MODES, label, false);
    case 'bill_tax_id':
      v = v.replace(/[\s-]/g, '');
      if (v && !billTaxIdValid_(v)) throw new Error(label + ': ต้องเป็นเลข 13 หลักและตัวเลขตรวจสอบต้องถูกต้อง');
      return v;
    case 'bill_email':
      if (v && !BILL_EMAIL_RE.test(v)) throw new Error(label + ': รูปแบบอีเมลไม่ถูกต้อง');
      return billCleanText_(v, label, 500, false);
    case 'bill_late_tiers':
      return JSON.stringify(billCheckTiers_(billParseJson_(v, label), label, 'late'));
    case 'bill_logo':
    case 'bill_signature':
      return billCleanFileRef_(v, label);
    default:
      return billCleanText_(v, label, 500, false);
  }
}

function saveBillBuilding_(values) {
  requireBillHost_();
  values = values || {};
  var known = {};
  DEFAULT_SETTINGS.forEach(function (d) { if (billBuildingKey_(d.key)) known[d.key] = true; });
  var clean = {};
  Object.keys(values).forEach(function (k) {
    if (!known[k]) throw new Error('ไม่รู้จักค่าตั้งบิล: ' + k);
    clean[k] = billCleanBuildingValue_(k, values[k]);
  });
  var current = billBuildingValues_(), changed = [];
  Object.keys(clean).forEach(function (k) {
    if (String(current[k]) === clean[k]) return;
    setSetting_(k, clean[k]);
    changed.push(settingMeta_(k).label);
  });
  // ไม่ใส่ค่าลงประวัติ (มีเลขผู้เสียภาษี/ที่อยู่) — ใส่เฉพาะชื่อช่องที่เปลี่ยน
  if (changed.length) logActivity_('แก้ไขค่าตั้งบิล', changed.join(', '), '');
  return { saved: changed.length };
}

/* ------------------------------------------------------------------ */
/*  ค่าเช่า/วิธีคิดน้ำ-ไฟรายห้อง                                          */
/* ------------------------------------------------------------------ */

function billCleanRoomPatch_(patch) {
  patch = patch || {};
  var out = {};
  Object.keys(patch).forEach(function (k) {
    if (BILL_ROOM_FIELDS.indexOf(k) < 0) throw new Error('ไม่รู้จักช่อง: ' + k);
    var v = patch[k], label = billColLabel_(SHEETS.BILL_ROOMS, k);
    switch (k) {
      case 'rentRoom':
      case 'rentFurniture':
        if (v === null || v === undefined || String(v).trim() === '') throw new Error(label + ': กรุณากรอกตัวเลข (ไม่ใช้ค่าว่าง)');
        out[k] = billCleanNumber_(v, label, 0, 0); break;
      case 'elecRate':
      case 'waterRate':
        out[k] = billCleanNumber_(v, label, 0, null); break;
      case 'persons':
        out[k] = billCleanNumber_(v, label, 0, null);
        if (out[k] !== null && Math.floor(out[k]) !== out[k]) throw new Error(label + ': ต้องเป็นจำนวนเต็ม');
        break;
      case 'elecMethod':
      case 'waterMethod':
        out[k] = billCleanOption_(v, BILL_UTIL_METHODS, label, false); break;
      case 'elecParams':
      case 'waterParams':
        out[k] = JSON.stringify(billCleanUtilCfg_(v, label, false)); break;
      case 'accountId':
        out[k] = String(v === null || v === undefined ? '' : v).trim();
        if (out[k] && !findRow_(SHEETS.BILL_ACCOUNTS, out[k])) throw new Error(label + ': ไม่พบบัญชีธนาคารนี้');
        break;
      case 'lateFeeMode':
        out[k] = billCleanOption_(v, BILL_LATE_MODES, label, true); break;
      default:
        out[k] = billCleanText_(v, label, 500, false);
    }
  });
  return out;
}

/** ตรวจรายชื่อห้องกับทะเบียนห้อง → [{room, row}] */
function billResolveRooms_(rooms) {
  if (!Array.isArray(rooms) || !rooms.length) throw new Error('ห้อง: กรุณาเลือกอย่างน้อย 1 ห้อง');
  var byRoom = {};
  readRows_(SHEETS.ROOMS).forEach(function (r) { byRoom[String(r.room)] = r; });
  var seen = {}, out = [];
  rooms.forEach(function (r) {
    var key = String(r);
    if (!byRoom[key]) throw new Error('ห้อง: ไม่พบห้อง ' + key + ' ในทะเบียนห้อง');
    if (seen[key]) return;
    seen[key] = true;
    out.push(byRoom[key]);
  });
  return out;
}

function saveBillRooms_(p) {
  requireBillHost_();
  p = p || {};
  var targets = billResolveRooms_(p.rooms);
  var patch = billCleanRoomPatch_(p.patch);
  var keys = Object.keys(patch);
  if (!keys.length) throw new Error('ไม่มีช่องที่จะบันทึก');
  var existing = {};
  readRows_(SHEETS.BILL_ROOMS).forEach(function (r) { existing[String(r.room)] = r; });

  // ตรวจทุกห้องก่อนเขียนจริง
  var plan = targets.map(function (roomRow) {
    var found = existing[String(roomRow.room)] || null;
    var base = found ? Object.assign({}, found) : {
      room: roomRow.room,
      rentRoom: roomRow.rent === null || roomRow.rent === undefined ? 0 : roomRow.rent,
      rentFurniture: 0
    };
    var merged = Object.assign(base, patch);
    ['elec', 'water'].forEach(function (side) {
      if (merged[side + 'Method'] !== BILL_TIER_METHOD) return;
      if (!billHas_(patch[side + 'Method']) && !billHas_(patch[side + 'Params'])) return;
      var cfg = billCleanUtilCfg_(merged[side + 'Params'], billColLabel_(SHEETS.BILL_ROOMS, side + 'Params'), false);
      if (!cfg.tiers || !cfg.tiers.length) {
        throw new Error(billColLabel_(SHEETS.BILL_ROOMS, side + 'Params') + ': วิธีขั้นบันไดต้องมีอย่างน้อย 1 ช่วง (ห้อง ' + roomRow.room + ')');
      }
    });
    merged.updatedAt = new Date();
    return { roomRow: roomRow, found: found, merged: merged };
  });

  var rentChanged = billHasKey_(patch, 'rentRoom') || billHasKey_(patch, 'rentFurniture');
  var result = [];
  plan.forEach(function (it) {
    var saved = it.found ? updateRow_(SHEETS.BILL_ROOMS, it.found._row, it.merged) : insertRow_(SHEETS.BILL_ROOMS, it.merged);
    var roomRow = it.roomRow;
    if (rentChanged) {
      var total = round2_(billNum_(saved.rentRoom) + billNum_(saved.rentFurniture));
      var fresh = findRow_(SHEETS.ROOMS, roomRow.room, 'room');
      updateRow_(SHEETS.ROOMS, fresh._row, Object.assign({}, fresh, { rent: total, updatedAt: new Date() }));
      roomRow = findRow_(SHEETS.ROOMS, roomRow.room, 'room');
    }
    result.push(billRoomView_(roomRow, saved));
  });

  var labels = keys.map(function (k) { return billColLabel_(SHEETS.BILL_ROOMS, k); });
  logActivity_('แก้ไขค่าตั้งบิลรายห้อง', targets.map(function (r) { return r.room; }).join(','), labels.join(', '));
  return { rooms: result };
}

/* ------------------------------------------------------------------ */
/*  ค่าบริการ/ส่วนลด                                                    */
/* ------------------------------------------------------------------ */

function billCleanParts_(raw, label) {
  var list = billParseJson_(raw, label);
  if (list === null) return [];
  if (!Array.isArray(list)) throw new Error(label + ': ต้องเป็นรายการ');
  return list.map(function (it, i) {
    var at = label + ' รายการที่ ' + (i + 1);
    if (!it || typeof it !== 'object') throw new Error(at + ': ข้อมูลไม่ถูกต้อง');
    return {
      name: billCleanText_(it.name, at + ' ชื่อ', 80, true),
      amount: billCleanNumber_(it.amount, at + ' จำนวนเงิน', 0, 0),
      isWater: billCleanBool_(it.isWater)
    };
  });
}

function billPick_(rec, found, key) {
  if (billHasKey_(rec, key)) return rec[key];
  return found ? found[key] : undefined;
}

function saveBillService_(rec) {
  requireBillHost_();
  rec = rec || {};
  var found = rec.id ? findRow_(SHEETS.BILL_SERVICES, rec.id) : null;
  if (rec.id && !found) throw new Error('ไม่พบค่าบริการ: ' + rec.id);
  var S = SHEETS.BILL_SERVICES;
  var opt = function (key) { return fieldOptions_(S, key); };
  var kindV = billPick_(rec, found, 'kind'), calcV = billPick_(rec, found, 'calc'), tagV = billPick_(rec, found, 'taxTag');
  var obj = {
    id: found ? found.id : uid_('SVC'),
    name: billCleanText_(billPick_(rec, found, 'name'), billColLabel_(S, 'name'), 80, true),
    kind: billCleanOption_(kindV === undefined || kindV === '' ? opt('kind')[0] : kindV, opt('kind'), billColLabel_(S, 'kind'), false),
    calc: billCleanOption_(calcV === undefined || calcV === '' ? opt('calc')[0] : calcV, opt('calc'), billColLabel_(S, 'calc'), false),
    parts: JSON.stringify(billCleanParts_(billPick_(rec, found, 'parts'), billColLabel_(S, 'parts'))),
    taxTag: billCleanOption_(tagV === undefined || tagV === '' ? opt('taxTag')[0] : tagV, opt('taxTag'), billColLabel_(S, 'taxTag'), false),
    active: billHasKey_(rec, 'active') ? billCleanBool_(rec.active) : (found ? found.active : true),
    note: billCleanText_(billPick_(rec, found, 'note'), billColLabel_(S, 'note'), 500, false),
    updatedAt: new Date()
  };
  var order = billPick_(rec, found, 'order');
  if (order === undefined || order === null || order === '') {
    var max = 0;
    readRows_(S).forEach(function (r) { if (billNum_(r.order) > max) max = billNum_(r.order); });
    order = found ? found.order : max + 1;
  }
  obj.order = billCleanNumber_(order, billColLabel_(S, 'order'), 0, 0);
  var saved = found ? updateRow_(S, found._row, obj) : insertRow_(S, obj);
  logActivity_(found ? 'แก้ไขค่าบริการบิล' : 'เพิ่มค่าบริการบิล', saved.id, saved.name);
  return saved;
}

function deleteBillService_(id) {
  requireBillHost_();
  var found = findRow_(SHEETS.BILL_SERVICES, id);
  if (!found) throw new Error('ไม่พบค่าบริการ: ' + id);
  var links = readRows_(SHEETS.BILL_ROOM_SERVICES).filter(function (r) { return String(r.serviceId) === String(id); });
  links.sort(function (a, b) { return b._row - a._row; });      // ลบจากล่างขึ้นบน เลขแถวไม่เลื่อน
  links.forEach(function (r) { deleteRow_(SHEETS.BILL_ROOM_SERVICES, r._row, r); });
  deleteRow_(SHEETS.BILL_SERVICES, found._row, found);
  logActivity_('ลบค่าบริการบิล', id, found.name);
  return { id: id, removedRooms: links.length };
}

function saveBillRoomServices_(p) {
  requireBillHost_();
  p = p || {};
  var service = findRow_(SHEETS.BILL_SERVICES, p.serviceId);
  if (!service) throw new Error('รหัสค่าบริการ: ไม่พบค่าบริการ ' + (p.serviceId || ''));
  var targets = billResolveRooms_(p.rooms);
  var remove = p.amount === null;
  var amount = 0;
  if (!remove) {
    if (p.amount === undefined || String(p.amount).trim() === '') throw new Error('จำนวนเงิน: กรุณาระบุ (หรือ null เพื่อเอาออก)');
    amount = billCleanNumber_(p.amount, billColLabel_(SHEETS.BILL_ROOM_SERVICES, 'amount'), 0, 0);
  }
  targets.forEach(function (roomRow) {
    var id = roomRow.room + '|' + service.id;
    var found = findRow_(SHEETS.BILL_ROOM_SERVICES, id);     // อ่านใหม่ทุกห้อง — ลบแล้วเลขแถวเลื่อน
    if (remove) {
      if (found) deleteRow_(SHEETS.BILL_ROOM_SERVICES, found._row, found);
      return;
    }
    var obj = { id: id, room: roomRow.room, serviceId: service.id, amount: amount, updatedAt: new Date() };
    if (found) updateRow_(SHEETS.BILL_ROOM_SERVICES, found._row, obj);
    else insertRow_(SHEETS.BILL_ROOM_SERVICES, obj);
  });
  logActivity_(remove ? 'เอาค่าบริการออกจากห้อง' : 'ตั้งยอดค่าบริการรายห้อง', service.name,
    targets.map(function (r) { return r.room; }).join(',') + (remove ? '' : ' = ' + amount));
  return { count: targets.length };
}

/* ------------------------------------------------------------------ */
/*  บัญชีรับเงิน                                                        */
/* ------------------------------------------------------------------ */

function billDigits_(v) { return String(v === null || v === undefined ? '' : v).replace(/[\s\-]/g, ''); }

function saveBillAccount_(rec) {
  requireBillHost_();
  rec = rec || {};
  var A = SHEETS.BILL_ACCOUNTS;
  var found = rec.id ? findRow_(A, rec.id) : null;
  if (rec.id && !found) throw new Error('ไม่พบบัญชีธนาคาร: ' + rec.id);
  var types = fieldOptions_(A, 'promptpayType');
  var typeV = billPick_(rec, found, 'promptpayType');
  var noV = billPick_(rec, found, 'accountNo'), ppV = billPick_(rec, found, 'promptpayId');
  // หน้าเว็บโชว์เลขที่ปิดบังไว้ (•••• 1234) — ส่งกลับมาทั้งอย่างนั้น = ไม่แก้ ใช้ค่าเดิม
  if (found && String(noV).charAt(0) === '•') noV = found.accountNo;
  if (found && String(ppV).charAt(0) === '•') ppV = found.promptpayId;
  var accountNo = billDigits_(noV), ppId = billDigits_(ppV);
  if (accountNo && !/^\d{6,20}$/.test(accountNo)) throw new Error(billColLabel_(A, 'accountNo') + ': ต้องเป็นตัวเลข 6–20 หลัก');
  var type = billCleanOption_(typeV === undefined || typeV === '' ? types[types.length - 1] : typeV, types, billColLabel_(A, 'promptpayType'), false);
  if (type === types[types.length - 1]) ppId = '';
  else if (!/^\d{9,15}$/.test(ppId)) throw new Error(billColLabel_(A, 'promptpayId') + ': ต้องเป็นตัวเลข 9–15 หลัก');
  var bank = billCleanText_(billPick_(rec, found, 'bank'), billColLabel_(A, 'bank'), 60, true);
  var obj = {
    id: found ? found.id : uid_('ACC'),
    bank: bank,
    branch: billCleanText_(billPick_(rec, found, 'branch'), billColLabel_(A, 'branch'), 60, false),
    accountName: billCleanText_(billPick_(rec, found, 'accountName'), billColLabel_(A, 'accountName'), 120, true),
    accountNo: accountNo,
    promptpayType: type,
    promptpayId: ppId,
    qrImage: billCleanFileRef_(billPick_(rec, found, 'qrImage'), billColLabel_(A, 'qrImage')),
    qrKind: billCleanText_(billPick_(rec, found, 'qrKind'), billColLabel_(A, 'qrKind'), 40, false),
    hideFromTenant: billCleanBool_(billPick_(rec, found, 'hideFromTenant')),
    isDefault: billCleanBool_(billPick_(rec, found, 'isDefault')),
    note: billCleanText_(billPick_(rec, found, 'note'), billColLabel_(A, 'note'), 500, false),
    updatedAt: new Date()
  };
  var order = billPick_(rec, found, 'order');
  if (order === undefined || order === null || order === '') {
    var max = 0;
    readRows_(A).forEach(function (r) { if (billNum_(r.order) > max) max = billNum_(r.order); });
    order = found ? found.order : max + 1;
  }
  obj.order = billCleanNumber_(order, billColLabel_(A, 'order'), 0, 0);
  var saved = found ? updateRow_(A, found._row, obj) : insertRow_(A, obj);
  if (saved.isDefault) {       // มีบัญชีหลักได้บัญชีเดียว
    readRows_(A).forEach(function (r) {
      if (String(r.id) !== String(saved.id) && r.isDefault) updateRow_(A, r._row, Object.assign({}, r, { isDefault: false, updatedAt: new Date() }));
    });
  }
  logActivity_(found ? 'แก้ไขบัญชีรับเงิน' : 'เพิ่มบัญชีรับเงิน', saved.id, saved.bank + ' ลงท้าย ' + billLast4_(saved.accountNo));
  return saved;
}

function deleteBillAccount_(id) {
  requireBillHost_();
  var found = findRow_(SHEETS.BILL_ACCOUNTS, id);
  if (!found) throw new Error('ไม่พบบัญชีธนาคาร: ' + id);
  var used = readRows_(SHEETS.BILL_ROOMS).filter(function (r) { return String(r.accountId) === String(id); })
    .map(function (r) { return r.room; });
  if (used.length) throw new Error('ลบบัญชีนี้ไม่ได้ ยังผูกกับห้อง ' + used.join(', ') + ' — ย้ายห้องไปบัญชีอื่นก่อน');
  deleteRow_(SHEETS.BILL_ACCOUNTS, found._row, found);
  logActivity_('ลบบัญชีรับเงิน', id, found.bank + ' ลงท้าย ' + billLast4_(found.accountNo));
  return true;
}

/* ------------------------------------------------------------------ */
/*  บิลการไฟฟ้า-ประปา                                                   */
/* ------------------------------------------------------------------ */

function saveBillUtility_(rec) {
  requireBillHost_();
  rec = rec || {};
  var U = SHEETS.BILL_UTILITIES;
  var found = rec.id ? findRow_(U, rec.id) : null;
  if (rec.id && !found) throw new Error('ไม่พบบิลการไฟฟ้า/ประปา: ' + rec.id);
  var month = String(billPick_(rec, found, 'month') || '').trim();
  if (!BILL_MONTH_RE.test(month)) throw new Error(billColLabel_(U, 'month') + ': ต้องเป็นรูปแบบ YYYY-MM เช่น 2026-11');
  var units = billCleanNumber_(billPick_(rec, found, 'units'), billColLabel_(U, 'units'), 0, null, null);
  if (units === null || units <= 0) throw new Error(billColLabel_(U, 'units') + ': ต้องมากกว่า 0');
  var total = billCleanNumber_(billPick_(rec, found, 'total'), billColLabel_(U, 'total'), 0, null);
  if (total === null) throw new Error(billColLabel_(U, 'total') + ': กรุณาระบุตัวเลข');
  var from = cleanDate_(billPick_(rec, found, 'periodFrom'), billColLabel_(U, 'periodFrom'), false);
  var to = cleanDate_(billPick_(rec, found, 'periodTo'), billColLabel_(U, 'periodTo'), false);
  if (from && to && from > to) throw new Error(billColLabel_(U, 'periodTo') + ': ต้องไม่ก่อนวันเริ่มรอบบิล');
  var obj = {
    id: found ? found.id : uid_('UTL'),
    month: month,
    kind: billCleanOption_(billPick_(rec, found, 'kind'), fieldOptions_(U, 'kind'), billColLabel_(U, 'kind'), false),
    meter: billCleanText_(billPick_(rec, found, 'meter'), billColLabel_(U, 'meter'), 80, false),
    total: total,
    units: units,
    periodFrom: from,
    periodTo: to,
    tariffType: billCleanText_(billPick_(rec, found, 'tariffType'), billColLabel_(U, 'tariffType'), 80, false),
    photo: billCleanFileRef_(billPick_(rec, found, 'photo'), billColLabel_(U, 'photo')),
    note: billCleanText_(billPick_(rec, found, 'note'), billColLabel_(U, 'note'), 500, false),
    updatedAt: new Date()
  };
  var saved = found ? updateRow_(U, found._row, obj) : insertRow_(U, obj);
  logActivity_(found ? 'แก้ไขบิลการไฟฟ้า/ประปา' : 'เพิ่มบิลการไฟฟ้า/ประปา', saved.id, saved.kind + ' ' + saved.month);
  return saved;
}

function deleteBillUtility_(id) {
  requireBillHost_();
  var found = findRow_(SHEETS.BILL_UTILITIES, id);
  if (!found) throw new Error('ไม่พบบิลการไฟฟ้า/ประปา: ' + id);
  deleteRow_(SHEETS.BILL_UTILITIES, found._row, found);
  logActivity_('ลบบิลการไฟฟ้า/ประปา', id, found.kind + ' ' + found.month);
  return true;
}

/* ------------------------------------------------------------------ */
/*  รูปภาพ                                                              */
/* ------------------------------------------------------------------ */

function saveBillFile_(p) {
  requireBillHost_();
  var url = String((p && p.dataUrl) || '');
  var m = BILL_FILE_MIME.exec(url);
  if (!m) throw new Error('รูปภาพ: รับเฉพาะไฟล์ PNG, JPEG หรือ WebP');
  var b64 = m[2];
  var pad = b64.match(/=+$/);
  var size = Math.floor(b64.length * 3 / 4) - (pad ? pad[0].length : 0);
  if (size > BILL_FILE_MAX_BYTES) throw new Error('รูปภาพ: ใหญ่เกินไป (ไม่เกิน ' + Math.floor(BILL_FILE_MAX_BYTES / 1024) + ' KB)');
  var id = billBlobPut_(m[1], b64, size);
  logActivity_('อัปโหลดรูปตั้งค่าบิล', id, Math.round(size / 1024) + ' KB');
  return { id: id, size: size };
}

/* ที่เก็บรูป: ตัวเริ่มต้นใช้ชีต BillFiles · Cloudflare ทับให้เก็บเป็นตาราง blobs เปิดทีละรูป (overrides.js) */
function billBlobPut_(mime, b64, size, idPrefix) {
  return insertRow_(SHEETS.BILL_FILES, { id: uid_(idPrefix || 'IMG'), mime: mime, data: b64, size: size, updatedAt: new Date() }).id;
}

function billBlobGet_(id) {
  var f = findRow_(SHEETS.BILL_FILES, id);
  return f ? { mime: f.mime, data: f.data } : null;
}

function billBlobDelete_(id) {
  var found = findRow_(SHEETS.BILL_FILES, id);
  if (!found) return false;
  deleteRow_(SHEETS.BILL_FILES, found._row, found);
  return true;
}

function billFile_(id, role) {
  requireBillHost_();
  if (billBlobIsPrivate_(id)) throw new Error('รูปนี้เปิดได้เฉพาะผู้ดูแลผ่านหน้าผู้เช่า');   // ทางเปิดรูปด้วยรหัสทั่วไปห้ามให้รูปบัตรผ่านเด็ดขาด (ทุกบทบาท)
  var f = billBlobGet_(id);
  if (!f) throw new Error('ไม่พบรูปภาพ: ' + id);
  if (roleRank_(role) < roleRank_(ROLE.EDITOR)) {
    var isQr = readRows_(SHEETS.BILL_ACCOUNTS).some(function (a) { return String(a.qrImage) === String(id); });
    if (isQr) throw new Error('บัญชีนี้เปิดดูได้อย่างเดียว จึงดูรูป QR บัญชีธนาคารไม่ได้');
  }
  return f;
}

/* ------------------------------------------------------------------ */
/*  เทียบค่าน้ำที่จะเก็บ กับบิลการประปา                                    */
/* ------------------------------------------------------------------ */

/** ชื่อประเภท "ส่วนลด" ของค่าบริการ — ตัวเลือกสุดท้ายใน schema */
function billDiscountKind_() {
  var opts = fieldOptions_(SHEETS.BILL_SERVICES, 'kind');
  return opts[opts.length - 1];
}

/**
 * ค่าน้ำ/ค่าไฟของห้องหนึ่ง ตามวิธีคิดของห้อง (ตัวเดียวที่ใช้ทั้งเทียบบิลการประปาและออกบิล)
 * side 'elec'|'water' · r = แถว BillRooms (หรือ null) · mr = ห้องนั้นในผลของ billMeterRound_ (ใช้เฉพาะวิธีที่คิดตามหน่วย)
 * คืน {state, satang, text, reason}: state = 'unset' (ยังไม่ตั้งวิธีคิด) | 'skip' (ตั้งใจไม่เก็บ) | 'missing' (ข้อมูลยังไม่ครบ — reason บอกเหตุ) | 'ok'
 */
function billUtilRoomCharge_(side, r, mr) {
  var name = side === 'elec' ? 'ไฟ' : 'น้ำ';
  var out = { state: 'unset', satang: 0, text: '', reason: 'ยังไม่ได้ตั้งวิธีคิดค่า' + name };
  var method = r ? r[side + 'Method'] : '';
  if (!method) return out;
  out.reason = '';
  if (method === BILL_NO_METHOD) { out.state = 'skip'; out.text = 'ไม่เก็บ'; return out; }
  if (method === BILL_FLAT_METHOD) {
    var f = billUtilityCharge_(method, billRoomCfg_(r, side), 0, 0);
    out.state = 'ok'; out.satang = f.satang; out.text = f.text;
    return out;
  }
  if (method === BILL_HEAD_METHOD) {
    var persons = billNum_(r.persons);
    if (!(persons > 0)) { out.state = 'missing'; out.reason = 'ค่า' + name + 'เหมาจ่ายรายหัว แต่ยังไม่ได้ใส่จำนวนคนของห้อง'; return out; }
    var h = billUtilityCharge_(method, billRoomCfg_(r, side), 0, persons);
    out.state = 'ok'; out.satang = h.satang; out.text = h.text;
    return out;
  }
  // คิดตามหน่วย — ใช้ค่าที่คิดจากเลขมิเตอร์ (billMeterRound_) · ยังไม่มีเลข/คิดไม่ครบ → missing
  out.state = 'missing';
  if (mr && mr.charge && !mr.charge.incomplete) { out.state = 'ok'; out.satang = mr.charge.satang; out.text = mr.charge.text; return out; }
  if (mr && mr.charge && mr.charge.incomplete) out.reason = 'ค่า' + name + ': ' + mr.charge.text;
  else if (mr && mr.negative) out.reason = 'เลขมิเตอร์' + name + 'น้อยกว่าเลขก่อน (หน่วยติดลบ)';
  else if (!mr || mr.cur === null || mr.cur === undefined) out.reason = 'ยังไม่ได้จดเลขมิเตอร์' + name;
  else if (mr.units === null) out.reason = 'มิเตอร์' + name + ': ยังไม่มีเลขตั้งต้น';
  else out.reason = 'คิดค่า' + name + 'ไม่ได้ (สถานะห้องตอนจดมิเตอร์ไม่ใช่ "' + BILL_OCCUPIED + '")';
  return out;
}

function billWaterCheck_(month) {
  requireBillHost_();
  month = String(month || '').trim();
  if (!BILL_MONTH_RE.test(month)) throw new Error('เดือนที่ใช้: ต้องเป็นรูปแบบ YYYY-MM เช่น 2026-11');
  var occupied = {}, occList = [];
  readRows_(SHEETS.ROOMS).forEach(function (r) {
    if (r.status === BILL_OCCUPIED) { occupied[String(r.room)] = true; occList.push(String(r.room)); }
  });
  var byRoom = {};
  readRows_(SHEETS.BILL_ROOMS).forEach(function (r) { byRoom[String(r.room)] = r; });
  var expected = 0, missingRooms = [], waterRound = null;

  // ห้องที่มีผู้เช่าทุกห้องต้องถูกนับ หรือขึ้นรายชื่อ "ยังไม่รวม" (ไม่ปล่อยเงียบ)
  occList.forEach(function (room) {
    var r = byRoom[room];
    var wr = waterRound ? waterRound.rooms.filter(function (x) { return x.room === room; })[0] : null;
    if (!waterRound && r && r.waterMethod && billMethodUsesUnits_(r.waterMethod)) {
      waterRound = billMeterRound_('น้ำ', month, ROLE.VIEWER);
      wr = waterRound.rooms.filter(function (x) { return x.room === room; })[0];
    }
    var res = billUtilRoomCharge_('water', r, wr);
    if (res.state === 'ok') expected += res.satang;
    else if (res.state !== 'skip') missingRooms.push(room);   // ยังไม่ตั้งวิธีคิด / ข้อมูลยังไม่ครบ
  });

  var services = {};
  readRows_(SHEETS.BILL_SERVICES).forEach(function (s) { if (s.active !== false && s.kind !== billDiscountKind_()) services[String(s.id)] = s; });
  readRows_(SHEETS.BILL_ROOM_SERVICES).forEach(function (rs) {
    var s = services[String(rs.serviceId)];
    if (!s || !occupied[String(rs.room)]) return;
    var parts = [];
    try { parts = billParseJson_(s.parts, '') || []; } catch (e) { parts = []; }
    if (!Array.isArray(parts) || !parts.length) return;
    var split = billSplitParts_(parts, bahtToSatang_(rs.amount));
    parts.forEach(function (part, i) { if (part.isWater) expected += split[i]; });
  });

  var bill = null;
  readRows_(SHEETS.BILL_UTILITIES).forEach(function (u) {
    if (String(u.month) !== month || u.kind !== 'น้ำ') return;
    bill = (bill === null ? 0 : bill) + bahtToSatang_(u.total);
  });
  return { expectedSatang: expected, billSatang: bill, notCounted: missingRooms.length, missingRooms: missingRooms, over: bill !== null && expected > bill };
}

/* ------------------------------------------------------------------ */
/*  อ่านชนิด QR (EMV)                                                   */
/* ------------------------------------------------------------------ */

/** แตกข้อมูลแบบ tag(2) ความยาว(2) ค่า → {tag: value} · ผิดรูปแบบ → null */
function billTlv_(s) {
  var out = [], i = 0;
  while (i < s.length) {
    if (i + 4 > s.length) return null;
    var tag = s.substr(i, 2), len = s.substr(i + 2, 2);
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(len)) return null;
    var n = Number(len);
    if (i + 4 + n > s.length) return null;
    out.push({ tag: tag, value: s.substr(i + 4, n) });
    i += 4 + n;
  }
  return out;
}

function billQrKind_(payload) {
  requireBillHost_();
  var s = String(payload === null || payload === undefined ? '' : payload).replace(/^\s+|\s+$/g, '');
  var top = s.length > 2000 ? null : billTlv_(s);
  if (!top || !top.length) return { kind: 'อ่านไม่ได้' };
  var merchant = top.filter(function (t) { return Number(t.tag) >= 26 && Number(t.tag) <= 51; });
  if (!merchant.length) return { kind: 'อ่านไม่ได้' };
  for (var i = 0; i < merchant.length; i++) {
    if (merchant[i].tag !== '29') continue;
    var sub = billTlv_(merchant[i].value);
    if (!sub) continue;
    var aid = '', got = {};
    sub.forEach(function (t) { if (t.tag === '00') aid = t.value; else got[t.tag] = t.value; });
    if (aid !== BILL_QR_PROMPTPAY_AID) continue;
    var types = { '01': 'เบอร์โทร', '02': 'เลขบัตร/ผู้เสียภาษี', '03': 'e-wallet' };
    var k = ['01', '02', '03'].filter(function (x) { return got[x]; })[0];
    var out = { kind: 'พร้อมเพย์ธรรมดา' };
    if (k) {
      out.promptpayType = types[k];
      out.promptpayId = (k === '01' && /^0066/.test(got[k])) ? '0' + got[k].slice(4) : got[k];
    }
    return out;
  }
  return { kind: 'QR ร้านค้า' };
}

/* ------------------------------------------------------------------ */
/*  ตัวอย่างการคำนวณ (อ่านอย่างเดียว — ใช้สูตรกลางของ BillCalc.gs)             */
/* ------------------------------------------------------------------ */

function billCalcPreview_(p) {
  requireBillHost_();
  p = p || {};
  if (p.kind === 'utility') {
    var method = billCleanOption_(p.method, BILL_UTIL_METHODS, 'วิธีคิด', false);
    var cfg = billCleanUtilCfg_(p.cfg, 'ค่าตั้ง', true);
    var units = billCleanNumber_(p.units, 'จำนวนหน่วย', 0, 0, null);
    var persons = billCleanNumber_(p.persons, 'จำนวนคน', 0, 0);
    var r = billUtilityCharge_(method, cfg, units, persons);
    return { satang: r.satang, text: r.text, incomplete: !!r.incomplete };
  }
  if (p.kind === 'late') {
    var mode = billCleanOption_(p.method, BILL_LATE_MODES, 'วิธีคิดค่าปรับ', false);
    var c = p.cfg || {};
    var lateCfg = {
      interest: billCleanNumber_(c.interest, 'ดอกเบี้ย (% ต่อปี)', 0, 0),
      daily: billCleanNumber_(c.daily, 'ค่าปรับรายวัน', 0, 0),
      cap: billCleanNumber_(c.cap, 'เพดานค่าปรับ', 0, 0),
      tiers: billCheckTiers_(c.tiers, 'ค่าปรับแบบขั้นบันได', 'late')
    };
    var overdue = bahtToSatang_(billCleanNumber_(p.overdue, 'ยอดค้าง', 0, 0));
    var days = billCleanNumber_(p.days, 'จำนวนวันที่เลยกำหนด', 0, 0);
    var now = new Date();
    var dim = billCleanNumber_(p.daysInMonth, 'จำนวนวันในเดือน', 1, new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate());
    var fee = billLateFee_(mode, lateCfg, overdue, days, dim);
    return { satang: fee, text: 'ค่าปรับ ' + billMoneyText_(fee) + ' บาท (เลยกำหนด ' + billUnitsText_(days) + ' วัน)' };
  }
  throw new Error('ประเภทตัวอย่าง: ต้องเป็น utility หรือ late');
}


/* ══════════════════════════════════════════════════════════════
   BillMeterCalc.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * BillMeterCalc.gs — สูตรกลางของการจดมิเตอร์ (ฟังก์ชันล้วน ไม่อ่าน/เขียนข้อมูล)
 * คิดหน่วยที่ใช้ของรอบเดือน · คำเตือนตอนจดเลข · เดือนบวก/ลบ
 * ตัวเลขเกณฑ์เตือนรับจากค่าตั้งของเจ้าของ (Settings) ผ่าน ctx ไม่ฝังในโค้ด
 */

/** 'YYYY-MM' บวก n เดือน (n ติดลบได้ · ข้ามปีได้) */
function billMonthAdd_(month, n) {
  var p = String(month).split('-');
  var idx = Number(p[0]) * 12 + (Number(p[1]) - 1) + Number(n);
  var y = Math.floor(idx / 12), m = idx - y * 12 + 1;
  return y + '-' + (m < 10 ? '0' : '') + m;
}

/** จำนวนเดือนจาก from ถึง to (to − from) */
function billMonthDiff_(from, to) {
  var a = String(from).split('-'), b = String(to).split('-');
  return (Number(b[0]) * 12 + Number(b[1])) - (Number(a[0]) * 12 + Number(a[1]));
}

/** 'YYYY-MM' → 'พ.ย. 2569' (ปี พ.ศ.) */
function billMonthThai_(month) {
  var p = String(month).split('-');
  return TH_MONTH_NAMES[Number(p[1]) - 1] + ' ' + (Number(p[0]) + 543);
}

/** วิธีคิดค่าน้ำ-ไฟที่ต้องใช้หน่วยจากมิเตอร์ (ไม่เก็บ/เหมารายเดือน/เหมารายหัว = ไม่ใช้) */
function billMethodUsesUnits_(method) {
  return method !== BILL_NO_METHOD && method !== BILL_FLAT_METHOD && method !== BILL_HEAD_METHOD;
}

function billMeterHasValue_(v) { return v !== '' && v !== null && v !== undefined; }

/**
 * กุญแจเรียงจุดอ่าน: เดือน | กลุ่ม | วันที่อ่าน | ลำดับในวัน
 * ย้ายออก (เฟส 2e) อยู่กลุ่มเดียวกับ ตั้งต้น (กลุ่ม 0 = จุดเริ่มนับ) แล้วเรียงตามวันที่อ่าน — วันเดียวกัน ย้ายออกมาก่อน ตั้งต้น (ผู้เช่าเก่าออก แล้วผู้เช่าใหม่เข้า)
 */
function billMeterSortKey_(p) {
  var ti = BILL_METER_TYPES.indexOf(p.type);
  var out = p.type === 'ย้ายออก';
  var grp = out ? 0 : ti;
  var at = String(p.readAt || '').slice(0, 10);
  return String(p.month) + '|' + grp + '|' + (grp === 0 ? (at || String(p.month) + '-99') : '') + '|' + (out ? 0 : 1);     // ไม่มีวันที่อ่าน = ท้ายสุดของเดือน (ไม่ใช่ต้นเดือน)
}

/**
 * หน่วยที่ใช้ของรอบ month จากจุดอ่านเลขของห้องเดียว ชนิดเดียว (ลำดับในอาร์เรย์ไม่สำคัญ)
 * คืน {cur, prev, prevFrom, units, months, negative, text}
 */
function billMeterUnits_(points, month) {
  var res = { cur: null, prev: null, prevFrom: null, units: null, months: 0, negative: false, text: '' };
  var curType = BILL_METER_TYPES.indexOf('ประจำเดือน');
  var list = [];
  (points || []).forEach(function (p) {
    var ti = BILL_METER_TYPES.indexOf(p.type);
    if (ti < 0 || !billMeterHasValue_(p.value)) return;     // จุดที่ยังไม่มีเลข ไม่นับ
    list.push({ p: p, ord: p.type === 'ย้ายออก' ? 0 : ti, key: billMeterSortKey_(p) });     // ย้ายออก = จุดเริ่มนับเหมือน ตั้งต้น
  });
  list.sort(function (a, b) { return a.key < b.key ? -1 : a.key > b.key ? 1 : 0; });
  var curKey = String(month) + '|' + curType;
  var cur = null, priorIdx = -1, i;
  for (i = 0; i < list.length; i++) if (String(list[i].p.month) === String(month) && list[i].ord === curType) cur = list[i];
  if (cur) res.cur = billNum_(cur.p.value);
  for (i = 0; i < list.length; i++) {
    if (list[i].key >= curKey) break;
    if (list[i].ord === 0 || list[i].ord === curType) priorIdx = i;   // ตั้งต้น หรือ ประจำเดือน
  }
  if (priorIdx < 0) { if (cur) res.text = 'ใส่เลขตั้งต้นก่อน'; return res; }
  var prior = list[priorIdx];
  res.prev = billNum_(prior.p.value);
  res.prevFrom = prior.ord === 0 ? 'ตั้งต้น' : String(prior.p.month);
  res.months = billMonthDiff_(prior.p.month, month) + (prior.ord === 0 ? 1 : 0);
  if (!cur) return res;   // ยังไม่มีเลขรอบนี้ — บอกได้แค่เลขก่อน
  // ไล่จุดตั้งแต่จุดก่อน → (ถอด/ใหม่ ที่คั่นอยู่) → cur
  var chain = [prior];
  for (i = priorIdx + 1; i < list.length && list[i].key < curKey; i++) chain.push(list[i]);
  chain.push(cur);
  var total = 0;
  for (i = 1; i < chain.length; i++) {
    var a = chain[i - 1], b = chain[i];
    if (a.p.type === 'ถอดมิเตอร์เก่า' && b.p.type === 'มิเตอร์ใหม่') continue;   // ช่วงเปลี่ยนเครื่อง ไม่นับ
    var av = billNum_(a.p.value), bv = billNum_(b.p.value), roll = billNum_(b.p.rolloverAt);
    var d = roll > 0 ? roll - av + bv : bv - av;
    if (d < 0) res.negative = true;
    total += d;
  }
  res.units = total;
  res.text = res.negative ? 'เลขน้อยกว่าเลขก่อน'
    : res.prev + ' → ' + res.cur + ' = ' + total + ' หน่วย' + (res.months > 1 ? ' (รวม ' + res.months + ' เดือน)' : '');
  return res;
}

/**
 * คำเตือนของห้องหนึ่งในรอบนี้ · info = ผลของ billMeterUnits_
 * ctx = {occupied, history[] (หน่วยรอบก่อน ๆ ล่าสุดก่อน), spikePct, spikeMin, vacantMax, startDiff}
 * คืน [{code, text}] · code: negative spike zero vacant gap start-diff
 */
function billMeterRoomWarnings_(info, ctx) {
  var out = [];
  if (!info) return out;
  if (info.negative) { out.push({ code: 'negative', text: 'เลขน้อยกว่าเลขก่อน — เลือกมิเตอร์วน/เปลี่ยนมิเตอร์/แก้เลข' }); return out; }
  var units = info.units;
  if (units === null || units === undefined) {
    if (ctx.startDiff !== null && ctx.startDiff !== undefined && ctx.startDiff !== 0) {
      out.push({ code: 'start-diff', text: 'เลขตั้งต้นต่างจากเลขเดือนก่อน ' + Math.abs(ctx.startDiff) + ' หน่วย' });
    }
    return out;
  }
  var months = info.months || 1;
  if (months <= 1) {
    var vals = [];
    (ctx.history || []).forEach(function (h) {
      if (vals.length < 3 && h !== null && h !== undefined && h !== '') vals.push(billNum_(h));
    });
    if (vals.length) {
      var avg = vals.reduce(function (s, v) { return s + v; }, 0) / vals.length;
      if (units > avg * (1 + billNum_(ctx.spikePct) / 100) && units - avg >= billNum_(ctx.spikeMin)) {
        out.push({ code: 'spike', text: 'สูงกว่าปกติ (เฉลี่ย ' + Math.round(avg) + ' หน่วย)' });
      }
    }
  }
  if (ctx.occupied && units === 0) out.push({ code: 'zero', text: 'ห้องมีผู้เช่าแต่ใช้ 0 หน่วย' });
  if (!ctx.occupied && units > billNum_(ctx.vacantMax)) out.push({ code: 'vacant', text: 'ห้องว่างแต่ใช้ ' + units + ' หน่วย' });
  if (months > 1) out.push({ code: 'gap', text: 'เลขก่อนห่างกัน ' + months + ' เดือน — หน่วยนี้รวมหลายเดือน' });
  if (ctx.startDiff !== null && ctx.startDiff !== undefined && ctx.startDiff !== 0) {
    out.push({ code: 'start-diff', text: 'เลขตั้งต้นต่างจากเลขเดือนก่อน ' + Math.abs(ctx.startDiff) + ' หน่วย' });
  }
  return out;
}


/* ══════════════════════════════════════════════════════════════
   BillMeters.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * BillMeters.gs — API จดมิเตอร์ (เฟส 1b) · ตาราง BillMeters อยู่บน Cloudflare อย่างเดียว
 * สูตรคิดหน่วยและคำเตือนอยู่ที่ BillMeterCalc.gs
 *
 * billMeterRound_ = ฟังก์ชันระดับรอบตัวเดียว (เฟส 1c ใช้ตัวนี้ ห้ามคิดหน่วย/ค่าไฟที่อื่น)
 * saveBillMeters_ = บันทึกทีละห้องแบบทั้งหมดหรือไม่มีเลย · ข้อมูลผิดคืนเป็น error ของห้องนั้น ห้องอื่นไม่กระทบ
 */

var BILL_METER_PAIR = ['ถอดมิเตอร์เก่า', 'มิเตอร์ใหม่'];
var BILL_METER_NEG_TEXT = 'เลขน้อยกว่าเลขก่อน — เลือก มิเตอร์วน / เปลี่ยนมิเตอร์ / แก้เลข';

/* ------------------------------------------------------------------ */
/*  ตัวช่วย                                                              */
/* ------------------------------------------------------------------ */

function billMeterSide_(kind) { return kind === 'ไฟ' ? 'elec' : 'water'; }

/** เลขมิเตอร์จากที่พิมพ์: ตัดช่องว่าง/จุลภาค เลขไทย → อารบิก · ว่าง → null · ต้องเป็นจำนวนเต็ม ≥ 0 */
function billMeterCleanInt_(v, label) {
  if (v === null || v === undefined) return null;
  var s = String(v).replace(/[๐-๙]/g, function (c) { return String(c.charCodeAt(0) - 0x0E50); }).replace(/[\s,]/g, '');
  if (s === '') return null;
  if (!/^\d+$/.test(s)) throw new Error(label + ': ต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป (ไม่ใส่ทศนิยมหรือเครื่องหมาย)');
  var n = Number(s);
  if (!isFinite(n) || n > 999999999) throw new Error(label + ': เลขมากเกินไป');
  return n;
}

function billMeterParseHistory_(s) {
  if (!s) return [];
  try { var a = JSON.parse(String(s)); return Array.isArray(a) ? a : []; } catch (e) { return []; }
}

function billMeterSameNum_(a, b) {
  var ea = a === null || a === undefined || a === '', eb = b === null || b === undefined || b === '';
  return ea || eb ? ea === eb : Number(a) === Number(b);
}

function billMeterCopy_(r) {
  var o = {};
  Object.keys(r).forEach(function (k) { o[k] = r[k]; });
  return o;
}

function billMeterFind_(rows, kind, month, type) {
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].kind === kind && String(rows[i].month) === month && rows[i].type === type) return rows[i];
  }
  return null;
}

function billMeterCanEdit_(role) { return roleRank_(role) >= roleRank_(ROLE.EDITOR); }

function billMeterCheckMonth_(month) {
  month = String(month || '').trim();
  if (!BILL_MONTH_RE.test(month)) throw new Error('รอบเดือน: ต้องเป็นรูปแบบ YYYY-MM เช่น 2026-11');
  return month;
}

/* ------------------------------------------------------------------ */
/*  สรุปรอบ (ตัวเดียวที่ 1c ใช้)                                          */
/* ------------------------------------------------------------------ */

function billMeterRound_(kind, month, role) {
  requireBillHost_();
  kind = String(kind || 'ไฟ').trim();
  if (BILL_METER_KINDS.indexOf(kind) < 0) throw new Error('ชนิดมิเตอร์: ต้องเป็น ไฟ หรือ น้ำ');
  month = billMeterCheckMonth_(month);
  var side = billMeterSide_(kind);
  var vals = billBuildingValues_();
  var settings = { spikePct: billNum_(vals.bill_meter_spike_pct), spikeMin: billNum_(vals.bill_meter_spike_min), vacantMax: billNum_(vals.bill_meter_vacant_max) };

  var byRoom = {};
  readRows_(SHEETS.BILL_METERS).forEach(function (r) {
    if (r.kind !== kind) return;
    (byRoom[String(r.room)] = byRoom[String(r.room)] || []).push(r);
  });
  var billRooms = {}, waterNeeded = false;
  readRows_(SHEETS.BILL_ROOMS).forEach(function (r) { billRooms[String(r.room)] = r; });
  var bills = readRows_(SHEETS.BILL_UTILITIES).filter(function (u) { return String(u.month) === month && u.kind === kind; });
  var billRate = billRateFromBills_(bills);
  var billUnits = null;
  bills.forEach(function (u) { billUnits = (billUnits === null ? 0 : billUnits) + billNum_(u.units); });

  var roomRows = readRows_(SHEETS.ROOMS).slice().sort(function (a, b) {
    var fa = billNum_(a.floor), fb = billNum_(b.floor);
    if (fa !== fb) return fa - fb;
    return String(a.room) < String(b.room) ? -1 : String(a.room) > String(b.room) ? 1 : 0;
  });
  var sum = { total: 0, done: 0, photoOnly: 0, missing: [], unitsTotal: 0, chargeTotalSatang: 0, billUnits: billUnits, overBill: false };
  var rooms = roomRows.map(function (rr) {
    var room = String(rr.room), pts = byRoom[room] || [];
    var info = billMeterUnits_(pts, month);
    var cur = billMeterFind_(pts, kind, month, 'ประจำเดือน');
    var start = billMeterFind_(pts, kind, month, 'ตั้งต้น');
    var oldP = billMeterFind_(pts, kind, month, 'ถอดมิเตอร์เก่า'), newP = billMeterFind_(pts, kind, month, 'มิเตอร์ใหม่');
    var status = cur && cur.status ? cur.status : rr.status;
    var occupied = status === BILL_OCCUPIED;
    var br = billRooms[room];
    if (br && br.waterMethod && billMethodUsesUnits_(br.waterMethod)) waterNeeded = true;

    var history = [];
    for (var i = 1; i <= 3; i++) history.push(billMeterUnits_(pts, billMonthAdd_(month, -i)).units);
    var lastMonthly = null;
    pts.forEach(function (p) {
      if (p.type === 'ประจำเดือน' && billMeterHasValue_(p.value) && String(p.month) < month && (!lastMonthly || String(p.month) > String(lastMonthly.month))) lastMonthly = p;
    });
    var movedOut = null;                                  // เลขตอนย้ายออก (เฟส 2e) ที่ใหม่กว่าเลขประจำเดือนล่าสุด = ฐานเทียบเลขตั้งต้นของผู้เช่าใหม่
    pts.forEach(function (p) {
      if (p.type !== 'ย้ายออก' || !billMeterHasValue_(p.value) || String(p.month) > month) return;
      if (lastMonthly && String(p.month) <= String(lastMonthly.month)) return;
      if (!movedOut || String(p.readAt || '') > String(movedOut.readAt || '')) movedOut = p;
    });
    if (movedOut) lastMonthly = movedOut;
    var startDiff = null;
    if (start && billMeterHasValue_(start.value) && lastMonthly && Number(start.value) !== Number(lastMonthly.value)) startDiff = Number(start.value) - Number(lastMonthly.value);
    var warnings = billMeterRoomWarnings_(info, { occupied: occupied, history: history, spikePct: settings.spikePct, spikeMin: settings.spikeMin, vacantMax: settings.vacantMax, startDiff: startDiff });

    var charge = null, chargeLabel = '';
    var method = br ? br[side + 'Method'] : '';
    if (occupied && br && method) {
      var cfg = billRoomCfg_(br, side);
      if (billRate !== null) cfg.billRate = billRate;
      if (!billMethodUsesUnits_(method)) {
        charge = billUtilityCharge_(method, cfg, 0, br.persons);
        chargeLabel = method === BILL_NO_METHOD ? 'ไม่เก็บ' : 'เหมา';
      } else if (info.units !== null && !info.negative) {
        charge = billUtilityCharge_(method, cfg, info.units, br.persons);
      }
    }
    var hasNumber = !!(cur && billMeterHasValue_(cur.value));
    var isPhotoOnly = !!(cur && !hasNumber && cur.photo);
    sum.total++;
    if (hasNumber) sum.done++; else sum.missing.push(room);
    if (isPhotoOnly) sum.photoOnly++;
    if (info.units !== null && !info.negative) sum.unitsTotal += info.units;
    if (charge) sum.chargeTotalSatang += charge.satang;
    return {
      room: room, floor: rr.floor, status: status, occupied: occupied,
      prev: info.prev, prevFrom: info.prevFrom, cur: info.cur, units: info.units, months: info.months, negative: info.negative,
      charge: charge ? { satang: charge.satang, incomplete: !!charge.incomplete, text: charge.text } : null, chargeLabel: chargeLabel,
      warnings: warnings,
      id: cur ? cur.id : '', photo: cur ? String(cur.photo || '') : '', readAt: cur ? cur.readAt : '', note: cur ? cur.note : '',
      updatedAt: cur ? cur.updatedAt : '', updatedBy: cur ? cur.updatedBy : '',
      history: cur ? billMeterParseHistory_(cur.history) : [],
      start: start ? { id: start.id, value: start.value, updatedAt: start.updatedAt } : null,
      change: oldP && newP ? { oldId: oldP.id, oldEnd: oldP.value, oldAt: oldP.updatedAt, newId: newP.id, newStart: newP.value, newAt: newP.updatedAt, readAt: oldP.readAt } : null,
      rolloverAt: cur && billMeterHasValue_(cur.rolloverAt) ? cur.rolloverAt : null
    };
  });
  sum.overBill = billUnits !== null && sum.unitsTotal > billUnits;
  return { month: month, billMonth: billMonthAdd_(month, 1), kind: kind, canEdit: billMeterCanEdit_(role), waterNeeded: waterNeeded, settings: settings, rooms: rooms, summary: sum };
}

/* ------------------------------------------------------------------ */
/*  บันทึก                                                              */
/* ------------------------------------------------------------------ */

/** ห้องหนึ่ง: ตรวจทุกรายการก่อน แล้วจึงเขียนทั้งหมด · ผิด → throw (ไม่เขียนอะไรเลย) */
function billMeterSaveRoom_(room, list, mine, roomRow, by) {
  if (!roomRow) throw new Error('ไม่พบห้องนี้ในทะเบียนห้อง');
  var work = mine.map(billMeterCopy_);
  var writes = {}, order = [], touched = {}, conflict = null, nowIso = new Date().toISOString();
  list.forEach(function (e) {
    e = e || {};
    var kind = String(e.kind || '').trim(), month = billMeterCheckMonth_(e.month), type = String(e.type || '').trim();
    if (BILL_METER_KINDS.indexOf(kind) < 0) throw new Error('ชนิดมิเตอร์: ต้องเป็น ไฟ หรือ น้ำ');
    if (BILL_METER_TYPES.indexOf(type) < 0) throw new Error('ชนิดจุดที่อ่าน ไม่ถูกต้อง: ' + type);
    if (type === 'ย้ายออก') throw new Error('เลขตอนย้ายออกระบบบันทึกให้จากใบย้ายออก (RO) — แก้ที่ใบย้ายออกของห้องนั้น');
    var value = billMeterCleanInt_(e.value, 'เลขบนมิเตอร์');
    var rollover = billMeterCleanInt_(e.rolloverAt, 'เลขที่วนกลับเป็น 0');
    if (rollover !== null && value === null) throw new Error('เลขที่วนกลับเป็น 0 ใช้ได้เมื่อมีเลขเดือนนี้เท่านั้น');
    var found = billMeterFind_(work, kind, month, type);
    var photoNew = e.photo === undefined || e.photo === null ? (found ? String(found.photo || '') : '') : billCleanFileRef_(e.photo, 'รูปมิเตอร์');
    if (found && String(e.base || '') !== String(found.updatedAt || '')) {
      if (billMeterSameNum_(found.value, value) && billMeterSameNum_(found.rolloverAt, rollover) && String(found.photo || '') === photoNew) return;   // ส่งซ้ำ
      if (!conflict) conflict = { value: found.value, updatedAt: found.updatedAt, updatedBy: found.updatedBy, rolloverAt: billMeterHasValue_(found.rolloverAt) ? found.rolloverAt : null, photo: !!found.photo };
      return;
    }
    var reason = billCleanText_(e.reason, 'เหตุผล', 300, false);
    var hist = found ? billMeterParseHistory_(found.history) : [];
    var changedFrom = null;
    if (found && billMeterHasValue_(found.value)) {
      if (value === null) throw new Error('ต้องใส่เลขมิเตอร์ (ถ้าไม่ใช้จุดนี้แล้ว ให้ลบจุดแทน)');
      if (value !== Number(found.value)) {
        if (!reason) throw new Error('ต้องใส่เหตุผลที่แก้เลข');
        hist.push({ at: nowStamp_(), by: by, from: Number(found.value), to: value, reason: reason });
        changedFrom = Number(found.value);
      } else if (!billMeterSameNum_(found.rolloverAt, rollover)) {
        // เปลี่ยนเฉพาะเลขที่วนกลับ = แก้หน่วยที่คิดได้ → ต้องมีเหตุผลและเข้าประวัติเหมือนแก้เลข
        if (!reason) throw new Error('ต้องใส่เหตุผลที่แก้เลขที่วนกลับเป็น 0');
        hist.push({ at: nowStamp_(), by: by, from: Number(found.value), to: value, reason: reason + ' (เลขที่วนกลับเป็น 0: ' + (billMeterHasValue_(found.rolloverAt) ? found.rolloverAt : 'ไม่วน') + ' → ' + (rollover === null ? 'ไม่วน' : rollover) + ')' });
        changedFrom = Number(found.value);
      }
    } else if (value === null) {
      if (type !== 'ประจำเดือน' || !photoNew) throw new Error('ต้องใส่เลขมิเตอร์ (ใส่ว่างได้เฉพาะเลขประจำเดือนที่ถ่ายรูปไว้แล้ว)');
    } else if (!found && type === 'ตั้งต้น') {
      var hasPrior = work.some(function (p) { return p.kind === kind && p.type === 'ประจำเดือน' && billMeterHasValue_(p.value) && String(p.month) < month; });
      if (hasPrior) {
        if (!reason) throw new Error('มีเลขประจำเดือนก่อนหน้าแล้ว ต้องใส่เหตุผลที่ตั้งเลขตั้งต้นใหม่');
        hist.push({ at: nowStamp_(), by: by, from: null, to: value, reason: reason });
      }
    }
    var obj = {
      id: found ? found.id : uid_('MTR'), room: room, kind: kind, month: month, type: type,
      value: value, rolloverAt: rollover,
      readAt: e.readAt ? cleanDate_(e.readAt, 'วันที่อ่านเลข', false) : (found && found.readAt ? found.readAt : todayIso_()),
      status: found && found.status ? found.status : roomRow.status,
      photo: photoNew,
      note: e.note === undefined ? (found ? found.note : '') : billCleanText_(e.note, 'หมายเหตุ', 500, false),
      history: hist.length ? JSON.stringify(hist) : '',
      updatedBy: by, updatedAt: nowIso
    };
    if (found) { obj._row = found._row; Object.keys(found).forEach(function (k) { if (!(k in obj)) obj[k] = found[k]; }); }
    var at = work.indexOf(found);
    if (found) work[at] = obj; else work.push(obj);
    if (!writes[obj.id]) order.push(obj.id);
    writes[obj.id] = { obj: obj, old: found, changedFrom: changedFrom, reason: reason };
    touched[kind + '|' + month] = true;
  });
  if (conflict) return { room: room, ok: false, error: 'ห้อง ' + room + ': มีคนบันทึกเลขนี้ไปก่อนแล้ว — โหลดหน้าใหม่แล้วดูอีกครั้ง', conflict: conflict };
  if (!order.length) return { room: room, ok: true };

  // คู่เปลี่ยนมิเตอร์ต้องมาครบ
  Object.keys(touched).forEach(function (k) {
    var kind = k.split('|')[0], month = k.split('|')[1];
    var a = !!billMeterFind_(work, kind, month, BILL_METER_PAIR[0]), b = !!billMeterFind_(work, kind, month, BILL_METER_PAIR[1]);
    if (a !== b) throw new Error('เปลี่ยนมิเตอร์ต้องใส่ทั้งเลขที่ถอดมิเตอร์เก่าและเลขเริ่มของมิเตอร์ใหม่');
  });
  // เลขที่วนกลับเป็น 0 ใช้ได้เฉพาะรอบที่มิเตอร์หมุนครบรอบจริง
  billMeterCheckRollovers_(work, writes);
  // คิดหน่วยของรอบที่แก้ และรอบที่บันทึกแล้วถัดไป ต้องไม่ติดลบ
  BILL_METER_KINDS.forEach(function (kind) {
    var months = Object.keys(touched).filter(function (k) { return k.split('|')[0] === kind; }).map(function (k) { return k.split('|')[1]; }).sort();
    if (!months.length) return;
    var pts = work.filter(function (p) { return p.kind === kind; });
    var check = {};
    pts.forEach(function (p) { if (p.type === 'ประจำเดือน' && billMeterHasValue_(p.value) && String(p.month) >= months[0]) check[String(p.month)] = true; });
    Object.keys(check).sort().forEach(function (m) {
      if (!billMeterUnits_(pts, m).negative) return;
      if (months.indexOf(m) >= 0) throw new Error(BILL_METER_NEG_TEXT);
      throw new Error('ทำให้รอบ ' + billMonthThai_(m) + ' ติดลบ');
    });
  });

  order.forEach(function (id) {
    var w = writes[id], o = w.obj, saved;
    var row = billMeterCopy_(o); delete row._row;
    saved = w.old ? updateRow_(SHEETS.BILL_METERS, w.old._row, row) : insertRow_(SHEETS.BILL_METERS, row);
    if (w.old && w.old.photo && String(w.old.photo) !== String(o.photo || '')) billMeterDropPhoto_(w.old.photo);
    logActivity_(w.changedFrom !== null ? 'แก้เลขมิเตอร์' : 'จดมิเตอร์', room, o.kind + ' ' + o.month + ' ' + (o.value === null ? '(รูป)' : o.value) + (w.reason ? ' (' + w.reason + ')' : ''));
  });
  return { room: room, ok: true };
}

/**
 * จุดที่ใส่ "เลขที่วนกลับเป็น 0" ต้องเป็นรอบวนจริง: เลขจุดนี้ < เลขจุดก่อน และเลขที่วนกลับ > เลขจุดก่อน
 * (ไม่งั้นระบบจะบวกเพิ่มเป็นหมื่นหน่วยเงียบ ๆ) · ตรวจจุดที่เพิ่งเขียน และจุดถัดไปที่ใช้จุดนี้เป็นเลขก่อน
 */
function billMeterCheckRollovers_(work, writes) {
  var bad = billMeterRolloverProblem_(work, writes);
  if (bad) {
    throw new Error('เลขที่วนกลับเป็น 0 ใช้ได้เมื่อมิเตอร์หมุนครบรอบจริงเท่านั้น (เลขเดือนนี้ต้องน้อยกว่าเลขก่อน' +
      (bad.before ? ' ' + bad.before.value : '') + ' และเลขที่วนกลับต้องมากกว่าเลขก่อน) — ถ้าเลขไม่ได้วน ให้เอาเลขที่วนกลับออก');
  }
}

/** จุดของมิเตอร์ชนิดเดียว เรียงตามเดือน/ลำดับจุด (เฉพาะจุดที่มีเลข) */
function billMeterSortedPts_(work, kind) {
  var list = [];
  work.forEach(function (p) {
    var ti = BILL_METER_TYPES.indexOf(p.type);
    if (p.kind !== kind || ti < 0 || !billMeterHasValue_(p.value)) return;
    list.push({ p: p, key: billMeterSortKey_(p) });
  });
  list.sort(function (a, b) { return a.key < b.key ? -1 : a.key > b.key ? 1 : 0; });
  return list;
}

/** คืนจุดแรกที่เลขวนกลับไม่สมเหตุสมผล { p, before } หรือ null ถ้าไม่มีปัญหา */
function billMeterRolloverProblem_(work, writes) {
  var found = null;
  BILL_METER_KINDS.forEach(function (kind) {
    var list = billMeterSortedPts_(work, kind);
    list.forEach(function (it, i) {
      if (found) return;
      var p = it.p, before = i > 0 ? list[i - 1].p : null;
      if (!billMeterHasValue_(p.rolloverAt)) return;
      if (!writes[p.id] && !(before && writes[before.id])) return;
      var legOk = before && !(p.type === 'มิเตอร์ใหม่') && !(before.type === 'ถอดมิเตอร์เก่า' && p.type === 'มิเตอร์ใหม่') &&
        Number(p.value) < Number(before.value) && Number(p.rolloverAt) > Number(before.value);
      if (!legOk) found = { p: p, before: before };
    });
  });
  return found;
}

/**
 * ถ้าลบจุดเหล่านี้ (victims) จุดถัดไปที่ใส่ "เลขที่วนกลับเป็น 0" จะยังเป็นรอบวนจริงอยู่ไหม
 * คืนข้อความภาษาไทยบอกห้อง/เดือนที่ต้องแก้ก่อน หรือ '' ถ้าลบได้
 */
function billMeterDeleteBlock_(found, rows, victims) {
  var gone = {};
  victims.forEach(function (v) { gone[v.id] = true; });
  var mine = rows.filter(function (r) { return String(r.room) === String(found.room); });
  var after = mine.filter(function (r) { return !gone[r.id]; });
  var writes = {};
  BILL_METER_KINDS.forEach(function (kind) {
    var oldList = billMeterSortedPts_(mine, kind), prevOf = {};
    oldList.forEach(function (it, i) { prevOf[it.p.id] = i > 0 ? oldList[i - 1].p.id : null; });
    var newList = billMeterSortedPts_(after, kind);
    newList.forEach(function (it, i) {
      var pid = i > 0 ? newList[i - 1].p.id : null;
      if (prevOf[it.p.id] !== pid) writes[it.p.id] = true;   // จุดที่เลขก่อนหน้าเปลี่ยนไป
    });
  });
  var bad = billMeterRolloverProblem_(after, writes);
  if (!bad) return '';
  return 'ลบเลขนี้ไม่ได้ เพราะห้อง ' + found.room + ' รอบ ' + billMonthThai_(String(bad.p.month)) +
    ' ใส่ "เลขที่วนกลับเป็น 0" ไว้ และจะไม่ตรงกับเลขก่อนหน้าหลังลบ (หน่วยจะผิด) — ไปแก้รอบ ' + billMonthThai_(String(bad.p.month)) +
    ' ของห้อง ' + found.room + ' ก่อน (เอาเลขที่วนกลับออก หรือแก้เลขให้ถูก) แล้วค่อยลบ';
}

function billMeterDropPhoto_(id) {
  try { billBlobDelete_(id); } catch (e) { console.log('billMeterDropPhoto_: ลบรูปไม่ได้ ' + id + ' — ' + e.message); }
}

function saveBillMeters_(p) {
  requireBillHost_();
  p = p || {};
  if (!Array.isArray(p.entries)) throw new Error('ไม่มีรายการเลขมิเตอร์ที่จะบันทึก');
  var by = String(p.by || '');
  var roomsMap = {};
  readRows_(SHEETS.ROOMS).forEach(function (r) { roomsMap[String(r.room)] = r; });
  var order = [], groups = {};
  p.entries.forEach(function (e) {
    var room = String((e && e.room) || '').trim();
    if (!groups[room]) { groups[room] = []; order.push(room); }
    groups[room].push(e);
  });
  var all = readRows_(SHEETS.BILL_METERS);
  var results = order.map(function (room) {
    try {
      var mine = all.filter(function (r) { return String(r.room) === room; });
      return billMeterSaveRoom_(room, groups[room], mine, roomsMap[room], by);
    } catch (err) {
      return { room: room, ok: false, error: 'ห้อง ' + room + ': ' + err.message };
    }
  });
  var first = p.entries[0] || null;
  var round = null;
  if (first) {
    try { round = billMeterRound_(first.kind || 'ไฟ', first.month, p.role); } catch (e2) { round = null; }
  }
  return { results: results, round: round };
}

/* ------------------------------------------------------------------ */
/*  ลบ / ผลกับรอบถัดไป                                                    */
/* ------------------------------------------------------------------ */

/** แถวที่จะหายไปพร้อมกัน: แถวนั้น + คู่ของมันถ้าเป็นจุดเปลี่ยนมิเตอร์ */
function billMeterVictims_(found, rows) {
  var out = [found];
  if (BILL_METER_PAIR.indexOf(found.type) >= 0) {
    rows.forEach(function (r) {
      if (r.id !== found.id && r.room === found.room && r.kind === found.kind && String(r.month) === String(found.month) && BILL_METER_PAIR.indexOf(r.type) >= 0) out.push(r);
    });
  }
  return out;
}

function deleteBillMeter_(p) {
  requireBillHost_();
  p = p || {};
  var reason = billCleanText_(p.reason, 'เหตุผล', 300, false);
  if (!reason) throw new Error('ต้องใส่เหตุผลที่ลบเลขมิเตอร์');
  var found = findRow_(SHEETS.BILL_METERS, p.id);
  if (!found) throw new Error('ไม่พบเลขมิเตอร์: ' + p.id);
  if (found.type === 'ย้ายออก') throw new Error('เลขตอนย้ายออกลบเองไม่ได้ — ยกเลิกใบย้ายออก (RO) ของห้องนั้นแทน');
  var allRows = readRows_(SHEETS.BILL_METERS);
  var victims = billMeterVictims_(found, allRows);
  var block = billMeterDeleteBlock_(found, allRows, victims);
  if (block) throw new Error(block);
  victims.slice().sort(function (a, b) { return b._row - a._row; }).forEach(function (v) { deleteRow_(SHEETS.BILL_METERS, v._row, v); });
  victims.forEach(function (v) {
    if (v.photo) billMeterDropPhoto_(v.photo);
    logActivity_('ลบเลขมิเตอร์', v.room, v.kind + ' ' + v.month + ' ' + v.type + ' ' + (billMeterHasValue_(v.value) ? v.value : '(รูป)') + ' (' + reason + ')' + (p.by ? ' โดย ' + p.by : ''));
  });
  return { round: billMeterRound_(found.kind, found.month, p.role) };
}

/** ถ้าลบจุดนี้ รอบถัดไปที่ได้รับผลจะเป็นอย่างไร (ข้อความให้หน้ายืนยันการลบ) */
function billMeterEffect_(id) {
  requireBillHost_();
  var rows = readRows_(SHEETS.BILL_METERS);
  var found = null;
  rows.forEach(function (r) { if (String(r.id) === String(id)) found = r; });
  if (!found) throw new Error('ไม่พบเลขมิเตอร์: ' + id);
  var gone = {};
  billMeterVictims_(found, rows).forEach(function (v) { gone[v.id] = true; });
  var pts = rows.filter(function (r) { return r.room === found.room && r.kind === found.kind && !gone[r.id]; });
  var next = null;
  pts.forEach(function (r) {
    if (r.type !== 'ประจำเดือน' || !billMeterHasValue_(r.value)) return;
    var m = String(r.month);
    if (found.type === 'ประจำเดือน' ? m <= String(found.month) : m < String(found.month)) return;
    if (next === null || m < next) next = m;
  });
  var block = billMeterDeleteBlock_(found, rows, billMeterVictims_(found, rows));
  if (block) return { text: block, blocked: true };
  if (next === null) return { text: 'ไม่มีรอบถัดไปที่ได้รับผล' };
  var info = billMeterUnits_(pts, next), label = 'รอบ ' + billMonthThai_(next);
  if (info.units === null) return { text: label + ' จะต้องใส่เลขตั้งต้นก่อน' };
  if (info.negative) return { text: label + ' จะติดลบ (เลขน้อยกว่าเลขก่อน)' };
  var src = info.prevFrom === 'ตั้งต้น' ? 'เลขตั้งต้น' : 'เลขรอบ ' + billMonthThai_(info.prevFrom);
  return { text: label + ' จะไปใช้' + src + (info.months > 1 ? ' (รวม ' + info.months + ' เดือน)' : '') };
}

/**
 * งานล้างรูปกำพร้า (B4): บอกว่ารหัสรูปไหนในรายการ "ยังมีที่อ้างถึง" — คืน { รหัส: true }
 * ที่อ้างถึงได้: BillMeters.photo (+ประวัติการแก้ history), BillUtilities.photo, BillAccounts.qrImage,
 * ค่าตั้ง bill_logo / bill_signature — สแกนทุกเซลล์ของทุกตารางบิล (ยกเว้น BillFiles) + ทั้งชีต Settings แบบหาข้อความ
 * (ฝั่งปลอดภัย: จับคู่แบบข้อความย่อย รหัสที่โผล่ตรงไหนก็ถือว่ายังใช้อยู่ — ตั้งใจให้พลาดไปทางเก็บไว้มากกว่าลบ) · ถ้าอ่านตารางไม่ได้ให้ throw — ผู้เรียกต้องไม่ลบอะไรเลย
 */
function billImageRefsAmong_(ids) {
  var parts = [];
  var add = function (rows) {
    rows.forEach(function (r) {
      Object.keys(r).forEach(function (k) {
        var v = r[k];
        if (v !== null && v !== undefined && v !== '') parts.push(String(v));
      });
    });
  };
  BILL_SHEETS.forEach(function (name) {
    if (name === SHEETS.BILL_FILES) return;
    add(readRows_(name));
  });
  add(readRows_(SHEETS.SETTINGS));
  var hay = parts.join('\n');
  var out = {};
  (ids || []).forEach(function (id) {
    id = String(id || '');
    if (id && hay.indexOf(id) >= 0) out[id] = true;
  });
  return out;
}


/* ══════════════════════════════════════════════════════════════
   BillInvoices.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * BillInvoices.gs — ใบแจ้งหนี้รายห้องรายเดือน (เฟส 1c ขั้นที่ 1: ตัวคำนวณร่าง + บันทึกรายการที่เจ้าของเพิ่ม)
 * ตารางอยู่บน Cloudflare อย่างเดียว (BillInvoices ไม่ซิงก์) · เงินเป็นสตางค์จำนวนเต็ม
 * สูตรอยู่ที่ BillCalc.gs · ค่าไฟ/ค่าน้ำตามหน่วยมาจากสรุปรอบมิเตอร์ (billMeterRound_) ตัวเดียว · ค่าห้องอ่านผ่าน billRoomCfg_ เท่านั้น
 * บิลเดือน X = ค่าห้อง/เฟอร์นิเจอร์/ค่าบริการของเดือน X + ค่าไฟ(และค่าน้ำตามหน่วย)ของเดือนใช้งาน X−1
 * ขั้นนี้ยังไม่มี: เลขเอกสาร · ออกบิล · ยกเลิก (ขั้นถัดไป)
 */

var BILL_INV_EXTRA_KINDS = ['extra', 'discount', 'carry'];
var BILL_INV_EXTRA_MAX = 20;
var BILL_INV_EXTRA_MAX_BAHT = 10000000;
var BILL_INV_NOTE_MAX = 500;
/** สคบ.: วันออกบิลต้องห่างวันครบกำหนดอย่างน้อยกี่วัน (ต่ำกว่านี้เตือน ไม่บล็อก) */
var BILL_INV_MIN_GAP_DAYS = 3;
var BILL_INV_READY = 'พร้อมออก';
var BILL_INV_INCOMPLETE = 'ไม่สมบูรณ์';
var BILL_INV_VACANT = 'ห้องว่าง';

/* ------------------------------------------------------------------ */
/*  ตัวช่วยวันที่ (คิดเป็นข้อความ ไม่พึ่ง Date เพื่อไม่ให้เขตเวลาเพี้ยน)            */
/* ------------------------------------------------------------------ */

function billInvDaysIn_(y, m) {
  if (m === 2) return (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 29 : 28;
  return [4, 6, 9, 11].indexOf(m) >= 0 ? 30 : 31;
}

/** เลขวันนับต่อเนื่อง (ใช้หาจำนวนวันระหว่างสองวัน) */
function billInvDayNum_(y, m, d) {
  var a = Math.floor((14 - m) / 12), yy = y + 4800 - a, mm = m + 12 * a - 3;
  return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045;
}

function billInvPad_(n) { return (n < 10 ? '0' : '') + n; }

/** วันที่ day ของเดือน 'YYYY-MM' (ถ้าเดือนนั้นมีวันน้อยกว่า ใช้วันสุดท้าย) → {iso, y, m, d} */
function billInvDate_(month, day) {
  var p = String(month).split('-'), y = Number(p[0]), m = Number(p[1]);
  var d = Math.min(Math.max(1, Math.floor(billNum_(day)) || 1), billInvDaysIn_(y, m));
  return { iso: y + '-' + billInvPad_(m) + '-' + billInvPad_(d), y: y, m: m, d: d };
}

/** 'YYYY-MM' → 'MM/YYYY' (ป้ายบนบรรทัดบิล แบบ Horga) */
function billInvMonthLabel_(month) {
  var p = String(month).split('-');
  return p[1] + '/' + p[0];
}

/**
 * วันออกบิล/วันครบกำหนดตั้งต้นของเดือนบิล
 * ออกบิล = วันที่ bill_issue_day ของเดือนก่อนเดือนบิล (เดือนสั้นกว่าใช้วันสุดท้าย) · ครบกำหนด = วันที่ bill_due_day ของเดือนบิล (แบบ Horga: บิล พ.ย. ออก 31/10 ครบ 10/11)
 */
function billInvDates_(month, vals) {
  var issue = billInvDate_(billMonthAdd_(month, -1), vals.bill_issue_day);
  var due = billInvDate_(month, vals.bill_due_day);
  var gap = billInvDayNum_(due.y, due.m, due.d) - billInvDayNum_(issue.y, issue.m, issue.d);
  var warn = gap < BILL_INV_MIN_GAP_DAYS
    ? 'วันทำบิล ' + issue.iso + ' ห่างวันสิ้นสุดชำระ ' + due.iso + ' เพียง ' + gap + ' วัน (ควรอย่างน้อย ' + BILL_INV_MIN_GAP_DAYS + ' วัน ตามประกาศ สคบ.) — ปรับได้ที่ ตั้งค่าหอพัก'
    : '';
  // วันออกบิลจริงตอนกดออก = ไม่ก่อนวันนี้ (ไม่ย้อนวันที่) · ถ้าช้าจนผู้เช่ามีเวลาจ่ายน้อยกว่าเกณฑ์ → เตือน
  var today = todayIso_();
  var effIso = today > issue.iso ? today : issue.iso;
  var ep = effIso.split('-');
  var effGap = billInvDayNum_(due.y, due.m, due.d) - billInvDayNum_(Number(ep[0]), Number(ep[1]), Number(ep[2]));
  var late = effIso > issue.iso && effGap < BILL_INV_MIN_GAP_DAYS
    ? 'ออกบิลช้า ผู้เช่ามีเวลาจ่ายไม่ถึง ' + BILL_INV_MIN_GAP_DAYS + ' วัน — ควรเลื่อนวันสิ้นสุดชำระในตั้งค่าหอพักก่อน'
    : '';
  return { issueDate: issue.iso, dueDate: due.iso, gapDays: gap, warning: warn, effIssueDate: effIso, effGapDays: effGap, lateWarning: late };
}

/* ------------------------------------------------------------------ */
/*  ตัวช่วยแถวบิล                                                       */
/* ------------------------------------------------------------------ */

function billInvParse_(s, fallback) {
  if (s === null || s === undefined || s === '') return fallback;
  try { var v = JSON.parse(String(s)); return v === null || v === undefined ? fallback : v; } catch (e) { return fallback; }
}

/** แถวที่ยังใช้งานอยู่ของห้อง/เดือน (ร่าง หรือ ออกแล้ว) — ยกเลิกแล้วไม่นับ · 1 ห้อง 1 บิลที่ใช้งานอยู่ต่อเดือน */
function billInvActive_(rows, month, room, tenancyId) {
  var found = null;
  rows.forEach(function (r) {
    if (String(r.month) !== month || String(r.room) !== String(room) || r.status === 'ยกเลิก') return;
    if (!billInvTidMatch_(r, tenancyId)) return;
    if (!found || r.status === 'ออกแล้ว') found = r;
  });
  return found;
}

/**
 * บิลของห้อง/เดือนเดียวกันมีได้หลายใบเมื่อเป็นคนละการเข้าพัก (เฟส 2e: ผู้เช่าเก่าย้ายออกกลางเดือน + ผู้เช่าใหม่เข้า) — กุญแจ = (เดือน, ห้อง, tenancyId)
 * tenancyId ไม่ส่ง (undefined) = แบบเดิม (ทุกใบของห้อง/เดือน) · บิลเดิมที่ไม่มี tenancyId ('') ถือเป็นของทุกคน = ห้อง/เดือนละใบเหมือนเดิม
 */
function billInvTidMatch_(r, tenancyId) {
  if (tenancyId === undefined) return true;
  var rt = String(r.tenancyId || ''), k = String(tenancyId || '');
  return rt === k || rt === '';
}

/** กุญแจแถวบนหน้าบิล: แถวผู้เช่าปัจจุบัน = เลขห้องเดิม · แถวผู้เช่าที่ย้ายออกแล้ว = ห้อง|tenancyId */
function billInvRowKey_(room, endedTenancyId) { return endedTenancyId ? String(room) + '|' + String(endedTenancyId) : String(room); }

/**
 * การเข้าพักที่จบแล้วซึ่งช่วงเวลาทับเดือนบิล month (ย้ายออกตั้งแต่วันที่ 1 และเข้าพักไม่เกินวันสุดท้ายของเดือน) ของห้อง room · ไม่รวม exceptTid
 */
function billInvEndedTenancies_(month, room, exceptTid, tenancyRows) {
  var first = month + '-01', last = billInvDate_(month, 31).iso;
  return (tenancyRows || readRows_(SHEETS.TENANCIES)).filter(function (t) {
    if (t.status !== TENANCY_ENDED || tenancyVoid_(t) || String(t.room) !== String(room) || String(t.id) === String(exceptTid || '')) return false;
    var mo = tenText_(t.moveOutDate), mi = tenText_(t.moveInDate || t.contractStart);
    return tenIsDate_(mo) && mo >= first && (!tenIsDate_(mi) || mi <= last);
  });
}

function billInvSummary_(row) {
  return {
    id: row.id, status: row.status, docNo: row.docNo || '', issueDate: row.issueDate || '', dueDate: row.dueDate || '',
    note: row.note || '', extras: billInvSplitExtras_(billInvParse_(row.extras, [])).normal, issuedBy: row.issuedBy || '', issuedAt: row.issuedAt || '',
    updatedAt: row.updatedAt || '', sentAt: row.sentAt || '', sentBy: row.sentBy || ''
  };
}

/* ------------------------------------------------------------------ */
/*  ตัวคำนวณร่างของห้องเดียว                                             */
/* ------------------------------------------------------------------ */

function billInvLine_(key, kind, label, detail, satang) {
  return { key: key, kind: kind, label: label, detail: detail || '', satang: Math.round(satang) };
}

function billInvUtilLine_(side, kindKey, usageLabel, br, mr, lines, reasons) {
  var name = side === 'elec' ? 'ไฟฟ้า' : 'น้ำประปา';
  var res = billUtilRoomCharge_(side, br, mr);
  if (res.state === 'skip') return;
  if (res.state === 'unset' || res.state === 'missing') { reasons.push(res.reason); return; }
  var detail = res.text;
  if (br[side + 'Method'] && billMethodUsesUnits_(br[side + 'Method']) && mr && mr.units !== null && mr.units !== undefined) {
    detail = 'เลขมิเตอร์ ' + mr.prev + ' → ' + mr.cur + ' (' + billUnitsText_(mr.units) + ' หน่วย)' +
      (mr.months > 1 ? ' รวม ' + mr.months + ' เดือน' : '') + ' · ' + res.text;
  }
  var line = billInvLine_(kindKey, kindKey, 'ค่า' + name + ' เดือน ' + usageLabel, detail, res.satang);
  // ข้อมูลโครงสร้างสำหรับพิมพ์บิล: เลขมิเตอร์ก่อน/หลัง หน่วย วิธีคิด (ที่มาราคา) ราคาต่อหน่วยเมื่อมีราคาเดียว (บิลที่ออกก่อน 1d ไม่มีฟิลด์นี้ — แสดงเท่าที่มี)
  var method = br[side + 'Method'];
  if (method && billMethodUsesUnits_(method) && mr && mr.units !== null && mr.units !== undefined) {
    line.meter = { prev: mr.prev, cur: mr.cur, units: mr.units, months: mr.months || 1 };
    line.method = method;
    line.priceText = res.text;
    var cfg = billRoomCfg_(br, side);
    if ((method === 'คิดตามจริง' || method === 'คิดตามจริง (ขั้นต่ำเป็นจำนวนเงิน)' || method === 'คิดตามจริง (ขั้นต่ำเป็นยูนิต)') && billHas_(cfg.rate)) line.unitPrice = billMoneyText_(billRateSatang_(cfg.rate));
  }
  lines.push(line);
}

function billInvServiceLines_(room, services, allServices, roomServices, lines, reasons) {
  var disc = billDiscountKind_();
  roomServices.forEach(function (rs) {
    if (String(rs.room) !== room || services[String(rs.serviceId)]) return;
    var gone = allServices[String(rs.serviceId)];
    reasons.push('ห้องนี้ผูกค่าบริการ/ส่วนลดที่ถูกปิดหรือลบ: ' + (gone ? gone.name : rs.serviceId) + ' — แก้ที่ตั้งค่าหอพักก่อน');
  });
  roomServices.filter(function (rs) { return String(rs.room) === room && services[String(rs.serviceId)]; })
    .sort(function (a, b) { return billNum_(services[String(a.serviceId)].order) - billNum_(services[String(b.serviceId)].order); })
    .forEach(function (rs) {
      var s = services[String(rs.serviceId)], sign = s.kind === disc ? -1 : 1;
      var kind = s.kind === disc ? 'discount' : 'service';
      var total = Math.abs(bahtToSatang_(rs.amount));      // เครื่องหมายมาจากชนิด (ส่วนลด = ลบ) ที่เดียว ไม่ติดลบซ้ำ
      var parts = billInvParse_(s.parts, []);
      if (!Array.isArray(parts) || !parts.length) {
        if (total) lines.push(billInvLine_('svc-' + s.id, kind, s.name, '', sign * total));
        return;
      }
      var split = billSplitParts_(parts, total);
      parts.forEach(function (part, i) {
        if (!split[i]) return;
        var label = parts.length > 1 ? s.name + ' · ' + part.name : s.name;
        lines.push(billInvLine_('svc-' + s.id + '-' + i, kind, label, '', sign * split[i]));
      });
    });
}

/** รายการที่เจ้าของเพิ่ม (extras JSON) → บรรทัดบิล */
function billInvExtraLines_(extras, lines) {
  extras.forEach(function (x, i) {
    lines.push(billInvLine_('extra-' + i, x.kind, x.label, '', x.satang));
  });
}

/** ปัดเศษ + รวมยอด → {subtotal, roundAdjust, total} (บรรทัดถูกแก้เป็นยอดหลังปัดถ้าเลือกปัดทุกรายการ) */
function billInvTotals_(lines, mode) {
  var raw = 0;
  lines.forEach(function (l) { raw += l.satang; });
  var r = billRoundBill_(lines.map(function (l) { return l.satang; }), mode);
  lines.forEach(function (l, i) { if (r.lines[i] !== l.satang) { l.rawSatang = l.satang; l.satang = r.lines[i]; } });
  return { subtotal: raw, roundAdjust: r.adjust, total: r.total };
}

/* ------------------------------------------------------------------ */
/*  ค่าปรับชำระล่าช้า · เครดิตยกมา · ยอดค้างเดิม (เฟส 1e ขั้น 3)               */
/* ------------------------------------------------------------------ */

/** extras ในแถวร่างมีรายการพิเศษ kind 'late' = เจ้าของลด/ยกเว้นค่าปรับ {kind:'late', srcInvId, satang} · แยกออกจากรายการที่เจ้าของเพิ่มเอง */
function billInvSplitExtras_(raw) {
  var list = Array.isArray(raw) ? raw : [], normal = [], late = null;
  list.forEach(function (x) {
    if (x && x.kind === 'late') late = x; else normal.push(x);
  });
  return { normal: normal, late: late };
}

function billInvLateCfg_(vals) {
  return { interest: billNum_(vals.bill_late_interest), daily: billNum_(vals.bill_late_daily), cap: billNum_(vals.bill_late_cap), tiers: billInvParse_(vals.bill_late_tiers, []) };
}

/**
 * ฐานคิดค่าปรับของบิลต้นทาง = ยอดบิล − บรรทัดค่าปรับ (key 'late') ที่บิลนั้นเก็บไว้ — กันดอกเบี้ยทบต้น (ค่าปรับเดือนก่อนไม่ถูกนำมาคิดค่าปรับซ้ำ)
 * บรรทัดเครดิตยกมา (ติดลบ) ยังนับ: ฐาน = ยอดที่ผู้เช่าค้างจริงของบิลนั้น ไม่ใช่ยอดก่อนหักเครดิต
 */
function billInvLateBase_(src) {
  var total = Math.round(billNum_(src.total)), lines = billInvParse_(src.lines, []);
  if (Array.isArray(lines)) lines.forEach(function (l) { if (l && l.key === 'late') total -= Math.round(billNum_(l.satang)); });
  return total;
}

/**
 * ค่าปรับของบิลต้นทางหนึ่งใบ (ออกแล้ว) คิดถึงวัน endIso (ถ้าจ่ายครบแล้ว คิดถึงวันที่จ่ายครบ)
 * วันเลยกำหนด = dueDate+1 ถึงวันสิ้นสุด · ดอกเบี้ยผิดนัดคิดเป็นช่วงตามยอดคงเหลือจริง (แบ่งจ่ายแล้วยอดลด) · แบบอื่นคิดตามจำนวนวันรวม
 * @return {{srcInvId, srcDocNo, days, satang, mode, remaining, paidOn}|null}  null = ไม่มีค่าปรับให้คิด (ไม่มีบิล/ยอด ≤ 0/ปิด)
 */
function billInvLateFor_(src, mode, cfg, payRows, endIso) {
  var total = billInvLateBase_(src);
  if (!(total > 0) || BILL_LATE_MODES.indexOf(mode) < 0 || mode === 'ปิด') return null;
  var dueN = billPayDayNum_(src.dueDate), endN = billPayDayNum_(endIso);
  if (dueN === null || endN === null) return null;
  var events = [];
  payRows.forEach(function (r) {
    if (r.status !== 'ยืนยันแล้ว') return;
    var sat = 0;
    billPayAllocs_(r).forEach(function (a) { if (a.invId === src.id) sat += Math.round(billNum_(a.satang)); });
    var n = billPayDayNum_(r.payDate);
    if (sat > 0 && n !== null) events.push({ n: n, sat: sat, id: String(r.id), date: String(r.payDate) });
  });
  events.sort(function (a, b) { return a.n - b.n || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); });
  var bal = total, paidOn = '';
  events.forEach(function (e) { if (!paidOn) { bal -= e.sat; if (bal <= 0) paidOn = e.date; } });
  bal = total;
  if (paidOn) { var paidN = billPayDayNum_(paidOn); if (paidN <= endN) endN = paidN; else paidOn = ''; }     // ไม่คิดเกินวันออกบิล แม้จ่ายครบทีหลัง
  var sm = String(src.month).split('-'), dim = billInvDaysIn_(Number(sm[0]), Number(sm[1]));
  var days = Math.max(0, endN - dueN), fee = 0;
  if (mode === 'ดอกเบี้ยผิดนัด') {
    var cur = dueN, raw = 0, rate = billNum_(cfg.interest) / 100;
    events.forEach(function (e) {
      var at = Math.min(e.n, endN);
      if (bal > 0 && at > cur) { raw += bal * rate * (at - cur) / 365; cur = at; }
      bal -= e.sat;
    });
    if (bal > 0 && endN > cur) raw += bal * rate * (endN - cur) / 365;
    fee = Math.ceil(billClean_(raw));     // รวมทุกช่วงก่อน แล้วปัดขึ้นครั้งเดียว
  } else {
    fee = billLateFee_(mode, cfg, total, days, dim);
  }
  return { srcInvId: src.id, srcDocNo: String(src.docNo), days: days, satang: fee, mode: mode, paidOn: paidOn };
}

/** โหมดค่าปรับของห้อง: ค่าของห้อง → ค่าทั้งตึก */
function billInvLateMode_(br, vals) {
  return br && br.lateFeeMode ? String(br.lateFeeMode) : String(vals.bill_late_mode);
}

/** บิลเดือน month ของห้อง → ค่าปรับจากบิลเดือนก่อนหน้า (ออกแล้ว ไม่ยกเลิก) ของห้องเดียวกันเท่านั้น · tenant = ชื่อ หรือ ฝ่าย {name, tenancyId} */
function billInvLate_(room, month, br, vals, invRows, payRows, endIso, tenant) {
  var prevMonth = billMonthAdd_(month, -1), src = null;
  invRows.forEach(function (r) {
    // บิลของผู้เช่าเดิมไม่คิดค่าปรับให้ผู้เช่าใหม่ · ย้ายห้อง (เฟส 2f): บิลสุดท้ายของห้องเดิมในสายเดียวกันนับเป็นบิลเดือนก่อนของห้องใหม่
    if (r.status === 'ออกแล้ว' && String(r.month) === prevMonth && billPayRoomOk_(r.room, room, billPartyInv_(r), tenant) && (tenant === undefined || billSameParty_(billPartyInv_(r), tenant))) src = r;
  });
  return src ? billInvLateFor_(src, billInvLateMode_(br, vals), billInvLateCfg_(vals), payRows, endIso) : null;
}

/** บิลอื่นของห้องที่ยังค้าง (เดือนก่อนหน้าเดือนนี้) — แสดงเป็นข้อความ ไม่รวมในยอดบิล */
function billInvPrevDue_(room, month, invRows, payRows, tenant) {
  var list = billPayOpenInvoices_(room, invRows, payRows, tenant).filter(function (o) { return String(o.inv.month) < month; })
    .map(function (o) { return { invId: o.inv.id, docNo: o.inv.docNo, month: o.inv.month, remaining: o.remaining }; });
  var sum = 0;
  list.forEach(function (x) { sum += x.remaining; });
  return { list: list, satang: sum, text: list.length ? 'มียอดค้างเดิม ' + billMoneyText_(sum) + ' บาท (' + list.map(function (x) { return x.docNo; }).join(', ') + ')' : '' };
}

/* ------------------------------------------------------------------ */
/*  ย้ายห้อง (เฟส 2f): เดือนที่ย้าย + รายการยกยอด                              */
/* ------------------------------------------------------------------ */

/** การเข้าพัก tn ย้ายห้องมา และเดือนเข้าพัก = เดือนบิล month → ค่าห้องเดือนนี้คิดที่ห้องเดิมแล้ว (ไม่มี INV ของเดือนนี้) */
function billInvTransferCover_(tn, month) {
  if (!tn || !String(tn.movedFromTenancyId || '')) return false;
  var mi = tenText_(tn.moveInDate || tn.contractStart);
  return tenIsDate_(mi) && mi.slice(0, 7) === month;
}

/**
 * รายการยกยอดที่รออยู่ของการเข้าพัก ที่ร่างบิลเดือน month ต้องดึงเข้า — เฉพาะ "เดือนแรกที่ยังไม่ออกบิล" นับจากเดือนถัดจากเดือนที่ย้ายเข้า
 * (เดือนแรกออกบิลไปแล้วก็ไปเดือนถัดไป) · ไม่มี/ไม่ใช่เดือนนั้น → []
 */
function billInvCarryFor_(tn, month, invRows, carryPending) {
  if (!tn || !carryPending || !carryPending[String(tn.id)] || !carryPending[String(tn.id)].length) return [];
  var mi = tenText_(tn.moveInDate || tn.contractStart);
  var first = tenIsDate_(mi) ? billMonthAdd_(mi.slice(0, 7), 1) : month;
  // ทุกเดือนตั้งแต่เดือนถัดจากเดือนที่ย้ายเข้า (ไม่ต้องรอให้เดือนก่อนหน้าออกบิลครบ) · ใบที่ออกแล้วใบแรกเก็บรายการไป ที่เหลือเห็นว่าใช้แล้ว
  if (month < first) return [];
  return carryPending[String(tn.id)];
}

/** รายการยกยอดที่รอทั้งหมด → { tenancyId: [แถว...] } (ไม่มีตาราง/ไม่มีรายการ = {}) */
function billInvCarryPendingMap_() {
  var out = {};
  if (hostSheets_().indexOf(SHEETS.BILL_CARRY_LINES) < 0) return out;
  var pend = transferCarryRows_();
  if (!pend.length) return out;
  var used = transferCarryUsedMap_('');
  pend.forEach(function (c) {
    if (c.status !== 'รอ' || used[String(c.id)]) return;
    (out[String(c.tenancyId)] = out[String(c.tenancyId)] || []).push(c);
  });
  return out;
}

/* ------------------------------------------------------------------ */
/*  ร่างของทั้งตึก                                                      */
/* ------------------------------------------------------------------ */

function billInvDraft_(month, role) {
  requireBillHost_();
  tenancyAutoEnd_();
  month = billMeterCheckMonth_(month);
  var usageMonth = billMonthAdd_(month, -1);
  var usageLabel = billInvMonthLabel_(usageMonth), billLabel = billInvMonthLabel_(month);
  var vals = billBuildingValues_();
  var warnings = [];
  var mode = vals.bill_round_total;
  if (BILL_ROUND_MODES.indexOf(mode) < 0) {
    warnings.push('การปัดเศษยอดบิลในตั้งค่าหอพักไม่ถูกต้อง ("' + mode + '") — ระบบไม่ปัดเศษให้ชั่วคราว');
    mode = 'ไม่ปัด';
  }
  var dates = billInvDates_(month, vals);
  if (dates.warning) warnings.push(dates.warning);

  var billRooms = {};
  readRows_(SHEETS.BILL_ROOMS).forEach(function (r) { billRooms[String(r.room)] = r; });
  var services = {}, allServices = {};
  readRows_(SHEETS.BILL_SERVICES).forEach(function (s) { allServices[String(s.id)] = s; if (s.active !== false) services[String(s.id)] = s; });
  var roomServices = readRows_(SHEETS.BILL_ROOM_SERVICES);
  var invRows = readRows_(SHEETS.BILL_INVOICES);
  var payRows = readRows_(SHEETS.BILL_PAYMENTS);
  // ใบแรกเข้า RI (เฟส 2c) ที่ออกแล้ว เก็บค่าเช่าเดือนเข้าพักไปแล้ว (ร่างยังไม่ถือ — แค่เตือน) → ห้องนั้นไม่ออก INV ของเดือนนั้น
  var riCover = {}, riDraftBy = {};
  if (hostSheets_().indexOf(SHEETS.MOVEIN_RECEIPTS) >= 0) {
    readRows_(SHEETS.MOVEIN_RECEIPTS).forEach(function (m) {
      if (m.kind !== 'RI' || String(m.forMonth) !== month || !m.tenancyId) return;
      if (m.status === 'ออกแล้ว') riCover[String(m.tenancyId)] = m;           // ใบ RI ที่ออกแล้วเท่านั้นที่ถือว่าเก็บค่าเช่าเดือนนี้แล้ว
      else if (m.status === 'รอชำระ') riDraftBy[String(m.tenancyId)] = m;    // ร่างยังไม่ชำระ: ห้องยังออกบิลได้ — แค่เตือน
    });
  }
  var parties = billCurrentParties_();      // ห้อง → ผู้เช่าปัจจุบันตามการเข้าพัก (ว่าง = ใช้ชื่อใน Rooms แบบเดิม)
  var elecRound = billMeterRound_('ไฟ', usageMonth, role);
  var elecBy = {};
  elecRound.rooms.forEach(function (x) { elecBy[x.room] = x; });
  var waterRound = null, waterBy = {};

  var roomRows = readRows_(SHEETS.ROOMS).slice().sort(function (a, b) {
    var fa = billNum_(a.floor), fb = billNum_(b.floor);
    if (fa !== fb) return fa - fb;
    return String(a.room) < String(b.room) ? -1 : String(a.room) > String(b.room) ? 1 : 0;
  });
  var summary = { ready: 0, incomplete: 0, vacant: 0, issued: 0, totalSatang: 0, ended: { ready: 0, incomplete: 0, issued: 0, totalSatang: 0 } };      // ended = แถวของผู้เช่าเดิม (ออกจากห้องแล้ว) นับแยก ไม่รวมใน ready/ยอดรวมของห้องปัจจุบัน

  var tnRows = readRows_(SHEETS.TENANCIES), tenantsMap = tenantMap_();
  var carryPend = billInvCarryPendingMap_();
  // endedTn = การเข้าพักที่จบแล้วแต่ทับเดือนบิลนี้ (ผู้เช่าเก่าย้ายออกกลางเดือน) → แถวเพิ่มของห้องเดียวกัน (เฟส 2e)
  var buildRow = function (rr, party, endedTn) {
    var room = String(rr.room), sm = endedTn ? summary.ended : summary;
    var out = { room: room, key: billInvRowKey_(room, endedTn ? endedTn.id : ''), ended: !!endedTn, floor: rr.floor, tenant: party.name || '', tenancyId: party.tenancyId, occupied: !!endedTn || rr.status === BILL_OCCUPIED, status: '', reasons: [], lines: [], subtotal: 0, roundAdjust: 0, total: 0, invoice: null, extras: [], note: '', warnings: [], cancelled: [], late: null, credit: 0, creditApplied: 0, prevDue: [], prevDueText: '' };
    invRows.forEach(function (r) {
      if (String(r.month) === month && String(r.room) === room && r.status === 'ยกเลิก' && billInvTidMatch_(r, party.tenancyId)) out.cancelled.push({ id: r.id, docNo: r.docNo || '', cancelledAt: r.cancelledAt || '', cancelReason: r.cancelReason || '', replacedBy: r.replacedBy || '' });
    });
    var row = billInvActive_(invRows, month, room, party.tenancyId);
    if (row) out.invoice = billInvSummary_(row);
    var lateOv = null;
    var tenantNow = row && row.status === 'ออกแล้ว' ? billPartyInv_(row) : party;       // ยอดค้าง/ค่าปรับ/เครดิตคิดเฉพาะของผู้เช่าคนนี้ (การเข้าพักนี้)
    if (out.occupied || (row && row.status === 'ออกแล้ว')) {
      var pd = billInvPrevDue_(room, month, invRows, payRows, tenantNow);
      out.prevDue = pd.list; out.prevDueText = pd.text;
    }

    if (row && row.status === 'ออกแล้ว') {
      out.status = 'ออกแล้ว';
      out.tenant = row.tenant || out.tenant;
      out.tenancyId = String(row.tenancyId || '');
      out.lines = billInvParse_(row.lines, []);
      out.subtotal = billNum_(row.subtotal); out.roundAdjust = billNum_(row.roundAdjust); out.total = billNum_(row.total);
      out.extras = billInvSplitExtras_(billInvParse_(row.extras, [])).normal; out.note = row.note || '';
      sm.issued++; sm.totalSatang += out.total;
      return out;
    }
    if (row) { var sx = billInvSplitExtras_(billInvParse_(row.extras, [])); out.extras = sx.normal; lateOv = sx.late; out.note = row.note || ''; }
    else {
      // ยกเลิกแล้วออกใหม่: ยกรายการเพิ่ม/หมายเหตุจากบิลที่ยกเลิกล่าสุดมาเป็นตั้งต้น (ไม่ต้องกรอกซ้ำ)
      var seed = billInvLatestCancelled_(invRows, month, room, party.tenancyId);
      if (seed && out.occupied) {
        var sx2 = billInvSplitExtras_(billInvParse_(seed.extras, [])); out.extras = sx2.normal; lateOv = sx2.late; out.note = seed.note || '';
        if (out.extras.length || out.note) out.seededFrom = seed.docNo || '';
      }
    }
    if (!out.occupied) { out.status = BILL_INV_VACANT; summary.vacant++; return out; }
    var cover = out.tenancyId ? riCover[String(out.tenancyId)] : null;
    if (cover) {                                  // ไม่นับเป็น "ไม่สมบูรณ์" — ไม่ใช่ความผิดพลาดที่ต้องแก้
      out.status = BILL_INV_INCOMPLETE; out.reasons.push('เก็บในใบ RI แล้ว'); out.coveredByRi = String(cover.docNo || cover.id);
      summary.coveredRi = (summary.coveredRi || 0) + 1;
      return out;
    }
    var tnSelf = endedTn || (out.tenancyId ? tnRows.filter(function (t) { return String(t.id) === String(out.tenancyId); })[0] : null);
    if (billInvTransferCover_(tnSelf, month)) {   // ย้ายห้องมาในเดือนนี้: ค่าห้องเดือนนี้คิดที่ห้องเดิมแล้ว (แถวผู้เช่าเดิมของห้องเดิมออกได้เต็มเดือน)
      out.status = BILL_INV_INCOMPLETE; out.reasons.push('ย้ายห้องเดือนนี้ — ค่าห้องคิดที่ห้องเดิม'); out.coveredByTransfer = true;
      summary.coveredTransfer = (summary.coveredTransfer || 0) + 1;
      return out;
    }
    if (out.tenancyId && riDraftBy[String(out.tenancyId)]) out.warnings.push('ห้อง ' + room + ': มีร่าง RI ยังไม่ชำระ (เดือน ' + month + ') — ห้องนี้ยังออกบิลได้ ถ้าเก็บค่าเช่าเดือนนี้ในบิลนี้ ให้ยกเลิกร่าง RI');
    if (out.prevDue.length && out.extras.some(function (x) { return x && x.kind === 'carry'; })) {
      out.warnings.push('ห้อง ' + room + ': มีรายการ "ยอดค้างยกมา" ที่กรอกเอง แต่ระบบพบบิลเดิมที่ยังค้างอยู่ (' + out.prevDueText + ') — ระวังเก็บเงินซ้ำ');
    }

    var br = billRooms[room] || null;
    var lines = out.lines, reasons = out.reasons;
    if (!br) {
      reasons.push('ยังไม่ได้ตั้งค่าห้องนี้ในตั้งค่าหอพัก (ค่าเช่า วิธีคิดค่าน้ำ-ค่าไฟ)');
    } else {
      var rent = bahtToSatang_(br.rentRoom), furn = bahtToSatang_(br.rentFurniture);
      if (!(rent > 0)) reasons.push('ยังไม่ได้ตั้งค่าเช่าห้อง');
      else lines.push(billInvLine_('rent', 'rent', 'ค่าเช่าห้อง ' + room + ' เดือน ' + billLabel, '', rent));
      if (furn > 0) lines.push(billInvLine_('furniture', 'furniture', 'ค่าเฟอร์นิเจอร์ห้อง ' + room + ' เดือน ' + billLabel, '', furn));
      // ผู้เช่าที่ย้ายออกแล้ว: คิดค่าน้ำ-ไฟเฉพาะเมื่อเข้าพักก่อนต้นเดือนบิล (ครอบเดือนที่ใช้) ไม่งั้นมีแต่ค่าเช่า
      // ผู้เช่าปัจจุบันที่เข้าพักตั้งแต่ต้นเดือนบิลเป็นต้นไป ก็ไม่ได้อยู่ครอบเดือนที่ใช้เช่นกัน → ไม่มีบรรทัดน้ำ-ไฟ (ค่าเช่าเต็มเดือนยังคิด — เจ้าของตัดสินใจเอง)
      var utilTn = endedTn || (party.tenancyId ? tnRows.filter(function (t) { return String(t.id) === String(party.tenancyId); })[0] : null);
      var utilIn = utilTn ? tenText_(utilTn.moveInDate || utilTn.contractStart) : '';
      var utilOk = !utilTn ? true : (tenIsDate_(utilIn) ? utilIn < month + '-01' : !endedTn);
      if (utilOk) {
        billInvUtilLine_('elec', 'elec', usageLabel, br, elecBy[room], lines, reasons);
        if (br.waterMethod && billMethodUsesUnits_(br.waterMethod) && !waterRound) {
          waterRound = billMeterRound_('น้ำ', usageMonth, role);
          waterRound.rooms.forEach(function (x) { waterBy[x.room] = x; });
        }
        billInvUtilLine_('water', 'water', usageLabel, br, waterBy[room], lines, reasons);
      }
    }
    billInvServiceLines_(room, services, allServices, roomServices, lines, reasons);
    billInvCarryFor_(tnSelf, month, invRows, carryPend).forEach(function (c) {       // รายการยกยอดจากการย้ายห้อง (ก่อนรายการที่เจ้าของเพิ่มเอง)
      var cl = billInvLine_('carry-' + c.id, 'extra', String(c.label), 'ยกยอดจากการย้ายห้อง', Math.round(billNum_(c.amountSatang)));
      cl.carryId = String(c.id);
      lines.push(cl);
    });
    billInvExtraLines_(out.extras, lines);
    // ค่าปรับชำระล่าช้าจากบิลเดือนก่อน (คำนวณสด · เจ้าของลด/ยกเว้นได้ด้วย billInv.setLate)
    var late = billInvLate_(room, month, br, vals, invRows, payRows, dates.effIssueDate, tenantNow);
    if (late) {
      var applied = late.satang;
      if (lateOv && lateOv.srcInvId !== late.srcInvId) out.warnings.push('ห้อง ' + room + ': ค่าปรับที่เคยลด/ยกเว้นถูกล้างเพราะบิลต้นทางออกใหม่');
      if (lateOv && lateOv.srcInvId === late.srcInvId) applied = Math.min(late.satang, Math.max(0, Math.round(billNum_(lateOv.satang))));
      out.late = { srcInvId: late.srcInvId, srcDocNo: late.srcDocNo, days: late.days, mode: late.mode, computedSatang: late.satang, appliedSatang: applied, paidOn: late.paidOn, reduced: applied < late.satang };
      if (late.satang > 0 && applied > 0) {
        var ll = billInvLine_('late', 'late', 'ค่าปรับชำระล่าช้า บิล ' + late.srcDocNo + ' (' + late.days + ' วัน)',
          (late.mode) + (late.paidOn ? ' · จ่ายครบเมื่อ ' + late.paidOn : ' · ยังไม่จ่ายครบ คิดถึงวันทำบิล') + (applied < late.satang ? ' · ลดจาก ' + billMoneyText_(late.satang) + ' บาท' : ''), applied);
        lines.push(ll);
      }
      if (late.satang > 0 && payRows.some(function (r) { return r.status === 'รอตรวจ' && String(r.room) === room; })) {
        out.warnings.push('ห้อง ' + room + ' มีสลิปรอตรวจ — ยืนยัน/ปฏิเสธก่อนออกบิล เพื่อให้ค่าปรับและยอดค้างถูกต้อง');
      }
    }
    if (!lines.length && !reasons.length) reasons.push('ไม่มีรายการในบิล');

    var t = billInvTotals_(lines, mode);
    // เครดิตยกมา: หักหลังปัดเศษ · ไม่เกินยอดบิล · โหมดปัดเป็นบาทเต็ม → หักเป็นบาทเต็ม (เศษสตางค์ค้างเป็นเครดิตต่อ) · ใส่เมื่อบิลสมบูรณ์เท่านั้น
    out.credit = Math.max(0, billPayCredit_(room, invRows, payRows, '', tenantNow));
    if (billPayTenantChange_(room, tenantNow, invRows, payRows).changed) {
      out.tenantChanged = true;
      out.warnings.push('ห้อง ' + room + ': ' + BILL_TENANT_CHANGED_WARN);
    }
    if (!reasons.length && t.total > 0 && out.credit > 0) {
      var cr = Math.min(out.credit, t.total);
      if (mode !== 'ไม่ปัด' && cr < t.total) cr = Math.floor(cr / 100) * 100;
      if (cr > 0) {
        lines.push(billInvLine_(BILL_CREDIT_LINE_KEY, 'credit', 'เครดิตยกมา', 'หักจากเงินที่จ่ายเกินไว้', -cr));
        t.subtotal -= cr; t.total -= cr; out.creditApplied = cr;
      }
    }
    out.subtotal = t.subtotal; out.roundAdjust = t.roundAdjust; out.total = t.total;
    if (t.total === 0 && !reasons.length && !out.creditApplied) { out.warnings.push('ยอดรวมเป็น 0 บาท'); warnings.push('ห้อง ' + room + ': ยอดรวมเป็น 0 บาท'); }
    if (t.total < 0) {
      var negCarry = lines.filter(function (l) { return l.carryId && l.satang < 0; })[0];
      reasons.push(negCarry ? 'ยอดรวมติดลบ เพราะรายการยกยอดจากการย้ายห้อง "' + negCarry.label + '" — แก้ยอดรายการนี้ที่หน้าการย้ายห้อง (ย้ายห้อง → รายการยกยอด) หรือลบรายการ' : 'ยอดรวมติดลบ (ส่วนลดมากกว่ายอดบิล)');
    }
    if (reasons.length) { out.status = BILL_INV_INCOMPLETE; sm.incomplete++; }
    else { out.status = BILL_INV_READY; sm.ready++; sm.totalSatang += out.total; }
    return out;
  };
  var rooms = [];
  roomRows.forEach(function (rr) {
    var room = String(rr.room), party = billVacantParty_(rr, billPartyCurrent_(room, rr, parties));
    rooms.push(buildRow(rr, party, null));
    billInvEndedTenancies_(month, room, party.tenancyId, tnRows).sort(function (a, b) { return String(a.moveOutDate) < String(b.moveOutDate) ? -1 : String(a.moveOutDate) > String(b.moveOutDate) ? 1 : 0; })
      .forEach(function (t) { rooms.push(buildRow(rr, tenancyParty_(t, tenantsMap), t)); });
  });

  var waterCheck = null;
  try {
    waterCheck = billWaterCheck_(usageMonth);
    if (waterCheck.over) warnings.push('ค่าน้ำรวมที่จะเก็บ (' + billMoneyText_(waterCheck.expectedSatang) + ' บาท) เกินบิลการประปา (' + billMoneyText_(waterCheck.billSatang) + ' บาท)');
  } catch (e) { waterCheck = null; }

  return {
    month: month, usageMonth: usageMonth, canEdit: roleRank_(role) >= roleRank_(ROLE.EDITOR),
    issueDate: dates.issueDate, dueDate: dates.dueDate, dueGapDays: dates.gapDays, dueGapWarning: dates.warning,
    issueDateIfToday: dates.effIssueDate, dueGapIfToday: dates.effGapDays, lateWarning: dates.lateWarning,
    roundMode: mode, warnings: warnings, waterCheck: waterCheck, summary: summary, rooms: rooms
  };
}

/**
 * ห้องว่างที่ผู้เช่าล่าสุดจบการเข้าพักแล้ว (ย้ายออก/ย้ายห้อง): แถวหลักของห้องไม่ใช่ของผู้เช่าคนนั้นอีก — บิลเดือนสุดท้ายของเขาไปอยู่แถวผู้เช่าเดิม (ended)
 * (ถ้าไม่ตัด แถวหลักจะแย่งรหัสการเข้าพักนั้นไว้ แล้วแถวผู้เช่าเดิมไม่โผล่)
 */
function billVacantParty_(roomRow, party) {
  // เฉพาะการเข้าพักที่จบด้วยการย้ายห้อง (มีการเข้าพักถัดไปในสาย) — ย้ายออกแบบ 2e และบิลเดิมทำงานเหมือนเดิมทุกอย่าง
  if (party && party.ended && party.tenancyId && transferChainHasDescendant_(party.tenancyId) && roomRow && roomRow.status !== BILL_OCCUPIED) return { name: '', tenancyId: '' };
  return party;
}

/** แถวที่ยกเลิกล่าสุดของห้อง/เดือน (ไม่มี → null) */
function billInvLatestCancelled_(rows, month, room, tenancyId) {
  var prev = null;
  rows.forEach(function (r) {
    if (r.status === 'ยกเลิก' && String(r.month) === month && String(r.room) === String(room) && billInvTidMatch_(r, tenancyId) &&
        (!prev || String(r.cancelledAt) > String(prev.cancelledAt))) prev = r;
  });
  return prev;
}

/* ------------------------------------------------------------------ */
/*  บันทึกร่าง (รายการที่เจ้าของเพิ่ม + หมายเหตุ)                          */
/* ------------------------------------------------------------------ */

function billInvCleanExtras_(raw) {
  if (!Array.isArray(raw)) throw new Error('รายการเพิ่มเติม: ต้องเป็นรายการ');
  if (raw.length > BILL_INV_EXTRA_MAX) throw new Error('รายการเพิ่มเติม: ใส่ได้ไม่เกิน ' + BILL_INV_EXTRA_MAX + ' รายการ');
  return raw.map(function (x, i) {
    var at = 'รายการเพิ่มเติมที่ ' + (i + 1);
    if (!x || typeof x !== 'object') throw new Error(at + ': ข้อมูลไม่ถูกต้อง');
    var kind = String(x.kind === undefined || x.kind === null ? '' : x.kind).trim();
    if (BILL_INV_EXTRA_KINDS.indexOf(kind) < 0) throw new Error(at + ': ประเภทต้องเป็น ' + BILL_INV_EXTRA_KINDS.join(' / '));
    var label = billCleanText_(x.label, at + ' ชื่อรายการ', 100, true);
    var amt = billCleanNumber_(x.amount, at + ' จำนวนเงิน', 0, null);
    if (amt === null || !(amt > 0)) throw new Error(at + ' จำนวนเงิน: ต้องมากกว่า 0' + (kind === 'discount' ? ' (ส่วนลดใส่เป็นจำนวนบวก ระบบหักให้เอง)' : ''));
    if (amt > BILL_INV_EXTRA_MAX_BAHT) throw new Error(at + ' จำนวนเงิน: ต้องไม่เกิน ' + billMoneyText_(BILL_INV_EXTRA_MAX_BAHT * 100) + ' บาท');
    var satang = bahtToSatang_(amt);
    return { kind: kind, label: label, satang: kind === 'discount' ? -satang : satang };
  });
}

/** หมายเหตุหลายบรรทัด: เก็บการขึ้นบรรทัด ตัดช่องว่างหัวท้าย/ท้ายบรรทัด จำกัดความยาว */
function billInvCleanNote_(v) {
  var s = String(v === null || v === undefined ? '' : v).replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/^\s+|\s+$/g, '');
  if (s.length > BILL_INV_NOTE_MAX) throw new Error('หมายเหตุ: ยาวเกินไป (ไม่เกิน ' + BILL_INV_NOTE_MAX + ' ตัวอักษร)');
  return s;
}

function billInvSaveDraft_(p) {
  requireBillHost_();
  p = p || {};
  var month = billMeterCheckMonth_(p.month);
  var room = String(p.room === undefined || p.room === null ? '' : p.room).trim();
  var roomRow = findRow_(SHEETS.ROOMS, room, 'room');
  if (!room || !roomRow) throw new Error('ห้อง: ไม่พบห้องนี้ในทะเบียนห้อง');
  var rt = billInvResolveParty_(month, room, roomRow, p.tenancyId);      // แถวผู้เช่าปัจจุบัน หรือผู้เช่าที่ย้ายออกแล้วซึ่งทับเดือนนี้ (ส่ง tenancyId มา)
  var partyNow = rt.party, rowKey = rt.key;
  if (!rt.ended && roomRow.status !== BILL_OCCUPIED) throw new Error('ห้อง ' + room + ' ไม่มีผู้เช่า — ไม่มีบิลให้แก้');
  var rows = readRows_(SHEETS.BILL_INVOICES);
  var found = billInvActive_(rows, month, room, partyNow.tenancyId);
  if (found && found.status === 'ออกแล้ว') throw new Error('บิลห้อง ' + room + ' เดือนนี้ออกแล้ว แก้ไม่ได้ — ต้องยกเลิกบิลก่อนจึงจะแก้ได้');

  // กันบันทึกชนกัน: หน้าจอส่งเวลาแก้ล่าสุดที่โหลดมา (ไม่มีแถว = ว่าง) · ไม่ตรง → ไม่เขียน ส่งข้อมูลปัจจุบันกลับ
  if (p.base !== undefined && p.base !== null && String(p.base) !== String(found ? found.updatedAt || '' : '')) {
    var cur = billInvDraft_(month, p.role);
    return { conflict: true, current: cur.rooms.filter(function (r) { return r.key === rowKey; })[0], draft: cur };
  }
  var hasExtras = p.extras !== undefined && p.extras !== null;
  var hasNote = p.note !== undefined && p.note !== null;
  var oldSplit = billInvSplitExtras_(found ? billInvParse_(found.extras, []) : []);
  var extras = hasExtras ? billInvCleanExtras_(p.extras) : oldSplit.normal;
  var lateEntry = oldSplit.late;                                   // การลด/ยกเว้นค่าปรับเดิมคงอยู่เมื่อแก้อย่างอื่น
  if (p.late !== undefined && p.late !== null) {
    var cur0 = billInvDraft_(month, p.role), d0 = cur0.rooms.filter(function (r) { return r.key === rowKey; })[0];
    if (!d0 || !d0.late || !(d0.late.computedSatang > 0)) throw new Error('ห้อง ' + room + ': ไม่มีค่าปรับให้ลด/ยกเว้นในบิลเดือนนี้');
    var want = Number(p.late);
    if (!isFinite(want) || Math.floor(want) !== want || want < 0) throw new Error('ค่าปรับที่เรียกเก็บ: ต้องเป็นจำนวนสตางค์เต็ม ตั้งแต่ 0 ขึ้นไป');
    if (want > d0.late.computedSatang) throw new Error('ค่าปรับที่เรียกเก็บ: เพิ่มเกินที่คำนวณได้ (' + billMoneyText_(d0.late.computedSatang) + ' บาท) ไม่ได้ — ลดหรือยกเว้นได้อย่างเดียว');
    lateEntry = want === d0.late.computedSatang ? null : { kind: 'late', srcInvId: d0.late.srcInvId, satang: want };
  }
  var note = hasNote ? billInvCleanNote_(p.note) : (found ? String(found.note || '') : '');
  if (!found && !extras.length && !lateEntry && !note && !billInvLatestCancelled_(rows, month, room, partyNow.tenancyId)) return billInvDraft_(month, p.role);     // ไม่มีอะไรให้เก็บ ไม่สร้างแถวเปล่า

  var nowIso = new Date().toISOString();
  var hist = found ? billInvParse_(found.history, []) : [];
  hist.push({ at: nowIso, by: String(p.by || ''), action: p.late !== undefined && p.late !== null ? 'ลด/ยกเว้นค่าปรับ' : 'แก้ร่าง', extras: extras.length });
  if (hist.length > 30) hist = hist.slice(hist.length - 30);
  var obj = {
    id: found ? found.id : uid_('BI'), month: month, room: room, tenant: partyNow.name || '', tenancyId: partyNow.tenancyId, status: 'ร่าง',
    docNo: '', issueDate: '', dueDate: '', lines: '', extras: JSON.stringify(lateEntry ? extras.concat([lateEntry]) : extras), note: note,
    subtotal: 0, roundAdjust: 0, total: 0, issuedBy: '', issuedAt: '', cancelReason: '', cancelledBy: '', cancelledAt: '', replacedBy: '',
    history: JSON.stringify(hist), updatedAt: nowIso
  };
  if (found) updateRow_(SHEETS.BILL_INVOICES, found._row, obj); else insertRow_(SHEETS.BILL_INVOICES, obj);
  logActivity_('แก้ร่างบิล', room, month + ' · เพิ่มเติม ' + extras.length + ' รายการ');
  return billInvDraft_(month, p.role);
}

/**
 * ผู้เช่าที่บิลแถวนี้เป็นของ: ไม่ส่ง tenancyId (หรือตรงผู้เช่าปัจจุบัน) = แถวปกติ · ส่งรหัสการเข้าพักที่จบแล้วและทับเดือนบิล = แถวผู้เช่าที่ย้ายออก (ข้ามเงื่อนไขห้องว่าง)
 * → { party, ended, key } · รหัสที่ไม่ใช่สองแบบนี้ → error
 */
function billInvResolveParty_(month, room, roomRow, tenancyId) {
  var cur = billVacantParty_(roomRow, billPartyCurrent_(room, roomRow, billCurrentParties_()));
  var tid = String(tenancyId === undefined || tenancyId === null ? '' : tenancyId).trim();
  if (!tid || tid === String(cur.tenancyId || '')) return { party: cur, ended: false, key: String(room) };
  var t = billInvEndedTenancies_(month, room, cur.tenancyId).filter(function (x) { return String(x.id) === tid; })[0];
  if (!t) throw new Error('ห้อง ' + room + ': การเข้าพักนี้ไม่ใช่ผู้เช่าปัจจุบัน และไม่ได้อยู่ในช่วงเดือน ' + month + ' — ออกบิลให้ไม่ได้');
  return { party: tenancyParty_(t, tenantMap_()), ended: true, key: billInvRowKey_(room, tid) };
}

/* ------------------------------------------------------------------ */
/*  เลขเอกสาร                                                           */
/* ------------------------------------------------------------------ */

var BILL_INV_NO_RE = /^INV(\d{4})(0[1-9]|1[0-2])(\d{6})$/;
var BILL_INV_SEQ_MAX = 999999;

/** เลขลำดับของ docNo ถ้าเป็นของเดือนบิล month ('YYYY-MM') · ไม่ใช่ → null */
function billInvSeqOf_(docNo, month) {
  var m = BILL_INV_NO_RE.exec(String(docNo || ''));
  if (!m || m[1] + '-' + m[2] !== month) return null;
  return Number(m[3]);
}

/**
 * ระดับเลขสูงสุดที่เคยออกของเดือนบิล — เก็บเป็นค่าของระบบ (Script Property) ไม่อยู่ในตารางที่กู้คืนจากไฟล์สำรองได้
 * จึงไม่ลดลงแม้กู้ไฟล์สำรองเก่า (เลขที่ให้ผู้เช่าไปแล้วต้องไม่ถูกใช้ซ้ำ) · ล้างข้อมูลตอนจับคู่ใหม่ก็ไม่ลบ (server.mjs wipeData)
 */
function billInvHwKey_(month) { return 'BILL_INV_HW_' + String(month).replace('-', ''); }
function billInvHwGet_(month) {
  // อ่านไม่ได้ต้อง error (ห้ามถือว่า 0 — ไม่งั้นเลขอาจซ้ำ) · ไม่มีค่า = 0
  return Math.max(0, Math.floor(Number(PropertiesService.getScriptProperties().getProperty(billInvHwKey_(month))) || 0));
}
function billInvHwSet_(month, seq) {
  if (seq > billInvHwGet_(month)) PropertiesService.getScriptProperties().setProperty(billInvHwKey_(month), String(seq));
}

/**
 * เลขถัดไปของเดือนบิล = มากสุดของ (ทุกแถวของเดือนนั้นที่มี docNo รวมที่ยกเลิก, ค่าตั้ง bill_inv_horga_last ถ้าเป็นเดือนเดียวกัน) + 1
 * ต้องเรียกและเขียนในคำสั่ง api() เดียวกัน (ทำทีละคำขอ จึงไม่ซ้ำ ไม่ขาด) · เต็ม 999999 → error
 */
function billInvNextNo_(month, rows) {
  var max = 0;
  (rows || readRows_(SHEETS.BILL_INVOICES)).forEach(function (r) {
    var n = billInvSeqOf_(r.docNo, month);
    if (n !== null && n > max) max = n;
  });
  var hMax = horgaMaxSeq_('invoices', month);   // เลขที่นำเข้าจาก Horga (เฟส 1f)
  if (hMax > max) max = hMax;
  var seed = billInvSeqOf_(billBuildingValues_().bill_inv_horga_last, month);
  if (seed !== null && seed > max) max = seed;
  var hw = billInvHwGet_(month);
  if (hw > max) max = hw;
  if (max + 1 > BILL_INV_SEQ_MAX) throw new Error('เลขที่ใบแจ้งหนี้ของเดือน ' + month + ' เต็มแล้ว (เกิน ' + BILL_INV_SEQ_MAX + ')');
  var p = month.split('-'), seq = String(max + 1);
  while (seq.length < 6) seq = '0' + seq;
  return 'INV' + p[0] + p[1] + seq;
}

/* ------------------------------------------------------------------ */
/*  ออกบิล                                                              */
/* ------------------------------------------------------------------ */

function billInvPushHist_(row, entry) {
  var hist = billInvParse_(row ? row.history : '', []);
  hist.push(entry);
  return JSON.stringify(hist.length > 30 ? hist.slice(hist.length - 30) : hist);
}

/**
 * ออกบิลตามห้องที่เลือก (rooms) พร้อมยอดที่เห็นบนจอ (expect = { ห้อง: สตางค์ }) · คำนวณใหม่ที่เซิร์ฟเวอร์ทุกห้อง ไม่ตรง → conflict ไม่ออกเลข
 * เลขเอกสารออกเรียงตามลำดับห้อง · สำเร็จบางห้องได้ (คืนผลรายห้อง) · base = { ห้อง: เวลาแก้ล่าสุดของร่างที่หน้าจอเห็น }
 */
function billInvIssue_(p) {
  requireBillHost_();
  p = p || {};
  var month = billMeterCheckMonth_(p.month);
  var draft = billInvDraft_(month, p.role);
  var byRoom = {};
  draft.rooms.forEach(function (r) { byRoom[r.key] = r; });             // กุญแจแถว: ผู้เช่าปัจจุบัน = เลขห้อง · ผู้เช่าที่ย้ายออกแล้ว = ห้อง|tenancyId
  if (!Array.isArray(p.rooms) || !p.rooms.length) throw new Error('ห้อง: กรุณาเลือกอย่างน้อย 1 ห้อง');
  var want = {};
  p.rooms.forEach(function (r) { want[String(r)] = true; });
  Object.keys(want).forEach(function (r) { if (!byRoom[r]) throw new Error('ห้อง ' + r.split('|')[0] + ': ไม่พบห้อง/ผู้เช่านี้ในรายการบิลของเดือนนี้'); });
  var targets = draft.rooms.map(function (r) { return r.key; }).filter(function (r) { return want[r]; });
  var expect = p.expect && typeof p.expect === 'object' ? p.expect : {};
  var base = p.base && typeof p.base === 'object' ? p.base : {};
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  var results = targets.map(function (rkey) {
    var d = byRoom[rkey], room = d.room;
    try {
      if (d.status === 'ออกแล้ว') return { room: room, key: rkey, ok: false, error: 'ห้อง ' + room + ': ออกบิลไปแล้ว (เลขที่ ' + d.invoice.docNo + ')' };
      if (d.coveredByTransfer) return { room: room, key: rkey, ok: false, error: 'ห้อง ' + room + ': ย้ายห้องเดือน ' + month + ' — ค่าห้องเดือนนี้คิดที่ห้องเดิมแล้ว ออกบิล INV ของห้องนี้ไม่ได้' };
      if (d.coveredByRi) return { room: room, key: rkey, ok: false, error: 'ห้อง ' + room + ': เก็บในใบ RI แล้ว (' + d.coveredByRi + ') เดือน ' + month + ' — ออกบิล INV ซ้ำไม่ได้ · ยกเลิกใบ RI ก่อนถ้าจะออกบิลแทน' };
      if (d.status !== BILL_INV_READY) return { room: room, key: rkey, ok: false, error: 'ห้อง ' + room + ': ออกบิลไม่ได้ — ' + (d.reasons.join(' · ') || d.status), reasons: d.reasons };
      // ยืนยันยอดที่เจ้าของเห็นบนจอ: ยอดคำนวณใหม่ต้องตรงเป๊ะ ไม่งั้นไม่ออกเลข
      if (!billHasKey_(expect, rkey) || Math.round(Number(expect[rkey])) !== d.total) {
        return { room: room, key: rkey, ok: false, conflict: true, error: 'ห้อง ' + room + ': ยอดเปลี่ยนไปจากที่เห็น (มีการแก้เลขมิเตอร์/ค่าตั้ง) — โหลดใหม่แล้วตรวจอีกครั้ง' };
      }
      var rows = readRows_(SHEETS.BILL_INVOICES);
      var found = billInvActive_(rows, month, room, d.tenancyId || '');
      if (billHasKey_(base, rkey) && String(base[rkey] || '') !== String(found ? found.updatedAt || '' : '')) {
        return { room: room, key: rkey, ok: false, conflict: true, error: 'ห้อง ' + room + ': มีคนแก้ร่างบิลไปก่อนแล้ว — โหลดหน้าใหม่แล้วดูอีกครั้ง' };
      }
      var docNo = billInvNextNo_(month, rows);
      var obj = {
        id: found ? found.id : uid_('BI'), month: month, room: room, tenant: d.tenant, tenancyId: d.tenancyId || '', status: 'ออกแล้ว', docNo: docNo,
        issueDate: draft.issueDateIfToday, dueDate: draft.dueDate, lines: JSON.stringify(d.lines),
        extras: JSON.stringify(d.extras), note: d.note,
        subtotal: d.subtotal, roundAdjust: d.roundAdjust, total: d.total,
        issuedBy: by, issuedAt: nowIso, cancelReason: '', cancelledBy: '', cancelledAt: '', replacedBy: '',
        history: billInvPushHist_(found, { at: nowIso, by: by, action: 'ออกบิล', docNo: docNo }), updatedAt: nowIso
      };
      var saved = found ? updateRow_(SHEETS.BILL_INVOICES, found._row, obj) : insertRow_(SHEETS.BILL_INVOICES, obj);
      // ใบนี้ออกแล้วจริง — งานเสริมต่อไปนี้พลาดได้ ต้องไม่ทำให้รายงานว่าออกไม่สำเร็จ (ไม่งั้นกดซ้ำแล้วได้อีกเลข)
      try { billInvHwSet_(month, billInvSeqOf_(docNo, month)); } catch (e1) { console.error('billInv hw -> ' + e1); }
      // บิลใบก่อนที่ยกเลิกไป → ชี้มาที่ใบใหม่
      var prev = null;
      rows.forEach(function (r) {
        if (r.status === 'ยกเลิก' && String(r.month) === month && String(r.room) === room && billInvTidMatch_(r, d.tenancyId || '') && !r.replacedBy &&
            (!prev || String(r.cancelledAt) > String(prev.cancelledAt))) prev = r;
      });
      try { if (prev) updateRow_(SHEETS.BILL_INVOICES, prev._row, Object.assign({}, prev, { replacedBy: saved.id })); } catch (e2) { console.error('billInv replacedBy -> ' + e2); }
      try { logActivity_('ออกบิล', room, docNo + ' · ' + month); } catch (e3) { console.error('billInv log -> ' + e3); }
      return { room: room, key: rkey, ok: true, id: saved.id, docNo: docNo, total: d.total };
    } catch (err) {
      return { room: room, key: rkey, ok: false, error: 'ห้อง ' + room + ': ' + err.message };
    }
  });
  var after = null;
  try { after = billInvDraft_(month, p.role); } catch (e4) { console.error('billInv draft -> ' + e4); }
  return { results: results, draft: after };
}

/* ------------------------------------------------------------------ */
/*  ยกเลิกบิล (ผู้ดูแลเท่านั้น — กำหนดที่ ADMIN_ONLY_ACTIONS)                 */
/* ------------------------------------------------------------------ */

function billInvCancel_(p) {
  requireBillHost_();
  p = p || {};
  var row = findRow_(SHEETS.BILL_INVOICES, p.id);
  if (!row) throw new Error('ไม่พบบิลนี้');
  var reason = billCleanText_(p.reason, 'เหตุผลที่ยกเลิก', 200, true);
  if (reason.length < 3) throw new Error('เหตุผลที่ยกเลิก: ต้องยาวอย่างน้อย 3 ตัวอักษร');
  if (row.status === 'ยกเลิก') throw new Error('บิลนี้ยกเลิกไปแล้ว');
  if (row.status !== 'ออกแล้ว') throw new Error('ยกเลิกได้เฉพาะบิลที่ออกแล้ว (ร่างไม่ต้องยกเลิก)');
  var lockNo = billPayLockOf_(row.id);
  if (lockNo) throw new Error('ยกเลิกบิลไม่ได้: มีการรับเงินตัดบิลนี้แล้ว — ยกเลิกใบเสร็จ ' + lockNo + ' ก่อน');
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  var obj = Object.assign({}, row, {
    status: 'ยกเลิก', cancelReason: reason, cancelledBy: by, cancelledAt: nowIso, updatedAt: nowIso,
    history: billInvPushHist_(row, { at: nowIso, by: by, action: 'ยกเลิก', docNo: row.docNo, reason: reason })
  });
  updateRow_(SHEETS.BILL_INVOICES, row._row, obj);       // เลขเอกสารคงอยู่ ไม่ลบแถว ไม่นำเลขกลับมาใช้
  logActivity_('ยกเลิกบิล', row.room, row.docNo + ' · ' + reason);
  return billInvDraft_(String(row.month), p.role);
}

/* ------------------------------------------------------------------ */
/*  ป้าย "ส่งแล้ว" (ส่งบิลให้ผู้เช่าผ่าน LINE ฯลฯ — ระบบแค่จดว่าส่งแล้วเมื่อไร)      */
/* ------------------------------------------------------------------ */

/** p = { id, sent: true|false, by, role } — ผู้แก้ไขขึ้นไป · เฉพาะบิล "ออกแล้ว" · ส่งซ้ำ = อัปเดตเวลา */
function billInvMarkSent_(p) {
  requireBillHost_();
  p = p || {};
  if (roleRank_(p.role) < roleRank_(ROLE.EDITOR)) throw new Error('บัญชีนี้เปิดดูได้อย่างเดียว จึงแก้ไขข้อมูลไม่ได้');
  var row = findRow_(SHEETS.BILL_INVOICES, p.id);
  if (!row) throw new Error('ไม่พบบิลนี้');
  if (p.sent !== true && p.sent !== false && p.sent !== 'true' && p.sent !== 'false') throw new Error('ต้องระบุว่าส่งแล้วหรือยกเลิกป้ายส่งแล้ว');
  var sent = p.sent === true || p.sent === 'true';
  if (row.status === 'ยกเลิก') throw new Error('บิลนี้ยกเลิกแล้ว ใส่ป้ายส่งแล้วไม่ได้');
  if (row.status !== 'ออกแล้ว') throw new Error('ใส่ป้ายส่งแล้วได้เฉพาะบิลที่ออกแล้ว (ร่างยังไม่ได้ออกเลขที่)');
  if (!sent && !row.sentAt) return billInvDraft_(String(row.month), p.role);     // ยังไม่มีป้ายอยู่แล้ว — ไม่ต้องเขียนอะไร
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  var again = sent && !!row.sentAt;
  var obj = Object.assign({}, row, {
    sentAt: sent ? nowIso : '', sentBy: sent ? by : '', updatedAt: nowIso,
    history: billInvPushHist_(row, { at: nowIso, by: by, action: sent ? (again ? 'ส่งบิลซ้ำ' : 'ส่งบิล') : 'ยกเลิกป้ายส่งแล้ว', docNo: row.docNo })
  });
  updateRow_(SHEETS.BILL_INVOICES, row._row, obj);
  logActivity_(sent ? 'ส่งบิล' : 'ยกเลิกป้ายส่งบิล', row.room, row.docNo);
  return billInvDraft_(String(row.month), p.role);
}


/* ══════════════════════════════════════════════════════════════
   BillPayments.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * BillPayments.gs — รับเงิน + ใบเสร็จรับเงิน RC (เฟส 1e ขั้นที่ 1)
 * ตารางอยู่บน Cloudflare อย่างเดียว (BillPayments ไม่ซิงก์) · เงินเป็นสตางค์จำนวนเต็ม · รายรับลงชีต Finance เดิม (หน่วยบาท)
 * หนึ่งแถว = การรับเงินหนึ่งครั้ง · ยอดชำระของบิลและเครดิตของห้อง "คำนวณสด" จากแถวที่ยืนยันแล้ว (ไม่เก็บซ้ำในแถวบิล)
 * เลขใบเสร็จออกตอนยืนยันเท่านั้น · ยกเลิกแทนการลบ · เลขไม่ถูกนำกลับมาใช้ (ดู billRcNextNo_)
 */

var BILL_PAY_CHANNELS = ['เงินสด', 'โอน'];
var BILL_PAY_SLIPS_MAX = 5;
var BILL_PAY_REF_RE = /^[A-Za-z0-9]{8,40}$/;
var BILL_RC_NO_RE = /^RC(\d{4})(0[1-9]|1[0-2])(\d{6})$/;
var BILL_RC_SEQ_MAX = 999999;
/** บรรทัด "เครดิตยกมา" ในบิล (ค่าตั้งเป็นสตางค์ติดลบ) — ตัวเดียวที่ขั้น 3 ต้องใช้ตอนหักเครดิต และที่นี่ใช้นับเครดิตที่ถูกใช้ไป */
var BILL_CREDIT_LINE_KEY = 'credit';

/* ------------------------------------------------------------------ */
/*  เลขใบเสร็จ (แบบเดียวกับ billInvNextNo_ — ใช้เดือนของวันที่รับเงิน)          */
/* ------------------------------------------------------------------ */

function billRcSeqOf_(docNo, month) { return billDocSeqOf_('RC', docNo, month); }

/** ลำดับของเลขเอกสารรูปแบบ <P>YYYYMM######  (P = RC/RI/RD) เมื่อเป็นเดือน month ('YYYY-MM') · ไม่ใช่ → null */
function billDocSeqOf_(prefix, docNo, month) {
  var m = new RegExp('^' + prefix + '(\\d{4})(0[1-9]|1[0-2])(\\d{6})$').exec(String(docNo || ''));
  if (!m || m[1] + '-' + m[2] !== month) return null;
  return Number(m[3]);
}

/** ระดับเลขสูงสุดที่เคยออกของเดือน — Script Property ไม่ลดลงแม้กู้ไฟล์สำรองเก่า/ล้างข้อมูลตอนจับคู่ใหม่ (แยกตามคำนำหน้า) */
function billDocHwKey_(prefix, month) { return 'BILL_' + prefix + '_HW_' + String(month).replace('-', ''); }
function billDocHwGet_(prefix, month) {
  return Math.max(0, Math.floor(Number(PropertiesService.getScriptProperties().getProperty(billDocHwKey_(prefix, month))) || 0));
}
function billDocHwSet_(prefix, month, seq) {
  if (seq > billDocHwGet_(prefix, month)) PropertiesService.getScriptProperties().setProperty(billDocHwKey_(prefix, month), String(seq));
}
function billRcHwKey_(month) { return billDocHwKey_('RC', month); }
function billRcHwGet_(month) { return billDocHwGet_('RC', month); }
function billRcHwSet_(month, seq) { billDocHwSet_('RC', month, seq); }

/**
 * เลขถัดไปของคำนำหน้า prefix (RC/RI/RD) = มากสุดของ (ทุกแถวของเดือนที่มี docNo รวมที่ยกเลิก,
 * เลขที่นำเข้าจาก Horga คำนำหน้าเดียวกัน, ค่าตั้ง bill_<p>_horga_last ถ้าเป็นเดือนเดียวกัน, high-water) + 1
 * rows = แถวของตารางที่ออกเลขนั้น (RC → BillPayments · RI/RD → MoveInReceipts) · ไม่ส่ง = อ่านเอง
 */
function billDocNextNo_(prefix, month, rows) {
  var max = 0;
  (rows || readRows_(prefix === 'RC' ? SHEETS.BILL_PAYMENTS : SHEETS.MOVEIN_RECEIPTS)).forEach(function (r) {
    var n = billDocSeqOf_(prefix, r.docNo, month);
    if (n !== null && n > max) max = n;
  });
  var hMax = horgaMaxSeq_('receipts', month, prefix);   // เลขที่นำเข้าจาก Horga (เฟส 1f)
  if (hMax > max) max = hMax;
  var seed = billDocSeqOf_(prefix, billBuildingValues_()['bill_' + prefix.toLowerCase() + '_horga_last'], month);
  if (seed !== null && seed > max) max = seed;
  var hw = billDocHwGet_(prefix, month);
  if (hw > max) max = hw;
  if (max + 1 > BILL_RC_SEQ_MAX) throw new Error('เลขที่เอกสาร ' + prefix + ' ของเดือน ' + month + ' เต็มแล้ว (เกิน ' + BILL_RC_SEQ_MAX + ')');
  var p = month.split('-'), seq = String(max + 1);
  while (seq.length < 6) seq = '0' + seq;
  return prefix + p[0] + p[1] + seq;
}

/** เลขใบเสร็จ RC ถัดไป (ใช้ billDocNextNo_) */
function billRcNextNo_(month, rows) { return billDocNextNo_('RC', month, rows); }

/** ขยับระดับเลขสูงสุดหลังเขียนแถวสำเร็จ (ผู้เรียกส่ง { prefix, docNo, month }) · เลขอยู่ในแถวแล้ว จึงไม่ให้ความผิดพลาดตรงนี้ทำให้ล้ม */
function billDocHwCommit_(prefix, done) {
  try { billDocHwSet_(prefix, done.month, billDocSeqOf_(prefix, done.docNo, done.month)); } catch (e) { console.error('billDocHw commit -> ' + e); }
}

/* ------------------------------------------------------------------ */
/*  คำนวณสด: ยอดชำระของบิล · บิลค้าง · เครดิต                              */
/* ------------------------------------------------------------------ */

function billPayAllocs_(row) {
  var list = billInvParse_(row.allocations, []);
  return Array.isArray(list) ? list : [];
}

/** { รหัสบิล: สตางค์ที่ชำระแล้ว } จากแถว "ยืนยันแล้ว" */
function billPayPaidMap_(payRows) {
  var map = {};
  payRows.forEach(function (r) {
    if (r.status !== 'ยืนยันแล้ว') return;
    billPayAllocs_(r).forEach(function (a) { map[a.invId] = (map[a.invId] || 0) + Math.round(billNum_(a.satang)); });
  });
  return map;
}

/** ข้อความเตือนเมื่อห้องเปลี่ยนผู้เช่า (ยอดค้าง/เครดิต/ค่าปรับผูกกับผู้เช่า ไม่ใช่ห้อง) */
var BILL_TENANT_CHANGED_WARN = 'ห้องนี้เปลี่ยนผู้เช่า — ยอดค้าง/เครดิตของผู้เช่าเดิมไม่ถูกนำมาคิด';

function billTenantNorm_(t) { return String(t === null || t === undefined ? '' : t).replace(/\s+/g, ' ').trim(); }

/** ผู้เช่าคนเดียวกัน (ตัดช่องว่างซ้ำ) · ฝั่งใดว่าง = ไม่รู้ผู้เช่า นับเป็นคนเดียวกัน (ไม่ซ่อนยอดค้าง) */
function billTenantSame_(a, b) {
  var x = billTenantNorm_(a), y = billTenantNorm_(b);
  return !x || !y || x === y;
}

/**
 * "ฝ่าย" (ผู้เช่า) ที่ใช้เทียบ = { name, tenancyId } · รับข้อความล้วน (= ชื่ออย่างเดียว แบบเดิม) หรือ object
 * บิล: { name: tenant, tenancyId } · ใบเสร็จ: { name: payer, tenancyId: payerTenancyId }
 */
function billPartyOf_(x) {
  if (x && typeof x === 'object') return { name: x.name === null || x.name === undefined ? '' : String(x.name), tenancyId: x.tenancyId ? String(x.tenancyId) : '' };
  return { name: x === null || x === undefined ? '' : String(x), tenancyId: '' };
}
function billPartyInv_(r) { return billPartyOf_({ name: r.tenant, tenancyId: r.tenancyId }); }
function billPartyPay_(r) { return billPartyOf_({ name: r.payer, tenancyId: r.payerTenancyId }); }

/**
 * ฝ่ายเดียวกันหรือไม่ — มีรหัสการเข้าพัก (tenancyId) ทั้งสองฝั่ง → เทียบรหัส · ไม่งั้น (ข้อมูลเดิมที่ยังไม่ผูก) เทียบชื่อแบบเดิม (billTenantSame_)
 */
function billSameParty_(a, b) {
  a = billPartyOf_(a); b = billPartyOf_(b);
  if (a.tenancyId && b.tenancyId) return a.tenancyId === b.tenancyId || transferChainSame_(a.tenancyId, b.tenancyId);     // ย้ายห้องต่อกัน (เฟส 2f) = ฝ่ายเดียวกัน
  return billTenantSame_(a.name, b.name);
}

/**
 * แถวบิล/ใบเสร็จนับเป็นของ "ห้อง room" หรือไม่ — ห้องเดียวกัน หรือ (เมื่อระบุฝ่าย tenant) เป็นของการเข้าพักก่อนหน้าในสายย้ายห้องเดียวกันของฝ่ายนั้น
 * (ย้ายห้องแล้วบิล/เครดิตห้องเดิมจ่ายจากห้องใหม่ได้ · ห้องเดิมไม่เห็นของห้องใหม่)
 */
function billPayRoomOk_(rowRoom, room, rowParty, tenant, both) {
  if (String(rowRoom) === String(room)) return true;
  if (tenant === undefined) return false;
  var t = billPartyOf_(tenant);
  if (!(t.tenancyId && rowParty && rowParty.tenancyId)) return false;
  return both ? transferChainSame_(rowParty.tenancyId, t.tenancyId) : transferChainAncestor_(rowParty.tenancyId, t.tenancyId);       // both = เครดิต (ใช้ไปแล้วที่ห้องไหนก็หักออกทั้งสายกันใช้ซ้ำ)
}

/**
 * บิลที่ออกแล้วของห้อง ยังเหลือยอด เรียงเดือนเก่าสุดก่อน (เดือนเท่ากันเรียง issuedAt) → [{inv, paid, remaining}]
 * tenant (ชื่อ หรือ ฝ่าย {name, tenancyId}) ระบุ → นับเฉพาะบิลที่ผู้เช่าตอนออกบิลเป็นคนเดียวกัน · otherOnly → กลับกัน (เฉพาะบิลของผู้เช่าคนอื่น) · ไม่ระบุ = ทั้งห้อง
 */
function billPayOpenInvoices_(room, invRows, payRows, tenant, otherOnly) {
  var paid = billPayPaidMap_(payRows), out = [];
  invRows.forEach(function (r) {
    if (r.status !== 'ออกแล้ว' || !billPayRoomOk_(r.room, room, billPartyInv_(r), tenant)) return;
    if (tenant !== undefined && billSameParty_(billPartyInv_(r), tenant) === !!otherOnly) return;
    var p = paid[r.id] || 0, remaining = Math.round(billNum_(r.total)) - p;
    if (remaining > 0) out.push({ inv: r, paid: p, remaining: remaining });
  });
  out.sort(function (a, b) {
    var m = String(a.inv.month).localeCompare(String(b.inv.month));
    return m || String(a.inv.issuedAt).localeCompare(String(b.inv.issuedAt)) || String(a.inv.id).localeCompare(String(b.inv.id));
  });
  return out;
}

/**
 * เครดิตของห้อง = Σ creditAdded (ยืนยันแล้ว) − Σ บรรทัด "เครดิตยกมา" (key 'credit') ในบิลที่ออกแล้วไม่ยกเลิก
 * tenant ระบุ → นับเฉพาะใบเสร็จที่ผู้จ่าย (payer) และบิลที่ผู้เช่าเป็นคนเดียวกัน · otherOnly → เฉพาะของผู้เช่าคนอื่น · ไม่ระบุ = ทั้งห้อง
 */
function billPayCredit_(room, invRows, payRows, exceptPayId, tenant, otherOnly) {
  var added = 0, used = 0;
  var pick = function (who) { return tenant === undefined || billSameParty_(who, tenant) !== !!otherOnly; };
  payRows.forEach(function (r) {
    if (r.status === 'ยืนยันแล้ว' && billPayRoomOk_(r.room, room, billPartyPay_(r), tenant, true) && r.id !== exceptPayId && pick(billPartyPay_(r))) added += Math.round(billNum_(r.creditAdded));
  });
  invRows.forEach(function (r) {
    if (r.status !== 'ออกแล้ว' || !billPayRoomOk_(r.room, room, billPartyInv_(r), tenant, true) || !pick(billPartyInv_(r))) return;
    var lines = billInvParse_(r.lines, []);
    if (!Array.isArray(lines)) return;
    lines.forEach(function (l) { if (l && l.key === BILL_CREDIT_LINE_KEY) used += -Math.round(billNum_(l.satang)); });
  });
  return added - used;      // ค่าดิบ (ติดลบได้ = ข้อมูลผิดปกติ) · ตอนแสดงใช้ max(0, …)
}

/**
 * ตัวเลือก "ชำระในนาม" ของห้อง (ฝ่าย = ชื่อ + การเข้าพัก) = ผู้เช่าปัจจุบัน + ผู้เช่าบนบิลที่ยังค้างอยู่ + ผู้ที่มีเครดิตเหลือ · ตัวแรก = ผู้เช่าปัจจุบัน (ถ้ามีชื่อ)
 * ผู้เช่าเดิมย้ายออกแล้วมาจ่ายค้าง / เจ้าของแก้การสะกดชื่อ → เลือกฝ่ายเดิมเพื่อตัดบิลเดิมได้ · การเข้าพักคนละรอบของคนชื่อเดียวกันแยกเป็นคนละตัวเลือก
 * @return {Array<{name:string, tenancyId:string}>}  name = ตัดช่องว่างซ้ำแล้ว
 */
function billPayerChoices_(room, current, invRows, payRows) {
  var seenName = {}, seenId = {}, out = [];
  var add = function (party) {
    party = billPartyOf_(party);
    var k = billTenantNorm_(party.name);
    if (!k) return;
    if (party.tenancyId) { if (seenId[party.tenancyId]) return; seenId[party.tenancyId] = true; }
    else if (seenName[k]) return;                        // ข้อมูลเดิมที่ยังไม่ผูก ซ้ำชื่อกับที่มีอยู่แล้ว
    seenName[k] = true;
    out.push({ name: k, tenancyId: party.tenancyId });
  };
  add(current);
  var curId = billPartyOf_(current).tenancyId;
  var inChain = function (party) { return !!(curId && party.tenancyId && transferChainSame_(curId, party.tenancyId)); };      // การเข้าพักก่อน/หลังในสายย้ายห้องเดียวกัน = ฝ่ายปัจจุบัน ไม่แยกตัวเลือก
  billPayOpenInvoices_(room, invRows, payRows).forEach(function (o) { var pi = billPartyInv_(o.inv); if (!inChain(pi) && !(pi.tenancyId && transferChainHasDescendant_(pi.tenancyId))) add(pi); });      // การเข้าพักที่ย้ายห้องต่อไปแล้วจ่ายที่ห้องปลายทาง ไม่แยกเป็นตัวเลือกที่ห้องเดิม
  var cands = [];
  payRows.forEach(function (r) { if (r.status === 'ยืนยันแล้ว' && String(r.room) === String(room) && Math.round(billNum_(r.creditAdded)) > 0) cands.push(billPartyPay_(r)); });
  cands.forEach(function (party) {
    var k = billTenantNorm_(party.name);
    if (!k || (party.tenancyId ? seenId[party.tenancyId] : seenName[k]) || inChain(party) || (party.tenancyId && transferChainHasDescendant_(party.tenancyId))) return;
    if (billPayCredit_(room, invRows, payRows, '', party) > 0) add(party);
  });
  return out;
}

/** ชื่อที่เลือก "ชำระในนามผู้เช่า" ได้ของห้อง (ไม่ซ้ำกัน) — ใช้แสดง/เข้ากันกับหน้าจอเดิม */
function billPayerOptions_(room, current, invRows, payRows) {
  var seen = {}, out = [];
  billPayerChoices_(room, current, invRows, payRows).forEach(function (c) { if (!seen[c.name]) { seen[c.name] = true; out.push(c.name); } });
  return out;
}

/**
 * ตรวจ "ชำระในนาม": ไม่ระบุ = ผู้เช่าปัจจุบัน · ต้องอยู่ในตัวเลือกของห้อง (billPayerChoices_) → { payer, payerTenancyId }
 * ระบุ tenancyId = เลือกการเข้าพักนั้นโดยตรง · ระบุแต่ชื่อ = ผู้เช่าปัจจุบัน ถ้าไม่ใช่ เลือกตัวเลือกแรกที่ชื่อตรง
 */
function billPayResolvePayer_(room, current, requestedName, requestedTenancyId, invRows, payRows) {
  current = billPartyOf_(current);
  var req = billTenantNorm_(requestedName), reqId = String(requestedTenancyId === null || requestedTenancyId === undefined ? '' : requestedTenancyId).trim();
  if (!req && !reqId) return { payer: current.name, payerTenancyId: current.tenancyId };
  var fail = 'ชำระในนามผู้เช่า: ต้องเป็นผู้เช่าปัจจุบันของห้อง ' + room + ' หรือผู้เช่าที่ยังมีบิลค้าง/เครดิตในห้องนี้';
  if (reqId) {
    if (reqId === current.tenancyId || transferChainAncestor_(reqId, current.tenancyId)) return { payer: current.name, payerTenancyId: current.tenancyId };      // ชื่อของการเข้าพักก่อนหน้าในสายย้ายห้อง = ผู้เช่าปัจจุบัน
    var byId = billPayerChoices_(room, current, invRows, payRows).filter(function (c) { return c.tenancyId === reqId; })[0];
    if (!byId) throw new Error(fail);
    return { payer: byId.name, payerTenancyId: byId.tenancyId };
  }
  if (req === billTenantNorm_(current.name)) return { payer: current.name, payerTenancyId: current.tenancyId };
  var byName = billPayerChoices_(room, current, invRows, payRows).filter(function (c) { return c.name === req; })[0];
  if (!byName) throw new Error(fail);
  return { payer: byName.name, payerTenancyId: byName.tenancyId };
}

/** ตรวจ "ชำระในนาม" แบบเดิม: คืนเฉพาะชื่อที่เก็บ */
function billPayCheckPayer_(room, current, requested, invRows, payRows) {
  return billPayResolvePayer_(room, current, requested, '', invRows, payRows).payer;
}

/** ห้องนี้เปลี่ยนผู้เช่าหรือไม่ = ยังมีบิลค้าง/เครดิตของผู้เช่าคนอื่น (ไม่ถูกนำมาคิดให้ผู้เช่าปัจจุบัน) → { changed, otherInvoices, otherCredit } */
function billPayTenantChange_(room, tenant, invRows, payRows) {
  var others = billPayOpenInvoices_(room, invRows, payRows, tenant, true);
  var oc = Math.max(0, billPayCredit_(room, invRows, payRows, '', tenant, true));
  return { changed: others.length > 0 || oc > 0, otherInvoices: others, otherCredit: oc };
}

/** เลขใบเสร็จของการรับเงินที่ยืนยันแล้วและตัดบิลนี้อยู่ · ไม่มี → '' (ใช้ล็อกการยกเลิกบิล) */
function billPayLockOf_(invId, payRows) {
  var found = '';
  (payRows || readRows_(SHEETS.BILL_PAYMENTS)).forEach(function (r) {
    if (found || r.status !== 'ยืนยันแล้ว') return;
    if (billPayAllocs_(r).some(function (a) { return a.invId === invId && Math.round(billNum_(a.satang)) > 0; })) found = String(r.docNo);
  });
  return found;
}

/* ------------------------------------------------------------------ */
/*  ตรวจข้อมูลเข้า                                                       */
/* ------------------------------------------------------------------ */

function billPayCleanAmount_(v) {
  var s = typeof v === 'string' ? v.trim() : v;
  if (s === '' || s === null || s === undefined || typeof s === 'boolean') throw new Error('ยอดเงิน: กรุณาระบุ');
  var n = Number(s);
  if (!isFinite(n) || Math.floor(n) !== n) throw new Error('ยอดเงิน: ต้องเป็นจำนวนสตางค์ที่เป็นเลขเต็ม');
  if (n <= 0) throw new Error('ยอดเงิน: ต้องมากกว่า 0');
  if (n > BILL_INV_EXTRA_MAX_BAHT * 100) throw new Error('ยอดเงิน: สูงเกินไป (ไม่เกิน ' + BILL_INV_EXTRA_MAX_BAHT + ' บาท)');
  return n;
}

function billPayCleanSlips_(v) {
  var list = splitList_(v === null || v === undefined ? '' : v).map(function (s) { return String(s).trim(); }).filter(String);
  if (list.length > BILL_PAY_SLIPS_MAX) throw new Error('รูปสลิป: แนบได้ไม่เกิน ' + BILL_PAY_SLIPS_MAX + ' รูป');
  list.forEach(function (s) { if (s.length > 300) throw new Error('รูปสลิป: ข้อมูลยาวเกินไป'); });
  return list;
}

function billPayCleanRef_(v) {
  var s = String(v === null || v === undefined ? '' : v).trim();
  if (!s) return '';
  if (!BILL_PAY_REF_RE.test(s)) throw new Error('เลขอ้างอิงสลิป: ต้องเป็นตัวอักษรอังกฤษ/ตัวเลข 8–40 ตัว');
  return s;
}

/** สลิปเลขอ้างอิงนี้ถูกใช้ไปแล้วหรือยัง (BillPayments ที่ไม่ใช่ ปฏิเสธ/ยกเลิก + slipSeen_ ของรายรับ-รายจ่ายเดิม) → error บอกว่าซ้ำกับอะไร */
function billPaySlipCheck_(ref, exceptId, payRows) {
  if (!ref) return;
  var low = ref.toLowerCase();
  payRows.forEach(function (r) {
    if (r.id === exceptId || r.status === 'ปฏิเสธ' || r.status === 'ยกเลิก') return;
    if (String(r.slipRef || '').toLowerCase() === low) {
      throw new Error('สลิปนี้ถูกบันทึกไว้แล้ว (' + (r.docNo ? 'ใบเสร็จ ' + r.docNo : 'รายการรอตรวจ ' + r.id) + ' ห้อง ' + r.room + ') — บันทึกซ้ำไม่ได้');
    }
  });
  var seen = slipSeen_(ref);
  if (seen.length) throw new Error('สลิปนี้ซ้ำกับรายการเดิมใน "' + seen[0].label + '" (' + (seen[0].title || seen[0].id) + ') — บันทึกซ้ำไม่ได้');
}

/** ช่องทาง โอน ต้องมีบัญชีที่มีจริง · เงินสด → ไม่มีบัญชี (คืนรหัสบัญชีที่ใช้) */
function billPayCheckAccount_(channel, accountId) {
  if (channel !== 'โอน') return '';
  accountId = String(accountId || '').trim();
  if (!accountId) throw new Error('บัญชีที่รับเงิน: กรุณาเลือกบัญชีสำหรับการโอน');
  if (!findRow_(SHEETS.BILL_ACCOUNTS, accountId)) throw new Error('บัญชีที่รับเงิน: ไม่พบบัญชีนี้');
  return accountId;
}

function billPayPush_(row, entry) { return billInvPushHist_(row, entry); }

/* ------------------------------------------------------------------ */
/*  ตัดบิล + ออกเลข + ลงรายรับ (เรียกในคำสั่งเดียว)                           */
/* ------------------------------------------------------------------ */

/**
 * ทำให้แถวเป็น "ยืนยันแล้ว" — คืน obj ใหม่ (ยังไม่เขียนแถวชำระ) และเขียนแถว Finance แล้ว
 * ผู้เรียกต้องลบ Finance (obj.financeId) ถ้าเขียนแถวชำระไม่สำเร็จ
 */
function billPayConfirmObj_(row, payRows, invRows, nowIso, by, action, opts) {
  opts = opts || {};                  // opts.onlyInvId = ตัดเฉพาะบิลนี้ · opts.finChannel = ช่องทางในชีต Finance (หักเงินประกัน เฟส 2e)
  var month = String(row.payDate).slice(0, 7);
  var remainingAmt = Math.round(billNum_(row.amount)), allocs = [];
  billPayOpenInvoices_(row.room, invRows, payRows.filter(function (r) { return r.id !== row.id; }), billPartyPay_(row)).forEach(function (o) {   // ตัดเฉพาะบิลของผู้เช่าคนที่จ่าย
    if (remainingAmt <= 0) return;
    if (opts.onlyInvId && String(o.inv.id) !== String(opts.onlyInvId)) return;
    var take = Math.min(remainingAmt, o.remaining);
    allocs.push({ invId: o.inv.id, docNo: String(o.inv.docNo), month: String(o.inv.month), satang: take });
    remainingAmt -= take;
  });
  var docNo = billRcNextNo_(month, payRows);        // ยังไม่ขยับระดับเลขสูงสุด — ผู้เรียกเรียก billRcHwCommit_ หลังเขียนแถวสำเร็จ (พลาดแล้วเลขไม่ขาด)
  var channelFin = opts.finChannel || (row.channel === 'เงินสด' ? 'เงินสด' : 'โอน QR');
  var fin = saveFinance_({
    date: row.payDate, flow: 'รายรับ', kind: 'รายรับค่าเช่า', amount: Math.round(billNum_(row.amount)) / 100,
    billMonth: allocs.length ? allocs[0].month : '', channel: channelFin, slips: Array.isArray(row.slips) ? row.slips : splitList_(row.slips),
    note: docNo + ' ห้อง ' + row.room + (row.slipRef ? ' ref ' + row.slipRef : '')
  });
  return {
    obj: Object.assign({}, row, {
      status: 'ยืนยันแล้ว', docNo: docNo, allocations: JSON.stringify(allocs), creditAdded: remainingAmt, financeId: fin.id,
      confirmedBy: by, confirmedAt: nowIso, updatedAt: nowIso,
      history: billPayPush_(row, { at: nowIso, by: by, action: action, docNo: docNo, amount: row.amount })
    }),
    docNo: docNo, month: month
  };
}

/** ขยับระดับเลขสูงสุดหลังเขียนแถวใบเสร็จสำเร็จ · เลขอยู่ในแถวแล้ว (billRcNextNo_ อ่านจากแถวด้วย) จึงไม่ให้ความผิดพลาดตรงนี้ทำให้รับเงินล้ม */
function billRcHwCommit_(done) { billDocHwCommit_('RC', done); }

/* ------------------------------------------------------------------ */
/*  มุมมองที่ส่งให้หน้าเว็บ                                               */
/* ------------------------------------------------------------------ */

function billPayView_(r, canEdit) {
  var out = {};
  Object.keys(r).forEach(function (k) { if (k !== '_row') out[k] = r[k]; });
  out.allocations = billPayAllocs_(r);
  out.history = billInvParse_(r.history, []);
  out.slips = canEdit ? (Array.isArray(r.slips) ? r.slips : splitList_(r.slips)) : [];
  if (!canEdit) {
    out.slipRef = ''; out.payer = ''; out.note = ''; out.financeId = '';
    out.confirmedBy = ''; out.cancelledBy = ''; out.cancelReason = '';
    out.history = out.history.map(function (h) { var c = Object.assign({}, h); c.by = ''; return c; });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/*  คำสั่ง                                                               */
/* ------------------------------------------------------------------ */

/** p = { room, payDate, amount(สตางค์), channel, accountId?, slipRef?, slips?, note?, confirm, replacesDocNo?, by, role } */
function billPayRecord_(p) {
  requireBillHost_();
  p = p || {};
  var room = cleanRoom_(p.room, true);
  var roomRow = findRow_(SHEETS.ROOMS, room, 'room');
  if (!roomRow) throw new Error('ห้อง ' + room + ': ไม่พบห้องนี้ในทะเบียนห้อง');
  var amount = billPayCleanAmount_(p.amount);
  var payDate = cleanDate_(p.payDate, 'วันที่รับเงิน', true);
  if (payDate > todayIso_()) throw new Error('วันที่รับเงิน: เป็นวันในอนาคตไม่ได้');
  var channel = String(p.channel || '').trim();
  if (BILL_PAY_CHANNELS.indexOf(channel) < 0) throw new Error('ช่องทางรับเงิน: ต้องเป็น เงินสด หรือ โอน');
  var accountId = billPayCheckAccount_(channel, p.accountId);
  var slipRef = billPayCleanRef_(p.slipRef);
  var slips = billPayCleanSlips_(p.slips);
  var note = billCleanText_(p.note, 'หมายเหตุ', BILL_INV_NOTE_MAX, false);
  var payRows = readRows_(SHEETS.BILL_PAYMENTS);
  var payerRes = billPayResolvePayer_(room, billPartyCurrent_(room, roomRow, billCurrentParties_()), p.payer, p.payerTenancyId, readRows_(SHEETS.BILL_INVOICES), payRows);
  var replaces = String(p.replacesDocNo || '').trim();
  if (replaces) {
    var okRep = payRows.some(function (r) { return r.docNo === replaces && r.status === 'ยกเลิก' && String(r.room) === room; });
    if (!okRep) throw new Error('ออกแทนใบเลขที่ ' + replaces + ': ต้องเป็นใบเสร็จที่ยกเลิกแล้วของห้อง ' + room);
    var dupRep = payRows.filter(function (r) { return r.replacesDocNo === replaces && r.status !== 'ปฏิเสธ' && r.status !== 'ยกเลิก'; })[0];
    if (dupRep) throw new Error('ใบเลขที่ ' + replaces + ' มีใบที่ออกแทนอยู่แล้ว (' + (dupRep.docNo || 'รายการรอตรวจ ' + dupRep.id) + ')');
  }
  billPaySlipCheck_(slipRef, '', payRows);
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  var confirm = p.confirm === true || p.confirm === 'true';
  if (confirm && slipRef && channel === 'โอน' && !replaces) throw new Error('สลิปที่มีเลขอ้างอิงต้องบันทึกเป็น "รอตรวจ" ก่อน แล้วกดยืนยันที่แท็บรอตรวจ (ตรวจยอดในแอปธนาคาร)');
  var row = {
    id: uid_('BP'), status: 'รอตรวจ', docNo: '', room: room, payer: payerRes.payer, payerTenancyId: payerRes.payerTenancyId, payDate: payDate, amount: amount,
    channel: channel, accountId: accountId, slipRef: slipRef, slips: slips, allocations: '[]', creditAdded: 0,
    replacesDocNo: replaces, financeId: '', note: note, confirmedBy: '', confirmedAt: '', cancelReason: '', cancelledBy: '', cancelledAt: '',
    history: '[]', updatedAt: nowIso
  };
  var saved, docNo = '', month = '';
  if (!confirm) {
    row.history = billPayPush_(null, { at: nowIso, by: by, action: 'บันทึกรอตรวจ', amount: amount });
    saved = insertRow_(SHEETS.BILL_PAYMENTS, row);
    logActivity_('บันทึกรับเงินรอตรวจ', room, String(amount));
    return { payment: billPayView_(saved, true) };
  }
  var invRows = readRows_(SHEETS.BILL_INVOICES);
  var done = billPayConfirmObj_(row, payRows, invRows, nowIso, by, 'รับเงิน');
  try { saved = insertRow_(SHEETS.BILL_PAYMENTS, done.obj); } catch (e) {
    try { deleteFinance_(done.obj.financeId); } catch (e2) { console.error('billPay rollback -> ' + e2); }
    throw e;
  }
  billRcHwCommit_(done);
  docNo = done.docNo; month = done.month;
  try { logActivity_('รับเงิน', room, docNo + ' · ' + amount); } catch (e3) { console.error('billPay log -> ' + e3); }
  return { payment: billPayView_(saved, true) };
}

/** ยืนยันแถว "รอตรวจ" — ตัดบิล ออกเลข ลงรายรับ */
function billPayConfirm_(p) {
  requireBillHost_();
  p = p || {};
  var row = findRow_(SHEETS.BILL_PAYMENTS, p.id);
  if (!row) throw new Error('ไม่พบรายการรับเงินนี้');
  if (row.status !== 'รอตรวจ') throw new Error('ยืนยันได้เฉพาะรายการ "รอตรวจ" (รายการนี้' + row.status + 'แล้ว)');
  if (!findRow_(SHEETS.ROOMS, row.room, 'room')) throw new Error('ห้อง ' + row.room + ': ไม่พบห้องนี้ในทะเบียนห้อง');
  var payRows = readRows_(SHEETS.BILL_PAYMENTS), invRows = readRows_(SHEETS.BILL_INVOICES);
  billPaySlipCheck_(String(row.slipRef || ''), row.id, payRows);
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  var roomNow = findRow_(SHEETS.ROOMS, row.room, 'room');
  if ((p.payer !== undefined && p.payer !== null && billTenantNorm_(p.payer)) || (p.payerTenancyId !== undefined && p.payerTenancyId !== null && String(p.payerTenancyId).trim())) {
    var pr = billPayResolvePayer_(row.room, billPartyCurrent_(row.room, roomNow, billCurrentParties_()), p.payer, p.payerTenancyId, invRows, payRows);
    row = Object.assign({}, row, { payer: pr.payer, payerTenancyId: pr.payerTenancyId });
  }
  var done = billPayConfirmObj_(row, payRows, invRows, nowIso, by, 'ยืนยัน');
  var saved;
  try { saved = updateRow_(SHEETS.BILL_PAYMENTS, row._row, done.obj); } catch (e) {
    try { deleteFinance_(done.obj.financeId); } catch (e2) { console.error('billPay rollback -> ' + e2); }
    throw e;
  }
  billRcHwCommit_(done);
  try { logActivity_('ยืนยันรับเงิน', row.room, done.docNo + ' · ' + row.amount); } catch (e3) { console.error('billPay log -> ' + e3); }
  return { payment: billPayView_(saved, true) };
}

/** แก้รายการ "รอตรวจ": ห้อง ยอด วันที่ ช่องทาง บัญชี หมายเหตุ (ส่งเฉพาะช่องที่จะแก้) · ตรวจสลิปซ้ำใหม่โดยไม่นับตัวเอง */
function billPayEdit_(p) {
  requireBillHost_();
  p = p || {};
  var row = findRow_(SHEETS.BILL_PAYMENTS, p.id);
  if (!row) throw new Error('ไม่พบรายการรับเงินนี้');
  if (row.status !== 'รอตรวจ') throw new Error('แก้ได้เฉพาะรายการ "รอตรวจ" — ใบเสร็จที่ออกแล้วให้ยกเลิกแล้วบันทึกใหม่');
  var has = function (k) { return p[k] !== undefined && p[k] !== null; };
  var keys = ['room', 'amount', 'payDate', 'channel', 'accountId', 'note', 'payer', 'payerTenancyId'].filter(has);
  if (!keys.length) throw new Error('ไม่มีช่องที่จะแก้');
  var obj = Object.assign({}, row), changes = [];
  if (has('room')) {
    var room = cleanRoom_(p.room, true), roomRow = findRow_(SHEETS.ROOMS, room, 'room');
    if (!roomRow) throw new Error('ห้อง ' + room + ': ไม่พบห้องนี้ในทะเบียนห้อง');
    obj.room = room; obj.payer = String(roomRow.tenant || '');
  }
  if (has('payer') || has('room') || has('payerTenancyId')) {
    var rr2 = findRow_(SHEETS.ROOMS, obj.room, 'room');
    var pr2 = billPayResolvePayer_(obj.room, billPartyCurrent_(obj.room, rr2, billCurrentParties_()), has('payer') ? p.payer : '', has('payerTenancyId') ? p.payerTenancyId : '', readRows_(SHEETS.BILL_INVOICES), readRows_(SHEETS.BILL_PAYMENTS));
    obj.payer = pr2.payer; obj.payerTenancyId = pr2.payerTenancyId;
  }
  if (has('amount')) obj.amount = billPayCleanAmount_(p.amount);
  if (has('payDate')) {
    obj.payDate = cleanDate_(p.payDate, 'วันที่รับเงิน', true);
    if (obj.payDate > todayIso_()) throw new Error('วันที่รับเงิน: เป็นวันในอนาคตไม่ได้');
  }
  if (has('channel')) {
    obj.channel = String(p.channel || '').trim();
    if (BILL_PAY_CHANNELS.indexOf(obj.channel) < 0) throw new Error('ช่องทางรับเงิน: ต้องเป็น เงินสด หรือ โอน');
  }
  obj.accountId = billPayCheckAccount_(obj.channel, has('accountId') ? p.accountId : row.accountId);
  if (has('note')) obj.note = billCleanText_(p.note, 'หมายเหตุ', BILL_INV_NOTE_MAX, false);
  keys.forEach(function (k) { if (String(obj[k]) !== String(row[k])) changes.push(k); });
  billPaySlipCheck_(String(row.slipRef || ''), row.id, readRows_(SHEETS.BILL_PAYMENTS));
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  obj.updatedAt = nowIso;
  obj.history = billPayPush_(row, { at: nowIso, by: by, action: 'แก้รายการรอตรวจ', fields: changes.join(',') });
  var saved = updateRow_(SHEETS.BILL_PAYMENTS, row._row, obj);
  logActivity_('แก้รายการรับเงินรอตรวจ', obj.room, changes.join(','));
  return { payment: billPayView_(saved, true) };
}

function billPayReject_(p) {
  requireBillHost_();
  p = p || {};
  var row = findRow_(SHEETS.BILL_PAYMENTS, p.id);
  if (!row) throw new Error('ไม่พบรายการรับเงินนี้');
  var reason = billCleanText_(p.reason, 'เหตุผลที่ปฏิเสธ', 200, true);
  if (reason.length < 3) throw new Error('เหตุผลที่ปฏิเสธ: ต้องยาวอย่างน้อย 3 ตัวอักษร');
  if (row.status !== 'รอตรวจ') throw new Error('ปฏิเสธได้เฉพาะรายการ "รอตรวจ" — ใบเสร็จที่ออกแล้วให้ใช้ ยกเลิกใบเสร็จ');
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  var saved = updateRow_(SHEETS.BILL_PAYMENTS, row._row, Object.assign({}, row, {
    status: 'ปฏิเสธ', cancelReason: reason, cancelledBy: by, cancelledAt: nowIso, updatedAt: nowIso,
    history: billPayPush_(row, { at: nowIso, by: by, action: 'ปฏิเสธ', reason: reason })
  }));
  logActivity_('ปฏิเสธรายการรับเงิน', row.room, reason);
  return { payment: billPayView_(saved, true) };
}

/** ยกเลิกใบเสร็จที่ยืนยันแล้ว (ผู้ดูแลเท่านั้น — ADMIN_ONLY_ACTIONS) */
function billPayCancel_(p) {
  requireBillHost_();
  p = p || {};
  var row = findRow_(SHEETS.BILL_PAYMENTS, p.id);
  if (!row) throw new Error('ไม่พบรายการรับเงินนี้');
  var reason = billCleanText_(p.reason, 'เหตุผลที่ยกเลิก', 200, true);
  if (reason.length < 3) throw new Error('เหตุผลที่ยกเลิก: ต้องยาวอย่างน้อย 3 ตัวอักษร');
  if (row.status === 'ยกเลิก' || row.status === 'ปฏิเสธ') throw new Error('รายการนี้' + row.status + 'ไปแล้ว');
  if (row.status !== 'ยืนยันแล้ว') throw new Error('ยกเลิกได้เฉพาะใบเสร็จที่ยืนยันแล้ว (รายการรอตรวจให้ใช้ ปฏิเสธ)');
  var payRows = readRows_(SHEETS.BILL_PAYMENTS), invRows = readRows_(SHEETS.BILL_INVOICES);
  if (row.channel === MOVEOUT_DEDUCT_CHANNEL) {      // หักจากเงินประกัน (เฟส 2e): ถ้าออกใบย้ายออกแล้ว ยอดคืน/ยึดคิดจากยอดนี้ — ต้องยกเลิกใบย้ายออกก่อน
    var roHit = moveOutIssuedFor_(row.payerTenancyId);
    if (roHit) throw new Error('ยกเลิกไม่ได้: ใบย้ายออก ' + roHit.docNo + ' คิดยอดคืนเงินประกันจากรายการนี้แล้ว — ยกเลิกใบย้ายออกก่อน');
  }
  if (Math.round(billNum_(row.creditAdded)) > 0 && billPayCredit_(row.room, invRows, payRows, row.id, billPartyPay_(row)) < 0) {
    throw new Error('ยกเลิกไม่ได้: เครดิตจากใบเสร็จนี้ถูกนำไปหักในบิลของห้อง ' + row.room + ' แล้ว — ยกเลิกบิลที่ใช้เครดิตก่อน');
  }
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  var finRow = row.financeId ? findRow_(SHEETS.FINANCE, row.financeId) : null;
  if (finRow) deleteFinance_(row.financeId);          // ลบรายรับก่อน — พลาดตรงนี้ = ไม่แตะใบเสร็จ (error ถึงผู้เรียก)
  var saved;
  try {
    saved = updateRow_(SHEETS.BILL_PAYMENTS, row._row, Object.assign({}, row, {
      status: 'ยกเลิก', cancelReason: reason, cancelledBy: by, cancelledAt: nowIso, updatedAt: nowIso,
      history: billPayPush_(row, { at: nowIso, by: by, action: 'ยกเลิกใบเสร็จ', docNo: row.docNo, reason: reason })   // เลขคงอยู่ ไม่ลบแถว
    }));
  } catch (e) {
    if (finRow) {                                               // เขียนใบเสร็จไม่สำเร็จ → คืนรายรับที่ลบไป
      var back = Object.assign({}, finRow); delete back._row;
      try { insertRow_(SHEETS.FINANCE, back); } catch (e2) { console.error('billPay finance restore -> ' + e2); }
    }
    throw e;
  }
  logActivity_('ยกเลิกใบเสร็จ', row.room, row.docNo + ' · ' + reason);
  return { payment: billPayView_(saved, true) };
}

/** p = { month?: 'YYYY-MM' (เดือนของวันที่รับเงิน), room?, status?, role } */
function billPayList_(p) {
  requireBillHost_();
  p = p || {};
  var canEdit = roleRank_(p.role) >= roleRank_(ROLE.EDITOR);
  var month = String(p.month || '').trim(), room = String(p.room || '').trim(), status = String(p.status || '').trim();
  if (month && !BILL_MONTH_RE.test(month)) throw new Error('เดือน: ต้องเป็นรูปแบบ YYYY-MM');
  if (status && BILL_PAY_STATUSES.indexOf(status) < 0) throw new Error('สถานะ: ไม่ถูกต้อง');
  var rows = readRows_(SHEETS.BILL_PAYMENTS).filter(function (r) {
    return (!month || String(r.payDate).slice(0, 7) === month) && (!room || String(r.room) === room) && (!status || r.status === status);
  });
  rows.sort(function (a, b) { return String(b.payDate).localeCompare(String(a.payDate)) || String(b.updatedAt).localeCompare(String(a.updatedAt)); });
  return { payments: rows.map(function (r) { return billPayView_(r, canEdit); }) };
}

/** รายห้อง: บิลค้าง (เลข เดือน ยอด ชำระแล้ว คงเหลือ วันเลยกำหนด) + เครดิต + จำนวนรอตรวจ */
function billPayOutstanding_(p) {
  requireBillHost_();
  var invRows = readRows_(SHEETS.BILL_INVOICES), payRows = readRows_(SHEETS.BILL_PAYMENTS);
  var today = todayIso_(), t = today.split('-');
  var todayNum = billInvDayNum_(Number(t[0]), Number(t[1]), Number(t[2]));
  var pending = {};
  payRows.forEach(function (r) { if (r.status === 'รอตรวจ') pending[r.room] = (pending[r.room] || 0) + 1; });
  var vals = billBuildingValues_(), lateCfg = billInvLateCfg_(vals), billRooms = {};
  readRows_(SHEETS.BILL_ROOMS).forEach(function (r) { billRooms[String(r.room)] = r; });
  var parties = billCurrentParties_();
  var rooms = readRows_(SHEETS.ROOMS).map(function (rr) {
    var room = String(rr.room), outTotal = 0, lateTotal = 0;
    var lateMode = billInvLateMode_(billRooms[room], vals), tenantNow = billPartyCurrent_(room, rr, parties);
    var tch = billPayTenantChange_(room, tenantNow, invRows, payRows);
    // ย้ายห้องไปห้องอื่นแล้ว (เฟส 2f): ยอดค้าง/เครดิตของฝ่ายนี้ไปแสดงที่ห้องใหม่แทน — ไม่แสดงซ้ำสองห้อง (กันนับสองรอบ)
    var rolled = tenantNow.tenancyId ? transferChainActiveRoom_(tenantNow.tenancyId) : '';
    // บิล/ใบเสร็จเก่าที่ไม่มี tenancyId (ก่อนเฟส 2a) ไม่ตามไปห้องใหม่ → ยังแสดง/จ่ายได้ที่ห้องเดิม
    var legInv = rolled ? invRows.filter(function (r) { return !r.tenancyId; }) : invRows, legPay = rolled ? payRows.filter(function (r) { return !r.payerTenancyId; }) : payRows;
    var invoices = billPayOpenInvoices_(room, legInv, legPay, tenantNow).map(function (o) {
      var days = 0, d = String(o.inv.dueDate || '').split('-');
      if (d.length === 3) days = Math.max(0, todayNum - billInvDayNum_(Number(d[0]), Number(d[1]), Number(d[2])));
      outTotal += o.remaining;
      var lf = billInvLateFor_(o.inv, lateMode, lateCfg, payRows, today), est = lf ? lf.satang : 0;
      lateTotal += est;
      var fromRoom = String(o.inv.room) !== room ? { fromRoom: String(o.inv.room) } : {};      // บิลของห้องเดิมที่จ่ายจากห้องนี้ (ย้ายห้อง)
      return Object.assign(fromRoom, { lateFee: est, id: o.inv.id, docNo: o.inv.docNo, month: o.inv.month, total: Math.round(billNum_(o.inv.total)), paid: o.paid,
               remaining: o.remaining, dueDate: o.inv.dueDate || '', daysOverdue: days });
    });
    return {
      room: room, floor: rr.floor, roomStatus: rr.status, tenant: rr.tenant || '', invoices: invoices, outstanding: outTotal, lateFeeEst: lateTotal,
      credit: Math.max(0, billPayCredit_(room, legInv, legPay, '', tenantNow)), pending: pending[room] || 0, movedTo: rolled,
      tenancyId: tenantNow.tenancyId, tenancyTenant: tenantNow.tenancyId ? tenantNow.name : '',
      payerOptions: billPayerOptions_(room, tenantNow, invRows, payRows), payerChoices: billPayerChoices_(room, tenantNow, invRows, payRows), tenantChanged: tch.changed, tenantWarning: tch.changed ? BILL_TENANT_CHANGED_WARN : '',
      otherTenant: tch.otherInvoices.map(function (o) { return { docNo: o.inv.docNo, month: o.inv.month, remaining: o.remaining }; }), otherCredit: tch.otherCredit,
      overdue: invoices.some(function (i) { return i.daysOverdue > 0; })
    };
  });
  return { today: today, rooms: rooms, financeDrift: billPayFinanceDriftCalc_(payRows, readRows_(SHEETS.FINANCE), billMoveInRows_(), billBookingRows_()).map(function (d) { return d.docNo; }) };
}

/* ------------------------------------------------------------------ */
/*  จับคู่สลิป (ขั้น 2) — ฝั่งเซิร์ฟเวอร์ตัดสินทั้งหมด หน้าจอแค่แสดงผล            */
/* ------------------------------------------------------------------ */

/** วันที่ ISO → เลขวันต่อเนื่อง (ผิดรูปแบบ → null) */
function billPayDayNum_(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? billInvDayNum_(Number(m[1]), Number(m[2]), Number(m[3])) : null;
}

/**
 * บิลที่ออกแล้วและคงเหลือ == ยอดโอน (สตางค์ตรงเป๊ะ) · บัญชีของห้อง == บัญชีที่รับ (ถ้าระบุ) · payDate อยู่ในช่วง วันออกบิล−7 ถึง ครบกำหนด+60
 * p = { amount (สตางค์), payDate, accountId? } → { matches: [...เรียงตามความตรง], auto: ใบเดียวที่ตรง | null }
 */
function billPayMatch_(p) {
  requireBillHost_();
  p = p || {};
  var amount = billPayCleanAmount_(p.amount);
  var payDate = cleanDate_(p.payDate, 'วันที่รับเงิน', true);
  var accountId = String(p.accountId || '').trim();
  if (accountId && !findRow_(SHEETS.BILL_ACCOUNTS, accountId)) throw new Error('บัญชีที่รับเงิน: ไม่พบบัญชีนี้');
  var pay = billPayDayNum_(payDate);
  var invRows = readRows_(SHEETS.BILL_INVOICES), payRows = readRows_(SHEETS.BILL_PAYMENTS);
  var accounts = readRows_(SHEETS.BILL_ACCOUNTS), cfg = {};
  readRows_(SHEETS.BILL_ROOMS).forEach(function (r) { cfg[String(r.room)] = r; });
  var tenants = {}, parties = billCurrentParties_();
  readRows_(SHEETS.ROOMS).forEach(function (r) { tenants[String(r.room)] = billPartyCurrent_(r.room, r, parties); });
  var paid = billPayPaidMap_(payRows), out = [];
  invRows.forEach(function (inv) {
    if (inv.status !== 'ออกแล้ว') return;
    var remaining = Math.round(billNum_(inv.total)) - (paid[inv.id] || 0);
    if (remaining !== amount) return;
    var from = billPayDayNum_(inv.issueDate), to = billPayDayNum_(inv.dueDate);
    if (from === null || to === null || pay < from - 7 || pay > to + 60) return;
    var room = String(inv.room);
    var payRoom = room, payParty = tenants[room];
    // ผู้เช่าที่ย้ายห้อง (เฟส 2f): บิลห้องเดิมจ่ายจากห้องปัจจุบันของสายนั้น → เสนอในนามห้องนั้น
    var movedRoom = inv.tenancyId ? transferChainActiveRoom_(inv.tenancyId) : '';
    if (movedRoom && tenants[movedRoom] && billSameParty_(billPartyInv_(inv), tenants[movedRoom])) { payRoom = movedRoom; payParty = tenants[movedRoom]; }
    else if (!billSameParty_(billPartyInv_(inv), payParty)) return;       // บิลของผู้เช่าเดิม — ใบเสร็จของผู้เช่าปัจจุบันจะไม่ตัดบิลนี้ จึงไม่เสนอให้จับคู่
    var acc = billDocPickAccount_(accounts, cfg[payRoom] ? cfg[payRoom].accountId : '');
    var accId = acc ? String(acc.id) : '';
    if (accountId && accId !== accountId) return;
    out.push({
      room: payRoom, invRoom: room, tenant: (payParty && payParty.name) || '', invId: inv.id, docNo: inv.docNo, month: inv.month, remaining: remaining,
      issueDate: inv.issueDate, dueDate: inv.dueDate, roomAccountId: accId, accountMatch: accountId ? true : null,
      gap: Math.abs(pay - to)
    });
  });
  out.sort(function (a, b) { return a.gap - b.gap || String(a.room).localeCompare(String(b.room), 'th', { numeric: true }) || String(a.month).localeCompare(String(b.month)); });
  return { matches: out, auto: out.length === 1 ? out[0] : null };
}

/**
 * รายรับที่ผูกกับใบเสร็จ (BillPayments.financeId ของใบที่ไม่ยกเลิก) แก้/ลบจากหน้ารายรับ-รายจ่ายไม่ได้ — ยกเลิกที่หน้ารับเงิน
 * ใช้เฉพาะคำสั่ง API บน Cloudflare (ทางซิงก์ไม่ผ่านที่นี่ เพื่อไม่ให้ซิงก์ค้าง)
 */
function billPayFinanceGuard_(financeId) {
  if (!financeId || !onCloudflare_()) return;
  var hit = null;
  readRows_(SHEETS.BILL_PAYMENTS).concat(billMoveInRows_()).forEach(function (r) {
    if (r.status !== 'ยกเลิก' && String(r.financeId) === String(financeId) && r.docNo) hit = r;
  });
  if (hit) throw new Error('รายการนี้ผูกกับใบเสร็จ ' + hit.docNo + ' — ยกเลิกที่หน้าจ่ายบิล');
  billMoveInRows_().forEach(function (r) {
    if (r.kind === 'RO' && r.status !== 'ยกเลิก' && r.docNo && moveOutFinanceIds_(r).indexOf(String(financeId)) >= 0) throw new Error('รายการนี้ผูกกับใบย้ายออก ' + r.docNo + ' — ยกเลิกที่หน้าย้ายออก');
  });
  billBookingForfeitRows_().forEach(function (b) {
    if (String(b.forfeitFinanceId) === String(financeId)) throw new Error('รายการนี้คือค่าจองที่ยึดจากการยกเลิกการจองห้อง ' + b.room + ' — แก้/ลบที่หน้าจองห้องไม่ได้ (บันทึกตามการยกเลิกการจอง)');
  });
}

/**
 * ใบเสร็จที่ยืนยันแล้วแต่แถวรายรับ (Finance) หาย หรือยอด/วันที่ไม่ตรงกับใบเสร็จ — เกิดได้เมื่อ Apps Script รุ่นเก่าซิงก์การแก้/ลบแถวมาทับ
 * (ซิงก์ไม่ผ่าน billPayFinanceGuard_ จึงไม่ปฏิเสธ แต่เตือนให้ตรวจ) → [{ docNo, payDate, issue: 'missing'|'changed' }] · ฟังก์ชันบริสุทธิ์
 */
function billPayFinanceDriftCalc_(payRows, finRows, moveIns, bookings) {
  var fin = {}, out = [];
  finRows.forEach(function (f) { fin[String(f.id)] = f; });
  // ใบแรกเข้า RI (เฟส 2c) ตรวจแบบเดียวกัน: ออกแล้ว + มีรหัสรายรับ · ยอดอยู่ที่ amountSatang
  (moveIns || []).forEach(function (m) {            // RI ที่ออกแล้วแต่ไม่มีรหัสรายรับเลย = ผิดปกติ (ต่างจาก RC เก่าที่ไม่เคยมีรหัส) → เตือน ไม่ข้าม
    if (m.kind === 'RI' && m.status === 'ออกแล้ว' && m.docNo && !m.financeId) out.push({ docNo: String(m.docNo), payDate: String(m.payDate).slice(0, 10), issue: 'missing' });
  });
  // ค่าจองที่ยึด (เฟส 2d): แถวรายรับต้องมีและตรงยอด/วันที่ยกเลิก · ใช้เลขที่ใบ RB ที่ยึดเป็นป้ายเตือน
  var rbNo = {};
  (moveIns || []).forEach(function (m) { if (m.kind === 'RB' && m.docNo) rbNo[String(m.bookingId)] = String(m.docNo); });
  (moveIns || []).forEach(function (m) {             // ใบย้ายออก RO (เฟส 2e): แถวรายรับทุกแถวใน meta.financeIds ต้องยังอยู่
    if (m.kind !== 'RO' || m.status !== 'ออกแล้ว' || !m.docNo) return;
    var ids = [], mm = {};
    try { mm = billInvParse_(m.meta, {}) || {}; ids = mm.financeIds || []; } catch (e) { ids = []; }
    var pd = String(m.payDate).slice(0, 10);
    if (ids.some(function (id) { return !fin[String(id)]; })) { out.push({ docNo: String(m.docNo), payDate: pd, issue: 'missing' }); return; }
    // ยอด/วันที่ของแถวรายรับต้องตรงกับ meta ของใบ (เรียงตามที่เขียน: หักเงินประกัน · ส่วนที่เกิน (ถ้าได้รับแล้ว) · ยึด)
    var want = [];
    if (Math.round(billNum_(mm.fromDepositSatang)) > 0) want.push(Math.round(billNum_(mm.fromDepositSatang)));
    if (Math.round(billNum_(mm.extraDueSatang)) > 0 && mm.extraPaid) want.push(Math.round(billNum_(mm.extraDueSatang)));
    if (Math.round(billNum_(mm.forfeitSatang)) > 0) want.push(Math.round(billNum_(mm.forfeitSatang)));
    var bad = want.length !== ids.length;
    ids.forEach(function (id, i) { var f = fin[String(id)]; if (!bad && (bahtToSatang_(f.amount) !== want[i] || String(f.date || '').slice(0, 10) !== pd)) bad = true; });
    if (bad) out.push({ docNo: String(m.docNo), payDate: pd, issue: 'changed' });
  });
  var forfeits = (bookings || []).filter(function (b) { return b.forfeitFinanceId; }).map(function (b) {
    return { status: 'ยืนยันแล้ว', docNo: rbNo[String(b.id)] || ('ยึดค่าจองห้อง ' + b.room), financeId: b.forfeitFinanceId, payDate: fin[String(b.forfeitFinanceId)] ? String(fin[String(b.forfeitFinanceId)].date || '').slice(0, 10) : String(b.cancelledAt || '').slice(0, 10), amount: b.forfeitSatang };
  });
  var all = forfeits.concat(payRows).concat((moveIns || []).filter(function (m) { return m.status === 'ออกแล้ว' && m.financeId; }).map(function (m) {
    return { status: 'ยืนยันแล้ว', docNo: m.docNo, financeId: m.financeId, payDate: m.payDate, amount: m.kind === 'RI' ? moveInRowGross_(m) : m.amountSatang };   // รายรับของ RI = ยอดก่อนหักค่าจอง
  }));
  all.forEach(function (r) {
    if (r.status !== 'ยืนยันแล้ว' || !r.docNo || !r.financeId) return;
    var f = fin[String(r.financeId)];
    if (!f) { out.push({ docNo: String(r.docNo), payDate: String(r.payDate).slice(0, 10), issue: 'missing' }); return; }
    if (bahtToSatang_(f.amount) !== Math.round(billNum_(r.amount)) || String(f.date || '').slice(0, 10) !== String(r.payDate).slice(0, 10)) {
      out.push({ docNo: String(r.docNo), payDate: String(r.payDate).slice(0, 10), issue: 'changed' });
    }
  });
  out.sort(function (a, b) { return a.docNo < b.docNo ? -1 : a.docNo > b.docNo ? 1 : 0; });
  return out;
}

/** ข้อความเตือนจากผลของ billPayFinanceDriftCalc_ (ว่าง = ไม่มีความผิดปกติ) */
function billPayFinanceDriftText_(list) {
  if (!list.length) return '';
  var nos = list.map(function (d) { return d.docNo + (d.issue === 'missing' ? ' (แถวรายรับหาย)' : ' (ยอด/วันที่ไม่ตรง)'); }).join(', ');
  return 'รายรับของใบเสร็จต่อไปนี้ถูกแก้หรือลบนอกหน้าจ่ายบิล (อาจมาจาก Apps Script รุ่นเก่า): ' + nos + ' — ตรวจที่หน้ารายรับ-รายจ่าย ยอดรายงานเงินสดอาจคลาดเคลื่อน';
}

/** รหัสรายรับ (Finance) ที่ผูกกับใบเสร็จ → เลขใบเสร็จ · ใช้แสดงป้าย RC ในหน้ารายรับ-รายจ่าย */
function billPayFinanceLinks_() {
  var out = {};
  if (!onCloudflare_()) return out;
  readRows_(SHEETS.BILL_PAYMENTS).concat(billMoveInRows_()).forEach(function (r) { if (r.status !== 'ยกเลิก' && r.financeId && r.docNo) out[String(r.financeId)] = String(r.docNo); });
  billBookingForfeitRows_().forEach(function (b) { out[String(b.forfeitFinanceId)] = 'ยึดค่าจอง'; });
  billMoveInRows_().forEach(function (r) { if (r.kind === 'RO' && r.status !== 'ยกเลิก' && r.docNo) moveOutFinanceIds_(r).forEach(function (id) { out[id] = String(r.docNo); }); });
  return out;
}

/** แถวการจองทั้งหมด — ไม่ใช่ Cloudflare/ยังไม่มีตาราง = ว่าง */
function billBookingRows_() {
  if (!onCloudflare_() || hostSheets_().indexOf(SHEETS.BOOKINGS) < 0) return [];
  return readRows_(SHEETS.BOOKINGS);
}

/** แถวใบแรกเข้า RI/RD (เฟส 2c) — ไม่ใช่ Cloudflare/ยังไม่มีตาราง = ว่าง */
function billMoveInRows_() {
  if (!onCloudflare_() || hostSheets_().indexOf(SHEETS.MOVEIN_RECEIPTS) < 0) return [];
  return readRows_(SHEETS.MOVEIN_RECEIPTS);
}

/** เลข RC ที่ถูกอ้างในหมายเหตุรายรับ (Finance) แต่ไม่มีใบรับเงินเลขนั้นอยู่ — ใช้เตือนหลังกู้คืนข้อมูล */
function billRestoreOrphanRcs_() {
  if (!onCloudflare_() || hostSheets_().indexOf(SHEETS.BILL_PAYMENTS) < 0) return [];
  var have = {}, out = [];
  readRows_(SHEETS.BILL_PAYMENTS).concat(billMoveInRows_()).forEach(function (r) { if (r.docNo) have[String(r.docNo)] = true; });
  readRows_(SHEETS.FINANCE).forEach(function (f) {
    var m = /^(R[CI]\d{12})\b/.exec(String(f.note || ''));
    if (m && !have[m[1]]) out.push(m[1]);
  });
  return out;
}


/* ══════════════════════════════════════════════════════════════
   BillReport.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * BillReport.gs — รายงานสรุป (เฟส 1g) · อ่านอย่างเดียว ไม่เขียนข้อมูลใด ๆ
 *   billReport.invoices {month}   บิลค่าเช่ารายเดือนบิล
 *   billReport.utility  {month}   ค่าน้ำ-ค่าไฟที่เก็บ เทียบบิลการไฟฟ้า/ประปา 12 เดือนย้อนหลัง (month = เดือนใช้งานล่าสุด)
 *   billReport.cash     {month}   เงินสดรับ-จ่ายรายวัน (จากชีต Finance)
 *   billReport.tax      {year}    รายได้ตามวันที่รับเงิน แยกป้ายภาษี 12 เดือน + เกณฑ์ VAT (year = ค.ศ.)
 * เฉพาะผู้ดูแล (ADMIN_ONLY_ACTIONS) · เงินเป็นสตางค์จำนวนเต็มตลอด · แหล่งข้อมูลผ่าน billReportSources_ จุดเดียว (ประวัติ Horga ต่อที่นี่แล้ว)
 */

var BILL_RPT_CREDIT_GROUP = 'เครดิต/เงินรับล่วงหน้า';
var BILL_RPT_LATE_GROUP = 'ค่าปรับชำระล่าช้า';
var BILL_RPT_UNTAGGED = 'ไม่ระบุป้าย';
/** ใบเสร็จ RC ที่นำเข้าจาก Horga (เจ้าของยังรับเงินใน Horga ถึงราว มี.ค. 2570) — นับเข้าเกณฑ์ VAT · RD ไม่นับ · RI/RO/RB แสดงแยก (ไม่นับ) */
var BILL_RPT_HORGA_GROUP = 'ใบเสร็จจาก Horga';
/** ค่าเช่าห้องในใบเสร็จ Horga = ยกเว้น VAT เหมือนค่าห้องของระบบใหม่ → แสดงแยก ไม่นับเข้าเกณฑ์ VAT */
var BILL_RPT_HORGA_RENT_GROUP = 'ค่าเช่าจาก Horga (ยกเว้น VAT · ไม่นับ)';

/** แหล่งข้อมูลทั้งหมดของรายงาน (อ่านอย่างเดียว) — จุดเดียวที่เฟส 1f ต่อประวัติที่นำเข้าได้ */
function billReportSources_() {
  requireBillHost_();
  var invoices = readRows_(SHEETS.BILL_INVOICES);
  // ประวัติ Horga (เฟส 1f): แถวบิลรูปเดียวกัน source:'horga' · ห้อง+เดือนที่ระบบใหม่ออกบิลแล้วจะไม่ถูกนับซ้ำ (horgaReportInvoices_)
  invoices = invoices.concat(horgaReportInvoices_(invoices));
  return {
    invoices: invoices,
    payments: readRows_(SHEETS.BILL_PAYMENTS),
    utilities: readRows_(SHEETS.BILL_UTILITIES),
    services: readRows_(SHEETS.BILL_SERVICES),
    finance: readRows_(SHEETS.FINANCE),
    horgaReceipts: readRows_(SHEETS.HORGA_RECEIPTS),
    moveIns: readRows_(SHEETS.MOVEIN_RECEIPTS),
    bookings: readRows_(SHEETS.BOOKINGS),
    tenancies: readRows_(SHEETS.TENANCIES).filter(function (t) { return !tenancyVoid_(t); }),
    rooms: readRows_(SHEETS.ROOMS),
    building: billBuildingValues_()
  };
}

function billReportMonth_(m) {
  m = String(m || '').trim();
  if (!BILL_MONTH_RE.test(m)) throw new Error('เดือน: ต้องเป็นรูปแบบ YYYY-MM เช่น 2026-11');
  return m;
}
function billReportYear_(y) {
  y = String(y || '').trim();
  if (!/^\d{4}$/.test(y) || Number(y) < 2000 || Number(y) > 2200) throw new Error('ปี: ต้องเป็นปี ค.ศ. 4 หลัก เช่น 2026');
  return y;
}

/** ผู้ประกอบการสำหรับหัวรายงาน */
function billReportHead_(b) {
  return { name: b.bill_name || '', taxId: b.bill_tax_id || '', address: b.bill_address || '' };
}

/** บิลที่ "ออกแล้ว" เท่านั้น (ร่าง/ยกเลิกไม่นับ) */
function billReportIssued_(invRows) {
  return invRows.filter(function (r) { return r.status === 'ออกแล้ว'; });
}

/* ------------------------------------------------------------------ */
/*  ตัวช่วยแปลงบรรทัดบิล                                                 */
/* ------------------------------------------------------------------ */

function billReportServiceMap_(services) {
  var map = {};
  services.forEach(function (s) { map[String(s.id)] = s; });
  return map;
}

/** key ของบรรทัด svc-<id>-<i> → {service, partIndex} (id อาจมีขีด จึงจับจากท้าย) */
function billReportSvcOf_(key, svcMap) {
  var k = String(key || '');
  if (k.indexOf('svc-') !== 0) return null;
  var rest = k.slice(4), m = /^(.*)-(\d+)$/.exec(rest);
  if (m && svcMap[m[1]]) return { service: svcMap[m[1]], part: Number(m[2]) };
  if (svcMap[rest]) return { service: svcMap[rest], part: -1 };
  return { service: null, part: -1 };
}

var BILL_RPT_FIXED_LABELS = { rent: 'ค่าเช่าห้อง', furniture: 'ค่าเฟอร์นิเจอร์', elec: 'ค่าไฟฟ้า', water: 'ค่าน้ำประปา', late: BILL_RPT_LATE_GROUP };
var BILL_RPT_EXTRA_LABELS = { extra: 'ค่าใช้จ่ายเพิ่ม', discount: 'ส่วนลด (เพิ่มเอง)', carry: 'ยอดค้างยกมา' };

/** คอลัมน์ของแท็บบิลค่าเช่า: {key,label} จากบรรทัดบิล (ชื่อไม่ติดเลขห้อง/เดือน) */
function billReportColOf_(line, svcMap) {
  var key = String(line.key || ''), kind = String(line.kind || '');
  if (key === BILL_CREDIT_LINE_KEY || kind === 'credit') return { key: 'credit', label: 'เครดิตยกมา' };
  if (BILL_RPT_FIXED_LABELS[key]) return { key: key, label: BILL_RPT_FIXED_LABELS[key] };
  var sv = billReportSvcOf_(key, svcMap);
  if (sv) {
    var nm = sv.service ? String(sv.service.name || '') : String(line.label || key);
    var label = nm;
    if (sv.service && sv.part >= 0) {
      var parts = billInvParse_(sv.service.parts, []);
      if (Array.isArray(parts) && parts.length > 1 && parts[sv.part]) label = nm + ' · ' + parts[sv.part].name;
    } else if (!sv.service) label = String(line.label || key);
    return { key: key, label: label };
  }
  if (key.indexOf('extra-') === 0) return { key: 'extra:' + kind, label: BILL_RPT_EXTRA_LABELS[kind] || 'รายการเพิ่ม' };
  return { key: 'other:' + key, label: String(line.label || key) };
}

/* ------------------------------------------------------------------ */
/*  แท็บ 1: บิลค่าเช่า                                                    */
/* ------------------------------------------------------------------ */

/** ฟังก์ชันบริสุทธิ์ — srcInvoices/payments/services/rooms เป็นแถวดิบ */
function billReportInvoicesCalc_(month, invRows, payRows, services, rooms) {
  var svcMap = billReportServiceMap_(services), paid = billPayPaidMap_(payRows);
  var tenant = {};
  rooms.forEach(function (r) { tenant[String(r.room)] = r.tenant || ''; });
  var list = billReportIssued_(invRows).filter(function (r) { return String(r.month) === month; });
  list.sort(function (a, b) { return String(a.room).localeCompare(String(b.room), 'en', { numeric: true }); });
  var cols = [], colIdx = {};
  var rows = list.map(function (inv) {
    var lines = billInvParse_(inv.lines, []);
    if (!Array.isArray(lines)) lines = [];
    var cells = {}, sum = 0;
    lines.forEach(function (l) {
      if (!l) return;
      var c = billReportColOf_(l, svcMap), s = Math.round(billNum_(l.satang));
      if (!colIdx[c.key]) { colIdx[c.key] = c; cols.push(c); }
      cells[c.key] = (cells[c.key] || 0) + s; sum += s;
    });
    var total = Math.round(billNum_(inv.total)), adj = total - sum;
    if (adj !== 0) { if (!colIdx.round) { colIdx.round = { key: 'round', label: 'ปัดเศษ' }; cols.push(colIdx.round); } cells.round = adj; }
    var p = Math.min(paid[inv.id] || 0, Math.max(total, 0)), due = Math.max(0, total - (paid[inv.id] || 0));
    // บิล Horga ไม่มีรายการตัดเงินในระบบนี้ → จ่าย/ค้างตามสถานะที่แสดง (ชำระแล้ว/จ่ายแล้ว (นำเข้า) = จ่ายครบ · ค้าง (บิล Horga) = ค้างทั้งใบ)
    if (inv.source === 'horga') { p = inv.horgaSettled ? Math.max(total, 0) : 0; due = inv.horgaSettled ? 0 : Math.max(0, total); }
    var row = { room: String(inv.room), tenant: inv.tenant || tenant[String(inv.room)] || '', docNo: inv.docNo || '', cells: cells, total: total, paid: p, due: due };
    if (inv.source === 'horga') { row.source = 'horga'; row.status = inv.horgaStatus; }
    return row;
  });
  // เรียงคอลัมน์: ค่าห้อง เฟอร์ฯ ไฟ น้ำ → ค่าบริการ → เพิ่มเอง → ค่าปรับ เครดิต ปัดเศษ
  var rank = function (c) {
    var order = ['rent', 'furniture', 'elec', 'water'], i = order.indexOf(c.key);
    if (i >= 0) return i;
    if (c.key.indexOf('svc-') === 0) return 10;
    if (c.key.indexOf('extra:') === 0 || c.key.indexOf('other:') === 0) return 20;
    return { late: 30, credit: 31, round: 32 }[c.key] || 25;
  };
  cols = cols.map(function (c, i) { return { key: c.key, label: c.label, _i: i }; }).sort(function (a, b) { return rank(a) - rank(b) || a._i - b._i; })
    .map(function (c) { return { key: c.key, label: c.label }; });
  var totals = { cells: {}, total: 0, paid: 0, due: 0 };
  rows.forEach(function (r) {
    cols.forEach(function (c) { totals.cells[c.key] = (totals.cells[c.key] || 0) + (r.cells[c.key] || 0); });
    totals.total += r.total; totals.paid += r.paid; totals.due += r.due;
  });
  return { month: month, columns: cols, rows: rows, totals: totals, empty: rows.length === 0 };
}

function billReportInvoices_(p) {
  var month = billReportMonth_(p && p.month), s = billReportSources_();
  var out = billReportInvoicesCalc_(month, s.invoices, s.payments, s.services, s.rooms);
  out.head = billReportHead_(s.building);
  return out;
}

/* ------------------------------------------------------------------ */
/*  แท็บ 2: ค่าน้ำ-ค่าไฟ เทียบบิลจริง                                      */
/* ------------------------------------------------------------------ */

/**
 * ค่าไฟ/ค่าน้ำที่เก็บจากผู้เช่าสำหรับ "เดือนใช้งาน" u = บรรทัดในบิลเดือน u+1 (กติกาเดียวกับ billInvDraft_:
 * บิล X = ค่าไฟ/น้ำของเดือนใช้งาน X−1) · ค่าน้ำรวมรายการย่อยของค่าบริการที่ติด isWater เหมือน billWaterCheck_
 */
function billReportUtilityCalc_(lastUsage, invRows, utilRows, services) {
  var svcMap = billReportServiceMap_(services), byBill = {};
  billReportIssued_(invRows).forEach(function (inv) {
    var m = String(inv.month);
    (byBill[m] = byBill[m] || []).push(inv);
  });
  var months = [], i;
  for (i = 11; i >= 0; i--) months.push(billMonthAdd_(lastUsage, -i));
  var rows = months.map(function (u) {
    var acc = { elec: { units: 0, collected: 0, n: 0 }, water: { units: 0, collected: 0, n: 0 } };
    (byBill[billMonthAdd_(u, 1)] || []).forEach(function (inv) {
      var lines = billInvParse_(inv.lines, []);
      if (!Array.isArray(lines)) return;
      lines.forEach(function (l) {
        if (!l) return;
        var key = String(l.key || ''), side = key === 'elec' ? 'elec' : key === 'water' ? 'water' : '';
        if (side) {
          acc[side].collected += Math.round(billNum_(l.satang)); acc[side].n++;
          if (l.meter && l.meter.units !== null && l.meter.units !== undefined) acc[side].units += billNum_(l.meter.units);
          return;
        }
        var sv = billReportSvcOf_(key, svcMap);
        if (sv && sv.service && sv.part >= 0) {
          var parts = billInvParse_(sv.service.parts, []);
          if (Array.isArray(parts) && parts[sv.part] && parts[sv.part].isWater) { acc.water.collected += Math.round(billNum_(l.satang)); acc.water.n++; }
        }
      });
    });
    var row = { month: u };
    [['elec', 'ไฟ'], ['water', 'น้ำ']].forEach(function (pair) {
      var side = pair[0], kind = pair[1], bill = null, billUnits = null;
      utilRows.forEach(function (x) {
        if (String(x.month) !== u || x.kind !== kind) return;
        bill = (bill === null ? 0 : bill) + bahtToSatang_(x.total);
        billUnits = (billUnits === null ? 0 : billUnits) + billNum_(x.units);
      });
      var a = acc[side], state;
      if (bill === null) state = a.n ? 'nobill' : 'none';
      else state = a.collected > bill ? 'over' : 'ok';
      row[side] = { units: Math.round(a.units * 100) / 100, collected: a.collected, bill: bill, billUnits: billUnits, diff: bill === null ? null : bill - a.collected, state: state };
    });
    return row;
  });
  return { lastUsage: lastUsage, months: rows };
}

function billReportUtility_(p) {
  var month = billReportMonth_(p && p.month), s = billReportSources_();
  var out = billReportUtilityCalc_(month, s.invoices, s.utilities, s.services);
  out.head = billReportHead_(s.building);
  return out;
}

/* ------------------------------------------------------------------ */
/*  แท็บ 3: เงินสดรับ-จ่ายรายวัน                                           */
/* ------------------------------------------------------------------ */

/**
 * แหล่ง = ชีต Finance อย่างเดียว (ใบเสร็จ 1e ลงชีตนี้อยู่แล้ว — ไม่อ่าน BillPayments มานับซ้ำ)
 * ยกเลิกใบเสร็จ = ลบแถว Finance (billPayCancel_) · กันตกค้างอีกชั้น: ข้ามแถวที่รหัสตรงกับ financeId ของใบที่ยกเลิก
 * (ใบที่ไม่มี financeId ใช้เลข RC ต้นหมายเหตุ + ต้องเป็นรายรับค่าเช่า) · รายรับที่พิมพ์เองและหมายเหตุขึ้นต้นเลข RC ไม่ถูกข้าม
 */
function billReportCashCalc_(month, finRows, payRows, moveIns, bookings, tenancies) {
  var cancelledFin = {}, cancelledNoFin = {};
  // RI (เฟส 2c) ลงชีต Finance เหมือน RC → ใช้กฎเดียวกัน (ใบ RI ที่ยกเลิก = ข้ามแถวรายรับของมัน) · ไม่อ่าน MoveInReceipts มานับเป็นรายรับซ้ำ
  payRows.concat((moveIns || []).filter(function (m) { return m.kind === 'RI'; })).forEach(function (r) {
    if (r.status !== 'ยกเลิก' || !r.docNo) return;
    if (r.financeId) cancelledFin[String(r.financeId)] = true;       // รู้รหัสรายรับ → ข้ามเฉพาะแถวนั้น
    else cancelledNoFin[String(r.docNo)] = true;                     // ไม่มีรหัส → ใช้เลข RC ในหมายเหตุ + ต้องเป็นรายรับค่าเช่า
  });
  var items = [], skipped = 0, nc = [], ncTotal = 0;
  finRows.forEach(function (f) {
    var d = String(f.date || '').slice(0, 10);
    if (d.slice(0, 7) !== month) return;
    var m = /^(R[CI]\d{12})\b/.exec(String(f.note || ''));
    if (cancelledFin[String(f.id)] || (m && cancelledNoFin[m[1]] && f.flow === 'รายรับ' && f.kind === 'รายรับค่าเช่า')) { skipped++; return; }
    var amt = bahtToSatang_(f.amount), isIn = f.flow === 'รายรับ';
    if (isIn && String(f.channel || '') === MOVEOUT_DEDUCT_CHANNEL) {      // หักจากเงินประกัน (เฟส 2e): เป็นรายรับแต่ไม่ใช่เงินสดเข้า → แยกบรรทัด ไม่รวมยอดเงินสด/ยอดคงเหลือ
      nc.push({ id: f.id, date: d, desc: String(f.kind || '') + (f.note ? ' · ' + String(f.note) : ''), satang: amt }); ncTotal += amt; return;
    }
    items.push({ id: f.id, date: d, desc: String(f.kind || '') + (f.note ? ' · ' + String(f.note) : ''), flow: isIn ? 'in' : 'out', inSatang: isIn ? amt : 0, outSatang: isIn ? 0 : amt });
  });
  items.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });      // วันเดียวกันคงลำดับที่บันทึก (sort เสถียร)
  var bal = 0, tin = 0, tout = 0, days = [], cur = null;
  items.forEach(function (it) {
    bal += it.inSatang - it.outSatang; tin += it.inSatang; tout += it.outSatang;
    it.balance = bal;
    if (!cur || cur.date !== it.date) { cur = { date: it.date, items: [], inSatang: 0, outSatang: 0, balance: 0 }; days.push(cur); }
    cur.items.push(it); cur.inSatang += it.inSatang; cur.outSatang += it.outSatang; cur.balance = bal;
  });
  // เงินประกันที่รับ (RD ที่ออกแล้ว ไม่ยกเลิก) — ข้อมูลประกอบเท่านั้น ไม่ลง Finance และไม่นับในยอดรวม/ยอดคงเหลือ
  var dep = [], depTotal = 0;
  (moveIns || []).forEach(function (r) {
    if (r.kind !== 'RD' || r.status !== 'ออกแล้ว' || String(r.payDate || '').slice(0, 7) !== month) return;
    var a = moveInRowDeposit_(r);
    dep.push({ date: String(r.payDate).slice(0, 10), docNo: String(r.docNo), room: String(r.room), satang: a, deductSatang: moveInBookingDeductSatang_(r.lines) });      // แสดงยอดรวม (ก่อนหักค่าจอง) + ส่วนที่หักค่าจองไว้
    depTotal += a;
  });
  dep.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.docNo < b.docNo ? -1 : 1); });
  // ค่าจองห้อง (เฟส 2d) — ข้อมูลประกอบเท่านั้น ไม่ลง Finance ไม่นับในยอดรวม: ใบ RB ที่ออกแล้ว + ค่าจองที่คืน (ส่วนที่ยึดลง Finance แล้ว นับอยู่ในยอดข้างบน)
  var bkf = [], bkfTotal = 0, bkr = [], bkrTotal = 0;
  (moveIns || []).forEach(function (r) {
    if (r.kind !== 'RB' || r.status !== 'ออกแล้ว' || String(r.payDate || '').slice(0, 7) !== month) return;
    var a = Math.round(billNum_(r.amountSatang));
    bkf.push({ date: String(r.payDate).slice(0, 10), docNo: String(r.docNo), room: String(r.room), satang: a });
    bkfTotal += a;
  });
  bkf.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.docNo < b.docNo ? -1 : 1); });
  (bookings || []).forEach(function (b) {
    var a = Math.round(billNum_(b.refundSatang));
    if ((b.status !== 'ยกเลิก' && !b.settledAt) || a <= 0 || String(b.refundDate || '').slice(0, 7) !== month) return;
    bkr.push({ date: String(b.refundDate).slice(0, 10), room: String(b.room), satang: a, channel: String(b.refundChannel || '') });
    bkrTotal += a;
  });
  bkr.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  // ย้ายออก (เฟส 2e): ใบ RO ที่ออกแล้วในเดือนนี้ (ข้อมูลประกอบ — ตัวเงินจริงอยู่ใน Finance ข้างบนแล้ว)
  var mo = [], moSum = { amount: 0, fromDeposit: 0, extraDue: 0, forfeit: 0, refund: 0, refundPaid: 0 };
  (moveIns || []).forEach(function (r) {
    if (r.kind !== 'RO' || r.status !== 'ออกแล้ว' || String(r.payDate || '').slice(0, 7) !== month) return;
    var mt = billInvParse_(r.meta, {}) || {}, rf = mt.refund && mt.refund.date ? Math.round(billNum_(mt.refundSatang)) : 0;
    var it = { date: String(r.payDate).slice(0, 10), docNo: String(r.docNo), room: String(r.room), tenant: String(r.payer || ''), mode: String(mt.mode || ''), amount: Math.round(billNum_(r.amountSatang)),
      fromDeposit: Math.round(billNum_(mt.fromDepositSatang)), extraDue: Math.round(billNum_(mt.extraDueSatang)), extraPaid: mt.extraPaid === true, forfeit: Math.round(billNum_(mt.forfeitSatang)), refund: Math.round(billNum_(mt.refundSatang)), refundPaid: rf, refundDate: mt.refund ? String(mt.refund.date || '') : '' };
    mo.push(it);
    ['amount', 'fromDeposit', 'extraDue', 'forfeit', 'refund', 'refundPaid'].forEach(function (k) { moSum[k] += it[k]; });
  });
  mo.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.docNo < b.docNo ? -1 : 1); });
  // เงินประกัน: รับ (RD) / หัก (RC หักเงินประกัน + RO) / ยึด / คืน ในเดือนนี้ + ยอดที่ยังถืออยู่ถึงสิ้นเดือน (ทั้งหมดสะสม)
  var monthEnd = month + '-31', monthOf = function (d) { return String(d || '').slice(0, 7) === month; };
  var heldIn = 0, heldOut = 0, dedRc = 0, dedRcM = 0;
  (moveIns || []).forEach(function (r) {
    if (r.status !== 'ออกแล้ว' || String(r.payDate || '') > monthEnd) return;
    if (r.kind === 'RD') heldIn += moveInRowDeposit_(r);
    if (r.kind === 'RO') { var q = billInvParse_(r.meta, {}) || {}; heldOut += Math.round(billNum_(q.fromDepositSatang)) + Math.round(billNum_(q.forfeitSatang)) + (q.refund && q.refund.date && String(q.refund.date) <= monthEnd ? Math.round(billNum_(q.refundSatang)) : 0); }
  });
  // การเข้าพักที่ไม่มี RD ออกแล้ว: เงินประกันตามข้อมูลการเข้าพัก (กฎเดียวกับ moveOutDeposit_ → ตัวเลขตรงกับหน้าย้ายออก)
  var hasRd = {};
  var hasRo = {};
  (moveIns || []).forEach(function (r) { if (r.kind === 'RD' && r.status === 'ออกแล้ว') hasRd[String(r.tenancyId)] = true; if (r.kind === 'RO' && r.status === 'ออกแล้ว') hasRo[String(r.tenancyId)] = true; });
  (tenancies || []).forEach(function (t) {
    if (String(t.movedFromTenancyId || '')) return;      // ย้ายห้องมา (เฟส 2f): เงินประกันที่ตามมาคือก้อนเดียวกับของห้องเดิม (นับที่ห้องเดิมแล้ว) · ใบ RD ของห้องนี้เองนับข้างบน
    var byTransfer = String(t.movedToTenancyId || '') !== '' && t.status !== TENANCY_ACTIVE;      // จบด้วยการย้ายห้อง: ถือเงินประกันต่อที่ห้องใหม่ จึงนับก้อนนี้ที่นี่ครั้งเดียว
    if (hasRd[String(t.id)] || (t.status !== TENANCY_ACTIVE && !hasRo[String(t.id)] && !byTransfer)) return;      // ที่จบการเข้าพักโดยไม่มีใบย้ายออก = ไม่ทราบว่าคืนแล้วหรือยัง → ไม่นับ
    var from = String(t.moveInDate || t.contractStart || '').slice(0, 10);
    if (from && from > monthEnd) return;
    heldIn += Math.max(0, Math.round(billNum_(t.depositSatang)));
  });
  // ย้ายห้อง: คืนเงินส่วนต่างที่บันทึกแล้ว (นับตั้งแต่วันที่คืน) · ส่วนต่างที่หักบิลเป็น RC หักเงินประกัน นับในบรรทัดข้างล่างตามวันที่ RC
  transferRows_().forEach(function (tr) {
    if (tr.status !== 'เสร็จ' || String(tr.moveDate || '') > monthEnd) return;
    var dp = transferMeta_(tr).deposit || {};
    if (dp.refund && dp.refund.date && String(dp.refund.date) <= monthEnd) heldOut += Math.round(billNum_(dp.refundSatang));
  });
  (payRows || []).forEach(function (p) {
    if (p.status !== 'ยืนยันแล้ว' || String(p.channel || '') !== MOVEOUT_DEDUCT_CHANNEL || String(p.payDate || '') > monthEnd) return;
    var a = Math.round(billNum_(p.amountSatang !== undefined ? p.amountSatang : p.amount)); dedRc += a; if (monthOf(p.payDate)) dedRcM += a;
  });
  var depositSummary = { received: depTotal, deducted: dedRcM + moSum.fromDeposit, deductedBills: dedRcM, deductedRo: moSum.fromDeposit, forfeited: moSum.forfeit, refunded: 0, stillHeld: Math.max(0, heldIn - heldOut - dedRc) };
  (moveIns || []).forEach(function (r) {
    if (r.kind !== 'RO' || r.status !== 'ออกแล้ว') return;
    var q = billInvParse_(r.meta, {}) || {};
    if (q.refund && monthOf(q.refund.date)) depositSummary.refunded += Math.round(billNum_(q.refundSatang));
  });
  var trItems = [], tnMap = {}, tenants = tenantMap_();
  (tenancies || []).forEach(function (t) { tnMap[String(t.id)] = t; });
  transferRows_().forEach(function (tr) {
    if (tr.status !== 'เสร็จ' || String(tr.moveDate || '').slice(0, 7) !== month) return;
    var m = transferMeta_(tr), t0 = tnMap[String(tr.fromTenancyId)], tt = t0 ? tenants[String(t0.tenantId)] : null, dp = m.deposit || {};
    trItems.push({ date: String(tr.moveDate), fromRoom: String(tr.fromRoom), toRoom: String(tr.toRoom), tenant: tt ? String(tt.name || '') : '', charges: Math.round(billNum_((m.charges || {}).amountSatang)), depositDiff: Math.round(billNum_(dp.diffSatang)), depositMode: String(dp.mode || ''), refund: Math.round(billNum_(dp.refundSatang)) });
  });
  trItems.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  return { month: month, transfers: { items: trItems, count: trItems.length, note: 'การย้ายห้องที่ทำเสร็จในเดือนนี้ — ข้อมูลประกอบ (ไม่ใช่ย้ายเข้า/ย้ายออก ไม่มีรายรับในตัวเอง ค่าใช้จ่ายห้องเดิมไปอยู่ในบิลถัดไป)' }, moveOuts: { items: mo, sum: moSum, note: 'ใบย้ายออก (RO) ที่ออกแล้วในเดือนนี้ — ข้อมูลประกอบ ยอดเงินจริงอยู่ในรายงานเงินสดแล้ว' }, depositSummary: depositSummary, days: days, totalIn: tin, totalOut: tout, balance: bal, skippedCancelled: skipped, empty: items.length === 0, deposits: { items: dep, total: depTotal, note: 'เงินประกันรับ (ไม่นับเป็นรายรับ — ไม่รวมในยอดข้างบน)' },
    depositDeducted: { items: nc.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }), total: ncTotal, note: 'หักจากเงินประกัน (เป็นรายรับ แต่ไม่ใช่เงินสดเข้า — ไม่รวมในยอดเงินสดข้างบน)' },
    bookingFees: { items: bkf, total: bkfTotal, note: 'ค่าจองรับ (ไม่นับเป็นรายรับ — ไม่รวมในยอดข้างบน)' },
    bookingRefunds: { items: bkr, total: bkrTotal, note: 'คืนค่าจอง (ไม่นับเป็นรายจ่าย — ไม่รวมในยอดข้างบน) · ค่าจองที่ยึดลงรายรับอื่น ๆ แล้ว นับอยู่ในยอดข้างบน' } };
}

function billReportCash_(p) {
  var month = billReportMonth_(p && p.month), s = billReportSources_();
  var out = billReportCashCalc_(month, s.finance, s.payments, s.moveIns, s.bookings, s.tenancies);
  // ใบเสร็จของเดือนนี้ที่แถวรายรับถูกแก้/ลบนอกระบบ (ซิงก์จาก Apps Script รุ่นเก่า) → เตือน ไม่ปฏิเสธ
  var drift = billPayFinanceDriftCalc_(s.payments, s.finance, s.moveIns, billBookingRows_()).filter(function (d) { return d.payDate.slice(0, 7) === month; });
  out.financeDrift = drift;
  out.warnings = drift.length ? [billPayFinanceDriftText_(drift)] : [];
  out.head = billReportHead_(s.building);
  out.keepNote = 'เก็บเอกสารไว้ 5 ปี';
  return out;
}

/* ------------------------------------------------------------------ */
/*  แท็บ 4: ภาษี                                                         */
/* ------------------------------------------------------------------ */

/**
 * แบ่งยอด amount (สตางค์) ตามน้ำหนัก weights (สตางค์ ติดลบได้) แบบเศษเหลือมากสุด — รวมได้ amount พอดี · ฟังก์ชันบริสุทธิ์
 * น้ำหนักรวมต้อง > 0 (ไม่งั้นคืน null ให้ผู้เรียกจัดการ)
 */
function billReportAllocate_(amount, weights) {
  var total = 0, i;
  for (i = 0; i < weights.length; i++) total += weights[i];
  if (!(total > 0) || !weights.length) return null;
  var base = [], rem = [], used = 0;
  for (i = 0; i < weights.length; i++) {
    var num = amount * weights[i], b = Math.floor(num / total);
    base.push(b); rem.push(num - b * total); used += b;
  }
  var left = amount - used;          // 0 ≤ left < n
  var order = weights.map(function (w, k) { return k; }).sort(function (a, b) { return rem[b] - rem[a] || a - b; });
  for (i = 0; i < left; i++) base[order[i]] += 1;
  return base;
}

/** ป้ายภาษีของบรรทัดบิล → ชื่อกลุ่ม (ค่าห้อง=ยกเว้น VAT · เฟอร์ฯ=ค่าบริการ · น้ำ/ไฟ=ค่าสาธารณูปโภค ตาม spec 1a · ค่าบริการตาม taxTag ของรายการ) */
function billReportTagOf_(line, svcMap, tagOpts) {
  var key = String(line.key || ''), kind = String(line.kind || '');
  if (key === BILL_CREDIT_LINE_KEY || kind === 'credit') return BILL_RPT_CREDIT_GROUP;
  if (key === 'late') return BILL_RPT_LATE_GROUP;
  if (key === 'rent') return tagOpts[tagOpts.length - 1];
  if (key === 'furniture') return tagOpts[0];
  if (key === 'elec' || key === 'water') return tagOpts[1];
  var sv = billReportSvcOf_(key, svcMap);
  if (sv && sv.service && sv.service.taxTag && tagOpts.indexOf(sv.service.taxTag) >= 0) return sv.service.taxTag;
  return BILL_RPT_UNTAGGED;
}

/** แบ่งเงินที่รับ (ใบเสร็จที่ยืนยันแล้ว ตามวันที่รับเงิน) เข้ากลุ่มป้ายภาษี · ฟังก์ชันบริสุทธิ์ */
function billReportTaxCalc_(year, invRows, payRows, services, threshold, horgaReceipts, moveIns, bookings) {
  var tagOpts = fieldOptions_(SHEETS.BILL_SERVICES, 'taxTag'), exempt = tagOpts[tagOpts.length - 1];
  var svcMap = billReportServiceMap_(services), invById = {}, groups = [], months = [], mi;
  billReportIssued_(invRows).forEach(function (r) { invById[r.id] = r; });
  var addGroup = function (g) { if (groups.indexOf(g) < 0) groups.push(g); };
  for (mi = 0; mi < 12; mi++) months.push({ month: year + '-' + (mi < 9 ? '0' : '') + (mi + 1), groups: {}, total: 0 });
  var warnings = [], untagged = 0;
  var put = function (m, g, s) { if (!s) return; addGroup(g); months[m].groups[g] = (months[m].groups[g] || 0) + s; months[m].total += s; if (g === BILL_RPT_UNTAGGED) untagged += s; };
  payRows.forEach(function (pay) {
    if (pay.status !== 'ยืนยันแล้ว') return;
    var pd = String(pay.payDate || '');
    if (pd.slice(0, 4) !== year) return;
    var m = Number(pd.slice(5, 7)) - 1;
    if (!(m >= 0 && m < 12)) return;
    billPayAllocs_(pay).forEach(function (a) {
      var amt = Math.round(billNum_(a.satang)), inv = invById[a.invId];
      if (!amt) return;
      var lines = inv ? billInvParse_(inv.lines, []) : [], g = {}, order = [];
      if (!Array.isArray(lines)) lines = [];
      lines.forEach(function (l) {
        if (!l) return;
        var t = billReportTagOf_(l, svcMap, tagOpts);
        if (g[t] === undefined) { g[t] = 0; order.push(t); }
        g[t] += Math.round(billNum_(l.satang));
      });
      var w = order.map(function (t) { return g[t]; }), split = order.length ? billReportAllocate_(amt, w) : null;
      if (!split) { put(m, BILL_RPT_UNTAGGED, amt); return; }
      order.forEach(function (t, k) { put(m, t, split[k]); });
    });
    var cr = Math.round(billNum_(pay.creditAdded));
    if (cr) put(m, BILL_RPT_CREDIT_GROUP, cr);
  });
  // ใบแรกเข้า (เฟส 2c): RI ที่ออกแล้ว = รายได้ตามวันที่รับเงิน แบ่งตามบรรทัด (ค่าเช่า=ยกเว้น · เฟอร์ฯ · ค่าบริการตามป้าย · บรรทัดอื่น/ติดลบ = ไม่ระบุป้าย)
  // RD = เงินประกัน ไม่นับเป็นรายรับ → รวมเป็นยอดรายเดือนแยกให้ตรวจ (ใบที่ยกเลิกไม่นับ)
  var dep = { total: 0, months: [] }, bkr = { total: 0, months: [] }, bkf = { total: 0, months: [] };      // bkr = ค่าจองรับ (RB) · bkf = ค่าจองที่ยึด (ยกเลิกการจอง) — ไม่นับเข้ายอดรายได้/เกณฑ์ VAT รอนักบัญชีตัดสิน
  for (mi = 0; mi < 12; mi++) { dep.months.push(0); bkr.months.push(0); bkf.months.push(0); }
  (moveIns || []).forEach(function (mv) {
    if (mv.status !== 'ออกแล้ว') return;
    var pd = String(mv.payDate || '');
    if (pd.slice(0, 4) !== year) return;
    var m = Number(pd.slice(5, 7)) - 1;
    if (!(m >= 0 && m < 12)) return;
    if (mv.kind === 'RD') { var da = moveInRowDeposit_(mv); dep.total += da; dep.months[m] += da; return; }
    if (mv.kind === 'RB') { var ba = Math.round(billNum_(mv.amountSatang)); bkr.total += ba; bkr.months[m] += ba; return; }
    if (mv.kind !== 'RI') return;
    var mlines = billInvParse_(mv.lines, []);
    if (!Array.isArray(mlines)) mlines = [];
    mlines.forEach(function (l) {
      if (!l) return;
      var sat = Math.round(billNum_(l.satang));
      if (!sat || l.key === 'booking_deduct') return;      // ค่าเช่าที่หักจากค่าจองนับเต็ม (รายรับตอนออก RI) — ไม่เอาบรรทัดหักมาลบ
      var key = String(l.key || '').replace(/^svc:/, 'svc-');
      var t = l.taxTag && tagOpts.indexOf(l.taxTag) >= 0 ? l.taxTag : billReportTagOf_({ key: key }, svcMap, tagOpts);
      put(m, t, sat);
    });
  });
  (bookings || []).forEach(function (b) {
    var fa = Math.round(billNum_(b.forfeitSatang));
    var ca = String(b.status === 'ยกเลิก' ? (b.cancelledDate || (b.cancelledAt ? toIsoDate_(new Date(b.cancelledAt)) : '')) : b.settledDate || '').slice(0, 10);      // วันที่ไทย (เท่ากับวันที่แถวรายรับยึดค่าจอง)
    if ((b.status !== 'ยกเลิก' && !b.settledAt) || fa <= 0 || ca.slice(0, 4) !== year) return;
    var fm = Number(ca.slice(5, 7)) - 1;
    if (fm >= 0 && fm < 12) { bkf.total += fa; bkf.months[fm] += fa; }
  });
  // ใบเสร็จ Horga ตามวันที่ในใบ: RC ที่ไม่ยกเลิก = รายได้ (กลุ่มแยก นับเข้าเกณฑ์) · RD ไม่นับ · RI/RO/RB ไม่นับ แต่แสดงยอดแยกให้ตรวจ
  var exc = { total: 0, byPrefix: {}, months: [] };
  for (mi = 0; mi < 12; mi++) exc.months.push(0);
  (horgaReceipts || []).forEach(function (h) {
    if (String(h.date || '').slice(0, 4) !== year || horgaDisplayStatus_('receipt', h) === 'ยกเลิก') return;
    var m = Number(String(h.date).slice(5, 7)) - 1, amt = Math.round(billNum_(h.netSatang)), pre = String(h.prefix || '');
    if (!(m >= 0 && m < 12) || !amt || pre === 'RD') return;
    if (pre === 'RC') {
      // แบ่งยอดตามรายการในใบ: ค่าเช่าห้อง = ยกเว้น (กลุ่มแยก ไม่นับ) · เฟอร์ฯ/ไฟ/น้ำ = ป้ายเดียวกับระบบใหม่ · รายการอื่นที่ไม่รู้จัก = นับไว้ก่อน (กลุ่ม Horga)
      var hl = billInvParse_(h.lines, []), hg = {}, ho = [];
      if (!Array.isArray(hl)) hl = [];
      hl.forEach(function (l) {
        if (!l) return;
        var hk = HORGA_LINE_KEYS[l.label], t = hk === 'rent' ? BILL_RPT_HORGA_RENT_GROUP : hk ? billReportTagOf_({ key: hk }, svcMap, tagOpts) : BILL_RPT_HORGA_GROUP;
        if (hg[t] === undefined) { hg[t] = 0; ho.push(t); }
        hg[t] += Math.round(billNum_(l.satang));
      });
      var hw = ho.map(function (t) { return hg[t]; }), hs = ho.length ? billReportAllocate_(amt, hw) : null;
      if (!hs) { put(m, BILL_RPT_HORGA_GROUP, amt); return; }
      ho.forEach(function (t, k) { put(m, t, hs[k]); });
      return;
    }
    exc.total += amt; exc.months[m] += amt; exc.byPrefix[pre] = (exc.byPrefix[pre] || 0) + amt;
  });
  // ใบย้ายออกของระบบใหม่ (RO ที่ออกแล้ว) — จัดกลุ่มเดียวกับ RO จาก Horga: ไม่นับเข้าเกณฑ์ VAT แสดงยอดแยกให้ตรวจกับนักบัญชี
  (moveIns || []).forEach(function (mv) {
    if (mv.kind !== 'RO' || mv.status !== 'ออกแล้ว' || String(mv.payDate || '').slice(0, 4) !== year) return;
    var m = Number(String(mv.payDate).slice(5, 7)) - 1, amt = Math.round(billNum_(mv.amountSatang));
    if (!(m >= 0 && m < 12) || !amt) return;
    exc.total += amt; exc.months[m] += amt; exc.byPrefix.RO = (exc.byPrefix.RO || 0) + amt;
  });
  var rank = function (g) { var i = tagOpts.indexOf(g); return i >= 0 ? i : g === BILL_RPT_HORGA_RENT_GROUP ? 8 : g === BILL_RPT_HORGA_GROUP ? 9 : g === BILL_RPT_LATE_GROUP ? 10 : g === BILL_RPT_CREDIT_GROUP ? 11 : 12; };
  groups.sort(function (a, b) { return rank(a) - rank(b); });
  var counted = function (g) { return (tagOpts.indexOf(g) >= 0 && g !== exempt) || g === BILL_RPT_CREDIT_GROUP || g === BILL_RPT_HORGA_GROUP; };      // นับเข้าเกณฑ์ VAT = ป้ายที่ไม่ใช่ "ยกเว้น VAT" + เครดิตรับล่วงหน้า (นับไว้ก่อนเพื่อความปลอดภัย)
  months.forEach(function (mo) { mo.vat = 0; groups.forEach(function (g) { if (counted(g)) mo.vat += mo.groups[g] || 0; }); });
  var sum = function (from, to) {
    var r = { groups: {}, total: 0, vat: 0 };
    for (var i = from; i <= to; i++) {
      groups.forEach(function (g) { r.groups[g] = (r.groups[g] || 0) + (months[i].groups[g] || 0); });
      r.total += months[i].total; r.vat += months[i].vat;
    }
    return r;
  };
  var half = sum(0, 5), full = sum(0, 11);
  var thrSatang = Math.round(billNum_(threshold) * 100), pct = thrSatang > 0 ? full.vat / thrSatang : 0;
  if (untagged) warnings.push('มียอดที่ไม่มีป้ายภาษี (' + billMoneyText_(untagged) + ' บาท) รวมไว้ในกลุ่ม "' + BILL_RPT_UNTAGGED + '" (รายการเพิ่มเอง ส่วนลดที่เพิ่มเอง ยอดค้างยกมา และบิลที่หาไม่พบ) — ตรวจรายการในบิลก่อนส่งนักบัญชี');
  return {
    year: year, groups: groups, months: months, half: half, full: full, countedGroups: groups.filter(counted),
    vat: { counted: full.vat, thresholdSatang: thrSatang, pct: pct, level: thrSatang > 0 && pct >= 1 ? 'over' : thrSatang > 0 && pct >= 0.8 ? 'warn' : 'ok',
      message: thrSatang > 0 && pct >= 1 ? 'ยอดนับเข้าเกณฑ์เกินแล้ว — ต้องจด VAT ภายใน 30 วันนับจากวันที่เกิน' : '' },
    horgaExcluded: exc, depositReceived: dep, bookingReceived: bkr, bookingForfeit: bkf, warnings: warnings, empty: full.total === 0 && exc.total === 0 && dep.total === 0 && bkr.total === 0 && bkf.total === 0
  };
}

function billReportTax_(p) {
  var year = billReportYear_(p && p.year), s = billReportSources_();
  var out = billReportTaxCalc_(year, s.invoices, s.payments, s.services, s.building.bill_vat_threshold, s.horgaReceipts, s.moveIns, s.bookings);
  out.head = billReportHead_(s.building);
  out.disclaimer = 'ตัวเลขเพื่อเตรียมให้นักบัญชี ไม่ใช่คำแนะนำภาษี';
  out.notes = ['ใบเสร็จ RC จากประวัติ Horga นับเป็นรายได้ตามวันที่ในใบ (ใบที่ยกเลิกไม่นับ) แบ่งตามรายการในใบ — ค่าเช่าห้อง (ยกเว้น VAT) แสดงแยกและไม่นับเข้าเกณฑ์ VAT · รายการอื่นนับ · RD (เงินประกัน) ไม่นับ · RI/RO/RB ไม่นับ แสดงยอดแยกไว้ให้ตรวจกับนักบัญชี','เงินรับล่วงหน้า (เครดิต) นับเข้าเกณฑ์ VAT ไว้ก่อนเพื่อความปลอดภัย', 'ค่าปรับชำระล่าช้าไม่นับเข้าเกณฑ์ VAT — ให้นักบัญชียืนยัน', 'ใบเสร็จแรกเข้า (RI) นับเป็นรายได้ตามวันที่รับเงิน แบ่งตามรายการในใบ · เงินประกัน (RD) ไม่นับเป็นรายรับ แสดงยอดแยกไว้ในหัวข้อ "เงินประกันรับ" (ยึด/หักตอนย้ายออกจึงนับเป็นรายได้ — เฟส 2e)', 'ค่าจองห้อง (RB) ไม่นับเป็นรายรับ แสดงยอดแยกไว้ · ค่าจองที่ยึดตอนยกเลิกการจองเป็นรายรับอื่น ๆ (อยู่ในรายงานเงินสด) แต่ไม่นับเข้าเกณฑ์ VAT ในหน้านี้ — แสดงยอดแยกให้ตรวจกับนักบัญชี'];
  return out;
}


/* ══════════════════════════════════════════════════════════════
   BillPromptPay.gs
   ══════════════════════════════════════════════════════════════ */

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


/* ══════════════════════════════════════════════════════════════
   BillDoc.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * BillDoc.gs — ข้อมูลพร้อมวาดของใบแจ้งหนี้ (เฟส 1d ขั้น 3) · หน้าเว็บไม่คิดเงินเอง วาดจากข้อมูลชุดนี้อย่างเดียว
 *   billBahtText_(satang)  ยอดเป็นตัวหนังสือภาษาไทย
 *   billInvDoc_(p)         { month, rooms?, role } → { month, header, bills:[...], skipped:[...] }
 * บิล "ออกแล้ว" ใช้รายการ/ยอดที่ถ่ายสำเนาไว้ตอนออกเท่านั้น · บิลร่างใช้ผลคำนวณสด (isDraft:true)
 * ไม่ส่งเลขบัตร/เบอร์ผู้เช่า (ระบบไม่มีข้อมูลนี้) · ดูได้เฉพาะผู้แก้ไขขึ้นไป (มีเลขบัญชีเต็ม)
 */

var BILL_DOC_DIGITS = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
var BILL_DOC_PLACES = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'];
var BILL_DOC_DRAFT_QR = 'QR ชำระเงินจะแสดงเมื่อออกบิลแล้ว';
var BILL_DOC_NO_DUE = 'ไม่มียอดต้องชำระ';
var BILL_DOC_PAID = 'ชำระแล้ว';
var BILL_DOC_TRANSFER_HINT = 'กรุณาโอนตามยอดในบิล';

/** จำนวนเต็ม 1–999,999 → คำอ่านไทย (hasHigher = มีหลักล้านนำหน้า ให้หลักหน่วย 1 อ่าน "เอ็ด") */
function billDocBelowMillion_(n, hasHigher) {
  var out = '', digits = String(n), len = digits.length;
  for (var i = 0; i < len; i++) {
    var d = Number(digits.charAt(i)), p = len - 1 - i;
    if (d === 0) continue;
    if (p === 0) {
      out += (d === 1 && (len > 1 || hasHigher)) ? 'เอ็ด' : BILL_DOC_DIGITS[d];
    } else if (p === 1) {
      out += d === 1 ? 'สิบ' : (d === 2 ? 'ยี่สิบ' : BILL_DOC_DIGITS[d] + 'สิบ');
    } else {
      out += BILL_DOC_DIGITS[d] + BILL_DOC_PLACES[p];
    }
  }
  return out;
}

/** จำนวนเต็มไม่ติดลบ → คำอ่านไทย (รองรับหลักล้านซ้อน) */
function billDocInt_(n) {
  if (n === 0) return BILL_DOC_DIGITS[0];
  if (n >= 1000000) {
    var high = Math.floor(n / 1000000), low = n % 1000000;
    return billDocInt_(high) + 'ล้าน' + (low ? billDocBelowMillion_(low, true) : '');
  }
  return billDocBelowMillion_(n, false);
}

/** สตางค์ (จำนวนเต็ม) → "…บาทถ้วน" / "…บาท…สตางค์" / "…สตางค์" (ไม่ถึงบาท) */
function billBahtText_(satang) {
  if (typeof satang !== 'number' || Math.floor(satang) !== satang || !isFinite(satang)) throw new Error('ยอดเงินต้องเป็นสตางค์จำนวนเต็ม');
  var neg = satang < 0, s = Math.abs(satang);
  var baht = Math.floor(s / 100), st = s % 100;
  var t;
  if (baht === 0 && st > 0) t = billDocInt_(st) + 'สตางค์';
  else t = billDocInt_(baht) + 'บาท' + (st ? billDocInt_(st) + 'สตางค์' : 'ถ้วน');
  return (neg ? 'ลบ' : '') + t;
}

/** บัญชีของห้อง: accountId ของห้อง → ไม่มี/ไม่พบ ใช้บัญชีหลัก (isDefault) */
function billDocPickAccount_(accounts, accountId) {
  var acc = null;
  if (accountId) accounts.forEach(function (a) { if (String(a.id) === String(accountId)) acc = a; });
  if (!acc) accounts.forEach(function (a) { if (!acc && a.isDefault === true) acc = a; });
  return acc;
}

/**
 * กล่องชำระเงินของบิลหนึ่งใบ — totalSatang = ยอดที่ยังต้องชำระ (บิลที่ออกแล้ว = ยอดบิล − ที่ชำระแล้ว) · paidInFull = ชำระครบแล้ว (ไม่มี QR ขึ้น "ชำระแล้ว") · mode: 'promptpay' (QR จากตาราง) | 'image' (รูป QR ที่อัปโหลด) | 'account' (เลขบัญชีอย่างเดียว) | 'none'
 */
function billDocPay_(acc, totalSatang, room, isDraft, paidInFull) {
  var warn = [];
  if (!acc) {
    return { mode: 'none', warning: 'ห้อง ' + room + ': ยังไม่มีบัญชีธนาคาร (ตั้งบัญชีหลักหรือเลือกบัญชีของห้องในตั้งค่าหอพัก)' };
  }
  if (acc.hideFromTenant === true) {
    return { mode: 'none', hidden: true, warning: 'ห้อง ' + room + ': บัญชีที่ใช้ตั้งไว้ "ซ่อนจากผู้เช่า" จึงไม่แสดงบัญชี/QR บนบิล' };
  }
  var pay = {
    mode: 'account', bank: acc.bank || '', branch: acc.branch || '', accountName: acc.accountName || '', accountNo: acc.accountNo || '',
    qr: null, qrImage: '', hint: '', warning: ''
  };
  // ไม่มียอดต้องชำระ / บิลร่าง → ไม่ให้มี QR ที่สแกนจ่ายได้จริง (ทั้งพร้อมเพย์และรูป QR ที่อัปโหลด) · เลขบัญชียังโชว์ได้
  if (!(totalSatang > 0) || isDraft) {
    pay.placeholder = !(totalSatang > 0) ? (paidInFull ? BILL_DOC_PAID : BILL_DOC_NO_DUE) : BILL_DOC_DRAFT_QR;
    return pay;
  }
  var ppType = String(acc.promptpayType || '');
  if (ppType && ppType !== 'ไม่มี' && acc.promptpayId) {
    if (totalSatang > 0) {
      try {
        var payload = billPpPayload_(ppType, acc.promptpayId, totalSatang);
        pay.mode = 'promptpay';
        pay.qr = { matrix: billQrMatrix_(payload) };
        return pay;
      } catch (e) {
        pay.warning = 'ห้อง ' + room + ': สร้าง QR พร้อมเพย์ไม่ได้ (' + e.message + ')';
      }
    }
  }
  if (acc.qrImage) {
    pay.mode = 'image'; pay.qrImage = String(acc.qrImage); pay.hint = BILL_DOC_TRANSFER_HINT;
  } else if (!pay.accountNo) {
    pay.mode = 'none';
    pay.warning = pay.warning || 'ห้อง ' + room + ': บัญชีธนาคารยังไม่มีเลขบัญชีหรือพร้อมเพย์';
  }
  return pay;
}

function billDocHeader_(vals) {
  return {
    name: vals.bill_name, businessType: vals.bill_business_type, taxId: vals.bill_tax_id, address: vals.bill_address,
    phone: vals.bill_phone, email: vals.bill_email, logo: vals.bill_logo, signature: vals.bill_signature, signer: vals.bill_signer,
    copyMode: vals.bill_copy_mode, footer: vals.bill_footer_invoice, nonVatNote: vals.bill_non_vat_note
  };
}

/** p = { month, rooms?: [ห้อง], role } — ผู้แก้ไขขึ้นไปเท่านั้น */
function billInvDoc_(p) {
  requireBillHost_();
  p = p || {};
  if (roleRank_(p.role) < roleRank_(ROLE.EDITOR)) throw new Error('ดูใบแจ้งหนี้สำหรับพิมพ์ได้เฉพาะผู้แก้ไขขึ้นไป');
  var draft = billInvDraft_(p.month, p.role);
  var vals = billBuildingValues_();
  var want = null;
  if (p.rooms !== undefined && p.rooms !== null) {
    if (!Array.isArray(p.rooms)) throw new Error('ห้อง: ต้องเป็นรายการ');
    want = {};
    p.rooms.forEach(function (r) { want[String(r)] = true; });
  }
  var billRooms = {};
  readRows_(SHEETS.BILL_ROOMS).forEach(function (r) { billRooms[String(r.room)] = r; });
  var accounts = readRows_(SHEETS.BILL_ACCOUNTS);
  var paidMap = billPayPaidMap_(readRows_(SHEETS.BILL_PAYMENTS));
  var bills = [], skipped = [], warnings = [];
  draft.rooms.forEach(function (r) {
    if (want && !want[r.key]) return;
    if (r.ended && r.status !== 'ออกแล้ว' && !want) return;                       // ร่างของผู้เช่าที่ย้ายออกแล้ว: เปิดดูเมื่อเลือกเองเท่านั้น
    if (r.status === 'ห้องว่าง') return;
    var issued = r.status === 'ออกแล้ว';
    if (!issued && r.status !== BILL_INV_READY) { skipped.push({ room: r.room, reason: r.reasons.join(' · ') || r.status }); return; }
    var inv = r.invoice || {};
    var acc = billDocPickAccount_(accounts, billRooms[r.room] ? billRooms[r.room].accountId : '');
    // บิลที่ออกแล้ว: QR/ยอดชำระ = ยอดบิล − ที่รับชำระแล้ว (ใบเสร็จที่ยืนยัน) · ชำระครบ → ไม่มี QR
    var paid = issued ? Math.min(Math.max(0, paidMap[inv.id] || 0), Math.max(0, r.total)) : 0;
    var remaining = issued ? Math.max(0, r.total - paid) : r.total;
    var pay = billDocPay_(acc, remaining, r.room, !issued, issued && r.total > 0 && remaining <= 0);
    if (pay.warning) warnings.push(pay.warning);
    bills.push({
      room: r.room, key: r.key, ended: !!r.ended, floor: r.floor, tenant: r.tenant, month: draft.month, usageMonth: draft.usageMonth,
      isDraft: !issued, status: issued ? 'ออกแล้ว' : 'ร่าง', invoiceId: inv.id || '',
      docNo: issued ? inv.docNo : '', issueDate: issued ? inv.issueDate : draft.issueDateIfToday, dueDate: issued ? inv.dueDate : draft.dueDate,
      lines: r.lines, subtotal: r.subtotal, roundAdjust: r.roundAdjust, total: r.total, totalText: billBahtText_(r.total),
      paidSatang: paid, remainingSatang: remaining, remainingText: billBahtText_(remaining),
      note: r.note || '', prevDue: r.prevDueText || '', sentAt: inv.sentAt || '', pay: pay
    });
  });
  return { month: draft.month, header: billDocHeader_(vals), bills: bills, skipped: skipped, warnings: warnings };
}

/**
 * ใบเสร็จรับเงิน (เฟส 1e) — p = { ids:[รหัสใบรับเงิน], role } · ผู้แก้ไขขึ้นไปเท่านั้น · ไม่มี QR
 * ออกได้เฉพาะใบ "ยืนยันแล้ว" (มีเลขที่) หรือ "ยกเลิก" ที่เคยมีเลขที่ (วาดลายน้ำ "ยกเลิก") · แสดงชื่อบัญชีรับเงิน ไม่แสดงเลขเต็ม
 * ม.105 ทวิ: ชื่อ+เลขผู้เสียภาษีผู้ออก · เลขที่ · วันที่ · จำนวนเงิน · อ้างเลขใบที่ออกแทน
 */
function billPayDoc_(p) {
  requireBillHost_();
  p = p || {};
  if (roleRank_(p.role) < roleRank_(ROLE.EDITOR)) throw new Error('ดูใบเสร็จสำหรับพิมพ์ได้เฉพาะผู้แก้ไขขึ้นไป');
  if (!Array.isArray(p.ids) || !p.ids.length) throw new Error('ต้องระบุใบเสร็จที่จะดู');
  if (p.ids.length > 100) throw new Error('ดูใบเสร็จได้ครั้งละไม่เกิน 100 ใบ');
  var vals = billBuildingValues_();
  var accounts = readRows_(SHEETS.BILL_ACCOUNTS);
  var receipts = [], skipped = [];
  p.ids.forEach(function (id) {
    var r = findRow_(SHEETS.BILL_PAYMENTS, String(id));
    if (!r) { skipped.push({ id: String(id), reason: 'ไม่พบใบรับเงิน' }); return; }
    if (!r.docNo) { skipped.push({ id: r.id, reason: 'ใบรับเงินนี้ยังไม่มีเลขที่ใบเสร็จ (' + r.status + ')' }); return; }
    var acc = null;
    accounts.forEach(function (a) { if (r.accountId && String(a.id) === String(r.accountId)) acc = a; });
    var allocs = billPayAllocs_(r).map(function (a) {
      return { invId: a.invId, docNo: String(a.docNo || ''), month: String(a.month || ''), satang: Math.round(billNum_(a.satang)) };
    });
    var credit = Math.round(billNum_(r.creditAdded));
    var amount = Math.round(billNum_(r.amount));
    var room = findRow_(SHEETS.ROOMS, String(r.room), 'room');
    receipts.push({
      id: r.id, docNo: String(r.docNo), status: r.status, cancelled: r.status === 'ยกเลิก',
      room: String(r.room), tenant: room ? String(room.tenant || room.name || '') : '', payer: String(r.payer || ''),
      payDate: String(r.payDate), amount: amount, amountText: billBahtText_(amount),
      allocations: allocs, creditAdded: credit,
      channel: String(r.channel), accountName: acc ? String(acc.accountName || '') : '', bank: acc ? String(acc.bank || '') : '',
      replacesDocNo: String(r.replacesDocNo || ''),
      cancelReason: r.status === 'ยกเลิก' ? String(r.cancelReason || '') : '', cancelledAt: r.status === 'ยกเลิก' ? String(r.cancelledAt || '') : '',
      note: String(r.note || ''), receiver: String(vals.bill_signer || '')
    });
  });
  var header = billDocHeader_(vals);
  header.footer = vals.bill_footer_receipt;
  var warnings = [];
  if (!String(vals.bill_name || '').trim()) warnings.push('ยังไม่ได้ตั้ง "ชื่อผู้ออกบิล" ในตั้งค่าหอพัก — ใบเสร็จต้องมีชื่อผู้ออก (ม.105 ทวิ)');
  if (!String(vals.bill_tax_id || '').trim()) warnings.push('ยังไม่ได้ตั้ง "เลขประจำตัวผู้เสียภาษี" ในตั้งค่าหอพัก — ใบเสร็จต้องมีเลขผู้ออก (ม.105 ทวิ)');
  return { header: header, receipts: receipts, skipped: skipped, warnings: warnings };
}

/**
 * ใบเสร็จแรกเข้า RI / ใบรับเงินประกัน RD (เฟส 2c) — p = { ids:[รหัสใบ MoveInReceipts], role } · ผู้แก้ไขขึ้นไปเท่านั้น (เหมือน billPay.doc)
 * ใบที่ออกแล้ว/ยกเลิกที่เคยมีเลข → เอกสารมีเลขที่ · ร่าง "รอชำระ" → ใบแจ้งยอดแรกเข้า (notice) ไม่มีเลขที่ มี QR พร้อมเพย์ตามยอดรวม (บัญชีของห้อง)
 * ร่างที่ยกเลิกโดยไม่เคยมีเลข → ข้าม · ยอดรวมเป็นสตางค์ · บรรทัดติดลบ (หักค่าจอง) ส่งมาตามจริง
 */
function moveInDoc_(p) {
  requireBillHost_();
  p = p || {};
  if (roleRank_(p.role) < roleRank_(ROLE.EDITOR)) throw new Error('ดูใบสำหรับพิมพ์ได้เฉพาะผู้แก้ไขขึ้นไป');
  if (!Array.isArray(p.ids) || !p.ids.length) throw new Error('ต้องระบุใบที่จะดู');
  if (p.ids.length > 100) throw new Error('ดูใบได้ครั้งละไม่เกิน 100 ใบ');
  var vals = billBuildingValues_();
  var accounts = readRows_(SHEETS.BILL_ACCOUNTS);
  var billRooms = {};
  readRows_(SHEETS.BILL_ROOMS).forEach(function (r) { billRooms[String(r.room)] = r; });
  var receipts = [], skipped = [], warnings = [];
  p.ids.forEach(function (id) {
    var r = findRow_(SHEETS.MOVEIN_RECEIPTS, String(id));
    if (!r) { skipped.push({ id: String(id), reason: 'ไม่พบใบนี้' }); return; }
    if (r.status === 'ยกเลิก' && !r.docNo) { skipped.push({ id: r.id, reason: 'ร่างที่ยกเลิกแล้ว ไม่มีเลขที่' }); return; }
    if (r.kind === 'RO' && p.role !== ROLE.ADMIN) { skipped.push({ id: r.id, reason: 'ใบย้ายออก: ดูได้เฉพาะผู้ดูแล' }); return; }   // RO มีรายละเอียดการเงิน/ข้อมูลส่วนตัว — ผู้ดูแลเท่านั้น
    var notice = r.status === 'รอชำระ';
    var amount = Math.round(billNum_(r.amountSatang));
    var roExtra = 0, roInfo = null;
    if (r.kind === 'RO') {
      var roMeta = billInvParse_(r.meta, {}) || {};
      roExtra = Math.max(0, Math.round(billNum_(roMeta.extraDueSatang)));
      var mt = function (x) { return x ? { before: x.before === undefined ? null : x.before, after: x.after === undefined ? null : x.after, units: x.units === undefined ? null : x.units } : null; };
      roInfo = {                                    // ใบย้ายออก: เลขมิเตอร์ + สรุปเงินประกัน (ผู้ดูแลเท่านั้นถึงตรงนี้)
        mode: String(roMeta.mode || ''), moveOutDate: String(roMeta.moveOutDate || ''), elec: mt(roMeta.elec), water: mt(roMeta.water),
        depositSatang: Math.round(billNum_(roMeta.depositSatang)), deductedSatang: Math.round(billNum_(roMeta.deductedSatang)), fromDepositSatang: Math.round(billNum_(roMeta.fromDepositSatang)),
        extraDueSatang: roExtra, extraPaid: roMeta.extraPaid === true, forfeitSatang: Math.round(billNum_(roMeta.forfeitSatang)), refundSatang: Math.round(billNum_(roMeta.refundSatang)),
        deductedRc: Array.isArray(roMeta.deductedRc) ? roMeta.deductedRc.map(function (x) { return { docNo: String(x.docNo || ''), satang: Math.round(billNum_(x.satang)) }; }) : []
      };
    }
    var lines = billInvParse_(r.lines, []).map(function (l) { return { key: String(l.key || ''), label: String(l.label || ''), satang: Math.round(billNum_(l.satang)) }; });
    var acc = null;
    accounts.forEach(function (a) { if (r.accountId && String(a.id) === String(r.accountId)) acc = a; });
    var pay = null;
    if (notice) {
      if (r.kind !== 'RO' || roExtra > 0) {                   // RO ร่าง: QR ตามยอดเรียกเก็บเพิ่มเท่านั้น (ไม่มียอด = ไม่มี QR)
        pay = billDocPay_(billDocPickAccount_(accounts, billRooms[String(r.room)] ? billRooms[String(r.room)].accountId : ''), r.kind === 'RO' ? roExtra : amount, String(r.room), false, false);
        if (pay.warning) warnings.push(pay.warning);
      }
    }
    var room = findRow_(SHEETS.ROOMS, String(r.room), 'room');
    receipts.push({
      id: r.id, kind: r.kind, docNo: String(r.docNo || ''), status: r.status, cancelled: r.status === 'ยกเลิก', notice: notice,
      title: r.kind === 'RO' ? (notice ? 'ใบแจ้งยอดย้ายออก' : 'ใบเสร็จรับเงิน (ย้ายออก)') : r.kind === 'RB' ? (notice ? 'ใบแจ้งยอดค่าจอง' : 'ใบเสร็จรับเงิน (ค่าจองห้อง)') : (notice ? 'ใบแจ้งยอดแรกเข้า' : (r.kind === 'RD' ? 'ใบรับเงินประกัน' : 'ใบเสร็จรับเงิน (แรกเข้า)')),
      room: String(r.room), tenant: r.kind === 'RO' ? String(r.payer || '') : r.kind === 'RB' ? (p.role === ROLE.ADMIN ? String(r.payer || '') : horgaMaskName_(r.payer)) : (room ? String(room.tenant || room.name || '') : ''), bookingId: String(r.bookingId || ''), payer: r.kind === 'RB' && p.role !== ROLE.ADMIN ? horgaMaskName_(r.payer) : String(r.payer || ''),
      payDate: String(r.payDate || ''), forMonth: String(r.forMonth || ''), lines: lines, amount: amount, amountText: billBahtText_(amount),
      remainingSatang: amount, paidSatang: 0, pay: pay,
      channel: String(r.channel || ''), accountName: acc ? String(acc.accountName || '') : '', bank: acc ? String(acc.bank || '') : '',
      replacesDocNo: String(r.replacesDocNo || ''),
      cancelReason: r.status === 'ยกเลิก' ? String(r.cancelReason || '') : '', cancelledAt: r.status === 'ยกเลิก' ? String(r.cancelledAt || '') : '',
      note: String(r.note || ''), receiver: String(vals.bill_signer || ''), roInfo: roInfo
    });
  });
  var header = billDocHeader_(vals);
  header.footer = vals.bill_footer_receipt;
  if (!String(vals.bill_name || '').trim()) warnings.push('ยังไม่ได้ตั้ง "ชื่อผู้ออกบิล" ในตั้งค่าหอพัก — ใบเสร็จต้องมีชื่อผู้ออก (ม.105 ทวิ)');
  if (!String(vals.bill_tax_id || '').trim()) warnings.push('ยังไม่ได้ตั้ง "เลขประจำตัวผู้เสียภาษี" ในตั้งค่าหอพัก — ใบเสร็จต้องมีเลขผู้ออก (ม.105 ทวิ)');
  return { header: header, receipts: receipts, skipped: skipped, warnings: warnings };
}


/* ══════════════════════════════════════════════════════════════
   HorgaImport.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * HorgaImport.gs — นำเข้าประวัติจาก Horga (เฟส 1f)
 * ตารางอยู่บน Cloudflare อย่างเดียว (HorgaInvoices/HorgaReceipts/HorgaTenants ไม่ซิงก์ เข้าไฟล์สำรองอัตโนมัติ)
 * เงินเป็นสตางค์จำนวนเต็ม · นำเข้าซ้ำได้ (upsert ตามเลขเอกสาร) · ไม่ลบแถวที่ไม่มีในไฟล์
 *
 * รูปแถวที่ client ส่งมา (ผ่านการแยกไฟล์ .xlsx ที่ฝั่งเบราว์เซอร์แล้ว · เซิร์ฟเวอร์ตรวจซ้ำทุกช่อง):
 *   kind 'invoices' (ใบแจ้งหนี้)
 *     { docNo: 'INV202612000021', date: 'YYYY-MM-DD', room: '111', customer: 'ชื่อ',
 *       lines: [{ label: 'ค่าเช่าห้อง', satang: 350000 }, ...]   // เฉพาะรายการที่ค่า ≠ 0 (ติดลบได้) ตัด " (non-vat)" ออกแล้ว
 *       totalSatang, vatSatang, netSatang: จำนวนเต็ม (สตางค์),
 *       horgaStatus: 'ชำระเงินแล้ว' | 'ค้างชำระ' | 'แก้ไขบิล' (ข้อความดิบ),
 *       elecPrev, elecCur: ข้อความเลขมิเตอร์ไฟตามไฟล์ (ว่างได้) }
 *     เดือนบิล (month) คิดเองจาก YYYYMM ในเลขเอกสาร — ค่าที่ client ส่งมาไม่ถูกใช้
 *   kind 'receipts' (ใบเสร็จ) — เหมือนใบแจ้งหนี้ แต่ docNo ขึ้นต้น R + อักษรใหญ่ 1 ตัว (RC/RD/RI/RO/RB…)
 *     และไม่มี elecPrev/elecCur · prefix คิดเองจากเลขเอกสาร
 *   kind 'billround' (บิลค่าเช่ารอบล่าสุด · ไม่เก็บตาราง ใช้เติมมิเตอร์ไฟ + เทียบยอด)
 *     { room: '111', month: 'YYYY-MM' (เดือนบิล), elecPrev, elecCur: ข้อความ/ตัวเลข, totalSatang: จำนวนเต็ม }
 *   kind 'tenants' (ไฟล์ผู้เช่าปัจจุบัน · ข้อมูลส่วนบุคคล) — ต้องส่งรายชื่อทั้งหมดในครั้งเดียว (≤ 300 แถว) เพราะห้องที่ไม่อยู่ในชุดนี้จะถูกตั้ง inCurrentList=false
 *     { room, startDate (YYYY-MM-DD · จำเป็น), endDate, contractMonths (จำนวนเต็ม), name, nickname, phone, birthDate, nationality,
 *       idCard (ตัดเว้นวรรค/ขีด · ต้องเป็นเลข 13 หลัก ไม่งั้นไม่เก็บช่องนี้ + เตือน), address, email, facebook, lineId, workplace, faculty, department,
 *       yearPosition, studentId, emergencyName, emergencyRelation, emergencyPhone, vehicles: [ { ... } | 'ข้อความ' ] (≤ 3), keycard, note }
 *   kind 'deposits' (รายงานเงินประกัน) — รวมเข้า HorgaTenants ตามคีย์ room|startDate (ไม่มี → สร้างแถวใหม่ ชื่อจาก tenantName)
 *     { room, startDate (จำเป็น), tenantName, endDate, tenancyStatus ('เช่าอยู่'|'ย้ายออก'), depositSatang, depositDate, depositDocNo,
 *       depositPaidSatang, refundSatang, forfeitSatang (สตางค์จำนวนเต็ม หรือว่าง), moveOutDate, note }
 *   ทั้งสองชนิด: ช่องว่างไม่ลบค่าที่เก็บไว้ · คีย์ id = room|startDate · ผลตอบเพิ่ม warnings: [{ key, reason }] (ช่องที่ไม่เก็บ แต่แถวเก็บ)
 * ผลตอบ { kind, added, updated, unchanged, skipped: [{ key, reason }] }
 *   + เฉพาะ invoices/billround: metersAdded, meterDiffs: [{ room, month, system, horga }], meterSkipped: [{ key, reason }]
 *   + เฉพาะ billround: totalMismatches: [{ room, month, billround, invoice }] (invoice = null ถ้าไม่มีบิลใน HorgaInvoices)
 * มิเตอร์: เติมเลขไฟ "ประจำเดือน" ของเดือนใช้งาน = เดือนบิล − 1 เฉพาะห้อง+ไฟ+เดือนนั้นที่ยังไม่มีแถวใน BillMeters (ทุกชนิด) · ไม่แก้/ทับแถวเดิม
 */

var HORGA_IMPORT_MAX_ROWS = 300;
var HORGA_DOC_RE = /^(INV|R[A-Z])(\d{4})(0[1-9]|1[0-2])(\d{6})$/;
/**
 * บิล Horga ที่ "ค้างชำระ" ในเดือนบิลถึงเดือนนี้ ถือว่าจ่ายแล้ว
 * เป็นการตัดสินใจครั้งเดียวของเจ้าของ (6 ธ.ค. 2569) ตอนย้ายระบบ: ยอดค้างของ Horga ถึงสิ้นปี 2025 เก็บเงินครบแล้ว
 * จึงไม่เอามาคิดเป็นหนี้ค้างในระบบใหม่ — ตั้งใจให้เป็นค่าคงที่ ไม่ใช่ค่าตั้งที่แก้จากหน้าเว็บ (เปลี่ยนแล้วสถานะของบิลเก่าทั้งหมดเปลี่ยนตาม)
 * เดือนบิลหลังจากนี้ที่ยังค้างใน Horga แสดงเป็น "ค้าง (บิล Horga)" ตามจริง
 */
var HORGA_MIGRATED_THROUGH = '2025-12';
var HORGA_MAX_SATANG = 100000000000;

/* ------------------------------------------------------------------ */
/*  ตัวช่วยเลขเอกสาร                                                     */
/* ------------------------------------------------------------------ */

/** แยกเลขเอกสาร Horga → { prefix, month: 'YYYY-MM', seq } · ผิดรูปแบบ → null */
function horgaParseDoc_(docNo) {
  var m = HORGA_DOC_RE.exec(String(docNo || ''));
  return m ? { prefix: m[1], month: m[2] + '-' + m[3], seq: Number(m[4]) } : null;
}

/**
 * ลำดับสูงสุดของเดือนบิล month ในประวัติที่นำเข้า · 'invoices' = INV ทุกแถว · 'receipts' = เฉพาะ RC
 * (ใช้ใน billInvNextNo_/billRcNextNo_ ให้ระบบใหม่ไม่ออกเลขซ้ำกับ Horga) · ไม่มีข้อมูล = 0
 */
function horgaMaxSeq_(kind, month, prefix) {
  var map = horgaSeqMap_(kind, prefix);
  return map[month] || 0;
}
/**
 * แผนที่ เดือน → ลำดับสูงสุด ของ kind ('invoices' = INV · 'receipts' = ใบเสร็จคำนำหน้า prefix (ไม่ส่ง = RC; เฟส 2c ใช้ RI/RD ด้วย))
 * อ่านตารางครั้งเดียวแล้วจำไว้สั้น ๆ (ออกบิลทั้งตึกเรียกทีละห้อง ไม่ให้อ่านทั้งตาราง Horga ซ้ำทุกห้อง) · หมดอายุ/จำนวนแถวเปลี่ยน/นำเข้าใหม่ = อ่านใหม่
 */
var HORGA_SEQ_CACHE_ = {};
function horgaSeqMap_(kind, prefix) {
  var isRc = kind === 'receipts', want = isRc ? String(prefix || 'RC') : 'INV', key = isRc ? 'receipts:' + want : 'invoices';
  var c = HORGA_SEQ_CACHE_[key], now = Date.now();
  var sheet = isRc ? SHEETS.HORGA_RECEIPTS : SHEETS.HORGA_INVOICES, n = ensureSheet_(sheet).getLastRow();
  if (c && c.n === n && now - c.at < 3000) return c.map;
  var map = {};
  readRows_(sheet).forEach(function (r) {
    var d = horgaParseDoc_(r.docNo);
    if (d && d.prefix === want && d.seq > (map[d.month] || 0)) map[d.month] = d.seq;
  });
  HORGA_SEQ_CACHE_[key] = { at: now, n: n, map: map };
  return map;
}
function horgaSeqReset_() { HORGA_SEQ_CACHE_ = {}; }

/**
 * ช่องข้อมูลส่วนบุคคลของ HorgaTenants — เจ้าของตัดสินใจให้อยู่บน Cloudflare เท่านั้น
 * ไฟล์สำรองที่ส่งลง Google Drive (billBackupDump_) ตัดช่องเหล่านี้ออก · ไฟล์ดาวน์โหลดสำรองของผู้ดูแล (exportAll_) เก็บครบ
 * เหลือในไฟล์ Drive: ห้อง วันที่สัญญา อายุสัญญา เงินประกัน/ยอดชำระ/คืน/ยึด ย้ายออก สถานะ เลขใบเสร็จประกัน
 */
var HORGA_TENANT_PRIVATE_KEYS = ['name', 'nickname', 'phone', 'birthDate', 'nationality', 'idCard', 'address', 'email', 'facebook', 'lineId',
  'workplace', 'faculty', 'department', 'yearPosition', 'studentId', 'emergencyName', 'emergencyRelation', 'emergencyPhone', 'vehicles', 'keycard', 'note'];

/** สำเนาแถว HorgaTenants ที่ไม่มีช่องส่วนบุคคล (ตัดคีย์ทิ้งทั้งช่อง ไม่ใช่ใส่ว่าง — ตอนกู้จะได้รู้ว่า "ไม่มีในไฟล์" ไม่ใช่ "ว่าง") */
function horgaTenantBackupRow_(row) {
  var c = {};
  Object.keys(row).forEach(function (k) { if (HORGA_TENANT_PRIVATE_KEYS.indexOf(k) < 0) c[k] = row[k]; });
  return c;
}

/**
 * กู้ HorgaTenants จากไฟล์สำรองแบบตัดช่องส่วนบุคคล (ไฟล์ Drive): แถวที่ไม่มีช่องเหล่านั้นให้คงค่าเดิมที่เก็บอยู่ (ตามรหัสแถว)
 * แถวที่ไม่มีในระบบตอนนี้ได้ช่องว่าง (ข้อมูลส่วนบุคคลไม่เคยอยู่ในไฟล์นั้น) · ไฟล์ดาวน์โหลดเต็มมีช่องครบ ไม่ถูกแตะ
 */
function horgaRestoreKeepPrivate_(incoming) {
  var have = {};
  readRows_(SHEETS.HORGA_TENANTS).forEach(function (r) { have[String(r.id)] = r; });
  return incoming.map(function (row) {
    var old = have[String(row.id)], c = {};
    Object.keys(row).forEach(function (k) { c[k] = row[k]; });
    if (old) HORGA_TENANT_PRIVATE_KEYS.forEach(function (k) { if (!(k in c)) c[k] = old[k]; });
    return c;
  });
}

/** สถานะที่แสดง (คำนวณตอนอ่าน ไม่เก็บ) · kind 'invoice' | 'receipt' · row ต้องมี horgaStatus + month */
function horgaDisplayStatus_(kind, row) {
  var st = String(row && row.horgaStatus || '').trim();
  if (kind === 'receipt') return st === 'ยกเลิกการชำระเงิน' ? 'ยกเลิก' : 'ชำระแล้ว';
  if (st === 'ชำระเงินแล้ว') return 'ชำระแล้ว (Horga)';
  if (st === 'แก้ไขบิล') return 'แก้ไขบิล';
  if (st === 'ค้างชำระ') return String(row.month || '') <= HORGA_MIGRATED_THROUGH ? 'จ่ายแล้ว (นำเข้า)' : 'ค้าง (บิล Horga)';
  return st;
}

/* ------------------------------------------------------------------ */
/*  ตรวจแถว                                                             */
/* ------------------------------------------------------------------ */

function horgaIsDate_(s) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
  if (!m) return false;
  var d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

function horgaIsSatang_(n) {
  return typeof n === 'number' && isFinite(n) && Math.floor(n) === n && Math.abs(n) <= HORGA_MAX_SATANG;
}

/** ข้อความที่ทำความสะอาดแล้ว · ว่าง → '' · ไม่ใช่ข้อความ/ตัวเลข (เช่น object) หรือยาวเกิน → null */
function horgaText_(v, max) {
  if (v === null || v === undefined) return '';
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  var s = String(v).trim();
  return s.length > max ? null : s;
}

/** ตรวจ 1 แถว → { ok, row } หรือ { ok:false, reason } · คืนค่าที่ทำความสะอาดแล้ว */
function horgaCleanDoc_(kind, raw) {
  if (!raw || typeof raw !== 'object') return { ok: false, reason: 'แถวไม่ถูกต้อง' };
  var d = horgaParseDoc_(raw.docNo);
  if (!d) return { ok: false, reason: 'เลขที่เอกสารผิดรูปแบบ' };
  if (kind === 'invoices' ? d.prefix !== 'INV' : d.prefix === 'INV') return { ok: false, reason: kind === 'invoices' ? 'ไม่ใช่เลขใบแจ้งหนี้ (INV)' : 'ไม่ใช่เลขใบเสร็จ (R…)' };
  if (!horgaIsDate_(raw.date)) return { ok: false, reason: 'วันที่ผิดรูปแบบ (ต้องเป็น YYYY-MM-DD)' };
  var room = horgaText_(raw.room, 20), customer = horgaText_(raw.customer, 200), status = horgaText_(raw.horgaStatus, 60);
  if (!room) return { ok: false, reason: 'ห้องว่างหรือไม่ถูกต้อง' };
  if (customer === null) return { ok: false, reason: 'ชื่อลูกค้าไม่ถูกต้องหรือยาวเกิน' };
  if (status === null) return { ok: false, reason: 'สถานะไม่ถูกต้องหรือยาวเกิน' };
  var money = ['totalSatang', 'vatSatang', 'netSatang'];
  for (var i = 0; i < money.length; i++) if (!horgaIsSatang_(raw[money[i]])) return { ok: false, reason: 'ยอดเงินต้องเป็นสตางค์จำนวนเต็ม (' + money[i] + ')' };
  if (!Array.isArray(raw.lines) || raw.lines.length > 200) return { ok: false, reason: 'รายการต้องเป็นรายการ (ไม่เกิน 200)' };
  var lines = [];
  for (var j = 0; j < raw.lines.length; j++) {
    var l = raw.lines[j];
    var label = l && typeof l === 'object' && !Array.isArray(l) ? horgaText_(l.label, 200) : null;
    if (!label) return { ok: false, reason: 'รายการที่ ' + (j + 1) + ' ไม่มีชื่อ' };
    if (!horgaIsSatang_(l.satang)) return { ok: false, reason: 'รายการ "' + label + '" ยอดไม่ใช่สตางค์จำนวนเต็ม' };
    lines.push({ label: label, satang: l.satang });
  }
  var out = {
    docNo: String(raw.docNo), date: String(raw.date), month: d.month, room: room, customer: customer,
    lines: JSON.stringify(lines), totalSatang: raw.totalSatang, vatSatang: raw.vatSatang, netSatang: raw.netSatang, horgaStatus: status
  };
  if (kind === 'invoices') {
    out.elecPrev = horgaText_(raw.elecPrev, 30);
    out.elecCur = horgaText_(raw.elecCur, 30);
    if (out.elecPrev === null || out.elecCur === null) return { ok: false, reason: 'เลขมิเตอร์ไม่ถูกต้องหรือยาวเกิน' };
  } else {
    out.prefix = d.prefix;
  }
  return { ok: true, row: out, doc: d };
}

/* ------------------------------------------------------------------ */
/*  นำเข้า                                                              */
/* ------------------------------------------------------------------ */

/** เลขเอกสารที่ระบบใหม่ออกไปแล้ว (ชุดสำหรับเช็คชน) */
function horgaOwnDocSet_(kind) {
  var set = {};
  var sheet = kind === 'invoices' ? SHEETS.BILL_INVOICES : SHEETS.BILL_PAYMENTS;
  readRows_(sheet).forEach(function (r) { if (r.docNo) set[String(r.docNo)] = true; });
  return set;
}

function horgaSame_(a, b, keys) {
  for (var i = 0; i < keys.length; i++) {
    if (String(a[keys[i]] === null || a[keys[i]] === undefined ? '' : a[keys[i]]) !== String(b[keys[i]] === null || b[keys[i]] === undefined ? '' : b[keys[i]])) return false;
  }
  return true;
}

function horgaImport_(p) {
  requireBillHost_();
  horgaSeqReset_();     // ล้างตัวจำเลขสูงสุด (ดู horgaSeqMap_) — นำเข้าแล้วต้องอ่านค่าใหม่
  p = p || {};
  var kind = String(p.kind || '');
  if (kind === 'billround') return horgaImportBillround_(p);
  if (kind === 'tenants' || kind === 'deposits') return horgaImportTenants_(p, kind);
  if (kind !== 'invoices' && kind !== 'receipts') {
    throw new Error('ไม่รู้จักชนิดข้อมูลที่นำเข้า: ' + kind);
  }
  if (!Array.isArray(p.rows)) throw new Error('ต้องส่งแถวข้อมูลเป็นรายการ');
  if (p.rows.length > HORGA_IMPORT_MAX_ROWS) throw new Error('ส่งได้ครั้งละไม่เกิน ' + HORGA_IMPORT_MAX_ROWS + ' แถว');
  var sheet = kind === 'invoices' ? SHEETS.HORGA_INVOICES : SHEETS.HORGA_RECEIPTS;
  var cols = SCHEMA[sheet].map(function (c) { return c.key; });
  var cmpKeys = cols.filter(function (k) { return k !== 'importedAt' && k !== 'importedBy'; });
  var by = String(p.by || ''), now = nowStamp_();
  var existing = {};
  readRows_(sheet).forEach(function (r) { existing[r.docNo] = r; });
  var own = horgaOwnDocSet_(kind);
  var res = { kind: kind, added: 0, updated: 0, unchanged: 0, skipped: [] };
  var hw = {};   // เดือน → ลำดับสูงสุดที่นำเข้าสำเร็จ (INV หรือ RC)
  p.rows.forEach(function (raw, idx) {
    var key = raw && typeof raw === 'object' && raw.docNo ? String(raw.docNo) : '#' + (idx + 1);
    var c = horgaCleanDoc_(kind, raw);
    if (!c.ok) { res.skipped.push({ key: key, reason: c.reason }); return; }
    var d = c.doc, row = c.row;
    var ownable = kind === 'invoices' || d.prefix === 'RC';
    if (ownable && own[row.docNo]) { res.skipped.push({ key: key, reason: 'เลขนี้ระบบใหม่ออกไปแล้ว' }); return; }
    row.importedAt = now; row.importedBy = by;
    var old = existing[row.docNo];
    if (!old) {
      existing[row.docNo] = insertRow_(sheet, row);
      res.added++;
    } else if (horgaSame_(old, row, cmpKeys)) {
      res.unchanged++;
    } else {
      existing[row.docNo] = updateRow_(sheet, old._row, row);
      res.updated++;
    }
    if (ownable && d.seq > (hw[d.month] || 0)) hw[d.month] = d.seq;
  });
  Object.keys(hw).forEach(function (m) {
    if (kind === 'invoices') billInvHwSet_(m, hw[m]); else billRcHwSet_(m, hw[m]);
  });
  if (kind === 'invoices') {
    var months = {};
    p.rows.forEach(function (raw) { var d = raw && horgaParseDoc_(raw.docNo); if (d) months[d.month] = true; });
    var fill = horgaFillMeters_(horgaMeterSources_(months));
    res.metersAdded = fill.added; res.meterDiffs = fill.diffs; res.meterSkipped = fill.skipped;
  }
  logActivity_('นำเข้าข้อมูลจาก Horga', kind, 'เพิ่ม ' + res.added + ' · อัปเดต ' + res.updated + ' · ไม่เปลี่ยน ' + res.unchanged + ' · ข้าม ' + res.skipped.length);
  return res;
}

/* ------------------------------------------------------------------ */
/*  สรุป + เลขเอกสารต่อจาก Horga                                          */
/* ------------------------------------------------------------------ */

/** เลขสูงสุดของประวัติที่นำเข้า (เทียบแบบข้อความได้ เพราะรูปแบบความยาวคงที่) · wantPrefix = null → ทุกคำนำหน้า */
function horgaStats_(sheet, wantPrefix) {
  var st = { count: 0, minMonth: '', maxMonth: '', maxDocNo: '' };
  readRows_(sheet).forEach(function (r) {
    st.count++;
    var m = String(r.month || '');
    if (m && (!st.minMonth || m < st.minMonth)) st.minMonth = m;
    if (m && m > st.maxMonth) st.maxMonth = m;
    var d = horgaParseDoc_(r.docNo);
    if (d && (!wantPrefix || d.prefix === wantPrefix) && String(r.docNo) > st.maxDocNo) st.maxDocNo = String(r.docNo);
  });
  return st;
}

/** ค่าเสนอ = สูงกว่าระหว่างค่าปัจจุบันกับเลขสูงสุดที่นำเข้า (ไม่เสนอให้ลดลง) */
function horgaSeedPick_(current, imported) {
  current = String(current || ''); imported = String(imported || '');
  return imported && imported > current ? imported : current;
}

function horgaSummary_() {
  requireBillHost_();
  var inv = horgaStats_(SHEETS.HORGA_INVOICES, 'INV');
  var rc = horgaStats_(SHEETS.HORGA_RECEIPTS, 'RC');
  var all = horgaStats_(SHEETS.HORGA_RECEIPTS, null);
  var cfg = billBuildingValues_();
  var curInv = String(cfg.bill_inv_horga_last || ''), curRc = String(cfg.bill_rc_horga_last || '');
  var sugInv = horgaSeedPick_(curInv, inv.maxDocNo), sugRc = horgaSeedPick_(curRc, rc.maxDocNo);
  return {
    invoices: inv,
    receipts: { count: all.count, minMonth: all.minMonth, maxMonth: all.maxMonth, maxRcDocNo: rc.maxDocNo },
    tenants: { count: readRows_(SHEETS.HORGA_TENANTS).length },
    seeds: {
      inv: { current: curInv, suggested: sugInv, needsApply: sugInv !== curInv },
      rc: { current: curRc, suggested: sugRc, needsApply: sugRc !== curRc }
    }
  };
}

/**
 * ตั้ง bill_inv_horga_last / bill_rc_horga_last เป็นค่าเสนอ · ส่งค่าที่หน้าจอเห็นมายืนยัน (inv, rc — ส่งอันไหนตั้งอันนั้น)
 * ไม่ตรงกับที่คำนวณใหม่ตอนนี้ → ปฏิเสธ (ข้อมูลเปลี่ยนระหว่างรอ) · เขียนผ่าน saveBillBuilding_ (ตรวจรูปแบบเดียวกับหน้าตั้งค่า)
 */
function horgaApplyDocSeeds_(p) {
  requireBillHost_();
  p = p || {};
  var sum = horgaSummary_(), patch = {};
  if (p.inv !== undefined && p.inv !== null && p.inv !== '') {
    if (String(p.inv) !== sum.seeds.inv.suggested) throw new Error('เลขใบแจ้งหนี้ที่เสนอเปลี่ยนไปแล้ว — โหลดหน้าใหม่แล้วตรวจอีกครั้ง');
    patch.bill_inv_horga_last = sum.seeds.inv.suggested;
  }
  if (p.rc !== undefined && p.rc !== null && p.rc !== '') {
    if (String(p.rc) !== sum.seeds.rc.suggested) throw new Error('เลขใบเสร็จที่เสนอเปลี่ยนไปแล้ว — โหลดหน้าใหม่แล้วตรวจอีกครั้ง');
    patch.bill_rc_horga_last = sum.seeds.rc.suggested;
  }
  if (!Object.keys(patch).length) throw new Error('ไม่มีเลขที่จะตั้ง');
  return saveBillBuilding_(patch);
}

/* ------------------------------------------------------------------ */
/*  มิเตอร์ไฟ (เติมเฉพาะที่ยังไม่มี · ไม่ทับของเดิม)                         */
/* ------------------------------------------------------------------ */

/** ใบแจ้งหนี้ที่ใช้เป็นแหล่งเลขมิเตอร์ของแต่ละห้อง+เดือนบิล: ไม่ใช่ "แก้ไขบิล" · เลขเอกสารสูงสุด · คืน { 'ห้อง|เดือน': row } */
function horgaPickInvoices_(monthsSet) {
  var pick = {};
  readRows_(SHEETS.HORGA_INVOICES).forEach(function (r) {
    if (monthsSet && !monthsSet[r.month]) return;
    if (String(r.horgaStatus).trim() === 'แก้ไขบิล') return;
    var k = r.room + '|' + r.month;
    if (!pick[k] || String(r.docNo) > String(pick[k].docNo)) pick[k] = r;
  });
  return pick;
}

function horgaMeterSources_(monthsSet) {
  var pick = horgaPickInvoices_(monthsSet), out = [];
  Object.keys(pick).sort().forEach(function (k) {
    var r = pick[k];
    out.push({ key: r.docNo, room: r.room, billMonth: r.month, cur: r.elecCur, note: 'นำเข้าจาก Horga ' + r.docNo });
  });
  return out;
}

/** เลขมิเตอร์จากไฟล์ → { skip: true, reason?: } หรือ { value } · ว่าง/ศูนย์ ข้ามเฉย ๆ · ทศนิยม ข้ามพร้อมเหตุผล (ระบบจดมิเตอร์ใช้เลขเต็มเท่านั้น) */
function horgaMeterValue_(raw) {
  var t = raw === null || raw === undefined ? '' : String(raw).replace(/[\s,]/g, '');
  if (t === '') return { skip: true };
  if (!/^\d+(\.\d+)?$/.test(t)) return { skip: true, reason: 'เลขมิเตอร์ไม่ใช่ตัวเลข' };
  var n = Number(t);
  if (n === 0) return { skip: true };
  if (Math.floor(n) !== n) return { skip: true, reason: 'เลขมิเตอร์เป็นทศนิยม (ระบบจดมิเตอร์ใช้เลขเต็ม) ไม่เติม' };
  if (n > 999999999) return { skip: true, reason: 'เลขมิเตอร์มากเกินไป' };
  return { value: n };
}

/** วันสุดท้ายของเดือน 'YYYY-MM' (วันที่อ่านเลขของเลขที่เติม — อยู่ในเดือนใช้งาน) */
function horgaLastDay_(month) {
  var y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7)), d = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return month + '-' + (d < 10 ? '0' : '') + d;
}

/** items: [{ key, room, billMonth, cur, note }] → { added, diffs, skipped } */
function horgaFillMeters_(items) {
  var out = { added: 0, diffs: [], skipped: [] };
  if (!items.length) return out;
  var rooms = {};
  readRows_(SHEETS.ROOMS).forEach(function (r) { rooms[String(r.room)] = r; });
  var have = {};   // ห้อง|ไฟ|เดือนใช้งาน → แถวประจำเดือน (ถ้ามี) หรือ true
  readRows_(SHEETS.BILL_METERS).forEach(function (m) {
    if (m.kind !== 'ไฟ') return;
    var k = m.room + '|' + m.month;
    if (m.type === 'ประจำเดือน') have[k] = m; else if (!have[k]) have[k] = true;
  });
  var pts = {};   // ห้อง → จุดอ่านไฟทั้งหมด (ของเดิม + ที่เพิ่งเติม) ไว้ตรวจหน่วยติดลบ/เลขวนแบบเดียวกับตอนบันทึก
  readRows_(SHEETS.BILL_METERS).forEach(function (m) { if (m.kind === 'ไฟ') (pts[String(m.room)] = pts[String(m.room)] || []).push(m); });
  var nowIso = new Date().toISOString();
  items.forEach(function (it) {
    var v = horgaMeterValue_(it.cur);
    if (v.skip) { if (v.reason) out.skipped.push({ key: it.key, reason: v.reason }); return; }
    var roomRow = rooms[it.room];
    if (!roomRow) { out.skipped.push({ key: it.key, reason: 'ไม่มีห้อง ' + it.room + ' ในทะเบียนห้อง' }); return; }
    var use = billMonthAdd_(it.billMonth, -1), k = it.room + '|' + use, ex = have[k];
    if (ex) {
      if (ex !== true && billMeterHasValue_(ex.value) && Number(ex.value) !== v.value) out.diffs.push({ room: it.room, month: use, system: Number(ex.value), horga: v.value });
      return;
    }
    var cand = { id: uid_('MTR'), room: it.room, kind: 'ไฟ', month: use, type: 'ประจำเดือน', value: v.value, rolloverAt: null,
      readAt: horgaLastDay_(use), status: roomRow.status, photo: '', note: it.note, history: '', updatedBy: 'Horga', updatedAt: nowIso };
    var work = (pts[it.room] || []).concat([cand]), writes = {};
    writes[cand.id] = { obj: cand };
    var bad = billMeterRolloverProblem_(work, writes), neg = '';
    if (!bad) {
      var chk = {};
      work.forEach(function (q) { if (q.type === 'ประจำเดือน' && billMeterHasValue_(q.value) && String(q.month) >= use) chk[String(q.month)] = true; });
      Object.keys(chk).sort().forEach(function (m) { if (!neg && billMeterUnits_(work, m).negative) neg = m; });
    }
    if (bad || neg) {
      out.skipped.push({ key: it.key, reason: 'ห้อง ' + it.room + ' ' + use + ': เลขจาก Horga ' + v.value + ' ทำให้หน่วย' + (neg ? 'ติดลบ (รอบ ' + neg + ')' : 'ผิดปกติ (เลขวนกลับ)') + ' เมื่อเทียบกับเลขที่มีอยู่ — ไม่เติม' });
      return;
    }
    insertRow_(SHEETS.BILL_METERS, cand);
    pts[it.room] = work;
    have[k] = true;
    out.added++;
  });
  return out;
}

/* ------------------------------------------------------------------ */
/*  บิลค่าเช่ารอบล่าสุด (billround)                                       */
/* ------------------------------------------------------------------ */

function horgaImportBillround_(p) {
  if (!Array.isArray(p.rows)) throw new Error('ต้องส่งแถวข้อมูลเป็นรายการ');
  if (p.rows.length > HORGA_IMPORT_MAX_ROWS) throw new Error('ส่งได้ครั้งละไม่เกิน ' + HORGA_IMPORT_MAX_ROWS + ' แถว');
  var res = { kind: 'billround', added: 0, updated: 0, unchanged: 0, skipped: [], metersAdded: 0, meterDiffs: [], meterSkipped: [], totalMismatches: [] };
  var items = [], clean = [], months = {};
  p.rows.forEach(function (raw, idx) {
    var room = raw && typeof raw === 'object' ? horgaText_(raw.room, 20) : null;
    var key = (room || '#') + ' ' + (raw && raw.month || '#' + (idx + 1));
    if (!room) { res.skipped.push({ key: key, reason: 'ห้องว่างหรือยาวเกิน' }); return; }
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(raw.month))) { res.skipped.push({ key: key, reason: 'เดือนบิลผิดรูปแบบ (YYYY-MM)' }); return; }
    if (!horgaIsSatang_(raw.totalSatang)) { res.skipped.push({ key: key, reason: 'ยอดรวมต้องเป็นสตางค์จำนวนเต็ม' }); return; }
    months[raw.month] = true;
    clean.push({ room: room, month: String(raw.month), total: raw.totalSatang });
    items.push({ key: key, room: room, billMonth: String(raw.month), cur: raw.elecCur, note: 'นำเข้าจาก Horga (บิลรอบล่าสุด)' });
  });
  var fill = horgaFillMeters_(items);
  res.metersAdded = fill.added; res.meterDiffs = fill.diffs; res.meterSkipped = fill.skipped;
  var pick = horgaPickInvoices_(months);
  clean.forEach(function (c) {
    var inv = pick[c.room + '|' + c.month];
    if (!inv || Number(inv.totalSatang) !== c.total) res.totalMismatches.push({ room: c.room, month: c.month, billround: c.total, invoice: inv ? Number(inv.totalSatang) : null });
  });
  logActivity_('นำเข้าข้อมูลจาก Horga', 'billround', 'มิเตอร์เติม ' + res.metersAdded + ' · ต่าง ' + res.meterDiffs.length + ' · ยอดไม่ตรง ' + res.totalMismatches.length);
  return res;
}

/* ------------------------------------------------------------------ */
/*  ผู้เช่า / เงินประกัน (HorgaTenants · ข้อมูลส่วนบุคคล)                    */
/* ------------------------------------------------------------------ */

var HORGA_TEXT_FIELDS = { endDate: 'D', birthDate: 'D', name: 200, nickname: 100, phone: 'P', nationality: 60, idCard: 'I', address: 500, email: 200, facebook: 200, lineId: 100,
  workplace: 200, faculty: 200, department: 200, yearPosition: 100, studentId: 60, emergencyName: 200, emergencyRelation: 100, emergencyPhone: 'P', keycard: 100, note: 500 };
var HORGA_DEPOSIT_TEXT = { endDate: 'D', depositDate: 'D', moveOutDate: 'D', depositDocNo: 40, tenancyStatus: 'S', note: 500 };
var HORGA_DEPOSIT_MONEY = ['depositSatang', 'depositPaidSatang', 'refundSatang', 'forfeitSatang'];
var HORGA_TENANCY = ['เช่าอยู่', 'ย้ายออก'];

function horgaBlank_(v) { return v === null || v === undefined || (typeof v === 'string' && v.trim() === ''); }

/** อ่านช่องข้อความตามชนิด (D วันที่ · P เบอร์ · I บัตรประชาชน · S สถานะเช่า · ตัวเลข = ความยาวสูงสุด) → { value } | { drop, warn } | { fail } */
function horgaCleanField_(spec, raw) {
  if (horgaBlank_(raw)) return { value: '' };
  if (spec === 'D') return horgaIsDate_(raw) ? { value: String(raw) } : { fail: 'วันที่ผิดรูปแบบ (YYYY-MM-DD)' };
  var t = horgaText_(raw, 1000);
  if (t === null) return { fail: 'ข้อมูลไม่ใช่ข้อความ' };
  if (spec === 'P') {
    var ph = t.replace(/[\s\-().]/g, '');
    return /^\+?\d{6,20}$/.test(ph) ? { value: ph } : { drop: true, warn: 'เบอร์โทรไม่ถูกต้อง ไม่เก็บ' };
  }
  if (spec === 'I') {
    var id = t.replace(/[\s-]/g, '');
    return /^\d{13}$/.test(id) ? { value: id } : { drop: true, warn: 'เลขบัตรประชาชนต้องเป็นเลข 13 หลัก ไม่เก็บ' };
  }
  if (spec === 'S') return HORGA_TENANCY.indexOf(t) >= 0 ? { value: t } : { fail: 'สถานะต้องเป็น เช่าอยู่ หรือ ย้ายออก' };
  return t.length > spec ? { fail: 'ข้อความยาวเกิน ' + spec } : { value: t };
}

function horgaCleanSatang_(v) {
  if (horgaBlank_(v)) return { value: null };
  return horgaIsSatang_(v) ? { value: v } : { fail: 'ยอดเงินต้องเป็นสตางค์จำนวนเต็ม' };
}

/** ตรวจแถวผู้เช่า/ประกัน → { ok, patch, warns, id } · patch มีเฉพาะช่องที่ไม่ว่าง */
function horgaCleanTenant_(kind, raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, reason: 'แถวไม่ถูกต้อง' };
  var room = horgaText_(raw.room, 20);
  if (!room) return { ok: false, reason: 'ห้องว่างหรือไม่ถูกต้อง' };
  if (!horgaIsDate_(raw.startDate)) return { ok: false, reason: 'วันเริ่มสัญญาว่างหรือผิดรูปแบบ (YYYY-MM-DD)' };
  var patch = {}, warns = [], specs = kind === 'tenants' ? HORGA_TEXT_FIELDS : HORGA_DEPOSIT_TEXT, k, c;
  if (kind === 'deposits') {
    c = horgaCleanField_(200, raw.tenantName);
    if (c.fail) return { ok: false, reason: 'tenantName: ' + c.fail };
    if (c.value) patch.name = c.value;
    for (var i = 0; i < HORGA_DEPOSIT_MONEY.length; i++) {
      c = horgaCleanSatang_(raw[HORGA_DEPOSIT_MONEY[i]]);
      if (c.fail) return { ok: false, reason: HORGA_DEPOSIT_MONEY[i] + ': ' + c.fail };
      if (c.value !== null) patch[HORGA_DEPOSIT_MONEY[i]] = c.value;
    }
  } else {
    if (!horgaBlank_(raw.contractMonths)) {
      if (typeof raw.contractMonths !== 'number' || Math.floor(raw.contractMonths) !== raw.contractMonths || raw.contractMonths < 0 || raw.contractMonths > 600) return { ok: false, reason: 'อายุสัญญาต้องเป็นจำนวนเต็มเดือน' };
      patch.contractMonths = raw.contractMonths;
    }
    if (!horgaBlank_(raw.vehicles)) {
      if (!Array.isArray(raw.vehicles) || raw.vehicles.length > 3) return { ok: false, reason: 'ยานพาหนะต้องเป็นรายการไม่เกิน 3 คัน' };
      var vs = raw.vehicles.filter(function (x) { return x && (typeof x === 'string' || typeof x === 'object'); });
      var js = JSON.stringify(vs);
      if (js.length > 2000) return { ok: false, reason: 'ข้อมูลยานพาหนะยาวเกิน' };
      if (vs.length) patch.vehicles = js;
    }
  }
  for (k in specs) {
    c = horgaCleanField_(specs[k], raw[k]);
    if (c.fail) return { ok: false, reason: k + ': ' + c.fail };
    if (c.drop) warns.push(k + ': ' + c.warn);
    else if (c.value !== '') patch[k] = c.value;
  }
  return { ok: true, id: room + '|' + raw.startDate, room: room, startDate: String(raw.startDate), patch: patch, warns: warns };
}

function horgaImportTenants_(p, kind) {
  if (!Array.isArray(p.rows)) throw new Error('ต้องส่งแถวข้อมูลเป็นรายการ');
  if (p.rows.length > HORGA_IMPORT_MAX_ROWS) throw new Error('ส่งได้ครั้งละไม่เกิน ' + HORGA_IMPORT_MAX_ROWS + ' แถว');
  if (kind === 'tenants' && !p.rows.length) throw new Error('ไฟล์ผู้เช่าว่าง — ไม่นำเข้า (จะทำให้ไม่มีผู้เช่าปัจจุบัน)');
  var sheet = SHEETS.HORGA_TENANTS, cols = SCHEMA[sheet].map(function (c) { return c.key; });
  var cmpKeys = cols.filter(function (k) { return k !== 'importedAt' && k !== 'importedBy'; });
  var by = String(p.by || ''), now = nowStamp_();
  var existing = {};
  readRows_(sheet).forEach(function (r) { existing[r.id] = r; });
  var res = { kind: kind, added: 0, updated: 0, unchanged: 0, skipped: [], warnings: [] };
  var inList = {};
  p.rows.forEach(function (raw, idx) {
    var key = raw && typeof raw === 'object' && !Array.isArray(raw) && raw.room && raw.startDate ? String(raw.room).trim() + '|' + raw.startDate : '#' + (idx + 1);
    var c = horgaCleanTenant_(kind, raw);
    if (!c.ok) { res.skipped.push({ key: key, reason: c.reason }); return; }
    c.warns.forEach(function (w) { res.warnings.push({ key: c.id, reason: w }); });
    inList[c.id] = true;
    var old = existing[c.id], base = old ? horgaCopy_(old) : { id: c.id, room: c.room, startDate: c.startDate, inCurrentList: false };
    var row = horgaCopy_(base);
    Object.keys(c.patch).forEach(function (k) {
      if (kind === 'deposits' && k === 'name' && !horgaBlank_(row.name)) return;   // ชื่อจากไฟล์ผู้เช่าเป็นหลัก
      row[k] = c.patch[k];
    });
    if (kind === 'tenants') {
      row.inCurrentList = true;
      if (horgaBlank_(row.tenancyStatus)) row.tenancyStatus = 'เช่าอยู่';
    }
    cols.forEach(function (k) { if (!(k in row)) row[k] = ''; });
    if (!old) {
      row.importedAt = now; row.importedBy = by;
      existing[c.id] = insertRow_(sheet, row); res.added++;
    } else if (horgaSame_(old, row, cmpKeys)) {
      res.unchanged++;
    } else {
      row.importedAt = now; row.importedBy = by;
      existing[c.id] = updateRow_(sheet, old._row, row); res.updated++;
    }
  });
  if (kind === 'tenants') {
    res.leftList = 0;
    // มีแถวถูกข้าม (ตรวจไม่ผ่าน) = ไม่รู้ว่าห้องไหนยังอยู่จริง → ไม่ตั้ง inCurrentList=false ให้ใครเลย (กันห้องที่แถวเสียหลุดจากรายการปัจจุบัน)
    if (res.skipped.length) res.warnings.push({ key: '', reason: 'มีแถวที่ถูกข้าม จึงไม่อัปเดตรายการผู้เช่าปัจจุบัน (ห้องที่ไม่อยู่ในไฟล์ยังคงสถานะเดิม) — แก้ไฟล์แล้วนำเข้าใหม่' });
    else Object.keys(existing).forEach(function (id) {
      var r = existing[id];
      if (inList[id] || r.inCurrentList !== true) return;
      var row = horgaCopy_(r); row.inCurrentList = false; delete row._row;
      existing[id] = updateRow_(sheet, r._row, row); res.leftList++;
    });
  }
  logActivity_('นำเข้าข้อมูลจาก Horga', kind, 'เพิ่ม ' + res.added + ' · อัปเดต ' + res.updated + ' · ไม่เปลี่ยน ' + res.unchanged + ' · ข้าม ' + res.skipped.length);   // ไม่ใส่ชื่อ/เลขบัตรลงประวัติ
  return res;
}

function horgaCopy_(r) {
  var o = {};
  Object.keys(r).forEach(function (k) { if (k !== '_row') o[k] = r[k]; });
  return o;
}

/* ------------------------------------------------------------------ */
/*  เทียบผู้เช่ากับผังห้อง (ADMIN)                                         */
/* ------------------------------------------------------------------ */

function horgaCurrentByRoom_() {
  var cur = {};
  readRows_(SHEETS.HORGA_TENANTS).forEach(function (t) {
    if (t.inCurrentList !== true) return;
    var o = cur[t.room];
    if (!o || String(t.startDate) > String(o.startDate)) cur[t.room] = t;
  });
  return cur;
}

function horgaNorm_(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }
function horgaDigits_(s) { return String(s || '').replace(/\D/g, ''); }

function horgaRooms_() {
  requireBillHost_();
  var cur = horgaCurrentByRoom_();
  return readRows_(SHEETS.ROOMS).map(function (r) {
    var t = cur[String(r.room)];
    var out = { room: String(r.room), roomStatus: r.status, system: { tenant: r.tenant || '', phone: r.phone || '' }, horga: null, state: 'missing', nameSame: null, phoneSame: null };
    if (t) {
      out.horga = { name: t.name || '', phone: t.phone || '', startDate: t.startDate };
      out.nameSame = horgaNorm_(t.name) === horgaNorm_(r.tenant);
      out.phoneSame = horgaBlank_(t.phone) || horgaDigits_(t.phone) === horgaDigits_(r.phone);
      out.state = out.nameSame && out.phoneSame ? 'same' : 'different';
    }
    return out;
  });
}

/** อัปเดตเฉพาะ tenant + phone ของห้องนั้น (เบอร์ว่างใน Horga → คงเบอร์เดิม) ผ่าน updateRow_ เหมือน saveRoom_ (จดคิวซิงก์ให้เอง) */
function horgaApplyRoom_(p) {
  requireBillHost_();
  var room = horgaText_(p && p.room, 20);
  if (!room) throw new Error('ต้องระบุห้อง');
  var t = horgaCurrentByRoom_()[room];
  if (!t || horgaBlank_(t.name)) throw new Error('ห้อง ' + room + ' ไม่มีผู้เช่าปัจจุบันจาก Horga');
  var found = findRow_(SHEETS.ROOMS, room, 'room');
  if (!found) throw new Error('ไม่พบห้อง ' + room + ' ในทะเบียนห้อง');
  var next = Object.assign({}, found, { tenant: t.name, phone: horgaBlank_(t.phone) ? found.phone : t.phone, updatedAt: new Date() });
  logActivity_('แก้ไขข้อมูลห้อง', room, 'อัปเดตชื่อ/เบอร์จาก Horga');
  var saved = updateRow_(SHEETS.ROOMS, found._row, next);
  return { room: room, tenant: saved.tenant, phone: saved.phone };
}

/* ------------------------------------------------------------------ */
/*  อ่านประวัติ (ทุกบทบาทที่เข้าสู่ระบบ) · ปิดข้อมูลส่วนบุคคลที่เซิร์ฟเวอร์       */
/* ------------------------------------------------------------------ */

/** ชื่อต้น + อักษรแรกของนามสกุล + "…" · ชื่อคำเดียว → อักษรแรก + "…" */
function horgaMaskName_(name) {
  var parts = horgaNorm_(name).split(' ').filter(String);
  if (!parts.length) return '';
  if (parts.length === 1) return parts[0].charAt(0) + '…';
  return parts[0] + ' ' + parts[1].charAt(0) + '…';
}

/** '•••' + 4 ตัวท้าย · สั้นกว่า/เท่ากับ 4 ตัว → '•••' อย่างเดียว */
function horgaMaskDigits_(v) {
  var d = horgaDigits_(v);
  if (!d) return '';
  return d.length <= 4 ? '•••' : '•••' + d.slice(-4);
}

var HORGA_TENANT_MASKED_KEEP = ['id', 'room', 'startDate', 'endDate', 'contractMonths', 'tenancyStatus', 'inCurrentList',
  'depositSatang', 'depositDate', 'depositDocNo', 'depositPaidSatang', 'refundSatang', 'forfeitSatang', 'moveOutDate'];

function horgaViewTenants_(role) {
  requireBillHost_();
  var admin = role === ROLE.ADMIN;
  return readRows_(SHEETS.HORGA_TENANTS).map(function (r) {
    var o = {};
    if (admin) { Object.keys(r).forEach(function (k) { if (k !== '_row') o[k] = r[k]; }); return o; }
    HORGA_TENANT_MASKED_KEEP.forEach(function (k) { o[k] = r[k]; });
    o.name = horgaMaskName_(r.name);
    o.phone = horgaMaskDigits_(r.phone);
    o.idCard = horgaMaskDigits_(r.idCard);
    o.emergencyPhone = horgaMaskDigits_(r.emergencyPhone);
    return o;
  }).sort(function (a, b) { return a.room < b.room ? -1 : a.room > b.room ? 1 : (a.startDate < b.startDate ? 1 : -1); });
}

function horgaTypeLabel_(kind, prefix) {
  if (kind === 'invoice') return 'ค่าเช่ารายเดือน';
  return prefix === 'RC' ? 'ค่าเช่า' : prefix === 'RD' ? 'ค่าประกัน' : prefix;
}

/** ประวัติบัญชี Horga {type:'invoice'|'receipt', from, to, q} — สิทธิ์และการแสดงชื่อเหมือนรายการบิลในระบบ (ทุกบทบาทที่เข้าสู่ระบบ) */
function horgaViewDocs_(p) {
  requireBillHost_();
  p = p || {};
  var kind = p.type === 'receipt' ? 'receipt' : p.type === 'invoice' ? 'invoice' : '';
  if (!kind) throw new Error('ชนิดเอกสารต้องเป็น invoice หรือ receipt');
  var from = horgaBlank_(p.from) ? '' : String(p.from), to = horgaBlank_(p.to) ? '' : String(p.to);
  if ((from && !horgaIsDate_(from)) || (to && !horgaIsDate_(to))) throw new Error('วันที่ผิดรูปแบบ (YYYY-MM-DD)');
  var q = String(p.q || '').trim().toLowerCase();
  var rows = readRows_(kind === 'invoice' ? SHEETS.HORGA_INVOICES : SHEETS.HORGA_RECEIPTS).filter(function (r) {
    if (from && r.date < from) return false;
    if (to && r.date > to) return false;
    if (q && (String(r.docNo) + ' ' + r.room + ' ' + r.customer).toLowerCase().indexOf(q) < 0) return false;
    return true;
  }).map(function (r) {
    var prefix = horgaParseDoc_(r.docNo) ? horgaParseDoc_(r.docNo).prefix : '';
    return { docNo: r.docNo, date: r.date, month: r.month, room: r.room, customer: r.customer, type: horgaTypeLabel_(kind, prefix), prefix: prefix,
      lines: billInvParse_(r.lines, []), totalSatang: r.totalSatang, vatSatang: r.vatSatang, netSatang: r.netSatang,
      horgaStatus: r.horgaStatus, status: horgaDisplayStatus_(kind, r), imported: true };
  });
  rows.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : (a.docNo < b.docNo ? 1 : -1); });
  return { type: kind, rows: rows };
}

/* ------------------------------------------------------------------ */
/*  ต่อเข้ารายงาน 1g (billReportSources_)                                  */
/* ------------------------------------------------------------------ */

var HORGA_LINE_KEYS = { 'ค่าเช่าห้อง': 'rent', 'ค่าเช่าเฟอร์นิเจอร์': 'furniture', 'ค่าเฟอร์นิเจอร์': 'furniture',
  'ค่าไฟฟ้า': 'elec', 'ค่าน้ำ': 'water', 'ค่าน้ำประปา': 'water' };

/** เลขมิเตอร์ไฟจากไฟล์ → หน่วยที่ใช้ (ใช้เฉพาะเมื่อทั้งสองเลขเป็นตัวเลขและเลขล่าสุด ≥ เลขก่อน) · ไม่ได้ → null */
function horgaElecUnits_(prev, cur) {
  var a = horgaMeterNum_(prev), b = horgaMeterNum_(cur);
  return a !== null && b !== null && b >= a ? Math.round((b - a) * 100) / 100 : null;
}
function horgaMeterNum_(v) {
  var t = String(v === null || v === undefined ? '' : v).replace(/[\s,]/g, '');
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}

/**
 * ใบแจ้งหนี้ Horga ในรูปแถวบิลที่รายงาน 1g ใช้ (source:'horga') · ไม่นำ "แก้ไขบิล"
 * ไม่นับซ้ำ: ห้อง+เดือนที่ระบบใหม่มีบิล "ออกแล้ว" อยู่แล้ว → ใช้ของระบบใหม่ ทิ้งของ Horga (ร่าง/ยกเลิกไม่บัง)
 * horgaSettled = จ่ายแล้วตามสถานะที่แสดง (ชำระแล้ว (Horga) / จ่ายแล้ว (นำเข้า)) — บิล Horga ไม่มีรายการตัดเงิน จึงใช้ค่านี้แทนยอดรับ
 * รายการบิล: ชื่อ → key (ค่าเช่า/เฟอร์ฯ/ไฟ/น้ำ) · อื่น ๆ เป็นคอลัมน์ของตัวเอง key 'horga:<ชื่อ>' (ยอดติดลบรวมได้ถูกต้อง)
 */
function horgaReportInvoices_(newInvoices) {
  var taken = {};
  newInvoices.forEach(function (r) { if (r.status === 'ออกแล้ว') taken[r.room + '|' + r.month] = true; });
  var out = [];
  readRows_(SHEETS.HORGA_INVOICES).forEach(function (r) {
    if (String(r.horgaStatus).trim() === 'แก้ไขบิล' || taken[r.room + '|' + r.month]) return;
    var units = horgaElecUnits_(r.elecPrev, r.elecCur);
    var lines = billInvParse_(r.lines, []).map(function (l) {
      var key = HORGA_LINE_KEYS[l.label] || 'horga:' + l.label;
      var o = { key: key, kind: HORGA_LINE_KEYS[l.label] || 'other', label: l.label, satang: l.satang };
      if (key === 'elec' && units !== null) o.meter = { units: units };
      return o;
    });
    var st = horgaDisplayStatus_('invoice', r);
    out.push({ id: 'HORGA-' + r.docNo, status: 'ออกแล้ว', month: r.month, room: r.room, tenant: r.customer, docNo: r.docNo, issueDate: r.date,
      lines: JSON.stringify(lines), total: r.netSatang, source: 'horga', horgaStatus: st, horgaSettled: st === 'ชำระแล้ว (Horga)' || st === 'จ่ายแล้ว (นำเข้า)' });
  });
  return out;
}


/* ══════════════════════════════════════════════════════════════
   Tenancy.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * Tenancy.gs — ทะเบียนผู้เช่า (Tenants) + การเข้าพัก/สัญญา (Tenancies) (เฟส 2a ขั้นที่ 1: ฝั่งเซิร์ฟเวอร์)
 * ตารางอยู่บน Cloudflare อย่างเดียว (ไม่ซิงก์) · เงินเป็นสตางค์จำนวนเต็ม · วันที่เป็นข้อความ YYYY-MM-DD (ไม่พึ่ง Date เพื่อไม่ให้เขตเวลาเพี้ยน)
 * การเข้าพักผูกกับบิล/ใบเสร็จผ่าน tenancyId (ดู billSameParty_ ใน BillPayments.gs) — ยอดค้าง/เครดิต/ค่าปรับผูกกับการเข้าพัก ไม่ใช่ห้อง
 * ทะเบียนห้อง (ชีต Rooms ที่ซิงก์) ถูกเขียนตามการเข้าพัก active ด้วยคอลัมน์เดิมเท่านั้น (tenant phone moveIn status)
 */

var TENANCY_ACTIVE = 'active';
var TENANCY_ENDED = 'ended';
var TENANCY_VOID_REASON = 'ยกเลิกการย้ายห้อง';      // การเข้าพักห้องใหม่ที่ถูกย้อนการย้ายห้อง — จบแบบ "ว่างเปล่า" ไม่ลบแถว (ไม่แสดงในประวัติ/บิล/รายงาน)
function tenancyVoid_(t) { return !!t && t.status === 'ended' && String(t.endReason || '') === TENANCY_VOID_REASON; }
var TENANCY_ST_OK = 'ยังไม่หมดสัญญา';
var TENANCY_ST_NEAR = 'ใกล้หมดสัญญา';
var TENANCY_ST_EXPIRED = 'หมดสัญญาแล้ว';
var TENANCY_ST_NOEND = 'ไม่มีวันสิ้นสุด';
var TENANCY_WARN_DEFAULT = 60;
var TENANCY_MIGRATED_PROP = 'TENANCY_MIGRATED_AT';
var TENANCY_REMOVED_PROP = 'TENANCY_REMOVED_HORGA';
var TENANCY_HISTORY_MAX = 30;
var TENANCY_REASON_MIN = 3;

/** ช่องของ Tenants + วิธีตรวจ (ตัวเลข = ความยาวสูงสุด · D วันที่ · P เบอร์ · I บัตรประชาชน) — ตรวจด้วย horgaCleanField_ ตัวเดียวกับนำเข้า */
var TENANT_TEXT_SPECS = { prefix: 30, name: 200, nickname: 100, phone: 'P', idCard: 'I', birthDate: 'D', nationality: 60, address: 500, email: 200, facebook: 200, lineId: 100,
  workplace: 200, faculty: 200, department: 200, yearPosition: 100, studentId: 60, emergencyName: 200, emergencyPhone: 'P', emergencyRelation: 100, keycard: 100, note: 500 };

/** ข้อมูลส่วนบุคคล — ตัดออกจากไฟล์สำรองที่ส่ง Drive (ตัดคีย์ทิ้งทั้งช่อง) · เหลือ: id source horgaTenantId วันที่/ผู้สร้าง-ผู้แก้ */
var TENANT_PRIVATE_KEYS = ['prefix', 'name', 'nickname', 'phone', 'idCard', 'birthDate', 'nationality', 'address', 'email', 'facebook', 'lineId',
  'workplace', 'faculty', 'department', 'yearPosition', 'studentId', 'emergencyName', 'emergencyPhone', 'emergencyRelation', 'vehicles', 'keycard', 'note'];

/* ------------------------------------------------------------------ */
/*  ข้อมูลส่วนบุคคล: ไฟล์สำรอง · ปิดบังตามบทบาท                              */
/* ------------------------------------------------------------------ */

function tenantBackupRow_(row) {
  var c = {};
  Object.keys(row).forEach(function (k) { if (TENANT_PRIVATE_KEYS.indexOf(k) < 0) c[k] = row[k]; });
  return c;
}

/** กู้ Tenants จากไฟล์สำรองแบบตัดช่องส่วนบุคคล: แถวที่ไม่มีช่องเหล่านั้นคงค่าเดิมที่เก็บอยู่ (ตามรหัสแถว) */
function tenantRestoreKeepPrivate_(incoming) {
  var have = {};
  readRows_(SHEETS.TENANTS).forEach(function (r) { have[String(r.id)] = r; });
  return incoming.map(function (row) {
    var old = have[String(row.id)], c = {};
    Object.keys(row).forEach(function (k) { c[k] = row[k]; });
    if (old) TENANT_PRIVATE_KEYS.forEach(function (k) { if (!(k in c)) c[k] = old[k]; });
    return c;
  });
}

/** มุมมองผู้เช่า (คน): ผู้ดูแลเห็นเต็ม · คนอื่นเห็นชื่อ (ย่อ) ชื่อเล่น เบอร์ 4 ตัวท้าย เท่านั้น */
function tenantView_(r, admin) {
  if (!r) return null;
  var o = {};
  if (admin) {
    Object.keys(r).forEach(function (k) { if (k !== '_row') o[k] = r[k]; });
    o.vehicles = billInvParse_(r.vehicles, []);
    return o;
  }
  ['id', 'source', 'horgaTenantId', 'createdAt', 'updatedAt'].forEach(function (k) { o[k] = r[k]; });
  o.name = horgaMaskName_(r.name);
  o.nickname = r.nickname || '';
  o.phone = horgaMaskDigits_(r.phone);
  return o;
}

/* ------------------------------------------------------------------ */
/*  วันที่ (ข้อความ YYYY-MM-DD)                                          */
/* ------------------------------------------------------------------ */

function tenIsDate_(s) { return horgaIsDate_(String(s === null || s === undefined ? '' : s)); }

function tenParse_(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
  return m ? { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) } : null;
}

function tenIso_(y, m, d) { return y + '-' + billInvPad_(m) + '-' + billInvPad_(d); }

/** เลขวันนับต่อเนื่อง (billInvDayNum_) → วันที่ */
function tenFromDayNum_(n) {
  var a = n + 32044, b = Math.floor((4 * a + 3) / 146097), c = a - Math.floor(146097 * b / 4);
  var d = Math.floor((4 * c + 3) / 1461), e = c - Math.floor(1461 * d / 4), m = Math.floor((5 * e + 2) / 153);
  return { d: e - Math.floor((153 * m + 2) / 5) + 1, m: m + 3 - 12 * Math.floor(m / 10), y: 100 * b + d - 4800 + Math.floor(m / 10) };
}

function tenDayNum_(iso) {
  var p = tenParse_(iso);
  return p ? billInvDayNum_(p.y, p.m, p.d) : null;
}

function tenAddDays_(iso, n) {
  var p = tenParse_(iso);
  if (!p) return '';
  var r = tenFromDayNum_(billInvDayNum_(p.y, p.m, p.d) + n);
  return tenIso_(r.y, r.m, r.d);
}

/**
 * วันสิ้นสุดสัญญา (นับรวมวันสุดท้าย) = วันครบรอบหลังจบ N เดือน ลบ 1 วัน · 15 ม.ค. 2026 + 12 เดือน → 14 ม.ค. 2027
 * เริ่มวันที่ 1 → วันสุดท้ายของเดือนก่อนวันครบรอบ · เริ่มปลายเดือน/29 ก.พ. → ไม่ล้นเดือนปลายทาง (31 ม.ค. + 1 เดือน → 28 ก.พ.)
 */
function tenContractEnd_(startIso, months) {
  var p = tenParse_(startIso), n = Math.floor(Number(months));
  if (!p || !isFinite(n) || n < 1) return '';
  var total = p.y * 12 + (p.m - 1) + n;
  if (p.d > 1) {
    var y = Math.floor(total / 12), m = total % 12 + 1;
    return tenIso_(y, m, Math.min(p.d - 1, billInvDaysIn_(y, m)));
  }
  var py = Math.floor((total - 1) / 12), pm = (total - 1) % 12 + 1;
  return tenIso_(py, pm, billInvDaysIn_(py, pm));
}

/* ------------------------------------------------------------------ */
/*  อ่านการเข้าพัก                                                       */
/* ------------------------------------------------------------------ */

function tenText_(v) { return String(v === null || v === undefined ? '' : v); }

function tenancyRoomRows_(room, rows) {
  var r = String(room);
  return (rows || readRows_(SHEETS.TENANCIES)).filter(function (t) { return String(t.room) === r && !tenancyVoid_(t); });
}

/** การเข้าพัก active ของห้อง (ไม่มี → null) */
function tenancyActive_(room, rows) {
  var found = null;
  tenancyRoomRows_(room, rows).forEach(function (t) { if (t.status === TENANCY_ACTIVE && !found) found = t; });
  return found;
}

/** ช่วงวันที่ของการเข้าพัก [เริ่ม, สิ้นสุด] · active = ไม่มีวันสิ้นสุด (ยังอยู่) · ended ไม่มีวันย้ายออก → ใช้วันสิ้นสุดสัญญา → วันเริ่ม */
function tenancyRange_(t) {
  var start = tenText_(t.moveInDate || t.contractStart);
  var end = t.status === TENANCY_ACTIVE ? '' : tenText_(t.moveOutDate || t.contractEnd || start);
  if (t.status === TENANCY_ACTIVE && t.moveOutDate) end = tenText_(t.moveOutDate);
  return { start: start, end: end };
}

/** การเข้าพักของห้องที่ครอบวันที่ iso (หลายอัน → เริ่มล่าสุด) · ไม่มี → null */
function tenancyAt_(room, iso, rows) {
  var hit = null;
  tenancyRoomRows_(room, rows).forEach(function (t) {
    var g = tenancyRange_(t);
    if ((g.start && g.start > iso) || (g.end && g.end < iso)) return;
    if (!hit || g.start > tenancyRange_(hit).start) hit = t;
  });
  return hit;
}

function tenancyWarnDays_() {
  var n = Number(billBuildingValues_().tenancy_expiry_warn_days);
  return isFinite(n) && n >= 0 ? Math.floor(n) : TENANCY_WARN_DEFAULT;
}

/** สถานะสัญญา (คำนวณสด ไม่เก็บ) · เฉพาะที่ยังอยู่ (active) — จบแล้ว → '' */
function tenancyContractStatus_(t, today, warnDays) {
  if (t.status !== TENANCY_ACTIVE) return '';
  if (!tenIsDate_(t.contractEnd)) return TENANCY_ST_NOEND;
  var days = tenDayNum_(t.contractEnd) - tenDayNum_(today);
  if (days < 0) return TENANCY_ST_EXPIRED;
  return days <= warnDays ? TENANCY_ST_NEAR : TENANCY_ST_OK;
}

function tenantMap_() {
  var map = {};
  readRows_(SHEETS.TENANTS).forEach(function (t) { map[String(t.id)] = t; });
  return map;
}

function tenancyMigratedAt_() {
  try { return String(PropertiesService.getScriptProperties().getProperty(TENANCY_MIGRATED_PROP) || ''); } catch (e) { return ''; }
}

function tenancyMigrated_() {
  try { return !!PropertiesService.getScriptProperties().getProperty(TENANCY_MIGRATED_PROP); } catch (e) { return false; }
}

/** ผู้เช่าหลักของการเข้าพัก → ฝ่ายที่ใช้เทียบบิล { name, tenancyId } */
function tenancyParty_(t, tenants) {
  var tn = tenants[String(t.tenantId)];
  return { name: tn ? tenText_(tn.name) : '', tenancyId: String(t.id) };
}

/** ห้อง → ฝ่ายของผู้เช่าปัจจุบัน (เฉพาะห้องที่มีการเข้าพัก active) · ตารางว่าง = {} (ระบบเงินใช้วิธีเดิม เทียบชื่อ) */
function billCurrentParties_() {
  var out = {}, rows = readRows_(SHEETS.TENANCIES).filter(function (t) { return !tenancyVoid_(t); });
  if (!rows.length) return out;
  var tenants = tenantMap_();
  rows.forEach(function (t) {
    if (t.status === TENANCY_ACTIVE && !out[String(t.room)]) out[String(t.room)] = tenancyParty_(t, tenants);
  });
  // ห้องที่ไม่มีผู้เข้าพัก active แต่เคยมีการเข้าพัก: ผู้จ่ายตั้งต้น = การเข้าพักที่จบล่าสุด (ไม่ใช่ "ชื่อว่าง" ที่จับคู่ได้ทุกคน)
  var latest = {};
  rows.forEach(function (t) {
    var k = String(t.room);
    if (out[k]) return;
    var g = tenancyRange_(t), cur = latest[k];
    if (!cur || g.end > cur.end || (g.end === cur.end && g.start > cur.start)) latest[k] = { t: t, end: g.end, start: g.start };
  });
  Object.keys(latest).forEach(function (k) { out[k] = tenancyParty_(latest[k].t, tenants); out[k].ended = true; });
  return out;
}

/** ผู้เช่าปัจจุบันของห้อง: มีการเข้าพัก active → ฝ่ายนั้น · ไม่มี → ชื่อใน Rooms (แบบเดิม) */
function billPartyCurrent_(room, roomRow, parties) {
  var p = parties && parties[String(room)];
  if (p && p.ended && roomRow && billTenantNorm_(roomRow.tenant)) p = null;   // ทะเบียนห้องยังมีชื่อ (ข้อมูลเดิม) → ใช้ชื่อนั้นแบบเดิม
  if (p) return p;
  return { name: roomRow ? tenText_(roomRow.tenant) : '', tenancyId: '' };
}

/* ------------------------------------------------------------------ */
/*  มุมมองการเข้าพัก                                                     */
/* ------------------------------------------------------------------ */

function tenancyView_(t, tenants, role, today, warnDays) {
  var admin = role === ROLE.ADMIN, canEdit = roleRank_(role) >= roleRank_(ROLE.EDITOR);
  var coIds = billInvParse_(t.coTenantIds, []);
  if (!Array.isArray(coIds)) coIds = [];
  var o = {
    id: t.id, room: t.room, tenantId: t.tenantId, coTenantIds: coIds, status: t.status,
    moveInDate: t.moveInDate || '', contractStart: t.contractStart || '', contractMonths: t.contractMonths === '' ? null : t.contractMonths, contractEnd: t.contractEnd || '',
    depositSatang: t.depositSatang === '' ? null : t.depositSatang, depositDocNo: t.depositDocNo || '', meterElecIn: t.meterElecIn || '', meterWaterIn: t.meterWaterIn || '',
    movedFromTenancyId: t.movedFromTenancyId || '', movedToTenancyId: t.movedToTenancyId || '',
    roomHistory: transferChainHistory_(t),
    scheduledTransfer: t.status === TENANCY_ACTIVE ? (function () { var x = transferScheduledFor_(t.id); return x ? { id: String(x.id), toRoom: String(x.toRoom), moveDate: String(x.moveDate) } : null; })() : null,
    carryPending: t.status === TENANCY_ENDED && hostSheets_().indexOf(SHEETS.BILL_CARRY_LINES) >= 0 ? transferCarryPending_(t.id, '').length : 0,
    moveOutDate: t.moveOutDate || '', movingOut: t.status === TENANCY_ACTIVE && tenIsDate_(t.moveOutDate), endReason: t.endReason || '', note: canEdit ? (t.note || '') : '', source: t.source || '', horgaTenantId: t.horgaTenantId || '',
    templateId: t.templateId || '', hasRoomText: !contractIsBlank_(t.contractHtml), contractHtmlAt: t.contractHtmlAt || '',
    terms: billInvParse_(t.terms, []), createdAt: t.createdAt || '', updatedAt: t.updatedAt || '',
    tenant: tenantView_(tenants[String(t.tenantId)], admin),
    coTenants: coIds.map(function (id) { return tenantView_(tenants[String(id)], admin); }).filter(function (x) { return !!x; }),
    contractStatus: tenancyContractStatus_(t, today, warnDays),
    daysToEnd: t.status === TENANCY_ACTIVE && tenIsDate_(t.contractEnd) ? tenDayNum_(t.contractEnd) - tenDayNum_(today) : null
  };
  if (admin) o.depositPending = tenancyDepositPending_(t, today);
  if (admin) { o.history = billInvParse_(t.history, []); o.roId = t.roId || ''; }
  return o;
}

/** จบการเข้าพักแล้วแต่ยังไม่มีใบย้ายออกที่ออก (roId ว่าง) และวันย้ายออกอยู่ในช่วง 90 วันที่ผ่านมา → ยังไม่สรุปเงินประกัน (ข้อความเตือนเท่านั้น) */
var TENANCY_DEPOSIT_PENDING_DAYS = 90;
function tenancyDepositPending_(t, today) {
  if (tenancyVoid_(t)) return false;
  if (t.status !== TENANCY_ENDED || String(t.roId || '') !== '' || !tenIsDate_(t.moveOutDate)) return false;
  if (String(t.movedToTenancyId || '') !== '') return false;          // ย้ายห้อง (เฟส 2f): เงินประกันตามไปห้องใหม่ ไม่ต้องสรุป
  var ago = tenDayNum_(today) - tenDayNum_(t.moveOutDate);
  return ago >= 0 && ago <= TENANCY_DEPOSIT_PENDING_DAYS;
}

/** ชื่อใน Rooms ไม่ตรงกับผู้เช่าปัจจุบัน → { kind, roomTenant, tenancyTenant } · ตรง/ไม่เกี่ยว → null */
function tenancyMismatch_(roomRow, active, tenants, migrated, admin) {
  var rt = billTenantNorm_(roomRow ? roomRow.tenant : '');
  if (active) {
    var tn = tenants[String(active.tenantId)], name = tn ? billTenantNorm_(tn.name) : '';
    if (rt === name) return null;
    return { kind: 'name', roomTenant: roomRow ? tenText_(roomRow.tenant) : '', tenancyTenant: admin ? name : horgaMaskName_(name) };
  }
  if (migrated && rt) return { kind: 'noTenancy', roomTenant: roomRow ? tenText_(roomRow.tenant) : '', tenancyTenant: '' };
  return null;
}

/* ------------------------------------------------------------------ */
/*  เขียนทะเบียนห้อง (Rooms) ตามการเข้าพัก                                 */
/* ------------------------------------------------------------------ */

function tenFloorOf_(room) {
  var floor = '';
  FLOORS.forEach(function (f) { if (f.rooms.indexOf(String(room)) >= 0) floor = f.floor; });
  return floor;
}

/** เขียน Rooms.tenant/phone/moveIn/status ตามการเข้าพัก active ของห้อง (ใช้คอลัมน์เดิมเท่านั้น) · ไม่เปลี่ยนอะไร → ไม่เขียน */
function tenancySyncRoomRow_(room) {
  var roomRow = findRow_(SHEETS.ROOMS, room, 'room');
  var active = tenancyActive_(room), next, tn;
  if (!roomRow) roomRow = { room: String(room), floor: tenFloorOf_(room), status: BILL_OCCUPIED, tenant: '', phone: '', rent: null, moveIn: '', note: '' };
  next = Object.assign({}, roomRow);
  if (active) {
    tn = tenantMap_()[String(active.tenantId)];
    next.tenant = tn ? tenText_(tn.name) : '';
    next.phone = tn ? tenText_(tn.phone) : '';
    next.moveIn = tenText_(active.moveInDate || active.contractStart);
    if (roomRow.status !== 'ปิดปรับปรุง') next.status = BILL_OCCUPIED;      // ห้องปิดปรับปรุงคงสถานะไว้ (เจ้าของเปลี่ยนเอง)
  } else {
    next.tenant = ''; next.phone = ''; next.moveIn = '';
    if (roomRow.status !== 'ปิดปรับปรุง') next.status = 'ว่าง';
  }
  var same = ['tenant', 'phone', 'moveIn', 'status'].every(function (k) { return tenText_(next[k]) === tenText_(roomRow[k]); });
  if (same && roomRow._row) return { room: String(room), changed: false };
  next.updatedAt = new Date();
  if (roomRow._row) updateRow_(SHEETS.ROOMS, roomRow._row, next); else insertRow_(SHEETS.ROOMS, next);
  return { room: String(room), changed: true };
}

/* ------------------------------------------------------------------ */
/*  ตรวจข้อมูลเข้า                                                       */
/* ------------------------------------------------------------------ */

function tenCleanVehicles_(v) {
  var list = v;
  if (typeof v === 'string') list = billInvParse_(v, v.trim() ? null : []);
  if (!Array.isArray(list)) throw new Error('ยานพาหนะ: ต้องเป็นรายการ');
  if (list.length > 10) throw new Error('ยานพาหนะ: ใส่ได้ไม่เกิน 10 คัน');
  return JSON.stringify(list.map(function (x) {
    if (!x || typeof x !== 'object') throw new Error('ยานพาหนะ: ข้อมูลไม่ถูกต้อง');
    return { type: billCleanText_(x.type, 'ชนิดยานพาหนะ', 60, false), plate: billCleanText_(x.plate, 'ทะเบียนรถ', 40, false) };
  }));
}

/** ตรวจช่องของผู้เช่า (คน) เฉพาะช่องที่ส่งมา → { patch } · ผิด → error ภาษาไทย */
function tenantClean_(rec) {
  var patch = {};
  Object.keys(TENANT_TEXT_SPECS).forEach(function (k) {
    if (rec[k] === undefined) return;
    var r = horgaCleanField_(TENANT_TEXT_SPECS[k], rec[k]);
    var label = billColLabel_(SHEETS.TENANTS, k);
    if (r.fail) throw new Error(label + ': ' + r.fail);
    if (r.drop) throw new Error(label + ': ' + r.warn.replace(/ ไม่เก็บ$/, ''));
    patch[k] = r.value;
  });
  if (rec.vehicles !== undefined) patch.vehicles = tenCleanVehicles_(rec.vehicles);
  return patch;
}

function tenCleanDate_(v, label) {
  var s = String(v === null || v === undefined ? '' : v).trim();
  if (!s) return '';
  if (!tenIsDate_(s)) throw new Error(label + ': วันที่ผิดรูปแบบ (YYYY-MM-DD)');
  return s;
}

function tenCleanMonths_(v) {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  var n = Number(v);
  if (!isFinite(n) || Math.floor(n) !== n || n < 1 || n > 120) throw new Error('ระยะเวลาสัญญา (เดือน): ต้องเป็นจำนวนเต็ม 1–120');
  return n;
}

function tenCleanSatang_(v) {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  var n = Number(v);
  if (!isFinite(n) || Math.floor(n) !== n || n < 0 || n > BILL_INV_EXTRA_MAX_BAHT * 100) throw new Error('เงินประกัน: ต้องเป็นสตางค์จำนวนเต็ม ตั้งแต่ 0 ขึ้นไป');
  return n;
}

function tenPush_(row, entry) {
  var hist = billInvParse_(row ? row.history : '', []);
  if (!Array.isArray(hist)) hist = [];
  hist.push(entry);
  return JSON.stringify(hist.length > TENANCY_HISTORY_MAX ? hist.slice(hist.length - TENANCY_HISTORY_MAX) : hist);
}

/** ช่วงวันที่ซ้อนกับการเข้าพักอื่นของห้อง (ชนกันตรงวันเดียว = วันส่งมอบห้อง ไม่นับ) → รายการที่ซ้อน */
function tenancyOverlaps_(room, startIso, endIso, exceptId, rows) {
  if (!startIso) return [];
  var aEnd = endIso || '9999-12-31', out = [];
  tenancyRoomRows_(room, rows).forEach(function (t) {
    if (String(t.id) === String(exceptId || '')) return;
    var g = tenancyRange_(t), bStart = g.start || '0000-01-01', bEnd = g.end || '9999-12-31';
    if (startIso < bEnd && bStart < aEnd) out.push(t);
  });
  return out;
}

function tenCreateTenant_(rec, source, by, nowIso) {
  var patch = tenantClean_(rec || {});
  if (!billTenantNorm_(patch.name)) throw new Error('ชื่อ-นามสกุล: กรุณาระบุ');
  var obj = { id: uid_('TN'), source: source || 'manual', horgaTenantId: '', createdAt: nowIso, createdBy: by, updatedAt: nowIso, updatedBy: by };
  Object.keys(patch).forEach(function (k) { obj[k] = patch[k]; });
  return insertRow_(SHEETS.TENANTS, obj);
}

/* ------------------------------------------------------------------ */
/*  คำสั่ง: ผู้เช่า (คน)                                                  */
/* ------------------------------------------------------------------ */

/** p = { record }: ไม่มี id = เพิ่มคนใหม่ (ผู้แก้ไขขึ้นไป) · มี id = แก้ข้อมูลส่วนบุคคลของคนเดิม (ผู้ดูแลเท่านั้น — คนอื่นเห็นข้อมูลปิดบัง ส่งกลับมาแล้วจะทับของจริง) */
function tenantSave_(p, role, by) {
  requireBillHost_();
  var rec = (p && p.record) || {};
  var nowIso = new Date().toISOString();
  if (!rec.id) return { tenant: tenantView_(tenantFromRow_(tenCreateTenant_(rec, 'manual', by, nowIso)), role === ROLE.ADMIN) };
  if (role !== ROLE.ADMIN) throw new Error('เฉพาะผู้ดูแลเท่านั้นที่แก้ข้อมูลส่วนบุคคลของผู้เช่าที่มีอยู่แล้วได้');
  var row = findRow_(SHEETS.TENANTS, rec.id);
  if (!row) throw new Error('ไม่พบผู้เช่านี้');
  var patch = tenantClean_(rec);
  if (patch.name !== undefined && !billTenantNorm_(patch.name)) throw new Error('ชื่อ-นามสกุล: กรุณาระบุ');
  var obj = Object.assign({}, row, patch, { updatedAt: nowIso, updatedBy: by });
  var saved = updateRow_(SHEETS.TENANTS, row._row, obj);
  // ชื่อ/เบอร์เปลี่ยน → ทะเบียนห้องตามผู้เช่าหลักของห้องที่เขาพักอยู่
  tenancyRowsOfTenant_(saved.id).forEach(function (t) { if (t.status === TENANCY_ACTIVE) tenancySyncRoomRow_(t.room); });
  logActivity_('แก้ข้อมูลผู้เช่า', saved.id, Object.keys(patch).join(','));
  return { tenant: tenantView_(tenantFromRow_(saved), true) };
}

function tenantFromRow_(r) { var o = {}; Object.keys(r).forEach(function (k) { o[k] = r[k]; }); return o; }

/** การเข้าพักที่ active ที่ผู้เช่าคนนี้เป็นผู้เช่าหลัก */
function tenancyRowsOfTenant_(tenantId) {
  return readRows_(SHEETS.TENANCIES).filter(function (t) { return String(t.tenantId) === String(tenantId); });
}

function tenantGet_(p, role) {
  requireBillHost_();
  var row = findRow_(SHEETS.TENANTS, p && p.id);
  if (!row) throw new Error('ไม่พบผู้เช่านี้');
  var stays = readRows_(SHEETS.TENANCIES).filter(function (t) {
    if (tenancyVoid_(t)) return false;
    return String(t.tenantId) === String(row.id) || (billInvParse_(t.coTenantIds, []) || []).indexOf(row.id) >= 0;
  });
  var tenants = tenantMap_(), today = todayIso_(), warn = tenancyWarnDays_();
  return { tenant: tenantView_(row, role === ROLE.ADMIN), tenancies: stays.map(function (t) { return tenancyView_(t, tenants, role, today, warn); }) };
}

/* ------------------------------------------------------------------ */
/*  คำสั่ง: การเข้าพัก                                                    */
/* ------------------------------------------------------------------ */

function tenancyBuildContract_(rec, base) {
  // คืนช่องสัญญาที่ตรวจแล้ว (เฉพาะช่องที่ส่งมา) · วันสิ้นสุดว่าง + มีวันเริ่ม+ระยะ → คำนวณให้
  var out = {};
  var has = function (k) { return rec[k] !== undefined; };
  if (has('moveInDate')) out.moveInDate = tenCleanDate_(rec.moveInDate, 'วันที่เข้าพัก');
  if (has('contractStart')) out.contractStart = tenCleanDate_(rec.contractStart, 'วันที่ทำสัญญา');
  if (has('contractMonths')) out.contractMonths = tenCleanMonths_(rec.contractMonths);
  if (has('contractEnd')) out.contractEnd = tenCleanDate_(rec.contractEnd, 'วันที่สิ้นสุดสัญญา');
  if (has('depositSatang')) out.depositSatang = tenCleanSatang_(rec.depositSatang);
  if (has('depositDocNo')) out.depositDocNo = billCleanText_(rec.depositDocNo, 'เลขที่ใบเสร็จเงินประกัน', 40, false);
  if (has('meterElecIn')) out.meterElecIn = billCleanText_(rec.meterElecIn, 'เลขมิเตอร์ไฟฟ้า (เข้าพัก)', 40, false);
  if (has('meterWaterIn')) out.meterWaterIn = billCleanText_(rec.meterWaterIn, 'เลขมิเตอร์น้ำ (เข้าพัก)', 40, false);
  if (has('note')) out.note = billCleanText_(rec.note, 'หมายเหตุ', BILL_INV_NOTE_MAX, false);
  var merged = Object.assign({}, base || {}, out);
  if (!has('contractEnd') && merged.contractStart && merged.contractMonths && (has('contractStart') || has('contractMonths'))) out.contractEnd = tenContractEnd_(merged.contractStart, merged.contractMonths);
  merged = Object.assign({}, base || {}, out);
  if (merged.contractStart && merged.contractEnd && merged.contractEnd < merged.contractStart) throw new Error('วันที่สิ้นสุดสัญญา: ต้องไม่ก่อนวันที่ทำสัญญา');
  return out;
}

/**
 * p = { record }: ไม่มี id = เข้าพักใหม่ (ห้องต้องไม่มีผู้เข้าพักที่ active · record.tenantId หรือ record.tenant = คนใหม่ที่จะสร้าง)
 * มี id = แก้ข้อมูลสัญญา/วันเข้าพัก/ผู้เช่าหลัก (ไม่เปลี่ยนสถานะ — จบการเข้าพักใช้ tenancy.end)
 */
function tenancySave_(p, role, by) {
  requireBillHost_();
  if (!(p && p.record && p.record.id)) tenancyAutoEnd_();             // สร้างการเข้าพักใหม่: ผู้เช่าเดิมที่ถึงวันย้ายออกแล้วต้องจบก่อน
  var rec = (p && p.record) || {};
  var nowIso = new Date().toISOString(), warnings = [], saved, row;
  if (!rec.id) {
    var room = cleanRoom_(rec.room, true);
    if (ROOMS.indexOf(room) < 0 && !findRow_(SHEETS.ROOMS, room, 'room')) throw new Error('ห้อง ' + room + ': ไม่พบห้องนี้ในทะเบียนห้อง');
    if (tenancyActive_(room)) throw new Error('ห้อง ' + room + ' มีผู้เข้าพักอยู่แล้ว — จบการเข้าพักเดิมก่อนจึงจะบันทึกผู้เข้าพักใหม่ได้');
    transferCheckRoomFree_(room, '');                                       // ห้องที่กันไว้ย้ายห้อง (เฟส 2f) เข้าพักทางอื่นไม่ได้
    var fromBooking = null;                     // เข้าพักจากการจอง (เฟส 2d): ผู้เช่า = ผู้จอง · ห้องตรงกับการจอง · การจองต้องยังเป็น "จอง"
    if (rec.bookingId) {
      if (rec.tenant) throw new Error('เข้าพักจากการจอง: ผู้เช่าต้องเป็นผู้จอง');
      fromBooking = bookingCheckConvert_(String(rec.bookingId), room, rec.tenantId ? String(rec.tenantId) : '');
      rec = Object.assign({}, rec, { tenantId: fromBooking.tenantId });
    }
    var contract = tenancyBuildContract_(rec, {});
    var tenantId = String(rec.tenantId || '').trim();
    if (tenantId) { if (!findRow_(SHEETS.TENANTS, tenantId)) throw new Error('ไม่พบผู้เช่าที่เลือก'); }
    else if (!(rec.tenant && typeof rec.tenant === 'object')) throw new Error('ผู้เช่า: กรุณาเลือกหรือกรอกข้อมูลผู้เช่า');
    var start = contract.moveInDate || contract.contractStart || '';
    // ซ้อนกับการเข้าพักเก่า (เช่น ข้อมูล Horga ที่จบแล้วแต่ไม่มีวันย้ายออก ใช้วันสิ้นสุดสัญญา) = เตือน ไม่บล็อก (เหมือนตอนแก้ไข)
    if (tenancyOverlaps_(room, start, '').length) warnings.push('ช่วงวันที่ซ้อนกับการเข้าพักก่อนหน้าของห้อง ' + room + ' — ตรวจวันที่เข้าพัก/ย้ายออกของผู้เช่าเก่า');
    if (!tenantId) tenantId = tenCreateTenant_(rec.tenant, 'manual', by, nowIso).id;      // สร้างคนหลังตรวจทุกอย่างผ่านแล้ว ไม่ทิ้งแถวกำพร้า
    var obj = {
      id: uid_('TC'), room: room, tenantId: tenantId, coTenantIds: '[]', status: TENANCY_ACTIVE, moveInDate: '', contractStart: '', contractMonths: null, contractEnd: '',
      depositSatang: null, depositDocNo: '', meterElecIn: '', meterWaterIn: '', moveOutDate: '', endReason: '', terms: '[]', note: '', source: 'manual', horgaTenantId: '',
      createdAt: nowIso, createdBy: by, updatedAt: nowIso, updatedBy: by, history: tenPush_(null, { at: nowIso, by: by, action: 'บันทึกผู้เข้าพัก' })
    };
    Object.keys(contract).forEach(function (k) { obj[k] = contract[k]; });
    saved = insertRow_(SHEETS.TENANCIES, obj);
    tenancySyncRoomRow_(room);
    logActivity_('บันทึกผู้เข้าพัก', room, saved.id);
    if (fromBooking) {
      try { bookingLinkTenancy_(fromBooking.id, saved.id, by); }
      catch (eLink) { console.error('booking link -> ' + eLink); warnings.push('บันทึกการเข้าพักแล้ว แต่ผูกกับการจองไม่สำเร็จ (' + eLink.message + ') — กดบันทึกขั้นสัญญาอีกครั้งเพื่อผูกใหม่'); }
    }
  } else {
    row = findRow_(SHEETS.TENANCIES, rec.id);
    if (!row) throw new Error('ไม่พบการเข้าพักนี้');
    var patch = tenancyBuildContract_(rec, row);
    var healBooking = null;                     // ลองผูกการจองซ้ำ (ทำซ้ำได้) — ใช้เมื่อสร้างการเข้าพักสำเร็จแต่ผูกการจองไม่สำเร็จในรอบแรก
    if (rec.bookingId) {
      var hb = findRow_(SHEETS.BOOKINGS, String(rec.bookingId));
      if (!hb) throw new Error('ไม่พบการจองนี้');
      if (String(hb.room) !== String(row.room) || String(hb.tenantId) !== String(row.tenantId)) throw new Error('การจองนี้ไม่ตรงกับห้อง/ผู้เช่าของการเข้าพัก');
      if (!(hb.status === 'เข้าพักแล้ว' && String(hb.tenancyId) === String(row.id)) && hb.status !== 'จอง') throw new Error('การจองนี้' + hb.status + 'แล้ว — ผูกกับการเข้าพักไม่ได้');
      healBooking = hb;
    }
    if (rec.tenantId !== undefined && String(rec.tenantId) !== String(row.tenantId)) {
      if (role !== ROLE.ADMIN) throw new Error('เฉพาะผู้ดูแลเท่านั้นที่เปลี่ยนผู้เช่าหลักของการเข้าพักได้');
      if (!findRow_(SHEETS.TENANTS, rec.tenantId)) throw new Error('ไม่พบผู้เช่าที่เลือก');
      patch.tenantId = String(rec.tenantId);
    }
    if (patch.moveInDate !== undefined && String(row.movedFromTenancyId || '') && String(patch.moveInDate) !== String(row.moveInDate || '')) throw new Error('วันที่เข้าพักของการเข้าพักที่ย้ายห้องมาแก้ไม่ได้ (เท่ากับวันย้ายห้อง) — แก้ได้โดยยกเลิกการย้ายห้อง');
    var datePlan = patch.moveInDate !== undefined ? moveInDatePlan_(row, patch.moveInDate) : null;   // ตรวจใบ RI/มิเตอร์ตั้งต้นก่อนเขียน (เปลี่ยนเดือนของวันที่เข้าพัก)
    var merged = Object.assign({}, row, patch);
    if (tenancyOverlaps_(row.room, tenancyRange_(merged).start, tenancyRange_(merged).end, row.id).length) warnings.push('ช่วงวันที่ซ้อนกับการเข้าพักอื่นของห้อง ' + row.room + ' — ตรวจวันที่เข้าพัก/ย้ายออก');
    merged.updatedAt = nowIso; merged.updatedBy = by;
    merged.history = tenPush_(row, { at: nowIso, by: by, action: 'แก้ข้อมูลสัญญา', fields: Object.keys(patch).join(',') });
    saved = updateRow_(SHEETS.TENANCIES, row._row, merged);
    if (datePlan) warnings = warnings.concat(moveInDateApply_(datePlan, saved, by));
    if (saved.status === TENANCY_ACTIVE) tenancySyncRoomRow_(saved.room);
    logActivity_('แก้ข้อมูลสัญญาเช่า', saved.room, saved.id);
    if (healBooking) bookingLinkTenancy_(healBooking.id, saved.id, by);
  }
  return { tenancy: tenancyView_(saved, tenantMap_(), role, todayIso_(), tenancyWarnDays_()), warnings: warnings };
}

/** ต่อสัญญา: วันเริ่มใหม่ = วันสิ้นสุดเดิม + 1 (หรือ p.start) · ระยะ = เท่าเดิม (หรือ p.months) · เก็บทุกรอบใน terms */
function tenancyRenew_(p, role, by) {
  requireBillHost_();
  var row = findRow_(SHEETS.TENANCIES, p && p.id);
  if (!row) throw new Error('ไม่พบการเข้าพักนี้');
  if (row.status !== TENANCY_ACTIVE) throw new Error('ต่อสัญญาได้เฉพาะผู้ที่ยังพักอยู่');
  var months = p.months !== undefined && p.months !== null && String(p.months).trim() !== '' ? tenCleanMonths_(p.months) : (row.contractMonths ? Number(row.contractMonths) : null);
  if (!months) throw new Error('ระยะเวลาสัญญา (เดือน): กรุณาระบุ');
  var start = p.start !== undefined && p.start !== null && String(p.start).trim() !== '' ? tenCleanDate_(p.start, 'วันเริ่มสัญญาใหม่') : (tenIsDate_(row.contractEnd) ? tenAddDays_(row.contractEnd, 1) : '');
  if (!start) throw new Error('วันเริ่มสัญญาใหม่: กรุณาระบุ (สัญญาเดิมไม่มีวันสิ้นสุด)');
  var end = tenContractEnd_(start, months), nowIso = new Date().toISOString();
  var terms = billInvParse_(row.terms, []);
  if (!Array.isArray(terms)) terms = [];
  if (!terms.length && (row.contractStart || row.contractEnd)) terms.push({ start: tenText_(row.contractStart), months: row.contractMonths ? Number(row.contractMonths) : null, end: tenText_(row.contractEnd), at: tenText_(row.createdAt), by: tenText_(row.createdBy) });
  terms.push({ start: start, months: months, end: end, at: nowIso, by: by });
  var obj = Object.assign({}, row, {
    contractStart: start, contractMonths: months, contractEnd: end, terms: JSON.stringify(terms), updatedAt: nowIso, updatedBy: by,
    history: tenPush_(row, { at: nowIso, by: by, action: 'ต่อสัญญา', start: start, months: months, end: end })
  });
  var saved = updateRow_(SHEETS.TENANCIES, row._row, obj);
  logActivity_('ต่อสัญญาเช่า', row.room, start + ' → ' + end);
  return { tenancy: tenancyView_(saved, tenantMap_(), role, todayIso_(), tenancyWarnDays_()) };
}

/** เพิ่มผู้พักร่วม p = { tenancyId, tenantId | tenant:{…} } */
function tenancyAddCo_(p, role, by) {
  requireBillHost_();
  var row = findRow_(SHEETS.TENANCIES, p && (p.tenancyId || p.id));
  if (!row) throw new Error('ไม่พบการเข้าพักนี้');
  if (row.status !== TENANCY_ACTIVE) throw new Error('เพิ่มผู้พักร่วมได้เฉพาะผู้ที่ยังพักอยู่');
  var nowIso = new Date().toISOString(), tenantId = String(p.tenantId || '').trim();
  if (tenantId) { if (!findRow_(SHEETS.TENANTS, tenantId)) throw new Error('ไม่พบผู้เช่าที่เลือก'); }
  else if (p.tenant && typeof p.tenant === 'object') tenantId = tenCreateTenant_(p.tenant, 'manual', by, nowIso).id;
  else throw new Error('ผู้พักร่วม: กรุณาเลือกหรือกรอกข้อมูล');
  if (tenantId === String(row.tenantId)) throw new Error('คนนี้เป็นผู้เช่าหลักอยู่แล้ว');
  var co = billInvParse_(row.coTenantIds, []);
  if (!Array.isArray(co)) co = [];
  if (co.indexOf(tenantId) >= 0) throw new Error('คนนี้เป็นผู้พักร่วมอยู่แล้ว');
  co.push(tenantId);
  var saved = updateRow_(SHEETS.TENANCIES, row._row, Object.assign({}, row, {
    coTenantIds: JSON.stringify(co), updatedAt: nowIso, updatedBy: by, history: tenPush_(row, { at: nowIso, by: by, action: 'เพิ่มผู้พักร่วม' })
  }));
  logActivity_('เพิ่มผู้พักร่วม', row.room, saved.id);
  return { tenancy: tenancyView_(saved, tenantMap_(), role, todayIso_(), tenancyWarnDays_()) };
}

/** จบการเข้าพัก (ข้อมูลล้วน — ขั้นตอนย้ายออกเต็มมาใน 2e) p = { id, moveOutDate, reason } (ผู้ดูแลเท่านั้น) */
function tenancyEnd_(p, role, by) {
  requireBillHost_();
  var row = findRow_(SHEETS.TENANCIES, p && p.id);
  if (!row) throw new Error('ไม่พบการเข้าพักนี้');
  if (row.status !== TENANCY_ACTIVE) throw new Error('การเข้าพักนี้จบไปแล้ว');
  var roIssued = moveOutRows_().filter(function (r) { return r.kind === 'RO' && r.status === 'ออกแล้ว' && String(r.tenancyId) === String(row.id); })[0];
  if (roIssued) throw new Error('ออกใบย้ายออก ' + roIssued.docNo + ' แล้ว — ยกเลิกใบย้ายออกก่อนจึงจะแก้วันย้ายออกได้');
  if (transferScheduledFor_(row.id)) throw new Error('มีการย้ายห้องที่กำหนดไว้ — ยกเลิกการย้ายห้องก่อนจึงจะตั้ง/แก้วันย้ายออกได้');
  if (p.clear === true || p.clear === 'true') return tenancyPlanMoveOut_(row, '', '', role, by);                 // ล้างแผนย้ายออกล่วงหน้า
  var moveOut = tenCleanDate_(p.moveOutDate, 'วันที่ย้ายออก');
  if (!moveOut) throw new Error('วันที่ย้ายออก: กรุณาระบุ');
  var start = tenText_(row.moveInDate || row.contractStart);
  if (start && moveOut < start) throw new Error('วันที่ย้ายออก: ต้องไม่ก่อนวันที่เข้าพัก');
  if (moveOut > todayIso_()) return tenancyPlanMoveOut_(row, moveOut, billCleanText_(p.reason, 'เหตุผล', 200, false), role, by);   // วางแผนล่วงหน้า (เฟส 2e): ยังอยู่จนถึงวันนั้น
  var reason = billCleanText_(p.reason, 'เหตุผล', 200, false);
  var done = tenancyEndApply_(row, moveOut, reason, by, null);
  return { tenancy: tenancyView_(done.saved, tenantMap_(), role, todayIso_(), tenancyWarnDays_()), cancelledDrafts: done.cancelledDrafts };
}

/** วางแผนวันย้ายออกล่วงหน้า (ไม่จบการเข้าพัก · ห้องยังมีผู้เช่า) · moveOut ว่าง = ล้างแผน · มีใบย้ายออก (RO) ที่ออกแล้วต้องยกเลิกใบก่อน */
function tenancyPlanMoveOut_(row, moveOut, reason, role, by) {
  var ro = typeof moveOutIssuedFor_ === 'function' ? moveOutIssuedFor_(row.id) : null;
  if (ro) throw new Error('มีใบย้ายออก ' + ro.docNo + ' แล้ว — ยกเลิกใบย้ายออกก่อนจึงจะเปลี่ยน/ล้างวันย้ายออกได้');
  if (!moveOut && !tenIsDate_(row.moveOutDate)) throw new Error('ยังไม่มีวันย้ายออกล่วงหน้าให้ล้าง');
  var nowIso = new Date().toISOString();
  var saved = updateRow_(SHEETS.TENANCIES, row._row, Object.assign({}, row, {
    moveOutDate: moveOut, endReason: moveOut ? reason : '', updatedAt: nowIso, updatedBy: by,
    history: tenPush_(row, { at: nowIso, by: by, action: moveOut ? 'กำหนดวันย้ายออกล่วงหน้า' : 'ล้างวันย้ายออกล่วงหน้า', moveOutDate: moveOut, reason: reason })
  }));
  logActivity_(moveOut ? 'กำหนดวันย้ายออกล่วงหน้า' : 'ล้างวันย้ายออกล่วงหน้า', saved.room, saved.id + (moveOut ? ' · ' + moveOut : ''));
  return { tenancy: tenancyView_(saved, tenantMap_(), role, todayIso_(), tenancyWarnDays_()), planned: !!moveOut, cancelledDrafts: 0 };
}

/**
 * จบการเข้าพักที่ถึงวันย้ายออกแล้ว (active + moveOutDate ≤ วันนี้) — เรียกแบบขี้เกียจตอนเปิดรายการผู้เช่า/ปฏิทิน/ร่างบิล/บันทึกผู้เช่าใหม่ และจากรอบ alarm รายวันของ Cloudflare
 * ทำซ้ำได้ไม่เสียหาย (จบแล้วไม่ถูกเลือกอีก) · ไม่ใช่ Cloudflare/ยังไม่มีตาราง = ไม่ทำอะไร → จำนวนที่จบ
 */
function tenancyAutoEnd_() {
  if (!onCloudflare_() || hostSheets_().indexOf(SHEETS.TENANCIES) < 0) return 0;
  var today = todayIso_(), n = 0;
  readRows_(SHEETS.TENANCIES).forEach(function (t) {
    if (t.status !== TENANCY_ACTIVE || !tenIsDate_(t.moveOutDate) || String(t.moveOutDate) > today) return;
    try {
      tenancyEndApply_(t, String(t.moveOutDate), String(t.endReason || '') || 'ย้ายออก', 'auto', null);
      n++;
    } catch (e) { console.error('tenancyAutoEnd -> ' + e); }
  });
  return n;
}

/**
 * จบการเข้าพักจริง (ตัวกลางที่ใช้ร่วมกัน: tenancy.end และใบย้ายออก RO เฟส 2e) — ไม่ตรวจวันที่ ผู้เรียกตรวจเอง · patch = ช่องเพิ่มเติม (เช่น roId)
 * @return {{saved:Object, cancelledDrafts:number}}
 */
function tenancyEndApply_(row, moveOut, reason, by, patch) {
  var nowIso = new Date().toISOString();
  var saved = updateRow_(SHEETS.TENANCIES, row._row, Object.assign({}, row, patch || {}, {
    status: TENANCY_ENDED, moveOutDate: moveOut, endReason: reason, updatedAt: nowIso, updatedBy: by,
    history: tenPush_(row, { at: nowIso, by: by, action: 'จบการเข้าพัก', moveOutDate: moveOut, reason: reason })
  }));
  tenancySyncRoomRow_(saved.room);
  var cancelledDrafts = moveInCancelDrafts_(saved.id, by);
  logActivity_('บันทึกวันย้ายออก', saved.room, saved.id + ' · ' + moveOut);
  return { saved: saved, cancelledDrafts: cancelledDrafts };
}

/** ลบการเข้าพักที่ไม่มีบิล/ใบเสร็จผูกอยู่ (ผู้ดูแล ต้องใส่เหตุผล) — ที่มีบิลผูกแล้วต้องใช้ tenancy.end */
function tenancyRemove_(p, role, by) {
  requireBillHost_();
  var row = findRow_(SHEETS.TENANCIES, p && p.id);
  if (!row) throw new Error('ไม่พบการเข้าพักนี้');
  var reason = billCleanText_(p.reason, 'เหตุผลที่ลบ', 200, true);
  if (reason.length < TENANCY_REASON_MIN) throw new Error('เหตุผลที่ลบ: ต้องยาวอย่างน้อย ' + TENANCY_REASON_MIN + ' ตัวอักษร');
  var id = String(row.id);
  if (transferTenancyLinked_(id)) throw new Error('ลบไม่ได้: การเข้าพักนี้เกี่ยวข้องกับการย้ายห้อง — ยกเลิกการย้ายห้องก่อน');
  var inv = readRows_(SHEETS.BILL_INVOICES).filter(function (r) { return String(r.tenancyId) === id; });
  var pay = readRows_(SHEETS.BILL_PAYMENTS).filter(function (r) { return String(r.payerTenancyId) === id; });
  if (inv.length || pay.length) throw new Error('ลบไม่ได้: มีบิล ' + inv.length + ' ใบ/ใบเสร็จ ' + pay.length + ' ใบผูกกับการเข้าพักนี้ — ใช้ "บันทึกวันย้ายออก" แทน');
  deleteRow_(SHEETS.TENANCIES, row._row, row);
  if (row.horgaTenantId) tenRememberRemoved_(row.horgaTenantId);
  if (row.status === TENANCY_ACTIVE) tenancySyncRoomRow_(row.room);       // ลบที่จบแล้วไม่แตะทะเบียนห้อง
  logActivity_('ลบการเข้าพัก', row.room, id + ' · ' + reason);
  return { removed: id, room: String(row.room) };
}

/** ใช้ชื่อจากผู้เช่าเขียนทับทะเบียนห้อง (ผู้ดูแล) p = { room } */
function tenancySyncRoom_(p, role, by) {
  requireBillHost_();
  var room = cleanRoom_(p && p.room, true);
  if (ROOMS.indexOf(room) < 0 && !findRow_(SHEETS.ROOMS, room, 'room')) throw new Error('ห้อง ' + room + ': ไม่พบห้องนี้ในทะเบียนห้อง');
  var res = tenancySyncRoomRow_(room);
  if (res.changed) logActivity_('ปรับทะเบียนห้องตามผู้เช่า', room, '');
  return res;
}

/* ------------------------------------------------------------------ */
/*  อ่าน: รายการผู้เช่า · หน้าต่างห้อง                                       */
/* ------------------------------------------------------------------ */

/** รหัส Horga ของการเข้าพักที่เจ้าของลบทิ้ง — ย้ายข้อมูลซ้ำต้องไม่สร้างกลับมา (เก็บเป็น script property) */
function tenRemovedHorga_() {
  try {
    var v = JSON.parse(PropertiesService.getScriptProperties().getProperty(TENANCY_REMOVED_PROP) || '[]');
    return Array.isArray(v) ? v : [];
  } catch (e) { return []; }
}
function tenRememberRemoved_(horgaId) {
  var list = tenRemovedHorga_();
  if (list.indexOf(String(horgaId)) >= 0) return;
  list.push(String(horgaId));
  try { PropertiesService.getScriptProperties().setProperty(TENANCY_REMOVED_PROP, JSON.stringify(list)); } catch (e) { console.error('tenancy removed list -> ' + e); }
}

function tenRoomCmp_(a, b) {
  var x = String(a), y = String(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

/** p = { scope: 'current'|'former'|'all', q?, contractStatus? } */
function tenantList_(p, role) {
  requireBillHost_();
  tenancyAutoEnd_();
  p = p || {};
  var scope = p.scope === 'former' ? 'former' : p.scope === 'all' ? 'all' : 'current';
  var q = String(p.q || '').trim().toLowerCase(), want = String(p.contractStatus || '').trim();
  var admin = role === ROLE.ADMIN, today = todayIso_(), warn = tenancyWarnDays_(), migrated = tenancyMigrated_();
  var tenants = tenantMap_(), all = readRows_(SHEETS.TENANCIES).filter(function (t) { return !tenancyVoid_(t); });
  var rooms = {};
  readRows_(SHEETS.ROOMS).forEach(function (r) { rooms[String(r.room)] = r; });
  var counts = { current: 0, former: 0, near: 0, expired: 0 };
  var rows = [];
  all.forEach(function (t) {
    var active = t.status === TENANCY_ACTIVE, cs = tenancyContractStatus_(t, today, warn);
    if (active) { counts.current++; if (cs === TENANCY_ST_NEAR) counts.near++; if (cs === TENANCY_ST_EXPIRED) counts.expired++; } else counts.former++;
    if (scope === 'current' && !active) return;
    if (scope === 'former' && active) return;
    if (want && cs !== want) return;
    var tn = tenancyView_(t, tenants, role, today, warn);
    if (q && (String(t.room) + ' ' + (tn.tenant ? tn.tenant.name + ' ' + tn.tenant.nickname : '')).toLowerCase().indexOf(q) < 0) return;   // ผู้ที่ไม่ใช่ผู้ดูแลค้นได้เฉพาะจากชื่อที่ปิดบังแล้ว
    rows.push({
      tenancyId: t.id, tenantId: t.tenantId, room: String(t.room), name: tn.tenant ? tn.tenant.name : '', nickname: tn.tenant ? tn.tenant.nickname : '', phone: tn.tenant ? tn.tenant.phone : '',
      status: t.status, moveInDate: tn.moveInDate, contractStart: tn.contractStart, contractMonths: tn.contractMonths, contractEnd: tn.contractEnd, contractStatus: cs, daysToEnd: tn.daysToEnd,
      moveOutDate: tn.moveOutDate, movingOut: tn.movingOut, depositPending: tn.depositPending === true, source: tn.source,
      mismatch: active ? tenancyMismatch_(rooms[String(t.room)], t, tenants, migrated, admin) : null
    });
  });
  rows.sort(function (a, b) { return tenRoomCmp_(a.room, b.room) || (a.moveInDate < b.moveInDate ? 1 : -1); });
  return { rows: rows, counts: counts, warnDays: warn, migrated: migrated, migratedAt: tenancyMigratedAt_(), today: today, canEdit: roleRank_(role) >= roleRank_(ROLE.EDITOR), isAdmin: admin };
}

/** หน้าต่างห้อง: การเข้าพักปัจจุบัน + ประวัติ + ป้ายชื่อไม่ตรง + บิลของการเข้าพักที่เลือก (ค่าเริ่ม = ปัจจุบัน) · p = { room, tenancyId? } */
function tenancyListRoom_(p, role) {
  requireBillHost_();
  tenancyAutoEnd_();
  var room = cleanRoom_(p && p.room, true);
  var admin = role === ROLE.ADMIN, today = todayIso_(), warn = tenancyWarnDays_(), tenants = tenantMap_();
  var roomRow = findRow_(SHEETS.ROOMS, room, 'room');
  var rows = tenancyRoomRows_(room);
  var active = tenancyActive_(room, rows);
  var views = rows.map(function (t) { return tenancyView_(t, tenants, role, today, warn); })
    .sort(function (a, b) { return a.status === b.status ? (a.moveInDate < b.moveInDate ? 1 : -1) : (a.status === TENANCY_ACTIVE ? -1 : 1); });
  var pick = p && p.tenancyId ? rows.filter(function (t) { return String(t.id) === String(p.tenancyId); })[0] : active;
  var bills = pick ? tenancyBills_(pick, tenants) : null;
  return {
    room: room, roomRow: roomRow ? { tenant: roomRow.tenant || '', phone: admin ? (roomRow.phone || '') : horgaMaskDigits_(roomRow.phone), moveIn: roomRow.moveIn || '', status: roomRow.status } : null,
    active: active ? views.filter(function (v) { return v.id === active.id; })[0] : null, tenancies: views,
    mismatch: tenancyMismatch_(roomRow, active, tenants, tenancyMigrated_(), admin), migrated: tenancyMigrated_(), bills: bills, warnDays: warn
  };
}

/** บิลของการเข้าพักหนึ่ง (ออกแล้ว) + ยอดค้าง/เครดิต — ใช้ฟังก์ชันเงินเดิมทั้งหมด */
function tenancyBills_(t, tenants) {
  var invRows = readRows_(SHEETS.BILL_INVOICES), payRows = readRows_(SHEETS.BILL_PAYMENTS), room = String(t.room);
  var party = tenancyParty_(t, tenants), paid = billPayPaidMap_(payRows);
  var list = invRows.filter(function (r) { return billPayRoomOk_(r.room, room, billPartyInv_(r), party) && r.status === 'ออกแล้ว' && billSameParty_(billPartyInv_(r), party); })
    .sort(function (a, b) { return String(a.month).localeCompare(String(b.month)) || String(a.issuedAt).localeCompare(String(b.issuedAt)); })
    .map(function (r) {
      var total = Math.round(billNum_(r.total)), pd = paid[r.id] || 0;
      return { id: r.id, docNo: r.docNo, month: r.month, total: total, paid: pd, remaining: Math.max(0, total - pd), status: total - pd <= 0 ? 'ชำระแล้ว' : (pd > 0 ? 'ชำระบางส่วน' : 'ค้างชำระ') };
    });
  var open = billPayOpenInvoices_(room, invRows, payRows, party), out = 0;
  open.forEach(function (o) { out += o.remaining; });
  return { tenancyId: t.id, invoices: list, outstanding: out, credit: Math.max(0, billPayCredit_(room, invRows, payRows, '', party)) };
}

/* ------------------------------------------------------------------ */
/*  ย้ายข้อมูลเดิม (ครั้งเดียว · ผู้ดูแล) — ตัวอย่าง (ไม่บันทึก) → ยืนยัน · รันซ้ำได้      */
/* ------------------------------------------------------------------ */

function tenMonthOf_(iso) { return String(iso || '').slice(0, 7); }

/** การเข้าพัก t (ฟิลด์ room/status/วันที่) ครอบเดือนบิล m ('YYYY-MM') หรือไม่ */
function tenancyCoversMonth_(t, m) {
  var g = tenancyRange_(t), s = tenMonthOf_(g.start) || '0000-00', e = g.end ? tenMonthOf_(g.end) : '9999-99';
  return s <= m && m <= e;
}

function tenLatestStart_(list) {
  var best = null;
  list.forEach(function (t) { if (!best || tenancyRange_(t).start >= tenancyRange_(best).start) best = t; });
  return best;
}

/** เลือกการเข้าพักสำหรับบิล: ชื่อตรง+ช่วงวันที่ครอบ → ชื่อตรงอย่างเดียว → (เฉพาะบิลที่ไม่มีชื่อ) ช่วงวันที่อย่างเดียว → null */
function tenancyPickForMonth_(name, month, list, nameOf) {
  var nm = billTenantNorm_(name);
  var byName = nm ? list.filter(function (t) { return billTenantNorm_(nameOf(t)) === nm; }) : [];
  var both = byName.filter(function (t) { return tenancyCoversMonth_(t, month); });
  if (both.length) return tenLatestStart_(both);
  if (byName.length) {
    var before = byName.filter(function (t) { return (tenMonthOf_(tenancyRange_(t).start) || '0000-00') <= month; });
    if (before.length) return tenLatestStart_(before);
    var first = null;
    byName.forEach(function (t) { if (!first || tenancyRange_(t).start < tenancyRange_(first).start) first = t; });
    return first;
  }
  if (nm) return null;                       // มีชื่อแต่ไม่ตรงชื่อใครในห้อง → ไม่เดาตามช่วงวันที่ (ค้างไว้ในรายงาน)
  var byRange = list.filter(function (t) { return tenancyCoversMonth_(t, month); });
  return byRange.length ? tenLatestStart_(byRange) : null;
}

/** คีย์ของตัวอย่าง (ผลย่อของสิ่งที่จะเขียน/ยอดก่อน-หลัง) — ยืนยันต้องส่งคีย์เดิมมา ถ้าข้อมูลเปลี่ยนหลังดูตัวอย่างคีย์จะไม่ตรง */
function tenPreviewKey_(rep) {
  var str = JSON.stringify([rep.counts, rep.diffRooms, rep.balances, rep.unlinkedInvoices.map(function (x) { return x.id; }), rep.unlinkedPayments.map(function (x) { return x.id; }),
    rep.conflicts, rep.merged, rep.moveOutsFilled, rep.current]);
  var h = 5381;
  for (var i = 0; i < str.length; i++) h = ((h * 33) ^ str.charCodeAt(i)) >>> 0;
  return 'pk' + h.toString(16) + '-' + str.length;
}

function tenancyMigratePlan_() {
  requireBillHost_();
  var horga = readRows_(SHEETS.HORGA_TENANTS).slice().sort(function (a, b) {
    return tenRoomCmp_(a.room, b.room) || (String(a.startDate) < String(b.startDate) ? -1 : String(a.startDate) > String(b.startDate) ? 1 : 0);
  });
  var exTenants = readRows_(SHEETS.TENANTS), exTenancies = readRows_(SHEETS.TENANCIES);
  var roomRows = readRows_(SHEETS.ROOMS), invRows = readRows_(SHEETS.BILL_INVOICES), payRows = readRows_(SHEETS.BILL_PAYMENTS);
  var roomBy = {};
  roomRows.forEach(function (r) { roomBy[String(r.room)] = r; });
  var tenantBy = {}, used = {}, haveHorga = {};
  exTenants.forEach(function (t) { tenantBy[String(t.id)] = t; used[String(t.id)] = true; });
  exTenancies.forEach(function (t) { used[String(t.id)] = true; if (t.horgaTenantId) haveHorga[String(t.horgaTenantId)] = true; });
  exTenants.forEach(function (t) { if (t.horgaTenantId) haveHorga[String(t.horgaTenantId)] = true; });      // ผู้เช่าที่มีอยู่แล้ว (แม้การเข้าพักถูกลบไป) ไม่สร้างซ้ำ
  tenRemovedHorga_().forEach(function (id) { haveHorga[String(id)] = true; });                              // การเข้าพักที่ลบไปแล้ว ไม่สร้างกลับมา
  var newId = function (prefix) { var id; do { id = uid_(prefix); } while (used[id]); used[id] = true; return id; };
  var nowIso = new Date().toISOString();
  var newTenants = [], newTenancies = [], report = { warnings: [] };

  // ---- 1. จาก HorgaTenants (1 แถว = 1 คน + 1 การเข้าพัก) ----
  var todayP = todayIso_(), merges = [];
  var emptyV = function (v) { return v === '' || v === null || v === undefined; };
  horga.forEach(function (h) {
    if (haveHorga[String(h.id)]) return;
    // ชื่อตรงกับการเข้าพักที่มีอยู่ในห้อง (เช่น บันทึกเองก่อนย้ายข้อมูล) → รวมเข้าอันเดิม เติมเฉพาะช่องว่าง ไม่สร้างซ้ำ
    var nmH = billTenantNorm_(h.name), exHit = null;
    if (nmH) exTenancies.forEach(function (t) {
      if (exHit || String(t.room) !== String(h.room) || t.horgaTenantId) return;
      var tn0 = tenantBy[String(t.tenantId)];
      if (tn0 && billTenantNorm_(tn0.name) === nmH) exHit = t;
    });
    if (exHit) {
      var patch = { horgaTenantId: String(h.id) }, tPatch = {}, tn1 = tenantBy[String(exHit.tenantId)];
      [['moveInDate', h.startDate], ['contractStart', h.startDate], ['contractMonths', h.contractMonths], ['contractEnd', h.endDate], ['depositSatang', h.depositSatang], ['depositDocNo', h.depositDocNo]].forEach(function (q) {
        if (emptyV(exHit[q[0]]) && !emptyV(q[1])) patch[q[0]] = q[1];
      });
      if (emptyV(tn1.horgaTenantId)) tPatch.horgaTenantId = String(h.id);
      TENANT_PRIVATE_KEYS.forEach(function (k) { if (emptyV(tn1[k]) && !emptyV(h[k])) tPatch[k] = h[k]; });
      Object.assign(exHit, patch); Object.assign(tn1, tPatch);
      merges.push({ room: String(h.room), name: tenText_(tn1.name), tenancyId: String(exHit.id), tenantId: String(tn1.id), patch: patch, tenantPatch: tPatch });
      return;
    }
    var tid = newId('TN'), cid = newId('TC');
    var tn = { id: tid, source: 'horga', horgaTenantId: String(h.id), createdAt: nowIso, createdBy: 'ย้ายข้อมูล', updatedAt: nowIso, updatedBy: 'ย้ายข้อมูล' };
    TENANT_PRIVATE_KEYS.forEach(function (k) { if (h[k] !== undefined && h[k] !== null) tn[k] = h[k]; });
    var isActive = h.inCurrentList === true && (!tenText_(h.moveOutDate) || tenText_(h.moveOutDate) > todayP);      // วันย้ายออกในอนาคต = ยังอยู่
    var tc = {
      id: cid, room: String(h.room), tenantId: tid, coTenantIds: '[]', status: isActive ? TENANCY_ACTIVE : TENANCY_ENDED,
      moveInDate: tenText_(h.startDate), contractStart: tenText_(h.startDate), contractMonths: h.contractMonths === '' || h.contractMonths === undefined ? null : h.contractMonths, contractEnd: tenText_(h.endDate),
      depositSatang: h.depositSatang === '' || h.depositSatang === undefined ? null : h.depositSatang, depositDocNo: tenText_(h.depositDocNo), meterElecIn: '', meterWaterIn: '',
      moveOutDate: tenText_(h.moveOutDate), endReason: '', terms: '[]', note: '', source: 'horga', horgaTenantId: String(h.id),
      createdAt: nowIso, createdBy: 'ย้ายข้อมูล', updatedAt: nowIso, updatedBy: 'ย้ายข้อมูล', history: '[]'
    };
    newTenants.push(tn); newTenancies.push(tc); tenantBy[tid] = tn;
  });

  // ---- 3. ห้องที่ได้ active มากกว่า 1 ----
  var conflicts = [];
  var rooms = {};
  newTenancies.forEach(function (t) { (rooms[t.room] = rooms[t.room] || []).push(t); });
  Object.keys(rooms).forEach(function (room) {
    var cands = rooms[room].filter(function (t) { return t.status === TENANCY_ACTIVE; });
    var existing = tenancyActive_(room, exTenancies);
    if (!cands.length || (!existing && cands.length === 1)) return;
    var winner = null, reason = '';
    if (existing) { reason = 'มีผู้เข้าพักปัจจุบันในระบบแล้ว'; }
    else {
      var rn = billTenantNorm_(roomBy[room] ? roomBy[room].tenant : '');
      var byName = rn ? cands.filter(function (t) { return billTenantNorm_(tenantBy[t.tenantId].name) === rn; }) : [];
      if (byName.length) { winner = tenLatestStart_(byName); reason = 'ชื่อตรงกับทะเบียนห้อง'; }
      else { winner = tenLatestStart_(cands); reason = 'วันเริ่มสัญญาล่าสุด'; }
    }
    var kept = existing ? { name: tenText_(tenantBy[String(existing.tenantId)] ? tenantBy[String(existing.tenantId)].name : ''), startDate: tenText_(existing.contractStart || existing.moveInDate) }
      : { name: tenText_(tenantBy[winner.tenantId].name), startDate: winner.contractStart };
    var ended = [];
    cands.forEach(function (t) {
      if (t === winner) return;
      t.status = TENANCY_ENDED;
      t.endReason = 'ข้อมูลซ้อนตอนย้ายข้อมูล';
      var wStart = existing ? tenText_(existing.contractStart || existing.moveInDate) : winner.contractStart;
      if (wStart && t.contractStart && t.contractStart < wStart) t.moveOutDate = tenAddDays_(wStart, -1);
      ended.push({ name: tenText_(tenantBy[t.tenantId].name), startDate: t.contractStart });
    });
    conflicts.push({ room: room, kept: kept, ended: ended, reason: reason });
  });

  // ---- 2. ห้องที่ Rooms มีชื่อแต่ยังไม่มี active ----
  var activeNow = function (room) {
    return exTenancies.some(function (t) { return String(t.room) === room && t.status === TENANCY_ACTIVE; }) ||
      newTenancies.some(function (t) { return t.room === room && t.status === TENANCY_ACTIVE; });
  };
  var fromRooms = [], roomsSkipped = [];
  roomRows.forEach(function (r) {
    var room = String(r.room);
    if (!billTenantNorm_(r.tenant) || activeNow(room)) return;
    if (r.status !== BILL_OCCUPIED) { roomsSkipped.push({ room: room, status: r.status }); return; }
    var tid = newId('TN'), cid = newId('TC');
    var tn = { id: tid, source: 'rooms', horgaTenantId: '', name: tenText_(r.tenant).trim(), phone: tenText_(r.phone), createdAt: nowIso, createdBy: 'ย้ายข้อมูล', updatedAt: nowIso, updatedBy: 'ย้ายข้อมูล' };
    var tc = {
      id: cid, room: room, tenantId: tid, coTenantIds: '[]', status: TENANCY_ACTIVE, moveInDate: tenText_(r.moveIn), contractStart: '', contractMonths: null, contractEnd: '',
      depositSatang: null, depositDocNo: '', meterElecIn: '', meterWaterIn: '', moveOutDate: '', endReason: '', terms: '[]', note: '', source: 'rooms', horgaTenantId: '',
      createdAt: nowIso, createdBy: 'ย้ายข้อมูล', updatedAt: nowIso, updatedBy: 'ย้ายข้อมูล', history: '[]'
    };
    newTenants.push(tn); newTenancies.push(tc); tenantBy[tid] = tn; fromRooms.push(room);
  });

  // ---- Horga ที่จบแต่ไม่มีวันย้ายออก → วันก่อนผู้เข้าพักถัดไปของห้องจะเริ่ม ----
  var moveOutsFilled = [], byRoomAll = {};
  exTenancies.concat(newTenancies).forEach(function (t) { (byRoomAll[String(t.room)] = byRoomAll[String(t.room)] || []).push(t); });
  newTenancies.forEach(function (t) {
    if (t.status !== TENANCY_ENDED || t.moveOutDate || t.source !== 'horga') return;
    var st = tenText_(t.moveInDate || t.contractStart), next = '';
    (byRoomAll[String(t.room)] || []).forEach(function (o) {
      var os = tenText_(o.moveInDate || o.contractStart);
      if (o !== t && os && st && os > st && (!next || os < next)) next = os;
    });
    if (!next) return;
    var d = tenAddDays_(next, -1);
    if (d >= st) { t.moveOutDate = d; moveOutsFilled.push({ room: String(t.room), name: tenText_(tenantBy[t.tenantId].name), moveOutDate: d }); }
  });

  // ---- ผู้เช่าปัจจุบันของแต่ละห้องหลังย้าย + ห้องที่ชื่อไม่ตรง Rooms ----
  var allTenancies = exTenancies.concat(newTenancies);
  var nameOf = function (t) { var tn = tenantBy[String(t.tenantId)]; return tn ? tenText_(tn.name) : ''; };
  var currentBy = {}, mismatches = [], current = [];
  allTenancies.forEach(function (t) { if (t.status === TENANCY_ACTIVE && !currentBy[String(t.room)]) currentBy[String(t.room)] = t; });
  Object.keys(currentBy).sort(tenRoomCmp_).forEach(function (room) {
    var t = currentBy[room];
    current.push({ room: room, name: nameOf(t), source: t.source });
    var rn = billTenantNorm_(roomBy[room] ? roomBy[room].tenant : '');
    if (rn !== billTenantNorm_(nameOf(t))) mismatches.push({ room: room, roomTenant: roomBy[room] ? tenText_(roomBy[room].tenant) : '', tenancyTenant: nameOf(t) });
  });

  // ---- 4. ผูกบิลเดิม ----
  var byRoom = {};
  allTenancies.forEach(function (t) { (byRoom[String(t.room)] = byRoom[String(t.room)] || []).push(t); });
  var invLink = {}, unlinkedInv = [];
  invRows.forEach(function (r) {
    if (String(r.tenancyId || '')) return;
    var hit = tenancyPickForMonth_(r.tenant, String(r.month), byRoom[String(r.room)] || [], nameOf);
    if (hit) invLink[String(r.id)] = String(hit.id); else unlinkedInv.push({ id: r.id, docNo: r.docNo || '', room: String(r.room), month: r.month, status: r.status });
  });
  var invTenancy = {};
  invRows.forEach(function (r) { invTenancy[String(r.id)] = String(r.tenancyId || '') || invLink[String(r.id)] || ''; });

  // ---- 5. ผูกใบเสร็จ ----
  var payLink = {}, unlinkedPay = [];
  payRows.forEach(function (r) {
    if (String(r.payerTenancyId || '')) return;
    var ids = {}, n = 0;
    billPayAllocs_(r).forEach(function (a) { var tid = invTenancy[String(a.invId)]; if (tid && !ids[tid]) { ids[tid] = true; n++; } });
    var list = byRoom[String(r.room)] || [], hit = null;
    if (n === 1) hit = list.filter(function (t) { return ids[String(t.id)]; })[0] || null;
    if (!hit) {
      var nm = billTenantNorm_(r.payer), byName = nm ? list.filter(function (t) { return billTenantNorm_(nameOf(t)) === nm; }) : [];
      var covered = byName.filter(function (t) { return tenancyCoversMonth_(t, tenMonthOf_(r.payDate)); });
      hit = covered.length ? tenLatestStart_(covered) : (byName.length ? tenLatestStart_(byName) : null);
      if (!hit && !nm) {            // ใบเสร็จเดิมไม่มีชื่อผู้จ่าย → การเข้าพักของห้องที่ครอบวันที่รับเงิน
        var pd = String(r.payDate || '').slice(0, 10);
        var cov = list.filter(function (t) { var g = tenancyRange_(t); return (!g.start || g.start <= pd) && (!g.end || pd <= g.end); });
        hit = cov.length ? tenLatestStart_(cov) : null;
      }
    }
    if (hit) payLink[String(r.id)] = String(hit.id); else unlinkedPay.push({ id: r.id, docNo: r.docNo || '', room: String(r.room), payDate: r.payDate, status: r.status });
  });

  // ---- 6. ยอดค้าง/เครดิต/ค่าปรับ ก่อน vs หลัง ----
  var invAfter = invRows.map(function (r) { return Object.assign({}, r, { tenancyId: String(r.tenancyId || '') || invLink[String(r.id)] || '' }); });
  var payAfter = payRows.map(function (r) { return Object.assign({}, r, { payerTenancyId: String(r.payerTenancyId || '') || payLink[String(r.id)] || '' }); });
  var vals = billBuildingValues_(), lateCfg = billInvLateCfg_(vals), today = todayIso_(), billRooms = {};
  readRows_(SHEETS.BILL_ROOMS).forEach(function (r) { billRooms[String(r.room)] = r; });
  var measure = function (room, inv, pay, party) {
    var open = billPayOpenInvoices_(room, inv, pay, party), out = 0, late = 0, mode = billInvLateMode_(billRooms[room], vals);
    open.forEach(function (o) {
      out += o.remaining;
      var lf = billInvLateFor_(o.inv, mode, lateCfg, pay, today);
      late += lf ? lf.satang : 0;
    });
    return { outstanding: out, lateFee: late, credit: Math.max(0, billPayCredit_(room, inv, pay, '', party)) };
  };
  // ยอดรวมทุกฝ่ายของห้อง: ค้าง/ค่าปรับทั้งห้อง + เครดิตรวมของทุกฝ่ายที่พบในบิล/ใบเสร็จ (ไม่ดูแค่ผู้เช่าปัจจุบัน — ผูกผิดคนจะโผล่ตรงนี้)
  var measureAll = function (room, inv, pay) {
    var seen = {}, parties = [], credit = 0;
    var add = function (x) {
      if (!billTenantNorm_(x.name)) return;                 // ชื่อว่างจับคู่ได้ทุกคน — นับซ้ำไม่ได้
      var k = x.tenancyId ? 'T' + x.tenancyId : 'N' + billTenantNorm_(x.name);
      if (!seen[k]) { seen[k] = true; parties.push(x); }
    };
    inv.forEach(function (r) { if (String(r.room) === room && r.status === 'ออกแล้ว') add(billPartyInv_(r)); });
    pay.forEach(function (r) { if (String(r.room) === room && r.status === 'ยืนยันแล้ว') add(billPartyPay_(r)); });
    parties.forEach(function (x) { credit += Math.max(0, billPayCredit_(room, inv, pay, '', x)); });
    var all = measure(room, inv, pay);
    return { outstanding: all.outstanding, lateFee: all.lateFee, credit: credit, parties: parties.length };
  };
  var balances = [], diffs = [], seenRoom = {};
  var roomList = roomRows.map(function (r) { return String(r.room); });
  invRows.concat(payRows).forEach(function (r) { var k = String(r.room); if (roomList.indexOf(k) < 0) roomList.push(k); });
  roomList.sort(tenRoomCmp_).forEach(function (room) {
    if (seenRoom[room]) return;
    seenRoom[room] = true;
    var rr = roomBy[room], cur = currentBy[room];
    var before = measure(room, invRows, payRows, tenText_(rr ? rr.tenant : ''));
    var afterParty = cur ? { name: nameOf(cur), tenancyId: String(cur.id) } : { name: tenText_(rr ? rr.tenant : ''), tenancyId: '' };
    var after = measure(room, invAfter, payAfter, afterParty);
    var allB = measureAll(room, invRows, payRows), allA = measureAll(room, invAfter, payAfter);
    // รายฝ่าย (ตามชื่อบนบิล/ใบเสร็จ): ยอดของแต่ละชื่อ ก่อน (เทียบชื่อ) vs หลัง (เทียบการเข้าพัก) ต้องเท่ากัน — ข้ามชื่อที่มีหลายการเข้าพัก (นับซ้ำ)
    var nameSet = {}, partyDiff = [];
    invRows.forEach(function (r) { if (String(r.room) === room && billTenantNorm_(r.tenant)) nameSet[billTenantNorm_(r.tenant)] = true; });
    payRows.forEach(function (r) { if (String(r.room) === room && billTenantNorm_(r.payer)) nameSet[billTenantNorm_(r.payer)] = true; });
    Object.keys(nameSet).forEach(function (nm) {
      var mine = (byRoom[room] || []).filter(function (t) { return billTenantNorm_(nameOf(t)) === nm; });
      if (mine.length > 1) return;
      var pb = measure(room, invRows, payRows, nm);
      var pa = measure(room, invAfter, payAfter, { name: nm, tenancyId: mine.length ? String(mine[0].id) : '' });
      if (pb.outstanding !== pa.outstanding || pb.credit !== pa.credit || pb.lateFee !== pa.lateFee) partyDiff.push(nm);
    });
    var same = before.outstanding === after.outstanding && before.credit === after.credit && before.lateFee === after.lateFee &&
      allB.outstanding === allA.outstanding && allB.credit === allA.credit && allB.lateFee === allA.lateFee && !partyDiff.length;
    if (before.outstanding || before.credit || before.lateFee || after.outstanding || after.credit || after.lateFee || allB.credit || allA.credit || !same) balances.push({ room: room, before: before, after: after, all: { before: allB, after: allA }, partyDiff: partyDiff, same: same });
    if (!same) diffs.push(room);
  });

  var finishReport = function (rep) { rep.previewKey = tenPreviewKey_(rep); return rep; };
  var counts = {
    tenants: newTenants.length, tenancies: newTenancies.length, fromHorga: newTenancies.filter(function (t) { return t.source === 'horga'; }).length, fromRooms: fromRooms.length,
    invoicesLinked: Object.keys(invLink).length, paymentsLinked: Object.keys(payLink).length
  };
  return {
    plan: { tenants: newTenants, tenancies: newTenancies, invLink: invLink, payLink: payLink, merges: merges },
    report: finishReport({ counts: counts, current: current, conflicts: conflicts, mismatches: mismatches, roomsSkipped: roomsSkipped, unlinkedInvoices: unlinkedInv, unlinkedPayments: unlinkedPay,
      merged: merges.map(function (m) { return { room: m.room, name: m.name, tenancyId: m.tenancyId }; }), moveOutsFilled: moveOutsFilled,
      balances: balances, diffRooms: diffs, balanced: diffs.length === 0, alreadyMigrated: tenancyMigrated_() })
  };
}

/** ดูตัวอย่าง (ไม่บันทึกอะไรเลย) */
function tenancyMigratePreview_() {
  return tenancyMigratePlan_().report;
}

/** ยืนยัน: เขียนผู้เช่า/การเข้าพักใหม่ แล้วผูกบิล/ใบเสร็จ (รันซ้ำไม่สร้างซ้ำ) · ยอดก่อน-หลังไม่เท่ากัน → ไม่ทำ เว้นแต่ p.acceptDifferences === true */
function tenancyMigrateApply_(p, role, by) {
  requireBillHost_();
  var res = tenancyMigratePlan_(), plan = res.plan;
  var given = p && p.previewKey !== undefined && p.previewKey !== null ? String(p.previewKey) : '';
  if (!given) throw new Error('ต้องกด "ดูตัวอย่าง" ก่อน แล้วยืนยันด้วยตัวอย่างนั้น');
  if (given !== res.report.previewKey) throw new Error('ข้อมูลเปลี่ยนไปหลังดูตัวอย่าง — กรุณากด "ดูตัวอย่าง" ใหม่ แล้วตรวจก่อนยืนยันอีกครั้ง');
  if (!res.report.balanced && p && p.acceptDifferences === true && !given) throw new Error('ต้องดูตัวอย่างก่อน แล้วยืนยันด้วยตัวอย่างนั้น (ยอดต่างกันใน ' + res.report.diffRooms.length + ' ห้อง)');
  if (!res.report.balanced && !(p && p.acceptDifferences === true)) {
    throw new Error('ยอดค้าง/เครดิต/ค่าปรับก่อนและหลังย้ายไม่เท่ากันใน ' + res.report.diffRooms.length + ' ห้อง (' + res.report.diffRooms.slice(0, 6).join(', ') + ') — ตรวจตัวอย่างก่อน แล้วค่อยยืนยันทั้งที่ต่างกัน');
  }
  plan.merges.forEach(function (m) {
    var tr = findRow_(SHEETS.TENANCIES, m.tenancyId), tn = findRow_(SHEETS.TENANTS, m.tenantId);
    if (tr && m.patch && m.patch.moveInDate !== undefined) moveInDatePlan_(tr, m.patch.moveInDate);   // เติมวันเข้าพักเปลี่ยนเดือนไม่ได้ถ้ามีใบ RI ที่ออกแล้ว
    if (tr) updateRow_(SHEETS.TENANCIES, tr._row, Object.assign({}, tr, m.patch, { updatedAt: new Date().toISOString(), updatedBy: by }));
    if (tn) updateRow_(SHEETS.TENANTS, tn._row, Object.assign({}, tn, m.tenantPatch, { updatedAt: new Date().toISOString(), updatedBy: by }));
  });
  plan.tenants.forEach(function (t) { insertRow_(SHEETS.TENANTS, t); });
  plan.tenancies.forEach(function (t) { insertRow_(SHEETS.TENANCIES, t); });
  var linkedInv = 0, linkedPay = 0;
  readRows_(SHEETS.BILL_INVOICES).forEach(function (r) {
    var id = plan.invLink[String(r.id)];
    if (!id || String(r.tenancyId || '')) return;
    updateRow_(SHEETS.BILL_INVOICES, r._row, Object.assign({}, r, { tenancyId: id }));    // ไม่แตะ updatedAt (ไม่ให้ร่างที่เปิดค้างชนกัน)
    linkedInv++;
  });
  readRows_(SHEETS.BILL_PAYMENTS).forEach(function (r) {
    var id = plan.payLink[String(r.id)];
    if (!id || String(r.payerTenancyId || '')) return;
    updateRow_(SHEETS.BILL_PAYMENTS, r._row, Object.assign({}, r, { payerTenancyId: id }));
    linkedPay++;
  });
  try { PropertiesService.getScriptProperties().setProperty(TENANCY_MIGRATED_PROP, new Date().toISOString()); } catch (e) { console.error('tenancy migrated flag -> ' + e); }
  logActivity_('ย้ายข้อมูลผู้เช่า', 'ผู้เช่า ' + plan.tenants.length + ' · การเข้าพัก ' + plan.tenancies.length, 'ผูกบิล ' + linkedInv + ' · ใบเสร็จ ' + linkedPay);
  return { created: { tenants: plan.tenants.length, tenancies: plan.tenancies.length }, merged: plan.merges.length, linked: { invoices: linkedInv, payments: linkedPay }, report: res.report };
}


/* ══════════════════════════════════════════════════════════════
   Contract.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * Contract.gs — แม่แบบสัญญาเช่า (ContractTemplates) + พิมพ์สัญญา (เฟส 2b: ฝั่งเซิร์ฟเวอร์)
 * ตารางอยู่บน Cloudflare อย่างเดียว (ไม่ซิงก์) · ไม่พึ่ง Apps Script รุ่นใหม่
 *
 * ความปลอดภัย (ขั้นเสี่ยง): ข้อความสัญญาเป็น HTML ที่ผู้ดูแลพิมพ์/วางเอง
 *   • กรองที่เซิร์ฟเวอร์ทุกครั้งที่บันทึก "และทุกครั้งที่เติมข้อมูลพิมพ์" (กันข้อมูลที่ถูกกู้จากไฟล์สำรองข้ามตัวกรอง)
 *   • ตัวกรองเขียนเอง แบบ whitelist: อ่านเป็นโทเคนแล้ว "สร้าง HTML ใหม่" จากแท็ก/แอตทริบิวต์ที่ยอมรับเท่านั้น — ไม่เคยคัดลอกข้อความดิบจากต้นฉบับไปใส่ผลลัพธ์
 *   • ข้อความธรรมดาถอดรหัส entity ครั้งเดียวแล้ว escape ใหม่ (& < >) → กรองซ้ำได้ผลเดิม (idempotent)
 *   • ค่าที่เติมในช่อง {…} ถูก escape ก่อนแทรกเสมอ
 */

var CONTRACT_HTML_MAX = 200 * 1024;          // ตัวอักษรของข้อความสัญญาหนึ่งชุด
var CONTRACT_ROW_BYTES = 1500000;            // ไบต์ UTF-8 รวมของข้อความ + ประวัติรุ่นก่อน (JSON ที่เก็บจริง) ในแถวเดียว (แถว SQLite ≤ 2 MB)
var CONTRACT_HISTORY_MAX = 10;
var CONTRACT_TPL_MAX = 50;
var CONTRACT_MAX_DEPTH = 40;
var CONTRACT_BLANK = '........................';

/** แท็กที่ยอมรับ (font แปลงเป็น span) · ที่เหลือตัดแท็กทิ้งเหลือข้อความ */
var CONTRACT_TAGS = { p: 1, br: 1, b: 1, strong: 1, i: 1, em: 1, u: 1, s: 1, h1: 1, h2: 1, h3: 1, h4: 1, ul: 1, ol: 1, li: 1,
  table: 1, thead: 1, tbody: 1, tr: 1, th: 1, td: 1, span: 1, div: 1, blockquote: 1, hr: 1, font: 1 };
var CONTRACT_VOID = { br: 1, hr: 1 };
/** ตัดทั้งแท็กและเนื้อหาข้างใน */
var CONTRACT_SKIP = { script: 1, style: 1, iframe: 1, object: 1, svg: 1, math: 1, a: 1, form: 1, textarea: 1, select: 1, button: 1,
  noscript: 1, template: 1, applet: 1, head: 1, title: 1, frameset: 1, frame: 1, xmp: 1, noembed: 1, noframes: 1, audio: 1, video: 1, canvas: 1, plaintext: 1 };
/** เนื้อหาเป็นข้อความดิบ — หาแท็กปิดตัวแรก (ไม่นับซ้อน) */
var CONTRACT_RAW = { script: 1, style: 1, textarea: 1, title: 1, xmp: 1, noscript: 1, noembed: 1, noframes: 1, plaintext: 1, iframe: 1 };

var CONTRACT_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', reg: '®', deg: '°',
  times: '×', middot: '·', ndash: '–', mdash: '—', hellip: '…', bull: '•', laquo: '«', raquo: '»' };
var CONTRACT_CTRL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F‎‏‪-‮⁦-⁩﻿]/g;
var CONTRACT_FONT_SIZES = ['10px', '13px', '16px', '18px', '24px', '32px', '48px'];

/** ตัวพิมพ์เล็กเฉพาะ A-Z (ไม่เปลี่ยนความยาวข้อความเหมือน toLowerCase ของยูนิโค้ด) */
function contractLower_(s) {
  return s.replace(/[A-Z]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) + 32); });
}

/** ถอดรหัส entity (ชื่อที่รู้จัก + เลขฐาน 10/16) · ไม่รู้จัก = คงเดิม · เลขนอกช่วง/ตัวควบคุม = ตัดทิ้ง */
function contractDecode_(s) {
  return String(s).replace(/&(#[xX][0-9a-fA-F]{1,6}|#[0-9]{1,7}|[A-Za-z][A-Za-z0-9]{1,8});?/g, function (all, body) {
    if (body.charAt(0) === '#') {
      var hex = body.charAt(1) === 'x' || body.charAt(1) === 'X';
      var cp = hex ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!(cp > 0) || cp > 0x10FFFF || (cp >= 0xD800 && cp <= 0xDFFF)) return '';
      return String.fromCodePoint(cp);
    }
    var k = contractLower_(body);
    return Object.prototype.hasOwnProperty.call(CONTRACT_ENTITIES, k) ? CONTRACT_ENTITIES[k] : all;
  });
}

/** ข้อความธรรมดา → escape (& < >) · nbsp เก็บเป็น &nbsp; */
function contractEsc_(s) {
  return String(s === null || s === undefined ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/ /g, '&nbsp;');
}

/** ข้อความระหว่างแท็ก (ดิบจากต้นฉบับ) → ถอดรหัสครั้งเดียว + ตัดตัวควบคุม + escape ใหม่ */
function contractText_(raw) {
  return contractEsc_(contractDecode_(raw).replace(CONTRACT_CTRL, ''));
}

/* ------------------------------------------------------------------ */
/*  ตัวอ่านแท็ก                                                          */
/* ------------------------------------------------------------------ */

/**
 * อ่านแอตทริบิวต์ต่อจากชื่อแท็ก (เริ่มที่ pos) → { attrs: [{ name, value }], end } · end = ตำแหน่งหลัง '>' · อ่านไม่จบ (ไม่มี '>'/เครื่องหมายคำพูดไม่ปิด) → null
 */
function contractParseAttrs_(s, pos) {
  var n = s.length, i = pos, attrs = [];
  for (;;) {
    while (i < n && /[\s\/]/.test(s.charAt(i))) i++;
    if (i >= n) return null;
    if (s.charAt(i) === '>') return { attrs: attrs, end: i + 1 };
    var ns = i;
    while (i < n && !/[\s=>\/]/.test(s.charAt(i))) i++;
    var name = contractLower_(s.slice(ns, i));
    if (i === ns) { i++; continue; }      // ตัวอักษรแปลก (เช่น "=") ที่ไม่ใช่ชื่อ ข้ามไป
    while (i < n && /\s/.test(s.charAt(i))) i++;
    var value = '';
    if (s.charAt(i) === '=') {
      i++;
      while (i < n && /\s/.test(s.charAt(i))) i++;
      var q = s.charAt(i);
      if (q === '"' || q === "'") {
        var close = s.indexOf(q, i + 1);
        if (close < 0) return null;
        value = s.slice(i + 1, close);
        i = close + 1;
      } else {
        var vs = i;
        while (i < n && !/[\s>]/.test(s.charAt(i))) i++;
        value = s.slice(vs, i);
      }
    }
    if (attrs.length < 40) attrs.push({ name: name, value: value });
  }
}

/** ค่า style ที่ผ่านตัวกรอง (ตัวพิมพ์เล็ก ไม่มีช่องว่างเกิน) · ไม่ผ่านทั้งหมด = '' */
var CONTRACT_LEN_RE = /^-?\d{1,3}(\.\d{1,2})?(px|pt|em|rem|%)?$/;
var CONTRACT_COLOR_RE = /^(#[0-9a-f]{3,4}|#[0-9a-f]{6}|#[0-9a-f]{8}|rgb\(\d{1,3},\d{1,3},\d{1,3}\)|rgba\(\d{1,3},\d{1,3},\d{1,3},(0|1|0?\.\d{1,3}|1\.0)\)|[a-z]{3,20})$/;
function contractStyleValue_(prop, v) {
  switch (prop) {
    case 'font-weight': return /^(normal|bold|bolder|lighter|[1-9]00)$/.test(v) ? v : '';
    case 'font-style': return /^(normal|italic|oblique)$/.test(v) ? v : '';
    case 'text-decoration': return /^(none|(underline|line-through|overline)( (underline|line-through|overline)){0,2})$/.test(v) ? v : '';
    case 'text-align': return /^(left|right|center|justify|start|end)$/.test(v) ? v : '';
    case 'font-size':
      if (/^(xx-small|x-small|small|medium|large|x-large|xx-large|smaller|larger)$/.test(v)) return v;
      return CONTRACT_LEN_RE.test(v) && v.charAt(0) !== '-' && v !== '0' ? v : '';
    case 'margin-left': return CONTRACT_LEN_RE.test(v) ? v : '';
    case 'padding-left': return CONTRACT_LEN_RE.test(v) && v.charAt(0) !== '-' ? v : '';
    case 'color':
    case 'background-color': return CONTRACT_COLOR_RE.test(v) ? v : '';
  }
  return '';
}

function contractStyle_(decoded) {
  var v = contractLower_(String(decoded));
  if (/\\|\/\*/.test(v)) return '';
  var seen = {}, out = [];
  v.split(';').forEach(function (decl) {
    var m = /^\s*([a-z-]+)\s*:\s*([^:]+?)\s*$/.exec(decl);
    if (!m) return;
    var val = m[2].replace(/\s+/g, ' ');
    if (/^(rgb|rgba)\(/.test(val)) val = val.replace(/\s+/g, '');
    val = contractStyleValue_(m[1], val);
    if (!val || seen[m[1]]) return;
    seen[m[1]] = true;
    out.push(m[1] + ':' + val + ';');
  });
  var css = out.join('');
  return /^[a-z0-9#%.,():; \-]*$/.test(css) ? css : '';
}

/** แอตทริบิวต์ที่ยอมรับของแท็กหนึ่ง → ข้อความ ` class="…" colspan=… style="…"` (ผลลัพธ์ประกอบจากค่าที่ตรวจแล้วเท่านั้น) */
function contractAttrs_(tag, attrs) {
  var style = '', cls = '', colspan = '', rowspan = '';
  attrs.forEach(function (a) {
    var val = contractDecode_(a.value).replace(CONTRACT_CTRL, '');
    if (a.name === 'style') {
      style += contractStyle_(val);
    } else if (a.name === 'class') {
      var keep = [];
      val.split(/\s+/).forEach(function (c) {
        c = contractLower_(c);
        if (/^ct-[a-z0-9_-]{1,40}$/.test(c) && keep.indexOf(c) < 0) keep.push(c);
      });
      if (keep.length) cls = keep.join(' ');
    } else if ((a.name === 'colspan' || a.name === 'rowspan') && (tag === 'td' || tag === 'th')) {
      var m = /^\s*([1-9]\d?)\s*$/.exec(val);
      if (m) { if (a.name === 'colspan') colspan = m[1]; else rowspan = m[1]; }
    } else if (tag === 'font' && a.name === 'color') {
      style = contractStyle_('color:' + val) + style;
    } else if (tag === 'font' && a.name === 'size') {
      var z = /^\s*([1-7])\s*$/.exec(val);
      if (z) style = 'font-size:' + CONTRACT_FONT_SIZES[Number(z[1]) - 1] + ';' + style;
    }
  });
  return (cls ? ' class="' + cls + '"' : '') + (colspan ? ' colspan="' + colspan + '"' : '') + (rowspan ? ' rowspan="' + rowspan + '"' : '') +
    (style ? ' style="' + style + '"' : '');
}

/** ข้ามเนื้อหาของแท็กที่ตัดทิ้ง (เริ่มที่ pos = หลังแท็กเปิด) → ตำแหน่งหลังแท็กปิด · ไม่พบแท็กปิด = ตัดถึงท้ายข้อความ */
function contractSkipContent_(low, name, pos) {
  var n = low.length;
  if (CONTRACT_RAW[name]) {
    var from = pos;
    for (;;) {
      var at = low.indexOf('</' + name, from);
      if (at < 0) return n;
      var ch = low.charAt(at + 2 + name.length);
      if (ch === '' || /[\s\/>]/.test(ch)) {
        var gt = low.indexOf('>', at);
        return gt < 0 ? n : gt + 1;
      }
      from = at + 2;
    }
  }
  var re = new RegExp('<(/?)' + name + '(?![a-z0-9])', 'g'), depth = 1, m;
  re.lastIndex = pos;
  while ((m = re.exec(low))) {
    if (m[1] === '/') depth--; else depth++;
    if (depth === 0) {
      var gt2 = low.indexOf('>', m.index);
      return gt2 < 0 ? n : gt2 + 1;
    }
  }
  return n;
}

/**
 * กรองข้อความสัญญา (HTML) → HTML ที่ปลอดภัย · เกิน 200 KB → error · null/ว่าง → ''
 * ผลลัพธ์: เฉพาะแท็กใน CONTRACT_TAGS + แอตทริบิวต์ style(กรองแล้ว)/class(ct-*)/colspan/rowspan · ข้อความ escape แล้ว · แท็กปิดครบ
 */
function contractSanitize_(input) {
  var s = input === null || input === undefined ? '' : String(input);
  if (s.length > CONTRACT_HTML_MAX) throw new Error('ข้อความสัญญายาวเกินไป (ไม่เกิน ' + Math.floor(CONTRACT_HTML_MAX / 1024) + ' KB) — ตัดข้อความแล้วลองใหม่');
  s = s.replace(CONTRACT_CTRL, '');
  var low = contractLower_(s), n = s.length, i = 0, out = [], stack = [];
  while (i < n) {
    var lt = s.indexOf('<', i);
    if (lt < 0) { out.push(contractText_(s.slice(i))); break; }
    if (lt > i) out.push(contractText_(s.slice(i, lt)));
    i = lt;
    var c1 = s.charAt(i + 1);
    if (c1 === '!') {                                   // ความเห็น/doctype/CDATA: ตัดทิ้งทั้งก้อน (ไม่เคยคัดลอกไปผลลัพธ์)
      if (s.substr(i, 4) === '<!--') {
        var e1 = s.indexOf('-->', i + 4), e2 = s.indexOf('--!>', i + 4);
        var e = e1 < 0 ? e2 : (e2 < 0 ? e1 : Math.min(e1, e2));
        i = e < 0 ? n : e + (s.substr(e, 3) === '-->' ? 3 : 4);
      } else {
        var g = s.indexOf('>', i);
        i = g < 0 ? n : g + 1;
      }
      continue;
    }
    if (c1 === '?') { var g2 = s.indexOf('>', i); i = g2 < 0 ? n : g2 + 1; continue; }
    var closing = c1 === '/';
    var p = i + (closing ? 2 : 1);
    var nm = /^[A-Za-z][A-Za-z0-9]*/.exec(s.slice(p, p + 40));
    if (!nm) { out.push('&lt;'); i++; continue; }       // "<" ที่ไม่ใช่แท็ก = ข้อความ (ไม่สแกนไปข้างหน้า)
    var tag = contractLower_(nm[0]);
    var parsed = contractParseAttrs_(s, p + nm[0].length);
    if (!parsed) { out.push(contractText_(s.slice(i))); break; }   // แท็กไม่จบ (ไม่มี '>'/เครื่องหมายคำพูดไม่ปิดถึงท้ายข้อความ) = ที่เหลือทั้งหมดเป็นข้อความ — เบราว์เซอร์ก็ทิ้งแท็กที่ค้างถึงท้ายไฟล์ · ทำให้ตัวกรองเป็นเวลาเชิงเส้น (ไม่สแกนซ้ำจากทุก '<')
    i = parsed.end;
    if (closing) {
      if (!CONTRACT_TAGS[tag] || CONTRACT_VOID[tag]) continue;
      var want = tag === 'font' ? 'span' : tag, at = stack.lastIndexOf(want);
      if (at < 0) continue;
      while (stack.length > at) out.push('</' + stack.pop() + '>');
      continue;
    }
    if (CONTRACT_SKIP[tag]) { i = contractSkipContent_(low, tag, i); continue; }
    if (!CONTRACT_TAGS[tag]) continue;                  // แท็กไม่รู้จัก: ตัดแท็ก เก็บข้อความข้างใน
    if (CONTRACT_VOID[tag]) { out.push('<' + tag + contractAttrs_(tag, parsed.attrs) + '>'); continue; }
    if (stack.length >= CONTRACT_MAX_DEPTH) continue;
    var emit = tag === 'font' ? 'span' : tag;
    out.push('<' + emit + contractAttrs_(tag, parsed.attrs) + '>');
    stack.push(emit);
  }
  while (stack.length) out.push('</' + stack.pop() + '>');
  var html = contractJoinFields_(out.join(''));
  if (html.length > CONTRACT_HTML_MAX) throw new Error('ข้อความสัญญายาวเกินไป (ไม่เกิน ' + Math.floor(CONTRACT_HTML_MAX / 1024) + ' KB) — ตัดข้อความแล้วลองใหม่');
  return html;
}

/**
 * ชื่อช่อง {…} ที่ถูกแท็กตกแต่งคั่นกลาง (เช่น {ชื่อ<b>ผู้เช่า</b>}) → ลอกแท็กในปีกกาออกให้เหลือ {ชื่อผู้เช่า}
 * ทำเฉพาะเมื่อแท็กในปีกกาเปิด-ปิดครบคู่ในตัวเอง (ไม่ทำให้โครงสร้างแท็กเสีย) · ทำงานบนผลลัพธ์ที่กรองแล้ว จึงกรองซ้ำได้ผลเดิม
 */
function contractJoinFields_(html) {
  return html.replace(/{([^{}]{1,300})}/g, function (all, inner) {
    if (inner.indexOf('<') < 0) return all;
    var depth = [], ok = true, re = /<(\/?)([a-z0-9]+)(?: [^>]*)?>/g, m;
    while ((m = re.exec(inner))) {
      if (CONTRACT_VOID[m[2]]) continue;
      if (m[1] === '/') { if (depth.pop() !== m[2]) { ok = false; break; } } else depth.push(m[2]);
    }
    if (!ok || depth.length) return all;
    var plain = inner.replace(/<[^>]*>/g, '');
    return plain.length <= 60 ? '{' + plain + '}' : all;
  });
}

/** ข้อความล้วน (ไม่รวมแท็ก) ว่างหรือไม่ */
function contractIsBlank_(html) {
  return !String(html || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, '');
}

/* ------------------------------------------------------------------ */
/*  ช่องข้อมูล {…}                                                      */
/* ------------------------------------------------------------------ */

/** รายการช่อง (ที่เดียวของระบบ): ลำดับ/ชื่อตรง Horga 25 ช่อง + "ช่องเพิ่มเติม" ต่อท้าย · sample = ข้อมูลตัวอย่างปลอมสำหรับปุ่มดูตัวอย่าง */
var CONTRACT_FIELDS = [
  ['ชื่อหอพัก', 'main', 'หอพักตัวอย่าง'], ['ที่อยู่หอพัก', 'main', '99 ถนนตัวอย่าง แขวงทดสอบ เขตสมมติ กรุงเทพฯ 10000'],
  ['วันที่ปัจจุบัน', 'main', '5 ธันวาคม 2569'], ['เดือน/ปีปัจจุบัน', 'main', 'ธันวาคม 2569'],
  ['ชื่อผู้เช่า', 'main', 'นายตัวอย่าง ทดสอบดี'], ['ที่อยู่ผู้เช่า', 'main', '12 หมู่ 3 ตำบลตัวอย่าง อำเภอสมมติ จังหวัดทดสอบ 10000'],
  ['หมายเลขบัตรประชาชนผู้เช่า', 'main', '1-2345-67890-12-3'], ['เบอร์โทรผู้เช่า', 'main', '080-000-0000'],
  ['หมายเลขห้องพัก', 'main', '101'], ['หมายเลขชั้นของห้องพัก', 'main', '1'], ['ระยะเวลาสัญญา', 'main', '12 เดือน'],
  ['วันที่เริ่มต้นสัญญา', 'main', '1 มกราคม 2570'], ['วันที่สิ้นสุดสัญญา', 'main', '31 ธันวาคม 2570'],
  ['เงินประกันห้อง', 'main', '4,300'], ['เงินประกันห้องภาษาไทย', 'main', 'สี่พันสามร้อยบาทถ้วน'],
  ['ค่าเช่าห้อง', 'main', '4,300'], ['ค่าเช่าห้องภาษาไทย', 'main', 'สี่พันสามร้อยบาทถ้วน'],
  ['ค่าเช่าเฟอร์นิเจอร์', 'main', '800'], ['ค่าเช่าเฟอร์นิเจอร์ภาษาไทย', 'main', 'แปดร้อยบาทถ้วน'],
  ['ค่าเช่าห้องไม่รวมค่าเฟอร์นิเจอร์', 'main', '3,500'], ['ค่าเช่าห้องไม่รวมค่าเฟอร์นิเจอร์ภาษาไทย', 'main', 'สามพันห้าร้อยบาทถ้วน'],
  ['วันที่สิ้นสุดการชำระเงิน', 'main', 'วันที่ 10 ของทุกเดือน'],
  ['เลขมิเตอร์ไฟฟ้าเข้าพัก', 'main', '1234'], ['เลขมิเตอร์น้ำเข้าพัก', 'main', '56'], ['ลายเซ็นผู้เช่า', 'main', '', 'html'],
  ['ชื่อผู้พักร่วม', 'extra', 'นางสาวตัวอย่าง ร่วมพัก'], ['ค่าไฟต่อหน่วย', 'extra', '8 บาทต่อหน่วย'], ['ค่าน้ำ', 'extra', 'เหมาจ่ายเดือนละ 150 บาท'],
  ['ค่าบริการรายเดือน', 'extra', 'ค่าอินเทอร์เน็ต 200 บาท', 'html'], ['ชื่อผู้ให้เช่า', 'extra', 'ผู้ให้เช่า ตัวอย่าง'], ['ลายเซ็นผู้ให้เช่า', 'extra', '', 'html']
];

function contractFieldKnown_(name) {
  for (var i = 0; i < CONTRACT_FIELDS.length; i++) if (CONTRACT_FIELDS[i][0] === name) return true;
  return false;
}

/** รายการช่องให้หน้าเว็บ (EDITOR ขึ้นไป) — ปุ่มแทรกช่องมาจากที่นี่ที่เดียว */
function contractFields_(role) {
  requireBillHost_();
  contractNeedEditor_(role);
  return { fields: CONTRACT_FIELDS.map(function (f) { return { name: f[0], token: '{' + f[0] + '}', group: f[1] }; }) };
}

function contractNeedEditor_(role) {
  if (roleRank_(role) < roleRank_(ROLE.EDITOR)) throw new Error('ต้องเป็นผู้แก้ไขขึ้นไปจึงใช้แม่แบบสัญญาได้');
}
function contractNeedAdmin_(role) {
  if (role !== ROLE.ADMIN) throw new Error('เฉพาะผู้ดูแลเท่านั้นที่จัดการแม่แบบ/ข้อความสัญญาได้');
}

/** ชื่อช่อง {…} ในข้อความ (เฉพาะที่ไม่มีแท็กคั่นกลาง) */
function contractFieldNames_(html) {
  var out = [], m, re = /\{([^{}<>]{1,60})\}/g;
  while ((m = re.exec(String(html || '')))) {
    var k = m[1].replace(/^\s+|\s+$/g, '');
    if (out.indexOf(k) < 0) out.push(k);
  }
  return out;
}

function contractUnknownWarn_(html) {
  return contractFieldNames_(html).filter(function (k) { return !contractFieldKnown_(k); }).map(function (k) { return 'ไม่รู้จักช่อง {' + k + '} — จะแสดงตามที่พิมพ์'; });
}

/** เติมช่อง: vals[ชื่อ] = { t: ข้อความธรรมดา } | { h: HTML ที่ประกอบเอง } | ว่าง/ไม่มี = ขาด · ช่องไม่รู้จักคงเดิม */
function contractFill_(html, vals) {
  var missing = [], unknown = [];
  var out = String(html || '').replace(/\{([^{}<>]{1,60})\}/g, function (all, raw) {
    var key = raw.replace(/^\s+|\s+$/g, '');
    if (!contractFieldKnown_(key)) { if (unknown.indexOf(key) < 0) unknown.push(key); return all; }
    var v = Object.prototype.hasOwnProperty.call(vals, key) ? vals[key] : null;
    if (v && v.h !== undefined && v.h !== null && v.h !== '') return v.h;
    if (v && v.t !== undefined && v.t !== null && String(v.t).replace(/\s+/g, '') !== '') return contractEsc_(v.t);
    if (missing.indexOf(key) < 0) missing.push(key);
    return CONTRACT_BLANK;
  });
  return { html: out, missing: missing, unknown: unknown };
}

/* ------------------------------------------------------------------ */
/*  ค่าที่เติม                                                          */
/* ------------------------------------------------------------------ */

var CONTRACT_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];

/** YYYY-MM-DD → "5 ธันวาคม 2569" (พ.ศ.) · ไม่ใช่วันที่ → '' */
function contractThaiDate_(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return '';
  var mo = Number(m[2]), d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
  return d + ' ' + CONTRACT_MONTHS[mo - 1] + ' ' + (Number(m[1]) + 543);
}
function contractThaiMonth_(iso) {
  var m = /^(\d{4})-(\d{2})/.exec(String(iso || ''));
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return '';
  return CONTRACT_MONTHS[Number(m[2]) - 1] + ' ' + (Number(m[1]) + 543);
}

/** สตางค์ → "4,300" (ไม่มีเศษ) หรือ "4,300.50" · ไม่ใช่ตัวเลข → '' */
function contractMoney_(sat) {
  if (sat === null || sat === undefined || sat === '') return '';
  var n = Math.round(Number(sat));
  if (!isFinite(n)) return '';
  var t = billMoneyText_(n);
  return n % 100 === 0 ? t.replace(/\.00$/, '') : t;
}

function contractPersonName_(tn) {
  if (!tn) return '';
  var prefix = String(tn.prefix || '').trim(), name = String(tn.name || '').trim();
  if (!name) return '';
  if (!prefix) return name;
  return /^[฀-๿]+$/.test(prefix) ? prefix + name : prefix + ' ' + name;
}

/** วิธีคิดค่าไฟ/น้ำของห้อง → ข้อความ · ไม่มีค่าตั้ง = '' (ขึ้นว่าขาด) */
function contractUtilText_(br, side) {
  if (!br) return '';
  var m = String(br[side + 'Method'] || '').trim();
  if (!m) return '';
  var cfg = billRoomCfg_(br, side), num = function (v) { return contractMoney_(bahtToSatang_(v)); };
  if (m === BILL_NO_METHOD) return side === 'elec' ? 'ไม่คิดค่าไฟ' : 'ไม่คิดค่าน้ำ';
  if (m === 'อ้างอิงตามใบแจ้งหนี้') return side === 'elec' ? 'ตามบิลการไฟฟ้า' : 'ตามบิลการประปา';
  if (m === BILL_FLAT_METHOD) return billHas_(cfg.flat) ? 'เหมาจ่ายเดือนละ ' + num(cfg.flat) + ' บาท' : '';
  if (m === BILL_HEAD_METHOD) return billHas_(cfg.perHead) ? 'เหมาจ่ายหัวละ ' + num(cfg.perHead) + ' บาทต่อเดือน' : '';
  if (m === BILL_TIER_METHOD) return 'คิดตามจริงแบบขั้นบันได';
  return billHas_(cfg.rate) ? num(cfg.rate) + ' บาทต่อหน่วย' : '';
}

/** รายการค่าบริการ/ส่วนลดของห้อง → HTML (บรรทัดละรายการ) · ไม่มี = '-' */
function contractServicesHtml_(room) {
  var disc = billDiscountKind_(), svc = {};
  readRows_(SHEETS.BILL_SERVICES).forEach(function (s) { if (s.active !== false) svc[String(s.id)] = s; });
  var lines = readRows_(SHEETS.BILL_ROOM_SERVICES).filter(function (rs) { return String(rs.room) === room && svc[String(rs.serviceId)]; })
    .sort(function (a, b) { return billNum_(svc[String(a.serviceId)].order) - billNum_(svc[String(b.serviceId)].order); })
    .map(function (rs) {
      var s = svc[String(rs.serviceId)], amt = Math.abs(bahtToSatang_(rs.amount));
      return contractEsc_(s.name) + ' ' + (s.kind === disc ? '-' : '') + contractMoney_(amt) + ' บาท';
    });
  return lines.length ? lines.join('<br>') : '-';
}

function contractSignatureImg_() {
  var id = String(billBuildingValues_().bill_signature || '').trim();
  if (!id) return '';
  var f = billBlobGet_(id);
  if (!f || !/^image\/(png|jpeg|webp)$/.test(String(f.mime)) || !/^[A-Za-z0-9+\/]+={0,2}$/.test(String(f.data || ''))) return '';
  return '<img class="ct-sigimg" alt="ลายเซ็น" src="data:' + f.mime + ';base64,' + f.data + '">';
}

function contractSignBlock_(role, name, img) {
  return (img || '') + '<span class="ct-sign">ลงชื่อ ' + CONTRACT_BLANK + ' ' + role + '<br>( ' + (name ? contractEsc_(name) : CONTRACT_BLANK) + ' )</span>';
}

/** ค่าของการเข้าพักหนึ่ง (admin = เห็นเต็ม · คนอื่น = ปิดบังตามกติกา 2a) */
function contractValues_(t, admin, forSigning) {
  var tenants = tenantMap_(), tn = tenants[String(t.tenantId)] || null, b = billBuildingValues_();
  var roomRow = findRow_(SHEETS.ROOMS, t.room, 'room'), br = findRow_(SHEETS.BILL_ROOMS, t.room, 'room');
  var coIds = billInvParse_(t.coTenantIds, []);
  if (!Array.isArray(coIds)) coIds = [];
  var coNames = coIds.map(function (id) { var c = tenants[String(id)]; return c ? (admin ? contractPersonName_(c) : horgaMaskName_(c.name)) : ''; }).filter(String);
  var mask = '••••••••';
  var tenantName = !tn ? '' : (admin ? contractPersonName_(tn) : horgaMaskName_(tn.name));
  // ค่าเช่า: ช่องว่างในตั้งค่าบิล = ไม่มีข้อมูล (ไม่ใช่ 0) · ไม่มีแถวตั้งค่าบิล → ใช้ค่าเช่าในทะเบียนห้องเหมือน billRoomView_ (ค่าเฟอร์นิเจอร์ 0)
  var rent = null, furn = null;
  if (br) { rent = billHas_(br.rentRoom) ? bahtToSatang_(br.rentRoom) : null; furn = billHas_(br.rentFurniture) ? bahtToSatang_(br.rentFurniture) : null; }
  else if (roomRow && billHas_(roomRow.rent)) { rent = bahtToSatang_(roomRow.rent); furn = 0; }
  var both = rent === null ? null : rent + (furn || 0);
  var landlord = String(b.bill_signer || '').trim() || String(b.bill_name || '').trim();
  var dueDay = Number(b.bill_due_day);
  var v = {};
  var T = function (k, text) { v[k] = { t: text }; };
  T('ชื่อหอพัก', b.bill_name); T('ที่อยู่หอพัก', b.bill_address);
  T('วันที่ปัจจุบัน', contractThaiDate_(todayIso_())); T('เดือน/ปีปัจจุบัน', contractThaiMonth_(todayIso_()));
  T('ชื่อผู้เช่า', tenantName);
  T('ที่อยู่ผู้เช่า', admin ? (tn ? tn.address : '') : mask);
  if (admin) T('หมายเลขบัตรประชาชนผู้เช่า', tn ? tn.idCard : ''); else v['หมายเลขบัตรประชาชนผู้เช่า'] = { h: CONTRACT_BLANK };   // ไม่ใช่ผู้ดูแล: ไม่ให้เลขบัตรแม้แต่บางส่วน (เหมือน 2a) — เว้นจุดไข่ปลา ไม่นับเป็นช่องขาด
  T('เบอร์โทรผู้เช่า', admin ? (tn ? tn.phone : '') : horgaMaskDigits_(tn ? tn.phone : ''));
  T('หมายเลขห้องพัก', t.room); T('หมายเลขชั้นของห้องพัก', roomRow && roomRow.floor !== null && roomRow.floor !== undefined ? String(roomRow.floor) : '');
  T('ระยะเวลาสัญญา', t.contractMonths ? t.contractMonths + ' เดือน' : '');
  T('วันที่เริ่มต้นสัญญา', contractThaiDate_(t.contractStart)); T('วันที่สิ้นสุดสัญญา', contractThaiDate_(t.contractEnd));
  var dep = t.depositSatang === '' || t.depositSatang === null || t.depositSatang === undefined ? null : Number(t.depositSatang);
  T('เงินประกันห้อง', dep === null ? '' : contractMoney_(dep)); T('เงินประกันห้องภาษาไทย', dep === null ? '' : billBahtText_(dep));
  T('ค่าเช่าห้อง', both === null ? '' : contractMoney_(both)); T('ค่าเช่าห้องภาษาไทย', both === null ? '' : billBahtText_(both));
  T('ค่าเช่าเฟอร์นิเจอร์', furn === null ? '' : contractMoney_(furn)); T('ค่าเช่าเฟอร์นิเจอร์ภาษาไทย', furn === null ? '' : billBahtText_(furn));
  T('ค่าเช่าห้องไม่รวมค่าเฟอร์นิเจอร์', rent === null ? '' : contractMoney_(rent)); T('ค่าเช่าห้องไม่รวมค่าเฟอร์นิเจอร์ภาษาไทย', rent === null ? '' : billBahtText_(rent));
  T('วันที่สิ้นสุดการชำระเงิน', dueDay >= 1 && dueDay <= 31 ? 'วันที่ ' + dueDay + ' ของทุกเดือน' : '');
  T('เลขมิเตอร์ไฟฟ้าเข้าพัก', t.meterElecIn); T('เลขมิเตอร์น้ำเข้าพัก', t.meterWaterIn);
  v['ลายเซ็นผู้เช่า'] = { h: signTenantBlock_(t.id, tenantName, forSigning) };   // เซ็นออนไลน์แล้ว = รูปลายเซ็น + วันที่ (Sign.gs)
  T('ชื่อผู้พักร่วม', coNames.length ? coNames.join(', ') : '-');
  T('ค่าไฟต่อหน่วย', contractUtilText_(br, 'elec')); T('ค่าน้ำ', contractUtilText_(br, 'water'));
  v['ค่าบริการรายเดือน'] = { h: contractServicesHtml_(String(t.room)) };
  T('ชื่อผู้ให้เช่า', landlord);
  v['ลายเซ็นผู้ให้เช่า'] = { h: contractSignBlock_('ผู้ให้เช่า', landlord, contractSignatureImg_()) };
  return v;
}

/** ค่าตัวอย่างปลอมสำหรับปุ่ม "ดูตัวอย่าง" (ไม่แตะข้อมูลจริง) */
function contractSampleValues_() {
  var v = {};
  CONTRACT_FIELDS.forEach(function (f) { v[f[0]] = f[3] === 'html' ? { h: contractEsc_(f[2]) } : { t: f[2] }; });
  v['ลายเซ็นผู้เช่า'] = { h: contractSignBlock_('ผู้เช่า', 'นายตัวอย่าง ทดสอบดี') };
  v['ลายเซ็นผู้ให้เช่า'] = { h: contractSignBlock_('ผู้ให้เช่า', 'ผู้ให้เช่า ตัวอย่าง') };
  return v;
}

/* ------------------------------------------------------------------ */
/*  แม่แบบ (ContractTemplates)                                           */
/* ------------------------------------------------------------------ */

/** แม่แบบเริ่มต้น (ข้อความกลาง ๆ ไม่ใช่ข้อความทางกฎหมาย — เจ้าของวางข้อความจริงทับ) */
function contractStarterHtml_() {
  return '<h2 style="text-align:center;">สัญญาเช่าห้องพัก</h2>' +
    '<p style="text-align:right;">วันที่ {วันที่ปัจจุบัน}</p>' +
    '<p>สัญญานี้ทำขึ้นระหว่าง {ชื่อหอพัก} ที่อยู่ {ที่อยู่หอพัก} ซึ่งต่อไปนี้เรียกว่า "ผู้ให้เช่า" กับ {ชื่อผู้เช่า} บัตรประชาชนเลขที่ {หมายเลขบัตรประชาชนผู้เช่า} ที่อยู่ {ที่อยู่ผู้เช่า} โทร {เบอร์โทรผู้เช่า} ซึ่งต่อไปนี้เรียกว่า "ผู้เช่า"</p>' +
    '<p>ข้อ 1. ผู้ให้เช่าตกลงให้เช่าห้องพักเลขที่ {หมายเลขห้องพัก} ชั้น {หมายเลขชั้นของห้องพัก} มีกำหนด {ระยะเวลาสัญญา} ตั้งแต่ {วันที่เริ่มต้นสัญญา} ถึง {วันที่สิ้นสุดสัญญา}</p>' +
    '<p>ข้อ 2. ค่าเช่าเดือนละ {ค่าเช่าห้อง} บาท ({ค่าเช่าห้องภาษาไทย}) ชำระภายใน {วันที่สิ้นสุดการชำระเงิน} · เงินประกัน {เงินประกันห้อง} บาท ({เงินประกันห้องภาษาไทย})</p>' +
    '<p>ข้อ 3. ค่าไฟฟ้า {ค่าไฟต่อหน่วย} · ค่าน้ำ {ค่าน้ำ}</p>' +
    '<p>(ข้อความข้อตกลงอื่น ๆ — วางข้อความสัญญาจริงของหอพักทับตรงนี้ แล้วตรวจให้เป็นไปตามประกาศ สคบ. 2568)</p>' +
    '<table><tbody><tr><td style="text-align:center;">{ลายเซ็นผู้ให้เช่า}</td><td style="text-align:center;">{ลายเซ็นผู้เช่า}</td></tr></tbody></table>';
}

var CONTRACT_STARTER_NAME = 'Template ที่ 1';

function contractTplRows_() { return readRows_(SHEETS.CONTRACT_TEMPLATES); }

function contractTplDefaultOf_(rows) {
  var live = rows.filter(function (r) { return r.archived !== true; });
  return live.filter(function (r) { return r.isDefault === true; })[0] || live[0] || null;
}

function contractTplHistory_(row) {
  var h = billInvParse_(row ? row.history : '', []);
  return Array.isArray(h) ? h : [];
}

function contractTplUseCount_(id) {
  return readRows_(SHEETS.TENANCIES).filter(function (t) { return String(t.templateId || '') === String(id); }).length;
}

function contractTplView_(r, withHtml, uses) {
  var hist = contractTplHistory_(r);
  var o = {
    id: r.id, name: r.name, isDefault: r.isDefault === true, archived: r.archived === true, size: String(r.html || '').length,
    createdAt: r.createdAt || '', updatedAt: r.updatedAt || '', updatedBy: r.updatedBy || '', inUse: uses === undefined ? contractTplUseCount_(r.id) : uses,
    history: hist.map(function (h, i) { return { index: i, at: h.at || '', by: h.by || '', size: String(h.html || '').length }; })
  };
  if (withHtml) o.html = contractSanitize_(r.html || '');   // กรองซ้ำตอนส่งให้หน้าแก้ (ข้อมูลที่กู้จากไฟล์สำรองอาจไม่เคยผ่านตัวกรอง)
  return o;
}

/** รายการแม่แบบ (ไม่มีข้อความ) · ยังไม่มีเลย → แสดงแม่แบบเริ่มต้นที่ยังไม่บันทึก (virtual) — ไม่เขียนข้อมูลตอนอ่าน */
function contractTplList_(role) {
  requireBillHost_();
  contractNeedEditor_(role);
  var rows = contractTplRows_(), uses = {};
  readRows_(SHEETS.TENANCIES).forEach(function (t) { if (t.templateId) uses[String(t.templateId)] = (uses[String(t.templateId)] || 0) + 1; });
  var def = contractTplDefaultOf_(rows);
  var list = rows.map(function (r) { return contractTplView_(r, false, uses[String(r.id)] || 0); });
  var virtual = !rows.length;
  if (virtual) list = [{ id: '', name: CONTRACT_STARTER_NAME, isDefault: true, archived: false, size: contractStarterHtml_().length, createdAt: '', updatedAt: '', updatedBy: '', inUse: 0, history: [], virtual: true }];
  return { templates: list, defaultId: def ? def.id : '', virtual: virtual };
}

function contractTplGet_(p, role) {
  requireBillHost_();
  contractNeedEditor_(role);
  var id = p && p.id ? String(p.id) : '';
  if (!id) {
    if (contractTplRows_().length) throw new Error('ไม่พบแม่แบบนี้');
    return { template: { id: '', name: CONTRACT_STARTER_NAME, isDefault: true, archived: false, html: contractStarterHtml_(), history: [], virtual: true, inUse: 0, size: 0 } };
  }
  var row = findRow_(SHEETS.CONTRACT_TEMPLATES, id);
  if (!row) throw new Error('ไม่พบแม่แบบนี้');
  var out = { template: contractTplView_(row, true) };
  if (p.historyIndex !== undefined && p.historyIndex !== null && p.historyIndex !== '') {
    var h = contractTplHistory_(row)[Number(p.historyIndex)];
    if (!h) throw new Error('ไม่พบรุ่นก่อนหน้านี้');
    out.historyHtml = contractSanitize_(h.html);
    out.historyAt = h.at || '';
  }
  out.unknownFields = contractUnknownWarn_(row.html);
  return out;
}

/** ตัดประวัติรุ่นก่อนให้แถวไม่เกินงบ (เก่าสุดออกก่อน) · ใหม่สุดอยู่ท้าย */
/** ความยาวไบต์ UTF-8 ของข้อความ (ภาษาไทย 3 ไบต์/ตัว) */
function contractBytes_(s) {
  s = String(s === null || s === undefined ? '' : s);
  var n = 0;
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length && (s.charCodeAt(i + 1) & 0xFC00) === 0xDC00) { n += 4; i++; }
    else n += 3;
  }
  return n;
}

/** ตัดประวัติรุ่นก่อนให้แถวไม่เกินงบไบต์ (เก่าสุดออกก่อน · ใหม่สุดอยู่ท้าย) · ข้อความปัจจุบันอย่างเดียวเกินงบ = ปฏิเสธชัดเจน */
function contractHistoryTrim_(hist, html) {
  hist = hist.slice(Math.max(0, hist.length - CONTRACT_HISTORY_MAX));
  var base = contractBytes_(html);
  if (base > CONTRACT_ROW_BYTES) throw new Error('ข้อความสัญญาใหญ่เกินไปสำหรับเก็บ (เกิน ' + Math.floor(CONTRACT_ROW_BYTES / 1024) + ' KB) — ตัดข้อความแล้วลองใหม่');
  while (hist.length && base + contractBytes_(JSON.stringify(hist)) > CONTRACT_ROW_BYTES) hist.shift();
  return hist;
}

/** ดูตัวอย่างข้อความที่ยังไม่บันทึก (หรือแม่แบบที่มี) ด้วยข้อมูลตัวอย่างปลอม */
function contractTplPreview_(p, role) {
  requireBillHost_();
  contractNeedEditor_(role);
  var html;
  if (p && p.html !== undefined && p.html !== null) html = contractSanitize_(p.html);
  else if (p && p.id) { var row = findRow_(SHEETS.CONTRACT_TEMPLATES, p.id); if (!row) throw new Error('ไม่พบแม่แบบนี้'); html = contractSanitize_(row.html); }
  else html = contractStarterHtml_();
  var r = contractFill_(html, contractSampleValues_());
  return { html: r.html, unknown: r.unknown, warnings: contractUnknownWarn_(html) };
}

/** ผู้ดูแลเท่านั้น · p = { id?, name, html, isDefault?, archived? } · มี id = แก้ (เก็บข้อความรุ่นก่อน 10 รุ่น) · ไม่มี id = สร้างใหม่ */
function contractTplSave_(p, role, by) {
  requireBillHost_();
  contractNeedAdmin_(role);
  p = p || {};
  var name = billCleanText_(p.name, 'ชื่อแม่แบบ', 80, true);
  var html = contractSanitize_(p.html);
  var nowIso = new Date().toISOString(), rows = contractTplRows_(), row = null, saved;
  if (p.id) { row = findRow_(SHEETS.CONTRACT_TEMPLATES, p.id); if (!row) throw new Error('ไม่พบแม่แบบนี้'); }
  var clearOthers = function (keepId) {
    rows.forEach(function (r) {
      if (String(r.id) !== String(keepId) && r.isDefault === true) updateRow_(SHEETS.CONTRACT_TEMPLATES, r._row, Object.assign({}, r, { isDefault: false }));
    });
  };
  if (!row) {
    if (rows.length >= CONTRACT_TPL_MAX) throw new Error('แม่แบบมีได้ไม่เกิน ' + CONTRACT_TPL_MAX + ' ชุด — ลบหรือซ่อนชุดที่ไม่ใช้ก่อน');
    var first = !rows.filter(function (r) { return r.archived !== true; }).length;
    var makeDef = first || p.isDefault === true;
    saved = insertRow_(SHEETS.CONTRACT_TEMPLATES, { id: uid_('CT'), name: name, html: html, isDefault: makeDef, archived: false,
      createdAt: nowIso, createdBy: by, updatedAt: nowIso, updatedBy: by, history: '[]' });
    if (makeDef) clearOthers(saved.id);
    logActivity_('สร้างแม่แบบสัญญา', saved.id, name);
  } else {
    var hist = contractTplHistory_(row);
    if (String(row.html || '') !== html) hist.push({ at: nowIso, by: by, html: String(row.html || '') });
    hist = contractHistoryTrim_(hist, html);
    var archived = p.archived === undefined || p.archived === null ? row.archived === true : p.archived === true;
    var isDef = row.isDefault === true;
    if (archived && isDef) throw new Error('ซ่อนแม่แบบค่าเริ่มต้นไม่ได้ — ตั้งแม่แบบอื่นเป็นค่าเริ่มต้นก่อน');
    if (p.isDefault === true) { if (archived) throw new Error('แม่แบบที่ซ่อนอยู่ตั้งเป็นค่าเริ่มต้นไม่ได้'); isDef = true; }
    saved = updateRow_(SHEETS.CONTRACT_TEMPLATES, row._row, Object.assign({}, row, { name: name, html: html, archived: archived, isDefault: isDef,
      updatedAt: nowIso, updatedBy: by, history: JSON.stringify(hist) }));
    if (isDef) clearOthers(saved.id);
    logActivity_('แก้แม่แบบสัญญา', saved.id, name);
  }
  return { template: contractTplView_(saved, true), warnings: contractUnknownWarn_(html) };
}

/** ลบได้เฉพาะแม่แบบที่ไม่มีการเข้าพักอ้างถึง · ที่ถูกใช้อยู่ = ซ่อนแทน · ค่าเริ่มต้น (ขณะมีแม่แบบอื่น) ลบ/ซ่อนไม่ได้ */
function contractTplRemove_(p, role, by) {
  requireBillHost_();
  contractNeedAdmin_(role);
  var row = findRow_(SHEETS.CONTRACT_TEMPLATES, p && p.id);
  if (!row) throw new Error('ไม่พบแม่แบบนี้');
  var all = contractTplRows_(), wasLive = row.archived !== true;
  var others = all.filter(function (r) { return String(r.id) !== String(row.id) && r.archived !== true; });
  var LAST = 'ต้องมีแม่แบบที่ไม่ซ่อนอย่างน้อย 1 ชุด — เพิ่มแม่แบบใหม่หรือเลิกซ่อนชุดอื่นก่อน';
  if (wasLive && !others.length && all.length > 1) throw new Error(LAST);   // เหลือแต่ชุดที่ซ่อน = ไม่มีแม่แบบให้ใช้
  if (row.isDefault === true && others.length) throw new Error('นี่คือแม่แบบค่าเริ่มต้น — ตั้งแม่แบบอื่นเป็นค่าเริ่มต้นก่อนจึงจะลบ/ซ่อนได้');
  if (contractTplUseCount_(row.id) > 0) {
    if (wasLive && !others.length) throw new Error(LAST);   // ชุดสุดท้ายที่มองเห็นและยังมีห้องใช้อยู่ ซ่อนไม่ได้
    updateRow_(SHEETS.CONTRACT_TEMPLATES, row._row, Object.assign({}, row, { archived: true, isDefault: false, updatedAt: new Date().toISOString(), updatedBy: by }));
    logActivity_('ซ่อนแม่แบบสัญญา', row.id, row.name);
    return { removed: false, archived: true, id: row.id };
  }
  deleteRow_(SHEETS.CONTRACT_TEMPLATES, row._row, row);
  logActivity_('ลบแม่แบบสัญญา', row.id, row.name);
  return { removed: true, archived: false, id: row.id };
}

function contractTplSetDefault_(p, role, by) {
  requireBillHost_();
  contractNeedAdmin_(role);
  var row = findRow_(SHEETS.CONTRACT_TEMPLATES, p && p.id);
  if (!row) throw new Error('ไม่พบแม่แบบนี้');
  if (row.archived === true) throw new Error('แม่แบบที่ซ่อนอยู่ตั้งเป็นค่าเริ่มต้นไม่ได้');
  contractTplRows_().forEach(function (r) {
    var want = String(r.id) === String(row.id);
    if ((r.isDefault === true) !== want) updateRow_(SHEETS.CONTRACT_TEMPLATES, r._row, Object.assign({}, r, { isDefault: want, updatedAt: want ? new Date().toISOString() : r.updatedAt, updatedBy: want ? by : r.updatedBy }));
  });
  logActivity_('ตั้งแม่แบบสัญญาค่าเริ่มต้น', row.id, row.name);
  return { defaultId: row.id };
}

/* ------------------------------------------------------------------ */
/*  สัญญาของการเข้าพัก                                                    */
/* ------------------------------------------------------------------ */

/** ข้อความที่ใช้กับการเข้าพักนี้: ข้อความเฉพาะห้อง > แม่แบบที่เลือก > แม่แบบค่าเริ่มต้น > แม่แบบเริ่มต้น (ยังไม่บันทึก) */
function contractPick_(t) {
  var own = String(t.contractHtml || '');
  if (!contractIsBlank_(own)) return { html: own, templateId: String(t.templateId || ''), name: 'ข้อความเฉพาะห้องนี้', overridden: true };
  var rows = contractTplRows_(), row = null;
  if (t.templateId) row = rows.filter(function (r) { return String(r.id) === String(t.templateId); })[0] || null;
  if (!row) row = contractTplDefaultOf_(rows);
  if (!row) return { html: contractStarterHtml_(), templateId: '', name: CONTRACT_STARTER_NAME, overridden: false };
  return { html: String(row.html || ''), templateId: row.id, name: row.name, overridden: false };
}

/** สัญญาที่เติมข้อมูลแล้วของการเข้าพัก (EDITOR ขึ้นไป · ไม่ใช่ผู้ดูแล = ค่าปิดบัง) */
function contractRender_(p, role) {
  requireBillHost_();
  contractNeedEditor_(role);
  var t = findRow_(SHEETS.TENANCIES, p && p.tenancyId);
  if (!t) throw new Error('ไม่พบการเข้าพักนี้');
  var admin = role === ROLE.ADMIN, pick = contractPick_(t);
  var src = contractSanitize_(pick.html), res = contractFill_(src, contractValues_(t, admin));
  return { tenancyId: t.id, room: t.room, source: src, html: res.html, missing: res.missing, unknown: res.unknown, masked: !admin,
    maskedFields: admin ? [] : ['ชื่อผู้เช่า', 'ที่อยู่ผู้เช่า', 'หมายเลขบัตรประชาชนผู้เช่า', 'เบอร์โทรผู้เช่า', 'ชื่อผู้พักร่วม'],
    templateId: pick.templateId, templateName: pick.name, overridden: pick.overridden };
}

function contractTenancyOf_(id) {
  var t = findRow_(SHEETS.TENANCIES, id);
  if (!t) throw new Error('ไม่พบการเข้าพักนี้');
  return t;
}

function contractTenancyOut_(row, role, warnings) {
  return { tenancy: tenancyView_(row, tenantMap_(), role, todayIso_(), tenancyWarnDays_()), warnings: warnings || [] };
}

/** บันทึกข้อความสัญญาเฉพาะห้อง (ผู้ดูแล) · ข้อความว่างไม่ได้ — ใช้ "กลับไปใช้แม่แบบ" */
function contractSaveRoomText_(p, role, by) {
  requireBillHost_();
  contractNeedAdmin_(role);
  var t = contractTenancyOf_(p && p.tenancyId);
  var html = contractSanitize_(p && p.html);
  if (contractIsBlank_(html)) throw new Error('ข้อความสัญญาว่างเปล่า — ถ้าต้องการใช้แม่แบบ ให้กด "กลับไปใช้แม่แบบ"');
  var nowIso = new Date().toISOString();
  var merged = Object.assign({}, t, { contractHtml: html, contractHtmlAt: nowIso, contractHtmlBy: by, updatedAt: nowIso, updatedBy: by,
    history: tenPush_(t, { at: nowIso, by: by, action: 'แก้ข้อความสัญญาเฉพาะห้อง' }) });
  var saved = updateRow_(SHEETS.TENANCIES, t._row, merged);
  logActivity_('แก้ข้อความสัญญาเฉพาะห้อง', saved.room, saved.id);
  return contractTenancyOut_(saved, role, contractUnknownWarn_(html));
}

function contractResetRoomText_(p, role, by) {
  requireBillHost_();
  contractNeedAdmin_(role);
  var t = contractTenancyOf_(p && p.tenancyId);
  var nowIso = new Date().toISOString();
  var saved = updateRow_(SHEETS.TENANCIES, t._row, Object.assign({}, t, { contractHtml: '', contractHtmlAt: '', contractHtmlBy: '', updatedAt: nowIso, updatedBy: by,
    history: tenPush_(t, { at: nowIso, by: by, action: 'กลับไปใช้แม่แบบสัญญา' }) }));
  logActivity_('กลับไปใช้แม่แบบสัญญา', saved.room, saved.id);
  return contractTenancyOut_(saved, role);
}

/** เลือกแม่แบบของการเข้าพัก (ผู้ดูแล) · templateId ว่าง = ใช้ค่าเริ่มต้น · แม่แบบที่ซ่อนอยู่เลือกใหม่ไม่ได้ */
function contractSetTemplate_(p, role, by) {
  requireBillHost_();
  contractNeedAdmin_(role);
  var t = contractTenancyOf_(p && p.tenancyId);
  var tid = p && p.templateId ? String(p.templateId) : '';
  if (tid) {
    var row = findRow_(SHEETS.CONTRACT_TEMPLATES, tid);
    if (!row) throw new Error('ไม่พบแม่แบบที่เลือก');
    if (row.archived === true && String(t.templateId || '') !== tid) throw new Error('แม่แบบนี้ถูกซ่อนไว้ — เลือกแม่แบบอื่น');
  }
  var nowIso = new Date().toISOString();
  var saved = updateRow_(SHEETS.TENANCIES, t._row, Object.assign({}, t, { templateId: tid, updatedAt: nowIso, updatedBy: by,
    history: tenPush_(t, { at: nowIso, by: by, action: 'เลือกแม่แบบสัญญา', templateId: tid }) }));
  logActivity_('เลือกแม่แบบสัญญา', saved.room, saved.id);
  return contractTenancyOut_(saved, role);
}


/* ══════════════════════════════════════════════════════════════
   Booking.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * Booking.gs — การจองห้อง + ใบเสร็จค่าจอง RB (เฟส 2d)
 * ตาราง Bookings อยู่บน Cloudflare อย่างเดียว (ไม่ซิงก์ · อยู่ใน BILL_SHEETS จึงเข้าไฟล์สำรอง) · เก็บแค่รหัสผู้เช่า (ข้อมูลส่วนตัวอยู่ที่ Tenants)
 * ค่าจองเป็นสตางค์จำนวนเต็ม · วันที่เป็นข้อความ YYYY-MM-DD · หนึ่งห้องมีการจองสถานะ "จอง" ได้ครั้งละหนึ่งรายการ
 * ใบ RB เก็บในตาราง MoveInReceipts (ชนิด RB, ช่อง bookingId) · ค่าจองไม่ใช่รายรับ → ไม่ลง Finance · ออกเลขตอนยืนยัน (movein.confirm) เหมือน RI/RD
 * ค่าจองมากกว่า 0 → ระบบสร้าง/แก้ร่างใบ RB ให้เองตอนบันทึกการจอง · ค่าจอง 0 → ยกเลิกร่าง
 */

var BOOKING_HISTORY_MAX = 30;
var BOOKING_CHANNEL_MAX = 60;
var BOOKING_CHANNELS_MAX = 30;
var BOOKING_NOTE_MAX = 500;
var BOOKING_RB_LABEL_DEFAULT = 'ค่าจองห้องพัก';

function bookingPush_(row, entry) {
  var hist = billInvParse_(row ? row.history : '', []);
  if (!Array.isArray(hist)) hist = [];
  hist.push(entry);
  return JSON.stringify(hist.length > BOOKING_HISTORY_MAX ? hist.slice(hist.length - BOOKING_HISTORY_MAX) : hist);
}

/** ช่องทางการจอง: รับอาร์เรย์ · ข้อความ JSON อาร์เรย์ · หรือหนึ่งบรรทัดต่อหนึ่งช่องทาง → อาร์เรย์ที่ไม่ซ้ำ · ต้องมีอย่างน้อย 1 */
function bookingCleanChannels_(v) {
  var list;
  if (Array.isArray(v)) list = v;
  else {
    var s = String(v === null || v === undefined ? '' : v).replace(/^\s+|\s+$/g, '');
    if (s.charAt(0) === '[') {
      try { list = JSON.parse(s); } catch (e) { throw new Error('ช่องทางการจอง: รูปแบบไม่ถูกต้อง'); }
      if (!Array.isArray(list)) throw new Error('ช่องทางการจอง: รูปแบบไม่ถูกต้อง');
    } else list = s.split(/\r?\n/);
  }
  var out = [], seen = {};
  list.forEach(function (x) {
    if (typeof x !== 'string') throw new Error('ช่องทางการจอง: ต้องเป็นข้อความ');
    var t = x.replace(/\s+/g, ' ').replace(/^ | $/g, '');
    if (!t || seen[t]) return;
    if (t.length > BOOKING_CHANNEL_MAX) throw new Error('ช่องทางการจอง: ชื่อยาวเกินไป (ไม่เกิน ' + BOOKING_CHANNEL_MAX + ' ตัวอักษร)');
    seen[t] = true; out.push(t);
  });
  if (!out.length) throw new Error('ช่องทางการจอง: ต้องมีอย่างน้อย 1 ช่องทาง');
  if (out.length > BOOKING_CHANNELS_MAX) throw new Error('ช่องทางการจอง: มีได้ไม่เกิน ' + BOOKING_CHANNELS_MAX + ' ช่องทาง');
  return out;
}

/** ช่องทางการจองที่ตั้งไว้ (เสีย/ว่าง → ค่าเริ่มต้นจาก DEFAULT_SETTINGS) */
function bookingChannels_() {
  var list = [];
  try { list = bookingCleanChannels_(billBuildingValues_().bill_booking_channels); } catch (e) { list = []; }
  if (!list.length) {
    var d = DEFAULT_SETTINGS.filter(function (x) { return x.key === 'bill_booking_channels'; })[0];
    list = d ? bookingCleanChannels_(d.value) : [];
  }
  return list;
}

/** ค่าจองเริ่มต้น (สตางค์) จากค่าตั้ง bill_booking_fee_default (บาท) · ว่าง/เสีย = 0 */
function bookingFeeDefaultSatang_() {
  var n = toNumber_(billBuildingValues_().bill_booking_fee_default);
  if (n === null || !isFinite(n) || n <= 0) return 0;
  return Math.round(n * 100);
}

/** ค่าจอง (สตางค์ ≥ 0, 0 ได้) */
function bookingCleanFee_(v) {
  var n;
  if (typeof v === 'number') n = v;
  else if (typeof v === 'string' && /^\d+$/.test(v.trim())) n = Number(v.trim());
  else throw new Error('ค่าจอง: ต้องเป็นจำนวนสตางค์ที่เป็นเลขเต็ม (0 ขึ้นไป)');
  if (!isFinite(n) || Math.floor(n) !== n || n < 0) throw new Error('ค่าจอง: ต้องเป็นจำนวนสตางค์ที่เป็นเลขเต็ม (0 ขึ้นไป)');
  if (n > BILL_INV_EXTRA_MAX_BAHT * 100) throw new Error('ค่าจอง: สูงเกินไป (ไม่เกิน ' + BILL_INV_EXTRA_MAX_BAHT + ' บาท)');
  return n;
}

function bookingCheckFresh_(row, expect) {
  if (expect === undefined || expect === null || String(expect) === '') throw new Error('ต้องส่ง expectUpdatedAt (เวลาแก้ไขล่าสุดของการจองที่เห็นบนจอ) — โหลดใหม่แล้วลองอีกครั้ง');
  if (String(expect) !== String(row.updatedAt || '')) throw new Error('การจองนี้ถูกแก้ไขไปแล้วโดยผู้อื่น กรุณาโหลดใหม่ก่อนทำรายการ');
}

/** ใบ RB ทั้งหมดของการจอง (ใหม่ → เก่า) */
function bookingRbRows_(bookingId) {
  if (hostSheets_().indexOf(SHEETS.MOVEIN_RECEIPTS) < 0) return [];
  var rows = readRows_(SHEETS.MOVEIN_RECEIPTS).filter(function (r) { return r.kind === 'RB' && String(r.bookingId) === String(bookingId); });
  rows.sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
  return rows;
}

/** ใบ RB ที่ใช้งานอยู่ (ร่าง/ออกแล้ว ไม่ยกเลิก) ของการจอง · ไม่มี = null */
function bookingActiveRb_(bookingId) {
  return bookingRbRows_(bookingId).filter(function (r) { return r.status !== 'ยกเลิก'; })[0] || null;
}

/** การเข้าพักที่ยังอยู่ของห้อง (ใช้เตือนตอนจองห้องที่มีคนอยู่) · ไม่มี = null */
function bookingActiveTenancy_(room) {
  if (hostSheets_().indexOf(SHEETS.TENANCIES) < 0) return null;
  return readRows_(SHEETS.TENANCIES).filter(function (t) { return String(t.room) === String(room) && t.status === TENANCY_ACTIVE; })[0] || null;
}

/** มุมมองการจอง: ผู้ดูแลเห็นชื่อ/เบอร์เต็ม · คนอื่นเห็นชื่อ (ย่อ) เบอร์ 4 ตัวท้าย · ข้อมูลเงิน/บันทึกภายในซ่อนจากผู้ดูอย่างเดียว */
function bookingView_(r, role, ctx) {
  var admin = role === ROLE.ADMIN, canEdit = roleRank_(role) >= roleRank_(ROLE.EDITOR);
  var o = {};
  Object.keys(r).forEach(function (k) { if (k !== '_row') o[k] = r[k]; });
  o.history = billInvParse_(r.history, []);
  var t = ctx && ctx.tenants ? ctx.tenants[String(r.tenantId)] : null;
  o.tenantName = t ? (admin ? String(t.name || '') : horgaMaskName_(t.name)) : '';
  o.tenantNickname = t ? String(t.nickname || '') : '';
  o.tenantPhone = t ? (admin ? String(t.phone || '') : horgaMaskDigits_(t.phone)) : '';
  o.leftoverSatang = r.status === 'เข้าพักแล้ว' && !r.settledAt ? bookingLeftover_(r) : 0;
  var rb = ctx && ctx.rbByBooking ? ctx.rbByBooking[String(r.id)] : null;
  o.rb = rb ? { id: rb.id, status: rb.status, docNo: String(rb.docNo || ''), amountSatang: Math.round(billNum_(rb.amountSatang)), payDate: String(rb.payDate || ''), updatedAt: rb.updatedAt } : null;
  if (!canEdit) { o.note = ''; o.history = []; }
  if (!admin) { o.cancelledBy = ''; o.createdBy = ''; o.forfeitFinanceId = ''; o.history = o.history.map(function (h) { var c = Object.assign({}, h); c.by = ''; return c; }); }
  return o;
}

function bookingCtx_() {
  var tenants = {}, rbByBooking = {};
  if (hostSheets_().indexOf(SHEETS.TENANTS) >= 0) readRows_(SHEETS.TENANTS).forEach(function (t) { tenants[String(t.id)] = t; });
  if (hostSheets_().indexOf(SHEETS.MOVEIN_RECEIPTS) >= 0) {
    readRows_(SHEETS.MOVEIN_RECEIPTS).forEach(function (r) {
      if (r.kind !== 'RB' || !r.bookingId) return;
      var cur = rbByBooking[String(r.bookingId)];
      var rk = r.status === 'ยกเลิก' ? 0 : 1, ck = cur ? (cur.status === 'ยกเลิก' ? 0 : 1) : -1;
      if (rk > ck || (rk === ck && String(r.createdAt) > String(cur.createdAt))) rbByBooking[String(r.bookingId)] = r;
    });
  }
  return { tenants: tenants, rbByBooking: rbByBooking };
}

/** p = { room?, status?, from?, to? ('YYYY-MM' ช่วงเดือนของวันที่เข้าพัก), role } */
function bookingList_(p) {
  requireBillHost_();
  p = p || {};
  var room = String(p.room || '').trim(), status = String(p.status || '').trim();
  var from = String(p.from || '').trim(), to = String(p.to || '').trim();
  if (status && BOOKING_STATUSES.indexOf(status) < 0) throw new Error('สถานะ: ไม่ถูกต้อง');
  if (from && !BILL_MONTH_RE.test(from)) throw new Error('เดือนเริ่ม: ต้องเป็นรูปแบบ YYYY-MM');
  if (to && !BILL_MONTH_RE.test(to)) throw new Error('เดือนสิ้นสุด: ต้องเป็นรูปแบบ YYYY-MM');
  var rows = readRows_(SHEETS.BOOKINGS).filter(function (r) {
    var m = String(r.expectedMoveIn || '').slice(0, 7);
    return (!room || String(r.room) === room) && (!status || r.status === status) && (!from || m >= from) && (!to || m <= to);
  });
  rows.sort(function (a, b) { return String(a.expectedMoveIn).localeCompare(String(b.expectedMoveIn)) || String(a.room).localeCompare(String(b.room), 'th', { numeric: true }); });
  var ctx = bookingCtx_();
  return {
    bookings: rows.map(function (r) { return bookingView_(r, p.role, ctx); }),
    config: { feeDefaultSatang: bookingFeeDefaultSatang_(), channels: bookingChannels_() },
    canEdit: roleRank_(p.role) >= roleRank_(ROLE.EDITOR)
  };
}

/** p = { id, role } → { booking, receipts:[ใบ RB ทั้งหมดของการจองนี้ (ผู้แก้ไขขึ้นไป)], warnings } */
function bookingGet_(p) {
  requireBillHost_();
  p = p || {};
  var row = findRow_(SHEETS.BOOKINGS, p.id);
  if (!row) throw new Error('ไม่พบการจองนี้');
  var canEdit = roleRank_(p.role) >= roleRank_(ROLE.EDITOR);
  var warnings = [];
  if (row.status === 'จอง' && bookingActiveTenancy_(row.room)) warnings.push('ห้อง ' + row.room + ' ยังมีผู้เช่าอยู่');
  return {
    booking: bookingView_(row, p.role, bookingCtx_()),
    receipts: canEdit ? bookingRbRows_(row.id).map(function (r) { return moveInView_(r, true, p.role === ROLE.ADMIN); }) : [],
    warnings: warnings
  };
}

/**
 * p = { record: { id?, room, tenantId, bookedAt?, channel, expectedMoveIn, feeSatang?, note?, rbLabel? }, expectUpdatedAt?, by, role }
 * ไม่มี id = จองใหม่ (feeSatang ไม่ส่ง = ค่าจองเริ่มต้นจากตั้งค่า) · มี id = แก้ (ได้เฉพาะสถานะ "จอง")
 * ค่าจอง > 0 → สร้าง/แก้ร่างใบ RB · ค่าจอง = 0 → ยกเลิกร่าง · มี RB ที่ออกแล้ว → ห้ามเปลี่ยนค่าจอง/ห้อง/ผู้จอง (ยกเลิกใบ RB ก่อน)
 */
function bookingSave_(p) {
  requireBillHost_();
  p = p || {};
  if (roleRank_(p.role) < roleRank_(ROLE.EDITOR)) throw new Error('บันทึกการจองได้เฉพาะผู้แก้ไขขึ้นไป');
  var rec = p.record || {};
  var by = String(p.by || ''), nowIso = new Date().toISOString();
  var row = null;
  if (rec.id) {
    row = findRow_(SHEETS.BOOKINGS, rec.id);
    if (!row) throw new Error('ไม่พบการจองนี้');
    if (row.status !== 'จอง') throw new Error('แก้ได้เฉพาะการจองสถานะ "จอง" (การจองนี้' + row.status + 'แล้ว)');
    bookingCheckFresh_(row, p.expectUpdatedAt);
  }
  var room = String(rec.room === undefined || rec.room === null ? (row ? row.room : '') : rec.room).trim();
  if (!room) throw new Error('กรุณาระบุห้อง');
  if (!findRow_(SHEETS.ROOMS, room, 'room')) throw new Error('ไม่พบห้อง ' + room);
  var tenantId = String(rec.tenantId === undefined || rec.tenantId === null ? (row ? row.tenantId : '') : rec.tenantId).trim();
  var tenant = tenantId ? findRow_(SHEETS.TENANTS, tenantId) : null;
  if (!tenant) throw new Error('ไม่พบผู้จอง — เลือกผู้เช่าจากทะเบียนหรือเพิ่มผู้เช่าใหม่ก่อน');
  var bookedAt = cleanDate_(rec.bookedAt === undefined || rec.bookedAt === null || rec.bookedAt === '' ? (row ? row.bookedAt : todayIso_()) : rec.bookedAt, 'วันที่จอง', true);
  var expectedMoveIn = cleanDate_(rec.expectedMoveIn === undefined || rec.expectedMoveIn === null ? (row ? row.expectedMoveIn : '') : rec.expectedMoveIn, 'วันที่เข้าพัก', true);
  var channel = billCleanText_(rec.channel === undefined || rec.channel === null ? (row ? row.channel : '') : rec.channel, 'ช่องทางการจอง', BOOKING_CHANNEL_MAX, true);
  var note = billCleanText_(rec.note === undefined || rec.note === null ? (row ? row.note : '') : rec.note, 'หมายเหตุ', BOOKING_NOTE_MAX, false);
  var fee;
  if (rec.feeSatang === undefined || rec.feeSatang === null || rec.feeSatang === '') fee = row ? Math.round(billNum_(row.feeSatang)) : bookingFeeDefaultSatang_();
  else fee = bookingCleanFee_(rec.feeSatang);
  // หนึ่งห้องมีการจอง "จอง" ได้หนึ่งรายการ (ตรวจฝั่งเซิร์ฟเวอร์ทั้งตอนสร้างและแก้)
  readRows_(SHEETS.BOOKINGS).forEach(function (b) {
    if (b.status === 'จอง' && String(b.room) === room && (!row || b.id !== row.id)) {
      throw new Error('ห้อง ' + room + ' มีการจองที่ยังไม่เข้าพักอยู่แล้ว (เข้าพัก ' + (b.expectedMoveIn || '-') + ') — ยกเลิกหรือแก้การจองเดิมก่อน');
    }
  });
  transferCheckRoomFree_(room, '');                          // ห้องที่กันไว้ย้ายห้อง (เฟส 2f) จองไม่ได้
  var rbs = row ? bookingRbRows_(row.id) : [];
  var active = rbs.filter(function (r) { return r.status !== 'ยกเลิก'; })[0] || null;
  if (active && active.status === 'ออกแล้ว') {
    if (fee !== Math.round(billNum_(active.amountSatang))) throw new Error('ออกใบเสร็จค่าจอง ' + active.docNo + ' แล้ว — เปลี่ยนค่าจองไม่ได้ (ยกเลิกใบ RB ก่อน)');
    if (room !== String(row.room) || tenantId !== String(row.tenantId)) throw new Error('ออกใบเสร็จค่าจอง ' + active.docNo + ' แล้ว — เปลี่ยนห้องหรือผู้จองไม่ได้ (ยกเลิกใบ RB ก่อน)');
  }
  var rbLabel = billCleanText_(rec.rbLabel === undefined || rec.rbLabel === null ? '' : rec.rbLabel, 'ชื่อรายการค่าจอง', MOVEIN_LABEL_MAX, false);
  var warnings = [];
  if (bookingActiveTenancy_(room)) warnings.push('ห้อง ' + room + ' ยังมีผู้เช่าอยู่ — บันทึกการจองให้แล้ว แต่เข้าพักได้เมื่อห้องว่าง');
  var id = row ? row.id : uid_('BK');
  var obj = {
    id: id, room: room, tenantId: tenantId, bookedAt: bookedAt, channel: channel, expectedMoveIn: expectedMoveIn, feeSatang: fee, note: note,
    status: 'จอง', rbId: row ? row.rbId : '', tenancyId: row ? row.tenancyId : '',
    cancelledAt: '', cancelledBy: '', cancelReason: '', refundSatang: 0, refundDate: '', refundChannel: '', forfeitSatang: 0, forfeitFinanceId: '', cancelledDate: '', settledAt: '', settledDate: '', settledBy: '', settleSatang: 0,
    createdAt: row ? row.createdAt : nowIso, createdBy: row ? row.createdBy : by, updatedAt: nowIso
  };
  // ใบ RB: เขียนก่อน (ตรวจครบแล้ว) แล้วค่อยเขียนการจอง — การจองใหม่เขียนพลาด = ยกเลิกร่างที่เพิ่งสร้าง
  var rbSync = bookingSyncRb_(row, obj, tenant, active, rbs, rbLabel, by, nowIso);
  if (rbSync.rb) obj.rbId = rbSync.rb.id;
  var saved;
  try {
    if (row) {
      obj.history = bookingPush_(row, { at: nowIso, by: by, action: 'แก้การจอง', feeSatang: fee });
      saved = updateRow_(SHEETS.BOOKINGS, row._row, obj);
      logActivity_('แก้การจองห้อง', room, id);
    } else {
      obj.history = bookingPush_(null, { at: nowIso, by: by, action: 'จองห้อง', feeSatang: fee });
      saved = insertRow_(SHEETS.BOOKINGS, obj);
      logActivity_('จองห้อง', room, id);
    }
  } catch (e) {
    if (rbSync.created) { try { moveInCancelDraftRow_(rbSync.rb, by, 'บันทึกการจองไม่สำเร็จ — ยกเลิกร่างอัตโนมัติ'); } catch (e2) { console.error('booking rb rollback -> ' + e2); } }
    else if (rbSync.prev) {                      // ร่างเดิมที่ถูกแก้/ยกเลิกตามค่าจอง → คืนสภาพเดิมทั้งแถว
      try { var back = Object.assign({}, rbSync.prev); delete back._row; updateRow_(SHEETS.MOVEIN_RECEIPTS, rbSync.prev._row, back); } catch (e3) { console.error('booking rb restore -> ' + e3); }
    }
    throw e;
  }
  return { booking: bookingView_(saved, p.role, bookingCtx_()), warnings: warnings };
}

/**
 * ทำให้ใบ RB ตรงกับค่าจอง → { rb, created }
 * ไม่มีใบใช้งาน: ค่าจอง > 0 → สร้างร่าง (ถ้าเคยมีใบ RB ที่ยกเลิกแล้วมีเลข → ใส่ replacesDocNo) · ร่างเดิม: ค่าจอง = 0 → ยกเลิกร่าง, > 0 → แก้ยอด/ห้อง/ผู้จ่าย
 */
function bookingSyncRb_(oldBooking, b, tenant, active, rbs, label, by, nowIso) {
  var lineLabel = label || BOOKING_RB_LABEL_DEFAULT;
  if (active && active.status === 'ออกแล้ว') return { rb: active, created: false };
  if (active && active.status === 'รอชำระ') {
    if (b.feeSatang <= 0) {
      moveInCancelDraftRow_(active, by, 'ค่าจองเป็น 0 — ยกเลิกร่างใบ RB อัตโนมัติ');
      return { rb: null, created: false, prev: active };
    }
    var oldLines = billInvParse_(active.lines, []);
    var keep = Array.isArray(oldLines) && oldLines[0] && oldLines[0].label ? oldLines[0].label : BOOKING_RB_LABEL_DEFAULT;
    var lines = [{ key: 'booking', label: label || keep, satang: b.feeSatang }];
    var upd = updateRow_(SHEETS.MOVEIN_RECEIPTS, active._row, Object.assign({}, active, {
      room: b.room, payer: String(tenant.name || ''), payDate: b.bookedAt && b.bookedAt <= todayIso_() ? b.bookedAt : '', lines: JSON.stringify(lines), amountSatang: b.feeSatang, updatedAt: nowIso,
      history: moveInPush_(active, { at: nowIso, by: by, action: 'แก้ร่างตามการจอง', amount: b.feeSatang })
    }));
    return { rb: upd, created: false, prev: active };
  }
  if (b.feeSatang <= 0) return { rb: null, created: false };
  var replaces = '';
  rbs.forEach(function (r) { if (!replaces && r.status === 'ยกเลิก' && r.docNo) replaces = String(r.docNo); });
  var payDate = b.bookedAt && b.bookedAt <= todayIso_() ? b.bookedAt : '';
  var created = insertRow_(SHEETS.MOVEIN_RECEIPTS, {
    id: uid_('MI'), kind: 'RB', bookingId: b.id, status: 'รอชำระ', docNo: '', tenancyId: '', room: b.room, payer: String(tenant.name || ''),
    payDate: payDate, lines: JSON.stringify([{ key: 'booking', label: lineLabel, satang: b.feeSatang }]), amountSatang: b.feeSatang, forMonth: '',
    channel: '', accountId: '', slips: [], financeId: '', replacesDocNo: replaces, note: '', confirmedBy: '', confirmedAt: '',
    cancelReason: '', cancelledBy: '', cancelledAt: '',
    history: moveInPush_(null, { at: nowIso, by: by, action: 'สร้างร่างตามการจอง', amount: b.feeSatang }),
    createdAt: nowIso, createdBy: by, updatedAt: nowIso
  });
  return { rb: created, created: true };
}

/** ยกเลิกร่างใบ (ยังไม่มีเลข) ของแถวที่ส่งมา — ใช้ภายใน */
function moveInCancelDraftRow_(row, by, reason) {
  var nowIso = new Date().toISOString();
  return updateRow_(SHEETS.MOVEIN_RECEIPTS, row._row, Object.assign({}, row, {
    status: 'ยกเลิก', cancelReason: reason, cancelledBy: String(by || ''), cancelledAt: nowIso, updatedAt: nowIso,
    history: moveInPush_(row, { at: nowIso, by: String(by || ''), action: 'ยกเลิกร่าง', reason: reason })
  }));
}

/**
 * ตรวจก่อนยืนยัน/ยกเลิกใบ RB — ใบ RB ผูกกับการจองสถานะ "จอง" ที่ยังไม่เข้าพักเท่านั้น
 * mode 'confirm' | 'cancel' → คืนแถวการจอง
 */
function bookingCheckRb_(rb, mode) {
  var b = rb.bookingId ? findRow_(SHEETS.BOOKINGS, rb.bookingId) : null;
  if (!b) throw new Error('ไม่พบการจองของใบ RB นี้');
  if (b.status === 'เข้าพักแล้ว' || String(b.tenancyId || '')) throw new Error('การจองนี้เข้าพักแล้ว — ' + (mode === 'confirm' ? 'ยืนยันรับเงิน' : 'ยกเลิกใบ RB') + 'ไม่ได้ (ค่าจองถูกนำไปหักในใบรับเงินประกัน/ใบแรกเข้าแล้ว)');
  if (mode === 'cancel' && b.status === 'ยกเลิก' && rb.status === 'รอชำระ') return b;      // ร่างค้างของการจองที่ยกเลิกแล้ว: เก็บกวาดได้
  if (b.status !== 'จอง') throw new Error('การจองนี้' + b.status + 'แล้ว — ' + (mode === 'confirm' ? 'ยืนยันรับเงิน' : 'ยกเลิกใบ RB') + 'ไม่ได้');
  return b;
}

/**
 * ยกเลิกการจอง (ผู้ดูแลเท่านั้น) — p = { id, reason, refundSatang?, refundDate?, refundChannel?, expectUpdatedAt, by, role }
 * มีใบ RB ที่ออกแล้ว: ต้องระบุ refundSatang (0..ยอดค่าจอง) · ยึด = ค่าจอง − คืน → ถ้า > 0 ลงรายรับอื่น ๆ ในชีต Finance (วันที่ = วันนี้)
 * ส่วนที่คืนบันทึกที่การจองเท่านั้น (ค่าจองไม่เคยเป็นรายรับ จึงไม่มีแถว Finance ให้ลบ) · ไม่มีใบ RB ที่ออกแล้ว: คืน/ยึด = 0 · ร่าง RB ถูกยกเลิก
 * เขียน Finance ก่อน แล้วเขียนการจอง — เขียนการจองพลาดจะลบแถว Finance คืน · ยกเลิกแล้วเปิดใหม่ไม่ได้
 */
function bookingCancel_(p) {
  requireBillHost_();
  p = p || {};
  if (p.role !== ROLE.ADMIN) throw new Error('เฉพาะผู้ดูแลเท่านั้นที่ยกเลิกการจองได้');
  var row = findRow_(SHEETS.BOOKINGS, p.id);
  if (!row) throw new Error('ไม่พบการจองนี้');
  if (row.status === 'ยกเลิก') throw new Error('การจองนี้ยกเลิกไปแล้ว');
  if (row.status !== 'จอง') throw new Error('ยกเลิกได้เฉพาะการจองสถานะ "จอง" (การจองนี้' + row.status + 'แล้ว)');
  bookingCheckFresh_(row, p.expectUpdatedAt);
  var reason = billCleanText_(p.reason, 'เหตุผลที่ยกเลิก', 200, true);
  if (reason.length < 3) throw new Error('เหตุผลที่ยกเลิก: ต้องยาวอย่างน้อย 3 ตัวอักษร');
  var active = bookingActiveRb_(row.id);
  var issued = active && active.status === 'ออกแล้ว' ? active : null;
  var paid = issued ? Math.round(billNum_(issued.amountSatang)) : 0;
  var plan = bookingMoneyPlan_(p, paid), refund = plan.refund, refundDate = plan.refundDate, refundChannel = plan.refundChannel, forfeit = plan.forfeit;
  var nowDt = new Date(), nowIso = nowDt.toISOString(), by = String(p.by || ''), today = toIsoDate_(nowDt);   // วันที่ยึดค่าจอง (Finance) กับเวลายกเลิกมาจากเวลาเดียวกัน
  var fin = bookingForfeitFinance_(forfeit, issued, row.room, today, '');
  var draftBack = null;                          // ร่าง RB ยกเลิกก่อนเขียนการจอง (พลาดตรงนี้ = ไม่มีอะไรเปลี่ยน) · เขียนการจองพลาด → คืนร่าง + ลบ Finance
  if (active && active.status === 'รอชำระ') {
    try { moveInCancelDraftRow_(active, by, 'ยกเลิกการจอง — ยกเลิกร่างใบ RB อัตโนมัติ'); draftBack = active; }
    catch (e0) { if (fin) { try { deleteFinance_(fin.id); } catch (e00) { console.error('booking cancel finance rollback -> ' + e00); } } throw e0; }
  }
  var saved;
  try {
    saved = updateRow_(SHEETS.BOOKINGS, row._row, Object.assign({}, row, {
      status: 'ยกเลิก', cancelledAt: nowIso, cancelledDate: today, cancelledBy: by, cancelReason: reason,
      refundSatang: refund, refundDate: refundDate, refundChannel: refundChannel, forfeitSatang: forfeit, forfeitFinanceId: fin ? fin.id : '',
      updatedAt: nowIso, history: bookingPush_(row, { at: nowIso, by: by, action: 'ยกเลิกการจอง', reason: reason, refundSatang: refund, forfeitSatang: forfeit })
    }));
  } catch (e) {
    if (fin) { try { deleteFinance_(fin.id); } catch (e2) { console.error('booking cancel finance rollback -> ' + e2); } }
    if (draftBack) { try { var back = Object.assign({}, draftBack); delete back._row; updateRow_(SHEETS.MOVEIN_RECEIPTS, draftBack._row, back); } catch (e3) { console.error('booking cancel draft restore -> ' + e3); } }
    throw e;
  }
  try { logActivity_('ยกเลิกการจองห้อง', row.room, row.id + ' · ยึด ' + forfeit + ' คืน ' + refund); } catch (e4) { console.error('booking log -> ' + e4); }
  return { booking: bookingView_(saved, p.role, bookingCtx_()) };
}

/** ตรวจ/คำนวณการคืน-ยึดค่าจอง (ใช้ร่วมกันตอนยกเลิกการจองและตัดค่าจองคงเหลือ) · base = ยอดค่าจองที่ต้องจัดการ (สตางค์) */
function bookingMoneyPlan_(p, base) {
  var refund = 0, refundDate = '', refundChannel = '';
  if (base > 0) {
    if (p.refundSatang === undefined || p.refundSatang === null || p.refundSatang === '') throw new Error('ต้องระบุจำนวนที่คืนค่าจอง (ใส่ 0 ถ้าไม่คืน)');
    refund = bookingCleanFee_(p.refundSatang);
    if (refund > base) throw new Error('คืนค่าจองเกินยอดที่รับไว้ (' + base / 100 + ' บาท) ไม่ได้');
  } else if (p.refundSatang && Number(p.refundSatang) !== 0) throw new Error('การจองนี้ไม่มีใบเสร็จค่าจองที่ออกแล้ว — ไม่มีค่าจองให้คืน');
  if (refund > 0) {
    refundDate = cleanDate_(p.refundDate, 'วันที่คืนค่าจอง', true);
    if (refundDate > todayIso_()) throw new Error('วันที่คืนค่าจอง: เป็นวันในอนาคตไม่ได้');
    refundChannel = String(p.refundChannel === undefined || p.refundChannel === null ? '' : p.refundChannel).trim();
    if (BILL_PAY_CHANNELS.indexOf(refundChannel) < 0) throw new Error('ช่องทางคืนเงิน: ต้องเป็น เงินสด หรือ โอน');
  }
  return { refund: refund, refundDate: refundDate, refundChannel: refundChannel, forfeit: base - refund };
}

/** แถวรายรับ "รายรับอื่น ๆ" ของค่าจองที่ยึด (วันที่ = วันที่ไทยที่ส่งมา) · ไม่ยึด = null */
function bookingForfeitFinance_(forfeit, rb, room, today, suffix) {
  if (!(forfeit > 0)) return null;
  return saveFinance_({
    date: today, flow: 'รายรับ', kind: 'รายรับอื่น ๆ', amount: forfeit / 100,
    channel: rb.channel === 'โอน' ? 'โอน QR' : 'เงินสด', note: 'ยึดค่าจอง ' + rb.docNo + ' ห้อง ' + room + (suffix || '')
  });
}

/** ค่าจองที่ยังไม่ได้หักในใบ RI/RD ของการเข้าพักที่มาจากการจอง (สตางค์) · ไม่มีใบ RB ที่ออกแล้ว/ไม่มีการเข้าพัก = 0 */
function bookingLeftover_(b) {
  if (!b.tenancyId) return 0;
  var rb = bookingIssuedRb_(b.id);
  if (!rb) return 0;
  var ded = 0;
  readRows_(SHEETS.MOVEIN_RECEIPTS).forEach(function (r) {
    if (String(r.tenancyId) !== String(b.tenancyId) || r.status === 'ยกเลิก' || (r.kind !== 'RI' && r.kind !== 'RD')) return;
    ded += moveInBookingDeductSatang_(r.lines);
  });
  return Math.max(0, Math.round(billNum_(rb.amountSatang)) - ded - (b.settledAt ? Math.round(billNum_(b.settleSatang)) : 0));
}

/**
 * ตัดค่าจองคงเหลือหลังเข้าพัก (ผู้ดูแลเท่านั้น · ทำได้ครั้งเดียว) — p = { id, refundSatang, refundDate?, refundChannel?, expectUpdatedAt, by, role }
 * ใช้กับการจองสถานะ "เข้าพักแล้ว" ที่ค่าจองเหลือ > 0 (ยอดใบ RI/RD หักค่าจองไม่ได้หมดเพราะยอดใบติดลบไม่ได้) · คืน/ยึดแบบเดียวกับการยกเลิกการจอง
 */
function bookingSettle_(p) {
  requireBillHost_();
  p = p || {};
  if (p.role !== ROLE.ADMIN) throw new Error('เฉพาะผู้ดูแลเท่านั้นที่ตัดค่าจองคงเหลือได้');
  var row = findRow_(SHEETS.BOOKINGS, p.id);
  if (!row) throw new Error('ไม่พบการจองนี้');
  if (row.status !== 'เข้าพักแล้ว') throw new Error('ตัดค่าจองคงเหลือได้เฉพาะการจองสถานะ "เข้าพักแล้ว" (การจองนี้' + row.status + ')');
  if (row.settledAt) throw new Error('ตัดค่าจองคงเหลือของการจองนี้ไปแล้ว');
  bookingCheckFresh_(row, p.expectUpdatedAt);
  var open = readRows_(SHEETS.MOVEIN_RECEIPTS).filter(function (r) { return String(r.tenancyId) === String(row.tenancyId) && r.status === 'รอชำระ' && (r.kind === 'RI' || r.kind === 'RD'); })[0];
  if (open) throw new Error('ยังมีร่างใบ ' + open.kind + ' ที่ยังไม่ยืนยัน — ยืนยันหรือยกเลิกร่างก่อน (ร่างอาจหักค่าจองที่เหลือได้)');
  var left = bookingLeftover_(row);
  if (!(left > 0)) throw new Error('การจองนี้ไม่มีค่าจองคงเหลือให้ตัด');
  var rb = bookingIssuedRb_(row.id);
  var plan = bookingMoneyPlan_(p, left), forfeit = plan.forfeit;
  var nowDt = new Date(), nowIso = nowDt.toISOString(), by = String(p.by || ''), today = toIsoDate_(nowDt);
  var fin = bookingForfeitFinance_(forfeit, rb, row.room, today, ' (ค่าจองคงเหลือหลังเข้าพัก)');
  var saved;
  try {
    saved = updateRow_(SHEETS.BOOKINGS, row._row, Object.assign({}, row, {
      settledAt: nowIso, settledDate: today, settledBy: by, settleSatang: left,
      refundSatang: plan.refund, refundDate: plan.refundDate, refundChannel: plan.refundChannel, forfeitSatang: forfeit, forfeitFinanceId: fin ? fin.id : '',
      updatedAt: nowIso, history: bookingPush_(row, { at: nowIso, by: by, action: 'ตัดค่าจองคงเหลือ', refundSatang: plan.refund, forfeitSatang: forfeit, leftSatang: left })
    }));
  } catch (e) {
    if (fin) { try { deleteFinance_(fin.id); } catch (e2) { console.error('booking settle finance rollback -> ' + e2); } }
    throw e;
  }
  try { logActivity_('ตัดค่าจองคงเหลือ', row.room, row.id + ' · ยึด ' + forfeit + ' คืน ' + plan.refund); } catch (e4) { console.error('booking log -> ' + e4); }
  return { booking: bookingView_(saved, p.role, bookingCtx_()) };
}

/** แถวการจองที่มีรายรับยึดค่าจอง (ใช้ตรวจ/ป้ายในหน้ารายรับ-รายจ่าย) — ไม่ใช่ Cloudflare/ไม่มีตาราง = ว่าง */
function billBookingForfeitRows_() {
  if (!onCloudflare_() || hostSheets_().indexOf(SHEETS.BOOKINGS) < 0) return [];
  return readRows_(SHEETS.BOOKINGS).filter(function (b) { return b.forfeitFinanceId; });
}

/* ---------------- เข้าพักจากการจอง (เฟส 2d ขั้น 4) ---------------- */

/** วันที่ YYYY-MM-DD → d/m/ปี พ.ศ. (ใช้ในชื่อบรรทัดหักค่าจอง) */
function bookingThaiDate_(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? Number(m[3]) + '/' + Number(m[2]) + '/' + (Number(m[1]) + 543) : '';
}

/** ใบ RB ที่ออกแล้วของการจอง · ไม่มี = null */
function bookingIssuedRb_(bookingId) {
  return bookingRbRows_(bookingId).filter(function (r) { return r.status === 'ออกแล้ว'; })[0] || null;
}

/** ตรวจก่อนเปลี่ยนการจองเป็นการเข้าพัก → แถวการจอง (ต้องเป็น "จอง" · ห้องตรงกัน · ผู้เช่าตรงกับผู้จองถ้าระบุ) */
function bookingCheckConvert_(bookingId, room, tenantId) {
  var b = findRow_(SHEETS.BOOKINGS, bookingId);
  if (!b) throw new Error('ไม่พบการจองนี้');
  if (b.status !== 'จอง') throw new Error('การจองนี้' + b.status + 'แล้ว — เข้าพักจากการจองนี้ไม่ได้');
  if (room && String(b.room) !== String(room)) throw new Error('การจองนี้เป็นของห้อง ' + b.room + ' — เข้าพักห้อง ' + room + ' จากการจองนี้ไม่ได้');
  if (tenantId && String(tenantId) !== String(b.tenantId)) throw new Error('ผู้เช่าต้องเป็นผู้จอง — เปลี่ยนผู้เช่าไม่ได้เมื่อเข้าพักจากการจอง');
  if (bookingActiveTenancy_(b.room)) throw new Error('ห้อง ' + b.room + ' ยังมีผู้เช่าอยู่ — เข้าพักจากการจองได้เมื่อห้องว่าง');
  transferCheckRoomFree_(b.room, '');
  return b;
}

/**
 * ผูกการจองกับการเข้าพักที่เพิ่งสร้าง: การจอง → "เข้าพักแล้ว" + tenancyId · ใบ RB ที่ไม่ยกเลิกได้ tenancyId · ร่าง RB ถูกยกเลิก (ไม่ได้รับเงินจึงไม่มีอะไรให้หัก)
 * ทำซ้ำได้ (การจองผูกกับการเข้าพักนี้แล้ว = ไม่ทำอะไร) · ผูกกับการเข้าพักอื่นแล้ว = error
 */
function bookingLinkTenancy_(bookingId, tenancyId, by) {
  var b = findRow_(SHEETS.BOOKINGS, bookingId);
  if (!b) throw new Error('ไม่พบการจองนี้');
  if (b.status === 'เข้าพักแล้ว' && String(b.tenancyId) === String(tenancyId)) return b;
  if (b.status !== 'จอง') throw new Error('การจองนี้' + b.status + 'แล้ว — ผูกกับการเข้าพักไม่ได้');
  var nowIso = new Date().toISOString();
  bookingRbRows_(bookingId).forEach(function (r) {
    if (r.status === 'ยกเลิก') return;
    if (r.status === 'รอชำระ') {
      updateRow_(SHEETS.MOVEIN_RECEIPTS, r._row, Object.assign({}, r, {
        status: 'ยกเลิก', tenancyId: String(tenancyId), cancelReason: 'เข้าพักแล้วโดยไม่ได้รับค่าจอง — ยกเลิกร่างใบ RB อัตโนมัติ', cancelledBy: String(by || ''), cancelledAt: nowIso, updatedAt: nowIso,
        history: moveInPush_(r, { at: nowIso, by: String(by || ''), action: 'ยกเลิกร่างอัตโนมัติ (เข้าพักแล้ว)', reason: 'เข้าพักแล้ว' })
      }));
    } else updateRow_(SHEETS.MOVEIN_RECEIPTS, r._row, Object.assign({}, r, { tenancyId: String(tenancyId), updatedAt: nowIso, history: moveInPush_(r, { at: nowIso, by: String(by || ''), action: 'ผูกกับการเข้าพัก', tenancyId: String(tenancyId) }) }));
  });
  // ผูกใบ RB ก่อน แล้วค่อยเปลี่ยนการจองเป็น "เข้าพักแล้ว" — พลาดกลางทางแล้วลองใหม่ยังทำต่อได้ (การจองยัง "จอง")
  return updateRow_(SHEETS.BOOKINGS, b._row, Object.assign({}, b, {
    status: 'เข้าพักแล้ว', tenancyId: String(tenancyId), updatedAt: nowIso,
    history: bookingPush_(b, { at: nowIso, by: String(by || ''), action: 'เข้าพักแล้ว', tenancyId: String(tenancyId) })
  }));
}

/** ข้อมูลค่าจองสำหรับหน้าต่างเข้าพัก: การจอง · ใบ RB ที่ออกแล้ว · ชื่อบรรทัดหักค่าจอง · ยอดที่หักไปแล้วในใบ RI/RD ของการเข้าพัก */
function bookingConvertInfo_(b, tn, role) {
  var rb = bookingIssuedRb_(b.id);
  var t = findRow_(SHEETS.TENANTS, b.tenantId);
  var deducted = 0;
  if (tn && hostSheets_().indexOf(SHEETS.MOVEIN_RECEIPTS) >= 0) {
    readRows_(SHEETS.MOVEIN_RECEIPTS).forEach(function (r) {
      if (String(r.tenancyId) !== String(tn.id) || r.status === 'ยกเลิก' || (r.kind !== 'RI' && r.kind !== 'RD')) return;
      (billInvParse_(r.lines, []) || []).forEach(function (l) { if (l && l.key === 'booking_deduct' && l.satang < 0) deducted += -Math.round(billNum_(l.satang)); });
    });
  }
  return {
    id: b.id, room: String(b.room), tenantId: String(b.tenantId), tenantName: t ? (role === ROLE.ADMIN ? String(t.name || '') : horgaMaskName_(t.name)) : '',
    expectedMoveIn: String(b.expectedMoveIn || ''), feeSatang: Math.round(billNum_(b.feeSatang)), status: b.status,
    rb: rb ? { id: rb.id, docNo: String(rb.docNo || ''), payDate: String(rb.payDate || ''), amountSatang: Math.round(billNum_(rb.amountSatang)),
      label: 'หักค่าจองห้องพัก (' + rb.docNo + ' ลงวันที่ ' + bookingThaiDate_(rb.payDate) + ')' } : null,
    deductedSatang: deducted
  };
}

/**
 * ใบ RI/RD: บรรทัด booking_deduct ต้องติดลบ · รวมต้องไม่เกินใบ RB ที่ออกแล้ว (ไม่มีใบ RB ที่ออกแล้ว/ไม่ได้มาจากการจอง = หักไม่ได้)
 * excludeId = ร่างที่กำลังแก้ (ไม่นับซ้ำ)
 */
/** การจองที่ผูกกับการเข้าพักนี้ถูกตัดค่าจองคงเหลือแล้วหรือยัง */
function bookingSettledForTenancy_(tenancyId) {
  if (!tenancyId || hostSheets_().indexOf(SHEETS.BOOKINGS) < 0) return false;
  return readRows_(SHEETS.BOOKINGS).some(function (x) { return String(x.tenancyId) === String(tenancyId) && !!x.settledAt; });
}

/**
 * ก่อนยืนยัน RI/RD ของการเข้าพักที่มาจากการจองที่มีใบ RB ออกแล้ว: หลังยืนยันใบนี้ ถ้าไม่เหลือร่าง RI/RD อื่นที่จะรับส่วนที่เหลือ
 * แต่ยอดหักค่าจองรวมยังน้อยกว่าค่าจอง → ปฏิเสธ (ค่าจองที่รับไว้จะค้างไม่ถูกหัก)
 */
function bookingCheckUnused_(tenancyId, confirmingId, confirmingAmount) {
  if (hostSheets_().indexOf(SHEETS.BOOKINGS) < 0) return;
  var b = readRows_(SHEETS.BOOKINGS).filter(function (x) { return String(x.tenancyId) === String(tenancyId); })[0];
  var rb = b ? bookingIssuedRb_(b.id) : null;
  if (!rb) return;
  var fee = Math.round(billNum_(rb.amountSatang)) - (b.settledAt ? Math.round(billNum_(b.settleSatang)) : 0), ded = 0, otherOpen = false;      // ตัดค่าจองคงเหลือแล้ว: เพดาน = ค่าจอง − ยอดที่ตัด
  readRows_(SHEETS.MOVEIN_RECEIPTS).forEach(function (r) {
    if (String(r.tenancyId) !== String(tenancyId) || r.status === 'ยกเลิก' || (r.kind !== 'RI' && r.kind !== 'RD')) return;
    if (r.status === 'รอชำระ' && String(r.id) !== String(confirmingId)) otherOpen = true;
    (billInvParse_(r.lines, []) || []).forEach(function (l) { if (l && l.key === 'booking_deduct' && l.satang < 0) ded += -Math.round(billNum_(l.satang)); });
  });
  // ใบที่ยืนยันมียอด 0 แล้ว = หักเพิ่มไม่ได้อีก (ยอดใบติดลบไม่ได้) → ปล่อยผ่าน ค่าจองที่เหลือไปตัดที่การจอง (booking.settle)
  if (!otherOpen && ded < fee && Number(confirmingAmount) > 0) throw new Error('ค่าจองที่ยังไม่ได้หัก ' + ((fee - ded) / 100) + ' บาท (' + rb.docNo + ') — เพิ่มบรรทัดหักค่าจองห้องพักให้ครบ ' + (fee / 100) + ' บาท ในใบนี้หรือใบแรกเข้าอีกใบก่อนยืนยัน');
}

function bookingCheckDeductCap_(tn, lines, excludeId) {
  var mine = 0, has = false;
  lines.forEach(function (l) {
    if (l.key !== 'booking_deduct') return;
    has = true;
    if (!(l.satang < 0)) throw new Error('หักค่าจองห้องพัก: ต้องเป็นจำนวนติดลบ (หักออกจากยอด) — ใส่ค่าจองที่หักเป็นเลขติดลบ');
    mine += -l.satang;
  });
  if (!has) return;
  var b = hostSheets_().indexOf(SHEETS.BOOKINGS) >= 0 ? readRows_(SHEETS.BOOKINGS).filter(function (x) { return String(x.tenancyId) === String(tn.id); })[0] : null;
  if (!b) throw new Error('หักค่าจองห้องพัก: การเข้าพักนี้ไม่ได้มาจากการจอง — หักค่าจองไม่ได้ (ถ้าต้องการลดยอด ใช้บรรทัดส่วนลดอื่น)');
  var rb = bookingIssuedRb_(b.id);
  if (!rb) throw new Error('หักค่าจองห้องพัก: การจองนี้ยังไม่มีใบเสร็จค่าจองที่ออกแล้ว — หักค่าจองไม่ได้');
  var other = 0;
  readRows_(SHEETS.MOVEIN_RECEIPTS).forEach(function (r) {
    if (String(r.tenancyId) !== String(tn.id) || r.status === 'ยกเลิก' || String(r.id) === String(excludeId || '') || (r.kind !== 'RI' && r.kind !== 'RD')) return;
    (billInvParse_(r.lines, []) || []).forEach(function (l) { if (l && l.key === 'booking_deduct' && l.satang < 0) other += -Math.round(billNum_(l.satang)); });
  });
  var cap = Math.round(billNum_(rb.amountSatang)) - (b.settledAt ? Math.round(billNum_(b.settleSatang)) : 0);      // ตัดค่าจองคงเหลือแล้ว: เพดาน = ค่าจอง − ยอดที่ตัด
  if (mine + other > cap) throw new Error('หักค่าจองห้องพักรวมเกินค่าจองที่รับไว้ (' + cap / 100 + ' บาท · ' + rb.docNo + ')');
}


/* ══════════════════════════════════════════════════════════════
   BookingCalendar.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * BookingCalendar.gs — ข้อมูลปฏิทินห้องว่าง/จอง (เฟส 2d ขั้น 5) · อ่านอย่างเดียว
 * ต่อห้อง: ช่วงเวลา (segments) ชนิด occupied (มีผู้เช่า) · transfer_in (ห้องปลายทางที่กันไว้ย้ายห้อง: จากวันย้ายห้อง · ปลายเปิด) · moving_out (วางแผนย้ายออก: วันนี้ถึงวันย้ายออก) · ending (30 วันก่อนสัญญาสิ้นสุด) · booked (จอง · ปลายเปิด) · ช่วงที่เหลือ = ว่าง (หน้าจอวาดเอง)
 * ชื่อผู้เช่า/ผู้จองมีเฉพาะผู้ดูแล (คนอื่นเห็นแค่ห้อง/สถานะ) · วันที่เป็นข้อความ YYYY-MM-DD
 */

var BOOKING_CAL_MAX_DAYS = 400;
var BOOKING_ENDING_DAYS = 30;

/** p = { from: 'YYYY-MM-DD', to: 'YYYY-MM-DD', role } → { from, to, today, rooms:[{ room, floor, segments }], summary:{ today, upcoming, overdue } } */
function bookingCalendar_(p) {
  requireBillHost_();
  p = p || {};
  if (roleRank_(p.role) < roleRank_(ROLE.EDITOR)) throw new Error('ดูปฏิทินจองห้องได้เฉพาะผู้แก้ไขขึ้นไป');
  var from = cleanDate_(p.from, 'วันเริ่มต้น', true), to = cleanDate_(p.to, 'วันสิ้นสุด', true);
  if (to < from) throw new Error('ช่วงวันที่ไม่ถูกต้อง: วันสิ้นสุดต้องไม่ก่อนวันเริ่มต้น');
  if (tenDayNum_(to) - tenDayNum_(from) > BOOKING_CAL_MAX_DAYS) throw new Error('ดูได้ครั้งละไม่เกิน ' + BOOKING_CAL_MAX_DAYS + ' วัน');
  tenancyAutoEnd_();                       // ถึงวันย้ายออกแล้ว = จบการเข้าพักก่อนวาดปฏิทิน
  var admin = p.role === ROLE.ADMIN, today = todayIso_();
  var tenants = {};
  readRows_(SHEETS.TENANTS).forEach(function (t) { tenants[String(t.id)] = t; });
  var nameOf = function (id) { var t = tenants[String(id)]; return admin && t ? String(t.name || '') : ''; };
  var byRoom = {}, floorOf = {}, roomList = [];
  FLOORS.forEach(function (f) { f.rooms.forEach(function (r) { floorOf[r] = f.floor; roomList.push(r); }); });
  readRows_(SHEETS.ROOMS).forEach(function (r) { var k = String(r.room); if (roomList.indexOf(k) < 0) { roomList.push(k); floorOf[k] = r.floor || ''; } });
  roomList.forEach(function (r) { byRoom[r] = []; });
  var add = function (room, seg) { if (byRoom[room]) byRoom[room].push(seg); };
  var sched = {};                          // การย้ายห้องที่กำหนดไว้ (เฟส 2f): ห้องเดิมว่างตั้งแต่วันย้าย · ห้องใหม่ถูกกันไว้ตั้งแต่วันย้าย
  transferRows_().forEach(function (x) { if (x.status === 'กำหนดไว้' && tenIsDate_(x.moveDate)) sched[String(x.fromTenancyId)] = x; });
  readRows_(SHEETS.TENANCIES).forEach(function (t) {
    if (tenancyVoid_(t)) return;
    var start = String(t.moveInDate || t.contractStart || '');
    if (!tenIsDate_(start)) return;
    var planned = t.status === TENANCY_ACTIVE && tenIsDate_(t.moveOutDate) ? String(t.moveOutDate) : '';     // วางแผนย้ายออกล่วงหน้า (เฟส 2e): ห้องยังมีผู้เช่าจนถึงวันนั้น
    var xf = t.status === TENANCY_ACTIVE ? sched[String(t.id)] : null, byXf = false;
    if (xf && !planned) {
      byXf = true;
      planned = String(xf.moveDate);
      if (planned <= to) add(String(xf.toRoom), { type: 'transfer_in', from: planned, to: '', label: nameOf(t.tenantId), refId: String(xf.id), fromRoom: String(t.room) });
    }
    var end = t.status === TENANCY_ACTIVE ? planned : String(t.moveOutDate || '');
    if (t.status !== TENANCY_ACTIVE && !tenIsDate_(end)) end = tenIsDate_(t.contractEnd) ? String(t.contractEnd) : start;
    var seg = { type: 'occupied', from: start, to: end, label: nameOf(t.tenantId), refId: String(t.id) };
    if ((!seg.to || seg.to >= from) && seg.from <= to) add(String(t.room), seg);
    if (planned) {
      var ms = today < start ? start : (today > planned ? planned : today);
      if (planned >= from && ms <= to) add(String(t.room), { type: 'moving_out', from: ms, to: planned, label: nameOf(t.tenantId), refId: String(t.id), transfer: byXf, toRoom: byXf ? String(xf.toRoom) : '' });
    } else if (t.status === TENANCY_ACTIVE && tenIsDate_(t.contractEnd)) {
      var es = tenAddDays_(t.contractEnd, -(BOOKING_ENDING_DAYS - 1));
      if (es < start) es = start;
      if (t.contractEnd >= from && es <= to) add(String(t.room), { type: 'ending', from: es, to: String(t.contractEnd), label: nameOf(t.tenantId), refId: String(t.id) });
    }
  });
  var open = readRows_(SHEETS.BOOKINGS).filter(function (b) { return b.status === 'จอง'; });
  open.forEach(function (b) {
    var s = String(b.expectedMoveIn || '');
    if (!tenIsDate_(s) || s > to) return;
    add(String(b.room), { type: 'booked', from: s, to: '', label: nameOf(b.tenantId), refId: String(b.id) });
  });
  var rooms = roomList.sort(function (a, b) { return String(a).localeCompare(String(b), 'th', { numeric: true }); }).map(function (r) {
    byRoom[r].sort(function (a, b) { return a.from < b.from ? -1 : a.from > b.from ? 1 : 0; });
    return { room: r, floor: floorOf[r], segments: byRoom[r] };
  });
  var plus7 = tenAddDays_(today, 7);
  var item = function (b) { return { id: String(b.id), room: String(b.room), expectedMoveIn: String(b.expectedMoveIn), feeSatang: Math.round(billNum_(b.feeSatang)), name: nameOf(b.tenantId) }; };
  var sorted = open.slice().sort(function (a, b) { return String(a.expectedMoveIn).localeCompare(String(b.expectedMoveIn)); });
  return {
    from: from, to: to, today: today, rooms: rooms,
    summary: {
      today: sorted.filter(function (b) { return b.expectedMoveIn === today; }).map(item),
      upcoming: sorted.filter(function (b) { return b.expectedMoveIn > today && b.expectedMoveIn <= plus7; }).map(item),
      overdue: sorted.filter(function (b) { return b.expectedMoveIn < today; }).map(item)
    }
  };
}


/* ══════════════════════════════════════════════════════════════
   MoveIn.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * MoveIn.gs — ใบเสร็จแรกเข้า RI / ใบรับเงินประกัน RD (เฟส 2c ขั้นที่ 1)
 * ตาราง MoveInReceipts อยู่บน Cloudflare อย่างเดียว (ไม่ซิงก์ · อยู่ใน BILL_SHEETS จึงเข้าไฟล์สำรอง) · เงินเป็นสตางค์จำนวนเต็ม
 * ร่าง (รอชำระ) แก้ได้ · ออกแล้วล็อก (ยกเลิกแล้วออกใหม่โดยใส่ replacesDocNo) · เลขออกตอนยืนยันเท่านั้น · ยกเลิกแทนการลบ เลขคงอยู่
 * เลขเอกสาร = <RI|RD> + YYYYMM (เดือนของวันที่รับเงิน ค.ศ.) + ลำดับ 6 หลัก เริ่มใหม่ทุกเดือน (ดู billDocNextNo_ ใน BillPayments.gs)
 * RI ที่ยืนยัน → ลงรายรับค่าเช่าในชีต Finance (ยกเลิก = ลบแถวนั้นก่อน) · RD ไม่ลง Finance เด็ดขาด (เงินประกันไม่ใช่รายรับ) · รายงาน/ออกบิลดู BillReport.gs / BillInvoices.gs
 */

var MOVEIN_LINES_MAX = 30;
var MOVEIN_LABEL_MAX = 80;
var MOVEIN_TAG_MAX = 20;
var MOVEIN_KEY_RE = /^[A-Za-z0-9:_-]{1,40}$/;
var MOVEIN_HISTORY_MAX = 30;

function moveInPush_(row, entry) {
  var hist = billInvParse_(row ? row.history : '', []);
  if (!Array.isArray(hist)) hist = [];
  hist.push(entry);
  return JSON.stringify(hist.length > MOVEIN_HISTORY_MAX ? hist.slice(hist.length - MOVEIN_HISTORY_MAX) : hist);
}

/** สตางค์จำนวนเต็ม (ติดลบได้ ห้าม 0) · ค่าอื่น → error */
function moveInCleanSatang_(v, label) {
  var n;
  if (typeof v === 'number') n = v;
  else if (typeof v === 'string' && /^-?\d+$/.test(v.trim())) n = Number(v.trim());
  else if (v === '' || v === null || v === undefined) throw new Error(label + ': กรุณาระบุจำนวนเงิน');
  else throw new Error(label + ': ต้องเป็นจำนวนสตางค์ที่เป็นเลขเต็ม');
  if (!isFinite(n) || Math.floor(n) !== n) throw new Error(label + ': ต้องเป็นจำนวนสตางค์ที่เป็นเลขเต็ม');
  if (n === 0) throw new Error(label + ': จำนวนเงินต้องไม่เป็น 0');
  if (Math.abs(n) > BILL_INV_EXTRA_MAX_BAHT * 100) throw new Error(label + ': สูงเกินไป (ไม่เกิน ' + BILL_INV_EXTRA_MAX_BAHT + ' บาท)');
  return n;
}

/** ตรวจบรรทัดรายการ → { lines, amount } (amount = ผลรวม ต้อง ≥ 0) */
function moveInCleanLines_(v) {
  var list = Array.isArray(v) ? v : billInvParse_(v, null);
  if (!Array.isArray(list) || !list.length) throw new Error('รายการ: ต้องมีอย่างน้อย 1 บรรทัด');
  if (list.length > MOVEIN_LINES_MAX) throw new Error('รายการ: มีได้ไม่เกิน ' + MOVEIN_LINES_MAX + ' บรรทัด');
  var out = [], sum = 0;
  list.forEach(function (l, i) {
    l = l || {};
    var n = 'รายการบรรทัดที่ ' + (i + 1);
    var label = billCleanText_(l.label, n + ' ชื่อ', MOVEIN_LABEL_MAX, true);
    var key = String(l.key === undefined || l.key === null || l.key === '' ? 'other' : l.key).trim();
    if (!MOVEIN_KEY_RE.test(key)) throw new Error(n + ': รหัสรายการไม่ถูกต้อง');
    var satang = moveInCleanSatang_(l.satang, n);
    var line = { key: key, label: label, satang: satang };
    var tag = billCleanText_(l.taxTag, n + ' ป้ายภาษี', MOVEIN_TAG_MAX, false);
    if (tag) line.taxTag = tag;
    out.push(line);
    sum += satang;
  });
  if (sum < 0) throw new Error('รายการ: ยอดรวมติดลบไม่ได้');
  return { lines: out, amount: sum };
}

/** ยอดรวมของใบก่อนหักค่าจอง (สตางค์) = ผลรวมบรรทัดที่ไม่ใช่ booking_deduct · RD: ยอดเงินประกันรับจริง · RI: ยอดค่าเช่าที่เป็นรายรับ */
function moveInGrossSatang_(lines) {
  var s = 0;
  (Array.isArray(lines) ? lines : billInvParse_(lines, [])).forEach(function (l) { if (l && l.key !== 'booking_deduct') s += Math.round(billNum_(l.satang)); });
  return s;
}

/** ยอดเงินประกันของใบ RD = ผลรวมบรรทัดที่ key = deposit เท่านั้น (บรรทัดอื่นเช่นส่วนลดไม่ลดเงินประกันตามสัญญา) */
function moveInDepositSatang_(lines) {
  var s = 0;
  (Array.isArray(lines) ? lines : billInvParse_(lines, [])).forEach(function (l) { if (l && l.key === 'deposit') s += Math.round(billNum_(l.satang)); });
  return s;
}

/** เงินประกันของการเข้าพักที่ย้ายห้องมา = ที่ตามมาจากห้องเดิม + Σ ใบ RD ของการเข้าพักนี้ที่ออกแล้วและไม่ยกเลิก */
function moveInTransferDeposit_(tenancyId) {
  var tn = findRow_(SHEETS.TENANCIES, tenancyId), sum = tn ? transferInheritedSatang_(tn) : 0;
  readRows_(SHEETS.MOVEIN_RECEIPTS).forEach(function (r) { if (r.kind === 'RD' && r.status === 'ออกแล้ว' && String(r.tenancyId) === String(tenancyId)) sum += moveInRowDeposit_(r); });
  return sum;
}

/** เงินประกันของแถว RD (ใช้ในรายงาน) · ไม่มีบรรทัดรายการ = ใช้ยอดรวมเดิม */
function moveInRowDeposit_(r) {
  var lines = billInvParse_(r.lines, []);
  return Array.isArray(lines) && lines.length ? moveInDepositSatang_(lines) : Math.round(billNum_(r.amountSatang));
}

/** ยอดที่หักเป็นค่าจองในใบ (สตางค์ เป็นบวก) */
function moveInBookingDeductSatang_(lines) {
  var s = 0;
  (Array.isArray(lines) ? lines : billInvParse_(lines, [])).forEach(function (l) { if (l && l.key === 'booking_deduct' && l.satang < 0) s += -Math.round(billNum_(l.satang)); });
  return s;
}

/** ยอดก่อนหักค่าจองของแถวใบ · ไม่มีบรรทัดรายการ (ข้อมูลเก่า/ตัวอย่าง) = ใช้ยอดรวมเดิม */
function moveInRowGross_(r) {
  var lines = billInvParse_(r.lines, []);
  return Array.isArray(lines) && lines.length ? moveInGrossSatang_(lines) : Math.round(billNum_(r.amountSatang));
}

function moveInView_(r, canEdit, admin) {
  var out = {};
  Object.keys(r).forEach(function (k) { if (k !== '_row') out[k] = r[k]; });
  out.lines = billInvParse_(r.lines, []);
  out.history = billInvParse_(r.history, []);
  if (r.kind === 'RB' && canEdit && admin === false) out.payer = horgaMaskName_(r.payer);     // ชื่อผู้จองในใบ RB: ผู้แก้ไขเห็นชื่อย่อ เหมือนในหน้าจอง
  out.slips = canEdit ? (Array.isArray(r.slips) ? r.slips : splitList_(r.slips)) : [];
  if (r.kind === 'RO') {                                 // ใบย้ายออก: รายละเอียดการเงินเห็นเฉพาะผู้ดูแล
    out.meta = admin === true ? billInvParse_(r.meta, {}) : {};
    if (admin !== true) { out.lines = []; out.payer = ''; out.note = ''; out.slips = []; out.amountSatang = 0; out.history = []; out.channel = ''; out.accountId = ''; out.financeId = ''; out.confirmedBy = ''; }
  } else delete out.meta;
  if (!canEdit) {
    out.payer = ''; out.note = ''; out.financeId = '';
    out.confirmedBy = ''; out.cancelledBy = ''; out.cancelReason = ''; out.createdBy = '';
    out.history = out.history.map(function (h) { var c = Object.assign({}, h); c.by = ''; return c; });
  }
  return out;
}

function moveInCheckFresh_(row, expect) {
  if (expect === undefined || expect === null || String(expect) === '') throw new Error('ต้องส่ง expectUpdatedAt (เวลาแก้ไขล่าสุดของใบที่เห็นบนจอ) — โหลดใบใหม่แล้วลองอีกครั้ง');
  if (String(expect) !== String(row.updatedAt || '')) {
    throw new Error('ใบนี้ถูกแก้ไขไปแล้วโดยผู้อื่น กรุณาโหลดใหม่ก่อนทำรายการ');
  }
}

function moveInSlipList_(v) { return billPayCleanSlips_(v); }

/**
 * ใบ RI ที่มีบรรทัดค่าเช่า/เฟอร์นิเจอร์ ห้ามซ้อนกับ INV ที่ออกแล้ว (ไม่ยกเลิก) ของการเข้าพักเดียวกันในเดือนเดียวกัน (กันเก็บค่าเช่าซ้ำ)
 * INV ไม่มีรหัสการเข้าพัก (บิลเก่า) → เทียบด้วยห้อง · ซ้อนกัน → error ภาษาไทยบอกทางแก้
 */
function moveInCheckInvOverlap_(tn, forMonth, lines) {
  var hasRent = lines.some(function (l) { return l.key === 'rent' || l.key === 'furniture'; });
  if (!hasRent || !forMonth) return;
  var hit = null;
  readRows_(SHEETS.BILL_INVOICES).forEach(function (r) {
    if (hit || r.status !== 'ออกแล้ว' || String(r.month) !== String(forMonth)) return;
    var same;
    if (String(r.tenancyId || '')) same = String(r.tenancyId) === String(tn.id);
    else {                       // บิลเก่าที่ยังไม่ผูกการเข้าพัก: ใช้ห้อง "และ" ชื่อผู้เช่าตรงกันเท่านั้น (ผู้เช่าคนก่อนในห้องเดียวกันไม่นับ)
      var tnT = findRow_(SHEETS.TENANTS, tn.tenantId);
      same = String(r.room) === String(tn.room) && !!tnT && !!billTenantNorm_(r.tenant) && billTenantNorm_(r.tenant) === billTenantNorm_(tnT.name);
    }
    if (same) hit = r;
  });
  if (hit) throw new Error('ห้อง ' + tn.room + ' ออกบิลค่าเช่าเดือน ' + forMonth + ' ไปแล้ว (' + (hit.docNo || hit.id) + ') — ถ้าจะเก็บค่าเช่าเดือนนี้ในใบ RI ให้ยกเลิกบิล ' + (hit.docNo || '') + ' ก่อน หรือเอาบรรทัดค่าเช่า/ค่าเฟอร์นิเจอร์ออกจากใบ RI');
}

/**
 * p = { record: { id?, tenancyId, kind: 'RI'|'RD', lines, payer?, payDate?, channel?, accountId?, slips?, note?, replacesDocNo? }, expectUpdatedAt?, by, role }
 * ไม่มี id = สร้างร่างใหม่ (หนึ่งการเข้าพักมีใบ RI/RD ที่ไม่ยกเลิกได้อย่างละหนึ่งใบ) · มี id = แก้ร่าง
 */
function moveInDraftSave_(p) {
  requireBillHost_();
  p = p || {};
  var rec = p.record || {};
  var by = String(p.by || ''), nowIso = new Date().toISOString();
  var rows = readRows_(SHEETS.MOVEIN_RECEIPTS);
  var row = null;
  if (String(rec.kind || '') === 'RB') throw new Error('ใบ RB (ค่าจองห้อง) สร้างและแก้จากหน้าจองห้องเท่านั้น');
  if (String(rec.kind || '') === 'RO') throw new Error('ใบ RO (ย้ายออก) สร้างและแก้จากหน้าย้ายออกเท่านั้น');
  if (rec.id) {
    row = findRow_(SHEETS.MOVEIN_RECEIPTS, rec.id);
    if (!row) throw new Error('ไม่พบใบนี้');
    if (row.kind === 'RO') throw new Error('ใบ RO (ย้ายออก) แก้จากหน้าย้ายออกเท่านั้น');
    if (row.kind === 'RB') throw new Error('ใบ RB (ค่าจองห้อง) แก้จากหน้าจองห้องเท่านั้น');
    if (row.status !== 'รอชำระ') throw new Error('แก้ได้เฉพาะร่าง "รอชำระ" — ใบที่ออกแล้วให้ยกเลิกแล้วออกใหม่');
    moveInCheckFresh_(row, p.expectUpdatedAt);
    if (rec.kind && String(rec.kind) !== row.kind) throw new Error('เปลี่ยนชนิดใบไม่ได้ (สร้างใบใหม่แทน)');
    if (rec.tenancyId && String(rec.tenancyId) !== String(row.tenancyId)) throw new Error('เปลี่ยนการเข้าพักของใบไม่ได้ (สร้างใบใหม่แทน)');
  }
  var tenancyId = String(row ? row.tenancyId : (rec.tenancyId || '')).trim();
  var tn = tenancyId ? findRow_(SHEETS.TENANCIES, tenancyId) : null;
  if (!tn) throw new Error('ไม่พบการเข้าพักนี้');
  if (tn.status !== TENANCY_ACTIVE) throw new Error('การเข้าพักนี้จบไปแล้ว — บันทึกหรือแก้ใบแรกเข้า/เงินประกันไม่ได้');
  var kind = row ? row.kind : String(rec.kind || '').trim();
  if (kind !== 'RI' && kind !== 'RD') throw new Error('ชนิดใบ: ต้องเป็น RI หรือ RD');
  var forMonth = '';
  if (kind === 'RI') {
    forMonth = String(tn.moveInDate || '').slice(0, 7);
    if (!BILL_MONTH_RE.test(forMonth)) throw new Error('ใบเสร็จแรกเข้า: การเข้าพักนี้ยังไม่มีวันที่เข้าพัก — กรอกวันที่เข้าพักก่อน');
  }
  var replaces = row ? String(row.replacesDocNo || '') : String(rec.replacesDocNo || '').trim();
  if (!row) {
    var dup = rows.filter(function (r) { return String(r.tenancyId) === tenancyId && r.kind === kind && r.status !== 'ยกเลิก'; })[0];
    if (dup) throw new Error('การเข้าพักนี้มีใบ ' + kind + ' อยู่แล้ว (' + (dup.docNo || 'ร่างที่ยังไม่ออกเลข') + ') — แก้ใบเดิมหรือยกเลิกก่อน');
    if (replaces) {
      var okRep = rows.some(function (r) { return r.docNo === replaces && r.status === 'ยกเลิก' && r.kind === kind && String(r.tenancyId) === tenancyId; });
      if (!okRep) throw new Error('ออกแทนใบเลขที่ ' + replaces + ': ต้องเป็นใบ ' + kind + ' ที่ยกเลิกแล้วของการเข้าพักนี้');
      var dupRep = rows.filter(function (r) { return r.replacesDocNo === replaces && r.status !== 'ยกเลิก'; })[0];
      if (dupRep) throw new Error('ใบเลขที่ ' + replaces + ' มีใบที่ออกแทนอยู่แล้ว');
    }
  }
  var calc = moveInCleanLines_(rec.lines);
  if (kind === 'RI') moveInCheckInvOverlap_(tn, forMonth, calc.lines);
  bookingCheckDeductCap_(tn, calc.lines, row ? row.id : '');
  var payDate = cleanDate_(rec.payDate, 'วันที่รับเงิน', false);
  var channel = String(rec.channel === undefined || rec.channel === null ? '' : rec.channel).trim();
  if (channel && BILL_PAY_CHANNELS.indexOf(channel) < 0) throw new Error('ช่องทางรับเงิน: ต้องเป็น เงินสด หรือ โอน');
  var accountId = String(rec.accountId === undefined || rec.accountId === null ? '' : rec.accountId).trim();
  if (channel === 'โอน' && accountId && !findRow_(SHEETS.BILL_ACCOUNTS, accountId)) throw new Error('บัญชีที่รับเงิน: ไม่พบบัญชีนี้');
  if (channel !== 'โอน') accountId = '';
  var slips = moveInSlipList_(rec.slips);
  var note = billCleanText_(rec.note, 'หมายเหตุ', BILL_INV_NOTE_MAX, false);
  var payer = billCleanText_(rec.payer, 'ผู้จ่าย', 120, false);
  if (!payer) {
    var t = findRow_(SHEETS.TENANTS, tn.tenantId);
    payer = t ? String(t.name || '') : '';
  }
  var obj = {
    id: row ? row.id : uid_('MI'), kind: kind, status: 'รอชำระ', docNo: '', tenancyId: tenancyId, room: String(tn.room || ''), payer: payer,
    payDate: payDate, lines: JSON.stringify(calc.lines), amountSatang: calc.amount, forMonth: forMonth, channel: channel, accountId: accountId,
    slips: slips, financeId: '', replacesDocNo: replaces, note: note, confirmedBy: '', confirmedAt: '', cancelReason: '', cancelledBy: '', cancelledAt: '',
    createdAt: row ? row.createdAt : nowIso, createdBy: row ? row.createdBy : by, updatedAt: nowIso
  };
  var saved;
  if (row) {
    obj.history = moveInPush_(row, { at: nowIso, by: by, action: 'แก้ร่าง', amount: calc.amount });
    saved = updateRow_(SHEETS.MOVEIN_RECEIPTS, row._row, obj);
    logActivity_('แก้ร่างใบ ' + kind, obj.room, obj.id);
  } else {
    obj.history = moveInPush_(null, { at: nowIso, by: by, action: 'สร้างร่าง', amount: calc.amount });
    saved = insertRow_(SHEETS.MOVEIN_RECEIPTS, obj);
    logActivity_('สร้างร่างใบ ' + kind, obj.room, obj.id);
  }
  return { receipt: moveInView_(saved, true) };
}

/** p = { id, payDate, channel, accountId?, slips?, note?, expectUpdatedAt?, by, role } — ผู้ดูแลเท่านั้น · ออกเลขตอนนี้ */
function moveInConfirm_(p) {
  requireBillHost_();
  p = p || {};
  if (p.role !== ROLE.ADMIN) throw new Error('เฉพาะผู้ดูแลเท่านั้นที่ยืนยันรับเงินได้');
  var row = findRow_(SHEETS.MOVEIN_RECEIPTS, p.id);
  if (!row) throw new Error('ไม่พบใบนี้');
  if (row.kind === 'RO') throw new Error('ใบ RO (ย้ายออก) ยืนยันจากหน้าย้ายออกเท่านั้น');
  if (row.status !== 'รอชำระ') throw new Error('ยืนยันได้เฉพาะร่าง "รอชำระ" (ใบนี้' + row.status + 'แล้ว)');
  moveInCheckFresh_(row, p.expectUpdatedAt);
  var isRb = row.kind === 'RB';                  // RB = ค่าจองห้อง: ผูกกับการจอง ไม่ต้องมีการเข้าพัก · ไม่ลง Finance
  var tnC = null;
  if (isRb) {
    var bkC = bookingCheckRb_(row, 'confirm');
    if (Math.round(billNum_(bkC.feeSatang)) !== Math.round(billNum_(row.amountSatang))) throw new Error('ยอดในใบ RB ไม่ตรงกับค่าจองของการจอง — บันทึกการจองอีกครั้งเพื่อปรับร่าง');
  } else {
    tnC = findRow_(SHEETS.TENANCIES, row.tenancyId);
    if (!tnC) throw new Error('ไม่พบการเข้าพักของใบนี้');
    if (tnC.status !== TENANCY_ACTIVE) throw new Error('การเข้าพักนี้จบไปแล้ว — ยืนยันรับเงินไม่ได้ (ใบร่างถูกยกเลิกอัตโนมัติเมื่อจบการเข้าพัก)');
  }
  var forMonthC = row.kind === 'RI' ? String(tnC.moveInDate || '').slice(0, 7) : '';       // เดือนของ RI คิดใหม่จากวันที่เข้าพักปัจจุบันเสมอ (ไม่เชื่อค่าที่เก็บในร่าง)
  if (row.kind === 'RI' && !BILL_MONTH_RE.test(forMonthC)) throw new Error('ใบเสร็จแรกเข้า: การเข้าพักนี้ยังไม่มีวันที่เข้าพัก — กรอกวันที่เข้าพักก่อน');
  var payDate = cleanDate_(p.payDate !== undefined && p.payDate !== null && p.payDate !== '' ? p.payDate : row.payDate, 'วันที่รับเงิน', true);
  if (payDate > todayIso_()) throw new Error('วันที่รับเงิน: เป็นวันในอนาคตไม่ได้');
  var channel = String((p.channel !== undefined && p.channel !== null && p.channel !== '') ? p.channel : row.channel).trim();
  if (BILL_PAY_CHANNELS.indexOf(channel) < 0) throw new Error('ช่องทางรับเงิน: ต้องเป็น เงินสด หรือ โอน');
  var accountId = billPayCheckAccount_(channel, (p.accountId !== undefined && p.accountId !== null && p.accountId !== '') ? p.accountId : row.accountId);
  var slips = (p.slips !== undefined && p.slips !== null) ? moveInSlipList_(p.slips) : (Array.isArray(row.slips) ? row.slips : splitList_(row.slips));
  var note = (p.note !== undefined && p.note !== null) ? billCleanText_(p.note, 'หมายเหตุ', BILL_INV_NOTE_MAX, false) : String(row.note || '');
  var calc = moveInCleanLines_(row.lines);
  if (row.kind === 'RI' && calc.amount <= 0) throw new Error('ใบเสร็จแรกเข้า: ยอดรวมต้องมากกว่า 0');
  if (isRb && calc.amount <= 0) throw new Error('ใบเสร็จค่าจองห้อง: ยอดรวมต้องมากกว่า 0');
  if (row.kind === 'RI') moveInCheckInvOverlap_(tnC, forMonthC, calc.lines);
  if (!isRb) bookingCheckDeductCap_(tnC, calc.lines, row.id);
  if (!isRb) bookingCheckUnused_(tnC.id, row.id, calc.amount);
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  var month = payDate.slice(0, 7);
  var docNo = billDocNextNo_(row.kind, month, readRows_(SHEETS.MOVEIN_RECEIPTS));   // ยังไม่ขยับ high-water — ขยับหลังเขียนแถวสำเร็จ (พลาดแล้วเลขไม่ขาด)
  var fin = null;
  if (row.kind === 'RI') {                       // เฉพาะ RI ลงรายรับ · RD ไม่ลง Finance (เงินประกัน ไม่ใช่รายรับ)
    // ค่าเช่าที่หักจากค่าจอง (booking_deduct) เป็นรายรับ ณ วันที่ออก RI → รายรับ = ยอดรวมก่อนหักค่าจอง (ยอดสุทธิที่รับจริง + ส่วนที่หักจากค่าจอง)
    var bkRb = '', gross = moveInGrossSatang_(calc.lines);
    if (gross !== calc.amount && hostSheets_().indexOf(SHEETS.BOOKINGS) >= 0) {
      var bkOf = readRows_(SHEETS.BOOKINGS).filter(function (x) { return String(x.tenancyId) === String(tnC.id); })[0];
      var rbOf = bkOf ? bookingIssuedRb_(bkOf.id) : null;
      bkRb = rbOf ? String(rbOf.docNo) : '';
    }
    fin = saveFinance_({
      date: payDate, flow: 'รายรับ', kind: 'รายรับค่าเช่า', amount: gross / 100, billMonth: forMonthC,
      channel: channel === 'เงินสด' ? 'เงินสด' : 'โอน QR', slips: slips, note: docNo + ' ห้อง ' + row.room + (gross !== calc.amount ? ' (รวมหักค่าจอง' + (bkRb ? ' ' + bkRb : '') + ')' : '')
    });
  }
  var saved;
  try {
    saved = updateRow_(SHEETS.MOVEIN_RECEIPTS, row._row, Object.assign({}, row, {
      status: 'ออกแล้ว', docNo: docNo, payDate: payDate, channel: channel, accountId: accountId, slips: slips, note: note,
      lines: JSON.stringify(calc.lines), amountSatang: calc.amount, forMonth: forMonthC, financeId: fin ? fin.id : '',
      confirmedBy: by, confirmedAt: nowIso, updatedAt: nowIso,
      history: moveInPush_(row, { at: nowIso, by: by, action: 'ยืนยันรับเงิน', docNo: docNo, amount: calc.amount })
    }));
  } catch (e) {
    if (fin) { try { deleteFinance_(fin.id); } catch (e2) { console.error('moveIn rollback -> ' + e2); } }
    throw e;
  }
  billDocHwCommit_(row.kind, { docNo: docNo, month: month });
  if (row.kind === 'RD') {                      // เลขที่ใบรับเงินประกัน + ยอดเงินประกันไปอยู่ที่สัญญา (หน้าสัญญา/แม่แบบสัญญาใช้ค่านี้)
    try { tenancySave_({ record: { id: tnC.id, depositDocNo: docNo, depositSatang: String(tnC.movedFromTenancyId || '') ? moveInTransferDeposit_(tnC.id) : moveInDepositSatang_(calc.lines) } }, ROLE.ADMIN, by); }
    catch (e) { console.error('moveIn deposit sync -> ' + e); }
  }
  try { logActivity_('ยืนยันใบ ' + row.kind, row.room, docNo + ' · ' + calc.amount); } catch (e) { console.error('moveIn log -> ' + e); }
  return { receipt: moveInView_(saved, true) };
}

/** p = { id, reason, by, role } — ผู้ดูแลเท่านั้น · ร่างหรือใบที่ออกแล้ว → "ยกเลิก" (เลขคงอยู่ ไม่ลบแถว) */
function moveInCancel_(p) {
  requireBillHost_();
  p = p || {};
  if (p.role !== ROLE.ADMIN) throw new Error('เฉพาะผู้ดูแลเท่านั้นที่ยกเลิกได้');
  var row = findRow_(SHEETS.MOVEIN_RECEIPTS, p.id);
  if (!row) throw new Error('ไม่พบใบนี้');
  var reason = billCleanText_(p.reason, 'เหตุผลที่ยกเลิก', 200, true);
  if (reason.length < 3) throw new Error('เหตุผลที่ยกเลิก: ต้องยาวอย่างน้อย 3 ตัวอักษร');
  if (row.status === 'ยกเลิก') throw new Error('ใบนี้ยกเลิกไปแล้ว');
  if (row.kind === 'RO') throw new Error('ใบ RO (ย้ายออก) ยกเลิกจากหน้าย้ายออกเท่านั้น');
  if (row.kind === 'RB' && !p.fromBooking) bookingCheckRb_(row, 'cancel');   // ใบ RB ยกเลิกได้เฉพาะตอนการจองยังเป็น "จอง" (ยกเลิกการจองทั้งใบใช้ทางของมันเอง)
  if ((row.kind === 'RI' || row.kind === 'RD') && moveInBookingDeductSatang_(row.lines) > 0 && bookingSettledForTenancy_(row.tenancyId)) throw new Error('ตัดค่าจองคงเหลือแล้ว — ยกเลิกใบที่หักค่าจองไม่ได้');
  if (row.kind === 'RD' && row.tenancyId && onCloudflare_()) {         // เงินประกันที่ถูกหักบิล/มีใบย้ายออกอ้างอิงอยู่ → ยกเลิกใบรับเงินประกันไม่ได้
    if (moveOutDeducted_(row.tenancyId, readRows_(SHEETS.BILL_PAYMENTS), []).total > 0) throw new Error('มีใบเสร็จที่หักจากเงินประกันของการเข้าพักนี้แล้ว — ยกเลิกใบเสร็จเหล่านั้นก่อนจึงจะยกเลิกใบรับเงินประกันได้');
    if (moveOutLiveRo_(row.tenancyId)) throw new Error('การเข้าพักนี้มีใบย้ายออก (RO) อยู่ — ยกเลิกใบย้ายออกก่อนจึงจะยกเลิกใบรับเงินประกันได้');
  }
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  var finRow = row.financeId ? findRow_(SHEETS.FINANCE, row.financeId) : null;
  if (finRow) deleteFinance_(row.financeId);          // ลบรายรับก่อน — พลาดตรงนี้ = ไม่แตะใบ (error ถึงผู้เรียก)
  var saved;
  try {
    saved = updateRow_(SHEETS.MOVEIN_RECEIPTS, row._row, Object.assign({}, row, {
      status: 'ยกเลิก', cancelReason: reason, cancelledBy: by, cancelledAt: nowIso, updatedAt: nowIso,
      history: moveInPush_(row, { at: nowIso, by: by, action: 'ยกเลิกใบ', docNo: row.docNo, reason: reason })
    }));
  } catch (e) {
    if (finRow) {                                       // เขียนใบไม่สำเร็จ → คืนรายรับที่ลบไป
      var back = Object.assign({}, finRow); delete back._row;
      try { insertRow_(SHEETS.FINANCE, back); } catch (e2) { console.error('moveIn finance restore -> ' + e2); }
    }
    throw e;
  }
  if (row.kind === 'RD' && row.docNo) {          // ใบรับเงินประกันถูกยกเลิก → เอาเลขที่ออกจากสัญญา (ยอดเงินประกันไม่แตะ)
    var tnX = findRow_(SHEETS.TENANCIES, row.tenancyId);
    if (tnX && String(tnX.depositDocNo || '') === String(row.docNo)) {
      try { updateRow_(SHEETS.TENANCIES, tnX._row, Object.assign({}, tnX, { depositDocNo: '', updatedAt: nowIso, updatedBy: by, history: tenPush_(tnX, { at: nowIso, by: by, action: 'ล้างเลขที่ใบเสร็จเงินประกัน (ยกเลิกใบ ' + row.docNo + ')' }) })); }
      catch (e3) { console.error('moveIn deposit clear -> ' + e3); }
    }
  }
  if (row.kind === 'RD' && row.docNo) {        // การเข้าพักที่ย้ายห้องมา: ยอดเงินประกัน = ที่ตามมา + ใบ RD ที่ออกแล้วและยังไม่ยกเลิก (ตรงกับ moveOutDeposit_)
    var tnY = findRow_(SHEETS.TENANCIES, row.tenancyId);
    if (tnY && String(tnY.movedFromTenancyId || '')) {
      try { updateRow_(SHEETS.TENANCIES, tnY._row, Object.assign({}, findRow_(SHEETS.TENANCIES, row.tenancyId), { depositSatang: moveInTransferDeposit_(tnY.id) })); } catch (e4) { console.error('moveIn deposit resync -> ' + e4); }
    }
  }
  logActivity_('ยกเลิกใบ ' + row.kind, row.room, (row.docNo || row.id) + ' · ' + reason);
  return { receipt: moveInView_(saved, true) };
}

/** p = { tenancyId?, bookingId?, room?, kind?, status?, role } */
function moveInList_(p) {
  requireBillHost_();
  p = p || {};
  var canEdit = roleRank_(p.role) >= roleRank_(ROLE.EDITOR);
  var tid = String(p.tenancyId || '').trim(), bid = String(p.bookingId || '').trim(), room = String(p.room || '').trim(), kind = String(p.kind || '').trim(), status = String(p.status || '').trim();
  if (kind && MOVEIN_KINDS.indexOf(kind) < 0) throw new Error('ชนิดใบ: ไม่ถูกต้อง');
  if (status && MOVEIN_STATUSES.indexOf(status) < 0) throw new Error('สถานะ: ไม่ถูกต้อง');
  var rows = readRows_(SHEETS.MOVEIN_RECEIPTS).filter(function (r) {
    return (!tid || String(r.tenancyId) === tid) && (!bid || String(r.bookingId) === bid) && (!room || String(r.room) === room) && (!kind || r.kind === kind) && (!status || r.status === status);
  });
  rows.sort(function (a, b) { return String(b.updatedAt).localeCompare(String(a.updatedAt)); });
  return { receipts: rows.map(function (r) { return moveInView_(r, canEdit, p.role === ROLE.ADMIN); }) };
}

/* ---------------- วันที่เข้าพักเปลี่ยนเดือน / จบการเข้าพัก (ตรวจรอบสุดท้าย เฟส 2c) ---------------- */

/** แผนเมื่อเดือนของวันที่เข้าพักเปลี่ยน — ตรวจครบก่อนเขียนอะไร: ใบ RI ที่ออกแล้ว = ห้าม · ร่าง RI = ตามเดือนใหม่ · มิเตอร์ตั้งต้นของขั้นตอนเข้าพัก = ย้ายตาม ไม่งั้นห้าม */
function moveInDatePlan_(tn, newMoveIn) {
  var oldM = String(tn.moveInDate || '').slice(0, 7), newM = String(newMoveIn || '').slice(0, 7);
  var plan = { changed: oldM !== newM, oldMonth: oldM, newMonth: newM, draft: null, meters: [] };
  if (!plan.changed) return plan;
  if (hostSheets_().indexOf(SHEETS.MOVEIN_RECEIPTS) >= 0) {
    readRows_(SHEETS.MOVEIN_RECEIPTS).forEach(function (r) {
      if (String(r.tenancyId) !== String(tn.id) || r.kind !== 'RI' || r.status === 'ยกเลิก') return;
      if (r.status === 'ออกแล้ว') throw new Error('ห้อง ' + tn.room + ' มีใบ RI ' + (r.docNo || '') + ' ออกแล้ว (เดือน ' + (r.forMonth || oldM) + ') — ยกเลิกใบ RI ก่อน จึงจะเปลี่ยนเดือนของวันที่เข้าพักได้');
      plan.draft = r;
    });
  }
  if (BILL_MONTH_RE.test(oldM) && hostSheets_().indexOf(SHEETS.BILL_METERS) >= 0) {
    var all = readRows_(SHEETS.BILL_METERS).filter(function (m) { return String(m.room) === String(tn.room); });
    var init = all.filter(function (m) { return String(m.month) === oldM && m.type === 'ตั้งต้น'; });
    if (init.length) {
      var isInit = function (m) { return init.indexOf(m) >= 0; };
      if (init.some(function (m) { return String(m.note || '') !== MOVEIN_METER_REASON; })) throw new Error('ห้อง ' + tn.room + ' มีเลขมิเตอร์ตั้งต้นของเดือน ' + oldM + ' ที่จดจากหน้าจดมิเตอร์ — ลบหรือย้ายเลขนั้นเองก่อน จึงจะเปลี่ยนเดือนของวันที่เข้าพักได้');
      if (all.some(function (m) { return !isInit(m) && String(m.month) >= oldM; })) throw new Error('ห้อง ' + tn.room + ' มีเลขมิเตอร์ของเดือน ' + oldM + ' เป็นต้นไปแล้ว — เปลี่ยนเดือนของวันที่เข้าพักไม่ได้ (เลขตั้งต้นจะเลื่อนตามไม่ได้)');
      if (!BILL_MONTH_RE.test(newM)) throw new Error('ห้อง ' + tn.room + ' มีเลขมิเตอร์ตั้งต้นของการเข้าพักนี้ — ต้องมีวันที่เข้าพัก');
      if (all.some(function (m) { return String(m.month) === newM && init.some(function (i) { return i.kind === m.kind; }); })) throw new Error('ห้อง ' + tn.room + ' มีเลขมิเตอร์ของเดือน ' + newM + ' อยู่แล้ว — ย้ายเลขตั้งต้นไปเดือนนั้นไม่ได้');
      plan.meters = init;
    }
  }
  return plan;
}

/** ทำตามแผนหลังบันทึกวันที่เข้าพักแล้ว → รายการเตือนสำหรับผู้ใช้ */
function moveInDateApply_(plan, saved, by) {
  var warns = [];
  if (!plan || !plan.changed) return warns;
  var nowIso = new Date().toISOString();
  if (plan.draft) {
    var d = findRow_(SHEETS.MOVEIN_RECEIPTS, plan.draft.id);
    if (d && d.status === 'รอชำระ') {
      updateRow_(SHEETS.MOVEIN_RECEIPTS, d._row, Object.assign({}, d, { forMonth: plan.newMonth, updatedAt: nowIso, history: moveInPush_(d, { at: nowIso, by: String(by || ''), action: 'เปลี่ยนเดือนตามวันที่เข้าพัก', to: plan.newMonth }) }));
      warns.push('ร่างใบ RI เปลี่ยนเป็นเดือน ' + plan.newMonth + ' ตามวันที่เข้าพักใหม่ — ตรวจชื่อรายการค่าเช่าในร่างอีกครั้ง');
    }
  }
  plan.meters.forEach(function (m) {
    var hist = billMeterParseHistory_(m.history);
    hist.push({ at: nowStamp_(), by: String(by || ''), from: Number(m.value), to: Number(m.value), reason: 'ย้ายเดือนตามวันที่เข้าพักใหม่ (' + plan.oldMonth + ' → ' + plan.newMonth + ')' });
    updateRow_(SHEETS.BILL_METERS, m._row, Object.assign({}, m, { month: plan.newMonth, readAt: String(saved.moveInDate), history: JSON.stringify(hist), updatedBy: String(by || ''), updatedAt: nowIso }));
  });
  if (plan.meters.length) warns.push('เลขมิเตอร์ตั้งต้นย้ายไปเดือน ' + plan.newMonth + ' ตามวันที่เข้าพักใหม่แล้ว');
  return warns;
}

/** จบการเข้าพัก → ร่าง RI/RD (ยังไม่มีเลขที่) ยกเลิกอัตโนมัติ · ใบที่ออกแล้วไม่แตะ → จำนวนที่ยกเลิก */
function moveInCancelDrafts_(tenancyId, by) {
  if (hostSheets_().indexOf(SHEETS.MOVEIN_RECEIPTS) < 0) return 0;
  var nowIso = new Date().toISOString(), n = 0;
  readRows_(SHEETS.MOVEIN_RECEIPTS).forEach(function (r) {
    if (String(r.tenancyId) !== String(tenancyId) || r.status !== 'รอชำระ' || r.kind === 'RO') return;      // ร่างใบย้ายออก (RO) ไม่ถูกยกเลิกตอนจบการเข้าพัก — ต้องออกใบหลังถึงวันย้ายออกได้
    updateRow_(SHEETS.MOVEIN_RECEIPTS, r._row, Object.assign({}, r, {
      status: 'ยกเลิก', cancelReason: 'จบการเข้าพัก — ยกเลิกร่างอัตโนมัติ', cancelledBy: String(by || ''), cancelledAt: nowIso, updatedAt: nowIso,
      history: moveInPush_(r, { at: nowIso, by: String(by || ''), action: 'ยกเลิกร่างอัตโนมัติ (จบการเข้าพัก)', reason: 'จบการเข้าพัก' })
    }));
    n++;
  });
  return n;
}

/** จำนวนร่างที่ค้างของการเข้าพัก — หน้าจอบันทึกวันย้ายออกใช้เตือน */
function moveInDraftCount_(tenancyId) {
  if (hostSheets_().indexOf(SHEETS.MOVEIN_RECEIPTS) < 0) return 0;
  return readRows_(SHEETS.MOVEIN_RECEIPTS).filter(function (r) { return String(r.tenancyId) === String(tenancyId) && r.status === 'รอชำระ'; }).length;
}


/* ══════════════════════════════════════════════════════════════
   MoveOut.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * MoveOut.gs — ย้ายออก / ผู้เช่าหนี · ใบย้ายออก RO (เฟส 2e)
 * RO เก็บในตาราง MoveInReceipts (kind 'RO' · Cloudflare อย่างเดียว) · รายละเอียดการเงินอยู่ในช่อง meta (JSON) · เงินเป็นสตางค์จำนวนเต็มตลอด
 * ผู้ดูแลเท่านั้น (moveout.* อยู่ใน ADMIN_ONLY_ACTIONS และตรวจซ้ำที่นี่) · RO สร้าง/แก้/ยืนยัน/ยกเลิกผ่าน moveout.* เท่านั้น (movein.* ปฏิเสธ RO)
 *
 * เงินประกัน D = Σ บรรทัด deposit ของ RD ที่ออกแล้ว (ไม่มี RD = Tenancies.depositSatang จาก Horga)
 *   avail = D − ΣRC ที่หักเงินประกัน · fromDeposit = min(ยอด RO, avail) · extraDue = ยอด RO − fromDeposit
 *   ปกติ: refund = avail − fromDeposit · หนี: forfeit = clamp(ที่ส่งมา ?? ที่เหลือทั้งหมด, 0, ที่เหลือ) · refund = ที่เหลือ − forfeit
 * รายรับ (Finance): เงินประกันที่หัก/ยึดเป็นรายรับ "รายรับอื่น ๆ" ช่องทาง หักเงินประกัน (ไม่ใช่เงินสด ไม่นับ VAT) · ส่วนที่คืนไม่ใช่รายรับ-รายจ่าย
 * ค่าที่คิดจากเซิร์ฟเวอร์ทั้งหมด (ยอดมิเตอร์ ยอดหัก/คืน/ยึด) คำนวณใหม่ตอนบันทึก/ยืนยัน — ค่าจากหน้าจอไม่ถูกเชื่อ
 */

var MOVEOUT_DEDUCT_CHANNEL = 'หักเงินประกัน';
var MOVEOUT_MODES = ['normal', 'abscond'];
var MOVEOUT_REASONS = { normal: 'ย้ายออก', abscond: 'หนี' };
var MOVEOUT_LINE_KEY_RE = /^(clean_\d{1,3}|asset_\d{1,3}|custom|discount)$/;
var MOVEOUT_ITEMS_MAX = 40;

function moveOutAdmin_(role) {
  if (role !== ROLE.ADMIN) throw new Error('เฉพาะผู้ดูแลเท่านั้นที่ทำรายการย้ายออกได้');
}

/* ------------------------------------------------------------------ */
/*  ค่าตั้ง: รายการใบย้ายออก · ราคาทรัพย์สินเสียหาย                          */
/* ------------------------------------------------------------------ */

/** ข้อความหนึ่งบรรทัดต่อหนึ่งรายการ "ชื่อ | บาท" หรือ JSON (อาร์เรย์ {label,baht} / อ็อบเจ็กต์ {ชื่อ: บาท}) → [{label, baht}] */
function moveOutParsePriceList_(v, label) {
  var list;
  if (Array.isArray(v)) list = v;
  else if (v && typeof v === 'object') list = Object.keys(v).map(function (k) { return { label: k, baht: v[k] }; });
  else {
    var s = String(v === null || v === undefined ? '' : v).replace(/^\s+|\s+$/g, '');
    if (s.charAt(0) === '[' || s.charAt(0) === '{') {
      var parsed;
      try { parsed = JSON.parse(s); } catch (e) { throw new Error(label + ': รูปแบบไม่ถูกต้อง'); }
      if (!parsed || typeof parsed !== 'object') throw new Error(label + ': รูปแบบไม่ถูกต้อง');
      return moveOutParsePriceList_(parsed, label);
    }
    list = s ? s.split(/\r?\n/) : [];
  }
  var out = [], seen = {};
  list.forEach(function (x) {
    var name, raw;
    if (typeof x === 'string') {
      if (!x.replace(/\s/g, '')) return;
      var i = x.lastIndexOf('|');
      name = i < 0 ? x : x.slice(0, i);
      raw = i < 0 ? '' : x.slice(i + 1);
    } else if (x && typeof x === 'object') { name = x.label; raw = x.baht; }
    else throw new Error(label + ': รูปแบบไม่ถูกต้อง');
    name = billCleanText_(name, label + ' ชื่อรายการ', MOVEIN_LABEL_MAX, false);
    var rawTxt = String(raw === null || raw === undefined ? '' : raw).trim();
    if (!name) { if (rawTxt) throw new Error(label + ': มีราคาแต่ไม่มีชื่อรายการ'); return; }
    var baht = 0;
    if (rawTxt) {
      baht = billFiniteNum_(rawTxt);
      if (baht === null || baht < 0) throw new Error(label + ': ราคาของ "' + name + '" ต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
      if (billOverTwoDec_(baht)) throw new Error(label + ': ราคาของ "' + name + '" ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง');
      if (baht > BILL_INV_EXTRA_MAX_BAHT) throw new Error(label + ': ราคาของ "' + name + '" สูงเกินไป');
    }
    if (seen[name]) return;
    seen[name] = true;
    out.push({ label: name, baht: baht });
  });
  if (out.length > MOVEOUT_ITEMS_MAX) throw new Error(label + ': มีได้ไม่เกิน ' + MOVEOUT_ITEMS_MAX + ' รายการ');
  return out;
}

function moveOutCleanItems_(v, label) { return moveOutParsePriceList_(v, label); }

function moveOutCleanPrices_(v, label) {
  var map = {};
  moveOutParsePriceList_(v, label).forEach(function (x) { map[x.label] = x.baht; });
  return map;
}

/** รายการใบย้ายออกที่ตั้งไว้ → [{label, baht}] (เสีย = ค่าเริ่มต้น) */
function moveOutPresetItems_() {
  var raw = billBuildingValues_().bill_moveout_items;
  try { return moveOutCleanItems_(raw, 'รายการใบย้ายออก'); } catch (e) { return []; }
}

/** ราคาทรัพย์สินเสียหาย → { ชื่อ: บาท } */
function moveOutAssetPrices_() {
  try { return moveOutCleanPrices_(billBuildingValues_().room_asset_prices, 'ราคาทรัพย์สิน'); } catch (e) { return {}; }
}

/* ------------------------------------------------------------------ */
/*  ตัวช่วยอ่านข้อมูล                                                     */
/* ------------------------------------------------------------------ */

function moveOutRows_() {
  return hostSheets_().indexOf(SHEETS.MOVEIN_RECEIPTS) >= 0 ? readRows_(SHEETS.MOVEIN_RECEIPTS) : [];
}

/** ใบ RO ที่ยังใช้งานของการเข้าพัก (ร่างหรือออกแล้ว — ยกเลิกไม่นับ) */
function moveOutLiveRo_(tenancyId, rows) {
  return (rows || moveOutRows_()).filter(function (r) { return r.kind === 'RO' && String(r.tenancyId) === String(tenancyId) && r.status !== 'ยกเลิก'; })[0] || null;
}

/** ใบ RO ที่ออกแล้วของการเข้าพัก · ไม่มี = null */
function moveOutIssuedFor_(tenancyId) {
  if (!tenancyId || !onCloudflare_()) return null;
  var ro = moveOutLiveRo_(tenancyId);
  return ro && ro.status === 'ออกแล้ว' ? ro : null;
}

function moveOutMeta_(row) {
  var m = billInvParse_(row ? row.meta : '', {});
  return m && typeof m === 'object' && !Array.isArray(m) ? m : {};
}

function moveOutFinanceIds_(row) {
  var ids = moveOutMeta_(row).financeIds;
  return Array.isArray(ids) ? ids.map(String) : [];
}

/** เงินประกัน D (สตางค์) + ที่มา · RD ที่ออกแล้วมาก่อน ไม่มี = เงินประกันในสัญญา (Horga) */
function moveOutDeposit_(tn, rows) {
  if (!tn) return { satang: 0, source: 'none', docNo: '', inherited: 0 };
  var sum = 0, found = false, docs = [];
  var inh = transferInheritedSatang_(tn), moved = String(tn.movedFromTenancyId || '') !== '';     // ย้ายห้องมา (เฟส 2f): เงินประกันคงเหลือของห้องเดิมตามมา + ใบ RD ของห้องนี้
  rows.forEach(function (r) {
    if (r.kind !== 'RD' || r.status !== 'ออกแล้ว' || String(r.tenancyId) !== String(tn.id)) return;
    found = true;
    sum += moveInRowDeposit_(r);
    docs.push(String(r.docNo));
  });
  if (found) return { satang: inh + sum, source: 'RD', docNo: docs.join(', '), inherited: inh };
  if (moved) return { satang: inh, source: 'transfer', docNo: String(tn.depositDocNo || ''), inherited: inh };
  return { satang: Math.max(0, Math.round(billNum_(tn.depositSatang))), source: 'tenancy', docNo: String(tn.depositDocNo || '') };
}

/** RC ที่หักจากเงินประกัน (ยืนยันแล้ว) ของการเข้าพัก → { total, list } */
function moveOutDeducted_(tenancyId, payRows, invRows) {
  var total = 0, list = [], invNo = {};
  (invRows || []).forEach(function (i) { invNo[String(i.id)] = String(i.docNo); });
  payRows.forEach(function (r) {
    if (r.status !== 'ยืนยันแล้ว' || r.channel !== MOVEOUT_DEDUCT_CHANNEL || String(r.payerTenancyId) !== String(tenancyId)) return;
    var sat = Math.round(billNum_(r.amount));
    total += sat;
    list.push({ id: r.id, docNo: String(r.docNo), payDate: String(r.payDate).slice(0, 10), satang: sat, invoices: billPayAllocs_(r).map(function (a) { return String(a.docNo || invNo[a.invId] || ''); }) });
  });
  return { total: total, list: list };
}

/** จุดเริ่มนับมิเตอร์ล่าสุดก่อนวันย้ายออก (ตั้งต้น/ประจำเดือน/ย้ายออก ที่ readAt ≤ วันย้ายออก) · ไม่มี = null · ฟังก์ชันล้วน ใช้ซ้ำใน 2f */
function moveOutMeterStartFrom_(meterRows, room, kind, moveOutDate) {
  var best = null;
  meterRows.forEach(function (m) {
    if (String(m.room) !== String(room) || m.kind !== kind) return;
    var ord = ['ตั้งต้น', 'ประจำเดือน', 'ย้ายออก'].indexOf(m.type);
    if (ord < 0 || !billMeterHasValue_(m.value)) return;
    var at = tenIsDate_(String(m.readAt || '').slice(0, 10)) ? String(m.readAt).slice(0, 10) : String(m.month) + (m.type === 'ประจำเดือน' ? '-31' : '-01');
    if (at > moveOutDate) return;
    if (!best || at > best.at || (at === best.at && ord >= best.ord)) best = { at: at, ord: ord, row: m };
  });
  return best ? { value: billNum_(best.row.value), readAt: best.at, type: best.row.type, month: String(best.row.month) } : null;
}

function moveOutMeterStart_(room, kind, moveOutDate) {
  return moveOutMeterStartFrom_(readRows_(SHEETS.BILL_METERS), room, kind, moveOutDate);
}

/** ค่าน้ำ/ค่าไฟของ units หน่วย ตามวิธีคิดของห้องนั้น (ตัวเดียวกับบิล: billRoomCfg_ + billUtilityCharge_ + ราคาจากบิลจริงของเดือนนั้น) → { satang|null, text, reason } */
function moveOutUtilCharge_(side, kind, room, month, units) {
  var br = readRows_(SHEETS.BILL_ROOMS).filter(function (r) { return String(r.room) === String(room); })[0];
  var name = side === 'elec' ? 'ไฟ' : 'น้ำ';
  var method = br ? br[side + 'Method'] : '';
  if (!method) return { satang: null, text: '', reason: 'ห้อง ' + room + ' ยังไม่ได้ตั้งวิธีคิดค่า' + name };
  if (!billMethodUsesUnits_(method)) return { satang: 0, text: method + ' — ไม่คิดแยกในใบย้ายออก', reason: '' };
  var cfg = billRoomCfg_(br, side);
  var bills = readRows_(SHEETS.BILL_UTILITIES).filter(function (u) { return String(u.month) === month && u.kind === kind; });
  var billRate = billRateFromBills_(bills);
  if (billRate !== null) cfg.billRate = billRate;
  // ใบย้ายออก: หน่วย × ราคาต่อหน่วยเท่านั้น — ไม่ใช้ขั้นต่ำ/เหมา/ขั้นบันได (บิลของผู้เช่าคนถัดไปจัดการเอง) · ไม่มีราคาต่อหน่วย = ให้เจ้าของพิมพ์ยอดเอง
  var unitRate = billNum_(cfg.rate) > 0 ? cfg.rate : (billNum_(cfg.billRate) > 0 ? cfg.billRate : null);
  if (unitRate === null) return { satang: null, text: '', reason: 'ห้อง ' + room + ' ไม่มีราคาต่อหน่วยของค่า' + name + ' (ตั้งไว้เป็นขั้นต่ำ/ขั้นบันได/ตามบิลจริงที่ยังไม่มีบิลเดือนนี้)' };
  var ch = billUtilityCharge_('คิดตามจริง', { rate: unitRate }, units, br.persons);
  if (ch.incomplete) return { satang: null, text: ch.text, reason: 'ค่า' + name + ': ' + ch.text };
  return { satang: ch.satang, text: ch.text, reason: '' };
}

/* ------------------------------------------------------------------ */
/*  คำนวณ (ใช้ซ้ำใน 2f ย้ายห้อง)                                          */
/* ------------------------------------------------------------------ */

/** ฟังก์ชันล้วน: ยอดหัก/คืน/ยึด จากเงินประกัน D · ที่หักไปแล้ว ded · ยอดใบ amount · mode · ยอดยึดที่ส่งมา (หนี) */
function moveOutMoney_(D, ded, amount, mode, forfeitInput) {
  var avail = Math.max(0, D - ded);
  var fromDeposit = Math.min(amount, avail), extraDue = amount - fromDeposit;
  var left = avail - fromDeposit, forfeit = 0, refund = left;
  if (mode === 'abscond') {
    var f = (forfeitInput === null || forfeitInput === undefined) ? left : forfeitInput;
    forfeit = Math.max(0, Math.min(f, left));
    refund = left - forfeit;
  }
  return { avail: avail, fromDeposit: fromDeposit, extraDue: extraDue, forfeit: forfeit, refund: refund };
}

function moveOutCleanSatangOpt_(v, label) {
  if (v === undefined || v === null || v === '') return null;
  var n = typeof v === 'number' ? v : (typeof v === 'string' && /^-?\d+$/.test(v.trim()) ? Number(v.trim()) : NaN);
  if (!isFinite(n) || Math.floor(n) !== n || n < 0) throw new Error(label + ': ต้องเป็นจำนวนสตางค์เต็มตั้งแต่ 0 ขึ้นไป');
  if (n > BILL_INV_EXTRA_MAX_BAHT * 100) throw new Error(label + ': สูงเกินไป (ไม่เกิน ' + BILL_INV_EXTRA_MAX_BAHT + ' บาท)');
  return n;
}

/** บรรทัดที่ผู้ใช้เพิ่ม (ค่าทำความสะอาด/ทรัพย์สิน/อื่น ๆ/ส่วนลด) — elec/water ไม่รับจากหน้าจอ (เซิร์ฟเวอร์สร้างเอง) */
function moveOutCleanUserLines_(v) {
  var list = Array.isArray(v) ? v : billInvParse_(v, []);
  if (!Array.isArray(list)) throw new Error('รายการ: รูปแบบไม่ถูกต้อง');
  var out = [];
  list.forEach(function (l, i) {
    l = l || {};
    if (l.key === 'elec' || l.key === 'water' || /^carry_/.test(String(l.key))) return;
    var n = 'รายการบรรทัดที่ ' + (i + 1);
    var key = String(l.key === undefined || l.key === null ? '' : l.key).trim();
    if (!MOVEOUT_LINE_KEY_RE.test(key)) throw new Error(n + ': รหัสรายการไม่ถูกต้อง');
    var sat = moveInCleanSatang_(l.satang, n);
    if (key === 'discount' ? sat > 0 : (key !== 'custom' && sat < 0)) throw new Error(n + (key === 'discount' ? ': ส่วนลดต้องเป็นจำนวนลบ' : ': ยอดต้องเป็นจำนวนบวก'));
    out.push({ key: key, label: billCleanText_(l.label, n + ' ชื่อ', MOVEIN_LABEL_MAX, true), satang: sat });
  });
  return out;
}

/** มีคู่ ถอดมิเตอร์เก่า/มิเตอร์ใหม่ ของห้อง/ชนิด/เดือนนี้ไหม */
function moveOutMeterSwapped_(meterRows, room, kind, month) {
  return meterRows.some(function (m) { return String(m.room) === String(room) && m.kind === kind && String(m.month) === month && m.type === 'ถอดมิเตอร์เก่า' && billMeterHasValue_(m.value); });
}

/** บรรทัดค่าไฟ/ค่าน้ำ (ฝั่งเซิร์ฟเวอร์) → { line|null, meta|null } */
function moveOutUtilLine_(side, tn, input, moveOutDate, meterRows) {
  var kind = side === 'elec' ? 'ไฟ' : 'น้ำ', name = side === 'elec' ? 'ไฟฟ้า' : 'น้ำประปา';
  var after = billMeterCleanInt_(input[side === 'elec' ? 'meterElecAfter' : 'meterWaterAfter'], 'เลขมิเตอร์' + name + 'ตอนย้ายออก');
  var override = moveOutCleanSatangOpt_(input[side + 'Satang'], 'ยอดค่า' + name);
  if (after === null && override === null) return { line: null, meta: null };
  var start = moveOutMeterStartFrom_(meterRows, tn.room, kind, moveOutDate);
  var meta = { before: start ? start.value : null, after: after, units: null, rateNote: '', override: override !== null };
  // เปลี่ยนมิเตอร์ในเดือนที่ย้ายออก: ระบบนับหน่วยและบันทึกเลขย้ายออกให้เองไม่ได้ → เจ้าของพิมพ์ยอดเอง (จะไม่มีเลข "ย้ายออก" ลงตารางมิเตอร์ของมิเตอร์ชนิดนี้)
  var swapped = moveOutMeterSwapped_(meterRows, tn.room, kind, String(moveOutDate).slice(0, 7));
  if (swapped) {
    if (override === null) throw new Error('ห้อง ' + tn.room + ' เปลี่ยนมิเตอร์' + name + 'ในเดือนที่ย้ายออก — ระบบนับหน่วยให้เองไม่ได้ พิมพ์ยอดค่า' + name + 'เอง (จะไม่บันทึกเลขมิเตอร์ตอนย้ายออกลงตารางมิเตอร์)');
    meta.noMeterRow = true; meta.after = null; after = null;
    meta.rateNote = 'กรอกยอดเอง (เปลี่ยนมิเตอร์ในเดือนนี้)';
    return { line: override > 0 ? { key: side, label: 'ค่า' + name + ' (กรอกยอดเอง · เปลี่ยนมิเตอร์ในเดือนนี้)', satang: override } : null, meta: meta };
  }
  if (after !== null && start) meta.units = after - start.value;
  var satang;
  if (override !== null) {
    satang = override;
    meta.rateNote = 'กรอกยอดเอง';
  } else {
    if (!start) throw new Error('ห้อง ' + tn.room + ' ยังไม่มีเลขมิเตอร์' + name + 'ก่อนวันย้ายออกให้เริ่มนับ — พิมพ์ยอดค่า' + name + 'เอง');
    if (meta.units < 0) throw new Error('เลขมิเตอร์' + name + 'ตอนย้ายออก (' + after + ') น้อยกว่าเลขเริ่มนับ (' + start.value + ') — ตรวจเลข หรือพิมพ์ยอดค่า' + name + 'เอง');
    var ch = moveOutUtilCharge_(side, kind, tn.room, String(moveOutDate).slice(0, 7), meta.units);
    if (ch.satang === null) throw new Error(ch.reason + ' — พิมพ์ยอดค่า' + name + 'เอง');
    satang = ch.satang;
    meta.rateNote = ch.text;
  }
  var label = 'ค่า' + name + (meta.before !== null && after !== null ? ' (เลขมิเตอร์ ' + meta.before + ' → ' + after + (meta.units !== null ? ', ' + meta.units + ' หน่วย' : '') + ')' : '');
  return { line: satang > 0 ? { key: side, label: label, satang: satang } : null, meta: meta };
}

/**
 * คำนวณใบย้ายออกทั้งใบจากข้อมูลล่าสุด (ฟังก์ชันที่ 2f ย้ายห้องใช้ซ้ำ)
 * input = { mode, moveOutDate, meterElecAfter?, meterWaterAfter?, elecSatang?, waterSatang?, lines, forfeitSatang? }
 * → { mode, moveOutDate, lines, amount, meta }  (meta ยังไม่มี financeIds / refund)
 */
function moveOutCalc_(tn, input, rows, payRows, invRows, meterRows) {
  input = input || {};
  var mode = String(input.mode || 'normal').trim();
  if (MOVEOUT_MODES.indexOf(mode) < 0) throw new Error('ประเภทการย้ายออก: ต้องเป็น ย้ายออก หรือ ผู้เช่าหนี');
  var moveOutDate = cleanDate_(input.moveOutDate, 'วันที่ย้ายออก', true);
  var start = tenText_(tn.moveInDate || tn.contractStart);
  if (start && moveOutDate < start) throw new Error('วันที่ย้ายออก: ต้องไม่ก่อนวันที่เข้าพัก');
  var lines = [];
  var el = moveOutUtilLine_('elec', tn, input, moveOutDate, meterRows), wa = moveOutUtilLine_('water', tn, input, moveOutDate, meterRows);
  if (el.line) lines.push(el.line);
  if (wa.line) lines.push(wa.line);
  lines = lines.concat(moveOutCleanUserLines_(input.lines));
  if (!input.skipCarry) lines = lines.concat(transferCarryMoveOutLines_(tn));       // รายการยกยอดจากการย้ายห้องที่ยังรอ (เฟส 2f) เข้าใบย้ายออก
  if (lines.length > MOVEIN_LINES_MAX) throw new Error('รายการ: มีได้ไม่เกิน ' + MOVEIN_LINES_MAX + ' บรรทัด');
  var amount = 0;
  lines.forEach(function (l) { amount += l.satang; });
  if (amount < 0) throw new Error('รายการ: ยอดรวมติดลบไม่ได้ (ส่วนลดมากกว่ายอดรวม)');
  var forfeitInput = moveOutCleanSatangOpt_(input.forfeitSatang, 'ยอดที่ยึดเงินประกัน');
  var dep = moveOutDeposit_(tn, rows), ded = moveOutDeducted_(tn.id, payRows, invRows);
  var money = moveOutMoney_(dep.satang, ded.total, amount, mode, forfeitInput);
  var meta = {
    mode: mode, moveOutDate: moveOutDate, elec: el.meta, water: wa.meta,
    depositSatang: dep.satang, depositSource: dep.source, deductedRc: ded.list.map(function (d) { return { docNo: d.docNo, satang: d.satang }; }), deductedSatang: ded.total,
    availSatang: money.avail, fromDepositSatang: money.fromDeposit, extraDueSatang: money.extraDue, forfeitSatang: money.forfeit, refundSatang: money.refund,
    refund: null, financeIds: [], extraPaid: false,
    input: { meterElecAfter: input.meterElecAfter === undefined ? '' : input.meterElecAfter, meterWaterAfter: input.meterWaterAfter === undefined ? '' : input.meterWaterAfter,
             elecSatang: input.elecSatang === undefined ? '' : input.elecSatang, waterSatang: input.waterSatang === undefined ? '' : input.waterSatang, forfeitSatang: forfeitInput }
  };
  return { mode: mode, moveOutDate: moveOutDate, lines: lines, amount: amount, meta: meta };
}

/** คำนวณใหม่จากร่างที่เก็บไว้ (บรรทัดของผู้ใช้ + ข้อมูลนำเข้าใน meta.input) ด้วยข้อมูลล่าสุด */
function moveOutRecalc_(tn, row) {
  var meta = moveOutMeta_(row), inp = meta.input || {};
  var user = billInvParse_(row.lines, []).filter(function (l) { return l && l.key !== 'elec' && l.key !== 'water' && !/^carry_/.test(String(l.key)); });
  return moveOutCalc_(tn, {
    mode: meta.mode, moveOutDate: tn.status !== TENANCY_ACTIVE && tenIsDate_(tn.moveOutDate) ? String(tn.moveOutDate) : meta.moveOutDate, meterElecAfter: inp.meterElecAfter, meterWaterAfter: inp.meterWaterAfter,
    elecSatang: inp.elecSatang, waterSatang: inp.waterSatang, forfeitSatang: inp.forfeitSatang, lines: user
  }, moveOutRows_(), readRows_(SHEETS.BILL_PAYMENTS), readRows_(SHEETS.BILL_INVOICES), readRows_(SHEETS.BILL_METERS));
}

function moveOutView_(row) { return moveInView_(row, true, true); }

/* ------------------------------------------------------------------ */
/*  คำสั่ง                                                               */
/* ------------------------------------------------------------------ */

function moveOutTenancy_(tenancyId) {
  var tn = findRow_(SHEETS.TENANCIES, String(tenancyId || '').trim());
  if (!tn) throw new Error('ไม่พบการเข้าพักนี้');
  return tn;
}

/** p = { tenancyId, moveOutDate?, role } → ข้อมูลทั้งหมดสำหรับแท็บ "ย้ายออก" */
function moveOutGet_(p) {
  requireBillHost_();
  p = p || {};
  moveOutAdmin_(p.role);
  tenancyAutoEnd_();                                         // ถึงวันย้ายออกแล้วให้จบก่อนแสดง
  var tn = moveOutTenancy_(p.tenancyId);
  var today = todayIso_(), tenants = tenantMap_(), tenant = tenants[String(tn.tenantId)];
  var rows = moveOutRows_(), payRows = readRows_(SHEETS.BILL_PAYMENTS), invRows = readRows_(SHEETS.BILL_INVOICES), meterRows = readRows_(SHEETS.BILL_METERS);
  var dep = moveOutDeposit_(tn, rows), ded = moveOutDeducted_(tn.id, payRows, invRows);
  var party = tenancyParty_(tn, tenants);
  var open = billPayOpenInvoices_(tn.room, invRows, payRows, party).map(function (o) {
    return { id: o.inv.id, docNo: String(o.inv.docNo), month: String(o.inv.month), total: Math.round(billNum_(o.inv.total)), paid: o.paid, remaining: o.remaining, dueDate: String(o.inv.dueDate || '') };
  });
  var live = moveOutLiveRo_(tn.id, rows);
  var issued = live && live.status === 'ออกแล้ว' ? live : null;
  var endedFixed = tn.status !== TENANCY_ACTIVE && tenIsDate_(tn.moveOutDate);      // จบการเข้าพักแล้ว: วันย้ายออกล็อกตามการเข้าพัก
  var moveOut = endedFixed ? String(tn.moveOutDate) : p.moveOutDate ? cleanDate_(p.moveOutDate, 'วันที่ย้ายออก', true) : (live ? String(moveOutMeta_(live).moveOutDate || today) : (tenIsDate_(tn.moveOutDate) ? String(tn.moveOutDate) : today));
  var billRoom = readRows_(SHEETS.BILL_ROOMS).filter(function (r) { return String(r.room) === String(tn.room); })[0];
  var meters = {
    elec: moveOutMeterStartFrom_(meterRows, tn.room, 'ไฟ', moveOut),
    water: moveOutMeterStartFrom_(meterRows, tn.room, 'น้ำ', moveOut),
    hasWater: !!(billRoom && billRoom.waterMethod && billMethodUsesUnits_(billRoom.waterMethod))
  };
  var warnings = [];
  var mo = moveOut.slice(0, 7);
  var prevMo = billMonthAdd_(mo, -1);
  var lateRead = meterRows.some(function (m) { return String(m.room) === String(tn.room) && m.type === 'ประจำเดือน' && (String(m.month) === mo || String(m.month) === prevMo) && billMeterHasValue_(m.value) && tenIsDate_(String(m.readAt || '').slice(0, 10)) && String(m.readAt).slice(0, 10) > moveOut; });
  if (lateRead) warnings.push('มีเลขประจำเดือนหลังวันย้ายออกแล้ว — ใบแจ้งหนี้ของผู้เช่าคนนี้อาจรวมค่าไฟช่วงนี้ไปแล้ว ตรวจก่อนออกใบย้ายออก');
  if (!issued && tenancyDepositPending_(tn, today)) warnings.push('ผู้เช่าย้ายออกเมื่อ ' + tn.moveOutDate + ' แล้ว แต่ยังไม่สรุปเงินประกัน — ออกใบย้ายออกเพื่อหัก/คืนเงินประกัน');
  var prices = moveOutAssetPrices_();
  var cond = {};
  ['in', 'out'].forEach(function (ph) {
    var rec = roomCondFind_(tn.id, ph);
    var items = rec ? billInvParse_(rec.items, []) : [];
    cond[ph] = { saved: !!rec, updatedAt: rec ? String(rec.updatedAt || '') : '', items: Array.isArray(items) ? items : [] };
  });
  var damaged = cond.out.items.filter(function (it) { return it && (it.present === false || it.ok === false); }).map(function (it) {
    return { label: String(it.label), baht: prices[it.label] === undefined ? 0 : prices[it.label], missing: it.present === false };
  });
  var cs = tenancyContractStatus_(Object.assign({}, tn, { status: TENANCY_ACTIVE }), today, tenancyWarnDays_());
  return {
    tenancy: { id: tn.id, room: String(tn.room), status: tn.status, tenantName: tenant ? tenText_(tenant.name) : '', moveInDate: tenText_(tn.moveInDate), moveOutDate: tenText_(tn.moveOutDate), endReason: tenText_(tn.endReason), roId: tenText_(tn.roId) },
    contract: { contractStart: tenText_(tn.contractStart), contractEnd: tenText_(tn.contractEnd), contractMonths: tn.contractMonths === '' ? null : tn.contractMonths, status: cs === TENANCY_ST_EXPIRED ? TENANCY_ST_EXPIRED : (cs === TENANCY_ST_NOEND ? TENANCY_ST_NOEND : TENANCY_ST_OK) },
    deposit: { satang: dep.satang, source: dep.source, docNo: dep.docNo },
    deducted: ded, availSatang: Math.max(0, dep.satang - ded.total),
    openInvoices: open, creditSatang: Math.max(0, billPayCredit_(tn.room, invRows, payRows, '', party)),
    ro: live ? moveOutView_(live) : null, issued: !!issued,
    cancelledRo: rows.filter(function (r) { return r.kind === 'RO' && r.status === 'ยกเลิก' && String(r.tenancyId) === String(tn.id) && r.docNo; }).map(function (r) { return { docNo: String(r.docNo), cancelledAt: String(r.cancelledAt || ''), cancelReason: String(r.cancelReason || '') }; }),
    meters: meters, moveOutDate: moveOut, warnings: warnings,
    presets: moveOutPresetItems_(), assetPrices: prices, damagedAssets: damaged, roomCond: cond,
    modes: MOVEOUT_MODES.slice(), today: today
  };
}

/** p = { tenancyId, invoiceId, satang, by, role } — ออก RC ตัดบิลค้างด้วยเงินประกัน (ช่องทาง หักเงินประกัน) */
function moveOutDeduct_(p) {
  requireBillHost_();
  p = p || {};
  moveOutAdmin_(p.role);
  var tn = moveOutTenancy_(p.tenancyId);
  transferCheckNoMoveOut_(tn);
  var rows = moveOutRows_();
  var live = moveOutLiveRo_(tn.id, rows);
  if (live && live.status === 'ออกแล้ว') throw new Error('ออกใบย้ายออก ' + live.docNo + ' แล้ว — ยกเลิกใบย้ายออกก่อนจึงจะหักบิลจากเงินประกันเพิ่มได้');
  var satang = billPayCleanAmount_(p.satang);
  var payRows = readRows_(SHEETS.BILL_PAYMENTS), invRows = readRows_(SHEETS.BILL_INVOICES);
  var tenants = tenantMap_(), party = tenancyParty_(tn, tenants);
  var open = billPayOpenInvoices_(tn.room, invRows, payRows, party).filter(function (o) { return String(o.inv.id) === String(p.invoiceId); })[0];
  if (!open) throw new Error('ไม่พบบิลค้างชำระใบนี้ของผู้เช่าคนนี้');
  if (satang > open.remaining) throw new Error('หักเกินยอดค้างของบิล ' + open.inv.docNo + ' (ค้าง ' + billMoneyText_(open.remaining) + ' บาท)');
  var dep = moveOutDeposit_(tn, rows), ded = moveOutDeducted_(tn.id, payRows, invRows);
  var avail = Math.max(0, dep.satang - ded.total);
  if (satang > avail) throw new Error('หักเกินเงินประกันคงเหลือ (เงินประกัน ' + billMoneyText_(dep.satang) + ' บาท หักไปแล้ว ' + billMoneyText_(ded.total) + ' บาท คงเหลือ ' + billMoneyText_(avail) + ' บาท)');
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  var row = {
    id: uid_('BP'), status: 'รอตรวจ', docNo: '', room: String(tn.room), payer: party.name, payerTenancyId: String(tn.id), payDate: todayIso_(), amount: satang,
    channel: MOVEOUT_DEDUCT_CHANNEL, accountId: '', slipRef: '', slips: [], allocations: '[]', creditAdded: 0,
    replacesDocNo: '', financeId: '', note: p.note ? String(p.note) : 'หักจากเงินประกัน ห้อง ' + tn.room, confirmedBy: '', confirmedAt: '', cancelReason: '', cancelledBy: '', cancelledAt: '',
    history: '[]', updatedAt: nowIso
  };
  var done = billPayConfirmObj_(row, payRows, invRows, nowIso, by, 'หักจากเงินประกัน', { onlyInvId: open.inv.id, finChannel: MOVEOUT_DEDUCT_CHANNEL });
  var saved;
  try { saved = insertRow_(SHEETS.BILL_PAYMENTS, done.obj); } catch (e) {
    try { deleteFinance_(done.obj.financeId); } catch (e2) { console.error('moveOut deduct rollback -> ' + e2); }
    throw e;
  }
  billRcHwCommit_(done);
  try { logActivity_('หักบิลจากเงินประกัน', tn.room, done.docNo + ' · ' + satang); } catch (e3) { console.error('moveOut deduct log -> ' + e3); }
  return { payment: billPayView_(saved, true), availSatang: avail - satang };
}

/** p = { input: { tenancyId, mode, moveOutDate, meterElecAfter?, meterWaterAfter?, elecSatang?, waterSatang?, lines, forfeitSatang?, note?, expectUpdatedAt? }, by, role } */
function moveOutDraftSave_(p) {
  requireBillHost_();
  p = p || {};
  moveOutAdmin_(p.role);
  var input = p.input || {};
  var tn = moveOutTenancy_(input.tenancyId);
  transferCheckNoMoveOut_(tn);
  if (tn.status !== TENANCY_ACTIVE) {                       // จบการเข้าพักแล้ว (ถึงวันย้ายออก/จบด้วย tenancy.end) แต่ยังไม่มีใบ → ออกใบได้ · วันย้ายออกล็อกตามการเข้าพัก
    if (!tenIsDate_(tn.moveOutDate)) throw new Error('การเข้าพักนี้จบไปแล้วแต่ไม่มีวันย้ายออก — ออกใบย้ายออกไม่ได้');
    if (input.moveOutDate !== undefined && input.moveOutDate !== null && String(input.moveOutDate) !== '' && String(input.moveOutDate).slice(0, 10) !== String(tn.moveOutDate)) throw new Error('จบการเข้าพักแล้ว — วันย้ายออกคือ ' + tn.moveOutDate + ' แก้ไม่ได้');
    input = Object.assign({}, input, { moveOutDate: String(tn.moveOutDate) });
  }
  var rows = moveOutRows_();
  var row = moveOutLiveRo_(tn.id, rows);
  if (row && row.status === 'ออกแล้ว') throw new Error('ออกใบย้ายออก ' + row.docNo + ' แล้ว — ยกเลิกใบนั้นก่อนจึงจะแก้ได้');
  if (row && input.expectUpdatedAt !== undefined && input.expectUpdatedAt !== null && String(input.expectUpdatedAt) !== '') moveInCheckFresh_(row, input.expectUpdatedAt);
  var calc = moveOutCalc_(tn, input, rows, readRows_(SHEETS.BILL_PAYMENTS), readRows_(SHEETS.BILL_INVOICES), readRows_(SHEETS.BILL_METERS));
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  var t = findRow_(SHEETS.TENANTS, tn.tenantId);
  var obj = {
    id: row ? row.id : uid_('MI'), kind: 'RO', bookingId: '', status: 'รอชำระ', docNo: '', tenancyId: String(tn.id), room: String(tn.room), payer: t ? String(t.name || '') : '',
    payDate: '', lines: JSON.stringify(calc.lines), amountSatang: calc.amount, forMonth: '', channel: '', accountId: '', slips: [], financeId: '', replacesDocNo: '',
    note: billCleanText_(input.note, 'หมายเหตุ', BILL_INV_NOTE_MAX, false), confirmedBy: '', confirmedAt: '', cancelReason: '', cancelledBy: '', cancelledAt: '',
    createdAt: row ? row.createdAt : nowIso, createdBy: row ? row.createdBy : by, updatedAt: nowIso, meta: JSON.stringify(calc.meta)
  };
  var saved;
  if (row) {
    obj.history = moveInPush_(row, { at: nowIso, by: by, action: 'แก้ร่าง', amount: calc.amount });
    saved = updateRow_(SHEETS.MOVEIN_RECEIPTS, row._row, Object.assign({}, row, obj));
    logActivity_('แก้ร่างใบ RO', obj.room, obj.id);
  } else {
    obj.history = moveInPush_(null, { at: nowIso, by: by, action: 'สร้างร่าง', amount: calc.amount });
    saved = insertRow_(SHEETS.MOVEIN_RECEIPTS, obj);
    logActivity_('สร้างร่างใบ RO', obj.room, obj.id);
  }
  return { receipt: moveOutView_(saved) };
}

/** เขียนแถวรายรับของใบย้ายออก → รหัสที่เขียน (ล้มกลางทาง = ลบที่เขียนแล้วโยน error) */
function moveOutWriteFinance_(docNo, room, payDate, calc, extraChannel) {
  var ids = [];
  var add = function (amountSatang, channel, note) {
    ids.push(saveFinance_({ date: payDate, flow: 'รายรับ', kind: 'รายรับอื่น ๆ', amount: amountSatang / 100, channel: channel, note: note }).id);
  };
  try {
    var m = calc.meta;
    if (m.fromDepositSatang > 0) add(m.fromDepositSatang, MOVEOUT_DEDUCT_CHANNEL, docNo + ' ห้อง ' + room + ' (หักจากเงินประกัน)');
    if (m.extraDueSatang > 0 && extraChannel) add(m.extraDueSatang, extraChannel, docNo + ' ห้อง ' + room + ' (ส่วนที่เกินเงินประกัน)');
    if (m.forfeitSatang > 0) add(m.forfeitSatang, MOVEOUT_DEDUCT_CHANNEL, 'ยึดเงินประกัน ' + docNo + ' ห้อง ' + room);
  } catch (e) {
    moveOutDeleteFinance_(ids);
    throw e;
  }
  return ids;
}

function moveOutDeleteFinance_(ids) {
  ids.forEach(function (id) { try { if (findRow_(SHEETS.FINANCE, id)) deleteFinance_(id); } catch (e) { console.error('moveOut finance rollback -> ' + e); } });
}

/** ขั้น 3: เขียนเลขมิเตอร์ "ย้ายออก" ลงตารางมิเตอร์ (ทำใน 2e ขั้นที่ 3 พร้อมแก้ billMeterUnits_) */
function moveOutMeterRowsSave_(tn, calc, by, role) {
  var m = calc.meta, ids = [], month = String(m.moveOutDate).slice(0, 7), nowIso = new Date().toISOString();
  var room = findRow_(SHEETS.ROOMS, tn.room, 'room');
  var all = readRows_(SHEETS.BILL_METERS);
  var made = [];
  try {
    [['ไฟ', m.elec], ['น้ำ', m.water]].forEach(function (k) {
      var meta = k[1];
      if (!meta || meta.after === null || meta.after === undefined || meta.noMeterRow) return;
      if (moveOutMeterSwapped_(all, tn.room, k[0], month)) throw new Error('ห้อง ' + tn.room + ' เปลี่ยนมิเตอร์ในเดือนที่ย้ายออก — บันทึกเลขมิเตอร์ตอนย้ายออกอัตโนมัติไม่ได้');
      var row = { id: uid_('MTR'), room: String(tn.room), kind: k[0], month: month, type: 'ย้ายออก', value: meta.after, rolloverAt: '', readAt: String(m.moveOutDate), status: room ? String(room.status || '') : '', photo: '', note: String(tn.id), history: '', updatedBy: String(by || ''), updatedAt: nowIso };
      // เลขตอนย้ายออกต้องไม่ทำให้เลขประจำเดือนที่จดไว้แล้วติดลบ
      var pts = all.filter(function (r) { return String(r.room) === String(tn.room) && r.kind === k[0]; }).concat([row]);
      pts.forEach(function (q) {
        if (q.type !== 'ประจำเดือน' || !billMeterHasValue_(q.value) || String(q.month) < month) return;
        if (billMeterUnits_(pts, String(q.month)).negative) throw new Error('เลขมิเตอร์' + k[0] + 'ตอนย้ายออก (' + meta.after + ') ทำให้เลขประจำเดือน ' + billMonthThai_(String(q.month)) + ' ติดลบ — ตรวจเลขที่กรอก');
      });
      var saved = insertRow_(SHEETS.BILL_METERS, row);
      made.push(saved); ids.push(String(saved.id));
    });
  } catch (e) {
    made.slice().sort(function (a, b) { return b._row - a._row; }).forEach(function (r) { try { deleteRow_(SHEETS.BILL_METERS, r._row, r); } catch (e2) { console.error('moveOut meter rollback -> ' + e2); } });
    throw e;
  }
  return ids;
}
/** ลบเลข "ย้ายออก" ของการเข้าพักนี้ (ผูกด้วยหมายเหตุ = tenancyId) → จำนวนที่ลบ */
function moveOutMeterRowsDelete_(tn, meta) {
  var n = 0;
  readRows_(SHEETS.BILL_METERS).filter(function (r) { return r.type === 'ย้ายออก' && String(r.room) === String(tn.room) && String(r.note) === String(tn.id); })
    .sort(function (a, b) { return b._row - a._row; }).forEach(function (r) { deleteRow_(SHEETS.BILL_METERS, r._row, r); n++; });
  return n;
}

/** p = { id, channel?, accountId?, payDate, slips?, note?, by, role } — ออกเลข RO · ลงรายรับ · บันทึกวันย้ายออก (ถึงวันแล้วจบการเข้าพักทันที) */
function moveOutConfirm_(p) {
  requireBillHost_();
  p = p || {};
  moveOutAdmin_(p.role);
  var row = findRow_(SHEETS.MOVEIN_RECEIPTS, p.id);
  if (!row || row.kind !== 'RO') throw new Error('ไม่พบใบย้ายออกนี้');
  if (row.status !== 'รอชำระ') throw new Error('ยืนยันได้เฉพาะร่าง "รอชำระ" (ใบนี้' + row.status + 'แล้ว)');
  var tn = findRow_(SHEETS.TENANCIES, row.tenancyId);
  if (!tn) throw new Error('ไม่พบการเข้าพักของใบนี้');
  transferCheckNoMoveOut_(tn);
  var wasEnded = tn.status !== TENANCY_ACTIVE;               // จบการเข้าพักไปก่อนออกใบ (ถึงวันย้ายออกแล้ว) → ไม่จบซ้ำ แค่ผูกใบ
  if (wasEnded && !tenIsDate_(tn.moveOutDate)) throw new Error('การเข้าพักนี้จบไปแล้วแต่ไม่มีวันย้ายออก — ยืนยันใบย้ายออกไม่ได้');
  var rows = moveOutRows_();
  var other = rows.filter(function (r) { return r.kind === 'RO' && r.id !== row.id && String(r.tenancyId) === String(tn.id) && r.status === 'ออกแล้ว'; })[0];
  if (other) throw new Error('การเข้าพักนี้มีใบย้ายออก ' + other.docNo + ' อยู่แล้ว');
  var calc = moveOutRecalc_(tn, row), m = calc.meta;
  if (m.moveOutDate > todayIso_()) throw new Error('ออกใบย้ายออกได้ตั้งแต่วันย้ายออก (' + m.moveOutDate + ') — ตั้งวันย้ายออกล่วงหน้าด้วยปุ่มแจ้งย้ายออก');
  var payDate = cleanDate_(p.payDate !== undefined && p.payDate !== null && p.payDate !== '' ? p.payDate : todayIso_(), 'วันที่ออกใบ', true);
  if (payDate > todayIso_()) throw new Error('วันที่ออกใบ: เป็นวันในอนาคตไม่ได้');
  var channel = String(p.channel === undefined || p.channel === null ? '' : p.channel).trim();
  var needPay = m.extraDueSatang > 0 && (m.mode === 'normal' || channel !== '');
  if (needPay && BILL_PAY_CHANNELS.indexOf(channel) < 0) throw new Error('ช่องทางรับเงิน: ต้องเป็น เงินสด หรือ โอน');
  if (m.extraDueSatang > 0 && m.mode === 'normal' && !channel) throw new Error('มียอดเรียกเก็บเพิ่ม ' + billMoneyText_(m.extraDueSatang) + ' บาท — เลือกช่องทางรับเงิน (เงินสด/โอน)');
  var accountId = needPay ? billPayCheckAccount_(channel, p.accountId) : '';
  if (!needPay) channel = '';
  var slips = (p.slips !== undefined && p.slips !== null) ? billPayCleanSlips_(p.slips) : [];
  var note = (p.note !== undefined && p.note !== null) ? billCleanText_(p.note, 'หมายเหตุ', BILL_INV_NOTE_MAX, false) : String(row.note || '');
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  var month = payDate.slice(0, 7);
  var docNo = billDocNextNo_('RO', month, rows);                    // ยังไม่ขยับ high-water — ขยับหลังเขียนแถวสำเร็จ
  var finIds = moveOutWriteFinance_(docNo, row.room, payDate, calc, needPay ? (channel === 'เงินสด' ? 'เงินสด' : 'โอน QR') : '');
  m.financeIds = finIds;
  m.extraPaid = needPay;
  if (wasEnded) m.tenancyEndedBefore = true;
  var meterIds = [];
  var saved;
  try {
    meterIds = moveOutMeterRowsSave_(tn, calc, by, p.role);
    saved = updateRow_(SHEETS.MOVEIN_RECEIPTS, row._row, Object.assign({}, row, {
      status: 'ออกแล้ว', docNo: docNo, payDate: payDate, lines: JSON.stringify(calc.lines), amountSatang: calc.amount, channel: channel, accountId: accountId, slips: slips, note: note,
      confirmedBy: by, confirmedAt: nowIso, updatedAt: nowIso, meta: JSON.stringify(m),
      history: moveInPush_(row, { at: nowIso, by: by, action: 'ยืนยันใบย้ายออก', docNo: docNo, amount: calc.amount })
    }));
  } catch (e) {
    moveOutDeleteFinance_(finIds);
    try { moveOutMeterRowsDelete_(tn, m); } catch (e1) { console.error('moveOut meter rollback -> ' + e1); }
    throw e;
  }
  var reason = MOVEOUT_REASONS[m.mode];
  try {
    if (wasEnded) updateRow_(SHEETS.TENANCIES, tn._row, Object.assign({}, tn, {
      roId: String(row.id), endReason: tenText_(tn.endReason) || reason, updatedAt: nowIso, updatedBy: by,
      history: tenPush_(tn, { at: nowIso, by: by, action: 'ออกใบย้ายออก ' + docNo, moveOutDate: tn.moveOutDate })
    }));
    else tenancyEndApply_(tn, m.moveOutDate, reason, by, { roId: String(row.id) });
  } catch (e2) {                                                    // จบการเข้าพักไม่สำเร็จ → คืนใบเป็นร่าง ลบรายรับ (เลข RO ยังไม่ถูกใช้: high-water ขยับแล้วเลขข้ามได้ ไม่ซ้ำ)
    try { updateRow_(SHEETS.MOVEIN_RECEIPTS, saved._row, row); } catch (e3) { console.error('moveOut restore -> ' + e3); }
    try { updateRow_(SHEETS.TENANCIES, tn._row, tn); tenancySyncRoomRow_(tn.room); } catch (e6) { console.error('moveOut tenancy restore -> ' + e6); }
    moveOutDeleteFinance_(finIds);
    try { moveOutMeterRowsDelete_(tn, m); } catch (e4) { console.error('moveOut meter rollback -> ' + e4); }
    throw e2;
  }
  try { transferCarryMarkUsed_(calc.lines, String(row.id), by); } catch (eC) { console.error('moveOut carry mark -> ' + eC); }      // รายการยกยอดในใบนี้ = ใช้แล้ว
  billDocHwCommit_('RO', { docNo: docNo, month: month });            // ขยับ high-water หลังทุกขั้นสำเร็จ
  try { logActivity_('ยืนยันใบ RO', row.room, docNo + ' · ' + calc.amount); } catch (e5) { console.error('moveOut log -> ' + e5); }
  return { receipt: moveOutView_(saved), ended: true, meterIds: meterIds };
}

/** p = { id, reason, by, role } — ยกเลิกใบ RO (เลขคงอยู่) · คืนการเข้าพักเป็นใช้งาน · ลบรายรับของใบ */
function moveOutCancel_(p) {
  requireBillHost_();
  p = p || {};
  moveOutAdmin_(p.role);
  var row = findRow_(SHEETS.MOVEIN_RECEIPTS, p.id);
  if (!row || row.kind !== 'RO') throw new Error('ไม่พบใบย้ายออกนี้');
  if (row.status === 'ยกเลิก') throw new Error('ใบนี้ยกเลิกไปแล้ว');
  var issued = row.status === 'ออกแล้ว';
  var reason = billCleanText_(p.reason, 'เหตุผลที่ยกเลิก', 200, issued);
  if (issued && reason.length < 3) throw new Error('เหตุผลที่ยกเลิก: ต้องยาวอย่างน้อย 3 ตัวอักษร');
  if (!reason) reason = 'ยกเลิกร่าง';
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  var meta = moveOutMeta_(row), tn = findRow_(SHEETS.TENANCIES, row.tenancyId);
  var reopen = false;
  if (issued) {
    if (meta.refund) throw new Error('บันทึกการคืนเงินประกันของใบนี้ไว้แล้ว — ล้างการบันทึกคืนเงินก่อนจึงจะยกเลิกใบได้');
    if (tn && String(tn.roId) === String(row.id) && tn.status === TENANCY_ENDED && meta.tenancyEndedBefore !== true) {
      var clash = readRows_(SHEETS.TENANCIES).filter(function (t) { return String(t.room) === String(tn.room) && t.status === TENANCY_ACTIVE && t.id !== tn.id; })[0];
      if (clash) throw new Error('ยกเลิกไม่ได้: ห้อง ' + tn.room + ' มีผู้เช่าคนใหม่เข้าพักแล้ว — จะเปิดการเข้าพักเดิมกลับมาไม่ได้');
      reopen = true;
    }
  }
  var finRows = [];
  moveOutFinanceIds_(row).forEach(function (id) { var f = findRow_(SHEETS.FINANCE, id); if (f) finRows.push(f); });
  var deletedFin = [];
  var restoreFin = function () {
    deletedFin.forEach(function (f) { var back = Object.assign({}, f); delete back._row; try { insertRow_(SHEETS.FINANCE, back); } catch (e2) { console.error('moveOut cancel finance restore -> ' + e2); } });
  };
  try {                                                             // ลบรายรับก่อน — พลาดกลางทาง = ใส่แถวที่ลบไปแล้วคืน · ไม่แตะใบ
    finRows.forEach(function (f) { deleteFinance_(f.id); deletedFin.push(f); });
  } catch (eF) { restoreFin(); throw eF; }
  var saved;
  try {
    saved = updateRow_(SHEETS.MOVEIN_RECEIPTS, row._row, Object.assign({}, row, {
      status: 'ยกเลิก', cancelReason: reason, cancelledBy: by, cancelledAt: nowIso, updatedAt: nowIso,
      meta: JSON.stringify(Object.assign({}, moveOutMeta_(row), { cancelledFinanceIds: moveOutFinanceIds_(row), financeIds: [] })),
      history: moveInPush_(row, { at: nowIso, by: by, action: 'ยกเลิกใบย้ายออก', docNo: row.docNo, reason: reason })
    }));
  } catch (e) { restoreFin(); throw e; }
  if (issued) {
    try { moveOutMeterRowsDelete_(tn, meta); } catch (e3) { console.error('moveOut cancel meter delete -> ' + e3); }
    if (tn && String(tn.roId) === String(row.id)) {
      try {
        updateRow_(SHEETS.TENANCIES, tn._row, Object.assign({}, tn, {
          status: reopen ? TENANCY_ACTIVE : tn.status, moveOutDate: meta.tenancyEndedBefore === true ? tn.moveOutDate : '', endReason: meta.tenancyEndedBefore === true ? tn.endReason : '', roId: '', updatedAt: nowIso, updatedBy: by,
          history: tenPush_(tn, { at: nowIso, by: by, action: reopen ? 'ยกเลิกใบย้ายออก ' + row.docNo + ' — เปิดการเข้าพักกลับมา' : 'ยกเลิกใบย้ายออก ' + row.docNo + ' — ล้างวันย้ายออกล่วงหน้า', reason: reason })
        }));
        if (reopen) tenancySyncRoomRow_(tn.room);
      } catch (e4) {
        try { updateRow_(SHEETS.MOVEIN_RECEIPTS, saved._row, row); } catch (e5) { console.error('moveOut cancel restore -> ' + e5); }
        try { updateRow_(SHEETS.TENANCIES, tn._row, tn); tenancySyncRoomRow_(tn.room); } catch (e7) { console.error('moveOut cancel tenancy restore -> ' + e7); }
        restoreFin();
        throw e4;
      }
    }
  }
  if (issued) { try { transferCarryRelease_(String(row.id), by); } catch (eC) { console.error('moveOut carry release -> ' + eC); } }       // รายการยกยอดกลับเป็นรอ
  try { logActivity_('ยกเลิกใบ RO', row.room, (row.docNo || row.id) + ' · ' + reason); } catch (e6) { console.error('moveOut log -> ' + e6); }
  return { receipt: moveOutView_(saved), reopened: reopen };
}

/** p = { id, date, channel, note, clear?, by, role } — บันทึกว่าคืนเงินประกันให้ผู้เช่าแล้ว (ไม่ลง Finance) · clear = ล้างการบันทึก */
function moveOutRefund_(p) {
  requireBillHost_();
  p = p || {};
  moveOutAdmin_(p.role);
  var row = findRow_(SHEETS.MOVEIN_RECEIPTS, p.id);
  if (!row || row.kind !== 'RO') throw new Error('ไม่พบใบย้ายออกนี้');
  if (row.status !== 'ออกแล้ว') throw new Error('บันทึกการคืนเงินได้เฉพาะใบย้ายออกที่ออกแล้ว');
  var meta = moveOutMeta_(row);
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  if (p.clear === true || p.clear === 'true') {
    if (!meta.refund) throw new Error('ยังไม่มีการบันทึกคืนเงินให้ล้าง');
    meta.refund = null;
  } else {
    if (!(Math.round(billNum_(meta.refundSatang)) > 0)) throw new Error('ใบนี้ไม่มียอดเงินประกันที่ต้องคืนผู้เช่า');
    var date = cleanDate_(p.date, 'วันที่คืนเงิน', true);
    if (date > todayIso_()) throw new Error('วันที่คืนเงิน: เป็นวันในอนาคตไม่ได้');
    var channel = String(p.channel === undefined || p.channel === null ? '' : p.channel).trim();
    if (BILL_PAY_CHANNELS.indexOf(channel) < 0) throw new Error('ช่องทางคืนเงิน: ต้องเป็น เงินสด หรือ โอน');
    meta.refund = { date: date, channel: channel, note: billCleanText_(p.note, 'หมายเหตุ', 200, false), by: by, at: nowIso };
  }
  var saved = updateRow_(SHEETS.MOVEIN_RECEIPTS, row._row, Object.assign({}, row, {
    meta: JSON.stringify(meta), updatedAt: nowIso,
    history: moveInPush_(row, { at: nowIso, by: by, action: meta.refund ? 'บันทึกคืนเงินประกัน' : 'ล้างการบันทึกคืนเงินประกัน', docNo: row.docNo })
  }));
  try { logActivity_(meta.refund ? 'บันทึกคืนเงินประกัน' : 'ล้างบันทึกคืนเงินประกัน', row.room, row.docNo); } catch (e) { console.error('moveOut log -> ' + e); }
  return { receipt: moveOutView_(saved) };
}


/* ══════════════════════════════════════════════════════════════
   Transfer.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * Transfer.gs — ย้ายห้อง (เฟส 2f) · ผู้เช่าคนเดิมย้ายจากห้องหนึ่งไปอีกห้อง
 * ตาราง RoomTransfers (การย้าย) + BillCarryLines (รายการยกยอดไปบิลถัดไปของการเข้าพักใหม่) อยู่บน Cloudflare อย่างเดียว (ไม่ซิงก์ · เข้าไฟล์สำรอง · ไม่มีข้อมูลส่วนบุคคล)
 * ผู้ดูแลเท่านั้น (transfer.* อยู่ใน ADMIN_ONLY_ACTIONS และตรวจซ้ำที่นี่) · เงินเป็นสตางค์จำนวนเต็มตลอด · ไม่ออกใบ RO · เลขเอกสารใหม่มีแค่ RD (เงินประกันส่วนต่าง)
 *
 * หลักการ
 *  - ห้องเดิม: เลขมิเตอร์ตอนย้าย (ชนิด "ย้ายออก" ใช้ moveOutMeterRowsSave_ ของ 2e) · ค่าไฟ/น้ำ/ทำความสะอาด/ทรัพย์สินเสียหายคิดด้วย moveOutCalc_ แล้ว "ยกยอด" เป็นรายการใน BillCarryLines
 *    ของการเข้าพักใหม่ → ไปรวมในใบแจ้งหนี้ใบแรกของห้องใหม่ (ขั้นดึงเข้าบิลอยู่ใน BillInvoices.gs) · "ใช้แล้ว" คำนวณจากบิลที่อ้าง carryId ไม่เก็บซ้ำ
 *  - การเข้าพักใหม่ = ผู้เช่าคนเดิม (tenantId เดิม) ห้องใหม่ วันเข้าพัก = วันย้าย · movedFromTenancyId / การเข้าพักเดิมจบด้วยเหตุผล "ย้ายห้อง" + movedToTenancyId
 *  - เงินประกัน: ยอดคงเหลือของห้องเดิมตามไปห้องใหม่ (เก็บค่าที่ตามไปใน RoomTransfers.meta.deposit.heldSatang) · ส่วนต่าง: เก็บเพิ่ม (RD) / คืน (บันทึกคืน) / ลดในบิลถัดไป (ยกยอดติดลบ) / ไม่ปรับ
 *  - ทำรายการเดียวกันทั้งชุด (ยืนยัน) · พังกลางทาง = ย้อนทุกขั้นที่ทำไปแล้ว (stack ของ undo)
 */

var TRANSFER_REASON = 'ย้ายห้อง';
var TRANSFER_KEY_RE = /^(move_elec|move_water|move_clean|move_aircon|move_damage:.{1,40}|manual)$/;
var TRANSFER_HISTORY_MAX = 30;
var TRANSFER_LABEL_MAX = 80;
var TRANSFER_DEPOSIT_MODES_UP = ['rd', 'none'];
var TRANSFER_DEPOSIT_MODES_DOWN = ['refund', 'carry', 'none'];

function transferAdmin_(role) {
  if (role !== ROLE.ADMIN) throw new Error('เฉพาะผู้ดูแลเท่านั้นที่ทำรายการย้ายห้องได้');
}

/* ------------------------------------------------------------------ */
/*  อ่านข้อมูล / ตัวช่วย                                                   */
/* ------------------------------------------------------------------ */

function transferRows_() {
  return hostSheets_().indexOf(SHEETS.ROOM_TRANSFERS) >= 0 ? readRows_(SHEETS.ROOM_TRANSFERS) : [];
}

function transferCarryRows_() {
  return hostSheets_().indexOf(SHEETS.BILL_CARRY_LINES) >= 0 ? readRows_(SHEETS.BILL_CARRY_LINES) : [];
}

function transferMeta_(row) {
  var m = billInvParse_(row ? row.meta : '', {});
  return m && typeof m === 'object' && !Array.isArray(m) ? m : {};
}

function transferPush_(row, entry) {
  var hist = billInvParse_(row ? row.history : '', []);
  if (!Array.isArray(hist)) hist = [];
  hist.push(entry);
  return JSON.stringify(hist.length > TRANSFER_HISTORY_MAX ? hist.slice(hist.length - TRANSFER_HISTORY_MAX) : hist);
}

function transferDateText_(iso) {
  var p = tenParse_(iso);
  return p ? billInvPad_(p.d) + '/' + billInvPad_(p.m) + '/' + p.y : String(iso || '');
}

/** การย้ายห้องที่ "กำหนดไว้" ของการเข้าพักนี้ · ไม่มี = null */
function transferScheduledFor_(tenancyId, rows) {
  return (rows || transferRows_()).filter(function (r) { return r.status === 'กำหนดไว้' && String(r.fromTenancyId) === String(tenancyId); })[0] || null;
}

/** การย้ายห้องที่ "กำหนดไว้" และกันห้องนี้ไว้ (ยกเว้นรายการ exceptId) · ไม่มี = null */
function transferReserved_(room, exceptId, rows) {
  return (rows || transferRows_()).filter(function (r) { return r.status === 'กำหนดไว้' && String(r.toRoom) === String(room) && String(r.id) !== String(exceptId || ''); })[0] || null;
}

/** ห้องถูกกันไว้ย้ายห้อง → error (ใช้ใน booking.save / เข้าพักใหม่ / ย้ายห้องรายการอื่น) */
function transferCheckRoomFree_(room, exceptId) {
  var r = transferReserved_(room, exceptId);
  if (r) throw new Error('ห้อง ' + room + ' ถูกกันไว้สำหรับย้ายห้อง (ย้ายเข้าวันที่ ' + transferDateText_(r.moveDate) + ') — ยกเลิกการย้ายห้องนั้นก่อน');
}

/** การเข้าพักนี้เกี่ยวข้องกับการย้ายห้องที่ยังไม่ยกเลิกไหม (ต้นทาง/ปลายทาง) */
function transferTenancyLinked_(tenancyId) {
  var id = String(tenancyId);
  return transferRows_().some(function (r) { return r.status !== 'ยกเลิก' && (String(r.fromTenancyId) === id || String(r.toTenancyId) === id); });
}

/** ย้ายออก/หักเงินประกัน/ออกใบ RO ของการเข้าพักที่ย้ายห้องไปแล้วหรือมีการย้ายห้องรออยู่ไม่ได้ */
function transferCheckNoMoveOut_(tn) {
  if (!tn) return;
  if (String(tn.movedToTenancyId || '')) throw new Error('การเข้าพักนี้ย้ายห้องไปแล้ว — ไม่ออกใบย้ายออก (ทำเรื่องเงินประกันที่การเข้าพักห้องใหม่)');
  if (transferScheduledFor_(tn.id)) throw new Error('มีการย้ายห้องที่กำหนดไว้ — ยกเลิกการย้ายห้องก่อนจึงจะทำเรื่องย้ายออกได้');
}

/** การย้ายห้องที่เสร็จแล้วที่สร้างการเข้าพักนี้ · ไม่มี = null */
function transferDoneInto_(tenancyId, rows) {
  return (rows || transferRows_()).filter(function (r) { return r.status === 'เสร็จ' && String(r.toTenancyId) === String(tenancyId); })[0] || null;
}

/** เงินประกันที่ตามมาจากห้องเดิม (สตางค์) ของการเข้าพักที่ย้ายห้องมา · ไม่ใช่การย้ายห้อง = 0 */
function transferInheritedSatang_(tn) {
  if (!tn || !String(tn.movedFromTenancyId || '')) return 0;
  var row = transferDoneInto_(tn.id);
  if (!row) return 0;
  var dep = transferMeta_(row).deposit;
  if (!dep) return 0;
  // เงินประกันที่ตามมา = ฐาน (ยอดคงเหลือของห้องเดิมหลังคืนเงินแล้ว) · ส่วนต่างที่ "ลดในบิลถัดไป" ลดเมื่อหักบิลจริง (RC หักเงินประกัน) ไม่ลดล่วงหน้า
  var base = dep.baseSatang === undefined || dep.baseSatang === null ? Math.round(billNum_(dep.heldSatang)) : Math.round(billNum_(dep.baseSatang));
  return Math.max(0, base);
}

function transferView_(row) {
  var o = {};
  Object.keys(row).forEach(function (k) { if (k !== '_row') o[k] = row[k]; });
  o.meta = transferMeta_(row);
  o.history = billInvParse_(row.history, []);
  o.offsetPending = row.status === 'เสร็จ' ? transferOffsetPending_(row) : 0;
  o.offsetPayments = row.status === 'เสร็จ' ? transferOffsetPayments_(row).map(function (r) { return { id: String(r.id), docNo: String(r.docNo), satang: Math.round(billNum_(r.amount)), date: String(r.payDate).slice(0, 10) }; }) : [];
  return o;
}

/* ------------------------------------------------------------------ */
/*  รายการยกยอด (BillCarryLines)                                          */
/* ------------------------------------------------------------------ */

/** บิล (ร่าง/ออกแล้ว ไม่ยกเลิก) ที่อ้างรายการยกยอดแต่ละรายการ (line.carryId) → { carryId: {invoiceId, docNo, status} } · ไม่มีรายการยกยอด = {} */
function transferCarryUsedMap_(excludeInvId) {
  var carry = transferCarryRows_(), map = {};
  if (!carry.length) return map;
  var ids = {}, tids = {};
  carry.forEach(function (c) { ids[String(c.id)] = true; tids[String(c.tenancyId)] = true; });
  readRows_(SHEETS.BILL_INVOICES).forEach(function (inv) {
    if (inv.status === 'ยกเลิก' || String(inv.id) === String(excludeInvId || '') || String(inv.lines).indexOf('carryId') < 0) return;
    var lines = billInvParse_(inv.lines, []);
    if (!Array.isArray(lines)) return;
    lines.forEach(function (l) { if (l && l.carryId && ids[String(l.carryId)]) map[String(l.carryId)] = { invoiceId: String(inv.id), docNo: String(inv.docNo || ''), status: String(inv.status) }; });
  });
  return map;
}

function transferCarryView_(c, used) {
  var u = used ? used[String(c.id)] : null;
  return { id: String(c.id), tenancyId: String(c.tenancyId), transferId: String(c.transferId || ''), key: String(c.key), label: String(c.label), amountSatang: Math.round(billNum_(c.amountSatang)),
    status: String(c.status), note: String(c.note || ''), used: !!(u && u.status === 'ออกแล้ว'), inInvoice: u || null, updatedAt: String(c.updatedAt || '') };
}

/** รายการยกยอดที่รอ (ยังไม่ถูกบิลอ้าง) ของการเข้าพัก — ให้ขั้นร่างบิลดึงเข้าบิล */
function transferCarryPending_(tenancyId, excludeInvId) {
  var used = transferCarryUsedMap_(excludeInvId);
  return transferCarryRows_().filter(function (c) { return String(c.tenancyId) === String(tenancyId) && c.status === 'รอ' && !used[String(c.id)]; });
}

function transferCleanCarryKey_(key) {
  var k = String(key === undefined || key === null ? '' : key).trim();
  if (!TRANSFER_KEY_RE.test(k)) throw new Error('ชนิดรายการยกยอด: ไม่ถูกต้อง');
  return k;
}

function transferCleanCarrySatang_(key, v) {
  var n = moveInCleanSatang_(v, 'ยอดรายการยกยอด');             // ติดลบได้ ห้าม 0 · เกินเพดานไม่ได้
  if (n < 0 && key !== 'manual') throw new Error('ยอดรายการยกยอดชนิดนี้ต้องเป็นจำนวนบวก');
  return n;
}

/** calc ของใบย้ายออก (moveOutCalc_) → รายการยกยอด [{key,label,amountSatang}] */
function transferCarryFromCalc_(calc) {
  var out = [];
  calc.lines.forEach(function (l) {
    var sat = Math.round(billNum_(l.satang));
    if (!sat) return;
    var key = String(l.key), ck;
    if (key === 'elec') ck = 'move_elec';
    else if (key === 'water') ck = 'move_water';
    else if (/^clean_/.test(key)) ck = 'move_clean';
    else if (/^asset_/.test(key)) ck = 'move_damage:' + String(l.label).replace(/\s+/g, ' ').slice(0, 40);
    else ck = 'manual';
    out.push({ key: ck, label: String(l.label).slice(0, TRANSFER_LABEL_MAX), amountSatang: sat });
  });
  return out;
}

/* ------------------------------------------------------------------ */
/*  ห้องปลายทาง                                                           */
/* ------------------------------------------------------------------ */

function transferRoomList_() {
  var floorOf = {}, list = [];
  FLOORS.forEach(function (f) { f.rooms.forEach(function (r) { floorOf[r] = f.floor; list.push(r); }); });
  readRows_(SHEETS.ROOMS).forEach(function (r) { var k = String(r.room); if (list.indexOf(k) < 0) { list.push(k); floorOf[k] = r.floor || ''; } });
  list.sort(function (a, b) { return String(a).localeCompare(String(b), 'th', { numeric: true }); });
  return { list: list, floorOf: floorOf };
}

/**
 * ห้องทั้งหมด + เลือกได้ไหมในวันย้าย moveDate · ป้ายตามสเปก: ว่าง · ว่างวันที่ dd/mm/yyyy · มีผู้เช่า · มีการจอง · กันไว้ย้ายห้อง
 * เลือกได้ = ว่างในวันย้าย (ว่างอยู่แล้ว หรือผู้เช่าปัจจุบันออกก่อน/ในวันย้าย) และไม่มีการจอง "จอง" และไม่มีการย้ายห้องอื่นกันไว้
 * fromTn = การเข้าพักต้นทาง (ห้องเดิมไม่อยู่ในรายการ) · exceptId = รหัสการย้ายห้องที่กำลังแก้ (ไม่นับว่ากันไว้)
 */
function transferRoomOptions_(fromTn, moveDate, exceptId) {
  var rooms = transferRoomList_(), tenancies = readRows_(SHEETS.TENANCIES), xfers = transferRows_();
  var books = hostSheets_().indexOf(SHEETS.BOOKINGS) >= 0 ? readRows_(SHEETS.BOOKINGS).filter(function (b) { return b.status === 'จอง'; }) : [];
  var roomRows = {};
  readRows_(SHEETS.ROOMS).forEach(function (r) { roomRows[String(r.room)] = r; });
  var out = [];
  rooms.list.forEach(function (room) {
    if (fromTn && String(room) === String(fromTn.room)) return;
    var o = { room: room, floor: rooms.floorOf[room] || '', selectable: false, label: '', availableFrom: '' };
    var book = books.filter(function (b) { return String(b.room) === room; })[0];
    var res = transferReserved_(room, exceptId, xfers);
    var act = tenancyActive_(room, tenancies);
    var endDate = '';
    if (act) {
      if (tenIsDate_(act.moveOutDate)) endDate = String(act.moveOutDate);
      var sx = transferScheduledFor_(act.id, xfers);
      if (sx && (!endDate || String(sx.moveDate) < endDate) && String(sx.id) !== String(exceptId || '')) endDate = String(sx.moveDate);
    }
    if (book) o.label = 'มีการจอง';
    else if (res) { o.label = 'กันไว้ย้ายห้อง'; o.availableFrom = String(res.moveDate); }
    else if (act && endDate) { o.label = 'ว่างวันที่ ' + transferDateText_(endDate); o.availableFrom = endDate; o.selectable = endDate <= moveDate; }
    else if (act) o.label = 'มีผู้เช่า';
    else if (roomRows[room] && roomRows[room].status === 'มีผู้เช่า') o.label = 'มีผู้เช่า';      // ผังห้องบอกว่ามีผู้เช่า (ยังไม่ผูกทะเบียน) — ไม่ให้ย้ายเข้าทับ
    else { o.label = 'ว่าง'; o.selectable = true; }
    if (roomRows[room] && roomRows[room].status === 'ปิดปรับปรุง') { o.label = 'ปิดปรับปรุง'; o.selectable = false; }
    out.push(o);
  });
  return out;
}

function transferCheckDestination_(fromTn, toRoom, moveDate, exceptId) {
  if (!toRoom) throw new Error('กรุณาเลือกห้องใหม่');
  if (String(toRoom) === String(fromTn.room)) throw new Error('ห้องใหม่ต้องไม่ใช่ห้องเดิม');
  if (ROOMS.indexOf(toRoom) < 0 && !findRow_(SHEETS.ROOMS, toRoom, 'room')) throw new Error('ห้อง ' + toRoom + ': ไม่พบห้องนี้ในทะเบียนห้อง');
  var opt = transferRoomOptions_(fromTn, moveDate, exceptId).filter(function (x) { return String(x.room) === String(toRoom); })[0];
  if (!opt || !opt.selectable) throw new Error('ห้อง ' + toRoom + ' ย้ายเข้าไม่ได้ในวันที่ ' + transferDateText_(moveDate) + ' (' + (opt ? opt.label : 'ไม่พบห้อง') + ')');
  return opt;
}

/** ตรวจการเข้าพักต้นทางว่าย้ายห้องได้ */
function transferCheckSource_(tn) {
  if (!tn) throw new Error('ไม่พบการเข้าพักนี้');
  if (tn.status !== TENANCY_ACTIVE) throw new Error('การเข้าพักนี้จบไปแล้ว — ย้ายห้องไม่ได้');
  if (tenIsDate_(tn.moveOutDate)) throw new Error('มีกำหนดย้ายออกล่วงหน้า (' + tn.moveOutDate + ') อยู่ — ล้างวันย้ายออกก่อนจึงจะย้ายห้องได้');
  var ro = moveOutLiveRo_(tn.id);
  if (ro) throw new Error('การเข้าพักนี้มีใบย้ายออก (RO) ' + (ro.docNo || 'ร่าง') + ' อยู่ — ยกเลิกใบย้ายออกก่อนจึงจะย้ายห้องได้');
}

/* ------------------------------------------------------------------ */
/*  คำนวณ: ห้องเดิม · เงินประกัน                                           */
/* ------------------------------------------------------------------ */

function transferCalcInput_(moveDate, inp) {
  return {
    mode: 'normal', skipCarry: true, moveOutDate: moveDate, meterElecAfter: inp.meterElecAfter, meterWaterAfter: inp.meterWaterAfter,
    elecSatang: inp.elecSatang, waterSatang: inp.waterSatang, lines: inp.lines === undefined || inp.lines === null ? [] : inp.lines
  };
}

/** เงินประกันของการเข้าพักต้นทาง + แผนส่วนต่าง · dinp = { newSatang?, diffMode? } */
function transferDepositPlan_(tn, dinp) {
  dinp = dinp || {};
  var dep = moveOutDeposit_(tn, moveOutRows_()), ded = moveOutDeducted_(tn.id, readRows_(SHEETS.BILL_PAYMENTS), readRows_(SHEETS.BILL_INVOICES));
  var avail = Math.max(0, dep.satang - ded.total);
  var target = moveOutCleanSatangOpt_(dinp.newSatang, 'เงินประกันห้องใหม่');
  if (target === null) target = avail;
  var diff = target - avail;
  var mode = String(dinp.diffMode === undefined || dinp.diffMode === null ? '' : dinp.diffMode).trim();
  if (diff === 0) mode = 'none';
  else if (diff > 0) {
    if (!mode) mode = 'none';
    if (TRANSFER_DEPOSIT_MODES_UP.indexOf(mode) < 0) throw new Error('เงินประกันห้องใหม่สูงกว่าเดิม: เลือก เก็บส่วนต่าง (rd) หรือ ไม่ปรับ (none)');
  } else {
    if (!mode) mode = 'refund';
    if (TRANSFER_DEPOSIT_MODES_DOWN.indexOf(mode) < 0) throw new Error('เงินประกันห้องใหม่ต่ำกว่าเดิม: เลือก คืนเงิน (refund) · ลดในบิลถัดไป (carry) · หรือ ไม่ปรับ (none)');
  }
  var held = avail + (diff < 0 && mode === 'refund' ? diff : 0);      // carry = เงินประกันเต็มไว้ก่อน ลดเมื่อหักบิลจริง
  return { depositSatang: dep.satang, source: dep.source, docNo: dep.docNo, deductedSatang: ded.total, availSatang: avail, targetSatang: target, diffSatang: diff, mode: mode,
    heldSatang: held, newTotalSatang: held + (mode === 'rd' ? diff : 0), refundSatang: mode === 'refund' ? -diff : 0, offsetSatang: mode === 'carry' ? -diff : 0 };
}

/** ข้อมูลห้องเดิมสำหรับหน้าจอ (มิเตอร์เริ่มนับ · ทรัพย์สิน · บิลค้าง) — รูปแบบเดียวกับ moveOutGet_ */
function transferOldRoomInfo_(tn, moveDate, today) {
  var tenants = tenantMap_(), invRows = readRows_(SHEETS.BILL_INVOICES), payRows = readRows_(SHEETS.BILL_PAYMENTS), meterRows = readRows_(SHEETS.BILL_METERS);
  var party = tenancyParty_(tn, tenants);
  var open = billPayOpenInvoices_(tn.room, invRows, payRows, party).map(function (o) {
    return { id: o.inv.id, docNo: String(o.inv.docNo), month: String(o.inv.month), room: String(o.inv.room), total: Math.round(billNum_(o.inv.total)), paid: o.paid, remaining: o.remaining, dueDate: String(o.inv.dueDate || '') };
  });
  var billRoom = readRows_(SHEETS.BILL_ROOMS).filter(function (r) { return String(r.room) === String(tn.room); })[0];
  var meters = {
    elec: moveOutMeterStartFrom_(meterRows, tn.room, 'ไฟ', moveDate), water: moveOutMeterStartFrom_(meterRows, tn.room, 'น้ำ', moveDate),
    hasWater: !!(billRoom && billRoom.waterMethod && billMethodUsesUnits_(billRoom.waterMethod))
  };
  var prices = moveOutAssetPrices_(), cond = {};
  ['in', 'out'].forEach(function (ph) {
    var rec = roomCondFind_(tn.id, ph), items = rec ? billInvParse_(rec.items, []) : [];
    cond[ph] = { saved: !!rec, updatedAt: rec ? String(rec.updatedAt || '') : '', items: Array.isArray(items) ? items : [] };
  });
  var damaged = cond.out.items.filter(function (it) { return it && (it.present === false || it.ok === false); }).map(function (it) {
    return { label: String(it.label), baht: prices[it.label] === undefined ? 0 : prices[it.label], missing: it.present === false };
  });
  return { openInvoices: open, creditSatang: Math.max(0, billPayCredit_(tn.room, invRows, payRows, '', party)), meters: meters, presets: moveOutPresetItems_(), assetPrices: prices, roomCond: cond, damagedAssets: damaged };
}

function transferChain_(tenancyId) {
  var id = String(tenancyId);
  return transferRows_().filter(function (r) { return String(r.fromTenancyId) === id || String(r.toTenancyId) === id; })
    .sort(function (a, b) { return String(a.createdAt).localeCompare(String(b.createdAt)); }).map(transferView_);
}

/* ------------------------------------------------------------------ */
/*  คำสั่ง: อ่าน                                                          */
/* ------------------------------------------------------------------ */

/**
 * p = { input: { tenancyId?, id?, moveDate?, toRoom?, meterElecAfter?, meterWaterAfter?, elecSatang?, waterSatang?, lines?, deposit?: { newSatang?, diffMode? } }, role }
 * ใช้ id (การย้ายห้อง) หรือ tenancyId (การเข้าพักต้นทาง หรือการเข้าพักปลายทางของการย้ายที่เสร็จแล้ว — ดูประวัติ/รายการยกยอด)
 */
function transferGet_(p) {
  requireBillHost_();
  p = p || {};
  transferAdmin_(p.role);
  var inp = p.input || {};
  tenancyAutoEnd_();
  var today = todayIso_();
  var row = inp.id ? findRow_(SHEETS.ROOM_TRANSFERS, String(inp.id)) : null;
  if (inp.id && !row) throw new Error('ไม่พบการย้ายห้องนี้');
  var tn = findRow_(SHEETS.TENANCIES, row ? String(row.fromTenancyId) : String(inp.tenancyId || ''));
  if (!tn) throw new Error('ไม่พบการเข้าพักนี้');
  var tenants = tenantMap_(), tenant = tenants[String(tn.tenantId)];
  var used = transferCarryUsedMap_('');
  var carry = transferCarryRows_().filter(function (c) { return String(c.tenancyId) === String(tn.id) || (row && String(c.transferId) === String(row.id)); }).map(function (c) { return transferCarryView_(c, used); });
  var scheduled = transferScheduledFor_(tn.id);
  var out = {
    tenancy: { id: tn.id, room: String(tn.room), status: tn.status, tenantName: tenant ? tenText_(tenant.name) : '', moveInDate: tenText_(tn.moveInDate), moveOutDate: tenText_(tn.moveOutDate),
      endReason: tenText_(tn.endReason), movedFromTenancyId: tenText_(tn.movedFromTenancyId), movedToTenancyId: tenText_(tn.movedToTenancyId) },
    today: today, transfer: row ? transferView_(row) : null, scheduled: scheduled ? transferView_(scheduled) : null, chain: transferChain_(tn.id), carry: carry,
    canTransfer: false, blockReason: '', rooms: [], warnings: []
  };
  var rowOpen = !row || row.status === 'กำหนดไว้';
  if (!rowOpen) out.blockReason = 'การย้ายห้องนี้' + row.status + 'แล้ว';
  else { try { transferCheckSource_(tn); out.canTransfer = true; } catch (e) { out.blockReason = e.message; } }
  if (!out.canTransfer) return out;
  var moveDate = inp.moveDate ? cleanDate_(inp.moveDate, 'วันที่ย้ายห้อง', true) : (row ? String(row.moveDate) : (scheduled ? String(scheduled.moveDate) : today));
  var start = tenText_(tn.moveInDate || tn.contractStart);
  if (start && moveDate < start) out.warnings.push('วันที่ย้ายห้องก่อนวันที่เข้าพัก (' + start + ')');
  var toRoom = String(inp.toRoom || (row ? row.toRoom : '') || '').trim();
  Object.assign(out, transferOldRoomInfo_(tn, moveDate, today));
  out.moveDate = moveDate;
  out.ready = moveDate <= today;
  out.rooms = transferRoomOptions_(tn, moveDate, row ? row.id : (scheduled ? scheduled.id : ''));
  out.assetItems = roomAssetItems_();
  out.toRoom = toRoom;
  out.contract = { contractStart: tenText_(tn.contractStart), contractEnd: tenText_(tn.contractEnd), contractMonths: tn.contractMonths === '' ? null : tn.contractMonths, templateId: tenText_(tn.templateId), hasRoomText: !contractIsBlank_(tn.contractHtml) };
  if (toRoom) {
    var cfg = moveInRiLines_(toRoom, moveDate.slice(0, 7));
    out.newRoom = { room: toRoom, configured: cfg.configured, rentSatang: cfg.rentSatang, furnitureSatang: cfg.furnitureSatang, accountId: cfg.accountId, waterUnits: cfg.waterUnits, lines: cfg.lines };
  } else out.newRoom = null;
  out.calc = { ok: false, lines: [], amount: 0, carry: [], error: '' };
  try {
    var calc = moveOutCalc_(tn, transferCalcInput_(moveDate, inp), moveOutRows_(), readRows_(SHEETS.BILL_PAYMENTS), readRows_(SHEETS.BILL_INVOICES), readRows_(SHEETS.BILL_METERS));
    out.calc = { ok: true, lines: calc.lines, amount: calc.amount, carry: transferCarryFromCalc_(calc), error: '', elec: calc.meta.elec, water: calc.meta.water };
  } catch (e2) { out.calc.error = e2.message; }
  try { out.depositPlan = transferDepositPlan_(tn, inp.deposit); } catch (e3) { out.depositPlan = null; out.depositError = e3.message; }
  return out;
}

/* ------------------------------------------------------------------ */
/*  คำสั่ง: กำหนดล่วงหน้า / ยกเลิกที่กำหนดไว้                                 */
/* ------------------------------------------------------------------ */

/**
 * p = { input: { id?, tenancyId, toRoom, moveDate, note?, expectUpdatedAt? }, by, role }
 * สร้าง/แก้การย้ายห้องที่ "กำหนดไว้" (วันย้ายตั้งแต่วันนี้ขึ้นไป) — กันห้องปลายทางไว้ · ไม่แตะการเข้าพัก/มิเตอร์/เงิน
 * ย้ายวันนี้เลย = ใช้ transfer.confirm โดยตรง
 */
function transferSave_(p) {
  requireBillHost_();
  p = p || {};
  transferAdmin_(p.role);
  var inp = p.input || {}, by = String(p.by || ''), nowIso = new Date().toISOString(), today = todayIso_();
  var row = inp.id ? findRow_(SHEETS.ROOM_TRANSFERS, String(inp.id)) : null;
  if (inp.id && !row) throw new Error('ไม่พบการย้ายห้องนี้');
  if (row && row.status !== 'กำหนดไว้') throw new Error('การย้ายห้องนี้' + row.status + 'แล้ว — แก้ไม่ได้');
  if (row && inp.expectUpdatedAt !== undefined && inp.expectUpdatedAt !== null && String(inp.expectUpdatedAt) !== '' && String(inp.expectUpdatedAt) !== String(row.updatedAt || '')) throw new Error('การย้ายห้องนี้ถูกแก้ไขไปแล้วโดยผู้อื่น กรุณาโหลดใหม่ก่อนทำรายการ');
  var tn = findRow_(SHEETS.TENANCIES, row ? String(row.fromTenancyId) : String(inp.tenancyId || ''));
  if (!tn) throw new Error('ไม่พบการเข้าพักนี้');
  transferCheckSource_(tn);
  var other = transferScheduledFor_(tn.id);
  if (other && (!row || other.id !== row.id)) throw new Error('การเข้าพักนี้มีการย้ายห้องที่กำหนดไว้แล้ว — แก้ของเดิมหรือยกเลิกก่อน');
  var moveDate = cleanDate_(inp.moveDate === undefined || inp.moveDate === null || inp.moveDate === '' ? (row ? row.moveDate : '') : inp.moveDate, 'วันที่ย้ายห้อง', true);
  if (moveDate < today) throw new Error('วันที่ย้ายห้อง: ย้อนหลังกำหนดไว้ไม่ได้ — ใช้ยืนยันย้ายห้องโดยตรง');
  var start = tenText_(tn.moveInDate || tn.contractStart);
  if (start && moveDate < start) throw new Error('วันที่ย้ายห้อง: ต้องไม่ก่อนวันที่เข้าพัก');
  var toRoom = String(inp.toRoom === undefined || inp.toRoom === null || inp.toRoom === '' ? (row ? row.toRoom : '') : inp.toRoom).trim();
  transferCheckDestination_(tn, toRoom, moveDate, row ? row.id : '');
  var note = billCleanText_(inp.note === undefined || inp.note === null ? (row ? row.note : '') : inp.note, 'หมายเหตุ', BILL_INV_NOTE_MAX, false);
  var saved;
  if (row) {
    saved = updateRow_(SHEETS.ROOM_TRANSFERS, row._row, Object.assign({}, row, {
      toRoom: toRoom, moveDate: moveDate, note: note, updatedAt: nowIso, history: transferPush_(row, { at: nowIso, by: by, action: 'แก้การย้ายห้องที่กำหนดไว้', toRoom: toRoom, moveDate: moveDate })
    }));
    logActivity_('แก้การย้ายห้องที่กำหนดไว้', tn.room, row.id + ' → ' + toRoom + ' ' + moveDate);
  } else {
    saved = insertRow_(SHEETS.ROOM_TRANSFERS, {
      id: uid_('RT'), fromTenancyId: String(tn.id), toTenancyId: '', fromRoom: String(tn.room), toRoom: toRoom, moveDate: moveDate, status: 'กำหนดไว้', meta: '{}', note: note,
      history: transferPush_(null, { at: nowIso, by: by, action: 'กำหนดการย้ายห้อง', toRoom: toRoom, moveDate: moveDate }), createdAt: nowIso, createdBy: by,
      doneAt: '', doneBy: '', cancelledAt: '', cancelledBy: '', cancelReason: '', updatedAt: nowIso
    });
    logActivity_('กำหนดการย้ายห้อง', tn.room, saved.id + ' → ' + toRoom + ' ' + moveDate);
  }
  return { transfer: transferView_(saved) };
}

/* ------------------------------------------------------------------ */
/*  คำสั่ง: ยืนยัน (ย้ายจริง · ทำทั้งชุด)                                      */
/* ------------------------------------------------------------------ */

function transferUndoAll_(undo) {
  for (var i = undo.length - 1; i >= 0; i--) {
    try { undo[i](); } catch (e) { console.error('transfer undo -> ' + e); }
  }
}

/** เก็บแถวของตารางตามเงื่อนไขไว้ก่อน → ฟังก์ชันย้อน: ลบแถวที่เพิ่มมาใหม่ · เขียนคืนแถวที่ถูกแก้ */
function transferSnapshot_(name, filter, keepNumbered) {
  var before = {};
  readRows_(name).filter(filter).forEach(function (r) { before[String(r.id)] = r; });
  return function () {
    var seen = {};
    readRows_(name).filter(filter).sort(function (a, b) { return b._row - a._row; }).forEach(function (r) {
      var old = before[String(r.id)];
      if (!old) { if (!(keepNumbered && r.docNo)) deleteRow_(name, r._row, r); return; }      // ใบที่ออกเลขแล้วไม่ลบ (เลขเอกสารห้ามหาย)
      seen[String(r.id)] = true;
      if (JSON.stringify(Object.assign({}, r, { _row: 0 })) !== JSON.stringify(Object.assign({}, old, { _row: 0 }))) updateRow_(name, r._row, old);
    });
    Object.keys(before).forEach(function (id) { if (!seen[id]) insertRow_(name, Object.assign({}, before[id])); });     // แถวที่ถูกลบไประหว่างทาง → ใส่คืน
  };
}

function transferCleanCondItems_(v) {
  if (v === undefined || v === null || (Array.isArray(v) && !v.length)) return null;
  return v;
}

/** บันทึกสภาพห้อง (in/out) ของการเข้าพัก · ใส่ undo · คืน true ถ้าบันทึกจริง */
function transferCondSave_(tenancyId, phase, items, by, role, undo) {
  var list = transferCleanCondItems_(items);
  if (!list) return false;
  var old = roomCondFind_(tenancyId, phase);
  roomCondSave_({ tenancyId: String(tenancyId), phase: phase, items: list, expectUpdatedAt: old ? String(old.updatedAt || '') : undefined, by: by, role: role });
  var now = roomCondFind_(tenancyId, phase);
  undo.push(function () {
    var cur = roomCondFind_(tenancyId, phase);
    if (!cur) return;
    if (old) updateRow_(SHEETS.ROOM_CONDITIONS, cur._row, old); else deleteRow_(SHEETS.ROOM_CONDITIONS, cur._row, cur);
  });
  return !old && !!now;
}

/**
 * p = { input: { id? | tenancyId, toRoom?, moveDate?, meterElecAfter?, meterWaterAfter?, elecSatang?, waterSatang?, lines?,
 *                newMeterElec?, newMeterWater?, assetOut?, assetIn?,
 *                contract?: { mode: 'keep'|'new', templateId?, contractStart?, contractMonths? },
 *                deposit?: { newSatang?, diffMode?: 'rd'|'refund'|'carry'|'none', rd?: { payDate?, channel, accountId?, slips?, note? }, refund?: { date, channel, note? } },
 *                note? }, by, role }
 * วันย้าย ≤ วันนี้ · ไม่มี id = สร้างและย้ายเลย · มี id (กำหนดไว้) = ทำต่อจากที่กำหนดไว้ · คืน { transfer, tenancy (ใหม่), carry, rd }
 */
function transferConfirm_(p) {
  requireBillHost_();
  p = p || {};
  transferAdmin_(p.role);
  var inp = p.input || {}, by = String(p.by || ''), role = p.role;
  tenancyAutoEnd_();                                                   // ผู้เช่าห้องปลายทางที่ถึงวันย้ายออกแล้วต้องจบก่อนตรวจห้อง
  var today = todayIso_();
  var row = inp.id ? findRow_(SHEETS.ROOM_TRANSFERS, String(inp.id)) : null;
  if (inp.id && !row) throw new Error('ไม่พบการย้ายห้องนี้');
  if (row && row.status !== 'กำหนดไว้') throw new Error('การย้ายห้องนี้' + row.status + 'แล้ว — ยืนยันซ้ำไม่ได้');
  var tn = findRow_(SHEETS.TENANCIES, row ? String(row.fromTenancyId) : String(inp.tenancyId || ''));
  if (!tn) throw new Error('ไม่พบการเข้าพักนี้');
  transferCheckSource_(tn);
  var sch = transferScheduledFor_(tn.id);
  if (sch && (!row || sch.id !== row.id)) throw new Error('การเข้าพักนี้มีการย้ายห้องที่กำหนดไว้แล้ว — ทำต่อจากรายการนั้น');
  var moveDate = cleanDate_(inp.moveDate === undefined || inp.moveDate === null || inp.moveDate === '' ? (row ? row.moveDate : today) : inp.moveDate, 'วันที่ย้ายห้อง', true);
  if (moveDate > today) throw new Error('ย้ายห้องได้ตั้งแต่วันย้าย (' + moveDate + ') — กำหนดล่วงหน้าด้วยปุ่มบันทึกการย้ายห้อง');
  var start = tenText_(tn.moveInDate || tn.contractStart);
  if (start && moveDate < start) throw new Error('วันที่ย้ายห้อง: ต้องไม่ก่อนวันที่เข้าพัก');
  var toRoom = String(inp.toRoom === undefined || inp.toRoom === null || inp.toRoom === '' ? (row ? row.toRoom : '') : inp.toRoom).trim();
  transferCheckDestination_(tn, toRoom, moveDate, row ? row.id : '');
  if (tenancyActive_(toRoom)) throw new Error('ห้อง ' + toRoom + ' ยังมีผู้เช่าอยู่');
  var warnings = [];
  if (tenancyOverlaps_(toRoom, moveDate, '', '').length) warnings.push('ช่วงวันที่ซ้อนกับการเข้าพักก่อนหน้าของห้อง ' + toRoom + ' — ตรวจวันที่ย้ายออกของผู้เช่าเก่า');
  var rows = moveOutRows_(), payRows = readRows_(SHEETS.BILL_PAYMENTS), invRows = readRows_(SHEETS.BILL_INVOICES), meterRows = readRows_(SHEETS.BILL_METERS);
  var has = function (v) { return v !== undefined && v !== null && String(v) !== ''; }, yes = function (v) { return v === true || v === 'true'; };
  if (!has(inp.meterElecAfter) && !has(inp.elecSatang) && !yes(inp.noElec)) throw new Error('ค่าไฟห้องเดิม: กรอกเลขมิเตอร์ล่าสุด หรือยอดค่าไฟ หรือเลือก "ไม่คิดค่าไฟ" ก่อนย้ายห้อง');
  var oldBr = readRows_(SHEETS.BILL_ROOMS).filter(function (r) { return String(r.room) === String(tn.room); })[0];
  if (oldBr && oldBr.waterMethod && billMethodUsesUnits_(oldBr.waterMethod) && !has(inp.meterWaterAfter) && !has(inp.waterSatang) && !yes(inp.noWater)) throw new Error('ค่าน้ำห้องเดิม: กรอกเลขมิเตอร์ล่าสุด หรือยอดค่าน้ำ หรือเลือก "ไม่คิดค่าน้ำ" ก่อนย้ายห้อง');
  var calc = moveOutCalc_(tn, transferCalcInput_(moveDate, inp), rows, payRows, invRows, meterRows);
  var carryPlan = transferCarryFromCalc_(calc);
  var dep = transferDepositPlan_(tn, inp.deposit);
  var dIn = inp.deposit || {};
  var rdIn = null;
  if (dep.mode === 'rd') {
    rdIn = dIn.rd || {};
    var ch = String(rdIn.channel === undefined || rdIn.channel === null ? '' : rdIn.channel).trim();
    if (BILL_PAY_CHANNELS.indexOf(ch) < 0) throw new Error('เก็บเงินประกันส่วนต่าง: เลือกช่องทางรับเงิน (เงินสด/โอน)');
    var rdPayDate = cleanDate_(rdIn.payDate === undefined || rdIn.payDate === null || rdIn.payDate === '' ? today : rdIn.payDate, 'วันที่รับเงินประกัน', true);
    if (rdPayDate > today) throw new Error('วันที่รับเงินประกัน: เป็นวันในอนาคตไม่ได้');
    rdIn = { payDate: rdPayDate, channel: ch, accountId: rdIn.accountId, slips: rdIn.slips, note: rdIn.note };
  }
  var refundIn = null;
  if (dep.mode === 'refund' && dIn.refund && dIn.refund.date) refundIn = transferCleanRefund_(dIn.refund, today, by);
  var cin = inp.contract || {}, cmode = String(cin.mode || 'keep').trim();
  if (cmode !== 'keep' && cmode !== 'new') throw new Error('สัญญา: เลือก ใช้สัญญาเดิม (keep) หรือ ทำสัญญาใหม่จากแม่แบบ (new)');
  var cfields = { contractStart: tenText_(tn.contractStart), contractMonths: tn.contractMonths === '' ? null : tn.contractMonths, contractEnd: tenText_(tn.contractEnd), terms: tn.terms, templateId: tenText_(tn.templateId),
    contractHtml: tn.contractHtml || '', contractHtmlAt: tn.contractHtmlAt || '', contractHtmlBy: tn.contractHtmlBy || '' };
  if (cmode === 'new') {
    var tid = String(cin.templateId || '').trim(), tpl = tid ? findRow_(SHEETS.CONTRACT_TEMPLATES, tid) : null;
    if (!tpl) throw new Error('ทำสัญญาใหม่: เลือกแม่แบบสัญญา');
    if (tpl.archived === true) throw new Error('แม่แบบนี้ถูกซ่อนไว้ — เลือกแม่แบบอื่น');
    var cStart = cleanDate_(cin.contractStart === undefined || cin.contractStart === null || cin.contractStart === '' ? moveDate : cin.contractStart, 'วันที่ทำสัญญา', true);
    var months = cin.contractMonths !== undefined && cin.contractMonths !== null && String(cin.contractMonths).trim() !== '' ? tenCleanMonths_(cin.contractMonths) : (tn.contractMonths ? Number(tn.contractMonths) : null);
    cfields = { contractStart: cStart, contractMonths: months, contractEnd: months ? tenContractEnd_(cStart, months) : '', terms: '[]', templateId: tid, contractHtml: '', contractHtmlAt: '', contractHtmlBy: '' };
  }
  var newElec = inp.newMeterElec === undefined || inp.newMeterElec === null || String(inp.newMeterElec) === '' ? null : billMeterCleanInt_(inp.newMeterElec, 'เลขมิเตอร์ไฟฟ้าห้องใหม่');
  var newWater = inp.newMeterWater === undefined || inp.newMeterWater === null || String(inp.newMeterWater) === '' ? null : billMeterCleanInt_(inp.newMeterWater, 'เลขมิเตอร์น้ำห้องใหม่');
  var note = billCleanText_(inp.note === undefined || inp.note === null ? (row ? row.note : '') : inp.note, 'หมายเหตุ', BILL_INV_NOTE_MAX, false);
  var nowIso = new Date().toISOString();
  var transferId = row ? String(row.id) : uid_('RT'), newId = uid_('TC');
  var openAtMove = billPayOpenInvoices_(tn.room, invRows, payRows, tenancyParty_(tn, tenantMap_())).map(function (o) { return { docNo: String(o.inv.docNo), remaining: o.remaining }; });
  var undo = [], meta = {
    moveDate: moveDate, fromRoom: String(tn.room), toRoom: toRoom, charges: { lines: calc.lines, amountSatang: calc.amount }, oldMeter: { elec: calc.meta.elec, water: calc.meta.water, ids: [] },
    newMeter: { elec: newElec, water: newWater, ids: [] }, cond: { outCreated: false, inCreated: false }, carryIds: [], contract: { mode: cmode, templateId: cfields.templateId }, openInvoices: openAtMove,
    deposit: { baseSatang: dep.availSatang - (dep.mode === 'refund' ? dep.refundSatang : 0), availSatang: dep.availSatang, targetSatang: dep.targetSatang, diffSatang: dep.diffSatang, mode: dep.mode, heldSatang: dep.heldSatang, newTotalSatang: dep.newTotalSatang, refundSatang: dep.refundSatang, offsetSatang: dep.offsetSatang, refund: refundIn, rd: null }
  };
  var newTn = null, doneRow = null, rdSaved = null;
  try {
    // 1) เลขมิเตอร์ห้องเดิม (ชนิด ย้ายออก) + สภาพห้องออก
    meta.oldMeter.ids = moveOutMeterRowsSave_(tn, calc, by, role);
    undo.push(function () { moveOutMeterRowsDelete_(tn, calc.meta); });
    meta.cond.outCreated = transferCondSave_(tn.id, 'out', inp.assetOut, by, role, undo);
    // 2) การเข้าพักใหม่ (ผู้เช่าคนเดิม)
    var obj = {
      id: newId, room: toRoom, tenantId: String(tn.tenantId), coTenantIds: tn.coTenantIds || '[]', status: TENANCY_ACTIVE, moveInDate: moveDate,
      contractStart: cfields.contractStart, contractMonths: cfields.contractMonths, contractEnd: cfields.contractEnd,
      depositSatang: dep.newTotalSatang, depositDocNo: tenText_(tn.depositDocNo), meterElecIn: '', meterWaterIn: '', moveOutDate: '', endReason: '',
      terms: cfields.terms || '[]', note: '', source: 'transfer', horgaTenantId: '', createdAt: nowIso, createdBy: by, updatedAt: nowIso, updatedBy: by,
      history: tenPush_(null, { at: nowIso, by: by, action: 'ย้ายห้องมาจากห้อง ' + tn.room, from: String(tn.id) }),
      templateId: cfields.templateId, contractHtml: cfields.contractHtml, contractHtmlAt: cfields.contractHtmlAt, contractHtmlBy: cfields.contractHtmlBy, roId: '',
      movedFromTenancyId: String(tn.id), movedToTenancyId: ''
    };
    newTn = insertRow_(SHEETS.TENANCIES, obj);
    undo.push(function () { transferDropNew_(newId, false, by); });      // ไม่ลบการเข้าพักที่มีใบมีเลขอ้างอิงอยู่ (จบแบบว่างเปล่าแทน)
    tenancySyncRoomRow_(toRoom);
    // 3) จบการเข้าพักห้องเดิม (ห้องเดิมว่างทันที) — ใส่ undo ก่อนทำ (พังกลางการจบก็ย้อนได้) · เก็บร่าง RI/RD ที่จะถูกยกเลิกอัตโนมัติไว้กู้ตอนยกเลิกการย้าย
    undo.push(transferSnapshot_(SHEETS.MOVEIN_RECEIPTS, function (r) { return String(r.tenancyId) === String(tn.id) || String(r.tenancyId) === newId; }, true));
    undo.push(function () { var c = findRow_(SHEETS.TENANCIES, tn.id); if (c) updateRow_(SHEETS.TENANCIES, c._row, tn); tenancySyncRoomRow_(tn.room); });
    meta.cancelledDrafts = moveOutRows_().filter(function (r) { return String(r.tenancyId) === String(tn.id) && r.status === 'รอชำระ' && r.kind !== 'RO'; }).map(function (r) { var o2 = Object.assign({}, r); delete o2._row; return o2; });
    var ended = tenancyEndApply_(tn, moveDate, TRANSFER_REASON, by, { movedToTenancyId: newId });
    // 4) รายการยกยอด (ค่าห้องเดิม + ส่วนลดเงินประกันถ้าเลือก)
    var plan = carryPlan.slice();
    var undoCarry = transferSnapshot_(SHEETS.BILL_CARRY_LINES, function (c) { return String(c.transferId) === transferId || String(c.tenancyId) === String(tn.id) || String(c.tenancyId) === newId; });
    undo.push(undoCarry);
    // รายการยกยอดที่ยังรอของการเข้าพักเดิม (จากการย้ายครั้งก่อน) → ส่งต่อให้การเข้าพักใหม่ · ย้อนได้ด้วย meta.forwardedCarry
    meta.forwardedCarry = [];
    transferCarryPending_(tn.id, '').forEach(function (c) {
      updateRow_(SHEETS.BILL_CARRY_LINES, c._row, Object.assign({}, c, { tenancyId: newId, updatedAt: nowIso, updatedBy: by }));
      meta.forwardedCarry.push(String(c.id));
    });
    plan.forEach(function (c) {
      var saved = insertRow_(SHEETS.BILL_CARRY_LINES, { id: uid_('CL'), tenancyId: newId, transferId: transferId, key: c.key, label: c.label, amountSatang: c.amountSatang, status: 'รอ', note: '', createdAt: nowIso, createdBy: by, updatedAt: nowIso, updatedBy: by });
      meta.carryIds.push(String(saved.id));
    });
    // 5) เลขมิเตอร์ตั้งต้นห้องใหม่ + สภาพห้องเข้า
    if (newElec !== null || newWater !== null) {
      var meterBefore = {}, meterRowsBefore = {};
      readRows_(SHEETS.BILL_METERS).forEach(function (m) { meterBefore[String(m.id)] = true; if (String(m.room) === String(toRoom)) { var o3 = Object.assign({}, m); delete o3._row; meterRowsBefore[String(m.id)] = o3; } });
      undo.push(transferSnapshot_(SHEETS.BILL_METERS, function (m) { return String(m.room) === String(toRoom); }));
      moveInMeters_({ tenancyId: newId, elec: newElec === null ? '' : newElec, water: newWater === null ? '' : newWater, by: by, role: role });
      meta.newMeter.ids = readRows_(SHEETS.BILL_METERS).filter(function (m) { return !meterBefore[String(m.id)]; }).map(function (m) { return String(m.id); });
      meta.newMeter.prior = [];       // แถวมิเตอร์ตั้งต้นเดิมของห้องใหม่ที่ถูกแก้ทับ → เก็บฉบับก่อนแก้ไว้คืนตอนยกเลิกการย้าย
      readRows_(SHEETS.BILL_METERS).forEach(function (m) {
        var b = meterRowsBefore[String(m.id)];
        if (b) { var o4 = Object.assign({}, m); delete o4._row; if (JSON.stringify(o4) !== JSON.stringify(b)) meta.newMeter.prior.push(b); }
      });
    }
    meta.cond.inCreated = transferCondSave_(newId, 'in', inp.assetIn, by, role, undo);
    // 6) บันทึกการย้ายห้อง "เสร็จ" ก่อนออก RD (เงินประกันที่ตามมาอ่านจากแถวนี้)
    var undoRow = row ? (function (r0) { return function () { var c = findRow_(SHEETS.ROOM_TRANSFERS, r0.id); if (c) updateRow_(SHEETS.ROOM_TRANSFERS, c._row, r0); }; })(row)
      : function () { var c = findRow_(SHEETS.ROOM_TRANSFERS, transferId); if (c) deleteRow_(SHEETS.ROOM_TRANSFERS, c._row, c); };
    var rowObj = {
      id: transferId, fromTenancyId: String(tn.id), toTenancyId: newId, fromRoom: String(tn.room), toRoom: toRoom, moveDate: moveDate, status: 'เสร็จ', meta: JSON.stringify(meta), note: note,
      history: transferPush_(row, { at: nowIso, by: by, action: 'ย้ายห้อง', from: String(tn.room), to: toRoom, moveDate: moveDate }),
      createdAt: row ? row.createdAt : nowIso, createdBy: row ? row.createdBy : by, doneAt: nowIso, doneBy: by, cancelledAt: '', cancelledBy: '', cancelReason: '', updatedAt: nowIso
    };
    doneRow = row ? updateRow_(SHEETS.ROOM_TRANSFERS, row._row, rowObj) : insertRow_(SHEETS.ROOM_TRANSFERS, rowObj);
    undo.push(undoRow);
    // 7) เก็บเงินประกันส่วนต่าง (RD ใบเดียว ร่าง → ยืนยัน)
    if (dep.mode === 'rd') {
      var d = moveInDraftSave_({ record: { tenancyId: newId, kind: 'RD', lines: [{ key: 'deposit', label: 'เงินประกันส่วนต่าง (ย้ายห้อง)', satang: dep.diffSatang }], payDate: rdIn.payDate, channel: rdIn.channel, accountId: rdIn.accountId, slips: rdIn.slips, note: rdIn.note }, by: by, role: role });
      var cf;
      try {
        cf = moveInConfirm_({ id: d.receipt.id, payDate: rdIn.payDate, channel: rdIn.channel, accountId: rdIn.accountId, slips: rdIn.slips, note: rdIn.note, expectUpdatedAt: d.receipt.updatedAt, by: by, role: role });
      } catch (eRd) {
        try { moveInCancel_({ id: d.receipt.id, reason: 'ย้ายห้องไม่สำเร็จ — ยกเลิกร่างอัตโนมัติ', by: by, role: role }); } catch (eRd2) { console.error('transfer rd draft cancel -> ' + eRd2); }
        throw eRd;
      }
      rdSaved = cf.receipt;
      undo.push(function () { moveInCancel_({ id: rdSaved.id, reason: 'ย้ายห้องไม่สำเร็จ — ยกเลิกอัตโนมัติ', by: by, role: role }); });
      meta.deposit.rd = { id: String(rdSaved.id), docNo: String(rdSaved.docNo) };
      doneRow = updateRow_(SHEETS.ROOM_TRANSFERS, doneRow._row, Object.assign({}, doneRow, { meta: JSON.stringify(meta) }));
    }
  } catch (e) {
    transferUndoAll_(undo);
    throw e;
  }
  try { logActivity_('ย้ายห้อง', tn.room, transferId + ' → ' + toRoom + ' · ' + calc.amount); } catch (eL) { console.error('transfer log -> ' + eL); }
  var used = transferCarryUsedMap_('');
  return {
    transfer: transferView_(doneRow), tenancy: tenancyView_(findRow_(SHEETS.TENANCIES, newId), tenantMap_(), p.role, todayIso_(), tenancyWarnDays_()),
    carry: transferCarryRows_().filter(function (c) { return String(c.transferId) === transferId; }).map(function (c) { return transferCarryView_(c, used); }), rd: rdSaved, warnings: warnings
  };
}

function transferCleanRefund_(r, today, by) {
  var date = cleanDate_(r.date, 'วันที่คืนเงิน', true);
  if (date > today) throw new Error('วันที่คืนเงิน: เป็นวันในอนาคตไม่ได้');
  var channel = String(r.channel === undefined || r.channel === null ? '' : r.channel).trim();
  if (BILL_PAY_CHANNELS.indexOf(channel) < 0) throw new Error('ช่องทางคืนเงิน: ต้องเป็น เงินสด หรือ โอน');
  return { date: date, channel: channel, note: billCleanText_(r.note, 'หมายเหตุ', 200, false), by: by, at: new Date().toISOString() };
}

/* ------------------------------------------------------------------ */
/*  คำสั่ง: ยกเลิก (ที่กำหนดไว้ / ที่เสร็จแล้ว)                               */
/* ------------------------------------------------------------------ */

/** p = { id, reason?, by, role } — กำหนดไว้ → ยกเลิก (ไม่ต้องมีเหตุผล) · เสร็จแล้ว → ย้อนทั้งชุดถ้าไม่มีบิล/ใบเสร็จ/รายการยกยอดที่ใช้แล้ว (ต้องมีเหตุผล) */
function transferCancel_(p) {
  requireBillHost_();
  p = p || {};
  transferAdmin_(p.role);
  var row = findRow_(SHEETS.ROOM_TRANSFERS, String(p.id || ''));
  if (!row) throw new Error('ไม่พบการย้ายห้องนี้');
  if (row.status === 'ยกเลิก') throw new Error('การย้ายห้องนี้ยกเลิกไปแล้ว');
  var done = row.status === 'เสร็จ';
  var reason = billCleanText_(p.reason, 'เหตุผลที่ยกเลิก', 200, done);
  if (done && reason.length < 3) throw new Error('เหตุผลที่ยกเลิก: ต้องยาวอย่างน้อย 3 ตัวอักษร');
  if (!reason) reason = 'ยกเลิกการย้ายห้องที่กำหนดไว้';
  var by = String(p.by || ''), nowIso = new Date().toISOString();
  if (!done) {
    var saved0 = updateRow_(SHEETS.ROOM_TRANSFERS, row._row, Object.assign({}, row, {
      status: 'ยกเลิก', cancelReason: reason, cancelledBy: by, cancelledAt: nowIso, updatedAt: nowIso,
      history: transferPush_(row, { at: nowIso, by: by, action: 'ยกเลิกการย้ายห้องที่กำหนดไว้', reason: reason })
    }));
    logActivity_('ยกเลิกการย้ายห้องที่กำหนดไว้', row.fromRoom, row.id);
    return { transfer: transferView_(saved0), reversed: false };
  }
  // ---- ย้อนการย้ายที่เสร็จแล้ว ----
  var meta = transferMeta_(row);
  var newTn = findRow_(SHEETS.TENANCIES, String(row.toTenancyId)), oldTn = findRow_(SHEETS.TENANCIES, String(row.fromTenancyId));
  if (!newTn || !oldTn) throw new Error('ไม่พบการเข้าพักของการย้ายห้องนี้ — ย้อนไม่ได้');
  if (newTn.status !== TENANCY_ACTIVE) throw new Error('การเข้าพักห้องใหม่ (' + newTn.room + ') จบไปแล้ว — ย้อนการย้ายห้องไม่ได้');
  if (String(oldTn.movedToTenancyId) !== String(newTn.id)) throw new Error('ข้อมูลการย้ายห้องไม่ตรงกัน — ย้อนไม่ได้');
  var used = transferCarryUsedMap_('');
  var fwd = Array.isArray(meta.forwardedCarry) ? meta.forwardedCarry.map(String) : [];
  var carryRows = transferCarryRows_().filter(function (c) { return String(c.transferId) === String(row.id) || String(c.tenancyId) === String(newTn.id); });
  var usedCarry = carryRows.filter(function (c) { return used[String(c.id)]; })[0];
  if (usedCarry) throw new Error('รายการยกยอด "' + usedCarry.label + '" ถูกใช้ในบิล ' + (used[String(usedCarry.id)].docNo || 'ร่าง') + ' แล้ว — ยกเลิกบิลนั้นก่อนจึงจะย้อนการย้ายห้องได้');
  var inv = readRows_(SHEETS.BILL_INVOICES).filter(function (r) { return String(r.tenancyId) === String(newTn.id) && r.status !== 'ยกเลิก'; })[0];
  if (inv) throw new Error('การเข้าพักห้องใหม่มีบิล ' + (inv.docNo || 'ร่าง') + ' แล้ว — ยกเลิก/ลบบิลก่อนจึงจะย้อนการย้ายห้องได้');
  var pay = readRows_(SHEETS.BILL_PAYMENTS).filter(function (r) { return String(r.payerTenancyId) === String(newTn.id) && r.status !== 'ยกเลิก' && r.status !== 'ปฏิเสธ'; })[0];
  if (pay) throw new Error('การเข้าพักห้องใหม่มีใบเสร็จ/รายการรับเงิน ' + (pay.docNo || 'รอตรวจ') + ' แล้ว — ยกเลิกก่อนจึงจะย้อนการย้ายห้องได้');
  var anyRc = moveOutRows_().filter(function (r) { return String(r.tenancyId) === String(newTn.id) && r.status !== 'ยกเลิก'; })[0];
  if (anyRc) throw new Error('การเข้าพักห้องใหม่มีใบ ' + anyRc.kind + ' ' + (anyRc.docNo || '(ร่าง)') + ' อยู่ในระบบแล้ว — ย้อนการย้ายห้องไม่ได้ (ใบที่มีเลข/ร่างอ้างอิงการเข้าพักนี้ ไม่ลบ)');
  if (hostSheets_().indexOf(SHEETS.SIGN_LINKS) >= 0 && readRows_(SHEETS.SIGN_LINKS).some(function (s) { return String(s.tenancyId) === String(newTn.id); })) throw new Error('การเข้าพักห้องใหม่มีลิงก์เซ็นสัญญาออนไลน์แล้ว — ย้อนการย้ายห้องไม่ได้');
  if (transferScheduledFor_(newTn.id)) throw new Error('การเข้าพักห้องใหม่มีการย้ายห้องต่อที่กำหนดไว้ — ยกเลิกก่อน');
  if (meta.deposit && meta.deposit.refund) throw new Error('บันทึกการคืนเงินประกันของการย้ายนี้ไว้แล้ว — ล้างการบันทึกคืนเงินก่อนจึงจะย้อนได้');
  var clash = tenancyActive_(oldTn.room);
  if (clash) throw new Error('ห้องเดิม (' + oldTn.room + ') มีผู้เช่าคนใหม่เข้าพักแล้ว — ย้อนการย้ายห้องไม่ได้');
  if (hostSheets_().indexOf(SHEETS.BOOKINGS) >= 0 && readRows_(SHEETS.BOOKINGS).some(function (b) { return b.status === 'จอง' && String(b.room) === String(oldTn.room); })) throw new Error('ห้องเดิม (' + oldTn.room + ') มีการจองห้องแล้ว — ย้อนการย้ายห้องไม่ได้ (ยกเลิกการจองก่อน)');
  transferCheckRoomFree_(oldTn.room, '');
  var undo = [];
  try {
    // ลบเลขมิเตอร์ที่การย้ายสร้าง
    undo.push(transferSnapshot_(SHEETS.BILL_METERS, function (m) { return String(m.room) === String(oldTn.room) || String(m.room) === String(newTn.room); }));
    moveOutMeterRowsDelete_(oldTn, meta);
    readRows_(SHEETS.BILL_METERS).filter(function (m) { return (meta.newMeter && Array.isArray(meta.newMeter.ids) ? meta.newMeter.ids : []).indexOf(String(m.id)) >= 0; })
      .sort(function (a, b) { return b._row - a._row; }).forEach(function (m) { deleteRow_(SHEETS.BILL_METERS, m._row, m); });
    (meta.newMeter && Array.isArray(meta.newMeter.prior) ? meta.newMeter.prior : []).forEach(function (pm) {       // คืนเลขตั้งต้นเดิมของห้องใหม่ที่ถูกแก้ทับตอนย้าย
      var cur = findRow_(SHEETS.BILL_METERS, String(pm.id));
      if (cur) updateRow_(SHEETS.BILL_METERS, cur._row, pm); else insertRow_(SHEETS.BILL_METERS, Object.assign({}, pm));
    });
    // สภาพห้อง
    undo.push(transferSnapshot_(SHEETS.ROOM_CONDITIONS, function (c) { return String(c.tenancyId) === String(newTn.id) || (meta.cond && meta.cond.outCreated && String(c.tenancyId) === String(oldTn.id) && c.phase === 'out'); }));
    readRows_(SHEETS.ROOM_CONDITIONS).filter(function (c) { return String(c.tenancyId) === String(newTn.id) || (meta.cond && meta.cond.outCreated && String(c.tenancyId) === String(oldTn.id) && c.phase === 'out'); })
      .sort(function (a, b) { return b._row - a._row; }).forEach(function (c) { deleteRow_(SHEETS.ROOM_CONDITIONS, c._row, c); });
    // รายการยกยอด → ยกเลิก
    undo.push(transferSnapshot_(SHEETS.BILL_CARRY_LINES, function (c) { return String(c.transferId) === String(row.id) || String(c.tenancyId) === String(newTn.id) || fwd.indexOf(String(c.id)) >= 0; }));
    carryRows.forEach(function (c) {          // รายการที่ส่งต่อมาจากการเข้าพักเดิม → คืนให้การเข้าพักเดิม (ไม่ยกเลิก)
      if (fwd.indexOf(String(c.id)) >= 0) updateRow_(SHEETS.BILL_CARRY_LINES, c._row, Object.assign({}, c, { tenancyId: String(oldTn.id), updatedAt: nowIso, updatedBy: by }));
    });
    carryRows.forEach(function (c) { if (fwd.indexOf(String(c.id)) < 0 && c.status !== 'ยกเลิก') updateRow_(SHEETS.BILL_CARRY_LINES, c._row, Object.assign({}, c, { status: 'ยกเลิก', updatedAt: nowIso, updatedBy: by, note: 'ยกเลิกการย้ายห้อง' })); });
    // ร่างใบ RI/RD ของการเข้าพักเดิมที่ถูกยกเลิกอัตโนมัติตอนย้าย → กู้คืนเป็นร่าง · การเข้าพักห้องใหม่ → ลบ
    undo.push(transferSnapshot_(SHEETS.MOVEIN_RECEIPTS, function (r) { return String(r.tenancyId) === String(oldTn.id); }, true));
    (Array.isArray(meta.cancelledDrafts) ? meta.cancelledDrafts : []).forEach(function (d0) {
      var cur = findRow_(SHEETS.MOVEIN_RECEIPTS, String(d0.id));
      if (cur && cur.status === 'ยกเลิก' && !cur.docNo) updateRow_(SHEETS.MOVEIN_RECEIPTS, cur._row, d0);
    });
    var newBefore = newTn;
    transferDropNew_(newTn.id, true, by);      // จบแบบว่างเปล่า (ไม่ลบแถว) — ออกจากสายย้ายห้อง/ประวัติ/บิล/รายงาน
    undo.push(function () { var c = findRow_(SHEETS.TENANCIES, newBefore.id); if (c) updateRow_(SHEETS.TENANCIES, c._row, newBefore); tenancySyncRoomRow_(newBefore.room); });
    // การเข้าพักห้องเดิมกลับมา active
    var oldBefore = oldTn;
    var restored = updateRow_(SHEETS.TENANCIES, oldTn._row, Object.assign({}, oldTn, {
      status: TENANCY_ACTIVE, moveOutDate: '', endReason: '', movedToTenancyId: '', updatedAt: nowIso, updatedBy: by,
      history: tenPush_(oldTn, { at: nowIso, by: by, action: 'ยกเลิกการย้ายห้อง — เปิดการเข้าพักกลับมา', reason: reason })
    }));
    undo.push(function () { var c = findRow_(SHEETS.TENANCIES, oldBefore.id); if (c) updateRow_(SHEETS.TENANCIES, c._row, oldBefore); tenancySyncRoomRow_(oldBefore.room); });
    tenancySyncRoomRow_(restored.room);
    tenancySyncRoomRow_(newBefore.room);
  } catch (e) {
    transferUndoAll_(undo);
    throw e;
  }
  var saved = updateRow_(SHEETS.ROOM_TRANSFERS, row._row, Object.assign({}, row, {
    status: 'ยกเลิก', cancelReason: reason, cancelledBy: by, cancelledAt: nowIso, updatedAt: nowIso,
    history: transferPush_(row, { at: nowIso, by: by, action: 'ยกเลิกการย้ายห้อง (ย้อนทั้งชุด)', reason: reason })
  }));
  try { logActivity_('ยกเลิกการย้ายห้อง', row.fromRoom, row.id + ' · ' + reason); } catch (eL) { console.error('transfer log -> ' + eL); }
  return { transfer: transferView_(saved), reversed: true, tenancy: tenancyView_(findRow_(SHEETS.TENANCIES, oldTn.id), tenantMap_(), p.role, todayIso_(), tenancyWarnDays_()) };
}

/* ------------------------------------------------------------------ */
/*  คำสั่ง: บันทึกคืนเงินประกัน · แก้รายการยกยอด                              */
/* ------------------------------------------------------------------ */

/** p = { id, date, channel, note, clear?, by, role } — บันทึกว่าคืนเงินประกันส่วนต่างให้ผู้เช่าแล้ว (ไม่ลง Finance · ไม่มีเลขเอกสาร) · clear = ล้างการบันทึก */
function transferRefund_(p) {
  requireBillHost_();
  p = p || {};
  transferAdmin_(p.role);
  var row = findRow_(SHEETS.ROOM_TRANSFERS, String(p.id || ''));
  if (!row) throw new Error('ไม่พบการย้ายห้องนี้');
  if (row.status !== 'เสร็จ') throw new Error('บันทึกการคืนเงินได้เฉพาะการย้ายห้องที่เสร็จแล้ว');
  var meta = transferMeta_(row), dep = meta.deposit || {};
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  if (p.clear === true || p.clear === 'true') {
    if (!dep.refund) throw new Error('ยังไม่มีการบันทึกคืนเงินให้ล้าง');
    dep.refund = null;
  } else {
    if (!(Math.round(billNum_(dep.refundSatang)) > 0)) throw new Error('การย้ายห้องนี้ไม่มียอดเงินประกันที่ต้องคืนผู้เช่า');
    dep.refund = transferCleanRefund_({ date: p.date, channel: p.channel, note: p.note }, todayIso_(), by);
  }
  meta.deposit = dep;
  var saved = updateRow_(SHEETS.ROOM_TRANSFERS, row._row, Object.assign({}, row, {
    meta: JSON.stringify(meta), updatedAt: nowIso,
    history: transferPush_(row, { at: nowIso, by: by, action: dep.refund ? 'บันทึกคืนเงินประกัน' : 'ล้างการบันทึกคืนเงินประกัน' })
  }));
  try { logActivity_(dep.refund ? 'บันทึกคืนเงินประกัน (ย้ายห้อง)' : 'ล้างบันทึกคืนเงินประกัน (ย้ายห้อง)', row.fromRoom, row.id); } catch (e) { console.error('transfer log -> ' + e); }
  return { transfer: transferView_(saved) };
}

/**
 * p = { input: { id? | (tenancyId, label, amountSatang), label?, amountSatang?, delete? }, by, role }
 * แก้/ลบ (ยกเลิก) รายการยกยอดที่ยังรอ · เพิ่มรายการเอง (ชนิด manual) ให้การเข้าพักที่ย้ายห้องมา · รายการที่บิลอ้างแล้ว (ร่าง/ออกแล้ว) แก้ในบิลแทน
 */
function transferCarrySave_(p) {
  requireBillHost_();
  p = p || {};
  transferAdmin_(p.role);
  var inp = p.input || {}, by = String(p.by || ''), nowIso = new Date().toISOString();
  var row = inp.id ? findRow_(SHEETS.BILL_CARRY_LINES, String(inp.id)) : null;
  if (inp.id && !row) throw new Error('ไม่พบรายการยกยอดนี้');
  var used = transferCarryUsedMap_('');
  if (row) {
    if (row.status !== 'รอ') throw new Error('รายการยกยอดนี้ยกเลิกแล้ว — แก้ไม่ได้');
    if (used[String(row.id)]) throw new Error('รายการนี้ถูกใช้ในบิล ' + (used[String(row.id)].docNo || 'ร่าง') + ' แล้ว — แก้ในบิลแทน (หรือยกเลิกบิลก่อน)');
    var saved;
    if (inp.delete === true || inp.delete === 'true') {
      saved = updateRow_(SHEETS.BILL_CARRY_LINES, row._row, Object.assign({}, row, { status: 'ยกเลิก', updatedAt: nowIso, updatedBy: by }));
      logActivity_('ลบรายการยกยอด', String(row.tenancyId), row.id + ' · ' + row.label);
    } else {
      var label = inp.label === undefined || inp.label === null ? String(row.label) : billCleanText_(inp.label, 'ชื่อรายการ', TRANSFER_LABEL_MAX, true);
      var amount = inp.amountSatang === undefined || inp.amountSatang === null || inp.amountSatang === '' ? Math.round(billNum_(row.amountSatang)) : transferCleanCarrySatang_(String(row.key), inp.amountSatang);
      saved = updateRow_(SHEETS.BILL_CARRY_LINES, row._row, Object.assign({}, row, { label: label, amountSatang: amount, updatedAt: nowIso, updatedBy: by }));
      logActivity_('แก้รายการยกยอด', String(row.tenancyId), row.id + ' · ' + amount);
    }
    return { carry: transferCarryView_(saved, used) };
  }
  var tn = findRow_(SHEETS.TENANCIES, String(inp.tenancyId || ''));
  if (!tn) throw new Error('ไม่พบการเข้าพัก');
  if (tn.status !== TENANCY_ACTIVE || !String(tn.movedFromTenancyId || '')) throw new Error('เพิ่มรายการยกยอดได้เฉพาะการเข้าพักที่ยังอยู่และย้ายห้องมา');
  var done = transferDoneInto_(tn.id);
  var key = 'manual', amt = transferCleanCarrySatang_(key, inp.amountSatang);
  var ins = insertRow_(SHEETS.BILL_CARRY_LINES, {
    id: uid_('CL'), tenancyId: String(tn.id), transferId: done ? String(done.id) : '', key: key, label: billCleanText_(inp.label, 'ชื่อรายการ', TRANSFER_LABEL_MAX, true), amountSatang: amt, status: 'รอ', note: '',
    createdAt: nowIso, createdBy: by, updatedAt: nowIso, updatedBy: by
  });
  logActivity_('เพิ่มรายการยกยอด', String(tn.room), ins.id + ' · ' + amt);
  return { carry: transferCarryView_(ins, used) };
}

/* ------------------------------------------------------------------ */
/*  สายการย้ายห้อง (เฟส 2f ขั้น 3): การเข้าพักในสายเดียวกัน = ฝ่ายเดียวกัน       */
/* ------------------------------------------------------------------ */

var TRANSFER_CHAIN_CACHE_ = null;
function transferChainReset_() { TRANSFER_CHAIN_CACHE_ = null; }

/**
 * ดัชนีสาย: { from: {id: การเข้าพักก่อนหน้า}, to: {id: การเข้าพักถัดไป}, info: {id: {room, status}} } เฉพาะแถวที่มีลิงก์ย้ายห้อง
 * จำไว้สั้น ๆ (จำนวนแถว + 2 วินาที) เพราะถูกเรียกต่อบิลหลายครั้ง · ผู้ย้าย/ยกเลิกย้ายเรียก transferChainReset_
 */
function transferChainIndex_() {
  var empty = { from: {}, to: {}, info: {}, any: false };
  if (hostSheets_().indexOf(SHEETS.TENANCIES) < 0) return empty;
  var n = ensureSheet_(SHEETS.TENANCIES).getLastRow(), now = Date.now(), c = TRANSFER_CHAIN_CACHE_;
  if (c && c.n === n && now - c.at < 2000) return c.idx;
  var idx = { from: {}, to: {}, info: {}, any: false };
  readRows_(SHEETS.TENANCIES).forEach(function (t) {
    var f = String(t.movedFromTenancyId || ''), to = String(t.movedToTenancyId || '');
    if (!f && !to) return;
    idx.any = true;
    var id = String(t.id);
    idx.info[id] = { room: String(t.room), status: String(t.status) };
    if (f) { idx.from[id] = f; if (!idx.to[f]) idx.to[f] = id; }
    if (to) { idx.to[id] = to; if (!idx.from[to]) idx.from[to] = id; }
  });
  TRANSFER_CHAIN_CACHE_ = { n: n, at: now, idx: idx };
  return idx;
}

/** anc เป็นการเข้าพักก่อนหน้า (ย้ายห้องต่อกันมา) ของ id หรือไม่ */
function transferChainAncestor_(anc, id) {
  anc = String(anc || ''); id = String(id || '');
  if (!anc || !id || anc === id) return false;
  var idx = transferChainIndex_();
  if (!idx.any) return false;
  var cur = id, guard = 0;
  while (idx.from[cur] && guard++ < 50) { cur = idx.from[cur]; if (cur === anc) return true; }
  return false;
}

/** การเข้าพักสองรหัส (ต่างกัน) อยู่ในสายย้ายห้องเดียวกันหรือไม่ */
function transferChainSame_(a, b) {
  return transferChainAncestor_(a, b) || transferChainAncestor_(b, a);
}

/** การเข้าพักนี้มีการเข้าพักถัดไปในสาย (ย้ายห้องต่อไปแล้ว) หรือไม่ */
function transferChainHasDescendant_(tenancyId) {
  var idx = transferChainIndex_(), id = String(tenancyId || '');
  return !!(id && idx.any && idx.to[id]);
}

/**
 * ห้องของการเข้าพักสุดท้ายในสาย (ไม่ว่ายัง active หรือจบแล้ว) เมื่ออยู่คนละห้องกับของ tenancyId · ไม่มีการเข้าพักถัดไป/ห้องเดียวกัน → ''
 * ใช้ตัดสินว่ายอดค้าง/เครดิตของฝ่ายนี้ไปแสดงที่ห้องไหน
 */
function transferChainActiveRoom_(tenancyId) {
  var idx = transferChainIndex_(), id = String(tenancyId || '');
  if (!id || !idx.any || !idx.to[id]) return '';
  var cur = id, guard = 0;
  while (idx.to[cur] && guard++ < 50) cur = idx.to[cur];
  var last = idx.info[cur], own = idx.info[id];
  return last && cur !== id && (!own || own.room !== last.room) ? last.room : '';
}

/* ------------------------------------------------------------------ */
/*  รายการยกยอดที่ค้างเมื่อการเข้าพักจบด้วยการย้ายออก (2e)                       */
/* ------------------------------------------------------------------ */

/** รายการยกยอดที่รอของการเข้าพัก → บรรทัดใบ RO (key carry_<id> · ติดลบได้เฉพาะลดเงินประกัน/รายการเอง) */
function transferCarryMoveOutLines_(tn) {
  if (!tn || hostSheets_().indexOf(SHEETS.BILL_CARRY_LINES) < 0) return [];
  return transferCarryPending_(tn.id, '').map(function (c) { return { key: 'carry_' + c.id, label: String(c.label), satang: Math.round(billNum_(c.amountSatang)) }; });
}

/** บรรทัด carry_ ในใบ RO ที่ยืนยัน → รายการยกยอดเป็น "ใช้ในใบย้ายออก" (note = รหัสใบ) */
function transferCarryMarkUsed_(lines, roId, by) {
  var nowIso = new Date().toISOString();
  (Array.isArray(lines) ? lines : []).forEach(function (l) {
    var m = /^carry_(.+)$/.exec(String(l && l.key));
    if (!m) return;
    var c = findRow_(SHEETS.BILL_CARRY_LINES, m[1]);
    if (c && c.status === 'รอ') updateRow_(SHEETS.BILL_CARRY_LINES, c._row, Object.assign({}, c, { status: 'ใช้ในใบย้ายออก', note: String(roId), updatedAt: nowIso, updatedBy: String(by || '') }));
  });
}

/** ยกเลิกใบ RO → รายการยกยอดที่ใบนี้ใช้กลับเป็นรอ */
function transferCarryRelease_(roId, by) {
  if (hostSheets_().indexOf(SHEETS.BILL_CARRY_LINES) < 0) return;
  var nowIso = new Date().toISOString();
  transferCarryRows_().forEach(function (c) {
    if (c.status === 'ใช้ในใบย้ายออก' && String(c.note) === String(roId)) updateRow_(SHEETS.BILL_CARRY_LINES, c._row, Object.assign({}, c, { status: 'รอ', note: '', updatedAt: nowIso, updatedBy: String(by || '') }));
  });
}

/** ประวัติห้องของสายย้ายห้อง (เก่า → ใหม่) ของการเข้าพัก · ไม่มีลิงก์ย้ายห้อง = [] */
function transferChainHistory_(tn) {
  var idx = transferChainIndex_(), id = String(tn.id);
  if (!idx.any || (!idx.from[id] && !idx.to[id])) return [];
  var first = id, guard = 0;
  while (idx.from[first] && guard++ < 50) first = idx.from[first];
  var out = [], cur = first;
  guard = 0;
  while (cur && guard++ < 50) {
    var t = findRow_(SHEETS.TENANCIES, cur);
    if (!t) break;
    out.push({ id: String(t.id), room: String(t.room), moveInDate: tenText_(t.moveInDate), moveOutDate: tenText_(t.moveOutDate), status: String(t.status), current: String(t.id) === id });
    cur = idx.to[cur] || '';
  }
  return out.length > 1 ? out : [];
}

/** การเข้าพักห้องใหม่ที่ถูกย้อน/พังกลางทาง: ไม่มีใบมีเลข (และไม่บังคับ) = ลบแถว · ไม่งั้นจบแบบว่างเปล่า (endReason ยกเลิกการย้ายห้อง · ตัดจากสายย้ายห้อง) */
function transferDropNew_(newId, forceEnd, by) {
  var c = findRow_(SHEETS.TENANCIES, String(newId));
  if (!c) return;
  var numbered = moveOutRows_().some(function (r) { return String(r.tenancyId) === String(newId) && r.docNo; });
  if (!forceEnd && !numbered) deleteRow_(SHEETS.TENANCIES, c._row, c);
  else {
    var nowIso = new Date().toISOString();
    updateRow_(SHEETS.TENANCIES, c._row, Object.assign({}, c, {
      status: TENANCY_ENDED, moveOutDate: tenText_(c.moveInDate), endReason: TENANCY_VOID_REASON, movedFromTenancyId: '', movedToTenancyId: '', updatedAt: nowIso, updatedBy: String(by || ''),
      history: tenPush_(c, { at: nowIso, by: String(by || ''), action: 'ยกเลิกการย้ายห้อง — การเข้าพักนี้เป็นโมฆะ' })
    }));
  }
  tenancySyncRoomRow_(c.room);
}

/** ส่วนต่างเงินประกัน (เลือก "ลดในบิลถัดไป") ที่ยังรอหักบิล · สตางค์ */
function transferOffsetPayments_(row) {
  var marker = transferOffsetMarker_(row);
  return readRows_(SHEETS.BILL_PAYMENTS).filter(function (r) {
    return r.status === 'ยืนยันแล้ว' && r.channel === MOVEOUT_DEDUCT_CHANNEL && String(r.payerTenancyId) === String(row.toTenancyId) && String(r.note || '').indexOf(marker) >= 0;
  });
}
function transferOffsetMarker_(row) { return '[ส่วนต่างเงินประกัน ' + row.id + ']'; }
/** คำนวณจากใบ RC ที่ยืนยันอยู่จริง (ยกเลิก RC แล้วส่วนต่างกลับมารอหัก) — ไม่เก็บยอดที่หักไว้ซ้ำ */
function transferOffsetPending_(row) {
  var dep = transferMeta_(row).deposit || {}, left = Math.round(billNum_(dep.offsetSatang));
  if (left <= 0) return 0;
  transferOffsetPayments_(row).forEach(function (r) { left -= Math.round(billNum_(r.amount)); });
  return Math.max(0, left);
}

/**
 * p = { id (การย้ายห้อง), invoiceId, satang, by, role } — หักส่วนต่างเงินประกันจากบิลค้างของสายนี้: ออก RC ช่องทาง หักเงินประกัน (ใช้ moveOutDeduct_ ของ 2e เป๊ะ — นับเป็นรายรับค่าเช่าวันที่ออก RC · เงินประกันที่ถือลดลงตามนั้น)
 */
function transferOffset_(p) {
  requireBillHost_();
  p = p || {};
  transferAdmin_(p.role);
  var row = findRow_(SHEETS.ROOM_TRANSFERS, String(p.id || ''));
  if (!row) throw new Error('ไม่พบการย้ายห้องนี้');
  if (row.status !== 'เสร็จ') throw new Error('หักส่วนต่างเงินประกันได้เฉพาะการย้ายห้องที่เสร็จแล้ว');
  var pending = transferOffsetPending_(row);
  if (pending <= 0) throw new Error('การย้ายห้องนี้ไม่มีส่วนต่างเงินประกันรอหักบิล');
  var newTn = findRow_(SHEETS.TENANCIES, String(row.toTenancyId));
  if (!newTn || newTn.status !== TENANCY_ACTIVE) throw new Error('การเข้าพักห้องใหม่จบไปแล้ว — หักบิลจากเงินประกันไม่ได้');
  var satang = billPayCleanAmount_(p.satang);
  if (satang > pending) throw new Error('หักเกินส่วนต่างที่รอหัก (เหลือ ' + billMoneyText_(pending) + ' บาท)');
  var res = moveOutDeduct_({ tenancyId: newTn.id, invoiceId: p.invoiceId, satang: satang, by: p.by, role: p.role, note: 'หักส่วนต่างเงินประกัน ห้อง ' + newTn.room + ' ' + transferOffsetMarker_(row) });      // ยอดที่หักอ่านจาก RC นี้โดยตรง (ไม่เก็บใน meta)
  var nowIso = new Date().toISOString();
  var saved = updateRow_(SHEETS.ROOM_TRANSFERS, row._row, Object.assign({}, row, {
    updatedAt: nowIso, history: transferPush_(row, { at: nowIso, by: String(p.by || ''), action: 'หักส่วนต่างเงินประกันจากบิล', satang: satang, docNo: String(res.payment.docNo || '') })
  }));
  return { transfer: transferView_(saved), payment: res.payment };
}


/* ══════════════════════════════════════════════════════════════
   MoveInWizard.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * MoveInWizard.gs — ตัวช่วยของหน้าต่าง "เข้าพักรายเดือน" (เฟส 2c ขั้น D)
 * ไม่มีตารางใหม่: ความคืบหน้าของแต่ละขั้นอ่านจากข้อมูลจริง (การเข้าพัก · มิเตอร์ตั้งต้น · สภาพห้อง · ใบ RI/RD) จึงเปิดห้องใหม่แล้วทำต่อได้
 *  - movein.prefill   อ่านอย่างเดียว (ผู้แก้ไขขึ้นไป): ค่าเช่า/ค่าบริการของห้อง → บรรทัดตั้งต้นของใบ RI · สถานะแต่ละขั้น
 *  - movein.meter.save เลขมิเตอร์แรกเข้า → BillMeters ชนิด "ตั้งต้น" เดือนของวันเข้าพัก (ผ่าน saveBillMeters_ เหมือนหน้าจดมิเตอร์) + ข้อความในการเข้าพัก
 */

var MOVEIN_METER_REASON = 'เลขมิเตอร์แรกเข้า (ขั้นตอนเข้าพัก)';

/** จุดมิเตอร์ตั้งต้นของการเข้าพัก (ไฟ/น้ำ) ของเดือนที่เข้าพัก → { month, elec, water } (null = ยังไม่ได้ใส่) */
function moveInMeterState_(tn) {
  var month = String(tn.moveInDate || '').slice(0, 7);
  var out = { month: BILL_MONTH_RE.test(month) ? month : '', elec: null, water: null };
  if (!out.month) return out;
  readRows_(SHEETS.BILL_METERS).forEach(function (m) {
    if (String(m.room) !== String(tn.room) || String(m.month) !== out.month || m.type !== 'ตั้งต้น') return;
    var o = { id: m.id, value: billMeterHasValue_(m.value) ? Number(m.value) : null, readAt: String(m.readAt || ''), updatedAt: String(m.updatedAt || '') };
    if (m.kind === 'ไฟ') out.elec = o; else if (m.kind === 'น้ำ') out.water = o;
  });
  return out;
}

/** บรรทัดตั้งต้นของใบ RI จากตั้งค่าห้อง: ค่าเช่า · เฟอร์นิเจอร์ · ค่าบริการ/ส่วนลดที่ผูกกับห้อง (คิดเต็มเดือน — แก้ในหน้าจอได้) */
function moveInRiLines_(room, month) {
  var br = null;
  readRows_(SHEETS.BILL_ROOMS).forEach(function (r) { if (String(r.room) === String(room)) br = r; });
  var label = billInvMonthLabel_(month);
  var lines = [], rent = br ? bahtToSatang_(br.rentRoom) : 0, furn = br ? bahtToSatang_(br.rentFurniture) : 0;
  if (rent > 0) lines.push({ key: 'rent', label: 'ค่าเช่าห้อง ' + room + ' เดือน ' + label, satang: rent });
  if (furn > 0) lines.push({ key: 'furniture', label: 'ค่าเฟอร์นิเจอร์ห้อง ' + room + ' เดือน ' + label, satang: furn });
  var services = {}, all = {};
  readRows_(SHEETS.BILL_SERVICES).forEach(function (s) { all[String(s.id)] = s; if (s.active !== false) services[String(s.id)] = s; });
  var sl = [];
  billInvServiceLines_(String(room), services, all, readRows_(SHEETS.BILL_ROOM_SERVICES), sl, []);
  sl.forEach(function (l) { if (l.satang) lines.push({ key: l.key, label: l.label, satang: l.satang }); });
  return { configured: !!br, rentSatang: rent, furnitureSatang: furn, accountId: br ? String(br.accountId || '') : '', waterUnits: !!(br && br.waterMethod && billMethodUsesUnits_(br.waterMethod)), lines: lines };
}

/** p = { room?, tenancyId?, role } — ผู้แก้ไขขึ้นไป · ไม่มีการเข้าพัก = ห้องว่าง (tenancy: null) */
function moveInPrefill_(p) {
  requireBillHost_();
  p = p || {};
  if (roleRank_(p.role) < roleRank_(ROLE.EDITOR)) throw new Error('บัญชีนี้เปิดดูได้อย่างเดียว');
  var tn = null, bkRow = null;
  if (p.tenancyId) { tn = findRow_(SHEETS.TENANCIES, String(p.tenancyId)); if (!tn) throw new Error('ไม่พบการเข้าพักนี้'); }
  var room = tn ? String(tn.room) : cleanRoom_(p.room, true);
  if (!tn && ROOMS.indexOf(room) < 0 && !findRow_(SHEETS.ROOMS, room, 'room')) throw new Error('ห้อง ' + room + ': ไม่พบห้องนี้ในทะเบียนห้อง');
  if (!tn && p.bookingId) bkRow = bookingCheckConvert_(String(p.bookingId), room, '');   // เข้าพักจากการจอง: ห้องต้องว่าง + การจองยัง "จอง"
  if (!tn) tn = tenancyActive_(room);
  var month = tn ? String(tn.moveInDate || '').slice(0, 7) : '';
  var cfg = moveInRiLines_(room, BILL_MONTH_RE.test(month) ? month : todayIso_().slice(0, 7));
  if (tn && !bkRow && hostSheets_().indexOf(SHEETS.BOOKINGS) >= 0) bkRow = readRows_(SHEETS.BOOKINGS).filter(function (x) { return String(x.tenancyId) === String(tn.id); })[0] || null;
  var out = { booking: bkRow ? bookingConvertInfo_(bkRow, tn, p.role) : null, room: room, tenancy: null, month: BILL_MONTH_RE.test(month) ? month : '', cfg: cfg, meters: null, condition: { saved: false, updatedAt: '' }, receipts: [], steps: { tenant: false, contract: false, meter: false, condition: false, riDraft: false, rdDraft: false, riIssued: false, rdIssued: false } };
  if (!tn) return out;
  out.tenancy = tenancyView_(tn, tenantMap_(), p.role, todayIso_(), tenancyWarnDays_());
  out.meters = moveInMeterState_(tn);
  var rc = roomCondFind_(tn.id, 'in');
  out.condition = { saved: !!rc, updatedAt: rc ? String(rc.updatedAt || '') : '' };
  out.receipts = moveInList_({ tenancyId: tn.id, role: p.role }).receipts;
  var live = function (kind) { return out.receipts.filter(function (r) { return r.kind === kind && r.status !== 'ยกเลิก'; })[0] || null; };
  var ri = live('RI'), rd = live('RD');
  out.steps = {
    tenant: true, contract: true, meter: !!(out.meters.elec || out.meters.water), condition: !!rc,
    riDraft: !!(ri && ri.status === 'รอชำระ'), rdDraft: !!(rd && rd.status === 'รอชำระ'), riIssued: !!(ri && ri.status === 'ออกแล้ว'), rdIssued: !!(rd && rd.status === 'ออกแล้ว')
  };
  return out;
}

/**
 * p = { tenancyId, elec?, water?, by, role } — ผู้แก้ไขขึ้นไป · เลขว่าง = ไม่แตะจุดนั้น · ต้องมีวันที่เข้าพักก่อน
 * เขียนผ่าน saveBillMeters_ (ตรวจเลข/วัน/ประวัติเหมือนหน้าจดมิเตอร์) แล้วจดข้อความลงการเข้าพัก (meterElecIn/meterWaterIn)
 */
function moveInMeters_(p) {
  requireBillHost_();
  p = p || {};
  if (roleRank_(p.role) < roleRank_(ROLE.EDITOR)) throw new Error('บัญชีนี้เปิดดูได้อย่างเดียว จึงแก้ไขข้อมูลไม่ได้');
  var tn = findRow_(SHEETS.TENANCIES, String(p.tenancyId || ''));
  if (!tn) throw new Error('ไม่พบการเข้าพักนี้');
  if (!tenIsDate_(tn.moveInDate)) throw new Error('ยังไม่มีวันที่เข้าพัก — บันทึกขั้นสัญญาก่อน');
  var month = String(tn.moveInDate).slice(0, 7), cur = moveInMeterState_(tn);
  var want = [['ไฟ', 'elec', 'เลขมิเตอร์ไฟฟ้า'], ['น้ำ', 'water', 'เลขมิเตอร์น้ำ']].map(function (k) {
    return { kind: k[0], key: k[1], label: k[2], value: billMeterCleanInt_(p[k[1]], k[2]) };
  }).filter(function (k) { return k.value !== null; });
  if (!want.length) throw new Error('ใส่เลขมิเตอร์อย่างน้อย 1 ชนิด');
  var entries = want.map(function (k) {
    var old = cur[k.key];
    return { room: String(tn.room), kind: k.kind, month: month, type: 'ตั้งต้น', value: k.value, readAt: String(tn.moveInDate), base: old ? old.updatedAt : '', reason: MOVEIN_METER_REASON, note: MOVEIN_METER_REASON };
  });
  var res = saveBillMeters_({ entries: entries, by: String(p.by || ''), role: p.role });
  var bad = (res.results || []).filter(function (r) { return !r.ok; })[0];
  if (bad) throw new Error(bad.error || 'บันทึกเลขมิเตอร์ไม่สำเร็จ');
  var patch = { id: tn.id };
  want.forEach(function (k) { patch[k.key === 'elec' ? 'meterElecIn' : 'meterWaterIn'] = String(k.value); });
  tenancySave_({ record: patch }, p.role, String(p.by || ''));
  return { meters: moveInMeterState_(findRow_(SHEETS.TENANCIES, tn.id)) };
}


/* ══════════════════════════════════════════════════════════════
   RoomCondition.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * RoomCondition.gs — บันทึกสภาพห้อง (แนบท้ายสัญญา) (เฟส 2c ส่วน E)
 * รายการทรัพย์สินกลางอยู่ในค่าตั้ง room_asset_items (JSON รายชื่อ · เจ้าของแก้ในตั้งค่าหอพัก) · บันทึกจริงอยู่ในตาราง RoomConditions
 * (Cloudflare อย่างเดียว · อยู่ใน BILL_SHEETS จึงเข้าไฟล์สำรอง) · หนึ่งแถวต่อ (การเข้าพัก, phase) · phase 'in' = ตอนเข้า · 'out' = ตอนย้ายออก (เฟส 2e)
 * รูปถ่ายใช้ที่เก็บรูปเดิม (billFile.save → รหัสรูป) ย่อที่เบราว์เซอร์ไม่เกิน 400 KB · รหัสรูปอยู่ในแถว จึงถูกนับในการสแกนรูปกำพร้า (billImageRefsAmong_)
 * ไม่มีข้อมูลส่วนบุคคลของผู้เช่าในบันทึก — ชื่อผู้เช่าส่งให้เฉพาะผู้แก้ไขขึ้นไปตอนอ่านเพื่อพิมพ์
 */

var ROOM_COND_PHASES = ['in', 'out'];
var ROOM_COND_ITEMS_MAX = 80;
var ROOM_COND_LABEL_MAX = 60;
var ROOM_COND_NOTE_MAX = 200;
var ROOM_COND_PHOTOS_MAX = 5;
var ROOM_COND_HISTORY_MAX = 30;
var ROOM_COND_PHOTO_RE = /^[A-Za-z0-9_-]{4,60}$/;

/**
 * รายชื่อทรัพย์สิน: รับอาร์เรย์ · ข้อความ JSON อาร์เรย์ · หรือข้อความหนึ่งบรรทัดต่อหนึ่งรายการ → อาร์เรย์ชื่อที่ไม่ซ้ำ (เว้นว่าง/ซ้ำถูกตัดทิ้ง)
 * เกินจำนวน/ยาวเกิน → error
 */
function roomCondCleanLabels_(v) {
  var list;
  if (Array.isArray(v)) list = v;
  else {
    var s = String(v === null || v === undefined ? '' : v).replace(/^\s+|\s+$/g, '');
    if (s.charAt(0) === '[') {
      try { list = JSON.parse(s); } catch (e) { throw new Error('รายการทรัพย์สิน: รูปแบบไม่ถูกต้อง'); }
      if (!Array.isArray(list)) throw new Error('รายการทรัพย์สิน: รูปแบบไม่ถูกต้อง');
    } else list = s.split(/\r?\n/);
  }
  var out = [], seen = {};
  list.forEach(function (x) {
    if (typeof x !== 'string') throw new Error('รายการทรัพย์สิน: ต้องเป็นข้อความ');
    var t = x.replace(/\s+/g, ' ').replace(/^ | $/g, '');
    if (!t || seen[t]) return;
    if (t.length > ROOM_COND_LABEL_MAX) throw new Error('รายการทรัพย์สิน: ชื่อยาวเกินไป (ไม่เกิน ' + ROOM_COND_LABEL_MAX + ' ตัวอักษร)');
    seen[t] = true; out.push(t);
  });
  if (out.length > ROOM_COND_ITEMS_MAX) throw new Error('รายการทรัพย์สิน: มีได้ไม่เกิน ' + ROOM_COND_ITEMS_MAX + ' รายการ');
  return out;
}

/** รายการทรัพย์สินกลางที่ตั้งไว้ (ว่าง/เสีย → ใช้ค่าเริ่มต้นจาก DEFAULT_SETTINGS) */
function roomAssetItems_() {
  var list = [];
  try { list = roomCondCleanLabels_(billBuildingValues_().room_asset_items); } catch (e) { list = []; }
  if (!list.length) {
    var d = DEFAULT_SETTINGS.filter(function (x) { return x.key === 'room_asset_items'; })[0];
    list = d ? roomCondCleanLabels_(d.value) : [];
  }
  return list;
}

function roomCondBlank_(labels) {
  return labels.map(function (l) { return { label: l, present: true, ok: true, note: '', photos: [] }; });
}

function roomCondPush_(row, entry) {
  var hist = billInvParse_(row ? row.history : '', []);
  if (!Array.isArray(hist)) hist = [];
  hist.push(entry);
  return JSON.stringify(hist.length > ROOM_COND_HISTORY_MAX ? hist.slice(hist.length - ROOM_COND_HISTORY_MAX) : hist);
}

/** ตรวจรายการที่ส่งมาบันทึก → [{label, present, ok, note, photos}] */
function roomCondCleanItems_(v) {
  var list = Array.isArray(v) ? v : billInvParse_(v, null);
  if (!Array.isArray(list) || !list.length) throw new Error('บันทึกสภาพห้อง: ต้องมีรายการอย่างน้อย 1 รายการ');
  if (list.length > ROOM_COND_ITEMS_MAX) throw new Error('บันทึกสภาพห้อง: มีได้ไม่เกิน ' + ROOM_COND_ITEMS_MAX + ' รายการ');
  var out = [], seen = {};
  list.forEach(function (x, i) {
    x = x || {};
    var label = billCleanText_(x.label, 'รายการที่ ' + (i + 1) + ' ชื่อ', ROOM_COND_LABEL_MAX, true);
    if (seen[label]) throw new Error('บันทึกสภาพห้อง: รายการ "' + label + '" ซ้ำกัน');
    seen[label] = true;
    var photos = Array.isArray(x.photos) ? x.photos : [];
    if (photos.length > ROOM_COND_PHOTOS_MAX) throw new Error(label + ': แนบรูปได้ไม่เกิน ' + ROOM_COND_PHOTOS_MAX + ' รูป');
    photos = photos.map(function (p) {
      p = String(p === null || p === undefined ? '' : p).trim();
      if (!ROOM_COND_PHOTO_RE.test(p)) throw new Error(label + ': รหัสรูปไม่ถูกต้อง');
      return p;
    });
    out.push({
      label: label, present: x.present === true || x.present === 'true', ok: x.ok === true || x.ok === 'true',
      note: billCleanText_(x.note, label + ' หมายเหตุ', ROOM_COND_NOTE_MAX, false), photos: photos
    });
  });
  return out;
}

function roomCondView_(r, canEdit) {
  var items = billInvParse_(r.items, []);
  if (!Array.isArray(items)) items = [];
  if (!canEdit) items = items.map(function (x) { return { label: x.label, present: x.present === true, ok: x.ok === true, note: x.note || '', photos: [] }; });
  return {
    id: r.id, tenancyId: String(r.tenancyId), room: String(r.room), phase: r.phase, items: items,
    recordedAt: String(r.recordedAt || ''), recordedBy: canEdit ? String(r.recordedBy || '') : '', updatedAt: String(r.updatedAt || '')
  };
}

function roomCondFind_(tenancyId, phase) {
  return readRows_(SHEETS.ROOM_CONDITIONS).filter(function (r) { return String(r.tenancyId) === String(tenancyId) && r.phase === phase; })[0] || null;
}

function roomCondPhase_(v) {
  var ph = String(v === undefined || v === null || v === '' ? 'in' : v).trim();
  if (ROOM_COND_PHASES.indexOf(ph) < 0) throw new Error('ช่วงบันทึก: ต้องเป็น in หรือ out');
  return ph;
}

/**
 * p = { tenancyId, phase?: 'in'|'out', role } → { record|null, items (บันทึกจริงถ้ามี ไม่งั้นรายการกลางที่ยังไม่บันทึก), saved, room, tenant, header }
 * ผู้ดูอย่างเดียว: ไม่มีชื่อผู้เช่า/ผู้บันทึก/รูป/หัวเอกสาร
 */
function roomCondGet_(p) {
  requireBillHost_();
  p = p || {};
  var tn = findRow_(SHEETS.TENANCIES, String(p.tenancyId || ''));
  if (!tn) throw new Error('ไม่พบการเข้าพักนี้');
  var phase = roomCondPhase_(p.phase);
  var canEdit = roleRank_(p.role) >= roleRank_(ROLE.EDITOR);
  var rec = roomCondFind_(tn.id, phase);
  var view = rec ? roomCondView_(rec, canEdit) : null;
  var tenant = '';
  if (canEdit) { var t = findRow_(SHEETS.TENANTS, tn.tenantId); tenant = t ? String(t.name || '') : ''; }
  return {
    tenancyId: String(tn.id), room: String(tn.room), phase: phase, saved: !!rec, record: view,
    items: view ? view.items : roomCondBlank_(roomAssetItems_()),
    tenant: tenant, moveInDate: String(tn.moveInDate || ''), header: canEdit ? billDocHeader_(billBuildingValues_()) : null
  };
}

/** p = { tenancyId, phase?, items, expectUpdatedAt? (บังคับเมื่อแก้บันทึกที่มีอยู่), by, role } — ผู้แก้ไขขึ้นไป */
function roomCondSave_(p) {
  requireBillHost_();
  p = p || {};
  if (roleRank_(p.role) < roleRank_(ROLE.EDITOR)) throw new Error('บัญชีนี้เปิดดูได้อย่างเดียว จึงแก้ไขข้อมูลไม่ได้');
  var tn = findRow_(SHEETS.TENANCIES, String(p.tenancyId || ''));
  if (!tn) throw new Error('ไม่พบการเข้าพักนี้');
  var phase = roomCondPhase_(p.phase);
  var items = roomCondCleanItems_(p.items);
  var old = roomCondFind_(tn.id, phase);
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  if (old) {
    if (p.expectUpdatedAt === undefined || p.expectUpdatedAt === null || String(p.expectUpdatedAt) === '') throw new Error('ต้องส่ง expectUpdatedAt (เวลาแก้ไขล่าสุดของบันทึกที่เห็นบนจอ) — โหลดบันทึกใหม่แล้วลองอีกครั้ง');
    if (String(p.expectUpdatedAt) !== String(old.updatedAt || '')) throw new Error('บันทึกนี้ถูกแก้ไขไปแล้วโดยผู้อื่น กรุณาโหลดใหม่ก่อนบันทึก');
  }
  var oldPhotos = {};
  if (old) (billInvParse_(old.items, []) || []).forEach(function (x) { (x.photos || []).forEach(function (r) { oldPhotos[r] = true; }); });
  var newPhotos = {};
  items.forEach(function (x) {
    x.photos.forEach(function (r) {
      if (newPhotos[r]) throw new Error('บันทึกสภาพห้อง: รูปเดียวกันถูกใช้ซ้ำ');
      newPhotos[r] = true;
      if (billBlobIsPrivate_(r)) throw new Error('รหัสรูปไม่ถูกต้อง (' + x.label + ')');   // รูปบัตรประชาชนห้ามไปโผล่ในบันทึกสภาพห้อง
      if (!oldPhotos[r] && !billBlobGet_(r)) throw new Error('ไม่พบรูปที่แนบ (' + x.label + ') — อัปโหลดใหม่');
    });
  });
  var saved;
  if (old) {
    saved = updateRow_(SHEETS.ROOM_CONDITIONS, old._row, Object.assign({}, old, {
      items: JSON.stringify(items), recordedBy: by, updatedAt: nowIso,
      history: roomCondPush_(old, { at: nowIso, by: by, action: 'แก้บันทึกสภาพห้อง', items: items.length })
    }));
  } else {
    saved = insertRow_(SHEETS.ROOM_CONDITIONS, {
      id: uid_('RCD'), tenancyId: String(tn.id), room: String(tn.room), phase: phase, items: JSON.stringify(items),
      recordedAt: nowIso, recordedBy: by, history: roomCondPush_(null, { at: nowIso, by: by, action: 'บันทึกสภาพห้อง', items: items.length }), updatedAt: nowIso
    });
  }
  Object.keys(oldPhotos).forEach(function (r) { if (!newPhotos[r]) { try { billBlobDelete_(r); } catch (e) { console.error('roomCond drop photo -> ' + e); } } });
  logActivity_('บันทึกสภาพห้อง', String(tn.room), phase + ' · ' + items.length + ' รายการ');
  return { record: roomCondView_(saved, true) };
}


/* ══════════════════════════════════════════════════════════════
   TenantDocs.gs
   ══════════════════════════════════════════════════════════════ */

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


/* ══════════════════════════════════════════════════════════════
   Sign.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * Sign.gs — เซ็นสัญญาออนไลน์ (เฟส 2c ส่วน G · ความปลอดภัยสูง)
 *
 * ผู้ดูแลสร้างลิงก์ของการเข้าพักหนึ่งรายการ → ผู้เช่าเปิดลิงก์ในมือถือ อ่านสัญญา + บันทึกสภาพห้อง → ติ๊กยอมรับ + พิมพ์ชื่อ + วาดลายเซ็น
 * กติกา:
 *  - กุญแจสุ่ม 32 ตัวอักษร (~186 บิต) จาก crypto · เก็บเฉพาะ SHA-256 ในตาราง SignLinks (ไม่เก็บกุญแจจริง · ดูกุญแจได้ครั้งเดียวตอนสร้าง)
 *  - เทียบกุญแจด้วย safeEqual_ (เวลาคงที่) · อายุ 7 วัน · ลิงก์ที่ใช้ได้มีหนึ่งอันต่อการเข้าพัก (อันใหม่ยกเลิกอันเก่า) · ใช้ได้ครั้งเดียว
 *  - ทางสาธารณะ (ไม่มี session) มีแค่ sign.view / sign.submit ผ่าน signPublic_ — ไม่เข้า API_ROUTES เลย
 *  - เห็นเฉพาะสัญญาของการเข้าพักนี้ + บันทึกสภาพห้อง (รูปผ่านกุญแจนี้เท่านั้น · ไม่เคยเป็นรูปบัตร PID-)
 *  - จำกัดความถี่ต่อ IP (เก็บเฉพาะแฮช) · ลายเซ็น PNG ≤ 200KB · เก็บแฮชของสัญญา/สภาพห้อง "ฉบับที่เห็นจริง" ตอนเซ็น
 *  - ลิงก์ที่เซ็นแล้วแสดงแค่ "เซ็นแล้ว"
 */

var SIGN_TTL_MS = 7 * 24 * 3600 * 1000;
var SIGN_SIG_MAX_BYTES = 200 * 1024;
var SIGN_RATE_WINDOW_MS = 10 * 60 * 1000;
var SIGN_FAIL_MAX = 20;          // กุญแจผิด/ใช้ไม่ได้ ต่อ IP ต่อ 10 นาที
var SIGN_REQ_MAX = 300;          // ทุกคำขอ ต่อ IP ต่อ 10 นาที (รูปสภาพห้องหลายรูปยังพอ)
var SIGN_TOKEN_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
var SIGN_TOKEN_LEN = 32;
var SIGN_RATE_ = {};
var SIGN_RATE_PRUNE_AT = 200;     // จำนวน IP ที่จำไว้ ถึงเท่านี้ค่อยกวาดรายการหมดอายุ
var SIGN_RATE_MAX_KEYS = 5000;

var SIGN_MSG_BAD = 'ลิงก์นี้ใช้ไม่ได้ (ไม่ถูกต้อง หมดอายุ หรือถูกยกเลิก) — ขอลิงก์ใหม่จากเจ้าของหอพัก';

function signAdmin_(role) {
  if (role !== ROLE.ADMIN) throw new Error('เฉพาะผู้ดูแลเท่านั้นที่จัดการลิงก์เซ็นสัญญาได้');
}

function signHash_(token) { return sha256_('sign|' + String(token)); }

function signNowMs_() { return new Date().getTime(); }

function signRowsOf_(tenancyId) {
  return readRows_(SHEETS.SIGN_LINKS).filter(function (r) { return String(r.tenancyId) === String(tenancyId); });
}

/** active | signed | revoked | expired */
function signState_(row) {
  if (row.usedAt) return 'signed';
  if (row.revokedAt) return 'revoked';
  if (new Date(String(row.expiresAt)).getTime() <= signNowMs_()) return 'expired';
  return 'active';
}

/** หาแถวจากกุญแจ — เทียบทุกแถวด้วยเวลาคงที่ ไม่หยุดเมื่อเจอ */
function signFind_(token) {
  token = String(token || '');
  if (!/^[A-Za-z0-9]{20,64}$/.test(token)) return null;
  var h = signHash_(token), found = null;
  readRows_(SHEETS.SIGN_LINKS).forEach(function (r) { if (safeEqual_(String(r.tokenHash || ''), h) && r.tokenHash) found = r; });
  return found;
}

/* ---------------- ผู้ดูแล ---------------- */

/** p = { tenancyId, by, role } → { id, token, expiresAt } (กุญแจแสดงครั้งเดียว) */
function signLinkIssue_(p) {
  requireBillHost_();
  p = p || {};
  signAdmin_(p.role);
  var t = findRow_(SHEETS.TENANCIES, String(p.tenancyId || ''));
  if (!t) throw new Error('ไม่พบการเข้าพักนี้');
  if (t.status !== TENANCY_ACTIVE) throw new Error('สร้างลิงก์ได้เฉพาะการเข้าพักที่ยังอยู่');
  var by = String(p.by || ''), nowIso = new Date().toISOString();
  signRowsOf_(t.id).forEach(function (r) {
    if (!r.usedAt && !r.revokedAt) updateRow_(SHEETS.SIGN_LINKS, r._row, Object.assign({}, r, { revokedAt: nowIso, revokedBy: by, updatedAt: nowIso }));
  });
  var token = randomString_(SIGN_TOKEN_ABC, SIGN_TOKEN_LEN);
  var expires = new Date(signNowMs_() + SIGN_TTL_MS).toISOString();
  var row = insertRow_(SHEETS.SIGN_LINKS, {
    id: uid_('SGN'), tenancyId: String(t.id), tokenHash: signHash_(token), createdAt: nowIso, createdBy: by, expiresAt: expires,
    revokedAt: '', revokedBy: '', usedAt: '', signerName: '', signatureBlobRef: '', contractHash: '', conditionHash: '', userAgent: '', ipHash: '', updatedAt: nowIso
  });
  logActivity_('สร้างลิงก์เซ็นสัญญาออนไลน์', 'ห้อง ' + t.room, '');
  return { id: row.id, token: token, expiresAt: expires };
}

function signLinkView_(r) {
  return { id: r.id, state: signState_(r), createdAt: String(r.createdAt || ''), createdBy: String(r.createdBy || ''), expiresAt: String(r.expiresAt || ''),
    usedAt: String(r.usedAt || ''), signerName: String(r.signerName || ''), hasSignature: !!r.signatureBlobRef };
}

/** p = { tenancyId, role } → { link: ล่าสุด|null, signed: ที่เซ็นแล้วล่าสุด|null } (ไม่มีกุญแจ) */
function signLinkStatus_(p) {
  requireBillHost_();
  p = p || {};
  signAdmin_(p.role);
  if (!findRow_(SHEETS.TENANCIES, String(p.tenancyId || ''))) throw new Error('ไม่พบการเข้าพักนี้');
  var rows = signRowsOf_(p.tenancyId).sort(function (a, b) { return String(a.createdAt) < String(b.createdAt) ? -1 : (String(a.createdAt) > String(b.createdAt) ? 1 : 0); });
  var last = rows.length ? rows[rows.length - 1] : null;
  var signed = rows.filter(function (r) { return !!r.usedAt; });
  var sg = signed.length ? signed[signed.length - 1] : null;
  return { link: last ? signLinkView_(last) : null, signed: sg ? signLinkView_(sg) : null };
}

/** p = { tenancyId, by, role } — ยกเลิกลิงก์ที่ยังใช้ได้ */
function signLinkRevoke_(p) {
  requireBillHost_();
  p = p || {};
  signAdmin_(p.role);
  var t = findRow_(SHEETS.TENANCIES, String(p.tenancyId || ''));
  if (!t) throw new Error('ไม่พบการเข้าพักนี้');
  var nowIso = new Date().toISOString(), n = 0;
  signRowsOf_(t.id).forEach(function (r) {
    if (!r.usedAt && !r.revokedAt) { updateRow_(SHEETS.SIGN_LINKS, r._row, Object.assign({}, r, { revokedAt: nowIso, revokedBy: String(p.by || ''), updatedAt: nowIso })); n++; }
  });
  if (!n) throw new Error('ไม่มีลิงก์ที่ใช้งานอยู่ให้ยกเลิก');
  logActivity_('ยกเลิกลิงก์เซ็นสัญญาออนไลน์', 'ห้อง ' + t.room, '');
  return { revoked: n };
}

/* ---------------- ลายเซ็นในสัญญา ---------------- */

/** บล็อก {ลายเซ็นผู้เช่า}: ถ้าเซ็นออนไลน์แล้ว = รูปลายเซ็น + วันที่ · forSigning = หน้าเซ็น (ยังไม่เซ็น) แสดงช่องว่างเสมอ */
function signTenantBlock_(tenancyId, name, forSigning) {
  if (forSigning || !onCloudflare_()) return contractSignBlock_('ผู้เช่า', name);
  var done = signRowsOf_(tenancyId).filter(function (r) { return !!r.usedAt && r.signatureBlobRef; })
    .sort(function (a, b) { return String(a.usedAt) < String(b.usedAt) ? -1 : 1; });
  var r = done.length ? done[done.length - 1] : null;
  var f = r ? billBlobGet_(r.signatureBlobRef) : null;
  if (!f || f.mime !== 'image/png' || !/^[A-Za-z0-9+\/]+={0,2}$/.test(String(f.data || ''))) return contractSignBlock_('ผู้เช่า', name);
  var img = '<img class="ct-sigimg" alt="ลายเซ็นผู้เช่า" src="data:image/png;base64,' + f.data + '">';
  return contractSignBlock_('ผู้เช่า', name, img) + '<br><span class="ct-signdate">เซ็นออนไลน์เมื่อ ' + contractThaiDate_(String(r.usedAt).slice(0, 10)) + '</span>';
}

/* ---------------- ทางสาธารณะ ---------------- */

function signIpHash_(ip) {
  var props = PropertiesService.getScriptProperties();
  var salt = props.getProperty('SIGN_IP_SALT');
  if (!salt) { salt = randomString_(SIGN_TOKEN_ABC, 24); props.setProperty('SIGN_IP_SALT', salt); }
  return sha256_(salt + '|' + String(ip || '')).replace(/[^A-Za-z0-9]/g, '').slice(0, 22);
}

/** นับคำขอต่อ IP · คืน false = เกินกำหนด */
function signRatePrune_(now) {
  var cut = now - SIGN_RATE_WINDOW_MS, keys = Object.keys(SIGN_RATE_);
  keys.forEach(function (k) {
    var e = SIGN_RATE_[k], last = 0;
    e.req.concat(e.fail).forEach(function (x) { if (x > last) last = x; });
    if (last <= cut) delete SIGN_RATE_[k];
  });
  if (Object.keys(SIGN_RATE_).length > SIGN_RATE_MAX_KEYS) SIGN_RATE_ = {};   // เพดานหน่วยความจำ (IP แปลก ๆ ท่วม) — ยอมล้างทั้งหมดดีกว่าบวมไม่จบ
}

function signRateOk_(ipHash, failed) {
  var now = signNowMs_();
  if (Object.keys(SIGN_RATE_).length >= SIGN_RATE_PRUNE_AT) signRatePrune_(now);   // ล้างรายการเก่านอกหน้าต่างเวลาเป็นระยะ
  var e = SIGN_RATE_[ipHash];
  if (!e) e = SIGN_RATE_[ipHash] = { req: [], fail: [] };
  var cut = now - SIGN_RATE_WINDOW_MS;
  e.req = e.req.filter(function (x) { return x > cut; });
  e.fail = e.fail.filter(function (x) { return x > cut; });
  if (failed) { e.fail.push(now); return true; }
  if (e.fail.length >= SIGN_FAIL_MAX || e.req.length >= SIGN_REQ_MAX) return false;
  e.req.push(now);
  return true;
}

/** สัญญา + บันทึกสภาพห้อง ฉบับที่ผู้เช่าจะเห็น พร้อมแฮช (ลายเซ็นผู้เช่าเว้นว่าง) */
function signRender_(t) {
  var pick = contractPick_(t);
  var src = contractSanitize_(pick.html);
  var res = contractFill_(src, contractValues_(t, true, true));
  var rec = roomCondFind_(t.id, 'in');
  var cond = null;
  if (rec) {
    var items = billInvParse_(rec.items, []);
    cond = {
      items: (Array.isArray(items) ? items : []).map(function (x) {
        return { label: String(x.label || ''), present: x.present === true, ok: x.ok === true, note: String(x.note || ''),
          photos: (x.photos || []).filter(function (id) { return id && !billBlobIsPrivate_(id); }).map(String) };
      }),
      recordedAt: String(rec.recordedAt || ''), updatedAt: String(rec.updatedAt || '')
    };
  }
  return { contractHtml: res.html, contractHash: sha256_(res.html), condition: cond, conditionHash: sha256_(JSON.stringify(cond)) };
}

function signPhotoIds_(cond) {
  var out = {};
  if (cond) cond.items.forEach(function (x) { x.photos.forEach(function (id) { out[id] = true; }); });
  return out;
}

function signFail_(msg, status) { return { ok: false, error: msg, status: status || 0, changed: status === 409 }; }

/**
 * ทางเดียวที่เปิดสาธารณะ: body = { action: 'sign.view'|'sign.submit', token, ... } · ctx = { ip, ua }
 * ไม่ผ่าน api()/session · action อื่นถูกปฏิเสธทันที
 */
function signPublic_(body, ctx) {
  body = body && typeof body === 'object' ? body : {};
  ctx = ctx || {};
  var action = String(body.action || '');
  if (action !== 'sign.view' && action !== 'sign.submit') return signFail_('ไม่รู้จักคำสั่ง', 404);
  if (!onCloudflare_()) return signFail_('ใช้ไม่ได้บนระบบนี้', 404);
  runMigrations_();
  var ip = signIpHash_(ctx.ip);
  if (!signRateOk_(ip, false)) return signFail_('ส่งคำขอถี่เกินไป — รอสักครู่แล้วลองใหม่', 429);
  syncBegin_();
  try {
    var row = signFind_(body.token);
    if (!row) { signRateOk_(ip, true); return signFail_(SIGN_MSG_BAD, 404); }
    var st = signState_(row);
    if (st === 'signed') return { ok: true, data: { state: 'signed', signedAt: String(row.usedAt).slice(0, 10) } };
    if (st !== 'active') { signRateOk_(ip, true); return signFail_(SIGN_MSG_BAD, 404); }
    var t = findRow_(SHEETS.TENANCIES, row.tenancyId);
    if (!t || t.status !== TENANCY_ACTIVE) return signFail_(SIGN_MSG_BAD, 404);
    var view = signRender_(t);
    if (action === 'sign.view') return { ok: true, data: signViewOut_(body, row, t, view) };
    return signSubmit_(body, row, t, view, ip, ctx);
  } catch (e) {
    if (String(e && e.message) === 'ไม่พบรูป') return signFail_('ไม่พบรูป', 404);
    console.error('sign -> ' + e);
    return signFail_('ทำรายการไม่สำเร็จ — ลองใหม่อีกครั้ง', 500);
  } finally {
    try { syncEnd_(); } catch (e2) { console.error('sync -> ' + e2); }
  }
}

function signViewOut_(body, row, t, view) {
  if (body.photo !== undefined && body.photo !== null && body.photo !== '') {
    var id = String(body.photo);
    if (!signPhotoIds_(view.condition)[id] || billBlobIsPrivate_(id)) throw new Error('ไม่พบรูป');
    var f = billBlobGet_(id);
    if (!f || !/^image\/(png|jpeg|webp)$/.test(String(f.mime))) throw new Error('ไม่พบรูป');
    return { mime: f.mime, data: f.data };
  }
  var b = billBuildingValues_();
  return {
    state: 'ready', room: String(t.room), place: String(b.bill_name || ''), expiresAt: String(row.expiresAt),
    contractHtml: view.contractHtml, contractHash: view.contractHash, condition: view.condition, conditionHash: view.conditionHash
  };
}

function signSubmit_(body, row, t, view, ipHash, ctx) {
  if (body.consent !== true) return signFail_('กรุณาติ๊กยอมรับก่อนเซ็น', 400);
  var name = String(body.name == null ? '' : body.name).replace(/\s+/g, ' ').trim();
  if (name.length < 2 || name.length > 100 || /[\u0000-\u001f<>]/.test(name)) return signFail_('กรุณาพิมพ์ชื่อ-นามสกุลให้ถูกต้อง (2–100 ตัวอักษร)', 400);
  var m = /^data:image\/png;base64,([A-Za-z0-9+\/]+={0,2})$/.exec(String(body.signature || ''));
  if (!m) return signFail_('ลายเซ็นต้องเป็นรูป PNG', 400);
  var b64 = m[1], pad = b64.match(/=+$/);
  if (b64.length % 4 !== 0 || b64.indexOf('iVBORw0KGgo') !== 0) return signFail_('ลายเซ็นไม่ถูกต้อง', 400);
  var size = Math.floor(b64.length * 3 / 4) - (pad ? pad[0].length : 0);
  if (size < 80) return signFail_('กรุณาวาดลายเซ็นก่อน', 400);
  if (size > SIGN_SIG_MAX_BYTES) return signFail_('ลายเซ็นใหญ่เกินไป (ไม่เกิน 200 KB)', 400);
  if (!safeEqual_(String(body.contractHash || ''), view.contractHash) || !safeEqual_(String(body.conditionHash || ''), view.conditionHash)) {
    return signFail_('เอกสารมีการแก้ไขหลังจากที่คุณเปิดอ่าน — โหลดหน้านี้ใหม่เพื่ออ่านฉบับล่าสุดก่อนเซ็น', 409);
  }
  var ref = billBlobPut_('image/png', b64, size, 'SIG');
  var nowIso = new Date().toISOString();
  try {
    updateRow_(SHEETS.SIGN_LINKS, row._row, Object.assign({}, row, {
      usedAt: nowIso, signerName: name, signatureBlobRef: ref, contractHash: view.contractHash, conditionHash: view.conditionHash,
      userAgent: String(ctx.ua || '').replace(/[\u0000-\u001f]/g, ' ').slice(0, 200), ipHash: ipHash, updatedAt: nowIso
    }));
  } catch (e) { try { billBlobDelete_(ref); } catch (e2) { console.error('sign rollback -> ' + e2); } throw e; }
  logActivity_('ผู้เช่าเซ็นสัญญาออนไลน์', 'ห้อง ' + t.room, '');
  return { ok: true, data: { state: 'signed', signedAt: nowIso.slice(0, 10) } };
}


/* ══════════════════════════════════════════════════════════════
   Api.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * Api.gs — ประตูเดียวที่หน้าเว็บเรียกเข้ามา
 *
 * ฝั่งหน้าเว็บ:  google.script.run.withSuccessHandler(cb).api('debt.summary', {ledger:'หนี้หลัก'})
 * ทุก action ผ่านการตรวจสิทธิ์ก่อนเสมอ
 */

/**
 * คำสั่งที่เขียนลงชีต — ทำทีละคำสั่งเท่านั้น
 * ชีตไม่มี transaction ถ้าสองคนบันทึก/ลบพร้อมกัน เลขแถวที่อ่านไว้จะเลื่อน
 * และการล้างรายการหมดอายุตอนล็อกอินก็ลบแถวเหมือนกัน — ให้รอคิวกันทีละคน
 * (คำสั่งอ่านไม่ต้องรอ หน้าเว็บจึงไม่ช้าลง)
 */
var WRITE_ACTIONS = /\.(save|delete|savePayment|deletePayment|reconcile|setStatus|bulkBook|toggle|import|backupNow|rotateToken|send|login|unlock|logout|setPin|forgetDevice|forgetAllDevices|changePassword|resetPin|signOutAll|saveDraft|issue|cancel|markSent|record|confirm|reject|edit|setLate|applyDocSeeds|applyRoom|renew|addCo|end|remove|migrateApply|syncRoom|setDefault|saveRoomText|resetRoomText|setTemplate|openLogged|deduct|refund|offset)$/;

function api(action, payload) {
  payload = payload || {};
  REQUEST_ACTOR_ = null;
  syncBegin_();          // จดทุกแถวที่คำสั่งนี้เขียน แล้วส่งให้อีกฝั่งตอนจบ (Sync.gs)
  try {
    // หน้าเว็บที่เปิดค้างไว้ตั้งแต่ก่อน deploy เรียกตรงมาที่นี่โดยไม่ผ่าน doGet
    // ต้องย้ายข้อมูลให้ทันก่อน ไม่งั้นโค้ดใหม่อ่านชีตโครงเก่า (ย้ายแล้ว = อ่าน property ครั้งเดียว)
    runMigrations_();
    var run = function () {
      var role = requireRole_(action, payload);
      var fn = API_ROUTES[action];
      if (!fn) throw new Error('ไม่รู้จักคำสั่ง: ' + action);
      var data = fn(payload, role);
      return data;
    };
    if (!WRITE_ACTIONS.test(String(action))) return { ok: true, data: run() };
    return { ok: true, data: withScriptLock_(function () {
      var data = run();
      SpreadsheetApp.flush();   // เขียนให้ถึงชีตจริงก่อนปล่อยให้คนถัดไปอ่าน
      return data;
    }, 25000) };
  } catch (e) {
    console.error(action + ' -> ' + e);
    return {
      ok: false,
      error: String(e && e.message ? e.message : e),
      // หน้าเว็บใช้ธงนี้เด้งกลับไปหน้าล็อกอินแทนที่จะขึ้นข้อความเฉย ๆ
      needLogin: /เข้าสู่ระบบก่อน/.test(String(e && e.message ? e.message : e))
    };
  } finally {
    try { syncEnd_(); } catch (e2) { console.error('sync -> ' + e2); }   // ซิงก์พลาดต้องไม่ทำให้คำสั่งหลักพัง
  }
}

var API_ROUTES = {

  /* ---------- ระบบ ---------- */
  'app.bootstrap': function (p, role) {
    return {
      app: { name: APP.NAME, subtitle: APP.SUBTITLE, version: APP.VERSION },
      user: whoAmI(p),
      canEdit: roleRank_(role) >= roleRank_(ROLE.EDITOR),
      isAdmin: role === ROLE.ADMIN,
      // เมนู "ตั้งค่าบิล" มีเฉพาะบน Cloudflare (ตาราง Bill* อยู่ที่นั่นอย่างเดียว) — เว็บ Apps Script ซ่อนเมนูนี้
      billSettings: onCloudflare_(),
      floors: FLOORS,
      rooms: ROOMS,
      schema: {
        purchaseCategories: fieldOptions_(SHEETS.PURCHASES, 'category'),
        repairCategories: fieldOptions_(SHEETS.ROOM_REPAIRS, 'category'),
        repairStatuses: fieldOptions_(SHEETS.ROOM_REPAIRS, 'status'),
        priorities: fieldOptions_(SHEETS.ROOM_REPAIRS, 'priority'),
        acStatuses: fieldOptions_(SHEETS.AC_SERVICE, 'status'),
        buildingZones: fieldOptions_(SHEETS.BUILDING_REPAIRS, 'zone'),
        buildingStatuses: fieldOptions_(SHEETS.BUILDING_REPAIRS, 'status'),
        roomStatuses: fieldOptions_(SHEETS.ROOMS, 'status'),
        debtStatuses: fieldOptions_(SHEETS.DEBTS, 'status'),
        payChannels: fieldOptions_(SHEETS.DEBT_PAYMENTS, 'channel'),
        assetStatuses: fieldOptions_(SHEETS.ASSETS, 'status'),
        financeKinds: fieldOptions_(SHEETS.FINANCE, 'kind'),
        financeChannels: fieldOptions_(SHEETS.FINANCE, 'channel'),
        incomeKinds: INCOME_KINDS
      },
      settings: {
        acCycleMonths: Number(getSetting_('ac_cycle_months', 6)),
        warrantyAlertDays: Number(getSetting_('warranty_alert_days', 30)),
        overdueAlertDays: Number(getSetting_('overdue_alert_days', 7)),
        buildingName: getSetting_('building_name', APP.NAME),
        refreshSeconds: Number(getSetting_('refresh_seconds', 300)),
        theme: getSetting_('theme', 'ตามเครื่อง'),
        startPage: getSetting_('start_page', 'แดชบอร์ด'),
        dateFormat: getSetting_('date_format', 'ค.ศ. (2026)'),
        currency: getSetting_('currency', 'บาท'),
        defaultDueDay: Number(getSetting_('default_due_day', 20)),
        ocrEnabled: String(getSetting_('ocr_enabled', 'เปิด')).indexOf('เปิด') === 0,
        ocrAutofill: ocrAutofillMode_(),
        shareLinkEnabled: shareLinkEnabled_()
      },
      version: dataVersion_(),
      sheetUrl: role === ROLE.ADMIN ? getSpreadsheet_().getUrl() : ''
    };
  },

  /** เบามาก — หน้าเว็บเรียกถี่ ๆ เพื่อดูว่าข้อมูลเปลี่ยนหรือยัง */
  'app.version': function () { return { version: dataVersion_() }; },

  'app.dashboard': function (p) { return dashboard_(p.year); },

  /** เบา — หน้าเว็บเรียกบ่อยเพื่ออัปเดตตัวเลขบนเมนูและกล่องแจ้งเตือน */
  'calendar.month': function (p) { return calendarMonth_(p.ym); },
  'app.alerts': function (p) { return alertCenter_(p); },
  // ไม่ได้เขียนชีต (เก็บใน Script Properties) จึงไม่ต้องเข้าคิวเขียน และไม่ทำให้เครื่องอื่นโหลดใหม่
  'app.alertsSeen': function (p) { return markAlertsSeen_(p); },
  'sync.status': function () { return syncStatus_(); },
  'app.search': function (p) { return globalSearch_(p.q); },
  // สลิปนี้เคยบันทึกแล้วหรือยัง (ปุ่มสแกนสลิปเรียกหลังอ่าน QR/เลขอ้างอิงได้)
  'slip.check': function (p) { return slipSeen_(p.refs, p.exceptId); },

  /* ---------- หนี้ (ใช้ร่วมกันทั้งหนี้หลักและหนี้รอง) ---------- */
  'debt.summary': function (p) { return debtSummary_(p.ledger || LEDGER_MAIN, p.year); },
  'debt.overview': function () { return debtOverview_(); },
  'debt.payments': function (p) { return ledgerPayments_(p.ledger || LEDGER_MAIN, p.year); },
  'debt.list': function (p) { return listDebts_(p.ledger); },
  'debt.save': function (p) { return saveDebt_(p.record); },
  'debt.delete': function (p) { return deleteDebt_(p.id); },
  'debt.savePayment': function (p) { return saveDebtPayment_(p.record); },
  'debt.deletePayment': function (p) { return deleteDebtPayment_(p.id); },
  'debt.reconcile': function (p) { return reconcileDebt_(p.record || p); },

  /* ---------- รายการซื้อของ ---------- */
  'purchase.summary': function (p) { return purchaseSummary_(p.year); },
  'purchase.list': function (p) { return listPurchases_(p.year, p); },
  'purchase.save': function (p) { return savePurchase_(p.record); },
  'purchase.delete': function (p) { return deletePurchase_(p.id); },
  'purchase.expiring': function (p) { return expiringWarranties_(p.days); },

  /* ---------- ล้างแอร์ ---------- */
  'ac.matrix': function (p) { return acMatrix_(p.year); },
  'ac.list': function (p) { return listAcService_(p.year, p.room); },
  'ac.save': function (p) { return saveAcService_(p.record); },
  'ac.setStatus': function (p) { return setAcStatus_(p); },
  'ac.delete': function (p) { return deleteAcService_(p.id); },
  'ac.bulkBook': function (p) { return bulkBookAc_(p); },

  /* ---------- ซ่อมแซมตามห้อง ---------- */
  'repair.matrix': function (p) { return repairMatrix_(p.year); },
  'repair.list': function (p) { return listRoomRepairs_(p.year, p.room, p.status); },
  'repair.save': function (p) { return saveRoomRepair_(p.record); },
  'repair.delete': function (p) { return deleteRoomRepair_(p.id); },
  'repair.toggle': function (p) { return toggleRepairItem_(p); },

  /* ---------- ซ่อมแซมตึกโดยรวม ---------- */
  'building.summary': function (p) { return buildingSummary_(p.year); },
  'building.list': function (p) { return listBuildingRepairs_(p.year, p.zone, p.status); },
  'building.save': function (p) { return saveBuildingRepair_(p.record); },
  'building.delete': function (p) { return deleteBuildingRepair_(p.id); },

  /* ---------- ห้อง / ทรัพย์สิน ---------- */
  'room.list': function () { return listRooms_(); },
  'room.profile': function (p) { return roomProfile_(p.room); },
  'room.save': function (p) { return saveRoom_(p.record); },
  'room.setCooling': function (p) { return setRoomCooling_(p.room, p.cooling); },
  'asset.list': function (p) { return listAssets_(p.room); },
  'asset.save': function (p) { return saveAsset_(p.record); },
  'asset.delete': function (p) { return deleteAsset_(p.id); },

  /* ---------- ไฟล์แนบ ---------- */
  'file.upload': function (p) { return uploadFiles_(p); },
  'file.trash': function (p) { return trashFile_(p.id); },

  /* ---------- รายรับ-รายจ่ายรายเดือน ---------- */
  'finance.summary': function (p) { return financeSummary_(p.year); },
  'finance.list': function (p) { return listFinance_(p.year, p.kind); },
  'finance.save': function (p) { if (typeof billPayFinanceGuard_ === 'function') billPayFinanceGuard_(p.record && p.record.id); return saveFinance_(p.record); },
  'finance.delete': function (p) { if (typeof billPayFinanceGuard_ === 'function') billPayFinanceGuard_(p.id); return deleteFinance_(p.id); },

  /* ---------- รายงาน ---------- */
  'report.costPerRoom': function (p) { return costPerRoom_(p.year); },
  'report.upcoming': function (p) { return upcomingSchedule_(p.days); },

  /* ---------- สำรองข้อมูล ---------- */
  'backup.export': function () { return exportAll_(); },
  'backup.csv': function (p) { return exportCsv_(p.sheet); },
  'backup.import': function (p) { return importAll_(p); },
  'backup.sheets': function () {
    return hostSheets_().filter(function (n) { return n !== SHEETS.BILL_FILES; });   // รูปภาพส่งออก CSV ไม่มีประโยชน์
  },

  /* ---------- การแจ้งเตือน ---------- */
  'notify.digest': function () { return buildDigest_(); },
  'notify.send': function () { return sendDigestNow(); },

  /* ---------- ลิงก์แชร์ ---------- */
  'share.links': function (p, role) {
    if (role !== ROLE.ADMIN) return { base: '', appUrl: '', adminUrl: '', viewUrl: '', shareEnabled: false };
    var base = webAppUrl_();
    return {
      base: base,
      appUrl: base,
      adminUrl: base ? base + '?key=' + getSetting_('admin_token', '') : '',
      viewUrl: base ? base + '?key=' + getSetting_('view_token', '') : '',
      shareEnabled: shareLinkEnabled_()
    };
  },
  'share.rotateToken': function () { return rotateViewToken_(); },

  /* ---------- สำรองข้อมูลลง Drive ---------- */
  'backup.backupNow': function () { return backupToDrive_(); },
  'backup.history': function (p, role) { return role === ROLE.ADMIN ? listBackups_() : []; },

  /* ---------- เข้าสู่ระบบ ---------- */

  // เปิดให้เรียกได้ก่อนล็อกอิน (ดู PUBLIC_ACTIONS ใน Auth.gs)
  'auth.ping': function () { return { ok: true, app: APP.NAME }; },
  'auth.me': function (p) { return whoAmI(p); },
  'auth.login': function (p) { return login_(p.username, p.password); },
  'auth.unlock': function (p) { return unlockWithPin_(p.device, p.pin); },

  // ต้องล็อกอินอยู่แล้ว
  'auth.logout': function (p) { return revokeSession_(p._session); },
  'auth.setPin': function (p) { return setPin_(p._session, p.pin, p.device); },
  'auth.forgetDevice': function (p) { return forgetDevice_(p.device); },
  'auth.forgetAllDevices': function (p) { return forgetAllDevices_(p.username || actorUsername_(p)); },
  'auth.changePassword': function (p) {
    var me = actorUsername_(p);
    if (!me) throw new Error('บัญชีนี้เข้าผ่านลิงก์ จึงไม่มีรหัสผ่านให้เปลี่ยน');
    var ok = changePassword_(me, p.oldPassword, p.newPassword);
    // เปลี่ยนรหัสผ่าน (มักเพราะสงสัยว่ามีคนรู้) → ออกจากระบบทุกเครื่องอื่น
    // เครื่องที่กดเปลี่ยนยังอยู่ต่อ ทั้งการเข้าใช้งานและ PIN ของเครื่องนั้น (หน้าเว็บส่ง _device มา)
    var n = revokeAllSessions_(me, [p._session, p._device]);
    if (n) logActivity_('ออกจากระบบเครื่องอื่นหลังเปลี่ยนรหัสผ่าน', me, n + ' รายการ');
    return ok;
  },
  'auth.devices': function (p) {
    var me = actorUsername_(p);
    return me ? listDevices_(me) : [];
  },

  /* ---------- จัดการผู้ใช้ (ผู้ดูแลเท่านั้น) ---------- */
  'user.list': function () { return listUsers_(); },
  'user.save': function (p, role) { return saveUser_(p.record, role); },
  'user.delete': function (p, role) { return deleteUser_(p.username, role, actorUsername_(p)); },
  'user.resetPin': function (p) { return forgetAllDevices_(p.username); },
  'user.signOutAll': function (p) { return revokeAllSessions_(p.username); },

  /* ---------- ตั้งค่า ---------- */
  'settings.list': function (p, role) { return listSettings_(role); },
  'settings.save': function (p) { return saveSettings_(p.values); },

  /* ---------- ตั้งค่าบิล (Cloudflare อย่างเดียว) ---------- */
  'billset.get': function (p, role) { return billSettingsAll_(role); },
  'billBuilding.save': function (p) { return saveBillBuilding_(p.values); },
  'billRoom.save': function (p) { return saveBillRooms_({ rooms: p.rooms, patch: p.patch }); },
  'billService.save': function (p) { return saveBillService_(p.record); },
  'billService.delete': function (p) { return deleteBillService_(p.id); },
  'billRoomService.save': function (p) { return saveBillRoomServices_({ rooms: p.rooms, serviceId: p.serviceId, amount: p.amount }); },
  'billAccount.save': function (p) { return saveBillAccount_(p.record); },
  'billAccount.delete': function (p) { return deleteBillAccount_(p.id); },
  'billUtility.save': function (p) { return saveBillUtility_(p.record); },
  'billUtility.delete': function (p) { return deleteBillUtility_(p.id); },
  'billFile.save': function (p) { return saveBillFile_({ dataUrl: p.dataUrl }); },
  'billFile.get': function (p, role) { return billFile_(p.id, role); },
  'billWater.check': function (p) { return billWaterCheck_(p.month); },
  'billQr.kind': function (p) { return billQrKind_(p.payload); },
  'billCalc.preview': function (p) { return billCalcPreview_(p); },

  /* ---------- จดมิเตอร์ (Cloudflare อย่างเดียว) ---------- */
  'billMeter.get': function (p, role) { return billMeterRound_(p.kind || 'ไฟ', p.month, role); },
  'billMeter.save': function (p, role) { return saveBillMeters_({ entries: p.entries, by: actorUsername_(p), role: role }); },
  'billMeter.delete': function (p, role) { return deleteBillMeter_({ id: p.id, reason: p.reason, by: actorUsername_(p), role: role }); },
  'billMeter.effect': function (p) { return billMeterEffect_(p.id); },

  /* ---------- ออกบิล (Cloudflare อย่างเดียว) ---------- */
  'billInv.get': function (p, role) { return billInvDraft_(p.month, role); },
  'billInv.saveDraft': function (p, role) { return billInvSaveDraft_({ month: p.month, room: p.room, tenancyId: p.tenancyId, extras: p.extras, note: p.note, base: p.base, by: actorUsername_(p), role: role }); },
  'billInv.setLate': function (p, role) { return billInvSaveDraft_({ month: p.month, room: p.room, tenancyId: p.tenancyId, late: p.satang, base: p.base, by: actorUsername_(p), role: role }); },
  'billInv.issue': function (p, role) { return billInvIssue_({ month: p.month, rooms: p.rooms, expect: p.expect, base: p.base, by: actorUsername_(p), role: role }); },
  'billInv.doc': function (p, role) { return billInvDoc_({ month: p.month, rooms: p.rooms, role: role }); },
  'billInv.markSent': function (p, role) { return billInvMarkSent_({ id: p.id, sent: p.sent, by: actorUsername_(p), role: role }); },
  'billInv.cancel': function (p, role) { return billInvCancel_({ id: p.id, reason: p.reason, by: actorUsername_(p), role: role }); },

  /* ---------- รับเงิน/ใบเสร็จ (Cloudflare อย่างเดียว) ---------- */
  'billPay.record': function (p, role) { return billPayRecord_({ room: p.room, payDate: p.payDate, amount: p.amount, channel: p.channel, accountId: p.accountId, slipRef: p.slipRef, slips: p.slips, note: p.note, payer: p.payer, payerTenancyId: p.payerTenancyId, confirm: p.confirm, replacesDocNo: p.replacesDocNo, by: actorUsername_(p), role: role }); },
  'billPay.confirm': function (p, role) { return billPayConfirm_({ id: p.id, payer: p.payer, payerTenancyId: p.payerTenancyId, by: actorUsername_(p), role: role }); },
  'billPay.edit': function (p, role) { return billPayEdit_({ id: p.id, room: p.room, amount: p.amount, payDate: p.payDate, channel: p.channel, accountId: p.accountId, note: p.note, payer: p.payer, payerTenancyId: p.payerTenancyId, by: actorUsername_(p), role: role }); },
  'billPay.reject': function (p, role) { return billPayReject_({ id: p.id, reason: p.reason, by: actorUsername_(p), role: role }); },
  'billPay.cancel': function (p, role) { return billPayCancel_({ id: p.id, reason: p.reason, by: actorUsername_(p), role: role }); },
  'billPay.match': function (p) { return billPayMatch_({ amount: p.amount, payDate: p.payDate, accountId: p.accountId }); },
  'billPay.doc': function (p, role) { return billPayDoc_({ ids: p.ids, role: role }); },
  'billPay.list': function (p, role) { return billPayList_({ month: p.month, room: p.room, status: p.status, role: role }); },
  'billPay.outstanding': function (p, role) { return billPayOutstanding_({ role: role }); },

  /* ---------- ใบเสร็จแรกเข้า RI / ใบรับเงินประกัน RD (เฟส 2c · Cloudflare อย่างเดียว) ---------- */
  'movein.draft.save': function (p, role) { return moveInDraftSave_({ record: p.record, expectUpdatedAt: p.expectUpdatedAt, by: actorUsername_(p), role: role }); },
  'movein.confirm': function (p, role) { return moveInConfirm_({ id: p.id, payDate: p.payDate, channel: p.channel, accountId: p.accountId, slips: p.slips, note: p.note, expectUpdatedAt: p.expectUpdatedAt, by: actorUsername_(p), role: role }); },
  'movein.cancel': function (p, role) { return moveInCancel_({ id: p.id, reason: p.reason, by: actorUsername_(p), role: role }); },
  'movein.doc': function (p, role) { return moveInDoc_({ ids: p.ids, role: role }); },
  'roomCond.get': function (p, role) { return roomCondGet_({ tenancyId: p.tenancyId, phase: p.phase, role: role }); },
  'roomCond.save': function (p, role) { return roomCondSave_({ tenancyId: p.tenancyId, phase: p.phase, items: p.items, expectUpdatedAt: p.expectUpdatedAt, by: actorUsername_(p), role: role }); },
  'signLink.issue': function (p, role) { return signLinkIssue_({ tenancyId: p.tenancyId, by: actorUsername_(p), role: role }); },
  'signLink.status': function (p, role) { return signLinkStatus_({ tenancyId: p.tenancyId, role: role }); },
  'signLink.cancel': function (p, role) { return signLinkRevoke_({ tenancyId: p.tenancyId, by: actorUsername_(p), role: role }); },
  'tenantDoc.list': function (p, role) { return tenantDocList_({ tenantId: p.tenantId, role: role }); },
  'tenantDoc.save': function (p, role) { return tenantDocSave_({ tenantId: p.tenantId, kind: p.kind, dataUrl: p.dataUrl, by: actorUsername_(p), role: role }); },
  'tenantDoc.openLogged': function (p, role) { return tenantDocOpen_({ id: p.id, by: actorUsername_(p), role: role }); },
  'tenantDoc.delete': function (p, role) { return tenantDocDelete_({ id: p.id, by: actorUsername_(p), role: role }); },
  'movein.prefill': function (p, role) { return moveInPrefill_({ room: p.room, tenancyId: p.tenancyId, bookingId: p.bookingId, role: role }); },
  'movein.meter.save': function (p, role) { return moveInMeters_({ tenancyId: p.tenancyId, elec: p.elec, water: p.water, by: actorUsername_(p), role: role }); },
  'movein.list': function (p, role) { return moveInList_({ tenancyId: p.tenancyId, bookingId: p.bookingId, room: p.room, kind: p.kind, status: p.status, role: role }); },

  /* ---------- จองห้อง + ใบเสร็จค่าจอง RB (เฟส 2d · Cloudflare อย่างเดียว) ---------- */
  'booking.list': function (p, role) { return bookingList_({ room: p.room, status: p.status, from: p.from, to: p.to, role: role }); },
  'booking.get': function (p, role) { return bookingGet_({ id: p.id, role: role }); },
  'booking.calendar': function (p, role) { return bookingCalendar_({ from: p.from, to: p.to, role: role }); },
  'booking.settle': function (p, role) { return bookingSettle_({ id: p.id, refundSatang: p.refundSatang, refundDate: p.refundDate, refundChannel: p.refundChannel, expectUpdatedAt: p.expectUpdatedAt, by: actorUsername_(p), role: role }); },
  'booking.cancel': function (p, role) { return bookingCancel_({ id: p.id, reason: p.reason, refundSatang: p.refundSatang, refundDate: p.refundDate, refundChannel: p.refundChannel, expectUpdatedAt: p.expectUpdatedAt, by: actorUsername_(p), role: role }); },
  'booking.save': function (p, role) { return bookingSave_({ record: p.record, expectUpdatedAt: p.expectUpdatedAt, by: actorUsername_(p), role: role }); },
  /* ---------- ย้ายออก RO (เฟส 2e · ผู้ดูแลเท่านั้น · Cloudflare อย่างเดียว) ---------- */
  'moveout.get': function (p, role) { return moveOutGet_({ tenancyId: p.tenancyId, moveOutDate: p.moveOutDate, role: role }); },
  'moveout.deduct': function (p, role) { return moveOutDeduct_({ tenancyId: p.tenancyId, invoiceId: p.invoiceId, satang: p.satang, by: actorUsername_(p), role: role }); },
  'moveout.draft.save': function (p, role) { return moveOutDraftSave_({ input: p, by: actorUsername_(p), role: role }); },
  'moveout.confirm': function (p, role) { return moveOutConfirm_({ id: p.id, channel: p.channel, accountId: p.accountId, payDate: p.payDate, slips: p.slips, note: p.note, by: actorUsername_(p), role: role }); },
  'moveout.cancel': function (p, role) { return moveOutCancel_({ id: p.id, reason: p.reason, by: actorUsername_(p), role: role }); },
  'moveout.refund': function (p, role) { return moveOutRefund_({ id: p.id, date: p.date, channel: p.channel, note: p.note, clear: p.clear, by: actorUsername_(p), role: role }); },
  /* ---------- ย้ายห้อง (เฟส 2f · ผู้ดูแลเท่านั้น · Cloudflare อย่างเดียว) ---------- */
  'transfer.get': function (p, role) { return transferGet_({ input: p, role: role }); },
  'transfer.save': function (p, role) { return transferSave_({ input: p, by: actorUsername_(p), role: role }); },
  'transfer.confirm': function (p, role) { transferChainReset_(); try { return transferConfirm_({ input: p, by: actorUsername_(p), role: role }); } finally { transferChainReset_(); } },
  'transfer.cancel': function (p, role) { transferChainReset_(); try { return transferCancel_({ id: p.id, reason: p.reason, by: actorUsername_(p), role: role }); } finally { transferChainReset_(); } },
  'transfer.offset': function (p, role) { return transferOffset_({ id: p.id, invoiceId: p.invoiceId, satang: p.satang, by: actorUsername_(p), role: role }); },
  'transfer.refund': function (p, role) { return transferRefund_({ id: p.id, date: p.date, channel: p.channel, note: p.note, clear: p.clear, by: actorUsername_(p), role: role }); },
  'transfer.carry.save': function (p, role) { return transferCarrySave_({ input: p, by: actorUsername_(p), role: role }); },

  /* ---------- ผู้เช่า/การเข้าพัก (เฟส 2a · Cloudflare อย่างเดียว) ---------- */
  'tenant.list': function (p, role) { return tenantList_({ scope: p.scope, q: p.q, contractStatus: p.contractStatus }, role); },
  'tenant.get': function (p, role) { return tenantGet_({ id: p.id }, role); },
  'tenant.save': function (p, role) { return tenantSave_({ record: p.record }, role, actorUsername_(p)); },
  'tenancy.listRoom': function (p, role) { return tenancyListRoom_({ room: p.room, tenancyId: p.tenancyId }, role); },
  'tenancy.save': function (p, role) { return tenancySave_({ record: p.record }, role, actorUsername_(p)); },
  'tenancy.renew': function (p, role) { return tenancyRenew_({ id: p.id, months: p.months, start: p.start }, role, actorUsername_(p)); },
  'tenancy.addCo': function (p, role) { return tenancyAddCo_({ tenancyId: p.tenancyId, tenantId: p.tenantId, tenant: p.tenant }, role, actorUsername_(p)); },
  'tenancy.end': function (p, role) { return tenancyEnd_({ id: p.id, moveOutDate: p.moveOutDate, reason: p.reason, clear: p.clear }, role, actorUsername_(p)); },
  'tenancy.remove': function (p, role) { return tenancyRemove_({ id: p.id, reason: p.reason }, role, actorUsername_(p)); },
  'tenancy.syncRoom': function (p, role) { return tenancySyncRoom_({ room: p.room }, role, actorUsername_(p)); },
  'contractTpl.list': function (p, role) { return contractTplList_(role); },
  'contractTpl.get': function (p, role) { return contractTplGet_({ id: p.id, historyIndex: p.historyIndex }, role); },
  'contractTpl.fields': function (p, role) { return contractFields_(role); },
  'contractTpl.preview': function (p, role) { return contractTplPreview_({ id: p.id, html: p.html }, role); },
  'contractTpl.save': function (p, role) { return contractTplSave_({ id: p.id, name: p.name, html: p.html, isDefault: p.isDefault, archived: p.archived }, role, actorUsername_(p)); },
  'contractTpl.remove': function (p, role) { return contractTplRemove_({ id: p.id }, role, actorUsername_(p)); },
  'contractTpl.setDefault': function (p, role) { return contractTplSetDefault_({ id: p.id }, role, actorUsername_(p)); },
  'contract.render': function (p, role) { return contractRender_({ tenancyId: p.tenancyId }, role); },
  'contract.saveRoomText': function (p, role) { return contractSaveRoomText_({ tenancyId: p.tenancyId, html: p.html }, role, actorUsername_(p)); },
  'contract.resetRoomText': function (p, role) { return contractResetRoomText_({ tenancyId: p.tenancyId }, role, actorUsername_(p)); },
  'contract.setTemplate': function (p, role) { return contractSetTemplate_({ tenancyId: p.tenancyId, templateId: p.templateId }, role, actorUsername_(p)); },
  'tenancy.migratePreview': function () { return tenancyMigratePreview_(); },
  'tenancy.migrateApply': function (p, role) { return tenancyMigrateApply_({ acceptDifferences: p.acceptDifferences, previewKey: p.previewKey }, role, actorUsername_(p)); },

  /* ---------- รายงานสรุป (Cloudflare อย่างเดียว · ผู้ดูแลเท่านั้น · อ่านอย่างเดียว) ---------- */
  'horga.import': function (p) { return horgaImport_({ kind: p.kind, rows: p.rows, by: actorUsername_(p) }); },
  'horga.summary': function () { return horgaSummary_(); },
  'horga.rooms': function () { return horgaRooms_(); },
  'horga.applyRoom': function (p) { return horgaApplyRoom_({ room: p.room }); },
  'horgaView.tenants': function (p, role) { return horgaViewTenants_(role); },
  'horgaView.docs': function (p) { return horgaViewDocs_({ type: p.type, from: p.from, to: p.to, q: p.q }); },
  'horga.applyDocSeeds': function (p) { return horgaApplyDocSeeds_({ inv: p.inv, rc: p.rc }); },
  'billReport.invoices': function (p) { return billReportInvoices_({ month: p.month }); },
  'billReport.utility': function (p) { return billReportUtility_({ month: p.month }); },
  'billReport.cash': function (p) { return billReportCash_({ month: p.month }); },
  'billReport.tax': function (p) { return billReportTax_({ year: p.year }); },

  /* ---------- อ่านข้อความจากรูป ---------- */
  'ocr.read': function (p) { return ocrRead_(p); }
};

/** ชื่อผู้ใช้ของคนที่กำลังเรียก (ว่างถ้าเข้าผ่านลิงก์) */
function actorUsername_(payload) {
  return resolveActor_(payload).username || '';
}

/** ดึงตัวเลือก dropdown จาก SCHEMA เพื่อให้หน้าเว็บกับชีตใช้ชุดเดียวกันเสมอ */
function fieldOptions_(sheetName, key) {
  var cols = SCHEMA[sheetName] || [];
  for (var i = 0; i < cols.length; i++) {
    if (cols[i].key === key) return cols[i].options || [];
  }
  return [];
}


/* ══════════════════════════════════════════════════════════════
   Sync.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * Sync.gs — ข้อมูลตรงกันสองฝั่ง: Cloudflare (ตัวหลัก) ⇄ Apps Script (ตัวสำรอง)
 *
 * ไฟล์นี้รันทั้งสองฝั่ง (โค้ดชุดเดียวกัน) แบ่งงานกันแบบนี้
 *
 *   จด     ทุกครั้งที่เขียนแถว (insertRow_ / updateRow_ / deleteRow_ / bulkInsert_
 *          / setSetting_ / เขียนทั้งชีต) จะจดการเปลี่ยนแปลงเป็น "op" ไว้
 *   ส่ง     จบคำสั่งแล้วส่ง op ทั้งหมดไปอีกฝั่งทันที
 *          Apps Script → Cloudflare ส่งตรงด้วย UrlFetchApp (syncDeliver_ ด้านล่าง)
 *          Cloudflare → Apps Script ตัว Durable Object เป็นคนส่ง (cloudflare/server.js)
 *   รับ     applySyncOps_ เขียนลงชีตของตัวเองโดยไม่จดซ้ำ (กันส่งกลับไปกลับมา)
 *
 * op หนึ่งตัว:
 *   { s: ชีต, k: รหัสแถว, r: ข้อมูลทั้งแถว | null (= ลบ), t: เวลาที่เปลี่ยน }
 *   { s: ชีต, all: [ทุกแถว], t }   ← เขียนทั้งชีตใหม่ (ย้ายข้อมูล / นำเข้าแบบแทนที่)
 *   { s: ActivityLog, add: แถว, t } ← ประวัติการแก้ไข เพิ่มอย่างเดียว
 *   { s: Sessions, revoke: ชื่อผู้ใช้, dev: true|false, t } ← ให้ออกจากระบบทุกเครื่อง / ยกเลิก PIN ทุกเครื่อง
 *       (ไม่ส่งรหัสการเข้าใช้งานข้ามระบบ ส่งแค่คำสั่งให้อีกฝั่งลบของตัวเอง)
 *
 * กันรับซ้ำ: ผู้ส่งติดเลขลำดับให้ทุก op (_g จาก Apps Script · _o จาก Cloudflare)
 * ผู้รับจำเลขล่าสุดที่ทำแล้ว ถ้าคำตอบหายระหว่างทางแล้วผู้ส่งส่งซ้ำ ก็ไม่ทำซ้ำ (ประวัติไม่งอก)
 * กันโค้ดคนละรุ่น: ทุกชุดแนบ schemaVersion ผู้รับที่รุ่นไม่ตรงจะปฏิเสธ ผู้ส่งเก็บเข้าคิวรอจนอัปเดตครบ
 *
 * ไม่ซิงก์ชีต Sessions — การเข้าใช้งานแยกกันแต่ละฝั่ง รหัสการเข้าใช้งานจึงไม่ต้องเดินทางข้ามระบบ
 * ส่งไม่สำเร็จ (อีกฝั่งล่ม/เน็ตหลุด) เก็บเข้าคิวแล้วลองใหม่เองจนกว่าจะสำเร็จ
 */

var SYNC_SKIP = [SHEETS.SESSIONS].concat(BILL_SHEETS);

/** คำสั่งที่ต้องใช้ Google Drive/อีเมล — ฝั่ง Cloudflare ส่งต่อให้ Apps Script ทำแทน */
var SYNC_PROXY_ACTIONS = ['file.upload', 'file.trash', 'ocr.read',
                          'backup.backupNow', 'backup.history', 'notify.send'];

function syncable_(name) { return !!SCHEMA[name] && SYNC_SKIP.indexOf(name) < 0; }
function syncKey_(name) { return SCHEMA[name][0].key; }

/** รันอยู่บน Cloudflare หรือไม่ — ตัวรันฝั่ง Cloudflare ประกาศทับให้คืน true */
function onCloudflare_() { return false; }

/* ------------------------------------------------------------------ */
/*  จดการเปลี่ยนแปลง                                                   */
/* ------------------------------------------------------------------ */

var SYNC_OUT_ = null;        // { ops: [], full: {} } ระหว่างคำสั่ง · null = ไม่ได้จด
var SYNC_APPLYING_ = false;  // กำลังเขียนสิ่งที่อีกฝั่งส่งมา — ห้ามจดซ้ำ ไม่งั้นส่งกลับไปกลับมาไม่จบ

function syncBegin_() { SYNC_OUT_ = { ops: [], full: {} }; }

function syncRowOut_(name, row) {
  var out = {};
  SCHEMA[name].forEach(function (c) { out[c.key] = row[c.key] === undefined ? '' : row[c.key]; });
  return out;
}

/** แถวหนึ่งถูกเพิ่ม/แก้ (row) หรือถูกลบ (row = null, key = รหัส) */
function syncNote_(name, row, key) {
  if (!SYNC_OUT_ || SYNC_APPLYING_ || !syncable_(name)) return;
  var t = Date.now();
  if (name === SHEETS.LOG) {
    if (row) SYNC_OUT_.ops.push({ s: name, add: syncRowOut_(name, row), t: t });
    return;
  }
  var k = String(row ? row[syncKey_(name)] : key);
  if (!k) return;
  SYNC_OUT_.ops.push({ s: name, k: k, r: row ? syncRowOut_(name, row) : null, t: t });
}

/** ให้ออกจากระบบทุกเครื่องของผู้ใช้ (dev = เฉพาะอุปกรณ์ที่ตั้ง PIN) — อีกฝั่งต้องทำตามด้วย */
function syncNoteRevoke_(username, dev) {
  if (!SYNC_OUT_ || SYNC_APPLYING_) return;
  var u = String(username || '').trim();
  if (u) SYNC_OUT_.ops.push({ s: SHEETS.SESSIONS, revoke: u, dev: !!dev, t: Date.now() });
}

/** ฝั่งรับ: ลบการเข้าใช้งานของผู้ใช้นั้นในระบบของตัวเอง (ไม่จดซ้ำ ไม่ลงประวัติซ้ำ) */
function syncApplyRevoke_(username, dev) {
  var u = normUsername_(username);
  var rows = readRows_(SHEETS.SESSIONS);
  var n = 0;
  for (var i = rows.length - 1; i >= 0; i--) {
    if (normUsername_(rows[i].username) !== u) continue;
    if (dev && rows[i].kind !== 'อุปกรณ์') continue;
    deleteRow_(SHEETS.SESSIONS, rows[i]._row, rows[i]); n++;
  }
  return n;
}

/** ทั้งชีตถูกเขียนใหม่ — ตอนส่งค่อยอ่านสภาพล่าสุดทั้งชีต */
function syncNoteSheet_(name) {
  if (!SYNC_OUT_ || SYNC_APPLYING_ || !syncable_(name) || name === SHEETS.LOG) return;
  SYNC_OUT_.full[name] = Date.now();
}

/** จบคำสั่ง: รวม op ของคำสั่งนี้แล้วส่ง */
function syncEnd_() {
  var cur = SYNC_OUT_;
  SYNC_OUT_ = null;
  if (!cur) return [];
  var full = cur.full;
  var ops = cur.ops.filter(function (op) { return !full[op.s]; });   // เขียนทั้งชีตแล้ว แถวย่อยไม่ต้องส่ง
  Object.keys(full).forEach(function (name) {
    ops.push({ s: name, all: readRows_(name).map(function (r) { return syncRowOut_(name, r); }), t: full[name] });
  });
  if (ops.length) syncDeliver_(ops);
  return ops;
}

/* ------------------------------------------------------------------ */
/*  รับการเปลี่ยนแปลงจากอีกฝั่ง                                          */
/* ------------------------------------------------------------------ */

/**
 * @param {Array} ops
 * @param {{accept?:function(Object):boolean, keepNewer?:function(string,string,number):boolean,
 *          dropIncoming?:function(string,string,number):boolean}=} opts
 *   accept        รับ op แถวนี้ไหม (ฝั่ง Cloudflare ใช้กันข้อมูลเก่ามาทับข้อมูลที่ใหม่กว่า)
 *   keepNewer     ตอนเขียนทั้งชีต แถวไหนของเราใหม่กว่า ให้เก็บของเราไว้
 *   dropIncoming  ตอนเขียนทั้งชีต แถวที่เราเพิ่งลบไป (หลังเวลาของชุดนี้) ไม่ต้องเอากลับมา
 *   strict        เจอ op ที่ทำไม่ได้ให้หยุดทั้งชุด (ใช้ตอนย้ายข้อมูลตั้งต้น — ต้องครบหรือไม่ทำเลย)
 *                 ไม่ตั้ง = ข้าม op นั้นแล้วทำตัวที่เหลือต่อ ไม่ให้ op เดียวขวางการซิงก์ไปตลอด
 * @return {number} จำนวน op ที่เขียนจริง
 */
function applySyncOps_(ops, opts) {
  opts = opts || {};
  var n = 0;
  SYNC_APPLYING_ = true;
  try {
    (ops || []).forEach(function (op) {
      if (!op) return;
      try {
        n += applySyncOp_(op, opts);
      } catch (e) {
        if (opts.strict) throw e;
        console.error('applySyncOps_: ข้าม op ' + op.s + '/' + (op.k || op.revoke || (op.all ? 'ทั้งชีต' : 'add')) + ' -> ' + e);
        if (opts.failed) opts.failed.push({ s: op.s, k: op.k, error: String(e && e.message || e) });
      }
    });
  } finally {
    SYNC_APPLYING_ = false;
  }
  return n;
}

/** ทำ op เดียว · คืนจำนวนที่เขียนจริง (0 หรือ 1) */
function applySyncOp_(op, opts) {
  if (op.revoke) { syncApplyRevoke_(op.revoke, op.dev); return 1; }
  if (!syncable_(op.s)) return 0;
  var name = op.s, key = syncKey_(name);
  if (op.add) { insertRow_(name, op.add); return 1; }
  if (op.all) {
    var merged = {}, order = [];
    op.all.forEach(function (r) {
      var k = String(r[key]);
      if (opts.dropIncoming && opts.dropIncoming(name, k, op.t)) return;
      if (!(k in merged)) order.push(k);
      merged[k] = r;
    });
    if (opts.keepNewer) {
      readRows_(name).forEach(function (r) {
        var k = String(r[key]);
        if (!opts.keepNewer(name, k, op.t)) return;
        if (!(k in merged)) order.push(k);
        merged[k] = r;
      });
    }
    rewriteSheet_(name, order.map(function (k) { return merged[k]; }));
    return 1;
  }
  if (opts.accept && !opts.accept(op)) return 0;
  var found = findRow_(name, op.k, key);
  if (!op.r) {
    if (!found) return 0;
    deleteRow_(name, found._row, found);
    return 1;
  }
  if (found) updateRow_(name, found._row, Object.assign({}, found, op.r));
  else insertRow_(name, op.r);
  return 1;
}

/** รุ่นโครงสร้างข้อมูลของอีกฝั่งเข้ากับเราไหม (ไม่แนบมา = โค้ดรุ่นแรกที่ยังไม่ส่งค่านี้ ถือว่าเข้ากัน) */
function syncSchemaOk_(v) {
  return v === undefined || v === null || v === '' || Number(v) === SCHEMA_VERSION;
}

/** ข้อมูลทั้งระบบสำหรับให้อีกฝั่งตั้งต้น (รวมค่าลับ เพราะเป็นระบบของเจ้าของคนเดียวกัน · ไม่รวม Sessions) */
function syncExport_() {
  var sheets = {};
  Object.keys(SHEETS).forEach(function (k) {
    var name = SHEETS[k];
    if (!syncable_(name)) return;
    var rows = readRows_(name).map(function (r) { return syncRowOut_(name, r); });
    if (name === SHEETS.LOG) rows = rows.slice(-SYNC_LOG_KEEP);
    sheets[name] = rows;
  });
  return { schemaVersion: SCHEMA_VERSION, version: APP.VERSION, sheets: sheets };
}

var SYNC_LOG_KEEP = 20000;   // ประวัติการแก้ไขที่ส่งไปตั้งต้น (ฉบับเต็มอยู่ในชีตเสมอ)

/* ------------------------------------------------------------------ */
/*  ฝั่ง Apps Script: ส่งไป Cloudflare + คิวลองใหม่                      */
/* ------------------------------------------------------------------ */

var SYNC_PROP = {
  SECRET: 'SYNC_SECRET',      // รหัสลับที่สองฝั่งใช้ยืนยันกัน (สร้างตอนจับคู่)
  CF_URL: 'CF_URL',           // ที่อยู่ของระบบบน Cloudflare
  QUEUE: 'SYNC_QUEUE',        // op ที่ส่งไม่สำเร็จ รอส่งใหม่
  SEQ: 'SYNC_SEQ',            // เลขลำดับ op ล่าสุดที่ส่งออก
  CF_DONE: 'SYNC_CF_DONE',    // เลขลำดับ op จาก Cloudflare ที่ทำไปแล้ว (กันทำซ้ำ)
  RESYNC: 'SYNC_RESYNC',      // คิวยาวเกินที่เก็บได้ → ส่งทั้งชีตแทน
  LAST_OK: 'SYNC_LAST_OK',
  LAST_ERR: 'SYNC_LAST_ERROR'
};
var SYNC_QUEUE_MAX = 8000;    // ไบต์ — Script Properties เก็บได้ราว 9 KB ต่อค่า

function syncConfigured_() {
  return !!(props_().getProperty(SYNC_PROP.SECRET) && props_().getProperty(SYNC_PROP.CF_URL));
}

/** ส่ง op ไปอีกฝั่ง — ฝั่ง Cloudflare ประกาศทับฟังก์ชันนี้ (ให้ Durable Object เป็นคนส่ง) */
function syncDeliver_(ops) {
  if (!syncConfigured_()) return false;
  // ทำใต้ล็อกเสมอ: คิวเก็บใน Script Properties แบบ อ่าน-แก้-เขียน ถ้าสองคำสั่งทำพร้อมกัน
  // อีกคนจะเขียนทับคิวของอีกคน (หรือ syncRetry ลบคิวที่เพิ่งต่อท้าย) แล้วการเปลี่ยนแปลงหาย
  try {
    return withScriptLock_(function () {
      syncTag_(ops);
      var queue = syncQueue_();
      var batch = queue.concat([ops]);
      var resync = syncResyncList_();
      if (!resync.length && syncPost_(batch)) {
        props_().deleteProperty(SYNC_PROP.QUEUE);
        return true;
      }
      syncEnqueue_(ops);
      return false;
    }, 30000);
  } catch (e) {
    console.error('syncDeliver_ -> ' + e);
    try { syncMarkResync_([ops]); } catch (e2) { console.error('syncMarkResync_ -> ' + e2); }
    return false;
  }
}

/** ติดเลขลำดับให้ทุก op (ฝั่ง Cloudflare ใช้กันทำซ้ำเมื่อส่งซ้ำ) */
function syncTag_(ops) {
  var seq = Number(props_().getProperty(SYNC_PROP.SEQ) || 0);
  ops.forEach(function (op) { if (op && op._g === undefined) op._g = ++seq; });
  props_().setProperty(SYNC_PROP.SEQ, String(seq));
}

/** ความยาวเป็นไบต์แบบ UTF-8 (ภาษาไทย 1 ตัว = 3 ไบต์ — ขีดจำกัดของ Script Properties นับเป็นไบต์) */
function utf8Len_(s) {
  return encodeURIComponent(String(s)).replace(/%[0-9A-F]{2}/gi, 'x').length;
}

/** จำว่าชีตไหนต้องส่งทั้งชีตใหม่ (ใช้เมื่อเก็บ op ทีละตัวไม่ไหว) */
function syncMarkResync_(batches) {
  var names = {};
  syncResyncList_().forEach(function (n) { names[n] = true; });
  batches.forEach(function (b) { (b || []).forEach(function (op) { if (op && syncable_(op.s) && op.s !== SHEETS.LOG) names[op.s] = true; }); });
  props_().setProperty(SYNC_PROP.RESYNC, JSON.stringify(Object.keys(names)));
}

function syncQueue_() {
  try { var q = JSON.parse(props_().getProperty(SYNC_PROP.QUEUE) || '[]'); return Array.isArray(q) ? q : []; }
  catch (e) { return []; }
}
function syncResyncList_() {
  try { var r = JSON.parse(props_().getProperty(SYNC_PROP.RESYNC) || '[]'); return Array.isArray(r) ? r : []; }
  catch (e) { return []; }
}

/** เก็บเข้าคิว · ถ้าคิวยาวเกินที่เก็บได้ จำแค่ว่าชีตไหนต้องส่งทั้งชีตใหม่ */
function syncEnqueue_(ops) {
  var queue = syncQueue_().concat([ops]);
  var text = JSON.stringify(queue);
  if (utf8Len_(text) <= SYNC_QUEUE_MAX) {
    try { props_().setProperty(SYNC_PROP.QUEUE, text); return; }
    catch (e) { console.error('syncEnqueue_ -> ' + e); }   // ใหญ่เกินจริง ๆ — ไปทางส่งทั้งชีตแทน
  }
  syncMarkResync_(queue);
  props_().deleteProperty(SYNC_PROP.QUEUE);
}

/** POST ไป Cloudflare · batch = รายการของชุด op (ส่งตามลำดับ) */
function syncPost_(batch) {
  var ops = [];
  batch.forEach(function (b) { ops = ops.concat(b); });
  try {
    var res = UrlFetchApp.fetch(String(props_().getProperty(SYNC_PROP.CF_URL)).replace(/\/+$/, '') + '/sync/apply', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true, followRedirects: true,
      payload: JSON.stringify({ secret: props_().getProperty(SYNC_PROP.SECRET), schemaVersion: SCHEMA_VERSION, ops: ops })
    });
    var reply = {};
    try { reply = JSON.parse(res.getContentText() || '{}') || {}; } catch (e2) { reply = {}; }
    var ok = res.getResponseCode() === 200 && reply.ok === true;
    if (ok) props_().setProperty(SYNC_PROP.LAST_OK, nowStamp_());
    else props_().setProperty(SYNC_PROP.LAST_ERR, nowStamp_() + ' · HTTP ' + res.getResponseCode() +
      (reply.error ? ' · ' + String(reply.error).slice(0, 160) : ''));
    return ok;
  } catch (e) {
    props_().setProperty(SYNC_PROP.LAST_ERR, nowStamp_() + ' · ' + String(e && e.message || e).slice(0, 200));
    return false;
  }
}

/** ตัวตั้งเวลา (ทุก 5 นาที) — ส่งสิ่งที่ค้างในคิวซ้ำ */
function syncRetry() {
  if (!syncConfigured_()) return 'ยังไม่ได้เชื่อมกับ Cloudflare';
  return withScriptLock_(function () {
    // คิว (การแก้ที่เก่ากว่า เลขลำดับน้อยกว่า) ต้องไปก่อน แล้วค่อยส่งทั้งชีต (สภาพล่าสุด) ทับ
    // กลับลำดับเมื่อไร ของเก่าจะไปทับของใหม่ และอีกฝั่งจะข้ามคิวเพราะเลขลำดับน้อยกว่าที่ทำไปแล้ว
    var queue = syncQueue_();
    if (queue.length) {
      if (!syncPost_(queue)) return 'ยังส่งไม่ได้ จะลองใหม่รอบหน้า';
      props_().deleteProperty(SYNC_PROP.QUEUE);
    }
    var resync = syncResyncList_();
    if (resync.length) {
      var t = Date.now();
      var ops = resync.filter(syncable_).map(function (name) {
        return { s: name, all: readRows_(name).map(function (r) { return syncRowOut_(name, r); }), t: t };
      });
      syncTag_(ops);
      if (!syncPost_([ops])) return 'ยังส่งไม่ได้ จะลองใหม่รอบหน้า';
      props_().deleteProperty(SYNC_PROP.RESYNC);
    }
    return 'ข้อมูลตรงกันแล้ว';
  }, 60000);
}

function installSyncTrigger_() {
  var mine = ['syncRetry', 'syncOnEdit', 'syncOnChange'];
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (mine.indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('syncRetry').timeBased().everyMinutes(5).create();
  var ss = getSpreadsheet_();
  ScriptApp.newTrigger('syncOnEdit').forSpreadsheet(ss).onEdit().create();
  ScriptApp.newTrigger('syncOnChange').forSpreadsheet(ss).onChange().create();
}

/* ------------------------------------------------------------------ */
/*  ฝั่ง Apps Script: คำขอที่ Cloudflare ส่งมา (ผ่าน doPost)             */
/* ------------------------------------------------------------------ */

/**
 * @param {Object} body  { op, secret, ... }
 *   pair    จับคู่ครั้งแรก — ยืนยันด้วย "กุญแจกู้ระบบ" ของ Apps Script แล้วสร้างรหัสลับร่วม
 *   export  ส่งข้อมูลทั้งระบบให้ Cloudflare ตั้งต้น
 *   apply   รับ op จาก Cloudflare
 *   api     ทำคำสั่งที่ต้องใช้ Drive/อีเมลแทน Cloudflare (ตรวจสิทธิ์ผู้ใช้มาแล้วที่ Cloudflare)
 *   ping    ตรวจว่ายังเชื่อมกันอยู่
 *   billBackup  เขียนไฟล์สำรองข้อมูลบิล/รูปลง Drive (รุ่น 1.12.0 ขึ้นไป)
 */
function syncHandle_(body) {
  body = body || {};
  try {
    runMigrations_();
    if (body.op === 'pair') return syncPair_(body);

    var secret = props_().getProperty(SYNC_PROP.SECRET);
    if (!secret || !safeEqual_(body.secret, secret)) return { ok: false, error: 'รหัสเชื่อมต่อไม่ถูกต้อง' };

    if (body.op === 'ping') return { ok: true, version: APP.VERSION, schemaVersion: SCHEMA_VERSION };
    if (body.op === 'export') return Object.assign({ ok: true }, syncExport_());
    if (body.op === 'apply') {
      if (!syncSchemaOk_(body.schemaVersion)) {
        return { ok: false, error: 'โค้ดสองฝั่งเป็นคนละรุ่น (Apps Script รุ่นข้อมูล ' + SCHEMA_VERSION + ' / Cloudflare ' +
          body.schemaVersion + ') — อัปเดตโค้ดให้ตรงกันก่อน ระหว่างนี้ข้อมูลรอในคิว ไม่หาย' };
      }
      var n = withScriptLock_(function () {
        // ส่งซ้ำ (คำตอบรอบก่อนหายระหว่างทาง) — op ที่ทำไปแล้วข้าม
        var done = Number(props_().getProperty(SYNC_PROP.CF_DONE) || 0), top = done;
        var fresh = (body.ops || []).filter(function (op) {
          var o = op && Number(op._o);
          if (!o) return true;
          if (o > top) top = o;
          return o > done;
        });
        var applied = applySyncOps_(fresh);
        if (top > done) props_().setProperty(SYNC_PROP.CF_DONE, String(top));
        return applied;
      }, 60000);
      return { ok: true, applied: n };
    }
    if (body.op === 'api') return syncProxyApi_(body);
    if (body.op === 'billBackup') return billBackupReceive_(body);   // ตัวหลักส่งข้อมูลบิล/รูปมาเขียนลง Drive (รุ่นเก่าไม่รู้จัก → ตอบ "ไม่รู้จักคำสั่ง" ตัวหลักจะรอให้อัปเดต)
    return { ok: false, error: 'ไม่รู้จักคำสั่ง: ' + body.op };
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
}

function syncPair_(body) {
  var adminKey = getSetting_('admin_token', '');
  if (!adminKey || !safeEqual_(String(body.adminKey || '').trim(), adminKey)) {
    logActivity_('จับคู่ Cloudflare ไม่สำเร็จ', 'กุญแจกู้ระบบไม่ถูกต้อง', '');
    return { ok: false, error: 'กุญแจกู้ระบบไม่ถูกต้อง' };
  }
  var url = String(body.cfUrl || '').trim().replace(/\/+$/, '');
  if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(url)) return { ok: false, error: 'ที่อยู่ Cloudflare ไม่ถูกต้อง' };
  var secret = randomToken_(48);
  props_().setProperty(SYNC_PROP.SECRET, secret);
  props_().setProperty(SYNC_PROP.CF_URL, url);
  props_().deleteProperty(SYNC_PROP.QUEUE);
  props_().deleteProperty(SYNC_PROP.RESYNC);
  props_().deleteProperty(SYNC_PROP.CF_DONE);   // Cloudflare ฐานข้อมูลใหม่อาจนับเลขใหม่ตั้งแต่ 1
  try { installSyncTrigger_(); } catch (e) { /* ไม่มีสิทธิ์ตั้งเวลา ก็ยังซิงก์สดได้ แค่ไม่มีลองใหม่อัตโนมัติ */ }
  logActivity_('จับคู่กับ Cloudflare', url, '');
  return { ok: true, secret: secret, execUrl: webAppUrl_(), sheetUrl: getSpreadsheet_().getUrl(), version: APP.VERSION };
}

/** คำสั่งที่ Cloudflare ส่งต่อมา (อัปโหลดไฟล์ OCR สำรองข้อมูล ส่งอีเมล) */
function syncProxyApi_(body) {
  var action = String(body.action || '');
  if (SYNC_PROXY_ACTIONS.indexOf(action) < 0) return { ok: false, error: 'คำสั่งนี้ส่งต่อมาไม่ได้: ' + action };
  var role = body.role;
  if (ROLES.indexOf(role) < 0) return { ok: false, error: 'สิทธิ์ไม่ถูกต้อง' };
  if (ADMIN_ONLY_ACTIONS.test(action) && role !== ROLE.ADMIN) return { ok: false, error: 'เฉพาะผู้ดูแลเท่านั้นที่ทำรายการนี้ได้' };
  if (MUTATING_ACTIONS.test(action) && roleRank_(role) < roleRank_(ROLE.EDITOR)) {
    return { ok: false, error: 'บัญชีนี้เปิดดูได้อย่างเดียว จึงแก้ไขข้อมูลไม่ได้' };
  }
  // งานพวกนี้อาจเขียนชีตด้วย (เช่น เวลาสำรองข้อมูลล่าสุด) — จดแล้วส่งกลับไป Cloudflare เหมือนคำสั่งปกติ
  syncBegin_();
  try {
    return { ok: true, data: withScriptLock_(function () { return API_ROUTES[action](body.payload || {}, role); }, 25000) };
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  } finally {
    try { syncEnd_(); } catch (e2) { console.error('sync -> ' + e2); }
  }
}

/* ------------------------------------------------------------------ */
/*  ฝั่ง Apps Script: พิมพ์แก้ในชีตโดยตรง                                */
/* ------------------------------------------------------------------ */

/**
 * ตัวตั้งเวลา "เมื่อแก้ไข/เมื่อเปลี่ยนแปลง" ของชีต — ส่งทั้งแผ่นที่ถูกแก้ไปให้ Cloudflare
 * (การแก้จากโค้ดไม่ทำให้ตัวนี้ทำงาน มีแต่คนพิมพ์ในชีตเท่านั้น จึงไม่ซ้ำกับการซิงก์ปกติ)
 * แผ่นทั้งแผ่นเพราะการลบ/แทรก/ลากแถวทำให้รู้ไม่ได้ว่าแถวไหนเปลี่ยน
 */
function syncOnEdit(e) {
  if (!syncConfigured_()) return;
  var names = [];
  try {
    var sh = (e && e.range && e.range.getSheet) ? e.range.getSheet() : (e && e.source ? e.source.getActiveSheet() : null);
    if (sh) names.push(sh.getName());
  } catch (err) { /* ไม่รู้ว่าแผ่นไหน */ }
  names = names.filter(function (n) { return syncable_(n) && n !== SHEETS.LOG; });
  if (!names.length) return;
  withScriptLock_(function () {
    var t = Date.now();
    syncDeliver_(names.map(function (name) {
      return { s: name, all: readRows_(name).map(function (r) { return syncRowOut_(name, r); }), t: t };
    }));
  }, 30000);
}
function syncOnChange(e) {
  // แก้ค่าในช่อง (EDIT) ตัว onEdit จัดการแล้ว · จัดรูปแบบ (FORMAT) ไม่เปลี่ยนข้อมูล — ส่งเฉพาะการเปลี่ยนโครง
  var structural = ['INSERT_ROW', 'REMOVE_ROW', 'INSERT_COLUMN', 'REMOVE_COLUMN', 'INSERT_GRID', 'REMOVE_GRID', 'OTHER'];
  if (!e || structural.indexOf(e.changeType) < 0) return;
  syncOnEdit(e);
}

/** สถานะการเชื่อมต่อ (หน้าตั้งค่า) */
function syncStatus_() {
  return {
    platform: onCloudflare_() ? 'cloudflare' : 'apps-script',
    paired: syncConfigured_(),
    peer: props_().getProperty(SYNC_PROP.CF_URL) || '',
    lastOk: props_().getProperty(SYNC_PROP.LAST_OK) || '',
    lastError: props_().getProperty(SYNC_PROP.LAST_ERR) || '',
    pending: syncQueue_().length + syncResyncList_().length
  };
}


/* ══════════════════════════════════════════════════════════════
   Notify.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * Notify.gs — สรุปสิ่งที่ต้องทำ ส่งเข้าอีเมล (และ LINE ถ้าตั้งค่าไว้)
 */

function installWeeklyTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'sendDigestNow') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('sendDigestNow')
    .timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(8)
    .inTimezone(APP.TIMEZONE).create();

  var msg = 'ตั้งการแจ้งเตือนอัตโนมัติแล้ว — ทุกวันจันทร์ 08:00 น.';
  alert_(msg);
  return msg;
}

function buildDigest_() {
  var d = dashboard_(String(new Date().getFullYear()));
  return {
    generatedAt: nowStamp_(),
    year: d.year,
    debtRemaining: d.debtMain.remaining,
    debtPercent: d.debtMain.percent,
    subRemaining: d.debtSub.remaining,
    openRepairs: d.repairs.openJobs,
    overdueRepairs: d.repairs.overdue,
    acPending: d.ac.roomsPending,
    acOverdue: d.ac.overdue,
    warrantyExpiring: d.purchases.warranty.expiring,
    spendThisYear: d.spendThisYear,
    alerts: d.alerts.slice(0, 25)
  };
}

function sendDigestNow() {
  var g = buildDigest_();
  var to = props_().getProperty(PROP.NOTIFY_EMAIL) || ownerEmail_();
  if (!to) return 'ไม่พบอีเมลปลายทาง — ตั้งค่า Script Property NOTIFY_EMAIL';

  var html = digestHtml_(g);
  MailApp.sendEmail({
    to: to,
    subject: '[' + APP.NAME + '] สรุปงานประจำสัปดาห์ ' + g.generatedAt.slice(0, 10),
    htmlBody: html
  });
  pushLine_(digestText_(g));
  logActivity_('ส่งสรุปแจ้งเตือน', to, g.alerts.length + ' รายการ');
  return 'ส่งสรุปไปที่ ' + to + ' แล้ว (' + g.alerts.length + ' รายการแจ้งเตือน)';
}

function digestHtml_(g) {
  var rows = g.alerts.map(function (a) {
    var color = a.level === 'danger' ? '#dc2626' : (a.level === 'warn' ? '#d97706' : '#2563eb');
    return '<tr>' +
      '<td style="padding:8px 10px;border-bottom:1px solid #eee;width:28px">' + a.icon + '</td>' +
      '<td style="padding:8px 10px;border-bottom:1px solid #eee">' +
        '<div style="color:' + color + ';font-weight:600">' + escapeHtml_(a.title) + '</div>' +
        '<div style="color:#666;font-size:13px">' + escapeHtml_(a.detail) + '</div>' +
      '</td></tr>';
  }).join('');

  return '<div style="font-family:\'Noto Sans Thai\',Tahoma,sans-serif;max-width:640px">' +
    '<h2 style="margin:0 0 4px">' + APP.NAME + '</h2>' +
    '<div style="color:#666;margin-bottom:16px">สรุปประจำสัปดาห์ · ' + g.generatedAt + '</div>' +
    '<table style="width:100%;border-collapse:collapse;margin-bottom:20px">' +
      kv_('หนี้หลักคงเหลือ', fmtMoney_(g.debtRemaining) + ' บาท (ชำระแล้ว ' + g.debtPercent.toFixed(1) + '%)') +
      kv_('หนี้รองคงเหลือ', fmtMoney_(g.subRemaining) + ' บาท') +
      kv_('ค่าใช้จ่ายปีนี้', fmtMoney_(g.spendThisYear) + ' บาท') +
      kv_('งานซ่อมค้าง', g.openRepairs + ' งาน (เกินกำหนด ' + g.overdueRepairs + ')') +
      kv_('ห้องที่ยังไม่ล้างแอร์ปีนี้', g.acPending.length + ' ห้อง') +
      kv_('ประกันใกล้หมดอายุ', g.warrantyExpiring + ' รายการ') +
    '</table>' +
    (rows ? '<h3 style="margin:0 0 8px">สิ่งที่ต้องทำ</h3><table style="width:100%;border-collapse:collapse">' + rows + '</table>'
          : '<p style="color:#16a34a">ไม่มีงานค้าง 🎉</p>') +
    '</div>';
}

function kv_(k, v) {
  return '<tr><td style="padding:6px 0;color:#666;width:200px">' + k + '</td>' +
         '<td style="padding:6px 0;font-weight:600">' + v + '</td></tr>';
}

function digestText_(g) {
  var lines = [
    APP.NAME + ' — สรุปประจำสัปดาห์',
    'หนี้หลักคงเหลือ ' + fmtMoney_(g.debtRemaining) + ' บาท (' + g.debtPercent.toFixed(1) + '%)',
    'งานซ่อมค้าง ' + g.openRepairs + ' งาน (เกินกำหนด ' + g.overdueRepairs + ')',
    'ห้องที่ยังไม่ล้างแอร์ปีนี้ ' + g.acPending.length + ' ห้อง',
    'ประกันใกล้หมด ' + g.warrantyExpiring + ' รายการ'
  ];
  return lines.join('\n');
}

/** ส่งเข้า LINE ผ่าน Messaging API (ถ้าตั้ง LINE_TOKEN + LINE_TO ไว้) */
function pushLine_(text) {
  var token = props_().getProperty(PROP.LINE_TOKEN);
  var to = props_().getProperty('LINE_TO');
  if (!token || !to) return false;
  try {
    UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + token },
      payload: JSON.stringify({ to: to, messages: [{ type: 'text', text: text }] }),
      muteHttpExceptions: true
    });
    return true;
  } catch (e) {
    console.warn('LINE push failed: ' + e);
    return false;
  }
}


function escapeHtml_(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}


/* ══════════════════════════════════════════════════════════════
   Web.gs
   ══════════════════════════════════════════════════════════════ */

/**
 * Web.gs — จุดเข้าเว็บแอป
 */

function doGet(e) {
  var key = safeKey_((e && e.parameter && e.parameter.key) || '');

  // อัปเดตโค้ดแล้วเปิดเว็บเลยโดยไม่ได้รัน START_HERE ก็ต้องย้ายคอลัมน์ให้ทัน
  // ไม่งั้นโค้ดใหม่จะอ่านชีตโครงเก่าแล้วข้อมูลเลื่อนคอลัมน์
  // (ถ้าย้ายไปแล้วจะเป็นแค่การอ่านค่า property หนึ่งครั้ง ไม่หน่วง)
  runMigrations_();

  rememberExecUrl_();   // ตอนนี้โค้ดทำงานอยู่ใน /exec จริง จึงจดที่อยู่ไว้ใช้ตอนแสดงลิงก์

  // หน้าเว็บเปิดได้เสมอ แต่จะเห็นแค่หน้าล็อกอินจนกว่าจะยืนยันตัวตนผ่าน
  // ตัวกันสิทธิ์จริงอยู่ในฟังก์ชัน api() ฝั่งเซิร์ฟเวอร์ ไม่ได้อยู่ที่หน้านี้
  var actor = resolveActor_({ _key: key });

  var t = HtmlService.createTemplateFromFile('Index');
  t.appName = APP.NAME;
  t.subtitle = APP.SUBTITLE;
  t.version = APP.VERSION;
  t.accessKey = key;          // กรองแล้ว ปลอดภัยที่จะฝังลงหน้าโดยตรง
  t.role = actor.role;
  t.theme = safeTheme_(getSetting_('theme', 'ตามเครื่อง'));

  return t.evaluate()
    .setTitle(APP.NAME)
    .setFaviconUrl('https://ssl.gstatic.com/docs/spreadsheets/forms/favicon_jfk2.png')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
  // ไม่ตั้ง XFrameOptionsMode.ALLOWALL — ถ้าเปิดให้เว็บอื่นฝังหน้านี้ได้ คนอื่นทำหน้าหลอก
  // ครอบหน้าระบบไว้ใต้ปุ่มของตัวเอง ให้คนที่ล็อกอินค้างอยู่กดลบ/แก้ข้อมูลโดยไม่รู้ตัวได้ (clickjacking)
  // ค่าตั้งต้นของ Apps Script เปิดผ่านลิงก์ /exec ได้ตามปกติ
}

/**
 * จุดรับคำขอจากระบบบน Cloudflare (ซิงก์ข้อมูล / จับคู่ / ทำงานที่ต้องใช้ Drive แทน)
 * ทุกคำขอยกเว้นการจับคู่ต้องมีรหัสลับร่วม ตรวจใน syncHandle_ (Sync.gs)
 */
function doPost(e) {
  var body = {};
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { body = {}; }
  return ContentService.createTextOutput(JSON.stringify(syncHandle_(body)))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * กรองกุญแจให้เหลือเฉพาะตัวอักษรที่ตัวสร้างกุญแจใช้จริง
 * เพื่อให้ฝังลงในหน้าเว็บด้วย <?!= ?> ได้อย่างปลอดภัย
 */
function safeKey_(k) {
  return String(k || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
}

/** ใช้ใน template: <?!= include('ui/Style') ?> */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/** ธีมที่ฝังลงหน้าได้อย่างปลอดภัย (ค่าอื่นถือว่าตามเครื่อง) */
function safeTheme_(v) {
  var s = String(v || '').trim();
  return (s === 'สว่าง' || s === 'มืด') ? s : 'ตามเครื่อง';
}

/** หน้าที่แสดงเมื่อระบบยังติดตั้งไม่เสร็จ หรือเปิดลิงก์ผิด */
function denyPage_() {
  var html =
    '<!doctype html><html lang="th"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;600&display=swap" rel="stylesheet">' +
    '<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0f1729;color:#e6ecf7;' +
    "font-family:'IBM Plex Sans Thai',sans-serif;padding:24px}" +
    '.b{max-width:420px;text-align:center}.b h1{font-size:19px;margin:0 0 10px}' +
    '.b p{color:#8794ab;font-size:14px;line-height:1.7;margin:0}' +
    '.ic{font-size:44px;margin-bottom:14px}</style></head><body>' +
    '<div class="b"><div class="ic">🔒</div>' +
    '<h1>' + APP.NAME + '</h1>' +
    '<p>ลิงก์นี้ไม่มีสิทธิ์เข้าใช้งาน<br>กรุณาขอลิงก์ที่ถูกต้องจากเจ้าของหอพัก</p>' +
    '</div></body></html>';
  return HtmlService.createHtmlOutput(html)
    .setTitle(APP.NAME)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

