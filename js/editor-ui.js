// Интерфейс редактора: передвижная панель инструментов, свойства, контекстная панель, навигация по страницам
import { Editor } from './editor.js';
import { h, clamp, pickFile, downscaleImage, uid, toast, loadImage } from './util.js';
import { ico } from './icons.js';
import * as M from './model.js';
import * as R from './richtext.js';
import { popover, closeAllPopovers, slider, seg, colorButton, swatch, iconBtn } from './ui.js';
import { INK, objBBox, newObj } from './objects.js';
import { FONTS, FONT_CATS, ensureFont, customFonts, fontStack } from './fonts.js';
import { FRAME_STYLES, BANNER_STYLES, SHAPE_KINDS, STICKER_CATS, STICKERS, stickerSVG, stickerDefaultSize, stickerColorUse } from './decor.js';
import { CROP_SHAPES, cropShape, cropThumb } from './crop.js';
import { assets } from './db.js';

const P = Editor.prototype;
const TOOLS = [
  ['select', 'Выбор и перемещение'], ['lasso', 'Лассо'], ['pen', 'Ручка'], ['pencil', 'Карандаш'], ['gel', 'Гелевая ручка'], ['fountain', 'Перьевая ручка'],
  ['marker', 'Маркер'], ['brush', 'Кисть'], ['eraser', 'Ластик'], ['doc', 'Печатать на листе (как в Word)'], ['text', 'Текстовый блок'], ['shape', 'Фигуры'], ['frame', 'Рамка с текстом'],
  ['banner', 'Баннер'], ['table', 'Таблица'], ['connector', 'Стрелка / связь'], ['sticker', 'Стикеры'], ['image', 'Картинка'],
];
const SIZE_RANGE = { pen: [1, 14], pencil: [1, 12], gel: [1, 14], fountain: [2, 20], marker: [6, 40], brush: [3, 50], eraser: [8, 80] };

P.buildUI = function () {
  Editor.current = this;
  const ov = this.overlay;
  // ---- панель инструментов ----
  this.dock = h('div', { class: 'dock' });
  this.dockHandle = h('div', { class: 'dock-handle', title: 'Перетащите, чтобы переместить' }, ico('move', 16));
  this.dockTools = h('div', { class: 'dock-tools' });
  this.toolBtns = {};
  TOOLS.filter(([id]) => id !== 'doc' || this.nb.kind === 'pages').forEach(([id, title]) => {
    const b = h('button', { class: 'tbtn', title, dataset: { tool: id }, onclick: (e) => this.onToolClick(id, b, e) }, ico(id, 22));
    this.toolBtns[id] = b; this.dockTools.append(b);
  });
  this.dockCollapse = h('button', { class: 'tbtn small', title: 'Свернуть/развернуть', onclick: () => { M.settings.toolbarCollapsed = !M.settings.toolbarCollapsed; M.saveSettings(); this.layoutDock(); } }, ico('more', 18));
  this.dockRot = h('button', { class: 'tbtn small', title: 'Горизонтально/вертикально', onclick: () => { M.settings.toolbarVertical = !M.settings.toolbarVertical; M.settings.toolbarPos = null; M.saveSettings(); this.layoutDock(); } }, ico('rotate', 18));
  this.dock.append(this.dockHandle, this.dockTools, this.dockRot, this.dockCollapse);
  this.bindDockDrag();
  // ---- верхняя панель ----
  this.topbar = h('div', { class: 'topbar' });
  this.titleEl = h('button', { class: 'tb-title', title: 'Свойства тетради', onclick: () => this.app.notebookSettings && this.app.notebookSettings(this.nb, this) }, this.nb.title);
  this.undoBtn = iconBtn('undo', 'Отменить (Ctrl+Z)', () => this.undo());
  this.redoBtn = iconBtn('redo', 'Повторить (Ctrl+Y)', () => this.redo());
  this.readBtn = iconBtn('eye', 'Режим чтения', () => this.setReadMode(!this.readMode));
  this.topbar.append(
    iconBtn('back', 'К полке', () => this.app.closeNotebook()),
    this.titleEl, h('span', { class: 'sp' }),
    this.undoBtn, this.redoBtn, this.readBtn,
    iconBtn('search', 'Поиск', () => this.app.openSearch && this.app.openSearch(this)),
    iconBtn('toc', 'Оглавление и страницы', (e) => this.openTOC(e.currentTarget)),
    iconBtn('more', 'Меню', (e) => this.openMenu(e.currentTarget)),
  );
  // ---- навигация по страницам ----
  this.nav = h('div', { class: 'pagenav' });
  this.navPrev = iconBtn('left', 'Предыдущая страница', () => this.prev());
  this.navNext = iconBtn('right', 'Следующая страница', () => this.next());
  this.navLabel = h('button', { class: 'nav-label', title: 'К странице…', onclick: (e) => this.openTOC(e.currentTarget) }, '1 / 1');
  this.navFit = iconBtn('fullscreen', 'Вписать в экран', () => this.fit(true));
  this.navAdd = iconBtn('plus', this.nb.kind === 'board' ? 'Добавить лист' : 'Добавить страницу', (e) => (this.nb.kind === 'board' ? this.boardAddMenu(e.currentTarget) : this.addPage()));
  this.navMark = iconBtn('bookmark', 'Закладка', () => this.toggleBookmark());
  this.zoomLab = h('button', { class: 'zoomlab', title: 'Масштаб и поворот', onclick: (e) => this.viewPopover(e.currentTarget) }, '100%');
  this.nav.append(this.navPrev, this.navLabel, this.navNext, this.navAdd, this.navMark, this.zoomLab, this.navFit);
  this.ctxbar = h('div', { class: 'ctxbar hidden' });
  this.textbar = h('div', { class: 'textbar hidden' });
  ov.append(this.topbar, this.dock, this.nav, this.ctxbar, this.textbar);
  this.layoutDock();
  this.on(window, 'resize', () => { this.layoutDock(); this.layoutTextbar(); });
  this.ctxSoon = (() => { let t = 0; return () => { cancelAnimationFrame(t); t = requestAnimationFrame(() => this.updateTextbar()); }; })();
};

P.layoutDock = function () {
  const d = this.dock, S = M.settings;
  d.classList.toggle('vert', !!S.toolbarVertical); d.classList.toggle('collapsed', !!S.toolbarCollapsed);
  const pos = S.toolbarPos;
  if (pos) { d.style.left = clamp(pos.x, 0, innerWidth - 60) + 'px'; d.style.top = clamp(pos.y, 0, innerHeight - 60) + 'px'; d.style.transform = 'none'; d.style.bottom = d.style.right = 'auto'; }
  else if (S.toolbarVertical) { d.style.left = '10px'; d.style.top = '50%'; d.style.transform = 'translateY(-50%)'; d.style.bottom = 'auto'; }
  else { d.style.left = '50%'; d.style.top = 'auto'; d.style.bottom = '58px'; d.style.transform = 'translateX(-50%)'; }
};
P.layoutTextbar = function () {
  const bar = this.textbar; if (!bar) return; const pos = M.settings.textbarPos;
  if (pos) {
    const w = bar.offsetWidth || 300, hh = bar.offsetHeight || 46;
    Object.assign(bar.style, { left: clamp(pos.x, 0, Math.max(0, innerWidth - w)) + 'px', top: clamp(pos.y, 0, Math.max(0, innerHeight - hh)) + 'px', right: 'auto', margin: '0' });
  } else Object.assign(bar.style, { left: '', top: '', right: '', margin: '' });
};
P.bindDockDrag = function () {
  const hd = this.dockHandle;
  hd.addEventListener('pointerdown', (e) => {
    e.preventDefault(); hd.setPointerCapture(e.pointerId);
    const r = this.dock.getBoundingClientRect(); const dx = e.clientX - r.left, dy = e.clientY - r.top;
    hd.onpointermove = (ev) => { M.settings.toolbarPos = { x: ev.clientX - dx, y: ev.clientY - dy }; this.layoutDock(); };
    hd.onpointerup = () => { hd.onpointermove = null; M.saveSettings(); };
  });
};

