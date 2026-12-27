import { ALERT_PRESETS, selectedPreset } from '../lib/settings.js';

const get = id => document.getElementById(id);
const preset = get('preset');
const descriptions = {
  balanced: 'A soft chime for new mail. Alerts show code digits.',
  private: 'Sender-only banners, soft chime and masked codes in the popup.',
  quiet: 'All unread inbox mail with silent banners and hidden banner codes.',
  codes: 'Only detected codes trigger alerts. Digits stay hidden in alerts.',
  custom: 'Your existing settings are active. Leave this unchanged to keep them.'
};
let saving = false;
let sending = false;
let permissionGranted = false;
// Keep progress across reloads of this tab only. A new setup session starts fresh.
function progress(value) {
  try {
    if (value !== undefined) sessionStorage.setItem('alert-test', value);
    return sessionStorage.getItem('alert-test');
  } catch { return null; }
}
let confirmed = progress() === 'confirmed';
const autoCopy = get('auto-copy');
const canCopy = Boolean(chrome.offscreen?.createDocument && chrome.runtime.getContexts);
if (!canCopy) get('copy-note').textContent = 'Auto-copy is unavailable in this browser. Click the code in the popup to copy it.';
function showPin({isOnToolbar}) {
  get('pin-status').textContent = isOnToolbar
    ? 'Your envelope is pinned. You can open it from any tab.'
    : 'Click the puzzle piece at the top right, then the pin beside Heads Up for Gmail.';
}
chrome.action?.getUserSettings?.().then(showPin).catch(() => {});
chrome.action?.onUserSettingsChanged?.addListener(showPin);

function finishIfReady() {
  if (!confirmed || mail.dataset.ready !== 'true' || saving || get('steps').hidden) return;
  get('steps').hidden = true;
  get('finish').hidden = false;
  get('done').focus();
}
const mail = document.getElementById('mail-status');
const check = document.getElementById('check');
const test = document.getElementById('test');
const result = document.getElementById('test-status');
const help = document.getElementById('help');

function displayStep(ready) {
  get('mail-label').textContent = ready ? 'Inbox ready' : 'Your inbox';
  get('choices').hidden = get('trial').hidden = !ready;
  get('welcome').textContent = ready ? 'Try your first alert' : 'Find your inbox';
  get('permission').textContent = !ready ? 'Use the Gmail account you want alerts for in this Chrome profile.'
    : permissionGranted ? 'Send a sample code to your desktop. No email is sent.'
    : 'Chrome notifications may be blocked. Check your permissions before testing.';
}

function syncButtons() {
  test.disabled = saving || sending;
  test.textContent = sending ? 'Sending…' : get('confirm').hidden ? 'Send test notification' : 'Send again';
  get('confirm').disabled = saving || sending;
}

if (progress() === 'sent') {
  get('confirm').hidden = false;
  result.textContent = 'Did you see the Heads Up test alert? If you missed it, send another.';
} else if (confirmed) result.textContent = 'Banner confirmed. Complete the Gmail check to finish.';

syncButtons();
async function showMailbox() {
  const { settings, accountStates = {} } = await chrome.storage.local.get(['settings', 'accountStates']);
  if (!saving) {
    autoCopy.checked = canCopy && Boolean(settings?.autoCopyOtp);
    autoCopy.disabled = !canCopy;
    preset.value = selectedPreset(settings);
    get('preset-status').textContent = descriptions[preset.value];
    preset.disabled = false;
  }
  const accounts = settings?.accounts || [0];
  const states = accounts.map(index => accountStates[index]);
  const ready = states.filter(state => state?.status === 'ok').length;
  mail.dataset.ready = String(accounts.length > 0 && ready === accounts.length && settings?.enabled !== false);
  displayStep(mail.dataset.ready === 'true');
  get('open-mail').hidden = mail.dataset.ready === 'true' || settings?.enabled === false;
  check.hidden = mail.dataset.ready === 'true';
  get('ready-summary').textContent = states.map(s=>s?.accountLabel).filter(Boolean).join(', ') +
    (settings?.autoCopyOtp ? ' · Auto-copy on' : ' · Copy codes manually');
  if (mail.dataset.ready !== 'true') {
    get('finish').hidden = true;
    get('steps').hidden = false;
  }
  if (settings?.enabled === false) {
    mail.textContent = 'Checking is paused. Open Heads Up for Gmail and choose Resume.';
  } else if (!accounts.length) {
    mail.textContent = 'Choose Change to add an inbox.';
  } else if (ready === accounts.length) {
    const address = states.length === 1 && states[0]?.accountLabel;
    mail.textContent = address || states.map(s => s.accountLabel).filter(Boolean).join(', ') || 'Gmail is signed in.';
    finishIfReady();
  } else if (ready) {
    mail.textContent = ready + ' of ' + accounts.length + ' accounts ready. Review the others in Settings → Accounts.';
  } else if (states.some(state => state?.status === 'signed_out')) {
    mail.textContent = 'Sign in to Gmail in this Chrome profile, then return here and choose Check again.';
  } else {
    mail.textContent = 'Open Gmail in this profile and choose Check again to confirm access.';
  }
}

