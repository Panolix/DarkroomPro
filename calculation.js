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

// Recipe-level exact_schedule (e.g. Kodak F-4017/F-4016/F-4043/F-4001 or Fuji
// Acros II) takes precedence over kit-level exact_schedule (e.g. CS41/Unicolor).
export function resolveExactSchedule(developer, baseData = null) {
    return (baseData && baseData.exact_schedule) || (developer && developer.exact_schedule) || null;
}

// Select the exact schedule block for the chosen method (manual/inversion or rotary).
export function getScheduleForMethod(developer, rotary = false, baseData = null) {
    const root = resolveExactSchedule(developer, baseData);
    if (!root) return null;
    if (root.methods) return root.methods[rotary ? 'rotary' : 'manual'] || null;
    // Flat manual schedules may carry a HARMAN-rule rotary sibling table.
    if (rotary && root.rotary) return root.rotary;
    return root;
}

export function getScheduleTemperatures(developer, rotary = false, baseData = null) {
    const schedule = getScheduleForMethod(developer, rotary, baseData);
    if (!schedule || !Array.isArray(schedule.temperatures_c)) return [];
    // Some source tables include whole columns of X/NR cells. Keep a
    // temperature if any stop is usable, even when Normal is excluded.
    const rows = Object.values(schedule.times_minutes || {});
    return schedule.temperatures_c.map(Number).filter((temp, i) =>
        Number.isFinite(temp) && rows.some(row => Number.isFinite(row?.[i]) && row[i] > 0));
}

export function getScheduleDefaultTemperature(developer, rotary = false, baseData = null) {
    const schedule = getScheduleForMethod(developer, rotary, baseData);
    const value = schedule && schedule.default_temperature_c != null
        ? Number(schedule.default_temperature_c)
        : null;
    return Number.isFinite(value) ? value : null;
}

export function getScheduleDrainSeconds(developer, rotary = false, baseData = null) {
    const root = resolveExactSchedule(developer, baseData);
    const schedule = getScheduleForMethod(developer, rotary, baseData);
    const value = schedule && schedule.drain_seconds != null
        ? Number(schedule.drain_seconds)
        : Number(root?.drain_seconds);
    return Number.isFinite(value) && value > 0 ? value : 0;
}

// Exact manufacturer temperature/stop matrix. A null cell is an explicit X
// exclusion; a missing row or temperature is unavailable, not scalable.
export function getExactScheduleTime(developer, temperature, pushPull, rotary = false, baseData = null) {
    const root = resolveExactSchedule(developer, baseData);
    if (!root) return null;
    const schedule = getScheduleForMethod(developer, rotary, baseData);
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
            error: `${developer.name} marks ${stopLabel(pushPull)} at ${temperature}°C as X/NR (excluded). No time was calculated.`,
        };
    }
    if (typeof cell !== 'number' || !Number.isFinite(cell) || cell <= 0) {
        return { error: `No published time for ${developer.name} at ${temperature}°C, ${stopLabel(pushPull)}.` };
    }
    const warning = schedule.temperature_warnings && schedule.temperature_warnings[String(temperature)]
        ? schedule.temperature_warnings[String(temperature)]
        : null;
    return {
        time: cell,
        source: schedule.source || root.source || null,
        sourceUrl: schedule.source_url || root.source_url || null,
        hasMethodSchedule: !!root.methods || (rotary && !!root.rotary),
        warning,
    };
}

