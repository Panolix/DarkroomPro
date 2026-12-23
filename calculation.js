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
    return root;
}

export function getScheduleTemperatures(developer, rotary = false, baseData = null) {
    const schedule = getScheduleForMethod(developer, rotary, baseData);
    if (!schedule || !Array.isArray(schedule.temperatures_c)) return [];
    return schedule.temperatures_c.map(Number).filter(value => Number.isFinite(value));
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
        hasMethodSchedule: !!root.methods,
        warning,
    };
}

// Select the agitation protocol attached to an exact schedule band.
export function getScheduleAgitation(developer, temperature, rotary = false, baseData = null) {
    const root = resolveExactSchedule(developer, baseData);
    const schedule = getScheduleForMethod(developer, rotary, baseData);
    const bands = (schedule && schedule.agitation) || (root && !root.methods && root.agitation);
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

export function getEffectiveRollRule(developer, volumeMl = null, baseData = null) {
    const base = (baseData && baseData.roll_compensation) || (developer && developer.roll_compensation);
    if (!base) return null;
    if (baseData && baseData.roll_compensation) return base;
    const volumes = developer && developer.volume_rules;
    if (!volumes || typeof volumes !== 'object') return base;
    const key = volumeMl != null ? String(volumeMl) : String(developer.default_volume_ml || '1000');
    const override = volumes[key] || volumes[String(developer.default_volume_ml || '1000')];
    return override ? { ...base, ...override, volume_ml: Number(key) } : base;
}

export function getRollCompensation(developer, rollsDeveloped, temperature, volumeMl = null, baseData = null) {
    const rule = getEffectiveRollRule(developer, volumeMl, baseData);
    if (!rule || !(rollsDeveloped > 0)) return null;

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
        return { percent, label: `+${percent}% for ${rollsDeveloped} rolls${volLabel}` };
    }

    if (rule.type === 'compound_percent_per_block') {
        const block = rule.block || 1;
        const blocks = Math.floor(rollsDeveloped / block);
        if (blocks < 1) return null;
        const factor = Math.pow(1 + (rule.value / 100), blocks);
        const percent = Math.round((factor - 1) * 1000) / 10;
        return {
            factor,
            label: `+${percent}% (×${factor.toFixed(3)}) for ${rollsDeveloped} rolls (${blocks} × ${block}-roll batch${blocks === 1 ? '' : 'es'})`,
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
        const blocks = Math.floor(rollsDeveloped / block);
        if (blocks < 1) return null;
        const volLabel = rule.volume_ml ? ` (${rule.volume_ml} mL)` : '';
        return {
            seconds: blocks * seconds,
            label: `+${blocks * seconds}s for ${rollsDeveloped} rolls${volLabel}`,
        };
    }

    return null;
}

export function applyRollCompensation(minutes, developer, rollsDeveloped, temperature, volumeMl = null, baseData = null) {
    const comp = getRollCompensation(developer, rollsDeveloped, temperature, volumeMl, baseData);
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
    const mc = developer && developer.minimum_concentrate;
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
    if (!rule || rule.high_iso_max_rolls == null) return null;
    const threshold = Number(rule.high_iso_threshold) || 400;
    const iso = Number(film.iso) || 0;
    if (iso >= threshold && rollsDeveloped >= Number(rule.high_iso_max_rolls)) {
        const volText = rule.volume_ml ? (rule.volume_ml >= 1000 ? `${rule.volume_ml / 1000} L` : `${rule.volume_ml} mL`) : 'L';
        return `${developer.name} recommends a max of ${rule.high_iso_max_rolls} rolls per ${volText} for ISO ${threshold}+ films (${film.name} is ISO ${iso}).`;
    }
    return null;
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

export function getProvenanceBadge(basis) {
    if (basis === 'exact_schedule') {
        return { tier: 'primary', label: 'Manufacturer PDF' };
    }
    if (basis === 'estimated') {
        return { tier: 'estimated', label: 'Estimated' };
    }
    return { tier: 'community', label: 'Community Starting Point' };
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

export function computeDilutionMix({ developer, developerKey, combo = null, tankVolumeMl = 300, rollsInTank = 1 }) {
    if (!developer) return null;
    const totalMl = Math.max(50, Math.round(Number(tankVolumeMl) || 300));
    const rolls = Math.max(1, Math.min(10, Math.round(Number(rollsInTank) || 1)));
    const ratioStr = (combo && combo.dilution) || 'stock';
    const parsed = parseDilutionRatio(ratioStr);
    const warnings = [];

    let concentrateMl = parsed.isStock ? totalMl : (totalMl * parsed.concParts) / parsed.totalParts;
    let waterMl = totalMl - concentrateMl;
    let roundedUp = false;

    const mc = developer.minimum_concentrate;
    const minPerRoll = mc && Number(mc.concentrate_ml_per_roll) > 0 ? Number(mc.concentrate_ml_per_roll) : 0;
    const minConcentrateMl = minPerRoll > 0 ? minPerRoll * rolls : 0;

    if (minConcentrateMl > 0 && concentrateMl + 1e-9 < minConcentrateMl) {
        const deficit = minConcentrateMl - concentrateMl;
        // Small deficit (< 15%): round concentrate safely up inside the same tank volume (classic Rodinal 250 mL -> 5 mL + 245 mL).
        if (deficit <= Math.max(1, minConcentrateMl * 0.15) && totalMl >= minConcentrateMl) {
            concentrateMl = minConcentrateMl;
            waterMl = totalMl - concentrateMl;
            roundedUp = true;
            warnings.push(`Rounded concentrate up to ${minConcentrateMl} mL minimum (${minPerRoll} mL/roll × ${rolls}).`);
        } else {
            const neededTotalMl = Math.ceil((minConcentrateMl * parsed.totalParts) / parsed.concParts);
            warnings.push(
                `Under minimum strength for ${rolls} roll${rolls === 1 ? '' : 's'}: need ≥ ${minConcentrateMl} mL conc (${minPerRoll} mL/roll). Use ≥ ${neededTotalMl} mL tank or stronger dilution.`
            );
        }
    }

    // Kodak J-78 p.2: 2 × 135-36 rolls in ~473 mL (16 oz) of D-76 1:1 requires +10% time.
    const isD76OneToOne = developerKey === 'kodak_d76_1_1';
    const d76TwoRollBoost = isD76OneToOne && rolls >= 2 && totalMl >= 450 && totalMl <= 550;
    if (isD76OneToOne && totalMl < rolls * 237) {
        warnings.push(`Kodak J-78 requires ≥ ${rolls * 237} mL diluted D-76 1:1 for ${rolls} roll${rolls === 1 ? '' : 's'}.`);
    } else if (d76TwoRollBoost) {
        warnings.push('Kodak J-78 p.2: developing 2 rolls together in ~473 mL (16 oz) of D-76 1+1 — +10% time applied.');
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
        roundedUp,
        d76TwoRollBoost,
        warnings,
    };
}

export function getShelfLifeStatus(developer, mixedDateIso, bottleState = 'full', nowDate = new Date()) {
    if (!developer || !developer.shelf_life || !mixedDateIso) return null;
    const mixed = new Date(`${mixedDateIso}T00:00:00`);
    if (Number.isNaN(mixed.getTime())) return null;
    const now = nowDate instanceof Date ? nowDate : new Date(nowDate);
    const nowDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const mixedDay = new Date(mixed.getFullYear(), mixed.getMonth(), mixed.getDate());
    const ageDays = Math.floor((nowDay.getTime() - mixedDay.getTime()) / 86400000);
    if (ageDays < 0) return { status: 'fresh', ageDays: 0, limitDays: null, label: 'Future date entered', message: null, source: developer.shelf_life.source || null };

    const sl = developer.shelf_life;
    const limitWeeks = bottleState === 'half' ? Number(sl.half_weeks) : Number(sl.full_weeks);
    if (!Number.isFinite(limitWeeks) || limitWeeks <= 0) return null;
    const limitDays = Math.round(limitWeeks * 7);
    const ageLabel = ageDays < 14 ? `${ageDays} d` : `${Math.round((ageDays / 7) * 10) / 10} wk`;
    const limitLabel = limitWeeks >= 52 ? `${Math.round((limitWeeks / 52) * 10) / 10} yr` : `${limitWeeks} wk`;
    const stateLabel = bottleState === 'half' ? 'half-full' : 'full bottle';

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
    volumeMl = null,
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

    const exact = getExactScheduleTime(developer, temperature, pushPull, rotary, baseData);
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
            if (!shiftStop && (standard == null || Math.abs(Number(standard) - temperature) > tolerance + 1e-9)) {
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
    const roll = applyRollCompensation(adjustedTime, developer, rollsDeveloped, temperature, volumeMl, baseData);
    const agitation = applyAgitationAdjustment(roll.time, film, developer, rotary);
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
    if (film.type === 'black_white' && finalTime < 5) {
        warnings.push('Short development time: manufacturer sources caution that times under 5 minutes may give uneven development.');
    }
    if (exact?.warning) warnings.push(exact.warning);
    const highIsoWarn = getHighIsoReuseWarning(film, developer, rollsDeveloped, volumeMl);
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
    };
}
