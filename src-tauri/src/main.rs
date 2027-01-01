// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod calculator;
mod database;
mod export;
mod models;

use calculator::CalculationEngine;
use database::DatabaseManager;
use export::ExportManager;
use models::*;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{Manager, State};

// Global state for the calculation engine
type CalculationEngineState = Mutex<CalculationEngine>;
type SleepBlockState = Mutex<Option<keepawake::KeepAwake>>;

// Command to load the film database
#[tauri::command]
async fn load_database(
    engine_state: State<'_, CalculationEngineState>,
    app_handle: tauri::AppHandle,
) -> Result<Database, String> {
    let mut db_manager = DatabaseManager::new();

    // Locate the bundled database. Tauri stages a resource declared as
    // "../complete_database.json" under "_up_/complete_database.json", so we
    // probe several candidate locations rather than assuming one layout.
    let resource_path = find_database_path(&app_handle)
        .ok_or_else(|| "Could not locate complete_database.json resource".to_string())?;

    println!(
        "DarkroomPro: loading database from {}",
        resource_path.display()
    );

    db_manager
        .load_from_file(&resource_path)
        .map_err(|e| format!("Failed to load database: {}", e))?;

    let database = db_manager
        .take_database()
        .ok_or("Failed to extract database")?;

    println!(
        "DarkroomPro: database loaded ({} films, {} developers)",
        database.films.len(),
        database.developers.len()
    );

    // Load into calculation engine
    let mut engine = engine_state
        .lock()
        .map_err(|e| format!("Calculation engine lock poisoned: {e}"))?;
    engine.load_database(database.clone());

    Ok(database)
}

// Resolve the bundled film database across dev/prod and Tauri resource layouts.
fn find_database_path(app_handle: &tauri::AppHandle) -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();

    for relative in ["complete_database.json", "_up_/complete_database.json"] {
        if let Ok(path) = app_handle
            .path()
            .resolve(relative, tauri::path::BaseDirectory::Resource)
        {
            candidates.push(path);
        }
    }

    if let Ok(dir) = app_handle.path().resource_dir() {
        candidates.push(dir.join("complete_database.json"));
        candidates.push(dir.join("_up_").join("complete_database.json"));
    }

    // Development fallbacks only: never probe build-machine or cwd paths in release builds.
    #[cfg(debug_assertions)]
    {
        candidates.push(
            PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                .join("..")
                .join("complete_database.json"),
        );
        if let Ok(cwd) = std::env::current_dir() {
            candidates.push(cwd.join("complete_database.json"));
        }
    }

    candidates.into_iter().find(|path| path.exists())
}

// Command to calculate development parameters
#[tauri::command]
async fn calculate_development(
    request: CalculationRequest,
    engine_state: State<'_, CalculationEngineState>,
) -> Result<CalculationResult, String> {
    let engine = engine_state
        .lock()
        .map_err(|e| format!("Calculation engine lock poisoned: {e}"))?;
    engine
        .calculate_development(request)
        .map_err(|e| format!("Calculation failed: {}", e))
}

// Command to export calculation results
#[tauri::command]
async fn export_calculation(
    app_handle: tauri::AppHandle,
    calculation: CalculationResult,
    format: ExportFormat,
    file_path: Option<String>,
) -> Result<String, String> {
    let output_path = resolve_export_path(&app_handle, &format, file_path.as_deref());
    let export_manager = ExportManager::new();
    export_manager
        .export_calculation(&calculation, format, &output_path)
        .map_err(|e| format!("Export failed: {}", e))
}

fn export_extension(format: &ExportFormat) -> &'static str {
    match format {
        ExportFormat::Json => "json",
        ExportFormat::Csv => "csv",
        ExportFormat::Pdf => "pdf",
    }
}

// Resolve a safe export destination for user-generated files
fn resolve_export_path(
    app_handle: &tauri::AppHandle,
    format: &ExportFormat,
    file_path: Option<&str>,
) -> PathBuf {
    let directory = app_handle
        .path()
        .download_dir()
        .or_else(|_| app_handle.path().document_dir())
        .or_else(|_| app_handle.path().home_dir())
        .unwrap_or_else(|_| std::env::temp_dir());

    let _ = std::fs::create_dir_all(&directory);

    let mut file_name = file_path
        .and_then(|path| Path::new(path).file_name())
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            let timestamp = time::OffsetDateTime::now_utc()
                .format(time::macros::format_description!(
                    "[year][month][day]-[hour][minute][second]"
                ))
                .unwrap_or_else(|_| "export".to_string());
            PathBuf::from(format!(
                "darkroom-calculation-{}.{}",
                timestamp,
                export_extension(format)
            ))
        });

    // Never let a caller-supplied name produce a file whose extension does not match the format.
    let expected_extension = export_extension(format);
    let has_expected_extension = file_name
        .extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| extension.eq_ignore_ascii_case(expected_extension));
    if !has_expected_extension {
        file_name.set_extension(expected_extension);
    }

    directory.join(file_name)
}

// Command to prevent or allow display/idle sleep while the timer runs
#[tauri::command]
async fn set_sleep_block(state: State<'_, SleepBlockState>, enabled: bool) -> Result<(), String> {
    let mut guard = state
        .lock()
        .map_err(|e| format!("Sleep block lock poisoned: {e}"))?;
    if enabled {
        if guard.is_none() {
            let keep_awake = keepawake::Builder::default()
                .display(true)
                .idle(true)
                .reason("Development timer running")
                .app_name("DarkroomPro")
                .app_reverse_domain("com.panolix.darkroompro")
                .create()
                .map_err(|e| e.to_string())?;
            *guard = Some(keep_awake);
        }
    } else {
        *guard = None;
    }
    Ok(())
}

// Command to toggle fullscreen on the main window (darkroom focus mode)
#[tauri::command]
async fn set_fullscreen(app_handle: tauri::AppHandle, enabled: bool) -> Result<(), String> {
    let window = app_handle
        .get_webview_window("main")
        .or_else(|| app_handle.webview_windows().values().next().cloned())
        .ok_or("Main window not found")?;
    window.set_fullscreen(enabled).map_err(|e| e.to_string())
}

#[tauri::command]
async fn is_fullscreen(app_handle: tauri::AppHandle) -> Result<bool, String> {
    let window = app_handle
        .get_webview_window("main")
        .or_else(|| app_handle.webview_windows().values().next().cloned())
        .ok_or("Main window not found")?;
    window.is_fullscreen().map_err(|e| e.to_string())
}

fn main() {
    tauri::Builder::default()
        .manage(CalculationEngineState::new(CalculationEngine::new()))
        .manage(SleepBlockState::new(None))
        .invoke_handler(tauri::generate_handler![
            load_database,
            calculate_development,
            export_calculation,
            set_sleep_block,
            set_fullscreen,
            is_fullscreen
        ])
        .setup(|_app| Ok(()))
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
