// Headless timer state-machine tests using a minimal DOM stub (no browser needed).
class FakeClassList {
    constructor() { this.set = new Set(); }
    add(...names) { names.forEach(name => this.set.add(name)); }
    remove(...names) { names.forEach(name => this.set.delete(name)); }
    toggle(name, force) {
        const on = force === undefined ? !this.set.has(name) : !!force;
        if (on) this.set.add(name); else this.set.delete(name);
        return on;
    }
    contains(name) { return this.set.has(name); }
}

class FakeElement {
    constructor(tag = 'div', id = '') {
        this.tagName = tag.toUpperCase();
        this.id = id;
        this.style = {};
        this.dataset = {};
        this.children = [];
        this.textContent = '';
        this._innerHTML = '';
        this.title = '';
        this.value = '';
        this.disabled = false;
        this.className = '';
        this.tabIndex = -1;
        this.classList = new FakeClassList();
        this.listeners = {};
    }
    get firstChild() { return this.children[0] || null; }
    get innerHTML() { return this._innerHTML; }
    set innerHTML(value) { this._innerHTML = value; if (value === '') this.children = []; }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    dispatch(type, event = {}) { (this.listeners[type] || []).forEach(fn => fn(event)); }
    appendChild(child) { this.children.push(child); return child; }
    remove() {}
    setAttribute(name, value) { this[name] = value; }
    click() { this.dispatch('click', {}); }
}

const elements = new Map();
function element(id, tag = 'div') {
    if (!elements.has(id)) elements.set(id, new FakeElement(tag, id));
    return elements.get(id);
}

const ids = [
    'timer-display', 'start-timer', 'pause-timer', 'reset-timer', 'skip-timer', 'extend-timer',
    'progress-bar', 'timer-step-label', 'timer-step-name', 'timer-next', 'timer-stepper',
    'timer-progress-segments', 'buffer-seconds', 'toggle-custom', 'custom-badge', 'timer-editor',
    'header-darkroom-btn', 'darkroom-options', 'darkroom-focus', 'open-focus', 'darkroom-sleep',
    'focus-overlay', 'focus-step-label', 'focus-step-name', 'focus-time', 'focus-next',
    'focus-pause', 'focus-skip', 'focus-exit', 'agitation-toggle', 'agitation-summary',
    'agitation-chime', 'agitation-options', 'agitation-initial', 'agitation-every', 'agitation-duration',
];
ids.forEach(id => element(id));
const modeButtons = ['auto', 'buffer', 'manual'].map(mode => {
    const button = new FakeElement('button', `mode-${mode}`);
    button.dataset.mode = mode;
    return button;
});

const documentStub = {
    body: new FakeElement('body'),
    documentElement: new FakeElement('html'),
    getElementById: id => element(id),
    querySelectorAll: selector => (selector === '#timer-mode .mode-btn' ? modeButtons : []),
    querySelector: selector => (selector === '.timer-card' ? element('timer-card') : null),
    createElement: tag => new FakeElement(tag),
    addEventListener() {},
    fullscreenElement: null,
};

const store = new Map();
const localStorageStub = {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key),
};

let now = 1_000_000;
let nextTimerId = 1;
const scheduled = new Map();

globalThis.window = {
    matchMedia: () => ({ matches: false }),
    addEventListener() {},
    rustBridge: {
        setFullscreen: () => Promise.resolve(true),
        setSleepBlock: () => Promise.resolve(true),
    },
};
globalThis.document = documentStub;
globalThis.localStorage = localStorageStub;
Date.now = () => now;
globalThis.setInterval = (fn, ms) => { const id = nextTimerId++; scheduled.set(id, { fn, ms }); return id; };
globalThis.clearInterval = id => { scheduled.delete(id); };
globalThis.setTimeout = (fn, ms) => { const id = nextTimerId++; scheduled.set(id, { fn, ms }); return id; };
globalThis.clearTimeout = id => { scheduled.delete(id); };

await import('../steps.js');
const { DevelopmentTimer, parseStepTime } = await import('../timer.js');

