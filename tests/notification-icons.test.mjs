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

test('common alert wording and similar personal messages',()=>{
  for (const [subject,kind] of [
    ['Your parcel has been delivered','delivery'],
    ['Your package has been delivered','delivery'],
    ['Your shipment arrives today','delivery'],
    ['Team arriving today','default'],
    ['Your flight to Kochi is confirmed','travel'],
    ['Your hotel reservation is confirmed','travel'],
    ['Your flight is confirmed','travel'],
    ['Invitation: Friday review','calendar'],
    ['Friday review','default'],
    ['New sign-in on your account','security'],
    ['Your sign-in code for flight booking is 083416','otp']
  ]) assert.equal(classifyEmail(subject,'').kind,kind,subject);
});

test('the first alert says Copied only on success and keeps manual fallback on failure',async()=>{
  const {buildEmailNotificationOptions}=await import('../lib/notification.js');
  const entry={authorName:'Northwind',title:'Your sign-in code',summary:'Your OTP is 083416.'};
  const show=copiedOk=>buildEmailNotificationOptions(entry,'',false,{copiedOk,showOtpInBanner:true});
  assert.equal(show(true).title,'083416 · Northwind');
  assert.equal(show(true).message,'Your sign-in code · Copied ✓');
  assert.deepEqual(show(true).buttons,[{title:'Open'}]);
  assert.equal(show(false).message,'Your sign-in code');
  assert.equal(show(false).buttons[0].title,'Copy 083416');
});
