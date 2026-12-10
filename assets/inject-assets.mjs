#!/usr/bin/env node
/**
 * proto-draw 资产注入脚本 —— 自包含原型页的样式与截图单源刷新
 *
 * 原型 HTML 里用一对 HTML 标记注释包住注入块（放在 <head> 内）：
 *
 *   <!-- @proto-draw:theme:start -->
 *   <style> ...theme.css 注入内容... </style>
 *   <!-- @proto-draw:theme:end -->
 *
 * 支持七个块（各全文件唯一）：
 *   theme   → assets/theme.css        （主题 token，注入为 <style>）
 *   shared  → assets/shared.css       （原型组件类骨架，注入为 <style>）
 *   layout  → assets/app-layout.css   （两栏布局骨架，注入为 <style>）
 *   mermaid → assets/vendor/mermaid.min.js（渲染库，注入为 <script>）
 *   webtool → assets/vendor/proto-webtool.min.js（网页工具引擎，注入为 <script>）
 *   draw    → assets/proto-draw.js    （交互运行时，注入为 <script>）
 *   shot    → 原图截图 base64 内嵌（<img>；可出现多次，位置在 .pd-orig-img 容器内）
 *
 * 顺序约束：mermaid / webtool 必须在 draw 之前（后者依赖前者提供的全局能力）。
 *
 * shot 块（原图对照，可多次出现）：
 *   <!-- @proto-draw:shot:start data-src="screenshots/home.png" data-alt="主页现状截图" -->
 *   <!-- @proto-draw:shot:end -->
 *   - data-src 固定为相对路径 screenshots/xxx（截图只放 {workdir}/{slug}/screenshots/，slug 用中文需求名）；源图落盘是后续迭代的编辑源
 *   - 绝对路径、../ 逃逸、其他目录一律硬错误：该文件不写入，exit 1
 *   - 缺图 / 缺 end 是硬错误：该文件不写入，exit 1
 *
 * 用法（可混填文件与目录，目录递归收集 *.html）：
 *   node inject-assets.mjs path/to/index.html
 *   node inject-assets.mjs path/to/prototypes-dir/
 *
 * 行为：只替换标记之间的内容；幂等；mermaid 库优先取本 skill 的 vendor/
 * （随包分发），不存在时从 unpkg 下载缓存。
 *
 * 自愈：判定为 proto-draw 产物（含任一标记 / pd-stage 外壳 / webtool 按钮 /
 * pd-prd-source）时，缺失的六个标记块会按固定顺序自动补全后再注入，并对
 * 注入结果做完整性断言（六块必须全部回填，webtool 块内必须有 pd-webtool
 * 引擎定义）——避免漏写 webtool 标记导致「网页工具」静默不可用。
 */

import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const assetsDir = dirname(fileURLToPath(import.meta.url));

const MERMAID_VERSION = '11.17.2';
const MERMAID_URL = `https://unpkg.com/mermaid@${MERMAID_VERSION}/dist/mermaid.min.js`;
const MERMAID_PATH = join(assetsDir, 'vendor', 'mermaid.min.js');
const MERMAID_BANNER = `/*! mermaid v${MERMAID_VERSION} | MIT License | https://github.com/mermaid-js/mermaid */\n`;

const BLOCKS = [
  { name: 'theme',   assetFile: 'theme.css',             tag: 'style'  },
  { name: 'shared',  assetFile: 'shared.css',            tag: 'style'  },
  { name: 'layout',  assetFile: 'app-layout.css',        tag: 'style'  },
  { name: 'mermaid', assetFile: 'vendor/mermaid.min.js', tag: 'script', banner: MERMAID_BANNER },
  { name: 'webtool', assetFile: 'vendor/proto-webtool.min.js', tag: 'script' },
  { name: 'draw',    assetFile: 'proto-draw.js',         tag: 'script' },
];

const SHOT_START_RE = /<!--\s*@proto-draw:shot:start\s+([^>]*?)\s*-->/g;
const SHOT_END = '<!-- @proto-draw:shot:end -->';
const SHOT_MIME = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif',
};

