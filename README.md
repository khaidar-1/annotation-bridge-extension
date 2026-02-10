# Annotation Bridge — Browser Extension

Capture web highlights and send them to your Obsidian vault via the Annotation Bridge desktop app.

## Features

- Select text on any web page and press **Alt+A** (or right-click > *Save to Annotation Bridge*)
- Annotations are sent to the desktop app running on your machine — no external servers
- Offline queue: annotations are saved locally and flushed when the app comes back online
- Extracts page metadata (author, publish date, site name, reading time) automatically

## Install

### Chrome Web Store
*Coming soon*

### Firefox Add-ons
*Coming soon*

### Manual / Sideload

**Chrome:**
1. Clone this repo
2. Go to `chrome://extensions`, enable Developer Mode
3. Click "Load unpacked" and select the repo folder

**Firefox:**
1. Clone this repo
2. Copy `manifest.firefox.json` to `manifest.json` (replacing the Chrome one)
3. Go to `about:debugging#/runtime/this-firefox`
4. Click "Load Temporary Add-on" and select `manifest.json`

## Requirements

The **Annotation Bridge desktop app** must be installed and running on your machine. The extension communicates with it over `localhost:24242`.

## Development

```bash
npm install
npm test
```

## Version Bump

```bash
./scripts/bump-version.sh 0.2.0
```

Updates version in `package.json`, `manifest.json`, and `manifest.firefox.json`.

## Privacy

All data stays on your machine. See the [Privacy Policy](https://khaidar-1.github.io/annotation-bridge-releases/privacy-policy.html).

## License

MIT
