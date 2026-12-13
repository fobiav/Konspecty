// Окно «Веб»: сайты во вкладках поверх любого экрана приложения
import { h, clamp, uid, openDialog, popupMenu, promptDialog, confirmDialog, toast } from './util.js';
import { ico } from './icons.js';
import * as M from './model.js';

const NARROW = 700;
const SANDBOX = 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox';

export function normalizeUrl(v) {
  v = String(v || '').trim(); if (!v) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) v = 'https://' + v;
  try {
    const u = new URL(v);
    if (u.protocol === 'http:') u.protocol = 'https:';
    return u.protocol === 'https:' && u.hostname.includes('.') ? u.href : null;
  } catch (_) { return null; }
}

export class WebWindow {
  constructor() {
    this.st = M.settings.web || (M.settings.web = {
      tabs: [{ id: uid(), title: 'Jisho', url: 'https://jisho.org/' }], active: null,
      open: false, pinned: false, x: null, y: 90, w: 440, h: 540, sheetH: null, side: 'left', chipY: 0.68,
    });
    this.frames = new Map(); // id вкладки → iframe; из DOM не переставляются, иначе сайт перезагрузится
    this.build();
    addEventListener('resize', () => this.place());
    addEventListener('online', () => this.render());
    addEventListener('offline', () => this.render());
    this.render();
  }

  save() { M.saveSettings(); }
  get tab() { return this.st.tabs.find((t) => t.id === this.st.active) || this.st.tabs[0] || null; }

  build() {
    const btn = (icon, title, fn) => h('button', { class: 'ibtn', title, onclick: fn }, ico(icon, 18));
    this.pinBtn = btn('pin', 'Закрепить окно', () => { this.st.pinned = !this.st.pinned; this.save(); this.render(); });
    this.bar = h('div', { class: 'ww-bar' }, ico('globe', 18), h('span', { class: 'ww-title' }, 'Веб'),
      this.pinBtn,
      btn('external', 'Открыть отдельно (если во вкладке пусто)', () => this.openOutside()),
      btn('more', 'Действия с вкладкой', (e) => this.menu(e.currentTarget)),
      btn('minus', 'Свернуть', () => this.toggle(false)));
    this.tabsEl = h('div', { class: 'ww-tabs' });
    this.note = h('div', { class: 'ww-note' });
    this.body = h('div', { class: 'ww-body' }, this.note);
    this.grip = h('div', { class: 'ww-grip', title: 'Потяните, чтобы изменить размер' });
    this.root = h('div', { class: 'ww' }, this.bar, this.tabsEl, this.body, this.grip);
    this.chip = h('button', { class: 'ww-chip', title: 'Веб: сайты и словари' }, ico('globe', 20), h('span', {}, 'Веб'));
    document.body.append(this.root, this.chip);
    this.dragging(this.bar, (start, dx, dy) => {
      if (this.narrow) this.st.sheetH = clamp(start.h - dy, 220, innerHeight - 40);
      else { this.st.x = clamp(start.x + dx, 8, innerWidth - start.w - 8); this.st.y = clamp(start.y + dy, 8, innerHeight - start.h - 8); }
    });
    this.dragging(this.grip, (start, dx, dy) => {
      this.st.x = start.x; this.st.y = start.y;
      this.st.w = clamp(start.w + dx, 300, innerWidth - start.x - 8); this.st.h = clamp(start.h + dy, 240, innerHeight - start.y - 8);
    });
    this.chipDrag();
  }

