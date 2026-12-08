#!/usr/bin/env node
/**
 * 构建 proto-draw 网页工具 bundle（方案 B：VisBug 引擎 + 中文工具条）
 *
 * 用法：
 *   VISBUG_SRC=/path/to/ProjectVisBug-main node scripts/webtool/build.mjs
 *
 * 默认从 ~/Downloads/ProjectVisBug-main 读取上游源码。
 * 产物写入 assets/vendor/proto-webtool.min.js。
 *
 * 脚本会：
 *   1. 复制上游 app/ 到 .build/app
 *   2. 打上「只在原型窗口内编辑」的范围补丁（selectable / guides / metatip）
 *   3. npm install 运行时依赖 + esbuild
 *   4. 以 IIFE 构建，并把整包延迟到 DOMContentLoaded 执行
 *
 * 上游：GoogleChromeLabs/ProjectVisBug 0.4.9，Apache-2.0。
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, statSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const skillRoot = resolve(here, '../..')
const upstream = process.env.VISBUG_SRC || join(process.env.HOME || '', 'Downloads/ProjectVisBug-main')
const work = join(here, '.build')
const output = join(skillRoot, 'assets/vendor/proto-webtool.min.js')

if (!existsSync(join(upstream, 'app/features/selectable.js'))) {
  console.error(`✗ 找不到 VisBug 源码：${upstream}`)
  console.error('  用 VISBUG_SRC=/path/to/ProjectVisBug-main 指定，或把仓库放到 ~/Downloads/ProjectVisBug-main')
  process.exit(1)
}

function replaceOnce(file, from, to) {
  const p = join(work, file)
  const src = readFileSync(p, 'utf8')
  const count = src.split(from).length - 1
  if (count !== 1) {
    console.error(`✗ 补丁锚点在 ${file} 出现 ${count} 次（期望 1 次），上游可能已变更：`)
    console.error(from.slice(0, 120).replace(/\n/g, '\\n'))
    process.exit(1)
  }
  writeFileSync(p, src.replace(from, to))
}

rmSync(work, { recursive: true, force: true })
mkdirSync(work, { recursive: true })
cpSync(join(upstream, 'app'), join(work, 'app'), { recursive: true })
cpSync(join(here, 'embed.js'), join(work, 'embed.js'))

writeFileSync(join(work, 'package.json'), JSON.stringify({
  name: 'proto-webtool-build',
  private: true,
  type: 'module',
  dependencies: {
    '@ctrl/tinycolor': '^3.0.2',
    blingblingjs: '^2.3.0',
    'colorjs.io': '^0.5.0',
    'construct-style-sheets-polyfill': '^2.4.2',
    'hotkeys-js': '^3.13.7',
    'query-selector-shadow-dom': '^1.0.1',
  },
  devDependencies: {
    esbuild: '^0.25.0',
  },
}, null, 2))

/* ── 范围补丁：选择 / 参考线 / 检查器只作用于传入的原型窗口 root ── */
replaceOnce('app/features/selectable.js',
  `export function Selectable(visbug) {
  const page              = document.body`,
  `export function Selectable(visbug) {
  const page              = document.body
  $(page) /* blingblingjs: 给 body 补 .on/.off 语法糖 */
  const root              = visbug.root || document.body
  const inRoot            = el => !!el && (el === root || root.contains(el))`)

replaceOnce('app/features/selectable.js',
  `  const on_click = e => {
    const $target = deepElementFromPoint(e.clientX, e.clientY)

    if (isOffBounds($target)`,
  `  const on_click = e => {
    const $target = deepElementFromPoint(e.clientX, e.clientY)

    if (!inRoot($target)) return

    if (isOffBounds($target)`)

replaceOnce('app/features/selectable.js',
  `  const on_dblclick = e => {
    e.preventDefault()
    e.stopPropagation()
    if (isOffBounds(e.target)) return`,
  `  const on_dblclick = e => {
    if (!inRoot(e.target)) return
    e.preventDefault()
    e.stopPropagation()
    if (isOffBounds(e.target)) return`)

replaceOnce('app/features/selectable.js',
  `  const on_hover = e => {
    const $target = deepElementFromPoint(e.clientX, e.clientY)
    const tool = visbug.activeTool

    if (isOffBounds($target)`,
  `  const on_hover = e => {
    const $target = deepElementFromPoint(e.clientX, e.clientY)
    const tool = visbug.activeTool

    if (!inRoot($target)) {
      clearMeasurements()
      return clearHover()
    }

    if (isOffBounds($target)`)

replaceOnce('app/features/selectable.js',
  `  const on_selection = e =>
    !isOffBounds(e.target)`,
  `  const on_selection = e =>
    inRoot(e.target) && !isOffBounds(e.target)`)

replaceOnce('app/features/selectable.js',
  `  const on_keyboard_traversal = (e, {key}) => {
    if (!selected.length) return`,
  `  const on_keyboard_traversal = (e, {key}) => {
    if (!selected.length || !selected.every(inRoot)) return`)

replaceOnce('app/features/selectable.js',
  `      if (parent_element.hasAttribute('data-outward'))
        return parents`,
  `      if (!inRoot(parent_element) || parent_element.hasAttribute('data-outward'))
        return parents`)

replaceOnce('app/features/selectable.js',
  `  watchImagesForUpload()
  listen()`,
  `  listen()`)

