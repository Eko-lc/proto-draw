#!/usr/bin/env node
/**
 * validate.js — proto-draw 原型页静态校验
 *
 * 用法: node validate.js path/to/index.html
 *
 * 0 错误才可交付。校验项：
 *   E1  六对注入标记块（theme/shared/layout/mermaid/webtool/draw）成对且唯一；
 *       proto-draw 产物（含 pd-stage / webtool 按钮 / 任一标记）缺块即报错，
 *       非产物才降级为提示
 *   E2  mermaid 块位于 draw 块之前
 *   E3  shot 标记块成对、data-src 存在且只写 screenshots/xxx（截图限定在
 *       {workdir}/{slug}/screenshots/，拒绝绝对路径与 ../）、图片文件真实存在、已注入（非空 img）
 *   E4  站点 .pd-site：data-site 唯一，首站「需求说明-PRD」默认打开，后接 ≥1 个 proto 站
 *   E5  每个 proto 站内部有对应 .pd-doc.prd-panel-wrap[data-site] 功能概览，
 *       并以 .prd-panel 渲染；至少含「功能说明」一节
 *   E6  TOUR 数据（#pd-tour-data）从 PRD 开始，后接原型站且引用有效
 *   E7  #pd-prd-source 存在且非空
 *   E8  每个 .pd-flow-card 内有非空 script.pd-flow-source
 *   E9  内嵌 script 块文本不含未转义的 </script>（会提前截断）
 *   E11 流转指向（data-goto / mermaid click 锚点）指向真实站点
 *   E12 原型单元结构：.pd-proto-stack + .proto-with-prd，macOS / mobile 原型直接展示；
 *       禁止旧版 .pd-canvas / .pd-canvas-inner / 缩放拖拽控件
 *   E13 功能概览联动指向：功能概览 li[data-target] 的 key 在原型内有挂点（data-comp=key
 *       或 data-change=N→change-N）
 *   E14 双保存入口：data-pd-save-original / data-pd-save-as 各恰好 1 个，
 *       按钮文字（保存到原件 / 另存为）与 title 快捷键提示符合约定
 *   E15 网页工具：按钮与 webtool 注入块成对；静态 HTML 无工具运行时残留
 *   E16 改版站改动标注：有原图（未标 data-orig-mode="copy"）或 data-revise 的站必须有改动标注；
 *       站内编号 1..N 连续；挂点↔「改动 N」条目一一对应；data-change-kind 限 add/mod/del
 *   W1  有 .pd-orig-img 但 section 标题行缺 [data-pd-orig-btn]（原图无法展开）→ 按错误处理
 *   W2  原型站缺直接使用的 .macos-window（提示是否忘了画原型）
 *   W3  mermaid 源码疑似含 classDef/style 写死颜色（换肤不跟随，仅提示）
 *   W4  左栏收缩按钮（data-pd-tree-collapse/expand 两钮）缺失或重复（仅提示）
 *   W5  内联脚本里硬编码了用户可见文案（弹窗 / 提示 / 拼接句）——双击改不到、保存不更新，
 *       应写进 #pd-copy 并用 pdCopy(key, vars) 读取（仅提示）
 */

import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';

const file = process.argv[2];
if (!file) {
  console.error('用法: node validate.js path/to/index.html');
  process.exit(1);
}
const htmlPath = resolve(file);
if (!existsSync(htmlPath)) {
  console.error(`✗ 文件不存在: ${htmlPath}`);
  process.exit(1);
}
const html = readFileSync(htmlPath, 'utf8');
const baseDir = dirname(htmlPath);

let errors = 0;
let warnings = 0;
const err = (msg) => { console.error(`  ✗ ${msg}`); errors++; };
const warn = (msg) => { console.warn(`  ⚠ ${msg}`); warnings++; };
const countClass = (markup, name) => Array.from(markup.matchAll(/\sclass="([^"]*)"/g))
  .filter(([, classes]) => classes.split(/\s+/).includes(name)).length;

