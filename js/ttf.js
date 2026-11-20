// Генератор TrueType-шрифта из штрихов (без внешних библиотек)
const UPM = 1000;

// ---- Геометрия: штрих → набор замкнутых контуров по часовой стрелке ----
function area(c) { let s = 0; for (let i = 0; i < c.length; i++) { const a = c[i], b = c[(i + 1) % c.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; }
const cw = (c) => (area(c) > 0 ? c.slice().reverse() : c); // в системе y вверх по часовой — отрицательная площадь

function circle(cx, cy, r, n = 12) {
  const c = []; for (let i = 0; i < n; i++) { const a = -(i / n) * Math.PI * 2; c.push([Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r)]); }
  return c;
}
function segQuad(a, b, r) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); if (l < 0.5) return null;
  const nx = (-dy / l) * r, ny = (dx / l) * r;
  return cw([[Math.round(a[0] + nx), Math.round(a[1] + ny)], [Math.round(b[0] + nx), Math.round(b[1] + ny)], [Math.round(b[0] - nx), Math.round(b[1] - ny)], [Math.round(a[0] - nx), Math.round(a[1] - ny)]]);
}
// pts: [[x,y],...] в единицах шрифта (y вверх)
export function strokeContours(pts, width) {
  const r = width / 2; const out = [];
  if (pts.length === 1) return [circle(pts[0][0], pts[0][1], r, 14)];
  // упрощение: пропускаем слишком близкие точки
  const P = [pts[0]]; for (let i = 1; i < pts.length; i++) { const l = P[P.length - 1]; if (Math.hypot(pts[i][0] - l[0], pts[i][1] - l[1]) >= r * 0.45 || i === pts.length - 1) P.push(pts[i]); }
  for (let i = 0; i < P.length - 1; i++) { const q = segQuad(P[i], P[i + 1], r); if (q) out.push(q); }
  P.forEach((p, i) => { if (i === 0 || i === P.length - 1 || true) out.push(circle(p[0], p[1], r, 10)); });
  return out;
}

// ---- Двоичная запись ----
class W {
  constructor() { this.a = []; }
  u8(v) { this.a.push(v & 255); } u16(v) { this.a.push((v >> 8) & 255, v & 255); } i16(v) { this.u16(v < 0 ? v + 65536 : v); }
  u32(v) { this.a.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255); }
  tag(s) { for (const ch of s) this.u8(ch.charCodeAt(0)); }
  bytes(b) { for (const x of b) this.a.push(x); }
  get length() { return this.a.length; }
  pad4() { while (this.a.length % 4) this.a.push(0); }
}
function checksum(arr) { let s = 0; const n = arr.length; for (let i = 0; i < n; i += 4) s = (s + (((arr[i] || 0) << 24) | ((arr[i + 1] || 0) << 16) | ((arr[i + 2] || 0) << 8) | (arr[i + 3] || 0))) >>> 0; return s >>> 0; }

function glyphData(contours) {
  const w = new W(); if (!contours.length) return [];
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; let n = 0;
  contours.forEach((c) => c.forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); n++; }));
  w.i16(contours.length); w.i16(x0); w.i16(y0); w.i16(x1); w.i16(y1);
  let e = -1; contours.forEach((c) => { e += c.length; w.u16(e); });
  w.u16(0);
  for (let i = 0; i < n; i++) w.u8(1);
  let px = 0; contours.forEach((c) => c.forEach(([x]) => { w.i16(x - px); px = x; }));
  let py = 0; contours.forEach((c) => c.forEach(([, y]) => { w.i16(y - py); py = y; }));
  return w.a;
}

const utf16 = (s) => { const w = new W(); for (const ch of s) w.u16(ch.charCodeAt(0)); return w.a; };

