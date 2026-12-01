// Дополнительные операции редактора: листы доски, оглавление, вставка/перетаскивание картинок, выбор ячеек
import { Editor } from './editor.js';
import { newObj } from './objects.js';
import * as M from './model.js';
import { pageSize, h, openDialog, toast } from './util.js';
import { popover, closeAllPopovers } from './ui.js';
import { buildStatic } from './pageview.js';
import { moveStroke } from './ink.js';
import { textToHTML } from './richtext.js';

const P = Editor.prototype;

P.pageOrderChanged = async function () { this.pages = new Map([...this.pages].filter(([id]) => this.nb.pageOrder.includes(id))); this.cur = Math.min(this.cur, this.nb.pageOrder.length - 1); await this.reloadAfterReorder(); };

P.addSheet = function () {
  const pageId = this.layout[0].id; const page = this.pages.get(pageId);
  const [pw, ph] = pageSize(this.nb.format, this.nb.orient);
  const sheets = page.objects.filter((o) => o.type === 'sheet');
  let x = 0, y = 0;
  if (sheets.length) { x = Math.max(...sheets.map((q) => q.x + q.w)) + 80; y = Math.min(...sheets.map((q) => q.y)); }
  const o = newObj('sheet', { x, y, w: pw, h: ph, n: sheets.length + 1 });
  this.addObjs(pageId, [o], { select: false });
  requestAnimationFrame(() => { this._forceFit = true; this.fit(true); this._forceFit = false; });
};

P.insertTOC = async function () {
  const items = [];
  for (let i = 0; i < this.nb.pageOrder.length; i++) {
    const p = this.pages.get(this.nb.pageOrder[i]) || await M.getPage(this.nb.pageOrder[i]);
    M.pageHeadings(p).forEach((hh) => items.push({ ...hh, i, pid: p.id }));
  }
  if (!items.length) { this.app.toast('Заголовков пока нет'); return; }
  const esc = (t) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const html = '<h1 data-h="1">Оглавление</h1>' + items.map((it) => `<p style="margin-left:${(it.level - 1) * 14}px"><a href="#" data-nb="${this.nb.id}" data-pg="${it.pid}">${esc(it.text)}</a> — ${it.i + 1}</p>`).join('');
  const pageId = this.activePageId(); const e = this.layout.find((x) => x.id === pageId) || this.layout[0];
  const o = newObj('text', { x: 60, y: 60, w: Math.min(520, (e.w || 520) - 120), html });
  this.addObjs(pageId, [o]);
};

// вставка из буфера обмена и перетаскивание файлов
const _build = P.buildUI;
P.buildUI = function () {
  _build.call(this);
  this.on(window, 'paste', (e) => {
    if (!this.root.isConnected) return;
    if (e.target.closest && e.target.closest('input,textarea,.tx-in[data-editing="1"]')) return;
    const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
    if (files.length) { e.preventDefault(); files.forEach((f) => this.insertImageFile(f)); return; }
    if (this.app.clipboard) { e.preventDefault(); this.pasteSel(); return; }
    const t = e.clipboardData?.getData('text/plain'); if (t && t.trim()) { e.preventDefault(); this.pasteText(t); }
  });
  this.on(this.stage, 'dragover', (e) => e.preventDefault());
  this.on(this.stage, 'drop', (e) => {
    const files = [...(e.dataTransfer?.files || [])].filter((f) => f.type.startsWith('image/')); if (!files.length) return;
    e.preventDefault();
    const [wx, wy] = this.toWorld(e.clientX, e.clientY); const pg = this.pageAtWorld(wx, wy, 0) || { e: this.layout[0] };
    files.forEach((f) => this.insertImageFile(f, { x: wx - pg.e.x, y: wy - pg.e.y }));
  });
  // выбор диапазона ячеек таблицы: Shift + клик
  this.on(this.stage, 'pointerdown', (e) => {
    const td = e.target.closest && e.target.closest('td'); if (!td) return;
    const r = +td.dataset.r, c = +td.dataset.c;
    if (e.shiftKey && this.tableCell) { const [r0, c0] = this.tableCell.split(',').map(Number); this.cellRange = { r0: Math.min(r0, r), c0: Math.min(c0, c), r1: Math.max(r0, r), c1: Math.max(c0, c) }; td.closest('table').querySelectorAll('td').forEach((t) => t.classList.toggle('csel', +t.dataset.r >= this.cellRange.r0 && +t.dataset.r <= this.cellRange.r1 && +t.dataset.c >= this.cellRange.c0 && +t.dataset.c <= this.cellRange.c1)); }
    else { this.cellRange = null; this.tableCell = r + ',' + c; td.closest('table').querySelectorAll('.csel').forEach((t) => t.classList.remove('csel')); }
  }, true);
  // ссылки в режиме чтения/просмотра
  this.on(this.stage, 'click', (e) => { const a = e.target.closest && e.target.closest('a'); if (a && !(this.editing && this.editing.inn.contains(a))) { e.preventDefault(); this.app.openLink(a); } });
};
P.pasteText = function (t) {
  const pageId = this.activePageId(); const e = this.layout.find((x) => x.id === pageId) || this.layout[0];
  const [wx, wy] = this.toWorld(this.rect.left + this.rect.width / 2, this.rect.top + this.rect.height / 3);
  const o = newObj('text', { x: Math.max(20, wx - e.x - 170), y: Math.max(20, wy - e.y), html: textToHTML(t.trim()) });
  this.addObjs(pageId, [o]);
};

