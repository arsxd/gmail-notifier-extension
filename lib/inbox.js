import { classifyEmail, detectOtp } from './otp.js';

export const PIN_MS = 10 * 60_000;

// Keep the code in the copy control, without rewriting the underlying message.
export function displaySubject(title, code) {
  if (!code || !/^[a-z0-9]{4,8}$/i.test(code)) return title;
  const pattern = /^\d{6}$/.test(code) ? '(' + code.slice(0,3) + '[\\s-]?' + code.slice(3) + '|' + code.match(/../g).join('[ -]') + ')' : code;
  const stripped = (title || '').replace(new RegExp('\\b' + pattern + '\\b', 'gi'), '');
  if (stripped === title) return title || 'Verification code';
  const clean = stripped.replace(/\s+/g, ' ').replace(/^[\s:–—-]+|[\s:–—-]+$/g, '').trim();
  return clean.replace(/^is (your|the) /i, 'Your ').replace(/\s+is$/i, '') || 'Verification code';
}

export function expiryTime(email) {
  if (email.resolvedCode) return email.resolvedCode.deadline;
  const text = [email.title, email.summary].join(' ').split(/\bOn .{0,140} wrote:/i)[0];
  const duration = text.match(/\b(?:valid for|validity(?: of)?|expires? (?:in|after)|valid (?:only )?for (?:the )?next)\s+(?:the next |only )?(\d{1,3})\s*(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h)\b/i);
  if (!duration || !Date.parse(email.issued)) return null;
  const unit = duration[2][0].toLowerCase();
  return Date.parse(email.issued) + Number(duration[1]) * ({s:1000,m:60000,h:3600000})[unit];
}

// Bound clipboard eligibility even when a sender omits an expiry.
export function copyDeadline(email, now = Date.now()) {
  const issued = email.issuedMs || Date.parse(email.issued) || now;
  if (issued > now + 5000) return 0;
  return Math.min(issued + PIN_MS, expiryTime({...email,issued:new Date(issued).toISOString()}) ?? Infinity);
}

export function newestCode(emails, now = Date.now()) {
  let latest = null;
  for (const email of emails) {
    const ts = Date.parse(email.issued);
    if (!(ts <= now + 5000 && ts > now - PIN_MS) || ts <= (latest?.ts ?? 0)) continue;
    const match = email.resolvedCode ?? detectOtp(email.title, email.summary);
    if (!match) continue;
    const expires = expiryTime(email);
    if (expires && expires <= now) continue;
    // A newer uncertain message must not make the shortcut copy an older code.
    latest = {email,code:match.autoCopy ? match.code : null,ts,expires};
  }
  return latest?.code ? latest : null;
}

export function groupMail(emails, filter, grouped, expanded, pin) {
  const buckets = new Map();
  const sorted = [...emails].sort((a,b) => Date.parse(b.issued) - Date.parse(a.issued));
  for (const email of sorted) {
    const category = classifyEmail(email.title,email.summary,email.resolvedCode);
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
