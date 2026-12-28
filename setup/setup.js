import { DEFAULT_SETTINGS, connectionMessage } from '../lib/settings.js';

const get = id => document.getElementById(id);
const canCopy = Boolean(chrome.offscreen?.createDocument && chrome.runtime.getContexts);
const mail = get('mail-status');
const test = get('test');
const result = get('test-status');
const controls = ['notify','sound','badge','digits','auto-copy','app-count'];
let settings = DEFAULT_SETTINGS;
let ready = false;
let saving = false;
let sending = false;
let pinned;
let level;
let scanGeneration = 0;
let loadGeneration = 0;
let returning = '';

// Remember the current screen only for this tab.
function remember(key, value) {
  try {
    if (value !== undefined) sessionStorage.setItem(key, value);
    return sessionStorage.getItem(key);
  } catch { return null; }
}
// Only registered unpacked builds offer this step pending Store OAuth approval.
const offerActions = ['cpmhneeccladachllcbpboeljjeljnhh','mmmolomldacmhaggpjdoogcgnapejchh'].includes(chrome.runtime.id);
let actionEmail = '';
let inboxEmails = [];
let pushEmail = '';
let actionsOffered = remember('actions-offered') === 'yes';
let stage = remember('stage') || 'steps';
if (stage === 'actions' && !offerActions) stage = 'choices';
let attempt = stage === 'alerts' ? remember('setup-test') : '';
let outcome = remember('alert-outcome') || '';
let finishing = false;
const platform = (globalThis.navigator?.userAgentData?.platform || globalThis.navigator?.platform || '').toLowerCase();
get('diagnosis').textContent = platform.includes('mac')
  ? 'Open System Settings → Notifications → Google Chrome. Allow notifications and choose Banners or Alerts.'
  : platform.includes('win') ? 'Open Settings → System → Notifications. Turn on notifications for Chrome and allow banners.'
  : platform.includes('linux') ? 'Open your desktop’s notification settings. Allow pop-ups for your browser.'
  : 'Allow your browser to show banners in your computer’s notification settings.';

function move(next) {
  stage = next;
  remember('stage', stage);
  render();
  get({steps:'welcome',choices:'personalize',actions:'actions-heading',pin:'pin-heading',alerts:'alert-heading',finish:'done'}[stage]).focus();
}

function showPin(info) {
  if (typeof info?.isOnToolbar !== 'boolean') return;
  pinned = info.isOnToolbar;
  if (ready) render();
}
function readPin() {
  return chrome.action?.getUserSettings?.().then(showPin).catch(() => {});
}
readPin();
chrome.action?.onUserSettingsChanged?.addListener(showPin);
window.addEventListener?.('focus', () => {
  if (stage === 'pin' || stage === 'finish') readPin();
  if (stage === 'finish') checkPermission();
});

function preview() {
  const badge = get('badge-preview');
  badge.hidden = settings.badgeStyle === 'none';
  badge.textContent = settings.badgeStyle === 'count' ? '3' : '';
  const hide = settings.senderOnlyBanner || !settings.showOtpInBanner;
  get('preview-title').textContent = settings.senderOnlyBanner ? 'New mail' : 'Your sign-in code';
  get('preview-code').textContent = hide ? 'Digits hidden' : '083 416';
  const automatic = settings.autoCopyOtp && canCopy;
  get('preview').dataset.copy = automatic ? 'auto' : 'manual';
  get('preview-action').textContent = automatic ? '✓ Copied automatically · Open email' : 'Copy code · Open email';
  get('preview-caption').textContent = ready && (stage === 'pin' || stage === 'finish')
    ? (pinned ? 'Your inbox is one click away.' : stage === 'pin' ? 'After pinning, the envelope appears beside the address bar.' : 'Open Heads Up from Chrome’s Extensions menu.')
    : ready && stage === 'choices' ? [get('notify'),get('sound')].map(el=>el.selectedOptions?.[0]?.textContent || el.value).join(' · ')
    : 'Find new mail and sign-in codes without switching tabs.';
}

