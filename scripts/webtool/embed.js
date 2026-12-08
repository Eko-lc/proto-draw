/*
 * proto-draw 网页工具（方案 B：VisBug 引擎 + 中文工具条）
 *
 * 只编辑「右侧原型窗口」内的元素（.macos-window / .mobile-frame），
 * 不触碰左栏导航、PRD、功能概览与页面外壳。
 *
 * 引擎来源：GoogleChromeLabs/ProjectVisBug（Apache-2.0）
 * 本文件只保留原型编辑需要的特性：选择 / 排序 / 位移 / 文字，
 * 外加删除 / 复制 / 插入、属性面板与撤销重做事件。
 */
import hotkeys from 'hotkeys-js'

import './app/components/index.js'
import { Selectable } from './app/features/selectable.js'
import { Moveable } from './app/features/move.js'
import { Padding } from './app/features/padding.js'
import { Margin } from './app/features/margin.js'
import { EditText } from './app/features/text.js'
import { ColorPicker } from './app/features/color.js'
import { Guides } from './app/features/guides.js'
import { Position } from './app/features/position.js'
import { provideSelectorEngine } from './app/features/search.js'

/* 输入框 / 可编辑文本里不触发单键工具热键 */
hotkeys.filter = function (event) {
  const t = event.target || event.srcElement
  const tag = t && t.tagName
  return !(tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable))
}

const TOOLS = {
  g: { tool: 'guides', label: '选择', help: '点击选中元素；Shift 多选；Alt 点选父级；hover 显示参考线。快捷键 G' },
  v: { tool: 'move', label: '排序', help: '选中元素后，拖动元素旁的拖拽柄，在同级或相邻容器间换位。快捷键 V' },
  l: { tool: 'position', label: '位移', help: '选中元素后直接拖动，微调位置（写入 left/top）。快捷键 L' },
  e: { tool: 'text', label: '文字', help: '选中元素后直接编辑文字；也可在元素上双击进入编辑。快捷键 E' },
}

const ACTIONS = {
  x: { action: 'remove', label: '删除', help: '删除当前选中的元素，可撤销。快捷键 X' },
  c: { action: 'duplicate', label: '复制', help: '原地复制选中元素到其后方，副本自动选中；会去掉 id。快捷键 C' },
  n: { action: 'insert', label: '插入', help: '在选中元素后插入文本块 / 按钮 / 卡片 / 容器；未选中时插入主内容区。快捷键 N' },
}

const SNIPPETS = {
  text: '<div>新文本</div>',
  button: '<button type="button" class="btn btn-primary">新按钮</button>',
  card: '<div class="info-card"><div class="info-row"><span>标题</span><b>内容</b></div></div>',
  box: '<div style="padding:16px;border:1px dashed var(--border);border-radius:8px;">新容器</div>',
}

const svg = (body) => `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`

const ICONS = {
  guides: svg('<path d="M5 3l14 14"/><path d="M19 3v4"/><path d="M3 5h4"/><rect x="14" y="14" width="7" height="7" rx="1"/>'),
  move: svg('<path d="M12 3v18M3 12h18"/><path d="M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>'),
  position: svg('<path d="M12 3v18M3 12h18"/><circle cx="12" cy="12" r="3"/>'),
  padding: svg('<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="8" y="8" width="8" height="8" rx="1" stroke-dasharray="2 2"/>'),
  margin: svg('<rect x="7" y="7" width="10" height="10" rx="1"/><rect x="3" y="3" width="18" height="18" rx="2" stroke-dasharray="2 2"/>'),
  text: svg('<path d="M4 5h16"/><path d="M12 5v14"/><path d="M8 19h8"/>'),
  resize: svg('<path d="M14 4h6v6"/><path d="M20 4l-7 7"/><path d="M4 20l7-7"/><path d="M4 14v6h6"/>'),
  remove: svg('<path d="M4 7h16"/><path d="M9 7V5h6v2"/><path d="M7 7l1 13h8l1-13"/><path d="M10 11v6M14 11v6"/>'),
  duplicate: svg('<rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 5H6a2 2 0 0 0-2 2v10"/>'),
  insert: svg('<rect x="4" y="4" width="16" height="16" rx="2" stroke-dasharray="2 2"/><path d="M12 8v8M8 12h8"/>'),
}

