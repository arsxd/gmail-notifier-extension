import { relayOrigin } from '../lib/relay-url.js';
import { applyResolvedCodes } from '../lib/resolved-codes.js';
import { installSettingHelp } from '../lib/setting-help.js';
import { connectionMessage, DEFAULT_SETTINGS, ALERT_PRESETS, selectedPreset, PUBLISHED_STORE_ID, reviewLink } from '../lib/settings.js';
import { coversSelectedMailbox, pushConfirmed } from '../lib/push-health.js';
import { groupMail, newestCode, expiryTime, displaySubject, PIN_MS } from '../lib/inbox.js';

const toggleEnabledSwitch = document.getElementById('toggle-enabled-switch');
const pausedBannerEl = document.getElementById('paused-banner');
const resumeCheckingBtn = document.getElementById('resume-checking-btn');
const openGmailTopBtn = document.getElementById('open-gmail-top');
const tabInboxBtn = document.getElementById('tab-inbox');
const tabSettingsBtn = document.getElementById('tab-settings');
const viewInboxEl = document.getElementById('view-inbox');
const viewSettingsEl = document.getElementById('view-settings');
const accountSummaryEl = document.getElementById('account-summary');

const checkNowBtn = document.getElementById('check-now');
const testNotifyBtn = document.getElementById('test-notify');
const muteSelect = document.getElementById('mute-select');
const snoozeBannerEl = document.getElementById('snooze-banner');
const snoozeTextEl = document.getElementById('snooze-text');
const resumeSnoozeBtn = document.getElementById('resume-snooze');
const mutedPanelEl = document.getElementById('muted-panel');
const mutedListEl = document.getElementById('muted-list');
const addAccountBtn = document.getElementById('add-account');
const accountsListEl = document.getElementById('accounts-list');
const accountPickerEl = document.getElementById('account-picker');
const emailsListEl = document.getElementById('emails-list');
const totalUnreadEl = document.getElementById('total-unread');
const lastCheckedEl = document.getElementById('last-checked');
const pollIntervalSelect = document.getElementById('poll-interval');
const soundModeSelect = document.getElementById('sound-mode');
const feedFilterSelect = document.getElementById('feed-filter');
const requireInteractionCheckbox = document.getElementById('require-interaction');
const badgeStyleSelect = document.getElementById('badge-style');
const timeFormatSelect = document.getElementById('time-format');
const senderOnlyBannerCheckbox = document.getElementById('sender-only-banner');
const showOtpBannerCheckbox = document.getElementById('show-otp-banner');
const autoCopyOtpCheckbox = document.getElementById('auto-copy-otp');
const toastBannerEl = document.getElementById('toast-banner');
const toastTextEl = document.getElementById('toast-text');
const toastActionBtn = document.getElementById('toast-action');
const gmailApiBtn = document.getElementById('gmail-api-btn');
const gmailApiStatusEl = document.getElementById('gmail-api-status');
const gmailApiErrorEl = document.getElementById('gmail-api-error');
const gmailApiIdEl = document.getElementById('gmail-api-id');
const pushToggleBtn = document.getElementById('push-toggle-btn');
const pushStatusEl = document.getElementById('push-status');
const pushFieldsEl = document.getElementById('push-fields');
const pushWorkerUrlInput = document.getElementById('push-worker-url');
const pushVapidKeyInput = document.getElementById('push-vapid-key');
const pushTopicInput = document.getElementById('push-topic');
const pushErrorEl = document.getElementById('push-error');

const serviceMarks = {
  'google.com':['G','#285bc2'], 'amazon.in':['a','#27384f'], 'amazon.com':['a','#27384f'],
  'github.com':['GH','#393b45'], 'netflix.com':['N','#ad111e'], 'linkedin.com':['in','#0a66c2'],
  'microsoft.com':['MS','#225992'], 'apple.com':['A','#485469'], 'paypal.com':['P','#173784']
};

const AVATAR_COLORS = [
  '#D93025', '#1A73E8', '#188038', '#E37400',
  '#8430CE', '#007B83', '#C5221F', '#3F51B5'
];

let selectedAccountFilter = 'all'; // 'all' | number
let lastEmailsSignature = '';
let lastApiStatus = { configured: false, connected: false, connectedEmail: '' };
let lastApiError = '';
const previewCache = new Map();
const expandedPreviewKeys = new Set();
let toastTimer = null;
let toastHandler = null;
let toastIsSyncError = false;
let pendingRowFocusIndex = null;

function formatShortTime(ts, timeFormat = 'auto') {
  const opts = { hour: '2-digit', minute: '2-digit' };
  if (timeFormat === '24h') {
    opts.hour12 = false;
    opts.hourCycle = 'h23';
  } else if (timeFormat === '12h') {
    opts.hour12 = true;
  } else {
    return new Intl.DateTimeFormat(undefined, { timeStyle: 'short' }).format(new Date(ts));
  }
  return new Intl.DateTimeFormat(undefined, opts).format(new Date(ts));
}

function formatRelativeTime(iso) {
  if (!iso) return '';
  const diffMin = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (Number.isNaN(diffMin) || diffMin < 1) return 'now';
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  return `${Math.floor(diffHr / 24)}d`;
}

function abbreviateEmail(email, maxLen = 22) {
  if (!email || email.length <= maxLen) return email;
  const atIdx = email.indexOf('@');
  if (atIdx === -1) return `${email.slice(0, maxLen - 1)}…`;
  const domain = email.slice(atIdx);
  const localBudget = maxLen - domain.length - 1;
  if (localBudget >= 3) {
    return `${email.slice(0, localBudget)}…${domain}`;
  }
  return `…${domain}`;
}

