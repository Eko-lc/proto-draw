---
name: proto-draw
description: >
  为桌面和移动端绘制可编辑、可离线打开的高保真交互原型和可点击 Demo，支持表单、筛选、弹窗、模拟状态与流程导览。
  按当前产品功能目标设计所需的页面和交互状态，可复用同域浏览器标签页通过 CDP 取材。默认先确认 PRD，再交付自包含 HTML。
  适用于画原型、做交互 Demo、按网页做原型、原网页改版或原型设计。
---

# proto-draw — PRD 先行的可交互原型绘制

**默认先确认 PRD，再绘制。** 网页取材和输入分析可先进行，证据用于确定 PRD 范围。用户已明确确认现有 PRD 或直接要求跳过确认时，按其指示继续。仅取材时交付约定的截图或布局证据。

**以本次产品功能目标为范围。** 从用户的入口、关键操作、结果和必要的异常分支推导要绘制的页面和状态。网页链接或截图默认作为设计参考。用户明确要求且有权限复刻时，再按约定范围核对原界面的一致性。

| 输入或目标 | 先读 |
|---|---|
| 业务流程、PRD 或截图，需要绘制高保真可点击 Demo | [高保真交互 Demo](references/high-fidelity-demo.md) |
| URL、已打开网页，或根据现有网页做功能设计或改版 | [浏览器 CDP 取材](references/web-reference-cdp.md)，绘制时再读 [高保真交互 Demo](references/high-fidelity-demo.md) |
| 更新已有原型 | 先读最近的 `PRD.md`、HTML 与本次涉及的参考，再按改动范围更新 |

## 产物形态

```
{workdir}/{slug}/
├── PRD.md               # 门禁产物（六章结构，见 references/prd-document.md）
├── index.html           # 自包含原型入口（需求说明-PRD / 原型+功能概览）
└── screenshots/         # 原网页截图和取材证据（按设计需要）
```

左侧导航首项固定为 **「需求说明-PRD」**，首次打开默认显示 PRD。后续菜单按业务流程展示各原型站。
右侧随导航切换为完整 PRD 或「原型图 + 同页功能概览」。业务流程、关键时序和跨页面规则统一写进 PRD。

## 执行流程

### 第 1 步：理解输入

先确定谁要完成什么任务，以及怎样判断任务完成。有原网页时，优先沿用同域标签页，只查看能影响本次设计的页面或状态。需要日常 Chrome 的登录态时，通过已授权的 `cdp-share` 取材，各次任务共用代理持有的连接。将相关事实与设计决定写入 PRD。[CDP 取材流程](references/web-reference-cdp.md)

### 第 2 步：产出 PRD.md（GATE 前半）

1. 按 [`references/prd-document.md`](references/prd-document.md) 的六章骨架写 PRD：
   - **必要**：需求概述（背景、目标、覆盖范围）、功能详细说明、验收标准
   - **视需求**：业务流程（mermaid）、待确认事项、补充——按判定口径取舍，不写「暂无」占位
2. 落盘 `{workdir}/{slug}/PRD.md`
3. 在对话中向用户展示 PRD 全文（或关键章节），**明确请求确认**

### 第 3 步：等待确认（GATE 后半）

- 用户明确说「确认 / 通过 / 按此绘制 / 开始」→ 进入第 4 步
- 用户提出修改 → 更新 PRD.md 落盘 → 再次请求确认
- 未获得确认且用户没有要求跳过时，等确认后开始绘制。

### 第 4 步：规划站点

