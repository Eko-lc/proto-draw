# 原型窗口与元素编辑规范

> **适用范围**：proto 站的呈现、编辑与保存。原型交互由 `assets/proto-draw.js` 提供；
> 原型本体直接使用 proto-gen 的 `macos-window` 与 `prd-panel`，不允许再套自定义画布。

## 原型结构（每个 proto 站）

```
.pd-site[data-type="proto"]            右内容站，自身负责横/纵向滚动
└── .pd-proto-body
    └── .pd-proto-stack
        ├── .pd-proto-meta             section-label + 标题 + 原图/流转操作
        ├── .proto-with-prd            proto-gen 原生两件套
        │   ├── .macos-window          1460×910 桌面原型；或
        │   │   .mobile-frame          390×844 移动原型
        │   └── .pd-doc.prd-panel-wrap[data-site]
        │       └── .prd-panel         360px sticky 功能概览
        └── .pd-orig-img [hidden]      原图截图（有截图才写）
```

## 自然尺寸与滚动

- `.macos-window` 保持 proto-gen 的 1460×910 自然尺寸，不缩放、不套 transform 容器
- 功能概览保持 360px，与原型并排；在内容区内 `position: sticky; top: 26px`
- 原型框内的内容先上下左右滚动，标题栏、状态栏、tabbar 相对原型框固定。
- 到达当前方向的边缘，或框内在该方向没有溢出时，继续滚动可由右侧 `.pd-site[data-type="proto"]` 接续。该站包含原型图和功能概览。操作可从原型框内发起，左侧站点导航保持在原位。
- **禁止**新增 `.pd-canvas`、`.pd-canvas-inner`、缩放百分比、拖拽平移或外层点阵画布

### 框内滚动容器

| 设备 | 滚动容器 | 固定区域 |
|---|---|---|
| macOS | `.app-main`（主内容）、`.app-sidebar` / `.sidebar-apps`（导航溢出） | `.macos-titlebar`、`.win-chrome-bar` |
| Mobile | `.mobile-content`（页面内容）、`.mobile-sheet__body`（弹层内容） | `.mobile-statusbar`、`.mobile-nav`、`.mobile-tabbar` |

- 框内滚动区统一加 `.pd-scroll-region`，保留 `overflow: auto` 和 `overscroll-behavior: auto`。右侧原型站保留 `overflow: auto`，由 `overscroll-behavior: contain` 将滚动传递止于该站。
- 内容溢出时出现 8px 滚动条；触控/触控板使用原生 `pan-x pan-y`
- 运行时检测 `scrollWidth/clientWidth`、`scrollHeight/clientHeight`，按需加 `.is-scrollable-x/y`
- 滚动容器获得键盘焦点后可用方向键 / PageUp / PageDown；原型未聚焦时 ←/→ 仍用于切站
- 编辑输入框或文本元素时，方向键优先编辑光标，不触发切站

## 桌面与移动原型

| 设备 | 标记 | 原型根节点 | 内部骨架 |
|---|---|---|---|
| macOS | 缺省 / `data-device="desktop"` | `.macos-window` | `.macos-titlebar` + `.macos-body` |
| Mobile | `data-device="mobile"` | `.mobile-frame` 390×844 | `.mobile-statusbar` + `.mobile-screen` |

移动原型常用组件：

- `.mobile-nav`：返回、页面标题、页面动作
- `.mobile-content`：纵向内容区，内部可复用 `.btn-*` / `.badge-*` / `.form-*` 等 shared.css 组件
- `.mobile-tabbar` + `.mobile-tab`：底部主导航，当前项加 `.active`
- `.mobile-card` / `.mobile-list-row`：移动端信息卡与列表行
- `.mobile-sheet-mask` + `.mobile-sheet`：底部弹层，用于新建、确认、筛选等
- 移动原型保持 390px 宽的自然尺寸，不通过 CSS 缩放伪装成移动端

