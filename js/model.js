// Модель данных: папки, тетради, страницы, корзина, теги, настройки, поиск
import { db, assets } from './db.js';
import { uid, clone, debounce } from './util.js';
import { defaultBg } from './paper.js';
import { defaultCover } from './covers.js';

export const bus = new EventTarget();
export const emit = (name, detail) => bus.dispatchEvent(new CustomEvent(name, { detail }));
export const on = (name, fn) => bus.addEventListener(name, (e) => fn(e.detail));

// ---------- Настройки ----------
export const settings = {
  theme: 'lilac', variant: 'classic',
  fingerDraw: true, palmReject: true, straighten: true, smooth: true, smoothLevel: 0.5,
  autoSpread: true, toolbarPos: null, toolbarCollapsed: false, toolbarVertical: false,
  recentColors: [], markers: [], activeTool: 'pen',
  tools: {}, lastBackup: 0, shelfView: 'shelf', lastOpen: null,
  userStickers: [],
  bgMode: 'theme', bgImage: null, bgBlur: 0, bgOpacity: 100, wcPaper: true,
  snapText: true, rotateGesture: true,
};
export async function loadSettings() {
  const s = await db.getMeta('settings', null);
  if (s) Object.assign(settings, s);
  return settings;
}
export const saveSettings = debounce(() => { db.setMeta('settings', JSON.parse(JSON.stringify(settings))); }, 400);
export function setSetting(k, v) { settings[k] = v; saveSettings(); emit('settings', k); }

// ---------- Создание ----------
const now = () => Date.now();

export async function createFolder(parentId, title = 'Новая папка') {
  const f = { id: uid(), parentId: parentId || null, title, color: null, fav: false, trashed: false, createdAt: now(), updatedAt: now() };
  await db.put('folders', f); emit('data');
  return f;
}

export function newPage(notebookId) {
  return { id: uid(), notebookId, objects: [], caption: '', trashed: false, updatedAt: now() };
}

export async function createNotebook(o = {}) {
  const kind = o.kind || 'pages';
  const nb = {
    id: uid(), folderId: o.folderId || null, title: o.title || 'Новый конспект', kind,
    format: o.format || 'A4', orient: o.orient || 'portrait',
    bg: o.bg || defaultBg(), cover: o.cover || defaultCover(),
    view: o.view || 'book', tags: o.tags || [], fav: false, trashed: false,
    pageOrder: [], bookmarks: {}, lastPage: 0, createdAt: now(), updatedAt: now(),
  };
  const p = newPage(nb.id);
  if (kind === 'board') {
    const [w, h] = [794, 1123];
    p.objects.push({ id: uid(), type: 'sheet', x: 0, y: 0, w: nb.orient === 'landscape' ? h : w, h: nb.orient === 'landscape' ? w : h, rot: 0, format: nb.format, n: 1 });
    // размеры листа берутся из формата
  }
  nb.pageOrder.push(p.id);
  await db.put('pages', p);
  await db.put('notebooks', nb);
  emit('data');
  return nb;
}

// ---------- Чтение ----------
export async function allFolders() { return db.all('folders'); }
export async function allNotebooks() { return db.all('notebooks'); }

export async function listChildren(folderId, { includeTrashed = false } = {}) {
  const [fs, ns] = await Promise.all([db.all('folders'), db.all('notebooks')]);
  const f = fs.filter((x) => (x.parentId || null) === (folderId || null) && (includeTrashed || !x.trashed));
  const n = ns.filter((x) => (x.folderId || null) === (folderId || null) && (includeTrashed || !x.trashed));
  const byOrder = (a, b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt);
  return { folders: f.sort(byOrder), notebooks: n.sort(byOrder) };
}

export async function folderPath(folderId) {
  const fs = await db.all('folders');
  const map = new Map(fs.map((f) => [f.id, f]));
  const path = [];
  let cur = folderId ? map.get(folderId) : null;
  while (cur) { path.unshift(cur); cur = cur.parentId ? map.get(cur.parentId) : null; }
  return path;
}

export const getNotebook = (id) => db.get('notebooks', id);
export const getFolder = (id) => db.get('folders', id);

const pageCache = new Map();
export async function getPage(id) {
  if (pageCache.has(id)) return pageCache.get(id);
  const p = await db.get('pages', id);
  if (p) pageCache.set(id, p);
  return p;
}
export function dropPageCache(id) { id ? pageCache.delete(id) : pageCache.clear(); }

