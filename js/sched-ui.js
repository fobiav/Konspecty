// Расписание: вкладка панели (день / неделя / месяц), перетаскивание, теги, задачи и челленджи
import { h, toast, confirmDialog, openDialog, clamp } from './util.js';
import { ico } from './icons.js';
import { popover, closeAllPopovers, seg } from './ui.js';
import * as M from './model.js';
import * as PL from './planner.js';
import { PlannerUI, markEl } from './planner-ui.js';

const P = PlannerUI.prototype;
const HOUR = 48; // высота часа в сетке
const SNAP = 15;
const MONTHS_N = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const snapM = (m) => Math.round(m / SNAP) * SNAP;
const tagById = (id) => PL.get(id);

// ярлычок тега
export function tagPill(t, small = false) {
  return h('span', { class: 'ev-tag' + (small ? ' sm' : ''), style: { '--t': t.color } }, t.name);
}
function evTitle(e, small = false) {
  const wrap = h('span', { class: 'ev-tt' });
  (e.tags || []).map(tagById).filter(Boolean).forEach((t) => wrap.append(tagPill(t, small)));
  if (e.icon) wrap.append(h('span', { class: 'ev-ic' }, e.icon));
  wrap.append(h('span', { class: 'ev-name' }, e.title));
  return wrap;
}

P.schedInit = function () {
  if (this._schedInit) return; this._schedInit = true;
  this.sd = PL.today();
  this.sv = M.settings.plSchedView || (matchMedia('(pointer: fine)').matches && innerWidth >= 1000 ? 'week' : 'day');
  setInterval(() => { if (this.tab === 'sched' && this.el.isConnected && !this._drag && document.visibilityState === 'visible') this.render(); }, 60000);
};

P.schedView = function (body) {
  this.schedInit();
  body.classList.add('sched');
  const sv = this.sv, d = this.sd;
  const weekStart = PL.weekKey(d);
  let title;
  if (sv === 'day') { const dd = PL.parseDk(d); title = PL.WD_FULL[PL.wdOf(d)].replace(/^./, (c) => c.toUpperCase()) + ', ' + PL.fmtDate(d) + (dd.getFullYear() !== new Date().getFullYear() ? ' ' + dd.getFullYear() : ''); }
  else if (sv === 'week') { const we = PL.addDays(weekStart, 6); title = PL.fmtDate(weekStart).split(' ')[0] + (weekStart.slice(5, 7) === we.slice(5, 7) ? '' : ' ' + PL.fmtDate(weekStart).split(' ')[1]) + ' – ' + PL.fmtDate(we); }
  else { const dd = PL.parseDk(d); title = MONTHS_N[dd.getMonth()] + ' ' + dd.getFullYear(); }
  const step = (n) => { if (sv === 'day') this.sd = PL.addDays(d, n); else if (sv === 'week') this.sd = PL.addDays(d, 7 * n); else { const x = PL.parseDk(d); x.setDate(1); x.setMonth(x.getMonth() + n); this.sd = PL.dk(x); } this.render(); };
  const ed = this.app.editor;
  const bar = h('div', { class: 'sc-bar' },
    seg([{ id: 'day', name: 'День' }, { id: 'week', name: 'Неделя' }, { id: 'month', name: 'Месяц' }], sv, (v) => { this.sv = v; M.settings.plSchedView = v; M.saveSettings(); this.render(); }, 'sc-views'),
    h('div', { class: 'sc-nav' },
      h('button', { class: 'ibtn', title: 'Назад', onclick: () => step(-1) }, ico('back', 18)),
      h('button', { class: 'btn small', onclick: () => { this.sd = PL.today(); this.render(); } }, 'Сегодня'),
      h('button', { class: 'ibtn flip', title: 'Вперёд', onclick: () => step(1) }, ico('back', 18))),
    h('b', { class: 'sc-title' }, title),
    ed && sv !== 'month' ? h('button', { class: 'ibtn', title: 'Вставить неделю в открытый конспект', onclick: () => this.insertWeek() }, ico('doc', 18)) : null);
  body.append(bar);
  if (sv === 'month') return this.monthView(body);
  const days = sv === 'day' ? [d] : [0, 1, 2, 3, 4, 5, 6].map((i) => PL.addDays(weekStart, i));
  this.timeGrid(body, days);
};