## 原型图内流转（data-goto）

- 引发页面流转的按钮挂 `data-goto`（目标站 id）→ 单击（延迟 260ms 识别双击）切站，左栏状态区闪「流转：A → B」
- `data-goto` 元素内的文本同样可双击编辑；双击会取消本次跳站
- 徽标 `↗pN` 用 CSS 伪元素渲染：仅在评审人开启流转模式后显示，序列化零残留
- **分叉分支双向埋点**形成闭环（入口按钮 → 分支站、分支站出口 → 回环站），规范见 `references/branch-flow.md`

## 功能概览 ↔ 原型 双向联动（data-comp / data-change / data-target）

悬停功能概览条目可在原型里定位对应控件。悬停控件时，对应说明条目高亮。
联动为**站点级 scope**（`.pd-site` 与其内部 `.pd-doc[data-site]` 配对），key 跨站可重名。

| 写法 | 挂在哪 | 含义 |
|---|---|---|
| `data-comp="<key>"` | 原型元素（通用组件标记） | hover 高亮同页功能概览条目；命名建议：区块=业务名、按钮=`btn-<动词>`、字段=`field-<名>` |
| `data-change="<N>"` | 原型元素（**改动点**，改版站必挂） | 悬停对应说明时显示红框和编号；N 站内按阅读顺序递增 |
| `data-change-kind="add\|mod\|del"` | 与 data-change 同元素 | 新增/修改（默认）/删除，决定徽章 `+N` / `N` / `−N` 与框线（实线/虚线/点线） |
| `data-target="<key>"` | 功能概览 li | hover 高亮原型内挂点；改动点条目写 `change-<N>`；多对一逗号分隔 |
| `data-pd-changes` | section 标题行按钮 | 「✎ 改动」：默认显示本站改动标注，点击临时收起/恢复；无 data-change 的站运行时自动隐藏 |

- **标注默认显示**：页面加载即有 `body.pd-changes-on`，本站全部改动点常驻（扫图即见全貌）；「✎ 改动」按钮仅用于临时收起/恢复。常驻用内描边（`box-shadow: inset`），避免被 overflow 容器裁掉；收起后悬停说明条目仍可临时定位
- **视觉键分离**：红框 = outline dashed（评审语义固定色）；联动高亮 = box-shadow 外发光（主色）；编辑态 = outline dashed primary——三者互不覆盖
- 改动点挂点元素若 position 为 static，运行时自动补 `relative`（徽章定位需要；已定位元素不动）
- `data-comp` / `data-change` / `data-goto` 元素内的文本都可双击编辑
- 功能概览用「改动 N · 新增/修改/删除 {元素}：现状 → 本次」说明变化；编号与挂点一一对应，站内 1..N 连续（validate.js E16 拦截漏标与跳号）
- 交付研发时 `data-comp` / `data-change` / `data-change-kind` / `data-target` 均为评审脚手架，整套丢弃不进生产代码

## 元素编辑（每张图的元素都能改文字并保存）

