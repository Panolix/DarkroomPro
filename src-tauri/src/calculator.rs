use crate::models::*;
use rust_decimal::prelude::{FromPrimitive, ToPrimitive};
use rust_decimal::Decimal;
use std::collections::HashMap;
use thiserror::Error;

fn normalize_key(key: &str) -> String {
    key.chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .map(|c| c.to_ascii_lowercase())
        .collect()
}

// Massive Dev Chart push guideline, used when a combination has no published EI
// row. Compensating developers = Microphen / T-Max developer; T-Max films use
// Kodak's reduced push increments. Returns (push1, push2, push3, pull1, pull2).
#[derive(Error, Debug)]
pub enum CalculationError {
    #[error("Film not found: {0}")]
    FilmNotFound(String),
    #[error("Developer not found: {0}")]
    DeveloperNotFound(String),
    #[error("Film/developer combination not supported: {film} with {developer}")]
    CombinationNotSupported { film: String, developer: String },
    #[error("No source-verified temperature table for this black & white combination (got {0}°C; choose 20°C or verify the manufacturer datasheet)")]
    BwTemperatureUnsupported(Decimal),
    #[error("Push/pull processing is not published at {temperature}°C for {developer}")]
    PushPullTemperatureNotSupported {
        developer: String,
        temperature: Decimal,
    },
    #[error("Calculated B&W development time is under 1 minute; this is an unsafe extrapolation")]
    BwTimeTooShort,
    #[error("{0}")]
    FilmPushRestriction(String),
    #[error("{0}")]
    MethodPushRestriction(String),
    #[error("{0}")]
    CrossProcessNotAllowed(String),
    #[error("{0}")]
    Withheld(String),
    #[error("Invalid push/pull value: {0} (must be between -3 and +3)")]
    InvalidPushPull(i32),
    #[error("No published push/pull time for {film} in {developer} at {push_pull} stops")]
    PushPullNotPublished {
        film: String,
        developer: String,
        push_pull: i32,
    },
    #[error("No development time published for {film} in {developer}")]
    MissingDevelopmentTime { film: String, developer: String },
    #[error("Temperature {temperature}°C is not in the published schedule for {developer}")]
    TemperatureNotPublished {
        developer: String,
        temperature: Decimal,
    },
    #[error("Temperature {temperature}°C is outside the published range for {developer}")]
    TemperatureOutOfRange {
        developer: String,
        temperature: Decimal,
    },
    #[error("No published {push_pull}-stop schedule for {developer} at {temperature}°C")]
    ScheduleStopNotPublished {
        developer: String,
        temperature: Decimal,
        push_pull: i32,
    },
    #[error("{developer} marks {push_pull} stops at {temperature}°C as X (excluded). No time was calculated.")]
    ScheduleExcluded {
        developer: String,
        temperature: Decimal,
        push_pull: i32,
    },
    #[error("Database not loaded")]
    DatabaseNotLoaded,
}

pub struct CalculationEngine {
    database: Option<Database>,
}

impl CalculationEngine {
    pub fn new() -> Self {
        Self { database: None }
    }

    pub fn load_database(&mut self, database: Database) {
        self.database = Some(database);
    }

    pub fn get_database(&self) -> Result<&Database, CalculationError> {
        self.database
            .as_ref()
            .ok_or(CalculationError::DatabaseNotLoaded)
    }

    pub fn calculate_development(
        &self,
        request: CalculationRequest,
    ) -> Result<CalculationResult, CalculationError> {
        let database = self.get_database()?;

        // Get film and developer
        let film = database
            .films
            .get(&request.film_key)
            .ok_or_else(|| CalculationError::FilmNotFound(request.film_key.clone()))?;

        // Get developer data for this film first so combo-level exact schedules
        // can authorize non-20°C B&W temperatures.
        let developer = self.find_developer(&database.developers, &request.developer_key)?;
        let dev_data = self.find_developer_data(film, &request.developer_key)?;
        if let Some(withheld) = &dev_data.withheld {
            let status = withheld
                .get("status")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let default_label = if status == "nr" {
                "NR — not recommended"
            } else {
                "Unverified — test roll required"
            };
            let label = withheld
                .get("label")
                .and_then(|v| v.as_str())
                .unwrap_or(default_label);
            let reason = withheld
                .get("reason")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .map(|s| format!(" {}", s))
                .unwrap_or_default();
            return Err(CalculationError::Withheld(format!(
                "{} in {}: {}.{}",
                film.name, developer.name, label, reason
            )));
        }

        // Validate inputs (temperature range depends on film type and schedule)
        self.validate_inputs(&request, film, developer, dev_data)?;
        let cross_process_warning = self.validate_cross_process(film, &request)?;

        if request.push_pull != 0
            && !developer.allowed_push_temperatures_c.is_empty()
            && !developer
                .allowed_push_temperatures_c
                .contains(&request.temperature)
        {
            return Err(CalculationError::PushPullTemperatureNotSupported {
                developer: developer.name.clone(),
                temperature: request.temperature,
            });
        }

        // Some processes (e.g. Tetenal E-6 Pull 2) hold time unchanged and
        // shift First Developer temperature instead (e.g. 6:15 at 31°C).
        let shift_stop = developer
            .temperature_shift_stops
            .as_ref()
            .and_then(|v| v.get(request.push_pull.to_string()));
        let shift_temp_ok = shift_stop
            .and_then(|s| s.get("temperature_c"))
            .and_then(Self::parse_decimal);
        if let Some(expected_temp) = shift_temp_ok {
            if request.temperature != expected_temp {
                return Err(CalculationError::TemperatureOutOfRange {
                    developer: developer.name.clone(),
                    temperature: request.temperature,
                });
            }
        }

        // A recipe-level exact schedule (e.g. Kodak F-4017/F-4016/F-4043/F-4001)
        // takes precedence over a kit-level exact schedule (e.g. CS41/Unicolor).
        let exact_root = dev_data
            .exact_schedule
            .as_ref()
            .or(developer.exact_schedule.as_ref());
        let has_exact_schedule = exact_root.is_some();
        let (base_time, schedule_source, schedule_warning, has_method_schedule) =
            if let Some(shift) = shift_stop {
                let minutes = shift
                    .get("time_minutes")
                    .and_then(Self::parse_decimal)
                    .ok_or_else(|| CalculationError::PushPullNotPublished {
                        film: film.name.clone(),
                        developer: developer.name.clone(),
                        push_pull: request.push_pull,
                    })?;
                let note = shift
                    .get("note")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string());
                (minutes, note, None, false)
            } else if let Some(root) = exact_root {
                let (minutes, source, warning, has_methods) = self.get_exact_schedule_time(
                    developer,
                    root,
                    request.temperature,
                    request.push_pull,
                    request.rotary,
                )?;
                (minutes, source, warning, has_methods)
            } else {
                let minutes = self.get_base_time(film, developer, dev_data, request.push_pull)?;
                (minutes, dev_data.source.clone(), None, false)
            };

