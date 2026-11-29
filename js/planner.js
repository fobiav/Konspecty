// Чек-листы и челленджи: данные (хранятся на устройстве, в IndexedDB)
import { db } from './db.js';
import { uid } from './util.js';

const recs = new Map();
const subs = new Set();
let loaded = false;

// ---- даты в виде 'ГГГГ-ММ-ДД' (по местному времени) ----
export const dk = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
export const parseDk = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const today = () => dk(new Date());
export const addDays = (s, n) => { const d = parseDk(s); d.setDate(d.getDate() + n); return dk(d); };
export const diffDays = (a, b) => Math.round((parseDk(b) - parseDk(a)) / 86400000);
export const weekKey = (s) => { const d = parseDk(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return dk(d); };
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
export const fmtDate = (s) => { const d = parseDk(s); return d.getDate() + ' ' + MONTHS[d.getMonth()]; };

export async function load() {
  if (loaded) return;
  try { (await db.all('planner')).forEach((r) => recs.set(r.id, r)); } catch (e) { console.warn(e); }
  loaded = true; resetRepeats();
}
export const isLoaded = () => loaded;
export const get = (id) => recs.get(id);
export const all = (kind) => [...recs.values()].filter((r) => r.kind === kind).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.created || 0) - (b.created || 0));
export function on(fn) { subs.add(fn); return () => subs.delete(fn); }
function emit(id) { subs.forEach((f) => { try { f(id); } catch (e) { console.error(e); } }); }

const pending = new Map(); let saveT = 0;
export function save(r, { silent = false } = {}) {
  r.updated = Date.now(); recs.set(r.id, r); pending.set(r.id, r);
  clearTimeout(saveT); saveT = setTimeout(flush, 250);
  if (!silent) emit(r.id);
}
export async function flush() { const arr = [...pending.values()]; pending.clear(); if (arr.length) await db.putMany('planner', arr); }
export async function remove(id) { recs.delete(id); pending.delete(id); await db.del('planner', id); emit(id); }
export async function reloadAll() { recs.clear(); loaded = false; await load(); emit(null); }

// повторяющиеся списки сами обнуляются в новый день / неделю
export function resetRepeats() {
  const t = today();
  for (const r of recs.values()) {
    if (r.kind !== 'list' || !r.repeat) continue;
    const key = r.repeat === 'weekly' ? weekKey(t) : t;
    if (r.lastReset !== key) { r.items.forEach((i) => { i.done = false; }); r.lastReset = key; save(r, { silent: true }); }
  }
}

// ---- списки ----
export const PRIO = [
  { id: 0, name: 'Без метки', c: null },
  { id: 1, name: 'Можно позже', c: '#9cc9a4' },
  { id: 2, name: 'Важно', c: '#f2c879' },
  { id: 3, name: 'Очень важно', c: '#ee9aa8' },
];
export const COLORS = ['#b79be6', '#f7a8bf', '#9fc3ea', '#9cc9a4', '#f5b08a', '#f2c879', '#c9a98a', '#8fd0cf', '#e59ad6', '#a5a9c9'];
export const EMOJI = ['📝', '✅', '📚', '🎓', '💼', '🛒', '🧳', '🧹', '🏠', '☀️', '🌙', '🌸', '🌷', '🍀', '⭐', '✨', '💖', '💜', '🎀', '🧸', '🐱', '🐰', '🦋', '🍓', '🍵', '☕', '💧', '🥗', '🏃‍♀️', '🧘‍♀️', '💪', '🎨', '🎮', '🎧', '🎬', '✍️', '📖', '🗓', '💤', '🌿', '💰', '🎯', '🇯🇵', '🎌'];

