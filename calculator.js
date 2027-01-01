import {
    escapeHtml,
    resolveDeveloper as resolveDeveloperFromDb,
    findDeveloperData,
    getStandardTemperature,
    resolveBaseTime,
    resolveExactSchedule,
    getScheduleAgitation,
    getScheduleTemperatures,
    getExactScheduleTime,
    getScheduleDefaultTemperature,
    getScheduleDrainSeconds,
    computeDevelopmentTime,
    getEffectiveRollRule,
    reuseError,
    getRollCompensation as getRollCompensationFor,
    applyRollCompensation as applyRollCompensationFor,
    getMinimumConcentrateNote,
    getHighIsoReuseWarning,
    getShortTimeTip,
    getBwTimeWarnings,
    stripBwTimeWarnings,
    getProvenanceBadge,
    getCrossProcessGate,
    getMethodPushRestriction,
    getKitLoadState,
    getDeveloperEdition,
    computeDilutionMix,
    getShelfLifeStatus,
    getAgitationAdjustment as getAgitationAdjustmentFor,
    applyAgitationAdjustment as applyAgitationAdjustmentFor,
    formatMinutes as formatMinutesValue,
    buildCalculationNotes,
    collectExportNotes,
} from './calculation.js';

// Global function to clean up text display
function cleanText(text) {
    if (!text) return text;
    return text.toString().replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
}

function resolveDeveloper(developerKey) {
    return resolveDeveloperFromDb(developerDatabase, developerKey);
}

// DarkroomPro Calculator Engine - Enhanced with Complete Database
class DevelopmentCalculator {
    constructor() {
        this.initializeElements();
        this.bindEvents();
        this.updateTemperatureDisplay();

        this.filmsPopulated = false;
        this.populatedFilmCount = 0;
        this.lastFilmInfoKey = null;
        this.crossProcessFilmKey = null;
        this.filmGeneration = '';
        this.crossProcessOptInChecked = false;
        this.kitTempOverride = false;
        try {
            this.rotary = localStorage.getItem('darkroompro.process.rotary') === 'rotary';
        } catch (error) {
            this.rotary = false;
        }
        this.preferredRotary = this.rotary;
        if (this.agitationMethodSelect) {
            this.agitationMethodSelect.value = this.rotary ? 'rotary' : 'inversion';
        }
        try {
            const storedCompensation = parseInt(localStorage.getItem('darkroompro.process.rotaryCompensation') || '0', 10);
            this.rotaryCompensation = Number.isFinite(storedCompensation)
                ? Math.min(35, Math.max(0, storedCompensation))
                : 0;
        } catch (error) {
            this.rotaryCompensation = 0;
        }
        try {
            this.rollsByDeveloper = JSON.parse(localStorage.getItem('darkroompro.rollsByDeveloper') || '{}');
        } catch (error) {
            this.rollsByDeveloper = {};
        }
        this.rollsDeveloped = 0;
        this.volumeMl = null;
        try {
            this.volumeByDeveloper = JSON.parse(localStorage.getItem('darkroompro.volumeByDeveloper') || '{}');
        } catch (error) {
            this.volumeByDeveloper = {};
        }
        try {
            const storedFullKit = localStorage.getItem('darkroompro.timer.fullKit');
            this.fullKitSteps = storedFullKit === null ? true : storedFullKit === 'true';
        } catch (error) {
            this.fullKitSteps = true;
        }
        try {
            const storedTank = Number(localStorage.getItem('darkroompro.mixing.tankVolumeMl'));
            this.tankVolumeMl = Number.isSafeInteger(storedTank) && storedTank > 0 ? storedTank : null;
        } catch (error) {
            this.tankVolumeMl = null;
        }
        try {
            const storedRolls = parseInt(localStorage.getItem('darkroompro.mixing.rollsInTank') || '1', 10);
            this.rollsInTank = Number.isFinite(storedRolls) && storedRolls >= 1 ? Math.min(4, storedRolls) : 1;
        } catch (error) {
            this.rollsInTank = 1;
        }
        try {
            this.mixedByDeveloper = JSON.parse(localStorage.getItem('darkroompro.mixedByDeveloper') || '{}');
        } catch (error) {
            this.mixedByDeveloper = {};
        }
        if (this.tankVolumeInput) this.tankVolumeInput.value = this.tankVolumeMl ?? '';
        if (this.rollsInTankSelect) this.rollsInTankSelect.value = String(this.rollsInTank);

        // Wait for database to load
        this.waitForDatabase();
    }
    
    waitForDatabase() {
        let attempts = 0;
        const maxAttempts = 30; // Wait up to 15 seconds
        
        const checkDatabase = () => {
            attempts++;
            // Gate on populated data, not just the Rust load flag: the flag can
            // flip before data.js applies the database to window.filmDatabase.
            const dbReady = Object.keys(window.filmDatabase || {}).length > 0;
            
            
            if (dbReady) {
                console.log('✅ Calculator: Database ready, populating UI');
                // Ensure we're using the populated database
                if (Object.keys(filmDatabase).length === 0 && Object.keys(window.filmDatabase || {}).length > 0) {
                    console.log('🔄 Syncing window database to local variables');
                    filmDatabase = window.filmDatabase;
                    developerDatabase = window.developerDatabase;
                }
                this.populateFilmOptions();
                this.updateFilmInfo();
                this.updateDeveloperInfo();
            } else if (attempts < maxAttempts) {
                console.log(`⏳ Calculator: Waiting for database... (${attempts}/${maxAttempts})`);
                setTimeout(checkDatabase, 500);
            } else {
                console.error('❌ Calculator: Database failed to load after maximum attempts');
                this.filmSelect.innerHTML = '<option value="">Database failed to load</option>';
                this.developerSelect.innerHTML = '<option value="">Database failed to load</option>';
            }
        };
        
        checkDatabase();
    }
    
    // Called when Rust backend is ready
    onRustBackendReady() {
        console.log('✅ Calculator: Rust backend ready, refreshing UI');
        this.populateFilmOptions();
        this.updateFilmInfo();
        this.updateDeveloperInfo();
    }
    
    onDatabaseLoaded() {
        console.log('✅ Calculator: Database loaded callback triggered');
        this.populateFilmOptions();
        this.updateFilmInfo();
        this.updateDeveloperInfo();
    }

    initializeElements() {
        this.filmSelect = document.getElementById('film-stock');
        this.developerSelect = document.getElementById('developer');
        this.temperatureInput = document.getElementById('temperature');
        this.scheduleTemperature = document.getElementById('schedule-temperature');
        this.recipeStatus = document.getElementById('recipe-status');
        this.calculationId = 0;
        this.pushPullSelect = document.getElementById('push-pull');
        this.pushPullLabels = [...this.pushPullSelect.options].reduce((labels, option) => {
            labels[option.value] = option.textContent;
            return labels;
        }, {});
        this.calculateBtn = document.getElementById('calculate');
        this.exportBtn = document.getElementById('export');
        this.exportSection = document.getElementById('export-section');
        this.exportFormatSelect = document.getElementById('export-format');
        this.agitationMethodSelect = document.getElementById('agitation-method');
        this.kitTempToggle = document.getElementById('kit-temp-toggle');
        this.crossProcessGroup = document.getElementById('cross-process-group');
        this.filmGenerationSelect = document.getElementById('film-generation');
        this.crossProcessOptIn = document.getElementById('cross-process-opt-in');
        this.crossProcessOptInLabel = document.getElementById('cross-process-opt-in-label');
        this.crossProcessNote = document.getElementById('cross-process-note');
        this.processNote = document.getElementById('process-note');
        this.rotaryCompensationGroup = document.getElementById('rotary-compensation-group');
        this.rotaryCompensationInput = document.getElementById('rotary-compensation');
        this.rollsInput = document.getElementById('rolls-developed');
        this.runsInput = document.getElementById('previous-runs');
        this.colourLoadRow = document.getElementById('colour-load-row');
        this.filmFormatSelect = document.getElementById('film-format');
        this.rollsInRunSelect = document.getElementById('rolls-in-run');
        this.editionRow = document.getElementById('edition-row');
        this.editionSelect = document.getElementById('kit-edition');
        this.editionId = null;
        this.rollsInRun = 1;
        this.filmFormat = '135-36';
        this.loadBandIndex = null;
        this.rollsReset = document.getElementById('rolls-reset');
        this.volumeGroup = document.getElementById('working-volume-group');
        this.volumeSelect = document.getElementById('working-volume');
        this.batchCapacity = document.getElementById('batch-capacity');
        this.rollsNote = document.getElementById('rolls-note');
        this.bwMixingRow = document.getElementById('bw-mixing-row');
        this.tankVolumeInput = document.getElementById('tank-volume');
        this.rollsInTankSelect = document.getElementById('rolls-in-tank');
        this.mixingNote = document.getElementById('mixing-note');
        this.mixedDateInput = document.getElementById('mixed-date');
        this.mixedDateClear = document.getElementById('mixed-date-clear');
        this.bottleStateSelect = document.getElementById('bottle-state');
        this.shelfLifeNote = document.getElementById('shelf-life-note');
        this.drawerSummary = document.getElementById('drawer-summary');
        this.headerDarkroomBtn = document.getElementById('header-darkroom-btn');
        
        // Result elements
        this.processWorkspace = document.getElementById('process-workspace');
        this.devTimeElement = document.getElementById('dev-time');
        this.timeNoteElement = document.getElementById('time-note');
        this.provenanceBadge = document.getElementById('provenance-badge');
        this.safetyCallout = document.getElementById('safety-callout');
        this.tempDisplayElement = document.getElementById('temp-display');
        this.tempNoteElement = document.getElementById('temp-note');
        
        // Info elements
        this.filmDetailsElement = document.getElementById('film-details');
        this.developerDetailsElement = document.getElementById('developer-details');
        
        // Timer section
        this.timerSection = document.getElementById('timer-section');
        this.fullKitToggle = document.getElementById('toggle-full-kit');
    }