// ---------- день и неделя ----------
P.timeGrid = function (body, days) {
  const t = PL.today(); const single = days.length === 1;
  const wrap = h('div', { class: 'sc-wrap' + (single ? ' day' : ' week') });
  // «сейчас / дальше»
  if (single && days[0] === t) {
    const now = PL.nowMin(); const evs = PL.eventsOn(t);
    const cur = evs.find((e) => e.start <= now && e.end > now); const next = evs.find((e) => e.start > now);
    if (cur || next) wrap.append(h('div', { class: 'sc-now' },
      cur ? h('div', { class: 'sc-nowc', style: { '--c': cur.color } }, h('small', {}, 'Сейчас · до ' + PL.fmtEnd(cur.end)), evTitle(cur)) : null,
      next ? h('div', { class: 'sc-nowc next', style: { '--c': next.color } }, h('small', {}, 'Дальше · в ' + PL.fmtTime(next.start)), evTitle(next)) : null));
  }
  // шапка дней
  const cols = 'var(--gut) repeat(' + days.length + ', minmax(0,1fr))';
  if (!single) {
    const hd = h('div', { class: 'sc-heads', style: { gridTemplateColumns: cols } }, h('span'));
    days.forEach((d) => hd.append(h('button', { class: 'sc-dh' + (d === t ? ' today' : ''), title: 'Открыть день', onclick: () => { this.sd = d; this.sv = 'day'; this.render(); } }, h('small', {}, PL.WD[PL.wdOf(d)]), h('b', {}, String(PL.parseDk(d).getDate())))));
    wrap.append(hd);
  }
  // строка «на весь день»: челленджи и задачи
  const allday = h('div', { class: 'sc-allday', style: { gridTemplateColumns: cols } }, h('span', { class: 'sc-gl' }, single ? '' : ''));
  let anyAll = false;
  days.forEach((d) => {
    const cell = h('div', { class: 'sc-adc' });
    const chs = PL.activeChallengesOn(d);
    if (chs.length) {
      anyAll = true;
      const row = h('div', { class: 'sc-chs' });
      chs.forEach((c) => {
        const future = d > t;
        const b = h('button', { class: 'sc-ch', title: c.title + (future ? '' : ' — отметить'), disabled: future || null, onclick: () => this.mark(c, d, false, b) }, markEl(c, c.marks[d] || 0, single ? 24 : 16), single ? h('span', {}, c.icon + ' ' + c.title) : null);
        b.addEventListener('contextmenu', (e) => { e.preventDefault(); this.mark(c, d, true, b); });
        row.append(b);
      });
      cell.append(row);
    }
    const tasks = PL.tasksOn(d);
    if (tasks.length) {
      anyAll = true;
      tasks.forEach(({ list, it }) => cell.append(h('div', { class: 'sc-task' + (it.done ? ' done' : ''), style: { '--c': list.color }, title: list.title },
        h('button', { class: 'pl-box sm', onclick: () => { it.done = !it.done; PL.save(list); } }), h('span', {}, it.text))));
    }
    allday.append(cell);
  });
  if (anyAll) wrap.append(allday);
  // сетка часов
  const scroll = h('div', { class: 'sc-scroll' });
  const grid = h('div', { class: 'sc-grid', style: { gridTemplateColumns: cols, height: 24 * HOUR + 'px' } });
  const gut = h('div', { class: 'sc-gut' });
  for (let i = 0; i < 24; i++) gut.append(h('span', { style: { top: i * HOUR + 'px' } }, String(i).padStart(2, '0') + ':00'));
  grid.append(gut);
  days.forEach((d) => {
    const col = h('div', { class: 'sc-col' + (d === t ? ' today' : ''), dataset: { day: d } });
    PL.layoutDay(PL.eventsOn(d)).forEach(({ e, col: ci, n }) => col.append(this.evEl(e, d, ci, n, single)));
    if (d === t) col.append(h('div', { class: 'sc-nowl', style: { top: (PL.nowMin() / 60) * HOUR + 'px' } }));
    this.bindCol(col, d);
    grid.append(col);
  });
  scroll.append(grid); wrap.append(scroll); body.append(wrap);
  // прокрутка: сохранить или к текущему времени (ночью — к утру)
  const apply = (tries = 0) => {
    if (!scroll.isConnected || scroll.scrollHeight <= scroll.clientHeight) { if (tries < 20) requestAnimationFrame(() => apply(tries + 1)); return; }
    const nm = PL.nowMin();
    scroll.scrollTop = this._scTop != null ? this._scTop : Math.max(0, (((nm >= 7 * 60 && nm <= 22 * 60 ? nm - 90 : 7 * 60)) / 60) * HOUR);
    scroll.addEventListener('scroll', () => { this._scTop = scroll.scrollTop; }, { passive: true });
  };
  requestAnimationFrame(() => apply());
};

