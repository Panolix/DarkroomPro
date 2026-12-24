# DarkroomPro

<p align="center">
  <img src="src-tauri/icons/icon.png" width="120" alt="DarkroomPro icon">
</p>

DarkroomPro is a film development calculator and darkroom timer for black-and-white, C-41 and E-6 film. It covers 41 films, 20 developers and 442 sourced film/developer combinations (including 258 / 336 B&W combinations backed by primary manufacturer schedules), and includes full multi-bath timers for both colour kits and black-and-white film.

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

- **Film/developer database.** 41 films (19 black-and-white, 18 colour negative, 4 slide) and 20 developers (442 combinations), with `source`, `source_url` and `verified_date` recorded for every combination. Long-dead colour stocks with no unique schedule data and unsupported dilutions have been pruned. Fourteen legacy B&W community rows that the 2026-12-24 cross-brand audit found unverified or directly contradictory remain visible as disabled **Unverified / NR** entries instead of publishing a time.
- **Sources and warnings.** The badges identify a schedule table, kit starting point, community starting point or estimate. Some table entries come from charts or ranges. Check the cited sheet for your exact edition and film format before processing.
- **Temperature and push/pull.** The app offers settings from Pull 3 to Push 3 where the recipe supports them. B&W combinations without a matrix stay at 20°C. HARMAN/Ilford film schedules include the published −15% rotary time without a pre-rinse; source conflicts (such as Ilford vs Agfa/Compard Rodinal) and effective-EI caveats are surfaced in the process/safety notes. Tetenal E-6 Pull 2 (31°C) and Pull 3 (29°C) change only the First Developer temperature. HARMAN advises against pushing Phoenix 200.
- **Agitation and batch reuse.** Tetenal C-41 uses the rotary schedule; push requires fresh developer. Tetenal E-6 models 135-36 loads at 250, 330, 500, 660, 750 or 1000 mL with simultaneous rolls-in-run tracking, rejects loads spanning two use tiers, and applies the published 250 mL two-roll exception. Bellini C-41 lets you select the matching KITC41/1 edition (16 × 135-24 or 135-36 with 4-roll bands, or 12 × 135-36 with 3-roll bands). Kodak D-76, XTOL and T-Max Developer stock reuse rules follow J-78/J-109/J-86 capacities and increments; Ilford powder developers and DD-X include their 1 L reuse rules. Other formats and mixed histories are withheld when no manufacturer rule is published.
- **Cinema-stock cross-process gate.** Kodak VISION3 C-41 rows require a declared stock generation (AHU or legacy rem-jet) and explicit cross-process opt-in; unstripped rem-jet is blocked and the AHU/pre-stripped warnings require full bleaching. Native ECN-2/ECN-2B is not implemented.
- **B&W mixing.** Enter the total mixed developer for this run and the number of rolls. Use the tank maker's fill requirement for the film format, load and agitation method. The app remembers an entered volume and leaves it blank on first use. When the developer minimum is higher, it suggests a larger mix at the same dilution. [Kodak J-78, p. 2](https://imaging.kodakalaris.com/sites/default/files/wysiwyg/pro/chemistry/j78.pdf) specifies +10% for D-76 1+1 with one 135-36 roll in 237 mL or two in 473 mL.
- **Mixed-date shelf-life warnings.** Enter the date mixed and storage conditions. Kodak TI2443's four-week limit requires nitrogen. Tetenal E-6 assumes completely full bottles and counts used First Developer conservatively from the mixing date. Check the other baths separately.
- **Darkroom timer.** Multi-bath presets for nine colour kits and brand-based B&W finishing steps. Check the products, printed ranges and endpoints. Saved custom steps can override secondary baths.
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
2. Check the temperature, push/pull and agitation method. Open Mixing for B&W dilution quantities.
3. Enter previous rolls and the batch volume when reusing chemistry. For Unicolor Rapid E-6, enter previous runs separately each time the load changes. Two rolls developed together count as two rolls and one run. The calculator uses the 960 mL capacity row (eight 135-36 or 120 rolls) and compounds First Developer time by 4% per prior run.
4. Check time, exposure index and sequence. Use Edit steps to change names, times (`mm:ss` or decimal minutes), temperatures or order. Recalculating refreshes the main developer time and temperature. Other edited baths keep your changes. If you see **Review saved times**, check each older saved bath or use **Restore preset**. Manual waits between baths by default. Auto advances immediately and Buffer adds a countdown. The Unicolor Rapid E-6 seven-fill washes wait for Start in all modes; other blank durations are skipped. Reset an active timer to change the recipe.
5. Export the calculation if you want a record.

## Data and provenance

Primary development schedules come directly from manufacturer datasheets and technical publications: **Kodak** (`F-4017`, `F-4016`, `F-4043`, `F-4001`, `J-78`, `J-109`, `J-86`, `J-24`, `TI2443`, `Z-119`, `Z-131`, `CIS-211`, `H-1-5222`), **Ilford / HARMAN** (Nov 2018 film sheets, April 2002 temp chart, Dec 2018 chart black rows, Jul 2022 Kentmere 100/400, Aug 2024 Powder Film Developers I24, Aug 2019 ILFOTEC DD-X H19, Sept 2024 ILFOSOL 3, July 2010 Rapid Fixer), **Fujifilm** (Acros II, original Acros `AF3-095E`, Neopan 400, Neopan 1600), **Foma** (`Fomapan 100/400`, FOMA catalogue cross-film table), **Agfa / ADOX / Compard** (`Rodinal Dec 2000`, `R09 One Shot 2023`), **CineStill** (`BwXX`, `CS41`), **Tetenal** (`Colortec C-41/E-6`), **Unicolor** (`C-41/E-6`), and **Bellini** (`KITC41/1` editions, `KITE6/1` 6-bath).

Remaining unverified B&W combinations (64 active combinations) are strictly 20°C **Community Starting Point** vetted consensus entries (mostly secondary community consensus / [Massive Dev Chart](https://www.digitaltruth.com/devchart.php)) so secondary starting points are never confused with manufacturer PDFs. Foma catalogue schedules carry the published 16–26°C temperature multipliers; Ilford ID-11/Microphen 1+3 warns below 400 mL working solution per roll. Database tests check key resolution, source coverage, metadata counts, and calculation parity between JS and Rust.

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

- [Release notes for v1.3.1](docs/releases/v1.3.1.md) · [all releases](https://github.com/Panolix/DarkroomPro/releases)
- [Third-party licenses](THIRD_PARTY_LICENSES.md)

## License

DarkroomPro is licensed under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) — see [LICENSE](LICENSE). It is source-available, not open source: you may use, modify and share it for non-commercial purposes with attribution to **Panagiotis Smponias**, a link back to this repository, a note of your changes and the same license. Commercial use requires a paid license — see [COMMERCIAL.md](COMMERCIAL.md). See [NOTICE](NOTICE) for attribution and trademark terms.

Made by Panagiotis Smponias · [@Panolix](https://github.com/Panolix) · [cityframe-photography.com](https://cityframe-photography.com)
