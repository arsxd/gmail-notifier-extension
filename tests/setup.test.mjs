import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { DEFAULT_SETTINGS, ALERT_PRESETS, selectedPreset, connectionMessage } from '../lib/settings.js';
import {readFileSync} from 'node:fs';
const read = file => readFileSync(new URL('../' + file, import.meta.url),'utf8');

function node() {
  return {
    children:[],replaceChildren(){this.children=[];},appendChild(el){this.children.push(el);},dataset:{}, hidden:false,value:'',textContent:'',focus(){},
    addEventListener(name, fn) { this[name] = fn; },
    setAttribute(name, value) { this[name] = value; }
  };
}

async function setup(permission = 'granted', sessionStorage, id='jfaiefoeloppgafmhmhdpoppkpfgebba') {
  const elements = Object.fromEntries([...read('setup/index.html').matchAll(/id="([^"]+)"/g)].map(m=>[m[1], node()]));
  elements.picker.hidden = true;
  const calls = [];
  const state = {settings:{accounts:[0]},accountStates:{0:{status:'signed_out'}}};
  const chrome = {
    action:{getUserSettings:async()=>({isOnToolbar:true}),onUserSettingsChanged:{addListener(fn){this.listener=fn;}}},
    offscreen:{createDocument(){}},
    storage: {local:{get: async()=>state,set:async patch=>Object.assign(state,patch)},onChanged:{addListener(fn){this.listener=fn;}}},
    notifications:{onClicked:{addListener(fn){this.listener=fn;}},clear:async()=>true,getPermissionLevel: async()=>permission},
    runtime:{id,getContexts(){}, sendMessage: async msg => { calls.push(msg.type); if(msg.type==="GET_GMAIL_API_STATUS")return state.api; if(msg.type==="CONNECT_GMAIL_API")return state.connection; if(msg.setupId) state.testId=msg.setupId; if (msg.type==='UPDATE_SETTINGS') Object.assign(state.settings,msg.settings); return {ok:true,available:state.available || []}; }}
  };
  vm.runInNewContext(read('setup/setup.js').replace(/^import .*$/m,''), {chrome,window:{},sessionStorage,crypto,DEFAULT_SETTINGS,connectionMessage,document:{createElement:node,getElementById:id=>elements[id]}});
  await new Promise(resolve=>setImmediate(resolve));
  return {elements, state, calls, chrome};
}
test('welcome page uses existing state and checks Gmail only on request', async()=>{
  const {elements,state,calls}=await setup();
  assert.deepEqual(calls,[]);
  assert.match(elements['mail-status'].textContent,/Sign in/);
  state.accountStates[0].status='ok';
  await elements.check.click();
  assert.deepEqual(calls,['CHECK_NOW']);
  assert.equal(elements['mail-status'].dataset.ready,'true');
  elements.customize.click();
  await elements.continue.click();
  assert.equal(elements.alerts.hidden,false);
  assert.deepEqual(calls,['CHECK_NOW','TEST_NOTIFICATION']);
  assert.match(elements['test-status'].textContent,/Look for/);
});
test('denied notification permission shows help and sends nothing', async()=>{
  const {elements,calls,state}=await setup('denied');
  state.accountStates[0].status='ok';
  await elements.check.click();
  elements.customize.click();
  await elements.continue.click();
  assert.match(elements['alert-heading'].textContent,/blocked/);
  assert.equal(elements.seen.hidden,true);
  assert.equal(elements.help.open,true);
  calls.length=0;
  await elements.test.click();
  assert.deepEqual(calls,[]);
  assert.match(elements['test-status'].textContent,/blocked/);
  assert.equal(elements.test.disabled,false);
  await elements['skip-alert'].click();
  assert.equal(elements.finish.hidden,false);
  assert.match(elements.done.textContent,/blocked/);
});
test('setup error can be retried without showing a false success',async()=>{
  const {elements,chrome,state}=await setup();
  const send=chrome.runtime.sendMessage;
  chrome.runtime.sendMessage=async()=>{throw Error('offline');};
  await elements.check.click();
  assert.equal(elements.check.disabled,false);
  assert.equal(elements['mail-status'].dataset.ready,'false');
  state.accountStates[0].status='ok';
  chrome.runtime.sendMessage=send;
  await elements.check.click();
  elements.customize.click();
  await elements.continue.click();
  chrome.runtime.sendMessage=async()=>({ok:false});
  await elements.test.click();
  assert.match(elements['test-status'].textContent,/Could not/);
  assert.equal(elements.help.open,true);
  assert.equal(elements.alerts.hidden,false);
  assert.equal(elements.seen.hidden,true);
});
test('walkthrough, practice controls and deep links work without Chrome or clipboard access',()=>{
  const html=read('docs/index.html');
  const steps=[...html.matchAll(/aria-controls="scene"/g)].map(node);
  const slides=[...html.matchAll(/class="slide"/g)].map(node);
  const articles=[...html.matchAll(/<article[ >]/g)].map(node);
  const actions=[...html.matchAll(/class="try[ "]/g)].map(node);
  assert.deepEqual([steps.length,slides.length,articles.length,actions.length],[4,5,5,4]);
  const lists={'.steps button':steps,'.slide':slides,'.directions article':articles,'.try':actions};
  const nodes={};
  const select=key=>nodes[key]??={...node(),focus(){},getBoundingClientRect:()=>({top:0})};
  const answer={tagName:'DETAILS',scrollIntoView(){}};
  const location={hash:'#missing'};
  vm.runInNewContext(read('docs/guide.js'),{
    window:node(),location,document:{querySelectorAll:key=>lists[key]??[],querySelector:select,
      getElementById:()=>answer,documentElement:{classList:{add(){}}}}
  });
  assert.ok(answer.open);
  assert.equal(select('#back').hidden,true);
  actions[0].click();
  assert.equal(actions[0].textContent,'Add extension');
  actions[0].click();
  assert.match(actions[0].textContent,/Added/);
  steps.forEach((button,i)=>{
    button.click();
    assert.deepEqual(slides.map(s=>s.hidden),slides.map((_,j)=>j!==i));
    assert.deepEqual(articles.map(s=>s.hidden),slides.map((_,j)=>j!==i));
    assert.equal(button['aria-pressed'],'true');
    actions[i].click();
    if(i===1) assert.equal(select('#pinned').hidden,false);
    if(i===2) assert.match(actions[i].textContent,/Refreshed/);
    if(i===3) assert.equal(select('.bubble').hidden,false);
  });
  select('#forward').click();
  assert.equal(articles[4].hidden,false);
  select('#forward').click();
  assert.equal(location.hash,'tips');
  select('#restart').click();
  assert.equal(articles[0].hidden,false);
  select('#forward').click();
  select('#back').click();
  assert.equal(articles[0].hidden,false);
  select('#copy').textContent='084 215';
  select('#copy').click();
  assert.match(select('#copy').textContent,/Copied/);
});
test('manual, popup and setup page point to real sections and packaged assets',()=>{
  const manifest=JSON.parse(read('manifest.json'));
  const files=['docs/index.html','docs/privacy.html',manifest.options_page,manifest.action.default_popup];
  for(const name of files) {
    const html=read(name);
    const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
    assert.equal(ids.length,new Set(ids).size);
    for(const [,link] of html.matchAll(/(?:href|src)="([^"]+)"/g)){
      const base=name.startsWith('docs/') ? manifest.homepage_url+name.slice(5) : 'https://extension.invalid/'+name;
      const url=new URL(link,base);
      let target;
      if(url.href.startsWith(manifest.homepage_url)) target='docs/'+(url.pathname.slice(new URL(manifest.homepage_url).pathname.length)||'index.html');
      else if(url.host==='extension.invalid') target=url.pathname.slice(1);
      else continue;
      const content=read(target);
      if(url.hash) assert.ok(content.includes('id="'+url.hash.slice(1)+'"'),link);
    }
  }
});

