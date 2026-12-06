import {
  Clipboard,
  Color,
  Icon,
  LaunchType,
  launchCommand,
  MenuBarExtra,
  open,
  showHUD
} from '@raycast/api';
import { useCachedPromise } from '@raycast/utils';
import { fetchUnreadMessages } from './gmail';
import { extractOtpCode } from './otp';

function truncate(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

export default function MenuBarCommand() {
  const { data, isLoading, revalidate } = useCachedPromise(fetchUnreadMessages, [], {
    keepPreviousData: true
  });

  const unreadCount = data?.unreadCount ?? 0;
  const messages = data?.messages ?? [];

  const otpMessages = messages
    .map((msg) => ({ msg, otp: extractOtpCode(msg.subject, msg.snippet) }))
    .filter((item): item is { msg: (typeof messages)[number]; otp: string } => Boolean(item.otp));

  return (
    <MenuBarExtra
      icon={Icon.Envelope}
      title={unreadCount > 0 ? String(unreadCount) : undefined}
      tooltip={unreadCount > 0 ? `${unreadCount} unread Gmail messages` : 'All caught up'}
      isLoading={isLoading}
    >
      {otpMessages.length > 0 ? (
        <MenuBarExtra.Section title="Verification Codes">
          {otpMessages.slice(0, 3).map(({ msg, otp }) => (
            <MenuBarExtra.Item
              key={`otp-${msg.id}`}
              icon={{ source: Icon.Key, tintColor: Color.Green }}
              title={`Copy ${otp}`}
              subtitle={truncate(msg.fromName, 24)}
              tooltip={msg.subject}
              onAction={async () => {
                await Clipboard.copy(otp);
                await showHUD(`Copied OTP ${otp}`);
              }}
            />
          ))}
        </MenuBarExtra.Section>
      ) : null}

      <MenuBarExtra.Section title={unreadCount > 0 ? `Unread (${unreadCount})` : 'Inbox'}>
        {messages.length === 0 ? (
          <MenuBarExtra.Item icon={Icon.CheckCircle} title="All caught up" />
        ) : (
          messages.slice(0, 7).map((msg) => (
            <MenuBarExtra.Item
              key={msg.id}
              icon={Icon.CircleFilled}
              title={truncate(msg.fromName, 22)}
              subtitle={truncate(msg.subject, 34)}
              tooltip={`${msg.subject}\n${msg.snippet}`}
              onAction={() => open(msg.link)}
            />
          ))
        )}
      </MenuBarExtra.Section>

      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Search Inbox in Raycast"
          icon={Icon.MagnifyingGlass}
          shortcut={{ modifiers: ['cmd'], key: 'o' }}
          onAction={() => launchCommand({ name: 'inbox', type: LaunchType.UserInitiated })}
        />
        <MenuBarExtra.Item
          title="Open Gmail"
          icon={Icon.Globe}
          shortcut={{ modifiers: ['cmd'], key: 'g' }}
          onAction={() => open('https://mail.google.com/mail/u/0/#inbox')}
        />
        <MenuBarExtra.Item
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={{ modifiers: ['cmd'], key: 'r' }}
          onAction={() => revalidate()}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
