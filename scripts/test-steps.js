import { STEP_LIBRARY, buildPresetSteps, buildKitProcessSteps, createStep, summarizeSteps, buildAgitationCues, describeAgitation } from '../steps.js';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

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

const bwCombo = { temperature_c: 20, agitation_initial_seconds: 30, agitation_interval_seconds: 10, agitation_frequency_minutes: 1 };
const c41Combo = { developer_temp_c: 37.8, agitation_initial_seconds: 30, agitation_interval_seconds: 15, agitation_frequency_minutes: 0.5 };
const e6Combo = { first_dev_temp_c: 37.8, agitation_initial_seconds: 15, agitation_interval_seconds: 15, agitation_frequency_minutes: 0.5 };

console.log('B&W preset');
const bwSteps = buildPresetSteps({ type: 'black_white' }, bwCombo, 7.5);
check('single developer step', bwSteps.length === 1, JSON.stringify(bwSteps.map(s => s.name)));
check('developer time applied', bwSteps[0].time_minutes === 7.5);
check('developer temp 20C', bwSteps[0].temperature_c === 20);
const bwRotarySteps = buildPresetSteps({ type: 'black_white' }, bwCombo, 7.5, true);
check('rotary B&W preset omits inversion agitation', bwRotarySteps.length === 1 && !bwRotarySteps[0].agitation);

console.log('C-41 preset');
const c41Steps = buildPresetSteps({ type: 'color_negative' }, c41Combo, 3.25);
check('single developer step', c41Steps.length === 1, JSON.stringify(c41Steps.map(s => s.name)));
check('developer uses calculated time', c41Steps[0].time_minutes === 3.25);
check('developer temp 37.8C', c41Steps[0].temperature_c === 37.8);
check('no bath steps preset', !c41Steps.some(s => s.kind !== 'developer'));

console.log('E-6 preset');
const e6Steps = buildPresetSteps({ type: 'slide' }, e6Combo, 6);
check('single first developer step', e6Steps.length === 1 && e6Steps[0].name === 'First Developer', JSON.stringify(e6Steps.map(s => s.name)));
check('first dev temp 37.8C', e6Steps[0].temperature_c === 37.8);

console.log('Step library');
check('all library times are empty', Object.values(STEP_LIBRARY).every(entry => entry.time == null), JSON.stringify(Object.entries(STEP_LIBRARY).filter(([, v]) => v.time != null)));
check('generic step types only', Object.keys(STEP_LIBRARY).join(',') === 'developer,first_dev,stop,reversal,color_dev,bleach,blix,fixer,wash,stabilizer,custom');
check('stop has no default time', createStep('stop').time_minutes === null);
check('fixer has no default time', createStep('fixer').time_minutes === null);
check('stabilizer has no default time', createStep('stabilizer').time_minutes === null);
check('custom has no default time', createStep('custom').time_minutes === null);
check('custom developer step gets default agitation', !!createStep('developer').agitation);
check('custom fixer has no agitation', !createStep('fixer').agitation);
check('overrides apply', createStep('fixer', { time_minutes: 3, temperature_c: 20 }).time_minutes === 3);
check('new step temperature default applies', createStep('fixer', { temperature_c: 37.8 }).temperature_c === 37.8);

console.log('Agitation cues');
const agitationSteps = buildPresetSteps({ type: 'black_white' }, bwCombo, 7.5);
check('preset step has agitation', !!agitationSteps[0].agitation && agitationSteps[0].agitation.initialSeconds === 30);

const cues = buildAgitationCues(agitationSteps[0]);
check('cue count for 7.5 min at 1/min', cues.length === 8, JSON.stringify(cues));
check('first cue starts at 0', cues[0].startSeconds === 0 && cues[0].durationSeconds === 30);
check('second cue at 60s', cues[1].startSeconds === 60);
check('no cues without agitation', buildAgitationCues({ name: 'Fixer', kind: 'fixer', time_minutes: 5 }).length === 0);
check('no cues for untimed step', buildAgitationCues({ name: 'Rinse', kind: 'wash', time_minutes: null, agitation: { initialSeconds: 10, intervalSeconds: 5, frequencyMinutes: 1 } }).length === 0);

