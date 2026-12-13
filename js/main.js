// Точка входа: приложение «Конспекты»
import * as PL from './planner.js';
import { PlannerHost } from './planner-ui.js';
import { WebWindow } from './webwin.js';
import './sched-ui.js';
import { h, toast, openDialog, pickFile, uid, PAGE_SIZES, loadImage, confirmDialog } from './util.js';
import * as M from './model.js';
import { applyTheme } from './themes.js';
import { injectFontLinks, customFonts, preloadAllFonts } from './fonts.js';
import { Shelf } from './shelf.js';
import { Editor } from './editor.js';
import './editor-input.js'; import './editor-select.js'; import './editor-text.js'; import './editor-ui.js'; import './editor-extra.js'; import './flow.js';
import { notebookSettingsDialog, settingsDialog, searchDialog, pickNotebookPage } from './dialogs.js';
import { printDialog } from './print.js';
import { backupDialog, importBackup } from './backup.js';
import { openFontMaker } from './fontmaker.js';
import { renderBackground } from './bgfx.js';
import { newObj } from './objects.js';
import * as R from './richtext.js';
import { assets } from './db.js';
import { db } from './db.js';

class App {
  constructor() {
    this.root = document.getElementById('app'); this.clipboard = null; this.editor = null;
    this.shelf = new Shelf(this);
  }
  toast(m) { if (this.toastQuiet) { this.toastQuiet = false; return; } toast(m); }

