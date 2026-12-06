const OTP_KEYWORD_RE =
  /\b(otp|code|verification|verify|passcode|pin|2fa|two-factor|security\s+code|login\s+code|sign-?in\s+code|one-time|confirmation\s+code|auth(?:entication)?\s+code)\b/i;

export function extractOtpCode(subject = '', body = ''): string | null {
  const combined = `${subject}\n${body}`;
  if (!OTP_KEYWORD_RE.test(combined)) return null;

  // Strip card/account ending digits like "ending 9687" or "ending in 9687" before matching OTP
  const cleaned = combined.replace(/\b(?:ending(?:\s+in)?|last\s+\d+\s+digits?|card\s+no\.?)\s*[:#-]?\s*[xX*]*\d{4,6}\b/gi, ' ');

  const explicitIs = cleaned.match(
    /(?:otp|code|pin|passcode|token)[^.\n]{0,40}?\b(?:is|:)\s*([0-9]{4,8}|[0-9]{3}[\s\-][0-9]{3})\b/i
  );
  if (explicitIs) {
    return explicitIs[1].replace(/[\s\-]/g, '');
  }

  const nearKeyword = cleaned.match(
    /(?:code|otp|pin|passcode|verification|verify|token)\s*(?:is|:|\-)?\s*([0-9]{4,8}|[0-9]{3}[\s\-][0-9]{3})\b/i
  );
  if (nearKeyword) {
    return nearKeyword[1].replace(/[\s\-]/g, '');
  }

  const standalone = cleaned.match(/\b([0-9]{4,8})\b/);
  return standalone ? standalone[1] : null;
}