// ---------- Доска: добавить лист или страницы другого конспекта ----------
P.boardAddMenu = function (btn) {
  const box = h('div', { class: 'listpop' },
    h('button', { class: 'pm-item', onclick: () => { closeAllPopovers(); this.addSheet(); } }, '＋ Пустой лист'),
    h('button', { class: 'pm-item', onclick: () => { closeAllPopovers(); this.importPagesToBoard(); } }, '📓 Страницы из конспекта…'));
  popover(btn, box, { side: 'top' });
};

P.importPagesToBoard = async function () {
  const nbs = (await M.allNotebooks()).filter((n) => !n.trashed && n.id !== this.nb.id && n.kind === 'pages');
  if (!nbs.length) { toast('Нет конспектов со страницами'); return; }
  const list = h('div', { class: 'bi-list' }); const grid = h('div', { class: 'bi-grid' });
  const chosen = new Set(); let src = null; let srcPages = [];
  const countLab = h('span', { class: 'hint' }, 'Выберите конспект');
  const upd = () => { countLab.textContent = src ? (chosen.size ? 'Выбрано: ' + chosen.size : 'Отметьте страницы') : 'Выберите конспект'; addBtn.disabled = !chosen.size; };
  const openNb = async (n, b) => {
    list.querySelectorAll('.pm-item').forEach((x) => x.classList.toggle('on', x === b));
    src = n; chosen.clear(); grid.replaceChildren(h('p', { class: 'hint' }, 'Загружаю страницы…'));
    srcPages = []; for (const id of n.pageOrder) { const p = await M.getPage(id); if (p) srcPages.push(p); }
    grid.replaceChildren(h('div', { class: 'bi-all' }, h('button', { class: 'btn small', onclick: () => { const all = chosen.size < srcPages.length; srcPages.forEach((p) => (all ? chosen.add(p.id) : chosen.delete(p.id))); grid.querySelectorAll('.bi-pg').forEach((x) => x.classList.toggle('on', all)); upd(); } }, 'Выбрать все / снять')));
    const [pw] = pageSize(n.format, n.orient);
    srcPages.forEach((p, i) => {
      const card = h('button', { class: 'bi-pg', onclick: () => { chosen.has(p.id) ? chosen.delete(p.id) : chosen.add(p.id); card.classList.toggle('on', chosen.has(p.id)); upd(); } });
      try { card.append(buildStatic(n, p, { scale: 130 / pw })); } catch (e) { card.append(h('div', { class: 'bi-ph' })); }
      card.append(h('small', {}, 'Стр. ' + (i + 1)));
      grid.append(card);
    });
    upd();
  };
  nbs.forEach((n) => { const b = h('button', { class: 'pm-item', onclick: () => openNb(n, b) }, n.title || 'Без названия'); list.append(b); });
  const addBtn = h('button', { class: 'btn primary', disabled: true, onclick: async () => { d.close(); await this.addPagesToBoard(src, srcPages.filter((p) => chosen.has(p.id))); } }, 'Добавить на доску');
  const d = openDialog({ title: 'Страницы из конспекта', wide: true, content: h('div', { class: 'col' }, h('div', { class: 'bi-two' }, list, grid), h('div', { class: 'row bi-foot' }, countLab, h('span', { style: { flex: '1' } }), addBtn)) });
};

