// Основной текст листа («как в Word»): печатается прямо на листе, сам переходит на следующие страницы.
// Рукописные штрихи поверх основного текста привязаны к его абзацам и двигаются вместе с ними.
import { Editor } from './editor.js';
import { h, uid, toast } from './util.js';
import { newObj, renderObj, alignSnapBlocks, strokeBBox, invalidate } from './objects.js';
import { moveStroke } from './ink.js';
import { ruleGrid } from './paper.js';
import * as R from './richtext.js';
import * as M from './model.js';

const P = Editor.prototype;
const CARET = ''; // временная метка положения курсора
const LEAF = 'p,div,li,h1,h2,h3,h4';
const leafBlocks = (inn) => [...inn.querySelectorAll(LEAF)].filter((b) => !b.querySelector(LEAF));

export const flowOf = (page) => page && page.objects.find((o) => o.flow);

// Поля листа
P.flowGeom = function () {
  const nb = this.nb, spiral = nb.cover && nb.cover.binding && nb.cover.binding !== 'none';
  const l = spiral ? 60 : 44, r = 40, t = 44, b = 44;
  return { x: l, y: t, w: this.pageW - l - r, bottom: this.pageH - b };
};

function flowProto(ed, base = null) {
  const g = ed.flowGeom(); const to = ed.toolOpts('text');
  const o = newObj('text', { x: g.x, y: g.y, w: g.w, size: to.size || 20, color: to.color || '#2f2a3d', snap: !!ruleGrid(ed.nb.bg), flow: true });
  if (to.font) o.font = to.font;
  if (base) ['font', 'size', 'color', 'align', 'lh', 'ls', 'snap', 'lively'].forEach((k) => { if (base[k] !== undefined) o[k] = base[k]; });
  o.x = g.x; o.w = g.w; o.y = base ? base.y : g.y; o.html = '<p><br></p>'; o.id = uid();
  return o;
}

// создать основной текст на странице (если его нет)
P.ensureFlow = function (pageId) {
  const page = this.pages.get(pageId); if (!page) return null;
  let f = flowOf(page); if (f) return f;
  let base = null;
  const idx = this.nb.pageOrder.indexOf(pageId);
  for (let i = idx - 1; i >= 0 && !base; i--) { const p = this.pages.get(this.nb.pageOrder[i]); base = flowOf(p); }
  f = flowProto(this, base);
  const at = page.objects.filter((o) => o.type === 'sheet').length;
  this.tx(pageId, [], () => { page.objects.splice(at, 0, f); return [f.id]; });
  return f;
};

// Включить инструмент: дальше пользователь касается листа там, где хочет начать печатать
P.startFlowTool = function () {
  if (this.nb.kind !== 'pages') { toast('Печать прямо на листе доступна в обычных тетрадях'); return; }
  toast('Коснитесь листа там, где хотите начать печатать');
};

// Закончить: выйти из режима печати на листе
P.flowClose = function () {
  this.holdEdit && this.holdEdit();
  if (this.editing) this.stopEdit();
  this.setTool('select'); this.refreshUI && this.refreshUI();
};

// Удалить основной текст с этой страницы (вместе с привязкой рукописного)
P.flowDelete = async function () {
  const ed = this.editing; const pageId = ed ? ed.pageId : this.nb.pageOrder[this.cur];
  const page = this.pages.get(pageId); const f = flowOf(page); if (!f) return;
  const { confirmDialog } = await import('./util.js');
  if (!(await confirmDialog('Удалить текст, напечатанный на этом листе? Рукописные пометки останутся.', { ok: 'Удалить', danger: true }))) return;
  if (this.editing) { this._noAutoReflow = true; this.stopEdit(); this._noAutoReflow = false; }
  const f2 = flowOf(page); if (!f2) { this.setTool('select'); this.refreshUI && this.refreshUI(); return; }
  page.objects.forEach((o) => { if (o.anchor) delete o.anchor; });
  this.deleteObjs(pageId, [f2.id]);
  this.setTool('select'); this.refreshUI && this.refreshUI();
};

