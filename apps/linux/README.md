# Dino for Linux

The Linux app uses the same interface as Windows, from `apps/desktop`. This folder adds Electron, which supplies Chromium. Ubuntu's own web engine, WebKitGTK, is built without the parts needed for video calls, so the lighter Tauri version used on Windows cannot make calls here.

It should run on 64-bit Intel and AMD PCs with Ubuntu 22.04 or newer, or Debian 12 or newer. Automated builds test Ubuntu 24.04.

## Install

```bash
sudo apt install ./dino-browser_1.0.0_amd64.deb
```

To make Dino your default browser, open **Settings** in Dino and choose **Make default**. Remove it with `sudo apt remove dino-browser`. Your data stays in `~/.config/Dino` until you delete that folder.

## Develop

You need Node.js 22 or newer.

```bash
(cd ../desktop && npm ci)
npm ci
npm start           # build and open the app
npm run validate    # type checks, unit tests, build, and the full app test
npm run package     # build and check the .deb in release/
```

If `npm ci` says it blocked install scripts, run `node node_modules/electron/install.js` once to download Electron.

On Ubuntu 24.04 and newer, `npm start` may report that the sandbox is not set up. The installed `.deb` does this for you. For development, run this again after each Electron update. Do not use `--no-sandbox`.

```bash
sudo chown root:root node_modules/electron/dist/chrome-sandbox
sudo chmod 4755 node_modules/electron/dist/chrome-sandbox
```

## How it works

| File | Purpose |
| --- | --- |
| `src/main.ts` | Starts the app, creates the window, and checks every command from the interface |
| `src/tabs.ts` | Pages, layout, popups, full screen, sleeping tabs, and tracker blocking |
| `src/permissions.ts` | Camera, microphone, screen sharing, and other questions |
| `src/downloads.ts` | Downloads, which do not continue until you agree |
| `src/policy.ts` | Security rules, kept apart from Electron so they can be unit tested |
| `e2e/main.cjs` | Drives the real app, including a WebRTC call. It is not in the package |
| `scripts/package.mjs` | Builds the `.deb` and stops if any package check fails |

- **Pages stay visible behind menus.** Dino's interface is see-through and moves above the page only while something is open, so calls and videos keep showing.
- **Websites are isolated.** They run in Chromium's sandbox with no Node.js and no link to Dino. Only the top page of Dino's own interface can send commands.
- **It stays light.** A restored tab loads only when you open it. Sleeping tabs are unloaded, then come back with their history, scroll position, and most form text. Tabs on a call or playing sound stay awake. Chromium matches tracker addresses itself, so other requests never run Dino's code.

## Security updates

**Update Electron regularly, and share a new build each time.** Chromium's security fixes arrive through Electron. Dependabot opens weekly update requests. The app does not update itself, so people need to install each new `.deb`.

## Not supported

- Chrome extensions, account sync, saved passwords, and autofill
- Paid video that needs Widevine, such as Netflix
- Location, which may fail because Electron needs a Google API key for it
- Sharing system sound during screen sharing
- Allowing a website whose security certificate is invalid
