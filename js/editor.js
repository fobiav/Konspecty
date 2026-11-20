// Редактор: ядро (холст, раскладка, масштаб, страницы, история, сохранение)
import { h, clamp, clone, uid, pageSize, debounce } from './util.js';
import * as M from './model.js';
import { PageView } from './pageview.js';
import { ruleGrid, paperStyle } from './paper.js';
import { objBBox, invalidate } from './objects.js';
import { applyTheme } from './themes.js';

const GAP = 36;      // расстояние между страницами в режиме прокрутки
const SPREAD_GAP = 4;

export class Editor {
  constructor(app, nb) {
    this.app = app; this.nb = nb;
    this.pages = new Map(); this.views = new Map();
    this.vt = { x: 0, y: 0, s: 1, r: 0 };
    this.cur = clamp(nb.lastPage || 0, 0, nb.pageOrder.length - 1);
    this.layout = []; this.spread = false;
    this.sel = new Set(); this.selPage = null;
    this.active = null;
    this.hist = { undo: [], redo: [] };
    this.readMode = false;
    this.tool = 'select';
    this.drawLayer = 1;
    this.listeners = [];
    this._sync = Promise.resolve();
    this.clip = null;
    this.fitScale = 1;
    this.backStack = [];
    this.buildDOM();
  }

  // ---------- DOM ----------
  buildDOM() {
    this.root = h('div', { class: 'editor' });
    this.stage = h('div', { class: 'stage' });
    this.paperBg = h('div', { class: 'inf-paper' });
    this.world = h('div', { class: 'world' });
    this.overlay = h('div', { class: 'ed-overlay' });
    this.stage.append(this.paperBg, this.world);
    this.root.append(this.stage, this.overlay);
  }

  async init() {
    this.rect = this.stage.getBoundingClientRect();
    this.bindInput();
    this.buildUI();
    this.ro = new ResizeObserver(() => this.onResize());
    this.ro.observe(this.stage);
    await this.goTo(this.cur, { fit: true, noSave: true });
    this.refreshUI();
  }

  on(target, ev, fn, opts) { target.addEventListener(ev, fn, opts); this.listeners.push(() => target.removeEventListener(ev, fn, opts)); }

  async destroy() {
    this.listeners.forEach((f) => f()); this.ro && this.ro.disconnect();
    this.flushView();
    await M.flushAll();
    this.views.forEach((v) => v.destroy());
    this.root.remove();
  }

  onResize() {
    const r = this.stage.getBoundingClientRect();
    if (Math.abs(r.width - this.rect.width) < 1 && Math.abs(r.height - this.rect.height) < 1) { this.rect = r; return; }
    const was = this.spread;
    this.rect = r;
    if (this.nb.kind === 'pages' && this.nb.view === 'book') {
      const now = this.wantSpread();
      if (now !== was) { this.goTo(this.cur, { fit: true }); return; }
      if (this.atFit) this.fit(false);
    } else if (this.atFit) this.fit(false);
    this.positionUI && this.positionUI();
  }

  // ---------- Контекст отрисовки ----------
  objCtx(page) {
    return {
      getObj: (id) => page.objects.find((o) => o.id === id),
      paperStyle: () => paperStyle(this.nb.bg),
      ruleGrid: () => ruleGrid(this.nb.bg),
    };
  }
  pageOf(id) { return this.pages.get(id); }
  findObj(pageId, id) { const p = this.pages.get(pageId); return p ? p.objects.find((o) => o.id === id) : null; }
  get isInf() { return this.nb.kind === 'infinite' || this.nb.kind === 'board'; }

  // ---------- Преобразование вида ----------
  toWorld(cx, cy) {
    const r = this.rect, v = this.vt; const px = cx - r.left - v.x, py = cy - r.top - v.y;
    const a = ((v.r || 0) * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a);
    return [(c * px + sn * py) / v.s, (-sn * px + c * py) / v.s];
  }
  toScreen(wx, wy) {
    const r = this.rect, v = this.vt; const a = ((v.r || 0) * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a);
    return [v.x + v.s * (c * wx - sn * wy) + r.left, v.y + v.s * (sn * wx + c * wy) + r.top];
  }
  // сдвиг так, чтобы мировая точка (wx,wy) оказалась в экранной точке (px,py) (координаты сцены)
  pinVT(wx, wy, px, py, s, r) {
    const a = (r * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a);
    this.setVT(px - s * (c * wx - sn * wy), py - s * (sn * wx + c * wy), s, { r });
  }

