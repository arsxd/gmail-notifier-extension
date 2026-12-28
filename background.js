import { relayOrigin } from './lib/relay-url.js';
import { rememberCode, applyResolvedCodes } from './lib/resolved-codes.js';
import { newestCode, copyDeadline } from './lib/inbox.js';
import { DEFAULT_SETTINGS } from './lib/settings.js';
import { pollPeriod, coversSelectedMailbox, renewalTime } from './lib/push-health.js';
import { parseGmailAtom } from './lib/atom-parser.js';
import {
  createSenderAvatarUrl,
  createSmartBadgeUrl,
  createToolbarIconSet
} from './lib/avatar.js';
import {
  archiveEmail,
  disconnectAuth,
  fetchFullEmailText, fetchMessageBody,
  fetchUnreadViaApi,
  syncHistory,
  getAuthToken,
  getConnectedEmail,
  isOAuthConfigured,
  markEmailAsRead,
  startGmailWatch,
  stopGmailWatch,
  trashEmail,
  unarchiveEmail,
  untrashEmail
} from './lib/gmail-api.js';
import { buildEmailNotificationOptions } from './lib/notification.js';
import { detectOtp, extractOtpCode, looksLikeOtpEmail } from './lib/otp.js';

const CLEAR_CLIPBOARD = 'expire-copied-otp';
const ALARM_NAME = 'poll-gmail-feeds';
const WATCH_ALARM_NAME = 'renew-gmail-watch';
const MAX_SEEN_IDS = 200;
const MAX_RECENT_EMAILS = 20;
const INSTANT_CHECK_COOLDOWN_MS = 3000;
const DEDUP_TTL_MS = 10 * 60 * 1000;
const MAX_NOTIFY_AGE_MS = 15 * 60 * 1000;
const OFFSCREEN_PATH = 'offscreen/offscreen.html';

/**
 * Build a normalized deduplication key for an email to avoid duplicate alerts between
 * instant DOM detection and Atom feed polling.
 */
function makeDedupKey(accountIndex, {authorEmail, title, summary}) {
  const normEmail = (authorEmail || '').trim().toLowerCase();
  const normTitle = (title || '').replace(/\s+/g, ' ').trim().toLowerCase();
  return JSON.stringify([accountIndex, normEmail, normTitle, extractOtpCode(title, summary)]);
}

async function resolveEntryWithOtpFallback(entry, apiConnected, accountLabel = '') {
  if (!apiConnected || !looksLikeOtpEmail(entry.title, entry.summary)) return entry;
  if (detectOtp(entry.title, entry.summary)?.autoCopy) return entry;

  try {
    const {text, id} = await fetchMessageBody(entry, accountLabel);
    if (!text) return entry;
    const match = detectOtp(entry.title, text);
    if (!match?.code) return entry;
    const resolved = { ...entry, summary:text };
    await enqueueLocalUpdate(() => rememberCode(accountLabel, [entry.id, id], match, copyDeadline(resolved)))
      .catch(() => {}); // Cache failure must not suppress the alert.
    return resolved;
  } catch {
    return entry;
  }
}

function removeEmailFromState(email, settings) {
  return enqueueLocalUpdate(() => removeCachedMessage(email, settings));
}

async function removeCachedMessage(email, settings) {
  const key = String(email.accountIndex ?? 0);
  const { accountStates = {} } = await chrome.storage.local.get('accountStates');
  if (!accountStates[key]) return;

  const current = accountStates[key].recentEmails || [];
  const nextEmails = current.filter(e => e.id !== email.id);
  if (nextEmails.length === current.length) return;
  accountStates[key] = {
    ...accountStates[key],
    unreadCount: Math.max(0, (accountStates[key].unreadCount || 1) - 1),
    recentEmails: nextEmails
  };
  await chrome.storage.local.set({ accountStates });
  const isSnoozed = Boolean(settings.snoozedUntil && Date.now() < settings.snoozedUntil);
  await updateBadge(accountStates, settings.enabled, isSnoozed, settings.badgeStyle || 'dot');
}

const iconCache = new Map();
function cachedIcon(key, draw) {
  if (!iconCache.has(key)) {
    if (iconCache.size >= 48) iconCache.delete(iconCache.keys().next().value);
    iconCache.set(key, draw());
  }
  return iconCache.get(key);
}

async function getNotificationIconUrl(notifOpts, authorName, authorEmail) {
  const kind = notifOpts.iconKind || notifOpts.kind;
  if (kind && kind !== 'default' && kind !== 'otp') {
    return cachedIcon(kind, () => createSmartBadgeUrl(kind));
  }
  return cachedIcon(JSON.stringify([authorName,authorEmail]), () => createSenderAvatarUrl(authorName, authorEmail));
}

/**
 * Count-based instant-DOM deduplication so 2 same-subject instant alerts
 * both get consumed cleanly on the next poll without suppressing a 3rd email.
 */
async function consumeInstantDedup(key) {
  const { recentInstantKeys = {} } = await chrome.storage.session.get('recentInstantKeys');
  const now = Date.now();
  const entry = recentInstantKeys[key];
  if (entry && now - entry.ts < DEDUP_TTL_MS && entry.count > 0) {
    entry.count -= 1;
    if (entry.count <= 0) {
      delete recentInstantKeys[key];
    }
    await chrome.storage.session.set({ recentInstantKeys });
    return true;
  }
  return false;
}

async function recordInstantDedup(key) {
  const { recentInstantKeys = {} } = await chrome.storage.session.get('recentInstantKeys');
  const now = Date.now();
  for (const k of Object.keys(recentInstantKeys)) {
    if (now - (recentInstantKeys[k]?.ts || 0) >= DEDUP_TTL_MS) {
      delete recentInstantKeys[k];
    }
  }
  const prev = recentInstantKeys[key];
  recentInstantKeys[key] = { count: (prev?.count || 0) + 1, ts: now };
  await chrome.storage.session.set({ recentInstantKeys });
}

async function recordPolledDedup(key) {
  const { recentPolledKeys = {} } = await chrome.storage.session.get('recentPolledKeys');
  const now = Date.now();
  for (const k of Object.keys(recentPolledKeys)) {
    if (now - (recentPolledKeys[k]?.ts || 0) >= DEDUP_TTL_MS) {
      delete recentPolledKeys[k];
    }
  }
  const prev = recentPolledKeys[key];
  recentPolledKeys[key] = { count: (prev?.count || 0) + 1, ts: now };
  await chrome.storage.session.set({ recentPolledKeys });
}

async function consumePolledDedup(key) {
  const { recentPolledKeys = {} } = await chrome.storage.session.get('recentPolledKeys');
  const now = Date.now();
  const entry = recentPolledKeys[key];
  if (entry && now - entry.ts < DEDUP_TTL_MS && entry.count > 0) {
    entry.count -= 1;
    if (entry.count <= 0) {
      delete recentPolledKeys[key];
    }
    await chrome.storage.session.set({ recentPolledKeys });
    return true;
  }
  return false;
}

/**
 * Claim a unique row observation across open Gmail tabs so two tabs reporting
 * the same unread row never fire duplicate alerts.
 */
async function claimInstantRow(rowClaimKey) {
  const { recentInstantRows = {} } = await chrome.storage.session.get('recentInstantRows');
  const now = Date.now();
  for (const k of Object.keys(recentInstantRows)) {
    if (now - recentInstantRows[k] >= DEDUP_TTL_MS) {
      delete recentInstantRows[k];
    }
  }
  if (recentInstantRows[rowClaimKey]) {
    return false;
  }
  recentInstantRows[rowClaimKey] = now;
  await chrome.storage.session.set({ recentInstantRows });
  return true;
}

/**
 * Verify that an account index is selected, has a known email address, and matches
 * the currently authorized Gmail API account before performing any mailbox mutation.
 */
async function verifyAuthorizedMailbox(accountIndex, interactive = false) {
  const settings = await getSettings();
  const configuredAccounts = Array.isArray(settings.accounts) && settings.accounts.length > 0
    ? settings.accounts
    : [0];
  if (!configuredAccounts.includes(accountIndex)) {
    return { ok: false, error: 'Account is not selected in Settings' };
  }

  const { accountStates = {} } = await chrome.storage.local.get('accountStates');
  const accountLabel = accountStates[String(accountIndex)]?.accountLabel || '';
  if (!accountLabel.includes('@')) {
    return { ok: false, error: 'Account email is not known yet — refresh first' };
  }

  if (!isOAuthConfigured()) {
    return { ok: false, needsSetup: true, error: 'Add your Google OAuth Client ID in manifest.json' };
  }

  const connectedEmail = await getConnectedEmail(interactive);
  if (!connectedEmail) {
    return { ok: false, error: 'Connect Gmail API in Settings first' };
  }

  if (accountLabel.toLowerCase() !== connectedEmail.toLowerCase()) {
    return {
      ok: false,
      error: `Gmail API is connected to ${connectedEmail}, not ${accountLabel}`
    };
  }

  return { ok: true, accountLabel, connectedEmail };
}

export { DEFAULT_SETTINGS };

/**
 * Read settings merged with defaults.
 * @returns {Promise<typeof DEFAULT_SETTINGS>}
 */