/* ---------- E1/E2 注入标记块 ---------- */
console.log('▸ 注入标记块');
const BLOCKS = ['theme', 'shared', 'layout', 'mermaid', 'webtool', 'draw'];
const marks = {};
for (const name of BLOCKS) {
  const s = html.split(`<!-- @proto-draw:${name}:start -->`).length - 1;
  const e = html.split(`<!-- @proto-draw:${name}:end -->`).length - 1;
  marks[name] = { s, e };
  if (s === 0 && e === 0) continue; /* 未注入也允许（提醒） */
  if (s !== 1 || e !== 1) err(`@proto-draw:${name} 标记 start×${s} end×${e}，必须各恰好 1 处`);
  else if (s === 1 && e === 1) {
    /* 块内是否已回填（非空） */
    const startIdx = html.indexOf(`<!-- @proto-draw:${name}:start -->`);
    const endIdx = html.indexOf(`<!-- @proto-draw:${name}:end -->`, startIdx);
    const inner = html.slice(startIdx, endIdx);
    if (name !== 'mermaid' && inner.replace(/<!--|-->|\s/g, '').length === 0) {
      err(`@proto-draw:${name} 标记块为空——尚未跑 inject-assets.mjs`);
    }
    if (name === 'mermaid' && !inner.includes('mermaid')) {
      err(`@proto-draw:mermaid 标记块为空——尚未跑 inject-assets.mjs`);
    }
  }
}
if (marks.draw.s > 0 && marks.mermaid.s > 0) {
  const mIdx = html.indexOf('<!-- @proto-draw:mermaid:start -->');
  const dIdx = html.indexOf('<!-- @proto-draw:draw:start -->');
  if (mIdx > dIdx) err('mermaid 块必须位于 draw 块之前');
}
const missing = BLOCKS.filter((n) => marks[n].s === 0);
if (missing.length) {
  /* 产物外壳在但缺块 → 硬错误：webtool 缺块会让「网页工具」点击即报资源未注入 */
  const isArtifact = /class="pd-stage"|data-pd-webtool-btn|id="pd-prd-source"/.test(html);
  if (isArtifact) {
    err(`缺注入标记块：${missing.join(' / ')}——proto-draw 产物六块必须齐全；跑 inject-assets.mjs 会自动补全并注入`);
  } else {
    warn(`未发现标记块：${missing.join(' / ')}（未注入或非本 skill 产物）`);
  }
}

