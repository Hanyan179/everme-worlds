//! Parse only a formal, reviewed final. The two device reports are evidence
//! *about* a day, never an alternate source for the body or its authorship.
use chrono::NaiveDate;
use regex::Regex;
use ring::digest;
use std::sync::LazyLock;

use super::{DailyContent, DailyCoverage, DailyDevice, DailyNote};

macro_rules! pattern {
    ($name:ident,$source:expr) => {
        static $name: LazyLock<Regex> = LazyLock::new(|| Regex::new($source).expect("daily review grammar"));
    };
}
pattern!(FORMAL, r"^【今日总结｜([0-9]{4}-[0-9]{2}-[0-9]{2})｜正式 v([1-9][0-9]{0,8})】$");
pattern!(CLOCK, r"(?:^|[^0-9])([0-9]{1,2})[:：]([0-9]{2})(?:[^0-9]|$)");
pattern!(RANGE, r"([0-9]{1,2}[:：][0-9]{2})\s*(?:至|到|[-~—–～])\s*([0-9]{1,2}[:：][0-9]{2})");
pattern!(
    TIME_ONLY,
    r"^[0-9]{1,2}[:：][0-9]{2}(?:\s*(?:至|到|[-~—–～])\s*[0-9]{1,2}[:：][0-9]{2})?[\s，,。/|｜;；、）)]*$"
);
pattern!(DEVICE, r"(?i)Mac\s*Book(?:\s*Pro|\s*Air)?|Mac\s*Studio");
pattern!(BY, r"(?i)^(?:作者|署名|撰写者|执笔|记录者|by)(?:\s*[:：·｜|\-]\s*|\s+)(.+?)\s*$");
pattern!(NOTE, r"(?i)^(?:[一二三12][、.．]\s*)?AI\s*参与手记(?:\s*[｜|（(：:·—-]\s*(.{1,80}?)[)）]?)?$");
pattern!(
    PERSON,
    r"(?i)^(?:[一二三12][、.．]\s*)?我\s*的\s*一天(?:\s*[（(·｜|—-]\s*(?:由\s*)?ChatGPT\s*整理[)）]?)?$"
);
pattern!(
    RISK,
    r"(?i)(?:https?|file|ssh|sftp|postgres(?:ql)?|mysql|redis|mongodb)://|/(?:Users|home|var/folders)/|-----BEGIN [^-]*PRIVATE KEY|\b(?:gh[pousr]_|github_pat_|sk-|AKIA|ASIA|xox[baprs]-)\S{12,}|\bbearer\s+\S+|\beyJ[\w-]{10,}\.[\w-]+\.|(?:authorization|password|api[_-]?key|cookie|secret|token|密钥|密码|口令)\s*['”]?\s*(?:是|[=:：])\s*\S+|\b(?:[0-9]{1,3}\.){3}[0-9]{1,3}\b|\b[\w.+-]+@[\w.-]+\.[a-z]{2,}"
);
pattern!(NO_ACTIVITY, r"^(?:今日|今天|当天|当日|本日)?(?:明确)?(?:无活动|没有活动|无可报告活动)[。！.!]?$");

pub(super) struct Parsed {
    pub day: String,
    pub version: u32,
    pub content: DailyContent,
    pub hash: Vec<u8>,
}

pub(super) fn valid_day(text: &str) -> bool {
    text.len() == 10
        && !text.starts_with("0000")
        && NaiveDate::parse_from_str(text, "%Y-%m-%d").is_ok_and(|date| date.to_string() == text)
}

fn safe(text: &str) -> bool {
    !text.chars().any(|c| {
        (c.is_control() && !matches!(c, '\n' | '\t'))
            || matches!(c,'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}'|'\u{200b}'|'\u{feff}')
    }) && !RISK.is_match(text)
}

fn heading(text: &str) -> &str {
    text.trim()
        .trim_start_matches(['#', '-', '*', '•', ' '])
        .trim_end_matches(['*', '：', ':', ' '])
        .trim_start_matches('【')
        .trim_end_matches('】')
        .trim()
}

fn time(text: &str) -> Result<Option<String>, &'static str> {
    let Some(caps) = CLOCK.captures(text) else { return Ok(None) };
    let h = caps[1].parse::<u8>().map_err(|_| "invalidTime")?;
    let m = caps[2].parse::<u8>().map_err(|_| "invalidTime")?;
    if h > 23 || m > 59 {
        return Err("invalidTime");
    }
    Ok(Some(format!("{h:02}:{m:02}")))
}

fn through_time(field: &str) -> Result<Option<String>, &'static str> {
    if let Some(bounds) = RANGE.captures(field) {
        let start = time(&bounds[1])?;
        let end = time(&bounds[2])?;
        if start > end {
            return Err("invalidTime");
        }
        return Ok(end);
    }
    time(field)
}

