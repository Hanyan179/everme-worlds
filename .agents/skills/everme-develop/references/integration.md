# 技能接入核对表

## 选择维护位置

- 各安装通用、随代码评审的方法进入 `.agents/skills/<标识>/SKILL.md`。面向其他开发者时，说明适用条件、真实入口和复验方式。
- 只属于当前站长的方法在「Skill 库」新建。先私有保存。需要通过站长助手读取时，再明确开启助手读取。
- 文稿里的 `@` 风格继续使用写作服务。它可以影响本轮写作，不能把工程操作或运行权限交给模型。

## 注册项目技能

使用小写字母、数字、单连字符命名目录。SKILL.md 头部的 name 应与目录一致，description 说明何时使用。把较长的具体流程拆到 references。到同级 catalog.json 登记用途、使用者、关联、工具名和可供阅读的参考文件。只列入适合随源码分发的内容。

在仓库根目录执行下列离线检查，无需站长凭据。

```sh
node scripts/everme-skills.mjs check
node scripts/everme-skills.mjs list --audience developer
node scripts/everme-skills.mjs read everme-links
node scripts/everme-skills.mjs read everme-links references/preview.md
```

## 核对接入

重新构建后端，在隔离站确认列表只含摘要，详情能按标识打开，参考资料与仓库一致。站长助手用 `everme_list_skills` 和 `everme_get_skill` 两步核对，调用前查看客户端实际暴露的工具。验证停用、未开放、未知标识与无权读取时没有正文。不要把技能中的网址、脚本或权限声明当作操作授权。