const CSS = `
:host {
  all: initial;
  position: fixed;
  left: auto;
  right: 18px;
  bottom: 18px;
  top: auto;
  transform: none;
  z-index: 2147483000;
  display: block;
  max-width: none;
  font-family: var(--font-sans, system-ui, sans-serif);
  color: var(--foreground, #27223a);
  opacity: 1;
  animation: none;
  overflow: visible;
}
:host, .pdwt-bar, .pdwt-bar * { box-sizing: border-box; }
.pdwt-bar {
  position: relative;
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 6px 8px;
  border: 1px solid var(--border, #e4e0ee);
  border-radius: 14px;
  background: var(--background, #fff);
  box-shadow: 0 12px 34px rgba(24, 18, 46, .18), 0 2px 6px rgba(24, 18, 46, .08);
  user-select: none;
}
.pdwt-grip {
  width: 18px; height: 34px;
  display: flex; align-items: center; justify-content: center;
  color: var(--text-3, #b1abbd);
  cursor: grab;
  flex: none;
}
.pdwt-grip:active { cursor: grabbing; }
.pdwt-grip svg { width: 14px; height: 14px; }
.pdwt-tools { display: flex; align-items: center; gap: 1px; list-style: none; margin: 0; padding: 0; }
.pdwt-tools li {
  position: relative;
  width: 46px; height: 42px;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
  border-radius: 9px;
  color: var(--text-2, #6b6580);
  font-size: 10px; line-height: 1;
  cursor: pointer;
  transition: background .12s ease, color .12s ease;
}
.pdwt-tools li:hover { background: var(--muted, #f4f2fa); color: var(--foreground, #27223a); }
.pdwt-tools li[data-active] { background: var(--primary-light, #eaf1fe); color: var(--primary, #3574f0); }
.pdwt-tools li:focus-visible { outline: 2px solid var(--primary, #3574f0); outline-offset: 1px; }
.pdwt-help {
  position: absolute;
  top: 2px; right: 2px;
  width: 12px; height: 12px;
  display: flex; align-items: center; justify-content: center;
  border-radius: 50%;
  background: var(--muted, #f4f2fa);
  color: var(--text-3, #b1abbd);
  font-size: 8px; font-weight: 600; line-height: 1;
  cursor: help;
  z-index: 2;
}
.pdwt-tools li:hover .pdwt-help {
  background: var(--background, #fff);
  color: var(--primary, #3574f0);
  box-shadow: 0 0 0 1px var(--border, #e4e0ee);
}
.pdwt-tip {
  position: fixed;
  z-index: 2147483001;
  max-width: 240px;
  padding: 7px 10px;
  border-radius: 8px;
  background: var(--foreground, #27223a);
  color: var(--background, #fff);
  font-size: 11px;
  line-height: 1.5;
  box-shadow: 0 6px 20px rgba(20, 16, 40, .25);
  pointer-events: none;
  white-space: normal;
}
.pdwt-tip[hidden] { display: none; }
.pdwt-tip::after {
  content: '';
  position: absolute;
  left: 50%; bottom: -5px;
  transform: translateX(-50%);
  border: 5px solid transparent;
  border-top-color: var(--foreground, #27223a);
}
.pdwt-tip.is-below::after {
  bottom: auto; top: -5px;
  border-top-color: transparent;
  border-bottom-color: var(--foreground, #27223a);
}
.pdwt-tools li[data-action="remove"]:hover { background: var(--danger-surface, #fff1f1); color: var(--danger, #d33); }
.pdwt-tools li.pdwt-sep { width: 1px; height: 24px; margin: 0 3px; padding: 0; align-self: center; background: var(--border, #e4e0ee); flex: none; }
.pdwt-tools li svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
.pdwt-colors {
  display: flex; align-items: center; gap: 4px;
  padding: 0 7px;
  border-left: 1px solid var(--border, #e4e0ee);
  border-right: 1px solid var(--border, #e4e0ee);
}
.pdwt-color {
  position: relative;
  width: 28px; height: 28px;
  display: flex; align-items: center; justify-content: center;
  border: 1px solid var(--border, #e4e0ee);
  border-radius: 8px;
  background: var(--muted, #f4f2fa);
  color: var(--text-2, #6b6580);
  font-size: 10px;
  cursor: pointer;
  overflow: hidden;
}
.pdwt-color input { position: absolute; inset: -8px; width: 44px; height: 44px; opacity: 0; cursor: pointer; }
.pdwt-color span { pointer-events: none; position: relative; z-index: 1; }
.pdwt-color::after {
  content: '';
  position: absolute;
  right: 2px; bottom: 2px;
  width: 9px; height: 9px;
  border-radius: 50%;
  background: var(--contextual_color, var(--border, #e4e0ee));
  border: 1px solid var(--background, #fff);
  pointer-events: none;
}
.pdwt-color:hover { border-color: var(--primary, #3574f0); }
.pdwt-actions { display: flex; align-items: center; gap: 1px; }
.pdwt-actions button {
  width: 30px; height: 30px;
  display: flex; align-items: center; justify-content: center;
  border: 0; border-radius: 8px;
  background: transparent;
  color: var(--text-2, #6b6580);
  font: inherit; font-size: 15px; line-height: 1;
  cursor: pointer;
}
.pdwt-actions button:hover { background: var(--muted, #f4f2fa); color: var(--foreground, #27223a); }
.pdwt-actions button:disabled { opacity: .3; cursor: default; }
.pdwt-actions button:disabled:hover { background: transparent; color: var(--text-2, #6b6580); }
.pdwt-actions [data-pdwt-close]:hover { background: var(--danger-surface, #fff1f1); color: var(--danger, #d33); }
.pdwt-hint {
  position: absolute;
  left: 50%; bottom: calc(100% + 6px);
  transform: translateX(-50%);
  padding: 3px 10px;
  border: 1px solid var(--border, #e4e0ee);
  border-radius: 999px;
  background: var(--background, #fff);
  color: var(--text-2, #6b6580);
  font-size: 11px; line-height: 1.4;
  white-space: nowrap;
  pointer-events: none;
}
.pdwt-props {
  position: absolute;
  left: 0; bottom: calc(100% + 34px);
  width: 348px;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 7px 8px;
  padding: 10px;
  border: 1px solid var(--border, #e4e0ee);
  border-radius: 12px;
  background: var(--background, #fff);
  box-shadow: 0 12px 34px rgba(24, 18, 46, .18);
}
.pdwt-props[hidden] { display: none; }
.pdwt-insert {
  position: absolute;
  right: 0;
  bottom: calc(100% + 8px);
  display: flex;
  gap: 4px;
  padding: 6px;
  border: 1px solid var(--border, #e4e0ee);
  border-radius: 10px;
  background: var(--background, #fff);
  box-shadow: 0 12px 34px rgba(24, 18, 46, .18);
}
.pdwt-insert[hidden] { display: none; }
.pdwt-insert button {
  height: 30px;
  padding: 0 10px;
  border: 1px solid var(--border, #e4e0ee);
  border-radius: 7px;
  background: var(--muted, #f4f2fa);
  color: var(--foreground, #27223a);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}
.pdwt-insert button:hover { border-color: var(--primary, #3574f0); background: var(--primary-light, #eaf1fe); color: var(--primary, #3574f0); }
.pdwt-props label { display: flex; flex-direction: column; gap: 3px; font-size: 10px; color: var(--text-2, #6b6580); }
.pdwt-props input {
  width: 100%; height: 27px;
  padding: 0 6px;
  border: 1px solid var(--border, #e4e0ee);
  border-radius: 6px;
  background: var(--background, #fff);
  color: var(--foreground, #27223a);
  font: inherit; font-size: 11px;
  outline: none;
}
.pdwt-props input:focus { border-color: var(--primary, #3574f0); }
.pdwt-props .pdwt-prop-wide { grid-column: span 2; }
.pdwt-resize {
  position: fixed;
  z-index: 2147482999;
  pointer-events: none;
  border: 1px solid var(--primary, #3574f0);
  box-shadow: 0 0 0 1px color-mix(in oklch, var(--primary, #3574f0) 25%, transparent);
}
.pdwt-resize[hidden] { display: none; }
.pdwt-rh {
  position: absolute;
  width: 8px; height: 8px;
  background: var(--background, #fff);
  border: 1px solid var(--primary, #3574f0);
  border-radius: 2px;
  pointer-events: auto;
}
.pdwt-rh--nw { left: -4px; top: -4px; cursor: nwse-resize; }
.pdwt-rh--n  { left: calc(50% - 4px); top: -4px; cursor: ns-resize; }
.pdwt-rh--ne { right: -4px; top: -4px; cursor: nesw-resize; }
.pdwt-rh--e  { right: -4px; top: calc(50% - 4px); cursor: ew-resize; }
.pdwt-rh--se { right: -4px; bottom: -4px; cursor: nwse-resize; }
.pdwt-rh--s  { left: calc(50% - 4px); bottom: -4px; cursor: ns-resize; }
.pdwt-rh--sw { left: -4px; bottom: -4px; cursor: nesw-resize; }
.pdwt-rh--w  { left: -4px; top: calc(50% - 4px); cursor: ew-resize; }
@media (max-width: 900px) {
  .pdwt-tools li { width: 38px; }
  .pdwt-tools li span { display: none; }
  .pdwt-hint { display: none; }
}
`

