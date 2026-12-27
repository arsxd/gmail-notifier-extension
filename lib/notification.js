import { classifyEmail } from './otp.js';

function formatNotificationMessage(subject, summary) {
  const cleanSubject = (subject || '(No subject)').trim();
  const cleanSummary = (summary || '').trim().slice(0, 240);
  return cleanSummary ? `${cleanSubject}\n${cleanSummary}` : cleanSubject;
}

const CATEGORY_PREFIX = {
  security: 'Security · ',
  refund: 'Refund · ',
  statement: 'Statement · ',
  receipt: 'Receipt · ',
  renewal: 'Renewal · ',
  calendar: 'Invite · ',
  delivery: 'Delivery · ',
  travel: 'Travel · '
};

export function buildEmailNotificationOptions(
  entry,
  accountLabel,
  multiAccount,
  { copiedOk = false, apiConnected = false, showOtpInBanner = false, senderOnlyBanner = false } = {}
) {
  if (senderOnlyBanner) {
    return {
      kind: 'default',
      otp: '',
      apiButtons: apiConnected,
      title: entry.authorName,
      message: 'New message',
      contextMessage: multiAccount ? accountLabel : '',
      buttons: apiConnected
        ? [{ title: 'Mark as Read' }, { title: 'Archive' }]
        : [{ title: 'Mute Sender' }, { title: 'Mute Alerts 1h' }]
    };
  }

  const { kind, otp, amount } = classifyEmail(entry.title, entry.summary);
  if (kind === 'otp' && otp) {
    const cleanSubject = (entry.title || 'Verification Code').trim();
    const title = showOtpInBanner ? `${otp} · ${entry.authorName}` : `Verification Code · ${entry.authorName}`;
    const bodyText = showOtpInBanner ? cleanSubject : 'A verification code is available';
    return {
      kind,
      otp: copiedOk ? '' : otp,
      otpCopied: copiedOk,
      apiButtons: apiConnected,
      title,
      message: copiedOk ? `${bodyText} · Copied ✓` : bodyText,
      contextMessage: multiAccount ? accountLabel : '',
      requireInteraction: true,
      buttons: [
        ...(copiedOk ? [] : [{ title: showOtpInBanner ? `Copy ${otp}` : 'Copy Code' }]),
        { title: apiConnected ? 'Mark as Read' : 'Open' }
      ]
    };
  }

  let titlePrefix = CATEGORY_PREFIX[kind] || '';
  if (kind === 'transaction') {
    titlePrefix = amount ? `${amount} · ` : 'Transaction · ';
  }

  return {
    kind,
    otp: '',
    apiButtons: apiConnected,
    title: `${titlePrefix}${entry.authorName}`,
    message: formatNotificationMessage(entry.title, entry.summary),
    contextMessage: multiAccount ? accountLabel : '',
    forceRequireInteraction: kind === 'security',
    buttons: apiConnected
      ? [{ title: 'Mark as Read' }, { title: 'Archive' }]
      : [{ title: 'Mute Sender' }, { title: 'Mute Alerts 1h' }]
  };
}