async function getSettings() {
  const { settings } = await chrome.storage.local.get('settings');
  return { ...DEFAULT_SETTINGS, ...(settings || {}) };
}

/**
 * Ensure the polling alarm matches current settings.
 */
async function syncAlarm() {
  const { settings: stored, pushConfig, lastPushAt, accountStates } =
    await chrome.storage.local.get(['settings', 'pushConfig', 'lastPushAt', 'accountStates']);
  const settings = { ...DEFAULT_SETTINGS, ...(stored || {}) };
  await chrome.alarms.clear(ALARM_NAME);
  if (settings.enabled) {
    const period = pollPeriod(settings, pushConfig, lastPushAt, accountStates);
    await chrome.alarms.create(ALARM_NAME, { delayInMinutes: period, periodInMinutes: period });
  }
}

async function ensureAlarmActive() {
  const { settings: stored, pushConfig, lastPushAt, accountStates } = await chrome.storage.local.get(['settings', 'pushConfig', 'lastPushAt', 'accountStates']);
  const settings = { ...DEFAULT_SETTINGS, ...(stored || {}) };
  if (!settings.enabled) return;
  const existing = await chrome.alarms.get(ALARM_NAME);
  const expectedPeriod = pollPeriod(settings, pushConfig, lastPushAt, accountStates);
  if (!existing || existing.periodInMinutes !== expectedPeriod) {
    await syncAlarm();
  }
}

/**
 * Extract readable account label from Gmail Atom feed title.
 * Example: "Gmail - Inbox for alice@gmail.com" -> "alice@gmail.com"
 * @param {string} feedTitle
 * @param {number} accountIndex
 * @returns {string}
 */
function extractAccountLabel(feedTitle, accountIndex) {
  const match = feedTitle.match(/for\s+([^\s]+@[^\s]+)/i);
  if (match) return match[1];
  return `Account /u/${accountIndex}`;
}

/**
 * Ensure offscreen document exists for audio chime playback and clipboard copy.
 */
function browserSupport() {
  return {
    oauth: typeof chrome.identity?.getAuthToken === 'function',
    backgroundCopy: typeof chrome.offscreen?.createDocument === 'function' &&
      typeof chrome.runtime.getContexts === 'function',
    push: Boolean(self.registration?.pushManager)
  };
}

let offscreenReady;
function ensureOffscreenDocument() {
  if (!browserSupport().backgroundCopy) throw new Error('Offscreen documents are unavailable');
  if (!offscreenReady) {
    offscreenReady = (async () => {
      const contexts = await chrome.runtime.getContexts({
        contextTypes: ['OFFSCREEN_DOCUMENT'],
        documentUrls: [chrome.runtime.getURL(OFFSCREEN_PATH)]
      });
      if (!contexts.length) {
        await chrome.offscreen.createDocument({
          url: OFFSCREEN_PATH,
          reasons: ['AUDIO_PLAYBACK', 'CLIPBOARD'],
          justification: 'Play notification chimes and copy OTP codes to the clipboard.'
        });
      }
    })().finally(() => { offscreenReady = null; });
  }
  return offscreenReady;
}

async function playChimeSound(accountIndex = 0, soundMode = 'chime') {
  try {
    await ensureOffscreenDocument();
    await chrome.runtime.sendMessage({ type: 'PLAY_CHIME', accountIndex, soundMode });
  } catch (err) {
    console.warn('Could not play chime:', err);
  }
}

async function copyToClipboard(text) {
  try {
    await ensureOffscreenDocument();
    const res = await chrome.runtime.sendMessage({ type: 'COPY_TEXT', text });
    if (!res?.ok) return false;
  } catch (err) {
    console.warn('Could not copy OTP:', err);
    return false;
  }
  await scheduleClipboardCleanup(text);
  return true;
}

async function scheduleClipboardCleanup(text) {
  try {
    if ((await getSettings()).clearClipboard) {
      const when = Date.now() + 60_000;
      await chrome.storage.session.set({copiedCode: {text, when}});
      await chrome.alarms.create(CLEAR_CLIPBOARD, {when});
    }
  } catch (err) {
    console.warn('Could not schedule clipboard cleanup:', err);
  }
}

async function expireClipboard() {
  const {copiedCode} = await chrome.storage.session.get('copiedCode');
  if (!copiedCode || copiedCode.when > Date.now()) return;
  await chrome.storage.session.remove('copiedCode');
  if (!(await getSettings()).clearClipboard ||
      !(await chrome.permissions.contains({permissions:['clipboardRead']}))) return;
  await ensureOffscreenDocument();
  await chrome.runtime.sendMessage({type:'CLEAR_MATCHING_CODE', text:copiedCode.text});
}

chrome.commands?.onCommand.addListener(async command => {
  if (command !== 'copy-latest-code') return;
  const settings = await getSettings();
  const {accountStates = {}} = await chrome.storage.local.get('accountStates');
  applyResolvedCodes(accountStates, (await chrome.storage.session.get("resolvedCodes")).resolvedCodes);
  const emails = settings.accounts.flatMap(idx => accountStates[idx]?.recentEmails || []);
  const latest = newestCode(emails.filter(e => !settings.mutedSenders.includes(e.authorEmail?.toLowerCase())));
  const copied = latest && await copyToClipboard(latest.code);
  await chrome.notifications.create('copy-result', {
    type:'basic', iconUrl:'icons/icon-128.png', title:'Heads Up for Gmail', silent:true,
    message:copied ? 'Recent code copied' : latest ? 'Could not copy code' : 'No recent unread code'
  });
});

/**
 * Create a native macOS notification via chrome.notifications.
 * @param {{ id: string, title: string, message: string, contextMessage?: string, url: string, accountIndex: number, soundMode: string }} opts
 */
async function showNotification({
  id,
  title,
  message,
  contextMessage,
  url,
  accountIndex,
  soundMode,
  iconUrl,
  requireInteraction = false,
  senderEmail = '',
  otp = '',
  otpCopied = false,
  codeDeadline,
  apiButtons = false,
  buttons,
  stableNotificationId = ''
}) {
  if (!browserSupport().backgroundCopy && (soundMode === 'chime' || soundMode === 'gmail')) {
    soundMode = 'system';
  }
  const notificationId =
    stableNotificationId ||
    `gmail_${accountIndex}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  await enqueueLocalUpdate(async () => {
    const { notificationMap = {} } = await chrome.storage.local.get('notificationMap');
    notificationMap[notificationId] = { createdAt: Date.now(), url, accountIndex, emailId: id, senderEmail, otp, otpCopied, codeDeadline, apiButtons };

    const keys = Object.keys(notificationMap);
    if (keys.length > 50) {
      // Chrome storage can return object keys in lexical order.
      keys.sort((a, b) => (notificationMap[a].createdAt || 0) - (notificationMap[b].createdAt || 0));
      for (const oldKey of keys.filter(k => k !== notificationId).slice(0, keys.length - 50)) {
        delete notificationMap[oldKey];
      }
    }
    await chrome.storage.local.set({ notificationMap });
  });

  const createOptions = {
    type: 'basic',
    iconUrl: iconUrl || chrome.runtime.getURL('icons/icon-128.png'),
    title: title || 'New Gmail',
    message: message || '(No subject)',
    contextMessage: contextMessage || '',
    priority: 2,
    requireInteraction,
    silent: soundMode !== 'system'
  };

  if (chrome.notifications.onButtonClicked && Array.isArray(buttons) && buttons.length > 0) {
    createOptions.buttons = buttons;
  }

  try {
    await chrome.notifications.create(notificationId, createOptions);
  } catch {
    // Fallback for Linux/Windows notification daemons that reject data URLs or action buttons
    const fallbackOptions = {
      ...createOptions,
      iconUrl: chrome.runtime.getURL('icons/icon-128.png')
    };
    delete fallbackOptions.buttons;
    try {
      await chrome.notifications.create(notificationId, fallbackOptions);
    } catch (error) {
      await forgetNotification(notificationId);
      throw error;
    }
  }

  if (soundMode === 'chime' || soundMode === 'gmail') {
    await playChimeSound(accountIndex, soundMode);
  }
}

/**
 * Build the Gmail Atom feed URL for an account index and filter mode.
 * @param {number} accountIndex
 * @param {string} feedFilter
 * @returns {string}
 */
function getFeedUrl(accountIndex, feedFilter) {
  const base = `https://mail.google.com/mail/u/${accountIndex}/feed/atom`;
  if (feedFilter === 'primary') return `${base}/%5Esmartlabel_personal`;
  if (feedFilter === 'important') return `${base}/important`;
  return base;
}

/**
 * Fetch and parse the Atom feed for a single Gmail account index.
 * @param {number} accountIndex
 * @param {string} feedFilter
 * @returns {Promise<{ status: string, unreadCount: number, accountLabel: string, entries: Array, error?: string }>}
 */
