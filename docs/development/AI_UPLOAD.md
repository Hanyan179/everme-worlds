# 让 AI 把文档存进 Everme

在已经装好 Everme 的电脑上，可以对 AI 说：“把这份文档存到 Everme 草稿，把预览链接给我。”AI 可以使用 `everme-upload` 技能或站点接口。保存后的内容在后台 **文档** 中，和手动创建的文档使用同一个编辑器。

### 准备正文

提交标题、正文和格式。普通文字、表格和代码使用 Markdown。需要图表、可复制提示词等内置组件时，选择 MDX，并按[正文生成规则](../../packages/mdx-core/article-guide.md)使用注册组件和字面量属性。上限为 512 KiB UTF-8 正文。飞书、Word、PDF 等来源由外部工具读取，AI 负责将用户选定的内容转换后提交。

### 从本地文件上传

在已安装项目依赖的 Everme 仓库运行以下命令。省略标题时，优先使用文首的一级标题，其次使用文件名。

```sh
node scripts/everme-upload.mjs ./项目复盘.md
node scripts/everme-upload.mjs ./周报.mdx --title "项目周报"
node scripts/everme-upload.mjs - --title "会议记录" --format markdown < ./会议记录.md
```

本机默认使用 `http://127.0.0.1:14998` 和该安装的站长凭据。连接自己的远端实例时，在运行环境中设置 `KOIMSURAI_API_URL` 为站点 HTTPS 地址，并提供该站点的 `KOIMSURAI_ADMIN_TOKEN` 或专门指定的站长凭据。远端连接只使用显式配置的凭据。请将凭据留在运行环境中。

需要归类时，用上传回执中的文档编号和版本调用 `koimsurai_update_post`，传入 `expected_revision`、可选的 `category` 和 `tags`。先查站点已有分类与标签，再按[文档维护约定](DOCUMENTS.md)决定归属。

### 从 MCP 或 HTTP 提交

已连接 Everme 内容 MCP 的 AI 可以直接调用 `everme_upload_document`。独立客户端也可以向站点的 `POST /everme/documents` 提交相同的 JSON，使用 `Content-Type: application/json` 和站长的 Bearer 授权。

```json
{
  "title": "本周的决定",
  "format": "markdown",
  "content": "## 决定\n\n先验证文档能在后台保存和预览。"
}
```

成功后得到 `id`、`content_revision`、`status: "draft"` 和 `edit_path`。将站点地址与 `edit_path` 拼接即可打开后台预览。CLI 也直接返回 `edit_url`。相同标题、正文、格式和站点原始语言已有同一份草稿时，返回原 ID 和 `reused: true`。内容有变化则保存一份新草稿。要修改指定的稿件，使用原编辑接口并带上读取时的版本号。

HTTP 新建返回 201，复用返回 200，格式校验失败返回 422。格式错误可以根据反馈修改后再次提交。上传流程只接受草稿内容，公开发布在后台另行操作。


### X 文章和动态

同步本人 X 文章时，在同一提交中增加 `x_source`，包含原帖地址 `url` 和带时区的首次发布时间 `published_at`，编辑过的帖子可带 `original_id`。X 稿件按源编号匹配，独立于普通文档按正文复用的规则。同步结果见[外部内容同步](../modules/EXTERNAL_SYNC.md)。普通动态请使用该处列出的私有动态接收端点。
