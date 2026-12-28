# Heads Up for Gmail listing kit

Use screenshots 01–05 in order. The popup views use Chrome with fictional inboxes and mocked APIs. Images 02 and 05 illustrate alerts using the extension’s formatter. Image 03 illustrates the active inbox count using the installed Gmail app icon. The Dock and sign-in form are simulated. The archived welcome preview uses older branding. Leave it out of the listing. Check these against the final installed build before submitting.

| File | Intended use |
| --- | --- |
| 01-inbox through 05-alerts | Five 1280 × 800 RGB screenshots |
| tile.png | 440 × 280 small promotional tile |
| marquee.png | 1400 × 560 marquee |
| welcome-preview.png | Additional 1280 × 800 setup preview |
| [Product video](../docs/gmail-notifier-demo.mp4) | 54-second product tour with simulated macOS alerts, fictional mail and sound effects (1080p, 48 fps) |

The extension ZIP contains only the runtime. Upload it separately. The store icon is the 128 × 128 PNG under icons in the source tree. Use the listing copy and submission checklist in CHROMEWEBSTORE.md.

Run `node scripts/product-ad.cjs --store` on macOS with the Gmail PWA installed to rebuild images 02, 03 and 05.

See the [54-second ad script](ad-script.md) and [preview frames](ad-proof.png).
