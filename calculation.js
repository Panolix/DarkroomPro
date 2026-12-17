// Pure development calculation helpers shared by the UI and the Node tests.
// These mirror the Rust engine in src-tauri/src/calculator.rs; keep both in sync.

export function escapeHtml(value) {
    if (value == null) return '';
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function normalizeDeveloperKey(key) {
    return (key || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function resolveDeveloper(developerDatabase, developerKey) {
    if (!developerKey || !developerDatabase) return null;
    if (developerDatabase[developerKey]) return developerDatabase[developerKey];

    const normalized = normalizeDeveloperKey(developerKey);
    let bestMatch = null;
    let bestLength = 0;

    Object.entries(developerDatabase).forEach(([key, developer]) => {
        const normalizedMaster = normalizeDeveloperKey(key);
        if (normalized.startsWith(normalizedMaster) && normalizedMaster.length > bestLength) {
            bestMatch = developer;
            bestLength = normalizedMaster.length;
        }
    });

    return bestMatch;
}

// Matches Rust CalculationEngine::find_developer_data: exact key first, then a
// bidirectional normalized prefix match for combo keys with suffixes.
export function findDeveloperData(film, developerKey) {
    if (!film || !film.developers || !developerKey) return null;
    if (film.developers[developerKey]) return film.developers[developerKey];

    const normalized = normalizeDeveloperKey(developerKey);
    let bestMatch = null;
    let bestLength = 0;

    for (const [key, data] of Object.entries(film.developers)) {
        const normalizedKey = normalizeDeveloperKey(key);
        const matches = normalized.startsWith(normalizedKey) || normalizedKey.startsWith(normalized);
        if (matches && normalizedKey.length > bestLength) {
            bestMatch = data;
            bestLength = normalizedKey.length;
        }
    }

    return bestMatch;
}

export function getStandardTemperature(film, developerKey) {
    if (!film || film.type === 'black_white') return null;
    const combo = developerKey && film.developers ? film.developers[developerKey] : null;
    if (combo) {
        const kitTemp = combo.developer_temp_c || combo.first_dev_temp_c;
        if (kitTemp) return kitTemp;
    }
    return 37.8;
}

export const PUSH_FACTORS = {
    standard: { push1: 1.5, push2: 2.25, push3: 4.5, pull1: 0.7, pull2: 0.5 },
    compensating: { push1: 1.4, push2: 1.85, push3: 2.5, pull1: 0.7, pull2: 0.5 },
    tmax: { push1: 1.0, push2: 1.33, push3: 1.66, pull1: 0.7, pull2: 0.5 },
};

// Massive Dev Chart push guideline, used when no EI row is published for a combination.
export function getPushFactors(film, developer) {
    const devName = (developer && developer.name ? developer.name : '').toLowerCase();
    const filmName = (film && film.name ? film.name : '').toLowerCase();
    const isTMaxFilm = filmName.includes('t-max') || filmName.includes('tmax');
    const isCompensating = devName.includes('microphen') || devName.includes('t-max');
    if (isTMaxFilm) return { ...PUSH_FACTORS.tmax };
    if (isCompensating) return { ...PUSH_FACTORS.compensating };
    return { ...PUSH_FACTORS.standard };
}

export function resolveBaseTime(film, baseData, developer, pushPull) {
    let baseTime;
    if (film.type === 'black_white') {
        baseTime = baseData.time_minutes || baseData.time || 8.0;
    } else if (film.type === 'color_negative') {
        baseTime = baseData.developer_time_minutes || 3.25;
    } else if (film.type === 'slide') {
        baseTime = baseData.first_dev_time_minutes || 6.0;
    } else {
        baseTime = 8.0;
    }

    if (pushPull !== 0) {
        if (film.type === 'black_white') {
            const f = getPushFactors(film, developer);
            if (pushPull === 1) baseTime = baseData.push_1_stop_minutes || baseTime * f.push1;
            else if (pushPull === 2) baseTime = baseData.push_2_stop_minutes || baseTime * f.push2;
            else if (pushPull === 3) baseTime = baseData.push_3_stop_minutes || baseTime * f.push3;
            else if (pushPull === -1) baseTime = baseData.pull_1_stop_minutes || baseTime * f.pull1;
            else if (pushPull === -2) baseTime = baseData.pull_2_stop_minutes || baseTime * f.pull2;
        } else if (film.type === 'color_negative' || film.type === 'slide') {
            const fields = film.type === 'color_negative'
                ? {
                    '1': 'push_1_stop_dev_time', '2': 'push_2_stop_dev_time', '3': 'push_3_stop_dev_time',
                    '-1': 'pull_1_stop_dev_time', '-2': 'pull_2_stop_dev_time',
                }
                : {
                    '1': 'push_1_stop_first_dev_time', '2': 'push_2_stop_first_dev_time', '3': 'push_3_stop_first_dev_time',
                    '-1': 'pull_1_stop_first_dev_time', '-2': 'pull_2_stop_first_dev_time',
                };
            const field = fields[String(pushPull)];
            const published = field ? baseData[field] : null;
            if (published == null) {
                const label = pushPull > 0 ? `+${pushPull}-stop` : `${pushPull}-stop`;
                return {
                    error: `No published ${label} time for ${film.name} in ${developer.name}. Use Normal or check the kit instructions.`,
                };
            }
            baseTime = published;
        }
    }

    return { time: baseTime };
}

export function getTemperatureCompensation(table, temperature) {
    if (!table) return 1.0;

    // Round to nearest 0.5 degree
    const roundedTemp = Math.round(temperature * 2) / 2;

    const keys = Object.keys(table).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
    if (keys.length === 0) return 1.0;

    // Exact match (works for integer and half-degree keys)
    if (keys.includes(roundedTemp)) {
        return table[roundedTemp];
    }

    // Interpolate between the surrounding keys; clamp at the table edges
    let lower = null;
    let upper = null;
    for (const key of keys) {
        if (key < roundedTemp) lower = key;
        else if (key > roundedTemp && upper === null) upper = key;
    }

    if (lower !== null && upper !== null) {
        const factor = (roundedTemp - lower) / (upper - lower);
        const lo = table[lower];
        const hi = table[upper];
        if (lo > 0 && hi > 0) {
            // Development time responds exponentially to temperature, so
            // interpolate the factor in log space; linear interpolation
            // over sparse colour-kit tables overestimates mid-range times.
            const value = Math.exp(Math.log(lo) + (Math.log(hi) - Math.log(lo)) * factor);
            return Math.round(value * 10000) / 10000;
        }
        return lo + (hi - lo) * factor;
    }

    const nearest = lower !== null ? lower : upper;
    return nearest !== null ? table[nearest] : 1.0;
}

export function getRollCompensation(developer, rollsDeveloped, temperature) {
    const rule = developer && developer.roll_compensation;
    if (!rule || !(rollsDeveloped > 0)) return null;

    if (rule.type === 'percent_per_roll') {
        const percent = rule.value * rollsDeveloped;
        return { percent, label: `+${percent}% for ${rollsDeveloped} rolls` };
    }

    if (rule.type === 'seconds_per_block') {
        const key = String(Math.round(temperature * 10) / 10);
        const byTemp = rule.seconds_by_temperature || {};
        const seconds = byTemp[key] !== undefined
            ? byTemp[key]
            : byTemp[String(Math.round(temperature))];
        if (seconds == null) return null;
        const blocks = Math.floor(rollsDeveloped / (rule.block || 1));
        if (blocks < 1) return null;
        return {
            seconds: blocks * seconds,
            label: `+${blocks * seconds}s for ${rollsDeveloped} rolls`
        };
    }

    return null;
}

export function applyRollCompensation(minutes, developer, rollsDeveloped, temperature) {
    const comp = getRollCompensation(developer, rollsDeveloped, temperature);
    if (!comp) return { time: minutes, comp: null };
    if (comp.percent != null) {
        return { time: minutes * (1 + comp.percent / 100), comp };
    }
    return { time: minutes + comp.seconds / 60, comp };
}

export function getAgitationAdjustment(film, developer, rotary) {
    if (!film || film.type !== 'slide' || !developer || !developer.agitation_adjustment) return null;
    const adjustment = developer.agitation_adjustment;
    const seconds = rotary ? adjustment.rotary_seconds : adjustment.inversion_seconds;
    if (seconds == null || seconds === 0) return null;
    const label = seconds > 0 ? `+${seconds}s` : `−${Math.abs(seconds)}s`;
    return {
        seconds,
        label: `${rotary ? 'rotary' : 'manual'} ${label}`
    };
}

export function applyAgitationAdjustment(minutes, film, developer, rotary) {
    const adjustment = getAgitationAdjustment(film, developer, rotary);
    if (!adjustment) return { time: minutes, comp: null };
    return {
        time: Math.max(0.1, minutes + adjustment.seconds / 60),
        comp: adjustment
    };
}

export function formatMinutes(minutes) {
    const totalSeconds = Math.max(0, Math.round(minutes * 60));
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
}

// Mirrors Rust CalculationEngine::generate_notes so desktop and web exports match.
export function buildCalculationNotes(film, developer, temperature, pushPull) {
    const notes = [];
    if (!film) return notes;
    if (film.type === 'color_negative') {
        notes.push('C-41 Developer');
        notes.push(`Kit temperature: ${temperature}°C`);
    } else if (film.type === 'slide') {
        notes.push('E-6 First Developer');
        notes.push(`Kit temperature: ${temperature}°C`);
    }

    const hasTable = !!(developer && developer.temperature_compensation &&
        Object.keys(developer.temperature_compensation).length > 0);
    const bwAdjusted = film.type === 'black_white' && temperature !== 20;
    if (bwAdjusted) {
        notes.push(`Temperature adjusted for ${temperature}°C`);
    }
    if ((hasTable || bwAdjusted) && developer && developer.temperature_compensation_source) {
        notes.push(`Temperature compensation: ${developer.temperature_compensation_source}`);
    }

    if (pushPull !== 0) {
        const direction = pushPull > 0 ? 'Push' : 'Pull';
        const stops = Math.abs(pushPull);
        notes.push(`${direction} ${stops} stop${stops === 1 ? '' : 's'}`);
    }

    if (developer && developer.safety_notes) {
        notes.push(`Safety: ${developer.safety_notes}`);
    }

    return notes;
}

// Adds the adjustments applied outside the engines (rotary, batch reuse, E-6
// agitation) to exported notes so reports explain the final time.
export function collectExportNotes(results) {
    const notes = Array.isArray(results.notes) ? [...results.notes] : [];
    const add = note => {
        if (note && !notes.includes(note)) notes.push(note);
    };
    if (results.rotaryAdjusted) {
        add(`Rotary/continuous agitation: -${results.rotaryPercent}% developer time applied`);
    }
    if (results.rollCompensation) {
        add(`Batch reuse: ${results.rollCompensation}`);
    }
    if (results.agitationAdjustment) {
        add(`Agitation adjustment: ${results.agitationAdjustment}`);
    }
    return notes;
}

export function computeDevelopmentTime({
    film,
    developer,
    baseData,
    temperature,
    pushPull,
    rotary = false,
    rotaryCompensation = 15,
    rollsDeveloped = 0,
    globalTemperatureTable = null,
}) {
    const base = resolveBaseTime(film, baseData, developer, pushPull);
    if (base.error) return { error: base.error };

    const hasDevTable = !!(developer && developer.temperature_compensation &&
        Object.keys(developer.temperature_compensation).length > 0);
    const table = hasDevTable ? developer.temperature_compensation : globalTemperatureTable;
    const tempCompensation = (film.type === 'black_white' || hasDevTable)
        ? getTemperatureCompensation(table, temperature)
        : 1.0;
    const adjustedTime = base.time * tempCompensation;
    const roll = applyRollCompensation(adjustedTime, developer, rollsDeveloped, temperature);
    const agitation = applyAgitationAdjustment(roll.time, film, developer, rotary);
    const rotaryAdjusted = rotary && film.type === 'black_white';
    const finalTime = rotaryAdjusted
        ? agitation.time * (1 - rotaryCompensation / 100)
        : agitation.time;

    return {
        time: finalTime,
        baseTime: base.time,
        temperatureCompensation: tempCompensation,
        roll,
        agitation,
        rotaryAdjusted,
    };
}
