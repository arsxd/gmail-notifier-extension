import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Icon,
  List,
  showToast,
  Toast
} from '@raycast/api';
import { useCachedPromise } from '@raycast/utils';
import { useState } from 'react';
import {
  archiveMessage,
  fetchMessageBody,
  fetchUnreadMessages,
  GmailMessage,
  markAsRead,
  trashMessage
} from './gmail';
import { extractOtpCode } from './otp';

type FilterMode = 'all' | 'otp' | 'today';

function pickEmailIcon(msg: GmailMessage, otp: string | null): { source: Icon; tintColor: Color } {
  if (otp) return { source: Icon.Key, tintColor: Color.Green };
  const text = `${msg.subject} ${msg.fromName}`.toLowerCase();
  if (/\b(security|alert|sign-?in|password|suspicious|unrecogni[sz]ed|2fa)\b/.test(text)) {
    return { source: Icon.Shield, tintColor: Color.Orange };
  }
  if (/\b(itinerary|flight|pnr|boarding|indigo|airline|booking|trip)\b/.test(text)) {
    return { source: Icon.Airplane, tintColor: Color.Blue };
  }
  if (/\b(card|mandate|payment|invoice|receipt|statement|order|bank|transaction)\b/.test(text)) {
    return { source: Icon.CreditCard, tintColor: Color.Purple };
  }
  return { source: Icon.Envelope, tintColor: Color.SecondaryText };
}

function formatShortAge(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function cleanBodyText(raw: string): string {
  return raw
    .replace(/https?:\/\/[^\s)>\]]{60,}/g, (u) => `${u.slice(0, 48)}…`)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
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
    fn: (id: string) => Promise<void>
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

    return (
      <List.Item
        key={msg.id}
        id={msg.id}
        icon={pickEmailIcon(msg, otp)}
        title={msg.fromName}
        subtitle={
          showingDetail
            ? msg.subject.length > 26
              ? `${msg.subject.slice(0, 25)}…`
              : msg.subject
            : msg.subject
        }
        accessories={
          showingDetail
            ? [{ text: formatShortAge(msg.date) }]
            : accessories
        }
        detail={
          <List.Item.Detail
            isLoading={isBodyLoading && selectedId === msg.id}
            markdown={`### ${msg.subject}\n\n${
              selectedId === msg.id && bodyText
                ? cleanBodyText(bodyText)
                : msg.snippet || '_Loading message…_'
            }`}
            metadata={
              <List.Item.Detail.Metadata>
                <List.Item.Detail.Metadata.Label title="From" text={msg.fromName} />
                {msg.fromEmail ? (
                  <List.Item.Detail.Metadata.Label title="Email" text={msg.fromEmail} />
                ) : null}
                <List.Item.Detail.Metadata.Label
                  title="Received"
                  text={new Date(msg.date).toLocaleString()}
                />
                {otp ? (
                  <List.Item.Detail.Metadata.TagList title="Verification Code">
                    <List.Item.Detail.Metadata.TagList.Item text={otp} color={Color.Green} />
                  </List.Item.Detail.Metadata.TagList>
                ) : null}
              </List.Item.Detail.Metadata>
            }
          />
        }
        actions={
          <ActionPanel>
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
            <Action.OpenInBrowser title="Open in Gmail" url={msg.link} />
            <Action
              title={showingDetail ? 'Compact List View' : 'Split Preview View'}
              icon={Icon.Sidebar}
              shortcut={{ modifiers: ['cmd'], key: 'p' }}
              onAction={() => setShowingDetail((prev) => !prev)}
            />
            <Action
              title="Mark as Read"
              icon={Icon.Checkmark}
              shortcut={{ modifiers: ['cmd'], key: 'e' }}
              onAction={() => runMessageAction(msg, 'Marked as read', markAsRead)}
            />
            <Action
              title="Archive"
              icon={Icon.Tray}
              shortcut={{ modifiers: ['cmd'], key: 'y' }}
              onAction={() => runMessageAction(msg, 'Archived', archiveMessage)}
            />
            <Action
              title="Move to Trash"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              shortcut={{ modifiers: ['cmd'], key: 'backspace' }}
              onAction={() => runMessageAction(msg, 'Moved to Trash', trashMessage)}
            />
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={{ modifiers: ['cmd'], key: 'r' }}
              onAction={() => revalidate()}
            />
          </ActionPanel>
        }
      />
    );
  }

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showingDetail}
      onSelectionChange={(id) => setSelectedId(id)}
      searchBarPlaceholder="Search unread Gmail…"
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
