// Ввод: перо, палец, мышь, жесты, ластик, создание объектов
import { Editor } from './editor.js';
import { StrokeBuilder, recognizeShape, eraseStroke } from './ink.js';
import { INK, newObj, strokeEl, updateStrokeEl, objBBox, hitObj, rotPt } from './objects.js';
import { frameSVG } from './decor.js';
import { clamp, dist, uid, h } from './util.js';
import * as M from './model.js';
import { ruleGrid } from './paper.js';

const P = Editor.prototype;
const DRAW_TOOLS = new Set(['pen', 'pencil', 'gel', 'fountain', 'marker', 'brush', 'eraser']);

export const TOOL_DEFAULTS = {
  pen: { color: '#2f2a3d', size: 3 }, pencil: { color: '#4a4458', size: 3 }, gel: { color: '#6a4fb3', size: 2.2 },
  fountain: { color: '#1f2a5a', size: 5 }, marker: { color: '#ffd84d', size: 22 }, brush: { color: '#d9608a', size: 14 },
  eraser: { size: 22, mode: 'part' },
  text: { color: '#2f2a3d', size: 22, font: null },
  shape: { kind: 'rect', stroke: '#4a4458', sw: 3, fill: 'none', fillOp: 1, dash: null },
  frame: { style: 'round' }, banner: { style: 'ribbon' },
  connector: { mode: 'straight', stroke: '#4a4458', sw: 3, head: 'filled', tail: 'none', dash: null },
  table: { rows: 4, cols: 3 },
};
P.toolOpts = function (t) {
  const s = M.settings.tools; if (!s[t]) s[t] = {};
  return { ...(TOOL_DEFAULTS[t] || {}), ...s[t] };
};
P.setToolOpt = function (t, patch) {
  const s = M.settings.tools; s[t] = { ...(s[t] || {}), ...patch }; M.saveSettings();
};

P.setTool = function (t) {
  if ((this.tool === 'text' || this.tool === 'doc') && t !== this.tool) this.stopEdit && this.stopEdit();
  this.tool = t;
  if (t !== 'select') { /* оставляем выделение, чтобы свойства можно было менять */ }
  if (DRAW_TOOLS.has(t) || t === 'shape' || t === 'connector' || t === 'text' || t === 'frame' || t === 'banner' || t === 'table') this.clearSel(true);
  this.stage.dataset.tool = t;
  this.hideEraserCursor();
  this.refreshUI && this.refreshUI();
  M.settings.activeTool = t; M.saveSettings();
};

P.bindInput = function () {
  const st = this.stage;
  this.pointers = new Map(); this.lastPen = 0; this.op = null; this.gesture = null; this.ignored = new Set(); this.space = false;
  document.execCommand && document.execCommand('defaultParagraphSeparator', false, 'p');
  this.on(st, 'pointerdown', (e) => this.onDown(e));
  this.on(st, 'pointermove', (e) => this.onMove(e));
  this.on(st, 'pointerup', (e) => this.onUp(e));
  this.on(st, 'pointercancel', (e) => this.onUp(e, true));
  this.on(st, 'pointerleave', (e) => { if (e.pointerType !== 'touch') this.hideEraserCursor(); });
  this.on(st, 'wheel', (e) => this.onWheel(e), { passive: false });
  this.on(st, 'contextmenu', (e) => { if (!e.target.closest('.tx-in[data-editing="1"]')) e.preventDefault(); });
  this.on(st, 'dblclick', (e) => this.onDblClick(e));
  this.on(window, 'keydown', (e) => this.onKey(e));
  this.on(window, 'keyup', (e) => { if (e.code === 'Space') this.space = false; });
  this.on(st, 'dragstart', (e) => e.preventDefault());
};

P.isDrawTool = function (t = this.tool) { return !!INK[t] || t === 'eraser'; };

function pointerInfo(e) { return { x: e.clientX, y: e.clientY, type: e.pointerType, t: performance.now(), sx: e.clientX, sy: e.clientY, id: e.pointerId }; }

