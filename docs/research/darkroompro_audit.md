# DarkroomPro — Comprehensive File-by-File Audit

**Repository:** `Panolix/DarkroomPro`  
**Audit Date:** 2026-12-24  
**Status:** Complete (All 5 Batches Audited)  

---

## Executive Summary

DarkroomPro is an unusually rigorous local-first film development calculator and darkroom timer. Its dual JavaScript/Rust calculation engine (`calculation.js` and `src-tauri/src/calculator.rs`) enforces strict domain safety: no silent push/pull extrapolation, no linear temperature interpolation, explicit `X/NR` manufacturer exclusions, method-specific manual vs. rotary schedules, and detailed batch-reuse/load-band rules.

- **C-41 (Color Negative) & E-6 (Slide):** **Very High** timing realism. Chemistry is heavily standardized, and kit-specific quirks (CineStill CS41 temperature matrix, Tetenal C-41 rotary-only and 45°C one-shot rules, Bellini `KITC41/1` editions, Unicolor hand/rotary schedules and +4% compound-per-run E-6 reuse, Tetenal E-6 temperature-shift pulls at 31°C / 29°C) are modeled directly from primary sheets.
- **B&W (Primary Datasheets — 235 / 318 combos, ~74%):** **High** timing realism, backed by Kodak (`F-4017`, `F-4016`, `F-4043`, `F-4001`, `J-78`, `J-109`, `J-86`, `J-24`), Ilford/HARMAN, Fujifilm, Foma, and Agfa/ADOX/Compard publications.
- **B&W (Community — 83 / 318 combos, ~26%):** **Moderate (Starting Point)**. Deliberately locked to 20°C and badged as *Community Starting Point*. Auditing the underlying Massive Dev Chart research files reveals D-76 vs. ID-11 drift, inverted push/pull rows (stripped at ingestion), BwXX EI-matching gaps, and extreme 40–60 min Rodinal push times.

---

## Batch 1: Core Calculation Engine, Process Steps & Database Pipeline

### 1. `calculation.js` (49.9 KB)
- **Role:** Pure JS calculation engine shared by the UI and Node tests; mirrors `src-tauri/src/calculator.rs`.
- **Strengths:**
  - `resolveDeveloper` and `findDeveloperData` use exact combo-key lookup with declared-dilution validation—no unsafe prefix guessing.
  - `getTemperatureCompensation` uses geometric/exponential interpolation (`Math.exp(Math.log(lo) + (Math.log(hi) - Math.log(lo)) * factor)`), matching chemical kinetics.
  - `getExactScheduleTime` honors `null` cells as explicit `X/NR` exclusions and blocks unlisted temperatures or stops.
  - `resolveBaseTime` keeps `allowEstimated = false` by default and refuses opt-in estimation on `exact_schedule` combos.
  - Models six reuse mechanisms (`seconds_by_roll_index`, `percent_per_roll`, `percent_per_block`, `linear_seconds_per_block`, `compound_percent_per_run`, `seconds_per_block`), simultaneous-load tier checks (`getKitLoadState`), and kit editions (`getDeveloperEdition`).
- **Risks / Watchpoints:**
  - Opt-in `PUSH_FACTORS` (`standard: 1.5× / 2.25× / 4.5×`) are rough Massive Dev Chart heuristics; keeping them opt-in and clearly labeled is essential.

### 2. `src-tauri/src/calculator.rs` (50.0 KB)
- **Role:** Rust desktop calculation engine using `rust_decimal::Decimal`.
- **Strengths:**
  - Mirrors `calculation.js` validation, including `BwTemperatureUnsupported`, `BwTimeTooShort` (< 1 min hard block), `< 5 min` uneven-development warning, `FilmPushRestriction`, `MethodPushRestriction`, `CrossProcessNotAllowed` (VISION3 rem-jet gate), and `temperature_shift_stops` (Tetenal E-6 Pull 2/3).
  - Uses `Decimal` for exact arithmetic without binary floating-point drift.
- **Risks / Watchpoints:**
  - Dual JS/Rust maintenance burden: any future formula or schema change must be mirrored in both `calculation.js` and `calculator.rs` (mitigated well by `scripts/test-calculator.js` parity tests).

