// Фоны страниц: пустой, точки, клетка, узкая и широкая линия + цвет и текстура
import { svgDataURI } from './themes.js';
import { rng, mix } from './util.js';

export const BG_TYPES = [
  { id: 'blank', name: 'Пустой' },
  { id: 'dots', name: 'В точку' },
  { id: 'grid', name: 'В клеточку' },
  { id: 'narrow', name: 'Узкая линия' },
  { id: 'wide', name: 'Широкая линия' },
];

export const TEXTURES = [
  { id: 'none', name: 'Без текстуры' },
  { id: 'glossy', name: 'Глянцевая' },
  { id: 'watercolor', name: 'Акварельная бумага' },
];
export const normTexture = (t) => (TEXTURES.some((x) => x.id === t) ? t : 'none');

export const PAPER_COLORS = ['#ffffff', '#fffdf7', '#fff8e8', '#fdf0f3', '#f4eefb', '#eaf3fb', '#eef6e6', '#fdeede', '#f1ebe2', '#2b2740'];

export const defaultBg = () => ({ type: 'grid', color: '#fffdf7', line: '#cfc8dc', size: 24, texture: 'none', torn: false, holes: false });

// Линии, к которым привязывается текст: шаг и положение базовой линии внутри шага
export function ruleGrid(bg) {
  if (!bg || bg.type === 'blank') return null;
  const s = Math.max(8, +bg.size || 24);
  if (bg.type === 'grid') return { step: s, off: 0 };
  if (bg.type === 'dots') return { step: s, off: s / 2 };
  if (bg.type === 'narrow') { const n = Math.max(14, Math.round(s * 0.9)); return { step: n, off: n - 1 }; }
  if (bg.type === 'wide') { const n = Math.max(24, Math.round(s * 1.45)); return { step: n, off: n - 1 }; }
  return null;
}