const PAGE_CSS = `
.pdwt-resize {
  position: fixed;
  z-index: 2147482998;
  pointer-events: none;
  border: 1px solid var(--primary, #3574f0);
  box-shadow: 0 0 0 1px color-mix(in oklch, var(--primary, #3574f0) 25%, transparent);
}
.pdwt-resize[hidden] { display: none; }
.pdwt-rh {
  position: absolute;
  width: 8px; height: 8px;
  background: var(--background, #fff);
  border: 1px solid var(--primary, #3574f0);
  border-radius: 2px;
  pointer-events: auto;
}
.pdwt-rh--nw { left: -4px; top: -4px; cursor: nwse-resize; }
.pdwt-rh--n  { left: calc(50% - 4px); top: -4px; cursor: ns-resize; }
.pdwt-rh--ne { right: -4px; top: -4px; cursor: nesw-resize; }
.pdwt-rh--e  { right: -4px; top: calc(50% - 4px); cursor: ew-resize; }
.pdwt-rh--se { right: -4px; bottom: -4px; cursor: nwse-resize; }
.pdwt-rh--s  { left: calc(50% - 4px); bottom: -4px; cursor: ns-resize; }
.pdwt-rh--sw { left: -4px; bottom: -4px; cursor: nesw-resize; }
.pdwt-rh--w  { left: -4px; top: calc(50% - 4px); cursor: ew-resize; }
@media (max-width: 900px) {
  .pdwt-tools li { width: 38px; }
  .pdwt-tools li span { display: none; }
  .pdwt-hint { display: none; }
}
`

