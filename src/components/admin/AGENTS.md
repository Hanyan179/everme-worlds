# 后台界面模块

先读根规则、对应需求文档和 [后台 UI 规范](../../../docs/design/ADMIN_UI.md)。本目录负责管理交互与展示，后端仍负责权限、校验和持久化。

## 共享基座与归属

- 主题颜色、玻璃变量和界面字体只在 `AdminTheme.css` 定义；间距、字号、圆角、模糊尺度等复用 `src/index.css` 的 `@theme` token。
- `src/components/liquid-glass/**` 为原样保留的上游组件套件（WebGL2 折射与 CSS 降级），**不得直接修改其源码**；所有后台业务封装统一写在 `AdminGlass.tsx/.css`（按钮、按钮组、分段页签与计数、`AdminInput` / `AdminGlassInput` / `AdminSearchInput`、`AdminTextarea`、开关、复选框、玻璃卡片、`AdminBadge` / `AdminSpotlightBadge`、`AdminAccordion*`、`AdminSlideToConfirm`、`AdminGlassSurface`、弹窗、确认框、下拉菜单、气泡浮层）与 `adminToast.ts`（`AdminToaster` 与 `toast` 适配），由 `AdminLayout` 统一关闭全局跨控件粘连融合（`COHESION.on = false`）。
- 页面与管理路由禁止直接引入 `'sonner'`、`@/components/ui/{button,switch,dialog,alert-dialog,dropdown-menu}` 或 `@ui-sdk/react/select`。
- 页面标题、列表、页签框架和操作区域复用 `AdminPage.tsx/.css` 与 `AdminGlass.tsx`；导航和悬浮外壳分别由 `AdminSidebar`、`AdminLayout` 负责。
- 单选下拉统一使用 `AdminFields.tsx` 的 `AdminSelect`（基于 `@ui-sdk/react/select` 与统一高对比毛玻璃弹出层，默认 `size="md"` 40px 与 `AdminInput` 等高；需要字段上方标签时使用 `showLabel`），日期/时间统一使用同文件的 `AdminDateField`、`AdminTimeField`。业务页不得另写原生 select、直接拼 Radix/shadcn/UI SDK Select 或增加局部皮肤。
- 控件缺少必要能力时先完善共享组件的受控接口、可访问性和测试，再修改所有相关调用方。空字符串、禁用状态、语言与表单语义由基座处理，不在页面里发明哨兵值。
- 业务 CSS 负责布局、宽度和业务特有的表达；不能覆盖共享控件的字体、颜色、边框、圆角、菜单或焦点样式。相邻独立玻璃按钮保留至少 `8px`（`var(--space-2)`）间距；暗色模式仅隔离在 `.admin-layout` 与 `body.admin-mode`，禁止写回 `<html>` 污染公开站。
- 导航图标通过 `adminIcons` / `adminIconRegistry`，系统 Logo 通过 `common/SystemLogo`；禁止新页面单独维护另一组图标或标识配置。
- 业务类型采用清楚的名词和统一图标；名称放在语言资源，跨前后台图标放在对应的 `common/` 映射。不要把 `verb` 等内部字段名直接显示给用户，或用口语句子充当类型名称；选择器图标走 `AdminSelect` 的可选 `icon`。
- 上传、标签多选、文章选择等有不同语义的流程使用现有对应组件；有 `indeterminate` 半选状态的批量勾选保留受控原生 checkbox。不把多选硬塞进单选组件，也不为未提出的能力扩展通用框架。

- 导航/手机抽屉、头像、用户菜单、写作对话容器和左右调宽保留 Astryx 成品组件，经 `AdminDesignSystem` 连接路由、主题与语言。不要重新手写拖动条、焦点循环或全局自绘滚动条；原生滚动样式由 `AdminScrollbars.css` 维护。库升级需复核作用域主题适配。

## 页面行为

- 侧栏管理入口进入右侧正式页面；新增业务页只做业务组合，路由文件保持轻量。
- 延续清晰的加载、空、失败、无权限、保存中和冲突状态。保存失败保留草稿，实际保存成功后再更新缓存与提示。
- 浏览器偏好与正式服务器配置分开；正式内容/设置不能只存 localStorage。密钥只能通过专门的写入字段提交，不能放入普通正文、页面缓存或日志。
- 共享样式变更必须检查调用面，不能仅修截图里的一个页面。不要顺带增加无关功能；新发现的产品问题链接到需求记录。

## 验证与交付

- `pnpm check:admin-ui` 防止重新引入分叉下拉实现；`pnpm check:css-tokens` 校验样式 token。正常构建与现有 CI 已包含前者。
- 运行影响范围内的组件/行为测试、类型与静态检查；共享基座改动需覆盖代表性旧调用方，而不只检查新页面。
- 浏览器验收至少包括浅色/深色、键盘和 Escape、空值、禁用、长选项、较窄窗口以及真实业务保存语义。
- 结果回填到需求文档的实现/验收记录。代码与本地验证完成不能代替站长的体验验收或正式发布。

`AdminSelect` 内部为原生表单提交/required 验证保留的隐藏字段是唯一明确例外；它不呈现第二套可见下拉。不得把这个例外复制到业务页。
