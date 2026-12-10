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
{workdir}/{slug}/                 # slug = 中文需求名，如「门店请货单」
├── PRD.md               # 门禁产物（六章结构，见 references/prd-document.md）
├── index.html           # 自包含原型入口（需求说明-PRD / 原型+功能概览）
└── screenshots/         # 唯一的截图目录：原网页截图与取材证据（含同名 .json）
```

**目录名（slug）一律用中文需求名**：`{workdir}/门店请货单/`、`{workdir}/商户注册-企业入网/`。不转拼音、不写英文、不用 kebab-case；只把空格和标点换成分隔符（`-` 或 `·`）。同一 workdir 下重名时追加版本后缀（`-v2`）或日期，不要另起英文目录。

**截图只能落 `{workdir}/{slug}/screenshots/`。** 取材前先建好这个目录；`--out` 与 shot 的 `data-src` 都以此为准。禁止落在 `/tmp`、桌面、Downloads、`{workdir}/screenshots/`（与 slug 平级）或任何 slug 之外的路径——那些图会随着会话清理丢失，后续迭代就没有编辑源了。

左侧导航首项固定为 **「需求说明-PRD」**，首次打开默认显示 PRD。后续菜单按业务流程展示各原型站。
右侧随导航切换为完整 PRD 或「原型图 + 同页功能概览」。业务流程、关键时序和跨页面规则统一写进 PRD。

## 执行流程

### 第 1 步：理解输入

先确定谁要完成什么任务，以及怎样判断任务完成。有原网页时，只查看能影响本次设计的页面或状态。需要浏览器登录态时，用 `scripts/cdp-share.mjs start --browser chrome|edge` 按需启动取材代理（Chrome 9333 / Edge 9334，端口可改，默认不抢焦点），取材时用 `--browser` 选定浏览器，各次任务共用代理持有的连接、用完 `stop`。**取材一律在自己创建的隐藏标签页里进行**，不复用也不导航用户已打开的页面；确实要看用户当前那个页面时才用 `--target` 显式指定。**同一任务的多步取材并入一次 `session`**，避免每条命令新建连接、反复触发浏览器调试授权；取材前先用 `status` 确认显示「已连接」，代理未启动时会退到无登录态的临时浏览器。浏览器侧的 `chrome://inspect/#remote-debugging` 和 `edge://inspect/#remote-debugging` 是两个独立开关，需分别开启一次。**取材前先定中文 slug 并建好 `{workdir}/{slug}/screenshots/`**，所有截图与布局 JSON 只落这里。将相关事实与设计决定写入 PRD。[CDP 取材流程](references/web-reference-cdp.md)

**有原图或改既有功能页面时，先列改动清单再动笔**：逐个列出新增 / 修改 / 删除的元素（一个元素一条），作为 PRD 与图上标注的同一份底稿。漏项意味着评审看不到改动，等同于没画。

### 第 2 步：产出 PRD.md（GATE 前半）

1. 按 [`references/prd-document.md`](references/prd-document.md) 的六章骨架写 PRD：
   - **必要**：需求概述（背景、目标、覆盖范围）、功能详细说明、验收标准
   - **视需求**：业务流程（mermaid）、待确认事项、补充——按判定口径取舍，不写「暂无」占位
2. 落盘 `{workdir}/{slug}/PRD.md`（目录名用中文需求名，先建 `screenshots/` 备用）
3. 在对话中向用户展示 PRD 全文（或关键章节），**明确请求确认**

### 第 3 步：等待确认（GATE 后半）

- 用户明确说「确认 / 通过 / 按此绘制 / 开始」→ 进入第 4 步
- 用户提出修改 → 更新 PRD.md 落盘 → 再次请求确认
- 未获得确认且用户没有要求跳过时，等确认后开始绘制。

### 第 4 步：规划站点

