# 外部 Codex 写作

以这个仓库的真实路径为项目根目录；技能通过符号链接安装时先解析链接。材料、要求和目标条目来自当前用户，不从站内其他私有内容补写故事。

## 起草与修改

- 读取[统一正文规则](../../../../packages/mdx-core/article-guide.md)。需要图表或交互时，读取[组件目录](../../../../packages/mcp-server/src/blocks.ts)中相关条目的属性和示例；已连接内容 MCP 也可调用 `koimsurai_authoring_guide` 和 `koimsurai_list_blocks`。
- 用 Markdown 写普通文稿；含组件时保存 `.mdx`。不要导入 React、编写事件处理器或把整篇套进代码围栏。组件属性仅用字面量。没有站内 `render_interaction` 工具时，直接写目录支持的 `<Interactive view={…} />`，它由 Everme 的统一渲染器提供交互。
- 明确区分事实、作者观点和演示数据。计算器只表示给定数值关系；例如固定成本加每篇成本乘篇数，用 `base + terms` 表达。复杂非线性计算不伪装成线性结果，可改成场景比较并说明限制。
- 指定扩写或缩写片段时，保留其事实、单位、引语、链接和前后语境，只替换指定范围；缺失事实保持待核对。修改已有文档先读当前正文和 revision，提交时使用该 `expected_revision`，冲突后重新读稿。

## 校验和交付

把正文保存为本地文件，运行以下命令（需项目依赖已安装）：

```sh
node <项目根目录>/.agents/skills/everme-studio/scripts/validate-draft.mjs <正文绝对路径.mdx>
```

此命令复用内容 MCP 的校验器，离线检查 Markdown/MDX 与注册组件数据；不读取凭据、不连接站点、不保存内容。报错后按错误修正再验。它不能证明浏览器交互正常；如果本次要求可用的交互成果，预览并实际切换选项、勾选或调整参数，核对可见结果和正文一致。

用户要求保存到 Everme 时，接续[上传 Skill](../../everme-upload/SKILL.md)，使用 `everme_upload_document` 或现有 `scripts/everme-upload.mjs`，不另做数据库或文件内容源。新稿默认草稿；更新已有稿件用原内容接口携带 revision。若返回条目 ID 后读回失败，先查该 ID，不盲目再建一篇。仅获得写作授权时，交付本地正文即可。

返回正文或草稿编辑链接，并分别说明内容校验、实际交互、保存读回和发布哪些已完成。不要把通过编译或上传成功说成已发布。