async function fetchAccountFeed(accountIndex, feedFilter = 'all') {
  const feedUrl = getFeedUrl(accountIndex, feedFilter);

  try {
    const response = await fetch(feedUrl, {
      credentials: 'include',
      cache: 'no-store'
    });

    if (response.status === 401 || response.status === 403 || response.url.includes('accounts.google.com')) {
      return {
        status: 'signed_out',
        unreadCount: 0,
        accountLabel: `Account /u/${accountIndex}`,
        entries: [],
        error: 'Not signed in to this account in Chrome'
      };
    }

    if (!response.ok) {
      return {
        status: 'error',
        unreadCount: 0,
        accountLabel: `Account /u/${accountIndex}`,
        entries: [],
        error: `HTTP ${response.status}`
      };
    }

    const xml = await response.text();
    if (!xml.includes('<feed')) {
      return {
        status: 'signed_out',
        unreadCount: 0,
        accountLabel: `Account /u/${accountIndex}`,
        entries: [],
        error: 'Unexpected response (sign in may be required)'
      };
    }

    const parsed = parseGmailAtom(xml, accountIndex);
    return {
      status: 'ok',
      unreadCount: parsed.unreadCount,
      accountLabel: extractAccountLabel(parsed.feedTitle, accountIndex),
      entries: parsed.entries
    };
  } catch (err) {
    return {
      status: 'error',
      unreadCount: 0,
      accountLabel: `Account /u/${accountIndex}`,
      entries: [],
      error: err?.message || 'Network error'
    };
  }
}

/**
 * Update extension badge text with total unread count.
 * @param {Record<string, { status: string, unreadCount: number }>} accountStates
 * @param {boolean} enabled
 */
async function updateBadge(accountStates, enabled, isSnoozed = false, badgeStyle = 'dot') {
  let badgeText = '';
  let badgeColor = '#D93025';
  let total = 0;
  let okCount = 0;
  let errorCount = 0;
  const lines = [];

  for (const state of Object.values(accountStates)) {
    if (state.status === 'ok') okCount += 1;
    if (state.status === 'error') errorCount += 1;
    if (state.status === 'ok' || state.status === 'error') {
      const count = state.unreadCount || 0;
      total += count;
      if (state.accountLabel) {
        lines.push(`${state.accountLabel}: ${count}`);
      }
    }
  }

  let tooltip = 'Heads Up for Gmail';
  let nativeBadge = '';
  let effectiveStyle = badgeStyle;

  if (!enabled) {
    badgeText = 'OFF';
    badgeColor = '#5F6368';
    tooltip = 'Heads Up for Gmail (Paused)';
  } else if (isSnoozed) {
    badgeText = 'ZZZ';
    badgeColor = '#5F6368';
    tooltip = 'Heads Up for Gmail (Alerts Muted)';
  } else {
    if (badgeStyle !== 'none') {
      badgeText = total <= 0 ? '' : total > 99 ? '99+' : String(total);
    }
    if (errorCount > 0 && okCount === 0 && total === 0) {
      tooltip = "Heads Up for Gmail — Couldn't check mail";
    } else if (okCount === 0 && errorCount === 0) {
      tooltip = Object.values(accountStates).some(state => state.status === 'signed_out')
        ? 'Heads Up for Gmail — Sign in to Gmail' : 'Heads Up for Gmail — Checking…';
    } else {
      tooltip = total > 0 ? `Heads Up for Gmail — ${total} unread` : 'Heads Up for Gmail — All caught up';
    }
    if (lines.length === 1 && (okCount > 0 || total > 0)) {
      const label = lines[0].split(':')[0];
      tooltip = `${tooltip} (${label})`;
    } else if (lines.length > 1) {
      tooltip = `${tooltip}\n${lines.join('\n')}`;
    }
    if (badgeStyle === 'count') {
      nativeBadge = badgeText;
      effectiveStyle = 'none';
      badgeText = '';
    }
  }

  const nextKey = `${badgeText}|${badgeColor}|${effectiveStyle}|${nativeBadge}|${tooltip}`;
  const { lastBadgeKey } = await chrome.storage.session.get('lastBadgeKey');
  if (lastBadgeKey === nextKey) return;

  await chrome.action.setTitle({ title: tooltip });
  await chrome.action.setBadgeText({ text: nativeBadge });
  if (nativeBadge) {
    await chrome.action.setBadgeBackgroundColor({ color: '#D93025' });
    if (chrome.action.setBadgeTextColor) {
      await chrome.action.setBadgeTextColor({ color: '#FFFFFF' });
    }
  }

  const imageData = createToolbarIconSet(badgeText, badgeColor, effectiveStyle);
  if (imageData) {
    await chrome.action.setIcon({ imageData });
    await chrome.storage.session.set({ lastBadgeKey: nextKey });
  }
}

const inFlightByAccount = new Map();
const pendingInstant = new Map();

// A resend can have a new Gmail ID but still contain the same code.
// Keep only successful deliveries, scoped by mailbox and sender.
async function recentCode(idx,entry,code,record = false) {
  if (!code || !entry.authorEmail) return false;
  const key = JSON.stringify([idx,entry.authorEmail.toLowerCase(),code]);
  return enqueueLocalUpdate(async () => {
    const { deliveredCodes = {} } = await chrome.storage.session.get('deliveredCodes');
    const now = Date.now();
    if (!record) return now - (deliveredCodes[key] || 0) < 60_000;
    for (const k of Object.keys(deliveredCodes)) {
      if (now - deliveredCodes[k] >= 60_000) delete deliveredCodes[k];
    }
    deliveredCodes[key] = now;
    await chrome.storage.session.set({deliveredCodes});
    return true;
  });
}
let localStorageQueue = Promise.resolve();

function enqueueLocalUpdate(fn) {
  const next = localStorageQueue.then(fn, fn);
  localStorageQueue = next.catch(() => {});
  return next;
}

/**
 * Single-flight check for one Gmail account so overlapping full refreshes
 * and tab-activity triggers share the exact same operation and never double-alert.
 */
