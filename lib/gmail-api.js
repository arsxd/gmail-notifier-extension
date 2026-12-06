/**
 * Minimal Gmail REST API helper for modifying messages (Mark as Read, Archive)
 * and on-demand full-body OTP extraction via OAuth2.
 */

export function isOAuthConfigured() {
  const clientId = chrome.runtime.getManifest()?.oauth2?.client_id || '';
  return Boolean(clientId) && !clientId.startsWith('YOUR_CLIENT_ID');
}

export async function getAuthToken(interactive = false) {
  if (!chrome.identity?.getAuthToken) {
    throw new Error('Google OAuth quick actions are only supported in Google Chrome.');
  }
  try {
    const result = await chrome.identity.getAuthToken({ interactive });
    return typeof result === 'string' ? result : result?.token || '';
  } catch (err) {
    const msg = String(err?.message || err || '');
    if (interactive && /not supported|not available|OAuth2 not granted|client/i.test(msg) && navigator.brave) {
      throw new Error(
        'Brave disables Chrome’s built-in Google sign-in token service. Core notifications and OTP copy still work.'
      );
    }
    throw err;
  }
}

export async function isGmailApiConnected() {
  if (!isOAuthConfigured()) return false;
  try {
    return Boolean(await getAuthToken(false));
  } catch {
    return false;
  }
}

export async function disconnectAuth() {
  try {
    const token = await getAuthToken(false);
    if (token) {
      await chrome.identity.removeCachedAuthToken({ token });
    }
  } catch {
    // No cached token
  }
  await chrome.storage.session.remove('connectedAuth');
}

export async function getConnectedEmailForToken(token, interactive = false) {
  if (!token || !isOAuthConfigured()) return '';
  const { connectedAuth } = await chrome.storage.session.get('connectedAuth');
  if (connectedAuth?.token === token && connectedAuth?.email) {
    return connectedAuth.email;
  }

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok) {
    if (res.status === 401) {
      await chrome.identity.removeCachedAuthToken({ token });
    }
    return '';
  }
  const data = await res.json().catch(() => ({}));
  if (data?.emailAddress) {
    await chrome.storage.session.set({ connectedAuth: { token, email: data.emailAddress } });
    return data.emailAddress;
  }
  return '';
}

export async function getConnectedEmail(interactive = false) {
  if (!isOAuthConfigured()) return '';
  try {
    const token = await getAuthToken(interactive);
    if (!token) return '';
    return await getConnectedEmailForToken(token, interactive);
  } catch {
    return '';
  }
}

/**
 * Extract Gmail message ID or thread ID from an Atom feed link or #inbox/<id> URL.
 * @param {string} link
 * @returns {{ messageId: string | null, threadId: string | null }}
 */