function render() {
  const page = ready ? stage : 'steps';
  for (const id of ['steps','choices','actions','pin','alerts','finish']) get(id).hidden = id !== page;
  const showToolbar = page === 'pin' || page === 'finish';
  get('preview').hidden = showToolbar;
  get('pin-demo').dataset.pinned = String(Boolean(pinned));
  get('pin-feedback').textContent = pinned ? '✓ Pinned. Click the blue envelope to open your inbox.' : '';
  get('pin-next').textContent = pinned === false ? 'Continue without pinning' : 'Continue';
  get('pin-status').hidden = page !== 'finish';
  get('pin-status').textContent = pinned ? '✓ Pinned to Chrome' : 'You can pin Heads Up later from Chrome’s Extensions menu.';
  const blocked = level === 'denied';
  get('done').textContent = blocked ? 'Desktop alerts are blocked' : 'You’re all set';
  get('finish-note').textContent = blocked ? 'Your inbox still works. Allow notifications for Chrome, then send a test.' : 'Keep Chrome running. You can close Gmail and still get alerts.';
  get('preview').dataset.stage = page;
  get('pin-demo').hidden = !showToolbar;
  get('customize').hidden = !ready;
  get('demo').hidden = page === 'alerts' || page === 'actions';
  get('actions-art').hidden = page !== 'actions';
  get('actions-account').textContent = inboxEmails.length === 1 ? 'Choose ' + inboxEmails[0] + ' when Google asks.' : 'Choose an inbox you added to Heads Up.';
  const matches = inboxEmails.some(email=>email.toLowerCase() === actionEmail.toLowerCase());
  get('actions-summary').hidden = !actionEmail;
  get('actions-summary').textContent = matches ? '✓ Gmail Actions · ' + actionEmail : 'Gmail Actions uses ' + actionEmail + '. Add this inbox to use it here.';
  get('push-offer').hidden = !actionEmail || !matches || pushEmail.toLowerCase() === actionEmail.toLowerCase();
  get('alert-art').hidden = page !== 'alerts';
  get('seen').hidden = sending || !attempt;
  get('alert-heading').textContent = blocked ? 'Desktop alerts are blocked' : sending || !attempt ? 'Check your notifications' : 'Did you see the notification?';
  get('alert-summary').textContent = blocked ? '' : outcome === 'seen' ? '✓ Desktop alert confirmed' : 'Desktop alerts haven’t been checked.';
  get('welcome').textContent = !ready ? 'Find your inbox' : 'Your inbox is ready';
  get('permission').textContent = !ready ? 'Sign in to Gmail in this Chrome profile to get started.'
    : 'Get new mail alerts and copy sign-in codes without leaving your tab.';
  if (!ready && !settings.enabled) get('permission').textContent = 'Resume checking to see your inbox.';
  get('copy-summary').textContent = settings.autoCopyOtp && canCopy ? '✓ Auto-copy on' : 'Copy codes manually';
  test.textContent = sending ? 'Sending…' : attempt ? 'Send again' : 'Try again';
  for (const id of [...controls,'test','continue','resume','check','add','scan','customize']) get(id).disabled = saving || sending;
  if (!canCopy) {
    get('auto-copy').disabled = true;
    get('copy-note').textContent = 'Auto-copy is unavailable here. Click a code in the popup to copy it.';
  }
  get('digits').disabled = saving || settings.senderOnlyBanner;
  get('privacy-note').hidden = !settings.senderOnlyBanner;
  preview();
}

async function load() {
  const generation = ++loadGeneration;
  const state = await chrome.storage.local.get(['settings','accountStates','pushConfig']);
  if (generation !== loadGeneration) return;
  settings = {...DEFAULT_SETTINGS,...state.settings};
  const accounts = settings.accounts;
  const states = accounts.map(i => state.accountStates?.[i]);
  const healthy = states.filter(s => s?.status === 'ok');
  inboxEmails = healthy.map(s => s.accountLabel).filter(Boolean);
  pushEmail = state.pushConfig?.enabled ? state.pushConfig.email || '' : '';
  const labels = inboxEmails.join(', ') || 'Gmail';
  ready = Boolean(settings.enabled && healthy.length && healthy.length === accounts.length);
  mail.dataset.ready = String(ready);
  get('mail-label').textContent = ready ? 'Inbox ready' : 'Your inbox';
  mail.textContent = !settings.enabled ? 'Checking is paused.' : ready ? labels
    : healthy.length ? healthy.length + ' of ' + accounts.length + ' inboxes ready. Sign in again or remove unavailable accounts under Manage.'
    : states.some(s => s?.status === 'signed_out') ? 'Sign in to Gmail, then return to this tab.'
    : 'Open Gmail, then come back and choose Check again.';
  get('ready-summary').textContent = '✓ ' + labels;
  get('open-mail').hidden = get('check').hidden = ready || !settings.enabled;
  get('resume').hidden = settings.enabled;
  if (!saving) {
    get('notify').value = settings.codesOnly ? settings.feedFilter === 'all' ? 'codes' : 'custom' : settings.feedFilter;
    get('sound').value = settings.soundMode;
    get('badge').value = settings.badgeStyle;
    get('digits').checked = !settings.senderOnlyBanner && settings.showOtpInBanner;
    get('app-count').checked = settings.pwaBadge;
    get('auto-copy').checked = canCopy && settings.autoCopyOtp;
  }
  render();
}

