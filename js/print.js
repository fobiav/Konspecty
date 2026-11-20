// Печать и экспорт в PDF (через системный диалог печати: «Сохранить как PDF»)
import { h, openDialog, pageSize, toast } from './util.js';
import * as M from './model.js';
import { buildStatic } from './pageview.js';
import { objBBox } from './objects.js';

const SHEET = { A4: [794, 1123], A5: [559, 794] };

function parseRange(str, n) {
  const out = new Set(); (str || '').split(/[,;\s]+/).filter(Boolean).forEach((p) => {
    const m = p.match(/^(\d+)(?:-(\d+))?$/); if (!m) return; const a = +m[1], b = m[2] ? +m[2] : a;
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) if (i >= 1 && i <= n) out.add(i - 1);
  });
  return [...out].sort((a, b) => a - b);
}

// Список «листов» тетради: каждый — { build(scale) → element, w, h }
async function sheetsOf(nb, indexes) {
  const out = [];
  const isInf = nb.kind === 'infinite' || nb.kind === 'board';
  for (const i of indexes) {
    const page = await M.getPage(nb.pageOrder[i]);
    if (!isInf) { const [w, hh] = pageSize(nb.format, nb.orient); out.push({ w, h: hh, make: (s) => buildStatic(nb, page, { scale: s }) }); continue; }
    const byId = new Map(page.objects.map((o) => [o.id, o])); const ctx = { getObj: (id) => byId.get(id), paperStyle: () => ({}) };
    if (nb.kind === 'board') {
      const sheets = page.objects.filter((o) => o.type === 'sheet').sort((a, b) => (a.n || 0) - (b.n || 0));
      const free = page.objects.filter((o) => o.type !== 'sheet');
      if (!sheets.length) continue;
      sheets.forEach((sh) => {
        const inside = (o) => { const bb = objBBox(o, ctx); if (!isFinite(bb.x)) return false; const cx = bb.x + bb.w / 2, cy = bb.y + bb.h / 2; return cx >= sh.x && cx <= sh.x + sh.w && cy >= sh.y && cy <= sh.y + sh.h; };
        out.push({ w: sh.w, h: sh.h, make: (s) => buildStatic(nb, page, { region: { x: sh.x, y: sh.y, w: sh.w, h: sh.h }, filter: inside, scale: s }) });
      });
    } else {
      let b = null; page.objects.forEach((o) => { const bb = objBBox(o, ctx); if (isFinite(bb.x)) b = b ? { x: Math.min(b.x, bb.x), y: Math.min(b.y, bb.y), w: Math.max(b.x + b.w, bb.x + bb.w) - Math.min(b.x, bb.x), h: Math.max(b.y + b.h, bb.y + bb.h) - Math.min(b.y, bb.y) } : { ...bb }; });
      if (!b) b = { x: 0, y: 0, w: 794, h: 1123 };
      const pad = 40; const reg = { x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 };
      out.push({ w: reg.w, h: reg.h, make: (s) => buildStatic(nb, page, { region: reg, scale: s }) });
    }
  }
  return out;
}

function placeOn(sheetEl, item, boxW, boxH, ox, oy) {
  const s = Math.min(boxW / item.w, boxH / item.h);
  const el = item.make(s);
  el.style.position = 'absolute'; el.style.left = ox + (boxW - item.w * s) / 2 + 'px'; el.style.top = oy + (boxH - item.h * s) / 2 + 'px';
  sheetEl.append(el);
}

