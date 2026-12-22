# DarkroomPro v1.3.5

Application icon refresh.

## Changed

- **New app icon:** replaced the DarkroomPro artwork with the new developing-tank + safelight design across every bundled asset:
  - macOS `icon.icns` (rebuilt with all 10 icon sizes, 16–1024 px, so Finder, Dock, Spotlight and the DMG render sharply at every Retina scale)
  - Windows `icon.ico` (multi-resolution 16–256 px, used by the app, installer and uninstaller) plus the Windows Store/MSIX logo PNGs (`Square*.png`, `StoreLogo.png`)
  - Tauri PNGs (`32x32.png`, `128x128.png`, `128x128@2x.png` and the full `icon_*.png` set)
- **Version:** synchronized to `1.3.5` across `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, and the `index.html` title.

## Downloads

- **Windows**: `DarkroomPro-1.3.5-windows-x64-setup.exe` with `SHA256SUMS.txt`
- Other platform assets, when attached, keep their Tauri bundle names.

> Release builds are unsigned. On macOS, right-click the app and choose **Open** the first time you launch it (or run the Gatekeeper instructions in the README); on Windows, SmartScreen may ask you to confirm. Verify the Windows installer hash against `SHA256SUMS.txt`.
