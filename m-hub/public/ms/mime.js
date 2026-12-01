// สร้างอีเมลแบบ RFC 822 (UTF-8 ทั้งหัวเรื่องและเนื้อหา) สำหรับ Gmail API — ข้อความ + HTML + ไฟล์แนบ
import { encodeWord, encodeAddressList, splitEmails } from '../core/eml.js';

const enc = new TextEncoder();
function b64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}
const wrap76 = (s) => s.replace(/.{1,76}/g, '$&\r\n').trimEnd();
const isAscii = (s) => /^[\x20-\x7e]*$/.test(s);
const boundary = (tag) => `=_lams_${tag}_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;

// ชื่อไฟล์ภาษาไทยในไฟล์แนบ (RFC 2231 + RFC 2047 เพื่อให้โปรแกรมอีเมลทุกตัวอ่านได้)
function fileHeaders(name, type) {
  const encName = isAscii(name) ? `"${name.replace(/"/g, '')}"` : encodeWord(name).replace(/\r\n /g, ' ');
  const star = encodeURIComponent(name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  return [
    `Content-Type: ${type || 'application/octet-stream'}; name=${isAscii(name) ? encName : `"${encName}"`}`,
    `Content-Disposition: attachment; filename*=UTF-8''${star}`,
    'Content-Transfer-Encoding: base64',
  ];
}

/**
 * msg: { from, to, cc, bcc, replyTo, subject, text, html, messageId, headers: {X-...}, attachments: [{name, type, data: Uint8Array}] }
 * คืนสตริง RFC 822 (บรรทัดคั่นด้วย CRLF)
 */
export function buildMessage(msg) {
  const head = [
    'MIME-Version: 1.0',
    'Date: ' + new Date().toUTCString().replace('GMT', '+0000'),
    msg.from && 'From: ' + encodeAddressList(msg.from),
    'To: ' + encodeAddressList(msg.to),
    msg.cc && splitEmails(msg.cc).length && 'Cc: ' + splitEmails(msg.cc).join(', '),
    msg.bcc && splitEmails(msg.bcc).length && 'Bcc: ' + splitEmails(msg.bcc).join(', '),
    msg.replyTo && 'Reply-To: ' + encodeAddressList(msg.replyTo),
    'Subject: ' + encodeWord(msg.subject || ''),
    msg.messageId && `Message-ID: <${msg.messageId}>`,
    ...Object.entries(msg.headers || {}).map(([k, v]) => `${k}: ${v}`),
  ].filter(Boolean);
  const alt = boundary('alt');
  const altPart = [
    `Content-Type: multipart/alternative; boundary="${alt}"`, '',
    '--' + alt, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', wrap76(b64(enc.encode((msg.text || '').replace(/\r?\n/g, '\r\n')))), '',
    '--' + alt, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', wrap76(b64(enc.encode(msg.html || ''))), '',
    '--' + alt + '--',
  ];
  if (!msg.attachments || !msg.attachments.length) return [...head, ...altPart, ''].join('\r\n');
  const mix = boundary('mix');
  const parts = [...head, `Content-Type: multipart/mixed; boundary="${mix}"`, '', '--' + mix, ...altPart, ''];
  for (const a of msg.attachments) parts.push('--' + mix, ...fileHeaders(a.name, a.type), '', wrap76(b64(a.data)), '');
  parts.push('--' + mix + '--', '');
  return parts.join('\r\n');
}

// ขนาดอีเมลโดยประมาณหลังเข้ารหัส base64 (ใช้ตัดสินว่าจะแนบไฟล์หรือส่งเป็นลิงก์)
export const encodedSize = (bytes) => Math.ceil(bytes / 3) * 4 * (78 / 76);
