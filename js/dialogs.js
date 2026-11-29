// Диалоги: параметры тетради, настройки, корзина, поиск, ссылки
import { h, openDialog, confirmDialog, promptDialog, toast, pickFile, downscaleImage, clone, PAGE_SIZES, escapeHtml } from './util.js';
import { BG_TYPES, TEXTURES, PAPER_COLORS, defaultBg, paperStyle, normTexture } from './paper.js';
import { COVER_STYLES, BINDINGS, FLOWER_SIZES, renderCover, defaultCover, normCover } from './covers.js';
import { THEMES, applyTheme, themeById, svgDataURI } from './themes.js';
import { FONTS } from './fonts.js';
import { colorButton, seg, slider } from './ui.js';
import { assets } from './db.js';
import { renderBackground } from './bgfx.js';
import * as M from './model.js';

const row = (label, el) => h('div', { class: 'frow' }, h('span', { class: 'flab' }, label), el);

// Форма параметров тетради. nb — существующая или заготовка. isNew — показывать тип и формат.
export function notebookForm(nb, { isNew = false } = {}) {
  const st = clone({ title: nb.title, kind: nb.kind, format: nb.format, orient: nb.orient, view: nb.view, bg: nb.bg, cover: nb.cover, tags: nb.tags || [] });
  const root = h('div', { class: 'nbform' });
  const prevPaper = h('div', { class: 'prev-paper' }); const prevCover = h('div', { class: 'prev-cover' });
  const refresh = () => {
    Object.assign(prevPaper.style, { backgroundImage: '', backgroundSize: '', backgroundColor: '' }, paperStyle(st.bg, 0.7));
    prevPaper.style.clipPath = ''; prevPaper.classList.toggle('holes', !!st.bg.holes); prevPaper.classList.toggle('torn', !!st.bg.torn);
    prevCover.replaceChildren(renderCover({ cover: st.cover, title: st.title }));
  };
  const title = h('input', { class: 'inp', value: st.title, placeholder: 'Название' }); title.oninput = () => { st.title = title.value; refresh(); };
  root.append(row('Название', title));
  if (isNew) {
    root.append(row('Тип', seg([{ id: 'pages', name: 'Тетрадь (листы)' }, { id: 'infinite', name: 'Безграничный холст' }, { id: 'board', name: 'Доска' }], st.kind, (v) => { st.kind = v; typeRows.style.display = v === 'pages' ? '' : 'none'; })));
  }
  const typeRows = h('div', {});
  if (isNew || nb.kind === 'pages') {
    typeRows.append(row('Формат', seg([{ id: 'A4', name: 'A4' }, { id: 'A5', name: 'A5' }, { id: 'A6', name: 'A6' }], st.format, (v) => { st.format = v; })));
    typeRows.append(row('Ориентация', seg([{ id: 'portrait', name: 'Вертикально' }, { id: 'landscape', name: 'Горизонтально' }], st.orient, (v) => { st.orient = v; })));
    typeRows.append(row('Просмотр', seg([{ id: 'book', name: 'Тетрадь (листание)' }, { id: 'scroll', name: 'Прокрутка' }], st.view, (v) => { st.view = v; })));
    root.append(typeRows);
  }
  if (isNew && st.kind !== 'pages') typeRows.style.display = 'none';
  // ---- фон ----
  const bgBox = h('div', { class: 'fsec' }, h('div', { class: 'fsec-t' }, 'Фон страниц'));
  bgBox.append(row('Разметка', seg(BG_TYPES, st.bg.type, (v) => { st.bg.type = v; refresh(); })));
  const colors = h('div', { class: 'swrow' }, PAPER_COLORS.map((c) => h('button', { class: 'cell', style: { background: c }, onclick: () => { st.bg.color = c; if (c === '#2b2740') st.bg.line = '#5d5580'; refresh(); } })));
  bgBox.append(row('Цвет бумаги', h('div', {}, colors, colorButton(st.bg.color, (c) => { st.bg.color = c; refresh(); }))));
  bgBox.append(row('Цвет линий', colorButton(st.bg.line, (c) => { st.bg.line = c; refresh(); })));
  bgBox.append(slider({ label: 'Размер клетки / шаг', min: 12, max: 60, value: st.bg.size, onInput: (v) => { st.bg.size = v; refresh(); } }));
  const tex = h('select', { class: 'inp' }, TEXTURES.map((t) => h('option', { value: t.id, selected: normTexture(st.bg.texture) === t.id }, t.name))); tex.onchange = () => { st.bg.texture = tex.value; refresh(); };
  bgBox.append(row('Текстура', tex));
  const chk = (label, key) => { const c = h('input', { type: 'checkbox', checked: !!st.bg[key] }); c.onchange = () => { st.bg[key] = c.checked; refresh(); }; return h('label', { class: 'chk' }, c, label); };
  if (isNew || nb.kind === 'pages') bgBox.append(h('div', { class: 'row' }, chk('Рваный край', 'torn'), chk('Перфорация', 'holes')));
  root.append(bgBox);
  // ---- обложка ----
  const cv = normCover(st.cover);
  const cvBox = h('div', { class: 'fsec' }, h('div', { class: 'fsec-t' }, 'Обложка'));
  const flRow = row('Цветы', seg(FLOWER_SIZES, cv.flowers || 'small', (v) => { cv.flowers = v; refresh(); }));
  const styleSel = seg(COVER_STYLES.filter((s) => s.id !== 'image'), cv.style, (v) => { cv.style = v; flRow.style.display = v === 'floral' ? '' : 'none'; refresh(); });
  flRow.style.display = cv.style === 'floral' ? '' : 'none';
  cvBox.append(row('Стиль', styleSel), flRow);
  cvBox.append(row('Цвет', colorButton(cv.color, (c) => { cv.color = c; refresh(); })), row('Второй цвет', colorButton(cv.color2 || cv.color, (c) => { cv.color2 = c; refresh(); })));
  cvBox.append(row('Переплёт', seg(BINDINGS, cv.binding, (v) => { cv.binding = v; refresh(); })));
  const fsel = h('select', { class: 'inp' }, FONTS.filter((f) => ['hand', 'script'].includes(f.cat)).map((f) => h('option', { value: f.name, selected: cv.font === f.name }, f.name))); fsel.onchange = () => { cv.font = fsel.value; refresh(); };
  const lab = h('input', { class: 'inp', value: cv.label || '', placeholder: 'Подпись на обложке (если пусто — название)' }); lab.oninput = () => { cv.label = lab.value; refresh(); };
  cvBox.append(row('Шрифт', fsel), row('Подпись', lab));
  cvBox.append(h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: async () => { const [f] = await pickFile('image/*'); if (!f) return; const b = await downscaleImage(f, 900); cv.image = await assets.put(b.blob); cv.style = 'image'; refresh(); } }, 'Своя картинка'),
    h('button', { class: 'btn small', onclick: () => { st.cover = Object.assign(cv, defaultCover(Math.random())); flRow.style.display = cv.style === 'floral' ? '' : 'none'; refresh(); } }, '🎲 Случайная')));
  root.append(cvBox);
  // ---- теги ----
  const tags = h('input', { class: 'inp', value: st.tags.join(', '), placeholder: 'теги через запятую' }); tags.oninput = () => { st.tags = tags.value.split(',').map((t) => t.trim()).filter(Boolean); };
  root.append(row('Теги', tags));
  const side = h('div', { class: 'nbprev' }, h('div', { class: 'lab' }, 'Обложка'), prevCover, h('div', { class: 'lab' }, 'Страница'), prevPaper);
  refresh();
  const wrap = h('div', { class: 'nbform-wrap' }, root, side);
  wrap.value = () => { st.title = (st.title || '').trim() || 'Без названия'; return st; };
  return wrap;
}

