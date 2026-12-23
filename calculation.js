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
    // Combo keys add a declared dilution suffix to the master developer key:
    // kodak_d76_stock, ilford_id11_1_1, ... Only accept suffixes actually
    // declared in the developer's dilutions map.
    for (const [masterKey, developer] of Object.entries(developerDatabase)) {
        if (!developerKey.startsWith(`${masterKey}_`)) continue;
        const suffix = developerKey.slice(masterKey.length + 1);
        if (developer && developer.dilutions) {
            const keys = Object.keys(developer.dilutions);
            const normalized = suffix.toLowerCase().replace(/[^a-z0-9]/g, '');
            if (keys.includes(suffix) || keys.some(key => {
                const norm = key.toLowerCase().replace(/[^a-z0-9]/g, '');
                return norm === normalized || norm === `dilution${normalized}`;
            })) {
                return developer;
            }
        }
    }
    return null;
}

// Recipe lookups are exact. Prefix matching can resolve a different dilution
// than the one requested (e.g. kodak_d76 -> kodak_d76_stock).
export function findDeveloperData(film, developerKey) {
    if (!film || !film.developers || !developerKey) return null;
    return film.developers[developerKey] || null;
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

function stopLabel(pushPull) {
    return pushPull > 0 ? `+${pushPull}-stop` : `${pushPull}-stop`;
}

// Generic classic-B&W fallback. Never used by default: it is an explicit
// estimate option, not a published time for the requested exposure index.
export function resolveBaseTime(film, baseData, developer, pushPull, { allowEstimated = false } = {}) {
    if (!film || !developer || !baseData) {
        return { error: 'Film, developer and developer data are required.' };
    }
    if (!Number.isInteger(pushPull)) {
        return { error: 'Push/pull must be a whole number of stops.' };
    }

    let baseTime;
    if (film.type === 'black_white') {
        baseTime = baseData.time_minutes != null ? baseData.time_minutes : baseData.time;
    } else if (film.type === 'color_negative') {
        baseTime = baseData.developer_time_minutes;
    } else if (film.type === 'slide') {
        baseTime = baseData.first_dev_time_minutes;
    }
    if (typeof baseTime !== 'number' || !Number.isFinite(baseTime) || baseTime <= 0) {
        return { error: `No published development time for ${film.name} in ${developer.name}.` };
    }

    if (pushPull !== 0) {
        if (film.type === 'black_white') {
            const field = {
                '1': 'push_1_stop_minutes', '2': 'push_2_stop_minutes', '3': 'push_3_stop_minutes',
                '-1': 'pull_1_stop_minutes', '-2': 'pull_2_stop_minutes',
            }[String(pushPull)];
            if (!field) return { error: 'Unsupported push/pull value.' };
            const stored = baseData[field];
            if (typeof stored === 'number' && Number.isFinite(stored) && stored > 0) {
                return { time: stored, estimated: false };
            }
            if (!allowEstimated) {
                return {
                    error: `No published ${stopLabel(pushPull)} time for ${film.name} in ${developer.name}. Use Normal or check the film/developer instructions.`,
                };
            }
            const f = getPushFactors(film, developer);
            const factor = pushPull === 1 ? f.push1 : pushPull === 2 ? f.push2 : pushPull === 3 ? f.push3
                : pushPull === -1 ? f.pull1 : f.pull2;
            return {
                time: baseTime * factor,
                estimated: true,
                estimateNote: `Estimated with Massive Dev Chart ${stopLabel(pushPull)} factor ×${factor}. No published time for this condition.`,
            };
        }
        if (film.type === 'color_negative' || film.type === 'slide') {
            const field = film.type === 'color_negative'
                ? {
                    '1': 'push_1_stop_dev_time', '2': 'push_2_stop_dev_time', '3': 'push_3_stop_dev_time',
                    '-1': 'pull_1_stop_dev_time', '-2': 'pull_2_stop_dev_time',
                }[String(pushPull)]
                : {
                    '1': 'push_1_stop_first_dev_time', '2': 'push_2_stop_first_dev_time', '3': 'push_3_stop_first_dev_time',
                    '-1': 'pull_1_stop_first_dev_time', '-2': 'pull_2_stop_first_dev_time',
                }[String(pushPull)];
            const published = field ? baseData[field] : null;
            if (published == null) {
                return {
                    error: `No published ${stopLabel(pushPull)} time for ${film.name} in ${developer.name}. Use Normal or check the kit instructions.`,
                };
            }
            return { time: published, estimated: false };
        }
    }

    return { time: baseTime, estimated: false };
}

// Select the exact schedule block for the chosen method (manual/inversion or rotary).
export function getScheduleForMethod(developer, rotary = false) {
    const root = developer && developer.exact_schedule;
    if (!root) return null;
    if (root.methods) return root.methods[rotary ? 'rotary' : 'manual'] || null;
    return root;
}

export function getScheduleTemperatures(developer, rotary = false) {
    const schedule = getScheduleForMethod(developer, rotary);
    if (!schedule || !Array.isArray(schedule.temperatures_c)) return [];
    return schedule.temperatures_c.map(Number).filter(value => Number.isFinite(value));
}

export function getScheduleDefaultTemperature(developer, rotary = false) {
    const schedule = getScheduleForMethod(developer, rotary);
    const value = schedule && schedule.default_temperature_c != null
        ? Number(schedule.default_temperature_c)
        : null;
    return Number.isFinite(value) ? value : null;
}

export function getScheduleDrainSeconds(developer, rotary = false) {
    const schedule = getScheduleForMethod(developer, rotary);
    const value = schedule && schedule.drain_seconds != null
        ? Number(schedule.drain_seconds)
        : Number(developer?.exact_schedule?.drain_seconds);
    return Number.isFinite(value) && value > 0 ? value : 0;
}

// Exact manufacturer temperature/stop matrix. A null cell is an explicit X
// exclusion; a missing row or temperature is unavailable, not scalable.
export function getExactScheduleTime(developer, temperature, pushPull, rotary = false) {
    const schedule = getScheduleForMethod(developer, rotary);
    if (!developer?.exact_schedule) return null;
    if (!schedule) {
        return { error: `No published ${rotary ? 'rotary' : 'manual'} schedule for ${developer.name}.` };
    }
    if (typeof temperature !== 'number' || !Number.isFinite(temperature)) {
        return { error: 'Enter a valid temperature.' };
    }
    if (!Number.isInteger(pushPull)) return { error: 'Push/pull must be a whole number of stops.' };
    const temps = Array.isArray(schedule.temperatures_c) ? schedule.temperatures_c : [];
    const index = temps.findIndex(value => Math.abs(Number(value) - temperature) < 1e-9);
    if (index === -1) {
        return { error: `Temperature ${temperature}°C is not in the published ${rotary ? 'rotary' : 'manual'} schedule for ${developer.name}.` };
    }
    const rowKey = String(pushPull);
    if (!schedule.times_minutes || !Object.prototype.hasOwnProperty.call(schedule.times_minutes, rowKey)) {
        return { error: `No published ${stopLabel(pushPull)} schedule for ${developer.name}.` };
    }
    const row = schedule.times_minutes[rowKey];
    const cell = Array.isArray(row) ? row[index] : undefined;
    if (cell === null) {
        return {
            error: `${developer.name} marks ${stopLabel(pushPull)} at ${temperature}°C as X (excluded). No time was calculated.`,
        };
    }
    if (typeof cell !== 'number' || !Number.isFinite(cell) || cell <= 0) {
        return { error: `No published time for ${developer.name} at ${temperature}°C, ${stopLabel(pushPull)}.` };
    }
    return { time: cell, source: schedule.source || developer.exact_schedule.source || null };
}

// Select the agitation protocol attached to an exact schedule band.
export function getScheduleAgitation(developer, temperature, rotary = false) {
    const schedule = getScheduleForMethod(developer, rotary);
    const bands = schedule && schedule.agitation;
    if (!Array.isArray(bands) || typeof temperature !== 'number' || !Number.isFinite(temperature)) return null;
    const band = bands.find(entry => temperature >= Number(entry.min_temp_c) - 1e-9 &&
        temperature <= Number(entry.max_temp_c) + 1e-9);
    if (!band || !(Number(band.frequency_minutes) > 0)) return null;
    return {
        initialSeconds: Number(band.initial_seconds) || 0,
        intervalSeconds: Number(band.interval_seconds) || 0,
        frequencyMinutes: Number(band.frequency_minutes),
        repeatInversions: band.inversions_per_agitation != null ? Number(band.inversions_per_agitation) : null,
        note: band.note || null,
    };
}

export function getTemperatureCompensation(table, temperature) {
    if (!table) return 1.0;
    if (typeof temperature !== 'number' || !Number.isFinite(temperature)) return null;

    const entries = Object.entries(table)
        .map(([key, value]) => [Number(key), Number(value)])
        .filter(([key, value]) => Number.isFinite(key) && Number.isFinite(value))
        .sort((a, b) => a[0] - b[0]);
    if (entries.length === 0) return 1.0;

    const exact = entries.find(([key]) => Math.abs(key - temperature) < 1e-9);
    if (exact) return exact[1];

    if (temperature < entries[0][0] || temperature > entries[entries.length - 1][0]) return null;

    let lower = null;
    let upper = null;
    for (const [key, value] of entries) {
        if (key < temperature) lower = [key, value];
        else if (key > temperature) {
            upper = [key, value];
            break;
        }
    }
    if (!lower || !upper) return null;
    const factor = (temperature - lower[0]) / (upper[0] - lower[0]);
    const lo = lower[1];
    const hi = upper[1];
    if (lo > 0 && hi > 0) {
        // Development time responds exponentially to temperature; interpolate
        // the factor geometrically between published anchors only.
        const value = Math.exp(Math.log(lo) + (Math.log(hi) - Math.log(lo)) * factor);
        return Math.round(value * 10000) / 10000;
    }
    return lo + (hi - lo) * factor;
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
    rotaryCompensation = 0,
    rollsDeveloped = 0,
    globalTemperatureTable = null,
    allowEstimated = false,
}) {
    if (!film || !developer || !baseData) {
        return { error: 'Film, developer and developer data are required.' };
    }
    if (typeof temperature !== 'number' || !Number.isFinite(temperature)) {
        return { error: 'Temperature must be a finite number.' };
    }
    if (!Number.isInteger(pushPull) || pushPull < -2 || pushPull > 3) {
        return { error: 'Push/pull must be a whole number between -2 and +3 stops.' };
    }
    if (film.type === 'black_white' && Math.abs(temperature - 20) > 1e-9) {
        return {
            error: 'Black & white automatic timing currently supports 20°C only. Source-specific temperature tables are not loaded yet; choose 20°C or verify the manufacturer table first.',
        };
    }

    if (pushPull !== 0 && Array.isArray(developer.allowed_push_temperatures_c)) {
        const allowed = developer.allowed_push_temperatures_c.map(Number);
        if (!allowed.some(value => Math.abs(value - temperature) < 1e-9)) {
            return {
                error: `${developer.name} publishes push/pull processing only at ${allowed.join(', ')}°C.`,
            };
        }
    }
    if (rollsDeveloped > 0 && Array.isArray(developer.one_shot_temperatures_c)) {
        const oneShot = developer.one_shot_temperatures_c.map(Number);
        if (oneShot.some(value => Math.abs(value - temperature) < 1e-9)) {
            return {
                error: `${developer.name} is one-shot only at ${temperature}°C; reset the previous-roll count or choose a documented reuse temperature.`,
            };
        }
    }

    const exact = getExactScheduleTime(developer, temperature, pushPull, rotary);
    let base;
    let tempCompensation = 1.0;
    if (developer.exact_schedule) {
        if (!exact || exact.error) return { error: exact?.error || `No published schedule for ${developer.name}.` };
        base = { time: exact.time, estimated: false };
    } else {
        base = resolveBaseTime(film, baseData, developer, pushPull, { allowEstimated });
        if (base.error) return { error: base.error };

        const hasDevTable = !!(developer && developer.temperature_compensation &&
            Object.keys(developer.temperature_compensation).length > 0);
        if (hasDevTable) {
            const tempKey = Object.keys(developer.temperature_compensation)
                .map(Number)
                .find(key => Number.isFinite(key) && Math.abs(key - temperature) < 1e-9);
            if (tempKey === undefined) {
                return {
                    error: `Temperature ${temperature}°C is not in the published time/temperature table for ${developer.name}.`,
                };
            }
            tempCompensation = Number(developer.temperature_compensation[String(tempKey)]);
            if (!Number.isFinite(tempCompensation) || tempCompensation <= 0) {
                return { error: `No valid published time/temperature factor for ${developer.name} at ${temperature}°C.` };
            }
        } else if (film.type === 'black_white') {
            tempCompensation = 1.0;
        } else {
            const standard = baseData.developer_temp_c != null ? baseData.developer_temp_c
                : baseData.first_dev_temp_c;
            const tolerance = baseData.temperature_tolerance_c != null ? Number(baseData.temperature_tolerance_c) : 0;
            if (standard == null || Math.abs(Number(standard) - temperature) > tolerance + 1e-9) {
                return {
                    error: `Temperature ${temperature}°C is outside the published range for ${developer.name} (${standard != null ? standard : 'unknown'}°C ± ${tolerance}°C).`,
                };
            }
        }
    }

    if (rollsDeveloped > 0 && pushPull !== 0 && developer.roll_compensation?.not_recommended_with_push) {
        return {
            error: `${developer.name} does not recommend reused/weakened developer with push processing. Use fresh developer or reset the previous-roll count.`,
        };
    }

    const adjustedTime = base.time * tempCompensation;
    const roll = applyRollCompensation(adjustedTime, developer, rollsDeveloped, temperature);
    const agitation = applyAgitationAdjustment(roll.time, film, developer, rotary);
    const rotaryAdjusted = rotary && film.type === 'black_white';
    const finalTime = rotaryAdjusted
        ? agitation.time * (1 - rotaryCompensation / 100)
        : agitation.time;

    if (film.type === 'black_white' && finalTime * 60 < 60) {
        return {
            error: `Calculated B&W development time is under 1 minute (${Math.round(finalTime * 60)} s). This is an unsafe extrapolation; check the film/developer manual, temperature and agitation settings.`,
        };
    }

    return {
        time: finalTime,
        baseTime: base.time,
        temperatureCompensation: tempCompensation,
        roll,
        agitation,
        rotaryAdjusted,
        basis: base.estimated ? 'estimated' : exact ? 'exact_schedule' : 'stored_time',
        estimated: !!base.estimated,
        estimateNote: base.estimateNote || null,
        source: exact?.source || baseData.source || null,
        warning: film.type === 'black_white' && finalTime < 5
            ? 'Short development time: manufacturer sources caution that times under 5 minutes may give uneven development.'
            : null,
    };
}