const lineStep = (ed, f, el) => { const rg = ruleGrid(ed.nb.bg); if (rg) return rg.step; const tx = el && el.querySelector('.tx'); return (tx && parseFloat(getComputedStyle(tx).lineHeight)) || (f.size || 20) * 1.35; };

// касание листа инструментом «Печатать на листе»: начать с любого места
P.flowTap = function (pageId, e, lx, ly) {
  if (this.nb.kind !== 'pages') return;
  const page = this.pages.get(pageId); if (!page) return;
  const g = this.flowGeom(); const v = this.views.get(pageId);
  let f = flowOf(page);
  if (!f) {
    // новый текст начинается там, куда коснулись
    let base = null; const idx = this.nb.pageOrder.indexOf(pageId);
    for (let i = idx - 1; i >= 0 && !base; i--) base = flowOf(this.pages.get(this.nb.pageOrder[i]));
    f = flowProto(this, base);
    const st = ruleGrid(this.nb.bg) ? ruleGrid(this.nb.bg).step : (f.size || 20) * 1.35;
    // блок занимает всю ширину между полями, а курсор встаёт ровно туда, куда нажали (отступ только у этой строки)
    f.x = g.x; f.w = g.w;
    const ind = Math.round(Math.max(0, Math.min(g.w - 60, lx - g.x)));
    f.html = ind > 2 ? `<p style="text-indent:${ind}px"><br></p>` : '<p><br></p>';
    f.y = Math.max(g.y - st, Math.min(g.bottom - st, ly - st * 0.8));
    const at = page.objects.filter((o) => o.type === 'sheet').length;
    this.tx(pageId, [], () => { page.objects.splice(at, 0, f); return [f.id]; });
    requestAnimationFrame(() => {
      if (f.snap) this.snapText(pageId, [f.id]);
      this.startEdit(f, pageId, null); const ed = this.editing; if (!ed) return; ed.keepEmpty = true;
      const first = leafBlocks(ed.inn)[0]; if (first) { const r = document.createRange(); r.setStart(first, 0); r.collapse(true); R.setRange(r); }
    });
    return;
  }
  const el = v && v.els.get(f.id); const hgt = el ? el.offsetHeight : 0; const st = lineStep(this, f, el);
  const below = Math.round((ly - (f.y + hgt)) / st + 0.3), above = Math.round((f.y - ly) / st + 0.3);
  if (below >= 1 || above >= 1) {
    // касание ниже или выше текста — добавляем пустые строки до этого места
    this.tx(pageId, [f.id], () => {
      const pad = '<p><br></p>';
      const ind = Math.round(Math.max(0, Math.min(f.w - 60, lx - f.x)));
      const last = ind > 2 ? `<p style="text-indent:${ind}px"><br></p>` : pad;
      if (below >= 1) f.html = (f.html || '') + pad.repeat(below - 1) + last;
      else { const n = Math.min(above, Math.floor((f.y - g.y + st * 0.5) / st)); if (n > 0) { f.html = last + pad.repeat(n - 1) + (f.html || ''); f.y -= n * st; } }
      invalidate(f); return [f.id];
    });
    requestAnimationFrame(() => {
      this.startEdit(f, pageId, null); const ed = this.editing; if (!ed) return; ed.keepEmpty = true;
      const blocks = leafBlocks(ed.inn); const tgt = below >= 1 ? blocks[blocks.length - 1] : blocks[0];
      if (tgt) { const r = document.createRange(); r.setStart(tgt, 0); r.collapse(true); R.setRange(r); }
    });
    return;
  }
  requestAnimationFrame(() => {
    this.startEdit(f, pageId, { x: e.clientX, y: e.clientY }); const ed = this.editing; if (!ed) return; ed.keepEmpty = true;
    // пустая строка — курсор ставим туда, куда нажали
    const r = R.getRange(ed.inn); const blk = r && (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement).closest('p,div,li,h1,h2,h3,h4');
    if (blk && blk !== ed.inn && !blk.textContent.trim() && blk.nodeName !== 'LI') {
      const ind = Math.round(Math.max(0, Math.min(f.w - 60, lx - f.x)));
      if (ind > 2) { blk.style.textIndent = ind + 'px'; ed.onInput && ed.onInput(); const rr = document.createRange(); rr.setStart(blk, 0); rr.collapse(true); R.setRange(rr); }
    }
  });
};

