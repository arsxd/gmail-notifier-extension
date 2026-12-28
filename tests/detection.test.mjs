import test from 'node:test';
import assert from 'node:assert/strict';
import { detectOtp, classifyEmail } from '../lib/otp.js';
import { copyDeadline, displaySubject, newestCode } from '../lib/inbox.js';

test('explicit codes, surrounding noise, split digits and localized labels',()=>{
  for(const [text,code] of [
    ['Your OTP is 004921','004921'],
    ['Your sign-in code. Order #785122. Code: 345-209','345209'],
    ['Verification code: A3B8Z9','A3B8Z9'],
    ['OTP for payment INR 125000. Enter 943812 to authorize.','943812'],
    ['Your OTP is 12 34 56','123456'],
    ['Your verification code. Your ID is 821334. Enter 9120 to log in.','9120'],
    ['आपका सत्यापन कोड 492106 है','492106'],
    ['സ്ഥിരീകരണ കോഡ്: 004921','004921'],
    ['Código de verificación: 012345','012345'],
    ['Code de vérification : 012345','012345'],
    ['Bestätigungscode: 013345','013345'],
    ['验证码：０１２３４５','012345'],
    ['認証コードは123456','123456'],
    ['001234 is your login code','001234'],
    ['Your OTP is 3401. On Monday, Jane wrote: OTP 2504','3401'],
    ['OTP 002-915. Code: 002915','002915'],
    ['Your OTP is 802411. Valid for 60s','802411'],
    ['Your OTP is 001234. Invoice number 991261','001234']
  ]) assert.deepEqual(detectOtp(text,''),{code,autoCopy:true},text);
  for (const [subject,text,code] of [
    ["Your OTP","OTP to complete your payment securely for your credit card ending with 4242. This is valid for 10 minutes. Remember, never share your OTP\n012873\nAmount\nINR 0.00\nMerchant\nEXAMPLE SHOP","012873"]
  ]) assert.deepEqual(detectOtp(subject,text),{code,autoCopy:true},text);
  assert.ok(!detectOtp("Your OTP","OTP to complete your payment for your credit card ending with 4242. This is valid")?.code);
  assert.equal(displaySubject('Your OTP is 12 34 56','123456'),'Your OTP');
});
test('numbers and ambiguous messages must never auto-copy',()=>{
  for(const text of [
    'Verify your address. Postal code: 682001','Verify your ZIP code 123456',
    'OTP 111111. OTP 222222','Your verification code: 222222 or 123456',
    'OTP 815920. Do not use this code.', 'OTP 815921 superseded',
    'OTP 928103 or 128503. Order 119923. Valid for 5 minutes.',
    'OTP expired: 123456','OTP 123456 has expired','OTP 123456 is invalid',
    'Fwd: verification code 662431', 'Login verification. Order #982344',
    'OTP reminder. Invoice 909187. Date 12/05/2019', 'Login code. INR 500000',
    'OTP for payment. Card ending in 6543', 'Verify your email https://example.invalid/123456',
    'Your verification code ABCDEF','OTP valid for 1234 seconds',
    'OTP. -----Original Message----- OTP is 991827','Verification code: 123456789',
    'Your account number is 777777','Delivery tracking number 689041'
  ]) assert.ok(!detectOtp(text,'')?.autoCopy,text);
  assert.equal(detectOtp('Verify your address','Postal code: 682001'),null);
  assert.equal(detectOtp('Sign-in code','Old code: 111111 expired. Your new code is 222222').code,'222222');
  assert.equal(detectOtp('Verification code: ABCDEF','').code,'ABCDEF');
  assert.equal(newestCode([{title:'OTP 123456 or 654321',issued:new Date().toISOString()}]),null);
});
test('recognize delivery, travel, finance, account changes and overlapping contexts',()=>{
  for(const [kind,subjects] of Object.entries({
    delivery:['Your parcel has arrived','Shipment arriving between 3 and 5','Delivery scheduled','Your parcel is on its way','Delivery attempted','Your package arrives tomorrow',
      'Delivery rescheduled','Parcel in transit','Return pickup confirmed','Order dispatched','Your order was delivered','Your package is out for delivery'],
    travel:['Bus booking confirmed','Train platform change','Your train is delayed','Flight booking confirmed','Flight 6E 1234 cancelled','Online check-in','Boarding gate updated'],
    transaction:['UPI payment failed','IMPS transaction reversed','NEFT transfer successful'],
    security:['Account recovery requested','Unusual activity on your account','Password was changed'],
    default:['Team arriving today','Delivery failed: message bounced','I am on my way','Train a new model']
  })) for (const text of subjects) assert.equal(classifyEmail(text,'').kind,kind,text);
  assert.deepEqual(classifyEmail('Your package was delivered','Payment receipt attached').kinds,['delivery','receipt']);
  assert.deepEqual(classifyEmail('Verification code for delivery: 334455','').kinds,['otp','delivery']);
});
test('copy eligibility respects explicit validity and caps unknown durations',()=>{
  const now=Date.now(),issued=new Date(now-120000).toISOString();
  assert.equal(copyDeadline({issued,title:'OTP 123456 valid for 30s'},now),now-90000);
  assert.equal(copyDeadline({issued,title:'OTP 123456'},now),now+480000);
  assert.equal(copyDeadline({issuedMs:now+100000},now),0);
});

