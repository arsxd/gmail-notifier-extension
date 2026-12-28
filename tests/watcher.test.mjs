import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../content/gmail-watcher.js',import.meta.url),'utf8');
function setup(accounts, app=true, index=0) {
  let init, change, time=10000;
  const badges=[], messages=[], observers=[];
  const document={title:'Inbox (3) - Gmail', body:{},head:{}, querySelector:()=>null,querySelectorAll:()=>[]};
  class MutationObserver {
    constructor(callback){ this.callback=callback; observers.push(this); }
    observe(){this.active=true;}
    disconnect(){this.active=false;}
  }
  const events={}, writes=[];
  const location={hash:'#inbox',pathname:'/mail/u/'+index+'/'};
  const navigator={setAppBadge:async n=>badges.push(n),clearAppBadge:async()=>badges.push(0)};
  vm.runInNewContext(source,{
    MutationObserver,document,window:{addEventListener:(k,fn)=>events[k]=fn,matchMedia:()=>({matches:app,addEventListener(){}})},location,
    Date:class extends Date {static now(){return time;}},
    navigator,crypto:{randomUUID:()=>"app"+index},
    chrome:{
      runtime:{id:"test",sendMessage:async msg=>messages.push(msg)},
      storage:{local:{set:async v=>writes.push(v),remove:async()=>{},get:(_,fn)=>{init=fn;}},onChanged:{addListener:fn=>{change=fn;}}}
    }
  });
  init({settings:{enabled:true,accounts}});
  time+=6000;
  return {badges,messages,observers,document,change,events,writes,location,navigator};
}
test('unselected accounts stay idle, pausing disconnects both observers',()=>{
  const {badges,observers,change}=setup([1]);
  assert.ok(observers.every(o=>!o.active));
  assert.deepEqual(badges,[0]);
  change({settings:{newValue:{accounts:[0],enabled:true}}},'local');
  assert.ok(observers.every(o=>o.active));
  change({settings:{newValue:{accounts:[0],enabled:false}}},'local');
  assert.ok(observers.every(o=>!o.active));
});
test('row, title and storage events for the same arrival increment the badge only once',()=>{
  const {observers,document,badges,messages,change}=setup([0]);
  const row={nodeType:1,tagName:'TR',isConnected:true,classList:{contains:c=>c==='zE'},
    querySelector:s=>s==='.bog'?{textContent:'Your verification code'}:null};
  observers[0].callback([{type:'attributes',oldValue:'yO',target:row}]);
  document.title='Inbox (4) - Gmail';
  observers[1].callback();
  change({accountStates:{newValue:{0:{unreadCount:4}}}},'local');
  assert.deepEqual(badges,[3,4]);
  assert.deepEqual(messages.map(m=>m.type),['INSTANT_EMAIL_DETECTED','GMAIL_TAB_ACTIVITY']);
});
test('normal tabs cannot change the app badge, even on focus or title updates',()=>{
  const tab=setup([0],false);
  tab.events.focus();
  tab.document.title='Inbox (19) - Gmail';
  tab.observers[1].callback();
  tab.change({accountStates:{newValue:{0:{unreadCount:22}}}},'local');
  assert.deepEqual(tab.badges,[]);
  assert.deepEqual(tab.writes,[]);
});
test('app switches accounts, clears on pause or opt-out and refreshes on resume',()=>{
  const a=setup([0,1]);
  const settings=patch=>a.change({settings:{newValue:{accounts:[0,1],...patch}}},'local');
  a.document.title='Inbox (7) - Gmail';
  a.observers[1].callback();
  assert.deepEqual(a.badges,[3,7]);
  a.document.title='Sent - Gmail';
  a.change({accountStates:{newValue:{0:{unreadCount:7},1:{unreadCount:2}}}},'local');
  a.location.pathname='/mail/u/1/';
  a.events.focus();
  assert.equal(a.badges.at(-1),2);
  settings({pwaBadge:false});
  settings({pwaBadge:true});
  settings({enabled:false});
  settings({enabled:true});
  settings({accounts:[0]});
  assert.deepEqual(a.badges.slice(-5),[0,2,0,2,0]);
});
test('other app takes ownership until focus returns, rejected badge writes can retry',async()=>{
  const a=setup([0,1]);
  a.change({gmailBadgeOwner:{newValue:'app1'}},'local');
  const update=()=>a.change({accountStates:{newValue:{0:{unreadCount:6}}}},'local');
  update();
  assert.deepEqual(a.badges,[3]);
  a.document.title='Message - Gmail';
  const set=a.navigator.setAppBadge;
  a.navigator.setAppBadge=async()=>{throw Error('failed')};
  a.events.focus();
  await Promise.resolve();
  a.navigator.setAppBadge=set;
  update();
  assert.deepEqual(a.badges,[3,6]);
});

test('unrelated account sync cannot undo a live title update',()=>{
  const a=setup([0,1]);
  const sync=n=>a.change({accountStates:{newValue:{0:{unreadCount:3},1:{unreadCount:n}}}},'local');
  sync(4);
  a.document.title='Inbox (5) - Gmail';
  a.observers[1].callback();
  sync(0);
  assert.deepEqual(a.badges,[3,5]);
  a.document.title='Inbox - Gmail';
  a.observers[1].callback();
  assert.equal(a.badges.at(-1),0);
});

test('search view follows the Mail indicator from six to zero without polling',()=>{
  const a=setup([0]);
  let label='Mail, 6 unread messages';
  const link={isConnected:true,getAttribute:()=>label};
  a.document.querySelector=selector=>selector.includes('aria-label') ? link : null;
  a.document.title='Search results - Gmail';
  a.location.hash='#search/is%3Aunread';
  a.change({accountStates:{newValue:{0:{unreadCount:6}}}},'local');
  a.observers[1].callback();
  assert.equal(a.badges.at(-1),6);
  label='Mail, 0 unread messages';
  a.observers[2]?.callback();
  assert.equal(a.badges.at(-1),0);
  a.events.focus();
  assert.equal(a.badges.at(-1),0);
  assert.equal(a.messages.length,1);
});

test('a fresh check of the same inbox corrects a stale title even if cached count stayed zero',()=>{
  const a=setup([0]);
  const sync=lastSuccessAt=>a.change({accountStates:{newValue:{0:{status:'ok',unreadCount:0,lastSuccessAt}}}},'local');
  sync(1);
  a.document.title='Inbox (6) - Gmail';
  a.observers[1].callback();
  assert.equal(a.badges.at(-1),6);
  sync(20000);
  assert.equal(a.badges.at(-1),0);
  a.events.focus();
  assert.equal(a.badges.at(-1),0);
});

test('leaving a cleared Inbox for search does not revive a cached six',()=>{
  const a=setup([0]);
  a.change({accountStates:{newValue:{0:{unreadCount:6}}}},'local');
  for (const title of ['Inbox - Gmail','Search results - Gmail']) {
    a.document.title=title;
    a.observers[1].callback();
    assert.equal(a.badges.at(-1),0);
  }
});
