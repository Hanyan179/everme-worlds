# 来源与分发

Everme 独立源码版于 2026 年 12 月 30 日整理，基于 [Koimsurai / sora-to-ki v0.2.2](https://github.com/Koimsurai/sora-to-ki/tree/v0.2.2)，上游提交 `ba28346090fcfde4a388fd684ce54e654e94d14f`。保留原许可和作者归属。本版修改了内容管理、私人资料、站长接口、场景编排、视频策划、视觉风格和本机启动方式。新安装沿用原表结构，省去特定站点的内容回填，具有独立的迁移校验值。请使用独立数据卷。

- 应用代码随附 [GNU AGPL v3 原文](LICENSE)，标识为 `AGPL-3.0-only`。公开运行自己的修改版时，须让通过网络使用该版本的人能够免费取得该版本的完整对应源代码。请在可见处提供指向自己实际版本的来源入口。参阅[许可证第 13 条](https://opensource.org/license/agpl-3.0)。
- [上游的说明](https://github.com/Koimsurai/sora-to-ki/blob/v0.2.2/README.md)将演示站的个人内容、头像和标识单独保留。本包不提供上游作者的文章、动态、书评、照片、头像或标识。工具界面中的公开插图、地理数据和原有作者标注沿用该版本源码树的相应文件。站长自己的内容与站点源码分开管理。
- 后台的 [Liquid Glass](https://github.com/bilalgursen/liquid-glass) 保留 [MIT 原文](THIRD_PARTY/Liquid-Glass-LICENSE.txt)。[Three.js 许可](THIRD_PARTY/Three-LICENSE.txt)、[Fira Code 许可](backend/assets/fonts/FiraCode-OFL.txt) 与 [Excalifont 许可](public/excalifont/OFL.txt) 随附。其他包的版本和来源由锁文件记录。构建使用的 Monaco 编辑器保留组件自己的许可和第三方声明。
- 折射与动效包含来自 [unzoid/liquid-glass](https://github.com/unzoid/liquid-glass) 的移植，见[许可与作者](THIRD_PARTY/Liquid-Glass-Adapt-LICENSE.txt)。波纹组件随源文件保留 Jakub Antalik 的 MIT 声明。管理框架使用 [Astryx](https://github.com/meta/astryx)，见[许可](THIRD_PARTY/Astryx-LICENSE.txt)。
- [地球表面资料与场景来源](public/worlds/SOURCES.md)单列。离线画面来自本项目的程序化场景。起步版的默认星球符号和引导图形用代码生成。站长可在后台配置自己的标识。
- 随包没有站长数据库、上传文件或授权配置。独立站点的设置和运行时数据不应作为发布物提交。
