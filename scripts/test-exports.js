import {
    escapeCsvField,
    formatStepTime,
    sanitizePdfLine,
    buildExportCalculation,
    generateCSV,
    reportLines,
} from '../export-format.js';

let failures = 0;
function check(name, condition, detail) {
    if (condition) {
        console.log(`  ok  ${name}`);
    } else {
        failures++;
        console.error(`FAIL  ${name}${detail ? ' - ' + detail : ''}`);
    }
}

console.log('CSV escaping');
check('plain field unchanged', escapeCsvField('Developer') === 'Developer');
check('comma field quoted', escapeCsvField('D-76, stock') === '"D-76, stock"');
check('quotes doubled', escapeCsvField('"stock"') === '"""stock"""');
check('newline quoted', escapeCsvField('a\nb') === '"a\nb"');
check('null becomes empty', escapeCsvField(null) === '');

console.log('Export payload mapping');
const result = {
    time: 6.75,
    timeFormatted: '6:45',
    temperature: 20,
    pushPull: 0,
    filmType: 'black_white',
    filmName: 'Kodak Tri-X 400',
    developerName: 'Kodak D-76',
    notes: ['Test note', 'Rotary/continuous agitation: -15% developer time applied'],
};
const steps = [
    { name: 'Developer', kind: 'developer', time_minutes: 6.75, temperature_c: 20, agitation: { initialSeconds: 30, intervalSeconds: 10, frequencyMinutes: 1 } },
    { name: 'Rinse', kind: 'wash', time_minutes: null, temperature_c: null },
];
const exportCalc = buildExportCalculation(result, steps, () => 'Agitate 30s at start, then 10s every 1 min');
check('push_pull 0 is preserved (not dropped)', exportCalc.push_pull === 0 && 'push_pull' in exportCalc, JSON.stringify(exportCalc));
check('snake_case names mapped', exportCalc.film_name === 'Kodak Tri-X 400' && exportCalc.developer_name === 'Kodak D-76');
check('notes preserved', exportCalc.notes.length === 2);
check('step note built from agitation', exportCalc.steps[0].note === 'Agitate 30s at start, then 10s every 1 min');
const annotated = buildExportCalculation(result, [{ ...steps[0], note: 'Reuse limit' }], () => 'Invert once every 15s');
check('bath notes and agitation both exported', annotated.steps[0].note === 'Reuse limit · Invert once every 15s');
check('untimed step keeps null time', exportCalc.steps[1].time_minutes === null);
check('JSON round-trip keeps push_pull', JSON.parse(JSON.stringify(exportCalc)).push_pull === 0);

console.log('CSV output');
const csv = generateCSV(exportCalc);
check('starts with UTF-8 BOM', csv.charCodeAt(0) === 0xFEFF);
check('has field header', csv.includes('Field,Value'));
check('has film/developer rows', csv.includes('Film,Kodak Tri-X 400') && csv.includes('Developer,Kodak D-76'));
check('has notes row', csv.includes('Notes,Test note; Rotary/continuous agitation: -15% developer time applied'));
check('has step header with Note column', csv.includes('Process Step,Name,Time,Temperature,Note'));
check('step note with commas is quoted', csv.includes('1,Developer,6:45 min,20°C,"Agitate 30s at start, then 10s every 1 min"'), csv);
check('untimed step present', csv.includes('2,Rinse,untimed,-,'), csv);
const floatExport = buildExportCalculation(result, [{ ...steps[0], time_minutes: 7.762500000000001 }]);
check('unrounded float step times are normalised', floatExport.steps[0].time_minutes === 7.763, String(floatExport.steps[0].time_minutes));
check('floating-point artifact does not leak into CSV', generateCSV(floatExport).includes('1,Developer,7:46 min,20°C,'), generateCSV(floatExport));

console.log('PDF report lines');
const pdfLines = reportLines(exportCalc, exportCalc.steps, '9.9.9');
check('includes version', pdfLines.includes('DarkroomPro 9.9.9'));
check('includes notes', pdfLines.includes('Test note'));
check('includes step with note', pdfLines.some(line => line.includes('1. Developer - 6:45 min @ 20°C [Agitate 30s at start, then 10s every 1 min]')), JSON.stringify(pdfLines));
check('sanitizes unicode punctuation', sanitizePdfLine('Rotary −15% → “done”… 20°C') === 'Rotary -15% > "done"... 20°C');
check('replaces non-latin1 with ?', sanitizePdfLine('emoji 🎞') === 'emoji ?');
check('formatStepTime', formatStepTime(null) === 'untimed' && formatStepTime(8) === '8:00 min' && formatStepTime(3.25) === '3:15 min');

if (failures > 0) {
    console.error(`\n${failures} export test(s) failed`);
    process.exit(1);
}
console.log('\nAll export tests passed');