// glyphs: [{ code, adv, contours }]; возвращает Uint8Array
export function buildTTF({ family = 'KF Font', glyphs, ascent = 820, descent = -260 }) {
  const list = [{ code: null, adv: 500, contours: [cw([[60, 0], [440, 0], [440, 700], [60, 700]]), cw([[100, 40], [100, 660], [400, 660], [400, 40]]).reverse().reverse()] }, ...glyphs.slice().sort((a, b) => a.code - b.code)];
  // .notdef: рамка (внутренний контур против часовой)
  list[0].contours = [cw([[60, 0], [440, 0], [440, 700], [60, 700]]), cw([[100, 40], [100, 660], [400, 660], [400, 40]]).slice().reverse().reverse()];
  list[0].contours[1] = list[0].contours[1].slice().reverse(); if (area(list[0].contours[1]) < 0) list[0].contours[1].reverse();
  const N = list.length;
  // glyf / loca
  const glyf = new W(); const loca = [0];
  const bbox = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
  list.forEach((g) => {
    const d = glyphData(g.contours); glyf.bytes(d); glyf.pad4(); loca.push(glyf.length);
    g.contours.forEach((c) => c.forEach(([x, y]) => { bbox.x0 = Math.min(bbox.x0, x); bbox.x1 = Math.max(bbox.x1, x); bbox.y0 = Math.min(bbox.y0, y); bbox.y1 = Math.max(bbox.y1, y); }));
  });
  if (bbox.x0 > bbox.x1) Object.assign(bbox, { x0: 0, y0: 0, x1: 500, y1: 700 });
  const locaW = new W(); loca.forEach((v) => locaW.u32(v));
  // hmtx
  const hmtx = new W(); list.forEach((g) => { hmtx.u16(Math.max(0, Math.round(g.adv))); let lsb = 0; if (g.contours.length) lsb = Math.min(...g.contours.flat().map((p) => p[0])); hmtx.i16(lsb); });
  // cmap format 4
  const codes = list.slice(1).map((g, i) => ({ c: g.code, id: i + 1 })).filter((x) => x.c < 0xffff);
  const segs = []; codes.forEach((x) => { const l = segs[segs.length - 1]; if (l && x.c === l.end + 1 && x.id === l.endId + 1) { l.end = x.c; l.endId = x.id; } else segs.push({ start: x.c, end: x.c, startId: x.id, endId: x.id }); });
  segs.push({ start: 0xffff, end: 0xffff, startId: 0, endId: 0, last: true });
  const sc = segs.length; const cm = new W();
  cm.u16(0); cm.u16(1); cm.u16(3); cm.u16(1); cm.u32(12);
  const len = 16 + sc * 8; cm.u16(4); cm.u16(len); cm.u16(0); cm.u16(sc * 2);
  let sr = 1, es = 0; while (sr * 2 <= sc) { sr *= 2; es++; }
  cm.u16(sr * 2); cm.u16(es); cm.u16(sc * 2 - sr * 2);
  segs.forEach((s) => cm.u16(s.end)); cm.u16(0); segs.forEach((s) => cm.u16(s.start));
  segs.forEach((s) => cm.u16(s.last ? 1 : (s.startId - s.start) & 0xffff)); segs.forEach(() => cm.u16(0));
  // head
  const head = new W(); head.u32(0x00010000); head.u32(0x00010000); head.u32(0); head.u32(0x5f0f3cf5); head.u16(0x000b); head.u16(UPM);
  const ts = Math.floor(Date.now() / 1000) + 2082844800; head.u32(0); head.u32(ts); head.u32(0); head.u32(ts); head.i16(bbox.x0); head.i16(bbox.y0); head.i16(bbox.x1); head.i16(bbox.y1);
  head.u16(0); head.u16(8); head.i16(2); head.i16(1); head.i16(0);
  // hhea
  const hhea = new W(); hhea.u32(0x00010000); hhea.i16(ascent); hhea.i16(descent); hhea.i16(0); hhea.u16(Math.max(...list.map((g) => g.adv))); hhea.i16(bbox.x0); hhea.i16(0); hhea.i16(bbox.x1);
  hhea.i16(1); hhea.i16(0); hhea.i16(0); hhea.i16(0); hhea.i16(0); hhea.i16(0); hhea.i16(0); hhea.i16(0); hhea.u16(N);
  // maxp
  const maxPts = Math.max(...list.map((g) => g.contours.reduce((s, c) => s + c.length, 0))), maxC = Math.max(...list.map((g) => g.contours.length));
  const maxp = new W(); maxp.u32(0x00010000); maxp.u16(N); maxp.u16(maxPts); maxp.u16(maxC); maxp.u16(0); maxp.u16(0); maxp.u16(1); maxp.u16(0); maxp.u16(0); maxp.u16(0); maxp.u16(0); maxp.u16(0); maxp.u16(0); maxp.u16(0); maxp.u16(0);
  // OS/2 (v4)
  const os2 = new W(); os2.u16(4); os2.i16(500); os2.u16(400); os2.u16(5); os2.u16(0); for (let i = 0; i < 10; i++) os2.i16(0);
  os2.i16(0); os2.i16(0); for (let i = 0; i < 10; i++) os2.u8(0);
  os2.u32(1); os2.u32(0); os2.u32(0); os2.u32(0); os2.tag('KFNT'); os2.u16(0x40); os2.u16(codes.length ? codes[0].c : 32); os2.u16(0xfffe);
  os2.i16(ascent); os2.i16(descent); os2.i16(0); os2.u16(ascent + 100); os2.u16(-descent + 100); os2.u32(1); os2.u32(0); os2.i16(480); os2.i16(700); os2.u16(0); os2.u16(32); os2.u16(0xffff);
  // name
  const names = [[1, family], [2, 'Regular'], [3, family + ' 1.0'], [4, family], [5, 'Version 1.0'], [6, family.replace(/\s+/g, '-')]];
  const nm = new W(); nm.u16(0); nm.u16(names.length); nm.u16(6 + names.length * 12);
  let off = 0; const strs = names.map(([, s]) => utf16(s));
  names.forEach(([id], i) => { nm.u16(3); nm.u16(1); nm.u16(0x409); nm.u16(id); nm.u16(strs[i].length); nm.u16(off); off += strs[i].length; });
  strs.forEach((s) => nm.bytes(s));
  // post v3
  const post = new W(); post.u32(0x00030000); post.u32(0); post.i16(-100); post.i16(50); post.u32(0); post.u32(0); post.u32(0); post.u32(0); post.u32(0);

  const tables = { 'OS/2': os2.a, cmap: cm.a, glyf: glyf.a, head: head.a, hhea: hhea.a, hmtx: hmtx.a, loca: locaW.a, maxp: maxp.a, name: nm.a, post: post.a };
  const tags = Object.keys(tables).sort();
  const out = new W(); out.u32(0x00010000); out.u16(tags.length);
  let p2 = 1, lg = 0; while (p2 * 2 <= tags.length) { p2 *= 2; lg++; } out.u16(p2 * 16); out.u16(lg); out.u16(tags.length * 16 - p2 * 16);
  let pos = 12 + tags.length * 16; const offs = {};
  tags.forEach((t) => { const d = tables[t]; offs[t] = pos; out.tag(t); out.u32(checksum(d)); out.u32(pos); out.u32(d.length); pos += (d.length + 3) & ~3; });
  tags.forEach((t) => { out.bytes(tables[t]); out.pad4(); });
  const bytes = Uint8Array.from(out.a);
  // checkSumAdjustment
  const adj = (0xb1b0afba - checksum(bytes)) >>> 0; const o = offs.head + 8;
  bytes[o] = adj >>> 24; bytes[o + 1] = (adj >>> 16) & 255; bytes[o + 2] = (adj >>> 8) & 255; bytes[o + 3] = adj & 255;
  return bytes;
}

