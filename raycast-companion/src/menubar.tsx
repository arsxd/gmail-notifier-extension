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

function pickEmailIcon(
  subject: string,
  fromName: string,
  otp: string | null
): { source: Icon; tintColor: Color } {
  if (otp) return { source: Icon.Key, tintColor: Color.Green };
  const text = `${subject} ${fromName}`.toLowerCase();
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

function truncate(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function cleanSender(name: string, email: string): string {
  const raw = (name || email || 'Gmail').trim();
  if (raw.includes('@')) {
    return raw.split('@')[0];
  }
  return raw;
}

function formatShortAge(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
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
              subtitle={truncate(cleanSender(msg.fromName, msg.fromEmail), 20)}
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
          messages.slice(0, 7).map((msg) => {
            const sender = cleanSender(msg.fromName, msg.fromEmail);
            const otp = extractOtpCode(msg.subject, msg.snippet);
            return (
              <MenuBarExtra.Item
                key={msg.id}
                icon={pickEmailIcon(msg.subject, msg.fromName, otp)}
                title={truncate(sender, 18)}
                subtitle={`${truncate(msg.subject, 28)} · ${formatShortAge(msg.date)}`}
                tooltip={`${msg.subject}\n${msg.snippet}`}
                onAction={() => open(msg.link)}
              />
            );
          })
        )}
      </MenuBarExtra.Section>

      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Open Gmail Inbox"
          icon={Icon.Sidebar}
          shortcut={{ modifiers: ['cmd'], key: 'o' }}
          onAction={() => launchCommand({ name: 'inbox', type: LaunchType.UserInitiated })}
        />
        <MenuBarExtra.Item
          title="Open in Browser"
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