export async function runPrint({ jobs, paper = 'A4', booklet = false, orient = 'auto' }) {
  // jobs: [{ nb, indexes }]
  const root = document.getElementById('print-root'); root.replaceChildren();
  let [PW, PH] = SHEET[paper];
  const sheets = [];
  for (const j of jobs) {
    const items = await sheetsOf(j.nb, j.indexes);
    if (booklet) {
      let list = items.slice(); while (list.length % 4) list.push(null);
      const n = list.length;
      for (let k = 0; k < n / 4; k++) { sheets.push([list[n - 1 - 2 * k], list[2 * k]]); sheets.push([list[2 * k + 1], list[n - 2 - 2 * k]]); }
    } else items.forEach((it) => sheets.push([it]));
  }
  if (!sheets.length) { toast('Нечего печатать'); return; }
  const first = booklet ? null : sheets[0][0];
  const landscape = booklet ? true : (orient === 'auto' ? first.w > first.h : orient === 'landscape');
  const W = landscape ? PH : PW, H = landscape ? PW : PH;
  document.getElementById('print-style').textContent = `@page{size:${paper} ${landscape ? 'landscape' : 'portrait'};margin:0}`;
  for (const group of sheets) {
    const sh = h('div', { class: 'print-sheet', style: { width: W + 'px', height: H + 'px' } });
    if (booklet) group.forEach((it, i) => { if (it) placeOn(sh, it, W / 2, H, i * (W / 2), 0); });
    else placeOn(sh, group[0], W, H, 0, 0);
    root.append(sh);
  }
  document.body.classList.add('printing');
  try { await document.fonts.ready; } catch (_) { /* ignore */ }
  await new Promise((r) => setTimeout(r, 400));
  const done = () => { document.body.classList.remove('printing'); root.replaceChildren(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  window.print();
  setTimeout(() => { if (document.body.classList.contains('printing') && !matchMedia('print').matches) done(); }, 60000);
}

export async function printDialog(app, nbPreset = null, editor = null, mode = 'print') {
  const all = (await M.allNotebooks()).filter((n) => !n.trashed).sort((a, b) => b.updatedAt - a.updatedAt);
  const sel = new Map(); const ranges = new Map();
  if (nbPreset) sel.set(nbPreset.id, true);
  const list = h('div', { class: 'prlist' });
  all.forEach((n) => {
    const c = h('input', { type: 'checkbox', checked: sel.has(n.id) }); c.onchange = () => { c.checked ? sel.set(n.id, true) : sel.delete(n.id); };
    const r = h('input', { class: 'inp small', placeholder: `все (${n.pageOrder.length}) или напр. 1-3,5`, disabled: n.kind !== 'pages' }); r.oninput = () => ranges.set(n.id, r.value);
    if (editor && nbPreset && n.id === nbPreset.id && editor.nb.kind === 'pages') r.value = '';
    list.append(h('div', { class: 'prrow' }, h('label', { class: 'chk' }, c, n.title), n.kind === 'pages' ? r : h('small', {}, n.kind === 'board' ? 'листы доски' : 'весь холст')));
  });
  let paper = 'A4', booklet = false;
  const box = h('div', {}, h('p', { class: 'hint' }, mode === 'pdf' ? 'Откроется окно печати — выберите принтер «Сохранить как PDF».' : 'Выберите конспекты и страницы.'), list,
    h('div', { class: 'frow' }, h('span', { class: 'flab' }, 'Бумага'), (() => { const s = h('select', { class: 'inp' }, h('option', { value: 'A4' }, 'A4'), h('option', { value: 'A5' }, 'A5')); s.onchange = () => { paper = s.value; }; return s; })()),
    (() => { const c = h('input', { type: 'checkbox' }); c.onchange = () => { booklet = c.checked; }; return h('label', { class: 'chk' }, c, 'Брошюра (по два листа на A4 в порядке для сгибания и сшивания)'); })());
  openDialog({ title: mode === 'pdf' ? 'Экспорт в PDF' : 'Печать', wide: true, content: box, buttons: [{ label: 'Отмена' }, { label: mode === 'pdf' ? 'Создать PDF' : 'Печать', primary: true, onClick: async () => {
    const jobs = [];
    for (const n of all) { if (!sel.has(n.id)) continue; let idx = n.pageOrder.map((_, i) => i); const r = ranges.get(n.id); if (r && r.trim() && n.kind === 'pages') idx = parseRange(r, n.pageOrder.length); if (idx.length) jobs.push({ nb: n, indexes: idx }); }
    if (!jobs.length) { toast('Выберите хотя бы один конспект'); return false; }
    if (editor) await editor.flushView && editor.flushView(); await M.flushAll();
    setTimeout(() => runPrint({ jobs, paper, booklet }), 100);
  } }] });
}
