import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    escapeHtml,
    resolveDeveloper,
    findDeveloperData,
    getTemperatureCompensation,
    getScheduleTemperatures,
    getScheduleAgitation,
    getPushFactors,
    resolveBaseTime,
    computeDevelopmentTime,
    getEffectiveRollRule,
    reuseError,
    applyRollCompensation,
    getMinimumConcentrateNote,
    getHighIsoReuseWarning,
    getShortTimeTip,
    getProvenanceBadge,
    getWithheldMessage,
    getCrossProcessGate,
    getMethodPushRestriction,
    getKitLoadState,
    getDeveloperEdition,
    parseDilutionRatio,
    computeDilutionMix,
    getShelfLifeStatus,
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
    check('Tri-X/D-76 24C exact schedule = 4.75 (F-4017)', approx(result.time, 4.75) && result.basis === 'exact_schedule', JSON.stringify(result));
    const { result: unpub } = calc('kodak_tri_x_400', 'kodak_d76_stock', 25, 0);
    check('Tri-X/D-76 unlisted 25C rejected', typeof unpub.error === 'string', JSON.stringify(unpub));
    const { result: unverified } = calc('ilford_hp5_plus', 'ilford_id11_stock', 24, 0);
    check('HP5/ID-11 stock 24C via Ilford chart = 5.25', approx(unverified.time, 5.25) && unverified.basis === 'exact_schedule', JSON.stringify(unverified));
    const { result: stillLocked } = calc('kentmere_400', 'kodak_hc110_b', 24, 0);
    check('Unverified B&W non-20C still blocked', typeof stillLocked.error === 'string', JSON.stringify(stillLocked));
    const { result: k400 } = calc('kentmere_400', 'kodak_d76_stock', 24, 0);
    check('Kentmere 400/D-76 stock 24C via Jul 2022 + Ilford chart = 6.5', approx(k400.time, 6.5) && k400.basis === 'exact_schedule', JSON.stringify(k400));
    const { result: k400_25 } = calc('kentmere_400', 'kodak_d76_stock', 25, 0);
    check('Kentmere 400/D-76 25C blocked (nomograph stops at 24C)', typeof k400_25.error === 'string', JSON.stringify(k400_25));
    const { result: k100 } = calc('kentmere_100', 'ilford_id11_stock', 24, 0);
    check('Kentmere 100/ID-11 stock 24C = 6.25', approx(k100.time, 6.25) && k100.basis === 'exact_schedule', JSON.stringify(k100));
    const { result: acros1 } = calc('fuji_acros_100', 'kodak_d76_stock', 24, 0);
    check('Acros original (2005 Data Guide)/D-76 24C = 5.25', approx(acros1.time, 5.25) && acros1.basis === 'exact_schedule', JSON.stringify(acros1));
    const { result: acrosHc } = calc('fuji_acros_100', 'kodak_hc110_b', 20, 0);
    check('Acros original/HC-110 B = 6:45 at EI 100 with EI 80 caveat', approx(acrosHc.time, 6.75) && /EI 80/.test(acrosHc.eiCaveat || '') && /2005/.test(acrosHc.source || ''), JSON.stringify(acrosHc));
    const { result: n400_id11 } = calc('fuji_neopan_400', 'ilford_id11_stock', 20, 2);
    check('Neopan 400/ID-11 stock +2 = 12.5 (Fuji p.4)', approx(n400_id11.time, 12.5), JSON.stringify(n400_id11));
    const { result: n400_mic26 } = calc('fuji_neopan_400', 'ilford_microphen_stock', 26, 0);
    check('Neopan 400/Microphen stock 26C NR blocked', typeof n400_mic26.error === 'string', JSON.stringify(n400_mic26));
    const n400 = db.films.fuji_neopan_400.developers.ilford_microphen_stock;
    check('26C stays available for published Neopan pushes', getScheduleTemperatures(db.developers.ilford_microphen, false, n400).includes(26));
    const tmax = db.films.kodak_tmax_100.developers.kodak_tmax_developer;
    check('entirely excluded 18C column omitted', !getScheduleTemperatures(db.developers.kodak_tmax_developer, false, tmax).includes(18));
    const desktop = { ...db.developers.ilford_microphen, allowed_push_temperatures_c: [] };
    check('desktop empty temperature restriction permits published push', calc('fuji_neopan_400', 'ilford_microphen_stock', 26, 1, { developer: desktop }).result.time === 3.5);
    const { result: n400_xm } = calc('fuji_neopan_400', 'kodak_xtol_stock', 20, 0);
    const { result: n400_xr } = calc('fuji_neopan_400', 'kodak_xtol_stock', 20, 0, { rotary: true, rotaryCompensation: 15 });
    check('Neopan 400/XTOL stock updated to Fujifilm 2007 sheet: 6:15 manual, no published rotary table', approx(n400_xm.time, 6.25) && n400_xm.basis === 'exact_schedule' && n400_xr.rotaryAdjusted === true && approx(n400_xr.time, 6.25 * 0.85), JSON.stringify([n400_xm, n400_xr]));
    const { result: n1600_d13 } = calc('fuji_neopan_1600', 'kodak_d76_1_3', 26, 0);
    check('Neopan 1600/D-76 1+3 26C = 10.5 (Fuji p.2)', approx(n1600_d13.time, 10.5), JSON.stringify(n1600_d13));
    const { result: n1600_mic22 } = calc('fuji_neopan_1600', 'ilford_microphen_stock', 22, 0);
    check('Neopan 1600/Microphen stock 22C NR blocked', typeof n1600_mic22.error === 'string', JSON.stringify(n1600_mic22));
    const { result: n1600_x11r } = calc('fuji_neopan_1600', 'kodak_xtol_1_1', 20, 0, { rotary: true, rotaryCompensation: 15 });
    check('Neopan 1600/XTOL 1+1 rotary 20C = 6.25 (J-109 p.9)', approx(n1600_x11r.time, 6.25) && n1600_x11r.rotaryAdjusted === false, JSON.stringify(n1600_x11r));
    const { result: d400_x } = calc('ilford_delta_400', 'kodak_xtol_stock', 20, 0);
    check('Delta 400/XTOL stock 20C = 7.5 (Ilford Dec 2018 chart)', approx(d400_x.time, 7.5), JSON.stringify(d400_x));
    const { result: panf_xr } = calc('ilford_panf_plus_50', 'kodak_xtol_stock', 20, 0, { rotary: true, rotaryCompensation: 15 });
    check('Pan F Plus/XTOL rotary 20C = 5.5 (J-109 p.9)', approx(panf_xr.time, 5.5) && panf_xr.rotaryAdjusted === false, JSON.stringify(panf_xr));
    const { result: bwxx_d13_22 } = calc('cinestill_bwxx', 'kodak_d76_1_3', 22, 0);
    const { result: bwxx_d13_20 } = calc('cinestill_bwxx', 'kodak_d76_1_3', 20, 0);
    check('BwXX/D-76 1+3 is 20:00 @ 22C (20C blocked)', approx(bwxx_d13_22.time, 20.0) && typeof bwxx_d13_20.error === 'string', JSON.stringify([bwxx_d13_22, bwxx_d13_20]));
    const { result: bwxx_i13_22 } = calc('cinestill_bwxx', 'ilford_id11_1_3', 22, 0);
    check('BwXX/ID-11 1+3 is 16:00 @ 22C', approx(bwxx_i13_22.time, 16.0), JSON.stringify(bwxx_i13_22));
    const { result: panfPush } = calc('ilford_panf_plus_50', 'ilford_id11_stock', 20, 1);
    check('Pan F Plus 50 +1 push rejected (stops at EI 64)', typeof panfPush.error === 'string', JSON.stringify(panfPush));
    const { result: d3200 } = calc('ilford_delta_3200', 'ilford_ddx_1_4', 24, 0);
    check('Delta 3200/DD-X 24C uses official p.4 value = 7.0', approx(d3200.time, 7.0), JSON.stringify(d3200));
}
{
    const { result: tm100m } = calc('kodak_tmax_100', 'kodak_d76_stock', 20, 0);
    const { result: tm100r } = calc('kodak_tmax_100', 'kodak_d76_stock', 20, 0, { rotary: true, rotaryCompensation: 15 });
    check('T-Max 100/D-76 manual 20C = 6.5 (F-4016 p.3)', approx(tm100m.time, 6.5), JSON.stringify(tm100m));
    check('T-Max 100/D-76 rotary 20C = 6.25 without extra % (F-4016 p.4)', approx(tm100r.time, 6.25) && tm100r.rotaryAdjusted === false, JSON.stringify(tm100r));
    const { result: tm100d11r } = calc('kodak_tmax_100', 'kodak_d76_1_1', 20, 0, { rotary: true });
    check('T-Max 100/D-76 1+1 rotary omitted in F-4016 (blocked)', typeof tm100d11r.error === 'string', JSON.stringify(tm100d11r));
}
{
    const { result: p3200 } = calc('kodak_tmax_p3200', 'kodak_tmax_developer', 27, 0);
    check('P3200/T-Max Dev 27C EI3200 = 8.0 (F-4001)', approx(p3200.time, 8.0), JSON.stringify(p3200));
    const { result: p3200d76 } = calc('kodak_tmax_p3200', 'kodak_d76_stock', 20, 2);
    check('P3200/D-76 EI12500 (+2) blocked (stops at EI6400)', typeof p3200d76.error === 'string', JSON.stringify(p3200d76));
    const { result: acros2 } = calc('fuji_acros_ii_100', 'kodak_d76_stock', 26, 0);
    check('Acros II/D-76 26C = 4.5 with short-time warning', approx(acros2.time, 4.5) && !!acros2.warning, JSON.stringify(acros2));
}
{
    const { result: ue6m } = calc('fuji_provia_100f', 'unicolor_e6_kit', 37.8, 0);
    check('Unicolor E-6 hand 100F = 6.5', approx(ue6m.time, 6.5), JSON.stringify(ue6m));
    const { result: ue6r } = calc('fuji_provia_100f', 'unicolor_e6_kit', 26.7, 0, { rotary: true });
    check('Unicolor E-6 rotary 80F = 20.5', approx(ue6r.time, 20.5), JSON.stringify(ue6r));
    const { result: ue6w } = calc('fuji_provia_100f', 'unicolor_e6_kit', 21.1, 0);
    check('Unicolor E-6 70F warns about density/color shift', approx(ue6w.time, 26) && /70°F/i.test(ue6w.warning || ''), JSON.stringify(ue6w));
    const { result: ue6r2 } = calc('fuji_provia_100f', 'unicolor_e6_kit', 40.6, 0, { rotary: true, rollsDeveloped: 2, previousRuns: 1 });
    check('Unicolor E-6 rotary reuse +4% compound (2 rolls) = 6.76', approx(ue6r2.time, 6.5 * 1.04, 1e-6), JSON.stringify(ue6r2));
    const { result: ue6r4 } = calc('fuji_provia_100f', 'unicolor_e6_kit', 40.6, 0, { rotary: true, rollsDeveloped: 4, previousRuns: 2 });
    check('Unicolor E-6 rotary reuse +4% compound (4 rolls) = 7.0304', approx(ue6r4.time, 6.5 * 1.04 * 1.04, 1e-6), JSON.stringify(ue6r4));
    const { result: te6Use2 } = calc('fuji_provia_100f', 'tetenal_e6_kit', 38, 0, { rollsDeveloped: 4, volumeMl: 1000 });
    check('Tetenal E-6 1L use 2 FD = 6:30', approx(te6Use2.time, 6.5), JSON.stringify(te6Use2));
    const { result: te6_500 } = calc('fuji_provia_100f', 'tetenal_e6_kit', 38, 0, { rollsDeveloped: 2, volumeMl: 500 });
    const reused = (rollsDeveloped, previousRuns) => calc('fuji_provia_100f', 'unicolor_e6_kit', 37.8, 0, { rollsDeveloped, previousRuns }).result;
    check('Unicolor uses runs independently of roll count', approx(reused(2, 2).time, 6.5 * 1.04 ** 2) && approx(reused(1, 1).time, ue6r2.time));
    check('Unicolor rejects missing or invalid run counts', [undefined, 0, 1.5, 3].every(runs => !!reused(2, runs).error));
    check('Unicolor honours 960 mL 8-roll rating', reused(7, 4).time > 0 && !!reused(8, 4).error);
    for (const [stop, volumeMl, limit] of [[1, 500, 4], [2, 500, 3]]) {
        const push = rollsDeveloped => calc('fuji_provia_100f', 'tetenal_e6_kit', 38, stop, { rollsDeveloped, volumeMl }).result;
        check(`Tetenal E-6 +${stop} at ${volumeMl}mL: last supported roll ${limit}`, push(limit - 1).time > 0 && !!push(limit).error);
    }
    for (const [volumeMl, block, max] of [[250,1,3],[330,2,4],[500,2,6],[660,3,8],[750,3,9],[1000,4,12]]) {
        const testRoll = (temp, stop, rollsDeveloped) => calc('fuji_provia_100f', 'tetenal_e6_kit', temp, stop, { rollsDeveloped, volumeMl }).result;
        for (const [temp, stop] of [[38,0],[31,-2],[29,-3]]) {
            const times = Array.from({length:max}, (_, i) => testRoll(temp, stop, i).time);
            check(`Tetenal ${volumeMl} mL ${temp}°C use groups and limit`, times.every((t,i) => t === 6.25 + 0.25 * Math.floor(i/block)) && !!testRoll(temp,stop,max).error, JSON.stringify(times));
        }
        if (volumeMl !== 500) check(`No inferred push capacity at ${volumeMl} mL`, testRoll(38,1,0).time === 8.25 && !!testRoll(38,1,1).error);
    }
    check('Tetenal Pull 3 requires 29°C', !!calc('fuji_provia_100f','tetenal_e6_kit',31,-3).result.error);
    check('Kodak has no Pull 3', !!calc('fuji_provia_100f','kodak_e6_kit',38,-3).result.error);
    check('Tetenal E-6 500mL use 2 FD = 6:30', approx(te6_500.time, 6.5), JSON.stringify(te6_500));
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
    check('E100/Kodak E-6 +1 = 8:00 without sink-line adjustment', approx(result.time, 8), String(result.time));
    for (const film of Object.values(db.films).filter(f => f.type === 'slide')) {
        const baseData = film.developers.kodak_e6_kit;
        const normal = computeDevelopmentTime({film, baseData, developer: db.developers.kodak_e6_kit, temperature:38, pushPull:0});
        check(`${film.name} TI2443 small tank 6:00 at 38°C`, normal.time === 6 && baseData.first_dev_temp_c === 38 && baseData.temperature_tolerance_c === 0.3);
    }
    const { result: rotaryResult } = calc('kodak_ektachrome_e100', 'kodak_e6_kit', 37.8, 1, { rotary: true });
    check('E100/Kodak E-6 +1 rotary withheld (no published rotary Push 1 sequence)',
        /rotary Push 1 sequence is withheld/.test(rotaryResult.error || ''), JSON.stringify(rotaryResult));
    const { result: rotaryNormal } = calc('kodak_ektachrome_e100', 'kodak_e6_kit', 37.8, 0, { rotary: true });
    check('E100/Kodak E-6 Normal rotary = 6:00 First Developer', approx(rotaryNormal.time, 6), JSON.stringify(rotaryNormal));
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
    check('exact schedule refuses opt-in estimate override', typeof est.error === 'string', JSON.stringify(est));
}
{
    const { result } = calc('fomapan_100', 'kodak_d76_1_3', 20, 1);
    check('Fomapan 100/D-76 1+3 +1 blocked without published time', typeof result.error === 'string', JSON.stringify(result));
    const { result: exactNormal } = calc('fomapan_100', 'kodak_d76_1_3', 20, 0);
    check('Fomapan 100/D-76 1+3 exact 20°C time = 15:30', approx(exactNormal.time, 15.5) && exactNormal.basis === 'exact_schedule', JSON.stringify(exactNormal));
    const { result: est } = calc('fomapan_100', 'kodak_d76_1_3', 20, 1, { allowEstimated: true });
    check('Fomapan exact schedule refuses opt-in estimate override', typeof est.error === 'string', JSON.stringify(est));
}
{
    const { result: rodM } = calc('kodak_tri_x_400', 'adox_rodinal_1_25', 20, 0);
    const { result: rodR } = calc('kodak_tri_x_400', 'adox_rodinal_1_25', 20, 0, { rotary: true, rotaryCompensation: 15 });
    const { result: rod24 } = calc('kodak_tri_x_400', 'adox_rodinal_1_25', 24, 0);
    check('Tri-X/Rodinal 1+25 Agfa tank = 7.0', approx(rodM.time, 7.0), JSON.stringify(rodM));
    check('Tri-X/Rodinal 1+25 obsolete drum table removed (rotary blocked)', typeof rodR.error === 'string', JSON.stringify(rodR));
    check('Tri-X/Rodinal 1+25 24C blocked (20C only sheet)', typeof rod24.error === 'string', JSON.stringify(rod24));
    const { result: f100r } = calc('fomapan_100', 'adox_rodinal_1_25', 20, 0);
    const { result: f400r } = calc('fomapan_400', 'adox_rodinal_1_25', 20, 0);
    check('Fomapan 100/R09 1+25 = 4.0 (Foma catalogue) with short-time warning', approx(f100r.time, 4.0) && !!f100r.warning, JSON.stringify(f100r));
    check('Fomapan 400/R09 1+25 = 6.0 (Foma catalogue Fomadon R09)', approx(f400r.time, 6.0) && f400r.basis === 'exact_schedule', JSON.stringify(f400r));
}
{
    const { result } = calc('kentmere_400', 'kodak_hc110_b', 20, 0, { rotary: true, rotaryCompensation: 15 });
    check('B&W rotary 15% override on unscheduled combo', approx(result.time, result.baseTime * 0.85), String(result.time));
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
    const reused500 = calc('kodak_portra_400', 'cinestill_c41_kit', 39, 0, { rollsDeveloped: 4, volumeMl: 500 }).result;
    check('CS41 500mL reuse applies +4%/roll', approx(reused500.time, 3.5 * 1.16), JSON.stringify(reused500));
    const reused2000 = calc('kodak_portra_400', 'cinestill_c41_kit', 39, 0, { rollsDeveloped: 4, volumeMl: 2000 }).result;
    check('CS41 2L reuse applies +1%/roll', approx(reused2000.time, 3.5 * 1.04), JSON.stringify(reused2000));
}
{
    const { result } = calc('kodak_portra_400', 'kodak_flexicolor_c41', NaN, 0);
    check('NaN temperature rejected', typeof result.error === 'string', JSON.stringify(result));
    const { result: badPush } = calc('kodak_portra_400', 'kodak_flexicolor_c41', 37.8, 1.5);
    check('fractional stop rejected', typeof badPush.error === 'string', JSON.stringify(badPush));
    const { result: tmaxBad } = calc('kodak_tmax_400', 'kodak_d76_stock', 30, 0);
    check('T-Max 400/D-76 30C outside F-4043 table (blocked)', typeof tmaxBad.error === 'string', JSON.stringify(tmaxBad));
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
    const { result: tPull2Ok } = calc('fuji_velvia_50', 'tetenal_e6_kit', 31, -2);
    check('Tetenal E-6 Pull 2 @ 31C = 6:15', approx(tPull2Ok.time, 6.25), JSON.stringify(tPull2Ok));
    const { result: tPull2Bad } = calc('fuji_velvia_50', 'tetenal_e6_kit', 38, -2);
    check('Tetenal E-6 Pull 2 @ 38C rejected (requires 31C)', typeof tPull2Bad.error === 'string', JSON.stringify(tPull2Bad));
    const { result: be6 } = calc('kodak_ektachrome_e100', 'bellini_e6_kit', 38, 0);
    check('Bellini E-6 6-Bath fresh = 6:00', approx(be6.time, 6.0), JSON.stringify(be6));
    const { result: be6Band2 } = calc('kodak_ektachrome_e100', 'bellini_e6_kit', 38, 0, { rollsDeveloped: 6 });
    check('Bellini E-6 6-Bath rolls 7-12 = 6:30', approx(be6Band2.time, 6.5), JSON.stringify(be6Band2));
    const { result: foma30 } = calc('fomapan_100', 'kodak_d76_stock', 30, 0);
    const { result: foma25 } = calc('fomapan_100', 'kodak_d76_stock', 25, 0);
    check('Fomapan 100/D-76 30C = 3:00 and 25C blocked', approx(foma30.time, 3.0) && typeof foma25.error === 'string', JSON.stringify([foma30, foma25]));
}
{
    const t = calc('kodak_portra_400', 'tetenal_c41_kit', 38, 1, {rotary:true}).result;
    check('Tetenal C-41 rotary table unavailable for inversion', !!calc('kodak_portra_400', 'tetenal_c41_kit', 38, 0).result.error);
    check('Tetenal C-41 push and reuse are not stacked', !!calc('kodak_portra_400', 'tetenal_c41_kit', 38, 1, {rollsDeveloped:4, rotary:true}).result.error);
    for (const [key, combo] of Object.entries(db.films.harman_phoenix_200.developers)) {
        const normal = calc('harman_phoenix_200', key, combo.developer_temp_c, 0, {rotary:key === 'tetenal_c41_kit'}).result;
        const push = calc('harman_phoenix_200', key, combo.developer_temp_c, 1).result;
        check(`Phoenix 200 ${key}: normal allowed, positive push withheld`, normal.time > 0 && /not recommended/.test(push.error));
    }
    check('Tetenal C-41 38C Push 1 = 3.75', approx(t.time, 3.75), JSON.stringify(t));
    const t30push = calc('kodak_portra_400', 'tetenal_c41_kit', 30, 1, {rotary:true}).result;
    check('Tetenal C-41 push blocked at 30C', typeof t30push.error === 'string', JSON.stringify(t30push));
    const t45 = calc('kodak_portra_400', 'tetenal_c41_kit', 45, 0, {rotary:true}).result;
    check('Tetenal C-41 45C normal = 2:00', approx(t45.time, 2.0), JSON.stringify(t45));
    const t45reuse = calc('kodak_portra_400', 'tetenal_c41_kit', 45, 0, { rotary:true, rollsDeveloped: 2 }).result;
    check('Tetenal C-41 45C reuse blocked (one-shot)', typeof t45reuse.error === 'string', JSON.stringify(t45reuse));
    const t38reuse = calc('kodak_portra_400', 'tetenal_c41_kit', 38, 0, { rotary:true, rollsDeveloped: 4 }).result;
    check('Tetenal C-41 38C band 2 = 3:30', approx(t38reuse.time, 3.5), JSON.stringify(t38reuse));
    const t38_500 = calc('kodak_portra_400', 'tetenal_c41_kit', 38, 0, { rotary:true, rollsDeveloped: 2, volumeMl: 500 }).result;
    check('Tetenal C-41 500mL band 2 (roll 3) = 3:30', approx(t38_500.time, 3.5), JSON.stringify(t38_500));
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
    check('CineStill label', roll.comp?.label === '+6% for 3 rolls (1000 mL)', roll.comp?.label);
}
{
    const tetenal = db.developers.tetenal_c41_kit;
    const roll = applyRollCompensation(3.25, tetenal, 4, 38);
    check('Tetenal +15s per 4 rolls', approx(roll.time, 3.25 + 0.25), String(roll.time));
    check('no roll compensation at unpublished temp', applyRollCompensation(3.25, tetenal, 4, 35).comp === null);
}
{
    const id11 = db.developers.ilford_id11;
    const hp5 = db.films.ilford_hp5_plus.developers;
    const rule = getEffectiveRollRule(id11, null, hp5.ilford_id11_stock, 0);
    check('Ilford ID-11 stock 1 L reuse supports 10 films', rule?.max_rolls === 10 && rule?.rated_rolls === 10, JSON.stringify(rule));
    const r1 = applyRollCompensation(7.5, id11, 1, 20, null, hp5.ilford_id11_stock);
    const r9 = applyRollCompensation(7.5, id11, 9, 20, null, hp5.ilford_id11_stock);
    check('ID-11 stock film 2 = +10%', approx(r1.time, 8.25) && r1.comp?.label === '+10% for 1 roll', JSON.stringify(r1));
    check('ID-11 stock film 10 = +90%', approx(r9.time, 7.5 * 1.9), JSON.stringify(r9));
    check('ID-11 stock 11th film blocked', /up to 10 rolls/.test(reuseError(rule, 10, null, 0) || ''));
    check('ID-11 1+1 is one-shot (no reuse rule)', getEffectiveRollRule(id11, null, hp5.ilford_id11_1_1, 0) === null);
    const perceptol = db.developers.ilford_perceptol;
    const percRule = getEffectiveRollRule(perceptol, null, hp5.ilford_perceptol_stock, 0);
    check('Perceptol stock 1 L reuses max 4 films', percRule?.max_rolls === 4 && /up to 4 rolls/.test(reuseError(percRule, 4, null, 0) || ''));
    const p3 = applyRollCompensation(12, perceptol, 3, 20, null, hp5.ilford_perceptol_stock);
    check('Perceptol stock film 4 = +30%', approx(p3.time, 12 * 1.3), JSON.stringify(p3));
    const ddx = db.developers.ilford_ddx;
    const ddx1 = applyRollCompensation(9, ddx, 1, 20);
    check('DD-X 1+4 reuse film 2 = +10%', approx(ddx1.time, 9.9) && ddx1.comp?.label === '+10% for 1 roll', JSON.stringify(ddx1));
    check('DD-X reuse capped at 10 films per litre', /up to 10 rolls/.test(reuseError(getEffectiveRollRule(ddx, null, hp5.ilford_ddx_1_4, 0), 10, null, 0) || ''));
    check('DD-X push with reused developer blocked', /does not recommend reused/.test(calc('ilford_hp5_plus', 'ilford_ddx_1_4', 20, 1, { rollsDeveloped: 1 }).result.error || ''));
    check('ID-11 push with stock reuse blocked', /does not recommend reused/.test(calc('ilford_hp5_plus', 'ilford_id11_stock', 20, 1, { rollsDeveloped: 1 }).result.error || ''));
    check('DD-X undiluted stock dilution removed', !ddx.dilutions.stock && !!ddx.capacity_note);
    check('Ilfosol 3 official concentrate/storage metadata', db.developers.ilford_ilfosol_3.stock_life_months === 24 && db.developers.ilford_ilfosol_3.working_life_hours === 24 && db.developers.ilford_ilfosol_3.shelf_life.half_weeks === 17);
}

