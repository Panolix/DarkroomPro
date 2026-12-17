import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    escapeHtml,
    resolveDeveloper,
    findDeveloperData,
    getTemperatureCompensation,
    getPushFactors,
    resolveBaseTime,
    computeDevelopmentTime,
    applyRollCompensation,
    getAgitationAdjustment,
    formatMinutes,
    buildCalculationNotes,
    collectExportNotes,
} from '../calculation.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const db = JSON.parse(readFileSync(join(root, 'complete_database.json'), 'utf8'));

let failures = 0;
function check(name, condition, detail) {
    if (condition) {
        console.log(`  ok  ${name}`);
    } else {
        failures++;
        console.error(`FAIL  ${name}${detail ? ' - ' + detail : ''}`);
    }
}
function approx(actual, expected, epsilon = 1e-9) {
    return typeof actual === 'number' && Math.abs(actual - expected) <= epsilon;
}
function calc(filmKey, developerKey, temperature, pushPull, options = {}) {
    const film = db.films[filmKey];
    const developer = resolveDeveloper(db.developers, developerKey);
    const baseData = findDeveloperData(film, developerKey);
    return {
        film,
        developer,
        baseData,
        result: computeDevelopmentTime({
            film,
            developer,
            baseData,
            temperature,
            pushPull,
            globalTemperatureTable: db.temperature_compensation,
            ...options,
        }),
    };
}

console.log('Developer resolution');
for (const [filmKey, film] of Object.entries(db.films)) {
    for (const comboKey of Object.keys(film.developers)) {
        const dev = resolveDeveloper(db.developers, comboKey);
        if (!dev) {
            failures++;
            console.error(`FAIL  unresolved combo ${filmKey} / ${comboKey}`);
        }
    }
}
check('every combo resolves to a developer', failures === 0);
check('resolve kodak_d76_stock', resolveDeveloper(db.developers, 'kodak_d76_stock')?.name === 'Kodak D-76');
check('exact combo lookup', !!findDeveloperData(db.films.kodak_tri_x_400, 'kodak_d76_stock'));
check('fuzzy combo lookup', !!findDeveloperData(db.films.kodak_tri_x_400, 'kodak_d76'));

console.log('Temperature compensation (mirrors Rust tests)');
const table = { 19: 1.10, 20: 1.0, 21: 0.90, 22: 0.82 };
check('20.5C log interpolation', getTemperatureCompensation(table, 20.5) === 0.9487);
check('exact integer match', getTemperatureCompensation(table, 21) === 0.90);
check('clamp at table edge', getTemperatureCompensation(table, 30) === 0.82);
check('empty table returns 1', getTemperatureCompensation({}, 20) === 1.0);

console.log('Calculation parity with Rust engine');
{
    const { result } = calc('kodak_tri_x_400', 'kodak_d76_stock', 20, 0);
    check('Tri-X/D-76 20C = 6.75', approx(result.time, 6.75), String(result.time));
}
{
    const { result } = calc('kodak_tri_x_400', 'kodak_d76_stock', 24, 0);
    check('Tri-X/D-76 24C = 4.6575', approx(result.time, 6.75 * 0.69), String(result.time));
}
{
    const { result } = calc('ilford_hp5_plus', 'ilford_id11_stock', 20, 1);
    check('HP5/ID-11 +1 = 10.5', approx(result.time, 10.5), String(result.time));
}
{
    const { result } = calc('kodak_portra_400', 'kodak_flexicolor_c41', 38, 2);
    check('Portra/Flexicolor +2 = 4.25', approx(result.time, 4.25), String(result.time));
}
{
    const { result } = calc('fuji_velvia_50', 'kodak_e6_kit', 38, 1);
    check('Velvia/Kodak E-6 +1 = 8 + 15s manual agitation adjustment', approx(result.time, 8.25), String(result.time));
    const { result: rotaryResult } = calc('fuji_velvia_50', 'kodak_e6_kit', 38, 1, { rotary: true });
    check('Velvia/Kodak E-6 +1 rotary = 8 (matches Rust engine base)', approx(rotaryResult.time, 8), String(rotaryResult.time));
}
{
    const { result } = calc('fuji_velvia_50', 'kodak_e6_kit', 38, -1);
    check('Kodak E-6 pull rejected', typeof result.error === 'string', JSON.stringify(result));
}
{
    const { result } = calc('kodak_portra_400', 'bellini_c41_kit', 38, 1);
    check('Bellini push rejected', typeof result.error === 'string', JSON.stringify(result));
}
{
    const { result } = calc('kodak_portra_400', 'cinestill_c41_kit', 24, 0);
    check('CineStill 24C = 35', approx(result.time, 35), String(result.time));
}
{
    const { result } = calc('kodak_portra_400', 'kodak_flexicolor_c41', 30, 0);
    check('Flexicolor off-standard unchanged = 3.25', approx(result.time, 3.25), String(result.time));
}
{
    const { result } = calc('kodak_tmax_100', 'kodak_d76_1_1', 20, 1);
    check('T-Max 100/D-76 1+1 +1 = 9.5', approx(result.time, 9.5), String(result.time));
}
{
    const { result } = calc('fomapan_100', 'kodak_d76_1_3', 20, 1);
    check('Fomapan 100/D-76 1+3 +1 = 25.5', approx(result.time, 25.5), String(result.time));
}
{
    const { result } = calc('kodak_tri_x_400', 'kodak_d76_stock', 20, 0, { rotary: true, rotaryCompensation: 15 });
    check('B&W rotary 15% = 5.7375', approx(result.time, 6.75 * 0.85), String(result.time));
    check('rotary flag set', result.rotaryAdjusted === true);
}
{
    const { result } = calc('kodak_portra_400', 'kodak_flexicolor_c41', 38, 0, { rotary: true, rotaryCompensation: 15 });
    check('colour rotary not adjusted', approx(result.time, 3.25) && result.rotaryAdjusted === false, String(result.time));
}