let failures = 0;
function check(name, condition, detail) {
    if (condition) {
        console.log(`  ok  ${name}`);
    } else {
        failures++;
        console.error(`FAIL  ${name}${detail ? ' - ' + detail : ''}`);
    }
}
function makeTimer() {
    store.clear();
    return new DevelopmentTimer();
}
function twoStepContext() {
    return { filmKey: 'f', developerKey: 'd', temperature: 38, rotary: false };
}
function twoSteps() {
    return [
        { name: 'Developer', kind: 'developer', time_minutes: 1, temperature_c: 20 },
        { name: 'Blix', kind: 'blix', time_minutes: 1, temperature_c: 38 },
    ];
}

console.log('First-run defaults and per-step cues');
{
    const timer = makeTimer();
    check('manual by default, no custom agitation', timer.transitionMode === 'manual' && !timer.customAgitation);
    timer.setSteps([
        { name: 'Pre-heat', kind: 'wash', time_minutes: 1, temperature_c: 38 },
        { name: 'Developer', kind: 'developer', time_minutes: 3.25, temperature_c: 38,
            agitation: { initialSeconds: 10, intervalSeconds: 5, frequencyMinutes: 0.5 } },
    ], twoStepContext());
    check('pre-heat shows no developer cue', !timer.agitationSummary.textContent);
    timer.start();
    timer.skip();
    check('manual skip waits before starting next bath', timer.state === 'awaiting');
    check('next developer displays its cue', timer.agitationSummary.textContent.includes('10s'));
    timer.reset();
}

console.log('Bath-specific guidance');
{
    const timer = makeTimer();
    const context = { ...twoStepContext(), presetAgitation: { initialSeconds: 30, intervalSeconds: 5, frequencyMinutes: 1 } };
    const dev = { name: 'First Developer', kind: 'developer', time_minutes: 2 };
    timer.setSteps([dev, { ...dev, name: 'Color Developer' }], context);
    timer.moveStep(1, -1);
    check('moving a second developer first does not transfer cues', !timer.effectiveAgitation(timer.steps[0]) && timer.effectiveAgitation(timer.steps[1]) === context.presetAgitation);
    timer.removeStep(1);
    check('deleting first developer does not transfer cues', !timer.effectiveAgitation(timer.steps[0]));
    timer.resetCustom();
    timer.setSteps([{ ...dev, agitation: { initialSeconds: 15, frequencyMinutes: 0.25, repeatInversions: 1 } }], context);
    timer.start();
    now += 15_000;
    timer.tick();
    check('count-only reminder does not prescribe a duration', timer.nextElement.textContent === 'Invert once now');
    timer.reset();
    timer.customAgitation = true;
    timer.setSteps([{ name: 'Final rinse', kind: 'stabilizer', time_minutes: 1, agitation: { initialSeconds: 15, initialOnly: true } }], context);
    check('custom developer override does not relabel final rinse', timer.agitationSummary.textContent === 'Agitate for the first 15s only');
}

console.log('Legacy and mixed saved steps');
{
    const timer = makeTimer();
    const ctx = twoStepContext();
    const preset = twoSteps();
    timer.setSteps(preset, ctx);
    const key = timer.customKey();
    const old = [{ ...preset[0], name: 'Saved', time_minutes: 8 }, { ...preset[1], time_minutes: 3 }];
    store.set(key, JSON.stringify(old));
    timer.setSteps(preset, ctx);
    check('old primary gets calculated duration and keeps label', timer.steps[0].name === 'Saved' && timer.steps[0].time_minutes === 1);
    check('old bath keeps time and review warning', timer.steps[1].time_minutes === 3 && timer.customBadge.textContent === 'Review saved times');
    store.set(key, JSON.stringify([timer.steps[0], old[1], { ...old[0], presetIndex: null }]));
    timer.setSteps(preset, ctx);
    check('mixed saves distinguish old baths from new custom steps', timer.steps[1].legacy && !timer.steps[2].legacy && timer.steps[2].time_minutes === 8);
    check('Flexicolor manual and rotary custom step sequences use separate storage keys', (() => {
        const timer = makeTimer();
        timer.context = { filmKey: 'kodak_portra_400', developerKey: 'kodak_flexicolor_c41', fullKit: true, rotary: false };
        const manualKey = timer.customKey();
        timer.context = { ...timer.context, rotary: true };
        return manualKey !== timer.customKey() && /\.rotary$/.test(timer.customKey());
    })());
    const saved = store.get(key);
    timer.setSteps(preset, ctx);
    check('reloading migrated steps is stable', store.get(key) === saved);
}