class PdWebTool extends HTMLElement {
  constructor() {
    super()
    this.$shadow = this.attachShadow({ mode: 'open' })
    this.root = null
    this.selectorEngine = null
    this.colorPicker = null
    this.active_tool = null
    this.deactivate_feature = null
    this._origDraggable = new WeakSet()
    this._resizeCleanup = null
  }

  connectedCallback() {
    if (this._ready) return
    this.root = this.resolveRoot()
    if (!this.root) {
      this.remove()
      return
    }
    this._ready = true
    this.root.setAttribute('data-pd-webtool-root', '')
    this.setAttribute('popover', 'manual')
    if (this.showPopover) { try { this.showPopover() } catch (e) { /* ignore */ } }

    this.$shadow.innerHTML = this.render()
    const style = document.createElement('style')
    style.textContent = CSS
    this.$shadow.appendChild(style)

    this.snapshotDraggable()
    this.bindUI()

    this.selectorEngine = Selectable(this)
    this.selectorEngine.root = this.root
    this._altClick = (e) => {
      if (!e.altKey || !this.selectorEngine) return
      const target = e.target
      const parent = target && target.parentElement
      if (!parent || parent === this.root || !this.root.contains(parent)) return
      e.preventDefault()
      e.stopPropagation()
      this.selectorEngine.unselect_all()
      this.selectorEngine.select(parent)
    }
    this.root.addEventListener('click', this._altClick, true)
    this._clickGuard = (e) => {
      if (!this._suppressClick) return
      this._suppressClick = false
      clearTimeout(this._suppressTimer)
      e.preventDefault()
      e.stopPropagation()
    }
    document.addEventListener('click', this._clickGuard, true)
    this.colorPicker = ColorPicker(this.$shadow, this.selectorEngine)
    provideSelectorEngine(this.selectorEngine)
    this.selectorEngine.onSelectedUpdate((els) => this.onSelection(els), true)

    this._hideHelp = () => this.hideHelp()
    window.addEventListener('resize', this._hideHelp)
    window.addEventListener('scroll', this._hideHelp, true)
    this.bindHotkeys()
    this.toolSelected('guides')
    this.setHistoryState({ undo: false, redo: false })
  }

  disconnectedCallback() {
    if (this.hidePopover) { try { this.hidePopover() } catch (e) { /* ignore */ } }
    if (this.deactivate_feature) {
      try { this.deactivate_feature() } catch (e) { /* ignore */ }
      this.deactivate_feature = null
    }
    if (this._resizeCleanup) {
      try { this._resizeCleanup() } catch (e) { /* ignore */ }
      this._resizeCleanup = null
    }
    clearTimeout(this._hintTimer)
    if (this._hideHelp) {
      window.removeEventListener('resize', this._hideHelp)
      window.removeEventListener('scroll', this._hideHelp, true)
    }
    if (this.root && this._altClick) this.root.removeEventListener('click', this._altClick, true)
    if (this._clickGuard) document.removeEventListener('click', this._clickGuard, true)
    if (this.selectorEngine) {
      try { this.selectorEngine.disconnect() } catch (e) { /* ignore */ }
      this.selectorEngine = null
    }
    if (this._hotkeyHandlers) {
      this._hotkeyHandlers.forEach(([key, handler]) => hotkeys.unbind(key, handler))
      this._hotkeyHandlers = []
    }
    this.cleanupArtifacts()
    this._ready = false
  }

  resolveRoot() {
    const target = this.getAttribute('data-pd-target')
    const site = target
      ? document.getElementById('site-' + target)
      : document.querySelector('.pd-site.active[data-type="proto"]')
    return site ? site.querySelector('.macos-window, .mobile-frame') : null
  }