console.log('Push factors');
check('T-Max film factors', JSON.stringify(getPushFactors({ name: 'Kodak T-Max 100' }, { name: 'Kodak D-76' })) === JSON.stringify({ push1: 1.0, push2: 1.33, push3: 1.66, pull1: 0.7, pull2: 0.5 }));
check('compensating developer factors', JSON.stringify(getPushFactors({ name: 'Kodak Tri-X 400' }, { name: 'Ilford Microphen' })) === JSON.stringify({ push1: 1.4, push2: 1.85, push3: 2.5, pull1: 0.7, pull2: 0.5 }));
check('standard factors', JSON.stringify(getPushFactors({ name: 'Kodak Tri-X 400' }, { name: 'Kodak D-76' })) === JSON.stringify({ push1: 1.5, push2: 2.25, push3: 4.5, pull1: 0.7, pull2: 0.5 }));

console.log('Roll compensation');
{
    const cinestill = db.developers.cinestill_c41_kit;
    const roll = applyRollCompensation(3.5, cinestill, 3, 39);
    check('CineStill +2%/roll: 3 rolls', approx(roll.time, 3.5 * 1.06), String(roll.time));
    check('CineStill label', roll.comp?.label === '+6% for 3 rolls', roll.comp?.label);
}
{
    const tetenal = db.developers.tetenal_c41_kit;
    const roll = applyRollCompensation(3.25, tetenal, 4, 38);
    check('Tetenal +15s per 4 rolls', approx(roll.time, 3.25 + 0.25), String(roll.time));
    check('no roll compensation at unpublished temp', applyRollCompensation(3.25, tetenal, 4, 35).comp === null);
}

console.log('E-6 agitation adjustment');
{
    const dev = db.developers.kodak_e6_kit;
    check('Kodak E-6 manual +15s', getAgitationAdjustment({ type: 'slide' }, dev, false)?.seconds === 15);
    check('Kodak E-6 rotary 0s', getAgitationAdjustment({ type: 'slide' }, dev, true) === null);
}

console.log('Notes and formatting');
{
    const film = db.films.kodak_portra_400;
    const dev = resolveDeveloper(db.developers, 'kodak_flexicolor_c41');
    const notes = buildCalculationNotes(film, dev, 38, 0);
    check('colour notes include developer label', notes.includes('C-41 Developer'), JSON.stringify(notes));
    check('colour notes include kit temperature', notes.includes('Kit temperature: 38°C'), JSON.stringify(notes));
}
{
    const film = db.films.kodak_tri_x_400;
    const dev = resolveDeveloper(db.developers, 'kodak_d76_stock');
    const notes = buildCalculationNotes(film, dev, 24, 1);
    check('B&W notes include temp adjusted', notes.includes('Temperature adjusted for 24°C'), JSON.stringify(notes));
    check('B&W notes include push', notes.includes('Push 1 stop'), JSON.stringify(notes));
}
{
    const notes = collectExportNotes({
        notes: ['Base'],
        rotaryAdjusted: true,
        rotaryPercent: 15,
        rollCompensation: '+6% for 3 rolls',
        agitationAdjustment: 'manual +15s',
    });
    check('export notes include rotary/roll/agitation', notes.length === 4 && notes[1].includes('Rotary') && notes[2].includes('Batch reuse') && notes[3].includes('Agitation'), JSON.stringify(notes));
    check('duplicate notes are not added twice', collectExportNotes({ notes: ['Base'], rotaryAdjusted: true, rotaryPercent: 15 }).length === 2);
}
check('formatMinutes 6.75 -> 6:45', formatMinutes(6.75) === '6:45');
check('formatMinutes rolls over correctly', formatMinutes(1.999) === '2:00');
check('escapeHtml escapes markup', escapeHtml('<b>"a" & \'b\'</b>') === '&lt;b&gt;&quot;a&quot; &amp; &#39;b&#39;&lt;/b&gt;');
check('resolveBaseTime rejects missing colour push', resolveBaseTime({ type: 'color_negative', name: 'X' }, { developer_time_minutes: 3.25 }, { name: 'Y' }, 3).error?.includes('No published +3-stop time'));

if (failures > 0) {
    console.error(`\n${failures} calculator test(s) failed`);
    process.exit(1);
}
console.log('\nAll calculator tests passed');
