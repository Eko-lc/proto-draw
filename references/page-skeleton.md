# 页面骨架与数据区写法

> **适用范围**：proto-draw 产出的原型 HTML。本文是生成时的**结构单一源**：AI 按本模板写 HTML，注入脚本回填资产，运行时激活交互。
> 站点内容（PRD 源码 / 原型图 / 功能概览 / TOUR）全部写在数据区，运行时代码不写、不改。

## 总体结构

一个原型需求 = 一个自包含 HTML，内部由**站点（site）**组成：

| 站点类型 | data-type | 数量 | 承载内容 |
|---|---|---|---|
| 需求说明-PRD | `prd` | 恰好 1 | 首站，默认打开。完整 PRD.md 渲染、源码编辑与导出 |
| 原型图 | `proto` | ≥1 | 按业务流程排序。新绘制的原型与同页功能概览 |

页面外壳为左导航 + 右内容两栏。每个原型站直接采用
proto-gen 的 `section-label + macos-window / mobile-frame + prd-panel` 单元，保持原型自然尺寸。

功能概览放在对应 proto 站内部，结构为 `.pd-doc.prd-panel-wrap[data-site] > .prd-panel`。

| 设备 | `data-device` | 原型容器 | 尺寸 |
|---|---|---|---|
| macOS 桌面 | 缺省或 `desktop` | `.macos-window` | 1460×910 |
| Mobile | `mobile` | `.mobile-frame` | 390×844 |