/* ---------- E3 shot 块 ---------- */
console.log('▸ 原图截图块');
const shotRe = /<!--\s*@proto-draw:shot:start\s+([^>]*?)\s*-->/g;
const shotEnd = '<!-- @proto-draw:shot:end -->';
let shotCount = 0;
let m2;
while ((m2 = shotRe.exec(html)) !== null) {
  shotCount++;
  const attrs = m2[1] || '';
  const src = (attrs.match(/data-src="([^"]+)"/) || [])[1];
  if (!src) { err('shot 标记缺 data-src'); continue; }
  /* 截图落盘纪律：只允许 screenshots/ 下的相对路径（{workdir}/{slug}/screenshots/） */
  const srcNorm = src.trim().replace(/\\/g, '/');
  if (!srcNorm.startsWith('screenshots/') || srcNorm.includes('..')) {
    err(`截图必须在 {workdir}/{slug}/screenshots/ 下，data-src 只写 screenshots/xxx：${src}`);
    continue;
  }
  const endIdx = html.indexOf(shotEnd, m2.index + m2[0].length);
  if (endIdx === -1) { err(`shot 标记（${src}）缺 end 标记`); continue; }
  const inner = html.slice(m2.index + m2[0].length, endIdx);
  if (inner.includes('src="data:image')) continue; /* 已注入自包含：源图仅刷新注入时才需要，产物可独立分发 */
  if (!existsSync(resolve(baseDir, src))) err(`截图文件不存在: ${src}（尚未注入 base64，跑 inject-assets.mjs）`);
}
/* 已注入但标记被破坏的兜底：data URI 图数量 */
const dataImgCount = (html.match(/src="data:image\/[^"]+"/g) || []).length;
if (shotCount === 0 && dataImgCount === 0) {
  /* 无截图是合法的（没有原图对照的需求） */
}

/* ---------- E4 站点 ---------- */
console.log('▸ 站点结构');
const sites = [];
const sections = [];
/* 允许原型内的语义 section，略过注释和原始文本元素以免将源码当成页面结构。 */
const sectionRe = /<!--[\s\S]*?-->|<(script|style|textarea|title)\b[^>]*>[\s\S]*?<\/\1\s*>|(?<section><\/?section\b(?:[^>"']|"[^"]*"|'[^']*')*>)/gi;
for (const match of html.matchAll(sectionRe)) {
  const tag = match.groups.section;
  if (!tag) continue;
  if (tag.startsWith('</')) {
    const entry = sections.pop();
    if (entry) entry.block = html.slice(entry.start, match.index + tag.length);
    continue;
  }
  const classes = tag.match(/\sclass="([^"]*)"/)?.[1].split(/\s+/) ?? [];
  sections.push(null);
  if (!classes.includes('pd-site')) continue;
  const domId = (tag.match(/\sid="([^"]*)"/) || [])[1];
  const id = (tag.match(/data-site="([^"]*)"/) || [])[1];
  const type = (tag.match(/data-type="([^"]*)"/) || [])[1];
  const title = (tag.match(/data-title="([^"]*)"/) || [])[1] || '';
  const device = (tag.match(/data-device="([^"]*)"/) || [])[1] || 'desktop';
  if (!id) { err('存在无 data-site 的 .pd-site'); continue; }
  const site = { id, domId, type, title, device, active: classes.includes('active'), start: match.index };
  sections[sections.length - 1] = site;
  sites.push(site);
}
const ids = sites.map((s) => s.id);
const dupIds = ids.filter((id, i) => ids.indexOf(id) !== i);
if (dupIds.length) err(`data-site 重复: ${[...new Set(dupIds)].join(', ')}`);
if (ids.length === 0) err('没有任何 .pd-site 站点');
const validTypes = ['prd', 'proto'];
sites.forEach((s) => {
  if (!validTypes.includes(s.type)) err(`站点 ${s.id} 的 data-type「${s.type}」不在 ${validTypes.join('/')} 中`);
  if (!s.title) warn(`站点 ${s.id} 缺 data-title（左栏树将显示 id）`);
  if (s.type === 'proto' && !['desktop', 'mobile'].includes(s.device)) {
    err(`原型站 ${s.id} 的 data-device「${s.device}」不合法，仅支持 desktop/mobile`);
  }
});
const prdCount = sites.filter((s) => s.type === 'prd').length;
const protoCount = sites.filter((s) => s.type === 'proto').length;
if (prdCount !== 1) err(`PRD 站（prd）必须恰好 1 个，当前 ${prdCount} 个`);
if (protoCount < 1) err('至少需要 1 个原型图站（proto）');
const firstSite = sites[0];
if (firstSite?.type !== 'prd' || firstSite.id !== 'prd' || firstSite.domId !== 'site-prd') {
  err('首站必须是 id="site-prd"、data-site="prd" 的 PRD 站');
} else {
  if (firstSite.title !== '需求说明-PRD') err('PRD 导航必须命名为「需求说明-PRD」');
  if (!firstSite.active || sites.slice(1).some((s) => s.active)) err('默认只打开「需求说明-PRD」');
}

/* ---------- E5 同页功能概览 ---------- */
console.log('▸ 同页功能概览');
sites.filter((s) => s.type === 'proto').forEach((s) => {
  const block = s.block;
  if (!block) { err(`找不到原型站 ${s.id} 的完整 section 块`); return; }
  const docsInBlock = block.match(/<aside\b[^>]*class="[^"]*pd-doc[^"]*prd-panel-wrap[^"]*"[^>]*data-site="([^"]*)"[^>]*>/g) || [];
  if (docsInBlock.length !== 1) err(`原型站 ${s.id} 必须恰好有 1 个同页 .pd-doc.prd-panel-wrap，当前 ${docsInBlock.length} 个`);
  else if (!docsInBlock[0].includes(`data-site="${s.id}"`)) err(`原型站 ${s.id} 的同页功能概览 data-site 不匹配`);
  if (!block.includes('class="prd-panel"')) err(`原型站 ${s.id} 的功能概览缺 .prd-panel（需沿用 proto-gen 骨架）`);
  if (!block.includes('功能说明')) err(`原型站 ${s.id} 的同页功能概览缺「功能说明」分节（必要项）`);
});
if (/\bclass="[^"]*pd-docs\b/.test(html)) err('检测到旧版全页右栏 .pd-docs；本版说明必须放进对应原型站');

/* ---------- E6 TOUR 数据 ---------- */
console.log('▸ 导览数据');
const tourMatch = html.match(/<script[^>]*id="pd-tour-data"[^>]*>([\s\S]*?)<\/script>/);
if (!tourMatch) {
  err('缺 #pd-tour-data（TOUR 导览数据块）');
} else {
  const raw = tourMatch[1].trim().replace(/^\s*\n/, '');
  let stops = null;
  try { stops = JSON.parse(raw); } catch (e) { err(`TOUR JSON 解析失败: ${e.message}`); }
  if (Array.isArray(stops)) {
    if (stops.length < 2) err(`TOUR 至少 2 站，当前 ${stops.length}`);
    stops.forEach((st, i) => {
      if (!st?.site || !ids.includes(st.site)) err(`tour[${i}] 的 site「${st?.site}」不是已有站点`);
      if (!st?.sl || !st.title || !st.text) err(`tour[${i}] 缺 sl/title/text`);
    });
    if (stops[0]?.site !== 'prd' || stops.slice(1).some((st) => st?.site === 'prd')) {
      err('TOUR 首站必须是「需求说明-PRD」，后续按业务流程访问原型站');
    }
  } else if (stops !== null) {
    err('TOUR 数据必须是数组');
  }
}

/* ---------- E7 PRD 源码 ---------- */
console.log('▸ PRD 源码块');
const prdMatch = html.match(/<script[^>]*id="pd-prd-source"[^>]*>([\s\S]*?)<\/script>/);
if (!prdMatch) err('缺 #pd-prd-source（PRD markdown 源码块）');
else if (prdMatch[1].trim().length < 50) err('#pd-prd-source 内容过短（应内嵌完整 PRD.md）');

/* ---------- E8 flow-card 源码 ---------- */
console.log('▸ mermaid 图卡');
const flowCards = html.match(/<figure[^>]*pd-flow-card[\s\S]*?<\/figure>/g) || [];
flowCards.forEach((card, i) => {
  const srcMatch = card.match(/<script[^>]*pd-flow-source[^>]*>([\s\S]*?)<\/script>/);
  if (!srcMatch) err(`第 ${i + 1} 张图卡缺 script.pd-flow-source（编辑与保存的唯一数据源）`);
  else if (srcMatch[1].trim().length < 10) err(`第 ${i + 1} 张图卡源码为空`);
});

/* ---------- E9 script 块转义 ---------- */
console.log('▸ script 块转义');
const plainScripts = html.match(/<script[^>]*type="text\/(?:plain|application\/json)"[^>]*>([\s\S]*?)<\/script>/g) || [];
plainScripts.forEach((blk, i) => {
  const inner = blk.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '');
  if (/<\/script/i.test(inner)) err(`第 ${i + 1} 个数据 script 块含未转义的 </script>（会被 HTML 提前截断）`);
});

/* ---------- E10 script 标签配对（防裸闭合序列截断） ----------
 * HTML 解析器在 script data 中遇到裸闭合序列（哪怕在 JS 注释/字符串里）都会提前闭合标签，
 * 导致整段 JS 被截断、页面静默失效。注入的内联脚本绝不允许出现该序列（转义形态 <\/script 安全） */
console.log('▸ script 标签配对');
const scriptOpenCount = (html.match(/<script[\s>]/g) || []).length;
const scriptCloseCount = (html.match(/<\/script>/g) || []).length;
if (scriptOpenCount !== scriptCloseCount) {
  err(`内联 script 开标签 ${scriptOpenCount} 个 / 闭合 ${scriptCloseCount} 个不配对——极可能有裸闭合序列藏在注释或字符串里截断了 JS（搜索注入资产中的该序列）`);
}

/* ---------- E11 流转指向完整性（data-goto / mermaid click 锚点） ----------
 * 注意：注入的 JS 里选择器写作 [data-goto]（无等号引号形态），本正则带 ="，只匹配 HTML 属性 */
console.log('▸ 流转指向');
const gotoRe = /data-goto="([^"]+)"/g;
let gotoCount = 0;
let gm;
while ((gm = gotoRe.exec(html)) !== null) {
  gotoCount++;
  if (!ids.includes(gm[1])) err(`data-goto「${gm[1]}」指向不存在的站点（可用：${ids.join(' / ')}）`);
}
const clickRe = /click\s+\w+\s+"#site-([\w-]+)"/g;
let clickCount = 0;
let cm;
while ((cm = clickRe.exec(html)) !== null) {
  clickCount++;
  if (!ids.includes(cm[1])) err(`mermaid click 锚点 #site-${cm[1]} 指向不存在的站点`);
}
if (protoCount > 1 && gotoCount === 0) {
  warn('多站原型无任何 data-goto 流转埋点——分叉/页面流转在原型图内不可点，建议给关键按钮埋 data-goto');
}

