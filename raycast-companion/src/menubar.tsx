import { Clipboard, Icon, MenuBarExtra, open, showHUD } from '@raycast/api';
import { useCachedPromise } from '@raycast/utils';
import { fetchUnreadMessages } from './gmail';
import { extractOtpCode } from './otp';

export default function MenuBarCommand() {
  const { data, isLoading } = useCachedPromise(fetchUnreadMessages, [], {
    keepPreviousData: true
  });

  const unreadCount = data?.unreadCount ?? 0;
  const messages = data?.messages ?? [];

  return (
    <MenuBarExtra
      icon={Icon.Envelope}
      title={unreadCount > 0 ? String(unreadCount) : undefined}
      tooltip={unreadCount > 0 ? `${unreadCount} unread Gmail messages` : 'All caught up'}
      isLoading={isLoading}
    >
      {messages.length === 0 ? (
        <MenuBarExtra.Item title="All caught up — no unread mail" />
      ) : (
        messages.slice(0, 10).map((msg) => {
          const otp = extractOtpCode(msg.subject, msg.snippet);
          return (
            <MenuBarExtra.Item
              key={msg.id}
              title={otp ? `[OTP ${otp}] ${msg.fromName}` : msg.fromName}
              subtitle={msg.subject}
              onAction={async () => {
                if (otp) {
                  await Clipboard.copy(otp);
                  await showHUD(`Copied OTP ${otp}`);
                } else {
                  await open(msg.link);
                }
              }}
            />
          );
        })
      )}
      <MenuBarExtra.Separator />
      <MenuBarExtra.Item
        title="Open Gmail"
        icon={Icon.Globe}
        onAction={() => open('https://mail.google.com/mail/u/0/#inbox')}
      />
    </MenuBarExtra>
  );
}
