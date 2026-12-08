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
 *   - data-src 相对本 HTML（惯例存 {html同目录}/screenshots/）；源图落盘是后续迭代的编辑源
 *   - 缺图 / 缺 end 是硬错误：该文件不写入，exit 1
 *
 * 用法（可混填文件与目录，目录递归收集 *.html）：
 *   node inject-assets.mjs path/to/index.html
 *   node inject-assets.mjs path/to/prototypes-dir/
 *
 * 行为：只替换标记之间的内容；幂等；mermaid 库优先取本 skill 的 vendor/
 * （随包分发），不存在时从 unpkg 下载缓存。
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

  if (refreshedBlocks.length > 0 && !hasBrokenBlock) {
    writeFileSync(htmlPath, html);
    const size = statSync(htmlPath).size;
    const sizeNote = refreshedBlocks.includes('mermaid') ? `（${(size / 1048576).toFixed(1)}MB）` : '';
    console.log(`✓ ${htmlPath} — 已刷新 [${refreshedBlocks.join(', ')}]${sizeNote}`);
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
