// Полка: папки и тетради-обложки
import { h, confirmDialog, promptDialog, popupMenu, toast, openDialog } from './util.js';
import { ico } from './icons.js';
import { renderCover } from './covers.js';
import * as M from './model.js';
import { newNotebookDialog, notebookSettingsDialog, settingsDialog, trashDialog, searchDialog } from './dialogs.js';
import { THEMES } from './themes.js';

export class Shelf {
  constructor(app) {
    this.app = app; this.folderId = M.settings.lastFolder || null; this.filter = { tag: null, fav: false };
    this.root = h('div', { class: 'shelf' });
    M.on('data', () => this.scheduleRender());
    this.root.addEventListener('scroll', () => this.app.planner && this.app.planner.fitSide(), { passive: true });
  }
  scheduleRender() { clearTimeout(this._t); this._t = setTimeout(() => this.root.isConnected && this.render(), 40); }
  async open(folderId = this.folderId) { this.folderId = folderId; M.settings.lastFolder = folderId; M.saveSettings(); await this.render(); }

  async render() {
    const [path, ch, tags] = await Promise.all([M.folderPath(this.folderId), M.listChildren(this.folderId), M.allTags()]);
    let { folders, notebooks } = ch;
    if (this.filter.fav) { const [af, an] = await Promise.all([M.allFolders(), M.allNotebooks()]); folders = af.filter((f) => f.fav && !f.trashed); notebooks = an.filter((n) => n.fav && !n.trashed); }
    else if (this.filter.tag) { notebooks = (await M.allNotebooks()).filter((n) => !n.trashed && (n.tags || []).includes(this.filter.tag)); folders = []; }
    const head = h('header', { class: 'shelf-head' },
      h('div', { class: 'brand' }, h('span', { class: 'logo' }, '✿'), h('h1', {}, 'Мои конспекты')),
      h('div', { class: 'sh-actions' },
        h('button', { class: 'btn ghost', onclick: () => searchDialog(this.app) }, ico('search', 18), h('span', {}, 'Поиск')),
        h('button', { class: 'btn ghost', onclick: () => trashDialog(() => this.render()) }, ico('trash', 18), h('span', {}, 'Корзина')),
        h('button', { class: 'btn ghost', onclick: () => this.app.importDialog() }, ico('upload', 18), h('span', {}, 'Импорт')),
        h('button', { class: 'btn ghost', onclick: () => this.app.backupDialog() }, ico('download', 18), h('span', {}, 'Копии')),
        h('button', { class: 'btn ghost', onclick: () => settingsDialog(() => this.render()) }, ico('palette', 18), h('span', {}, 'Тема и настройки'))));
    const crumbs = h('nav', { class: 'crumbs' }, h('button', { class: 'crumb', onclick: () => this.go(null) }, ico('home', 16), ' Полка'),
      path.map((f) => [h('span', { class: 'sepc' }, '›'), h('button', { class: 'crumb', onclick: () => this.go(f.id) }, f.title)]));
    const bar = h('div', { class: 'shelf-bar' }, crumbs, h('span', { class: 'sp' }),
      h('button', { class: 'chip' + (this.filter.fav ? ' on' : ''), onclick: () => { this.filter.fav = !this.filter.fav; this.filter.tag = null; this.render(); } }, '★ Избранное'),
      ...tags.slice(0, 12).map((t) => h('button', { class: 'chip' + (this.filter.tag === t ? ' on' : ''), onclick: () => { this.filter.tag = this.filter.tag === t ? null : t; this.filter.fav = false; this.render(); } }, '#' + t)),
      h('button', { class: 'btn', onclick: () => this.newFolder() }, ico('folder', 18), h('span', {}, 'Папка')),
      h('button', { class: 'btn primary', onclick: () => this.newNotebook() }, ico('plus', 18), h('span', {}, 'Новый конспект')));
    const main = h('main', { class: 'shelf-main' });
    if (!folders.length && !notebooks.length) {
      main.append(h('div', { class: 'empty' }, h('div', { class: 'empty-art' }, '📓'), h('h2', {}, this.filter.fav || this.filter.tag ? 'Здесь пока пусто' : 'Здесь пока нет конспектов'), h('p', {}, 'Нажмите «Новый конспект», чтобы начать. Всё хранится только на вашем устройстве.'),
        !this.filter.fav && !this.filter.tag ? h('button', { class: 'btn primary big', onclick: () => this.newNotebook() }, 'Создать первый конспект') : null));
    } else {
      const items = h('div', { class: 'books' });
      folders.forEach((f) => items.append(this.folderCard(f)));
      notebooks.forEach((n) => items.append(this.bookCard(n)));
      main.append(items);
    }
    const side = this.app.planner ? this.app.planner.forShelf(this) : null;
    this.cols = h('div', { class: 'shelf-cols' }, main, side);
    this.root.replaceChildren(head, bar, this.cols, this.app.planner ? this.app.planner.tabbar(this) : null);
    if (this.app.planner) requestAnimationFrame(() => this.app.planner.fitSide());
  }
  go(id) { this.filter = { tag: null, fav: false }; this.open(id); }