    bindEvents() {
        this.bindFilmSearch();
        this.panelButtons = [...document.querySelectorAll('.panel-toggle')];
        for (const button of this.panelButtons) {
            button.addEventListener('click', () => {
                this.openRecipePanel(button.getAttribute('aria-expanded') === 'true' ? null : button);
            });
        }
        document.getElementById('recipe').addEventListener('keydown', event => {
            if (event.key !== 'Escape') return;
            const active = this.panelButtons.find(button => button.getAttribute('aria-expanded') === 'true');
            if (active) {
                this.openRecipePanel(null);
                active.focus();
            }
        });
        this.scheduleTemperature.addEventListener('change', () => {
            this.temperatureInput.value = this.scheduleTemperature.value;
            this.temperatureInput.dispatchEvent(new Event('change'));
        });
        this.calculateBtn.addEventListener('click', () => this.calculate());
        this.exportBtn.addEventListener('click', () => this.exportResults());
        this.filmSelect.addEventListener('change', () => this.updateFilmInfo());
        this.developerSelect.addEventListener('change', () => this.updateDeveloperInfo());
        this.temperatureInput.addEventListener('input', () => {
            this.updateTemperatureDisplay();
            this.updateRollsUI();
        });
        this.agitationMethodSelect.addEventListener('change', () => this.setAgitationMethod(this.agitationMethodSelect.value));
        this.rotaryCompensationInput.addEventListener('change', () => this.setRotaryCompensation(this.rotaryCompensationInput.value));
        this.kitTempToggle.addEventListener('click', () => this.toggleKitTempOverride());
        this.rollsInput.addEventListener('change', () => this.setRollsDeveloped(this.rollsInput.value));
        this.runsInput.addEventListener('change', () => this.calculate());
        this.rollsReset.addEventListener('click', () => this.setRollsDeveloped(0));
        if (this.filmFormatSelect) {
            this.filmFormatSelect.addEventListener('change', () => {
                this.filmFormat = this.filmFormatSelect.value;
                if (this.filmSelect.value && this.developerSelect.value) this.calculate();
            });
        }
        if (this.rollsInRunSelect) {
            this.rollsInRunSelect.addEventListener('change', () => {
                this.rollsInRun = Math.max(1, parseInt(this.rollsInRunSelect.value, 10) || 1);
                if (this.filmSelect.value && this.developerSelect.value) this.calculate();
            });
        }
        if (this.editionSelect) {
            this.editionSelect.addEventListener('change', () => {
                this.editionId = this.editionSelect.value;
                this.updateRollsUI();
                if (this.filmSelect.value && this.developerSelect.value) this.calculate();
            });
        }
        if (this.volumeSelect) {
            this.volumeSelect.addEventListener('change', () => this.setWorkingVolume(this.volumeSelect.value));
        }
        if (this.tankVolumeInput) {
            this.tankVolumeInput.addEventListener('change', () => {
                const v = this.tankVolumeInput.valueAsNumber;
                this.tankVolumeMl = Number.isSafeInteger(v) && v > 0 ? v : null;
                try {
                    if (this.tankVolumeMl) localStorage.setItem('darkroompro.mixing.tankVolumeMl', String(v));
                    else localStorage.removeItem('darkroompro.mixing.tankVolumeMl');
                } catch (e) {}
                this.updateMixingUI();
                if (this.filmSelect.value && this.developerSelect.value) this.calculate();
            });
        }
        if (this.rollsInTankSelect) {
            this.rollsInTankSelect.addEventListener('change', () => {
                this.rollsInTank = Math.max(1, Math.min(4, parseInt(this.rollsInTankSelect.value, 10) || 1));
                try { localStorage.setItem('darkroompro.mixing.rollsInTank', String(this.rollsInTank)); } catch (e) {}
                this.updateMixingUI();
                if (this.filmSelect.value && this.developerSelect.value) this.calculate();
            });
        }
        if (this.mixedDateInput) {
            this.mixedDateInput.addEventListener('change', () => this.saveShelfLifeState());
        }
        if (this.bottleStateSelect) {
            this.bottleStateSelect.addEventListener('change', () => this.saveShelfLifeState());
        }
        if (this.mixedDateClear) {
            this.mixedDateClear.addEventListener('click', () => {
                if (this.mixedDateInput) this.mixedDateInput.value = '';
                this.saveShelfLifeState();
            });
        }
        if (this.headerDarkroomBtn) {
            this.headerDarkroomBtn.addEventListener('click', () => {
                window.developmentTimer?.toggleDarkroom();
            });
        }
        if (this.fullKitToggle) {
            this.fullKitToggle.addEventListener('click', () => {
                this.fullKitSteps = !this.fullKitSteps;
                try {
                    localStorage.setItem('darkroompro.timer.fullKit', String(this.fullKitSteps));
                } catch (error) {
                    // optional
                }
                if (this.lastCalculationResult && this.filmSelect.value && this.developerSelect.value) {
                    this.updateProcessTimer(
                        this.filmSelect.value,
                        this.developerSelect.value,
                        this.lastCalculationResult.time,
                        this.lastCalculationResult.temperature,
                        this.lastCalculationResult.pushPull
                    );
                }
            });
        }
        
        this.pushPullSelect.addEventListener('change', () => {
            this.applyStandardTemperature();
        });
        if (this.filmGenerationSelect) {
            this.filmGenerationSelect.addEventListener('change', () => {
                this.filmGeneration = this.filmGenerationSelect.value;
                this.updateCrossProcessNote();
                if (this.filmSelect.value && this.developerSelect.value) this.calculate();
            });
        }
        if (this.crossProcessOptIn) {
            this.crossProcessOptIn.addEventListener('change', () => {
                this.crossProcessOptInChecked = this.crossProcessOptIn.checked;
                this.updateCrossProcessNote();
                if (this.filmSelect.value && this.developerSelect.value) this.calculate();
            });
        }

        // Auto-calculate when inputs change
        [this.filmSelect, this.developerSelect, this.temperatureInput, this.pushPullSelect].forEach(element => {
            element.addEventListener('change', () => {
                if (element === this.temperatureInput) {
                    this.updateTemperatureDisplay();
                    this.updateRollsUI();
                }
                if (this.filmSelect.value && this.developerSelect.value) {
                    this.calculate();
                } else {
                    this.clearResult();
                }
            });
        });
        
        this.updateTemperatureDisplay();
    }
    
    populateFilmOptions() {
        const filmCount = Object.keys(filmDatabase || {}).length;

        if (this.filmsPopulated && this.populatedFilmCount === filmCount) {
            return;
        }


        const previousSelection = this.filmSelect.value;

        // Enable the dropdown
        this.filmSelect.disabled = false;

        // Clear existing options
        this.filmSelect.innerHTML = '<option value="">Select Film Stock...</option>';

        // Check if database is actually loaded
        if (!filmDatabase || filmCount === 0) {
            console.warn('⚠️ Film database is empty, cannot populate options');
            this.filmSelect.innerHTML = '<option value="">Database not loaded</option>';
            this.filmSelect.disabled = true;
            return;
        }
        
        // Group films by type
        const filmsByType = {
            'black_white': [],
            'color_negative': [],
            'slide': []
        };
        
        Object.entries(filmDatabase).forEach(([key, film]) => {
            const type = film.type || 'black_white';
            filmsByType[type].push({ key, film });
        });
        
        // Add optgroups
        const typeNames = {
            'black_white': 'Black & White Films',
            'color_negative': 'Color Negative Films (C-41)',
            'slide': 'Slide Films (E-6)'
        };
        
        Object.entries(filmsByType).forEach(([type, films]) => {
            if (films.length > 0) {
                const optgroup = document.createElement('optgroup');
                optgroup.label = typeNames[type];
                
                films.sort((a, b) => a.film.name.localeCompare(b.film.name));
                films.forEach(({ key, film }) => {
                    const option = document.createElement('option');
                    option.value = key;
                    option.textContent = `${film.name} (ISO ${film.iso})`;
                    optgroup.appendChild(option);
                });
                
                this.filmSelect.appendChild(optgroup);
            }
        });
        
        if (previousSelection && Array.from(this.filmSelect.options).some(option => option.value === previousSelection)) {
            this.filmSelect.value = previousSelection;
        }

        this.filmsPopulated = true;
        this.populatedFilmCount = filmCount;

    }

    openRecipePanel(active) {
        for (const button of this.panelButtons) {
            const expanded = button === active;
            button.setAttribute('aria-expanded', String(expanded));
            document.getElementById(button.getAttribute('aria-controls')).hidden = !expanded;
        }
    }

