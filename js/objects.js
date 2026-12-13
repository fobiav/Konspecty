// Объекты страницы: создание, отрисовка, габариты, попадание курсора
import { h, uid, clamp, rng, dist } from './util.js';
import { frameSVG, framePad, shapeSVG, stickerSVG, arrowHeadPath, stickerDefaultSize } from './decor.js';
import { fontStack, connFamily, DEFAULT_TEXT_FONT, DEFAULT_HEAD_FONT } from './fonts.js';
import { livelyHTML } from './richtext.js';
import { assets } from './db.js';
import { renderPicture, dashArray } from './crop.js';
import { themeById, currentTheme } from './themes.js';
import * as PL from './planner.js';
import { paperStyle as paperOf } from './paper.js';

const num = (s) => { let a = 7; for (const c of String(s)) a = (a * 31 + c.charCodeAt(0)) >>> 0; return a; };

// ---------- Создание ----------
export function newObj(type, o = {}) {
  const t = themeById(currentTheme.id).pal;
  const base = { id: uid(), type, x: 0, y: 0, rot: 0 };
  switch (type) {
    case 'text': return { ...base, w: 340, h: 0, html: '<p><br></p>', font: DEFAULT_TEXT_FONT, size: 22, color: '#2f2a3d', align: 'left', lh: 1.35, ls: 0, lively: false, ...o };
    case 'frame': return { ...base, w: 320, h: 180, style: 'round', stroke: t.accent, sw: 2.5, dash: null, fill: t.soft, fillOp: 0.55, hatch: false, html: '<p><br></p>', font: DEFAULT_TEXT_FONT, size: 20, color: '#2f2a3d', align: 'left', valign: 'top', lh: 1.3, ls: 0, lively: false, ...o };
    case 'banner': return { ...base, w: 340, h: 64, style: 'ribbon', stroke: t.accent, sw: 2, dash: null, fill: t.accent2, fillOp: 0.9, hatch: false, html: '<p><br></p>', font: DEFAULT_HEAD_FONT, size: 30, color: '#2f2a3d', align: 'center', valign: 'middle', lh: 1.15, ls: 0, lively: false, ...o };
    case 'shape': return { ...base, kind: 'rect', w: 160, h: 120, stroke: '#4a4458', sw: 3, dash: null, fill: 'none', fillOp: 1, hatch: false, ...o };
    case 'sticker': { const sid = o.sid || 'heart'; const [w, hh] = stickerDefaultSize(sid); return { ...base, sid, w, h: hh, c1: t.deco[0], c2: t.deco[1], opacity: 1, ...o }; }
    case 'image': return { ...base, asset: null, w: 300, h: 200, opacity: 1, radius: 0, frame: 'none', ...o };
    case 'table': {
      const rows = o.rows || 4, cols = o.cols || 3;
      return {
        ...base, rows, cols, colW: Array(cols).fill(120), rowH: Array(rows).fill(38),
        cells: Array.from({ length: rows }, () => Array.from({ length: cols }, () => ({ html: '' }))),
        border: { color: '#4a4458', width: 1.5, style: 'solid', inner: true, outer: true },
        headerRow: true, headerFill: t.accent2, zebra: null, font: DEFAULT_TEXT_FONT, size: 18, color: '#2f2a3d', pad: 7, radius: 0, ...o,
      };
    }
    case 'connector': return { ...base, a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, mode: 'straight', stroke: '#4a4458', sw: 3, dash: null, head: 'filled', tail: 'none', ...o };
    case 'sheet': return { ...base, w: 794, h: 1123, n: 1, ...o };
    default: return { ...base, ...o };
  }
}

// ---------- Позиционирование ----------
export function placeEl(el, o) {
  el.style.left = o.x + 'px'; el.style.top = o.y + 'px';
  if (o.type !== 'connector') {
    el.style.width = (o.type === 'table' ? tableWidth(o) : o.w) + 'px';
    if (o.type === 'text' || o.type === 'table' || o.type === 'checklist' || o.type === 'schedule') el.style.height = ''; else el.style.height = o.h + 'px';
    el.style.transform = o.rot ? `rotate(${o.rot}deg)` : '';
    el.style.transformOrigin = '50% 50%';
  }
}
export const tableWidth = (o) => o.colW.reduce((a, b) => a + b, 0);
export const tableHeight = (o) => o.rowH.reduce((a, b) => a + b, 0);

export function objSize(o) {
  if (o.type === 'table') return [tableWidth(o), o.h || tableHeight(o)];
  return [o.w || 0, o.h || 0];
}