### 3. `steps.js` (15.6 KB)
- **Role:** Multi-bath process step builder and agitation cue generator.
- **Strengths:**
  - Brand-specific B&W finishing profiles (`ilford`, `kodak`, `fuji`, `foma`, `generic`), including Ilford's no-pre-rinse note and 5:00 Rapid Fixer top-of-range timing.
  - `buildAgitationCues` ensures non-overlapping cues and stops before `drain_seconds`.
  - `buildKitProcessSteps` resolves method-specific (`manual` vs. `rotary`), temperature-specific (`minutes_by_process_temperature_c`), and reuse-band (`band_times_minutes`, `use_times_minutes`) bath times without substituting warmer columns on unknown settings.

### 4. `data.js` (5.0 KB)
- **Role:** Database loader (Rust backend first, web `./complete_database.json` fallback, minimal Tri-X/D-76 last-resort fallback).
- **Strengths:** Clean fallback hierarchy and `FALLBACK_TEMPERATURE_COMPENSATION` mirror of the Ilford conversion chart.

### 5. `scripts/apply-color-research.js` (10.5 KB) — **STALE / REGRESSION RISK**
- **Role:** Historical script used to apply C-41/E-6 research to `complete_database.json`.
- **Finding (High Priority):** Contains superseded values that would **regress** `complete_database.json` if run with `--apply`:
  - `tetenal_e6_kit` still has `tempTable: { 38: 1.0, 39: 1.12 }` (hotter 39°C bath producing a *longer* 7:00 time than 38°C 6:15). `scripts/test-calculator.js` confirms this was already removed from `complete_database.json`.
  - `kodak_e6_kit` still lists `stdTemp: 37.8`, whereas v1.3.0 updated TI2443 small-tank to `38°C ±0.3°C`.
- **Recommendation:** Archive or mark this script as deprecated/superseded so it cannot accidentally overwrite `complete_database.json`.

### 6. `scripts/apply-research.js` (17.0 KB), `bw-mdc.json` (28.5 KB), `manufacturer-ei.json` (21.8 KB)
- **Role:** B&W MDC and manufacturer EI ingestion pipeline.
- **Findings on the 83 Community-Sourced B&W Combos:**
  - **D-76 vs. ID-11 divergence** (chemically identical developers):
    - `kentmere_400` 1+1: D-76 = `14.0 min` vs. ID-11 = `16.5 min` (+18%).
    - `fomapan_100` 1+1: `10.0` vs. `9.0 min`; 1+3: `17.0` vs. `15.0 min`.
    - `fomapan_400` 1+1: `11.5` vs. `12.5 min`.
  - **Inverted push/pull rows in `bw-mdc.json`:** `fomapan_100 / Rodinal 1+25` (+1 = `3.5` vs. base `5.5`), `kentmere_400 / T-Max Dev` (+1 = `5.0` vs. `5.5`), `fuji_neopan_400 / Perceptol stock` (-1 = `14.0` vs. `10.0`), `kodak_tri_x_400 / HC-110 E` (+3 = `8.0` vs. +1 `10.0`), `ilford_delta_100 / D-76 1+3` (+2 = `12.0` vs. `20.0`). Stripped safely by `chainUp`/`chainDown`, but those stops silently disappear.
  - **CineStill BwXX EI-matching gaps:** `box_iso: 250` with `nearestEI()` `±10%` window misses `EI 400` (`Ilfosol 3 1+9`, `Microphen stock`) and `EI 200` (`HC-110 E`).
  - **Extreme / suspect times:** `HP5+ / HC-110 A` = `2.5 min`; `Fomapan 400 / XTOL 1+3` = `12.5 min` (only +3 min over 1+1); `Fomapan 400 / Rodinal 1+50` +3 = `52 min` (`bw-mdc.json`) vs. `41 min` (`manufacturer-ei.json`); `Kentmere 100 / Rodinal 1+50` +3 = `60 min`.

### 7. `scripts/test-calculator.js` (62.7 KB), `README.md`, `docs/releases/v1.3.0.md`
- **Strengths:** Thorough automated regression suite verifying developer resolution, log temperature interpolation, JS/Rust parity, `X/NR` exclusions, reuse/load-band rules, VISION3 gating, and v1.3.0 datasheet corrections.

---