console.log('Buffer transition');
{
    const timer = makeTimer();
    timer.setSteps(twoSteps(), twoStepContext());
    timer.setTransitionMode('buffer');
    timer.bufferSeconds = 5;
    timer.start();
    check('starts running step 1', timer.state === 'running' && timer.currentIndex === 0);
    now += 60_000;
    timer.tick();
    check('enters buffering after step 1', timer.state === 'buffering' && timer.pendingIndex === 1, `${timer.state}/${timer.pendingIndex}`);
    check('buffer has label', timer.bufferLabels === 'Blix', timer.bufferLabels);
    now += 5_000;
    timer.tick();
    check('buffer end starts step 2 (no loop)', timer.state === 'running' && timer.currentIndex === 1, `${timer.state}/${timer.currentIndex}`);
    check('step 2 has full duration', timer.remaining === 60, String(timer.remaining));
    now += 60_000;
    timer.tick();
    check('finishes after last step', timer.state === 'done', timer.state);
}

console.log('Focus overlay primary button');
{
    const timer = makeTimer();
    timer.setSteps(twoSteps(), twoStepContext());
    timer.setTransitionMode('manual');
    timer.start();
    now += 60_000;
    timer.tick();
    check('manual mode awaits next step', timer.state === 'awaiting' && timer.pendingIndex === 1, `${timer.state}/${timer.pendingIndex}`);
    timer.focusPrimary();
    check('focusPrimary starts the awaited step', timer.state === 'running' && timer.currentIndex === 1, `${timer.state}/${timer.currentIndex}`);
    now += 60_000;
    timer.tick();
    check('completes after last timed step', timer.state === 'done', timer.state);
    timer.focusPrimary();
    check('focusPrimary restarts after completion', timer.state === 'running' && timer.currentIndex === 0, `${timer.state}/${timer.currentIndex}`);
    timer.reset();
}

console.log('setSteps clears pause/buffer state');
{
    const timer = makeTimer();
    timer.setSteps(twoSteps(), twoStepContext());
    timer.setTransitionMode('buffer');
    timer.bufferSeconds = 5;
    timer.start();
    now += 60_000;
    timer.tick();
    check('buffering before pause', timer.state === 'buffering');
    now += 2_000;
    timer.pause();
    check('paused during buffer', timer.state === 'idle' && timer.pendingResume === 'buffer', `${timer.state}/${timer.pendingResume}`);
    timer.setSteps([
        { name: 'Developer', kind: 'developer', time_minutes: 2, temperature_c: 20 },
        { name: 'Fixer', kind: 'fixer', time_minutes: 1, temperature_c: 20 },
    ], twoStepContext());
    check('setSteps clears pendingResume', timer.pendingResume === false && timer.pendingIndex === null, `${timer.pendingResume}/${timer.pendingIndex}`);
    check('start button shown after recalculation', timer.startBtn.textContent === 'Start', timer.startBtn.textContent);
    check('new first step duration used', timer.remaining === 120, String(timer.remaining));
}

console.log('Custom steps refresh the developer time');
{
    const timer = makeTimer();
    const context = { filmKey: 'tri_x', developerKey: 'd76', temperature: 20, rotary: false };
    timer.setSteps([{ name: 'Developer', kind: 'developer', time_minutes: 6.75, temperature_c: 20 }], context);
    timer.addStep('fixer');
    check('custom steps saved', timer.customized === true && timer.steps.length === 2);
    timer.setSteps([{ name: 'Developer', kind: 'developer', time_minutes: 5.5, temperature_c: 24 }], { ...context, temperature: 24 });
    const developerStep = timer.steps.find(step => step.kind === 'developer');
    const fixerStep = timer.steps.find(step => step.kind === 'fixer');
    check('custom layout retained', timer.customized === true && timer.steps.length === 2 && !!fixerStep);
    check('developer time refreshed from calculation', developerStep?.time_minutes === 5.5, JSON.stringify(developerStep));
    check('developer temperature refreshed', developerStep?.temperature_c === 24, JSON.stringify(developerStep));
    check('stored custom steps updated', JSON.parse(store.get(timer.customKey()))[0].time_minutes === 5.5);
}

