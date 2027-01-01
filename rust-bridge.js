// Rust Bridge - Interface between JavaScript UI and Rust backend
// This maintains backward compatibility while leveraging Rust for calculations

import { invoke as tauriInvoke, isTauri } from '@tauri-apps/api/core';
import { buildExportCalculation, generateCSV, reportLines } from './export-format.js';

// Injected at build time from package.json (see vite.config.js).
const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';

const isDesktop = isTauri();

let invoke = null;
let rustBackendReady = false;
let rustDatabaseLoaded = false;
let rustDatabase = null;

let resolveDatabaseReady;
const databaseReady = new Promise(resolve => {
    resolveDatabaseReady = resolve;
});

async function initializeRustBackend() {
    if (!isDesktop) {
        console.log('🌐 Web environment detected - using JavaScript backend');
        resolveDatabaseReady(null);
        return;
    }

    try {
        invoke = tauriInvoke;
        rustDatabase = await invoke('load_database');
        rustBackendReady = true;
        rustDatabaseLoaded = true;
        console.log('✅ Rust database loaded:', {
            films: Object.keys(rustDatabase?.films || {}).length,
            developers: Object.keys(rustDatabase?.developers || {}).length
        });
        resolveDatabaseReady(rustDatabase);
    } catch (error) {
        console.error('❌ Failed to load Rust database, falling back to JavaScript:', error);
        resolveDatabaseReady(null);
    }
}

initializeRustBackend();

// Enhanced calculation function that uses Rust when available
async function calculateDevelopmentEnhanced(filmKey, developerKey, temperature, pushPull, rotary = false, filmGeneration = null, crossProcessOptIn = false) {
    if (rustBackendReady && invoke) {
        try {
            const request = {
                film_key: filmKey,
                developer_key: developerKey,
                temperature: parseFloat(temperature),
                push_pull: parseInt(pushPull, 10),
                rotary: !!rotary,
                film_generation: filmGeneration || null,
                cross_process_opt_in: !!crossProcessOptIn
            };

            const result = await invoke('calculate_development', { request });

            // Convert Rust result to JavaScript format for compatibility
            return {
                time: parseFloat(result.time_minutes),
                temperature: parseFloat(result.temperature),
                pushPull: result.push_pull,
                filmType: result.film_type,
                filmName: result.film_name,
                developerName: result.developer_name,
                notes: result.notes,
                timeFormatted: result.time_formatted,
                basis: result.basis || null,
                provenance: result.source || null,
                warning: result.warning || null,
                hasMethodSchedule: !!result.has_method_schedule,
                source: 'rust'
            };
        } catch (error) {
            // Expected domain validation errors are prefixed by the Tauri
            // command in main.rs. Surface them directly instead of logging an
            // IPC failure and re-running the same request in JavaScript.
            const message = typeof error === 'string' ? error : (error?.message || '');
            if (message.startsWith('Calculation failed:')) {
                return { error: message.replace(/^Calculation failed:\s*/, '') };
            }
            console.warn('Rust calculation unavailable, falling back to JavaScript:', error);
        }
    }

    // Fallback to JavaScript calculation
    return null; // Let the original calculator handle it
}

// Export calculation results
async function exportCalculationEnhanced(calculationResult, format = 'json', filePath = null) {
    const activeSteps = (window.developmentTimer && window.developmentTimer.getSteps)
        ? window.developmentTimer.getSteps()
        : (calculationResult.steps || []);
    const describeAgitation = window.processSteps ? window.processSteps.describeAgitation : null;
    const exportCalculation = buildExportCalculation(calculationResult, activeSteps, describeAgitation);

    if (rustBackendReady && invoke) {
        try {
            const result = await invoke('export_calculation', {
                calculation: exportCalculation,
                format: format,
                filePath: filePath
            });

            console.log('✅ Export successful:', result);
            return result;
        } catch (error) {
            console.error('❌ Export failed:', error);
            throw error;
        }
    }

    // Fallback for web version (same JSON/CSV/PDF structure as the desktop export)
    const timestamp = new Date().toISOString();
    const filename = filePath || `darkroom-calculation.${format}`;

    let blob;
    switch (format) {
        case 'json':
            blob = new Blob(
                [JSON.stringify({ calculation: exportCalculation, timestamp, format }, null, 2)],
                { type: 'application/json' }
            );
            break;

        case 'csv':
            blob = new Blob([generateCSV(exportCalculation)], { type: 'text/csv;charset=utf-8' });
            break;

        case 'pdf':
            blob = await generatePdfBlob(exportCalculation);
            break;

        default:
            throw new Error(`Export format ${format} not supported`);
    }

    // Trigger download
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    return `Exported as ${format.toUpperCase()}`;
}

async function generatePdfBlob(calculation) {
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);

    let y = 20;
    for (const line of reportLines(calculation, calculation.steps || [], APP_VERSION)) {
        const wrapped = doc.splitTextToSize(line, 180);
        for (const part of wrapped) {
            if (y > 287) {
                doc.addPage();
                y = 20;
            }
            doc.text(part, 15, y);
            y += 6;
        }
    }

    return doc.output('blob');
}

// Utility function to check if Rust backend is available
function isRustBackendAvailable() {
    return isDesktop && rustBackendReady;
}

// Prevent display/idle sleep while the timer runs
let wakeLockSentinel = null;
let wakeLockWanted = false;

