# Heads Up for Gmail · 54-second product ad

**Your inbox, without switching tabs.**

A screen-led demo with short captions and sound effects. No narration required. Keep the pale blue and lavender gradient, the blue envelope and the familiar Chrome controls. Use fictional messages throughout.

| Time | On-screen copy | Action |
| --- | --- | --- |
| 0–3 s | **New mail. Same tab.** | Stay on the page the viewer is working on. A Northwind sign-in code arrives, then a calendar invitation. The toolbar dot appears. The first alert shows “083416 · Northwind” and “Your sign-in code · Copied ✓” with Auto-copy enabled. |
| 3–6.5 s | **Faster alerts with Instant Push.** | A flight confirmation and a delivery update slide into the stack. Let their icons speak for themselves. Show “Get updates with Gmail tabs closed” and “Optional · Requires relay setup”. |
| 6.5–10.5 s | **Unread at a glance.** | Zoom into the Chrome toolbar. Show Red Dot and Unread Count as two display choices. Hover over 4 unread to reveal 3 personal and 1 work. |
| 10.5–14 s | **The Gmail app badge follows your active inbox.** | Show the installed Gmail PWA icon in an illustrated macOS Dock. Switch from the personal inbox to work and change 3 to 1. Label this illustration and keep the supported-desktop and open-app condition visible. |
| 14–20 s | **Waiting for a code?** → **Turn on Auto-copy.** | Reveal six empty sign-in fields. Open Settings → Codes & privacy and turn on Auto-copy OTP to clipboard. Show “Off by default. Replaces what you last copied.” |
| 20–27.5 s | **Code received. Already copied.** → **Just paste.** → **Same tab. You’re in.** | Show the eligible code and Copied ✓ with no redundant Copy button. Press Ctrl+V or Command+V. The six digits appear. The user clicks Verify. |
| 27.5–31.3 s | **Two inboxes. One envelope.** | Show work and personal inboxes, grouped replies and the Important filter. Move to Codes. |
| 31.3–34.3 s | **Missed a code? Find it here.** | Demonstrate manual copy from Codes. Point to the compact code button and countdown. Mention the copy shortcut. |
| 34.3–39.7 s | **Read a preview. Keep your tab.** → **Done with it? Archive it.** | Show a connected Gmail preview. Open an alert’s action menu and choose Archive beside Mark as Read. Mention that actions vary by device. |
| 39.7–43.2 s | **Less noise. Just codes.** | Turn on Only alert for codes. Briefly mention muting senders and snoozing alerts. |
| 43.2–46.2 s | **Sharing your screen?** | Show a Sender only alert with a name and “New message”. Keep the subject and digits private. |
| 46.2–49.3 s | **Open source.** | Hold “Email classification runs on your device.” and “Read the code on GitHub · MIT license”. |
| 49.3–54 s | **Heads Up for Gmail** | Resolve the blue envelope into the wordmark. Hold “Your inbox, without switching tabs.” and “Pin the blue envelope in Chrome.” |

## Production notes

- The opening banners are simulated. Show a brief device-variation caption. Use the extension’s actual notification formatting and category icons.
- Keep the Auto-copy explanation in the sign-in scene. The later manual copy happens in the popup.
- Keep the latest row’s highlight and use the same 14 px code digits and 28 px button throughout the popup. Show a countdown only for a detected validity period.
- Before release, confirm native badge behavior on the supported desktops and verify the public source and guide links. Keep the closing line free of store availability claims until publication.
- The renderer is [scripts/product-ad.cjs](../scripts/product-ad.cjs). Its `--proof` mode writes a still contact sheet to a temporary directory. A full render replaces the local video and poster files.
