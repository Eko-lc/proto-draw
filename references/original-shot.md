# 原图按钮与截图规范

> **适用范围**为需要原网页对照的功能设计、改版或复刻。原页面截图通过「原图」按钮展开。网页截图的采集方法见 [浏览器 CDP 取材](web-reference-cdp.md)。
> 无截图的全新需求：本规范整体跳过（不写 `.pd-orig-img` 块，不渲染原图按钮）。

## 交互形态

```
.pd-proto-body
└── .pd-proto-stack
    ├── .pd-proto-meta
    │   └── [📷 原图] data-pd-orig-btn   ← 有截图时显示
    ├── .proto-with-prd
    │   └── .macos-window / .mobile-frame（新绘制的原型，永远是主体）
    └── .pd-orig-img [hidden]             ← 截图数据源，不可见
        └── shot 标记块 → 注入后变成 <img src="data:image/png;base64,…">
```

- **新图为主体**：右侧直接展示新绘制原型；截图只是 section 标题行的对照入口
- 点「📷 原图」→ 全屏浮层展开截图（点击浮层空白或 ✕ 关闭）
- 浮层底部固定提示：**「截图仅作对照 · 原型为新绘制」**
- 每站按评审需要选一张代表截图。同站演示的主页和弹窗可选其中最能说明设计变化的状态。

## 截图落盘纪律（沿 proto-gen）

1. **复制**截图到 `{html同目录}/screenshots/`，kebab-case 命名（如 `order-list-home.png`）
2. 体积预算 **600KB/张**：超了先压缩（macOS：`sips -Z 1600 -s format jpeg 原图.png`），注入脚本超限直接拒绝
3. 源图必须落盘——它是后续迭代的编辑源，换图后重跑注入即刷新
4. 支持格式：png / jpg / jpeg / webp / gif

## shot 标记块写法

放在该站的 `.pd-orig-img`（hidden）容器内：

```html
<div class="pd-orig-img" hidden>
  <!-- @proto-draw:shot:start data-src="screenshots/order-list-home.png" data-alt="订单列表页原图" -->
  <!-- @proto-draw:shot:end -->
</div>
```

- `data-src`：相对本 HTML 的路径；`data-alt`：可选，无障碍描述
- 注入脚本把图片读成 data URI 内嵌 → 产物仍是**自包含单文件**（双击可开、可转发）
- 缺图 / 缺 end 标记是硬错误：注入脚本 exit 1，该文件不写入
- 按钮与截图**必须成对**：有 `.pd-orig-img` 必须有 `[data-pd-orig-btn]`（validate.js 拦截不成对）

## 与 PRD 的联动写法

改版类需求在同页功能说明里用「改动 N · {元素}」说明现状与本次变化，并与新图挂点一一对应。

- 新绘制的原型元素挂 `data-change="N"`，红框和编号在悬停对应说明时显示。原图浮层展示原始截图
- 同页功能概览对应条目挂 `data-target="change-N"`——悬停条目时显示红框，悬停对应控件时高亮条目（双向联动见 `prototype-interaction.md`）
- 一句示例：**改动 1 · 工具条**：现状顶部仅有积分与头像；本次新增「＋ 新建请货单」主按钮 + 状态筛选
- 评审人从改动说明定位到新图控件，再按需打开「📷 原图」对照现状

## 排错

| 现象 | 原因 | 处理 |
|---|---|---|
| 「原图」按钮不显示 | 该站没写 `.pd-orig-img` 块，或 shot 未注入 | 检查 shot 标记块 + 注入日志有没有 `shot×N` |
| 点击浮层空白 | `data-src` 指向的图不存在 | 注入脚本会报 `截图文件不存在`，按报错路径补图 |
| 浮层图极小 | 原图本身分辨率低 | 换高清截图重新注入 |
| 红框徽章位置错乱 | 挂点元素被外层 transform/裁切 | 换挂点到更外层常规流容器 |
