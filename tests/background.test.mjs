import test from 'node:test';
import assert from 'node:assert/strict';

const listeners = {};
const event = key => ({addListener(fn) {listeners[key] = fn;}});
const alarms = new Map();
const created = [];
const local = {
  settings: {enabled:true, soundMode:'silent', autoCopyOtp:true},
  pushConfig: {enabled:true, watchStartedAt:123, renewAt:Date.now()+100_000},
  notificationMap: Object.fromEntries(Array.from({length:50}, (_,i) =>
    ['z'+i, {createdAt:i+1}]))
};
function storage(data) {
  return {
    async get(keys) {
      return structuredClone(Object.fromEntries([keys].flat().map(k => [k, data[k]])));
    },
    async set(values) {
      Object.assign(data,structuredClone(values));
      if (data.notificationMap) {
        data.notificationMap = Object.fromEntries(Object.entries(data.notificationMap).sort());
      }
    }
  };
}
globalThis.chrome = {
  runtime: {
    onInstalled:event('install'),onStartup:event('startup'),onMessage:event('message'),
    getURL:path => path,getManifest:()=>({}),getContexts:async()=>[]
  },
  commands:{onCommand:event('command')},
  tabs:{onActivated:event('activate')},
  windows:{onFocusChanged:event('focus'),WINDOW_ID_NONE:-1},
  alarms: {
    onAlarm:event('alarm'),get:async k=>alarms.get(k), clear:async k=>alarms.delete(k),
    create:async (k,v)=>alarms.set(k,{...v,scheduledTime:v.when})
  },
  storage:{local:storage(local),session:storage({registeredWatch:123})},
  notifications:{
    onClosed:event('closed'),onClicked:event('clicked'),onButtonClicked:event('button'),
    create:async (id,opts)=>created.push({id,opts})
  },
  action: new Proxy({}, {get:()=>async()=>{}}),
  offscreen:{createDocument:async()=>{throw Error('simulated clipboard failure');}}
};
globalThis.self = { addEventListener:(key,fn)=>{listeners[key]=fn;} };
await import('../background.js');
const send = msg => new Promise(resolve => listeners.message(msg,{},resolve));

test('missing renewal alarm is restored without a new network request',async()=>{
  await listeners.alarm({name:'renew-gmail-watch'});
  assert.equal(alarms.get('renew-gmail-watch').when,local.pushConfig.renewAt);
});
test('lexical storage ordering cannot evict the latest notifications',async()=>{
  for (let i=0;i<2;i++) assert.deepEqual(await send({type:'TEST_NOTIFICATION'}),{ok:true});
  assert.equal(Object.keys(local.notificationMap).length,50);
  assert.ok(created.every(({id})=>local.notificationMap[id]));
  assert.ok(!local.notificationMap.z0 && !local.notificationMap.z1);
});
test('failed clipboard setup still permits a body-only OTP notification',async t=>{
  t.mock.method(console,'warn',()=>{});
  const result = await send({type:'INSTANT_EMAIL_DETECTED',accountIndex:0,email:{
    key:'k1', title:'Verification code',summary:'Your OTP is 123456.',
    authorName:'Example',authorEmail:'test@example.invalid',link:'https://mail.google.com/mail/u/0/#inbox/k1'
  }});
  assert.deepEqual(result,{ok:true,instant:true});
  const {id,opts}=created.at(-1);
  assert.equal(local.notificationMap[id].otp,'123456');
  assert.doesNotMatch(opts.message,/Copied/);
  assert.match(opts.title,/123456/);
  assert.equal(opts.buttons[0].title,'Copy 123456');
});
test('failed renewal restores configured fallback and schedules a retry', async t=>{
  t.mock.method(console,'warn',()=>{});
  local.pushConfig.renewAt=0;
  await listeners.alarm({name:'renew-gmail-watch'});
  assert.ok(local.pushConfig.lastError);
  assert.ok(alarms.get('renew-gmail-watch').when>Date.now());
  assert.equal(alarms.get('poll-gmail-feeds').periodInMinutes,1);
});

