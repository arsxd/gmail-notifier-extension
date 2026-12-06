import { Cache, getPreferenceValues, open } from '@raycast/api';
import { OAuthService } from '@raycast/utils';

const messageCache = new Cache({ namespace: 'gmail-messages' });
const bodyCache = new Cache({ namespace: 'gmail-bodies' });
const faviconCache = new Cache({ namespace: 'gmail-favicons' });

export function extractRootDomain(email: string): string {
  const domain = (email.split('@')[1] || '').toLowerCase().trim();
  if (!domain) return '';
  const parts = domain.split('.');
  if (parts.length <= 2) return domain;
  const lastTwo = parts.slice(-2).join('.');
  if (/^(co|com|org|net|ac|gov)\.[a-z]{2}$/.test(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return lastTwo;
}

export function getCachedFaviconUrl(rootDomain: string): string | null {
  if (!rootDomain) return null;
  const val = faviconCache.get(rootDomain);
  return val && val !== 'none' ? val : null;
}

async function resolveFaviconIfMissing(rootDomain: string): Promise<void> {
  if (!rootDomain || faviconCache.has(rootDomain)) return;
  const url = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(rootDomain)}&sz=64`;
  try {
    const res = await fetch(url);
    if (!res.ok) {
      faviconCache.set(rootDomain, 'none');
      return;
    }
    const buf = new Uint8Array(await res.arrayBuffer());
    // Check PNG signature + IHDR width (bytes 16..19); reject Google's 16x16 default globe
    const isPng =
      buf.length >= 24 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47;
    if (isPng) {
      const width = new DataView(buf.buffer, buf.byteOffset, buf.byteLength).getUint32(16, false);
      if (width <= 16) {
        faviconCache.set(rootDomain, 'none');
        return;
      }
    }
    faviconCache.set(rootDomain, url);
  } catch {
    faviconCache.set(rootDomain, 'none');
  }
}

interface Preferences {
  googleClientId: string;
  browserApp?: string;
}

export async function openGmailUrl(url: string): Promise<void> {
  const { browserApp } = getPreferenceValues<Preferences>();
  const app = browserApp && browserApp !== 'default' ? browserApp : undefined;
  try {
    await open(url, app);
  } catch {
    await open(url);
  }
}

export interface GmailMessage {
  id: string;
  threadId: string;
  subject: string;
  fromName: string;
  fromEmail: string;
  snippet: string;
  date: string;
  link: string;
}

let cachedService: OAuthService | null = null;
let cachedClientId = '';

function getGoogleOAuth(): OAuthService {
  const { googleClientId } = getPreferenceValues<Preferences>();
  const cleanId = googleClientId.trim();
  if (!cachedService || cachedClientId !== cleanId) {
    cachedClientId = cleanId;
    cachedService = OAuthService.google({
      clientId: cleanId,
      scope: 'https://www.googleapis.com/auth/gmail.modify'
    });
  }
  return cachedService;
}

let inFlightAuth: Promise<string> | null = null;

export async function authorizeGmail(): Promise<string> {
  if (!inFlightAuth) {
    inFlightAuth = getGoogleOAuth()
      .authorize()
      .finally(() => {
        inFlightAuth = null;
      });
  }
  return inFlightAuth;
}

export async function logoutGmail(): Promise<void> {
  await getGoogleOAuth().client.removeTokens();
}

async function gmailFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await authorizeGmail();
  const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init.headers || {})
    }
  });
  if (!res.ok) {
    throw new Error(`Gmail API error (${res.status})`);
  }
  return (await res.json()) as T;
}

function parseFromHeader(raw = ''): { fromName: string; fromEmail: string } {
  const match = raw.match(/^(?:"?([^"]*?)"?\s*)?<([^>]+@[^>]+)>$/);
  if (match) {
    const email = match[2].trim();
    return { fromName: match[1]?.trim() || email, fromEmail: email };
  }
  const trimmed = raw.trim();
  return { fromName: trimmed || 'Gmail', fromEmail: trimmed.includes('@') ? trimmed : '' };
}

export async function fetchUnreadMessages(): Promise<{ unreadCount: number; messages: GmailMessage[] }> {
  const [listData, labelData] = await Promise.all([
    gmailFetch<{ messages?: { id: string }[]; resultSizeEstimate?: number }>(
      `messages?q=${encodeURIComponent('is:unread in:inbox')}&maxResults=20`
    ),
    gmailFetch<{ messagesUnread?: number }>('labels/INBOX')
  ]);

  const rawMsgs = listData.messages || [];
  const unreadCount =
    typeof labelData.messagesUnread === 'number'
      ? labelData.messagesUnread
      : Math.max(rawMsgs.length, listData.resultSizeEstimate || 0);

  if (rawMsgs.length === 0) {
    return { unreadCount: 0, messages: [] };
  }

  const cachedMap = new Map<string, GmailMessage>();
  const missingIds: string[] = [];
  for (const m of rawMsgs) {
    const rawCached = messageCache.get(m.id);
    if (rawCached) {
      try {
        cachedMap.set(m.id, JSON.parse(rawCached) as GmailMessage);
        continue;
      } catch {
        // Ignore corrupt cache entry
      }
    }
    missingIds.push(m.id);
  }

  if (missingIds.length > 0) {
    const details = await Promise.all(
      missingIds.map((id) =>
        gmailFetch<{
          id: string;
          threadId: string;
          snippet?: string;
          internalDate?: string;
          payload?: { headers?: { name: string; value: string }[] };
        }>(`messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`)
      )
    );

    for (const msg of details) {
      const headers = msg.payload?.headers || [];
      const getHeader = (n: string) =>
        headers.find((h) => h.name.toLowerCase() === n.toLowerCase())?.value || '';
      const { fromName, fromEmail } = parseFromHeader(getHeader('From'));
      const parsed: GmailMessage = {
        id: msg.id,
        threadId: msg.threadId,
        subject: getHeader('Subject').trim() || '(No subject)',
        fromName,
        fromEmail,
        snippet: msg.snippet || '',
        date: new Date(Number(msg.internalDate) || Date.now()).toISOString(),
        link: `https://mail.google.com/mail/u/0/#inbox/${msg.threadId}`
      };
      cachedMap.set(msg.id, parsed);
      messageCache.set(msg.id, JSON.stringify(parsed));
    }
  }

  const messages: GmailMessage[] = rawMsgs
    .map((m) => cachedMap.get(m.id))
    .filter((m): m is GmailMessage => Boolean(m));

  const uniqueDomains = [...new Set(messages.map((m) => extractRootDomain(m.fromEmail)).filter(Boolean))];
  await Promise.all(uniqueDomains.map((d) => resolveFaviconIfMissing(d)));

  return { unreadCount, messages };
}

