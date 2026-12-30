# 后台界面

后台使用独立导航和浅深色偏好，文档阅读区单独保证文字对比度。通用控件通过 [AdminGlass](../../src/components/admin/AdminGlass.tsx)、[AdminFields](../../src/components/admin/AdminFields.tsx) 和 [adminToast](../../src/components/admin/adminToast.ts) 复用。保留独立的 Liquid Glass 上游套件及其许可。

- 新页面复用导航、身份与加载状态。在右侧内容区展示常规管理页面，让短操作和确认使用对话框。
- 标签用现有语言资源，图标使用受控组件。选择器保持键盘导航、Escape 和焦点回到原入口。长名称不撑开手机面板。
- 选择内容时，筛选和排序按完整列表处理。保存失败要保留输入。遇到旧版本先读回最新数据，不能静默覆盖。
- 验证时同时核对浅色、深色、窄屏与实际保存后的读取。执行 `node scripts/check-admin-ui.mjs` 和 `node scripts/check-css-tokens.ts`。
