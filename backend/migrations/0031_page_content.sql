-- 頁面內容：關於、作品、航行日誌、此站點的問答、設備這幾頁由站長填的資料（backend/src/handlers/page_content.rs）。
-- 一頁一列，value 是那一頁的 JSON；還沒有這一列＝那一頁是空的。
CREATE TABLE IF NOT EXISTS page_content (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