P.evEl = function (e, day, ci, n, single) {
  const top = (e.start / 60) * HOUR, hh = Math.max(16, ((e.end - e.start) / 60) * HOUR - 2);
  const el = h('div', { class: 'sc-ev' + (hh < 34 ? ' short' : ''), style: { '--c': e.color, top: top + 'px', height: hh + 'px', left: `calc(${(100 * ci) / n}% + 2px)`, width: `calc(${100 / n}% - 4px)` }, dataset: { id: e.id } },
    evTitle(e, !single), h('small', { class: 'ev-time' }, PL.fmtTime(e.start) + '–' + PL.fmtEnd(e.end) + (e.repeat ? ' ↻' : '') + (single && e.place ? ' · ' + e.place : '')),
    h('i', { class: 'ev-rs', title: 'Потяните, чтобы изменить длительность' }));
  this.bindEv(el, e, day);
  return el;
};

// ---------- перетаскивание ----------
function yToMin(col, clientY) { const r = col.getBoundingClientRect(); return clamp(((clientY - r.top) / HOUR) * 60, 0, 1440); }
function colAt(x, y, wrapCols) { return wrapCols.find((c) => { const r = c.getBoundingClientRect(); return x >= r.left && x < r.right; }); }
// на сенсорных экранах: долгое нажатие начинает перетаскивание, обычный свайп прокручивает
function pressStart(e, start) {
  if (e.pointerType === 'mouse') { if (e.button !== 0) return; start(e); return; }
  const x0 = e.clientX, y0 = e.clientY; let fired = false;
  const tm = setTimeout(() => { fired = true; navigator.vibrate && navigator.vibrate(15); start(e); }, 420);
  const mv = (ev) => { if (!fired && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 8) cleanup(); };
  const cleanup = () => { clearTimeout(tm); removeEventListener('pointermove', mv); removeEventListener('pointerup', cleanup); removeEventListener('pointercancel', cleanup); };
  addEventListener('pointermove', mv); addEventListener('pointerup', cleanup); addEventListener('pointercancel', cleanup);
}
function dragLoop(onMove, onUp) {
  const block = (ev) => ev.preventDefault();
  document.addEventListener('touchmove', block, { passive: false });
  const mv = (ev) => onMove(ev);
  const up = (ev) => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); document.removeEventListener('touchmove', block); onUp(ev); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}

P.bindCol = function (col, day) {
  col.addEventListener('pointerdown', (e) => {
    if (e.target !== col) return;
    pressStart(e, (e0) => {
      const m0 = snapM(yToMin(col, e0.clientY) - 15); let a = clamp(m0, 0, 1425), b = a + 60; let moved = false;
      const ghost = h('div', { class: 'sc-ev ghost' }); col.append(ghost);
      const draw = () => { const s = Math.min(a, b), en = Math.max(a, b); Object.assign(ghost.style, { top: (s / 60) * HOUR + 'px', height: Math.max(12, ((en - s) / 60) * HOUR - 2) + 'px', left: '2px', width: 'calc(100% - 4px)' }); ghost.textContent = PL.fmtTime(s) + '–' + PL.fmtEnd(en); };
      draw(); this._drag = true;
      dragLoop((ev) => { const m = snapM(yToMin(col, ev.clientY)); if (Math.abs(ev.clientY - e0.clientY) > 6) { moved = true; b = m === a ? a + SNAP : m; } draw(); }, () => {
        this._drag = false; ghost.remove();
        let s = Math.min(a, b), en = Math.max(a, b); if (!moved) { s = clamp(snapM(yToMin(col, e0.clientY) - 30), 0, 1380); en = s + 60; }
        this.eventDialog(null, { date: day, start: s, end: Math.min(1440, Math.max(en, s + SNAP)) });
      });
    });
  });
};