function getInitials(name) {
  const cleaned = (name || 'G').replace(/["'<>]/g, '').trim();
  const parts = cleaned.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return cleaned.slice(0, 2).toUpperCase() || 'G';
}

function pickColor(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

async function sendBg(message) {
  try {
    return await chrome.runtime.sendMessage(message);
  } catch {
    const error = 'Could not reach Heads Up for Gmail. Reopen the popup and try again.';
    showToast(error);
    return {ok:false, error};
  }
}

function showToast(text, actionLabel = '', onAction = null, { durationMs = 5000, isSyncError = false } = {}) {
  clearTimeout(toastTimer);
  toastTextEl.textContent = text;
  toastActionBtn.textContent = actionLabel;
  toastActionBtn.hidden = !actionLabel;
  toastHandler = onAction;
  toastIsSyncError = isSyncError;
  toastBannerEl.hidden = false;
  if (durationMs > 0) {
    toastTimer = setTimeout(() => {
      hideToast();
    }, durationMs);
  }
}

function hideToast() {
  clearTimeout(toastTimer);
  toastBannerEl.hidden = true;
  toastHandler = null;
  toastIsSyncError = false;
}

toastActionBtn.addEventListener('click', async () => {
  const fn = toastHandler;
  hideToast();
  if (fn) await fn();
});

const byId = id => document.getElementById(id);
const tabs = [tabInboxBtn, byId('tab-otp'), byId('tab-important'), tabSettingsBtn];
const filters = ['all','otp','important','settings'];
let currentFilter = 'all';
let lastInbox;
let pinTimer;
const expandedThreads = new Set();
const revealed = new Set();
const rowsByKey = new Map();

function redraw() {
  if (lastInbox) renderEmails(...lastInbox, lastApiStatus);
}

function switchTab(index) {
  const settings = index === 3;
  tabs.forEach((button,i) => button.setAttribute('aria-pressed', String(index === i)));
  viewInboxEl.hidden = settings;
  viewSettingsEl.hidden = !settings;
  if (!settings) {
    currentFilter = filters[index];
    renderTip();
    redraw();
    emailsListEl.scrollTop = 0;
  }
}

tabs.forEach((button,index) => {
  button.addEventListener('click',()=>switchTab(index));
  button.addEventListener('keydown',event=>{
    if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const next = (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    switchTab(next);
    tabs[next].focus();
  });
});

function updateTimers() {
  clearTimeout(pinTimer);
  let delay = Infinity;
  for (const el of emailsListEl.querySelectorAll('[data-expires]')) {
    const left = Math.ceil((Number(el.dataset.expires) - Date.now())/1000);
    el.textContent = left > 0 ? `${Math.floor(left/60)}:${String(left%60).padStart(2,'0')}` : 'Expired';
    if (left > 0) delay = 1000;
    else {
      const row = el.closest('.email-row');
      row.classList.add('expired');
      const button = row.querySelector('.otp-copy-pill');
      button.hidden = true;
      button.disabled = true;
    }
  }
  const pinned = emailsListEl.querySelector('[data-unpin]');
  const remaining = pinned ? Number(pinned.dataset.unpin)-Date.now() : Infinity;
  if (remaining <= 0) { redraw(); return; }
  if (Math.min(delay,remaining) < Infinity) {
    pinTimer = setTimeout(updateTimers, Math.min(delay,remaining));
  }
}

function makeCodeButton(email, key, masked) {
  const button = document.createElement('button');
  const code = email.category.otp;
  const formatted = /^\d{6}$/.test(code) ? code.slice(0,3)+' '+code.slice(3) : code;
  button.type = 'button';
  button.className = 'otp-copy-pill';
  if (masked) button.classList.add('reveal');
  button.textContent = masked ? 'Reveal code' : formatted;
  button.title = masked ? 'Reveal verification code' : 'Copy verification code';
  button.setAttribute('aria-label', masked ? button.title : 'Copy '+code);
  button.setAttribute('aria-live', 'polite');
  const expires = expiryTime(email);
  button.addEventListener('click',async()=>{
    if (masked) {
      revealed.add(key);
      redraw();
      rowsByKey.get(key)?.node.querySelector('.otp-copy-pill')?.focus();
      return;
    }
    if (expires && expires <= Date.now()) return;
    button.disabled=true;
    let result = lastApiStatus.support?.backgroundCopy === false ? null :
      await sendBg({type:'COPY_OTP', code});
    if (!result?.ok) {
      try {
        await navigator.clipboard.writeText(code);
        result = {ok:true};
        if (lastApiStatus.support?.backgroundCopy !== false) {
          await sendBg({type:'POPUP_COPIED',code});
        }
      } catch {
        result = {ok:false};
        showToast('Could not copy. Type the code shown here.');
      }
    }
    if (result?.ok) renderTip(true);
    button.textContent=result?.ok ? 'Copied ✓' : 'Retry copy';
    button.setAttribute('aria-label', result?.ok ? 'Code copied' : 'Retry copy');
    button.classList.toggle('copied',!!result?.ok);
    setTimeout(()=>{
      button.disabled=Boolean(expires && expires<=Date.now());
      button.textContent=formatted;
      button.setAttribute('aria-label','Copy '+code);
      button.classList.remove('copied');
    },1200);
  });
  return button;
}

function renderAccountSummary(settings, accountStates) {
  const prevFocusedKey = document.activeElement?.dataset?.filterKey || null;
  accountSummaryEl.replaceChildren();
  const accounts = settings.accounts || [0];
  const multiAccount = accounts.length > 1;

  if (selectedAccountFilter !== 'all' && !accounts.includes(selectedAccountFilter)) {
    selectedAccountFilter = 'all';
  }

  if (!multiAccount) {
    selectedAccountFilter = 'all';
    accountSummaryEl.hidden = true;
    return;
  }
  accountSummaryEl.hidden = false;

  if (multiAccount) {
    let total = 0;
    for (const idx of accounts) {
      const s = accountStates[String(idx)];
      if (s && (s.status === 'ok' || s.status === 'error')) {
        total += s.unreadCount || 0;
      }
    }

    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = 'account-pill';
    allBtn.dataset.filterKey = 'all';
    allBtn.setAttribute('aria-pressed', String(selectedAccountFilter === 'all'));
    allBtn.textContent = `All (${total})`;
    allBtn.addEventListener('click', () => {
      selectedAccountFilter = 'all';
      refreshUI();
    });
    accountSummaryEl.appendChild(allBtn);
  }

  for (const idx of accounts) {
    const state = accountStates[String(idx)];
    const label = state?.accountLabel || `Account /u/${idx}`;

    if (!multiAccount) {
      const chip = document.createElement('span');
      chip.className = 'account-pill account-label-only';
      chip.title = label;

      const dot = document.createElement('span');
      dot.className = 'status-dot';
      if (state && state.status !== 'ok') dot.classList.add('warn');

      const text = document.createElement('span');
      text.textContent = label;
      chip.append(dot, text);
      accountSummaryEl.appendChild(chip);
      continue;
    }

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'account-pill';
    btn.dataset.filterKey = String(idx);
    const countText = state?.status === 'ok' || state?.status === 'error' ? ` (${state.unreadCount || 0})` : '';
    btn.title = `Filter by ${label}`;
    btn.setAttribute('aria-pressed', String(selectedAccountFilter === idx));

    const dot = document.createElement('span');
    dot.className = 'status-dot';
    if (state && state.status !== 'ok') dot.classList.add('warn');

    const text = document.createElement('span');
    text.textContent = `${abbreviateEmail(label, 20)}${countText}`;

    btn.append(dot, text);
    btn.addEventListener('click', async () => {
      selectedAccountFilter = selectedAccountFilter === idx ? 'all' : idx;
      await refreshUI();
    });

    accountSummaryEl.appendChild(btn);
  }

  if (prevFocusedKey) {
    const target = accountSummaryEl.querySelector(`[data-filter-key="${prevFocusedKey}"]`);
    target?.focus();
  }
}

function renderAccounts(settings, accountStates) {
  accountsListEl.replaceChildren();
  const accounts = settings.accounts || [0];

  for (const idx of accounts) {
    const state = accountStates[String(idx)];
    const li = document.createElement('li');
    li.className = 'account-item';

    const info = document.createElement('div');
    info.className = 'account-info';

    const label = document.createElement('div');
    label.className = 'account-label';
    label.textContent = state?.accountLabel || `Account /u/${idx}`;

    const status = document.createElement('div');
    status.className = 'account-status';
    if (!state) {
      status.textContent = 'Checking…';
    } else if (state.status === 'ok') {
      status.classList.add('ok');
      status.textContent = `${state.unreadCount} unread`;
    } else {
      status.classList.add('warn');
      status.textContent = state.error || 'Sign in required';
    }

    info.append(label, status);

    const actions = document.createElement('div');
    actions.className = 'account-actions';

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'icon-btn';
    openBtn.title = `Open ${label.textContent}`;
    openBtn.setAttribute('aria-label', `Open ${label.textContent}`);
    openBtn.textContent = '↗';
    openBtn.addEventListener('click', async () => {
      await sendBg({ type: 'OPEN_GMAIL', accountIndex: idx });
      window.close();
    });
    actions.appendChild(openBtn);

    if (accounts.length > 1) {
      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'icon-btn';
      removeBtn.title = `Remove ${label.textContent}`;
      removeBtn.setAttribute('aria-label', `Remove ${label.textContent}`);
      removeBtn.textContent = '×';
      removeBtn.addEventListener('click', async () => {
        const nextAccounts = accounts.filter((a) => a !== idx);
        await sendBg({ type: 'UPDATE_SETTINGS', settings: { accounts: nextAccounts } });
        await refreshUI();
      });
      actions.appendChild(removeBtn);
    }

    li.append(info, actions);
    accountsListEl.appendChild(li);
  }
}

function closeAllMoreMenus(except = null) {
  for (const menu of emailsListEl.querySelectorAll('.more-menu')) {
    if (menu !== except) {
      menu.hidden = true;
      const moreBtn = menu.parentElement?.querySelector('.more-btn');
      if (moreBtn) moreBtn.setAttribute('aria-expanded', 'false');
    }
  }
}

function renderEmails(settings, accountStates, lastCheckedAt = 0, apiStatus = lastApiStatus) {
  lastInbox = [settings, accountStates, lastCheckedAt];
  const configuredAccounts = settings.accounts || [0];
  const configuredKeys = new Set(configuredAccounts.map(String));
  const activeStates = Object.entries(accountStates)
    .filter(([k]) => configuredKeys.has(k))
    .map(([, v]) => v);
  const scopedStates = selectedAccountFilter === 'all'
    ? activeStates
    : activeStates.filter((s) => s.accountIndex === selectedAccountFilter);

  const messages = [];
  let totalUnread = 0;
  let filteredUnread = 0;
  let latestSuccess = 0;
  let anyError = false;
  const failedAccountLabels = [];
  const multiAccount = configuredAccounts.length > 1 && selectedAccountFilter === 'all';

  for (const state of activeStates) {
    if (state.status === 'ok' || state.status === 'error') {
      totalUnread += state.unreadCount || 0;
    }
  }

  for (const state of scopedStates) {
    const successTs = state.lastSuccessAt || (state.status === 'ok' ? state.lastChecked : 0);
    if (successTs && successTs > latestSuccess) {
      latestSuccess = successTs;
    }
    if (state.status === 'error') {
      anyError = true;
      if (state.accountLabel) {
        failedAccountLabels.push(abbreviateEmail(state.accountLabel, 24));
      }
    }
    if (state.status === 'ok' || state.status === 'error') {
      const count = state.unreadCount || 0;
      filteredUnread += count;
      for (const email of state.recentEmails || []) {
        messages.push({
          ...email,
          isImportant: settings.feedFilter === 'important' || email.isImportant,
          accountLabel: state.accountLabel
        });
      }
    }
  }

  if (!latestSuccess && lastCheckedAt && !anyError && scopedStates.some((s) => s.status === 'ok')) {
    latestSuccess = lastCheckedAt;
  }

  totalUnreadEl.textContent = String(totalUnread);

  const tf = settings.timeFormat || 'auto';
  if (scopedStates.length === 0 || (!latestSuccess && !anyError)) {
    lastCheckedEl.textContent = 'Checking…';
  } else if (anyError) {
    lastCheckedEl.textContent = latestSuccess
      ? `Showing cached mail · ${formatShortTime(latestSuccess, tf)}`
      : 'Sync error';
  } else {
    lastCheckedEl.textContent = `Updated ${formatShortTime(latestSuccess, tf)}`;
  }

  if (anyError) {
    if (toastBannerEl.hidden || toastIsSyncError) {
      const errorMsg =
        selectedAccountFilter === 'all' && failedAccountLabels.length > 0 && configuredAccounts.length > 1
          ? `Couldn't update ${failedAccountLabels.join(', ')}`
          : "Couldn't update";
      showToast(
        errorMsg,
        'Retry',
        async () => {
          await sendBg({ type: 'CHECK_NOW' });
          await refreshUI();
        },
        { durationMs: 0, isSyncError: true }
      );
    }
  } else if (toastIsSyncError) {
    hideToast();
  }

  const pin = newestCode(messages.filter(e=>!settings.mutedSenders.includes(e.authorEmail?.toLowerCase()) &&
    (currentFilter !== 'important' || e.isImportant)));
  const allEmails = groupMail(messages, currentFilter, settings.groupThreads, expandedThreads, pin);
  const canCheckImportant = messages.some(e=>typeof e.isImportant==='boolean') || settings.feedFilter==='important';
  byId('tab-important').title = canCheckImportant ? 'Important unread messages' : 'Requires Gmail Actions or Important Only delivery';


  const sig = JSON.stringify({
    emails: allEmails, currentFilter, maskCodes: settings.maskCodes, revealed:[...revealed],
    mutedSenders: settings.mutedSenders,
    timeFormat: tf,
    multiAccount,
    selectedAccountFilter,
    connectedEmail: apiStatus.connectedEmail || '',
    connected: apiStatus.connected,
    filteredUnread,
    emptyState:
      allEmails.length === 0
        ? `${scopedStates.length}:${scopedStates.map((s) => s.status).join(',')}`
        : ''
  });
  if (sig === lastEmailsSignature) {
    // A manual refresh should also update the visible message ages.
    for (const row of emailsListEl.querySelectorAll('.email-time')) {
      row.textContent = formatRelativeTime(row.dateTime);
    }
    return;
  }
  lastEmailsSignature = sig;

  const retained = new Set();
  for (const item of emailsListEl.querySelectorAll(':scope > li:not(.email-row)')) item.remove();

  if (allEmails.length === 0) {
    emailsListEl.replaceChildren();
    rowsByKey.clear();
    clearTimeout(pinTimer);
    const anySignedOut = scopedStates.some((s) => s.status === 'signed_out');
    const empty = document.createElement('li');
    empty.className = 'empty-state';
    if (scopedStates.length === 0) {
      empty.textContent = 'Checking for unread messages…';
    } else if (anySignedOut) {
      empty.textContent = 'Sign in to Gmail in Chrome to see unread messages.';
    } else if (anyError) {
      empty.textContent = "Couldn't load unread messages.";
    } else {
      empty.textContent = currentFilter === 'otp' ? 'No codes in recent unread mail.' :
        currentFilter === 'important' ? (canCheckImportant ? 'No important messages in recent mail.' : 'Connect Gmail Actions or choose Important Only in Notifications.') :
        'All caught up — no unread messages.';
    }
    emailsListEl.appendChild(empty);
    return;
  }

  allEmails.forEach((email, rowIndex) => {
    const rowKey = JSON.stringify([email.accountIndex, email.accountLabel, email.id]);
    retained.add(rowKey);
    const masked = Boolean(settings.maskCodes && (email.category.otp || email.category.ambiguous) && !revealed.has(rowKey));
    const signature = JSON.stringify([email,masked,multiAccount,apiStatus.connected,apiStatus.connectedEmail,
      settings.mutedSenders.includes(email.authorEmail?.toLowerCase()),expandedThreads.has(email.groupKey)]);
    const old = rowsByKey.get(rowKey);
    const before = emailsListEl.children[rowIndex] || null;
    if (old?.signature === signature) {
      if (before !== old.node) emailsListEl.insertBefore(old.node,before);
      old.node.querySelector('.email-time').textContent = formatRelativeTime(email.issued);
      return;
    }
    const li = document.createElement('li');
    li.className = 'email-row';
    if (email.pinned) {
      li.classList.add('pinned');
      li.dataset.unpin = Math.min(pin.ts + PIN_MS, pin.expires || Infinity);
    }
    if (email.category.otp) li.classList.add('code-row');

    const contentWrap = document.createElement('div');
    contentWrap.className = 'email-content';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'email-item';

    const avatar = document.createElement('div');
    avatar.className = 'email-avatar';
    avatar.setAttribute('aria-hidden', 'true');
    avatar.style.setProperty('--sender-color', pickColor(email.authorEmail || email.authorName));
    avatar.textContent = getInitials(email.authorName);
    // Local service marks based only on the actual address domain, never remote URLs.
    const domain = email.authorEmail?.toLowerCase().split('@')[1] || '';
    const service = Object.keys(serviceMarks).find(d=>domain===d || domain.endsWith('.'+d));
    if (service) {
      const [glyph,background] = serviceMarks[service];
      avatar.textContent = glyph;
      avatar.style.setProperty('--sender-color', background);
      avatar.title = domain;
    }

    const body = document.createElement('div');
    body.className = 'email-body';

    const top = document.createElement('div');
    top.className = 'email-top';

    const sender = document.createElement('div');
    sender.className = 'email-sender';
    sender.textContent = email.authorName;

    const time = document.createElement('time');
    time.dateTime = email.issued || '';
    time.className = 'email-time';
    time.textContent = formatRelativeTime(email.issued);
    time.title = new Date(email.issued).toLocaleString();
    top.appendChild(sender);
    if (email.pinned) btn.setAttribute('aria-description', 'Latest code');
    top.appendChild(time);

    const subject = document.createElement('div');
    subject.className = 'email-subject';
    subject.textContent = masked ? 'Verification code hidden' : displaySubject(email.title, email.category.otp);

    body.append(top, subject);

    if (email.summary && !masked && !email.category.otp) {
      const snippet = document.createElement('div');
      snippet.className = 'email-snippet';
      snippet.textContent = email.summary;
      body.appendChild(snippet);
    }

    btn.title = email.category.otp ? 'Open verification email' : email.summary ? `${email.title}\n\n${email.summary}` : email.title;
    btn.append(avatar, body);
    btn.addEventListener('click', async () => {
      await sendBg({
        type: 'OPEN_GMAIL',
        accountIndex: email.accountIndex,
        url: email.link
      });
      window.close();
    });

    contentWrap.appendChild(btn);

    const metaRow = document.createElement('div');
    metaRow.className = 'email-meta-row';

    const tagsGroup = document.createElement('div');
    tagsGroup.className = 'email-tags-group';

    const { kind, otp, amount } = email.category;
    if (kind === 'otp' && otp) {
      tagsGroup.appendChild(makeCodeButton(email,rowKey,masked));
      const expires = expiryTime(email);
      if (expires) {
        const countdown=document.createElement('span');
        countdown.className='countdown';
        countdown.dataset.expires=expires;
        countdown.title='Estimated from the validity period in the email';
        tagsGroup.appendChild(countdown);
      }
    } else if (kind !== 'default') {
      const tagLabels = {
        security: 'Security',
        refund: 'Refund',
        statement: 'Statement',
        transaction: amount || 'Txn',
        receipt: 'Receipt',
        renewal: 'Renewal',
        calendar: 'Invite',
        delivery: 'Delivery',
        travel: 'Travel'
      };
      const tagSvgPaths = {
        security: '<path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z"/>',
        refund: '<path d="M3 10h11a4 4 0 0 1 0 8H9"/><path d="M7 6l-4 4 4 4"/>',
        statement: '<path d="M7 3h7l5 5v13H7V3z"/><path d="M14 3v5h5M10 13h6M10 17h4"/>',
        transaction: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/>',
        receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z"/><path d="M9 8h6M9 12h6M9 16h4"/>',
        renewal: '<path d="M21 12a9 9 0 0 0-15.5-6.3L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 15.5 6.3L21 16"/><path d="M16 16h5v5"/>',
        calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/>',
        delivery: '<path d="M3 7h11v10H3zM14 10h4l3 3v4h-7z"/><circle cx="7.5" cy="18.5" r="1.5"/><circle cx="17.5" cy="18.5" r="1.5"/>',
        travel: '<path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"/>'
      };
      const tag = document.createElement('span');
      tag.className = `cat-pill cat-${kind}`;
      if (tagSvgPaths[kind]) {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('class', 'cat-pill-icon');
        svg.setAttribute('aria-hidden', 'true');
        svg.innerHTML = tagSvgPaths[kind];
        tag.appendChild(svg);
      }
      tag.appendChild(document.createTextNode(tagLabels[kind] || kind));
      tagsGroup.appendChild(tag);
    }

    if (multiAccount) {
      const accountTag = document.createElement('span');
      accountTag.className = 'email-account-tag';
      accountTag.textContent = abbreviateEmail(email.accountLabel, 22);
      accountTag.title = email.accountLabel;
      tagsGroup.appendChild(accountTag);
    }

    if (email.threadCount > 1) {
      const toggle=document.createElement('button');
      toggle.className='thread-count';
      const open=expandedThreads.has(email.groupKey);
      toggle.textContent=open ? 'Collapse' : `+${email.threadCount-1} more`;
      toggle.setAttribute('aria-expanded',String(open));
      toggle.addEventListener('click',()=>{
        if (open) expandedThreads.delete(email.groupKey);
        else expandedThreads.add(email.groupKey);
        redraw();
        rowsByKey.get(rowKey)?.node.querySelector('.thread-count')?.focus();
      });
      tagsGroup.appendChild(toggle);
    }
    const actionsWrap = document.createElement('div');
    actionsWrap.className = 'row-actions';

    const threadOnly = email.id.startsWith('instant_');
    const rowMatchesConnected =
      (!threadOnly || /#inbox\/[^/]+/.test(email.link || '')) &&
      apiStatus.connected &&
      apiStatus.connectedEmail &&
      (email.accountLabel || '').toLowerCase() === apiStatus.connectedEmail.toLowerCase();
    const previewBox = document.createElement('div');
    previewBox.className = 'email-preview';
    previewBox.dataset.previewKey = rowKey;
    previewBox.hidden = true;

    if (rowMatchesConnected && !masked) {
      const isExpanded = expandedPreviewKeys.has(rowKey);
      const previewBtn = document.createElement('button');
      previewBtn.type = 'button';
      previewBtn.className = 'quick-action-btn quick-preview-btn';
      previewBtn.title = isExpanded ? 'Hide preview' : 'Preview message';
      previewBtn.setAttribute('aria-label', `Preview ${email.title}`);
      previewBtn.setAttribute('aria-expanded', String(isExpanded));

      const chevSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      chevSvg.setAttribute('width', '13');
      chevSvg.setAttribute('height', '13');
      chevSvg.setAttribute('viewBox', '0 0 16 16');
      chevSvg.setAttribute('fill', 'none');
      chevSvg.setAttribute('stroke', 'currentColor');
      chevSvg.setAttribute('stroke-width', '1.7');
      chevSvg.setAttribute('stroke-linecap', 'round');
      chevSvg.setAttribute('stroke-linejoin', 'round');
      const chevPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      chevPath.setAttribute('d', 'M4 6l4 4 4-4');
      chevSvg.appendChild(chevPath);
      previewBtn.appendChild(chevSvg);

      if (isExpanded) {
        previewBox.hidden = false;
        previewBox.textContent = previewCache.get(rowKey) || 'Loading message…';
      }

      previewBtn.addEventListener('click', async () => {
        const willExpand = !expandedPreviewKeys.has(rowKey);
        if (willExpand) {
          expandedPreviewKeys.add(rowKey);
          previewBtn.setAttribute('aria-expanded', 'true');
          previewBtn.title = 'Hide preview';
          previewBox.hidden = false;
          if (previewCache.has(rowKey)) {
            previewBox.textContent = previewCache.get(rowKey);
          } else {
            previewBox.textContent = 'Loading message…';
            const res = await sendBg({ type: 'FETCH_EMAIL_BODY', email });
            const text = res?.ok
              ? (res.text?.trim() || 'No text content available.')
              : (res?.error || 'Could not load message.');
            if (res?.ok) {
              if (previewCache.size >= 40) {
                const oldest = previewCache.keys().next().value;
                previewCache.delete(oldest);
                expandedPreviewKeys.delete(oldest);
              }
              previewCache.set(rowKey, text);
            }
            if (expandedPreviewKeys.has(rowKey)) {
              // Inbox updates can replace the original row while the fetch is in flight.
              const current = [...emailsListEl.querySelectorAll('.email-preview')]
                .find(box => box.dataset.previewKey === rowKey);
              if (current) current.textContent = text;
              if (!res?.ok) expandedPreviewKeys.delete(rowKey);
            }
          }
        } else {
          expandedPreviewKeys.delete(rowKey);
          previewBtn.setAttribute('aria-expanded', 'false');
          previewBtn.title = 'Preview message';
          previewBox.hidden = true;
        }
      });
      actionsWrap.appendChild(previewBtn);

      const readBtn = document.createElement('button');
      readBtn.type = 'button';
      readBtn.className = 'quick-action-btn quick-read-btn';
      readBtn.title = threadOnly ? 'Mark entire thread as read' : 'Mark as read in Gmail';
      readBtn.setAttribute('aria-label', `${readBtn.title} — ${email.title}`);

      const readSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      readSvg.setAttribute('width', '13');
      readSvg.setAttribute('height', '13');
      readSvg.setAttribute('viewBox', '0 0 16 16');
      readSvg.setAttribute('fill', 'none');
      readSvg.setAttribute('stroke', 'currentColor');
      readSvg.setAttribute('stroke-width', '1.7');
      readSvg.setAttribute('stroke-linecap', 'round');
      readSvg.setAttribute('stroke-linejoin', 'round');
      const checkPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      checkPath.setAttribute('d', 'M3.2 8.5l3.1 3.1 6.5-7');
      readSvg.appendChild(checkPath);
      readBtn.appendChild(readSvg);

      readBtn.addEventListener('click', async () => {
        readBtn.disabled = true;
        pendingRowFocusIndex = Math.max(0,[...emailsListEl.children].indexOf(li));
        const res = await sendBg({ type: 'MARK_AS_READ', email });
        if (res?.ok) {
          await refreshUI();
        } else {
          pendingRowFocusIndex = null;
          readBtn.disabled = false;
          showToast(res?.error || 'Could not mark as read');
        }
      });
      actionsWrap.appendChild(readBtn);

      const archiveBtn = document.createElement('button');
      archiveBtn.type = 'button';
      archiveBtn.className = 'quick-action-btn quick-archive-btn';
      archiveBtn.title = threadOnly ? 'Archive entire thread' : 'Archive in Gmail';
      archiveBtn.setAttribute('aria-label', `${archiveBtn.title} — ${email.title}`);

      const archSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      archSvg.setAttribute('width', '13');
      archSvg.setAttribute('height', '13');
      archSvg.setAttribute('viewBox', '0 0 16 16');
      archSvg.setAttribute('fill', 'none');
      archSvg.setAttribute('stroke', 'currentColor');
      archSvg.setAttribute('stroke-width', '1.5');
      archSvg.setAttribute('stroke-linecap', 'round');
      archSvg.setAttribute('stroke-linejoin', 'round');
      for (const d of ['M2.5 3.5h11v2.5h-11z', 'M3.5 6v6.5h9V6', 'M6.5 8.8h3']) {
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', d);
        archSvg.appendChild(path);
      }
      archiveBtn.appendChild(archSvg);

      archiveBtn.addEventListener('click', async () => {
        archiveBtn.disabled = true;
        pendingRowFocusIndex = Math.max(0,[...emailsListEl.children].indexOf(li));
        const res = await sendBg({ type: 'ARCHIVE_EMAIL', email });
        if (res?.ok) {
          showToast('Archived', 'Undo', async () => {
            pendingRowFocusIndex = Math.max(0,[...emailsListEl.children].indexOf(li));
            const undoRes = await sendBg({ type: 'UNARCHIVE_EMAIL', email });
            if (!undoRes?.ok) {
              pendingRowFocusIndex = null;
              showToast(undoRes?.error || 'Could not undo archive');
            }
            await refreshUI();
          });
          await refreshUI();
        } else {
          pendingRowFocusIndex = null;
          archiveBtn.disabled = false;
          showToast(res?.error || 'Could not archive');
        }
      });
      actionsWrap.appendChild(archiveBtn);

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'quick-action-btn quick-delete-btn';
      deleteBtn.title = threadOnly ? 'Move entire thread to Trash' : 'Move message to Trash';
      deleteBtn.setAttribute('aria-label', `${deleteBtn.title} — ${email.title}`);

      const delSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      delSvg.setAttribute('width', '13');
      delSvg.setAttribute('height', '13');
      delSvg.setAttribute('viewBox', '0 0 16 16');
      delSvg.setAttribute('fill', 'none');
      delSvg.setAttribute('stroke', 'currentColor');
      delSvg.setAttribute('stroke-width', '1.5');
      delSvg.setAttribute('stroke-linecap', 'round');
      delSvg.setAttribute('stroke-linejoin', 'round');
      for (const d of ['M2.8 4.2h10.4', 'M6 4.2V2.8h4v1.4', 'M4.2 4.2l.6 8.8h6.4l.6-8.8']) {
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', d);
        delSvg.appendChild(path);
      }
      deleteBtn.appendChild(delSvg);

      deleteBtn.addEventListener('click', async () => {
        deleteBtn.disabled = true;
        pendingRowFocusIndex = Math.max(0,[...emailsListEl.children].indexOf(li));
        const res = await sendBg({ type: 'TRASH_EMAIL', email });
        if (res?.ok) {
          showToast('Moved to Trash', 'Undo', async () => {
            pendingRowFocusIndex = Math.max(0,[...emailsListEl.children].indexOf(li));
            const undoRes = await sendBg({ type: 'UNTRASH_EMAIL', email });
            if (!undoRes?.ok) {
              pendingRowFocusIndex = null;
              showToast(undoRes?.error || 'Could not undo delete');
            }
            await refreshUI();
          });
          await refreshUI();
        } else {
          pendingRowFocusIndex = null;
          deleteBtn.disabled = false;
          showToast(res?.error || 'Could not delete');
        }
      });
      actionsWrap.appendChild(deleteBtn);
    }

    if (email.authorEmail) {
      const moreBtn = document.createElement('button');
      moreBtn.type = 'button';
      moreBtn.className = 'quick-action-btn more-btn';
      moreBtn.title = 'More actions';
      moreBtn.setAttribute('aria-label', `More actions for ${email.authorName}`);
      moreBtn.setAttribute('aria-expanded', 'false');
      moreBtn.textContent = '⋯';

      const menu = document.createElement('div');
      menu.className = 'more-menu';
      menu.hidden = true;

      const muteItem = document.createElement('button');
      muteItem.type = 'button';
      muteItem.className = 'more-menu-item';
      const sender = email.authorEmail.toLowerCase();
      const muted = settings.mutedSenders.includes(sender);
      const action = muted ? 'UNMUTE_SENDER' : 'MUTE_SENDER';
      const undo = muted ? 'MUTE_SENDER' : 'UNMUTE_SENDER';
      muteItem.textContent = muted ? 'Unmute this sender' : 'Mute this sender';
      muteItem.addEventListener('click', async () => {
        menu.hidden = true;
        moreBtn.setAttribute('aria-expanded', 'false');
        const res = await sendBg({ type: action, email: sender });
        if (res?.ok) {
          showToast(muted ? 'Sender unmuted' : 'Sender muted', 'Undo', async () => {
            const result = await sendBg({ type: undo, email: sender });
            if (!result?.ok) showToast(result?.error || 'Could not undo');
            await refreshUI();
          });
          await refreshUI();
        } else {
          showToast(res?.error || 'Could not update sender');
        }
      });
      menu.appendChild(muteItem);

      moreBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = menu.hidden;
        closeAllMoreMenus(willOpen ? menu : null);
        menu.hidden = !willOpen;
        moreBtn.setAttribute('aria-expanded', String(willOpen));
      });

      actionsWrap.append(moreBtn, menu);
    }

    metaRow.append(tagsGroup, actionsWrap);
    contentWrap.append(metaRow, previewBox);
    li.appendChild(contentWrap);
    if (before === old?.node) old.node.replaceWith(li);
    else {
      old?.node.remove();
      emailsListEl.insertBefore(li,before);
    }
    rowsByKey.set(rowKey,{node:li,signature});
  });
  for (const [key,record] of rowsByKey) {
    if (!retained.has(key)) {
      record.node.remove();
      rowsByKey.delete(key);
    }
  }
  updateTimers();

  if (currentFilter === 'all' && filteredUnread > messages.length) {
    const targetAcc = scopedStates.find(state => state.unreadCount > (state.recentEmails?.length || 0))?.accountIndex ?? configuredAccounts[0];
    const moreLi = document.createElement('li');
    const moreBtn = document.createElement('button');
    moreBtn.type = 'button';
    moreBtn.className = 'more-unread-btn';
    moreBtn.textContent = `Showing latest ${messages.length} of ${filteredUnread} unread · Open Gmail ↗`;
    moreBtn.addEventListener('click', async () => {
      await sendBg({ type: 'OPEN_GMAIL', accountIndex: targetAcc });
      window.close();
    });
    moreLi.appendChild(moreBtn);
    emailsListEl.appendChild(moreLi);
  }

  if (pendingRowFocusIndex !== null) {
    const rows = emailsListEl.querySelectorAll('.email-item');
    if (rows.length > 0) {
      const targetIdx = Math.min(pendingRowFocusIndex, rows.length - 1);
      rows[targetIdx].focus();
    }
    pendingRowFocusIndex = null;
  }
}

document.addEventListener('click', () => closeAllMoreMenus());

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const openMenu = emailsListEl.querySelector('.more-menu:not([hidden])');
    if (openMenu) {
      const moreBtn = openMenu.parentElement?.querySelector('.more-btn');
      e.preventDefault();
      closeAllMoreMenus();
      moreBtn?.focus();
    }
  }
});