// Собрать глыфы шрифта из записей редактора.
// font.glyphs: { 'а': { a: [stroke...], c: [stroke...] } }, stroke = [[x,y],...] в единицах (x вправо 0..W, y вверх, 0 = базовая линия)
export function glyphsFromFont(font, variant) {
  const t = font.thickness || 56; const out = [];
  Object.entries(font.glyphs || {}).forEach(([ch, v]) => {
    const strokes = (variant === 'c' ? (v.c && v.c.length ? v.c : v.a) : v.a) || [];
    if (!strokes.length) return;
    const all = strokes.flat(); let x0 = Math.min(...all.map((p) => p[0])), x1 = Math.max(...all.map((p) => p[0]));
    const conn = variant === 'c' && v.c && v.c.length;
    const shift = conn ? -Math.min(x0, 0) * 0 : 0;
    const left = conn ? 0 : 40 - x0;     // отдельная буква: боковой отступ; соединяемая — как нарисована (начало у левого края)
    const contours = strokes.flatMap((s) => strokeContours(s.map(([x, y]) => [Math.round(x + left + shift), Math.round(y)]), t));
    const adv = Math.round(x1 + left + (conn ? t / 2 : 40 + t / 2));
    out.push({ code: ch.codePointAt(0), adv: Math.max(adv, 120), contours });
  });
  if (!out.find((g) => g.code === 32)) out.push({ code: 32, adv: font.space || 260, contours: [] });
  return out;
}
