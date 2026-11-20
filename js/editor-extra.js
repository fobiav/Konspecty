// Дополнительные операции редактора: листы доски, оглавление, вставка/перетаскивание картинок, выбор ячеек
import { Editor } from './editor.js';
import { newObj } from './objects.js';
import * as M from './model.js';
import { pageSize } from './util.js';
import { textToHTML } from './richtext.js';

const P = Editor.prototype;

P.pageOrderChanged = async function () { this.pages = new Map([...this.pages].filter(([id]) => this.nb.pageOrder.includes(id))); this.cur = Math.min(this.cur, this.nb.pageOrder.length - 1); await this.reloadAfterReorder(); };

P.addSheet = function () {
  const pageId = this.layout[0].id; const page = this.pages.get(pageId);
  const [pw, ph] = pageSize(this.nb.format, this.nb.orient);
  const sheets = page.objects.filter((o) => o.type === 'sheet');
  let x = 0, y = 0;
  if (sheets.length) { const last = sheets[sheets.length - 1]; x = last.x + last.w + 80; y = last.y; }
  const o = newObj('sheet', { x, y, w: pw, h: ph, n: sheets.length + 1 });
  this.addObjs(pageId, [o], { select: false });
  this.fit(true);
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
