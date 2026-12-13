// Выделение, перемещение, изменение размера, поворот, копирование
import { Editor } from './editor.js';
import { objBBox, hitObj, rotPt, objSize, invalidate, newObj, connectorGeom, mapConnector, tableWidth, tableHeight } from './objects.js';
import { transformStroke, moveStroke } from './ink.js';
import { clamp, dist, uid, clone, h, pointInPolygon } from './util.js';
import * as M from './model.js';

const P = Editor.prototype;
const TEXTLIKE = new Set(['text', 'frame', 'banner', 'table']);

// ---------- Поиск объекта под точкой ----------
P.hitTest = function (wx, wy, opts = {}) {
  const pg = this.pageAtWorld(wx, wy, 8); if (!pg) return null;
  const page = this.pages.get(pg.e.id); if (!page) return null;
  const lx = wx - pg.e.x, ly = wy - pg.e.y;
  const tol = (this.pointers && [...this.pointers.values()].some((p) => p.type === 'touch') ? 12 : 6) / this.vt.s;
  const ctx = this.objCtx(page);
  const objs = page.objects;
  const ok = (o) => !(opts.skip && o.id === opts.skip) && !(opts.noConnectors && o.type === 'connector') && (!o.flow || opts.flow);
  if (!opts.noStrokes && !opts.onlyText) for (let i = objs.length - 1; i >= 0; i--) { const o = objs[i]; if (o.type === 'stroke' && o.layer !== 0 && hitObj(o, lx, ly, tol, ctx)) return { pageId: page.id, obj: o }; }
  for (let i = objs.length - 1; i >= 0; i--) {
    const o = objs[i];
    if (o.type === 'stroke' || o.type === 'sheet' || !ok(o)) continue;
    if (opts.onlyText && !TEXTLIKE.has(o.type)) continue;
    if (hitObj(o, lx, ly, tol, ctx)) return { pageId: page.id, obj: o };
  }
  if (!opts.noStrokes && !opts.onlyText) for (let i = objs.length - 1; i >= 0; i--) { const o = objs[i]; if (o.type === 'stroke' && o.layer === 0 && hitObj(o, lx, ly, tol, ctx)) return { pageId: page.id, obj: o }; }
  return null;
};

P.selObjs = function () {
  const page = this.pages.get(this.selPage); if (!page) return [];
  return [...this.sel].map((id) => page.objects.find((o) => o.id === id)).filter(Boolean);
};

P.select = function (ids, pageId) {
  this.stopEdit && this.stopEdit();
  this.sel = new Set(ids); this.selPage = pageId; this.active = pageId;
  this.renderSelection();
};
P.clearSel = function (silent = false) {
  if (this.stopEdit && !silent) this.stopEdit();
  this.sel = new Set(); this.selPage = null;
  this.views.forEach((v) => v.selLayer.querySelectorAll('.selbox,.sel-pt,.sel-ol').forEach((n) => n.remove()));
  this.updateCtxBar && this.updateCtxBar();
};

const HANDLES = {
  nw: [0, 0, -1, -1], n: [0.5, 0, 0, -1], ne: [1, 0, 1, -1], e: [1, 0.5, 1, 0], se: [1, 1, 1, 1], s: [0.5, 1, 0, 1], sw: [0, 1, -1, 1], w: [0, 0.5, -1, 0],
};
function handlesFor(o) {
  if (!o) return ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w', 'rot'];
  switch (o.type) {
    case 'text': return ['nw', 'ne', 'sw', 'se', 'w', 'e', 'rot'];
    case 'table': return ['se', 'e', 's'];
    case 'sheet': return [];
    case 'image': case 'sticker': return ['nw', 'ne', 'sw', 'se', 'w', 'e', 'n', 's', 'rot'];
    default: return ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w', 'rot'];
  }
}