/* ---------- E12 proto-gen 原型单元结构 ---------- */
console.log('▸ proto-gen 原型单元');
if (/<header\b[^>]*class="[^"]*pd-header\b/.test(html) || /<nav\b[^>]*class="[^"]*proto-nav\b/.test(html)) {
  err('检测到旧版全局顶部导航 .pd-header/.proto-nav；本版只保留左侧导航 + 右侧内容');
}
sites.filter((s) => s.type === 'proto').forEach((s) => {
  const block = s.block;
  if (!block) return; /* E5 已报 */
  if ((block.match(/class="pd-proto-stack"/g) || []).length !== 1) {
    err(`原型站 ${s.id} 必须恰好有 1 个 .pd-proto-stack`);
  }
  if ((block.match(/class="pd-proto-meta"/g) || []).length !== 1) {
    err(`原型站 ${s.id} 必须恰好有 1 个 .pd-proto-meta（section-label + 操作）`);
  }
  if (!countClass(block, 'section-label')) err(`原型站 ${s.id} 缺 proto-gen 的 .section-label`);
  if ((block.match(/class="proto-with-prd"/g) || []).length !== 1) {
    err(`原型站 ${s.id} 必须恰好有 1 个 .proto-with-prd（macOS 原型 + 功能概览）`);
  }
  if (s.device === 'mobile') {
    if (!/class="[^"]*mobile-frame/.test(block)) err(`移动原型站 ${s.id} 缺 .mobile-frame`);
    if (!/class="[^"]*mobile-statusbar/.test(block)) err(`移动原型站 ${s.id} 缺 .mobile-statusbar`);
    if (!/class="[^"]*mobile-screen/.test(block)) err(`移动原型站 ${s.id} 缺 .mobile-screen`);
    if (!/class="[^"]*mobile-content/.test(block)) err(`移动原型站 ${s.id} 缺 .mobile-content 滚动内容区`);
  } else if (!/class="[^"]*macos-window/.test(block)) {
    err(`桌面原型站 ${s.id} 缺 .macos-window`);
  } else if (!/class="[^"]*app-main/.test(block)) {
    err(`桌面原型站 ${s.id} 缺 .app-main 滚动内容区`);
  }
  if (/class="[^"]*pd-canvas(?:\s|"|-)/.test(block)) err(`原型站 ${s.id} 仍套有自定义画布；原型必须直接放进 .proto-with-prd`);
  if (/data-pd-z=|class="[^"]*pd-zval/.test(block)) err(`原型站 ${s.id} 仍含缩放/适配控件；原型使用自然尺寸`);
});

