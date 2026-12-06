# 123 Finder

**English** | [한국어](README.ko.md)

A Chrome extension that finds and highlights the keywords you care about on any web page, in real time.

[Install from the Chrome Web Store](https://chromewebstore.google.com/detail/bgclnjlccmldhhkjjkjgejppgdemcjdp)

## Features

- **Keyword lists**: give each list its own highlight color and organize lists into groups.
- **Condition keywords**: turn a list on only when certain words appear on the page.
- **Match modes**: partial, whole-word, or prefix matching.
- **Keyword notes**: hover a highlight to see the note attached to that keyword.
- **Current page panel**: the popup shows which keywords were found on this page and how often; click one to jump to it.
- **Site rules**: include or exclude sites per list, plus a global exclusion list.
- **Dynamic pages**: works in SPAs, iframes, and Shadow DOM.
- **URL subscriptions**: subscribe to an external JSON keyword list; it refreshes every 6 hours.
- **Cloud sync**: sign in with Google to merge and sync your lists across devices.
- **Backup / restore**: export and import all data as a JSON file.
- **Languages**: Korean and English.

### Keyboard shortcuts

| Action | Default |
|---|---|
| Toggle all highlights | `Alt+Shift+H` |
| Next highlight | `Alt+Shift+N` |
| Previous highlight | `Alt+Shift+P` |

Change them at `chrome://extensions/shortcuts`.

## Development

There is no build step; load the source folder directly.

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select this folder.

`manifest.json` includes a `key`, so a local load gets the same extension ID as the store version and Google sign-in (OAuth) keeps working. Don't run it alongside the store version; disable one of them.

### Tests

```bash
npm install
npm run setup:browser   # install Chromium for E2E (first time only)
npm test                # unit + sync + service worker + E2E
npm run test:unit       # unit tests only, no browser
```

### Release package

```bash
npm run package         # creates dist/123-finder-<version>.zip
```

Before a release, bump `version` in `manifest.json` above the version currently on the store.

## Structure

```
manifest.json
background/   service-worker.js (migration, badge, shortcuts, subscriptions, sync scheduling), sync.js (Firestore sync)
content/      content-script.js (page highlighting, result navigation, note bubbles)
shared/       data-utils.js (schema v2, merging), i18n.js, ui-utils.js, firebase-auth.js, firebase-config.js
pages/        popup, sync, howtouse, notice, coffee pages (HTML + JS) and common.css
lang/         ko.json, en.json
icons/        extension icons
assets/       sample data, QR image
tests/        unit, sync, service worker and E2E tests
scripts/      package.mjs (builds the release zip)
docs/         notice-api-sample.json (example notice API response)
firestore.rules  Firestore security rules (deploy in the Firebase console)
```

The release zip contains only `manifest.json` and `background/ content/ shared/ pages/ lang/ icons/ assets/`.

## Cloud sync

- Data is stored in Firestore as chunked documents at `users/{uid}/chunks/c{n}`.
- Devices are merged per item, using each item's last-modified time.
- `firestore.rules` lets each user read and write only their own documents.
- The API key and OAuth client ID in `shared/firebase-config.js` are public client values; access control is enforced by the security rules.

## Permissions

| Permission | Purpose |
|---|---|
| `storage` | Store keyword lists and settings |
| `identity` | Google sign-in (sync) |
| `alarms` | Schedule sync (30 min) and subscription refresh (6 h) |
| Content script on all sites | Highlight keywords on the page (page content is never sent anywhere) |
| `https://*/*` (optional) | Requested per domain, with your consent, only when you subscribe to a URL |
