// Process step builder - pure functions shared by the UI and the CI tests.
// Steps: { name, kind, time_minutes (null = untimed prompt), temperature_c, agitation? }
// Kit baths use their own published timings and agitation. A blank custom
// duration is an untimed prompt.

const STEP_LIBRARY = {
    developer: { name: 'Developer', kind: 'developer', time: null },
    first_dev: { name: 'First Developer', kind: 'developer', time: null },
    stop: { name: 'Stop Bath', kind: 'stop', time: null },
    reversal: { name: 'Reversal Bath', kind: 'reversal', time: null },
    color_dev: { name: 'Color Developer', kind: 'developer', time: null },
    bleach: { name: 'Bleach', kind: 'bleach', time: null },
    blix: { name: 'Blix', kind: 'blix', time: null },
    fixer: { name: 'Fixer', kind: 'fixer', time: null },
    wash: { name: 'Rinse', kind: 'wash', time: null },
    stabilizer: { name: 'Stabilizer', kind: 'stabilizer', time: null },
    custom: { name: 'Custom Step', kind: 'custom', time: null },
};

const DEFAULT_AGITATION = { initialSeconds: 30, intervalSeconds: 10, frequencyMinutes: 1 };

function agitationFromCombo(combo) {
    if (!combo) return null;
    if (combo.agitation_frequency_minutes == null) return null;
    return {
        initialSeconds: combo.agitation_initial_seconds != null ? combo.agitation_initial_seconds : 30,
        intervalSeconds: combo.agitation_interval_seconds != null ? combo.agitation_interval_seconds : 10,
        frequencyMinutes: combo.agitation_frequency_minutes,
    };
}

function withAgitation(step, combo) {
    const agitation = agitationFromCombo(combo);
    if (agitation) step.agitation = agitation;
    return step;
}

function timed(name, kind, minutes, temperature) {
    return {
        name,
        kind,
        time_minutes: minutes != null ? minutes : null,
        temperature_c: temperature != null ? temperature : null,
    };
}

function buildPresetSteps(film, combo, developerMinutes, rotary = false) {
    if (!film || !combo) return [];
    const agitationCombo = rotary ? null : combo;

    if (film.type === 'black_white') {
        return [withAgitation(timed('Developer', 'developer', developerMinutes, combo.temperature_c || 20), agitationCombo)];
    }

    if (film.type === 'color_negative') {
        return [withAgitation(timed('Developer', 'developer', developerMinutes, combo.developer_temp_c != null ? combo.developer_temp_c : 37.8), agitationCombo)];
    }

    if (film.type === 'slide') {
        return [withAgitation(timed('First Developer', 'developer', developerMinutes, combo.first_dev_temp_c != null ? combo.first_dev_temp_c : 37.8), agitationCombo)];
    }

    return [];
}

function createStep(kind, overrides = {}) {
    const base = STEP_LIBRARY[kind] || STEP_LIBRARY.custom;
    const step = {
        name: overrides.name != null ? overrides.name : base.name,
        kind: base.kind,
        time_minutes: overrides.time_minutes !== undefined ? overrides.time_minutes : null,
        temperature_c: overrides.temperature_c !== undefined ? overrides.temperature_c : null,
    };
    if (base.kind === 'developer') {
        step.agitation = overrides.agitation !== undefined ? overrides.agitation : { ...DEFAULT_AGITATION };
    }
    return step;
}

function summarizeSteps(steps) {
    const list = steps || [];
    let timedSeconds = 0;
    for (const step of list) {
        if (step.time_minutes != null) timedSeconds += Math.round(step.time_minutes * 60);
    }
    return {
        count: list.length,
        timedSeconds,
        hasUntimed: list.some(step => step.time_minutes == null),
    };
}

function describeAgitation(agitation) {
    if (!agitation) return null;
    if (agitation.initialOnly) return `Agitate for the first ${agitation.initialSeconds}s only`;
    const frequency = agitation.frequencyMinutes;
    const every = frequency < 1
        ? `${Math.round(frequency * 60)}s`
        : `${frequency} min`;
    const initial = agitation.initialSeconds > 0
        ? `Agitate ${agitation.initialSeconds}s at start, then `
        : 'Agitate ';
    let amount = `${agitation.intervalSeconds}s`;
    if (agitation.repeatInversions != null) {
        amount = `${agitation.repeatInversions} inversion${agitation.repeatInversions === 1 ? '' : 's'}`;
        if (agitation.intervalSeconds) amount += ` (${agitation.intervalSeconds}s)`;
    }
    return `${initial}${amount} every ${every}`;
}