/* ---------- E13 功能概览联动指向（data-comp / data-change ↔ data-target） ---------- */
console.log('▸ 功能概览联动');
const compKeys = new Set();
let ck;
const compAttrRe = /data-comp="([^"]+)"/g;
while ((ck = compAttrRe.exec(html)) !== null) compKeys.add(ck[1]);
const changeAttrRe = /data-change="([^"]+)"/g;
const changeNums = new Set();
while ((ck = changeAttrRe.exec(html)) !== null) {
  if (!/^\d+$/.test(ck[1])) { err(`data-change 值「${ck[1]}」必须是纯编号数字（徽章 attr 直显 + key 归一 change-N）`); continue; }
  changeNums.add(ck[1]);
  compKeys.add('change-' + ck[1]);
}
const targetRe = /data-target="([^"]+)"/g;
let tk;
let targetCount = 0;
while ((tk = targetRe.exec(html)) !== null) {
  targetCount++;
  tk[1].split(',').map((k) => k.trim()).filter(Boolean).forEach((k) => {
    /* 改动标注的 change-N 按站 scope 由 E16 判定（跨站可重号，全局 compKeys 会误判） */
    if (/^change-\d+$/.test(k)) return;
    if (!compKeys.has(k)) err(`功能概览条目 data-target「${k}」在原型内无挂点（data-comp="${k}" 或 data-change 对应 change-N）`);
  });
}
/* 修改点必须配说明，否则无法联动（按站 scope 由 E16 逐站判定；此处仅收集 key） */
if (compKeys.size === 0 && targetCount === 0) {
  /* 两边都没有：不强制（简单需求可不标联动），不算错误 */
}

/* ---------- E16 改版站改动标注（data-change / data-change-kind） ----------
 * 「有原图或已有功能页面」的站必须逐个新增/修改/删除元素挂标注，否则评审看不出改了什么。
 * 改版站判定：有 .pd-orig-img 且未标 data-orig-mode="copy"；或 section 上标了 data-revise。
 * 站点 scope：每站编号从 1 连续递增，跨站可重号。 */