export async function fetchMessageBody(messageId: string): Promise<string> {
  const cached = bodyCache.get(messageId);
  if (cached !== undefined) return cached;

  const data = await gmailFetch<{ payload?: Record<string, unknown> }>(
    `messages/${encodeURIComponent(messageId)}?format=full`
  );
  const text = extractPlainText(data.payload).slice(0, 6000);
  if (text) {
    bodyCache.set(messageId, text);
  }
  return text;
}

function extractPlainText(part: Record<string, unknown> | undefined): string {
  if (!part) return '';
  const body = part.body as { data?: string } | undefined;
  const mimeType = String(part.mimeType || '');
  if (body?.data && (!mimeType || mimeType.startsWith('text/plain'))) {
    const b64 = body.data.replace(/-/g, '+').replace(/_/g, '/');
    return Buffer.from(b64, 'base64').toString('utf8');
  }
  const parts = part.parts as Record<string, unknown>[] | undefined;
  if (Array.isArray(parts)) {
    for (const child of parts) {
      const text = extractPlainText(child);
      if (text) return text;
    }
  }
  return '';
}

export async function markAsRead(messageId: string): Promise<void> {
  await gmailFetch(`messages/${encodeURIComponent(messageId)}/modify`, {
    method: 'POST',
    body: JSON.stringify({ removeLabelIds: ['UNREAD'] })
  });
}

export async function markAsUnread(messageId: string): Promise<void> {
  await gmailFetch(`messages/${encodeURIComponent(messageId)}/modify`, {
    method: 'POST',
    body: JSON.stringify({ addLabelIds: ['UNREAD'] })
  });
}

export async function archiveMessage(messageId: string): Promise<void> {
  await gmailFetch(`messages/${encodeURIComponent(messageId)}/modify`, {
    method: 'POST',
    body: JSON.stringify({ removeLabelIds: ['INBOX'] })
  });
}

export async function unarchiveMessage(messageId: string): Promise<void> {
  await gmailFetch(`messages/${encodeURIComponent(messageId)}/modify`, {
    method: 'POST',
    body: JSON.stringify({ addLabelIds: ['INBOX'] })
  });
}

export async function trashMessage(messageId: string): Promise<void> {
  await gmailFetch(`messages/${encodeURIComponent(messageId)}/trash`, { method: 'POST' });
}

export async function untrashMessage(messageId: string): Promise<void> {
  await gmailFetch(`messages/${encodeURIComponent(messageId)}/untrash`, { method: 'POST' });
}