// попадание в квадратик чек-листа (он слева от текста пункта)
export function chkHit(e) {
  const li = e.target && e.target.closest && e.target.closest('ul[data-mk=chk] > li'); if (!li) return null;
  const r = li.getBoundingClientRect(); return e.clientX < r.left + 2 ? li : null;
}
P.onDown = function (e) {
  if (e.target.closest('.tx-in[data-editing="1"]')) return;
  if (!this.readMode && e.pointerType !== 'pen' || ['select', 'text', 'hand'].includes(this.tool)) {
    const li = chkHit(e); if (li && !this.readMode) { e.preventDefault(); this.toggleCheck(li); return; }
  }
  const pbox = e.target.closest && e.target.closest('.o-checklist .plc-box');
  if (pbox && (e.pointerType !== 'pen' || ['select', 'text', 'hand', 'doc'].includes(this.tool) || this.readMode)) { e.preventDefault(); e.stopPropagation(); this.togglePlannerItem(pbox); return; }
  if (e.target.closest('.tbctl')) return;
  const info = pointerInfo(e); this.pointers.set(e.pointerId, info);
  if (e.pointerType === 'pen') this.lastPen = performance.now();
  try { this.stage.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
  const touches = [...this.pointers.values()].filter((p) => p.type === 'touch');
  if (touches.length >= 2) { this.cancelOp(); this.beginGesture(); e.preventDefault(); return; }
  if (this.gesture) { this.ignored.add(e.pointerId); return; }
  if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) { if (e.button === 2) this.beginPan(e); return; }
  e.preventDefault();
  // закрыть открытые всплывающие окна
  this.closePopovers && this.closePopovers();
  const mode = this.decideMode(e);
  if (mode === 'ignore') { this.ignored.add(e.pointerId); return; }
  if (mode === 'pan') return this.beginPan(e);
  this.beginTool(e);
};

P.decideMode = function (e) {
  if (this.readMode) return 'pan';
  if (e.button === 1 || this.space) return 'pan';
  if (this.tool === 'hand') return 'pan';
  if (e.pointerType === 'touch') {
    const palm = M.settings.palmReject;
    if (palm && performance.now() - this.lastPen < 1600) return 'ignore';
    if (palm && (e.width > 42 || e.height > 42)) return 'ignore';
    if (!M.settings.fingerDraw && this.isDrawTool()) return 'pan';
  }
  return 'tool';
};

P.beginTool = function (e) {
  const [wx, wy] = this.toWorld(e.clientX, e.clientY);
  const t = this.tool;
  if (t === 'select') return this.beginSelectOp(e, wx, wy);
  if (t === 'eraser') return this.beginErase(e, wx, wy);
  if (INK[t]) return this.beginStroke(e, wx, wy);
  if (t === 'text') return this.beginTextTap(e, wx, wy);
  if (t === 'doc') { this.beginTextTap(e, wx, wy); if (this.op) this.op.doc = true; return; }
  if (t === 'shape' || t === 'frame' || t === 'banner' || t === 'table') return this.beginDragCreate(e, wx, wy);
  if (t === 'connector') return this.beginConnector(e, wx, wy);
};

P.cancelOp = function () {
  const op = this.op; if (!op) return;
  if (op.kind === 'stroke') { op.pathEl && op.pathEl.remove(); clearTimeout(op.holdT); }
  if (op.kind === 'erase') this.finishErase(op, true);
  if (op.kind === 'move' || op.kind === 'resize' || op.kind === 'rotate') this.cancelTransform && this.cancelTransform(op);
  if (op.preview) op.preview.remove();
  if (op.kind === 'lasso' || op.kind === 'marquee') op.preview && op.preview.remove();
  this.op = null;
};

P.onMove = function (e) {
  const info = this.pointers.get(e.pointerId);
  if (e.pointerType === 'pen') this.lastPen = performance.now();
  if (!info) { // наведение мыши/пера
    if (this.tool === 'eraser' && e.pointerType !== 'touch') this.showEraserCursor(e);
    return;
  }
  info.x = e.clientX; info.y = e.clientY;
  if (this.ignored.has(e.pointerId)) return;
  if (this.gesture) { this.moveGesture(); return; }
  const op = this.op; if (!op || op.pointerId !== e.pointerId) { if (this.tool === 'eraser' && e.pointerType !== 'touch') this.showEraserCursor(e); return; }
  const evs = (e.getCoalescedEvents && e.pointerType !== 'mouse') ? e.getCoalescedEvents() : [e];
  switch (op.kind) {
    case 'pan': return this.movePan(e);
    case 'stroke': return this.moveStroke(e, evs);
    case 'erase': this.showEraserCursor(e); return this.moveErase(e, evs);
    case 'move': case 'resize': case 'rotate': return this.moveTransform(e);
    case 'marquee': case 'lasso': return this.moveSelRegion(e);
    case 'create': return this.moveCreate(e);
    case 'connector': return this.moveConnector(e);
    case 'tap': { if (dist([e.clientX, e.clientY], [op.sx, op.sy]) > 8) op.moved = true; return; }
  }
};

