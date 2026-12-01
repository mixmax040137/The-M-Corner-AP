// ผู้ให้บริการส่งอีเมล (interface เดียวกัน): Google (Gmail API + Drive) และ Microsoft 365 (Microsoft Graph)
// เชื่อมบัญชีผ่านหน้าต่างของ Google/Microsoft เอง — token อยู่ในหน่วยความจำเท่านั้น ไม่บันทึกลงเครื่อง
// เอกสารส่งตรงจากเบราว์เซอร์ไปยัง Google/Microsoft ไม่ผ่านเซิร์ฟเวอร์ของ M Hub

export const REDIRECT = () => location.origin + '/oauth.html';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- ข้อผิดพลาดที่จัดประเภทแล้ว ----------
// kind: auth (ต้องเชื่อมใหม่) · quota (ครบโควตาวันนี้) · rate (ถี่เกินไป ลองใหม่ได้) · temp (ชั่วคราว ลองใหม่ได้)
//       bad (ฉบับนี้ผิด ข้ามไปฉบับต่อไป) · blocked (ถูกบล็อก/ไม่มีสิทธิ์ หยุดงาน)
export class SendError extends Error {
  constructor(kind, message, detail = '') { super(message); this.kind = kind; this.detail = detail; }
}
const TH = {
  auth: 'การเชื่อมบัญชีหมดอายุหรือไม่มีสิทธิ์พอ — กด “เชื่อมบัญชีอีกครั้ง” แล้วส่งต่อได้เลย (ฉบับที่ยังไม่ส่งจะไม่ถูกส่งซ้ำ)',
  quota: 'ครบจำนวนที่บัญชีส่งได้ในวันนี้แล้ว — ระบบจะพักและส่งต่อวันถัดไป',
  rate: 'ส่งถี่เกินไป ผู้ให้บริการขอให้รอสักครู่',
  temp: 'ผู้ให้บริการขัดข้องชั่วคราว',
  bad: 'ผู้ให้บริการไม่รับฉบับนี้',
  blocked: 'บัญชีนี้ถูกบล็อกหรือไม่ได้รับอนุญาตให้ส่งผ่านแอป — หยุดงานไว้ก่อน',
};

function popupAndWait(url, { stateKey }) {
  return new Promise((resolve, reject) => {
    const w = window.open(url, 'larts-oauth', 'width=520,height=680');
    if (!w) return reject(new SendError('auth', 'เบราว์เซอร์บล็อกหน้าต่างเชื่อมบัญชี — อนุญาตป๊อปอัปสำหรับ M Hub แล้วลองใหม่'));
    let done = false;
    const onMsg = (e) => {
      if (e.origin !== location.origin || !e.data || e.data.type !== 'larts-oauth') return;
      if (e.data.params.state !== stateKey) return;
      done = true; cleanup(); resolve(e.data.params);
    };
    const timer = setInterval(() => { if (w.closed && !done) { cleanup(); reject(new SendError('auth', 'ปิดหน้าต่างก่อนอนุญาต — ถ้าหน้าต่างแจ้งว่า “Access blocked” หรือ “admin” แปลว่ามหาวิทยาลัยยังไม่อนุญาตแอปนี้ ดูวิธีขอ IT ในหน้าตั้งค่า', 'popup-closed')); } }, 600);
    const cleanup = () => { window.removeEventListener('message', onMsg); clearInterval(timer); };
    window.addEventListener('message', onMsg);
  });
}
const randState = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
const b64url = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function apiJson(r) { try { return await r.json(); } catch { return {}; } }

// ==================== Google ====================
export const G_SCOPES = {
  send: 'https://www.googleapis.com/auth/gmail.send',
  read: 'https://www.googleapis.com/auth/gmail.readonly',
  drive: 'https://www.googleapis.com/auth/drive.file',
};
const G_BASE = 'https://gmail.googleapis.com';
const D_BASE = 'https://www.googleapis.com';