const rapidCues = buildAgitationCues({ name: 'Developer', kind: 'developer', time_minutes: 1, agitation: { initialSeconds: 5, intervalSeconds: 5, frequencyMinutes: 0.5 } });
check('cues every 30s give 2 entries', rapidCues.length === 2, JSON.stringify(rapidCues));

const subMinuteCues = buildAgitationCues({ name: 'Developer', kind: 'developer', time_minutes: 2, agitation: { initialSeconds: 8, intervalSeconds: 8, frequencyMinutes: 0.75 } });
check('custom cues every 45s', subMinuteCues.length === 3 && subMinuteCues[1].startSeconds === 45, JSON.stringify(subMinuteCues));

const tightCues = buildAgitationCues({ name: 'Developer', kind: 'developer', time_minutes: 195 / 60, drain_seconds: 15, agitation: { initialSeconds: 30, intervalSeconds: 2, frequencyMinutes: 0.25 } });
check('tight cadence never overlaps the 30s initial agitation', tightCues.length > 0 && tightCues.every((cue, i) => i === 0 || cue.startSeconds >= tightCues[i - 1].startSeconds + tightCues[i - 1].durationSeconds), JSON.stringify(tightCues));
check('cues stop before included drain', tightCues.every(cue => cue.startSeconds + cue.durationSeconds <= 195), JSON.stringify(tightCues));
const cs41Cues = buildAgitationCues({ name: 'Developer', kind: 'developer', time_minutes: 50, drain_seconds: 10, agitation: { initialSeconds: 60, intervalSeconds: 4, frequencyMinutes: 2, repeatInversions: 4 } });
check('CS41 22C agitation starts 0-60s then 4 inversions every 2min', cs41Cues[0].durationSeconds === 60 && cs41Cues[1].startSeconds === 120 && cs41Cues[1].durationSeconds === 4, JSON.stringify(cs41Cues.slice(0,3)));
check('CS41 cues are non-overlapping and before drain', cs41Cues.every((cue, i) => (i === 0 || cue.startSeconds >= cs41Cues[i - 1].startSeconds + cs41Cues[i - 1].durationSeconds) && cue.startSeconds + cue.durationSeconds <= 2990), JSON.stringify(cs41Cues.slice(-3)));
check('agitation description includes inversion count', describeAgitation({ initialSeconds: 60, intervalSeconds: 4, frequencyMinutes: 2, repeatInversions: 4 }).includes('4 inversions'));
check('agitation description', describeAgitation({ initialSeconds: 30, intervalSeconds: 10, frequencyMinutes: 1 }).includes('Agitate 30s'));
check('description formats sub-minute frequency in seconds', describeAgitation({ initialSeconds: 8, intervalSeconds: 8, frequencyMinutes: 0.75 }).includes('every 45s'));
check('description omits a zero initial agitation', !describeAgitation({ initialSeconds: 0, intervalSeconds: 10, frequencyMinutes: 1 }).includes('at start'));

console.log('Summary');
const userSteps = [
    createStep('developer', { time_minutes: 3.25 }),
    createStep('blix', { time_minutes: 6.5 }),
    createStep('wash'),
    createStep('stabilizer'),
];
const summary = summarizeSteps(userSteps);
check('count', summary.count === 4);
check('timed seconds', summary.timedSeconds === Math.round((3.25 + 6.5) * 60));
check('has untimed', summary.hasUntimed === true);