P.renderSelection = function () {
  this.views.forEach((v) => v.selLayer.querySelectorAll('.selbox,.sel-pt,.sel-ol').forEach((n) => n.remove()));
  if (!this.sel.size) { this.updateCtxBar && this.updateCtxBar(); return; }
  const view = this.views.get(this.selPage); if (!view) return;
  const page = this.pages.get(this.selPage);
  const objs = this.selObjs();
  if (!objs.length) { this.updateCtxBar && this.updateCtxBar(); return; }
  const ctx = this.objCtx(page);
  const lay = view.selLayer;
  const locked = objs.every((o) => o.lock);
  if (objs.length === 1 && objs[0].type === 'connector') {
    const g = connectorGeom(objs[0], ctx);
    const dot = (k, p, cls = '') => lay.append(h('div', { class: 'sel-pt handle' + cls, dataset: { h: k }, style: { left: p.x + 'px', top: p.y + 'px' } }));
    if (!locked) {
      g.mids.forEach((p, i) => dot('p' + i, p, ' mid'));
      g.nodes.slice(1, -1).forEach((p, i) => dot('m' + i, p, ' node'));
      dot('a', g.A); dot('b', g.B);
    }
    lay.append(h('div', { class: 'sel-ol', style: { left: '0', top: '0' } }));
    this.updateCtxBar && this.updateCtxBar();
    return;
  }
  let box, rot = 0, hs;
  if (objs.length === 1 && objs[0].type !== 'stroke') {
    const o = objs[0]; const [w, hh] = objSize(o);
    box = { x: o.x, y: o.y, w, h: hh }; rot = o.rot || 0; hs = handlesFor(o);
  } else {
    let b = null; objs.forEach((o) => { const bb = objBBox(o, ctx); if (isFinite(bb.x)) b = b ? this.union(b, bb) : { ...bb }; });
    if (!b) return;
    box = b; hs = handlesFor(null);
    if (objs.length > 1) objs.forEach((o) => { const bb = objBBox(o, ctx); lay.append(h('div', { class: 'sel-ol', style: { left: bb.x + 'px', top: bb.y + 'px', width: bb.w + 'px', height: bb.h + 'px' } })); });
  }
  const sb = h('div', { class: 'selbox' + (locked ? ' locked' : ''), style: { left: box.x + 'px', top: box.y + 'px', width: box.w + 'px', height: box.h + 'px', transform: rot ? `rotate(${rot}deg)` : '' } });
  if (!locked) hs.forEach((k) => {
    if (k === 'rot') { sb.append(h('div', { class: 'handle h-rot', dataset: { h: 'rot' } })); return; }
    const [fx, fy] = HANDLES[k];
    sb.append(h('div', { class: 'handle h-' + k, dataset: { h: k }, style: { left: fx * 100 + '%', top: fy * 100 + '%' } }));
  });
  lay.append(sb);
  this.updateCtxBar && this.updateCtxBar();
};

// ---------- Мутации с историей ----------
P.beginMutation = function (pageId, ids) {
  const page = this.pages.get(pageId);
  return { pageId, ids: new Set(ids), order: page.objects.map((o) => o.id), objs: this.snapObjs(page, ids) };
};
P.commitMutation = function (m, extra = []) {
  const page = this.pages.get(m.pageId);
  const all = new Set([...m.ids, ...extra]);
  const before = { order: m.order, objs: m.objs };
  extra.forEach((id) => { if (!before.objs.has(id)) before.objs.set(id, null); });
  const after = { order: page.objects.map((o) => o.id), objs: this.snapObjs(page, all) };
  this.hist.undo.push({ pageId: m.pageId, before, after }); this.hist.redo.length = 0;
  this.afterChange(page, all);
  this.refreshHistoryUI && this.refreshHistoryUI();
};
P.restoreFromSnap = function (m) {
  const page = this.pages.get(m.pageId); const v = this.views.get(m.pageId);
  for (const [id, snap] of m.objs) {
    const i = page.objects.findIndex((o) => o.id === id);
    if (snap && i >= 0) { page.objects[i] = clone(snap); v && v.update(page.objects[i]); }
  }
  v && v.updateConnectorsFor(m.ids);
};

