// Декор: рамки, баннеры, фигуры, стикеры, ленты (всё в виде SVG)
import { rng, mix, clamp } from './util.js';

const f1 = (n) => +n.toFixed(1);

export const FRAME_STYLES = [
  { id: 'rect', name: 'Прямая' }, { id: 'round', name: 'Скруглённая' }, { id: 'dashed', name: 'Пунктирная' },
  { id: 'double', name: 'Двойная' }, { id: 'cloud', name: 'Облачко' }, { id: 'scallop', name: 'Волнистый край' },
  { id: 'note', name: 'Загнутый угол' }, { id: 'flagcut', name: 'Вырез-флажок' }, { id: 'tab', name: 'Вкладка' },
  { id: 'stitch', name: 'Шитьё' }, { id: 'corners', name: 'Уголки' }, { id: 'bubble', name: 'Реплика' },
  { id: 'torn', name: 'Рваный край' }, { id: 'pill', name: 'Капсула' },
];
export const BANNER_STYLES = [
  { id: 'ribbon', name: 'Лента с хвостами' }, { id: 'flag', name: 'Флажок' }, { id: 'tape', name: 'Бирка' },
  { id: 'arrowr', name: 'Стрелка' }, { id: 'pill', name: 'Капсула' }, { id: 'zig', name: 'Зубчики' }, { id: 'scroll', name: 'Свиток' },
];
export const SHAPE_KINDS = [
  { id: 'rect', name: 'Прямоугольник' }, { id: 'round', name: 'Скруглённый' }, { id: 'ellipse', name: 'Круг / овал' },
  { id: 'triangle', name: 'Треугольник' }, { id: 'diamond', name: 'Ромб' }, { id: 'pentagon', name: 'Пятиугольник' },
  { id: 'hexagon', name: 'Шестиугольник' }, { id: 'star', name: 'Звезда' }, { id: 'heart', name: 'Сердце' },
  { id: 'cross', name: 'Крест' }, { id: 'blockarrow', name: 'Толстая стрелка' }, { id: 'brace', name: 'Фигурная скобка' },
  { id: 'bracket', name: 'Квадратная скобка' }, { id: 'burst', name: 'Взрыв' },
];

function hatchDef(id, color) {
  return `<pattern id="${id}" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V7" stroke="${color}" stroke-width="1.6"/></pattern>`;
}

function scallop(x0, y0, x1, y1, r) {
  const nx = Math.max(1, Math.round((x1 - x0) / (2 * r))), ny = Math.max(1, Math.round((y1 - y0) / (2 * r)));
  const rx = (x1 - x0) / nx / 2, ry = (y1 - y0) / ny / 2;
  let d = `M${f1(x0)} ${f1(y0)}`;
  for (let i = 0; i < nx; i++) d += `A${f1(rx)} ${f1(rx)} 0 0 1 ${f1(x0 + (i + 1) * rx * 2)} ${f1(y0)}`;
  for (let i = 0; i < ny; i++) d += `A${f1(ry)} ${f1(ry)} 0 0 1 ${f1(x1)} ${f1(y0 + (i + 1) * ry * 2)}`;
  for (let i = 0; i < nx; i++) d += `A${f1(rx)} ${f1(rx)} 0 0 1 ${f1(x1 - (i + 1) * rx * 2)} ${f1(y1)}`;
  for (let i = 0; i < ny; i++) d += `A${f1(ry)} ${f1(ry)} 0 0 1 ${f1(x0)} ${f1(y1 - (i + 1) * ry * 2)}`;
  return d + 'Z';
}

function tornPath(w, h, seed, amp = 4) {
  const r = rng(seed); const pts = [];
  const step = 9;
  for (let x = amp; x <= w - amp; x += step + r() * 6) pts.push([x, amp * r()]);
  for (let y = amp; y <= h - amp; y += step + r() * 6) pts.push([w - amp * r(), y]);
  for (let x = w - amp; x >= amp; x -= step + r() * 6) pts.push([x, h - amp * r()]);
  for (let y = h - amp; y >= amp; y -= step + r() * 6) pts.push([amp * r(), y]);
  return 'M' + pts.map((p) => `${f1(p[0])} ${f1(p[1])}`).join('L') + 'Z';
}