function checkSingleAccount(idx, settings, configuredAccounts, incremental) {
  if (inFlightByAccount.has(idx)) {
    return inFlightByAccount.get(idx);
  }

  const task = (async () => {
    const now = Date.now();
    const isSnoozed = Boolean(settings.snoozedUntil && now < settings.snoozedUntil);
    const mutedSet = new Set((settings.mutedSenders || []).map((s) => s.toLowerCase()));
    const key = String(idx);

    const connectedEmail = (await getConnectedEmail(false)).toLowerCase();
    let data = null;
    if (connectedEmail) {
      const { accountStates: cachedStates = {}, pushConfig } = await chrome.storage.local.get(['accountStates','pushConfig']);
      const cachedLabel = (cachedStates[key]?.accountLabel || '').toLowerCase();
      if (cachedLabel && cachedLabel === connectedEmail) {
        const previous = cachedStates[key];
        const cursor = settings.feedFilter === 'all' && pushConfig?.email === connectedEmail
          ? pushConfig.historyId : null;
        // Retire an unusable cursor until the next watch renewal.
        let historyId = previous.watchCursor === cursor ? previous.historyId : cursor;
        if (incremental && cursor && historyId && previous.watchCursor === cursor) {
          data = await syncHistory(idx, connectedEmail, previous, () => { historyId = null; });
        }
        if (!data) {
          const snapshot = await fetchUnreadViaApi(idx, settings.feedFilter, connectedEmail, previous.recentEmails || []);
          // The watch cursor predates this snapshot. Replaying changes is idempotent.
          if (snapshot.status === 'ok') {
            data = {...snapshot, historyId};
          }
        }
        if (data) data.watchCursor = cursor;
      }
    }
    if (!data) {
      data = await fetchAccountFeed(idx, settings.feedFilter);
    }

    let notificationsToSend = [];
    let batchOverflow = 0;
    let accountLabelForBatch = `Account /u/${idx}`;

    await enqueueLocalUpdate(async () => {
      const { seenIds = {}, accountStates = {} } = await chrome.storage.local.get([
        'seenIds',
        'accountStates'
      ]);
      const latest = await getSettings();
      if (latest.feedFilter !== settings.feedFilter ||
          JSON.stringify(latest.accounts) !== JSON.stringify(configuredAccounts)) return;
      const prevAccountState = accountStates[key];
      const isTransientError = data.status === 'error' && prevAccountState;
      const recentEmails = isTransientError
        ? (prevAccountState.recentEmails || [])
        : (data.entries || []).slice(0, MAX_RECENT_EMAILS).map((e) => ({
            ...e,
            accountIndex: idx
          }));

      const nextAccountState = {
        accountIndex: idx,
        status: data.status,
        historyId: data.historyId || null,
        watchCursor: data.watchCursor || null,
        accountLabel:
          data.status === 'ok' ? data.accountLabel : (prevAccountState?.accountLabel || data.accountLabel),
        unreadCount: isTransientError ? (prevAccountState.unreadCount || 0) : data.unreadCount,
        recentEmails,
        lastChecked: now,
        lastSuccessAt: data.status === 'ok' ? now : (prevAccountState?.lastSuccessAt || 0),
        error: data.status === 'ok' ? null : (data.error || null)
      };
      accountLabelForBatch = nextAccountState.accountLabel;

      const stateChanged =
        !prevAccountState ||
        prevAccountState.status !== nextAccountState.status ||
        prevAccountState.unreadCount !== nextAccountState.unreadCount ||
        prevAccountState.lastSuccessAt !== nextAccountState.lastSuccessAt ||
        prevAccountState.recentEmails?.length !== recentEmails.length ||
        prevAccountState.recentEmails?.[0]?.id !== recentEmails[0]?.id;

      let seenChanged = false;
      if (data.status === 'ok') {
        const existingSeen = Array.isArray(seenIds[key]) ? seenIds[key] : null;
        const currentIds = data.entries.map((e) => e.id);

        const changedMailbox = prevAccountState?.accountLabel?.includes('@') &&
          prevAccountState.accountLabel.toLowerCase() !== data.accountLabel.toLowerCase();
        if (existingSeen === null || changedMailbox) {
          seenIds[key] = currentIds.slice(0, MAX_SEEN_IDS);
          seenChanged = true;
        } else {
          const seenSet = new Set(existingSeen);
          const newEntries = data.entries.filter((e) => !seenSet.has(e.id));
          if (newEntries.length > 0) {
            const isRecentEnough = (entry) => {
              const issuedMs = Date.parse(entry.issued || '');
              if (Number.isNaN(issuedMs)) return true;
              return now - issuedMs <= MAX_NOTIFY_AGE_MS;
            };
            const notifyEntries =
              !settings.enabled || isSnoozed
                ? []
                : newEntries.filter(
                    (e) =>
                      isRecentEnough(e) &&
                      !mutedSet.has((e.authorEmail || '').toLowerCase())
                  );

            // Filter banners only. Keep the complete unread list and badge.
            // Direct matches take priority over candidates needing a body lookup.
            if (latest.codesOnly) {
              const direct = [];
              const possible = [];
              for (const entry of notifyEntries) {
                if (extractOtpCode(entry.title, entry.summary)) direct.push(entry);
                else if (connectedEmail && looksLikeOtpEmail(entry.title, entry.summary)) possible.push(entry);
              }
              notificationsToSend = [...direct, ...possible].slice(0, latest.maxNotificationsPerBatch);
            } else {
              notificationsToSend = notifyEntries.slice(0, latest.maxNotificationsPerBatch);
            }
            if (!latest.codesOnly && notifyEntries.length > settings.maxNotificationsPerBatch) {
              batchOverflow = notifyEntries.length - settings.maxNotificationsPerBatch;
            }

            // Record non-notified entries (paused/snoozed/muted/overflow) immediately,
            // but defer notified entries until showNotification() succeeds.
            const deferredIds = new Set(notificationsToSend.map((e) => e.id));
            const immediateIds = currentIds.filter((id) => !deferredIds.has(id));
            if (immediateIds.length > 0) {
              seenIds[key] = [...new Set([...immediateIds, ...existingSeen])].slice(0, MAX_SEEN_IDS);
              seenChanged = true;
            }
          }
        }
      }

      // Prune unselected accounts and save if anything changed
      const prunedStates = {};
      for (const accIdx of configuredAccounts) {
        const k = String(accIdx);
        if (k === key) {
          prunedStates[k] = nextAccountState;
        } else if (accountStates[k]) {
          prunedStates[k] = accountStates[k];
        }
      }
      const prunedChanged = Object.keys(accountStates).length !== Object.keys(prunedStates).length;

      if (stateChanged || seenChanged || prunedChanged) {
        await chrome.storage.local.set({ seenIds, accountStates: prunedStates });
      }
    });

    const accountMatchesApi = Boolean(
      connectedEmail && accountLabelForBatch.toLowerCase() === connectedEmail
    );

    let playedChimeThisBatch = false;
    let handledBatchOtp = false;
    const deliveredIds = [];
    for (const rawEntry of notificationsToSend) {
      try {
        const latestSettings = await getSettings();
        if (!latestSettings.enabled || !latestSettings.accounts.includes(idx) || latestSettings.feedFilter !== settings.feedFilter) break;
        if (latestSettings.snoozedUntil && Date.now() < latestSettings.snoozedUntil) break;

        const dedupKey = makeDedupKey(idx, rawEntry);
        // Wait outside the storage queue. A failed banner must be retried by polling.
        await pendingInstant.get(dedupKey);
        if (await enqueueLocalUpdate(() => consumeInstantDedup(dedupKey))) {
          if (detectOtp(rawEntry.title, rawEntry.summary)) handledBatchOtp = true;
          deliveredIds.push(rawEntry.id);
          continue;
        }

        const entry = await resolveEntryWithOtpFallback(
          rawEntry,
          accountMatchesApi,
          accountLabelForBatch
        );
        const isCustomChime =
          latestSettings.soundMode === 'chime' || latestSettings.soundMode === 'gmail';
        const effectiveSoundMode =
          isCustomChime && playedChimeThisBatch ? 'silent' : latestSettings.soundMode;

        let copiedOk = false;
        const match = detectOtp(entry.title, entry.summary);
        const preliminaryOtp = match?.code ?? null;
        const firstCode = !handledBatchOtp;
        if (match) handledBatchOtp = true;
        if (latestSettings.codesOnly && !preliminaryOtp) {
          deliveredIds.push(rawEntry.id);
          continue;
        }
        if (await recentCode(idx,entry,preliminaryOtp)) {
          deliveredIds.push(rawEntry.id);
          continue;
        }
        if (firstCode && match?.autoCopy && latestSettings.autoCopyOtp && copyDeadline(entry) > Date.now()) {
          copiedOk = await copyToClipboard(preliminaryOtp);
        }

        const notifOpts = buildEmailNotificationOptions(
          entry,
          accountLabelForBatch,
          configuredAccounts.length > 1,
          {
            copiedOk,
            apiConnected: accountMatchesApi,
            showOtpInBanner: latestSettings.showOtpInBanner !== false,
            senderOnlyBanner: Boolean(latestSettings.senderOnlyBanner)
          }
        );
        const { forceRequireInteraction, ...cleanNotifOpts } = notifOpts;
        const avatarUrl = await getNotificationIconUrl(notifOpts, entry.authorName, entry.authorEmail);
        const stableNotificationId = `gmail_${idx}_${rawEntry.id.slice(-32)}`;
        await showNotification({
          id: entry.id,
          stableNotificationId,
          ...cleanNotifOpts,
          codeDeadline: preliminaryOtp ? copyDeadline(entry) : undefined,
          requireInteraction:
            Boolean(latestSettings.requireInteraction) ||
            Boolean(notifOpts.requireInteraction) ||
            Boolean(forceRequireInteraction),
          url: entry.link,
          accountIndex: idx,
          soundMode: effectiveSoundMode,
          iconUrl: avatarUrl,
          senderEmail: entry.authorEmail || ''
        });
        await recentCode(idx,entry,preliminaryOtp,true);
        if (effectiveSoundMode === 'chime' || effectiveSoundMode === 'gmail') {
          playedChimeThisBatch = true;
        }
        await enqueueLocalUpdate(() => recordPolledDedup(dedupKey));
        deliveredIds.push(rawEntry.id);
      } catch (err) {
        console.warn('[Heads Up for Gmail] Failed to deliver notification:', err?.message || err);
      }
    }

    if (deliveredIds.length > 0) {
      await enqueueLocalUpdate(async () => {
        const { seenIds = {} } = await chrome.storage.local.get('seenIds');
        const existingSeen = Array.isArray(seenIds[key]) ? seenIds[key] : [];
        seenIds[key] = [...new Set([...deliveredIds, ...existingSeen])].slice(0, MAX_SEEN_IDS);
        await chrome.storage.local.set({ seenIds });
      });
    }

    if (batchOverflow > 0) {
      try {
        const latestSettings = await getSettings();
        if (latestSettings.enabled && !latestSettings.codesOnly && !(latestSettings.snoozedUntil && Date.now() < latestSettings.snoozedUntil)) {
          await showNotification({
            id: `batch_${idx}_${Date.now()}`,
            title: accountLabelForBatch,
            message: `+${batchOverflow} more new unread email${batchOverflow > 1 ? 's' : ''}`,
            contextMessage: 'Click to open Gmail',
            url: `https://mail.google.com/mail/u/${idx}/#inbox`,
            accountIndex: idx,
            soundMode: 'silent',
            requireInteraction: Boolean(latestSettings.requireInteraction)
          });
        }
      } catch (err) {
        console.warn('[Heads Up for Gmail] Failed to deliver overflow notification:', err?.message || err);
      }
    }
  })().finally(() => {
    inFlightByAccount.delete(idx);
  });

  inFlightByAccount.set(idx, task);
  return task;
}

/**
 * Poll configured Gmail accounts (or a specific subset) with per-account single-flight coalescing.
 * @param {number[] | null} targetAccounts
 */