// ---------- Начало выделения / перемещения ----------
P.beginSelectOp = function (e, wx, wy) {
  const handleEl = e.target.closest && e.target.closest('[data-h]');
  const pg = this.pageAtWorld(wx, wy, 40) || (this.selPage && { e: this.layout.find((x) => x.id === this.selPage) });
  if (handleEl && this.sel.size) return this.beginHandle(e, handleEl.dataset.h, wx, wy);
  const sheetLab = e.target.closest && e.target.closest('.sheet-label');
  if (sheetLab) {
    const el = sheetLab.closest('.obj'); const id = el && el.dataset.id;
    if (id) { const pageId = this.layout[0].id; this.select([id], pageId); return this.beginMove(e, wx, wy, pageId); }
  }
  const hit = this.hitTest(wx, wy);
  if (hit) {
    const wasSel = this.sel.has(hit.obj.id) && this.selPage === hit.pageId;
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      const ids = new Set(this.selPage === hit.pageId ? this.sel : []);
      if (ids.has(hit.obj.id)) ids.delete(hit.obj.id); else ids.add(hit.obj.id);
      this.select([...ids], hit.pageId);
    } else if (!wasSel) this.select([hit.obj.id], hit.pageId);
    return this.beginMove(e, wx, wy, hit.pageId, wasSel && this.sel.size === 1);
  }
  // пустое место
  if (!pg || !pg.e) { this.clearSel(); return this.beginPan(e); }
  const view = this.views.get(pg.e.id);
  if (!view) { this.clearSel(); return this.beginPan(e); }
  this.clearSel();
  const lx = wx - pg.e.x, ly = wy - pg.e.y;
  const lasso = this.selMode === 'lasso';
  const op = { kind: lasso ? 'lasso' : 'marquee', pointerId: e.pointerId, pg, view, sx: lx, sy: ly, pts: [lx, ly], moved: false, ex: e.clientX, ey: e.clientY, shift: e.shiftKey };
  op.preview = lasso ? document.createElementNS('http://www.w3.org/2000/svg', 'polyline') : h('div', { class: 'marquee' });
  if (lasso) { op.preview.setAttribute('class', 'lasso-line'); view.live.append(op.preview); } else view.selLayer.append(op.preview);
  this.op = op;
};

P.moveSelRegion = function (e) {
  const op = this.op; const [wx, wy] = this.toWorld(e.clientX, e.clientY);
  const lx = wx - op.pg.e.x, ly = wy - op.pg.e.y;
  if (dist([e.clientX, e.clientY], [op.ex, op.ey]) > 5) op.moved = true;
  if (op.kind === 'lasso') { op.pts.push(lx, ly); op.preview.setAttribute('points', op.pts.reduce((s, v, i) => s + (i % 2 ? ',' + v + ' ' : v), '')); }
  else Object.assign(op.preview.style, { left: Math.min(op.sx, lx) + 'px', top: Math.min(op.sy, ly) + 'px', width: Math.abs(lx - op.sx) + 'px', height: Math.abs(ly - op.sy) + 'px' });
  op.lx = lx; op.ly = ly;
};
P.endSelRegion = function (op, e, cancelled) {
  op.preview.remove();
  if (cancelled || !op.moved) { this.clearSel(); return; }
  const page = this.pages.get(op.pg.e.id); const ctx = this.objCtx(page);
  const ids = [];
  const R = { x: Math.min(op.sx, op.lx), y: Math.min(op.sy, op.ly), w: Math.abs(op.lx - op.sx), h: Math.abs(op.ly - op.sy) };
  const pts = op.pts;
  for (const o of page.objects) {
    if (o.type === 'sheet' || o.flow) continue;
    const bb = objBBox(o, ctx); if (!isFinite(bb.x)) continue;
    if (op.kind === 'marquee') {
      if (o.type === 'stroke') { let any = false; for (let i = 0; i < o.pts.length; i += 2) if (o.pts[i] >= R.x && o.pts[i] <= R.x + R.w && o.pts[i + 1] >= R.y && o.pts[i + 1] <= R.y + R.h) { any = true; break; } if (any) ids.push(o.id); }
      else if (bb.x < R.x + R.w && bb.x + bb.w > R.x && bb.y < R.y + R.h && bb.y + bb.h > R.y) ids.push(o.id);
    } else if (pts.length >= 6) {
      if (o.type === 'stroke') { let inn = 0, tot = 0; for (let i = 0; i < o.pts.length; i += 2) { tot++; if (pointInPolygon(o.pts[i], o.pts[i + 1], pts)) inn++; } if (tot && inn / tot >= 0.5) ids.push(o.id); }
      else if (pointInPolygon(bb.x + bb.w / 2, bb.y + bb.h / 2, pts)) ids.push(o.id);
    }
  }
  if (ids.length) this.select(ids, page.id); else this.clearSel();
};