// ---------- метки абзацев (для привязки рукописного) ----------
export function tagBlocks(inn) {
  const seen = new Set();
  leafBlocks(inn).forEach((b) => { let id = b.getAttribute('data-bid'); if (!id || seen.has(id)) { id = uid().slice(-8); b.setAttribute('data-bid', id); } seen.add(id); });
}
function blockTops(el) {
  const m = new Map(); const inn = el.querySelector('.tx-in'); if (!inn) return m;
  leafBlocks(inn).forEach((b) => { const id = b.getAttribute('data-bid'); if (!id) return; let off = 0, n = b; while (n && n !== el) { off += n.offsetTop; n = n.offsetParent; } m.set(id, { top: off, h: b.offsetHeight }); });
  return m;
}

// привязать штрихи к абзацам под ними (или отвязать, если они вне текста)
P.anchorStrokes = function (pageId, ids) {
  const page = this.pages.get(pageId); const f = flowOf(page); const v = this.views.get(pageId);
  if (!page || !v) return;
  const strokes = ids.map((id) => page.objects.find((o) => o.id === id)).filter((o) => o && o.type === 'stroke');
  if (!strokes.length) return;
  if (!f) { strokes.forEach((s) => delete s.anchor); return; }
  const el = v.els.get(f.id); if (!el) return;
  const inn = el.querySelector('.tx-in'); if (inn && inn.dataset.editing !== '1') { /* метки уже в html */ }
  const tops = blockTops(el);
  strokes.forEach((s) => {
    const bb = strokeBBox(s); const cy = bb.y + bb.h / 2, cx = bb.x + bb.w / 2;
    delete s.anchor;
    if (cx < f.x - 30 || cx > f.x + f.w + 30) return;
    for (const [bid, t] of tops) { const y0 = f.y + t.top; if (cy >= y0 && cy < y0 + Math.max(t.h, 1)) { s.anchor = { bid, dy: Math.round((bb.y - y0) * 100) / 100 }; break; } }
  });
};

// подвинуть привязанные штрихи за своими абзацами (на видимой странице)
P.followAnchors = function (pageId, { save = true } = {}) {
  const page = this.pages.get(pageId); const f = flowOf(page); const v = this.views.get(pageId);
  if (!page || !f || !v) return;
  const anchored = page.objects.filter((o) => o.type === 'stroke' && o.anchor); if (!anchored.length) return;
  const el = v.els.get(f.id); if (!el) return;
  const tops = blockTops(el); let moved = false;
  anchored.forEach((s) => {
    const t = tops.get(s.anchor.bid); if (!t) return;
    const bb = strokeBBox(s); const d = f.y + t.top + s.anchor.dy - bb.y;
    if (Math.abs(d) > 0.4) { moveStroke(s, 0, d); invalidate(s); v.update(s); moved = true; }
  });
  if (moved && save) M.savePage(page);
};

// ---------- измерение вне холста ----------
P.flowMeasure = function (proto, html) {
  if (!this._fm) { this._fm = h('div', { class: 'flow-measure' }); }
  if (!this._fm.isConnected) document.body.append(this._fm);
  const page = this.pages.get(this.nb.pageOrder[this.cur]) || [...this.pages.values()][0];
  const el = renderObj({ ...proto, id: 'flowmeasure', x: 0, y: 0, lively: false, html: '<p><br></p>' }, this.objCtx(page));
  this._fm.replaceChildren(el);
  const inn = el.querySelector('.tx-in'); inn.innerHTML = html || '';
  return { el, inn };
};

