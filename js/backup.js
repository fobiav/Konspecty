// Резервные копии: один файл .kfb (манифест JSON + двоичные вложения)
import { db } from './db.js';
import * as M from './model.js';
import { h, openDialog, confirmDialog, download, pickFile, toast } from './util.js';

const MAGIC = 'KFBACKUP1';
const STORES = ['folders', 'notebooks', 'pages', 'assets', 'fonts', 'palettes', 'planner'];

function strip(v, blobs) {
  if (v instanceof Blob) { blobs.push(v); return { $blob: blobs.length - 1, type: v.type }; }
  if (Array.isArray(v)) return v.map((x) => strip(x, blobs));
  if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[k] = strip(v[k], blobs); return o; }
  return v;
}
function restore(v, blobs) {
  if (Array.isArray(v)) return v.map((x) => restore(x, blobs));
  if (v && typeof v === 'object') { if ('$blob' in v) return blobs[v.$blob]; const o = {}; for (const k of Object.keys(v)) o[k] = restore(v[k], blobs); return o; }
  return v;
}

export async function makeBackup({ onlyNotebooks = null } = {}) {
  await M.flushAll();
  try { const PL = await import('./planner.js'); await PL.flush(); } catch (e) { /* нет данных */ }
  const blobs = []; const data = {};
  for (const s of STORES) {
    let rows = await db.all(s);
    if (onlyNotebooks) {
      const set = new Set(onlyNotebooks);
      if (s === 'notebooks') rows = rows.filter((r) => set.has(r.id));
      if (s === 'pages') rows = rows.filter((r) => set.has(r.notebookId));
      if (s === 'folders') rows = [];
      if (s === 'palettes' || s === 'planner') rows = [];
    }
    data[s] = strip(rows, blobs);
  }
  if (onlyNotebooks) {
    // оставить только используемые картинки
    const used = new Set();
    data.pages.forEach((p) => M.collectAssets(p, used)); data.notebooks.forEach((n) => { if (n.cover && n.cover.image) used.add(n.cover.image); });
    data.assets = data.assets.filter((a) => used.has(a.id));
  }
  const manifest = { app: 'konspekt', v: 1, created: Date.now(), settings: M.settings, data, sizes: blobs.map((b) => b.size) };
  const mb = new TextEncoder().encode(JSON.stringify(manifest));
  const head = new Uint8Array(MAGIC.length + 4); head.set(new TextEncoder().encode(MAGIC)); new DataView(head.buffer).setUint32(MAGIC.length, mb.length);
  return new Blob([head, mb, ...blobs], { type: 'application/octet-stream' });
}

export async function readBackup(file) {
  const buf = await file.arrayBuffer(); const u8 = new Uint8Array(buf);
  const magic = new TextDecoder().decode(u8.slice(0, MAGIC.length));
  if (magic !== MAGIC) throw new Error('Это не файл резервной копии');
  const len = new DataView(buf).getUint32(MAGIC.length);
  const start = MAGIC.length + 4;
  const manifest = JSON.parse(new TextDecoder().decode(u8.slice(start, start + len)));
  const blobs = []; let off = start + len;
  manifest.sizes.forEach((sz, i) => { blobs.push(file.slice(off, off + sz)); off += sz; });
  return { manifest, blobs };
}

export async function importBackup(file, { replace = false } = {}) {
  const { manifest, blobs } = await readBackup(file);
  // типы блобов
  const typed = blobs.map((b) => b);
  const fix = (v) => { // восстановить MIME
    if (Array.isArray(v)) return v.map(fix);
    if (v && typeof v === 'object') { if ('$blob' in v) return new Blob([typed[v.$blob]], { type: v.type || '' }); const o = {}; for (const k of Object.keys(v)) o[k] = fix(v[k]); return o; }
    return v;
  };
  if (replace) for (const s of [...STORES, 'meta']) if (s !== 'meta') await db.clear(s);
  const existing = new Set((await db.all('notebooks')).map((n) => n.id));
  for (const s of STORES) {
    let rows = fix(manifest.data[s] || []);
    if (!replace && s === 'notebooks') rows = rows.map((n) => (existing.has(n.id) ? { ...n, id: n.id + '_i', title: n.title + ' (из копии)', _dup: true } : n));
    if (!replace && s === 'pages') { rows = rows.map((p) => (existing.has(p.notebookId) ? { ...p, id: p.id + '_i', notebookId: p.notebookId + '_i' } : p)); }
    await db.putMany(s, rows);
  }
  // исправить pageOrder у переименованных
  if (!replace) {
    for (const n of await db.all('notebooks')) if (n._dup) { n.pageOrder = n.pageOrder.map((p) => p + '_i'); const bm = {}; Object.entries(n.bookmarks || {}).forEach(([k, v]) => { bm[k + '_i'] = v; }); n.bookmarks = bm; delete n._dup; await db.put('notebooks', n); }
  } else if (manifest.settings) { Object.assign(M.settings, manifest.settings); M.saveSettings(); }
  M.dropPageCache && M.dropPageCache(); M.invalidateIndex && M.invalidateIndex(); M.emit('data');
  try { const PL = await import('./planner.js'); await PL.reloadAll(); } catch (e) { console.warn(e); }
}

export function backupDialog(app) {
  const last = M.settings.lastBackup ? new Date(M.settings.lastBackup).toLocaleString('ru-RU') : 'ещё не делалась';
  const box = h('div', { class: 'backup' },
    h('p', {}, 'Все конспекты хранятся только на этом устройстве. Сохраняйте копию в файл — так можно перенести всё на другое устройство или восстановить после очистки браузера.'),
    h('p', { class: 'hint' }, 'Последняя копия: ' + last));
  const d = openDialog({ title: 'Резервные копии', wide: true, content: box });
  box.append(h('div', { class: 'col' },
    h('button', { class: 'btn primary', onclick: async () => { const b = await makeBackup(); download(b, 'konspekty-' + new Date().toISOString().slice(0, 10) + '.kfb'); M.settings.lastBackup = Date.now(); M.saveSettings(); toast('Копия сохранена'); } }, '⬇ Сохранить копию всего в файл'),
    h('button', { class: 'btn', onclick: async () => {
      const nbs = (await M.allNotebooks()).filter((n) => !n.trashed); const sel = new Set();
      const list = h('div', { class: 'prlist' }, nbs.map((n) => { const c = h('input', { type: 'checkbox' }); c.onchange = () => (c.checked ? sel.add(n.id) : sel.delete(n.id)); return h('label', { class: 'chk' }, c, n.title); }));
      openDialog({ title: 'Передать конспекты файлом', content: list, buttons: [{ label: 'Отмена' }, { label: 'Сохранить файл', primary: true, onClick: async () => { if (!sel.size) { toast('Выберите конспекты'); return false; } download(await makeBackup({ onlyNotebooks: [...sel] }), 'konspekty-peredacha.kfb'); } }] });
    } }, '📤 Передать выбранные конспекты файлом'),
    h('button', { class: 'btn', onclick: async () => {
      const [f] = await pickFile('.kfb,application/octet-stream'); if (!f) return;
      try { const merge = !(await confirmDialog('Как восстановить?\n\nОК = заменить всё содержимое копией. Отмена = добавить конспекты из копии к существующим.', { ok: 'Заменить всё', cancel: 'Добавить', title: 'Восстановление' }));
        await importBackup(f, { replace: !merge }); toast('Готово'); d.close(); } catch (e) { toast('Не удалось: ' + e.message); }
    } }, '⬆ Загрузить копию из файла')));
}