function parseIdsFromLink(link = '') {
  try {
    const url = new URL(link);
    const messageId = url.searchParams.get('message_id');
    if (messageId) return { messageId, threadId: null };

    const hashMatch = url.hash.match(/#[^/]+\/([a-zA-Z0-9_-]+)/);
    if (hashMatch) return { messageId: null, threadId: hashMatch[1] };
  } catch {
    // Ignore invalid URL
  }
  return { messageId: null, threadId: null };
}

/**
 * Execute an authenticated Gmail API request bound to an expected mailbox address.
 * Re-verifies the token's profile on token change or 401 retry before mutating.
 */
async function gmailFetch(endpoint, options = {}, interactive = false, expectedEmail = '') {
  if (!isOAuthConfigured()) {
    return { ok: false, needsSetup: true, error: 'Add your Google OAuth Client ID in manifest.json' };
  }

  let token = await getAuthToken(interactive);
  if (!token) {
    return { ok: false, needsAuth: true, error: 'Please connect Gmail in Settings' };
  }

  if (expectedEmail) {
    const email = await getConnectedEmailForToken(token, interactive);
    if (!email || email.toLowerCase() !== expectedEmail.toLowerCase()) {
      return {
        ok: false,
        error: email
          ? `Gmail is connected to ${email}, not ${expectedEmail}`
          : 'Could not verify connected Gmail account'
      };
    }
  }

  const doRequest = (t) =>
    fetch(endpoint, {
      ...options,
      headers: {
        Authorization: `Bearer ${t}`,
        'Content-Type': 'application/json',
        ...(options.headers || {})
      }
    });

  let response = await doRequest(token);
  if (response.status === 401) {
    await chrome.identity.removeCachedAuthToken({ token });
    await chrome.storage.session.remove('connectedAuth');
    token = await getAuthToken(interactive);
    if (!token) return { ok: false, needsAuth: true, error: 'Authorization expired' };
    if (expectedEmail) {
      const email = await getConnectedEmailForToken(token, interactive);
      if (!email || email.toLowerCase() !== expectedEmail.toLowerCase()) {
        return { ok: false, error: 'Authorized account does not match this mailbox' };
      }
    }
    response = await doRequest(token);
  }

  if (!response.ok) {
    return { ok: false, error: `Gmail API HTTP ${response.status}` };
  }

  const data = await response.json().catch(() => ({}));
  return { ok: true, data };
}

async function modifyLabels(email, { removeLabelIds = [], addLabelIds = [] }, interactive = true, expectedEmail = '') {
  const { messageId, threadId } = parseIdsFromLink(email?.link);
  if (!messageId && !threadId) {
    return { ok: false, error: 'Could not determine Gmail message ID' };
  }

  const endpoint = messageId
    ? `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/modify`
    : `https://gmail.googleapis.com/gmail/v1/users/me/threads/${encodeURIComponent(threadId)}/modify`;

  const body = {};
  if (removeLabelIds.length > 0) body.removeLabelIds = removeLabelIds;
  if (addLabelIds.length > 0) body.addLabelIds = addLabelIds;

  return gmailFetch(
    endpoint,
    { method: 'POST', body: JSON.stringify(body) },
    interactive,
    expectedEmail
  );
}

export async function markEmailAsRead(email, interactive = true, expectedEmail = '') {
  return modifyLabels(email, { removeLabelIds: ['UNREAD'] }, interactive, expectedEmail);
}

export async function archiveEmail(email, interactive = true, expectedEmail = '') {
  return modifyLabels(email, { removeLabelIds: ['INBOX'] }, interactive, expectedEmail);
}

export async function unarchiveEmail(email, interactive = true, expectedEmail = '') {
  return modifyLabels(email, { addLabelIds: ['INBOX'] }, interactive, expectedEmail);
}

async function trashAction(email, action, interactive = true, expectedEmail = '') {
  const { messageId, threadId } = parseIdsFromLink(email?.link);
  if (!messageId && !threadId) {
    return { ok: false, error: 'Could not determine Gmail message ID' };
  }
  const endpoint = messageId
    ? `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/${action}`
    : `https://gmail.googleapis.com/gmail/v1/users/me/threads/${encodeURIComponent(threadId)}/${action}`;
  return gmailFetch(endpoint, { method: 'POST' }, interactive, expectedEmail);
}

export async function trashEmail(email, interactive = true, expectedEmail = '') {
  return trashAction(email, 'trash', interactive, expectedEmail);
}

export async function untrashEmail(email, interactive = true, expectedEmail = '') {
  return trashAction(email, 'untrash', interactive, expectedEmail);
}

function decodeBase64Url(data = '') {
  try {
    const base64 = data.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(base64);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return '';
  }
}

function extractTextFromPayload(payload) {
  if (!payload) return '';
  if (payload.body?.data && (!payload.mimeType || payload.mimeType.startsWith('text/'))) {
    const raw = decodeBase64Url(payload.body.data);
    return payload.mimeType === 'text/html'
      ? raw.replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
      : raw;
  }
  if (Array.isArray(payload.parts)) {
    const plain = payload.parts.find((p) => p.mimeType === 'text/plain');
    if (plain) return extractTextFromPayload(plain);
    for (const part of payload.parts) {
      const text = extractTextFromPayload(part);
      if (text) return text;
    }
  }
  return '';
}

/**
 * Fetch full text of a message/thread on-demand (used when an OTP is buried past the snippet).
 * @param {{ link?: string }} email
 * @returns {Promise<string>}
 */
export async function fetchFullEmailText(email, expectedEmail = '') {
  const { messageId, threadId } = parseIdsFromLink(email?.link);
  if (!messageId && !threadId) return '';

  const endpoint = messageId
    ? `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}?format=full`
    : `https://gmail.googleapis.com/gmail/v1/users/me/threads/${encodeURIComponent(threadId)}?format=full`;

  const res = await gmailFetch(endpoint, { method: 'GET' }, false, expectedEmail);
  if (!res.ok) return '';

  const msg = messageId ? res.data : res.data?.messages?.at(-1);
  return extractTextFromPayload(msg?.payload).slice(0, 4000);
}

/**
 * Register or renew Gmail Pub/Sub push notifications (users.watch).
 * Gmail watch expires every 7 days and must be renewed periodically.
 * @param {string} topicName - Full Pub/Sub topic: projects/<id>/topics/<name>
 * @param {string} expectedEmail
 */
export async function startGmailWatch(topicName, expectedEmail = '') {
  if (!topicName) return { ok: false, error: 'Missing Pub/Sub topic name' };
  return gmailFetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/watch',
    {
      method: 'POST',
      body: JSON.stringify({
        topicName,
        labelIds: ['INBOX']
      })
    },
    false,
    expectedEmail
  );
}

