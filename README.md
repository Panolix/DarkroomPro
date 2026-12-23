# DarkroomPro

<p align="center">
  <img src="src-tauri/icons/icon.png" width="120" alt="DarkroomPro icon">
</p>

DarkroomPro is a film development calculator and darkroom timer for black-and-white, C-41 and E-6 film. It covers 47 films, 18 developers and 433 sourced film/developer combinations, and includes a step-by-step timer you can build around your kit instructions.

Everything runs locally: no account, connection or telemetry.

[![License: CC BY-NC-SA 4.0](https://img.shields.io/badge/License-CC_BY--NC--SA_4.0-blue.svg)](https://creativecommons.org/licenses/by-nc-sa/4.0/)
[![CI](https://github.com/Panolix/DarkroomPro/actions/workflows/ci.yml/badge.svg)](https://github.com/Panolix/DarkroomPro/actions/workflows/ci.yml)
![Platform](https://img.shields.io/badge/Platform-macOS%20%7C%20Windows%20%7C%20Linux-blue.svg)

**[Download the latest release](https://github.com/Panolix/DarkroomPro/releases/latest)**

## Screenshots

![DarkroomPro main window](Readme-Images/darkroompro-screenshot.png)

**Main window** — film and developer selection, process controls, results, timer and the sourced film/developer information panels.

![DarkroomPro fullscreen focus display](Readme-Images/darkroompro-focus.png)

**Fullscreen focus display** — a large, distraction-free timer view for the darkroom, toggled with <kbd>F</kbd> or the Auto Fullscreen option.

## Features

- **Film/developer database.** 47 films (19 black-and-white, 22 colour negative, 6 slide) and 18 developers, with `source`, `source_url` and `verified_date` recorded for every combination.
- **Temperature compensation.** Per-developer curves for black-and-white developers from Kodak and Ilford charts, with a standard conversion fallback where no chart exists. Colour kits stay at their standard temperature unless their published table is enabled.
- **Push/pull.** +3 to -2 stops. Black-and-white uses the Massive Dev Chart guideline when a combination has no exposure-index row; colour push/pull is offered only where the kit publishes a time.
- **Agitation and batch reuse.** Intermittent or rotary processing (0–35% rotary time reduction, 15% default) and roll-count compensation for CineStill, Tetenal and Bellini kits.
- **Darkroom timer.** Build the process from your kit instructions (stop, reversal, colour developer, bleach, blix, fixer, rinse, stabilizer or custom steps), reorder or retime steps, auto-advance with an optional 1–60 s buffer, and follow per-combination agitation cues with audible ticks.
- **Darkroom mode.** Red safelight theme, wake lock, fullscreen and a focus display toggled with <kbd>F</kbd>.
- **Export.** JSON, CSV or PDF calculation summaries.

## Installation

Installers are available on the [Releases](https://github.com/Panolix/DarkroomPro/releases/latest) page:

| Platform | Installer |
| --- | --- |
| Windows x64 | `DarkroomPro-<version>-windows-x64-setup.exe` — per-user Inno Setup wizard; includes the WebView2 offline runtime |
| macOS (Apple Silicon) | `DarkroomPro-<version>-macos-arm64.dmg` |
| Linux x64 (Debian/Ubuntu) | `DarkroomPro-<version>-linux-amd64.deb` |

On Linux, install the package with:

```bash
sudo apt install ./DarkroomPro-<version>-linux-amd64.deb
```

macOS builds target Apple Silicon (arm64) only; Intel Macs are not supported. The app has no external runtime to install: the Rust backend, frontend assets, database and font are bundled. On Linux the package declares the WebKitGTK/GTK libraries it needs.

> **Unsigned builds.** Windows SmartScreen may warn about an unknown publisher; choose **More info → Run anyway** if you downloaded the installer from this repository. macOS builds are ad-hoc signed, not notarized, so Gatekeeper will ask for confirmation on first launch: right-click `DarkroomPro.app` and choose **Open**, or allow it under **System Settings → Privacy & Security → Open Anyway**. If macOS reports the app as damaged, move it to `/Applications` and run `xattr -cr /Applications/DarkroomPro.app` once.

## Quick start

1. Choose a film stock and a compatible developer.
2. Set the temperature and, if needed, push/pull.
3. Choose intermittent or rotary agitation and enter any already-developed rolls.
4. Calculate, then start the timer and add the remaining process steps from your kit instructions.
5. Export the calculation if you want a record.

## Data and provenance

Development data comes from the [Massive Dev Chart](https://www.digitaltruth.com/devchart.php), manufacturer datasheets (Kodak, Ilford, Fujifilm) and community darkroom testing. Black-and-white base and push/pull times are researched from the chart; colour push/pull and batch-reuse rules are included only where the kit publishes them. Where a manufacturer datasheet was checked against the chart, the `source` field names both. Database tests check key resolution, source coverage and time monotonicity.

## Build from source

Requires Node.js 20.19+, a recent stable Rust toolchain and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) (on Linux: `libgtk-3-dev`, `libwebkit2gtk-4.1-dev`, `libappindicator3-dev`, `librsvg2-dev`, `patchelf`). On macOS the build targets Apple Silicon (`aarch64-apple-darwin`).

```bash
git clone https://github.com/Panolix/DarkroomPro.git
cd DarkroomPro
npm install
npm run tauri:dev     # development
npm run tauri:build   # platform bundles in src-tauri/target/release/bundle/
```

Before opening a pull request, run:

```bash
cargo test --locked --manifest-path src-tauri/Cargo.toml
npm test
npm run build
```

For data corrections, edit `complete_database.json` and include the manufacturer document or chart URL used for `source` and `verified_date`.

## Documentation

- [Release notes for v1.0.1](release-notes/RELEASE_NOTES_v1.0.1.md) · [all releases](https://github.com/Panolix/DarkroomPro/releases)
- [Third-party licenses](THIRD_PARTY_LICENSES.md)

## License

DarkroomPro is licensed under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) — see [LICENSE](LICENSE). It is source-available, not open source: you may use, modify and share it for non-commercial purposes with attribution to **Panagiotis Smponias**, a link back to this repository, a note of your changes and the same license. Commercial use requires a paid license — see [COMMERCIAL.md](COMMERCIAL.md). See [NOTICE](NOTICE) for attribution and trademark terms.

Made by Panagiotis Smponias · [@Panolix](https://github.com/Panolix) · [cityframe-photography.com](https://cityframe-photography.com)
