# DarkroomPro research handoff — primary-source verification and Gemini Deep Research prompt

> **2026-12-24: superseded by [HANDOFF.md](HANDOFF.md).** The P1–P3 report arrived and selected corrections were checked against original sheets and implemented. Resume at P3-Gaps / P4-01 using the checkpoint there. The following material describes the pre-audit working tree.

**Date:** 2026-12-23  
**Repository:** `/Users/pano/Documents/GitHub/DarkroomPro`  
**Branch/version:** `main`, version `1.2.0` (latest committed release is `4765dc7`); working tree is uncommitted — do not reset or discard it.  
**Status:** the redesigned UI and desktop implementation are complete and verified locally; **the domain data is not yet fully verified**. This handoff is for the next accuracy-audit/research phase. It makes no application or database changes.

## 1. What the next person should do first

1. Read this file and the latest status section at the top of [`HANDOFF.md`](HANDOFF.md).
2. **Copy all of [GEMINI-PROMPT.md](GEMINI-PROMPT.md) into Gemini Deep Research.** It includes the inventory and public source leads. For later runs, include the previous checkpoint to resume at the next unfinished table. Do not paste the archived prompt or Appendix A below.
3. Treat Gemini's answer as a research dossier, not as data to apply blindly. Review its sources, verify questionable pages/cells, and then update the database with focused tests. Do not rewrite the app or database in bulk from a research report.
4. If the user supplies Gemini's report and asks for implementation, follow section 7 (post-research implementation checklist) and preserve the existing uncommitted UI/desktop work.

The main unresolved question is not UI polish. It is whether each displayed calculation is supported by the right manufacturer document, for the right film generation, kit edition, processing method, volume, temperature, exposure index and complete bath sequence.

## 2. Current implementation state (software)

- New UI is implemented: single-column layout, one large timer, searchable film picker, collapsible mixing/reference panels, consistent Inter typography, consolidated Red-mode/timer controls, and responsive 800–1200 px layout. Mobile-width smoke tests also showed no horizontal overflow at 390 px.
- Desktop Tauri build was tested on macOS via a temporary isolated-identity dev run. It passed the Rust database/recipe IPC load (41 films, 19 developers), D-76/C-41/E-6 calculations, reuse and one-shot validation, search, Red mode, info panels, saved custom steps, timer lock, manual skip, fullscreen and keep-awake commands, and real JSON/CSV/PDF export files.
- A PDF export bug was fixed in `src-tauri/src/export.rs`: relative text-cursor positioning had put all lines after the title off-page. The fixed report was verified with macOS PDFKit; a regression test checks absolute line placement.
- Browser checks (Chromium against the Vite build): all 403 default combinations passed; 7,182 available settings and 9,594 disabled options were checked against the calculation engine, plus 1,003 reuse boundaries. These are **consistency checks against bundled data**, not independent verification of every manufacturer sheet.
- Current checks: `npm test` passes all four JS suites; `cargo test --locked --manifest-path src-tauri/Cargo.toml --quiet` passes **22** tests; Cargo formatting and `git diff --check` clean; `npm run build` passes with the existing Vite chunk-size warning.
- Local macOS bundles were built at `src-tauri/target/release/bundle/macos/DarkroomPro.app` and `src-tauri/target/release/bundle/dmg/DarkroomPro_1.2.0_aarch64.dmg`. Ad-hoc local signing only; not notarized. Windows/Linux and older WebViews were not tested in the real shell.
- Uncommitted files include `README.md`, `calculation.js`, `calculator.js`, `complete_database.json`, `public/complete_database.json`, `export-format.js`, `index.html`, `scripts/*`, `src-tauri/src/*.rs`, `steps.js`, `styles.css`, `timer.js`, `src-tauri/tauri.conf.json` (pre-existing long-description edit), untracked `workspace.css`, and untracked prior `HANDOFF.md`. This handoff file is new. No commit, push, release or version bump was made.
- Existing UI/engine changes from this pass include: no arbitrary 300 mL tank default; ratio-preserving B&W dilution mix; volume-aware reuse bands; no silent conflicting push/pull reset; per-step agitation fixes; Tetenal E-6 push capacity implemented from the existing manufacturer field; PDF export positioning; reduced `:has()` dependence; calendar/Red-mode contrast and search Escape fixes.
- Recent data changes already in the working tree: manual bath agitation for CineStill CS41, Kodak TI2443 and Tetenal E-6; Tetenal E-6 push capacity; Rust models preserve `push_pull_sheet` and existing UI fields. These still need independent source review and are not a claim that the whole database is verified.

## 3. What is verified in the data — and what is not

The database currently contains **41 films, 19 developers/kits and 403 combinations**. Breakdown:

| Film type | Combinations | Exact schedule attached | Stored-only (needs verification) |
|---|---:|---:|---:|
| Black-and-white | 297 | 202 | **95** |
| Colour negative | 90 | 54 | 36 |
| Slide / E-6 | 16 | 4 | 12 |
| **Total** | **403** | **256** | **147** |

Caveats:

- “Exact” means an exact schedule object is attached; it still needs edition/cell verification. “Stored” means fixed values in the combination record, not necessarily primary-verified.
- Of the **95 B&W stored-only combinations**, 93 cite Massive Dev Chart / community data and 22 carry a Foma developer-analogy caveat. They are displayed as **Community Starting Point** and are locked to 20°C unless supported otherwise.
- All 19 developers have a `shelf_life` record, but not all shelf-life/capacity/safety values were independently re-checked against primary sheets. All 41 films have a price field; prices are time-sensitive estimates, not stable technical data.
- Colour-kit rows include single stored values and kit-level matrices. Some provenance badges are broad: `Manufacturer PDF` is currently applied to exact schedules and stored colour values, even if the supporting item is a web instruction, a different kit edition, or a secondary-hosted copy. Treat the badge as an audit target, not proof.
- Three VISION3 cinema stocks are currently exposed through five C-41 kit rows each (15 cross-process combinations); native ECN-2/ECN-2B/remjet processing is not implemented. “C-41 process” is not equivalent to native ECN-2.

## 4. Known high-priority discrepancies and research questions

These were spot-checked against current database/code and original documents; ask Gemini to verify and correct them, not merely repeat this list:

