# Heads Up for Gmail · Google verification preparation

**Status** — The dedicated [Heads Up for Gmail project](https://console.cloud.google.com/auth/verification?project=heads-up-for-gmail) is external and in production. Gmail API is enabled. Google has not yet approved branding or restricted data access. The Store ZIP uses the dedicated client for item `jfaiefoeloppgafmhmhdpoppkpfgebba`. The original unpacked installation and local development client remain separate.

## Onboarding release check

The optional Gmail Actions step in `setup/setup.js` is limited to the two registered unpacked IDs. The Store build retains the existing manual entry under Settings → Accounts. After Google approves branding and data access, verify the Store consent screen, update the `offerActions` condition and test the Store path in `tests/setup.test.mjs` before release.

## Before requesting review

1. Keep the Google Search Console ownership tag in the [homepage](https://arsxd.github.io/gmail-notifier-extension/). Verify the URL-prefix property with the project owner. Google requested a 24-hour wait after confirming ownership before retrying branding. Check the [privacy policy](https://arsxd.github.io/gmail-notifier-extension/privacy.html) and [Branding](https://console.cloud.google.com/auth/branding?project=heads-up-for-gmail) for additional issues, including whether Google requires verification of the parent domain.
2. After brand approval, publish the approved branding before requesting data access verification. Test the Store client on the actual Store item. Never submit a demonstration of the unrelated development consent screen. A Gmail watch for this client requires a topic in heads-up-for-gmail. Leave existing development watches untouched.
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
