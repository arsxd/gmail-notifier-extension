import test from 'node:test';
import assert from 'node:assert/strict';
import {relayOrigin} from '../lib/relay-url.js';

test('only HTTPS Worker origins with valid hostname labels are allowed',()=>{
  assert.equal(relayOrigin('https://A-b.user.workers.dev/'),'https://a-b.user.workers.dev');
  for(const host of ['..workers.dev','-start.workers.dev','end-.workers.dev','foo..workers.dev',
    'u@foo.workers.dev','a.workers.dev:443','a.workers.dev/?','a.workers.dev/x/..','a.workers.dev#x',
    'a.workers.dev.bad','a.workers.dev//']) assert.equal(relayOrigin('https://'+host),null,host);
});
