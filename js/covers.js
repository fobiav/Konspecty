// Обложки тетрадей «на полке»
import { h, rng, mix, luminance } from './util.js';
import { washSVG, svgURL, svgDataURI, themeById, currentTheme } from './themes.js';
import { fontStack } from './fonts.js';
import { assets } from './db.js';

export const COVER_STYLES = [
  { id: 'wash', name: 'Акварель' },
  { id: 'grid', name: 'Клетка' },
  { id: 'gradient', name: 'Градиент' },
  { id: 'floral', name: 'Цветы' },
  { id: 'image', name: 'Своя картинка' },
];
export const BINDINGS = [
  { id: 'spiral', name: 'Спираль' },
  { id: 'none', name: 'Без переплёта' },
];
export const FLOWER_SIZES = [{ id: 'small', name: 'Мелкие' }, { id: 'large', name: 'Крупные' }];
// старые стили и переплёты переводим на оставшиеся
export function normCover(c) {
  if (!c) return c;
  if (!COVER_STYLES.some((s) => s.id === c.style) || (c.style === 'image' && !c.image)) c.style = 'gradient';
  if (!BINDINGS.some((b) => b.id === c.binding)) c.binding = 'spiral';
  if (!c.flowers) c.flowers = 'small';
  return c;
}

export function defaultCover(seed = Math.random()) {
  const t = themeById(currentTheme.id);
  const r = rng(Math.floor(seed * 1e9));
  const pal = t.pal.deco;
  const color = pal[Math.floor(r() * pal.length)];
  return {
    style: currentTheme.variant === 'watercolor' ? 'wash' : (['gradient', 'grid', 'floral'][Math.floor(r() * 3)]), flowers: r() > 0.5 ? 'large' : 'small',
    color, color2: pal[Math.floor(r() * pal.length)], image: null,
    font: 'Marck Script', label: '', binding: 'spiral', seed: Math.floor(seed * 1000),
  };
}

function flowerSVG(x, y, R, rot, pc, cc, gid, notch) {
  const pet = notch
    ? `M0 0C${-R * .55} ${-R * .25} ${-R * .6} ${-R * .85} ${-R * .18} ${-R}L0 ${-R * .86}L${R * .18} ${-R}C${R * .6} ${-R * .85} ${R * .55} ${-R * .25} 0 0Z`
    : `M0 0C${-R * .7} ${-R * .3} ${-R * .5} ${-R * 1.05} 0 ${-R}C${R * .5} ${-R * 1.05} ${R * .7} ${-R * .3} 0 0Z`;
  let s = `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${rot.toFixed(0)})">`;
  for (let k = 0; k < 5; k++) s += `<path d="${pet}" transform="rotate(${k * 72})" fill="url(#${gid})" stroke="${mix(pc, '#000000', 0.15)}" stroke-opacity=".25" stroke-width="${(R * 0.03).toFixed(2)}"/>`;
  for (let k = 0; k < 5; k++) s += `<path d="M0 0L0 ${(-R * 0.45).toFixed(1)}" transform="rotate(${k * 72})" stroke="${mix(pc, '#000000', 0.2)}" stroke-opacity=".3" stroke-width="${(R * 0.04).toFixed(2)}" stroke-linecap="round"/>`;
  s += `<circle r="${(R * 0.2).toFixed(1)}" fill="${cc}"/>`;
  for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI * 2; s += `<circle cx="${(Math.cos(a) * R * 0.3).toFixed(1)}" cy="${(Math.sin(a) * R * 0.3).toFixed(1)}" r="${(R * 0.05).toFixed(2)}" fill="${mix(cc, '#000000', 0.15)}"/>`; }
  return s + '</g>';
}
function leafSVG(x, y, L, rot, c) {
  const t = `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${rot.toFixed(0)})`;
  return `<path transform="${t}" d="M0 0C${L * .3} ${-L * .35} ${L * .75} ${-L * .3} ${L} 0C${L * .75} ${L * .3} ${L * .3} ${L * .35} 0 0Z" fill="${c}" fill-opacity=".85"/><path transform="${t}" d="M${L * .05} 0H${L * .85}" stroke="${mix(c, '#ffffff', 0.4)}" stroke-width="1"/>`;
}

