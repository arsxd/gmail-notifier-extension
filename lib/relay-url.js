// Accept a bare Worker origin only. Validate before permissions or subscription.
export function relayOrigin(input) {
  const value = String(input || '').trim();
  if (!/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+workers\.dev\/?$/i.test(value)) return null;
  const url = new URL(value);
  return url.hostname.length <= 253 ? url.origin : null;
}