  setVT(x, y, s, opts = {}) {
    this.vt.x = x; this.vt.y = y; this.vt.s = s;
    if (opts.r !== undefined) this.vt.r = opts.r;
    this.applyVT();
  }
  applyVT() {
    const { x, y, s } = this.vt; const r = this.vt.r || 0;
    this.world.style.willChange = 'transform';
    this.world.style.transform = `translate(${x}px, ${y}px) rotate(${r}deg) scale(${s})`;
    clearTimeout(this._wcT);
    this._wcT = setTimeout(() => { this.world.style.willChange = 'auto'; }, 160); // после жеста слой перерисовывается в новом масштабе — без потери чёткости
    this.stage.style.setProperty('--s', s);
    this.stage.style.setProperty('--inv', 1 / s);
    if (this.isInf) this.updateInfPaper();
    this.atFit = Math.abs(s - this.fitScale) < this.fitScale * 0.02 && Math.abs(r) < 0.5;
    if (this.nb.view === 'scroll' && this.nb.kind === 'pages') this.scheduleSync();
    this.positionUI && this.positionUI();
    this.saveViewSoon();
  }
  updateInfPaper() {
    const { x, y, s } = this.vt; const rot = this.vt.r || 0;
    const W = this.stage.clientWidth || this.rect.width, H = this.stage.clientHeight || this.rect.height;
    const D = Math.ceil(Math.hypot(W, H)) + 4; const el = this.paperBg;
    Object.assign(el.style, { left: (W - D) / 2 + 'px', top: (H - D) / 2 + 'px', width: D + 'px', height: D + 'px', right: 'auto', bottom: 'auto', transform: `rotate(${rot}deg)` });
    const a = (rot * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a);
    const ox = x - W / 2, oy = y - H / 2; // мировой ноль относительно центра сцены
    const lx = D / 2 + (c * ox + sn * oy), ly = D / 2 + (-sn * ox + c * oy);
    if (this.nb.kind === 'board') {
      Object.assign(el.style, { backgroundColor: '', backgroundImage: 'radial-gradient(circle, rgba(120,110,150,.28) 1.4px, transparent 1.8px)', backgroundSize: `${28 * s}px ${28 * s}px`, backgroundPosition: `${lx}px ${ly}px`, backgroundBlendMode: 'normal' });
      return;
    }
    const st = paperStyle(this.nb.bg, s);
    Object.assign(el.style, st);
    const sizes = st.backgroundSize.split(', ');
    el.style.backgroundPosition = sizes.map(() => `${lx}px ${ly}px`).join(', ');
  }

  scheduleSync() {
    if (this._syncRaf) return;
    this._syncRaf = requestAnimationFrame(() => { this._syncRaf = 0; this.syncViews(); this.updateCurFromScroll(); });
  }

  zoomAt(cx, cy, k) {
    const r = this.rect; const px = cx - r.left, py = cy - r.top;
    const ns = clamp(this.vt.s * k, this.minScale(), 24);
    const [wx, wy] = this.toWorld(cx, cy);
    this.pinVT(wx, wy, px, py, ns, this.vt.r || 0);
  }
  rotateAt(cx, cy, dr) {
    const r = this.rect; const [wx, wy] = this.toWorld(cx, cy);
    let nr = (this.vt.r || 0) + dr; nr = ((nr + 180) % 360 + 360) % 360 - 180;
    this.pinVT(wx, wy, cx - r.left, cy - r.top, this.vt.s, nr);
  }
  setRotation(deg) { const r = this.rect; this.rotateAt(r.left + r.width / 2, r.top + r.height / 2, deg - (this.vt.r || 0)); }
  minScale() { return Math.min(0.08, this.fitScale * 0.5); }