// ---------- Перемещение ----------
P.sheetContents = function (page, sheet) {
  const ctx = this.objCtx(page); const ids = [];
  page.objects.forEach((o) => {
    if (o.id === sheet.id || o.type === 'sheet') return;
    const bb = objBBox(o, ctx); if (!isFinite(bb.x)) return;
    const cx = bb.x + bb.w / 2, cy = bb.y + bb.h / 2;
    if (cx >= sheet.x && cx <= sheet.x + sheet.w && cy >= sheet.y && cy <= sheet.y + sheet.h) ids.push(o.id);
  });
  return ids;
};

P.beginMove = function (e, wx, wy, pageId, tapEdit = false) {
  const page = this.pages.get(pageId); const e0 = this.layout.find((x) => x.id === pageId);
  let ids = [...this.sel];
  const objs = ids.map((id) => page.objects.find((o) => o.id === id)).filter(Boolean);
  if (objs.every((o) => o.lock)) { this.op = { kind: 'move', pointerId: e.pointerId, locked: true, moved: false, sx: e.clientX, sy: e.clientY, pg: { e: e0 }, page, ids, orig: new Map(), tapEdit: false }; return; }
  const moving = new Set(ids);
  objs.forEach((o) => { if (o.type === 'sheet') this.sheetContents(page, o).forEach((i) => moving.add(i)); });
  const all = [...moving];
  const orig = new Map();
  all.forEach((id) => {
    const o = page.objects.find((x) => x.id === id); if (!o) return;
    if (o.type === 'stroke') orig.set(id, { pts: o.pts.slice() });
    else if (o.type === 'connector') orig.set(id, { a: clone(o.a), b: clone(o.b), mid: clone(o.mid || []) });
    else orig.set(id, { x: o.x, y: o.y });
  });
  const mut = this.beginMutation(pageId, all);
  // привязанные стрелки тоже могут изменить внешний вид, но их данные не меняются
  this.op = { kind: 'move', pointerId: e.pointerId, pg: { e: e0 }, page, ids: all, orig, mut, sx: wx, sy: wy, cx0: e.clientX, cy0: e.clientY, moved: false, tapEdit, rawEv: e, view: this.views.get(pageId) };
};

P.moveTransform = function (e) {
  const op = this.op;
  if (op.locked) { return; }
  const [wx, wy] = this.toWorld(e.clientX, e.clientY);
  if (op.kind === 'move') {
    if (!op.moved && dist([e.clientX, e.clientY], [op.cx0, op.cy0]) < 4) return;
    op.moved = true;
    let dx = wx - op.sx, dy = wy - op.sy;
    if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
    const page = op.page, v = op.view; const idset = new Set(op.ids);
    op.ids.forEach((id) => {
      const o = page.objects.find((x) => x.id === id); const orig = op.orig.get(id); if (!o || !orig) return;
      if (o.type === 'stroke') { for (let i = 0; i < o.pts.length; i += 2) { o.pts[i] = orig.pts[i] + dx; o.pts[i + 1] = orig.pts[i + 1] + dy; } invalidate(o); v.update(o); }
      else if (o.type === 'connector') { mapConnector(o, orig, (x, y) => [x + dx, y + dy]); v.update(o); }
      else { o.x = orig.x + dx; o.y = orig.y + dy; v.update(o); }
    });
    v.updateConnectorsFor(idset);
    this.renderSelection();
    return;
  }
  if (op.kind === 'resize') return this.applyResize(e, wx, wy);
  if (op.kind === 'rotate') return this.applyRotate(e, wx, wy);
};

P.endTransform = function (op, e, cancelled) {
  if (op.locked) { return; }
  if (cancelled || (op.added && !op.dragged)) { this.cancelTransform(op); return; }
  if (op.kind === 'move' && !op.moved) {
    // касание без перемещения
    if (op.tapEdit && this.sel.size === 1) {
      const o = op.page.objects.find((x) => x.id === [...this.sel][0]);
      if (o && TEXTLIKE.has(o.type) && !this.readMode) { this.startEdit(o, op.page.id, { x: e.clientX, y: e.clientY }); }
    }
    this.renderSelection();
    return;
  }
  if (op.mut) {
    if (op.kind === 'move') this.snapText(op.page.id, op.ids);
    if (this.anchorStrokes) this.anchorStrokes(op.page.id, op.ids);
    this.commitMutation(op.mut);
  }
};
P.cancelTransform = function (op) {
  if (op.mut) { this.restoreFromSnap(op.mut); this.renderSelection(); }
};