test('same subject, new code alerts once even with duplicate Gmail tabs',async()=>{
  local.settings.autoCopyOtp=false;
  const notify=(thread,code)=>send({type:'INSTANT_EMAIL_DETECTED',accountIndex:0,email:{
    key:thread,title:'Login verification',summary:'Your code is '+code,
    authorName:'Example',authorEmail:'test@example.invalid',link:'https://mail.google.com/mail/u/0/#inbox/'+thread
  }});
  const before=created.length;
  assert.ok((await notify('abc','183267')).instant);
  assert.ok((await notify('def','238417')).instant);
  assert.ok((await notify('def','238417')).deduplicated);
  assert.equal(created.length-before,2);
});

function mockInbox(t, entries) {
  local.seenIds={0:[]};
  const feed='<feed><title>Gmail - Inbox for test@example.invalid</title>'+entries.map(([id,code])=>
    `<entry><id>${id}</id><title>Login verification</title><summary>Your code is ${code}</summary>
    <issued>${new Date().toISOString()}</issued><author><email>test@example.invalid</email></author></entry>`
  ).join('')+'</feed>';
  t.mock.method(globalThis,'fetch',async()=>new Response(feed));
}
test('failed instant notification is still eligible for a poll retry',async t=>{
  t.mock.method(console,'error',()=>{});
  mockInbox(t,[['retry','783219']]);
  const create=t.mock.method(chrome.notifications,'create',async()=>{throw Error('simulated banner failure');});
  const result=await send({type:'INSTANT_EMAIL_DETECTED',accountIndex:0,email:{
    key:'retry',title:'Login verification',summary:'Your code is 783219',authorEmail:'test@example.invalid'
  }});
  assert.equal(result.ok,false);
  create.mock.restore();
  const before=created.length;
  assert.ok((await send({type:'CHECK_NOW'})).ok);
  assert.equal(created.length-before,1);
  assert.ok(local.seenIds[0].includes('retry'));
});
test('auto-copy only the newest OTP in a batch',async t=>{
  mockInbox(t,[['newest','205167'],['older','115567']]);
  local.settings.autoCopyOtp=true;
  const copied=[];
  t.mock.method(chrome.runtime,'getContexts',async()=>[{}]);
  chrome.runtime.sendMessage=async m=>{copied.push(m.text);return {ok:true};};
  assert.ok((await send({type:'CHECK_NOW'})).ok);
  assert.deepEqual(copied,['205167']);
  const [fresh,older]=created.slice(-2);
  assert.match(fresh.opts.message,/Copied ✓/);
  assert.deepEqual(fresh.opts.buttons,[{title:'Open'}]);
  assert.equal(local.notificationMap[fresh.id].otp,'');
  assert.match(older.opts.buttons[0].title,/^Copy /);
  const opened=[];
  chrome.tabs.query=async()=>[];
  chrome.windows.getAll=async()=>[];
  chrome.tabs.create=async tab=>opened.push(tab.url);
  chrome.notifications.clear=async()=>true;
  await listeners.button(fresh.id,0);
  assert.deepEqual(opened,[local.notificationMap[fresh.id].url]);
  assert.deepEqual(copied,['205167']);
});

test('a fresh session re-registers once even with an unexpired watch',async t=>{
  local.pushConfig={enabled:true,email:'test@example.invalid',workerUrl:'https://test.workers.dev',
    vapidPublicKey:'test',topicName:'test',watchStartedAt:1000,renewAt:Date.now()+500000};
  chrome.identity={getAuthToken:async()=> 'mock'};
  t.mock.method(chrome.runtime,'getManifest',()=>({oauth2:{client_id:'example'}}));
  self.registration={pushManager:{getSubscription:async()=>({endpoint:'https://fcm.googleapis.com/fcm/send/test'})}};
  const paths=[];
  t.mock.method(globalThis,'fetch',async url=>{
    paths.push(new URL(url).pathname.split('/').at(-1));
    return Response.json({emailAddress:local.pushConfig.email,expiration:Date.now()+604800000});
  });
  await listeners.alarm({name:'renew-gmail-watch'});
  await listeners.alarm({name:'renew-gmail-watch'});
  assert.deepEqual(paths,['profile','register','watch']);
  assert.equal(alarms.get('poll-gmail-feeds').periodInMinutes,1);
});

