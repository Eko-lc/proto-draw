#!/usr/bin/env node

import { spawn } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { createCdpConnection } from './vendor/cdp-connection.mjs';

const USAGE = `用法（Node.js 22+）
  # --out 必须落在 {workdir}/{slug}/screenshots/（slug 用中文需求名）
  node capture-reference.mjs capture --url URL --out "~/work/门店请货单/screenshots/list.png"
  node capture-reference.mjs session [--browser chrome|edge]
  node capture-reference.mjs tabs [--cdp URL | --browser-data DIR | --browser NAME]
  node capture-reference.mjs capture --cdp http://127.0.0.1:9333 --target ID --out "~/work/门店请货单/screenshots/dialog.jpg"

通用选项
  --browser NAME        chrome（默认）或 edge，取该浏览器已登记的取材代理
  --cdp URL            共享代理的本机 HTTP 或 browser WebSocket 地址
  --browser-data DIR   已授权调试的 Chromium 用户数据目录（含 DevToolsActivePort）
  --wait-for SELECTOR  等待目标状态可见，默认等待窗口 15 秒
  --select SELECTOR    提取指定元素的布局、字体、颜色和控件状态，可重复

网页取材选项（--url，优先复用同域标签页）
  --chrome PATH        指定 Chromium 可执行文件，使用临时独立配置启动
  --width N --height N  视口尺寸，默认 1460×910
  --mobile              启用移动视口和触摸，默认 390×844
  --click SELECTOR      点击一个已确认可安全预览的可见控件，再等待 --wait-for
  --scroll-to SELECTOR  滚动到指定区域再取材

浏览器未显式指定时按登记的 chrome 端口取材（默认 9333），其次尝试默认 cdp-share。
代理需先用 scripts/cdp-share.mjs start --browser chrome|edge 启动。
取材在不可见的后台标签页里进行，不抢当前窗口焦点，采集结束自动关闭自建标签页；
用户正在前台查看的标签页不会被复用或导航。
session 从 stdin 逐行读取 capture 参数的 JSON 数组，共用浏览器，EOF 结束会话。
`;

const SHARE_PORT = 9333;
const BROWSER_WS_PATH = /^\/devtools\/browser(?:\/[\w-]+)?$/;
const options = Object.fromEntries(
  ['url', 'out', 'cdp', 'browser-data', 'browser', 'target', 'wait-for', 'width', 'height', 'chrome', 'click', 'scroll-to']
    .map(name => [name, { type: 'string' }]),
);
options.select = { type: 'string', multiple: true };
options.mobile = { type: 'boolean' };

function dimension(value, fallback) {
  if (value === undefined) return fallback;
  if (!/^\d{1,4}$/.test(value) || Number(value) < 1 || Number(value) > 4096) {
    throw new Error('视口宽高必须是 1 到 4096 的整数');
  }
  return Number(value);
}

function httpUrl(raw) {
  try {
    const url = new URL(raw);
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url;
  } catch { /* 非网页地址也会出现在 CDP 的目标列表。 */ }
  return null;
}

