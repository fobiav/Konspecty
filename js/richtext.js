// Форматирование текста внутри contenteditable без внешних библиотек
import { rng, escapeHtml } from './util.js';

export const UNDERLINES = [
  { id: 'solid', name: 'Прямое' }, { id: 'wavy', name: 'Волнистое' }, { id: 'double', name: 'Двойное' },
  { id: 'dotted', name: 'Точечное' }, { id: 'dashed', name: 'Пунктир' }, { id: 'pencil', name: 'Карандашное' },
  { id: 'thick', name: 'Толстое' }, { id: 'zigzag', name: 'Зигзаг' },
];
export const HIGHLIGHTS = [
  { id: 'flat', name: 'Маркер ровный' }, { id: 'wobble', name: 'Маркер неровный' }, { id: 'soft', name: 'Полупрозрачный' },
  { id: 'band', name: 'Полоса снизу' }, { id: 'cloud', name: 'Облачко' }, { id: 'box', name: 'Рамка' }, { id: 'circle', name: 'Обводка' },
];
export const HEADINGS = [
  { lvl: 0, name: 'Обычный текст' }, { lvl: 1, name: 'Заголовок 1' }, { lvl: 2, name: 'Заголовок 2' },
  { lvl: 3, name: 'Заголовок 3' }, { lvl: 4, name: 'Заголовок 4' },
];
export const LIST_MARKERS = [
  { id: 'dot', g: '•' }, { id: 'ring', g: '○' }, { id: 'star', g: '★' }, { id: 'heart', g: '♥' }, { id: 'flower', g: '✿' },
  { id: 'arrow', g: '➤' }, { id: 'check', g: '✓' }, { id: 'dash', g: '–' }, { id: 'diamond', g: '◆' }, { id: 'spark', g: '✦' },
  { id: 'note', g: '♪' }, { id: 'sun', g: '☀' }, { id: 'moon', g: '☾' }, { id: 'chk', g: '☐' },
];

// ---------- Санитайзер ----------
const ALLOWED = new Set(['P', 'DIV', 'SPAN', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'BR', 'UL', 'OL', 'LI', 'A', 'H1', 'H2', 'H3', 'H4', 'SUB', 'SUP']);
const STYLE_OK = new Set(['color', 'font-size', 'font-family', 'font-weight', 'font-style', 'text-align', 'line-height', 'letter-spacing', '--uc', '--hc', 'text-decoration', 'text-decoration-line', 'text-indent']);
const ATTR_OK = new Set(['class', 'style', 'href', 'data-h', 'data-mk', 'data-done', 'data-nb', 'data-pg', 'data-ext', 'data-bid', 'data-cont', 'target', 'start']);

export function sanitizeHTML(html) {
  const t = document.createElement('template');
  t.innerHTML = String(html || '');
  const walk = (node) => {
    [...node.childNodes].forEach((c) => {
      if (c.nodeType === 3) return;
      if (c.nodeType !== 1) { c.remove(); return; }
      if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'META', 'SVG', 'IMG', 'VIDEO', 'AUDIO', 'FORM', 'INPUT'].includes(c.nodeName)) { c.remove(); return; }
      walk(c);
      if (!ALLOWED.has(c.nodeName)) { c.replaceWith(...c.childNodes); return; }
      for (const a of [...c.attributes]) {
        if (!ATTR_OK.has(a.name)) { c.removeAttribute(a.name); continue; }
        if (a.name === 'href' && !/^(https?:|mailto:|#)/i.test(a.value.trim())) c.removeAttribute('href');
        if (a.name === 'class') c.setAttribute('class', a.value.split(/\s+/).filter((x) => /^(u-|hl-|lv|w$|lc$)/.test(x)).join(' '));
        if (a.name === 'style') {
          const out = [];
          for (let i = 0; i < c.style.length; i++) { const p = c.style[i]; if (STYLE_OK.has(p)) out.push(`${p}:${c.style.getPropertyValue(p)}`); }
          if (out.length) c.setAttribute('style', out.join(';')); else c.removeAttribute('style');
        }
      }
      if (c.nodeName === 'A') { c.setAttribute('target', '_blank'); }
    });
  };
  walk(t.content);
  const d = document.createElement('div');
  d.append(t.content);
  return d.innerHTML;
}

export function ensureBlocks(root) {
  if (!root.firstChild) { root.innerHTML = '<p><br></p>'; return; }
  const BL = new Set(['P', 'DIV', 'UL', 'OL', 'H1', 'H2', 'H3', 'H4']);
  let run = [];
  const flush = (before) => { if (!run.length) return; const p = document.createElement('p'); root.insertBefore(p, before); run.forEach((n) => p.append(n)); run = []; };
  [...root.childNodes].forEach((n) => { if (n.nodeType === 1 && BL.has(n.nodeName)) flush(n); else run.push(n); });
  flush(null);
  if (!root.firstChild) root.innerHTML = '<p><br></p>';
}