test('practice popup mirrors the packaged toolbar icon, brand, views and controls',()=>{
  const guide=read('docs/index.html');
  const popup=read('popup/popup.html');
  const toolbar=readFileSync(new URL('../icons/icon-48.png',import.meta.url));
  assert.ok(guide.includes('data:image/png;base64,'+toolbar.toString('base64')));
  assert.equal(read('docs/mail.svg'),read('icons/mail.svg'));
  assert.doesNotMatch(guide+read('docs/guide.js'),/gr[ae]y envelope/i);
  const views=[...popup.matchAll(/class="seg-btn"><svg[^>]*>(.*?)<\/svg>([^<]+)<\/button>/g)];
  assert.equal(views.length,4);
  const strips=[...guide.matchAll(/<div class="tabs">(.*?)<\/div>/g)];
  assert.equal(strips.length,2);
  for(const [,paths,label] of views){
    const id='view-'+label.toLowerCase();
    assert.ok(guide.includes('<symbol id="'+id+'" viewBox="0 0 24 24">'+paths+'</symbol>'));
    for(const [,strip] of strips) assert.ok(strip.includes('href="#'+id+'"/></svg>'+label+'</span>'));
  }
  for(const label of ['Open Gmail','Refresh','Snooze alerts','Send test notification','Glass finish']){
    assert.ok(guide.includes(label) && popup.includes(label),label);
  }
  for(const token of ['focus','surface','surface-hover']){
    const palette=read('popup/popup.css').split('--'+token+': ')[1].split(';')[0];
    assert.ok(read('docs/guide.css').includes('--'+token+':'+palette+';'));
  }
});

