import test from 'node:test';
import assert from 'node:assert/strict';
import {displaySubject,expiryTime, newestCode, groupMail} from '../lib/inbox.js';
import {extractOtpCode} from '../lib/otp.js';
const now = Date.now();
const a = {id:'one',accountIndex:0,threadId:'abc', title:'Sign-in code',summary:'Your OTP is 001234. Valid for 3 minutes.',issued:new Date(now-120000).toISOString()};
const b = {...a,id:'two',isImportant:true,title:'Receipt',summary:'Order 123456',issued:new Date(now).toISOString()};
test('pin only recent unexpired codes and preserve leading zeroes',()=>{
  assert.equal(expiryTime(a),now+60000);
  assert.equal(newestCode([a,b],now).code,'001234');
  assert.equal(newestCode([a,b],now+61000),null);
  assert.equal(expiryTime(b),null);
  assert.equal(newestCode([{...a,summary:'OTP 123456'}],now+660000),null);
});
test('conversation grouping keeps accounts separate and expands on demand',()=>{
  const emails=[a,b,{...b,accountIndex:1}];
  const rows=groupMail(emails,'all',true,new Set(),newestCode(emails,now));
  assert.equal(rows.length,2);
  assert.equal(rows[0].id,a.id);
  assert.equal(rows[0].threadCount,2);
  assert.equal(groupMail(emails,'all',true,new Set([rows[0].groupKey])).length,3);
  assert.equal(groupMail(emails,'important',true,new Set()).length,2);
  assert.equal(groupMail(emails,'otp',true,new Set()).length,1);
});
test('avoid dates, reference numbers and quoted codes',()=>{
  assert.equal(extractOtpCode('Please verify','Order #456789, invoice 673458'),null);
  assert.equal(extractOtpCode('OTP reminder','12/05/2019'),null);
  assert.equal(extractOtpCode('Re: verification code','No thanks. On Tuesday, Example wrote: OTP 994422'),null);
});

test('popup shows the code once without changing unrelated subjects',()=>{
  assert.equal(displaySubject('Login code: 012345','012345'),'Login code');
  assert.equal(displaySubject('012-345 is your login code','012345'),'Your login code');
  assert.equal(displaySubject('Your code is 012 345','012345'),'Your code');
  assert.equal(displaySubject('A8C53Z','A8C53Z'),'Verification code');
  assert.equal(displaySubject('Order 123456789','123456'),'Order 123456789');
  assert.equal(displaySubject('See what this is','4321'),'See what this is');
  assert.equal(displaySubject('Hello!',null),'Hello!');
});
