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
            const result = calc.computeDevelopmentTime({
                film,
                developer,
                baseData: combo,
                temperature,
                pushPull: 0,
                rotary,
                rotaryCompensation: 0,
                globalTemperatureTable: db.temperature_compensation,
            });
            const base = { film: filmKey, developer: devKey, temperature, pushPull: 0, rotary };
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
    }
}

writeFileSync(join(root, 'scripts', 'parity-cases.json'), JSON.stringify(cases, null, 2) + '\n');
console.log(`Wrote ${cases.length} parity cases (${cases.filter(c => c.error).length} expected errors)`);
