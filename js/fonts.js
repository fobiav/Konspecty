// Шрифты: встроенный набор из 33 шрифтов Google Fonts с кириллицей.
// Файлы шрифтов скачиваются при первом запуске с интернетом и кэшируются сервис-воркером для офлайна.
import { db } from './db.js';

// cat: hand — рукописные, script — каллиграфия, serif, sans, display — акцидентные
export const FONTS = [
  { name: 'Caveat', cat: 'hand', w: '400;700' },
  { name: 'Marck Script', cat: 'hand' },
  { name: 'Bad Script', cat: 'hand' },
  { name: 'Neucha', cat: 'hand' },
  { name: 'Amatic SC', cat: 'hand', w: '400;700' },
  { name: 'Pangolin', cat: 'hand' },
  { name: 'Underdog', cat: 'hand' },
  { name: 'Pacifico', cat: 'script' },
  { name: 'Lobster', cat: 'script' },
  { name: 'Pattaya', cat: 'script' },
  { name: 'Kurale', cat: 'script' },
  { name: 'Ruslan Display', cat: 'script' },
  { name: 'Yeseva One', cat: 'display' },
  { name: 'Philosopher', cat: 'serif', w: '400;700' },
  { name: 'Marmelad', cat: 'sans' },
  { name: 'Comfortaa', cat: 'sans', w: '400;700' },
  { name: 'Montserrat Alternates', cat: 'sans', w: '400;700' },
  { name: 'Poiret One', cat: 'display' },
  { name: 'Forum', cat: 'serif' },
  { name: 'Oranienbaum', cat: 'serif' },
  { name: 'Playfair Display', cat: 'serif', w: '400;700' },
  { name: 'Cormorant Garamond', cat: 'serif', w: '400;700' },
  { name: 'Lora', cat: 'serif', w: '400;700' },
  { name: 'Merriweather', cat: 'serif', w: '400;700' },
  { name: 'PT Serif', cat: 'serif', w: '400;700' },
  { name: 'Alegreya', cat: 'serif', w: '400;700' },
  { name: 'Nunito', cat: 'sans', w: '400;700' },
  { name: 'Raleway', cat: 'sans', w: '400;700' },
  { name: 'Rubik', cat: 'sans', w: '400;700' },
  { name: 'Roboto Slab', cat: 'serif', w: '400;700' },
  { name: 'Oswald', cat: 'sans', w: '400;700' },
  { name: 'Jura', cat: 'sans', w: '400;700' },
  { name: 'Yanone Kaffeesatz', cat: 'sans', w: '400;700' },
];

export const FONT_CATS = { hand: 'Рукописные', script: 'Каллиграфия', serif: 'С засечками', sans: 'Без засечек', display: 'Акцидентные' };
export const DEFAULT_TEXT_FONT = 'Neucha';
export const DEFAULT_HEAD_FONT = 'Marck Script';
export const fontStack = (name) => (name && name.startsWith('my:')
  ? `'kf_${name.slice(3)}', 'Neucha', sans-serif`
  : `'${name}', 'Neucha', 'Nunito', 'Segoe UI', system-ui, sans-serif`);
export const connFamily = (name) => (name && name.startsWith('my:') ? `'kf_${name.slice(3)}_c', 'kf_${name.slice(3)}', sans-serif` : null);

function familyURL(f) {
  return 'https://fonts.googleapis.com/css2?family=' + f.name.replace(/ /g, '+') + (f.w ? ':wght@' + f.w : '') + '&display=swap';
}

export function injectFontLinks() {
  FONTS.forEach((f) => {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = familyURL(f);
    l.dataset.font = f.name;
    document.head.append(l);
  });
}

// Проверка: действительно ли шрифт загружен и содержит кириллицу
let cv;
export function fontHasCyrillic(name) {
  cv = cv || document.createElement('canvas').getContext('2d');
  const sample = 'Жщдфыэюя';
  cv.font = `40px monospace`; const base = cv.measureText(sample).width;
  cv.font = `40px "${name}", monospace`; const w = cv.measureText(sample).width;
  return Math.abs(w - base) > 0.5;
}

export const fontState = {}; // name -> 'ok' | 'missing' | 'wait'

// Загружает все шрифты (из сети в первый раз, потом из кэша). onProgress(done,total)
export async function preloadAllFonts(onProgress) {
  let done = 0;
  for (const f of FONTS) {
    try {
      await Promise.race([document.fonts.load(`16px "${f.name}"`, 'Абв Abc'), new Promise((r) => setTimeout(r, 8000))]);
      if (f.w && f.w.includes('700')) await Promise.race([document.fonts.load(`700 16px "${f.name}"`, 'Абв Abc'), new Promise((r) => setTimeout(r, 6000))]);
    } catch { /* нет сети */ }
    fontState[f.name] = fontHasCyrillic(f.name) ? 'ok' : 'wait';
    onProgress && onProgress(++done, FONTS.length);
  }
  return Object.values(fontState).filter((s) => s === 'ok').length;
}

export async function ensureFont(name) {
  if (!name || name.startsWith('my:')) return;
  try { await Promise.race([document.fonts.load(`16px "${name}"`, 'Аб'), new Promise((r) => setTimeout(r, 3000))]); } catch { /* офлайн */ }
}

// Свои шрифты (рукописный шрифт из образцов хранится как набор штрихов)
export const customFonts = {
  async list() { return (await db.all('fonts')).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)); },
  async get(id) { return db.get('fonts', id); },
  async save(f) { f.updatedAt = Date.now(); await db.put('fonts', f); return f; },
  async remove(id) { await db.del('fonts', id); },
};

// ---- Собственные шрифты: сборка TTF из штрихов и регистрация в документе ----
const loadedCustom = new Map();
customFonts.load = async function (f) {
  const { buildTTF, glyphsFromFont } = await import('./ttf.js');
  const key = f.id + ':' + (f.updatedAt || 0);
  if (loadedCustom.get(f.id) === key) return;
  for (const v of ['a', 'c']) {
    const fam = 'kf_' + f.id + (v === 'c' ? '_c' : '');
    const bytes = buildTTF({ family: fam, glyphs: glyphsFromFont(f, v) });
    const ff = new FontFace(fam, bytes.buffer.slice(0));
    await ff.load();
    for (const old of [...document.fonts]) if (old.family === fam || old.family === `"${fam}"`) document.fonts.delete(old);
    document.fonts.add(ff);
  }
  loadedCustom.set(f.id, key);
};
customFonts.loadAll = async function () { for (const f of await customFonts.list()) { try { await customFonts.load(f); } catch (e) { console.warn('font', e); } } };