P.addPagesToBoard = async function (src, pages) {
  if (!src || !pages.length) return;
  const pageId = this.layout[0].id; const page = this.pages.get(pageId);
  const [pw, ph] = pageSize(src.format, src.orient);
  const sheets = page.objects.filter((o) => o.type === 'sheet');
  let x = 0, y = 0;
  if (sheets.length) { x = Math.max(...sheets.map((q) => q.x + q.w)) + 80; y = Math.min(...sheets.map((q) => q.y)); }
  const added = []; let n = sheets.length;
  pages.forEach((p, k) => {
    n++;
    const sh = newObj('sheet', { x, y, w: pw, h: ph, n, format: src.format, bg: JSON.parse(JSON.stringify(src.bg || this.nb.bg)), from: (src.title || 'конспект') + ', стр. ' + (src.pageOrder.indexOf(p.id) + 1) });
    added.push(sh);
    const idMap = new Map();
    const clones = p.objects.filter((o) => o.type !== 'sheet').map((o) => { const c = JSON.parse(JSON.stringify(o)); const nid = Math.random().toString(36).slice(2, 11); idMap.set(o.id, nid); c.id = nid; return c; });
    clones.forEach((c) => {
      delete c.flow; delete c.anchor; delete c._bb;
      if (c.type === 'stroke') moveStroke(c, x, y);
      else { if (typeof c.x === 'number') c.x += x; if (typeof c.y === 'number') c.y += y; }
      ['from', 'to', 'a', 'b'].forEach((k) => { if (typeof c[k] === 'string' && idMap.has(c[k])) c[k] = idMap.get(c[k]); else if (c[k] && typeof c[k] === 'object' && c[k].id && idMap.has(c[k].id)) c[k].id = idMap.get(c[k].id); });
      if (c.type === 'connector' && Array.isArray(c.pts)) c.pts = c.pts.map((v, i) => v + (i % 2 ? y : x));
      added.push(c);
    });
    x += pw + 80;
  });
  this.addObjs(pageId, added, { select: false });
  requestAnimationFrame(() => { this._forceFit = true; this.fit(true); this._forceFit = false; });
  toast(pages.length === 1 ? 'Страница добавлена на доску' : 'Добавлено страниц: ' + pages.length);
};

// ---------- Картинка: с устройства или из буфера обмена ----------
P.imageMenu = function (btn) {
  const box = h('div', { class: 'listpop' },
    h('button', { class: 'pm-item', onclick: () => { closeAllPopovers(); this.insertImage(); } }, '🖼 С устройства…'),
    h('button', { class: 'pm-item', onclick: () => { closeAllPopovers(); this.pasteImageFromClipboard(); } }, '📋 Из буфера обмена'),
    h('p', { class: 'hint', style: { margin: '6px 10px 2px', maxWidth: '240px' } }, 'Можно и просто нажать Ctrl+V — скопированная картинка вставится сама.'));
  popover(btn || this.dock, box, { side: 'right' });
};
P.pasteImageFromClipboard = async function () {
  try {
    if (!navigator.clipboard || !navigator.clipboard.read) throw new Error('no api');
    const items = await navigator.clipboard.read(); let n = 0;
    for (const it of items) {
      const type = it.types.find((t) => t.startsWith('image/')); if (!type) continue;
      const blob = await it.getType(type);
      await this.insertImageFile(new File([blob], 'из буфера.' + (type.split('/')[1] || 'png'), { type }), null, n * 24); n++;
    }
    if (!n) toast('В буфере обмена нет картинки — сначала скопируйте её');
    else this.setTool('select');
  } catch (e) {
    toast(e && e.name === 'NotAllowedError' ? 'Разрешите доступ к буферу обмена, чтобы вставить картинку' : 'Не получилось прочитать буфер — нажмите Ctrl+V или долгое нажатие → «Вставить»');
  }
};