function mergeConts(inn) {
  [...inn.children].forEach((c) => {
    if (!c.hasAttribute('data-cont')) return;
    const prev = c.previousElementSibling;
    if (prev && prev.tagName === c.tagName && prev.getAttribute('data-h') === c.getAttribute('data-h')) { while (c.firstChild) prev.append(c.firstChild); c.remove(); prev.normalize(); }
    else c.removeAttribute('data-cont');
  });
}

// найти первый символ, строка которого не помещается выше limit (координаты экрана)
function splitPoint(block, limit) {
  const cs = getComputedStyle(block); const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.35 || 24;
  const top = block.getBoundingClientRect().top;
  const w = document.createTreeWalker(block, NodeFilter.SHOW_TEXT); let n; let firstSeen = false;
  const r = document.createRange();
  while ((n = w.nextNode())) {
    const s = n.data;
    for (let i = 0; i < s.length; i++) {
      if (/\s/.test(s[i])) continue;
      r.setStart(n, i); r.setEnd(n, i + 1); const rc = r.getClientRects()[0]; if (!rc) continue;
      const line = Math.floor(((rc.top + rc.bottom) / 2 - top) / lh);
      if (top + (line + 1) * lh > limit + 0.5) return firstSeen ? { node: n, offset: i } : null;
      firstSeen = true;
    }
  }
  return null;
}

// заполнить одну страницу: вернуть [html страницы, остаток]
function fillPage(inn, el, cap) {
  const elTop = el.getBoundingClientRect().top; const limit = elTop + cap;
  const kids = [...inn.children];
  let cut = kids.length; // индекс первого блока, который уходит на следующую страницу
  for (let k = 0; k < kids.length; k++) {
    const c = kids[k]; if (c.getBoundingClientRect().bottom <= limit + 0.5) continue;
    if (c.tagName === 'UL' || c.tagName === 'OL') {
      const lis = [...c.children]; const j = lis.findIndex((li) => li.getBoundingClientRect().bottom > limit + 0.5);
      if (j > 0) { const nl = c.cloneNode(false); nl.setAttribute('data-cont', '1'); lis.slice(j).forEach((li) => nl.append(li)); c.after(nl); cut = k + 1; }
      else cut = k === 0 ? 1 : k;
    } else {
      const sp = c.getBoundingClientRect().top < limit ? splitPoint(c, limit) : null;
      if (sp) {
        const rg = document.createRange(); rg.setStart(sp.node, sp.offset); rg.setEnd(c, c.childNodes.length);
        const frag = rg.extractContents(); const nb = c.cloneNode(false); nb.removeAttribute('data-bid'); nb.setAttribute('data-cont', '1'); nb.append(frag); c.after(nb);
        cut = k + 1;
      } else cut = k === 0 ? 1 : k;
    }
    break;
  }
  const all = [...inn.children];
  return [all.slice(0, cut).map((x) => x.outerHTML).join(''), all.slice(cut).map((x) => x.outerHTML).join('')];
}

