# Everme 开发约定

优先阅读 [README](README.md)、[项目方向](docs/PROJECT_BRIEF.md) 和 [来源](NOTICE.md)。默认在自己的本机实例验证，使用当前安装的服务接口。不要复用其他站点的配置、数据卷、头像或作品。

- 收到“帮我启动”、安装、接入或首次使用请求时，先读 [everme-start](.agents/skills/everme-start/SKILL.md)。启动请求在对话中执行 `node scripts/everme.mjs check` 和必要的 `node scripts/everme.mjs start`。已有明确任务时直接按相应能力处理。
- 页面管理与外部 AI 共用后台权限、内容、版本和发布规则。新内容默认留作私人草稿，具体公开目标由站长明确指定。拒绝旧版本后先读回差异。不把数据库、账号配置、令牌、私有文件、个人画像或工作资料放进源码、示例或公开文稿。
- 用户描述画面、想做自己的世界或改一处交互时，直接按 [everme-scenes](.agents/skills/everme-scenes/SKILL.md) 在当前工程实现。构想由用户决定，缺少关键意图才问本人，不默认套用原作者的主题，不要求用户先看演示、选模板或编写提示词。不要将用户原话或聊天存进项目。
- 在当前目录运行 `node scripts/everme-scenes.mjs inspect` 定位接口。用合成编号验证空景、单项、多组、打开、返回、触摸、键盘和减少动态效果。新画风更新前后端，按授权接入本人资料。不要把站内上传的代码放进主站执行。修改后台控件先复用 AdminGlass 和 AdminFields。保留 Liquid Glass 上游组件与出处。
- 文稿使用 [everme-studio](.agents/skills/everme-studio/SKILL.md) 与 [文稿规则](packages/mdx-core/article-guide.md)。[everme-upload](.agents/skills/everme-upload/SKILL.md) 通过内容接口上传草稿。启用站内 AI 需要站长自己的服务配置。
- 前端检测用 `node scripts/local-site.mjs typecheck`、`node scripts/local-site.mjs test` 和 `node scripts/local-site.mjs build`。后端使用 Rust、SQLx、SQLite，类型由 `backend/src/bin/export_types.rs` 生成。变更接口同步 OpenAPI、导出类型和相关集成测试。保护数据库、上传目录和原配置的备份。
- 区分本地测试、人工验收和正式发布。开源时核对许可、源码提供和内容归属，发布物使用独立干净的源目录。
