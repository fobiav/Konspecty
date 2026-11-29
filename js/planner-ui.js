// Чек-листы и челленджи: интерфейс панели (ПК — справа, телефон/планшет — отдельная вкладка)
import { h, toast, confirmDialog, openDialog, pickFile, downscaleImage, clamp } from './util.js';
import { ico } from './icons.js';
import { popover, closeAllPopovers, seg } from './ui.js';
import { assets } from './db.js';
import * as M from './model.js';
import * as PL from './planner.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const plural = (n, a, b, c) => { const m = n % 10, mm = n % 100; return m === 1 && mm !== 11 ? a : m >= 2 && m <= 4 && (mm < 10 || mm >= 20) ? b : c; };

// ---------- отметка дня ----------
export function markEl(c, count, size = 34) {
  const per = c.perDay || 1, frac = Math.min(1, count / per), mk = c.mark || { type: 'shape', v: 'circle' };
  const wrap = h('span', { class: 'mk-v' + (count ? ' on' : '') + (count && frac < 1 ? ' part' : ''), style: { width: size + 'px', height: size + 'px' } });
  if (mk.type === 'shape' || !count) {
    const p = PL.SHAPE_PATH[mk.type === 'shape' ? mk.v : 'circle'] || PL.SHAPE_PATH.circle;
    const id = 'cl' + Math.random().toString(36).slice(2, 8);
    const fillY = 24 - 24 * frac;
    wrap.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}"><defs><clipPath id="${id}"><rect x="0" y="${fillY.toFixed(2)}" width="24" height="24"/></clipPath></defs>`
      + `<path d="${p}" fill="${count ? c.color : 'none'}" fill-opacity="${count ? 0.22 : 0}" stroke="${c.color}" stroke-opacity="${count ? 0.9 : 0.45}" stroke-width="1.4" stroke-linejoin="round"/>`
      + (count && mk.type === 'shape' ? `<path d="${p}" fill="${c.color}" clip-path="url(#${id})"/>` : '') + '</svg>';
    if (count && mk.type !== 'shape') wrap.innerHTML = '';
  }
  if (count && mk.type === 'sticker') { wrap.append(h('span', { class: 'mk-emo', style: { fontSize: size * 0.78 + 'px', opacity: String(0.35 + 0.65 * frac) } }, mk.v)); }
  if (count && mk.type === 'image') { const im = h('img', { class: 'mk-img', draggable: 'false', style: { opacity: String(0.35 + 0.65 * frac) } }); assets.url(mk.v).then((u) => { im.src = u; }); wrap.append(im); }
  if (count && frac < 1) wrap.append(h('b', { class: 'mk-n' }, count + '/' + per));
  return wrap;
}

// ---------- милая анимация ----------
export function celebrate(c) {
  const ov = h('div', { class: 'pl-party' });
  const emo = c && c.mark && c.mark.type === 'sticker' ? [c.mark.v, '✨', '💖', '🌸'] : ['💖', '🌸', '✨', '⭐', '🎀', '🌷'];
  for (let i = 0; i < 46; i++) {
    const a = Math.random() * Math.PI * 2, d = 140 + Math.random() * 320;
    ov.append(h('span', { class: 'pp', style: { '--dx': Math.cos(a) * d + 'px', '--dy': Math.sin(a) * d - 80 + 'px', '--r': (Math.random() * 360 - 180) + 'deg', '--del': Math.random() * 0.25 + 's', fontSize: 16 + Math.random() * 22 + 'px' } }, emo[i % emo.length]));
  }
  ov.append(h('div', { class: 'pp-card' }, h('div', { class: 'pp-ico' }, (c && c.icon) || '🎉'), h('b', {}, 'Челлендж пройден!'), h('span', {}, c ? c.title : '')));
  for (const k of ['setProperty']) ov.style[k] && 0;
  document.body.append(ov);
  ov.addEventListener('pointerdown', () => ov.remove());
  setTimeout(() => ov.classList.add('out'), 2600); setTimeout(() => ov.remove(), 3200);
}

// ---------- выбор значка и цвета ----------
function lookPicker(anchor, rec, onDone) {
  const box = h('div', { class: 'pl-look' });
  const em = h('div', { class: 'pl-emo' }, PL.EMOJI.map((e) => h('button', { class: 'pl-e' + (rec.icon === e ? ' on' : ''), onclick: () => { rec.icon = e; onDone(); draw(); } }, e)));
  const cols = h('div', { class: 'pl-cols' });
  const draw = () => {
    em.querySelectorAll('.pl-e').forEach((b) => b.classList.toggle('on', b.textContent === rec.icon));
    cols.replaceChildren(...PL.COLORS.map((c) => h('button', { class: 'pl-c' + (rec.color === c ? ' on' : ''), style: { background: c }, onclick: () => { rec.color = c; onDone(); draw(); } })));
  };
  draw();
  box.append(h('div', { class: 'olab' }, 'Значок'), em, h('div', { class: 'olab' }, 'Цвет'), cols);
  popover(anchor, box, { width: 300 });
}

