import {
  Clipboard,
  Color,
  Icon,
  Image,
  LaunchType,
  launchCommand,
  MenuBarExtra,
  showHUD
} from '@raycast/api';
import { getFavicon, useCachedPromise } from '@raycast/utils';
import { fetchUnreadMessages, openGmailUrl } from './gmail';
import { extractOtpCode } from './otp';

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
              icon={getEmailIcon(msg.fromEmail)}
              title={`Copy ${otp}`}
              subtitle={`${truncate(cleanSender(msg.fromName, msg.fromEmail), 16)} · ${formatShortAge(msg.date)}`}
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
            return (
              <MenuBarExtra.Item
                key={msg.id}
                icon={getEmailIcon(msg.fromEmail)}
                title={truncate(sender, 24)}
                subtitle={truncate(msg.subject, 36)}
                tooltip={`${msg.subject} (${formatShortAge(msg.date)})\n${msg.snippet}`}
                onAction={() => openGmailUrl(msg.link)}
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
          onAction={() => openGmailUrl('https://mail.google.com/mail/u/0/#inbox')}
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
