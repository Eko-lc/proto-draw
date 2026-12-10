# proto-draw

PRD 先行的可交互高保真原型绘制工具。给一个业务目标，产出**一个能离线打开、能点、能改文字、能保存**的自包含 HTML 原型。

不是设计软件的替代品，而是把「需求 → PRD → 可评审原型」这条链路压缩到一个文件里：产品经理在评审会上直接点原型走流程，工程师打开 PRD 页读验收条件，改文案不用回找 AI。

| 项 | 说明 |
|---|---|
| 形态 | Agent Skill（`SKILL.md` + `assets/` + `scripts/` + `references/`） |
| 产物 | `{workdir}/{中文需求名}/index.html` 单文件自包含，约 3.8–4.0MB（内联 mermaid）；截图只在同目录 `screenshots/` |
| 依赖 | Node.js ≥ 22；无 npm 依赖，无 `package.json` |
| 支持设备 | macOS 桌面原型 1460×910、移动原型 390×844 |
| 第三方许可 | `assets/vendor/LICENSE.proto-gen`、`scripts/vendor/LICENSE.web-access`、mermaid MIT |

---

## 1. 介绍

### 解决什么问题

传统原型交付有三个反复出现的成本：原型和需求文档各说一套、评审时只能看静态图、改一句话要重新出图。proto-draw 的做法是把三者绑在同一个 HTML 里：

- **左栏导航 + 右内容两栏**。首站固定是「需求说明-PRD」，其后按业务流程一站一张原型。
- **PRD 是门禁产物**。先落盘 `PRD.md` 并请求确认，确认后才绘制；`#pd-prd-source` 与 `PRD.md` 保持一字不差，随时可导出对账。
- **原型页同屏带功能概览**。右侧 `.prd-panel` 说明每个控件对谁可见、点了发生什么、异常怎么恢复，条目与原型组件双向高亮。
- **所有文字可双击编辑**。左栏分组、菜单、原型内文本、功能概览、PRD 源码都能改，改完「保存到原件」直接覆盖本地 HTML。弹窗与提示这类由脚本产出的文案收在 `#pd-copy` 锚点里，脚本只读取、不另存一份，改一处就处处生效；需要就地改时按 `⌘/Ctrl+Shift+L` 打开文案浮层，不改左侧按钮。
- **布局可拖拽编辑**。左栏「🛠 网页工具」进入原型窗口布局模式：拖拽排序、改颜色、删除/复制/插入、属性面板调宽高与内外边距、撤销重做；范围严格限定在右侧原型窗口内。
- **离线可评审**。主题、组件、mermaid、运行时、原图截图全部内联，断网、传压缩包、发给同事双击就开。

### 核心能力

| 能力 | 操作 |
|---|---|
| 看流程 | 左栏「跟流程走」浮层卡逐站导览；PRD 流程图节点可点击跳到对应原型站 |
| 看大图 | 点 PRD 内 mermaid 图非链接区域进入全屏，支持缩放、平移、节点跳站 |
| 看结构 | 左栏树由站点自动生成：📄 PRD、🖥 PC 原型、📱 移动原型 |
| 看对应 | 功能概览条目 ↔ 原型组件悬停双向高亮 |
| 看改动 | 改版站打开即默认显示逐个元素标注：`+N` 新增 / `N` 修改 / `−N` 删除；「✎ 改动」可临时收起 |
| 看流转 | 点「⇄ 流转」开关评审徽标，原型内按钮用 `data-goto` 真实切站 |
| 改文字 | 双击任意文案；输入框直接输入，`value` 同步属性，序列化可保留 |
| 改弹窗文案 | `⌘/Ctrl+Shift+L` → 浮层双击条目；源在 `#pd-copy`，脚本用 `pdCopy(key, vars)` 读取，改完随保存落盘 |
| 改布局 | 左栏「🛠 网页工具」或 `⌘/Ctrl+Shift+E` → 仅右侧原型窗口内拖拽排序 / 颜色 / 删除 / 复制 / 插入 / 属性面板调宽高与内外边距 / 撤销重做；工具右上角 `?` 看说明 |
| 改流程 | PRD「源码编辑」改 mermaid 代码块，`⌘/Ctrl+Enter` 保存并重新渲染 |
| 保存 | 左栏「💾 保存到原件」或 `⌘/Ctrl+S`：覆盖当前 HTML（记住文件句柄）；左栏「💾 另存为」或 `⇧⌘/Ctrl+S`：另存为新文件 |
| 导 PRD | PRD 站「导出 PRD.md」同步落盘本地文档 |

