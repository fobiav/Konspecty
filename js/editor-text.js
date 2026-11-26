// Редактирование текста, форматирование, таблицы, режим чтения
import { Editor } from './editor.js';
import * as R from './richtext.js';
import { clone } from './util.js';
import { newObj, alignSnapBlocks } from './objects.js';
import * as M from './model.js';
import { ruleGrid } from './paper.js';

const P = Editor.prototype;
const emptyCell = () => ({ html: '' });

P.editTarget = function () { return this.editing || null; };

P.startEdit = function (o, pageId, point) {
  if (this.readMode) return;
  this.stopEdit();
  const v = this.views.get(pageId); const el = v && v.els.get(o.id); if (!el) return;
  let inn = null;
  if (o.type === 'table') {
    inn = (point && document.elementFromPoint(point.x, point.y)?.closest('.tx-in')) || el.querySelector('.tx-in');
  } else inn = el.querySelector('.tx-in');
  if (!inn) return;
  const cell = inn.dataset.cell;
  inn.dataset.editing = '1'; inn.contentEditable = 'true'; inn.spellcheck = true; inn.lang = 'ru';
  inn.classList.remove('lively');
  inn.innerHTML = cell ? (() => { const [r, c] = cell.split(',').map(Number); return o.cells[r][c].html || '<p><br></p>'; })() : (o.html || '<p><br></p>');
  R.ensureBlocks(inn);
  this.editing = { o, pageId, inn, el, cell, before: this.beginMutation(pageId, [o.id]), orig: inn.innerHTML };
  el.classList.add('editing');
  inn.focus({ preventScroll: true });
  let placed = false;
  if (point) {
    let r = null;
    if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(point.x, point.y); if (p && inn.contains(p.offsetNode)) { r = document.createRange(); r.setStart(p.offsetNode, p.offset); } }
    else if (document.caretRangeFromPoint) { const x = document.caretRangeFromPoint(point.x, point.y); if (x && inn.contains(x.startContainer)) r = x; }
    if (r) { r.collapse(true); R.setRange(r); placed = true; }
  }
  if (!placed) { const r = document.createRange(); r.selectNodeContents(inn); if (!o.html || o.html === '<p><br></p>') r.collapse(true); else r.collapse(false); R.setRange(r); }
  inn.addEventListener('blur', this.editing.onBlur = () => setTimeout(() => { if (this.editing && this.editing.inn === inn && !this.keepEdit()) this.stopEdit(); }, 120));
  inn.addEventListener('input', this.editing.onInput = () => { this.editing.dirty = true; this.measureEditing(); });
  inn.addEventListener('keydown', this.editing.onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); this.stopEdit(); }
    else if (e.key === 'Tab' && o.type === 'table') { e.preventDefault(); this.moveCell(e.shiftKey ? -1 : 1); }
  });
  inn.addEventListener('click', this.editing.onClick = (e) => {
    const a = e.target.closest('a'); if (a && (e.ctrlKey || e.metaKey)) { e.preventDefault(); this.app.openLink && this.app.openLink(a); }
    const li = e.target.closest('ul[data-mk=chk] > li');
    if (li && e.clientX < li.getBoundingClientRect().left + 2) { e.preventDefault(); if (li.dataset.done) li.removeAttribute('data-done'); else li.setAttribute('data-done', '1'); this.editing.onInput(); }
  });
  this.updateCtxBar && this.updateCtxBar();
};

// не терять редактирование при нажатии на панель инструментов
P.keepEdit = function () { return this._keepEditUntil && performance.now() < this._keepEditUntil; };
P.holdEdit = function () { this._keepEditUntil = performance.now() + 600; };

P.measureEditing = function () {
  const ed = this.editing; if (!ed) return;
  const { o, el } = ed;
  if (o.type === 'table') { const tb = el.querySelector('table'); if (tb) { const rows = [...tb.rows]; rows.forEach((tr, r) => { const need = tr.offsetHeight; if (need > o.rowH[r] + 0.5) { o.rowH[r] = need; } }); } }
  else { const bef = o.h; const tmp = { ...o }; import('./objects.js').then(({ measureText }) => { measureText(el, o); if (o.h !== bef) this.renderSelection(); }); }
  if (o.snap && o.type === 'text') { const rg = ruleGrid(this.nb.bg); if (rg) { alignSnapBlocks(el, rg.step); this.snapText(ed.pageId, [o.id]); } }
  this.renderSelection();
};