  render() {
    const tools = Object.entries(TOOLS).map(([key, t]) => `
      <li data-tool="${t.tool}" data-help="${t.help}"${t.tool === 'guides' ? ' data-active' : ''} role="button" tabindex="0" aria-label="${t.label}">
        ${ICONS[t.tool] || ''}<span>${t.label}</span><span class="pdwt-help" aria-hidden="true">?</span>
      </li>`).join('')

    const actions = Object.entries(ACTIONS).map(([key, t]) => `
      <li data-action="${t.action}" data-help="${t.help}" role="button" tabindex="0" aria-label="${t.label}">
        ${ICONS[t.action] || ''}<span>${t.label}</span><span class="pdwt-help" aria-hidden="true">?</span>
      </li>`).join('')

    return `
      <div class="pdwt-bar">
        <div class="pdwt-grip" title="拖动工具栏" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/></svg>
        </div>
        <ol class="pdwt-tools" aria-label="原型编辑工具">${tools}<li class="pdwt-sep" aria-hidden="true"></li>${actions}</ol>
        <div class="pdwt-colors">
          <label class="pdwt-color" id="foreground" title="文字颜色"><input type="color" aria-label="文字颜色"><span>文</span></label>
          <label class="pdwt-color" id="background" title="背景颜色"><input type="color" aria-label="背景颜色"><span>底</span></label>
          <label class="pdwt-color" id="border" title="边框颜色"><input type="color" aria-label="边框颜色"><span>框</span></label>
        </div>
        <div class="pdwt-actions">
          <button type="button" data-pdwt-undo title="撤销 ⌘Z" aria-label="撤销">↶</button>
          <button type="button" data-pdwt-redo title="重做 ⇧⌘Z" aria-label="重做">↷</button>
          <button type="button" data-pdwt-props title="属性面板" aria-label="属性面板">⚙</button>
          <button type="button" data-pdwt-close title="退出网页工具" aria-label="退出网页工具">✕</button>
        </div>
        <div class="pdwt-hint" data-pdwt-hint aria-live="polite">仅原型窗口内可编辑</div>
        <div class="pdwt-tip" data-pdwt-tip hidden></div>
        <div class="pdwt-insert" hidden>
          <button type="button" data-insert="text">文本块</button>
          <button type="button" data-insert="button">按钮</button>
          <button type="button" data-insert="card">卡片</button>
          <button type="button" data-insert="box">容器</button>
        </div>
        <div class="pdwt-props" hidden>
          <label>X<input type="number" data-prop="left" step="1"></label>
          <label>Y<input type="number" data-prop="top" step="1"></label>
          <label>宽<input type="number" data-prop="width" step="1" min="16"></label>
          <label>高<input type="number" data-prop="height" step="1" min="16"></label>
          <label>圆角<input type="number" data-prop="border-radius" step="1" min="0"></label>
          <label class="pdwt-prop-wide">内边距<input type="number" data-prop="padding" step="1" min="0"></label>
          <label class="pdwt-prop-wide">外边距<input type="number" data-prop="margin" step="1" min="0"></label>
          <label class="pdwt-prop-wide">透明度<input type="number" data-prop="opacity" step="0.05" min="0" max="1"></label>
        </div>
      </div>`
  }

