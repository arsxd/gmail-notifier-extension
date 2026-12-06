# Gmail Notifier

A lightweight, privacy-first Manifest V3 Chromium extension for native desktop Gmail notifications, multi-account inbox triage, and one-click verification code (OTP) copying across **macOS**, **Windows**, and **Linux**.

---

## Features

- **Native Desktop Notifications:** Get instant alerts from open Gmail tabs/PWAs and reliable background checks (default every 30 seconds) across multiple signed-in Gmail accounts.
- **One-Click Verification Codes (OTP):** Automatically detects 4–8 digit verification codes in incoming emails so you can copy them from the notification or popup, with optional **Auto-copy OTP to clipboard** and **Show OTP codes in banners** privacy controls.
- **Sender-Only Privacy Mode:** Hide email subjects and snippets from desktop banners while still getting alerted on who emailed you.
- **Compact Two-Tab Popup (`Inbox` | `Settings`):**
  - Filter by account when multiple Gmail accounts are enabled (and automatically hide the filter bar for single-account setups).
  - Keyboard-friendly navigation (`ArrowUp`/`ArrowDown` across messages, `Escape` to close menus, `Cmd+Shift+M` / `Ctrl+Shift+M` to open).
- **Optional Gmail Quick Actions (OAuth):** Connect your Google account in **Settings** to **Mark as read**, **Archive** (with **Undo**), and **Preview** plain-text email content inline—without leaving the popup.
- **Focus Controls:** Mute specific senders (and unmute them anytime in Settings), snooze alerts (30m, 1h, 2h, or until 8:00 AM), or pause background checking.

---

## Browser & OS Compatibility

| Browser | Core Notifications, OTP, Mute & Multi-Account | Optional Gmail OAuth Actions (Mark Read / Archive / Preview) |
|---|---|---|
| **Google Chrome** (macOS, Windows, Linux) | Full support | Full support |
| **Microsoft Edge / Arc** | Full support | Works when Chrome `identity` sign-in is enabled |
| **Brave / Vivaldi / Opera** | Full support | Unavailable (these browsers disable Chrome's built-in Google token service) |

---

## Installation (Developer / Unpacked)

1. Clone or download this repository:
   ```bash
   git clone https://github.com/arsxd/gmail-notifier-extension.git
   ```
2. Open `chrome://extensions` (or `brave://extensions` / `edge://extensions`).
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the cloned `gmail-notifier-extension` folder.
5. Make sure you are signed into Gmail in the same browser profile.

---

## Optional: Setting Up Your Own Google OAuth Client ID

Core notifications and OTP copying work out of the box using your browser's signed-in Gmail session. If you fork this extension and want **Mark as read**, **Archive**, and **Inline Preview**:

1. Create a project in [Google Cloud Console](https://console.cloud.google.com/) and enable the **Gmail API**.
2. Configure the **OAuth consent screen** and add scope `https://www.googleapis.com/auth/gmail.modify`.
3. Create an **OAuth Client ID** of type **Chrome Extension** using your extension's ID (shown under **Settings → Gmail Actions** if unconfigured).
4. Put that client ID into `oauth2.client_id` in [`manifest.json`](manifest.json) and reload the extension.

---

## Optional: Sub-Second Push Relay (`push-server/`)

An optional, zero-token **Cloudflare Workers + Google Cloud Pub/Sub** relay is included in [`push-server/`](push-server/README.md) for sub-second Web Push wake-ups even when Gmail tabs are closed.

---

## Project Structure

```text
├── manifest.json              # Manifest V3 configuration & permissions
├── background.js              # Polling, deduplication, notifications, OAuth & push handlers
├── content/
│   └── gmail-watcher.js       # Instant DOM & title observer for open Gmail tabs/PWAs
├── lib/
│   ├── atom-parser.js         # Lightweight Gmail Atom feed parser
│   ├── avatar.js              # OffscreenCanvas sender avatars, OTP badges & toolbar icon
│   ├── gmail-api.js           # Gmail REST API helpers (Mark Read, Archive, Preview, Watch)
│   └── otp.js                 # OTP extraction & email category classification
├── offscreen/
│   ├── offscreen.html         # Offscreen document for chime playback & clipboard copy
│   └── offscreen.js
├── popup/
│   ├── popup.html             # Two-tab Inbox & Settings UI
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

## License

[MIT](LICENSE)
