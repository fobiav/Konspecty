// Вид страницы: слои (рисунок под / объекты / рисунок над), фон бумаги, переплёт
import { h, pageSize } from './util.js';
import { paperStyle, tornPolygon, ruleGrid } from './paper.js';
import { renderObj, fillEl, strokeEl, updateStrokeEl, measureText, measureTable } from './objects.js';
import { svgDataURI } from './themes.js';
import { mix } from './util.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const mkSvg = (cls) => { const s = document.createElementNS(SVGNS, 'svg'); s.setAttribute('class', 'ink ' + cls); s.setAttribute('width', '1'); s.setAttribute('height', '1'); s.style.overflow = 'visible'; return s; };

function bindingBackground(kind, color) {
  const dark = mix(color, '#000000', 0.35);
  if (kind === 'spiral') {
    let s = ''; for (let y = 20; y < 1500; y += 26) s += `<rect x="2" y="${y}" width="26" height="8" rx="4" fill="#f5f1fa" stroke="#8d84a0" stroke-width="1.5"/><ellipse cx="9" cy="${y + 4}" rx="4.5" ry="3" fill="#00000030"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="1500">${s}</svg>`;
  }
  if (kind === 'disc') {
    let s = ''; for (let y = 16; y < 1500; y += 34) s += `<path d="M0 ${y} h18 a10 10 0 0 1 0 20 h-18z" fill="${mix(color, '#ffffff', 0.2)}" stroke="${dark}" stroke-opacity=".5"/><circle cx="18" cy="${y + 10}" r="4.5" fill="${dark}" fill-opacity=".4"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="34" height="1500">${s}</svg>`;
  }
  return null;
}

export class PageView {
  constructor(ed, page, rect) {
    this.ed = ed; this.page = page; this.rect = rect; this.els = new Map();
    const nb = ed.nb;
    this.inf = nb.kind === 'infinite' || nb.kind === 'board';
    this.el = h('div', { class: 'pg' + (this.inf ? ' pg-inf' : '') + (nb.bg.torn ? ' torn' : ''), dataset: { page: page.id } });
    this.under = mkSvg('ink0');
    this.layer = h('div', { class: 'objs' });
    this.over = mkSvg('ink1');
    this.live = mkSvg('ink-live');
    this.selLayer = h('div', { class: 'sellayer' });
    this.el.append(this.under, this.layer, this.over, this.live, this.selLayer);
    this.decor = null;
    this.place(rect);
    this.build();
  }

  place(rect) {
    this.rect = rect;
    const e = this.el;
    e.style.left = rect.x + 'px'; e.style.top = rect.y + 'px';
    if (!this.inf) {
      e.style.width = rect.w + 'px'; e.style.height = rect.h + 'px';
      Object.assign(e.style, paperStyle(this.ed.nb.bg));
      if (this.ed.nb.bg.torn) { e.style.clipPath = tornPolygon(rect.w, rect.h, 7, 7); }
      this.updateDecor();
    }
  }

  updateDecor() {
    const nb = this.ed.nb, bg = nb.bg;
    if (this.decor) this.decor.remove();
    this.decor = null;
    if (this.inf) return;
    const d = h('div', { class: 'pg-decor' });
    if (bg.holes) { [0.17, 0.5, 0.83].forEach((f) => d.append(h('i', { class: 'hole', style: { top: (this.rect.h * f) + 'px' } }))); }
    if (!this.ed.spread && nb.cover && nb.cover.binding && nb.cover.binding !== 'none' && nb.cover.binding !== 'sewn') {
      const svg = bindingBackground(nb.cover.binding, nb.cover.color);
      if (svg) d.append(h('div', { class: 'bind', style: { backgroundImage: `url("${svgDataURI(svg)}")`, width: (nb.cover.binding === 'disc' ? 34 : 30) + 'px' } }));
    }
    this.decor = d;
    this.el.append(d);
  }

  build() {
    this.els.clear();
    this.under.replaceChildren(); this.layer.replaceChildren(); this.over.replaceChildren();
    for (const o of this.page.objects) this.add(o);
    this.afterBuild();
  }
  afterBuild() { requestAnimationFrame(() => this.measureAll()); }