function failedLoad() {
  ready = false;
  render();
  mail.dataset.ready = 'false';
  get('open-mail').hidden = get('check').hidden = false;
  mail.textContent = 'Could not check Gmail. Check your connection and try again.';
}

async function save(patch) {
  if (saving) return false;
  saving = true;
  render();
  get('save-status').textContent = 'Saving…';
  let ok = false;
  try {
    const response = await chrome.runtime.sendMessage({type:'UPDATE_SETTINGS',settings:patch});
    ok = Boolean(response?.ok);
  } catch { /* Show an inline error below. */ }
  saving = false;
  await load().catch(() => { ok = false; failedLoad(); });
  get('save-status').dataset.error = String(!ok);
  get('save-status').textContent = ok ? '' : 'Could not save. Please try again.';
  return ok;
}
get('notify').addEventListener('change', () => {
  const value = get('notify').value;
  return save({codesOnly:value === 'codes',feedFilter:value === 'codes' ? 'all' : value});
});
for (const [id,key] of Object.entries({sound:'soundMode',badge:'badgeStyle',digits:'showOtpInBanner','auto-copy':'autoCopyOtp','app-count':'pwaBadge'})) {
  get(id).addEventListener('change', () => save({[key]:['sound','badge'].includes(id) ? get(id).value : get(id).checked}));
}
get('resume').addEventListener('click', () => save({enabled:true}));

function picker(open) {
  get('picker').hidden = !open;
  get('add').setAttribute('aria-expanded',String(open));
  get('add').textContent = open ? 'Close account list' : '＋ Add another account';
  if (!open) ++scanGeneration;
}
async function scan() {
  const generation = ++scanGeneration;
  picker(true);
  const status = get('scan-status');
  const list = get('available');
  list.replaceChildren();
  status.textContent = 'Looking for other Gmail accounts in this Chrome profile…';
  get('scan').disabled = true;
  try {
    const res = await chrome.runtime.sendMessage({type:'DISCOVER_GMAIL_ACCOUNTS'});
    if (generation !== scanGeneration) return;
    if (!res?.ok) throw Error();
    const available = res.available.filter(a => !settings.accounts.includes(a.accountIndex));
    status.textContent = available.length ? 'Choose an inbox to add.' : 'No other inboxes found. Sign in below, then return here.';
    for (const acc of available) {
      const button = document.createElement('button');
      button.textContent = 'Add ' + (acc.accountLabel || 'account ' + (acc.accountIndex+1));
      button.addEventListener('click',async()=>{
        if (saving || generation !== scanGeneration) return;
        const accounts = [...new Set([...settings.accounts,acc.accountIndex])];
        if (await save({accounts})) picker(false);
      });
      list.appendChild(button);
    }
  } catch {
    if (generation === scanGeneration) status.textContent = 'Could not check accounts. Try again.';
  } finally {
    if (generation === scanGeneration) get('scan').disabled = false;
  }
}
get('add').addEventListener('click', () => get('picker').hidden ? scan() : picker(false));
get('scan').addEventListener('click',scan);
get('sign-in').addEventListener('click',()=> { returning = 'scan'; });
get('open-mail').addEventListener('click',()=> { returning = 'check'; });
document.addEventListener?.('visibilitychange',()=>{
  if (document.hidden || !returning) return;
  const button = get(returning);
  returning = '';
  if (!button.disabled && !button.hidden && (button !== get('scan') || !get('picker').hidden)) button.click();
});
get('check').addEventListener('click',async()=>{
  returning = '';
  get('check').disabled = true;
  mail.textContent = 'Checking your inbox…';
  try {
    const response = await chrome.runtime.sendMessage({type:'CHECK_NOW'});
    if (!response?.ok) throw Error();
    await load();
  } catch { failedLoad(); }
  finally { get('check').disabled = false; }
});

function openPreferences() {
  get('help').open = false;
  result.textContent = '';
  move('choices');
}
chrome.storage.onChanged.addListener((changes,area)=>{
  if (area === 'local' && (changes.settings || changes.accountStates || changes.pushConfig)) load().catch(failedLoad);
});
function clearAttempt() {
  const old = attempt;
  attempt = '';
  remember('setup-test','');
  if (old) chrome.notifications.clear?.(old).catch(()=>{});
}

