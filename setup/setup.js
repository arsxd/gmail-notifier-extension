import { ALERT_PRESETS, selectedPreset } from '../lib/settings.js';

const get = id => document.getElementById(id);
const preset = get('preset');
const descriptions = {
  balanced: 'A soft chime for new mail. Codes appear in alerts so you can type them.',
  private: 'Sender-only banners, soft chime and masked codes in the popup.',
  quiet: 'All unread inbox mail with silent banners and hidden banner codes.',
  codes: 'Only detected codes trigger alerts. Digits stay hidden in alerts.',
  custom: 'Your existing settings are active. Leave this unchanged to keep them.'
};
let saving = false;
let confirmed = false;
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

async function showMailbox() {
  const { settings, accountStates = {} } = await chrome.storage.local.get(['settings', 'accountStates']);
  if (!saving) {
    preset.value = selectedPreset(settings);
    get('preset-status').textContent = descriptions[preset.value];
    preset.disabled = false;
  }
  const accounts = settings?.accounts || [0];
  const states = accounts.map(index => accountStates[index]);
  const ready = states.filter(state => state?.status === 'ok').length;
  mail.dataset.ready = String(ready === accounts.length && settings?.enabled !== false);
  if (settings?.enabled === false) {
    mail.textContent = 'Checking is paused. Open Heads Up for Gmail and choose Resume.';
  } else if (ready === accounts.length) {
    const address = states.length === 1 && states[0]?.accountLabel;
    mail.textContent = 'Gmail is ready.' + (address ? ' ' + address : '');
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
  mail.textContent = 'Could not check Gmail. Check your connection and try again.';
}

// Reuse the installation check. Only request another check on an explicit click.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.settings || changes.accountStates)) showMailbox().catch(unavailable);
});
showMailbox().catch(unavailable);
check.addEventListener('click', async () => {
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
  get('confirm').hidden = true;
  test.disabled = true;
  help.hidden = false;
  try {
    if (await chrome.notifications.getPermissionLevel() !== 'granted') {
      result.textContent = 'Chrome has blocked notifications. Allow them, then try again.';
      return;
    }
    const response = await chrome.runtime.sendMessage({ type: 'TEST_NOTIFICATION', sample: true });
    get('confirm').hidden = !response?.ok;
    result.textContent = response?.ok
      ? 'Look for “Heads Up for Gmail test” on your desktop or in Notification Center.'
      : 'Chrome could not send the test. Check notification settings and try again.';
  } catch {
    result.textContent = 'Could not send the test. Refresh this page and try again.';
  } finally {
    test.disabled = false;
  }
});

chrome.notifications.getPermissionLevel().then(level => {
  get('permission').textContent = level === 'granted'
    ? 'Chrome allows alerts. Send a fictional code to your desktop. No email is sent.'
    : 'Chrome has blocked notifications. Check notification permissions.';
  help.hidden = level === 'granted';
}).catch(() => { get('permission').textContent = 'Try a local alert to check permission.'; });

preset.addEventListener('change', async () => {
  const patch = ALERT_PRESETS[preset.value];
  if (!patch) return;
  saving = true;
  preset.disabled = true;
  get('preset-status').textContent = 'Saving…';
  let failed = false;
  try {
    const response = await chrome.runtime.sendMessage({type:'UPDATE_SETTINGS', settings:patch});
    failed = !response?.ok;
  } catch {
    failed = true;
  } finally {
    saving = false;
    await showMailbox().catch(unavailable);
    preset.disabled = false;
    if (failed) get('preset-status').textContent = 'Could not apply preset. Check your settings and try again.';
  }
});

get('sample').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText('083416');
    get('sample-note').textContent = 'Copied 083416. In the popup, click the digits to copy a real code.';
  } catch {
    get('sample-note').textContent = 'Clipboard unavailable. Try again with this tab active.';
  }
});
get('confirm').addEventListener('click', () => {
  confirmed = true;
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
