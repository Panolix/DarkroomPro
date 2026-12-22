# DarkroomPro v1.0.1

Maintenance and repository-hygiene release.

## Changed
- Archived pre-reset release notes (`v1.3.3`–`v1.3.7`) under `release-notes/archive/`.
- Added `--locked` to Cargo `clippy` and `test` commands in CI and updated `README.md` and `PULL_REQUEST_TEMPLATE.md` to reference `npm test` (all 4 JS test suites).
- Updated version example wording in `scripts/sync-version.mjs`.
- No app behavior, database, calculation, timer, or export changes from `v1.0.0`.

## Installers
- Windows x64: `DarkroomPro-1.0.1-windows-x64-setup.exe`
- macOS (Apple Silicon): `DarkroomPro_1.0.1_aarch64.dmg`
- Linux x64 (Debian/Ubuntu): `DarkroomPro_1.0.1_amd64.deb`

Builds are unsigned or ad-hoc signed, so Windows SmartScreen and macOS Gatekeeper may ask for confirmation on first launch. See the README for platform notes.