test('repeat code alerts are scoped to the sender',async()=>{
  local.settings.autoCopyOtp=false;
  const before=created.length;
  for(const [i,sender] of ['same','same','other'].entries()){
    const result=await send({type:'INSTANT_EMAIL_DETECTED',accountIndex:0,email:{
      key:'repeat'+i,title:'Verification code '+i,summary:'Your OTP is 928172',
      authorName:'Test',authorEmail:sender+'@example.invalid',link:'https://mail.google.com/mail/u/0/#inbox/repeat'+i
    }});
    assert.ok(result.ok);
  }
  assert.equal(created.length-before,2);
});

test('shortcut skips expired codes and copies an eligible recent code',async t=>{
  const copied=[];
  t.mock.method(chrome.runtime,'getContexts',async()=>[{}]);
  t.mock.method(chrome.runtime,'sendMessage',async m=>{copied.push(m.text);return {ok:true};});
  local.accountStates={0:{recentEmails:[
    {title:'Verification code 123456',summary:'Valid for 10 seconds',issued:new Date(Date.now()-20000).toISOString()},
    {title:'Verification code 654321',issued:new Date(Date.now()-30000).toISOString()}
  ]}};
  await listeners.command('copy-latest-code');
  assert.deepEqual(copied,['654321']);
});

test('healthy push skips focus and tab checks but allows recovery and scheduled checks',async t=>{
  const now=Date.now();
  local.settings={enabled:true,accounts:[0],pollIntervalMinutes:1};
  local.pushConfig={enabled:true,email:'test@example.invalid',watchStartedAt:now-2000,expiresAt:now+600000};
  local.lastPushAt=now-1000;
  local.accountStates={0:{accountLabel:local.pushConfig.email,status:'ok',recentEmails:[]}};
  t.mock.method(chrome.runtime,'getManifest',()=>({}));
  mockInbox(t,[]);
  const resetAge=()=>chrome.storage.session.set({lastCheckedAt:0,lastActivityCheckAt:0});
  await resetAge();
  await listeners.activate();
  await listeners.focus(1);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(fetch.mock.calls.length,0);
  let recovery;
  listeners.online({waitUntil:promise=>{recovery=promise;}});
  await recovery;
  assert.equal(fetch.mock.calls.length,1);
  assert.equal(alarms.get('poll-gmail-feeds').periodInMinutes,10);
  await listeners.alarm({name:'poll-gmail-feeds'});
  assert.equal(fetch.mock.calls.length,2);
  await resetAge();
  local.pushConfig.lastError='relay offline';
  await listeners.activate();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(fetch.mock.calls.length,3);
  assert.equal(alarms.get('poll-gmail-feeds').periodInMinutes,1);
  delete local.pushConfig.lastError;
  local.accountStates[0].status='error';
  await listeners.alarm({name:'poll-gmail-feeds'});
  assert.equal(alarms.get('poll-gmail-feeds').periodInMinutes,10);
});

test('setup opens on first install only, never on updates',async t=>{
  const opened=[];
  chrome.tabs.create=async tab=>opened.push(tab.url);
  t.mock.method(chrome.runtime,'getManifest',()=>({}));
  mockInbox(t,[]);
  const previous=local.settings;
  t.after(()=>{local.settings=previous;});
  await listeners.install({reason:'install'});
  assert.equal(local.settings.showOtpInBanner,true);
  local.settings.showOtpInBanner=false;
  await listeners.install({reason:'update'});
  assert.equal(local.settings.showOtpInBanner,false);
  assert.deepEqual(opened,['setup/index.html']);
});

test('codes-only silences ordinary instant mail but keeps it in the inbox and hides detected digits',async t=>{
  const saved=structuredClone(local);
  t.after(()=>Object.assign(local,saved));
  local.settings={...local.settings,enabled:true,accounts:[0],codesOnly:true,showOtpInBanner:false,soundMode:'silent'};
  const notify=(id,title,summary)=>send({type:'INSTANT_EMAIL_DETECTED',accountIndex:0,email:{
    title,summary,authorName:'Sender',authorEmail:'sender@example.invalid',link:'https://mail.google.com/mail/u/0/#inbox/'+id
  }});
  const before=created.length;
  assert.ok((await notify('plain','Lunch','Tomorrow at noon')).skipped);
  assert.equal(created.length,before);
  assert.equal(local.accountStates[0].recentEmails[0].title,'Lunch');
  assert.ok((await notify('code','Your OTP is 059312','Use this code')).instant);
  assert.equal(created.length,before+1);
  const {opts}=created.at(-1);
  assert.doesNotMatch(JSON.stringify(opts),/059312/);
  assert.equal(opts.buttons[0].title,'Copy Code');
});