P.onToolClick = function (id, btn) {
  this.holdEdit();
  if (this.readMode) this.setReadMode(false);
  if (id === 'sticker') { this.openStickers(btn); return; }
  if (id === 'image') { this.imageMenu(this.dock.querySelector('[data-tool=image]')); return; }
  if (id === 'lasso') { this.selMode = 'lasso'; this.setTool('select'); this.refreshUI(); this.toolOptions(btn, 'lasso'); return; }
  if (id === 'doc') {
    if (this.tool === 'doc') { this.flowClose(); return; }
    this.stopEdit && this.stopEdit(); this.setTool('doc'); this.refreshUI(); this.startFlowTool(); return;
  }
  if (id === 'select') this.selMode = 'marquee';
  if (this.tool === id && id !== 'select') { this.toolOptions(btn, id); return; }
  this.setTool(id);
  if (!['select', 'text'].includes(id)) this.toolOptions(btn, id);
};

P.refreshUI = function () {
  if (!this.toolBtns) return;
  const cur = this.tool === 'select' && this.selMode === 'lasso' ? 'lasso' : this.tool;
  Object.entries(this.toolBtns).forEach(([k, b]) => b.classList.toggle('on', k === cur));
  this.root.classList.toggle('reading', this.readMode);
  this.readBtn.classList.toggle('on', this.readMode);
  this.refreshHistoryUI(); this.refreshNav(); this.updateCtxBar();
};
P.refreshHistoryUI = function () {
  if (!this.undoBtn) return;
  this.undoBtn.disabled = !this.hist.undo.length; this.redoBtn.disabled = !this.hist.redo.length;
};
P.refreshNav = function () {
  if (!this.navLabel) return;
  const n = this.nb.pageOrder.length;
  const inf = this.isInf;
  this.nav.classList.toggle('inf', inf);
  this.navLabel.textContent = inf ? (this.nb.kind === 'board' ? 'Доска' : 'Холст') : (this.spread && this.layout[1] ? `${this.cur + 1}–${this.cur + 2} / ${n}` : `${this.cur + 1} / ${n}`);
  [this.navPrev, this.navNext, this.navMark, this.navLabel].forEach((b) => { b.style.display = inf ? 'none' : ''; });
  this.navAdd.style.display = inf && this.nb.kind !== 'board' ? 'none' : '';
  const id = this.nb.pageOrder[this.cur];
  this.navMark.classList.toggle('on', !!(this.nb.bookmarks && this.nb.bookmarks[id]));
  this.zoomLab.textContent = Math.round(this.vt.s * 100) + '%';
  this.titleEl.textContent = this.nb.title;
};
const _pos = P.positionUI;
P.positionUI = function () {
  if (!this.zoomLab) return;
  this.zoomLab.textContent = Math.round(this.vt.s * 100) + '%' + (Math.abs(this.vt.r || 0) > 0.5 ? ' ⟳' : '');
  if (!this._posRaf) this._posRaf = requestAnimationFrame(() => { this._posRaf = 0; this.placeCtx(); this.refreshNav(); });
};
P.onContentChanged = function () { clearTimeout(this._ctT); this._ctT = setTimeout(() => this.app.indexChanged && this.app.indexChanged(), 500); };
P.closePopovers = function () { closeAllPopovers(); };

P.viewPopover = function (btn) {
  const box = h('div', { class: 'toolopts' });
  const cx = () => this.rect.left + this.rect.width / 2, cy = () => this.rect.top + this.rect.height / 2;
  const zs = h('input', { type: 'range', min: 0, max: 1000, value: 0 });
  const zl = h('span', { class: 'sl-val' }, '');
  const rs = h('input', { type: 'range', min: -180, max: 180, step: 1, value: 0 });
  const rl = h('span', { class: 'sl-val' }, '');
  const toS = (v) => Math.exp(Math.log(0.1) + (v / 1000) * (Math.log(24) - Math.log(0.1)));
  const sync = () => { zs.value = Math.round(((Math.log(this.vt.s) - Math.log(0.1)) / (Math.log(24) - Math.log(0.1))) * 1000); zl.textContent = Math.round(this.vt.s * 100) + '%'; rs.value = Math.round(this.vt.r || 0); rl.textContent = Math.round(this.vt.r || 0) + '°'; };
  zs.oninput = () => { this.zoomAt(cx(), cy(), toS(+zs.value) / this.vt.s); zl.textContent = Math.round(this.vt.s * 100) + '%'; };
  rs.oninput = () => { this.setRotation(+rs.value); rl.textContent = Math.round(this.vt.r || 0) + '°'; };
  const B = (label, fn) => h('button', { class: 'btn small', onclick: () => { fn(); sync(); } }, label);
  box.append(h('label', { class: 'slider' }, h('span', { class: 'sl-lab' }, 'Масштаб'), zs, zl),
    h('div', { class: 'row' }, B('−', () => this.zoomAt(cx(), cy(), 1 / 1.4)), B('+', () => this.zoomAt(cx(), cy(), 1.4)), B('100%', () => this.zoomAt(cx(), cy(), 1 / this.vt.s)), B('Вписать', () => this.fit(false))),
    h('label', { class: 'slider' }, h('span', { class: 'sl-lab' }, 'Поворот'), rs, rl),
    h('div', { class: 'row' }, B('⟲ 90°', () => this.rotateAt(cx(), cy(), -90)), B('⟳ 90°', () => this.rotateAt(cx(), cy(), 90)), B('Сбросить поворот', () => this.setRotation(0))),
    h('p', { class: 'hint' }, 'Двумя пальцами можно приближать и поворачивать холст. С мышью: Ctrl + колесо — масштаб, Alt + колесо — поворот.'));
  sync(); popover(btn, box, { cls: 'pop-tool', keep: false });
};
P.toggleBookmark = function () {
  const id = this.nb.pageOrder[this.cur]; const bm = this.nb.bookmarks || (this.nb.bookmarks = {});
  const had = !!bm[id];
  if (had) delete bm[id]; else bm[id] = { title: 'Страница ' + (this.cur + 1) };
  M.saveNotebook(this.nb); this.refreshNav(); toast(had ? 'Закладка снята' : 'Закладка добавлена');
};

