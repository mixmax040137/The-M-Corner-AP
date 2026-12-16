/**
 * The M Corner AP — ระบบบริหารหอพัก
 * Config.gs — ค่าคงที่ / โครงสร้างตารางทั้งหมดของระบบ
 *
 * ทุกอย่างที่ต้องแก้เพื่อปรับระบบให้เข้ากับหอพัก อยู่ในไฟล์นี้ไฟล์เดียว
 */

var APP = {
  NAME: 'The M Corner AP',
  SUBTITLE: 'ระบบบริหารหอพัก',
  VERSION: '1.24.0',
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
  DOC_LINKS: 'DocLinks',              // ลิงก์ดูเอกสารสาธารณะ /d/<token> (เฟส 3) — เก็บแต่แฮชของ token · Cloudflare อย่างเดียว
  LINE_BIND_CODES: 'LineBindCodes',   // รหัสผูก LINE ของผู้เช่า (เฟส 3b) — เก็บแต่แฮช · Cloudflare อย่างเดียว
  LINE_LINKS: 'LineLinks',            // บัญชี LINE ที่ผูกกับการเข้าพัก (เฟส 3b) — มี userId/ชื่อ จึงเป็นข้อมูลส่วนบุคคล (ผู้ดูแลเท่านั้น) · Cloudflare อย่างเดียว
  LINE_MESSAGES: 'LineMessages',      // คิว + ประวัติข้อความ LINE (เฟส 3) — Cloudflare อย่างเดียว · มี userId ของ LINE จึงไม่ติดไฟล์สำรอง Drive
  LINE_SLIPS: 'LineSlips',            // สลิปที่ผู้เช่าส่งมาทาง LINE (เฟส 3e) — Cloudflare อย่างเดียว · มี userId/ชื่อ จึงไม่ติดไฟล์สำรอง Drive
  TENANT_DOCS: 'TenantDocs'           // รูปบัตรประชาชนผู้เช่า (เฟส 2c ส่วน F) — ผู้ดูแลเท่านั้น · ไม่ส่งลง Drive
};