P.bindEv = function (el, e, day) {
  el.addEventListener('click', (ev) => { if (el._dragged) { el._dragged = false; return; } this.eventDialog(e, null, day); });
  el.addEventListener('pointerdown', (ev0) => {
    ev0.stopPropagation();
    const resize = ev0.target.classList.contains('ev-rs');
    pressStart(ev0, (e0) => {
      const col0 = el.parentElement; const cols = [...el.closest('.sc-grid').querySelectorAll('.sc-col')];
      const dur = e.end - e.start; let ns = e.start, ne = e.end, nday = day; let moved = false;
      el.classList.add('dragging'); this._drag = true;
      dragLoop((ev) => {
        const dy = ev.clientY - e0.clientY, dx = ev.clientX - e0.clientX;
        if (Math.hypot(dx, dy) > 4) moved = true; if (!moved) return;
        const dm = snapM((dy / HOUR) * 60);
        if (resize) { ne = clamp(e.end + dm, e.start + SNAP, 1440); el.style.height = Math.max(14, ((ne - e.start) / 60) * HOUR - 2) + 'px'; }
        else {
          ns = clamp(e.start + dm, 0, 1440 - dur); ne = ns + dur;
          const c = cols.length > 1 ? colAt(ev.clientX, ev.clientY, cols) : null;
          if (c && c !== el.parentElement) { c.append(el); }
          nday = (el.parentElement && el.parentElement.dataset.day) || day;
          Object.assign(el.style, { top: (ns / 60) * HOUR + 'px', left: '2px', width: 'calc(100% - 4px)' });
        }
        const tm = el.querySelector('.ev-time'); if (tm) tm.textContent = PL.fmtTime(resize ? e.start : ns) + '–' + PL.fmtEnd(resize ? ne : ne);
      }, () => {
        el.classList.remove('dragging'); this._drag = false;
        if (!moved) { if (e0.pointerType !== 'mouse') this.eventDialog(e, null, day); return; }
        el._dragged = true; setTimeout(() => { el._dragged = false; }, 50);
        if (resize) e.end = ne;
        else {
          e.start = ns; e.end = ne;
          if (nday !== day) {
            if (!e.repeat) e.date = nday;
            else { const ow = PL.wdOf(day), nw = PL.wdOf(nday); e.days = [...new Set((e.days || [ow]).map((x) => (x === ow ? nw : x)))].sort(); if (nday < e.date) e.date = nday; }
          }
        }
        PL.save(e);
        if (col0 && !col0.isConnected) this.render();
      });
    });
  });
};

// ---------- месяц ----------
P.monthView = function (body) {
  const d0 = PL.parseDk(this.sd); d0.setDate(1); const first = PL.dk(d0); const t = PL.today();
  const start = PL.weekKey(first);
  const grid = h('div', { class: 'sc-month' });
  PL.WD.forEach((w) => grid.append(h('span', { class: 'pl-wd' }, w)));
  for (let i = 0; i < 42; i++) {
    const d = PL.addDays(start, i); const other = d.slice(0, 7) !== first.slice(0, 7);
    if (i >= 35 && other && PL.wdOf(d) === 0) break;
    const evs = PL.eventsOn(d); const tasks = PL.tasksOn(d);
    const cell = h('button', { class: 'sc-mc' + (other ? ' other' : '') + (d === t ? ' today' : ''), onclick: () => { this.sd = d; this.sv = 'day'; this.render(); } },
      h('b', { class: 'sc-mn' }, String(PL.parseDk(d).getDate())));
    evs.slice(0, 3).forEach((e) => cell.append(h('span', { class: 'sc-mchip', style: { '--c': e.color }, title: PL.fmtTime(e.start) + '–' + PL.fmtEnd(e.end) + ' ' + e.title }, (e.icon ? e.icon + ' ' : '') + e.title)));
    if (evs.length > 3) cell.append(h('small', { class: 'sc-more' }, '+ ещё ' + (evs.length - 3)));
    if (tasks.length) cell.append(h('small', { class: 'sc-mtask' }, '☐ ' + tasks.length + (tasks.length === 1 ? ' задача' : tasks.length < 5 ? ' задачи' : ' задач')));
    grid.append(cell);
  }
  body.append(grid, h('p', { class: 'hint' }, 'Нажмите на день, чтобы открыть его расписание.'));
};