console.log('E-6 agitation adjustment');
{
    const dev = db.developers.kodak_e6_kit;
    check('Kodak E-6 small tank 0s', getAgitationAdjustment({ type: 'slide' }, dev, false) === null);
    check('Kodak E-6 rotary 0s', getAgitationAdjustment({ type: 'slide' }, dev, true) === null);
}

console.log('Safety rules, Fuji D-76 reuse & provenance');
{
    check('Rodinal 1+50 min concentrate note', /5 mL/.test(getMinimumConcentrateNote(db.developers.adox_rodinal, 'adox_rodinal_1_50') || ''));
    check('XTOL 1+1 min stock note', /100 mL/.test(getMinimumConcentrateNote(db.developers.kodak_xtol, 'kodak_xtol_1_1') || ''));
    check('D-76 1+1 2-roll +10% note', /\+10%/.test(getMinimumConcentrateNote(db.developers.kodak_d76, 'kodak_d76_1_1') || ''));
    check('HC-110 B tank capacity note', /5 roll equivalents/.test(getMinimumConcentrateNote(db.developers.kodak_hc110, 'kodak_hc110_b') || ''));
    const tc41 = db.developers.tetenal_c41_kit;
    check('Tetenal C-41 ISO 400 warns by runs from first reuse', /3 development runs/.test(getHighIsoReuseWarning(db.films.kodak_portra_400, tc41, 1, 1000) || ''));
    check('Tetenal C-41 ISO 400 fresh', getHighIsoReuseWarning(db.films.kodak_portra_400, tc41, 0, 1000) === null);
    check('Tetenal C-41 ISO 160 no high-ISO warn', getHighIsoReuseWarning(db.films.kodak_portra_160, tc41, 12, 1000) === null);
    check('Tetenal C-41 ISO 400 no inferred half-litre roll cap', /per litre/.test(getHighIsoReuseWarning(db.films.kodak_portra_400, tc41, 6, 500) || ''));
    check('shortTimeTip suggests B/E for HC-110 A', /Dilution B/.test(getShortTimeTip({ type: 'black_white' }, 'kodak_hc110_a', 2.5) || ''));
    check('shortTimeTip null at 7.5 min', getShortTimeTip({ type: 'black_white' }, 'kodak_hc110_a', 7.5) === null);
    check('Matrix alone cannot certify a PDF', getProvenanceBadge('exact_schedule').label === 'Schedule table');
    check('provenanceBadge stored_time = Community Starting Point', getProvenanceBadge('stored_time').label === 'Community Starting Point');
    check('Single-value colour kit standards are starting points', getProvenanceBadge('stored_time', 'color_negative').label === 'Kit starting point');
    check('provenanceBadge estimated = Estimated', getProvenanceBadge('estimated').label === 'Estimated');
    const acrosR0 = calc('fuji_acros_100', 'kodak_d76_stock', 20, 0, { rollsDeveloped: 0 }).result;
    const acrosR2 = calc('fuji_acros_100', 'kodak_d76_stock', 20, 0, { rollsDeveloped: 2 }).result;
    const acrosR9 = calc('fuji_acros_100', 'kodak_d76_stock', 20, 0, { rollsDeveloped: 9 }).result;
    const acros24 = calc('fuji_acros_100', 'kodak_d76_stock', 24, 0, { rollsDeveloped: 9 }).result;
    check('Acros original D-76 (1L) roll 1 = 7:15', approx(acrosR0.time, 7.25), JSON.stringify(acrosR0));
    check('Acros original D-76 (1L) roll 3 = 7:45', approx(acrosR2.time, 7.75), JSON.stringify(acrosR2));
    check('Acros original D-76 (1L) roll 10 = 9:30', approx(acrosR9.time, 9.5), JSON.stringify(acrosR9));
    check('Acros D-76 reuse table skipped at 24C', approx(acros24.time, 5.25), JSON.stringify(acros24));
    const n400R4 = calc('fuji_neopan_400', 'kodak_d76_stock', 20, 0, { rollsDeveloped: 4 }).result;
    const n400R7 = calc('fuji_neopan_400', 'kodak_d76_stock', 20, 0, { rollsDeveloped: 7 }).result;
    check('Neopan 400 D-76 (1L) roll 5 = 8:00', approx(n400R4.time, 8.0), JSON.stringify(n400R4));
    check('Neopan 400 D-76 (1L) roll 8 = 8:30', approx(n400R7.time, 8.5), JSON.stringify(n400R7));
    const n1600R6 = calc('fuji_neopan_1600', 'kodak_d76_stock', 20, 0, { rollsDeveloped: 6 }).result;
    const n1600R9 = calc('fuji_neopan_1600', 'kodak_d76_stock', 20, 0, { rollsDeveloped: 9 }).result;
    check('Neopan 1600 D-76 (1L) roll 7 = 8:30', approx(n1600R6.time, 8.5), JSON.stringify(n1600R6));
    check('Neopan 1600 D-76 (1L) roll 10 = 9:00', approx(n1600R9.time, 9.0), JSON.stringify(n1600R9));
    const hcAcros = calc('fuji_acros_100', 'kodak_hc110_b', 20, 0).result;
    check('Acros HC-110 B exposes EI 80 caveat', /EI 80/.test(hcAcros.eiCaveat || ''), JSON.stringify(hcAcros));
}