/** ตารางที่อยู่บน Cloudflare อย่างเดียว — ห้ามซิงก์ ห้ามสร้างใน Google Sheet (ประกาศที่เดียว ใช้ทุกจุด) */
var BILL_SHEETS = [
  SHEETS.BILL_ROOMS, SHEETS.BILL_SERVICES, SHEETS.BILL_ROOM_SERVICES,
  SHEETS.BILL_ACCOUNTS, SHEETS.BILL_UTILITIES, SHEETS.BILL_FILES, SHEETS.BILL_METERS, SHEETS.BILL_INVOICES, SHEETS.BILL_PAYMENTS,
  SHEETS.HORGA_INVOICES, SHEETS.HORGA_RECEIPTS, SHEETS.HORGA_TENANTS, SHEETS.TENANTS, SHEETS.TENANCIES, SHEETS.CONTRACT_TEMPLATES, SHEETS.MOVEIN_RECEIPTS, SHEETS.ROOM_CONDITIONS, SHEETS.SIGN_LINKS, SHEETS.TENANT_DOCS, SHEETS.BOOKINGS, SHEETS.ROOM_TRANSFERS, SHEETS.BILL_CARRY_LINES, SHEETS.LINE_MESSAGES, SHEETS.LINE_BIND_CODES, SHEETS.LINE_LINKS, SHEETS.DOC_LINKS, SHEETS.LINE_SLIPS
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
/** คิว + ประวัติข้อความ LINE (เฟส 3) — id = UUID ใช้เป็น X-Line-Retry-Key ด้วย (ส่งซ้ำด้วยรหัสเดิมจะไม่ซ้ำที่ปลายทาง) */
SCHEMA[SHEETS.LINE_MESSAGES] = [
  { key: 'id',          label: 'รหัส (UUID · ใช้เป็น retry key)', type: 'text' },
  { key: 'at',          label: 'สร้างเมื่อ',             type: 'text' },
  { key: 'kind',        label: 'ชนิด (bill/receipt/remind_before/remind_after/test/reply)', type: 'text' },
  { key: 'refKind',     label: 'ชนิดเอกสารอ้างอิง',       type: 'text' },
  { key: 'refId',       label: 'รหัสเอกสารอ้างอิง',       type: 'text' },
  { key: 'room',        label: 'ห้อง',                  type: 'text' },
  { key: 'tenancyId',   label: 'รหัสการเข้าพัก',          type: 'text' },
  { key: 'userId',      label: 'LINE userId (ผู้ดูแลเท่านั้น)', type: 'text' },
  { key: 'displayName', label: 'ชื่อที่แสดงใน LINE (ผู้ดูแลเท่านั้น)', type: 'text' },
  { key: 'text',        label: 'ข้อความ',               type: 'multiline' },
  { key: 'status',      label: 'สถานะ (queued/sent/failed/skipped)', type: 'text' },
  { key: 'error',       label: 'เหตุผลที่ไม่สำเร็จ/ข้าม',   type: 'text' },
  { key: 'sentAt',      label: 'ส่งเมื่อ',               type: 'text' },
  { key: 'by',          label: 'สร้างโดย',               type: 'text' },
  { key: 'day',         label: 'วันที่ (ไทย yyyy-mm-dd)', type: 'text' },
  { key: 'attempts',    label: 'จำนวนครั้งที่ลองส่ง',      type: 'number' },
  { key: 'nextAt',      label: 'ลองส่งใหม่ได้เมื่อ (ms)',  type: 'number' },
  { key: 'updatedAt',   label: 'แก้ไขล่าสุด',            type: 'text' },
  { key: 'batch',       label: 'ชุดการส่ง (ส่งบิลหลายผู้รับพร้อมกัน)', type: 'text' },
  { key: 'resentId',    label: 'รหัสข้อความที่ส่งใหม่แทน (3f)',        type: 'text' }
];
/** รหัสผูก LINE ของผู้เช่า (เฟส 3b) — เก็บเฉพาะแฮช (รหัสจริงเห็นครั้งเดียวตอนสร้าง) · หนึ่งการเข้าพักมีรหัสที่ใช้งานได้ชุดเดียว */
/** ลิงก์ดูเอกสารสาธารณะ (เฟส 3) — token สุ่ม 32 ตัว เก็บเฉพาะแฮช · เปิดดูเอกสารฉบับเดียวผ่าน /d/<token> */
SCHEMA[SHEETS.DOC_LINKS] = [
  { key: 'id',         label: 'รหัส',                          type: 'text' },
  { key: 'tokenHash',  label: 'แฮชของ token',                  type: 'text' },
  { key: 'kind',       label: 'ชนิดเอกสาร (INV/RC/RI/RD/RO/RB)', type: 'text' },
  { key: 'refId',      label: 'รหัสเอกสารอ้างอิง',              type: 'text' },
  { key: 'room',       label: 'ห้อง',                          type: 'text' },
  { key: 'expiresAt',  label: 'หมดอายุ (ms)',                  type: 'number' },
  { key: 'createdAt',  label: 'สร้างเมื่อ',                     type: 'text' },
  { key: 'createdBy',  label: 'สร้างโดย',                      type: 'text' },
  { key: 'revokedAt',  label: 'ยกเลิกเมื่อ',                    type: 'text' },
  { key: 'lastViewAt', label: 'เปิดดูล่าสุด',                   type: 'text' },
  { key: 'views',      label: 'จำนวนครั้งที่เปิดดู',              type: 'number' }
];
/** สลิปจาก LINE (เฟส 3e) — รูปอยู่ในตารางรูป (รหัส LSL-…) · สถานะ รอตรวจ|บันทึกแล้ว|ไม่ใช่สลิป · userId/ชื่อ = ผู้ดูแลเท่านั้น */
SCHEMA[SHEETS.LINE_SLIPS] = [
  { key: 'id',          label: 'รหัส',                          type: 'text' },
  { key: 'at',          label: 'ได้รับเมื่อ',                    type: 'text' },
  { key: 'userId',      label: 'LINE userId (ผู้ดูแลเท่านั้น)',     type: 'text' },
  { key: 'displayName', label: 'ชื่อที่แสดงใน LINE (ผู้ดูแลเท่านั้น)', type: 'text' },
  { key: 'tenancyId',   label: 'รหัสการเข้าพัก',                  type: 'text' },
  { key: 'room',        label: 'ห้อง',                          type: 'text' },
  { key: 'messageId',   label: 'รหัสข้อความรูปใน LINE',           type: 'text' },
  { key: 'blobId',      label: 'รหัสรูป (LSL-…)',                type: 'text' },
  { key: 'status',      label: 'สถานะ (รอตรวจ/บันทึกแล้ว/ไม่ใช่สลิป)', type: 'text' },
  { key: 'paymentId',   label: 'รหัสรายการรับเงินที่บันทึก',        type: 'text' },
  { key: 'by',          label: 'ตรวจโดย',                       type: 'text' },
  { key: 'note',        label: 'หมายเหตุ/เหตุผล',                type: 'text' },
  { key: 'updatedAt',   label: 'แก้ไขล่าสุด',                    type: 'text' }
];
SCHEMA[SHEETS.LINE_BIND_CODES] = [
  { key: 'id',        label: 'รหัส',                  type: 'text' },
  { key: 'tenancyId', label: 'รหัสการเข้าพัก',          type: 'text' },
  { key: 'room',      label: 'ห้อง',                  type: 'text' },
  { key: 'codeHash',  label: 'แฮชของรหัส 8 หลัก',       type: 'text' },
  { key: 'expiresAt', label: 'หมดอายุ (ms)',           type: 'number' },
  { key: 'createdAt', label: 'สร้างเมื่อ',             type: 'text' },
  { key: 'createdBy', label: 'สร้างโดย',              type: 'text' },
  { key: 'revokedAt', label: 'ยกเลิกเมื่อ',            type: 'text' }
];
/** บัญชี LINE ที่ผูกแล้ว (เฟส 3b) — userId/ชื่อ = ผู้ดูแลเท่านั้น · ผู้รับข้อความของการเข้าพัก T = ลิงก์ active ในสายย้ายห้องเดียวกับ T */
SCHEMA[SHEETS.LINE_LINKS] = [
  { key: 'id',           label: 'รหัส',                          type: 'text' },
  { key: 'userId',       label: 'LINE userId (ผู้ดูแลเท่านั้น)',     type: 'text' },
  { key: 'displayName',  label: 'ชื่อที่แสดงใน LINE (ผู้ดูแลเท่านั้น)', type: 'text' },
  { key: 'tenantId',     label: 'รหัสผู้เช่า',                    type: 'text' },
  { key: 'tenancyId',    label: 'รหัสการเข้าพัก',                  type: 'text' },
  { key: 'room',         label: 'ห้อง (ตอนผูก)',                  type: 'text' },
  { key: 'status',       label: 'สถานะ (active/unlinked/blocked)', type: 'text' },
  { key: 'linkedAt',     label: 'ผูกเมื่อ',                      type: 'text' },
  { key: 'unlinkedAt',   label: 'เลิกผูกเมื่อ',                   type: 'text' },
  { key: 'unlinkReason', label: 'เหตุผลที่เลิกผูก',                type: 'text' },
  { key: 'by',           label: 'ผูกโดย',                        type: 'text' }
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
  // เฟส 3: LINE OA (ค่าตั้งที่ไม่ลับ · secret/token เก็บใน script property ไม่ใช่ที่นี่)
  { key: 'bill_line_auto_receipt', label: 'ส่งใบเสร็จทาง LINE อัตโนมัติ (1 = ส่ง · 0 = ไม่ส่ง)', value: '1', note: '' },
  { key: 'bill_line_remind_before_on', label: 'เตือนก่อนครบกำหนดทาง LINE (1 = เตือน · 0 = ไม่เตือน)', value: '1', note: '' },
  { key: 'bill_line_remind_before_days', label: 'เตือนก่อนครบกำหนดกี่วัน', value: '3', note: '' },
  { key: 'bill_line_remind_after_on', label: 'เตือนหลังครบกำหนดทาง LINE (1 = เตือน · 0 = ไม่เตือน)', value: '1', note: '' },
  { key: 'bill_line_remind_after_days', label: 'เตือนหลังครบกำหนดกี่วัน', value: '1', note: '' },
  { key: 'bill_line_remind_hour', label: 'ส่งข้อความเตือนตอนกี่โมง (0–23)', value: '9', note: 'เวลาไทย' },
  { key: 'bill_line_link_days', label: 'ลิงก์ดูเอกสารใช้ได้กี่วัน', value: '90', note: '' },
  { key: 'bill_line_quota_warn_pct', label: 'เตือนเมื่อใช้โควตาข้อความถึงกี่เปอร์เซ็นต์', value: '80', note: '' },
  { key: 'bill_line_quota_fallback', label: 'โควตาข้อความต่อเดือน (ใช้เมื่อถาม LINE ไม่ได้)', value: '300', note: 'แพ็กเกจฟรีของ LINE = 300 ข้อความ/เดือน' },
  { key: 'bill_line_bind_code_days', label: 'รหัสผูก LINE ของผู้เช่าใช้ได้กี่วัน', value: '14', note: '' },
  { key: 'bill_line_tpl_bill', label: 'ข้อความส่งใบแจ้งหนี้', value: 'เรียน คุณ{ชื่อ} (ห้อง {ห้อง})\n{หอพัก} ขอแจ้งใบแจ้งหนี้ประจำเดือน {เดือน}\nเลขที่ {เลขที่}\nยอดที่ต้องชำระ {ยอด} บาท\nครบกำหนดชำระวันที่ {วันครบกำหนด}\nดูรายละเอียดและสแกนจ่ายได้ที่ {ลิงก์}\nขอบคุณครับ', note: 'ตัวแทนที่ใช้ได้: {หอพัก} {ห้อง} {ชื่อ} {เดือน} {เลขที่} {ยอด} {วันครบกำหนด} {ลิงก์} {เอกสาร}' },
  { key: 'bill_line_tpl_receipt', label: 'ข้อความส่งใบเสร็จ', value: 'เรียน คุณ{ชื่อ} (ห้อง {ห้อง})\n{หอพัก} ขอบคุณที่ชำระเงินครับ ได้รับยอด {ยอด} บาท\nใบเสร็จเลขที่ {เลขที่}\nดูใบเสร็จได้ที่ {ลิงก์}', note: 'ตัวแทนที่ใช้ได้: {หอพัก} {ห้อง} {ชื่อ} {เดือน} {เลขที่} {ยอด} {วันครบกำหนด} {ลิงก์} {เอกสาร}' },
  { key: 'bill_line_tpl_remind_before', label: 'ข้อความเตือนก่อนครบกำหนด', value: 'เรียน คุณ{ชื่อ} (ห้อง {ห้อง})\nขอเรียนแจ้งว่าใบแจ้งหนี้เลขที่ {เลขที่} ยอด {ยอด} บาท จะครบกำหนดชำระวันที่ {วันครบกำหนด}\nดูรายละเอียดได้ที่ {ลิงก์}\nหากชำระแล้วต้องขออภัยที่รบกวนครับ', note: 'ตัวแทนที่ใช้ได้: {หอพัก} {ห้อง} {ชื่อ} {เดือน} {เลขที่} {ยอด} {วันครบกำหนด} {ลิงก์} {เอกสาร}' },
  { key: 'bill_line_tpl_remind_after', label: 'ข้อความเตือนหลังครบกำหนด', value: 'เรียน คุณ{ชื่อ} (ห้อง {ห้อง})\nใบแจ้งหนี้เลขที่ {เลขที่} ยอด {ยอด} บาท ครบกำหนดชำระเมื่อวันที่ {วันครบกำหนด} แล้ว ขอความกรุณาชำระโดยเร็วครับ\nดูรายละเอียดได้ที่ {ลิงก์}\nหากชำระแล้วต้องขออภัยที่รบกวนครับ', note: 'ตัวแทนที่ใช้ได้: {หอพัก} {ห้อง} {ชื่อ} {เดือน} {เลขที่} {ยอด} {วันครบกำหนด} {ลิงก์} {เอกสาร}' },
  { key: 'bill_line_tpl_slip_ack', label: 'ข้อความตอบเมื่อได้รับสลิป', value: 'ได้รับสลิปแล้วครับ ทางหอพักจะตรวจสอบและยืนยันให้โดยเร็ว', note: 'ตัวแทนที่ใช้ได้: {หอพัก} {ห้อง} {ชื่อ} {เดือน} {เลขที่} {ยอด} {วันครบกำหนด} {ลิงก์} {เอกสาร}' },
  { key: 'bill_line_tpl_linked', label: 'ข้อความตอบเมื่อผูกบัญชีสำเร็จ', value: 'ผูกบัญชี LINE กับห้อง {ห้อง} เรียบร้อยแล้วครับ ต่อไปนี้ {หอพัก} จะส่งใบแจ้งหนี้และใบเสร็จมาทางแชตนี้ พิมพ์ "บิล" เพื่อดูใบแจ้งหนี้ล่าสุด และส่งรูปสลิปการโอนมาได้เลยครับ', note: 'ตัวแทนที่ใช้ได้: {หอพัก} {ห้อง} {ชื่อ} {เดือน} {เลขที่} {ยอด} {วันครบกำหนด} {ลิงก์} {เอกสาร}' },
  { key: 'bill_line_tpl_welcome', label: 'ข้อความต้อนรับเมื่อเพิ่มเพื่อน', value: 'สวัสดีครับ ยินดีต้อนรับสู่ {หอพัก}\nหากเป็นผู้เช่า กรุณาพิมพ์รหัสผูกบัญชี 8 หลักที่ได้รับจากเจ้าของหอพัก เพื่อรับใบแจ้งหนี้และใบเสร็จทาง LINE ครับ', note: 'ตัวแทนที่ใช้ได้: {หอพัก} {ห้อง} {ชื่อ} {เดือน} {เลขที่} {ยอด} {วันครบกำหนด} {ลิงก์} {เอกสาร}' },
  { key: 'bill_line_tpl_latest_bill', label: 'ข้อความตอบเมื่อพิมพ์ "บิล"', value: 'ใบแจ้งหนี้ล่าสุดของห้อง {ห้อง}\nเลขที่ {เลขที่} ยอด {ยอด} บาท ครบกำหนด {วันครบกำหนด}\nดูรายละเอียดได้ที่ {ลิงก์}', note: 'ตัวแทนที่ใช้ได้: {หอพัก} {ห้อง} {ชื่อ} {เดือน} {เลขที่} {ยอด} {วันครบกำหนด} {ลิงก์} {เอกสาร}' },
  { key: 'bill_line_tpl_slip_unlinked', label: 'ข้อความตอบเมื่อส่งรูปแต่ยังไม่ผูกบัญชี', value: 'ยังไม่ได้ผูกบัญชี LINE กับห้องพัก จึงรับสลิปไม่ได้ครับ\nกรุณาพิมพ์รหัสผูกบัญชี 8 หลักที่ทางหอพักให้ไว้ก่อน แล้วส่งรูปสลิปอีกครั้ง', note: 'ตัวแทนที่ใช้ได้: {หอพัก}' },
  { key: 'bill_line_tpl_slip_fail', label: 'ข้อความตอบเมื่อรับรูปสลิปไม่สำเร็จ', value: 'ระบบรับรูปสลิปไม่สำเร็จครับ กรุณาส่งรูปอีกครั้ง หรือแจ้งทางหอพักโดยตรง', note: 'ตัวแทนที่ใช้ได้: {หอพัก} {ห้อง}' },
  { key: 'bill_line_tpl_no_bill', label: 'ข้อความตอบเมื่อไม่มีบิลค้าง', value: 'ขณะนี้ไม่มีใบแจ้งหนี้ค้างชำระของห้อง {ห้อง} ครับ', note: 'ตัวแทนที่ใช้ได้: {หอพัก} {ห้อง} {ชื่อ} {เดือน} {เลขที่} {ยอด} {วันครบกำหนด} {ลิงก์} {เอกสาร}' },
  { key: 'bill_line_tpl_admin_bound', label: 'ข้อความตอบเมื่อผูกผู้ดูแล', value: 'ผูกบัญชีผู้ดูแลแล้ว ระบบ {หอพัก} จะส่งข้อความแจ้งเตือนมาทางแชตนี้ครับ', note: 'ตัวแทนที่ใช้ได้: {หอพัก} {ห้อง} {ชื่อ} {เดือน} {เลขที่} {ยอด} {วันครบกำหนด} {ลิงก์} {เอกสาร}' },
  { key: 'bill_line_tpl_code_wrong', label: 'ข้อความตอบเมื่อรหัสผูกผิด/หมดอายุ', value: 'รหัสไม่ถูกต้องหรือหมดอายุ กรุณาตรวจสอบรหัสอีกครั้ง หรือขอรหัสใหม่จากเจ้าของหอพักครับ', note: 'ตัวแทนที่ใช้ได้: {หอพัก} {ห้อง} {ชื่อ} {เดือน} {เลขที่} {ยอด} {วันครบกำหนด} {ลิงก์} {เอกสาร}' },
  // เฟส 2a: เตือนสัญญาใกล้หมด (ไม่ขึ้นต้น bill_ แต่ถือเป็นค่าตั้งหอพักที่แก้ในหน้าตั้งค่าหอพัก — ดู billBuildingKey_)
  { key: 'tenancy_expiry_warn_days', label: 'จำนวนวันการแจ้งเตือนใกล้หมดสัญญา', value: '60', note: 'เหลือกี่วันก่อนวันสิ้นสุดสัญญาจึงขึ้น "ใกล้หมดสัญญา"' }
];