// ---------- Сохранение ----------
const pending = new Map();
const flushSoon = debounce(() => flushAll(), 500);
export function savePage(page) {
  page.updatedAt = now();
  pageCache.set(page.id, page);
  pending.set(page.id, page);
  flushSoon();
  indexPage(page);
}
export async function flushAll() {
  flushSoon.cancel();
  const arr = [...pending.values()];
  pending.clear();
  if (arr.length) await db.putMany('pages', clone(arr));
  const nbs = new Set(arr.map((p) => p.notebookId));
  for (const id of nbs) { const nb = await db.get('notebooks', id); if (nb) { nb.updatedAt = now(); await db.put('notebooks', nb); } }
}
export async function saveNotebook(nb) { nb.updatedAt = now(); await db.put('notebooks', clone(nb)); emit('data'); }
export async function saveFolder(f) { f.updatedAt = now(); await db.put('folders', clone(f)); emit('data'); }

// ---------- Страницы ----------
export function reid(objs) {
  const m = new Map(); objs.forEach((o) => { const n = uid(); m.set(o.id, n); o.id = n; });
  objs.forEach((o) => { if (o.type === 'connector') ['a', 'b'].forEach((k) => { if (o[k] && o[k].id) o[k].id = m.get(o[k].id) || undefined; }); });
}
export async function addPage(nb, index = null) {
  const p = newPage(nb.id);
  await db.put('pages', p); pageCache.set(p.id, p);
  const at = index === null ? nb.pageOrder.length : index;
  nb.pageOrder.splice(at, 0, p.id);
  await saveNotebook(nb);
  return p;
}
export async function duplicatePage(nb, pageId) {
  const src = await getPage(pageId);
  const p = clone(src); p.id = uid(); p.trashed = false;
  reid(p.objects);
  await db.put('pages', p); pageCache.set(p.id, p);
  const i = nb.pageOrder.indexOf(pageId);
  nb.pageOrder.splice(i + 1, 0, p.id);
  await saveNotebook(nb);
  return p;
}
export async function trashPage(nb, pageId) {
  const p = await getPage(pageId);
  if (nb.pageOrder.length <= 1 && nb.kind !== 'board') {
    // последнюю страницу не удаляем, а очищаем
    p.objects = []; savePage(p); return null;
  }
  p.trashed = true; p.deletedAt = now(); savePage(p);
  nb.pageOrder = nb.pageOrder.filter((i) => i !== pageId);
  delete nb.bookmarks[pageId];
  await flushAll(); await saveNotebook(nb);
  return p;
}
export async function movePage(nb, from, to) {
  const [id] = nb.pageOrder.splice(from, 1);
  nb.pageOrder.splice(to, 0, id);
  await saveNotebook(nb);
}

