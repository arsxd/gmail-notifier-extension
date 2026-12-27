# Heads Up for Gmail · Google verification preparation

**Status** — The current Google project is external and in Testing. Its consent screen says Raycast. Keep the project in Testing. Do not rename it or publish it for the extension alone. Other applications use the same project.

## Before requesting review

1. Plan a dedicated production project for Heads Up. Enable Gmail API, configure accurate branding, a monitored support address, developer contact and a domain whose ownership the publisher can verify. Check the [homepage](https://arsxd.github.io/gmail-notifier-extension/) and [privacy policy](https://arsxd.github.io/gmail-notifier-extension/privacy.html) against the final service. Domain ownership remains to be verified.
2. Register a Chrome extension client for Store ID `jfaiefoeloppgafmhmhdpoppkpfgebba`. If moving projects, update STORE_CLIENT in scripts/package-chrome.py and migrate the watch topic to that project. Keep development clients separate. Inspect the packaged manifest and test a clean installation.
3. Review [Google’s scope table](https://developers.google.com/workspace/gmail/api/auth/scopes) and [restricted scope verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification). Complete branding verification before requesting data access verification. Document every server-side data flow, including the optional relay, and confirm the assessment requirements with Google before public rollout.
4. Record the actual Google consent flow below using an eligible test mailbox with fictional mail. Submit the unlisted recording and justification through the Verification Center. Keep the promotional video separate.

## Draft scope justification

Heads Up for Gmail requests https://www.googleapis.com/auth/gmail.modify when a user explicitly chooses Connect Gmail. Users can preview a message and change its read or inbox status, move it to Trash and undo supported changes. Read-only access cannot change messages, and a labels-only scope cannot apply these changes to individual messages. The app checks the connected address to avoid acting on the wrong mailbox. It uses Gmail history and optional mailbox watches for delivery. It does not send mail. Users can skip authorization and still get basic alerts and copy codes through their signed-in Gmail session.

## Consent demonstration script

- Start with the installed Store item and its ID visible. Show the basic inbox with Gmail Actions disconnected.
- Choose Settings → Accounts → Connect Gmail. Show the app name, test account, consent text and requested scope. Pause if the displayed branding differs from the submitted app.
- Show the connected address. Preview a fictional message, mark it read, archive a second message and undo. Demonstrate Trash and Undo using only disposable mail. Confirm changes in Gmail.
- Explain local code detection and optional clipboard use. For a push-enabled build, show the matching project, approved private pairing and watch status. Explain that the Worker receives an address and endpoint and Pub/Sub carries an address and history ID. Hide secrets, endpoint values, tokens and real correspondence.
- Disconnect Gmail, demonstrate that basic alerts remain available, and show how to revoke Google account access.

## Release evidence still needed

Record the final client and verified domain, actual consent video URL, assessment outcome, privacy review and approval date. Chrome Web Store approval and Google authorization are separate reviews.