// ---------- Свойства инструмента ----------
P.toolOptions = function (btn, tool) {
  const box = h('div', { class: 'toolopts' });
  const o = this.toolOpts(tool); const set = (p) => { this.setToolOpt(tool, p); };
  const row = (label, el) => h('div', { class: 'orow' }, h('span', { class: 'olab' }, label), el);
  if (INK[tool]) {
    box.append(row('Цвет', colorButton(o.color, (c) => set({ color: c }))));
    const [mn, mx] = SIZE_RANGE[tool] || [1, 30];
    box.append(slider({ label: 'Толщина', min: mn, max: mx, step: 0.5, value: o.size, onInput: (v) => set({ size: v }) }));
    if (tool === 'marker' || tool === 'brush' || tool === 'pencil') box.append(slider({ label: 'Прозрачность', min: 10, max: 100, step: 5, value: Math.round((o.op ?? INK[tool].op) * 100), onInput: (v) => set({ op: v / 100 }), fmt: (v) => v + '%' }));
    box.append(row('Линия', seg([{ id: '', name: '━' }, { id: 'dash', name: '╌' }, { id: 'dot', name: '┈' }], o.dash || '', (v) => set({ dash: v || null }))));
    box.append(row('Слой', seg([{ id: 1, name: 'Поверх текста' }, { id: 0, name: 'Под текстом' }], this.drawLayer, (v) => { this.drawLayer = +v; })));
    box.append(this.smartRows());
  } else if (tool === 'eraser') {
    box.append(slider({ label: 'Размер', min: 8, max: 90, value: o.size, onInput: (v) => set({ size: v }) }));
    box.append(row('Режим', seg([{ id: 'part', name: 'Частями' }, { id: 'whole', name: 'Штрих целиком' }], o.mode, (v) => set({ mode: v }))));
  } else if (tool === 'lasso') {
    box.append(h('p', { class: 'hint' }, 'Обведите область, чтобы выделить рисунок и объекты внутри. Выделенное можно двигать, копировать и менять размер.'));
  } else if (tool === 'shape') {
    box.append(h('div', { class: 'kinds' }, SHAPE_KINDS.map((k) => h('button', { class: 'kind' + (o.kind === k.id ? ' on' : ''), title: k.name, onclick: (e) => { set({ kind: k.id }); [...e.currentTarget.parentNode.children].forEach((c) => c.classList.remove('on')); e.currentTarget.classList.add('on'); }, html: shapeThumb(k.id) }))));
    box.append(row('Контур', colorButton(o.stroke, (c) => set({ stroke: c }))), row('Заливка', colorButton(o.fill, (c) => set({ fill: c }), { allowNone: true })));
    box.append(slider({ label: 'Толщина', min: 1, max: 14, step: 0.5, value: o.sw, onInput: (v) => set({ sw: v }) }));
    box.append(row('Линия', seg([{ id: '', name: '━' }, { id: 'dash', name: '╌' }, { id: 'dot', name: '┈' }], o.dash || '', (v) => set({ dash: v || null }))));
    box.append(h('p', { class: 'hint' }, 'Протяните по листу, чтобы нарисовать фигуру.'));
  } else if (tool === 'frame' || tool === 'banner') {
    const list = tool === 'frame' ? FRAME_STYLES : BANNER_STYLES;
    box.append(h('div', { class: 'stylelist' }, list.map((s) => h('button', { class: 'btn small' + (o.style === s.id ? ' primary' : ''), onclick: (e) => { set({ style: s.id }); [...e.currentTarget.parentNode.children].forEach((c) => c.classList.remove('primary')); e.currentTarget.classList.add('primary'); } }, s.name))));
    box.append(h('p', { class: 'hint' }, 'Протяните по листу или просто коснитесь — появится ' + (tool === 'frame' ? 'рамка' : 'баннер') + ' с текстом.'));
  } else if (tool === 'table') {
    box.append(slider({ label: 'Строк', min: 1, max: 20, value: o.rows, onInput: (v) => set({ rows: v }) }), slider({ label: 'Столбцов', min: 1, max: 12, value: o.cols, onInput: (v) => set({ cols: v }) }));
    box.append(h('p', { class: 'hint' }, 'Протяните по листу, чтобы создать таблицу.'));
  } else if (tool === 'connector') {
    box.append(row('Тип', seg([{ id: 'straight', name: 'Прямая' }, { id: 'curve', name: 'Дуга' }, { id: 'elbow', name: 'Уголком' }], o.mode, (v) => set({ mode: v }))));
    box.append(row('Цвет', colorButton(o.stroke, (c) => set({ stroke: c }))), slider({ label: 'Толщина', min: 1, max: 12, step: 0.5, value: o.sw, onInput: (v) => set({ sw: v }) }));
    const heads = [{ id: 'none', name: '—' }, { id: 'filled', name: '▶' }, { id: 'open', name: '›' }, { id: 'dot', name: '●' }, { id: 'diamond', name: '◆' }];
    box.append(row('Конец', seg(heads, o.head, (v) => set({ head: v }))), row('Начало', seg(heads, o.tail, (v) => set({ tail: v }))));
    box.append(h('p', { class: 'hint' }, 'Протяните от одного объекта к другому — стрелка прикрепится и будет следовать за ними.'));
  }
  popover(btn, box, { cls: 'pop-tool' });
};
P.smartRows = function () {
  const S = M.settings; const wrap = h('div', { class: 'smart' });
  const tg = (label, key) => { const c = h('input', { type: 'checkbox', checked: !!S[key] }); c.onchange = () => { S[key] = c.checked; M.saveSettings(); }; return h('label', { class: 'chk' }, c, label); };
  wrap.append(tg('Выравнивать линии и фигуры (задержка пера)', 'straighten'), tg('Сглаживать линии', 'smooth'));
  wrap.append(slider({ label: 'Сила сглаживания', min: 0, max: 100, value: Math.round(S.smoothLevel * 100), onInput: (v) => { S.smoothLevel = v / 100; M.saveSettings(); }, fmt: (v) => v + '%' }));
  return wrap;
};
function shapeThumb(kind) {
  return `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">${({
    rect: '<rect x="3" y="5" width="18" height="14"/>', round: '<rect x="3" y="5" width="18" height="14" rx="5"/>', ellipse: '<ellipse cx="12" cy="12" rx="9" ry="7"/>',
    triangle: '<path d="M12 4l9 16H3z"/>', diamond: '<path d="M12 3l9 9-9 9-9-9z"/>', pentagon: '<path d="M12 3l9 7-3.5 11h-11L3 10z"/>', hexagon: '<path d="M7 4h10l5 8-5 8H7l-5-8z"/>',
    star: '<path d="M12 3l2.6 6 6.4.6-4.9 4.3 1.5 6.3L12 16.8 6.4 20.2l1.5-6.3L3 9.6 9.4 9z"/>', heart: '<path d="M12 20C4 14 3 9 6 6.5c2.5-2 5 0 6 2 1-2 3.5-4 6-2 3 2.500 2 7.500-6 13.500z"/>',
    cross: '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>', blockarrow: '<path d="M3 9h10V4l8 8-8 8v-5H3z"/>', brace: '<path d="M9 3c-3 0-3 2-3 4v3c0 1-1 2-2 2 1 0 2 1 2 2v3c0 2 0 4 3 4"/>',
    bracket: '<path d="M9 3H5v18h4"/>', burst: '<path d="M12 2l2 5 5-3-1 6 5 2-5 3 2 5-5-1-3 5-3-5-5 1 2-5-5-3 5-2-1-6 5 3z"/>',
  })[kind] || ''}</svg>`;
}