test('account and push help links open distinct guide sections from setup and settings',()=>{
  const guide=read('docs/index.html');
  const {homepage_url:base}=JSON.parse(read('manifest.json'));
  for(const topic of ['accounts','actions','push','delivery']){
    assert.ok(guide.includes('<details id="'+topic+'">'),topic);
    assert.ok(read('setup/index.html').includes('href="'+base+'#'+topic+'"'));
    assert.ok(read('popup/popup.html').includes('data-topic="'+topic+'"'));
  }
  for(const label of ['Worker URL','VAPID Public Key','Pub/Sub Topic','Watched account','Active interval','Reconnect push']){
    assert.ok(guide.includes(label),label);
  }
});

test('toolbar artwork and packaged icons stay aligned',async()=>{
  const {mailMark}=await import('../lib/avatar.js');
  const paths=[...read('icons/mail.svg').matchAll(/<path fill="([^"]+)" d="([^"]+)"/g)];
  assert.deepEqual(paths.map(match=>match.slice(1)),mailMark);
  const manifest=JSON.parse(read('manifest.json'));
  assert.deepEqual(manifest.icons,manifest.action.default_icon);
  for(const [size,file] of Object.entries(manifest.icons)){
    const data=readFileSync(new URL('../'+file,import.meta.url));
    assert.equal(data.readUInt32BE(16),Number(size));
    assert.equal(data.readUInt32BE(20),Number(size));
  }
});