| 目标 | 触发 | 提交 | 说明 |
|---|---|---|---|
| 左栏分组、菜单及其他文案 | **双击** | blur / Enter | 单击仍执行原动作。[左侧导航编辑](page-skeleton.md#左侧导航编辑)说明了保存到 HTML 的方式 |
| macOS / mobile 原型内任意文本宿主 | **双击** | blur / Enter | 事件委托自动识别直接文本节点；点击图标或容器时会定位到最近的文本叶子 |
| `data-edit` 元素 | **双击** | blur / Enter | 显式标记（原型站外部标题等） |
| `data-edit="multi"` | **双击** | blur | 多行/富内容（ul 列表、多段落） |
| 原型内 input/select/textarea | 直接点击输入 | input/change 事件 | 默认按改稿保存值；演示输入用 `data-pd-demo-input`，随业务状态复位 |
| PRD 源码 | 「源码编辑」模式 | ⌘/Ctrl+Enter | 写回 `#pd-prd-source` |
| `#pd-copy` 文案锚点 | `⌘/Ctrl+Shift+L` → 浮层内**双击** | blur / Enter | 弹窗 / 提示 / 拼接句的唯一来源，回写锚点文本后随 HTML 保存；入口不占左栏 |

### 两个保存动作

- **保存到原件**：提交所有打开的编辑器 → 序列化整页 → 首次选择当前 HTML 并记住文件句柄 → 之后直接覆盖原文件
  - 快捷键 `⌘/Ctrl + S`
  - 文件句柄存入 IndexedDB；浏览器无法持久授权时会再次请求或要求重新选择
- **另存为**：提交修改 → 另存为用户选择的新 HTML 文件，默认文件名为 `index.html`
  - 快捷键 `⇧⌘/Ctrl + S`
  - 不改变已绑定的原文件句柄
- 浏览器不支持 File System Access 时下载 `index.html`，由用户自行替换原文件
- 左栏状态在默认提示与未保存提示之间切换，两种提示文案均可编辑并随 HTML 保存
- 序列化会剥离运行时痕迹（渲染的 SVG、编辑器残留、展开面板等），产物与手写原型同构

### 编辑边界

- `data-no-edit`：挂上后该元素及子级**禁止**编辑
- `data-goto`：单击跳站、双击编辑；编辑态内点击只定位光标，不触发跳站
- **脚本里的字符串不可编辑**：`<script>` 不在文本编辑范围内，序列化也只搬运 DOM。弹窗、toast、拼接句必须写在 `#pd-copy` 锚点里，用 `pdCopy(key, vars)` 读取——否则改了页面文字、弹窗仍是旧句（[文案锚点体系](page-skeleton.md#文案锚点体系data-copy)）
- 弹窗打开时用网页工具改弹窗文字无效：弹窗每次由脚本重建，改动不属于任何可保存的源
- 生成时给输入框预填**真实示例数据**（不用 Lorem ipsum）

## 网页工具（仅右侧原型窗口）

左栏「🛠 网页工具」按需挂载 `<pd-webtool>`，用于在浏览器里直接调整原型布局。**编辑范围严格限定在当前激活原型站的 `.macos-window` / `.mobile-frame` 内**；左栏导航、PRD、功能概览和页面外壳不可选、不可改。

| 工具 | 行为 | 落盘方式 |
|---|---|---|
| 选择（G） | 点击选中、Shift 多选、Alt 选父级；hover 显示参考线 | 只读 |
| 排序（V） | 拖动元素在兄弟节点间换位、跨容器换父级 | DOM 顺序，序列化保留 |
| 位移（L） | 拖动元素写 `position:relative + left/top` | inline style |
| 文字（E） | 选中后直接编辑文本 | contenteditable 文本 |
| 删除（X） | 删除选中元素（可撤销） | DOM 删除 |
| 复制（C） | 原地克隆选中元素并选中副本（去 id） | DOM 新增 |
| 插入（N） | 在选中元素后插入文本块 / 按钮 / 卡片 / 容器 | DOM 新增 |
| 颜色 | 文字 / 背景 / 边框三个取色器 | inline style |
| 属性 | X / Y / 宽 / 高 / 圆角 / 内边距 / 外边距 / 透明度（尺寸与间距改为数值调整） | inline style |

- **操作说明**：每个工具 / 动作右上角有 `?` 标记，鼠标悬停显示说明气泡；键盘聚焦工具时同样显示。
- **撤销重做**：工具栏 ↶ / ↷ 或 `⌘/Ctrl+Z`、`⇧⌘/Ctrl+Z`。变更日志只记录原型窗口内的 `style`、文本和 DOM 新增/删除/移动；撤销时移动节点保留原对象，业务脚本绑定的事件不丢。
- **保存**：沿用「保存到原件 / 另存为」。序列化会剥离 `<pd-webtool>`、`visbug-*` 选择层、`data-selected`、`draggable` 等运行时痕迹，保留用户改过的 inline style 与 DOM 顺序。
- **退出**：工具栏 ✕、再点左栏按钮，或切换站点时自动退出。退出后双击文字编辑、`data-goto` 流转和 `←/→` 切站恢复。
- **模态框**：弹窗打开时左栏被 `inert`，按 `⌘/Ctrl+Shift+E` 进入工具；工具条会挂进当前 `dialog`，可继续选中和编辑弹窗内容，弹窗关闭时自动退出。
- **热键隔离**：工具模式内单键热键切工具，方向键用于微调；`←/→` 不再切站。输入框、文本编辑态不触发工具热键。
- **边界**：支持删除 / 复制 / 插入；插入的是文本块、按钮、卡片、容器四种静态片段，复制/插入的节点不继承业务脚本事件（`data-goto`、筛选、提交等需回到源码补）。不支持伪元素内容、SVG 内部节点、组件结构重排；移动端原型在真机上不可拖（引擎使用鼠标/拖拽事件），桌面 Chrome / Edge 可用。

## 原型绘制规范（沿 proto-gen 组件体系）

- 桌面外壳：`.macos-window`（1460×910）+ `.macos-titlebar` + `.macos-body`
- 移动外壳：`.mobile-frame`（390×844）+ `.mobile-statusbar` + `.mobile-screen`
- 主页内容放 `.app-main`。按当前任务和产品需要放入 `.app-sidebar` 或 `.win-chrome-bar`
- 组件选型见 [高保真交互 Demo](high-fidelity-demo.md)。业务独有样式限定在对应原型站。
- 弹窗叠加态：`.app-main` 上 `position:absolute; inset:0` + 遮罩 + `.form-dialog`
- 抽屉叠加态：遮罩 + 右侧抽屉面板
- 详情/子页：左上角 `← 返回 {上级页面}`
- 空态：`.empty-card`，引导添加首条数据
- 表格行 hover 操作：行内 ghost 按钮，hover 才显形

## 精简画面并写完整说明

- 删除重复标题、装饰图标和无关操作。列表只放决策需要的列，表单保留可理解的标签和必要反馈。
- 通用规则、数据来源和边界条件写入 PRD。当前屏的入口、可用状态、触发条件、结果和恢复方式写入同页功能概览。实际发生的用户可见错误仍在原型相应状态展示。
- 例：请货表单常态只展示「商品明细」、商品行和「添加商品」。同页说明写满 20 行后如何处理、哪些数据会阻止提交，以及失败时如何修改后重试。

## PRD 内的 Mermaid

| 动作 | 结果 |
|---|---|
| 点击可跳转节点 | 进入对应的原型站 |
| 点击图的非链接区域 | 全屏查看，支持滚轮缩放、拖拽平移与节点跳站 |
| 「源码编辑」 | 修改 PRD 中的 Mermaid 代码块，按 ⌘/Ctrl+Enter 保存并重新渲染 |
| Esc | 退出全屏或取消源码编辑 |

源码避免硬编码 `style` / `classDef` 颜色，节点 id 用 camelCase。

## 键盘速查

| 键 | 行为 |
|---|---|
| `← / →` | 上一站 / 下一站（导览激活时走导览站） |
| `Esc` | 退出编辑 → 关 mermaid 全屏 → 关原图浮层 → 关文案浮层 → 退导览（逐级） |
| `⌘/Ctrl + S` | 保存到原件 |
| `⇧⌘/Ctrl + S` | 另存为 |
| `⌘/Ctrl + Shift + L` | 打开 / 关闭文案锚点浮层（不改左栏按钮） |
| `⌘/Ctrl + Enter` | 编辑器内保存（mermaid / PRD 源码） |
