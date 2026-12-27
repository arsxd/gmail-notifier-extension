// Local explanations remain available without loading the manual.
export const settingHelp = {
  accounts: 'Choose which inboxes to check. For a second inbox, sign in to Gmail with that address in this Chrome profile, then click Add account.',
  actions: 'Connect Gmail to preview, mark as read, archive or trash mail here. This grants permission to read and change mail. Skip it for alerts and codes.',
  presets: 'Balanced shows codes in alerts. Quiet turns off sound, Private hides message details and Codes only skips other mail. Auto-copy is independent of this choice.',
  'codes-only': 'Get alerts only for sign-in codes. Other unread mail still appears in the popup. Your “Notify for” filter still applies.',
  'notify-for': 'Choose which mail to check. Use All Inbox Unread if a code might arrive outside Primary or Important.',
  sound: 'Choose the sound for new mail. Silent keeps alerts on screen without a chime.',
  'keep-banner': 'Ask Chrome to keep alerts on screen until you close them. Your computer controls how long they stay visible.',
  'sender-only': 'Show who sent the message and hide the subject, preview and code. Your mailbox address may still appear.',
  'test-alert': 'Show a practice alert on this computer. This checks desktop notifications without sending an email.',
  muted: 'Mail from these senders stays in your inbox without alerts. Click × beside an address to hear from it again.',
  'banner-codes': 'Show the digits so you can type them if copying fails. Turn this off before sharing your screen.',
  'auto-copy': 'A clear sign-in code replaces what you last copied. Check uncertain codes in Gmail. When you see “Copied ✓”, paste it on the page where you requested it.',
  'reveal-code': 'Cover the digits in the popup until you click Reveal code. Use the banner setting above to hide them in desktop alerts too.',
  'clear-clipboard': 'After a minute, try to clear the copied code if it’s still on your clipboard. Chrome will ask for permission to read the clipboard.',
  shortcuts: 'Open the popup or copy your latest code with the keyboard. Set or change the keys in Chrome’s extension shortcuts.',
  theme: 'Choose Light or Dark, or use System to follow your computer’s appearance.',
  glass: 'Add subtle highlights to buttons and tabs. Turn it off for solid controls.',
  spacing: 'Compact fits more messages in the popup. Comfortable leaves more room between them.',
  grouping: 'Keep replies together. Click “+1 more” to see the rest, or turn this off to show each message separately.',
  'pwa-badge': 'Open Gmail as an installed app on Mac or Windows. The last app window you used controls the count. Add its account in Settings. Regular tabs do not change which account is shown.',
  indicator: 'Show a red dot or the unread count on the toolbar envelope. Off hides the indicator and keeps alerts on.',
  'time-format': 'Choose a 12-hour or 24-hour clock, or follow your computer’s time format.',
  delivery: 'Last sync shows when mail was checked. Active interval shows how often Chrome checks. With push on, Last push shows the most recent signal.',
  backup: 'Choose how often to check when push is unavailable. Longer gaps mean fewer checks but can delay alerts with Gmail closed.',
  pause: 'Stop checking for new mail. Click Resume to start again. To silence alerts while checks continue, use Snooze alerts instead.',
  reconnect: 'Try to restart Instant Push for the connected address. Check that it matches the inbox you want to watch.',
  push: 'Leave this off for regular alerts and codes. Instant Push can check sooner with Gmail closed, but requires a private server you set up.',
  'worker-url': 'Enter the address of your own Cloudflare Worker ending in .workers.dev. Leave out paths and secret tokens.',
  'vapid-key': 'Use the public key from your own Worker configuration. Never paste a private key or a sign-in code here.',
  topic: 'Use the full topic name from your Google Cloud project. If you haven’t set up a private relay, skip this and leave push off.',
  diagnostics: 'Check notification permission and whether Chrome is scheduled to check your mail. Use this if alerts are missing or late.'
};

export function installSettingHelp() {
  const panel = document.getElementById('setting-help');
  const link = panel.querySelector('a');
  const close = panel.querySelector('button');
  const title = panel.querySelector('strong');
  const copy = panel.querySelector('p');
  const guide = chrome.runtime.getManifest().homepage_url;
  let active, pinned = false, timer;

  function dismiss(restoreFocus = false) {
    clearTimeout(timer);
    if (!active) return;
    const trigger = active;
    active = null;
    pinned = false;
    panel.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) trigger.focus({preventScroll:true});
  }

  function place() {
    const rect = active.getBoundingClientRect();
    const gap = 6, edge = 8;
    const width = Math.min(innerWidth, document.body.clientWidth);
    panel.style.left = Math.max(edge, Math.min(width - panel.offsetWidth - edge,
      rect.left + rect.width/2 - panel.offsetWidth/2)) + 'px';
    const below = rect.bottom + gap;
    const top = below + panel.offsetHeight <= innerHeight - edge ? below :
      Math.max(edge, rect.top - panel.offsetHeight - gap);
    panel.style.top = top + 'px';
  }

  function show(trigger, lock) {
    clearTimeout(timer);
    if (trigger !== active) {
      dismiss();
      active = trigger;
      const topic = trigger.dataset.topic;
      title.textContent = trigger.getAttribute('aria-label').replace('Help for ', '');
      copy.textContent = settingHelp[topic];
      link.href = guide + '#' + topic;
      panel.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      place();
    }
    pinned = lock;
  }

  function leave() {
    clearTimeout(timer);
    if (!pinned) timer = setTimeout(() => dismiss(), 250);
  }

  for (const trigger of document.querySelectorAll('.guide-link')) {
    trigger.setAttribute('aria-description', settingHelp[trigger.dataset.topic]);
    trigger.addEventListener('pointerenter', event => {
      if (event.pointerType === 'touch' || pinned) return;
      clearTimeout(timer);
      timer = setTimeout(() => show(trigger, false), 240);
    });
    trigger.addEventListener('pointerleave', leave);
    trigger.addEventListener('click', event => {
      if (active === trigger && pinned) return dismiss();
      show(trigger, true);
      if (!event.detail) link.focus({preventScroll:true});
    });
  }
  panel.addEventListener('pointerenter', () => clearTimeout(timer));
  panel.addEventListener('pointerleave', leave);
  panel.addEventListener('focusin', () => { clearTimeout(timer); pinned = true; });
  close.addEventListener('click', () => dismiss(true));
  document.addEventListener('pointerdown', event => {
    if (!panel.contains(event.target) && !event.target.closest('.guide-link')) dismiss();
  });
  document.addEventListener('focusin', event => {
    if (active && event.target !== active && !panel.contains(event.target)) dismiss();
  });
  document.addEventListener('keydown', event => {
    if (!active) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      dismiss(panel.contains(document.activeElement));
    } else if (event.key === 'Tab' && event.target === active && !event.shiftKey && pinned) {
      event.preventDefault();
      link.focus({preventScroll:true});
    }
  });
  document.getElementById('view-settings').addEventListener('scroll', () => dismiss());
  window.addEventListener('resize', () => { if (active) place(); });
}