console.log('Extend + trailing untimed steps');
{
    const timer = makeTimer();
    timer.setSteps([{ name: 'Developer', kind: 'developer', time_minutes: 1, temperature_c: 20 }], twoStepContext());
    timer.extend(30);
    check('extend works while idle', timer.remaining === 90, String(timer.remaining));
    timer.start();
    now += 90_000;
    timer.tick();
    check('timer completes', timer.state === 'done');
    timer.extend(30);
    check('extend ignored when done', timer.remaining === 0, String(timer.remaining));
}
{
    const timer = makeTimer();
    timer.setSteps([
        { name: 'Developer', kind: 'developer', time_minutes: 1, temperature_c: 20 },
        { name: 'Wash', kind: 'wash', time_minutes: null, temperature_c: null },
    ], twoStepContext());
    timer.setTransitionMode('manual');
    timer.start();
    now += 60_000;
    timer.tick();
    check('manual mode completes when no timed step follows', timer.state === 'done', timer.state);
}
{
    const timer = makeTimer();
    timer.setSteps([
        { name: 'Developer', kind: 'developer', time_minutes: 1, temperature_c: 20 },
        { name: 'Wash', kind: 'wash', time_minutes: null, temperature_c: null },
        { name: 'Blix', kind: 'blix', time_minutes: 1, temperature_c: 38 },
    ], twoStepContext());
    timer.setTransitionMode('auto');
    timer.start();
    now += 60_000;
    timer.tick();
    check('auto mode skips untimed step to next timed step', timer.state === 'running' && timer.currentIndex === 2, `${timer.state}/${timer.currentIndex}`);
    check('auto prompt lists skipped untimed step', timer.nextElement.textContent === 'Wash — done', timer.nextElement.textContent);
    timer.reset();
}

for (const mode of ['manual', 'buffer', 'auto']) {
    const timer = makeTimer();
    timer.setSteps([
        { name: 'First Developer', kind: 'developer', time_minutes: 1 },
        { name: 'Fill 7 times', kind: 'wash', time_minutes: null, confirm_before_next: true },
        { name: 'Color Developer', kind: 'developer', time_minutes: 4.5 },
    ], twoStepContext());
    timer.setTransitionMode(mode);
    timer.start();
    now += 60_000;
    timer.tick();
    check(`${mode}: count-only wash waits for confirmation`, timer.state === 'awaiting' && timer.stepNameElement.textContent === 'Fill 7 times' && timer.pendingIndex === 2);
    timer.start();
    check(`${mode}: starts color developer after wash`, timer.state === 'running' && timer.currentIndex === 2);
    timer.reset();
}

console.log('Editor locks and stepper keyboard access');
{
    const timer = makeTimer();
    timer.setSteps(twoSteps(), twoStepContext());
    timer.toggleEditor();
    const firstRow = timer.editorElement.children.find(el => el.className === 'timer-editor-list').children[0];
    check('editor editable while idle', firstRow.children[0].disabled === false);
    check('editor uses clock time', firstRow.children[1].value === '01:00');
    check('editor supports mm:ss and decimal minutes', parseStepTime('9:45') === 9.75 && parseStepTime('9,75') === 9.75);
    check('blank is untimed, invalid durations rejected', parseStepTime('') === null && ['2:60','0:00','-1','foo'].every(v => Number.isNaN(parseStepTime(v))));
    timer.start();
    const lockedRow = timer.editorElement.children.find(el => el.className === 'timer-editor-list').children[0];
    check('editor inputs locked while running', lockedRow.children[0].disabled === true && lockedRow.children[1].disabled === true);
    check('recipe and sequence locked during a run', element('recipe').disabled && element('toggle-full-kit').disabled);
    timer.pause();
    check('recipe stays locked while paused', element('recipe').disabled && element('toggle-full-kit').disabled);
    timer.reset();
    check('recipe unlocked after reset', !element('recipe').disabled && !element('toggle-full-kit').disabled);
    timer.toggleEditor();
    const chip = timer.stepperElement.children[0];
    check('stepper chip is keyboard focusable', chip.tabIndex === 0 && chip.role === 'button');
    let prevented = false;
    chip.dispatch('keydown', { key: 'Enter', preventDefault() { prevented = true; } });
    check('Enter selects step via keyboard', prevented === true && timer.currentIndex === 0);
    timer.renderStepper();
    const secondChip = timer.stepperElement.children[1];
    secondChip.dispatch('keydown', { key: ' ', preventDefault() {} });
    check('Space selects second step via keyboard', timer.currentIndex === 1 && timer.remaining === 60, `${timer.currentIndex}/${timer.remaining}`);
}

