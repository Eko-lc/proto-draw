#!/usr/bin/env node

// 按需管理 cdp-share 取材代理：Chrome 与 Edge 各占一个端口，端口可用 --port 随时改。
// 代理只在取材期间需要存活，用完 stop 即可，不注册开机常驻。

import { spawn } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

const CDP_VERSION = '0.2.1';
const BROWSERS = ['chrome', 'edge'];
const DEFAULT_PORTS = { chrome: 9333, edge: 9334 };

const USAGE = `用法（Node.js 22+）
  node cdp-share.mjs start [--browser chrome|edge] [--port N] [--timeout SEC]
  node cdp-share.mjs stop  [--browser chrome|edge | --port N | --all]
  node cdp-share.mjs status [--browser chrome|edge | --port N]

start  端口已被 cdp-share 占用时直接提示「已运行」，未占用才后台启动并等待浏览器连接
stop   关闭一个或多个代理，默认按 --browser 或 --port 定位
status 列出已登记的浏览器与端口，附实时探活结果

选项
  --browser NAME   chrome（默认）或 edge
  --port N         覆盖默认端口（chrome 9333 / edge 9334），启动后记入登记表
  --timeout SEC    等待浏览器连接的超时，默认 120
  --focus          允许取材激活浏览器窗口（默认不激活，全程在后台标签页进行）
  --all            stop 时关闭全部已登记代理

首次使用前，在目标浏览器地址栏打开对应开关并勾选允许：
  Chrome  chrome://inspect/#remote-debugging
  Edge    edge://inspect/#remote-debugging
`;

const options = {
  browser: { type: 'string' },
  port: { type: 'string' },
  timeout: { type: 'string' },
  all: { type: 'boolean' },
  focus: { type: 'boolean' },
  'no-focus': { type: 'boolean' },
};

function stateDir() {
  return process.env.CDP_SHARE_HOME || join(homedir(), '.cdp-share');
}

const registryFile = () => join(stateDir(), 'browsers.json');
const stateFile = port => join(stateDir(), `${port}.json`);
const logFile = port => join(stateDir(), `${port}.log`);

/** 各平台浏览器用户数据根目录，DevToolsActivePort 就在这一层。 */
function profileDirs(browser) {
  const { platform } = process;
  const home = homedir();
  if (platform === 'win32') {
    const local = process.env.LOCALAPPDATA || join(home, 'AppData', 'Local');
    return browser === 'edge'
      ? [join(local, 'Microsoft', 'Edge', 'User Data')]
      : [join(local, 'Google', 'Chrome', 'User Data'), join(local, 'Google', 'Chrome Beta', 'User Data')];
  }
  if (platform === 'darwin') {
    const base = join(home, 'Library', 'Application Support');
    return browser === 'edge'
      ? [join(base, 'Microsoft Edge')]
      : [join(base, 'Google', 'Chrome'), join(base, 'Google', 'Chrome Beta')];
  }
  const cfg = process.env.XDG_CONFIG_HOME || join(home, '.config');
  return browser === 'edge'
    ? [join(cfg, 'microsoft-edge')]
    : [join(cfg, 'google-chrome'), join(cfg, 'google-chrome-beta')];
}

function inspectUrl(browser) {
  return browser === 'edge' ? 'edge://inspect/#remote-debugging' : 'chrome://inspect/#remote-debugging';
}

function displayName(browser) {
  return browser === 'edge' ? 'Edge' : 'Chrome';
}

