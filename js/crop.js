// Картинки: обрезка по фигурам, контур и окно кадрирования.
// Сама картинка не меняется: фигура, приближение и положение кадра хранятся в объекте.
import { h, uid, clamp, openDialog, loadImage } from './util.js';
import { slider } from './ui.js';
import { assets } from './db.js';

export const CROP_SHAPES = [
  { id: 'none', name: 'Без обрезки', rounded: true },
  { id: 'round-square', name: 'Скруглённый квадрат', square: true, rounded: true },
  { id: 'square', name: 'Квадрат', square: true, rounded: true },
  { id: 'round-rect', name: 'Скруглённый прямоугольник', rounded: true },
  { id: 'circle', name: 'Круг', square: true },
  { id: 'oval', name: 'Овал' },
  { id: 'arch', name: 'Арка' },
  { id: 'heart', name: 'Сердце', square: true },
  { id: 'star', name: 'Звезда', square: true },
  { id: 'hexagon', name: 'Шестиугольник', square: true },
  { id: 'flower', name: 'Цветок', square: true },
];
export const cropShape = (id) => CROP_SHAPES.find((s) => s.id === id) || CROP_SHAPES[0];

// Контур фигуры в пикселях объекта: по нему и обрезаем, и рисуем обводку
export function shapePath(id, w, hh, radius = 0) {
  const X = (v) => +(v * w).toFixed(2), Y = (v) => +(v * hh).toFixed(2);
  const P = (x, y) => X(x) + ' ' + Y(y);
  switch (id) {
    case 'circle': case 'oval': return `M0 ${Y(0.5)}A${X(0.5)} ${Y(0.5)} 0 1 1 ${w} ${Y(0.5)}A${X(0.5)} ${Y(0.5)} 0 1 1 0 ${Y(0.5)}Z`;
    case 'arch': return `M0 ${hh}V${Y(0.42)}C0 ${Y(0.19)} ${P(0.22, 0)} ${P(0.5, 0)}S${w} ${Y(0.19)} ${w} ${Y(0.42)}V${hh}Z`;
    case 'heart': return `M${P(0.5, 0.96)}C${P(0.1, 0.68)} ${P(0, 0.48)} ${P(0, 0.3)}C${P(0, 0.13)} ${P(0.13, 0.04)} ${P(0.27, 0.04)}C${P(0.38, 0.04)} ${P(0.46, 0.1)} ${P(0.5, 0.19)}C${P(0.54, 0.1)} ${P(0.62, 0.04)} ${P(0.73, 0.04)}C${P(0.87, 0.04)} ${P(1, 0.13)} ${P(1, 0.3)}C${P(1, 0.48)} ${P(0.9, 0.68)} ${P(0.5, 0.96)}Z`;
    case 'star': return 'M' + Array.from({ length: 10 }, (_, i) => { const a = (i * Math.PI) / 5 - Math.PI / 2, r = i % 2 ? 0.25 : 0.52; return P(0.5 + r * Math.cos(a), 0.53 + r * Math.sin(a)); }).join('L') + 'Z';
    case 'hexagon': return `M${P(0.25, 0.03)}L${P(0.75, 0.03)}L${P(1, 0.5)}L${P(0.75, 0.97)}L${P(0.25, 0.97)}L${P(0, 0.5)}Z`;
    case 'flower': { // шесть лепестков одним контуром
      const pt = (i) => { const a = ((i + 0.5) * Math.PI) / 3 - Math.PI / 2; return P(0.5 + 0.396 * Math.cos(a), 0.5 + 0.396 * Math.sin(a)); };
      return 'M' + pt(-1) + Array.from({ length: 6 }, (_, i) => `A${X(0.205)} ${Y(0.205)} 0 0 1 ${pt(i)}`).join('') + 'Z';
    }
    default: {
      const r = clamp(radius || 0, 0, Math.min(w, hh) / 2);
      if (!r) return `M0 0H${w}V${hh}H0Z`;
      return `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${hh - r}A${r} ${r} 0 0 1 ${w - r} ${hh}H${r}A${r} ${r} 0 0 1 0 ${hh - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`;
    }
  }
}