console.log('Saved sequences track the active schedule');
{
    const timer = makeTimer();
    const context = { ...twoStepContext(), fullKit: true };
    timer.setSteps(twoSteps(), context);
    timer.addStep('custom');
    timer.moveStep(2, -1);
    const changed = twoSteps();
    changed[1].time_minutes = 6;
    changed[1].temperature_c = 30;
    timer.setSteps(changed, context);
    check('unmodified secondary bath updates after custom insertion', timer.steps[2].time_minutes === 6 && timer.steps[2].temperature_c === 30);
    timer.steps[2].time_minutes = 7;
    timer.onCustomEdit(timer.steps[2], 'time_minutes');
    timer.setSteps(twoSteps(), context);
    check('explicit overrides stay put, unedited temperature follows recipe', timer.steps[2].time_minutes === 7 && timer.steps[2].temperature_c === 38);
    timer.setSteps([twoSteps()[0]], { ...context, fullKit: false });
    check('dev-only switch loads a separate sequence', timer.steps.length === 1);
    timer.setSteps(twoSteps(), context);
    check('return to full process restores edits', timer.steps[1].kind === 'custom' && timer.steps[2].time_minutes === 7);
}

console.log('Skip while awaiting advances past the pending step');
{
    const timer = makeTimer();
    timer.setSteps([
        { name: 'Developer', kind: 'developer', time_minutes: 1 },
        { name: 'Blix', kind: 'blix', time_minutes: 1 },
        { name: 'Rinse', kind: 'wash', time_minutes: 1 },
    ], twoStepContext());
    timer.start();
    now += 60_000;
    timer.tick();
    check('manual settles on awaiting before step 2', timer.state === 'awaiting' && timer.pendingIndex === 1);
    timer.skip();
    check('awaiting skip moves to the step after the pending one', timer.state === 'awaiting' && timer.currentIndex === 1 && timer.pendingIndex === 2, `${timer.state}/${timer.currentIndex}/${timer.pendingIndex}`);
    timer.start();
    check('start after awaiting skip runs step 3', timer.state === 'running' && timer.currentIndex === 2, `${timer.state}/${timer.currentIndex}`);
    timer.reset();
}
{
    const timer = makeTimer();
    timer.setSteps(twoSteps(), twoStepContext());
    timer.start();
    now += 60_000;
    timer.tick();
    check('awaiting before last step', timer.state === 'awaiting' && timer.pendingIndex === 1);
    timer.skip();
    check('awaiting skip on last step completes', timer.state === 'done', timer.state);
}
{
    const timer = makeTimer();
    timer.setSteps([
        { name: 'First Developer', kind: 'developer', time_minutes: 1 },
        { name: 'Fill 7 times', kind: 'wash', time_minutes: null, confirm_before_next: true },
        { name: 'Color Developer', kind: 'developer', time_minutes: 1 },
    ], twoStepContext());
    timer.setTransitionMode('auto');
    timer.start();
    now += 60_000;
    timer.tick();
    check('auto mode awaits a required confirmation', timer.state === 'awaiting' && timer.pendingIndex === 2);
    timer.skip();
    check('awaiting skip completes when no timed step follows', timer.state === 'done', timer.state);
}

