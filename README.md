# LampControlPWA

Desktop-first, mobile-adaptive PWA for controlling the LightAquarium lamp workflow with Web Bluetooth (BLE) and local offline schedule management.

## What this app includes

- React + TypeScript + Vite
- PWA support (manifest + service worker)
- Local persistence via `localStorage`
- Core workflow parity with macOS app:
  - schedule CRUD
  - CH1-CH6 sliders + Night toggles
  - save schedule to controller
  - load from controller
  - preview selected point
  - sync time
  - logs + received frames
  - schedule graph (00:00-24:00, 6 channel colors)
- Offline fallback mode when BLE services are not compatible

## Important Bluetooth note

This controller was reversed as Bluetooth Classic RFCOMM in the original app.
Web Bluetooth can only access BLE GATT.

This PWA assumes a BLE mapping that accepts the same 20-byte frames via one writable characteristic and notifications via one RX characteristic.

If that mapping is not present on a device, the app automatically enters offline mode (editor + storage remain fully usable).

## Browser support

- Recommended: Chrome / Edge (Android, Windows, macOS, ChromeOS)
- Safari/Firefox: Web Bluetooth support may be missing or incomplete

## Run locally

```bash
npm install
npm run dev
```

Localhost is a secure context, so Web Bluetooth can work in dev mode.

To expose on LAN:

```bash
npm run dev:host
```

## Build

```bash
npm run build
npm run preview
```

## Host on GitHub Pages

1. Push the repo to GitHub (for example: `https://github.com/<you>/LampControlPWA`).
2. This project already defaults to `base: /LampControlPWA/` in Vite.
3. Deploy:

```bash
npm run deploy
```

4. In GitHub: `Settings -> Pages`, select:
   - Source: `Deploy from a branch`
   - Branch: `gh-pages` / root

Your URL will be:

`https://<you>.github.io/LampControlPWA/`

If your repository name is different, set the base path for build/deploy:

```bash
GH_PAGES_BASE=/your-repo-name/ npm run deploy
```

## Test

```bash
npm run test
```

## LocalStorage keys

- `lampcontrol.schedule.v1`
- `lampcontrol.lastAddress`
- `lampcontrol.loadPointCount`
- `lampcontrol.bleConfig.v1`
- `lampcontrol.rfcommChannel` (kept for parity; unused in BLE transport)

## BLE settings

Editable in-app and persisted:

- Service UUID
- TX Characteristic UUID
- RX Characteristic UUID
- Write mode (`with-response` / `without-response`)

Default values are pre-filled and can be reset from the UI.