test('codes-only filters before batch limits and suppresses generic overflow summaries',async t=>{
  const saved=structuredClone(local);
  t.after(()=>Object.assign(local,saved));
  local.settings={...local.settings,enabled:true,accounts:[0],codesOnly:true,showOtpInBanner:false,soundMode:'silent'};
  local.seenIds={0:[]};
  const feed='<feed><title>Gmail - Inbox for test@example.invalid</title>'+['A','B','C','D','Your verification code is 009317'].map((title,i)=>
    `<entry><id>x${i}</id><title>${title}</title><summary>Welcome</summary><issued>${new Date().toISOString()}</issued><author><email>sender@example.invalid</email></author></entry>`
  ).join('')+'</feed>';
  t.mock.method(globalThis,'fetch',async()=>new Response(feed));
  const before=created.length;
  await send({type:'CHECK_NOW'});
  await send({type:'CHECK_NOW'});
  assert.equal(created.length,before+1);
  assert.equal(created.at(-1).opts.buttons[0].title,'Copy Code');
  assert.equal(local.accountStates[0].recentEmails.length,5);
});

test('connected auto-copy instant alert has one button that marks the thread read',async t=>{
  const saved=structuredClone(local);
  t.after(()=>Object.assign(local,saved));
  local.settings={...local.settings,enabled:true,accounts:[0],autoCopyOtp:true,soundMode:'silent'};
  local.accountStates[0].accountLabel='test@example.invalid';
  const copies=[],writes=[];
  t.mock.method(chrome.runtime,'getContexts',async()=>[{}]);
  t.mock.method(chrome.runtime,'getManifest',()=>({oauth2:{client_id:'example'}}));
  chrome.identity={getAuthToken:async()=> 'copy-test'};
  chrome.runtime.sendMessage=async m=>{copies.push(m.text);return {ok:true};};
  chrome.notifications.clear=async()=>true;
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    if(String(url).endsWith('/profile')) return Response.json({emailAddress:'test@example.invalid'});
    if(opts?.method==='POST') writes.push([new URL(url).pathname,JSON.parse(opts.body)]);
    return Response.json({});
  });
  const result=await send({type:'INSTANT_EMAIL_DETECTED',accountIndex:0,email:{
    key:'connected',title:'Verification code',summary:'Your OTP is 347089.',
    authorName:'Example',authorEmail:'sender@example.invalid',link:'https://mail.google.com/mail/u/0/#inbox/abcd1234'
  }});
  assert.ok(result.instant);
  const {id,opts}=created.at(-1);
  assert.deepEqual(opts.buttons,[{title:'Mark thread read'}]);
  await listeners.button(id,0);
  assert.deepEqual(copies,['347089']);
  assert.equal(writes.length,1);
  assert.match(writes[0][0],/threads\/abcd1234\/modify$/);
  assert.deepEqual(writes[0][1].removeLabelIds,['UNREAD']);
});

