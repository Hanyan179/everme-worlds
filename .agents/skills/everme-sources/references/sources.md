# 从来源准备私有快照

从本人授权的范围开始。脚本按需运行，无网站凭据、常驻进程或调度。用不同的 `scope` 别名隔离来源账号和租户，同一账号重复采集时保持一致。切换账号须换别名。别名不能含凭据。输入和输出都放在 Git 目录以外。

```sh
umask 077
root=$(mktemp -d "$HOME/everme-input.XXXXXXXX")
python3 -B scripts/connect.py github --scope personal --out "$root/repos.jsonl"
python3 -B scripts/connect.py feishu --scope work --doc "$DOCUMENT_URL" --out "$root/docs.jsonl"
python3 -B scripts/intake.py plan "$root/repos.jsonl" "$root/docs.jsonl" --out "$root/snapshot"
python3 -B scripts/intake.py check "$root/snapshot"
```

按实际来源选用命令，不必备齐示例中的账号。每次选择一个新目录。`check` 验证记录和清单的一致性，不能替代真实来源、业务归属或授权核对。

| 来源 | AI 应完成的动作 |
| --- | --- |
| GitHub | 用已授权的 GitHub 连接器，或本机 `gh`。上例只列本人名下仓库。选择适合的项目后，再按需补分支、提交与说明。分清仓库所有人、上游作者、参与角色和真实交付。 |
| 飞书 | 可用 `lark-cli drive +search --as user --created-by-me --page-size 20 --sort edit_time` 发现由本人创建的资料。按 `has_more` 和 `--page-token` 续读，禁止输出翻页令牌。确认文档范围后用 `--doc` 指明一篇或多篇原始链接。Wiki 节点和正文为同一对象时用正文编号合并，保留原始入口。创建者、所有者和作者分别核实。直接列目录不等同于获取正文或附件。 |
| Codex 与 ChatGPT | 用获授权的会话工具查看用户发言，按需覆盖归档。把自己核对过的输入转换成下方数组，排除系统、代理委派、工具轨迹和自动化提示。话题、转贴、代写请求、助手答复不能直接认定为自述。网页记忆只作为参照，记录来源和观察时点，保留与原始发言的差异。 |
| 录音程序 | 只整理人物资料时，按下方本机资料方式登记引用。站长明确要求把录音和转写自动接收到自己的资源库时，读取 [everme-maintain](../../everme-maintain/SKILL.md) 并核对站点接收能力。原音由本机客户端提交，不传给模型。 |
| 本机资料 | 指定的媒体使用 `connect.py asset --scope local --asset-id keepsake-01 --file "$FILE" --out "$root/media.jsonl"`。文件编号由使用者的已有清单或 AI 首次创建并延续。只保存文件名、类型、大小和校验值。绝对路径只留在本机私有映射表，二进制不上传。 |
| X | 取既有 Skill 的本人批次、最早版本编号和回执。先做本地结构校验，和站内原地址对照后复用原编号。普通帖与独立文章保持原来的类型。 |
| QQ 音乐 | 仅按请求从本人授权的导出或可见列表取得元数据。歌曲与喜欢、最近列表及歌单成员分开保存。用户仅需要少量时停在已有样本，记录覆盖范围。不要补猜时间、播放次数或链接，不复制音频。 |

## 转换助手拿到的输入

以下均为合成数据。由 AI 构造 JSON 文件，用户无需自己录入。`messages` 和 `qqmusic` 分别接收对应的数组。

```json
[{"provider":"codex","origin":"user","role":"user","thread_id":"conversation-a","message_id":"m1","time":"2026-02-04T18:30:00+08:00","title":"周末路线","text":"上周去了海边。"}]
```

```json
[{"type":"recent","id":"recent","name":"最近播放","total":500,"items":[{"rank":1,"title":"示例曲目","artist":"示例乐队","album":null,"duration_ms":176000}]}]
```

```sh
python3 -B scripts/connect.py messages --scope personal --file "$MESSAGES" --out "$root/chat.jsonl"
python3 -B scripts/connect.py qqmusic --scope personal --file "$MUSIC" --out "$root/music.jsonl"
```

支持 `favorites`、`recent`、`playlist`。批次中同一列表只出现一次，提供从第一项开始连续的样本。保留来源显示总数和本次采到的数量。能取得真实曲目编号时填写 `external_id`。其余记录的元数据匹配只是核对建议。喜欢标记不一致时保留两条观测，禁止自动取消喜欢或推断历史行为。

## 新增来源和重复采集

每行一个 JSON 对象。`source.provider`、`scope` 和带对象类型前缀的 `id` 一起标识来源。可以另外记录 `at`、`version` 和无查询参数的 HTTPS 原址 `url`。未知时刻直接省略，只知道年份的事件时间放在人物记录里。原址在同一平台下变化时，继续沿用稳定来源编号。

```json
{"source":{"provider":"journal","scope":"personal","id":"entry:42","at":"2026-02-04"},"title":"海边","kind":"event","state":"candidate","data":{"fact":"去了海边","date_basis":"本人回顾"},"tags":["旅行","朋友"]}
```

- `kind` 取 `document / thought / project / asset / track / playlist / event / message / link`。`category` 为可选的单一内容主分类，`tags` 为建议词。人物维度在另一层维护。
- `state` 为 `reference` 原始依据、`candidate` 整理候选、`review` 待核对或 `matched` 已核实的站内对象。只有 `matched` 携带 `target`，包含真实 `kind`、`id`，有站内修订号时保留 `revision`。`relations` 为来源自身的关系记录。
- `plan` 输出 `records.jsonl` 和 `manifest.json`。可指定 `--previous "$OLD"`，或用 `python3 -B scripts/intake.py diff "$OLD" "$NEW" --keys` 查看待处理编号。同批同源同内容折叠，冲突整批停止。跨批变化只标 `changed_review`，缺失项不删除。局部批次不可充当完整同步基线。
- 接收服务可用后也应使用原站权限与版本检查。重复项走原回执。双方都改过、已发布、已回收、身份不明或来源读取失败时保留原状态。只有完成接收和逐项回读才更新成功位置。离线差异只代表源快照之间的比较。