P.onUp = function (e, cancelled = false) {
  const info = this.pointers.get(e.pointerId);
  this.pointers.delete(e.pointerId);
  try { this.stage.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
  if (this.ignored.has(e.pointerId)) { this.ignored.delete(e.pointerId); return; }
  if (this.gesture) {
    const touches = [...this.pointers.values()].filter((p) => p.type === 'touch');
    if (touches.length < 2) { this.endGesture(); [...this.pointers.keys()].forEach((id) => this.ignored.add(id)); }
    return;
  }
  const op = this.op; if (!op || op.pointerId !== e.pointerId) return;
  this.op = null;
  switch (op.kind) {
    case 'pan': return this.endPan(op, e, cancelled);
    case 'stroke': return this.endStroke(op, e, cancelled);
    case 'erase': this.hideEraserCursorTouch(e); return this.finishErase(op, cancelled);
    case 'move': case 'resize': case 'rotate': return this.endTransform(op, e, cancelled);
    case 'marquee': case 'lasso': return this.endSelRegion(op, e, cancelled);
    case 'create': return this.endCreate(op, e, cancelled);
    case 'connector': return this.endConnector(op, e, cancelled);
    case 'tap': return this.endTap(op, e, cancelled);
  }
};

// ---------- Перемещение холста ----------
P.bookFlipEligible = function () { return this.nb.kind === 'pages' && this.nb.view === 'book' && this.atFit && !(this.vt.r || 0); };

P.beginPan = function (e) {
  this.op = { kind: 'pan', pointerId: e.pointerId, sx: e.clientX, sy: e.clientY, vt0: { ...this.vt }, flip: this.bookFlipEligible(), moved: false, target: e.target };
  this.stage.classList.add('panning');
};
P.movePan = function (e) {
  const op = this.op; const dx = e.clientX - op.sx, dy = e.clientY - op.sy;
  if (Math.hypot(dx, dy) > 5) op.moved = true;
  if (op.flip) this.setVT(op.vt0.x + dx, op.vt0.y, op.vt0.s);
  else this.setVT(op.vt0.x + dx, op.vt0.y + dy, op.vt0.s);
  if (!op.flip) this.clampVT();
};
P.endPan = function (op, e) {
  this.stage.classList.remove('panning');
  const dx = e.clientX - op.sx, dy = e.clientY - op.sy;
  if (!op.moved && this.readMode) this.handleReadTap(op.target, e);
  if (op.flip && op.moved) {
    const W = this.rect.width;
    if (Math.abs(dx) > Math.min(90, W * 0.14) && Math.abs(dx) > Math.abs(dy) * 1.1) { this.fit(false); dx < 0 ? this.next() : this.prev(); return; }
    this.animateTo(op.vt0);
  }
};
P.animateTo = function (to, ms = 180) {
  const from = { ...this.vt }, t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3);
    this.setVT(from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e, from.s + (to.s - from.s) * e, { r: (from.r || 0) + ((to.r || 0) - (from.r || 0)) * e });
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
};
P.clampVT = function () {
  if (this.isInf || (this.vt.r || 0)) return;
  const r = this.rect, s = this.vt.s; const b = this.bounds();
  const marginX = Math.min(120, r.width * 0.3), marginY = Math.min(120, r.height * 0.3);
  const minX = marginX - (b.x + b.w) * s, maxX = r.width - marginX - b.x * s;
  const minY = marginY - (b.y + b.h) * s, maxY = r.height - marginY - b.y * s;
  this.vt.x = minX > maxX ? (minX + maxX) / 2 : clamp(this.vt.x, minX, maxX);
  this.vt.y = minY > maxY ? (minY + maxY) / 2 : clamp(this.vt.y, minY, maxY);
  this.applyVT();
};

