import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { ALERT_PRESETS, selectedPreset } from '../lib/settings.js';
import {readFileSync} from 'node:fs';
const read = file => readFileSync(new URL('../' + file, import.meta.url),'utf8');

function node() {
  return {
    dataset:{}, hidden:false,textContent:'',focus(){},
    addEventListener(name, fn) { this[name] = fn; },
    setAttribute(name, value) { this[name] = value; }
  };
}

async function setup(permission = 'granted', sessionStorage) {
  const elements = Object.fromEntries([...read('setup/index.html').matchAll(/id="([^"]+)"/g)].map(m=>[m[1], node()]));
  const calls = [];
  const state = {settings:{accounts:[0]},accountStates:{0:{status:'signed_out'}}};
  const chrome = {
    offscreen:{createDocument(){}},
    storage: {local:{get: async()=>state},onChanged:{addListener(fn){this.listener=fn;}}},
    notifications:{getPermissionLevel: async()=>permission},
    runtime:{getContexts(){}, sendMessage: async msg => { calls.push(msg.type); if (msg.type==='UPDATE_SETTINGS') Object.assign(state.settings,msg.settings); return {ok:true}; }}
  };
  vm.runInNewContext(read('setup/setup.js').replace(/^import .*$/m,''), {chrome,sessionStorage,ALERT_PRESETS,selectedPreset,document:{getElementById:id=>elements[id]}});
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
  await elements.test.click();
  assert.deepEqual(calls,['CHECK_NOW','TEST_NOTIFICATION']);
  assert.match(elements['test-status'].textContent,/Look for/);
});
test('denied notification permission shows help and sends nothing', async()=>{
  const {elements,calls}=await setup('denied');
  await elements.test.click();
  assert.deepEqual(calls,[]);
  assert.match(elements['test-status'].textContent,/blocked/);
  assert.equal(elements.test.disabled,false);
  assert.equal(elements.help.hidden,false);
});
test('setup error can be retried without showing a false success',async()=>{
  const {elements,chrome}=await setup();
  chrome.runtime.sendMessage=async()=>{throw Error('offline');};
  await elements.check.click();
  assert.equal(elements.check.disabled,false);
  assert.equal(elements['mail-status'].dataset.ready,'false');
  await elements.test.click();
  assert.match(elements['test-status'].textContent,/Could not/);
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

test('welcome assistant only finishes after banner confirmation and mailbox access',async()=>{
  const {elements,state,calls}=await setup();
  await elements.test.click();
  assert.equal(elements.confirm.hidden,false);
  await elements.confirm.click();
  assert.notEqual(elements.steps.hidden,true);
  state.accountStates[0].status='ok';
  await elements.check.click();
  assert.equal(elements.steps.hidden,true);
  assert.equal(elements.finish.hidden,false);
  assert.deepEqual(calls,['TEST_NOTIFICATION','CHECK_NOW']);
});

test('store reviews stay disabled until an exact published extension ID matches',async()=>{
  const {reviewLink}=await import('../lib/settings.js');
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
  elements['auto-copy'].checked=true;
  await elements['auto-copy'].change();
  assert.equal(state.settings.autoCopyOtp,true);
  assert.equal(elements.preset.value,'balanced');
  assert.deepEqual(calls,['CHECK_NOW','UPDATE_SETTINGS']);
  await elements.test.click();
  elements.confirm.click();
  elements.restart.click();
  assert.equal(elements.steps.hidden,false);
  assert.equal(elements.finish.hidden,true);
  assert.equal(elements.confirm.hidden,true);
});

test('connection failures explain a recovery path without leaking raw OAuth strings',async()=>{
  const {connectionMessage}=await import('../lib/settings.js');
  const error=connectionMessage("OAuth2 request failed: 'bad client id: example.apps.googleusercontent.com'");
  assert.match(error,/developer/);
  assert.doesNotMatch(error,/googleusercontent|OAuth2/);
  assert.match(connectionMessage('User cancelled'),/try again/);
  assert.match(connectionMessage('network'),/signed in/);
});

test('practice stays local, reload restores confirmation and restart clears it',async()=>{
  const data=new Map();
  const storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
  const first=await setup('granted',storage);
  first.elements.sample.click();
  assert.equal(first.elements['practice-code'].value,'083416');
  await first.elements.test.click();
  const next=await setup('granted',storage);
  assert.equal(next.elements.confirm.hidden,false);
  next.elements.confirm.click();
  const last=await setup('granted',storage);
  last.state.accountStates[0].status='ok';
  await last.elements.check.click();
  assert.equal(last.elements.finish.hidden,false);
  last.elements.restart.click();
  assert.equal(data.get('alert-test'),'');
  assert.deepEqual(last.calls,['CHECK_NOW']);
});

test('welcome prioritizes signing in, then the alert, then confirmation',async()=>{
  const {elements,state}=await setup();
  assert.equal(elements.trial.hidden,true);
  assert.equal(elements.choices.hidden,true);
  state.accountStates[0]={status:'ok',accountLabel:'demo@example.invalid'};
  await elements.check.click();
  assert.equal(elements.trial.hidden,false);
  assert.equal(elements.choices.hidden,false);
  await elements.test.click();
  assert.equal(elements.test.textContent,'Send again');
  elements.confirm.click();
  assert.equal(elements.finish.hidden,false);
  elements.restart.click();
  assert.equal(elements.test.textContent,'Send test notification');
  state.settings.enabled=false;
  await elements.check.click();
  assert.equal(elements.trial.hidden,true);
  assert.equal(elements['open-mail'].hidden,true);
});
