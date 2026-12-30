# 私人数据维护

## 分享画面与持续接收

个人站的站长插件提供 `everme_export_scene_template`。分享时仅取 `template`。接收方先核对自己站点登记的画风和资料，使用 `everme_plan_scene_from_template` 与本地选择预演。缺少画风时先在创作包试做及登记，未核对的代码不能装进主站。只有接收方授权后才用 `everme_save_scene` 新建私人场景。

新资料先按稳定来源和版本用 `everme_plan_upload` 预演，按授权调用 `everme_upload_resources`。以 `everme_get_upload` 核对入库，以 `everme_get_scene` 核对入景。两个结果分开报告。创作包的小型场景客户端只提供选编、连接与项目笔记工具。个人站的自动接收使用完整站长插件。

主仓默认指向本机开发站。独立包先把 `KOIMSURAI_API_URL` 设为本人指定的安装地址，并在受控环境中提供站长认证。不得将密码或令牌写入工作文件或命令输出。只连接明确的目标。

## 第一次接手一座站点

1. 先确认站长指定的安装地址、允许读取的范围、要维护的地点和视角。查看实际可用的工具清单。缺少站点授权时只用合成编号演示，不猜测本人资料。独立场景包可以先创作画风。
2. 先理解四个概念。**资料**有唯一编号和版本。**选编**按顺序引用资料。**连接**记录从哪件资料走到哪件资料及原因。**画风**决定呈现方式，可以与其他画风共用一个地点的选编。更换画风无需复制资料。星图入口、书房旅程另有维护页面。
3. 经授权用 `everme_read_private_place` 读取目标地点，再用 `everme_find_place_sources` 按类型与关键词分页查找。仅在需要跨景时读取相应连接。先返回一份简短核对结果，列出地点、现有数量、失效引用、拟增加或移除的正式编号和不确定项。不要把全站私人内容作为默认上下文。
4. 在后台「场景管理」直接点地点，切到相应视角，在「选择资源」中按类型、形式或多标签查找。「同时符合」取交集，「符合任一」取并集。「保存为常用条件」只记住该地点、该视角的筛选，选编需要另行保存。场景 MCP 的查找参数以实际工具为准，不把后台筛选字段透传给不支持的工具。
5. 已有资料只引用。新资料由有对应权限的内容工具先存为私人草稿，回读编号和状态后再编排。场景专用 MCP 只维护私人选编、连接和已有项目记录。不能用它创建任意类型、替换访客数据或发布。缺少合适类型时保留来源和待确认字段，不虚构网址、播放时间或归属。
6. 先预演，按授权范围保存，回读编号、顺序、修订号和连接。预演与正式写入分开报告。新地点需要先确认要表达什么、读者会打开什么、现有地点能否复用。自定义数据对象和新增地点的注册协议仍待设计。

## 独立命名的私人场景

后台从「资源库」的当前筛选或勾选记录进入「自建场景」。同一地点可以有多套主题，互不覆盖。此功能由站长助手提供。仅有场景专用工具时，先确认工具清单，不把独立主题改写为默认选编。

- `everme_list_scenes` 返回已登记地点、画风和已有自建场景。修改时先 `everme_get_scene`，使用原 `id`、`revision` 和完整配置。新建省略两者。
- `everme_plan_scene` 手选示例为 `{"name":"沿途所见","place":"coast","look":"look-night-drift","keys":["document:7","image:sample"]}`。自动示例为 `{"name":"沿途所见","place":"coast","rule":{"category_id":3,"tag_ids":[2],"limit":24}}`。示例编号只作说明，实用时必须替换为授权范围内查到的真实编号。
- 自动匹配基于资源库五类资料，按最近更新排序，最多 100 项。主分类包含子分类，0 表示未分类。多标签默认全部命中，`match_any` 为真取任一。`untagged` 只匹配无标签。删除筛选项会暂停匹配。不能把条件失效当作无条件收录。
- 预演不写入。按授权把返回的 `save` 对象原样提交给 `everme_save_scene`。核对 `verified`、`selection_current`、回读结果和 `preview_path`。重试复用同一个场景编号。自动匹配只在读取时更新，无须定时任务。不会发布资料、创建外部执行器或改变访客页面。

## 选编与连接

```sh
node scripts/everme-scenes.mjs status
node scripts/everme-scenes.mjs list --kind document --q "海"
node scripts/everme-scenes.mjs show coast
node scripts/everme-scenes.mjs plan coast selection.json
node scripts/everme-scenes.mjs apply coast selection.json
node scripts/everme-scenes.mjs show links
```

`selection.json` 示例使用 `{"revision":0,"items":[{"kind":"document","id":7}]}`。换成刚读到的版本和真实来源。对变动的选编，预演会向本人安装的后台核对来源可用性，不写入选编。文档、动态用数字编号，项目和收藏用字符串编号。`append` 去重追加。`replace` 完整替换顺序，仅在明确要求且核对移除项后使用。单个地点最多 100 项。

地点有 `valley`、`prairie`、`coast`、`alpine`、`blackhole`、`comet`、`saturn`。两端先保存，再用 `plan links` 和 `apply links` 连接。示例仅用于理解结构，不能当作真实资料导入。

```json
{"revision":0,"links":[{"from":{"scene":"coast","reference":{"kind":"document","id":7}},"to":{"scene":"comet","reference":{"kind":"product","id":"demo"}},"caption":"看看这项尝试留下了什么。"}]}
```

## 私人项目记录

`show project ID` 只显示版本和数量。经授权核对原文时再加 `--details`。`plan project ID notes.json` 和 `apply project ID notes.json` 只维护指定项目的私人字段。一次读取一个项目，修订号由整份登记共享。新增事件保留出处，日期可按已知精度写年、年月、完整日期、带时区时间或空字符串。演示、计划、代码、部署与验收分别记录。

```json
{"revision":2,"fields":{"methods":"本地纸张模型"},"appendEvents":[{"occurred":"2026-10","fact":"完成纸样。","source":"工作日志中的原记录"}]}
```

MCP 对应 `everme_find_place_sources`、`everme_read_private_place`、`everme_plan_private_place`、`everme_save_private_place`。连接使用同前缀的 `read_private_connections`、`plan_private_connections`、`save_private_connections`。项目使用 `read_project_notebook`、`plan_project_notebook`、`update_project_notebook`。

## 自动更新和停止

正式内容沿引用更新，通常不用重新导入。已有本地工具需要持续追加时，站长可在前台运行 `watch coast selection.json`、`watch links connections.json` 或 `watch project ID notes.json`。默认仅预演，显式 `--apply` 才在文件保存时追加。启动不导入原文件。每次保存都要带正确修订号。Ctrl+C 结束。不要替站长安装后台任务。

后台的「预看排布」可以对照未保存的顺序。若你只在末尾追加了新引用，站长可在后台对照差异并主动接入新增项，再决定是否保存。对方未保存的顺序无法通过 CLI 读取。

版本冲突、来源不存在、权限不足或回读不一致时，停止该写入，读取最新版本并展示差异。不要用新版本号强行重放旧的全量内容。站长授权私人维护不包含发布或开放仓库。