// ---------- Корзина ----------
export async function trashItem(kind, id) {
  const store = kind === 'folder' ? 'folders' : 'notebooks';
  const o = await db.get(store, id);
  if (!o) return;
  o.trashed = true; o.deletedAt = now();
  await db.put(store, o); emit('data');
}
export async function restoreItem(kind, id) {
  if (kind === 'page') {
    const p = await db.get('pages', id); const nb = await getNotebook(p.notebookId);
    if (!nb) return;
    p.trashed = false; delete p.deletedAt; await db.put('pages', p); pageCache.delete(id);
    nb.pageOrder.push(id); await saveNotebook(nb); return;
  }
  const store = kind === 'folder' ? 'folders' : 'notebooks';
  const o = await db.get(store, id); if (!o) return;
  o.trashed = false; delete o.deletedAt;
  // если родитель в корзине или удалён — на главную
  const parentId = kind === 'folder' ? o.parentId : o.folderId;
  if (parentId) { const par = await getFolder(parentId); if (!par || par.trashed) { if (kind === 'folder') o.parentId = null; else o.folderId = null; } }
  await db.put(store, o); emit('data');
}
async function purgeNotebook(id) {
  const nb = await getNotebook(id); if (!nb) return;
  const pages = await db.byIndex('pages', 'notebookId', id);
  const used = new Set();
  for (const p of pages) { collectAssets(p, used); }
  await db.delMany('pages', pages.map((p) => p.id));
  if (nb.cover && nb.cover.image) used.add(nb.cover.image);
  await db.del('notebooks', id);
  pages.forEach((p) => pageCache.delete(p.id));
  await gcAssets(used);
}
export async function purgeItem(kind, id) {
  if (kind === 'page') {
    const p = await db.get('pages', id); if (!p) return;
    const used = new Set(); collectAssets(p, used);
    await db.del('pages', id); pageCache.delete(id); await gcAssets(used);
  } else if (kind === 'notebook') await purgeNotebook(id);
  else {
    const { folders, notebooks } = await listChildren(id, { includeTrashed: true });
    for (const n of notebooks) await purgeNotebook(n.id);
    for (const f of folders) await purgeItem('folder', f.id);
    await db.del('folders', id);
  }
  emit('data');
}
export async function trashList() {
  const [fs, ns, ps] = await Promise.all([db.all('folders'), db.all('notebooks'), db.all('pages')]);
  const nbMap = new Map(ns.map((n) => [n.id, n]));
  return {
    folders: fs.filter((f) => f.trashed), notebooks: ns.filter((n) => n.trashed),
    pages: ps.filter((p) => p.trashed && nbMap.has(p.notebookId) && !nbMap.get(p.notebookId).trashed).map((p) => ({ ...p, nbTitle: nbMap.get(p.notebookId).title })),
  };
}
export async function emptyTrash() {
  const t = await trashList();
  for (const p of t.pages) await purgeItem('page', p.id);
  for (const n of t.notebooks) await purgeItem('notebook', n.id);
  for (const f of t.folders) await purgeItem('folder', f.id);
}
export async function autoPurgeOld(days = 30) {
  const lim = now() - days * 864e5; const t = await trashList();
  for (const p of t.pages) if ((p.deletedAt || 0) < lim) await purgeItem('page', p.id);
  for (const n of t.notebooks) if ((n.deletedAt || 0) < lim) await purgeItem('notebook', n.id);
  for (const f of t.folders) if ((f.deletedAt || 0) < lim) await purgeItem('folder', f.id);
}

// ---------- Файлы-вложения ----------
export function collectAssets(page, set = new Set()) {
  for (const o of page.objects || []) {
    if (o.asset) set.add(o.asset);
    if (o.type === 'table') (o.cells || []).forEach((row) => row.forEach((c) => c && c.asset && set.add(c.asset)));
    if (o.bgAsset) set.add(o.bgAsset);
  }
  return set;
}
export async function gcAssets(candidates) {
  if (!candidates.size) return;
  const stillUsed = new Set();
  const [pages, nbs] = await Promise.all([db.all('pages'), db.all('notebooks')]);
  pages.forEach((p) => collectAssets(p, stillUsed));
  nbs.forEach((n) => { if (n.cover && n.cover.image) stillUsed.add(n.cover.image); });
  (settings.userStickers || []).forEach((s) => stillUsed.add(s.asset));
  (settings.markers || []).forEach((m) => m.asset && stillUsed.add(m.asset));
  for (const id of candidates) if (!stillUsed.has(id)) await assets.remove(id);
}

// ---------- Перенос ----------
export async function moveNotebook(id, folderId) {
  const nb = await getNotebook(id); nb.folderId = folderId || null; await saveNotebook(nb);
}
export async function moveFolder(id, parentId) {
  if (id === parentId) return;
  // защита от вложения в себя
  let cur = parentId ? await getFolder(parentId) : null;
  while (cur) { if (cur.id === id) return; cur = cur.parentId ? await getFolder(cur.parentId) : null; }
  const f = await getFolder(id); f.parentId = parentId || null; await saveFolder(f);
}
export async function duplicateNotebook(id) {
  const nb = await getNotebook(id);
  const copy = clone(nb); copy.id = uid(); copy.title = nb.title + ' (копия)'; copy.createdAt = now(); copy.trashed = false;
  const newOrder = []; const map = {};
  for (const pid of nb.pageOrder) {
    const p = clone(await getPage(pid)); const nid = uid(); map[pid] = nid; p.id = nid; p.notebookId = copy.id;
    reid(p.objects);
    await db.put('pages', p); newOrder.push(nid);
  }
  copy.pageOrder = newOrder;
  copy.bookmarks = Object.fromEntries(Object.entries(nb.bookmarks || {}).map(([k, v]) => [map[k], v]).filter(([k]) => k));
  await db.put('notebooks', copy); emit('data');
  return copy;
}