  bounds() {
    if (this.layout.length === 0) return { x: 0, y: 0, w: 1, h: 1 };
    if (this.isInf) {
      const pg = this.pages.get(this.layout[0].id);
      let b = null;
      if (pg) {
        for (const o of pg.objects) { if (o.type === 'sheet' || o.type === 'stroke' || true) { const bb = objBBox(o, this.objCtx(pg)); if (!isFinite(bb.x)) continue; b = b ? this.union(b, bb) : { ...bb }; } }
      }
      return b || { x: 0, y: 0, w: this.pageW, h: this.pageH };
    }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    this.layout.forEach((e) => { x0 = Math.min(x0, e.x); y0 = Math.min(y0, e.y); x1 = Math.max(x1, e.x + e.w); y1 = Math.max(y1, e.y + e.h); });
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  union(a, b) { const x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y), x1 = Math.max(a.x + a.w, b.x + b.w), y1 = Math.max(a.y + a.h, b.y + b.h); return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; }

  fit(animate = true) {
    const r = this.rect; const pad = r.width < 700 ? 8 : 18;
    const topPad = this.readMode ? pad : 0;
    let s, x, y;
    if (this.isInf) {
      const saved = this.curPage() && this.curPage().view;
      if (saved && !this._forceFit) { this.fitScale = saved.fs || 1; this.setVT(saved.x, saved.y, saved.s, { r: saved.r || 0 }); this.atFit = false; return; }
      const b = this.bounds();
      if (this.nb.kind === 'board') {
        s = clamp(Math.min((r.width - 2 * pad) / (b.w + 120), (r.height - 2 * pad - 60) / (b.h + 120)), 0.1, 1.2);
        x = (r.width - b.w * s) / 2 - b.x * s; y = (r.height - b.h * s) / 2 - b.y * s + 20;
      } else { s = 1; x = r.width / 2; y = r.height / 2; }
      this.fitScale = s;
    } else if (this.nb.view === 'scroll') {
      s = (r.width - 2 * pad) / this.pageW; if (s > 1.6) s = 1.6;
      this.fitScale = s;
      const ey = this.layout[this.cur] ? this.layout[this.cur].y : 0;
      x = (r.width - this.pageW * s) / 2; y = pad + 46 - ey * s;
    } else {
      const b = this.bounds();
      const avail = { w: r.width - 2 * pad, h: r.height - 2 * pad - 52 - 24 };
      s = Math.min(avail.w / b.w, avail.h / b.h); if (s > 2) s = 2;
      this.fitScale = s;
      x = (r.width - b.w * s) / 2 - b.x * s; y = 52 + (avail.h + 24 - b.h * s) / 2 + pad / 2 - b.y * s;
    }
    this._forceFit = false;
    this.setVT(x, y, s, { r: 0 });
    this.atFit = true;
  }

  // ---------- Раскладка ----------
  wantSpread() {
    const nb = this.nb;
    if (nb.kind !== 'pages' || nb.view !== 'book' || !M.settings.autoSpread) return false;
    const [pw, ph] = pageSize(nb.format, nb.orient);
    const r = this.stage.getBoundingClientRect();
    return pw < ph && r.width / Math.max(1, r.height) >= 1.28 && nb.pageOrder.length > 1;
  }

  computeLayout() {
    const nb = this.nb, order = nb.pageOrder;
    const [pw, ph] = pageSize(nb.format, nb.orient);
    this.pageW = pw; this.pageH = ph;
    const L = [];
    this.spread = false;
    if (nb.kind === 'pages' && nb.view === 'scroll') {
      let y = 0; order.forEach((id, i) => { L.push({ id, x: 0, y, w: pw, h: ph, idx: i }); y += ph + GAP; });
    } else if (nb.kind === 'pages') {
      if (this.wantSpread()) {
        this.spread = true;
        const i = this.cur - (this.cur % 2);
        L.push({ id: order[i], x: 0, y: 0, w: pw, h: ph, idx: i });
        if (order[i + 1]) L.push({ id: order[i + 1], x: pw + SPREAD_GAP, y: 0, w: pw, h: ph, idx: i + 1 });
      } else L.push({ id: order[this.cur], x: 0, y: 0, w: pw, h: ph, idx: this.cur });
    } else L.push({ id: order[Math.min(this.cur, order.length - 1)], x: 0, y: 0, w: 0, h: 0, idx: this.cur });
    this.layout = L;
  }