function parseCommand([command, ...args], inSession = false) {
  const { values } = parseArgs({ args, options });
  const browserData = values['browser-data'] && resolve(values['browser-data']);
  const browserName = values.browser;
  if (browserName && !['chrome', 'edge'].includes(browserName)) {
    throw new Error('--browser 只支持 chrome 或 edge');
  }
  const browser = { browserData, chrome: values.chrome, cdp: values.cdp, browserName };
  const browserOptions = ['cdp', 'browser-data', 'browser', 'chrome'].filter(name => name in values);
  if (browserOptions.length > 1) throw new Error('--cdp、--browser-data、--browser 和 --chrome 只能选一个');
  if (inSession && browserOptions.length) throw new Error('请将浏览器选项传给 session 命令');
  if (command === 'tabs') {
    if (values.chrome || Object.keys(values).length !== browserOptions.length) {
      throw new Error('tabs 仅接受 --cdp URL、--browser-data DIR 或 --browser NAME');
    }
    return { command, ...browser };
  }
  if (command === 'session') {
    if (Object.keys(values).length !== browserOptions.length) {
      throw new Error('session 仅接受 --cdp、--browser-data、--browser 或 --chrome');
    }
    return { command, ...browser };
  }
  if (command !== 'capture' || !values.out || Boolean(values.url) === Boolean(values.target)) {
    throw new Error('capture 需要 --out，并指定 --url 或 --target');
  }
  if (values.target && ['chrome', 'width', 'height', 'mobile', 'click', 'scroll-to'].some(name => name in values)) {
    throw new Error('使用 --target 时，--chrome、视口、滚动和点击选项需配合 --url');
  }
  const url = values.url && httpUrl(values.url);
  if (values.url && !url) throw new Error('请提供 HTTP 或 HTTPS 网页地址');
  const output = resolve(values.out);
  const extension = extname(output);
  const format = { '.png': 'png', '.jpg': 'jpeg', '.jpeg': 'jpeg' }[extension.toLowerCase()];
  if (!format) throw new Error('--out 需要 .png、.jpg 或 .jpeg 文件名');
  /* 截图落盘纪律：只允许 {workdir}/{slug}/screenshots/，避免散落到 CWD、/tmp、桌面后丢失编辑源 */
  const outputDir = dirname(output);
  if (basename(outputDir) !== 'screenshots') {
    throw new Error(
      `--out 必须落在 {workdir}/{slug}/screenshots/ 下（slug 用中文需求名），当前目录为 ${outputDir}\n` +
      '例：--out "~/work/门店请货单/screenshots/order-list.png"（先 mkdir -p 该目录）',
    );
  }
  return {
    command, ...browser, target: values.target, output, format,
    evidence: output.slice(0, -extension.length) + '.json',
    url, click: values.click,
    waitFor: values['wait-for'], scrollTo: values['scroll-to'], selectors: values.select ?? [], mobile: Boolean(values.mobile),
    width: dimension(values.width, values.mobile ? 390 : 1460),
    height: dimension(values.height, values.mobile ? 844 : 910),
    viewportRequested: Boolean(values.width || values.height || values.mobile),
  };
}

function shareDir() {
  return process.env.CDP_SHARE_HOME || join(homedir(), '.cdp-share');
}

