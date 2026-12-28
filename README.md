# Heads Up for Gmail – Alerts & OTP Auto-Copy

**Stay on the page where you need the code.** Get a Gmail alert, copy the digits in one click and paste them into the sign-in form. Turn on [Auto-copy](https://arsxd.github.io/gmail-notifier-extension/#auto-copy) to skip the click. When you see **Copied ✓**, press **⌘ V** on Mac or **Ctrl V** on Windows or Linux. Auto-copy starts off because it replaces your clipboard.

**[Add to Chrome](https://chromewebstore.google.com/detail/heads-up-for-gmail-%E2%80%93-aler/jfaiefoeloppgafmhmhdpoppkpfgebba)** · **[Watch Heads Up for Gmail in 54 seconds](https://arsxd.github.io/gmail-notifier-extension/#watch)** · **[Try the notification demo](https://arsxd.github.io/gmail-notifier-extension/#demo)**

<a href="https://arsxd.github.io/gmail-notifier-extension/#screenshots">
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/codes.png">
  <img src="store-assets/feature-tour.gif" width="1120" alt="Heads Up for Gmail feature tour showing OTP Auto-copy, the inbox popup, account badges, message previews and notification settings">
</picture>
</a>

**[Open interactive gallery](https://arsxd.github.io/gmail-notifier-extension/#screenshots)** · [Auto-copy](docs/codes.png) · [Inbox](docs/overview.png) · [Unread badges](docs/accounts.png) · [Gmail Actions](docs/actions.png) · [Alerts](docs/preferences.png)

**One toolbar icon for several inboxes.** Pick a dot or a total unread count. The installed Gmail app can show a separate count for its active inbox on supported desktops. Find it under **Settings → Appearance → Gmail app unread count**.

## Get started

1. Sign in to Gmail in the same Chrome profile. Open the welcome tab and check the selected address. Use **Add another account** for a second inbox.
2. Choose which messages should trigger alerts and try a desktop notification. Pin the blue envelope from Chrome’s Extensions menu.
3. To copy eligible codes automatically, open **Settings → Codes & privacy → Auto-copy OTP to clipboard**. Hide the digits in alerts if you share your screen.

Alerts and code copying work without Google API authorization. Optional [Gmail Actions](https://arsxd.github.io/gmail-notifier-extension/#actions) may be blocked while Google verification is pending. Instant Push requires a private relay.

[Setup walkthrough](https://arsxd.github.io/gmail-notifier-extension/#start) · [Settings guide](https://arsxd.github.io/gmail-notifier-extension/#features) · [Troubleshooting](https://arsxd.github.io/gmail-notifier-extension/#help) · [Privacy](https://arsxd.github.io/gmail-notifier-extension/privacy.html) · [Report a security concern privately](SECURITY.md)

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
4. For the packaged build, replace `STORE_CLIENT` in [the packaging script](scripts/package-chrome.py). For a local build, add the unpacked extension ID and its matching client to `LOCAL_CLIENTS`. Rebuild and reload the extension.

---

### Optional push relay

In the preview, the optional [Cloudflare Worker and Pub/Sub relay](push-server/README.md) wakes Chrome when Gmail reports a mailbox change. Chrome can receive these events with Gmail tabs closed. Delivery times vary. Settings → Delivery shows the last push and the interval currently scheduled in Chrome. With one matching mailbox, polling slows to every 10 minutes after the current watch receives a push. While push covers that account, tab and window switches skip inbox checks. Network reconnection and Gmail activity can still trigger checks. The extension renews the watch daily and retries failed renewals in an hour. See [relay data and retention](https://arsxd.github.io/gmail-notifier-extension/privacy.html#push) before enabling.

## Tests and packaging

Use Node.js 22 or newer. Run `npm test` for the local suite with simulated Chrome and Gmail APIs. Run `python3 scripts/package-chrome.py` to build the Store ZIP and unpacked extension.

## Maintain the guide

Edit `docs/` and preview it with `python3 -m http.server 8000 --bind 127.0.0.1 --directory docs`. Visit `http://127.0.0.1:8000/`. The public site uses the root of the separate `gh-pages` branch. For this repository only, use `python3 scripts/publish-guide.py` with an authorized GitHub CLI account to update the allowlisted guide files and screenshots. This does not publish the extension or push the workspace branch. Forks must change the target repository and site links first.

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
