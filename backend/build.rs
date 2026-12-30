//! Track migrations and package the reviewed skill texts with the binary.
//!
//! `sqlx::migrate!("./migrations")` 是在**編譯期**把整個目錄嵌進 binary 的。cargo 預設
//! 只追蹤 .rs 檔，所以「新增一支 .sql 但沒動任何 Rust 原始碼」時不會重編，binary 裡還是
//! 舊的那一組。
//!
//! 症狀非常難認：`tests/schema.rs` 的 migrations_replay_on_an_empty_database 會紅在
//!   assertion `left == right` failed: 跑掉的 migration 數與目錄裡的 .sql 數對不上
//!     left: 16
//!    right: 17
//! ——`left` 是嵌進 binary 的（舊的），`right` 是測試在執行期 read_dir 數的（新的）。
//! 檔案明明就在，數字卻對不上，看起來像 migration 壞掉，實際上只是建置陳舊；隨便 touch
//! 一個 .rs 就會突然變綠，更容易被誤判成「測試會抖」。我本人就先誤判了一輪。
//!
//! 註：這裡不需要重新宣告 `build.rs` 自己——cargo 對 build script 一律會追蹤。
use serde_json::{Value, json};
use std::{collections::BTreeSet, fs, path::Path};

fn main() {
    println!("cargo:rerun-if-changed=migrations");
    println!("cargo:rerun-if-changed=../.agents/skills");
    let root = Path::new("../.agents/skills");
    let mut entries: Vec<Value> =
        serde_json::from_str(&fs::read_to_string(root.join("catalog.json")).expect("skill catalog"))
            .expect("valid skill catalog");
    let mut ids = BTreeSet::new();
    for entry in &mut entries {
        let id = entry["id"].as_str().expect("skill id").to_owned();
        assert!(
            id.starts_with("everme-")
                && id.len() <= 64
                && !id.ends_with('-')
                && !id.contains("--")
                && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
                && ids.insert(id.clone()),
            "invalid or duplicate project skill"
        );
        let dir = root.join(&id);
        assert!(!dir.is_symlink(), "skill directory must be in the project");
        let source = read_text(&dir.join("SKILL.md"));
        let (header, instructions) = source
            .strip_prefix("---\n")
            .and_then(|s| s.split_once("\n---\n"))
            .expect("SKILL.md needs YAML frontmatter");
        let description =
            header.lines().find_map(|s| s.strip_prefix("description: ")).expect("skill description");
        assert!(header.lines().any(|s| s.strip_prefix("name: ") == Some(&id)));
        assert!(!description.trim().is_empty() && !instructions.trim().is_empty());
        let tools = entry["tools"].take();
        let files = entry["files"].take();
        let mut resources = Vec::new();
        for path in files.as_array().expect("skill files") {
            let file = path.as_str().and_then(|s| s.strip_prefix("references/")).expect("reference path");
            assert!(
                matches!(Path::new(file).extension().and_then(|s| s.to_str()), Some("md" | "json"))
                    && file.bytes().all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
            );
            let refs = dir.join("references");
            assert!(!refs.is_symlink());
            resources.push(json!({"name":path,"content":read_text(&refs.join(file))}));
        }
        let profile = entry.as_object_mut().expect("skill profile");
        profile.remove("tools");
        profile.remove("files");
        profile.insert("description".into(), json!(description));
        profile.insert("enabled".into(), json!(true));
        profile.insert("assistant".into(), json!(true));
        *entry = json!({"revision":0, "summary":{"profile":profile, "builtin":true, "tools":tools, "files":files},
            "instructions":instructions.trim(),"resources":resources});
    }
    for entry in &entries {
        let profile = &entry["summary"]["profile"];
        for link in profile["related"].as_array().expect("related skills") {
            assert!(
                link != &profile["id"] && ids.contains(link.as_str().expect("related id")),
                "invalid skill edge"
            );
        }
    }
    let output = std::env::var_os("OUT_DIR").expect("cargo output directory");
    fs::write(
        Path::new(&output).join("skill-catalog.json"),
        serde_json::to_vec(&entries).expect("render skills"),
    )
    .expect("write skill catalog");
}

fn read_text(path: &Path) -> String {
    assert!(path.is_file() && !path.is_symlink(), "expected a regular skill file");
    fs::read_to_string(path).expect("UTF-8 skill text").replace("\r\n", "\n")
}
