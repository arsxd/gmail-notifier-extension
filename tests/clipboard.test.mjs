import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const script=readFileSync(new URL('../offscreen/offscreen.js',import.meta.url),'utf8');
test('clipboard cleanup only replaces matching plain text',()=>{
  let receive, response, writes=0;
  const events={};
  const clipboardData={
    types:['text/plain'],value:'other',
    getData(){return this.value;},
    setData(type,value){assert.equal(type,'text/plain');this.value=value;writes++;}
  };
  const document={
    body:{appendChild(){}},createElement:()=>({focus(){},remove(){}}),
    addEventListener:(name,fn)=>events[name]=fn,
    removeEventListener:name=>delete events[name],
    execCommand(name){events[name]({preventDefault(){},clipboardData});return true;}
  };
  vm.runInNewContext(script,{chrome:{runtime:{onMessage:{addListener:fn=>receive=fn}}},
    document,clearTimeout(){},setTimeout(){}});
  const clear=()=>receive({type:'CLEAR_MATCHING_CODE',text:'123456'},{},r=>response=r.ok);
  clear();
  assert.equal(response,false);
  clipboardData.value='123456';
  clipboardData.types.push('text/html');
  clear();
  assert.equal(writes,0);
  clipboardData.types.pop();
  clear();
  assert.equal(response,true);
  assert.equal(writes,1);
  assert.equal(clipboardData.value,'');
  assert.deepEqual(events,{});
});