test('demo matches the extension banner text and actions for both authorization states',async()=>{
  const {buildEmailNotificationOptions:build}=await import('../lib/notification.js');
  const html=read('docs/index.html');
  const choices=Array.from(html.matchAll(/<option value="([a-z-]+)"(?: selected)?>/g), m=>m[1]);
  assert.match(html,/<option value="otp" selected>Show code/);
  assert.equal(choices.length,11);
  const buttons=[node(),node()];
  const nodes={};
  const select=key=>nodes[key]??=node();
  select('#example').value='otp';
  const script=read('docs/guide.js');
  vm.runInNewContext(script.slice(script.indexOf('function setupDemo()')),{
    one:select,all:selector=>selector==='#example' ? [select('#example')] : buttons
  });
  for(const choice of choices){
    select('#example').value=choice;
    select('#example').change();
    const [key,connected]=choice.split('-');
    assert.equal(select('.banner-buttons').hidden,key==='test');
    if(key==='test'){
      assert.equal(select('.banner-body b').textContent,'Heads Up for Gmail test');
      assert.equal(select('.banner-body p').textContent,'Desktop alerts are working!');
      continue;
    }
    const entry=key==='mail'
      ? {authorName:'Maya Chen',title:'Friday design review',summary:'Can we move the review to tomorrow?'}
      : {authorName:'Northwind',title:'Your sign-in code',summary:'Your OTP is 083416.'};
    const apiConnected=Boolean(connected);
    const expected=build(entry,'',false,{apiConnected,copiedOk:key==='auto',showOtpInBanner:key!=='hidden',senderOnlyBanner:key==='sender'});
    assert.equal(select('.banner-body b').textContent,expected.title);
    assert.equal(select('.banner-body p').textContent,expected.message);
    buttons.forEach((btn,i)=>{
      assert.equal(btn.hidden,!expected.buttons[i]);
      if (btn.hidden) return;
      assert.equal(btn.textContent,expected.buttons[i].title);
      btn.click();
      assert.ok(select('#result').textContent);
    });
  }
});

test('README guide links, screenshots and popup setting labels are covered',()=>{
  const guide=read('docs/index.html');
  const labels=[...read('popup/popup.html').matchAll(/<label for="[^"]+">([^<]+)<\/label>/g)];
  for(const [,label] of labels) assert.ok(guide.includes(label),label);
  for(const [,path] of read('README.md').matchAll(/https:\/\/arsxd.github.io\/gmail-notifier-extension\/([^)]*)\)/g)){
    const [file,id]=path.split('#');
    if(id) assert.ok(read('docs/'+(file||'index.html')).includes('id="'+id+'"'),path);
    if(file?.endsWith('.png')) assert.ok(read('scripts/publish-guide.py').includes("'"+file+"'"));
  }
});

test('each Settings help button has local text and an exact manual destination',async()=>{
  const {settingHelp}=await import('../lib/setting-help.js');
  const popup=read('popup/popup.html');
  const guide=read('docs/index.html');
  const buttons=[...popup.matchAll(/<button class="guide-link" ([^>]+)>\?<\/button>/g)];
  assert.equal(buttons.length,31);
  const destinations=new Set();
  for(const [,attrs] of buttons){
    const topic=attrs.match(/data-topic="([^"]+)"/)[1];
    assert.match(attrs,/aria-label="Help for .+"/);
    assert.match(attrs,/aria-controls="setting-help"/);
    assert.ok(guide.includes('id="'+topic+'"'),topic);
    assert.ok(settingHelp[topic]?.length > 20 && settingHelp[topic].length <= 180,topic);
    assert.ok(!destinations.has(topic),topic);
    destinations.add(topic);
  }
  assert.equal(destinations.size,Object.keys(settingHelp).length);
  assert.match(popup,/<a target="_blank" rel="noopener noreferrer" aria-label="Read more in the guide/);
  for(const [,control] of popup.matchAll(/<label for="([^"]+)">/g)){
    assert.ok(popup.split('<label for="'+control+'">')[1].split('</label>')[1].trimStart().startsWith('<button class="guide-link"'),control);
  }
});

test('guide opens both the outer section and nested troubleshooting topic before scrolling',()=>{
  const script=read('docs/guide.js');
  const parent={tagName:'DETAILS',open:false};
  const nested={tagName:'DETAILS',parentElement:{closest:()=>parent},open:false};
  let scrolled=false;
  const target={tagName:'DT',closest:()=>nested,scrollIntoView(){
    assert.ok(parent.open && nested.open);
    scrolled=true;
  }};
  vm.runInNewContext(script.slice(script.indexOf('function openTopic()'),script.indexOf("window.addEventListener('hashchange'"))+'\nopenTopic()',{
    location:{hash:'#sound'},document:{getElementById:id=>id==='sound' && target}
  });
  assert.ok(scrolled);
});

