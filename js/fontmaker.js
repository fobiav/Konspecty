// Создание собственного шрифта: рисуем каждую букву (отдельно и с соединением), шрифт собирается сам
import { h, openDialog, confirmDialog, promptDialog, toast, uid } from './util.js';
import { customFonts } from './fonts.js';
import { ico } from './icons.js';

const SETS = [
  ['Русские строчные', 'абвгдеёжзийклмнопрстуфхцчшщъыьэюя'], ['Русские заглавные', 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ'],
  ['Латиница строчные', 'abcdefghijklmnopqrstuvwxyz'], ['Латиница заглавные', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'],
  ['Цифры', '0123456789'], ['Знаки', '.,!?:;-–—()«»"\'…+=/%№@#&*'],
];
const PW = 700, TOP = 960, BOT = -300, SC = 0.5; // единицы → пиксели
const CW = PW * SC, CH = (TOP - BOT) * SC;
// Направляющие линии: высота в единицах шрифта (0 = строка)
const GUIDES = [
  { u: 900, col: '#8aa0c8', dash: [3, 6], short: '① верхняя граница', long: 'Верхняя граница: точки над «ё», «й», «i», «j», ударения. Выше не рисуем.' },
  { u: 700, col: '#4f8cc4', dash: [8, 6], short: '② заглавные и высокие', long: 'Верх заглавных, цифр и высоких строчных (б, в, д, к, л, ь, ф, b, d, h, k, l, t…).' },
  { u: 500, col: '#6fa86a', dash: [8, 6], short: '③ строчные', long: 'Верх обычных строчных (а, е, о, с, м, н, т, x, o, e…). Это «рост» маленькой буквы.' },
  { u: 0, col: '#d97a9a', w: 3, short: '④ строка (база)', long: 'Строка (базовая линия): на ней «стоят» все буквы. Низ почти каждой буквы — на этой линии.' },
  { u: -200, col: '#c98a4a', dash: [4, 6], short: '⑤ нижняя граница', long: 'Нижняя граница хвостов: р, у, д, ц, щ, ф, g, j, p, q, y. Ниже не рисуем.' },
];
const TALL = 'бвдйкльъфыюhbdfklt', DESC = 'рудцщфgjpqy', DOTS = 'ёйij';
// Где должна располагаться буква: [низ, верх]
function zoneFor(ch) {
  const lo = ch.toLowerCase(), isUp = ch !== lo || /[0-9]/.test(ch);
  if (/[.,:;]/.test(ch)) return [-100, 140];
  if (/[-–—]/.test(ch)) return [180, 340];
  if (/["'«»]/.test(ch)) return [520, 780];
  if (isUp) return [DESC.includes(lo) ? -200 : 0, 700];
  if (!/[a-zа-яё]/.test(lo)) return [0, 700];
  return [DESC.includes(lo) ? -200 : 0, TALL.includes(lo) ? 700 : (DOTS.includes(lo) ? 800 : 500)];
}
function hintFor(ch) {
  const lo = ch.toLowerCase();
  if (/[.,:;]/.test(ch)) return 'Знак стоит на строке (④), запятая и точка с запятой могут чуть уходить под неё.';
  if (/[-–—]/.test(ch)) return 'Чёрточка — посередине высоты строчных, между ④ и ③.';
  if (/["'«»]/.test(ch)) return 'Кавычки и апостроф — вверху, около линии ② (не выше ①).';
  if (/[0-9]/.test(ch)) return 'Цифра: от строки ④ до линии ②.';
  if (ch !== lo) return 'Заглавная: от строки ④ до линии ②' + (DESC.includes(lo) ? ', хвост опускается до ⑤.' : '.');
  const parts = [];
  parts.push(TALL.includes(lo) ? 'высокая строчная: от строки ④ до линии ②' : DOTS.includes(lo) ? 'основа до линии ③, точка/значок — до ①' : 'строчная: от строки ④ до линии ③');
  if (DESC.includes(lo)) parts.push('хвост вниз до линии ⑤');
  return 'Буква «' + ch + '»: ' + parts.join(', ') + '.';
}

function previewSVG(strokes, w = 40, h_ = 52) {
  if (!strokes || !strokes.length) return '';
  const pts = strokes.map((s) => s.map(([x, y]) => `${(x * w / PW).toFixed(1)},${((TOP - y) * h_ / (TOP - BOT)).toFixed(1)}`).join(' '));
  return `<svg viewBox="0 0 ${w} ${h_}" width="${w}" height="${h_}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${pts.map((p) => `<polyline points="${p}"/>`).join('')}</svg>`;
}

export async function openFontMaker(onSaved) {
  const list = await customFonts.list();
  const box = h('div', { class: 'fm-start' });
  const d = openDialog({ title: 'Мои шрифты', wide: true, content: box });
  const draw = async () => {
    box.replaceChildren(h('p', { class: 'hint' }, 'Нарисуйте свои буквы — приложение соберёт из них шрифт. Каждую букву можно нарисовать в двух вариантах: отдельную и соединяемую с предыдущей (для «живого» письма). Работать можно постепенно — прогресс сохраняется.'));
    const fonts = await customFonts.list();
    fonts.forEach((f) => { const n = Object.keys(f.glyphs || {}).length;
      box.append(h('div', { class: 'fm-row' }, h('div', { class: 'fm-name' }, f.name, h('small', {}, ` · букв: ${n}`)),
        h('button', { class: 'btn small primary', onclick: () => { d.close(); editFont(f, onSaved); } }, 'Продолжить'),
        h('button', { class: 'btn small danger', onclick: async () => { if (await confirmDialog('Удалить шрифт «' + f.name + '»? Тексты в нём будут показаны запасным шрифтом.', { danger: true, ok: 'Удалить' })) { await customFonts.remove(f.id); draw(); onSaved && onSaved(); } } }, 'Удалить')));
    });
    box.append(h('button', { class: 'btn primary', onclick: async () => { const name = await promptDialog('Название шрифта', 'Мой почерк'); if (!name) return; const f = { id: uid(), name, glyphs: {}, thickness: 56, space: 260, createdAt: Date.now() }; await customFonts.save(f); d.close(); editFont(f, onSaved); } }, '+ Новый шрифт'));
  };
  draw();
}

function editFont(font, onSaved) {
  const root = h('div', { class: 'fm' });
  const grid = h('div', { class: 'fm-grid' });
  const prog = h('div', { class: 'fm-prog' });
  const total = SETS.reduce((s, [, c]) => s + c.length, 0);
  const th = h('input', { type: 'range', min: 30, max: 110, value: font.thickness, title: 'Толщина линии' });
  th.oninput = () => { font.thickness = +th.value; dirty = true; };
  let dirty = false;
  const render = () => {
    grid.replaceChildren(); let done = 0;
    SETS.forEach(([label, chars]) => {
      grid.append(h('div', { class: 'fm-set' }, label));
      const row = h('div', { class: 'fm-chars' });
      [...chars].forEach((ch) => {
        const g = font.glyphs[ch]; const has = g && g.a && g.a.length; if (has) done++;
        row.append(h('button', { class: 'fm-cell' + (has ? ' has' : '') + (g && g.c && g.c.length ? ' both' : ''), onclick: () => padDialog(ch), title: ch },
          h('span', { class: 'fm-ch' }, ch), has ? h('span', { class: 'fm-pv', html: previewSVG(g.a, 30, 40) }) : null));
      });
      grid.append(row);
    });
    prog.textContent = `Нарисовано: ${done} из ${total}. Можно остановиться и вернуться позже.`;
  };
  const padDialog = (ch) => {
    const g = font.glyphs[ch] || (font.glyphs[ch] = { a: [], c: [] });
    let variant = 'a'; let cur = null; const work = { a: g.a.map((s) => s.slice()), c: (g.c || []).map((s) => s.slice()) };
    const cv = h('canvas', { class: 'fm-pad', width: CW * 2, height: CH * 2 }); cv.style.width = CW + 'px'; cv.style.height = CH + 'px';
    const ctx = cv.getContext('2d'); const k = 2;
    const X = (u) => u * SC * k, Y = (u) => (TOP - u) * SC * k;
    const paint = () => {
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.fillStyle = '#fffdf7'; ctx.fillRect(0, 0, cv.width, cv.height);
      // зона, в которой должна жить эта буква
      const z = zoneFor(ch);
      if (z) { ctx.fillStyle = 'rgba(154,123,208,.10)'; ctx.fillRect(0, Y(z[1]), cv.width, Y(z[0]) - Y(z[1])); }
      ctx.font = `700 ${11 * k}px system-ui, sans-serif`; ctx.textBaseline = 'bottom';
      GUIDES.forEach((g) => {
        ctx.strokeStyle = g.col; ctx.setLineDash(g.dash || []); ctx.lineWidth = (g.w || 1.5) * k / 2 + 0.5; ctx.beginPath(); ctx.moveTo(0, Y(g.u)); ctx.lineTo(cv.width, Y(g.u)); ctx.stroke(); ctx.setLineDash([]);
        const tw = ctx.measureText(g.short).width + 10 * k; ctx.fillStyle = 'rgba(255,253,247,.85)'; ctx.fillRect(cv.width - tw - 2, Y(g.u) - 15 * k, tw, 14 * k);
        ctx.fillStyle = g.col; ctx.textAlign = 'right'; ctx.fillText(g.short, cv.width - 7 * k, Y(g.u) - 2 * k);
      });
      ctx.textAlign = 'left';
      // левый край
      ctx.strokeStyle = '#9a7bd0'; ctx.lineWidth = 2; ctx.setLineDash(variant === 'c' ? [] : [6, 6]); ctx.beginPath(); ctx.moveTo(X(0), 0); ctx.lineTo(X(0), cv.height); ctx.stroke(); ctx.setLineDash([]);
      if (variant === 'c') { ctx.fillStyle = 'rgba(154,123,208,.12)'; ctx.fillRect(0, 0, X(0), cv.height); }
      ctx.save(); ctx.translate(X(0) + 12 * k, Y(250)); ctx.rotate(-Math.PI / 2); ctx.fillStyle = '#9a7bd0'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.fillText(variant === 'c' ? 'сюда приходит соединение' : 'левый край', 0, 0); ctx.restore();
      ctx.strokeStyle = '#2f2a3d'; ctx.fillStyle = '#2f2a3d'; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = font.thickness * SC * k;
      const strokes = [...work[variant], ...(cur ? [cur] : [])];
      strokes.forEach((s) => { ctx.beginPath(); s.forEach(([x, y], i) => (i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y)))); if (s.length === 1) ctx.lineTo(X(s[0][0]) + 0.1, Y(s[0][1])); ctx.stroke(); });
      if (variant === 'c' && !work.c.length && work.a.length) { // подсказка: контур отдельной буквы
        ctx.globalAlpha = 0.18; work.a.forEach((s) => { ctx.beginPath(); s.forEach(([x, y], i) => (i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y)))); ctx.stroke(); }); ctx.globalAlpha = 1;
      }
    };
    const pt = (e) => { const r = cv.getBoundingClientRect(); return [Math.round(((e.clientX - r.left) / r.width) * PW), Math.round(TOP - ((e.clientY - r.top) / r.height) * (TOP - BOT))]; };
    cv.addEventListener('pointerdown', (e) => { e.preventDefault(); cv.setPointerCapture(e.pointerId); cur = [pt(e)]; paint(); });
    cv.addEventListener('pointermove', (e) => { if (!cur) return; const p = pt(e), l = cur[cur.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) > 6) { cur.push(p); paint(); } });
    const end = () => { if (cur) { work[variant].push(cur); cur = null; paint(); } };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    cv.style.touchAction = 'none';
    const tabs = h('div', { class: 'seg' }); const note = h('p', { class: 'hint' });
    const setV = (v) => { variant = v; [...tabs.children].forEach((b) => b.classList.toggle('on', b.dataset.v === v)); note.textContent = v === 'a' ? 'Нарисуйте букву сама по себе. Подписи линий — на самом поле, пояснения внизу.' : 'Нарисуйте букву так, как она пишется ПОСЛЕ другой буквы: начните линию у левого края (фиолетовая черта), откуда приходит соединение. Если пропустить, используется отдельная форма.'; paint(); };
    tabs.append(h('button', { class: 'seg-b', dataset: { v: 'a' }, onclick: () => setV('a') }, 'Отдельная'), h('button', { class: 'seg-b', dataset: { v: 'c' }, onclick: () => setV('c') }, 'С соединением'));
    const save = (goNext) => {
      font.glyphs[ch] = { a: work.a, c: work.c };
      if (!work.a.length && !work.c.length) delete font.glyphs[ch];
      dirty = true; dlg.close(); render();
      if (goNext) { const all = SETS.map(([, c]) => c).join(''); const i = all.indexOf(ch); if (i >= 0 && i < all.length - 1) padDialog(all[i + 1]); }
    };
    const legend = h('div', { class: 'fm-legend' }, GUIDES.map((g) => h('div', { class: 'fm-lg' }, h('i', { style: { borderTop: `3px ${g.dash ? 'dashed' : 'solid'} ${g.col}` } }), h('span', {}, g.long))),
      h('div', { class: 'fm-lg' }, h('i', { style: { borderTop: '3px solid #9a7bd0' } }), h('span', {}, 'Фиолетовая черта слева — начало буквы. В режиме «С соединением» линию, идущую от предыдущей буквы, начинайте именно отсюда, а заканчивайте там, где должна начаться следующая (обычно на строке ④). Правый край и ширина буквы определяются сами — по тому, как далеко вы нарисовали.')),
      h('div', { class: 'fm-lg' }, h('i', { style: { background: 'rgba(154,123,208,.25)', height: '10px', borderRadius: '3px' } }), h('span', {}, 'Светло-фиолетовая полоса — зона, в которой должна быть именно эта буква.')));
    const body = h('div', { class: 'fm-padwrap' }, h('div', { class: 'fm-bigch' }, ch), h('p', { class: 'fm-hint' }, hintFor(ch)), tabs, cv, note,
      h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => { work[variant].pop(); paint(); } }, ico('undo', 16), ' Отменить штрих'), h('button', { class: 'btn small', onclick: () => { work[variant] = []; paint(); } }, 'Очистить')), legend);
    const dlg = openDialog({ title: `Буква «${ch}»`, content: body, buttons: [{ label: 'Отмена' }, { label: 'Сохранить', onClick: () => { save(false); return false; } }, { label: 'Сохранить и дальше →', primary: true, onClick: () => { save(true); return false; } }] });
    setV('a');
  };
  render();
  root.append(h('div', { class: 'fm-top' }, h('label', { class: 'slider' }, h('span', { class: 'sl-lab' }, 'Толщина линии'), th)), prog, grid,
    h('div', { class: 'fm-preview' }, h('div', { class: 'fm-pvlab' }, 'Проверка шрифта'), (() => { const t = h('div', { class: 'fm-sample', contenteditable: 'true', spellcheck: 'false' }, 'Съешь ещё этих мягких булок'); t.style.fontFamily = `'kf_${font.id}', 'Neucha', sans-serif`; t.id = 'fm-sample'; return t; })()));
  const dlg0 = openDialog({ title: 'Шрифт «' + font.name + '»', wide: true, content: root,
    buttons: [{ label: 'Закрыть без сохранения' }, { label: 'Сохранить шрифт', primary: true, onClick: async () => {
      await customFonts.save(font);
      try { await customFonts.load(font); } catch (e) { toast('Ошибка сборки: ' + e.message); return false; }
      toast('Шрифт сохранён'); onSaved && onSaved(font);
    } }, { label: 'Проверить', onClick: async () => { await customFonts.save(font); await customFonts.load(font); const s = document.getElementById('fm-sample'); if (s) { s.style.fontFamily = 'serif'; requestAnimationFrame(() => { s.style.fontFamily = `'kf_${font.id}', 'Neucha', sans-serif`; }); } return false; } }] });
}