const FONT_VARS = (o) => ({
  fontFamily: fontStack(o.font), fontSize: (o.size || 20) + 'px', color: o.color || '#2f2a3d',
  lineHeight: o.lh || 1.3, letterSpacing: (o.ls || 0) + 'em', textAlign: o.align || 'left',
});

export function textHTMLFor(o) {
  const html = o.html || '<p><br></p>';
  if (o.lively) return livelyHTML(html, num(o.id), o.livelyAmp ?? 1, connFamily(o.font));
  return connFamily(o.font) ? livelyHTML(html, num(o.id), 0, connFamily(o.font)) : html;
}

// ---------- Отрисовка ----------
export function renderObj(o, ctx = {}) {
  const el = h('div', { class: 'obj o-' + o.type, dataset: { id: o.id } });
  el.__o = o;
  fillEl(el, o, ctx);
  return el;
}

function ensure(el, cls, tag = 'div') {
  let c = el.querySelector(':scope > .' + cls);
  if (!c) { c = h(tag, { class: cls }); el.append(c); }
  return c;
}

export function fillEl(el, o, ctx = {}) {
  el.__o = o;
  placeEl(el, o);
  el.classList.toggle('locked', !!o.lock);
  switch (o.type) {
    case 'text': case 'frame': case 'banner': return fillText(el, o, ctx);
    case 'shape': el.innerHTML = shapeSVG(o.kind, Math.max(4, o.w), Math.max(4, o.h), o); break;
    case 'sticker': {
      el.style.opacity = o.opacity ?? 1;
      if (o.asset) {
        let img = el.querySelector('img');
        if (!img) { el.innerHTML = ''; img = h('img', { draggable: 'false' }); el.append(img); }
        assets.url(o.asset).then((u) => { if (img.getAttribute('src') !== u) img.src = u; });
      } else el.innerHTML = stickerSVG(o.sid, o.c1, o.c2, o.w, o.h);
      break;
    }
    case 'image': return fillImage(el, o);
    case 'table': return fillTable(el, o, ctx);
    case 'connector': return fillConnector(el, o, ctx);
    case 'sheet': return fillSheet(el, o, ctx);
    case 'checklist': return fillChecklist(el, o, ctx);
    case 'schedule': return fillSchedule(el, o, ctx);
  }
}

// ---------- Живой чек-лист из панели ----------
const escH = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function fillChecklist(el, o) {
  const r = PL.get(o.listId);
  el.style.setProperty('--c', r ? r.color : '#b79be6');
  el.style.fontFamily = fontStack(o.font || DEFAULT_TEXT_FONT);
  el.style.fontSize = (o.size || 20) + 'px';
  el.style.color = o.color || '#2f2a3d';
  if (!r) { el.innerHTML = '<div class="plc"><div class="plc-h">Список удалён из панели</div></div>'; }
  else {
    const items = r.items.map((it) => `<div class="plc-i${it.done ? ' done' : ''}${it.level ? ' sub' : ''}" data-iid="${it.id}"><span class="plc-box"></span><span class="plc-t">${escH(it.text)}</span></div>`).join('');
    el.innerHTML = `<div class="plc"><div class="plc-h"><span class="plc-ic">${escH(r.icon)}</span>${escH(r.title)}</div>${items}</div>`;
  }
  const fit = () => { const hh = el.offsetHeight; if (hh) o.h = hh; };
  if (el.isConnected) fit(); else requestAnimationFrame(() => el.isConnected && fit());
}

