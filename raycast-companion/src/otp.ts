const OTP_KEYWORD_RE =
  /\b(otp|code|verification|verify|passcode|pin|2fa|two-factor|security\s+code|login\s+code|sign-?in\s+code|one-time|confirmation\s+code|auth(?:entication)?\s+code)\b/i;

export function extractOtpCode(subject = '', body = ''): string | null {
  const combined = `${subject}\n${body}`;
  if (!OTP_KEYWORD_RE.test(combined)) return null;

  const nearKeyword = combined.match(
    /(?:code|otp|pin|passcode|verification|verify|token)\s*(?:is|:|\-)?\s*([0-9]{4,8}|[0-9]{3}[\s\-][0-9]{3})\b/i
  );
  if (nearKeyword) {
    return nearKeyword[1].replace(/[\s\-]/g, '');
  }

  const standalone = combined.match(/\b([0-9]{4,8})\b/);
  return standalone ? standalone[1] : null;
}
