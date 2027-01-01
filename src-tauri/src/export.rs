use crate::models::*;
use printpdf::*;
use rust_decimal::Decimal;
use std::fs;
use std::path::Path;
use thiserror::Error;
use time::{macros::format_description, OffsetDateTime};

const TIMESTAMP_FORMAT: &[time::format_description::FormatItem<'_>] =
    format_description!("[year]-[month]-[day] [hour]:[minute]:[second] UTC");

fn format_step_minutes(minutes: Option<Decimal>) -> String {
    match minutes {
        Some(minutes) => {
            let total_seconds = (minutes * Decimal::from(60)).round();
            let mins = total_seconds / Decimal::from(60);
            let secs = total_seconds % Decimal::from(60);
            format!("{}:{:02} min", mins.floor(), secs)
        }
        None => "untimed".to_string(),
    }
}

#[derive(Error, Debug)]
pub enum ExportError {
    #[error("Failed to write file: {0}")]
    FileWrite(#[from] std::io::Error),
    #[error("Failed to serialize data: {0}")]
    Serialization(#[from] serde_json::Error),
}

pub struct ExportManager;

impl ExportManager {
    pub fn new() -> Self {
        Self
    }

    pub fn export_calculation(
        &self,
        calculation: &CalculationResult,
        format: ExportFormat,
        output_path: &Path,
    ) -> Result<String, ExportError> {
        let timestamp = OffsetDateTime::now_utc()
            .format(TIMESTAMP_FORMAT)
            .unwrap_or_else(|_| "unknown".to_string());

        let export_data = ExportData {
            calculation: calculation.clone(),
            timestamp: timestamp.clone(),
            format: format.clone(),
        };

        match format {
            ExportFormat::Json => self.export_json(&export_data, output_path),
            ExportFormat::Csv => self.export_csv(&export_data, output_path),
            ExportFormat::Pdf => self.export_pdf(&export_data, output_path),
        }
    }

    fn export_json(&self, data: &ExportData, output_path: &Path) -> Result<String, ExportError> {
        let json_content = serde_json::to_string_pretty(data)?;
        fs::write(output_path, &json_content)?;
        Ok(format!("Exported to JSON file: {}", output_path.display()))
    }

    fn export_csv(&self, data: &ExportData, output_path: &Path) -> Result<String, ExportError> {
        let calc = &data.calculation;

        let mut csv_content = String::from("\u{feff}");
        csv_content.push_str("Field,Value\n");
        csv_content.push_str(&format!(
            "Export Timestamp,{}\n",
            csv_field(&data.timestamp)
        ));
        csv_content.push_str(&format!("Film,{}\n", csv_field(&calc.film_name)));
        csv_content.push_str(&format!("Developer,{}\n", csv_field(&calc.developer_name)));
        let film_type = match &calc.film_type {
            FilmType::BlackWhite => "black_white",
            FilmType::ColorNegative => "color_negative",
            FilmType::Slide => "slide",
        };
        csv_content.push_str(&format!("Film Type,{}\n", csv_field(film_type)));
        csv_content.push_str(&format!(
            "Development Time,{}\n",
            csv_field(&calc.time_formatted)
        ));
        csv_content.push_str(&format!(
            "Development Time (minutes),{}\n",
            calc.time_minutes
        ));
        csv_content.push_str(&format!("Temperature,{}°C\n", calc.temperature));
        csv_content.push_str(&format!("Push/Pull,{} stops\n", calc.push_pull));

        if !calc.notes.is_empty() {
            csv_content.push_str(&format!("Notes,{}\n", csv_field(&calc.notes.join("; "))));
        }

        if !calc.steps.is_empty() {
            csv_content.push_str("\nProcess Step,Name,Time,Temperature,Note\n");
            for (index, step) in calc.steps.iter().enumerate() {
                let time = format_step_minutes(step.time_minutes);
                let temperature = match step.temperature_c {
                    Some(temp) => format!("{}°C", temp.normalize()),
                    None => "-".to_string(),
                };
                let note = step.note.clone().unwrap_or_default();
                csv_content.push_str(&format!(
                    "{},{},{},{},{}\n",
                    index + 1,
                    csv_field(&step.name),
                    csv_field(&time),
                    csv_field(&temperature),
                    csv_field(&note)
                ));
            }
        }

        fs::write(output_path, &csv_content)?;
        Ok(format!("Exported to CSV file: {}", output_path.display()))
    }

    fn export_pdf(&self, data: &ExportData, output_path: &Path) -> Result<String, ExportError> {
        let mut doc = PdfDocument::new("DarkroomPro Development Report");
        let mut pages: Vec<PdfPage> = Vec::new();
        let new_page_ops = || {
            vec![
                Op::StartTextSection,
                Op::SetFont {
                    font: PdfFontHandle::Builtin(BuiltinFont::Helvetica),
                    size: Pt(11.0),
                },
            ]
        };
        let mut ops = new_page_ops();
        let mut y = 277.0;

        for line in self.pdf_lines(data) {
            for wrapped in wrap_pdf_line(&line, PDF_LINE_WIDTH) {
                if y < 20.0 {
                    ops.push(Op::EndTextSection);
                    pages.push(PdfPage::new(Mm(210.0), Mm(297.0), ops));
                    ops = new_page_ops();
                    y = 277.0;
                }

                // These are absolute page coordinates. Relative cursor moves
                // accumulate and put every line after the title off the page.
                ops.push(Op::SetTextMatrix {
                    matrix: TextMatrix::Translate(Mm(20.0).into(), Mm(y).into()),
                });
                ops.push(Op::ShowText {
                    items: vec![TextItem::Text(wrapped)],
                });
                y -= 6.0;
            }
        }
        ops.push(Op::EndTextSection);
        pages.push(PdfPage::new(Mm(210.0), Mm(297.0), ops));

        doc.with_pages(pages);
        let mut warnings = Vec::new();
        let bytes = doc.save(&PdfSaveOptions::default(), &mut warnings);
        fs::write(output_path, bytes)?;

        Ok(format!("Exported to PDF file: {}", output_path.display()))
    }

    fn pdf_lines(&self, data: &ExportData) -> Vec<String> {
        let calc = &data.calculation;

        let mut lines = vec![
            "DARKROOM PRO - DEVELOPMENT CALCULATION REPORT".to_string(),
            "=============================================".to_string(),
            String::new(),
            format!("Export Date: {}", data.timestamp),
            String::new(),
            "FILM DETAILS:".to_string(),
            format!("Film: {}", calc.film_name),
            format!("Type: {:?}", calc.film_type),
            String::new(),
            "DEVELOPER DETAILS:".to_string(),
            format!("Developer: {}", calc.developer_name),
            String::new(),
            "CALCULATION PARAMETERS:".to_string(),
            format!("Temperature: {}°C", calc.temperature),
            format!("Push/Pull: {} stops", calc.push_pull),
            String::new(),
            "RESULTS:".to_string(),
            format!(
                "Development Time: {} ({} minutes)",
                calc.time_formatted, calc.time_minutes
            ),
            String::new(),
        ];

        if !calc.steps.is_empty() {
            lines.push("PROCESS STEPS:".to_string());
            for (index, step) in calc.steps.iter().enumerate() {
                let time = format_step_minutes(step.time_minutes);
                let temperature = match step.temperature_c {
                    Some(temp) => format!(" @ {}°C", temp.normalize()),
                    None => String::new(),
                };
                let note = match &step.note {
                    Some(note) if !note.is_empty() => format!(" [{}]", note),
                    _ => String::new(),
                };
                lines.push(format!(
                    "{}. {} - {}{}{}",
                    index + 1,
                    step.name,
                    time,
                    temperature,
                    note
                ));
            }
            lines.push(String::new());
        }

        lines.push("NOTES:".to_string());

        if calc.notes.is_empty() {
            lines.push("None".to_string());
        } else {
            lines.extend(calc.notes.iter().cloned());
        }

        lines.push(String::new());
        lines.push(format!("DarkroomPro {}", env!("CARGO_PKG_VERSION")));

        lines
            .into_iter()
            .map(|line| sanitize_pdf_text(&line))
            .collect()
    }
}

fn csv_field(value: &str) -> String {
    if value.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", value.replace('"', "\"\""))
    } else {
        value.to_string()
    }
}

fn sanitize_pdf_text(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '\u{2212}' | '\u{2013}' | '\u{2014}' => out.push('-'),
            '\u{2192}' => out.push('>'),
            '\u{2190}' => out.push('<'),
            '\u{2018}' | '\u{2019}' => out.push('\''),
            '\u{201C}' | '\u{201D}' => out.push('"'),
            '\u{2026}' => out.push_str("..."),
            '\u{2022}' => out.push('*'),
            '\u{00D7}' => out.push('x'),
            '\u{00A0}' => out.push(' '),
            '\t' => out.push(' '),
            c if (c as u32) <= 0xFF && !c.is_control() => out.push(c),
            _ => out.push('?'),
        }
    }
    out
}

