# Privacy Policy — Heads Up for Gmail

**Last Updated:** December 27, 2026

[Read the published Chrome privacy policy](https://arsxd.github.io/gmail-notifier-extension/privacy.html). The public source is [docs/privacy.html](docs/privacy.html).

Heads Up for Gmail’s use and transfer of information received from Google APIs will adhere to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements.

## Information We Access
- **Gmail Unread Feed & Message Metadata:** When you enable checking for one or more Gmail accounts signed into your browser, the extension retrieves your unread message list (sender, subject, snippet, timestamp, and message link) directly from Google (`mail.google.com`).
- **Optional Google Account Authorization (OAuth):** If you choose to connect your Google account for quick actions (**Mark as read**, **Archive**, **Message preview**, or full **OTP extraction**), the extension requests an OAuth token via Chrome's built-in identity flow (`gmail.modify` scope) solely to communicate directly with Google's Gmail API (`gmail.googleapis.com`).
- **Extension Settings & Cached Preview State:** Your notification preferences, muted senders, snooze timer, selected account indices, and the most recent unread items are stored locally in your browser (`chrome.storage.local` and `chrome.storage.session`).

## Optional Instant Push
Enabling Instant Push sends your Gmail address and browser push endpoint (versions before 1.2.4 also send the public subscription key and authentication material) to the Worker URL shown in Settings. Registration happens before Gmail confirms the watch. Google Pub/Sub forwards the mailbox address and history ID to the relay. The bundled Worker stores the approved address and endpoint in Cloudflare KV for 30 days after each registration or renewal. Its status logs omit the email address, endpoint and email contents. The relay does not receive your Gmail access token, email bodies or verification codes.

Disabling push unsubscribes the browser and requests that Gmail stop the watch. A stored registration can remain until it expires or the relay detects an expired endpoint. A separately operated Worker may have different retention practices.

## What We Do NOT Do
- We do **not** sell or rent your personal data.
- We do **not** send your emails, OAuth tokens, or browsing history to external analytics or ad servers.
- We do **not** run third-party tracking scripts.

## Optional Clipboard Access

For a code found in the full message, Heads Up keeps the code, mailbox, message identifiers, copy eligibility and deadline in browser session storage. The popup and shortcut use this entry for up to ten minutes, or less if the code expires sooner. Up to 40 entries can remain until replaced or the browser session ends.

The welcome preview and test notification do not read or change your clipboard. The public demo does not use the clipboard. Clipboard cleanup is off by default. Enabling it requests clipboard read permission. The extension stores the copied code and scheduled cleanup time in browser session storage. After about one minute it checks locally and attempts to clear the clipboard only if it contains the same plain text and no other formats. Clipboard contents are never sent to a server. Sleep, browser restarts or unavailable clipboard access can delay or prevent cleanup. Separately, session storage holds sender and code data to suppress repeated alerts for 60 seconds. Older entries are pruned when another code is recorded or the session ends.

If you enable **Auto-copy OTP to clipboard**, use the copy shortcut, or click a **Copy code** button, the extension writes the detected verification code to your system clipboard for your convenience.

## Data Retention & Removal
Cached unread messages, notification actions (including detected codes), and preferences stay in extension storage. Clearing that storage or removing the extension removes those local records. This does not clear the system clipboard or the relay registration. You can disconnect your optional Google OAuth authorization at any time from **Settings → Accounts → Disconnect** or from your Google Account permissions page.

## Contact
Contact the maintainer through [GitHub Issues](https://github.com/arsxd/gmail-notifier-extension/issues/new). Reports are public. Omit private messages, account addresses, codes and credentials.