// Select the agitation protocol attached to an exact schedule band.
export function getScheduleAgitation(developer, temperature, rotary = false, baseData = null, pushPull = null) {
    const root = resolveExactSchedule(developer, baseData);
    // Rotary processing only has inversion cues when the source explicitly
    // publishes a rotary block; never leak the manual cadence into rotary mode.
    if (rotary && !(root?.methods?.rotary || root?.rotary)) return null;
    const schedule = getScheduleForMethod(developer, rotary, baseData);
    const stopBands = pushPull != null && schedule && schedule.agitation_by_stop
        ? schedule.agitation_by_stop[String(pushPull)]
        : null;
    const bands = (Array.isArray(stopBands) && stopBands.length > 0 ? stopBands : null)
        || (schedule && schedule.agitation)
        || (root && !root.methods && !(rotary && root.rotary) ? root.agitation : null);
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

export function getEffectiveRollRule(developer, volumeMl = null, baseData = null, pushPull = 0) {
    const base = (baseData && baseData.roll_compensation) || (developer && developer.roll_compensation);
    if (!base) return null;
    if (baseData && baseData.roll_compensation) return base;
    // A developer-level reuse rule may be limited to one dilution (e.g. D-76
    // stock, XTOL stock, T-Max Developer 1+4); diluted one-shot mixes must not inherit it.
    if (base.dilution && (!baseData || baseData.dilution !== base.dilution)) return null;
    const volumes = developer && developer.volume_rules;
    if (!volumes || typeof volumes !== 'object') return base;
    const key = volumeMl ?? developer.default_volume_ml ?? 1000;
    if (!volumes[key]) return { ...base, reuseError: 'Choose a listed solution volume before calculating reuse.' };
    const rule = { ...base, ...volumes[key], volume_ml: Number(key) };
    // Tetenal E-6 p.6 rates the First Developer per 500 mL of working solution.
    const per500 = developer.push_pull_sheet?.push_capacity_500ml?.[`push_${pushPull}_rolls`];
    if (per500 > 0) {
        if (rule.volume_ml !== 500) {
            rule.reuseError = 'Tetenal E-6 push capacity is documented for 500 mL only. Use fresh solution or verify the batch volume.';
            return rule;
        }
        rule.max_rolls = Math.min(rule.max_rolls, per500);
        rule.rated_rolls = Math.min(rule.rated_rolls, rule.max_rolls);
        rule.push_capacity_500ml = per500;
    }
    return rule;
}

// Reuse is applied by the frontend after both JS and desktop base-time lookups.
export function reuseError(rule, rollsDeveloped, previousRuns, pushPull) {
    if (!rollsDeveloped) return null;
    if (rule?.reuseError) return rule.reuseError;
    if (rule?.max_rolls && rollsDeveloped >= rule.max_rolls) return `This batch supports up to ${rule.max_rolls} rolls including the next roll.`;
    if (rule?.push_reuse_unverified && pushPull > 0) return 'Push times are only supported with fresh solution for this kit.';
    if (rule?.type === 'compound_percent_per_run' && (!Number.isSafeInteger(previousRuns) || previousRuns < 1 || previousRuns > rollsDeveloped)) {
        return `Enter previous runs (1–${rollsDeveloped}) in Reuse. Rolls processed together count as one run.`;
    }
    return null;
}

export function getRollCompensation(developer, rollsDeveloped, temperature, volumeMl = null, baseData = null, previousRuns = null, bandIndexOverride = null) {
    const rule = getEffectiveRollRule(developer, volumeMl, baseData);
    if (!rule) return null;
    if (!(rollsDeveloped > 0) && !(bandIndexOverride != null && Number(bandIndexOverride) > 0)) return null;

    if (rule.type === 'seconds_by_roll_index') {
        if (rule.temperature_c != null && Math.abs(Number(rule.temperature_c) - temperature) > 1e-9) {
            return null;
        }
        const deltas = Array.isArray(rule.seconds_delta) ? rule.seconds_delta : [];
        const idx = Math.min(rollsDeveloped, Math.max(0, deltas.length - 1));
        const seconds = Number(deltas[idx]) || 0;
        if (seconds <= 0) return null;
        return {
            seconds,
            label: `+${seconds}s for roll #${rollsDeveloped + 1} (1 L D-76 reuse table)`,
        };
    }

    if (rule.type === 'percent_per_roll') {
        const percent = rule.value * rollsDeveloped;
        const volLabel = rule.volume_ml ? ` (${rule.volume_ml} mL)` : '';
        return { percent, label: `+${percent}% for ${rollsDeveloped} roll${rollsDeveloped === 1 ? '' : 's'}${volLabel}` };
    }

    if (rule.type === 'percent_per_block') {
        const block = Math.max(1, Math.floor(Number(rule.block) || 1));
        const blocks = Math.floor(rollsDeveloped / block);
        const per = Number(rule.value) || 0;
        if (blocks < 1 || per <= 0) return null;
        const factor = rule.compounding ? Math.pow(1 + per / 100, blocks) : 1 + (per * blocks) / 100;
        if (!Number.isFinite(factor) || factor <= 1) return null;
        const percent = Math.round((factor - 1) * 1000) / 10;
        const volLabel = rule.volume_ml ? ` (${rule.volume_ml} mL)` : '';
        return {
            factor,
            percent,
            label: `+${percent}% for ${rollsDeveloped} prior roll${rollsDeveloped === 1 ? '' : 's'}${volLabel}`,
        };
    }

    if (rule.type === 'linear_seconds_per_block') {
        const block = Math.max(1, Math.floor(Number(rule.block) || 1));
        const blocks = Math.floor(rollsDeveloped / block);
        const perBlockSeconds = Number(rule.seconds_per_block) || 0;
        if (blocks < 1 || perBlockSeconds <= 0) return null;
        const volLabel = rule.volume_ml ? ` (${rule.volume_ml} mL)` : '';
        return {
            seconds: blocks * perBlockSeconds,
            label: `+${blocks * perBlockSeconds}s for ${rollsDeveloped} prior rolls${volLabel}`,
        };
    }

    if (rule.type === 'compound_percent_per_run') {
        if (reuseError(rule, rollsDeveloped, previousRuns, 0)) return null;
        const factor = Math.pow(1 + (rule.value / 100), previousRuns);
        return {
            factor,
            label: `+${rule.value}% compounded for ${previousRuns} prior run${previousRuns === 1 ? '' : 's'} (${rollsDeveloped} rolls)`,
        };
    }

    if (rule.type === 'seconds_per_block') {
        const key = String(Math.round(temperature * 10) / 10);
        const byTemp = rule.seconds_by_temperature || {};
        const seconds = byTemp[key] !== undefined
            ? byTemp[key]
            : byTemp[String(Math.round(temperature))];
        if (seconds == null) return null;
        const block = rule.block || 1;
        const blocks = bandIndexOverride != null ? Number(bandIndexOverride) : Math.floor(rollsDeveloped / block);
        if (!Number.isFinite(blocks) || blocks < 1) return null;
        const volLabel = rule.volume_ml ? ` (${rule.volume_ml} mL)` : '';
        return {
            seconds: blocks * seconds,
            label: bandIndexOverride != null
                ? `+${blocks * seconds}s for use ${blocks + 1}${volLabel}`
                : `+${blocks * seconds}s for ${rollsDeveloped} rolls${volLabel}`,
        };
    }

    return null;
}

export function applyRollCompensation(minutes, developer, rollsDeveloped, temperature, volumeMl = null, baseData = null, previousRuns = null, bandIndexOverride = null) {
    const comp = getRollCompensation(developer, rollsDeveloped, temperature, volumeMl, baseData, previousRuns, bandIndexOverride);
    if (!comp) return { time: minutes, comp: null };
    if (comp.factor != null) {
        return { time: minutes * comp.factor, comp };
    }
    if (comp.percent != null) {
        return { time: minutes * (1 + comp.percent / 100), comp };
    }
    return { time: minutes + comp.seconds / 60, comp };
}

export function getMinimumConcentrateNote(developer, developerKey) {
    if (developerKey === 'kodak_d76_1_1') {
        return 'D-76 1+1 is single-use. For 135-36 film, Kodak J-78 p. 2 specifies +10% for one roll in 237 mL or two in 473 mL.';
    }
    const mc = developer && developer.minimum_concentrate;
    const capacity = mc?.tank_capacity_per_litre?.[developerKey];
    if (capacity) return `${mc.source}: ${capacity} roll equivalents per litre. Check your formulation and tank fill.`;
    if (!mc || !mc.by_suffix || !developerKey) return null;
    for (const [suffix, note] of Object.entries(mc.by_suffix)) {
        if (developerKey === suffix || developerKey.endsWith(`_${suffix}`)) {
            return note;
        }
    }
    return null;
}

export function getHighIsoReuseWarning(film, developer, rollsDeveloped, volumeMl = null) {
    if (!film || !developer || !(rollsDeveloped > 0)) return null;
    const rule = getEffectiveRollRule(developer, volumeMl);
    if (!rule?.high_iso_runs_per_litre) return null;
    const threshold = Number(rule.high_iso_threshold) || 400;
    const iso = Number(film.iso) || 0;
    if (iso >= threshold) {
        return `For mostly ISO ${threshold}+ film, Tetenal recommends ${rule.high_iso_runs_per_litre} development runs per litre. Check prior runs separately; one run can include multiple rolls.`;
    }
    return null;
}

const BW_TIME_WARNING_TEXTS = {
    short: 'Short development time: manufacturer sources caution that times under 5 minutes may give uneven development.',
    severe: 'Severe short-time hazard (under 3 minutes): high risk of uneven development; the source rates this low usability. Use a more dilute developer or cooler temperature where the datasheet allows.',
    long: 'Long development time (over 30 minutes): verify contrast, agitation and grain/fog; very long runs risk streaking and uneven development.',
};

// Shared B&W duration warnings used by the pure engine and by the UI after
// desktop IPC adjustments, so JS and Rust paths stay in sync.
export function getBwTimeWarnings(filmType, finalTimeMinutes) {
    const warnings = [];
    if (filmType !== 'black_white' || !Number.isFinite(finalTimeMinutes)) return warnings;
    if (finalTimeMinutes < 5) warnings.push(BW_TIME_WARNING_TEXTS.short);
    if (finalTimeMinutes < 3) warnings.push(BW_TIME_WARNING_TEXTS.severe);
    if (finalTimeMinutes > 30) warnings.push(BW_TIME_WARNING_TEXTS.long);
    return warnings;
}

export function stripBwTimeWarnings(text) {
    let out = String(text || '');
    for (const warning of Object.values(BW_TIME_WARNING_TEXTS)) {
        out = out.split(warning).join(' ');
    }
    return out.replace(/\s+/g, ' ').trim();
}

export function getShortTimeTip(film, developerKey, finalTimeMinutes) {
    if (!film || film.type !== 'black_white' || !Number.isFinite(finalTimeMinutes) || finalTimeMinutes >= 5) {
        return null;
    }
    if (developerKey === 'kodak_hc110_a') {
        return 'Very short time — consider HC-110 Dilution B (1+31) or E (1+47) for more even agitation.';
    }
    if (developerKey && (developerKey.endsWith('_stock') || developerKey.endsWith('_1_25') || developerKey.endsWith('_1_9') || developerKey === 'kodak_hc110_b')) {
        return 'Short time (< 5:00) — consider a higher dilution (e.g. 1+1, 1+50, 1+14, or HC-110 E) for easier even development.';
    }
    return null;
}

export function getProvenanceBadge(basis, filmType) {
    // A matrix can contain chart conversions or range selections. Its shape cannot certify a source.
    if (basis === 'exact_schedule') return { tier: 'primary', label: 'Schedule table' };
    if (basis === 'stored_time' && ['slide', 'color_negative'].includes(filmType)) return { tier: 'primary', label: 'Kit starting point' };
    if (basis === 'estimated') {
        return { tier: 'estimated', label: 'Estimated' };
    }
    return { tier: 'community', label: 'Community Starting Point' };
}

// Legacy community rows that the 2026 B&W cross-brand audit found unverified
// or directly contradictory are kept in the database only with a withheld
// marker. No time is published for them.
export function getWithheldMessage(film, developer, combo) {
    const withheld = combo && combo.withheld;
    if (!withheld) return null;
    if (typeof withheld === 'string') return withheld;
    const label = withheld.label
        || (withheld.status === 'nr' ? 'NR — not recommended' : 'Unverified — test roll required');
    const reason = withheld.reason ? ` ${withheld.reason}` : '';
    return `${film?.name || 'Film'} in ${developer?.name || 'developer'}: ${label}.${reason}`;
}

// Cross-processing gate (e.g. VISION3 cinema stocks in C-41 kits). Kodak does
// not authorize C-41 for these films, so the user must declare the backing and
// explicitly opt in before any time is shown. Unstripped rem-jet is withheld.
// Simultaneous-load / film-format rules for kit use tables (e.g. Tetenal E-6
// p.5, 135-36 only). Loads that would span two use tiers are withheld unless
// the sheet explicitly publishes the together-at-once combination.
// Apply a kit-edition override (e.g. Bellini KITC41/1 16x135-24 vs 12x135-36
// sheets with 4- vs 3-roll bands). Returns a shallow copy with adjusted roll rules.
export function getDeveloperEdition(developer, editionId = null) {
    const rules = developer && developer.edition_rules;
    if (!rules || !Array.isArray(rules.editions) || rules.editions.length === 0) return developer;
    const edition = rules.editions.find(entry => entry && entry.id === editionId)
        || rules.editions.find(entry => entry && entry.id === rules.default)
        || rules.editions[0];
    if (!edition) return developer;
    if (!developer.roll_compensation) return { ...developer, edition };
    const base = developer.roll_compensation;
    const block = edition.block != null ? edition.block : base.block;
    return {
      ...developer,
      edition,
      roll_compensation: {
        ...base,
        block,
        rated_rolls: edition.rated_rolls != null ? edition.rated_rolls : base.rated_rolls,
        max_rolls: edition.max_rolls != null ? edition.max_rolls : base.max_rolls,
        source: edition.source || base.source,
        source_url: edition.source_url || base.source_url,
        note: edition.note || `Selected edition: ${edition.label || edition.id}. Add the step increase after each completed ${block}-roll band.`,
      },
    };
}

export function getKitLoadState(developer, { volumeMl = null, rollsDeveloped = 0, rollsInRun = 1, filmFormat = null } = {}) {
    const rules = developer && developer.load_rules;
    if (!rules) {
        if (Number(rollsInRun) !== 1) {
            return { required: false, error: `${developer?.name || 'This developer'} does not publish simultaneous-load time rules. Use one roll at a time.`, bandIndex: null };
        }
        return { required: false, error: null, bandIndex: null, rollsInRun: 1, format: null, note: null };
    }
    let selectedFormat = null;
    if (Array.isArray(rules.formats) && rules.formats.length > 0) {
        const formatId = filmFormat || rules.formats[0].id;
        selectedFormat = rules.formats.find(entry => entry && entry.id === formatId) || null;
        if (!selectedFormat) return { required: true, error: `${developer.name}: unknown film format.`, bandIndex: null };
        if (selectedFormat.supported === false) {
            return { required: true, error: selectedFormat.error || `${developer.name} does not publish a use table for ${selectedFormat.label || selectedFormat.id}.`, bandIndex: null, format: selectedFormat };
        }
    }
    const rolls = Number(rollsInRun);
    if (!Number.isSafeInteger(rolls) || rolls < 1) {
        return { required: true, error: 'Enter a whole number of rolls in this run.', bandIndex: null };
    }
    if (rules.simultaneous === false && rolls > 1) {
        return { required: true, error: `${developer.name} does not publish simultaneous-load time rules. Use one roll at a time.`, bandIndex: null };
    }
    const prior = Number.isSafeInteger(Number(rollsDeveloped)) && Number(rollsDeveloped) >= 0 ? Number(rollsDeveloped) : 0;
    const volKey = String(volumeMl ?? developer.default_volume_ml ?? 1000);
    const volRule = (developer.volume_rules && developer.volume_rules[volKey]) || {};
    const maxRolls = Number(volRule.max_rolls ?? developer.roll_compensation?.max_rolls ?? rules.max_rolls ?? 0);
    const maxRun = Math.max(1, Number((rules.max_rolls_in_run_by_volume && rules.max_rolls_in_run_by_volume[volKey]) ?? rules.max_rolls_in_run ?? 1));
    if (rolls > maxRun) {
        return { required: true, error: `${developer.name} at ${volKey} mL: at most ${maxRun} roll${maxRun === 1 ? '' : 's'} at a time in the published use table.`, bandIndex: null, volumeMl: Number(volKey) };
    }
    if (maxRolls > 0 && prior + rolls > maxRolls) {
        return { required: true, error: `${developer.name} at ${volKey} mL supports up to ${maxRolls} roll films in total; ${prior} previous + ${rolls} now exceeds that.`, bandIndex: null, volumeMl: Number(volKey), maxRolls };
    }
    const block = Math.max(1, Number(volRule.block ?? developer.roll_compensation?.block) || 1);
    const firstBand = Math.floor(prior / block);
    const lastBand = Math.floor((prior + rolls - 1) / block);
    let bandIndex = firstBand;
    let note = null;
    if (firstBand !== lastBand) {
        const exceptions = (rules.together_exceptions && Array.isArray(rules.together_exceptions[volKey])) ? rules.together_exceptions[volKey] : [];
        const exception = exceptions.find(entry => entry && Number(entry.prior_rolls) === prior && Number(entry.rolls_in_run) === rolls);
        if (!exception) {
            return {
                required: true,
                error: `${developer.name}: ${prior + rolls} rolls would span use tier ${firstBand + 1} to ${lastBand + 1} at ${volKey} mL. The instruction sheet publishes no time for a load spanning tiers; develop fewer rolls at a time or start a fresh batch.`,
                bandIndex: null,
                volumeMl: Number(volKey),
            };
        }
        bandIndex = Number(exception.band_index);
        note = exception.note || null;
    }
    return {
        required: true,
        error: null,
        bandIndex,
        block,
        priorRolls: prior,
        rollsInRun: rolls,
        volumeMl: Number(volKey),
        maxRolls,
        format: selectedFormat,
        note,
    };
}

export function getMethodPushRestriction(developer, pushPull, rotary = false) {
    const restrictions = developer && developer.method_restrictions;
    if (!Array.isArray(restrictions) || !Number.isInteger(pushPull)) return null;
    const method = rotary ? 'rotary' : 'inversion';
    for (const entry of restrictions) {
        if (!entry || typeof entry !== 'object') continue;
        const entryMethod = entry.method || 'rotary';
        const matches = entryMethod === method || (entryMethod === 'manual' && !rotary);
        if (!matches) continue;
        const minimum = Number(entry.when_push_pull_min);
        if (Number.isFinite(minimum) && pushPull < minimum) continue;
        const maximum = Number(entry.when_push_pull_max);
        if (Number.isFinite(maximum) && pushPull > maximum) continue;
        if (entry.message) return entry;
    }
    return null;
}

export function getCrossProcessGate(film, generationId = null, optIn = false) {
    const policy = film && film.cross_process;
    if (!policy) return { required: false, error: null, warning: null, generation: null };
    const generations = Array.isArray(policy.generations) ? policy.generations : [];
    const requiresGeneration = policy.requires_generation !== false;
    const id = typeof generationId === 'string' ? generationId.trim() : '';
    if (requiresGeneration && !id) {
        return {
            required: true,
            error: policy.generation_prompt || `Declare ${film.name}'s stock generation/backing before calculating.`,
            warning: null,
            generation: null,
        };
    }
    const selected = id ? generations.find(entry => entry && entry.id === id) : null;
    if (id && !selected) {
        return {
            required: true,
            error: `${film.name}: unknown stock generation/backing selection.`,
            warning: null,
            generation: null,
        };
    }
    if (selected && selected.allowed === false) {
        return {
            required: true,
            error: selected.reason || `${film.name}: this stock generation is not allowed in standard C-41 baths.`,
            warning: null,
            generation: selected,
        };
    }
    if (policy.requires_opt_in && !optIn) {
        return {
            required: true,
            error: policy.opt_in_prompt || `Confirm cross-processing for ${film.name} before calculating.`,
            warning: null,
            generation: selected,
        };
    }
    const warnings = [];
    if (selected && selected.note) warnings.push(selected.note);
    return {
        required: true,
        error: null,
        warning: warnings.join(' ') || null,
        generation: selected,
    };
}

export function parseDilutionRatio(ratioStr) {
    if (!ratioStr || typeof ratioStr !== 'string') return { concParts: 1, waterParts: 0, totalParts: 1, isStock: true, ratioLabel: 'Stock' };
    const cleaned = ratioStr.trim().toLowerCase();
    if (cleaned === 'stock') return { concParts: 1, waterParts: 0, totalParts: 1, isStock: true, ratioLabel: 'Stock' };
    const m = cleaned.match(/^(\d+(?:\.\d+)?)\s*[:+]\s*(\d+(?:\.\d+)?)$/);
    if (!m) return { concParts: 1, waterParts: 0, totalParts: 1, isStock: true, ratioLabel: ratioStr.trim() };
    const concParts = Number(m[1]);
    const waterParts = Number(m[2]);
    if (concParts <= 0 || waterParts < 0) return { concParts: 1, waterParts: 0, totalParts: 1, isStock: true, ratioLabel: ratioStr.trim() };
    if (waterParts === 0) return { concParts: 1, waterParts: 0, totalParts: 1, isStock: true, ratioLabel: 'Stock (1:0)' };
    return {
        concParts,
        waterParts,
        totalParts: concParts + waterParts,
        isStock: false,
        ratioLabel: `${concParts}+${waterParts}`,
    };
}

export function computeDilutionMix({ developer, developerKey, combo = null, tankVolumeMl, rollsInTank = 1 }) {
    const totalMl = Number(tankVolumeMl);
    if (!developer || !Number.isSafeInteger(totalMl) || totalMl <= 0) return null;
    const rolls = Math.max(1, Math.min(10, Math.round(Number(rollsInTank) || 1)));
    const ratioStr = (combo && combo.dilution) || 'stock';
    const parsed = parseDilutionRatio(ratioStr);
    const warnings = [];

    const concentrateMl = parsed.isStock ? totalMl : (totalMl * parsed.concParts) / parsed.totalParts;
    const waterMl = totalMl - concentrateMl;

    const mc = developer.minimum_concentrate;
    const capacity = mc?.tank_capacity_per_litre?.[developerKey];
    if (capacity && totalMl * capacity < rolls * 1000) {
        const required = Math.ceil(rolls * 1000 / capacity);
        warnings.push(`Below the J-24 unreplenished tank capacity estimate: ${capacity} roll equivalents/L implies at least ${required} mL for this load. Check your HC-110 formulation.`);
    }
    const minPerRoll = mc && Number(mc.concentrate_ml_per_roll) > 0 ? Number(mc.concentrate_ml_per_roll) : 0;
    const minConcentrateMl = minPerRoll > 0 ? minPerRoll * rolls : 0;

    if (minConcentrateMl > 0 && concentrateMl + 1e-9 < minConcentrateMl) {
        // Increasing concentrate alone would change the dilution the time is based on.
        const neededTotalMl = Math.ceil((minConcentrateMl * parsed.totalParts) / parsed.concParts);
        warnings.push(`Under minimum for ${rolls} roll${rolls === 1 ? '' : 's'}. At ${parsed.ratioLabel}, use at least ${neededTotalMl} mL (${minConcentrateMl} mL developer + ${neededTotalMl - minConcentrateMl} mL water) or reduce the load.`);
    }

    // Working-solution volume minima published for a specific dilution
    // (e.g. Ilford ID-11 / Microphen 1+3: at least 400 mL per roll).
    const workingBySuffix = mc?.working_ml_per_roll_by_suffix;
    if (workingBySuffix && developerKey) {
        for (const [suffix, perRoll] of Object.entries(workingBySuffix)) {
            if (developerKey === suffix || developerKey.endsWith(`_${suffix}`)) {
                const minWorkingMl = Number(perRoll) * rolls;
                if (Number.isFinite(minWorkingMl) && minWorkingMl > 0 && totalMl + 1e-9 < minWorkingMl) {
                    warnings.push(`Under the ${parsed.ratioLabel} working-volume minimum: use at least ${minWorkingMl} mL for ${rolls} roll${rolls === 1 ? '' : 's'} (${perRoll} mL per roll).`);
                }
                break;
            }
        }
    }

    // J-78 p. 2 specifies the two rounded US tank sizes independently.
    const isD76OneToOne = developerKey === 'kodak_d76_1_1';
    const d76Boost = isD76OneToOne && ((rolls === 1 && totalMl === 237) || (rolls === 2 && totalMl === 473));
    if (isD76OneToOne && !d76Boost && totalMl < rolls * 473) {
        warnings.push('This fill and load are outside the listed J-78 examples. Check capacity before starting; no small-tank adjustment applied.');
    }

    const round1 = n => Math.round(n * 10) / 10;
    return {
        isStock: parsed.isStock,
        ratioLabel: parsed.ratioLabel,
        totalMl,
        rollsInTank: rolls,
        concentrateMl: round1(concentrateMl),
        waterMl: round1(waterMl),
        minConcentrateMl,
        d76Boost,
        adjustmentNote: d76Boost ? `Kodak J-78: +10% for ${rolls} × 135-36 in ${totalMl} mL of D-76 1+1.` : null,
        warnings,
    };
}

export function getShelfLifeStatus(developer, mixedDateIso, bottleState = 'full', nowDate = new Date(), rollsDeveloped = 0) {
    if (!developer || !developer.shelf_life || !mixedDateIso) return null;
    const mixed = new Date(`${mixedDateIso}T00:00:00`);
    if (Number.isNaN(mixed.getTime())) return null;
    const now = nowDate instanceof Date ? nowDate : new Date(nowDate);
    const nowDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const mixedDay = new Date(mixed.getFullYear(), mixed.getMonth(), mixed.getDate());
    const ageDays = Math.floor((nowDay.getTime() - mixedDay.getTime()) / 86400000);
    if (ageDays < 0) return { status: 'fresh', ageDays: 0, limitDays: null, label: 'Future date entered', message: null, source: developer.shelf_life.source || null };

    const sl = developer.shelf_life;
    const used = rollsDeveloped > 0 && sl.used_full_weeks;
    if (sl.nitrogen_weeks && bottleState === 'full') {
        const message = 'TI2443 specifies four weeks only under nitrogen. Confirm storage conditions.';
        return { status: 'unknown', ageDays, limitDays: null, label: message, message, source: sl.source };
    }
    const limitWeeks = bottleState === 'nitrogen' ? Number(sl.nitrogen_weeks)
        : bottleState === 'half' ? Number(sl.half_weeks) : Number(used || sl.full_weeks);
    if (bottleState === 'half' && sl.used_full_weeks && !sl.half_weeks) {
        const message = 'Storage limit unknown. Tetenal specifies completely full bottles.';
        return { status: 'unknown', ageDays, limitDays: null, label: message, message, source: sl.source };
    }
    if (!Number.isFinite(limitWeeks) || limitWeeks <= 0) return null;
    const limitDays = Math.round(limitWeeks * 7);
    const ageLabel = ageDays < 14 ? `${ageDays} d` : `${Math.round((ageDays / 7) * 10) / 10} wk`;
    const limitLabel = limitWeeks >= 52 ? `${Math.round((limitWeeks / 52) * 10) / 10} yr` : `${limitWeeks} wk`;
    const stateLabel = bottleState === 'nitrogen' ? 'under nitrogen' : bottleState === 'half' ? 'half-full' : used ? 'used, from mixing' : 'full bottle';

    if (ageDays > limitDays) {
        return {
            status: 'expired',
            ageDays,
            limitDays,
            label: `Expired (${ageLabel} old / ${limitLabel} ${stateLabel})`,
            message: `${developer.name} is past its typical ${limitLabel} keeping life (${stateLabel}, ${ageLabel} old). Clip-test or mix fresh before shooting important rolls.`,
            source: sl.source || null,
        };
    }
    if (ageDays >= Math.ceil(limitDays * 0.75)) {
        return {
            status: 'soon',
            ageDays,
            limitDays,
            label: `Use soon (${ageLabel} old / ${limitLabel} ${stateLabel})`,
            message: `${developer.name} is nearing its ${limitLabel} keeping limit (${stateLabel}, ${ageLabel} old). ${sl.note || ''}`.trim(),
            source: sl.source || null,
        };
    }
    return {
        status: 'fresh',
        ageDays,
        limitDays,
        label: `Fresh (${ageLabel} old / ${limitLabel} ${stateLabel})`,
        message: null,
        source: sl.source || null,
    };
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
    previousRuns = null,
    volumeMl = null,
    globalTemperatureTable = null,
    allowEstimated = false,
    filmGeneration = null,
    crossProcessOptIn = false,
    rollsInRun = 1,
    filmFormat = null,
    editionId = null,
}) {
    if (!film || !developer || !baseData) {
        return { error: 'Film, developer and developer data are required.' };
    }
    const withheldMessage = getWithheldMessage(film, developer, baseData);
    if (withheldMessage) return { error: withheldMessage };
    const crossProcess = getCrossProcessGate(film, filmGeneration, crossProcessOptIn);
    if (crossProcess.error) return { error: crossProcess.error };
    const load = getKitLoadState(developer, { volumeMl, rollsDeveloped, rollsInRun, filmFormat });
    if (load.error) return { error: load.error };
    const activeDeveloper = getDeveloperEdition(developer, editionId);
    if (typeof temperature !== 'number' || !Number.isFinite(temperature)) {
        return { error: 'Temperature must be a finite number.' };
    }
    if (!Number.isInteger(pushPull) || pushPull < -3 || pushPull > 3) {
        return { error: 'Push/pull must be a whole number between -3 and +3 stops.' };
    }
    if (pushPull > 0 && film.push_restriction) return { error: film.push_restriction };
    const methodRestriction = getMethodPushRestriction(developer, pushPull, rotary);
    if (methodRestriction) return { error: methodRestriction.message };
    const exactSchedule = resolveExactSchedule(developer, baseData);
    if (film.type === 'black_white' && !exactSchedule && Math.abs(temperature - 20) > 1e-9) {
        return {
            error: 'No source-verified temperature table for this black & white combination. Choose 20°C or verify the manufacturer datasheet.',
        };
    }

    const shiftStop = developer?.temperature_shift_stops?.[String(pushPull)];
    if (shiftStop && Math.abs(temperature - Number(shiftStop.temperature_c)) > 1e-9) {
        return {
            error: `${developer.name} ${stopLabel(pushPull)} keeps the First Developer time unchanged (${formatMinutes(shiftStop.time_minutes)}) and requires lowering the First Developer temperature to ${shiftStop.temperature_c}°C.`,
        };
    }

    // Rust serializes an unspecified temperature restriction as an empty list.
    if (pushPull !== 0 && developer.allowed_push_temperatures_c?.length) {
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

    const rule = getEffectiveRollRule(activeDeveloper, volumeMl, baseData, pushPull);
    const invalidReuse = reuseError(rule, rollsDeveloped, previousRuns, pushPull);
    if (invalidReuse) return { error: invalidReuse };
    const exact = getExactScheduleTime(activeDeveloper, temperature, pushPull, rotary, baseData);
    let base;
    let tempCompensation = 1.0;
    if (shiftStop) {
        base = { time: Number(shiftStop.time_minutes), estimated: false };
    } else if (exactSchedule) {
        if (!exact || exact.error) return { error: exact?.error || `No published schedule for ${developer.name}.` };
        base = { time: exact.time, estimated: false };
    } else {
        base = resolveBaseTime(film, baseData, developer, pushPull, { allowEstimated });
        if (base.error) return { error: base.error };

        const hasDevTable = !!(developer && developer.temperature_compensation &&
            Object.keys(developer.temperature_compensation).length > 0);
        if (hasDevTable) {
            const tempEntry = Object.entries(developer.temperature_compensation)
                .map(([key, value]) => [Number(key), value])
                .find(([key]) => Number.isFinite(key) && Math.abs(key - temperature) < 1e-9);
            if (!tempEntry) {
                return {
                    error: `Temperature ${temperature}°C is not in the published time/temperature table for ${developer.name}.`,
                };
            }
            tempCompensation = Number(tempEntry[1]);
            if (!Number.isFinite(tempCompensation) || tempCompensation <= 0) {
                return { error: `No valid published time/temperature factor for ${developer.name} at ${temperature}°C.` };
            }
        } else if (film.type === 'black_white') {
            tempCompensation = 1.0;
        } else {
            const standard = baseData.developer_temp_c != null ? baseData.developer_temp_c
                : baseData.first_dev_temp_c;
            const tolerance = baseData.temperature_tolerance_c != null ? Number(baseData.temperature_tolerance_c) : 0;
            if (!shiftStop && (standard == null || Math.abs(Number(standard) - temperature) > tolerance + 1e-9)) {
                return {
                    error: `Temperature ${temperature}°C is outside the published range for ${developer.name} (${standard != null ? standard : 'unknown'}°C ± ${tolerance}°C).`,
                };
            }
        }
    }

    if (rollsDeveloped > 0 && pushPull !== 0 && (rule?.not_recommended_with_push || activeDeveloper.roll_compensation?.not_recommended_with_push)) {
        return {
            error: `${activeDeveloper.name} does not recommend reused/weakened developer with push processing. Use fresh developer or reset the previous-roll count.`,
        };
    }

    const adjustedTime = base.time * tempCompensation;
    const roll = applyRollCompensation(adjustedTime, activeDeveloper, rollsDeveloped, temperature, volumeMl, baseData, previousRuns, load.required ? load.bandIndex : null);
    const agitation = applyAgitationAdjustment(roll.time, film, activeDeveloper, rotary);
    // Do NOT stack a custom rotary % on top of a published rotary exact schedule.
    const usesPublishedRotary = rotary && !!exact?.hasMethodSchedule;
    const rotaryAdjusted = rotary && film.type === 'black_white' && !usesPublishedRotary;
    const finalTime = rotaryAdjusted
        ? agitation.time * (1 - rotaryCompensation / 100)
        : agitation.time;

    if (film.type === 'black_white' && finalTime * 60 < 60) {
        return {
            error: `Calculated B&W development time is under 1 minute (${Math.round(finalTime * 60)} s). This is an unsafe extrapolation; check the film/developer manual, temperature and agitation settings.`,
        };
    }

    const warnings = [];
    if (crossProcess.warning) warnings.push(crossProcess.warning);
    if (load.note) warnings.push(load.note);
    warnings.push(...getBwTimeWarnings(film.type, finalTime));
    if (exact?.warning) warnings.push(exact.warning);
    const highIsoWarn = getHighIsoReuseWarning(film, activeDeveloper, rollsDeveloped, volumeMl);
    if (highIsoWarn) warnings.push(highIsoWarn);

    return {
        time: finalTime,
        baseTime: base.time,
        temperatureCompensation: tempCompensation,
        roll,
        agitation,
        rotaryAdjusted,
        hasMethodSchedule: !!exact?.hasMethodSchedule,
        basis: base.estimated ? 'estimated' : exact ? 'exact_schedule' : 'stored_time',
        estimated: !!base.estimated,
        estimateNote: base.estimateNote || null,
        source: exact?.source || baseData.source || null,
        sourceUrl: exact?.sourceUrl || baseData.source_url || null,
        eiCaveat: baseData.ei_caveat || null,
        warning: warnings.length > 0 ? warnings.join(' ') : null,
        load: load.required ? load : null,
        edition: activeDeveloper.edition || null,
    };
}
