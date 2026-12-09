/**
 * proto-draw 运行时 —— 两栏站点原型页的全部交互
 *
 * 能力清单（对应 SKILL.md / references）：
 *   1. 站点系统：左栏树自动生成、站点切换、hash 定位
 *   2. 导览 TOUR：左栏入口 + 底部导览卡，←→ 切站
 *   3. 原型窗口：沿用 proto-gen 自然尺寸，不包自定义画布或缩放层
 *   4. 文本编辑：左栏、data-edit 显式标记与原型内文本叶子均支持双击编辑
 *      input/select/textarea 直接输入，value 同步属性（序列化可保留）
 *      动态文案（弹窗/提示/拼接句）走 #pd-copy 锚点，脚本经 pdCopy() 读取
 *   5. mermaid 图卡：渲染 / 页内编辑 / 实时预览 / 写回源码块 / 节点点击跳站点
 *   6. 原图浮层：section 标题行「原图」按钮 → 浮层展开截图
 *   7. PRD 站：markdown 源码内嵌 → 渲染视图 / 源码编辑双模式 → 导出 PRD.md
 *   8. 双保存：保存到原件（IndexedDB 记住句柄后原地覆盖）/ 另存为（另存新文件）
 *      → clone 剥离运行时 → File System Access；不支持时退化下载
 *
 * 依赖：window.mermaid（@proto-draw:mermaid 标记块内联，必须在本脚本之前）
 * 主题：颜色全部取 theme.css 的 CSS 变量，换肤自动跟随
 */
