// Общие элементы интерфейса: всплывающие панели, выбор цвета, ползунки
import { h, clamp, hexToHsv, hsvToHex, uid } from './util.js';
import { STD_COLORS, PASTEL_COLORS } from './themes.js';
import { ico } from './icons.js';
import * as M from './model.js';

// keep — панель, из которой открывают вложенную: её и её «родителей» не трогаем
export function closeAllPopovers(keep = null) {
  const chain = new Set(); for (let k = keep; k; k = k.__parent) chain.add(k);
  document.querySelectorAll('.popover').forEach((p) => { if (chain.has(p)) return; p.__onClose && p.__onClose(); p.remove(); });
}

// Показать панель рядом с якорем (элемент или прямоугольник)
export function popover(anchor, content, { side = 'auto', cls = '', onClose, keep = false, width } = {}) {
  const parent = anchor && anchor.closest ? anchor.closest('.popover') : null;
  closeAllPopovers(parent);
  const p = h('div', { class: 'popover ' + cls }, content);
  p.__parent = parent;
  if (width) p.style.width = width + 'px';
  p.__onClose = onClose;
  document.body.append(p);
  const place = () => {
    const a = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : anchor;
    const r = p.getBoundingClientRect();
    let x, y;
    const below = a.bottom + r.height + 10 < innerHeight, above = a.top - r.height - 10 > 0;
    const sd = side === 'auto' ? (a.top > innerHeight / 2 && above ? 'top' : below ? 'bottom' : a.left > innerWidth / 2 ? 'left' : 'right') : side;
    if (sd === 'top') { x = a.left + a.width / 2 - r.width / 2; y = a.top - r.height - 10; }
    else if (sd === 'bottom') { x = a.left + a.width / 2 - r.width / 2; y = a.bottom + 10; }
    else if (sd === 'left') { x = a.left - r.width - 10; y = a.top + a.height / 2 - r.height / 2; }
    else { x = a.right + 10; y = a.top + a.height / 2 - r.height / 2; }
    p.style.left = clamp(x, 8, innerWidth - r.width - 8) + 'px';
    p.style.top = clamp(y, 8, innerHeight - r.height - 8) + 'px';
  };
  place(); requestAnimationFrame(place);
  p.__place = place;
  const off = (e) => {
    if (p.contains(e.target) || (anchor.contains && anchor.contains(e.target)) || e.target.closest('.popover')) return;
    p.__onClose && p.__onClose(); p.remove(); removeEventListener('pointerdown', off, true);
  };
  if (!keep) setTimeout(() => addEventListener('pointerdown', off, true), 0);
  return p;
}

export function slider({ min = 0, max = 100, step = 1, value = 0, onInput, label, fmt = (v) => v }) {
  const out = h('span', { class: 'sl-val' }, fmt(value));
  const inp = h('input', { type: 'range', min, max, step, value });
  inp.addEventListener('input', () => { out.textContent = fmt(+inp.value); onInput && onInput(+inp.value); });
  return h('label', { class: 'slider' }, label ? h('span', { class: 'sl-lab' }, label) : null, inp, out);
}

export function seg(options, value, onPick, cls = '') {
  const wrap = h('div', { class: 'seg ' + cls });
  options.forEach((o) => {
    const b = h('button', { class: 'seg-b' + (o.id === value ? ' on' : ''), title: o.title || o.name || '', onclick: () => { [...wrap.children].forEach((c) => c.classList.remove('on')); b.classList.add('on'); onPick(o.id); } }, o.html ? h('span', { html: o.html }) : (o.name || o.label));
    wrap.append(b);
  });
  return wrap;
}

export function swatch(color, size = 22) {
  return h('span', { class: 'sw', style: { background: color === 'none' || !color ? 'repeating-linear-gradient(45deg,#fff 0 4px,#ddd 4px 8px)' : color, width: size + 'px', height: size + 'px' } });
}

// Кнопка-образец цвета, открывающая палитру
export function colorButton(value, onChange, { allowNone = false, title = 'Цвет' } = {}) {
  const b = h('button', { class: 'colorbtn', title }, swatch(value, 24));
  b.addEventListener('click', () => {
    colorPopover(b, value, (c) => { value = c; b.replaceChildren(swatch(c, 24)); onChange(c); }, { allowNone });
  });
  b.setValue = (c) => { value = c; b.replaceChildren(swatch(c, 24)); };
  return b;
}