emailsListEl.addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const rows = [...emailsListEl.querySelectorAll('.email-item')];
  if (rows.length === 0) return;
  const currentRow = e.target.closest('.email-row')?.querySelector('.email-item');
  const idx = currentRow ? rows.indexOf(currentRow) : -1;
  if (idx === -1) return;
  e.preventDefault();
  const nextIdx = e.key === 'ArrowDown'
    ? (idx + 1) % rows.length
    : (idx - 1 + rows.length) % rows.length;
  rows[nextIdx].focus();
});

function renderMutedSenders(settings) {
  const muted = settings.mutedSenders || [];
  mutedListEl.replaceChildren();
  mutedPanelEl.hidden = muted.length === 0;

  for (const email of muted) {
    const li = document.createElement('li');
    li.className = 'muted-item';

    const span = document.createElement('span');
    span.className = 'muted-email';
    span.textContent = email;

    const unmuteBtn = document.createElement('button');
    unmuteBtn.type = 'button';
    unmuteBtn.className = 'icon-btn';
    unmuteBtn.title = `Unmute ${email}`;
    unmuteBtn.setAttribute('aria-label', `Unmute ${email}`);
    unmuteBtn.textContent = '×';
    unmuteBtn.addEventListener('click', async () => {
      await sendBg({ type: 'UNMUTE_SENDER', email });
      await refreshUI();
    });

    li.append(span, unmuteBtn);
    mutedListEl.appendChild(li);
  }
}

