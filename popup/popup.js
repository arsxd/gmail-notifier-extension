import { classifyEmail } from '../lib/otp.js';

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
const gmailApiPanelEl = document.getElementById('gmail-api-panel');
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

const DEFAULT_VAPID_PUBLIC_KEY =
  'BPZbGs8L-nl85aFLjp1kJhJChl08S3hMP947jk4vyfYU0ZpJ7YWS7R8McRSSqZkRwrtzOnNx-n2XfkP4KnCx0Nw';
const DEFAULT_PUSH_WORKER_URL = 'https://gmail-notifier-push-relay.arshadmdvr.workers.dev';

const AVATAR_COLORS = [
  '#D93025', '#1A73E8', '#188038', '#E37400',
  '#8430CE', '#007B83', '#C5221F', '#3F51B5'
];

const DEFAULT_SETTINGS = {
  enabled: true,
  pollIntervalMinutes: 0.5,
  soundMode: 'gmail',
  feedFilter: 'all',
  requireInteraction: false,
  badgeStyle: 'dot',
  timeFormat: 'auto',
  senderOnlyBanner: false,
  showOtpInBanner: true,
  autoCopyOtp: false,
  accounts: [0],
  maxNotificationsPerBatch: 3,
  mutedSenders: [],
  snoozedUntil: 0
};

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
  return chrome.runtime.sendMessage(message);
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

function switchTab(tabName, moveFocus = false) {
  const isInbox = tabName === 'inbox';
  tabInboxBtn.setAttribute('aria-selected', String(isInbox));
  tabSettingsBtn.setAttribute('aria-selected', String(!isInbox));
  viewInboxEl.hidden = !isInbox;
  viewSettingsEl.hidden = isInbox;
  if (moveFocus) {
    (isInbox ? tabInboxBtn : tabSettingsBtn).focus();
  }
}

