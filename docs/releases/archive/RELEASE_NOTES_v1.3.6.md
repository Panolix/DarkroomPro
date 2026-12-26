# DarkroomPro v1.3.6

Amber app icon matching the interface accent, plus refreshed README screenshots.

## Changed

- **Amber app icon:** the developing-tank icon now uses the app's orange/amber accent palette instead of red — lid `#ffa500`, collar `#cc8400`, timer ring and hand `#ffb366`, elapsed arc `#ff9800` — so the icon and interface read as one palette. Rebuilt across every bundled asset:
  - macOS `icon.icns` (all 10 icon sizes, 16–1024 px, so Finder, Dock, Spotlight and the DMG render sharply at every Retina scale)
  - Windows `icon.ico` (multi-resolution 16–256 px, used by the app, installer and uninstaller) plus the Windows Store/MSIX logo PNGs (`Square*.png`, `StoreLogo.png`)
  - Tauri PNGs (`32x32.png`, `128x128.png`, `128x128@2x.png` and the full `icon_*.png` set); the first three were still the pre-1.3.5 gray artwork and now match
- **README screenshots:** added a Screenshots section with the main window and a new fullscreen focus-display capture (`Readme-Images/darkroompro-focus.png`).
- **Version:** synchronized to `1.3.6` across `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, and the `index.html` title.

## Verification

- `cargo test --manifest-path src-tauri/Cargo.toml`: 18 tests passing.
- `npm run test:steps`: passing.
- `npm run build`: passing.

## Downloads

- **Windows**: `DarkroomPro-1.3.6-windows-x64-setup.exe` with `SHA256SUMS.txt`
- Other platform assets, when attached, keep their Tauri bundle names.

> Release builds are unsigned. On macOS, right-click the app and choose **Open** the first time you launch it (or run the Gatekeeper instructions in the README); on Windows, SmartScreen may ask you to confirm. Verify the Windows installer hash against `SHA256SUMS.txt`.
