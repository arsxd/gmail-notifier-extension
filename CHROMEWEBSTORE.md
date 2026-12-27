# Publish Gmail Notifier 1.2.1

This checklist is for the publisher. Send users to the [illustrated setup guide](https://arsxd.github.io/gmail-notifier-extension/).

## Links for the Developer Dashboard

| Field | Public URL |
|---|---|
| Homepage | https://arsxd.github.io/gmail-notifier-extension/ |
| Support | https://arsxd.github.io/gmail-notifier-extension/#help |
| Privacy policy | https://arsxd.github.io/gmail-notifier-extension/privacy.html |
| Bug reports | https://github.com/arsxd/gmail-notifier-extension/issues |

## Create the draft

1. From the repository root, run `node --test tests/*.mjs` and `python3 scripts/package-chrome.py`. Use the resulting **gmail-notifier-1.2.1.zip**. The ZIP contains the Chrome runtime and welcome page. The public manual, Raycast, relay, test data and development files stay outside it.
2. Open the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole/) and upload the ZIP as a new item. Keep it in draft while checking the assigned extension ID. [Chrome publishing instructions](https://developer.chrome.com/docs/webstore/publish)
3. In the Google Cloud project for this extension, check that the Gmail API is enabled and the Chrome Extension OAuth client matches the store item ID. An unpacked copy can have a different ID. If needed, create the production client, replace only `oauth2.client_id` in `manifest.json`, rebuild and update the draft. Never package a client secret. [Chrome OAuth guide](https://developer.chrome.com/docs/extensions/how-to/integrate/oauth)
4. Check the consent screen, audience and current verification requirements for the restricted Gmail scope `gmail.modify`. Complete the applicable Google review before offering Gmail Actions publicly. Test with an eligible second account. Store approval and Google authorization are separate. [Gmail scopes](https://developers.google.com/workspace/gmail/api/auth/scopes)
5. Treat the included relay as a private prototype. Before a shared rollout, verify registration ownership, validate allowed destinations, require authenticated Pub/Sub delivery, add abuse controls and check capacity. The current registration route does not verify mailbox ownership. Keep Instant Push optional. Verify the relay operator, public key, topic and data retention before offering it. The topic is not preconfigured for the public. Users without a topic can use notifications without configuring infrastructure.
6. Upload actual screenshots from a clean Chrome profile using fictional messages. Show the inbox, Codes and the welcome page. Check [Chrome image guidance](https://developer.chrome.com/docs/webstore/images) for current dimensions. The website illustrations are explanatory examples.
7. Enter the URLs above, review the listing and privacy declarations against the final build, provide a monitored support contact and check distribution settings. Submit for review when the following tests pass.

## Test the draft before release

- [ ] Install in a fresh Chrome profile. Confirm the setup assistant appears once. Confirm that updates preserve settings and do not reopen it.
- [ ] Try signed out, then sign in to Gmail in that profile. Choose **Check again**. A mailbox with zero unread messages should still be ready.
- [ ] Pin Gmail Notifier. Reload any pre-existing Gmail tab. Test **Open Gmail** with the tab open and closed. Verify that it focuses the correct account after removal of the broad tabs permission.
- [ ] Send a local test notification. Test with operating system notifications allowed and blocked. The extension cannot confirm that the banner was visible.
- [ ] Receive a synthetic unread message with Gmail open and again with the Gmail tab closed. Check the popup, codes, sender-only setting, shortcuts, snooze and pause.
- [ ] Check that basic alerts work without Gmail Actions. For authorized accounts, test preview, mark read, archive and undo with disposable mail. Verify disconnect.
- [ ] Decline optional clipboard permission. Verify normal copy still works. If cleanup is enabled, confirm newly copied unrelated text is preserved.
- [ ] If offering push, verify a confirmed push, safety interval and fallback after a failed renewal. Test with more than one account.
- [ ] Open Setup assistant, User guide and Privacy from Settings. Check the public guide on desktop and mobile.

## Listing assets

Use [the prepared assets](store-assets/) from this preview. Upload the five numbered RGB screenshots in order. The small and marquee tiles are separate promotional images. The images use the popup rendered in Chrome with fictional messages and simulated services. The second image includes a labeled alert illustration. Compare against the final installed build before submission. The 46-second animated ad opens with optional Auto-copy and shows simulated macOS alerts, the toolbar dot and count, multiple inboxes, the Codes tab, archiving and notification controls with fictional messages and sound effects.

## Suggested listing copy

**Name**

Gmail Notifier — Alerts & OTP Copy

**Short description**

Get Gmail alerts in Chrome. Copy sign-in codes in one click or let Auto-copy put them on your clipboard, ready to paste.

**Detailed description**

Waiting for a sign-in code? Stay on the page. Turn on Auto-copy OTP to clipboard under Settings → Codes & privacy. When Gmail Notifier detects an eligible code, it replaces what you last copied. You decide when and where to paste. Sign in to Gmail in the same Chrome profile and send a test desktop alert from the welcome page.

- Pick Balanced, Quiet, Private or Codes only. Balanced shows sign-in codes in desktop alerts so you can type them. Other presets hide the digits. Auto-copy starts off.
- Switch between Gmail accounts, group conversations and filter messages by Codes or Important.
- Copy a code with one click or a keyboard shortcut. Hide codes in the popup or desktop banners.
- Choose which messages trigger alerts, mute a sender or snooze notifications.
- Optionally connect Gmail to preview message text, mark as read, archive or move messages to Trash.

Chrome checks your inbox periodically and can detect new messages in open Gmail tabs. Delivery time varies. Optional Instant Push requires a compatible relay and topic. Basic notifications and code copying work without that setup.

## Permission and data review

| Access | Purpose |
|---|---|
| alarms | Scheduled inbox checks, optional watch renewal and clipboard cleanup |
| notifications | Desktop alerts, test notifications and action feedback |
| storage | Preferences, mailbox state, recent mail, duplicate detection, notification actions and session authorization |
| offscreen | Notification audio and clipboard operations in a short-lived extension document |
| clipboardWrite | Copy a code on request or when auto-copy is enabled |
| clipboardRead, optional | Locally compare plain text before attempting to clear a copied code |
| identity | Optional Google authorization for the matching mailbox |
| mail.google.com | Read Gmail feeds, detect incoming messages in Gmail tabs and focus the requested mailbox |
| gmail.googleapis.com | Authorized Gmail API requests for inbox changes, content, mail actions and watches |
| workers.dev, optional | Request access to the specific HTTPS relay origin chosen for push registration |

The extension’s purpose is to alert users to unread Gmail and let them act on those messages. Review personal communications, identity information, authentication data and website content in the dashboard. The extension processes Gmail content locally. Optional push shares the Gmail address and subscription with a relay and mailbox change metadata through Pub/Sub. See the [privacy policy](https://arsxd.github.io/gmail-notifier-extension/privacy.html) for retention and removal. Keep dashboard answers consistent with the deployed service.

## After publication

1. Verify the production listing URL and publisher in a clean Chrome profile. Set PUBLISHED_STORE_ID in lib/settings.js only after confirming the item is public. Verify the review link in the next build. It lives in Settings and is never shown as a notification. Offer issue reporting to everyone. Never offer incentives, ask for a particular score or filter who can review.
2. Replace the pending listing note in README.md and the paragraph with id `availability` in docs/index.html with a link to that exact listing. Avoid linking to a name search.
3. Run `node --test tests/*.mjs`, then `python3 scripts/publish-guide.py` from this repository. Verify both public pages. Changes to main do not deploy the separate gh-pages branch.
