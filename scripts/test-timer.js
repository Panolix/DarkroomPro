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
    'darkroom-toggle', 'darkroom-options', 'darkroom-focus', 'darkroom-chimes', 'darkroom-sleep',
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
const { DevelopmentTimer } = await import('../timer.js');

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

console.log('Editor locks and stepper keyboard access');
{
    const timer = makeTimer();
    timer.setSteps(twoSteps(), twoStepContext());
    timer.toggleEditor();
    const firstRow = timer.editorElement.children[0].children[0];
    check('editor editable while idle', firstRow.children[0].disabled === false);
    timer.start();
    const lockedRow = timer.editorElement.children[0].children[0];
    check('editor inputs locked while running', lockedRow.children[0].disabled === true && lockedRow.children[1].disabled === true);
    timer.reset();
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

if (failures > 0) {
    console.error(`\n${failures} timer test(s) failed`);
    process.exit(1);
}
console.log('\nAll timer tests passed');
process.exit(0);