// Cues are non-overlapping and stop before an included drain interval. The
// initial agitation runs 0..initialSeconds; repeats start at the first cadence
// boundary at or after the initial agitation ends.
function buildAgitationCues(step) {
    const cues = [];
    if (!step || !step.agitation || step.time_minutes == null) return cues;

    const agitation = step.agitation;
    const stepSeconds = Math.round(step.time_minutes * 60);
    if (stepSeconds <= 0) return cues;
    const drainSeconds = Math.max(0, Math.min(stepSeconds, Math.round(Number(step.drain_seconds) || 0)));
    const activeEnd = stepSeconds - drainSeconds;
    if (activeEnd <= 0) return cues;

    const initial = Math.max(0, Math.min(activeEnd, Number(agitation.initialSeconds) || 0));
    if (initial > 0) {
        cues.push({ startSeconds: 0, durationSeconds: initial, initial: true });
    }
    const frequencySeconds = Math.round(agitation.frequencyMinutes * 60);
    if (agitation.initialOnly || !(frequencySeconds > 0)) return cues;
    // A count-only instruction gets a one-tick reminder, not a prescribed duration.
    const interval = Math.max(1, Math.min(frequencySeconds, Number(agitation.intervalSeconds) || 1));

    let start = initial > 0 ? Math.ceil(initial / frequencySeconds) * frequencySeconds : 0;
    while (start < activeEnd) {
        const duration = Math.min(interval, frequencySeconds, activeEnd - start);
        if (duration > 0) cues.push({ startSeconds: start, durationSeconds: duration });
        start += frequencySeconds;
    }
    return cues;
}

const BW_BATH_PROFILES = {
    ilford: {
        preRinseNote: 'Ilford/HARMAN: pre-rinse not recommended (may cause uneven processing).',
        steps: [
            { name: 'Stop Bath (Ilfostop 1+19)', kind: 'stop', time_minutes: 0.5, note: '10–30 s per sheet (15 rolls/L unreplenished).' },
            { name: 'Rapid Fixer (1+4)', kind: 'fixer', time_minutes: 5.0, note: 'Ilford Rapid Fixer/Hypam sheet: 2–5 min at 20°C depending on film (timer set to the 5:00 top of the range), or fix for 2× the clearing time; 24 × 135-36/L. Agitate 4 inversions in the first 10 s, repeated in the first 10 s of each minute.', agitation: { initialSeconds: 10, intervalSeconds: 10, frequencyMinutes: 1, repeatInversions: 4 } },
            { name: 'Wash', kind: 'wash', time_minutes: 5.0, note: '5–10 min running water, OR Ilford water-saver: fill, 5 inv → dump → 10 inv → dump → 20 inv.' },
            { name: 'Final Rinse (Ilfotol 1+200)', kind: 'stabilizer', time_minutes: 0.5, note: 'Wetting agent rinse (within ±5°C); remove excess and hang to dry.' },
        ],
    },
    kodak: {
        preRinseNote: null,
        steps: [
            { name: 'Stop Bath', kind: 'stop', time_minutes: 0.5, note: '30 s at 18–24°C with continuous agitation (Kodak J-78 / J-109).' },
            { name: 'Rapid Fixer', kind: 'fixer', time_minutes: 4.0, note: '2–4 min rapid (5–10 min standard fixer); agitate 30 s then 5 s/30 s.', agitation: { initialSeconds: 30, intervalSeconds: 5, frequencyMinutes: 0.5 } },
            { name: 'Wash', kind: 'wash', time_minutes: 10.0, note: 'Running water (or 1–2 min Hypo Clearing Agent + 5 min wash).' },
            { name: 'Photo-Flo (1+200)', kind: 'stabilizer', time_minutes: 0.5, note: '30 s wetting agent rinse, then hang dry.' },
        ],
    },
    fuji: {
        preRinseNote: null,
        steps: [
            { name: 'Stop Bath (1.5% acetic)', kind: 'stop', time_minutes: 0.5, note: '20–30 s at 15–25°C with agitation (Fujifilm datasheet).' },
            { name: 'Rapid Fixer (Super Fujifix)', kind: 'fixer', time_minutes: 4.0, note: '3–5 min rapid (10 min standard fixer); continuous first 30 s.' },
            { name: 'Wash', kind: 'wash', time_minutes: 20.0, note: '20–30 min running water (or Fuji QW/HCA 1–2 min + 5 min wash; 15–25°C).' },
            { name: 'Wetting Agent (Driwel 1+200)', kind: 'stabilizer', time_minutes: 0.5, note: '30 s wetting agent rinse, wipe gently and hang dry.' },
        ],
    },
    foma: {
        preRinseNote: null,
        steps: [
            { name: 'Stop Bath (2% acetic)', kind: 'stop', time_minutes: 0.17, note: '10 s dip in 2% acetic acid or brief distilled water rinse (Foma datasheet).' },
            { name: 'Rapid Fixer (Fomafix)', kind: 'fixer', time_minutes: 3.0, note: 'Min 3 min rapid (10 min standard acid fixer) at 18–25°C.' },
            { name: 'Wash', kind: 'wash', time_minutes: 15.0, note: '15 min running water if >15°C (30 min if <15°C).' },
            { name: 'Wetting Agent', kind: 'stabilizer', time_minutes: 0.5, note: 'Brief wetting-agent rinse, then hang dry.' },
        ],
    },
    generic: {
        preRinseNote: null,
        steps: [
            { name: 'Stop Bath', kind: 'stop', time_minutes: 0.5, note: '30 s with agitation (or water stop rinse).' },
            { name: 'Rapid Fixer', kind: 'fixer', time_minutes: 4.0, note: '3–5 min (2× clearing time). Agitate gently.' },
            { name: 'Wash', kind: 'wash', time_minutes: 10.0, note: 'Running water (within ±5°C of developer) or Ilford 5/10/20 sequence.' },
            { name: 'Wetting Agent', kind: 'stabilizer', time_minutes: 0.5, note: '30 s final rinse, then hang to dry.' },
        ],
    },
};

