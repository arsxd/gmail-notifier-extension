import test from 'node:test';
import assert from 'node:assert/strict';
import { pollPeriod, renewalTime } from '../lib/push-health.js';

const now = Date.now();
const day = 86_400_000;
const settings = { accounts: [0], pollIntervalMinutes: 1 };
const states = {0:{status:'ok',accountLabel:'test@example.invalid'},1:{status:'ok',accountLabel:'other@example.invalid'}};
const config = { email:'test@example.invalid', enabled: true, watchStartedAt: now, expiresAt: now + 7 * day };
test('only a confirmed, current watch can reduce polling', () => {
  assert.equal(pollPeriod(settings, config, now, states), 10);
  assert.equal(pollPeriod({...settings,accounts:[1]},config,now,states),1);
  assert.equal(pollPeriod(settings,config,now),1);
  assert.equal(pollPeriod(settings, config, now-1, states), 1);
  assert.equal(pollPeriod(settings, config), 1);
  assert.equal(pollPeriod(settings, { enabled:true }, now, states), 1);
  assert.equal(pollPeriod(settings, {...config, expiresAt: now-1}, now, states), 1);
  assert.equal(pollPeriod(settings, {...config, lastError:'failed'}, now, states), 1);
  assert.equal(pollPeriod({...settings,accounts:[0,1]}, config, now, states), 1);
});
test('renew daily or sooner for short watches', () => {
  assert.equal(renewalTime(String(config.expiresAt), now), now + day);
  assert.equal(renewalTime(now + 600_000, now), now + 300_000);
  assert.throws(() => renewalTime(undefined, now));
});