---

## 2. 目录结构

```
proto-draw/
├── SKILL.md                    # 入口：触发条件、8 步执行流程、质量红线
├── assets/
│   ├── theme.css               # shadcn/tweakcn 主题 token（OKLCH）
│   ├── shared.css              # 原型组件类：窗口、按钮、表单、弹窗、空态
│   ├── app-layout.css          # 两栏布局骨架
│   ├── proto-draw.js           # 运行时：站点/导览/编辑/mermaid/保存
│   ├── inject-assets.mjs       # 资产注入：标记块回填、截图 base64
│   └── vendor/mermaid.min.js   # 随包 mermaid 11.17.2
├── scripts/
│   ├── validate.js             # 静态校验（E1–E15 / W1–W4）
│   ├── capture-reference.mjs    # CDP 取材：截图 + 元素布局/字体/颜色
│   ├── cdp-share.mjs           # 取材代理启停：Chrome / Edge 按需启动、端口登记、stop
│   └── vendor/cdp-connection.mjs
├── references/                 # 按需加载的细则（PRD 骨架、页面骨架、分支流程…）
└── example/
    ├── index.html              # 门店请货单（移动端，已注入，可直接打开）
    └── interactive-demo/       # 采购审批 Demo（筛选/校验/跨站结果）
```

`references/` 是渐进加载的细则，不是一个 skill 里塞满全部规则：`prd-document.md` 管 PRD 六章、`page-skeleton.md` 管 HTML 骨架与数据区、`branch-flow.md` 管分支流程落位、`original-shot.md` 管原图对照、`review-checklist.md` 管交付前自检。

---

## 3. 安装

### 前置条件

```bash
node -v   # 需 ≥ 22（capture-reference.mjs 的 CDP 直连依赖 Node 22+）
```

无需 `npm install`：注入、校验、取材三个脚本只用 Node 内置模块，mermaid 已随包分发。

### 方式一：作为 Skill 安装（推荐）

Agent（Claude Code / WorkBuddy 等）默认从用户级 skills 目录发现 skill：

```bash
git clone git@github.com:Eko-lc/proto-draw.git ~/.agents/skills/proto-draw
```

装好后重开会话，说「帮我画个 XX 功能的原型」即可命中。`SKILL.md` 的 frontmatter 决定触发范围（桌面/移动原型、可点击 Demo、按网页做原型、原网页改版）。

### 方式二：只当命令行工具用

```bash
git clone git@github.com:Eko-lc/proto-draw.git
export SKILL="$PWD/proto-draw"
```

脚本靠**自身所在目录**定位 `assets/`，所以不要单独拷走 `inject-assets.mjs`。

---

## 4. 使用示例

### 4.1 在对话里用

```
你：帮我画「门店请货单」的移动端原型，要能筛选、能新建、能审核

Agent：先读需求 → 落盘 ~/work/门店请货单/PRD.md → 贴出全文请求确认   ← 门禁
你：确认
Agent：规划站点（PRD + 请货单-01/02/03）→ 写 index.html
       → 注入 → 校验 → 打开预览
```

产物目录约定（**目录名一律中文需求名**，不转拼音、不写英文）：

```
{workdir}/{中文需求名}/          # 例：~/work/门店请货单/
├── PRD.md               # 六章结构，确认后状态改为「已确认」
├── index.html           # 自包含原型入口
└── screenshots/         # 唯一截图目录：原网页截图与同名布局 JSON（按需）
```