{
    const d76 = db.developers.kodak_d76;
    const triX = db.films.kodak_tri_x_400.developers;
    const d76Rule = getEffectiveRollRule(d76, null, triX.kodak_d76_stock, 0);
    check('D-76 stock reuse is per US gallon (16 rolls)', d76Rule?.max_rolls === 16 && d76Rule?.block === 4 && d76.default_volume_ml === 3785, JSON.stringify(d76Rule));
    const d76r3 = applyRollCompensation(6.75, d76, 3, 20, null, triX.kodak_d76_stock);
    const d76r4 = applyRollCompensation(6.75, d76, 4, 20, null, triX.kodak_d76_stock);
    const d76r8 = applyRollCompensation(6.75, d76, 8, 20, null, triX.kodak_d76_stock);
    check('D-76 stock rolls 1–4 unchanged', approx(d76r3.time, 6.75), JSON.stringify(d76r3));
    check('D-76 stock +15% after 4 prior rolls', approx(d76r4.time, 6.75 * 1.15), JSON.stringify(d76r4));
    check('D-76 stock +30% after 8 prior rolls (additive)', approx(d76r8.time, 6.75 * 1.30), JSON.stringify(d76r8));
    check('D-76 stock 17th roll blocked', /up to 16 rolls/.test(reuseError(d76Rule, 16, null, 0) || ''));
    check('D-76 1+1 does not inherit stock reuse', getEffectiveRollRule(d76, null, triX.kodak_d76_1_1, 0) === null);
    check('D-76 1+3 does not inherit stock reuse', getEffectiveRollRule(d76, null, triX.kodak_d76_1_3, 0) === null);

    const xtol = db.developers.kodak_xtol;
    const xtolStock = { dilution: 'stock' };
    const xtolRule = getEffectiveRollRule(xtol, null, xtolStock, 0);
    check('XTOL stock reuse is 15 rolls per litre', xtolRule?.max_rolls === 15 && xtolRule?.block === 5 && xtolRule?.compounding === true, JSON.stringify(xtolRule));
    const x5 = applyRollCompensation(7, xtol, 5, 20, null, xtolStock);
    const x10 = applyRollCompensation(7, xtol, 10, 20, null, xtolStock);
    check('XTOL stock rolls 1–5 unchanged, roll 6 = +15%', approx(x5.time, 7 * 1.15), JSON.stringify(x5));
    check('XTOL stock roll 11 = ×1.3225 (compounded +15%)', approx(x10.time, 7 * 1.3225), JSON.stringify(x10));
    check('XTOL stock 16th roll blocked', /up to 15 rolls/.test(reuseError(xtolRule, 15, null, 0) || ''));
    check('XTOL 1:1 does not inherit stock reuse', getEffectiveRollRule(xtol, null, { dilution: '1:1' }, 0) === null);
    const xLive = calc('kodak_tri_x_400', 'kodak_xtol_stock', 20, 0, { rollsDeveloped: 5 }).result;
    check('XTOL stock live calculation roll 6 applies +15%', approx(xLive.time, calc('kodak_tri_x_400', 'kodak_xtol_stock', 20, 0).result.time * 1.15), JSON.stringify(xLive));

    const tmax = db.developers.kodak_tmax_developer;
    const triXTmax = db.films.kodak_tri_x_400.developers.kodak_tmax_developer;
    const tmaxRule = getEffectiveRollRule(tmax, null, triXTmax, 0);
    check('T-Max Developer reuse is 48 rolls per US gallon', tmaxRule?.max_rolls === 48 && tmaxRule?.block === 16 && tmaxRule?.seconds_per_block === 60 && tmax.default_volume_ml === 3785, JSON.stringify(tmaxRule));
    const t15 = applyRollCompensation(5.75, tmax, 15, 20, null, triXTmax);
    const t16 = applyRollCompensation(5.75, tmax, 16, 20, null, triXTmax);
    const t32 = applyRollCompensation(5.75, tmax, 32, 20, null, triXTmax);
    check('T-Max Developer rolls 1–16 unchanged', approx(t15.time, 5.75), JSON.stringify(t15));
    check('T-Max Developer roll 17 = +1:00', approx(t16.time, 6.75), JSON.stringify(t16));
    check('T-Max Developer roll 33 = +2:00', approx(t32.time, 7.75), JSON.stringify(t32));
    check('T-Max Developer roll 49 blocked', /up to 48 rolls/.test(reuseError(tmaxRule, 48, null, 0) || ''));
    check('T-Max Developer push with reuse blocked', /does not recommend reused/.test(calc('kodak_tri_x_400', 'kodak_tmax_developer', 20, 1, { rollsDeveloped: 1 }).result.error || ''));
    check('T-Max Developer push fresh still allowed', !calc('kodak_tri_x_400', 'kodak_tmax_developer', 20, 1).result.error);
    check('T-Max Developer sheet-film restriction noted', /sheet film/i.test(tmax.capacity_note) && /sheet film/i.test(tmax.description));
    check('Kodak shelf-life updates: HC-110 & T-Max working solution', db.developers.kodak_hc110.shelf_life.full_weeks === 26 && db.developers.kodak_hc110.shelf_life.half_weeks === 8 && tmax.shelf_life.full_weeks === 26 && tmax.shelf_life.half_weeks === 8);
}

console.log('Bellini C-41 edition rules');
{
    const dev = db.developers.bellini_c41_kit;
    const s02 = getDeveloperEdition(dev, 's02_135_24');
    const s03 = getDeveloperEdition(dev, 's03_135_36');
    const s04 = getDeveloperEdition(dev, 's04_135_36');
    check('Bellini default S02 = 4-roll bands, 16 × 135-24', getDeveloperEdition(dev).edition.id === 's02_135_24' && s02.roll_compensation.block === 4 && s02.roll_compensation.max_rolls === 16);
    check('Bellini S03 = 4-roll bands, 16 × 135-36', s03.roll_compensation.block === 4 && s03.roll_compensation.max_rolls === 16);
    check('Bellini S04 = 3-roll bands, 12 × 135-36', s04.roll_compensation.block === 3 && s04.roll_compensation.max_rolls === 12 && s04.roll_compensation.rated_rolls === 12);
    const baseOpts = { temperature: 38, rollsDeveloped: 3 };
    const dDefault = calc('kodak_portra_400', 'bellini_c41_kit', 38, 0, baseOpts).result;
    const dS04 = calc('kodak_portra_400', 'bellini_c41_kit', 38, 0, { ...baseOpts, editionId: 's04_135_36' }).result;
    check('Bellini roll 4 stays 3:15 on 4-band editions, becomes 3:30 on S04 3-band', approx(dDefault.time, 3.25) && approx(dS04.time, 3.5), JSON.stringify([dDefault.time, dS04.time]));
    const dS04_7 = calc('kodak_portra_400', 'bellini_c41_kit', 38, 0, { temperature: 38, rollsDeveloped: 6, editionId: 's04_135_36' }).result;
    check('Bellini S04 roll 7 = 3:45', approx(dS04_7.time, 3.75), JSON.stringify(dS04_7));
    const dS04_full = calc('kodak_portra_400', 'bellini_c41_kit', 38, 0, { temperature: 38, rollsDeveloped: 12, editionId: 's04_135_36' }).result;
    const dS02_full = calc('kodak_portra_400', 'bellini_c41_kit', 38, 0, { temperature: 38, rollsDeveloped: 12 }).result;
    check('Bellini S04 13th roll blocked; S02 13th roll = 4:00', /up to 12 rolls/.test(dS04_full.error || '') && approx(dS02_full.time, 4.0), JSON.stringify([dS04_full.error, dS02_full.time]));
}

console.log('Tetenal E-6 load, simultaneous-use and film-format rules');
{
    const dev = db.developers.tetenal_e6_kit;
    const film = db.films.fuji_provia_100f;
    const combo = film.developers.tetenal_e6_kit;
    const run = (opts = {}) => computeDevelopmentTime({ film, developer: dev, baseData: combo, temperature: 38, pushPull: 0, filmFormat: '135-36', ...opts });
    const l500a = getKitLoadState(dev, { volumeMl: 500, rollsDeveloped: 0, rollsInRun: 2, filmFormat: '135-36' });
    check('Tetenal E-6 500 mL films 1+2 together allowed 1-shot', l500a.error === null && l500a.bandIndex === 0, JSON.stringify(l500a));
    const r500a = run({ volumeMl: 500, rollsDeveloped: 0, rollsInRun: 2 });
    check('Tetenal E-6 500 mL 2 together FD 6:15', approx(r500a.time, 6.25), JSON.stringify(r500a));
    const span = getKitLoadState(dev, { volumeMl: 500, rollsDeveloped: 1, rollsInRun: 2, filmFormat: '135-36' });
    check('Tetenal E-6 500 mL 1 prior + 2 now spans tiers → withheld', /span use tier/.test(span.error || ''), JSON.stringify(span));
    const r500b = run({ volumeMl: 500, rollsDeveloped: 2, rollsInRun: 2 });
    check('Tetenal E-6 500 mL 2 prior + 2 now = 2nd use (FD 6:30)', approx(r500b.time, 6.5), JSON.stringify(r500b));
    const l250 = getKitLoadState(dev, { volumeMl: 250, rollsDeveloped: 0, rollsInRun: 2, filmFormat: '135-36' });
    check('Tetenal E-6 250 mL films 1 & 2 together uses 2nd-use exception', l250.error === null && l250.bandIndex === 1 && /2nd-use/.test(l250.note || ''), JSON.stringify(l250));
    const r250 = run({ volumeMl: 250, rollsDeveloped: 0, rollsInRun: 2 });
    check('Tetenal E-6 250 mL together FD 6:30 and warns 2nd-use schedule', approx(r250.time, 6.5) && /2nd-use/.test(r250.warning || ''), JSON.stringify(r250));
    const r250span = run({ volumeMl: 250, rollsDeveloped: 1, rollsInRun: 2 });
    check('Tetenal E-6 250 mL 1 prior + 2 now spans tiers → withheld', /span use tier/.test(r250span.error || ''), JSON.stringify(r250span));
    const r330a = run({ volumeMl: 330, rollsDeveloped: 0, rollsInRun: 2 });
    const r330b = run({ volumeMl: 330, rollsDeveloped: 2, rollsInRun: 2 });
    const r330c = run({ volumeMl: 330, rollsDeveloped: 4, rollsInRun: 1 });
    check('Tetenal E-6 330 mL 2 together 1-shot 6:15; next 2 2nd use 6:30; 5th roll blocked',
        approx(r330a.time, 6.25) && approx(r330b.time, 6.5) && /supports up to 4 roll films in total/.test(r330c.error || ''), JSON.stringify([r330a.time, r330b.time, r330c.error]));
    const r1000 = run({ volumeMl: 1000, rollsDeveloped: 8, rollsInRun: 4 });
    check('Tetenal E-6 1000 mL 8 prior + 4 together = 3rd use (FD 6:45)', approx(r1000.time, 6.75), JSON.stringify(r1000));
    const r660 = run({ volumeMl: 660, rollsDeveloped: 6, rollsInRun: 2 });
    const r660bad = run({ volumeMl: 660, rollsDeveloped: 6, rollsInRun: 3 });
    check('Tetenal E-6 660 mL 3rd use only 2 rolls fit (max 8)', approx(r660.time, 6.75) && /supports up to 8 roll films in total/.test(r660bad.error || ''), JSON.stringify([r660.time, r660bad.error]));
    const r120 = run({ volumeMl: 500, rollsDeveloped: 0, rollsInRun: 1, filmFormat: '120' });
    check('Tetenal E-6 120 format withheld (use table is 135-36 only)', /135-36 film only/.test(r120.error || ''), JSON.stringify(r120));
    const rSheet = getKitLoadState(dev, { volumeMl: 500, rollsDeveloped: 0, rollsInRun: 1, filmFormat: 'sheet' });
    check('Tetenal E-6 sheet format withheld', /135-36 film only/.test(rSheet.error || ''), JSON.stringify(rSheet));
    const nonLoad = getKitLoadState(db.developers.cinestill_c41_kit, { rollsInRun: 2 });
    check('Kit without load rules rejects simultaneous load', /does not publish simultaneous-load/.test(nonLoad.error || ''), JSON.stringify(nonLoad));
}

