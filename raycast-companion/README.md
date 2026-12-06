# Gmail Notifier — Raycast Companion

A lightweight Raycast companion extension for macOS to search unread Gmail messages, copy OTP codes, preview message bodies, and triage your inbox (`Mark as Read`, `Archive`, `Move to Trash`).

> **Note:** For sub-second push notifications and open-tab watching, keep the main Chrome/Chromium extension running alongside this Raycast companion.

## Setup
1. Install dependencies:
   ```bash
   cd raycast-companion
   npm install
   ```
2. In [Google Cloud Console](https://console.cloud.google.com/), create an **OAuth Client ID** (type **iOS** or **Desktop** / **Web** compatible with Raycast PKCE redirect `https://raycast.com/redirect` / `com.raycast.macos:/oauth`) with **Gmail API** enabled.
3. Run in Raycast:
   ```bash
   npm run dev
   ```
4. Paste your **Google OAuth Client ID** when prompted in Raycast Preferences.
