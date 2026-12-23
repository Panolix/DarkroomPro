# DarkroomPro

<p align="center">
  <img src="src-tauri/icons/icon.png" width="120" alt="DarkroomPro icon">
</p>

DarkroomPro is a film development calculator and darkroom timer for black-and-white, C-41 and E-6 film. It covers 41 films, 19 developers and 403 sourced film/developer combinations (including 202 / 297 B&W combinations backed by primary manufacturer schedules), and includes full multi-bath timers for both colour kits and black-and-white film.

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

- **Film/developer database.** 41 films (19 black-and-white, 18 colour negative, 4 slide) and 19 developers (403 combinations), with `source`, `source_url` and `verified_date` recorded for every combination. Long-dead colour stocks with no unique schedule data and unsupported dilutions have been pruned.
- **Provenance badges & safety callouts.** Every calculation displays a **Manufacturer PDF**, **Community Starting Point** or **Estimated** badge alongside prominent EI caveats (e.g. shifted ISO ratings on Rodinal/HC-110 B sheets), `< 5:00` dilution tips, and minimum-volume warnings.
- **Temperature compensation.** Non-20°C black-and-white calculations are unlocked only where a primary manufacturer schedule exists (otherwise locked honestly to 20°C). Colour kits stay at their published standard temperatures or exact kit matrix (e.g. CS41, Tetenal C-41/E-6, Unicolor C-41/E-6, Bellini C-41/E-6, Kodak `TI2443`).
- **Push/pull.** +3 to -2 stops, strictly using published exposure-index rows and refusing unpublished stops by default (including temperature-shift stops such as Tetenal E-6 Pull 2 at 31°C).
- **Agitation and batch reuse.** Published method-specific manual and rotary schedules are used without stacking extra percentage guesses (custom rotary override defaults to 0% for unscheduled B&W combos). Includes volume-aware roll-reuse rules for CineStill (`500 / 1000 / 2000 mL`), Tetenal C-41/E-6 (`500 mL / 1 L`, plus ISO 400+ cap warnings), Bellini 4-bath C-41 & 6-bath E-6, Unicolor E-6 compound reuse, and Fujifilm printed `D-76 (1 L)` B&W reuse tables.
- **Dilution & tank-volume mixing helper.** Enter tank size (mL) and rolls in tank for B&W to get exact `mL concentrate + mL water`, with minimum-concentrate rounding/warnings (Rodinal `5 mL/roll`, XTOL `100 mL/roll`, HC-110 `6 mL/roll`) and the automatic Kodak `J-78` `+10%` time boost for 2 rolls in `~473 mL` of `D-76 1+1`.
- **Mixed-date shelf-life warnings.** Track the date mixed/opened and bottle state (`Full / airtight` vs `Half-full`) per developer in local storage, with color-coded `Fresh`, `Use soon` and `Expired` warnings based on documented keeping limits for all 19 developers.
- **Darkroom timer.** Verified full multi-bath sequences for all 9 C-41/E-6 kits plus brand-matched B&W full-bath timers (`Stop → Fix → Wash → Wetting Agent` for Ilford/Kentmere, Kodak, Fujifilm, Foma and CineStill BwXX, including Ilford's pre-rinse warning and 5/10/20 inversion wash). Reorder or retime steps, auto-advance with an optional 1–60 s buffer, and follow per-combination agitation cues with audible ticks.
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
2. Set the temperature, push/pull, agitation method and (for B&W) tank size and rolls in tank.
3. Optionally enter previously developed rolls and the date mixed/opened for shelf-life warnings.
4. Calculate, check the provenance badge and any safety/EI callouts, then start the timer (toggle full bath sequence or developer-only as needed).
5. Export the calculation if you want a record.

## Data and provenance

Primary development schedules come directly from manufacturer datasheets and technical publications: **Kodak** (`F-4017`, `F-4016`, `F-4043`, `F-4001`, `J-78`, `J-109`, `J-24`, `TI2443`), **Ilford / HARMAN** (Nov 2018 film sheets, April 2002 temp chart, Dec 2018 chart black rows, Jul 2022 Kentmere 100/400), **Fujifilm** (Acros II, original Acros `AF3-095E`, Neopan 400, Neopan 1600), **Foma** (`Fomapan 100/400`), **Agfa / ADOX / Compard** (`Rodinal Dec 2000`, `R09 One Shot 2023`), **CineStill** (`BwXX`, `CS41`), **Tetenal** (`Colortec C-41/E-6`), **Unicolor** (`C-41/E-6`), and **Bellini** (`KITC41/1` 4-bath, `KITE6/1` 6-bath).

Remaining unverified B&W combinations (mostly secondary community consensus / [Massive Dev Chart](https://www.digitaltruth.com/devchart.php)) are explicitly labeled **Community Starting Point** and stay locked to 20°C so secondary starting points are never confused with manufacturer PDFs. Database tests check key resolution, source coverage, metadata counts, and calculation parity between JS and Rust.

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

- [Release notes for v1.2.0](docs/releases/v1.2.0.md) · [all releases](https://github.com/Panolix/DarkroomPro/releases)
- [Third-party licenses](THIRD_PARTY_LICENSES.md)

## License

DarkroomPro is licensed under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) — see [LICENSE](LICENSE). It is source-available, not open source: you may use, modify and share it for non-commercial purposes with attribution to **Panagiotis Smponias**, a link back to this repository, a note of your changes and the same license. Commercial use requires a paid license — see [COMMERCIAL.md](COMMERCIAL.md). See [NOTICE](NOTICE) for attribution and trademark terms.

Made by Panagiotis Smponias · [@Panolix](https://github.com/Panolix) · [cityframe-photography.com](https://cityframe-photography.com)