- 首站 prd ×1（`site-prd`、`data-title="需求说明-PRD"`、默认激活），随后是 proto ×N（每图一站）
- 让每个原型站对应一个需要演示或验收的任务环节。优先在已有页面里表达弹窗、空态、错误反馈等页内状态。来源站点的菜单层级和相邻模块按本次任务的实际需要取舍。
- 每个 proto 站：section-label（`{名称}-01`）、data-title、`data-device`（默认 desktop，移动端写 mobile）、有无原图
- 改版站（有原图或改既有页面）：站点属性 `data-revise`（无原图时）或 `data-orig-mode="copy"`（纯复刻无改动），并规划本站改动编号 `1..N` 与各站落点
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
3. **功能概览**：说明每个主要控件对谁可见、做什么、操作后发生什么。按需交代数据范围、默认值、权限、校验和失败恢复。用 `data-edit="multi"` 支持编辑，用 `data-target` 关联原型元素的 `data-comp`。
4. **改动标注（有原图或改既有页面时必做）**：按第 1 步的改动清单，**逐个元素**挂 `data-change="N"` + `data-change-kind="add|mod|del"`，同页功能概览写对应「改动 N · 新增/修改/删除 {元素}：现状 → 本次」。一个元素一个挂点，编号站内 1..N 连续；不要用大框圈整块区域代替多处改动。**标注默认显示**：只要有 `data-change`，打开产物即常驻可见，标题行「✎ 改动」按钮仅用于临时收起。详见 [原图对照](references/original-shot.md#改动标注有原图或已有功能页面时必做) 与 [原型交互](references/prototype-interaction.md)。
5. **导览**：从 PRD 进入，按业务流程访问原型站。
6. **业务动作**：按 [高保真交互 Demo](references/high-fidelity-demo.md) 实现控件行为、成功与失败反馈及跨站状态共享。按用户项目或网页证据选择主题和组件，默认复用随包组件。
7. **动态文案锚点**：弹窗、toast、由变量拼接的句子写进 `#pd-copy`（`data-copy="key"` + `{name}` 占位），脚本用 `pdCopy(key, vars)` 读取。禁止在 `<script>` 里再写一遍中文句子——那份既双击改不到、也不会跟着页面文字更新。详见 [文案锚点体系](references/page-skeleton.md#文案锚点体系data-copy)。

#### 原型画面遵循乔布斯式极简

> Simplicity is the ultimate sophistication.

- 逐个检查画面上的文字和元素。只有在帮助用户理解当前状态、做决定、执行任务或获得必要反馈时才保留。优先留出主任务和主操作的视觉空间。
- 删去重复标题、复述控件用途的提示、装饰性徽标和无关操作。通过对齐、分组和留白表达层级。改动标注默认显示（评审要看的就是变了什么），「✎ 改动」可临时收起；流转徽标仍按需开启。
- 保留必要的字段标签、格式提示、访问权限、风险提示、错误原因和恢复动作。每屏自查一次，删除元素后仍应能理解并完成主任务。
- 面向评审和实现的细节写进同页功能概览和 PRD。功能概览讲清本屏的触发动作、状态变化和异常分支，PRD 记录跨页面流程、完整业务规则和可验证的验收条件。

### 第 6 步：注入

```bash
node <SKILL>/assets/inject-assets.mjs {workdir}/{slug}/index.html
```

回填 theme/shared/layout/mermaid/webtool/draw 六块与截图 base64，产物自包含。  
六块缺一不可：脚本会对本 skill 产物（含 `pd-stage` 外壳、webtool 按钮或任一标记）自动补全缺失的标记块并打印警告，补全后逐块断言——`webtool` 块内必须含 `pd-webtool` 引擎定义；退出码非 0 即注入失败，不得交付。  
改主题（`assets/theme.css`）或组件样式后重跑一次，所有原型统一换肤。

### 第 7 步：校验

```bash
node <SKILL>/scripts/validate.js {workdir}/{slug}/index.html
```

**0 错误才可交付**。警告逐条评估。E1 对 proto-draw 产物把缺失的标记块（含 `webtool`）按错误拦截、不降级为警告，E15 另外核对按钮与 webtool 块成对。打开注入后的本地 HTML，按 PRD 验证主流程及已纳入范围的异常和恢复分支，再测试键盘、保存重开和约定设备；「🛠 网页工具」必须能直接打开。需对照的页面和状态在相同视口下核对。

改版站额外核对一遍：把改动清单逐条对照图上标注，确认每个新增/修改/删除元素都能定位到「改动 N」；打开产物确认标注**默认常驻**、编号连续、类型（`+N` / `N` / `−N`）与说明一致，点「✎ 改动」能收起与恢复。

### 第 8 步：交付

`present_files` 打开 `index.html`，附四行使用说明：  
左栏「🧭 跟流程走」按业务流程导览 / 双击文字可编辑（含左栏分组、菜单、原型全部文本元素、功能概览与 PRD）/  
左栏「🛠 网页工具」进入原型窗口布局编辑（仅右侧原型窗口内，可拖拽排序、调样式、改尺寸、撤销重做）/  
「保存到原件」首次绑定当前 HTML 后直接覆盖，「另存为」另存为新文件。

## 路径约定

`<SKILL>` 指本 skill 所在目录，系统级安装位置为 `~/.agents/skills/proto-draw/`。  
产物目录由用户指定根目录 `{workdir}`，其下**每个需求一个中文名目录** `{workdir}/{slug}/`。

| 项 | 规则 | 示例 |
|---|---|---|
| slug | **中文需求名**，不带设备、日期、英文后缀 | `门店请货单`、`商户注册-企业入网` |
| PRD | 固定文件名 `PRD.md` | `{workdir}/门店请货单/PRD.md` |
| 原型入口 | 固定文件名 `index.html` | `{workdir}/门店请货单/index.html` |
| 截图 | 只能放 `{workdir}/{slug}/screenshots/`，文件名 kebab-case | `{workdir}/门店请货单/screenshots/order-list.png` |
| 引用写法 | shot 的 `data-src` 固定写相对路径 `screenshots/xxx.png`；不接受绝对路径与 `../` | `data-src="screenshots/order-list.png"` |

- 取材命令的 `--out` 必须落在该 `screenshots/` 目录，否则 `capture-reference.mjs` 直接报错
- 截图源图必须留在 `screenshots/` 内：注入只把它转成 base64，产物分发可离线，但迭代改图要靠这份源文件
- 站点 id、锚点仍用 kebab / `p1 p2` 等 ASCII 形式，只有目录名要求中文

## 核心能力速查

| 能力    | 操作                                                                            |
| ----- | ----------------------------------------------------------------------------- |
| 看流程   | 左栏「🧭 跟流程走」浮层卡逐站走；PRD 流程图节点可点击跳到对应原型                                         |
| 看大图   | 点击 PRD 内 mermaid 图的非链接区域进入全屏，支持缩放、平移和节点跳站 |
| 看结构   | 左栏首项为「需求说明-PRD」，其后为各原型站；原型站直接呈现 macOS / mobile 原型和功能概览                          |
| 看对应   | 同站功能概览条目 ↔ 原型组件 hover 双向高亮                        |
| 看改动   | 改版站打开即显示：`+N` 新增 / `N` 修改 / `−N` 删除；标题行「✎ 改动」可临时收起/恢复；悬停说明条目也会单独定位对应红框 |
| 看流转   | 点「⇄ 流转」开启或关闭评审徽标，原型内按钮可直接点击切站                                |
| 看原型   | 左栏树切站；桌面 1460×910、移动 390×844；框内内容先滚，同方向到边缘后接续滚动整个右侧原型面板                                  |
| 收侧栏   | 左侧导航有独立收缩图标（‹/›）：收起后保留窄条，窄条上点箭头复原                                             |
| 改文字   | **双击**：左栏分组、菜单及其他文案、原型内所有文本元素、同站功能概览、PRD 源码模式                         |
| 改弹窗文案 | `⌘/Ctrl+Shift+L` → 浮层双击条目（源在 `#pd-copy`，脚本用 `pdCopy()` 读）；不占左栏，保存默认落盘        |
| 网页工具 | 左栏「🛠 网页工具」或 `⌘/Ctrl+Shift+E`：**仅右侧原型窗口内**可拖拽排序、自由位移、改颜色、删除/复制/插入、属性面板（宽高/内外边距数值）、撤销重做；工具右上角 `?` 悬停看说明；⌘/Ctrl+S 保存 |
| 看原图   | section 标题行「📷 原图」→ 浮层展开（截图仅对照，新图为主体）                                         |
| 保存到原件 | 左栏「💾 保存到原件」或 ⌘/Ctrl+S：首次选择当前 HTML 并记住文件句柄，之后直接覆盖该文件 |
| 另存为   | 左栏「💾 另存为」或 ⇧⌘/Ctrl+S：另存为新文件，默认文件名为 `index.html`，原句柄不变 |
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
- 「保存到原件」的句柄保存在浏览器 IndexedDB；首次需选择当前 HTML，后续可一键覆盖
- 改主题 / 组件样式 → 改 `assets/` 单源 → 重跑注入，全部原型刷新
- 旧原型升级到当前版本：直接重跑注入——缺失的标记块（含 `webtool`）会自动补全并打印警告，随后跑 validate 对账；不要手改注入块内容
- 体积提示：内联 mermaid 后约 +3.4MB、网页工具 +230KB/文件，离线评审的代价；IM 传输建议压缩包

## 质量红线

1. 绘制前确认 PRD，用户明确要求跳过时按其指示执行
2. 用 HTML、CSS 与本地模拟逻辑绘制；原网页截图通过「原图」入口查看
3. validate.js 0 错误才交付；「保存到原件」后重开必须保留全部编辑
4. **有原图或改既有页面时，逐个新增/修改/删除元素挂 `data-change` + `data-change-kind`，并配「改动 N」条目**；零标注、只标大块区域或用文字描述代替挂点都不算完成
5. 先复用项目组件、`theme.css` 和 `shared.css`，独有样式限定在原型业务内容内；Mermaid 源码跟随主题
6. `#pd-prd-source` 与落盘 PRD.md 保持一字不差（导出可随时对账）
7. 页面外壳固定为左导航 + 右内容两栏，不恢复顶部导航、全页说明栏或页面总览站
8. 原型直接使用 `proto-with-prd`，不得再包 `.pd-canvas` / `.pd-canvas-inner` 或缩放、拖拽层
9. 移动原型必须用 `.mobile-frame` + `.mobile-statusbar` + `.mobile-screen`，不得只缩窄桌面窗口
10. 原型的静态文案可双击编辑；模拟计数和用户输入的派生内容由 Demo 逻辑更新
11. 原型内容溢出时先在框内双向滚动，标题栏/状态栏/tabbar 相对原型框固定；框内到边缘后，同方向继续滚动整个右侧原型面板
12. 网页工具只作用于右侧原型窗口（`.macos-window` / `.mobile-frame`）；左栏、PRD、功能概览和页面外壳不可选、不可改
13. **动态文案只在 `#pd-copy` 写一次**，脚本经 `pdCopy(key, vars)` 读取；`<script>` 内不得再硬编码同一句中文——那是改不到、也不会随保存更新的第二份副本
14. **产物目录用中文需求名**（`{workdir}/门店请货单/`），不转拼音、不写英文目录；截图只能放 `{workdir}/{slug}/screenshots/`，`data-src` 只写 `screenshots/xxx`，不进 `/tmp`、桌面或 slug 外的位置
