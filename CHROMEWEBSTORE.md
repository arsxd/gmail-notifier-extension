# Chrome Web Store Listing & Publishing Guide

**Last Updated:** December 6, 2026
**Extension Name:** Gmail Notifier
**Version:** 1.0.0

---

## 1. Store Listing Copy

### Short Description (≤ 132 chars)
> Instant native notifications, multi-account unread inbox, one-click OTP copy, and quick mark-as-read or archive for Gmail.

### Detailed Description
Stay on top of your Gmail inbox without keeping a browser tab open.

**Key Features:**
- **Native Desktop Notifications:** Get clean desktop alerts for new unread emails across one or multiple signed-in Gmail accounts.
- **One-Click Verification Codes (OTP):** Automatically detects 4–8 digit verification codes in incoming emails so you can copy them from the notification banner or popup—with an optional privacy mode to hide codes or subjects in banners.
- **Compact Two-Tab Popup:** View unread messages across all selected accounts or filter by a specific account, and switch smoothly between Inbox and Settings.
- **Optional Quick Actions:** Connect your Google account to mark messages as read, archive emails (with Undo), or preview full message text directly from the popup.
- **Focus & Privacy Controls:** Mute specific senders (and unmute them anytime in Settings), snooze alerts for 30 minutes, 1 hour, 2 hours, or until tomorrow morning, or pause background checking completely.
- **Lightweight & Private:** All preferences and cached unread items stay locally in your browser.

---

## 2. Permissions Justification (for Developer Dashboard)

- **`alarms`**: Schedules periodic background checks for new unread Gmail messages at your chosen interval (30 seconds to 5 minutes).
- **`notifications`**: Displays native desktop alerts for new emails and verification codes, with optional Mark as Read, Archive, and Copy Code buttons.
- **`storage`**: Saves user preferences (check interval, sound mode, muted senders, snooze timer, selected accounts) and caches recent unread email summaries locally in the browser.
- **`offscreen`**: Plays the optional soft notification chime sound using an offscreen audio document when "Soft Chime" is selected in Settings.
- **`tabs`**: Opens the selected Gmail mailbox or specific email thread when you click a notification or "Open Gmail", and switches to an existing Gmail tab if one is already open.
- **`clipboardWrite`**: Copies detected verification (OTP) codes to your clipboard when you click a Copy button or enable "Auto-copy OTP to clipboard".
- **`identity`**: Lets you optionally authorize a Google account so you can mark emails as read, archive them, preview message text, or extract verification codes from longer messages.
- **Host permission `https://mail.google.com/*`**: Reads your unread Gmail Atom feed for selected signed-in accounts and detects newly arrived messages in open Gmail tabs or PWAs.
- **Host permission `https://gmail.googleapis.com/*`**: Sends authorized requests directly to the Gmail API when you mark a message as read, archive it, or preview its text.

---

## 3. Privacy & Data Use Disclosures

- **Single Purpose:** Notify the user of new unread Gmail messages and provide quick inbox triage and OTP copying.
- **Data Handling:**
  - Personal communications (unread email headers/snippets) are processed **only locally** on the user's device to display notifications and the popup inbox.
  - Website content (`mail.google.com`) is inspected only to detect newly arriving unread emails while a Gmail tab is open.
  - **Not** sold to third parties, **not** used for personalized ads, **not** used for creditworthiness/lending.
- **Privacy Policy URL:** Host `PRIVACY.md` (e.g., on GitHub Pages) and paste its public HTTPS URL into the Chrome Developer Dashboard.

---

## 4. Google OAuth & Chrome Web Store Pre-Publish Checklist

- [ ] **OAuth Production ID:** After uploading the extension to Chrome Web Store (as Unlisted/Draft first), grab the **published Extension ID** from the dashboard, create/update your Google Cloud OAuth Client ID for **Chrome Extension** with that exact production ID, and update `oauth2.client_id` in `manifest.json` if the ID changed.
- [ ] **Google OAuth App Verification:** Because `manifest.json` requests `https://www.googleapis.com/auth/gmail.modify` (a restricted scope), Google Cloud Console requires submitting the OAuth consent screen for verification (with your live privacy policy URL and a short YouTube screencast showing the user clicking **Connect Gmail** and using Mark as Read / Archive) before external users can authorize it without an "unverified app" warning.
- [ ] **Screenshots:** Capture at least 1–2 screenshots at **1280×800** or **640×400** (e.g., Inbox dark/light view + Settings view).
- [ ] **Create Clean Upload ZIP:** Exclude non-extension files when zipping:
  ```bash
  zip -r gmail-notifier-cws.zip . -x ".git/*" "push-server/*" "raycast-companion/*" "CHROMEWEBSTORE.md" "PRIVACY.md" "README.md" "LICENSE" "*.DS_Store"
  ```

---

## 5. Version History

- **1.0.0** (2026-12-06): Initial Chrome Web Store release preparation.