async function checkAllAccounts(targetAccounts = null, { force = false, incremental = false } = {}) {
  const settings = await getSettings();
  if (!settings.enabled && !force) {
    const { accountStates = {} } = await chrome.storage.local.get('accountStates');
    await updateBadge(accountStates, false, false, settings.badgeStyle || 'dot');
    return { ok: true, skipped: true };
  }

  const now = Date.now();
  const isSnoozed = Boolean(settings.snoozedUntil && now < settings.snoozedUntil);
  if (settings.snoozedUntil && !isSnoozed) {
    await chrome.storage.local.set({ settings: { ...settings, snoozedUntil: 0 } });
  }

  const configuredAccounts = Array.isArray(settings.accounts) && settings.accounts.length > 0
    ? settings.accounts
    : [0];
  const accountsToPoll = Array.isArray(targetAccounts)
    ? configuredAccounts.filter((idx) => targetAccounts.includes(idx))
    : configuredAccounts;

  if (accountsToPoll.length === 0) {
    return { ok: true, skipped: true };
  }

  await Promise.all(
    accountsToPoll.map((idx) => checkSingleAccount(idx, settings, configuredAccounts, incremental))
  );

  // Use the result of this check so a failure or recovery changes the next alarm immediately.
  await ensureAlarmActive();
  const { accountStates = {} } = await chrome.storage.local.get('accountStates');
  const anySucceeded = accountsToPoll.some(idx => accountStates[idx]?.lastSuccessAt >= now);
  if (anySucceeded) {
    await chrome.storage.session.set({ lastCheckedAt: now });
  }
  await updateBadge(accountStates, settings.enabled, isSnoozed, settings.badgeStyle || 'dot');
  return { ok: true, accountStates };
}

/**
 * Focus an existing Gmail PWA window or tab for the given account, or open a new tab.
 * Prefers PWA ('app') windows over regular browser tabs when both are open.
 * @param {string} targetUrl
 * @param {number} accountIndex
 */
async function openOrFocusGmail(targetUrl, accountIndex) {
  const [tabs, windows] = await Promise.all([
    chrome.tabs.query({ url: 'https://mail.google.com/*' }),
    chrome.windows.getAll({ populate: false })
  ]);

  const windowTypeById = new Map(windows.map((w) => [w.id, w.type]));
  const accountPrefix = `/mail/u/${accountIndex}/`;
  const matchingTabs = tabs.filter((t) => {
    if (!t.url) return false;
    if (t.url.includes(accountPrefix)) return true;
    return accountIndex === 0 && t.url.includes('/mail/') && !/\/mail\/u\/\d+/.test(t.url);
  });

  const pwaTab = matchingTabs.find((t) => windowTypeById.get(t.windowId) === 'app');
  const targetTab = pwaTab || matchingTabs[0];

  if (targetTab) {
    await chrome.windows.update(targetTab.windowId, { focused: true });
    await chrome.tabs.update(targetTab.id, { active: true, url: targetUrl });
  } else {
    await chrome.tabs.create({ url: targetUrl });
  }
}

// --- Top-level synchronous event listeners ---

chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === 'install') {
    await chrome.storage.local.set({ settings: DEFAULT_SETTINGS, setupPending: true });
    await chrome.tabs.create({ url: chrome.runtime.getURL('setup/index.html') })
      .catch(() => console.warn('Open the setup guide from Settings.'));
  }
  await syncAlarm();
  await checkAllAccounts();
});

chrome.runtime.onStartup.addListener(async () => {
  await syncAlarm();
  await checkAllAccounts();
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === CLEAR_CLIPBOARD) {
    await expireClipboard();
  } else if (alarm.name === ALARM_NAME) {
    const result = await checkAllAccounts(null,{incremental:true});
    if (result.accountStates) await recoverMissedPush(result.accountStates);
  } else if (alarm.name === WATCH_ALARM_NAME) {
    await queueWatch(renewGmailWatchIfConfigured);
  }
});

// Ensure polling alarm stays registered across service worker restarts
ensureAlarmActive().catch(() => {});

// Coalesce simultaneous focus and activation events. No timer or keepalive.
let activityCheck;
function checkOnActivity() {
  if (!activityCheck) activityCheck = checkIfStale().finally(() => { activityCheck = null; });
  return activityCheck;
}

async function checkIfStale(minAgeMs = 0, reconnect = false) {
  try {
    const { settings: storedSettings, pushConfig, lastPushAt, accountStates } = await chrome.storage.local.get([
      'settings', 'lastPushAt', 'accountStates', 'pushConfig'
    ]);
    const settings = { ...DEFAULT_SETTINGS, ...(storedSettings || {}) };
    if (!settings.enabled) return;
    // Switching tabs or windows is not evidence of new mail. Keep reconnect
    // checks and the scheduled safety alarm independent of browser activity.
    if (!reconnect) {
      if (coversSelectedMailbox(settings, pushConfig, lastPushAt, accountStates)) return;
      minAgeMs = pollPeriod(settings, pushConfig, lastPushAt, accountStates) * 60_000;
    }
    const { lastCheckedAt = 0, lastActivityCheckAt = 0 } = await chrome.storage.session.get([
      'lastCheckedAt',
      'lastActivityCheckAt'
    ]);
    const now = Date.now();
    if (now - Math.max(lastCheckedAt, lastActivityCheckAt) < minAgeMs) return;
    await chrome.storage.session.set({ lastActivityCheckAt: now });
    const result = await checkAllAccounts(null, {incremental:true});
    if (result.accountStates) await recoverMissedPush(result.accountStates);
  } catch {
    // Ignore
  }
}

// Use evidence of an inbox arrival after the last push, not a quiet mailbox,
// to recover a silent subscription. Never run a separate heartbeat timer.
async function recoverMissedPush(states) {
  const {pushConfig, lastPushAt = 0} = await chrome.storage.local.get(['pushConfig','lastPushAt']);
  if (!pushConfig?.enabled || pushConfig.lastError) return;
  const state = Object.values(states).find(s => s.accountLabel?.toLowerCase() === pushConfig.email);
  const now = Date.now();
  const since = Math.max(lastPushAt, pushConfig.watchStartedAt || 0);
  if (now - since < 120_000 || !state?.recentEmails?.some(e => {
    const issued = Date.parse(e.issued);
    return issued > since + 5000 && issued < now - 30_000;
  })) return;
  await queueWatch(async () => {
    const current = await chrome.storage.local.get(['pushConfig','lastPushAt']);
    if (current.pushConfig?.watchStartedAt === pushConfig.watchStartedAt &&
        (current.lastPushAt || 0) === lastPushAt) await renewGmailWatchIfConfigured(true);
  });
}

self.addEventListener('online', event => {
  const check = checkIfStale(5000, true);
  event.waitUntil?.(check);
});

chrome.windows?.onFocusChanged?.addListener((windowId) => {
  if (windowId !== chrome.windows.WINDOW_ID_NONE) {
    return checkOnActivity();
  }
});

chrome.tabs?.onActivated?.addListener(checkOnActivity);

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}

async function enablePushWatch({ workerUrl, vapidPublicKey, topicName, email: expectedEmail }) {
  const cleanUrl = relayOrigin(workerUrl);
  if (!cleanUrl) return {ok:false,error:'Use the HTTPS workers.dev address without a path.'};
  const cleanVapid = String(vapidPublicKey || '').trim();
  const cleanTopic = String(topicName || '').trim();
  if (!cleanUrl || !cleanVapid || !cleanTopic) {
    return { ok: false, error: 'Worker URL, VAPID public key, and Pub/Sub topic are required' };
  }
  if (!self.registration?.pushManager) {
    return { ok: false, error: 'Web Push is unavailable in this browser context' };
  }

  const email = (await getConnectedEmail(false)).toLowerCase();
  if (!email) {
    return { ok: false, error: 'Could not verify connected Gmail address' };
  }

  if (expectedEmail && expectedEmail.toLowerCase() !== email) {
    return { ok: false, error: 'Reconnect the original Gmail account to renew push' };
  }
  let subscription = await self.registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await self.registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(cleanVapid)
    });
  }

  const regRes = await fetch(`${cleanUrl}/register`, {
    redirect: 'error',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, subscription: {endpoint:subscription.endpoint} })
  });
  if (regRes.status === 403 && subscription.endpoint) {
    const pair = new TextEncoder().encode(email + '\n' + subscription.endpoint);
    const digest = await crypto.subtle.digest('SHA-256', pair);
    const fingerprint = btoa(String.fromCharCode(...new Uint8Array(digest)))
      .replaceAll('+','-').replaceAll('/','_').replace(/=+$/, '');
    return {ok:false,error:`Approve this browser for ${email} in your private Worker, then try again. Approval fingerprint: ${fingerprint}`};
  }
  if (!regRes.ok) {
    return { ok: false, error: `Push relay returned HTTP ${regRes.status}` };
  }

  const watchStartedAt = Date.now();
  const watchRes = await startGmailWatch(cleanTopic, email);
  if (!watchRes.ok) {
    return { ok: false, error: watchRes.error || 'Gmail users.watch failed' };
  }

  const expiresAt = Number(watchRes.data?.expiration);
  const renewAt = renewalTime(expiresAt);
  await chrome.storage.local.set({
    pushConfig: {
      enabled: true, watchStartedAt, expiresAt, renewAt,
      historyId: watchRes.data.historyId || null,
      workerUrl: cleanUrl,
      vapidPublicKey: cleanVapid,
      topicName: cleanTopic,
      email
    }
  });
  await chrome.storage.session.set({ registeredWatch: watchStartedAt });
  await chrome.alarms.create(WATCH_ALARM_NAME, { when: renewAt });
  await syncAlarm();
  return { ok: true, email };
}