P.onWheel = function (e) {
  if (e.target.closest('.tx-in[data-editing="1"]') && !e.ctrlKey) return;
  e.preventDefault();
  if (e.ctrlKey || e.metaKey) {
    // плавный масштаб: один щелчок колеса ≈ 10%, изменение растягивается на несколько кадров
    let dy = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
    dy = Math.max(-120, Math.min(120, dy));
    const z = this._wz || (this._wz = { k: 1, x: 0, y: 0, raf: 0 });
    z.k *= Math.exp(-dy * 0.0009); z.x = e.clientX; z.y = e.clientY;
    if (!z.raf) {
      const tick = () => {
        const step = Math.abs(Math.log(z.k)) < 0.002 ? z.k : Math.exp(Math.log(z.k) * 0.35);
        z.k /= step; this.zoomAt(z.x, z.y, step);
        z.raf = Math.abs(Math.log(z.k)) > 0.0005 ? requestAnimationFrame(tick) : 0;
        if (!z.raf) z.k = 1;
      };
      z.raf = requestAnimationFrame(tick);
    }
    return;
  }
  if (e.altKey) { this.rotateAt(e.clientX, e.clientY, -e.deltaY * 0.15); return; }
  const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX, dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY;
  if (this.bookFlipEligible() && Math.abs(dx) > Math.abs(dy) * 1.5 && Math.abs(dx) > 40) {
    const now = performance.now(); if (now - (this._lastFlip || 0) > 450) { this._lastFlip = now; dx > 0 ? this.next() : this.prev(); }
    return;
  }
  this.setVT(this.vt.x - dx, this.vt.y - dy, this.vt.s);
  this.clampVT();
};

// ---------- Жесты двумя пальцами ----------
P.beginGesture = function () {
  const pts = [...this.pointers.values()].filter((p) => p.type === 'touch').slice(0, 2);
  const c = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
  this.gesture = { ids: pts.map((p) => p.id), c0: c, d0: Math.max(10, dist([pts[0].x, pts[0].y], [pts[1].x, pts[1].y])), a0: Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x), rot: false, vt0: { ...this.vt }, flip: this.bookFlipEligible(), swiped: false, zoomed: false };
  this.stage.classList.add('panning');
};
P.moveGesture = function () {
  const g = this.gesture; const ps = g.ids.map((id) => this.pointers.get(id)).filter(Boolean);
  if (ps.length < 2) return;
  const c = { x: (ps[0].x + ps[1].x) / 2, y: (ps[0].y + ps[1].y) / 2 };
  const d = Math.max(10, dist([ps[0].x, ps[0].y], [ps[1].x, ps[1].y]));
  const k = d / g.d0;
  const r = this.rect;
  const daRaw = (((Math.atan2(ps[1].y - ps[0].y, ps[1].x - ps[0].x) - g.a0) * 180) / Math.PI + 540) % 360 - 180;
  if (g.flip && !g.zoomed && Math.abs(k - 1) < 0.08 && Math.abs(daRaw) < 9) {
    g.swiped = true; this.setVT(g.vt0.x + (c.x - g.c0.x), g.vt0.y, g.vt0.s); return;
  }
  g.zoomed = true; g.swiped = false;
  const s2 = clamp(g.vt0.s * k, this.minScale(), 24);
  // поворот двумя пальцами (включается после небольшого «проворота», чтобы не мешал масштабированию)
  let da = ((Math.atan2(ps[1].y - ps[0].y, ps[1].x - ps[0].x) - g.a0) * 180) / Math.PI; da = ((da + 540) % 360) - 180;
  if (!g.rot && Math.abs(da) > 9) g.rot = true;
  let r2 = g.vt0.r || 0; if (g.rot) { r2 += da; }
  if (g.rot && Math.abs(Math.abs(((r2 + 180) % 360 + 360) % 360 - 180) % 90) < 4) { r2 = Math.round(r2 / 90) * 90; }
  r2 = ((r2 + 180) % 360 + 360) % 360 - 180;
  const a0 = ((g.vt0.r || 0) * Math.PI) / 180, c0 = Math.cos(a0), sn0 = Math.sin(a0);
  const px0 = g.c0.x - r.left - g.vt0.x, py0 = g.c0.y - r.top - g.vt0.y;
  const wx = (c0 * px0 + sn0 * py0) / g.vt0.s, wy = (-sn0 * px0 + c0 * py0) / g.vt0.s;
  this.pinVT(wx, wy, c.x - r.left, c.y - r.top, s2, r2);
};
P.endGesture = function () {
  const g = this.gesture; this.gesture = null; this.stage.classList.remove('panning');
  if (!g) return;
  const ps = g.ids.map((id) => this.pointers.get(id)).filter(Boolean);
  if (g.flip && g.swiped) {
    // последнее положение — по vt
    const dx = this.vt.x - g.vt0.x;
    if (Math.abs(dx) > Math.min(90, this.rect.width * 0.14)) { this.fit(false); dx < 0 ? this.next() : this.prev(); }
    else this.animateTo(g.vt0);
    return;
  }
  if (this.nb.kind === 'pages') this.clampVT();
};