截图落盘是硬约束：取材 `--out` 的父目录必须是 `screenshots`（否则 `capture-reference.mjs` 报错退出），HTML 里 `data-src` 只写 `screenshots/xxx`（绝对路径与 `../` 会被注入脚本和 `validate.js` 拦截）。图散在 `/tmp`、桌面或 `{workdir}/screenshots/` 都会在会话清理后丢失，后续迭代就没了编辑源。

### 4.2 手工走完三步（脚本层）

```bash
SLUG=~/work/门店请货单        # 中文需求名

# 1) 写骨架：六对标记块留空，站点内容写在数据区
#    模板见 references/page-skeleton.md

# 2) 注入：把 theme/shared/layout/mermaid/webtool/draw 与截图 base64 回填进 HTML
node "$SKILL/assets/inject-assets.mjs" "$SLUG/index.html"
# ✓ /path/index.html — 已刷新 [theme, shared, layout, mermaid, webtool, draw]（4.3MB）

# 3) 校验：0 错误才可交付
node "$SKILL/scripts/validate.js" "$SLUG/index.html"
# 0 错误, 0 警告  → 打开 index.html 评审
```

注入是幂等的，可传目录批量刷新：

```bash
node "$SKILL/assets/inject-assets.mjs" "$SLUG"          # 递归所有 .html
```

改过 `theme.css` 或组件样式后重跑一次，**所有原型统一换肤**，不必逐个改 HTML。

### 4.3 从现有网页取材

先在浏览器里打开一次远程调试开关（两个浏览器各自独立，只需一次）：Chrome 用 `chrome://inspect/#remote-debugging`，Edge 用 `edge://inspect/#remote-debugging`。然后按需启动代理：

```bash
# Chrome（默认端口 9333）；已在跑会提示「已运行，不用重复启动」
node "$SKILL/scripts/cdp-share.mjs" start --browser chrome
# Edge（默认端口 9334），端口可随时改
node "$SKILL/scripts/cdp-share.mjs" start --browser edge --port 9400

node "$SKILL/scripts/cdp-share.mjs" status          # 看登记与探活结果
node "$SKILL/scripts/cdp-share.mjs" stop --browser chrome   # 或 --port N / --all
```

```bash
# 单张截图
node "$SKILL/scripts/capture-reference.mjs" capture \
  --browser chrome --url "https://orders.example/list" \
  --out "$SLUG/screenshots/list.jpg"

# 连续多步：从 stdin 逐行发 JSON，共用同一个标签页（全程只建一条连接）
# --out 必须是绝对路径且父目录名为 screenshots
node "$SKILL/scripts/capture-reference.mjs" session --browser chrome
["--url","https://orders.example/list","--click",".open-filters","--wait-for","[role=dialog]","--out","/Users/me/work/门店请货单/screenshots/filters.jpg"]
```

`--select 'dialog, dialog button'` 可额外抓取元素的边界、字体、颜色与控件状态，用来对齐现有设计规范。取材产物只作设计参考，默认不整页复刻。

取材全程在你**看不见的标签页**里进行：优先创建不出现在标签栏的隐藏标签页（`hidden`），浏览器不接受时降级为后台标签页，会话结束自动关掉，不会复用也不会导航你正在看的页面。代理默认带 `--no-focus` 启动，取材不会把窗口切到前台、不夺焦点。想取材你当前那个页面，用 `--target` 显式指定。

授权弹框按「新建连接」计数，不是按「一次取材」：所以同一任务的多步取材必须并进一次 `session`，代理也要在两轮取材之间保持运行。这是浏览器的安全基线，客户端无法绕过。

### 4.4 直接看示例

`example/index.html` 与 `example/interactive-demo/index.html` 均已注入，双击即开。想读源码结构，从 `example/PRD.md` 的 mermaid 流程图对着看站点编号（`#site-p1` / `#site-p2`）。

---

## 5. 核心原理

整体是一条带门禁的流水线，HTML 里只有**数据**，行为和样式都在运行时与资产层：

```
输入（PRD / 截图 / URL）
  ↓
PRD.md（六章）── GATE：用户确认 ──┐
  ↓                              │
规划站点（prd×1 + proto×N）        │
  ↓                              │
index.html（骨架 + 数据区）        │
  ↓                              │
inject-assets.mjs（回填 6 块 + 截图）│
  ↓                              │
validate.js（0 错误门禁）──────────┘
  ↓
浏览器运行时接管交互
```