// ---------- Стикеры, картинки ----------
P.openStickers = function (btn) {
  const box = h('div', { class: 'stickerpop' });
  const tabs = h('div', { class: 'stabs' }); const grid = h('div', { class: 'sgrid' });
  const cats = [...STICKER_CATS, { id: 'mine', name: 'Мои' }];
  let cat = this._stCat || cats[0].id;
  const th = this.themeColors();
  const show = () => {
    this._stCat = cat; grid.replaceChildren();
    [...tabs.children].forEach((t) => t.classList.toggle('on', t.dataset.c === cat));
    if (cat === 'mine') {
      grid.append(h('button', { class: 'sticker add', onclick: async () => { const fs = await pickFile('image/*', true); for (const f of fs) { const b = await downscaleImage(f, 900, 'image/png'); const id = await assets.put(b.blob); M.settings.userStickers.push({ asset: id, w: 160 }); } M.saveSettings(); show(); } }, '+ Загрузить'));
      M.settings.userStickers.forEach((s, i) => {
        const b = h('button', { class: 'sticker', onclick: () => this.addSticker({ asset: s.asset, sid: null }) }, h('img', { src: '' }));
        assets.url(s.asset).then((u) => { b.firstChild.src = u; });
        b.addEventListener('contextmenu', (e) => { e.preventDefault(); M.settings.userStickers.splice(i, 1); M.saveSettings(); show(); });
        grid.append(b);
      });
      if (M.settings.userStickers.length) grid.append(h('p', { class: 'hint wide' }, 'Долгое нажатие / правая кнопка — удалить свой стикер.'));
      return;
    }
    STICKERS.filter((s) => s.cat === cat).forEach((s) => grid.append(h('button', { class: 'sticker', title: s.name, onclick: () => this.addSticker({ sid: s.id }), html: stickerSVG(s.id, th[0], th[1], 56, 56) })));
  };
  cats.forEach((c) => tabs.append(h('button', { class: 'stab', dataset: { c: c.id }, onclick: () => { cat = c.id; show(); } }, c.name)));
  box.append(tabs, grid); show();
  popover(btn, box, { cls: 'pop-stickers', width: 340 });
};
P.themeColors = function () { const t = getComputedStyle(document.documentElement); return [t.getPropertyValue('--accent').trim() || '#b9a3e6', t.getPropertyValue('--accent2').trim() || '#f4b6c8']; };
P.viewCenterLocal = function () {
  // если справа открыта панель чек-листов — центр видимой части слева от неё
  const fl = this.root.querySelector('.pl-float.open'); const right = fl ? Math.min(this.rect.right, fl.getBoundingClientRect().left) : this.rect.right;
  const [wx, wy] = this.toWorld((this.rect.left + right) / 2, this.rect.top + this.rect.height / 2);
  // страница, которая сейчас в центре экрана (а не та, где было последнее касание)
  const curIds = this.isInf ? null : [this.nb.pageOrder[this.cur], this.spread ? this.nb.pageOrder[this.cur + 1] : null];
  const inside = (x) => wx >= x.x && wx <= x.x + x.w && wy >= x.y && wy <= x.y + x.h;
  let e = (curIds && this.layout.find((x) => curIds.includes(x.id) && inside(x))) || this.layout.find(inside);
  if (!e && curIds && this.nb.view !== 'scroll') e = this.layout.find((x) => x.id === curIds[0]);
  if (!e && this.layout.length) { const d = (x) => Math.hypot(Math.max(x.x - wx, 0, wx - x.x - x.w), Math.max(x.y - wy, 0, wy - x.y - x.h)); e = [...this.layout].sort((a, b) => d(a) - d(b))[0]; }
  if (!e) { const pageId = this.activePageId(); e = this.layout.find((x) => x.id === pageId) || this.layout[0]; }
  let x = wx - e.x, y = wy - e.y;
  if (!this.isInf) { x = clamp(x, 40, e.w - 40); y = clamp(y, 40, e.h - 40); }
  return { pageId: e.id, x, y };
};
P.addSticker = function ({ sid, asset }) {
  const c = this.viewCenterLocal(); const th = this.themeColors();
  const [w, hh] = sid ? stickerDefaultSize(sid) : [160, 160];
  const o = newObj('sticker', { sid, asset: asset || null, w, h: hh, c1: th[0], c2: th[1], x: c.x - w / 2, y: c.y - hh / 2 });
  if (asset) { import('./util.js').then(async ({ loadImage }) => { try { const im = await loadImage(await assets.url(asset)); const k = 160 / Math.max(im.width, im.height); o.w = im.width * k; o.h = im.height * k; o.x = c.x - o.w / 2; o.y = c.y - o.h / 2; } catch (_) { /* ignore */ } this.addObjs(c.pageId, [o]); this.select([o.id], c.pageId); }); return; }
  this.addObjs(c.pageId, [o]); this.select([o.id], c.pageId); this.setTool('select');
};
P.insertImageFile = async function (f, at = null, off = 0) {
  const c = at ? { pageId: this.activePageId(), ...at } : this.viewCenterLocal();
  const { blob } = await downscaleImage(f, 2400);
  const id = await assets.put(blob);
  const { loadImage } = await import('./util.js');
  const im = await loadImage(await assets.url(id));
  const maxW = this.isInf ? 420 : Math.min(420, this.layout[0].w * 0.7); const k = Math.min(1, maxW / im.width, 520 / im.height);
  const o = newObj('image', { asset: id, w: im.width * k, h: im.height * k, x: c.x - (im.width * k) / 2 + off, y: c.y - (im.height * k) / 2 + off });
  this.addObjs(c.pageId, [o]); this.select([o.id], c.pageId);
};
P.insertImage = async function () {
  const files = await pickFile('image/*', true); if (!files || !files.length) return;
  let off = 0; for (const f of files) { await this.insertImageFile(f, null, off); off += 24; }
  this.setTool('select');
};