// ---------- Ручки ----------
P.beginHandle = function (e, name, wx, wy) {
  const objs = this.selObjs(); if (!objs.length) return;
  const page = this.pages.get(this.selPage); const e0 = this.layout.find((x) => x.id === this.selPage);
  const lx = wx - e0.x, ly = wy - e0.y;
  const ids = objs.map((o) => o.id);
  const mut = this.beginMutation(this.selPage, ids);
  const snap = new Map(objs.map((o) => [o.id, clone(o)]));
  const ctx = this.objCtx(page);
  let box = null; objs.forEach((o) => { const bb = objBBox(o, ctx); if (isFinite(bb.x)) box = box ? this.union(box, bb) : { ...bb }; });
  const base = { pointerId: e.pointerId, pg: { e: e0 }, page, ids, mut, snap, box, view: this.views.get(this.selPage), handle: name, single: objs.length === 1 && objs[0].type !== 'stroke' ? objs[0] : null, moved: false };
  if (base.single && base.single.type === 'connector' && /^(a|b|m\d+|p\d+)$/.test(name)) {
    const o = base.single; const op = { ...base, kind: 'resize', endpoint: name, start: [lx, ly] };
    if (name[0] === 'p') { // потянули за середину — появляется новая точка изгиба
      const i = +name.slice(1); const p = connectorGeom(o).mids[i];
      o.mid = o.mid || []; o.mid.splice(i, 0, { x: p.x, y: p.y }); op.endpoint = 'm' + i; op.added = true;
    } else if (name[0] === 'm') { // двойное касание точки — убрать её
      const key = o.id + name, t = performance.now();
      if (this._nodeTap && this._nodeTap.key === key && t - this._nodeTap.t < 450) {
        this._nodeTap = null; o.mid.splice(+name.slice(1), 1); this.commitMutation(mut); base.view.update(o); this.renderSelection(); return;
      }
      this._nodeTap = { key, t };
    }
    this.op = op; return;
  }
  if (name === 'rot') {
    const sg = base.single; const c = sg ? (() => { const [w, hh] = objSize(sg); return [sg.x + w / 2, sg.y + hh / 2]; })() : [box.x + box.w / 2, box.y + box.h / 2];
    this.op = { ...base, kind: 'rotate', center: c, a0: Math.atan2(ly - c[1], lx - c[0]) };
    return;
  }
  this.op = { ...base, kind: 'resize' };
};

