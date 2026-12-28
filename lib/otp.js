// A candidate can be useful to show without being safe to put on the clipboard.
const OTP_KEYWORD_RE = /\b(?:otp|one[- ]time|verification|verify|passcode|(?:security|login|log[- ]in|sign[- ]?in|auth(?:entication)?|confirmation|reset|access|secret|delivery|pickup)\s+code|2fa|two[- ](?:factor|step)|mfa|mpin|tpin)\b|सत्यापन कोड|ओटीपी|സ്ഥിരീകരണ കോഡ്|ഒടിപി|código de (?:verificación|acceso)|code de (?:vérification|connexion)|bestätigungscode|验证码|認証コード/iu;
const LABEL = /(?:\b(?:one[- ]time password|otp\)?|code|pin|passcode|mpin|tpin|2fa|mfa)|सत्यापन कोड|ओटीपी|സ്ഥിരീകരണ കോഡ്|ഒടിപി|código de (?:verificación|acceso)|code de (?:vérification|connexion)|bestätigungscode|验证码|認証コード)\s*(?:(?:is|es|est|ist|है|为|は)\s*)?[:：#=-]?\s*$/iu;
// A card suffix separates the OTP label from the actual code in bank alerts.
// Do not promote arbitrary phrases like "OTP assistance hotline is ...".
const CARD_OTP_LABEL = /\b(?:otp\)?|one[- ]time password)\s+for (?:your |the )?transaction\b(?:[^.!?\n]|\.\d){0,140}\bcard (?:ending|ends)(?: (?:with|in))?\s+\d{4}\s+is\s*$/i;
const REVERSE = /^\s*(?:is\s+)?(?:your\s+)?(?:one[- ]time\s+)?(?:otp|passcode|(?:verification|login|security|sign[- ]?in|access|authentication)\s+code)\b/i;
// Require explicit login or expiry wording for values separated from the label.
function loginCodeContext(before, after) {
  return /\b(?:enter this code to sign in|otp\)? for login on [\w.-]{1,32} is)\s*[:]?\s*$/i.test(before) ||
    /^\s*(?:is your secure login code\b|[-–] your [\w.-]{1,32} login code\b|here['’]s the code to log ?in\b)/i.test(after) ||
    (/\b(?:verification code|otp)\b[^.!?\n]{0,90}[.:]\s*$/i.test(before) &&
      /^\s*this (?:code|otp) (?:will expire|expires|is valid) (?:in|for) \d+ (?:minutes?|seconds?)\b/i.test(after));
}
const OTHER_LABEL = /\b(?:order|invoice|transaction|tracking|reference|ref|ticket|id|account|phone|card|(?:ending|ends)\s+(?:with|in)|ending|ends in|amount|balance|subtotal|total|zip|postal|area|promo|coupon|discount|product|country|booking id|flight|employee|customer|support|pincode|pin code)\s*(?:no\.?|number|id|code)?\s*(?:is)?\s*[:#=-]?\s*$/i;
const MONEY = /(?:(?:\b(?:INR|USD|EUR|GBP|Rs\.?)|[₹$€£])\s*)$/i;
const TOKEN = /\b(?:\d{2}(?:[ -]\d{2}){2}|\d{3}[ -]\d{3}|[a-zA-Z0-9]{4,8})\b/g;

export function looksLikeOtpEmail(subject, summary) {
  return OTP_KEYWORD_RE.test((subject || '') + ' ' + (summary || ''));
}

export function detectOtp(subject, summary) {
  const text = [subject,summary].join('\n')
    .split(/\bOn .{0,140} wrote:|-----Original Message-----|^-+ Forwarded message -+|^>/im,1)[0]
    .normalize('NFKC')
    // Bank email tables may leave HTML spacing or empty cells around a code.
    .replace(/\b(verification code)\s*\{(\d{4,8})\}/gi,'$1 $2')
    .replace(/&(?:nbsp|#0*160|#x0*a0);/gi,' ')
    .replace(/\b(never share your OTP)[\s|*-]+(\d{6})(?=[\s|*-]+Amount\b)/gi,'$1 $2')
    .replace(/[\u034f\u200b-\u200d\ufeff]/g,'')
    .replace(/https?:\/\/\S+|\S{1,80}@\S+|\b(?:\d{4}[-/]\d\d?[-/]\d\d?|\d\d?[-/]\d\d?[-/]\d{4})\b/gi,' … ');
  if (!OTP_KEYWORD_RE.test(text)) return null;
  // Prefer a directly labelled value over instructions and bare numbers.
  // Equal alternatives require review, and weaker alternatives block auto-copy.
  const choices = new Map();
  for (const match of text.matchAll(TOKEN)) {
    const code = match[0].replace(/[ -]/g,'');
    const letters = !/\d/.test(code);
    if (letters && !/^[A-Z]{6,8}$/.test(code)) continue;
    const before = text.slice(Math.max(0,match.index-220),match.index);
    const after = text.slice(match.index+match[0].length,match.index+match[0].length+70);
    if (OTHER_LABEL.test(before) || /\bbooking\s*(?:code|number|ref)\W*$/i.test(before) || MONEY.test(before) ||
        /(?:[0-9][-.,/]|[+])$/.test(before) || /^([-.,/]\d|\s*(?:INR|USD|EUR|GBP|seconds?|minutes?|hours?|mins?|secs?)\b)/i.test(after) ||
        /^\d+(?:s|m|h|sec|secs|min|mins|hr|hrs)$/i.test(code)) continue;
    // Helpline and phone numbers: digit groups joined by spaces, or a contact phrase just before.
    if (/\d $/.test(before) || /^ \d/.test(after) ||
        /\b(?:call|helpline|phone|tel|mobile|contact|customer care|toll[- ]free)\b[^.!?\n]{0,40}$/i.test(before)) continue;
    if (/\b(?:old|previous|expired|invalid|cancelled|revoked)\b[^.!?;\d]{0,28}$/i.test(before) ||
        /^\s*(?:(?:is|was|has|has been|is now)\s+)?(?:expired|invalid|revoked|no longer valid)\b/i.test(after)) continue;
    const labelled = LABEL.test(before) || REVERSE.test(after) || (/^\d{6}$/.test(code) && CARD_OTP_LABEL.test(before));
    const instructed = (/^\d{6}$/.test(code) && loginCodeContext(before,after)) || /\b(?:enter|use|type|input)\s*[:#]?\s*$/i.test(before);
    if (letters && (!labelled || /^(?:EXPIRES?|PLEASE|VERIFY|SECURE|SECRET|SHOULD|ALWAYS|ACCOUNT|INVALID|EXPIRED|SECURITY|CONFIRM|REQUEST|REQUIRED|RECEIVED|ENTERED|PROTECT|WITHOUT|CONTACT|SUPPORT)$/.test(code))) continue;
    if (!labelled && !instructed && !/^\d{4,8}$/.test(code)) continue;
    if (!labelled && !instructed && (/^20[0-3]\d$/.test(code) || !/\b(?:otp|passcode|verification code|login code|security code|sign[- ]?in code|one[- ]time)\b/i.test(text))) continue;
    const rank = labelled ? 3 : instructed ? 2 : 1;
    choices.set(code, Math.max(choices.get(code) || 0,rank));
  }
  if (!choices.size) return null;
  let best = 0;
  for (const rank of choices.values()) best = Math.max(best,rank);
  const top = [...choices].filter(([,rank])=>rank===best);
  if (top.length !== 1) return {code:null, autoCopy:false, ambiguous:true};
  const code = top[0][0];
  const high = best >= 2 && choices.size === 1 && /\d/.test(code) &&
    !/\b(?:postal|zip|promo|discount|coupon|reference|order|tracking)\s+code\b/i.test(text) &&
    !/^\s*(?:re|fw|fwd):/i.test(subject || '') &&
    !/\b(?:expired|previous|old|invalid|revoked|already used|no longer valid|do not use|ignore this code|superseded)\b/i.test(text);
  return {code, autoCopy: high};
}

export function extractOtpCode(subject, summary) {
  return detectOtp(subject, summary)?.code ?? null;
}

const CALENDAR_RE =
  /^(?:invitation|accepted|declined|tentative):|\b(?:invited you to|updated invitation|calendar invite|google calendar)\b/i;

const PARCEL_RE = /\b(?:delivery (?:scheduled|completed|attempt(?:ed)?|rescheduled|delayed|update)|attempted delivery|(?:order|package|parcel|courier|shipment|delivery)\b[^.!?\n]{0,55}\b(?:in transit|on (?:its|the) way|arriv(?:es|ing) (?:tomorrow|on|by|between)|has arrived|awaiting collection|expected (?:on|by)|ready for (?:pickup|collection)|returned to sender|picked up|delayed|rescheduled|otp|code)|(?:otp|code) for (?:your )?(?:delivery|pickup)|return (?:pickup|collected)|order (?:confirmed|cancelled|canceled|placed)|exchange (?:confirmed|approved))\b/i;
const JOURNEY_RE = /\b(?:(?:flight|train|bus|hotel reservation|hotel booking)\b[^.!?\n]{0,40}\b(?:delayed|cancelled|canceled|rescheduled|boarding|departs|check[- ]in|gate change|departure time|platform change)|(?:web|online|flight) check[- ]in|boarding gate|gate (?:change|updated)|boarding (?:now|begins))\b/i;

const DELIVERY_RE =
  /\b(out for delivery|tracking number|(?:order|package|parcel|courier|delivery|shipment)\b.{0,36}?\b(?:shipped|dispatched|shipment|delivered|arriv(?:es|ing) today))\b/i;

const TRAVEL_RE =
  /\b(boarding pass|e-ticket|eticket|pnr\s*(?:no|number|:)|(?:bus|rail|train) (?:booking confirmed|reservation confirmed)|flight\s+(?:confirmation|itinerary|booking|ticket)|train\s+ticket|(?:flight|hotel (?:booking|reservation))\b(?: to [^.!?\n]{1,40}?)? (?:is |has been )?confirmed)\b/i;

const REFUND_RE =
  /\b(refund\s+(?:processed|initiated|approved|credited|issued)|your\s+refund|amount\s+refunded|refund\s+of\s+(?:Rs\.?|INR|USD|EUR|GBP|₹|\$|€|£)?\s?\d)\b/i;

const RECEIPT_RE =
  /\b(tax\s+invoice|payment\s+receipt|billing\s+receipt|your\s+receipt\s+from|order\s+receipt|invoice\s*(?:#|no\.?|number)\s*[A-Z0-9-]+)\b/i;

const RENEWAL_RE =
  /\b(subscription\s+(?:renewed|renewal|expiring|canceled|cancelled)|auto-?renew(?:al|ing)?|trial\s+(?:ending|expires|ends\s+(?:soon|today|in))|upcoming\s+(?:renewal|charge))\b/i;

const SECURITY_RE =
  /\b(security alert|unusual activity|password was changed|account recovery|login attempt|unauthori[sz]ed access|new sign[- ]?in|unrecognized login|suspicious activity|password (?:changed|reset)|new device|shared some google account data|two[- ]step verification|recovery email)\b/i;

const STATEMENT_RE =
  /\b(statement of a\/c|e-statement|bank statement|account statement|credit card statement|monthly statement|bill generated|payment due|amount due)\b/i;

const TRANSACTION_ACTION_RE =
  /\b(payment failed|transaction failed|payment reversed|transaction reversed|debited|credited|spent|transaction alert|withdrawn|payment of|charged|purchase of|paid\s+(?:Rs\.?|INR|USD|EUR|GBP|₹|\$|€|£)|sent\s+(?:Rs\.?|INR|USD|EUR|GBP|₹|\$|€|£))\b/i;

const TRANSACTION_CONTEXT_RE =
  /\b(a\/c|account|card|upi|imps|neft|rtgs|bank|debited|credited|spent|withdrawn|txn)\b/i;

const AMOUNT_RE =
  /(?:(?:Rs\.?|INR|USD|EUR|GBP|₹|\$|€|£)\s?[\d,]+(?:\.\d{1,2})?|[\d,]+(?:\.\d{1,2})?\s?(?:INR|USD|Rs\.?))/i;

const UP_TO_AMOUNT_RE =
  /\bup\s*to\s+(?:Rs\.?|INR|USD|EUR|GBP|₹|\$|€|£)?\s?[\d,]+(?:\.\d{1,2})?(?:\s?(?:INR|USD|Rs\.?))?/gi;

/**
 * Classify an email for smart notification badges and formatting.
 * @param {string} subject
 * @param {string} summary
 * @returns {{ kind: 'otp' | 'security' | 'transaction' | 'statement' | 'refund' | 'receipt' | 'renewal' | 'calendar' | 'delivery' | 'travel' | 'default', otp: string | null, amount: string | null }}
 */
export function classifyEmail(subject, summary, match = detectOtp(subject, summary)) {
  const otp = match?.code ?? null;
  const text = (subject || '') + ' ' + (summary || '');
  // Keep secondary matches for messages such as a delivery OTP or a receipt
  // attached to a shipment notice. The primary kind controls the actions.
  const kinds = [];
  if (otp) kinds.push('otp');
  if (SECURITY_RE.test(text)) kinds.push('security');
  if (REFUND_RE.test(text)) kinds.push('refund');
  if (STATEMENT_RE.test(text)) kinds.push('statement');
  if ((TRANSACTION_ACTION_RE.test(text) && TRANSACTION_CONTEXT_RE.test(text)) ||
      /\b(?:UPI|NEFT|IMPS|RTGS)\b.{0,48}\b(?:failed|reversed|successful|declined)\b/i.test(text)) kinds.push('transaction');
  if (CALENDAR_RE.test(text)) kinds.push('calendar');
  if (DELIVERY_RE.test(text) || PARCEL_RE.test(text)) kinds.push('delivery');
  if (TRAVEL_RE.test(text) || JOURNEY_RE.test(text)) kinds.push('travel');
  if (RECEIPT_RE.test(text)) kinds.push('receipt');
  if (RENEWAL_RE.test(text)) kinds.push('renewal');
  const kind = kinds[0] || 'default';
  const amount = kind === 'transaction' ? text.replace(UP_TO_AMOUNT_RE,' ').match(AMOUNT_RE)?.[0]?.trim() : null;
  return {kind, kinds, otp, ambiguous: Boolean(match?.ambiguous), amount:amount || null};
}
