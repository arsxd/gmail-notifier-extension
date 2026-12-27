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
  badgeStyle: 'dot',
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
  senderOnlyBanner: false, maskCodes: false, autoCopyOtp: false,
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

// Set only after verifying the published listing and the production extension ID.
export const PUBLISHED_STORE_ID = '';

export function reviewLink(storeId, runtimeId) {
  return storeId === runtimeId && /^[a-p]{32}$/.test(storeId)
    ? 'https://chromewebstore.google.com/detail/' + storeId + '/reviews'
    : '';
}
