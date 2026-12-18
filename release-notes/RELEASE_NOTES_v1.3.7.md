# DarkroomPro v1.3.7

Bug-fix, security and packaging release. Fixes the deep-audit findings, updates
the toolchain and dependencies, makes the Windows installer work fully offline,
and moves macOS builds to Apple Silicon (arm64) only.

## Fixed

- **Desktop export at Normal (0 stops):** JSON, CSV and PDF export no longer
  fail on desktop for calculations with 0 push/pull stops (the payload dropped
  `push_pull` when it was `0`).
- **Custom timer steps:** after customising steps (adding Stop/Fixer/etc.), the
  timed developer step now picks up the newly calculated time and temperature
  whenever you change temperature, push/pull, rotary compensation or batch
  rolls, instead of keeping the old duration.
- **Fullscreen focus display:** the overlay button now starts the next step in
  Manual mode and restarts the timer after completion; previously it did
  nothing in those states.
- **Buffer mode:** fixed an infinite buffer-countdown loop on multi-step
  processes with two or more timed steps; the next step now starts when the
  buffer ends.
- **Timer state edge cases:** recalculating clears a paused/buffer state;
  `+30s` is ignored while awaiting a manual step or after completion; the
  step-change tone is no longer cut off; the step editor is locked while the
  timer is active; stepper chips are keyboard accessible; completion flashing
  respects reduced-motion settings.
- **CSV/PDF exports:** CSV fields are properly quoted (RFC 4180) with a UTF-8
  BOM and a consistent Note column; PDF lines wrap and common Unicode
  punctuation is mapped cleanly; desktop and web exports now share the same
  JSON/CSV/PDF structure and include rotary, batch-reuse and E-6 agitation
  notes.
- **Info panels and clearing selections:** clearing the film selection resets
  the result card, timer, export section and temperature/roll controls;
  failed calculations no longer leave a previous result exportable.
- **Database:** removed 165 empty (`null`) push/pull fields and made the
  research scripts idempotent (dates only change when data changes).
- **macOS app signing:** macOS builds are now ad-hoc signed at the app-bundle
  level (Info.plist and bundled resources are sealed), fixing the
  "DarkroomPro is damaged and should be moved to the Trash" error on Apple
  Silicon after downloading the DMG.
- **Windows installer:** legacy `panolix` MSI detection now reads the 64-bit
  registry view, so upgrades from older MSI releases are detected reliably.
- **Release pipeline:** macOS/Linux build failures now fail the release
  workflow instead of being ignored, and releases verify the tag matches the
  project version before building.

## Changed

- **macOS is Apple Silicon only:** macOS builds now target `aarch64-apple-darwin`
  (`minimumSystemVersion` 11.0). Intel Mac support is dropped; Intel users can
  stay on v1.3.6.
- **Self-contained installers:** the Windows NSIS installer embeds the WebView2
  offline runtime (~127 MB larger) so it installs without an internet
  connection; Linux `.deb`/`.rpm` packages declare their WebKitGTK and GTK
  dependencies (`libwebkit2gtk-4.1-0`, `libgtk-3-0` / `webkit2gtk4.1`, `gtk3`).
  No Python, Node, model files or other runtime downloads are needed.
- **Security hardening:** strict Content-Security-Policy enabled in Tauri;
  database text is HTML-escaped before rendering; removed the unused
  `tauri-plugin-shell` and unused IPC commands; local `web:dev`/`web:serve`
  preview now binds `127.0.0.1` and serves only `dist/`.
- **Dependencies updated:** Tauri 2.13.1 / CLI 2.13.1 / API 2.13.0, Vite 8.4.4,
  printpdf 0.13.4 (lopdf 0.47), keepawake 0.6.1, time 0.3 replacing chrono,
  Node.js 20.19+; `npm audit` and `cargo audit` report no known vulnerabilities.
- **Tooling:** `sync-version` now updates `Cargo.lock` and supports `--check`;
  added JavaScript test suites for calculator, timer state machine and export
  formatting; CI now runs `npm test`, `npm audit`, `cargo fmt --check`,
  `cargo clippy -D warnings` and a tracked-file drift check.

## Verification

- `cargo test`: 21 tests passing (including new CSV escaping, PDF wrapping and
  Unicode sanitization tests).
- `npm test`: all step, calculator, timer and export tests passing.
- `npm run build` with Vite 8.4.4: passing.
- `npx tauri build --no-bundle --debug --target aarch64-apple-darwin`: passing.
- AuditKit `standard`: coverage 5/5, all findings triaged (only three low
  Linux-only unmaintained-transitive advisories remain, no vulnerabilities).

## Downloads

- **Windows**: `DarkroomPro-1.3.7-windows-x64-setup.exe` with `SHA256SUMS.txt`
  (per-user NSIS installer, WebView2 runtime bundled for offline install).
- **macOS (Apple Silicon)**: `DarkroomPro_1.3.7_aarch64.dmg` (macOS 11 or later).
- **Linux**: `DarkroomPro_1.3.7_amd64.deb`, `DarkroomPro-1.3.7-1.x86_64.rpm`,
  `DarkroomPro_1.3.7_amd64.AppImage`.

> Release builds are not notarized. On macOS, right-click the app and choose
> **Open** (or allow it under System Settings → Privacy & Security) the first
> time you launch it; on Windows, SmartScreen may ask you to confirm. Verify the
> Windows installer hash against `SHA256SUMS.txt`.