  visibleLayout() {
    if (this.nb.kind === 'pages' && this.nb.view === 'scroll') {
      const r = this.rect;
      const ys = [[r.left, r.top], [r.right, r.top], [r.left, r.bottom], [r.right, r.bottom]].map(([a, b]) => this.toWorld(a, b)[1]);
      const mg = r.height / this.vt.s * 0.6; const top = Math.min(...ys) - mg, bot = Math.max(...ys) + mg;
      return this.layout.filter((e) => e.y + e.h >= top && e.y <= bot);
    }
    return this.layout;
  }

  scheduleSyncNow() { return this.syncViews(); }

  syncViews() {
    this._sync = this._sync.then(async () => {
      const vis = this.visibleLayout(); const need = new Set(vis.map((e) => e.id));
      for (const e of vis) {
        let page = this.pages.get(e.id);
        if (!page) { page = await M.getPage(e.id); if (!page) continue; this.pages.set(e.id, page); }
        let v = this.views.get(e.id);
        if (!v) { v = new PageView(this, page, { x: e.x, y: e.y, w: e.w, h: e.h }); this.world.append(v.el); this.views.set(e.id, v); }
        else if (v.rect.x !== e.x || v.rect.y !== e.y || v.rect.w !== e.w || v.rect.h !== e.h) v.place({ x: e.x, y: e.y, w: e.w, h: e.h });
      }
      for (const [id, v] of this.views) if (!need.has(id)) { if (this.selPage === id) this.clearSel(); v.destroy(); this.views.delete(id); }
    }).catch((e) => console.error(e));
    return this._sync;
  }

  pageAtWorld(wx, wy, margin = 0) {
    if (this.isInf) { const e = this.layout[0]; return e ? { e, view: this.views.get(e.id), lx: wx, ly: wy } : null; }
    for (const e of this.layout) {
      if (wx >= e.x - margin && wx <= e.x + e.w + margin && wy >= e.y - margin && wy <= e.y + e.h + margin) return { e, view: this.views.get(e.id), lx: wx - e.x, ly: wy - e.y };
    }
    return null;
  }

  curPage() { const id = this.nb.pageOrder[this.cur]; return this.pages.get(id) || null; }
  activePageId() { return this.active && this.nb.pageOrder.includes(this.active) ? this.active : (this.layout[0] && this.layout[0].id); }

  updateCurFromScroll() {
    if (!(this.nb.kind === 'pages' && this.nb.view === 'scroll')) return;
    const cy = this.toWorld(this.rect.left + this.rect.width / 2, this.rect.top + this.rect.height * 0.4)[1];
    let best = 0;
    this.layout.forEach((e, i) => { if (cy >= e.y - GAP / 2) best = i; });
    if (best !== this.cur) { this.cur = best; this.nb.lastPage = best; this.refreshUI && this.refreshUI(); }
  }

