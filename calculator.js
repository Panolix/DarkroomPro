import {
    escapeHtml,
    resolveDeveloper as resolveDeveloperFromDb,
    findDeveloperData,
    getStandardTemperature,
    resolveExactSchedule,
    getScheduleAgitation,
    getScheduleTemperatures,
    getScheduleDefaultTemperature,
    getScheduleDrainSeconds,
    computeDevelopmentTime,
    getEffectiveRollRule,
    getRollCompensation as getRollCompensationFor,
    applyRollCompensation as applyRollCompensationFor,
    getMinimumConcentrateNote,
    getHighIsoReuseWarning,
    getShortTimeTip,
    getProvenanceBadge,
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
        this.lastDeveloperInfoKey = null;
        this.kitTempOverride = false;
        try {
            this.rotary = localStorage.getItem('darkroompro.process.rotary') === 'rotary';
        } catch (error) {
            this.rotary = false;
        }
        if (this.agitationMethodSelect) {
            this.agitationMethodSelect.value = this.rotary ? 'rotary' : 'inversion';
        }
        try {
            const storedCompensation = parseInt(localStorage.getItem('darkroompro.process.rotaryCompensation') || '0', 10);
            this.rotaryCompensation = Number.isFinite(storedCompensation)
                ? Math.min(35, Math.max(0, storedCompensation))
                : 15;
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
            const storedTank = parseInt(localStorage.getItem('darkroompro.mixing.tankVolumeMl') || '300', 10);
            this.tankVolumeMl = Number.isFinite(storedTank) && storedTank >= 100 ? storedTank : 300;
        } catch (error) {
            this.tankVolumeMl = 300;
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
        if (this.tankVolumeInput) this.tankVolumeInput.value = String(this.tankVolumeMl);
        if (this.rollsInTankSelect) this.rollsInTankSelect.value = String(this.rollsInTank);

        // Wait for database to load
        this.waitForDatabase();
    }
    
    waitForDatabase() {
        let attempts = 0;
        const maxAttempts = 30; // Wait up to 15 seconds
        
        const checkDatabase = () => {
            attempts++;
            const dbReady = window.rustBridge?.isDatabaseReady() || 
                           Object.keys(filmDatabase).length > 0 ||
                           Object.keys(window.filmDatabase || {}).length > 0;
            
            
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
        this.processNote = document.getElementById('process-note');
        this.rotaryCompensationGroup = document.getElementById('rotary-compensation-group');
        this.rotaryCompensationInput = document.getElementById('rotary-compensation');
        this.rollsInput = document.getElementById('rolls-developed');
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
        
        // Result elements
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
        this.calculateBtn.addEventListener('click', () => this.calculate());
        this.exportBtn.addEventListener('click', () => this.exportResults());
        this.filmSelect.addEventListener('change', () => this.updateFilmInfo());
        this.developerSelect.addEventListener('change', () => this.updateDeveloperInfo());
        let temperatureCalcTimer = null;
        this.temperatureInput.addEventListener('input', () => {
            this.updateTemperatureDisplay();
            this.updateRollsUI();
            if (temperatureCalcTimer) clearTimeout(temperatureCalcTimer);
            const value = parseFloat(this.temperatureInput.value);
            const min = parseFloat(this.temperatureInput.min);
            const max = parseFloat(this.temperatureInput.max);
            const inRange = Number.isFinite(value) &&
                !(Number.isFinite(min) && value < min) &&
                !(Number.isFinite(max) && value > max);
            if (inRange && this.filmSelect.value && this.developerSelect.value) {
                temperatureCalcTimer = setTimeout(() => {
                    temperatureCalcTimer = null;
                    this.calculate();
                }, 350);
            }
        });
        this.agitationMethodSelect.addEventListener('change', () => this.setAgitationMethod(this.agitationMethodSelect.value));
        this.rotaryCompensationInput.addEventListener('change', () => this.setRotaryCompensation(this.rotaryCompensationInput.value));
        this.kitTempToggle.addEventListener('click', () => this.toggleKitTempOverride());
        this.rollsInput.addEventListener('change', () => this.setRollsDeveloped(this.rollsInput.value));
        this.rollsReset.addEventListener('click', () => this.setRollsDeveloped(0));
        if (this.volumeSelect) {
            this.volumeSelect.addEventListener('change', () => this.setWorkingVolume(this.volumeSelect.value));
        }
        if (this.tankVolumeInput) {
            this.tankVolumeInput.addEventListener('change', () => {
                const v = Math.max(100, Math.min(2000, parseInt(this.tankVolumeInput.value, 10) || 300));
                this.tankVolumeMl = v;
                this.tankVolumeInput.value = String(v);
                try { localStorage.setItem('darkroompro.mixing.tankVolumeMl', String(v)); } catch (e) {}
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
                        this.lastCalculationResult.temperature
                    );
                }
            });
        }
        
        this.pushPullSelect.addEventListener('change', () => {
            const dev = resolveDeveloper(this.developerSelect.value);
            const shift = dev?.temperature_shift_stops?.[this.pushPullSelect.value];
            if (shift && shift.temperature_c != null) {
                this.temperatureInput.value = String(shift.temperature_c);
                this.updateTemperatureDisplay();
                this.updateRollsUI();
            } else {
                this.applyStandardTemperature();
            }
        });

        // Auto-calculate when inputs change
        [this.filmSelect, this.developerSelect, this.temperatureInput, this.pushPullSelect].forEach(element => {
            element.addEventListener('change', () => {
                if (this.filmSelect.value && this.developerSelect.value) {
                    this.calculate();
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
            this.updateRotaryCompensationUI();
            return;
        }

        const film = filmDatabase[filmKey];
        if (!film) {
            this.filmDetailsElement.textContent = 'Film information not available';
            this.updateDeveloperOptions([]);
            this.updateDeveloperInfo();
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
        this.applyStandardTemperature();
        this.updateDeveloperInfo();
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
            this.developerSelect.innerHTML = '<option value="">Select film first...</option>';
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
                return { devKey, label: `${developer.name}${dilution}` };
            })
            .filter(Boolean)
            .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));

        devOptions.forEach(({ devKey, label }) => {
            const option = document.createElement('option');
            option.value = devKey; // Keep original key for calculation
            option.textContent = label;
            this.developerSelect.appendChild(option);
        });

        if (previousSelection && Array.from(this.developerSelect.options).some(option => option.value === previousSelection)) {
            this.developerSelect.value = previousSelection;
        }

    }

    updateDeveloperInfo() {
        const developerKey = this.developerSelect.value;
        if (developerKey && developerKey === this.lastDeveloperInfoKey) return;
        this.lastDeveloperInfoKey = developerKey || null;
        this.kitTempOverride = false;
        this.rollsDeveloped = developerKey ? (this.rollsByDeveloper[developerKey] || 0) : 0;
        const selectedDev = developerKey ? resolveDeveloper(developerKey) : null;
        this.volumeMl = selectedDev?.volume_rules
            ? (this.volumeByDeveloper[developerKey] || selectedDev.default_volume_ml || 1000)
            : null;
        this.updateVolumeUI();
        this.updateMixingUI();
        this.loadShelfLifeState();
        this.applyStandardTemperature();
        this.updatePushPullOptions();
        if (!developerKey) {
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
            ? `${kit.capacity_rolls} rolls per ${kit.volume_ml / 1000} L kit`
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
                        <span class="char-value">Stock: ${escapeHtml(developer.stock_life_months || 'N/A')} months, Working: ${escapeHtml(developer.working_life_hours || 'N/A')} hours</span>
                    </div>
                </div>
                
                ${developer.safety_notes ? `
                    <div class="safety-warning">
                        <span class="safety-icon">⚠️</span>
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
        this.tempDisplayElement.textContent = `${temp}°C`;

        const film = filmDatabase[this.filmSelect.value];
        const developer = resolveDeveloper(this.developerSelect.value);
        const combo = film && film.developers ? film.developers[this.developerSelect.value] : null;
        const exactRoot = resolveExactSchedule(developer, combo);
        if (exactRoot) {
            const temps = getScheduleTemperatures(developer, this.rotary, combo);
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
        const hasPublishedRotary = !!exactRoot?.methods?.rotary;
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

    updatePushPullOptions() {
        const film = filmDatabase[this.filmSelect.value];
        const combo = film && film.developers ? film.developers[this.developerSelect.value] : null;
        const isBlackWhite = !!film && film.type === 'black_white';
        const isColor = !!film && !isBlackWhite;
        const fields = film && film.type === 'color_negative'
            ? { '1': 'push_1_stop_dev_time', '2': 'push_2_stop_dev_time', '3': 'push_3_stop_dev_time', '-1': 'pull_1_stop_dev_time', '-2': 'pull_2_stop_dev_time' }
            : { '1': 'push_1_stop_first_dev_time', '2': 'push_2_stop_first_dev_time', '3': 'push_3_stop_first_dev_time', '-1': 'pull_1_stop_first_dev_time', '-2': 'pull_2_stop_first_dev_time' };

        [...this.pushPullSelect.options].forEach(option => {
            const baseLabel = this.pushPullLabels[option.value] || option.textContent;
            const value = parseInt(option.value, 10);
            if (!isColor || value === 0 || !combo) {
                option.disabled = false;
                option.textContent = baseLabel;
                return;
            }
            const field = fields[option.value];
            const available = !!field && combo[field] != null;
            option.disabled = !available;
            option.textContent = available ? baseLabel : `${baseLabel} — not published`;
        });

        const selected = this.pushPullSelect.selectedOptions[0];
        if (selected && selected.disabled) {
            this.pushPullSelect.value = '0';
        }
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

        if (film && film.type === 'black_white' && this.rotary) {
            if (exactRoot?.methods?.rotary) {
                notes.push('Using published rotary-tube schedule from manufacturer datasheet (no extra percentage override applied).');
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

        this.processNote.textContent = notes.join(' ');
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
        const developer = resolveDeveloper(this.developerSelect.value);
        const rule = getEffectiveRollRule(developer, this.volumeMl);
        if (rule && this.rollsDeveloped > Math.max(0, (rule.max_rolls || 30) - 1)) {
            this.rollsDeveloped = Math.max(0, (rule.max_rolls || 30) - 1);
        }
        this.updateRollsUI();
        if (this.filmSelect.value && this.developerSelect.value) {
            this.calculate();
        }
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
        if (this.bottleStateSelect) this.bottleStateSelect.value = (entry && entry.state) || 'full';
        this.updateShelfLifeUI();
    }

    updateShelfLifeUI() {
        if (!this.shelfLifeNote) return;
        const key = this.developerSelect.value;
        const developer = resolveDeveloper(key);
        const date = this.mixedDateInput ? this.mixedDateInput.value : '';
        const state = this.bottleStateSelect ? this.bottleStateSelect.value : 'full';
        if (this.mixedDateClear) this.mixedDateClear.style.display = date ? 'inline-block' : 'none';
        const info = getShelfLifeStatus(developer, date, state);
        if (!info) {
            this.shelfLifeNote.textContent = '';
            this.shelfLifeNote.className = 'shelf-life-note';
            return;
        }
        this.shelfLifeNote.textContent = info.message ? `${info.label} — ${info.message}` : info.label;
        this.shelfLifeNote.className = `shelf-life-note ${info.status}`;
    }

    updateMixingUI() {
        if (!this.bwMixingRow || !this.mixingNote) return;
        const film = filmDatabase[this.filmSelect.value];
        const developerKey = this.developerSelect.value;
        const developer = resolveDeveloper(developerKey);
        const combo = film && film.developers ? film.developers[developerKey] : null;
        const isBw = !!(film && film.type === 'black_white' && developer);
        this.bwMixingRow.style.display = isBw ? 'flex' : 'none';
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
            return null;
        }
        const baseText = mix.isStock
            ? `Mix: ${mix.totalMl} mL stock (full strength, ${mix.rollsInTank} roll${mix.rollsInTank === 1 ? '' : 's'}).`
            : `Mix: ${mix.concentrateMl} mL concentrate + ${mix.waterMl} mL water = ${mix.totalMl} mL (${mix.ratioLabel}).`;
        this.mixingNote.textContent = mix.warnings.length > 0
            ? `${baseText} ${mix.warnings.join(' ')}`
            : baseText;
        this.mixingNote.className = mix.warnings.length > 0 ? 'mixing-note warn' : 'mixing-note';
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
            const label = rules[String(ml)].label ? ` — ${rules[String(ml)].label}` : '';
            option.textContent = (ml >= 1000 ? `${ml / 1000} L` : `${ml} mL`) + label;
            this.volumeSelect.appendChild(option);
        });
        const chosen = this.volumeMl && keys.includes(this.volumeMl)
            ? this.volumeMl
            : (developer.default_volume_ml || keys[0]);
        this.volumeMl = chosen;
        this.volumeSelect.value = String(chosen);
        this.volumeGroup.style.display = 'block';
    }

    setRollsDeveloped(value) {
        const film = filmDatabase[this.filmSelect.value];
        const developer = resolveDeveloper(this.developerSelect.value);
        const combo = film && film.developers ? film.developers[this.developerSelect.value] : null;
        const rule = getEffectiveRollRule(developer, this.volumeMl, combo);
        if (!rule) {
            this.rollsDeveloped = 0;
            this.updateRollsUI();
            return;
        }

        const max = Math.max(0, (rule.max_rolls || 30) - 1);
        const rolls = Math.max(0, Math.min(max, parseInt(value, 10) || 0));
        this.rollsDeveloped = rolls;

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
        return getRollCompensationFor(developer, this.rollsDeveloped, temperature, this.volumeMl, baseData);
    }

    applyRollCompensation(minutes, developer, temperature, baseData = null) {
        return applyRollCompensationFor(minutes, developer, this.rollsDeveloped, temperature, this.volumeMl, baseData);
    }

    updateRollsUI() {
        if (!this.rollsInput) return;

        const film = filmDatabase[this.filmSelect.value];
        const developer = resolveDeveloper(this.developerSelect.value);
        const combo = film && film.developers ? film.developers[this.developerSelect.value] : null;
        const rule = getEffectiveRollRule(developer, this.volumeMl, combo);
        const temp = parseFloat(this.temperatureInput.value);
        const key = String(Math.round(temp * 10) / 10);
        const byTemp = rule && rule.seconds_by_temperature ? rule.seconds_by_temperature : null;
        const hasTempRule = !!(byTemp && (byTemp[key] !== undefined || byTemp[String(Math.round(temp))] !== undefined));
        const hasRollTable = !!(rule && rule.type === 'seconds_by_roll_index' &&
            (rule.temperature_c == null || Math.abs(Number(rule.temperature_c) - temp) < 1e-9));
        const supported = !!rule && (rule.type === 'percent_per_roll' || rule.type === 'compound_percent_per_block' || hasTempRule || hasRollTable);

        this.rollsInput.disabled = !supported;
        this.rollsInput.max = String(rule ? Math.max(0, (rule.max_rolls || 30) - 1) : 0);
        this.rollsInput.value = supported ? String(this.rollsDeveloped) : '0';
        this.rollsReset.style.display = supported && this.rollsDeveloped > 0 ? 'inline-block' : 'none';
        const kit = developer && developer.kit_mixing;
        const volText = rule && rule.volume_ml ? (rule.volume_ml >= 1000 ? `${rule.volume_ml / 1000} L` : `${rule.volume_ml} mL`) : 'L';
        if (rule && rule.rated_rolls && rule.max_rolls && rule.rated_rolls !== rule.max_rolls) {
            this.batchCapacity.textContent = `${rule.rated_rolls} rated, ${rule.max_rolls} max per ${volText}`;
        } else if (rule && rule.max_rolls) {
            this.batchCapacity.textContent = `${rule.max_rolls} rolls per ${volText}`;
        } else if (kit) {
            this.batchCapacity.textContent = `${kit.capacity_rolls} rolls per ${kit.volume_ml / 1000} L kit`;
        } else {
            this.batchCapacity.textContent = developer && developer.capacity_rolls_per_liter
                ? `${developer.capacity_rolls_per_liter} rolls/L`
                : 'Not published';
        }

        let note = '';
        if (developer && !rule) {
            note = 'No published roll-count compensation for this developer; use it one-shot or follow its replenishment guidance.';
        } else if (developer && !supported) {
            note = `No roll compensation is published for ${temp}°C for this kit.`;
        } else if (rule) {
            const rate = rule.type === 'percent_per_roll'
                ? `+${rule.value}% per roll already developed`
                : rule.type === 'compound_percent_per_block'
                    ? `+${rule.value}% (compounded) per ${rule.block} rolls already developed`
                    : rule.type === 'seconds_by_roll_index'
                        ? `Printed per-roll time table (${rule.temperature_c || 20}°C)`
                        : `+${(byTemp[key] !== undefined ? byTemp[key] : byTemp[String(Math.round(temp))])}s per ${rule.block} rolls already developed`;
            const rated = rule.rated_rolls ? ` Rated ${rule.rated_rolls} rolls` : '';
            const max = rule.max_rolls && rule.max_rolls !== rule.rated_rolls
                ? ` (up to ${rule.max_rolls} with added time)`
                : '';
            note = `${rate}.${rated}${max}. ${rule.note || ''}`;
        }
        const minConc = getMinimumConcentrateNote(developer, this.developerSelect.value);
        if (minConc) {
            note = note ? `${note} ${minConc}` : minConc;
        }
        this.rollsNote.textContent = note;
    }

    applyStandardTemperature() {
        const kitTemp = this.getStandardTemperature();
        const film = filmDatabase[this.filmSelect.value];
        const developer = resolveDeveloper(this.developerSelect.value);
        const combo = film && film.developers ? film.developers[this.developerSelect.value] : null;
        const exactRoot = resolveExactSchedule(developer, combo);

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
            const hasTable = table.length > 0;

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
        const filmKey = this.filmSelect.value;
        const developerKey = this.developerSelect.value;
        const temperature = parseFloat(this.temperatureInput.value);
        const pushPull = parseFloat(this.pushPullSelect.value);
        const filmForType = filmDatabase[filmKey];

        if (!filmKey || !developerKey) {
            this.showError('Please select both film stock and developer');
            return;
        }

        if (!Number.isFinite(temperature) || !Number.isInteger(pushPull)) {
            this.showError('Enter a valid temperature and whole-stop push/pull value.');
            return;
        }

        const developerForMode = resolveDeveloper(developerKey);
        const comboForMode = filmForType && filmForType.developers ? filmForType.developers[developerKey] : null;
        const exactRootForMode = resolveExactSchedule(developerForMode, comboForMode);
        if (filmForType && filmForType.type === 'black_white' && !exactRootForMode && Math.abs(temperature - 20) > 1e-9) {
            this.showError('No source-verified temperature table for this black & white combination. Choose 20°C or verify the manufacturer datasheet.');
            return;
        }

        // Both JS and Rust now share full method-aware exact_schedule parity.
        if (window.rustBridge?.isRustBackendAvailable()) {
            try {
                const rustResult = await window.rustBridge.calculateDevelopmentEnhanced(
                    filmKey, developerKey, temperature, pushPull, this.rotary
                );

                if (rustResult) {
                    const developerForAdjust = resolveDeveloper(developerKey);
                    if (this.rollsDeveloped > 0 && pushPull !== 0 && developerForAdjust?.roll_compensation?.not_recommended_with_push) {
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
                        adjustedRustTime = Math.max(0.1, adjustedRustTime * (1 - this.rotaryCompensation / 100));
                    }
                    const mixInfo = this.updateMixingUI();
                    if (mixInfo?.d76TwoRollBoost) {
                        adjustedRustTime *= 1.1;
                        rustResult.warning = rustResult.warning
                            ? `${rustResult.warning} Kodak J-78: +10% applied for 2 rolls in ~473 mL D-76 1+1.`
                            : 'Kodak J-78: +10% applied for 2 rolls in ~473 mL D-76 1+1.';
                    }
                    const shelfInfo = getShelfLifeStatus(developerForAdjust, this.mixedDateInput?.value || '', this.bottleStateSelect?.value || 'full');
                    if (shelfInfo && (shelfInfo.status === 'soon' || shelfInfo.status === 'expired')) {
                        rustResult.shelfLifeWarning = shelfInfo.message;
                    }
                    const highIsoWarn = getHighIsoReuseWarning(filmForType, developerForAdjust, this.rollsDeveloped, this.volumeMl);
                    if (highIsoWarn) {
                        rustResult.warning = rustResult.warning ? `${rustResult.warning} ${highIsoWarn}` : highIsoWarn;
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
                    rustResult.volumeNote = getMinimumConcentrateNote(developerForAdjust, developerKey);
                    rustResult.shortTimeTip = getShortTimeTip(filmForType, developerKey, adjustedRustTime);
                    const special = filmForType?.developers?.[developerKey]?.special_notes;
                    if (special) rustResult.specialNotes = [special];
                    this.updateResults(rustResult);

                    // Show timer section
                    this.timerSection.style.display = 'block';

                    this.updateProcessTimer(filmKey, developerKey, rustResult.time, temperature);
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
            volumeMl: this.volumeMl,
            globalTemperatureTable: temperatureCompensation,
            allowEstimated: false,
        });
        if (computed.error) {
            this.showError(computed.error);
            return;
        }

        let jsFinalTime = computed.time;
        let jsWarning = computed.warning || null;
        const mixInfoJs = this.updateMixingUI();
        if (mixInfoJs?.d76TwoRollBoost) {
            jsFinalTime *= 1.1;
            const d76Note = 'Kodak J-78: +10% applied for 2 rolls in ~473 mL D-76 1+1.';
            jsWarning = jsWarning ? `${jsWarning} ${d76Note}` : d76Note;
        }
        const shelfInfoJs = getShelfLifeStatus(developer, this.mixedDateInput?.value || '', this.bottleStateSelect?.value || 'full');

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
            volumeNote: getMinimumConcentrateNote(developer, developerKey),
            shortTimeTip: getShortTimeTip(film, developerKey, jsFinalTime),
            shelfLifeWarning: (shelfInfoJs && (shelfInfoJs.status === 'soon' || shelfInfoJs.status === 'expired')) ? shelfInfoJs.message : null,
            warning: jsWarning,
            specialNotes: film.developers[developerKey]?.special_notes ? [film.developers[developerKey].special_notes] : []
        });

        // Show timer section
        this.timerSection.style.display = 'block';

        this.updateProcessTimer(filmKey, developerKey, jsFinalTime, temperature);
    }

    updateProcessTimer(filmKey, developerKey, developerMinutes, temperature) {
        if (!window.developmentTimer) return;

        const film = filmDatabase[filmKey];
        const combo = film && film.developers ? film.developers[developerKey] : null;

        if (!film || !combo || !window.processSteps) {
            window.developmentTimer.setDuration(Math.round(developerMinutes * 60));
            return;
        }

        const actualTemperature = temperature != null ? temperature : this.getStandardTemperature();
        const developer = resolveDeveloper(developerKey);
        const hasKitSteps = !!((film.type !== 'black_white' && developer && developer.process_steps) || film.type === 'black_white');
        if (this.fullKitToggle) {
            this.fullKitToggle.style.display = hasKitSteps ? 'inline-block' : 'none';
            this.fullKitToggle.classList.toggle('active', hasKitSteps && this.fullKitSteps);
            this.fullKitToggle.textContent = film.type === 'black_white'
                ? (this.fullKitSteps ? 'Full bath sequence: ON' : 'Developer only')
                : (this.fullKitSteps ? 'Full kit baths: ON' : 'Developer only');
        }
        const useFullKit = hasKitSteps && this.fullKitSteps && typeof window.processSteps.buildKitProcessSteps === 'function';
        const steps = useFullKit
            ? window.processSteps.buildKitProcessSteps(film, developer, combo, developerMinutes, {
                temperature: actualTemperature,
                rotary: this.rotary,
                rollsDeveloped: this.rollsDeveloped,
                volumeMl: this.volumeMl,
                includeBwBaths: film.type === 'black_white',
            })
            : window.processSteps.buildPresetSteps(film, combo, developerMinutes);
        if (steps.length > 0 && actualTemperature != null) {
            const devStep = steps.find(step => step.kind === 'developer') || steps[0];
            devStep.temperature_c = actualTemperature;
            const exactRoot = resolveExactSchedule(developer, combo);
            const scheduleAgitation = getScheduleAgitation(developer, actualTemperature, this.rotary, combo);
            if (scheduleAgitation) {
                devStep.agitation = scheduleAgitation;
            } else if (exactRoot && !useFullKit) {
                delete devStep.agitation;
            }
            const drainSeconds = getScheduleDrainSeconds(developer, this.rotary, combo);
            if (drainSeconds > 0) devStep.drain_seconds = drainSeconds;
        }
        window.developmentTimer.setSteps(steps, {
            filmKey,
            developerKey,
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
        
        // Update time note based on film type and adjustments
        let timeNote = `${results.filmName} in ${results.developerName}`;
        const colorLabel = results.filmType === 'color_negative'
            ? 'C-41 Developer'
            : results.filmType === 'slide' ? 'E-6 First Developer' : null;
        if (colorLabel) {
            timeNote += ` (${colorLabel} @ ${results.temperature}°C)`;
        }

        const adjustments = [];
        if (results.filmType === 'black_white' && results.temperature !== 20) {
            adjustments.push(`${results.temperature}°C`);
        }
        if (results.pushPull !== 0) {
            const pushPullText = results.pushPull > 0 ? `+${results.pushPull}` : results.pushPull;
            adjustments.push(`${pushPullText} stops`);
        }
        if (results.rotaryAdjusted) {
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
        
        // Add animation to updated cards
        document.querySelectorAll('.result-card').forEach(card => {
            card.classList.add('updated');
            setTimeout(() => card.classList.remove('updated'), 500);
        });
        
        results.notes = collectExportNotes(results);
        if (results.provenance) {
            const srcNote = `Source (${results.basis || 'verified'}): ${results.provenance}`;
            if (!results.notes.includes(srcNote)) results.notes.push(srcNote);
        }
        if (results.warning && !results.notes.includes(results.warning)) {
            results.notes.push(results.warning);
            if (this.timeNoteElement) this.timeNoteElement.textContent += ` — ${results.warning}`;
        } else if (results.filmType === 'black_white' && Number.isFinite(results.time) && results.time < 5) {
            const shortWarning = 'Short development time: manufacturer sources caution that times under 5 minutes may give uneven development. Monitor and verify uniformity.';
            if (!results.notes.includes(shortWarning)) results.notes.push(shortWarning);
            if (this.timeNoteElement) this.timeNoteElement.textContent += ` — ${shortWarning}`;
        }
        const specialNotes = results.specialNotes || results.special_notes || [];
        if (Array.isArray(specialNotes) && specialNotes.length > 0) {
            for (const note of specialNotes) {
                if (!results.notes.includes(note)) results.notes.push(note);
            }
            if (this.timeNoteElement) this.timeNoteElement.textContent += ` — ${specialNotes.join(' ')}`;
        }

        // Update provenance trust badge
        if (this.provenanceBadge) {
            const badge = getProvenanceBadge(results.basis);
            this.provenanceBadge.textContent = badge.label;
            this.provenanceBadge.className = `provenance-badge ${badge.tier}`;
            this.provenanceBadge.style.display = 'inline-block';
        }

        // Update prominent safety/EI/volume callout banner
        if (this.safetyCallout) {
            const items = [];
            if (results.eiCaveat) items.push(`EI Caveat: ${results.eiCaveat}`);
            if (results.shelfLifeWarning) items.push(`Shelf life: ${results.shelfLifeWarning}`);
            if (results.warning) items.push(`Caution: ${results.warning}`);
            if (results.shortTimeTip) items.push(`Tip: ${results.shortTimeTip}`);
            if (results.volumeNote) items.push(`Volume: ${results.volumeNote}`);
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
        this.exportSection.style.display = 'block';
        this.lastCalculationResult = results;
    }

    async exportResults() {
        if (!this.lastCalculationResult) {
            this.exportBtn.textContent = 'Calculate first';
            setTimeout(() => { this.exportBtn.textContent = 'Export Results'; }, 1600);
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
            const originalText = this.exportBtn.textContent;
            this.exportBtn.textContent = 'Exported!';
            this.exportBtn.style.backgroundColor = 'var(--success)';
            
            setTimeout(() => {
                this.exportBtn.textContent = originalText;
                this.exportBtn.style.backgroundColor = '';
            }, 2000);
            
        } catch (error) {
            console.error('❌ Export failed:', error);
            const originalText = this.exportBtn.textContent;
            this.exportBtn.textContent = 'Export failed';
            this.exportBtn.style.borderColor = 'var(--error)';
            setTimeout(() => {
                this.exportBtn.textContent = originalText;
                this.exportBtn.style.borderColor = '';
            }, 2000);
        }
    }

    showError(message) {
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