/* 原型编辑不允许增删 / 复制 / 分组元素：移除破坏性热键，只保留选择与样式操作 */
replaceOnce('app/features/selectable.js',
  [
    '    hotkeys(`${metaKey}+d`, on_duplicate)',
    "    hotkeys('backspace,del,delete', on_delete)",
    "    hotkeys('alt+del,alt+backspace', on_clearstyles)",
    '    hotkeys(`${metaKey}+e,${metaKey}+shift+e`, on_expand_selection)',
    '    hotkeys(`${metaKey}+g,${metaKey}+shift+g`, on_group)',
  ].join('\n'),
  '    hotkeys(`${metaKey}+e,${metaKey}+shift+e`, on_expand_selection)')

replaceOnce('app/features/selectable.js',
  'hotkeys.unbind(`esc,${metaKey}+d,backspace,del,delete,alt+del,alt+backspace,${metaKey}+e,${metaKey}+shift+e,${metaKey}+g,${metaKey}+shift+g,tab,shift+tab,enter,shift+enter`)',
  'hotkeys.unbind(`esc,${metaKey}+e,${metaKey}+shift+e,tab,shift+tab,enter,shift+enter`)')

/* 剪贴板只保留「复制/粘贴样式」；去掉元素级 cut/paste，避免误删或插入结构 */
replaceOnce('app/features/selectable.js',
  `    document.addEventListener('copy', on_copy)
    document.addEventListener('cut', on_cut)
    document.addEventListener('paste', on_paste)
`,
  '')

replaceOnce('app/features/selectable.js',
  `    document.removeEventListener('copy', on_copy)
    document.removeEventListener('cut', on_cut)
    document.removeEventListener('paste', on_paste)
`,
  '')

replaceOnce('app/features/guides.js',
  `const state = {
  gridlines:    null,`,
  `let active_root = document.body

const state = {
  gridlines:    null,`)

replaceOnce('app/features/guides.js',
  `export function Guides(visbug) {
  $('body').on('mousemove', on_hover)
  $('body').on('mouseout', on_hoverout)`,
  `export function Guides(visbug) {
  active_root = visbug.root || document.body
  $(active_root).on('mousemove', on_hover)
  $(active_root).on('mouseout', on_hoverout)`)

replaceOnce('app/features/guides.js',
  `    $('body').off('mousemove', on_hover)
    $('body').off('mouseout', on_hoverout)`,
  `    $(active_root).off('mousemove', on_hover)
    $(active_root).off('mouseout', on_hoverout)`)

replaceOnce('app/features/guides.js',
  `const on_hover = e => {
  const target = deepElementFromPoint(e.clientX, e.clientY)
  if (isOffBounds(target)) return
  showGridlines(target)
}`,
  `const on_hover = e => {
  const target = deepElementFromPoint(e.clientX, e.clientY)
  if (!active_root.contains(target) || isOffBounds(target)) return
  showGridlines(target)
}`)

replaceOnce('app/features/metatip.js',
  `export function MetaTip(visbug) {
  services.selectors = visbug.select
  state.restoring = true

  $('body').on('mousemove', mouseMove)`,
  `let active_root = document.body

export function MetaTip(visbug) {
  services.selectors = visbug.select
  active_root = visbug.root || document.body
  state.restoring = true

  $(active_root).on('mousemove', mouseMove)`)

replaceOnce('app/features/metatip.js',
  `  return () => {
    $('body').off('mousemove', mouseMove)`,
  `  return () => {
    $(active_root).off('mousemove', mouseMove)`)

replaceOnce('app/features/metatip.js',
  `  const target = deepElementFromPoint(e.clientX, e.clientY)

  if (isOffBounds(target)`,
  `  const target = deepElementFromPoint(e.clientX, e.clientY)

  if (!active_root.contains(target) || isOffBounds(target)`)

/* 工具条可能挂载在模态框内（dialog 是原型 root 的子节点），必须排除自身 */
replaceOnce('app/utilities/common.js',
  `       node.closest('vis-bug')`,
  `       node.closest('vis-bug')
    || node.closest('pd-webtool')
    || node.closest('.pdwt-resize')`)

/* ── 依赖与构建 ── */
const npmEnv = { ...process.env, NODE_OPTIONS: '' }
if (!existsSync(join(work, 'node_modules/esbuild'))) {
  console.log('· 安装构建依赖…')
  execFileSync('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund'], {
    cwd: work, stdio: 'inherit', env: npmEnv,
  })
}

console.log('· 构建 bundle…')
execFileSync(join(work, 'node_modules/.bin/esbuild'), [
  'embed.js',
  '--bundle',
  '--format=iife',
  '--minify',
  '--target=chrome110',
  '--loader:.css=text',
  '--banner:js=/*! proto-draw web tool | based on ProjectVisBug (c) GoogleChromeLabs | Apache-2.0 | see assets/vendor/LICENSE.visbug */\n(function(){function __pdwt(){',
  '--footer:js=}if(document.readyState===\'loading\')document.addEventListener(\'DOMContentLoaded\',__pdwt);else __pdwt();})();',
  '--outfile=proto-webtool.min.js',
], { cwd: work, stdio: 'inherit', env: npmEnv })

cpSync(join(work, 'proto-webtool.min.js'), output)
const size = (statSync(output).size / 1024).toFixed(1)
console.log(`✓ ${output}（${size}KB）`)