1. **Unicolor C-41 K-2 rotary Blix times are wrong/missing in the current process steps.** `complete_database.json` currently puts `Blix` at a fixed 6:30 min / 40°C for every rotary-schedule temperature. The scanned Unicolor K-2 Powder C-41 Catalog #10123 Rev 4/07, p. 2 rotary table lists Blix as **8:00 min at 75–90°F**, **7:00 at 95°F**, and **6:30 at 104°F** (the app’s rotary developer temperatures are 23.9, 26.7, 29.4, 32.2, 35 and 40°C). Verify exact temperature boundaries/rounding and extract step-specific Blix times. Current developer times change with temperature, but the downstream Blix step does not.
2. **Kodak Ektachrome E100 Push 1 vs the Kodak E-6 agitation adjustment.** Current data combines Kodak E-4000 (Aug 2018), which gives a starting point of 8:00 in the first developer for EI 200 / Push 1, with a Kodak Z-119-derived `agitation_adjustment` of +15 s for manual/reel agitation. The app currently returns about **8:15 manual** and **8:00 rotary** for E100 Push 1 with the Kodak E-6 kit. Determine the correct applicable manual/rotary time, whether the +15 s applies to E-4000's published push value, and which Kodak kit/edition each instruction belongs to.
3. **Kodak E-6 kit identity is conflated.** The database calls it “Kodak E-6 Kit,” stores 5 L single-use 6-bath process steps, cites TI2443, and uses a Z-119 agitation adjustment and kit-mixing note. Identify every relevant Kodak E-6 kit/edition (single-use TI2443, replenished Z-119/sink-line, etc.), product codes, current/archived status, and separate tables rather than merging them.
4. **Tetenal E-6 Pull 3 and load/use groups.** `push_pull_sheet` contains Pull 2 at 31°C and Pull 3 at 29°C, but the current `temperature_shift_stops` UI path only exposes Pull 2. Verify Pull 3, the temperature behavior of all downstream baths, and the full p. 5 use/loading table for 250/330/500/660/750/1000 mL (current volume rules only cover 500/1000 mL). Also verify push capacities for every volume and film format, not just 500 mL; current code scales the 500 mL cap to 1 L.
5. **Unicolor Rapid E-6 is incomplete.** Current normal manual/rotary matrices exist, but the scanned p. 2 automatic processor table is stored only as `automatic_reference` and is not exposed; `candidate_push_pull` times are stored but not enabled. Re-read the scan carefully, especially the automatic Color Developer value and push/pull applicability to E-6 stocks; do not enable estimates without primary confirmation.
6. **Tetenal Colortec C-41 current edition and method boundaries.** The current manual (#102221 1 L / #102230 2.5 L) is rotary-processing oriented; current UI exposes inversion with a warning. Verify whether inversion is permitted with the published times, whether push + reuse / push at 30°C or 45°C are allowed, and exact 500 mL / 1 L / 2.5 L loading, band and high-ISO capacity rules.
7. **Bellini C-41 edition ambiguity.** Multiple sheets exist for different capacities/editions (e.g. 16×135-24 vs other 135-36/120 versions with different roll bands). Identify the exact `KITC41/1` / Freestyle / current sheet edition, all roll bands, and whether the app should expose an edition selector rather than one set of times.
8. **CineStill CS41 and Bellini E-6 / Kodak E-6 full bath details.** Confirm each bath's times, temperature range, agitation (including standard vs initial-only steps), drain times, reuse effect and optional steps against the exact kit edition. The recent database changes must be independently checked; current data may now have correct wording but still needs source citations.
9. **Flexicolor and Unicolor C-41 full sequences and push scope.** Verify complete bath steps (developer, bleach, washes, fixer, final rinse/stabilizer), one-shot/replenished status, kit capacity, and exactly which film stocks/stops have published push values (e.g. Portra 800 scope).
10. **Native ECN-2 is a scope decision + separate data need.** If native ECN-2/ECN-2B is in scope, obtain official Kodak process tables (Module 7/7A or equivalent), prebath/remjet steps, developer temperature/time, push/pull starting points, wash/fix/stabilizer steps, and clearly separate from C-41 cross-process rows. If not in scope, state that native ECN-2 is unsupported and keep cross-process labels explicit.
11. **B&W secondary coverage and method/provenance.** Find primary normal-time and push/pull/EI/temperature/method values for the **95 stored-only B&W combinations** listed in full in Appendix A (`B&W-secondary` flag), or establish that the manufacturer does not publish them. Do not use a generic temperature multiplier or generic push factor to fill gaps. Distinguish old vs current emulsions (Acros original vs Acros II, Foma generations, Kentmere versions, CineStill BwXX/Double-X identity, discontinued Neopan stocks).
12. **Agitation, short-time and temperature limits.** Verify exact initial/repeat agitation wording and method-specific temperature bounds per film/developer/kit. Current generic defaults, community rows and a few kit-specific values must not be presented as manufacturer instructions. Check short-time (<5 min) warnings and all exclusions (X/NR cells) for each source.
13. **Metadata and shelf life.** Verify film production status, release date, aliases, ISO/EI notes, processes/formats, developer dilutions, stock/working life, bottle-state limits, capacity, minimum concentrate and safety notes. Prices are volatile: report only with date/region/source or mark as not authoritative.

## 5. Missing B&W primary coverage (summary for quick reference)

The current prompt groups combinations by film and developer key. The 95 B&W combinations currently not backed by an exact schedule are:

- `fuji_neopan_400` (10): `kodak_hc110_e`, `ilford_id11_1_1`, `ilford_ddx_1_4`, `ilford_ilfosol_3_1_9`, `ilford_ilfosol_3_1_14`, `ilford_microphen_1_1`, `ilford_perceptol_stock`, `ilford_perceptol_1_1`, `kodak_d76_1_3`, `ilford_id11_1_3`
- `fuji_neopan_1600` (4): `ilford_ddx_1_4`, `ilford_id11_1_1`, `ilford_ilfosol_3_1_9`, `ilford_ilfosol_3_1_14`
- `kodak_tmax_100` (4): `kodak_d76_1_3`, `ilford_id11_stock`, `ilford_id11_1_1`, `ilford_ddx_1_4`
- `kodak_tmax_400` (4): `kodak_d76_1_3`, `ilford_id11_stock`, `ilford_id11_1_1`, `ilford_ddx_1_4`
- `kodak_tri_x_400` (5): `kodak_hc110_a`, `kodak_hc110_e`, `ilford_id11_stock`, `ilford_ddx_1_4`, `ilford_id11_1_1`
- `fuji_acros_100` (12): `ilford_ddx_1_4`, `adox_rodinal_1_50`, `ilford_id11_1_1`, `adox_rodinal_1_25`, `kodak_d76_1_3`, `kodak_hc110_e`, `kodak_xtol_1_1`, `ilford_id11_1_3`, `ilford_ilfosol_3_1_9`, `ilford_ilfosol_3_1_14`, `ilford_microphen_stock`, `ilford_perceptol_1_1`
- `fuji_acros_ii_100` (16): `kodak_hc110_b`, `ilford_ddx_1_4`, `ilford_id11_1_1`, `adox_rodinal_1_25`, `adox_rodinal_1_50`, `kodak_d76_1_3`, `kodak_hc110_e`, `kodak_xtol_stock`, `kodak_xtol_1_1`, `kodak_tmax_developer`, `ilford_id11_1_3`, `ilford_ilfosol_3_1_9`, `ilford_ilfosol_3_1_14`, `ilford_microphen_stock`, `ilford_perceptol_stock`, `ilford_perceptol_1_1`
- `ilford_delta_400` (1): `ilford_id11_1_3`
- `ilford_hp5_plus` (2): `ilford_perceptol_stock`, `ilford_perceptol_1_1`
- `kentmere_100` (6): `kodak_xtol_stock`, `kodak_xtol_1_1`, `kodak_hc110_b`, `adox_rodinal_1_25`, `adox_rodinal_1_50`, `kodak_tmax_developer`
- `kentmere_400` (6): `kodak_xtol_stock`, `kodak_xtol_1_1`, `kodak_hc110_b`, `adox_rodinal_1_25`, `adox_rodinal_1_50`, `kodak_tmax_developer`
- `fomapan_100` (12): `kodak_d76_1_1`, `ilford_id11_1_1`, `kodak_xtol_1_1`, `kodak_hc110_b`, `ilford_ddx_1_4`, `kodak_tmax_developer`, `kodak_d76_1_3`, `kodak_hc110_e`, `ilford_id11_1_3`, `ilford_ilfosol_3_1_9`, `ilford_ilfosol_3_1_14`, `ilford_perceptol_1_1`
- `fomapan_400` (10): `kodak_d76_1_1`, `ilford_id11_1_1`, `kodak_xtol_1_1`, `kodak_hc110_b`, `ilford_ddx_1_4`, `kodak_tmax_developer`, `kodak_d76_1_3`, `kodak_hc110_e`, `ilford_id11_1_3`, `ilford_ilfosol_3_1_9`
- `kodak_tmax_p3200` (3): `ilford_id11_stock`, `ilford_ddx_1_4`, `ilford_microphen_stock`

Even where exact schedules exist, ask for the full manufacturer grid (all EI/push/pull rows and temperatures) and method-specific cells; do not stop at the stored defaults.

## 6. Gemini Deep Research prompt — previous version archived below

**Use [GEMINI-PROMPT.md](GEMINI-PROMPT.md).** The archived A4 inventory has all 403 IDs, but 72 time/temperature pairs disagree with the local manual schedule at the listed temperature. Another 122 rows show alternate temperatures and four show the base before the Kodak E-6 manual adjustment. This comparison used the JS calculator with fresh chemistry, Normal and default methods. Manufacturer verification is still pending.

<!-- BEGIN ARCHIVED PROMPT — DO NOT SEND -->

# Role and mission

You are a senior photochemical technical researcher and darkroom process historian. I need an independent, primary-source audit and gap-filling research dossier for **DarkroomPro**, a film-development calculator and darkroom timer. Do not write application code. Do not assume the current data is correct. Your job is to locate official manufacturer documents, extract the exact data they actually publish, identify conflicts and gaps, and return evidence that another engineer can review and import.

The app currently has 41 films, 19 developers/kits and 403 film/developer combinations. Its UI is finished; the remaining risk is scientific/data accuracy. The complete current inventory is embedded in Appendix A at the end of this prompt. **All local files and repositories are inaccessible to you; do not ask for them or cite local paths. Use the embedded inventory plus public web sources.**

## Non-negotiable evidence rules

1. Prefer primary manufacturer sources: official technical data sheets, instruction manuals, product pages, SDS/regulatory documents, manufacturer archives, and official distributor translations. Record the exact title, publisher, product code/edition, revision/publication date, language, URL, archived URL if needed, and page/table/chart/cell.
2. Secondary sources (retailer instructions, archived scans of unclear origin, Massive Dev Chart, forums, lab notes, videos) may be reported only as secondary evidence. Label them explicitly and never present them as manufacturer-verified. Do not cite another AI answer as a source.
3. Never invent or silently extrapolate values. If a film/developer/method/temperature/EI/format is not published, say **“not published”**, **“not located”**, **“conflicting”**, or **“requires purchase/access”** and explain what was checked. An estimate is allowed only if clearly marked as an estimate, with its derivation, and it must not be offered as a usable automatic manufacturer value.
4. Distinguish editions and product generations. Separate e.g. Kodak single-use TI2443 vs replenished Z-119; Tetenal C-41 1 L/2.5 L editions; Bellini C-41 sheet editions; CineStill, Unicolor and Tetenal kits by product code/volume; Acros original vs Acros II; current vs discontinued emulsions. Do not merge tables merely because names are similar.
5. Preserve exact units and wording. Record times as printed (mm:ss or decimal minutes) and normalized decimal minutes; preserve °C and °F as printed and show conversion; clarify dilution notation (e.g. 1+1 vs 1:1), film format (135-24 vs 135-36 vs 120 vs sheets), rolls vs sheets, tank vs rotary/drum vs automatic processor, inversion vs rotation, pre-rinse vs dry, and one-shot vs replenished/reused.
6. Record excluded/unavailable cells (X, NR, not recommended, dash, blank) separately from numerical values. Note exact table footnotes and whether a value is for only some film stocks or processors.
7. Quote the short exact passage when a table heading, footnote, warning or ambiguity matters. Give page numbers for PDFs and table/row/column labels for HTML/image/scanned sources.
8. If two sources conflict, show both values and sources; do not choose one without evidence. If a source was inaccessible, say so and provide the best citation/where to buy/obtain it.
9. Date-stamp production status and prices. Do not treat old listings or prices as permanent facts. No current-production claim without an official statement.

## Research scope and exact data needed

### A. Source register (all sources used)

Create one row per distinct document/edition. Fields: `source_id`, publisher/manufacturer, exact title, product code/edition/volume, revision/publication date, language, URL, archive URL, primary/secondary status, pages/charts actually used, and notes. Assign stable IDs so every claimed value can cite one.

### B. Film identity and metadata (all 41 films in Appendix A)

For every `film_id`: official manufacturer and current/former brand name; emulsion generation/name and distinguishing notes; 35 mm/120/sheet availability; ISO/nominal speed and printed EI caveats (including special ratings such as P3200 at EI 800–1000, CineStill BwXX daylight vs tungsten, Rodinal EI caveats); official process(es) (B&W / C-41 / E-6 / ECN-2; AHU/remjet notes); current production status with date + source; introduction/discontinuation dates if documented; aliases; primary-source URLs. For descriptive fields (grain, contrast, best uses), provide source-backed qualitative wording only; do not fabricate numeric grain claims.

### C. Developer and kit identity (all 19 developers/kits)

For every `developer_id`: official name/manufacturer/type; product codes and kit volumes/editions; dilutions and stock ratios (key + ratio, including whether figures are concentrate-to-water); mixing instructions; one-shot/replenished/reusable status; working-solution volumes; minimum concentrate or minimum working volume by film format; shelf-life and storage conditions at every documented stage; official safety notes/SDS source. Explicitly separate options that the current database combines.

### D. Recipe time/temperature/EI matrix (all existing combinations plus any missing primary-supported combinations)

For every existing `film_id` + `developer_key` in Appendix A, verify or correct the normal schedule and all published push/pull rows. Return normalized cells with:
`film_id, developer_key, dilution, method, temperature_c, push_pull_stops, exposure_index_ei, time_minutes, time_as_printed, temperature_as_printed, source_id, page/table/row/column/cell, status (confirmed/corrected/conflict/not_published/secondary_only), notes`.
Methods must be distinct where the manufacturer distinguishes them: manual small tank/inversion, rotary tube/drum, deep tank, replenished, automatic processor, roller transport, etc. For B&W especially: extract the full EI × temperature × method grid from Kodak F-4017/F-4016/F-4043/F-4001, Ilford/Kentmere sheets/charts, Fujifilm sheets, Foma, Agfa/Adox, CineStill and any other relevant primary document. Do not invent generic push factors or default rotary reductions. Flag cells that are printed but marked short-time/NR/X or otherwise restricted.

**Priority B&W coverage gap:** the 95 combinations currently flagged `B&W-secondary` in Appendix A have no exact schedule in the app. These are concentrated in Fuji Neopan 400/1600, original Acros and Acros II, Kodak T-Max 100/400/P3200, Tri-X, Ilford HP5/Delta 400, Kentmere 100/400 and Fomapan 100/400 with various developers. For each, either supply a primary manufacturer table/cell (including whether the manufacturer truly omits that combination) or mark unsupported. State which combinations the current manufacturer has stopped publishing because that film or developer was discontinued.

### E. Push/pull, EI and exposure guidance

For each film/kit/developer, tabulate published push/pull/EI values, the exact exposure-index semantics (stops relative to what base EI), whether values are film-specific, stock-specific or kit-generic, and the resulting temperature/time change. Include non-obvious cases such as Tetenal E-6 Pull 2 (time unchanged at 31°C) and Pull 3 (29°C), Kodak E100 Push 1, CineStill push restrictions, Bellini omissions, and any “not recommended” or capacity-limited push cases. Do not extrapolate beyond published rows.

### F. Complete bath sequences and agitation

For every colour kit/process (all 9 colour kits represented by `kodak_flexicolor_c41`, `tetenal_c41_kit`, `unicolor_c41_kit`, `cinestill_c41_kit`, `kodak_e6_kit`, `tetenal_e6_kit`, `unicolor_e6_kit`, `bellini_c41_kit`, `bellini_e6_kit`) and for any B&W full-process guidance:
- Return every required and optional step in order: pre-rinse/pre-heat/pre-wash, developer, stop, wash, bleach, bleach-fix, fixer, reversal, color developer, pre-bleach, final wash, stabilizer/final rinse, dry.
- Include time (and range if printed), temperature and tolerance, method dependence, agitation instruction exactly as printed (initial and subsequent), drain time, room-light/lid notes, one-shot/replenished/reuse effect on each step, and source page/cell.
- Do not turn a note or optional instruction into a mandatory timed step without quoting the source. Do not infer a generic duration for an efficacy instruction such as “agitate for 15 seconds” unless the manual states whether it is counted in the bath time.
- Include the full sequences for **manual, rotary, automatic/replenished** methods wherever a kit publishes them. Explicitly flag differences (e.g. Kodak TI2443 small-tank vs rotary Color Developer; Unicolor C-41 rotary Blix by temperature; CineStill standard Blix/final-rinse agitation).

Also return a general B&W stop/fix/wash/wetting-agent reference only if tied to specific manufacturer instructions for the listed films; distinguish generic starting points from film-specific requirements.

### G. Reuse, volume, capacity and mixing

For each developer/kit: all published working volumes and band sizes; rolls or sheets per band by format; rated vs maximum capacity; one-shot/replenished limits; time/percentage increments per roll/block and by temperature; compound/sequential vs linear rules; high-ISO/high-speed film caps; whether push changes capacity; whether push+reuse is allowed; whether dilution affects capacity; and what to do when previous rolls had mixed exposure types. Include 2.5 L Tetenal and all Bellini/Unicolor/CineStill volumes, not just the app’s default 1 L. Quote exact instruction text for ambiguous “bands”/“use” tables.

### H. Safety, warnings and shelf life

Extract temperature tolerances, short-time warnings (e.g. below 5 min or source-specific thresholds), incompatibility warnings (e.g. rotary/manual, pre-rinse, inversion not authorized, remjet/AHU, ECN-2 vs C-41 cross-processing), chemical handling/ventilation/gloves/SDS, mixed stock/working-solution/opened-concentrate shelf life by bottle fill/headspace/temperature, and storage caveats. State which are manufacturer recommendations vs general best practice.

### I. Known spot-check discrepancies to resolve explicitly

Verify each of these against the relevant originals and report the exact result; my current statements are hypotheses to test, not facts to trust:
1. Unicolor K-2 C-41 rotary Blix by temperature: is it 8:00 at 75–90°F, 7:00 at 95°F, 6:30 at 104°F? Map the exact film temperatures and verify current app behavior (currently fixed at 6:30/40°C).
2. Kodak Ektachrome E100 + Kodak E-6 kit Push 1: E-4000 gives 8:00 at EI 200; does the Z-119 +15 s manual-reel adjustment apply, producing 8:15? Which edition/method is valid?
3. Kodak E-6 identity: TI2443 single-use 6-bath vs Z-119 replenished/sink-line vs any other current kit; give separate full tables.
4. Tetenal E-6 Pull 3 at 29°C, all downstream bath temperatures, and the full 250/330/500/660/750/1000 mL use/load and push-capacity rules.
5. Unicolor Rapid E-6 automatic processor table and candidate push/pull rows (the current data says these are stored but not automatically exposed; verify the scan, especially the automatic Color Developer step).
6. Tetenal C-41 #102221/#102230: rotary-only wording vs inversion, push/reuse/temperature combinations, 500 mL/1 L/2.5 L loading and high-ISO caps.
7. Bellini C-41 edition ambiguity and roll bands; Bellini E-6 6-bath capacity/roll groups.
8. CineStill CS41 full step agitation, volume variants (500 mL/1 L/2 L), reuse/push limits and Blix behavior.
9. Kodak Flexicolor push scope (which film stocks/stops) and full sequence; Unicolor C-41 automatic/rotary/manual push scope and capacity by format.
10. B&W stored-only combinations: primary source or explicit “not published”; no generic temperature/push multipliers.

### J. Conflicts, gaps and acquisition list

Return a prioritized issue register with every conflict, unsupported value, edition ambiguity, or unverified claim you found. For each: affected app IDs/fields, current value, evidence, recommended correction (or “do not use automatically”), impact, and confidence. Then list documents you could not obtain (paywall/dead link/print-only) and exactly what they would resolve.

## Required final response structure

Please return the report in this order (use Markdown tables plus fenced CSV/JSON blocks where useful; keep every claim tied to a `source_id`):

1. **Executive summary**: coverage achieved, counts of confirmed/corrected/conflict/not-found items, top 10 risks, and explicit scope limits.
2. **Source register** table.
3. **Film identity/metadata table** for all 41 films.
4. **Developer/kit identity/resource table** for all 19 developers/kits, including shelf life and capacity.
5. **Recipe verification matrix** for every existing combination in Appendix A; group by film type if large, but do not silently skip rows. Include a second table of proposed new primary-supported rows or removals.
6. **B&W priority coverage** section specifically resolving the 95 `B&W-secondary` combos.
7. **Push/pull & EI table** with published semantics and exclusions.
8. **Full bath sequence tables** by kit/edition/method + **agitation table**.
9. **Reuse/capacity/volume/mixing tables** + **shelf-life/safety table**.
10. **Conflicts/corrections/unresolved register** with source quotes and page/cell references.
11. **Recommended next steps / documents to acquire**, prioritized. If a publisher no longer hosts a document, give archive URL and archive date.

Use these suggested CSV headers for machine-readable sections (add columns if needed, but do not omit source IDs):
- sources: `source_id,publisher,title,edition,codes,date,language,url,archive_url,status,pages_used,notes`
- recipes: `film_id,developer_key,dilution,method,temperature_c,push_pull_stops,exposure_index_ei,time_minutes,time_printed,source_id,page_cell,status,notes`
- baths: `developer_id,kit_edition,method,temperature_c,step_order,step_name,required_or_optional,time_minutes,time_range,step_temperature_c,tolerance_c,agitation,drain_seconds,source_id,page_cell,notes`
- agitation: `scope,method,temperature_range,initial_seconds,repeat_interval_seconds,repeat_duration_seconds,inversions_or_lifts,printed_text,source_id,page_cell`
- reuse: `developer_id,kit_edition,volume_ml,film_format,method,rated_rolls,max_rolls,reuse_rule,high_iso_limit,push_limit,source_id,page_cell,notes`
- shelf_life: `developer_id,product,stage,mix_ratio,container_state,storage_temperature,limit,source_id,page_cell,notes`
- corrections: `app_ids,field,current_value,recommended_value,status,source_id,evidence_quote,confidence,notes`

Do not stop at a narrative summary or a list of source links. Extract the actual data tables, explicitly mark what is absent, and make the result auditable row by row. If the body of the report is too long for one response, continue in clearly labeled parts; do not omit the priority B&W, Unicolor C-41 Blix, Kodak E100/E-6 and Tetenal E-6 items.

## Embedded reference appendix — current app inventory

## Appendix A — Archived inventory; do not use A4 times as defaults

> This snapshot is part of the prompt, not a file you need to open. It records what the app currently contains so you can target the research and identify conflicts. It is not a proposed answer. A “default” time/temperature is the first Normal/manual value for inventory display only; the app stores full additional exact temperature/EI/method cells that are not reproduced in this compact view. Treat every current value as unverified until checked against a source. Source codes such as “MDC/secondary” or “stored-kit” identify current provenance categories, not proof.

### A1. Films (41)
| film_id | film | type | nominal ISO | production status | combinations |
|---|---|---|---:|---|---:|
| fuji_neopan_400 | Fuji Neopan 400 | black_white | 400 | discontinued | 20 |
| fuji_neopan_1600 | Fuji Neopan 1600 | black_white | 1600 | discontinued | 15 |
| kodak_tmax_100 | Kodak T-Max 100 | black_white | 100 | current | 12 |
| kodak_tmax_400 | Kodak T-Max 400 | black_white | 400 | current | 12 |
| kodak_tri_x_400 | Kodak Tri-X 400 | black_white | 400 | current | 13 |
| fuji_acros_100 | Fuji Neopan Acros 100 | black_white | 100 | discontinued | 19 |
| fuji_acros_ii_100 | Fuji Neopan Acros II 100 | black_white | 100 | current | 19 |
| ilford_delta_100 | Ilford Delta 100 | black_white | 100 | current | 18 |
| ilford_delta_400 | Ilford Delta 400 | black_white | 400 | current | 15 |
| ilford_delta_3200 | Ilford Delta 3200 | black_white | 3200 | current | 7 |
| ilford_hp5_plus | Ilford HP5 Plus | black_white | 400 | current | 18 |
| ilford_fp4_plus | Ilford FP4 Plus | black_white | 125 | current | 19 |
| ilford_panf_plus_50 | Ilford Pan F Plus 50 | black_white | 50 | current | 17 |
| kodak_portra_160 | Kodak Portra 160 | color_negative | 160 | current | 5 |
| kodak_portra_400 | Kodak Portra 400 | color_negative | 400 | current | 5 |
| kodak_portra_800 | Kodak Portra 800 | color_negative | 800 | current | 5 |
| kodak_ektar_100 | Kodak Ektar 100 | color_negative | 100 | current | 5 |
| kodak_gold_200 | Kodak Gold 200 | color_negative | 200 | current | 5 |
| kodak_ultramax_400 | Kodak UltraMax 400 | color_negative | 400 | current | 5 |
| fuji_superia_400 | Fuji Superia 400 | color_negative | 400 | discontinued | 5 |
| fuji_c200 | Fuji C200 | color_negative | 200 | current | 5 |
| fuji_pro_400h | Fuji Pro 400H | color_negative | 400 | discontinued | 5 |
| cinestill_50d | CineStill 50D | color_negative | 50 | current | 5 |
| cinestill_800t | CineStill 800T | color_negative | 800 | current | 5 |
| kodak_vision3_50d | Kodak Vision3 50D | color_negative | 50 | current | 5 |
| kodak_vision3_500t | Kodak Vision3 500T | color_negative | 500 | current | 5 |
| kodak_ektachrome_e100 | Kodak Ektachrome E100 | slide | 100 | current | 4 |
| fuji_velvia_50 | Fuji Velvia 50 | slide | 50 | current | 4 |
| fuji_velvia_100 | Fuji Velvia 100 | slide | 100 | current | 4 |
| fuji_provia_100f | Fuji Provia 100F | slide | 100 | current | 4 |
| kentmere_100 | Kentmere Pan 100 | black_white | 100 | current | 18 |
| kentmere_400 | Kentmere Pan 400 | black_white | 400 | current | 16 |
| fomapan_100 | Fomapan 100 | black_white | 100 | current | 19 |
| fomapan_400 | Fomapan 400 Action | black_white | 400 | current | 17 |
| kodak_tmax_p3200 | Kodak T-Max P3200 | black_white | 3200 | current | 10 |
| cinestill_bwxx | CineStill BwXX | black_white | 250 | current | 13 |
| kodak_colorplus_200 | Kodak ColorPlus 200 | color_negative | 200 | current | 5 |
| kodak_pro_image_100 | Kodak Pro Image 100 | color_negative | 100 | current | 5 |
| cinestill_400d | CineStill 400D | color_negative | 400 | current | 5 |
| harman_phoenix_200 | Harman Phoenix 200 | color_negative | 200 | current | 5 |
| kodak_vision3_250d | Kodak Vision3 250D | color_negative | 250 | current | 5 |

### A2. Developers and kits (19)
| developer_id | name | type | film types | dilutions (key=ratio) | current identity/source summary |
|---|---|---|---|---|---|
| kodak_d76 | Kodak D-76 | powder | black_white | stock=1:0; 1_1=1:1; 1_3=1:3 | Kodak Alaris F-4017 temperature tables (small tank), exponential fit |
| kodak_hc110 | Kodak HC-110 | liquid_concentrate | black_white | dilution_a=1:15; dilution_b=1:31; dilution_e=1:47 | Kodak Alaris F-4017 temperature tables (small tank), exponential fit |
| kodak_xtol | Kodak XTOL | powder | black_white | stock=1:0; 1_1=1:1 | Kodak Alaris F-4017 temperature tables (small tank), exponential fit |
| kodak_tmax_developer | Kodak T-Max Developer | liquid_concentrate | black_white | 1_4=1:4 | Kodak Alaris F-4017 temperature tables (small tank), exponential fit |
| ilford_id11 | Ilford ID-11 | powder | black_white | stock=1:0; 1_1=1:1; 1_3=1:3 | Ilford technical information temperature conversion chart |
| ilford_ddx | Ilford DD-X | liquid_concentrate | black_white | stock=1:0; 1_4=1:4 | Ilford technical information temperature conversion chart |
| ilford_ilfosol_3 | Ilford Ilfosol 3 | liquid_concentrate | black_white | 1_9=1:9; 1_14=1:14 | Ilford technical information temperature conversion chart |
| ilford_microphen | Ilford Microphen | powder | black_white | stock=1:0; 1_1=1:1 | Ilford technical information temperature conversion chart |
| ilford_perceptol | Ilford Perceptol | powder | black_white | stock=1:0; 1_1=1:1; 1_3=1:3 | Ilford technical information temperature conversion chart |
| adox_rodinal | Adox Rodinal | liquid_concentrate | black_white | 1_25=1:25; 1_50=1:50; 1_100=1:100 | Standard temperature conversion (no manufacturer chart published) |
| kodak_flexicolor_c41 | Kodak Flexicolor C-41 | powder_kit | color_negative |  | Kodak Flexicolor C-41 (CIS-211 / Z-131) (temperature-critical; no time compensation) |
| tetenal_c41_kit | Tetenal Colortec C-41 Kit | liquid_kit | color_negative |  | G01/G02: Tetenal Colortec C-41 Negative Kit #102221/#102230, English PDF p.5-6 (exact 38/30/45 schedules; push at 38 only) |
| unicolor_c41_kit | Unicolor C-41 Kit | powder_kit | color_negative |  | G03: Unicolor K-2 Powder C-41 Catalog #10123 Rev 4/07, scanned PDF p.2 (methods) and p.1 (push examples) |
| cinestill_c41_kit | CineStill C-41 Powder Kit | powder_kit | color_negative |  | S01: CineStill CS41 Powder Instructions Rev 1/19, PDF p.2: standardized processing, push/pull & variable-temperature chart |
| kodak_e6_kit | Kodak E-6 Kit | powder_kit | slide |  | Kodak TI2443 (Single-Use 5 L 6-bath kit): 38.0±0.3°C First Developer (6:00–7:00). Color Dev is 6:00 small-tank vs 4:00 rotary. |
| tetenal_e6_kit | Tetenal E-6 Kit | liquid_kit | slide |  | Tetenal Colortec E-6 3-Bath #102035/#102036 p.5: 38±0.3°C first-developer times by use; 39°C is only an upper limit for downstream baths, not a first-developer schedule. |
| unicolor_e6_kit | Unicolor E-6 Kit | powder_kit | slide |  | G04: Unicolor Rapid E-6 Color Slide Chemistry instructions (visually verified scan p.1-2) |
| bellini_c41_kit | Bellini C41-RA Kit | liquid_kit | color_negative |  | Bellini C41-RA KITC41/1 technical data sheet (38 ±0.2°C; no published alternative-temperature time table) |
| bellini_e6_kit | Bellini E-6 6-Bath Kit | liquid_kit | slide |  | Bellini Foto KITE6/1 Technical Data Sheet p.1: 38.0±0.3°C First Developer (6:00/7:00 films 1-6; 6:30/7:30 films 7-12). No push/pull table published. |

### A3. Source URLs currently present in the database
| current source description | URL |
|---|---|
| Fujifilm Neopan 400 Professional datasheet (135) p.4: small tank 18–26°C (discontinued film; archived copy) | https://125px.com/docs/film/fuji/Neopan400.pdf |
| Massive Dev Chart (digitaltruth.com) | https://www.digitaltruth.com/devchart.php?Film=Fuji%20Neopan%20400&Developer=&mdc=Search&TempUnits=C&TimeUnits=D |
| Kodak J-109 XTOL (Mar 2008) pp.7, 9: Neopan 1600 (135) 1:1 small tank & rotary tube (20–27°C), EI 400–6400 | https://imaging.kodakalaris.com/sites/prod/files/files/resources/j109.pdf |
| Agfa Rodinal Process Times (Dec 2000, archived copy): 1+50 tank 16 / drum 13 min @ 20°C only (EI 3200 (DIN misprinted 26 on 1+50 col)) | https://125px.com/docs/techpubs/agfa/Rodinal-times.pdf |
| Fujifilm Neopan 1600 Professional (AF3-608E) p.2: small tank 18–26°C (discontinued film) | https://asset.fujifilm.com/www/jp/files/2019-12/a80cda9888a206303c836f7ffd99709b/datasheet_neopan1600superpresto_en_01.pdf |
| Massive Dev Chart (Neopan 1600) | https://www.digitaltruth.com/devchart.php?Film=Fuji%20Neopan%201600&Developer=&mdc=Search&TempUnits=C&TimeUnits=D |
| Kodak F-4016 (T-Max 100) pp.3-6: small-tank & distinct rotary tables at 18/20/21/22/24°C (+1 EI200 normal note per p.1/5) | https://imaging.kodakalaris.com/sites/default/files/wysiwyg/pro/chemistry/f4016.pdf |
| Massive Dev Chart (digitaltruth.com) | https://www.digitaltruth.com/devchart.php?Film=Kodak%20T-Max%20100&Developer=&mdc=Search&TempUnits=C&TimeUnits=D |
| Kodak F-4043 (T-Max 400, Feb 2016) pp.3-6: small-tank & rotary tables at 18/20/21/22/24°C (+1 uses normal time per p.5) | https://imaging.kodakalaris.com/sites/default/files/wysiwyg/pro/chemistry/f4043.pdf |
| Massive Dev Chart (digitaltruth.com) | https://www.digitaltruth.com/devchart.php?Film=Kodak%20T-Max%20400&Developer=&mdc=Search&TempUnits=C&TimeUnits=D |
| Kodak F-4017 (Tri-X 400) pp.4, 6, 7: small-tank & rotary tables at 18/20/21/22/24°C (+1 uses normal time per p.6) | https://imaging.kodakalaris.com/sites/default/files/wysiwyg/pro/chemistry/f4017.pdf |
| Massive Dev Chart (digitaltruth.com) | https://www.digitaltruth.com/devchart.php?Film=Kodak%20Tri-X%20400&Developer=&mdc=Search&TempUnits=C&TimeUnits=D |
| Fujifilm Neopan 100 Acros (original, AF3-095E 2001) p.2: small tank 18–26°C (EI 100; discontinued film) | https://asset.fujifilm.com/www/us/files/2020-04/299395cd078366c7a2956af612ca9fdb/NeopanAcros100.pdf |
| Fujifilm / Massive Dev Chart (Acros II) | https://www.digitaltruth.com/devchart.php?Film=Fuji%20Neopan%20Acros%20100&Developer=&mdc=Search&TempUnits=C&TimeUnits=D |
| Fujifilm Neopan 100 Acros II official datasheet: small-tank table 18-26°C (deep tank +5-10%) | https://www.fujifilm.com/us/en/business/professional-photography/film/neopan-100-acros-ii |
| Fujifilm / Massive Dev Chart (Acros II) | https://www.digitaltruth.com/devchart.php?Film=Fuji%20Neopan%20Acros%20II%20100&Developer=&mdc=Search&TempUnits=C&TimeUnits=D |
| HARMAN Delta 100 Technical Information (Nov 2018) p.3 + Ilford April 2002 temp chart | https://www.ilfordphoto.com/amfile/file/download/file/3/product/681/ |
| HARMAN Delta 400 Technical Information (Nov 2018) p.3 + Ilford April 2002 temp chart | https://www.ilfordphoto.com/amfile/file/download/file/1915/product/685/ |
| Ilford Film Processing Chart (Dec 2018) notes Perceptol only at EI 320 (18 min @ 20°C); EI 400 entry is unverified MDC | https://ilfordphoto.com/wp/wp-content/uploads/2018/11/Film-processing-chart-301118-Final-version.pdf |
| Massive Dev Chart (digitaltruth.com) | https://www.digitaltruth.com/devchart.php?Film=Ilford%20Delta%20400&Developer=&mdc=Search&TempUnits=C&TimeUnits=D |
| HARMAN Delta 3200 Technical Information (Nov 2018) p.3-4 + Ilford April 2002 temp chart | https://www.ilfordphoto.com/amfile/file/download/file/1913/product/683/ |
| HARMAN HP5 Plus Technical Information (Nov 2018) p.3 + Ilford April 2002 temp chart | https://www.ilfordphoto.com/amfile/file/download/file/1903/product/695/ |
| HARMAN FP4 Plus Technical Information (Nov 2018) p.3 + Ilford April 2002 temp chart | https://www.ilfordphoto.com/amfile/file/download/file/1919/product/690/ |
| HARMAN Pan F Plus Technical Information (Nov 2018) p.3 + Ilford April 2002 temp chart (no push above EI 64) | https://www.ilfordphoto.com/amfile/file/download/file/1905/product/699/ |
| Kodak Flexicolor C-41 (CIS-211/Z-131); Normal verified, no published push/pull for this stock | https://125px.com/docs/techpubs/kodak/cis211-2010_08.pdf |
| Tetenal Colortec C-41 Negative Kit #102221/#102230, English PDF p.5-6 (exact 38/30/45 schedules; push at 38 only) | https://www.ag-photolab.co.uk/wp-content/uploads/2021/12/Tetenal-Colortec-C41-kit-Instructions.pdf |
| Unicolor K-2 Powder C-41 Catalog #10123 Rev 4/07, scanned PDF p.2 (methods) and p.1 (push examples) | https://www.freestylephoto.com/static/pdf/product_pdfs/unicolor/unicolor_c-41-powder-1-liter-instructions.pdf |
| CineStill CS41 Powder Instructions Rev 1/19, PDF p.2: standardized processing, push/pull & variable-temperature chart | https://cdn.shopify.com/s/files/1/0339/5113/files/CS41powder_Instructions_Complete.pdf |
| Bellini C41-RA technical data sheet | https://www.freestylephoto.com/static/pdf/product_pdf/bellini/C41_TECH_DATA_SHEET.pdf |
| Kodak Process E-6; Normal only. No Kodak push/pull schedule published for this stock (E-28 is E200). | https://125px.com/docs/techpubs/kodak/z119-9.pdf |
| Tetenal Colortec E-6 3-Bath #102035/#102036 PDF p.5-6 | https://parallaxphotographic.coop/wp-content/uploads/2021/06/Tetenal-Colortec-E6-3-Bath-Instruction-EN.pdf |
| Unicolor Rapid E-6 Color Slide Chemistry instructions (visually verified scan p.1-2) | https://flicfilm.ca/wp-content/uploads/2025/05/Unitcolor-e6-instructions.pdf |
| Bellini Foto KITE6/1 Technical Data Sheet p.1-2 | https://www.freestylephoto.com/static/pdf/product_pdf/bellini/E6_TECH_DATA_SHEET.pdf |
| Tetenal Colortec E-6 3-bath kit instructions | https://www.digitaltruth.com/products/tetenal_tech/Tetenal-Colortec-E6-3-Bath-Kit-2.5L-Instructions.pdf |
| HARMAN Kentmere Pan 100 Technical Information (Jul 2022) p.2 + Ilford temp compensation chart (18–24°C; rotary -15% without pre-rinse) | https://ilfordphoto.com/wp/wp-content/uploads/2022/12/KENTMERE-PAN-100_04_07_22.pdf |
| Massive Dev Chart (digitaltruth.com) | https://www.digitaltruth.com/devchart.php?Film=Kentmere%20Pan%20100&Developer=&mdc=Search&TempUnits=C&TimeUnits=D |
| HARMAN Kentmere Pan 400 Technical Information (Jul 2022) p.2 + Ilford temp compensation chart (18–24°C; rotary -15% without pre-rinse) | https://ilfordphoto.com/wp/wp-content/uploads/2022/12/KENTMERE-PAN-400_04_07_22.pdf |
| Massive Dev Chart (digitaltruth.com) | https://www.digitaltruth.com/devchart.php?Film=Kentmere%20Pan%20400&Developer=&mdc=Search&TempUnits=C&TimeUnits=D |
| Foma Fomapan 100 Classic official technical datasheet: spiral tank 20°C & 30°C only (midpoint of printed range; no intermediate temps) | https://www.foma.cz/en/fomapan-100 |
| Foma / Massive Dev Chart (FOMA 09/16 analogy note: Fomadon P≈D-76/ID-11, Excel≈XTOL, R09≈Rodinal (unverified for third-party formulas)) | https://www.digitaltruth.com/devchart.php?Film=Fomapan%20100&Developer=&mdc=Search&TempUnits=C&TimeUnits=D |
| Compard R09 One Shot datasheet (© 2023) p.1: 1+25 5.5 min @ 20°C only (Rodinal-type p-aminophenol formula). Fotoimpex & r/Darkroom commonly recommend rating EI 250–320 in Rodinal for shadow detail. | https://www.compard.eu/data/R09ONESHOT.pdf |
| Foma Fomapan 400 Action official technical datasheet: spiral tank 20°C & 30°C only (midpoint of printed range; no intermediate temps) | https://www.foma.cz/en/fomapan-400 |
| Foma / Massive Dev Chart (FOMA 09/16 analogy note: Fomadon P≈D-76/ID-11, Excel≈XTOL, R09≈Rodinal (unverified for third-party formulas)) | https://www.digitaltruth.com/devchart.php?Film=Fomapan%20400%20Action&Developer=&mdc=Search&TempUnits=C&TimeUnits=D |
| Kodak F-4001 (T-Max P3200) pp.4, 6: small-tank & rotary tables 20-29°C; stops relative to EI 3200 (nominal ISO speed is EI 800-1000). D-76 and HC-110 B stop at EI 6400 (+1). | https://imaging.kodakalaris.com/sites/default/files/wysiwyg/pro/chemistry/f4001.pdf |
| Massive Dev Chart (digitaltruth.com) | https://www.digitaltruth.com/devchart.php?Film=Kodak%20T-Max%20P3200&Developer=&mdc=Search&TempUnits=C&TimeUnits=D |
| CineStill BwXX Development Times PDF (May 2021) — Eastman Double-X 5222; single-temp starting point — FIXED from 20°C to published 72°F / 22°C (ISO 250) | https://freestylephoto.com/static/pdf/product_pdf/cinestill/BwXX_Processing_Times.pdf |

### A4. Existing combinations (403)
Source basis: exact = an exact schedule object is attached; stored = single stored value(s). Flags: B&W-secondary = not backed by a primary exact schedule in the current data; EI-caveat = the displayed rating differs from nominal ISO; Pull2-temp = special pull-2 temperature row; ECN2-not-native = currently exposed through non-native C-41 rows.
| film_id | current developer/combo key | dilution | default min | default °C | basis | source code | flags |
|---|---|---|---:|---:|---|---|---|
| fuji_neopan_400 | kodak_d76_stock | stock | 9.25 | 20 | exact | FUJI-NEOPAN-400 |  |
| fuji_neopan_400 | kodak_d76_1_1 | 1:1 | 10.75 | 20 | exact | FUJI-NEOPAN-400 |  |
| fuji_neopan_400 | kodak_hc110_b | 1:31 | 6 | 20 | exact | FUJI-NEOPAN-400 |  |
| fuji_neopan_400 | kodak_hc110_e | 1:47 | 8 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_neopan_400 | kodak_xtol_stock | stock | 10 | 20 | exact | KODAK-J109 |  |
| fuji_neopan_400 | kodak_xtol_1_1 | 1:1 | 9.75 | 20 | exact | KODAK-J109 |  |
| fuji_neopan_400 | ilford_id11_stock | stock | 8 | 20 | exact | FUJI-NEOPAN-400 |  |
| fuji_neopan_400 | ilford_id11_1_1 | 1:1 | 9.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_neopan_400 | ilford_ddx_1_4 | 1:4 | 7 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_neopan_400 | ilford_ilfosol_3_1_9 | 1:9 | 6.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_neopan_400 | ilford_ilfosol_3_1_14 | 1:14 | 9.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_neopan_400 | ilford_microphen_stock | stock | 5 | 20 | exact | FUJI-NEOPAN-400 |  |
| fuji_neopan_400 | ilford_microphen_1_1 | 1:1 | 7 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_neopan_400 | ilford_perceptol_stock | stock | 10 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_neopan_400 | ilford_perceptol_1_1 | 1:1 | 14 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_neopan_400 | adox_rodinal_1_25 | 1:25 | 6 | 20 | exact | AGFA-RODINAL-2000 | EI-caveat |
| fuji_neopan_400 | adox_rodinal_1_50 | 1:50 | 11 | 20 | exact | AGFA-RODINAL-2000 | EI-caveat |
| fuji_neopan_400 | kodak_d76_1_3 | 1:3 | 15 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_neopan_400 | ilford_id11_1_3 | 1:3 | 15 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_neopan_400 | kodak_tmax_developer | 1:4 | 7 | 20 | exact | FUJI-NEOPAN-400 |  |
| fuji_neopan_1600 | kodak_d76_stock | stock | 9 | 20 | exact | FUJI-NEOPAN-1600 |  |
| fuji_neopan_1600 | kodak_hc110_b | 1:31 | 8.25 | 20 | exact | FUJI-NEOPAN-1600 |  |
| fuji_neopan_1600 | kodak_xtol_stock | stock | 6.5 | 20 | exact | KODAK-J109 |  |
| fuji_neopan_1600 | ilford_ddx_1_4 | 1:4 | 5 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_neopan_1600 | ilford_microphen_stock | stock | 4 | 20 | exact | FUJI-NEOPAN-1600 |  |
| fuji_neopan_1600 | kodak_d76_1_1 | 1:1 | 11 | 20 | exact | FUJI-NEOPAN-1600 |  |
| fuji_neopan_1600 | kodak_xtol_1_1 | 1:1 | 7.5 | 20 | exact | KODAK-J109 |  |
| fuji_neopan_1600 | ilford_id11_stock | stock | 8 | 20 | exact | FUJI-NEOPAN-1600 |  |
| fuji_neopan_1600 | ilford_id11_1_1 | 1:1 | 9 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_neopan_1600 | adox_rodinal_1_25 | 1:25 | 5 | 20 | exact | AGFA-RODINAL-2000 | EI-caveat |
| fuji_neopan_1600 | adox_rodinal_1_50 | 1:50 | 8 | 20 | exact | AGFA-RODINAL-2000 | EI-caveat |
| fuji_neopan_1600 | kodak_d76_1_3 | 1:3 | 17 | 20 | exact | FUJI-NEOPAN-1600 |  |
| fuji_neopan_1600 | kodak_tmax_developer | 1:4 | 5.5 | 20 | exact | FUJI-NEOPAN-1600 |  |
| fuji_neopan_1600 | ilford_ilfosol_3_1_9 | 1:9 | 7.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_neopan_1600 | ilford_ilfosol_3_1_14 | 1:14 | 10 | 20 | stored | MDC/secondary | B&W-secondary |
| kodak_tmax_100 | kodak_d76_stock | stock | 7.5 | 20 | exact | F-4016 |  |
| kodak_tmax_100 | kodak_d76_1_1 | 1:1 | 11 | 20 | exact | F-4016 |  |
| kodak_tmax_100 | kodak_tmax_developer | 1:4 | 7.5 | 20 | exact | F-4016 |  |
| kodak_tmax_100 | kodak_hc110_b | 1:31 | 6.5 | 20 | exact | F-4016 |  |
| kodak_tmax_100 | kodak_xtol_stock | stock | 8.5 | 20 | exact | F-4016 |  |
| kodak_tmax_100 | kodak_d76_1_3 | 1:3 | 17 | 20 | stored | MDC/secondary | B&W-secondary |
| kodak_tmax_100 | kodak_xtol_1_1 | 1:1 | 11.5 | 20 | exact | F-4016 |  |
| kodak_tmax_100 | ilford_id11_stock | stock | 6.5 | 20 | stored | MDC/secondary | B&W-secondary |
| kodak_tmax_100 | ilford_id11_1_1 | 1:1 | 9.5 | 20 | stored | MDC/secondary | B&W-secondary |
| kodak_tmax_100 | adox_rodinal_1_25 | 1:25 | 5.5 | 20 | exact | AGFA-RODINAL-2000 | EI-caveat |
| kodak_tmax_100 | adox_rodinal_1_50 | 1:50 | 12 | 20 | exact | AGFA-RODINAL-2000 | EI-caveat |
| kodak_tmax_100 | ilford_ddx_1_4 | 1:4 | 7 | 20 | stored | MDC/secondary | B&W-secondary |
| kodak_tmax_400 | kodak_d76_stock | stock | 8.25 | 20 | exact | F-4043 |  |
| kodak_tmax_400 | kodak_tmax_developer | 1:4 | 6.75 | 20 | exact | F-4043 |  |
| kodak_tmax_400 | kodak_hc110_b | 1:31 | 6.25 | 20 | exact | F-4043 |  |
| kodak_tmax_400 | kodak_xtol_stock | stock | 7.25 | 20 | exact | F-4043 |  |
| kodak_tmax_400 | kodak_d76_1_1 | 1:1 | 11.25 | 20 | exact | F-4043 |  |
| kodak_tmax_400 | kodak_d76_1_3 | 1:3 | 15 | 20 | stored | MDC/secondary | B&W-secondary |
| kodak_tmax_400 | kodak_xtol_1_1 | 1:1 | 10.75 | 20 | exact | F-4043 |  |
| kodak_tmax_400 | ilford_id11_stock | stock | 7.5 | 20 | stored | MDC/secondary | B&W-secondary |
| kodak_tmax_400 | ilford_id11_1_1 | 1:1 | 10.25 | 20 | stored | MDC/secondary | B&W-secondary |
| kodak_tmax_400 | adox_rodinal_1_25 | 1:25 | 5 | 20 | exact | AGFA-RODINAL-2000 | EI-caveat |
| kodak_tmax_400 | adox_rodinal_1_50 | 1:50 | 10 | 20 | exact | AGFA-RODINAL-2000 | EI-caveat |
| kodak_tmax_400 | ilford_ddx_1_4 | 1:4 | 8 | 20 | stored | MDC/secondary | B&W-secondary |
| kodak_tri_x_400 | kodak_d76_stock | stock | 8 | 20 | exact | F-4017 |  |
| kodak_tri_x_400 | kodak_d76_1_1 | 1:1 | 10.75 | 20 | exact | F-4017 |  |
| kodak_tri_x_400 | kodak_hc110_a | 1:15 | 3.75 | 20 | stored | MDC/secondary | B&W-secondary |
| kodak_tri_x_400 | kodak_hc110_b | 1:31 | 4.5 | 20 | exact | F-4017 |  |
| kodak_tri_x_400 | kodak_hc110_e | 1:47 | 7.25 | 20 | stored | MDC/secondary | B&W-secondary |
| kodak_tri_x_400 | kodak_xtol_stock | stock | 8 | 20 | exact | F-4017 |  |
| kodak_tri_x_400 | kodak_xtol_1_1 | 1:1 | 10 | 20 | exact | F-4017 |  |
| kodak_tri_x_400 | ilford_id11_stock | stock | 7.5 | 20 | stored | MDC/secondary | B&W-secondary |
| kodak_tri_x_400 | ilford_ddx_1_4 | 1:4 | 8 | 20 | stored | MDC/secondary | B&W-secondary |
| kodak_tri_x_400 | adox_rodinal_1_25 | 1:25 | 7 | 20 | exact | AGFA-RODINAL-2000 | EI-caveat |
| kodak_tri_x_400 | adox_rodinal_1_50 | 1:50 | 12 | 20 | exact | AGFA-RODINAL-2000 |  |
| kodak_tri_x_400 | ilford_id11_1_1 | 1:1 | 10.25 | 20 | stored | MDC/secondary | B&W-secondary |
| kodak_tri_x_400 | kodak_tmax_developer | 1:4 | 6.75 | 20 | exact | F-4017 |  |
| fuji_acros_100 | kodak_d76_stock | stock | 8.5 | 20 | exact | FUJI-ACROS-AF3-095E |  |
| fuji_acros_100 | kodak_hc110_b | 1:31 | 5.5 | 20 | exact | FUJI-ACROS-AF3-095E | EI-caveat |
| fuji_acros_100 | ilford_ddx_1_4 | 1:4 | 9 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_acros_100 | adox_rodinal_1_50 | 1:50 | 13.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_acros_100 | kodak_d76_1_1 | 1:1 | 13 | 20 | exact | FUJI-ACROS-AF3-095E |  |
| fuji_acros_100 | ilford_id11_stock | stock | 8 | 20 | exact | FUJI-ACROS-AF3-095E |  |
| fuji_acros_100 | ilford_id11_1_1 | 1:1 | 10 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_acros_100 | adox_rodinal_1_25 | 1:25 | 6.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_acros_100 | kodak_d76_1_3 | 1:3 | 14.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_acros_100 | kodak_hc110_e | 1:47 | 7 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_acros_100 | kodak_xtol_stock | stock | 9.5 | 20 | exact | FUJI-ACROS-AF3-095E |  |
| fuji_acros_100 | kodak_xtol_1_1 | 1:1 | 9.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_acros_100 | kodak_tmax_developer | 1:4 | 6.5 | 20 | exact | FUJI-ACROS-AF3-095E |  |
| fuji_acros_100 | ilford_id11_1_3 | 1:3 | 14.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_acros_100 | ilford_ilfosol_3_1_9 | 1:9 | 5 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_acros_100 | ilford_ilfosol_3_1_14 | 1:14 | 9.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_acros_100 | ilford_microphen_stock | stock | 8 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_acros_100 | ilford_perceptol_stock | stock | 15.5 | 20 | exact | FUJI-ACROS-AF3-095E |  |
| fuji_acros_100 | ilford_perceptol_1_1 | 1:1 | 14.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_acros_ii_100 | kodak_d76_stock | stock | 8.5 | 20 | exact | FUJI-ACROS-II |  |
| fuji_acros_ii_100 | kodak_hc110_b | 1:31 | 5.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_acros_ii_100 | ilford_ddx_1_4 | 1:4 | 9 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_acros_ii_100 | kodak_d76_1_1 | 1:1 | 13 | 20 | exact | FUJI-ACROS-II |  |
| fuji_acros_ii_100 | ilford_id11_stock | stock | 8 | 20 | exact | FUJI-ACROS-II |  |
| fuji_acros_ii_100 | ilford_id11_1_1 | 1:1 | 10 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_acros_ii_100 | adox_rodinal_1_25 | 1:25 | 6.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_acros_ii_100 | adox_rodinal_1_50 | 1:50 | 13.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_acros_ii_100 | kodak_d76_1_3 | 1:3 | 14.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_acros_ii_100 | kodak_hc110_e | 1:47 | 7 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_acros_ii_100 | kodak_xtol_stock | stock | 8 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_acros_ii_100 | kodak_xtol_1_1 | 1:1 | 9.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_acros_ii_100 | kodak_tmax_developer | 1:4 | 5.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_acros_ii_100 | ilford_id11_1_3 | 1:3 | 14.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_acros_ii_100 | ilford_ilfosol_3_1_9 | 1:9 | 5 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_acros_ii_100 | ilford_ilfosol_3_1_14 | 1:14 | 9.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_acros_ii_100 | ilford_microphen_stock | stock | 8 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_acros_ii_100 | ilford_perceptol_stock | stock | 12.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fuji_acros_ii_100 | ilford_perceptol_1_1 | 1:1 | 14.5 | 20 | stored | MDC/secondary | B&W-secondary |
| ilford_delta_100 | ilford_id11_stock | stock | 10.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_100 | ilford_ddx_1_4 | 1:4 | 13 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_100 | kodak_d76_stock | stock | 11 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_100 | kodak_hc110_b | 1:31 | 7.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_100 | kodak_d76_1_1 | 1:1 | 14.75 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_100 | kodak_d76_1_3 | 1:3 | 27 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_100 | ilford_id11_1_1 | 1:1 | 13.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_100 | ilford_id11_1_3 | 1:3 | 24.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_100 | ilford_microphen_stock | stock | 8 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_100 | ilford_microphen_1_1 | 1:1 | 12.25 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_100 | ilford_perceptol_stock | stock | 18.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_100 | ilford_perceptol_1_1 | 1:1 | 21 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_100 | ilford_ilfosol_3_1_9 | 1:9 | 6.25 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_100 | ilford_ilfosol_3_1_14 | 1:14 | 9.25 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_100 | kodak_tmax_developer | 1:4 | 8.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_100 | kodak_xtol_stock | stock | 9.25 | 20 | exact | ILFORD-2018+2002 |  |
| ilford_delta_100 | adox_rodinal_1_25 | 1:25 | 11 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_100 | adox_rodinal_1_50 | 1:50 | 17.25 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_400 | ilford_id11_stock | stock | 11.75 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_400 | ilford_ddx_1_4 | 1:4 | 9.75 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_400 | kodak_d76_stock | stock | 11.75 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_400 | kodak_d76_1_1 | 1:1 | 17.25 | 20 | exact | ILFORD-CHART-2018+2002 |  |
| ilford_delta_400 | kodak_xtol_stock | stock | 9.25 | 20 | exact | ILFORD-CHART-2018+2002 |  |
| ilford_delta_400 | ilford_id11_1_1 | 1:1 | 17.25 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_400 | ilford_id11_1_3 | 1:3 | 20 | 20 | stored | MDC/secondary | B&W-secondary |
| ilford_delta_400 | ilford_microphen_stock | stock | 8 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_400 | ilford_ilfosol_3_1_9 | 1:9 | 8.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_400 | ilford_ilfosol_3_1_14 | 1:14 | 14.75 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_400 | kodak_hc110_b | 1:31 | 9.25 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_400 | kodak_tmax_developer | 1:4 | 8 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_400 | adox_rodinal_1_25 | 1:25 | 11 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_400 | adox_rodinal_1_50 | 1:50 | 24.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_400 | ilford_microphen_1_1 | 1:1 | 14.25 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_3200 | ilford_id11_stock | stock | 13 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_3200 | ilford_ddx_1_4 | 1:4 | 11.75 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_3200 | ilford_microphen_stock | stock | 11 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_3200 | ilford_perceptol_stock | stock | 22.25 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_3200 | ilford_ilfosol_3_1_9 | 1:9 | 13.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_3200 | ilford_ilfosol_3_1_14 | 1:14 | 21 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_delta_3200 | adox_rodinal_1_25 | 1:25 | 13.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_hp5_plus | ilford_id11_stock | stock | 9.25 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_hp5_plus | ilford_id11_1_1 | 1:1 | 16 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_hp5_plus | ilford_ddx_1_4 | 1:4 | 11 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_hp5_plus | ilford_microphen_stock | stock | 8 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_hp5_plus | kodak_d76_stock | stock | 9.25 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_hp5_plus | kodak_hc110_b | 1:31 | 6.25 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_hp5_plus | adox_rodinal_1_50 | 1:50 | 13.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_hp5_plus | kodak_d76_1_1 | 1:1 | 13.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_hp5_plus | kodak_d76_1_3 | 1:3 | 27 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_hp5_plus | ilford_id11_1_3 | 1:3 | 24.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_hp5_plus | ilford_microphen_1_1 | 1:1 | 14.75 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_hp5_plus | ilford_perceptol_stock | stock | 11 | 20 | stored | MDC/secondary | B&W-secondary |
| ilford_hp5_plus | ilford_perceptol_1_1 | 1:1 | 15 | 20 | stored | MDC/secondary | B&W-secondary |
| ilford_hp5_plus | ilford_ilfosol_3_1_9 | 1:9 | 8 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_hp5_plus | ilford_ilfosol_3_1_14 | 1:14 | 13.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_hp5_plus | kodak_hc110_a | 1:15 | 3 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_hp5_plus | kodak_tmax_developer | 1:4 | 8 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_hp5_plus | adox_rodinal_1_25 | 1:25 | 7.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_fp4_plus | ilford_id11_stock | stock | 10.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_fp4_plus | ilford_ddx_1_4 | 1:4 | 12.25 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_fp4_plus | kodak_d76_stock | stock | 9.75 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_fp4_plus | kodak_d76_1_1 | 1:1 | 13.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_fp4_plus | kodak_d76_1_3 | 1:3 | 19.75 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_fp4_plus | ilford_id11_1_1 | 1:1 | 13.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_fp4_plus | ilford_id11_1_3 | 1:3 | 24.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_fp4_plus | ilford_microphen_stock | stock | 9.75 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_fp4_plus | ilford_microphen_1_1 | 1:1 | 12.25 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_fp4_plus | ilford_perceptol_stock | stock | 14.75 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_fp4_plus | ilford_perceptol_1_1 | 1:1 | 18.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_fp4_plus | ilford_ilfosol_3_1_9 | 1:9 | 5.25 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_fp4_plus | ilford_ilfosol_3_1_14 | 1:14 | 9.25 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_fp4_plus | kodak_hc110_a | 1:15 | 5.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_fp4_plus | kodak_hc110_b | 1:31 | 11 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_fp4_plus | kodak_tmax_developer | 1:4 | 9.75 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_fp4_plus | kodak_xtol_stock | stock | 10.5 | 20 | exact | ILFORD-2018+2002 |  |
| ilford_fp4_plus | adox_rodinal_1_25 | 1:25 | 11 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_fp4_plus | adox_rodinal_1_50 | 1:50 | 18.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_panf_plus_50 | ilford_id11_stock | stock | 8 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_panf_plus_50 | ilford_perceptol_stock | stock | 17.25 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_panf_plus_50 | kodak_d76_stock | stock | 8 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_panf_plus_50 | kodak_d76_1_1 | 1:1 | 10.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_panf_plus_50 | kodak_d76_1_3 | 1:3 | 18.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_panf_plus_50 | ilford_id11_1_1 | 1:1 | 10.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_panf_plus_50 | ilford_id11_1_3 | 1:3 | 18.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_panf_plus_50 | ilford_ddx_1_4 | 1:4 | 9.75 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_panf_plus_50 | ilford_microphen_stock | stock | 5.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_panf_plus_50 | ilford_microphen_1_1 | 1:1 | 7.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_panf_plus_50 | ilford_perceptol_1_1 | 1:1 | 18.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_panf_plus_50 | ilford_ilfosol_3_1_14 | 1:14 | 5.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_panf_plus_50 | kodak_hc110_b | 1:31 | 5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_panf_plus_50 | kodak_tmax_developer | 1:4 | 5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_panf_plus_50 | kodak_xtol_stock | stock | 8.25 | 20 | exact | ILFORD-2018+2002 |  |
| ilford_panf_plus_50 | adox_rodinal_1_25 | 1:25 | 7.5 | 18 | exact | ILFORD-2018+2002 |  |
| ilford_panf_plus_50 | adox_rodinal_1_50 | 1:50 | 13.5 | 18 | exact | ILFORD-2018+2002 |  |
| kodak_portra_160 | kodak_flexicolor_c41 |  | 3.25 | 37.8 | stored | stored-kit |  |
| kodak_portra_160 | tetenal_c41_kit |  | 8 | 30 | exact | G01/G02 |  |
| kodak_portra_160 | unicolor_c41_kit |  | 3.5 | 38.9 | exact | G03 |  |
| kodak_portra_160 | cinestill_c41_kit |  | 50 | 22 | exact | S01 |  |
| kodak_portra_160 | bellini_c41_kit |  | 3.25 | 38 | stored | stored-kit |  |
| kodak_portra_400 | kodak_flexicolor_c41 |  | 3.25 | 37.8 | stored | stored-kit |  |
| kodak_portra_400 | tetenal_c41_kit |  | 8 | 30 | exact | G01/G02 |  |
| kodak_portra_400 | unicolor_c41_kit |  | 3.5 | 38.9 | exact | G03 |  |
| kodak_portra_400 | cinestill_c41_kit |  | 50 | 22 | exact | S01 |  |
| kodak_portra_400 | bellini_c41_kit |  | 3.25 | 38 | stored | stored-kit |  |
| kodak_portra_800 | kodak_flexicolor_c41 |  | 3.25 | 37.8 | stored | stored-kit |  |
| kodak_portra_800 | tetenal_c41_kit |  | 8 | 30 | exact | G01/G02 |  |
| kodak_portra_800 | unicolor_c41_kit |  | 3.5 | 38.9 | exact | G03 |  |
| kodak_portra_800 | cinestill_c41_kit |  | 50 | 22 | exact | S01 |  |
| kodak_portra_800 | bellini_c41_kit |  | 3.25 | 38 | stored | stored-kit |  |
| kodak_ektar_100 | kodak_flexicolor_c41 |  | 3.25 | 37.8 | stored | stored-kit |  |
| kodak_ektar_100 | tetenal_c41_kit |  | 8 | 30 | exact | G01/G02 |  |
| kodak_ektar_100 | unicolor_c41_kit |  | 3.5 | 38.9 | exact | G03 |  |
| kodak_ektar_100 | cinestill_c41_kit |  | 50 | 22 | exact | S01 |  |
| kodak_ektar_100 | bellini_c41_kit |  | 3.25 | 38 | stored | stored-kit |  |
| kodak_gold_200 | kodak_flexicolor_c41 |  | 3.25 | 37.8 | stored | stored-kit |  |
| kodak_gold_200 | tetenal_c41_kit |  | 8 | 30 | exact | G01/G02 |  |
| kodak_gold_200 | unicolor_c41_kit |  | 3.5 | 38.9 | exact | G03 |  |
| kodak_gold_200 | cinestill_c41_kit |  | 50 | 22 | exact | S01 |  |
| kodak_gold_200 | bellini_c41_kit |  | 3.25 | 38 | stored | stored-kit |  |
| kodak_ultramax_400 | kodak_flexicolor_c41 |  | 3.25 | 37.8 | stored | stored-kit |  |
| kodak_ultramax_400 | tetenal_c41_kit |  | 8 | 30 | exact | G01/G02 |  |
| kodak_ultramax_400 | unicolor_c41_kit |  | 3.5 | 38.9 | exact | G03 |  |
| kodak_ultramax_400 | cinestill_c41_kit |  | 50 | 22 | exact | S01 |  |
| kodak_ultramax_400 | bellini_c41_kit |  | 3.25 | 38 | stored | stored-kit |  |
| fuji_superia_400 | kodak_flexicolor_c41 |  | 3.25 | 37.8 | stored | stored-kit |  |
| fuji_superia_400 | tetenal_c41_kit |  | 8 | 30 | exact | G01/G02 |  |
| fuji_superia_400 | unicolor_c41_kit |  | 3.5 | 38.9 | exact | G03 |  |
| fuji_superia_400 | cinestill_c41_kit |  | 50 | 22 | exact | S01 |  |
| fuji_superia_400 | bellini_c41_kit |  | 3.25 | 38 | stored | stored-kit |  |
| fuji_c200 | kodak_flexicolor_c41 |  | 3.25 | 37.8 | stored | stored-kit |  |
| fuji_c200 | tetenal_c41_kit |  | 8 | 30 | exact | G01/G02 |  |
| fuji_c200 | unicolor_c41_kit |  | 3.5 | 38.9 | exact | G03 |  |
| fuji_c200 | cinestill_c41_kit |  | 50 | 22 | exact | S01 |  |
| fuji_c200 | bellini_c41_kit |  | 3.25 | 38 | stored | stored-kit |  |
| fuji_pro_400h | kodak_flexicolor_c41 |  | 3.25 | 37.8 | stored | stored-kit |  |
| fuji_pro_400h | tetenal_c41_kit |  | 8 | 30 | exact | G01/G02 |  |
| fuji_pro_400h | unicolor_c41_kit |  | 3.5 | 38.9 | exact | G03 |  |
| fuji_pro_400h | cinestill_c41_kit |  | 50 | 22 | exact | S01 |  |
| fuji_pro_400h | bellini_c41_kit |  | 3.25 | 38 | stored | stored-kit |  |
| cinestill_50d | kodak_flexicolor_c41 |  | 3.25 | 37.8 | stored | stored-kit |  |
| cinestill_50d | tetenal_c41_kit |  | 8 | 30 | exact | G01/G02 |  |
| cinestill_50d | unicolor_c41_kit |  | 3.5 | 38.9 | exact | G03 |  |
| cinestill_50d | cinestill_c41_kit |  | 50 | 22 | exact | S01 |  |
| cinestill_50d | bellini_c41_kit |  | 3.25 | 38 | stored | stored-kit |  |
| cinestill_800t | kodak_flexicolor_c41 |  | 3.25 | 37.8 | stored | stored-kit |  |
| cinestill_800t | tetenal_c41_kit |  | 8 | 30 | exact | G01/G02 |  |
| cinestill_800t | unicolor_c41_kit |  | 3.5 | 38.9 | exact | G03 |  |
| cinestill_800t | cinestill_c41_kit |  | 50 | 22 | exact | S01 |  |
| cinestill_800t | bellini_c41_kit |  | 3.25 | 38 | stored | stored-kit |  |
| kodak_vision3_50d | kodak_flexicolor_c41 |  | 3.25 | 37.8 | stored | stored-kit | ECN2-not-native |
| kodak_vision3_50d | tetenal_c41_kit |  | 8 | 30 | exact | G01/G02 | ECN2-not-native |
| kodak_vision3_50d | unicolor_c41_kit |  | 3.5 | 38.9 | exact | G03 | ECN2-not-native |
| kodak_vision3_50d | cinestill_c41_kit |  | 50 | 22 | exact | S01 | ECN2-not-native |
| kodak_vision3_50d | bellini_c41_kit |  | 3.25 | 38 | stored | stored-kit | ECN2-not-native |
| kodak_vision3_500t | kodak_flexicolor_c41 |  | 3.25 | 37.8 | stored | stored-kit | ECN2-not-native |
| kodak_vision3_500t | tetenal_c41_kit |  | 8 | 30 | exact | G01/G02 | ECN2-not-native |
| kodak_vision3_500t | unicolor_c41_kit |  | 3.5 | 38.9 | exact | G03 | ECN2-not-native |
| kodak_vision3_500t | cinestill_c41_kit |  | 50 | 22 | exact | S01 | ECN2-not-native |
| kodak_vision3_500t | bellini_c41_kit |  | 3.25 | 38 | stored | stored-kit | ECN2-not-native |
| kodak_ektachrome_e100 | kodak_e6_kit |  | 6 | 37.8 | stored | stored-kit |  |
| kodak_ektachrome_e100 | tetenal_e6_kit |  | 6.25 | 38 | stored | stored-kit | Pull2-temp |
| kodak_ektachrome_e100 | unicolor_e6_kit |  | 26 | 37.8 | exact | G04 |  |
| kodak_ektachrome_e100 | bellini_e6_kit |  | 6 | 38 | stored | stored-kit |  |
| fuji_velvia_50 | kodak_e6_kit |  | 6 | 37.8 | stored | stored-kit |  |
| fuji_velvia_50 | tetenal_e6_kit |  | 6.25 | 38 | stored | stored-kit | Pull2-temp |
| fuji_velvia_50 | unicolor_e6_kit |  | 26 | 37.8 | exact | G04 |  |
| fuji_velvia_50 | bellini_e6_kit |  | 6 | 38 | stored | stored-kit |  |
| fuji_velvia_100 | kodak_e6_kit |  | 6 | 37.8 | stored | stored-kit |  |
| fuji_velvia_100 | tetenal_e6_kit |  | 6.25 | 38 | stored | stored-kit | Pull2-temp |
| fuji_velvia_100 | unicolor_e6_kit |  | 26 | 37.8 | exact | G04 |  |
| fuji_velvia_100 | bellini_e6_kit |  | 6 | 38 | stored | stored-kit |  |
| fuji_provia_100f | kodak_e6_kit |  | 6 | 37.8 | stored | stored-kit |  |
| fuji_provia_100f | tetenal_e6_kit |  | 6.25 | 38 | stored | stored-kit | Pull2-temp |
| fuji_provia_100f | unicolor_e6_kit |  | 26 | 37.8 | exact | G04 |  |
| fuji_provia_100f | bellini_e6_kit |  | 6 | 38 | stored | stored-kit |  |
| kentmere_100 | kodak_d76_stock | stock | 11 | 20 | exact | KENTMERE-100-2022 |  |
| kentmere_100 | kodak_d76_1_1 | 1:1 | 14.25 | 20 | exact | KENTMERE-100-2022 |  |
| kentmere_100 | ilford_id11_stock | stock | 11 | 20 | exact | KENTMERE-100-2022 |  |
| kentmere_100 | ilford_id11_1_1 | 1:1 | 14.25 | 20 | exact | KENTMERE-100-2022 |  |
| kentmere_100 | kodak_xtol_stock | stock | 8 | 20 | stored | MDC/secondary | B&W-secondary |
| kentmere_100 | kodak_xtol_1_1 | 1:1 | 10 | 20 | stored | MDC/secondary | B&W-secondary |
| kentmere_100 | kodak_hc110_b | 1:31 | 6.5 | 20 | stored | MDC/secondary | B&W-secondary |
| kentmere_100 | adox_rodinal_1_25 | 1:25 | 9 | 20 | stored | MDC/secondary | B&W-secondary |
| kentmere_100 | adox_rodinal_1_50 | 1:50 | 15 | 20 | stored | MDC/secondary | B&W-secondary |
| kentmere_100 | ilford_ddx_1_4 | 1:4 | 13 | 20 | exact | KENTMERE-100-2022 |  |
| kentmere_100 | kodak_tmax_developer | 1:4 | 8 | 20 | stored | MDC/secondary | B&W-secondary |
| kentmere_100 | ilford_microphen_stock | stock | 10.5 | 20 | exact | KENTMERE-100-2022 |  |
| kentmere_100 | ilford_id11_1_3 | 1:3 | 25.75 | 20 | exact | KENTMERE-100-2022 |  |
| kentmere_100 | ilford_ilfosol_3_1_9 | 1:9 | 6.25 | 20 | exact | KENTMERE-100-2022 |  |
| kentmere_100 | ilford_ilfosol_3_1_14 | 1:14 | 9.25 | 20 | exact | KENTMERE-100-2022 |  |
| kentmere_100 | ilford_microphen_1_1 | 1:1 | 13 | 20 | exact | KENTMERE-100-2022 |  |
| kentmere_100 | ilford_perceptol_stock | stock | 15.5 | 20 | exact | KENTMERE-100-2022 |  |
| kentmere_100 | ilford_perceptol_1_1 | 1:1 | 19 | 20 | exact | KENTMERE-100-2022 |  |
| kentmere_400 | kodak_d76_stock | stock | 11.75 | 20 | exact | KENTMERE-400-2022 |  |
| kentmere_400 | kodak_d76_1_1 | 1:1 | 17.25 | 20 | exact | KENTMERE-400-2022 |  |
| kentmere_400 | ilford_id11_stock | stock | 11.75 | 20 | exact | KENTMERE-400-2022 |  |
| kentmere_400 | ilford_id11_1_1 | 1:1 | 20.25 | 20 | exact | KENTMERE-400-2022 |  |
| kentmere_400 | kodak_xtol_stock | stock | 9 | 20 | stored | MDC/secondary | B&W-secondary |
| kentmere_400 | kodak_xtol_1_1 | 1:1 | 12 | 20 | stored | MDC/secondary | B&W-secondary |
| kentmere_400 | kodak_hc110_b | 1:31 | 5.5 | 20 | stored | MDC/secondary | B&W-secondary |
| kentmere_400 | adox_rodinal_1_25 | 1:25 | 7.5 | 20 | stored | MDC/secondary | B&W-secondary |
| kentmere_400 | adox_rodinal_1_50 | 1:50 | 17.5 | 20 | stored | MDC/secondary | B&W-secondary,EI-caveat |
| kentmere_400 | ilford_ddx_1_4 | 1:4 | 14.25 | 20 | exact | KENTMERE-400-2022 |  |
| kentmere_400 | kodak_tmax_developer | 1:4 | 5.5 | 20 | stored | MDC/secondary | B&W-secondary |
| kentmere_400 | ilford_microphen_stock | stock | 9.75 | 20 | exact | KENTMERE-400-2022 |  |
| kentmere_400 | ilford_id11_1_3 | 1:3 | 31.25 | 20 | exact | KENTMERE-400-2022 |  |
| kentmere_400 | ilford_ilfosol_3_1_9 | 1:9 | 8 | 20 | exact | KENTMERE-400-2022 |  |
| kentmere_400 | ilford_ilfosol_3_1_14 | 1:14 | 13.5 | 20 | exact | KENTMERE-400-2022 |  |
| kentmere_400 | ilford_microphen_1_1 | 1:1 | 18.5 | 20 | exact | KENTMERE-400-2022 |  |
| fomapan_100 | kodak_d76_stock | stock | 6.5 | 20 | exact | FOMA-100 |  |
| fomapan_100 | kodak_d76_1_1 | 1:1 | 10 | 20 | stored | MDC/secondary | B&W-secondary |
| fomapan_100 | ilford_id11_stock | stock | 6.5 | 20 | exact | FOMA-100 |  |
| fomapan_100 | ilford_id11_1_1 | 1:1 | 9 | 20 | stored | MDC/secondary | B&W-secondary |
| fomapan_100 | kodak_xtol_stock | stock | 5.5 | 20 | exact | FOMA-100 |  |
| fomapan_100 | kodak_xtol_1_1 | 1:1 | 8 | 20 | stored | MDC/secondary | B&W-secondary |
| fomapan_100 | kodak_hc110_b | 1:31 | 6 | 20 | stored | MDC/secondary | B&W-secondary |
| fomapan_100 | adox_rodinal_1_25 | 1:25 | 4 | 20 | exact | COMPARD-R09-2023 |  |
| fomapan_100 | adox_rodinal_1_50 | 1:50 | 8.5 | 20 | exact | FOMA-100 |  |
| fomapan_100 | ilford_ddx_1_4 | 1:4 | 8 | 20 | stored | MDC/secondary | B&W-secondary |
| fomapan_100 | kodak_tmax_developer | 1:4 | 5.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fomapan_100 | ilford_microphen_stock | stock | 6 | 20 | exact | FOMA-100 |  |
| fomapan_100 | kodak_d76_1_3 | 1:3 | 17 | 20 | stored | MDC/secondary | B&W-secondary |
| fomapan_100 | kodak_hc110_e | 1:47 | 6 | 20 | stored | MDC/secondary | B&W-secondary |
| fomapan_100 | ilford_id11_1_3 | 1:3 | 15 | 20 | stored | MDC/secondary | B&W-secondary |
| fomapan_100 | ilford_ilfosol_3_1_9 | 1:9 | 6 | 20 | stored | MDC/secondary | B&W-secondary |
| fomapan_100 | ilford_ilfosol_3_1_14 | 1:14 | 7.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fomapan_100 | ilford_perceptol_stock | stock | 8 | 20 | exact | FOMA-100 |  |
| fomapan_100 | ilford_perceptol_1_1 | 1:1 | 10.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fomapan_400 | kodak_d76_stock | stock | 7.5 | 20 | exact | FOMA-400 |  |
| fomapan_400 | kodak_d76_1_1 | 1:1 | 11.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fomapan_400 | ilford_id11_stock | stock | 7.5 | 20 | exact | FOMA-400 |  |
| fomapan_400 | ilford_id11_1_1 | 1:1 | 12.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fomapan_400 | kodak_xtol_stock | stock | 7 | 20 | exact | FOMA-400 |  |
| fomapan_400 | kodak_xtol_1_1 | 1:1 | 9.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fomapan_400 | kodak_hc110_b | 1:31 | 7 | 20 | stored | MDC/secondary | B&W-secondary |
| fomapan_400 | adox_rodinal_1_25 | 1:25 | 5.5 | 20 | exact | COMPARD-R09-2023 | EI-caveat |
| fomapan_400 | adox_rodinal_1_50 | 1:50 | 11.5 | 20 | exact | FOMA-400 | EI-caveat |
| fomapan_400 | ilford_ddx_1_4 | 1:4 | 9 | 20 | stored | MDC/secondary | B&W-secondary |
| fomapan_400 | kodak_tmax_developer | 1:4 | 7.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fomapan_400 | ilford_microphen_stock | stock | 8.5 | 20 | exact | FOMA-400 |  |
| fomapan_400 | kodak_d76_1_3 | 1:3 | 22.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fomapan_400 | kodak_hc110_e | 1:47 | 9.25 | 20 | stored | MDC/secondary | B&W-secondary |
| fomapan_400 | ilford_id11_1_3 | 1:3 | 22.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fomapan_400 | ilford_ilfosol_3_1_9 | 1:9 | 8.5 | 20 | stored | MDC/secondary | B&W-secondary |
| fomapan_400 | ilford_perceptol_stock | stock | 9.5 | 20 | exact | FOMA-400 |  |
| kodak_tmax_p3200 | kodak_d76_stock | stock | 14 | 20 | exact | F-4001 |  |
| kodak_tmax_p3200 | ilford_id11_stock | stock | 14 | 20 | stored | MDC/secondary | B&W-secondary |
| kodak_tmax_p3200 | kodak_xtol_stock | stock | 13.5 | 20 | exact | F-4001 |  |
| kodak_tmax_p3200 | kodak_hc110_b | 1:31 | 10.5 | 20 | exact | F-4001 |  |
| kodak_tmax_p3200 | adox_rodinal_1_25 | 1:25 | 8 | 20 | exact | AGFA-RODINAL-2000 |  |
| kodak_tmax_p3200 | ilford_ddx_1_4 | 1:4 | 11 | 20 | stored | MDC/secondary | B&W-secondary |
| kodak_tmax_p3200 | ilford_microphen_stock | stock | 12 | 20 | stored | MDC/secondary | B&W-secondary |
| kodak_tmax_p3200 | adox_rodinal_1_50 | 1:50 | 16 | 20 | exact | AGFA-RODINAL-2000 |  |
| kodak_tmax_p3200 | kodak_xtol_1_1 | 1:1 | 18.5 | 20 | exact | F-4001 |  |
| kodak_tmax_p3200 | kodak_tmax_developer | 1:4 | 12 | 20 | exact | F-4001 |  |
| cinestill_bwxx | kodak_d76_stock | stock | 7 | 20 | exact | CINESTILL-BWXX-2021 |  |
| cinestill_bwxx | kodak_d76_1_1 | 1:1 | 10 | 20 | exact | CINESTILL-BWXX-2021 |  |
| cinestill_bwxx | ilford_id11_stock | stock | 7 | 20 | exact | CINESTILL-BWXX-2021 |  |
| cinestill_bwxx | ilford_id11_1_1 | 1:1 | 10 | 20 | exact | CINESTILL-BWXX-2021 |  |
| cinestill_bwxx | kodak_xtol_stock | stock | 7 | 20 | exact | CINESTILL-BWXX-2021 |  |
| cinestill_bwxx | kodak_hc110_b | 1:31 | 6 | 20 | exact | CINESTILL-BWXX-2021 |  |
| cinestill_bwxx | adox_rodinal_1_25 | 1:25 | 5.75 | 20 | exact | CINESTILL-BWXX-2021 |  |
| cinestill_bwxx | adox_rodinal_1_50 | 1:50 | 9 | 20 | exact | CINESTILL-BWXX-2021 |  |
| cinestill_bwxx | ilford_ddx_1_4 | 1:4 | 7 | 20 | exact | CINESTILL-BWXX-2021 |  |
| cinestill_bwxx | kodak_tmax_developer | 1:4 | 6 | 20 | exact | CINESTILL-BWXX-2021 |  |
| cinestill_bwxx | kodak_d76_1_3 | 1:3 | 20 | 22 | exact | CINESTILL-BWXX-2021 |  |
| cinestill_bwxx | kodak_xtol_1_1 | 1:1 | 10 | 20 | exact | CINESTILL-BWXX-2021 |  |
| cinestill_bwxx | ilford_id11_1_3 | 1:3 | 16 | 22 | exact | CINESTILL-BWXX-2021 |  |
| kodak_colorplus_200 | kodak_flexicolor_c41 |  | 3.25 | 37.8 | stored | stored-kit |  |
| kodak_colorplus_200 | tetenal_c41_kit |  | 8 | 30 | exact | G01/G02 |  |
| kodak_colorplus_200 | unicolor_c41_kit |  | 3.5 | 38.9 | exact | G03 |  |
| kodak_colorplus_200 | cinestill_c41_kit |  | 50 | 22 | exact | S01 |  |
| kodak_colorplus_200 | bellini_c41_kit |  | 3.25 | 38 | stored | stored-kit |  |
| kodak_pro_image_100 | kodak_flexicolor_c41 |  | 3.25 | 37.8 | stored | stored-kit |  |
| kodak_pro_image_100 | tetenal_c41_kit |  | 8 | 30 | exact | G01/G02 |  |
| kodak_pro_image_100 | unicolor_c41_kit |  | 3.5 | 38.9 | exact | G03 |  |
| kodak_pro_image_100 | cinestill_c41_kit |  | 50 | 22 | exact | S01 |  |
| kodak_pro_image_100 | bellini_c41_kit |  | 3.25 | 38 | stored | stored-kit |  |
| cinestill_400d | kodak_flexicolor_c41 |  | 3.25 | 37.8 | stored | stored-kit |  |
| cinestill_400d | tetenal_c41_kit |  | 8 | 30 | exact | G01/G02 |  |
| cinestill_400d | unicolor_c41_kit |  | 3.5 | 38.9 | exact | G03 |  |
| cinestill_400d | cinestill_c41_kit |  | 50 | 22 | exact | S01 |  |
| cinestill_400d | bellini_c41_kit |  | 3.25 | 38 | stored | stored-kit |  |
| harman_phoenix_200 | kodak_flexicolor_c41 |  | 3.25 | 37.8 | stored | stored-kit |  |
| harman_phoenix_200 | tetenal_c41_kit |  | 8 | 30 | exact | G01/G02 |  |
| harman_phoenix_200 | unicolor_c41_kit |  | 3.5 | 38.9 | exact | G03 |  |
| harman_phoenix_200 | cinestill_c41_kit |  | 50 | 22 | exact | S01 |  |
| harman_phoenix_200 | bellini_c41_kit |  | 3.25 | 38 | stored | stored-kit |  |
| kodak_vision3_250d | kodak_flexicolor_c41 |  | 3.25 | 37.8 | stored | stored-kit | ECN2-not-native |
| kodak_vision3_250d | tetenal_c41_kit |  | 8 | 30 | exact | G01/G02 | ECN2-not-native |
| kodak_vision3_250d | unicolor_c41_kit |  | 3.5 | 38.9 | exact | G03 | ECN2-not-native |
| kodak_vision3_250d | cinestill_c41_kit |  | 50 | 22 | exact | S01 | ECN2-not-native |
| kodak_vision3_250d | bellini_c41_kit |  | 3.25 | 38 | stored | stored-kit | ECN2-not-native |

<!-- END ARCHIVED PROMPT -->

## 7. After research: implementation and review checklist (for the next agent)

1. **Do not apply Gemini output wholesale.** Read its source register and corrections. Verify citations, page/table cells, units, film generation and kit edition. If a claim cannot be traced to a primary source, leave the current value out of the automatic/manufacturer tier or mark it explicitly `community`/`unsupported`.
2. Preserve all uncommitted UI/desktop changes. Do not reset `src-tauri/tauri.conf.json`, `workspace.css`, `calculator.js`, `timer.js`, `index.html`, `styles.css`, tests or the Rust bridge fields. Do not overwrite existing audit folders under `/Users/pano/Documents/GitHub/audit-reports/`.
3. For every accepted correction, update the canonical data in `DarkroomPro/complete_database.json`, then run `npm run sync:db` (or `npm run build`, whose prebuild syncs `public/complete_database.json`) so `public/complete_database.json` matches. Add source/page/edition fields rather than replacing provenance with vague notes. Keep source URLs/archived URLs and verified dates.
4. Add focused tests to `scripts/test-calculator.js` and `scripts/test-steps.js` (and `test-timer.js` / `test-exports.js` where behavior changes) for each corrected cell, temperature, method, step order, reuse boundary or source gate. Add Rust tests in `src-tauri/src/database.rs` or `models.rs` when new JSON fields must survive the Tauri database serialization; the Rust models currently pass through several raw JSON fields, but new fields may need explicit serde attributes or passthrough.
5. Treat unsupported values as unsupported: if no primary source exists, do not enable a new automatic calculation just to fill a UI cell. If changing provenance labels, audit both JS (`calculation.js`/`calculator.js`) and Rust/export behavior; label confirmed kit/single-value standards accurately rather than using `Manufacturer PDF` for everything.
6. Do not combine new research data with unrelated UI cleanup in one edit unless necessary. Keep changes reviewable. Update `README.md` and this handoff only for proven corrections; do not claim all data verified until the audit is actually complete.
7. Run after edits from `/Users/pano/Documents/GitHub/DarkroomPro`:
   - `npm test`
   - `cargo test --locked --manifest-path src-tauri/Cargo.toml --quiet`
   - `cargo fmt --manifest-path src-tauri/Cargo.toml -- --check`
   - `npm run build`
   - `git diff --check`
   - Browser and native smoke checks as described in `HANDOFF.md`; test desktop export and timer sequences after data/steps changes.
8. Known source/data caveats to carry forward until fixed:
   - Unicolor C-41 rotary Blix fixed at 6:30/40°C while rotary developer temperatures vary (see §4.1).
   - Kodak E100 Push 1 returns 8:15 manual vs 8:00 rotary because of the Kodak E-6 `agitation_adjustment`; verify against E-4000/TI2443/Z-119 (see §4.2–4.3).
   - Tetenal E-6 Pull 3/29°C and load-group capacity rules; Unicolor E-6 automatic/push candidates; Tetenal/Bellini kit editions and full bath sequences; native ECN-2 absent; B&W secondary coverage still 95 combos; all provenance badges and metadata/shelf-life need audit.
9. Before reusing [GEMINI-PROMPT.md](GEMINI-PROMPT.md) after a database change, reconcile the inventory and counts against `complete_database.json`. Compare research results locally with the full JSON, including all temperature, method, EI and reuse cells. Gemini has no access to the local database.

## 8. File and command reference

- Main project: `/Users/pano/Documents/GitHub/DarkroomPro`
- Main existing handoff: [`HANDOFF.md`](HANDOFF.md)
- Canonical database: `complete_database.json`; synced web copy: `public/complete_database.json`
- Frontend calculation logic: `calculation.js`, `calculator.js`, `steps.js`, `timer.js`, `export-format.js`
- Rust bridge/engine/export: `src-tauri/src/{main.rs,models.rs,database.rs,calculator.rs,export.rs}`
- Tests: `scripts/test-{calculator,steps,timer,exports}.js`
- External audit bundle: `/Users/pano/Documents/GitHub/audit-reports/` (gap research, primary PDFs, prior source registers; read-only reference for this handoff).
- Current local UI/build artifacts: `src-tauri/target/release/bundle/macos/DarkroomPro.app` and `src-tauri/target/release/bundle/dmg/DarkroomPro_1.2.0_aarch64.dmg` (use only as a build record; not a substitute for source review).
- Active self-contained research prompt: [GEMINI-PROMPT.md](GEMINI-PROMPT.md). The old Appendix A is retained for historical reference only.