- 首站 prd ×1（`site-prd`、`data-title="需求说明-PRD"`、默认激活），随后是 proto ×N（每图一站）
- 让每个原型站对应一个需要演示或验收的任务环节。优先在已有页面里表达弹窗、空态、错误反馈等页内状态。来源站点的菜单层级和相邻模块按本次任务的实际需要取舍。
- 每个 proto 站：section-label（`{名称}-01`）、data-title、`data-device`（默认 desktop，移动端写 mobile）、有无原图
- 左栏原型图标跟随设备：PC 显示 🖥、移动端显示 📱；不要再用额外 PC/M 文字徽标
- 左栏树从站点生成。分组、菜单和左栏其他文案均可双击修改并随 HTML 保存。单击菜单仍可切站，详见 [左侧导航编辑](references/page-skeleton.md#左侧导航编辑)
- 每个 proto 站同时规划同页功能概览，不另建全页说明栏或页面总览站
- 同一画面的筛选、表单、弹窗和状态更新在站内真实运行。跨页面任务使用 `data-goto`；需要在评审中独立定位的关键状态可单列站点。
- TOUR 动线：首站「需求说明-PRD」 → 按业务流程逐图
- **流程含分叉**（≥2 个决策点 / 并列流程 / 同页多形态）：按 [`references/branch-flow.md`](references/branch-flow.md) 规划——分支落点必须映射真实站点，导览优先走主线，需要讲解的分支站紧跟分叉来源

### 第 5 步：构建原型页

按 [`references/page-skeleton.md`](references/page-skeleton.md) 的完整骨架模板生成 `index.html`：

1. **需求说明-PRD**：把 PRD.md 全文写入 `#pd-prd-source`，保留渲染、源码编辑和导出。业务流程的可跳转节点用 `click` 指向实际原型站，写入 PRD.md 后同步内嵌源码。转义规则见页面骨架。
2. **原型图**：用 `.proto-with-prd`，左侧为 `.macos-window` 1460×910 或 `.mobile-frame` 390×844，右侧为 `.prd-panel`。主内容放进 `.app-main` 或 `.mobile-content`。用 shared.css 组件和真实示例数据。
3. **功能概览**：说明每个主要控件对谁可见、做什么、操作后发生什么。按需交代数据范围、默认值、权限、校验和失败恢复。用 `data-edit="multi"` 支持编辑，用 `data-target` 关联原型元素的 `data-comp`。改版时可用 `data-change` 和原图对照，详见 [原型交互](references/prototype-interaction.md) 与 [原图对照](references/original-shot.md)。
4. **导览**：从 PRD 进入，按业务流程访问原型站。
5. **业务动作**：按 [高保真交互 Demo](references/high-fidelity-demo.md) 实现控件行为、成功与失败反馈及跨站状态共享。按用户项目或网页证据选择主题和组件，默认复用随包组件。

#### 原型画面遵循乔布斯式极简

> Simplicity is the ultimate sophistication.

- 逐个检查画面上的文字和元素。只有在帮助用户理解当前状态、做决定、执行任务或获得必要反馈时才保留。优先留出主任务和主操作的视觉空间。
- 删去重复标题、复述控件用途的提示、装饰性徽标和无关操作。通过对齐、分组和留白表达层级。评审用的流转徽标与改版标记按需显示。
- 保留必要的字段标签、格式提示、访问权限、风险提示、错误原因和恢复动作。每屏自查一次，删除元素后仍应能理解并完成主任务。
- 面向评审和实现的细节写进同页功能概览和 PRD。功能概览讲清本屏的触发动作、状态变化和异常分支，PRD 记录跨页面流程、完整业务规则和可验证的验收条件。

### 第 6 步：注入

```bash
node <SKILL>/assets/inject-assets.mjs {workdir}/{slug}/index.html
```

回填 theme/shared/layout/mermaid/draw 五块与截图 base64，产物自包含。  
改主题（`assets/theme.css`）或组件样式后重跑一次，所有原型统一换肤。

### 第 7 步：校验

```bash
node <SKILL>/scripts/validate.js {workdir}/{slug}/index.html
```

**0 错误才可交付**。警告逐条评估。打开注入后的本地 HTML，按 PRD 验证主流程及已纳入范围的异常和恢复分支，再测试键盘、保存重开和约定设备。需对照的页面和状态在相同视口下核对。

### 第 8 步：交付

`present_files` 打开 `index.html`，附三行使用说明：  
左栏「🧭 跟流程走」按业务流程导览 / 双击文字可编辑（含左栏分组、菜单、原型全部文本元素、功能概览与 PRD）/  
「保存原文件」首次绑定当前 HTML 后直接覆盖，「保存到文件」用于另存到新文件。

## 路径约定

`<SKILL>` 指本 skill 所在目录，系统级安装位置为 `~/.agents/skills/proto-draw/`。  
产物目录由用户指定，默认建议 `{workdir}/{slug}/`。

## 核心能力速查

| 能力    | 操作                                                                            |
| ----- | ----------------------------------------------------------------------------- |
| 看流程   | 左栏「🧭 跟流程走」浮层卡逐站走；PRD 流程图节点可点击跳到对应原型                                         |
| 看大图   | 点击 PRD 内 mermaid 图的非链接区域进入全屏，支持缩放、平移和节点跳站 |
| 看结构   | 左栏首项为「需求说明-PRD」，其后为各原型站；原型站直接呈现 macOS / mobile 原型和功能概览                          |
| 看对应   | 同站功能概览条目 ↔ 原型组件 hover 双向高亮；悬停改版说明时显示对应红框与编号                        |
| 看流转   | 点「⇄ 流转」开启或关闭评审徽标，原型内按钮可直接点击切站                                |
| 看原型   | 左栏树切站；桌面 1460×910、移动 390×844；框内内容先滚，同方向到边缘后接续滚动整个右侧原型面板                                  |
| 收侧栏   | 左侧导航有独立收缩图标（‹/›）：收起后保留窄条，窄条上点箭头复原                                             |
| 改文字   | **双击**：左栏分组、菜单及其他文案、原型内所有文本元素、同站功能概览、PRD 源码模式                         |
| 看原图   | section 标题行「📷 原图」→ 浮层展开（截图仅对照，新图为主体）                                         |
| 保存原文件 | 左栏「💾 保存原文件」或 ⌘/Ctrl+S：首次选择当前 HTML 并记住文件句柄，之后直接覆盖                             |
| 保存到文件 | 左栏「💾 保存到文件」或 ⇧⌘/Ctrl+S：另存新文件，默认文件名为 `index.html`                           |
| 导 PRD | 「需求说明-PRD」站的「⬇ 导出 PRD.md」同步本地文档                                                      |
| 改流程图  | 在 PRD「源码编辑」修改 mermaid 代码块，按 ⌘/Ctrl+Enter 保存并重新渲染                                            |

## References 总览

| 文件                                                                           | 内容                                                                      |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| [`references/prd-document.md`](references/prd-document.md)                   | PRD.md 六章骨架、必要性判定、写作规范、与原型耦合                                            |
| [`references/branch-flow.md`](references/branch-flow.md)                     | **分叉流程规范**：指向（mermaid 决策/拆图）→ 落位（分支→站点映射）→ 流转（TOUR 动线 / click / 页内动作语义） |
| [`references/page-skeleton.md`](references/page-skeleton.md)                 | **完整 HTML 骨架模板**（数据区写法）、站点命名、data-edit 体系                               |
| [`references/prototype-interaction.md`](references/prototype-interaction.md) | 原型自然尺寸、元素编辑与保存、原型绘制规范、键盘速查                                              |
| [`references/original-shot.md`](references/original-shot.md)                 | 原图按钮、截图落盘纪律、shot 标记块                                                    |
| [`references/review-checklist.md`](references/review-checklist.md)           | 交付前评审清单（门禁/结构/质量/编辑保存/流程/截图/工具链）                                        |

## 迭代维护

- 用户反馈改动 → 若涉需求变更，**先改 PRD.md 再改原型**（两处同步：重贴 `#pd-prd-source`）
- 更新旧原型时，将入口改为 `index.html` 并同步引用。
- 原型页内直接编辑落盘的修改（文字/说明）不需要 AI 介入
- 「保存原文件」的句柄保存在浏览器 IndexedDB；首次需选择当前 HTML，后续可一键覆盖
- 改主题 / 组件样式 → 改 `assets/` 单源 → 重跑注入，全部原型刷新
- 体积提示：内联 mermaid 后约 +3.4MB/文件，离线评审的代价；IM 传输建议压缩包

## 质量红线

1. 绘制前确认 PRD，用户明确要求跳过时按其指示执行
2. 用 HTML、CSS 与本地模拟逻辑绘制；原网页截图通过「原图」入口查看
3. validate.js 0 错误才交付；「保存原文件」后重开必须保留全部编辑
4. 先复用项目组件、`theme.css` 和 `shared.css`，独有样式限定在原型业务内容内；Mermaid 源码跟随主题
5. `#pd-prd-source` 与落盘 PRD.md 保持一字不差（导出可随时对账）
6. 页面外壳固定为左导航 + 右内容两栏，不恢复顶部导航、全页说明栏或页面总览站
7. 原型直接使用 `proto-with-prd`，不得再包 `.pd-canvas` / `.pd-canvas-inner` 或缩放、拖拽层
8. 移动原型必须用 `.mobile-frame` + `.mobile-statusbar` + `.mobile-screen`，不得只缩窄桌面窗口
9. 原型的静态文案可双击编辑；模拟计数和用户输入的派生内容由 Demo 逻辑更新
10. 原型内容溢出时先在框内双向滚动，标题栏/状态栏/tabbar 相对原型框固定；框内到边缘后，同方向继续滚动整个右侧原型面板