// ======================================================================
export class PlannerUI {
  constructor(app) {
    this.app = app; this.tab = M.settings.plTab || 'sched'; this.view = null;
    this.el = h('div', { class: 'planner' });
    this.onCollapse = null;
    PL.on(() => this.renderSoon());
  }
  get collapsible() { return !!this.onCollapse; }
  renderSoon() {
    clearTimeout(this._t);
    this._t = setTimeout(() => {
      const a = document.activeElement;
      if (a && this.el.contains(a) && (a.isContentEditable || a.tagName === 'INPUT')) { this._dirty = true; return; }
      this.render();
    }, 30);
  }
  render() {
    this._dirty = false;
    if (!this.el.isConnected) return;
    const st = this.el.querySelector('.pl-body'); const keepScroll = st ? st.scrollTop : 0;
    const head = h('div', { class: 'pl-head' },
      seg([{ id: 'sched', name: 'Расписание' }, { id: 'lists', name: 'Чек-листы' }, { id: 'ch', name: 'Челленджи' }], this.tab, (v) => { this.tab = v; this.view = null; M.settings.plTab = v; M.saveSettings(); this.render(); }, 'pl-seg'),
      h('span', { class: 'sp' }),
      h('button', { class: 'btn small primary pl-add', title: this.tab === 'sched' ? 'Новое событие' : this.tab === 'lists' ? 'Новый список' : 'Новый челлендж', onclick: (e) => (this.tab === 'sched' ? this.eventDialog(null, { date: this.sd || PL.today(), start: Math.min(1380, Math.ceil(PL.nowMin() / 60) * 60), end: Math.min(1440, Math.ceil(PL.nowMin() / 60) * 60 + 60) }) : this.tab === 'lists' ? this.newListDialog() : this.challengeDialog()) }, ico('plus', 16), h('span', {}, 'Создать')),
      this.onCollapse ? h('button', { class: 'ibtn pl-x', title: 'Свернуть панель', onclick: () => this.onCollapse() }, ico('close', 18)) : null);
    const body = h('div', { class: 'pl-body' });
    if (this.view && !PL.get(this.view)) this.view = null;
    if (this.tab === 'sched') this.schedView(body);
    else if (this.tab === 'lists') { if (this.view) this.listDetail(body, PL.get(this.view)); else this.listsOverview(body); }
    else if (this.view) this.chDetail(body, PL.get(this.view)); else this.chOverview(body);
    this.el.replaceChildren(head, body);
    if (this._sameView === this.view) body.scrollTop = keepScroll;
    this._sameView = this.view;
  }
  open(id) { this.view = id; this.render(); }

  // ================= ЧЕК-ЛИСТЫ =================
  listsOverview(body) {
    const lists = PL.all('list');
    if (!lists.length) {
      body.append(h('div', { class: 'pl-empty' }, h('div', { class: 'pl-empty-art' }, '📝'), h('p', {}, 'Здесь будут ваши чек-листы.'), h('button', { class: 'btn primary', onclick: () => this.newListDialog() }, 'Создать первый список')));
      return;
    }
    const grid = h('div', { class: 'pl-cards' });
    lists.forEach((r) => {
      const { n, d } = PL.listProgress(r);
      const dues = r.items.filter((i) => !i.done && i.due).map((i) => PL.dueState(i.due));
      const flag = dues.includes('over') ? h('span', { class: 'pl-due over' }, 'есть просроченные') : dues.includes('soon') ? h('span', { class: 'pl-due soon' }, 'срок скоро') : null;
      grid.append(h('button', { class: 'pl-card', style: { '--c': r.color }, onclick: () => this.open(r.id) },
        h('span', { class: 'pl-ic' }, r.icon),
        h('span', { class: 'pl-ct' }, h('b', {}, r.title), h('small', {}, n ? `${d} из ${n}` + (r.repeat ? (r.repeat === 'daily' ? ' · каждый день' : ' · каждую неделю') : '') : 'пусто'), flag),
        h('span', { class: 'pl-prog' }, h('i', { style: { width: (n ? (100 * d) / n : 0) + '%' } }))));
    });
    body.append(grid);
  }

