# DarkroomPro

<p align="center">
  <img src="src-tauri/icons/icon.png" width="120" alt="DarkroomPro icon">
</p>

DarkroomPro is a local-first film development calculator and darkroom timer for black-and-white, C-41 and E-6 film. It covers **41 films, 20 developers/kits and 462 sourced film/developer combinations**, including **295 / 356 B&W combinations backed by primary manufacturer schedules**, full multi-bath timers and detailed source/provenance notes.

Everything runs locally: no account, connection or telemetry.

**Read the full write-up and technical background:** [DarkroomPro: Film Development Calculator](https://cityframe-photography.com/blog/darkroompro-precision-film-development-calculator) on City Frame Photography.

[![License: CC BY-NC-SA 4.0](https://img.shields.io/badge/License-CC_BY--NC--SA_4.0-blue.svg)](https://creativecommons.org/licenses/by-nc-sa/4.0/)
[![CI](https://github.com/Panolix/DarkroomPro/actions/workflows/ci.yml/badge.svg)](https://github.com/Panolix/DarkroomPro/actions/workflows/ci.yml)
![Platform](https://img.shields.io/badge/Platform-macOS%20%7C%20Windows%20%7C%20Linux-blue.svg)

**[Download the latest release](https://github.com/Panolix/DarkroomPro/releases/latest)**

**Current release: v1.6.1** — [release notes](docs/releases/v1.6.1.md)

## Screenshots

![DarkroomPro main window](docs/screenshots/darkroompro-screenshot.png)

**Main window** — film and developer selection, temperature/push-pull controls, sourced schedule summary, the multi-bath timer and the film/developer information drawers. Shown with Kodak Portra 160 (ISO 160) in CineStill C-41 Powder Kit at 39°C (3:30 developer step, inversion agitation).

![DarkroomPro schedule and sources panel](docs/screenshots/darkroompro-sources.png)

**Schedule & sources** — expand the summary to see the source citation, published temperature schedule and batch capacity; the green **Schedule table** badge marks an exact manufacturer schedule, and safety notes and known manufacturer conflicts appear below when available. Shown with Kodak Portra 160 (ISO 160) in CineStill C-41 Powder Kit.

![DarkroomPro fullscreen focus display](docs/screenshots/darkroompro-focus.png)

**Fullscreen focus display** — a large, distraction-free countdown view for the darkroom, toggled with <kbd>F</kbd> or the Focus button. Shown during the 03:24 developer step with pause, skip and exit controls.

![DarkroomPro film stock search](docs/screenshots/darkroompro-search.png)

**Instant film search** — start typing in the film field to search the 41-film library; results list each film's format and ISO at a glance (shown: Kodak Portra 160, 400 and 800).

![DarkroomPro red safelight mode](docs/screenshots/darkroompro-redlight.png)

**Darkroom mode** — a red safelight theme with the same single-screen calculator and timer for use under darkroom lighting, shown with an active 03:05 developer countdown.

## Features

- **Film/developer database.** 41 films (19 black-and-white, 18 colour negative, 4 slide) and 20 developers/kits (462 combinations), with `source`, `source_url` and `verified_date` recorded for every combination. Long-dead colour stocks with no unique schedule data and unsupported dilutions have been pruned.
- **Honest provenance.** Browse by trust level: **Schedule table** for exact manufacturer schedules, **Kit starting point** for standardised colour chemistry, **Community Starting Point** for vetted 20°C consensus rows, and **Unverified / NR** for 18 legacy rows that are deliberately withheld instead of publishing an unsupported time.
- **Temperature and push/pull.** Manufacturer temperature tables where published; B&W combinations without a matrix stay at 20°C instead of guessing. Foma schedules include the published 16–26°C multipliers. HARMAN/Ilford schedules include the published −15% rotary time without a pre-rinse. Source conflicts (such as Ilford vs Agfa/Compard Rodinal) and effective-EI caveats are surfaced in the process and safety notes.
- **Rotary and inversion aware.** Select **Intermittent (inversion)** or **Rotary** and the timer uses the matching schedule; unpublished rotary combinations are withheld or clearly flagged, and rotary/cine runs do not show inversion agitation cues. Tetenal E-6 Pull 2 (31°C) and Pull 3 (29°C) change only the First Developer temperature; HARMAN advises against pushing Phoenix 200.
- **Agitation and batch reuse.** Manufacturer reuse rules for Kodak D-76, XTOL and T-Max Developer, Ilford ID-11 / Microphen / Perceptol / ILFOTEC DD-X, Tetenal C-41/E-6, CineStill CS41, Unicolor E-6 and Bellini C-41 editions. Tetenal E-6 models 135-36 loads at 250, 330, 500, 660, 750 or 1000 mL with simultaneous rolls-in-run tracking and rejects loads that span use tiers (including the published 250 mL two-roll exception). Bellini C-41 lets you pick the matching KITC41/1 edition (16 × 135-24, 16 × 135-36 with 4-roll bands, or 12 × 135-36 with 3-roll bands). Other formats and mixed histories are withheld when no manufacturer rule is published.
- **B&W mixing helper.** Enter the total mixed developer and number of rolls. The app shows concentrate + water volumes, remembers an entered volume, and warns when a fill is below published minimums (e.g. Rodinal 5 mL concentrate/roll, XTOL 100 mL stock/roll, HC-110 tank-capacity guidance, Ilford ID-11/Microphen 1+3 below 400 mL working solution/roll). [Kodak J-78, p. 2](https://imaging.kodakalaris.com/sites/default/files/wysiwyg/pro/chemistry/j78.pdf) +10% cases for D-76 1+1 in 237 mL (1 roll) or 473 mL (2 rolls) are applied only for those printed fills.
- **Colour chemistry and safety gates.** Kit-specific C-41/E-6 processes include Kodak Flexicolor manual (CIS-211) and rotary (Z-131) sequences, Kodak E-6 TI2443, Tetenal, Unicolor, CineStill CS41 and Bellini. Kodak VISION3 C-41 rows require a declared stock generation (AHU or legacy rem-jet) and explicit cross-process opt-in; unstripped rem-jet is blocked and residual-carbon warnings are shown. Native ECN-2/ECN-2B is not implemented.
- **Darkroom timer.** Multi-bath presets for nine colour kits and brand-based B&W finishing sequences with editable/reorderable custom steps, mm:ss or decimal-minute input, legacy-save review warnings, lock-while-running, stale-result protection, Auto/Buffer/Manual transitions, **+30s extend** and **Skip** controls, 30/10/5-second warning beeps and per-step agitation cues (including published Ilford/Kodak fixer cadences). The preview includes a D-96 cine-machine reference baseline for Double-X 5222/BwXX, explicitly labelled as not a small-tank schedule.
- **Mix-date shelf-life warnings.** Enter the mixing date and bottle state to see keeping-time status. Kodak TI2443's four-week limit requires nitrogen; Tetenal E-6 assumes completely full bottles and counts used First Developer conservatively. Check secondary baths separately.
- **Darkroom mode.** Red-only safelight styling across the calculator, timer, dropdowns, badges, panels and exports, plus wake lock, fullscreen focus display toggled with <kbd>F</kbd> (and kept in sync when leaving fullscreen externally) and a compact single-column layout.
- **Export.** JSON, CSV or PDF calculation summaries with notes, ranges, warnings, consistent `M:SS` step times and rounded minutes; PDF conversion loads on demand.
- **Local-first and offline.** No account, network calls, telemetry or external runtime. The Rust backend, frontend assets, database and font are bundled.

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

macOS builds target Apple Silicon (arm64) only; Intel Macs are not supported. On Linux the package declares the WebKitGTK/GTK libraries it needs.

> **Unsigned builds.** Windows SmartScreen may warn about an unknown publisher; choose **More info → Run anyway** if you downloaded the installer from this repository. macOS builds are ad-hoc signed, not notarized, so Gatekeeper will ask for confirmation on first launch: right-click `DarkroomPro.app` and choose **Open**, or allow it under **System Settings → Privacy & Security → Open Anyway**. If macOS reports the app as damaged, move it to `/Applications` and run `xattr -cr /Applications/DarkroomPro.app` once.

## Quick start

1. Choose a film stock and a compatible developer.
2. Check the published temperature and push/pull options, then select **Intermittent (inversion)** or **Rotary**. Only published temperatures/stops are offered; unpublished combinations stay locked or withheld.
3. Open **Mixing · Reuse · Shelf life** for B&W dilution volumes, batch reuse rules and storage limits.
4. Review the result, **Schedule & sources** notes and safety callouts. The timer loads the full process sequence; use **Edit steps** to rename, reorder, change times or remove baths, **Full process** to include B&W finishing baths, and **Focus** for the darkroom display.
5. Pick the timer advance mode: **Manual** waits for you between baths, **Auto** advances immediately, and **Buffer** adds a countdown. Reset an active timer to change the recipe.
6. Export the record as JSON, CSV or PDF if needed.

## Data and provenance

Primary development schedules come directly from manufacturer datasheets and technical publications: **Kodak** (`F-4017`, `F-4016`, `F-4043`, `F-4001`, `J-78`, `J-109`, `J-86`, `J-24`, `TI2443`, `Z-119`, `Z-131`, `CIS-211`, `H-1-5222`), **Ilford / HARMAN** (Nov 2018 film sheets, April 2002 temperature chart, Dec 2018 chart black rows, Jul 2022 Kentmere 100/400, Jun 2010 and Aug 2024 Powder Film Developers, Aug 2019 ILFOTEC DD-X H19, June 2019 and Sept 2024 ILFOSOL 3, July 2010 Rapid Fixer), **Fujifilm** (Acros II `AF3-0258E`, original Acros 2005 Professional Film Data Guide, Neopan 400, Neopan 1600), **Foma** (`Fomapan 100/400`, FOMA catalogue cross-film table), **Agfa / ADOX / Compard** (`Rodinal Dec 2000`, `R09 One Shot 2023`), **CineStill** (`BwXX`, `CS41`), **Tetenal** (`Colortec C-41/E-6`), **Unicolor** (`C-41/E-6`), and **Bellini** (`KITC41/1` editions, `KITE6/1` 6-bath).

The remaining 43 active community-only B&W combinations are strictly 20°C **Community Starting Point** consensus entries (mostly secondary community consensus / [Massive Dev Chart](https://www.digitaltruth.com/devchart.php)), never mixed with primary manufacturer schedules. Exact schedules are validated against published temperature tables and agitation cadences; conflicts and EI caveats are recorded in the schedule notes. Data tests check key resolution, source coverage, metadata counts and full JS/Rust parity.

## Verification

The repository includes automated regression coverage for the calculator, process steps, timer and export formatting, plus a full **JS ↔ Rust parity snapshot** covering all 462 combinations in manual and rotary modes (924 cases):

```bash
npm test                                              # steps, calculator, timer, exports
cargo test --locked --manifest-path src-tauri/Cargo.toml
npm run build
npm run parity:update                                 # regenerate scripts/parity-cases.json after data/engine changes
```

These are software and source-transcription checks, not wet-lab validation. Always test a clip with your film, developer, tank, agitation and scanner/printing workflow before committing a roll.

## Build from source

Requires Node.js 20.19+, a recent stable Rust toolchain and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) (on Linux: `libgtk-3-dev`, `libwebkit2gtk-4.1-dev`, `libappindicator3-dev`, `librsvg2-dev`, `patchelf`). On macOS the build targets Apple Silicon (`aarch64-apple-darwin`).

```bash
git clone https://github.com/Panolix/DarkroomPro.git
cd DarkroomPro
npm install
npm run tauri:dev     # development
npm run tauri:build   # platform bundles in src-tauri/target/release/bundle/
```

For data corrections, edit `complete_database.json` (then run `npm run sync:db`) and include the manufacturer document or chart URL used for `source` and `verified_date`. If calculation data changes, regenerate the parity fixture with `npm run parity:update` and keep both test suites green.

## Documentation

- [Release notes for v1.6.1](docs/releases/v1.6.1.md) · [all releases](https://github.com/Panolix/DarkroomPro/releases)
- [Research reports and audit archive](docs/research/README.md)
- [Third-party licenses](THIRD_PARTY_LICENSES.md)

## License

DarkroomPro is licensed under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) — see [LICENSE](LICENSE). It is source-available, not open source: you may use, modify and share it for non-commercial purposes with attribution to **Panagiotis Smponias**, a link back to this repository, a note of your changes and the same license. Commercial use requires a paid license — see [COMMERCIAL.md](COMMERCIAL.md). See [NOTICE](NOTICE) for attribution and trademark terms.

Made by Panagiotis Smponias · [@Panolix](https://github.com/Panolix) · [cityframe-photography.com](https://cityframe-photography.com)