// ---------- Выделение ----------
export function getRange(root) {
  const s = getSelection();
  if (!s || !s.rangeCount) return null;
  const r = s.getRangeAt(0);
  return root.contains(r.commonAncestorContainer) ? r : null;
}
export function setRange(r) { const s = getSelection(); s.removeAllRanges(); s.addRange(r); }

function isBlock(n) { return n.nodeType === 1 && /^(P|DIV|LI|H1|H2|H3|H4|UL|OL)$/.test(n.nodeName); }
export function blockOf(node, root) {
  let n = node.nodeType === 3 ? node.parentNode : node;
  while (n && n !== root) { if (isBlock(n) && n.nodeName !== 'UL' && n.nodeName !== 'OL') return n; n = n.parentNode; }
  return null;
}

function splitBoundaries(range) {
  let { startContainer: sc, startOffset: so, endContainer: ec, endOffset: eo } = range;
  if (ec.nodeType === 3 && eo > 0 && eo < ec.length) { ec.splitText(eo); }
  if (sc.nodeType === 3 && so > 0 && so < sc.length) {
    const n = sc.splitText(so);
    if (sc === ec) { ec = n; eo -= so; }
    sc = n; so = 0;
  }
  const r = document.createRange();
  r.setStart(sc, so); r.setEnd(ec, eo);
  return r;
}

export function textNodesIn(root, range) {
  const r = splitBoundaries(range);
  const out = [];
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = w.nextNode())) {
    if (!n.nodeValue.length) continue;
    if (!r.intersectsNode(n)) continue;
    if (n === r.endContainer && r.endOffset === 0) continue;
    if (n === r.startContainer && r.startOffset >= n.length) continue;
    out.push(n);
  }
  return out;
}

function wrapText(tn) {
  const p = tn.parentNode;
  if (p.nodeName === 'SPAN' && p.childNodes.length === 1) return p;
  const s = document.createElement('span');
  p.insertBefore(s, tn); s.append(tn);
  return s;
}

function sameSpan(a, b) {
  return a.nodeName === 'SPAN' && b.nodeName === 'SPAN' && a.className === b.className && a.getAttribute('style') === b.getAttribute('style');
}
export function cleanup(root) {
  root.querySelectorAll('span').forEach((s) => {
    if (!s.firstChild) { s.remove(); return; }
    if (!s.getAttribute('style') && !s.className) s.replaceWith(...s.childNodes);
  });
  root.querySelectorAll('span').forEach((s) => {
    let nx = s.nextSibling;
    while (nx && nx.nodeType === 1 && sameSpan(s, nx)) { const nn = nx.nextSibling; s.append(...nx.childNodes); nx.remove(); nx = nn; }
  });
}

// Применяет действие к каждому текстовому узлу выделения. fn(span, textNode)
export function applyToRange(root, range, fn) {
  const nodes = textNodesIn(root, range);
  if (!nodes.length) return null;
  const spans = nodes.map((tn) => { const s = wrapText(tn); return [s, tn]; });
  spans.forEach(([s, tn]) => fn(s, tn));
  const first = nodes[0], last = nodes[nodes.length - 1];
  cleanup(root);
  const r = document.createRange();
  r.setStart(first, 0); r.setEnd(last, last.length);
  setRange(r);
  return r;
}

export function setSpanStyle(span, prop, val) {
  if (val === null || val === undefined || val === '') span.style.removeProperty(prop);
  else span.style.setProperty(prop, val);
}

export function setClassFamily(span, prefix, id, vars = {}) {
  [...span.classList].filter((c) => c.startsWith(prefix)).forEach((c) => span.classList.remove(c));
  if (id) span.classList.add(prefix + id);
  Object.entries(vars).forEach(([k, v]) => setSpanStyle(span, k, v));
}

// Проверка: у всех ли выделенных узлов выполнено условие
export function allNodes(root, range, pred) {
  const nodes = textNodesIn(root, range);
  return nodes.length > 0 && nodes.every((tn) => pred(tn.parentElement));
}

