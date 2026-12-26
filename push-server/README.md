# Optional Gmail push relay

**Private development only.** The sample registration route does not verify mailbox ownership. Before operating a shared service, require verified registration, authenticated Pub/Sub delivery, validated push destinations, rate limits and abuse controls. Do not share registration URLs, keys or tokens in issue reports.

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
   - Deploy: `wrangler deploy`
2. **Google Cloud Pub/Sub**
   - Enable the **Cloud Pub/Sub API** in the same Google Cloud project as your OAuth Client ID.
   - Create topic `projects/<PROJECT_ID>/topics/gmail-notifier`.
   - Grant **Pub/Sub Publisher** to `gmail-api-push@system.gserviceaccount.com` on that topic.
   - Create a Push Subscription pointing to `https://<your-worker>.workers.dev/pubsub?token=<PUBSUB_SHARED_SECRET>`.

> **Note for Chrome Web Store publishing:** Exclude `push-server/` from the `.zip` uploaded to Chrome Web Store.
