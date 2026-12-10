# 原图按钮与截图规范

> **适用范围**为需要原网页对照的功能设计、改版或复刻。原页面截图通过「原图」按钮展开。网页截图的采集方法见 [浏览器 CDP 取材](web-reference-cdp.md)。
> **有原图或改既有功能页面的站，必须逐个新增/修改/删除元素做改动标注**（见下节），漏标视为未完成，validate.js E16 拦截。
> 无截图的全新需求：本规范整体跳过（不写 `.pd-orig-img` 块，不渲染原图按钮）。

## 交互形态

```
.pd-proto-body
└── .pd-proto-stack
    ├── .pd-proto-meta
    │   └── [📷 原图] data-pd-orig-btn   ← 有截图时显示
    │       [✎ 改动] data-pd-changes     ← 有标注的站显示；默认点亮，点击收起
    ├── .proto-with-prd
    │   └── .macos-window / .mobile-frame（新绘制的原型，永远是主体）
    └── .pd-orig-img [hidden]             ← 截图数据源，不可见
        └── shot 标记块 → 注入后变成 <img src="data:image/png;base64,…">
```

- **新图为主体**：右侧直接展示新绘制原型；截图只是 section 标题行的对照入口
- 点「📷 原图」→ 全屏浮层展开截图（点击浮层空白或 ✕ 关闭）
- **改动标注默认显示**：打开产物即常驻，评审不用点任何按钮；点「✎ 改动」临时收起，再点恢复
- 浮层底部固定提示：**「截图仅作对照 · 原型为新绘制」**
- 每站按评审需要选一张代表截图。同站演示的主页和弹窗可选其中最能说明设计变化的状态。

## 截图落盘纪律（强制）

截图的**唯一合法位置**是 `{workdir}/{slug}/screenshots/`，其中 `slug` 为中文需求名（如 `{workdir}/门店请货单/screenshots/`）。取材前先建好该目录；`capture-reference.mjs --out` 的父目录不是 `screenshots` 时会直接报错退出。

1. **落盘仅此一处**：`{workdir}/{slug}/screenshots/`，kebab-case 命名（如 `order-list-home.png`）；同名 `.json` 布局证据也留在这里
2. **禁止**落 `/tmp`、桌面、Downloads、`{workdir}/screenshots/`（与 slug 平级）、HTML 同级的其他子目录——图会随临时目录清理丢失，后续迭代失去编辑源
3. `data-src` 只写相对路径 `screenshots/xxx.png`；绝对路径和 `../` 逃逸都会被注入脚本判为硬错误
4. 体积预算 **600KB/张**：超了先压缩（macOS：`sips -Z 1600 -s format jpeg 原图.png`），注入脚本超限直接拒绝
5. 源图必须留在 `screenshots/`——它是后续迭代的编辑源，换图后重跑注入即刷新
6. 支持格式：png / jpg / jpeg / webp / gif

> 旧产物升级：若历史截图散在别处（`/tmp`、桌面、`{html同目录}` 根目录），先 `mv` 到 `{workdir}/{slug}/screenshots/`，再把 `data-src` 改成 `screenshots/xxx`，最后重跑注入。validate.js 会拦下不在该目录的引用。

## shot 标记块写法

放在该站的 `.pd-orig-img`（hidden）容器内：

```html
<div class="pd-orig-img" hidden>
  <!-- @proto-draw:shot:start data-src="screenshots/order-list-home.png" data-alt="订单列表页原图" -->
  <!-- @proto-draw:shot:end -->
</div>
```

- `data-src`：相对本 HTML 的 `screenshots/xxx` 路径（截图目录固定为 `{workdir}/{slug}/screenshots/`）；`data-alt`：可选，无障碍描述
- 注入脚本把图片读成 data URI 内嵌 → 产物仍是**自包含单文件**（双击可开、可转发）
- 缺图 / 缺 end 标记是硬错误：注入脚本 exit 1，该文件不写入
- 按钮与截图**必须成对**：有 `.pd-orig-img` 必须有 `[data-pd-orig-btn]`（validate.js 拦截不成对）

## 改动标注（有原图或已有功能页面时必做）

有原图对照、或在既有功能页面上改版时，**每个新增、修改、删除的元素都要单独标注**。评审人扫一眼就要能回答「到底哪里变了」，不能靠通读说明去猜。

### 先列改动清单，再画图