function resolveBwBathProfile(film) {
    const m = ((film && film.manufacturer) || '').toLowerCase();
    const n = ((film && film.name) || '').toLowerCase();
    if (m.includes('ilford') || m.includes('harman') || m.includes('kentmere') || n.includes('kentmere')) {
        return BW_BATH_PROFILES.ilford;
    }
    if (m.includes('kodak')) return BW_BATH_PROFILES.kodak;
    if (m.includes('fuji')) return BW_BATH_PROFILES.fuji;
    if (m.includes('foma')) return BW_BATH_PROFILES.foma;
    return BW_BATH_PROFILES.generic;
}

// Build a full verified multi-bath timer sequence from developer.process_steps
// (Bellini 4-bath, CS41, Flexicolor, Tetenal 38/30/45°C, Unicolor C-41/E-6,
// Kodak TI2443 6-bath) or brand-matched B&W baths when includeBwBaths is true.
function buildKitProcessSteps(film, developer, combo, developerMinutes, { temperature = null, rotary = false, rollsDeveloped = 0, volumeMl = null, includeBwBaths = false, loadBandIndex = null } = {}) {
    if (film && film.type === 'black_white') {
        if (!includeBwBaths) {
            return buildPresetSteps(film, combo, developerMinutes, rotary);
        }
        const profile = resolveBwBathProfile(film);
        const temp = temperature != null ? temperature : (combo && combo.temperature_c) || 20;
        const devStep = withAgitation(timed('Developer', 'developer', developerMinutes, temp), rotary ? null : combo);
        if (profile.preRinseNote) devStep.note = profile.preRinseNote;
        const rest = profile.steps.map(entry => {
            const step = {
                name: entry.name,
                kind: entry.kind,
                time_minutes: entry.time_minutes,
                temperature_c: temp,
                note: entry.note,
            };
            if (entry.agitation && !rotary) step.agitation = { ...entry.agitation };
            return step;
        });
        return [devStep, ...rest];
    }

    const raw = developer && developer.process_steps;
    if (!raw || !film) {
        return buildPresetSteps(film, combo, developerMinutes, rotary);
    }

    let template = null;
    if (Array.isArray(raw)) {
        template = raw;
    } else if (typeof raw === 'object') {
        const methodKey = rotary ? 'rotary' : 'manual';
        const tempKey = temperature != null ? String(Math.round(temperature)) : null;
        if (Array.isArray(raw[methodKey])) {
            template = raw[methodKey];
        } else if (tempKey && Array.isArray(raw[tempKey])) {
            template = raw[tempKey];
        } else if (Array.isArray(raw['38'])) {
            template = raw['38'];
        } else if (Array.isArray(raw.manual)) {
            template = raw.manual;
        }
    }
    if (!Array.isArray(template) || template.length === 0) {
        return buildPresetSteps(film, combo, developerMinutes, rotary);
    }

    // Determine reuse band size from developer.volume_rules (e.g. 500 mL uses
    // 2-film bands, 1 L uses 4-film bands for Tetenal C-41 and Tetenal E-6).
    const volKey = volumeMl != null ? String(volumeMl) : String(developer.default_volume_ml || '1000');
    const volOverride = developer.volume_rules && developer.volume_rules[volKey];
    const bandSize = (volOverride && Number(volOverride.block))
        || (developer.roll_compensation && Number(developer.roll_compensation.block))
        || 4;
    const computedBand = Math.max(0, Math.floor((Number(rollsDeveloped) || 0) / bandSize));
    const bandIndex = loadBandIndex != null && Number.isFinite(Number(loadBandIndex))
        ? Math.max(0, Number(loadBandIndex))
        : computedBand;
    const useIndex = bandIndex;
    let primaryDevReplaced = false;

    const processTemp = temperature ?? developer.exact_schedule?.methods?.[rotary ? 'rotary' : 'manual']?.default_temperature_c;
    return template.map(entry => {
        const isPrimaryDev = !primaryDevReplaced && entry.kind === 'developer';
        let minutes = entry.time_minutes != null ? Number(entry.time_minutes) : null;
        if (isPrimaryDev) {
            primaryDevReplaced = true;
            minutes = developerMinutes;
        } else if (entry.minutes_by_process_temperature_c) {
            // Match the exact published column by numeric value so key formats
            // such as "38" and "38.0" behave the same. Never substitute another
            // temperature's time on an unknown setting.
            const tempEntry = processTemp == null ? null : Object.entries(entry.minutes_by_process_temperature_c)
                .map(([key, value]) => [Number(key), value])
                .find(([key]) => Number.isFinite(key) && Math.abs(key - Number(processTemp)) < 1e-9);
            minutes = tempEntry ? tempEntry[1] : null;
        } else if (Array.isArray(entry.band_times_minutes) && entry.band_times_minutes.length > 0) {
            const idx = Math.min(bandIndex, entry.band_times_minutes.length - 1);
            minutes = Number(entry.band_times_minutes[idx]);
        } else if (Array.isArray(entry.use_times_minutes) && entry.use_times_minutes.length > 0) {
            const idx = Math.min(useIndex, entry.use_times_minutes.length - 1);
            minutes = Number(entry.use_times_minutes[idx]);
        }

        const temp = (isPrimaryDev || entry.at_process_temperature || entry.minutes_by_process_temperature_c) && processTemp != null
            ? processTemp
            : (entry.temperature_c != null ? Number(entry.temperature_c) : null);

        const step = {
            name: entry.name,
            kind: entry.kind || 'custom',
            time_minutes: minutes,
            temperature_c: temp,
        };
        if (entry.note) step.note = entry.note;
        if (entry.confirm_before_next) step.confirm_before_next = true;
        if (entry.temperature_range_c && temp == null) {
            step.note = [`${entry.temperature_range_c.join('–')}°C`, entry.note].filter(Boolean).join('. ');
        }
        if (entry.drain_seconds != null && Number(entry.drain_seconds) > 0) {
            step.drain_seconds = Number(entry.drain_seconds);
        }
        if (entry.agitation && !rotary) {
            step.agitation = { ...entry.agitation };
        } else if (isPrimaryDev && !rotary) {
            withAgitation(step, combo);
        }
        return step;
    });
}

const api = { STEP_LIBRARY, BW_BATH_PROFILES, resolveBwBathProfile, buildPresetSteps, buildKitProcessSteps, createStep, summarizeSteps, buildAgitationCues, describeAgitation, agitationFromCombo, DEFAULT_AGITATION };

if (typeof window !== 'undefined') {
    window.processSteps = api;
}

export { STEP_LIBRARY, BW_BATH_PROFILES, resolveBwBathProfile, buildPresetSteps, buildKitProcessSteps, createStep, summarizeSteps, buildAgitationCues, describeAgitation, agitationFromCombo, DEFAULT_AGITATION };