function renderApiStatus(apiStatus) {
  if (!apiStatus) return;
  lastApiStatus = apiStatus;
  const watching = pushToggleBtn.dataset.state === 'enabled';
  const supported = apiStatus.configured && apiStatus.support?.push !== false && apiStatus.support?.oauth !== false;
  byId('push-prereq').hidden = watching || !supported || apiStatus.connected;
  pushFieldsEl.hidden = watching || !supported || !apiStatus.connected;
  if (!watching && !pushToggleBtn.hasAttribute('aria-busy')) {
    pushToggleBtn.disabled = !supported;
    pushToggleBtn.textContent = !supported ? 'Unavailable' : apiStatus.connected ? 'Enable' : 'Go to Accounts';
    if (!supported) pushStatusEl.textContent = 'Instant Push is unavailable here. Scheduled checks still work.';
  }

  if (apiStatus.connected) {
    lastApiError = '';
  }
  if (!apiStatus.connected && lastApiError) {
    gmailApiErrorEl.textContent = lastApiError;
    gmailApiErrorEl.hidden = false;
  } else {
    gmailApiErrorEl.hidden = true;
  }

  const support = apiStatus.support;
  if (support) {
    autoCopyOtpCheckbox.disabled = byId('clearClipboard').disabled = !support.backgroundCopy;
    byId('copy-support').hidden = support.backgroundCopy;
    if (!support.backgroundCopy) {
      autoCopyOtpCheckbox.checked = byId('clearClipboard').checked = false;
      for (const option of soundModeSelect.options) {
        option.disabled = ['chime','gmail'].includes(option.value);
        if (option.disabled && option.selected) soundModeSelect.value = 'system';
      }
    }

  }
  if (support?.oauth === false) {
    gmailApiStatusEl.textContent = 'This browser lacks Chrome account authorization. Use Chrome for Gmail Actions. Basic mail alerts still work without connecting.';
    gmailApiBtn.textContent = 'Learn more';
    gmailApiBtn.dataset.state = 'unconfigured';
    gmailApiIdEl.hidden = true;
  } else if (!apiStatus.configured) {
    gmailApiStatusEl.textContent = 'Gmail Actions are unavailable in this build. Basic alerts and code copying still work.';
    gmailApiBtn.textContent = 'Learn more';
    gmailApiBtn.dataset.state = 'unconfigured';
    gmailApiIdEl.hidden = false;
    gmailApiIdEl.textContent = `Extension ID: ${apiStatus.extensionId}`;
  } else if (apiStatus.connected) {
    gmailApiStatusEl.textContent = apiStatus.connectedEmail
      ? `Connected as ${apiStatus.connectedEmail}. Disconnecting also turns off Instant Push.`
      : 'Connected. Mark messages as read or archive them from this popup.';
    gmailApiBtn.textContent = 'Disconnect';
    gmailApiBtn.dataset.state = 'connected';
    gmailApiIdEl.hidden = true;
  } else {
    gmailApiStatusEl.textContent = 'Optional. Google access lets you preview and organize mail. Skip this if you only need alerts and codes. Cancel if Google shows an unverified app warning.';
    gmailApiBtn.textContent = 'Connect Gmail';
    gmailApiBtn.dataset.state = 'disconnected';
    gmailApiIdEl.hidden = true;
  }
}

