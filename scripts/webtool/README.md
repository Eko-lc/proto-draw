# 网页工具构建（方案 B）

`assets/vendor/proto-webtool.min.js` 由 VisBug 引擎 + 中文工具条组合而成，不是上游原包。需要改工具能力或升级上游时，用本目录重建。

## 组成

| 文件 | 作用 |
|---|---|
| `embed.js` | `<pd-webtool>` 自定义元素：中文工具条、属性面板、尺寸手柄、撤销重做事件 |
| `build.mjs` | 复制上游、打范围补丁、安装依赖、esbuild 打包 |
| `../../assets/vendor/proto-webtool.min.js` | 产物，被 `inject-assets.mjs` 注入 HTML |

## 构建

```bash
# 上游默认放在 ~/Downloads/ProjectVisBug-main
node scripts/webtool/build.mjs

# 或指定路径
VISBUG_SRC=/path/to/ProjectVisBug-main node scripts/webtool/build.mjs
```

产物约 232KB（minify，未 gzip）。构建过程会写入 `scripts/webtool/.build/`，该目录不入库。

## 范围补丁

方案 B 只允许编辑右侧原型窗口，因此对上游做了三处范围限制：

| 文件 | 改动 |
|---|---|
| `features/selectable.js` | `Selectable(visbug)` 读取 `visbug.root`；点击 / 双击 / hover / 键盘遍历 / 选父级都加 `root.contains` 守卫；去掉图片拖放监听；移除上游 delete / duplicate / group / cut / paste 热键与剪贴板监听，增删改由工具条动作实现 |
| `features/guides.js` | 参考线 hover 只监听原型窗口，并检查 `active_root.contains(target)` |
| `features/metatip.js` | 检查器 hover 只监听原型窗口，并检查 `active_root.contains(target)` |
| `utilities/common.js` | `isOffBounds` 排除 `pd-webtool` 与 `.pdwt-resize`，避免工具条/尺寸手柄被当作原型元素选中 |

`embed.js` 另外做了：

- 中文工具条：选择 / 排序 / 位移 / 文字；动作：删除 / 复制 / 插入（文本块 / 按钮 / 卡片 / 容器）
- 每个工具 / 动作右上角有 `?`，悬停或键盘聚焦显示中文操作说明气泡
- 间距 / 外边距 / 尺寸不放在工具条，改由属性面板数值调整（宽 / 高 / 内边距 / 外边距）
- 属性面板：X / Y / 宽 / 高 / 圆角 / 内边距 / 外边距 / 透明度
- 删除 / 复制 / 插入：删除和复制可撤销；复制会去掉 `id`；插入是文本块/按钮/卡片/容器四种静态片段，不继承业务脚本事件
- 尺寸工具：8 个手柄，拖拽写 `width` / `height`，西/北侧补偿 `left` / `top`
- 撤销重做：只发 `pd-webtool-action` 事件，日志由 `proto-draw.js` 记录
- 移除教程 GIF、图片替换、字体/对齐/阴影/检查、可访问性、选择器搜索、HueShift、截图等非本次范围能力
- 整包延迟到 `DOMContentLoaded` 执行（上游组件在模块顶层访问 `document.body`）
- 模态框打开时，工具条挂进 `dialog`（body 其余部分 inert），并在弹窗关闭时自动退出
- 拖拽工具栏/尺寸手柄后吞掉误触 click，避免把 dialog 或父容器重新选中

## 许可

上游 Apache-2.0。产物与许可文件：

- `assets/vendor/LICENSE.visbug`
- `assets/vendor/NOTICE.visbug`

修改上游代码后需在 `NOTICE.visbug` 中补充说明。
