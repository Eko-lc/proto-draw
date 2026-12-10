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

## 取材不打扰用户正在操作的浏览器

`capture-reference.mjs` 使用 Node.js 22+。取材在**自己创建的标签页**里进行：优先创建不出现在标签栏的隐藏标签页（`Target.createTarget` 的 `hidden` 参数），浏览器不接受时逐级降级为后台标签页。会话结束时这些标签页全部关闭，用户原有的标签页一个都不动。

- **不会复用也不会导航用户已打开的页面。** 需要取材用户正在看的某个页面时，用 `--target` 显式指定——那是明确的接手动作，不是自动行为。
- 同一 `session` 内重复采集同一地址时，复用本会话刚创建的那个标签页，保留页面已展开的状态。
- 有 `--click` 或 `--scroll-to` 时不复用任何已有标签页，因为这类动作会改动页面状态。
- 输出中的「标签页」可用于后续 `--target`。

这条策略是有意选择的：`no-focus` 模式下代理会用焦点模拟把每个页面伪装成「有焦点」，`document.hasFocus()` 与 `visibilityState` 都不可信，靠它们判断「用户是否正在用这个标签」并不可靠。默认不复用，行为就永远可预测。

### 同一任务连续取材

同一任务需要采集多个视口、状态或链接时，**必须**用一次 `session` 串行完成，不要拆成多次独立的 `capture` 命令。浏览器的调试授权按「一条新建连接」判定，每条独立 `capture` 都是一条新连接，都会触发一次「允许调试」确认；`session` 全程只建一条。会话启动时用 `--browser chrome|edge` 选定浏览器，未指定则取第一个可用代理。可用 `--cdp URL` 显式指定代理。使用临时 Chromium 时，它会在会话结束时关闭。macOS、Windows 和 Linux 都会尝试常用可执行文件路径，也可用 `--chrome` 显式选择临时 Chromium。

```bash
node "$SKILL/scripts/capture-reference.mjs" session
```

从标准输入逐行发送 JSON 参数数组。可看完上一条输出再发下一条，也可通过文件或管道一次提供已知步骤。以下地址和选择器需替换。取材结束后发送 EOF（终端中在空行按 Ctrl+D）。

```jsonl
["--url","https://orders.example/list","--select","main","--out","/Users/me/work/门店请货单/screenshots/list.jpg"]
["--url","https://orders.example/list","--click",".open-filters","--wait-for","[role=dialog]","--out","/Users/me/work/门店请货单/screenshots/filters.jpg"]
["--url","https://orders.example/details","--wait-for","main","--out","/Users/me/work/门店请货单/screenshots/details.jpg"]
```

仅采集一张公开网页截图时，可用 `capture --url URL --out FILE` 单次运行。`--mobile` 可切到 390×844，`--width` 与 `--height` 可指定尺寸。`--select` 可重复，每组最多保留 50 个可见元素，布局 JSON 采集主文档。用 `--wait-for` 等待目标状态，长页用 `--scroll-to` 定位。已确认是预览动作时可加 `--click`，点击在后台标签页内完成，不会激活窗口。可继续读取同一标签页内的多步状态。

### 按需启动取材代理（Chrome / Edge）

Chrome 和 Edge 各自有一个独立的远程调试开关，都要在地址栏打开并勾选允许：

| 浏览器 | 开关地址 | 默认代理端口 |
|---|---|---|
| Chrome | `chrome://inspect/#remote-debugging` | 9333 |
| Edge | `edge://inspect/#remote-debugging` | 9334 |

代理按需启动，用完关掉，不注册开机常驻。`scripts/cdp-share.mjs` 负责探测端口、识别是否已运行、把日志落到 `~/.cdp-share/<port>.log`：

```bash
# 启动 Chrome 代理；已在跑会直接提示「已运行，不用重复启动」
node "$SKILL/scripts/cdp-share.mjs" start --browser chrome
# Edge 同理，默认端口 9334；端口可随时改，登记表会跟着更新
node "$SKILL/scripts/cdp-share.mjs" start --browser edge --port 9400

node "$SKILL/scripts/cdp-share.mjs" status              # 列出登记的浏览器与探活结果
node "$SKILL/scripts/cdp-share.mjs" stop --browser edge # 或 --port N / --all
```