(function () {
  'use strict';

  /* ════════════════ 工具 ════════════════ */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  function cssVar(name, fallback) {
    var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  }

  /* mermaid 取色器（khroma）不认 oklch / color-mix，先落到 rgb */
  var colorCanvas = null;
  function toRgb(color) {
    if (!colorCanvas) { colorCanvas = document.createElement('canvas'); colorCanvas.width = 1; colorCanvas.height = 1; }
    var ctx = colorCanvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 1, 1);
    ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1);
    var d = ctx.getImageData(0, 0, 1, 1).data;
    return 'rgb(' + d[0] + ',' + d[1] + ',' + d[2] + ')';
  }
  function tokenColor(name, fallback) {
    var probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;left:-9999px;top:0;color:var(' + name + ')';
    document.body.appendChild(probe);
    var resolved = '';
    try { resolved = getComputedStyle(probe).color; } catch (e) { /* ignore */ }
    document.body.removeChild(probe);
    if (!resolved) return fallback;
    try { return toRgb(resolved); } catch (e) { return fallback; }
  }

  function storageGet(key) { try { return window.localStorage.getItem(key); } catch (e) { return null; } }
  function storageSet(key, value) { try { window.localStorage.setItem(key, value); } catch (e) { /* ignore */ } }
  function storageRemove(key) { try { window.localStorage.removeItem(key); } catch (e) { /* ignore */ } }

  /* 数据 script 块转义：源码写回时闭合标签必须转义（写成 < 加 \/ 形态），读取时还原。
   * 注意：本文件会被内联进 HTML 的 script 标签，任何位置（含注释）都不允许出现裸的闭合标签序列 */
  var SCRIPT_CLOSE = '</' + 'script';
  function escapeScript(s) { return String(s).replace(/<\/script/gi, '<\\/script'); }
  function unescapeScript(s) { return String(s).replace(/<\\\/script/gi, SCRIPT_CLOSE); }

  /* ════════════════ 脏标记 ════════════════ */
  var dirtyFlag = false;
  var statusMessage = '';
  var READY_LABEL = '双击任意文字可编辑';
  var DIRTY_LABEL = '● 有未保存的修改';

  function statusLabel(status, dirty) {
    var attr = dirty ? 'data-pd-dirty-label' : 'data-pd-ready-label';
    return status.getAttribute(attr) || (dirty ? DIRTY_LABEL : READY_LABEL);
  }

  function paintStatus() {
    var status = $('[data-pd-status]');
    if (!status || status.isContentEditable) return;
    status.textContent = statusMessage || statusLabel(status, dirtyFlag);
    status.classList.toggle('is-dirty', dirtyFlag);
  }

  function setDirty(on) {
    if (dirtyFlag === on) return;
    dirtyFlag = on;
    statusMessage = '';
    paintStatus();
  }
  window.addEventListener('beforeunload', function (e) {
    if (dirtyFlag) { e.preventDefault(); e.returnValue = ''; }
  });

  /* ════════════════ mermaid 初始化 ════════════════ */
  function initMermaid() {
    if (!window.mermaid || window.mermaid.__pdReady) return;
    window.mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'loose', /* click 跳转站点需要 loose；源码由本 skill 产出 */
      theme: 'base',
      fontFamily: cssVar('--font-sans', 'sans-serif'),
      themeVariables: {
        fontSize: '14px',
        fontFamily: cssVar('--font-sans', 'sans-serif'),
        background: tokenColor('--background', '#ffffff'),
        primaryColor: tokenColor('--background', '#ffffff'),
        primaryTextColor: tokenColor('--foreground', '#27223a'),
        primaryBorderColor: tokenColor('--border-2', '#c9c4d6'),
        secondaryColor: tokenColor('--muted', '#f4f2fa'),
        tertiaryColor: tokenColor('--muted', '#f4f2fa'),
        mainBkg: tokenColor('--background', '#ffffff'),
        nodeBorder: tokenColor('--border-2', '#c9c4d6'),
        nodeTextColor: tokenColor('--foreground', '#27223a'),
        textColor: tokenColor('--foreground', '#27223a'),
        titleColor: tokenColor('--foreground', '#27223a'),
        lineColor: tokenColor('--text-2', '#8a8598'),
        defaultLinkColor: tokenColor('--text-2', '#8a8598'),
        clusterBkg: tokenColor('--muted', '#f4f2fa'),
        clusterBorder: tokenColor('--border', '#e4e0ee'),
        edgeLabelBackground: tokenColor('--background', '#ffffff'),
        actorBkg: tokenColor('--primary-light', '#eaf1fe'),
        actorBorder: tokenColor('--primary', '#3574f0'),
        actorTextColor: tokenColor('--foreground', '#1f2430'),
        actorLineColor: tokenColor('--border-2', '#c9d4e6'),
        signalColor: tokenColor('--foreground', '#3c434d'),
        signalTextColor: tokenColor('--foreground', '#3c434d'),
        noteBkgColor: tokenColor('--warning-muted', '#fff8e1'),
        noteBorderColor: tokenColor('--warning-border', '#eec04b'),
        noteTextColor: '#6b4e00',
        sequenceNumberColor: '#ffffff'
      },
      flowchart: { htmlLabels: true, curve: 'basis', padding: 12, nodeSpacing: 42, rankSpacing: 64, useMaxWidth: true },
      sequence: { useMaxWidth: true, mirrorActors: false, actorFontWeight: 600, wrap: false }
    });
    window.mermaid.__pdReady = true;
  }

  /* 渲染串行队列：mermaid.render 并发会抢临时节点 */
  var renderSeq = 0;
  var renderQueue = Promise.resolve();
  function renderMermaid(stage, source) {
    var job = renderQueue.then(function () {
      var id = 'pdrender-' + (++renderSeq);
      return window.mermaid.render(id, source).then(function (res) {
        stage.innerHTML = res.svg;
        if (typeof res.bindFunctions === 'function') res.bindFunctions(stage);
        bindSiteAnchors(stage);
      }).catch(function (err) {
        var junk = document.getElementById('d' + id);
        if (junk && junk.parentNode) junk.parentNode.removeChild(junk);
        throw err;
      });
    });
    renderQueue = job.catch(function () {});
    return job;
  }

  /* mermaid 节点内 #site-xxx 锚点 → 切站点（事件委托：stage 一次绑定，重渲染后依然有效）。
   * mermaid 11 的 click link 渲染为 xlink:href（命名空间属性），读取时两种属性名都试 */
  function bindSiteAnchors(stage) {
    if (stage.__pdAnchorsBound) return;
    stage.__pdAnchorsBound = true; /* JS property 不随 cloneNode 复制，重开后重新绑定 */
    stage.addEventListener('click', function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a') : null;
      if (!a || !stage.contains(a)) return;
      var href = a.getAttribute('href') || a.getAttribute('xlink:href') || '';
      if (href.indexOf('#site-') !== 0) return;
      e.preventDefault();
      /* 锚点是 #site-p3，站点注册 id 是 p3——剥掉 site- 前缀 */
      var id = href.slice(6);
      if (!getSite(id)) return;
      setActiveSite(id);
      if (a.closest('.pd-graph-mask')) closeGraphZoom();
    });
  }

  /* ════════════════ 1. 站点系统 ════════════════ */
  var sites = [];          /* [{id, el, type, title, group}] */
  var activeSiteId = null;

  function getSite(id) { return sites.filter(function (s) { return s.id === id; })[0]; }

  function collectSites() {
    sites = [];
    $all('.pd-site').forEach(function (el) {
      var id = el.getAttribute('data-site') || el.id.replace(/^site-/, '');
      if (!id) return;
      sites.push({
        id: id,
        el: el,
        type: el.getAttribute('data-type') || 'proto',
        title: el.getAttribute('data-title') || id,
        group: el.getAttribute('data-group') || '',
        device: el.getAttribute('data-device') || 'desktop'
      });
    });
  }

  var SITE_ICONS = { req: '📋', desktop: '🖥', mobile: '📱', prd: '📄' };

  function updateTreeNodeTitle(node, site) {
    if (site.type === 'proto') {
      node.title = (site.device === 'mobile' ? '移动端' : 'PC 端') + ' · ' + site.title;
    }
  }

  /* 左栏树：运行时生成（序列化时容器清空，重开重建） */
  function buildTree() {
    var nav = $('.pd-tree-nav');
    if (!nav) return;
    nav.innerHTML = '';
    var lastGroup = null;
    sites.forEach(function (s) {
      if (s.type === 'proto' && s.group && s.group !== lastGroup) {
        var g = document.createElement('div');
        g.className = 'pd-tree-group';
        g.textContent = s.el.getAttribute('data-group-label') || s.group;
        g.setAttribute('data-tree-group', s.group);
        bindTreeText(g, function (label) {
          sites.forEach(function (site) {
            if (site.type === 'proto' && site.group === s.group) site.el.setAttribute('data-group-label', label);
          });
          $all('.pd-tree-group', nav).forEach(function (header) {
            if (header.getAttribute('data-tree-group') === s.group) header.textContent = label;
          });
        });
        nav.appendChild(g);
      }
      lastGroup = s.group;
      var n = document.createElement('div');
      n.className = 'pd-tnode';
      n.setAttribute('data-node-site', s.id);
      var iconKey = s.type === 'proto' ? (s.device === 'mobile' ? 'mobile' : 'desktop') : s.type;
      if (s.type === 'proto') n.setAttribute('data-device', s.device);
      updateTreeNodeTitle(n, s);
      n.innerHTML = '<span class="ico" aria-hidden="true">' + (SITE_ICONS[iconKey] || '▫') + '</span>' +
        '<span class="name">' + esc(s.title) + '</span>';
      var name = $('.name', n);
      bindTreeText(name, function (label) {
        s.title = label;
        s.el.setAttribute('data-title', label);
        updateTreeNodeTitle(n, s);
        updateTreeSearch();
      });
      bindTreeAction(n, name, function () { setActiveSite(s.id); });
      nav.appendChild(n);
    });
  }

  /* 树搜索：从更新后的站点标题过滤并高亮，按原始文字匹配。 */
  function updateTreeSearch() {
    var input = $('.pd-tree-search input');
    var cnt = $('.pd-tree-search .cnt');
    if (!input) return;
    var q = input.value.trim();
    var pattern = q && new RegExp('(' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig');
    var shown = 0;
    $all('.pd-tree-nav .pd-tnode').forEach(function (n) {
      var site = getSite(n.getAttribute('data-node-site'));
      if (!site) return;
      var parts = pattern ? site.title.split(pattern) : [site.title];
      var hit = !q || parts.length > 1;
      n.classList.toggle('dim', !hit);
      if (hit) shown++;
      var name = $('.name', n);
      if (!name || name.isContentEditable) return;
      name.innerHTML = parts.map(function (part, i) {
        return i % 2 ? '<mark>' + esc(part) + '</mark>' : esc(part);
      }).join('');
    });
    if (cnt) {
      cnt.hidden = !q;
      $('.pd-search-total', cnt).textContent = shown;
    }
  }

  function setActiveSite(id, skipHash) {
    var s = getSite(id);
    if (!s) return;
    if (webToolOn() && id !== activeSiteId) closeWebTool();
    if (activeSiteId !== id) {
      s.el.scrollTop = 0;
      s.el.scrollLeft = 0;
    }
    activeSiteId = id;
    $all('.pd-site').forEach(function (el) { el.classList.toggle('active', el === s.el); });
    $all('.pd-tnode', $('.pd-tree-nav') || document).forEach(function (n) {
      n.classList.toggle('active', n.getAttribute('data-node-site') === id);
    });
    if (!skipHash) {
      try { history.replaceState(null, '', '#site-' + id); } catch (e) { /* ignore */ }
    }
  }

  function initActiveSite() {
    var hash = (location.hash || '').match(/^#site-([\w-]+)$/);
    var target = hash && getSite(hash[1]) ? hash[1] : null;
    if (!target) {
      var preset = sites.filter(function (s) { return s.el.classList.contains('active'); })[0];
      target = preset ? preset.id : (sites[0] && sites[0].id);
    }
    if (target) setActiveSite(target, true);
  }

  /* ════════════════ 2. 导览 TOUR ════════════════ */
  var tour = { stops: [], idx: -1, active: false };

  function loadTour() {
    var el = $('#pd-tour-data');
    if (!el) return;
    try { tour.stops = JSON.parse(unescapeScript(el.textContent || '[]')) || []; }
    catch (e) { tour.stops = []; }
  }

  function goStop(i) {
    if (!tour.stops.length) return;
    if (i < 0 || i >= tour.stops.length) return;
    tour.idx = i;
    tour.active = true;
    var stop = tour.stops[i];
    if (stop.site && getSite(stop.site)) setActiveSite(stop.site);
    showTourCard();
  }

  function showTourCard() {
    var card = $('.pd-tour');
    if (!card || tour.idx < 0) return;
    var stop = tour.stops[tour.idx];
    $('[data-pd-tour-title]', card).textContent = stop.title || '';
    $('[data-pd-tour-text]', card).innerHTML = stop.text || '';
    $('[data-pd-tour-num]', card).textContent = (tour.idx + 1) + ' / ' + tour.stops.length;
    var dots = $('[data-pd-tour-dots]', card);
    if (dots) {
      dots.innerHTML = '';
      tour.stops.forEach(function (_, i) {
        var d = document.createElement('i');
        if (i < tour.idx) d.className = 'done';
        if (i === tour.idx) d.className = 'cur';
        d.addEventListener('click', function () { goStop(i); });
        dots.appendChild(d);
      });
    }
    var prev = $('[data-pd-tour-prev]', card);
    var next = $('[data-pd-tour-next]', card);
    if (prev) prev.style.visibility = tour.idx === 0 ? 'hidden' : '';
    if (next) next.textContent = tour.idx === tour.stops.length - 1 ? '完成 ✓' : '下一站 →';
    card.classList.add('show');
  }

  function endTour() {
    tour.active = false;
    var card = $('.pd-tour');
    if (card) card.classList.remove('show');
  }

  function setupTour() {
    loadTour();
    var card = $('.pd-tour');
    if (!card) return;
    bindTreeButton('[data-pd-tour-btn]', function () {
      if (tour.active) endTour(); else goStop(0);
    });
    var close = $('[data-pd-tour-close]', card);
    if (close) close.addEventListener('click', endTour);
    var prev = $('[data-pd-tour-prev]', card);
    var next = $('[data-pd-tour-next]', card);
    if (prev) prev.addEventListener('click', function () { goStop(tour.idx - 1); });
    if (next) next.addEventListener('click', function () {
      if (tour.idx >= tour.stops.length - 1) endTour(); else goStop(tour.idx + 1);
    });
  }

  /* 站点序列导航（TOUR 未激活时 ←→ 走站点） */
  function stepSite(dir) {
    if (tour.active) { goStop(tour.idx + dir); return; }
    var i = sites.map(function (s) { return s.id; }).indexOf(activeSiteId);
    var next = sites[i + dir];
    if (next) setActiveSite(next.id);
  }

  /* ════════════════ 4. 文本编辑体系 ════════════════ */

  /* 4a. 显式 data-edit：双击进入编辑，blur/Esc 提交（文字已在 DOM，序列化自然保留） */
  function makeEditable(el, multiline, onCommit) {
    if (el.__pdEditable) return;
    el.__pdEditable = true;
    el.addEventListener('dblclick', function (e) {
      e.stopPropagation();
      startEdit(el, multiline);
    });
    el.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.isComposing && !multiline && el.isContentEditable) { e.preventDefault(); el.blur(); }
    });
    /* blur + focusout 双绑定：程序化 blur 在部分环境不派发 blur 事件，focusout 冒泡更可靠 */
    function commitOnLeave() {
      if (el.isContentEditable) {
        el.removeAttribute('contenteditable');
        if (!el.textContent.trim()) el.textContent = el.__pdLastText || '';
        else if (el.textContent !== el.__pdLastText) {
          if (onCommit) onCommit(el.textContent);
          setDirty(true);
        }
        el.__pdLastText = null;
      }
    }
    el.addEventListener('blur', commitOnLeave);
    el.addEventListener('focusout', commitOnLeave);
    el.addEventListener('focus', function () { el.__pdLastText = el.textContent; });
    if (el.isContentEditable) el.__pdLastText = el.textContent;
  }

  function startEdit(el, multiline) {
    if (el.isContentEditable) return;
    el.__pdLastText = el.textContent;
    try { el.setAttribute('contenteditable', 'plaintext-only'); } catch (e) { el.setAttribute('contenteditable', 'true'); }
    if (el.getAttribute('contenteditable') !== 'plaintext-only') el.setAttribute('contenteditable', 'true');
    el.focus();
    /* 全选 */
    var rng = document.createRange();
    rng.selectNodeContents(el);
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(rng);
  }

  function bindTreeText(el, onCommit) {
    if (!el || el.closest('[data-no-edit]')) return;
    el.classList.add('pd-tree-editable');
    makeEditable(el, false, onCommit);
  }

  /* 鼠标单击等待双击判定，键盘和脚本触发的 click 直接执行。 */
  function bindTreeAction(control, label, action) {
    var timer;
    control.addEventListener('click', function (e) {
      if (e.target.closest('[contenteditable]')) return;
      clearTimeout(timer);
      if (!label || !label.classList.contains('pd-tree-editable') || e.detail === 0) action();
      else if (e.detail === 1) timer = setTimeout(action, 500);
    });
    control.addEventListener('dblclick', function (e) {
      if (!label || !label.classList.contains('pd-tree-editable')) return;
      clearTimeout(timer);
      e.preventDefault();
      startEdit(label);
    });
    if (control.tagName !== 'BUTTON') {
      control.setAttribute('role', 'button');
      control.tabIndex = 0;
      control.addEventListener('keydown', function (e) {
        if (e.target !== control || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        control.click();
      });
    }
  }

  function wrapTreeText(el) {
    Array.from(el.childNodes).forEach(function (node) {
      if (node.nodeType !== 3 || !node.textContent.trim()) return;
      var span = document.createElement('span');
      node.replaceWith(span);
      span.appendChild(node);
    });
  }

  function setupTreeSearch() {
    var input = $('.pd-tree-search input');
    if (!input) return;
    var cnt = $('.pd-tree-search .cnt');
    if (cnt) {
      var label = cnt.getAttribute('data-pd-count-label') || '项';
      cnt.innerHTML = '<span class="pd-search-total"></span> <span class="pd-search-unit"></span>';
      var unit = $('.pd-search-unit', cnt);
      unit.textContent = label;
      bindTreeText(unit, function (text) { cnt.setAttribute('data-pd-count-label', text); });
    }
    var editingPlaceholder = false;
    input.addEventListener('dblclick', function () {
      if (input.value || editingPlaceholder || input.closest('[data-no-edit]')) return;
      editingPlaceholder = true;
      input.value = input.placeholder;
      input.select();
    });
    input.addEventListener('input', function () { if (!editingPlaceholder) updateTreeSearch(); });
    input.addEventListener('keydown', function (e) {
      if (!editingPlaceholder || e.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return;
      e.preventDefault();
      e.stopPropagation();
      input.blur();
    });
    input.addEventListener('blur', function () {
      if (!editingPlaceholder) return;
      var text = input.value.trim();
      editingPlaceholder = false;
      input.value = '';
      if (text && text !== input.placeholder) {
        input.placeholder = text;
        setDirty(true);
      }
    });
    updateTreeSearch();
  }

  function setupTreeEditing() {
    var tree = $('.pd-tree');
    if (!tree) return;
    $all('.pd-brand-copy p, .pd-tree-actions button', tree).forEach(wrapTreeText);
    $all('.pd-logo, .pd-brand-copy h1, .pd-brand-copy p > span, .pd-brand-copy p b, .pd-tree-title > span, .pd-tree-foot', tree)
      .forEach(function (el) { bindTreeText(el); });

    var status = $('[data-pd-status]', tree);
    if (status) {
      if (!status.hasAttribute('data-pd-ready-label')) {
        status.setAttribute('data-pd-ready-label', status.textContent.trim() || READY_LABEL);
      }
      status.addEventListener('dblclick', function () {
        statusMessage = '';
        paintStatus();
      });
      var editingDirtyLabel;
      status.addEventListener('focus', function () { editingDirtyLabel = dirtyFlag; });
      bindTreeText(status, function (text) {
        status.setAttribute(editingDirtyLabel ? 'data-pd-dirty-label' : 'data-pd-ready-label', text);
      });
      status.addEventListener('blur', paintStatus);
    }
  }

  function bindTreeButton(selector, action) {
    var button = $(selector);
    if (!button) return;
    var label = $('span', button);
    bindTreeText(label);
    bindTreeAction(button, label, action);
  }

  /* 4b. 原型通用文本编辑：每个含直接文本的元素都可双击；
   * 点到图标/容器时，向上找文本宿主，再向下找最近的文本叶子。 */
  var TEXT_BLOCK = 'script,style,svg,path,input,textarea,select,option,img,[contenteditable],[data-no-edit]';
  var TEXT_DECOR = 'i,svg,path';

  function hasOwnText(el) {
    if (!el || !el.childNodes) return false;
    for (var i = 0; i < el.childNodes.length; i++) {
      var n = el.childNodes[i];
      if (n.nodeType === 3 && n.textContent.trim()) return true;
    }
    return false;
  }

  function textLeafInside(el, root) {
    if (!el || !el.querySelectorAll) return null;
    var nodes = $all('*', el);
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (node.closest(TEXT_BLOCK) || node.matches(TEXT_DECOR)) continue;
      if (hasOwnText(node) && root.contains(node)) return node;
    }
    return null;
  }

  function editableTextHost(target, x, y, root) {
    var seed = target && target.nodeType === 1 ? target : target && target.parentElement;
    if (!seed || !root.contains(seed) || seed.closest(TEXT_BLOCK)) return null;

    /* 浏览器原生 hit-testing：优先取双击位置所在的真实文本节点 */
    try {
      var range = document.caretRangeFromPoint && document.caretRangeFromPoint(x, y);
      if (range && range.startContainer && range.startContainer.nodeType === 3) {
        var parent = range.startContainer.parentElement;
        if (parent && root.contains(parent) && !parent.closest(TEXT_BLOCK) && !parent.matches(TEXT_DECOR)) return parent;
      }
    } catch (e) { /* 使用 DOM 回退 */ }

    for (var el = seed; el && el !== root; el = el.parentElement) {
      if (!el.closest(TEXT_BLOCK) && !el.matches(TEXT_DECOR) && hasOwnText(el)) return el;
    }

    /* 点中纯图标或无直属文本的容器时，优先编辑其中最近的文本叶子 */
    for (var box = seed; box && box !== root.parentElement; box = box.parentElement) {
      if (box.closest(TEXT_BLOCK)) break;
      var leaf = textLeafInside(box, root);
      if (leaf) return leaf;
      if (box === root) break;
    }
    return null;
  }

  function setupAutoEdit() {
    $all('.pd-proto-body').forEach(function (root) {
      $all('*', root).forEach(function (el) {
        if (el.closest(TEXT_BLOCK) || el.matches(TEXT_DECOR)) return;
        if (hasOwnText(el)) el.classList.add('pd-edit-hover');
      });
      if (!root.__pdAutoEditBound) {
        root.__pdAutoEditBound = true;
        root.addEventListener('dblclick', function (e) {
          if (webToolOn()) return;
          var host = editableTextHost(e.target, e.clientX, e.clientY, root);
          if (!host) return;
          var gotoAction = host.closest('[data-goto]');
          if (gotoAction) clearTimeout(gotoAction.__pdGotoTimer);
          e.preventDefault();
          e.stopPropagation();
          if (!host.__pdEditable) makeEditable(host, false);
          startEdit(host, false);
        });
      }
      /* 输入控件：直接可输入；input/change 时同步 value 到 attribute（序列化保留） */
      $all('input, textarea, select', root).forEach(function (el) {
        if (el.hasAttribute('data-pd-demo-input')) return;
        if (el.__pdInputBound) return;
        el.__pdInputBound = true;
        el.addEventListener('input', function () {
          syncValueAttr(el);
          setDirty(true);
        });
        el.addEventListener('change', function () { syncValueAttr(el); setDirty(true); });
      });
    });
  }

  function syncValueAttr(el) {
    if (el.tagName === 'TEXTAREA') { el.textContent = el.value; return; }
    if (el.tagName === 'SELECT') {
      $all('option', el).forEach(function (o) {
        if (o.value === el.value) o.setAttribute('selected', '');
        else o.removeAttribute('selected');
      });
      return;
    }
    if (el.type === 'checkbox' || el.type === 'radio') {
      if (el.checked) el.setAttribute('checked', ''); else el.removeAttribute('checked');
      return;
    }
    if (el.value) el.setAttribute('value', el.value); else el.removeAttribute('value');
  }

  /* 4c. 文案锚点：用户可见的动态文案（弹窗 / 提示 / 脚本拼接句）统一写进 #pd-copy，
   * 脚本经 pdCopy(key, vars) 读取。锚点是 DOM 文本叶子，双击编辑与序列化天然保留——
   * 从根上避免「页面文字改了、JS 里那份没改」的双副本漂移。 */
  var copyPanel = null;

  function copyRoot() { return document.getElementById('pd-copy'); }

  function copyDef(key) {
    var root = copyRoot();
    if (!root || !key) return null;
    var defs = $all('[data-copy]', root);
    for (var i = 0; i < defs.length; i++) {
      if (defs[i].getAttribute('data-copy') === key) return defs[i];
    }
    return null;
  }

  function copyKeys(text) {
    var out = [];
    String(text || '').replace(/\{(\w+)\}/g, function (m, name) {
      if (out.indexOf(name) === -1) out.push(name);
      return m;
    });
    return out;
  }

  /* 取文案并插值：缺 key / 缺变量都保留原样并告警，评审时立刻能看到哪条没接上 */
  function pdCopy(key, vars) {
    var def = copyDef(key);
    if (!def) {
      console.warn('[proto-draw] 缺少文案锚点：' + key + '（应写在 #pd-copy > [data-copy]）');
      return key;
    }
    return def.textContent.replace(/\{(\w+)\}/g, function (m, name) {
      if (!vars || vars[name] == null) {
        console.warn('[proto-draw] 文案 ' + key + ' 缺少变量 {' + name + '}');
        return m;
      }
      return String(vars[name]);
    });
  }

  /* 旧产物没有文案入口时补一个按钮，重跑注入即可获得 */
  function ensureCopyButton() {
    if ($('[data-pd-copy-btn]')) return;
    var actions = $('.pd-tree-actions');
    if (!actions) return;
    var btn = document.createElement('button');
    btn.className = 'pd-zbtn';
    btn.setAttribute('data-pd-copy-btn', '');
    btn.setAttribute('aria-pressed', 'false');
    btn.title = '文案锚点：弹窗 / 提示等动态文案的唯一来源';
    btn.textContent = '🔤 文案';
    var webtool = $('[data-pd-webtool-btn]', actions);
    if (webtool && webtool.parentNode === actions) actions.insertBefore(btn, webtool);
    else actions.appendChild(btn);
  }

  function buildCopyPanel() {
    var mask = document.createElement('div');
    mask.className = 'pd-copy-mask';
    mask.innerHTML =
      '<div class="pd-copy-panel" role="dialog" aria-modal="true" aria-label="文案锚点">' +
        '<div class="pd-copy-head">' +
          '<span class="pd-copy-title">文案</span>' +
          '<span class="pd-copy-sub">双击条目改字 · 花括号里的变量由脚本传入，别删</span>' +
          '<button class="pd-copy-close" aria-label="关闭">✕</button>' +
        '</div>' +
        '<div class="pd-copy-list"></div>' +
        '<div class="pd-copy-foot">改完用「保存到原件」写进 HTML · 脚本调用 <code>pdCopy(key, vars)</code></div>' +
      '</div>';
    mask.addEventListener('click', function (e) {
      if (e.target === mask || e.target.closest('.pd-copy-close')) closeCopyPanel();
    });
    document.body.appendChild(mask);
    return mask;
  }

  function renderCopyList() {
    if (!copyPanel) return;
    var list = $('.pd-copy-list', copyPanel);
    if (!list) return;
    var root = copyRoot();
    var defs = root ? $all('[data-copy]', root) : [];
    list.innerHTML = '';
    if (!defs.length) {
      var empty = document.createElement('div');
      empty.className = 'pd-copy-empty';
      empty.textContent = '还没有文案锚点。弹窗、提示、由脚本拼接的句子都写进 #pd-copy，脚本改用 pdCopy(key, vars) 读取。';
      list.appendChild(empty);
      return;
    }
    defs.forEach(function (def) {
      var item = document.createElement('div');
      item.className = 'pd-copy-item';

      var code = document.createElement('code');
      code.className = 'pd-copy-key';
      code.textContent = def.getAttribute('data-copy') || '';

      var text = document.createElement('div');
      text.className = 'pd-copy-text';
      text.textContent = def.textContent;

      var vars = copyKeys(def.textContent);
      var chips = document.createElement('div');
      chips.className = 'pd-copy-vars';
      if (vars.length) {
        vars.forEach(function (name) {
          var chip = document.createElement('span');
          chip.textContent = '{' + name + '}';
          chips.appendChild(chip);
        });
      } else {
        chips.textContent = '整句固定，无变量';
      }

      item.appendChild(code);
      item.appendChild(text);
      item.appendChild(chips);
      list.appendChild(item);

      makeEditable(text, false, function (value) {
        var next = value.replace(/\s+/g, ' ').trim();
        if (!next) { text.textContent = def.textContent; return; }
        if (next === def.textContent) return;
        def.textContent = next;
        setDirty(true);
        setTimeout(renderCopyList, 0);
      });
    });
  }

  function openCopyPanel() {
    if (!copyPanel) copyPanel = buildCopyPanel();
    renderCopyList();
    copyPanel.classList.add('show');
    var btn = $('[data-pd-copy-btn]');
    if (btn) { btn.classList.add('on'); btn.setAttribute('aria-pressed', 'true'); }
    if (tour.active) endTour();
  }

  function closeCopyPanel() {
    if (!copyPanel || !copyPanel.classList.contains('show')) return;
    var editing = $('.pd-copy-mask [contenteditable]');
    if (editing) editing.blur();
    copyPanel.classList.remove('show');
    var btn = $('[data-pd-copy-btn]');
    if (btn) { btn.classList.remove('on'); btn.setAttribute('aria-pressed', 'false'); }
  }

  function toggleCopyPanel() {
    if (copyPanel && copyPanel.classList.contains('show')) closeCopyPanel();
    else openCopyPanel();
  }

  /* 4d. 原型框内原生滚动：只让内容区滚动，标题栏 / 状态栏 / tabbar 固定。 */
  function setupPrototypeScrolling() {
    $all('.pd-proto-body').forEach(function (proto) {
      $all('.app-main, .app-sidebar, .sidebar-apps, .mobile-content, .mobile-sheet__body', proto).forEach(function (scroller) {
        scroller.classList.add('pd-scroll-region');
        scroller.setAttribute('tabindex', '0');
        var pending = false;
        function update() {
          if (pending) return;
          pending = true;
          requestAnimationFrame(function () {
            pending = false;
            scroller.classList.toggle('is-scrollable-x', scroller.scrollWidth > scroller.clientWidth + 1);
            scroller.classList.toggle('is-scrollable-y', scroller.scrollHeight > scroller.clientHeight + 1);
          });
        }
        scroller.addEventListener('scroll', update, { passive: true });
        if (window.ResizeObserver) {
          scroller.__pdResizeObserver = new ResizeObserver(update);
          scroller.__pdResizeObserver.observe(scroller);
        }
        if (window.MutationObserver) {
          scroller.__pdMutationObserver = new MutationObserver(update);
          scroller.__pdMutationObserver.observe(scroller, {
            subtree: true, childList: true, characterData: true, attributes: true
          });
        }
        update();
      });
    });
  }

  /* 全局 Esc：退出编辑（各编辑单元自行处理更细的 Esc） */
  document.addEventListener('keydown', function (e) {
    if (e.isComposing) return;
    /* 网页工具开关：模态框打开时左栏不可点，用快捷键仍可进入编辑 */
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && (e.key === 'e' || e.key === 'E')) {
      e.preventDefault();
      if (webToolOn()) closeWebTool(); else openWebTool();
      return;
    }
    if (webToolOn()) {
      if ((e.metaKey || e.ctrlKey) && (e.key === 'z' || e.key === 'Z')) {
        var tag = e.target && e.target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        e.preventDefault();
        if (webToolHistory) {
          if (e.shiftKey) webToolHistory.redo(); else webToolHistory.undo();
        }
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') return;
    }
    if (e.key === 'Escape') {
      var editing = $('[contenteditable="true"], [contenteditable="plaintext-only"]');
      var dialog = $('.pd-proto-body dialog:modal');
      if (editing) {
        editing.blur();
        if (dialog) e.preventDefault();
        return;
      }
      if (dialog) return;
      var gmask = $('.pd-graph-mask.show');
      if (gmask) { graphZoom.close && graphZoom.close(); return; }
      var mask = $('.pd-orig-mask.show');
      if (mask) { mask.classList.remove('show'); return; }
      if (copyPanel && copyPanel.classList.contains('show')) { closeCopyPanel(); return; }
      if (tour.active) endTour();
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable], .pd-scroll-region')) return;
      stepSite(e.key === 'ArrowLeft' ? -1 : 1);
    }
    if ((e.metaKey || e.ctrlKey) && (e.key === 's' || e.key === 'S')) {
      e.preventDefault();
      if (e.shiftKey) saveAsFile(); else saveOriginalFile();
    }
  });

  /* ════════════════ 5. mermaid 图卡 ════════════════ */
  function setupFlowCard(card, index) {
    var stage = $('.pd-flow-card__stage', card);
    var sourceEl = $('script.pd-flow-source', card);
    var editor = $('.pd-flow-card__editor', card);
    var textarea = $('textarea', editor || card);
    var errorBox = $('.pd-flow-card__error', card);
    var editBtn = $('[data-pd-flow-edit]', card);
    var copyBtn = $('[data-pd-flow-copy]', card);
    var resetBtn = $('[data-pd-flow-reset]', card);
    var commitBtn = $('[data-pd-flow-commit]', card);
    var cancelBtn = $('[data-pd-flow-cancel]', card);
    if (!stage || !sourceEl) return;

    var initial = unescapeScript((sourceEl.textContent || '').replace(/^\s*\n/, '')).trim();
    var draftKey = 'pd:flow-draft:' + location.pathname + '#' + (card.getAttribute('data-diagram') || index);
    var state = { current: initial, origin: initial };

    card.__pdFlow = {
      isDirty: function () { return state.current !== state.origin; },
      draftKey: draftKey,
      commit: function () { if (editor && !editor.hidden) commit(false); }
    };

    function showError(msg) {
      if (!errorBox) return;
      errorBox.hidden = !msg;
      errorBox.textContent = msg || '';
      if (commitBtn) commitBtn.disabled = !!msg;
    }
    function cleanError(err) {
      var m = (err && (err.str || err.message)) || String(err);
      return m.split('\n').slice(0, 6).join('\n').slice(0, 400);
    }
    function paint() {
      if (!window.mermaid) { showError('未注入 mermaid 运行时：检查 @proto-draw:mermaid 标记块'); return; }
      showError('');
      renderMermaid(stage, state.current).catch(function (err) { showError(cleanError(err)); });
    }
    function commit(close) {
      if (!textarea) return;
      var next = textarea.value;
      if (!next.trim()) { showError('源码为空，未保存'); return; }
      var safe = escapeScript(next);
      if (sourceEl.textContent.trim() !== safe) setDirty(true);
      sourceEl.textContent = safe;
      state.current = next;
      storageRemove(draftKey);
      if (close && editor) editor.hidden = true;
      paint();
    }
    function reset() {
      state.current = state.origin;
      sourceEl.textContent = escapeScript(state.origin);
      if (textarea) textarea.value = state.origin;
      storageRemove(draftKey);
      showError('');
      paint();
    }

    if (textarea) {
      textarea.addEventListener('input', function () {
        storageSet(draftKey, textarea.value);
        clearTimeout(setupFlowCard._t);
        setupFlowCard._t = setTimeout(function () {
          if (!window.mermaid || !textarea.value.trim()) return;
          renderMermaid(stage, textarea.value).then(function () { showError(''); }).catch(function (err) { showError(cleanError(err)); });
        }, 400);
      });
      textarea.addEventListener('keydown', function (e) {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); commit(true); }
        if (e.key === 'Escape') { e.preventDefault(); reset(); if (editor) editor.hidden = true; }
      });
    }
    if (editBtn) editBtn.addEventListener('click', function () {
      if (!editor || !textarea) return;
      if (!editor.hidden) { editor.hidden = true; return; }
      textarea.value = state.current;
      editor.hidden = false;
      textarea.focus();
    });
    if (commitBtn) commitBtn.addEventListener('click', function () { commit(true); });
    if (cancelBtn) cancelBtn.addEventListener('click', function () { reset(); if (editor) editor.hidden = true; });
    if (resetBtn) resetBtn.addEventListener('click', function () {
      if (state.current !== state.origin && !window.confirm('恢复到打开页面时的源码？当前修改会丢弃。')) return;
      reset();
    });
    if (copyBtn) copyBtn.addEventListener('click', function () {
      var done = function () { flash('源码已复制'); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(state.current).then(done, function () {});
      }
    });
    /* 🖼 全屏查看：以图卡当前源码（含编辑中未保存的修改）在浮层现场渲染 */
    function currentSrc() {
      var editing = editor && !editor.hidden && textarea && textarea.value.trim();
      return editing ? textarea.value : state.current;
    }
    var zoomBtn = $('[data-pd-flow-zoom]', card);
    if (zoomBtn) zoomBtn.addEventListener('click', function () {
      openGraphZoom(currentSrc(), card.getAttribute('data-diagram'));
    });
    /* 单击图 = 全屏（与 PRD 内点图一致）；双击 = 编辑（300ms 定时器消歧，
     * 第二击落在窗口内则取消全屏交给 dblclick）。节点 click 跳站锚点优先。 */
    var zoomTimer = null;
    stage.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('a')) return;
      if (zoomTimer) { clearTimeout(zoomTimer); zoomTimer = null; return; }
      zoomTimer = setTimeout(function () {
        zoomTimer = null;
        openGraphZoom(currentSrc(), card.getAttribute('data-diagram'));
      }, 300);
    });
    /* 双击图进入编辑 */
    stage.addEventListener('dblclick', function (e) {
      if (e.target.closest('a')) return;
      if (zoomTimer) { clearTimeout(zoomTimer); zoomTimer = null; }
      if (editBtn) editBtn.click();
    });

    /* 草稿恢复提示 */
    var draft = storageGet(draftKey);
    if (draft && draft.trim() && draft.trim() !== initial) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'pd-flow-card__draft';
      chip.textContent = '恢复上次未保存的修改';
      chip.addEventListener('click', function () {
        state.current = draft;
        sourceEl.textContent = escapeScript(draft);
        if (textarea) textarea.value = draft;
        chip.remove();
        paint();
      });
      var head = $('.pd-flow-card__head', card);
      var actions = $('.pd-flow-card__actions', card);
      if (head && actions) head.insertBefore(chip, actions);
    }

    paint();
  }

  function flash(text) {
    statusMessage = text;
    paintStatus();
    clearTimeout(flash._t);
    flash._t = setTimeout(function () { statusMessage = ''; paintStatus(); }, 2400);
  }

  /* ════════════════ 6. 原型图内流转（data-goto 属性，值=目标站点 id） ════════════════ */
  /* 原型元素 / 功能概览条目挂 data-goto（目标站 id）→ 点击切到目标站（分叉流转的页内路径）。
   * 徽标用 CSS 伪元素渲染（attr 读取），不进 DOM——序列化零残留。
   * 流转模式：section 标题行「⇄ 流转」开关点亮全站出流转。 */
  function setupFlowGoto() {
    $all('[data-goto]').forEach(function (el) {
      var target = el.getAttribute('data-goto');
      el.addEventListener('click', function (e) {
        if (webToolOn()) return;
        if (e.target.closest && e.target.closest('[contenteditable]')) return;
        e.stopPropagation();
        var site = getSite(target);
        if (!site) return;
        function navigate() {
          el.__pdGotoTimer = null;
          var fromTitle = getSite(activeSiteId);
          setActiveSite(target);
          flash('流转：' + (fromTitle ? fromTitle.title : activeSiteId) + ' → ' + site.title);
        }
        if (el.closest('.macos-window, .mobile-frame')) {
          if (e.detail > 1) { clearTimeout(el.__pdGotoTimer); return; }
          clearTimeout(el.__pdGotoTimer);
          el.__pdGotoTimer = setTimeout(navigate, 260);
        } else {
          navigate();
        }
      });
      el.addEventListener('dblclick', function () { clearTimeout(el.__pdGotoTimer); });
      /* title 提示补全（生成时可写 data-goto-label 作完整说明） */
      if (!el.getAttribute('title')) {
        var s = getSite(target);
        var label = el.getAttribute('data-goto-label');
        el.setAttribute('title', '流转到：' + (label || (s ? s.title : target)));
      }
    });
    /* 评审标记由标题行按钮开启，状态在各原型站同步。 */
    var flowButtons = $all('[data-pd-flows]');
    flowButtons.forEach(function (btn) {
      btn.setAttribute('aria-pressed', 'false');
      btn.addEventListener('click', function () {
        var on = document.body.classList.toggle('pd-flows-on');
        flowButtons.forEach(function (b) {
          b.classList.toggle('on', on);
          b.setAttribute('aria-pressed', String(on));
        });
      });
    });
  }

  /* ════════════════ 6b. 功能概览 ↔ 原型 双向高亮联动 ════════════════ */
  /* 原型元素挂 data-comp=<key>（通用组件）或 data-change=<N 纯编号>（改版修改点，红框）；
   * 同页功能概览 li 挂 data-target=<key>（多对一逗号分隔；修改点 key 为 change-N）。
   * 注意：本文件注释中的属性示例一律写无引号形态，避免被 validate 的 HTML 属性正则误扫。
   * 悬停说明可在图中定位，悬停原型控件只突出对应说明。 */
  function compKeyOf(el) {
    if (el.hasAttribute('data-change')) return 'change-' + el.getAttribute('data-change');
    return el.getAttribute('data-comp') || '';
  }

  function setupDocLink() {
    /* 徽章定位保障：data-change 元素若为 static，补 relative（红色编号徽章是绝对定位；
     * 已定位元素不动——避免把 absolute 布局拽回文档流）。内联 style 随序列化保留，重开一致。 */
    $all('[data-change]').forEach(function (el) {
      if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
    });
    /* key → 原型内元素集合（按站点分组，避免跨站重名传染） */
    sites.forEach(function (s) {
      var doc = $('.pd-doc[data-site="' + s.id + '"]');
      if (!doc) return;

      function findComps(siteEl, key) {
        var out = [];
        $all('[data-comp], [data-change]', siteEl).forEach(function (el) {
          if (compKeyOf(el) === key) out.push(el);
        });
        return out;
      }
      function findBullets(key) {
        var out = [];
        $all('li[data-target]', doc).forEach(function (li) {
          var keys = (li.getAttribute('data-target') || '').split(',').map(function (k) { return k.trim(); });
          if (keys.indexOf(key) !== -1) out.push(li);
        });
        return out;
      }

      /* 正向：说明条目 → 原型组件 */
      $all('li[data-target]', doc).forEach(function (li) {
        var keys = (li.getAttribute('data-target') || '').split(',').map(function (k) { return k.trim(); }).filter(Boolean);
        var comps = [];
        keys.forEach(function (k) { comps = comps.concat(findComps(s.el, k)); });
        if (!comps.length) return;
        li.addEventListener('mouseenter', function () {
          li.classList.add('is-highlight');
          comps.forEach(function (c) { c.classList.add('is-highlight'); });
        });
        li.addEventListener('mouseleave', function () {
          li.classList.remove('is-highlight');
          comps.forEach(function (c) { c.classList.remove('is-highlight'); });
        });
      });

      /* 反向：原型组件 → 说明条目（子组件 stopPropagation 防父组件遮盖） */
      $all('[data-comp], [data-change]', s.el).forEach(function (comp) {
        var key = compKeyOf(comp);
        var bullets = findBullets(key);
        if (!bullets.length) return;
        comp.addEventListener('mouseenter', function (e) {
          e.stopPropagation();
          bullets.forEach(function (b) { b.classList.add('is-highlight'); });
        });
        comp.addEventListener('mouseleave', function (e) {
          e.stopPropagation();
          bullets.forEach(function (b) { b.classList.remove('is-highlight'); });
        });
      });
    });
  }

  /* ════════════════ 6c. 改动标注常驻模式（✎ 改动） ════════════════ */
  /* 默认只在悬停说明条目时显红框；评审要「一眼看全哪些是新增/修改」时点标题行「✎ 改动」，
   * body 挂 pd-changes-on 让本站全部 [data-change] 常驻显示（三态徽章见 app-layout.css）。
   * 状态跨站同步；无改动标记的站隐藏按钮（不留死开关）。 */
  function setupChangeMarks() {
    var btns = $all('[data-pd-changes]');
    if (!btns.length) return;
    btns.forEach(function (btn) {
      var body = btn.closest('.pd-proto-body');
      var hasMarks = body ? !!$('[data-change]', body) : !!$('[data-change]');
      if (!hasMarks) { btn.hidden = true; return; }
      btn.setAttribute('aria-pressed', 'false');
      btn.addEventListener('click', function () {
        var on = document.body.classList.toggle('pd-changes-on');
        btns.forEach(function (b) {
          if (b.hidden) return;
          b.classList.toggle('on', on);
          b.setAttribute('aria-pressed', String(on));
        });
      });
    });
  }

  /* ════════════════ 7. 原图浮层 ════════════════ */
  function setupOrigShots() {
    $all('.pd-proto-body').forEach(function (body) {
      var img = $('.pd-orig-img img', body);
      var btn = $('[data-pd-orig-btn]', body);
      if (!img || !btn) return; /* 无截图：按钮按骨架规范不渲染 */
      btn.hidden = false;
      btn.addEventListener('click', function () {
        var mask = $('.pd-orig-mask');
        if (!mask) return;
        var viewImg = $('.pd-orig-view img', mask);
        if (viewImg) viewImg.src = img.getAttribute('src');
        var cap = $('[data-pd-orig-cap]', mask);
        if (cap) {
          var title = body.closest('.pd-site');
          cap.textContent = '截图仅作对照 · 原型为新绘制' + (title ? ' · ' + title.getAttribute('data-title') : '');
        }
        mask.classList.add('show');
      });
    });
    var mask = $('.pd-orig-mask');
    if (mask) {
      mask.addEventListener('click', function (e) {
        if (e.target === mask || e.target.closest('.pd-orig-close')) mask.classList.remove('show');
      });
    }
  }

  /* ════════════════ 7b. 图形全屏查看器（全屏现场渲染 mermaid 源码） ════════════════ */
  /* PRD 内 mermaid 与旧版图卡共用。打开时以**源码**在浮层舞台
   * 现场渲染（renderMermaid：同一渲染引擎、同一主题、同一防抖队列），非截图非搬运；
   * 图卡内原图全程不动。全屏内容 = 图卡当前源码（含编辑中未保存的修改）。
   * 滚轮缩放（以鼠标为中心）/ 拖拽平移 / 100% / 适配；节点 click 跳站保留（切站自动收起）；
   * Esc 或点空白关闭。shell 由 setupGraphZoomShell 建一次，序列化剥离（运行时产物）。 */
  var graphZoom = { mask: null, stage: null, st: null, drag: null };

  function closeGraphZoom() {
    if (!graphZoom.mask) return;
    graphZoom.mask.classList.remove('show');
    graphZoom.stage.innerHTML = ''; /* 渲染产物即用即弃；图卡原图从未被动，无需归还 */
    graphZoom.drag = null;
  }

  function setupGraphZoomShell() {
    if (graphZoom.mask || !document.body) return;
    var mask = document.createElement('div');
    mask.className = 'pd-graph-mask';
    mask.innerHTML =
      '<div class="pd-graph-tools">' +
        '<span class="pd-graph-cap" data-pd-graph-cap></span>' +
        '<span class="pd-graph-hint">滚轮缩放 · 拖拽平移 · 点节点跳转 · Esc 关闭</span>' +
        '<button class="pd-zbtn" data-pd-gz="fit">⤢ 适配</button>' +
        '<button class="pd-zbtn" data-pd-gz="100">100%</button>' +
        '<button class="pd-zbtn" data-pd-gz="in">＋</button>' +
        '<button class="pd-zbtn" data-pd-gz="out">－</button>' +
        '<span class="pd-zval" data-pd-gz-val>100%</span>' +
        '<button class="pd-zbtn" data-pd-gz="close">✕</button>' +
      '</div>' +
      '<div class="pd-graph-stage"></div>';
    document.body.appendChild(mask);
    graphZoom.mask = mask;
    graphZoom.stage = $('.pd-graph-stage', mask);

    var st = { x: 0, y: 0, scale: 1 };
    graphZoom.st = st;

    function apply() {
      var holder = $('.pd-graph-holder', graphZoom.stage);
      if (holder) holder.style.transform = 'translate(' + st.x + 'px,' + st.y + 'px) scale(' + st.scale + ')';
      var val = $('[data-pd-gz-val]', mask);
      if (val) val.textContent = Math.round(st.scale * 100) + '%';
    }
    function fit() {
      var holder = $('.pd-graph-holder', graphZoom.stage);
      if (!holder) return;
      var cw = graphZoom.stage.clientWidth, ch = graphZoom.stage.clientHeight;
      var pw = holder.scrollWidth || holder.offsetWidth, ph = holder.scrollHeight || holder.offsetHeight;
      if (!pw || !ph) return;
      var s = Math.min(1, Math.min((cw - 60) / pw, (ch - 60) / ph));
      st.scale = Math.max(0.05, s);
      st.x = (cw - pw * st.scale) / 2;
      st.y = (ch - ph * st.scale) / 2;
      apply();
    }
    function zoomAt(cx, cy, factor) {
      var ns = Math.min(8, Math.max(0.05, st.scale * factor));
      var k = ns / st.scale;
      st.x = cx - (cx - st.x) * k;
      st.y = cy - (cy - st.y) * k;
      st.scale = ns;
      apply();
    }

    graphZoom.stage.addEventListener('wheel', function (e) {
      e.preventDefault();
      var rect = graphZoom.stage.getBoundingClientRect();
      zoomAt(e.clientX - rect.left, e.clientY - rect.top, e.deltaY < 0 ? 1.12 : 1 / 1.12);
    }, { passive: false });
    graphZoom.stage.addEventListener('mousedown', function (e) {
      if (e.button !== 0) return;
      graphZoom.drag = { x: e.clientX, y: e.clientY, sx: st.x, sy: st.y };
      e.preventDefault();
    });
    window.addEventListener('mousemove', function (e) {
      if (!graphZoom.drag) return;
      st.x = graphZoom.drag.sx + (e.clientX - graphZoom.drag.x);
      st.y = graphZoom.drag.sy + (e.clientY - graphZoom.drag.y);
      apply();
    });
    window.addEventListener('mouseup', function () { graphZoom.drag = null; });
    $all('[data-pd-gz]', mask).forEach(function (b) {
      b.addEventListener('click', function () {
        var z = b.getAttribute('data-pd-gz');
        var rect = graphZoom.stage.getBoundingClientRect();
        if (z === 'in') zoomAt(rect.width / 2, rect.height / 2, 1.25);
        else if (z === 'out') zoomAt(rect.width / 2, rect.height / 2, 1 / 1.25);
        else if (z === '100') { st.scale = 1; st.x = 20; st.y = 20; apply(); }
        else if (z === 'fit') fit();
        else if (z === 'close') closeGraphZoom();
      });
    });
    mask.addEventListener('mousedown', function (e) { if (e.target === mask) closeGraphZoom(); });
    graphZoom.apply = apply;
    graphZoom.fit = fit;
    graphZoom.close = closeGraphZoom;
  }

  /* 打开全屏：source = mermaid 源码（图卡当前态 / PRD mermaid 块），浮层内现场渲染 */
  function openGraphZoom(source, name) {
    setupGraphZoomShell();
    if (!graphZoom.mask || !window.mermaid) return;
    if (!source || !source.trim()) { flash('源码为空'); return; }
    var holder = document.createElement('div');
    holder.className = 'pd-graph-holder';
    graphZoom.stage.innerHTML = '';
    graphZoom.stage.appendChild(holder);
    var cap = $('[data-pd-graph-cap]', graphZoom.mask);
    if (cap) cap.textContent = name || '图形全屏';
    graphZoom.st.x = 0; graphZoom.st.y = 0; graphZoom.st.scale = 1;
    graphZoom.mask.classList.add('show');
    /* 现场渲染：与图卡同一渲染管线（主题 token / 防抖队列 / 锚点绑定） */
    renderMermaid(holder, source).then(function () {
      requestAnimationFrame(function () { graphZoom.fit && graphZoom.fit(); });
    }).catch(function (err) {
      flash('渲染失败：' + String((err && (err.str || err.message)) || err).slice(0, 80));
      closeGraphZoom();
    });
  }

  /* ════════════════ 7. PRD 渲染与编辑 ════════════════ */

  /* 轻量 markdown → HTML（标题/列表/表格/代码块/mermaid/引用/行内元素） */
  function renderMd(md) {
    var lines = String(md).replace(/\r\n?/g, '\n').split('\n');
    var out = [];
    var i = 0;
    var listStack = [];

    function closeLists() { while (listStack.length) out.push('</' + listStack.pop() + '>'); }
    function inline(s) {
      return esc(s)
        .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, function (_, text, href) {
          var safeHref = href.replace(/"/g, '&quot;');
          if (/^#site-[\w-]+$/.test(href)) return '<a href="' + safeHref + '" data-pd-md-site>' + text + '</a>';
          return '<a href="' + safeHref + '" target="_blank" rel="noopener">' + text + '</a>';
        });
    }

    while (i < lines.length) {
      var line = lines[i];

      /* 代码块 / mermaid */
      var fence = line.match(/^```(\w*)\s*$/);
      if (fence) {
        closeLists();
        var lang = fence[1];
        var buf = [];
        i++;
        while (i < lines.length && !/^```\s*$/.test(lines[i])) { buf.push(lines[i]); i++; }
        i++;
        if (lang === 'mermaid') {
          out.push('<div class="pd-md-mermaid"><pre>' + esc(buf.join('\n')) + '</pre></div>');
        } else {
          out.push('<pre><code>' + esc(buf.join('\n')) + '</code></pre>');
        }
        continue;
      }

      /* 标题 */
      var h = line.match(/^(#{1,4})\s+(.*)$/);
      if (h) {
        closeLists();
        var lv = Math.min(4, h[1].length) + 0;
        out.push('<h' + lv + '>' + inline(h[2]) + '</h' + lv + '>');
        i++; continue;
      }

      /* 水平线 */
      if (/^(---+|\*\*\*+)\s*$/.test(line)) { closeLists(); out.push('<hr>'); i++; continue; }

      /* 引用块 */
      if (/^>\s?/.test(line)) {
        closeLists();
        var qbuf = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) { qbuf.push(lines[i].replace(/^>\s?/, '')); i++; }
        out.push('<blockquote><p>' + qbuf.map(inline).join('<br>') + '</p></blockquote>');
        continue;
      }

      /* 表格 */
      if (/\|/.test(line) && i + 1 < lines.length && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1])) {
        closeLists();
        var head = line.split('|').map(function (c) { return c.trim(); }).filter(function (c, idx, arr) { return !(c === '' && (idx === 0 || idx === arr.length - 1)); });
        i += 2;
        var rows = [];
        while (i < lines.length && /\|/.test(lines[i]) && lines[i].trim()) {
          rows.push(lines[i].split('|').map(function (c) { return c.trim(); }).filter(function (c, idx, arr) { return !(c === '' && (idx === 0 || idx === arr.length - 1)); }));
          i++;
        }
        out.push('<table><thead><tr>' + head.map(function (c) { return '<th>' + inline(c) + '</th>'; }).join('') + '</tr></thead><tbody>' +
          rows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + inline(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>');
        continue;
      }

      /* 无序列表 */
      if (/^[-*+]\s+/.test(line)) {
        if (listStack[listStack.length - 1] !== 'ul') { closeLists(); out.push('<ul>'); listStack.push('ul'); }
        out.push('<li>' + inline(line.replace(/^[-*+]\s+/, '')) + '</li>');
        i++; continue;
      }
      /* 有序列表 */
      if (/^\d+[.)]\s+/.test(line)) {
        if (listStack[listStack.length - 1] !== 'ol') { closeLists(); out.push('<ol>'); listStack.push('ol'); }
        out.push('<li>' + inline(line.replace(/^\d+[.)]\s+/, '')) + '</li>');
        i++; continue;
      }

      /* 空行 */
      if (!line.trim()) { closeLists(); i++; continue; }

      /* 段落 */
      closeLists();
      var pbuf = [line];
      i++;
      while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|>|[-*+]\s|\d+[.)]\s|---)/.test(lines[i]) && !/\|/.test(lines[i])) {
        pbuf.push(lines[i]); i++;
      }
      out.push('<p>' + inline(pbuf.join(' ')) + '</p>');
    }
    closeLists();
    return out.join('\n');
  }

  /* PRD 站控制器 */
  var prd = { src: '', rendered: false };

  function getPrdSource() {
    var el = $('#pd-prd-source');
    return el ? unescapeScript(el.textContent || '').replace(/^\s*\n/, '') : '';
  }

  function renderPrdView() {
    var view = $('.pd-prd-view');
    if (!view) return;
    prd.src = getPrdSource();
    view.innerHTML = '<div class="pd-md pd-prd-paper">' + renderMd(prd.src) + '</div>';
    /* mermaid 块渲染 */
    $all('.pd-md-mermaid', view).forEach(function (box, idx) {
      var pre = $('pre', box);
      var src = pre ? pre.textContent : '';
      if (src && window.mermaid) {
        renderMermaid(box, src).then(function () {
          /* pre 藏而非删：全屏查看时还要读源码现场渲染 */
          if (pre) pre.style.display = 'none';
          var svg = $('svg', box);
          if (svg) {
            svg.style.cursor = 'zoom-in';
            svg.addEventListener('click', function (e) {
              if (!e.target.closest('a')) openGraphZoom(src, 'PRD 图 ' + (idx + 1));
            });
          }
        }).catch(function () { /* 保留源码 */ });
      }
    });
    /* md 内 #site-xxx 链接 → 切站 */
    $all('a[data-pd-md-site]', view).forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        var id = a.getAttribute('href').slice(6);
        if (getSite(id)) setActiveSite(id);
      });
    });
    prd.rendered = true;
  }

  function setupPrd() {
    var body = $('.pd-prd-body');
    if (!body) return;
    renderPrdView();

    /* 模式切换 */
    var viewBtn = $('[data-pd-prd-view-btn]', body);
    var srcBtn = $('[data-pd-prd-src-btn]', body);
    var editor = $('.pd-prd-editor', body);
    var view = $('.pd-prd-view', body);
    var ta = editor ? $('textarea', editor) : null;

    function showMode(mode) {
      if (viewBtn) viewBtn.classList.toggle('on', mode === 'view');
      if (srcBtn) srcBtn.classList.toggle('on', mode === 'src');
      if (editor) editor.classList.toggle('on', mode === 'src');
      if (view) view.style.display = mode === 'view' ? '' : 'none';
      if (mode === 'src' && ta) { ta.value = getPrdSource(); ta.focus(); }
      if (mode === 'view') renderPrdView();
    }
    if (viewBtn) viewBtn.addEventListener('click', function () { showMode('view'); });
    if (srcBtn) srcBtn.addEventListener('click', function () { showMode('src'); });

    /* 源码编辑：⌘Enter 保存写回 + 重渲染 */
    if (ta) {
      ta.addEventListener('keydown', function (e) {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
          e.preventDefault();
          commitPrdSrc();
          showMode('view');
        }
        if (e.key === 'Escape') { e.preventDefault(); showMode('view'); }
      });
      var commitBtn = $('[data-pd-prd-commit]', body);
      if (commitBtn) commitBtn.addEventListener('click', function () { commitPrdSrc(); showMode('view'); });
    }

    /* 导出 PRD.md */
    var exportBtn = $('[data-pd-prd-export]', body);
    if (exportBtn) exportBtn.addEventListener('click', function () {
      var src = getPrdSource();
      var name = (document.title || 'PRD').split('·')[0].replace(/[\\/:*?"<>|]+/g, '-').trim() || 'PRD';
      var blob = new Blob([src], { type: 'text/markdown' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = name + '.md';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      flash('已导出 PRD.md，替换原文件即可');
    });
  }

  function commitPrdSrc() {
    var ta = $('.pd-prd-editor textarea');
    var el = $('#pd-prd-source');
    if (!ta || !el || !ta.value.trim()) return;
    if (el.textContent.trim() !== escapeScript(ta.value)) setDirty(true);
    el.textContent = escapeScript(ta.value);
    ta.textContent = '';
  }

  /* ════════════════ 8. 序列化保存 ════════════════ */
  function serializePage() {
    /* 左栏编辑提交后，生成站点树所需的数据已写回页面。 */
    var editor = document.activeElement;
    if (editor && editor.matches('.pd-tree [contenteditable], .pd-tree-search input')) editor.blur();
    /* 提交打开的 mermaid / PRD 源码编辑器。 */
    $all('.pd-flow-card').forEach(function (c) { if (c.__pdFlow) c.__pdFlow.commit(); });
    commitPrdSrc();

    /* live DOM 预处理：编辑器 textarea 清残留 */
    $all('.pd-flow-card__editor textarea').forEach(function (t) { t.textContent = ''; });

    var clone = document.documentElement.cloneNode(true);
    var search = $('.pd-tree-search input', clone);
    if (search) search.removeAttribute('value');
    var cnt = $('.pd-tree-search .cnt', clone);
    if (cnt) { cnt.textContent = ''; cnt.hidden = true; }

    /* 剥离运行时产物（重开时全部由脚本重建） */
    $all('.pd-flow-card__stage', clone).forEach(function (s) { s.innerHTML = ''; });
    $all('.pd-flow-card', clone).forEach(function (c) {
      c.classList.remove('is-editing', 'is-dirty');
      var ed = $('.pd-flow-card__editor', c);
      if (ed) ed.hidden = true;
      var ta = $('textarea', ed || c);
      if (ta) ta.textContent = '';
      var err = $('.pd-flow-card__error', c);
      if (err) { err.hidden = true; err.textContent = ''; }
      var chip = $('.pd-flow-card__draft', c);
      if (chip) chip.remove();
    });
    /* PRD 渲染视图：清空（源码在 #pd-prd-source，重开重渲染） */
    $all('.pd-prd-view', clone).forEach(function (v) { v.innerHTML = ''; });
    var savedSites = $all('.pd-site', clone);
    var firstSite = savedSites[0];
    if (firstSite && firstSite.getAttribute('data-type') === 'prd') {
      savedSites.forEach(function (site) { site.classList.toggle('active', site === firstSite); });
    }
    $all('.pd-prd-editor', clone).forEach(function (ed) { ed.classList.remove('on'); });
    $all('.pd-prd-mode', clone).forEach(function (m) { m.classList.toggle('on', m.hasAttribute('data-pd-prd-view-btn')); });
    var prdTa = $('.pd-prd-editor textarea', clone);
    if (prdTa) prdTa.textContent = '';
    /* 运行时生成的容器：树 */
    $all('.pd-tree-nav', clone).forEach(function (n) { n.innerHTML = ''; });
    /* 浮层 / 导览卡 / contenteditable 残留 / 流转模式 / 联动高亮 */
    $all('.pd-orig-mask', clone).forEach(function (m) { m.classList.remove('show'); });
    $all('.pd-tour', clone).forEach(function (t) { t.classList.remove('show'); });
    /* 文案浮层是运行时产物，锚点本体（#pd-copy）留在文件里 */
    $all('.pd-copy-mask', clone).forEach(function (m) { m.remove(); });
    $all('[contenteditable]', clone).forEach(function (el) { el.removeAttribute('contenteditable'); });
    $all('.is-highlight', clone).forEach(function (el) { el.classList.remove('is-highlight'); });
    $all('.pd-scroll-region', clone).forEach(function (el) {
      el.classList.remove('is-scrollable-x', 'is-scrollable-y');
    });
    /* 左栏收缩态复位（默认展开；展开/收起按钮由运行时重绘） */
    $all('.pd-stage', clone).forEach(function (st) {
      st.removeAttribute('data-tree');
    });
    $all('.pd-side-toggle', clone).forEach(function (b) { b.innerHTML = ''; });
    var cloneBody = $('body', clone) || clone;
    cloneBody.classList.remove('pd-flows-on');
    cloneBody.classList.remove('pd-changes-on');
    $all('[data-pd-flows]', clone).forEach(function (b) {
      b.classList.remove('on');
      b.setAttribute('aria-pressed', 'false');
    });
    $all('[data-pd-changes]', clone).forEach(function (b) {
      b.classList.remove('on');
      b.setAttribute('aria-pressed', 'false');
    });
    /* 注：input/select/textarea 的编辑值已在 input/change 事件时同步进 DOM 属性
     * （syncValueAttr），clone 自然保留，无需在此二次处理 */
    $all('[data-pd-demo-output]', clone).forEach(function (el) { el.textContent = ''; });
    $all('dialog[data-pd-demo-dialog][open]', clone).forEach(function (el) { el.removeAttribute('open'); });
    /* 左栏状态复位 */
    var status = $('[data-pd-status]', clone);
    if (status) { status.textContent = statusLabel(status, false); status.classList.remove('is-dirty'); }
    /* mermaid 临时节点 / 图形全屏查看器（运行时产物，重开重建） */
    $all('[id^="dpdrender-"]', clone).forEach(function (n) { n.remove(); });
    $all('.pd-graph-mask', clone).forEach(function (n) { n.remove(); });
    /* 网页工具运行时痕迹（工具条 / 选择层 / 拖拽标记） */
    cleanupWebToolClone(clone);

    return '<!DOCTYPE html>\n' + clone.outerHTML;
  }

  var ENTRY_FILE_NAME = 'index.html';

  function sourceFileName() {
    try {
      var name = decodeURIComponent((location.pathname || '').split('/').pop() || '');
      return name && /\.html?$/i.test(name) ? name : ENTRY_FILE_NAME;
    } catch (e) {
      return ENTRY_FILE_NAME;
    }
  }

  var HANDLE_DB = 'proto-draw-file-handles';
  var HANDLE_STORE = 'handles';

  function openHandleDb() {
    if (!window.indexedDB) return Promise.resolve(null);
    return new Promise(function (resolve) {
      var req = window.indexedDB.open(HANDLE_DB, 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(HANDLE_STORE)) db.createObjectStore(HANDLE_STORE);
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { resolve(null); };
    });
  }

  function handleKey() {
    return 'original:' + (location.pathname || ENTRY_FILE_NAME);
  }

  function dbGetHandle() {
    return openHandleDb().then(function (db) {
      if (!db) return null;
      return new Promise(function (resolve) {
        try {
          var req = db.transaction(HANDLE_STORE, 'readonly').objectStore(HANDLE_STORE).get(handleKey());
          req.onsuccess = function () { resolve(req.result || null); };
          req.onerror = function () { resolve(null); };
        } catch (e) { resolve(null); }
      });
    });
  }

  function dbSetHandle(handle) {
    return openHandleDb().then(function (db) {
      if (!db) return;
      return new Promise(function (resolve) {
        try {
          var req = db.transaction(HANDLE_STORE, 'readwrite').objectStore(HANDLE_STORE).put(handle, handleKey());
          req.onsuccess = function () { resolve(); };
          req.onerror = function () { resolve(); };
        } catch (e) { resolve(); }
      });
    });
  }

  function ensureWritePermission(handle) {
    if (!handle || !handle.queryPermission) return Promise.resolve(true);
    return handle.queryPermission({ mode: 'readwrite' }).then(function (state) {
      if (state === 'granted') return true;
      if (state === 'denied' || !handle.requestPermission) return false;
      return handle.requestPermission({ mode: 'readwrite' }).then(function (next) {
        return next === 'granted';
      });
    }).catch(function () { return false; });
  }

  function writeHandle(handle, blob) {
    return handle.createWritable().then(function (writable) {
      return writable.write(blob).then(function () { return writable.close(); });
    });
  }

  function completeSave(message) {
    setDirty(false);
    $all('.pd-flow-card').forEach(function (c) {
      if (c.__pdFlow) storageRemove(c.__pdFlow.draftKey);
    });
    flash(message);
  }

  function saveOriginalFile() {
    var blob = new Blob([serializePage()], { type: 'text/html' });
    if (!window.showOpenFilePicker) {
      if (window.showSaveFilePicker) {
        window.showSaveFilePicker({
          suggestedName: sourceFileName(),
          types: [{ description: 'HTML 原型', accept: { 'text/html': ['.html'] } }]
        }).then(function (handle) { return writeHandle(handle, blob).then(function () { return handle.name; }); })
          .then(function (name) { completeSave('已保存：' + name); })
          .catch(function (err) { if (err && err.name !== 'AbortError') download(blob); });
      } else {
        download(blob);
      }
      return Promise.resolve();
    }

    return dbGetHandle().then(function (handle) {
      return ensureWritePermission(handle).then(function (allowed) {
        if (handle && allowed) return { handle: handle, reused: true };
        flash('首次保存到原件：请选择当前 HTML 文件');
        return window.showOpenFilePicker({
          multiple: false,
          types: [{ description: 'HTML 原型', accept: { 'text/html': ['.html', '.htm'] } }]
        }).then(function (handles) {
          var picked = handles && handles[0];
          if (!picked) return null;
          if (!window.confirm('绑定并直接覆盖原文件：\n' + picked.name + '\n\n之后「保存到原件」会继续更新它。')) return null;
          return dbSetHandle(picked).then(function () { return { handle: picked, reused: false }; });
        });
      });
    }).then(function (result) {
      if (!result || !result.handle) return;
      return writeHandle(result.handle, blob).then(function () {
        completeSave('已保存到原件：' + result.handle.name);
      });
    }).catch(function (err) {
      if (err && err.name === 'AbortError') return;
      flash('保存到原件失败，可改用「另存为」');
    });
  }

  function saveAsFile() {
    var blob = new Blob([serializePage()], { type: 'text/html' });
    if (!window.showSaveFilePicker) {
      download(blob);
      return Promise.resolve();
    }
    return window.showSaveFilePicker({
      suggestedName: ENTRY_FILE_NAME,
      types: [{ description: 'HTML 原型', accept: { 'text/html': ['.html'] } }]
    }).then(function (handle) {
      return writeHandle(handle, blob).then(function () {
        completeSave('已另存为：' + handle.name);
      });
    }).catch(function (err) {
      if (err && err.name === 'AbortError') return;
      download(blob);
    });
  }

  function download(blob) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = ENTRY_FILE_NAME;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    flash('已下载，用它替换原文件');
  }

  /* ════════════════ 9. 左栏收缩（默认展开） ════════════════ */
  /* 状态挂在 .pd-stage 的 data-tree（collapsed = 收成窄条）；
   * 序列化时剥除属性 → 保存重开回到默认展开。图标内联 SVG，方向固定：
   * 收起钮箭头指向被收侧，展开钮箭头指向展开方向。
   * 每个按钮职责静态：collapse 钮 → 该栏收起；expand 钮 → 该栏展开。 */
  var TOGGLE_ICON = {
    left:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>',
    right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>'
  };

  function makeToggle(btn, side, panel, collapsed) {
    if (!btn) return;
    btn.type = 'button';
    btn.className = 'pd-side-toggle';
    btn.setAttribute('data-pd-side', side);
    btn.title = btn.getAttribute('aria-label') || (collapsed ? '收起' : '展开');
    btn.innerHTML = TOGGLE_ICON[side];
    btn.addEventListener('click', function () { setSideCollapsed(panel, collapsed); });
  }

  function setSideCollapsed(side, collapsed) {
    var stage = $('.pd-stage');
    if (!stage) return;
    if (side === 'tree') stage.setAttribute('data-tree', collapsed ? 'collapsed' : 'open');
  }

  function setupSidePanels() {
    makeToggle($('[data-pd-tree-collapse]'), 'left',  'tree', true);
    makeToggle($('[data-pd-tree-expand]'),  'right', 'tree', false);
  }

  /* ════════════════ 9. 网页工具（仅右侧原型窗口） ════════════════
   * 工具条与编辑引擎由 assets/vendor/proto-webtool.min.js 提供（pd-webtool 自定义元素）。
   * 本段负责：左栏入口、按需挂载、只把右侧原型窗口交给工具、撤销重做、保存清理。
   * 编辑范围严格限定在 .pd-proto-body .macos-window / .mobile-frame 内。 */
  var webToolEl = null;
  var webToolHistory = null;

  function webToolOn() { return document.body.classList.contains('pd-webtool-on'); }

  function activeProtoFrame() {
    var site = $('.pd-site.active[data-type="proto"]');
    return site ? $('.macos-window, .mobile-frame', site) : null;
  }

  function ensureWebToolButton() {
    var btn = $('[data-pd-webtool-btn]');
    if (btn) return btn;
    var anchor = $('[data-pd-save-as]');
    if (!anchor || !anchor.parentNode) return null;
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pd-zbtn';
    btn.setAttribute('data-pd-webtool-btn', '');
    btn.setAttribute('aria-pressed', 'false');
    btn.title = '网页工具（⌘/Ctrl+Shift+E）';
    btn.textContent = '🛠 网页工具';
    anchor.parentNode.insertBefore(btn, anchor.nextSibling);
    return btn;
  }

  function setupWebTool() {
    var btn = ensureWebToolButton();
    if (!btn) return;
    if (!btn.title) btn.title = '网页工具（⌘/Ctrl+Shift+E）';
    btn.addEventListener('click', function () {
      if (webToolOn()) closeWebTool(); else openWebTool();
    });
    document.addEventListener('pd-webtool-action', function (e) {
      if (!webToolEl) return;
      var action = e.detail && e.detail.action;
      if (action === 'close') closeWebTool();
      else if (action === 'undo') { if (webToolHistory) webToolHistory.undo(); }
      else if (action === 'redo') { if (webToolHistory) webToolHistory.redo(); }
      else if (action === 'commit') { if (webToolHistory) webToolHistory.commitNow(); }
    });
  }

  function openWebTool() {
    if (webToolOn()) return;
    var frame = activeProtoFrame();
    if (!frame) { flash('先切到原型站，再打开网页工具'); return; }
    if (!window.customElements || !customElements.get('pd-webtool')) {
      /* 分开提示：缺标记 vs 有标记但引擎没载入（后者多半是块空或 vendor 异常） */
      var hasWebtoolMark = !!(document.head && document.head.innerHTML.indexOf('@proto-draw:' + 'webtool') !== -1);
      flash(hasWebtoolMark
        ? '网页工具引擎未载入：webtool 块为空或脚本异常，重跑 inject-assets.mjs（会自动补全并回填）'
        : '网页工具未启用：HTML 缺 webtool 标记块，重跑 inject-assets.mjs 会自动补全后回填');
      return;
    }
    var site = frame.closest('.pd-site');
    webToolEl = document.createElement('pd-webtool');
    webToolEl.setAttribute('data-pd-target', site.getAttribute('data-site'));
    /* 模态框打开时，body 其余部分处于 inert；把工具挂进 dialog，才能继续操作 */
    var openDialog = $('dialog[open]', frame);
    (openDialog || document.body).appendChild(webToolEl);
    if (openDialog) {
      openDialog.addEventListener('close', function () {
        if (webToolEl) closeWebTool();
      }, { once: true });
    }
    document.body.classList.add('pd-webtool-on');

    var btn = $('[data-pd-webtool-btn]');
    if (btn) {
      btn.classList.add('on');
      btn.setAttribute('aria-pressed', 'true');
    }

    webToolHistory = createWebToolHistory(frame, function () {
      setDirty(true);
      syncWebToolHistory();
    }, function () {
      if (webToolEl && webToolEl.clearSelection) webToolEl.clearSelection();
    });
    syncWebToolHistory();
    statusMessage = '网页工具：仅原型窗口内可编辑';
    paintStatus();
  }

  function closeWebTool() {
    if (!webToolOn() && !webToolEl) return;
    if (webToolHistory) { webToolHistory.stop(); webToolHistory = null; }
    if (webToolEl) { webToolEl.remove(); webToolEl = null; }
    document.body.classList.remove('pd-webtool-on');
    var btn = $('[data-pd-webtool-btn]');
    if (btn) {
      btn.classList.remove('on');
      btn.setAttribute('aria-pressed', 'false');
    }
    statusMessage = '';
    paintStatus();
  }

  function syncWebToolHistory() {
    if (!webToolEl || !webToolHistory) return;
    if (typeof webToolEl.setHistoryState === 'function') {
      webToolEl.setHistoryState({
        undo: webToolHistory.canUndo(),
        redo: webToolHistory.canRedo()
      });
    }
  }

  /* 变更日志：只记录原型窗口内的 style / 文本 / DOM 新增、删除、移动。
   * 撤销 = 反向应用记录；移动节点保留原对象，业务脚本绑定的事件不丢。 */
  function createWebToolHistory(root, onChange, onNav) {
    var undoStack = [];
    var redoStack = [];
    var tx = null;
    var timer = 0;
    var suspended = false;

    function add(record) {
      if (suspended) return;
      if (!tx) tx = { styles: new Map(), chars: new Map(), lists: [] };

      if (record.type === 'attributes' && record.attributeName === 'style') {
        var el = record.target;
        if (!tx.styles.has(el)) {
          tx.styles.set(el, { el: el, oldValue: record.oldValue, newValue: el.getAttribute('style') });
        } else {
          tx.styles.get(el).newValue = el.getAttribute('style');
        }
      } else if (record.type === 'characterData') {
        var node = record.target;
        if (!tx.chars.has(node)) {
          tx.chars.set(node, { node: node, oldValue: record.oldValue, newValue: node.data });
        } else {
          tx.chars.get(node).newValue = node.data;
        }
      } else if (record.type === 'childList') {
        tx.lists.push({
          target: record.target,
          added: Array.prototype.slice.call(record.addedNodes),
          removed: Array.prototype.slice.call(record.removedNodes),
          next: record.nextSibling
        });
      }
    }

    function hasChanges(t) { return !!(t && (t.styles.size || t.chars.size || t.lists.length)); }

    function commit() {
      clearTimeout(timer);
      timer = 0;
      if (!hasChanges(tx)) { tx = null; return; }
      undoStack.push(tx);
      if (undoStack.length > 40) undoStack.shift();
      redoStack.length = 0;
      tx = null;
      if (onChange) onChange();
    }

    function schedule() {
      clearTimeout(timer);
      timer = setTimeout(commit, 380);
    }

    function withSuspend(fn) {
      suspended = true;
      try { fn(); } finally {
        observer.takeRecords();
        suspended = false;
      }
    }

    function applyInverse(t) {
      var removed = new Map();
      t.lists.forEach(function (r) {
        r.removed.forEach(function (n) {
          if (!removed.has(n)) removed.set(n, { parent: r.target, next: r.next });
        });
      });
      t.lists.slice().reverse().forEach(function (r) {
        r.added.forEach(function (n) { if (!removed.has(n)) n.remove(); });
        r.removed.forEach(function (n) {
          var info = removed.get(n);
          if (!info || !info.parent) return;
          var ref = info.next && info.next.parentNode === info.parent ? info.next : null;
          info.parent.insertBefore(n, ref);
        });
      });
      t.chars.forEach(function (c) { c.node.data = c.oldValue; });
      t.styles.forEach(function (s) {
        if (s.oldValue == null) s.el.removeAttribute('style');
        else s.el.setAttribute('style', s.oldValue);
      });
    }

    function applyForward(t) {
      var added = new Set();
      t.lists.forEach(function (r) { r.added.forEach(function (n) { added.add(n); }); });
      t.styles.forEach(function (s) {
        if (s.newValue == null) s.el.removeAttribute('style');
        else s.el.setAttribute('style', s.newValue);
      });
      t.chars.forEach(function (c) { c.node.data = c.newValue; });
      t.lists.forEach(function (r) {
        r.removed.forEach(function (n) { if (!added.has(n)) n.remove(); });
        r.added.forEach(function (n) {
          var ref = r.next && r.next.parentNode === r.target ? r.next : null;
          r.target.insertBefore(n, ref);
        });
      });
    }

    var observer = new MutationObserver(function (records) {
      if (suspended) return;
      records.forEach(add);
      schedule();
    });
    observer.observe(root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['style'],
      attributeOldValue: true,
      characterData: true,
      characterDataOldValue: true
    });

    return {
      undo: function () {
        commit();
        if (!undoStack.length) return;
        var t = undoStack.pop();
        withSuspend(function () { applyInverse(t); });
        redoStack.push(t);
        if (onChange) onChange();
        if (onNav) onNav();
      },
      redo: function () {
        commit();
        if (!redoStack.length) return;
        var t = redoStack.pop();
        withSuspend(function () { applyForward(t); });
        undoStack.push(t);
        if (onChange) onChange();
        if (onNav) onNav();
      },
      commitNow: commit,
      canUndo: function () { return undoStack.length > 0 || hasChanges(tx); },
      canRedo: function () { return redoStack.length > 0; },
      stop: function () {
        commit();
        observer.disconnect();
        clearTimeout(timer);
      }
    };
  }

  /* 保存前剥离工具运行时痕迹；保留用户改过的 inline style 与 DOM 顺序。 */
  function cleanupWebToolClone(clone) {
    $all('pd-webtool', clone).forEach(function (el) { el.remove(); });
    $all('style[data-pdwt-page-style]', clone).forEach(function (el) { el.remove(); });
    $all('.pdwt-resize', clone).forEach(function (el) { el.remove(); });
    $all('visbug-label,visbug-handle,visbug-handles,visbug-hover,visbug-corners,visbug-grip,' +
      'visbug-boxmodel,visbug-metatip,visbug-ally,visbug-distance,visbug-gridlines,visbug-overlay,' +
      'visbug-offscreen-label,visbug-hotkeys', clone)
      .forEach(function (el) { el.remove(); });

    var attrs = [
      'data-selected', 'data-selected-hide', 'data-label-id', 'data-measuring',
      'data-outward', 'data-allytip', 'data-metatip', 'data-pseudo-select',
      'visbug-drag-src', 'visbug-drag-container', 'data-pd-webtool-root'
    ];
    /* 只有工具确实给元素加过 draggable 时才清理；没开过工具时保留原型自带的 draggable。
     * 工具开启时 root 上有 data-pd-webtool-root，即使原型原本没有 draggable 也能判定。 */
    var hasDragMarkers = $all('[data-pd-drag-orig]', clone).length > 0 ||
      $all('[data-pd-webtool-root]', clone).length > 0;
    $all('*', clone).forEach(function (el) {
      attrs.forEach(function (a) { el.removeAttribute(a); });
      if (hasDragMarkers && el.hasAttribute('draggable') && !el.hasAttribute('data-pd-drag-orig')) {
        el.removeAttribute('draggable');
      }
      el.removeAttribute('data-pd-drag-orig');
    });
    var body = $('body', clone);
    if (body) body.classList.remove('pd-webtool-on');
    var wtBtn = $('[data-pd-webtool-btn]', clone);
    if (wtBtn) {
      wtBtn.classList.remove('on');
      wtBtn.setAttribute('aria-pressed', 'false');
    }
  }

  /* ════════════════ 启动 ════════════════ */
  function init() {
    ensureCopyButton();
    initMermaid();
    collectSites();
    buildTree();
    setupTreeSearch();
    setupTreeEditing();
    initActiveSite();
    setupTour();
    setupAutoEdit();
    setupPrototypeScrolling();
    setupFlowGoto();
    setupDocLink();
    setupChangeMarks();
    setupSidePanels();
    setupGraphZoomShell();
    setupOrigShots();
    setupPrd();
    setupWebTool();
    $all('.pd-flow-card').forEach(function (card, i) { setupFlowCard(card, i); });
    $all('[data-edit]').forEach(function (el) {
      makeEditable(el, el.getAttribute('data-edit') === 'multi');
    });

    bindTreeButton('[data-pd-save-original]', saveOriginalFile);
    bindTreeButton('[data-pd-save-as]', saveAsFile);
    bindTreeButton('[data-pd-copy-btn]', toggleCopyPanel);

    /* hashchange 兜底：锚点默认导航 / 手动改 hash 时同步切站 */
    window.addEventListener('hashchange', function () {
      var m = (location.hash || '').match(/^#site-([\w-]+)$/);
      if (m && getSite(m[1]) && m[1] !== activeSiteId) setActiveSite(m[1], true);
    });

    /* 供 AI / 自动化复用 */
    window.protoDraw = {
      serialize: serializePage,
      save: saveOriginalFile,
      saveOriginal: saveOriginalFile,
      saveAs: saveAsFile,
      copy: pdCopy,
      openCopy: openCopyPanel,
      setActiveSite: setActiveSite,
      renderPrd: renderPrdView,
      renderMd: renderMd,
      webTool: {
        open: openWebTool,
        close: closeWebTool,
        isOpen: webToolOn,
        undo: function () { if (webToolHistory) webToolHistory.undo(); },
        redo: function () { if (webToolHistory) webToolHistory.redo(); }
      }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
