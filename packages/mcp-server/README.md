# @everme/mcp-server

第一次连接自己的 AI，请从[私人资料维护](MAINTENANCE.md)开始。精简入口可以维护草稿、私人场景和项目记录，也可以[自动接收录音](MAINTENANCE.md#自动接收录音)。下文的完整管理入口还包含发布与删除能力。

Everme 後台 **MCP server（stdio）**——把後端的 admin REST API 包成 MCP 工具，讓 Claude
（Code / Desktop）能直接讀寫網站後台：發文、改文、發布、查統計、管分類/標籤/碎念、觸發相簿同步。

## 連線與文檔上傳

从发行包根目录为客户端设置 KOIMSURAI_API_URL 指向自己的安装。站长访问凭据仅从受保护的运行环境提供。

| 環境變數 | 用途 |
| --- | --- |
| `KOIMSURAI_API_URL` | 站點根位址。遠端使用 HTTPS。 |
| `KOIMSURAI_ADMIN_TOKEN` | 指定該站點的既有管理 token。 |
| `KOIMSURAI_ADMIN_USERNAME`、`KOIMSURAI_ADMIN_PASSWORD` | 使用該站點的管理帳密登入。 |
| `KOIMSURAI_ENV_FILE` | 明確指定憑據檔。本機預設可讀專案根目錄的 `.env.backend`。 |

`everme_upload_document` 接收標題、Markdown 或受控 MDX 正文，驗證後存為草稿並讀回。其他管理工具沿用原有 ID，可以更新指定文章、管理分類或執行獨立的發佈操作。上傳契約、命令列與 HTTP 範例見[AI 上傳文檔](../../docs/development/AI_UPLOAD.md)。

### 多語系（i18n）

站台支援 5 語：`zh-TW`（來源）／`zh-CN`／`en`／`ja`／`ko`。**沒有獨立的 i18n 工具**——譯文是
`create_post` / `update_post` 的參數：

- `source_language`：來源語言（`title`/`content`/`excerpt` 是哪一語寫的），預設 `zh-TW`。
- 譯文欄（皆可選）：`title_en` / `content_en` / `excerpt_en`、`title_ja` / `content_ja` / `excerpt_ja`、
  `title_ko` / `content_ko` / `excerpt_ko`、`title_zh_cn` / `content_zh_cn` / `excerpt_zh_cn`。
- **簡體 `zh-CN` 通常不手填**：建好繁體後呼叫 `generate_post_zh_cn`（OpenCC 繁→簡自動生成）。
- 某語譯文留空 → 前端該語自動 fallback 回來源語言，不會壞頁。

> ⚠️ 破壞性 / 有副作用的工具（`delete_*`、`set_post_status` 發布、`create_post` 帶
> `send_newsletter=true` 會寄信給訂閱者、`gallery_sync` 耗時）在描述中都有標注；MCP client
> 呼叫前會讓你確認。

## 開發

```bash
pnpm --filter @everme/mcp-server start       # tsx 直接跑
pnpm --filter @everme/mcp-server typecheck   # tsc --noEmit
pnpm --filter @everme/mcp-server build        # → dist/（.mcp.json 用 tsx 跑源碼，不需先 build）
```

新增工具：在 [`src/tools.ts`](src/tools.ts) 的 `makeTools()` 陣列加一筆（`name` /
`description` / `inputSchema` JSON Schema / `handler`），無需動 `index.ts`。
