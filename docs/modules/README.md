# 模块地图

| 任务 | 源码入口 | 应保持的边界 |
|---|---|---|
| 站长登录与后台 | [管理组件](../../src/components/admin)和 [AuthContext](../../src/contexts/AuthContext.tsx) | 身份和授权在服务端校验。菜单只负责导航 |
| 内容维护 | [后台资源库](../../src/components/admin/ResourceLibrary.tsx)、[资源服务](../../backend/src/handlers/resources.rs) | 正式内容与未发布修改分开，更新携带版本号 |
| 来访者和私人世界 | [场景界面](../../src/components/worlds)、[空间与选编](../../backend/src/handlers/worlds.rs) | 同一资源可有多处安放，访客与私人选编不混用 |
| 实时渲染 | [场景约定](../../src/scenes/scene.ts)、[主站画布](../../src/components/home/EvermeHorizonWorld.tsx) | 模块只接收绘制所需的数量、序号与视觉信号 |
| 写作 | [文稿规则](../../packages/mdx-core/article-guide.md)、[站内写作](../../server/writing/studio.ts) | 文稿使用已登记组件。草稿由站长决定何时发布 |
| 站外 AI | [客户端](../../packages/mcp-server)和 [创作指引](../development/SCENES.md) | 不让后台托管本机 CLI。不要将站长凭据写进正文或仓库 |
| API 与数据 | [Rust 路由](../../backend/src/router.rs)、[类型导出](../../backend/src/bin/export_types.rs)、[前端查询](../../src/data) | 先更新服务和导出类型，再调整调用方。涉及已有资料时先备份 |

新安装中没有预设个人资料。试用见[起步说明](../../README.md)。
