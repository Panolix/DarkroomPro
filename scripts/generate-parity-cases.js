// Regenerates scripts/parity-cases.json from the JavaScript engine.
// Run after changing complete_database.json or calculation.js:
//   npm run parity:update
// The fixture is checked by both scripts/test-calculator.js (JS) and
// src-tauri/src/calculator.rs (Rust), so JS and Rust must match every case.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as calc from '../calculation.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const db = JSON.parse(readFileSync(join(root, 'complete_database.json'), 'utf8'));
const cases = [];

function pushCase(filmKey, devKey, { temperature, pushPull = 0, rotary = false, filmGeneration = null, crossProcessOptIn = false }) {
    const film = db.films[filmKey];
    const developer = calc.resolveDeveloper(db.developers, devKey);
    const combo = film && calc.findDeveloperData(film, devKey);
    if (!film || !developer || !combo) throw new Error(`unresolved ${filmKey}/${devKey}`);
    const result = calc.computeDevelopmentTime({
        film,
        developer,
        baseData: combo,
        temperature,
        pushPull,
        rotary,
        rotaryCompensation: 0,
        globalTemperatureTable: db.temperature_compensation,
        filmGeneration,
        crossProcessOptIn,
    });
    const base = { film: filmKey, developer: devKey, temperature, pushPull, rotary };
    if (filmGeneration != null) base.filmGeneration = filmGeneration;
    if (crossProcessOptIn) base.crossProcessOptIn = true;
    if (result.error) {
        cases.push({ ...base, error: true });
    } else {
        cases.push({
            ...base,
            time: Math.round(result.time * 1e6) / 1e6,
            basis: result.basis || null,
            hasMethodSchedule: !!result.hasMethodSchedule,
        });
    }
}

for (const [filmKey, film] of Object.entries(db.films)) {
    for (const [devKey, combo] of Object.entries(film.developers || {})) {
        const developer = calc.resolveDeveloper(db.developers, devKey);
        if (!developer) throw new Error(`unresolved ${filmKey}/${devKey}`);
        for (const rotary of [false, true]) {
            const exactRoot = calc.resolveExactSchedule(developer, combo);
            let temperature = null;
            if (exactRoot) {
                const temps = calc.getScheduleTemperatures(developer, rotary, combo);
                const defaultTemp = calc.getScheduleDefaultTemperature(developer, rotary, combo);
                if (defaultTemp != null) temperature = defaultTemp;
                else if (temps.includes(20)) temperature = 20;
                else if (temps.length > 0) temperature = Number(temps[0]);
            }
            if (temperature == null) {
                temperature = combo.developer_temp_c ?? combo.first_dev_temp_c ?? 20;
            }
            pushCase(filmKey, devKey, { temperature, pushPull: 0, rotary });
        }
    }
}