fn coverage(line: &str, content: &mut DailyContent) -> Result<bool, &'static str> {
    let line = line.replace("**", "");
    let devices: Vec<_> = DEVICE.find_iter(&line).collect();
    if devices.is_empty() {
        return Ok(false);
    }
    let prefix = line[..devices[0].start()].trim();
    let missing_prefix =
        devices.len() == 1 && matches!(prefix, "未收到" | "缺少" | "缺报" | "缺报：" | "缺报:");
    if !missing_prefix
        && !prefix.is_empty()
        && !["覆盖", "设备", "来源", "截至", "数据范围", "记录范围", "输入", "双机"]
            .iter()
            .any(|p| prefix.starts_with(p))
    {
        return Ok(false);
    }
    let mut rows = Vec::new();
    for (i, device) in devices.iter().enumerate() {
        let end = devices.get(i + 1).map_or(line.len(), regex::Match::start);
        let value = &line[device.end()..end];
        // Do not mistake an ordinary sentence mentioning a laptop and a time
        // for a coverage declaration, or silently remove it from the prose.
        let field_value = value.trim_start_matches([' ', ':', '：', '｜', '|', '·', '（', '(', '—', '-']);
        if prefix.is_empty()
            && !TIME_ONLY.is_match(field_value)
            && ![
                "截至",
                "截止",
                "时间",
                "覆盖",
                "缺报",
                "已报",
                "未收到",
                "已收到",
                "无活动",
                "没有活动",
                "未提交",
                "未提供",
                "缺失",
                "无报告",
                "未上报",
                "未注明",
                "未知",
                "不明",
                "待核对",
                "待确认",
                "已提交",
                "已覆盖",
                "无事项",
                "零活动",
            ]
            .iter()
            .any(|item| field_value.starts_with(item))
        {
            return Ok(false);
        }
        let through = through_time(value)?;
        let absent = missing_prefix
            || ["缺报", "未收到", "未提交", "未提供", "缺失", "无报告", "未上报", "缺一", "缺少"]
                .iter()
                .any(|k| value.contains(k));
        let quiet = ["无活动", "没有活动", "无事项", "零活动"].iter().any(|k| value.contains(k));
        if absent && (quiet || through.is_some()) {
            return Err("coverageConflict");
        }
        let status = if absent {
            DailyDevice::Missing
        } else if quiet {
            DailyDevice::NoActivity
        } else if through.is_some()
            || ["已收到", "已覆盖", "已报", "已提交"].iter().any(|k| value.contains(k))
        {
            DailyDevice::Reported
        } else if ["待核对", "待确认", "未知", "不明"].iter().any(|k| value.contains(k)) {
            DailyDevice::Unknown
        } else {
            return Ok(false);
        };
        let book = device.as_str().to_ascii_lowercase().contains("book");
        rows.push((book, DailyCoverage { status, through }));
    }
    for (book, row) in rows {
        let field = if book { &mut content.macbook } else { &mut content.mac_studio };
        if field.status != DailyDevice::Unknown && *field != row {
            return Err("coverageConflict");
        }
        *field = row;
    }
    Ok(true)
}

fn author(text: &str) -> Option<String> {
    let name = text.trim().trim_matches(['*', '(', ')', '（', '）', '—', ' ']);
    let name = BY.captures(name).and_then(|c| c.get(1)).map_or(name, |m| m.as_str()).trim();
    (!name.is_empty()
        && name.chars().count() <= 60
        && !name.contains(['\n', '\r', '。', '！', '？', '、', '/', '&', '＆', '＋', '+'])
        && !["ai", "我", "本人", "未知", "待确认", "未署名", "未注明", "不明"]
            .contains(&name.to_ascii_lowercase().as_str()))
    .then(|| name.to_owned())
}

fn note(lines: &[&str], initial: Option<String>) -> Option<DailyNote> {
    let mut by = initial;
    let mut ambiguous = false;
    let mut body = Vec::new();
    let last = lines.iter().rposition(|l| !l.trim().is_empty());
    for (i, line) in lines.iter().enumerate() {
        let label = heading(line);
        let is_byline = BY.is_match(label) && label.chars().count() <= 68;
        let signature = if is_byline {
            author(label)
        } else if last == Some(i) && line.trim().starts_with('—') {
            author(line)
        } else {
            None
        };
        if let Some(signature) = signature {
            if by.as_ref().is_some_and(|a| *a != signature) {
                ambiguous = true;
            }
            by = Some(signature);
        } else {
            if is_byline {
                ambiguous = true;
            }
            body.push(*line);
        }
    }
    if ambiguous {
        by = None;
        body = lines.to_vec();
    }
    let text = body.join("\n").trim().to_owned();
    (!text.is_empty()).then_some(DailyNote { author: by, text })
}

