// 画面づくりの小道具

// 要素を作る。文字は必ずテキストとして入れる（HTMLとして解釈しない）
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') Object.entries(v).forEach(([n, x]) => el.style.setProperty(n, x));
    else if (k === 'value' || k === 'checked') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

export const btn = (label, onclick, cls = '', props = {}) =>
  h('button', { type: 'button', class: `btn ${cls}`, onclick, ...props }, label);

// 絵の部品（線画）
const ICONS = {
  home: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12M3 6l1.2 1.2L6.5 5M3 12l1.2 1.2 2.3-2.2M3 18l1.2 1.2 2.3-2.2"/>',
  dream: '<path d="M7 16a4.5 4.5 0 0 1-.6-8.9A6 6 0 0 1 17.6 7 4.5 4.5 0 0 1 17 16z"/><circle cx="8" cy="19.5" r="1.3"/><circle cx="4.5" cy="22" r=".6"/>',
  record: '<path d="M4 4h13v16H6a2 2 0 0 1-2-2zM17 9h3v9a2 2 0 0 1-2 2M7.5 8h6M7.5 12h6M7.5 16h4"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
};
export function icon(name) {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24">${ICONS[name]}</svg>`;
  return t.content.firstChild;
}

let toastTimer;
export function toast(message) {
  let box = document.getElementById('toast');
  // 開いているシートの上にも見えるように、いちばん手前へ置く
  const top = [...document.querySelectorAll('dialog[open]')].pop() || document.body;
  if (box.parentElement !== top) top.append(box);
  box.textContent = message;
  box.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove('show'), 3200);
}

// 下から出るシート。build(close) が中身を返す
export function openSheet(title, build, { cls = 'sheet', onclose } = {}) {
  const dlg = h('dialog', { class: cls, 'aria-label': title });
  const close = () => dlg.close();
  dlg.addEventListener('close', () => {
    const box = document.getElementById('toast');
    if (dlg.contains(box)) document.body.append(box);
    dlg.remove();
    onclose?.();
  });
  dlg.append(...[build(close)].flat());
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}

export function ask(message, okLabel, { danger = false } = {}) {
  return new Promise((resolve) => {
    let answer = false;
    openSheet('確認', (close) => [
      h('p', { class: 'ask' }, message),
      h('div', { class: 'row' },
        btn('やめておく', close, 'ghost'),
        btn(okLabel, () => { answer = true; close(); }, danger ? 'danger' : 'primary')),
    ], { onclose: () => resolve(answer) });
  });
}

let motionOff = false;
export function setMotion(mode) {
  motionOff = mode === 'off';
  document.documentElement.classList.toggle('still', motionOff);
}
const reduced = () => motionOff || matchMedia('(prefers-reduced-motion: reduce)').matches;

export function confetti(host, colors) {
  if (reduced()) return;
  const cv = h('canvas', { class: 'confetti', 'aria-hidden': 'true' });
  host.append(cv);
  const w = (cv.width = innerWidth);
  const hh = (cv.height = innerHeight);
  const g = cv.getContext('2d');
  const bits = Array.from({ length: 110 }, () => ({
    x: Math.random() * w, y: -Math.random() * hh * 0.7, s: 5 + Math.random() * 7,
    vy: 2.5 + Math.random() * 3.5, vx: -1 + Math.random() * 2, r: Math.random() * 6,
    c: colors[Math.floor(Math.random() * colors.length)],
  }));
  const start = performance.now();
  (function frame(t) {
    if (!cv.isConnected) return;
    if (t - start > 4500) { cv.remove(); return; }
    g.clearRect(0, 0, w, hh);
    for (const b of bits) {
      b.x += b.vx; b.y += b.vy; b.r += 0.1;
      g.save();
      g.translate(b.x, b.y);
      g.rotate(b.r);
      g.fillStyle = b.c;
      g.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2);
      g.restore();
    }
    requestAnimationFrame(frame);
  })(start);
}
