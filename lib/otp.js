/**
 * Extracts verification / OTP codes from email subjects and previews.
 * Requires verification-related keywords to avoid false positives on order/invoice IDs.
 */

const OTP_KEYWORD_RE =
  /\b(otp|one[- ]time|verification|verify|passcode|security\s+code|login\s+code|sign[- ]?in\s+code|auth(?:entication)?\s+code|2fa|two[- ]factor|confirmation\s+code|reset\s+code|access\s+code|secret\s+code|mfa|mpin|tpin)\b/i;

const LABELED_CODE_RE =
  /\b(?:otp|code|pin|passcode)\b\s*(?:is|:|#|-)?\s*([A-Z0-9]{4,8}|\d{3}[\s-]\d{3})\b/i;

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
  const text = `${subject || ''} ${summary || ''}`.trim();
  if (!text || !OTP_KEYWORD_RE.test(text)) return null;

  const labeled = text.match(LABELED_CODE_RE);
  if (labeled) {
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
  /\b(invitation:|invited you to|updated invitation|calendar invite|rsvp|accepted:|declined:|tentative:)\b/i;

const DELIVERY_RE =
  /\b(out for delivery|shipped|dispatched|arriving today|arrives today|package delivered|your order.*delivered|tracking number|shipment)\b/i;

const SECURITY_RE =
  /\b(security alert|new sign[- ]?in|unrecognized login|suspicious activity|password (?:changed|reset)|new device|shared some google account data|two[- ]step verification|recovery email)\b/i;

const STATEMENT_RE =
  /\b(statement of a\/c|e-statement|account statement|credit card statement|monthly statement|bill generated|payment due|amount due)\b/i;

const TRANSACTION_ACTION_RE =
  /\b(debited|credited|spent|transaction alert|upi|withdrawn|payment of|charged|purchase of)\b/i;

const TRANSACTION_CONTEXT_RE =
  /\b(a\/c|account|card|upi|bank|debited|credited|spent|withdrawn|txn)\b/i;

const AMOUNT_RE =
  /(?:(?:Rs\.?|INR|USD|EUR|GBP|₹|\$|€|£)\s?[\d,]+(?:\.\d{1,2})?|[\d,]+(?:\.\d{1,2})?\s?(?:INR|USD|Rs\.?))/i;

/**
 * Classify an email for smart notification badges and formatting.
 * @param {string} subject
 * @param {string} summary
 * @returns {{ kind: 'otp' | 'security' | 'transaction' | 'statement' | 'calendar' | 'delivery' | 'default', otp: string | null, amount: string | null }}
 */
export function classifyEmail(subject, summary) {
  const otp = extractOtpCode(subject, summary);
  if (otp) return { kind: 'otp', otp, amount: null };

  const text = `${subject || ''} ${summary || ''}`;
  if (SECURITY_RE.test(text)) return { kind: 'security', otp: null, amount: null };
  if (STATEMENT_RE.test(text)) return { kind: 'statement', otp: null, amount: null };
  if (TRANSACTION_ACTION_RE.test(text) && TRANSACTION_CONTEXT_RE.test(text)) {
    const amountMatch = text.match(AMOUNT_RE);
    return {
      kind: 'transaction',
      otp: null,
      amount: amountMatch ? amountMatch[0].trim() : null
    };
  }
  if (CALENDAR_RE.test(text)) return { kind: 'calendar', otp: null, amount: null };
  if (DELIVERY_RE.test(text)) return { kind: 'delivery', otp: null, amount: null };
  return { kind: 'default', otp: null, amount: null };
}
