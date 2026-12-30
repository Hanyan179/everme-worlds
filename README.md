# Everme · 你的个人世界

**如果能走进自己写过的文字，你会先去哪里？**

一条随手记下的想法，在山水里是一封船上的信，在海底是鲸背上的一点光。打开它们，读到的是同一条记录。改一次原文，下一次从哪里走进去，看到的都是新版。

<p>
  <img src="public/worlds/low-power/look-ink-flight.webp" width="49%" alt="山水间的一叶扁舟，船上有信" />
  <img src="public/worlds/low-power/look-night-drift.webp" width="49%" alt="穿过水下岩洞，光线落向海底" />
</p>

[A universe of your own · English](README.en.md) · [本机启动](#在本机启动) · [场景创作](.agents/skills/everme-scenes/SKILL.md) · [资料接入](packages/mcp-server/MAINTENANCE.md) · [许可与来源](NOTICE.md)

这是一个可以独立运行的个人网站，带私有后台、场景源码与给编程助手的工作说明。你在自己的电脑上记录、分类、关联和修改内容，决定哪些只留给自己，哪些让人来访时看见。站点从空白内容开始。

## 用编程助手开始

把下面这段话交给自己的 Codex 或其他编程助手。

> 请将 https://github.com/Hanyan179/everme-worlds 克隆到一个新目录，读取 AGENTS.md，帮我在本机启动。已有安装先核对并沿用。验证首页、后台和接口，给我可打开的地址。先不导入、发布任何资料。

已经在项目里，直接说「帮我启动」即可。第一次需要 Node.js、npm 和正在运行的 Docker。启动和手动写作都不依赖在线模型或插件。

## 第一条记录，从哪里打开

1. 在后台写一份文档或一条动态，先保留为私人草稿。打开[资源库](http://127.0.0.1:14998/admin/resources)核对原件，按自己的方式建立分类和标签。
2. 到[自建场景](http://127.0.0.1:14998/admin/scenes)选择原件、地点和画风，保存并预览。也可以按分类或标签收录。多个场景可以引用同一条记录。
3. 想换掉整个画面，告诉助手你想看见什么、点哪里、怎样回来。它会在你的源码里找出需要改动的场景，动手实现并检查手机和桌面的交互。无需把个人资料或构想提交到公共仓库。
4. 想和别人分享，可以选编访客能读的内容，或到[视频策划](http://127.0.0.1:14998/admin/scene-films)编排镜头、检查原件版本、导出字幕，附上在本机剪好的审片。私人选编和审片不会自动发布。

## 在本机启动

需要 Node.js 26、npm 和带 Compose 的 Docker。首次安装需要网络以取得依赖和容器镜像。已在 Apple Silicon 的 Docker Desktop 上验证，前端运行基础镜像使用 Linux AMD64。其他平台尚需实机确认。前端为 React 与 TanStack Start，后端为 Rust 与 axum，数据存入 SQLite 和独立的上传卷。

克隆仓库后在工程根目录运行。已经下载源码时，可直接从第三行开始。首次构建需要下载依赖和基础镜像。

```sh
git clone https://github.com/Hanyan179/everme-worlds.git
cd everme-worlds
node scripts/everme.mjs check
node scripts/everme.mjs start
```

- 打开[访客首页](http://127.0.0.1:14998/)和[站长后台](http://127.0.0.1:14998/admin/dashboard)。首次初始化会在本目录创建 `.env` 和 `.env.backend`，已有文件会保留。登录名和初始随机密码分别是后一个文件中的 `ADMIN_USERNAME` 和 `ADMIN_PASSWORD`。只在自己设备上查看，不要将文件或密码交给对话、示例或代码仓库。
- 第一次看到的星空没有个人内容。登录以后，进入[私人世界](http://127.0.0.1:14998/?edition=private)可以走到所有场景。站长在「场景管理」分别维护星图入口、地点选编和场景之间的连接。只有明确开放的内容才面向访客。
- 编辑源码后重新执行 `build` 和 `restart` 更新前端。后端变更后运行 `up`。日常写作和调整选编使用后台保存，不用重建前端。
- `node scripts/local-site.mjs status` 查看容器。`node scripts/local-site.mjs stop` 停止当前安装，保留数据卷。实例名称来自 `.env`。请妥善保管配置、原数据库、上传目录和相册。已保存 AI 凭据时须保留原配置加密密钥。
- 服务只绑定回环地址。在有其他实例的机器上，先确认 14998 端口可用。目录移动时带上原来的两份配置。不要复制配置作为另一套新安装。

独立版有自己的迁移记录。新建安装请使用空数据卷，已有独立版需保留原配置和数据卷。请勿直接挂载其他版本的数据库。

## 用自己的 Codex 工作

[第一次对话](.agents/skills/everme-start/SKILL.md)帮助你决定从哪里开始。AI 会按你说的目标选择工具。你不需要记住下面的名称。

- [整理资料](.agents/skills/everme-sources/SKILL.md)从你指定的来源准备私有材料，标出出处、重复和需要确认的部分。整理结果先留在本机。
- [每日回顾](http://127.0.0.1:14998/admin/daily)可以粘贴自己的正式稿。想从固定对话导入时，才在本机 `.env` 中设置 `EVERME_DAILY_CONVERSATION_ID` 为该对话地址中 `/c/` 后的编号，运行 `node scripts/local-site.mjs up` 让后台加载配置。助手只提交你授权的成稿并核对版本。绑定本身不抓取对话，也不安排定时任务。正式稿可以从私人星环按日期读到。
- [私人资料维护](.agents/skills/everme-maintain/SKILL.md)可以查重、编辑草稿、整理标签、将同一份资料放到不同地点。先按[接入说明](packages/mcp-server/MAINTENANCE.md)连接自己的站点。
- 想留住自己说过的话，可以[连接录音程序的导出目录](packages/mcp-server/MAINTENANCE.md#自动接收录音)。原音和后到的转写会进入同一条私人资料，手写批注单独保留。
- [场景创作](.agents/skills/everme-scenes/SKILL.md)可以在源码中改画面、交互和转场。只想换一批展示内容时，直接在「场景管理」调整选编即可。
- [文稿创作](.agents/skills/everme-studio/SKILL.md)与[保存草稿](.agents/skills/everme-upload/SKILL.md)用于写作和上传指定的文档。站内写作服务单独配置。

想单独试做画面，可先看[场景创作包](scene-kit/README.md)。在本机运行 `node scripts/everme-scenes.mjs preview` 可以用合成编号试走画面。详见[从场景到内容](docs/development/SCENES.md)。权限、工作副本、旧版本拒绝与上传规则见[文档维护](docs/development/DOCUMENTS.md)和[内容接口](docs/development/AI_UPLOAD.md)。

## 检查与分发

```sh
node scripts/local-site.mjs typecheck
node scripts/local-site.mjs test
node scripts/everme-scenes.mjs check
```

上游代码按 AGPL-3.0-only 许可。本包不含任何个人站点的运行时数据、上传内容、授权文件或版本库历史。`SHA256SUMS` 列出发包时的源文件摘要。请在首次修改前核对。公开运行修改版前，检查[来源、许可和完整源码提供](NOTICE.md)。