/**
 * Stop Gmail Pub/Sub push notifications (users.stop).
 * @param {string} expectedEmail
 */
export async function stopGmailWatch(expectedEmail = '') {
  return gmailFetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/stop',
    { method: 'POST' },
    false,
    expectedEmail
  );
}

function parseFromHeader(raw = '') {
  const match = raw.match(/^(?:"?([^"]*?)"?\s*)?<([^>]+@[^>]+)>$/);
  if (match) {
    const email = match[2].trim();
    const name = (match[1] || '').trim() || email;
    return { authorName: name, authorEmail: email };
  }
  const trimmed = raw.trim();
  return {
    authorName: trimmed || 'Gmail',
    authorEmail: trimmed.includes('@') ? trimmed : ''
  };
}

function hexIdToAtomId(hexId) {
  try {
    return `tag:gmail.google.com,2004:${BigInt(`0x${hexId}`).toString(10)}`;
  } catch {
    return hexId;
  }
}

/**
 * Fetch unread inbox messages directly via Gmail REST API (real-time, no Atom feed lag).
 * Produces the exact same entry shape and Atom-compatible IDs as fetchAccountFeed().
 */
export async function fetchUnreadViaApi(accountIndex = 0, feedFilter = 'all', expectedEmail = '', cachedEntries = []) {
  let q = 'is:unread in:inbox';
  if (feedFilter === 'primary') q = 'is:unread in:inbox category:primary';
  else if (feedFilter === 'important') q = 'is:unread in:inbox is:important';

  const [listRes, labelRes] = await Promise.all([
    gmailFetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${encodeURIComponent(q)}&maxResults=20`,
      { method: 'GET' },
      false,
      expectedEmail
    ),
    gmailFetch(
      'https://gmail.googleapis.com/gmail/v1/users/me/labels/INBOX',
      { method: 'GET' },
      false,
      expectedEmail
    )
  ]);

  if (!listRes.ok) {
    return { status: 'error', error: listRes.error || 'Gmail API list failed' };
  }

  const msgs = Array.isArray(listRes.data?.messages) ? listRes.data.messages : [];
  const labelUnread =
    feedFilter === 'all' && typeof labelRes.data?.messagesUnread === 'number'
      ? labelRes.data.messagesUnread
      : null;
  const unreadCount =
    labelUnread !== null ? labelUnread : Math.max(msgs.length, Number(listRes.data?.resultSizeEstimate) || 0);

  if (msgs.length === 0) {
    return {
      status: 'ok',
      unreadCount: 0,
      accountLabel: expectedEmail,
      entries: []
    };
  }

  const cachedById = new Map();
  for (const cached of cachedEntries || []) {
    if (cached?.id) cachedById.set(cached.id, cached);
  }

  const toFetch = [];
  for (const m of msgs) {
    const atomId = hexIdToAtomId(m.id);
    if (!cachedById.has(atomId)) {
      toFetch.push({ rawId: m.id, atomId });
    }
  }

  const fetchedById = new Map();
  if (toFetch.length > 0) {
    const details = await Promise.all(
      toFetch.map((item) =>
        gmailFetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(item.rawId)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`,
          { method: 'GET' },
          false,
          expectedEmail
        )
      )
    );

    for (const res of details) {
      if (!res.ok || !res.data?.id) continue;
      const msg = res.data;
      const atomId = hexIdToAtomId(msg.id);
      const headers = msg.payload?.headers || [];
      const getHeader = (name) =>
        headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value || '';
      const { authorName, authorEmail } = parseFromHeader(getHeader('From'));
      const title = getHeader('Subject').trim() || '(No subject)';
      const issued = new Date(Number(msg.internalDate) || Date.now()).toISOString();
      const link = msg.threadId
        ? `https://mail.google.com/mail/u/${accountIndex}/#inbox/${msg.threadId}`
        : `https://mail.google.com/mail/u/${accountIndex}/#inbox`;

      fetchedById.set(atomId, {
        id: atomId,
        title,
        summary: msg.snippet || '',
        issued,
        link,
        authorName,
        authorEmail
      });
    }
  }

  const entries = [];
  for (const m of msgs) {
    const atomId = hexIdToAtomId(m.id);
    const entry = fetchedById.get(atomId) || cachedById.get(atomId);
    if (entry) entries.push(entry);
  }

  return {
    status: 'ok',
    unreadCount,
    accountLabel: expectedEmail,
    entries
  };
}
