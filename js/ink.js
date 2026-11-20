// Рукописный ввод: построение штриха, сглаживание, выравнивание фигур, ластик, преобразования
import { uid, dist, clamp } from './util.js';
import { INK, invalidate } from './objects.js';

// ---------- Построение штриха ----------
export class StrokeBuilder {
  constructor(tool, color, size, layer, { smooth = true, level = 0.5, scale = 1, op = null, dash = null } = {}) {
    this.o = { id: uid(), type: 'stroke', tool, color, size, layer, pts: [], op: op ?? INK[tool].op, dash };
    if (INK[tool].vary) this.o.ws = [];
    this.smooth = smooth; this.alpha = smooth ? 1 - 0.78 * level : 1;
    this.minD = Math.max(0.6, 0.9 / scale);
    this.sx = null; this.sy = null; this.lastT = 0; this.w = 0.9; this.n = 0;
  }
  add(x, y, t = performance.now(), force = false) {
    const p = this.o.pts;
    let nx = x, ny = y;
    if (this.sx !== null && this.smooth) { nx = this.sx + (x - this.sx) * this.alpha; ny = this.sy + (y - this.sy) * this.alpha; }
    if (p.length >= 2) {
      const d = Math.hypot(nx - p[p.length - 2], ny - p[p.length - 1]);
      if (d < this.minD && !force) { this.sx = nx; this.sy = ny; return false; }
    }
    this.sx = nx; this.sy = ny;
    p.push(nx, ny);
    if (this.o.ws) {
      let target = 1;
      if (p.length > 2) {
        const d = Math.hypot(p[p.length - 2] - p[p.length - 4], p[p.length - 1] - p[p.length - 3]);
        const dt = Math.max(1, t - this.lastT);
        const v = d / dt; // px/ms
        target = this.o.tool === 'brush' ? clamp(1.3 - v * 0.55, 0.3, 1.3) : clamp(1.2 - v * 0.4, 0.45, 1.2);
      }
      this.w = this.w * 0.72 + target * 0.28;
      this.o.ws.push(Math.round(this.w * 100) / 100);
    }
    this.lastT = t; this.n++;
    return true;
  }
  finish(x, y) {
    // последняя точка — в реальную позицию, чтобы не было «хвоста» сглаживания
    const p = this.o.pts;
    if (p.length >= 2 && x !== undefined) {
      if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) > 0.4) { p.push(x, y); if (this.o.ws) this.o.ws.push(this.o.ws[this.o.ws.length - 1] * 0.6); }
    }
    if (this.o.ws && this.o.ws.length > 3) { // сузить хвост
      const n = this.o.ws.length; for (let i = 0; i < Math.min(4, n); i++) this.o.ws[n - 1 - i] *= 0.55 + 0.15 * i;
    }
    return this.o;
  }
}

// ---------- Упрощение и распознавание ----------
function perp(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  if (!l2) return Math.hypot(px - ax, py - ay);
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1);
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
export function rdp(pts, eps) { // pts: [[x,y],...]
  if (pts.length < 3) return pts.slice();
  let idx = 0, md = 0;
  const a = pts[0], b = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) { const d = perp(pts[i][0], pts[i][1], a[0], a[1], b[0], b[1]); if (d > md) { md = d; idx = i; } }
  if (md > eps) { const l = rdp(pts.slice(0, idx + 1), eps), r = rdp(pts.slice(idx), eps); return l.slice(0, -1).concat(r); }
  return [a, b];
}
const toPairs = (p) => { const o = []; for (let i = 0; i < p.length; i += 2) o.push([p[i], p[i + 1]]); return o; };
const flat = (pairs) => pairs.flatMap((p) => [p[0], p[1]]);