const texCache = {};
function textureSVG(id) {
  const f = (inner, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400">${inner}${extra}</svg>`;
  const noise = (freq, oct, a, b, rgb = '.35 .3 .25', seed = 3, type = 'fractalNoise') =>
    `<filter id="f" x="0" y="0" width="100%" height="100%"><feTurbulence type="${type}" baseFrequency="${freq}" numOctaves="${oct}" seed="${seed}"/><feColorMatrix type="matrix" values="0 0 0 0 ${rgb.split(' ')[0]} 0 0 0 0 ${rgb.split(' ')[1]} 0 0 0 0 ${rgb.split(' ')[2]} 0 0 0 ${a} ${b}"/></filter><rect width="400" height="400" filter="url(#f)"/>`;
  switch (id) {
    case 'paper': return f(noise('0.85', 3, 0.5, -0.12));
    case 'kraft': return f(`<rect width="400" height="400" fill="#b98c5b" fill-opacity=".55"/>` + noise('0.015 0.5', 4, 0.9, -0.25, '.28 .18 .08', 8));
    case 'canvas': return f(noise('0.7 0.05', 2, 0.9, -0.3, '.3 .26 .2', 2) + `<g opacity=".5">${noise('0.05 0.7', 2, 0.9, -0.3, '.3 .26 .2', 4).replace('id="f"', 'id="g"').replace('url(#f)', 'url(#g)')}</g>`);
    case 'watercolor': return f(`<filter id="f" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="4" seed="9" result="n"/><feDiffuseLighting in="n" lighting-color="#fff" surfaceScale="2.2" result="l"><feDistantLight azimuth="45" elevation="62"/></feDiffuseLighting><feColorMatrix in="l" type="matrix" values="0 0 0 0 .3  0 0 0 0 .27  0 0 0 0 .22  -1.1 0 0 0 1.05"/></filter><rect width="400" height="400" filter="url(#f)" opacity=".55"/>`);
    case 'parchment': return f(`<rect width="400" height="400" fill="#e7cf9c" fill-opacity=".35"/>` + noise('0.012', 3, 0.8, -0.2, '.45 .3 .1', 5) + noise('0.9', 2, 0.25, -0.05, '.4 .3 .2', 1));
    case 'linen': return f(noise('0.5 0.5', 2, 0.55, -0.15, '.32 .3 .26', 6) + noise('0.9 0.06', 2, 0.3, -0.08, '.3 .3 .3', 7));
    default: return null;
  }
}
export function textureURL(id) {
  if (!id || id === 'none') return null;
  if (!texCache[id]) { const s = textureSVG(id); texCache[id] = s ? 'url("' + svgDataURI(s) + '")' : null; }
  return texCache[id];
}

// Возвращает объект стилей для элемента-бумаги
export function paperStyle(bg = defaultBg(), scale = 1) {
  const { type, color = '#fffdf7', line = '#cfc8dc', size = 24, texture } = bg;
  const imgs = [], sizes = [], blends = [];
  const s = Math.max(8, +size || 24) * scale;
  // линии рисуем векторной плиткой — при любом масштабе они остаются ровными и одинаковыми
  const tile = (w, hh, body) => `url("${svgDataURI(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${hh}" viewBox="0 0 ${w} ${hh}">${body}</svg>`)}")`;
  const base = Math.max(8, +size || 24);
  if (type === 'grid') {
    imgs.push(tile(base, base, `<path d="M0 0.5H${base}M0.5 0V${base}" stroke="${line}" stroke-width="1" fill="none" shape-rendering="geometricPrecision"/>`));
    sizes.push(`${s}px ${s}px`); blends.push('normal');
  } else if (type === 'dots') {
    imgs.push(`radial-gradient(circle at 50% 50%, ${line} 1.5px, transparent 1.9px)`);
    sizes.push(`${s}px ${s}px`); blends.push('normal');
  } else if (type === 'narrow' || type === 'wide') {
    const n = type === 'narrow' ? Math.max(14, Math.round(base * 0.9)) : Math.max(24, Math.round(base * 1.45));
    imgs.push(tile(20, n, `<path d="M0 ${n - 0.5}H20" stroke="${line}" stroke-width="1" fill="none"/>`));
    sizes.push(`${20 * scale}px ${n * scale}px`); blends.push('normal');
  }
  const tex = normTexture(texture);
  if (tex === 'glossy') {
    // мягкие блики глянцевой бумаги: под линиями, на весь лист
    imgs.push('linear-gradient(115deg, transparent 18%, rgba(255,255,255,.95) 30%, rgba(255,255,255,.75) 33%, transparent 44%)',
      'linear-gradient(115deg, transparent 50%, rgba(255,255,255,.65) 55%, transparent 61%)',
      `linear-gradient(115deg, ${mix(color, '#d6cbe8', 0.45)} 0%, ${mix(color, '#ffffff', 0.7)} 30%, ${mix(color, '#e6ddf2', 0.3)} 62%, ${mix(color, '#d6cbe8', 0.45)} 100%)`);
    sizes.push('100% 100%', '100% 100%', '100% 100%'); blends.push('normal', 'normal', 'normal');
  }
  const t = tex === 'glossy' ? null : textureURL(tex);
  if (t) { imgs.push(t); sizes.push(`${Math.round(400 * scale)}px ${Math.round(400 * scale)}px`); blends.push('multiply'); }
  return {
    backgroundColor: color,
    backgroundImage: imgs.join(', ') || 'none',
    backgroundSize: sizes.join(', ') || 'auto',
    backgroundBlendMode: blends.join(', ') || 'normal',
  };
}

// Рваный левый край
export function tornPolygon(w, h, seed = 5, amp = 6) {
  const r = rng(seed), pts = [`${amp}px 0`, `${w}px 0`, `${w}px ${h}px`, `${amp}px ${h}px`];
  const left = [];
  for (let y = h; y >= 0; y -= 7 + r() * 9) left.push(`${(r() * amp).toFixed(1)}px ${y.toFixed(0)}px`);
  return `polygon(${pts.slice(0, 4).join(',')},${left.join(',')})`;
}

export function holesCSS(h) {
  const ys = [h * 0.18, h * 0.5, h * 0.82];
  return ys;
}

export const paperIsDark = (bg) => { try { return mix(bg.color, '#000', 0) && parseInt(bg.color.slice(1, 3), 16) < 90; } catch { return false; } };