function fillText(el, o, ctx) {
  const isText = o.type === 'text';
  let bg = el.querySelector(':scope > .bgsvg');
  if (!isText) {
    if (!bg) { bg = h('div', { class: 'bgsvg' }); el.prepend(bg); }
    const key = [o.style, o.w, o.h, o.stroke, o.sw, o.dash, o.fill, o.fillOp, o.hatch].join('|');
    if (bg.dataset.key !== key) { bg.innerHTML = frameSVG(o.style, o.w, Math.max(o.h, 16), o); bg.dataset.key = key; }
  }
  let tx = el.querySelector(':scope > .tx');
  if (!tx) { tx = h('div', { class: 'tx' }); el.append(tx); }
  const pad = isText ? { l: 2, r: 2, t: 2, b: 2 } : framePad(o.style, o.w, o.h);
  Object.assign(tx.style, FONT_VARS(o), {
    padding: `${pad.t}px ${pad.r}px ${pad.b}px ${pad.l}px`,
    height: isText ? '' : o.h + 'px',
    display: isText ? 'block' : 'flex', flexDirection: 'column',
    justifyContent: isText ? '' : ({ top: 'flex-start', middle: 'center', bottom: 'flex-end' }[o.valign || 'top']),
  });
  const rg = isText && o.snap && ctx && ctx.ruleGrid ? ctx.ruleGrid() : null;
  tx.classList.toggle('snap', !!rg);
  if (rg) {
    // все строки одинаковой высоты — ровно одна строка листа, независимо от размера шрифта
    tx.style.lineHeight = rg.step + 'px';
    [1, 2, 3, 4].forEach((l) => tx.style.setProperty('--lh' + l, rg.step + 'px'));
  } else { tx.style.lineHeight = ''; [1, 2, 3, 4].forEach((l) => tx.style.removeProperty('--lh' + l)); }
  if (isText && o.fillColor) { tx.style.background = o.fillColor; tx.style.borderRadius = (o.radius || 0) + 'px'; } else { tx.style.background = ''; }
  let inn = tx.querySelector(':scope > .tx-in');
  if (!inn) { inn = h('div', { class: 'tx-in' }); tx.append(inn); }
  if (inn.dataset.editing !== '1') {
    const html = textHTMLFor(o);
    const sig = html + '|' + o.lively + '|' + o.font;
    if (inn.__sig !== sig) { inn.innerHTML = html; inn.__sig = sig; }
  }
  inn.classList.toggle('lively', !!o.lively);
  if (isText) measureText(el, o);
  if (rg && el.isConnected) alignSnapBlocks(el, rg.step);
}

// ---- Привязка к строкам листа ----
const BLOCK_SEL = 'p,div,li,h1,h2,h3,h4';
function leafBlocks(inn) {
  const all = [...inn.querySelectorAll(BLOCK_SEL)].filter((b) => !b.querySelector(BLOCK_SEL));
  return all.length ? all : [inn];
}
// положение базовой линии блока относительно элемента объекта
function baselineIn(block, el) {
  const probe = document.createElement('span');
  probe.style.cssText = 'display:inline-block;width:0;height:0;padding:0;margin:0;border:0;vertical-align:baseline';
  block.insertBefore(probe, block.firstChild);
  let off = 0, n = probe; while (n && n !== el) { off += n.offsetTop; n = n.offsetParent; }
  probe.remove();
  return off;
}
// Выравнивает базовые линии всех абзацев на одну сетку (шаг = строка листа). Возвращает базовую линию первой строки.
export function alignSnapBlocks(el, step) {
  const inn = el.querySelector('.tx-in'); if (!inn) return null;
  const blocks = leafBlocks(inn);
  blocks.forEach((b) => { if (b !== inn && b.style.top) { b.style.top = ''; b.style.position = ''; } });
  const bl = blocks.map((b) => baselineIn(b, el));
  const base = bl[0];
  blocks.forEach((b, i) => {
    if (!i || b === inn) return;
    let d = base - bl[i]; d -= step * Math.round(d / step);
    if (Math.abs(d) > 0.3) { b.style.position = 'relative'; b.style.top = d.toFixed(2) + 'px'; }
  });
  return base;
}

export function measureText(el, o) {
  if (o.type === 'text') { const hh = el.offsetHeight; if (hh && Math.abs(hh - o.h) > 0.5) o.h = hh; }
  else {
    const inn = el.querySelector('.tx-in'); const pad = framePad(o.style, o.w, o.h);
    if (inn) {
      const need = inn.scrollHeight + pad.t + pad.b;
      if (need > o.h + 1 && inn.textContent.trim()) { o.h = Math.ceil(need); el.style.height = o.h + 'px'; const tx = el.querySelector('.tx'); if (tx) tx.style.height = o.h + 'px'; const bg = el.querySelector('.bgsvg'); if (bg) { bg.innerHTML = frameSVG(o.style, o.w, o.h, o); bg.dataset.key = ''; } }
    }
  }
}

function fillImage(el, o) {
  el.style.opacity = o.opacity ?? 1;
  el.dataset.frame = o.frame || 'none';
  renderPicture(el, o);
}

