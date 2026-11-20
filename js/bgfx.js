// Фон приложения: акварельные пятна на акварельной бумаге или собственная картинка
import { THEMES, themeById, currentTheme } from './themes.js';
import { mix } from './util.js';
import * as M from './model.js';
import { assets } from './db.js';

const IMG = (n) => new URL(`../img/${n}.webp`, import.meta.url).href;
const rnd = (seed) => { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };

// Раскладка пятен для темы: детерминированная, чтобы фон не «прыгал»
function layout(t) {
  const r = rnd(17 + THEMES.indexOf(t) * 131);
  const p = t.pal;
  const cols = [p.accent, mix(p.accent, p.deco[0], 0.5), p.deco[1], p.deco[2], mix(p.accent2, p.accent, 0.4), p.deco[4]];
  const spots = [[12, 18, 62], [88, 12, 52], [78, 82, 66], [8, 88, 48], [50, 50, 40], [30, 62, 34]];
  return spots.map(([x, y, sz], i) => ({
    img: 1 + ((i + THEMES.indexOf(t)) % 6), x: x + (r() - 0.5) * 10, y: y + (r() - 0.5) * 10, size: sz * (0.85 + r() * 0.3),
    rot: Math.round(r() * 360), flip: r() > 0.5, color: cols[(i + Math.floor(r() * 3)) % cols.length], op: i === 4 || i === 5 ? 0.55 : 0.85,
  }));
}

let layerEl, paperEl, root;
function ensure() {
  if (root) return;
  root = document.getElementById('bgfx');
  if (!root) { root = document.createElement('div'); root.id = 'bgfx'; document.body.prepend(root); }
  layerEl = document.createElement('div'); layerEl.className = 'bgf-layer';
  paperEl = document.createElement('div'); paperEl.className = 'bgf-paper';
  root.append(layerEl, paperEl);
}

export async function renderBackground() {
  ensure();
  const S = M.settings; const t = themeById(currentTheme.id); const dark = !!t.dark;
  layerEl.replaceChildren(); layerEl.style.backgroundImage = ''; paperEl.style.display = 'none';
  const blur = Math.max(0, +S.bgBlur || 0), op = Math.max(0.05, Math.min(1, (S.bgOpacity ?? 100) / 100));
  layerEl.style.filter = blur ? `blur(${blur}px)` : 'none'; layerEl.style.opacity = String(op);
  document.documentElement.dataset.bgfx = '0';
  if (S.bgMode === 'image' && S.bgImage) {
    const u = await assets.url(S.bgImage);
    if (u) { layerEl.style.backgroundImage = `url("${u}")`; layerEl.classList.add('img'); layerEl.classList.remove('stains'); document.documentElement.dataset.bgfx = '1'; return; }
  }
  layerEl.classList.remove('img');
  if (currentTheme.variant !== 'watercolor') { layerEl.classList.remove('stains'); return; }
  layerEl.classList.add('stains'); document.documentElement.dataset.bgfx = '1';
  layout(t).forEach((s) => {
    const d = document.createElement('div'); d.className = 'stain';
    const m = `url("${IMG('stain' + s.img)}")`;
    Object.assign(d.style, { left: s.x + '%', top: s.y + '%', width: s.size + 'vmax', height: s.size + 'vmax', backgroundColor: s.color, opacity: String(s.op),
      transform: `translate(-50%,-50%) rotate(${s.rot}deg) scaleX(${s.flip ? -1 : 1})`, webkitMaskImage: m, maskImage: m, mixBlendMode: dark ? 'screen' : 'multiply' });
    layerEl.append(d);
  });
  if (S.wcPaper && !dark) { paperEl.style.display = 'block'; paperEl.style.backgroundImage = `url("${IMG('paper')}")`; }
}

window.addEventListener('kf-theme', () => { renderBackground(); });