console.log('Ilford DD-X 2019 table for Kodak films');
{
    const dd = (film, temp, push) => calc(film, 'ilford_ddx_1_4', temp, push).result;
    const t100 = dd('kodak_tmax_100', 20, 0), t100_24 = dd('kodak_tmax_100', 24, 0), t100p = dd('kodak_tmax_100', 20, 1);
    check('T-Max 100/DD-X 20C = 7:00, 24C = 5:00, +1 = 9:00', approx(t100.time, 7) && approx(t100_24.time, 5) && approx(t100p.time, 9) && t100.basis === 'exact_schedule', JSON.stringify([t100, t100_24, t100p]));
    const t400 = dd('kodak_tmax_400', 24, 0), t400p1 = dd('kodak_tmax_400', 24, 1), t400p2 = dd('kodak_tmax_400', 20, 2), t400m1 = dd('kodak_tmax_400', 20, -1);
    check('T-Max 400/DD-X 24C = 6:00, +1@24 = 8:00, +2@20 = 13:00, -1@20 = 7:00', approx(t400.time, 6) && approx(t400p1.time, 8) && approx(t400p2.time, 13) && approx(t400m1.time, 7), JSON.stringify([t400, t400p1, t400p2, t400m1]));
    const tri = dd('kodak_tri_x_400', 20, 0), trip1 = dd('kodak_tri_x_400', 24, 1), trip2 = dd('kodak_tri_x_400', 20, 2), trim1 = dd('kodak_tri_x_400', 24, -1);
    check('Tri-X/DD-X 20C = 8:00, +1@24 = 8:00, +2@20 = 14:00, -1@24 = 4:30', approx(tri.time, 8) && approx(trip1.time, 8) && approx(trip2.time, 14) && approx(trim1.time, 4.5), JSON.stringify([tri, trip1, trip2, trim1]));
    const p3200 = dd('kodak_tmax_p3200', 20, 0), p3200_p1 = dd('kodak_tmax_p3200', 24, 1), p3200_m2 = dd('kodak_tmax_p3200', 24, -2), p3200_p2 = dd('kodak_tmax_p3200', 20, 2);
    check('P3200/DD-X 20C = 11:00, +1@24 = 12:00, -2@24 = 6:00', approx(p3200.time, 11) && approx(p3200_p1.time, 12) && approx(p3200_m2.time, 6), JSON.stringify([p3200, p3200_p1, p3200_m2]));
    check('P3200/DD-X +2 (EI 12800) withheld — not on Ilford table', typeof p3200_p2.error === 'string' && /No published \+2-stop schedule/.test(p3200_p2.error), JSON.stringify(p3200_p2));
    check('DD-X Kodak schedules reject unlisted 22C', typeof dd('kodak_tri_x_400', 22, 0).error === 'string');
}

console.log('Foma cross-film catalogue data (Fomapan 100 & 400)');
{
    const f100 = db.films.fomapan_100.developers;
    const f400 = db.films.fomapan_400.developers;
    const cases = [
        [f100, 'kodak_tmax_developer', 5.5], [f100, 'ilford_id11_1_1', 9], [f100, 'ilford_id11_1_3', 15.5],
        [f100, 'ilford_perceptol_1_1', 10.5], [f100, 'ilford_microphen_1_1', 8.5], [f100, 'ilford_microphen_1_3', 13.5],
        [f100, 'ilford_perceptol_1_3', 14.5],
        [f400, 'kodak_tmax_developer', 7.5], [f400, 'kodak_hc110_b', 6.5], [f400, 'ilford_id11_1_1', 12.5],
        [f400, 'ilford_id11_1_3', 22.5], [f400, 'ilford_microphen_1_1', 12.5], [f400, 'ilford_microphen_1_3', 24.5]
    ];
    for (const [film, key, expected] of cases) {
        const c = film[key];
        check(`Foma ${key} = ${expected} (catalogue schedule + 16–26°C multipliers)`, !!c && c.exact_schedule && c.time_minutes === expected && c.exact_schedule.temperatures_c.join(',') === '16,18,20,22,24,26', JSON.stringify(c && { time: c.time_minutes, temps: c.exact_schedule?.temperatures_c }));
    }
    check('Fomapan 100 new Microphen 1+1 combo resolves', !!resolveDeveloper(db.developers, 'ilford_microphen_1_1'));
    check('Fomapan 100 new Perceptol 1+3 combo resolves', !!resolveDeveloper(db.developers, 'ilford_perceptol_1_3'));
    check('Fomapan 400 new Microphen 1+3 combo resolves', !!resolveDeveloper(db.developers, 'ilford_microphen_1_3'));
    const f100m = calc('fomapan_100', 'ilford_microphen_1_1', 20, 0).result;
    check('Fomapan 100/Microphen 1+1 gives 8:30', approx(f100m.time, 8.5) && f100m.basis === 'exact_schedule', JSON.stringify(f100m));
    const f100m22 = calc('fomapan_100', 'ilford_microphen_1_1', 22, 0).result;
    check('Fomapan cross-film schedule applies 22°C ×0.85 multiplier', approx(f100m22.time, 7.23), JSON.stringify(f100m22));
    const f100m25 = calc('fomapan_100', 'ilford_microphen_1_1', 25, 0).result;
    check('Fomapan cross-film schedule still rejects unlisted 25°C', typeof f100m25.error === 'string', JSON.stringify(f100m25));
    check('Database metadata and actual combo count agree at 462', Object.values(db.films).reduce((n, f) => n + Object.keys(f.developers || {}).length, 0) === db.metadata.total_combinations && db.metadata.total_combinations === 462);
}

console.log('Additional official Ilford combinations (Aug/Sept 2024)');
{
    const f100 = db.films.fuji_acros_ii_100; // untouched reference film
    const cases = [
        ['ilford_delta_100', 'ilford_microphen_1_3', 14], ['ilford_delta_100', 'ilford_perceptol_1_3', 22],
        ['ilford_fp4_plus', 'ilford_microphen_1_3', 14], ['ilford_fp4_plus', 'ilford_perceptol_1_3', 21],
        ['ilford_hp5_plus', 'ilford_microphen_1_3', 23],
        ['ilford_panf_plus_50', 'ilford_microphen_1_3', 11], ['ilford_panf_plus_50', 'ilford_perceptol_1_3', 17],
        ['kentmere_100', 'ilford_microphen_1_3', 14.5]
    ];
    for (const [filmKey, devKey, expected] of cases) {
        const c = db.films[filmKey].developers[devKey];
        check(`${filmKey}/${devKey} = ${expected} (exact 20°C Ilford 1+3)`, !!c && c.exact_schedule && c.time_minutes === expected && c.dilution === '1:3' && c.exact_schedule.temperatures_c.join(',') === '20', JSON.stringify(c && c.time_minutes));
    }
    const d100 = calc('ilford_delta_100', 'ilford_perceptol_1_3', 20, 0).result;
    check('Delta 100/Perceptol 1+3 = 22:00 exact', approx(d100.time, 22) && d100.basis === 'exact_schedule', JSON.stringify(d100));
    check('Delta 100/Perceptol 1+3 rejects 24°C (only 20°C published)', typeof calc('ilford_delta_100', 'ilford_perceptol_1_3', 24, 0).result.error === 'string');
    const tmax = (film, dev, temp, push) => calc(film, dev, temp, push).result;
    const t400 = tmax('kodak_tmax_400', 'ilford_ilfosol_3_1_9', 20, 0), t400_24 = tmax('kodak_tmax_400', 'ilford_ilfosol_3_1_9', 24, 0), t400_p1 = tmax('kodak_tmax_400', 'ilford_ilfosol_3_1_9', 20, 1), t400_m1 = tmax('kodak_tmax_400', 'ilford_ilfosol_3_1_14', 24, -1);
    check('Kodak T-Max 400/Ilfosol 3 1+9 = 6:00 @20, 5:00 @24, +1 8:30', approx(t400.time, 6) && approx(t400_24.time, 5) && approx(t400_p1.time, 8.5) && t400.basis === 'exact_schedule', JSON.stringify([t400, t400_24, t400_p1]));
    check('Kodak T-Max 400/Ilfosol 3 1+14 pull 1 @24 = 5:30', approx(t400_m1.time, 5.5), JSON.stringify(t400_m1));
    const tri = tmax('kodak_tri_x_400', 'ilford_ilfosol_3_1_14', 24, 0), tri_m1 = tmax('kodak_tri_x_400', 'ilford_ilfosol_3_1_14', 20, -1), tri_p1 = tmax('kodak_tri_x_400', 'ilford_ilfosol_3_1_9', 24, 1);
    check('Tri-X/Ilfosol 3 1+14 = 9:00 @24, pull 1 @20 = 8:30; 1+9 +1 @24 = 8:30', approx(tri.time, 9) && approx(tri_m1.time, 8.5) && approx(tri_p1.time, 8.5), JSON.stringify([tri, tri_m1, tri_p1]));
    const p3200 = tmax('kodak_tmax_p3200', 'ilford_ilfosol_3_1_9', 24, 0), p3200_m2 = tmax('kodak_tmax_p3200', 'ilford_ilfosol_3_1_14', 20, -2), p3200_p1 = tmax('kodak_tmax_p3200', 'ilford_ilfosol_3_1_14', 24, 1);
    check('P3200/Ilfosol 3 1+9 @24 = 7:00; 1+14 pull 2 @20 = 11:00; +1 @24 = 15:00', approx(p3200.time, 7) && approx(p3200_m2.time, 11) && approx(p3200_p1.time, 15), JSON.stringify([p3200, p3200_m2, p3200_p1]));
    const k100 = tmax('kodak_tmax_100', 'ilford_ilfosol_3_1_9', 20, 0);
    check('Kodak 100 TMax/Ilfosol 3 1+9 = 5:30 with EI 80 caveat', approx(k100.time, 5.5) && /EI 80/.test(k100.eiCaveat || ''), JSON.stringify(k100));
    check('Ilfosol 3 Kodak schedules reject unlisted 22°C', typeof tmax('kodak_tri_x_400', 'ilford_ilfosol_3_1_9', 22, 0).error === 'string');
    check('Unused reference film object still valid', !!f100);
}

