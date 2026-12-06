import { getPreferenceValues, OAuth } from '@raycast/api';

interface Preferences {
  googleClientId: string;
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

const oauthClient = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.AppURI,
  providerName: 'Gmail',
  providerIcon: 'icon.png',
  description: 'Connect your Google account to view and triage unread Gmail messages.'
});

export async function authorizeGmail(): Promise<string> {
  const { googleClientId } = getPreferenceValues<Preferences>();
  const existing = await oauthClient.getTokens();
  if (existing?.accessToken) {
    if (existing.refreshToken && existing.isExpired()) {
      const refreshed = await refreshToken(googleClientId, existing.refreshToken);
      await oauthClient.setTokens(refreshed);
      return refreshed.access_token;
    }
    return existing.accessToken;
  }

  const authRequest = await oauthClient.authorizationRequest({
    endpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
    clientId: googleClientId.trim(),
    scope: 'https://www.googleapis.com/auth/gmail.modify',
    extraParameters: { access_type: 'offline', prompt: 'consent' }
  });

  const { authorizationCode } = await oauthClient.authorize(authRequest);
  const tokens = await exchangeCode(googleClientId.trim(), authRequest, authorizationCode);
  await oauthClient.setTokens(tokens);
  return tokens.access_token;
}

async function exchangeCode(
  clientId: string,
  authRequest: OAuth.AuthorizationRequest,
  code: string
): Promise<OAuth.TokenResponse> {
  const params = new URLSearchParams({
    client_id: clientId,
    code,
    code_verifier: authRequest.codeVerifier,
    grant_type: 'authorization_code',
    redirect_uri: authRequest.redirectURI
  });
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params
  });
  if (!res.ok) {
    throw new Error(`Token exchange failed (${res.status})`);
  }
  return (await res.json()) as OAuth.TokenResponse;
}

async function refreshToken(clientId: string, token: string): Promise<OAuth.TokenResponse> {
  const params = new URLSearchParams({
    client_id: clientId,
    refresh_token: token,
    grant_type: 'refresh_token'
  });
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params
  });
  if (!res.ok) {
    await oauthClient.removeTokens();
    throw new Error(`Token refresh failed (${res.status})`);
  }
  const data = (await res.json()) as OAuth.TokenResponse;
  return { ...data, refresh_token: data.refresh_token || token };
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

  const details = await Promise.all(
    rawMsgs.map((m) =>
      gmailFetch<{
        id: string;
        threadId: string;
        snippet?: string;
        internalDate?: string;
        payload?: { headers?: { name: string; value: string }[] };
      }>(`messages/${encodeURIComponent(m.id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`)
    )
  );

  const messages: GmailMessage[] = details.map((msg) => {
    const headers = msg.payload?.headers || [];
    const getHeader = (n: string) =>
      headers.find((h) => h.name.toLowerCase() === n.toLowerCase())?.value || '';
    const { fromName, fromEmail } = parseFromHeader(getHeader('From'));
    return {
      id: msg.id,
      threadId: msg.threadId,
      subject: getHeader('Subject').trim() || '(No subject)',
      fromName,
      fromEmail,
      snippet: msg.snippet || '',
      date: new Date(Number(msg.internalDate) || Date.now()).toISOString(),
      link: `https://mail.google.com/mail/u/0/#inbox/${msg.threadId}`
    };
  });

  return { unreadCount, messages };
}

export async function fetchMessageBody(messageId: string): Promise<string> {
  const data = await gmailFetch<{ payload?: Record<string, unknown> }>(
    `messages/${encodeURIComponent(messageId)}?format=full`
  );
  return extractPlainText(data.payload).slice(0, 6000);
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

export async function archiveMessage(messageId: string): Promise<void> {
  await gmailFetch(`messages/${encodeURIComponent(messageId)}/modify`, {
    method: 'POST',
    body: JSON.stringify({ removeLabelIds: ['INBOX'] })
  });
}

export async function trashMessage(messageId: string): Promise<void> {
  await gmailFetch(`messages/${encodeURIComponent(messageId)}/trash`, { method: 'POST' });
}