// Перераспределить основной текст начиная со страницы pageId по следующим страницам
P.flowReflow = function (pageId) {
  const prev = this._reflowP || Promise.resolve();
  this._reflowP = prev.then(() => this._flowReflow(pageId)).catch((e) => console.error(e));
  return this._reflowP;
};
const hasBlocks = (html) => { const t = document.createElement('div'); t.innerHTML = html || ''; return t.children.length > 0 || !!t.textContent.trim(); };
P._flowReflow = async function (pageId) {
  {
    const nb = this.nb; let idx = nb.pageOrder.indexOf(pageId); if (idx < 0) return;
    const chain = [];
    for (let j = idx; j < nb.pageOrder.length; j++) { const p = this.pages.get(nb.pageOrder[j]) || await M.getPage(nb.pageOrder[j]); if (!p || !flowOf(p)) break; chain.push(p); }
    if (!chain.length) return;
    const proto = flowOf(chain[0]);
    const g = this.flowGeom(); const rg = ruleGrid(nb.bg);
    // продолжение на следующих страницах — от верхнего поля, на тех же линиях
    const yRest = rg ? proto.y - rg.step * Math.floor((proto.y - g.y) / rg.step) : g.y;
    const protoRest = { ...proto, x: g.x, w: g.w, y: yRest };
    const geomOf = (t) => (t === 0 ? proto : protoRest);
    const capOf = (t) => g.bottom - geomOf(t).y;
    // склеить весь текст цепочки
    const all = document.createElement('div');
    chain.forEach((p) => { const t = document.createElement('div'); t.innerHTML = R.sanitizeHTML(flowOf(p).html || ''); while (t.firstChild) all.append(t.firstChild); });
    mergeConts(all);
    const anchored = [];
    chain.forEach((p) => p.objects.forEach((o) => { if (o.type === 'stroke' && o.anchor) anchored.push({ p, o }); }));
    // разложить по страницам
    const parts = []; let rest = all.innerHTML; let guard = 0;
    do {
      const t = parts.length; const { el, inn } = this.flowMeasure(geomOf(t), rest);
      const [a, b] = fillPage(inn, el, capOf(t)); parts.push(a); rest = b;
    } while (hasBlocks(rest) && ++guard < 400);
    while (parts.length > 1 && !parts[parts.length - 1]) parts.pop();
    // страницы для частей
    let orderChanged = false; const pagesOut = [];
    for (let t = 0; t < parts.length; t++) {
      let p = chain[t];
      if (!p) {
        const at = idx + t; const nextId = nb.pageOrder[at]; let cand = nextId ? (this.pages.get(nextId) || await M.getPage(nextId)) : null;
        if (!cand || cand.objects.length) { cand = await M.addPage(nb, at); cand.autoFlow = true; orderChanged = true; }
        const f = flowProto(this, proto); f.y = yRest; cand.objects.splice(cand.objects.filter((o) => o.type === 'sheet').length, 0, f);
        p = cand;
      }
      pagesOut.push(p);
    }
    parts.forEach((html, t) => { const f = flowOf(pagesOut[t]); f.html = html || '<p><br></p>'; const gm = geomOf(t); f.x = gm.x; f.w = gm.w; f.y = gm.y; ['font', 'size', 'color', 'align', 'lh', 'ls', 'snap', 'lively'].forEach((k) => { if (proto[k] !== undefined) f[k] = proto[k]; }); invalidate(f); });
    // лишние страницы цепочки
    for (let t = parts.length; t < chain.length; t++) {
      const p = chain[t]; p.objects = p.objects.filter((o) => !o.flow);
      if (p.autoFlow && !p.objects.some((o) => !(o.type === 'stroke' && o.anchor))) { await M.trashPage(nb, p.id); this.pages.delete(p.id); orderChanged = true; }
      else M.savePage(p);
    }
    // рукописное — за своими абзацами (в том числе на другую страницу)
    if (anchored.length) {
      const where = new Map();
      parts.forEach((html, t) => { const { el } = this.flowMeasure(geomOf(t), html); blockTops(el).forEach((v, k) => where.set(k, { t, top: v.top })); });
      anchored.forEach(({ p, o }) => {
        const w = where.get(o.anchor.bid); if (!w) return;
        const dest = pagesOut[w.t]; const bb = strokeBBox(o); const d = geomOf(w.t).y + w.top + o.anchor.dy - bb.y;
        if (Math.abs(d) > 0.4) moveStroke(o, 0, d);
        if (dest !== p && p.objects.includes(o)) { p.objects = p.objects.filter((x) => x !== o); dest.objects.push(o); }
      });
    }
    if (this._fm) this._fm.replaceChildren();
    pagesOut.forEach((p) => { this.pages.set(p.id, p); M.savePage(p); });
    chain.forEach((p) => { if (nb.pageOrder.includes(p.id)) M.savePage(p); });
    if (orderChanged) { await M.saveNotebook(nb); await this.pageOrderChanged(); }
    else [...pagesOut, ...chain].forEach((p) => { const v = this.views.get(p.id); if (v) { v.page = p; v.build(); } });
    this.refreshNav && this.refreshNav();
  }
};