// Рамка / баннер: возвращает SVG-разметку заданного размера
export function frameSVG(style, w, h, o = {}) {
  const sw = o.sw ?? 2, stroke = o.stroke || '#b79be6', fill = o.fill || 'none', fo = o.fillOp ?? 1, dash = o.dash;
  const pad = sw / 2 + 1;
  const W = w, H = h;
  const hid = 'h' + Math.random().toString(36).slice(2, 7);
  let defs = '', body = '', fillAttr = fill === 'none' ? 'none' : fill;
  if (o.hatch && fill !== 'none') { defs += hatchDef(hid, fill); fillAttr = `url(#${hid})`; }
  const attrs = `fill="${fillAttr}" fill-opacity="${fo}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"${dash ? ` stroke-dasharray="${dash}"` : ''}`;
  const path = (d, extra = '') => `<path d="${d}" ${attrs} ${extra}/>`;
  const rr = (x, y, ww, hh, r, extra = '') => `<rect x="${f1(x)}" y="${f1(y)}" width="${f1(ww)}" height="${f1(hh)}" rx="${f1(r)}" ${attrs} ${extra}/>`;
  const r0 = clamp(Math.min(W, H) * 0.18, 6, 22);
  switch (style) {
    case 'rect': body = rr(pad, pad, W - 2 * pad, H - 2 * pad, 0); break;
    case 'round': body = rr(pad, pad, W - 2 * pad, H - 2 * pad, r0); break;
    case 'dashed': body = `<rect x="${pad}" y="${pad}" width="${W - 2 * pad}" height="${H - 2 * pad}" rx="${r0}" fill="${fillAttr}" fill-opacity="${fo}" stroke="${stroke}" stroke-width="${sw}" stroke-dasharray="${dash || '7 5'}" stroke-linecap="round"/>`; break;
    case 'double': body = rr(pad, pad, W - 2 * pad, H - 2 * pad, r0 * 0.6) + `<rect x="${pad + 6}" y="${pad + 6}" width="${W - 2 * pad - 12}" height="${H - 2 * pad - 12}" rx="${r0 * 0.4}" fill="none" stroke="${stroke}" stroke-width="${Math.max(1, sw * 0.6)}"/>`; break;
    case 'cloud': { const r = clamp(Math.min(W, H) / 8, 6, 12); body = path(scallop(pad + r, pad + r, W - pad - r, H - pad - r, r)); break; }
    case 'scallop': { const r = clamp(Math.min(W, H) / 12, 4, 8); body = path(scallop(pad + r, pad + r, W - pad - r, H - pad - r, r)); break; }
    case 'note': { const c = clamp(Math.min(W, H) * 0.22, 14, 34); body = path(`M${pad} ${pad}H${W - pad - c}L${W - pad} ${pad + c}V${H - pad}H${pad}Z`) + `<path d="M${W - pad - c} ${pad}V${pad + c}H${W - pad}" fill="${stroke}" fill-opacity=".18" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>`; break; }
    case 'flagcut': { const c = clamp(H * 0.28, 10, 30); body = path(`M${pad} ${pad}H${W - pad}L${W - pad - c} ${H / 2}L${W - pad} ${H - pad}H${pad}Z`); break; }
    case 'tab': { const tw = clamp(W * 0.34, 50, 140), th = clamp(H * 0.14, 14, 26); body = path(`M${pad} ${pad + th}V${pad + 4}Q${pad} ${pad} ${pad + 5} ${pad}H${pad + tw - 6}Q${pad + tw} ${pad} ${pad + tw + 5} ${pad + th * 0.9}H${W - pad - r0 * 0.5}Q${W - pad} ${pad + th} ${W - pad} ${pad + th + r0 * 0.5}V${H - pad - r0 * 0.5}Q${W - pad} ${H - pad} ${W - pad - r0 * 0.5} ${H - pad}H${pad + r0 * 0.5}Q${pad} ${H - pad} ${pad} ${H - pad - r0 * 0.5}Z`); break; }
    case 'stitch': body = rr(pad, pad, W - 2 * pad, H - 2 * pad, r0, `stroke-dasharray="none"`) + `<rect x="${pad + 6}" y="${pad + 6}" width="${W - 2 * pad - 12}" height="${H - 2 * pad - 12}" rx="${Math.max(2, r0 - 5)}" fill="none" stroke="${stroke}" stroke-width="${Math.max(1, sw * 0.7)}" stroke-dasharray="5 4"/>`; break;
    case 'corners': { const L = clamp(Math.min(W, H) * 0.22, 12, 34); const q = pad;
      body = `<path d="M${q} ${q + L}V${q}H${q + L}M${W - q - L} ${q}H${W - q}V${q + L}M${W - q} ${H - q - L}V${H - q}H${W - q - L}M${q + L} ${H - q}H${q}V${H - q - L}" fill="none" stroke="${stroke}" stroke-width="${sw * 1.3}" stroke-linecap="round" stroke-linejoin="round"/>` + (fill !== 'none' ? `<rect x="${q}" y="${q}" width="${W - 2 * q}" height="${H - 2 * q}" fill="${fillAttr}" fill-opacity="${fo}" stroke="none"/>` : ''); break; }
    case 'bubble': { const th = clamp(H * 0.16, 10, 24); body = path(`M${pad + r0} ${pad}H${W - pad - r0}Q${W - pad} ${pad} ${W - pad} ${pad + r0}V${H - th - pad - r0}Q${W - pad} ${H - th - pad} ${W - pad - r0} ${H - th - pad}H${pad + r0 + 34}L${pad + r0 + 8} ${H - pad}L${pad + r0 + 12} ${H - th - pad}H${pad + r0}Q${pad} ${H - th - pad} ${pad} ${H - th - pad - r0}V${pad + r0}Q${pad} ${pad} ${pad + r0} ${pad}Z`); break; }
    case 'torn': body = path(tornPath(W, H, o.seed || 4)); break;
    case 'pill': body = rr(pad, pad, W - 2 * pad, H - 2 * pad, (H - 2 * pad) / 2); break;
    // баннеры
    case 'ribbon': { const t = clamp(W * 0.1, 14, 40), q = H * 0.16, y0 = pad + q, y1 = H - pad - q;
      body = `<path d="M${pad} ${y0 + 4}H${pad + t * 0.9}V${H - pad}L${pad + t * 0.45} ${H - pad - 8}L${pad} ${H - pad}Z" fill="${mix(stroke, '#000000', 0.12)}" fill-opacity=".55" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/><path d="M${W - pad} ${y0 + 4}H${W - pad - t * 0.9}V${H - pad}L${W - pad - t * 0.45} ${H - pad - 8}L${W - pad} ${H - pad}Z" fill="${mix(stroke, '#000000', 0.12)}" fill-opacity=".55" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>` + path(`M${pad + t * 0.6} ${pad}H${W - pad - t * 0.6}V${y1}H${pad + t * 0.6}Z`); break; }
    case 'flag': { const c = clamp(H * 0.34, 10, 40); body = path(`M${pad} ${pad}H${W - pad}L${W - pad - c} ${H / 2}L${W - pad} ${H - pad}H${pad}Z`); break; }
    case 'tape': { const z = 5; let d = `M${pad} ${pad}`; for (let y = pad; y < H - pad; y += z * 2) d += `L${pad + z} ${Math.min(y + z, H - pad)}L${pad} ${Math.min(y + z * 2, H - pad)}`; d += `H${W - pad}`; for (let y = H - pad; y > pad; y -= z * 2) d += `L${W - pad - z} ${Math.max(y - z, pad)}L${W - pad} ${Math.max(y - z * 2, pad)}`; body = path(d + 'Z'); break; }
    case 'arrowr': { const c = clamp(H * 0.45, 12, 44); body = path(`M${pad} ${pad}H${W - pad - c}L${W - pad} ${H / 2}L${W - pad - c} ${H - pad}H${pad}Z`); break; }
    case 'zig': { const z = 6; let d = `M${pad} ${pad}`; for (let x = pad; x < W - pad; x += z * 2) d += `L${Math.min(x + z, W - pad)} ${pad + z}L${Math.min(x + z * 2, W - pad)} ${pad}`; d += `V${H - pad - z}`; for (let x = W - pad; x > pad; x -= z * 2) d += `L${Math.max(x - z, pad)} ${H - pad}L${Math.max(x - z * 2, pad)} ${H - pad - z}`; body = path(d + 'Z'); break; }
    case 'scroll': { const c = clamp(W * 0.05, 8, 18); body = path(`M${pad + c} ${pad}H${W - pad - c}Q${W - pad} ${pad} ${W - pad} ${pad + c}V${H - pad - c}Q${W - pad} ${H - pad} ${W - pad - c} ${H - pad}H${pad + c}Q${pad} ${H - pad} ${pad} ${H - pad - c}V${pad + c}Q${pad} ${pad} ${pad + c} ${pad}Z`) + `<path d="M${pad + c * 0.2} ${pad + c * 0.7}Q${pad + c * 1.4} ${pad + c * 0.7} ${pad + c} ${pad + c * 1.8}" fill="none" stroke="${stroke}" stroke-width="${sw}"/>`; break; }
    default: body = rr(pad, pad, W - 2 * pad, H - 2 * pad, 0);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="overflow:visible">${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>`;
}

// Внутренние отступы текста для рамок
export function framePad(style, w, h) {
  const base = { cloud: 22, scallop: 18, note: 14, tab: 14, stitch: 18, corners: 16, bubble: 12, torn: 12, double: 16, ribbon: 14 }[style] ?? 12;
  const t = { tab: 20 }[style] ?? 0;
  return { l: base, r: base, t: base + t, b: base + (style === 'bubble' ? 14 : 0) };
}

// Фигуры
export function shapeSVG(kind, w, h, o = {}) {
  const sw = o.sw ?? 2.5, stroke = o.stroke || '#6b5b95', fill = o.fill || 'none', fo = o.fillOp ?? 1, dash = o.dash;
  const pad = sw / 2 + 1;
  const hid = 'h' + Math.random().toString(36).slice(2, 7);
  let defs = '', fa = fill === 'none' ? 'none' : fill;
  if (o.hatch && fill !== 'none') { defs = `<defs>${hatchDef(hid, fill)}</defs>`; fa = `url(#${hid})`; }
  const A = `fill="${fa}" fill-opacity="${fo}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"${dash ? ` stroke-dasharray="${dash}"` : ''}`;
  const poly = (pts) => `<polygon points="${pts.map((p) => f1(p[0]) + ',' + f1(p[1])).join(' ')}" ${A}/>`;
  const cx = w / 2, cy = h / 2, rx = w / 2 - pad, ry = h / 2 - pad;
  let b = '';
  switch (kind) {
    case 'rect': b = `<rect x="${pad}" y="${pad}" width="${w - 2 * pad}" height="${h - 2 * pad}" ${A}/>`; break;
    case 'round': b = `<rect x="${pad}" y="${pad}" width="${w - 2 * pad}" height="${h - 2 * pad}" rx="${clamp(Math.min(w, h) * 0.2, 4, 26)}" ${A}/>`; break;
    case 'ellipse': b = `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" ${A}/>`; break;
    case 'triangle': b = poly([[cx, pad], [w - pad, h - pad], [pad, h - pad]]); break;
    case 'diamond': b = poly([[cx, pad], [w - pad, cy], [cx, h - pad], [pad, cy]]); break;
    case 'pentagon': b = poly([0, 1, 2, 3, 4].map((i) => [cx + rx * Math.sin((i * 2 * Math.PI) / 5), cy - ry * Math.cos((i * 2 * Math.PI) / 5)])); break;
    case 'hexagon': b = poly([0, 1, 2, 3, 4, 5].map((i) => [cx + rx * Math.cos((i * Math.PI) / 3), cy + ry * Math.sin((i * Math.PI) / 3)])); break;
    case 'star': b = poly(Array.from({ length: 10 }, (_, i) => { const a = (i * Math.PI) / 5 - Math.PI / 2, k = i % 2 ? 0.45 : 1; return [cx + rx * k * Math.cos(a), cy + ry * k * Math.sin(a)]; })); break;
    case 'burst': b = poly(Array.from({ length: 24 }, (_, i) => { const a = (i * Math.PI) / 12 - Math.PI / 2, k = i % 2 ? 0.72 : 1; return [cx + rx * k * Math.cos(a), cy + ry * k * Math.sin(a)]; })); break;
    case 'cross': { const t = Math.min(w, h) * 0.3; b = poly([[cx - t / 2, pad], [cx + t / 2, pad], [cx + t / 2, cy - t / 2], [w - pad, cy - t / 2], [w - pad, cy + t / 2], [cx + t / 2, cy + t / 2], [cx + t / 2, h - pad], [cx - t / 2, h - pad], [cx - t / 2, cy + t / 2], [pad, cy + t / 2], [pad, cy - t / 2], [cx - t / 2, cy - t / 2]]); break; }
    case 'heart': { const s = (x, y) => `${f1(pad + (x / 100) * (w - 2 * pad))} ${f1(pad + (y / 100) * (h - 2 * pad))}`; b = `<path d="M${s(50, 92)}C${s(8, 62)} ${s(2, 28)} ${s(25, 14)}C${s(40, 6)} ${s(50, 18)} ${s(50, 28)}C${s(50, 18)} ${s(60, 6)} ${s(75, 14)}C${s(98, 28)} ${s(92, 62)} ${s(50, 92)}Z" ${A}/>`; break; }
    case 'blockarrow': { const hh = h * 0.3, c = Math.min(w * 0.4, h * 0.8); b = poly([[pad, cy - hh], [w - pad - c, cy - hh], [w - pad - c, pad], [w - pad, cy], [w - pad - c, h - pad], [w - pad - c, cy + hh], [pad, cy + hh]]); break; }
    case 'brace': { const x0 = pad, x1 = w - pad, k = Math.min(w, 28); b = `<path d="M${x0} ${pad}Q${x1} ${pad} ${x1} ${pad + k}V${cy - k}Q${x1} ${cy} ${w - pad + 0} ${cy}Q${x1} ${cy} ${x1} ${cy + k}V${h - pad - k}Q${x1} ${h - pad} ${x0} ${h - pad}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" transform="translate(0,0)"/>`; b = `<path d="M${pad} ${pad}Q${cx} ${pad} ${cx} ${pad + k}V${cy - k}Q${cx} ${cy} ${w - pad} ${cy}Q${cx} ${cy} ${cx} ${cy + k}V${h - pad - k}Q${cx} ${h - pad} ${pad} ${h - pad}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`; break; }
    case 'bracket': b = `<path d="M${w - pad} ${pad}H${pad}V${h - pad}H${w - pad}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`; break;
    default: b = `<rect x="${pad}" y="${pad}" width="${w - 2 * pad}" height="${h - 2 * pad}" ${A}/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="overflow:visible">${defs}${b}</svg>`;
}

// ---------- Стикеры ----------
const heartD = 'M50 88C10 60 6 30 28 18C40 12 50 20 50 30C50 20 60 12 72 18C94 30 90 60 50 88Z';
const starPts = (cx, cy, R, r, n) => Array.from({ length: n * 2 }, (_, i) => { const a = (i * Math.PI) / n - Math.PI / 2, k = i % 2 ? r / R : 1; return f1(cx + R * k * Math.cos(a)) + ',' + f1(cy + R * k * Math.sin(a)); }).join(' ');
const sparkD = (cx, cy, R) => `M${cx} ${cy - R}Q${cx + R * 0.12} ${cy - R * 0.12} ${cx + R} ${cy}Q${cx + R * 0.12} ${cy + R * 0.12} ${cx} ${cy + R}Q${cx - R * 0.12} ${cy + R * 0.12} ${cx - R} ${cy}Q${cx - R * 0.12} ${cy - R * 0.12} ${cx} ${cy - R}Z`;
const petals = (cx, cy, n, R, pr, fill, op = 0.95, ex = '') => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return `<circle cx="${f1(cx + Math.cos(a) * R)}" cy="${f1(cy + Math.sin(a) * R)}" r="${pr}" fill="${fill}" fill-opacity="${op}" ${ex}/>`; }).join('');
const D = (c) => mix(c, '#000000', 0.28);

export const STICKER_CATS = [
  { id: 'cute', name: 'Милое' }, { id: 'study', name: 'Учёба' }, { id: 'nature', name: 'Природа' },
  { id: 'tape', name: 'Ленты' }, { id: 'divider', name: 'Разделители' }, { id: 'doodle', name: 'Каракули' },
];

export const STICKERS = [
  // --- Милое ---
  { id: 'bow', cat: 'cute', name: 'Бант', vb: [100, 100], draw: (a, b) => `<path d="M50 52C34 30 8 24 8 46C8 66 32 70 50 52Z M50 52C66 30 92 24 92 46C92 66 68 70 50 52Z" fill="${a}" stroke="${D(a)}" stroke-width="3" stroke-linejoin="round"/><path d="M50 54L36 84M50 54L64 84" stroke="${D(a)}" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M50 54L36 84L46 80ZM50 54L64 84L54 80Z" fill="${b}" stroke="${D(a)}" stroke-width="2.5" stroke-linejoin="round"/><circle cx="50" cy="52" r="8" fill="${b}" stroke="${D(a)}" stroke-width="3"/>` },
  { id: 'heart', cat: 'cute', name: 'Сердце', vb: [100, 100], draw: (a, b) => `<path d="${heartD}" fill="${a}" stroke="${D(a)}" stroke-width="3.5" stroke-linejoin="round"/><path d="M26 34Q30 24 40 24" stroke="${b}" stroke-width="5" fill="none" stroke-linecap="round" opacity=".9"/>` },
  { id: 'heart2', cat: 'cute', name: 'Сердечки', vb: [100, 100], draw: (a, b) => `<g transform="translate(-8 4) scale(.72)"><path d="${heartD}" fill="${a}" stroke="${D(a)}" stroke-width="4"/></g><g transform="translate(34 40) scale(.55)"><path d="${heartD}" fill="${b}" stroke="${D(b)}" stroke-width="5"/></g>` },
  { id: 'sparkles', cat: 'cute', name: 'Искры', vb: [100, 100], draw: (a, b) => `<path d="${sparkD(40, 56, 34)}" fill="${a}" stroke="${D(a)}" stroke-width="2.5" stroke-linejoin="round"/><path d="${sparkD(76, 24, 16)}" fill="${b}" stroke="${D(b)}" stroke-width="2.5" stroke-linejoin="round"/><path d="${sparkD(78, 78, 10)}" fill="${a}" stroke="${D(a)}" stroke-width="2"/>` },
  { id: 'star', cat: 'cute', name: 'Звезда', vb: [100, 100], draw: (a, b) => `<polygon points="${starPts(50, 52, 42, 19, 5)}" fill="${a}" stroke="${D(a)}" stroke-width="3.5" stroke-linejoin="round"/><circle cx="40" cy="42" r="4" fill="${b}"/>` },
  { id: 'flower', cat: 'cute', name: 'Цветок', vb: [100, 100], draw: (a, b) => `${petals(50, 50, 5, 21, 17, a, 1, `stroke="${D(a)}" stroke-width="2.5"`)}<circle cx="50" cy="50" r="12" fill="${b}" stroke="${D(b)}" stroke-width="2.5"/>` },
  { id: 'daisy', cat: 'cute', name: 'Ромашка', vb: [100, 100], draw: (a, b) => `${Array.from({ length: 10 }, (_, i) => `<ellipse cx="50" cy="22" rx="8" ry="19" fill="${a}" stroke="${D(a)}" stroke-width="2" transform="rotate(${i * 36} 50 50)"/>`).join('')}<circle cx="50" cy="50" r="11" fill="${b}" stroke="${D(b)}" stroke-width="2.5"/>` },
  { id: 'butterfly', cat: 'cute', name: 'Бабочка', vb: [100, 100], draw: (a, b) => `<path d="M50 50C40 14 8 12 12 40C14 56 34 60 50 50Z M50 50C60 14 92 12 88 40C86 56 66 60 50 50Z" fill="${a}" stroke="${D(a)}" stroke-width="3" stroke-linejoin="round"/><path d="M50 52C38 56 22 66 28 82C34 92 46 72 50 52Z M50 52C62 56 78 66 72 82C66 92 54 72 50 52Z" fill="${b}" stroke="${D(b)}" stroke-width="3" stroke-linejoin="round"/><path d="M50 34V74" stroke="${D(a)}" stroke-width="5" stroke-linecap="round"/><path d="M50 36C46 24 42 20 38 18M50 36C54 24 58 20 62 18" stroke="${D(a)}" stroke-width="2.5" fill="none" stroke-linecap="round"/>` },
  { id: 'cloud', cat: 'cute', name: 'Облако', vb: [100, 100], draw: (a, b) => `<path d="M26 74C8 74 6 50 24 48C22 28 46 20 56 36C68 26 90 38 82 56C96 58 94 74 78 74Z" fill="${a}" stroke="${D(a)}" stroke-width="3.5" stroke-linejoin="round"/><path d="M30 60Q36 54 44 58" stroke="${b}" stroke-width="4" fill="none" stroke-linecap="round" opacity=".85"/>` },
  { id: 'rainbow', cat: 'cute', name: 'Радуга', vb: [100, 100], draw: (a, b) => `${['#ef6f7e', '#f7a85c', '#f4d35e', '#8cc98a', '#79b6e6', '#a98be0'].map((c, i) => `<path d="M${6 + i * 6} 76A${44 - i * 6} ${44 - i * 6} 0 0 1 ${94 - i * 6} 76" fill="none" stroke="${c}" stroke-width="6.5" stroke-linecap="butt" opacity=".92"/>`).join('')}<path d="M4 80Q10 70 20 76Q26 68 34 76H6Z M66 76Q74 68 80 76Q90 70 96 80H66Z" fill="#fff" stroke="${D(b)}" stroke-width="2.5" stroke-linejoin="round"/>` },
  { id: 'sun', cat: 'cute', name: 'Солнце', vb: [100, 100], draw: (a, b) => `${Array.from({ length: 12 }, (_, i) => `<path d="M50 8V20" stroke="${b}" stroke-width="5" stroke-linecap="round" transform="rotate(${i * 30} 50 50)"/>`).join('')}<circle cx="50" cy="50" r="22" fill="${a}" stroke="${D(a)}" stroke-width="3.5"/>` },
  { id: 'moon', cat: 'cute', name: 'Луна', vb: [100, 100], draw: (a, b) => `<path d="M66 12A40 40 0 1 0 88 66A32 32 0 0 1 66 12Z" fill="${a}" stroke="${D(a)}" stroke-width="3.5" stroke-linejoin="round"/><path d="${sparkD(80, 28, 9)}" fill="${b}"/>` },
  { id: 'sakura', cat: 'cute', name: 'Сакура', vb: [100, 100], draw: (a, b) => `${Array.from({ length: 5 }, (_, i) => `<path d="M50 50C34 44 34 20 44 10L50 18L56 10C66 20 66 44 50 50Z" fill="${a}" stroke="${D(a)}" stroke-width="2.5" stroke-linejoin="round" transform="rotate(${i * 72} 50 50)"/>`).join('')}${Array.from({ length: 6 }, (_, i) => `<circle cx="${f1(50 + 9 * Math.cos(i))}" cy="${f1(50 + 9 * Math.sin(i))}" r="2.2" fill="${b}"/>`).join('')}<circle cx="50" cy="50" r="4" fill="${b}"/>` },
  { id: 'crown', cat: 'cute', name: 'Корона', vb: [100, 100], draw: (a, b) => `<path d="M12 76L8 32L30 52L50 22L70 52L92 32L88 76Z" fill="${a}" stroke="${D(a)}" stroke-width="3.5" stroke-linejoin="round"/><circle cx="8" cy="30" r="5" fill="${b}"/><circle cx="50" cy="20" r="5" fill="${b}"/><circle cx="92" cy="30" r="5" fill="${b}"/><path d="M14 66H86" stroke="${D(a)}" stroke-width="3"/>` },
  { id: 'mug', cat: 'cute', name: 'Чашка', vb: [100, 100], draw: (a, b) => `<path d="M18 36H72V66Q72 84 54 84H36Q18 84 18 66Z" fill="${a}" stroke="${D(a)}" stroke-width="3.5" stroke-linejoin="round"/><path d="M72 42H80Q92 42 92 54Q92 66 78 66H72" fill="none" stroke="${D(a)}" stroke-width="3.5"/><path d="M34 14Q28 22 34 28M46 14Q40 22 46 28M58 14Q52 22 58 28" stroke="${b}" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="M18 48H72" stroke="${b}" stroke-width="5" opacity=".8"/>` },
  // --- Учёба ---
  { id: 'bulb', cat: 'study', name: 'Лампочка', vb: [100, 100], draw: (a, b) => `<path d="M50 8C28 8 18 26 24 44C28 54 36 58 36 68H64C64 58 72 54 76 44C82 26 72 8 50 8Z" fill="${a}" stroke="${D(a)}" stroke-width="3.5" stroke-linejoin="round"/><rect x="36" y="70" width="28" height="9" rx="3" fill="${b}" stroke="${D(a)}" stroke-width="2.5"/><rect x="41" y="81" width="18" height="8" rx="3" fill="${b}" stroke="${D(a)}" stroke-width="2.5"/><path d="M42 28Q46 22 54 22" stroke="#fff" stroke-width="4.5" fill="none" stroke-linecap="round" opacity=".75"/>` },
  { id: 'pencil', cat: 'study', name: 'Карандаш', vb: [100, 100], draw: (a, b) => `<g transform="rotate(45 50 50)"><rect x="40" y="6" width="20" height="64" rx="2" fill="${a}" stroke="${D(a)}" stroke-width="3"/><rect x="40" y="6" width="20" height="10" rx="2" fill="${b}" stroke="${D(a)}" stroke-width="3"/><path d="M40 70L50 94L60 70Z" fill="#f6e4c8" stroke="${D(a)}" stroke-width="3" stroke-linejoin="round"/><path d="M45 85L50 94L55 85Z" fill="${D(a)}"/></g>` },
  { id: 'book', cat: 'study', name: 'Книга', vb: [100, 100], draw: (a, b) => `<path d="M10 22Q32 14 50 24Q68 14 90 22V80Q68 72 50 82Q32 72 10 80Z" fill="${a}" stroke="${D(a)}" stroke-width="3.5" stroke-linejoin="round"/><path d="M50 24V82" stroke="${D(a)}" stroke-width="3"/><path d="M20 36Q32 32 42 38M20 48Q32 44 42 50M58 38Q68 32 80 36M58 50Q68 44 80 48" stroke="${b}" stroke-width="3.2" fill="none" stroke-linecap="round"/>` },
  { id: 'bookmark', cat: 'study', name: 'Закладка', vb: [100, 100], draw: (a, b) => `<path d="M26 8H74V92L50 70L26 92Z" fill="${a}" stroke="${D(a)}" stroke-width="3.5" stroke-linejoin="round"/><path d="M36 20H64" stroke="${b}" stroke-width="4" stroke-linecap="round"/>` },
  { id: 'clip', cat: 'study', name: 'Скрепка', vb: [100, 100], draw: (a) => `<path d="M62 22V66A14 14 0 0 1 34 66V26A9 9 0 0 1 52 26V62A4.500 4.500 0 0 1 43 62V32" fill="none" stroke="${a}" stroke-width="5" stroke-linecap="round" transform="translate(4 4) scale(.95)"/><path d="M62 22V66A14 14 0 0 1 34 66V26A9 9 0 0 1 52 26V62A4.500 4.500 0 0 1 43 62V32" fill="none" stroke="${D(a)}" stroke-width="1.5" stroke-linecap="round" opacity=".5" transform="translate(4 4) scale(.95)"/>` },
  { id: 'pin', cat: 'study', name: 'Кнопка', vb: [100, 100], draw: (a, b) => `<path d="M50 94L46 62H54Z" fill="#9aa0a8" stroke="#6b7078" stroke-width="2"/><ellipse cx="50" cy="56" rx="26" ry="8" fill="${a}" stroke="${D(a)}" stroke-width="3"/><path d="M34 54C34 30 38 20 42 14H58C62 20 66 30 66 54Z" fill="${a}" stroke="${D(a)}" stroke-width="3" stroke-linejoin="round"/><ellipse cx="50" cy="14" rx="12" ry="5" fill="${b}" stroke="${D(a)}" stroke-width="3"/><path d="M42 30Q44 24 48 22" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round" opacity=".7"/>` },
  { id: 'check', cat: 'study', name: 'Галочка', vb: [100, 100], draw: (a, b) => `<circle cx="50" cy="50" r="40" fill="${b}" stroke="${D(b)}" stroke-width="3.5"/><path d="M28 52L44 68L74 34" fill="none" stroke="${a}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>` },
  { id: 'exclaim', cat: 'study', name: 'Важно!', vb: [100, 100], draw: (a, b) => `<path d="M50 8L94 86H6Z" fill="${b}" stroke="${D(b)}" stroke-width="4" stroke-linejoin="round"/><path d="M50 34V58" stroke="${a}" stroke-width="9" stroke-linecap="round"/><circle cx="50" cy="73" r="5.500" fill="${a}"/>` },
  { id: 'question', cat: 'study', name: 'Вопрос', vb: [100, 100], draw: (a, b) => `<circle cx="50" cy="50" r="40" fill="${b}" stroke="${D(b)}" stroke-width="3.5"/><path d="M36 38C36 22 64 22 64 40C64 52 50 52 50 64" fill="none" stroke="${a}" stroke-width="9" stroke-linecap="round"/><circle cx="50" cy="78" r="5.500" fill="${a}"/>` },
  { id: 'magnifier', cat: 'study', name: 'Лупа', vb: [100, 100], draw: (a, b) => `<circle cx="42" cy="42" r="28" fill="${b}" fill-opacity=".45" stroke="${a}" stroke-width="7"/><path d="M62 62L90 90" stroke="${D(a)}" stroke-width="10" stroke-linecap="round"/><path d="M28 36Q32 28 40 26" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round"/>` },
  { id: 'flag', cat: 'study', name: 'Флажок', vb: [100, 100], draw: (a, b) => `<path d="M24 92V10" stroke="${D(a)}" stroke-width="5" stroke-linecap="round"/><path d="M24 12H78L66 32L78 52H24Z" fill="${a}" stroke="${D(a)}" stroke-width="3.5" stroke-linejoin="round"/>` },
  { id: 'calendar', cat: 'study', name: 'Календарь', vb: [100, 100], draw: (a, b) => `<rect x="12" y="20" width="76" height="68" rx="8" fill="#fff" stroke="${D(a)}" stroke-width="3.5"/><path d="M12 28A8 8 0 0 1 20 20H80A8 8 0 0 1 88 28V42H12Z" fill="${a}" stroke="${D(a)}" stroke-width="3.5" stroke-linejoin="round"/><path d="M30 10V28M70 10V28" stroke="${D(a)}" stroke-width="5" stroke-linecap="round"/>${[0, 1, 2].map((r) => [0, 1, 2, 3].map((c) => `<rect x="${22 + c * 16}" y="${50 + r * 12}" width="9" height="7" rx="2" fill="${(r + c) % 3 ? b : a}" opacity=".85"/>`).join('')).join('')}` },
  // --- Природа ---
  { id: 'leaf', cat: 'nature', name: 'Листик', vb: [100, 100], draw: (a, b) => `<path d="M14 86C10 40 40 10 90 12C92 60 62 92 14 86Z" fill="${a}" stroke="${D(a)}" stroke-width="3.5" stroke-linejoin="round"/><path d="M14 86C34 66 54 44 80 24" fill="none" stroke="${b}" stroke-width="3.500" stroke-linecap="round"/>` },
  { id: 'branch', cat: 'nature', name: 'Веточка', vb: [100, 100], draw: (a, b) => `<path d="M10 92Q40 70 90 12" fill="none" stroke="${D(a)}" stroke-width="4" stroke-linecap="round"/>${[[26, 78, -40], [40, 66, 140], [52, 52, -45], [64, 40, 135], [76, 26, -50], [84, 16, 130]].map(([x, y, r]) => `<path d="M0 0C-6 -10 -6 -22 0 -30C6 -22 6 -10 0 0Z" fill="${a}" stroke="${D(a)}" stroke-width="2.200" transform="translate(${x} ${y}) rotate(${r}) scale(.8)"/>`).join('')}<circle cx="90" cy="12" r="4" fill="${b}"/>` },
  { id: 'lilac', cat: 'nature', name: 'Сирень', vb: [100, 100], draw: (a, b) => `<path d="M50 96V50" stroke="#7fa072" stroke-width="4" stroke-linecap="round"/>${[[50, 18, 7], [40, 28, 7], [60, 28, 7], [34, 40, 7], [50, 38, 7], [66, 40, 7], [42, 50, 6.5], [58, 50, 6.500], [50, 60, 6], [50, 8, 5]].map(([x, y, r], i) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${i % 2 ? a : b}" stroke="${D(a)}" stroke-width="1.8"/>`).join('')}<path d="M50 76C38 72 28 76 22 86C34 88 44 84 50 76ZM50 82C62 78 72 82 78 92C66 94 56 90 50 82Z" fill="#8fb682" stroke="#5f8553" stroke-width="2.5" stroke-linejoin="round"/>` },
  { id: 'cherry', cat: 'nature', name: 'Вишни', vb: [100, 100], draw: (a, b) => `<path d="M30 74Q36 36 62 14M72 70Q70 40 62 14" fill="none" stroke="#6f9a62" stroke-width="3.500" stroke-linecap="round"/><circle cx="30" cy="76" r="15" fill="${a}" stroke="${D(a)}" stroke-width="3.500"/><circle cx="72" cy="72" r="15" fill="${a}" stroke="${D(a)}" stroke-width="3.500"/><path d="M62 14C74 8 86 12 90 22C78 26 68 22 62 14Z" fill="#8fb682" stroke="#5f8553" stroke-width="2.5"/><path d="M24 70Q26 64 32 62M66 66Q68 60 74 58" stroke="#fff" stroke-width="3.500" fill="none" stroke-linecap="round" opacity=".7"/>` },
  { id: 'bean', cat: 'nature', name: 'Кофейные зёрна', vb: [100, 100], draw: (a, b) => [[32, 36, -30], [66, 30, 25], [52, 66, 80], [24, 70, 10]].map(([x, y, r]) => `<g transform="translate(${x} ${y}) rotate(${r})"><ellipse rx="17" ry="24" fill="${a}" stroke="${D(a)}" stroke-width="3"/><path d="M0 -22C-8 -8 8 8 0 22" fill="none" stroke="${b}" stroke-width="3.500" stroke-linecap="round"/></g>`).join('') },
  // --- Ленты (васи-тейп) ---
  ...['plain', 'stripe', 'dots', 'check', 'zig', 'flower'].map((k, i) => ({
    id: 'tape-' + k, cat: 'tape', name: ['Лента однотонная', 'Лента в полоску', 'Лента в горошек', 'Лента в клетку', 'Лента зигзаг', 'Лента с цветочками'][i], vb: [200, 50], tape: true,
    draw: (a, b) => {
      const z = (() => { let l = '', r = ''; for (let y = 0; y < 50; y += 8) { l += `L${y % 16 ? 0 : 4} ${y}`; r += `L${y % 16 ? 200 : 196} ${50 - y}`; } return `M4 0${l}L4 50H196L196 50${r}L196 0Z`; })();
      let pat = '';
      if (k === 'stripe') pat = Array.from({ length: 14 }, (_, j) => `<rect x="${j * 16}" y="0" width="8" height="50" fill="${b}" opacity=".75"/>`).join('');
      if (k === 'dots') pat = Array.from({ length: 4 }, (_, r) => Array.from({ length: 13 }, (_, c) => `<circle cx="${12 + c * 16 + (r % 2) * 8}" cy="${8 + r * 12}" r="3.2" fill="${b}"/>`).join('')).join('');
      if (k === 'check') pat = Array.from({ length: 13 }, (_, j) => `<rect x="${j * 16}" y="0" width="8" height="50" fill="${b}" opacity=".45"/>`).join('') + Array.from({ length: 4 }, (_, j) => `<rect x="0" y="${j * 16}" width="200" height="8" fill="${b}" opacity=".45"/>`).join('');
      if (k === 'zig') pat = `<path d="${Array.from({ length: 26 }, (_, j) => `${j ? 'L' : 'M'}${j * 8} ${j % 2 ? 36 : 14}`).join('')}" fill="none" stroke="${b}" stroke-width="4"/>`;
      if (k === 'flower') pat = Array.from({ length: 6 }, (_, j) => `<g transform="translate(${18 + j * 33} ${j % 2 ? 18 : 32})">${petals(0, 0, 5, 5, 4, b, 0.95)}<circle r="2.5" fill="#fff"/></g>`).join('');
      const cid = 'tp' + Math.random().toString(36).slice(2, 7);
      return `<clipPath id="${cid}"><path d="${z}"/></clipPath><path d="${z}" fill="${a}" fill-opacity=".92"/><g clip-path="url(#${cid})">${pat}</g><path d="${z}" fill="none" stroke="${D(a)}" stroke-opacity=".35" stroke-width="1.5"/>`;
    },
  })),
  // --- Разделители ---
  { id: 'div-dash', cat: 'divider', name: 'Пунктир', vb: [300, 30], draw: (a) => `<path d="M6 15H294" stroke="${a}" stroke-width="3.500" stroke-dasharray="12 9" stroke-linecap="round"/>` },
  { id: 'div-dots', cat: 'divider', name: 'Точки', vb: [300, 30], draw: (a) => Array.from({ length: 15 }, (_, i) => `<circle cx="${12 + i * 20.5}" cy="15" r="${i % 2 ? 3 : 4.500}" fill="${a}"/>`).join('') },
  { id: 'div-wave', cat: 'divider', name: 'Волна', vb: [300, 30], draw: (a) => `<path d="${Array.from({ length: 16 }, (_, i) => `${i ? 'Q' + (6 + i * 18 - 9) + ' ' + (i % 2 ? 3 : 27) + ' ' + (6 + i * 18) + ' 15' : 'M6 15'}`).join('')}" fill="none" stroke="${a}" stroke-width="3.500" stroke-linecap="round"/>` },
  { id: 'div-hearts', cat: 'divider', name: 'Сердечки', vb: [300, 30], draw: (a, b) => `<path d="M6 15H110M190 15H294" stroke="${b}" stroke-width="2.500" stroke-linecap="round"/>${[[130, 0.34], [150, 0.5], [170, 0.34]].map(([x, s], i) => `<path d="${heartD}" fill="${i === 1 ? a : b}" transform="translate(${x - 50 * s} ${15 - 52 * s}) scale(${s})"/>`).join('')}` },
  { id: 'div-stars', cat: 'divider', name: 'Звёзды', vb: [300, 30], draw: (a, b) => `<path d="M6 15H116M184 15H294" stroke="${b}" stroke-width="2.500" stroke-linecap="round"/>${[130, 150, 170].map((x, i) => `<polygon points="${starPts(x, 15, i === 1 ? 11 : 7, i === 1 ? 4.500 : 3, 5)}" fill="${i === 1 ? a : b}"/>`).join('')}` },
  { id: 'div-flowers', cat: 'divider', name: 'Цветочки', vb: [300, 30], draw: (a, b) => `<path d="M6 15H100M200 15H294" stroke="${b}" stroke-width="2.500" stroke-linecap="round" stroke-dasharray="3 6"/>${[120, 150, 180].map((x, i) => `<g transform="translate(${x} 15)">${petals(0, 0, 5, i === 1 ? 6 : 4, i === 1 ? 5 : 3.500, i === 1 ? a : b)}<circle r="2.500" fill="#fff"/></g>`).join('')}` },
  { id: 'div-ribbon', cat: 'divider', name: 'Бантик', vb: [300, 30], draw: (a, b) => `<path d="M6 15H128M172 15H294" stroke="${a}" stroke-width="3" stroke-linecap="round"/><path d="M150 15C140 4 128 4 128 15C128 26 140 26 150 15ZM150 15C160 4 172 4 172 15C172 26 160 26 150 15Z" fill="${b}" stroke="${D(b)}" stroke-width="2.5"/><circle cx="150" cy="15" r="4" fill="${a}"/>` },
  // --- Каракули ---
  { id: 'arrow-curl', cat: 'doodle', name: 'Стрелка-завиток', vb: [100, 100], draw: (a) => `<path d="M14 80C14 40 44 24 62 38C78 52 60 74 48 62C38 52 52 40 66 44C74 46 80 40 84 30" fill="none" stroke="${a}" stroke-width="4.500" stroke-linecap="round"/><path d="M72 24L86 28L82 42" fill="none" stroke="${a}" stroke-width="4.500" stroke-linecap="round" stroke-linejoin="round"/>` },
  { id: 'arrow-sq', cat: 'doodle', name: 'Стрелка волной', vb: [100, 100], draw: (a) => `<path d="M8 70C24 40 36 80 50 52C62 28 76 46 88 30" fill="none" stroke="${a}" stroke-width="4.500" stroke-linecap="round"/><path d="M74 24L90 28L84 44" fill="none" stroke="${a}" stroke-width="4.500" stroke-linecap="round" stroke-linejoin="round"/>` },
  { id: 'swoosh', cat: 'doodle', name: 'Росчерк', vb: [200, 40], draw: (a) => `<path d="M6 28C40 12 80 34 120 22C150 14 176 18 194 10" fill="none" stroke="${a}" stroke-width="5" stroke-linecap="round"/><path d="M30 34C70 26 110 36 150 30" fill="none" stroke="${a}" stroke-width="2.500" stroke-linecap="round" opacity=".7"/>` },
  { id: 'scribble', cat: 'doodle', name: 'Обводка-кружок', vb: [100, 100], draw: (a) => `<path d="M52 12C24 12 8 34 12 58C16 80 44 92 68 84C92 76 94 40 76 24C62 12 34 14 22 30" fill="none" stroke="${a}" stroke-width="4.500" stroke-linecap="round"/>` },
  { id: 'burst', cat: 'doodle', name: 'Вспышка', vb: [100, 100], draw: (a, b) => `<polygon points="${starPts(50, 50, 44, 28, 12)}" fill="${a}" stroke="${D(a)}" stroke-width="3.500" stroke-linejoin="round"/><polygon points="${starPts(50, 50, 30, 20, 12)}" fill="${b}" opacity=".8"/>` },
  { id: 'speech', cat: 'doodle', name: 'Мысль', vb: [100, 100], draw: (a, b) => `<path d="M24 66C6 62 6 34 26 32C28 14 54 8 64 24C80 18 96 36 84 52C94 64 78 76 66 68C58 74 44 74 40 66C34 70 28 68 24 66Z" fill="${a}" stroke="${D(a)}" stroke-width="3.500" stroke-linejoin="round"/><circle cx="24" cy="82" r="6" fill="${a}" stroke="${D(a)}" stroke-width="3"/><circle cx="12" cy="92" r="3.500" fill="${a}" stroke="${D(a)}" stroke-width="2.500"/>` },
  { id: 'underline-w', cat: 'doodle', name: 'Волнистая линия', vb: [200, 30], draw: (a) => `<path d="${Array.from({ length: 22 }, (_, i) => `${i ? 'Q' + (4 + i * 9 - 4.5) + ' ' + (i % 2 ? 4 : 26) + ' ' + (4 + i * 9) + ' 15' : 'M4 15'}`).join('')}" fill="none" stroke="${a}" stroke-width="4" stroke-linecap="round"/>` },
];
export const stickerById = (id) => STICKERS.find((s) => s.id === id);

export function stickerSVG(id, c1, c2, w, h) {
  const s = stickerById(id); if (!s) return '';
  const [vw, vh] = s.vb;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="xMidYMid meet" style="overflow:visible">${s.draw(c1, c2)}</svg>`;
}
// какие из двух цветов участвуют в рисунке стикера
export function stickerColorUse(id) {
  const s = stickerById(id); if (!s) return [false, false];
  const draw = (a, b) => s.draw(a, b).replace(/tp[a-z0-9]{1,5}\b/g, ''); // без случайных id у лент
  const base = draw('#111111', '#222222');
  return [draw('#eeeeee', '#222222') !== base, draw('#111111', '#eeeeee') !== base];
}
export function stickerDefaultSize(id) {
  const s = stickerById(id); const [vw, vh] = s.vb;
  const base = s.tape ? 220 : vw >= 200 ? 240 : 96;
  return [base, Math.round((base * vh) / vw)];
}

// Стрелки-соединения: наконечники
export function arrowHeadPath(kind, x, y, ang, size) {
  const c = Math.cos(ang), s = Math.sin(ang);
  const P = (dx, dy) => `${f1(x + dx * c - dy * s)} ${f1(y + dx * s + dy * c)}`;
  switch (kind) {
    case 'open': return { d: `M${P(-size, -size * 0.55)}L${P(0, 0)}L${P(-size, size * 0.55)}`, fill: false };
    case 'filled': return { d: `M${P(0, 0)}L${P(-size, -size * 0.5)}L${P(-size * 0.8, 0)}L${P(-size, size * 0.5)}Z`, fill: true };
    case 'triangle': return { d: `M${P(0, 0)}L${P(-size, -size * 0.55)}L${P(-size, size * 0.55)}Z`, fill: false };
    case 'dot': { const r = size * 0.35; return { d: `M${P(-r, 0)}a${r} ${r} 0 1 0 ${f1(2 * r * c)} ${f1(2 * r * s)}a${r} ${r} 0 1 0 ${f1(-2 * r * c)} ${f1(-2 * r * s)}Z`, fill: true }; }
    default: return null;
  }
}