        // Temperature compensation: B&W uses exact schedules when present;
        // a colour kit with a table accepts only exact listed anchors; other
        // colour kits accept only their published standard temperature.
        let temp_compensation = if shift_stop.is_some() || has_exact_schedule {
            Decimal::from(1)
        } else if !developer.temperature_compensation.is_empty() {
            match self.get_exact_temperature_factor(
                &developer.temperature_compensation,
                request.temperature,
            ) {
                Some(value) => value,
                None => {
                    return Err(CalculationError::TemperatureNotPublished {
                        developer: developer.name.clone(),
                        temperature: request.temperature,
                    })
                }
            }
        } else if matches!(film.film_type, FilmType::BlackWhite) {
            match self.get_temperature_compensation(
                &database.temperature_compensation,
                request.temperature,
            ) {
                Some(value) => value,
                None => {
                    return Err(CalculationError::TemperatureOutOfRange {
                        developer: developer.name.clone(),
                        temperature: request.temperature,
                    })
                }
            }
        } else {
            self.validate_color_temperature(developer, dev_data, request.temperature)?;
            Decimal::from(1)
        };
        let adjusted_time = base_time * temp_compensation;
        if matches!(film.film_type, FilmType::BlackWhite) && adjusted_time < Decimal::from(1) {
            return Err(CalculationError::BwTimeTooShort);
        }

        // Format time
        let time_formatted = self.format_time(adjusted_time);

        // Generate notes
        let notes = self.generate_notes(film, developer, request.temperature, request.push_pull);

        let mut warnings: Vec<String> = Vec::new();
        if let Some(w) = cross_process_warning {
            warnings.push(w);
        }
        if matches!(film.film_type, FilmType::BlackWhite) && adjusted_time < Decimal::from(5) {
            warnings.push("Short development time: manufacturer sources caution that times under 5 minutes may give uneven development.".to_string());
        }
        if matches!(film.film_type, FilmType::BlackWhite) && adjusted_time < Decimal::from(3) {
            warnings.push("Severe short-time hazard (under 3 minutes): high risk of uneven development; the source rates this low usability. Use a more dilute developer or cooler temperature where the datasheet allows.".to_string());
        }
        if matches!(film.film_type, FilmType::BlackWhite) && adjusted_time > Decimal::from(30) {
            warnings.push("Long development time (over 30 minutes): verify contrast, agitation and grain/fog; very long runs risk streaking and uneven development.".to_string());
        }
        if let Some(w) = schedule_warning {
            warnings.push(w);
        }

