import { classifyEmail, extractOtpCode } from './otp.js';

export const PIN_MS = 10 * 60_000;

// Keep the code in the copy control, without rewriting the underlying message.
export function displaySubject(title, code) {
  if (!code || !/^[a-z0-9]{4,8}$/i.test(code)) return title;
  const pattern = /^\d{6}$/.test(code) ? code.slice(0,3) + '[\\s-]?' + code.slice(3) : code;
  const stripped = (title || '').replace(new RegExp('\\b' + pattern + '\\b', 'gi'), '');
  if (stripped === title) return title || 'Verification code';
  const clean = stripped.replace(/\s+/g, ' ').replace(/^[\s:–—-]+|[\s:–—-]+$/g, '').trim();
  return clean.replace(/^is (your|the) /i, 'Your ').replace(/\s+is$/i, '') || 'Verification code';
}

export function expiryTime(email) {
  const text = [email.title, email.summary].join(' ').split(/\bOn .{0,140} wrote:/i)[0];
  const duration = text.match(/\b(?:valid for|expires? (?:in|after)|valid (?:only )?for (?:the )?next)\s+(?:the next |only )?(\d{1,3})\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?)\b/i);
  if (!duration || !Date.parse(email.issued)) return null;
  const unit = duration[2][0].toLowerCase();
  return Date.parse(email.issued) + Number(duration[1]) * ({s:1000,m:60000,h:3600000})[unit];
}

export function newestCode(emails, now = Date.now()) {
  let latest = null;
  for (const email of emails) {
    const ts = Date.parse(email.issued);
    if (!(ts <= now + 5000 && ts > now - PIN_MS) || ts <= (latest?.ts ?? 0)) continue;
    const code = extractOtpCode(email.title, email.summary);
    const expires = expiryTime(email);
    if (code && (!expires || expires > now)) latest = {email,code,ts,expires};
  }
  return latest;
}

export function groupMail(emails, filter, grouped, expanded, pin) {
  const buckets = new Map();
  const sorted = [...emails].sort((a,b) => Date.parse(b.issued) - Date.parse(a.issued));
  for (const email of sorted) {
    const category = classifyEmail(email.title,email.summary);
    if (filter === 'otp' && !category.otp) continue;
    if (filter === 'important' && !email.isImportant) continue;
    const thread = email.threadId || email.link?.match(/#inbox\/([^/?#]+)/)?.[1];
    const key = JSON.stringify([email.accountIndex,grouped && thread ? thread : email.id]);
    if (!buckets.has(key)) buckets.set(key,[]);
    buckets.get(key).push({...email,category,groupKey:key});
  }
  const rows = [];
  for (const group of buckets.values()) {
    const match = group.findIndex(e=>e.id===pin?.email.id && e.accountIndex===pin.email.accountIndex);
    if (match>0) group.unshift(...group.splice(match,1));
    group[0].threadCount=group.length;
    if (match>=0) group[0].pinned=true;
    const visible=expanded.has(group[0].groupKey) ? group : [group[0]];
    if (match>=0) rows.unshift(...visible);
    else rows.push(...visible);
  }
  return rows;
}