// Targeted non-zero push/pull, off-default temperature, exclusion, and
// cross-process opt-in cases so parity covers more than default 0-stop runs.
const extraCases = [
    // B&W push/pull
    ['ilford_hp5_plus', 'ilford_id11_stock', { temperature: 20, pushPull: -1 }],
    ['ilford_hp5_plus', 'ilford_id11_stock', { temperature: 20, pushPull: 1 }],
    ['ilford_hp5_plus', 'ilford_id11_stock', { temperature: 20, pushPull: 2 }],
    ['ilford_hp5_plus', 'ilford_id11_stock', { temperature: 20, pushPull: 1, rotary: true }],
    ['fuji_neopan_400', 'ilford_id11_stock', { temperature: 20, pushPull: 2 }],
    ['fuji_neopan_400', 'ilford_microphen_stock', { temperature: 26, pushPull: 0 }],
    ['fuji_neopan_400', 'ilford_microphen_stock', { temperature: 26, pushPull: 1 }],
    ['ilford_delta_400', 'kodak_hc110_a', { temperature: 24, pushPull: 0 }],
    ['ilford_delta_400', 'kodak_hc110_a', { temperature: 24, pushPull: 1 }],
    ['ilford_delta_3200', 'kodak_d76_stock', { temperature: 20, pushPull: -2 }],
    ['ilford_delta_3200', 'kodak_d76_stock', { temperature: 20, pushPull: -1 }],
    ['ilford_delta_3200', 'kodak_d76_stock', { temperature: 20, pushPull: 1 }],
    ['ilford_delta_3200', 'kodak_d76_stock', { temperature: 20, pushPull: 2 }],
    ['ilford_delta_3200', 'kodak_d76_stock', { temperature: 20, pushPull: 1, rotary: true }],
    ['ilford_panf_plus_50', 'ilford_id11_stock', { temperature: 20, pushPull: 1 }],
    ['kodak_tmax_p3200', 'kodak_d76_stock', { temperature: 20, pushPull: 2 }],
    ['kodak_tmax_100', 'kodak_d76_1_1', { temperature: 20, pushPull: 1 }],
    ['fomapan_100', 'kodak_d76_1_3', { temperature: 20, pushPull: 1 }],

    // B&W off-default and out-of-range temperatures
    ['kodak_tri_x_400', 'kodak_d76_stock', { temperature: 24 }],
    ['kodak_tri_x_400', 'kodak_d76_stock', { temperature: 25 }],
    ['fomapan_100', 'kodak_d76_stock', { temperature: 16 }],
    ['fomapan_100', 'kodak_d76_stock', { temperature: 30 }],
    ['fomapan_100', 'kodak_d76_stock', { temperature: 25 }],
    ['cinestill_bwxx', 'kodak_d76_1_3', { temperature: 20 }],
    ['cinestill_bwxx', 'kodak_d76_1_3', { temperature: 22 }],
    ['kodak_tmax_400', 'kodak_d76_stock', { temperature: 30 }],
    ['kodak_tri_x_400', 'adox_rodinal_1_25', { temperature: 24 }],

    // C-41 and E-6 push/pull, temperature shifts, exclusions, and method restrictions
    ['kodak_portra_400', 'cinestill_c41_kit', { temperature: 22, pushPull: 0 }],
    ['kodak_portra_400', 'cinestill_c41_kit', { temperature: 22, pushPull: 3 }],
    ['kodak_portra_400', 'cinestill_c41_kit', { temperature: 24, pushPull: 1 }],
    ['kodak_portra_400', 'cinestill_c41_kit', { temperature: 29.5, pushPull: 2 }],
    ['kodak_portra_400', 'cinestill_c41_kit', { temperature: 25, pushPull: 0 }],
    ['kodak_portra_400', 'cinestill_c41_kit', { temperature: 39, pushPull: -2 }],
    ['kodak_portra_400', 'kodak_flexicolor_c41', { temperature: 37.8, pushPull: 2 }],
    ['kodak_portra_400', 'kodak_flexicolor_c41', { temperature: 30, pushPull: 0 }],
    ['kodak_portra_800', 'kodak_flexicolor_c41', { temperature: 37.8, pushPull: 2 }],
    ['kodak_portra_400', 'tetenal_c41_kit', { temperature: 38, pushPull: 1, rotary: true }],
    ['kodak_portra_400', 'tetenal_c41_kit', { temperature: 38, pushPull: 1, rotary: false }],
    ['kodak_portra_400', 'tetenal_c41_kit', { temperature: 30, pushPull: 1, rotary: true }],
    ['kodak_portra_400', 'tetenal_c41_kit', { temperature: 45, pushPull: 0, rotary: true }],
    ['harman_phoenix_200', 'tetenal_c41_kit', { temperature: 38, pushPull: 1, rotary: true }],
    ['kodak_portra_400', 'unicolor_c41_kit', { temperature: 38.9, pushPull: 1 }],
    ['kodak_portra_400', 'unicolor_c41_kit', { temperature: 40, pushPull: 1, rotary: true }],
    ['kodak_portra_400', 'unicolor_c41_kit', { temperature: 26.7, pushPull: 0, rotary: true }],
    ['kodak_portra_400', 'bellini_c41_kit', { temperature: 38, pushPull: 1 }],
    ['fuji_velvia_50', 'tetenal_e6_kit', { temperature: 31, pushPull: -2 }],
    ['fuji_velvia_50', 'tetenal_e6_kit', { temperature: 38, pushPull: -2 }],
    ['fuji_velvia_50', 'tetenal_e6_kit', { temperature: 29, pushPull: -3 }],
    ['fuji_velvia_50', 'tetenal_e6_kit', { temperature: 31, pushPull: -3 }],
    ['fuji_velvia_50', 'tetenal_e6_kit', { temperature: 39, pushPull: 0 }],
    ['kodak_ektachrome_e100', 'kodak_e6_kit', { temperature: 37.8, pushPull: 1 }],
    ['kodak_ektachrome_e100', 'kodak_e6_kit', { temperature: 37.8, pushPull: 1, rotary: true }],
    ['kodak_ektachrome_e100', 'kodak_e6_kit', { temperature: 38, pushPull: -3 }],
    ['fuji_velvia_50', 'kodak_e6_kit', { temperature: 37.8, pushPull: 1 }],
    ['fuji_velvia_50', 'kodak_e6_kit', { temperature: 38, pushPull: -1 }],
    ['fuji_provia_100f', 'unicolor_e6_kit', { temperature: 26.7, pushPull: 0, rotary: true }],
    ['fuji_provia_100f', 'unicolor_e6_kit', { temperature: 21.1, pushPull: 0 }],

    // Cross-process VISION3 generation and opt-in matrix
    ['kodak_vision3_500t', 'tetenal_c41_kit', { temperature: 38, rotary: true, filmGeneration: 'remjet', crossProcessOptIn: true }],
    ['kodak_vision3_500t', 'tetenal_c41_kit', { temperature: 38, rotary: true, filmGeneration: 'ahu', crossProcessOptIn: false }],
    ['kodak_vision3_500t', 'tetenal_c41_kit', { temperature: 38, rotary: true, filmGeneration: 'ahu', crossProcessOptIn: true }],
    ['kodak_vision3_500t', 'tetenal_c41_kit', { temperature: 38, rotary: true, filmGeneration: 'remjet_removed', crossProcessOptIn: true }],
    ['kodak_vision3_500t', 'tetenal_c41_kit', { temperature: 38, rotary: true, filmGeneration: 'unknown', crossProcessOptIn: true }],
    ['kodak_vision3_250d', 'cinestill_c41_kit', { temperature: 39, filmGeneration: 'remjet_removed', crossProcessOptIn: true }],
    ['kodak_vision3_50d', 'tetenal_c41_kit', { temperature: 38, rotary: true, filmGeneration: 'ahu', crossProcessOptIn: true }],
];

for (const [filmKey, devKey, options] of extraCases) {
    pushCase(filmKey, devKey, options);
}

writeFileSync(join(root, 'scripts', 'parity-cases.json'), JSON.stringify(cases, null, 2) + '\n');
console.log(`Wrote ${cases.length} parity cases (${cases.filter(c => c.error).length} expected errors)`);