// Use the existing popup snapshot. No polling, account scans or background reminders.
let tipState;
let activeTip = '';
const shownTips = new Set();
function renderTip(copied = false) {
  if (!tipState) return;
  const {settings,pending,owner,seen} = tipState;
  const offerCopy = (copied || currentFilter === 'otp') && !settings.autoCopyOtp &&
    lastApiStatus.support?.backgroundCopy !== false;
  const tip = offerCopy ? 'copy' : currentFilter === 'important' ? 'important'
    : currentFilter === 'all' && pending ? 'setup' : owner ? 'badge' : '';
  const content = {
    setup:['Make Heads Up yours','Add another account or try a desktop alert.','Continue setup',''],
    copy:['Skip the Copy button','Auto-copy replaces your clipboard with new sign-in codes.','Review Auto-copy','codes'],
    important:['Important mail','This view uses Gmail’s importance labels.','Choose alerts','notifications'],
    badge:['Gmail app unread count','The installed app can show its active inbox count.','Review badges','appearance']
  }[tip];
  const box = byId('setup-tip');
  box.hidden = !content || seen[tip] && !shownTips.has(tip);
  if (box.hidden) return;
  activeTip = tip;
  const [title,body,label,target] = content;
  byId('tip-title').textContent = title;
  byId('tip-body').textContent = body;
  byId('tip-action').textContent = label;
  byId('tip-action').onclick = () => {
    if (target) {
      byId('tip-close').click();
      openPreference(target);
    } else chrome.runtime.openOptionsPage();
  };
  if (tip !== 'setup' && !shownTips.has(tip)) {
    shownTips.add(tip);
    chrome.storage.local.set({['tip_'+tip]:true});
  }
}
byId('tip-close').addEventListener('click',()=>{
  byId('setup-tip').hidden = true;
  if (activeTip === 'setup') {
    tipState.pending = false;
    chrome.storage.local.set({setupPending:false});
  } else {
    shownTips.delete(activeTip);
    tipState.seen[activeTip] = true;
  }
});

