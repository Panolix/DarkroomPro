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
    getMinimumConcentrateNote,
    getHighIsoReuseWarning,
    getShortTimeTip,
    getProvenanceBadge,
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
    check('Acros original (AF3-095E)/D-76 24C = 5.25', approx(acros1.time, 5.25) && acros1.basis === 'exact_schedule', JSON.stringify(acros1));
    const { result: acrosHc } = calc('fuji_acros_100', 'kodak_hc110_b', 20, 0);
    check('Acros original/HC-110 B = 4.5 (EI 80 sheet)', approx(acrosHc.time, 4.5) && /EI 80/.test(acrosHc.source || ''), JSON.stringify(acrosHc));
    const { result: n400_id11 } = calc('fuji_neopan_400', 'ilford_id11_stock', 20, 2);
    check('Neopan 400/ID-11 stock +2 = 12.5 (Fuji p.4)', approx(n400_id11.time, 12.5), JSON.stringify(n400_id11));
    const { result: n400_mic26 } = calc('fuji_neopan_400', 'ilford_microphen_stock', 26, 0);
    check('Neopan 400/Microphen stock 26C NR blocked', typeof n400_mic26.error === 'string', JSON.stringify(n400_mic26));
    const { result: n400_xr } = calc('fuji_neopan_400', 'kodak_xtol_stock', 20, 0, { rotary: true, rotaryCompensation: 15 });
    check('Neopan 400/XTOL rotary 20C = 6.0 without extra % (J-109 p.9)', approx(n400_xr.time, 6.0) && n400_xr.rotaryAdjusted === false, JSON.stringify(n400_xr));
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
    const { result: ue6r2 } = calc('fuji_provia_100f', 'unicolor_e6_kit', 40.6, 0, { rotary: true, rollsDeveloped: 2 });
    check('Unicolor E-6 rotary reuse +4% compound (2 rolls) = 6.76', approx(ue6r2.time, 6.5 * 1.04, 1e-6), JSON.stringify(ue6r2));
    const { result: ue6r4 } = calc('fuji_provia_100f', 'unicolor_e6_kit', 40.6, 0, { rotary: true, rollsDeveloped: 4 });
    check('Unicolor E-6 rotary reuse +4% compound (4 rolls) = 7.0304', approx(ue6r4.time, 6.5 * 1.04 * 1.04, 1e-6), JSON.stringify(ue6r4));
    const { result: te6Use2 } = calc('fuji_provia_100f', 'tetenal_e6_kit', 38, 0, { rollsDeveloped: 4, volumeMl: 1000 });
    check('Tetenal E-6 1L use 2 FD = 6:30', approx(te6Use2.time, 6.5), JSON.stringify(te6Use2));
    const { result: te6_500 } = calc('fuji_provia_100f', 'tetenal_e6_kit', 38, 0, { rollsDeveloped: 2, volumeMl: 500 });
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
    check('exact schedule refuses opt-in estimate override', typeof est.error === 'string', JSON.stringify(est));
}
{
    const { result } = calc('fomapan_100', 'kodak_d76_1_3', 20, 1);
    check('Fomapan 100/D-76 1+3 +1 blocked without published time', typeof result.error === 'string', JSON.stringify(result));
    const { result: est } = calc('fomapan_100', 'kodak_d76_1_3', 20, 1, { allowEstimated: true });
    check('Fomapan opt-in estimate 25.5', approx(est.time, 25.5) && est.estimated, JSON.stringify(est));
}
{
    const { result: rodM } = calc('kodak_tri_x_400', 'adox_rodinal_1_25', 20, 0);
    const { result: rodR } = calc('kodak_tri_x_400', 'adox_rodinal_1_25', 20, 0, { rotary: true, rotaryCompensation: 15 });
    const { result: rod24 } = calc('kodak_tri_x_400', 'adox_rodinal_1_25', 24, 0);
    check('Tri-X/Rodinal 1+25 Agfa tank = 7.0', approx(rodM.time, 7.0), JSON.stringify(rodM));
    check('Tri-X/Rodinal 1+25 Agfa drum = 5.0 without extra %', approx(rodR.time, 5.0) && rodR.rotaryAdjusted === false, JSON.stringify(rodR));
    check('Tri-X/Rodinal 1+25 24C blocked (20C only sheet)', typeof rod24.error === 'string', JSON.stringify(rod24));
    const { result: f100r } = calc('fomapan_100', 'adox_rodinal_1_25', 20, 0);
    const { result: f400r } = calc('fomapan_400', 'adox_rodinal_1_25', 20, 0);
    check('Fomapan 100/R09 1+25 = 4.0 with short-time warning', approx(f100r.time, 4.0) && !!f100r.warning, JSON.stringify(f100r));
    check('Fomapan 400/R09 1+25 = 5.5 (Compard R09 2023)', approx(f400r.time, 5.5) && f400r.basis === 'exact_schedule', JSON.stringify(f400r));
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
    const t38_500 = calc('kodak_portra_400', 'tetenal_c41_kit', 38, 0, { rollsDeveloped: 2, volumeMl: 500 }).result;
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

console.log('E-6 agitation adjustment');
{
    const dev = db.developers.kodak_e6_kit;
    check('Kodak E-6 manual +15s', getAgitationAdjustment({ type: 'slide' }, dev, false)?.seconds === 15);
    check('Kodak E-6 rotary 0s', getAgitationAdjustment({ type: 'slide' }, dev, true) === null);
}

console.log('Safety rules, Fuji D-76 reuse & provenance');
{
    check('Rodinal 1+50 min concentrate note', /5 mL/.test(getMinimumConcentrateNote(db.developers.adox_rodinal, 'adox_rodinal_1_50') || ''));
    check('XTOL 1+1 min stock note', /100 mL/.test(getMinimumConcentrateNote(db.developers.kodak_xtol, 'kodak_xtol_1_1') || ''));
    check('D-76 1+1 2-roll +10% note', /\+10%/.test(getMinimumConcentrateNote(db.developers.kodak_d76, 'kodak_d76_1_1') || ''));
    check('HC-110 B min syrup note', /6 mL/.test(getMinimumConcentrateNote(db.developers.kodak_hc110, 'kodak_hc110_b') || ''));
    const tc41 = db.developers.tetenal_c41_kit;
    check('Tetenal C-41 ISO 400 warn at roll 12 (1L)', /12 rolls/.test(getHighIsoReuseWarning(db.films.kodak_portra_400, tc41, 12, 1000) || ''));
    check('Tetenal C-41 ISO 400 no warn at roll 11 (1L)', getHighIsoReuseWarning(db.films.kodak_portra_400, tc41, 11, 1000) === null);
    check('Tetenal C-41 ISO 160 no high-ISO warn', getHighIsoReuseWarning(db.films.kodak_portra_160, tc41, 12, 1000) === null);
    check('Tetenal C-41 ISO 400 warn at roll 6 (500mL)', /6 rolls/.test(getHighIsoReuseWarning(db.films.kodak_portra_400, tc41, 6, 500) || ''));
    check('shortTimeTip suggests B/E for HC-110 A', /Dilution B/.test(getShortTimeTip({ type: 'black_white' }, 'kodak_hc110_a', 2.5) || ''));
    check('shortTimeTip null at 7.5 min', getShortTimeTip({ type: 'black_white' }, 'kodak_hc110_a', 7.5) === null);
    check('provenanceBadge exact_schedule = Manufacturer PDF', getProvenanceBadge('exact_schedule').label === 'Manufacturer PDF');
    check('provenanceBadge stored_time = Community Starting Point', getProvenanceBadge('stored_time').label === 'Community Starting Point');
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

console.log('Dilution mixing helper & shelf-life tracker');
{
    const p150 = parseDilutionRatio('1:50');
    check('parseDilutionRatio 1:50', p150.concParts === 1 && p150.waterParts === 50 && !p150.isStock);
    check('parseDilutionRatio stock', parseDilutionRatio('stock').isStock);
    const rod250 = computeDilutionMix({ developer: db.developers.adox_rodinal, developerKey: 'adox_rodinal_1_50', combo: { dilution: '1:50' }, tankVolumeMl: 250, rollsInTank: 1 });
    check('Rodinal 1+50 250mL rounds concentrate up to 5mL + 245mL water', rod250.concentrateMl === 5 && rod250.waterMl === 245 && rod250.roundedUp, JSON.stringify(rod250));
    const rod2r = computeDilutionMix({ developer: db.developers.adox_rodinal, developerKey: 'adox_rodinal_1_50', combo: { dilution: '1:50' }, tankVolumeMl: 300, rollsInTank: 2 });
    check('Rodinal 1+50 2 rolls in 300mL warns under minimum strength', rod2r.warnings.some(w => /Under minimum/.test(w)), JSON.stringify(rod2r));
    const xtol2r = computeDilutionMix({ developer: db.developers.kodak_xtol, developerKey: 'kodak_xtol_1_1', combo: { dilution: '1:1' }, tankVolumeMl: 300, rollsInTank: 2 });
    check('XTOL 1+1 2 rolls in 300mL warns <200mL stock', xtol2r.warnings.some(w => /200 mL/.test(w)), JSON.stringify(xtol2r));
    const hc2r = computeDilutionMix({ developer: db.developers.kodak_hc110, developerKey: 'kodak_hc110_b', combo: { dilution: '1:31' }, tankVolumeMl: 300, rollsInTank: 2 });
    check('HC-110 B 2 rolls in 300mL warns <12mL syrup', hc2r.warnings.some(w => /12 mL/.test(w)), JSON.stringify(hc2r));
    const d76_2r = computeDilutionMix({ developer: db.developers.kodak_d76, developerKey: 'kodak_d76_1_1', combo: { dilution: '1:1' }, tankVolumeMl: 473, rollsInTank: 2 });
    check('D-76 1+1 2 rolls in 473mL triggers +10% boost', d76_2r.d76TwoRollBoost === true, JSON.stringify(d76_2r));
    const d76_1r = computeDilutionMix({ developer: db.developers.kodak_d76, developerKey: 'kodak_d76_1_1', combo: { dilution: '1:1' }, tankVolumeMl: 300, rollsInTank: 1 });
    check('D-76 1+1 1 roll in 300mL no boost', d76_1r.d76TwoRollBoost === false && d76_1r.warnings.length === 0, JSON.stringify(d76_1r));
    const now = new Date('2026-12-23T12:00:00Z');
    const ke6Fresh = getShelfLifeStatus(db.developers.kodak_e6_kit, '2026-12-20', 'full', now);
    const ke6Soon = getShelfLifeStatus(db.developers.kodak_e6_kit, '2026-12-01', 'full', now);
    const ke6HalfExp = getShelfLifeStatus(db.developers.kodak_e6_kit, '2026-12-10', 'half', now);
    check('Kodak E-6 TI2443 3 days full = fresh', ke6Fresh.status === 'fresh', JSON.stringify(ke6Fresh));
    check('Kodak E-6 TI2443 22 days full = soon', ke6Soon.status === 'soon', JSON.stringify(ke6Soon));
    check('Kodak E-6 TI2443 13 days half-full = expired (1 wk limit)', ke6HalfExp.status === 'expired', JSON.stringify(ke6HalfExp));
    const ilfExp = getShelfLifeStatus(db.developers.ilford_ilfosol_3, '2026-06-01', 'full', now);
    check('Ilfosol 3 >4 months full = expired', ilfExp.status === 'expired', JSON.stringify(ilfExp));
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

if (failures > 0) {
    console.error(`\n${failures} calculator test(s) failed`);
    process.exit(1);
}
console.log('\nAll calculator tests passed');
