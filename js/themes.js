// Темы оформления: 8 тем × 2 варианта (классический и акварельный)
import { rng, mix, luminance } from './util.js';

export const THEMES = [
  { id: 'lilac', name: 'Сирень', pal: { bg: '#f5effc', bg2: '#e7dbf6', card: '#fcf9ff', ink: '#3b2d54', muted: '#8a79a6', accent: '#9a7bd0', accent2: '#c9b5ee', soft: '#eadff8', line: '#d8cbee', shelf: '#cdb9ea', deco: ['#b79be6', '#d9c8f5', '#8e6fc7', '#efe3ff', '#e7a9d8', '#7f9be0'] } },
  { id: 'sakura', name: 'Сакура', pal: { bg: '#fff2f5', bg2: '#fde0e8', card: '#fffafb', ink: '#5a2f3e', muted: '#b27c8c', accent: '#e8809f', accent2: '#f7bfd0', soft: '#fde4ec', line: '#f4cbd8', shelf: '#f2c4d3', deco: ['#f7a8bf', '#fbd5e0', '#e8809f', '#fff0f4', '#c98aa6', '#f2c9a8'] } },
  { id: 'coffee', name: 'Кофе', pal: { bg: '#f7f0e8', bg2: '#eadccb', card: '#fffaf4', ink: '#4a3326', muted: '#9a7d68', accent: '#a47552', accent2: '#d6b799', soft: '#efe2d2', line: '#dccab5', shelf: '#caa987', deco: ['#a47552', '#d6b799', '#7b5238', '#f1e4d3', '#c89b6f', '#8c9a73'] } },
  { id: 'matcha', name: 'Матча', pal: { bg: '#f0f6e8', bg2: '#dfecd0', card: '#fafdf5', ink: '#33442a', muted: '#7f9570', accent: '#86a85f', accent2: '#bcd6a0', soft: '#e3efd5', line: '#cfe0bc', shelf: '#b9d19b', deco: ['#9bbd73', '#c8dfa9', '#6f9248', '#eef6e1', '#d9c97a', '#7fb5a0'] } },
  { id: 'peach', name: 'Персик', pal: { bg: '#fff3ea', bg2: '#fde2cf', card: '#fffaf6', ink: '#5a3724', muted: '#b88467', accent: '#ef9669', accent2: '#f8c8a8', soft: '#fee6d6', line: '#f3d0b9', shelf: '#f1c3a1', deco: ['#f5a77c', '#fbd3b6', '#e77f4f', '#fff0e3', '#f3cf6d', '#e99aa0'] } },
  { id: 'berry', name: 'Ягодная', pal: { bg: '#fbebf1', bg2: '#f4d2e0', card: '#fff8fb', ink: '#4e1f35', muted: '#a8708a', accent: '#b03b69', accent2: '#e39ab9', soft: '#f6d9e5', line: '#ebbfd2', shelf: '#dfa3bb', deco: ['#b03b69', '#e39ab9', '#7d2342', '#f8d7e4', '#d86a95', '#c9a0b8'] } },
  { id: 'sky', name: 'Небесная', pal: { bg: '#ecf4fc', bg2: '#d8e8f7', card: '#f9fcff', ink: '#2b3f58', muted: '#7c93ad', accent: '#6aa4d8', accent2: '#aecdee', soft: '#dfecf8', line: '#c8dbee', shelf: '#b4cde8', deco: ['#7fb2e0', '#bcd7f0', '#4f8cc4', '#e6f1fb', '#9fb7e8', '#8ccdd0'] } },
  { id: 'night', name: 'Ночная', dark: true, pal: { bg: '#241f33', bg2: '#2d2740', card: '#332c49', ink: '#eee7ff', muted: '#a798c6', accent: '#b79be6', accent2: '#6c5a9a', soft: '#3d3556', line: '#4a4063', shelf: '#4d4268', deco: ['#b79be6', '#8f7ad0', '#e6a8d6', '#6c5a9a', '#7fb2e0', '#f2d58a'] } },
];

export const themeById = (id) => THEMES.find((t) => t.id === id) || THEMES[0];