  newListDialog() {
    const box = h('div', { class: 'col pl-new' });
    const name = h('input', { class: 'inp', placeholder: 'Название списка', value: '' });
    box.append(name, h('div', { class: 'olab' }, 'Начать с шаблона (пункты можно поменять)'));
    const mine = PL.all('template');
    const tgrid = h('div', { class: 'pl-tpls' });
    const pick = (t) => {
      const r = PL.createList({ title: name.value.trim() || t.title, icon: t.icon, color: t.color, repeat: t.repeat || null, items: t.items });
      d.close(); this.open(r.id);
    };
    tgrid.append(h('button', { class: 'pl-tpl', onclick: () => { const r = PL.createList({ title: name.value.trim() || 'Новый список', color: PL.COLORS[PL.all('list').length % PL.COLORS.length] }); d.close(); this.open(r.id); setTimeout(() => this.focusNewItem(), 60); } }, h('span', {}, '＋'), h('b', {}, 'Пустой список')));
    [...PL.TEMPLATES, ...mine].forEach((t) => {
      const b = h('button', { class: 'pl-tpl', style: { '--c': t.color }, onclick: () => pick(t) }, h('span', {}, t.icon), h('b', {}, t.title), h('small', {}, (t.kind === 'template' ? 'мой шаблон · ' : '') + t.items.length + ' ' + plural(t.items.length, 'пункт', 'пункта', 'пунктов')));
      if (t.kind === 'template') b.append(h('i', { class: 'pl-tpl-x', title: 'Удалить шаблон', onclick: async (e) => { e.stopPropagation(); if (await confirmDialog('Удалить шаблон «' + t.title + '»?', { ok: 'Удалить', danger: true })) { await PL.remove(t.id); b.remove(); } } }, '×'));
      tgrid.append(b);
    });
    box.append(tgrid);
    const d = openDialog({ title: 'Новый чек-лист', content: box, wide: true });
    setTimeout(() => name.focus(), 50);
  }