console.log('Verified multi-bath kit sequences');
{
    const cs41 = buildKitProcessSteps(db.films.kodak_portra_400, db.developers.cinestill_c41_kit, c41Combo, 3.5, { temperature: 39 });
    const blix = buildAgitationCues(cs41[1]);
    check('CS41 Blix uses standard 10s then 4 inversions every 30s', blix[0]?.durationSeconds === 10 && blix[1]?.startSeconds === 30 && cs41[1].agitation?.repeatInversions === 4);
    check('CS41 wash is quiet; stabilizer only cues at the start', !buildAgitationCues(cs41[2]).length && buildAgitationCues(cs41[3]).length === 1 && describeAgitation(cs41[3].agitation) === 'Agitate for the first 15s only');
    const belliniSteps = buildKitProcessSteps(db.films.kodak_portra_400, db.developers.bellini_c41_kit, db.films.kodak_portra_400.developers.bellini_c41_kit, 3.5, { temperature: 38, rollsDeveloped: 4 });
    check('Bellini 4-bath includes Pre-heat, Dev, Bleach RA, Fixer RA, Stabilizer', belliniSteps.map(s => s.name).join(',') === 'Pre-heat,Developer,Bleach RA,Fixer RA,Stabilizer', JSON.stringify(belliniSteps.map(s => s.name)));
    check('Bellini uses calculated developer time', belliniSteps[1].time_minutes === 3.5);
    const t38b2 = buildKitProcessSteps(db.films.kodak_portra_400, db.developers.tetenal_c41_kit, db.films.kodak_portra_400.developers.tetenal_c41_kit, 3.5, { temperature: 38, rollsDeveloped: 4 });
    check('Tetenal C-41 38C band 2 updates Bleach-Fix to 6:00', t38b2[2].time_minutes === 6.0, JSON.stringify(t38b2[2]));
    const t38_500 = buildKitProcessSteps(db.films.kodak_portra_400, db.developers.tetenal_c41_kit, db.films.kodak_portra_400.developers.tetenal_c41_kit, 3.5, { temperature: 38, rollsDeveloped: 2, volumeMl: 500 });
    check('Tetenal C-41 500mL band 2 updates Bleach-Fix to 6:00', t38_500[2].time_minutes === 6.0, JSON.stringify(t38_500[2]));
    const te6_500 = buildKitProcessSteps(db.films.fuji_provia_100f, db.developers.tetenal_e6_kit, db.films.fuji_provia_100f.developers.tetenal_e6_kit, 6.5, { temperature: 38, rollsDeveloped: 2, volumeMl: 500 });
    check('Tetenal E-6 500mL use 2 updates CD and BX to 7:00', te6_500[3].time_minutes === 7.0 && te6_500[5].time_minutes === 7.0, JSON.stringify(te6_500.map(s => [s.name, s.time_minutes])));
    check('Tetenal manual developers and Blix have counted inversions', [1, 3, 5].every(i => {
        const cues = buildAgitationCues(te6_500[i]);
        return cues[0]?.durationSeconds === 15 && cues[1]?.startSeconds === 15 && cues[2]?.startSeconds === 30 &&
            describeAgitation(te6_500[i].agitation) === 'Agitate 15s at start, then 1 inversion every 15s';
    }));
    check('Tetenal pre-warm and washes stay quiet', [0, 2, 4, 6].every(i => !buildAgitationCues(te6_500[i]).length));
    const te6Rotary = buildKitProcessSteps(db.films.fuji_provia_100f, db.developers.tetenal_e6_kit, e6Combo, 6.25, { temperature: 38, rotary: true });
    check('rotary kit does not inherit inversion cues', te6Rotary.every(step => !step.agitation));
    const pull3 = buildKitProcessSteps(db.films.fuji_provia_100f, db.developers.tetenal_e6_kit, e6Combo, 6.5, { temperature:29, rollsDeveloped:2, volumeMl:500 });
    check('Tetenal Pull 3 changes FD temperature only, preserves use 2 and wash ranges', pull3[1].temperature_c === 29 && pull3[2].temperature_c === 38 && pull3[3].temperature_c === 38 && pull3[3].time_minutes === 7 && pull3[5].time_minutes === 7 && /33–39/.test(pull3[6].note));
    const uc = db.developers.unicolor_c41_kit;
    for (const [temperature, minutes] of [[23.9,8],[26.7,8],[29.4,8],[32.2,8],[35,7],[40,6.5]]) {
        const steps = buildKitProcessSteps(db.films.kodak_portra_400, uc, db.films.kodak_portra_400.developers.unicolor_c41_kit, 3.5, {temperature, rotary:true});
        check(`Unicolor K-2 rotary Blix ${temperature}°C`, steps[2].temperature_c === temperature && steps[2].time_minutes === minutes);
    }
    const hand = buildKitProcessSteps(db.films.kodak_portra_400, uc, db.films.kodak_portra_400.developers.unicolor_c41_kit, 3.5, {temperature:38.9});
    check('K-2 hand Blix and initial-only stabilizer', hand[2].time_minutes === 6.5 && /35–40.6/.test(hand[2].note) && buildAgitationCues(hand[4]).length === 1);
    for (const [rotary, cd, bx] of [[false,[7,6.5,6,5.5,4.5],[15,10,10,10,6.5]],[true,[7,6.75,6.5,6,4.5],[15,9.5,9,8.5,6.5]]]) {
        const kit = db.developers.unicolor_e6_kit;
        const schedule = kit.exact_schedule.methods[rotary ? 'rotary' : 'manual'];
        schedule.temperatures_c.forEach((temperature,i) => {
            const steps = buildKitProcessSteps(db.films.fuji_provia_100f,kit,db.films.fuji_provia_100f.developers.unicolor_e6_kit,schedule.times_minutes[0][i],{temperature,rotary});
            check(`Rapid E-6 ${rotary ? 'rotary' : 'hand'} ${temperature}°C bath table`, [0,1,3,5].every(j=>steps[j].temperature_c===temperature) && steps[3].time_minutes===cd[i] && steps[5].time_minutes===bx[i] && [2,4].every(j=>steps[j].time_minutes===null && steps[j].confirm_before_next));
        });
    }
    const t45 = buildKitProcessSteps(db.films.kodak_portra_400, db.developers.tetenal_c41_kit, db.films.kodak_portra_400.developers.tetenal_c41_kit, 2.0, { temperature: 45 });
    check('Tetenal C-41 45C picks rapid one-shot steps', t45[2].time_minutes === 3.5 && t45[4].time_minutes === 0.5, JSON.stringify(t45));
    const ke6Manual = buildKitProcessSteps(db.films.kodak_ektachrome_e100, db.developers.kodak_e6_kit, db.films.kodak_ektachrome_e100.developers.kodak_e6_kit, 6.0, { temperature: 37.8, rotary: false });
    const ke6Rotary = buildKitProcessSteps(db.films.kodak_ektachrome_e100, db.developers.kodak_e6_kit, db.films.kodak_ektachrome_e100.developers.kodak_e6_kit, 6.0, { temperature: 37.8, rotary: true });
    check('Kodak E-6 TI2443 manual Color Dev is 6:00', ke6Manual.find(s => s.name === 'Color Developer')?.time_minutes === 6.0);
    check('Kodak E-6 TI2443 rotary Color Dev is 4:00', ke6Rotary.find(s => s.name === 'Color Developer')?.time_minutes === 4.0);
    check('Kodak reversal, pre-bleach and final rinse only agitate initially', [2, 4, 8].every(i => {
        const cues = buildAgitationCues(ke6Manual[i]);
        return cues.length === 1 && cues[0].startSeconds === 0 && cues[0].durationSeconds === 15;
    }));
    const be6Steps = buildKitProcessSteps(db.films.kodak_ektachrome_e100, db.developers.bellini_e6_kit, db.films.kodak_ektachrome_e100.developers.bellini_e6_kit, 6.5, { temperature: 38, rollsDeveloped: 6 });
    check('Bellini E-6 6-Bath has 12 steps and updates Color Dev to 6:30 on rolls 7-12', be6Steps.length === 12 && be6Steps.find(s => s.name === 'Color Developer')?.time_minutes === 6.5, JSON.stringify(be6Steps.map(s => [s.name, s.time_minutes])));
    const bwFallback = buildKitProcessSteps(db.films.kodak_tri_x_400, db.developers.kodak_d76, db.films.kodak_tri_x_400.developers.kodak_d76_stock, 6.75, { temperature: 20 });
    check('B&W still returns single developer step by default', bwFallback.length === 1 && bwFallback[0].kind === 'developer');
    const ilfordFull = buildKitProcessSteps(db.films.ilford_hp5_plus, db.developers.ilford_id11, db.films.ilford_hp5_plus.developers.ilford_id11_stock, 7.5, { temperature: 20, includeBwBaths: true });
    check('Ilford B&W full sequence has 5 steps + pre-rinse warning + 5/10/20 wash', ilfordFull.length === 5 && /pre-rinse/i.test(ilfordFull[0].note || '') && /5 inv/.test(ilfordFull[3].note || ''), JSON.stringify(ilfordFull));
    const kodakFull = buildKitProcessSteps(db.films.kodak_tri_x_400, db.developers.kodak_d76, db.films.kodak_tri_x_400.developers.kodak_d76_stock, 6.75, { temperature: 20, includeBwBaths: true });
    check('Kodak B&W full sequence uses Photo-Flo and 10 min wash', kodakFull.length === 5 && kodakFull[3].time_minutes === 10 && /Photo-Flo/.test(kodakFull[4].name), JSON.stringify(kodakFull));
    const fujiFull = buildKitProcessSteps(db.films.fuji_acros_ii_100, db.developers.kodak_d76, db.films.fuji_acros_ii_100.developers.kodak_d76_stock, 7.25, { temperature: 20, includeBwBaths: true });
    check('Fuji B&W full sequence uses 20 min wash and Driwel', fujiFull.length === 5 && fujiFull[3].time_minutes === 20 && /Driwel/.test(fujiFull[4].name), JSON.stringify(fujiFull));
    const fomaFull = buildKitProcessSteps(db.films.fomapan_100, db.developers.kodak_d76, db.films.fomapan_100.developers.kodak_d76_stock, 6.5, { temperature: 20, includeBwBaths: true });
    check('Foma B&W full sequence uses 10s stop and 3 min rapid fix', fomaFull.length === 5 && approx(fomaFull[1].time_minutes, 0.17) && fomaFull[2].time_minutes === 3.0, JSON.stringify(fomaFull));
    check('Ilford full sequence fixer uses the top of the published 2–5 min range', ilfordFull[2].time_minutes === 5 && /2–5 min/.test(ilfordFull[2].note || ''), JSON.stringify(ilfordFull[2]));
    const ilfordFixerCues = buildAgitationCues(ilfordFull[2]);
    check('Ilford fixer exposes 4 inversions first 10s of each minute', ilfordFull[2].agitation?.repeatInversions === 4 && ilfordFull[2].agitation?.frequencyMinutes === 1 && ilfordFixerCues[0]?.durationSeconds === 10 && ilfordFixerCues[1]?.startSeconds === 60, JSON.stringify(ilfordFixerCues.slice(0, 3)));
    const kodakFixerCues = buildAgitationCues(kodakFull[2]);
    check('Kodak fixer exposes 30s initial + 5s/30s cues', kodakFull[2].agitation?.frequencyMinutes === 0.5 && kodakFixerCues[0]?.durationSeconds === 30 && kodakFixerCues[1]?.startSeconds === 30 && kodakFixerCues[1]?.durationSeconds === 5, JSON.stringify(kodakFixerCues.slice(0, 3)));
    const ilfordFullRotary = buildKitProcessSteps(db.films.ilford_hp5_plus, db.developers.ilford_id11, db.films.ilford_hp5_plus.developers.ilford_id11_stock, 7.5, { temperature: 20, includeBwBaths: true, rotary: true });
    check('rotary B&W full sequence has no inversion agitation cues', ilfordFullRotary.length === 5 && ilfordFullRotary.every(step => !step.agitation));

    const flexDev = db.developers.kodak_flexicolor_c41;
    const portra = db.films.kodak_portra_400;
    const te6Dev = db.developers.tetenal_e6_kit;
    const provia = db.films.fuji_provia_100f;
    const te6Together = buildKitProcessSteps(provia, te6Dev, provia.developers.tetenal_e6_kit, 6.25, { temperature: 38, volumeMl: 500, rollsDeveloped: 0, loadBandIndex: 0 });
    check('Tetenal E-6 500 mL 2 rolls together stay on 1-shot Color Dev/BX 6:00', te6Together[3].time_minutes === 6 && te6Together[5].time_minutes === 6, JSON.stringify(te6Together.map(s => [s.name, s.time_minutes])));
    const te6Pair250 = buildKitProcessSteps(provia, te6Dev, provia.developers.tetenal_e6_kit, 6.5, { temperature: 38, volumeMl: 250, rollsDeveloped: 0, loadBandIndex: 1 });
    check('Tetenal E-6 250 mL films 1 & 2 together use 2nd-use Color Dev/BX 7:00', te6Pair250[3].time_minutes === 7 && te6Pair250[5].time_minutes === 7 && te6Pair250[1].time_minutes === 6.5, JSON.stringify(te6Pair250.map(s => [s.name, s.time_minutes])));
    const flexManual = buildKitProcessSteps(portra, flexDev, portra.developers.kodak_flexicolor_c41, 3.25, { temperature: 37.8, rotary: false });
    check('Flexicolor manual sequence = CIS-211 (Dev 3:15, Bleach 6:30, Wash 1:30, Fixer 6:30, Wash 3:15, Final Rinse 1:30)',
        flexManual.map(s => s.name).join(',') === 'Developer,Bleach,Wash,Fixer,Wash,Final Rinse' &&
        flexManual.map(s => s.time_minutes).join(',') === '3.25,6.5,1.5,6.5,3.25,1.5', JSON.stringify(flexManual.map(s => [s.name, s.time_minutes])));
    check('Flexicolor manual bath agitation follows CIS-211 (30s initial, 5s/30s; final rinse initial only)',
        flexManual[0].agitation.frequencyMinutes === 0.25 && flexManual[1].agitation.frequencyMinutes === 0.5 && flexManual[3].agitation.frequencyMinutes === 0.5 &&
        flexManual[5].agitation.initialOnly === true && flexManual[5].agitation.initialSeconds === 30 &&
        flexManual.every(s => s.drain_seconds === 10), JSON.stringify(flexManual.map(s => s.agitation)));
    const flexRotary = buildKitProcessSteps(portra, flexDev, portra.developers.kodak_flexicolor_c41, 3.25, { temperature: 37.8, rotary: true });
    check('Flexicolor rotary sequence = Z-131 Table 3-4 (Dev, Bleach III, Fixer, Wash, Stabilizer; no intermediate washes)',
        flexRotary.map(s => s.name).join(',') === 'Developer,Bleach III,Fixer,Wash,Stabilizer' &&
        flexRotary.map(s => s.time_minutes).join(',') === '3.25,6.5,6.5,3,1.5' &&
        flexRotary.every(s => s.drain_seconds === 10 && !s.agitation), JSON.stringify(flexRotary.map(s => [s.name, s.time_minutes, s.drain_seconds])));
    check('Flexicolor rotary Developer note forbids warm water pre-soak', /pre-soak/.test(flexRotary[0].note || '') && /do not immerse/i.test(flexRotary[0].note || ''));
    const syntheticDev = {
        name: 'Synthetic kit',
        process_steps: [
            { name: 'First Developer', kind: 'developer', time_minutes: 1 },
            { name: 'Color Developer', kind: 'developer', minutes_by_process_temperature_c: { '21.0': 7, '38.0': 4.5 } },
        ],
    };
    const syntheticSteps = buildKitProcessSteps({ type: 'slide' }, syntheticDev, {}, 1, { temperature: 21 });
    check('temperature-keyed bath matches "21.0" numerically', syntheticSteps[1].time_minutes === 7, JSON.stringify(syntheticSteps[1]));
}

function approx(a, b, eps = 0.01) {
    return Math.abs(a - b) <= eps;
}

if (failures > 0) {
    console.error(`\n${failures} step test(s) failed`);
    process.exit(1);
}
console.log('\nAll step tests passed');