P.stopEdit = function () {
  const ed = this.editing; if (!ed) return;
  this.editing = null;
  const { o, inn, el, pageId, cell } = ed;
  inn.removeEventListener('blur', ed.onBlur); inn.removeEventListener('input', ed.onInput); inn.removeEventListener('keydown', ed.onKey); inn.removeEventListener('click', ed.onClick);
  R.cleanup && R.cleanup(inn);
  let html = R.sanitizeHTML(inn.innerHTML);
  inn.removeAttribute('contenteditable'); delete inn.dataset.editing; el.classList.remove('editing');
  const isEmpty = !R.plain(html).trim() && !/<(ul|ol|li)/i.test(html);
  const page = this.pages.get(pageId);
  getSelection().removeAllRanges();
  if (o.type === 'text' && isEmpty && !ed.keepEmpty) { // пустой текст удаляем
    this.deleteObjs(pageId, [o.id]); return;
  }
  const changed = html !== (ed.orig && R.sanitizeHTML(ed.orig)) || ed.dirty;
  if (cell) { const [r, c] = cell.split(',').map(Number); o.cells[r][c].html = html; } else o.html = html;
  inn.__sig = null;
  if (changed) this.commitMutation(ed.before); else if (cell) { /* без изменений */ }
  const v = this.views.get(pageId); if (v) { v.update(o); requestAnimationFrame(() => { v.measureAll(); this.renderSelection(); }); }
  M.savePage(page);
  this.updateCtxBar && this.updateCtxBar();
};

// Применить форматирование: к выделению в редакторе либо ко всему тексту выбранного объекта
P.fmt = function (fn, ...args) {
  const ed = this.editing;
  if (ed) {
    ed.inn.focus({ preventScroll: true });
    let range = R.getRange(ed.inn);
    if (!range && this.lastRange) { R.setRange(this.lastRange); range = this.lastRange; }
    if (!range) return;
    if (range.collapsed && ['setColor', 'setFontSize', 'setFont', 'toggleBold', 'toggleItalic', 'toggleStrike', 'setUnderline', 'setHighlight', 'setLetterSpacing'].includes(fn.name)) {
      // без выделения — слово под курсором
      const s = getSelection(); s.modify && s.modify('move', 'backward', 'word'); s.modify && s.modify('extend', 'forward', 'word'); range = R.getRange(ed.inn);
      if (!range || range.collapsed) return;
    }
    fn(ed.inn, range, ...args);
    ed.dirty = true; this.measureEditing(); this.updateCtxBar && this.updateCtxBar();
    return;
  }
  const objs = this.selObjs().filter((o) => ['text', 'frame', 'banner'].includes(o.type));
  if (!objs.length) return;
  const page = this.pages.get(this.selPage);
  this.tx(this.selPage, objs.map((o) => o.id), () => {
    objs.forEach((o) => {
      const d = document.createElement('div'); d.innerHTML = o.html || '<p><br></p>'; document.body.append(d); d.style.cssText = 'position:fixed;left:-9999px;top:0;width:300px';
      const range = document.createRange(); range.selectNodeContents(d);
      fn(d, range, ...args); R.cleanup && R.cleanup(d);
      o.html = R.sanitizeHTML(d.innerHTML); d.remove();
    });
  });
  getSelection().removeAllRanges();
};
P.setTextProp = function (patch) {
  const t = this.editing ? [this.editing.o] : this.selObjs().filter((o) => ['text', 'frame', 'banner', 'table'].includes(o.type));
  if (!t.length) return;
  const pageId = this.editing ? this.editing.pageId : this.selPage;
  const apply = () => t.forEach((o) => Object.assign(o, patch));
  if (this.editing) { apply(); const v = this.views.get(pageId); v.update(this.editing.o); this.editing.dirty = true; this.measureEditing(); }
  else this.tx(pageId, t.map((o) => o.id), apply);
  if (['size', 'font', 'lh', 'snap', 'ls'].some((k) => k in patch)) requestAnimationFrame(() => requestAnimationFrame(() => { const ids = t.filter((o) => o.snap).map((o) => o.id); if (ids.length) this.snapText(pageId, ids, { record: !this.editing }); }));
};

document.addEventListener('selectionchange', () => {
  const ed = Editor.current && Editor.current.editing; if (!ed) return;
  const r = R.getRange(ed.inn); if (r) { Editor.current.lastRange = r.cloneRange(); Editor.current.ctxSoon && Editor.current.ctxSoon(); }
});

// ---------- Режим чтения ----------
P.setReadMode = function (on) {
  this.stopEdit(); this.clearSel();
  this.readMode = !!on;
  this.root.classList.toggle('reading', this.readMode);
  if (on) this.prevTool = this.tool; else if (this.prevTool) { this.tool = this.prevTool; this.stage.dataset.tool = this.tool; }
  if (on) { this.tool = 'select'; this.stage.dataset.tool = 'read'; }
  this.refreshUI && this.refreshUI();
};