  listDetail(body, r) {
    const top = h('div', { class: 'pl-dtop', style: { '--c': r.color } },
      h('button', { class: 'ibtn', title: 'Ко всем спискам', onclick: () => { this.view = null; this.render(); } }, ico('back', 20)),
      h('button', { class: 'pl-ic big', title: 'Значок и цвет', onclick: (e) => lookPicker(e.currentTarget, r, () => PL.save(r)) }, r.icon));
    const title = h('div', { class: 'pl-title', contenteditable: 'plaintext-only', spellcheck: 'false' }, r.title);
    title.addEventListener('input', () => { r.title = title.textContent.trim() || 'Без названия'; PL.save(r); });
    title.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); title.blur(); } });
    title.addEventListener('blur', () => this._dirty && this.renderSoon());
    top.append(title, h('button', { class: 'ibtn', title: 'Настройки списка', onclick: (e) => this.listMenu(e.currentTarget, r) }, ico('more', 20)));
    const { n, d } = PL.listProgress(r);
    const info = h('div', { class: 'pl-info' }, h('span', { class: 'pl-prog wide', style: { '--c': r.color } }, h('i', { style: { width: (n ? (100 * d) / n : 0) + '%' } })), h('small', {}, `${d} из ${n}`),
      r.repeat ? h('span', { class: 'pl-tag' }, '↻ ' + (r.repeat === 'daily' ? 'каждый день' : 'каждую неделю')) : null,
      r.sortDue ? h('span', { class: 'pl-tag' }, 'по сроку') : null);
    const ul = h('div', { class: 'pl-items', style: { '--c': r.color } });
    let items = r.items.map((it, i) => ({ it, i }));
    if (r.sortDue) {
      // сортируем «группы» (пункт + его подпункты) по сроку
      const groups = []; items.forEach((x) => { if (x.it.level && groups.length) groups[groups.length - 1].push(x); else groups.push([x]); });
      groups.sort((a, b) => (a[0].it.due || '9999') .localeCompare(b[0].it.due || '9999'));
      items = groups.flat();
    }
    items.forEach(({ it }) => ul.append(this.itemRow(r, it)));
    const add = h('div', { class: 'pl-item pl-newitem' }, h('span', { class: 'pl-box ghost' }, '＋'));
    const addT = h('div', { class: 'pl-t', contenteditable: 'plaintext-only', 'data-ph': 'Добавить пункт…' });
    addT.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); const t = addT.textContent.trim(); if (!t) return; addT.textContent = ''; r.items.push(PL.newItem(t)); PL.save(r, { silent: true }); this.render(); this.focusNewItem(); this.app.planner && this.app.planner.emitLive(r.id); }
    });
    addT.addEventListener('blur', () => { const t = addT.textContent.trim(); if (t) { r.items.push(PL.newItem(t)); PL.save(r); } else if (this._dirty) this.renderSoon(); });
    add.append(addT); ul.append(add);
    body.append(top, info, ul);
  }
  focusNewItem() { const t = this.el.querySelector('.pl-newitem .pl-t'); if (t) t.focus(); }

  itemRow(r, it) {
    const row = h('div', { class: 'pl-item' + (it.done ? ' done' : '') + (it.level ? ' sub' : ''), dataset: { id: it.id } });
    const box = h('button', { class: 'pl-box', title: it.done ? 'Снять отметку' : 'Выполнено', onclick: () => { it.done = !it.done; PL.save(r); } });
    const t = h('div', { class: 'pl-t', contenteditable: 'plaintext-only', spellcheck: 'false' }, it.text);
    t.addEventListener('input', () => { it.text = t.textContent; PL.save(r); });
    t.addEventListener('keydown', (e) => {
      const idx = r.items.indexOf(it);
      if (e.key === 'Enter') { e.preventDefault(); const ni = PL.newItem('', it.level); r.items.splice(idx + 1, 0, ni); PL.save(r, { silent: true }); this.render(); this.focusItem(ni.id); }
      else if (e.key === 'Backspace' && !t.textContent) { e.preventDefault(); r.items.splice(idx, 1); PL.save(r, { silent: true }); this.render(); const prev = r.items[idx - 1]; if (prev) this.focusItem(prev.id, true); }
      else if (e.key === 'Tab') { e.preventDefault(); it.level = e.shiftKey ? 0 : (idx > 0 ? 1 : 0); PL.save(r, { silent: true }); this.render(); this.focusItem(it.id, true); }
    });
    t.addEventListener('blur', () => { if (!it.text.trim() && r.items.includes(it)) { r.items.splice(r.items.indexOf(it), 1); PL.save(r); } else if (this._dirty) this.renderSoon(); });
    const chips = h('div', { class: 'pl-chips' });
    if (it.prio) chips.append(h('span', { class: 'pl-prio', style: { background: PL.PRIO[it.prio].c }, title: PL.PRIO[it.prio].name }));
    if (it.due) { const s = PL.dueState(it.due); chips.append(h('span', { class: 'pl-due ' + s, title: 'Срок' }, s === 'over' ? 'было ' + PL.fmtDate(it.due) : PL.diffDays(PL.today(), it.due) === 0 ? 'сегодня' : PL.diffDays(PL.today(), it.due) === 1 ? 'завтра' : 'до ' + PL.fmtDate(it.due))); }
    if (it.link) chips.append(h('button', { class: 'pl-link', title: 'Открыть конспект', onclick: () => this.app.openLink({ nb: it.link.nb, pg: it.link.pg }, this.app.editor) }, '📓 ' + (it.link.title || 'конспект')));
    row.append(box, h('div', { class: 'pl-tw' }, t, chips.childNodes.length ? chips : null), h('button', { class: 'ibtn pl-more', title: 'Срок, важность, ссылка', onclick: (e) => this.itemMenu(e.currentTarget, r, it) }, ico('more', 16)));
    return row;
  }
  focusItem(id, end = false) {
    requestAnimationFrame(() => {
      const t = this.el.querySelector(`.pl-item[data-id="${id}"] .pl-t`); if (!t) return; t.focus();
      const rg = document.createRange(); rg.selectNodeContents(t); rg.collapse(!end ? false : false); const s = getSelection(); s.removeAllRanges(); s.addRange(rg);
    });
  }

  itemMenu(anchor, r, it) {
    const box = h('div', { class: 'col pl-imenu' });
    const date = h('input', { type: 'date', class: 'inp', value: it.due || '' });
    date.addEventListener('change', () => { it.due = date.value || null; PL.save(r); });
    box.append(h('div', { class: 'olab' }, 'Срок'), h('div', { class: 'row' }, date,
      h('button', { class: 'btn small', onclick: () => { it.due = PL.today(); date.value = it.due; PL.save(r); } }, 'Сегодня'),
      h('button', { class: 'btn small', onclick: () => { it.due = null; date.value = ''; PL.save(r); } }, 'Без срока')));
    box.append(h('div', { class: 'olab' }, 'Важность'), seg(PL.PRIO.map((p) => ({ id: p.id, name: p.c ? '●' : '—', title: p.name })), it.prio || 0, (v) => { it.prio = v; PL.save(r); }, 'pl-prioseg'));
    [...box.querySelectorAll('.pl-prioseg .seg-b')].forEach((b, i) => { if (PL.PRIO[i].c) b.style.color = PL.PRIO[i].c; });
    const idx = r.items.indexOf(it);
    box.append(h('div', { class: 'col' },
      idx > 0 ? h('button', { class: 'btn small', onclick: () => { it.level = it.level ? 0 : 1; PL.save(r); closeAllPopovers(); } }, it.level ? '⇤ Сделать обычным пунктом' : '⇥ Сделать подпунктом') : null,
      h('button', { class: 'btn small', onclick: async () => {
        closeAllPopovers();
        const { pickNotebookPage } = await import('./dialogs.js'); const t = await pickNotebookPage('Какой конспект открыть по этому пункту?'); if (!t) return;
        const nb = await M.getNotebook(t.nb); it.link = { nb: t.nb, pg: t.pg || null, title: nb ? nb.title : 'конспект' }; PL.save(r);
      } }, it.link ? '📓 Другая ссылка на конспект' : '📓 Ссылка на конспект'),
      it.link ? h('button', { class: 'btn small', onclick: () => { it.link = null; PL.save(r); closeAllPopovers(); } }, 'Убрать ссылку') : null,
      h('button', { class: 'btn small danger', onclick: () => { r.items.splice(r.items.indexOf(it), 1); PL.save(r); closeAllPopovers(); } }, 'Удалить пункт')));
    popover(anchor, box, { width: 300 });
  }

  listMenu(anchor, r) {
    const ed = this.app.editor;
    const box = h('div', { class: 'col pl-imenu' },
      h('div', { class: 'olab' }, 'Повторять (отметки сами снимаются)'),
      seg([{ id: 'none', name: 'Нет' }, { id: 'daily', name: 'Каждый день' }, { id: 'weekly', name: 'Каждую неделю' }], r.repeat || 'none', (v) => { r.repeat = v === 'none' ? null : v; r.lastReset = v === 'weekly' ? PL.weekKey(PL.today()) : PL.today(); PL.save(r); }),
      (() => { const c = h('input', { type: 'checkbox', checked: !!r.sortDue }); c.onchange = () => { r.sortDue = c.checked; PL.save(r); }; return h('label', { class: 'chk' }, c, 'Сортировать по сроку'); })(),
      h('button', { class: 'btn small', onclick: () => { r.items.forEach((i) => { i.done = false; }); PL.save(r); closeAllPopovers(); } }, '↺ Снять все отметки'),
      ed ? h('button', { class: 'btn small primary', onclick: () => { closeAllPopovers(); this.insertIntoPage(r); } }, '📄 Вставить в открытый конспект') : h('p', { class: 'hint' }, 'Чтобы вставить список в конспект, откройте конспект.'),
      h('button', { class: 'btn small', onclick: () => { PL.saveAsTemplate(r); closeAllPopovers(); toast('Сохранено как шаблон'); } }, '☆ Сохранить как шаблон'),
      h('button', { class: 'btn small danger', onclick: async () => { closeAllPopovers(); if (await confirmDialog('Удалить список «' + r.title + '»? Вставленные в конспекты копии покажут, что список удалён.', { ok: 'Удалить', danger: true })) { this.view = null; await PL.remove(r.id); } } }, 'Удалить список'));
    popover(anchor, box, { width: 300 });
  }

  insertIntoPage(r) {
    const ed = this.app.editor; if (!ed) return;
    const c = ed.viewCenterLocal();
    const w = 320, hh = 46 + r.items.length * 30;
    let x = c.x - w / 2, y = c.y - hh / 2;
    if (!ed.isInf && ed.pageW) { x = clamp(x, 30, Math.max(30, ed.pageW - w - 30)); y = clamp(y, 30, Math.max(30, ed.pageH - hh - 30)); }
    const o = { id: Math.random().toString(36).slice(2, 11), type: 'checklist', listId: r.id, x, y, w, h: hh, rot: 0 };
    ed.addObjs(c.pageId, [o]); ed.select([o.id], c.pageId); ed.setTool('select'); ed.refreshUI && ed.refreshUI();
    toast('Список вставлен — отметки в конспекте и в панели общие');
  }

  // ================= ЧЕЛЛЕНДЖИ =================
  chOverview(body) {
    const all = PL.all('challenge'); const active = all.filter((c) => !PL.isArchived(c)); const arch = all.filter((c) => PL.isArchived(c));
    if (!all.length) {
      body.append(h('div', { class: 'pl-empty' }, h('div', { class: 'pl-empty-art' }, '🌸'), h('p', {}, 'Челлендж — это привычка на несколько дней: отмечайтесь каждый день и смотрите, как растёт серия.'), h('button', { class: 'btn primary', onclick: () => this.challengeDialog() }, 'Начать первый челлендж')));
      return;
    }
    const grid = h('div', { class: 'pl-cards' });
    const t = PL.today();
    active.forEach((c) => grid.append(this.chCard(c, t)));
    if (!active.length) grid.append(h('p', { class: 'hint' }, 'Активных челленджей нет — создайте новый!'));
    body.append(grid);
    if (arch.length) {
      const det = h('details', { class: 'pl-arch' }, h('summary', {}, `Завершённые (${arch.length})`));
      const g2 = h('div', { class: 'pl-cards' }); arch.forEach((c) => g2.append(this.chCard(c, t, true))); det.append(g2); body.append(det);
    }
  }
  chCard(c, t, archived = false) {
    const st = PL.chStats(c); const inRange = t >= c.start && (!c.days || t <= PL.chEnd(c));
    const todayBtn = !archived && inRange ? h('button', { class: 'pl-today', title: 'Отметить сегодня', onclick: (e) => { e.stopPropagation(); this.mark(c, t, false, e.currentTarget); } }, markEl(c, c.marks[t] || 0, 34)) : null;
    const card = h('div', { class: 'pl-card ch' + (archived ? ' arch' : ''), style: { '--c': c.color }, onclick: () => this.open(c.id) },
      h('span', { class: 'pl-ic' }, c.icon),
      h('span', { class: 'pl-ct' }, h('b', {}, c.title),
        h('small', {}, c.days ? `${st.done} из ${c.days} ${plural(c.days, 'дня', 'дней', 'дней')}` : `${st.done} ${plural(st.done, 'день', 'дня', 'дней')}`, st.streak > 1 ? h('span', { class: 'pl-streak' }, ` · 🔥 ${st.streak} подряд`) : null, c.done ? h('span', { class: 'pl-streak' }, ' · пройден ✓') : null),
        c.days ? h('span', { class: 'pl-prog' }, h('i', { style: { width: st.pct * 100 + '%' } })) : null),
      todayBtn);
    return card;
  }
  mark(c, day, back, cellEl) {
    const res = PL.markDay(c, day, back);
    if (cellEl) { cellEl.classList.remove('pop'); void cellEl.offsetWidth; cellEl.classList.add('pop'); }
    if (res.justFinished) setTimeout(() => celebrate(c), 250);
  }
  chDetail(body, c) {
    const st = PL.chStats(c); const t = PL.today();
    const top = h('div', { class: 'pl-dtop', style: { '--c': c.color } },
      h('button', { class: 'ibtn', title: 'Ко всем челленджам', onclick: () => { this.view = null; this.render(); } }, ico('back', 20)),
      h('span', { class: 'pl-ic big' }, c.icon), h('div', { class: 'pl-title static' }, c.title),
      h('button', { class: 'ibtn', title: 'Изменить', onclick: () => this.challengeDialog(c) }, ico('edit', 18)));
    const stats = h('div', { class: 'pl-stats', style: { '--c': c.color } },
      h('div', {}, h('b', {}, String(st.done)), h('small', {}, c.days ? 'из ' + c.days : plural(st.done, 'день', 'дня', 'дней'))),
      h('div', {}, h('b', {}, '🔥 ' + st.streak), h('small', {}, 'подряд')),
      c.days ? h('div', {}, h('b', {}, Math.round(st.pct * 100) + '%'), h('small', {}, c.done ? 'пройден!' : 'пройдено')) : null);
    const hint = h('p', { class: 'hint' }, (c.perDay > 1 ? `Нажмите на день до ${c.perDay} раз — по отметке за каждый раз. ` : 'Нажмите на день, чтобы отметиться. ') + 'Правый клик или долгое нажатие — убрать отметку.');
    // сетка дней, неделя с понедельника
    const end = c.days ? PL.chEnd(c) : PL.addDays(t > c.start ? t : c.start, 13);
    const grid = h('div', { class: 'pl-cal', style: { '--c': c.color } });
    ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].forEach((d) => grid.append(h('span', { class: 'pl-wd' }, d)));
    const lead = (PL.parseDk(c.start).getDay() + 6) % 7; for (let i = 0; i < lead; i++) grid.append(h('span'));
    for (let d = c.start, n = 1; d <= end; d = PL.addDays(d, 1), n++) {
      const future = d > t; const cnt = c.marks[d] || 0;
      const cell = h('button', { class: 'pl-day' + (d === t ? ' today' : '') + (future ? ' future' : ''), title: PL.fmtDate(d) + (future ? ' — ещё впереди' : ''), disabled: future || null });
      cell.append(markEl(c, cnt, 30), h('small', {}, String(n)));
      if (!future) {
        const day = d;
        cell.addEventListener('click', () => { this.mark(c, day, false, cell); });
        cell.addEventListener('contextmenu', (e) => { e.preventDefault(); this.mark(c, day, true, cell); });
        let lp = 0; cell.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') return; lp = setTimeout(() => { lp = -1; this.mark(c, day, true, cell); }, 550); });
        cell.addEventListener('pointerup', (e) => { if (lp === -1) { e.preventDefault(); } clearTimeout(lp); });
        cell.addEventListener('click', (e) => { if (lp === -1) { e.stopImmediatePropagation(); lp = 0; } }, true);
      }
      grid.append(cell);
    }
    const meta = h('p', { class: 'hint' }, 'Начало: ' + PL.fmtDate(c.start) + (c.days ? ' · окончание: ' + PL.fmtDate(PL.chEnd(c)) : ' · без срока'));
    body.append(top, stats, grid, hint, meta,
      h('div', { class: 'row pl-chact' }, h('button', { class: 'btn small danger', onclick: async () => { if (await confirmDialog('Удалить челлендж «' + c.title + '» со всеми отметками?', { ok: 'Удалить', danger: true })) { this.view = null; await PL.remove(c.id); } } }, 'Удалить челлендж')));
  }

  challengeDialog(edit = null) {
    const c = edit ? JSON.parse(JSON.stringify(edit)) : { title: '', icon: '🌸', color: PL.COLORS[(PL.all('challenge').length + 1) % PL.COLORS.length], days: 30, start: PL.today(), perDay: 1, mark: { type: 'shape', v: 'circle' }, marks: {} };
    const box = h('div', { class: 'col pl-chdlg' });
    const name = h('input', { class: 'inp', placeholder: 'Например: «30 дней японского», «Пить воду»', value: c.title });
    const lookBtn = h('button', { class: 'pl-ic big', style: { '--c': c.color }, title: 'Значок и цвет', onclick: (e) => lookPicker(e.currentTarget, c, () => { lookBtn.textContent = c.icon; lookBtn.style.setProperty('--c', c.color); drawMarks(); }) }, c.icon);
    box.append(h('div', { class: 'row' }, lookBtn, name));
    // длительность
    const custom = h('input', { type: 'number', class: 'inp small', min: 1, max: 1000, value: PL.DURATIONS.includes(c.days) ? '' : c.days, placeholder: 'своё', style: { width: '90px' } });
    custom.addEventListener('input', () => { const v = parseInt(custom.value, 10); if (v > 0) { c.days = v; [...durSeg.children].forEach((b) => b.classList.remove('on')); } });
    const durSeg = seg(PL.DURATIONS.map((d) => ({ id: d, name: d ? String(d) : 'без срока' })), c.days, (v) => { c.days = v; custom.value = ''; });
    box.append(h('div', { class: 'olab' }, 'Сколько дней'), h('div', { class: 'row wrap' }, durSeg, custom));
    const start = h('input', { type: 'date', class: 'inp', value: c.start }); start.addEventListener('change', () => { if (start.value) c.start = start.value; });
    const per = h('input', { type: 'number', class: 'inp small', min: 1, max: 30, value: c.perDay || 1, style: { width: '80px' } }); per.addEventListener('input', () => { c.perDay = clamp(parseInt(per.value, 10) || 1, 1, 30); drawMarks(); });
    box.append(h('div', { class: 'row wrap pl-two' }, h('label', { class: 'col' }, h('span', { class: 'olab' }, 'Начало'), start), h('label', { class: 'col' }, h('span', { class: 'olab' }, 'Отметок в день'), per)));
    // вид отметки
    const mtabs = h('div', { class: 'pl-mtabs' }); const mbox = h('div', { class: 'pl-mgrid' });
    let mt = c.mark.type;
    const drawMarks = () => {
      mtabs.replaceChildren(seg([{ id: 'shape', name: 'Форма' }, { id: 'sticker', name: 'Наклейка' }, { id: 'image', name: 'Своя картинка' }], mt, (v) => { mt = v; drawMarks(); }));
      mbox.replaceChildren();
      const opt = (mark, label) => { const on = c.mark.type === mark.type && c.mark.v === mark.v; const b = h('button', { class: 'pl-mopt' + (on ? ' on' : ''), title: label || '', onclick: () => { c.mark = mark; drawMarks(); } }, markEl({ ...c, mark, perDay: 1 }, 1, 30)); return b; };
      if (mt === 'shape') PL.SHAPES.forEach((s) => mbox.append(opt({ type: 'shape', v: s }, PL.SHAPE_NAMES[s])));
      if (mt === 'sticker') PL.STICKERS.forEach((s) => mbox.append(opt({ type: 'sticker', v: s })));
      if (mt === 'image') {
        const mine = M.settings.plImages || [];
        mine.forEach((id) => mbox.append(opt({ type: 'image', v: id })));
        mbox.append(h('button', { class: 'pl-mopt add', title: 'Добавить картинку', onclick: async () => {
          const [f] = await pickFile('image/*'); if (!f) return;
          try { const r = await downscaleImage(f, 160); const id = await assets.put(r.blob, { name: f.name, w: r.w, h: r.h, kind: 'mark' }); M.settings.plImages = [...mine, id]; M.saveSettings(); c.mark = { type: 'image', v: id }; drawMarks(); } catch (e) { toast('Не удалось открыть картинку'); }
        } }, '＋'));
        if (!mine.length) mbox.append(h('p', { class: 'hint' }, 'Загрузите свою картинку (лучше с прозрачным фоном, PNG) — ею будут отмечаться дни.'));
      }
    };
    drawMarks();
    box.append(h('div', { class: 'olab' }, 'Чем отмечать дни'), mtabs, mbox);
    const d = openDialog({ title: edit ? 'Челлендж' : 'Новый челлендж', content: box, wide: true, buttons: [{ label: 'Отмена' }, { label: edit ? 'Сохранить' : 'Начать', primary: true, onClick: () => {
      c.title = name.value.trim() || 'Челлендж';
      if (edit) { Object.assign(edit, { title: c.title, icon: c.icon, color: c.color, days: c.days, start: c.start, perDay: c.perDay, mark: c.mark }); const st = PL.chStats(edit); edit.done = !!(edit.days && st.done >= edit.days); PL.save(edit); }
      else { const r = PL.createChallenge(c); this.tab = 'ch'; this.view = r.id; this.render(); }
    } }] });
    if (!edit) setTimeout(() => name.focus(), 50);
  }
}