const it = (t, level = 0) => ({ id: uid(), text: t, done: false, level, due: null, prio: 0, link: null });
export const TEMPLATES = [
  { id: 't-morning', title: 'Утренняя рутина', icon: '☀️', color: '#f2c879', repeat: 'daily', items: ['Стакан воды', 'Зарядка', 'Умыться, уход за кожей', 'Завтрак', 'Посмотреть планы на день'] },
  { id: 't-evening', title: 'Вечерняя рутина', icon: '🌙', color: '#a5a9c9', repeat: 'daily', items: ['Убрать рабочее место', 'Уход за кожей', 'Собрать вещи на завтра', 'Почитать', 'Лечь спать вовремя'] },
  { id: 't-shop', title: 'Покупки', icon: '🛒', color: '#9cc9a4', items: ['Фрукты', 'Овощи', 'Молочное', 'Хлеб', 'Бытовое'] },
  { id: 't-trip', title: 'Сборы в поездку', icon: '🧳', color: '#9fc3ea', items: ['Документы и билеты', 'Деньги и карты', 'Зарядки и наушники', 'Одежда', ['Пижама', 1], ['Удобная обувь', 1], 'Косметичка', 'Аптечка'] },
  { id: 't-clean', title: 'Уборка', icon: '🧹', color: '#8fd0cf', repeat: 'weekly', items: ['Разобрать стол', 'Протереть пыль', 'Пропылесосить', 'Помыть полы', 'Постирать', 'Вынести мусор'] },
  { id: 't-exam', title: 'Подготовка к экзамену', icon: '📚', color: '#b79be6', items: ['Составить список тем', 'Сделать конспекты', 'Повторить карточки', 'Решить пробный вариант', 'Разобрать ошибки', 'Повторить сложные темы'] },
  { id: 't-week', title: 'План на неделю', icon: '🗓', color: '#f7a8bf', repeat: 'weekly', items: ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Выходные'] },
];

export function createList({ title = 'Новый список', icon = '📝', color = COLORS[0], repeat = null, items = [] } = {}) {
  const r = {
    id: uid(), kind: 'list', title, icon, color, repeat, lastReset: repeat ? (repeat === 'weekly' ? weekKey(today()) : today()) : null, sortDue: false,
    items: items.map((x) => (typeof x === 'string' ? it(x) : Array.isArray(x) ? it(x[0], x[1]) : { ...it(x.text, x.level), prio: x.prio || 0 })),
    created: Date.now(), order: Date.now(),
  };
  save(r); return r;
}
export function saveAsTemplate(list) {
  const r = { id: uid(), kind: 'template', title: list.title, icon: list.icon, color: list.color, repeat: list.repeat || null, items: list.items.map((i) => ({ text: i.text, level: i.level || 0, prio: i.prio || 0 })), created: Date.now() };
  save(r); return r;
}
export const newItem = it;
export const listProgress = (r) => { const n = r.items.length; const d = r.items.filter((i) => i.done).length; return { n, d }; };
export function dueState(due) {
  if (!due) return null; const d = diffDays(today(), due);
  if (d < 0) return 'over'; if (d <= 1) return 'soon'; return 'later';
}

// ---- челленджи ----
export const SHAPES = ['circle', 'heart', 'star', 'flower', 'square', 'drop', 'moon', 'leaf'];
export const SHAPE_NAMES = { circle: 'Кружок', heart: 'Сердечко', star: 'Звёздочка', flower: 'Цветочек', square: 'Квадратик', drop: 'Капелька', moon: 'Месяц', leaf: 'Листик' };
export const STICKERS = ['🌸', '⭐', '💖', '🍀', '✨', '🍓', '🌷', '🦋', '🐱', '🐰', '🧸', '🍒', '🌈', '☀️', '🌙', '💧', '🔥', '🎀', '🍵', '💪'];
export const DURATIONS = [7, 14, 21, 30, 60, 90, 100, 0];

export function createChallenge({ title = 'Новый челлендж', icon = '🌸', color = COLORS[1], days = 30, start = today(), perDay = 1, mark = { type: 'shape', v: 'circle' } } = {}) {
  const r = { id: uid(), kind: 'challenge', title, icon, color, days, start, perDay, mark, marks: {}, done: false, finishedAt: null, created: Date.now(), order: Date.now() };
  save(r); return r;
}
export const chEnd = (c) => (c.days ? addDays(c.start, c.days - 1) : null);
export function chStats(c) {
  const full = (k) => (c.marks[k] || 0) >= (c.perDay || 1);
  const end = chEnd(c);
  let done = 0; Object.keys(c.marks).forEach((k) => { if (full(k) && k >= c.start && (!end || k <= end)) done++; });
  // серия: дни подряд, заканчивая сегодня (или вчера, если сегодня ещё не отмечено)
  let streak = 0; let d = today(); if (!full(d)) d = addDays(d, -1);
  while (d >= c.start && full(d)) { streak++; d = addDays(d, -1); }
  const total = c.days || 0;
  return { done, total, streak, pct: total ? Math.min(1, done / total) : 0 };
}
// отметить день: +1 (по кругу до perDay), back=true — убрать одну отметку
export function markDay(c, day, back = false) {
  const per = c.perDay || 1; const cur = c.marks[day] || 0;
  let n = back ? Math.max(0, cur - 1) : (cur >= per ? 0 : cur + 1);
  if (n) c.marks[day] = n; else delete c.marks[day];
  const st = chStats(c); let justFinished = false;
  if (c.days && st.done >= c.days && !c.done) { c.done = true; c.finishedAt = today(); justFinished = true; }
  else if (c.done && c.days && st.done < c.days) { c.done = false; c.finishedAt = null; }
  save(c);
  return { count: n, justFinished, full: n >= per };
}
export const isArchived = (c) => c.done || (c.days && chEnd(c) < today());

// формы отметок (svg, viewBox 0 0 24 24)
export const SHAPE_PATH = {
  circle: 'M12 2.5a9.5 9.5 0 1 0 0 19a9.5 9.5 0 1 0 0-19z',
  heart: 'M12 20.6C6.2 16.4 2.6 13.2 2.6 8.9 2.6 6.1 4.8 4 7.4 4c1.9 0 3.5 1 4.6 2.6C13.1 5 14.7 4 16.6 4c2.6 0 4.8 2.1 4.8 4.9 0 4.3-3.6 7.5-9.4 11.7z',
  star: 'M12 2.4l2.9 6.1 6.6.8-4.9 4.5 1.3 6.6L12 17.1l-5.9 3.3 1.3-6.6-4.9-4.5 6.6-.8z',
  flower: 'M12 7.2a3.6 3.6 0 1 1 3.4-4.6A3.6 3.6 0 1 1 19.3 8a3.6 3.6 0 1 1-.6 5.7 3.6 3.6 0 1 1-4.3 4.2 3.6 3.6 0 1 1-5.6-1.4A3.6 3.6 0 1 1 5 11.3 3.6 3.6 0 1 1 8.6 6 3.6 3.6 0 0 1 12 7.2z',
  square: 'M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4z',
  drop: 'M12 2.5c3.8 5 7 8.6 7 12.2a7 7 0 0 1-14 0c0-3.6 3.2-7.2 7-12.2z',
  moon: 'M15.5 2.8A9.5 9.5 0 1 0 21.2 15 7.6 7.6 0 0 1 15.5 2.8z',
  leaf: 'M20.5 3.5C11 3.5 4 8 4 15.2c0 1.6.4 3 1 4.3 1.3-4.5 4.8-8 9.5-10-4 2.6-7 6.2-8 10.8 1.2.7 2.6 1.2 4.3 1.2 7 0 9.7-7.5 9.7-18z',
};

// ---- расписание ----
export const WD = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
export const WD_FULL = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'];
export const wdOf = (s) => (parseDk(s).getDay() + 6) % 7; // 0 = понедельник
export const fmtTime = (m) => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
export const fmtEnd = (m) => (m >= 1440 ? '24:00' : fmtTime(m));
export const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };

export function createEvent(p = {}) {
  const r = {
    id: uid(), kind: 'event', title: p.title || 'Событие', icon: p.icon || '', color: p.color || COLORS[2], tags: p.tags || [],
    date: p.date || today(), start: p.start ?? 600, end: p.end ?? 660,
    repeat: p.repeat || null, days: p.days || null, until: p.until || null, exceptions: [],
    place: p.place || '', note: p.note || '', link: p.link || null, created: Date.now(),
  };
  if (r.repeat && (!r.days || !r.days.length)) r.days = [wdOf(r.date)];
  save(r); return r;
}
// происходит ли событие в этот день
export function occursOn(e, day) {
  if (!e.repeat) return e.date === day;
  if (day < e.date || (e.until && day > e.until) || (e.exceptions || []).includes(day)) return false;
  if (!(e.days || [wdOf(e.date)]).includes(wdOf(day))) return false;
  if (e.repeat === 'biweekly') { const w = diffDays(weekKey(e.date), weekKey(day)) / 7; if (w % 2) return false; }
  return true;
}
export function eventsOn(day) {
  return all('event').filter((e) => occursOn(e, day)).sort((a, b) => a.start - b.start || b.end - a.end);
}
// задачи из чек-листов со сроком на этот день
export function tasksOn(day) {
  const out = [];
  all('list').forEach((l) => l.items.forEach((it) => { if (it.due === day) out.push({ list: l, it }); }));
  return out;
}
export const activeChallengesOn = (day) => all('challenge').filter((c) => day >= c.start && (!c.days || day <= chEnd(c)));

// раскладка пересекающихся событий в колонки
export function layoutDay(evs) {
  const res = []; let group = []; let gEnd = -1;
  const flush = () => {
    const cols = [];
    group.forEach((e) => { let c = cols.findIndex((end) => end <= e.start); if (c < 0) { c = cols.length; cols.push(0); } cols[c] = e.end; res.push({ e, col: c }); });
    const n = cols.length; res.slice(res.length - group.length).forEach((x) => { x.n = n; });
    group = []; gEnd = -1;
  };
  evs.forEach((e) => { if (e.start >= gEnd && group.length) flush(); group.push(e); gEnd = Math.max(gEnd, e.end); });
  if (group.length) flush();
  return res;
}

// теги
export const tags = () => all('tag');
export function createTag(name, color) { const r = { id: uid(), kind: 'tag', name, color: color || COLORS[all('tag').length % COLORS.length], created: Date.now() }; save(r); return r; }
