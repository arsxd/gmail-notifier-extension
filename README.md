# Heads Up for Gmail – Alerts & OTP Auto-Copy

**Stay on the page where you need the code.** Get a Gmail alert, copy the digits in one click and paste them into the sign-in form. Turn on [Auto-copy](https://arsxd.github.io/gmail-notifier-extension/#auto-copy) to skip the click. When you see **Copied ✓**, press **⌘ V** on Mac or **Ctrl V** on Windows or Linux. Auto-copy starts off because it replaces your clipboard.

**[Add to Chrome](https://chromewebstore.google.com/detail/heads-up-for-gmail-%E2%80%93-aler/jfaiefoeloppgafmhmhdpoppkpfgebba)** · **[Watch Heads Up for Gmail in 54 seconds](https://arsxd.github.io/gmail-notifier-extension/#watch)** · **[Try the notification demo](https://arsxd.github.io/gmail-notifier-extension/#demo)** · [Setup walkthrough](https://arsxd.github.io/gmail-notifier-extension/#start) · [Settings guide](https://arsxd.github.io/gmail-notifier-extension/#features) · [Troubleshooting](https://arsxd.github.io/gmail-notifier-extension/#help) · [Privacy](https://arsxd.github.io/gmail-notifier-extension/privacy.html)

[![Heads Up 1.2.3 showing a sign-in code and grouped replies in the Chrome popup](docs/overview.png)](https://arsxd.github.io/gmail-notifier-extension/#watch)

**One toolbar icon for several inboxes.** Pick a dot or a total unread count. The installed Gmail app can show a separate count for its active inbox on supported desktops. Find it under **Settings → Appearance → Gmail app unread count**.

| [Copy sign-in codes](https://arsxd.github.io/gmail-notifier-extension/#codes) | [Switch inboxes](https://arsxd.github.io/gmail-notifier-extension/#accounts) |
| --- | --- |
| ![Auto-copy confirmation and pasted sign-in code](docs/codes.png) | ![Two inboxes and a simulated Gmail Dock count for the active account](docs/accounts.png) |
| [Preview and archive](https://arsxd.github.io/gmail-notifier-extension/#actions) | [Choose your alerts](https://arsxd.github.io/gmail-notifier-extension/#features) |
| ![Inline message preview](docs/actions.png) | ![Delivery alert and notification preferences](docs/preferences.png) |

*These screenshots use fictional mail from versions 1.2.3 and 1.2.4. Desktop banners, the Dock and the sign-in form are illustrations. Appearance and available actions vary by device.*

## Start with one inbox

**Using version 1.2.3?** Check your address on the welcome tab, choose an alert preset and click **Send test notification**. Set Auto-copy last because changing a preset in 1.2.3 turns it off. The steps below show the [1.2.4 welcome tab](docs/welcome.png).

1. **Install in desktop Chrome.** Open [Heads Up for Gmail in the Chrome Web Store](https://chromewebstore.google.com/detail/heads-up-for-gmail-%E2%80%93-aler/jfaiefoeloppgafmhmhdpoppkpfgebba) and choose **Add to Chrome → Add extension**.
2. **Check your inbox.** If the welcome tab shows the right address, you’re ready. Otherwise open Gmail in this Chrome profile, sign in and click **Check again**. For work or school mail, click **Add another account** and choose the address. You can return anytime from **Settings → Setup assistant**.
3. **Choose your alerts.** Click **Next → Alert settings**, choose your preferences and click **Continue**. Registered local test builds may offer **Gmail Actions** next. Choose **Maybe later** to keep using alerts and codes without extra access.
4. **Pin Heads Up for quick access.** Click Chrome’s puzzle piece, then the pin beside Heads Up for Gmail. This step is optional and is skipped if Chrome detects the pin.
5. **Check your notifications.** Heads Up sends one desktop test automatically. Click the notification or **Yes, I saw it**. If nothing appears, choose **I didn’t see it** for help and try again. You can also **Skip for now**. No email is sent. Click **Done** to close setup.
6. **Check new mail separately.** Send yourself a message from another email account. Leave it unread, keep Chrome running and check for an alert. [If the test worked but the email didn’t appear](https://arsxd.github.io/gmail-notifier-extension/#delivery), review your filters and delivery status.

Basic alerts and manual code copying work with your signed-in Gmail session. [Add account](https://arsxd.github.io/gmail-notifier-extension/#accounts) selects another mailbox. [Connect Gmail](https://arsxd.github.io/gmail-notifier-extension/#actions) grants additional permission to read and change messages for one address. You can skip it unless you want Gmail Actions or Instant Push.

## Get codes ready to paste

Choose **Auto-copy sign-in codes** in the setup assistant or open the blue envelope → **Settings → Codes & privacy → Auto-copy OTP to clipboard**. This is off by default because a new code replaces whatever you copied last. Changing your alert preset preserves this choice in 1.2.4.

Turn **Show OTP codes in banners** off to hide the digits. You can still paste the code on the site where you requested it. [See how clipboard cleanup works](https://arsxd.github.io/gmail-notifier-extension/#clear-clipboard).

## Choose a starting point

Choose **Next → Alert settings** on the welcome tab to set which mail triggers alerts, sound, code visibility and unread badges. For one-click presets, open **Settings → Notifications → Alert preset**. The [public demo](https://arsxd.github.io/gmail-notifier-extension/#demo) leaves your clipboard alone.

| Preset | Best for | What happens |
| --- | --- | --- |
| **Balanced** · default | Everyday mail | All unread inbox alerts with a soft chime and visible sign-in codes |
| **Quiet** | Meetings | All unread inbox alerts without sound |
| **Private** | Screen sharing | Sender-only banners and masked popup codes |
| **Codes only** | Sign-ins | Alerts for detected verification codes while other unread mail stays in the popup |

In 1.2.4, presets leave auto-copy unchanged. Only Balanced shows the digits in alerts, so you can type a code if copying fails. Existing settings are preserved on update. [Compare settings](https://arsxd.github.io/gmail-notifier-extension/#presets)

## Know when mail arrives

Keep Gmail open in a background tab for faster detection. With Gmail tabs closed, Chrome checks every minute by default. Delivery times vary.

**Installed Gmail app (PWA)** — Under **Settings → Appearance → Gmail app unread count**, show the unread count for the account in your last focused Gmail app window. Leave the app open on a supported Mac or Windows desktop. Regular browser tabs do not control this badge.

Version 1.2.3 defaults to a red dot. New 1.2.4 installs show the unread count on the blue envelope. Prefer a red dot or no badge? Choose **Settings → Appearance → [Toolbar indicator](https://arsxd.github.io/gmail-notifier-extension/#indicator)**. Hover over the envelope to see the total and the count for each inbox.

## What can I do from an alert?

| Example | Available actions when supported |
| --- | --- |
| New mail | Click the alert to open Gmail. Mute the sender or silence all alerts for one hour. |
| New mail with Gmail Actions | Mark as Read or Archive directly from the banner. |
| Auto-copy succeeded | **Copied ✓** means you can paste. The remaining button opens the email or marks it as read if connected. |
| Manual copy or Auto-copy failed | Copy the detected code. The second button opens the email or marks it as read for a connected mailbox. |
| Hidden code | Copy Code keeps the digits out of the banner. Sender only also hides the subject and removes the copy button. |
| Recognized mail | Security, delivery, travel, invite, receipt, refund, renewal and statement labels help distinguish messages. Transaction alerts can show an amount. Labels use keywords in the subject and preview, so some messages may be missed or mislabelled. |

[Try the alert examples](https://arsxd.github.io/gmail-notifier-extension/#demo) and preview the extra buttons available with permission to change mail. Nothing is sent or copied.

## Inside the popup

- **[All, Codes and Important](https://arsxd.github.io/gmail-notifier-extension/#inbox)** filter recent unread mail. Choose an account above the list. Expand **+1 more** to see replies. Important requires Gmail Actions or the Important Only delivery filter.
- **[Verification codes](https://arsxd.github.io/gmail-notifier-extension/#codes)** can be pinned at the top for up to ten minutes. Click the digits to copy. A countdown is an estimate based on the email. Check the original message if a code is missing or expired.
- **[Connected messages](https://arsxd.github.io/gmail-notifier-extension/#actions)** support inline preview, mark as read, archive and Trash. Check whether an action affects the whole conversation. Select **Undo** promptly after archiving or moving mail to Trash in the popup.
- **[Quiet time](https://arsxd.github.io/gmail-notifier-extension/#quiet)** lets you mute a sender through **⋯**, snooze all alerts for 30 minutes, 1, 2 or 4 hours or until tomorrow at 8 AM, or pause background checks altogether.

## Settings at a glance

Hover over a **?** for a quick explanation. Click it to keep the tip open, then select **Read more in the guide** for the exact steps. Press **Esc** to close it.

[![Chrome screenshots of the Notifications and Codes & privacy panels](https://arsxd.github.io/gmail-notifier-extension/preferences.png)](https://arsxd.github.io/gmail-notifier-extension/#features)

| Open Settings, then | What you can change in 1.2.4 |
| --- | --- |
| [Accounts](https://arsxd.github.io/gmail-notifier-extension/#accounts) | Add, open or remove mailboxes. Connect or disconnect Gmail Actions. Disconnecting also disables push. |
| [Notifications](https://arsxd.github.io/gmail-notifier-extension/#alerts) | Choose a preset, turn on Only alert for codes, or select All Inbox Unread, Primary Tab Only or Important Only. Pick Gmail Chime, Soft Chime, System Default or Silent. Request persistent banners, hide subjects, unmute senders and send a test. |
| [Codes & privacy](https://arsxd.github.io/gmail-notifier-extension/#hide) | Show or hide digits in banners, reveal masked codes on demand, enable automatic copying or request clipboard cleanup after one minute. |
| [Appearance](https://arsxd.github.io/gmail-notifier-extension/#appearance) | Choose System, Light or Dark, Glass finish, Compact or Comfortable rows, conversation grouping, Red Dot, Unread Count or Off, the Gmail app unread count, and system, 12-hour or 24-hour time. |
| [Delivery](https://arsxd.github.io/gmail-notifier-extension/#delivery) | Inspect the last sync, push status, watched account and active interval. Choose a 30-second, 1-, 2- or 5-minute backup, pause checks or reconnect push. |
| [Advanced](https://arsxd.github.io/gmail-notifier-extension/#push) | Set up an optional relay. Use [Local diagnostics](https://arsxd.github.io/gmail-notifier-extension/#diagnostics) to check permission, scheduled checks, renewal and browser subscription. |

**Sharing your screen?** Turn on **Sender only**, turn off **Show OTP codes in banners** and enable **Hide codes in popup until revealed**. Hiding digits doesn’t disable copying. Auto-copy and clipboard cleanup start off. [How clipboard access works](https://arsxd.github.io/gmail-notifier-extension/privacy.html#clipboard)

### Keyboard shortcuts

| Action | macOS | Windows / Linux |
| --- | --- | --- |
| Open the popup | ⌘ Shift M | Ctrl Shift M |
| Copy the newest eligible unread code in 1.2.4 | ⌘ Shift K | Ctrl Shift K |
| Move between messages or views | ↑ ↓ or ← → | ↑ ↓ or ← → |

If a shortcut is unavailable, assign it in `chrome://extensions/shortcuts`. [See which codes qualify](https://arsxd.github.io/gmail-notifier-extension/#shortcuts).

### Can I connect Gmail?

Basic alerts, code detection and copying work with your signed-in Gmail session. The Store package uses a dedicated Heads Up for Gmail project. Google verification is incomplete. Older builds and development copies may use different branding. If you see an unfamiliar app or warning, cancel and use basic alerts. If Google blocks access, skip **Connect Gmail** and continue with regular alerts.

### Do I need push?

**Just want alerts and codes? Leave Instant Push off and skip the boxes under Advanced.** Keep Chrome running. An open Gmail tab can detect incoming messages. With Gmail tabs closed, the preview schedules a check every minute by default. [Instant Push](https://arsxd.github.io/gmail-notifier-extension/#push) can wake the extension sooner. To set this up yourself, you need access to the extension’s Google Cloud project and your own [private relay](push-server/README.md#development-setup). The private relay requires explicit approval for each mailbox and browser pairing. Leave it off if you don’t have those details.

**Push received** confirms Chrome heard from the relay. When one healthy mailbox matches the current confirmed watch, the scheduled safety check moves to ten minutes. With confirmed coverage, opening the popup uses cached mail. You can still click **Refresh**. With several accounts or a push error, the backup interval applies. [Read the status messages](https://arsxd.github.io/gmail-notifier-extension/#delivery) · [What the relay receives](https://arsxd.github.io/gmail-notifier-extension/privacy.html#push)

## For developers

[Raycast companion](raycast-companion/README.md) · [Publisher checklist](CHROMEWEBSTORE.md)

### Browser support

Use desktop Chrome 120 or later. Other Chromium browsers may lack Chrome account authorization, background clipboard access or Web Push. When an API is missing, Settings explains which options are unavailable. In Microsoft Edge, [Google account token retrieval is unsupported](https://learn.microsoft.com/en-us/microsoft-edge/extensions-chromium/developer-guide/api-support), so use Chrome for Gmail Actions and Instant Push. Native alert controls and installed app badges depend on the browser and operating system.

The extension recognizes common message patterns locally. Ambiguous codes, codes made entirely of letters and some unusual formats need manual review. If no code appears, check the original email. The shortcut skips detected expired codes and avoids falling back to an older code when the newest match is uncertain.

### Load an unpacked copy

1. Clone the project and build the runtime folder with Python 3.9 or later.
   ```bash
   git clone https://github.com/arsxd/gmail-notifier-extension.git
   cd gmail-notifier-extension
   python3 scripts/package-chrome.py
   ```
2. In Chrome, open `chrome://extensions` and turn on **Developer mode**.
3. Choose **Load unpacked** and select **dist/chrome**. Sign in to Gmail in the same profile and reload any open Gmail tabs.
4. For future updates, rebuild in the same location and click **Reload** on the extension card.

Moving from another folder can create a separate installation with its own settings and Google authorization. Disable the old copy to avoid duplicate alerts. Keep it until you have checked the new one.

---

### Optional OAuth for developers

Core notifications and OTP copying work out of the box using your browser's signed-in Gmail session. If you fork this extension and want **Mark as read**, **Archive**, and **Inline Preview**:

1. Create a project in [Google Cloud Console](https://console.cloud.google.com/) and enable the **Gmail API**.
2. Configure the **OAuth consent screen** and add scope `https://www.googleapis.com/auth/gmail.modify`.
3. Create an **OAuth Client ID** of type **Chrome Extension** using your extension's ID (shown under **Settings → Accounts → Gmail Actions** if unconfigured).
4. Put that client ID into `oauth2.client_id` in [`manifest.json`](manifest.json) and reload the extension.

---

### Optional push relay

In the preview, the optional [Cloudflare Worker and Pub/Sub relay](push-server/README.md) wakes Chrome when Gmail reports a mailbox change. Chrome can receive these events with Gmail tabs closed. Delivery times vary. Settings → Delivery shows the last push and the interval currently scheduled in Chrome. With one matching mailbox, polling slows to every 10 minutes after the current watch receives a push. While push covers that account, tab and window switches skip inbox checks. Network reconnection and Gmail activity can still trigger checks. The extension renews the watch daily and retries failed renewals in an hour. See [relay data and retention](https://arsxd.github.io/gmail-notifier-extension/privacy.html#push) before enabling.

## Regression tests for the preview

The following test, packaging and guide maintenance steps use the 1.2.4 source tree.

Run `node --test tests/*.mjs` with Node.js 22 or newer. These tests use local fixtures and mocked Chrome and Gmail APIs. Run `python3 scripts/package-chrome.py` to build the store ZIP. The popup and first-run assistant are bundled locally.

## Maintain the guide

Edit `docs/` and preview it with `python3 -m http.server 8000 --bind 127.0.0.1 --directory docs`. Visit `http://127.0.0.1:8000/`. The public site uses the root of the separate `gh-pages` branch. For this repository only, use `python3 scripts/publish-guide.py` with an authorized GitHub CLI account to update the allowlisted guide files and screenshots. This does not publish the extension or push the workspace branch. Forks must change the target repository and site links first.

---

## Preview project structure

```text
├── setup/                     # Local onboarding assistant
├── docs/                      # Public user guide and privacy policy
├── manifest.json              # Manifest V3 configuration & permissions
├── background.js              # Polling, deduplication, notifications, OAuth & push handlers
├── content/
│   └── gmail-watcher.js       # Instant DOM & title observer for open Gmail tabs/PWAs
├── lib/
│   ├── atom-parser.js         # Lightweight Gmail Atom feed parser
│   ├── avatar.js              # OffscreenCanvas sender avatars, OTP badges & toolbar icon
│   ├── gmail-api.js           # Gmail REST API helpers (Mark Read, Archive, Preview, Watch)
│   ├── inbox.js               # Grouping, expiry and code pinning
│   ├── notification.js        # Shared banner text and actions for Chrome and the tour
│   ├── push-health.js         # Watch status and fallback interval
│   ├── settings.js            # Shared defaults
│   └── otp.js                 # OTP extraction & email category classification
├── offscreen/
│   ├── offscreen.html         # Offscreen document for chime playback & clipboard copy
│   └── offscreen.js
├── popup/
│   ├── popup.html             # Inbox filters, settings and setup links
│   ├── popup.css              # Light/dark theme styles
│   └── popup.js               # Popup state, filtering, keyboard nav & previews
├── push-server/               # Optional Cloudflare Worker + Pub/Sub push relay
├── PRIVACY.md                 # Privacy policy for Chrome Web Store
└── CHROMEWEBSTORE.md          # Store listing copy, permission justifications & release checklist
```

---

## Documentation & Policies

- **Privacy Policy:** [PRIVACY.md](PRIVACY.md)
- **Chrome Web Store Publishing Guide:** [CHROMEWEBSTORE.md](CHROMEWEBSTORE.md)
- **Optional Push Relay Setup:** [push-server/README.md](push-server/README.md)

---

## Support development

If Heads Up saves you time, you can [buy me a coffee](https://buymeacoffee.com/arshaaad). Support is optional and all features are free.

## License

[MIT](LICENSE)