export function googleProvider(cfg = {}) {
  let tok = null; // { access, expiresAt, scopes:Set, email, name }
  const api = {
    id: 'google', label: 'Google Workspace (Gmail)', maxAttachMB: 18,
    get account() { return tok ? { email: tok.email, name: tok.name } : null; },
    connected: () => !!tok && Date.now() < tok.expiresAt - 60000,
    expiresIn: () => (tok ? tok.expiresAt - Date.now() : 0),
    has: (s) => !!tok && tok.scopes.has(G_SCOPES[s]),
    async connect(want = ['send'], { prompt } = {}) {
      if (!cfg.clientId) throw new SendError('blocked', 'ยังไม่ได้ใส่ Google Client ID ในหน้าตั้งค่า');
      const scopes = new Set(['openid', 'email', 'profile', ...want.map((s) => G_SCOPES[s])]);
      if (tok) for (const s of tok.scopes) scopes.add(s);
      const state = randState();
      const q = new URLSearchParams({ client_id: cfg.clientId, redirect_uri: REDIRECT(), response_type: 'token', scope: [...scopes].join(' '), include_granted_scopes: 'true', state, ...(prompt ? { prompt } : {}), ...(tok && tok.email ? { login_hint: tok.email } : cfg.loginHint ? { login_hint: cfg.loginHint } : {}) });
      const p = await popupAndWait('https://accounts.google.com/o/oauth2/v2/auth?' + q, { stateKey: state });
      if (p.error) throw new SendError('blocked', p.error === 'access_denied' ? 'ไม่ได้อนุญาตสิทธิ์ (หรือมหาวิทยาลัยบล็อกแอปนี้) — ดูวิธีขอ IT ในหน้าตั้งค่า' : 'เชื่อม Google ไม่สำเร็จ: ' + p.error, p.error);
      const granted = new Set(String(p.scope || '').split(' '));
      if (!granted.has(G_SCOPES.send)) throw new SendError('blocked', 'ยังไม่ได้อนุญาตสิทธิ์ “ส่งอีเมล” — ลองใหม่แล้วติ๊กอนุญาตทุกช่อง');
      tok = { access: p.access_token, expiresAt: Date.now() + (+p.expires_in || 3600) * 1000, scopes: granted, email: tok && tok.email, name: tok && tok.name };
      const me = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { authorization: 'Bearer ' + tok.access } }).then(apiJson);
      tok.email = me.email || tok.email; tok.name = me.name || tok.name;
      return api.account;
    },
    disconnect() { tok = null; },
    async call(url, opts = {}) {
      if (!api.connected()) throw new SendError('auth', TH.auth);
      let r;
      try { r = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), authorization: 'Bearer ' + tok.access } }); }
      catch { throw new SendError('temp', 'เชื่อมต่อ Google ไม่ได้ (ตรวจอินเทอร์เน็ต)'); }
      if (r.ok) return r.status === 204 ? {} : apiJson(r);
      const j = await apiJson(r);
      const e = j.error || {};
      const reason = ((e.errors || [])[0] || {}).reason || e.status || '';
      const msg = String(e.message || '');
      if (r.status === 401) throw new SendError('auth', TH.auth, msg);
      if (/dailyLimitExceeded|quotaExceeded/i.test(reason) || /sending limit|daily (user )?sending|limit exceeded for sending/i.test(msg)) throw new SendError('quota', TH.quota, msg);
      if (r.status === 429 || /rateLimitExceeded|userRateLimitExceeded/i.test(reason)) throw new SendError('rate', TH.rate, msg);
      if (r.status === 403 && /insufficient|scope/i.test(reason + msg)) throw new SendError('auth', 'ยังไม่ได้อนุญาตสิทธิ์ที่ต้องใช้ — กดเชื่อมบัญชีอีกครั้ง', msg);
      if (r.status === 403 || /failedPrecondition|not enabled|disabled/i.test(reason + msg)) throw new SendError('blocked', TH.blocked + (msg ? ` (${msg})` : ''), msg);
      if (r.status >= 500) throw new SendError('temp', TH.temp, msg);
      throw new SendError('bad', TH.bad + (msg ? `: ${msg}` : ''), msg);
    },
    // ส่งอีเมล 1 ฉบับ (RFC 822) → { id }
    async send({ raw }) {
      const j = await api.call(G_BASE + '/upload/gmail/v1/users/me/messages/send?uploadType=media', { method: 'POST', headers: { 'content-type': 'message/rfc822' }, body: raw });
      return { id: j.id, threadId: j.threadId };
    },
    // มีฉบับนี้ในกล่อง Sent แล้วหรือยัง (ต้องมีสิทธิ์อ่าน)
    async findSent(messageId) {
      const j = await api.call(`${G_BASE}/gmail/v1/users/me/messages?q=${encodeURIComponent('rfc822msgid:' + messageId)}&includeSpamTrash=true`);
      return (j.messages || []).length > 0;
    },
    async listBounces(sinceDays = 14) {
      const q = `(from:mailer-daemon OR from:postmaster) newer_than:${sinceDays}d`;
      const j = await api.call(`${G_BASE}/gmail/v1/users/me/messages?q=${encodeURIComponent(q)}&maxResults=200`);
      const out = [];
      for (const m of j.messages || []) {
        const full = await api.call(`${G_BASE}/gmail/v1/users/me/messages/${m.id}?format=full`);
        const headers = Object.fromEntries((full.payload && full.payload.headers || []).map((x) => [x.name.toLowerCase(), x.value]));
        const texts = [];
        const walk = (p) => { if (!p) return; if (p.body && p.body.data && /text\//.test(p.mimeType || '')) texts.push(decodeB64Url(p.body.data)); (p.parts || []).forEach(walk); };
        walk(full.payload);
        out.push({ id: m.id, date: headers.date, failed: headers['x-failed-recipients'] || '', text: texts.join('\n') + '\n' + (full.snippet || '') });
      }
      return out;
    },
    // ---------- Drive (สิทธิ์ drive.file: เห็นเฉพาะไฟล์ที่แอปนี้สร้าง) ----------
    async driveFolder(name) {
      const j = await api.call(D_BASE + '/drive/v3/files?fields=id', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder' }) });
      return j.id;
    },
    async driveUpload(file, { name, folderId, convertTo } = {}) {
      const meta = { name: name || file.name, ...(folderId ? { parents: [folderId] } : {}), ...(convertTo ? { mimeType: convertTo } : {}) };
      const form = new FormData();
      form.append('metadata', new Blob([JSON.stringify(meta)], { type: 'application/json' }));
      form.append('file', file);
      return api.call(D_BASE + '/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink,name', { method: 'POST', body: form });
    },
    async driveShare(fileId, { email, anyone }) {
      const body = anyone ? { type: 'anyone', role: 'reader' } : { type: 'user', role: 'reader', emailAddress: email };
      await api.call(`${D_BASE}/drive/v3/files/${fileId}/permissions?sendNotificationEmail=false`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    },
    async driveDelete(fileId) { await api.call(`${D_BASE}/drive/v3/files/${fileId}`, { method: 'DELETE' }); },
    // แปลง DOCX → PDF ด้วย Google Docs ของผู้ใช้เอง แล้วลบไฟล์ชั่วคราวทิ้ง
    async docxToPdf(file) {
      const up = await api.driveUpload(file, { name: 'larts-temp-' + Date.now(), convertTo: 'application/vnd.google-apps.document' });
      try {
        if (!api.connected()) throw new SendError('auth', TH.auth);
        const r = await fetch(`${D_BASE}/drive/v3/files/${up.id}/export?mimeType=application/pdf`, { headers: { authorization: 'Bearer ' + tok.access } });
        if (!r.ok) throw new SendError(r.status === 401 ? 'auth' : 'temp', 'แปลงเป็น PDF ไม่สำเร็จ (HTTP ' + r.status + ')');
        return new Blob([await r.arrayBuffer()], { type: 'application/pdf' });
      } finally { await api.driveDelete(up.id).catch(() => {}); }
    },
  };
  return api;
}

function decodeB64Url(s) {
  try {
    const bin = atob(String(s).replace(/-/g, '+').replace(/_/g, '/'));
    return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  } catch { return ''; }
}

// ==================== Microsoft 365 (Graph) ====================
export function microsoftProvider(cfg = {}) {
  const tenant = cfg.tenant || 'organizations';
  const AUTH = `https://login.microsoftonline.com/${tenant}/oauth2/v2.0`;
  const SCOPE = 'openid profile offline_access User.Read Mail.Send';
  let tok = null; // { access, refresh, expiresAt, email, name }
  const api = {
    id: 'microsoft', label: 'Microsoft 365 / Outlook', maxAttachMB: 18,
    get account() { return tok ? { email: tok.email, name: tok.name } : null; },
    connected: () => !!tok && (Date.now() < tok.expiresAt - 60000 || !!tok.refresh),
    expiresIn: () => (tok ? tok.expiresAt - Date.now() : 0),
    has: (s) => !!tok && s === 'send',
    async connect() {
      if (!cfg.clientId) throw new SendError('blocked', 'ยังไม่ได้ใส่ Microsoft Client ID ในหน้าตั้งค่า');
      const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
      const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
      const state = randState();
      const q = new URLSearchParams({ client_id: cfg.clientId, response_type: 'code', redirect_uri: REDIRECT(), response_mode: 'query', scope: SCOPE, state, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account' });
      const p = await popupAndWait(AUTH + '/authorize?' + q, { stateKey: state });
      if (p.error) throw new SendError('blocked', 'เชื่อม Microsoft ไม่สำเร็จ: ' + (p.error_description || p.error), p.error);
      await api.token({ grant_type: 'authorization_code', code: p.code, code_verifier: verifier });
      const me = await api.call('https://graph.microsoft.com/v1.0/me');
      tok.email = me.mail || me.userPrincipalName; tok.name = me.displayName;
      return api.account;
    },
    async token(params) {
      const r = await fetch(AUTH + '/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: cfg.clientId, redirect_uri: REDIRECT(), scope: SCOPE, ...params }) });
      const j = await apiJson(r);
      if (!r.ok || !j.access_token) throw new SendError('auth', 'Microsoft ไม่ออก token: ' + (j.error_description || j.error || r.status));
      tok = { ...(tok || {}), access: j.access_token, refresh: j.refresh_token || (tok && tok.refresh), expiresAt: Date.now() + (+j.expires_in || 3600) * 1000 };
    },
    disconnect() { tok = null; },
    async call(url, opts = {}, { json = true } = {}) {
      if (!tok) throw new SendError('auth', TH.auth);
      if (Date.now() > tok.expiresAt - 60000) {
        if (!tok.refresh) throw new SendError('auth', TH.auth);
        await api.token({ grant_type: 'refresh_token', refresh_token: tok.refresh });
      }
      let r;
      try { r = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), authorization: 'Bearer ' + tok.access } }); }
      catch { throw new SendError('temp', 'เชื่อมต่อ Microsoft ไม่ได้ (ตรวจอินเทอร์เน็ต)'); }
      if (r.ok) return json && r.status !== 202 && r.status !== 204 ? apiJson(r) : {};
      const j = await apiJson(r);
      const code = (j.error && j.error.code) || '';
      const msg = (j.error && j.error.message) || '';
      if (r.status === 401) throw new SendError('auth', TH.auth, msg);
      if (/ExceededMessageLimit|SubmissionQuotaExceeded|quota/i.test(code + msg)) throw new SendError('quota', TH.quota, msg);
      if (r.status === 429) { const ra = +r.headers.get('retry-after') || 0; const e = new SendError('rate', TH.rate, msg); e.retryAfter = ra; throw e; }
      if (r.status === 403) throw new SendError('blocked', TH.blocked + (msg ? ` (${msg})` : ''), msg);
      if (r.status >= 500) throw new SendError('temp', TH.temp, msg);
      throw new SendError('bad', TH.bad + (msg ? `: ${msg}` : ''), msg);
    },
    // msg: { to, cc[], bcc[], replyTo, subject, html, attachments: [{name, type, data}] , headers }
    async send(m) {
      const toList = (arr) => (arr || []).filter(Boolean).map((address) => ({ emailAddress: { address } }));
      const message = {
        subject: m.subject, body: { contentType: 'HTML', content: m.html },
        toRecipients: toList([m.to]), ccRecipients: toList(m.cc), bccRecipients: toList(m.bcc),
        ...(m.replyTo ? { replyTo: toList([m.replyTo]) } : {}),
        internetMessageHeaders: Object.entries(m.headers || {}).filter(([k]) => /^x-/i.test(k)).map(([name, value]) => ({ name, value: String(value) })),
      };
      const total = (m.attachments || []).reduce((a, x) => a + x.data.length, 0);
      const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
      if (total <= 3 * 1024 * 1024) {
        message.attachments = (m.attachments || []).map((a) => ({ '@odata.type': '#microsoft.graph.fileAttachment', name: a.name, contentType: a.type, contentBytes: b64(a.data) }));
        await api.call('https://graph.microsoft.com/v1.0/me/sendMail', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message, saveToSentItems: true }) }, { json: false });
        return { id: '' };
      }
      // ไฟล์ใหญ่: สร้างฉบับร่าง → อัปโหลดไฟล์เป็นช่วง → ส่ง
      const draft = await api.call('https://graph.microsoft.com/v1.0/me/messages', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(message) });
      for (const a of m.attachments) {
        const sess = await api.call(`https://graph.microsoft.com/v1.0/me/messages/${draft.id}/attachments/createUploadSession`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ AttachmentItem: { attachmentType: 'file', name: a.name, size: a.data.length, contentType: a.type } }) });
        const CH = 3 * 1024 * 1024;
        for (let o = 0; o < a.data.length; o += CH) {
          const part = a.data.subarray(o, Math.min(a.data.length, o + CH));
          const r = await fetch(sess.uploadUrl, { method: 'PUT', headers: { 'content-range': `bytes ${o}-${o + part.length - 1}/${a.data.length}` }, body: part });
          if (!r.ok) throw new SendError(r.status >= 500 ? 'temp' : 'bad', 'อัปโหลดไฟล์แนบไป Outlook ไม่สำเร็จ (HTTP ' + r.status + ')');
        }
      }
      await api.call(`https://graph.microsoft.com/v1.0/me/messages/${draft.id}/send`, { method: 'POST' }, { json: false });
      return { id: draft.id };
    },
  };
  return api;
}

export { sleep };