console.log('2026-12-24 cross-brand B&W report corrections');
{
    const k100d13 = calc('kentmere_100', 'kodak_d76_1_3', 20, 0).result;
    const k100i13 = calc('kentmere_100', 'ilford_id11_1_3', 20, 0).result;
    check('Kentmere 100 D-76 1+3 added and identical to ID-11 1+3 (21:00)', approx(k100d13.time, 21) && approx(k100d13.time, k100i13.time) && k100d13.basis === 'exact_schedule', JSON.stringify(k100d13));

    const k400i11 = calc('kentmere_400', 'ilford_id11_1_1', 20, 0).result;
    const k400d11 = calc('kentmere_400', 'kodak_d76_1_1', 20, 0).result;
    const k400d13 = calc('kentmere_400', 'kodak_d76_1_3', 20, 0).result;
    const k400i13 = calc('kentmere_400', 'ilford_id11_1_3', 20, 0).result;
    check('Kentmere 400 D-76/ID-11 1+1 reconciled at 14:00', approx(k400i11.time, 14) && approx(k400d11.time, 14), JSON.stringify([k400i11, k400d11]));
    check('Kentmere 400 D-76 1+3 added (28:00); ID-11 1+3 printed 25:30 retained', approx(k400d13.time, 28) && approx(k400i13.time, 25.5) && /B26/.test(db.films.kentmere_400.developers.kodak_d76_1_3.special_notes || ''), JSON.stringify([k400d13, k400i13]));

    const f100d11 = calc('fomapan_100', 'kodak_d76_1_1', 20, 0).result;
    const f100i11 = calc('fomapan_100', 'ilford_id11_1_1', 20, 0).result;
    const f100d13 = calc('fomapan_100', 'kodak_d76_1_3', 20, 0).result;
    const f400d11 = calc('fomapan_400', 'kodak_d76_1_1', 20, 0).result;
    const f400i11 = calc('fomapan_400', 'ilford_id11_1_1', 20, 0).result;
    const f400d13 = calc('fomapan_400', 'kodak_d76_1_3', 20, 0).result;
    check('Fomapan 100 D-76 1+1/1+3 promoted to exact Foma catalogue schedules (9:00 / 15:30)', approx(f100d11.time, 9) && approx(f100i11.time, 9) && approx(f100d13.time, 15.5) && f100d11.basis === 'exact_schedule' && f100d13.basis === 'exact_schedule', JSON.stringify([f100d11, f100d13]));
    check('Fomapan 400 D-76 1+1/1+3 match Foma ID-11 schedules (12:30 / 22:30)', approx(f400d11.time, 12.5) && approx(f400i11.time, 12.5) && approx(f400d13.time, 22.5) && f400d11.basis === 'exact_schedule' && f400d13.basis === 'exact_schedule', JSON.stringify([f400d11, f400d13]));

    const powder = [
        ['kodak_tri_x_400', 'ilford_microphen_stock', 6], ['kodak_tri_x_400', 'ilford_microphen_1_1', 11],
        ['kodak_tri_x_400', 'ilford_perceptol_stock', 10], ['kodak_tri_x_400', 'ilford_perceptol_1_1', 12],
        ['kodak_tmax_100', 'ilford_microphen_stock', 8], ['kodak_tmax_100', 'ilford_microphen_1_1', 11],
        ['kodak_tmax_100', 'ilford_perceptol_stock', 12], ['kodak_tmax_100', 'ilford_perceptol_1_1', 13],
        ['kodak_tmax_400', 'ilford_microphen_stock', 7], ['kodak_tmax_400', 'ilford_microphen_1_1', 10],
        ['kodak_tmax_400', 'ilford_perceptol_stock', 11], ['kodak_tmax_400', 'ilford_perceptol_1_1', 12],
    ];
    for (const [filmKey, devKey, expected] of powder) {
        const r = calc(filmKey, devKey, 20, 0).result;
        check(`${filmKey}/${devKey} = ${expected} (Ilford Jun 2010 TDS, exact 20°C)`, approx(r.time, expected) && r.basis === 'exact_schedule', JSON.stringify(r));
    }
    const triPer = calc('kodak_tri_x_400', 'ilford_perceptol_stock', 20, 0).result;
    check('Tri-X/Perceptol carries the EI 200 speed-loss caveat', /EI 200/.test(triPer.eiCaveat || ''), JSON.stringify(triPer));
    const microRule = getEffectiveRollRule(db.developers.ilford_microphen, null, db.films.kodak_tri_x_400.developers.ilford_microphen_stock, 0);
    const percRuleNew = getEffectiveRollRule(db.developers.ilford_perceptol, null, db.films.kodak_tri_x_400.developers.ilford_perceptol_stock, 0);
    check('New Kodak/Microphen stock combos carry the 10-roll reuse rule', microRule?.max_rolls === 10, JSON.stringify(microRule));
    check('New Kodak/Perceptol stock combos carry the 4-roll reuse rule', percRuleNew?.max_rolls === 4, JSON.stringify(percRuleNew));
    const p3200m = (push) => calc('kodak_tmax_p3200', 'ilford_microphen_stock', 20, push).result;
    const p3200m0 = p3200m(0), p3200mm1 = p3200m(-1), p3200mp1 = p3200m(1), p3200mp2 = p3200m(2);
    check('P3200/Microphen stock exact: EI1600 9:00, EI3200 12:00, EI6400 14:00', approx(p3200mm1.time, 9) && approx(p3200m0.time, 12) && approx(p3200mp1.time, 14) && p3200m0.basis === 'exact_schedule', JSON.stringify([p3200mm1, p3200m0, p3200mp1]));
    check('P3200/Microphen stock +2 (EI12800) blocked (not published)', typeof p3200mp2.error === 'string', JSON.stringify(p3200mp2));

    // Ilford Jun 2010 pp. 6-7 now directly retrieved: Kodak ID-11 rows + Neopan rows + 1+3 coverage
    const p6 = (fk, dk, push = 0, opts) => calc(fk, dk, 20, push, opts).result;
    const triI0 = p6('kodak_tri_x_400', 'ilford_id11_stock');
    const triI2 = p6('kodak_tri_x_400', 'ilford_id11_stock', 2);
    const triI1 = p6('kodak_tri_x_400', 'ilford_id11_1_1');
    check('Tri-X/ID-11 stock recovered as exact 7:30, EI1600 +2 = 12:00; 1+1 = 11:00', approx(triI0.time, 7.5) && approx(triI2.time, 12) && approx(triI1.time, 11) && triI0.basis === 'exact_schedule' && triI1.basis === 'exact_schedule', JSON.stringify([triI0, triI2, triI1]));
    const tm100I0 = p6('kodak_tmax_100', 'ilford_id11_stock');
    const tm100I1 = p6('kodak_tmax_100', 'ilford_id11_1_1');
    check('T-Max 100/ID-11 exact 8:00 stock / 11:00 1+1 with F-4016 conflict note', approx(tm100I0.time, 8) && approx(tm100I1.time, 11) && tm100I0.basis === 'exact_schedule' && /F-4016/.test(db.films.kodak_tmax_100.developers.ilford_id11_stock.special_notes || '') && /6:30/.test(db.films.kodak_tmax_100.developers.ilford_id11_stock.special_notes || ''), JSON.stringify([tm100I0, tm100I1]));
    const tm400I0 = p6('kodak_tmax_400', 'ilford_id11_stock');
    const tm400I1 = p6('kodak_tmax_400', 'ilford_id11_1_1');
    const tm400I2 = p6('kodak_tmax_400', 'ilford_id11_stock', 2);
    const tm400I3 = p6('kodak_tmax_400', 'ilford_id11_stock', 3);
    check('T-Max 400/ID-11 exact 7:00 / 10:00 with +1 9:30, +2 12:00, +3 15:00', approx(tm400I0.time, 7) && approx(tm400I1.time, 10) && approx(p6('kodak_tmax_400', 'ilford_id11_stock', 1).time, 9.5) && approx(tm400I2.time, 12) && approx(tm400I3.time, 15) && tm400I0.basis === 'exact_schedule', JSON.stringify([tm400I0, tm400I1, tm400I2, tm400I3]));
    check('T-Max 400/ID-11 +4 (EI6400 18:00) flagged in notes as outside app range', /EI 6400/.test(db.films.kodak_tmax_400.developers.ilford_id11_stock.special_notes || '') && /\+4/.test(db.films.kodak_tmax_400.developers.ilford_id11_stock.special_notes || ''));
    const p3200I0 = p6('kodak_tmax_p3200', 'ilford_id11_stock');
    const p3200Im1 = p6('kodak_tmax_p3200', 'ilford_id11_stock', -1);
    const p3200Ip1 = p6('kodak_tmax_p3200', 'ilford_id11_stock', 1);
    check('P3200/ID-11 exact EI1600 11:00 / EI3200 14:00; EI6400 not published', approx(p3200Im1.time, 11) && approx(p3200I0.time, 14) && p3200I0.basis === 'exact_schedule' && typeof p3200Ip1.error === 'string', JSON.stringify([p3200Im1, p3200I0, p3200Ip1]));
    check('P3200/ID-11 keeps ID-11 10-roll reuse rule', getEffectiveRollRule(db.developers.ilford_id11, null, db.films.kodak_tmax_p3200.developers.ilford_id11_stock, 0)?.max_rolls === 10);
    check('Tri-X/ID-11 stock manual 7:30 / rotary published -15% = 6:23', approx(calc('kodak_tri_x_400', 'ilford_id11_stock', 20, 0, { rotary: true }).result.time, 6.38) && calc('kodak_tri_x_400', 'ilford_id11_stock', 20, 0, { rotary: true }).result.hasMethodSchedule === true);

    const n400i0 = p6('fuji_neopan_400', 'ilford_id11_1_1');
    const n400i3 = p6('fuji_neopan_400', 'ilford_id11_1_3');
    const n400p0 = p6('fuji_neopan_400', 'ilford_perceptol_stock');
    const n400p1 = p6('fuji_neopan_400', 'ilford_perceptol_1_1');
    const n400p3 = p6('fuji_neopan_400', 'ilford_perceptol_1_3');
    const n400m1 = p6('fuji_neopan_400', 'ilford_microphen_1_1');
    const n400m3 = p6('fuji_neopan_400', 'ilford_microphen_1_3');
    check('Neopan 400 Ilford 2010 rows promoted: ID-11 1+1 9:30 / 1+3 15:00, Perceptol 10/14/20, Microphen 1+1 6:45 / 1+3 9:00', approx(n400i0.time, 9.5) && approx(n400i3.time, 15) && approx(n400p0.time, 10) && approx(n400p1.time, 14) && approx(n400p3.time, 20) && approx(n400m1.time, 6.75) && approx(n400m3.time, 9) && [n400i0, n400i3, n400p0, n400p1, n400p3, n400m1, n400m3].every(r => r.basis === 'exact_schedule'), JSON.stringify([n400i0, n400p0, n400m1]));
    check('Neopan 400/Perceptol stock carries 4-roll reuse rule; 1+1 and 1+3 one-shot', getEffectiveRollRule(db.developers.ilford_perceptol, null, db.films.fuji_neopan_400.developers.ilford_perceptol_stock, 0)?.max_rolls === 4 && getEffectiveRollRule(db.developers.ilford_perceptol, null, db.films.fuji_neopan_400.developers.ilford_perceptol_1_1, 0) === null && getEffectiveRollRule(db.developers.ilford_perceptol, null, db.films.fuji_neopan_400.developers.ilford_perceptol_1_3, 0) === null);
    check('Neopan 400 existing Fuji stock schedules record Ilford 2010 divergences', /Ilford Jun 2010/.test(db.films.fuji_neopan_400.developers.ilford_id11_stock.special_notes || '') && /Ilford Jun 2010/.test(db.films.fuji_neopan_400.developers.ilford_microphen_stock.special_notes || '') && /7:30/.test(db.films.fuji_neopan_400.developers.ilford_id11_stock.special_notes || ''));
    const n1600i1 = p6('fuji_neopan_1600', 'ilford_id11_1_1');
    const n1600i3 = p6('fuji_neopan_1600', 'ilford_id11_1_3');
    check('Neopan 1600 Ilford 2010 rows: ID-11 1+1 10:00 (replaces community 9:00) / 1+3 15:00; Microphen note flags 3:30 vs Fuji 3:15', approx(n1600i1.time, 10) && approx(n1600i3.time, 15) && n1600i1.basis === 'exact_schedule' && /9:00/.test(db.films.fuji_neopan_1600.developers.ilford_id11_1_1.special_notes || '') && /Ilford Jun 2010/.test(db.films.fuji_neopan_1600.developers.ilford_microphen_stock.special_notes || ''), JSON.stringify([n1600i1, n1600i3]));

    const powder13 = [
        ['kodak_tri_x_400', 'ilford_id11_1_3', 19],
        ['kodak_tri_x_400', 'ilford_perceptol_1_3', 15],
        ['kodak_tri_x_400', 'ilford_microphen_1_3', 22],
        ['kodak_tmax_100', 'ilford_id11_1_3', 16],
        ['kodak_tmax_100', 'ilford_perceptol_1_3', 19],
        ['kodak_tmax_100', 'ilford_microphen_1_3', 16],
        ['kodak_tmax_400', 'ilford_id11_1_3', 15],
        ['kodak_tmax_400', 'ilford_perceptol_1_3', 17],
        ['kodak_tmax_400', 'ilford_microphen_1_3', 15],
        ['fuji_neopan_400', 'ilford_perceptol_1_3', 20],
        ['fuji_neopan_400', 'ilford_microphen_1_3', 9],
        ['fuji_neopan_1600', 'ilford_id11_1_3', 15],
    ];
    for (const [filmKey, devKey, expected] of powder13) {
        const c = db.films[filmKey].developers[devKey];
        const r = p6(filmKey, devKey);
        check(`${filmKey}/${devKey} = ${expected} (Ilford Jun 2010 p.6 exact 1+3)`, !!c && c.exact_schedule && c.dilution === '1:3' && approx(r.time, expected) && r.basis === 'exact_schedule', JSON.stringify({ time: r.time, basis: r.basis }));
    }
    check('Tri-X 1+3 Perceptol/Microphen carry EI 200 / EI 500 caveats', /EI 200/.test(p6('kodak_tri_x_400', 'ilford_perceptol_1_3').eiCaveat || '') && /EI 500/.test(p6('kodak_tri_x_400', 'ilford_microphen_1_3').eiCaveat || ''));
    check('T-Max ID-11 1+3 rows flag Kodak D-76 1+3 warning', /discourages dilutions weaker/.test(db.films.kodak_tmax_100.developers.ilford_id11_1_3.special_notes || '') && /discourages dilutions weaker/.test(db.films.kodak_tmax_400.developers.ilford_id11_1_3.special_notes || ''));

    const d400i13 = p6('ilford_delta_400', 'ilford_id11_1_3');
    check('Delta 400/ID-11 1+3 note resolved via I24: 18:00 is EI 200, EI 400 dashed, 20:00 stays community', approx(d400i13.time, 20) && d400i13.basis === 'stored_time' && /EI 200/.test(d400i13.eiCaveat || '') && /I24 \(Aug 2024\)/.test(db.films.ilford_delta_400.developers.ilford_id11_1_3.special_notes || '') && /dashed/.test(db.films.ilford_delta_400.developers.ilford_id11_1_3.special_notes || ''), JSON.stringify(d400i13));

    const bwxxE = calc('cinestill_bwxx', 'kodak_hc110_e', 20, 0).result;
    const bwxxE1 = calc('cinestill_bwxx', 'kodak_hc110_e', 20, 1).result;
    const bwxxM0 = calc('cinestill_bwxx', 'ilford_microphen_stock', 20, 0).result;
    const bwxxM1 = calc('cinestill_bwxx', 'ilford_microphen_stock', 20, 1).result;
    const bwxxM2 = calc('cinestill_bwxx', 'ilford_microphen_stock', 20, 2).result;
    check('BwXX/HC-110 E vendor chart added: Normal 8:00 (EI200), +1 10:00 (EI400) with EI caveat', approx(bwxxE.time, 8) && approx(bwxxE1.time, 10) && bwxxE.basis === 'exact_schedule' && /EI 200/.test(bwxxE.eiCaveat || ''), JSON.stringify([bwxxE, bwxxE1]));
    check('BwXX/Microphen stock vendor chart added: 6:30 (EI320), +1 8:00 (EI400), +2 10:00 (EI800)', approx(bwxxM0.time, 6.5) && approx(bwxxM1.time, 8) && approx(bwxxM2.time, 10) && /EI 320/.test(bwxxM0.eiCaveat || ''), JSON.stringify([bwxxM0, bwxxM1, bwxxM2]));
    check('BwXX vendor chart schedules stay 20°C-only', typeof calc('cinestill_bwxx', 'ilford_microphen_stock', 22, 0).result.error === 'string');

    const d400a = (temp, push) => calc('ilford_delta_400', 'kodak_hc110_a', temp, push).result;
    const d400a20 = d400a(20, 0), d400a20p1 = d400a(20, 1), d400a20p2 = d400a(20, 2), d400a20p3 = d400a(20, 3);
    const d400a24 = d400a(24, 1), d400a24p2 = d400a(24, 2), d400a24p3 = d400a(24, 3), d400a24n = d400a(24, 0);
    check('Delta 400/HC-110 A added: 20°C 4:00 / 5:30 / 7:30 / 13:00 exact', approx(d400a20.time, 4) && approx(d400a20p1.time, 5.5) && approx(d400a20p2.time, 7.5) && approx(d400a20p3.time, 13) && d400a20.basis === 'exact_schedule', JSON.stringify([d400a20, d400a20p1, d400a20p2, d400a20p3]));
    check('Delta 400/HC-110 A 24°C printed +1/+2/+3 = 4:30/5:30/8:00; Normal 24°C NR', approx(d400a24.time, 4.5) && approx(d400a24p2.time, 5.5) && approx(d400a24p3.time, 8) && typeof d400a24n.error === 'string', JSON.stringify([d400a24, d400a24p2, d400a24p3, d400a24n]));

    const d400 = (dev, temp, push) => calc('ilford_delta_400', dev, temp, push).result;
    check('Delta 400 24°C TDS columns: HC-110 B 5:00/7:00/10:00, EI200 4:00', approx(d400('kodak_hc110_b', 24, 0).time, 5) && approx(d400('kodak_hc110_b', 24, 1).time, 7) && approx(d400('kodak_hc110_b', 24, 2).time, 10) && approx(d400('kodak_hc110_b', 24, -1).time, 4), JSON.stringify([d400('kodak_hc110_b', 24, 0), d400('kodak_hc110_b', 24, 1), d400('kodak_hc110_b', 24, 2), d400('kodak_hc110_b', 24, -1)]));
    check('Delta 400 24°C TDS columns: T-Max 5:00/7:00/8:30/11:00, EI200 4:00', approx(d400('kodak_tmax_developer', 24, 0).time, 5) && approx(d400('kodak_tmax_developer', 24, 1).time, 7) && approx(d400('kodak_tmax_developer', 24, 2).time, 8.5) && approx(d400('kodak_tmax_developer', 24, 3).time, 11) && approx(d400('kodak_tmax_developer', 24, -1).time, 4), JSON.stringify([d400('kodak_tmax_developer', 24, 0), d400('kodak_tmax_developer', 24, 1), d400('kodak_tmax_developer', 24, 2), d400('kodak_tmax_developer', 24, 3)]));
    check('Delta 400 24°C TDS columns: Rodinal 1+25 7:00; 1+50 16:00', approx(d400('adox_rodinal_1_25', 24, 0).time, 7) && approx(d400('adox_rodinal_1_50', 24, 0).time, 16), JSON.stringify([d400('adox_rodinal_1_25', 24, 0), d400('adox_rodinal_1_50', 24, 0)]));

    const t2 = [
        ['kentmere_100', 'kodak_tmax_developer', 8],
        ['kentmere_100', 'kodak_xtol_1_1', 10],
        ['kentmere_400', 'kodak_hc110_b', 5.25],
        ['kentmere_400', 'kodak_xtol_1_1', 12],
        ['kentmere_400', 'adox_rodinal_1_50', 17.5],
        ['kodak_tri_x_400', 'kodak_hc110_e', 8],
    ];
    for (const [filmKey, devKey, expected] of t2) {
        const c = db.films[filmKey].developers[devKey];
        const r = calc(filmKey, devKey, 20, 0).result;
        const noPushes = !c.push_1_stop_minutes && !c.push_2_stop_minutes && !c.push_3_stop_minutes && !c.pull_1_stop_minutes && !c.pull_2_stop_minutes;
        check(`Tier 2 ${filmKey}/${devKey} = ${expected} (20°C starting point, no extrapolated pushes)`, approx(r.time, expected) && r.basis === 'stored_time' && noPushes, JSON.stringify({ time: r.time, basis: r.basis, noPushes }));
    }
    check('Tri-X/HC-110 E Tier 2 stays 20°C-only', typeof calc('kodak_tri_x_400', 'kodak_hc110_e', 24, 0).result.error === 'string');

    const foma16 = calc('fomapan_100', 'kodak_d76_stock', 16, 0).result;
    const foma22 = calc('fomapan_100', 'kodak_d76_stock', 22, 0).result;
    const foma26 = calc('fomapan_100', 'kodak_d76_stock', 26, 0).result;
    check('Foma 16/22/26°C catalogue multipliers applied (6.5 → 9.43 / 5.53 / 3.9)', approx(foma16.time, 9.43) && approx(foma22.time, 5.53) && approx(foma26.time, 3.9), JSON.stringify([foma16.time, foma22.time, foma26.time]));
    const foma400_24 = calc('fomapan_400', 'kodak_d76_stock', 24, 0).result;
    check('Fomapan 400 D-76 stock 24°C ×0.75 = 5.63', approx(foma400_24.time, 5.63), JSON.stringify(foma400_24));

    const withheldCombos = Object.entries(db.films).flatMap(([filmKey, f]) =>
        Object.entries(f.developers || {}).filter(([, c]) => c.withheld).map(([devKey, c]) => ({ filmKey, devKey, c })));
    check('18 community combinations are withheld', withheldCombos.length === 18, String(withheldCombos.length));
    check('Every withheld combination returns no time and explains why', withheldCombos.every(({ filmKey, devKey }) => {
        const r = calc(filmKey, devKey, 20, 0).result;
        return typeof r.error === 'string' && /Unverified|NR/.test(r.error) && r.time === undefined;
    }));
    const sampleWithheld = db.films.kentmere_100.developers.kodak_hc110_b;
    check('getWithheldMessage formats label + reason', /Unverified/.test(getWithheldMessage(db.films.kentmere_100, db.developers.kodak_hc110, sampleWithheld) || '') && /No manufacturer schedule/.test(getWithheldMessage(db.films.kentmere_100, db.developers.kodak_hc110, sampleWithheld) || ''));
}

