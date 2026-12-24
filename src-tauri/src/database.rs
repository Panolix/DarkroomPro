use crate::models::*;
use std::fs;
use std::path::Path;
use thiserror::Error;

#[derive(Error, Debug)]
pub enum DatabaseError {
    #[error("Failed to read database file: {0}")]
    FileReadError(#[from] std::io::Error),
    #[error("Failed to parse database JSON: {0}")]
    ParseError(#[from] serde_json::Error),
    #[error("Database file not found at path: {0}")]
    FileNotFound(String),
    #[error("Invalid database structure: {0}")]
    InvalidStructure(String),
}

pub struct DatabaseManager {
    database: Option<Database>,
}

impl DatabaseManager {
    pub fn new() -> Self {
        Self { database: None }
    }

    pub fn load_from_file<P: AsRef<Path>>(&mut self, path: P) -> Result<(), DatabaseError> {
        let path_str = path.as_ref().to_string_lossy().to_string();

        if !path.as_ref().exists() {
            return Err(DatabaseError::FileNotFound(path_str));
        }

        let content = fs::read_to_string(path)?;
        let database: Database = serde_json::from_str(&content)?;

        // Validate database structure
        self.validate_database(&database)?;

        self.database = Some(database);
        Ok(())
    }

    pub fn take_database(self) -> Option<Database> {
        self.database
    }

    fn validate_database(&self, database: &Database) -> Result<(), DatabaseError> {
        if database.films.is_empty() {
            return Err(DatabaseError::InvalidStructure(
                "No films found in database".to_string(),
            ));
        }

        if database.developers.is_empty() {
            return Err(DatabaseError::InvalidStructure(
                "No developers found in database".to_string(),
            ));
        }

        if database.temperature_compensation.is_empty() {
            return Err(DatabaseError::InvalidStructure(
                "No temperature compensation data found".to_string(),
            ));
        }

        // Validate that films have valid developer references
        for (film_key, film) in &database.films {
            if film.developers.is_empty() {
                return Err(DatabaseError::InvalidStructure(format!(
                    "Film '{}' has no developer data",
                    film_key
                )));
            }

            // Check that film has valid film type
            match film.film_type {
                FilmType::BlackWhite | FilmType::ColorNegative | FilmType::Slide => {}
            }
        }

        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rust_decimal::Decimal;

    fn load_bundled_database() -> Database {
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../complete_database.json");
        let content = fs::read_to_string(path).expect("bundled database should be readable");
        serde_json::from_str(&content).expect("bundled database should parse")
    }

    fn normalize_key(key: &str) -> String {
        key.chars()
            .filter(|c| c.is_ascii_alphanumeric())
            .map(|c| c.to_ascii_lowercase())
            .collect()
    }

    #[test]
    fn parses_bundled_database() {
        let database = load_bundled_database();

        assert_eq!(database.films.len(), 41, "film count");
        assert_eq!(database.developers.len(), 20, "developer count");

        let combinations: usize = database
            .films
            .values()
            .map(|film| film.developers.len())
            .sum();
        assert_eq!(
            combinations, database.metadata.total_combinations as usize,
            "film/developer combinations should match metadata"
        );
    }

    #[test]
    fn desktop_preserves_ui_recipe_fields() {
        let data = serde_json::to_value(load_bundled_database()).unwrap();
        let kits = &data["developers"];
        let c41 = &kits["tetenal_c41_kit"];
        assert_eq!(c41["volume_rules"]["500"]["block"], 2);
        assert_eq!(c41["default_volume_ml"], 1000);
        assert_eq!(c41["process_steps"]["38"][2]["band_times_minutes"][1], 6.0);
        let e6 = &kits["tetenal_e6_kit"];
        assert_eq!(
            e6["push_pull_sheet"]["push_capacity_500ml"]["push_2_rolls"],
            3
        );
        assert_eq!(e6["process_steps"][3]["agitation"]["repeatInversions"], 1);
        assert!(kits["kodak_d76"]["shelf_life"].is_object());
        assert_eq!(e6["temperature_shift_stops"]["-3"]["temperature_c"], 29);
        assert_eq!(e6["volume_rules"]["660"]["max_rolls"], 8);
        assert_eq!(
            kits["unicolor_c41_kit"]["process_steps"]["rotary"][2]
                ["minutes_by_process_temperature_c"]["35"],
            7
        );
        assert!(kits["kodak_xtol"]["minimum_concentrate"].is_object());
        assert!(kits["ilford_ilfosol_3"]["capacity_note"].is_string());
        assert_eq!(kits["ilford_ddx"]["roll_compensation"]["value"], 10);
        assert_eq!(
            kits["kodak_e6_kit"]["method_restrictions"][0]["method"],
            "rotary"
        );
        assert_eq!(kits["kodak_xtol"]["roll_compensation"]["compounding"], true);
        assert_eq!(
            kits["kodak_tmax_developer"]["roll_compensation"]["seconds_per_block"],
            60
        );
        assert_eq!(
            kits["kodak_flexicolor_c41"]["process_steps"]["rotary"][1]["name"],
            "Bleach III"
        );
        assert_eq!(e6["load_rules"]["formats"][0]["id"], "135-36");
        assert_eq!(e6["load_rules"]["simultaneous"], true);
        assert_eq!(
            kits["bellini_c41_kit"]["edition_rules"]["default"],
            "s02_135_24"
        );
        assert_eq!(
            kits["bellini_c41_kit"]["edition_rules"]["editions"][2]["id"],
            "s04_135_36"
        );
        assert_eq!(
            data["films"]["kentmere_100"]["developers"]["kodak_hc110_b"]["withheld"]["status"],
            "unverified"
        );
        let acros = &data["films"]["fuji_acros_100"]["developers"];
        assert!(acros["kodak_hc110_b"]["ei_caveat"].is_string());
        assert!(acros["kodak_d76_stock"]["roll_compensation"].is_object());
        let vision = &data["films"]["kodak_vision3_500t"]["cross_process"];
        assert_eq!(vision["requires_opt_in"], true);
        assert_eq!(vision["generations"][2]["id"], "remjet");
        assert_eq!(vision["generations"][2]["allowed"], false);
    }

    #[test]
    fn every_combo_resolves_to_a_developer() {
        let database = load_bundled_database();

        for (film_key, film) in &database.films {
            for combo_key in film.developers.keys() {
                let normalized = normalize_key(combo_key);
                let resolved = database
                    .developers
                    .keys()
                    .any(|master| normalized.starts_with(&normalize_key(master)));
                assert!(
                    resolved,
                    "combo '{}' of film '{}' does not resolve to a developer",
                    combo_key, film_key
                );
            }
        }
    }

    #[test]
    fn every_combo_has_a_source() {
        let database = load_bundled_database();

        for (film_key, film) in &database.films {
            for (combo_key, combo) in &film.developers {
                assert!(
                    combo.source.as_deref().is_some_and(|s| !s.is_empty()),
                    "combo '{}' of film '{}' has no source",
                    combo_key,
                    film_key
                );
            }
        }
    }

    #[test]
    fn color_kits_have_mixing_data() {
        let database = load_bundled_database();

        for key in [
            "bellini_c41_kit",
            "cinestill_c41_kit",
            "unicolor_c41_kit",
            "tetenal_c41_kit",
            "kodak_flexicolor_c41",
            "kodak_e6_kit",
            "tetenal_e6_kit",
            "unicolor_e6_kit",
        ] {
            let developer = database
                .developers
                .get(key)
                .unwrap_or_else(|| panic!("missing developer {}", key));
            let kit = developer
                .kit_mixing
                .as_ref()
                .unwrap_or_else(|| panic!("missing kit mixing for {}", key));
            assert!(
                kit.get("volume_ml")
                    .and_then(|v| v.as_u64())
                    .is_some_and(|v| v > 0),
                "{} bad volume",
                key
            );
            if key == "kodak_e6_kit" {
                assert!(kit.get("capacity_rolls").is_none());
                assert!(kit["capacity_note"]
                    .as_str()
                    .unwrap()
                    .contains("Single use"));
            } else {
                assert!(
                    kit.get("capacity_rolls")
                        .and_then(|v| v.as_u64())
                        .is_some_and(|v| v > 0),
                    "{} bad capacity",
                    key
                );
            }
            assert!(
                kit.get("instructions")
                    .and_then(|v| v.as_str())
                    .is_some_and(|s| !s.is_empty()),
                "{} missing mixing instructions",
                key
            );
        }

        let bellini = database.developers.get("bellini_c41_kit").unwrap();
        let kit = bellini.kit_mixing.as_ref().unwrap();
        assert_eq!(kit.get("volume_ml").and_then(|v| v.as_u64()), Some(1000));
        assert_eq!(kit.get("capacity_rolls").and_then(|v| v.as_u64()), Some(16));
        let instructions = kit["instructions"].as_str().unwrap();
        assert!(instructions.contains("Developer 740 mL water + 260 mL concentrate"));
        assert!(instructions.contains("Bleach RA ready to use"));
        assert!(instructions.contains("Fixer RA 500 mL water + 500 mL concentrate"));
        assert!(instructions.contains("Stabilizer 990 mL water + 10 mL concentrate"));
    }

    #[test]
    fn e6_agitation_adjustments_are_documented() {
        let database = load_bundled_database();

        for key in ["kodak_e6_kit", "tetenal_e6_kit"] {
            let developer = database
                .developers
                .get(key)
                .unwrap_or_else(|| panic!("missing developer {}", key));
            let adjustment = developer
                .agitation_adjustment
                .as_ref()
                .unwrap_or_else(|| panic!("missing agitation adjustment for {}", key));
            assert!(
                adjustment.get("inversion_seconds").is_some(),
                "{} missing inversion_seconds",
                key
            );
            assert!(
                adjustment.get("rotary_seconds").is_some(),
                "{} missing rotary_seconds",
                key
            );
            assert!(
                adjustment
                    .get("source")
                    .and_then(|v| v.as_str())
                    .is_some_and(|s| !s.is_empty()),
                "{} missing source",
                key
            );
        }
    }

    #[test]
    fn chart_linked_rows_name_the_chart() {
        let database = load_bundled_database();

        for (film_key, film) in &database.films {
            for (combo_key, combo) in &film.developers {
                let url = combo.source_url.as_deref().unwrap_or("");
                let source = combo.source.as_deref().unwrap_or("");
                if url.contains("devchart.php") {
                    assert!(
                        source.contains("Massive Dev Chart") || source.contains("Chart"),
                        "combo '{}' of '{}' links to the chart but its source '{}' does not name it",
                        combo_key, film_key, source
                    );
                }
            }
        }
    }

    #[test]
    fn combo_dilutions_match_developer_metadata() {
        let database = load_bundled_database();

        for (film_key, film) in &database.films {
            if !matches!(film.film_type, FilmType::BlackWhite) {
                continue;
            }
            for (combo_key, combo) in &film.developers {
                let Some(dilution) = combo.dilution.as_deref() else {
                    continue;
                };
                let normalized_combo = normalize_key(combo_key);
                let Some((_, developer)) = database
                    .developers
                    .iter()
                    .filter(|(key, _)| normalized_combo.starts_with(&normalize_key(key)))
                    .max_by_key(|(key, _)| key.len())
                else {
                    continue;
                };

                let ratios: Vec<&str> = developer
                    .dilutions
                    .values()
                    .map(|d| d.ratio.as_str())
                    .collect();
                let declared = if dilution == "stock" {
                    developer.dilutions.contains_key("stock") || ratios.contains(&"1:0")
                } else {
                    ratios.contains(&dilution)
                };

                assert!(
                    declared,
                    "combo '{}' of '{}' uses dilution '{}' not declared by developer '{}' ({:?})",
                    combo_key, film_key, dilution, developer.name, ratios
                );
            }
        }
    }

    #[test]
    fn color_combos_have_kit_temperature() {
        let database = load_bundled_database();

        for (film_key, film) in &database.films {
            if matches!(film.film_type, FilmType::BlackWhite) {
                continue;
            }
            for (combo_key, combo) in &film.developers {
                assert!(
                    combo.developer_temp_c.is_some() || combo.first_dev_temp_c.is_some(),
                    "color combo '{}' of film '{}' has no kit temperature",
                    combo_key,
                    film_key
                );
            }
        }
    }

    #[test]
    fn non_developer_times_are_empty() {
        let database = load_bundled_database();

        for (film_key, film) in &database.films {
            for (combo_key, combo) in &film.developers {
                assert!(
                    combo.bleach_time_minutes.is_none(),
                    "{} / {} must not pre-fill bleach time",
                    film_key,
                    combo_key
                );
                assert!(
                    combo.blix_time_minutes.is_none(),
                    "{} / {} must not pre-fill blix time",
                    film_key,
                    combo_key
                );
                assert!(
                    combo.fixer_time_minutes.is_none(),
                    "{} / {} must not pre-fill fixer time",
                    film_key,
                    combo_key
                );
                assert!(
                    combo.stabilizer_time_minutes.is_none(),
                    "{} / {} must not pre-fill stabilizer time",
                    film_key,
                    combo_key
                );
                assert!(
                    combo.reversal_time_minutes.is_none(),
                    "{} / {} must not pre-fill reversal time",
                    film_key,
                    combo_key
                );
                assert!(
                    combo.color_dev_time_minutes.is_none(),
                    "{} / {} must not pre-fill color developer time",
                    film_key,
                    combo_key
                );
            }
        }
    }

    #[test]
    fn black_and_white_developers_have_sourced_temperature_tables() {
        let database = load_bundled_database();
        let mut checked = 0;

        for (key, developer) in &database.developers {
            if !developer.film_types.iter().any(|t| t == "black_white") {
                continue;
            }
            checked += 1;
            assert!(
                developer.temperature_compensation.len() >= 15,
                "developer '{}' has an incomplete temperature table",
                key
            );
            assert!(
                developer
                    .temperature_compensation_source
                    .as_deref()
                    .is_some_and(|s| !s.is_empty()),
                "developer '{}' has no temperature compensation source",
                key
            );

            let mut previous = Decimal::MAX;
            for temp in 15..=30 {
                let factor = *developer
                    .temperature_compensation
                    .get(&temp.to_string())
                    .unwrap_or_else(|| panic!("developer '{}' missing {}C", key, temp));
                assert!(factor > Decimal::ZERO, "{}C factor must be positive", temp);
                assert!(
                    factor < previous,
                    "developer '{}' table must decrease with temperature",
                    key
                );
                previous = factor;
            }

            let low = *developer.temperature_compensation.get("15").unwrap();
            let high = *developer.temperature_compensation.get("30").unwrap();
            assert!(
                low >= Decimal::new(12, 1) && low <= Decimal::from(2),
                "developer '{}' 15C factor out of range",
                key
            );
            assert!(
                high >= Decimal::new(25, 2) && high <= Decimal::new(6, 1),
                "developer '{}' 30C factor out of range",
                key
            );
        }

        assert!(
            checked >= 10,
            "expected at least 10 black & white developers, found {}",
            checked
        );
    }

    #[test]
    fn black_and_white_times_are_consistent() {
        let database = load_bundled_database();

        for (film_key, film) in &database.films {
            if !matches!(film.film_type, FilmType::BlackWhite) {
                continue;
            }
            for (combo_key, combo) in &film.developers {
                let base = combo.time_minutes.expect("B&W combo needs a base time");
                assert!(
                    base > rust_decimal::Decimal::ZERO,
                    "{} / {} has a non-positive base time",
                    film_key,
                    combo_key
                );

                if let Some(p1) = combo.push_1_stop_minutes {
                    assert!(
                        p1 >= base,
                        "{} / {} push 1 must not be shorter than base",
                        film_key,
                        combo_key
                    );
                }
                if let (Some(p1), Some(p2)) = (combo.push_1_stop_minutes, combo.push_2_stop_minutes)
                {
                    assert!(
                        p2 >= p1,
                        "{} / {} push times must increase",
                        film_key,
                        combo_key
                    );
                }
                if let (Some(p2), Some(p3)) = (combo.push_2_stop_minutes, combo.push_3_stop_minutes)
                {
                    assert!(
                        p3 >= p2,
                        "{} / {} push times must increase",
                        film_key,
                        combo_key
                    );
                }
                if let Some(pull1) = combo.pull_1_stop_minutes {
                    assert!(
                        pull1 < base,
                        "{} / {} pull 1 must be below base",
                        film_key,
                        combo_key
                    );
                }
                if let (Some(pull1), Some(pull2)) =
                    (combo.pull_1_stop_minutes, combo.pull_2_stop_minutes)
                {
                    assert!(
                        pull2 <= pull1,
                        "{} / {} pull times must decrease",
                        film_key,
                        combo_key
                    );
                }
            }
        }
    }
}
