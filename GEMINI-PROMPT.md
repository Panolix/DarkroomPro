# DarkroomPro — film development times, processing rules and missing combinations

Use Deep Research to build a source-backed reference for a film development calculator and multibath timer. For each condition, answer: **What can the calculator safely offer, what exactly should the timer do, and when should it withhold a result?** Give the actual tables, rules and exclusions an engineer can independently check. No application code or general darkroom tutorial.

All required inventory is below. You have no access to the app or its files. The inventory identifies research targets; it provides no authority for a time or a chemical combination. Extract the original evidence before considering the app claims below. Do not claim you ran the app or verified unseen values.

## How to run this audit

Start with **P1**, unless my message specifies a different starting point. Finish one kit or film at a time, including its cited data, before moving on. Continue in order while there is room for complete tables. If a document is inaccessible, record the gap and move on. Reserve space for a coverage report and an exact resumption point. A partial report with complete, traceable tables is useful. A summary that drops rows is unusable.

1. **P1 — Three urgent kit questions.** Unicolor C-41, Kodak E-6, Tetenal E-6, in that order. Give a direct finding on each disputed rule as well as the applicable tables.
2. **P2 — Remaining kits.** Unicolor E-6, Tetenal C-41, CineStill CS41, Bellini C-41, Bellini E-6, Kodak Flexicolor. For P1 and P2, cover every film assigned to the kit below. Extract a shared kit schedule once and link each film to it with its applicability and exceptions.
3. **P3 — B&W chemistry.** Verify the ten developers, dilutions, capacity, mixing, shelf life and volume corrections below. Prioritize D-76, HC-110, XTOL and Rodinal.
4. **P4 — B&W films.** Work down the film table in the order given. For each film, search the stored-only and missing combinations first, then audit the remaining schedules. When a source table covers several keys, transcribe the whole relevant table once. Return a result for each key, even when no usable time is found.

If I supply a previous checkpoint, resume at its first unfinished item. Keep the same IDs. Do not spend the response repeating completed sections.

## Evidence requirements

- Open manufacturer film sheets, chemistry manuals, technical bulletins, processing charts and archived editions. Check both the film maker and the chemistry maker, including original-language documents. Use the specific product code, generation, formulation, revision, format and equipment. Identify the publisher separately from the website hosting a scan. Check for newer and older editions; keep conflicting versions separate.
- Check the actual page, row, column, units, headings and footnotes. For scans, inspect the image if possible. Report illegible or OCR-only cells as uncertain. Give a short exact quote for decisive restrictions. A search snippet, another AI report or a retailer's paraphrase cannot establish a manufacturer's instruction. Keep community data, including Massive Dev Chart, in a separate section with its own sources.
- Preserve printed values alongside normalized seconds and °C. Distinguish decimal minutes from mm:ss, printed Fahrenheit from rounded Celsius, discrete setpoints from control tolerances, and allowable ranges from recommended starting points. Never silently select a midpoint. **Pair each time with the temperature in the same source column.** Record original X, NR, dash and blank symbols with the table legend; do not assume they mean the same thing.
- Distinguish a printed value, a chart reading, a manufacturer-authorized calculation and a lab estimate. For any calculation cite the base cell and each rule; give the formula, units, order, rounding and limits. No generic temperature curves, push multipliers, rotary reductions, chemical analogies or volume scaling. If two rules exist separately, show evidence that they may be combined before applying both.
- Keep `not_located`, `absent_from_checked_table`, `inaccessible`, `conflicting`, `explicitly_excluded` and `unsearched` distinct. State which documents and pages were checked. Never turn failure to find a source into a claim of prohibition or nonexistence. Where evidence is insufficient, leave the numeric result empty and say what would resolve it.

## Data needed for each applicable schedule

**Identity and applicability.** Record film generation, aliases, format, ISO, box speed, recommended exposure index (EI), process, developer formulation, dilution basis, kit code, volume and edition. Distinguish a film maker specifying a process from a kit maker naming a specific film. Treat process-level compatibility, film-specific instructions, cross-processing and unsupported use separately. Identify which conditions the user must supply before a time can be chosen.

**Development.** Extract all published normal, push and pull rows across EI, temperature and method. Separate small-tank inversion, rotary drum, deep tank, sink line, automatic processor and replenished processes. Include pre-wet versus dry starts, rotary speed, applicable contrast target, short-time warnings and excluded cells. Keep exposure change separate from development change. Record the reference EI, non-integer changes and cases where exposure changes but normal processing remains appropriate. Do not convert an EI row into an integer push setting by assumption.