// ---------- Операции ----------
export function toggleBold(root, range) {
  const isB = allNodes(root, range, (el) => parseInt(getComputedStyle(el).fontWeight, 10) >= 600);
  return applyToRange(root, range, (s) => setSpanStyle(s, 'font-weight', isB ? '400' : '700'));
}
export function toggleItalic(root, range) {
  const isI = allNodes(root, range, (el) => getComputedStyle(el).fontStyle === 'italic');
  return applyToRange(root, range, (s) => setSpanStyle(s, 'font-style', isI ? 'normal' : 'italic'));
}
export function toggleStrike(root, range) {
  const has = allNodes(root, range, (el) => !!el.closest('.u-strike'));
  return applyToRange(root, range, (s) => { s.classList.toggle('u-strike', !has); });
}
export function setColor(root, range, color) { return applyToRange(root, range, (s) => setSpanStyle(s, 'color', color)); }
export function setFontSize(root, range, em) { return applyToRange(root, range, (s) => setSpanStyle(s, 'font-size', em ? em + 'em' : null)); }
export function setFont(root, range, family) { return applyToRange(root, range, (s) => setSpanStyle(s, 'font-family', family)); }
export function setUnderline(root, range, id, color) {
  return applyToRange(root, range, (s) => {
    [...s.classList].filter((c) => c.startsWith('u-') && c !== 'u-strike').forEach((c) => s.classList.remove(c));
    if (id) { s.classList.add('u-' + id); setSpanStyle(s, '--uc', color || null); } else setSpanStyle(s, '--uc', null);
  });
}
export function setHighlight(root, range, id, color) {
  return applyToRange(root, range, (s) => {
    [...s.classList].filter((c) => c.startsWith('hl-')).forEach((c) => s.classList.remove(c));
    if (id) { s.classList.add('hl-' + id); setSpanStyle(s, '--hc', color || null); } else setSpanStyle(s, '--hc', null);
  });
}
export function setLetterSpacing(root, range, em) { return applyToRange(root, range, (s) => setSpanStyle(s, 'letter-spacing', em ? em + 'em' : null)); }

export function blocksInRange(root, range) {
  const set = new Set();
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n; let any = false;
  while ((n = w.nextNode())) {
    if (!range.intersectsNode(n)) continue;
    any = true;
    const b = blockOf(n, root); if (b) set.add(b);
  }
  if (!any) { const b = blockOf(range.startContainer, root); if (b) set.add(b); }
  // пустые строки
  root.querySelectorAll('p,div,li,h1,h2,h3,h4').forEach((b) => { if (!b.textContent && range.intersectsNode(b)) set.add(b); });
  return [...set];
}
export function setHeading(root, range, lvl) {
  blocksInRange(root, range).forEach((b) => { if (lvl) b.setAttribute('data-h', String(lvl)); else b.removeAttribute('data-h'); });
}
export function setAlign(root, range, a) {
  blocksInRange(root, range).forEach((b) => { b.style.textAlign = a || ''; if (!b.getAttribute('style')) b.removeAttribute('style'); });
}

export function toggleList(root, range, ordered, marker) {
  const sel = getSelection();
  const r0 = range || (sel.rangeCount ? sel.getRangeAt(0) : null); if (!r0) return;
  const keep = [r0.startContainer, r0.startOffset, r0.endContainer, r0.endOffset];
  const LEAFS = 'p,div,li,h1,h2,h3,h4';
  // текст прямо в корне — обернуть в абзац
  if ([...root.childNodes].some((n) => n.nodeType === 3 && n.data.trim() || (n.nodeType === 1 && !n.matches(LEAFS + ',ul,ol')))) {
    const p = document.createElement('p'); [...root.childNodes].forEach((n) => { if (n.nodeType === 1 && n.matches(LEAFS + ',ul,ol')) return; p.append(n); }); root.prepend(p);
  }
  let blocks = [...root.querySelectorAll(LEAFS)].filter((b) => !b.querySelector(LEAFS) && r0.intersectsNode(b));
  if (!blocks.length) { const b = [...root.querySelectorAll(LEAFS)].pop(); if (b) blocks = [b]; else return; }
  const tag = ordered ? 'OL' : 'UL'; const mk = ordered ? null : (marker || 'dot');
  const sameKind = (l) => l && l.nodeName === tag && (ordered || (l.getAttribute('data-mk') || 'dot') === mk);
  const moveKids = (from, to) => { while (from.firstChild) to.append(from.firstChild); };
  const repl = new Map();
  if (blocks.every((b) => b.nodeName === 'LI' && sameKind(b.parentElement))) {
    // повторное нажатие — убрать список
    blocks.forEach((li) => {
      const list = li.parentElement; const p = document.createElement('p'); moveKids(li, p);
      if (li.dataset.bid) p.dataset.bid = li.dataset.bid;
      const after = list.cloneNode(false); while (li.nextSibling) after.append(li.nextSibling);
      repl.set(li, p); li.remove(); list.after(p); if (after.childNodes.length) p.after(after); if (!list.children.length) list.remove();
    });
  } else {
    const lists = new Set();
    blocks.forEach((b) => {
      if (b.nodeName === 'LI') { lists.add(b.parentElement); return; }
      const li = document.createElement('li'); moveKids(b, li); if (!li.firstChild) li.append(document.createElement('br'));
      if (b.dataset.bid) li.dataset.bid = b.dataset.bid; repl.set(b, li);
      const prev = b.previousElementSibling;
      if (prev && sameKind(prev) && prev.dataset.newList) prev.append(li);
      else { const l = document.createElement(tag); if (mk) l.setAttribute('data-mk', mk); l.dataset.newList = '1'; l.append(li); b.before(l); }
      b.remove();
    });
    lists.forEach((l) => {
      if (!l.isConnected) return;
      if (l.nodeName !== tag) { const n = document.createElement(tag); [...l.attributes].forEach((a) => n.setAttribute(a.name, a.value)); moveKids(l, n); l.replaceWith(n); l = n; }
      if (mk) l.setAttribute('data-mk', mk); else l.removeAttribute('data-mk');
    });
    root.querySelectorAll('[data-new-list]').forEach((l) => l.removeAttribute('data-new-list'));
  }
  keep[0] = repl.get(keep[0]) || keep[0]; keep[2] = repl.get(keep[2]) || keep[2];
  try { const r = document.createRange(); r.setStart(keep[0], Math.min(keep[1], keep[0].length ?? keep[0].childNodes.length)); r.setEnd(keep[2], Math.min(keep[3], keep[2].length ?? keep[2].childNodes.length)); sel.removeAllRanges(); sel.addRange(r); } catch (e) { /* курсор останется где был */ }
}