console.log('▸ 改动标注');
const CHANGE_KINDS = ['add', 'mod', 'del'];
sites.filter((s) => s.type === 'proto').forEach((s) => {
  const block = s.block;
  if (!block) return;
  const tag = (block.match(/<section\b[^>]*>/) || [''])[0];
  const origMode = (tag.match(/data-orig-mode="([^"]*)"/) || [])[1] || 'revise';
  const hasOrig = /class="[^"]*pd-orig-img/.test(block);
  const isRevise = hasOrig ? origMode !== 'copy' : /\sdata-revise(?=[\s=>])/.test(tag);

  /* 元素挂点（标签级配对，避免属性串行） */
  const markTags = [...block.matchAll(/<[a-zA-Z][\w-]*\b[^>]*\bdata-change="([^"]*)"[^>]*>/g)];
  const markNums = new Set();
  markTags.forEach(([fullTag, val]) => {
    if (!/^\d+$/.test(val)) {
      err(`站点 ${s.id} 的 data-change「${val}」必须是纯编号数字（徽章直显 + key 归一 change-N）`);
      return;
    }
    markNums.add(val);
    const kind = (fullTag.match(/data-change-kind="([^"]*)"/) || [])[1];
    if (kind && !CHANGE_KINDS.includes(kind)) {
      err(`站点 ${s.id} 改动 ${val} 的 data-change-kind「${kind}」不合法，仅支持 ${CHANGE_KINDS.join('/')}`);
    }
  });
  /* kind 误挂（无 data-change） */
  [...block.matchAll(/<[a-zA-Z][\w-]*\b[^>]*\bdata-change-kind="[^"]*"[^>]*>/g)].forEach(([fullTag]) => {
    if (!/\bdata-change="/.test(fullTag)) warn(`站点 ${s.id} 有元素挂了 data-change-kind 但缺 data-change 编号`);
  });

  /* 条目（li 级）：change-N → 是否删除类 */
  const targetNums = new Map();
  [...block.matchAll(/<li\b([^>]*)>([\s\S]*?)<\/li>/g)].forEach(([, attrs, inner]) => {
    const targets = (attrs.match(/data-target="([^"]*)"/) || [])[1];
    if (!targets) return;
    const kindAttr = (attrs.match(/data-change-kind="([^"]*)"/) || [])[1];
    const text = inner.replace(/<[^>]+>/g, '').replace(/\s+/g, '');
    targets.split(',').map((k) => k.trim()).forEach((k) => {
      const m = k.match(/^change-(\d+)$/);
      if (!m) return;
      targetNums.set(m[1], { del: kindAttr === 'del' || /^改动\d+[·:]?删除/.test(text) });
    });
  });

  if (isRevise && markNums.size === 0 && targetNums.size === 0) {
    err(`改版站 ${s.id} 没有任何改动标注——逐个新增/修改/删除元素挂 data-change，并在同页功能概览写「改动 N · 新增/修改/删除 {元素}」（见 references/original-shot.md）`);
    return;
  }
  if (!markNums.size && !targetNums.size) return;

  /* 编号占位：1..max 连续，不留空洞 */
  const space = new Set([...markNums, ...targetNums.keys()]);
  const max = Math.max(...[...space].map(Number));
  for (let i = 1; i <= max; i++) {
    if (!space.has(String(i))) err(`站点 ${s.id} 改动编号不连续：缺 change-${i}（现有 ${[...space].sort((a, b) => a - b).join('/')}）`);
  }
  /* 挂点 → 必须有说明条目 */
  markNums.forEach((n) => {
    if (!targetNums.has(n)) {
      err(`站点 ${s.id} 改动 ${n} 在原型上有挂点，但功能概览无对应条目（写 data-target="change-${n}"）`);
    }
  });
  /* 说明条目 → 必须有挂点（删除类可只写说明，提示补挂点更佳） */
  targetNums.forEach((info, n) => {
    if (markNums.has(n)) return;
    if (info.del) warn(`站点 ${s.id} 改动 ${n} 为删除类、图上无挂点——建议在被删除元素的位置容器上挂 data-change="${n}" data-change-kind="del" 圈出删除位置`);
    else err(`站点 ${s.id} 功能概览条目 change-${n} 在原型内无挂点（data-change="${n}"）`);
  });
  /* 有标注但站点未声明改版：补 data-revise / 原图，避免后续维护看不懂为何在改 */
  if (!isRevise && markNums.size) {
    warn(`站点 ${s.id} 有改动标注但不是改版站（无原图、未标 data-revise）——补 section 的 data-revise 或原图截图`);
  }
  /* 有标注但缺收起按钮：无法在评审时看干净画面 */
  if (markNums.size && !/data-pd-changes(?=[\s=>])/.test(block)) {
    warn(`站点 ${s.id} 有改动标注但标题行缺「✎ 改动」按钮（data-pd-changes）——无法临时收起标注`);
  }
  /* 改版站零改动标注的兜底提示：有原图但标了 copy 模式而实际改了东西 */
  if (hasOrig && origMode === 'copy' && markNums.size) {
    warn(`站点 ${s.id} 标了 data-orig-mode="copy"（复刻无改动）却挂有改动标注——二者语义冲突`);
  }
});

/* ---------- W1/W2 原图按钮与原型本体 ---------- */
console.log('▸ 原型完整性');
/* 注意：校验跑在注入后的 HTML 上，选择器字符串会出现在注入的 JS 里——
 * 统计一律用 HTML 专属模式（class=），不用裸 data-* 属性名 */