test('the shortcut does not silently fall back to an old code when a new message conflicts',()=>{
  const now=Date.now();
  assert.equal(newestCode([
    {title:'OTP is 111222',issued:new Date(now-60000).toISOString()},
    {title:'OTP 111222 or OTP 999000',issued:new Date(now).toISOString()}
  ],now),null);
});

test('card transaction OTP stays distinct from the amount, suffix and support numbers',()=>{
  const title='OTP for transaction';
  const prefix='Dear Cardholder, The One Time Password (OTP) for your transaction at Example Online Store of INR 1234.50 with your SBI Credit Card ending 4242 is ';
  const footer='. This OTP is valid for 10 minutes or 1 successful attempt, whichever is earlier. Please contact the SBI Card helpline at 38 03 03 03 or 1860 123 1234/1800 123 1234. For other cards call 18001234567.';
  for(const text of [prefix+'012345',prefix+'012345'+footer]){
    assert.deepEqual(detectOtp(title,text),{code:'012345',autoCopy:true});
  }
  assert.equal(detectOtp(title,prefix)?.code ?? null,null);
  for(const text of [prefix+'0123',prefix+'012345 or 987654',prefix+'012345 expired', 'OTP assistance hotline is 555555.']){
    assert.ok(!detectOtp(title,text)?.autoCopy,text);
  }
});

test('login and verification templates with punctuation, padding and separated labels',()=>{
  for(const [subject,body] of [
    ['OTP for transaction','Your One Time Password(OTP) is : 013579 Your OTP will expire in 10 min.'],
    ['One Time Password (OTP) 013579 for login','Do not share this password.'],
    ['Email verification code','Enter the verification code {013579} for signup.'],
    ['Your one time password','Your one time password 013579'],
    ['013579 is your secure login code','Welcome back.'],
    ['013579 - Your Example login code','Enter this code to continue.'],
    ['Login OTP',"Hey there 013579 here's the code to login to Example!"],
    ['Your sign-in code','Enter this code to sign in '+ '\u034f '.repeat(60)+'013579'],
    ['One Time Password (OTP) for login','Your One Time Password (OTP) for login on Example is 013579.'],
    ['Account verification code','Use the verification code below to continue with your account request. 013579 This code will expire in 10 minutes.'],
    ['Your OTP to login','Please enter the below mentioned OTP for logging in to your account. 013579 This OTP is valid for 5 minutes.']
  ]){
    assert.deepEqual(detectOtp(subject,body),{code:'013579',autoCopy:true},subject);
    assert.ok(!detectOtp(subject,body+' Another OTP is 246810.')?.autoCopy,subject);
  }
  for(const body of ['Enter this code to sign in','Use the verification code below. 013579 is your order number.', 'Your One Time Password (OTP) for payment on card ending with 4242.']){
    assert.ok(!detectOtp('Login OTP',body)?.autoCopy,body);
  }
});