// ======================================================================
// Размещение панели: ПК — справа на полке и свёрнутая в конспекте; телефон/планшет — вкладка
export class PlannerHost {
  constructor(app) {
    this.app = app; this.ui = new PlannerUI(app);
    this.side = h('aside', { class: 'pl-side' });
    this.float = null; this.edOpen = false;
    addEventListener('resize', () => { clearTimeout(this._rt); this._rt = setTimeout(() => this.relayout(), 120); });
    PL.on((id) => this.emitLive(id));
  }
  isDock() { const fine = matchMedia('(pointer: fine)').matches; return innerWidth >= 1000 && (fine || !!M.settings.plPanelTablet); }
  width() { const w = M.settings.plWidth || Math.round(innerWidth * 0.46); return clamp(w, 340, Math.max(340, innerWidth - 420)); }
  applyWidth() { document.documentElement.style.setProperty('--plw', this.width() + 'px'); }

  // ----- полка -----
  forShelf(shelf) {
    this.shelf = shelf; this.applyWidth();
    const dock = this.isDock(); const root = shelf.root;
    root.classList.toggle('pl-dock', dock); root.classList.toggle('pl-tabs', !dock);
    root.classList.toggle('show-planner', !dock && !!M.settings.plShowTab);
    const collapsed = dock && !!M.settings.plShelfCollapsed;
    this.side.className = 'pl-side' + (collapsed ? ' collapsed' : '');
    this.ui.onCollapse = dock ? () => { M.settings.plShelfCollapsed = true; M.saveSettings(); this.forShelf(shelf); } : null;
    if (collapsed) this.side.replaceChildren(this.strip(() => { M.settings.plShelfCollapsed = false; M.saveSettings(); this.forShelf(shelf); }));
    else { this.side.replaceChildren(this.resizer(), this.ui.el); }
    if (!this.side.isConnected || this.side.parentElement !== shelf.cols) { /* полка сама вставит */ }
    requestAnimationFrame(() => { this.ui.render(); this.fitSide(); });
    return this.side;
  }
  tabbar(shelf) {
    if (this.isDock()) return null;
    const on = !!M.settings.plShowTab;
    const go = (v) => { M.settings.plShowTab = v; M.saveSettings(); shelf.root.classList.toggle('show-planner', v); bar.querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', i === (v ? 1 : 0))); if (v) { this.ui.render(); requestAnimationFrame(() => this.fitSide()); } };
    const bar = h('nav', { class: 'pl-tabbar' },
      h('button', { class: on ? '' : 'on', onclick: () => go(false) }, ico('book', 20), h('span', {}, 'Конспекты')),
      h('button', { class: on ? 'on' : '', onclick: () => go(true) }, ico('check', 20), h('span', {}, 'Планер')));
    return bar;
  }
  fitSide() {
    if (!this.side.isConnected || !this.shelf) return;
    const root = this.shelf.root; const tabs = root.classList.contains('pl-tabs');
    if (!root.classList.contains('pl-dock') && !(tabs && root.classList.contains('show-planner'))) { this.side.style.height = ''; return; }
    const r = this.side.getBoundingClientRect(); const top = Math.max(12, r.top);
    this.side.style.height = Math.max(260, innerHeight - top - (tabs ? 96 : 16)) + 'px';
  }
  strip(onOpen) {
    return h('button', { class: 'pl-strip', title: 'Открыть расписание, чек-листы и челленджи', onclick: onOpen }, ico('check', 18), h('span', {}, 'Планер'));
  }
  resizer() {
    const r = h('div', { class: 'pl-resize', title: 'Потяните, чтобы изменить ширину' });
    r.addEventListener('pointerdown', (e) => {
      e.preventDefault(); r.setPointerCapture(e.pointerId); const x0 = e.clientX, w0 = this.width();
      r.onpointermove = (ev) => { M.settings.plWidth = clamp(w0 + (x0 - ev.clientX), 340, innerWidth - 420); this.applyWidth(); };
      r.onpointerup = () => { r.onpointermove = null; M.saveSettings(); dispatchEvent(new Event('resize')); };
    });
    r.addEventListener('dblclick', () => { M.settings.plWidth = null; M.saveSettings(); this.applyWidth(); });
    return r;
  }

  // ----- конспект -----
  forEditor(ed) {
    this.edOpen = false; this.ed = ed;
    if (this.float) this.float.remove();
    if (!this.isDock()) { this.float = null; return; }
    this.applyWidth();
    this.float = h('div', { class: 'pl-float' });
    ed.root.append(this.float);
    this.drawFloat();
  }
  drawFloat() {
    const f = this.float; if (!f) return;
    f.classList.toggle('open', this.edOpen);
    if (!this.edOpen) { this.ui.onCollapse = null; f.replaceChildren(this.strip(() => { this.edOpen = true; this.drawFloat(); })); return; }
    this.ui.onCollapse = () => { this.edOpen = false; this.drawFloat(); };
    f.replaceChildren(this.resizer(), this.ui.el); this.ui.render();
  }
  leaveEditor() { if (this.float) this.float.remove(); this.float = null; this.ed = null; }

  relayout() {
    this.applyWidth();
    if (this.app.editor) { const want = this.isDock(); if (!!this.float !== want) this.forEditor(this.app.editor); }
    else if (this.shelf && this.shelf.root.isConnected) this.shelf.render();
    this.fitSide();
  }

  // вставленные в страницы списки обновляются сразу
  emitLive(id) {
    const ed = this.app.editor; if (!ed) return;
    ed.views && ed.views.forEach((v) => { const pg = v.page; if (!pg) return; pg.objects.forEach((o) => { if ((o.type === 'checklist' && (!id || o.listId === id)) || o.type === 'schedule') v.update(o); }); });
  }
}
