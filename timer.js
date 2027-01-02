function clockTime(seconds) {
    return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

// Continue accepting decimal minutes from the old editor as well as mm:ss.
export function parseStepTime(input) {
    const value = input.trim().replace(',', '.');
    if (!value) return null;
    const match = /^(\d+):([0-5]\d)$/.exec(value);
    const seconds = match ? Number(match[1]) * 60 + Number(match[2])
        : /^(?:\d+\.?\d*|\.\d+)$/.test(value) ? Math.round(Number(value) * 60) : NaN;
    return Number.isSafeInteger(seconds) && seconds > 0 ? seconds / 60 : NaN;
}

// Development Timer - multi-step process timer with Auto/Buffer/Manual transitions
class DevelopmentTimer {
    constructor() {
        this.steps = [];
        this.context = null;
        this.customized = false;
        this.presetSteps = [];
        this.currentIndex = 0;
        this.remaining = 0;
        this.activeStepDuration = 0;
        this.state = 'idle'; // idle | running | buffering | awaiting | done
        this.interval = null;
        this.deadline = null;
        this.autoPromptTimeout = null;
        this.pendingResume = false;
        this.pendingIndex = null;

        this.transitionMode = this.loadSetting('darkroompro.timer.mode', 'manual');
        this.bufferSeconds = this.clampBuffer(parseInt(this.loadSetting('darkroompro.timer.buffer', '5'), 10));

        this.darkroom = {
            enabled: false,
            focus: this.loadSetting('darkroompro.darkroom.focus', 'on') === 'on',
            chimes: this.loadSetting('darkroompro.darkroom.chimes', 'on') === 'on',
            sleep: this.loadSetting('darkroompro.darkroom.sleep', 'on') === 'on',
        };

        this.customAgitation = this.loadSetting('darkroompro.timer.customAgitation', 'off') === 'on';
        this.agitationInitial = this.clampAgitationInitial(parseInt(this.loadSetting('darkroompro.timer.agitationInitial', '30'), 10));
        this.agitationEvery = this.clampAgitationEvery(parseInt(this.loadSetting('darkroompro.timer.agitationEvery', '60'), 10));
        this.agitationDuration = this.clampAgitationDuration(parseInt(this.loadSetting('darkroompro.timer.agitationDuration', '10'), 10));
        try {
            localStorage.removeItem('darkroompro.darkroom');
        } catch (error) {
            console.warn('Unable to clear stored darkroom setting', error);
        }
        this.cues = [];
        this.activeCue = null;
        this.flashInterval = null;
        this.focusVisible = false;
        this.sleepBlocked = false;
        this.audioContext = null;
        this.soundTimers = new Set();
        this.agitationTimer = null;
        this.agitationSeq = 0;
        this.lastSoundAt = 0;

        this.initializeElements();
        this.bindEvents();
        this.applyModeUI();
        this.applyDarkroomUI();
        this.render();
    }

    initializeElements() {
        this.displayElement = document.getElementById('timer-display');
        this.startBtn = document.getElementById('start-timer');
        this.pauseBtn = document.getElementById('pause-timer');
        this.resetBtn = document.getElementById('reset-timer');
        this.skipBtn = document.getElementById('skip-timer');
        this.extendBtn = document.getElementById('extend-timer');
        this.progressBar = document.getElementById('progress-bar');
        this.stepLabelElement = document.getElementById('timer-step-label');
        this.stepNameElement = document.getElementById('timer-step-name');
        this.nextElement = document.getElementById('timer-next');
        this.stepperElement = document.getElementById('timer-stepper');
        this.segmentsElement = document.getElementById('timer-progress-segments');
        this.modeButtons = document.querySelectorAll('#timer-mode .mode-btn');
        this.bufferInput = document.getElementById('buffer-seconds');
        this.toggleCustomBtn = document.getElementById('toggle-custom');
        this.customBadge = document.getElementById('custom-badge');
        this.editorElement = document.getElementById('timer-editor');
        this.timerCardElement = document.querySelector('.timer-card');
        this.darkroomOptions = document.getElementById('darkroom-options');
        this.darkroomFocusBtn = document.getElementById('darkroom-focus');
        this.darkroomSleepBtn = document.getElementById('darkroom-sleep');
        this.focusOverlay = document.getElementById('focus-overlay');
        this.focusStepLabel = document.getElementById('focus-step-label');
        this.focusStepName = document.getElementById('focus-step-name');
        this.focusTime = document.getElementById('focus-time');
        this.focusNext = document.getElementById('focus-next');
        this.focusPauseBtn = document.getElementById('focus-pause');
        this.focusSkipBtn = document.getElementById('focus-skip');
        this.focusExitBtn = document.getElementById('focus-exit');
        this.agitationToggle = document.getElementById('agitation-toggle');
        this.agitationSummary = document.getElementById('agitation-summary');
        this.agitationChimeBtn = document.getElementById('agitation-chime');
        this.agitationOptions = document.getElementById('agitation-options');
        this.agitationInitialInput = document.getElementById('agitation-initial');
        this.agitationEveryInput = document.getElementById('agitation-every');
        this.agitationDurationInput = document.getElementById('agitation-duration');
        this.editorOpen = false;
    }

    bindEvents() {
        this.startBtn.addEventListener('click', () => this.start());
        this.pauseBtn.addEventListener('click', () => this.pause());
        this.resetBtn.addEventListener('click', () => this.reset());
        this.skipBtn.addEventListener('click', () => this.skip());
        this.extendBtn.addEventListener('click', () => this.extend(30));

        const modeButtons = Array.from(this.modeButtons);
        modeButtons.forEach((button, index) => {
            button.addEventListener('click', () => this.setTransitionMode(button.dataset.mode));
            button.addEventListener('keydown', (event) => {
                let targetIndex = -1;
                if (event.key === 'ArrowRight') targetIndex = (index + 1) % modeButtons.length;
                else if (event.key === 'ArrowLeft') targetIndex = (index - 1 + modeButtons.length) % modeButtons.length;
                else if (event.key === 'Home') targetIndex = 0;
                else if (event.key === 'End') targetIndex = modeButtons.length - 1;
                if (targetIndex < 0) return;
                event.preventDefault();
                const target = modeButtons[targetIndex];
                this.setTransitionMode(target.dataset.mode);
                target.focus?.();
            });
        });

        this.bufferInput.addEventListener('change', () => {
            this.bufferSeconds = this.clampBuffer(parseInt(this.bufferInput.value, 10));
            this.bufferInput.value = this.bufferSeconds;
            this.saveSetting('darkroompro.timer.buffer', String(this.bufferSeconds));
        });

        this.toggleCustomBtn.addEventListener('click', () => this.toggleEditor());

        document.getElementById('open-focus').addEventListener('click', () => this.showFocus());
        this.darkroomFocusBtn.addEventListener('click', () => this.toggleDarkroomOption('focus'));
        this.darkroomSleepBtn.addEventListener('click', () => this.toggleDarkroomOption('sleep'));

        this.agitationToggle.addEventListener('click', () => this.toggleCustomAgitation());
        this.agitationChimeBtn.addEventListener('click', () => this.toggleDarkroomOption('chimes'));
        this.agitationEveryInput.addEventListener('change', () => this.setAgitationEvery(this.agitationEveryInput.value));
        this.agitationDurationInput.addEventListener('change', () => this.setAgitationDuration(this.agitationDurationInput.value));
        this.agitationInitialInput.addEventListener('change', () => this.setAgitationInitial(this.agitationInitialInput.value));

        this.focusPauseBtn.addEventListener('click', () => this.focusPrimary());
        this.focusSkipBtn.addEventListener('click', () => this.skip());
        this.focusExitBtn.addEventListener('click', () => this.hideFocus());

        document.addEventListener('keydown', (event) => {
            if (event.metaKey || event.ctrlKey || event.altKey || document.querySelector('dialog[open]')) return;

            const target = event.target;
            const typing = target instanceof HTMLElement && (
                target.tagName === 'INPUT' ||
                target.tagName === 'TEXTAREA' ||
                target.tagName === 'SELECT' ||
                target.isContentEditable
            );

            if (event.key === 'Escape' && this.focusVisible) {
                this.hideFocus();
            } else if (!typing && (event.key === 'f' || event.key === 'F') && this.steps.length > 0) {
                if (this.focusVisible) {
                    this.hideFocus();
                } else {
                    this.showFocus();
                }
            }
        });

        // Leaving fullscreen externally (browser UI, macOS window controls,
        // Escape handled by the browser) must close the focus overlay too.
        document.addEventListener('fullscreenchange', () => {
            if (this.focusVisible && !document.fullscreenElement && !(window.rustBridge && window.rustBridge.isDesktop)) {
                this.hideFocus();
            }
        });
        window.addEventListener('darkroompro:fullscreenchange', (event) => {
            if (event.detail && event.detail.fullscreen === false && this.focusVisible) {
                this.hideFocus();
            }
        });
    }

    // --- Settings ---
    loadSetting(key, fallback) {
        try {
            return localStorage.getItem(key) || fallback;
        } catch (error) {
            return fallback;
        }
    }

    saveSetting(key, value) {
        try {
            localStorage.setItem(key, value);
        } catch (error) {
            console.warn('Unable to persist timer setting', error);
        }
    }

    clampBuffer(value) {
        if (!Number.isFinite(value)) return 5;
        return Math.min(60, Math.max(1, value));
    }

    setTransitionMode(mode) {
        if (!['auto', 'buffer', 'manual'].includes(mode)) return;
        this.transitionMode = mode;
        this.saveSetting('darkroompro.timer.mode', mode);
        this.applyModeUI();
    }

    applyModeUI() {
        this.modeButtons.forEach(button => {
            const active = button.dataset.mode === this.transitionMode;
            button.classList.toggle('active', active);
            button.setAttribute('aria-selected', String(active));
            button.tabIndex = active ? 0 : -1;
        });
        this.bufferInput.hidden = this.transitionMode !== 'buffer';
        if (this.transitionMode === 'buffer') {
            this.bufferInput.value = this.bufferSeconds;
        }
    }

    // --- Custom agitation ---
    clampAgitationInitial(value) {
        if (!Number.isFinite(value)) return 30;
        return Math.min(300, Math.max(0, Math.round(value)));
    }

    clampAgitationEvery(value) {
        if (!Number.isFinite(value)) return 60;
        return Math.min(600, Math.max(5, Math.round(value)));
    }

    clampAgitationDuration(value) {
        if (!Number.isFinite(value)) return 10;
        return Math.min(120, Math.max(1, Math.round(value)));
    }

    isAgitationLocked() {
        const idle = this.state === 'idle' || this.state === 'done';
        return !idle || !!this.pendingResume;
    }

    toggleCustomAgitation() {
        if (this.isAgitationLocked()) return;
        this.customAgitation = !this.customAgitation;
        this.saveSetting('darkroompro.timer.customAgitation', this.customAgitation ? 'on' : 'off');
        this.prepareCues();
        this.updateDisplay();
        this.updateAgitationUI();
    }

    setAgitationInitial(value) {
        if (this.isAgitationLocked()) {
            this.agitationInitialInput.value = this.agitationInitial;
            return;
        }
        this.agitationInitial = this.clampAgitationInitial(parseInt(value, 10));
        this.saveSetting('darkroompro.timer.agitationInitial', String(this.agitationInitial));
        this.prepareCues();
        this.updateDisplay();
        this.updateAgitationUI();
    }

    setAgitationEvery(value) {
        if (this.isAgitationLocked()) {
            this.agitationEveryInput.value = this.agitationEvery;
            return;
        }
        this.agitationEvery = this.clampAgitationEvery(parseInt(value, 10));
        if (this.agitationDuration > this.agitationEvery) {
            this.agitationDuration = this.agitationEvery;
            this.saveSetting('darkroompro.timer.agitationDuration', String(this.agitationDuration));
        }
        this.saveSetting('darkroompro.timer.agitationEvery', String(this.agitationEvery));
        this.prepareCues();
        this.updateDisplay();
        this.updateAgitationUI();
    }

    setAgitationDuration(value) {
        if (this.isAgitationLocked()) {
            this.agitationDurationInput.value = this.agitationDuration;
            return;
        }
        this.agitationDuration = this.clampAgitationDuration(parseInt(value, 10));
        if (this.agitationDuration > this.agitationEvery) {
            this.agitationDuration = this.agitationEvery;
        }
        this.saveSetting('darkroompro.timer.agitationDuration', String(this.agitationDuration));
        this.prepareCues();
        this.updateDisplay();
        this.updateAgitationUI();
    }

    updateAgitationUI() {
        if (!this.agitationToggle) return;

        const rotary = !!(this.context && this.context.rotary);
        const locked = this.isAgitationLocked() || rotary;
        const active = this.state === 'awaiting' ? this.pendingIndex : this.currentIndex;
        const agitation = this.state === 'buffering' || this.pendingResume === 'buffer' || this.state === 'done'
            ? null : this.effectiveAgitation(this.steps[active]);

        this.agitationToggle.classList.toggle('active', this.customAgitation);
        this.agitationToggle.hidden = rotary;
        this.agitationChimeBtn.hidden = rotary;
        this.agitationToggle.setAttribute('aria-pressed', String(this.customAgitation));
        this.agitationToggle.disabled = locked;
        this.agitationToggle.title = rotary
            ? 'Rotary processing uses continuous agitation, so there are no interval cues'
            : locked
                ? 'Stop or reset the timer to change the agitation schedule'
                : 'Set your own agitation interval and duration';

        if (this.agitationOptions) {
            this.agitationOptions.style.display = !rotary && this.customAgitation ? 'inline-flex' : 'none';
        }
        if (this.agitationEveryInput) {
            this.agitationEveryInput.disabled = locked;
            this.agitationEveryInput.value = this.agitationEvery;
        }
        if (this.agitationInitialInput) {
            this.agitationInitialInput.disabled = locked;
            this.agitationInitialInput.value = this.agitationInitial;
        }
        if (this.agitationDurationInput) {
            this.agitationDurationInput.disabled = locked;
            this.agitationDurationInput.value = this.agitationDuration;
        }
        if (this.agitationChimeBtn) {
            this.agitationChimeBtn.classList.toggle('active', this.darkroom.chimes);
            this.agitationChimeBtn.setAttribute('aria-pressed', String(this.darkroom.chimes));
            this.agitationChimeBtn.title = this.darkroom.chimes
                ? 'Agitation chime is on'
                : 'Agitation chime is off';
        }
        if (this.agitationSummary) {
            if (rotary) {
                this.agitationSummary.textContent = '';
            } else if (agitation) {
                const custom = this.customAgitation && this.steps[active]?.kind === 'developer';
                const prefix = custom ? 'Custom: ' : '';
                if (custom && this.agitationDuration >= this.agitationEvery) {
                    this.agitationSummary.textContent = 'Custom: continuous agitation (no gap between cues)';
                } else {
                    this.agitationSummary.textContent = `${prefix}${window.processSteps.describeAgitation(agitation)}`;
                }
            } else {
                this.agitationSummary.textContent = '';
            }
        }
    }

    // --- Darkroom mode ---
    toggleDarkroom() {
        this.darkroom.enabled = !this.darkroom.enabled;
        this.applyDarkroomUI();
        if (!this.darkroom.enabled) {
            // Turning the theme off should also leave the fullscreen display.
            this.hideFocus();
        }
        this.playSound(this.darkroom.enabled ? 'start' : 'reset');
    }

    toggleDarkroomOption(option) {
        this.darkroom[option] = !this.darkroom[option];
        this.saveSetting(`darkroompro.darkroom.${option}`, this.darkroom[option] ? 'on' : 'off');
        this.applyDarkroomUI();
        if (option === 'chimes') {
            if (!this.darkroom.chimes) {
                this.stopAgitationChime();
            } else if (this.activeCue && this.state === 'running') {
                this.startAgitationChime(this.activeCue.durationSeconds);
            }
        }
    }

    applyDarkroomUI() {
        document.body.classList.toggle('darkroom', this.darkroom.enabled);
        const headerBtn = document.getElementById('header-darkroom-btn');
        for (const [button, enabled] of [[headerBtn, this.darkroom.enabled], [this.darkroomFocusBtn, this.darkroom.focus], [this.darkroomSleepBtn, this.darkroom.sleep]]) {
            button.classList.toggle('active', enabled);
            button.setAttribute('aria-pressed', String(enabled));
        }
        if (this.darkroomOptions) this.darkroomOptions.hidden = !this.darkroom.enabled;
        this.updateAgitationUI();
        this.updateSleepBlock();
    }

    updateSleepBlock() {
        const active = this.state === 'running' || this.state === 'buffering' || this.state === 'awaiting' || !!this.pendingResume;
        const shouldBlock = this.darkroom.enabled && this.darkroom.sleep && active;
        if (shouldBlock === this.sleepBlocked) return;
        this.sleepBlocked = shouldBlock;
        if (window.rustBridge && window.rustBridge.setSleepBlock) {
            window.rustBridge.setSleepBlock(shouldBlock);
        }
    }

    // --- Focus display ---
    showFocus() {
        this.focusVisible = true;
        document.body.classList.add('focus-open');
        if (this.focusOverlay) this.focusOverlay.style.display = 'flex';
        if (window.rustBridge && window.rustBridge.setFullscreen) {
            window.rustBridge.setFullscreen(true);
        }
        this.updateFocusOverlay();
    }

    hideFocus() {
        this.focusVisible = false;
        document.body.classList.remove('focus-open');
        if (this.focusOverlay) this.focusOverlay.style.display = 'none';
        if (window.rustBridge && window.rustBridge.setFullscreen) {
            window.rustBridge.setFullscreen(false);
        }
    }

    updateFocusOverlay() {
        if (!this.focusOverlay || !this.focusVisible) return;
        this.focusStepLabel.textContent = this.stepLabelElement ? this.stepLabelElement.textContent : '';
        this.focusStepName.textContent = this.stepNameElement.textContent;
        this.focusTime.textContent = this.displayElement ? this.displayElement.textContent : '00:00';
        this.focusNext.textContent = this.nextElement ? this.nextElement.textContent : '';

        if (this.state === 'running' || this.state === 'buffering') {
            this.focusPauseBtn.textContent = 'Pause';
        } else if (this.state === 'awaiting') {
            this.focusPauseBtn.textContent = 'Start Next Step';
        } else if (this.pendingResume) {
            this.focusPauseBtn.textContent = 'Resume';
        } else {
            this.focusPauseBtn.textContent = 'Start';
        }
    }

    focusPrimary() {
        if ((this.state === 'idle' && !this.pendingResume && this.steps.length > 0) || this.state === 'awaiting') {
            this.start();
        } else if (this.state === 'done') {
            const wasFocus = this.focusVisible;
            this.reset();
            if (this.steps.length > 0) this.start();
            if (wasFocus && !this.focusVisible) this.showFocus();
        } else {
            this.pause();
        }
    }

    // --- Agitation cues ---
    effectiveAgitation(step) {
        if (!step) return null;
        if (this.context && this.context.rotary) return null;
        if (step.kind !== 'developer') return step.agitation || null;
        if (this.customAgitation) {
            return {
                initialSeconds: this.agitationInitial,
                intervalSeconds: this.agitationDuration,
                frequencyMinutes: this.agitationEvery / 60
            };
        }
        // A second colour developer must not inherit first-developer cues.
        const primary = this.presetSteps.find(item => item.kind === 'developer');
        return step.agitation || (primary && step.presetIndex === primary.presetIndex && this.context?.presetAgitation) || null;
    }

    clearAgitationVisuals() {
        this.activeCue = null;
        this.stopAgitationChime();
        if (this.timerCardElement) {
            this.timerCardElement.classList.remove('agitating');
        }
    }

    prepareCues(durationSeconds = null) {
        this.clearAgitationVisuals();
        const step = this.steps[this.currentIndex];
        const agitation = this.effectiveAgitation(step);
        if (!(window.processSteps && step && agitation && step.time_minutes != null)) {
            this.cues = [];
            return;
        }
        const cueStep = durationSeconds != null
            ? { ...step, time_minutes: durationSeconds / 60 }
            : step;
        this.cues = window.processSteps.buildAgitationCues({ ...cueStep, agitation });
    }

    updateCueState() {
        if (this.state !== 'running' || this.cues.length === 0) {
            this.clearAgitationVisuals();
            return;
        }

        const duration = this.currentStepDuration();
        const elapsed = Math.max(0, duration - this.remaining);
        const previousCue = this.activeCue;
        const nextCue = this.cues.find(cue => elapsed >= cue.startSeconds && elapsed < cue.startSeconds + cue.durationSeconds) || null;

        if (nextCue && (!previousCue || nextCue.startSeconds !== previousCue.startSeconds)) {
            const contiguous = previousCue &&
                nextCue.startSeconds === previousCue.startSeconds + previousCue.durationSeconds;
            if (this.darkroom.chimes) {
                if (previousCue && !contiguous) {
                    this.playSound('agitationEnd');
                }
                this.startAgitationChime(nextCue.durationSeconds);
            }
        } else if (!nextCue && previousCue) {
            this.stopAgitationChime();
            if (this.darkroom.chimes) {
                this.playSound('agitationEnd');
            }
        }

        this.activeCue = nextCue;
        if (this.timerCardElement) {
            this.timerCardElement.classList.toggle('agitating', !!this.activeCue);
        }
    }

    // --- Steps ---
    setSteps(steps, context) {
        if (this.persistTimeout) {
            clearTimeout(this.persistTimeout);
            this.persistTimeout = null;
            this.persistCustom();
        }
        this.presetSteps = (steps || []).map((step, presetIndex) => ({ ...step, presetIndex }));
        this.context = context || null;
        this.customized = false;

        const stored = this.context ? this.loadSetting(this.customKey(), null) : null;
        if (stored) {
            try {
                const parsed = JSON.parse(stored);
                if (Array.isArray(parsed) && parsed.length > 0) {
                    this.steps = this.mergePresetSteps(parsed);
                    this.customized = true;
                    if (JSON.stringify(this.steps) !== stored) {
                        this.persistCustom();
                    }
                }
            } catch (error) {
                console.warn('Ignoring invalid stored custom steps', error);
            }
        }
        if (!this.customized) {
            this.steps = this.presetSteps.map(step => ({ ...step }));
        }

        this.stopTicking();
        this.stopFlash();
        this.clearAutoPrompt();
        this.pendingResume = false;
        this.pendingIndex = null;
        this.state = 'idle';
        this.currentIndex = 0;
        this.remaining = this.stepDuration(0);
        this.activeStepDuration = this.remaining;
        this.prepareCues();
        this.render();
    }

    // Recompute every unedited bath, even after reordering or adding custom steps.
    // Old layouts have no edit history: preserve them and refresh their first developer.
    mergePresetSteps(steps) {
        const primary = this.presetSteps.find(step => step.kind === 'developer');
        const linked = primary && steps.some(step => step.presetIndex === primary.presetIndex && step.kind === 'developer');
        const firstDev = !linked && steps.find(step => step.presetIndex === undefined && step.kind === 'developer' && step.time_minutes != null);
        return steps.map(step => {
            if (step === firstDev && primary) return { ...primary, name: step.name, edits: ['name'] };
            if (step.presetIndex === undefined) return { ...step, presetIndex: null, legacy: true };
            const fresh = this.presetSteps[step.presetIndex];
            if (!fresh || fresh.kind !== step.kind) return { ...step };
            const merged = { ...fresh, edits: step.edits || [] };
            for (const key of merged.edits) {
                if (key === 'name' || fresh !== primary) merged[key] = step[key];
            }
            return merged;
        });
    }

    setDuration(seconds) {
        this.setSteps([{ name: 'Developer', kind: 'developer', time_minutes: seconds / 60, temperature_c: null }], null);
    }

    getSteps() {
        return this.steps.map(step => {
            const { presetIndex, edits, legacy, ...copy } = step;
            const agitation = this.effectiveAgitation(step);
            if (agitation) {
                copy.agitation = { ...agitation };
            } else {
                delete copy.agitation;
            }
            return copy;
        });
    }

    customKey() {
        if (!this.context) return 'darkroompro.timer.custom';
        const { filmKey, developerKey, fullKit, rotary } = this.context;
        const methodSpecific = ['kodak_e6_kit', 'unicolor_c41_kit', 'unicolor_e6_kit', 'kodak_flexicolor_c41'].includes(developerKey);
        const suffix = fullKit === false ? '.dev-only' : rotary && methodSpecific ? '.rotary' : '';
        return `darkroompro.timer.custom.${filmKey}.${developerKey}${suffix}`;
    }

    persistCustom() {
        if (!this.context) return;
        this.saveSetting(this.customKey(), JSON.stringify(this.steps));
    }

    stepDuration(index) {
        const step = this.steps[index];
        if (!step || step.time_minutes == null) return 0;
        return Math.round(step.time_minutes * 60);
    }

    // --- Controls ---
    start() {
        if (this.editorElement.querySelector?.('[aria-invalid="true"]')) {
            this.editorElement.querySelector('[aria-invalid="true"]').focus();
            return;
        }
        if (this.steps.length === 0) {
            if (this.nextElement) this.nextElement.textContent = 'Calculate a development time first';
            return;
        }

        if (this.state === 'awaiting') {
            this.advanceToNextTimed();
            return;
        }

        if (this.state === 'idle' || this.state === 'done') {
            if (this.state === 'done') this.reset();
            if (!this.pendingResume && this.darkroom.enabled && this.darkroom.focus) this.showFocus();
            this.beginStep();
        } else if (this.state === 'running' || this.state === 'buffering') {
            return;
        }
    }

    pause() {
        if (this.state === 'running') {
            this.remaining = Math.max(0, Math.ceil((this.deadline - Date.now()) / 1000));
            this.stopTicking();
            this.state = 'idle';
            this.pendingResume = true;
            this.updateButtons();
            this.updateDisplay();
            this.playSound('pause');
        } else if (this.state === 'buffering') {
            this.remaining = Math.max(0, Math.ceil((this.deadline - Date.now()) / 1000));
            this.stopTicking();
            this.state = 'idle';
            this.pendingResume = 'buffer';
            this.updateButtons();
            this.updateDisplay();
            this.playSound('pause');
        } else if (this.pendingResume) {
            if (this.pendingResume === 'buffer') {
                this.startBufferCountdown(true);
            } else {
                this.resumeStep();
            }
            this.pendingResume = false;
        }
    }

    reset() {
        this.stopTicking();
        this.stopFlash();
        this.clearAutoPrompt();
        this.state = 'idle';
        this.currentIndex = 0;
        this.pendingResume = false;
        this.pendingIndex = null;
        this.remaining = this.stepDuration(0);
        this.activeStepDuration = this.remaining;
        this.prepareCues();
        this.hideFocus();
        this.render();
        this.playSound('reset');
    }

    skip() {
        if (this.steps.length === 0 || this.state === 'done') return;

        if (this.state === 'awaiting') {
            if (this.pendingIndex == null || this.pendingIndex >= this.steps.length) {
                this.complete();
                return;
            }
            this.stopTicking();
            this.clearAutoPrompt();
            this.currentIndex = this.pendingIndex;
            this.pendingIndex = null;
            this.remaining = this.stepDuration(this.currentIndex);
            this.activeStepDuration = this.remaining;
            this.onStepComplete({ skipped: true });
            return;
        }

        if (this.state === 'idle') {
            if (this.currentIndex < this.steps.length - 1) {
                this.currentIndex++;
                this.remaining = this.stepDuration(this.currentIndex);
                this.activeStepDuration = this.remaining;
                this.pendingResume = false;
                this.prepareCues();
                this.playSound('step');
                this.render();
            } else {
                this.complete();
            }
            return;
        }

        this.stopTicking();
        this.clearAutoPrompt();
        this.onStepComplete({ skipped: true });
    }

    extend(seconds) {
        const isBuffering = this.state === 'buffering' || (this.state === 'idle' && this.pendingResume === 'buffer');
        const activeStep = this.steps[this.currentIndex];
        if (!isBuffering && (!activeStep || activeStep.time_minutes == null)) return;

        if (this.state === 'running' || this.state === 'buffering') {
            this.deadline += seconds * 1000;
            this.remaining = Math.max(0, Math.ceil((this.deadline - Date.now()) / 1000));
            this.activeStepDuration += seconds;
        } else if (this.state === 'idle' && this.steps.length > 0) {
            this.remaining += seconds;
            this.activeStepDuration += seconds;
            if (!this.pendingResume) {
                // Extension before Start stretches the cue timeline too.
                this.prepareCues(this.activeStepDuration);
            }
        } else {
            return;
        }
        this.updateDisplay();
        this.updateProgress();
    }

    beginStep(resume = false, silent = false) {
        this.pendingResume = false;
        this.stopFlash();
        this.state = 'running';
        if (!resume) this.prepareCues(this.activeStepDuration > 0 ? this.activeStepDuration : null);
        if (!(this.remaining > 0)) {
            this.remaining = this.stepDuration(this.currentIndex);
            this.activeStepDuration = this.remaining;
        }
        if (!(this.activeStepDuration > 0)) this.activeStepDuration = this.remaining;
        this.deadline = Date.now() + this.remaining * 1000;
        this.startTicking();
        this.updateButtons();
        if (!silent) this.playSound('start');
        this.render();
    }

    resumeStep() {
        this.beginStep(true);
    }

    startTicking() {
        this.stopTicking();
        this.interval = setInterval(() => this.tick(), 250);
    }

    stopTicking() {
        if (this.interval) {
            clearInterval(this.interval);
            this.interval = null;
        }
        this.clearAgitationVisuals();
    }

    tick() {
        const now = Date.now();
        const previous = this.remaining;
        this.remaining = Math.max(0, Math.ceil((this.deadline - now) / 1000));

        this.updateCueState();
        this.updateDisplay();
        this.updateProgress();

        if (this.state === 'running' && previous > this.remaining) {
            const crossedWarning = (previous > 30 && this.remaining <= 30)
                || (previous > 10 && this.remaining <= 10)
                || (previous > 5 && this.remaining <= 5 && this.currentStepDuration() <= 45);
            if (crossedWarning) {
                this.playSound('warning');
            }
        }

        if (now >= this.deadline) {
            this.onStepComplete({});
        }
    }

    currentStepDuration() {
        return this.activeStepDuration > 0 ? this.activeStepDuration : this.stepDuration(this.currentIndex);
    }

    onStepComplete({ skipped }) {
        this.stopTicking();

        // The buffer countdown finished (or was skipped): start the step that
        // was waiting behind the buffer.
        if (this.state === 'buffering') {
            const nextIndex = this.pendingIndex;
            if (nextIndex == null || nextIndex >= this.steps.length) {
                this.complete();
                return;
            }
            this.currentIndex = nextIndex;
            this.remaining = this.stepDuration(this.currentIndex);
            this.activeStepDuration = this.remaining;
            this.beginStep();
            return;
        }

        const wasLast = this.currentIndex >= this.steps.length - 1;
        if (wasLast) {
            this.complete();
            return;
        }

        if (this.requiredPrompts().length) {
            this.playSound('step');
            this.waitForManual();
        } else if (skipped && this.transitionMode !== 'manual') {
            this.autoAdvance(false);
        } else if (this.transitionMode === 'auto') {
            this.playSound('step');
            this.autoAdvance(true);
        } else if (this.transitionMode === 'buffer') {
            this.playSound('step');
            this.startBufferCountdown();
        } else {
            this.playSound('step');
            this.waitForManual();
        }
    }

    autoAdvance(skipStartSound = false) {
        const nextIndex = this.nextTimedIndex(this.currentIndex + 1);
        if (nextIndex === -1) {
            this.currentIndex = this.steps.length - 1;
            this.complete();
            return;
        }

        const untimedSkipped = [];
        for (let i = this.currentIndex + 1; i < nextIndex; i++) {
            untimedSkipped.push(this.steps[i].name);
        }

        this.currentIndex = nextIndex;
        this.remaining = this.stepDuration(this.currentIndex);
        this.activeStepDuration = this.remaining;
        this.beginStep(false, skipStartSound);

        if (untimedSkipped.length > 0) {
            this.showAutoPrompt(untimedSkipped.join(' → '));
        }
    }

    startBufferCountdown(resume) {
        let nextIndex = this.currentIndex + 1;
        const labels = [];
        while (nextIndex < this.steps.length && this.steps[nextIndex].time_minutes == null) {
            labels.push(this.steps[nextIndex].name);
            nextIndex++;
        }

        if (nextIndex >= this.steps.length) {
            this.currentIndex = this.steps.length - 1;
            this.complete();
            return;
        }

        this.pendingIndex = nextIndex;
        this.bufferLabels = labels.length > 0 ? labels.join(' → ') : this.steps[nextIndex].name;
        this.state = 'buffering';
        if (!resume || !this.remaining) {
            this.remaining = this.bufferSeconds;
            this.activeStepDuration = this.bufferSeconds;
        } else if (!(this.activeStepDuration > 0)) {
            this.activeStepDuration = this.bufferSeconds;
        }
        this.deadline = Date.now() + this.remaining * 1000;
        this.startTicking();
        this.updateButtons();
        this.render();
    }

    requiredPrompts() {
        const names = [];
        for (let i = this.currentIndex + 1; i < this.steps.length && this.steps[i].time_minutes == null; i++) {
            if (this.steps[i].confirm_before_next) names.push(this.steps[i].name);
        }
        return names;
    }

    waitForManual() {
        let nextIndex = this.currentIndex + 1;
        while (nextIndex < this.steps.length && this.steps[nextIndex].time_minutes == null) {
            nextIndex++;
        }
        if (nextIndex >= this.steps.length) {
            this.complete();
            return;
        }

        this.state = 'awaiting';
        this.remaining = 0;
        this.activeStepDuration = 0;
        this.pendingIndex = nextIndex;
        this.render();
        this.updateButtons();
    }

    advanceToNextTimed() {
        if (this.pendingIndex == null || this.pendingIndex >= this.steps.length) {
            this.complete();
            return;
        }
        this.currentIndex = this.pendingIndex;
        this.remaining = this.stepDuration(this.currentIndex);
        this.activeStepDuration = this.remaining;
        this.beginStep();
    }

    nextTimedIndex(from) {
        for (let i = from; i < this.steps.length; i++) {
            if (this.steps[i].time_minutes != null) return i;
        }
        return -1;
    }

    complete() {
        this.stopTicking();
        this.state = 'done';
        this.remaining = 0;
        this.updateButtons();
        this.updateDisplay();
        this.render();
        this.playSound('complete');
        this.flashTimer();

        if (this.nextElement) this.nextElement.textContent = 'Process complete';
        if (this.focusNext) this.focusNext.textContent = 'Process complete';
    }

    // --- Rendering ---
    render() {
        this.renderStepper();
        this.renderSegments();
        this.updateDisplay();
        this.updateProgress();
        this.updateButtons();
        this.updateCustomUI();
    }

    renderStepper() {
        if (!this.stepperElement) return;
        const total = this.steps.reduce((sum, step, i) => sum + this.stepDuration(i), 0);
        document.getElementById('sequence-total').textContent = `${clockTime(total)} timed`;
        // A single step needs no stepper - the step name is already shown above.
        this.stepperElement.style.display = this.steps.length > 1 ? 'flex' : 'none';
        this.stepperElement.innerHTML = '';

        this.steps.forEach((step, index) => {
            const chip = document.createElement('div');
            chip.className = 'timer-step-chip';
            if (index < this.currentIndex || this.state === 'done') chip.classList.add('done');
            if (index === this.currentIndex && this.state !== 'done') chip.classList.add('active');
            if (step.time_minutes == null) chip.classList.add('untimed');
            const duration = step.time_minutes == null ? 'Untimed' : clockTime(this.stepDuration(index));
            const temp = step.temperature_c == null ? '' : `${step.temperature_c}°C`;
            for (const value of [String(index + 1).padStart(2, '0'), step.name, temp, duration]) {
                const part = document.createElement('span');
                part.textContent = value;
                chip.appendChild(part);
            }
            chip.title = [step.name, duration, temp, step.note].filter(Boolean).join(' · ');
            if (!this.isAgitationLocked()) {
                const selectStep = () => {
                    this.stopTicking();
                    this.state = 'idle';
                    this.pendingResume = false;
                    this.pendingIndex = null;
                    this.currentIndex = index;
                    this.remaining = this.stepDuration(index);
                    this.activeStepDuration = this.remaining;
                    this.prepareCues();
                    this.render();
                    this.stepperElement.children[index]?.focus?.();
                };
                chip.setAttribute('role', 'button');
                chip.tabIndex = 0;
                chip.addEventListener('click', selectStep);
                chip.addEventListener('keydown', (event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        selectStep();
                    }
                });
            }
            this.stepperElement.appendChild(chip);
        });
    }

    renderSegments() {
        if (!this.segmentsElement) return;
        // With one step the main progress bar already covers it.
        this.segmentsElement.style.display = this.steps.length > 1 ? 'flex' : 'none';
        this.segmentsElement.innerHTML = '';
        this.steps.forEach((step, index) => {
            const segment = document.createElement('div');
            segment.className = 'timer-segment';
            if (index < this.currentIndex) segment.classList.add('done');
            if (index === this.currentIndex) segment.classList.add('active');
            const fill = document.createElement('div');
            fill.className = 'timer-segment-fill';
            segment.appendChild(fill);
            this.segmentsElement.appendChild(segment);
        });
        this.updateSegmentProgress();
    }

    updateSegmentProgress() {
        if (!this.segmentsElement) return;
        const segments = this.segmentsElement.children;
        for (let i = 0; i < segments.length; i++) {
            const fill = segments[i].firstChild;
            if (!fill) continue;
            if (i < this.currentIndex) {
                fill.style.width = '100%';
            } else if (i === this.currentIndex && this.state !== 'done' && this.currentStepDuration() > 0) {
                const progress = Math.max(0, (this.currentStepDuration() - this.remaining) / this.currentStepDuration() * 100);
                fill.style.width = `${Math.min(100, progress)}%`;
            } else {
                fill.style.width = '0%';
            }
        }
    }

    updateDisplay() {
        const wholeSeconds = Math.max(0, Math.round(this.remaining));
        const minutes = Math.floor(wholeSeconds / 60);
        const seconds = wholeSeconds % 60;

        if (this.steps.length === 0) {
            this.displayElement.textContent = '00:00';
            if (this.stepLabelElement) this.stepLabelElement.textContent = 'No process loaded';
            if (this.stepNameElement) this.stepNameElement.textContent = '';
            if (this.nextElement) this.nextElement.textContent = '';
            this.updateFocusOverlay();
            return;
        }

        const step = this.steps[this.currentIndex];
        const isUntimed = step && step.time_minutes == null;

        if (this.state === 'done') {
            this.displayElement.textContent = '00:00';
            this.displayElement.style.color = 'var(--success)';
            if (this.stepNameElement) this.stepNameElement.textContent = step ? step.name : '';
            if (this.nextElement) this.nextElement.textContent = 'Process complete';
            if (this.stepLabelElement) {
                const temp = step?.temperature_c;
                this.stepLabelElement.textContent = `Step ${this.currentIndex + 1} of ${this.steps.length}${temp != null ? ` · ${temp}°C` : ''}`;
            }
            this.updateFocusOverlay();
            return;
        }

        if (this.state === 'buffering' || this.pendingResume === 'buffer') {
            this.displayElement.textContent = clockTime(wholeSeconds);
            if (this.stepNameElement) this.stepNameElement.textContent = 'Buffer';
            if (this.nextElement) this.nextElement.textContent = `Next: ${this.bufferLabels} — pour in ${wholeSeconds}…`;
        } else if (this.state === 'awaiting') {
            this.displayElement.textContent = '00:00';
            const nextStep = this.steps[this.pendingIndex];
            const prompt = this.requiredPrompts().join(' → ');
            if (this.stepNameElement) this.stepNameElement.textContent = prompt || nextStep?.name || '';
            if (this.nextElement) this.nextElement.textContent = prompt ? `Then press Start for ${nextStep.name}` : 'Ready — press Start';
        } else {
            this.displayElement.textContent = isUntimed
                ? '--:--'
                : `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
            if (this.stepNameElement) this.stepNameElement.textContent = step ? step.name : '';
            if (this.nextElement) {
                const next = this.steps[this.currentIndex + 1];
                this.nextElement.textContent = next ? `Next: ${next.name}` : '';
            }
        }

        if (this.stepLabelElement) {
            const index = this.state === 'awaiting' ? this.pendingIndex : this.currentIndex;
            const temp = this.steps[index]?.temperature_c;
            this.stepLabelElement.textContent = `Step ${index + 1} of ${this.steps.length}${temp != null ? ` · ${temp}°C` : ''}`;
        }

        if (this.activeCue) {
            const duration = this.currentStepDuration();
            const elapsed = Math.max(0, duration - this.remaining);
            const left = Math.max(1, Math.ceil(this.activeCue.startSeconds + this.activeCue.durationSeconds - elapsed));
            const agitation = this.effectiveAgitation(step);
            const singleInversion = !this.activeCue.initial && agitation?.repeatInversions === 1 && !agitation.intervalSeconds;
            if (this.nextElement) this.nextElement.textContent = singleInversion ? 'Invert once now' : `Agitate now — ${left}s`;
        }

        if (this.state === 'buffering') {
            this.displayElement.style.color = 'var(--film-amber)';
        } else if (wholeSeconds <= 0 && this.state !== 'idle') {
            this.displayElement.style.color = 'var(--error)';
        } else if (wholeSeconds <= 30) {
            this.displayElement.style.color = 'var(--warning)';
        } else {
            this.displayElement.style.color = 'var(--text-color)';
        }

        this.updateFocusOverlay();
    }

    updateProgress() {
        if (!this.progressBar) return;
        const duration = this.currentStepDuration();
        if (duration === 0 || this.state === 'awaiting') {
            this.progressBar.style.width = '0%';
        } else {
            const progress = Math.max(0, (duration - this.remaining) / duration * 100);
            this.progressBar.style.width = `${Math.min(100, progress)}%`;
        }
        this.updateSegmentProgress();
    }

    updateButtons() {
        const hasSteps = this.steps.length > 0;
        const running = this.state === 'running' || this.state === 'buffering';
        const locked = this.isAgitationLocked();
        document.getElementById('recipe').disabled = locked;
        document.getElementById('toggle-full-kit').disabled = locked;
        if (hasSteps) document.getElementById('recipe-status').textContent = locked ? 'Reset timer to edit' : '';

        if (running) {
            this.startBtn.style.display = 'none';
            this.pauseBtn.style.display = 'inline-flex';
            this.pauseBtn.textContent = 'Pause';
        } else if (this.state === 'awaiting') {
            this.startBtn.style.display = 'inline-flex';
            this.startBtn.textContent = 'Start Next Step';
            this.pauseBtn.style.display = 'none';
        } else if (this.pendingResume) {
            this.startBtn.style.display = 'none';
            this.pauseBtn.style.display = 'inline-flex';
            this.pauseBtn.textContent = 'Resume';
        } else if (this.state === 'done') {
            this.startBtn.style.display = 'none';
            this.pauseBtn.style.display = 'none';
        } else {
            this.startBtn.style.display = 'inline-flex';
            this.startBtn.textContent = 'Start';
            this.pauseBtn.style.display = 'none';
        }

        this.skipBtn.style.display = hasSteps && this.state !== 'done' ? 'inline-flex' : 'none';
        const activeIndex = this.state === 'awaiting' ? this.pendingIndex : this.currentIndex;
        const activeStep = activeIndex != null ? this.steps[activeIndex] : null;
        const canExtend = hasSteps && this.state !== 'done' && this.state !== 'awaiting'
            && (this.state === 'buffering' || (activeStep && activeStep.time_minutes != null));
        this.extendBtn.style.display = canExtend ? 'inline-flex' : 'none';

        this.updateAgitationUI();
        this.updateSleepBlock();
        this.updateFocusOverlay();
        if (this.editorOpen) this.renderEditor();
    }

    showAutoPrompt(label) {
        if (!this.nextElement) return;
        this.clearAutoPrompt();
        this.nextElement.textContent = `${label} — done`;
        this.autoPromptTimeout = setTimeout(() => {
            this.autoPromptTimeout = null;
            this.updateDisplay();
        }, 4000);
    }

    clearAutoPrompt() {
        if (this.autoPromptTimeout) {
            clearTimeout(this.autoPromptTimeout);
            this.autoPromptTimeout = null;
        }
    }

    flashTimer() {
        this.stopFlash();
        if (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
            && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            return;
        }
        let flashes = 0;
        this.flashInterval = setInterval(() => {
            this.displayElement.style.opacity = this.displayElement.style.opacity === '0.3' ? '1' : '0.3';
            flashes++;

            if (flashes >= 6) {
                this.stopFlash();
            }
        }, 200);
    }

    stopFlash() {
        if (this.flashInterval) {
            clearInterval(this.flashInterval);
            this.flashInterval = null;
        }
        if (this.displayElement) {
            this.displayElement.style.opacity = '1';
        }
    }

    // --- Custom editor ---
    toggleEditor() {
        const invalid = this.editorElement.querySelector?.('[aria-invalid="true"]');
        if (this.editorOpen && invalid) { invalid.focus(); return; }
        this.editorOpen = !this.editorOpen;
        this.editorElement.style.display = this.editorOpen ? 'block' : 'none';
        this.stepperElement.hidden = this.editorOpen;
        this.toggleCustomBtn.textContent = this.editorOpen ? 'Done' : 'Edit steps';
        this.toggleCustomBtn.classList.toggle('active', this.editorOpen);
        this.toggleCustomBtn.setAttribute('aria-expanded', String(this.editorOpen));
        if (this.editorOpen) this.renderEditor();
    }

    updateCustomUI() {
        if (this.customBadge) {
            const legacy = this.steps.some(step => step.legacy);
            this.customBadge.textContent = legacy ? 'Review saved times' : 'Custom';
            this.customBadge.title = legacy ? 'Older saved steps keep their original times. Check each bath or restore the preset.' : 'Custom sequence';
            this.customBadge.style.display = this.customized ? 'inline-flex' : 'none';
        }
        if (this.editorOpen) this.renderEditor();
    }

    renderEditor() {
        if (!this.editorElement) return;
        this.editorElement.innerHTML = '';
        const editable = (this.state === 'idle' || this.state === 'done') && !this.pendingResume;

        const list = document.createElement('div');
        list.className = 'timer-editor-list';

        this.steps.forEach((step, index) => {
            const row = document.createElement('div');
            row.className = 'timer-editor-row';

            const name = document.createElement('input');
            name.type = 'text';
            name.className = 'editor-name';
            name.setAttribute('aria-label', `Step ${index + 1} name`);
            name.value = step.name;
            name.disabled = !editable;
            name.addEventListener('input', () => { step.name = name.value; this.onCustomEdit(step, 'name'); });

            const time = document.createElement('input');
            time.type = 'text';
            time.className = 'editor-time';
            time.setAttribute('aria-label', `Step ${index + 1} duration in minutes and seconds`);
            time.placeholder = 'mm:ss';
            time.title = 'Enter mm:ss or decimal minutes. Blank steps are skipped. Recalculating refreshes the main developer.';
            time.value = step.time_minutes != null ? clockTime(this.stepDuration(index)) : '';
            time.disabled = !editable;
            time.addEventListener('input', () => {
                const value = parseStepTime(time.value);
                const invalid = Number.isNaN(value);
                time.setAttribute('aria-invalid', String(invalid));
                time.setCustomValidity(invalid ? 'Use mm:ss, decimal minutes or leave blank.' : '');
                if (invalid) return;
                step.time_minutes = value;
                this.onCustomEdit(step, 'time_minutes');
            });
            time.addEventListener('change', () => {
                if (time.reportValidity() && step.time_minutes !== null) time.value = clockTime(this.stepDuration(index));
            });

            const temp = document.createElement('input');
            temp.type = 'number';
            temp.className = 'editor-temp';
            temp.setAttribute('aria-label', `Step ${index + 1} temperature in °C`);
            temp.step = '0.1';
            temp.placeholder = '°C';
            temp.value = step.temperature_c != null ? step.temperature_c : '';
            temp.disabled = !editable;
            temp.addEventListener('input', () => {
                const parsed = temp.value === '' ? null : parseFloat(temp.value);
                const invalid = parsed != null && !Number.isFinite(parsed);
                temp.setAttribute('aria-invalid', String(invalid));
                temp.setCustomValidity(invalid ? 'Enter a valid temperature in °C.' : '');
                if (invalid) return;
                step.temperature_c = parsed;
                this.onCustomEdit(step, 'temperature_c');
            });

            const up = document.createElement('button');
            up.className = 'timer-btn ghost small';
            up.textContent = '↑';
            up.title = 'Move up';
            up.setAttribute('aria-label', `Move step ${index + 1} up`);
            up.disabled = index === 0 || !editable;
            up.addEventListener('click', () => this.moveStep(index, -1));

            const down = document.createElement('button');
            down.className = 'timer-btn ghost small';
            down.textContent = '↓';
            down.title = 'Move down';
            down.setAttribute('aria-label', `Move step ${index + 1} down`);
            down.disabled = index === this.steps.length - 1 || !editable;
            down.addEventListener('click', () => this.moveStep(index, 1));

            const remove = document.createElement('button');
            remove.className = 'timer-btn ghost small danger';
            remove.innerHTML = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3.2 3.2l9.6 9.6M12.8 3.2L3.2 12.8"/></svg>';
            remove.title = 'Remove step';
            remove.setAttribute('aria-label', `Remove step ${index + 1}`);
            remove.disabled = !editable || this.steps.length <= 1;
            remove.addEventListener('click', () => this.removeStep(index));

            row.appendChild(name);
            row.appendChild(time);
            row.appendChild(temp);
            row.appendChild(up);
            row.appendChild(down);
            row.appendChild(remove);
            list.appendChild(row);
        });

        const addRow = document.createElement('div');
        addRow.className = 'timer-editor-add';

        const select = document.createElement('select');
        select.setAttribute('aria-label', 'New step type');
        Object.keys(window.processSteps.STEP_LIBRARY).forEach(kind => {
            const option = document.createElement('option');
            option.value = kind;
            option.textContent = window.processSteps.STEP_LIBRARY[kind].name;
            select.appendChild(option);
        });
        select.value = 'custom';

        select.disabled = !editable;

        const addBtn = document.createElement('button');
        addBtn.className = 'timer-btn ghost add-step';
        addBtn.textContent = '+ Add step';
        addBtn.disabled = !editable;
        addBtn.addEventListener('click', () => this.addStep(select.value));

        const resetBtn = document.createElement('button');
        resetBtn.className = 'timer-btn ghost restore';
        resetBtn.textContent = 'Restore preset';
        resetBtn.disabled = !editable;
        resetBtn.addEventListener('click', () => this.resetCustom());

        addRow.appendChild(select);
        addRow.appendChild(addBtn);
        addRow.appendChild(resetBtn);
        this.editorElement.appendChild(addRow);
        const headings = document.createElement('div');
        headings.className = 'editor-headings';
        for (const label of ['Step', 'Min:sec', '°C']) {
            const heading = document.createElement('span');
            heading.textContent = label;
            headings.appendChild(heading);
        }
        this.editorElement.appendChild(headings);
        this.editorElement.appendChild(list);
    }

    addStep(kind) {
        const defaultTemperature = this.context && this.context.temperature != null ? this.context.temperature : 20;
        const step = window.processSteps.createStep(kind, { temperature_c: defaultTemperature });
        step.presetIndex = null;
        this.steps.push(step);
        this.customized = true;
        this.persistCustom();
        this.applyCustomChange();
        const fields = this.editorElement.querySelectorAll?.('.editor-time');
        fields?.[fields.length - 1]?.focus();
    }

    removeStep(index) {
        if (this.steps.length <= 1) return;
        this.steps.splice(index, 1);
        this.customized = true;
        this.persistCustom();
        this.applyCustomChange();
    }

    moveStep(index, direction) {
        const target = index + direction;
        if (target < 0 || target >= this.steps.length) return;
        const [step] = this.steps.splice(index, 1);
        this.steps.splice(target, 0, step);
        this.customized = true;
        this.persistCustom();
        this.applyCustomChange();
    }

    resetCustom() {
        clearTimeout(this.persistTimeout);
        this.persistTimeout = null;
        this.steps = this.presetSteps.map(step => ({ ...step }));
        this.customized = false;
        if (this.context) {
            try {
                localStorage.removeItem(this.customKey());
            } catch (error) {
                console.warn('Unable to clear stored custom steps', error);
            }
        }
        this.applyCustomChange();
    }

    onCustomEdit(step, field) {
        if (step.presetIndex != null) {
            step.edits = (step.edits || []).filter(key => key !== field);
            if (step[field] !== this.presetSteps[step.presetIndex][field]) step.edits.push(field);
        }
        if (step === this.steps[this.currentIndex]) {
            this.remaining = this.stepDuration(this.currentIndex);
            this.activeStepDuration = this.remaining;
            this.prepareCues();
        }
        this.customized = true;
        this.scheduleCustomPersist();
        if (this.customBadge) {
            this.customBadge.style.display = 'inline-flex';
        }
        this.renderStepper();
        this.renderSegments();
        this.updateDisplay();
    }

    scheduleCustomPersist() {
        if (this.persistTimeout) {
            clearTimeout(this.persistTimeout);
        }
        this.persistTimeout = setTimeout(() => {
            this.persistTimeout = null;
            this.persistCustom();
        }, 300);
    }

    applyCustomChange() {
        this.stopTicking();
        this.state = 'idle';
        this.pendingResume = false;
        this.currentIndex = 0;
        this.remaining = this.stepDuration(0);
        this.activeStepDuration = this.remaining;
        this.prepareCues();
        this.render();
    }

    playSound(type) {
        const frequencies = {
            start: 800,
            pause: 600,
            reset: 400,
            warning: 1000,
            step: 950,
            lowstep: 700,
            agitationEnd: 700,
            complete: 1200
        };

        // One sequence at a time: stop the repeating agitation ticks and any
        // beeps scheduled by a previous cue before starting a new one. Warnings
        // must not kill an agitation chime that just started on the same tick.
        if (type !== 'warning') {
            this.stopAgitationChime();
            this.cancelScheduledSounds();
        }

        const gain = type === 'agitationEnd' ? 0.11 : 0.09;
        if (!this.beep(frequencies[type] || 800, gain, type === 'agitationEnd' ? 0.2 : 0.18)) {
            console.log(`Timer ${type} sound`);
            return;
        }
        this.lastSoundAt = Date.now();

        if (type === 'step') {
            this.scheduleBeep(frequencies.lowstep, 220);
        } else if (type === 'agitationEnd') {
            this.scheduleBeep(520, 180, 0.09, 0.18);
        } else if (type === 'complete') {
            this.scheduleBeep(frequencies.warning, 300);
            this.scheduleBeep(frequencies.warning, 600);
        }
    }

    scheduleBeep(frequency, delay, gain = 0.09, duration = 0.18) {
        const id = setTimeout(() => {
            this.soundTimers.delete(id);
            this.beep(frequency, gain, duration);
        }, delay);
        this.soundTimers.add(id);
    }

    cancelScheduledSounds() {
        this.soundTimers.forEach(id => clearTimeout(id));
        this.soundTimers.clear();
    }

    beep(frequency, gain = 0.09, duration = 0.18) {
        try {
            const audioContext = this.getAudioContext();
            if (!audioContext) return false;

            const now = audioContext.currentTime;
            const oscillator = audioContext.createOscillator();
            const gainNode = audioContext.createGain();

            oscillator.connect(gainNode);
            gainNode.connect(audioContext.destination);
            oscillator.frequency.setValueAtTime(frequency, now);
            oscillator.type = 'sine';

            gainNode.gain.setValueAtTime(0.0001, now);
            gainNode.gain.exponentialRampToValueAtTime(gain, now + 0.015);
            gainNode.gain.exponentialRampToValueAtTime(0.0001, now + duration);

            oscillator.start(now);
            oscillator.stop(now + duration + 0.02);
            return true;
        } catch (error) {
            return false;
        }
    }

    // A repeating tick for the duration of an agitation window. It needs to be
    // clearly audible over a running tap or exhaust fan, so it is louder and
    // more frequent than the old soft tick, but still short enough not to
    // become a metronome.
    startAgitationChime(durationSeconds) {
        this.stopAgitationChime();
        if (!(durationSeconds > 0)) return;

        const seq = this.agitationSeq;
        const durationMs = durationSeconds * 1000;
        const interval = 1100;
        const firstDelay = Date.now() - this.lastSoundAt < 500 ? 800 : 300;
        let elapsed = 0;

        const scheduleNext = (delay) => {
            this.agitationTimer = setTimeout(() => {
                if (seq !== this.agitationSeq) return;
                this.beep(850, 0.12, 0.09);
                elapsed += delay;
                if (elapsed + interval <= durationMs) {
                    scheduleNext(interval);
                } else {
                    this.agitationTimer = null;
                }
            }, delay);
        };

        scheduleNext(firstDelay);
    }

    stopAgitationChime() {
        this.agitationSeq++;
        if (this.agitationTimer) {
            clearTimeout(this.agitationTimer);
            this.agitationTimer = null;
        }
    }

    // Reuse a single AudioContext. Browsers cap concurrent contexts (~6), so
    // creating one per beep silently disables sound after a few cues.
    getAudioContext() {
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return null;
            if (!this.audioContext) {
                this.audioContext = new AudioCtx();
            }
            if (this.audioContext.state === 'suspended') {
                this.audioContext.resume().catch(() => {});
            }
            return this.audioContext;
        } catch (error) {
            return null;
        }
    }

}

document.addEventListener('DOMContentLoaded', () => {
    window.developmentTimer = new DevelopmentTimer();
});

export { DevelopmentTimer };