  // ---------- Навигация ----------
  async goTo(idx, { fit = true, noSave = false, anim = null } = {}) {
    idx = clamp(idx, 0, this.nb.pageOrder.length - 1);
    this.clearSel(true);
    this.cur = idx; this.nb.lastPage = idx;
    this.computeLayout();
    // страницы, нужные для границ в бесконечных режимах
    if (this.isInf) { const id = this.layout[0].id; if (!this.pages.has(id)) this.pages.set(id, await M.getPage(id)); }
    if (!(this.nb.kind === 'pages' && this.nb.view === 'scroll')) {
      for (const [id, v] of this.views) { if (!this.layout.find((e) => e.id === id)) { v.destroy(); this.views.delete(id); } }
    }
    this._forceFit = false;
    if (fit) this.fit(false);
    await this.syncViews();
    if (this.nb.view === 'scroll' && this.nb.kind === 'pages') this.scheduleSync();
    if (this.isInf && !this.curPage()?.view) { /* первый вход */ }
    if (anim && this.world.animate) this.world.animate([{ opacity: 0.2, transform: `${this.world.style.transform} translateX(${anim * 40}px)` }, { opacity: 1, transform: this.world.style.transform }], { duration: 220, easing: 'ease-out' });
    this.refreshUI && this.refreshUI();
    if (!noSave) M.saveNotebook(this.nb);
  }
  step() { return this.spread ? 2 : 1; }
  next() { const n = this.cur + (this.spread ? 2 - (this.cur % 2) : 1); if (n < this.nb.pageOrder.length) this.goTo(n, { anim: 1 }); else this.app.toast('Это последняя страница'); }
  prev() { const n = this.spread ? (this.cur - (this.cur % 2)) - 2 : this.cur - 1; if (n >= 0) this.goTo(n, { anim: -1 }); }

  // ---------- История и изменения ----------
  snapObjs(page, ids) {
    const m = new Map();
    for (const id of ids) { const o = page.objects.find((x) => x.id === id); m.set(id, o ? clone(o) : null); }
    return m;
  }

  // Выполняет изменение и записывает его в историю. ids — объекты, которые будут изменены/удалены;
  // fn может вернуть массив id новых объектов
  tx(pageId, ids, fn, { merge = false } = {}) {
    const page = this.pages.get(pageId); if (!page) return;
    const before = { order: page.objects.map((o) => o.id), objs: this.snapObjs(page, ids) };
    const added = fn() || [];
    const all = new Set([...ids, ...added]);
    for (const id of added) if (!before.objs.has(id)) before.objs.set(id, null);
    const after = { order: page.objects.map((o) => o.id), objs: this.snapObjs(page, all) };
    this.hist.undo.push({ pageId, before, after });
    if (this.hist.undo.length > 200) this.hist.undo.shift();
    this.hist.redo.length = 0;
    this.afterChange(page, all);
    this.refreshHistoryUI && this.refreshHistoryUI();
  }

  afterChange(page, ids, { skipView = false } = {}) {
    const v = this.views.get(page.id);
    if (v && !skipView) {
      let reorder = false;
      for (const id of ids) {
        const o = page.objects.find((x) => x.id === id);
        if (o) { invalidate(o); if (!v.els.has(id)) reorder = true; v.update(o); } else v.remove(id);
      }
      v.updateConnectorsFor(new Set(ids));
      if (reorder) v.rebuildOrder();
      requestAnimationFrame(() => { if (v.measureAll()) { M.savePage(page); this.renderSelection && this.renderSelection(); } });
    }
    M.savePage(page);
    if (this.sel.size) { for (const id of [...this.sel]) if (!page.objects.find((x) => x.id === id) && this.selPage === page.id) this.sel.delete(id); this.renderSelection && this.renderSelection(); }
    this.onContentChanged && this.onContentChanged(page);
  }

  applyState(pageId, state) {
    const page = this.pages.get(pageId); if (!page) return;
    const map = new Map(page.objects.map((o) => [o.id, o]));
    for (const [id, o] of state.objs) { if (o === null) map.delete(id); else map.set(id, clone(o)); }
    page.objects = state.order.map((id) => map.get(id)).filter(Boolean);
    const v = this.views.get(pageId);
    if (v) { v.build(); }
    M.savePage(page);
    this.clearSel(true);
    this.refreshHistoryUI && this.refreshHistoryUI();
  }
  async undo() {
    const e = this.hist.undo.pop(); if (!e) return;
    await this.ensureVisiblePage(e.pageId);
    this.applyState(e.pageId, e.before); this.hist.redo.push(e);
    this.refreshHistoryUI && this.refreshHistoryUI();
  }
  async redo() {
    const e = this.hist.redo.pop(); if (!e) return;
    await this.ensureVisiblePage(e.pageId);
    this.applyState(e.pageId, e.after); this.hist.undo.push(e);
    this.refreshHistoryUI && this.refreshHistoryUI();
  }
  async ensureVisiblePage(pageId) {
    if (this.views.has(pageId)) return;
    const idx = this.nb.pageOrder.indexOf(pageId);
    if (idx >= 0) await this.goTo(idx, { fit: false });
    if (!this.pages.has(pageId)) this.pages.set(pageId, await M.getPage(pageId));
  }