const origImgOnly = countClass(html, 'pd-orig-img');
const origBtnOnly = countClass(html, 'pd-orig-btn');
if (origImgOnly !== origBtnOnly) {
  if (origImgOnly > origBtnOnly) err(`有 ${origImgOnly} 处 .pd-orig-img 但只有 ${origBtnOnly} 个原图按钮——缺按钮则截图无法展开`);
  else warn(`原图按钮（${origBtnOnly}）多于截图（${origImgOnly}）——无截图的站应整块不写（按钮+截图都不写）`);
}
const winCount = (html.match(/class="[^"]*macos-window/g) || []).length;
const mobileCount = (html.match(/class="[^"]*mobile-frame/g) || []).length;
const protoSites = sites.filter((s) => s.type === 'proto').length;
if (protoSites > 0 && winCount + mobileCount === 0) warn('原型站内没有任何 .macos-window / .mobile-frame——确认不是忘了画原型本体');

/* ---------- W3 mermaid 写死颜色 ---------- */
const flowSources = html.match(/<script[^>]*pd-flow-source[^>]*>([\s\S]*?)<\/script>/g) || [];
const prdDiagrams = Array.from((prdMatch?.[1] || '').matchAll(/^```mermaid[^\S\n]*\n([\s\S]*?)^```[^\S\n]*$/gm), ([, source]) => source);
flowSources.concat(prdDiagrams).forEach((src, i) => {
  if (/classDef|style\s+\w+\s+fill/i.test(src)) warn(`第 ${i + 1} 张 mermaid 源码含 classDef/style 颜色——运行时按主题 token 注入配色，写死颜色换肤不跟随`);
});

/* ---------- W4 左栏收缩按钮 ---------- */
console.log('▸ 左栏收缩');
/* HTML 属性形态：名字后跟空白/=/>（注入 JS 里选择器是 [name] 带 ]，不会误判） */
const SIDE_BTNS = [
  ['data-pd-tree-collapse', '左栏收起'],
  ['data-pd-tree-expand', '左栏展开'],
];
for (const [attr, label] of SIDE_BTNS) {
  const n = (html.match(new RegExp(attr + '(?=[\\s=>])', 'g')) || []).length;
  if (n === 0) warn(`缺 [${attr}]（${label}）按钮——侧栏收缩功能不完整，骨架见 page-skeleton.md`);
  else if (n > 1) warn(`[${attr}] 出现 ${n} 次——应恰好 1 个`);
}

/* ---------- W5 动态文案硬编码 ---------- */
console.log('▸ 动态文案');
/* 注入块里的运行时与第三方库自带大量中文，先整块剔掉，只看作者写的脚本 */
const authorHtml = html.replace(
  /<!--\s*@proto-draw:[\w-]+:start[^>]*-->[\s\S]*?<!--\s*@proto-draw:[\w-]+:end\s*-->/g,
  '',
);
const authorScripts = Array.from(authorHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g))
  .filter(([, attrs]) => !/\bsrc\s*=/.test(attrs)
    && !/type\s*=\s*["'](?:application\/json|text\/plain)["']/.test(attrs)
    && !/pd-flow-source/.test(attrs));

const HARD_COPY_RES = [
  /\b(?:text|title|desc|message|content|tip|toast|label)\s*:\s*(['"])([^'"]*[\u4e00-\u9fa5][^'"]*)\1/g,
  /\b(?:confirm|alert|tip|toast|notify)\s*\(\s*(['"])([^'"]*[\u4e00-\u9fa5][^'"]*)\1/g,
];
const hardCopyHits = [];
for (const [, , body] of authorScripts) {
  for (const line of body.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || /^(\/\/|\/\*|\*)/.test(trimmed)) continue;
    /* 先抹掉已走锚点的调用，避免同一行有 pdCopy 就整行放过 */
    const scanned = trimmed.replace(/pdCopy\([^)]*\)/g, '');
    for (const re of HARD_COPY_RES) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(scanned)) !== null) {
        /* 过短的串多是状态值（'通过' / '完成'），不当作文案 */
        if (m[2].length >= 4) hardCopyHits.push(m[2]);
      }
    }
  }
}
if (hardCopyHits.length) {
  const sample = hardCopyHits[0].length > 18 ? `${hardCopyHits[0].slice(0, 18)}…` : hardCopyHits[0];
  warn(`内联脚本里有 ${hardCopyHits.length} 处用户可见文案硬编码（如「${sample}」）——双击改不到、保存也不更新；写进 #pd-copy，脚本改用 pdCopy(key, vars) 读取`);
}
/* key 重复会让 pdCopy 静默取到第一条，文案张冠李戴 */
const copyKeyList = Array.from(authorHtml.matchAll(/data-copy="([^"]+)"/g), ([, k]) => k);
const dupCopyKeys = [...new Set(copyKeyList.filter((k, i) => copyKeyList.indexOf(k) !== i))];
if (dupCopyKeys.length) {
  warn(`#pd-copy 里 data-copy key 重复：${dupCopyKeys.join(' / ')}——pdCopy 只取第一条，改名保证全局唯一`);
}