export async function allTags() {
  const ns = (await allNotebooks()).filter((n) => !n.trashed);
  const m = new Map();
  ns.forEach((n) => (n.tags || []).forEach((t) => m.set(t, (m.get(t) || 0) + 1)));
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([t, c]) => ({ tag: t, count: c }));
}

// ---------- Текст страницы для поиска и оглавления ----------
export function htmlToText(html) {
  const d = document.createElement('div'); d.innerHTML = html || '';
  d.querySelectorAll('br').forEach((b) => b.replaceWith('\n'));
  d.querySelectorAll('p,div,li,h1,h2,h3,h4').forEach((b) => b.append('\n'));
  return d.textContent.replace(/\n{2,}/g, '\n').trim();
}
export function pageText(page) {
  const out = [];
  for (const o of page.objects || []) {
    if (o.html) out.push(htmlToText(o.html));
    if (o.type === 'table') (o.cells || []).forEach((row) => row.forEach((c) => { if (c && c.html) out.push(htmlToText(c.html)); }));
    if (o.alt) out.push(o.alt);
  }
  if (page.caption) out.push(page.caption);
  return out.filter(Boolean).join('\n');
}
export function pageHeadings(page) {
  const out = [];
  for (const o of page.objects || []) {
    if (!o.html) continue;
    const d = document.createElement('div'); d.innerHTML = o.html;
    d.querySelectorAll('[data-h]').forEach((el) => {
      const lvl = +el.dataset.h; const t = el.textContent.trim();
      if (lvl && t) out.push({ level: lvl, text: t, y: o.y, objId: o.id });
    });
  }
  return out.sort((a, b) => a.y - b.y);
}

const index = new Map(); // pageId -> {nbId, text}
let indexReady = false;
function indexPage(p) { index.set(p.id, { nbId: p.notebookId, text: pageText(p), trashed: p.trashed }); }
export async function buildIndex() {
  if (indexReady) return;
  const pages = await db.all('pages');
  pages.forEach(indexPage); indexReady = true;
}
export function invalidateIndex() { indexReady = false; index.clear(); }

export async function search(q) {
  q = (q || '').trim().toLowerCase();
  if (!q) return [];
  await buildIndex();
  const nbs = (await allNotebooks()).filter((n) => !n.trashed);
  const folders = await allFolders();
  const fmap = new Map(folders.map((f) => [f.id, f]));
  const res = [];
  for (const nb of nbs) {
    const hay = [nb.title, (nb.tags || []).join(' '), (nb.cover && nb.cover.label) || ''].join(' ').toLowerCase();
    const titleHit = hay.includes(q);
    const hits = [];
    nb.pageOrder.forEach((pid, i) => {
      const ix = index.get(pid); if (!ix) return;
      const t = ix.text; const low = t.toLowerCase(); const k = low.indexOf(q);
      const pgBm = nb.bookmarks && nb.bookmarks[pid];
      if (k >= 0) hits.push({ pageId: pid, index: i, snippet: snippet(t, k, q.length) });
      else if (pgBm && ((pgBm.title || '').toLowerCase().includes(q))) hits.push({ pageId: pid, index: i, snippet: 'Закладка: ' + pgBm.title });
    });
    if (titleHit || hits.length) res.push({ nb, titleHit, hits, folder: nb.folderId ? fmap.get(nb.folderId) : null });
  }
  return res;
}
function snippet(t, k, n) {
  const a = Math.max(0, k - 28), b = Math.min(t.length, k + n + 40);
  return (a > 0 ? '…' : '') + t.slice(a, b).replace(/\s+/g, ' ') + (b < t.length ? '…' : '');
}

export async function setNotebookTags(nb, tags) { nb.tags = [...new Set(tags.map((t) => t.trim()).filter(Boolean))]; await saveNotebook(nb); }

// Палитры
export const palettes = {
  async list() { return (await db.all('palettes')).sort((a, b) => a.createdAt - b.createdAt); },
  async save(p) { p.createdAt = p.createdAt || now(); await db.put('palettes', p); return p; },
  async remove(id) { await db.del('palettes', id); },
};