async function disablePushWatch() {
  const { pushConfig } = await chrome.storage.local.get('pushConfig');
  await chrome.alarms.clear(WATCH_ALARM_NAME);
  try {
    const sub = await self.registration?.pushManager?.getSubscription();
    if (sub) await sub.unsubscribe();
  } catch {
    // Ignore
  }
  if (pushConfig?.email) {
    try {
      await stopGmailWatch(pushConfig.email);
    } catch {
      // Ignore
    }
  }
  await chrome.storage.local.remove(['pushConfig', 'lastPushAt']);
  await syncAlarm();
  return { ok: true };
}

// Serialize enable/disable with automatic renewals, including simultaneous
// service worker startup and alarm delivery.
let watchQueue = Promise.resolve();
function queueWatch(operation) {
  const next = watchQueue.then(() => operation(), () => operation());
  watchQueue = next.catch(() => {});
  return next;
}

async function renewGmailWatchIfConfigured(force = false) {
  const { pushConfig } = await chrome.storage.local.get('pushConfig');
  if (!pushConfig?.enabled) return;
  // A Chrome reload can invalidate the push endpoint before Gmail's watch
  // expires. Re-register once per browser session, not on every worker wake.
  const { registeredWatch } = await chrome.storage.session.get('registeredWatch');
  const registered = registeredWatch && registeredWatch === pushConfig.watchStartedAt;
  if (!force && pushConfig.renewAt > Date.now() && (registered || pushConfig.lastError)) {
    const alarm = await chrome.alarms.get(WATCH_ALARM_NAME);
    if (!alarm || alarm.scheduledTime !== pushConfig.renewAt) {
      await chrome.alarms.create(WATCH_ALARM_NAME, { when: pushConfig.renewAt });
    }
    return;
  }
  try {
    const res = await enablePushWatch(pushConfig);
    if (res?.ok) return;
    throw new Error(res?.error || 'Watch renewal failed');
  } catch (err) {
    const message = err?.message || 'Watch renewal failed';
    console.warn('[Heads Up for Gmail] Failed to renew Gmail watch:', message);
    const wasAlreadyBroken = Boolean(pushConfig.lastError);
    const renewAt = Date.now() + 3_600_000;
    await chrome.storage.local.set({
      pushConfig: { ...pushConfig, lastError: message, renewAt }
    });
    await chrome.alarms.create(WATCH_ALARM_NAME, { when: renewAt });
    await syncAlarm();
    if (!wasAlreadyBroken) {
      await chrome.notifications.create('push-relay-error', {
        type: 'basic',
        iconUrl: 'icons/icon-128.png',
        title: 'Push Relay paused',
        message: `${message}. Reverted to normal polling interval.`
      });
    }
  }
}

self.addEventListener('pushsubscriptionchange', event => {
  event.waitUntil(queueWatch(async () => {
    await chrome.storage.session.remove('registeredWatch');
    await renewGmailWatchIfConfigured();
  }));
});

queueWatch(renewGmailWatchIfConfigured).catch(err => console.warn('Watch recovery failed', err.message));

self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    await chrome.storage.local.set({ lastPushAt: Date.now() });
    const settings = await getSettings();
    if (!settings.enabled) return;
    // A push arriving during an older fetch must not be swallowed by coalescing.
    await Promise.allSettled([...inFlightByAccount.values()]);
    await checkAllAccounts();
  })());
});

chrome.notifications.onClicked.addListener(async (notificationId) => {
  if (notificationId === 'copy-result') return;
  const { notificationMap = {} } = await chrome.storage.local.get('notificationMap');
  const info = notificationMap[notificationId];
  if (info?.emailId?.startsWith('test_')) {
    await chrome.notifications.clear(notificationId);
    return;
  }
  if (!info) {
    // Destination lost: open Gmail root rather than guessing account 0
    await chrome.tabs.create({ url: 'https://mail.google.com/mail/' });
    await chrome.notifications.clear(notificationId);
    return;
  }
  const accountIndex = info.accountIndex ?? 0;
  const targetUrl = info.url || `https://mail.google.com/mail/u/${accountIndex}/#inbox`;

  await openOrFocusGmail(targetUrl, accountIndex);
  await chrome.notifications.clear(notificationId);
});

chrome.notifications.onButtonClicked?.addListener(async (notificationId, buttonIndex) => {
  const { notificationMap = {}, accountStates = {} } = await chrome.storage.local.get([
    'notificationMap',
    'accountStates'
  ]);
  const info = notificationMap[notificationId];
  if (!info || info.emailId?.startsWith('test_')) {
    await chrome.notifications.clear(notificationId);
    return;
  }
  const settings = await getSettings();

  if (info.otp || info.otpCopied) {
    if (!info.otpCopied && buttonIndex === 0) {
      if ((info.codeDeadline ?? info.createdAt + 600_000) <= Date.now()) {
        await chrome.notifications.create('copy-result', {
          type:'basic',iconUrl:'icons/icon-128.png',title:'Heads Up for Gmail',silent:true,
          message:'That code may have expired. Check the original email.'
        });
      } else if (!await copyToClipboard(info.otp)) {
        await chrome.notifications.create('copy-result', {
          type:'basic',iconUrl:'icons/icon-128.png',title:'Heads Up for Gmail',silent:true,
          message:'Copy failed. Open Codes in the extension to copy manually.'
        });
      }
    } else if (buttonIndex === (info.otpCopied ? 0 : 1)) {
      if (info.apiButtons) {
        const authCheck = await verifyAuthorizedMailbox(info.accountIndex ?? 0, false);
        if (authCheck.ok) {
          const res = await markEmailAsRead({ id: info.emailId, link: info.url }, false, authCheck.connectedEmail);
          if (res.ok) {
            await removeEmailFromState(
              { id: info.emailId, link: info.url, accountIndex: info.accountIndex },
              settings
            );
          }
        }
      } else {
        const accountIndex = info.accountIndex ?? 0;
        const targetUrl = info.url || `https://mail.google.com/mail/u/${accountIndex}/#inbox`;
        await openOrFocusGmail(targetUrl, accountIndex);
      }
    }
  } else if (info?.apiButtons) {
    const authCheck = await verifyAuthorizedMailbox(info.accountIndex ?? 0, false);
    if (authCheck.ok) {
      const emailPayload = { id: info.emailId, link: info.url, accountIndex: info.accountIndex };
      const res =
        buttonIndex === 0
          ? await markEmailAsRead(emailPayload, false, authCheck.connectedEmail)
          : await archiveEmail(emailPayload, false, authCheck.connectedEmail);
      if (res.ok) {
        await removeEmailFromState(emailPayload, settings);
      }
    }
  } else if (buttonIndex === 0 && info?.senderEmail) {
    const email = info.senderEmail.toLowerCase();
    const muted = Array.isArray(settings.mutedSenders) ? settings.mutedSenders : [];
    if (!muted.includes(email)) {
      await chrome.storage.local.set({
        settings: { ...settings, mutedSenders: [...muted, email] }
      });
    }
  } else if (buttonIndex === 1) {
    const snoozedUntil = Date.now() + 60 * 60 * 1000;
    await chrome.storage.local.set({
      settings: { ...settings, snoozedUntil }
    });
    await updateBadge(accountStates, settings.enabled, true);
  }

  await chrome.notifications.clear(notificationId);
});

function forgetNotification(notificationId) {
  return enqueueLocalUpdate(async () => {
    const { notificationMap = {} } = await chrome.storage.local.get('notificationMap');
    if (notificationMap[notificationId]) {
      delete notificationMap[notificationId];
      await chrome.storage.local.set({ notificationMap });
    }
  });
}

chrome.notifications.onClosed?.addListener(forgetNotification);