function wakeLockSupported() {
    return typeof navigator !== 'undefined' && 'wakeLock' in navigator;
}

async function acquireWakeLock() {
    if (!wakeLockWanted || wakeLockSentinel) return true;
    if (!wakeLockSupported()) return false;
    try {
        wakeLockSentinel = await navigator.wakeLock.request('screen');
        wakeLockSentinel.addEventListener('release', () => { wakeLockSentinel = null; });
        return true;
    } catch (error) {
        wakeLockSentinel = null;
        console.warn('Wake lock failed:', error);
        return false;
    }
}

async function setSleepBlock(enabled) {
    if (isDesktop && invoke) {
        try {
            await invoke('set_sleep_block', { enabled });
            return true;
        } catch (error) {
            console.warn('Sleep block failed:', error);
            return false;
        }
    }

    wakeLockWanted = !!enabled;
    if (!wakeLockWanted) {
        const sentinel = wakeLockSentinel;
        wakeLockSentinel = null;
        if (sentinel) {
            try {
                await sentinel.release();
            } catch (error) {
                console.warn('Wake lock release failed:', error);
            }
        }
        return wakeLockSupported();
    }
    return acquireWakeLock();
}

// Browsers auto-release the screen wake lock when a tab is hidden; re-acquire
// it when the tab returns while the timer still wants it.
if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && wakeLockWanted && !wakeLockSentinel) {
            acquireWakeLock();
        }
    });
}

// Track native window fullscreen in desktop mode so externally leaving
// fullscreen (macOS green button / Control-Cmd-F) can close the focus overlay.
// Exit detection is armed only after is_fullscreen reports true once, so the
// macOS enter animation cannot be mistaken for an exit.
let desktopFullscreenConfirmed = false;
let desktopFullscreenArming = false;
let desktopFullscreenArmingDeadline = 0;
let desktopFullscreenTimer = null;

function clearDesktopFullscreenWatch() {
    desktopFullscreenConfirmed = false;
    desktopFullscreenArming = false;
    desktopFullscreenArmingDeadline = 0;
    if (desktopFullscreenTimer) {
        clearTimeout(desktopFullscreenTimer);
        desktopFullscreenTimer = null;
    }
}

function scheduleDesktopFullscreenCheck(delay) {
    if (!isDesktop || !invoke) return;
    if (desktopFullscreenTimer) clearTimeout(desktopFullscreenTimer);
    desktopFullscreenTimer = setTimeout(() => {
        desktopFullscreenTimer = null;
        checkDesktopFullscreen();
    }, delay);
}

async function checkDesktopFullscreen() {
    if (!isDesktop || !invoke) return;
    let fullscreen;
    try {
        fullscreen = await invoke('is_fullscreen');
    } catch (error) {
        // Ignore: older backends may not expose the query command.
        return;
    }
    if (fullscreen) {
        desktopFullscreenConfirmed = true;
        desktopFullscreenArming = false;
        return;
    }
    if (desktopFullscreenConfirmed) {
        desktopFullscreenConfirmed = false;
        desktopFullscreenArming = false;
        window.dispatchEvent(new CustomEvent('darkroompro:fullscreenchange', { detail: { fullscreen: false } }));
        return;
    }
    if (desktopFullscreenArming && Date.now() < desktopFullscreenArmingDeadline) {
        scheduleDesktopFullscreenCheck(150);
    } else if (desktopFullscreenArming) {
        desktopFullscreenArming = false;
    }
}

if (isDesktop && typeof window !== 'undefined') {
    window.addEventListener('resize', () => {
        // Only watch while the focus overlay holds or is entering fullscreen;
        // once hideFocus() calls setFullscreen(false), resize checks stop.
        if (!desktopFullscreenConfirmed && !desktopFullscreenArming) return;
        scheduleDesktopFullscreenCheck(150);
    });
}

// Toggle OS fullscreen (darkroom focus mode)
async function setFullscreen(enabled) {
    if (isDesktop && invoke) {
        try {
            await invoke('set_fullscreen', { enabled });
            if (enabled) {
                desktopFullscreenConfirmed = false;
                desktopFullscreenArming = true;
                desktopFullscreenArmingDeadline = Date.now() + 2500;
                scheduleDesktopFullscreenCheck(150);
            } else {
                clearDesktopFullscreenWatch();
            }
            return true;
        } catch (error) {
            console.warn('Fullscreen toggle failed:', error);
            return false;
        }
    }

    try {
        if (enabled && !document.fullscreenElement) {
            await document.documentElement.requestFullscreen();
        } else if (!enabled && document.fullscreenElement) {
            await document.exitFullscreen();
        }
        return true;
    } catch (error) {
        console.warn('Fullscreen toggle failed:', error);
        return false;
    }
}

// Utility function to check if database is loaded
function isDatabaseReady() {
    return rustDatabaseLoaded || (window.filmDatabase && Object.keys(window.filmDatabase).length > 0);
}

// Export functions for global access
window.rustBridge = {
    calculateDevelopmentEnhanced,
    exportCalculationEnhanced,
    isRustBackendAvailable,
    isDatabaseReady,
    isDesktop,
    setSleepBlock,
    setFullscreen,
    whenDatabaseReady: () => databaseReady,
    getDatabase: () => rustDatabase
};