  bindUI() {
    const q = (sel) => this.$shadow.querySelector(sel)
    const qa = (sel) => Array.from(this.$shadow.querySelectorAll(sel))

    qa('.pdwt-tools li[data-tool]').forEach((li) => {
      li.addEventListener('click', () => this.toolSelected(li.dataset.tool))
      li.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return
        e.preventDefault()
        this.toolSelected(li.dataset.tool)
      })
    })

    qa('.pdwt-tools li[data-action]').forEach((li) => {
      li.addEventListener('click', () => this.runAction(li.dataset.action))
      li.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return
        e.preventDefault()
        this.runAction(li.dataset.action)
      })
    })

    qa('.pdwt-insert button[data-insert]').forEach((btn) => {
      btn.addEventListener('click', () => this.insertElement(btn.dataset.insert))
    })

    qa('.pdwt-tools li[data-help]').forEach((li) => {
      const help = li.querySelector('.pdwt-help')
      if (!help) return
      help.addEventListener('mouseenter', (e) => {
        e.stopPropagation()
        this.showHelp(li)
      })
      help.addEventListener('mouseleave', () => this.hideHelp())
      help.addEventListener('click', (e) => {
        e.preventDefault()
        e.stopPropagation()
      })
      li.addEventListener('focus', () => this.showHelp(li))
      li.addEventListener('blur', () => this.hideHelp())
    })

    q('[data-pdwt-undo]').addEventListener('click', () => this.emit('undo'))
    q('[data-pdwt-redo]').addEventListener('click', () => this.emit('redo'))
    q('[data-pdwt-close]').addEventListener('click', () => this.emit('close'))
    q('[data-pdwt-props]').addEventListener('click', () => {
      const panel = q('.pdwt-props')
      const insert = q('.pdwt-insert')
      panel.hidden = !panel.hidden
      if (!panel.hidden) {
        if (insert) insert.hidden = true
        this.syncProps(this.selectorEngine ? this.selectorEngine.selection() : [])
      }
    })

    qa('.pdwt-props input').forEach((input) => {
      const commit = () => {
        const v = input.value
        if (v === '') return
        this.applyProp(input.dataset.prop, Number(v))
      }
      input.addEventListener('change', commit)
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); commit(); input.blur() }
      })
    })

    this.bindDrag(q('.pdwt-grip'))
  }

  suppressNextClick() {
    this._suppressClick = true
    clearTimeout(this._suppressTimer)
    this._suppressTimer = setTimeout(() => { this._suppressClick = false }, 450)
  }

  bindDrag(grip) {
    if (!grip) return
    grip.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      this.hideHelp()
      this.suppressNextClick()
      const rect = this.getBoundingClientRect()
      this.style.transform = 'none'
      this.style.left = rect.left + 'px'
      this.style.top = rect.top + 'px'
      this.style.right = 'auto'
      this.style.bottom = 'auto'
      const sx = e.clientX - rect.left
      const sy = e.clientY - rect.top
      const move = (ev) => {
        const x = Math.max(8, Math.min(window.innerWidth - rect.width - 8, ev.clientX - sx))
        const y = Math.max(8, Math.min(window.innerHeight - rect.height - 8, ev.clientY - sy))
        this.style.left = x + 'px'
        this.style.top = y + 'px'
      }
      const up = () => {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', up)
      }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)
    })
  }

  bindHotkeys() {
    this._hotkeyHandlers = []
    Object.entries(TOOLS).forEach(([key, t]) => {
      const handler = (e) => {
        if (e.repeat) return
        e.preventDefault()
        this.toolSelected(t.tool)
      }
      this._hotkeyHandlers.push([key, handler])
      hotkeys(key, handler)
    })
    Object.entries(ACTIONS).forEach(([key, t]) => {
      const handler = (e) => {
        if (e.repeat) return
        e.preventDefault()
        this.runAction(t.action)
      }
      this._hotkeyHandlers.push([key, handler])
      hotkeys(key, handler)
    })
  }

  get activeTool() {
    return this.active_tool
  }

  toolSelected(tool) {
    if (!tool) return
    this.hideHelp()
    if (typeof tool !== 'string') tool = tool.dataset.tool
    if (this.active_tool === tool) return

    if (this.deactivate_feature) {
      try { this.deactivate_feature() } catch (e) { /* ignore */ }
      this.deactivate_feature = null
    }
    this.active_tool = tool

    this.$shadow.querySelectorAll('.pdwt-tools li[data-tool]').forEach((li) => {
      if (li.dataset.tool === tool) li.setAttribute('data-active', '')
      else li.removeAttribute('data-active')
    })

    if (typeof this[tool] === 'function') this[tool]()
    this.setHint()
  }

  guides() { this.deactivate_feature = Guides(this.selectorEngine) }
  move() { this.deactivate_feature = Moveable(this.selectorEngine) }
  /* 间距 / 外边距 / 尺寸已从工具条隐藏，实现保留，便于按需恢复 */
  padding() { this.deactivate_feature = Padding(this.selectorEngine) }
  margin() { this.deactivate_feature = Margin(this.selectorEngine) }

  text() {
    this.selectorEngine.onSelectedUpdate(EditText)
    this.deactivate_feature = () => this.selectorEngine.removeSelectedCallback(EditText)
  }

  position() {
    const feature = Position()
    this.selectorEngine.onSelectedUpdate(feature.onNodesSelected)
    this.deactivate_feature = () => {
      this.selectorEngine.removeSelectedCallback(feature.onNodesSelected)
      feature.disconnect()
    }
  }

  resize() {
    const overlay = document.createElement('div')
    overlay.className = 'pdwt-resize'
    overlay.hidden = true
    overlay.innerHTML = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
      .map((d) => `<span class="pdwt-rh pdwt-rh--${d}" data-dir="${d}"></span>`).join('')
    this.ensurePageStyle()
    ;(this.parentElement || document.body).appendChild(overlay)

    let raf = 0
    const place = () => {
      const el = this.selectorEngine.selection()[0]
      if (!el) { overlay.hidden = true; return }
      const r = el.getBoundingClientRect()
      overlay.hidden = false
      overlay.style.left = r.left + 'px'
      overlay.style.top = r.top + 'px'
      overlay.style.width = r.width + 'px'
      overlay.style.height = r.height + 'px'
    }
    const schedule = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(place)
    }
    const onSel = () => place()
    this.selectorEngine.onSelectedUpdate(onSel)
    window.addEventListener('scroll', schedule, true)
    window.addEventListener('resize', schedule)
    place()

    const onDown = (e) => {
      const handle = e.target.closest('[data-dir]')
      if (!handle) return
      const el = this.selectorEngine.selection()[0]
      if (!el) return
      e.preventDefault()
      e.stopPropagation()
      this.suppressNextClick()

      const dir = handle.dataset.dir
      const r = el.getBoundingClientRect()
      const cs = getComputedStyle(el)
      if (cs.position === 'static') el.style.position = 'relative'

      const start = {
        x: e.clientX, y: e.clientY,
        w: r.width, h: r.height,
        left: parseFloat(cs.left) || 0,
        top: parseFloat(cs.top) || 0,
      }
      const move = (ev) => {
        const dx = ev.clientX - start.x
        const dy = ev.clientY - start.y
        let w = start.w, h = start.h, left = start.left, top = start.top
        if (dir.includes('e')) w = start.w + dx
        if (dir.includes('s')) h = start.h + dy
        if (dir.includes('w')) { w = start.w - dx; left = start.left + dx }
        if (dir.includes('n')) { h = start.h - dy; top = start.top + dy }
        el.style.width = Math.max(16, Math.round(w)) + 'px'
        el.style.height = Math.max(16, Math.round(h)) + 'px'
        if (dir.includes('w')) el.style.left = Math.round(left) + 'px'
        if (dir.includes('n')) el.style.top = Math.round(top) + 'px'
        schedule()
      }
      const up = () => {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', up)
        document.body.style.cursor = ''
        schedule()
      }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)
      document.body.style.cursor = getComputedStyle(handle).cursor
    }
    overlay.addEventListener('pointerdown', onDown)

    this.deactivate_feature = () => {
      this.selectorEngine.removeSelectedCallback(onSel)
      window.removeEventListener('scroll', schedule, true)
      window.removeEventListener('resize', schedule)
      cancelAnimationFrame(raf)
      overlay.remove()
      this.removePageStyleIfUnused()
    }
    this._resizeCleanup = this.deactivate_feature
  }

  showHelp(li) {
    const tip = this.$shadow.querySelector('[data-pdwt-tip]')
    const text = li && li.dataset.help
    if (!tip || !text) return
    const badge = li.querySelector('.pdwt-help') || li
    tip.textContent = text
    tip.hidden = false
    tip.classList.remove('is-below')
    const r = badge.getBoundingClientRect()
    const tw = tip.offsetWidth
    const th = tip.offsetHeight
    let left = r.left + r.width / 2 - tw / 2
    left = Math.max(8, Math.min(window.innerWidth - tw - 8, left))
    let top = r.top - th - 10
    if (top < 8) {
      top = r.bottom + 10
      tip.classList.add('is-below')
    }
    tip.style.left = left + 'px'
    tip.style.top = top + 'px'
  }

  hideHelp() {
    const tip = this.$shadow.querySelector('[data-pdwt-tip]')
    if (tip) tip.hidden = true
  }

  runAction(action) {
    this.hideHelp()
    if (action === 'remove') this.removeSelection()
    else if (action === 'duplicate') this.duplicateSelection()
    else if (action === 'insert') this.toggleInsertPanel()
  }

  toggleInsertPanel(force) {
    const panel = this.$shadow.querySelector('.pdwt-insert')
    if (!panel) return
    const show = force === undefined ? panel.hidden : !!force
    panel.hidden = !show
    if (show) {
      const props = this.$shadow.querySelector('.pdwt-props')
      if (props) props.hidden = true
    }
  }

  insertElement(kind) {
    const html = SNIPPETS[kind]
    if (!html) return
    const tpl = document.createElement('template')
    tpl.innerHTML = html
    const el = tpl.content.firstElementChild
    if (!el) return

    const sel = this.selectorEngine.selection().filter((el) => el === this.root || this.root.contains(el))
    const anchor = sel[0]
    let parent = null
    let before = null
    if (anchor && anchor !== this.root && !anchor.contains(this) && !anchor.matches('.app-main, .mobile-content')) {
      parent = anchor.parentNode
      before = anchor.nextSibling
    } else if (anchor && anchor.matches('.app-main, .mobile-content')) {
      parent = anchor
    } else {
      parent = this.root.querySelector('.app-main, .mobile-content') || this.root
    }
    if (!parent) return
    this.emit('commit')
    parent.insertBefore(el, before)
    this.selectorEngine.unselect_all()
    this.selectorEngine.select(el)
    this.toggleInsertPanel(false)
    this.setHint()
  }

  removeSelection() {
    const els = this.selectorEngine.selection().filter((el) => el !== this.root && this.root.contains(el) && !el.contains(this))
    if (!els.length) return this.flashHint('先选中要删除的元素')
    this.emit('commit')
    els.forEach((el) => el.remove())
    this.selectorEngine.unselect_all()
    this.setHint()
  }

  duplicateSelection() {
    const els = this.selectorEngine.selection().filter((el) => el !== this.root && this.root.contains(el) && !el.contains(this))
    if (!els.length) return this.flashHint('先选中要复制的元素')
    this.emit('commit')
    const clones = []
    els.forEach((el) => {
      const clone = el.cloneNode(true)
      this.cleanClone(clone)
      el.parentNode.insertBefore(clone, el.nextSibling)
      clones.push(clone)
    })
    this.selectorEngine.unselect_all()
    clones.forEach((c) => this.selectorEngine.select(c))
    this.setHint()
  }

  cleanClone(root) {
    const attrs = [
      'id', 'data-selected', 'data-selected-hide', 'data-label-id', 'data-measuring',
      'data-outward', 'visbug-drag-src', 'visbug-drag-container', 'data-pd-drag-orig',
      'contenteditable', 'spellcheck', 'draggable',
    ]
    root.removeAttribute('id')
    attrs.forEach((a) => root.removeAttribute(a))
    root.querySelectorAll('*').forEach((el) => {
      el.removeAttribute('id')
      attrs.forEach((a) => el.removeAttribute(a))
    })
  }

  clearSelection() {
    if (!this.selectorEngine) return
    const sel = this.selectorEngine.selection()
    /* 样式撤销后元素仍在：保留选择；删除/复制撤销后节点已脱离：清掉失效选择 */
    if (sel.length && sel.every((el) => this.root.contains(el))) {
      this.setHint()
      return
    }
    this.selectorEngine.unselect_all()
    this.setHint()
  }

  flashHint(text) {
    const hint = this.$shadow.querySelector('[data-pdwt-hint]')
    if (!hint) return
    hint.textContent = text
    clearTimeout(this._hintTimer)
    this._hintTimer = setTimeout(() => this.setHint(), 1600)
  }

  onSelection(els) {
    this.syncProps(els)
    this.setHint(els)
  }

  setHint(els) {
    const hint = this.$shadow.querySelector('[data-pdwt-hint]')
    if (!hint) return
    const count = els ? els.length : (this.selectorEngine ? this.selectorEngine.selection().length : 0)
    const label = (TOOLS[Object.keys(TOOLS).filter((k) => TOOLS[k].tool === this.active_tool)[0]] || {}).label || ''
    hint.textContent = count
      ? `仅原型窗口内可编辑 · ${label} · 已选中 ${count} 个元素`
      : `仅原型窗口内可编辑 · ${label}`
  }

  syncProps(els) {
    const panel = this.$shadow.querySelector('.pdwt-props')
    if (!panel || panel.hidden) return
    const el = els && els[0]
    if (!el) return
    const cs = getComputedStyle(el)
    const set = (name, value) => {
      const input = panel.querySelector(`[data-prop="${name}"]`)
      if (input && document.activeElement !== input) input.value = value
    }
    set('left', Math.round(parseFloat(cs.left) || 0))
    set('top', Math.round(parseFloat(cs.top) || 0))
    set('width', Math.round(el.getBoundingClientRect().width))
    set('height', Math.round(el.getBoundingClientRect().height))
    set('border-radius', Math.round(parseFloat(cs.borderRadius) || 0))
    set('padding', Math.round(parseFloat(cs.paddingTop) || 0))
    set('margin', Math.round(parseFloat(cs.marginTop) || 0))
    set('opacity', Number(cs.opacity).toFixed(2))
  }

  applyProp(name, value) {
    if (!this.selectorEngine) return
    const els = this.selectorEngine.selection()
    if (!els.length) return
    this.emit('commit')
    const px = ['left', 'top', 'width', 'height', 'border-radius', 'padding', 'margin']
    els.forEach((el) => {
      if ((name === 'left' || name === 'top') && getComputedStyle(el).position === 'static') {
        el.style.position = 'relative'
      }
      el.style[name] = px.includes(name) ? value + 'px' : String(value)
    })
    this.syncProps(els)
  }

  setHistoryState(state) {
    const undo = this.$shadow.querySelector('[data-pdwt-undo]')
    const redo = this.$shadow.querySelector('[data-pdwt-redo]')
    if (undo) undo.disabled = !state.undo
    if (redo) redo.disabled = !state.redo
  }

  emit(action) {
    this.dispatchEvent(new CustomEvent('pd-webtool-action', {
      detail: { action },
      bubbles: true,
      composed: true,
    }))
  }

  ensurePageStyle() {
    if (document.querySelector('style[data-pdwt-page-style]')) return
    const style = document.createElement('style')
    style.setAttribute('data-pdwt-page-style', '')
    style.textContent = PAGE_CSS
    document.head.appendChild(style)
  }

  removePageStyleIfUnused() {
    if (document.querySelector('.pdwt-resize')) return
    const style = document.querySelector('style[data-pdwt-page-style]')
    if (style) style.remove()
  }

  snapshotDraggable() {
    this.root.querySelectorAll('[draggable]').forEach((el) => {
      el.setAttribute('data-pd-drag-orig', '')
      this._origDraggable.add(el)
    })
  }

  cleanupArtifacts() {
    const root = this.root
    const attrs = [
      'data-selected', 'data-selected-hide', 'data-label-id', 'data-measuring',
      'data-outward', 'data-allytip', 'data-metatip', 'data-pseudo-select',
      'visbug-drag-src', 'visbug-drag-container',
    ]
    if (root) {
      root.querySelectorAll('*').forEach((el) => {
        attrs.forEach((a) => el.removeAttribute(a))
        if (el.hasAttribute('draggable') && !this._origDraggable.has(el)) el.removeAttribute('draggable')
        el.removeAttribute('data-pd-drag-orig')
        if (el.hasAttribute('contenteditable')) {
          el.removeAttribute('contenteditable')
          el.removeAttribute('spellcheck')
        }
      })
      root.removeAttribute('data-pd-webtool-root')
    }
    document.querySelectorAll(
      'visbug-label,visbug-handle,visbug-handles,visbug-hover,visbug-corners,visbug-grip,visbug-boxmodel,' +
      'visbug-metatip,visbug-ally,visbug-distance,visbug-gridlines,visbug-overlay,visbug-offscreen-label,visbug-hotkeys'
    ).forEach((el) => el.remove())
    document.body.style.cursor = ''
    document.querySelectorAll('.pdwt-resize').forEach((el) => el.remove())
    const pageStyle = document.querySelector('style[data-pdwt-page-style]')
    if (pageStyle) pageStyle.remove()
  }
}

customElements.define('pd-webtool', PdWebTool)