let refreshGeneration = 0;
async function refreshUI() {
  const generation = ++refreshGeneration;
  const [{ settings: storedSettings, accountStates = {}, pushConfig = null, lastPushAt, setupPending, gmailBadgeOwner, tip_copy, tip_important, tip_badge }, { lastCheckedAt = 0, resolvedCodes }, alarm] =
    await Promise.all([
      chrome.storage.local.get(['settings', 'accountStates', 'pushConfig', 'lastPushAt','setupPending','gmailBadgeOwner','tip_copy','tip_important','tip_badge']),
      chrome.storage.session.get(['lastCheckedAt','resolvedCodes']),
      chrome.alarms.get('poll-gmail-feeds')
    ]);
  if (generation !== refreshGeneration) return;
  const settings = { ...DEFAULT_SETTINGS, ...(storedSettings || {}) };
  applyResolvedCodes(accountStates, resolvedCodes);
  tipState = {settings,pending:setupPending,owner:gmailBadgeOwner,seen:{copy:tip_copy,important:tip_important,badge:tip_badge}};
  if (!viewInboxEl.hidden) renderTip();
  applyPreferences(settings,accountStates,pushConfig,lastPushAt,lastCheckedAt,alarm);

  if (pushConfig?.enabled) {
    pushToggleBtn.disabled = false;
    pushToggleBtn.textContent = 'Disable';
    pushToggleBtn.dataset.state = 'enabled';
    if (pushConfig.lastError) {
      pushStatusEl.textContent = `Push error (${pushConfig.lastError}).`;
    } else {
      pushStatusEl.textContent = pushConfirmed(pushConfig, lastPushAt)
        ? `Last push at ${new Date(lastPushAt).toLocaleTimeString()}.`
        : 'Waiting for a push from Gmail.';
    }
    pushFieldsEl.hidden = true;
  } else {
    pushToggleBtn.dataset.state = 'disabled';
    if (!pushVapidKeyInput.value) {
      pushVapidKeyInput.value = pushConfig?.vapidPublicKey || '';
    }
    if (!pushWorkerUrlInput.value) {
      pushWorkerUrlInput.value = pushConfig?.workerUrl || '';
    }
    pushStatusEl.textContent = 'Off. Chrome can still check for mail with Gmail tabs closed.';
    if (!pushTopicInput.value && pushConfig?.topicName) {
      pushTopicInput.value = pushConfig.topicName;
    }
  }

  toggleEnabledSwitch.checked = !settings.enabled;
  pausedBannerEl.hidden = Boolean(settings.enabled);
  pollIntervalSelect.value = String(settings.pollIntervalMinutes);
  soundModeSelect.value = settings.soundMode;
  byId('preset').value = selectedPreset(settings);
  byId('codes-only').checked = Boolean(settings.codesOnly);
  feedFilterSelect.value = settings.feedFilter || 'all';
  requireInteractionCheckbox.checked = Boolean(settings.requireInteraction);
  badgeStyleSelect.value = settings.badgeStyle || 'dot';
  timeFormatSelect.value = settings.timeFormat || 'auto';
  senderOnlyBannerCheckbox.checked = Boolean(settings.senderOnlyBanner);
  showOtpBannerCheckbox.checked = settings.showOtpInBanner !== false;
  autoCopyOtpCheckbox.checked = Boolean(settings.autoCopyOtp);

  const tf = settings.timeFormat || 'auto';
  const isSnoozed = Boolean(settings.snoozedUntil && Date.now() < settings.snoozedUntil);
  snoozeBannerEl.hidden = !isSnoozed;
  if (isSnoozed) {
    snoozeTextEl.textContent = `Alerts muted until ${formatShortTime(settings.snoozedUntil, tf)}`;
  }

  const tomorrowOption = muteSelect.querySelector('option[value="tomorrow"]');
  if (tomorrowOption) {
    const eightAm = new Date();
    eightAm.setHours(8, 0, 0, 0);
    tomorrowOption.textContent = `Until ${formatShortTime(eightAm.getTime(), tf)}`;
  }

  // Paint cached inbox immediately without waiting for auth status
  renderAccountSummary(settings, accountStates);
  renderAccounts(settings, accountStates);
  renderEmails(settings, accountStates, lastCheckedAt, lastApiStatus);
  renderMutedSenders(settings);

  // Resolve Gmail API status in parallel and update row actions when ready
  sendBg({ type: 'GET_GMAIL_API_STATUS' })
    .then((apiStatus) => {
      if (!apiStatus?.ok || generation !== refreshGeneration) return;
      const changed =
        apiStatus.connected !== lastApiStatus.connected ||
        apiStatus.connectedEmail !== lastApiStatus.connectedEmail ||
        apiStatus.configured !== lastApiStatus.configured;
      renderApiStatus(apiStatus);
      if (changed) {
        renderEmails(settings, accountStates, lastCheckedAt, apiStatus);
      }
    })
    .catch(() => {});
}



openGmailTopBtn.addEventListener('click', async () => {
  const { settings: storedSettings } = await chrome.storage.local.get('settings');
  const accounts = storedSettings?.accounts || [0];
  const targetIdx = selectedAccountFilter !== 'all' ? selectedAccountFilter : (accounts[0] ?? 0);
  await sendBg({ type: 'OPEN_GMAIL', accountIndex: targetIdx });
  window.close();
});

toggleEnabledSwitch.addEventListener('change', async () => {
  await sendBg({
    type: 'UPDATE_SETTINGS',
    settings: { enabled: !toggleEnabledSwitch.checked }
  });
  await refreshUI();
});

resumeCheckingBtn.addEventListener('click', async () => {
  await sendBg({
    type: 'UPDATE_SETTINGS',
    settings: { enabled: true }
  });
  await refreshUI();
});