export const dashArray = (dash, sw) => (dash === 'dash' ? `${sw * 3} ${sw * 2}` : dash === 'dot' ? `0.1 ${sw * 2.2}` : '');

// Где лежит картинка внутри рамки w×h
function fit(w, hh, nw, nh, zoom, px, py) {
  const k = Math.max(w / nw, hh / nh) * (zoom || 1);
  const iw = nw * k, ih = nh * k;
  return { x: ((w - iw) * (px ?? 50)) / 100, y: ((hh - ih) * (py ?? 50)) / 100, w: iw, h: ih };
}

const sizes = new Map(); // настоящие размеры картинок
const NS = 'http://www.w3.org/2000/svg';
const set = (el, attrs) => Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));

function draw(el, o) {
  const svg = el.querySelector(':scope > svg.pic');
  const [clip, image, line] = [svg.querySelector('clipPath path'), svg.querySelector('image'), svg.lastChild];
  const d = shapePath(o.clip, o.w, o.h, o.radius);
  set(svg, { width: '100%', height: '100%', viewBox: `0 0 ${o.w} ${o.h}`, preserveAspectRatio: 'none' });
  clip.setAttribute('d', d);
  const n = sizes.get(o.asset);
  const r = n ? fit(o.w, o.h, n.w, n.h, o.zoom, o.px, o.py) : { x: 0, y: 0, w: o.w, h: o.h };
  set(image, { x: r.x, y: r.y, width: r.w, height: r.h, preserveAspectRatio: n ? 'none' : 'xMidYMid slice' });
  const on = o.sw > 0 && o.stroke && o.stroke !== 'none';
  set(line, { d, fill: 'none', stroke: on ? o.stroke : 'none', 'stroke-width': on ? o.sw : 0, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'stroke-dasharray': on ? dashArray(o.dash, o.sw) : '' });
}

export function renderPicture(el, o) {
  if (!el.querySelector(':scope > svg.pic')) {
    const cid = 'kc-' + uid();
    el.innerHTML = `<svg xmlns="${NS}" class="pic"><defs><clipPath id="${cid}"><path/></clipPath></defs><image clip-path="url(#${cid})"/><path/></svg>`;
  }
  draw(el, o);
  const image = el.querySelector('image');
  assets.url(o.asset).then(async (u) => {
    if (!u) return;
    if (image.getAttribute('href') !== u) image.setAttribute('href', u);
    if (!sizes.has(o.asset)) { try { const im = await loadImage(u); sizes.set(o.asset, { w: im.width, h: im.height }); } catch (_) { return; } }
    draw(el, el.__o);
  });
}

function thumb(id) {
  const wide = id === 'none' || id === 'round-rect' || id === 'oval';
  const hh = wide ? 20 : 28;
  return h('span', { class: 'cropthumb', html: `<svg viewBox="0 0 28 ${hh}" width="28" height="${hh}"><path d="${shapePath(id, 28, hh, id === 'round-square' || id === 'round-rect' ? 8 : 0)}" fill="currentColor"/></svg>` });
}