export function newNotebookDialog(folderId) {
  return new Promise((res) => {
    const form = notebookForm({ title: '', kind: 'pages', format: 'A4', orient: 'portrait', view: 'book', bg: defaultBg(), cover: defaultCover() }, { isNew: true });
    openDialog({ title: 'Новый конспект', wide: true, content: form, onClose: (v) => res(v || null),
      buttons: [{ label: 'Отмена', value: null }, { label: 'Создать', primary: true, onClick: async (close) => { const v = form.value(); const nb = await M.createNotebook({ ...v, folderId }); close(nb); return false; } }] });
  });
}
export function notebookSettingsDialog(nb, onSaved) {
  const form = notebookForm(nb);
  openDialog({ title: 'Свойства тетради', wide: true, content: form,
    buttons: [{ label: 'Отмена' }, { label: 'Сохранить', primary: true, onClick: async () => {
      const v = form.value(); const keepKind = nb.kind;
      Object.assign(nb, { title: v.title, bg: v.bg, cover: v.cover, tags: v.tags, view: v.view, format: v.format, orient: v.orient, kind: keepKind });
      await M.saveNotebook(nb); onSaved && onSaved(nb);
    } }] });
}

// ---------- Настройки ----------
export function settingsDialog(onChange) {
  const S = M.settings; const box = h('div', { class: 'settings' });
  const tg = (label, key, hint) => { const c = h('input', { type: 'checkbox', checked: !!S[key] }); c.onchange = () => { S[key] = c.checked; M.saveSettings(); }; return h('label', { class: 'chk big' }, c, h('span', {}, label, hint ? h('small', {}, hint) : null)); };
  // темы
  const grid = h('div', { class: 'themegrid' });
  const draw = () => { grid.replaceChildren(); THEMES.forEach((t) => {
    const mk = (variant) => h('button', { class: 'themecard' + (S.theme === t.id && S.variant === variant ? ' on' : ''), onclick: () => { S.theme = t.id; S.variant = variant; applyTheme(t.id, variant); M.saveSettings(); draw(); drawBg(); onChange && onChange(); } },
      h('span', { class: 'tc-prev', style: { background: variant === 'watercolor' ? t.pal.bg : `linear-gradient(160deg, ${t.pal.bg}, ${t.pal.bg2})`, borderColor: t.pal.accent } }, variant === 'watercolor' ? [h('b', { class: 'tc-st', style: { mixBlendMode: t.dark ? 'screen' : 'multiply', backgroundColor: t.pal.accent, webkitMaskImage: `url("img/stain${1 + THEMES.indexOf(t) % 6}.webp")`, maskImage: `url("img/stain${1 + THEMES.indexOf(t) % 6}.webp")` } }), h('b', { class: 'tc-st b2', style: { mixBlendMode: t.dark ? 'screen' : 'multiply', backgroundColor: t.pal.deco[2], webkitMaskImage: `url("img/stain${1 + (THEMES.indexOf(t) + 3) % 6}.webp")`, maskImage: `url("img/stain${1 + (THEMES.indexOf(t) + 3) % 6}.webp")` } })] : null, h('i', { style: { background: t.pal.accent } }), h('i', { style: { background: t.pal.accent2 } })),
      h('span', { class: 'tc-name' }, t.name, h('small', {}, variant === 'watercolor' ? 'акварельная' : 'классическая')));
    grid.append(mk('classic'), mk('watercolor'));
  }); }; draw();
  box.append(h('div', { class: 'fsec-t' }, 'Тема оформления'), grid);
  // фон приложения
  const bgBox = h('div', { class: 'col bgset' });
  const drawBg = () => {
    bgBox.replaceChildren();
    const isWc = S.variant === 'watercolor';
    bgBox.append(seg([{ id: 'theme', name: isWc ? 'Акварельные пятна' : 'Цвета темы' }, { id: 'image', name: 'Своя картинка' }], S.bgMode, (v) => {
      if (v === 'image' && !S.bgImage) { S.bgMode = 'image'; M.saveSettings(); drawBg(); return; }
      S.bgMode = v; M.saveSettings(); renderBackground(); drawBg();
    }));
    if (S.bgMode === 'image') {
      const prev = h('div', { class: 'bgprev' });
      if (S.bgImage) assets.url(S.bgImage).then((u) => { if (u) prev.style.backgroundImage = `url("${u}")`; });
      bgBox.append(prev, h('div', { class: 'row' },
        h('button', { class: 'btn small primary', onclick: async () => {
          const [f] = await pickFile('image/*'); if (!f) return;
          try {
            const r = await downscaleImage(f, 2600);
            const id = await assets.put(r.blob, { name: f.name, w: r.w, h: r.h });
            if (S.bgImage) assets.remove(S.bgImage);
            S.bgImage = id; S.bgMode = 'image'; M.saveSettings(); await renderBackground(); drawBg();
          } catch (e) { toast('Не удалось открыть картинку'); }
        } }, S.bgImage ? 'Заменить картинку' : 'Выбрать картинку'),
        S.bgImage ? h('button', { class: 'btn small danger', onclick: async () => { assets.remove(S.bgImage); S.bgImage = null; S.bgMode = 'theme'; M.saveSettings(); await renderBackground(); drawBg(); } }, 'Убрать') : null));
      if (!S.bgImage) bgBox.append(h('p', { class: 'hint' }, 'Картинка хранится только на этом устройстве.'));
    }
    if (S.bgMode === 'image' || isWc) {
      bgBox.append(
        slider({ label: S.bgMode === 'image' ? 'Размытие' : 'Чёткость краёв (0 — чёткие)', min: 0, max: 40, value: S.bgBlur || 0, onInput: (v) => { S.bgBlur = v; M.saveSettings(); renderBackground(); }, fmt: (v) => v ? v + ' px' : 'нет' }),
        slider({ label: 'Непрозрачность', min: 10, max: 100, value: S.bgOpacity ?? 100, onInput: (v) => { S.bgOpacity = v; M.saveSettings(); renderBackground(); }, fmt: (v) => v + '%' }));
    }
    if (isWc && S.bgMode !== 'image') {
      const c = h('input', { type: 'checkbox', checked: S.wcPaper !== false }); c.onchange = () => { S.wcPaper = c.checked; M.saveSettings(); renderBackground(); };
      bgBox.append(h('label', { class: 'chk big' }, c, h('span', {}, 'Фактура акварельной бумаги')));
    }
  };
  drawBg();
  box.append(h('div', { class: 'fsec-t' }, 'Фон приложения'), bgBox);
  box.append(h('div', { class: 'fsec-t' }, 'Рисование'), tg('Рисовать пальцем', 'fingerDraw', 'Если выключить — пальцем только листать и двигать, рисует лишь стилус'),
    tg('Защита от ладони', 'palmReject', 'Касания ладонью во время письма стилусом игнорируются'), tg('Выравнивать линии и фигуры при задержке пера', 'straighten'), tg('Сглаживать линии', 'smooth'),
    slider({ label: 'Сила сглаживания', min: 0, max: 100, value: Math.round(S.smoothLevel * 100), onInput: (v) => { S.smoothLevel = v / 100; M.saveSettings(); }, fmt: (v) => v + '%' }),
    tg('Разворот на широком экране (в режиме тетради)', 'autoSpread'));
  box.append(h('div', { class: 'fsec-t' }, 'Чек-листы и челленджи'), tg('Показывать панелью сбоку и на планшете', 'plPanelTablet', 'Обычно на планшете и телефоне чек-листы — отдельная вкладка внизу. Включите, чтобы на широком планшете они были панелью справа, как на компьютере (изменится после закрытия настроек).'));
  box.append(h('div', { class: 'fsec-t' }, 'Жесты'), h('ul', { class: 'help' }, [
    'Два пальца — двигать и масштабировать холст', 'Свайп одним пальцем по пустому месту — листать страницы (в режиме тетради)', 'Двойное касание — править текст', 'Удержание пера после линии — выпрямить линию или фигуру',
    'Колесо мыши — прокрутка, Ctrl + колесо — масштаб, пробел + мышь — двигать', 'Ctrl+Z / Ctrl+Y — отмена и повтор, Delete — удалить, Ctrl+C / V / D — копировать, вставить, дублировать'].map((t) => h('li', {}, t))));
  openDialog({ title: 'Настройки', wide: true, content: box, buttons: [{ label: 'Готово', primary: true }] });
}

