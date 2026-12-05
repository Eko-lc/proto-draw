# 高保真交互 Demo

以一个能完成的用户任务组织页面、数据和状态。先读 [页面骨架](page-skeleton.md)，交付时沿用 `proto-draw` 的 PRD 首站、评审导航、功能概览和资产注入。随包的 [采购审批 Demo](../example/interactive-demo/index.html) 已注入，可在浏览器直接打开。其 [PRD](../example/interactive-demo/PRD.md) 包含筛选、空态、校验、提交和跨站查看结果。

## 由产品功能目标推导页面

先沿「从哪里进入 → 做什么 → 看到什么结果」走一遍，再把能影响决策、操作、结果或验收的页面与状态列入 PRD。入口已知时可以从该处开始，筛选、表单和错误反馈能在原页面演示时继续沿用该页。优先用完整的任务闭环控制原型覆盖范围。

例如，设计店员处理退款的流程时，可从一笔订单进入退款表单，走完金额校验和退款结果。若账号设置、总览看板及其他订单入口与当前任务无关，原型范围到退款结果为止。原网页提供字段命名、交互惯例和视觉参考。完整复刻仅适用于用户明确要求且有权限的范围。

## 用组件搭建画面

优先跟随业务项目的组件、主题变量、排版和状态样式。取材记录帮助确认当前设计需要的约束与惯例。新设计可由 `assets/theme.css` 的 shadcn 风格变量与 `assets/shared.css` 的组件起步。业务 CSS 写在资产标记块外，作用域限定在当前原型。

| 场景 | 可用组件 |
|---|---|
| 工作区与页内导航 | `.macos-window`、`.win-chrome-bar`、`.app-sidebar`、`.app-main`；移动端用 `.mobile-frame` 和 `.mobile-content` |
| 主次操作、筛选、输入 | `.btn` 配 `.btn-primary` / `.btn-secondary` / `.btn-ghost`，以及 `.input`、`.inline-tabs`、`.form-group`、`.form-label` |
| 状态、摘要和空结果 | `.badge-*`、`.info-card`、`.info-row`、`.empty-card` |
| 表单弹窗或抽屉 | `.form-dialog`、`.form-textarea`、`.form-actions`，以及 shared.css 中的抽屉样式 |

`.macos-body` 默认给侧栏和工具条留网格空间。没有这两个区域时，可在该站内让 `.app-main` 横跨全部行列，例如 `grid-area: 1 / 1 / -1 / -1`。项目颜色、圆角和字体通过变量控制。默认字体在本地可用。交付需要特定字体或图像时，选用已获授权的文件并嵌入 HTML。

## 用真实控件完成演示

- 用 `data-goto` 连接不同页面；筛选、选项卡、表单和弹窗使用同一站内的原生控件和脚本。搜索和筛选驱动同一份数据，提交后列表、详情或记录读取同一份状态。
- 用固定的模拟数据和明确的分支支持重复评审。把筛选为空、提交失败或恢复动作做进真实的交互路径，将验收条件写入 PRD。使用 `textContent` 渲染输入。所有业务操作在本地进行。
- 按钮、输入框和标签使用 HTML 原生语义。弹窗优先用 `dialog.showModal()`，提供名称、初始焦点、Esc 与关闭后的焦点归还。需要局限在原型框内的浮层时，为自定义浮层实现同等键盘和焦点操作。表单错误关联字段并提供可见提示。
- 同一按钮兼顾单击业务动作和双击改文案时，可参考示例的 `onAction`。鼠标单击短暂延迟以区分双击，双击取消动作，键盘激活立即执行。导航按钮可直接用运行时的 `data-goto`。
- 给演示表单输入加 `data-pd-demo-input`，让模拟填写与筛选遵循业务状态。未标记的控件仍按评审编辑保存值。纯运行时文字如用户输入回显可加 `data-pd-demo-output`，导出时清空回显。临时弹窗加 `data-pd-demo-dialog`，导出时保存为关闭。计算值和其他派生内容可配 `data-no-edit`。页面初始化根据固定种子恢复模拟状态并保留静态改稿。

## 运行与自测

```bash
node "$SKILL/assets/inject-assets.mjs" "$output_dir/index.html"
node "$SKILL/scripts/validate.js" "$output_dir/index.html"
```

用浏览器直接打开输出。通过鼠标和键盘走一遍主流程，验证已规划的分支、跨页数据一致性，以及保存再打开能保留静态文案和恢复预设业务状态。用浏览器的网络面板或离线模式核对所需视觉和交互资产均内置。交付前检查 [评审清单](review-checklist.md)。