console.log('2026-12-24 follow-up: pull row, HARMAN rotary, conflicts, warnings, D-96');
{
    const tri = db.films.kodak_tri_x_400.developers.adox_rodinal_1_50;
    const pull = calc('kodak_tri_x_400', 'adox_rodinal_1_50', 20, -1).result;
    const normalRod = calc('kodak_tri_x_400', 'adox_rodinal_1_50', 20, 0).result;
    const rotaryPull = calc('kodak_tri_x_400', 'adox_rodinal_1_50', 20, -1, { rotary: true }).result;
    check('Tri-X/Rodinal 1+50 pull -1 (EI 200) = 9:00 manual', approx(pull.time, 9) && pull.basis === 'exact_schedule', JSON.stringify(pull));
    check('Tri-X/Rodinal 1+50 normal = 14:00 (Agfa C-SW16 2004)', approx(normalRod.time, 14), JSON.stringify(normalRod));
    check('Tri-X/Rodinal 1+50 pull -1 is not offered for rotary', typeof rotaryPull.error === 'string', JSON.stringify(rotaryPull));
    const pullAg = getScheduleAgitation(db.developers.adox_rodinal, 20, false, tri, -1);
    const normalAg = getScheduleAgitation(db.developers.adox_rodinal, 20, false, tri, 0);
    check('Tri-X/Rodinal pull row uses 60 s initial + 10 s/min override; normal uses Agfa C-SW16 60 s + every 30 s', pullAg?.initialSeconds === 60 && pullAg?.intervalSeconds === 10 && normalAg?.initialSeconds === 60 && normalAg?.intervalSeconds === 5 && normalAg?.frequencyMinutes === 0.5, JSON.stringify([pullAg, normalAg]));

    const hp5Manual = calc('ilford_hp5_plus', 'ilford_id11_stock', 20, 0).result;
    const hp5Rotary = calc('ilford_hp5_plus', 'ilford_id11_stock', 20, 0, { rotary: true, rotaryCompensation: 15 }).result;
    check('HP5/ID-11 stock manual 7:30; HARMAN rotary −15% = 6:23 without double-applying override', approx(hp5Manual.time, 7.5) && approx(hp5Rotary.time, 6.38) && hp5Rotary.rotaryAdjusted === false && hp5Rotary.hasMethodSchedule === true && /rotary rule/.test(hp5Rotary.source || ''), JSON.stringify([hp5Manual, hp5Rotary]));
    const k100Manual = calc('kentmere_100', 'kodak_d76_stock', 20, 0).result;
    const k100Rotary = calc('kentmere_100', 'kodak_d76_stock', 20, 0, { rotary: true }).result;
    check('Kentmere 100/D-76 stock manual 9:00; HARMAN rotary 7:39', approx(k100Manual.time, 9) && approx(k100Rotary.time, 7.65) && k100Rotary.basis === 'exact_schedule', JSON.stringify([k100Manual.time, k100Rotary.time]));
    const d400aRot = calc('ilford_delta_400', 'kodak_hc110_a', 20, 1, { rotary: true }).result;
    check('Delta 400/HC-110 A +1 rotary = 4:41 (HARMAN −15%)', approx(d400aRot.time, 4.68) && /rotary rule/.test(d400aRot.source || ''), JSON.stringify(d400aRot));
    const hp5RotAg = getScheduleAgitation(db.developers.ilford_id11, 20, true, db.films.ilford_hp5_plus.developers.ilford_id11_stock);
    check('HARMAN rotary table does not inherit inversion agitation cues', hp5RotAg === null, JSON.stringify(hp5RotAg));
    let harmanMissing = 0;
    for (const fk of ['ilford_hp5_plus', 'ilford_fp4_plus', 'ilford_delta_100', 'ilford_delta_400', 'ilford_delta_3200', 'ilford_panf_plus_50', 'kentmere_100', 'kentmere_400']) {
        for (const c of Object.values(db.films[fk].developers)) {
            const es = c.exact_schedule; if (!es) continue;
            if (es.methods ? !es.methods.rotary : !es.rotary) harmanMissing++;
        }
    }
    check('Every HARMAN-film exact schedule has a rotary table', harmanMissing === 0, String(harmanMissing));
    let harmanCrossBrandMissing = 0;
    let agitationMetaMismatch = 0;
    for (const film of Object.values(db.films)) {
        for (const c of Object.values(film.developers || {})) {
            const es = c.exact_schedule; if (!es) continue;
            const harmanSource = /ilfordphoto\.com|fomei\.com\/editor\/image/i.test(`${c.source_url || ''} ${es.source_url || ''}`) || es.source_id === 'ILFORD-POWDER-2010';
            if (harmanSource && !es.methods && !es.rotary) harmanCrossBrandMissing++;
            const manual = es.methods?.manual || es;
            const bands = manual.agitation;
            if (Array.isArray(bands) && bands.length > 0) {
                const band = bands.find(b => 20 >= Number(b.min_temp_c) && 20 <= Number(b.max_temp_c)) || bands[0];
                if (Number(band.initial_seconds ?? 0) !== Number(c.agitation_initial_seconds ?? 0) ||
                    Number(band.interval_seconds ?? 0) !== Number(c.agitation_interval_seconds ?? 0) ||
                    Number(band.frequency_minutes ?? 0) !== Number(c.agitation_frequency_minutes ?? 0)) {
                    agitationMetaMismatch++;
                }
            }
        }
    }
    check('Every Ilford/HARMAN-sourced exact schedule has a rotary −15% table', harmanCrossBrandMissing === 0, String(harmanCrossBrandMissing));
    check('Every exact schedule with agitation matches combo-level agitation metadata', agitationMetaMismatch === 0, String(agitationMetaMismatch));
    check('Rotary mode never leaks manual cadence when no rotary block exists', getScheduleAgitation(db.developers.kodak_d76, 20, true, db.films.fomapan_100.developers.kodak_d76_stock) === null && getScheduleAgitation(db.developers.kodak_d76, 20, false, db.films.fomapan_100.developers.kodak_d76_stock)?.initialSeconds === 30, JSON.stringify([getScheduleAgitation(db.developers.kodak_d76, 20, true, db.films.fomapan_100.developers.kodak_d76_stock), getScheduleAgitation(db.developers.kodak_d76, 20, false, db.films.fomapan_100.developers.kodak_d76_stock)]));
    check('DD-X/Ilfosol HARMAN rotary siblings do not inherit inversion cues', getScheduleAgitation(db.developers.ilford_ddx, 20, true, db.films.kodak_tri_x_400.developers.ilford_ddx_1_4) === null && getScheduleAgitation(db.developers.ilford_ilfosol_3, 20, true, db.films.kodak_tri_x_400.developers.ilford_ilfosol_3_1_9) === null);

    const hp5Conflict = db.films.ilford_hp5_plus.developers.adox_rodinal_1_25.special_notes || '';
    const d100Conflict = db.films.ilford_delta_100.developers.adox_rodinal_1_50.special_notes || '';
    const triConflict = db.films.kodak_tri_x_400.developers.adox_rodinal_1_50.special_notes || '';
    const bwxxConflict = db.films.cinestill_bwxx.developers.kodak_d76_1_3.special_notes || '';
    check('Rodinal source-conflict notes expose Ilford vs Agfa C-SW16/Compard values', /Agfa C-SW16/.test(hp5Conflict) && /Compard 2023/.test(hp5Conflict) && /8:00/.test(hp5Conflict) && /16:00/.test(d100Conflict) && /C-SW16/.test(triConflict) && /14:00/.test(triConflict), JSON.stringify([hp5Conflict, d100Conflict, triConflict]));
    check('BwXX D-76/ID-11 1+3 contradiction is flagged in notes', /20:00/.test(bwxxConflict) && /16:00/.test(bwxxConflict) && /contradiction/.test(bwxxConflict), bwxxConflict);

    const severe = calc('fomapan_100', 'kodak_xtol_stock', 30, 0).result;
    const normalXtol = calc('fomapan_100', 'kodak_xtol_stock', 20, 0).result;
    check('Sub-3-minute severe warning fires for Fomapan 100/XTOL at 30°C (1:30)', approx(severe.time, 1.5) && /Severe short-time hazard/.test(severe.warning || '') && /under 5 minutes/.test(severe.warning || '') && !/Severe short-time hazard/.test(normalXtol.warning || ''), JSON.stringify([severe.warning, normalXtol.warning]));
    const longDev = calc('ilford_delta_400', 'ilford_id11_1_3', 20, 1).result;
    check('Over-30-minute warning and community note fire for Delta 400/ID-11 1+3 +1 (32:00)', approx(longDev.time, 32) && /Long development time \(over 30 minutes\)/.test(longDev.warning || '') && /Community MDC/.test(db.films.ilford_delta_400.developers.ilford_id11_1_3.special_notes || ''), JSON.stringify(longDev.warning));

    const d96 = calc('cinestill_bwxx', 'kodak_d96_stock', 21, 0).result;
    check('Kodak D-96 developer added (20 developers) with BwXX 21°C ~7:00 cine baseline', Object.keys(db.developers).length === 20 && db.developers.kodak_d96 && approx(d96.time, 7) && d96.basis === 'exact_schedule' && /cine machine/i.test(db.films.cinestill_bwxx.developers.kodak_d96_stock.special_notes || ''), JSON.stringify(d96));
    check('Kodak D-96 schedule rejects unlisted 20°C', typeof calc('cinestill_bwxx', 'kodak_d96_stock', 20, 0).result.error === 'string');
    check('Kodak D-96 schedule has no inversion agitation cues', getScheduleAgitation(db.developers.kodak_d96, 21, false, db.films.cinestill_bwxx.developers.kodak_d96_stock) === null);
}