// ---------- Корзина ----------
export async function trashDialog(onChange) {
  const box = h('div', { class: 'trash' });
  const draw = async () => {
    box.replaceChildren(); const t = await M.trashList();
    const items = [...t.folders.map((o) => ({ kind: 'folder', id: o.id, title: o.title })), ...t.notebooks.map((o) => ({ kind: 'notebook', id: o.id, title: o.title })), ...t.pages.map((o) => ({ kind: 'page', id: o.id, title: 'Страница из «' + o.nbTitle + '»' }))];
    if (!items.length) { box.append(h('p', { class: 'hint' }, 'Корзина пуста. Удалённое хранится здесь 30 дней.')); return; }
    items.forEach((it) => box.append(h('div', { class: 'trow' }, h('span', { class: 'tname' }, (it.kind === 'folder' ? '📁 ' : it.kind === 'page' ? '📄 ' : '📓 ') + (it.title || 'Без названия')),
      h('button', { class: 'btn small', onclick: async () => { await M.restoreItem(it.kind, it.id); await draw(); onChange && onChange(); } }, 'Восстановить'),
      h('button', { class: 'btn small danger', onclick: async () => { if (await confirmDialog('Удалить навсегда? Это нельзя отменить.', { danger: true, ok: 'Удалить' })) { await M.purgeItem(it.kind, it.id); await draw(); } } }, 'Удалить навсегда'))));
  };
  await draw();
  openDialog({ title: 'Корзина', content: box, buttons: [{ label: 'Очистить корзину', danger: true, onClick: async () => { if (await confirmDialog('Удалить всё из корзины навсегда?', { danger: true, ok: 'Очистить' })) { await M.emptyTrash(); await draw(); onChange && onChange(); } return false; } }, { label: 'Закрыть', primary: true }] });
}

