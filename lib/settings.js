export const DEFAULT_SETTINGS = {
  enabled: true,
  theme: 'system',
  glass: true,
  density: 'compact',
  groupThreads: true,
  maskCodes: false,
  clearClipboard: false,
  pollIntervalMinutes: 1,
  soundMode: 'chime',
  feedFilter: 'all',
  requireInteraction: false,
  pwaBadge: true,
  badgeStyle: 'count',
  timeFormat: 'auto',
  senderOnlyBanner: false,
  showOtpInBanner: true,
  codesOnly: false,
  autoCopyOtp: false,
  accounts: [0],
  maxNotificationsPerBatch: 3,
  mutedSenders: [],
  snoozedUntil: 0
};

// Only an explicit preset selection changes these fields. Profile changes
// never enable automatic clipboard writes or grant access.
const balanced = {
  soundMode: 'chime', codesOnly: false, showOtpInBanner: true,
  senderOnlyBanner: false, maskCodes: false,
  feedFilter: 'all', requireInteraction: false
};
export const ALERT_PRESETS = {
  balanced,
  quiet: { ...balanced, showOtpInBanner: false, soundMode: 'silent' },
  private: { ...balanced, showOtpInBanner: false, senderOnlyBanner: true, maskCodes: true },
  codes: { ...balanced, showOtpInBanner: false, codesOnly: true }
};

export function selectedPreset(settings) {
  const current = { ...DEFAULT_SETTINGS, ...settings };
  return Object.keys(ALERT_PRESETS).find(name =>
    Object.entries(ALERT_PRESETS[name]).every(([key,value]) => current[key] === value)
  ) || 'custom';
}

// Verified Store listing. Never show the review link on unpacked installs.
export const PUBLISHED_STORE_ID = 'jfaiefoeloppgafmhmhdpoppkpfgebba';

export function reviewLink(storeId, runtimeId) {
  return storeId === runtimeId && /^[a-p]{32}$/.test(storeId)
    ? 'https://chromewebstore.google.com/detail/' + storeId + '/reviews'
    : '';
}

// Keep raw Google errors and OAuth identifiers out of the user-facing flow.
export function connectionMessage(error) {
  if (/bad client id|invalid[_ ]client|invalid oauth2 client|client id mismatch/i.test(error)) {
    return 'Google could not verify this copy of Heads Up. The developer needs to check its Google sign-in configuration. You can still use alerts and copy codes without connecting.';
  }
  if (/cancel|denied|did not approve/i.test(error)) {
    return 'Gmail was not connected. You can try again or keep using alerts and codes without extra access.';
  }
  return 'Could not connect Gmail. Check that you’re signed in to Chrome with the right account, then try again. Alerts and codes work separately.';
}