// ---------- Таблица ----------
function cellStyle(o, r, c, cell) {
  const st = {};
  const b = o.border || {};
  const bw = (b.width ?? 1.5) + 'px ' + (b.style || 'solid') + ' ' + (b.color || '#4a4458');
  const nr = o.rows, nc = o.cols;
  const none = 'none';
  const sides = { top: none, right: none, bottom: none, left: none };
  if (b.inner !== false) {
    if (r > 0) sides.top = bw; if (r < nr - 1) sides.bottom = bw; if (c > 0) sides.left = bw; if (c < nc - 1) sides.right = bw;
  }
  if (b.outer !== false) {
    if (r === 0) sides.top = bw; if (r + (cell.span ? cell.span[0] - 1 : 0) === nr - 1) sides.bottom = bw;
    if (c === 0) sides.left = bw; if (c + (cell.span ? cell.span[1] - 1 : 0) === nc - 1) sides.right = bw;
  }
  if (cell.borders) Object.entries(cell.borders).forEach(([k, v]) => { sides[k] = v ? bw : none; });
  Object.entries(sides).forEach(([k, v]) => { st['border' + k[0].toUpperCase() + k.slice(1)] = v; });
  let fill = cell.fill;
  if (!fill && o.headerRow && r === 0) fill = o.headerFill;
  if (!fill && o.zebra && r > 0 && r % 2 === 0) fill = o.zebra;
  if (fill) st.backgroundColor = fill;
  if (cell.hatch) { const hc = cell.hatchColor || b.color || '#4a4458'; st.backgroundImage = `repeating-linear-gradient(45deg, transparent 0 5px, ${hc}66 5px 6.5px)`; }
  st.textAlign = cell.align || (o.headerRow && r === 0 ? 'center' : 'left');
  st.verticalAlign = cell.valign || 'middle';
  if (o.headerRow && r === 0) st.fontWeight = '700';
  return st;
}

export function fillTable(el, o, ctx) {
  let wrap = el.querySelector(':scope > .tbwrap');
  if (!wrap) { wrap = h('div', { class: 'tbwrap' }); el.innerHTML = ''; el.append(wrap); }
  const editing = el.querySelector('.tx-in[data-editing="1"]');
  const key = JSON.stringify([o.colW, o.rowH, o.border, o.headerRow, o.headerFill, o.zebra, o.font, o.size, o.color, o.pad, o.radius, o.cells.map((r) => r.map((c) => [c.fill, c.hatch, c.align, c.valign, c.span, c.hidden, c.borders, c.hatchColor]))]);
  const htmlKey = o.cells.map((r) => r.map((c) => c.html || '').join('\u0001')).join('\u0002');
  if (editing && wrap.dataset.key === key) { el.style.width = tableWidth(o) + 'px'; return; }
  if (wrap.dataset.key === key && wrap.dataset.html === htmlKey) { el.style.width = tableWidth(o) + 'px'; return; }
  wrap.dataset.key = key; wrap.dataset.html = htmlKey;
  const tbl = h('table', { class: 'tb' });
  tbl.style.cssText = `font-family:${fontStack(o.font)};font-size:${o.size}px;color:${o.color};border-radius:${o.radius || 0}px`;
  tbl.append(h('colgroup', o.colW.map((w) => h('col', { style: { width: w + 'px' } }))));
  const tb = h('tbody');
  o.cells.forEach((row, r) => {
    const tr = h('tr', { style: { height: o.rowH[r] + 'px' } });
    row.forEach((cell, c) => {
      if (cell.hidden) return;
      const td = h('td', { dataset: { r, c } });
      if (cell.span) { if (cell.span[0] > 1) td.rowSpan = cell.span[0]; if (cell.span[1] > 1) td.colSpan = cell.span[1]; }
      Object.assign(td.style, cellStyle(o, r, c, cell), { padding: (o.pad ?? 7) + 'px' });
      const inn = h('div', { class: 'tx-in', dataset: { cell: r + ',' + c } });
      inn.innerHTML = cell.html || '';
      td.append(inn); tr.append(td);
    });
    tb.append(tr);
  });
  tbl.append(tb);
  wrap.replaceChildren(tbl);
  el.style.width = tableWidth(o) + 'px';
}

export function measureTable(el, o) {
  const tbl = el.querySelector('table'); if (!tbl) return;
  const rows = [...tbl.tBodies[0].rows];
  let changed = false;
  rows.forEach((tr, i) => { const hh = Math.ceil(tr.getBoundingClientRect().height / (el.__scale || 1)); /* fallback ниже */ });
  // реальные высоты строк (без учёта масштаба) через offsetHeight
  rows.forEach((tr, i) => { const hh = tr.offsetHeight; if (hh > o.rowH[i] + 0.5) { o.rowH[i] = hh; changed = true; } });
  o.h = tbl.offsetHeight || tableHeight(o);
  return changed;
}