  // ---------- Операции с объектами ----------
  addObjs(pageId, objs, { select = true } = {}) {
    const page = this.pages.get(pageId);
    this.tx(pageId, [], () => {
      objs.forEach((o) => { if (o.type === 'sheet') page.objects.unshift(o); else page.objects.push(o); });
      return objs.map((o) => o.id);
    });
    if (select) this.select(objs.map((o) => o.id), pageId);
    return objs;
  }
  deleteObjs(pageId, ids) {
    const page = this.pages.get(pageId);
    const set = new Set(ids);
    this.tx(pageId, ids, () => { page.objects = page.objects.filter((o) => !set.has(o.id)); });
    // отвязать связи
    this.clearSel(true);
  }
  patchObjs(pageId, ids, patch, { silent = false } = {}) {
    const page = this.pages.get(pageId);
    const apply = () => { ids.forEach((id) => { const o = page.objects.find((x) => x.id === id); if (o) Object.assign(o, typeof patch === 'function' ? patch(o) : patch); }); };
    if (silent) { apply(); this.afterChange(page, new Set(ids)); } else this.tx(pageId, ids, apply);
  }
  reorder(pageId, ids, where) { // front/back/forward/backward
    const page = this.pages.get(pageId); const set = new Set(ids);
    this.tx(pageId, [], () => {
      const objs = page.objects; const mv = objs.filter((o) => set.has(o.id)); const rest = objs.filter((o) => !set.has(o.id));
      if (where === 'front') page.objects = [...rest, ...mv];
      else if (where === 'back') { const sheets = rest.filter((o) => o.type === 'sheet'); page.objects = [...sheets, ...mv, ...rest.filter((o) => o.type !== 'sheet')]; }
      else if (where === 'forward') { const idx = Math.max(...mv.map((o) => objs.indexOf(o))); const at = Math.min(rest.length, objs.slice(0, idx + 1).filter((o) => !set.has(o.id)).length + 1); rest.splice(at, 0, ...mv); page.objects = rest; }
      else { const idx = Math.min(...mv.map((o) => objs.indexOf(o))); const at = Math.max(0, objs.slice(0, idx).filter((o) => !set.has(o.id)).length - 1); rest.splice(at, 0, ...mv); page.objects = rest; }
      return [];
    });
    const v = this.views.get(pageId); v && v.rebuildOrder();
  }

  // ---------- Сохранение вида ----------
  saveViewSoon() {
    if (!this.isInf) return;
    clearTimeout(this._vtT);
    this._vtT = setTimeout(() => this.flushView(), 700);
  }
  flushView() {
    clearTimeout(this._vtT);
    if (!this.isInf) return;
    const p = this.curPage(); if (!p) return;
    p.view = { x: this.vt.x, y: this.vt.y, s: this.vt.s, r: this.vt.r || 0, fs: this.fitScale };
    M.savePage(p);
  }

  // ---------- Страницы блокнота ----------
  async addPage(after = null) {
    const idx = after === null ? this.cur + 1 : after + 1;
    const p = await M.addPage(this.nb, idx);
    this.pages.set(p.id, p);
    await this.goTo(idx);
    return p;
  }
  async removePage(index) {
    const id = this.nb.pageOrder[index];
    const r = await M.trashPage(this.nb, id);
    this.pages.delete(id);
    const v = this.views.get(id); if (v) { v.destroy(); this.views.delete(id); }
    await this.goTo(Math.min(this.cur, this.nb.pageOrder.length - 1));
    return r;
  }
  async duplicatePageAt(index) {
    const p = await M.duplicatePage(this.nb, this.nb.pageOrder[index]);
    this.pages.set(p.id, p); await this.goTo(index + 1);
  }
  async reloadAfterReorder() { this.computeLayout(); await this.goTo(this.cur, { fit: false }); }
}
