# DarkroomPro v1.3.4

Release packaging, installer, licensing and documentation overhaul.

## Changed

- **Windows packaging:** releases now ship a single per-user NSIS installer,
  `DarkroomPro-<version>-windows-x64-setup.exe`, together with
  `SHA256SUMS.txt`. The MSI bundle is no longer produced, preventing duplicate
  per-machine and per-user installations.
- **Installer metadata and branding:** publisher is now `Panagiotis Smponias`;
  the installer shows the project license, uses `icon.ico` for the installer
  and uninstaller, writes homepage/ARP URLs, and installs the project and
  third-party license files under `resources\licenses\`.
- **Start Menu and upgrades:** shortcuts are grouped under
  `Programs\DarkroomPro\` with App and Uninstall shortcuts. Existing per-user
  installs from the legacy `panolix` publisher key are migrated cleanly, and
  legacy `panolix` MSI installs are detected and uninstalled before installing
  the per-user NSIS build. The bundle identifier `com.panolix.darkroompro` and
  executable name `darkroom-pro.exe` are unchanged.
- **Release pipeline:** added `scripts/sync-version.mjs`,
  `scripts/release-assets.mjs`, `npm run release:windows`, and a tag-driven
  Release workflow that loads versioned notes from `release-notes/` and
  publishes the standardized Windows installer and checksum.
- **Licensing and metadata:** added `THIRD_PARTY_LICENSES.md`, standardized
  copyright notices to `© 2025-2026 Panagiotis Smponias`, and aligned
  descriptions and homepage metadata across GitHub and project manifests.
- **Documentation:** refreshed the README with current installation, Windows
  SmartScreen and macOS Gatekeeper guidance, build/release instructions, Linux
  prerequisites, and project structure; moved release notes into
  `release-notes/`.

## Verification

- `cargo test --manifest-path src-tauri/Cargo.toml`: 18 tests passing.
- `npm run test:steps`: passing.
- `npm run build`: passing.
- `npm run release:windows`: NSIS installer and `SHA256SUMS.txt` generated and
  verified locally.

## Downloads

- **Windows**: `DarkroomPro-1.3.4-windows-x64-setup.exe` with `SHA256SUMS.txt`
- Other platform assets, when attached, keep their Tauri bundle names.

> Release builds are unsigned. On macOS, right-click the app and choose **Open**
> the first time you launch it (or run the Gatekeeper instructions in the
> README); on Windows, SmartScreen may ask you to confirm. Verify the Windows
> installer hash against `SHA256SUMS.txt`.