### 5.1 站点模型：一个 HTML 就是一套需求

页面不是「一张张图」，而是按 `data-site` 划分的**站点数组**：

| 类型 | `data-type` | 数量 | 内容 |
|---|---|---|---|
| 需求说明-PRD | `prd` | 恰好 1 | 首站，默认打开，PRD 渲染 / 源码编辑 / 导出 |
| 原型图 | `proto` | ≥1 | `section-label` + `macos-window`/`mobile-frame` + `prd-panel` |

左栏树由运行时从站点生成，`#site-pN` 就是 hash 路由。跨站跳转只有一处语义：`data-goto`（按钮）与 mermaid `click` 锚点，校验器会确认它们都指向真实站点（E11）。这也是为什么分支流程必须先落到真实站点、再写进导览——流程图不能指向不存在的页面。

### 5.2 注入：样式与运行时的单源回填

骨架里固定放六对注释标记，内容留空：

```html
<!-- @proto-draw:theme:start --><!-- @proto-draw:theme:end -->
<!-- @proto-draw:shared:start --><!-- @proto-draw:shared:end -->
<!-- @proto-draw:layout:start --><!-- @proto-draw:layout:end -->
<!-- @proto-draw:mermaid:start --><!-- @proto-draw:mermaid:end -->
<!-- @proto-draw:webtool:start --><!-- @proto-draw:webtool:end -->
<!-- @proto-draw:draw:start --><!-- @proto-draw:draw:end -->
```

`inject-assets.mjs` 只替换标记**之间**的内容，标记外的手写样式永远不被碰。由此得到两个好处：一是单一源——改 `assets/` 再重跑，全部原型一致；二是可 diff——注入块之外才是本次需求真正的改动。

顺序约束是硬性的：`mermaid` 必须在 `draw` 之前，后者启动时要用 `window.mermaid`。`shot` 块可多次出现，`data-src` 固定写 `screenshots/xxx`（截图只在 `{workdir}/{中文需求名}/screenshots/`，绝对路径和 `../` 直接拒注入），单图 >600KB 直接拒注入（提示先 `sips -Z 1600` 压）。缺 `end`、缺图、格式不支持、路径越界都是硬错误，该文件不写入，避免产出半成品。

六个块缺一不可，但**只有 `shot` 会按需出现**：判定为 proto-draw 产物（含 `pd-stage` 外壳、webtool 按钮或任一标记）时，脚本会按固定顺序自动补全缺失的标记块并打印警告，随后逐块断言；`webtool` 块内必须真的含 `pd-webtool` 引擎定义，否则退出码非 0。这样漏写 `webtool` 时重跑注入即可修好，而不是点开工具才发现资源没注入。

### 5.3 运行时：编辑、导览、保存都靠 IndexedDB 句柄

`proto-draw.js` 不写任何内容，只接管交互：站点切换、导览卡、文本双击编辑、mermaid 渲染与写回、原图浮层、PRD 双模式、双保存、网页工具挂载与撤销重做。

两条设计约束值得记住：

- **可编辑文本与业务动作互斥**：同一按钮既要单击执行业务、又要双击改文案时，单击延迟判定，双击取消动作，键盘激活立即执行。
- **保存要能原路返回**：`⌘+S` 首次让用户选当前 HTML，句柄存进 IndexedDB，之后直接覆盖；序列化时 clone 剥离运行时注入的内容再写盘。浏览器不支持 File System Access 时退化为下载。

### 5.4 校验：把「看起来没问题」变成可检查

