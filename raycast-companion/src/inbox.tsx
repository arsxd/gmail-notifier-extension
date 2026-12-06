import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Icon,
  Image,
  List,
  showToast,
  Toast
} from '@raycast/api';
import { getFavicon, useCachedPromise } from '@raycast/utils';
import { useState } from 'react';
import {
  archiveMessage,
  fetchMessageBody,
  fetchUnreadMessages,
  GmailMessage,
  logoutGmail,
  markAsRead,
  markAsUnread,
  openGmailUrl,
  trashMessage,
  unarchiveMessage,
  untrashMessage
} from './gmail';
import { extractOtpCode } from './otp';

type FilterMode = 'all' | 'otp' | 'today';

const PERSONAL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'icloud.com',
  'me.com',
  'proton.me',
  'protonmail.com'
]);

function extractRootDomain(email: string): string {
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

function getEmailIcon(email: string): Image.ImageLike {
  const rootDomain = extractRootDomain(email);
  if (!rootDomain || PERSONAL_DOMAINS.has(rootDomain)) {
    return { source: Icon.PersonCircle, tintColor: Color.Blue };
  }
  return getFavicon(`https://${rootDomain}`, {
    size: 64,
    mask: Image.Mask.RoundedRectangle,
    fallback: Icon.Envelope
  });
}

function formatShortAge(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d`;
  const months = Math.floor(days / 30);
  return `${months}mo`;
}

function cleanBodyText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/https?:\/\/[^\s)>\]]{60,}/g, (u) => `${u.slice(0, 48)}…`)
    .replace(/\n{3,}/g, '\n\n')
    .split('\n\n')
    .map((para) =>
      para
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .join(' ')
    )
    .filter(Boolean)
    .join('\n\n')
    .trim();
}

function cleanDisplayName(name: string, email: string): string {
  const raw = (name || email || 'Gmail').trim();
  if (raw.includes('@')) {
    return raw.split('@')[0];
  }
  return raw;
}

function formatReadableDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });
}

export default function InboxCommand() {
  const [showingDetail, setShowingDetail] = useState(true);
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const { data, isLoading, revalidate, mutate } = useCachedPromise(fetchUnreadMessages, [], {
    keepPreviousData: true
  });

  const { data: bodyText, isLoading: isBodyLoading } = useCachedPromise(
    async (id: string) => fetchMessageBody(id),
    [selectedId ?? ''],
    { execute: showingDetail && Boolean(selectedId) }
  );

  async function runMessageAction(
    msg: GmailMessage,
    label: string,
    fn: (id: string) => Promise<void>,
    undoFn?: (id: string) => Promise<void>
  ) {
    const toast = await showToast({ style: Toast.Style.Animated, title: `${label}…` });
    try {
      await mutate(fn(msg.id), {
        optimisticUpdate(prev) {
          if (!prev) return prev;
          return {
            unreadCount: Math.max(0, prev.unreadCount - 1),
            messages: prev.messages.filter((m) => m.id !== msg.id)
          };
        }
      });
      toast.style = Toast.Style.Success;
      toast.title = label;
      if (undoFn) {
        toast.primaryAction = {
          title: 'Undo',
          shortcut: { modifiers: ['cmd'], key: 'z' },
          onAction: async () => {
            await undoFn(msg.id);
            await revalidate();
            await showToast({ style: Toast.Style.Success, title: `Undid ${label.toLowerCase()}` });
          }
        };
      }
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = err instanceof Error ? err.message : `Failed: ${label}`;
    }
  }

  const allMessages = data?.messages ?? [];
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const filteredMessages = allMessages.filter((msg) => {
    if (filterMode === 'otp') {
      return Boolean(extractOtpCode(msg.subject, msg.snippet));
    }
    if (filterMode === 'today') {
      return new Date(msg.date).getTime() >= startOfToday.getTime();
    }
    return true;
  });

  const otpItems = filteredMessages.filter((m) => Boolean(extractOtpCode(m.subject, m.snippet)));
  const regularItems = filteredMessages.filter((m) => !extractOtpCode(m.subject, m.snippet));

  function renderItem(msg: GmailMessage) {
    const otp = extractOtpCode(msg.subject, msg.snippet);
    const accessories: List.Item.Accessory[] = [];
    if (otp) {
      accessories.push({ tag: { value: `OTP ${otp}`, color: Color.Green } });
    }
    accessories.push({ date: new Date(msg.date) });

    const displayName = cleanDisplayName(msg.fromName, msg.fromEmail);
    const fromMeta =
      msg.fromEmail && msg.fromEmail.toLowerCase() !== displayName.toLowerCase()
        ? `${displayName} (${msg.fromEmail})`
        : msg.fromEmail || displayName;

    const rawBody =
      selectedId === msg.id && bodyText
        ? cleanBodyText(bodyText)
        : msg.snippet || '_Loading message…_';
    const highlightedBody = otp
      ? rawBody.replace(new RegExp(`\\b(${otp})\\b`, 'g'), '**`$1`**')
      : rawBody;
    const detailMarkdown = otp
      ? `# \`${otp}\`\n\n---\n\n### ${msg.subject}\n\n${highlightedBody}`
      : `## ${msg.subject}\n\n---\n\n${highlightedBody}`;

    return (
      <List.Item
        key={msg.id}
        id={msg.id}
        icon={getEmailIcon(msg.fromEmail)}
        title={
          showingDetail
            ? otp
              ? `${displayName} · ${formatShortAge(msg.date)}`
              : msg.subject
            : displayName
        }
        subtitle={showingDetail ? undefined : msg.subject}
        keywords={[msg.fromName, msg.fromEmail, msg.subject, otp || ''].filter(Boolean)}
        accessories={
          showingDetail
            ? otp
              ? [{ tag: { value: otp, color: Color.Green } }]
              : [{ text: formatShortAge(msg.date) }]
            : accessories
        }
        detail={
          <List.Item.Detail
            isLoading={isBodyLoading && selectedId === msg.id}
            markdown={detailMarkdown}
            metadata={
              <List.Item.Detail.Metadata>
                <List.Item.Detail.Metadata.Label title="From" text={fromMeta} />
                <List.Item.Detail.Metadata.Label
                  title="Received"
                  text={formatReadableDate(msg.date)}
                />
                <List.Item.Detail.Metadata.Link
                  title="Gmail"
                  target={msg.link}
                  text="Open Thread ↗"
                />
                {otp ? (
                  <>
                    <List.Item.Detail.Metadata.Separator />
                    <List.Item.Detail.Metadata.TagList title="Verification Code">
                      <List.Item.Detail.Metadata.TagList.Item text={otp} color={Color.Green} />
                    </List.Item.Detail.Metadata.TagList>
                  </>
                ) : null}
              </List.Item.Detail.Metadata>
            }
          />
        }
        actions={
          <ActionPanel>
            <ActionPanel.Section>
              {otp ? (
                <Action
                  title={`Copy OTP (${otp})`}
                  icon={Icon.Clipboard}
                  onAction={async () => {
                    await Clipboard.copy(otp);
                    await showToast({ style: Toast.Style.Success, title: `Copied ${otp}` });
                  }}
                />
              ) : null}
              <Action
                title="Open in Gmail"
                icon={Icon.Globe}
                shortcut={otp ? { modifiers: ['cmd'], key: 'o' } : undefined}
                onAction={() => openGmailUrl(msg.link)}
              />
              <Action.CopyToClipboard
                title="Copy Message Text"
                content={rawBody}
                shortcut={{ modifiers: ['cmd', 'shift'], key: 'm' }}
              />
              {msg.fromEmail ? (
                <Action.CopyToClipboard
                  title="Copy Sender Email"
                  content={msg.fromEmail}
                  shortcut={{ modifiers: ['cmd', 'shift'], key: 'c' }}
                />
              ) : null}
              <Action
                title={showingDetail ? 'Compact List View' : 'Split Preview View'}
                icon={Icon.Sidebar}
                shortcut={{ modifiers: ['cmd'], key: 'p' }}
                onAction={() => setShowingDetail((prev) => !prev)}
              />
            </ActionPanel.Section>
            <ActionPanel.Section title="Triage">
              <Action
                title="Mark as Read"
                icon={Icon.Checkmark}
                shortcut={{ modifiers: ['cmd'], key: 'e' }}
                onAction={() => runMessageAction(msg, 'Marked as read', markAsRead, markAsUnread)}
              />
              <Action
                title="Archive"
                icon={Icon.Tray}
                shortcut={{ modifiers: ['cmd'], key: 'y' }}
                onAction={() => runMessageAction(msg, 'Archived', archiveMessage, unarchiveMessage)}
              />
              <Action
                title="Move to Trash"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={{ modifiers: ['cmd'], key: 'backspace' }}
                onAction={() => runMessageAction(msg, 'Moved to Trash', trashMessage, untrashMessage)}
              />
              <Action
                title="Compose in Gmail"
                icon={Icon.NewDocument}
                shortcut={{ modifiers: ['cmd'], key: 'n' }}
                onAction={() => openGmailUrl('https://mail.google.com/mail/u/0/#inbox?compose=new')}
              />
            </ActionPanel.Section>
            <ActionPanel.Section title="Filter & Account">
              <Action
                title="Show All Unread"
                icon={Icon.Tray}
                shortcut={{ modifiers: ['cmd'], key: '1' }}
                onAction={() => setFilterMode('all')}
              />
              <Action
                title="Show Verification Codes"
                icon={Icon.Key}
                shortcut={{ modifiers: ['cmd'], key: '2' }}
                onAction={() => setFilterMode('otp')}
              />
              <Action
                title="Show Today's Mail"
                icon={Icon.Calendar}
                shortcut={{ modifiers: ['cmd'], key: '3' }}
                onAction={() => setFilterMode('today')}
              />
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={{ modifiers: ['cmd'], key: 'r' }}
                onAction={() => revalidate()}
              />
              <Action
                title="Sign Out Google Account"
                icon={Icon.Logout}
                style={Action.Style.Destructive}
                onAction={async () => {
                  await logoutGmail();
                  await showToast({ style: Toast.Style.Success, title: 'Signed out' });
                  await revalidate();
                }}
              />
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  }

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showingDetail}
      filtering={{ keepSectionOrder: true }}
      navigationTitle={data ? `Gmail Inbox (${data.unreadCount} unread)` : 'Gmail Inbox'}
      onSelectionChange={(id) => setSelectedId(id)}
      searchBarPlaceholder="Search by sender, subject, or OTP…"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter unread messages"
          value={filterMode}
          onChange={(v) => setFilterMode(v as FilterMode)}
        >
          <List.Dropdown.Item title="All Unread" value="all" icon={Icon.Tray} />
          <List.Dropdown.Item title="Verification Codes" value="otp" icon={Icon.Key} />
          <List.Dropdown.Item title="Today" value="today" icon={Icon.Calendar} />
        </List.Dropdown>
      }
    >
      {filteredMessages.length === 0 && !isLoading ? (
        <List.EmptyView
          icon={Icon.CheckCircle}
          title="All caught up"
          description="No matching unread messages in Inbox."
        />
      ) : (
        <>
          {otpItems.length > 0 ? (
            <List.Section title="Verification Codes" subtitle={String(otpItems.length)}>
              {otpItems.map(renderItem)}
            </List.Section>
          ) : null}
          {regularItems.length > 0 ? (
            <List.Section title="Unread" subtitle={String(data?.unreadCount ?? regularItems.length)}>
              {regularItems.map(renderItem)}
            </List.Section>
          ) : null}
        </>
      )}
    </List>
  );
}