  async start() {
    await M.loadSettings();
    applyTheme(M.settings.theme, M.settings.variant);
    renderBackground();
    injectFontLinks();
    db.persist();
    M.autoPurgeOld && M.autoPurgeOld(30).catch(() => {});
    customFonts.loadAll();
    setTimeout(() => { try { preloadAllFonts(); } catch (_) { /* ignore */ } }, 4000);
    await PL.load();
    this.planner = new PlannerHost(this);
    this.root.replaceChildren(this.shelf.root);
    await this.shelf.open();
    this.web = new WebWindow();
    window.addEventListener('popstate', (e) => { if (this.editor && !(e.state && e.state.nb)) this.closeNotebook(true); });
    window.addEventListener('beforeunload', () => { M.flushAll(); this.editor && this.editor.flushView(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { M.flushAll(); this.editor && this.editor.flushView(); } });
    this.setupInstall();
    M.on('settings', () => {});
    if (M.settings.lastOpen && new URLSearchParams(location.search).has('resume')) this.openNotebook(M.settings.lastOpen);
  }

  setupInstall() {
    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); this.installEvt = e; });
  }

  async openNotebook(id, pageIndex = null) {
    const nb = await M.getNotebook(id); if (!nb) { toast('Конспект не найден'); return; }
    if (this.editor) await this.closeNotebook(true);
    if (pageIndex !== null) nb.lastPage = pageIndex;
    this.editor = new Editor(this, nb);
    this.root.replaceChildren(this.editor.root);
    history.pushState({ nb: id }, '');
    M.settings.lastOpen = id; M.saveSettings();
    try { await this.editor.init(); } catch (e) { console.error(e); toast('Не удалось открыть: ' + e.message); }
    if (this.editor && this.planner) this.planner.forEditor(this.editor);
  }
  async closeNotebook(fromPop = false) {
    const ed = this.editor; if (!ed) return;
    this.editor = null;
    this.planner && this.planner.leaveEditor();
    await ed.destroy();
    this.root.replaceChildren(this.shelf.root);
    M.invalidateIndex && M.invalidateIndex();
    if (!fromPop && history.state && history.state.nb) history.back();
    await this.shelf.render();
  }
  async reopen(editor) { const id = editor.nb.id, cur = editor.cur; await this.closeNotebook(true); await this.openNotebook(id, cur); }

  notebookSettings(nb, editor) { notebookSettingsDialog(nb, () => this.reopen(editor)); }
  async setView(editor, v) { editor.nb.view = v; await M.saveNotebook(editor.nb); this.reopen(editor); }
  openSettings() { settingsDialog(() => { applyTheme(M.settings.theme, M.settings.variant); }); }
  openSearch(editor) { searchDialog(this, { inNotebook: null }); }
  backupDialog() { backupDialog(this); }
  printNotebook(nb, editor) { printDialog(this, nb, editor, 'print'); }
  exportPDF(nb, editor) { printDialog(this, nb, editor, 'pdf'); }
  openFontMaker() { openFontMaker(() => { this.editor && this.editor.refreshUI(); }); }
  indexChanged() { M.invalidateIndex && M.invalidateIndex(); }

  // ----- ссылки -----
  async openLink(l, editor) {
    if (l && l.tagName) { // элемент <a>
      if (l.dataset.nb) l = { nb: l.dataset.nb, pg: l.dataset.pg }; else { window.open(l.getAttribute('href'), '_blank', 'noopener'); return; }
    }
    const nb = await M.getNotebook(l.nb); if (!nb || nb.trashed) { toast('Конспект не найден (возможно, удалён)'); return; }
    const idx = l.pg ? Math.max(0, nb.pageOrder.indexOf(l.pg)) : 0;
    if (this.editor && this.editor.nb.id === nb.id) { this.editor.goTo(idx, { fit: true }); return; }
    if (this.editor) this.editor.backStack.push({ nb: this.editor.nb.id, page: this.editor.cur });
    const back = this.editor ? this.editor.backStack.slice() : [];
    await this.openNotebook(nb.id, idx);
    if (this.editor) { this.editor.backStack = back; this.showBackChip(); }
  }
  showBackChip() {
    const ed = this.editor; if (!ed || !ed.backStack.length) return;
    const chip = h('button', { class: 'backchip', onclick: async () => { const b = ed.backStack.pop(); chip.remove(); await this.openNotebook(b.nb, b.page); if (this.editor) { this.editor.backStack = ed.backStack; this.showBackChip(); } } }, '← Вернуться');
    ed.overlay.append(chip);
  }
  async insertLink(editor) {
    const ed = editor.editing; if (!ed) { toast('Выделите часть текста внутри блока'); return; }
    const range = R.getRange(ed.inn) || editor.lastRange; if (!range || range.collapsed) { toast('Сначала выделите слово или фразу'); return; }
    const saved = range.cloneRange();
    const url = h('input', { class: 'inp', placeholder: 'https://…' });
    const d = openDialog({ title: 'Ссылка', content: h('div', { class: 'col' },
      h('button', { class: 'btn primary', onclick: async () => { d.close(); const t = await pickNotebookPage(); if (t) { ed.inn.focus(); R.setRange(saved); R.makeLink(ed.inn, saved, { nb: t.nb, pg: t.pg }); ed.dirty = true; } } }, 'На другой конспект или страницу'),
      h('div', { class: 'row' }, url, h('button', { class: 'btn', onclick: () => { if (!/^https?:\/\//.test(url.value)) { toast('Адрес должен начинаться с http:// или https://'); return; } d.close(); ed.inn.focus(); R.setRange(saved); R.makeLink(ed.inn, saved, { url: url.value }); ed.dirty = true; } }, 'На сайт')),
      h('button', { class: 'btn small', onclick: () => { d.close(); ed.inn.focus(); R.setRange(saved); R.removeLink(ed.inn, saved); ed.dirty = true; } }, 'Убрать ссылку')) });
  }
  async linkObject(editor, obj) {
    const t = await pickNotebookPage('Ссылка для объекта (работает в режиме чтения)'); if (!t) return;
    editor.tx(editor.selPage, [obj.id], () => { obj.link = { nb: t.nb, pg: t.pg }; }); toast('Ссылка добавлена. Нажмите на объект в режиме чтения.');
  }

  // ----- импорт -----
  async importDialog(editor = null) {
    const box = h('div', { class: 'col' },
      h('button', { class: 'btn', onclick: () => { d.close(); this.importPDF(); } }, '📄 PDF — писать поверх страниц'),
      h('button', { class: 'btn', onclick: () => { d.close(); this.importImages(); } }, '🖼 Картинки или фото — в новый конспект'),
      h('button', { class: 'btn', onclick: async () => { d.close(); const [f] = await pickFile('.kfb'); if (f) { try { await importBackup(f, { replace: false }); toast('Конспекты добавлены'); } catch (e) { toast(e.message); } } } }, '📦 Резервная копия (.kfb)'),
      h('p', { class: 'hint' }, 'Из OneNote: экспортируйте страницы в PDF или сохраните как картинки и импортируйте сюда.'));
    const d = openDialog({ title: 'Импорт', content: box });
  }
  async loadPdfJs() {
    if (window.pdfjsLib) return window.pdfjsLib;
    await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js'; s.onload = res; s.onerror = () => rej(new Error('Не удалось загрузить модуль чтения PDF (нужен интернет при первом использовании)')); document.head.append(s); });
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    return window.pdfjsLib;
  }
  async importPDF() {
    const [f] = await pickFile('application/pdf'); if (!f) return;
    const stop = toast('Читаю PDF…', 60000);
    try {
      const lib = await this.loadPdfJs(); const pdf = await lib.getDocument({ data: await f.arrayBuffer() }).promise;
      const imgs = [];
      for (let i = 1; i <= pdf.numPages; i++) {
        const pg = await pdf.getPage(i); const vp1 = pg.getViewport({ scale: 1 }); const k = Math.min(2.2, 2000 / Math.max(vp1.width, vp1.height));
        const vp = pg.getViewport({ scale: k }); const cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height;
        const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
        await pg.render({ canvasContext: cx, viewport: vp }).promise;
        const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.88));
        imgs.push({ id: await assets.put(blob), w: vp1.width, h: vp1.height });
        toast(`Страница ${i} из ${pdf.numPages}`, 800);
      }
      await this.notebookFromImages(f.name.replace(/\.pdf$/i, ''), imgs);
    } catch (e) { toast('Ошибка: ' + e.message, 4000); }
  }
  async importImages() {
    const fs = await pickFile('image/*', true); if (!fs.length) return;
    const { downscaleImage } = await import('./util.js'); const imgs = [];
    for (const f of fs) { const b = await downscaleImage(f, 2400); const id = await assets.put(b.blob); const im = await loadImage(await assets.url(id)); imgs.push({ id, w: im.width, h: im.height }); }
    await this.notebookFromImages('Импорт картинок', imgs);
  }
  async notebookFromImages(title, imgs) {
    const land = imgs[0].w > imgs[0].h;
    const nb = await M.createNotebook({ title, kind: 'pages', format: 'A4', orient: land ? 'landscape' : 'portrait', folderId: this.shelf.folderId, bg: { ...(await import('./paper.js')).defaultBg(), type: 'blank', color: '#ffffff' } });
    const [PWd, PHd] = land ? [1123, 794] : [794, 1123];
    nb.pageOrder = [];
    for (const im of imgs) {
      const p = M.newPage(nb.id); const k = Math.min(PWd / im.w, PHd / im.h);
      p.objects.push(newObj('image', { asset: im.id, w: im.w * k, h: im.h * k, x: (PWd - im.w * k) / 2, y: (PHd - im.h * k) / 2, lock: true }));
      await db.put('pages', p); nb.pageOrder.push(p.id);
    }
    await M.saveNotebook(nb);
    const old = await db.all('pages'); // удалить стартовую пустую страницу
    for (const pg of old) if (pg.notebookId === nb.id && !nb.pageOrder.includes(pg.id)) await db.del('pages', pg.id);
    toast('Готово — можно писать поверх'); this.openNotebook(nb.id);
  }
  async importPDFInto(editor) { await this.importPDF(); }
}

const app = new App();
window.app = app;
app.start();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