  folderCard(f) {
    const card = h('div', { class: 'item folder', draggable: 'true', dataset: { id: f.id } },
      h('div', { class: 'folder-body', style: f.color ? { '--fc': f.color } : {} }, h('div', { class: 'folder-tab' }), h('div', { class: 'folder-front' }, ico('folder', 30))),
      h('div', { class: 'item-title' }, (f.fav ? '★ ' : '') + f.title));
    card.addEventListener('click', () => this.go(f.id));
    card.addEventListener('contextmenu', (e) => { e.preventDefault(); this.folderMenu(f, e.clientX, e.clientY); });
    this.longPress(card, (x, y) => this.folderMenu(f, x, y));
    card.addEventListener('dragstart', (e) => e.dataTransfer.setData('text/x-kf', JSON.stringify({ kind: 'folder', id: f.id })));
    this.dropTarget(card, f.id);
    card.append(h('button', { class: 'dots', title: 'Действия', onclick: (e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); this.folderMenu(f, r.left, r.bottom); } }, ico('more', 18)));
    return card;
  }
  bookCard(n) {
    const card = h('div', { class: 'item book', draggable: 'true', dataset: { id: n.id } },
      h('div', { class: 'book-cover' }, renderCover(n), n.fav ? h('span', { class: 'favmark' }, '★') : null, n.kind !== 'pages' ? h('span', { class: 'kindmark' }, n.kind === 'board' ? 'доска' : 'холст') : null),
      h('div', { class: 'item-title' }, n.title),
      n.tags && n.tags.length ? h('div', { class: 'item-tags' }, n.tags.slice(0, 3).map((t) => h('span', {}, '#' + t))) : null);
    card.addEventListener('click', () => this.app.openNotebook(n.id));
    card.addEventListener('contextmenu', (e) => { e.preventDefault(); this.bookMenu(n, e.clientX, e.clientY); });
    this.longPress(card, (x, y) => this.bookMenu(n, x, y));
    card.addEventListener('dragstart', (e) => e.dataTransfer.setData('text/x-kf', JSON.stringify({ kind: 'notebook', id: n.id })));
    card.append(h('button', { class: 'dots', title: 'Действия', onclick: (e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); this.bookMenu(n, r.left, r.bottom); } }, ico('more', 18)));
    return card;
  }
  longPress(el, fn) {
    let t = 0, sx = 0, sy = 0;
    el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') return; sx = e.clientX; sy = e.clientY; t = setTimeout(() => { t = 0; el.__lp = true; fn(sx, sy); }, 550); });
    const c = () => { clearTimeout(t); };
    el.addEventListener('pointerup', c); el.addEventListener('pointermove', (e) => { if (Math.hypot(e.clientX - sx, e.clientY - sy) > 8) c(); }); el.addEventListener('pointercancel', c);
    el.addEventListener('click', (e) => { if (el.__lp) { el.__lp = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  }
  dropTarget(el, folderId) {
    el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('drop'); });
    el.addEventListener('dragleave', () => el.classList.remove('drop'));
    el.addEventListener('drop', async (e) => {
      e.preventDefault(); el.classList.remove('drop');
      try { const d = JSON.parse(e.dataTransfer.getData('text/x-kf')); if (d.kind === 'notebook') await M.moveNotebook(d.id, folderId); else await M.moveFolder(d.id, folderId); toast('Перенесено'); } catch (_) { /* ignore */ }
    });
  }

  async newFolder() { const t = await promptDialog('Название папки', '', { ok: 'Создать', placeholder: 'Например: Университет' }); if (t) await M.createFolder(this.folderId, t); }
  async newNotebook() { const nb = await newNotebookDialog(this.folderId); if (nb) this.app.openNotebook(nb.id); }

  folderMenu(f, x, y) {
    popupMenu(x, y, [
      { label: 'Открыть', onClick: () => this.go(f.id) },
      { label: 'Переименовать', onClick: async () => { const t = await promptDialog('Название папки', f.title); if (t) { f.title = t; await M.saveFolder(f); } } },
      { label: f.fav ? 'Убрать из избранного' : 'В избранное', onClick: async () => { f.fav = !f.fav; await M.saveFolder(f); } },
      { label: 'Переместить…', onClick: () => this.moveDialog('folder', f) },
      { sep: true }, { label: 'В корзину', danger: true, onClick: async () => { await M.trashItem('folder', f.id); toast('Папка в корзине'); } },
    ]);
  }
  bookMenu(n, x, y) {
    popupMenu(x, y, [
      { label: 'Открыть', onClick: () => this.app.openNotebook(n.id) },
      { label: 'Обложка и свойства…', onClick: () => notebookSettingsDialog(n, () => this.render()) },
      { label: n.fav ? 'Убрать из избранного' : 'В избранное', onClick: async () => { n.fav = !n.fav; await M.saveNotebook(n); } },
      { label: 'Теги…', onClick: async () => { const t = await promptDialog('Теги через запятую', (n.tags || []).join(', ')); if (t !== null) await M.setNotebookTags(n, t.split(',')); } },
      { label: 'Переместить…', onClick: () => this.moveDialog('notebook', n) },
      { label: 'Дублировать', onClick: async () => { await M.duplicateNotebook(n.id); toast('Копия создана'); } },
      { label: 'Печать…', onClick: () => this.app.printNotebook(n) },
      { label: 'Экспорт в PDF…', onClick: () => this.app.exportPDF(n) },
      { sep: true }, { label: 'В корзину', danger: true, onClick: async () => { await M.trashItem('notebook', n.id); toast('Конспект в корзине'); } },
    ]);
  }
  async moveDialog(kind, obj) {
    const folders = (await M.allFolders()).filter((f) => !f.trashed && f.id !== obj.id);
    const byParent = new Map(); folders.forEach((f) => { const k = f.parentId || ''; (byParent.get(k) || byParent.set(k, []).get(k)).push(f); });
    const list = h('div', { class: 'movelist' });
    const add = (parent, depth) => (byParent.get(parent) || []).forEach((f) => { list.append(h('button', { class: 'pm-item', style: { paddingLeft: 12 + depth * 18 + 'px' }, onclick: async () => { d.close(); if (kind === 'notebook') await M.moveNotebook(obj.id, f.id); else await M.moveFolder(obj.id, f.id); toast('Перенесено'); } }, '📁 ' + f.title)); add(f.id, depth + 1); });
    list.append(h('button', { class: 'pm-item', onclick: async () => { d.close(); if (kind === 'notebook') await M.moveNotebook(obj.id, null); else await M.moveFolder(obj.id, null); toast('Перенесено'); } }, '🏠 На главную полку'));
    add('', 0);
    const d = openDialog({ title: 'Переместить в…', content: list });
  }
}