/* ---------- E14 双保存入口 ---------- */
console.log('▸ 双保存入口');
/* 按钮文字是给评审人看的约定文案：漂移就提示，避免骨架与脚本/文档各说各话 */
for (const [attr, label, hotkey] of [
  ['data-pd-save-original', '保存到原件', '⌘/Ctrl+S'],
  ['data-pd-save-as', '另存为', '⇧⌘/Ctrl+S'],
]) {
  const n = (html.match(new RegExp(attr + '(?=[\\s=>])', 'g')) || []).length;
  if (n !== 1) {
    err(`[${attr}]（${label}）必须恰好 1 个，当前 ${n} 个`);
    continue;
  }
  const tag = html.match(new RegExp(`<button\\b[^>]*${attr}[^>]*>([\\s\\S]*?)<\\/button>`, 'i'));
  if (!tag) {
    err(`[${attr}]（${label}）不在 <button> 内——左栏保存入口必须是按钮`);
    continue;
  }
  const text = tag[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  if (!text.includes(label)) {
    warn(`[${attr}] 按钮文字为「${text}」，约定为「${label}」——按 page-skeleton.md 对齐文案`);
  }
  const attrs = tag[0].slice(0, tag[0].indexOf('>'));
  if (!/\stitle=/.test(attrs)) warn(`[${attr}] 按钮缺 title 快捷键提示（${hotkey}）`);
  else if (!attrs.includes(hotkey)) warn(`[${attr}] 按钮 title 应含快捷键提示（${hotkey}）`);
}
if (/data-pd-save(?!-)(?=[\s=>])/.test(html)) {
  warn('检测到旧版单一 data-pd-save 按钮——请拆成保存到原件 / 另存为');
}

/* ---------- E15 网页工具 ---------- */
console.log('▸ 网页工具');
const hasWebToolBtn = /data-pd-webtool-btn(?=[\s=>])/.test(html);
const hasWebToolBlock = marks.webtool && marks.webtool.s === 1;
if (hasWebToolBtn && !hasWebToolBlock) {
  err('有 [data-pd-webtool-btn] 但缺 @proto-draw:webtool 标记块——「网页工具」会点不开；跑 inject-assets.mjs 自动补全并回填引擎');
}
if (!hasWebToolBtn && hasWebToolBlock) {
  warn('有 webtool 注入块但缺 [data-pd-webtool-btn] 按钮——旧原型可忽略');
}
/* 只检查真实标记，忽略 script 内的 bundle 字符串（模板里有 visbug-* 标签） */
const htmlMarkup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
if (/<pd-webtool[\s>]/.test(htmlMarkup)) {
  err('静态 HTML 残留 <pd-webtool> 运行时节点——保存时应清理');
}
if (/<visbug-[a-z-]+[\s>]/.test(htmlMarkup)) {
  err('静态 HTML 残留 visbug-* 选择层节点——保存时应清理');
}
if (/\s(?:data-selected|data-selected-hide|data-label-id|data-measuring|data-outward|data-allytip|data-metatip|data-pseudo-select|visbug-drag-src|visbug-drag-container)(?=[\s=>])/.test(htmlMarkup)) {
  warn('静态 HTML 残留网页工具选择层属性——保存时应清理');
}

/* ---------- 汇总 ---------- */
console.log('');
const mobileProtoCount = sites.filter((s) => s.type === 'proto' && s.device === 'mobile').length;
const desktopProtoCount = protoCount - mobileProtoCount;
console.log(`站点 ${sites.length}（prd ${prdCount} / proto ${protoCount} [PC ${desktopProtoCount} · M ${mobileProtoCount}]）· 截图 ${shotCount} · 数据图 ${dataImgCount}`);
if (errors === 0) {
  console.log(`✓ 校验通过：0 错误${warnings ? `，${warnings} 条警告（逐条评估）` : ''}`);
  process.exit(0);
} else {
  console.error(`✗ 校验未通过：${errors} 个错误${warnings ? `，${warnings} 条警告` : ''}——修复后重跑，不得交付`);
  process.exit(1);
}