// ---------- Штрих ----------
P.beginStroke = function (e, wx, wy) {
  const pg = this.pageAtWorld(wx, wy); if (!pg || !pg.view) return;
  this.active = pg.e.id; this.clearSel(true);
  const o = this.toolOpts(this.tool);
  const sb = new StrokeBuilder(this.tool, o.color, o.size, this.drawLayer, { smooth: M.settings.smooth, level: M.settings.smoothLevel, scale: this.vt.s, op: o.op });
  const pathEl = strokeEl(sb.o); pg.view.live.append(pathEl);
  this.op = { kind: 'stroke', pointerId: e.pointerId, sb, pg, pathEl, ox: pg.e.x, oy: pg.e.y, snapped: null, holdT: null, lastX: e.clientX, lastY: e.clientY, raf: 0 };
  sb.add(wx - pg.e.x, wy - pg.e.y, e.timeStamp, true);
  updateStrokeEl(pathEl, sb.o);
  this.armHold();
};
P.armHold = function () {
  const op = this.op; if (!op || !M.settings.straighten) return;
  clearTimeout(op.holdT);
  op.holdT = setTimeout(() => this.tryHold(), 620);
};
P.tryHold = function () {
  const op = this.op; if (!op || op.kind !== 'stroke' || op.snapped) return;
  if (op.sb.o.pts.length < 12) return;
  const r = recognizeShape(op.sb.o.pts);
  if (!r) return;
  op.snapped = r;
  const tmp = { ...op.sb.o, pts: r.pts.slice() }; delete tmp.ws; delete tmp._bb;
  op.snapTmp = tmp; updateStrokeEl(op.pathEl, tmp);
  op.pathEl.classList.add('snapped');
  try { navigator.vibrate && navigator.vibrate(12); } catch (_) { /* ignore */ }
};
P.moveStroke = function (e, evs) {
  const op = this.op;
  const snapMove = op.snapped && op.snapped.kind === 'line';
  if (op.snapped && !snapMove) return;
  for (const ev of evs) {
    const [wx, wy] = this.toWorld(ev.clientX, ev.clientY);
    const lx = wx - op.ox, ly = wy - op.oy;
    if (snapMove) {
      const a = op.snapped.pts; let bx = lx, by = ly;
      const ang = Math.atan2(by - a[1], bx - a[0]), len = Math.hypot(bx - a[0], by - a[1]);
      const deg = (ang * 180) / Math.PI, sn = Math.round(deg / 45) * 45;
      if (Math.abs(deg - sn) < 4) { bx = a[0] + Math.cos((sn * Math.PI) / 180) * len; by = a[1] + Math.sin((sn * Math.PI) / 180) * len; }
      op.snapped.pts = [a[0], a[1], bx, by]; op.snapTmp.pts = op.snapped.pts.slice();
    } else op.sb.add(lx, ly, ev.timeStamp);
  }
  if (dist([e.clientX, e.clientY], [op.lastX, op.lastY]) > 2.5) { op.lastX = e.clientX; op.lastY = e.clientY; if (!snapMove) this.armHold(); }
  if (!op.raf) op.raf = requestAnimationFrame(() => { op.raf = 0; updateStrokeEl(op.pathEl, op.snapped ? op.snapTmp : op.sb.o); });
};
P.endStroke = function (op, e, cancelled) {
  clearTimeout(op.holdT); cancelAnimationFrame(op.raf);
  op.pathEl.remove();
  if (cancelled) return;
  let o;
  if (op.snapped) { o = op.sb.o; o.pts = op.snapped.pts.slice(); delete o.ws; }
  else {
    const [wx, wy] = this.toWorld(e.clientX, e.clientY);
    o = op.sb.finish(wx - op.ox, wy - op.oy);
  }
  this.addObjs(op.pg.e.id, [o], { select: false });
  if (this.anchorStrokes) { this.anchorStrokes(op.pg.e.id, [o.id]); }
};

// ---------- Ластик ----------
P.eraserR = function () { return this.toolOpts('eraser').size / 2; };
P.showEraserCursor = function (e) {
  if (this.tool !== 'eraser') return;
  if (!this.eraserEl) { this.eraserEl = h('div', { class: 'eraser-cursor' }); this.overlay.append(this.eraserEl); }
  const d = this.eraserR() * 2 * this.vt.s;
  const r = this.rect;
  Object.assign(this.eraserEl.style, { display: 'block', width: d + 'px', height: d + 'px', left: e.clientX - r.left + 'px', top: e.clientY - r.top + 'px' });
};
P.hideEraserCursor = function () { if (this.eraserEl) this.eraserEl.style.display = 'none'; };
P.hideEraserCursorTouch = function (e) { if (e.pointerType === 'touch') this.hideEraserCursor(); };