// ---------- Стрелки и связи ----------
export function anchorPoint(o, end, other, ctx) {
  if (end.id && ctx.getObj) {
    const t = ctx.getObj(end.id);
    if (t) {
      const [w, hh] = objSize(t); const cx = t.x + w / 2, cy = t.y + hh / 2;
      const side = end.side && end.side !== 'auto' ? end.side : (() => {
        const dx = other.x - cx, dy = other.y - cy;
        return Math.abs(dx) * hh > Math.abs(dy) * w ? (dx > 0 ? 'r' : 'l') : (dy > 0 ? 'b' : 't');
      })();
      let p = { r: [t.x + w, cy], l: [t.x, cy], t: [cx, t.y], b: [cx, t.y + hh] }[side];
      if (t.rot) { const a = (t.rot * Math.PI) / 180, dx = p[0] - cx, dy = p[1] - cy; p = [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)]; }
      return { x: p[0], y: p[1], side };
    }
  }
  return { x: end.x, y: end.y, side: null };
}

// Старые стрелки были прикреплены к элементам — превращаем их в свободные, не меняя вид
export function freeConnector(o, ctx = {}) {
  if (!o.a.id && !o.b.id && o.mode !== 'curve') return;
  const target = (e) => (e.id && ctx.getObj ? ctx.getObj(e.id) : null);
  const rough = (e) => { const c = target(e); if (!c) return e; const [w, hh] = objSize(c); return { x: c.x + w / 2, y: c.y + hh / 2 }; };
  const A = anchorPoint(o, o.a, rough(o.b), ctx), B = anchorPoint(o, o.b, rough(o.a), ctx);
  if (o.mode === 'curve') {
    const dirOf = (s) => ({ r: [1, 0], l: [-1, 0], t: [0, -1], b: [0, 1] }[s]);
    const k = Math.max(40, dist([A.x, A.y], [B.x, B.y]) * 0.4);
    const da = A.side ? dirOf(A.side) : [Math.sign(B.x - A.x) || 1, 0], db = B.side ? dirOf(B.side) : [-(Math.sign(B.x - A.x) || 1), 0];
    const seg = [A, { x: A.x + da[0] * k, y: A.y + da[1] * k }, { x: B.x + db[0] * k, y: B.y + db[1] * k }, B];
    o.mid = [bez(seg, 0.3), bez(seg, 0.7)]; o.mode = 'smooth';
  }
  o.a = { x: A.x, y: A.y }; o.b = { x: B.x, y: B.y };
}
const bez = ([p0, c1, c2, p1], t) => { const u = 1 - t; const f = (k) => u * u * u * p0[k] + 3 * u * u * t * c1[k] + 3 * u * t * t * c2[k] + t * t * t * p1[k]; return { x: f('x'), y: f('y') }; };

// Двигает все точки стрелки, беря исходные из from
export function mapConnector(o, from, f) {
  const pt = (p) => { const [x, y] = f(p.x, p.y); return { x, y }; };
  o.a = pt(from.a); o.b = pt(from.b); o.mid = (from.mid || []).map(pt);
}

export function connectorGeom(o, ctx = {}) {
  const nodes = [o.a, ...(o.mode === 'elbow' ? [] : o.mid || []), o.b].map((p) => ({ x: p.x, y: p.y }));
  const A = nodes[0], B = nodes[nodes.length - 1];
  const q = (v) => Math.round(v * 10) / 10;
  let pts, dFn, mids = [], before, after;
  if (o.mode === 'elbow') {
    if (Math.abs(B.x - A.x) >= Math.abs(B.y - A.y)) { const mx = (A.x + B.x) / 2; pts = [[A.x, A.y], [mx, A.y], [mx, B.y], [B.x, B.y]]; }
    else { const my = (A.y + B.y) / 2; pts = [[A.x, A.y], [A.x, my], [B.x, my], [B.x, B.y]]; }
  } else {
    // плавная кривая через все точки (или ломаная)
    const k = o.mode === 'straight' ? 0 : 1 / 6;
    const segs = nodes.slice(0, -1).map((p1, i) => {
      const p2 = nodes[i + 1], p0 = nodes[i - 1] || p1, p3 = nodes[i + 2] || p2;
      return k ? [p1, { x: p1.x + (p2.x - p0.x) * k, y: p1.y + (p2.y - p0.y) * k }, { x: p2.x - (p3.x - p1.x) * k, y: p2.y - (p3.y - p1.y) * k }, p2]
        : [p1, { x: p1.x + (p2.x - p1.x) / 3, y: p1.y + (p2.y - p1.y) / 3 }, { x: p2.x - (p2.x - p1.x) / 3, y: p2.y - (p2.y - p1.y) / 3 }, p2];
    });
    mids = segs.map((s) => bez(s, 0.5));
    pts = [[A.x, A.y]];
    segs.forEach((s) => { for (let i = 1; i <= 16; i++) { const p = bez(s, i / 16); pts.push([p.x, p.y]); } });
    dFn = (ox, oy) => `M${q(A.x - ox)} ${q(A.y - oy)}` + segs.map((s) => 'C' + s.slice(1).map((p) => `${q(p.x - ox)} ${q(p.y - oy)}`).join(' ')).join('');
    before = segs[0]; after = segs[segs.length - 1];
  }
  if (!dFn) dFn = (ox, oy) => 'M' + pts.map((p) => q(p[0] - ox) + ' ' + q(p[1] - oy)).join('L');
  // направление наконечников — по касательной к линии
  const last = pts[pts.length - 1], first = pts[0];
  let prev = pts[pts.length - 2], nxt = pts[1];
  if (after && dist([after[2].x, after[2].y], last) > 0.5) prev = [after[2].x, after[2].y];
  if (before && dist([before[1].x, before[1].y], first) > 0.5) nxt = [before[1].x, before[1].y];
  const angB = Math.atan2(last[1] - prev[1], last[0] - prev[0]), angA = Math.atan2(first[1] - nxt[1], first[0] - nxt[0]);
  return { A, B, nodes, mids, pts, dFn, angA, angB };
}

