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
check('unknown combo key is rejected (no prefix guess)', findDeveloperData(db.films.kodak_tri_x_400, 'kodak_d76') === null);

console.log('Temperature compensation (mirrors Rust tests)');
const table = { 19: 1.10, 20: 1.0, 21: 0.90, 22: 0.82 };
check('20.5C log interpolation', getTemperatureCompensation(table, 20.5) === 0.9487);
check('exact integer match', getTemperatureCompensation(table, 21) === 0.90);
check('out-of-range temperature is rejected', getTemperatureCompensation(table, 30) === null);
check('empty table returns 1', getTemperatureCompensation({}, 20) === 1.0);

console.log('Calculation parity with Rust engine');
{
    const { result } = calc('kodak_tri_x_400', 'kodak_d76_stock', 20, 0);
    check('Tri-X/D-76 20C = 6.75', approx(result.time, 6.75), String(result.time));
}
{
    const { result } = calc('kodak_tri_x_400', 'kodak_d76_stock', 24, 0);
    check('B&W non-20C temperature blocked until source table loaded', typeof result.error === 'string', JSON.stringify(result));
}
{
    const { result } = calc('ilford_hp5_plus', 'ilford_id11_stock', 20, 1);
    check('HP5/ID-11 +1 = 10.5', approx(result.time, 10.5), String(result.time));
}
{
    const { result } = calc('kodak_portra_400', 'kodak_flexicolor_c41', 37.8, 2);
    check('Portra 400/Flexicolor +2 rejected (not published)', typeof result.error === 'string', JSON.stringify(result));
    const { result: p800 } = calc('kodak_portra_800', 'kodak_flexicolor_c41', 37.8, 2);
    check('Portra 800/Flexicolor +2 = 4.25', approx(p800.time, 4.25), String(p800.time));
}
{
    const { result } = calc('kodak_ektachrome_e100', 'kodak_e6_kit', 37.8, 1);
    check('E100/Kodak E-6 +1 = 8 + 15s manual agitation adjustment', approx(result.time, 8.25), String(result.time));
    const { result: rotaryResult } = calc('kodak_ektachrome_e100', 'kodak_e6_kit', 37.8, 1, { rotary: true });
    check('E100/Kodak E-6 +1 rotary = 8 (matches Rust engine base)', approx(rotaryResult.time, 8), String(rotaryResult.time));
    const { result: velviaPush } = calc('fuji_velvia_50', 'kodak_e6_kit', 37.8, 1);
    check('Velvia/Kodak E-6 +1 rejected (unsupported stock)',
        typeof velviaPush.error === 'string', JSON.stringify(velviaPush));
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
    check('Flexicolor off-standard temperature rejected', typeof result.error === 'string', JSON.stringify(result));
}
{
    const { result } = calc('kodak_tmax_100', 'kodak_d76_1_1', 20, 1);
    check('T-Max 100/D-76 1+1 +1 blocked without published time', typeof result.error === 'string', JSON.stringify(result));
    const { result: est } = calc('kodak_tmax_100', 'kodak_d76_1_1', 20, 1, { allowEstimated: true });
    check('opt-in estimate remains available and labelled', approx(est.time, 9.5) && est.estimated && est.basis === 'estimated', JSON.stringify(est));
}
{
    const { result } = calc('fomapan_100', 'kodak_d76_1_3', 20, 1);
    check('Fomapan 100/D-76 1+3 +1 blocked without published time', typeof result.error === 'string', JSON.stringify(result));
    const { result: est } = calc('fomapan_100', 'kodak_d76_1_3', 20, 1, { allowEstimated: true });
    check('Fomapan opt-in estimate 25.5', approx(est.time, 25.5) && est.estimated, JSON.stringify(est));
}
{
    const { result } = calc('kodak_tri_x_400', 'kodak_d76_stock', 20, 0, { rotary: true, rotaryCompensation: 15 });
    check('B&W rotary 15% = 5.7375', approx(result.time, 6.75 * 0.85), String(result.time));
    check('rotary flag set', result.rotaryAdjusted === true);
}
{
    const { result } = calc('kodak_portra_400', 'kodak_flexicolor_c41', 37.8, 0, { rotary: true, rotaryCompensation: 15 });
    check('colour rotary not adjusted', approx(result.time, 3.25) && result.rotaryAdjusted === false, String(result.time));
}
console.log('Exact schedules and exclusions');
{
    const { result } = calc('kodak_portra_400', 'cinestill_c41_kit', 22, 0);
    check('CS41 22C normal = 50', approx(result.time, 50), JSON.stringify(result));
    check('CS41 basis is exact schedule', result.basis === 'exact_schedule', JSON.stringify(result));
    const excluded = calc('kodak_portra_400', 'cinestill_c41_kit', 22, 3).result;
    check('CS41 22C +3 is X (blocked)', typeof excluded.error === 'string' && /X|excluded/i.test(excluded.error), JSON.stringify(excluded));
    const push1 = calc('kodak_portra_400', 'cinestill_c41_kit', 24, 1).result;
    check('CS41 24C +1 = 50', approx(push1.time, 50), JSON.stringify(push1));
    const push2 = calc('kodak_portra_400', 'cinestill_c41_kit', 29.5, 2).result;
    check('CS41 29.5C +2 = 25', approx(push2.time, 25), JSON.stringify(push2));
    const missingTemp = calc('kodak_portra_400', 'cinestill_c41_kit', 25, 0).result;
    check('CS41 unlisted temperature rejected', typeof missingTemp.error === 'string', JSON.stringify(missingTemp));
    const missingStop = calc('kodak_portra_400', 'cinestill_c41_kit', 39, -2).result;
    check('CS41 unlisted -2 stop rejected', typeof missingStop.error === 'string', JSON.stringify(missingStop));
    const reusedPush = calc('kodak_portra_400', 'cinestill_c41_kit', 39, 1, { rollsDeveloped: 4 }).result;
    check('CS41 push with reused developer blocked', typeof reusedPush.error === 'string', JSON.stringify(reusedPush));
    const reusedNormal = calc('kodak_portra_400', 'cinestill_c41_kit', 39, 0, { rollsDeveloped: 4 }).result;
    check('CS41 normal reuse still applies +2%/roll', approx(reusedNormal.time, 3.78), JSON.stringify(reusedNormal));
}
{
    const { result } = calc('kodak_portra_400', 'kodak_flexicolor_c41', NaN, 0);
    check('NaN temperature rejected', typeof result.error === 'string', JSON.stringify(result));
    const { result: badPush } = calc('kodak_portra_400', 'kodak_flexicolor_c41', 37.8, 1.5);
    check('fractional stop rejected', typeof badPush.error === 'string', JSON.stringify(badPush));
    const { result: tmaxBad } = calc('kodak_tmax_400', 'kodak_d76_stock', 30, 0);
    check('B&W 30C greedy extrapolation blocked', typeof tmaxBad.error === 'string', JSON.stringify(tmaxBad));
}
console.log('Corrected database values');
{
    const expected = [
        ['kodak_d76_stock', 7.5], ['kodak_d76_1_1', 10.25], ['kodak_xtol_stock', 6.5],
        ['kodak_xtol_1_1', 9.25], ['kodak_hc110_b', 5.5], ['kodak_tmax_developer', 6.75],
    ];
    for (const [combo, minutes] of expected) {
        const { result } = calc('kodak_tmax_400', combo, 20, 0);
        check(`T-Max 400/${combo} normals`, approx(result.time, minutes), JSON.stringify(result));
    }
}
{
    const tetenal = db.developers.tetenal_e6_kit;
    check('Tetenal E-6 39C option removed', !Object.keys(tetenal.temperature_compensation || {}).includes('39') && Object.keys(tetenal.temperature_compensation || {}).length === 1, JSON.stringify(tetenal.temperature_compensation));
    check('Tetenal E-6 rotary adjustment is zero', getAgitationAdjustment({ type: 'slide' }, tetenal, true) === null);
    const { result: t39 } = calc('fuji_velvia_50', 'tetenal_e6_kit', 39, 0);
    check('Tetenal E-6 39C rejected', typeof t39.error === 'string', JSON.stringify(t39));
    const { result: t38 } = calc('fuji_velvia_50', 'tetenal_e6_kit', 38, 0);
    check('Tetenal E-6 38C normal = 6.25', approx(t38.time, 6.25), JSON.stringify(t38));
}
{
    const t = calc('kodak_portra_400', 'tetenal_c41_kit', 38, 1).result;
    check('Tetenal C-41 38C Push 1 = 3.75', approx(t.time, 3.75), JSON.stringify(t));
    const t30push = calc('kodak_portra_400', 'tetenal_c41_kit', 30, 1).result;
    check('Tetenal C-41 push blocked at 30C', typeof t30push.error === 'string', JSON.stringify(t30push));
    const t45 = calc('kodak_portra_400', 'tetenal_c41_kit', 45, 0).result;
    check('Tetenal C-41 45C normal = 2:00', approx(t45.time, 2.0), JSON.stringify(t45));
    const t45reuse = calc('kodak_portra_400', 'tetenal_c41_kit', 45, 0, { rollsDeveloped: 2 }).result;
    check('Tetenal C-41 45C reuse blocked (one-shot)', typeof t45reuse.error === 'string', JSON.stringify(t45reuse));
    const t38reuse = calc('kodak_portra_400', 'tetenal_c41_kit', 38, 0, { rollsDeveloped: 4 }).result;
    check('Tetenal C-41 38C band 2 = 3:30', approx(t38reuse.time, 3.5), JSON.stringify(t38reuse));
}
{
    const manual = calc('kodak_portra_400', 'unicolor_c41_kit', 38.9, 0).result;
    check('Unicolor C-41 hand 38.9C normal = 3:30', approx(manual.time, 3.5), JSON.stringify(manual));
    const rotary80 = calc('kodak_portra_400', 'unicolor_c41_kit', 26.7, 0, { rotary: true }).result;
    check('Unicolor C-41 rotary 80F = 14:15', approx(rotary80.time, 14.25), JSON.stringify(rotary80));
    const rotary104 = calc('kodak_portra_400', 'unicolor_c41_kit', 40, 0, { rotary: true }).result;
    check('Unicolor C-41 rotary 104F = 3:30', approx(rotary104.time, 3.5), JSON.stringify(rotary104));
    const manualPush = calc('kodak_portra_400', 'unicolor_c41_kit', 38.9, 1).result;
    check('Unicolor C-41 hand push +1 printed 4.40 = 4:24', approx(manualPush.time, 4.4), JSON.stringify(manualPush));
    const rotaryPush = calc('kodak_portra_400', 'unicolor_c41_kit', 40, 1, { rotary: true }).result;
    check('Unicolor C-41 rotary push not published (blocked)', typeof rotaryPush.error === 'string', JSON.stringify(rotaryPush));
    const rotaryManualTemp = calc('kodak_portra_400', 'unicolor_c41_kit', 38.9, 0, { rotary: true }).result;
    check('Unicolor C-41 rotary rejects 38.9C', typeof rotaryManualTemp.error === 'string', JSON.stringify(rotaryManualTemp));
}
{
    const bellini = db.developers.bellini_c41_kit;
    check('Bellini roll block = 4', bellini.roll_compensation.block === 4);
    const r4 = applyRollCompensation(3.25, bellini, 3, 38);
    const r5 = applyRollCompensation(3.25, bellini, 4, 38);
    check('Bellini first four rolls unchanged', approx(r4.time, 3.25));
    check('Bellini roll 5 gets +15s', approx(r5.time, 3.5), JSON.stringify(r5));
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