P.beginErase = function (e, wx, wy) {
  const pg = this.pageAtWorld(wx, wy); if (!pg || !pg.view) return;
  const page = this.pages.get(pg.e.id); this.active = pg.e.id; this.clearSel(true);
  this.op = { kind: 'erase', pointerId: e.pointerId, pg, page, order0: page.objects.map((o) => o.id), before: new Map(), added: new Set(), removed: new Set(), mode: this.toolOpts('eraser').mode };
  this.showEraserCursor(e);
  this.eraseAt(this.op, wx - pg.e.x, wy - pg.e.y);
};
P.moveErase = function (e, evs) {
  const op = this.op;
  for (const ev of evs) { const [wx, wy] = this.toWorld(ev.clientX, ev.clientY); this.eraseAt(op, wx - op.pg.e.x, wy - op.pg.e.y); }
};
P.eraseAt = function (op, lx, ly) {
  const r = this.eraserR(); const page = op.page; const v = op.pg.view;
  let i = 0; let changed = false;
  while (i < page.objects.length) {
    const o = page.objects[i];
    if (o.type !== 'stroke') { i++; continue; }
    const res = eraseStroke(o, lx, ly, r, op.mode);
    if (res === null) { i++; continue; }
    changed = true;
    if (!op.added.has(o.id) && !op.before.has(o.id)) op.before.set(o.id, JSON.parse(JSON.stringify(o)));
    if (op.added.has(o.id)) op.added.delete(o.id); else op.removed.add(o.id);
    v.remove(o.id);
    page.objects.splice(i, 1, ...res);
    res.forEach((n) => { op.added.add(n.id); v.add(n); });
    i += res.length;
  }
  return changed;
};
P.finishErase = function (op, cancelled) {
  const page = op.page; if (!op.removed.size && !op.added.size) return;
  const before = { order: op.order0, objs: new Map(op.before) };
  op.added.forEach((id) => before.objs.set(id, null));
  const after = { order: page.objects.map((o) => o.id), objs: new Map() };
  op.removed.forEach((id) => after.objs.set(id, null));
  op.added.forEach((id) => { const o = page.objects.find((x) => x.id === id); after.objs.set(id, o ? JSON.parse(JSON.stringify(o)) : null); });
  this.hist.undo.push({ pageId: page.id, before, after }); this.hist.redo.length = 0;
  M.savePage(page); this.refreshHistoryUI && this.refreshHistoryUI();
};

// ---------- Текст: тап создаёт блок ----------
P.beginTextTap = function (e, wx, wy) {
  const pg = this.pageAtWorld(wx, wy); if (!pg || !pg.view) return;
  this.active = pg.e.id;
  this.op = { kind: 'tap', pointerId: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false, wx, wy, pg };
};
P.endTap = function (op, e, cancelled) {
  if (cancelled || op.moved) return;
  const page = this.pages.get(op.pg.e.id);
  if (op.doc) { this.flowTap(page.id, e, op.wx - op.pg.e.x, op.wy - op.pg.e.y); return; }
  const hit = this.hitTest(op.wx, op.wy, { onlyText: true });
  if (hit) { this.select([hit.obj.id], hit.pageId); this.setTool('select'); this.startEdit(hit.obj, hit.pageId, { x: e.clientX, y: e.clientY }); return; }
  const to = this.toolOpts('text');
  const o = newObj('text', { x: op.wx - op.pg.e.x - 6, y: op.wy - op.pg.e.y - to.size * 0.75, w: Math.min(360, Math.max(160, (op.pg.e.w || 600) - (op.wx - op.pg.e.x) - 12)), size: to.size, color: to.color, font: to.font || undefined, snap: !!ruleGrid(this.nb.bg) && M.settings.snapText !== false });
  if (to.font) o.font = to.font;
  if (to.lively) o.lively = true;
  if (op.pg.e.w && o.x + o.w > op.pg.e.w - 8) o.x = Math.max(8, op.pg.e.w - o.w - 8);
  this.addObjs(page.id, [o]);
  this.setTool('select');
  requestAnimationFrame(() => { this.snapText(page.id, [o.id]); this.startEdit(o, page.id, null); });
};