for (const tabBtn of [tabInboxBtn, tabSettingsBtn]) {
  tabBtn.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const next = tabBtn === tabInboxBtn ? 'settings' : 'inbox';
      switchTab(next, true);
    }
  });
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
  const configuredAccounts = settings.accounts || [0];
  const configuredKeys = new Set(configuredAccounts.map(String));
  const activeStates = Object.entries(accountStates)
    .filter(([k]) => configuredKeys.has(k))
    .map(([, v]) => v);
  const scopedStates = selectedAccountFilter === 'all'
    ? activeStates
    : activeStates.filter((s) => s.accountIndex === selectedAccountFilter);

  const allEmails = [];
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
        allEmails.push({
          ...email,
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

  allEmails.sort((a, b) => new Date(b.issued || 0) - new Date(a.issued || 0));

  const sig = JSON.stringify({
    ids: allEmails.map((e) => `${e.accountIndex}:${e.id}:${e.title}`),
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
    return;
  }
  lastEmailsSignature = sig;

  emailsListEl.replaceChildren();

  if (allEmails.length === 0) {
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
      empty.textContent = 'All caught up — no unread messages.';
    }
    emailsListEl.appendChild(empty);
    return;
  }

  allEmails.forEach((email, rowIndex) => {
    const li = document.createElement('li');
    li.className = 'email-row';

    const contentWrap = document.createElement('div');
    contentWrap.className = 'email-content';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'email-item';

    const avatar = document.createElement('div');
    avatar.className = 'email-avatar';
    avatar.style.backgroundColor = pickColor(email.authorEmail || email.authorName);
    avatar.textContent = getInitials(email.authorName);

    const body = document.createElement('div');
    body.className = 'email-body';

    const top = document.createElement('div');
    top.className = 'email-top';

    const sender = document.createElement('div');
    sender.className = 'email-sender';
    sender.textContent = email.authorName;

    const time = document.createElement('div');
    time.className = 'email-time';
    time.textContent = formatRelativeTime(email.issued);

    top.append(sender, time);

    const subject = document.createElement('div');
    subject.className = 'email-subject';
    subject.textContent = email.title;

    body.append(top, subject);

    if (email.summary) {
      const snippet = document.createElement('div');
      snippet.className = 'email-snippet';
      snippet.textContent = email.summary;
      body.appendChild(snippet);
    }

    btn.title = email.summary ? `${email.title}\n\n${email.summary}` : email.title;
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

    const { kind, otp, amount } = classifyEmail(email.title, email.summary);
    if (kind === 'otp' && otp) {
      const otpBtn = document.createElement('button');
      otpBtn.type = 'button';
      otpBtn.className = 'otp-copy-pill';
      otpBtn.textContent = `Copy ${otp}`;
      otpBtn.title = `Copy OTP ${otp}`;
      otpBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(otp);
          otpBtn.textContent = 'Copied ✓';
        } catch {
          otpBtn.textContent = 'Copy failed';
        }
        setTimeout(() => {
          otpBtn.textContent = `Copy ${otp}`;
        }, 1500);
      });
      tagsGroup.appendChild(otpBtn);
    } else if (kind !== 'default') {
      const tagLabels = {
        security: 'Security',
        statement: 'Statement',
        transaction: amount || 'Txn',
        calendar: 'Invite',
        delivery: 'Delivery'
      };
      const tag = document.createElement('span');
      tag.className = `cat-pill cat-${kind}`;
      tag.textContent = tagLabels[kind] || kind;
      tagsGroup.appendChild(tag);
    }

    if (multiAccount) {
      const accountTag = document.createElement('span');
      accountTag.className = 'email-account-tag';
      accountTag.textContent = abbreviateEmail(email.accountLabel, 22);
      accountTag.title = email.accountLabel;
      tagsGroup.appendChild(accountTag);
    }

    const actionsWrap = document.createElement('div');
    actionsWrap.className = 'row-actions';

    const rowMatchesConnected =
      apiStatus.connected &&
      apiStatus.connectedEmail &&
      (email.accountLabel || '').toLowerCase() === apiStatus.connectedEmail.toLowerCase();
    const rowKey = `${email.accountIndex}:${email.id}`;
    const previewBox = document.createElement('div');
    previewBox.className = 'email-preview';
    previewBox.hidden = true;

    if (rowMatchesConnected) {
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
              if (previewCache.size > 40) previewCache.clear();
              previewCache.set(rowKey, text);
            }
            if (expandedPreviewKeys.has(rowKey)) {
              previewBox.textContent = text;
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
      readBtn.title = 'Mark as read in Gmail';
      readBtn.setAttribute('aria-label', `Mark ${email.title} as read`);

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
        pendingRowFocusIndex = rowIndex;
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
      archiveBtn.title = 'Archive in Gmail';
      archiveBtn.setAttribute('aria-label', `Archive ${email.title}`);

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
        pendingRowFocusIndex = rowIndex;
        const res = await sendBg({ type: 'ARCHIVE_EMAIL', email });
        if (res?.ok) {
          showToast('Archived', 'Undo', async () => {
            pendingRowFocusIndex = rowIndex;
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
      deleteBtn.title = 'Delete (Move to Trash)';
      deleteBtn.setAttribute('aria-label', `Delete ${email.title}`);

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
        pendingRowFocusIndex = rowIndex;
        const res = await sendBg({ type: 'TRASH_EMAIL', email });
        if (res?.ok) {
          showToast('Moved to Trash', 'Undo', async () => {
            pendingRowFocusIndex = rowIndex;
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
      moreBtn.className = 'quick-action-btn';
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
      muteItem.textContent = 'Mute this sender';
      muteItem.addEventListener('click', async () => {
        menu.hidden = true;
        moreBtn.setAttribute('aria-expanded', 'false');
        const sender = email.authorEmail.toLowerCase();
        const res = await sendBg({ type: 'MUTE_SENDER', email: sender });
        if (res?.ok) {
          showToast('Sender muted', 'Undo', async () => {
            await sendBg({ type: 'UNMUTE_SENDER', email: sender });
            await refreshUI();
          });
          await refreshUI();
        } else {
          showToast(res?.error || 'Could not mute sender');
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
    emailsListEl.appendChild(li);
  });

  if (filteredUnread > allEmails.length) {
    const targetAcc = selectedAccountFilter !== 'all' ? selectedAccountFilter : (configuredAccounts[0] ?? 0);
    const moreLi = document.createElement('li');
    const moreBtn = document.createElement('button');
    moreBtn.type = 'button';
    moreBtn.className = 'more-unread-btn';
    moreBtn.textContent = `Showing latest ${allEmails.length} of ${filteredUnread} unread · Open Gmail ↗`;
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

  if (apiStatus.connected) {
    lastApiError = '';
  }
  if (!apiStatus.connected && lastApiError) {
    gmailApiErrorEl.textContent = lastApiError;
    gmailApiErrorEl.hidden = false;
  } else {
    gmailApiErrorEl.hidden = true;
  }

  if (!apiStatus.configured) {
    gmailApiStatusEl.textContent = 'Add your Google OAuth Client ID in manifest.json to enable.';
    gmailApiBtn.textContent = 'Setup';
    gmailApiBtn.dataset.state = 'unconfigured';
    gmailApiIdEl.hidden = false;
    gmailApiIdEl.textContent = `Extension ID: ${apiStatus.extensionId}`;
  } else if (apiStatus.connected) {
    gmailApiStatusEl.textContent = apiStatus.connectedEmail
      ? `Connected as ${apiStatus.connectedEmail}. Mark messages as read or archive them from this popup.`
      : 'Connected. Mark messages as read or archive them from this popup.';
    gmailApiBtn.textContent = 'Disconnect';
    gmailApiBtn.dataset.state = 'connected';
    gmailApiIdEl.hidden = true;
  } else {
    gmailApiStatusEl.textContent = 'Mark messages as read or archive them from this popup.';
    gmailApiBtn.textContent = 'Connect Gmail';
    gmailApiBtn.dataset.state = 'disconnected';
    gmailApiIdEl.hidden = true;
  }
}

async function refreshUI() {
  const [{ settings: storedSettings, accountStates = {}, pushConfig = null }, { lastCheckedAt = 0 }] =
    await Promise.all([
      chrome.storage.local.get(['settings', 'accountStates', 'pushConfig']),
      chrome.storage.session.get('lastCheckedAt')
    ]);
  const settings = { ...DEFAULT_SETTINGS, ...(storedSettings || {}) };

  if (pushConfig?.enabled) {
    pushToggleBtn.textContent = 'Disable';
    pushToggleBtn.dataset.state = 'enabled';
    pushStatusEl.textContent = `Active for ${pushConfig.email || 'connected account'} (auto-renews every 6 days).`;
    pushFieldsEl.hidden = true;
  } else {
    pushToggleBtn.textContent = 'Enable';
    pushToggleBtn.dataset.state = 'disabled';
    pushStatusEl.textContent = 'Optional sub-second alerts via your Cloudflare Worker + Pub/Sub relay.';
    pushFieldsEl.hidden = false;
    if (!pushVapidKeyInput.value) {
      pushVapidKeyInput.value = pushConfig?.vapidPublicKey || DEFAULT_VAPID_PUBLIC_KEY;
    }
    if (!pushWorkerUrlInput.value) {
      pushWorkerUrlInput.value = pushConfig?.workerUrl || DEFAULT_PUSH_WORKER_URL;
    }
    if (!pushTopicInput.value && pushConfig?.topicName) {
      pushTopicInput.value = pushConfig.topicName;
    }
  }

  toggleEnabledSwitch.checked = !settings.enabled;
  pausedBannerEl.hidden = Boolean(settings.enabled);
  pollIntervalSelect.value = String(settings.pollIntervalMinutes);
  soundModeSelect.value = settings.soundMode;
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
      if (!apiStatus) return;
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

tabInboxBtn.addEventListener('click', () => switchTab('inbox'));
tabSettingsBtn.addEventListener('click', () => switchTab('settings'));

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
  if (state === 'connected') {
    await sendBg({ type: 'DISCONNECT_GMAIL_API' });
    await refreshUI();
  } else if (state === 'disconnected') {
    const res = await sendBg({ type: 'CONNECT_GMAIL_API' });
    if (!res?.ok) {
      lastApiError = res?.error || 'Could not connect Gmail';
    }
    await refreshUI();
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
    const [{ settings: storedSettings }, { lastCheckedAt = 0 }] = await Promise.all([
      chrome.storage.local.get('settings'),
      chrome.storage.session.get('lastCheckedAt')
    ]);
    const settings = { ...DEFAULT_SETTINGS, ...(storedSettings || {}) };
    if (!settings.enabled) return;
    if (Date.now() - lastCheckedAt < 10_000) return;
    await sendBg({ type: 'CHECK_NOW' });
  } catch {
    // Ignore
  }
}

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

  const workerUrl = pushWorkerUrlInput.value.trim();
  const vapidPublicKey = pushVapidKeyInput.value.trim();
  const topicName = pushTopicInput.value.trim();
  if (!workerUrl || !vapidPublicKey || !topicName) {
    pushErrorEl.textContent = 'Enter Worker URL, VAPID Public Key, and Pub/Sub Topic.';
    pushErrorEl.hidden = false;
    return;
  }

  let originPattern = '';
  try {
    originPattern = `${new URL(workerUrl).origin}/*`;
  } catch {
    pushErrorEl.textContent = 'Enter a valid https:// Worker URL.';
    pushErrorEl.hidden = false;
    return;
  }

  pushToggleBtn.disabled = true;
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
  } finally {
    pushToggleBtn.disabled = false;
  }
});

document.addEventListener('DOMContentLoaded', async () => {
  updateOsNotificationTip();
  await refreshUI();
  refreshIfStaleOnOpen();
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (
    (areaName === 'local' && (changes.accountStates || changes.settings)) ||
    (areaName === 'session' && changes.lastCheckedAt)
  ) {
    scheduleRefresh();
  }
});