test('unsafe candidates cannot reach the clipboard via scheduled checks or instant messages',async t=>{
  const saved=structuredClone(local);
  t.after(()=>Object.assign(local,saved));
  local.settings={enabled:true,accounts:[0],autoCopyOtp:true,soundMode:'silent',showOtpInBanner:false};
  local.pushConfig=null;
  const copies=[];
  t.mock.method(chrome.runtime,'getContexts',async()=>[{}]);
  t.mock.method(chrome.runtime,'sendMessage',async m=>{copies.push(m.text);return {ok:true};});
  const examples=[
    ['Sign-in code','Old code: 111111 expired. Your new code is 222222',null],
    ['Verify your address','Postal code: 682001',null],
    ['OTP for transaction','The One Time Password (OTP) for your transaction at SHOP AA of INR 0.00 with your SBI Credit Card ending 4242 is 012345. This OTP is valid for 10 minutes. Card helpline at 38 03 03 03 or 1860 123 1234/1800 123 1234.','012345'],
    ['OTP for transaction','The One Time Password (OTP) for your transaction at SHOP AA of INR 0.00 with your SBI Credit Card ending 4242 is',null],
    ['OTP for payment','INR 125000. Enter 943812 to authorize.','943812'],
    ['Your verification code','OTP 550011 or OTP 889922',null],
    ['Verification code: ABCDEF','',null],
    ['Your OTP is 12 34 56','Valid for 2 minutes','123456']
  ];
  let feed;
  t.mock.method(globalThis,'fetch',async()=>new Response(feed));
  for(const [i,[title,summary,expected]] of examples.entries()){
    for(const route of ['instant','poll']){
      copies.length=0;
      local.seenIds={0:[]};
      const id=route+i,authorEmail=id+'@example.invalid';
      const before=created.length;
      if(route==='instant'){
        assert.ok((await send({type:'INSTANT_EMAIL_DETECTED',accountIndex:0,email:{
          title,summary,authorEmail,authorName:'Test',key:id,link:'https://mail.google.com/mail/u/0/#inbox/'+id
        }})).instant);
      } else {
        feed='<feed><title>Gmail - Inbox for test@example.invalid</title><entry><id>'+id+
          '</id><title>'+title+'</title><summary>'+summary+'</summary><issued>'+new Date().toISOString()+
          '</issued><author><email>'+authorEmail+'</email></author></entry></feed>';
        assert.ok((await send({type:'CHECK_NOW'})).ok);
      }
      assert.equal(created.length,before+1,id);
      assert.deepEqual(copies,expected ? [expected] : [],id);
      assert.equal(created.at(-1).opts.message.includes('Copied ✓'),!!expected,id);
      assert.doesNotMatch(JSON.stringify(created.at(-1).opts),/550011|889922|111111|222222|943812/);
    }
  }
});

test('stale notification buttons do not copy expired codes',async t=>{
  const copies=[];
  t.mock.method(chrome.runtime,'getContexts',async()=>[{}]);
  t.mock.method(chrome.runtime,'sendMessage',async m=>{copies.push(m.text);return {ok:true};});
  local.notificationMap.stale={otp:'776655',createdAt:Date.now(),codeDeadline:Date.now()-5};
  await listeners.button('stale',0);
  assert.deepEqual(copies,[]);
  assert.match(created.at(-1).opts.message,/expired/);
});

test('missing optional browser APIs report unavailable capabilities without prompting for credentials',async t=>{
  const identity=chrome.identity, offscreen=chrome.offscreen, registration=self.registration;
  t.after(()=>{chrome.identity=identity; chrome.offscreen=offscreen; self.registration=registration;});
  chrome.identity={};
  chrome.offscreen=undefined;
  self.registration={};
  t.mock.method(chrome.runtime,'getManifest',()=>({oauth2:{client_id:'example'}}));
  const status=await send({type:'GET_GMAIL_API_STATUS'});
  assert.equal(status.configured,false);
  assert.deepEqual(status.support,{oauth:false,push:false,backgroundCopy:false});
  assert.match((await send({type:'CONNECT_GMAIL_API'})).error,/browser/);
  assert.ok((await send({type:'TEST_NOTIFICATION'})).ok);
});

test('a burst of tab switches respects the selected backup interval and shares one check',async t=>{
  local.settings={enabled:true,accounts:[0],pollIntervalMinutes:5};
  local.pushConfig={enabled:false};
  t.mock.method(chrome.runtime,'getManifest',()=>({}));
  mockInbox(t,[]);
  await chrome.storage.session.set({lastCheckedAt:Date.now()-60000,lastActivityCheckAt:0});
  const burst=()=>Promise.all(Array.from({length:100},()=>listeners.activate()));
  await burst();
  assert.equal(fetch.mock.calls.length,0);
  await chrome.storage.session.set({lastCheckedAt:0});
  await burst();
  assert.equal(fetch.mock.calls.length,1);
});

test('test notifications only dismiss and never write to the clipboard',async t=>{
  const writes=[];
  chrome.notifications.clear=async()=>true;
  t.mock.method(chrome.runtime,'getContexts',async()=>[{}]);
  const original=chrome.runtime.sendMessage;
  t.after(()=>{chrome.runtime.sendMessage=original;});
  chrome.runtime.sendMessage=async request=>{
    if(request.type==='COPY_TEXT')writes.push(request.text);
    return {ok:true};
  };
  await send({type:'TEST_NOTIFICATION'});
  assert.equal(created.at(-1).opts.message,'Desktop alerts are working!');
  await listeners.clicked(created.at(-1).id);
  await send({type:'TEST_NOTIFICATION'});
  await listeners.button(created.at(-1).id,0);
  assert.deepEqual(writes,[]);
  assert.deepEqual(created.at(-1).opts.buttons,[{title:'Dismiss'}]);
});

