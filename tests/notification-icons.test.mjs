import test from 'node:test';
import assert from 'node:assert/strict';
import { createSmartBadgeUrl } from '../lib/avatar.js';
import { classifyEmail } from '../lib/otp.js';

test('recognized alerts draw a symbol over the background, including travel and billing mail', async t => {
  const samples = {
    travel: 'Flight confirmation', security: 'New sign-in on your account',
    calendar: 'Calendar invite: Design review', delivery: 'Your package is out for delivery',
    receipt: 'Payment receipt', refund: 'Refund processed', renewal: 'Subscription renewed',
    statement: 'Your bank statement', transaction: 'Your card was debited by INR 500'
  };
  const previous = {OffscreenCanvas: globalThis.OffscreenCanvas, Path2D: globalThis.Path2D};
  t.after(() => {
    for (const [key,value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  });
  let strokes;
  globalThis.Path2D = class { constructor(path){ this.path=path; } };
  globalThis.OffscreenCanvas = class {
    getContext(){
      return new Proxy({stroke(path){ strokes.push(path?.path || 'canvas'); }}, {
        get(target,key){return target[key] ?? (()=>{});}
      });
    }
    async convertToBlob(){return new Blob(['test']);}
  };
  for(const [kind,subject] of Object.entries(samples)){
    assert.equal(classifyEmail(subject,'').kind,kind,subject);
    strokes=[];
    assert.ok(await createSmartBadgeUrl(kind),kind);
    assert.ok(strokes.length,kind);
  }
  assert.equal(await createSmartBadgeUrl('unknown'),null);
});
