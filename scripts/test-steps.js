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
    const belliniSteps = buildKitProcessSteps(db.films.kodak_portra_400, db.developers.bellini_c41_kit, db.films.kodak_portra_400.developers.bellini_c41_kit, 3.5, { temperature: 38, rollsDeveloped: 4 });
    check('Bellini 4-bath includes Pre-heat, Dev, Bleach RA, Fixer RA, Stabilizer', belliniSteps.map(s => s.name).join(',') === 'Pre-heat,Developer,Bleach RA,Fixer RA,Stabilizer', JSON.stringify(belliniSteps.map(s => s.name)));
    check('Bellini uses calculated developer time', belliniSteps[1].time_minutes === 3.5);
    const t38b2 = buildKitProcessSteps(db.films.kodak_portra_400, db.developers.tetenal_c41_kit, db.films.kodak_portra_400.developers.tetenal_c41_kit, 3.5, { temperature: 38, rollsDeveloped: 4 });
    check('Tetenal C-41 38C band 2 updates Bleach-Fix to 6:00', t38b2[2].time_minutes === 6.0, JSON.stringify(t38b2[2]));
    const t38_500 = buildKitProcessSteps(db.films.kodak_portra_400, db.developers.tetenal_c41_kit, db.films.kodak_portra_400.developers.tetenal_c41_kit, 3.5, { temperature: 38, rollsDeveloped: 2, volumeMl: 500 });
    check('Tetenal C-41 500mL band 2 updates Bleach-Fix to 6:00', t38_500[2].time_minutes === 6.0, JSON.stringify(t38_500[2]));
    const te6_500 = buildKitProcessSteps(db.films.fuji_provia_100f, db.developers.tetenal_e6_kit, db.films.fuji_provia_100f.developers.tetenal_e6_kit, 6.5, { temperature: 38, rollsDeveloped: 2, volumeMl: 500 });
    check('Tetenal E-6 500mL use 2 updates CD and BX to 7:00', te6_500[3].time_minutes === 7.0 && te6_500[5].time_minutes === 7.0, JSON.stringify(te6_500.map(s => [s.name, s.time_minutes])));
    const t45 = buildKitProcessSteps(db.films.kodak_portra_400, db.developers.tetenal_c41_kit, db.films.kodak_portra_400.developers.tetenal_c41_kit, 2.0, { temperature: 45 });
    check('Tetenal C-41 45C picks rapid one-shot steps', t45[2].time_minutes === 3.5 && t45[4].time_minutes === 0.5, JSON.stringify(t45));
    const ke6Manual = buildKitProcessSteps(db.films.kodak_ektachrome_e100, db.developers.kodak_e6_kit, db.films.kodak_ektachrome_e100.developers.kodak_e6_kit, 6.0, { temperature: 37.8, rotary: false });
    const ke6Rotary = buildKitProcessSteps(db.films.kodak_ektachrome_e100, db.developers.kodak_e6_kit, db.films.kodak_ektachrome_e100.developers.kodak_e6_kit, 6.0, { temperature: 37.8, rotary: true });
    check('Kodak E-6 TI2443 manual Color Dev is 6:00', ke6Manual.find(s => s.name === 'Color Developer')?.time_minutes === 6.0);
    check('Kodak E-6 TI2443 rotary Color Dev is 4:00', ke6Rotary.find(s => s.name === 'Color Developer')?.time_minutes === 4.0);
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
}

function approx(a, b, eps = 0.01) {
    return Math.abs(a - b) <= eps;
}

if (failures > 0) {
    console.error(`\n${failures} step test(s) failed`);
    process.exit(1);
}
console.log('\nAll step tests passed');
