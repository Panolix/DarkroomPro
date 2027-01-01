// Pure export formatting helpers shared by the Rust bridge and Node tests.
// Mirrors the CSV/PDF layout of src-tauri/src/export.rs.

export function escapeCsvField(value) {
    const text = value == null ? '' : String(value);
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function formatStepTime(minutes) {
    if (minutes == null) return 'untimed';
    const totalSeconds = Math.round(minutes * 60);
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')} min`;
}

function formatStepMinutes(minutes) {
    return formatStepTime(minutes);
}

function roundMinutes(minutes) {
    if (minutes == null) return null;
    const value = Number(minutes);
    if (!Number.isFinite(value)) return null;
    return Number(value.toFixed(3));
}

export function sanitizePdfLine(text) {
    return String(text == null ? '' : text).replace(/[\u2212\u2013\u2014]/g, '-')
        .replace(/\u2192/g, '>')
        .replace(/\u2190/g, '<')
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/[\u201C\u201D]/g, '"')
        .replace(/\u2026/g, '...')
        .replace(/\u2022/g, '*')
        .replace(/\u00D7/g, 'x')
        .replace(/\u00A0/g, ' ')
        .replace(/\t/g, ' ')
        .replace(/[^\u0000-\u00FF]/gu, '?');
}

// Converts the UI calculation result into the shape expected by Rust's
// CalculationResult and used by the web fallback exports.
export function buildExportCalculation(calculationResult, steps = [], describeAgitation = null) {
    const notes = Array.isArray(calculationResult.notes) ? calculationResult.notes : [];
    return {
        time_minutes: roundMinutes(calculationResult.time ?? calculationResult.time_minutes ?? 0) ?? 0,
        time_formatted: calculationResult.timeFormatted || calculationResult.time_formatted || '',
        temperature: calculationResult.temperature,
        push_pull: calculationResult.pushPull ?? calculationResult.push_pull ?? 0,
        film_type: calculationResult.filmType || calculationResult.film_type,
        film_name: calculationResult.filmName || calculationResult.film_name,
        developer_name: calculationResult.developerName || calculationResult.developer_name,
        notes,
        steps: (steps || []).map(step => ({
            name: step.name,
            kind: step.kind || '',
            time_minutes: roundMinutes(step.time_minutes),
            temperature_c: step.temperature_c != null ? step.temperature_c : null,
            note: [step.note, describeAgitation && step.agitation && describeAgitation(step.agitation)]
                .filter(Boolean).join(' · ') || null,
        })),
    };
}

export function generateCSV(calculation, steps = calculation.steps || []) {
    const timestamp = new Date().toISOString();
    const filmName = calculation.film_name || calculation.filmName || 'Unknown';
    const developerName = calculation.developer_name || calculation.developerName || 'Unknown';
    const filmType = calculation.film_type || calculation.filmType || '';
    const timeFormatted = calculation.time_formatted || calculation.timeFormatted ||
        `${calculation.time_minutes ?? calculation.time ?? ''} min`;
    const pushPull = calculation.push_pull ?? calculation.pushPull ?? 0;
    const lines = [
        'Field,Value',
        `Export Timestamp,${escapeCsvField(timestamp)}`,
        `Film,${escapeCsvField(filmName)}`,
        `Developer,${escapeCsvField(developerName)}`,
        `Film Type,${escapeCsvField(filmType)}`,
        `Development Time,${escapeCsvField(timeFormatted)}`,
        `Development Time (minutes),${calculation.time_minutes ?? calculation.time ?? ''}`,
        `Temperature,${calculation.temperature}°C`,
        `Push/Pull,${pushPull} stops`,
    ];

    const notes = calculation.notes || [];
    if (notes.length > 0) {
        lines.push(`Notes,${escapeCsvField(notes.join('; '))}`);
    }

    if (steps.length > 0) {
        lines.push('');
        lines.push('Process Step,Name,Time,Temperature,Note');
        steps.forEach((step, index) => {
            const temperature = step.temperature_c != null ? `${step.temperature_c}°C` : '-';
            const note = step.note || '';
            lines.push([
                index + 1,
                escapeCsvField(step.name),
                escapeCsvField(formatStepMinutes(step.time_minutes)),
                escapeCsvField(temperature),
                escapeCsvField(note),
            ].join(','));
        });
    }

    return `\uFEFF${lines.join('\n')}\n`;
}

export function reportLines(calculation, steps = calculation.steps || [], appVersion = 'dev') {
    const filmName = calculation.film_name || calculation.filmName || 'Unknown';
    const filmType = calculation.film_type || calculation.filmType || 'Unknown';
    const developerName = calculation.developer_name || calculation.developerName || 'Unknown';
    const timeFormatted = calculation.time_formatted || calculation.timeFormatted ||
        `${calculation.time_minutes ?? calculation.time ?? ''} min`;
    const pushPull = calculation.push_pull ?? calculation.pushPull ?? 0;

    const lines = [
        'DARKROOM PRO - DEVELOPMENT CALCULATION REPORT',
        '=============================================',
        '',
        `Export Date: ${new Date().toISOString()}`,
        '',
        'FILM DETAILS:',
        `Film: ${filmName}`,
        `Type: ${filmType}`,
        '',
        'DEVELOPER DETAILS:',
        `Developer: ${developerName}`,
        '',
        'CALCULATION PARAMETERS:',
        `Temperature: ${calculation.temperature}°C`,
        `Push/Pull: ${pushPull} stops`,
        '',
        'RESULTS:',
        `Development Time: ${timeFormatted}`,
        ''
    ];

    if (steps.length > 0) {
        lines.push('PROCESS STEPS:');
        steps.forEach((step, index) => {
            const temperature = step.temperature_c != null ? ` @ ${step.temperature_c}°C` : '';
            const note = step.note ? ` [${step.note}]` : '';
            lines.push(`${index + 1}. ${step.name} - ${formatStepTime(step.time_minutes)}${temperature}${note}`);
        });
        lines.push('');
    }

    lines.push('NOTES:');
    const notes = calculation.notes || [];
    lines.push(...(notes.length > 0 ? notes : ['None']));
    lines.push('', `DarkroomPro ${appVersion}`);

    return lines.map(sanitizePdfLine);
}