test('new installs default to Balanced without overriding customized settings',async()=>{
  const {DEFAULT_SETTINGS}=await import('../lib/settings.js');
  assert.equal(selectedPreset(DEFAULT_SETTINGS),'balanced');
  assert.equal(DEFAULT_SETTINGS.showOtpInBanner,true);
  assert.equal(DEFAULT_SETTINGS.soundMode,'chime');
  assert.equal(selectedPreset({soundMode:'gmail',showOtpInBanner:true}),'custom');
  for(const [name,patch] of Object.entries(ALERT_PRESETS)){
    assert.equal(selectedPreset(patch),name);
    assert.ok(!('autoCopyOtp' in patch));
    assert.equal(selectedPreset({...patch,autoCopyOtp:true}),name);
    assert.equal(patch.showOtpInBanner,name==='balanced');
    assert.ok(!('accounts' in patch || 'pollIntervalMinutes' in patch));
  }
});

test('setup checks once after preferences and waits for explicit confirmation',async()=>{
  const {elements,calls,state}=await setup();
  assert.equal(elements.customize.hidden,true);
  assert.equal(elements['practice-code'],undefined);
  assert.equal(elements.confirm,undefined);
  state.accountStates[0].status='ok';
  await elements.check.click();
  await elements.test.click();
  elements.customize.click();
  await elements.test.click();
  await elements.continue.click();
  assert.equal(elements.finish.hidden,true);
  assert.deepEqual(calls,['CHECK_NOW','TEST_NOTIFICATION']);
  assert.equal(elements.seen.hidden,false);
  await elements.seen.click();
  assert.equal(state.setupPending,false);
  assert.equal(elements.finish.hidden,false);
  assert.match(elements['alert-summary'].textContent,/confirmed/);
});

test('store reviews stay disabled until an exact published extension ID matches',async()=>{
  const {reviewLink,PUBLISHED_STORE_ID}=await import('../lib/settings.js');
  assert.equal(PUBLISHED_STORE_ID,'jfaiefoeloppgafmhmhdpoppkpfgebba');
  assert.equal(reviewLink(PUBLISHED_STORE_ID,'cpmhneeccladachllcbpboeljjeljnhh'),'');
  assert.ok(read('docs/index.html').includes('https://chromewebstore.google.com/detail/heads-up-for-gmail-%E2%80%93-aler/jfaiefoeloppgafmhmhdpoppkpfgebba'));
  assert.ok(read('README.md').includes('https://chromewebstore.google.com/detail/heads-up-for-gmail-%E2%80%93-aler/jfaiefoeloppgafmhmhdpoppkpfgebba'));
  const id='a'.repeat(32);
  assert.equal(reviewLink('',id),'');
  assert.equal(reviewLink(id,'b'.repeat(32)),'');
  assert.equal(reviewLink(id,id),'https://chromewebstore.google.com/detail/'+id+'/reviews');
});

test('a recognized inbox skips sign-in and auto-copy only changes on explicit choice', async()=>{
  const {elements,state,calls}=await setup();
  state.accountStates[0]={status:'ok',accountLabel:'alex@example.com'};
  await elements.check.click();
  assert.equal(elements['open-mail'].hidden,true);
  assert.match(elements['mail-status'].textContent,/alex@example.com/);
  assert.equal(elements['auto-copy'].checked,false);
  elements.customize.click();
  elements['auto-copy'].checked=true;
  await elements['auto-copy'].change();
  assert.equal(state.settings.autoCopyOtp,true);
  assert.equal(elements.notify.value,'all');
  assert.deepEqual(calls,['CHECK_NOW','UPDATE_SETTINGS']);
  assert.equal(elements.preview.dataset.copy,'auto');
  await elements.continue.click();
  await elements['skip-alert'].click();
  elements.restart.click();
  assert.equal(elements.choices.hidden,false);
  assert.equal(elements.finish.hidden,true);
});