checkNowBtn.addEventListener('click', async () => {
  const label = checkNowBtn.querySelector('span');
  checkNowBtn.disabled = true;
  if (label) label.textContent = 'Refreshing...';
  try {
    await sendBg({ type: 'CHECK_NOW' });
    await refreshUI();
  } finally {
    checkNowBtn.disabled = false;
    if (label) label.textContent = 'Refresh';
  }
});

testNotifyBtn.addEventListener('click', async () => {
  const res = await sendBg({ type: 'TEST_NOTIFICATION' });
  testNotifyBtn.textContent = res?.ok ? 'Sent ✓' : 'Failed';
  setTimeout(() => {
    testNotifyBtn.textContent = 'Send test notification';
  }, 1500);
});

muteSelect.addEventListener('change', async () => {
  const val = muteSelect.value;
  let snoozedUntil = 0;
  if (val === 'tomorrow') {
    const next = new Date();
    next.setHours(8, 0, 0, 0);
    if (next.getTime() <= Date.now()) {
      next.setDate(next.getDate() + 1);
    }
    snoozedUntil = next.getTime();
  } else {
    const mins = Number(val);
    if (mins > 0) snoozedUntil = Date.now() + mins * 60 * 1000;
  }

  muteSelect.value = '';
  if (snoozedUntil > 0) {
    await sendBg({ type: 'UPDATE_SETTINGS', settings: { snoozedUntil } });
    await refreshUI();
  }
});

resumeSnoozeBtn.addEventListener('click', async () => {
  await sendBg({
    type: 'UPDATE_SETTINGS',
    settings: { snoozedUntil: 0 }
  });
  await refreshUI();
});

async function runAccountDiscovery() {
  addAccountBtn.disabled = true;
  addAccountBtn.textContent = 'Scanning…';
  accountPickerEl.replaceChildren();

  try {
    const res = await sendBg({ type: 'DISCOVER_GMAIL_ACCOUNTS' });
    if (!res?.ok) {
      const errRow = document.createElement('div');
      errRow.className = 'picker-item';
      const msg = document.createElement('span');
      msg.className = 'subtle error-text';
      msg.textContent = 'Scan failed';
      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'btn-link';
      retryBtn.textContent = 'Retry';
      retryBtn.addEventListener('click', runAccountDiscovery);
      errRow.append(msg, retryBtn);
      accountPickerEl.appendChild(errRow);
    } else if ((res.available || []).length === 0) {
      const msg = document.createElement('div');
      msg.className = 'subtle';
      msg.textContent = 'No additional accounts found.';
      accountPickerEl.appendChild(msg);
    } else {
      for (const acc of res.available) {
        const pickBtn = document.createElement('button');
        pickBtn.type = 'button';
        pickBtn.className = 'picker-item';

        const emailSpan = document.createElement('span');
        emailSpan.textContent = acc.accountLabel;

        const addSpan = document.createElement('span');
        addSpan.className = 'btn-link';
        addSpan.textContent = 'Add';

        pickBtn.append(emailSpan, addSpan);
        pickBtn.addEventListener('click', async () => {
          const { settings: storedSettings } = await chrome.storage.local.get('settings');
          const settings = { ...DEFAULT_SETTINGS, ...(storedSettings || {}) };
          const accounts = settings.accounts || [0];
          if (!accounts.includes(acc.accountIndex)) {
            await sendBg({
              type: 'UPDATE_SETTINGS',
              settings: { accounts: [...accounts, acc.accountIndex] }
            });
          }
          accountPickerEl.hidden = true;
          await refreshUI();
        });
        accountPickerEl.appendChild(pickBtn);
      }
    }
    accountPickerEl.hidden = false;
  } catch {
    const msg = document.createElement('div');
    msg.className = 'subtle error-text';
    msg.textContent = 'Scan failed';
    accountPickerEl.appendChild(msg);
    accountPickerEl.hidden = false;
  } finally {
    addAccountBtn.disabled = false;
    addAccountBtn.textContent = 'Add account';
  }
}

addAccountBtn.addEventListener('click', async () => {
  if (!accountPickerEl.hidden) {
    accountPickerEl.hidden = true;
    return;
  }
  await runAccountDiscovery();
});

pollIntervalSelect.addEventListener('change', async () => {
  await sendBg({
    type: 'UPDATE_SETTINGS',
    settings: { pollIntervalMinutes: Number(pollIntervalSelect.value) }
  });
  await refreshUI();
});

byId('preset').addEventListener('change', async event => {
  const preset = ALERT_PRESETS[event.target.value];
  if (!preset) return;
  try {
    revealed.clear();
    const res = await sendBg({type:'UPDATE_SETTINGS',settings:preset});
    if (!res?.ok) showToast(res?.error || 'Could not apply preset');
  } catch {
    showToast('Could not apply preset');
  } finally {
    await refreshUI();
  }
});

soundModeSelect.addEventListener('change', async () => {
  await sendBg({
    type: 'UPDATE_SETTINGS',
    settings: { soundMode: soundModeSelect.value }
  });
  await refreshUI();
});

feedFilterSelect.addEventListener('change', async () => {
  await sendBg({
    type: 'UPDATE_SETTINGS',
    settings: { feedFilter: feedFilterSelect.value }
  });
  await refreshUI();
});

requireInteractionCheckbox.addEventListener('change', async () => {
  await sendBg({
    type: 'UPDATE_SETTINGS',
    settings: { requireInteraction: requireInteractionCheckbox.checked }
  });
  await refreshUI();
});

badgeStyleSelect.addEventListener('change', async () => {
  await sendBg({
    type: 'UPDATE_SETTINGS',
    settings: { badgeStyle: badgeStyleSelect.value }
  });
  await refreshUI();
});

timeFormatSelect.addEventListener('change', async () => {
  await sendBg({
    type: 'UPDATE_SETTINGS',
    settings: { timeFormat: timeFormatSelect.value }
  });
  await refreshUI();
});

senderOnlyBannerCheckbox.addEventListener('change', async () => {
  await sendBg({
    type: 'UPDATE_SETTINGS',
    settings: { senderOnlyBanner: senderOnlyBannerCheckbox.checked }
  });
  await refreshUI();
});

showOtpBannerCheckbox.addEventListener('change', async () => {
  await sendBg({
    type: 'UPDATE_SETTINGS',
    settings: { showOtpInBanner: showOtpBannerCheckbox.checked }
  });
  await refreshUI();
});

autoCopyOtpCheckbox.addEventListener('change', async () => {
  await sendBg({
    type: 'UPDATE_SETTINGS',
    settings: { autoCopyOtp: autoCopyOtpCheckbox.checked }
  });
  await refreshUI();
});

gmailApiBtn.addEventListener('click', async () => {
  const state = gmailApiBtn.dataset.state;
  lastApiError = '';
  gmailApiErrorEl.hidden = true;
  if (state === 'unconfigured') {
    await chrome.tabs.create({url: 'https://arsxd.github.io/gmail-notifier-extension/#actions'});
  } else if (state === 'connected') {
    await sendBg({ type: 'DISCONNECT_GMAIL_API' });
    previewCache.clear();
    expandedPreviewKeys.clear();
    await refreshUI();
  } else if (state === 'disconnected') {
    gmailApiBtn.disabled = true;
    gmailApiBtn.textContent = 'Connecting…';
    try {
      const res = await sendBg({ type: 'CONNECT_GMAIL_API' });
      if (!res?.ok) lastApiError = connectionMessage(res?.error);
    } catch {
      lastApiError = connectionMessage('');
    } finally {
      gmailApiBtn.disabled = false;
      renderApiStatus(lastApiStatus);
      await refreshUI();
    }
  }
});

let refreshTimer = null;
function scheduleRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    refreshUI();
  }, 50);
}

function updateOsNotificationTip() {
  const tipEl = document.getElementById('notification-os-tip');
  if (!tipEl) return;
  const platform = (navigator.userAgentData?.platform || navigator.platform || '').toLowerCase();
  if (platform.includes('mac')) {
    tipEl.textContent = 'Tip: Enable your browser in System Settings → Notifications.';
  } else if (platform.includes('win')) {
    tipEl.textContent = 'Tip: Enable your browser in Windows Settings → System → Notifications.';
  } else {
    tipEl.textContent = 'Tip: Ensure desktop notifications are enabled in your system settings.';
  }
}

async function refreshIfStaleOnOpen() {
  try {
    const [{ settings: storedSettings, pushConfig, lastPushAt, accountStates }, { lastCheckedAt = 0 }] = await Promise.all([
      chrome.storage.local.get(['settings','pushConfig','lastPushAt','accountStates']),
      chrome.storage.session.get('lastCheckedAt')
    ]);
    const settings = { ...DEFAULT_SETTINGS, ...(storedSettings || {}) };
    if (!settings.enabled) return;
    if (coversSelectedMailbox(settings, pushConfig, lastPushAt, accountStates)) return;
    if (Date.now() - lastCheckedAt < 10_000) return;
    await sendBg({ type: 'CHECK_NOW' });
  } catch {
    // Ignore
  }
}