    bindFilmSearch() {
        const dialog = document.getElementById('film-picker');
        const search = document.getElementById('search-film');
        if (typeof dialog.showModal !== 'function') {
            search.hidden = true;
            return;
        }
        const query = document.getElementById('film-query');
        const list = document.getElementById('film-matches');
        const normalize = text => text.toLowerCase().replace(/[-\s]/g, '');
        const render = () => {
            const terms = query.value.trim().split(/\s+/).map(normalize);
            list.replaceChildren();
            for (const option of this.filmSelect.options) {
                if (!option.value) continue;
                const film = filmDatabase[option.value];
                const process = { black_white: 'B&W', color_negative: 'C-41', slide: 'E-6' }[film.type];
                const keywords = normalize([option.text, process, ...(film.alternative_names || [])].join(' '));
                if (!terms.every(term => keywords.includes(term))) continue;
                const button = document.createElement('button');
                button.type = 'button';
                button.textContent = film.name;
                const meta = document.createElement('small');
                meta.textContent = `${process} · ISO ${film.iso}`;
                button.append(meta);
                button.addEventListener('click', () => {
                    dialog.close();
                    this.filmSelect.value = option.value;
                    this.filmSelect.dispatchEvent(new Event('change'));
                    const focusTarget = this.developerSelect.closest('.csd')?.querySelector('.csd-trigger')
                        || this.developerSelect;
                    focusTarget.focus();
                });
                list.append(button);
            }
            if (!list.children.length) list.textContent = 'No matching films. Try a name, ISO or process.';
            list.scrollTop = 0;
        };
        search.addEventListener('click', () => {
            query.value = '';
            render();
            dialog.showModal();
            query.focus();
        });
        query.addEventListener('input', render);
        dialog.addEventListener('keydown', event => {
            if (event.isComposing) return;
            if (event.key === 'Escape') {
                event.preventDefault();
                dialog.close();
                search.focus();
                return;
            }
            if (event.key === 'Enter' && event.target === query) {
                event.preventDefault();
                list.firstElementChild?.click();
            }
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                const fields = [query, ...list.children];
                const next = fields.indexOf(event.target) + (event.key === 'ArrowDown' ? 1 : -1);
                fields[next]?.focus();
            }
        });
    }

    clearResult() {
        this.calculationId++;
        this.showError('');
        this.processWorkspace.hidden = true;
        this.recipeStatus.textContent = '';
    }

    updateFilmInfo() {
        const filmKey = this.filmSelect.value;
        if (filmKey && filmKey === this.lastFilmInfoKey) return;
        this.lastFilmInfoKey = filmKey || null;
        this.kitTempOverride = false;

        if (!filmKey) {
            this.filmDetailsElement.textContent = 'Select a film stock to see details';
            this.devTimeElement.textContent = '--:--';
            this.timeNoteElement.textContent = 'Select film and developer';
            this.timerSection.style.display = 'none';
            this.exportSection.style.display = 'none';
            this.lastCalculationResult = null;
            this.updateDeveloperOptions([]);
            this.updateDeveloperInfo();
            this.updateCrossProcessUI();
            this.updateRotaryCompensationUI();
            return;
        }

        const film = filmDatabase[filmKey];
        if (!film) {
            this.filmDetailsElement.textContent = 'Film information not available';
            this.updateDeveloperOptions([]);
            this.updateDeveloperInfo();
            this.updateCrossProcessUI();
            this.updateRotaryCompensationUI();
            return;
        }

        const bestUses = (film.best_uses || []).map(use => escapeHtml(cleanText(use))).join(', ');
        const alternativeNames = (film.alternative_names || []).map(name => escapeHtml(name)).join(', ');
        this.filmDetailsElement.innerHTML = `
            <div class="info-card-content">
                <div class="info-header">
                    <h3>${escapeHtml(film.name)}</h3>
                    <span class="iso-badge">ISO ${escapeHtml(film.iso)}</span>
                    <span class="prod-badge ${film.current_production ? 'current' : 'discontinued'}">${film.current_production ? 'In production' : 'Discontinued'}</span>
                </div>

                ${film.iso_note ? `<p class="iso-note">${escapeHtml(film.iso_note)}</p>` : ''}
                
                <div class="info-grid">
                    <div class="info-item">
                        <span class="label">Manufacturer</span>
                        <span class="value">${escapeHtml(cleanText(film.manufacturer)) || 'Unknown'}</span>
                    </div>
                    <div class="info-item">
                        <span class="label">Type</span>
                        <span class="value">${escapeHtml(cleanText(this.getTypeDisplayName(film.type)))}</span>
                    </div>
                    <div class="info-item">
                        <span class="label">Year Released</span>
                        <span class="value">${escapeHtml(film.year_released || 'Unknown')}</span>
                    </div>
                    <div class="info-item">
                        <span class="label">Price (35mm)</span>
                        <span class="value">$${escapeHtml(film.price_35mm_usd || 'N/A')}</span>
                    </div>
                </div>
                
                <div class="description">
                    <p>${escapeHtml(film.description)}</p>
                </div>
                
                <div class="characteristics">
                    <div class="char-item">
                        <span class="char-label">Grain:</span>
                        <span class="char-value">${escapeHtml(cleanText(film.grain)) || 'Unknown'}</span>
                    </div>
                    <div class="char-item">
                        <span class="char-label">Contrast:</span>
                        <span class="char-value">${escapeHtml(cleanText(film.contrast)) || 'Unknown'}</span>
                    </div>
                    <div class="char-item">
                        <span class="char-label">Best Uses:</span>
                        <span class="char-value">${bestUses}</span>
                    </div>
                </div>
                
                ${film.alternative_names && film.alternative_names.length > 0 ? `
                    <div class="alternative-names">
                        <span class="label">Also known as:</span>
                        <span class="value">${alternativeNames}</span>
                    </div>
                ` : ''}
            </div>
        `;

        // Update available developers
        const availableDevelopers = Object.keys(film.developers || {});
        this.updateDeveloperOptions(availableDevelopers);
        this.updateDeveloperInfo();
        this.updateCrossProcessUI();
        this.updatePushPullOptions();
        this.updateRotaryCompensationUI();
    }

        getTypeDisplayName(type) {
        const typeMap = {
            'black_white': 'Black & White',
            'color_negative': 'Color Negative (C-41)',
            'slide': 'Slide Film (E-6)'
        };
        return typeMap[type] || type;
    }
    
    updateDeveloperOptions(availableDevelopers) {
        const previousSelection = this.developerSelect.value;

        // Enable the dropdown
        this.developerSelect.disabled = false;

        // Clear existing options
        this.developerSelect.innerHTML = '<option value="">Select Developer...</option>';

        if (availableDevelopers.length === 0) {
            this.developerSelect.disabled = true;
            this.developerSelect.innerHTML = '<option value="">Choose film first</option>';
            return;
        }

        // Add available developers, sorted alphabetically by the displayed
        // label so dilution variants group with their developer
        const film = filmDatabase[this.filmSelect.value];
        const devOptions = availableDevelopers
            .map(devKey => {
                const developer = resolveDeveloper(devKey);
                if (!developer) {
                    console.log('❌ Developer not found in database:', devKey);
                    return null;
                }
                const combo = film && film.developers ? film.developers[devKey] : null;
                const dilution = combo && combo.dilution
                    ? ` (${combo.dilution === 'stock' ? 'Stock' : combo.dilution})`
                    : '';
                const withheld = combo && combo.withheld
                    ? (combo.withheld.label || (combo.withheld.status === 'nr'
                        ? 'NR — not recommended'
                        : 'Unverified — test roll required'))
                    : null;
                return { devKey, label: `${developer.name}${dilution}`, withheld, reason: combo?.withheld?.reason || '' };
            })
            .filter(Boolean)
            .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));

        devOptions.forEach(({ devKey, label, withheld, reason }) => {
            const option = document.createElement('option');
            option.value = devKey; // Keep original key for calculation
            option.textContent = withheld ? `${label} — ${withheld}` : label;
            if (withheld) {
                option.disabled = true;
                option.title = reason;
            }
            this.developerSelect.appendChild(option);
        });

        const previousOption = Array.from(this.developerSelect.options)
            .find(option => option.value === previousSelection && !option.disabled);
        if (previousSelection && previousOption) {
            this.developerSelect.value = previousSelection;
        }

    }

    updateDeveloperInfo() {
        const developerKey = this.developerSelect.value;
        this.kitTempOverride = false;
        this.rollsDeveloped = developerKey ? (this.rollsByDeveloper[developerKey] || 0) : 0;
        this.runsInput.value = '';
        const selectedDev = developerKey ? resolveDeveloper(developerKey) : null;
        const film = filmDatabase[this.filmSelect.value];
        const combo = film?.developers?.[developerKey];
        this.updateCrossProcessUI();
        const schedule = resolveExactSchedule(selectedDev, combo);
        const manualOnly = !!schedule?.methods && !schedule.methods.rotary;
        const rotaryOnly = !!schedule?.methods && !schedule.methods.manual;
        this.agitationMethodSelect.querySelector('[value="rotary"]').disabled = manualOnly;
        this.agitationMethodSelect.querySelector('[value="inversion"]').disabled = rotaryOnly;
        if (manualOnly) this.rotary = false;
        else if (rotaryOnly) this.rotary = true;
        else this.rotary = this.preferredRotary;
        this.agitationMethodSelect.value = this.rotary ? 'rotary' : 'inversion';
        this.volumeMl = selectedDev?.volume_rules
            ? (this.volumeByDeveloper[developerKey] || selectedDev.default_volume_ml || 1000)
            : null;
        if (!getEffectiveRollRule(selectedDev, this.volumeMl, combo)) this.rollsDeveloped = 0;
        document.getElementById('recipe-tools').hidden = !developerKey;
        if (!developerKey) this.openRecipePanel(null);
        document.getElementById('developer-label').textContent = film && film.type !== 'black_white' ? 'Processing kit' : 'Developer & dilution';
        this.agitationMethodSelect.disabled = !developerKey;
        this.pushPullSelect.disabled = !developerKey;
        this.temperatureInput.value = String(getScheduleDefaultTemperature(selectedDev, this.rotary, combo) ?? this.getStandardTemperature() ?? 20);
        this.rollsInRun = 1;
        this.filmFormat = selectedDev?.load_rules?.formats?.[0]?.id || '135-36';
        this.editionId = selectedDev?.edition_rules?.default || null;
        this.updateVolumeUI();
        this.updateLoadUI();
        this.updateEditionUI();
        this.updateMixingUI();
        this.loadShelfLifeState();
        this.applyStandardTemperature();
        this.updatePushPullOptions();
        if (!developerKey) {
            this.temperatureInput.disabled = true;
            this.developerDetailsElement.textContent = 'Select a developer to see details';
            return;
        }

        const developer = resolveDeveloper(developerKey);
        if (!developer) {
            this.developerDetailsElement.textContent = 'Developer information not available';
            return;
        }

        const dilutionList = developer.dilutions
            ? Object.values(developer.dilutions)
                .map(d => {
                    const ratio = typeof d === 'string' ? d : d.ratio;
                    return ratio === '1:0' ? 'Stock' : ratio;
                })
                .filter(Boolean)
                // The Rust backend returns dilutions in hash order; sort by ratio
                // so stock/1:1/1:3... always read in a sensible order.
                .sort((a, b) => {
                    const ratioValue = ratio => {
                        if (ratio === 'Stock') return 0;
                        const match = String(ratio).match(/[:+](\d+(?:\.\d+)?)/);
                        return match ? parseFloat(match[1]) : Number.MAX_SAFE_INTEGER;
                    };
                    return ratioValue(a) - ratioValue(b);
                })
            : [];
        const kit = developer.kit_mixing;
        const capacityValue = kit
            ? kit.capacity_note || `${kit.capacity_rolls} rolls per ${kit.volume_ml / 1000} L`
            : developer.capacity_note
            ? developer.capacity_note
            : developer.minimum_concentrate?.tank_capacity_per_litre?.[developerKey]
            ? `${developer.minimum_concentrate.tank_capacity_per_litre[developerKey]} roll equivalents/L (unreplenished tank)`
            : `${developer.capacity_rolls_per_liter || 'N/A'} rolls/L`;
        const alternativeNames = (developer.alternative_names || []).map(name => escapeHtml(name)).join(', ');
        this.developerDetailsElement.innerHTML = `
            <div class="info-card-content">
                <div class="info-header">
                    <h3>${escapeHtml(developer.name)}</h3>
                    <span class="type-badge">${escapeHtml(cleanText(developer.type))}</span>
                </div>
                
                <div class="info-grid">
                    <div class="info-item">
                        <span class="label">Manufacturer</span>
                        <span class="value">${escapeHtml(cleanText(developer.manufacturer)) || 'Unknown'}</span>
                    </div>
                    <div class="info-item">
                        <span class="label">Year Introduced</span>
                        <span class="value">${escapeHtml(developer.year_introduced || 'Unknown')}</span>
                    </div>
                    <div class="info-item">
                        <span class="label">Price per Liter</span>
                        <span class="value">$${escapeHtml(developer.price_per_liter_usd || 'N/A')}</span>
                    </div>
                    <div class="info-item">
                        <span class="label">Capacity</span>
                        <span class="value">${escapeHtml(capacityValue)}</span>
                    </div>
                </div>
                
                <div class="description">
                    <p>${escapeHtml(developer.description)}</p>
                </div>
                
                <div class="characteristics">
                    <div class="char-item">
                        <span class="char-label">Characteristics:</span>
                        <span class="char-value">${escapeHtml(cleanText(developer.characteristics)) || 'N/A'}</span>
                    </div>
                    ${kit ? `
                        <div class="char-item">
                            <span class="char-label">Kit mixing:</span>
                            <span class="char-value">${escapeHtml(kit.instructions)}</span>
                        </div>
                        ${kit.note ? `<div class="char-item"><span class="char-label">Kit note:</span><span class="char-value">${escapeHtml(kit.note)}</span></div>` : ''}
                    ` : ''}
                    ${dilutionList.length > 0 ? `
                        <div class="char-item">
                            <span class="char-label">Dilutions:</span>
                            <span class="char-value">${escapeHtml(dilutionList.join(', '))}</span>
                        </div>
                    ` : ''}
                    ${developer.temperature_compensation_source ? `
                        <div class="char-item">
                            <span class="char-label">Temp compensation:</span>
                            <span class="char-value">${escapeHtml(developer.temperature_compensation_source)}</span>
                        </div>
                    ` : ''}
                    <div class="char-item">
                        <span class="char-label">Shelf Life:</span>
                        <span class="char-value">${escapeHtml(developer.shelf_life?.note || `Stock: ${developer.stock_life_months || 'N/A'} months, working: ${developer.working_life_hours || 'N/A'} hours`)}</span>
                    </div>
                </div>
                
                ${developer.safety_notes ? `
                    <div class="safety-warning">
                        <svg class="safety-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="Safety warning">
                            <path d="M12 3 2 21h20L12 3ZM12 9v5m0 3v.1"/>
                        </svg>
                        <span class="safety-text">${escapeHtml(developer.safety_notes)}</span>
                    </div>
                ` : ''}
                
                ${developer.alternative_names && developer.alternative_names.length > 0 ? `
                    <div class="alternative-names">
                        <span class="label">Also known as:</span>
                        <span class="value">${alternativeNames}</span>
                    </div>
                ` : ''}
            </div>
        `;
    }

    updateTemperatureDisplay() {
        const temp = parseFloat(this.temperatureInput.value);
        this.tempDisplayElement.textContent = Number.isFinite(temp) ? `${temp}°C` : '—';

        const film = filmDatabase[this.filmSelect.value];
        const developer = resolveDeveloper(this.developerSelect.value);
        const combo = film && film.developers ? film.developers[this.developerSelect.value] : null;
        const exactRoot = resolveExactSchedule(developer, combo);
        const shift = developer?.temperature_shift_stops?.[this.pushPullSelect.value];
        const choices = shift ? [] : getScheduleTemperatures(developer, this.rotary, combo);
        this.scheduleTemperature.hidden = choices.length < 2;
        this.temperatureInput.hidden = !this.scheduleTemperature.hidden;
        document.querySelector('label[for="temperature"],label[for="schedule-temperature"]').htmlFor =
            this.scheduleTemperature.hidden ? 'temperature' : 'schedule-temperature';
        this.scheduleTemperature.replaceChildren(...choices.map(value => new Option(`${value}°C`, String(value))));
        this.scheduleTemperature.value = String(temp);
        if (shift) {
            this.tempNoteElement.textContent = shift.note || `First Developer: ${shift.temperature_c}°C`;
            this.tempNoteElement.style.color = 'var(--success)';
            return;
        }
        if (exactRoot) {
            const temps = choices;
            if (temps.length > 0) {
                const listed = temps.join(', ');
                const onGrid = temps.some(t => Math.abs(t - temp) < 1e-9);
                this.tempNoteElement.textContent = onGrid
                    ? `Published schedule: ${listed}°C`
                    : `Use a published temp: ${listed}°C`;
                this.tempNoteElement.style.color = onGrid ? 'var(--success)' : 'var(--warning)';
                return;
            }
        }

        const kitTemp = this.getStandardTemperature();
        if (kitTemp !== null) {
            const hasTable = !!(developer && developer.temperature_compensation &&
                Object.keys(developer.temperature_compensation).length > 0);

            if (this.temperatureInput.disabled) {
                this.tempNoteElement.textContent = `Fixed kit standard (${kitTemp}°C)`;
                this.tempNoteElement.style.color = 'var(--success)';
            } else if (hasTable && Math.abs(temp - kitTemp) > 0.01) {
                this.tempNoteElement.textContent = `Kit temperature table: ${temp}°C (standard ${kitTemp}°C)`;
                this.tempNoteElement.style.color = 'var(--warning)';
            } else if (Math.round(temp) === Math.round(kitTemp)) {
                this.tempNoteElement.textContent = `Kit standard (${kitTemp}°C)`;
                this.tempNoteElement.style.color = 'var(--success)';
            } else {
                this.tempNoteElement.textContent = `Kit standard is ${kitTemp}°C`;
                this.tempNoteElement.style.color = 'var(--warning)';
            }
            return;
        }

        if (temp === 20) {
            this.tempNoteElement.textContent = 'Standard temperature';
            this.tempNoteElement.style.color = 'var(--success)';
        } else if (temp < 20) {
            this.tempNoteElement.textContent = `${20 - temp}°C below standard`;
            this.tempNoteElement.style.color = 'var(--warning)';
        } else {
            this.tempNoteElement.textContent = `${temp - 20}°C above standard`;
            this.tempNoteElement.style.color = 'var(--warning)';
        }
    }

    getStandardTemperature() {
        const film = filmDatabase[this.filmSelect.value];
        const developer = resolveDeveloper(this.developerSelect.value);
        const combo = film && film.developers ? film.developers[this.developerSelect.value] : null;
        const exactRoot = resolveExactSchedule(developer, combo);
        if (exactRoot?.methods) {
            const methodTemp = getScheduleDefaultTemperature(developer, this.rotary, combo);
            if (methodTemp != null) return methodTemp;
        }
        return getStandardTemperature(film, this.developerSelect.value);
    }

    setAgitationMethod(value) {
        this.rotary = value === 'rotary';
        this.preferredRotary = this.rotary;
        try {
            localStorage.setItem('darkroompro.process.rotary', this.rotary ? 'rotary' : 'inversion');
        } catch (error) {
            // persistence is optional
        }
        const film = filmDatabase[this.filmSelect.value];
        const developer = resolveDeveloper(this.developerSelect.value);
        const combo = film && film.developers ? film.developers[this.developerSelect.value] : null;
        const exactRoot = resolveExactSchedule(developer, combo);
        if (exactRoot?.methods) {
            const methodTemp = getScheduleDefaultTemperature(developer, this.rotary, combo);
            if (methodTemp != null) this.temperatureInput.value = String(methodTemp);
        }
        this.applyStandardTemperature();
        this.updateRotaryCompensationUI();
        this.updateProcessNote();
        if (this.filmSelect.value && this.developerSelect.value) {
            this.calculate();
        }
    }

    setRotaryCompensation(value) {
        const parsed = parseInt(value, 10);
        this.rotaryCompensation = Number.isFinite(parsed) ? Math.min(35, Math.max(0, parsed)) : 0;
        try {
            localStorage.setItem('darkroompro.process.rotaryCompensation', String(this.rotaryCompensation));
        } catch (error) {
            // persistence is optional
        }
        this.updateRotaryCompensationUI();
        this.updateProcessNote();
        if (this.filmSelect.value && this.developerSelect.value) {
            this.calculate();
        }
    }

    updateRotaryCompensationUI() {
        if (!this.rotaryCompensationGroup) return;
        const film = filmDatabase[this.filmSelect.value];
        const developer = resolveDeveloper(this.developerSelect.value);
        const combo = film && film.developers ? film.developers[this.developerSelect.value] : null;
        const exactRoot = resolveExactSchedule(developer, combo);
        const hasPublishedRotary = !!(exactRoot?.methods?.rotary || exactRoot?.rotary);
        const show = this.rotary && !!film && film.type === 'black_white' && !hasPublishedRotary;
        this.rotaryCompensationGroup.style.display = show ? 'block' : 'none';
        if (this.rotaryCompensationInput) {
            this.rotaryCompensationInput.value = this.rotaryCompensation;
        }
    }

    toggleKitTempOverride() {
        this.kitTempOverride = !this.kitTempOverride;
        this.applyStandardTemperature();
        if (this.filmSelect.value && this.developerSelect.value) {
            this.calculate();
        }
    }

    updateCrossProcessUI() {
        if (!this.crossProcessGroup) return;
        const filmKey = this.filmSelect.value;
        const film = filmDatabase[filmKey];
        const policy = film && film.cross_process;
        if (!policy) {
            this.crossProcessFilmKey = null;
            this.filmGeneration = '';
            this.crossProcessOptInChecked = false;
            if (this.filmGenerationSelect) this.filmGenerationSelect.value = '';
            if (this.crossProcessOptIn) this.crossProcessOptIn.checked = false;
            this.crossProcessGroup.hidden = true;
            this.crossProcessGroup.style.display = 'none';
            this.updateCrossProcessNote();
            return;
        }
        if (this.crossProcessFilmKey !== filmKey) {
            this.crossProcessFilmKey = filmKey;
            this.filmGeneration = '';
            this.crossProcessOptInChecked = false;
            if (this.filmGenerationSelect) {
                const generations = Array.isArray(policy.generations) ? policy.generations : [];
                this.filmGenerationSelect.innerHTML = '<option value="">Select generation / backing…</option>' +
                    generations.map(entry => `<option value="${escapeHtml(entry.id)}">${escapeHtml(entry.label || entry.id)}</option>`).join('');
                this.filmGenerationSelect.value = '';
            }
            if (this.crossProcessOptIn) this.crossProcessOptIn.checked = false;
        }
        if (this.crossProcessOptInLabel && policy.opt_in_label) {
            this.crossProcessOptInLabel.textContent = policy.opt_in_label;
        }
        this.crossProcessGroup.hidden = false;
        this.crossProcessGroup.style.display = '';
        this.updateCrossProcessNote();
    }

    updateCrossProcessNote() {
        if (!this.crossProcessNote) return;
        const film = filmDatabase[this.filmSelect.value];
        const policy = film && film.cross_process;
        if (!policy) {
            this.crossProcessNote.textContent = '';
            return;
        }
        const generation = Array.isArray(policy.generations)
            ? policy.generations.find(entry => entry && entry.id === this.filmGeneration)
            : null;
        const allowed = !!generation && generation.allowed !== false;
        if (this.crossProcessOptIn) {
            this.crossProcessOptIn.disabled = !allowed;
            if (!allowed) this.crossProcessOptIn.checked = false;
            this.crossProcessOptInChecked = this.crossProcessOptIn.checked;
        }
        if (!this.filmGeneration) {
            this.crossProcessNote.textContent = policy.generation_prompt || 'Select the stock generation/backing before calculating.';
        } else if (generation && generation.allowed === false) {
            this.crossProcessNote.textContent = generation.reason || 'This stock generation is not allowed in standard C-41 baths.';
        } else if (generation) {
            const parts = [];
            if (generation.note) parts.push(generation.note);
            if (policy.requires_opt_in && !this.crossProcessOptInChecked) {
                parts.push(policy.opt_in_prompt || 'Confirm cross-processing before calculating.');
            }
            this.crossProcessNote.textContent = parts.join(' ');
        } else {
            this.crossProcessNote.textContent = '';
        }
    }

    updatePushPullOptions() {
        const film = filmDatabase[this.filmSelect.value];
        const combo = film && film.developers ? film.developers[this.developerSelect.value] : null;
        const developer = resolveDeveloper(this.developerSelect.value);
        const exact = resolveExactSchedule(developer, combo);
        const temperature = Number(this.temperatureInput.value);
        // Keep the selected stop visible on a conflict so changing temperature
        // or method never silently changes the exposure index.
        [...this.pushPullSelect.options].forEach(option => {
            const baseLabel = this.pushPullLabels[option.value] || option.textContent;
            const value = parseInt(option.value, 10);
            if (value > 0 && film?.push_restriction) {
                option.disabled = true;
                option.textContent = `${baseLabel} — not recommended`;
                return;
            }
            if (getMethodPushRestriction(developer, value, this.rotary)) {
                option.disabled = true;
                option.textContent = `${baseLabel} — not published for ${this.rotary ? 'rotary' : 'inversion'}`;
                return;
            }
            const available = !combo || developer?.temperature_shift_stops?.[option.value] || (exact
                ? !getExactScheduleTime(developer, temperature, value, this.rotary, combo)?.error
                : !resolveBaseTime(film, combo, developer, value).error);
            option.disabled = !available;
            option.textContent = available ? baseLabel : `${baseLabel} — not published`;
        });
    }

    getAgitationAdjustment(film, developer) {
        return getAgitationAdjustmentFor(film, developer, this.rotary);
    }

    applyAgitationAdjustment(minutes, film, developer) {
        return applyAgitationAdjustmentFor(minutes, film, developer, this.rotary);
    }

    updateProcessNote() {
        if (!this.processNote) return;

        const film = filmDatabase[this.filmSelect.value];
        const developer = resolveDeveloper(this.developerSelect.value);
        const combo = film && film.developers ? film.developers[this.developerSelect.value] : null;
        const exactRoot = resolveExactSchedule(developer, combo);
        const notes = [];
        if (film?.push_restriction) notes.push(film.push_restriction);

        if (film && film.type === 'black_white' && this.rotary) {
            if (exactRoot?.methods?.rotary || exactRoot?.rotary) {
                notes.push('Using published rotary schedule (no extra percentage override applied).');
            } else if (this.rotaryCompensation > 0) {
                notes.push(`Custom rotary override: −${this.rotaryCompensation}% applied by user. No universal rotary percentage is assumed; check the film/developer datasheet.`);
            } else {
                notes.push('Rotary selected: no time percentage is applied by default. Use a published method-specific time, or enter a custom override only if your own tests support it.');
            }
        } else if (film && film.type !== 'black_white' && this.rotary) {
            notes.push('Colour process times use the kit standard; rotary/manual differences are only applied where the kit publishes a method-specific time.');
        }

        if (film && film.type === 'slide' && developer && developer.agitation_adjustment) {
            const adjustment = developer.agitation_adjustment;
            const fmt = value => value > 0 ? `+${value}s` : value < 0 ? `−${Math.abs(value)}s` : '0s';
            notes.push(`E-6 First Developer: manual ${fmt(adjustment.inversion_seconds || 0)}, rotary ${fmt(adjustment.rotary_seconds || 0)} (${adjustment.source}).`);
        }

        if (exactRoot && exactRoot.source) {
            notes.push(`Source: ${exactRoot.source}.`);
        } else if (film && film.type === 'black_white' && this.temperatureInput.disabled) {
            notes.push('No source-verified temperature table for this combination; locked to 20°C.');
        } else if (film && film.type !== 'black_white' && this.temperatureInput.disabled) {
            if (this.kitTempToggle && this.kitTempToggle.style.display !== 'none') {
                notes.push('Temperature is locked to the kit standard. Enable the kit temperature table only if your instructions publish one.');
            } else {
                notes.push('Temperature is fixed for this process.');
            }
        } else if (film && film.type !== 'black_white' && this.kitTempOverride) {
            notes.push("Using the kit's published temperature table.");
        }

        if (!exactRoot && combo?.source) notes.push(`Source: ${combo.source}`);
        if (combo?.special_notes) notes.push(combo.special_notes);
        if (film?.process_note) notes.push(film.process_note);
        this.processNote.textContent = combo ? notes.join(' ') : '';
    }

    setWorkingVolume(value) {
        const vol = parseInt(value, 10);
        if (!Number.isFinite(vol) || vol <= 0) return;
        this.volumeMl = vol;
        if (this.developerSelect.value) {
            this.volumeByDeveloper[this.developerSelect.value] = vol;
            try {
                localStorage.setItem('darkroompro.volumeByDeveloper', JSON.stringify(this.volumeByDeveloper));
            } catch (error) {
                // persistence is optional
            }
        }
        this.updateLoadUI();
        this.updateRollsUI();
        if (this.filmSelect.value && this.developerSelect.value) {
            this.calculate();
        }
    }

    updateLoadUI() {
        if (!this.colourLoadRow) return;
        const developer = resolveDeveloper(this.developerSelect.value);
        const rules = developer && developer.load_rules;
        if (!rules) {
            this.colourLoadRow.hidden = true;
            this.colourLoadRow.style.display = 'none';
            return;
        }
        const formats = Array.isArray(rules.formats) ? rules.formats : [];
        if (this.filmFormatSelect && formats.length > 0) {
            if (!formats.some(entry => entry.id === this.filmFormat)) {
                this.filmFormat = formats[0].id;
            }
            this.filmFormatSelect.innerHTML = formats
                .map(entry => `<option value="${escapeHtml(entry.id)}">${escapeHtml(entry.label || entry.id)}</option>`)
                .join('');
            this.filmFormatSelect.value = this.filmFormat;
        }
        if (this.rollsInRunSelect) {
            const volKey = String(this.volumeMl ?? developer.default_volume_ml ?? 1000);
            const maxRun = Math.max(1, Number((rules.max_rolls_in_run_by_volume && rules.max_rolls_in_run_by_volume[volKey]) ?? rules.max_rolls_in_run ?? 1));
            if (!Number.isInteger(this.rollsInRun) || this.rollsInRun < 1 || this.rollsInRun > maxRun) this.rollsInRun = 1;
            this.rollsInRunSelect.innerHTML = Array.from({ length: maxRun }, (_, index) =>
                `<option value="${index + 1}">${index + 1} roll${index === 0 ? '' : 's'}</option>`).join('');
            this.rollsInRunSelect.value = String(this.rollsInRun);
        }
        this.colourLoadRow.hidden = false;
        this.colourLoadRow.style.display = 'grid';
    }

    updateEditionUI() {
        if (!this.editionRow || !this.editionSelect) return;
        const developer = resolveDeveloper(this.developerSelect.value);
        const rules = developer && developer.edition_rules;
        const editions = rules && Array.isArray(rules.editions) ? rules.editions : [];
        if (editions.length === 0) {
            this.editionRow.hidden = true;
            this.editionRow.style.display = 'none';
            return;
        }
        if (!editions.some(entry => entry.id === this.editionId)) {
            this.editionId = rules.default || editions[0].id;
        }
        this.editionSelect.innerHTML = editions
            .map(entry => `<option value="${escapeHtml(entry.id)}">${escapeHtml(entry.label || entry.id)}</option>`)
            .join('');
        this.editionSelect.value = this.editionId;
        this.editionRow.hidden = false;
        this.editionRow.style.display = 'grid';
    }

    saveShelfLifeState() {
        const key = this.developerSelect.value;
        if (key) {
            const date = this.mixedDateInput ? this.mixedDateInput.value : '';
            const state = this.bottleStateSelect ? this.bottleStateSelect.value : 'full';
            if (date) {
                this.mixedByDeveloper[key] = { date, state };
            } else {
                delete this.mixedByDeveloper[key];
            }
            try { localStorage.setItem('darkroompro.mixedByDeveloper', JSON.stringify(this.mixedByDeveloper)); } catch (e) {}
        }
        this.updateShelfLifeUI();
        if (this.filmSelect.value && this.developerSelect.value) this.calculate();
    }

    loadShelfLifeState() {
        const key = this.developerSelect.value;
        const entry = key ? this.mixedByDeveloper[key] : null;
        if (this.mixedDateInput) this.mixedDateInput.value = (entry && entry.date) || '';
        if (this.bottleStateSelect) {
            const nitrogen = this.bottleStateSelect.querySelector('[value="nitrogen"]');
            nitrogen.hidden = nitrogen.disabled = !resolveDeveloper(key)?.shelf_life?.nitrogen_weeks;
            this.bottleStateSelect.value = entry?.state === 'nitrogen' && nitrogen.disabled ? 'full' : entry?.state || 'full';
        }
        this.updateShelfLifeUI();
    }

    updateShelfLifeUI() {
        if (!this.shelfLifeNote) return;
        const key = this.developerSelect.value;
        const developer = resolveDeveloper(key);
        const date = this.mixedDateInput ? this.mixedDateInput.value : '';
        const state = this.bottleStateSelect ? this.bottleStateSelect.value : 'full';
        if (this.mixedDateClear) this.mixedDateClear.style.display = date ? 'inline-block' : 'none';
        const info = getShelfLifeStatus(developer, date, state, new Date(), this.rollsDeveloped);
        if (!info) {
            this.shelfLifeNote.textContent = '';
            this.shelfLifeNote.className = 'shelf-life-note';
            this.updateDrawerSummary();
            return;
        }
        this.shelfLifeNote.textContent = info.label;
        this.shelfLifeNote.className = `shelf-life-note ${info.status}`;
        this.updateDrawerSummary();
    }

    updateDrawerSummary() {
        if (!this.drawerSummary) return;
        const film = filmDatabase[this.filmSelect.value];
        const developerKey = this.developerSelect.value;
        const developer = resolveDeveloper(developerKey);
        const combo = film && film.developers ? film.developers[developerKey] : null;
        const parts = [];
        let tier = '';
        if (film && film.type === 'black_white' && developer) {
            const mix = computeDilutionMix({ developer, developerKey, combo, tankVolumeMl: this.tankVolumeMl, rollsInTank: this.rollsInTank });
            if (mix) {
                parts.push(`${mix.totalMl} mL · ${mix.rollsInTank} roll${mix.rollsInTank === 1 ? '' : 's'}`);
                if (mix.warnings.length > 0) tier = 'warn';
            }
        }
        if (this.rollsDeveloped > 0) {
            if (developer?.volume_rules) parts.push(`${this.volumeMl} mL`);
            parts.push(`${this.rollsDeveloped} used`);
        }
        const info = getShelfLifeStatus(developer, this.mixedDateInput?.value || '', this.bottleStateSelect?.value || 'full', new Date(), this.rollsDeveloped);
        if (info) {
            if (info.status === 'expired') {
                parts.push('Expired');
                tier = 'expired';
            } else if (info.status === 'soon') {
                parts.push('Use soon');
                if (tier !== 'expired') tier = 'soon';
            } else if (info.status === 'fresh') {
                parts.push('Fresh');
                if (!tier) tier = 'fresh';
            }
        }
        this.drawerSummary.hidden = !parts.length;
        this.drawerSummary.textContent = parts.join(' · ');
        this.drawerSummary.className = tier ? `drawer-summary-pill ${tier}` : 'drawer-summary-pill';
    }

    updateMixingUI() {
        if (!this.bwMixingRow || !this.mixingNote) return;
        const film = filmDatabase[this.filmSelect.value];
        const developerKey = this.developerSelect.value;
        const developer = resolveDeveloper(developerKey);
        const combo = film && film.developers ? film.developers[developerKey] : null;
        const isBw = !!(film && film.type === 'black_white' && developer);
        this.bwMixingRow.style.display = isBw ? 'grid' : 'none';
        if (!isBw) {
            this.mixingNote.textContent = '';
            this.mixingNote.className = 'mixing-note';
            return null;
        }
        const mix = computeDilutionMix({
            developer,
            developerKey,
            combo,
            tankVolumeMl: this.tankVolumeMl,
            rollsInTank: this.rollsInTank,
        });
        if (!mix) {
            this.mixingNote.textContent = '';
            this.mixingNote.className = 'mixing-note';
            this.updateDrawerSummary();
            return null;
        }
        const baseText = mix.isStock
            ? `${mix.totalMl} mL stock`
            : `${mix.concentrateMl} mL ${developer.type === 'powder' ? 'stock' : 'concentrate'} + ${mix.waterMl} mL water`;
        this.mixingNote.textContent = baseText;
        this.mixingNote.className = mix.warnings.length > 0 ? 'mixing-note warn' : 'mixing-note';
        this.updateDrawerSummary();
        return mix;
    }

    updateVolumeUI() {
        if (!this.volumeGroup || !this.volumeSelect) return;
        const developer = resolveDeveloper(this.developerSelect.value);
        const rules = developer && developer.volume_rules;
        if (!rules || typeof rules !== 'object') {
            this.volumeGroup.style.display = 'none';
            this.volumeSelect.innerHTML = '';
            return;
        }
        const keys = Object.keys(rules).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
        this.volumeSelect.innerHTML = '';
        keys.forEach(ml => {
            const option = document.createElement('option');
            option.value = String(ml);
            option.textContent = this.formatVolume(ml);
            this.volumeSelect.appendChild(option);
        });
        const chosen = this.volumeMl && keys.includes(this.volumeMl)
            ? this.volumeMl
            : (developer.default_volume_ml || keys[0]);
        this.volumeMl = chosen;
        this.volumeSelect.value = String(chosen);
        this.volumeGroup.style.display = this.rollsDeveloped > 0 ? 'block' : 'none';
    }

    setRollsDeveloped(value) {
        const film = filmDatabase[this.filmSelect.value];
        const developer = getDeveloperEdition(resolveDeveloper(this.developerSelect.value), this.editionId);
        const combo = film && film.developers ? film.developers[this.developerSelect.value] : null;
        const rule = getEffectiveRollRule(developer, this.volumeMl, combo);
        if (!rule) {
            this.rollsDeveloped = 0;
            this.updateRollsUI();
            return;
        }

        const rolls = Number(value);
        if (!Number.isSafeInteger(rolls) || rolls < 0) {
            this.showError('Enter a whole number of previous rolls.');
            return;
        }
        if (rolls !== this.rollsDeveloped) this.runsInput.value = '';
        this.rollsDeveloped = rolls;
        this.updateShelfLifeUI();

        if (this.developerSelect.value) {
            this.rollsByDeveloper[this.developerSelect.value] = rolls;
            try {
                localStorage.setItem('darkroompro.rollsByDeveloper', JSON.stringify(this.rollsByDeveloper));
            } catch (error) {
                // persistence is optional
            }
        }

        this.updateRollsUI();
        if (this.filmSelect.value && this.developerSelect.value) {
            this.calculate();
        }
    }

    getRollCompensation(developer, temperature, baseData = null) {
        return getRollCompensationFor(getDeveloperEdition(developer, this.editionId), this.rollsDeveloped, temperature, this.volumeMl, baseData, this.runsInput.valueAsNumber, this.loadBandIndex);
    }

    formatVolume(ml) {
        const value = Number(ml);
        if (value === 3785) return '1 US gal (3.785 L)';
        return value >= 1000 ? `${value / 1000} L` : `${value} mL`;
    }

    applyRollCompensation(minutes, developer, temperature, baseData = null) {
        return applyRollCompensationFor(minutes, getDeveloperEdition(developer, this.editionId), this.rollsDeveloped, temperature, this.volumeMl, baseData, this.runsInput.valueAsNumber, this.loadBandIndex);
    }

    updateRollsUI() {
        if (!this.rollsInput) return;

        const film = filmDatabase[this.filmSelect.value];
        const baseDeveloper = resolveDeveloper(this.developerSelect.value);
        const developer = getDeveloperEdition(baseDeveloper, this.editionId);
        const combo = film && film.developers ? film.developers[this.developerSelect.value] : null;
        const pushPull = Number(this.pushPullSelect.value);
        const rule = getEffectiveRollRule(developer, this.volumeMl, combo, pushPull);
        const temp = parseFloat(this.temperatureInput.value);
        const key = String(Math.round(temp * 10) / 10);
        const byTemp = rule && rule.seconds_by_temperature ? rule.seconds_by_temperature : null;
        const hasTempRule = !!(byTemp && (byTemp[key] !== undefined || byTemp[String(Math.round(temp))] !== undefined));
        const hasRollTable = !!(rule && rule.type === 'seconds_by_roll_index' &&
            (rule.temperature_c == null || Math.abs(Number(rule.temperature_c) - temp) < 1e-9));
        const perRun = rule?.type === 'compound_percent_per_run';
        const supported = !!rule && (rule.type === 'percent_per_roll' || rule.type === 'percent_per_block' || rule.type === 'linear_seconds_per_block' || perRun || hasTempRule || hasRollTable);
        this.runsInput.parentElement.hidden = !perRun || !this.rollsDeveloped;
        this.runsInput.disabled = this.runsInput.parentElement.hidden;
        this.runsInput.max = String(this.rollsDeveloped || 1);

        this.hasReuseRule = supported;
        const drawerTitle = document.getElementById('chemistry-title');
        drawerTitle.textContent = [film?.type === 'black_white' && 'Mixing', (supported || this.rollsDeveloped > 0) && 'Reuse', developer?.load_rules && 'Load', 'Shelf life']
            .filter(Boolean).join(' · ');
        document.getElementById('reuse-row').hidden = !supported && !this.rollsDeveloped;
        this.batchCapacity.parentElement.hidden = !supported;
        this.volumeGroup.style.display = developer?.volume_rules && rule?.volume_ml != null && (this.rollsDeveloped > 0 || developer.push_pull_sheet || developer.load_rules) ? 'block' : 'none';
        this.rollsInput.disabled = !supported && !this.rollsDeveloped;
        this.rollsInput.max = String(rule ? Math.max(0, (rule.max_rolls || 30) - 1) : 0);
        this.rollsInput.value = String(this.rollsDeveloped);
        this.rollsReset.style.display = this.rollsDeveloped > 0 ? 'inline-block' : 'none';
        const kit = developer && developer.kit_mixing;
        const volText = rule && rule.volume_ml ? this.formatVolume(rule.volume_ml) : '1 L';
        if (rule?.reuseError) {
            this.batchCapacity.textContent = 'Fresh only';
        } else if (perRun) {
            this.batchCapacity.textContent = `${rule.max_rolls} rolls per 960 mL`;
        } else if (rule && rule.rated_rolls && rule.max_rolls && rule.rated_rolls !== rule.max_rolls) {
            this.batchCapacity.textContent = `${rule.rated_rolls} rated, ${rule.max_rolls} max per ${volText}`;
        } else if (rule && rule.max_rolls) {
            this.batchCapacity.textContent = `${rule.max_rolls} rolls per ${volText}`;
        } else if (kit) {
            this.batchCapacity.textContent = kit.capacity_note || `${kit.capacity_rolls} rolls per ${kit.volume_ml / 1000} L`;
        } else {
            this.batchCapacity.textContent = developer && developer.capacity_rolls_per_liter
                ? `${developer.capacity_rolls_per_liter} rolls/L`
                : 'Not published';
        }

        let note = '';
        if (rule?.reuseError) {
            note = rule.reuseError;
        } else if (rule && !supported) {
            note = `No roll compensation is published for ${temp}°C for this kit.`;
        } else if (rule) {
            const rate = rule.type === 'percent_per_roll'
                ? `+${rule.value}% per roll already developed`
                : rule.type === 'percent_per_block'
                    ? `${rule.compounding ? 'compounded ' : ''}+${rule.value}% per ${rule.block} rolls already developed`
                    : rule.type === 'linear_seconds_per_block'
                        ? `+${rule.seconds_per_block}s after every ${rule.block} rolls already developed`
                        : perRun
                            ? `+${rule.value}% compounded per previous run`
                            : rule.type === 'seconds_by_roll_index'
                                ? `Printed per-roll time table (${rule.temperature_c || 20}°C)`
                                : `+${(byTemp[key] !== undefined ? byTemp[key] : byTemp[String(Math.round(temp))])}s per ${rule.block} rolls already developed`;
            const rated = rule.rated_rolls ? ` Rated ${rule.rated_rolls} rolls` : '';
            const max = rule.max_rolls && rule.max_rolls !== rule.rated_rolls
                ? ` (up to ${rule.max_rolls} with added time)`
                : '';
            note = `${rate}.${rated}${max}. ${rule.note || ''}`;
            if (developer.volume_rules && rule.volume_ml != null) {
                const how = rule.type === 'percent_per_roll'
                    ? `Add ${rule.value}% per previous roll.`
                    : rule.type === 'linear_seconds_per_block'
                        ? `Add ${rule.seconds_per_block} s after every ${rule.block} rolls.`
                        : rule.type === 'percent_per_block'
                            ? `Add ${rule.value}% after every ${rule.block} rolls.`
                            : `Add ${byTemp[key] !== undefined ? byTemp[key] : byTemp[String(Math.round(temp))]} s after every ${rule.block} rolls.`;
                note = this.rollsDeveloped > 0
                    ? `Roll ${this.rollsDeveloped + 1} in ${volText}. ${how} Use the volume of solution you are reusing.`
                    : 'Fresh solution. Enter the rolls already processed in this solution to adjust for reuse.';
                if (this.developerSelect.value === 'tetenal_c41_kit') {
                    note += ' For mostly ISO 400 or faster films, Tetenal recommends only three runs per litre. One run may include multiple rolls.';
                }
                if (rule.push_capacity_500ml) {
                    note += ` Push ${pushPull}: up to ${rule.push_capacity_500ml} rolls of 135-36 per 500 mL of First Developer.`;
                }
                if (developer.push_pull_sheet) note += ` ${rule.note}`;
            }
        }
        document.getElementById('volume-guidance').textContent = getMinimumConcentrateNote(developer, this.developerSelect.value) || '';
        this.rollsNote.textContent = note;
        this.updateDrawerSummary();
    }

    applyStandardTemperature() {
        const kitTemp = this.getStandardTemperature();
        const film = filmDatabase[this.filmSelect.value];
        const developer = resolveDeveloper(this.developerSelect.value);
        const combo = film && film.developers ? film.developers[this.developerSelect.value] : null;
        const exactRoot = resolveExactSchedule(developer, combo);
        const shift = developer?.temperature_shift_stops?.[this.pushPullSelect.value];
        if (shift) {
            this.temperatureInput.value = String(shift.temperature_c);
            this.temperatureInput.min = this.temperatureInput.max = this.temperatureInput.value;
            this.temperatureInput.disabled = true;
            this.kitTempToggle.style.display = 'none';
            this.updateTemperatureDisplay();
            this.updateProcessNote();
            this.updateRollsUI();
            return;
        }

        if (exactRoot) {
            const temps = getScheduleTemperatures(developer, this.rotary, combo);
            if (temps.length > 0) {
                const fallback = getScheduleDefaultTemperature(developer, this.rotary, combo)
                    ?? (temps.includes(20) ? 20 : kitTemp ?? temps[0]);
                if (this.kitTempToggle) this.kitTempToggle.style.display = 'none';
                this.kitTempOverride = false;
                this.temperatureInput.disabled = temps.length <= 1;
                this.temperatureInput.min = String(Math.min(...temps));
                this.temperatureInput.max = String(Math.max(...temps));
                const current = parseFloat(this.temperatureInput.value);
                if (!temps.some(temp => Math.abs(temp - current) < 1e-9)) {
                    this.temperatureInput.value = String(fallback);
                }
                this.updateTemperatureDisplay();
                this.updateProcessNote();
                this.updateRollsUI();
                this.updateRotaryCompensationUI();
                return;
            }
        }

        if (kitTemp !== null) {
            const table = (developer && developer.temperature_compensation)
                ? Object.keys(developer.temperature_compensation).map(Number).filter(Number.isFinite)
                : [];
            const hasTable = table.length > 1;

            if (this.kitTempToggle) {
                this.kitTempToggle.style.display = hasTable ? 'inline-block' : 'none';
                this.kitTempToggle.classList.toggle('active', hasTable && this.kitTempOverride);
                this.kitTempToggle.textContent = hasTable && this.kitTempOverride
                    ? 'Using kit temperature table'
                    : 'Use kit temperature table';
            }

            if (hasTable && this.kitTempOverride) {
                const min = Math.min(...table);
                const max = Math.max(...table);
                this.temperatureInput.disabled = false;
                this.temperatureInput.min = String(min);
                this.temperatureInput.max = String(max);
                const current = parseFloat(this.temperatureInput.value);
                if (!(current >= min && current <= max)) {
                    this.temperatureInput.value = String(kitTemp);
                }
            } else {
                // Standard practice: the kit temperature is fixed. Lower
                // temperatures are only available through the kit's own table.
                this.temperatureInput.disabled = true;
                this.temperatureInput.min = String(kitTemp);
                this.temperatureInput.max = String(kitTemp);
                this.temperatureInput.value = String(kitTemp);
            }
        } else {
            if (this.kitTempToggle) this.kitTempToggle.style.display = 'none';
            this.kitTempOverride = false;
            const film = filmDatabase[this.filmSelect.value];
            if (film && film.type === 'black_white') {
                this.temperatureInput.disabled = true;
                this.temperatureInput.min = '20';
                this.temperatureInput.max = '20';
                this.temperatureInput.value = '20';
            } else {
                this.temperatureInput.disabled = false;
                this.temperatureInput.min = '15';
                this.temperatureInput.max = '30';
                const current = parseFloat(this.temperatureInput.value);
                if (!(current >= 15 && current <= 30)) {
                    this.temperatureInput.value = '20';
                }
            }
        }

        this.updateTemperatureDisplay();
        this.updateProcessNote();
        this.updateRollsUI();
    }

    async calculate() {
        if (window.developmentTimer?.isAgitationLocked()) return;
        const requestId = ++this.calculationId;
        this.updatePushPullOptions();
        const filmKey = this.filmSelect.value;
        const developerKey = this.developerSelect.value;
        const temperature = parseFloat(this.temperatureInput.value);
        const pushPull = parseFloat(this.pushPullSelect.value);
        const filmForType = filmDatabase[filmKey];

        if (!filmKey || !developerKey) {
            this.showError('Please select both film stock and developer');
            return;
        }

        const crossProcess = getCrossProcessGate(filmForType, this.filmGeneration, this.crossProcessOptInChecked);
        if (crossProcess.error) {
            this.showError(crossProcess.error);
            return;
        }

        if (!Number.isFinite(temperature) || !Number.isInteger(pushPull)) {
            this.showError('Enter a valid temperature and whole-stop push/pull value.');
            return;
        }

        const activeDeveloper = getDeveloperEdition(resolveDeveloper(developerKey), this.editionId);
        const developerForMode = activeDeveloper;
        const comboForMode = filmForType && filmForType.developers ? filmForType.developers[developerKey] : null;
        if (this.rollsDeveloped > 0 && Array.isArray(developerForMode?.one_shot_temperatures_c)) {
            const oneShot = developerForMode.one_shot_temperatures_c.map(Number);
            if (oneShot.some(value => Math.abs(value - temperature) < 1e-9)) {
                this.showError(`${developerForMode.name} is one-shot only at ${temperature}°C; reset the previous-roll count or choose a documented reuse temperature.`);
                return;
            }
        }
        const loadState = getKitLoadState(developerForMode, {
            volumeMl: this.volumeMl,
            rollsDeveloped: this.rollsDeveloped,
            rollsInRun: developerForMode?.load_rules ? this.rollsInRun : 1,
            filmFormat: developerForMode?.load_rules ? this.filmFormat : null,
        });
        if (loadState.error) {
            this.showError(loadState.error);
            return;
        }
        this.loadBandIndex = loadState.required ? loadState.bandIndex : null;
        const rule = getEffectiveRollRule(developerForMode, this.volumeMl, comboForMode, pushPull);
        const invalidReuse = reuseError(rule, this.rollsDeveloped, this.runsInput.valueAsNumber, pushPull);
        if (invalidReuse || (pushPull > 0 && filmForType?.push_restriction)) {
            this.showError(invalidReuse || filmForType.push_restriction);
            return;
        }
        if (filmForType?.type === 'black_white' && !this.tankVolumeInput.validity.valid) {
            this.showError('Enter the total mixed developer in whole mL or clear the field.');
            return;
        }
        if (this.rollsDeveloped > 0 && !this.hasReuseRule) {
            this.showError(`No reuse time at ${temperature}°C. Choose another temperature or reset the batch with fresh solution.`);
            return;
        }
        if (!this.rollsInput.validity.valid) {
            if (this.rollsInput.validity.badInput || this.rollsInput.validity.stepMismatch) {
                this.showError('Enter a whole number of previous rolls.');
            } else {
                this.showError(`Check previous rolls. This batch supports up to ${Number(this.rollsInput.max) + 1} rolls including the next roll.`);
            }
            return;
        }
        const exactRootForMode = resolveExactSchedule(developerForMode, comboForMode);
        if (filmForType && filmForType.type === 'black_white' && !exactRootForMode && Math.abs(temperature - 20) > 1e-9) {
            this.showError('No source-verified temperature table for this black & white combination. Choose 20°C or verify the manufacturer datasheet.');
            return;
        }

        // Both JS and Rust now share full method-aware exact_schedule parity.
        if (window.rustBridge?.isRustBackendAvailable()) {
            try {
                const rustResult = await window.rustBridge.calculateDevelopmentEnhanced(
                    filmKey, developerKey, temperature, pushPull, this.rotary,
                    this.filmGeneration || null, this.crossProcessOptInChecked
                );
                if (requestId !== this.calculationId || window.developmentTimer?.isAgitationLocked()) return;

                if (rustResult?.error) {
                    this.showError(rustResult.error);
                    return;
                }

                if (rustResult) {
                    const developerForAdjust = getDeveloperEdition(resolveDeveloper(developerKey), this.editionId);
                    const ruleForPush = getEffectiveRollRule(developerForAdjust, this.volumeMl, comboForMode, pushPull);
                    if (this.rollsDeveloped > 0 && pushPull !== 0 && (ruleForPush?.not_recommended_with_push || developerForAdjust?.roll_compensation?.not_recommended_with_push)) {
                        this.showError(`${developerForAdjust.name} does not recommend reused/weakened developer with push processing. Use fresh developer or reset the previous-roll count.`);
                        return;
                    }
                    const roll = this.applyRollCompensation(rustResult.time, developerForAdjust, temperature, comboForMode);
                    let adjustedRustTime = roll.time;
                    const agitation = this.applyAgitationAdjustment(adjustedRustTime, filmForType, developerForAdjust);
                    adjustedRustTime = agitation.time;
                    const usesPublishedRotary = this.rotary && !!rustResult.hasMethodSchedule;
                    const rotaryAdjusted = this.rotary && filmForType && filmForType.type === 'black_white' && !usesPublishedRotary;
                    if (rotaryAdjusted) {
                        adjustedRustTime = adjustedRustTime * (1 - this.rotaryCompensation / 100);
                        if (adjustedRustTime * 60 < 60) {
                            this.showError(`Calculated B&W development time is under 1 minute (${Math.round(adjustedRustTime * 60)} s). This is an unsafe extrapolation; check the film/developer manual, temperature and agitation settings.`);
                            return;
                        }
                    }
                    const mixInfo = this.updateMixingUI();
                    if (mixInfo?.d76Boost) {
                        adjustedRustTime *= 1.1;
                    }
                    const shelfInfo = getShelfLifeStatus(developerForAdjust, this.mixedDateInput?.value || '', this.bottleStateSelect?.value || 'full', new Date(), this.rollsDeveloped);
                    if (shelfInfo?.message) {
                        rustResult.shelfLifeWarning = shelfInfo.message;
                    }
                    const highIsoWarn = getHighIsoReuseWarning(filmForType, developerForAdjust, this.rollsDeveloped, this.volumeMl);
                    if (highIsoWarn) {
                        rustResult.warning = rustResult.warning ? `${rustResult.warning} ${highIsoWarn}` : highIsoWarn;
                    }
                    if (loadState.note) {
                        rustResult.warning = rustResult.warning ? `${rustResult.warning} ${loadState.note}` : loadState.note;
                    }
                    rustResult.time = adjustedRustTime;
                    rustResult.timeFormatted = this.formatMinutes(adjustedRustTime);
                    rustResult.rotary = this.rotary;
                    rustResult.rotaryAdjusted = rotaryAdjusted;
                    rustResult.rotaryPercent = this.rotaryCompensation;
                    rustResult.agitationAdjustment = agitation.comp ? agitation.comp.label : null;
                    rustResult.rollCompensation = roll.comp ? roll.comp.label : null;
                    rustResult.kitTemperature = this.getStandardTemperature();
                    rustResult.eiCaveat = comboForMode?.ei_caveat || null;
                    rustResult.volumeNote = this.volumeAdvice(mixInfo);
                    rustResult.shortTimeTip = getShortTimeTip(filmForType, developerKey, adjustedRustTime);
                    const special = filmForType?.developers?.[developerKey]?.special_notes;
                    if (special) rustResult.specialNotes = [special];
                    this.updateResults(rustResult);

                    // Show timer section
                    this.timerSection.style.display = 'block';

                    this.updateProcessTimer(filmKey, developerKey, rustResult.time, temperature, pushPull);
                    return;
                }
            } catch (error) {
                console.warn('⚠️ Rust calculation failed, falling back to JavaScript:', error);
            }
        }

        // Fallback to JavaScript calculation
        const film = filmDatabase[filmKey];
        if (!film) {
            this.showError('Selected film not found in database');
            return;
        }

        const developer = resolveDeveloper(developerKey);
        const baseData = findDeveloperData(film, developerKey);
        if (!baseData) {
            this.showError('This film/developer combination is not in our database');
            return;
        }

        const computed = computeDevelopmentTime({
            film,
            developer,
            baseData,
            temperature,
            pushPull,
            rotary: this.rotary,
            rotaryCompensation: this.rotaryCompensation,
            rollsDeveloped: this.rollsDeveloped,
            previousRuns: this.runsInput.valueAsNumber,
            volumeMl: this.volumeMl,
            globalTemperatureTable: temperatureCompensation,
            allowEstimated: false,
            filmGeneration: this.filmGeneration || null,
            crossProcessOptIn: this.crossProcessOptInChecked,
            rollsInRun: developer?.load_rules ? this.rollsInRun : 1,
            filmFormat: developer?.load_rules ? this.filmFormat : null,
            editionId: developer?.edition_rules ? this.editionId : null,
        });
        if (computed.error) {
            this.showError(computed.error);
            return;
        }
        this.loadBandIndex = computed.load ? computed.load.bandIndex : null;

        let jsFinalTime = computed.time;
        const jsWarning = computed.warning || null;
        const mixInfoJs = this.updateMixingUI();
        if (mixInfoJs?.d76Boost) {
            jsFinalTime *= 1.1;
        }
        const shelfInfoJs = getShelfLifeStatus(developer, this.mixedDateInput?.value || '', this.bottleStateSelect?.value || 'full', new Date(), this.rollsDeveloped);

        this.updateResults({
            time: jsFinalTime,
            temperature: temperature,
            pushPull: pushPull,
            filmType: film.type,
            filmName: film.name,
            developerName: developer.name,
            notes: buildCalculationNotes(film, developer, temperature, pushPull),
            kitTemperature: this.getStandardTemperature(),
            rotary: this.rotary,
            rotaryAdjusted: computed.rotaryAdjusted,
            rotaryPercent: this.rotaryCompensation,
            rollCompensation: computed.roll.comp ? computed.roll.comp.label : null,
            agitationAdjustment: computed.agitation.comp ? computed.agitation.comp.label : null,
            basis: computed.basis || null,
            provenance: computed.source || null,
            eiCaveat: computed.eiCaveat || null,
            volumeNote: this.volumeAdvice(mixInfoJs),
            shortTimeTip: getShortTimeTip(film, developerKey, jsFinalTime),
            shelfLifeWarning: shelfInfoJs?.message || null,
            warning: jsWarning,
            specialNotes: film.developers[developerKey]?.special_notes ? [film.developers[developerKey].special_notes] : []
        });

        // Show timer section
        this.timerSection.style.display = 'block';

        this.updateProcessTimer(filmKey, developerKey, jsFinalTime, temperature, pushPull);
    }

    volumeAdvice(mix) {
        return mix?.adjustmentNote || mix?.warnings.join(' ') || null;
    }

    updateProcessTimer(filmKey, developerKey, developerMinutes, temperature, pushPull = null) {
        if (!window.developmentTimer) return;

        const film = filmDatabase[filmKey];
        const combo = film && film.developers ? film.developers[developerKey] : null;

        if (!film || !combo || !window.processSteps) {
            window.developmentTimer.setDuration(Math.round(developerMinutes * 60));
            return;
        }

        const actualTemperature = temperature != null ? temperature : this.getStandardTemperature();
        const developer = getDeveloperEdition(resolveDeveloper(developerKey), this.editionId);
        const hasKitSteps = !!((film.type !== 'black_white' && developer && developer.process_steps) || film.type === 'black_white');
        if (this.fullKitToggle) {
            this.fullKitToggle.style.display = hasKitSteps ? 'inline-flex' : 'none';
            this.fullKitToggle.classList.toggle('active', hasKitSteps && this.fullKitSteps);
            this.fullKitToggle.textContent = this.fullKitSteps ? 'Full process' : 'Dev only';
            this.fullKitToggle.setAttribute('aria-pressed', String(this.fullKitSteps));
        }
        const useFullKit = hasKitSteps && this.fullKitSteps;
        // Dev only must keep the same kit-specific agitation and drain as the full run.
        const process = window.processSteps.buildKitProcessSteps(film, developer, combo, developerMinutes, {
            temperature: actualTemperature,
            rotary: this.rotary,
            rollsDeveloped: this.rollsDeveloped,
            volumeMl: this.volumeMl,
            includeBwBaths: useFullKit && film.type === 'black_white',
            loadBandIndex: this.loadBandIndex,
        });
        const steps = useFullKit ? process : process.filter(step => step.kind === 'developer').slice(0, 1);
        if (steps.length > 0 && actualTemperature != null) {
            const devStep = steps.find(step => step.kind === 'developer') || steps[0];
            devStep.temperature_c = actualTemperature;
            const effectivePushPull = pushPull != null ? Number(pushPull) : Number(this.pushPullSelect.value);
            const scheduleAgitation = getScheduleAgitation(developer, actualTemperature, this.rotary, combo,
                Number.isInteger(effectivePushPull) ? effectivePushPull : null);
            if (scheduleAgitation) {
                devStep.agitation = scheduleAgitation;
            } else if (film.type === 'black_white' && (this.rotary || !(devStep.agitation?.frequencyMinutes > 0))) {
                // Rotary/continuous processing (and D-96's cine-machine baseline)
                // must not display inversion cues from the manual combo defaults.
                delete devStep.agitation;
                if (this.rotary && !devStep.note) devStep.note = 'Rotary/continuous agitation — follow the processor speed.';
            }
            const drainSeconds = getScheduleDrainSeconds(developer, this.rotary, combo);
            if (drainSeconds > 0) devStep.drain_seconds = drainSeconds;
        }
        window.developmentTimer.setSteps(steps, {
            filmKey,
            developerKey,
            fullKit: useFullKit,
            temperature: actualTemperature != null ? actualTemperature : 20,
            presetAgitation: window.processSteps.agitationFromCombo(combo),
            rotary: this.rotary
        });
    }

    formatMinutes(minutes) {
        return formatMinutesValue(minutes);
    }

    updateResults(results) {
        // Format time as MM:SS from total seconds to avoid a ":60" rollover
        const timeString = this.formatMinutes(results.time);
        results.timeFormatted = timeString;
        
        this.devTimeElement.textContent = timeString;
        this.processWorkspace.hidden = false;
        document.getElementById('dev-summary').hidden = false;
        this.recipeStatus.textContent = '';
        
        // Update time note based on film type and adjustments
        const developerLabel = this.developerSelect.selectedOptions[0]?.textContent || results.developerName;
        let timeNote = `${results.filmName} · ${developerLabel}`;
        const adjustments = [];
        if (results.pushPull !== 0) {
            const pushPullText = results.pushPull > 0 ? `+${results.pushPull}` : results.pushPull;
            adjustments.push(`${pushPullText} stops`);
        }
        if (results.rotaryAdjusted && results.rotaryPercent) {
            adjustments.push(`rotary −${results.rotaryPercent}%`);
        }
        if (results.rollCompensation) {
            adjustments.push(results.rollCompensation);
        }
        if (results.agitationAdjustment) {
            adjustments.push(results.agitationAdjustment);
        }
        if (adjustments.length > 0) {
            timeNote += ` (${adjustments.join(', ')})`;
        }
        this.timeNoteElement.textContent = timeNote;
        
        const developer = resolveDeveloper(this.developerSelect.value);
        // Re-evaluate B&W duration warnings against the final adjusted time so
        // desktop IPC, roll/rotary adjustments and the D-76 boost stay in sync.
        const timeWarnings = getBwTimeWarnings(results.filmType, results.time);
        const baseWarning = stripBwTimeWarnings(results.warning || '');
        const cautions = [[baseWarning, ...timeWarnings].filter(Boolean).join(' '), developer?.temperature_shift_stops?.[results.pushPull]?.note];
        if (this.developerSelect.value === 'kodak_e6_kit') {
            if (results.pushPull === 1) {
                cautions.push('E100 EI 200: 8:00 is a First Developer starting point only. Confirm subsequent baths for your processor before starting.');
            } else if (results.pushPull === 0) {
                cautions.push('TI2443 First Developer: 6:00 is the low end of the 6:00–7:00 starting range.');
            }
        }
        if (developer?.push_pull_sheet && this.volumeMl === 250) cautions.push('250 mL: one 135-36 roll at a time for first use; two rolls developed together require the second-use schedule.');
        if (developer?.roll_compensation?.type === 'compound_percent_per_run' && this.rollsDeveloped) cautions.push(developer.roll_compensation.note);
        results.warning = cautions.filter(Boolean).join(' ') || null;
        results.notes = collectExportNotes(results);
        if (results.volumeNote && !results.notes.includes(results.volumeNote)) results.notes.push(results.volumeNote);
        if (results.provenance) {
            const srcNote = `Source (${results.basis || 'verified'}): ${results.provenance}`;
            if (!results.notes.includes(srcNote)) results.notes.push(srcNote);
        }
        if (results.warning && !results.notes.includes(results.warning)) {
            results.notes.push(results.warning);
        }
        const specialNotes = [...(results.specialNotes || results.special_notes || [])];
        const processNote = filmDatabase[this.filmSelect.value]?.process_note;
        if (processNote && !specialNotes.includes(processNote)) specialNotes.push(processNote);
        if (Array.isArray(specialNotes) && specialNotes.length > 0) {
            for (const note of specialNotes) {
                if (!results.notes.includes(note)) results.notes.push(note);
            }
            if (this.timeNoteElement && !this.safetyCallout) this.timeNoteElement.textContent += ` — ${specialNotes.join(' ')}`;
        }

        // Update provenance trust badge
        if (this.provenanceBadge) {
            const badge = getProvenanceBadge(results.basis, results.filmType);
            this.provenanceBadge.textContent = badge.label;
            this.provenanceBadge.className = `provenance-badge ${badge.tier}`;
            this.provenanceBadge.style.display = 'inline-flex';
        }

        // Update prominent safety/EI/volume callout banner
        if (this.safetyCallout) {
            const items = [];
            if (results.eiCaveat) items.push(results.eiCaveat);
            if (results.shelfLifeWarning) items.push(`Shelf life: ${results.shelfLifeWarning}`);
            if (results.warning) items.push(`Caution: ${results.warning}`);
            if (results.shortTimeTip) items.push(`Tip: ${results.shortTimeTip}`);
            if (results.volumeNote) items.push(results.volumeNote);
            if (results.filmType !== 'slide') {
                for (const note of specialNotes) items.push(note);
            } else if (results.pushPull && specialNotes.some(note => /Velvia/i.test(note))) {
                items.push('Pushing Velvia can shift colours.');
            }
            if (items.length > 0) {
                this.safetyCallout.innerHTML = items
                    .map(text => `<div class="safety-callout-item">${escapeHtml(text)}</div>`)
                    .join('');
                this.safetyCallout.style.display = 'block';
            } else {
                this.safetyCallout.innerHTML = '';
                this.safetyCallout.style.display = 'none';
            }
        }

        // Show export section and store results for export
        this.exportSection.style.display = 'flex';
        this.lastCalculationResult = results;
    }

    setExportFeedback(text, { success = false, error = false, duration = 2000 } = {}) {
        if (this.exportResetTimer) {
            clearTimeout(this.exportResetTimer);
            this.exportResetTimer = null;
        }
        this.exportBtn.textContent = text;
        this.exportBtn.classList.toggle('is-exported', success);
        this.exportBtn.style.borderColor = error ? 'var(--error)' : '';
        this.exportResetTimer = setTimeout(() => {
            this.exportResetTimer = null;
            this.exportBtn.textContent = 'Export';
            this.exportBtn.classList.remove('is-exported');
            this.exportBtn.style.borderColor = '';
        }, duration);
    }

    async exportResults() {
        if (!this.lastCalculationResult) {
            this.setExportFeedback('Calculate first', { duration: 1600 });
            return;
        }

        try {
            const format = this.exportFormatSelect.value;
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
            const filename = `darkroom-calculation-${timestamp}.${format}`;
            
            const result = await window.rustBridge.exportCalculationEnhanced(
                this.lastCalculationResult,
                format,
                filename
            );
            
            console.log('✅ Export successful:', result);

            // Show success message and expose the destination/result via tooltip
            if (typeof result === 'string') this.exportBtn.title = result;
            this.setExportFeedback('Exported', { success: true });
            
        } catch (error) {
            console.error('❌ Export failed:', error);
            this.setExportFeedback('Export failed', { error: true });
        }
    }

    showError(message) {
        this.recipeStatus.textContent = '';
        this.processWorkspace.hidden = !message;
        document.getElementById('dev-summary').hidden = true;
        window.developmentTimer?.setSteps([], null);
        this.devTimeElement.textContent = 'Error';
        this.timeNoteElement.textContent = message;
        if (this.provenanceBadge) this.provenanceBadge.style.display = 'none';
        if (this.safetyCallout) {
            this.safetyCallout.innerHTML = '';
            this.safetyCallout.style.display = 'none';
        }

        // Hide timer and export sections; do not leave a stale result exportable.
        this.timerSection.style.display = 'none';
        this.exportSection.style.display = 'none';
        this.lastCalculationResult = null;
    }
}

// Initialize calculator when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    window.calculator = new DevelopmentCalculator();
});