**Timer.** For every required and optional bath in order, give time or endpoint, temperature and tolerance, agitation at start and on repeats, first repeat time, cadence, duration or inversion count, drain time, whether fill/drain are inside the stated time, and what starts and stops the clock. Include preheat, rinses, light restrictions, washes, final treatment and drying where specified. Identify every bath affected by developer temperature, push/pull, method or reuse. For B&W verify stop, fixer, clearing test, wash and wetting agent against the actual auxiliary chemistry. Check whether downstream baths may share the developer temperature. Do not turn “until clear,” “briefly” or a count of inversions into an invented fixed duration.

**Mixing, capacity and reuse.** Distinguish concentrate, prepared stock, final working solution, minimum chemistry per film area, tank coverage for this run, total solution reused and total kit yield. Identify tank-specific fill requirements separately. Give parts and final volume for each bath, order of mixing, restrictions on partial batches, one-shot versus reused/replenished state, rated and maximum capacity by format (135-24, 135-36, 120, sheets), storage life by stage, opening, headspace and temperature, and applicable manufacturer safety/SDS references.

For each reuse rule give the counting unit, previous rolls, current simultaneous load, run number, solution volume, applicable temperatures, band boundaries, affected baths, increment and whether it compounds. Check high-speed film, push/pull, mixed histories, a load crossing a band, and returning a smaller working portion to a larger batch. Explain when roll count alone cannot determine a result. Identify the first limiting bath. Mark undocumented combinations unresolved.

## P1 and P2: kit questions and film inventory

These are hypotheses to test. The linked documents are search leads; verify their identities and look for other applicable editions.