## Batch 2: Frontend Bridge & Export Formatting

### 8. `rust-bridge.js` (8.3 KB)
- **Role:** Tauri IPC bridge between frontend UI and Rust backend, plus web-mode export/wakeLock/fullscreen fallbacks.
- **Strengths:**
  - Clean desktop/web detection via `isTauri()`.
  - Web PDF fallback uses `jsPDF` with automatic page-break handling (`y > 287`).
  - Properly revokes Blob object URLs (`setTimeout(() => URL.revokeObjectURL(url), 1000)`).
- **Minor Finding:**
  - In `calculateDevelopmentEnhanced`, any `invoke('calculate_development')` error—including expected domain validation errors (e.g., `ScheduleExcluded`, `BwTemperatureUnsupported`, `CrossProcessNotAllowed`)—is caught, logged as `❌ Rust calculation failed, falling back to JavaScript:`, and falls through to the JS engine. While functionally harmless when JS/Rust are in sync, distinguishing validation errors from IPC failures would reduce noisy console logs and avoid duplicate work.

### 9. `export-format.js` (6.2 KB)
- **Role:** Pure CSV/PDF/JSON formatting helpers shared by `rust-bridge.js` and Node tests.
- **Strengths:**
  - Prepends UTF-8 BOM (`﻿`) for Excel CSV compatibility and implements proper RFC 4180 quoting (`escapeCsvField`).
  - `sanitizePdfLine` cleanly maps Unicode dashes, arrows, quotes, ellipsis, bullets, and multiplication signs to WinAnsi-safe ASCII/Latin-1 for `jsPDF`.

---

## Batch 3: Rust Backend

### 10. `src-tauri/src/main.rs` (7.5 KB)
- **Role:** Tauri command registration, database path resolution, safe export path resolution, sleep block, and fullscreen control.
- **Strengths:**
  - **Path-traversal protection:** `resolve_export_path` extracts only `Path::new(path).file_name()` and forces the file extension to match `ExportFormat` (`json`, `csv`, `pdf`), writing strictly to standard user directories (`download_dir` → `document_dir` → `home_dir` → `temp_dir`).
  - **Release-build hygiene:** `find_database_path` restricts `CARGO_MANIFEST_DIR` and `cwd` fallbacks to `#[cfg(debug_assertions)]`.
  - Clean `keepawake` integration for darkroom timer wake-locking.

---

### 11. `src-tauri/src/models.rs` (9.7 KB) — **HIGH-IMPACT DESKTOP BUG FOUND**
- **Role:** Serde structs for `Film`, `Developer`, `DeveloperData`, `Database`, `CalculationRequest`, `CalculationResult`, and `ExportData`.
- **Critical Finding (High Priority):**
  - `struct Developer` is **missing `load_rules` and `edition_rules`** (`Option<serde_json::Value>`), and does not use `#[serde(flatten)]` for unknown fields.
  - Because `load_database` in `main.rs` deserializes `complete_database.json` into `Database` and returns it to the Tauri frontend, **the native desktop app silently strips `load_rules` (Tetenal E-6 simultaneous-load, 135-36 format, and tier-spanning rules) and `edition_rules` (Bellini `KITC41/1` 3-roll vs. 4-roll edition selector)**.
  - Web/Chromium tests did not catch this because they fetch `complete_database.json` directly instead of going through Rust `load_database`.
- **Fix:** Add `#[serde(default)] pub load_rules: Option<serde_json::Value>,` and `#[serde(default)] pub edition_rules: Option<serde_json::Value>,` to `Developer` in `src-tauri/src/models.rs`, and add assertions for both in `desktop_preserves_ui_recipe_fields` in `src-tauri/src/database.rs`.

### 12. `src-tauri/src/database.rs` (19.5 KB)
- **Role:** JSON database loader, structural validator, and 11 Rust unit tests.
- **Strengths:**
  - Strong automated invariants: verifies film/developer/combination counts against metadata, every combo resolves to a master developer, every combo has a non-empty `source`, `devchart.php` links name the chart, B&W dilutions match developer metadata, color combos have kit temperatures, secondary bath times aren't pre-filled on combos, B&W temperature tables are strictly decreasing from 15–30°C, and B&W push/pull chains are monotonic.