const PDF_LINE_WIDTH: usize = 88;

fn wrap_pdf_line(line: &str, max_chars: usize) -> Vec<String> {
    if line.is_empty() {
        return vec![String::new()];
    }

    let mut lines = Vec::new();
    let mut current = String::new();
    for word in line.split_whitespace() {
        let word_len = word.chars().count();
        if word_len > max_chars {
            if !current.is_empty() {
                lines.push(std::mem::take(&mut current));
            }
            let mut chunk = String::new();
            for ch in word.chars() {
                chunk.push(ch);
                if chunk.chars().count() == max_chars {
                    lines.push(std::mem::take(&mut chunk));
                }
            }
            current = chunk;
            continue;
        }
        let current_len = current.chars().count();
        if current.is_empty() {
            current.push_str(word);
        } else if current_len + 1 + word_len <= max_chars {
            current.push(' ');
            current.push_str(word);
        } else {
            lines.push(std::mem::take(&mut current));
            current.push_str(word);
        }
    }
    if !current.is_empty() {
        lines.push(current);
    }
    if lines.is_empty() {
        lines.push(String::new());
    }
    lines
}

#[cfg(test)]
mod tests {
    use super::*;
    use rust_decimal::Decimal;

    fn sample_calculation() -> CalculationResult {
        CalculationResult {
            time_minutes: Decimal::new(80, 1),
            time_formatted: "8:00".to_string(),
            temperature: Decimal::from(20),
            push_pull: 0,
            film_type: FilmType::BlackWhite,
            film_name: "Kodak Tri-X 400".to_string(),
            developer_name: "Kodak D-76".to_string(),
            notes: vec!["Test note".to_string()],
            basis: None,
            source: None,
            warning: None,
            has_method_schedule: false,
            steps: vec![
                ProcessStep {
                    name: "Developer".to_string(),
                    kind: "developer".to_string(),
                    time_minutes: Some(Decimal::new(80, 1)),
                    temperature_c: Some(Decimal::from(20)),
                    note: Some("Agitate 30s at start, then 10s every 1 min".to_string()),
                },
                ProcessStep {
                    name: "Rinse".to_string(),
                    kind: "wash".to_string(),
                    time_minutes: None,
                    temperature_c: None,
                    note: None,
                },
            ],
        }
    }