P.applyResize = function (e, wx, wy) {
  const op = this.op; const page = op.page, v = op.view;
  const lx = wx - op.pg.e.x, ly = wy - op.pg.e.y;
  op.moved = true;
  if (op.endpoint) { // конец или точка изгиба стрелки
    const o = page.objects.find((x) => x.id === op.ids[0]);
    if (Math.hypot(lx - op.start[0], ly - op.start[1]) > 3) { this._nodeTap = null; op.dragged = true; }
    if (op.endpoint[0] === 'm') o.mid[+op.endpoint.slice(1)] = { x: lx, y: ly };
    else o[op.endpoint] = { x: lx, y: ly };
    v.update(o); this.renderSelection(); return;
  }
  const hn = op.handle; const [fx, fy, sx, sy] = { nw: [0, 0, -1, -1], n: [0.5, 0, 0, -1], ne: [1, 0, 1, -1], e: [1, 0.5, 1, 0], se: [1, 1, 1, 1], s: [0.5, 1, 0, 1], sw: [0, 1, -1, 1], w: [0, 0.5, -1, 0] }[hn];
  const sg = op.single;
  if (sg) {
    const o0 = op.snap.get(sg.id); const o = page.objects.find((x) => x.id === sg.id);
    const [w0, h0] = objSize(o0); const c0 = [o0.x + w0 / 2, o0.y + h0 / 2];
    const [px, py] = o0.rot ? rotPt(lx, ly, c0[0], c0[1], -o0.rot) : [lx, ly];
    // якорь — противоположная точка в локальных осях
    const ax = sx > 0 ? o0.x : sx < 0 ? o0.x + w0 : o0.x + w0 / 2, ay = sy > 0 ? o0.y : sy < 0 ? o0.y + h0 : o0.y + h0 / 2;
    let nw = sx ? Math.abs(px - ax) : w0, nh = sy ? Math.abs(py - ay) : h0;
    const corner = sx !== 0 && sy !== 0;
    const lockAspect = (o.type === 'image' || o.type === 'sticker') ? !e.shiftKey : (corner && e.shiftKey);
    if (lockAspect && corner) { const k = Math.max(nw / w0, nh / h0); nw = w0 * k; nh = h0 * k; }
    else if (lockAspect && (o.type === 'image' || o.type === 'sticker') && !corner) { /* свободное изменение стороны = обрезка */ }
    nw = Math.max(o.type === 'text' ? 50 : 16, nw); nh = Math.max(14, nh);
    if (o.type === 'text') {
      o.w = nw; if (corner) { const k = nw / w0; o.size = clamp(o0.size * k, 6, 400); }
      nh = o0.h;
    } else if (o.type === 'table') {
      const kx = sx ? nw / w0 : 1, ky = sy ? nh / h0 : 1;
      o.colW = o0.colW.map((c) => Math.max(24, c * kx)); o.rowH = o0.rowH.map((r) => Math.max(20, r * ky)); nw = tableWidth(o); nh = tableHeight(o);
    } else { o.w = nw; o.h = nh; }
    // положение: якорь остаётся на месте в мировых координатах
    const nx = sx > 0 ? o0.x : sx < 0 ? o0.x + w0 - nw : o0.x + (w0 - nw) / 2;
    const ny = sy > 0 ? o0.y : sy < 0 ? o0.y + h0 - nh : o0.y + (h0 - nh) / 2;
    const anchorW = o0.rot ? rotPt(ax, ay, c0[0], c0[1], o0.rot) : [ax, ay];
    const c1 = [nx + nw / 2, ny + nh / 2];
    const anchorNew = o0.rot ? rotPt(ax, ay, c1[0], c1[1], o0.rot) : [ax, ay];
    o.x = nx + (anchorW[0] - anchorNew[0]); o.y = ny + (anchorW[1] - anchorNew[1]);
    v.update(o); v.updateConnectorsFor(new Set([o.id])); this.renderSelection(); return;
  }
  // группа
  const B = op.box;
  const ax = sx > 0 ? B.x : sx < 0 ? B.x + B.w : B.x + B.w / 2, ay = sy > 0 ? B.y : sy < 0 ? B.y + B.h : B.y + B.h / 2;
  let kx = sx ? (lx - ax) / (sx > 0 ? B.w : -B.w) : 1, ky = sy ? (ly - ay) / (sy > 0 ? B.h : -B.h) : 1;
  if (sx && sy && !e.shiftKey || (sx && sy)) { const k = Math.max(Math.abs(kx), Math.abs(ky)); kx = k * Math.sign(kx || 1); ky = k * Math.sign(ky || 1); }
  kx = clamp(kx, 0.05, 40); ky = clamp(ky, 0.05, 40);
  op.ids.forEach((id) => {
    const o = page.objects.find((x) => x.id === id); const o0 = op.snap.get(id); if (!o) return;
    const f = (x, y) => [ax + (x - ax) * kx, ay + (y - ay) * ky];
    if (o.type === 'stroke') { o.pts = o0.pts.slice(); transformStroke(o, f, Math.sqrt(kx * ky)); o.size = o0.size * Math.sqrt(kx * ky); }
    else if (o.type === 'connector') mapConnector(o, o0, f);
    else {
      const [x, y] = f(o0.x, o0.y); o.x = x; o.y = y;
      if (o.type === 'table') { o.colW = o0.colW.map((c) => c * kx); o.rowH = o0.rowH.map((r) => r * ky); }
      else { o.w = o0.w * kx; if (o.type !== 'text') o.h = o0.h * ky; else o.size = clamp(o0.size * (kx + ky) / 2, 6, 400); }
    }
    v.update(o);
  });
  v.updateConnectorsFor(new Set(op.ids)); this.renderSelection();
};