// ---------- Контекстная панель выделения ----------
P.updateCtxBar = function () {
  if (!this.ctxbar) return;
  const objs = this.selObjs(); const bar = this.ctxbar;
  if (!objs.length || this.readMode) { bar.classList.add('hidden'); this.updateTextbar(); return; }
  bar.replaceChildren();
  const one = objs.length === 1 ? objs[0] : null;
  const t = (name, title, fn, cls = '') => bar.append(iconBtn(name, title, (e) => { this.holdEdit(); fn(e); }, cls));
  const locked = objs.every((o) => o.lock);
  if (!locked) {
    if (one && ['text', 'frame', 'banner', 'table'].includes(one.type)) t('text', 'Редактировать текст', () => this.startEdit(one, this.selPage, null));
    t('duplicate', 'Дублировать', () => this.duplicateSel());
    t('copy', 'Копировать', () => this.copySel());
    t('front', 'На передний план', () => this.reorderSel('front'));
    t('layers', 'На задний план', () => this.reorderSel('back'));
    if (one && one.type === 'checklist') t('copy', 'Отвязать: сделать обычным текстом (копией)', () => this.unlinkChecklist(one));
    if (one && one.type === 'schedule') t('copy', 'Отвязать: сделать обычным текстом (копией)', () => this.unlinkSchedule(one));
    if ((one && one.type !== 'checklist' && one.type !== 'schedule') || objs.every((o) => o.type === 'shape' || o.type === 'frame' || o.type === 'banner' || o.type === 'connector')) t('palette', 'Оформление', (e) => this.styleOptions(e.currentTarget));
    if (one && one.type === 'image') t('image', 'Картинка', (e) => this.imageOptions(e.currentTarget));
    if (one && one.type === 'sticker') t('palette', 'Цвета стикера', (e) => this.stickerOptions(e.currentTarget));
    if (one && one.type === 'table') t('table', 'Таблица', (e) => this.tableOptions(e.currentTarget));
    if (objs.length > 1) t('grid', 'Выровнять', (e) => this.alignOptions(e.currentTarget));
    if (one && one.type !== 'stroke' && one.type !== 'connector') t('link', 'Ссылка на конспект', (e) => this.app.linkObject && this.app.linkObject(this, one, e.currentTarget));
  }
  t('lock', locked ? 'Разблокировать' : 'Закрепить', () => this.tx(this.selPage, objs.map((o) => o.id), () => objs.forEach((o) => { o.lock = !locked; })), locked ? 'on' : '');
  if (!locked) t('trash', 'Удалить', () => this.deleteSel(), 'danger');
  bar.classList.remove('hidden');
  this.placeCtx();
  this.updateTextbar();
};
P.placeCtx = function () {
  const bar = this.ctxbar; if (!bar || bar.classList.contains('hidden')) return;
  const objs = this.selObjs(); const page = this.pages.get(this.selPage); const e = this.layout.find((x) => x.id === this.selPage);
  if (!objs.length || !page || !e) return;
  const ctx = this.objCtx(page); let b = null;
  objs.forEach((o) => { const bb = objBBox(o, ctx); if (isFinite(bb.x)) b = b ? this.union(b, bb) : { ...bb }; });
  if (!b) return;
  const [sx, sy] = this.toScreen(e.x + b.x + b.w / 2, e.y + b.y); const [, sy2] = this.toScreen(0, e.y + b.y + b.h);
  const w = bar.offsetWidth, hh = bar.offsetHeight; const r = this.rect;
  let top = sy - hh - 52; if (top < r.top + 52) top = sy2 + 52;
  bar.style.left = clamp(sx - w / 2, r.left + 8, r.right - w - 8) + 'px';
  bar.style.top = clamp(top, r.top + 52, r.bottom - hh - 8) + 'px';
};
P.reorderSel = function (how) {
  const page = this.pages.get(this.selPage); const ids = new Set(this.sel);
  const mine = page.objects.filter((o) => ids.has(o.id)); const rest = page.objects.filter((o) => !ids.has(o.id));
  const m = this.beginMutation(this.selPage, [...ids]);
  const sheets = rest.filter((o) => o.type === 'sheet'); const others = rest.filter((o) => o.type !== 'sheet');
  page.objects = how === 'front' ? [...sheets, ...others, ...mine] : [...sheets, ...mine, ...others];
  this.commitMutation(m);
  const v = this.views.get(this.selPage); v && v.rebuildOrder();
};
P.alignOptions = function (btn) {
  const box = h('div', { class: 'grid2' });
  [['left', 'По левому краю'], ['hcenter', 'По центру'], ['right', 'По правому краю'], ['top', 'По верху'], ['vcenter', 'По середине'], ['bottom', 'По низу']].forEach(([k, n]) => box.append(h('button', { class: 'btn small', onclick: () => this.alignSel(k) }, n)));
  popover(btn, box);
};
P.styleOptions = function (btn) {
  const objs = this.selObjs(); const o = objs[0]; const box = h('div', { class: 'toolopts' });
  const set = (p) => this.tx(this.selPage, objs.map((x) => x.id), () => objs.forEach((x) => Object.assign(x, p)));
  const row = (label, el) => h('div', { class: 'orow' }, h('span', { class: 'olab' }, label), el);
  if (o.type === 'stroke') {
    box.append(row('Цвет', colorButton(o.color, (c) => set({ color: c }))), slider({ label: 'Толщина', min: 1, max: 50, step: 0.5, value: o.size, onInput: (v) => set({ size: v }) }));
  } else if (o.type === 'connector') {
    box.append(row('Тип', seg([{ id: 'straight', name: 'Прямая' }, { id: 'curve', name: 'Дуга' }, { id: 'elbow', name: 'Уголком' }], o.mode, (v) => set({ mode: v }))), row('Цвет', colorButton(o.stroke, (c) => set({ stroke: c }))), slider({ label: 'Толщина', min: 1, max: 12, step: 0.5, value: o.sw, onInput: (v) => set({ sw: v }) }));
    const heads = [{ id: 'none', name: '—' }, { id: 'filled', name: '▶' }, { id: 'open', name: '›' }, { id: 'dot', name: '●' }, { id: 'diamond', name: '◆' }];
    box.append(row('Конец', seg(heads, o.head, (v) => set({ head: v }))), row('Начало', seg(heads, o.tail, (v) => set({ tail: v }))), row('Линия', seg([{ id: '', name: '━' }, { id: 'dash', name: '╌' }, { id: 'dot', name: '┈' }], o.dash || '', (v) => set({ dash: v || null }))));
  } else {
    if (o.type === 'shape') box.append(h('div', { class: 'kinds' }, SHAPE_KINDS.map((k) => h('button', { class: 'kind' + (o.kind === k.id ? ' on' : ''), title: k.name, onclick: () => set({ kind: k.id }), html: shapeThumb(k.id) }))));
    if (o.type === 'frame') box.append(h('div', { class: 'stylelist' }, FRAME_STYLES.map((s) => h('button', { class: 'btn small' + (o.style === s.id ? ' primary' : ''), onclick: () => set({ style: s.id }) }, s.name))));
    if (o.type === 'banner') box.append(h('div', { class: 'stylelist' }, BANNER_STYLES.map((s) => h('button', { class: 'btn small' + (o.style === s.id ? ' primary' : ''), onclick: () => set({ style: s.id }) }, s.name))));
    box.append(row('Контур', colorButton(o.stroke, (c) => set({ stroke: c }))), row('Заливка', colorButton(o.fill, (c) => set({ fill: c }), { allowNone: true })),
      slider({ label: 'Прозрачность заливки', min: 0, max: 100, value: Math.round((o.fillOp ?? 1) * 100), onInput: (v) => set({ fillOp: v / 100 }), fmt: (v) => v + '%' }),
      slider({ label: 'Толщина', min: 0, max: 14, step: 0.5, value: o.sw, onInput: (v) => set({ sw: v }) }),
      row('Линия', seg([{ id: '', name: '━' }, { id: 'dash', name: '╌' }, { id: 'dot', name: '┈' }], o.dash || '', (v) => set({ dash: v || null }))));
    const hc = h('input', { type: 'checkbox', checked: !!o.hatch }); hc.onchange = () => set({ hatch: hc.checked }); box.append(h('label', { class: 'chk' }, hc, 'Штриховка'));
  }
  popover(btn, box, { cls: 'pop-tool' });
};
P.stickerOptions = function (btn) {
  const objs = this.selObjs(); const o = objs[0]; const box = h('div', { class: 'toolopts' });
  const set = (p) => this.tx(this.selPage, [o.id], () => Object.assign(o, p));
  if (!o.asset) {
    const [u1, u2] = stickerColorUse(o.sid);
    const row = (label, key) => h('div', { class: 'orow' }, h('span', { class: 'olab' }, label), colorButton(o[key], (c) => set({ [key]: c })));
    if (u1) box.append(row(u2 ? 'Основной' : 'Цвет', 'c1'));
    if (u2) box.append(row(u1 ? 'Дополнительный' : 'Цвет', 'c2'));
  }
  box.append(slider({ label: 'Прозрачность', min: 10, max: 100, value: Math.round((o.opacity ?? 1) * 100), onInput: (v) => set({ opacity: v / 100 }), fmt: (v) => v + '%' }));
  popover(btn, box, { cls: 'pop-tool' });
};
P.imageOptions = function (btn) {
  const o = this.selObjs()[0]; const box = h('div', { class: 'toolopts' });
  const set = (p) => this.tx(this.selPage, [o.id], () => Object.assign(o, p));
  const setShape = async (id) => {
    const sh = cropShape(id); const patch = { clip: id === 'none' ? '' : id };
    let w = o.w, hh = o.h;
    if (sh.square) w = hh = Math.min(o.w, o.h);
    else { try { const im = await loadImage(await assets.url(o.asset)); hh = w * im.height / im.width; } catch (_) { /* оставляем как есть */ } }
    Object.assign(patch, { w, h: hh, x: o.x + (o.w - w) / 2, y: o.y + (o.h - hh) / 2 });
    patch.radius = sh.rounded ? Math.round(Math.min(w, hh) * 0.18) : 0;
    if (id === 'none') Object.assign(patch, { zoom: 1, px: 50, py: 50 });
    set(patch); draw();
  };
  const draw = () => {
    const cur = o.clip || 'none'; const sh = cropShape(cur);
    box.replaceChildren(...[h('div', { class: 'olab' }, 'Обрезать по фигуре'),
      h('div', { class: 'cropgrid' }, CROP_SHAPES.map((k) => h('button', { class: 'cropb' + (k.id === cur ? ' on' : ''), title: k.name, onclick: () => setShape(k.id) }, cropThumb(k.id)))),
      slider({ label: 'Приблизить', min: 100, max: 300, value: Math.round((o.zoom || 1) * 100), onInput: (v) => set({ zoom: v / 100 }), fmt: (v) => v + '%' }),
      slider({ label: 'Кадр ↔', min: 0, max: 100, value: o.px ?? 50, onInput: (v) => set({ px: v }) }),
      slider({ label: 'Кадр ↕', min: 0, max: 100, value: o.py ?? 50, onInput: (v) => set({ py: v }) }),
      cur === 'none' || sh.rounded || cur === 'square' ? slider({ label: 'Скругление', min: 0, max: Math.max(100, Math.round(Math.min(o.w, o.h) / 2)), value: o.radius || 0, onInput: (v) => set({ radius: v }) }) : null,
      slider({ label: 'Прозрачность', min: 10, max: 100, value: Math.round((o.opacity ?? 1) * 100), onInput: (v) => set({ opacity: v / 100 }), fmt: (v) => v + '%' }),
      h('div', { class: 'orow' }, h('span', { class: 'olab' }, 'Рамка'), seg([{ id: 'none', name: 'Нет' }, { id: 'white', name: 'Фото' }, { id: 'tape', name: 'Скотч' }, { id: 'shadow', name: 'Тень' }], o.frame || 'none', (v) => set({ frame: v }))),
      h('p', { class: 'hint' }, 'Рисовать можно прямо поверх картинки.')].filter(Boolean));
  };
  draw();
  popover(btn, box, { cls: 'pop-tool' });
};