export async function colorPopover(anchor, value, onPick, { allowNone = false } = {}) {
  const pals = await M.palettes.list();
  if (anchor.isConnected === false) return; // панель успели закрыть
  const box = h('div', { class: 'colorpop' });
  const pick = (c) => {
    addRecent(c); value = c;
    box.querySelectorAll('.cgrid .cell').forEach((b) => b.classList.toggle('on', (b.title || b.dataset.tip) === c));
    if (/^#[0-9a-f]{6}$/i.test(c)) { [hh, ss, vv] = hexToHsv(c); upd(false); }
    onPick(c);
  };
  const grid = (colors, label) => h('div', { class: 'cgroup' }, h('div', { class: 'clabel' }, label),
    h('div', { class: 'cgrid' }, colors.map((c) => h('button', { class: 'cell' + (c === value ? ' on' : ''), style: { background: c }, title: c, onclick: () => pick(c) }))));
  if (allowNone) box.append(h('div', { class: 'cgroup' }, h('button', { class: 'btn small', onclick: () => onPick('none') }, 'Без цвета')));
  box.append(grid(STD_COLORS, 'Основные'), grid(PASTEL_COLORS, 'Пастельные'));
  if (M.settings.recentColors.length) box.append(grid(M.settings.recentColors, 'Недавние'));
  pals.forEach((p) => {
    const g = grid(p.colors, p.name);
    g.querySelector('.clabel').append(h('button', { class: 'tiny', title: 'Удалить палитру', onclick: async () => { await M.palettes.remove(p.id); g.remove(); } }, '×'));
    box.append(g);
  });
  // своя палитра: круг (оттенок) + квадрат (насыщенность / яркость)
  var [hh, ss, vv] = hexToHsv(/^#/.test(value) ? value : '#b9a3e6');
  const sv = h('div', { class: 'sv' }, h('i', { class: 'knob' }));
  const hue = h('div', { class: 'hue' }, h('i', { class: 'knob' }));
  const hex = h('input', { class: 'inp hex', value: hsvToHex(hh, ss, vv), maxlength: 7 });
  const prev = h('span', { class: 'prev' });
  const mine = [];
  const upd = (commit = false) => {
    const c = hsvToHex(hh, ss, vv); sv.style.background = `linear-gradient(to top,#000,transparent),linear-gradient(to right,#fff,hsl(${hh},100%,50%))`;
    sv.firstChild.style.left = ss * 100 + '%'; sv.firstChild.style.top = (1 - vv) * 100 + '%'; hue.firstChild.style.left = (hh / 360) * 100 + '%';
    hex.value = c; prev.style.background = c; if (commit) onPick(c);
  };
  const drag = (el, fn) => { const mv = (e) => { const r = el.getBoundingClientRect(); fn(clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)); upd(true); };
    el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); mv(e); el.onpointermove = mv; el.onpointerup = () => { el.onpointermove = null; addRecent(hsvToHex(hh, ss, vv)); }; }); };
  drag(sv, (x, y) => { ss = x; vv = 1 - y; }); drag(hue, (x) => { hh = x * 359.9; });
  hex.addEventListener('change', () => { if (/^#[0-9a-f]{6}$/i.test(hex.value)) { [hh, ss, vv] = hexToHsv(hex.value); upd(true); } });
  hue.style.background = 'linear-gradient(to right,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)';
  const saveBtn = h('button', { class: 'btn small', onclick: async () => {
    const c = hsvToHex(hh, ss, vv); let p = pals.find((x) => x.name === 'Моя палитра');
    if (!p) p = { id: uid(), name: 'Моя палитра', colors: [] };
    if (!p.colors.includes(c)) p.colors.push(c); await M.palettes.save(p); saveBtn.textContent = 'Добавлено ✓';
  } }, '+ В мою палитру');
  box.append(h('div', { class: 'cgroup' }, h('div', { class: 'clabel' }, 'Свой цвет'), sv, hue, h('div', { class: 'row' }, prev, hex, saveBtn)));
  box.append(h('div', { class: 'row', style: { justifyContent: 'flex-end' } }, h('button', { class: 'btn small primary', onclick: (e) => e.currentTarget.closest('.popover').remove() }, 'Готово')));
  upd();
  popover(anchor, box, { cls: 'pop-color', width: 268 });
}
function addRecent(c) {
  if (!/^#/.test(c)) return;
  const r = M.settings.recentColors.filter((x) => x !== c); r.unshift(c); M.settings.recentColors = r.slice(0, 12); M.saveSettings();
}

export const iconBtn = (name, title, onclick, cls = '') => h('button', { class: 'ibtn ' + cls, title, onclick }, ico(name, 20));

// ---------- Быстрые подсказки к кнопкам ----------
(function fastTips() {
  let tip = null, timer = 0, cur = null, hideT = 0;
  const ensure = () => { if (!tip) { tip = document.createElement('div'); tip.className = 'ftip'; document.body.append(tip); } return tip; };
  const textOf = (el) => { if (el.hasAttribute('title')) { const t = el.getAttribute('title'); if (t) el.dataset.tip = t; el.removeAttribute('title'); } return el.dataset.tip || ''; };
  const show = (el) => {
    const t = textOf(el); if (!t || !el.isConnected) return; const d = ensure(); d.textContent = t; d.classList.add('on');
    const r = el.getBoundingClientRect(); const w = d.offsetWidth, hh = d.offsetHeight;
    let x = r.left + r.width / 2 - w / 2, y = r.bottom + 6; if (y + hh > innerHeight - 4) y = r.top - hh - 6;
    d.style.left = Math.max(4, Math.min(innerWidth - w - 4, x)) + 'px'; d.style.top = Math.max(4, y) + 'px';
  };
  const hide = () => { clearTimeout(timer); cur = null; if (tip) tip.classList.remove('on'); };
  const target = (e) => e.target && e.target.closest && e.target.closest('[title],[data-tip]');
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return; const el = target(e); if (el === cur) return; hide(); if (!el) return;
    textOf(el); cur = el; timer = setTimeout(() => show(el), 120);
  }, true);
  document.addEventListener('pointerout', (e) => { if (e.pointerType !== 'mouse') return; const el = target(e); if (el && el === cur && !el.contains(e.relatedTarget)) hide(); }, true);
  document.addEventListener('pointerdown', (e) => {
    hide(); if (e.pointerType === 'mouse') return; const el = target(e); if (!el) return; textOf(el);
    cur = el; timer = setTimeout(() => { show(el); clearTimeout(hideT); hideT = setTimeout(hide, 1600); }, 450);
  }, true);
  document.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') clearTimeout(timer); }, true);
  document.addEventListener('scroll', hide, true); document.addEventListener('keydown', hide, true);
})();