`validate.js` 是交付门禁，覆盖 16 类错误 + 若干警告：注入块成对唯一且已回填（E1–E2）、截图真实存在且已 base64（E3）、站点唯一且 PRD 首站（E4）、每个 proto 站有功能概览（E5）、TOUR 从 PRD 起且引用有效（E6）、PRD 源码非空（E7）、mermaid 源码块非空（E8）、内嵌 script 无裸 `</script>`（E9–E10）、跳转指向真实站点（E11）、禁止旧版 `.pd-canvas` 缩放层（E12）、功能概览联动挂点存在（E13）、双保存入口各一个且文案与快捷键提示一致（E14）、网页工具按钮与注入块成对且无运行时残留（E15）、**改版站改动标注完整（E16：有原图/`data-revise` 的站零标注、编号跳号、挂点缺条目直接报错）**。警告项另含 mermaid 写死颜色、左栏收缩按钮缺失，以及**内联脚本里硬编码的用户可见文案**（双击改不到、保存不更新，应改用 `#pd-copy` 锚点）。

它替代不了人工评审——0 错误之后仍要按 PRD 走主流程、异常分支、键盘操作、保存重开、指定视口核对。

### 5.5 自包含的代价

内联 mermaid 让单文件增加约 3.4MB。这是为「离线评审 + 单文件传输」付的账：换来的是断网可开、传个文件就能评审。代价是 IM 直传偏大，走压缩包；以及任何一次注入都会整体重写注入块，`git diff` 会很大——看业务改动请聚焦标记块之外。

---

## 6. 可能遇见的问题

