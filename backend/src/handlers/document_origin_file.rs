//! Freeze registered repository material once when upgrading the retired document library.
use crate::error::AppError;
use serde::Deserialize;
use std::path::PathBuf;
const FILES: [&str; 3] =
    ["docs/development/DOCUMENTS.md", "docs/product/content-dictionary.zh-CN.json", "docs/PROJECT_BRIEF.md"];
fn root() -> PathBuf {
    std::env::var_os("EVERME_DOCS_DIR")
        .map_or_else(|| PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../docs"), PathBuf::from)
}

fn developer_file(name: &str) -> bool {
    std::path::Path::new(name).extension().is_some_and(|ext| ext.eq_ignore_ascii_case("md"))
        && !name.starts_with('.')
        && name != "AGENTS.md"
        && !name.contains(['/', '\\'])
        && !name.chars().any(char::is_control)
}

fn known(path: &str) -> bool {
    FILES.contains(&path) || path.strip_prefix("docs/development/").is_some_and(developer_file)
}

#[derive(Deserialize)]
struct Group {
    name: String,
    meaning: String,
    fields: Vec<Field>,
}
#[derive(Deserialize)]
struct Field {
    name: String,
    meaning: String,
}
pub async fn read(path: &str) -> Result<String, AppError> {
    let missing = || AppError::not_found("document_file_missing", "Registered repository file unavailable");
    if !known(path) {
        return Err(missing());
    }
    let root = tokio::fs::canonicalize(root()).await.map_err(|_| missing())?;
    let candidate = root.join(path.strip_prefix("docs/").ok_or_else(missing)?);
    let file = tokio::fs::canonicalize(&candidate).await.map_err(|_| missing())?;
    let info = tokio::fs::metadata(&file).await.map_err(|_| missing())?;
    if file != candidate || !info.is_file() || info.len() > 512 * 1024 {
        return Err(missing());
    }
    let text = tokio::fs::read_to_string(file).await.map_err(|_| missing())?;
    if path != "docs/product/content-dictionary.zh-CN.json" {
        return Ok(text);
    }
    use std::fmt::Write;
    let groups: Vec<Group> = serde_json::from_str(&text).map_err(anyhow::Error::from)?;
    let mut out = String::new();
    for g in groups {
        let _ = write!(out, "## {}\n\n{}\n\n", g.name, g.meaning);
        for f in g.fields {
            let _ = writeln!(out, "- **{}**　{}", f.name, f.meaning);
        }
        out.push('\n');
    }
    Ok(out)
}
