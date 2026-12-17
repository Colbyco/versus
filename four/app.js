// Four in a Row's board. Rooms, turns and records come from shared/match.js.
(() => {
'use strict';
const { el } = VS, F = window.Four, cols = [];
let m = null, layer, aim, spot, board = F.start(), discs = {}, hover = null;   // discs: cell -> element

// Discs are placed in units of one cell, so a resize needs no work.
function put(cell, seat) {
  const d = el('div', 'disc s' + seat);
  d.style.left = `calc(var(--c) * ${cell % 7})`; d.style.top = `calc(var(--c) * ${5 - Math.floor(cell / 7)})`;
  layer.append(d); discs[cell] = d; return d;
}
function labels() {
  cols.forEach((b, c) => { const n = [0, 1, 2, 3, 4, 5].filter(r => board[r * 7 + c] !== -1).length; b.setAttribute('aria-label', `Column ${c + 1}, ${n === 6 ? 'full' : n + (n === 1 ? ' disc' : ' discs')}`); });
}
function highlight(line) { for (const c in discs) { discs[c].classList.toggle('win', line.includes(+c)); discs[c].classList.toggle('dim', line.length > 0 && !line.includes(+c)); } }
function snap(s) {
  layer.replaceChildren(); discs = {}; board = s.state.board.slice();
  board.forEach((v, c) => { if (v !== -1) put(c, v); });
  highlight(s.state.line || []); labels();
}
// Falls under gravity from above the board, then bounces twice, a little less each time.
async function drop(s, i) {
  const seat = i % 2 ? 1 - s.first : s.first, r = F.play(board, seat, s.moves[i]);
  if (!r) return false;
  show(null);
  const d = put(r.cell, seat), size = d.offsetHeight, rows = 6 - Math.floor(r.cell / 7) + .2, fall = 150 * Math.sqrt(rows);
  const frames = [{ t: 0, y: -rows, easing: 'cubic-bezier(.33,0,.67,.33)' }, { t: fall, y: 0, easing: 'cubic-bezier(.33,.67,.67,1)' }];
  let t = fall, h = Math.min(.5, rows * .09); const hits = [fall];
  for (let k = 0; k < 2; k++) {
    const up = 150 * Math.sqrt(h); frames.push({ t: t + up, y: -h, easing: 'cubic-bezier(.33,0,.67,.33)' }, { t: t + 2 * up, y: 0, easing: 'cubic-bezier(.33,.67,.67,1)' });
    t += 2 * up; hits.push(t); h *= .22;
  }
  d.animate(frames.map(f => ({ transform: `translateY(${f.y * size}px)`, offset: Math.min(1, f.t / t), easing: f.easing })), { duration: t });
  VS.click(0); setTimeout(() => VS.click(3), hits[0]); setTimeout(() => VS.click(5), hits[1]);
  await m.wait(t);
  board = r.board; labels();
  if (r.line.length) { highlight(r.line); await m.wait(500); }
  return true;
}
// The floor opens: discs slide out of the bottom of the board, then tumble away.
async function empty(s) {
  highlight([]);
  const size = layer.offsetWidth / 7, box = m.table.getBoundingClientRect(), at = layer.getBoundingClientRect(), start = performance.now(); let last = start;
  const all = Object.entries(discs).map(([cell, d]) => ({ d, col: cell % 7, y0: at.top + (5 - Math.floor(cell / 7)) * size, y: 0, x: 0, vy: 0, vx: 0, a: 0, out: false, t0: Math.abs(cell % 7 - 3) * 60 }));
  discs = {}; board = F.start();
  requestAnimationFrame(function step(now) {
    const dt = Math.min(.034, Math.max(0, now - last) / 1000); last = now; let alive = false;
    for (const o of all) {
      if (o.done) continue;
      alive = true; if (now - start < o.t0) continue;
      o.vy += 2600 * dt; o.y += o.vy * dt; o.x += o.vx * dt; o.a += o.vx * dt * .9;
      if (!o.out && o.y0 + o.y > box.bottom - size * .3) {   // clear of the face: hand over to the page-wide layer
        o.out = true; o.vx = (Math.random() - .5) * 620; o.vy *= .55;
        Object.assign(o.d.style, { left: at.left + o.col * size + 'px', top: o.y0 + 'px', width: size + 'px', height: size + 'px' });
        o.d.style.setProperty('--c', size + 'px'); o.d.style.setProperty('--a', '#6d5cff'); o.d.style.setProperty('--b', '#ff9a3d'); m.fx.append(o.d);
      }
      o.d.style.transform = `translate(${o.x}px,${o.y}px) rotate(${o.a}deg)`;
      if (o.y0 + o.y > innerHeight + 80 || now - start > 4000) { o.d.remove(); o.done = true; }
    }
    if (alive) requestAnimationFrame(step);
  });
  await m.wait(all.length ? 750 : 0); labels();
}
// Ghost disc above the column, and a ring where it would land.
function show(c) {
  hover = c;
  const cell = c !== null && m.ready() ? F.land(board, c) : -1, on = cell >= 0, s = m.seat();
  aim.className = `disc s${s}${on ? ' on' : ''}`; spot.className = `s${s}${on ? ' on' : ''}`;
  if (!on) return;
  aim.style.translate = `calc(var(--c) * ${c}) 0`; spot.style.translate = `calc(var(--c) * ${c}) calc(var(--c) * ${5 - Math.floor(cell / 7)})`;
}

VSMatch({
  id: 'four', word: 'FOUR', tag: 'Drop your discs. First to line up four wins.', hint: 'pick a column', ending: '',
  rules: ['Take turns dropping a disc into one of seven columns. It falls to the lowest free spot.',
    'Line up <b>four of yours</b> across, up or diagonally to win.',
    'If the board fills up first, it is a tie.', 'Whoever went second opens the next match.'],
  start: () => ({ board: F.start(), won: [0, 0], line: [], dir: null }),
  build(x) {
    m = x; layer = el('div', 'area'); layer.id = 'discs'; aim = el('div', 'disc'); aim.id = 'aim'; spot = el('div'); spot.id = 'spot';
    const c = el('div', 'cols');
    for (let i = 0; i < 7; i++) {
      const b = el('button', 'col'); b.type = 'button';
      b.onclick = () => m.move(i);
      b.onpointerenter = e => { if (e.pointerType !== 'touch') show(i); }; b.onpointerleave = () => show(null);
      b.onfocus = () => { if (b.matches(':focus-visible')) show(i); }; b.onblur = () => show(null);
      cols.push(b); c.append(b);
    }
    [layer, aim, spot].forEach(e => e.setAttribute('aria-hidden', 'true'));
    m.table.append(el('div', 'area back'), layer, el('div', 'area face'), el('div', 'frame'), aim, spot, c);
  },
  snap: (_, s) => snap(s),
  play: (_, s, i) => drop(s, i),
  same: (_, s) => board.join() === s.state.board.join(),
  reset: (_, s) => empty(s),
  local(_, s, c) { const r = F.play(board, m.seat(), c); return r && { state: { ...s.state, board: r.board, line: r.line, dir: r.dir }, turn: r.next, over: r.over }; },
  paint(_, ready) {
    cols.forEach((b, c) => { const ok = ready && F.land(board, c) >= 0; b.classList.toggle('can', ok); b.setAttribute('aria-disabled', !ok); });
    show(hover);
  },
  result(_, s) {
    const w = s.winner; if (w === null) return 'Board full — it’s a tie';
    const n = s.state.board.filter(v => v === w).length;
    return `${m.playing() && w === m.seat() ? 'You win' : m.nameOf(w) + ' wins'} in ${n} discs`;
  },
  nums: t => [['Win rate', Math.round(t.w / t.played * 100) + '%'], ['Quickest win', t.fastest == null ? null : t.fastest + ' discs'], ['Won across', t.h], ['Won straight up', t.v], ['Won on a diagonal', t.d]],
});
})();