test('setup test uses its scoped ID and dismisses without opening Gmail',async()=>{
  const setupId='setup-test-'+crypto.randomUUID();
  assert.equal((await send({type:'TEST_NOTIFICATION',setupId})).ok,true);
  assert.equal(created.at(-1).id,setupId);
  assert.match(created.at(-1).opts.message,/finish setup/);
  await listeners.clicked(setupId);
  await send({type:'TEST_NOTIFICATION',setupId:'ordinary-mail'});
  assert.notEqual(created.at(-1).id,'ordinary-mail');
});

test('only the popup may request a clipboard write',async t=>{
  const writes=[];
  t.mock.method(chrome.runtime,'getContexts',async()=>[{}]);
  t.mock.method(chrome.runtime,'sendMessage',async m=>{writes.push(m.text);return {ok:true};});
  const copy=url=>new Promise(resolve=>listeners.message({type:'COPY_OTP',code:'045679'},{url},resolve));
  assert.equal((await copy('https://mail.google.com/mail/u/0/')).ok,false);
  assert.equal((await copy(chrome.runtime.getURL('popup/popup.html'))).ok,true);
  assert.equal((await copy(chrome.runtime.getURL('popup/popup.html#accounts'))).ok,true);
  assert.deepEqual(writes,['045679','045679']);
});

test('a body-only code reaches Codes and shortcut, scoped to mailbox and exact message',async t=>{
  const {applyResolvedCodes}=await import('../lib/resolved-codes.js');
  const {groupMail,newestCode}=await import('../lib/inbox.js');
  const saved=structuredClone(local);
  t.after(()=>Object.assign(local,saved));
  const mailbox='test@example.invalid';
  local.settings={enabled:true,accounts:[0],autoCopyOtp:false,soundMode:'silent'};
  local.accountStates={0:{accountLabel:mailbox,recentEmails:[],status:'ok',accountIndex:0}};
  const writes=[];
  t.mock.method(chrome.runtime,'getContexts',async()=>[{}]);
  t.mock.method(chrome.runtime,'getManifest',()=>({oauth2:{client_id:'example'}}));
  chrome.identity={getAuthToken:async()=> 'body-test'};
  t.mock.method(chrome.runtime,'sendMessage',async m=>{writes.push(m.text);return {ok:true};});
  t.mock.method(globalThis,'fetch',async url=>String(url).endsWith('/profile')?
    Response.json({emailAddress:mailbox}):Response.json({messages:[{id:'ff',payload:{mimeType:'text/plain',
      body:{data:btoa('Your OTP is 013579. Valid for 2 minutes. Private message body')}}}]}));
  const result=await send({type:'INSTANT_EMAIL_DETECTED',accountIndex:0,email:{
    key:'body',title:'Sign-in code',summary:'See below',authorEmail:'body@example.invalid',
    link:'https://mail.google.com/mail/u/0/#inbox/abcde9'}});
  assert.ok(result.instant);
  assert.deepEqual(writes,[]);
  assert.doesNotMatch(JSON.stringify(local.accountStates),/013579|Private message body/);
  const {resolvedCodes}=await chrome.storage.session.get('resolvedCodes');
  assert.doesNotMatch(JSON.stringify(resolvedCodes),/Private message body/);
  const state=structuredClone(local.accountStates);
  applyResolvedCodes(state,resolvedCodes);
  const rows=groupMail(state[0].recentEmails,'otp',false,new Set());
  assert.equal(rows[0]?.category.otp,'013579');
  assert.equal(newestCode(rows,Date.now()+125000),null);
  local.accountStates[0].recentEmails[0].id='tag:gmail.google.com,2004:255';
  await listeners.command('copy-latest-code');
  local.accountStates[0].accountLabel='other@example.invalid';
  await listeners.command('copy-latest-code');
  assert.deepEqual(writes,['013579']);
});
