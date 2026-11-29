// Общие вспомогательные функции
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const clone = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function debounce(fn, ms) {
  let t;
  const f = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  f.flush = (...a) => { clearTimeout(t); fn(...a); };
  f.cancel = () => clearTimeout(t);
  return f;
}

// Детерминированный генератор случайных чисел
export function rng(seed = 1) {
  let a = typeof seed === 'string' ? [...seed].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7) : seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Мини-hyperscript: h('div', {class:'a', onclick:fn, style:{...}, dataset:{...}}, ...children)
export function h(tag, attrs, ...kids) {
  const el = tag.startsWith('svg:')
    ? document.createElementNS('http://www.w3.org/2000/svg', tag.slice(4))
    : document.createElement(tag);
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.setAttribute('class', v);
    else if (k === 'style' && typeof v === 'object') { for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv; } }
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  const add = (k) => {
    if (k === null || k === undefined || k === false) return;
    if (Array.isArray(k)) return k.forEach(add);
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  };
  kids.forEach(add);
  return el;
}

export function svgIcon(path, size = 24, extra = '') {
  const s = document.createElement('span');
  s.className = 'ico';
  s.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra}>${path}</svg>`;
  return s;
}

let toastEl, toastTimer;
export function toast(msg, ms = 2200) {
  if (!toastEl) { toastEl = h('div', { class: 'toast' }); document.body.append(toastEl); }
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
}

// Модальное окно. buttons: [{label, primary, onClick(close) -> false чтобы не закрывать}]
export function openDialog({ title, content, buttons = [], wide = false, className = '', onClose } = {}) {
  const overlay = h('div', { class: 'overlay' });
  const box = h('div', { class: 'dialog ' + (wide ? 'wide ' : '') + className });
  const close = (v) => { overlay.remove(); onClose && onClose(v); };
  box.append(h('div', { class: 'dialog-head' }, h('div', { class: 'dialog-title' }, title || ''), h('button', { class: 'x', title: 'Закрыть', onclick: () => close() }, '×')));
  const body = h('div', { class: 'dialog-body' });
  if (typeof content === 'string') body.innerHTML = content; else if (content) body.append(content);
  box.append(body);
  if (buttons.length) {
    box.append(h('div', { class: 'dialog-foot' }, buttons.map((b) =>
      h('button', { class: 'btn ' + (b.primary ? 'primary' : '') + (b.danger ? ' danger' : ''), onclick: async () => { const r = b.onClick ? await b.onClick(close) : undefined; if (r !== false) close(b.value); } }, b.label))));
  }
  overlay.append(box);
  overlay.addEventListener('pointerdown', (e) => { if (e.target === overlay) close(); });
  document.body.append(overlay);
  return { close, body, box };
}

export function confirmDialog(text, { ok = 'Да', cancel = 'Отмена', danger = false, title = 'Подтверждение' } = {}) {
  return new Promise((res) => {
    openDialog({ title, content: h('p', {}, text), onClose: (v) => res(v === true),
      buttons: [{ label: cancel, value: false }, { label: ok, primary: true, danger, value: true }] });
  });
}

export function promptDialog(title, value = '', { ok = 'Готово', placeholder = '' } = {}) {
  return new Promise((res) => {
    const input = h('input', { type: 'text', class: 'inp', value, placeholder });
    const d = openDialog({ title, content: input, onClose: (v) => res(v === undefined ? null : v),
      buttons: [{ label: 'Отмена', value: null }, { label: ok, primary: true, onClick: (close) => { close(input.value.trim()); return false; } }] });
    setTimeout(() => { input.focus(); input.select(); }, 30);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') d.close(input.value.trim()); });
  });
}

// Всплывающее меню рядом с точкой. items: [{label, icon?, onClick, danger?, sep?}]
export function popupMenu(x, y, items, { className = '' } = {}) {
  document.querySelectorAll('.popmenu').forEach((m) => m.remove());
  const m = h('div', { class: 'popmenu ' + className });
  items.forEach((it) => {
    if (it.sep) return m.append(h('div', { class: 'sep' }));
    m.append(h('button', { class: 'pm-item' + (it.danger ? ' danger' : ''), onclick: () => { m.remove(); it.onClick && it.onClick(); } }, it.label));
  });
  document.body.append(m);
  const r = m.getBoundingClientRect();
  m.style.left = clamp(x, 6, innerWidth - r.width - 6) + 'px';
  m.style.top = clamp(y, 6, innerHeight - r.height - 6) + 'px';
  const off = (e) => { if (!m.contains(e.target)) { m.remove(); removeEventListener('pointerdown', off, true); } };
  setTimeout(() => addEventListener('pointerdown', off, true), 0);
  return m;
}

export function download(blob, name) {
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}

export const readAsDataURL = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
export const readAsText = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsText(blob); });
export async function dataURLToBlob(url) { return (await fetch(url)).blob(); }

export function pickFile(accept = '*/*', multiple = false) {
  return new Promise((res) => {
    const i = h('input', { type: 'file', accept, multiple: multiple || null, style: { display: 'none' } });
    i.addEventListener('change', () => { res([...i.files]); i.remove(); });
    i.addEventListener('cancel', () => { res([]); i.remove(); });
    document.body.append(i); i.click();
  });
}

export function loadImage(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}

// Вписывает картинку в max-размер и возвращает Blob (JPEG/PNG)
export async function downscaleImage(file, max = 2400, type = null) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    if (k === 1 && file.size < 1.5e6) return { blob: file, w: img.naturalWidth, h: img.naturalHeight };
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const t = type || (file.type === 'image/png' ? 'image/png' : 'image/jpeg');
    const blob = await new Promise((r) => c.toBlob(r, t, 0.9));
    return { blob, w: c.width, h: c.height };
  } finally { URL.revokeObjectURL(url); }
}

// Геометрия
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export function bboxOfPoints(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < pts.length; i += 2) { x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]); y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
export function pointInPolygon(px, py, poly) { // poly: flat [x,y,...]
  let inside = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const xi = poly[i], yi = poly[i + 1], xj = poly[j], yj = poly[j + 1];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function rectsIntersect(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }

// HSV <-> HEX
export function hexToRgb(hex) {
  let s = String(hex).replace('#', '');
  if (s.length === 3) s = [...s].map((c) => c + c).join('');
  const n = parseInt(s.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export const rgbToHex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
export function hsvToHex(hh, s, v) {
  const f = (n, k = (n + hh / 60) % 6) => v - v * s * Math.max(Math.min(k, 4 - k, 1), 0);
  return rgbToHex(f(5) * 255, f(3) * 255, f(1) * 255);
}
export function hexToHsv(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let hh = 0;
  if (d) { if (mx === r) hh = ((g - b) / d) % 6; else if (mx === g) hh = (b - r) / d + 2; else hh = (r - g) / d + 4; hh *= 60; if (hh < 0) hh += 360; }
  return [hh, mx ? d / mx : 0, mx];
}
export function mix(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return rgbToHex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t);
}
export function luminance(hex) { const [r, g, b] = hexToRgb(hex); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; }

export const PAGE_SIZES = { A4: [794, 1123], A5: [559, 794], A6: [397, 559] };
export function pageSize(format, orient) {
  const [w, h] = PAGE_SIZES[format] || PAGE_SIZES.A4;
  return orient === 'landscape' ? [h, w] : [w, h];
}