test('connection failures explain a recovery path without leaking raw OAuth strings',async()=>{
  const {connectionMessage}=await import('../lib/settings.js');
  const error=connectionMessage("OAuth2 request failed: 'bad client id: example.apps.googleusercontent.com'");
  assert.match(error,/developer/);
  assert.doesNotMatch(error,/googleusercontent|OAuth2/);
  assert.match(connectionMessage('User cancelled'),/try again/);
  assert.match(connectionMessage('network'),/signed in/);
});

test('reopening the final screen does not send a test',async()=>{
  const {elements,state,calls}=await setup('granted',{getItem:key=>key==='stage'?'finish':null});
  state.accountStates[0].status='ok';
  await elements.check.click();
  assert.equal(elements.finish.hidden,false);
  assert.deepEqual(calls,['CHECK_NOW']);
});

test('account discovery is explicit and adds the chosen slot without changing the first',async()=>{
  const {elements,state,calls}=await setup();
  assert.deepEqual(calls,[]);
  state.available=[{accountLabel:'work@example.invalid',accountIndex:2}];
  await elements.add.click();
  assert.deepEqual(calls,['DISCOVER_GMAIL_ACCOUNTS']);
  assert.match(elements.available.children[0].textContent,/work@/);
  await elements.available.children[0].click();
  assert.deepEqual(Array.from(state.settings.accounts),[0,2]);
  assert.equal(elements.picker.hidden,true);
  assert.equal(calls.length,2);
});

test('skipping the alert test allows customization without claiming a banner',async()=>{
  const {elements,state}=await setup();
  state.accountStates[0].status='ok';
  await elements.check.click();
  assert.match(read('setup/index.html'),/id="customize" class="primary" hidden>Next/);
  elements.customize.click();
  assert.equal(elements.choices.hidden,false);
  elements.notify.value='codes';
  await elements.notify.change();
  assert.equal(state.settings.codesOnly,true);
  elements.notify.value='important';
  await elements.notify.change();
  assert.equal(state.settings.codesOnly,false);
  assert.equal(state.settings.feedFilter,'important');
  await elements.continue.click();
  await elements['skip-alert'].click();
  assert.equal(elements.finish.hidden,false);
  assert.match(elements['alert-summary'].textContent,/haven’t been checked/);
});

test('testing does not interrupt setup or prevent revisiting settings',async()=>{
  const {elements,state}=await setup();
  state.accountStates[0].status='ok';
  await elements.check.click();
  elements.customize.click();
  await elements.continue.click();
  await elements.seen.click();
  assert.equal(elements.finish.hidden,false);
  elements.restart.click();
  assert.equal(elements.choices.hidden,false);
  assert.equal(elements['test-status'].textContent,'');
  state.settings.enabled=false;
  await elements.check.click();
  assert.equal(elements.customize.hidden,true);
  assert.equal(elements['open-mail'].hidden,true);
});

test('pinning is optional and the automatic test waits for the next step',async()=>{
  for (const pin of [false,true]) {
    const {elements,state,chrome,calls}=await setup();
    chrome.action.getUserSettings=async()=>({isOnToolbar:false});
    state.accountStates[0].status='ok';
    await elements.check.click();
    elements.customize.click();
    await elements.continue.click();
    assert.equal(elements.pin.hidden,false);
    assert.match(elements['pin-next'].textContent,/without pinning/);
    if(pin) {
      chrome.action.onUserSettingsChanged.listener({isOnToolbar:true});
      assert.match(elements['pin-feedback'].textContent,/Pinned/);
      assert.equal(elements['pin-next'].textContent,'Continue');
    }
    assert.deepEqual(calls,['CHECK_NOW']);
    await elements['pin-next'].click();
    assert.equal(elements.alerts.hidden,false);
    await elements['skip-alert'].click();
    assert.equal(elements.finish.hidden,false);
    assert.equal(state.setupPending,false);
    assert.deepEqual(calls,['CHECK_NOW','TEST_NOTIFICATION']);
  }
});