// ---------- Текстовая панель ----------
P.updateTextbar = function () {
  const bar = this.textbar; if (!bar) return;
  const objs = this.selObjs();
  const textObjs = objs.filter((o) => ['text', 'frame', 'banner', 'table'].includes(o.type));
  const show = !this.readMode && (this.editing || (textObjs.length && textObjs.length === objs.length));
  if (!show) { bar.classList.add('hidden'); return; }
  if (!this._tbBuilt) this.buildTextbar();
  bar.classList.remove('hidden'); this.layoutTextbar();
  const o = this.editing ? this.editing.o : textObjs[0];
  const q = this.editing ? R.queryFormat(this.editing.inn, R.getRange(this.editing.inn)) : {};
  const t = this._tb;
  t.font.textContent = (o.font || '').replace(/^my:/, '') || 'Шрифт'; t.font.style.fontFamily = fontStack(o.font);
  t.size.value = Math.round(q.size || o.size || 20);
  t.bold.classList.toggle('on', !!q.bold); t.italic.classList.toggle('on', !!q.italic);
  t.lively.classList.toggle('on', !!o.lively);
  t.color.setValue(o.color);
  t.tableTools.style.display = o.type === 'table' ? '' : 'none';
  t.flowTools.style.display = o.flow ? '' : 'none';
};
P.buildTextbar = function () {
  this._tbBuilt = true; const bar = this.textbar; const t = this._tb = {};
  const hold = (fn) => (e) => { this.holdEdit(); e && e.preventDefault && e.preventDefault(); fn(e); };
  const mk = (name, title, fn) => { const b = h('button', { class: 'ibtn', title, onmousedown: (e) => e.preventDefault(), onclick: (e) => { this.holdEdit(); fn(e); } }, ico(name, 18)); return b; };
  t.font = h('button', { class: 'fontbtn', title: 'Шрифт', onmousedown: (e) => e.preventDefault(), onclick: (e) => { this.holdEdit(); this.fontPicker(e.currentTarget); } }, 'Шрифт');
  t.size = h('input', { class: 'sizeinp', type: 'number', min: 6, max: 300, title: 'Размер' });
  t.size.addEventListener('change', () => { this.holdEdit(); const v = +t.size.value; if (this.editing && R.getRange(this.editing.inn) && !R.getRange(this.editing.inn).collapsed) this.fmt(R.setFontSize, Math.round((v / (this.editing.o.size || 20)) * 100) / 100); else this.setTextProp({ size: v }); });
  const step = (d) => { const v = clamp((+t.size.value || 20) + d, 6, 300); t.size.value = v; t.size.dispatchEvent(new Event('change')); };
  t.bold = mk('bold', 'Жирный', () => this.fmt(R.toggleBold)); t.italic = mk('italic', 'Курсив', () => this.fmt(R.toggleItalic));
  t.color = colorButton('#2f2a3d', (c) => { this.holdEdit(); if (this.editing && R.getRange(this.editing.inn) && !R.getRange(this.editing.inn).collapsed) this.fmt(R.setColor, c); else if (this.editing) this.fmt(R.setColor, c); else this.setTextProp({ color: c }); }, { title: 'Цвет текста' });
  t.color.addEventListener('pointerdown', () => this.holdEdit());
  t.under = mk('underline', 'Подчёркивание', (e) => this.underlinePicker(e.currentTarget));
  t.strike = mk('strike', 'Зачёркнутый', () => this.fmt(R.toggleStrike));
  t.hl = mk('highlight', 'Выделение', (e) => this.highlightPicker(e.currentTarget));
  t.head = mk('font', 'Заголовок', (e) => this.headingPicker(e.currentTarget));
  t.alignL = mk('alignl', 'По левому краю', () => this.alignText('left')); t.alignJ = mk('alignj', 'По ширине', () => this.alignText('justify')); t.alignC = mk('alignc', 'По центру', () => this.alignText('center')); t.alignR = mk('alignr', 'По правому краю', () => this.alignText('right'));
  t.list = mk('list', 'Список', (e) => this.listPicker(e.currentTarget));
  t.lively = mk('hand', 'Живой почерк', (e) => this.livelyPicker(e.currentTarget));
  t.more = mk('more', 'Ещё', (e) => this.textMore(e.currentTarget));
  t.tableTools = mk('table', 'Таблица', (e) => this.tableOptions(e.currentTarget));
  t.flowDone = mk('check', 'Готово — закончить печать на листе', () => this.flowClose());
  t.flowDel = mk('trash', 'Удалить текст с этого листа', () => this.flowDelete());
  t.flowTools = h('span', { class: 'flowtools' }, h('i', { class: 'vsep' }), t.flowDone, t.flowDel);
  const grip = h('div', { class: 'dock-handle tb-grip', title: 'Перетащите панель куда удобно (двойное касание — вернуть наверх)' }, ico('move', 16));
  grip.addEventListener('pointerdown', (e) => {
    e.preventDefault(); grip.setPointerCapture(e.pointerId); this.holdEdit();
    const r = bar.getBoundingClientRect(); const dx = e.clientX - r.left, dy = e.clientY - r.top;
    grip.onpointermove = (ev) => { this.holdEdit(); M.settings.textbarPos = { x: ev.clientX - dx, y: ev.clientY - dy }; this.layoutTextbar(); };
    grip.onpointerup = () => { grip.onpointermove = null; M.saveSettings(); };
  });
  grip.addEventListener('dblclick', () => { M.settings.textbarPos = null; M.saveSettings(); this.layoutTextbar(); });
  bar.append(grip);
  bar.append(t.font, h('div', { class: 'sizebox' }, h('button', { class: 'tiny', onclick: () => step(-2) }, '−'), t.size, h('button', { class: 'tiny', onclick: () => step(2) }, '+')), t.bold, t.italic, t.under, t.strike, t.hl, t.color, h('i', { class: 'vsep' }), t.head, t.alignL, t.alignC, t.alignR, t.alignJ, t.list, t.lively, t.tableTools, t.more, t.flowTools);
};
P.alignText = function (a) { if (this.editing) this.fmt(R.setAlign, a); else this.setTextProp({ align: a }); };
P.fontPicker = function (btn) {
  const box = h('div', { class: 'fontpop' }); const cur = (this.editing ? this.editing.o : this.selObjs()[0]).font;
  const choose = async (name) => { await ensureFont(name); if (this.editing && R.getRange(this.editing.inn) && !R.getRange(this.editing.inn).collapsed) this.fmt(R.setFont, fontStack(name)); else this.setTextProp({ font: name }); closeAllPopovers(); };
  const item = (name, label) => h('button', { class: 'fitem' + (cur === name ? ' on' : ''), style: { fontFamily: fontStack(name) }, onclick: () => choose(name) }, label || name, h('small', {}, 'Съешь ещё этих мягких булок 123'));
  customFonts.list().then((list) => { if (list.length) { box.prepend(h('div', { class: 'flabel' }, 'Мои шрифты'), ...list.map((f) => item('my:' + f.id, f.name))); list.forEach((f) => customFonts.load && customFonts.load(f)); } });
  Object.entries(FONT_CATS).forEach(([k, label]) => { const fs = FONTS.filter((f) => f.cat === k); if (!fs.length) return; box.append(h('div', { class: 'flabel' }, label), ...fs.map((f) => item(f.name))); });
  box.append(h('button', { class: 'btn small', onclick: () => { closeAllPopovers(); this.app.openFontMaker && this.app.openFontMaker(); } }, '+ Создать свой шрифт'));
  popover(btn, box, { cls: 'pop-fonts', width: 320 });
};
P.underlinePicker = function (btn) {
  const box = h('div', { class: 'toolopts' }); let color = '#e0608a';
  const grid = h('div', { class: 'ulgrid' }, R.UNDERLINES.map((u) => h('button', { class: 'ulitem', onmousedown: (e) => e.preventDefault(), onclick: () => { this.holdEdit(); this.fmt(R.setUnderline, u.id, color); } }, h('span', { class: 'u-' + u.id, style: { '--uc': color } }, u.name))));
  box.append(h('div', { class: 'orow' }, h('span', { class: 'olab' }, 'Цвет линии'), colorButton(color, (c) => { color = c; grid.querySelectorAll('span').forEach((s) => s.style.setProperty('--uc', c)); })), grid,
    h('button', { class: 'btn small', onmousedown: (e) => e.preventDefault(), onclick: () => { this.holdEdit(); this.fmt(R.setUnderline, null); } }, 'Убрать подчёркивание'));
  popover(btn, box, { cls: 'pop-tool', keep: true });
};
P.highlightPicker = function (btn) {
  const box = h('div', { class: 'toolopts' }); let color = '#ffe27a';
  const grid = h('div', { class: 'ulgrid' }, R.HIGHLIGHTS.map((u) => h('button', { class: 'ulitem', onmousedown: (e) => e.preventDefault(), onclick: () => { this.holdEdit(); this.fmt(R.setHighlight, u.id, color); } }, h('span', { class: 'hl-' + u.id, style: { '--hc': color } }, u.name))));
  box.append(h('div', { class: 'orow' }, h('span', { class: 'olab' }, 'Цвет'), colorButton(color, (c) => { color = c; grid.querySelectorAll('span').forEach((s) => s.style.setProperty('--hc', c)); })), grid,
    h('button', { class: 'btn small', onmousedown: (e) => e.preventDefault(), onclick: () => { this.holdEdit(); this.fmt(R.setHighlight, null); } }, 'Убрать выделение'));
  popover(btn, box, { cls: 'pop-tool', keep: true });
};
P.headingPicker = function (btn) {
  const box = h('div', { class: 'listpop' }, R.HEADINGS.map((x) => h('button', { class: 'pm-item hd' + x.lvl, onmousedown: (e) => e.preventDefault(), onclick: () => { this.holdEdit(); this.fmt(R.setHeading, x.lvl); closeAllPopovers(); } }, x.name)));
  popover(btn, box, { keep: true });
};
P.listPicker = function (btn) {
  const box = h('div', { class: 'toolopts' });
  const mk = M.settings.markers || [];
  box.append(h('div', { class: 'orow' }, h('button', { class: 'btn small', onmousedown: (e) => e.preventDefault(), onclick: () => { this.holdEdit(); this.fmt(R.toggleList, true, null); } }, '1. Нумерованный')));
  box.append(h('div', { class: 'mkgrid' }, [...R.LIST_MARKERS, ...mk.map((g, i) => ({ id: 'u' + i, g }))].map((m) => h('button', { class: 'mk', onmousedown: (e) => e.preventDefault(), onclick: () => { this.holdEdit(); this.fmt(R.toggleList, false, m.id.startsWith('u') ? m.g : m.id); } }, m.g))));
  const inp = h('input', { class: 'inp', placeholder: 'Свой маркер (символ или эмодзи)', maxlength: 2 });
  box.append(h('div', { class: 'row' }, inp, h('button', { class: 'btn small', onclick: () => { if (!inp.value.trim()) return; (M.settings.markers = M.settings.markers || []).push(inp.value.trim()); M.saveSettings(); this.listPicker(btn); } }, 'Добавить')));
  popover(btn, box, { cls: 'pop-tool', keep: true });
};
P.livelyPicker = function (btn) {
  const o = this.editing ? this.editing.o : this.selObjs()[0]; const box = h('div', { class: 'toolopts' });
  const c = h('input', { type: 'checkbox', checked: !!o.lively });
  c.onchange = () => this.setTextProp({ lively: c.checked });
  box.append(h('label', { class: 'chk' }, c, 'Живой почерк (буквы чуть пляшут)'), slider({ label: 'Сила', min: 0, max: 200, value: Math.round((o.livelyAmp ?? 1) * 100), onInput: (v) => this.setTextProp({ livelyAmp: v / 100 }), fmt: (v) => v + '%' }));
  box.append(slider({ label: 'Интервал между буквами', min: -5, max: 30, value: Math.round((o.ls || 0) * 100), onInput: (v) => this.setTextProp({ ls: v / 100 }), fmt: (v) => v / 100 + ' em' }),
    slider({ label: 'Межстрочный', min: 100, max: 220, value: Math.round((o.lh || 1.3) * 100), onInput: (v) => this.setTextProp({ lh: v / 100 }), fmt: (v) => v / 100 }));
  popover(btn, box, { cls: 'pop-tool', keep: true });
};
P.textMore = function (btn) {
  const o = this.editing ? this.editing.o : this.selObjs()[0]; const box = h('div', { class: 'toolopts' });
  if (o.type === 'text') { const sc = h('input', { type: 'checkbox', checked: !!o.snap }); sc.onchange = () => { this.holdEdit(); this.setTextProp({ snap: sc.checked }); }; box.append(h('label', { class: 'chk' }, sc, 'Строки по линиям листа (линейка / клетка)')); }
  box.append(h('div', { class: 'orow' }, h('span', { class: 'olab' }, 'Фон блока'), colorButton(o.fillColor || 'none', (c) => this.setTextProp({ fillColor: c === 'none' ? null : c }), { allowNone: true })));
  box.append(h('div', { class: 'orow' }, h('button', { class: 'btn small', onmousedown: (e) => e.preventDefault(), onclick: () => { this.holdEdit(); this.fmt(R.clearFormat); } }, 'Сбросить оформление'), h('button', { class: 'btn small', onmousedown: (e) => e.preventDefault(), onclick: () => { this.holdEdit(); closeAllPopovers(); this.insertLink(); } }, 'Ссылка…')));
  box.append(h('div', { class: 'orow' }, h('button', { class: 'btn small', onmousedown: (e) => e.preventDefault(), onclick: () => { this.holdEdit(); this.insertCheckbox(); closeAllPopovers(); } }, '☐ Чекбокс')));
  popover(btn, box, { cls: 'pop-tool', keep: true });
};
P.insertCheckbox = function () { this.fmt(R.toggleList, false, 'chk'); };
P.insertLink = function () { this.app.insertLink && this.app.insertLink(this); };