绘制前先在 PRD 的功能详细说明里穷举本次改动，编号与图上一一对应：

| 类型 | 判定 | 原型上挂点 | 徽章 |
|---|---|---|---|
| **新增** | 原图没有、本次新加的元素 | 新元素本身 `data-change="N" data-change-kind="add"` | 红底圆角方 `+N`，实线框 |
| **修改** | 原图有、本次改结构/文案/样式的元素 | 被改元素 `data-change="N"`（kind 可省略或 `mod`） | 红底圆 `N`，虚线框 |
| **删除** | 原图有、本次移除的元素 | 原位置容器 `data-change="N" data-change-kind="del"`；也可只写说明条目 | 白底红字 `−N`，点线框 |

- **一个元素一个挂点**。不要用一个大框套住整块区域来代表多处改动——那样等于没标
- 编号在**站点内**从 1 按阅读顺序（上→下、左→右）递增，跨站可重号
- 纯样式微调（间距、圆角）不必单列；影响理解与验收的改动必须列

### 功能概览条目

每条改动在「功能说明」里写一条，标题固定为「改动 N · 新增/修改/删除 {元素}」，冒号后写现状与本次变化：

```html
<li data-target="change-1"><b>改动 1 · 筛选工具条</b>：现状顶部仅有积分与头像；本次改为「状态筛选 + 日期区间」</li>
<li data-target="change-4"><b>改动 4 · 新建按钮</b>：本次新增「＋ 新建请货单」主按钮，置于筛选条右侧</li>
```

删除类若图上无法挂点（元素已不存在），条目写 `data-target="change-N"`，标题用「改动 N · 删除 {元素}」并在文案里说明原位置；validate 据此允许无挂点（仍提示建议在原位置容器圈出删除处），也可给 li 加 `data-change-kind="del"` 显式声明。

### 看图方式

- **默认常驻**：打开产物，本站全部改动标注直接显示（红框 + `+N` / `N` / `−N` 徽章），不用点任何按钮
- **临时收起**：点标题行「✎ 改动」隐藏标注看干净画面，再点恢复；收起状态下悬停说明条目仍可单独定位对应红框，悬停元素则条目高亮
- 无改动标记的站自动隐藏「✎ 改动」按钮，不留死开关
- 改版站必须有原图块（`.pd-orig-img`）或 section 上标 `data-revise`；纯复刻、无功能改动时标 `data-orig-mode="copy"` 免于改动标注要求

### 挂点纪律

- 挂**常规流容器**：避开 `position: absolute` 的遮罩、抽屉本体、`dialog`
- 挂点元素若是自身 `overflow` 的滚动容器（侧栏、表格容器），默认常驻用内描边保证框可见，徽章略出界仍可辨
- 元素同时有 `data-goto` 时两者兼容：单击跳站、双击编辑、悬停标注都不冲突
- `data-change` / `data-comp` / `data-target` 都是评审脚手架，交付研发时整套丢弃

## 排错

| 现象 | 原因 | 处理 |
|---|---|---|
| 「原图」按钮不显示 | 该站没写 `.pd-orig-img` 块，或 shot 未注入 | 检查 shot 标记块 + 注入日志有没有 `shot×N` |
| 点击浮层空白 | `data-src` 指向的图不存在 | 注入脚本会报 `截图文件不存在`，按报错路径补图 |
| 浮层图极小 | 原图本身分辨率低 | 换高清截图重新注入 |
| 注入报 `data-src 必须写成 screenshots/xxx` | 截图路径不在 `{workdir}/{slug}/screenshots/`，或写了绝对路径 / `../` | 把图移进该目录，`data-src` 改成 `screenshots/xxx`，重跑注入 |
| validate 报「截图不在 screenshots/ 目录」 | 同上，引用越界 | 同上；目录名 slug 用中文需求名 |
| 红框徽章位置错乱 | 挂点元素被外层 transform/裁切 | 换挂点到更外层常规流容器 |
| 红框在常驻模式下只露一部分 | 挂点在 overflow 容器内 | 属预期：内描边保证可辨；需要完整框就换到外层容器 |
| validate 报「改版站没有任何改动标注」 | 有原图/`data-revise` 但逐个元素没挂 `data-change` | 按改动清单逐个补挂点与「改动 N」条目 |
| validate 报编号不连续 | 漏了某个 N 或编号跳号 | 按阅读顺序重排为 1..N |