1. `unicolor_c41_kit` — Unicolor K-2 Powder C-41 #10123 Rev 4/07. The app uses fixed rotary Blix 6:30 at 40°C. Transcribe the rotary table row by row for 75, 80, 85, 90, 95 and 104°F, preserving separate developer and Blix temperatures and times. Check whether cells span several rows. Separate manual and automatic sequences, push examples and capacity at 240/480/960 mL versus nominal 1 L. [Scan](https://www.freestylephoto.com/static/pdf/product_pdfs/unicolor/unicolor_c-41-powder-1-liter-instructions.pdf)
2. `kodak_e6_kit` — For Ektachrome E100 at EI 200, the app gives 8:15 manual and 8:00 rotary. Which values are supported? Determine whether the +15 s manual-reel instruction belongs to sink-line processing, small tanks or both, and whether it applies to the published Push 1 starting point. Extract separate normal and push schedules for each edition and processor, including first and color developers, agitation, drain, capacity and reuse. [E-4000](https://business.kodakmoments.com/sites/default/files/files/products/e4000_ektachrome_100.pdf) · [TI2443 single-use](https://www.bonavolta.ch/hobby/files/KodakE6En1.pdf) · [Z-119 §9](https://125px.com/docs/techpubs/kodak/z119-9.pdf) · [§10](https://125px.com/docs/techpubs/kodak/z119-10.pdf)
3. `tetenal_e6_kit` — Colortec #102035/#102036 pp. 5–6. Check Pull 2 at 31°C and Pull 3 at 29°C, first developer time and every subsequent bath. Transcribe use/load groups for 250/330/500/660/750/1000 mL. Determine whether push limits per 500 mL can be doubled for 1 L and how simultaneous rolls affect use number. [Instructions](https://parallaxphotographic.coop/wp-content/uploads/2021/06/Tetenal-Colortec-E6-3-Bath-Instruction-EN.pdf)
4. `unicolor_e6_kit` — Rapid E-6. Verify the automatic Color Developer cell visually, manual and rotary grids, temperature warnings, reuse calculation and applicability of push/pull examples to E-6 films. [Scan](https://flicfilm.ca/wp-content/uploads/2025/05/Unitcolor-e6-instructions.pdf)
5. `tetenal_c41_kit` — Colortec #102221/#102230. Are the rotary times authorized for inversion? Verify 30/38/45°C, push plus reuse, one-shot limits, 500 mL/1 L/2.5 L and high-ISO rules. Compare the third roll at 500 mL and 1 L; distinguish three runs from three rolls. [Instructions](https://www.ag-photolab.co.uk/wp-content/uploads/2021/12/Tetenal-Colortec-C41-kit-Instructions.pdf)
6. `cinestill_c41_kit` — CS41 Powder Rev 1/19 and later editions. Separate powder and liquid. Extract variable temperatures, exclusions, Blix and final rinse agitation, included drain, 500 mL/1 L/2 L, percentage rule and push/reuse interaction. [Instructions](https://cdn.shopify.com/s/files/1/0339/5113/files/CS41powder_Instructions_Complete.pdf)
7. `bellini_c41_kit` — C41-RA KITC41/1. Reconcile 16 × 135-24 versus 135-36/120 load tables, kit versions and bath-specific roll groups. [Sheet](https://www.freestylephoto.com/static/pdf/product_pdf/bellini/C41_TECH_DATA_SHEET.pdf)
8. `bellini_e6_kit` — KITE6/1. Check dry preheat, six-bath sequence, films 1–6 versus 7–12, ranges, starting times and push/pull evidence. [Sheet](https://www.freestylephoto.com/static/pdf/product_pdf/bellini/E6_TECH_DATA_SHEET.pdf)
9. `kodak_flexicolor_c41` — Identify the chemistry behind CIS-211 and Z-131. Separate standard, rapid, one-shot and replenished variants. Verify bleach/fix/wash/final rinse and which films and stops have push instructions, especially Portra 800. [CIS-211](https://125px.com/docs/techpubs/kodak/cis211-2010_08.pdf)

Each of the five C-41 kits has these 18 film IDs (90 existing pairs):

```text
kodak_portra_160 kodak_portra_400 kodak_portra_800 kodak_ektar_100 kodak_gold_200 kodak_ultramax_400
kodak_colorplus_200 kodak_pro_image_100 fuji_superia_400 fuji_c200 fuji_pro_400h harman_phoenix_200
cinestill_50d cinestill_800t cinestill_400d kodak_vision3_50d kodak_vision3_250d kodak_vision3_500t
```

For the 15 VISION3 pairings check stock generation, rem-jet versus AHU backing, lab compatibility and contamination restrictions. Keep native ECN-2/ECN-2B separate from C-41 cross-processing. A general C-41 table alone cannot validate these pairings. Identify the native Kodak reference separately.

Each of the four E-6 kits has these four film IDs (16 existing pairs):

```text
kodak_ektachrome_e100 fuji_velvia_50 fuji_velvia_100 fuji_provia_100f
```

## P3 and P4: B&W chemistry and film inventory

- Verify Kodak J-78 pp. 2 and 5: the app adds 10% for D-76 1+1 with one 135-36 roll in 237 mL or two in 473 mL. Check the original US units, other volumes, formats, stock reuse, dilution 1+3, and any film-specific exceptions. Check Fujifilm's 1 L D-76 reuse tables separately.
- Check claimed minimum amounts per roll: HC-110 6 mL, XTOL 100 mL stock, Rodinal 5 mL. Verify formulation, area, format and whether these are manufacturer requirements, recommendations or community practice. Check J-24, J-109 and ADOX instructions. Verify the distinction between syrup, intermediate stock and final working dilution.
- Verify Ilford/HARMAN chemistry instructions, temperature chart applicability and any rotary reduction with and without pre-rinse. For the three additional catalog entries `ilford_ddx_stock`, `ilford_perceptol_1_3`, `adox_rodinal_1_100`, first establish whether each is an authorized working dilution. Report supported film pairings separately from the main grid. Never assume undiluted concentrate is usable.
- Search Kodak F-4017, F-4016, F-4043, F-4001, J-109, film-specific Fujifilm, HARMAN/Ilford/Kentmere and Foma sheets, the Ilford film processing and temperature charts, Agfa/ADOX and CineStill documents. Check P3200 and Delta 3200 EI conventions, BwXX daylight/tungsten ratings, original Acros versus Acros II, Foma printed ranges and historical film generations. Require explicit evidence before transferring times across D-76/ID-11, Fomadon substitutes, Agfa/ADOX Rodinal/Compard R09 or BwXX/Double-X.

Key map. Letters are compact inventory codes only. Use the full developer key in results. Ratios identify the requested dilution; verify the manufacturer's mixing basis.

```text
A adox_rodinal_1_25       1+25
B adox_rodinal_1_50       1+50
C ilford_ddx_1_4          1+4
D ilford_id11_1_1         1+1
E ilford_id11_1_3         1+3
F ilford_id11_stock       stock
G ilford_ilfosol_3_1_14   1+14
H ilford_ilfosol_3_1_9    1+9
I ilford_microphen_1_1    1+1
J ilford_microphen_stock  stock
K ilford_perceptol_1_1    1+1
L ilford_perceptol_stock  stock
M kodak_d76_1_1           1+1
N kodak_d76_1_3           1+3
O kodak_d76_stock         stock
P kodak_hc110_a           A
Q kodak_hc110_b           B
R kodak_hc110_e           E
S kodak_tmax_developer    1+4
T kodak_xtol_1_1          1+1
U kodak_xtol_stock        stock
```

Each film row partitions A–U exactly once. `stored_only` = existing value without a schedule matrix; `missing` = candidate absent from the app; `matrix` = existing schedule requiring verification, possibly derived. `-` here means an empty group. For example, Acros II is missing I and P; its three existing matrices are F, M and O. None of these labels establishes manufacturer support.

```csv
film_id,stored_only,missing,matrix
fuji_acros_ii_100,ABCDEGHJKLNQRSTU,IP,FMO
fuji_acros_100,ABCDEGHJKNRT,IP,FLMOQSU
fomapan_100,CDEGHKMNQRST,IP,ABFJLOU
fuji_neopan_400,CDEGHIKLNR,P,ABFJMOQSTU
fomapan_400,CDEHMNQRST,GIKP,ABFJLOU
kentmere_100,ABQSTU,NPR,CDEFGHIJKLMO
kentmere_400,ABQSTU,KLNPR,CDEFGHIJMO
kodak_tri_x_400,CDFPR,EGHIJKLN,ABMOQSTU
fuji_neopan_1600,CDGH,EIKLPR,ABFJMNOQSTU
kodak_tmax_100,CDFN,EGHIJKLPR,ABMOQSTU
kodak_tmax_400,CDFN,EGHIJKLPR,ABMOQSTU
kodak_tmax_p3200,CFJ,DEGHIKLMNPR,ABOQSTU
ilford_hp5_plus,KL,RTU,ABCDEFGHIJMNOPQS
ilford_delta_400,E,KLNPRT,ABCDFGHIJMOQSU
ilford_delta_100,-,PRT,ABCDEFGHIJKLMNOQSU
ilford_delta_3200,-,BDEIKMNOPQRSTU,ACFGHJL
ilford_fp4_plus,-,RT,ABCDEFGHIJKLMNOPQSU
ilford_panf_plus_50,-,HPRT,ABCDEFGIJKLMNOQSU
cinestill_bwxx,-,GHIJKLPR,ABCDEFMNOQSTU
```

## Deliverables for each completed kit, chemistry group or film

Begin with the findings that would change a time, bath, warning or availability decision. Give compact CSV or JSON tables with stable IDs. Include the following fields where relevant; add columns when necessary. Reuse shared tables by ID. Every technical value and decision must trace to a source and locator, or be explicitly unresolved.

1. **Sources:** `source_id, publisher, title, product_code, edition, date, language, URL, archive_URL, host, evidence_type, pages_inspected`. Give the printed page and PDF page if different, table/row/column or HTML heading, and footnote in each cited locator.
2. **Coverage:** `film_id, developer_key, inventory_group, review_status, applicability, schedule_ids, evidence_status, sources_checked, missing_conditions`. One row per pairing in the current unit. Separate support for normal processing from support for push, pull and reuse.
3. **Schedules:** `schedule_id, film_or_group, developer_key, edition, format, method, chemistry_state, dilution, base_EI, EI, exposure_change, process_change, temperature_printed, temperature_C, time_printed, time_s, value_type, restrictions, sequence_id, rule_ids, source_id, locator`. Ordered temperature columns are acceptable if every row has the same length and excluded cells retain their positions.
4. **Baths and rules:** link steps by `sequence_id, step_order` and adjustments by `rule_id`. Include the timer, agitation, mixing, volume, capacity, storage and safety details above, plus inputs, conditions, precedence, affected steps, unsupported combinations and citations. Preserve ranges and conditional endpoints explicitly.
5. **Worked checks:** for each disputed or nontrivial rule, give concrete inputs, expected result in seconds and mm:ss or `withhold`, arithmetic, warnings and evidence. Include the last valid and first invalid load where known, and at least one example where evidence is insufficient. Distinguish your arithmetic from printed examples.
6. **Unresolved issues and checkpoint:** identify conflicts, documents to acquire and decisions that need human review. Report counts for this run, remaining units, unfinished tables, and the exact next kit or film/key. End with a short copyable continuation instruction naming that point. Mark the overall audit partial until every unit is accounted for.

Reconcile the final inventory: **41 films, 19 developers/kits, 403 existing pairs** (95 stored-only B&W + 202 B&W matrices + 90 C-41 + 16 E-6) **plus 102 candidate B&W pairs** = 505 pairings to account for. Count newly discovered options separately. A coverage row alone does not verify every schedule cell. Prioritize original evidence and complete tables over pricing, marketing, product history or lengthy narration.
