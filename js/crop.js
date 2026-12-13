// Обрезка картинок по фигурам. Картинка не меняется: маска и кадр хранятся в объекте.
import { h } from './util.js';

export const CROP_SHAPES = [
  { id: 'none', name: 'Без обрезки', rounded: true },
  { id: 'round-square', name: 'Скруглённый квадрат', square: true, rounded: true },
  { id: 'square', name: 'Квадрат', square: true },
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

// Контуры в долях от размера картинки, поэтому тянутся вместе с ней
const star = Array.from({ length: 10 }, (_, i) => { const a = (i * Math.PI) / 5 - Math.PI / 2, r = i % 2 ? 0.25 : 0.52; return (0.5 + r * Math.cos(a)).toFixed(3) + ',' + (0.53 + r * Math.sin(a)).toFixed(3); }).join(' ');
const petals = Array.from({ length: 6 }, (_, i) => { const a = (i * Math.PI) / 3 - Math.PI / 2; return `<circle cx="${(0.5 + 0.29 * Math.cos(a)).toFixed(3)}" cy="${(0.5 + 0.29 * Math.sin(a)).toFixed(3)}" r="0.205"/>`; }).join('');
const PATHS = {
  arch: '<path d="M0 1V0.42C0 0.19 0.22 0 0.5 0S1 0.19 1 0.42V1Z"/>',
  heart: '<path d="M0.5 0.96C0.1 0.68 0 0.48 0 0.3C0 0.13 0.13 0.04 0.27 0.04C0.38 0.04 0.46 0.1 0.5 0.19C0.54 0.1 0.62 0.04 0.73 0.04C0.87 0.04 1 0.13 1 0.3C1 0.48 0.9 0.68 0.5 0.96Z"/>',
  star: `<polygon points="${star}"/>`,
  hexagon: '<polygon points="0.25,0.03 0.75,0.03 1,0.5 0.75,0.97 0.25,0.97 0,0.5"/>',
  flower: `<circle cx="0.5" cy="0.5" r="0.3"/>${petals}`,
};

function ensureDefs() {
  if (document.getElementById('kf-crop-defs')) return;
  const box = document.createElement('div');
  box.innerHTML = `<svg id="kf-crop-defs" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${Object.entries(PATHS).map(([k, v]) => `<clipPath id="kf-crop-${k}" clipPathUnits="objectBoundingBox">${v}</clipPath>`).join('')}</defs></svg>`;
  document.body.append(box.firstChild);
}

function mask(box, id, radius) {
  ensureDefs();
  box.style.clipPath = PATHS[id] ? `url(#kf-crop-${id})` : '';
  box.style.borderRadius = id === 'circle' || id === 'oval' ? '50%' : (radius || 0) + 'px';
}

export function applyCrop(box, o) {
  mask(box, o.clip, o.radius);
  const img = box.firstChild; const at = `${o.px ?? 50}% ${o.py ?? 50}%`;
  img.style.objectPosition = at;
  img.style.transformOrigin = at;
  img.style.transform = o.zoom > 1 ? `scale(${o.zoom})` : '';
}

export function cropThumb(id) {
  const el = h('span', { class: 'cropthumb' + (id === 'none' || id === 'round-rect' || id === 'oval' ? ' wide' : '') });
  mask(el, id, id === 'round-square' || id === 'round-rect' ? 9 : 0);
  return el;
}