console.log('Warning cues and buffer countdown');
{
    const timer = makeTimer();
    let started = 0;
    let stopped = 0;
    timer.startAgitationChime = () => { started++; };
    timer.stopAgitationChime = () => { stopped++; };
    timer.beep = () => true;
    timer.setSteps([{
        name: 'Developer', kind: 'developer', time_minutes: 3.5, temperature_c: 20,
        agitation: { initialSeconds: 30, intervalSeconds: 10, frequencyMinutes: 1 },
    }], twoStepContext());
    timer.start();
    started = 0;
    stopped = 0;
    now += 180_000;
    timer.tick();
    check('agitation cue starts at the 30-second warning tick', started === 1, String(started));
    check('warning beep does not stop the agitation cue', stopped === 0, String(stopped));
    timer.reset();
}
{
    const timer = makeTimer();
    const sounds = [];
    timer.playSound = type => sounds.push(type);
    timer.setSteps(twoSteps(), twoStepContext());
    timer.setTransitionMode('buffer');
    timer.bufferSeconds = 30;
    timer.start();
    now += 60_000;
    timer.tick();
    check('buffer countdown started', timer.state === 'buffering');
    sounds.length = 0;
    now += 20_000;
    timer.tick();
    check('no step warning beep during buffer countdown', !sounds.includes('warning'), sounds.join(','));
    timer.reset();
}

console.log('Extend and active step duration');
{
    const timer = makeTimer();
    timer.setSteps([{ name: 'Developer', kind: 'developer', time_minutes: 3 }], twoStepContext());
    timer.start();
    now += 60_000;
    timer.tick();
    timer.extend(30);
    timer.tick();
    const width = parseFloat(timer.progressBar.style.width);
    check('extend keeps elapsed cues/progress from rewinding', Math.abs(width - (60 / 210 * 100)) < 0.2, `${width}%`);
    timer.reset();
}
{
    const timer = makeTimer();
    const sounds = [];
    timer.playSound = type => sounds.push(type);
    timer.setSteps([{ name: 'Developer', kind: 'developer', time_minutes: 1 }], twoStepContext());
    timer.start();
    now += 40_000;
    timer.tick();
    sounds.length = 0;
    timer.extend(30);
    timer.tick();
    check('extending past 30s does not misfire immediately', timer.remaining === 50 && !sounds.includes('warning'), `${timer.remaining}/${sounds.join(',')}`);
    now += 20_000;
    timer.tick();
    check('crossing 30s again after extend warns once', timer.remaining === 30 && sounds.includes('warning'), `${timer.remaining}/${sounds.join(',')}`);
    timer.reset();
}
{
    const timer = makeTimer();
    timer.setSteps([{ name: 'Wash', kind: 'wash', time_minutes: null }], twoStepContext());
    timer.extend(30);
    check('extend is ignored on an untimed step', timer.remaining === 0, String(timer.remaining));
    check('extend button hidden on untimed step', timer.extendBtn.style.display === 'none', timer.extendBtn.style.display);
    timer.setSteps(twoSteps(), twoStepContext());
    timer.setTransitionMode('buffer');
    timer.bufferSeconds = 5;
    timer.start();
    now += 60_000;
    timer.tick();
    now += 2_000;
    timer.tick();
    const width = parseFloat(timer.progressBar.style.width);
    check('buffer progress uses the buffer duration', Math.abs(width - 40) < 0.5, `${width}%`);
    timer.reset();
}

console.log('Done-state display');
{
    const timer = makeTimer();
    timer.setSteps(twoSteps(), twoStepContext());
    timer.start();
    now += 60_000;
    timer.tick();
    timer.skip();
    check('done state text is shown', timer.state === 'done' && timer.nextElement.textContent === 'Process complete', timer.nextElement.textContent);
    check('done display uses success color', timer.displayElement.style.color === 'var(--success)', timer.displayElement.style.color);
    timer.updateDisplay();
    check('updateDisplay preserves done state text and color', timer.nextElement.textContent === 'Process complete' && timer.displayElement.style.color === 'var(--success)');
}

if (failures > 0) {
    console.error(`\n${failures} timer test(s) failed`);
    process.exit(1);
}
console.log('\nAll timer tests passed');
process.exit(0);