console.log('Deep research audit (2026-12-24) data reconciliation');
{
    const n400xtol = calc('fuji_neopan_400', 'kodak_xtol_stock', 20, 0).result;
    const n400xtol24 = calc('fuji_neopan_400', 'kodak_xtol_stock', 24, 0).result;
    const n400xtolPush = calc('fuji_neopan_400', 'kodak_xtol_stock', 20, 1).result;
    check('Neopan 400/XTOL stock Fujifilm 2007 table: 6:15, 4:15 @24C, EI800 8:45', approx(n400xtol.time, 6.25) && approx(n400xtol24.time, 4.25) && approx(n400xtolPush.time, 8.75), JSON.stringify([n400xtol, n400xtol24, n400xtolPush]));

    const hp5x0 = calc('ilford_hp5_plus', 'kodak_xtol_stock', 20, 0).result;
    const hp5xr = calc('ilford_hp5_plus', 'kodak_xtol_stock', 20, 0, { rotary: true }).result;
    const hp5x11 = calc('ilford_hp5_plus', 'kodak_xtol_1_1', 20, 0).result;
    const hp5xp = calc('ilford_hp5_plus', 'kodak_xtol_stock', 20, 1).result;
    check('HP5 Plus/XTOL stock added from J-109: 8:30 manual, +1 10:30, rotary -15% = 7:14', approx(hp5x0.time, 8.5) && approx(hp5xp.time, 10.5) && approx(hp5xr.time, 7.23) && hp5xr.rotaryAdjusted === false && hp5x0.basis === 'exact_schedule', JSON.stringify([hp5x0, hp5xp, hp5xr]));
    check('HP5 Plus/XTOL 1+1 added: 12:00 at 20°C from both J-109 and Ilford HP5 TI', approx(hp5x11.time, 12) && hp5x11.basis === 'exact_schedule', JSON.stringify(hp5x11));

    const hp5p0 = calc('ilford_hp5_plus', 'ilford_perceptol_stock', 20, 0).result;
    const hp5p1 = calc('ilford_hp5_plus', 'ilford_perceptol_stock', 20, -1).result;
    const hp5p11 = calc('ilford_hp5_plus', 'ilford_perceptol_1_1', 20, 0).result;
    const hp5p13 = calc('ilford_hp5_plus', 'ilford_perceptol_1_3', 20, 0).result;
    check('HP5 Plus/Perceptol official rows: stock EI250 13:00, EI200 11:00; 1+1 EI320 18:00; 1+3 EI320 25:00', approx(hp5p0.time, 13) && approx(hp5p1.time, 11) && approx(hp5p11.time, 18) && approx(hp5p13.time, 25), JSON.stringify([hp5p0, hp5p1, hp5p11, hp5p13]));
    check('HP5/Perceptol replaces EI400 misinformation with EI caveats', /no EI 400/i.test(hp5p0.eiCaveat || '') && /EI 250/.test(hp5p0.eiCaveat || '') && /EI 320/.test(hp5p11.eiCaveat || ''), JSON.stringify([hp5p0.eiCaveat, hp5p11.eiCaveat]));
    check('HP5/Perceptol 1+1 and 1+3 are sealed one-shot (no roll compensation)', getEffectiveRollRule(db.developers.ilford_perceptol, null, db.films.ilford_hp5_plus.developers.ilford_perceptol_1_1, 0) === null && getEffectiveRollRule(db.developers.ilford_perceptol, null, db.films.ilford_hp5_plus.developers.ilford_perceptol_1_3, 0) === null);
    check('HP5/Perceptol stock keeps Ilford 4-roll reuse rule', getEffectiveRollRule(db.developers.ilford_perceptol, null, db.films.ilford_hp5_plus.developers.ilford_perceptol_stock, 0)?.max_rolls === 4);

    const d3200 = (dev, temp, push = 0, opts = {}) => calc('ilford_delta_3200', dev, temp, push, opts).result;
    check('Delta 3200/D-76 added 20°C 10:30, 24°C 9:00, +1 13:00, pull 2 8:00', approx(d3200('kodak_d76_stock', 20).time, 10.5) && approx(d3200('kodak_d76_stock', 24).time, 9) && approx(d3200('kodak_d76_stock', 20, 1).time, 13) && approx(d3200('kodak_d76_stock', 20, -2).time, 8), JSON.stringify([d3200('kodak_d76_stock', 20), d3200('kodak_d76_stock', 24), d3200('kodak_d76_stock', 20, 1)]));
    check('Delta 3200/HC-110 A added 8:00, 24°C 5:30, +1 13:00; HC-110 B 14:30 / 10:30', approx(d3200('kodak_hc110_a', 20).time, 8) && approx(d3200('kodak_hc110_a', 24).time, 5.5) && approx(d3200('kodak_hc110_a', 20, 1).time, 13) && approx(d3200('kodak_hc110_b', 20).time, 14.5) && approx(d3200('kodak_hc110_b', 24).time, 10.5), JSON.stringify([d3200('kodak_hc110_a', 20), d3200('kodak_hc110_b', 20)]));
    check('Delta 3200/XTOL 7:30 / 7:00 and T-Max Dev 8:30 / 7:30 added', approx(d3200('kodak_xtol_stock', 20).time, 7.5) && approx(d3200('kodak_xtol_stock', 24).time, 7) && approx(d3200('kodak_tmax_developer', 20).time, 8.5) && approx(d3200('kodak_tmax_developer', 24).time, 7.5), JSON.stringify([d3200('kodak_xtol_stock', 20), d3200('kodak_tmax_developer', 20)]));
    const d3200r = d3200('kodak_d76_stock', 20, 0, { rotary: true });
    check('Delta 3200/D-76 HARMAN rotary table = -15% (8:56)', approx(d3200r.time, 8.93) && d3200r.rotaryAdjusted === false, JSON.stringify(d3200r));

    const f400p = calc('fomapan_400', 'ilford_perceptol_stock', 20, 0).result;
    const f400p16 = calc('fomapan_400', 'ilford_perceptol_stock', 16, 0).result;
    check('Fomapan 400/Perceptol stock official 9–10 min midpoint 9:30 + Foma 16°C multiplier', approx(f400p.time, 9.5) && approx(f400p16.time, 13.78) && /9–10/.test(f400p.source || ''), JSON.stringify([f400p, f400p16]));
    check('Fomapan 400/Perceptol stock carries Ilford 4-roll reuse rule', getEffectiveRollRule(db.developers.ilford_perceptol, null, db.films.fomapan_400.developers.ilford_perceptol_stock, 0)?.max_rolls === 4);

    const wA = calc('kodak_tri_x_400', 'kodak_hc110_a', 20, 0).result;
    const w1 = calc('kodak_tmax_100', 'kodak_d76_1_3', 20, 0).result;
    const w2 = calc('kodak_tmax_400', 'kodak_d76_1_3', 20, 0).result;
    const w3 = calc('fomapan_100', 'kodak_hc110_e', 20, 0).result;
    check('Newly withheld rows: Tri-X HC-110 A, T-Max 100/400 D-76 1+3, Fomapan 100 HC-110 E', [wA, w1, w2, w3].every(r => typeof r.error === 'string' && /NR|Unverified/.test(r.error) && r.time === undefined), JSON.stringify([wA.error, w1.error, w2.error, w3.error]));
    check('Fomapan 100 HC-110 B flagged as unpublished dash, Fomapan 400 HC-110 E remains unverified community', /dash/i.test(db.films.fomapan_100.developers.kodak_hc110_b.special_notes || '') && !db.films.fomapan_100.developers.kodak_hc110_b.withheld && !db.films.fomapan_400.developers.kodak_hc110_e.withheld && /Dilution E/i.test(db.films.fomapan_400.developers.kodak_hc110_e.special_notes || ''));
    let fomaPushFields = 0;
    for (const fk of ['fomapan_100', 'fomapan_400']) {
        for (const c of Object.values(db.films[fk].developers)) {
            for (const k of ['push_1_stop_minutes', 'push_2_stop_minutes', 'push_3_stop_minutes', 'pull_1_stop_minutes', 'pull_2_stop_minutes']) if (c[k] != null) fomaPushFields++;
        }
    }
    check('No Fomapan push/pull fields remain (Foma publishes none)', fomaPushFields === 0, String(fomaPushFields));

    const tx50 = calc('kodak_tri_x_400', 'adox_rodinal_1_50', 20, 0).result;
    const tmx100_25 = calc('kodak_tmax_100', 'adox_rodinal_1_25', 20, 0).result;
    const tmx100_50 = calc('kodak_tmax_100', 'adox_rodinal_1_50', 20, 0).result;
    const tmy400_25 = calc('kodak_tmax_400', 'adox_rodinal_1_25', 20, 0).result;
    const tmy400_50 = calc('kodak_tmax_400', 'adox_rodinal_1_50', 20, 0).result;
    const neopan400_25 = calc('fuji_neopan_400', 'adox_rodinal_1_25', 20, 0).result;
    check('Agfa C-SW16/Compard values: Tri-X 1+50 14:00; T-Max 100 1+50 15:00 (EI 80); T-Max 400 1+25 6:00 / 1+50 11:00; Neopan 400 1+25 4:30', approx(tx50.time, 14) && approx(tmx100_25.time, 5.5) && approx(tmx100_50.time, 15) && approx(tmy400_25.time, 6) && approx(tmy400_50.time, 11) && approx(neopan400_25.time, 4.5), JSON.stringify([tx50.time, tmx100_25.time, tmx100_50.time, tmy400_25.time, tmy400_50.time, neopan400_25.time]));
    check('Agfa measured-EI and pre-TMY-2 caveats exposed', /EI 64/.test(tmx100_25.eiCaveat || '') && /EI 80/.test(tmx100_50.eiCaveat || '') && /pre-Oct 2007/i.test(tmy400_25.eiCaveat || '') && /pre-Oct 2007/i.test(tmy400_50.eiCaveat || ''));
    const f400r25_16 = calc('fomapan_400', 'adox_rodinal_1_25', 16, 0).result;
    check('Fomapan 400/R09 1+25 Foma catalogue 6:00 with 16°C multiplier 8.70', approx(f400r25_16.time, 8.7), JSON.stringify(f400r25_16));

    const acros2Comm = Object.entries(db.films.fuji_acros_ii_100.developers).filter(([, c]) => !c.exact_schedule);
    const acros1Comm = Object.entries(db.films.fuji_acros_100.developers).filter(([, c]) => !c.exact_schedule);
    check('Acros II community rows no longer claim Fujifilm publication', acros2Comm.length === 16 && acros2Comm.every(([, c]) => !/Fujifilm \/ Massive Dev Chart/.test(c.source || '') && /AF3-0258E|omit/i.test(`${c.source} ${c.special_notes || ''}`)));
    check('Original Acros community rows no longer cite Acros II schedule', acros1Comm.length === 10 && acros1Comm.every(([, c]) => /2005 Data Guide|does not publish/i.test(c.special_notes || '') && !/Fujifilm \/ Massive Dev Chart/.test(c.source || '')));
    const acrosI9 = calc('fuji_acros_100', 'ilford_ilfosol_3_1_9', 20, 0).result;
    const acrosI9_24 = calc('fuji_acros_100', 'ilford_ilfosol_3_1_9', 24, 0).result;
    const acrosI14 = calc('fuji_acros_100', 'ilford_ilfosol_3_1_14', 20, 0).result;
    const acrosI14_24 = calc('fuji_acros_100', 'ilford_ilfosol_3_1_14', 24, 0).result;
    const acrosI14r = calc('fuji_acros_100', 'ilford_ilfosol_3_1_14', 20, 0, { rotary: true }).result;
    check('Original Acros/Ilfosol 3 promoted from Ilford 2024 sheet: 1+9 5:00 @20 only; 1+14 7:00 @20 / 6:00 @24', approx(acrosI9.time, 5) && acrosI9.basis === 'exact_schedule' && typeof acrosI9_24.error === 'string' && approx(acrosI14.time, 7) && approx(acrosI14_24.time, 6) && acrosI14.basis === 'exact_schedule', JSON.stringify([acrosI9, acrosI9_24, acrosI14, acrosI14_24]));
    check('Acros/Ilfosol 3 carries EI 80 caveat, HARMAN rotary -15% and no legacy Acros push fields', /EI 80/.test(acrosI9.eiCaveat || '') && /EI 80/.test(acrosI14.eiCaveat || '') && approx(acrosI14r.time, 5.95) && !db.films.fuji_acros_100.developers.ilford_ilfosol_3_1_14.push_2_stop_minutes, JSON.stringify([acrosI9.eiCaveat, acrosI14r.time]));
    const bell = db.developers.bellini_c41_kit;
    check('Bellini notes disclose no rotary/Jobo instructions', /no rotary/i.test(`${bell.kit_mixing?.note || ''} ${bell.capacity_note || ''}`));
}