  // перетаскивание; пока тянем, сайт не должен перехватывать указатель
  dragging(handle, move) {
    handle.addEventListener('pointerdown', (e) => {
      if (this.st.pinned || e.button > 0 || e.target.closest('button')) return;
      e.preventDefault();
      const r = this.root.getBoundingClientRect(); const start = { x: r.left, y: r.top, w: r.width, h: r.height };
      const sx = e.clientX, sy = e.clientY;
      handle.setPointerCapture(e.pointerId); this.root.classList.add('moving');
      const mv = (ev) => { move(start, ev.clientX - sx, ev.clientY - sy); this.place(); };
      const up = () => { handle.removeEventListener('pointermove', mv); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up); this.root.classList.remove('moving'); this.save(); };
      handle.addEventListener('pointermove', mv); handle.addEventListener('pointerup', up); handle.addEventListener('pointercancel', up);
    });
  }

  chipDrag() {
    const c = this.chip; let start = null, moved = false;
    c.addEventListener('pointerdown', (e) => { start = { x: e.clientX, y: e.clientY }; moved = false; c.setPointerCapture(e.pointerId); });
    c.addEventListener('pointermove', (e) => {
      if (!start || (!moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 8)) return;
      moved = true; this.st.side = e.clientX > innerWidth / 2 ? 'right' : 'left'; this.st.chipY = clamp(e.clientY / innerHeight, 0.08, 0.9); this.place();
    });
    c.addEventListener('pointerup', () => { if (start && moved) this.save(); start = null; });
    c.addEventListener('click', () => { if (!moved) this.toggle(true); moved = false; });
  }

  get narrow() { return innerWidth < NARROW; }

  // сохранённые размеры не перезаписываем: при возврате большого экрана всё встанет как было
  place() {
    const s = this.st, el = this.root.style;
    this.chip.classList.toggle('right', s.side === 'right');
    this.chip.style.top = s.chipY * 100 + '%';
    this.root.classList.toggle('sheet', this.narrow);
    if (this.narrow) {
      Object.assign(el, { left: '0px', top: 'auto', bottom: '0px', width: '100%', height: clamp(s.sheetH || innerHeight * 0.55, 220, innerHeight - 40) + 'px' });
      return;
    }
    const w = clamp(s.w, 300, innerWidth - 16), hh = clamp(s.h, 240, innerHeight - 16);
    Object.assign(el, { bottom: 'auto', width: w + 'px', height: hh + 'px', left: clamp(s.x ?? innerWidth - w - 20, 8, innerWidth - w - 8) + 'px', top: clamp(s.y, 8, innerHeight - hh - 8) + 'px' });
  }

  toggle(open) { this.st.open = open; this.save(); this.render(); }

  render() {
    const s = this.st, tab = this.tab;
    s.active = tab ? tab.id : null;
    this.root.classList.toggle('open', s.open);
    this.root.classList.toggle('pinned', s.pinned);
    this.chip.classList.toggle('hidden', s.open);
    this.pinBtn.classList.toggle('on', s.pinned);
    this.pinBtn.dataset.tip = s.pinned ? 'Открепить окно' : 'Закрепить окно';
    this.tabsEl.replaceChildren(
      ...s.tabs.map((t) => h('button', { class: 'ww-tab' + (t.id === s.active ? ' on' : ''), title: t.url, onclick: () => { s.active = t.id; this.save(); this.render(); } }, t.title)),
      h('button', { class: 'ww-tab add', title: 'Добавить сайт', onclick: () => this.addDialog() }, '+'));
    this.place();
    if (!s.open) return;
    const offline = !navigator.onLine;
    if (tab && !offline && !this.frames.has(tab.id)) {
      const f = h('iframe', { class: 'ww-frame', sandbox: SANDBOX, allow: 'clipboard-write; microphone', title: tab.title, src: tab.url });
      this.frames.set(tab.id, f); this.body.append(f);
    }
    this.frames.forEach((f, id) => f.classList.toggle('on', id === s.active));
    this.note.textContent = offline ? 'Нет интернета. Сайты заработают, когда он появится.' : tab ? '' : 'Добавьте первый сайт кнопкой «+».';
    this.note.classList.toggle('on', !!this.note.textContent);
  }

  addDialog() {
    const url = h('input', { class: 'inp', placeholder: 'Ссылка, например jisho.org', inputmode: 'url' });
    const name = h('input', { class: 'inp', placeholder: 'Название вкладки (необязательно)' });
    const ok = () => {
      const u = normalizeUrl(url.value); if (!u) { toast('Нужна ссылка вида https://сайт'); return false; }
      const t = { id: uid(), title: name.value.trim() || new URL(u).hostname.replace(/^www\./, ''), url: u };
      this.st.tabs.push(t); this.st.active = t.id; this.save(); this.render(); return true;
    };
    const d = openDialog({ title: 'Новая вкладка', content: h('div', { class: 'col' }, url, name, h('p', { class: 'hint' }, 'Некоторые сайты запрещают встраивание: тогда во вкладке будет пусто. Их можно открыть отдельно кнопкой со стрелкой.')),
      buttons: [{ label: 'Отмена' }, { label: 'Добавить', primary: true, onClick: () => ok() }] });
    [url, name].forEach((i) => i.addEventListener('keydown', (e) => { if (e.key === 'Enter' && ok()) d.close(); }));
    setTimeout(() => url.focus(), 30);
  }

  menu(anchor) {
    const t = this.tab; if (!t) { this.addDialog(); return; }
    const r = anchor.getBoundingClientRect(), list = this.st.tabs, i = list.indexOf(t);
    const move = (d) => { list.splice(i, 1); list.splice(i + d, 0, t); this.save(); this.render(); };
    const drop = () => { const f = this.frames.get(t.id); if (f) f.remove(); this.frames.delete(t.id); };
    popupMenu(r.left, r.bottom + 6, [
      { label: 'В начало сайта', onClick: () => { drop(); this.render(); } },
      { label: 'Переименовать', onClick: async () => { const v = await promptDialog('Название вкладки', t.title); if (v) { t.title = v; this.save(); this.render(); } } },
      { label: 'Изменить ссылку', onClick: async () => { const v = await promptDialog('Ссылка', t.url); if (v === null) return; const u = normalizeUrl(v); if (!u) { toast('Нужна ссылка вида https://сайт'); return; } t.url = u; drop(); this.save(); this.render(); } },
      ...(i > 0 ? [{ label: '← Передвинуть левее', onClick: () => move(-1) }] : []),
      ...(i < list.length - 1 ? [{ label: '→ Передвинуть правее', onClick: () => move(1) }] : []),
      { sep: true },
      { label: 'Удалить вкладку', danger: true, onClick: async () => { if (!(await confirmDialog('Удалить вкладку «' + t.title + '»?', { ok: 'Удалить', danger: true }))) return; drop(); list.splice(list.indexOf(t), 1); this.st.active = (list[Math.max(0, i - 1)] || {}).id || null; this.save(); this.render(); } },
    ]);
  }

  openOutside() {
    const t = this.tab; if (!t) return;
    window.open(t.url, '_blank', 'noopener,noreferrer,width=460,height=700');
  }
}