桌面原型主内容放 `.app-main`，移动原型主内容放 `.mobile-content`；两处都由运行时启用
框内上下左右滚动。标题栏、移动状态栏、导航和 tabbar 相对原型框固定。
内层滚到边缘后继续同方向操作，由右侧 `.pd-site[data-type="proto"]` 接续滚动整个面板。详见 [原型滚动规范](prototype-interaction.md#自然尺寸与滚动)。

左栏树根据站点类型和 `data-device` 自动显示图标：

| 站点 | 左栏图标 |
|---|---|
| 需求说明-PRD | `📄` |
| PC 原型 | `🖥` |
| 移动原型 | `📱` |

## 完整骨架模板

生成时复制本模板，按注释填充。`<head>` 内六对标记块**必须带**（内容留空，注入脚本回填），顺序固定：`theme → shared → layout → mermaid → webtool → draw`。

> 写完先自查一遍：漏掉任何一对（尤其 `webtool`）都会让对应能力在运行时失效——注入脚本虽然会自动补全缺失块并打印警告，但补全属于兜底，不应依赖。`webtool` 块缺失时，左栏「🛠 网页工具」点击即失败。

```html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>{页面名} · 原型</title>

<!-- 六对注入标记块：顺序固定，mermaid / webtool 必须在 draw 之前；块内留空，跑 inject-assets.mjs 回填 -->
<!-- @proto-draw:theme:start -->
<!-- @proto-draw:theme:end -->
<!-- @proto-draw:shared:start -->
<!-- @proto-draw:shared:end -->
<!-- @proto-draw:layout:start -->
<!-- @proto-draw:layout:end -->
<!-- @proto-draw:mermaid:start -->
<!-- @proto-draw:mermaid:end -->
<!-- @proto-draw:webtool:start -->
<!-- @proto-draw:webtool:end -->
<!-- @proto-draw:draw:start -->
<!-- @proto-draw:draw:end -->

<style>
  /* 页面自有样式写在标记块之外，注入不会碰 */
</style>
</head>
<body>

<div class="pd-stage">

  <!-- ═══ 左栏：品牌 + 站点树 + 全局动作（树由运行时生成，容器留空） ═══ -->
  <aside class="pd-tree">
    <div class="pd-tree-brand">
      <div class="pd-logo">🧭</div>
      <div class="pd-brand-copy">
        <h1>{需求名} · 原型</h1>
        <p>PRD 已确认 <i>·</i> <b>{YYYY-MM-DD}</b></p>
      </div>
      <button data-pd-tree-collapse aria-label="收起页面导航"></button>
    </div>
    <div class="pd-tree-head">
      <div class="pd-tree-title">
        <span>页面导航</span>
        <span class="proj">{模块/项目名}</span>
      </div>
      <div class="pd-tree-search">
        <input placeholder="搜索页面…" spellcheck="false">
        <span class="cnt"></span>
      </div>
    </div>
    <div class="pd-tree-nav"></div>
    <div class="pd-tree-actions">
      <span class="pd-status" data-pd-status>双击任意文字可编辑</span>
      <div class="pd-tree-actions-row">
        <button class="pd-zbtn" data-pd-tour-btn>🧭 跟流程走</button>
        <button class="pd-zbtn" data-pd-save-original title="保存到原件（⌘/Ctrl+S）">💾 保存到原件</button>
      </div>
      <button class="pd-zbtn" data-pd-save-as title="另存为（⇧⌘/Ctrl+S）">💾 另存为</button>
      <button class="pd-zbtn" data-pd-webtool-btn aria-pressed="false" title="网页工具（⌘/Ctrl+Shift+E）">🛠 网页工具</button>
    </div>
    <div class="pd-tree-foot">双击编辑 · ←→ 切站 · 横向滚动看完整原型</div>
    <!-- 收缩窄条：收起后仅显示展开按钮 -->
    <div class="pd-tree-collapse-slot">
      <button data-pd-tree-expand aria-label="展开页面导航"></button>
    </div>
  </aside>

  <!-- ═══ 右栏：需求说明-PRD / 原型与功能概览 ═══ -->
  <main class="pd-main">
    <div class="pd-sites">

      <!-- ── 需求说明-PRD（首站，默认激活）── -->
      <section class="pd-site active" id="site-prd" data-site="prd" data-type="prd" data-title="需求说明-PRD">
        <div class="pd-prd-body">
          <div class="pd-prd-toolbar">
            <span class="title">PRD.md</span>
            <span class="sub">已确认版 · 源码内嵌</span>
            <div class="pd-prd-modes">
              <button class="pd-prd-mode on" data-pd-prd-view-btn>渲染视图</button>
              <button class="pd-prd-mode" data-pd-prd-src-btn>源码编辑</button>
            </div>
            <button class="pd-zbtn" data-pd-prd-export>⬇ 导出 PRD.md</button>
          </div>
          <div class="pd-prd-view"></div>
          <div class="pd-prd-editor">
            <textarea spellcheck="false" aria-label="PRD markdown 源码"></textarea>
            <div class="pd-flow-card__bar">
              <span class="pd-flow-card__hint">⌘/Ctrl + Enter 保存并渲染 · Esc 取消</span>
              <div class="pd-flow-card__bar-actions">
                <button class="pd-flow-action" data-pd-prd-commit>保存并渲染</button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- ── 原型图站（proto，每个图一个 section）── -->
      <section class="pd-site" id="site-p1" data-site="p1" data-type="proto"
               data-device="desktop" data-group="{页面分组名}" data-title="{名称}-01 {短标题}">
        <div class="pd-proto-body">
          <div class="pd-proto-stack">
            <div class="pd-proto-meta">
              <div class="section-label">{名称}-01</div>
              <div class="pd-proto-title">
                <span data-edit>{页面标题，双击可改}</span>
              </div>
              <div class="pd-proto-actions">
                <!-- 有截图才写原图按钮，与下方截图块成对 -->
                <button class="pd-orig-btn" data-pd-orig-btn hidden>📷 原图</button>
                <!-- 改动标注默认显示；此按钮仅用于临时收起/恢复，无 data-change 的站运行时自动隐藏 -->
                <button class="pd-zbtn" data-pd-changes title="本站新增/修改/删除标记（默认显示，点击收起）">✎ 改动</button>
                <button class="pd-zbtn" data-pd-flows title="点亮全部流转指向（↗徽标=可点击跳转目标站）">⇄ 流转</button>
              </div>
            </div>

            <!-- 直接沿用 proto-gen：macOS 原型 + sticky 功能概览，不包画布 -->
            <div class="proto-with-prd">
              <div class="macos-window">
                <div class="macos-titlebar">{应用名称}</div>
                <div class="macos-body">
                  <main class="app-main">
                    <!-- 填本屏任务需要的控件、数据和状态反馈 -->
                  </main>
                </div>
              </div>

              <aside class="pd-doc prd-panel-wrap" data-site="p1">
                <div class="prd-panel">
                  <div class="prd-panel__title">
                    功能概览
                    <span class="pd-doc-title-sub">{名称}-01</span>
                  </div>
                  <div class="prd-panel__body">
                    <div class="pd-doc-section" data-edit="multi">
                      <div class="pd-doc-cap">🟣 功能说明 <span class="req">必要</span><span class="pd-edit-mark">双击编辑</span></div>
                      <ul>
                        <li data-target="toolbar"><b>页面工具条</b>：展示 …</li>
                        <li data-target="main-table"><b>主内容区</b>：展示 …</li>
                      </ul>
                    </div>
                    <div class="pd-doc-section" data-edit="multi">
                      <div class="pd-doc-cap">⚙️ 逻辑说明 <span class="req">视需求</span></div>
                      <ul><li>…</li></ul>
                    </div>
                    <div class="pd-doc-section" data-edit="multi">
                      <div class="pd-doc-cap">🖱 交互说明 <span class="req">视需求</span></div>
                      <ul><li>…</li></ul>
                    </div>
                    <div class="pd-doc-section" data-edit="multi">
                      <div class="pd-doc-cap">📝 备注 <span class="req">视需求</span></div>
                      <p>…</p>
                    </div>
                  </div>
                </div>
              </aside>
            </div>

            <!-- 原图截图（有截图才写这整块：按钮 + 截图块成对出现；无截图两者都不写） -->
            <div class="pd-orig-img" hidden>
              <!-- @proto-draw:shot:start data-src="screenshots/{kebab-name}.png" data-alt="{页面}原图截图" -->
              <!-- @proto-draw:shot:end -->
            </div>
          </div>
        </div>
      </section>

      <!-- ── Mobile 原型站：data-device="mobile" + .mobile-frame ── -->
      <section class="pd-site" id="site-p2" data-site="p2" data-type="proto"
               data-device="mobile" data-group="{移动端页面分组}" data-title="{名称}-02 移动端">
        <div class="pd-proto-body">
          <div class="pd-proto-stack">
            <div class="pd-proto-meta">
              <div class="section-label">{名称}-02</div>
              <div class="pd-proto-title">
                <span data-edit>{移动端页面标题}</span>
              </div>
              <div class="pd-proto-actions">
                <button class="pd-zbtn" data-pd-changes title="本站新增/修改/删除标记（默认显示，点击收起）">✎ 改动</button>
                <button class="pd-zbtn" data-pd-flows>⇄ 流转</button>
              </div>
            </div>

            <div class="proto-with-prd">
              <div class="mobile-frame">
                <div class="mobile-statusbar">
                  <span class="mobile-time">9:41</span>
                  <span class="mobile-island"></span>
                  <span class="mobile-signals">▮▮▮  WiFi  100%</span>
                </div>
                <div class="mobile-screen">
                  <div class="mobile-nav">
                    <button class="mobile-nav__action" aria-label="返回">‹</button>
                    <div class="mobile-nav__title">页面标题</div>
                  </div>
                  <main class="mobile-content">
                    <!-- 填与当前任务直接相关的控件和真实示例数据 -->
                  </main>
                  <!-- 产品需要底部导航时才添加 .mobile-tabbar -->
                </div>
              </div>

              <aside class="pd-doc prd-panel-wrap" data-site="p2">
                <div class="prd-panel">
                  <div class="prd-panel__title">功能概览 <span class="pd-doc-title-sub">{名称}-02</span></div>
                  <div class="prd-panel__body">
                    <div class="pd-doc-section" data-edit="multi">
                      <div class="pd-doc-cap">🟣 功能说明 <span class="req">必要</span></div>
                      <ul><li><b>页面标题</b>：展示 ...</li></ul>
                    </div>
                  </div>
                </div>
              </aside>
            </div>
          </div>
        </div>
      </section>
    </div>
  </main>
</div>

<!-- 导览卡（内容运行时填充） -->
<div class="pd-tour" id="pd-tour">
  <div class="t-top">
    <span class="t-eyebrow">原型导览</span>
    <span class="t-num" data-pd-tour-num></span>
    <span class="t-close" data-pd-tour-close title="退出导览">✕</span>
  </div>
  <h4 data-pd-tour-title></h4>
  <p data-pd-tour-text></p>
  <div class="t-dots" data-pd-tour-dots></div>
  <div class="t-ctrl">
    <button class="t-btn" data-pd-tour-prev>← 上一站</button>
    <button class="t-btn primary" data-pd-tour-next>下一站 →</button>
    <span class="t-hintline">← → 切站 · Esc 退出</span>
  </div>
</div>

<!-- 原图浮层（src 运行时填） -->
<div class="pd-orig-mask">
  <div class="pd-orig-view"><img alt="原图截图" /></div>
  <div class="pd-orig-caption">
    <span data-pd-orig-cap>截图仅作对照 · 原型为新绘制</span>
    <span class="pd-orig-close" title="关闭">✕</span>
  </div>
</div>

<!-- 文案锚点：弹窗 / 提示 / 脚本拼接句的唯一来源。必须排在调用 pdCopy 的业务脚本之前；
     默认隐藏，⌘/Ctrl+Shift+L 打开浮层编辑。每条 = data-copy="全局唯一 key" + 纯文本（变量写 {name}，由脚本传值） -->
<div id="pd-copy" hidden>
  <!-- 示例：<p data-copy="p1.confirm">确认授权「{name}」引用商品中台全部商品？</p> -->
</div>

<!-- TOUR 数据（JSON 数组；site 必须是已存在的 data-site；首站=prd，随后按业务顺序走 proto） -->
<script type="application/json" id="pd-tour-data">
[
  { "site": "prd", "sl": "需求说明-PRD", "title": "第 1 站 · 需求说明-PRD", "text": "先看目标、业务流程与验收标准" },
  { "site": "p1", "sl": "{名称}-01", "title": "第 2 站 · {标题}", "text": "本页 …" },
  { "site": "p2", "sl": "{名称}-02", "title": "第 3 站 · 移动端 {标题}", "text": "本页 …" }
]
</script>

<!-- PRD 源码（完整 PRD.md 内容，与落盘的 PRD.md 一字不差；含 </script> 字样必须写成 <\/script>） -->
<script type="text/plain" id="pd-prd-source">
# {需求名} PRD
（完整六章内容，结构见 references/prd-document.md）
</script>
</body>
</html>
```

## 站点命名与编号约定

沿用 proto-gen 的 section 编号体系：

| 项 | 格式 | 示例 |
|---|---|---|
| 产物目录 slug | **中文需求名**，不转拼音、不写英文 | `{workdir}/门店请货单/` |
| data-site / id | `p1` `p2`…（PRD 固定为 `prd`） | `data-site="p3"` / `id="site-p3"` |
| data-title | `{名称}-{编号} {短标题}` | `请货单-01 列表页` |
| data-group | 同组原型共用的分组名 | `桌面端` |
| data-device | `desktop`（可省略）/ `mobile` | `data-device="mobile"` |
| section-label | `{名称}-{编号}` | `请货单-02` |
| 变体编号 | `{名称}-02-编辑`（同页不同形态，不占主序号） | `请货单-02-确认` |
| 原图文件名 | kebab-case，只能存 `{workdir}/{slug}/screenshots/` | `screenshots/order-list-home.png` |

## data-edit 可编辑体系

| 写法 | 含义 | 生效范围 |
|---|---|---|
| `data-edit` | 单行文本：双击进入编辑，Enter 提交 | 原型站外部标题等 |
| `data-edit="multi"` | 多行富文本（列表/段落）：双击编辑 | 需求字段 ul、同页功能概览各节 |
| 无标记的原型文本叶子 | **自动可编辑**：运行时对 `.pd-proto-body .macos-window` 内无子元素的文本节点自动挂双击编辑 | 原型图内所有文字（标题/按钮/表格/徽标…） |
| `input` / `select` / `textarea`（原型内） | 直接输入；值实时同步 DOM 属性，随任一保存动作落盘 | 原型内输入框 |
| `data-no-edit` | 挂在元素上：该元素及其子级禁止编辑 | 装饰性固定内容 |
| `data-copy="key"` | 文案锚点：动态文案的唯一来源（见下节），写在 `#pd-copy` 内 | 弹窗 / 提示 / 拼接句 |

## 文案锚点体系（data-copy）

**要解决的问题**：弹窗、toast、由变量拼接的句子写在 `<script>` 里。双击编辑只作用于 DOM 文本叶子，保存又只序列化 DOM——script 里的字既改不到，也不会跟着页面文字更新。同一句话存在两处，必然漂移：改了页面那句，弹窗还是旧的。

**规则**：

1. 用户可见的动态文案在 `#pd-copy` **只写一次**，脚本一律用 `pdCopy(key, vars)` 读取
2. `#pd-copy` 必须排在调用 `pdCopy` 的业务脚本**之前**，否则首屏取不到锚点
3. key 建议 `{站点}.{场景}`（如 `p9.auth.ok`），**全局唯一**，validate 检查重复
4. 变量写成 `{name}`，由脚本传对象；**不要把变量值写死进句子**
5. 锚点只放纯文本：不放标签，不手写 HTML 实体
6. 脚本里不再出现同一句中文文案——`tip` / `confirm` / `alert` 的文案参数全部来自 `pdCopy`

**正确写法**：

```html
<div id="pd-copy" hidden>
  <p data-copy="p9.auth.ok">确认授权「{name}」引用商品中台全部商品？</p>
  <p data-copy="p9.auth.done">已授权「{name}」，可引用全部中台商品</p>
  <p data-copy="p9.remove">确认将「{name}」从列表中移除？</p>
</div>
<script>
  confirm9({
    text: pdCopy('p9.auth.ok', { name: name }),
    onOk: function () { tip(pdCopy('p9.auth.done', { name: name })); }
  });
</script>
```

**反例**（改了存不住，弹窗也不会变）：

```js
text: '确认授权「' + name + '」引用商品中台全部商品？'
```

**编辑入口**：不占左栏——评审界面只留业务与流程按钮。需要就地改时按 `⌘/Ctrl+Shift+L`（或调 `protoDraw.openCopy()`）打开浮层，双击条目改字，变量以 chip 提示。锚点本身就在 DOM 里，「保存到原件 / 另存为」默认把它一起写进 HTML，不需要额外动作；浮层是运行时产物，不落盘。

**容错**：`pdCopy` 缺 key 或漏传变量时不静默清空，而是原样保留 `{name}` 并在控制台告警，评审时能立刻看出哪条没接上。

## 左侧导航编辑

- 左栏的分组标题、所有站点菜单、品牌标题、项目名、确认说明与日期、搜索提示和结果单位、状态提示、导览与保存按钮文案、页脚提示均支持双击编辑。搜索提示在搜索框为空时双击修改，实际结果数随搜索自动计算。
- 单击菜单仍切换到原站点，单击按钮仍执行对应动作。双击进入编辑，Enter 或移开焦点提交；两种保存方式都提交当前左栏编辑并写入 HTML。
- `.pd-tree-nav` 留空，由运行时从站点生成。菜单改名写回 `data-title` 并立即用于搜索。同一组的标题改名写回各原型站的 `data-group-label`，`data-group` 表示组归属，`data-site` 保持为导航与流转标识。

## data-goto 流转指向体系（分叉/页面流转在原型图内可点）

原型元素挂 `data-goto`（值=目标站点 id）→ **单击切到目标站，双击进入文字编辑**（延迟 260ms 识别双击），左栏状态区闪现「流转：A → B」。徽标（`↗p3`）用 CSS 伪元素渲染：仅在手动开启流转模式后显示，**不进 DOM，序列化零残留**。

| 写法 | 说明 |
|---|---|
| `data-goto="p2"` | 目标站点 id（必须真实存在，validate.js E11 拦截） |
| `data-goto-label="打开新建弹窗"` | 可选：完整流转说明，运行时合入 title 提示 |
| section 标题行 `⇄ 流转` 按钮 | 流转模式开关：显示各原型站的流转徽标（橙色）+ 元素虚线框 |
| 功能概览内 `data-goto` | c 区「动作 → 目标站」文字同样可点（主色虚线下划线） |

**埋点纪律**：
- 关键动作按钮（新建/提交/取消/重提/查看详情等引发页面流转的）**必须埋**——多站原型零埋点会被 validate 警告
- 原型内的流转元素支持单击切站和双击编辑
- 与 mermaid `click` 语义一致：mermaid 管流程图层的指向，data-goto 管原型层的流转——**分叉分支两边都要指向同一落点**（见 branch-flow.md）

## 说明联动体系（data-comp / data-change / data-target）

原型元素与同页功能概览条目 hover 双向高亮（站点级 scope）；改版站的改动标注默认常驻，「✎ 改动」按钮可临时收起。完整规则见 [`original-shot.md`](original-shot.md#改动标注有原图或已有功能页面时必做)，机制细节见 [`prototype-interaction.md`](prototype-interaction.md)。

| 写法 | 挂点 | 说明 |
|---|---|---|
| `data-comp="goods-rows"` | 原型组件 | 通用联动标记；key 在站内唯一，跨站可重名 |
| `data-change="1"` | 原型元素（改动点） | 默认显示红框和编号，「✎ 改动」可临时收起；N 站内按阅读顺序递增 |
| `data-change-kind="add"` | 同上元素 | 改动类型：`add` 新增 / `mod` 修改（默认）/ `del` 删除；决定徽章为 `+N` / `N` / `−N` 与框线样式 |
| `data-target="goods-rows"` | 同页功能概览 `<li>` | 对应原型组件；改动点写 `change-1`；多对一逗号分隔 |

站点级属性（写在 `<section class="pd-site">`）：

| 写法 | 含义 |
|---|---|
| `data-revise` | 本站改既有功能页面但**没有原图截图**时声明改版（等同有原图的改动要求） |
| `data-orig-mode="copy"` | 有原图但只是**复刻/对照重画**、无功能改动 → 免于改动标注（默认 `revise`） |

生成纪律：
- 功能说明每条**有原型挂点的条目都挂** data-target；纯描述条目（数据来源等）留空
- **有原图或改既有功能页面的站：每个新增/修改/删除元素单独挂 data-change，一个元素一个挂点**；用大框套整块区域代替多处改动视为漏标（validate.js E16 拦截）
- 改动条目统一写「改动 N · 新增/修改/删除 {元素}：现状 → 本次」，编号与挂点一一对应，站内 1..N 连续
- 挂 data-change 的元素选常规流容器（避开 position:absolute 的遮罩/抽屉本体）
- data-comp / data-change 元素仍可双击编辑（标记不是动作）；与 data-goto 可同时存在

## 生成时的顺序清单

1. `PRD.md` 已确认，或用户已明确授权直接绘制。
2. 复制骨架到 `{workdir}/{slug}/index.html`（slug 用中文需求名），首站为默认激活的「需求说明-PRD」，随后为各原型站。
3. 给 PRD 的流程节点补 `click` 跳站，更新 PRD.md 后同步全文到 `#pd-prd-source`，转义脚本闭合标签。
4. 用 shared.css 组件和真实示例数据绘制原型。逐项检查控件和文案的必要性，再把业务规则和交互细节写进同页 `.prd-panel`。弹窗 / 提示 / 拼接文案写进 `#pd-copy`（排在业务脚本之前），脚本用 `pdCopy(key, vars)` 读取。
5. **有原图或改既有页面**：先列改动清单（新增/修改/删除逐项编号，一个元素一条），再逐个元素挂 `data-change` + `data-change-kind`，功能概览写「改动 N · 新增/修改/删除 {元素}」条目。复刻无改动标 `data-orig-mode="copy"`，无原图的改版站标 `data-revise`。
6. 导览从 PRD 出发，按业务顺序逐图。
7. 有原图时将截图放进 `{workdir}/{slug}/screenshots/`，`data-src` 只写 `screenshots/xxx`（不得写绝对路径或 `../`），并添加 shot 标记块。
8. 注入：`node <SKILL>/assets/inject-assets.mjs {workdir}/{slug}/index.html`
9. 校验：`node <SKILL>/scripts/validate.js {workdir}/{slug}/index.html`，0 错误才交付。