// ---------- Создание фигур, рамок, баннеров, таблиц перетаскиванием ----------
P.beginDragCreate = function (e, wx, wy) {
  const pg = this.pageAtWorld(wx, wy); if (!pg || !pg.view) return;
  this.active = pg.e.id;
  const prev = h('div', { class: 'create-preview' }); pg.view.selLayer.append(prev);
  this.op = { kind: 'create', pointerId: e.pointerId, pg, sx: wx - pg.e.x, sy: wy - pg.e.y, cx: wx - pg.e.x, cy: wy - pg.e.y, preview: prev, type: this.tool };
  this.moveCreate(e);
};
P.moveCreate = function (e) {
  const op = this.op; const [wx, wy] = this.toWorld(e.clientX, e.clientY);
  op.cx = wx - op.pg.e.x; op.cy = wy - op.pg.e.y;
  let x = Math.min(op.sx, op.cx), y = Math.min(op.sy, op.cy), w = Math.abs(op.cx - op.sx), hh = Math.abs(op.cy - op.sy);
  if (e.shiftKey && (op.type === 'shape')) { const m = Math.max(w, hh); w = hh = m; }
  Object.assign(op.preview.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: hh + 'px' });
};
P.endCreate = function (op, e, cancelled) {
  op.preview.remove(); if (cancelled) return;
  let x = Math.min(op.sx, op.cx), y = Math.min(op.sy, op.cy), w = Math.abs(op.cx - op.sx), hh = Math.abs(op.cy - op.sy);
  const tiny = w < 14 && hh < 14;
  const t = op.type; const to = this.toolOpts(t);
  const defaults = { shape: [170, 130], frame: [320, 170], banner: [360, 66], table: [360, 38 * (to.rows || 4)] }[t];
  if (tiny) { w = defaults[0]; hh = defaults[1]; x = op.sx - w / 2; y = op.sy - hh / 2; }
  if (w < 24) w = 24; if (hh < 24) hh = 24;
  let o;
  if (t === 'shape') o = newObj('shape', { kind: to.kind, x, y, w, h: hh, stroke: to.stroke, sw: to.sw, fill: to.fill, fillOp: to.fillOp, dash: to.dash, hatch: to.hatch });
  else if (t === 'frame') o = newObj('frame', { style: to.style, x, y, w, h: hh });
  else if (t === 'banner') o = newObj('banner', { style: to.style, x, y, w, h: Math.max(hh, 44) });
  else {
    const rows = to.rows || 4, cols = to.cols || 3;
    const colW = Array(cols).fill(Math.max(40, Math.round(w / cols))), rowH = Array(rows).fill(Math.max(30, Math.round((tiny ? 38 * rows : hh) / rows)));
    o = newObj('table', { x, y, rows, cols, colW, rowH, cells: Array.from({ length: rows }, () => Array.from({ length: cols }, () => ({ html: '' }))) });
  }
  const pageId = op.pg.e.id;
  this.addObjs(pageId, [o]);
  this.setTool('select');
  this.select([o.id], pageId);
  if (t === 'frame' || t === 'banner' || t === 'table') requestAnimationFrame(() => this.startEdit(o, pageId, null));
};

// ---------- Стрелки-связи ----------
P.hitConnectable = function (wx, wy, skipId) {
  const hit = this.hitTest(wx, wy, { noStrokes: true, noConnectors: true, skip: skipId });
  return hit ? hit.obj : null;
};
P.beginConnector = function (e, wx, wy) {
  const pg = this.pageAtWorld(wx, wy); if (!pg || !pg.view) return;
  this.active = pg.e.id;
  const to = this.toolOpts('connector');
  const lx = wx - pg.e.x, ly = wy - pg.e.y;
  const src = this.hitConnectable(lx, ly);
  const o = newObj('connector', { a: src ? { id: src.id, side: 'auto', x: lx, y: ly } : { x: lx, y: ly }, b: { x: lx, y: ly }, mode: to.mode, stroke: to.stroke, sw: to.sw, head: to.head, tail: to.tail, dash: to.dash });
  const el = this.makeTempEl(pg.view, o);
  this.op = { kind: 'connector', pointerId: e.pointerId, pg, o, el, sx: e.clientX, sy: e.clientY, target: null };
};
P.makeTempEl = function (view, o) {
  const el = view.add(o); el.classList.add('temp'); return el;
};
P.moveConnector = function (e) {
  const op = this.op; const [wx, wy] = this.toWorld(e.clientX, e.clientY);
  const lx = wx - op.pg.e.x, ly = wy - op.pg.e.y;
  const tgt = this.hitConnectable(lx, ly, op.o.a.id);
  this.setSnapTarget(op.pg.view, tgt);
  op.target = tgt;
  op.o.b = tgt ? { id: tgt.id, side: 'auto', x: lx, y: ly } : { x: lx, y: ly };
  op.pg.view.update(op.o);
};
P.setSnapTarget = function (view, obj) {
  view.el.querySelectorAll('.snap-target').forEach((n) => n.classList.remove('snap-target'));
  if (obj) { const el = view.els.get(obj.id); el && el.classList.add('snap-target'); }
};
P.endConnector = function (op, e, cancelled) {
  this.setSnapTarget(op.pg.view, null);
  op.pg.view.remove(op.o.id);
  if (cancelled || dist([e.clientX, e.clientY], [op.sx, op.sy]) < 14) return;
  const g = op.o;
  this.addObjs(op.pg.e.id, [g]);
  this.setTool('select'); this.select([g.id], op.pg.e.id);
};

