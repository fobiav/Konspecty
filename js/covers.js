// Обложки тетрадей «на полке»
import { h, rng, mix, luminance } from './util.js';
import { washSVG, svgURL, svgDataURI, themeById, currentTheme } from './themes.js';
import { fontStack } from './fonts.js';
import { assets } from './db.js';

export const COVER_STYLES = [
  { id: 'solid', name: 'Однотонная' },
  { id: 'gradient', name: 'Градиент' },
  { id: 'wash', name: 'Акварель' },
  { id: 'stripes', name: 'Полоски' },
  { id: 'dots', name: 'Горошек' },
  { id: 'grid', name: 'Клетка' },
  { id: 'floral', name: 'Цветочки' },
  { id: 'waves', name: 'Волны' },
  { id: 'image', name: 'Своя картинка' },
];
export const BINDINGS = [
  { id: 'spiral', name: 'Спираль' },
  { id: 'disc', name: 'Диски' },
  { id: 'sewn', name: 'Шитьё' },
  { id: 'none', name: 'Без переплёта' },
];

export function defaultCover(seed = Math.random()) {
  const t = themeById(currentTheme.id);
  const r = rng(Math.floor(seed * 1e9));
  const pal = t.pal.deco;
  const color = pal[Math.floor(r() * pal.length)];
  return {
    style: currentTheme.variant === 'watercolor' ? 'wash' : (['solid', 'gradient', 'stripes', 'dots', 'floral', 'waves'][Math.floor(r() * 6)]),
    color, color2: pal[Math.floor(r() * pal.length)], image: null,
    font: 'Marck Script', label: '', binding: 'spiral', seed: Math.floor(seed * 1000),
  };
}

function patternSVG(c) {
  const W = 300, H = 400, r = rng(c.seed || 1);
  const c1 = c.color, c2 = c.color2 || mix(c.color, '#ffffff', 0.5);
  const dark = mix(c1, '#000000', 0.25), light = mix(c1, '#ffffff', 0.55);
  let body = '';
  switch (c.style) {
    case 'gradient': body = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#g)"/>`; break;
    case 'stripes': { let s = `<rect width="${W}" height="${H}" fill="${c1}"/>`; for (let x = 20; x < W; x += 40) s += `<rect x="${x}" width="18" height="${H}" fill="${c2}" fill-opacity=".45"/>`; body = s; break; }
    case 'dots': { let s = `<rect width="${W}" height="${H}" fill="${c1}"/>`; for (let y = 16; y < H; y += 32) for (let x = (y / 32) % 2 ? 16 : 32; x < W; x += 32) s += `<circle cx="${x}" cy="${y}" r="6" fill="${c2}" fill-opacity=".6"/>`; body = s; break; }
    case 'grid': { let s = `<rect width="${W}" height="${H}" fill="${c1}"/>`; for (let x = 0; x <= W; x += 24) s += `<path d="M${x} 0V${H}" stroke="${light}" stroke-opacity=".55"/>`; for (let y = 0; y <= H; y += 24) s += `<path d="M0 ${y}H${W}" stroke="${light}" stroke-opacity=".55"/>`; body = s; break; }
    case 'floral': {
      let s = `<rect width="${W}" height="${H}" fill="${c1}"/>`;
      for (let i = 0; i < 16; i++) {
        const x = r() * W, y = r() * H, R = 9 + r() * 9, col = i % 2 ? c2 : light;
        for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; s += `<circle cx="${(x + Math.cos(a) * R * 0.9).toFixed(1)}" cy="${(y + Math.sin(a) * R * 0.9).toFixed(1)}" r="${(R * 0.62).toFixed(1)}" fill="${col}" fill-opacity=".75"/>`; }
        s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(R * 0.38).toFixed(1)}" fill="${dark}" fill-opacity=".55"/>`;
      }
      body = s; break;
    }
    case 'waves': { let s = `<rect width="${W}" height="${H}" fill="${c1}"/>`; for (let y = 20; y < H + 20; y += 26) { let d = `M0 ${y}`; for (let x = 0; x < W; x += 50) d += ` q25 -16 50 0`; s += `<path d="${d}" fill="none" stroke="${c2}" stroke-width="5" stroke-opacity=".5"/>`; } body = s; break; }
    case 'wash': return washSVG([c1, c2, light, mix(c1, c2, 0.5)], c.seed || 3, W, H, { base: mix(c1, '#ffffff', 0.72), blobs: 7, alpha: [0.35, 0.7], rmin: 0.2, rmax: 0.45 });
    default: body = `<rect width="${W}" height="${H}" fill="${c1}"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${body}</svg>`;
}

function bindingSVG(kind, color) {
  const dark = mix(color, '#000000', 0.35);
  if (kind === 'spiral') {
    let s = ''; for (let y = 18; y < 400; y += 24) s += `<rect x="3" y="${y}" width="24" height="7" rx="3.5" fill="#f5f1fa" stroke="#9c93ab" stroke-width="1.4"/><ellipse cx="8" cy="${y + 3.5}" rx="4.5" ry="3" fill="#00000030"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 400" preserveAspectRatio="none">${s}</svg>`;
  }
  if (kind === 'disc') {
    let s = ''; for (let y = 14; y < 400; y += 30) s += `<path d="M0 ${y} h20 a9 9 0 0 1 0 18 h-20z" fill="${mix(color, '#ffffff', 0.25)}" stroke="${dark}" stroke-opacity=".5"/><circle cx="20" cy="${y + 9}" r="4" fill="${dark}" fill-opacity=".45"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 400" preserveAspectRatio="none">${s}</svg>`;
  }
  if (kind === 'sewn') {
    let s = `<rect x="0" y="0" width="22" height="400" fill="${dark}" fill-opacity=".35"/><path d="M14 0V400" stroke="${mix(color, '#ffffff', 0.7)}" stroke-width="2" stroke-dasharray="9 6"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 22 400" preserveAspectRatio="none">${s}</svg>`;
  }
  return null;
}

// Возвращает DOM-элемент обложки. nb: тетрадь или папка с полем cover/title
export function renderCover(nb, { title = nb.title, showTitle = true } = {}) {
  const c = nb.cover || defaultCover();
  const el = h('div', { class: 'cover ' + 'bind-' + (c.binding || 'none') });
  const bg = h('div', { class: 'cover-bg' });
  if (c.style === 'image' && c.image) {
    assets.url(c.image).then((u) => { bg.style.backgroundImage = `url("${u}")`; });
  } else {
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