// ---------- Поиск ----------
export function searchDialog(app, { inNotebook = null } = {}) {
  const inp = h('input', { class: 'inp search', placeholder: 'Название, тег или печатный текст…', autofocus: true });
  const out = h('div', { class: 'results' });
  const run = async () => {
    const q = inp.value.trim(); out.replaceChildren(); if (!q) return;
    let res = await M.search(q); if (inNotebook) res = res.filter((r) => r.nb.id === inNotebook.id);
    if (!res.length) { out.append(h('p', { class: 'hint' }, 'Ничего не найдено. Поиск идёт по названиям, тегам, закладкам и напечатанному тексту (рукописный текст не распознаётся).')); return; }
    res.forEach((r) => {
      const card = h('div', { class: 'rcard' }, h('button', { class: 'rtitle', onclick: () => { d.close(); app.openNotebook(r.nb.id, 0); } }, '📓 ' + r.nb.title, r.folder ? h('small', {}, ' · ' + r.folder.title) : null));
      r.hits.slice(0, 6).forEach((hit) => card.append(h('button', { class: 'rhit', onclick: () => { d.close(); app.openNotebook(r.nb.id, hit.index); } }, h('span', { class: 'pn' }, 'стр. ' + (hit.index + 1)), h('span', { html: escapeHtml(hit.snippet).replace(new RegExp('(' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig'), '<mark>$1</mark>') }))));
      out.append(card);
    });
  };
  let t; inp.oninput = () => { clearTimeout(t); t = setTimeout(run, 180); };
  const d = openDialog({ title: inNotebook ? 'Поиск в «' + inNotebook.title + '»' : 'Поиск по всем конспектам', wide: true, content: h('div', {}, inp, out) });
  setTimeout(() => inp.focus(), 40);
}

// ---------- Ссылки между конспектами ----------
export async function pickNotebookPage(title = 'Куда ведёт ссылка?') {
  const nbs = (await M.allNotebooks()).filter((n) => !n.trashed);
  return new Promise((res) => {
    const list = h('div', { class: 'linkpick' }); const sel = { nb: null };
    const pages = h('div', { class: 'lpages' });
    nbs.forEach((n) => list.append(h('button', { class: 'pm-item', onclick: async () => { sel.nb = n; pages.replaceChildren(h('button', { class: 'btn small', onclick: () => { d.close({ nb: n.id, pg: null }); } }, 'Весь конспект'), ...n.pageOrder.map((p, i) => h('button', { class: 'btn small', onclick: () => d.close({ nb: n.id, pg: p }) }, 'стр. ' + (i + 1)))); } }, n.title)));
    const d = openDialog({ title, content: h('div', { class: 'two' }, list, pages), onClose: (v) => res(v || null) });
  });
}
