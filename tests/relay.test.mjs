import {test} from 'node:test';
import assert from 'node:assert/strict';
import {timingSafeEqual} from 'node:crypto';
// Workers exposes this operation on SubtleCrypto.
crypto.subtle.timingSafeEqual ??= timingSafeEqual;
import worker from '../push-server/worker.js';

const endpoint = 'https://fcm.googleapis.com/fcm/send/test:abc_DEF-123';
const email = 'test@example.invalid';
const fingerprint = Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(email+'\n'+endpoint))).toString('base64url');
const keys = await crypto.subtle.generateKey({name:'ECDSA', namedCurve:'P-256'}, true, ['sign','verify']);
const jwk = JSON.stringify(await crypto.subtle.exportKey('jwk', keys.privateKey));
for (const status of [201, 404, 410, 429, 500, 503]) {
  test('Web Push ' + status, async t => {
    let deleted = false;
    const env = {
      VAPID_PRIVATE_KEY_JWK: jwk, VAPID_SUBJECT:'mailto:test@example.invalid',
      VAPID_PUBLIC_KEY:'test', PUBSUB_SHARED_SECRET:'local',APPROVED_SUBSCRIPTIONS:fingerprint,
      SUBSCRIPTIONS_KV: {
        get:async () => JSON.stringify({endpoint}),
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

test('registration is limited to an approved mailbox and destination, with no keys stored',async()=>{
  const writes=[];
  const env={REGISTRATION_LIMIT:{limit:async()=>({success:true})},APPROVED_SUBSCRIPTIONS:fingerprint,
    SUBSCRIPTIONS_KV:{put:async(...args)=>writes.push(args)}};
  const register=(address,url)=>worker.fetch(new Request('https://example.invalid/register',{
    method:'POST',body:JSON.stringify({email:address,subscription:{endpoint:url,keys:{auth:'unused'}}})
  }),env);
  for(const [address,url] of [['other@example.invalid',endpoint],[email,endpoint+'2'],[email,'https://example.invalid/']]){
    assert.equal((await register(address,url)).status,403);
  }
  assert.equal(writes.length,0);
  assert.equal((await register(email,endpoint)).status,200);
  assert.deepEqual(JSON.parse(writes[0][1]),{endpoint});
  env.REGISTRATION_LIMIT.limit=async()=>({success:false});
  assert.equal((await register(email,endpoint)).status,429);
  delete env.REGISTRATION_LIMIT;
  assert.equal((await register(email,endpoint)).status,503);
  assert.equal(writes.length,1);
});
test('Pub/Sub rejects missing configuration and invalid tokens before reading storage',async()=>{
  for (const env of [{},{PUBSUB_SHARED_SECRET:'different'}]) {
    const response=await worker.fetch(new Request('https://example.invalid/pubsub?token=test',{method:'POST'}),env);
    assert.equal(response.status,403);
  }
});

test('relay supports header-only mode and rejects incorrect credentials', async()=>{
  const env={PUBSUB_SHARED_SECRET:'local',ALLOW_QUERY_TOKEN:'false'};
  for(const [header,status] of [[null,403],['Bearer wrong',403],['Bearer local',200]]){
    const request=new Request('https://example.invalid/pubsub?token=local',{
      method:'POST',headers:header?{Authorization:header}:{},body:'{}'});
    assert.equal((await worker.fetch(request,env)).status,status);
  }
});

test('migrated browser registers once and receives one wake-up via the existing subscription URL',async t=>{
  const kv=new Map();
  const env={REGISTRATION_LIMIT:{limit:async()=>({success:true})},APPROVED_SUBSCRIPTIONS:fingerprint,
    SUBSCRIPTIONS_KV:{put:async(k,v)=>kv.set(k,v),get:async k=>kv.get(k)},
    VAPID_PRIVATE_KEY_JWK:jwk,VAPID_PUBLIC_KEY:'test',VAPID_SUBJECT:'mailto:'+email,PUBSUB_SHARED_SECRET:'local'};
  const post=(path,body)=>worker.fetch(new Request('https://example.invalid/'+path,{
    method:'POST',body:JSON.stringify(body)
  }),env);
  const outbound=t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:201}));
  assert.equal((await post('register',{email,subscription:{endpoint}})).status,200);
  assert.equal((await post('register',{email,subscription:{endpoint:endpoint+'2'}})).status,403);
  const data=btoa(JSON.stringify({emailAddress:email}));
  assert.equal((await post('pubsub?token=local',{message:{data}})).status,200);
  assert.deepEqual(outbound.mock.calls.map(call=>String(call.arguments[0])),[endpoint]);
});