- **Gap:**
  - `desktop_preserves_ui_recipe_fields` checks many UI fields (`volume_rules`, `process_steps`, `method_restrictions`, `cross_process`, etc.) but did not assert `tetenal_e6_kit["load_rules"]` or `bellini_c41_kit["edition_rules"]`, allowing the `models.rs` omission to slip through CI.

### 13. `src-tauri/src/export.rs` (16.6 KB)
- **Role:** Native Rust JSON, CSV, and PDF (`printpdf`) exporter with 6 unit tests.
- **Strengths:**
  - Mirrors `export-format.js` cleanly (UTF-8 BOM, RFC 4180 CSV escaping, identical WinAnsi Unicode sanitization).
  - Uses absolute `TextMatrix::Translate` coordinates for PDF lines with proper multi-page breaks (`y < 20.0`), and the `exports_valid_pdf` unit test parses the generated PDF back to verify every line sits on the page in descending `y` order.

---

---

## Batch 4: Frontend UI & Timer

### 14. `index.html` (20.8 KB)
- **Role:** Single-column application shell, recipe form, collapsible Mixing/Reuse and Schedule/Sources drawers, timer workspace, film search `<dialog>`, and fullscreen focus overlay.
- **Strengths:**
  - Strong accessibility throughout: semantic `<fieldset>`, `<dialog>`, `aria-live="polite"`, `aria-controls`, `aria-expanded`, `aria-describedby`, and `role="region"`.
  - Preloads bundled `InterVariable.woff2` font for offline local-first rendering.
- **Minor Finding:**
  - `<input type="number" id="rolls-developed" min="0" max="30" ...>` hardcodes `max="30"`. While `calculator.js` may adjust limits dynamically, Kodak T-Max Developer (1+4, 1 US gallon, J-86) supports up to **48 rolls**; ensuring `rolls-developed.max` is updated dynamically from `rule.max_rolls` (or raising the static default) prevents browser validation from blocking rolls 31–47.

### 15. `timer.js` (60.6 KB)
- **Role:** Multi-step darkroom process timer with Auto/Buffer/Manual transitions, custom agitation, Web Audio chimes, fullscreen focus display, and persistent custom step editing.
- **Strengths:**
  - **Drift-free timing:** Uses wall-clock `this.deadline = Date.now() + ...` instead of naive `setInterval` decrementing, preventing timer drift if the OS or browser throttles background tabs.
  - **Smart preset merging (`mergePresetSteps`):** Tracks `presetIndex` and `edits[]` so recalculating refreshes unedited preset baths while preserving user-edited step names/times and flagging legacy saves.
  - **Input safety:** Blocks `start()` if any custom step editor input has `aria-invalid="true"`, and locks agitation settings while a timer is active.
- **Minor Finding:**
  - In `customKey()`, `const methodSpecific = ['kodak_e6_kit', 'unicolor_c41_kit', 'unicolor_e6_kit'].includes(developerKey);` omits `kodak_flexicolor_c41`. Because Flexicolor C-41 now has distinct `manual` (CIS-211) and `rotary` (Z-131 Table 3-4) bath sequences, adding `'kodak_flexicolor_c41'` to `methodSpecific` will keep custom manual and rotary sequences separate.

### 16. `calculator.js` (99.8 KB)
- **Role:** Main UI controller wiring `complete_database.json`, `calculation.js`, `rust-bridge.js`, `steps.js`, and `timer.js`.
- **Strengths:**
  - **XSS hygiene:** Consistently wraps database fields in `escapeHtml()` before `innerHTML` rendering.
  - **Async race protection:** Uses monotonically increasing `this.calculationId` to discard stale async Rust responses if the user changes inputs mid-flight.
  - **Keyboard-accessible film picker:** Full ArrowUp/ArrowDown/Enter/Escape navigation with `event.isComposing` IME protection.
  - **Resilient storage:** Every `localStorage` access is wrapped in `try/catch` with sensible defaults.

---

---

## Batch 5: Tests & Build Configuration