P.applyRotate = function (e, wx, wy) {
  const op = this.op; const page = op.page, v = op.view;
  const lx = wx - op.pg.e.x, ly = wy - op.pg.e.y; op.moved = true;
  let da = Math.atan2(ly - op.center[1], lx - op.center[0]) - op.a0;
  let deg = (da * 180) / Math.PI;
  if (op.single) {
    const o0 = op.snap.get(op.single.id); let r = (o0.rot || 0) + deg;
    if (e.shiftKey || Math.abs(((r % 90) + 90) % 90) < 3 || Math.abs(((r % 90) + 90) % 90 - 90) < 3) r = Math.round(r / 15) * 15 * (e.shiftKey ? 1 : 0) + (e.shiftKey ? 0 : Math.round(r / 90) * 90);
    const o = page.objects.find((x) => x.id === op.single.id); o.rot = ((r % 360) + 360) % 360; v.update(o);
  } else {
    if (e.shiftKey) deg = Math.round(deg / 15) * 15;
    const [cx, cy] = op.center;
    op.ids.forEach((id) => {
      const o = page.objects.find((x) => x.id === id); const o0 = op.snap.get(id); if (!o) return;
      if (o.type === 'stroke') { o.pts = o0.pts.slice(); transformStroke(o, (x, y) => rotPt(x, y, cx, cy, deg)); }
      else if (o.type === 'connector') mapConnector(o, o0, (x, y) => rotPt(x, y, cx, cy, deg));
      else { const [w, hh] = objSize(o0); const [nx, ny] = rotPt(o0.x + w / 2, o0.y + hh / 2, cx, cy, deg); o.x = nx - w / 2; o.y = ny - hh / 2; o.rot = (((o0.rot || 0) + deg) % 360 + 360) % 360; }
      v.update(o);
    });
  }
  v.updateConnectorsFor(new Set(op.ids)); this.renderSelection();
};