脚本从该浏览器的 `DevToolsActivePort` 读出带 GUID 的 WebSocket 地址再交给 `cdp-share`，因此 Chrome 144+ 的 autoConnect 模式可以直接用，不需要额外的端口参数。启动时若浏览器弹出「允许远程调试」，点一次即可；这条批准由代理持有，后续客户端复用。

代理**默认带 `--no-focus` 启动**：新建标签页强制后台、拦截 `Target.activateTarget` 与 `Page.bringToFront`、并开启焦点模拟让页面脚本照常运行。这样取材期间你的窗口不会被切到前台、焦点不会被夺走。确实需要让取材激活浏览器窗口时才加 `--focus`。注意这个参数只在启动时生效，改过代理设置后要 `stop` 再 `start`。

取材时用 `--browser` 指定浏览器，未指定则按登记的 chrome、edge 顺序取第一个可用代理：

```bash
# OUT={workdir}/{slug}，slug 为中文需求名（如 ~/work/门店请货单）
node "$SKILL/scripts/capture-reference.mjs" tabs --browser chrome
node "$SKILL/scripts/capture-reference.mjs" capture \
  --browser chrome --target "$TAB_ID" \
  --select 'dialog, dialog button' --out "$OUT/screenshots/order-dialog.jpg"
```

`proto-draw` 从 `~/.cdp-share/` 读取登记表与令牌。也可以用 `--cdp` 传本机 HTTP 或浏览器 WebSocket 地址，或设置 `PROTO_DRAW_CDP_URL`；自管令牌用 `PROTO_DRAW_CDP_TOKEN`。用 `--token auto` 时，Playwright 的 `chromium.connectOverCDP`、Puppeteer 的 `browserWSEndpoint` 和其他 Agent 都能连代理提供的带令牌 WebSocket，走 HTTP 发现端点的客户端用 `Authorization: Bearer` 访问 `/json/version`。[cdp-share 客户端连接方式](https://github.com/Tthanh2k6/cdp-share#connecting-clients)

用 `--target` 读取指定标签的当前状态，或用 `--url` 沿用同域标签页。`capture` 和 `session` 结束后，代理以及浏览器标签页仍保持运行。使用样例或脱敏页面取材，避免将凭据、个人信息或真实业务记录带进交付。

### 授权弹框与不可绕过的边界

浏览器把「允许调试」的判定挂在**新建的调试连接**上，不在「一次取材」上，并且 Chrome 144+ 的 autoConnect 模式与 Edge 都不提供「记住此选择」。这是浏览器的安全基线，客户端侧没有任何配置能消除。因此：

- 一条已被批准的连接只能靠常驻进程持有。代理在两轮取材之间保持运行，不要每采集一张图就起停一次；用完整个任务再 `stop`。
- autoConnect 模式下代理**不自动重连**（重连就要再弹一次框）。浏览器重启、系统睡眠唤醒或代理重启后，重新 `start` 并再点一次「允许」。
- 代理未启动时 `capture --url` 会退到临时 Chromium 并打印警告，产物不带登录态。取材前用 `status` 确认显示「已连接」。
- **禁止**把 `--browser-data` 指向日常 Chrome / Edge 的用户数据目录：这是弹框放大器，每条命令一次确认，Edge 更无法记忆。
- Edge 和 Chrome 一样走 `edge://inspect/#remote-debugging`，共用日常 profile，**不需要另建专用 profile**，授权频率与 Chrome 相同。
- 只有在「连每个连接周期一次授权都不能接受」时，才考虑专用 profile 加固定端口启动。该路径完全不弹框，代价是那个 profile 需要重新登录一次待取材站点：

```bash
"/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" \
  --remote-debugging-port=9223 --user-data-dir="$HOME/.edge-agent-profile"
# 走传统端口方式，不弹授权框；日常登录态不在这个 profile 里
node "$SKILL/scripts/capture-reference.mjs" tabs --cdp http://127.0.0.1:9223
```

`Page.captureScreenshot` 在瞬时繁忙的页面上偶发 8 秒超时，重跑同一 `session` 即可；连续复现时先用 `--wait-for` 等到目标元素可见再截图。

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