// ---------- Таблица ----------
P.tableOptions = function (btn) {
  const t = this.curTable(); if (!t) return; const o = t.o; const box = h('div', { class: 'toolopts' });
  const B = (label, fn) => h('button', { class: 'btn small', onclick: () => { this.holdEdit(); fn(); } }, label);
  const setT = (p) => this.tx(t.pageId, [o.id], () => Object.assign(o, p));
  box.append(h('div', { class: 'grid2' }, B('+ строка ниже', () => this.tableAddRow(true)), B('+ строка выше', () => this.tableAddRow(false)), B('+ столбец справа', () => this.tableAddCol(true)), B('+ столбец слева', () => this.tableAddCol(false)), B('− строка', () => this.tableDelRow()), B('− столбец', () => this.tableDelCol()), B('Объединить', () => this.tableMerge()), B('Разъединить', () => this.tableSplit())));
  box.append(h('div', { class: 'orow' }, h('span', { class: 'olab' }, 'Заливка ячейки'), colorButton('none', (c) => this.tableCellProp({ fill: c === 'none' ? null : c }), { allowNone: true })));
  box.append(h('div', { class: 'orow' }, h('span', { class: 'olab' }, 'Штриховка'), colorButton('none', (c) => this.tableCellProp(c === 'none' ? { hatch: false } : { hatch: true, hatchColor: c }), { allowNone: true })));
  box.append(h('div', { class: 'orow' }, h('span', { class: 'olab' }, 'Цвет границ'), colorButton(o.border.color, (c) => setT({ border: { ...o.border, color: c } }))));
  box.append(slider({ label: 'Толщина границ', min: 0, max: 6, step: 0.5, value: o.border.width, onInput: (v) => setT({ border: { ...o.border, width: v } }) }));
  box.append(h('div', { class: 'orow' }, h('span', { class: 'olab' }, 'Линии'), seg([{ id: 'solid', name: '━' }, { id: 'dashed', name: '╌' }, { id: 'dotted', name: '┈' }], o.border.style, (v) => setT({ border: { ...o.border, style: v } }))));
  const hr = h('input', { type: 'checkbox', checked: !!o.headerRow }); hr.onchange = () => setT({ headerRow: hr.checked });
  box.append(h('label', { class: 'chk' }, hr, 'Выделить первую строку'), h('div', { class: 'orow' }, h('span', { class: 'olab' }, 'Цвет шапки'), colorButton(o.headerFill || '#eee', (c) => setT({ headerFill: c }))), h('div', { class: 'orow' }, h('span', { class: 'olab' }, 'Чередование строк'), colorButton(o.zebra || 'none', (c) => setT({ zebra: c === 'none' ? null : c }), { allowNone: true })));
  box.append(h('div', { class: 'orow' }, h('span', { class: 'olab' }, 'Выравнивание в ячейке'), seg([{ id: 'left', name: '⇤' }, { id: 'center', name: '↔' }, { id: 'right', name: '⇥' }], 'left', (v) => this.tableCellProp({ align: v })), seg([{ id: 'top', name: '⤒' }, { id: 'middle', name: '↕' }, { id: 'bottom', name: '⤓' }], 'top', (v) => this.tableCellProp({ valign: v }))));
  box.append(h('p', { class: 'hint' }, 'Чтобы выбрать несколько ячеек: нажмите ячейку, затем Shift + другая ячейка.'));
  popover(btn, box, { cls: 'pop-tool', keep: true });
};