// ---------- теги ----------
function tagManager(anchor, onChange) {
  const box = h('div', { class: 'col sc-tagman' });
  const draw = () => {
    box.replaceChildren(h('div', { class: 'olab' }, 'Теги'));
    PL.tags().forEach((tg) => {
      const name = h('input', { class: 'inp small', value: tg.name }); name.addEventListener('change', () => { tg.name = name.value.trim() || tg.name; PL.save(tg); onChange(); });
      const cols = h('div', { class: 'pl-cols sm' }, PL.COLORS.map((c) => h('button', { class: 'pl-c' + (tg.color === c ? ' on' : ''), style: { background: c }, onclick: () => { tg.color = c; PL.save(tg); onChange(); draw(); } })));
      box.append(h('div', { class: 'sc-tagrow' }, tagPill(tg), name, h('button', { class: 'ibtn', title: 'Удалить тег', onclick: async () => { if (await confirmDialog('Удалить тег «' + tg.name + '»? Он пропадёт у всех событий.', { ok: 'Удалить', danger: true })) { PL.all('event').forEach((e) => { if ((e.tags || []).includes(tg.id)) { e.tags = e.tags.filter((x) => x !== tg.id); PL.save(e, { silent: true }); } }); await PL.remove(tg.id); onChange(); draw(); } } }, ico('trash', 16))), cols);
    });
    if (!PL.tags().length) box.append(h('p', { class: 'hint' }, 'Тегов пока нет.'));
  };
  draw();
  popover(anchor, box, { width: 320 });
}