// Окно кадрирования: картинку двигают пальцем или мышью, приближают щипком, колесом или ползунком
export async function cropDialog(o, onDone) {
  const url = await assets.url(o.asset); const im = await loadImage(url);
  const st = { clip: o.clip || 'none', radius: o.radius || 0, zoom: o.zoom || 1, px: o.px ?? 50, py: o.py ?? 50, w: o.w, h: o.h };
  const CW = Math.min(520, innerWidth - 70), CH = Math.round(Math.min(380, innerHeight * 0.42));
  const dpr = Math.min(2, devicePixelRatio || 1);
  const cv = h('canvas', { class: 'cropcv', width: Math.round(CW * dpr), height: Math.round(CH * dpr), style: { width: CW + 'px', height: CH + 'px' } });
  const cx = cv.getContext('2d');
  const view = () => { const s = Math.min((CW - 24) / st.w, (CH - 24) / st.h); return { s, x: (CW - st.w * s) / 2, y: (CH - st.h * s) / 2 }; };
  const paint = () => {
    const v = view(); const r = fit(st.w, st.h, im.width, im.height, st.zoom, st.px, st.py);
    const path = new Path2D(shapePath(st.clip, st.w, st.h, st.radius));
    cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, CW, CH);
    cx.translate(v.x, v.y); cx.scale(v.s, v.s);
    cx.globalAlpha = 0.25; cx.drawImage(im, r.x, r.y, r.w, r.h); cx.globalAlpha = 1; // то, что отрежется
    cx.save(); cx.clip(path); cx.drawImage(im, r.x, r.y, r.w, r.h); cx.restore();
    cx.lineWidth = 2 / v.s; cx.setLineDash([6 / v.s, 4 / v.s]); cx.strokeStyle = '#8e6fc7'; cx.stroke(path); cx.setLineDash([]);
  };

  const shapes = h('div', { class: 'cropgrid' });
  const sliders = h('div');
  let zoomInput = null;
  const setZoom = (z) => { st.zoom = clamp(z, 1, 4); if (zoomInput) { zoomInput.value = Math.round(st.zoom * 100); zoomInput.nextSibling.textContent = zoomInput.value + '%'; } paint(); };
  const panel = () => {
    const sh = cropShape(st.clip);
    shapes.replaceChildren(...CROP_SHAPES.map((k) => h('button', { class: 'cropb' + (k.id === st.clip ? ' on' : ''), title: k.name, onclick: () => pick(k.id) }, thumb(k.id))));
    const zoom = slider({ label: 'Приблизить', min: 100, max: 400, value: Math.round(st.zoom * 100), onInput: (v) => { st.zoom = v / 100; paint(); }, fmt: (v) => v + '%' });
    zoomInput = zoom.querySelector('input');
    sliders.replaceChildren(zoom);
    if (sh.rounded) sliders.append(slider({ label: 'Скругление', min: 0, max: Math.round(Math.min(st.w, st.h) / 2), value: Math.round(st.radius), onInput: (v) => { st.radius = v; paint(); } }));
  };
  const pick = (id) => {
    const sh = cropShape(id); st.clip = id;
    if (sh.square) st.w = st.h = Math.min(o.w, o.h);
    else { st.w = o.w; st.h = (o.w * im.height) / im.width; }
    st.radius = id === 'round-square' || id === 'round-rect' ? Math.round(Math.min(st.w, st.h) * 0.18) : 0;
    if (id === 'none') { st.zoom = 1; st.px = st.py = 50; }
    panel(); paint();
  };

  // перетаскивание и щипок
  const pts = new Map();
  const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  cv.addEventListener('pointerdown', (e) => { e.preventDefault(); cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
  cv.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId); if (!p) return;
    const before = pts.size === 2 ? dist() : 0;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (pts.size === 2) { if (before) setZoom((st.zoom * dist()) / before); return; }
    const v = view(); const r = fit(st.w, st.h, im.width, im.height, st.zoom, st.px, st.py);
    const freeX = st.w - r.w, freeY = st.h - r.h; // на сколько картинка больше рамки (отрицательное)
    if (freeX < -0.5) st.px = clamp(((r.x + dx / v.s) / freeX) * 100, 0, 100);
    if (freeY < -0.5) st.py = clamp(((r.y + dy / v.s) / freeY) * 100, 0, 100);
    paint();
  });
  const up = (e) => pts.delete(e.pointerId);
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', (e) => { e.preventDefault(); setZoom(st.zoom * Math.exp(-e.deltaY / 600)); }, { passive: false });

  panel();
  openDialog({ title: 'Обрезка и кадр', content: h('div', { class: 'col' }, cv, h('p', { class: 'hint' }, 'Тяните картинку, чтобы выбрать кадр. Приблизить: щипок, колесо или ползунок.'), shapes, sliders),
    buttons: [{ label: 'Отмена' }, { label: 'Готово', primary: true, onClick: () => {
      onDone({ clip: st.clip === 'none' ? '' : st.clip, radius: st.radius, zoom: st.zoom, px: st.px, py: st.py, w: st.w, h: st.h, x: o.x + (o.w - st.w) / 2, y: o.y + (o.h - st.h) / 2 });
    } }] });
  paint();
}
