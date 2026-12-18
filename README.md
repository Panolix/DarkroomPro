# DarkroomPro

<p align="center">
  <img src="src-tauri/icons/icon.png" width="120" alt="DarkroomPro icon">
</p>

DarkroomPro calculates development times for black-and-white, C-41 and E-6 film and runs a step-by-step darkroom timer while you develop. It includes 47 films, 18 developers and 433 film/developer combinations, with sources recorded for each entry.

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

- **Sourced film/developer database** — 47 films (19 black-and-white, 22 colour negative, 6 slide) and 18 developers, with `source`, `source_url` and `verified_date` for every combination.
- **Temperature compensation** — per-developer curves for B&W developers from Kodak and Ilford charts, with a standard conversion fallback where no chart exists. Colour kits stay at their standard temperature unless their published table is enabled.
- **Push/pull** — +3 to -2 stops. B&W falls back to the Massive Dev Chart guideline when a combination has no exposure-index row; colour push/pull is offered only where the kit publishes a time.
- **Agitation and batch reuse** — intermittent or rotary processing (0–35% rotary time reduction, 15% default) and documented roll-count compensation for CineStill, Tetenal and Bellini kits.
- **Darkroom timer** — build the process from your kit instructions (stop, reversal, colour developer, bleach, blix, fixer, rinse, stabilizer or custom steps), reorder or retime steps, auto-advance with an optional 1–60 s buffer, and follow per-combination agitation cues with audible ticks.
- **Darkroom mode** — red safelight theme, wake lock, fullscreen and a focus display toggled with <kbd>F</kbd>.
- **Export** — JSON, CSV or PDF calculation summaries.

## Installation

Installers for Windows, macOS and Linux are on the [Releases](https://github.com/Panolix/DarkroomPro/releases/latest) page:

| Platform | Asset |
| --- | --- |
| Windows x64 | `DarkroomPro-<version>-windows-x64-setup.exe` (per-user NSIS installer, bundles the WebView2 offline runtime) |
| macOS (Apple Silicon) | `DarkroomPro_<version>_aarch64.dmg` |
| Linux x64 | `DarkroomPro_<version>_amd64.deb`, `DarkroomPro-<version>-1.x86_64.rpm`, `DarkroomPro_<version>_amd64.AppImage` |

Windows releases also include `SHA256SUMS.txt`.

macOS builds target Apple Silicon (arm64) only; Intel Macs are no longer supported. The app has no external runtime to install: the Rust backend, frontend assets, database and font are bundled in the app, and the Windows installer embeds the WebView2 runtime for offline installs. On Linux the `.deb`/`.rpm` packages declare the WebKitGTK/GTK system libraries they need.

```bash
# Debian / Ubuntu
sudo apt install ./DarkroomPro_<version>_amd64.deb

# Fedora / RHEL
sudo dnf install ./DarkroomPro-<version>-1.x86_64.rpm
```

> **Unsigned builds.** Windows SmartScreen may warn about an unknown publisher; verify the installer against `SHA256SUMS.txt`. macOS builds are ad-hoc signed at the app-bundle level (not notarized): if macOS blocks the first launch, right-click `DarkroomPro.app` and choose **Open**, or allow it under **System Settings → Privacy & Security → Open Anyway**. If an older build reports the app as damaged, copy it to `/Applications`, run `xattr -cr /Applications/DarkroomPro.app`, and open it normally.

## Quick start

1. Choose a film stock and a compatible developer.
2. Set the temperature and, if needed, push/pull.
3. Choose intermittent or rotary agitation and enter any already-developed rolls.
4. Calculate, then start the timer and add the remaining process steps from your kit instructions.
5. Export the calculation if you want a record.

## Data and provenance

Development data comes from the [Massive Dev Chart](https://www.digitaltruth.com/devchart.php), manufacturer datasheets (Kodak, Ilford, Fujifilm) and community darkroom testing. B&W base and push/pull times are researched from the chart; colour push/pull and batch-reuse rules are included only where the kit publishes them. Where a manufacturer datasheet was checked against the chart, the `source` field names both. Database tests check key resolution, source coverage and time monotonicity.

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
cargo test --manifest-path src-tauri/Cargo.toml
npm run test:steps
npm run build
```

For data corrections, edit `complete_database.json` and include the manufacturer document or chart URL used for `source` and `verified_date`.

## Documentation

- [Release notes for v1.3.6](release-notes/RELEASE_NOTES_v1.3.6.md) · [all releases](https://github.com/Panolix/DarkroomPro/releases)
- [Third-party licenses](THIRD_PARTY_LICENSES.md)

## License

DarkroomPro is licensed under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) — see [LICENSE](LICENSE). It is source-available, not open source: you may use, modify and share it for non-commercial purposes with attribution to **Panagiotis Smponias**, a link back to this repository, a note of your changes and the same license. Commercial use requires a paid license — see [COMMERCIAL.md](COMMERCIAL.md). See [NOTICE](NOTICE) for attribution and trademark terms.

Made by Panagiotis Smponias · [@Panolix](https://github.com/Panolix) · [cityframe-photography.com](https://cityframe-photography.com)