async function deliverInstant(result) {
  const { settings, configuredAccounts, email, idx, now, prev } = result;
  const visibleMatch = detectOtp(email.title, email.summary);
  const visibleOtp = visibleMatch?.code ?? null;
  if (settings.codesOnly && !visibleOtp && !looksLikeOtpEmail(email.title, email.summary)) return false;
  if (await recentCode(idx,email,visibleOtp)) return;
  // Start the clipboard operation before waiting for optional Gmail actions.
  const canCopy = (entry,match) => settings.autoCopyOtp && match?.autoCopy && copyDeadline(entry) > Date.now();
  const copying = canCopy(email,visibleMatch) ? copyToClipboard(visibleOtp) : null;
  const connectedEmail = (await getConnectedEmail(false)).toLowerCase();
  const accountMatchesApi = Boolean(
    connectedEmail && prev.accountLabel.toLowerCase() === connectedEmail && /#inbox\/[^/]+/.test(email.link || '')
  );

  const row = {...email, id:result.rowId};
  const resolvedEmail = await resolveEntryWithOtpFallback(row, accountMatchesApi, prev.accountLabel);
  const match = resolvedEmail === row ? visibleMatch : detectOtp(resolvedEmail.title, resolvedEmail.summary);
  const preliminaryOtp = match?.code ?? null;
  if (settings.codesOnly && !preliminaryOtp) return false;
  let copiedOk = false;
  if (copying) {
    copiedOk = await copying;
  } else if (resolvedEmail !== row && canCopy(resolvedEmail,match)) {
    copiedOk = await copyToClipboard(preliminaryOtp);
  }

  const multiAccount = configuredAccounts.length > 1;
  const notifOpts = buildEmailNotificationOptions(
    resolvedEmail,
    prev.accountLabel,
    multiAccount,
    {
      copiedOk,
      apiConnected: accountMatchesApi,
      showOtpInBanner: settings.showOtpInBanner !== false,
      senderOnlyBanner: Boolean(settings.senderOnlyBanner)
    }
  );
  const { forceRequireInteraction, ...cleanNotifOpts } = notifOpts;
  if (notifOpts.apiButtons && cleanNotifOpts.buttons) {
    // Gmail rows expose a thread URL until the exact message arrives via API.
    for (const button of cleanNotifOpts.buttons) {
      if (button.title === 'Mark as Read') button.title = 'Mark thread read';
      if (button.title === 'Archive') button.title = 'Archive thread';
    }
  }
  const instantIconUrl = await getNotificationIconUrl(notifOpts, email.authorName, email.authorEmail);
  await showNotification({
    id: result.rowId,
    ...cleanNotifOpts,
    codeDeadline: preliminaryOtp ? copyDeadline(resolvedEmail) : undefined,
    requireInteraction:
      Boolean(settings.requireInteraction) ||
      Boolean(notifOpts.requireInteraction) ||
      Boolean(forceRequireInteraction),
    url: email.link,
    accountIndex: idx,
    soundMode: settings.soundMode,
    iconUrl: instantIconUrl,
    senderEmail: email.authorEmail || ''
  });
  await recentCode(idx,email,preliminaryOtp,true);
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    try {
      if (message?.type === 'POPUP_COPIED' || message?.type === 'COPY_OTP') {
        // Setup opens the same popup page with a settings fragment.
        if (_sender.url?.split('#',1)[0] !== chrome.runtime.getURL('popup/popup.html')) {
          sendResponse({ok:false});
          return;
        }
      }
      if (message?.type === 'POPUP_COPIED') {
        if (/^[a-z0-9]{4,8}$/i.test(message.code)) await scheduleClipboardCleanup(message.code);
        sendResponse({ok:true});
        return;
      }
      if (message?.type === 'COPY_OTP') {
        const code = String(message.code || '');
        const ok = /^[a-z0-9]{4,8}$/i.test(code) && await copyToClipboard(code);
        sendResponse({ok});
        return;
      }
      if (message?.type === 'RESTORE_PUSH') {
        await queueWatch(async () => {
          await chrome.storage.session.remove('registeredWatch');
          await renewGmailWatchIfConfigured(true);
        });
        const {pushConfig} = await chrome.storage.local.get('pushConfig');
        sendResponse({ok: Boolean(pushConfig?.enabled && !pushConfig.lastError), error:pushConfig?.lastError});
        return;
      }
      if (message?.type === 'CHECK_NOW') {
        const result = await checkAllAccounts(null, { force: true });
        sendResponse(result);
        return;
      }

      if (message?.type === 'MUTE_SENDER' || message?.type === 'UNMUTE_SENDER') {
        const email = (message.email || '').trim().toLowerCase();
        if (!email) {
          sendResponse({ ok: false, error: 'Missing email' });
          return;
        }
        await enqueueLocalUpdate(async () => {
          const settings = await getSettings();
          const current = Array.isArray(settings.mutedSenders) ? settings.mutedSenders : [];
          const nextMuted =
            message.type === 'MUTE_SENDER'
              ? (current.includes(email) ? current : [...current, email])
              : current.filter((m) => m !== email);
          await chrome.storage.local.set({ settings: { ...settings, mutedSenders: nextMuted } });
        });
        sendResponse({ ok: true, email });
        return;
      }

      if (message?.type === 'INSTANT_EMAIL_DETECTED') {
        const result = await enqueueLocalUpdate(async () => {
          const settings = await getSettings();
          const configuredAccounts = Array.isArray(settings.accounts) && settings.accounts.length > 0
            ? settings.accounts
            : [0];
          const email = message.email;
          const idx = message.accountIndex ?? 0;
          const now = Date.now();
          const isSnoozed = Boolean(settings.snoozedUntil && now < settings.snoozedUntil);
          const mutedSet = new Set((settings.mutedSenders || []).map((s) => s.toLowerCase()));

          if (
            !settings.enabled ||
            !configuredAccounts.includes(idx) ||
            isSnoozed ||
            !email ||
            (email.issuedMs && now - email.issuedMs > MAX_NOTIFY_AGE_MS) ||
            mutedSet.has((email.authorEmail || '').toLowerCase()) ||
            (settings.feedFilter === 'important' && email.isImportant === false)
          ) {
            return { ok: true, skipped: true };
          }

          if (settings.feedFilter === 'important' && email.isImportant == null) {
            return { fallbackToFeed: true, idx };
          }

          const dedupKey = makeDedupKey(idx, email);
          const rowClaimKey = JSON.stringify([dedupKey, email.link]);
          const claimed = await claimInstantRow(rowClaimKey);
          if (!claimed) {
            return { ok: true, deduplicated: true };
          }

          if (await consumePolledDedup(dedupKey)) {
            return { ok: true, deduplicated: true };
          }

          const { accountStates = {}, seenIds = {} } = await chrome.storage.local.get([
            'accountStates',
            'seenIds'
          ]);
          const key = String(idx);
          const prev = accountStates[key] || {
            accountIndex: idx,
            status: 'ok',
            accountLabel: `Account /u/${idx}`,
            unreadCount: 0,
            recentEmails: []
          };

          // Never notify for an already-known unread email re-rendered on PWA reload
          const incomingThreadMatch = String(email.link || '').match(/#inbox\/([^/?#]+)/);
          const incomingThreadId = incomingThreadMatch ? incomingThreadMatch[1] : '';
          const alreadyInSeen =
            Boolean(incomingThreadId) &&
            Array.isArray(seenIds[key]) &&
            seenIds[key].some((id) => id === incomingThreadId || String(id).endsWith(`:${incomingThreadId}`));
          const incomingSummaryPrefix = String(email.summary || '').trim().slice(0, 40).toLowerCase();
          const alreadyInRecent = alreadyInSeen || (prev.recentEmails || []).some((r) => {
            if (makeDedupKey(idx, r) !== dedupKey) return false;
            const previousThread = r.link?.match(/#inbox\/([^/?#]+)/)?.[1];
            if (incomingThreadId && previousThread && previousThread !== incomingThreadId) return false;
            if (incomingThreadId && String(r.link || '').includes(incomingThreadId)) {
              const rSummary = String(r.summary || '').trim().slice(0, 40).toLowerCase();
              return !incomingSummaryPrefix || !rSummary || rSummary === incomingSummaryPrefix;
            }
            return true;
          });
          if (alreadyInRecent) {
            return { ok: true, deduplicated: true };
          }

          const rowId = `instant_${idx}_${now}_${crypto.randomUUID()}`;
          accountStates[key] = {
            ...prev,
            status: 'ok',
            historyId: null,
            unreadCount: (prev.unreadCount || 0) + 1,
            lastChecked: now,
            recentEmails: [
              {
                id: rowId,
                isImportant: email.isImportant,
                title: email.title,
                summary: email.summary,
                issued: new Date(email.issuedMs || now).toISOString(),
                link: email.link,
                authorName: email.authorName,
                authorEmail: email.authorEmail,
                accountIndex: idx
              },
              ...(prev.recentEmails || [])
            ].slice(0, MAX_RECENT_EMAILS)
          };
          await chrome.storage.local.set({ accountStates });
          await chrome.storage.session.set({ lastCheckedAt: now });
          await updateBadge(accountStates, settings.enabled, false, settings.badgeStyle || 'dot');

          let finish;
          const pending = new Promise(resolve => { finish = resolve; });
          pendingInstant.set(dedupKey, pending);
          return { settings, configuredAccounts, email, idx, now, rowId, prev, dedupKey, pending, finish };
        });

        if (result.fallbackToFeed) {
          const checkRes = await checkAllAccounts([result.idx]);
          sendResponse(checkRes);
          return;
        }

        if (result.skipped || result.deduplicated) {
          sendResponse(result);
          return;
        }

        try {
          if (await deliverInstant(result) === false) {
            sendResponse({ ok: true, skipped: true });
            return;
          }
          await enqueueLocalUpdate(() => recordInstantDedup(result.dedupKey));
        } finally {
          if (pendingInstant.get(result.dedupKey) === result.pending) pendingInstant.delete(result.dedupKey);
          result.finish();
        }
        sendResponse({ ok: true, instant: true });
        return;
      }

      if (message?.type === 'MARK_AS_READ' || message?.type === 'ARCHIVE_EMAIL') {
        const email = message.email;
        const authCheck = await verifyAuthorizedMailbox(email?.accountIndex ?? 0, true);
        if (!authCheck.ok) {
          sendResponse(authCheck);
          return;
        }

        const isArchive = message.type === 'ARCHIVE_EMAIL';
        const action = isArchive ? archiveEmail : markEmailAsRead;
        const result = await action(email, true, authCheck.connectedEmail);
        if (result.ok) {
          await removeEmailFromState(email, await getSettings());
        }
        sendResponse(result);
        return;
      }

      if (message?.type === 'UNARCHIVE_EMAIL') {
        const email = message.email;
        const authCheck = await verifyAuthorizedMailbox(email?.accountIndex ?? 0, true);
        if (!authCheck.ok) {
          sendResponse(authCheck);
          return;
        }
        const result = await unarchiveEmail(email, true, authCheck.connectedEmail);
        if (result.ok) {
          await checkAllAccounts([email.accountIndex ?? 0]);
        }
        sendResponse(result);
        return;
      }

      if (message?.type === 'TRASH_EMAIL') {
        const email = message.email;
        const authCheck = await verifyAuthorizedMailbox(email?.accountIndex ?? 0, true);
        if (!authCheck.ok) {
          sendResponse(authCheck);
          return;
        }
        const result = await trashEmail(email, true, authCheck.connectedEmail);
        if (result.ok) {
          await checkAllAccounts([email.accountIndex ?? 0]);
        }
        sendResponse(result);
        return;
      }

      if (message?.type === 'UNTRASH_EMAIL') {
        const email = message.email;
        const authCheck = await verifyAuthorizedMailbox(email?.accountIndex ?? 0, true);
        if (!authCheck.ok) {
          sendResponse(authCheck);
          return;
        }
        const result = await untrashEmail(email, true, authCheck.connectedEmail);
        if (result.ok) {
          await checkAllAccounts([email.accountIndex ?? 0]);
        }
        sendResponse(result);
        return;
      }

      if (message?.type === 'FETCH_EMAIL_BODY') {
        const email = message.email;
        const authCheck = await verifyAuthorizedMailbox(email?.accountIndex ?? 0, false);
        if (!authCheck.ok) {
          sendResponse(authCheck);
          return;
        }
        const text = await fetchFullEmailText(email, authCheck.connectedEmail);
        sendResponse({ ok: true, text });
        return;
      }

      if (message?.type === 'ENABLE_PUSH_WATCH') {
        const result = await queueWatch(() => enablePushWatch(message.config || {}));
        sendResponse(result);
        return;
      }

      if (message?.type === 'DISABLE_PUSH_WATCH') {
        const result = await queueWatch(disablePushWatch);
        sendResponse(result);
        return;
      }

      if (message?.type === 'GET_GMAIL_API_STATUS') {
        const support = browserSupport();
        const configured = support.oauth && isOAuthConfigured();
        let connected = false;
        let connectedEmail = '';
        if (configured) {
          try {
            connected = Boolean(await getAuthToken(false));
            if (connected) {
              connectedEmail = await getConnectedEmail(false);
            }
          } catch {
            connected = false;
          }
        }
        sendResponse({ ok: true, support, configured, connected, connectedEmail, extensionId: chrome.runtime.id });
        return;
      }

      if (message?.type === 'CONNECT_GMAIL_API') {
        if (!browserSupport().oauth) {
          sendResponse({ok:false,error:'This browser lacks Chrome account authorization. Use Chrome for Gmail Actions or keep scheduled alerts.'});
          return;
        }
        if (!isOAuthConfigured()) {
          sendResponse({ ok: false, needsSetup: true, error: 'Add your OAuth Client ID in manifest.json' });
          return;
        }
        try {
          const token = await getAuthToken(true);
          const connectedEmail = token ? await getConnectedEmail(true) : '';
          sendResponse({ ok: Boolean(token), connected: Boolean(token), connectedEmail });
        } catch (err) {
          sendResponse({ ok: false, error: err?.message || 'Authorization cancelled' });
        }
        return;
      }

      if (message?.type === 'DISCONNECT_GMAIL_API') {
        const { pushConfig } = await chrome.storage.local.get('pushConfig');
        if (pushConfig?.enabled) await queueWatch(disablePushWatch);
        await disconnectAuth();
        sendResponse({ ok: true, connected: false, connectedEmail: '' });
        return;
      }

      if (message?.type === 'DISCOVER_GMAIL_ACCOUNTS') {
        const settings = await getSettings();
        const existing = new Set(settings.accounts || [0]);
        const slots = [0, 1, 2, 3, 4, 5].filter((i) => !existing.has(i));
        const checks = await Promise.all(
          slots.map(async (idx) => {
            const data = await fetchAccountFeed(idx, 'all');
            return {
              accountIndex: idx,
              status: data.status,
              accountLabel: data.accountLabel
            };
          })
        );
        const available = checks.filter((c) => c.status === 'ok');
        const allFailed = slots.length > 0 && checks.every((c) => c.status === 'error');
        if (allFailed) {
          sendResponse({ ok: false, error: "Couldn't check accounts" });
          return;
        }
        sendResponse({ ok: true, available });
        return;
      }

      if (message?.type === 'GMAIL_TAB_ACTIVITY') {
        const settings = await getSettings();
        const configuredAccounts = Array.isArray(settings.accounts) && settings.accounts.length > 0
          ? settings.accounts
          : [0];
        const idx = message.accountIndex ?? 0;
        if (!settings.enabled || !configuredAccounts.includes(idx)) {
          sendResponse({ ok: true, skipped: true });
          return;
        }
        const activityKey = `lastInstantCheckAt:${idx}`;
        const { [activityKey]: lastInstantCheckAt = 0 } = await chrome.storage.session.get(activityKey);
        const now = Date.now();
        if (!message.force && now - lastInstantCheckAt < INSTANT_CHECK_COOLDOWN_MS) {
          sendResponse({ ok: true, throttled: true });
          return;
        }
        await chrome.storage.session.set({ [activityKey]: now });
        const result = await checkAllAccounts([idx]);
        sendResponse(result);
        return;
      }

      if (message?.type === 'UPDATE_SETTINGS') {
        const current = await getSettings();
        const patch = message.settings || {};
        if (patch.clearClipboard === false) {
          await chrome.alarms.clear(CLEAR_CLIPBOARD);
          await chrome.storage.session.remove('copiedCode');
        }
        const next = { ...current, ...patch };
        const storageUpdates = { settings: next };

        const filterChanged = Boolean(patch.feedFilter && patch.feedFilter !== current.feedFilter);
        const accountsChanged = Boolean(
          patch.accounts && JSON.stringify(patch.accounts) !== JSON.stringify(current.accounts)
        );
        const alarmChanged =
          ('enabled' in patch && patch.enabled !== current.enabled) ||
          ('pollIntervalMinutes' in patch && patch.pollIntervalMinutes !== current.pollIntervalMinutes);
        const needsFetch = filterChanged || accountsChanged || (patch.enabled === true && !current.enabled);

        if (filterChanged || accountsChanged) {
          await enqueueLocalUpdate(async () => {
            const { seenIds = {}, accountStates = {} } = await chrome.storage.local.get(['seenIds','accountStates']);
            const selected = value => Object.fromEntries(Object.entries(value).filter(([k]) => next.accounts.includes(Number(k))));
            await chrome.storage.local.set({
              ...storageUpdates, seenIds: filterChanged ? {} : selected(seenIds),
              accountStates: selected(accountStates)
            });
          });
        } else {
          await chrome.storage.local.set(storageUpdates);
        }

        if (alarmChanged) {
          await syncAlarm();
        }

        if (needsFetch) {
          await Promise.allSettled([...inFlightByAccount.values()]);
          const result = await checkAllAccounts();
          sendResponse({ ok: true, settings: next, ...result });
        } else {
          const { accountStates = {} } = await chrome.storage.local.get('accountStates');
          const isSnoozed = Boolean(next.snoozedUntil && Date.now() < next.snoozedUntil);
          await updateBadge(accountStates, next.enabled, isSnoozed, next.badgeStyle || 'dot');
          sendResponse({ ok: true, settings: next });
        }
        return;
      }

      if (message?.type === 'TEST_NOTIFICATION') {
        const settings = await getSettings();
        const avatarUrl = chrome.runtime.getURL('icons/icon-128.png');
        const setupId = /^setup-test-[a-f0-9-]{36}$/.test(message.setupId || '') ? message.setupId : '';
        await showNotification({
          stableNotificationId: setupId,
          id: `test_${Date.now()}`,
          title: 'Heads Up for Gmail test',
          message: setupId ? 'Click this notification to finish setup.' : 'Desktop alerts are working!',
          contextMessage: '',
          url: '',
          accountIndex: settings.accounts?.[0] ?? 0,
          soundMode: settings.soundMode,
          iconUrl: avatarUrl,
          requireInteraction: Boolean(settings.requireInteraction),
          senderEmail: '',
          buttons: [{ title: 'Dismiss' }]
        });
        sendResponse({ ok: true });
        return;
      }

      if (message?.type === 'OPEN_GMAIL') {
        const accountIndex = message.accountIndex ?? 0;
        const url = message.url || `https://mail.google.com/mail/u/${accountIndex}/#inbox`;
        await openOrFocusGmail(url, accountIndex);
        sendResponse({ ok: true });
        return;
      }

      sendResponse({ ok: false, error: 'Unknown message type' });
    } catch (err) {
      console.error('Service worker message error:', err);
      sendResponse({ ok: false, error: err?.message || String(err) });
    }
  })();
  return true;
});