// ---------- Оглавление / страницы ----------
P.openTOC = function (btn) {
  const box = h('div', { class: 'tocpop' }); const nb = this.nb;
  const build = async () => {
    box.replaceChildren();
    const tabs = h('div', { class: 'stabs' }); box.append(tabs);
    const body = h('div', { class: 'tocbody' }); box.append(body);
    const show = async (tab) => {
      [...tabs.children].forEach((t) => t.classList.toggle('on', t.dataset.t === tab)); body.replaceChildren();
      if (tab === 'toc') {
        const items = [];
        for (let i = 0; i < nb.pageOrder.length; i++) { const pg = await M.getPage(nb.pageOrder[i]); M.pageHeadings(pg).forEach((hd) => items.push({ i, hd })); }
        if (!items.length) body.append(h('p', { class: 'hint' }, 'Заголовки появятся здесь автоматически — оформите текст как «Заголовок 1–4».'));
        items.forEach(({ i, hd }) => body.append(h('button', { class: 'tocitem l' + hd.lvl, onclick: () => { closeAllPopovers(); this.goTo(i, { fit: true }); } }, hd.text, h('span', {}, i + 1))));
      } else if (tab === 'pages') {
        nb.pageOrder.forEach((id, i) => {
          const row = h('div', { class: 'pgrow' + (i === this.cur ? ' on' : '') }, h('button', { class: 'pgname', onclick: () => { closeAllPopovers(); this.goTo(i, { fit: true }); } }, 'Страница ' + (i + 1)),
            iconBtn('up', 'Выше', async () => { if (i > 0) { await this.movePageTo(i, i - 1); build(); } }), iconBtn('down', 'Ниже', async () => { if (i < nb.pageOrder.length - 1) { await this.movePageTo(i, i + 1); build(); } }),
            iconBtn('duplicate', 'Дублировать', async () => { await this.duplicatePageAt(i); build(); }), iconBtn('trash', 'В корзину', async () => { await this.removePage(i); build(); }, 'danger'));
          body.append(row);
        });
        body.append(h('button', { class: 'btn small', onclick: async () => { await this.addPage(); build(); } }, '+ Добавить страницу'));
      } else {
        const bm = Object.entries(nb.bookmarks || {}).map(([page, v]) => ({ page, title: v.title }));
        if (!bm.length) body.append(h('p', { class: 'hint' }, 'Закладок пока нет. Нажмите значок закладки внизу, чтобы пометить страницу.'));
        bm.forEach((b) => { const i = nb.pageOrder.indexOf(b.page); if (i >= 0) body.append(h('button', { class: 'tocitem', onclick: () => { closeAllPopovers(); this.goTo(i, { fit: true }); } }, b.title || 'Страница ' + (i + 1), h('span', {}, i + 1))); });
      }
    };
    [['toc', 'Оглавление'], ['pages', 'Страницы'], ['bm', 'Закладки']].forEach(([k, n]) => tabs.append(h('button', { class: 'stab', dataset: { t: k }, onclick: () => show(k) }, n)));
    await show(this._tocTab || 'toc'); tabs.addEventListener('click', (e) => { const t = e.target.closest('.stab'); if (t) this._tocTab = t.dataset.t; });
  };
  build();
  popover(btn, box, { cls: 'pop-toc', width: 330, keep: false });
};
P.movePageTo = async function (from, to) { await M.movePage(this.nb, from, to); this.cur = to; await this.goTo(to, { fit: false }); };

P.openMenu = function (btn) {
  const a = this.app; const nb = this.nb;
  const items = h('div', { class: 'listpop' });
  const add = (label, fn) => items.append(h('button', { class: 'pm-item', onclick: () => { closeAllPopovers(); fn(); } }, label));
  add('Свойства тетради (фон, обложка, вид)…', () => a.notebookSettings(nb, this));
  if (nb.kind === 'pages') add(nb.view === 'book' ? 'Режим: прокрутка' : 'Режим: тетрадь (листание)', () => a.setView(this, nb.view === 'book' ? 'scroll' : 'book'));
  if (nb.kind === 'board') add('Добавить лист на доску', () => this.addSheet());
  add('Вставить оглавление на страницу', () => this.insertTOC());
  add('Печать…', () => a.printNotebook(nb, this));
  add('Экспорт в PDF…', () => a.exportPDF(nb, this));
  add('Вставить PDF для письма поверх…', () => a.importPDFInto && a.importPDFInto(this));
  add('Копировать в буфер: всю страницу', () => { this.selectAll(); this.copySel(); this.clearSel(); });
  add('Настройки пера и жестов…', () => a.openSettings());
  popover(btn, items, { side: 'bottom' });
};

// Живой чек-лист → обычный текстовый блок (копия, дальше живёт сам по себе)
P.unlinkChecklist = async function (o) {
  const PL = await import('./planner.js'); const r = PL.get(o.listId);
  const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  let html = '<p><b>' + esc(r ? r.icon + ' ' + r.title : 'Список') + '</b></p>';
  if (r && r.items.length) {
    html += '<ul data-mk="chk">'; let open = false;
    r.items.forEach((it, i) => {
      const li = '<li' + (it.done ? ' data-done="1"' : '') + '>' + (esc(it.text) || '<br>');
      if (it.level && i > 0) { html += (open ? '' : '<ul data-mk="chk">') + li + '</li>'; open = true; }
      else { if (open) { html += '</ul></li>'; open = false; } else if (i > 0) html += '</li>'; html += li; }
    });
    html += (open ? '</ul></li>' : '</li>') + '</ul>';
  }
  const t = newObj('text', { x: o.x, y: o.y, w: Math.max(240, o.w), html, size: o.size || 20, color: o.color || '#2f2a3d' });
  if (o.font) t.font = o.font;
  const pageId = this.selPage; const page = this.pages.get(pageId);
  this.tx(pageId, [o.id], () => { const i = page.objects.indexOf(o); page.objects.splice(i, 1, t); return [o.id, t.id]; });
  this.select([t.id], pageId); toast('Готово: теперь это обычный текст, не связанный с панелью');
};

P.unlinkSchedule = async function (o) {
  const PL = await import('./planner.js');
  const ws = o.week === 'current' || !o.week ? PL.weekKey(PL.today()) : o.week;
  const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  let html = '<p><b>🗓 ' + esc(PL.fmtDate(ws) + ' – ' + PL.fmtDate(PL.addDays(ws, 6))) + '</b></p>';
  for (let i = 0; i < 7; i++) {
    const d = PL.addDays(ws, i); const evs = PL.eventsOn(d); if (!evs.length) continue;
    html += '<p><b>' + PL.WD_FULL[i].replace(/^./, (c) => c.toUpperCase()) + ', ' + esc(PL.fmtDate(d)) + '</b></p><ul data-mk="dot">';
    evs.forEach((e) => { const tg = (e.tags || []).map((id) => PL.get(id)).filter(Boolean).map((x) => '[' + esc(x.name) + '] ').join(''); html += '<li>' + PL.fmtTime(e.start) + '–' + PL.fmtEnd(e.end) + ' — ' + tg + esc((e.icon ? e.icon + ' ' : '') + e.title) + '</li>'; });
    html += '</ul>';
  }
  const t = newObj('text', { x: o.x, y: o.y, w: Math.max(260, Math.min(o.w, 520)), html, size: 18, color: o.color || '#2f2a3d' });
  const pageId = this.selPage; const page = this.pages.get(pageId);
  this.tx(pageId, [o.id], () => { const i = page.objects.indexOf(o); page.objects.splice(i, 1, t); return [o.id, t.id]; });
  this.select([t.id], pageId); toast('Готово: теперь это обычный текст, не связанный с расписанием');
};