// ---------- окно события ----------
P.eventDialog = function (ev, preset, occDay) {
  const isNew = !ev;
  const e = ev ? JSON.parse(JSON.stringify(ev)) : { title: '', icon: '', color: PL.COLORS[2], tags: [], date: preset.date, start: preset.start, end: preset.end, repeat: null, days: null, until: null, place: '', note: '', link: null };
  const box = h('div', { class: 'col sc-dlg' });
  const iconBtn = h('button', { class: 'pl-ic big', style: { '--c': e.color }, title: 'Значок и цвет' }, e.icon || '🗓');
  iconBtn.onclick = () => {
    const pb = h('div', { class: 'pl-look' });
    const em = h('div', { class: 'pl-emo' }, ['', ...PL.EMOJI].map((x) => h('button', { class: 'pl-e', onclick: () => { e.icon = x; iconBtn.textContent = x || '🗓'; } }, x || '—')));
    const cols = h('div', { class: 'pl-cols' }, PL.COLORS.map((c) => h('button', { class: 'pl-c', style: { background: c }, onclick: () => { e.color = c; iconBtn.style.setProperty('--c', c); } })));
    pb.append(h('div', { class: 'olab' }, 'Значок'), em, h('div', { class: 'olab' }, 'Цвет'), cols);
    popover(iconBtn, pb, { width: 300 });
  };
  const name = h('input', { class: 'inp', placeholder: 'Название: «Японский», «Стрим», «Врач»…', value: e.title });
  box.append(h('div', { class: 'row' }, iconBtn, name));
  // теги
  const tagsRow = h('div', { class: 'sc-tags' });
  const drawTags = () => {
    tagsRow.replaceChildren(...PL.tags().map((tg) => { const on = e.tags.includes(tg.id); const b = h('button', { class: 'sc-tagbtn' + (on ? ' on' : ''), onclick: () => { e.tags = on ? e.tags.filter((x) => x !== tg.id) : [...e.tags, tg.id]; drawTags(); } }, tagPill(tg)); return b; }));
    const add = h('button', { class: 'btn small', onclick: () => {
      const inp = h('input', { class: 'inp small', placeholder: 'Название тега' }); let col = PL.COLORS[PL.tags().length % PL.COLORS.length];
      const cols = h('div', { class: 'pl-cols sm' }); const dc = () => cols.replaceChildren(...PL.COLORS.map((c) => h('button', { class: 'pl-c' + (c === col ? ' on' : ''), style: { background: c }, onclick: () => { col = c; dc(); } }))); dc();
      const ok = () => { const v = inp.value.trim(); if (!v) return; const tg = PL.createTag(v, col); e.tags.push(tg.id); closeAllPopovers(); drawTags(); };
      inp.addEventListener('keydown', (k) => { if (k.key === 'Enter') ok(); });
      popover(add, h('div', { class: 'col' }, inp, cols, h('button', { class: 'btn small primary', onclick: ok }, 'Добавить тег')), { width: 280 });
      setTimeout(() => inp.focus(), 30);
    } }, '＋ тег');
    tagsRow.append(add);
    if (PL.tags().length) tagsRow.append(h('button', { class: 'ibtn', title: 'Изменить теги', onclick: (k) => tagManager(k.currentTarget, drawTags) }, ico('edit', 16)));
  };
  drawTags();
  box.append(h('div', { class: 'olab' }, 'Теги (ярлычок в начале названия)'), tagsRow);
  // время
  const toT = (m) => (m >= 1440 ? '23:59' : PL.fmtTime(m));
  const fromT = (s) => { const [a, b] = s.split(':').map(Number); return a * 60 + b; };
  const date = h('input', { type: 'date', class: 'inp', value: ev && ev.repeat && occDay ? occDay : e.date });
  const ts = h('input', { type: 'time', class: 'inp', step: 900, value: toT(e.start) });
  const te = h('input', { type: 'time', class: 'inp', step: 900, value: toT(e.end) });
  box.append(h('div', { class: 'row wrap sc-time' }, h('label', { class: 'col' }, h('span', { class: 'olab' }, 'Дата'), date), h('label', { class: 'col' }, h('span', { class: 'olab' }, 'С'), ts), h('label', { class: 'col' }, h('span', { class: 'olab' }, 'До'), te)));
  // повтор
  const rep = h('div', { class: 'col' });
  const drawRep = () => {
    rep.replaceChildren(seg([{ id: 'none', name: 'Не повторять' }, { id: 'weekly', name: 'Каждую неделю' }, { id: 'biweekly', name: 'Через неделю' }], e.repeat || 'none', (v) => { e.repeat = v === 'none' ? null : v; if (e.repeat && (!e.days || !e.days.length)) e.days = [PL.wdOf(date.value || e.date)]; drawRep(); }));
    if (e.repeat) {
      rep.append(h('div', { class: 'sc-wds' }, PL.WD.map((w, i) => h('button', { class: 'sc-wd' + ((e.days || []).includes(i) ? ' on' : ''), onclick: () => { const s = new Set(e.days || []); s.has(i) ? s.delete(i) : s.add(i); if (!s.size) s.add(i); e.days = [...s].sort(); drawRep(); } }, w))));
      const until = h('input', { type: 'date', class: 'inp small', value: e.until || '' }); until.addEventListener('change', () => { e.until = until.value || null; });
      rep.append(h('label', { class: 'row sc-until' }, h('span', { class: 'olab' }, 'До какой даты (необязательно)'), until));
      if (e.repeat === 'biweekly') rep.append(h('p', { class: 'hint' }, 'Неделя с датой начала — «своя», следующая пропускается, и так по очереди (как чётные/нечётные недели).'));
    }
  };
  drawRep();
  box.append(h('div', { class: 'olab' }, 'Повтор'), rep);
  const place = h('input', { class: 'inp', placeholder: 'Место или ссылка (необязательно)', value: e.place || '' });
  const note = h('textarea', { class: 'inp', rows: 2, placeholder: 'Заметка' }, e.note || '');
  const linkBtn = h('button', { class: 'btn small' }, e.link ? '📓 ' + e.link.title : '📓 Привязать конспект');
  linkBtn.onclick = async () => { const { pickNotebookPage } = await import('./dialogs.js'); const t = await pickNotebookPage('Какой конспект открывать по этому событию?'); if (!t) return; const nb = await M.getNotebook(t.nb); e.link = { nb: t.nb, pg: t.pg || null, title: nb ? nb.title : 'конспект' }; linkBtn.textContent = '📓 ' + e.link.title; };
  box.append(place, note, h('div', { class: 'row wrap' }, linkBtn,
    e.link ? h('button', { class: 'btn small', onclick: () => { d.close(); this.app.openLink({ nb: e.link.nb, pg: e.link.pg }, this.app.editor); } }, 'Открыть конспект') : null,
    e.link ? h('button', { class: 'btn small', onclick: (k) => { e.link = null; linkBtn.textContent = '📓 Привязать конспект'; k.currentTarget.remove(); } }, 'Отвязать') : null));
  const collect = () => {
    e.title = name.value.trim() || 'Событие'; e.place = place.value.trim(); e.note = note.value;
    let s = fromT(ts.value || '10:00'), en = fromT(te.value || '11:00'); if (te.value === '23:59') en = 1440; if (en <= s) en = Math.min(1440, s + 60);
    e.start = s; e.end = en;
    const dv = date.value || e.date;
    if (!e.repeat) e.date = dv;
    else if (isNew || !ev.repeat) e.date = dv;
    else if (occDay && dv !== occDay) { const ow = PL.wdOf(occDay), nw = PL.wdOf(dv); e.days = [...new Set((e.days || []).map((x) => (x === ow ? nw : x)))].sort(); if (dv < e.date) e.date = dv; }
  };
  const buttons = [];
  if (!isNew) buttons.push({ label: 'Удалить', danger: true, keepOpen: true, onClick: async () => {
    if (ev.repeat && occDay) {
      const box2 = h('div', { class: 'col' }, h('p', {}, 'Это повторяющееся событие.'),
        h('button', { class: 'btn', onclick: () => { ev.exceptions = [...(ev.exceptions || []), occDay]; PL.save(ev); closeAllPopovers(); d.close(); } }, 'Удалить только ' + PL.fmtDate(occDay)),
        h('button', { class: 'btn danger', onclick: async () => { closeAllPopovers(); d.close(); await PL.remove(ev.id); } }, 'Удалить все повторы'));
      popover(d.box.querySelector('.dialog-foot .btn.danger') || name, box2, { width: 280 });
    } else if (await confirmDialog('Удалить «' + ev.title + '»?', { ok: 'Удалить', danger: true })) { d.close(); await PL.remove(ev.id); }
    return false;
  } });
  buttons.push({ label: 'Отмена' }, { label: isNew ? 'Создать' : 'Сохранить', primary: true, onClick: () => {
    collect();
    if (isNew) PL.createEvent(e);
    else { Object.assign(ev, { title: e.title, icon: e.icon, color: e.color, tags: e.tags, date: e.date, start: e.start, end: e.end, repeat: e.repeat, days: e.repeat ? e.days : null, until: e.repeat ? e.until : null, place: e.place, note: e.note, link: e.link }); PL.save(ev); }
  } });
  const d = openDialog({ title: isNew ? 'Новое событие' : 'Событие', content: box, wide: true, buttons });
  if (isNew) setTimeout(() => name.focus(), 50);
};

// ---------- вставка недели в конспект ----------
P.insertWeek = function () {
  const ed = this.app.editor; if (!ed) return;
  const c = ed.viewCenterLocal(); const w = 640, hh = 300;
  let x = c.x - w / 2, y = c.y - hh / 2;
  if (!ed.isInf && ed.pageW) { x = clamp(x, 30, Math.max(30, ed.pageW - w - 30)); y = clamp(y, 30, Math.max(30, ed.pageH - hh - 30)); }
  const thisWeek = PL.weekKey(this.sd) === PL.weekKey(PL.today());
  const o = { id: Math.random().toString(36).slice(2, 11), type: 'schedule', week: thisWeek ? 'current' : PL.weekKey(this.sd), x, y, w, h: hh, rot: 0 };
  ed.addObjs(c.pageId, [o]); ed.select([o.id], c.pageId); ed.setTool('select'); ed.refreshUI && ed.refreshUI();
  toast(thisWeek ? 'Неделя вставлена — она всегда показывает текущую неделю расписания' : 'Неделя вставлена — изменения в расписании видны и в конспекте');
};