    #[test]
    fn exports_valid_pdf() {
        let path = std::env::temp_dir().join("darkroom-pro-export-test.pdf");
        let manager = ExportManager::new();

        let message = manager
            .export_calculation(&sample_calculation(), ExportFormat::Pdf, &path)
            .expect("pdf export should succeed");
        assert!(message.contains("PDF"));

        let bytes = fs::read(&path).expect("pdf should be readable");
        assert!(bytes.starts_with(b"%PDF"), "file should be a real PDF");
        let pdf = PdfDocument::parse(&bytes, &PdfParseOptions::default(), &mut Vec::new())
            .expect("exported report should parse");
        let mut rows = 0;
        for page in &pdf.pages {
            let mut previous_y = Pt::from(Mm(297.0)).0;
            for op in &page.ops {
                if let Op::SetTextMatrix { matrix } = op {
                    let [_, _, _, _, x, y] = matrix.as_array();
                    assert!((x - Pt::from(Mm(20.0)).0).abs() < 0.01);
                    assert!(
                        y > 0.0 && y < previous_y,
                        "line outside page or out of order"
                    );
                    previous_y = y;
                    rows += 1;
                }
            }
        }
        assert!(rows > 20, "the report body must be positioned on the page");

        let _ = fs::remove_file(&path);
    }

