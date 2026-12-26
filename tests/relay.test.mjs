import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker from '../push-server/worker.js';

const keys = await crypto.subtle.generateKey({name:'ECDSA', namedCurve:'P-256'}, true, ['sign','verify']);
const jwk = JSON.stringify(await crypto.subtle.exportKey('jwk', keys.privateKey));
for (const status of [201, 404, 410, 429, 500, 503]) {
  test('Web Push ' + status, async t => {
    let deleted = false;
    const env = {
      VAPID_PRIVATE_KEY_JWK: jwk, VAPID_SUBJECT:'mailto:test@example.invalid',
      VAPID_PUBLIC_KEY:'test', PUBSUB_SHARED_SECRET:'local',
      SUBSCRIPTIONS_KV: {
        get:async () => JSON.stringify({endpoint:'https://push.invalid/send'}),
        delete:async () => { deleted=true; }
      }
    };
    const send = t.mock.method(globalThis,'fetch',async () => new Response(null,{status}));
    const data=btoa(JSON.stringify({emailAddress:'test@example.invalid'}));
    const res=await worker.fetch(new Request('https://example.invalid/pubsub?token=local',{
      method:'POST',body:JSON.stringify({message:{data}})
    }),env);
    assert.equal(res.status,status===429 || status>=500 ? 503 : 200);
    assert.equal(deleted,status===404 || status===410);
    assert.equal(send.mock.calls[0].arguments[1].headers.Urgency,'high');
  });
}