function unavailable() {
  mail.dataset.ready = 'false';
  displayStep(false);
  get('finish').hidden = true;
  get('steps').hidden = false;
  check.hidden = get('open-mail').hidden = false;
  mail.textContent = 'Could not check Gmail. Check your connection and try again.';
}

// Reuse the installation check. Only request another check on an explicit click.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.settings || changes.accountStates)) showMailbox().catch(unavailable);
});
showMailbox().catch(unavailable);
let openedGmail = false;
get('open-mail').addEventListener('click', () => { openedGmail = true; });
document.addEventListener?.('visibilitychange', () => {
  if (document.hidden || !openedGmail) return;
  openedGmail = false;
  if (!check.disabled && !check.hidden) check.click();
});
check.addEventListener('click', async () => {
  openedGmail = false;
  check.disabled = true;
  mail.dataset.ready = 'false';
  mail.textContent = 'Checking your inbox…';
  try {
    const response = await chrome.runtime.sendMessage({ type: 'CHECK_NOW' });
    if (response?.ok) await showMailbox();
    else unavailable();
  } catch {
    unavailable();
  } finally {
    check.disabled = false;
  }
});

test.addEventListener('click', async () => {
  confirmed = false;
  progress('');
  get('confirm').hidden = true;
  sending = true;
  syncButtons();
  result.textContent = 'Sending a sample alert…';
  help.hidden = true;
  try {
    permissionGranted = await chrome.notifications.getPermissionLevel() === 'granted';
    displayStep(mail.dataset.ready === 'true');
    if (!permissionGranted) {
      result.textContent = 'Chrome has blocked notifications. Allow them, then try again.';
      return;
    }
    const response = await chrome.runtime.sendMessage({ type: 'TEST_NOTIFICATION', sample: true });
    if (response?.ok) progress('sent');
    get('confirm').hidden = !response?.ok;
    result.textContent = response?.ok
      ? 'Look for “Heads Up for Gmail test” on your desktop or in Notification Center.'
      : 'Chrome could not send the test. Check notification settings and try again.';
  } catch {
    result.textContent = 'Could not send the test. Refresh this page and try again.';
  } finally {
    sending = false;
    help.hidden = false;
    syncButtons();
    if (!get('confirm').hidden) get('confirm').focus();
  }
});

chrome.notifications.getPermissionLevel().then(level => {
  permissionGranted = level === 'granted';
  displayStep(mail.dataset.ready === 'true');
  help.hidden = permissionGranted && get('confirm').hidden;
}).catch(() => { get('permission').textContent = 'Try a local alert to check permission.'; });

preset.addEventListener('change', () => save(ALERT_PRESETS[preset.value]));
autoCopy.addEventListener('change', () => save({autoCopyOtp:autoCopy.checked}));
async function save(patch) {
  if (!patch) return;
  saving = true;
  syncButtons();
  autoCopy.disabled = true;
  preset.disabled = true;
  get('save-status').textContent = 'Saving…';
  let failed = false;
  try {
    const response = await chrome.runtime.sendMessage({type:'UPDATE_SETTINGS', settings:patch});
    failed = !response?.ok;
  } catch {
    failed = true;
  } finally {
    saving = false;
    await showMailbox().catch(() => { failed = true; unavailable(); });
    syncButtons();
    preset.disabled = false;
    get('save-status').dataset.error = String(failed);
    get('save-status').textContent = failed ? 'Could not save. Check your settings and try again.' : '';
    finishIfReady();
  }
}

get('restart').addEventListener('click', () => {
  confirmed = false;
  progress('');
  get('finish').hidden = get('confirm').hidden = true;
  get('steps').hidden = false;
  result.textContent = '';
  help.hidden = permissionGranted;
  syncButtons();
  preset.focus();
});
get('sample').addEventListener('click', () => {
  get('practice-code').value = '083416';
  get('practice-result').textContent = 'Sample pasted here. Your clipboard is unchanged.';
});
get('confirm').addEventListener('click', () => {
  confirmed = true;
  progress('confirmed');
  result.textContent = 'Banner confirmed. Complete the Gmail check to finish.';
  get('confirm').hidden = true;
  finishIfReady();
});
get('close').addEventListener('click', () => window.close());
chrome.commands?.getAll().then(commands => {
  const keys = commands.filter(c => c.shortcut).map(c =>
    (c.name === '_execute_action' ? 'Open inbox' : 'Copy recent code') + ' · ' + c.shortcut);
  get('keys').textContent = keys.join('  /  ') || 'Assign shortcuts at chrome://extensions/shortcuts.';
});
