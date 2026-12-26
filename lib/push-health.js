const DAY = 86_400_000;

// A successful users.watch request sends a test push. Only relax polling
// after Chrome actually receives a wake-up for the current registration.
export function pushConfirmed(config, lastPushAt, now = Date.now()) {
  return Boolean(config?.enabled && !config.lastError && config.expiresAt > now &&
    config.watchStartedAt && lastPushAt >= config.watchStartedAt);
}

export function coversSelectedMailbox(settings, config, lastPushAt, states) {
  const selected = settings.accounts || [0];
  const state = states?.[selected[0]];
  return pushConfirmed(config, lastPushAt) && selected.length === 1 &&
    state?.status === 'ok' && Boolean(config.email) &&
    state.accountLabel?.toLowerCase() === config.email.toLowerCase();
}

export function pollPeriod(settings, config, lastPushAt, states) {
  const base = Math.max(0.5, Number(settings.pollIntervalMinutes) || 1);
  return coversSelectedMailbox(settings, config, lastPushAt, states)
    ? Math.max(10, base) : base;
}

export function renewalTime(expiration, now = Date.now()) {
  const remaining = Number(expiration) - now;
  if (!(remaining > 0)) throw new Error('Gmail returned an invalid watch expiration');
  return now + Math.max(30_000, Math.min(DAY, remaining / 2));
}