export function recognizeShape(pts) {
  const n = pts.length / 2;
  if (n < 6) return null;
  const P = toPairs(pts);
  let len = 0; for (let i = 1; i < n; i++) len += dist(P[i - 1], P[i]);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  P.forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
  const bw = x1 - x0, bh = y1 - y0, diag = Math.hypot(bw, bh);
  if (len < 36 || diag < 24) return null;
  const a = P[0], b = P[n - 1];
  const closed = dist(a, b) < Math.max(16, len * 0.2) && len > 90;
  if (!closed) {
    const chord = dist(a, b);
    if (chord < 30) return null;
    let md = 0; P.forEach((p) => { md = Math.max(md, perp(p[0], p[1], a[0], a[1], b[0], b[1])); });
    if (md > Math.max(7, chord * 0.07)) return null;
    let ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const deg = (ang * 180) / Math.PI;
    const snap = Math.round(deg / 45) * 45;
    let B = b;
    if (Math.abs(deg - snap) < 5) { ang = (snap * Math.PI) / 180; B = [a[0] + Math.cos(ang) * chord, a[1] + Math.sin(ang) * chord]; }
    return { kind: 'line', pts: [a[0], a[1], B[0], B[1]] };
  }
  const poly = rdp(P.concat([P[0]]), Math.max(7, diag * 0.075));
  poly.pop();
  const k = poly.length;
  if (k === 3) return { kind: 'triangle', pts: flat(poly.concat([poly[0]])) };
  if (k === 4) {
    // почти прямоугольник по осям?
    let ok = true;
    for (let i = 0; i < 4; i++) {
      const p = poly[i], q = poly[(i + 1) % 4]; const a1 = Math.abs((Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI) % 90;
      if (Math.min(a1, 90 - a1) > 13) ok = false;
    }
    if (ok) return { kind: 'rect', pts: [x0, y0, x1, y0, x1, y1, x0, y1, x0, y0] };
    return { kind: 'quad', pts: flat(poly.concat([poly[0]])) };
  }
  // эллипс?
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = bw / 2, ry = bh / 2;
  if (rx < 8 || ry < 8) return null;
  const rs = P.map(([x, y]) => Math.hypot((x - cx) / rx, (y - cy) / ry));
  const mean = rs.reduce((s, v) => s + v, 0) / rs.length;
  const sd = Math.sqrt(rs.reduce((s, v) => s + (v - mean) * (v - mean), 0) / rs.length);
  if (sd < 0.13 && mean > 0.78 && mean < 1.2) {
    const circ = Math.abs(bw - bh) < Math.max(bw, bh) * 0.14;
    const R = (bw + bh) / 4;
    const out = []; const N = 56;
    for (let i = 0; i <= N; i++) { const t = (i / N) * Math.PI * 2 - Math.PI / 2; out.push(cx + (circ ? R : rx) * Math.cos(t), cy + (circ ? R : ry) * Math.sin(t)); }
    return { kind: circ ? 'circle' : 'ellipse', pts: out };
  }
  return null;
}

// ---------- Ластик ----------
function densify(o, maxStep) {
  const p = o.pts, ws = o.ws; const out = [], wo = ws ? [] : null;
  for (let i = 0; i < p.length; i += 2) {
    if (i > 0) {
      const dx = p[i] - p[i - 2], dy = p[i + 1] - p[i - 1], d = Math.hypot(dx, dy);
      const k = Math.floor(d / maxStep);
      for (let j = 1; j <= k; j++) { const t = j / (k + 1); out.push(p[i - 2] + dx * t, p[i - 1] + dy * t); if (ws) wo.push(ws[i / 2 - 1] + (ws[i / 2] - ws[i / 2 - 1]) * t); }
    }
    out.push(p[i], p[i + 1]); if (ws) wo.push(ws[i / 2]);
  }
  return { pts: out, ws: wo };
}

// Возвращает null, если штрих не затронут; иначе массив оставшихся кусков (может быть пустым)
export function eraseStroke(o, cx, cy, r, mode) {
  const bb = o._bb || null;
  const rr = r + (o.size || 3) / 2;
  const p = o.pts;
  // быстрый отбор
  let near = false;
  for (let i = 0; i < p.length; i += 2) if (Math.abs(p[i] - cx) <= rr + 30 && Math.abs(p[i + 1] - cy) <= rr + 30) { near = true; break; }
  if (!near) return null;
  const hit = (i) => Math.hypot(p[i] - cx, p[i + 1] - cy) <= rr;
  let touched = false;
  if (p.length === 2) touched = hit(0);
  else {
    for (let i = 0; i < p.length - 2; i += 2) {
      const dx = p[i + 2] - p[i], dy = p[i + 3] - p[i + 1], l2 = dx * dx + dy * dy;
      const t = l2 ? clamp(((cx - p[i]) * dx + (cy - p[i + 1]) * dy) / l2, 0, 1) : 0;
      if (Math.hypot(cx - (p[i] + t * dx), cy - (p[i + 1] + t * dy)) <= rr) { touched = true; break; }
    }
  }
  if (!touched) return null;
  if (mode === 'whole') return [];
  const D = densify(o, Math.max(1.5, r * 0.5));
  const dp = D.pts, dw = D.ws;
  const pieces = []; let cur = null;
  for (let i = 0; i < dp.length; i += 2) {
    const inside = Math.hypot(dp[i] - cx, dp[i + 1] - cy) <= rr;
    if (inside) { if (cur) { pieces.push(cur); cur = null; } }
    else { if (!cur) cur = { pts: [], ws: dw ? [] : null }; cur.pts.push(dp[i], dp[i + 1]); if (dw) cur.ws.push(dw[i / 2]); }
  }
  if (cur) pieces.push(cur);
  return pieces.filter((pc) => pc.pts.length >= 4).map((pc) => {
    const n = { ...o, id: uid(), pts: pc.pts };
    if (pc.ws) n.ws = pc.ws; else delete n.ws;
    delete n._bb;
    return n;
  });
}

// ---------- Преобразования ----------
export function transformStroke(o, fn, sizeK = 1) {
  const p = o.pts;
  for (let i = 0; i < p.length; i += 2) { const [x, y] = fn(p[i], p[i + 1]); p[i] = x; p[i + 1] = y; }
  if (sizeK !== 1) o.size = Math.max(0.5, o.size * sizeK);
  invalidate(o);
}
export function moveStroke(o, dx, dy) { const p = o.pts; for (let i = 0; i < p.length; i += 2) { p[i] += dx; p[i + 1] += dy; } invalidate(o); }