    #[test]
    fn pdf_report_uses_the_crate_version() {
        let manager = ExportManager::new();
        let data = ExportData {
            calculation: sample_calculation(),
            timestamp: "test".to_string(),
            format: ExportFormat::Pdf,
        };

        let expected = format!("DarkroomPro {}", env!("CARGO_PKG_VERSION"));
        assert!(manager.pdf_lines(&data).contains(&expected));
    }

    #[test]
    fn csv_escapes_commas_quotes_and_starts_with_bom() {
        let mut calc = sample_calculation();
        calc.developer_name = "D-76, \"stock\"".to_string();
        calc.steps[0].name = "Developer, step".to_string();
        calc.steps[1].note = Some("Line 1\nLine 2".to_string());
        let data = ExportData {
            calculation: calc,
            timestamp: "2026-01-01 00:00:00 UTC".to_string(),
            format: ExportFormat::Csv,
        };
        let path = std::env::temp_dir().join("darkroom-pro-export-csv-escape-test.csv");
        let manager = ExportManager::new();
        manager.export_csv(&data, &path).expect("csv export");

        let content = fs::read_to_string(&path).expect("csv readable");
        assert!(
            content.starts_with('\u{feff}'),
            "CSV should start with a UTF-8 BOM"
        );
        assert!(content.contains("Developer,\"D-76, \"\"stock\"\"\""));
        assert!(content.contains("1,\"Developer, step\",8:00 min,20°C,"));
        assert!(content.contains(",\"Line 1\nLine 2\"\n"));

        let _ = fs::remove_file(&path);
    }

    #[test]
    fn sanitize_pdf_text_maps_unicode_punctuation() {
        assert_eq!(
            sanitize_pdf_text("Rotary −15% → “done”…"),
            "Rotary -15% > \"done\"..."
        );
        assert_eq!(sanitize_pdf_text("20°C"), "20°C");
        assert_eq!(sanitize_pdf_text("emoji 🎞"), "emoji ?");
    }

    #[test]
    fn wrap_pdf_line_splits_long_text() {
        let long = "word ".repeat(40);
        let lines = wrap_pdf_line(long.trim(), 20);
        assert!(lines.len() > 1);
        assert!(lines.iter().all(|line| line.chars().count() <= 20));
        assert_eq!(wrap_pdf_line("", 20), vec![String::new()]);
        assert_eq!(
            wrap_pdf_line("short line", 88),
            vec!["short line".to_string()]
        );
    }

    #[test]
    fn exports_csv_with_process_steps() {
        let path = std::env::temp_dir().join("darkroom-pro-export-test.csv");
        let manager = ExportManager::new();

        manager
            .export_calculation(&sample_calculation(), ExportFormat::Csv, &path)
            .expect("csv export should succeed");

        let content = fs::read_to_string(&path).expect("csv should be readable");
        assert!(content.contains("Process Step,Name,Time,Temperature"));
        assert!(content.contains("1,Developer,8:00 min,20°C"));
        assert!(content.contains("2,Rinse,untimed,-"));
        assert!(content.contains("Agitate 30s at start"));

        let _ = fs::remove_file(&path);
    }
}
