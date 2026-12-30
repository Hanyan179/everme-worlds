# 场景接收与核对

## 在自己的站点收录

假设你要把获准使用的旅行日志持续放进一片海。先决定希望读到什么，是每次出行自动多一篇，还是只保留手选的几篇。先检查 `everme_list_scenes`、`everme_get_scene` 和 `everme_get_inventory`，不要假定收到的模板编号属于本站。

以下为合成预演。仅当用户选定场景时，在 `items` 同级加 `scene_id`，取本站真实编号。来源别名和外部编号用不包含路径、网址或凭据的短标识。首次启用时先与已有独立草稿核对，旧稿不会按同名自动绑定。

```json
{
  "items": [
    {
      "source": { "scope": "field-notes", "external_id": "walk-042" },
      "source_version": 1,
      "kind": "document",
      "title": "沿岸的慢车",
      "content": "经过海湾时，我在第二扇窗边看见了灯塔。"
    },
    {
      "source": { "scope": "field-notes", "external_id": "frame-003" },
      "source_version": 1,
      "kind": "thought",
      "content": "潮水涨起来了。"
    }
  ]
}
```

- 一批 1 至 20 项，整体不超过 4 MiB。文档与动态单项正文最多 512 KiB。可附现有分类名 `category` 和标签名数组 `tags`。省略时保留已有归类。传标签会替换整组。
- 收藏用 `kind: "resource"`、`title` 和 `entry`。书目示例为 `{"kind":"book","author":"示例作者"}`。外链只保存地址，不由站点抓取。图片用 `kind: "image"`、`title` 和已授权暂存得到的 `image_url`。更换原图时先确认，不会静默替换附件。
- `everme_plan_upload` 不写入。预演返回 `ready` 及每项的动作。确认后向 `everme_upload_resources` 提交原始参数和整个 `confirmation`。不要把预演回执本身当成原文。预演和提交必须指向同一站点、同一顺序、同一场景。
- 只在来源确实更新时递增来源版本。同编号同版本同内容会复用。新版本更新原编号，人工改动、已发布、移入回收站、同版本不同内容及旧版迟到都会保留站内稿。
- 每项单独提交，整批不保证原子性。中断时用原 `source` 对象作为 `everme_get_upload` 的参数。不确定的记录先核对再续传，不用新编号重试。只对已核实项推进来源进度。新资料到达前发现过往任务丢失回执时，应先核实过往任务。

## 核对一个来源

仅在站长指定整个来源时，用 `everme_list_uploads` 和 `{"scope":"field-notes","page":1}` 查看已入库记录，可按 `state` 筛选 `edited`、`unavailable` 或 `current`。别名区分大小写。每页最多十项，不返回正文或场景名称。用当前 `scene_ids` 核对场景编号。分页期间有新写入时，按来源编号去重并逐项复核有疑问的记录。没有收到的项目要与来源清单比对，不能从空页推断来源今天无活动。

## 回到场景

顶层 `verified` 只确认原件回读。场景回执另看 `scene.verified` 与 `scene.placement`。只存资料时 `scene` 为空。自动匹配可因条件或数量上限未入选。手选只在已保存的编排版本上追加新编号。场景冲突先回读并核对顺序，不能为了解决入景失败重新上传原件。

## 把做法交给别人

调用 `everme_export_scene_template`，只分享返回的 `template` 对象，勿转发整份场景或导入回执。另一位站长在自己的站点查画风和分类，以新名字、本地的 `bindings` 调用 `everme_plan_scene_from_template`。手动场景传本站 `keys` 数组，尚未选材时传空数组。规则模板按需提供 `category_id`、`tag_ids` 和 `q`。全部资料匹配需要本人明确同意 `allow_all`。需要新画风时先使用独立场景包和合成数据创作。