// Во время набора: если текст не помещается на лист — переносим хвост на следующую страницу
P.flowCheckSoon = function () {
  clearTimeout(this._flowT);
  this._flowT = setTimeout(() => this.flowCheck(), 450);
};
P.flowCheck = async function () {
  const ed = this.editing; if (!ed || !ed.o.flow || ed.composing) { if (ed && ed.composing) this.flowCheckSoon(); return; }
  const g = this.flowGeom();
  if (ed.o.y + ed.el.offsetHeight <= g.bottom + 2) return;
  const pageId = ed.pageId;
  // метка курсора
  const r = R.getRange(ed.inn);
  if (r) { const c = r.cloneRange(); c.collapse(false); c.insertNode(document.createTextNode(CARET)); }
  this.holdEdit(); this._noAutoReflow = true; this.stopEdit(); this._noAutoReflow = false;
  await this.flowReflow(pageId);
  // найти страницу с курсором и продолжить там
  const nb = this.nb; let target = null;
  for (const id of nb.pageOrder) { const p = this.pages.get(id); const f = flowOf(p); if (f && f.html.includes(CARET)) { target = { id, f }; break; } }
  if (!target) return;
  const i = nb.pageOrder.indexOf(target.id);
  if (!this.views.get(target.id)) await this.goTo(i, { fit: false });
  const f = flowOf(this.pages.get(target.id));
  this.startEdit(f, target.id, null);
  const e2 = this.editing; if (!e2) return;
  e2.keepEmpty = true;
  const w = document.createTreeWalker(e2.inn, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) { const k = n.data.indexOf(CARET); if (k >= 0) { n.deleteData(k, 1); const rr = document.createRange(); rr.setStart(n, k); rr.collapse(true); R.setRange(rr); break; } }
  f.html = f.html.split(CARET).join(''); e2.orig = e2.inn.innerHTML;
  if (this.views.get(target.id)) this.scrollCaretIntoView && this.scrollCaretIntoView();
};

// подключить к редактору
const _measure = P.measureEditing;
P.measureEditing = function () {
  _measure.call(this);
  const ed = this.editing; if (!ed || !ed.o.flow) return;
  tagBlocks(ed.inn);
  this.followAnchors(ed.pageId, { save: false });
  this.flowCheckSoon();
};
const _start = P.startEdit;
P.startEdit = function (o, pageId, point) {
  _start.call(this, o, pageId, point);
  const ed = this.editing; if (!ed || !o.flow) return;
  tagBlocks(ed.inn); ed.keepEmpty = true;
  ed.inn.addEventListener('compositionstart', () => { ed.composing = true; });
  ed.inn.addEventListener('input', (ev) => {
    if (ev.inputType !== 'insertParagraph') return;
    const r = R.getRange(ed.inn); const blk = r && (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement).closest('p,div,h1,h2,h3,h4');
    if (blk && blk !== ed.inn && blk.style.textIndent) { blk.style.textIndent = ''; if (!blk.getAttribute('style')) blk.removeAttribute('style'); }
  });
  ed.inn.addEventListener('compositionend', () => { ed.composing = false; this.flowCheckSoon(); });
};
const _stop = P.stopEdit;
P.stopEdit = function () {
  const ed = this.editing;
  if (ed && ed.o.flow) tagBlocks(ed.inn);
  _stop.call(this);
  if (ed && ed.o.flow) {
    clearTimeout(this._flowT);
    const page = this.pages.get(ed.pageId);
    if (page && flowOf(page)) { this.followAnchors(ed.pageId); if (!this._noAutoReflow) this.flowReflow(ed.pageId); }
  }
};