function patternSVG(c) {
  const W = 300, H = 400, r = rng(c.seed || 1);
  const c1 = c.color, c2 = c.color2 || mix(c.color, '#ffffff', 0.5);
  const light = mix(c1, '#ffffff', 0.55);
  let body = '';
  switch (c.style) {
    case 'gradient': body = `<defs><linearGradient id="g" x1="0" y1="0" x2="0.55" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset=".6" stop-color="${mix(c1, c2, 0.6)}"/><stop offset="1" stop-color="${mix(c2, '#ffffff', 0.3)}"/></linearGradient><radialGradient id="r" cx=".85" cy="1" r=".75"><stop offset="0" stop-color="${mix(c2, '#ffffff', 0.35)}"/><stop offset="1" stop-color="${mix(c2, '#ffffff', 0.35)}" stop-opacity="0"/></radialGradient></defs><rect width="${W}" height="${H}" fill="url(#g)"/><rect width="${W}" height="${H}" fill="url(#r)"/>`; break;
    case 'grid': { let s = `<rect width="${W}" height="${H}" fill="${c1}"/>`; for (let x = 0; x <= W; x += 22) s += `<path d="M${x} 0V${H}" stroke="${light}" stroke-opacity=".6"/>`; for (let y = 0; y <= H; y += 22) s += `<path d="M0 ${y}H${W}" stroke="${light}" stroke-opacity=".6"/>`; body = s; break; }
    case 'floral': {
      const base = mix(c1, '#ffffff', 0.85), big = c.flowers === 'large';
      const pc = c1, pc2 = c2 && c2 !== c1 ? c2 : mix(c1, '#ffffff', 0.6);
      let s = '<defs>';
      [[pc, 'fa'], [pc2, 'fb']].forEach(([col, k]) => { s += `<radialGradient id="${k}" cx=".5" cy="1" r="1.1"><stop offset="0" stop-color="${mix(col, '#ffffff', 0.65)}"/><stop offset=".55" stop-color="${col}"/><stop offset="1" stop-color="${mix(col, '#000000', 0.06)}"/></radialGradient>`; });
      s += `</defs><rect width="${W}" height="${H}" fill="${base}"/>`;
      const step = big ? 112 : 46, pts = [];
      for (let y = -10, row = 0; y < H + 40; y += step * 0.86, row++) for (let x = (row % 2 ? step / 2 : 0) - 10; x < W + 40; x += step) pts.push([x + (r() - 0.5) * step * 0.4, y + (r() - 0.5) * step * 0.4]);
      const leafc = mix('#7fa96a', base, 0.15), RR = big ? 40 : 14.5;
      pts.forEach(([x, y]) => { s += leafSVG(x, y, RR * (0.8 + r() * 0.45) * 1.25, r() * 360, leafc); });
      pts.forEach(([x, y]) => { const two = r() < 0.4; s += flowerSVG(x, y, RR * (0.8 + r() * 0.45), r() * 72, two ? pc2 : pc, '#f6d27a', two ? 'fb' : 'fa', r() < 0.55); });
      for (let i = 0; i < (big ? 50 : 90); i++) s += `<circle cx="${(r() * W).toFixed(0)}" cy="${(r() * H).toFixed(0)}" r="${(1.4 + r() * 2.2).toFixed(1)}" fill="${pc}" fill-opacity=".45"/>`;
      body = s; break;
    }
    default: body = `<rect width="${W}" height="${H}" fill="${c1}"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">${body}</svg>`;
}

const STAIN = (n) => new URL(`../img/stain${n}.webp`, import.meta.url).href;
const PAPER = new URL('../img/paper.webp', import.meta.url).href;
// акварельная обложка: настоящие пятна на акварельной бумаге
function washLayers(c, bg) {
  const c1 = c.color, c2 = c.color2 || mix(c1, '#ffffff', 0.4), i = (c.seed || 0) % 6;
  Object.assign(bg.style, { backgroundColor: mix(c1, '#ffffff', 0.86), backgroundImage: `url("${PAPER}")`, backgroundSize: '300px', backgroundBlendMode: 'multiply' });
  [[-25, -15, 110, 1 + i, c1, 0.85], [45, 35, 100, 1 + ((i + 2) % 6), c2, 0.8], [-10, 65, 80, 1 + ((i + 4) % 6), mix(c1, c2, 0.5), 0.7]].forEach(([x, y, w, n, col, op]) => {
    const m = `url("${STAIN(n)}")`;
    bg.append(h('div', { class: 'cv-stain', style: { left: x + '%', top: y + '%', width: w + '%', height: w * 0.8 + '%', backgroundColor: col, opacity: String(op), webkitMaskImage: m, maskImage: m } }));
  });
}

function bindingSVG(kind, color) {
  const dark = mix(color, '#000000', 0.35);
  if (kind === 'spiral') {
    let s = ''; for (let y = 18; y < 400; y += 24) s += `<rect x="3" y="${y}" width="24" height="7" rx="3.5" fill="#f5f1fa" stroke="#9c93ab" stroke-width="1.4"/><ellipse cx="8" cy="${y + 3.5}" rx="4.5" ry="3" fill="#00000030"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 400" preserveAspectRatio="none">${s}</svg>`;
  }
  if (false) {
    let s = ''; for (let y = 14; y < 400; y += 30) s += `<path d="M0 ${y} h20 a9 9 0 0 1 0 18 h-20z" fill="${mix(color, '#ffffff', 0.25)}" stroke="${dark}" stroke-opacity=".5"/><circle cx="20" cy="${y + 9}" r="4" fill="${dark}" fill-opacity=".45"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 400" preserveAspectRatio="none">${s}</svg>`;
  }
  if (false) {
    let s = `<rect x="0" y="0" width="22" height="400" fill="${dark}" fill-opacity=".35"/><path d="M14 0V400" stroke="${mix(color, '#ffffff', 0.7)}" stroke-width="2" stroke-dasharray="9 6"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 22 400" preserveAspectRatio="none">${s}</svg>`;
  }
  return null;
}

// Возвращает DOM-элемент обложки. nb: тетрадь или папка с полем cover/title
export function renderCover(nb, { title = nb.title, showTitle = true } = {}) {
  const c = normCover({ ...(nb.cover || defaultCover()) });
  const el = h('div', { class: 'cover ' + 'bind-' + (c.binding || 'none') });
  const bg = h('div', { class: 'cover-bg' });
  if (c.style === 'image' && c.image) {
    assets.url(c.image).then((u) => { bg.style.backgroundImage = `url("${u}")`; });
  } else if (c.style === 'wash') washLayers(c, bg);
  else {
    bg.style.backgroundImage = 'url("' + svgDataURI(patternSVG(c)) + '")';
  }
  el.append(bg, h('div', { class: 'cover-shade' }));
  const bs = bindingSVG(c.binding, c.color);
  if (bs) el.append(h('div', { class: 'cover-bind', style: { backgroundImage: 'url("' + svgDataURI(bs) + '")' } }));
  if (showTitle) {
    const light = luminance(mix(c.color, '#ffffff', 0.78)) > 0.5;
    el.append(h('div', { class: 'cover-plate', style: { fontFamily: fontStack(c.font || 'Marck Script') } },
      h('div', { class: 'cover-title', style: { color: light ? '#3b2d54' : '#3b2d54' } }, c.label || title || 'Без названия')));
  }
  return el;
}
