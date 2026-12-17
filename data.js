// Film Development Database - Complete Professional Database
window.filmDatabase = {};
window.developerDatabase = {};
window.temperatureCompensation = {};
window.agitationPatterns = {};
window.processes = {};

// Also keep local references
let filmDatabase = window.filmDatabase;
let developerDatabase = window.developerDatabase;
let temperatureCompensation = window.temperatureCompensation;
let agitationPatterns = window.agitationPatterns;
let processes = window.processes;

// Mirror of complete_database.json's global temperature_compensation table
// (Ilford conversion chart), used only if the database fails to load.
const FALLBACK_TEMPERATURE_COMPENSATION = {
    15: 1.64, 16: 1.49, 17: 1.35, 18: 1.22, 19: 1.1,
    20: 1.0, 21: 0.91, 22: 0.82, 23: 0.74, 24: 0.67,
    25: 0.61, 26: 0.55, 27: 0.5, 28: 0.45, 29: 0.41, 30: 0.37
};

// Minimal but functional last-resort data set so the calculator still works if
// both the Rust backend and the web fetch fail.
function fallbackDatabase() {
    return {
        films: {
            'kodak_tri_x_400': {
                name: 'Kodak Tri-X 400',
                manufacturer: 'Kodak',
                iso: 400,
                type: 'black_white',
                description: 'Classic high-speed black and white film',
                grain: 'classic',
                contrast: 'medium',
                best_uses: ['street', 'documentary'],
                alternative_names: [],
                current_production: true,
                developers: {
                    'kodak_d76_stock': {
                        dilution: 'stock',
                        time_minutes: 8.0,
                        temperature_c: 20,
                        agitation_initial_seconds: 30,
                        agitation_interval_seconds: 10,
                        agitation_frequency_minutes: 1,
                        source: 'Built-in fallback data',
                        source_url: '',
                        verified_date: ''
                    }
                }
            }
        },
        developers: {
            'kodak_d76': {
                name: 'Kodak D-76',
                manufacturer: 'Kodak',
                type: 'black_white',
                film_types: ['black_white'],
                description: 'Classic fine-grain solvent developer.',
                characteristics: 'fine grain, standard contrast',
                dilutions: {
                    stock: { ratio: '1:0', description: 'Stock (undiluted)' }
                },
                temperature_compensation: FALLBACK_TEMPERATURE_COMPENSATION
            }
        },
        temperature_compensation: FALLBACK_TEMPERATURE_COMPENSATION,
        agitation_patterns: {},
        processes: {},
    };
}

function applyDatabase(data) {
    filmDatabase = window.filmDatabase = data.films || {};
    developerDatabase = window.developerDatabase = data.developers || {};
    temperatureCompensation = window.temperatureCompensation =
        data.temperature_compensation || FALLBACK_TEMPERATURE_COMPENSATION;
    agitationPatterns = window.agitationPatterns = data.agitation_patterns || {};
    processes = window.processes = data.processes || {};
}

// Load the complete database
window.loadDatabase = async function loadDatabase() {
    try {
        let data = null;

        if (window.rustBridge && window.rustBridge.isDesktop) {
            console.log('🦀 Loading database from Rust backend...');
            data = await window.rustBridge.whenDatabaseReady();
            if (data) {
                console.log('✅ Database loaded from Rust backend');
            } else {
                console.warn('⚠️ Rust backend unavailable, using fetch fallback');
            }
        }

        if (!data) {
            console.log('🌐 Loading database from web fetch...');
            const response = await fetch('./complete_database.json');
            if (!response.ok) {
                throw new Error(`Database request failed with HTTP ${response.status}`);
            }
            data = await response.json();
            console.log('✅ Database loaded from web fetch');
        }

        applyDatabase(data);

        console.log('✅ Database loaded successfully:', {
            films: Object.keys(filmDatabase).length,
            developers: Object.keys(developerDatabase).length
        });

        return true;
    } catch (error) {
        console.error('❌ Error loading database:', error);

        // Fallback to a minimal, self-consistent data set
        applyDatabase(fallbackDatabase());
        console.warn('⚠️ Using built-in fallback database');

        return false;
    }
};

// Initialize database loading; calculator callbacks are triggered once here
// (the calculator also polls for readiness if it is constructed later).
window.loadDatabase().then((loaded) => {
    if (loaded && window.calculator) {
        window.calculator.onDatabaseLoaded();
    }
}).catch(error => {
    console.error('💥 Database loading failed:', error);
});
