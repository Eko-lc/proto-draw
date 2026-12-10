# 从原网页取材并绘制原型

用 Chromium 的 CDP 读取浏览器实际渲染结果。取材产物包括视口截图，以及所选元素的边界、布局、字体、颜色和控件状态。采集可以在确认 PRD 之前完成。

## 截图输出位置（强制）

截图与布局证据只能写入 `{workdir}/{slug}/screenshots/`，`slug` 是**中文需求名**（如 `{workdir}/门店请货单/screenshots/`）。取材前先 `mkdir -p` 该目录。

- `--out` 的父目录名必须是 `screenshots`，否则 `capture-reference.mjs` 直接报错退出，不会替你散落到 CWD、`/tmp` 或桌面
- `--out` 用**绝对路径**最稳（相对路径会按当前工作目录解析），例如 `--out "{workdir}/门店请货单/screenshots/order-list.png"`
- 同名 `.json` 布局证据会落在图片旁边，一并留在该目录，供后续核对
- 产物 HTML 里的 `data-src` 对应写相对路径 `screenshots/order-list.png`

```bash
WORKDIR=~/work
SLUG=门店请货单                      # 中文需求名
mkdir -p "$WORKDIR/$SLUG/screenshots"
```

## 沿用同域标签页

`capture-reference.mjs` 使用 Node.js 22+。`--url` 优先采用已打开的同一地址，保留页面与已展开的状态。同域链接尚未打开时，沿用同域标签页进行导航。同范围内有多个候选时优先选择带焦点的标签页，随后选择可见标签页。浏览器里没有同域网页时才新建标签页。输出中的「标签页」可用于 `--target` 直接读取当前状态。

### 同一任务连续取材

同一任务需要采集多个视口、状态或链接时，用一次 `session` 串行完成。默认优先使用已启动的 `cdp-share`。可用 `--cdp URL` 显式指定代理。使用临时 Chromium 时，它会在会话结束时关闭。macOS 和 Linux 会尝试常用可执行文件路径，也可用 `--chrome` 显式选择临时 Chromium。

```bash
node "$SKILL/scripts/capture-reference.mjs" session
```

从标准输入逐行发送 JSON 参数数组。可看完上一条输出再发下一条，也可通过文件或管道一次提供已知步骤。以下地址和选择器需替换。取材结束后发送 EOF（终端中在空行按 Ctrl+D）。

```jsonl
["--url","https://orders.example/list","--select","main","--out","/Users/me/work/门店请货单/screenshots/list.jpg"]
["--url","https://orders.example/list","--click",".open-filters","--wait-for","[role=dialog]","--out","/Users/me/work/门店请货单/screenshots/filters.jpg"]
["--url","https://orders.example/details","--wait-for","main","--out","/Users/me/work/门店请货单/screenshots/details.jpg"]
```

仅采集一张公开网页截图时，可用 `capture --url URL --out FILE` 单次运行。复用已存在的标签页时默认沿用当前视口。`--mobile` 可切到 390×844，`--width` 与 `--height` 可指定尺寸。`--select` 可重复，每组最多保留 50 个可见元素，布局 JSON 采集主文档。用 `--wait-for` 等待目标状态，长页用 `--scroll-to` 定位。已确认是预览动作时可加 `--click`，命令会激活目标标签页并执行点击。可继续读取同一标签页内的多步状态。

### 通过 cdp-share 复用日常 Chrome

在正在使用的 Chrome 打开 `chrome://inspect/#remote-debugging`，开启远程调试。启动代理，由代理发起首次浏览器连接，然后在 Chrome 点击一次「允许」。`cdp-share` 读取 `DevToolsActivePort` 找到调试地址，并在本机 `127.0.0.1:9333` 为客户端提供共享端点。[Chrome 连接说明](https://developer.chrome.com/docs/devtools/agents/get-started/configuration/) · [cdp-share](https://github.com/Tthanh2k6/cdp-share)

```bash
npx --yes cdp-share@0.2.1 start --port 9333 --token auto
```

上游已经通过传统方式在 `9222` 提供 `/json/version` 时，可在启动命令加 `--chrome http://127.0.0.1:9222`。先用 `status` 检查代理，多个任务沿用已运行的代理。只要代理与 Chrome 之间的连接仍在，后续客户端沿用同一次批准。Chrome 重启后重新启动代理，并批准新的连接。[cdp-share 启停说明](https://github.com/Tthanh2k6/cdp-share#quick-start)

```bash
npx --yes cdp-share@0.2.1 status --port 9333
node "$SKILL/scripts/capture-reference.mjs" tabs
# OUT={workdir}/{slug}，slug 为中文需求名（如 ~/work/门店请货单）
node "$SKILL/scripts/capture-reference.mjs" capture \
  --cdp http://127.0.0.1:9333 --target "$TAB_ID" \
  --select 'dialog, dialog button' --out "$OUT/screenshots/order-dialog.jpg"
```

`proto-draw` 从 cdp-share 本机状态文件读取令牌。`--cdp` 接受本机 HTTP 地址或浏览器 WebSocket 地址，也可设置 `PROTO_DRAW_CDP_URL`。自管令牌可以通过 `PROTO_DRAW_CDP_TOKEN` 传入。使用 `--token auto` 时，Playwright 的 `chromium.connectOverCDP`、Puppeteer 的 `browserWSEndpoint` 和其他 Agent 都可连接代理提供的带令牌 WebSocket。通过 HTTP 发现端点的客户端需用令牌访问 `/json/version`，可通过 `Authorization: Bearer` 传入。将令牌留在本机进程和配置中。[cdp-share 客户端连接方式](https://github.com/Tthanh2k6/cdp-share#connecting-clients)

用 `--target` 读取指定标签的当前状态，或用 `--url` 沿用同域标签页。`capture` 和 `session` 结束后，代理以及日常 Chrome 的标签页仍保持运行。使用样例或脱敏页面取材，避免将凭据、个人信息或真实业务记录带进交付。

### 直连已经授权的 Chromium

```bash
node "$SKILL/scripts/capture-reference.mjs" tabs --browser-data "$BROWSER_DATA"
node "$SKILL/scripts/capture-reference.mjs" capture \
  --browser-data "$BROWSER_DATA" --target "$TAB_ID" \
  --select 'dialog, dialog button' --out "$OUT/screenshots/order-dialog.jpg"
```

直接调试指定 Chromium 时，`--browser-data` 指向包含 `DevToolsActivePort` 的用户数据根目录。这条路径适合需要明确指定浏览器的任务。连续取材可在同一个 `session` 中使用一次直连。

## 用证据确定设计

1. 按当前功能目标挑选取材点。记录相关页面的入口、触发动作、结果以及影响设计的视觉或交互约束。获得支持本次设计的证据后即可结束取材。
2. 按 [PRD 规范](prd-document.md) 写明当前要实现的功能、用户路径和必要状态。原网页提供证据和参考。用户明确要求复刻且有相关权限时，按约定范围核对原界面。参考第三方专有产品时，从流程与信息结构出发，采用可区分的视觉设计和获授权的素材。
3. 用 HTML、CSS 和模拟数据实现本次目标所需的页面与操作，验证任务完成条件。对保留的视觉要素和交互在对应视口复核。
4. 需要评审对照时，按 [原图规范](original-shot.md) 将截图（只在 `{workdir}/{slug}/screenshots/`）加入该站的 shot 标记块。每张图控制在 600KB 内，过大可用 JPEG 或压缩。布局 JSON 留在同一 `screenshots/` 目录供核对。