async function sendTest() {
  if (stage !== 'alerts' || !ready || sending || finishing) return;
  clearAttempt();
  sending = true;
  result.textContent = 'Sending a test notification…';
  render();
  let id;
  try {
    level = await chrome.notifications.getPermissionLevel();
    if (stage !== 'alerts' || finishing || !ready) return;
    if (level !== 'granted') {
      result.textContent = 'Chrome has blocked notifications. Allow them, then try again.';
      get('help').open = true;
      return;
    }
    id = 'setup-test-' + crypto.randomUUID();
    attempt = id;
    const response = await chrome.runtime.sendMessage({type:'TEST_NOTIFICATION',setupId:id});
    if (attempt !== id) {
      chrome.notifications.clear?.(id).catch(()=>{});
      return;
    }
    if (!response?.ok) throw Error();
    remember('setup-test',id);
    result.textContent = 'Look for “Heads Up for Gmail test” on your desktop. Click the notification or confirm below.';
    get('help').open = false;
  } catch {
    if (stage !== 'alerts' || finishing) return;
    clearAttempt();
    result.textContent = 'Could not send the test. Check notification settings and try again.';
    get('help').open = true;
  } finally {
    sending = false;
    render();
  }
}
async function finishSetup(status) {
  if (finishing) return;
  finishing = true;
  clearAttempt();
  outcome = status;
  remember('alert-outcome',status);
  try {
    await chrome.storage.local.set({setupPending:false});
    move('finish');
    checkPermission();
  } finally { finishing = false; }
}
function checkAlerts() {
  if (stage === 'alerts') return;
  if (outcome) return finishSetup(outcome);
  move('alerts');
  return sendTest();
}
chrome.notifications.onClicked?.addListener(id=>{
  if (stage === 'alerts' && ready && attempt && id === attempt) return finishSetup('seen');
});
test.addEventListener('click',sendTest);
get('seen').addEventListener('click',()=>{ if (attempt && !sending) return finishSetup('seen'); });
get('skip-alert').addEventListener('click',()=>finishSetup('skipped'));
get('customize').addEventListener('click',openPreferences);
async function nextAfterActions() {
  await readPin();
  if (!ready) return;
  if (pinned || remember('pin-offered') === 'yes') return checkAlerts();
  move('pin');
}
async function offerConnection() {
  if (!offerActions || actionsOffered) return nextAfterActions();
  const status = await chrome.runtime.sendMessage({type:'GET_GMAIL_API_STATUS'}).catch(()=>null);
  if (!ready || !['choices','actions'].includes(stage)) return;
  if (status?.connected) actionEmail = status.connectedEmail || '';
  if (!status?.ok || !status.configured || status.support?.oauth === false || status.connected) {
    return nextAfterActions();
  }
  move('actions');
}
get('continue').addEventListener('click',async()=>{
  if (stage !== 'choices' || get('continue').disabled) return;
  get('continue').disabled = true;
  try { await offerConnection(); }
  finally { get('continue').disabled = saving; }
});
function leaveActions() {
  actionsOffered = true;
  remember('actions-offered','yes');
  return nextAfterActions();
}
get('later').addEventListener('click',leaveActions);
get('connect').addEventListener('click',async()=>{
  const button = get('connect');
  if (!offerActions || !ready || stage !== 'actions' || button.disabled) return;
  button.disabled = get('later').disabled = true;
  button.textContent = 'Connecting…';
  get('actions-error').textContent = '';
  try {
    const response = await chrome.runtime.sendMessage({type:'CONNECT_GMAIL_API'}).catch(()=>null);
    if (!response?.ok || !response.connected || !response.connectedEmail) {
      get('actions-error').textContent = connectionMessage(response?.error);
      return;
    }
    actionEmail = response.connectedEmail;
    await leaveActions();
  } finally {
    button.disabled = get('later').disabled = false;
    button.textContent = 'Connect Gmail';
  }
});
get('pin-next').addEventListener('click',()=>{
  remember('pin-offered','yes');
  return checkAlerts();
});
get('restart').addEventListener('click',openPreferences);
get('more-account').addEventListener('click',()=>{ move('steps'); scan(); });
for (const id of ['skip','close']) get(id).addEventListener('click',()=>window.close());
chrome.commands?.getAll().then(commands=>{
  get('keys').textContent = commands.filter(c=>c.shortcut).map(c=>
    (c.name === '_execute_action' ? 'Open inbox' : 'Copy recent code') + ' · ' + c.shortcut).join(' / ');
});
async function checkPermission() {
  try {
    level = await chrome.notifications.getPermissionLevel();
    render();
  } catch { /* The optional test can retry the permission check. */ }
}
if (stage === 'finish') checkPermission();
if (stage === 'alerts') {
  result.textContent = attempt ? 'Look for “Heads Up for Gmail test” on your desktop. Click the notification or confirm below.' : 'Try again to send a desktop notification.';
  checkPermission();
}
load().catch(failedLoad);