// ---------- Двойной щелчок / чтение ----------
P.onDblClick = function (e) {
  if (this.readMode) return;
  const [wx, wy] = this.toWorld(e.clientX, e.clientY);
  const hit = this.hitTest(wx, wy, { onlyText: true, flow: true });
  if (hit) { if (!hit.obj.flow) this.select([hit.obj.id], hit.pageId); this.startEdit(hit.obj, hit.pageId, { x: e.clientX, y: e.clientY }); }
};

P.handleReadTap = function (target, e) {
  const a = target && target.closest && target.closest('a');
  if (a) {
    if (a.dataset.nb) { this.app.openLink({ nb: a.dataset.nb, pg: a.dataset.pg }, this); return; }
    if (a.getAttribute('href')) { window.open(a.getAttribute('href'), '_blank', 'noopener'); return; }
  }
  const oe = target && target.closest && target.closest('.obj');
  if (oe && oe.__o && oe.__o.link) { this.app.openLink(oe.__o.link, this); return; }
  const li = target && target.closest && target.closest('li');
  if (li && li.parentElement && li.parentElement.getAttribute('data-mk') === 'chk') { this.toggleCheck(li); }
};

P.onKey = function (e) {
  const tag = (e.target && e.target.tagName) || '';
  const editing = e.target && (e.target.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(tag));
  if (e.code === 'Space' && !editing && !e.repeat) this.space = true;
  if (e.key === 'Escape') { if (editing) { e.target.blur && e.target.blur(); return; } this.clearSel(); if (this.readMode) this.setReadMode(false); return; }
  if (editing) return;
  if (!this.root.isConnected) return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && (e.key === 'z' || e.key === 'Z' || e.key === 'я')) { e.preventDefault(); e.shiftKey ? this.redo() : this.undo(); return; }
  if (mod && (e.key === 'y' || e.key === 'н')) { e.preventDefault(); this.redo(); return; }
  if (mod && (e.key === 'c' || e.key === 'с')) { e.preventDefault(); this.copySel(); return; }
  if (mod && (e.key === 'x' || e.key === 'ч')) { e.preventDefault(); this.copySel(); this.deleteSel(); return; }
  if (mod && (e.key === 'v' || e.key === 'м')) { return; } // вставка — через событие paste (картинки из буфера, свои объекты, текст)
  if (mod && (e.key === 'd' || e.key === 'в')) { e.preventDefault(); this.duplicateSel(); return; }
  if ((e.key === 'Delete' || e.key === 'Backspace') && this.sel.size) { e.preventDefault(); this.deleteSel(); return; }
  if (e.key === 'ArrowRight' && !this.sel.size && this.nb.view === 'book') { this.next(); return; }
  if (e.key === 'ArrowLeft' && !this.sel.size && this.nb.view === 'book') { this.prev(); return; }
  if (this.sel.size && e.key.startsWith('Arrow')) {
    e.preventDefault();
    const d = e.shiftKey ? 10 : 1; const dx = e.key === 'ArrowRight' ? d : e.key === 'ArrowLeft' ? -d : 0, dy = e.key === 'ArrowDown' ? d : e.key === 'ArrowUp' ? -d : 0;
    this.nudgeSel(dx, dy);
  }
};

// отметка пункта во вставленном живом чек-листе
P.togglePlannerItem = async function (box) {
  const PL = await import('./planner.js');
  const el = box.closest('.obj'); const o = el && el.__o; if (!o) return;
  const r = PL.get(o.listId); const iid = box.parentElement.dataset.iid; const it = r && r.items.find((x) => x.id === iid);
  if (!it) return; it.done = !it.done; PL.save(r);
};