        Ok(CalculationResult {
            time_minutes: adjusted_time,
            time_formatted,
            temperature: request.temperature,
            push_pull: request.push_pull,
            film_type: film.film_type.clone(),
            film_name: film.name.clone(),
            developer_name: developer.name.clone(),
            notes,
            steps: Vec::new(),
            basis: Some(if has_exact_schedule {
                "exact_schedule".to_string()
            } else {
                "stored_time".to_string()
            }),
            source: schedule_source,
            warning: if warnings.is_empty() {
                None
            } else {
                Some(warnings.join(" "))
            },
            has_method_schedule,
        })
    }

    fn validate_inputs(
        &self,
        request: &CalculationRequest,
        film: &Film,
        developer: &Developer,
        dev_data: &DeveloperData,
    ) -> Result<(), CalculationError> {
        let has_exact = dev_data.exact_schedule.is_some() || developer.exact_schedule.is_some();
        if matches!(film.film_type, FilmType::BlackWhite)
            && !has_exact
            && request.temperature != Decimal::from(20)
        {
            return Err(CalculationError::BwTemperatureUnsupported(
                request.temperature,
            ));
        }

        if request.push_pull < -3 || request.push_pull > 3 {
            return Err(CalculationError::InvalidPushPull(request.push_pull));
        }
        if request.push_pull > 0 {
            if let Some(reason) = &film.push_restriction {
                return Err(CalculationError::FilmPushRestriction(reason.clone()));
            }
        }
        if request.push_pull != 0 {
            if let Some(restrictions) = developer
                .method_restrictions
                .as_ref()
                .and_then(|v| v.as_array())
            {
                let method = if request.rotary {
                    "rotary"
                } else {
                    "inversion"
                };
                let push = request.push_pull as i64;
                for entry in restrictions {
                    let entry_method = entry
                        .get("method")
                        .and_then(|v| v.as_str())
                        .unwrap_or("rotary");
                    let matches =
                        entry_method == method || (entry_method == "manual" && !request.rotary);
                    if !matches {
                        continue;
                    }
                    if let Some(min) = entry.get("when_push_pull_min").and_then(|v| v.as_i64()) {
                        if push < min {
                            continue;
                        }
                    }
                    if let Some(max) = entry.get("when_push_pull_max").and_then(|v| v.as_i64()) {
                        if push > max {
                            continue;
                        }
                    }
                    if let Some(message) = entry.get("message").and_then(|v| v.as_str()) {
                        return Err(CalculationError::MethodPushRestriction(message.to_string()));
                    }
                }
            }
        }

        Ok(())
    }

    // Mirrors getCrossProcessGate in calculation.js. A film with a cross_process
    // policy (e.g. Kodak VISION3 in C-41 kits) requires a declared generation and
    // explicit opt-in; disallowed generations (unstripped rem-jet) are refused.
    fn validate_cross_process(
        &self,
        film: &Film,
        request: &CalculationRequest,
    ) -> Result<Option<String>, CalculationError> {
        let Some(policy) = film.cross_process.as_ref() else {
            return Ok(None);
        };
        let generations = policy
            .get("generations")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();
        let requires_generation = policy
            .get("requires_generation")
            .and_then(|v| v.as_bool())
            .unwrap_or(true);
        let generation_id = request
            .film_generation
            .as_deref()
            .map(str::trim)
            .unwrap_or("");
        if requires_generation && generation_id.is_empty() {
            let message = policy
                .get("generation_prompt")
                .and_then(|v| v.as_str())
                .map(str::to_string)
                .unwrap_or_else(|| {
                    format!(
                        "Declare {}'s stock generation/backing before calculating.",
                        film.name
                    )
                });
            return Err(CalculationError::CrossProcessNotAllowed(message));
        }
        let selected = if generation_id.is_empty() {
            None
        } else {
            generations
                .iter()
                .find(|entry| entry.get("id").and_then(|v| v.as_str()) == Some(generation_id))
        };
        if requires_generation && selected.is_none() {
            return Err(CalculationError::CrossProcessNotAllowed(format!(
                "{}: unknown stock generation/backing selection.",
                film.name
            )));
        }
        let mut warnings = Vec::new();
        if let Some(entry) = selected {
            let allowed = entry
                .get("allowed")
                .and_then(|v| v.as_bool())
                .unwrap_or(true);
            if !allowed {
                let message = entry
                    .get("reason")
                    .and_then(|v| v.as_str())
                    .map(str::to_string)
                    .unwrap_or_else(|| {
                        format!(
                            "{}: this stock generation is not allowed in standard C-41 baths.",
                            film.name
                        )
                    });
                return Err(CalculationError::CrossProcessNotAllowed(message));
            }
            if let Some(note) = entry.get("note").and_then(|v| v.as_str()) {
                if !note.is_empty() {
                    warnings.push(note.to_string());
                }
            }
        }
        let requires_opt_in = policy
            .get("requires_opt_in")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        if requires_opt_in && !request.cross_process_opt_in {
            let message = policy
                .get("opt_in_prompt")
                .and_then(|v| v.as_str())
                .map(str::to_string)
                .unwrap_or_else(|| {
                    format!(
                        "Confirm cross-processing for {} before calculating.",
                        film.name
                    )
                });
            return Err(CalculationError::CrossProcessNotAllowed(message));
        }
        Ok(if warnings.is_empty() {
            None
        } else {
            Some(warnings.join(" "))
        })
    }

    fn find_developer<'a>(
        &self,
        developers: &'a HashMap<String, Developer>,
        developer_key: &str,
    ) -> Result<&'a Developer, CalculationError> {
        if let Some(developer) = developers.get(developer_key) {
            return Ok(developer);
        }
        // Combo keys add a declared dilution suffix to the developer master:
        // kodak_d76_stock, kodak_hc110_b, ilford_id11_1_1, ...
        for (master_key, developer) in developers {
            let Some(suffix) = developer_key.strip_prefix(&format!("{}_", master_key)) else {
                continue;
            };
            let normalized = normalize_key(suffix);
            let matches_declared_dilution = developer.dilutions.keys().any(|key| {
                let candidate = normalize_key(key);
                candidate == normalized || candidate == format!("dilution{}", normalized)
            });
            if matches_declared_dilution {
                return Ok(developer);
            }
        }
        Err(CalculationError::DeveloperNotFound(
            developer_key.to_string(),
        ))
    }

    fn find_developer_data<'a>(
        &self,
        film: &'a Film,
        developer_key: &str,
    ) -> Result<&'a DeveloperData, CalculationError> {
        film.developers.get(developer_key).ok_or_else(|| {
            CalculationError::CombinationNotSupported {
                film: film.name.clone(),
                developer: developer_key.to_string(),
            }
        })
    }

    fn get_base_time(
        &self,
        film: &Film,
        developer: &Developer,
        dev_data: &DeveloperData,
        push_pull: i32,
    ) -> Result<Decimal, CalculationError> {
        let base_time = match film.film_type {
            FilmType::BlackWhite => dev_data.time_minutes.or(dev_data.time),
            FilmType::ColorNegative => dev_data.developer_time_minutes,
            FilmType::Slide => dev_data.first_dev_time_minutes,
        }
        .ok_or_else(|| CalculationError::MissingDevelopmentTime {
            film: film.name.clone(),
            developer: developer.name.clone(),
        })?;

        if push_pull == 0 {
            return Ok(base_time);
        }

        // Only stored/published values are used. The former generic B&W
        // multiplier fallback is deliberately removed; missing EI rows must
        // not silently reach the timer.
        let published = match film.film_type {
            FilmType::BlackWhite => match push_pull {
                1 => dev_data.push_1_stop_minutes,
                2 => dev_data.push_2_stop_minutes,
                3 => dev_data.push_3_stop_minutes,
                -1 => dev_data.pull_1_stop_minutes,
                -2 => dev_data.pull_2_stop_minutes,
                _ => None,
            },
            FilmType::ColorNegative => match push_pull {
                1 => dev_data.push_1_stop_dev_time,
                2 => dev_data.push_2_stop_dev_time,
                3 => dev_data.push_3_stop_dev_time,
                -1 => dev_data.pull_1_stop_dev_time,
                -2 => dev_data.pull_2_stop_dev_time,
                _ => None,
            },
            FilmType::Slide => match push_pull {
                1 => dev_data.push_1_stop_first_dev_time,
                2 => dev_data.push_2_stop_first_dev_time,
                3 => dev_data.push_3_stop_first_dev_time,
                -1 => dev_data.pull_1_stop_first_dev_time,
                -2 => dev_data.pull_2_stop_first_dev_time,
                _ => None,
            },
        }
        .ok_or_else(|| CalculationError::PushPullNotPublished {
            film: film.name.clone(),
            developer: developer.name.clone(),
            push_pull,
        })?;

        Ok(published)
    }

    fn parse_decimal(value: &serde_json::Value) -> Option<Decimal> {
        if let Some(text) = value.as_str() {
            text.parse::<Decimal>().ok()
        } else {
            value.to_string().parse::<Decimal>().ok()
        }
    }

    fn get_exact_schedule_time(
        &self,
        developer: &Developer,
        root: &serde_json::Value,
        temperature: Decimal,
        push_pull: i32,
        rotary: bool,
    ) -> Result<(Decimal, Option<String>, Option<String>, bool), CalculationError> {
        let method_key = if rotary { "rotary" } else { "manual" };
        let has_methods = root.get("methods").is_some();
        let has_flat_rotary = rotary && root.get("rotary").is_some();
        let schedule = if has_methods {
            root.get("methods")
                .and_then(|methods| methods.get(method_key))
                .ok_or_else(|| CalculationError::TemperatureNotPublished {
                    developer: developer.name.clone(),
                    temperature,
                })?
        } else if has_flat_rotary {
            root.get("rotary")
                .ok_or_else(|| CalculationError::TemperatureNotPublished {
                    developer: developer.name.clone(),
                    temperature,
                })?
        } else {
            root
        };
        let temps = schedule
            .get("temperatures_c")
            .and_then(|v| v.as_array())
            .ok_or_else(|| CalculationError::TemperatureNotPublished {
                developer: developer.name.clone(),
                temperature,
            })?;
        let index = temps
            .iter()
            .position(|v| Self::parse_decimal(v).is_some_and(|t| t == temperature))
            .ok_or_else(|| CalculationError::TemperatureNotPublished {
                developer: developer.name.clone(),
                temperature,
            })?;
        let row = schedule
            .get("times_minutes")
            .and_then(|v| v.as_object())
            .and_then(|rows| rows.get(&push_pull.to_string()))
            .and_then(|v| v.as_array())
            .ok_or_else(|| CalculationError::ScheduleStopNotPublished {
                developer: developer.name.clone(),
                temperature,
                push_pull,
            })?;
        let cell = row
            .get(index)
            .ok_or_else(|| CalculationError::ScheduleStopNotPublished {
                developer: developer.name.clone(),
                temperature,
                push_pull,
            })?;
        if cell.is_null() {
            return Err(CalculationError::ScheduleExcluded {
                developer: developer.name.clone(),
                temperature,
                push_pull,
            });
        }
        let minutes = if let Some(number) = cell.as_f64() {
            Decimal::from_f64(number)
        } else {
            cell.as_str().and_then(|text| text.parse::<Decimal>().ok())
        }
        .ok_or_else(|| CalculationError::ScheduleStopNotPublished {
            developer: developer.name.clone(),
            temperature,
            push_pull,
        })?;
        if minutes <= Decimal::ZERO {
            return Err(CalculationError::ScheduleStopNotPublished {
                developer: developer.name.clone(),
                temperature,
                push_pull,
            });
        }
        let source = schedule
            .get("source")
            .or_else(|| root.get("source"))
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());
        let warning = schedule
            .get("temperature_warnings")
            .and_then(|w| w.as_object())
            .and_then(|map| {
                map.iter().find_map(|(k, v)| {
                    k.parse::<Decimal>()
                        .ok()
                        .filter(|t| *t == temperature)
                        .and_then(|_| v.as_str().map(|s| s.to_string()))
                })
            });
        Ok((minutes, source, warning, has_methods || has_flat_rotary))
    }

    fn get_exact_temperature_factor(
        &self,
        table: &HashMap<String, Decimal>,
        temperature: Decimal,
    ) -> Option<Decimal> {
        table.iter().find_map(|(key, value)| {
            key.parse::<Decimal>()
                .ok()
                .filter(|t| *t == temperature)
                .map(|_| *value)
        })
    }

    fn validate_color_temperature(
        &self,
        developer: &Developer,
        data: &DeveloperData,
        temperature: Decimal,
    ) -> Result<(), CalculationError> {
        let standard = data
            .developer_temp_c
            .or(data.first_dev_temp_c)
            .ok_or_else(|| CalculationError::TemperatureOutOfRange {
                developer: developer.name.clone(),
                temperature,
            })?;
        let tolerance = data.temperature_tolerance_c.unwrap_or(Decimal::ZERO);
        if (temperature - standard).abs() > tolerance {
            return Err(CalculationError::TemperatureOutOfRange {
                developer: developer.name.clone(),
                temperature,
            });
        }
        Ok(())
    }

    fn get_temperature_compensation(
        &self,
        temp_comp: &HashMap<String, Decimal>,
        temperature: Decimal,
    ) -> Option<Decimal> {
        if temp_comp.is_empty() {
            return Some(Decimal::from(1));
        }

        let mut entries: Vec<(Decimal, Decimal)> = temp_comp
            .iter()
            .filter_map(|(key, value)| key.parse::<Decimal>().ok().map(|k| (k, *value)))
            .collect();
        if entries.is_empty() {
            return None;
        }
        entries.sort_by_key(|(key, _)| *key);

        if let Some((_, value)) = entries.iter().find(|(key, _)| *key == temperature) {
            return Some(*value);
        }
        if temperature < entries[0].0 || temperature > entries[entries.len() - 1].0 {
            return None;
        }

        let lower = entries.iter().rev().find(|(key, _)| *key < temperature)?;
        let upper = entries.iter().find(|(key, _)| *key > temperature)?;
        if lower.1 > Decimal::ZERO && upper.1 > Decimal::ZERO {
            let factor = ((temperature - lower.0) / (upper.0 - lower.0))
                .to_f64()
                .unwrap_or(0.0);
            let ln_lo = lower.1.to_f64().unwrap_or(1.0).ln();
            let ln_hi = upper.1.to_f64().unwrap_or(1.0).ln();
            let value = (ln_lo + (ln_hi - ln_lo) * factor).exp();
            let rounded = (value * 10000.0).round() / 10000.0;
            return Decimal::from_f64(rounded);
        }
        Some(lower.1 + (upper.1 - lower.1) * (temperature - lower.0) / (upper.0 - lower.0))
    }

    fn format_time(&self, time_minutes: Decimal) -> String {
        let total_seconds = (time_minutes * Decimal::from(60)).round();
        let minutes = total_seconds / Decimal::from(60);
        let seconds = total_seconds % Decimal::from(60);

        format!("{}:{:02}", minutes.floor(), seconds)
    }

    fn generate_notes(
        &self,
        film: &Film,
        developer: &Developer,
        temperature: Decimal,
        push_pull: i32,
    ) -> Vec<String> {
        let mut notes = Vec::new();

        // Film type note
        match film.film_type {
            FilmType::ColorNegative => {
                notes.push("C-41 Developer".to_string());
                notes.push(format!("Kit temperature: {}°C", temperature));
            }
            FilmType::Slide => {
                notes.push("E-6 First Developer".to_string());
                notes.push(format!("Kit temperature: {}°C", temperature));
            }
            _ => {}
        }

        // Temperature compensation note (B&W always; colour when the kit has a table)
        let bw_adjusted =
            matches!(film.film_type, FilmType::BlackWhite) && temperature != Decimal::from(20);
        if bw_adjusted {
            notes.push(format!("Temperature adjusted for {}°C", temperature));
        }
        if !developer.temperature_compensation.is_empty() || bw_adjusted {
            if let Some(source) = &developer.temperature_compensation_source {
                notes.push(format!("Temperature compensation: {}", source));
            }
        }

        // Push/pull note
        if push_pull != 0 {
            let direction = if push_pull > 0 { "Push" } else { "Pull" };
            notes.push(format!(
                "{} {} stop{}",
                direction,
                push_pull.abs(),
                if push_pull.abs() == 1 { "" } else { "s" }
            ));
        }

        // Safety notes
        if let Some(safety) = &developer.safety_notes {
            notes.push(format!("Safety: {}", safety));
        }

        notes
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{CalculationRequest, Database, FilmType};

    fn temperature_table() -> HashMap<String, Decimal> {
        let mut table = HashMap::new();
        table.insert("19".to_string(), Decimal::new(110, 2)); // 1.10
        table.insert("20".to_string(), Decimal::from(1)); // 1.00
        table.insert("21".to_string(), Decimal::new(90, 2)); // 0.90
        table.insert("22".to_string(), Decimal::new(82, 2)); // 0.82
        table
    }

    #[test]
    fn temperature_compensation_interpolates_half_degrees() {
        let engine = CalculationEngine::new();
        let table = temperature_table();

        // 20.5C interpolates geometrically between 20 (1.00) and 21 (0.90)
        // => sqrt(0.90) = 0.9487
        assert_eq!(
            engine.get_temperature_compensation(&table, Decimal::new(205, 1)),
            Some(Decimal::new(9487, 4))
        );
        // Exact integer match still works
        assert_eq!(
            engine.get_temperature_compensation(&table, Decimal::from(21)),
            Some(Decimal::new(90, 2))
        );
        // Out of range is rejected rather than clamped to the table edge.
        assert_eq!(
            engine.get_temperature_compensation(&table, Decimal::from(30)),
            None
        );
    }

    fn color_combo() -> DeveloperData {
        DeveloperData {
            developer_time_minutes: Some(Decimal::new(325, 2)), // 3.25
            push_1_stop_dev_time: Some(Decimal::new(45, 1)),    // 4.5
            push_2_stop_dev_time: Some(Decimal::new(65, 1)),    // 6.5
            pull_1_stop_dev_time: Some(Decimal::new(25, 1)),    // 2.5
            ..Default::default()
        }
    }

    fn slide_combo() -> DeveloperData {
        DeveloperData {
            first_dev_time_minutes: Some(Decimal::from(6)),
            push_1_stop_first_dev_time: Some(Decimal::from(8)),
            push_2_stop_first_dev_time: Some(Decimal::from(10)),
            pull_1_stop_first_dev_time: Some(Decimal::new(45, 1)), // 4.5
            ..Default::default()
        }
    }

    #[test]
    fn color_negative_supports_all_push_pull_stops() {
        let engine = CalculationEngine::new();
        let film = Film {
            film_type: FilmType::ColorNegative,
            ..Default::default()
        };
        let data = color_combo();

        assert_eq!(
            engine
                .get_base_time(&film, &Developer::default(), &data, 0)
                .unwrap(),
            Decimal::new(325, 2)
        );
        assert_eq!(
            engine
                .get_base_time(&film, &Developer::default(), &data, 1)
                .unwrap(),
            Decimal::new(45, 1)
        );
        assert_eq!(
            engine
                .get_base_time(&film, &Developer::default(), &data, 2)
                .unwrap(),
            Decimal::new(65, 1)
        );
        // Push 3 / Pull 2 are not published for this combo: no guessed value
        assert!(matches!(
            engine.get_base_time(&film, &Developer::default(), &data, 3),
            Err(CalculationError::PushPullNotPublished { .. })
        ));
        assert!(matches!(
            engine.get_base_time(&film, &Developer::default(), &data, -2),
            Err(CalculationError::PushPullNotPublished { .. })
        ));
    }

    #[test]
    fn slide_supports_all_push_pull_stops() {
        let engine = CalculationEngine::new();
        let film = Film {
            film_type: FilmType::Slide,
            ..Default::default()
        };
        let data = slide_combo();

        assert_eq!(
            engine
                .get_base_time(&film, &Developer::default(), &data, 0)
                .unwrap(),
            Decimal::from(6)
        );
        assert_eq!(
            engine
                .get_base_time(&film, &Developer::default(), &data, 1)
                .unwrap(),
            Decimal::from(8)
        );
        assert_eq!(
            engine
                .get_base_time(&film, &Developer::default(), &data, 2)
                .unwrap(),
            Decimal::from(10)
        );
        assert!(matches!(
            engine.get_base_time(&film, &Developer::default(), &data, 3),
            Err(CalculationError::PushPullNotPublished { .. })
        ));
        assert!(matches!(
            engine.get_base_time(&film, &Developer::default(), &data, -2),
            Err(CalculationError::PushPullNotPublished { .. })
        ));
    }

    #[test]
    fn calculates_from_bundled_database() {
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../complete_database.json");
        let content = std::fs::read_to_string(path).expect("bundled database readable");
        let database: Database = serde_json::from_str(&content).expect("bundled database parses");

        let mut engine = CalculationEngine::new();
        engine.load_database(database);

        let calc = |film: &str, dev: &str, temp: i64, push_pull: i32| {
            engine.calculate_development(CalculationRequest {
                film_key: film.to_string(),
                developer_key: dev.to_string(),
                temperature: Decimal::from(temp),
                push_pull,
                rotary: false,
                film_generation: None,
                cross_process_opt_in: false,
            })
        };

        // Tri-X 400 / D-76 stock, box speed, 20C => 6.75 min, stock
        let r = calc("kodak_tri_x_400", "kodak_d76_stock", 20, 0).unwrap();
        assert_eq!(r.time_minutes, Decimal::new(675, 2));

        // Tri-X 400 / D-76 stock now uses Kodak F-4017 exact schedule (18-24°C)
        let r24 = calc("kodak_tri_x_400", "kodak_d76_stock", 24, 0).unwrap();
        assert_eq!(r24.time_minutes, Decimal::new(475, 2));
        assert!(calc("kodak_tri_x_400", "kodak_d76_stock", 25, 0).is_err());
        // Unverified B&W combo remains locked to 20°C; HP5+ and Kentmere use primary schedules
        assert!(calc("kentmere_400", "kodak_hc110_b", 24, 0).is_err());
        let k400_24 = calc("kentmere_400", "kodak_d76_stock", 24, 0).unwrap();
        assert_eq!(k400_24.time_minutes, Decimal::new(65, 1));
        assert!(calc("kentmere_400", "kodak_d76_stock", 25, 0).is_err());
        let acros_hc = calc("fuji_acros_100", "kodak_hc110_b", 20, 0).unwrap();
        // Fujifilm 2005 Data Guide: Normal = EI 100 6:45 (EI 80 is -1/3-stop alternate)
        assert_eq!(acros_hc.time_minutes, Decimal::new(675, 2));
        assert!(calc("fuji_neopan_400", "ilford_microphen_stock", 26, 0).is_err());
        assert_eq!(
            calc("fuji_neopan_400", "ilford_id11_stock", 20, 2)
                .unwrap()
                .time_minutes,
            Decimal::new(125, 1)
        );
        assert_eq!(
            calc("ilford_delta_400", "kodak_xtol_stock", 20, 0)
                .unwrap()
                .time_minutes,
            Decimal::new(75, 1)
        );
        assert_eq!(
            calc("cinestill_bwxx", "kodak_d76_1_3", 22, 0)
                .unwrap()
                .time_minutes,
            Decimal::from(20)
        );
        assert!(calc("cinestill_bwxx", "kodak_d76_1_3", 20, 0).is_err());
        assert_eq!(
            calc("cinestill_bwxx", "ilford_id11_1_3", 22, 0)
                .unwrap()
                .time_minutes,
            Decimal::from(16)
        );
        // Tri-X/Rodinal 1+25 obsolete Agfa 2000 drum table was retired; manual only
        assert!(engine
            .calculate_development(CalculationRequest {
                film_key: "kodak_tri_x_400".to_string(),
                developer_key: "adox_rodinal_1_25".to_string(),
                temperature: Decimal::from(20),
                push_pull: 0,
                rotary: true,
                film_generation: None,
                cross_process_opt_in: false,
            })
            .is_err());
        let f100_r09 = calc("fomapan_100", "adox_rodinal_1_25", 20, 0).unwrap();
        assert_eq!(f100_r09.time_minutes, Decimal::from(4));
        assert!(f100_r09.warning.is_some());
        assert_eq!(
            calc("fomapan_400", "adox_rodinal_1_25", 20, 0)
                .unwrap()
                .time_minutes,
            Decimal::from(6)
        );
        let hp5_24 = calc("ilford_hp5_plus", "ilford_id11_stock", 24, 0).unwrap();
        assert_eq!(hp5_24.time_minutes, Decimal::new(525, 2));
        // Pan F Plus 50 has no push above EI 64; Delta 3200 uses p.4 24°C cell
        assert!(calc("ilford_panf_plus_50", "ilford_id11_stock", 20, 1).is_err());
        let d3200_24 = calc("ilford_delta_3200", "ilford_ddx_1_4", 24, 0).unwrap();
        assert_eq!(d3200_24.time_minutes, Decimal::from(7));
        // T-Max 100 F-4016 rotary differs from small-tank (6:15 vs 6:30 at 20C)
        let tm100_r = engine
            .calculate_development(CalculationRequest {
                film_key: "kodak_tmax_100".to_string(),
                developer_key: "kodak_d76_stock".to_string(),
                temperature: Decimal::from(20),
                push_pull: 0,
                rotary: true,
                film_generation: None,
                cross_process_opt_in: false,
            })
            .unwrap();
        assert_eq!(tm100_r.time_minutes, Decimal::new(625, 2));
        assert!(engine
            .calculate_development(CalculationRequest {
                film_key: "kodak_tmax_100".to_string(),
                developer_key: "kodak_d76_1_1".to_string(),
                temperature: Decimal::from(20),
                push_pull: 0,
                rotary: true,
                film_generation: None,
                cross_process_opt_in: false,
            })
            .is_err());
        // T-Max P3200 F-4001 at 27C and D-76 EI 6400 ceiling
        let p3200 = calc("kodak_tmax_p3200", "kodak_tmax_developer", 27, 0).unwrap();
        assert_eq!(p3200.time_minutes, Decimal::from(8));
        assert!(calc("kodak_tmax_p3200", "kodak_d76_stock", 20, 2).is_err());
        // Acros II 26C small tank
        let acros2 = calc("fuji_acros_ii_100", "kodak_d76_stock", 26, 0).unwrap();
        assert_eq!(acros2.time_minutes, Decimal::new(45, 1));
        assert!(acros2.warning.is_some());
        // Unicolor Rapid E-6 manual & rotary
        let ue6_r = engine
            .calculate_development(CalculationRequest {
                film_key: "fuji_provia_100f".to_string(),
                developer_key: "unicolor_e6_kit".to_string(),
                temperature: Decimal::new(267, 1),
                push_pull: 0,
                rotary: true,
                film_generation: None,
                cross_process_opt_in: false,
            })
            .unwrap();
        assert_eq!(ue6_r.time_minutes, Decimal::new(205, 1));

        // HP5 Plus / ID-11 stock, +1 stop => stored researched 10.5 min
        let rp = calc("ilford_hp5_plus", "ilford_id11_stock", 20, 1).unwrap();
        assert_eq!(rp.time_minutes, Decimal::new(105, 1));

        // Flexicolor push is scoped to Portra 800 only
        assert!(calc("kodak_portra_400", "kodak_flexicolor_c41", 38, 2).is_err());
        let p800 = engine
            .calculate_development(CalculationRequest {
                film_key: "kodak_portra_800".to_string(),
                developer_key: "kodak_flexicolor_c41".to_string(),
                temperature: Decimal::new(378, 1),
                push_pull: 2,
                rotary: false,
                film_generation: None,
                cross_process_opt_in: false,
            })
            .unwrap();
        assert_eq!(p800.time_minutes, Decimal::new(425, 2));

        // Kodak E-6 E100 push 1 is documented; other slide stocks are not.
        let e100 = engine
            .calculate_development(CalculationRequest {
                film_key: "kodak_ektachrome_e100".to_string(),
                developer_key: "kodak_e6_kit".to_string(),
                temperature: Decimal::new(378, 1),
                push_pull: 1,
                rotary: false,
                film_generation: None,
                cross_process_opt_in: false,
            })
            .unwrap();
        assert_eq!(e100.time_minutes, Decimal::from(8));
        assert_eq!(
            calc("kodak_ektachrome_e100", "kodak_e6_kit", 38, 0)
                .unwrap()
                .time_minutes,
            Decimal::from(6)
        );
        // Kodak E-6: E100 EI 200 (Push 1) has an 8:00 First Developer starting
        // point, but no rotary downstream sequence is published (Z-119 §10).
        assert!(calc("kodak_ektachrome_e100", "kodak_e6_kit", 38, 1).is_ok());
        let e100_rotary_push = CalculationRequest {
            film_key: "kodak_ektachrome_e100".to_string(),
            developer_key: "kodak_e6_kit".to_string(),
            temperature: Decimal::from(38),
            push_pull: 1,
            rotary: true,
            film_generation: None,
            cross_process_opt_in: false,
        };
        assert!(matches!(
            engine.calculate_development(e100_rotary_push),
            Err(CalculationError::MethodPushRestriction(_))
        ));
        assert!(matches!(
            calc("harman_phoenix_200", "cinestill_c41_kit", 39, 1),
            Err(CalculationError::FilmPushRestriction(_))
        ));
        assert!(calc("harman_phoenix_200", "cinestill_c41_kit", 39, 0).is_ok());
        assert!(engine
            .calculate_development(CalculationRequest {
                film_key: "fuji_velvia_50".to_string(),
                developer_key: "kodak_e6_kit".to_string(),
                temperature: Decimal::new(378, 1),
                push_pull: 1,
                rotary: false,
                film_generation: None,
                cross_process_opt_in: false,
            })
            .is_err());
        assert!(calc("fuji_velvia_50", "kodak_e6_kit", 38, -1).is_err());
        assert!(calc("fuji_velvia_50", "kodak_e6_kit", 38, -2).is_err());
        assert!(calc("kodak_portra_400", "bellini_c41_kit", 38, 1).is_err());

        // Exact CS41 chart (35 cells, including X exclusions)
        let cs41 = calc("kodak_portra_400", "cinestill_c41_kit", 24, 0).unwrap();
        assert_eq!(cs41.time_minutes, Decimal::from(35));
        let cs41_push = calc("kodak_portra_400", "cinestill_c41_kit", 24, 1).unwrap();
        assert_eq!(cs41_push.time_minutes, Decimal::from(50));
        assert!(calc("kodak_portra_400", "cinestill_c41_kit", 22, 3).is_err());
        assert!(calc("kodak_portra_400", "cinestill_c41_kit", 25, 0).is_err());
        assert!(calc("kodak_portra_400", "cinestill_c41_kit", 39, -2).is_err());

        // Flexicolor has no temperature table: off-standard is rejected, not unchanged.
        assert!(calc("kodak_portra_400", "kodak_flexicolor_c41", 30, 0).is_err());

        // Missing B&W push times are not filled by formula in the Rust engine.
        assert!(calc("kodak_tmax_100", "kodak_d76_1_1", 20, 1).is_err());
        assert!(calc("fomapan_100", "kodak_d76_1_3", 20, 1).is_err());

        // Tetenal C-41 current manual: push documented at 38C only; 45C one-shot value.
        let tetenal = |temp: i64, push_pull| {
            engine.calculate_development(CalculationRequest {
                film_key: "kodak_portra_400".to_string(),
                developer_key: "tetenal_c41_kit".to_string(),
                temperature: Decimal::from(temp),
                push_pull,
                rotary: true,
                film_generation: None,
                cross_process_opt_in: false,
            })
        };
        assert!(calc("kodak_portra_400", "tetenal_c41_kit", 38, 0).is_err());
        let t38 = tetenal(38, 1).unwrap();
        assert_eq!(t38.time_minutes, Decimal::new(375, 2));
        assert!(tetenal(30, 1).is_err());
        let t45 = tetenal(45, 0).unwrap();
        assert_eq!(t45.time_minutes, Decimal::from(2));

        // Unicolor K-2 C-41 method-specific exact schedules (Rust parity path = manual).
        let u = calc("kodak_portra_400", "unicolor_c41_kit", 26, 0);
        assert!(u.is_err());
        let u_manual = engine
            .calculate_development(CalculationRequest {
                film_key: "kodak_portra_400".to_string(),
                developer_key: "unicolor_c41_kit".to_string(),
                temperature: Decimal::new(389, 1),
                push_pull: 0,
                rotary: false,
                film_generation: None,
                cross_process_opt_in: false,
            })
            .unwrap();
        assert_eq!(u_manual.time_minutes, Decimal::new(35, 1));
        let u_push = engine
            .calculate_development(CalculationRequest {
                film_key: "kodak_portra_400".to_string(),
                developer_key: "unicolor_c41_kit".to_string(),
                temperature: Decimal::new(389, 1),
                push_pull: 1,
                rotary: false,
                film_generation: None,
                cross_process_opt_in: false,
            })
            .unwrap();
        assert_eq!(u_push.time_minutes, Decimal::new(44, 1));
        let u_rotary = engine
            .calculate_development(CalculationRequest {
                film_key: "kodak_portra_400".to_string(),
                developer_key: "unicolor_c41_kit".to_string(),
                temperature: Decimal::new(267, 1),
                push_pull: 0,
                rotary: true,
                film_generation: None,
                cross_process_opt_in: false,
            })
            .unwrap();
        assert_eq!(u_rotary.time_minutes, Decimal::new(1425, 2));

        // Bellini E-6 6-Bath & Tetenal E-6 Pull 2 @ 31°C & Foma 20/30°C
        let be6 = calc("kodak_ektachrome_e100", "bellini_e6_kit", 38, 0).unwrap();
        assert_eq!(be6.time_minutes, Decimal::from(6));
        let tp2 = calc("fuji_velvia_50", "tetenal_e6_kit", 31, -2).unwrap();
        assert_eq!(tp2.time_minutes, Decimal::new(625, 2));
        assert!(calc("fuji_velvia_50", "tetenal_e6_kit", 38, -2).is_err());
        assert_eq!(
            calc("fuji_velvia_50", "tetenal_e6_kit", 29, -3)
                .unwrap()
                .time_minutes,
            Decimal::new(625, 2)
        );
        assert!(calc("fuji_velvia_50", "tetenal_e6_kit", 31, -3).is_err());
        assert!(calc("fuji_velvia_50", "kodak_e6_kit", 38, -3).is_err());
        let foma30 = calc("fomapan_100", "kodak_d76_stock", 30, 0).unwrap();
        assert_eq!(foma30.time_minutes, Decimal::from(3));
        assert!(calc("fomapan_100", "kodak_d76_stock", 25, 0).is_err());

        // Corrected T-Max 400 20C small-tank normals from F-4043 p.3
        for (combo, expected) in [
            ("kodak_d76_stock", Decimal::new(75, 1)),
            ("kodak_d76_1_1", Decimal::new(1025, 2)),
            ("kodak_xtol_stock", Decimal::new(65, 1)),
            ("kodak_xtol_1_1", Decimal::new(925, 2)),
            ("kodak_hc110_b", Decimal::new(55, 1)),
            ("kodak_tmax_developer", Decimal::new(675, 2)),
        ] {
            let result = calc("kodak_tmax_400", combo, 20, 0).unwrap();
            assert_eq!(result.time_minutes, expected, "T-Max 400 {}", combo);
        }
    }

    #[test]
    fn vision3_cross_process_requires_generation_and_opt_in() {
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../complete_database.json");
        let content = std::fs::read_to_string(path).expect("bundled database readable");
        let database: Database = serde_json::from_str(&content).expect("bundled database parses");
        let mut engine = CalculationEngine::new();
        engine.load_database(database);

        let request = |film: &str, generation: Option<&str>, opt_in: bool| CalculationRequest {
            film_key: film.to_string(),
            developer_key: "tetenal_c41_kit".to_string(),
            temperature: Decimal::from(38),
            push_pull: 0,
            rotary: true,
            film_generation: generation.map(str::to_string),
            cross_process_opt_in: opt_in,
        };

        for film in [
            "kodak_vision3_50d",
            "kodak_vision3_250d",
            "kodak_vision3_500t",
        ] {
            assert!(matches!(
                engine.calculate_development(request(film, None, true)),
                Err(CalculationError::CrossProcessNotAllowed(_))
            ));
            assert!(matches!(
                engine.calculate_development(request(film, Some("remjet"), true)),
                Err(CalculationError::CrossProcessNotAllowed(_))
            ));
            assert!(matches!(
                engine.calculate_development(request(film, Some("ahu"), false)),
                Err(CalculationError::CrossProcessNotAllowed(_))
            ));
            let ok = engine
                .calculate_development(request(film, Some("ahu"), true))
                .unwrap();
            assert_eq!(ok.time_minutes, Decimal::new(325, 2));
            let warning = ok.warning.expect("AHU cross-process warning");
            assert!(warning.contains("Full bleach is mandatory"), "{}", warning);
            let removed = engine
                .calculate_development(request(film, Some("remjet_removed"), true))
                .unwrap();
            assert!(removed.warning.unwrap().contains("C-41 cross-processing"));
        }
    }

    #[test]
    fn withheld_combos_and_2026_report_schedules() {
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../complete_database.json");
        let content = std::fs::read_to_string(path).expect("bundled database readable");
        let database: Database = serde_json::from_str(&content).expect("bundled database parses");
        assert!(database
            .developers
            .get("tetenal_e6_kit")
            .and_then(|d| d.load_rules.as_ref())
            .is_some());
        assert!(database
            .developers
            .get("bellini_c41_kit")
            .and_then(|d| d.edition_rules.as_ref())
            .is_some());
        let mut engine = CalculationEngine::new();
        engine.load_database(database);
        let request =
            |film: &str, developer: &str, temperature: i64, push_pull: i32| CalculationRequest {
                film_key: film.to_string(),
                developer_key: developer.to_string(),
                temperature: Decimal::from(temperature),
                push_pull,
                rotary: false,
                film_generation: None,
                cross_process_opt_in: false,
            };
        assert!(matches!(
            engine.calculate_development(request("kentmere_100", "kodak_hc110_b", 20, 0)),
            Err(CalculationError::Withheld(_))
        ));
        let mut fallback_db: Database =
            serde_json::from_str(&content).expect("bundled database parses");
        let combo = fallback_db
            .films
            .get_mut("kentmere_100")
            .unwrap()
            .developers
            .get_mut("kodak_hc110_b")
            .unwrap();
        combo.withheld = Some(serde_json::json!({ "status": "nr" }));
        let mut nr_engine = CalculationEngine::new();
        nr_engine.load_database(fallback_db.clone());
        let nr_err = nr_engine
            .calculate_development(request("kentmere_100", "kodak_hc110_b", 20, 0))
            .unwrap_err()
            .to_string();
        assert!(nr_err.ends_with("NR — not recommended."), "{}", nr_err);
        fallback_db
            .films
            .get_mut("kentmere_100")
            .unwrap()
            .developers
            .get_mut("kodak_hc110_b")
            .unwrap()
            .withheld = Some(serde_json::json!({ "status": "unverified", "reason": "Test." }));
        let mut unv_engine = CalculationEngine::new();
        unv_engine.load_database(fallback_db);
        let unv_err = unv_engine
            .calculate_development(request("kentmere_100", "kodak_hc110_b", 20, 0))
            .unwrap_err()
            .to_string();
        assert!(
            unv_err.ends_with("Unverified — test roll required. Test."),
            "{}",
            unv_err
        );
        assert_eq!(
            engine
                .calculate_development(request("fomapan_100", "kodak_d76_stock", 16, 0))
                .unwrap()
                .time_minutes,
            Decimal::new(943, 2)
        );
        assert_eq!(
            engine
                .calculate_development(request("kodak_tri_x_400", "ilford_perceptol_stock", 20, 0))
                .unwrap()
                .time_minutes,
            Decimal::from(10)
        );
        assert_eq!(
            engine
                .calculate_development(request("ilford_delta_400", "kodak_hc110_a", 24, 1))
                .unwrap()
                .time_minutes,
            Decimal::new(45, 1)
        );
        assert!(engine
            .calculate_development(request("ilford_delta_400", "kodak_hc110_a", 24, 0))
            .is_err());
        assert_eq!(
            engine
                .calculate_development(request("cinestill_bwxx", "kodak_hc110_e", 20, 0))
                .unwrap()
                .time_minutes,
            Decimal::from(8)
        );
        assert_eq!(
            engine
                .calculate_development(request("cinestill_bwxx", "kodak_d96_stock", 21, 0))
                .unwrap()
                .time_minutes,
            Decimal::from(7)
        );
    }

    #[test]
    fn parity_snapshot_matches_all_combinations() {
        let db_path = concat!(env!("CARGO_MANIFEST_DIR"), "/../complete_database.json");
        let db_content = std::fs::read_to_string(db_path).expect("bundled database readable");
        let database: Database =
            serde_json::from_str(&db_content).expect("bundled database parses");
        let mut engine = CalculationEngine::new();
        engine.load_database(database);

        let snapshot_path = concat!(env!("CARGO_MANIFEST_DIR"), "/../scripts/parity-cases.json");
        let snapshot_content =
            std::fs::read_to_string(snapshot_path).expect("parity snapshot readable");
        let cases: Vec<serde_json::Value> =
            serde_json::from_str(&snapshot_content).expect("parity snapshot parses");
        let mut mismatches = Vec::new();

        for case in &cases {
            let film_key = case["film"].as_str().expect("film").to_string();
            let developer_key = case["developer"].as_str().expect("developer").to_string();
            let temperature = Decimal::from_f64(case["temperature"].as_f64().expect("temperature"))
                .expect("decimal temperature");
            let push_pull = case["pushPull"].as_i64().expect("pushPull") as i32;
            let rotary = case["rotary"].as_bool().expect("rotary");
            let film_generation = case["filmGeneration"].as_str().map(str::to_string);
            let cross_process_opt_in = case["crossProcessOptIn"].as_bool().unwrap_or(false);
            let result = engine.calculate_development(CalculationRequest {
                film_key: film_key.clone(),
                developer_key: developer_key.clone(),
                temperature,
                push_pull,
                rotary,
                film_generation,
                cross_process_opt_in,
            });
            let id = format!(
                "{}/{} / {} @ {} / {}",
                film_key,
                developer_key,
                if rotary { "rotary" } else { "manual" },
                temperature,
                push_pull
            );
            if case["error"].as_bool() == Some(true) {
                if result.is_ok() {
                    mismatches.push(format!("{}: expected error", id));
                }
                continue;
            }
            match result {
                Err(error) => mismatches.push(format!("{}: unexpected error {:?}", id, error)),
                Ok(actual) => {
                    let expected_time = case["time"].as_f64().expect("time");
                    let actual_time = actual.time_minutes.to_f64().expect("time as f64");
                    if (actual_time - expected_time).abs() > 1e-6 {
                        mismatches
                            .push(format!("{}: time {} != {}", id, actual_time, expected_time));
                    }
                    if actual.basis != case["basis"].as_str().map(str::to_string) {
                        mismatches.push(format!(
                            "{}: basis {:?} != {:?}",
                            id, actual.basis, case["basis"]
                        ));
                    }
                    if actual.has_method_schedule
                        != case["hasMethodSchedule"].as_bool().unwrap_or(false)
                    {
                        mismatches.push(format!(
                            "{}: has_method_schedule {} != {}",
                            id, actual.has_method_schedule, case["hasMethodSchedule"]
                        ));
                    }
                }
            }
        }

        assert!(
            mismatches.is_empty(),
            "{} parity mismatch(es): {}",
            mismatches.len(),
            mismatches
                .iter()
                .take(10)
                .cloned()
                .collect::<Vec<_>>()
                .join(" | ")
        );
    }
}