async function shareState(port) {
  try {
    return JSON.parse(await readFile(join(shareDir(), `${port}.json`), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw new Error(`无法读取 cdp-share 在端口 ${port} 的本机状态`);
  }
}

/** 读取 cdp-share.mjs 维护的浏览器→端口登记表，端口可随时改。 */
async function registeredPort(browser) {
  try {
    const raw = JSON.parse(await readFile(join(shareDir(), 'browsers.json'), 'utf8'));
    const port = Number(raw?.[browser]);
    return Number.isInteger(port) && port > 0 && port <= 65535 ? port : null;
  } catch {
    return null;
  }
}

function localCdpUrl(raw) {
  let url;
  try { url = new URL(raw); } catch { /* 统一报错，避免在日志中展示 URL 凭据。 */ }
  if (!url || !['http:', 'ws:'].includes(url.protocol) ||
      !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.username || url.password || url.hash) {
    throw new Error('CDP 代理需使用本机环回地址的 HTTP 或 WebSocket URL');
  }
  return url;
}

async function selectBrowser(settings) {
  if (settings.browserData || settings.chrome) return;
  const configured = settings.cdp ?? process.env.PROTO_DRAW_CDP_URL;
  if (configured !== undefined) {
    settings.cdp = localCdpUrl(configured);
    return;
  }

  const name = settings.browserName;
  const candidates = [];
  if (name) {
    const port = await registeredPort(name);
    if (!port) {
      throw new Error(`${name === 'edge' ? 'Edge' : 'Chrome'} 没有已登记的取材代理。先启动：\n` +
        `  node scripts/cdp-share.mjs start --browser ${name}`);
    }
    candidates.push(port);
  } else {
    // 未指定浏览器：按登记的 chrome、edge 顺序，再回落到默认 9333。
    const registered = [];
    for (const browser of ['chrome', 'edge']) {
      const port = await registeredPort(browser);
      if (port) registered.push(port);
    }
    candidates.push(...registered);
    if (!registered.includes(SHARE_PORT)) candidates.push(SHARE_PORT);
  }
  for (const port of candidates) {
    if (await shareState(port)) {
      settings.cdp = new URL(`http://127.0.0.1:${port}`);
      return;
    }
  }

  if (name || settings.command === 'tabs' || settings.target) {
    throw new Error('没有可用的取材代理。先运行：\n  node scripts/cdp-share.mjs start --browser chrome|edge');
  }
  console.warn('没有登记在案的取材代理，改用临时 Chromium：产物不带登录态，登录后的页面请先启动代理。');
}

async function proxyWebSocket(endpoint, signal) {
  const port = endpoint.port || '80';
  const token = endpoint.searchParams.get('token') || process.env.PROTO_DRAW_CDP_TOKEN || (await shareState(port))?.token;
  if (endpoint.protocol === 'ws:') {
    if (!BROWSER_WS_PATH.test(endpoint.pathname)) throw new Error('--cdp 需要浏览器级 WebSocket 地址');
    if (token) endpoint.searchParams.set('token', token);
    return endpoint.href;
  }
  let response;
  try {
    response = await fetch(new URL('/json/version', endpoint), {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
    });
  } catch {
    signal.throwIfAborted();
    throw new Error('无法访问本机 CDP 代理，请检查 cdp-share status');
  }
  if (response.status === 401 || response.status === 403) throw new Error('CDP 代理令牌无效或缺失');
  if (!response.ok) throw new Error(`CDP 代理发现失败（HTTP ${response.status}）`);
  const version = await response.json().catch(() => null);
  const ws = localCdpUrl(version?.webSocketDebuggerUrl);
  if (ws.protocol !== 'ws:' || ws.host !== endpoint.host || !BROWSER_WS_PATH.test(ws.pathname)) {
    throw new Error('CDP 代理返回的浏览器 WebSocket 与指定端口不符');
  }
  if (token && !ws.searchParams.has('token')) ws.searchParams.set('token', token);
  return ws.href;
}

async function devToolsUrl(dataDir) {
  // 沿用 web-access 的发现方式，只读取选定目录的 DevToolsActivePort。
  const content = await readFile(join(dataDir, 'DevToolsActivePort'), 'utf8');
  const [port, endpoint = '/devtools/browser'] = content.trim().split(/\r?\n/);
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535 ||
      !BROWSER_WS_PATH.test(endpoint)) {
    throw new Error('DevToolsActivePort 内容无效');
  }
  return `ws://127.0.0.1:${Number(port)}${endpoint}`;
}

async function chromiumBinary(explicitPath) {
  const mac = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'];
  const linux = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  const win = [
    join(process.env.PROGRAMFILES ?? 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    join(process.env['PROGRAMFILES(X86)'] ?? 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    join(process.env.LOCALAPPDATA ?? '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    join(process.env['PROGRAMFILES(X86)'] ?? 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    join(process.env.PROGRAMFILES ?? 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  ];
  const defaults = { darwin: mac, win32: win, linux }[process.platform] ?? [];
  for (const path of explicitPath ? [resolve(explicitPath)] : defaults) {
    try { await access(path); return path; } catch { /* 继续检查下一个安装位置。 */ }
  }
  throw new Error('找不到 Chromium 可执行文件，请用 --chrome 指定完整路径');
}

async function withBrowser(settings, signal, run) {
  let profile;
  let child;
  let childClosed;
  let spawnError;
  const connection = createCdpConnection({
    WebSocketImpl: globalThis.WebSocket,
    commandTimeoutMs: 8000,
    discoverUrl: async () => {
      if (settings.cdp) return proxyWebSocket(settings.cdp, signal);
      if (settings.browserData) {
        try { return await devToolsUrl(settings.browserData); }
        catch (error) {
          throw new Error(error.code === 'ENOENT'
            ? '所选目录没有 DevToolsActivePort，请在该 Chromium 浏览器启用远程调试'
            : `无法读取所选浏览器的调试端口：${error.code || error.message}`);
        }
      }
      const deadline = Date.now() + 12000;
      while (Date.now() < deadline) {
        signal.throwIfAborted();
        if (spawnError) throw spawnError;
        if (child.exitCode !== null) throw new Error('临时 Chromium 已退出，请核对可执行文件');
        try { return await devToolsUrl(profile); }
        catch (error) { if (error.code !== 'ENOENT') throw error; }
        await delay(100, undefined, { signal });
      }
      throw new Error('等待临时 Chromium 调试端口超时');
    },
  });

  try {
    if (!settings.browserData && !settings.cdp) {
      const binary = await chromiumBinary(settings.chrome);
      profile = await mkdtemp(join(tmpdir(), 'proto-draw-chromium-'));
      child = spawn(binary, ['--headless', '--no-first-run', '--no-default-browser-check',
        '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
      child.on('error', error => { spawnError = error; });
      childClosed = new Promise(done => child.once('close', done));
    }
    const connectTimer = setTimeout(() => connection.close(), 18000);
    try { await connection.connect(); } finally { clearTimeout(connectTimer); }
    signal.throwIfAborted();
    return await run(async (method, params, session) => {
      const response = await connection.send(method, params, session);
      if (response.error) throw new Error(`${method}：${response.error.message}`);
      return response.result;
    });
  } finally {
    connection.close();
    if (child) {
      const timeout = new AbortController();
      child.kill('SIGTERM');
      try {
        const stopped = await Promise.race([childClosed.then(() => true), delay(1500, false, { signal: timeout.signal })]);
        if (!stopped) {
          child.kill('SIGKILL');
          await childClosed;
        }
      } finally { timeout.abort(); }
    }
    if (profile) await rm(profile, { recursive: true, force: true });
  }
}

function inPage(selector, action) {
  // 只执行取材所需的固定脚本，选择器作为 JSON 参数传入。
  const find = query => {
    try { return Array.from(document.querySelectorAll(query)); }
    catch { return []; }
  };
  const visible = element => {
    const bounds = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return bounds.width > 0 && bounds.height > 0 && style.visibility === 'visible';
  };
  if (action === 'ready') {
    return location.protocol.startsWith('http') && Boolean(document.body) &&
      document.readyState !== 'loading' && (!selector || find(selector).some(visible));
  }
  if (action === 'point' || action === 'scroll') {
    const element = find(selector).find(visible);
    if (!element) return null;
    element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    if (action === 'scroll') return true;
    if (element.closest(':disabled, [aria-disabled="true"]')) return null;
    const bounds = element.getBoundingClientRect();
    const left = Math.max(bounds.left, 0);
    const top = Math.max(bounds.top, 0);
    const right = Math.min(bounds.right, innerWidth);
    const bottom = Math.min(bounds.bottom, innerHeight);
    if (right <= left || bottom <= top) return null;
    const x = (left + right) / 2;
    const y = (top + bottom) / 2;
    return element.contains(document.elementFromPoint(x, y)) ? { x, y } : null;
  }

  const summarize = element => {
    const bounds = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const props = ['display', 'position', 'flex-direction', 'align-items', 'justify-content', 'grid-template-columns',
      'gap', 'padding', 'margin', 'overflow-x', 'overflow-y', 'font-family', 'font-size',
      'font-weight', 'line-height', 'color', 'background-color', 'border', 'border-radius', 'box-shadow'];
    return {
      tag: element.localName,
      role: element.getAttribute('role'),
      bounds: Object.fromEntries(['x', 'y', 'width', 'height'].map(key => [key, Math.round(bounds[key] * 10) / 10])),
      styles: Object.fromEntries(props.map(key => [key, style.getPropertyValue(key)])),
      states: Object.fromEntries(['aria-expanded', 'aria-pressed', 'aria-selected', 'aria-invalid', 'aria-disabled']
        .filter(key => element.hasAttribute(key)).map(key => [key, element.getAttribute(key)])),
    };
  };
  if (!['http:', 'https:'].includes(location.protocol)) return null;
  const defaults = 'header, nav, main, aside, footer, h1, h2, dialog, table, input, select, button, [role="dialog"]';
  return {
    origin: location.origin,
    viewport: { width: innerWidth, height: innerHeight, devicePixelRatio, scrollX, scrollY,
      visibleWidth: visualViewport?.width, visibleHeight: visualViewport?.height },
    groups: (selector.length ? selector : [defaults]).map(query => ({
      selector: query,
      elements: find(query).filter(visible).slice(0, 50).map(summarize),
    })),
  };
}

async function webTargets(send) {
  const { targetInfos } = await send('Target.getTargets', {});
  return targetInfos.filter(info => info.type === 'page' && !info.subtype)
    .map(info => ({ id: info.targetId, title: info.title, url: httpUrl(info.url) }))
    .filter(tab => tab.url);
}

function attach(send, targetId) {
  return send('Target.attachToTarget', { targetId, flatten: true });
}

function detach(send, sessionId) {
  return send('Target.detachFromTarget', { sessionId }).catch(() => {});
}

/**
 * 只在本次会话自建的标签页里复用，绝不碰用户原有的标签页。
 * 代理在 no-focus 模式下会用 focus emulation 把每个页面伪装成「有焦点」，
 * 可见性判据因此不可信；这里改为按会话内的导航记录匹配，行为可预测。
 * 需要取材用户已打开的页面时，用 --target 显式指定。
 */
function reusableOwnedTarget(owned, requestedUrl) {
  for (const [targetId, url] of owned) {
    if (url === requestedUrl.href) return targetId;
  }
  return null;
}

/** 创建取材专用的标签页：优先不可见于标签栏，逐级降级到后台标签页。 */
async function createIsolatedTarget(send) {
  const attempts = [{ hidden: true }, { background: true, focus: false }, { background: true }];
  for (const params of attempts) {
    try {
      const { targetId } = await send('Target.createTarget', { url: 'about:blank', ...params });
      return targetId;
    } catch { /* 该参数组合不被当前浏览器接受，试下一种。 */ }
  }
  throw new Error('无法创建取材标签页');
}

/** 关闭本次会话自己创建的标签页；用户原有的标签页一个都不动。 */
async function releaseTargets(send, owned) {
  for (const targetId of owned.keys()) {
    await send('Target.closeTarget', { targetId }).catch(() => {});
  }
  owned.clear();
}

async function capture(settings, send, signal, context) {
  const { viewports: managedViewports, owned: ownedTargets } = context;
  let targetId = settings.target;
  if (targetId) {
    const { targetInfo } = await send('Target.getTargetInfo', { targetId });
    if (targetInfo.type !== 'page' || targetInfo.subtype || !httpUrl(targetInfo.url)) {
      throw new Error('--target 必须指向 HTTP(S) 网页标签');
    }
  } else if (settings.url && !settings.click && !settings.scrollTo) {
    // 点击和滚动会改动页面状态，这类取材一律新建目标。
    targetId = reusableOwnedTarget(ownedTargets, settings.url);
  }
  if (!targetId) {
    targetId = await createIsolatedTarget(send);
    ownedTargets.set(targetId, null);
    managedViewports.set(targetId, { width: settings.width, height: settings.height, mobile: settings.mobile });
  }
  const { sessionId } = await attach(send, targetId);
  try {
    const page = (method, params = {}) => {
      signal.throwIfAborted();
      return send(method, params, sessionId);
    };
    // 不可见或后台的标签页拿不到真实焦点，模拟焦点让页面脚本与动画照常运行。
    await page('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
    const evaluate = async (selector, action) => {
      const { result, exceptionDetails } = await page('Runtime.evaluate', {
        expression: `(${inPage.toString()})(${JSON.stringify(selector)}, ${JSON.stringify(action)})`, returnByValue: true,
      });
      if (exceptionDetails) throw new Error('页面状态读取失败');
      return result.value;
    };
    let previousLoader;
    const waitFor = async selector => {
      const deadline = Date.now() + 15000;
      while (Date.now() < deadline) {
        if (previousLoader) {
          const { frameTree } = await page('Page.getFrameTree');
          if (frameTree.frame.loaderId !== previousLoader) previousLoader = undefined;
        }
        if (!previousLoader && await evaluate(selector ?? null, 'ready').catch(() => false)) return;
        await delay(150, undefined, { signal });
      }
      throw new Error(selector ? `等待目标状态超时：${selector}` : '页面未就绪或调试授权未完成');
    };
    const savedViewport = managedViewports.get(targetId);
    const viewport = settings.viewportRequested
      ? { width: settings.width, height: settings.height, mobile: settings.mobile }
      : savedViewport;
    if (viewport) {
      await page('Emulation.setDeviceMetricsOverride', { ...viewport, deviceScaleFactor: 1 });
      if (viewport.mobile) await page('Emulation.setTouchEmulationEnabled', { enabled: true });
      if (savedViewport) managedViewports.set(targetId, viewport);
    }
    if (settings.url) {
      // 记录该标签页承载的地址，供同一会话内的后续取材复用。
      ownedTargets.set(targetId, settings.url.href);
      const { frameTree: { frame } } = await page('Page.getFrameTree');
      const currentUrl = httpUrl(frame.url + (frame.urlFragment ?? ''));
      if (currentUrl?.hostname !== settings.url.hostname && frame.url !== 'about:blank') {
        throw new Error('标签页已切换到其他网页，请重新取材');
      }
      if (currentUrl?.href !== settings.url.href) {
        const { errorText, isDownload, loaderId } = await page('Page.navigate', { url: settings.url.href });
        if (errorText || isDownload) throw new Error(`无法打开原页面：${errorText || '地址指向下载'}`);
        // 跳到新文档时，等待旧文档卸载。锚点跳转保留当前文档。
        if (loaderId) previousLoader = frame.loaderId;
      }
      if (settings.click) {
        await waitFor(settings.click);
        // 不激活目标标签页：取材在后台或不可见标签里进行，不抢用户窗口焦点。
        const point = await evaluate(settings.click, 'point');
        if (!point) throw new Error('指定控件不可点击或被其他元素遮挡');
        await page('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
        for (const type of ['mousePressed', 'mouseReleased']) {
          await page('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
        }
      }
      if (settings.scrollTo) {
        await waitFor(settings.scrollTo);
        if (!await evaluate(settings.scrollTo, 'scroll')) throw new Error('滚动目标已离开页面');
      }
    }
    await waitFor(settings.waitFor);
    await page('Runtime.evaluate', {
      expression: 'Promise.race([document.fonts.ready.then(() => true), new Promise(resolve => setTimeout(resolve, 1500))])',
      awaitPromise: true,
      returnByValue: true,
    });
    const evidence = await evaluate(settings.selectors, 'evidence');
    if (!evidence) throw new Error('当前页面已离开 HTTP 或 HTTPS 地址');
    if (settings.selectors.length && evidence.groups.every(group => !group.elements.length)) {
      console.warn('指定选择器没有匹配到可见元素，仍会保存截图');
    }
    const captureParams = settings.format === 'jpeg' ? { format: 'jpeg', quality: 82 } : { format: 'png' };
    const { data } = await page('Page.captureScreenshot', { ...captureParams, fromSurface: true });
    await mkdir(dirname(settings.output), { recursive: true });
    await writeFile(settings.output, Buffer.from(data, 'base64'));
    await writeFile(settings.evidence, JSON.stringify(evidence, null, 2) + '\n');
    console.log(`标签页 ${targetId}\n截图 ${settings.output}\n布局 ${settings.evidence}`);
  } finally {
    await detach(send, sessionId);
  }
}

async function captureSession(send, signal, context) {
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity, signal });
  console.log('CDP 取材会话已就绪');
  for await (const line of lines) {
    if (!line.trim()) continue;
    try {
      signal.throwIfAborted();
      const args = JSON.parse(line);
      if (!Array.isArray(args) || args.some(arg => typeof arg !== 'string')) {
        throw new Error('请输入由 capture 参数组成的 JSON 字符串数组');
      }
      await capture(parseCommand(['capture', ...args], true), send, signal, context);
    } catch (error) {
      signal.throwIfAborted();
      console.error(`取材失败：${error.message}`);
      process.exitCode = 1;
    }
  }
}

async function main() {
  if (process.argv.length === 2 || process.argv.includes('--help')) {
    console.log(USAGE);
    return;
  }
  if (Number(process.versions.node.split('.')[0]) < 22 || typeof globalThis.WebSocket !== 'function') {
    throw new Error('需要 Node.js 22+ 与原生 WebSocket');
  }
  const settings = parseCommand(process.argv.slice(2));
  await selectBrowser(settings);
  const controller = new AbortController();
  const cancel = () => controller.abort();
  process.once('SIGINT', cancel);
  process.once('SIGTERM', cancel);
  try {
    await withBrowser(settings, controller.signal, async send => {
      const context = { viewports: new Map(), owned: new Map() };
      try {
        if (settings.command === 'capture') return await capture(settings, send, controller.signal, context);
        if (settings.command === 'session') return await captureSession(send, controller.signal, context);
        const tabs = await webTargets(send);
        console.log(JSON.stringify(tabs.map(tab => ({ id: tab.id, title: tab.title, origin: tab.url.origin })), null, 2));
      } finally {
        // 连接关闭前清掉本次自建的标签页，不给用户留残留页面。
        await releaseTargets(send, context.owned);
      }
    });
  } finally {
    process.removeListener('SIGINT', cancel);
    process.removeListener('SIGTERM', cancel);
  }
}

main().catch(error => {
  console.error(`取材失败：${error.message}`);
  process.exitCode = 1;
});
