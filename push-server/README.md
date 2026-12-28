# Optional Gmail push relay

**Private development only.** Use only with your own mailbox and browser. The Worker checks a manually approved pairing and a required Pub/Sub token. This does not establish third-party mailbox ownership. Do not expose registration as a shared service. Do not share registration URLs, keys or tokens in issue reports.

This optional relay gives event-driven Gmail push wake-ups without storing OAuth tokens or email content on any server.

## Architecture
1. Extension calls Gmail API `users.watch` directly from Chrome (renewed daily or earlier based on expiration).
2. Gmail sends a tiny `{ emailAddress, historyId }` ping to Google Cloud Pub/Sub.
3. Pub/Sub pushes that ping to `POST /pubsub?token=...` on your free Cloudflare Worker.
4. The Worker sends a VAPID Web Push wake-up to the extension's service worker, which runs `checkAllAccounts()` locally.

## Development setup
1. **Cloudflare Worker**
   - Install Wrangler: `npm i -g wrangler && wrangler login`
   - Create KV namespace: `wrangler kv namespace create SUBSCRIPTIONS_KV` and put its `id` in `wrangler.toml`.
   - Generate VAPID P-256 keys (e.g. via Node/WebCrypto) and set:
     - `VAPID_PUBLIC_KEY` in `wrangler.toml`
     - `wrangler secret put VAPID_PRIVATE_KEY_JWK`
     - `wrangler secret put PUBSUB_SHARED_SECRET`
   - Replace the example KV namespace, subject and public key with your own values. Keep the registration rate limiter binding in the configuration.
   - For an initial private installation, deploy with `wrangler deploy`. Until a pairing is approved, registration is denied. Never overwrite an active relay before migrating its approvals.
2. **Google Cloud Pub/Sub**
   - Enable the **Cloud Pub/Sub API** in the same Google Cloud project as your OAuth Client ID.
   - Create topic `projects/<PROJECT_ID>/topics/gmail-notifier`.
   - Grant **Pub/Sub Publisher** to `gmail-api-push@system.gserviceaccount.com` on that topic.
   - Create a Push Subscription pointing to `https://<your-worker>.workers.dev/pubsub?token=<PUBSUB_SHARED_SECRET>`.

> **Note for Chrome Web Store publishing:** Exclude `push-server/` from the `.zip` uploaded to Chrome Web Store.

### Approve your own browser

1. Connect your own test Gmail account. Confirm the address under Accounts, enter your private Worker, public key and topic under Advanced, then enable push.
2. On the first attempt the private Worker refuses registration. Heads Up shows a 43-character approval fingerprint. It binds the connected address to this browser’s specific push endpoint. Never approve a value sent by another person.
3. Run `wrangler secret put APPROVED_SUBSCRIPTIONS` in the Worker directory. Paste the fingerprint at the prompt. To retain other approvals, include their fingerprints separated by commas. A mailbox has one active endpoint at a time.
4. Try enabling again. Confirm a new message updates Last push. A replacement browser subscription needs fresh approval. To revoke access, remove the fingerprint from the allowlist or delete the secret to suspend delivery for everyone.

**Upgrading an existing Worker** — First test on a separate Worker with the same public key and its matching private key. Record and approve each trusted pairing before cutting over. An empty allowlist stops delivery, including previously saved registrations. Keep the existing Worker active until the new registration succeeds. The limiter allows ten registration attempts per IP per minute. The Worker only accepts Chrome FCM endpoints and sends empty wake-ups without following redirects.

## Keep the relay token out of URLs

Existing direct subscriptions use the query token shown above. URLs can appear in logs. Redact query strings and restrict log access. For an authenticated gateway, verify the Pub/Sub caller at the gateway and forward the request to the Worker with `Authorization: Bearer <PUBSUB_SHARED_SECRET>`. Replace any inbound Authorization header. Keep the gateway private to the intended subscription.

Verify end-to-end delivery through the gateway before setting the Worker variable `ALLOW_QUERY_TOKEN` to the string `false`. Rotate the shared secret after migration. A direct subscription using the old URL will stop working in header-only mode.