test('only the latest test click advances setup and revisiting preferences does not resend',async()=>{
  const {elements,state,chrome,calls}=await setup();
  state.accountStates[0].status='ok';
  await elements.check.click();
  elements.customize.click();
  await elements.continue.click();
  const previous=state.testId;
  assert.match(previous,/^setup-test-/);
  await elements.test.click();
  assert.notEqual(state.testId,previous);
  await chrome.notifications.onClicked.listener(previous);
  await chrome.notifications.onClicked.listener('ordinary-mail');
  assert.equal(elements.finish.hidden,true);
  await chrome.notifications.onClicked.listener(state.testId);
  assert.equal(elements.finish.hidden,false);
  assert.match(elements['alert-summary'].textContent,/confirmed/);
  elements.restart.click();
  await elements.continue.click();
  assert.deepEqual(calls,['CHECK_NOW','TEST_NOTIFICATION','TEST_NOTIFICATION']);
});
test('reloading the notification step restores the pending ID without resending',async()=>{
  const saved=new Map();
  const session={getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)};
  const first=await setup('granted',session);
  first.state.accountStates[0].status='ok';
  await first.elements.check.click();
  first.elements.customize.click();
  await first.elements.continue.click();
  const {elements,state,calls,chrome}=await setup('granted',session);
  state.accountStates[0].status='ok';
  await elements.check.click();
  assert.equal(elements.alerts.hidden,false);
  assert.deepEqual(calls,['CHECK_NOW']);
  await chrome.notifications.onClicked.listener(first.state.testId);
  assert.equal(elements.finish.hidden,false);
});

async function localOnboarding(api={ok:true,configured:true,connected:false}) {
  const context=await setup('granted',null,'mmmolomldacmhaggpjdoogcgnapejchh');
  const {state,elements}=context;
  state.api=api;
  state.accountStates[0]={status:'ok',accountLabel:'demo@example.invalid'};
  await elements.check.click();
  elements.customize.click();
  await elements.continue.click();
  return context;
}
test('optional Actions step never requests Gmail permission until clicked and skips on Maybe later',async()=>{
  const {elements,calls}=await localOnboarding();
  assert.equal(elements.actions.hidden,false);
  assert.deepEqual(calls,['CHECK_NOW','GET_GMAIL_API_STATUS']);
  await elements.later.click();
  assert.equal(elements.alerts.hidden,false);
  await elements.seen.click();
  elements.restart.click();
  await elements.continue.click();
  assert.equal(elements.finish.hidden,false);
  assert.deepEqual(calls,['CHECK_NOW','GET_GMAIL_API_STATUS','TEST_NOTIFICATION']);
});
test('unconfigured, unsupported and already connected builds skip the connection page', async()=>{
  for(const api of [{configured:false},{configured:true,support:{oauth:false}},{configured:true,connected:true,connectedEmail:'demo@example.invalid'}]){
    const {elements,calls}=await localOnboarding({ok:true,...api});
    assert.equal(elements.alerts.hidden,false);
    assert.equal(elements.actions.hidden,true);
    assert.ok(!calls.includes('CONNECT_GMAIL_API'));
  }
});
test('cancel stays on Actions with an exit, successful connection links push for the matching account',async()=>{
  const {elements,state}=await localOnboarding();
  state.connection={ok:false,error:'Authorization cancelled'};
  await elements.connect.click();
  assert.match(elements['actions-error'].textContent,/try again/i);
  assert.equal(elements.later.disabled,false);
  assert.equal(elements.actions.hidden,false);
  state.connection={ok:true,connected:true,connectedEmail:'demo@example.invalid'};
  await elements.connect.click();
  await elements.seen.click();
  assert.equal(elements.finish.hidden,false);
  assert.match(elements['actions-summary'].textContent,/demo@example.invalid/);
  assert.equal(elements['push-offer'].hidden,false);
});
test('different Gmail identity never implies actions work on this inbox',async()=>{
  const {elements,state}=await localOnboarding();
  state.connection={ok:true,connected:true,connectedEmail:'other@example.invalid'};
  await elements.connect.click();
  await elements.seen.click();
  assert.match(elements['actions-summary'].textContent,/Add this inbox/);
  assert.equal(elements['push-offer'].hidden,true);
});