pub(super) fn validate(content: &DailyContent) -> Result<(), &'static str> {
    if content.body.trim().is_empty() {
        return Err("noBody");
    }
    if content.body.len() > 128 * 1024
        || content.gaps.len() > 30
        || content.gaps.iter().any(|g| g.trim().is_empty() || g.len() > 1200)
    {
        return Err("invalid");
    }
    if !safe(&content.body) || content.gaps.iter().any(|g| !safe(g)) {
        return Err("sensitive");
    }
    if let Some(n) = &content.note {
        if n.text.trim().is_empty()
            || n.text.len() > 48 * 1024
            || n.author.as_ref().is_some_and(|a| author(a).as_ref() != Some(a))
        {
            return Err("invalidAuthor");
        }
        if !safe(&n.text) || n.author.as_ref().is_some_and(|a| !safe(a)) {
            return Err("sensitive");
        }
    }
    for device in [&content.macbook, &content.mac_studio] {
        if matches!(device.status, DailyDevice::Missing | DailyDevice::Unknown) && device.through.is_some() {
            return Err("coverageConflict");
        }
        if let Some(t) = &device.through
            && time(t)?.as_deref() != Some(t)
        {
            return Err("invalidTime");
        }
    }
    if content.body.lines().any(|l| NOTE.is_match(heading(l)) || FORMAL.is_match(l.trim())) {
        return Err("mixed");
    }
    Ok(())
}

pub(super) fn formal(raw: &str) -> Result<Parsed, &'static str> {
    let text = raw.trim().trim_start_matches('\u{feff}').replace("\r\n", "\n").replace('\r', "\n");
    let mut lines = text.lines();
    let header =
        lines.next().ok_or("invalid")?.trim().trim_start_matches('#').trim().trim_matches('*').trim();
    if header.contains("试报") || header.contains("试运行") || header.contains("测试稿") {
        return Err("trial");
    }
    if header.starts_with("【当日事项") || header.starts_with("【本机简报") {
        return Err("brief");
    }
    if header.contains("回执")
        || header.contains("收条")
        || header.starts_with("已收到")
        || header.starts_with("已确认")
    {
        return Err("receipt");
    }
    let Some(caps) = FORMAL.captures(header) else { return Err("header") };
    let day = caps[1].to_owned();
    if !valid_day(&day) {
        return Err("invalidDate");
    }
    let version = caps[2].parse::<u32>().map_err(|_| "header")?;
    if !safe(&text) {
        return Err("sensitive");
    }
    let mut content = DailyContent::default();
    let mut body = Vec::new();
    let mut journal = Vec::new();
    let mut writing_note = false;
    let mut by = None;
    let mut gaps = false;
    for line in lines {
        let label = heading(line);
        if label.starts_with("今日总结｜")
            || label.starts_with("当日事项｜")
            || label.starts_with("收条｜")
            || label.starts_with("回执｜")
        {
            return Err("mixed");
        }
        if let Some(c) = NOTE.captures(label) {
            if writing_note {
                return Err("mixed");
            }
            writing_note = true;
            if let Some(extra) = c.get(1) {
                let text = extra.as_str().trim();
                if BY.is_match(text)
                    || ["chatgpt", "codex", "claude", "gemini"].contains(&text.to_ascii_lowercase().as_str())
                {
                    by = author(text);
                } else {
                    journal.push(text);
                }
            }
            continue;
        }
        if PERSON.is_match(label) {
            if writing_note {
                return Err("mixed");
            }
            gaps = false;
            continue;
        }
        if writing_note {
            journal.push(line);
            continue;
        }
        if matches!(
            label,
            "ChatGPT 整理"
                | "由 ChatGPT 整理"
                | "整理者：ChatGPT"
                | "整理：ChatGPT"
                | "覆盖范围"
                | "设备覆盖"
                | "来源与覆盖"
        ) {
            continue;
        }
        let mut gap = label.split_once(['：', ':']).and_then(|(name, value)| {
            matches!(name.trim(), "缺口" | "数据缺口" | "覆盖缺口" | "输入缺口" | "未覆盖")
                .then_some(value.trim())
        });
        if matches!(label, "缺口" | "数据缺口" | "覆盖缺口" | "输入缺口") {
            gaps = true;
            continue;
        }
        if gaps && line.trim().starts_with(['-', '•', '*']) {
            gap = Some(label);
        }
        if let Some(value) = gap {
            if !matches!(value, "" | "无" | "无。" | "暂无" | "没有") {
                content.gaps.push(value.to_owned());
                coverage(value, &mut content)?;
            }
            continue;
        }
        if coverage(label, &mut content)? {
            continue;
        }
        if !label.is_empty() {
            gaps = false;
        }
        if matches!(label, "今日状态：无活动" | "状态：无活动" | "当日状态：无活动") {
            content.no_activity = true;
            continue;
        }
        body.push(line);
    }
    body.join("\n").trim().clone_into(&mut content.body);
    if content.body.is_empty() && content.no_activity {
        content.body = "今日无活动。".into();
    }
    if NO_ACTIVITY.is_match(&content.body) {
        content.no_activity = true;
    }
    content.note = note(&journal, by);
    validate(&content)?;
    let hash = digest::digest(&digest::SHA256, text.as_bytes()).as_ref().to_vec();
    Ok(Parsed { day, version, content, hash })
}
