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

export default function InboxCommand() {
  const [showingDetail, setShowingDetail] = useState(false);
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

  const messages = data?.messages ?? [];

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showingDetail}
      onSelectionChange={(id) => setSelectedId(id)}
      searchBarPlaceholder="Search unread Gmail…"
    >
      {messages.length === 0 && !isLoading ? (
        <List.EmptyView icon={Icon.CheckCircle} title="All caught up" description="No unread messages in Inbox." />
      ) : (
        messages.map((msg) => {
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
              icon={Icon.Envelope}
              title={msg.fromName}
              subtitle={msg.subject}
              accessories={showingDetail ? undefined : accessories}
              detail={
                <List.Item.Detail
                  isLoading={isBodyLoading && selectedId === msg.id}
                  markdown={`### ${msg.subject}\n**From:** ${msg.fromName} (${msg.fromEmail})\n\n---\n\n${
                    bodyText || msg.snippet || '_Loading message…_'
                  }`}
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
                    title={showingDetail ? 'Hide Preview' : 'Preview Message'}
                    icon={Icon.Eye}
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
        })
      )}
    </List>
  );
}