function fillConnector(el, o, ctx) {
  freeConnector(o, ctx);
  const g = connectorGeom(o, ctx);
  const m = 24 + o.sw * 3;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  g.pts.forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
  x0 -= m; y0 -= m; x1 += m; y1 += m;
  el.style.left = x0 + 'px'; el.style.top = y0 + 'px'; el.style.width = (x1 - x0) + 'px'; el.style.height = (y1 - y0) + 'px'; el.style.transform = '';
  const sz = Math.max(10, o.sw * 4);
  const hs = (kind, x, y, ang) => { const hp = arrowHeadPath(kind, x - x0, y - y0, ang, sz); return hp ? `<path d="${hp.d}" fill="${hp.fill ? o.stroke : 'none'}" stroke="${o.stroke}" stroke-width="${o.sw}" stroke-linejoin="round" stroke-linecap="round"/>` : ''; };
  // линия сдвинута в локальные координаты
  const shifted = g.dFn(x0, y0);
  el.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="${x1 - x0}" height="${y1 - y0}" style="overflow:visible"><path d="${shifted}" fill="none" stroke="${o.stroke}" stroke-width="${o.sw}" stroke-linecap="round" stroke-linejoin="round"${o.dash ? ` stroke-dasharray="${dashArray(o.dash, o.sw)}"` : ''}/>${hs(o.head, g.B.x, g.B.y, g.angB)}${hs(o.tail, g.A.x, g.A.y, g.angA)}</svg>`;
  o._geom = g;
}

// ---------- Лист доски ----------
function fillSheet(el, o, ctx) {
  const paper = o.bg ? paperOf(o.bg) : ctx.paperStyle ? ctx.paperStyle() : {};
  Object.assign(el.style, paper);
  el.dataset.n = o.n;
  let lab = el.querySelector('.sheet-label');
  if (!lab) { lab = h('div', { class: 'sheet-label' }); el.append(lab); }
  lab.textContent = 'Лист ' + o.n + ' · ' + (o.from ? o.from : (o.format || 'A4'));
}

// ---------- Габариты и попадание ----------
export function rotPt(px, py, cx, cy, deg) {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), dx = px - cx, dy = py - cy;
  return [cx + dx * c - dy * s, cy + dx * s + dy * c];
}

export function objBBox(o, ctx = {}) {
  if (o.type === 'stroke') return strokeBBox(o);
  if (o.type === 'connector') {
    const g = o._geom || connectorGeom(o, ctx);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    g.pts.forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  const [w, hh] = objSize(o);
  if (!o.rot) return { x: o.x, y: o.y, w, h: hh };
  const cx = o.x + w / 2, cy = o.y + hh / 2;
  const cs = [[o.x, o.y], [o.x + w, o.y], [o.x + w, o.y + hh], [o.x, o.y + hh]].map((p) => rotPt(p[0], p[1], cx, cy, o.rot));
  const xs = cs.map((p) => p[0]), ys = cs.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  return { x: x0, y: y0, w: Math.max(...xs) - x0, h: Math.max(...ys) - y0 };
}

export function hitObj(o, x, y, tol, ctx = {}) {
  if (o.type === 'stroke') return strokeHit(o, x, y, tol);
  if (o.type === 'sheet') return false;
  if (o.type === 'connector') {
    const g = o._geom || connectorGeom(o, ctx);
    for (let i = 0; i < g.pts.length - 1; i++) if (segDist(x, y, g.pts[i], g.pts[i + 1]) <= Math.max(tol, o.sw / 2 + 4)) return true;
    return false;
  }
  const [w, hh] = objSize(o);
  const cx = o.x + w / 2, cy = o.y + hh / 2;
  const [lx, ly] = o.rot ? rotPt(x, y, cx, cy, -o.rot) : [x, y];
  if (o.type === 'shape' || o.type === 'frame' || o.type === 'banner') {
    // у незакрашенных фигур — попадание по контуру, у закрашенных/рамок с текстом — по площади
  }
  return lx >= o.x - tol && lx <= o.x + w + tol && ly >= o.y - tol && ly <= o.y + hh + tol;
}

function segDist(px, py, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - a[0]) * dx + (py - a[1]) * dy) / l2 : 0; t = clamp(t, 0, 1);
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
}

// ---------- Штрихи ----------
export const INK = {
  pen: { name: 'Ручка', size: 3, op: 1, min: 1, max: 24 },
  pencil: { name: 'Карандаш', size: 3, op: 0.85, min: 1, max: 24 },
  gel: { name: 'Гелевая', size: 2.2, op: 1, min: 0.8, max: 16 },
  fountain: { name: 'Перьевая', size: 5, op: 1, min: 2, max: 28, vary: true },
  marker: { name: 'Маркер', size: 20, op: 0.5, min: 6, max: 60 },
  brush: { name: 'Кисть', size: 12, op: 0.92, min: 3, max: 60, vary: true },
};

export function strokeBBox(o) {
  if (o._bb) return o._bb;
  const p = o.pts; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < p.length; i += 2) { if (p[i] < x0) x0 = p[i]; if (p[i] > x1) x1 = p[i]; if (p[i + 1] < y0) y0 = p[i + 1]; if (p[i + 1] > y1) y1 = p[i + 1]; }
  const r = (o.size || 3) / 2 + 1;
  const bb = { x: x0 - r, y: y0 - r, w: x1 - x0 + 2 * r, h: y1 - y0 + 2 * r };
  Object.defineProperty(o, '_bb', { value: bb, writable: true, configurable: true, enumerable: false });
  return bb;
}
export function invalidate(o) { if (o._bb) o._bb = null; }

export function strokeHit(o, x, y, tol) {
  const bb = strokeBBox(o);
  const t = tol + (o.size || 3) / 2;
  if (x < bb.x - t || x > bb.x + bb.w + t || y < bb.y - t || y > bb.y + bb.h + t) return false;
  const p = o.pts;
  if (p.length === 2) return Math.hypot(x - p[0], y - p[1]) <= t;
  for (let i = 0; i < p.length - 2; i += 2) if (segDist(x, y, [p[i], p[i + 1]], [p[i + 2], p[i + 3]]) <= t) return true;
  return false;
}

const r1 = (n) => Math.round(n * 10) / 10;
export function smoothD(p) {
  const n = p.length / 2;
  if (n === 0) return 'M0 0';
  if (n === 1) return `M${r1(p[0])} ${r1(p[1])}h.01`;
  if (n === 2) return `M${r1(p[0])} ${r1(p[1])}L${r1(p[2])} ${r1(p[3])}`;
  let d = `M${r1(p[0])} ${r1(p[1])}`;
  for (let i = 1; i < n - 1; i++) d += `Q${r1(p[2 * i])} ${r1(p[2 * i + 1])} ${r1((p[2 * i] + p[2 * i + 2]) / 2)} ${r1((p[2 * i + 1] + p[2 * i + 3]) / 2)}`;
  return d + `L${r1(p[2 * n - 2])} ${r1(p[2 * n - 1])}`;
}

export function variableOutlineD(p, ws, size) {
  const n = p.length / 2;
  if (n === 0) return 'M0 0';
  if (n < 2) { const r = (size * (ws && ws[0] || 1)) / 2; return `M${r1(p[0] - r)} ${r1(p[1])}a${r1(r)} ${r1(r)} 0 1 0 ${r1(2 * r)} 0a${r1(r)} ${r1(r)} 0 1 0 ${r1(-2 * r)} 0Z`; }
  const L = [], R = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    let tx = p[2 * b] - p[2 * a], ty = p[2 * b + 1] - p[2 * a + 1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    const r = (size * (ws ? ws[i] : 1)) / 2;
    L.push([p[2 * i] - ty * r, p[2 * i + 1] + tx * r]); R.push([p[2 * i] + ty * r, p[2 * i + 1] - tx * r]);
  }
  const poly = [...L];
  // круглый конец
  const e = n - 1, re = (size * (ws ? ws[e] : 1)) / 2;
  const ea = Math.atan2(p[2 * e + 1] - p[2 * e - 1], p[2 * e] - p[2 * e - 2]);
  for (let k = 1; k < 6; k++) { const a = ea - Math.PI / 2 + (k / 6) * Math.PI; poly.push([p[2 * e] + Math.cos(a + 0) * re * 1, p[2 * e + 1] + Math.sin(a) * re]); }
  for (let i = n - 1; i >= 0; i--) poly.push(R[i]);
  const rs = (size * (ws ? ws[0] : 1)) / 2, sa = Math.atan2(p[3] - p[1], p[2] - p[0]);
  for (let k = 1; k < 6; k++) { const a = sa + Math.PI / 2 + (k / 6) * Math.PI; poly.push([p[0] + Math.cos(a) * rs, p[1] + Math.sin(a) * rs]); }
  let d = `M${r1((poly[0][0] + poly[poly.length - 1][0]) / 2)} ${r1((poly[0][1] + poly[poly.length - 1][1]) / 2)}`;
  for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; d += `Q${r1(a[0])} ${r1(a[1])} ${r1((a[0] + b[0]) / 2)} ${r1((a[1] + b[1]) / 2)}`; }
  return d + 'Z';
}

const SVGNS = 'http://www.w3.org/2000/svg';
export function strokeEl(o) {
  const path = document.createElementNS(SVGNS, 'path');
  path.dataset.id = o.id;
  updateStrokeEl(path, o);
  return path;
}
export function updateStrokeEl(path, o) {
  const T = INK[o.tool] || INK.pen;
  const vary = T.vary && o.ws;
  path.setAttribute('class', 'stroke s-' + o.tool);
  if (vary) {
    path.setAttribute('d', variableOutlineD(o.pts, o.ws, o.size));
    path.setAttribute('fill', o.color); path.setAttribute('stroke', 'none');
    path.setAttribute('fill-opacity', o.op ?? T.op);
  } else {
    path.setAttribute('d', smoothD(o.pts));
    path.setAttribute('fill', 'none'); path.setAttribute('stroke', o.color);
    path.setAttribute('stroke-width', o.size);
    path.setAttribute('stroke-linecap', o.tool === 'marker' ? 'square' : 'round');
    path.setAttribute('stroke-linejoin', 'round');
    path.setAttribute('stroke-opacity', o.op ?? T.op);
    if (o.dash) path.setAttribute('stroke-dasharray', o.dash); else path.removeAttribute('stroke-dasharray');
  }
  if (o.tool === 'pencil') path.setAttribute('filter', 'url(#kf-pencil)'); else path.removeAttribute('filter');
  if (o.tool === 'marker') path.style.mixBlendMode = 'multiply'; else path.style.mixBlendMode = '';
}

// ---------- Живая неделя расписания ----------
function fillSchedule(el, o) {
  const ws = o.week === 'current' || !o.week ? PL.weekKey(PL.today()) : o.week;
  el.style.fontFamily = fontStack(o.font || DEFAULT_TEXT_FONT);
  el.style.fontSize = (o.size || 17) + 'px';
  el.style.color = o.color || '#2f2a3d';
  const t = PL.today();
  let html = '<div class="psw"><div class="psw-h">🗓 ' + escH(PL.fmtDate(ws) + ' – ' + PL.fmtDate(PL.addDays(ws, 6))) + '</div><div class="psw-g">';
  for (let i = 0; i < 7; i++) {
    const d = PL.addDays(ws, i);
    const evs = PL.eventsOn(d);
    html += `<div class="psw-d${d === t ? ' today' : ''}"><div class="psw-dn">${PL.WD[i]} <b>${PL.parseDk(d).getDate()}</b></div>`;
    evs.forEach((e) => {
      const tg = (e.tags || []).map((id) => PL.get(id)).filter(Boolean).map((x) => `<span class="ev-tag sm" style="--t:${x.color}">${escH(x.name)}</span>`).join('');
      html += `<div class="psw-e" style="--c:${e.color}"><i>${PL.fmtTime(e.start)}</i><span>${tg}${e.icon ? escH(e.icon) + ' ' : ''}${escH(e.title)}</span></div>`;
    });
    PL.tasksOn(d).forEach(({ it }) => { html += `<div class="psw-t${it.done ? ' done' : ''}">☐ ${escH(it.text)}</div>`; });
    html += '</div>';
  }
  el.innerHTML = html + '</div></div>';
  const fit = () => { const hh = el.offsetHeight; if (hh) o.h = hh; };
  if (el.isConnected) fit(); else requestAnimationFrame(() => el.isConnected && fit());
}