// ---- Акварельные пятна ----
function wc(colors, seed, w, h, { blobs = 8, alpha = [0.28, 0.55], rmin = 0.14, rmax = 0.38, base = null, grain = true } = {}) {
  const r = rng(seed);
  const parts = [];
  for (let i = 0; i < blobs; i++) {
    const c = colors[Math.floor(r() * colors.length)];
    const rx = (rmin + r() * (rmax - rmin)) * Math.max(w, h);
    const ry = rx * (0.6 + r() * 0.6);
    const cx = r() * w, cy = r() * h, a = alpha[0] + r() * (alpha[1] - alpha[0]);
    const rot = Math.round(r() * 180);
    parts.push(`<ellipse cx="${cx.toFixed(0)}" cy="${cy.toFixed(0)}" rx="${rx.toFixed(0)}" ry="${ry.toFixed(0)}" transform="rotate(${rot} ${cx.toFixed(0)} ${cy.toFixed(0)})" fill="${c}" fill-opacity="${a.toFixed(2)}" stroke="${c}" stroke-opacity="${(a * 0.7).toFixed(2)}" stroke-width="${(rx * 0.05).toFixed(0)}"/>`);
  }
  const s = Math.floor(r() * 1000);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice"><defs>
<filter id="w" x="-30%" y="-30%" width="160%" height="160%" color-interpolation-filters="sRGB">
<feTurbulence type="fractalNoise" baseFrequency="0.006 0.009" numOctaves="4" seed="${s}" result="n"/>
<feDisplacementMap in="SourceGraphic" in2="n" scale="${Math.round(Math.max(w, h) * 0.09)}" xChannelSelector="R" yChannelSelector="G" result="d"/>
<feGaussianBlur in="d" stdDeviation="${Math.round(Math.max(w, h) * 0.012)}" result="b"/>
</filter>
<filter id="g" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="${s + 5}" result="t"/><feColorMatrix type="matrix" values="0 0 0 0 .45  0 0 0 0 .4  0 0 0 0 .35  0 0 0 .5 -.18"/></filter>
</defs>
${base ? `<rect width="100%" height="100%" fill="${base}"/>` : ''}
<g filter="url(#w)">${parts.join('')}</g>
${grain ? `<rect width="100%" height="100%" filter="url(#g)" opacity=".5"/>` : ''}
</svg>`;
}

export function washSVG(colors, seed, w = 1200, h = 800, opts) { return wc(colors, seed, w, h, opts); }
export const svgURL = (svg) => 'url("data:image/svg+xml;utf8,' + encodeURIComponent(svg).replace(/"/g, '%22') + '")';
export const svgDataURI = (svg) => 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);

export let currentTheme = { id: 'lilac', variant: 'classic' };

export function applyTheme(id, variant = 'classic') {
  const t = themeById(id);
  currentTheme = { id: t.id, variant };
  const p = t.pal, root = document.documentElement;
  const set = (k, v) => root.style.setProperty('--' + k, v);
  ['bg', 'bg2', 'card', 'ink', 'muted', 'accent', 'accent2', 'soft', 'line', 'shelf'].forEach((k) => set(k, p[k]));
  set('on-accent', luminance(p.accent) > 0.62 ? '#2b2438' : '#ffffff');
  set('shadow', t.dark ? 'rgba(0,0,0,.45)' : 'rgba(80,60,110,.18)');
  set('glass', t.dark ? 'rgba(45,39,64,.86)' : 'rgba(255,255,255,.86)');
  root.dataset.theme = t.id;
  root.dataset.variant = variant;
  root.dataset.dark = t.dark ? '1' : '0';
  if (variant === 'watercolor') {
    const svg = wc([p.accent2, p.deco[0], p.deco[1], p.soft, p.deco[4]], 11 + THEMES.indexOf(t) * 7, 1400, 900, { base: p.bg, blobs: 9, alpha: [0.25, 0.5] });
    set('bg-image', svgURL(svg));
    const card = wc([p.accent2, p.soft, p.deco[1]], 31 + THEMES.indexOf(t), 700, 500, { base: p.card, blobs: 5, alpha: [0.14, 0.3], grain: false });
    set('card-image', svgURL(card));
  } else {
    set('bg-image', `linear-gradient(160deg, ${p.bg} 0%, ${p.bg2} 100%)`);
    set('card-image', 'none');
  }
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = p.bg;
}

// Наборы цветов для рисования
export const STD_COLORS = ['#1f1f24', '#5c5c66', '#9a9aa4', '#ffffff', '#e03131', '#f76707', '#f59f00', '#fcc419', '#74b816', '#2f9e44', '#0ca678', '#1098ad', '#1971c2', '#4263eb', '#7048e8', '#ae3ec9', '#d6336c', '#7f5539'];
export const PASTEL_COLORS = ['#ffd6e0', '#ffc2d1', '#ffb3c6', '#ffdab9', '#ffe8a3', '#fff3b0', '#dcedc1', '#c7f0d1', '#b8e8d8', '#bfe6f2', '#bcd7f5', '#c9c9f7', '#dcc8f5', '#f0c9ee', '#f3d9c4', '#e6d5c3', '#d9d9e0', '#f7f2e8'];