| 现象 | 原因 | 处理 |
|---|---|---|
| 打开后白屏、左栏空 | 标记块没回填，运行时未启动 | 跑 `inject-assets.mjs`，再 `validate.js` 看 E1 |
| 控制台 `mermaid is not defined` | `draw` 块在 `mermaid` 块之前 | 交换两对标记顺序，重跑注入（E2 会拦） |
| 注入报「下载 mermaid 失败」 | 无网络且 `assets/vendor/` 缺失 | 手动 `curl -sL https://unpkg.com/mermaid@11.17.2/dist/mermaid.min.js -o assets/vendor/mermaid.min.js` |
| 注入报「截图超过 600KB」 | 原图未压缩 | `sips -Z 1600 -s format jpeg in.png --out out.jpg`，再重跑 |
| 注入报「data-src 必须写成 screenshots/xxx」 | 截图不在 `{workdir}/{slug}/screenshots/`，或写了绝对路径 / `../` | 把图移进该目录，`data-src` 改成 `screenshots/xxx`，重跑注入 |
| `capture` 报「--out 必须落在 …/screenshots/」 | 输出目录不是 `screenshots`（如 `/tmp`、桌面） | 先 `mkdir -p "$SLUG/screenshots"`，用绝对路径 `--out "$SLUG/screenshots/xxx.png"` |
| validate 报「截图必须在 {workdir}/{slug}/screenshots/ 下」 | `data-src` 路径越界（旧产物散落的图） | 同上：图移进 `screenshots/`，改 `data-src` |
| 目录名要不要拼音/英文 | **不要** | 用中文需求名建目录（`门店请货单`），只有站点 id / 锚点用 ASCII |
| 注入报「本文件未写入」 | `shot` 块缺 `end`、缺 `data-src` 或图片不存在 | 按报错行修标记；脚本故意不落盘，避免半成品 |
| 校验报「mermaid 源码内含未转义 `</script>`」 | 内嵌 script 被提前截断 | 在源码里写成 `<\/script` 形态 |
| 校验报 E11 跳转无效 | `data-goto` 或 mermaid `click` 指向不存在的 `#site-*` | 先建站再连线；分支必须映射真实站点 |
| 校验报 E12 | 用了旧版 `.pd-canvas` 画布或缩放拖拽层 | 原型直接放 `.proto-with-prd`，保持自然尺寸 |
| 移动原型看起来像缩窄的桌面 | 只改了宽度，没用移动骨架 | 必须 `.mobile-frame` + `.mobile-statusbar` + `.mobile-screen` |
| 双击文字改不了 | 该元素被标了 `data-no-edit`（派生值） | 派生内容由 Demo 逻辑更新，静态文案才可编辑 |
| 弹窗改了没生效、重开又变回旧句 | 文案硬编码在 `<script>` 里，双击改的是另一份 DOM 副本 | 写进 `#pd-copy`，脚本改用 `pdCopy(key, vars)` 读取；validate 会提示脚本里的硬编码文案 |
| 点按钮没执行，反而进了编辑态 | 单击/双击竞争 | 用示例的 `onAction` 模式，单击延迟、双击取消动作 |
| 保存后重开，改动丢了 | 首次未选择当前 HTML，写了别的文件 | 用「保存到原件」并选中正在看的这个 HTML；句柄存 IndexedDB，换浏览器/无痕模式会丢 |
| 网页工具打不开 | 旧原型缺 `webtool` 注入块 | 跑 `inject-assets.mjs`——缺标记会自动补全并回填引擎；退出码非 0 表示仍失败 |
| 网页工具改到了左栏/PRD | 选中的不是原型窗口 | 工具只接受 `.macos-window` / `.mobile-frame` 内的元素；先切到原型站 |
| 换主题后 mermaid 颜色不对 | mermaid 取色器不认 `oklch` / `color-mix` | 运行时已做 rgb 回落；自定义 `classDef` 写死颜色会不跟随（W3 提示），改 `theme.css` 变量 |
| 离线打开字体变样 | 主题里 `@import` 了 Google Fonts | 交付前确认字体在本地可用，或改用随包字体栈 |
| `capture` 连不上浏览器 | 代理未起 / 未批准 / 浏览器重启 | `node scripts/cdp-share.mjs status`；必要时 `start --browser chrome|edge` 并在浏览器点一次「允许」 |
| 反复弹「允许调试」框 | 每条命令新建一条调试连接，授权按连接判定 | 同一任务并入一次 `session`，代理在两轮取材之间不要停；autoConnect 不自动重连，浏览器重启后需重新 start 再批准一次 |
| Edge 每条命令都弹框且无法记住 | Edge 对每个新 DevTools 连接都弹，没有「记住」机制 | 走 `edge://inspect/#remote-debugging` 开关加 `start --browser edge`，一轮采集进一个 `session`；不要用 `--browser-data` 指向日常 profile |
| 端口 9333 被占用 | 上一个代理没关，或别的程序占了 | `status` 看归属；用 `--port` 换端口，或先 `stop --port 9333` |
| Windows 上找不到浏览器 | 早期版本没覆盖 Windows 安装路径 | 已支持 `Program Files` / `LOCALAPPDATA` 下的 `chrome.exe` 与 `msedge.exe`；仍找不到用 `--chrome` 指定完整路径 |
| 取材时凭空冒出标签页 / 窗口被切到前台 | 早期版本复用同域标签页并激活目标页 | 现已改为自建隐藏标签页 + 代理默认 `--no-focus`；需重启代理生效。取材你当前页面用 `--target` 显式指定 |
| 取材后浏览器多出页面 | 会话结束时未关闭自建标签页 | 现已自动 `closeTarget`；残留多为旧的采集进程，手动关闭即可 |
| 截图偶发 `Page.captureScreenshot` 超时 | 页面瞬时繁忙，单条命令 8 秒超时 | 重跑同一 `session`；持续出现先用 `--wait-for` 等目标元素可见再截 |
| `capture` 报 Node 版本不支持 | Node < 22 | 升级 Node；或改用 `--chrome` 临时 Chromium 路径 |
| 取材页面是登录后的 | 用了临时 Chromium，没有登录态 | 走 cdp-share 复用日常 Chrome 的已授权标签页 |
| `git diff` 一大片 | 注入块整体重写 | 属预期；审查时只看标记块之外的手写部分 |
| 单文件太大发不出去 | 内联 mermaid ≈3.4MB | IM 传压缩包，或放共享文档/代码仓 |

---

## 迭代与维护

- **需求变更**：先改 `PRD.md`，再改原型，并把 PRD 全文重贴进 `#pd-prd-source`（两处必须一字不差）
- **换肤**：只改 `assets/theme.css` / `shared.css` → 重跑注入，全部原型刷新
- **页内编辑**：文字、说明由评审人自己双击改，「保存到原件」落盘，不需要 AI 介入
- **交付前**：`validate.js` 0 错误 → 按 `references/review-checklist.md` 逐项自检