console.log('VISION3 cross-process gate');
{
    const vision = db.films.kodak_vision3_500t;
    check('VISION3 Tetenal C-41 without generation is withheld', /Declare/.test(calc('kodak_vision3_500t', 'tetenal_c41_kit', 38, 0).result.error || ''));
    check('VISION3 unstripped rem-jet is blocked', /contaminates/.test(calc('kodak_vision3_500t', 'tetenal_c41_kit', 38, 0, { filmGeneration: 'remjet', crossProcessOptIn: true }).result.error || ''));
    check('VISION3 AHU without opt-in is withheld', /Confirm/.test(calc('kodak_vision3_500t', 'tetenal_c41_kit', 38, 0, { filmGeneration: 'ahu' }).result.error || ''));
    check('VISION3 unknown generation is withheld', /unknown/.test(calc('kodak_vision3_500t', 'tetenal_c41_kit', 38, 0, { filmGeneration: 'nope', crossProcessOptIn: true }).result.error || ''));
    const ahu = calc('kodak_vision3_500t', 'tetenal_c41_kit', 38, 0, { filmGeneration: 'ahu', crossProcessOptIn: true, rotary: true }).result;
    check('VISION3 AHU with opt-in calculates 3:15 and warns full bleach is mandatory', approx(ahu.time, 3.25) && /Full bleach is mandatory/.test(ahu.warning || ''), JSON.stringify(ahu));
    const removed = calc('kodak_vision3_250d', 'cinestill_c41_kit', 39, 0, { filmGeneration: 'remjet_removed', crossProcessOptIn: true }).result;
    check('VISION3 pre-stripped rem-jet with opt-in warns residual carbon', approx(removed.time, 3.5) && /residual carbon/.test(removed.warning || ''), JSON.stringify(removed));
    check('Non-VISION3 C-41 needs no generation', !calc('kodak_portra_400', 'tetenal_c41_kit', 38, 0, { rotary: true }).result.error);
    const allVision = Object.entries(db.films).filter(([, film]) => film.cross_process)
        .flatMap(([filmKey, film]) => Object.entries(film.developers).map(([devKey, combo]) =>
            calc(filmKey, devKey, combo.developer_temp_c || 38, 0).result));
    check('All 15 VISION3 C-41 pairs are withheld without declaration', allVision.length === 15 && allVision.every(result => typeof result.error === 'string'));
    check('getCrossProcessGate not required for ordinary films', getCrossProcessGate(db.films.kodak_portra_400).required === false);
    check('VISION3 metadata keeps unstripped rem-jet blocked', vision.cross_process.generations.find(entry => entry.id === 'remjet')?.allowed === false);
}

console.log('Dilution mixing helper & shelf-life tracker');
{
    const p150 = parseDilutionRatio('1:50');
    check('parseDilutionRatio 1:50', p150.concParts === 1 && p150.waterParts === 50 && !p150.isStock);
    check('parseDilutionRatio stock', parseDilutionRatio('stock').isStock);
    const rodinal = { developer: db.developers.adox_rodinal, developerKey: 'adox_rodinal_1_25', combo: { dilution: '1:25' } };
    check('No tank volume is assumed', computeDilutionMix(rodinal) === null && computeDilutionMix({ ...rodinal, tankVolumeMl: '' }) === null);
    const rod340 = computeDilutionMix({ ...rodinal, tankVolumeMl: 340, rollsInTank: 2 });
    check('340 mL means total working solution, independent of roll count', rod340.totalMl === 340 && rod340.concentrateMl === 13.1 && rod340.waterMl === 326.9);
    const rod250 = computeDilutionMix({ developer: db.developers.adox_rodinal, developerKey: 'adox_rodinal_1_50', combo: { dilution: '1:50' }, tankVolumeMl: 250, rollsInTank: 1 });
    check('Rodinal 1+50 preserves ratio and suggests 5+250 mL to meet minimum', rod250.concentrateMl === 4.9 && rod250.waterMl === 245.1 && /255 mL/.test(rod250.warnings[0]), JSON.stringify(rod250));
    const xtol350 = computeDilutionMix({ developer: db.developers.kodak_xtol, developerKey: 'kodak_xtol_1_1', combo: { dilution: '1:1' }, tankVolumeMl: 350, rollsInTank: 2 });
    check('XTOL 1+1 never becomes 200 + 150 while still labelled 1+1', xtol350.concentrateMl === xtol350.waterMl && /400 mL/.test(xtol350.warnings[0]));
    const rod2r = computeDilutionMix({ developer: db.developers.adox_rodinal, developerKey: 'adox_rodinal_1_50', combo: { dilution: '1:50' }, tankVolumeMl: 300, rollsInTank: 2 });
    check('Rodinal 1+50 2 rolls in 300mL warns under minimum strength', rod2r.warnings.some(w => /Under minimum/.test(w)), JSON.stringify(rod2r));
    const xtol2r = computeDilutionMix({ developer: db.developers.kodak_xtol, developerKey: 'kodak_xtol_1_1', combo: { dilution: '1:1' }, tankVolumeMl: 300, rollsInTank: 2 });
    check('XTOL 1+1 2 rolls in 300mL warns <200mL stock', xtol2r.warnings.some(w => /200 mL/.test(w)), JSON.stringify(xtol2r));
    const id11_1_3 = (totalMl, rollsInTank = 1) => computeDilutionMix({ developer: db.developers.ilford_id11, developerKey: 'ilford_id11_1_3', combo: { dilution: '1:3' }, tankVolumeMl: totalMl, rollsInTank });
    const id11Under = id11_1_3(300);
    const id11Ok = id11_1_3(400);
    check('ID-11 1+3 warns below 400 mL working solution per roll', id11Under.warnings.some(w => /400 mL/.test(w)) && !id11Ok.warnings.length, JSON.stringify([id11Under.warnings, id11Ok.warnings]));
    const micro2 = computeDilutionMix({ developer: db.developers.ilford_microphen, developerKey: 'ilford_microphen_1_3', combo: { dilution: '1:3' }, tankVolumeMl: 700, rollsInTank: 2 });
    check('Microphen 1+3 warns below 800 mL for 2 rolls', micro2.warnings.some(w => /800 mL/.test(w)), JSON.stringify(micro2.warnings));
    check('ID-11 1+3 minimum note is exposed', /400 mL/.test(getMinimumConcentrateNote(db.developers.ilford_id11, 'ilford_id11_1_3') || ''));
    const hc2r = computeDilutionMix({ developer: db.developers.kodak_hc110, developerKey: 'kodak_hc110_b', combo: { dilution: '1:31' }, tankVolumeMl: 300, rollsInTank: 2 });
    check('HC-110 B 2 rolls in 300mL warns below estimated 400mL', hc2r.warnings.some(w => /400 mL/.test(w)), JSON.stringify(hc2r));
    const hcE = tankVolumeMl => computeDilutionMix({ developer: db.developers.kodak_hc110, developerKey: 'kodak_hc110_e', combo:{dilution:'1:47'}, tankVolumeMl });
    check('J-24 E metric capacity estimate: 1/3 L', /334 mL/.test(hcE(333).warnings[0]) && !hcE(334).warnings.length);
    const d76_2r = computeDilutionMix({ developer: db.developers.kodak_d76, developerKey: 'kodak_d76_1_1', combo: { dilution: '1:1' }, tankVolumeMl: 473, rollsInTank: 2 });
    check('D-76 1+1 2 rolls in 473mL triggers +10% with no 474mL warning', d76_2r.d76Boost && !d76_2r.warnings.length, JSON.stringify(d76_2r));
    for (const [rollsInTank, tankVolumeMl, expected] of [[1,237,true],[1,473,false],[2,946,false],[3,500,false],[2,500,false]]) {
        const mix = computeDilutionMix({ developer: db.developers.kodak_d76, developerKey: 'kodak_d76_1_1', combo: { dilution: '1:1' }, tankVolumeMl, rollsInTank });
        check(`D-76 1+1 adjustment for ${rollsInTank} rolls in ${tankVolumeMl} mL`, mix.d76Boost === expected);
    }
    const d76_1r = computeDilutionMix({ developer: db.developers.kodak_d76, developerKey: 'kodak_d76_1_1', combo: { dilution: '1:1' }, tankVolumeMl: 300, rollsInTank: 1 });
    check('D-76 1+1 1 roll in 300mL reports undocumented load without boosting', !d76_1r.d76Boost && d76_1r.warnings.length === 1, JSON.stringify(d76_1r));
    const now = new Date('2026-12-23T12:00:00Z');
    const tet = (state, rolls) => getShelfLifeStatus(db.developers.tetenal_e6_kit, '2026-12-01', state, now, rolls);
    check('Tetenal E-6 shelf life separates full fresh/used and unknown headspace', tet('full',0).limitDays === 56 && tet('full',1).status === 'expired' && tet('half',0).status === 'unknown');
    const ke6Fresh = getShelfLifeStatus(db.developers.kodak_e6_kit, '2026-12-20', 'nitrogen', now);
    const ke6Soon = getShelfLifeStatus(db.developers.kodak_e6_kit, '2026-12-01', 'nitrogen', now);
    check('TI2443 full bottle alone does not establish nitrogen storage', getShelfLifeStatus(db.developers.kodak_e6_kit, '2026-12-01', 'full', now).status === 'unknown');
    const ke6HalfExp = getShelfLifeStatus(db.developers.kodak_e6_kit, '2026-12-10', 'half', now);
    check('Kodak E-6 TI2443 3 days under nitrogen = fresh', ke6Fresh.status === 'fresh', JSON.stringify(ke6Fresh));
    check('Kodak E-6 TI2443 22 days under nitrogen = soon', ke6Soon.status === 'soon', JSON.stringify(ke6Soon));
    check('Kodak E-6 TI2443 13 days half-full = expired (1 wk limit)', ke6HalfExp.status === 'expired', JSON.stringify(ke6HalfExp));
    const ilfExp = getShelfLifeStatus(db.developers.ilford_ilfosol_3, '2024-10-01', 'full', now);
    const ilfHalfSoon = getShelfLifeStatus(db.developers.ilford_ilfosol_3, '2026-09-15', 'half', now);
    check('Ilfosol 3 >24 months full = expired (Sept 2024 sheet)', ilfExp.status === 'expired', JSON.stringify(ilfExp));
    check('Ilfosol 3 half-full 4-month limit uses soon warning', ilfHalfSoon.status === 'soon' && ilfHalfSoon.limitDays === 119, JSON.stringify(ilfHalfSoon));
    const id11HalfExp = getShelfLifeStatus(db.developers.ilford_id11, '2026-11-20', 'half', now);
    check('Ilford powder stock half-full 1 month limit = expired', id11HalfExp.status === 'expired' && id11HalfExp.limitDays === 28, JSON.stringify(id11HalfExp));
    const rodOld = getShelfLifeStatus(db.developers.adox_rodinal, '2025-01-01', 'half', now);
    check('Rodinal ~2 yr half-full = still fresh', rodOld.status === 'fresh', JSON.stringify(rodOld));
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

console.log('Full JS parity snapshot');
{
    const cases = JSON.parse(readFileSync(join(root, 'scripts', 'parity-cases.json'), 'utf8'));
    const mismatches = [];
    for (const c of cases) {
        const film = db.films[c.film];
        const developer = resolveDeveloper(db.developers, c.developer);
        const baseData = findDeveloperData(film, c.developer);
        const r = computeDevelopmentTime({
            film,
            developer,
            baseData,
            temperature: c.temperature,
            pushPull: c.pushPull,
            rotary: c.rotary,
            globalTemperatureTable: db.temperature_compensation,
            filmGeneration: c.filmGeneration ?? null,
            crossProcessOptIn: !!c.crossProcessOptIn,
        });
        const id = `${c.film}/${c.developer}/${c.rotary ? 'rotary' : 'manual'}@${c.temperature}/${c.pushPull}`;
        if (c.error) {
            if (!r.error) mismatches.push(`${id}: expected error, got ${r.time}`);
            continue;
        }
        if (r.error) { mismatches.push(`${id}: unexpected error ${r.error}`); continue; }
        if (Math.abs(r.time - c.time) > 1e-6) mismatches.push(`${id}: time ${r.time} != ${c.time}`);
        if ((r.basis || null) !== (c.basis || null)) mismatches.push(`${id}: basis ${r.basis} != ${c.basis}`);
        if (!!r.hasMethodSchedule !== !!c.hasMethodSchedule) mismatches.push(`${id}: hasMethodSchedule ${r.hasMethodSchedule} != ${c.hasMethodSchedule}`);
    }
    check(`JS engine matches all ${cases.length} parity snapshot cases`, mismatches.length === 0, mismatches.slice(0, 5).join('; '));
}

if (failures > 0) {
    console.error(`\n${failures} calculator test(s) failed`);
    process.exit(1);
}
console.log('\nAll calculator tests passed');