// ---------- Таблицы ----------
P.curTable = function () {
  if (this.editing && this.editing.o.type === 'table') return { o: this.editing.o, pageId: this.editing.pageId, cell: this.editing.cell };
  const o = this.selObjs().find((x) => x.type === 'table'); return o ? { o, pageId: this.selPage, cell: this.tableCell } : null;
};
P.tableMutate = function (fn) {
  const t = this.curTable(); if (!t) return;
  const wasEditing = this.editing && this.editing.o === t.o;
  if (wasEditing) this.stopEdit();
  const t2 = { ...t };
  this.tx(t.pageId, [t.o.id], () => fn(t2.o, t2.cell ? t2.cell.split(',').map(Number) : [0, 0]));
};
P.tableAddRow = function (after = true) {
  this.tableMutate((o, [r]) => { const at = after ? r + 1 : r; o.rowH.splice(at, 0, o.rowH[r] || 36); o.cells.splice(at, 0, o.colW.map(emptyCell));
    o.cells.forEach((row, ri) => row.forEach((c, ci) => { if (c.span && ri < at && ri + c.span[0] > at) c.span[0]++; })); });
};
P.tableAddCol = function (after = true) {
  this.tableMutate((o, [, c]) => { const at = after ? c + 1 : c; o.colW.splice(at, 0, o.colW[c] || 100); o.cells.forEach((row) => row.splice(at, 0, emptyCell()));
    o.cells.forEach((row, ri) => row.forEach((cell, ci) => { if (cell.span && ci < at && ci + cell.span[1] > at) cell.span[1]++; })); });
};
P.tableDelRow = function () { this.tableMutate((o, [r]) => { if (o.rowH.length < 2) return; o.rowH.splice(r, 1); o.cells.splice(r, 1); }); };
P.tableDelCol = function () { this.tableMutate((o, [, c]) => { if (o.colW.length < 2) return; o.colW.splice(c, 1); o.cells.forEach((row) => row.splice(c, 1)); }); };
P.tableCellProp = function (patch) {
  this.tableMutate((o, [r, c]) => { const rng = this.cellRange || { r0: r, c0: c, r1: r, c1: c };
    for (let i = rng.r0; i <= rng.r1; i++) for (let j = rng.c0; j <= rng.c1; j++) if (o.cells[i] && o.cells[i][j]) Object.assign(o.cells[i][j], patch); });
};
P.tableMerge = function () {
  const rng = this.cellRange; if (!rng) { this.app.toast('Выделите несколько ячеек (зажмите Shift и нажмите на другую ячейку)'); return; }
  this.tableMutate((o) => { const base = o.cells[rng.r0][rng.c0];
    for (let i = rng.r0; i <= rng.r1; i++) for (let j = rng.c0; j <= rng.c1; j++) if (i || j) { const c = o.cells[i][j]; if (!(i === rng.r0 && j === rng.c0)) { if (c.html && R.plain(c.html).trim()) base.html = (base.html || '') + c.html; c.hidden = true; c.span = null; c.html = ''; } }
    base.span = [rng.r1 - rng.r0 + 1, rng.c1 - rng.c0 + 1]; base.hidden = false; });
  this.cellRange = null;
};
P.tableSplit = function () {
  this.tableMutate((o, [r, c]) => { const base = o.cells[r][c]; if (!base.span) return;
    for (let i = r; i < r + base.span[0]; i++) for (let j = c; j < c + base.span[1]; j++) o.cells[i][j].hidden = false; base.span = null; });
};
P.moveCell = function (d) {
  const ed = this.editing; if (!ed || !ed.cell) return;
  const o = ed.o; let [r, c] = ed.cell.split(',').map(Number);
  const R_ = o.rowH.length, C_ = o.colW.length;
  for (let k = 0; k < R_ * C_; k++) { c += d; if (c >= C_) { c = 0; r++; } if (c < 0) { c = C_ - 1; r--; } if (r >= R_) { this.tableAddRow(true); return; } if (r < 0) return; if (!o.cells[r][c].hidden) break; }
  const el = ed.el; const pt = el.querySelector(`.tx-in[data-cell="${r},${c}"]`);
  const rect = pt && pt.getBoundingClientRect();
  this.tableCell = r + ',' + c;
  this.startEdit(o, ed.pageId, rect ? { x: rect.left + 4, y: rect.top + 4 } : null);
};
P.cellFromEvent = function (e) {
  const td = e.target.closest && e.target.closest('td'); if (!td) return null;
  return [+td.dataset.r, +td.dataset.c];
};

// ---------- Привязка строк текста к линиям листа ----------
P.snapText = function (pageId, ids, { record = false } = {}) {
  const rg = ruleGrid(this.nb.bg); const page = this.pages.get(pageId); const v = this.views.get(pageId);
  if (!rg || !page || !v) return false;
  const todo = ids.map((id) => page.objects.find((o) => o.id === id)).filter((o) => o && o.type === 'text' && o.snap && !o.rot);
  if (!todo.length) return false;
  const m = record ? this.beginMutation(pageId, todo.map((o) => o.id)) : null;
  let changed = false;
  todo.forEach((o) => {
    const el = v.els.get(o.id); const inn = el && el.querySelector('.tx-in'); if (!inn) return;
    const off = alignSnapBlocks(el, rg.step); if (off == null) return;
    const k = Math.round((o.y + off - rg.off) / rg.step);
    const ny = Math.round((rg.off + k * rg.step - off) * 100) / 100;
    if (Math.abs(ny - o.y) > 0.15) { o.y = ny; v.update(o); changed = true; }
  });
  if (m) { if (changed) this.commitMutation(m); }
  return changed;
};
