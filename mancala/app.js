// Mancala's board. Rooms, turns and records come from shared/match.js.
(() => {
'use strict';
const { $, el, toast } = VS, M = window.Mancala, COLORS = ['#7d6eff', '#f7517f', '#1fbf8a', '#f2a33a', '#3aa9ee'];
const pitEls = [];
let m = null, view = null;   // view is what is on the board: { board, pits: [stone elements per cell] }

// ---------- board and stones ----------
function buildBoard() {
  const t = m.table;
  for (let i = 0; i < 14; i++) {
    const store = i % 7 === 6, r = (i - m.seat() * 7 + 14) % 14;
    const p = el(store ? 'div' : 'button', 'pit' + (store ? ' store' : '') + (r > 6 ? ' top' : ''), el('span', 'n', '0'));
    const set = (k, v) => p.style.setProperty(k, v);
    if (store) { set('--lc', r === 6 ? 8 : 1); set('--lr', '1 / 3'); set('--pc', '1 / 3'); set('--pr', r === 6 ? 8 : 1); p.setAttribute('role', 'img'); }
    else {
      set('--lc', r < 6 ? r + 2 : 14 - r); set('--lr', r < 6 ? 2 : 1); set('--pc', r < 6 ? 1 : 2); set('--pr', r < 6 ? r + 2 : 14 - r);
      p.type = 'button'; p.onclick = () => { if (M.owns(m.seat(), i)) m.move(i); };
      p.onpointerenter = p.onfocus = () => preview(i); p.onpointerleave = p.onblur = () => preview(null);
    }
    pitEls.push(p); t.append(p);
  }
}
// Where stone k of n rests inside a cell, as a transform.
function spot(i, k, n) {
  const p = pitEls[i], store = i % 7 === 6, rx = p.offsetWidth / 2, ry = p.offsetHeight / 2;
  const d = Math.sqrt((k + .5) / Math.max(n, store ? 10 : 5)) * (store ? .66 : .56), a = k * 2.4 + i;
  return `translate(${(p.offsetLeft + rx + Math.cos(a) * d * rx).toFixed(1)}px, ${(p.offsetTop + ry + Math.sin(a) * d * ry).toFixed(1)}px)`;
}
function settle(i) { const s = view.pits[i]; s.forEach((e, k) => { e.style.transform = spot(i, k, s.length); }); label(i); }
function label(i) {
  const n = view.pits[i].length, p = pitEls[i], s = i < 7 ? 0 : 1; p.firstChild.textContent = n;
  const owner = m.playing() && s === m.seat() ? 'Your' : `${m.nameOf(s)}’s`;
  p.setAttribute('aria-label', `${owner} ${i % 7 === 6 ? 'store' : 'pit ' + (i % 7 + 1)}, ${n} stones`);
}
function layout() {
  if (!view || !pitEls[0].offsetWidth) return;
  m.table.style.setProperty('--s', Math.round(Math.min(pitEls[0].offsetWidth * .28, pitEls[0].offsetHeight * .36)) + 'px');
  for (let i = 0; i < 14; i++) settle(i);
}
// Put the board straight to a position, reusing the 48 stones.
function snap(s) {
  const layer = $('#stones'), pool = view ? view.pits.flat() : [];
  if (!view) { layer.className = 'cold'; requestAnimationFrame(() => requestAnimationFrame(() => { layer.className = ''; })); }   // first paint: no slide-in
  while (pool.length < 48) { const e = el('div', 'stone'); e.style.setProperty('--c', COLORS[pool.length * 7 % 5]); layer.append(e); pool.push(e); }
  view = { board: s.state.board.slice(), pits: s.state.board.map(n => pool.splice(0, n)) };
  layout();
}
function hop(e, to, ms, delay, lift) {
  const from = e.style.transform, xy = t => t.match(/-?[\d.]+/g).map(Number), a = xy(from), b = xy(to);
  e.style.transition = 'none'; e.style.transform = to; e.style.zIndex = 5;
  e.animate([{ transform: from + ' scale(1)' }, { transform: `translate(${(a[0] + b[0]) / 2}px, ${(a[1] + b[1]) / 2 - lift}px) scale(1.4)`, offset: .5 }, { transform: to + ' scale(1)' }],
    { duration: ms, delay, easing: 'cubic-bezier(.35,.1,.4,1)', fill: 'backwards' });
  return m.wait(ms + delay).then(() => { e.style.transition = ''; e.style.zIndex = ''; });
}
async function gather(cells, store, ms) {
  const moving = cells.flatMap(c => view.pits[c].splice(0)), s = view.pits[store], base = s.length;
  cells.forEach(label);
  await Promise.all(moving.map((e, k) => hop(e, spot(store, base + k, base + moving.length), ms, k * 45, 46).then(() => VS.click(k + 3))));
  s.push(...moving); settle(store);
}
async function sow(pit, by) {
  const r = M.play(view.board, by, pit);
  if (!r) return false;
  preview(null); mark(null);
  const hand = view.pits[pit].splice(0), mine = m.playing() && by === m.seat(); label(pit);
  await Promise.all(r.path.map(async (c, k) => {
    const at = view.pits[c].length + r.path.slice(0, k).filter(x => x === c).length;
    await hop(hand[k], spot(c, at, at + 1), 330, k * 125, 52);
    view.pits[c].push(hand[k]); settle(c); VS.click(k);
  }));
  mark(r.path[r.path.length - 1]);
  if (r.capture) {
    await m.wait(160);
    toast(`${mine ? 'You' : m.nameOf(by)} stole ${r.capture.n - 1}${mine ? '!' : ''}`);
    await gather(r.capture.from, M.store(by), 420);
  }
  if (r.over) { await m.wait(220); await Promise.all([0, 1].map(s => gather(r.swept.filter(c => M.owns(s, c)), M.store(s), 480))); }
  else if (r.next === by && mine) toast('In your store — go again');
  view.board = r.board;
  return true;
}
function mark(i) { pitEls.forEach((p, k) => p.classList.toggle('last', k === i)); }
function preview(i) {
  pitEls.forEach(p => p.classList.remove('land'));
  if (i === null || !m.ready() || !M.owns(m.seat(), i) || !view.board[i]) return;
  const r = M.play(view.board, m.seat(), i); pitEls[r.path[r.path.length - 1]].classList.add('land');
}

// ---------- new match: stones tumble off, fresh ones drop in ----------
async function sweep(s) {
  const ghosts = view.pits.flat().map(e => {
    const r = e.getBoundingClientRect(), g = e.cloneNode(); e.style.opacity = 0;
    Object.assign(g.style, { margin: 0, transition: 'none', transform: 'none', width: r.width + 'px', height: r.height + 'px', left: r.left + 'px', top: r.top + 'px' }); m.fx.append(g);
    const dir = r.left + r.width / 2 < innerWidth / 2 ? -1 : 1;
    return { g, t0: Math.random() * 260, x: 0, y: 0, vx: dir * (120 + Math.random() * 520), vy: -(300 + Math.random() * 480) };
  });
  const start = performance.now(); let last = start;
  requestAnimationFrame(function step(now) {
    const dt = Math.min(.034, Math.max(0, now - last) / 1000); last = now; let alive = false;
    for (const o of ghosts) {
      if (o.done) continue;
      alive = true; if (now - start < o.t0) continue;
      o.vy += 2300 * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.g.style.transform = `translate(${o.x}px,${o.y}px)`;
      if (o.y > innerHeight + 100 || now - start > 4000) { o.g.remove(); o.done = true; }
    }
    if (alive) requestAnimationFrame(step);
  });
  await m.wait(520); snap(s); mark(null);
  await Promise.all(view.pits.flatMap((p, i) => p.map((e, k) => {
    const to = e.style.transform, delay = (i % 7) * 55 + k * 40; e.style.opacity = '';
    e.animate([{ transform: to + ' translateY(-260px)', opacity: 0 }, { transform: to + ' translateY(0)', opacity: 1, offset: .7 }, { transform: to + ' translateY(-9px)', opacity: 1, offset: .84 }, { transform: to + ' translateY(0)', opacity: 1 }],
      { duration: 460, delay, fill: 'backwards' });
    return m.wait(460 + delay);
  })));
}

VSMatch({
  id: 'mancala', word: 'MANCALA', tag: 'Scoop, sow and steal. Most stones at the end wins.',
  hint: 'pick one of your glowing pits', ending: 'Counting the last stones…',
  rules: ['Pick one of your pits. Its stones drop one by one around the board, skipping your rival’s store.',
    'Last stone in <b>your store</b>: go again.',
    'Last stone in <b>an empty pit of yours</b>: steal everything in the pit opposite.',
    'When one side runs dry, the other side keeps what is left. Most stones wins.'],
  start: () => ({ board: M.start() }),
  build(x) { m = x; const s = el('div'); s.id = 'stones'; s.setAttribute('aria-hidden', 'true'); m.table.append(s); buildBoard(); },
  snap(_, s) { snap(s); mark(null); },
  play: (_, s, i) => sow(s.moves[i], s.moves[i] < 7 ? 0 : 1),   // a pit belongs to one seat, so it also says who moved
  same: (_, s) => view.board.join() === s.state.board.join(),
  reset: (_, s) => sweep(s),
  local(_, s, pit) { const r = M.play(view.board, m.seat(), pit); return r && { state: { ...s.state, board: r.board }, turn: r.next, over: r.over }; },
  paint(_, ready) {
    pitEls.forEach((p, i) => { if (i % 7 === 6) return; const ok = ready && M.owns(m.seat(), i) && view.board[i] > 0; p.classList.toggle('can', ok); p.setAttribute('aria-disabled', !ok); });
  },
  layout,
  result(_, s) {
    const a = s.state.board[6], z = s.state.board[13], w = s.winner;
    return w === null ? `A tie, ${a} each` : `${m.playing() && w === m.seat() ? 'You win' : m.nameOf(w) + ' wins'} ${Math.max(a, z)}–${Math.min(a, z)}`;
  },
  nums: t => [['Average stones', t.avg], ['Best haul', t.best], ['Biggest win', t.margin == null ? null : '+' + t.margin], ['Won by stealing', t.cap], ['Extra turns', t.extra]],
});
})();
