import test from 'node:test';
import assert from 'node:assert/strict';
import {archiveEmail, trashEmail, fetchFullEmailText, fetchUnreadViaApi} from '../lib/gmail-api.js';
import {detectOtp, extractOtpCode} from '../lib/otp.js';
const email = { id:'tag:gmail.google.com,2004:255', link:'https://mail.google.com/mail/u/0/#inbox/aa' };
const mailbox='test@example.invalid';
globalThis.chrome = {
  runtime:{getManifest:()=>({oauth2:{client_id:'test'}})},
  identity:{getAuthToken:async()=> 'mock'},
  storage:{session:{get:async()=>({connectedAuth:{token:'mock',email:mailbox}})}}
};
test('target the selected message even when multiple messages share one link',async t=>{
  const requests=[];
  t.mock.method(globalThis,'fetch',async url=>{
    requests.push(url.split('/me/')[1]);
    return Response.json({payload:{mimeType:'text/plain',body:{data:btoa('correct message')}}});
  });
  await archiveEmail(email,false,mailbox);
  await trashEmail(email,false,mailbox);
  const text=await fetchFullEmailText(email,mailbox);
  assert.deepEqual(requests,['messages/ff/modify','messages/ff/trash','messages/ff?format=full']);
  assert.equal(text,'correct message');
});
test('wrong mailbox prevents requests',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json({}));
  assert.equal((await archiveEmail(email,false,'other@example.invalid')).ok,false);
  assert.equal(fetch.mock.calls.length,0);
});
test('filtered checks skip unused inbox totals and reject incomplete metadata',async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async url=>{
    calls.push(url);
    return url.includes('messages?') ? Response.json({messages:[{id:'ff'}]}) : new Response(null,{status:503});
  });
  const result=await fetchUnreadViaApi(0,'primary',mailbox);
  assert.equal(result.status,'error');
  assert.equal(calls.length,2);
});
test('prefer an explicitly labelled code over a reference or expiry time',()=>{
  assert.equal(extractOtpCode('OTP verification','Order 654321. Your code is 7829.'),'7829');
  assert.equal(extractOtpCode('Login verification','OTP is 004 913'),'004913');
  assert.equal(extractOtpCode('Your OTP','Your code is A7B5D2.'),'A7B5D2');
  assert.equal(extractOtpCode('Order confirmation','Order 123456'),null);
});

import {syncHistory} from '../lib/gmail-api.js';
const state={status:'ok',historyId:'12',unreadCount:1,recentEmails:[{...email,isImportant:false}]};
test('idle incremental check uses one request, no metadata reload',async t=>{
  const calls=t.mock.method(globalThis,'fetch',async()=>Response.json({historyId:'15'}));
  const result=await syncHistory(0,mailbox,state);
  assert.equal(result.historyId,'15');
  assert.deepEqual(result.entries,state.recentEmails);
  assert.equal(calls.mock.calls.length,1);
});
test('incremental check removes deleted mail and loads only changed messages',async t=>{
  const calls=t.mock.method(globalThis,'fetch',async url=>url.includes('/history?')
    ? Response.json({historyId:'17',history:[{messagesDeleted:[{message:{id:'ff'}}],messagesAdded:[{message:{id:'dd'}}]}]})
    : Response.json({id:'dd',threadId:'bb',labelIds:['INBOX','UNREAD','IMPORTANT']}));
  const result=await syncHistory(0,mailbox,state);
  assert.equal(result.entries.length,1);
  assert.equal(result.entries[0].id,'tag:gmail.google.com,2004:221');
  assert.ok(result.entries[0].isImportant);
  assert.equal(calls.mock.calls.length,2);
});
test('expired or partial history falls back to full sync',async t=>{
  t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:404}));
  let invalidated=false;
  assert.equal(await syncHistory(0,mailbox,state,()=>{invalidated=true;}),null);
  assert.ok(invalidated);
  assert.equal(await syncHistory(0,mailbox,{...state,unreadCount:25}),null);
});

test('complete cached Gmail page skips the count request, paginated page keeps the total',async t=>{
  let more=false;
  const requests=t.mock.method(globalThis,'fetch',async url=>url.includes('/labels/INBOX')
    ? Response.json({messagesUnread:34})
    : Response.json({messages:[{id:'ff'}],resultSizeEstimate:42,nextPageToken:more?'next':undefined}));
  const check=()=>fetchUnreadViaApi(0,'all',mailbox,state.recentEmails);
  assert.equal((await check()).unreadCount,1);
  assert.equal(requests.mock.calls.length,1);
  more=true;
  assert.equal((await check()).unreadCount,34);
  assert.equal(requests.mock.calls.length,3);
});

test('payment table with empty HTML cells and nonbreaking spaces preserves the standalone OTP',async t=>{
  const intro='OTP to complete your payment securely for your credit card ending with 4242. This is valid for 10 minutes. Remember, never share your OTP';
  const html='<table><tr><td>'+intro+'</td></tr><tr><td>&nbsp;</td><td>&#160;</td></tr><tr><td><strong>013579</strong></td></tr><tr><td>Amount</td><td>INR 0.00</td></tr><tr><td>Merchant</td><td>Example</td></tr></table>';
  t.mock.method(globalThis,'fetch',async()=>Response.json({payload:{mimeType:'text/html',body:{data:btoa(html)}}}));
  const full=await fetchFullEmailText(email,mailbox);
  for(const body of [full,intro+' | | --- | **013579** | | --- | Amount | INR 0.00',intro+' 013579 Amount INR 0.00']){
    assert.deepEqual(detectOtp('Your OTP',body),{code:'013579',autoCopy:true});
    assert.ok(!detectOtp('Your OTP',body.replace('013579','013579 or 123456'))?.autoCopy);
  }
  assert.equal(detectOtp('Your OTP',intro),null);
});