pushWorkerUrlInput.addEventListener('input', () => { pushStatusEl.textContent = 'Relay: ' + pushWorkerUrlInput.value.trim(); });

pushToggleBtn.addEventListener('click', async () => {
  pushErrorEl.hidden = true;
  if (pushToggleBtn.dataset.state === 'enabled') {
    pushToggleBtn.disabled = true;
    try {
      await sendBg({ type: 'DISABLE_PUSH_WATCH' });
      await refreshUI();
    } finally {
      pushToggleBtn.disabled = false;
    }
    return;
  }

  if (!lastApiStatus.connected) {
    openPreference('actions');
    return;
  }
  const workerUrl = pushWorkerUrlInput.value.trim();
  const vapidPublicKey = pushVapidKeyInput.value.trim();
  const topicName = pushTopicInput.value.trim();
  if (!workerUrl || !vapidPublicKey || !topicName) {
    if (!workerUrl || !vapidPublicKey) byId('relay-config').open = true;
    pushErrorEl.textContent = 'For a private relay, enter your Worker URL, VAPID Public Key and Pub/Sub Topic. Otherwise leave push off.';
    pushErrorEl.hidden = false;
    return;
  }

  if (!/^projects\/[^/\s]+\/topics\/[^/\s]+$/.test(topicName) || topicName.includes('PROJECT_ID')) {
    pushErrorEl.textContent = 'Copy the full name from Google Cloud → Pub/Sub → Topics. It starts with projects/ and includes /topics/.';
    pushErrorEl.hidden = false;
    return;
  }
  const origin = relayOrigin(workerUrl);
  if (!origin) {
    byId('relay-config').open = true;
    pushErrorEl.textContent = 'Enter an HTTPS workers.dev URL without credentials or query parameters.';
    pushErrorEl.hidden = false;
    return;
  }

  const originPattern = origin + "/*";
  pushToggleBtn.disabled = true;
  pushToggleBtn.setAttribute('aria-busy','true');
  try {
    const granted = await chrome.permissions.request({ origins: [originPattern] });
    if (!granted) {
      pushErrorEl.textContent = 'Permission to access the Worker URL was denied.';
      pushErrorEl.hidden = false;
      return;
    }
    const res = await sendBg({
      type: 'ENABLE_PUSH_WATCH',
      config: { workerUrl, vapidPublicKey, topicName }
    });
    if (!res?.ok) {
      pushErrorEl.textContent = res?.error || 'Could not enable Instant Push';
      pushErrorEl.hidden = false;
    } else {
      await refreshUI();
    }
  } catch (error) {
    pushErrorEl.textContent = error.message || 'Could not enable push';
    pushErrorEl.hidden = false;
  } finally {
    pushToggleBtn.removeAttribute('aria-busy');
    pushToggleBtn.disabled = false;
  }
});

function openPreference(target) {
  switchTab(3);
  const panel = byId(target).closest('details.preferences');
  panel.open = true;
  const control = target === 'actions' ? gmailApiBtn : panel.querySelector('summary');
  control.focus({preventScroll:true});
  panel.scrollIntoView({block:'start'});
}

document.addEventListener('DOMContentLoaded', async () => {
  installSettingHelp();
  updateOsNotificationTip();
  const reviews = reviewLink(PUBLISHED_STORE_ID, chrome.runtime.id);
  if (reviews) {
    const link = byId('store-review');
    link.href = reviews;
    link.hidden = false;
  }
  const target = location.hash.slice(1);
  if (['accounts','actions','appearance','delivery','push','notifications','codes'].includes(target)) {
    document.body.classList.add('settings-page');
    openPreference(target);
    await refreshUI();
  } else {
    await refreshUI();
    refreshIfStaleOnOpen();
  }
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (
    (areaName === 'local' && (changes.accountStates || changes.settings || changes.pushConfig || changes.lastPushAt)) ||
    (areaName === 'session' && (changes.lastCheckedAt || changes.resolvedCodes))
  ) {
    scheduleRefresh();
  }
});

function applyPreferences(settings, states, config, lastPush, lastSync, alarm) {
  const root=document.documentElement;
  root.dataset.theme=settings.theme;
  root.dataset.glass=String(settings.glass);
  root.dataset.density=settings.density;
  for (const id of ['density','theme']) byId(id).value=settings[id];
  for (const id of ['maskCodes','clearClipboard','pwaBadge','groupThreads','glass']) byId(id).checked=settings[id];
  const date = value => value ? new Date(value).toLocaleString(undefined,{dateStyle:'short',timeStyle:'medium'}) : '—';
  const period = alarm?.periodInMinutes;
  const covered = coversSelectedMailbox(settings,config,lastPush,states);
  const interval = !settings.enabled ? 'Paused' : !period ? 'Not scheduled' :
    period === 0.5 ? '30 seconds' : period + ' min';
  byId('poll-help').textContent = !settings.enabled ? 'Background checks are paused.' :
    covered ? 'Push is active. Chrome also checks at the active interval above. Your backup interval takes over if push stops working.' :
    'The backup interval applies when push is unavailable or multiple accounts are selected.';
  const status = !settings.enabled ? 'Paused' : !config?.enabled ? 'Scheduled checks' :
    config.lastError ? 'Push error' : pushConfirmed(config,lastPush) ? 'Push received' : 'Waiting for push';
  lastCheckedEl.dataset.health = !settings.enabled || config?.lastError ? 'warn' :
    pushConfirmed(config,lastPush) ? 'ok' : 'idle';
  lastCheckedEl.title=status;
  const values = [
    ['Status', status],['Last sync',date(lastSync || Math.max(0,...Object.values(states).map(s=>s.lastSuccessAt||0)))],
    ['Active interval',interval],['Next scheduled check',date(alarm?.scheduledTime)]
  ];
  if (config?.enabled) {
    values.push(['Watched account',config.email],['Last push',date(lastPush)],['Next renewal',date(config.renewAt)]);
  }
  byId('health').replaceChildren(...values.flatMap(([name,value])=>{
    const term=document.createElement('dt');
    const detail=document.createElement('dd');
    term.textContent=name;
    detail.textContent=value;
    return [term,detail];
  }));
  byId('repair').hidden=!config?.enabled;
}

for (const id of ['theme','density','groupThreads','pwaBadge','maskCodes','clearClipboard','glass','codes-only']) {
  const control=byId(id);
  control.addEventListener('change',async()=>{
    const value=control.type==='checkbox' ? control.checked : control.value;
    try {
      if (id==='clearClipboard' && value && !await chrome.permissions.request({permissions:['clipboardRead']})) {
        showToast('Clipboard clearing stayed off. Permission was declined.');
        return;
      }
      if (id==='maskCodes') revealed.clear();
      const res=await sendBg({type:'UPDATE_SETTINGS',settings:{[id === 'codes-only' ? 'codesOnly' : id]:value}});
      if (!res?.ok) showToast(res?.error || 'Could not update settings');
      else if (id==='clearClipboard' && !value) await chrome.permissions.remove({permissions:['clipboardRead']});
    } catch {
      showToast('Could not update permission');
    } finally {
      await refreshUI();
    }
  });
}

chrome.commands.getAll().then(commands=>{
  const key=commands.find(c=>c.name==='copy-latest-code')?.shortcut;
  byId('shortcut').textContent=key ? `Copy latest code with ${key} · recent unread mail only` :
    'Assign Copy latest code in Chrome’s extension shortcuts.';
});

byId('repair').addEventListener('click',async()=>{
  const button=byId('repair');
  button.disabled=true;
  try {
    const res=await sendBg({type:'RESTORE_PUSH'});
    showToast(res?.ok ? 'Watch renewed. Waiting for push confirmation.' : res?.error || 'Reconnect failed');
    await refreshUI();
  } finally { button.disabled=false; }
});

byId('diagnostics').addEventListener('click',async()=>{
  const [alarms,permission,subscription] = await Promise.all([
    chrome.alarms.getAll(),chrome.notifications.getPermissionLevel(),
    navigator.serviceWorker.ready.then(reg=>reg.pushManager.getSubscription()).catch(()=>null)
  ]);
  const has=name=>alarms.some(a=>a.name===name);
  byId('diagnostic-output').textContent=[
    permission === 'granted' ? 'Chrome allows alerts' : 'Chrome blocks alerts',
    has('poll-gmail-feeds') ? 'Inbox checks scheduled' : 'No inbox checks scheduled',
    has('renew-gmail-watch') ? 'Push renewal scheduled' : 'No push renewal scheduled',
    subscription ? 'Browser registered for push' : 'Browser not registered for push'
  ].join(' · ');
});