### 17. `package.json` (1.9 KB)
- **Role:** Node/Vite/Tauri scripts and dependency manifest.
- **Strengths:**
  - Extremely lean dependency footprint: only 2 runtime dependencies (`@tauri-apps/api`, `jspdf`) and 2 dev dependencies (`@tauri-apps/cli`, `vite`), minimizing supply-chain and maintenance risk.
  - `prebuild` automatically runs `sync:db` to keep `public/complete_database.json` in sync with root `complete_database.json`.
  - Clean zero-dependency Node test scripts (`test:steps`, `test:calculator`, `test:timer`, `test:exports`).
- **Note:** `research:apply` and `research:color` scripts are still exposed in `package.json`—see the High Priority warning under Batch 1 (`apply-color-research.js` is stale relative to `complete_database.json`).

### 18. `vite.config.js` (1.4 KB)
- **Role:** Vite build configuration tailored for Tauri v2.
- **Strengths:**
  - Fixed port `1420` (`strictPort: true`), ignores `src-tauri/**` in file watcher, injects `__APP_VERSION__` from `package.json` at build time, and disables minification / enables sourcemaps only when `TAURI_DEBUG` is set.

### 19. `scripts/test-exports.js` (3.9 KB), `scripts/test-steps.js`, `scripts/test-timer.js`
- **Role:** Automated Node test suites for export formatting, process step building, and timer behavior.
- **Strengths:**
  - `test-exports.js` thoroughly tests RFC 4180 CSV escaping, UTF-8 BOM, `push_pull: 0` preservation, agitation + bath note concatenation, untimed steps, and WinAnsi PDF sanitization.

---

## Final Audit Summary & Prioritized Action Plan

### Overall Verdict
DarkroomPro's core calculation logic, dual JS/Rust architecture, and primary-source datasheet coverage are **exceptionally strong**. For realistic everyday combinations—**C-41** (standardized chemistry + kit-specific rules), **E-6** (exact first-developer & temperature-shift pull schedules), and the **235 primary-datasheet B&W combinations**—the app produces highly realistic, darkroom-ready timings.

### Prioritized Fixes

| Priority | File(s) | Issue | Recommended Fix |
| --- | --- | --- | --- |
| **High** | `src-tauri/src/models.rs`, `src-tauri/src/database.rs` | `struct Developer` omits `load_rules` and `edition_rules`, silently stripping Tetenal E-6 simultaneous-load/format rules and the Bellini `KITC41/1` edition selector in the native Tauri desktop app. | Add `#[serde(default)] pub load_rules: Option<serde_json::Value>,` and `#[serde(default)] pub edition_rules: Option<serde_json::Value>,` to `Developer`, and assert both in `desktop_preserves_ui_recipe_fields`. |
| **High** | `scripts/apply-color-research.js`, `package.json` | Stale migration script still contains the superseded `tetenal_e6_kit` `39: 1.12` temperature bug and old `37.8°C` Kodak E-6 defaults; running `--apply` would regress `complete_database.json`. | Archive/deprecate `apply-color-research.js` (or update it to match v1.3.0) and remove/guard `research:color` in `package.json`. |
| **Medium** | `complete_database.json` (83 community B&W combos) | D-76 vs. ID-11 timing drift (e.g., Kentmere 400 1+1: `14.0` vs. `16.5 min`), BwXX `±10%` EI-matching gaps, and extreme 40–60 min Rodinal +3 push times without stand-agitation notes. | Reconcile D-76/ID-11 pairs to identical times, review BwXX EI 200/400 rows, and add stand/semi-stand caveats (or withhold) for >30 min Rodinal pushes. |
| **Low** | `timer.js` | `customKey()` omits `'kodak_flexicolor_c41'` from `methodSpecific`, causing custom manual (CIS-211) and rotary (Z-131) Flexicolor sequences to share one storage key. | Add `'kodak_flexicolor_c41'` to `methodSpecific` in `customKey()`. |
| **Low** | `index.html` | `#rolls-developed` has static `max="30"`, whereas Kodak T-Max Developer (1 US gal, J-86) supports up to 48 rolls. | Ensure `calculator.js` updates `rollsInput.max` dynamically from `rule.max_rolls` (or raise the static attribute). |
| **Low** | `rust-bridge.js` | `calculateDevelopmentEnhanced` catches expected Rust domain validation errors and logs them as failures before re-running JS. | Distinguish IPC transport errors from domain validation errors to avoid duplicate work and noisy logs. |