  ctx() { return this.ed.objCtx(this.page); }

  add(o) {
    let el;
    if (o.type === 'stroke') {
      el = strokeEl(o);
      (o.layer === 0 ? this.under : this.over).append(el);
    } else {
      el = renderObj(o, this.ctx());
      this.layer.append(el);
      if (o.type === 'sheet') this.layer.prepend(el);
    }
    this.els.set(o.id, el);
    return el;
  }
  update(o) {
    const el = this.els.get(o.id);
    if (!el) return this.add(o);
    if (o.type === 'stroke') { updateStrokeEl(el, o); const want = o.layer === 0 ? this.under : this.over; if (el.parentNode !== want) want.append(el); }
    else { fillEl(el, o, this.ctx()); }
    return el;
  }
  remove(id) { const el = this.els.get(id); if (el) el.remove(); this.els.delete(id); }

  rebuildOrder() {
    const sheets = [];
    for (const o of this.page.objects) {
      const el = this.els.get(o.id); if (!el) continue;
      if (o.type === 'stroke') (o.layer === 0 ? this.under : this.over).append(el);
      else if (o.type === 'sheet') sheets.push(el); else this.layer.append(el);
    }
    sheets.reverse().forEach((s) => this.layer.prepend(s));
  }

  measureAll() {
    let changed = false;
    for (const o of this.page.objects) {
      const el = this.els.get(o.id); if (!el) continue;
      if (o.type === 'text' || o.type === 'frame' || o.type === 'banner') { const before = o.h; measureText(el, o); if (o.h !== before) changed = true; }
      else if (o.type === 'table') { const before = o.h; measureTable(el, o); if (o.h !== before) changed = true; }
    }
    // связи зависят от размеров объектов
    for (const o of this.page.objects) if (o.type === 'connector') this.update(o);
    return changed;
  }

  // обновить связи, привязанные к объекту
  updateConnectorsFor(ids) {
    for (const o of this.page.objects) if (o.type === 'connector' && ((o.a.id && ids.has(o.a.id)) || (o.b.id && ids.has(o.b.id)))) this.update(o);
  }

  destroy() { this.el.remove(); this.els.clear(); }
}

// ---------- Статическая отрисовка (миниатюры, печать) ----------
// region: {x,y,w,h} — какая часть мира попадёт на лист; out: {w,h} размер листа
export function buildStatic(nb, page, { region = null, filter = null, paper = true, scale = 1 } = {}) {
  const isInf = nb.kind === 'infinite' || nb.kind === 'board';
  let [pw, ph] = pageSize(nb.format, nb.orient);
  const reg = region || (isInf ? { x: 0, y: 0, w: pw, h: ph } : { x: 0, y: 0, w: pw, h: ph });
  const root = h('div', { class: 'static-pg', style: { width: reg.w * scale + 'px', height: reg.h * scale + 'px' } });
  const inner = h('div', { class: 'static-in', style: { width: reg.w + 'px', height: reg.h + 'px', zoom: String(scale) } });
  if (paper) Object.assign(inner.style, paperStyle(nb.bg));
  const world = h('div', { class: 'static-world', style: { transform: `translate(${-reg.x}px, ${-reg.y}px)` } });
  const under = mkSvg('ink0'), layer = h('div', { class: 'objs' }), over = mkSvg('ink1');
  world.append(under, layer, over);
  const byId = new Map(page.objects.map((o) => [o.id, o]));
  const ctx = { getObj: (id) => byId.get(id), paperStyle: () => paperStyle(nb.bg), ruleGrid: () => ruleGrid(nb.bg) };
  const objs = filter ? page.objects.filter(filter) : page.objects;
  for (const o of objs) {
    if (o.type === 'stroke') { (o.layer === 0 ? under : over).append(strokeEl(o)); }
    else if (o.type === 'sheet') continue;
    else { const el = renderObj(o, ctx); layer.append(el); }
  }
  inner.append(world); root.append(inner);
  return root;
}