// ---------- Команды над выделением ----------
P.deleteSel = function () {
  if (!this.sel.size) return;
  const pageId = this.selPage, page = this.pages.get(pageId); const ids = [...this.sel];
  const set = new Set(ids);
  // отвязать связи, чтобы они сохранили текущие точки
  const ctx = this.objCtx(page); const touched = [];
  page.objects.forEach((o) => {
    if (o.type !== 'connector' || set.has(o.id)) return;
    if ((o.a.id && set.has(o.a.id)) || (o.b.id && set.has(o.b.id))) {
      const g = connectorGeom(o, ctx);
      if (o.a.id && set.has(o.a.id)) o.a = { x: g.A.x, y: g.A.y };
      if (o.b.id && set.has(o.b.id)) o.b = { x: g.B.x, y: g.B.y };
      touched.push(o.id);
    }
  });
  this.deleteObjs(pageId, [...ids, ...touched].filter((i) => set.has(i) || true).filter((i) => set.has(i)));
  if (touched.length) { const v = this.views.get(pageId); touched.forEach((id) => { const o = page.objects.find((x) => x.id === id); o && v.update(o); }); }
};
P.copySel = function () {
  const objs = this.selObjs(); if (!objs.length) return;
  this.app.clipboard = { objs: clone(objs), from: this.selPage, nb: this.nb.id };
  this.app.toast('Скопировано');
};
P.pasteSel = function (offset = 28) {
  const cb = this.app.clipboard; if (!cb || !cb.objs.length) { this.app.toast('Буфер пуст'); return; }
  const vc = this.viewCenterLocal();
  // вставляем на страницу, которая сейчас на экране
  const pageId = vc.pageId; const page = this.pages.get(pageId); if (!page) return;
  if (cb.from !== pageId || cb.nb !== this.nb.id) {
    // другая страница: ставим копию в центр видимой части листа
    const ctx = this.objCtx(page); let b = null;
    cb.objs.forEach((o) => { const bb = objBBox(o, ctx); if (!isFinite(bb.x)) return; b = b ? { x: Math.min(b.x, bb.x), y: Math.min(b.y, bb.y), r: Math.max(b.r, bb.x + bb.w), btm: Math.max(b.btm, bb.y + bb.h) } : { x: bb.x, y: bb.y, r: bb.x + bb.w, btm: bb.y + bb.h }; });
    if (b) {
      // на обычной странице — на то же место, что и в исходной; на холсте — в центр экрана
      const w = b.r - b.x, hh = b.btm - b.y; let nx = this.isInf ? vc.x - w / 2 : b.x, ny = this.isInf ? vc.y - hh / 2 : b.y;
      if (!this.isInf) { nx = clamp(nx, 20, Math.max(20, this.pageW - w - 20)); ny = clamp(ny, 20, Math.max(20, this.pageH - hh - 20)); }
      return this._pasteAt(cb, page, pageId, nx - b.x, ny - b.y);
    }
  }
  return this._pasteAt(cb, page, pageId, offset, offset);
};
P._pasteAt = function (cb, page, pageId, offset, offY) {
  const idMap = new Map(); const objs = clone(cb.objs);
  objs.forEach((o) => { const n = uid(); idMap.set(o.id, n); o.id = n; });
  const sameBoard = cb.from === pageId;
  objs.forEach((o) => {
    if (o.type === 'sheet') { o.n = (page.objects.filter((x) => x.type === 'sheet').length || 0) + 1; }
    if (o.type === 'stroke') { delete o.anchor; delete o._bb; for (let i = 0; i < o.pts.length; i += 2) { o.pts[i] += offset; o.pts[i + 1] += offY; } invalidate(o); }
    else if (o.type === 'connector') {
      mapConnector(o, o, (x, y) => [x + offset, y + offY]);
    } else { delete o.flow; o.x += offset; o.y += offY; }
  });
  this.addObjs(pageId, objs);
};
P.duplicateSel = function () { if (!this.sel.size) return; this.copySel(); this.app.toastQuiet = true; this.pasteSel(); };
P.nudgeSel = function (dx, dy) {
  const objs = this.selObjs(); if (!objs.length) return;
  const ids = objs.map((o) => o.id);
  this.tx(this.selPage, ids, () => {
    objs.forEach((o) => {
      if (o.type === 'stroke') moveStroke(o, dx, dy);
      else if (o.type === 'connector') mapConnector(o, o, (x, y) => [x + dx, y + dy]);
      else { o.x += dx; o.y += dy; }
    });
  });
};
P.toggleCheck = function (li) {
  const objEl = li.closest('.obj'); if (!objEl) return;
  const id = objEl.dataset.id; const page = this.pages.get(this.layout.find((e) => this.views.get(e.id) && this.views.get(e.id).els.get(id))?.id);
  if (!page) return;
  const o = page.objects.find((x) => x.id === id); if (!o) return;
  const inn = li.closest('.tx-in');
  if (li.dataset.done) li.removeAttribute('data-done'); else li.setAttribute('data-done', '1');
  const cell = inn.dataset.cell;
  this.tx(page.id, [id], () => {
    if (o.type === 'table' && cell) { const [r, c] = cell.split(',').map(Number); o.cells[r][c].html = inn.innerHTML; } else o.html = inn.innerHTML;
  });
};
P.selectAll = function () {
  const pageId = this.activePageId(); const page = this.pages.get(pageId); if (!page) return;
  const ids = page.objects.filter((o) => o.type !== 'sheet' && !o.flow).map((o) => o.id); this.select(ids, pageId);
};
P.alignSel = function (how) {
  const objs = this.selObjs().filter((o) => o.type !== 'stroke' && o.type !== 'connector'); if (objs.length < 2) return;
  const ctx = this.objCtx(this.pages.get(this.selPage));
  const bbs = objs.map((o) => objBBox(o, ctx)); let L = Math.min(...bbs.map((b) => b.x)), R = Math.max(...bbs.map((b) => b.x + b.w)), T = Math.min(...bbs.map((b) => b.y)), B = Math.max(...bbs.map((b) => b.y + b.h));
  this.tx(this.selPage, objs.map((o) => o.id), () => {
    objs.forEach((o, i) => {
      const b = bbs[i]; let dx = 0, dy = 0;
      if (how === 'left') dx = L - b.x; if (how === 'right') dx = R - (b.x + b.w); if (how === 'hcenter') dx = (L + R) / 2 - (b.x + b.w / 2);
      if (how === 'top') dy = T - b.y; if (how === 'bottom') dy = B - (b.y + b.h); if (how === 'vcenter') dy = (T + B) / 2 - (b.y + b.h / 2);
      o.x += dx; o.y += dy;
    });
  });
};
