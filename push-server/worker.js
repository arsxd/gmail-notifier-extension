/**
 * Zero-cost Cloudflare Worker relay for Gmail Pub/Sub -> Web Push wake-ups.
 *
 * Security & privacy design:
 * - Stores ONLY { emailAddress -> Web Push endpoint/keys } in Cloudflare KV (no OAuth tokens, no email content).
 * - Receives Google Cloud Pub/Sub push messages ({ message: { data: base64({ emailAddress, historyId }) } }).
 * - Sends an unencrypted/empty VAPID-authenticated Web Push wake-up to the extension's push endpoint.
 *
 * Required Wrangler secrets/vars:
 * - PUBSUB_SHARED_SECRET: random token passed as ?token=... in the Pub/Sub push subscription URL
 * - VAPID_SUBJECT: e.g. "mailto:you@example.com"
 * - VAPID_PUBLIC_KEY: base64url P-256 public key
 * - VAPID_PRIVATE_KEY_JWK: JSON string of P-256 private JWK (from crypto.subtle.generateKey)
 * - SUBSCRIPTIONS_KV: Cloudflare KV namespace binding
 */

function base64UrlEncode(bytes) {
  const bin = String.fromCharCode(...new Uint8Array(bytes));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function createVapidJwt(audience, subject, privateJwkJson) {
  const header = base64UrlEncode(new TextEncoder().encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const payload = base64UrlEncode(new TextEncoder().encode(JSON.stringify({ aud: audience, exp, sub: subject })));
  const unsigned = `${header}.${payload}`;

  const key = await crypto.subtle.importKey(
    'jwk',
    JSON.parse(privateJwkJson),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    new TextEncoder().encode(unsigned)
  );
  return `${unsigned}.${base64UrlEncode(sig)}`;
}

// Private enrollment. Approve only a fingerprint generated on a browser
// you control after confirming its connected Gmail address.
async function approved(env, email, endpoint) {
  if (typeof endpoint !== 'string' || endpoint.length > 2048 ||
      !/^https:\/\/fcm\.googleapis\.com\/(?:fcm|wp)\/send\/[A-Za-z0-9_:-]+$/.test(endpoint)) return false;
  const bytes = new TextEncoder().encode(email + '\n' + endpoint);
  const digest = base64UrlEncode(await crypto.subtle.digest('SHA-256', bytes));
  return (env.APPROVED_SUBSCRIPTIONS || '').split(',').some(value => value.trim() === digest);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === 'POST' && url.pathname === '/register') {
      if (!env.REGISTRATION_LIMIT) return new Response('Registration unavailable', {status:503});
      const limit = await env.REGISTRATION_LIMIT.limit({key:request.headers.get('CF-Connecting-IP') || 'unknown'});
      if (!limit.success) return new Response('Try again later', {status:429});
      if (Number(request.headers.get('Content-Length')) > 4096) return new Response(null,{status:413});
      const body = await request.json().catch(() => null);
      const email = String(body?.email || '').trim().toLowerCase();
      const subscription = body?.subscription;
      if (!email || !subscription?.endpoint) {
        return Response.json({ ok: false, error: 'Missing email or subscription' }, { status: 400 });
      }
      if (!await approved(env,email,subscription.endpoint)) return new Response('Approval required',{status:403});
      await env.SUBSCRIPTIONS_KV.put(`sub:${email}`, JSON.stringify({endpoint:subscription.endpoint}), {
        expirationTtl: 60 * 60 * 24 * 30 // 30 days
      });
      return Response.json({ ok: true });
    }

    if (request.method === 'POST' && url.pathname === '/pubsub') {
      // Native Workers comparison. Keep the existing subscription working
      // until the operator has switched to a trusted header-setting gateway.
      const auth = request.headers.get('Authorization');
      const token = auth === null && env.ALLOW_QUERY_TOKEN !== 'false'
        ? url.searchParams.get('token') : auth?.match(/^Bearer (\S+)$/i)?.[1];
      const encoder = new TextEncoder();
      const expected = encoder.encode(env.PUBSUB_SHARED_SECRET || '');
      const provided = encoder.encode(token || '');
      if (!expected.length || expected.length !== provided.length ||
          !crypto.subtle.timingSafeEqual(expected, provided)) {
        return new Response('Forbidden', { status: 403 });
      }

      const envelope = await request.json().catch(() => null);
      const encoded = envelope?.message?.data;
      if (!encoded) {
        return new Response('OK', { status: 200 });
      }

      let payload;
      try {
        payload = JSON.parse(atob(encoded));
      } catch {
        return new Response('OK', { status: 200 });
      }

      const email = String(payload?.emailAddress || '').trim().toLowerCase();
      if (!email) {
        return new Response('OK', { status: 200 });
      }

      const rawSub = await env.SUBSCRIPTIONS_KV.get(`sub:${email}`);
      if (!rawSub) {
        console.warn('No registered push subscription');
        return new Response('OK', { status: 200 });
      }

      const sub = JSON.parse(rawSub);
      if (!await approved(env,email,sub.endpoint)) return new Response('OK');
      const endpointUrl = new URL(sub.endpoint);
      const jwt = await createVapidJwt(
        endpointUrl.origin,
        env.VAPID_SUBJECT,
        env.VAPID_PRIVATE_KEY_JWK
      );

      const pushRes = await fetch(sub.endpoint, {
        method: 'POST', redirect: 'error',
        headers: {
          TTL: '60',
          Urgency: 'high',
          Authorization: `vapid t=${jwt}, k=${env.VAPID_PUBLIC_KEY}`,
          'Content-Length': '0'
        }
      });

      // Log only status, never the mailbox, subscription URL or Pub/Sub payload.
      console.log('Web Push status', pushRes.status);
      if (pushRes.status === 429 || pushRes.status === 408 || pushRes.status >= 500) {
        // A successful HTTP response would prevent Pub/Sub redelivery.
        return new Response('Temporary push failure', { status: 503 });
      }
      if (pushRes.status === 404 || pushRes.status === 410) {
        await env.SUBSCRIPTIONS_KV.delete(`sub:${email}`);
      }

      return new Response('OK', { status: 200 });
    }

    return new Response('Gmail Notifier Push Relay', { status: 200 });
  }
};
