# Privacy Policy — Gmail Notifier for macOS

**Last Updated:** December 6, 2026

Gmail Notifier for macOS is designed to keep your email data private and on your device.

## Information We Access
- **Gmail Unread Feed & Message Metadata:** When you enable checking for one or more Gmail accounts signed into your browser, the extension retrieves your unread message list (sender, subject, snippet, timestamp, and message link) directly from Google (`mail.google.com`).
- **Optional Google Account Authorization (OAuth):** If you choose to connect your Google account for quick actions (**Mark as read**, **Archive**, **Message preview**, or full **OTP extraction**), the extension requests an OAuth token via Chrome's built-in identity flow (`gmail.modify` scope) solely to communicate directly with Google's Gmail API (`gmail.googleapis.com`).
- **Extension Settings & Cached Preview State:** Your notification preferences, muted senders, snooze timer, selected account indices, and the most recent unread items are stored locally in your browser (`chrome.storage.local` and `chrome.storage.session`).

## What We Do NOT Do
- We do **not** sell, rent, or share your personal data or email contents with third parties.
- We do **not** send your emails, OAuth tokens, or browsing history to external analytics or ad servers.
- We do **not** run third-party tracking scripts.

## Optional Clipboard Access
If you enable **Auto-copy OTP to clipboard** or click a **Copy code** button, the extension writes the detected verification code to your system clipboard for your convenience.

## Data Retention & Removal
All cached messages and preferences are stored locally in your browser and are deleted immediately when you remove the extension or clear extension storage. You can disconnect your optional Google OAuth authorization at any time from **Settings → Gmail Actions → Disconnect** or from your Google Account permissions page.

## Contact
For questions or support, contact: **[YOUR_SUPPORT_EMAIL]**