/* shot 块处理：返回 { html, count, broken }。broken=true 时调用方不写入该文件。 */
function injectShots(htmlPath, html) {
  const baseDir = dirname(resolve(htmlPath));
  const replacements = [];
  let broken = false;
  let m;

  SHOT_START_RE.lastIndex = 0;
  while ((m = SHOT_START_RE.exec(html)) !== null) {
    const startTag = m[0];
    const attrs = m[1] || '';
    const srcMatch = attrs.match(/data-src="([^"]+)"/);
    const altMatch = attrs.match(/data-alt="([^"]*)"/);

    const startIndex = m.index + startTag.length;
    const endIndex = html.indexOf(SHOT_END, startIndex);
    if (endIndex === -1) {
      console.error(`✗ ${htmlPath}: shot 标记缺 end（${startTag.trim()}）`);
      broken = true;
      continue;
    }
    if (!srcMatch) {
      console.error(`✗ ${htmlPath}: shot 标记缺 data-src 属性（${startTag.trim()}）`);
      broken = true;
      continue;
    }

    const imgPath = resolve(baseDir, srcMatch[1]);
    /* 截图落盘纪律：data-src 只允许 screenshots/ 下的相对路径（{workdir}/{slug}/screenshots/） */
    const srcRaw = srcMatch[1].trim().replace(/\\/g, '/');
    if (!srcRaw.startsWith('screenshots/') || srcRaw.includes('..')) {
      console.error(`✗ ${htmlPath}: data-src 必须写成 screenshots/xxx（截图限定在 {workdir}/{slug}/screenshots/），当前为 ${srcMatch[1]}`);
      broken = true;
      continue;
    }
    const mime = SHOT_MIME[extname(imgPath).toLowerCase()];
    if (!mime) {
      console.error(`✗ ${htmlPath}: 不支持的截图格式 ${extname(imgPath) || '(无扩展名)'}，支持 ${Object.keys(SHOT_MIME).join(' / ')}（${imgPath}）`);
      broken = true;
      continue;
    }
    let buf;
    try {
      buf = readFileSync(imgPath);
    } catch {
      console.error(`✗ ${htmlPath}: 截图文件不存在 ${imgPath}（data-src="${srcMatch[1]}"）`);
      broken = true;
      continue;
    }

    const alt = altMatch ? altMatch[1].replace(/"/g, '&quot;') : '';
    /* 限制原图体积：> 600KB 拒绝并提示压缩（macOS: sips -Z 1600 -s format jpeg） */
    if (buf.length > 600 * 1024) {
      console.error(`✗ ${htmlPath}: 截图 ${srcMatch[1]} 为 ${(buf.length / 1048576).toFixed(1)}MB，超过 600KB 预算；先压缩（sips -Z 1600 -s format jpeg）再注入`);
      broken = true;
      continue;
    }
    const injected = `\n<img src="data:${mime};base64,${buf.toString('base64')}" alt="${alt}" />\n`;
    replacements.push({ startIndex, endIndex, injected });
  }

  /* 从后往前替换，避免索引位移 */
  for (let i = replacements.length - 1; i >= 0; i--) {
    const r = replacements[i];
    html = html.slice(0, r.startIndex) + r.injected + html.slice(r.endIndex);
  }
  return { html, count: replacements.length, broken };
}

/* 判定是否为 proto-draw 产物：含任一注入标记，或带页面外壳特征 */
const ARTIFACT_MARK = '@proto-draw:';
const ARTIFACT_RE = /class="pd-stage"|data-pd-webtool-btn|id="pd-prd-source"/;

function isProtoDrawArtifact(html) {
  return html.includes(ARTIFACT_MARK) || ARTIFACT_RE.test(html);
}

/* 缺失标记块自动补全：按 theme→shared→layout→mermaid→webtool→draw 固定顺序，
   逐个插到「顺序中下一个已存在块」之前；没有后继块时插到 </head> 之前。
   从后往前处理，保证补全后的相对顺序与 BLOCKS 一致。 */