export function clearFormat(root, range) {
  if (range.collapsed) return;
  const frag = range.extractContents();
  const strip = (n) => {
    [...n.childNodes].forEach((c) => {
      if (c.nodeType !== 1) return;
      strip(c);
      if (/^(SPAN|B|I|U|S|A|FONT|STRONG|EM|STRIKE|SUB|SUP)$/.test(c.nodeName)) c.replaceWith(...c.childNodes);
    });
  };
  strip(frag);
  range.insertNode(frag);
  cleanup(root);
}

export function makeLink(root, range, data) {
  return applyToRange(root, range, (s, tn) => {
    const a = document.createElement('a');
    if (data.nb) { a.setAttribute('data-nb', data.nb); if (data.pg) a.setAttribute('data-pg', data.pg); a.setAttribute('href', '#'); }
    else { a.setAttribute('href', data.url); a.setAttribute('data-ext', '1'); a.setAttribute('target', '_blank'); }
    s.replaceWith(a); a.append(tn);
  });
}
export function removeLink(root, range) {
  const nodes = textNodesIn(root, range);
  nodes.forEach((tn) => { const a = tn.parentElement.closest('a'); if (a) a.replaceWith(...a.childNodes); });
}

export function insertText(text) { document.execCommand('insertText', false, text); }

export function queryFormat(root, range) {
  if (!range) return {};
  const node = range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer;
  if (!node) return {};
  const cs = getComputedStyle(node.nodeType === 1 ? node : root);
  const b = blockOf(range.startContainer, root);
  return {
    bold: parseInt(cs.fontWeight, 10) >= 600, italic: cs.fontStyle === 'italic', color: cs.color, size: parseFloat(cs.fontSize),
    heading: b && b.getAttribute('data-h') ? +b.getAttribute('data-h') : 0, align: b ? getComputedStyle(b).textAlign : 'left',
  };
}

// ---------- «Живость» почерка ----------
export function livelyHTML(html, seed = 1, amp = 1, connFont = null) {
  const d = document.createElement('div');
  d.innerHTML = html;
  const rnd = rng(seed);
  const tw = document.createTreeWalker(d, NodeFilter.SHOW_TEXT);
  const nodes = []; let n;
  while ((n = tw.nextNode())) nodes.push(n);
  const letter = /[A-Za-zА-Яа-яЁё]/;
  nodes.forEach((tn) => {
    const parts = tn.nodeValue.split(/(\s+)/);
    const frag = document.createDocumentFragment();
    parts.forEach((p) => {
      if (!p) return;
      if (/^\s+$/.test(p)) { frag.append(document.createTextNode(p)); return; }
      const w = document.createElement('span'); w.className = 'w';
      let prev = '';
      [...p].forEach((ch) => {
        const c = document.createElement('span'); c.className = 'lc';
        const rot = (rnd() - 0.5) * 3.2 * amp, dy = (rnd() - 0.5) * 0.1 * amp, sc = 1 + (rnd() - 0.5) * 0.08 * amp;
        c.style.transform = `translateY(${dy.toFixed(3)}em) rotate(${rot.toFixed(2)}deg) scale(${sc.toFixed(3)})`;
        if (connFont && letter.test(ch) && letter.test(prev)) c.style.fontFamily = connFont;
        c.textContent = ch; w.append(c); prev = ch;
      });
      frag.append(w);
    });
    tn.replaceWith(frag);
  });
  return d.innerHTML;
}

export const plain = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d.textContent; };
export const textToHTML = (t) => t.split('\n').map((l) => `<p>${escapeHtml(l) || '<br>'}</p>`).join('');
