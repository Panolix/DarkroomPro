# DarkroomPro

[![License: CC BY-NC-SA 4.0](https://img.shields.io/badge/License-CC_BY--NC--SA_4.0-blue.svg)](https://creativecommons.org/licenses/by-nc-sa/4.0/)
[![CI](https://github.com/Panolix/DarkroomPro/actions/workflows/ci.yml/badge.svg)](https://github.com/Panolix/DarkroomPro/actions/workflows/ci.yml)
![Platform](https://img.shields.io/badge/Platform-macOS%20%7C%20Windows%20%7C%20Linux-blue.svg)
![Built with](https://img.shields.io/badge/Built%20with-Rust%20%7C%20Tauri%20%7C%20JavaScript-orange.svg)

DarkroomPro is a local-first desktop app that calculates development times for
black-and-white, C-41 and E-6 film from a sourced database of 47 films, 18
developers and 433 combinations. It applies temperature compensation, push/pull,
agitation method and batch-reuse rules, then runs a step-by-step darkroom timer
while you develop. Everything runs locally; no account or connection is needed.

![DarkroomPro main window](Readme-Images/darkroompro-screenshot.png)

*Film and developer selection, process controls, results, timer and the sourced
film/developer information panels.*

![DarkroomPro fullscreen focus display](Readme-Images/darkroompro-focus.png)

*The fullscreen focus display, toggled with <kbd>F</kbd> or the Auto Fullscreen
option.*

## Features

**Database** — 47 films (19 black-and-white, 22 colour negative, 6 slide) and
18 developers across B&W, C-41 and E-6, giving 433 film/developer combinations.
Every combination records a `source`, `source_url` and `verified_date`.

**Temperature compensation** — per-developer curves for B&W developers taken
from Kodak and Ilford charts, with a standard conversion fallback where no
manufacturer chart exists. Colour kits are locked to the kit's standard
temperature (Tetenal 38 °C, Unicolor 38.9 °C, CineStill 39 °C); a kit's
temperature table can be unlocked explicitly where it publishes one.

**Push/pull** — +3 stops to -2 stops. B&W falls back to the documented Massive
Dev Chart guideline when a combination has no exposure-index row; colour
push/pull is offered only where the kit publishes a time.

**Agitation** — intermittent or rotary. Rotary processing applies an adjustable
0–35% reduction to B&W development time (15% default). Where an E-6 kit
publishes both manual and rotary first-developer values (Kodak E-6 and Tetenal
E-6), the timer switches between them; Unicolor E-6 has no method-specific
adjustment. C-41 uses the kit time.

**Batch reuse** — enter the number of rolls already developed and the app
applies only documented rules: CineStill +2% per roll, Tetenal +15 s per four
rolls at 38 °C (60 s at 30 °C), Bellini +15 s per three rolls. One-shot
developers show no roll-count compensation.

**Timer** — the developer step is timed from the calculation. Add stop or
reversal bath, colour developer, bleach, blix, fixer, rinse, stabilizer, or
custom steps with times from your kit instructions, and reorder, retime or
remove them; the step editor saves automatically. Steps can advance
automatically, after a 1–60 s buffer, or manually.

**Agitation reminders** — cues follow each combination's published schedule, or
your own initial agitation and interval (30 s at the start, 10 s every 60 s by
default). A repeating tick plays during each agitation window with a distinct
stop cue, and chimes can be switched off.

**Darkroom mode** — one toggle for the red safelight theme, wake lock and
fullscreen options. The focus display opens when the timer starts (Auto
Fullscreen) or with <kbd>F</kbd> at any time.

**Export** — in the desktop app, the calculation summary and process steps
export as JSON, CSV or PDF to the Downloads folder as
`darkroom-calculation-<timestamp>.<format>`. The web build downloads
`darkroom-calculation.<format>` through the browser instead.

## Data provenance

- Every film/developer combination carries `source`, `source_url` and
  `verified_date`.
- B&W base times and push/pull values are researched from the
  [Massive Dev Chart](https://www.digitaltruth.com/devchart.php), which
  aggregates manufacturer-published times and curated user data. Where a
  combination was re-sourced, `source_url` points at the exact chart query used.
- Where a manufacturer datasheet time was checked against the chart, `source`
  names both (for example `Kodak F-4043 + Massive Dev Chart`); the URL is the
  chart query.
- Push/pull values come from the chart's published exposure-index rows for that
  film and dilution. When no reliable row exists the field is left empty and the
  app falls back to the chart's push guideline, so no values are fabricated.
- Colour push and pull times are included only where the kit publishes them; if
  a value is missing the app says so instead of estimating one.
- Batch reuse is applied only where a kit publishes a rule, stored alongside the
  developer. One-shot and replenished developers show no roll-count
  compensation.
- The database is validated by automated tests
  (`cargo test --manifest-path src-tauri/Cargo.toml`) that check key resolution,
  source coverage and time monotonicity.

## Installation

Ready-to-run installers for Windows, macOS and Linux are on the
[Releases](https://github.com/Panolix/DarkroomPro/releases) page. Asset
availability and names can vary by release — check the assets list for that
release before downloading. New releases ship:

- **Windows**: `DarkroomPro-<version>-windows-x64-setup.exe` (per-user NSIS
  installer) and `SHA256SUMS.txt`
- **macOS**: `DarkroomPro_<version>_universal.dmg`
- **Linux**: `DarkroomPro_<version>_amd64.deb`,
  `DarkroomPro-<version>-1.x86_64.rpm` or `DarkroomPro_<version>_amd64.AppImage`

On Linux, install the package with your package manager:

```bash
# Debian/Ubuntu
sudo dpkg -i DarkroomPro_<version>_amd64.deb

# RedHat/Fedora
sudo rpm -i DarkroomPro-<version>-1.x86_64.rpm
```

### Windows: SmartScreen warning

Windows installers are not code-signed, so SmartScreen may warn about an
unknown publisher. Download only from this repository's Releases page and
compare the installer's SHA-256 hash with the release's `SHA256SUMS.txt`.

### macOS: "App is damaged"

The macOS build is not signed with a paid Apple Developer certificate, so
Gatekeeper sometimes refuses to open it. If that happens:

1. Move `DarkroomPro.app` from the `.dmg` into `/Applications`.
2. Open Terminal and run:

   ```bash
   xattr -cr /Applications/DarkroomPro.app
   ```

3. Open the app normally.

Without signing there isn't a nicer workaround; the command only removes the
"downloaded from the internet" flag.

## Quick start

1. Select a film stock from the categorised dropdown.
2. Choose a developer (filtered by film compatibility).
3. Set the temperature. B&W accepts 15–30 °C with automatic compensation;
   colour kits stay at their standard temperature unless you opt into their
   published table.
4. Adjust push/pull if needed. Unsupported colour combinations are marked
   "not published".
5. Choose intermittent or rotary agitation and adjust the rotary percentage.
6. Calculate, then start the timer.
7. Export the calculation if you want a record.

## Building from source

You need Node.js 18+, a recent stable Rust toolchain, and the platform build
tools:

- **macOS**: Xcode Command Line Tools
- **Windows**: Microsoft C++ Build Tools
- **Linux**: `build-essential`, `libgtk-3-dev`, `libwebkit2gtk-4.1-dev`,
  `libappindicator3-dev`, `librsvg2-dev`, `patchelf`, `libssl-dev` (see also
  the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/))

```bash
git clone https://github.com/Panolix/DarkroomPro.git
cd DarkroomPro
npm install

npm run tauri:dev     # desktop app with hot reload
npm run tauri:build   # installer in src-tauri/target/release/bundle/
```

Vite alone (`npm run dev`) serves the frontend at
`http://localhost:1420` and is the supported web development path. `npm run
web:dev` serves the raw source files over `python -m http.server`; the browser
cannot resolve the bare `jspdf` import in `rust-bridge.js` that way, so use
`npm run dev` or `npm run build` and serve `dist/` for a browser build.

## Releases

Releases are tag-driven. Sync versions across the manifests and page title with
`npm run sync:version <X.Y.Z>`, write the notes in
`release-notes/RELEASE_NOTES_vX.Y.Z.md`, then push a matching annotated tag:

```bash
git tag -a vX.Y.Z -m "DarkroomPro vX.Y.Z"
git push origin vX.Y.Z
```

The Release workflow builds the Windows, macOS and Linux installers into a
**draft** GitHub release. The Windows job builds the NSIS installer only and
replaces the raw Tauri artifact with
`DarkroomPro-<version>-windows-x64-setup.exe` and `SHA256SUMS.txt`. Review the
draft assets and publish when ready.

To build and package the canonical Windows installer locally:

```bash
npm run release:windows
```

This writes `release-assets/DarkroomPro-<version>-windows-x64-setup.exe` and
`release-assets/SHA256SUMS.txt`. The installer keeps a `Programs\DarkroomPro\`
Start Menu folder with app and Uninstall shortcuts, and migrates existing
per-user installs from the legacy `panolix` publisher key.

## Project structure

```
DarkroomPro/
├── .github/workflows/      # CI and tag-driven Release workflows
├── public/                 # Static assets, Inter font and synced database
├── Readme-Images/          # README screenshots
├── release-notes/          # Versioned release notes
├── scripts/                # DB sync, step tests, version sync, release assets
├── src-tauri/
│   ├── nsis/               # Per-user Windows installer template and hooks
│   ├── src/                # Rust backend
│   │   ├── main.rs         # Tauri entry point and commands
│   │   ├── models.rs       # Data structures
│   │   ├── calculator.rs   # Calculation engine
│   │   ├── database.rs     # Database loading
│   │   └── export.rs       # JSON, CSV and PDF export
│   └── tauri.conf.json
├── *.js / *.css / *.html   # Frontend JavaScript, styling and markup
├── complete_database.json  # Source database
└── dist/                   # Generated web build (not committed)
```

The desktop build uses the Rust calculator. The browser build falls back to the
JavaScript calculator in `calculator.js` when the Tauri backend is unavailable,
so the desktop build is the supported one.

## Contributing

Issues and pull requests are welcome. For data corrections, edit
`complete_database.json` and include the manufacturer document or chart URL you
used so the `source` and `verified_date` fields can be checked. Before opening a
pull request, run:

```bash
cargo test --manifest-path src-tauri/Cargo.toml
npm run test:steps
npm run build
```

## Documentation

- [Release notes](release-notes/RELEASE_NOTES_v1.3.4.md)
- [LICENSE](LICENSE) — CC BY-NC-SA 4.0 terms
- [NOTICE](NOTICE) — attribution, share-alike and trademark terms
- [COMMERCIAL.md](COMMERCIAL.md) — commercial licensing
- [CLA.md](CLA.md) — contributor license agreement
- [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) — bundled third-party components

## License

This project is licensed under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).

**License text:** [human-readable summary](https://creativecommons.org/licenses/by-nc-sa/4.0/) · [full legal code](https://creativecommons.org/licenses/by-nc-sa/4.0/legalcode.en) · [SPDX entry](https://spdx.org/licenses/CC-BY-NC-SA-4.0.html) · [LICENSE](LICENSE)

**Source-available, not open source.** You may download, use, fork, modify and
share it for non-commercial purposes, provided you credit **Panagiotis
Smponias**, link back to this repository, state what you changed, and license
your version under the same terms.

**Commercial use requires a paid license** — see [COMMERCIAL.md](COMMERCIAL.md).
Attribution, share-alike and trademark terms: [NOTICE](NOTICE).

## Author

**Panagiotis Smponias**

- Email: info@cityframe-photography.com
- GitHub: [@Panolix](https://github.com/Panolix)
- Website: [City Frame Photography](https://cityframe-photography.com)

## Acknowledgments

- Development data from the [Massive Dev Chart](https://www.digitaltruth.com/devchart.php),
  manufacturer specifications (Kodak, Ilford, Fujifilm) and community darkroom
  testing
- Built with [Tauri](https://tauri.app/)
- UI uses the [Inter](https://rsms.me/inter/) font, bundled under the SIL Open
  Font License