async function registry() {
  try {
    const raw = JSON.parse(await readFile(registryFile(), 'utf8'));
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

async function saveRegistry(entries) {
  await mkdir(stateDir(), { recursive: true });
  await writeFile(registryFile(), JSON.stringify(entries, null, 2) + '\n');
}

/** 解析 DevToolsActivePort：第一行端口，第二行带 GUID 的浏览器 WebSocket 路径。 */
async function devToolsEndpoint(dir) {
  let content;
  try {
    content = await readFile(join(dir, 'DevToolsActivePort'), 'utf8');
  } catch {
    return null;
  }
  const [port, path = '/devtools/browser'] = content.trim().split(/\r?\n/);
  if (!/^\d+$/.test(port) || !path.startsWith('/')) return null;
  return { port: Number(port), path };
}

function tcpOpen(port, timeout = 600) {
  return new Promise(resolve => {
    const socket = net.connect({ host: '127.0.0.1', port });
    const done = ok => { socket.destroy(); resolve(ok); };
    socket.setTimeout(timeout, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

async function portState(port) {
  let content;
  try {
    content = JSON.parse(await readFile(stateFile(port), 'utf8'));
  } catch {
    return { running: false, port };
  }
  try {
    const response = await fetch(`http://127.0.0.1:${port}/cdp-share/status`, {
      headers: content.token ? { Authorization: `Bearer ${content.token}` } : undefined,
      signal: AbortSignal.timeout(3000),
    });
    if (response.status === 401 || response.status === 403) return { running: true, port, unauthorized: true };
    if (!response.ok) return { running: false, port };
    const status = await response.json();
    return { running: true, port, ...status };
  } catch {
    return { running: false, port };
  }
}

/** 找到某浏览器正在监听调试协议的地址；未开启开关时返回 null。 */
async function discover(browser) {
  for (const dir of profileDirs(browser)) {
    const endpoint = await devToolsEndpoint(dir);
    if (!endpoint) continue;
    if (!await tcpOpen(endpoint.port)) continue;
    return { ...endpoint, dir };
  }
  return null;
}

function spawnCdp(args) {
  const command = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  return spawn(command, ['--yes', `cdp-share@${CDP_VERSION}`, ...args], {
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: process.platform === 'win32',
    env: process.env,
  });
}

/** 跑一条 cdp-share 命令，收集输出，返回 { code, output }。 */
async function runCdp(args, timeoutMs = 120000) {
  const child = spawnCdp(args);
  const chunks = [];
  child.stdout?.on('data', chunk => chunks.push(chunk));
  child.stderr?.on('data', chunk => chunks.push(chunk));
  const code = await new Promise(resolve => {
    const timer = setTimeout(() => { try { child.kill(); } catch { /* 已退出 */ } }, timeoutMs);
    child.once('close', value => { clearTimeout(timer); resolve(value); });
    child.once('error', () => { clearTimeout(timer); resolve(-1); });
  });
  return { code, output: Buffer.concat(chunks).toString('utf8').trim() };
}

function resolvePort(flags, registry, browser) {
  const raw = flags.port ?? registry[browser] ?? DEFAULT_PORTS[browser];
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`端口无效：${raw}`);
  return port;
}

function onlineSummary(browser, port, status, withLog = true) {
  const upstream = status?.upstream?.url ? `\n  upstream  ${status.upstream.url}` : '';
  const state = status?.upstream?.connected ? '已连接' : '未连接（浏览器可能已关闭，需重新 start）';
  const log = withLog ? `\n  日志  ${logFile(port)}` : '';
  return `${displayName(browser)} 代理${status?.upstream?.connected ? '已运行' : '存在但未连接'}：端口 ${port}，${state}${upstream}${log}`;
}

async function cmdStart(flags) {
  const browser = flags.browser ?? 'chrome';
  if (!BROWSERS.includes(browser)) throw new Error(`--browser 只支持 ${BROWSERS.join(' / ')}`);

  const entries = await registry();
  const port = resolvePort(flags, entries, browser);

  // 目标端口上若已有 cdp-share，先判断归属，再决定认领、重启还是报冲突。
  if (await tcpOpen(port)) {
    const status = await portState(port);
    if (status.unauthorized) {
      throw new Error(`端口 ${port} 上的 cdp-share 需要令牌，无法接管；请用 --port 指定其他端口`);
    }
    if (status.running) {
      const owner = Object.keys(entries).find(key => Number(entries[key]) === port);
      if (owner && owner !== browser) {
        throw new Error(`端口 ${port} 已被 ${displayName(owner)} 代理占用，请为 ${displayName(browser)} 用 --port 指定其他端口`);
      }
      if (status.upstream?.connected) {
        entries[browser] = port;
        await saveRegistry(entries);
        console.log(`已运行，不用重复启动\n  ${onlineSummary(browser, port, status, false)}`);
        return;
      }
      // 进程还在但浏览器连接断了（浏览器重启过）：停掉重建。
      console.log(`${displayName(browser)} 代理在端口 ${port} 存活，但与浏览器的连接已断开，正在重启`);
      await runCdp(['stop', '--port', String(port)], 15000);
    } else {
      throw new Error(`端口 ${port} 被其他程序占用，请用 --port 指定其他端口`);
    }
  }

  const endpoint = await discover(browser);
  if (!endpoint) {
    throw new Error(
      `${displayName(browser)} 没有开启远程调试，找不到 DevToolsActivePort。\n` +
      `请在该浏览器地址栏打开 ${inspectUrl(browser)}，勾选「允许远程调试」，确认页面显示 Server running at 127.0.0.1，再重试。\n` +
      `注意：Chrome 与 Edge 是两个独立开关，需要分别开启。`,
    );
  }

  const remote = `ws://127.0.0.1:${endpoint.port}${endpoint.path}`;
  const args = ['start', '--port', String(port), '--token', 'auto', '--chrome', remote];
  // 默认不抢焦点：取材在后台标签页里完成，用户继续操作当前窗口不受影响。
  if (!flags.focus) args.push('--no-focus');

  const timeoutSec = Number(flags.timeout ?? 120);
  console.log(`正在启动 ${displayName(browser)} 取材代理：端口 ${port}，来源 ${endpoint.dir}`);
  console.log(`如果 ${displayName(browser)} 弹出「允许远程调试」，请点一次允许。`);
  const { code, output } = await runCdp(args, timeoutSec * 1000 + 5000);

  await mkdir(stateDir(), { recursive: true });
  // 日志含令牌，与 state 文件一样只给当前用户读。
  await writeFile(logFile(port), output + '\n', { mode: 0o600 });
  if (code !== 0) {
    const tail = output.split('\n').slice(-6).join('\n');
    throw new Error(`启动失败（退出码 ${code}）\n${tail}\n完整日志：${logFile(port)}`);
  }

  const status = await portState(port);
  entries[browser] = port;
  await saveRegistry(entries);
  console.log(`\n✔ ${onlineSummary(browser, port, status)}`);
}

async function cmdStop(flags) {
  const entries = await registry();
  const targets = [];
  if (flags.all) {
    for (const [browser, port] of Object.entries(entries)) targets.push({ browser, port: Number(port) });
  } else if (flags.port !== undefined) {
    const port = Number(flags.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`端口无效：${flags.port}`);
    targets.push({ browser: Object.keys(entries).find(key => Number(entries[key]) === port) ?? '', port });
  } else {
    const browser = flags.browser ?? 'chrome';
    if (!BROWSERS.includes(browser)) throw new Error(`--browser 只支持 ${BROWSERS.join(' / ')}`);
    const port = entries[browser] === undefined ? DEFAULT_PORTS[browser] : Number(entries[browser]);
    targets.push({ browser, port });
  }
  if (!targets.length) throw new Error('没有已登记的代理，可用 --port 直接指定');

  for (const { browser, port } of targets) {
    const status = await portState(port);
    if (!status.running) {
      console.log(`端口 ${port} 没有运行中的 cdp-share`);
    } else if (status.unauthorized) {
      console.log(`端口 ${port} 的 cdp-share 需要令牌，跳过`);
    } else {
      const { code, output } = await runCdp(['stop', '--port', String(port)], 15000);
      console.log(code === 0 ? `已关闭端口 ${port} 的代理${browser ? `（${displayName(browser)}）` : ''}` : output);
    }
    if (browser) delete entries[browser];
    else {
      for (const key of Object.keys(entries)) if (Number(entries[key]) === port) delete entries[key];
    }
    await rm(logFile(port), { force: true });
  }
  await saveRegistry(entries);
}

async function cmdStatus(flags) {
  const entries = await registry();
  const rows = [];
  if (flags.port !== undefined) {
    const port = Number(flags.port);
    rows.push({ browser: Object.keys(entries).find(key => Number(entries[key]) === port) ?? '', port });
  } else if (flags.browser) {
    const port = entries[flags.browser] ? Number(entries[flags.browser]) : DEFAULT_PORTS[flags.browser];
    rows.push({ browser: flags.browser, port });
  } else {
    for (const [browser, port] of Object.entries(entries)) rows.push({ browser, port: Number(port) });
    if (!rows.length) console.log('没有已登记的代理。用 start --browser chrome|edge 启动。');
  }

  let alive = 0;
  for (const { browser, port } of rows) {
    const status = await portState(port);
    if (status.running && status.upstream?.connected) alive += 1;
    let line;
    if (!status.running) line = `○ ${browser || '未知'}  端口 ${port}  未运行`;
    else if (status.unauthorized) line = `? ${browser || '未知'}  端口 ${port}  需要令牌`;
    else if (status.upstream?.connected) line = `● ${browser || '未知'}  端口 ${port}  已连接  ${status.upstream.url}`;
    else line = `▲ ${browser || '未知'}  端口 ${port}  进程存活但浏览器连接已断开`;
    console.log(line);
  }
  if (rows.length) console.log(`\n可用代理 ${alive}/${rows.length}`);
  if (rows.length && !alive) process.exitCode = 1;
}

async function main() {
  const [command = 'status', ...rest] = process.argv.slice(2);
  if (command === '--help' || command === '-h' || command === 'help') {
    console.log(USAGE);
    return;
  }
  if (Number(process.versions.node.split('.')[0]) < 22) throw new Error('需要 Node.js 22+');
  const { values } = parseArgs({ args: rest, options, allowPositionals: false });
  if (command === 'start') return cmdStart(values);
  if (command === 'stop') return cmdStop(values);
  if (command === 'status') return cmdStatus(values);
  throw new Error(`未知子命令：${command}\n\n${USAGE}`);
}

main().catch(error => {
  console.error(`操作失败：${error.message}`);
  process.exitCode = 1;
});