function ensureBlockMarkers(html) {
  const added = [];
  for (let i = BLOCKS.length - 1; i >= 0; i--) {
    const name = BLOCKS[i].name;
    const startMarker = `<!-- @proto-draw:${name}:start -->`;
    const endMarker = `<!-- @proto-draw:${name}:end -->`;
    if (html.includes(startMarker)) continue;
    if (html.includes(endMarker)) {
      return { html, added, error: `发现孤立的 ${endMarker}（缺 start），先手工修复再注入` };
    }

    let anchor = -1;
    for (let j = i + 1; j < BLOCKS.length; j++) {
      const idx = html.indexOf(`<!-- @proto-draw:${BLOCKS[j].name}:start -->`);
      if (idx !== -1) { anchor = idx; break; }
    }
    if (anchor === -1) {
      /* 无后继块时优先落在页面自有 <style>/<link> 之前：骨架约定「注入块 → 自有样式」，
         排到自有样式之后会让 shared/layout 反过来覆盖页面定制。下界取最后一块的 end，避免插到已有块前面。 */
      const existingEnds = BLOCKS
        .map((b) => {
          const s = html.indexOf(`<!-- @proto-draw:${b.name}:start -->`);
          if (s === -1) return -1;
          return html.indexOf(`<!-- @proto-draw:${b.name}:end -->`, s);
        })
        .filter((n) => n !== -1);
      const from = existingEnds.length ? Math.max(...existingEnds) : 0;
      const rel = html.slice(from).search(/<style\b|<link\b[^>]*rel=["']?stylesheet/i);
      if (rel !== -1) anchor = from + rel;
    }
    if (anchor === -1) {
      const headEnd = html.search(/<\/head\s*>/i);
      if (headEnd !== -1) anchor = headEnd;
      else {
        const bodyStart = html.search(/<body\b/i);
        if (bodyStart !== -1) anchor = bodyStart;
        else return { html, added, error: '找不到 </head> 或 <body>，无法补全缺失的标记块' };
      }
    }
    html = html.slice(0, anchor) + `${startMarker}\n${endMarker}\n` + html.slice(anchor);
    added.unshift(name);
  }
  return { html, added, error: null };
}

function collectHtmlFiles(inputPaths) {
  const htmlFiles = [];
  const walk = (currentPath) => {
    const stats = statSync(currentPath);
    if (stats.isDirectory()) {
      for (const entry of readdirSync(currentPath)) {
        if (entry.startsWith('.')) continue;
        walk(join(currentPath, entry));
      }
    } else if (extname(currentPath).toLowerCase() === '.html') {
      htmlFiles.push(currentPath);
    }
  };
  for (const inputPath of inputPaths) walk(inputPath);
  return htmlFiles;
}

function injectOneFile(htmlPath) {
  let html = readFileSync(htmlPath, 'utf8');
  const refreshedBlocks = [];
  let hasBrokenBlock = false;

  /* 自愈：proto-draw 产物漏写标记块时先补全，避免该块被静默跳过（webtool 漏写会让「网页工具」不可用） */
  const isArtifact = isProtoDrawArtifact(html);
  let addedBlocks = [];
  if (isArtifact) {
    const fixed = ensureBlockMarkers(html);
    if (fixed.error) {
      console.error(`✗ ${htmlPath}: ${fixed.error}`);
      process.exitCode = 1;
      return;
    }
    html = fixed.html;
    addedBlocks = fixed.added;
    if (addedBlocks.length) console.log(`· ${htmlPath}: 补全缺失标记 [${addedBlocks.join(', ')}]`);
  }

  for (const block of BLOCKS) {
    const startMarker = `<!-- @proto-draw:${block.name}:start -->`;
    const endMarker = `<!-- @proto-draw:${block.name}:end -->`;

    const startIndex = html.indexOf(startMarker);
    if (startIndex === -1) continue;

    const endIndex = html.indexOf(endMarker, startIndex + startMarker.length);
    if (endIndex === -1) {
      console.error(`✗ ${htmlPath}: 找到 ${startMarker} 但缺少 ${endMarker}，跳过该块`);
      process.exitCode = 1;
      hasBrokenBlock = true;
      continue;
    }
    if (html.indexOf(startMarker, startIndex + startMarker.length) !== -1) {
      console.error(`✗ ${htmlPath}: ${startMarker} 出现多次，仅允许一处，跳过该块`);
      process.exitCode = 1;
      hasBrokenBlock = true;
      continue;
    }

    const assetPath = join(assetsDir, block.assetFile);
    if (!existsSync(assetPath)) {
      console.error(`✗ ${htmlPath}: 资产缺失 ${assetPath}`);
      process.exitCode = 1;
      hasBrokenBlock = true;
      continue;
    }
    const assetContent = readFileSync(assetPath, 'utf8');
    const body = (block.banner || '') + assetContent.replace(/\s*$/, '');
    const injected = `\n<${block.tag}>\n${body}\n</${block.tag}>\n`;
    html = html.slice(0, startIndex + startMarker.length) + injected + html.slice(endIndex);
    refreshedBlocks.push(block.name);
  }

  /* shot 块：原图 base64 内嵌（可多次出现） */
  const shotResult = injectShots(htmlPath, html);
  html = shotResult.html;
  if (shotResult.count > 0) refreshedBlocks.push(`shot×${shotResult.count}`);
  if (shotResult.broken) {
    hasBrokenBlock = true;
    process.exitCode = 1;
    console.error(`✗ ${htmlPath}: shot 块有错误，本文件未写入（修复后重跑）`);
  }

  /* 顺序校验：draw 依赖 mermaid / webtool，二者必须在前 */
  if (refreshedBlocks.includes('draw')) {
    if (!refreshedBlocks.includes('mermaid')) {
      console.error(`✗ ${htmlPath}: 有 draw 块但缺 mermaid 块，交互运行时无法启动（补一对 @proto-draw:mermaid 标记）`);
      process.exitCode = 1;
      hasBrokenBlock = true;
    } else {
      const mIdx = html.indexOf('<!-- @proto-draw:mermaid:start -->');
      const dIdx = html.indexOf('<!-- @proto-draw:draw:start -->');
      if (mIdx > dIdx) {
        console.error(`✗ ${htmlPath}: mermaid 块必须位于 draw 块之前（前者提供渲染库）`);
        process.exitCode = 1;
        hasBrokenBlock = true;
      }
    }
    if (refreshedBlocks.includes('webtool')) {
      const wIdx = html.indexOf('<!-- @proto-draw:webtool:start -->');
      const dIdx = html.indexOf('<!-- @proto-draw:draw:start -->');
      if (wIdx > dIdx) {
        console.error(`✗ ${htmlPath}: webtool 块必须位于 draw 块之前（运行时按需挂载 <pd-webtool>）`);
        process.exitCode = 1;
        hasBrokenBlock = true;
      }
    }
  }

  /* 完整性断言：产物必须六块齐全并全部回填，缺一块都算失败（webtool 缺失＝网页工具不可用） */
  if (isArtifact) {
    const notRefreshed = BLOCKS.filter((b) => !refreshedBlocks.includes(b.name)).map((b) => b.name);
    if (notRefreshed.length) {
      console.error(`✗ ${htmlPath}: 标记块未完成注入 [${notRefreshed.join(', ')}]，检查标记是否成对且未重复`);
      process.exitCode = 1;
      hasBrokenBlock = true;
    }
  }

  /* webtool 引擎自检：块内必须真的含有自定义元素定义，防止 vendor 损坏后运行时才暴露 */
  if (refreshedBlocks.includes('webtool')) {
    const ws = html.indexOf('<!-- @proto-draw:webtool:start -->');
    const we = html.indexOf('<!-- @proto-draw:webtool:end -->', ws);
    if (ws === -1 || we === -1 || !/define\(\s*["']pd-webtool["']/.test(html.slice(ws, we))) {
      console.error(`✗ ${htmlPath}: webtool 块内没有 pd-webtool 引擎定义——vendor/proto-webtool.min.js 可能损坏，重装 skill 资产`);
      process.exitCode = 1;
      hasBrokenBlock = true;
    }
  }

  if (refreshedBlocks.length > 0 && !hasBrokenBlock) {
    writeFileSync(htmlPath, html);
    const size = statSync(htmlPath).size;
    const sizeNote = refreshedBlocks.includes('mermaid') ? `（${(size / 1048576).toFixed(1)}MB）` : '';
    const fixNote = addedBlocks.length ? `，补全标记 [${addedBlocks.join(', ')}]` : '';
    console.log(`✓ ${htmlPath} — 已刷新 [${refreshedBlocks.join(', ')}]${sizeNote}${fixNote}`);
    if (addedBlocks.length) {
      console.warn(`  ⚠ 该 HTML 漏写了标记块（已自动补全）——下次严格复制 references/page-skeleton.md 的六对标记，避免样式/工具缺块`);
    }
  } else if (refreshedBlocks.length === 0 && !hasBrokenBlock) {
    console.log(`- ${htmlPath} — 无 @proto-draw 标记，跳过`);
  }
}

/* mermaid 库：优先用随包分发的 vendor；缺失时下载缓存 */
async function ensureMermaid() {
  if (existsSync(MERMAID_PATH)) return;
  console.log(`· vendor 缺失：下载 mermaid ${MERMAID_VERSION} → assets/vendor/mermaid.min.js`);
  const res = await fetch(MERMAID_URL);
  if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
  const buf = Buffer.from(await res.arrayBuffer());
  mkdirSync(dirname(MERMAID_PATH), { recursive: true });
  writeFileSync(MERMAID_PATH, buf);
  console.log(`· 已缓存 ${(buf.length / 1048576).toFixed(1)}MB，后续离线可用`);
}

const inputPaths = process.argv.slice(2);
if (inputPaths.length === 0) {
  console.error('用法: node inject-assets.mjs <html文件或目录> [...]');
  process.exit(1);
}

const htmlFiles = collectHtmlFiles(inputPaths);
if (htmlFiles.length === 0) {
  console.error('未找到任何 .html 文件');
  process.exit(1);
}

const needsMermaid = htmlFiles.some((f) => readFileSync(f, 'utf8').includes('@proto-draw:mermaid:start'));
if (needsMermaid) {
  try {
    await ensureMermaid();
  } catch (err) {
    console.error(`✗ 下载 mermaid 失败：${err.message}`);
    console.error('  可手动下载后放到 assets/vendor/mermaid.min.js：');
    console.error(`  curl -sL ${MERMAID_URL} -o assets/vendor/mermaid.min.js`);
    process.exit(1);
  }
}

for (const htmlFile of htmlFiles) injectOneFile(htmlFile);
