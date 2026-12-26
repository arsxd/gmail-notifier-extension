import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../content/gmail-watcher.js',import.meta.url),'utf8');
function setup(accounts) {
  let init, change, time=10000;
  const badges=[], messages=[], observers=[];
  const document={title:'Inbox (3) - Gmail', body:{},head:{}, querySelector:()=>null,querySelectorAll:()=>[]};
  class MutationObserver {
    constructor(callback){ this.callback=callback; observers.push(this); }
    observe(){this.active=true;}
    disconnect(){this.active=false;}
  }
  vm.runInNewContext(source,{
    MutationObserver,document,window:{addEventListener(){}},location:{hash:'#inbox',pathname:'/mail/u/0/'},
    Date:class extends Date {static now(){return time;}},
    navigator:{setAppBadge:async n=>badges.push(n)},
    chrome:{
      runtime:{sendMessage:async msg=>messages.push(msg)},
      storage:{local:{get:(_,fn)=>{init=fn;}},onChanged:{addListener:fn=>{change=fn;}}}
    }
  });
  init({settings:{enabled:true,accounts}});
  time+=6000;
  return {badges,messages,observers,document,change};
}
test('unselected accounts stay idle, pausing disconnects both observers',()=>{
  const {badges,observers,change}=setup([1]);
  assert.ok(observers.every(o=>!o.active));
  assert.deepEqual(badges,[]);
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
