/**
 * Extracts verification / OTP codes from email subjects and previews.
 * Requires verification-related keywords to avoid false positives on order/invoice IDs.
 */

const OTP_KEYWORD_RE =
  /\b(otp|one[- ]time|verification|verify|passcode|security\s+code|login\s+code|sign[- ]?in\s+code|auth(?:entication)?\s+code|2fa|two[- ]factor|confirmation\s+code|reset\s+code|access\s+code|secret\s+code|mfa|mpin|tpin)\b/i;

const LABELED_CODE_RE =
  /\b(?:otp|code|pin|passcode)\b\s*(?:is\b\s*)?[:#-]?\s*((?=[A-Z0-9]{0,7}\d)[A-Z0-9]{4,8}|\d{3}[\s-]\d{3})\b/gi;

const DURATION_RE = /^\d+(?:s|m|h|sec|secs|min|mins|hr|hrs)$/i;

export function looksLikeOtpEmail(subject, summary) {
  const text = `${subject || ''} ${summary || ''}`.trim();
  return Boolean(text && OTP_KEYWORD_RE.test(text));
}

/**
 * Extract an OTP / verification code if the email appears to be an OTP message.
 * @param {string} subject
 * @param {string} summary
 * @returns {string | null}
 */
export function extractOtpCode(subject, summary) {
  const body = String(summary || '').split(/\bOn .{0,140} wrote:|-----Original Message-----/i)[0];
  const text = `${subject || ''} ${body}`.trim()
    .replace(/\b(?:order|invoice|transaction|tracking|reference|ref|ticket|account|phone|card ending in)\s*(?:no\.?|number|id)?\s*[:#-]?\s*\d{4,}\b/gi, ' ')
    .replace(/\b\d{4}[-/]\d{1,2}[-/]\d{1,2}\b|\b\d{1,2}[-/]\d{1,2}[-/]\d{4}\b/g, ' ');
  if (!text || !OTP_KEYWORD_RE.test(text)) return null;

  for (const labeled of text.matchAll(LABELED_CODE_RE)) {
    const candidate = labeled[1].replace(/[\s-]/g, '');
    if (/\d/.test(candidate) && !DURATION_RE.test(candidate)) {
      return candidate;
    }
  }

  // Catch space/hyphen-separated 6-digit codes (e.g. "482 910" or "482-910")
  const splitSix = text.match(/\b(\d{3}[\s-]\d{3})\b/);
  if (splitSix) {
    return splitSix[1].replace(/[\s-]/g, '');
  }

  // Fallback: look for standalone 4-8 digit codes (preferring 6-digit, skipping likely years)
  const digitMatches = [...text.matchAll(/\b(\d{4,8})\b/g)].map((m) => m[1]);
  const nonYearDigits = digitMatches.filter(
    (d) => !(d.length === 4 && Number(d) >= 2020 && Number(d) <= 2035)
  );
  const sixDigit = nonYearDigits.find((d) => d.length === 6);
  if (sixDigit) return sixDigit;

  // Only accept unlabeled 4-digit codes if the email explicitly mentions otp/passcode/pin/verification code
  const explicitOtpPhrase = /\b(otp|passcode|pin|verification\s+code|security\s+code|login\s+code)\b/i.test(text);
  if (explicitOtpPhrase && nonYearDigits.length > 0) return nonYearDigits[0];

  const longCode = nonYearDigits.find((d) => d.length >= 5);
  if (longCode) return longCode;

  return null;
}

const CALENDAR_RE =
  /^(?:invitation|accepted|declined|tentative):|\b(?:invited you to|updated invitation|calendar invite|google calendar)\b/i;

const DELIVERY_RE =
  /\b(out for delivery|tracking number|(?:order|package|parcel|courier|delivery|shipment)\b.{0,36}?\b(?:shipped|dispatched|shipment|delivered|arriv(?:es|ing) today))\b/i;

const TRAVEL_RE =
  /\b(boarding pass|e-ticket|eticket|pnr\s*(?:no|number|:)|flight\s+(?:confirmation|itinerary|booking|ticket)|train\s+ticket|(?:flight|hotel (?:booking|reservation))\b(?: to [^.!?\n]{1,40}?)? (?:is |has been )?confirmed)\b/i;

const REFUND_RE =
  /\b(refund\s+(?:processed|initiated|approved|credited|issued)|your\s+refund|amount\s+refunded|refund\s+of\s+(?:Rs\.?|INR|USD|EUR|GBP|₹|\$|€|£)?\s?\d)\b/i;

const RECEIPT_RE =
  /\b(tax\s+invoice|payment\s+receipt|billing\s+receipt|your\s+receipt\s+from|order\s+receipt|invoice\s*(?:#|no\.?|number)\s*[A-Z0-9-]+)\b/i;

const RENEWAL_RE =
  /\b(subscription\s+(?:renewed|renewal|expiring|canceled|cancelled)|auto-?renew(?:al|ing)?|trial\s+(?:ending|expires|ends\s+(?:soon|today|in))|upcoming\s+(?:renewal|charge))\b/i;

const SECURITY_RE =
  /\b(security alert|new sign[- ]?in|unrecognized login|suspicious activity|password (?:changed|reset)|new device|shared some google account data|two[- ]step verification|recovery email)\b/i;

const STATEMENT_RE =
  /\b(statement of a\/c|e-statement|bank statement|account statement|credit card statement|monthly statement|bill generated|payment due|amount due)\b/i;

const TRANSACTION_ACTION_RE =
  /\b(debited|credited|spent|transaction alert|withdrawn|payment of|charged|purchase of|paid\s+(?:Rs\.?|INR|USD|EUR|GBP|₹|\$|€|£)|sent\s+(?:Rs\.?|INR|USD|EUR|GBP|₹|\$|€|£))\b/i;

const TRANSACTION_CONTEXT_RE =
  /\b(a\/c|account|card|upi|bank|debited|credited|spent|withdrawn|txn)\b/i;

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
export function classifyEmail(subject, summary) {
  const otp = extractOtpCode(subject, summary);
  if (otp) return { kind: 'otp', otp, amount: null };

  const text = `${subject || ''} ${summary || ''}`;
  if (SECURITY_RE.test(text)) return { kind: 'security', otp: null, amount: null };
  if (REFUND_RE.test(text)) return { kind: 'refund', otp: null, amount: null };
  if (STATEMENT_RE.test(text)) return { kind: 'statement', otp: null, amount: null };
  if (TRANSACTION_ACTION_RE.test(text) && TRANSACTION_CONTEXT_RE.test(text)) {
    const amountMatch = text.replace(UP_TO_AMOUNT_RE, ' ').match(AMOUNT_RE);
    return {
      kind: 'transaction',
      otp: null,
      amount: amountMatch ? amountMatch[0].trim() : null
    };
  }
  if (RECEIPT_RE.test(text)) return { kind: 'receipt', otp: null, amount: null };
  if (RENEWAL_RE.test(text)) return { kind: 'renewal', otp: null, amount: null };
  if (CALENDAR_RE.test(text)) return { kind: 'calendar', otp: null, amount: null };
  if (DELIVERY_RE.test(text)) return { kind: 'delivery', otp: null, amount: null };
  if (TRAVEL_RE.test(text)) return { kind: 'travel', otp: null, amount: null };
  return { kind: 'default', otp: null, amount: null };
}
