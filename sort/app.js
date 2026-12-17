// Color Sort's board. Rooms, rematches and records come from shared/match.js, in its "race" mode.
(() => {
'use strict';
const { $, el, toast, nice } = VS, S = window.Sort, MARKS = 'wv_sort_marks';
const NAMES = { A: 'red', B: 'orange', C: 'yellow', D: 'green', E: 'aqua', F: 'blue', G: 'purple', H: 'pink', I: 'brown', J: 'white' };
// one shape per color, for anyone who cannot tell the colors apart
const SHAPE = { A: 'M12 2l10 19H2z', B: 'M3 3h18v18H3z', C: 'M12 1l3.200 7.300 7.800.7-5.900 5.200 1.800 7.800L12 18l-6.900 4 1.800-7.800L1 9l7.800-.7z', D: 'M12 1l10 11-10 11L2 12z', E: 'M9 2h6v7h7v6h-7v7H9v-7H2V9h7z',
  F: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 6a4 4 0 1 1 0 8 4 4 0 0 1 0-8z', G: 'M2 8h20v8H2z', H: 'M12 22C5 16 1.500 12.500 1.500 8A5.500 5.500 0 0 1 12 5.500 5.500 5.500 0 0 1 22.500 8c0 4.500-3.500 8-10.500 14z', I: 'M2 3h20L12 22z', J: 'M8 2h8v20H8z' };
const tubes = [];
let m = null, start = '', board = [], balls = [], sel = null;   // balls[t]: elements in tube t, from the bottom
let mine = [], saved = 0, dirty = false, saving = false;       // my moves; the version the server last gave them; unsaved changes
let look = 0, replay = 0, shownMoves = [];

const tools = el('div'); tools.id = 'tools';
const me = () => m.state.state.p[m.seat()], other = x => m.state.state.p[x];
const own = () => m.playing() && look === m.seat() && !replay;
const solving = () => own() && !m.state.finished && !S.done(board);
const spot = (t, k) => [`calc(var(--w)*${t % 6} + var(--d)*.12)`, `calc(var(--row)*${Math.floor(t / 6)} + var(--d)*${4.05 - k})`];
function place(b, t, k) { [b.style.left, b.style.top] = spot(t, k); }
function ball(c, t, k) {
  const b = el('div', 'ball ' + c); b.innerHTML = `<i></i><svg viewBox="0 0 24 24"><path d="${SHAPE[c]}"/></svg>`; b.dataset.c = c; place(b, t, k); m.table.append(b); return b;
}
function snap(t) {
  balls.flat().forEach(b => b.remove()); sel = null;
  board = t.slice(); balls = board.map((x, i) => [...x].map((c, k) => ball(c, i, k))); marks();
}
// Moves the top n balls of tube f over to tube g: up, across, down, one just behind the other.
function shift(f, g, n, quick) {
  const d = balls[f][balls[f].length - 1].offsetWidth, fy = Math.floor(f / 6), gy = Math.floor(g / 6);
  const w = d * 1.24, row = d * 5.35, dx = (f % 6 - g % 6) * w;
  for (let i = 0; i < n; i++) {
    const b = balls[f].pop(), k0 = balls[f].length, k1 = balls[g].length, lift = b.classList.contains('up') ? .5 : 0;
    b.classList.remove('up'); balls[g].push(b); place(b, g, k1); b.style.zIndex = 3;
    if (m.still()) continue;
    const y = (r, up) => (r - gy) * row + (k1 - 4.05 + up) * d;       // offset that puts the ball `up` balls down tube row r
    const path = [[dx, y(fy, 4.05 - k0 - lift)], [dx, y(fy, -.15)], [0, y(gy, -.15)], [0, 0]];
    const len = path.map((p, j) => j ? Math.hypot(p[0] - path[j - 1][0], p[1] - path[j - 1][1]) : 0), all = len.reduce((a, b) => a + b) || 1; let at = 0;
    const a = b.animate(path.map((p, j) => ({ transform: `translate(${p[0]}px,${p[1]}px)`, offset: j === 3 ? 1 : (at += len[j]) / all, easing: j === 2 ? 'cubic-bezier(.5,0,.9,.6)' : 'linear' })),
      { duration: (quick ? 150 : 190) + all / d * 16, delay: i * 45, fill: 'backwards', easing: 'cubic-bezier(.35,0,.65,1)' });
    a.onfinish = () => { b.style.zIndex = ''; if (i === n - 1) VS.click(k1 + 2); };
  }
  if (m.still()) VS.click(3);
}
// Slides every ball to its place on another board of the same puzzle.
function morph(t) {
  const pool = {}; balls.flat().forEach(b => { const r = b.getBoundingClientRect(); b.classList.remove('up'); (pool[b.dataset.c] = pool[b.dataset.c] || []).push([b, r]); });
  board = t.slice(); sel = null;
  balls = board.map((x, i) => [...x].map((c, k) => {
    const [b, r] = pool[c].shift(); place(b, i, k);
    if (!m.still()) { const n = b.getBoundingClientRect(); if (n.x !== r.x || n.y !== r.y) b.animate([{ transform: `translate(${r.x - n.x}px,${r.y - n.y}px)` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.3,0,.2,1)' }); }
    return b;
  }));
  marks();
}
// Shows the position after `moves`, animating when it is one step on from or back from what is on the table.
function show(moves) {
  const was = shownMoves, same = k => moves.slice(0, k).every((x, i) => x[0] === was[i][0] && x[1] === was[i][1]), t = S.play(start, moves);
  shownMoves = moves.slice();
  if (moves.length > was.length && moves.length - was.length < 4 && same(was.length)) moves.slice(was.length).forEach(step);
  else if (moves.length === was.length - 1 && same(moves.length)) { const [f, g] = was[was.length - 1]; unselect(); const n = t[f].length - board[f].length; shift(g, f, n, true); board = t; marks(); }
  else if (t.join('/') !== board.join('/')) morph(t);
}
function step([f, g]) { const n = S.count(board, f, g); board = S.pour(board, f, g); shift(f, g, n); sel = null; marks(); }

// ---------- choosing ----------
function unselect() { if (sel !== null) balls[sel].forEach(b => b.classList.remove('up')); sel = null; }
function select(t) { unselect(); sel = t; balls[t].slice(-S.run(board[t])).forEach(b => b.classList.add('up')); VS.click(0); marks(); }
function tap(t) {
  if (!solving()) return;
  if (sel === t) { unselect(); return marks(); }
  if (sel !== null && S.count(board, sel, t)) { mine.push([sel, t]); unselect(); show(mine); return changed(); }
  if (board[t] && !S.full(board[t])) return select(t);
  if (sel !== null || S.full(board[t])) shake(t);
}
function shake(t) { const b = tubes[t]; b.classList.remove('no'); void b.offsetWidth; b.classList.add('no'); }
function undo() { if (!solving() || !mine.length) return; mine.pop(); show(mine); changed(); }
function restart() { if (!solving() || !mine.length) return; mine = []; show(mine); changed(); }

// ---------- saving: one request at a time, always the newest list ----------
function changed() { dirty = true; if (S.done(board)) VS.blip(); m.hint(); paint(); controls(); save(); }
async function save() {
  if (saving || !dirty) return;
  saving = true; let fails = 0, list;
  while (dirty) {
    const match = m.state.match; dirty = false; if (!fails) list = mine.slice();   // after a failure, repeat the same list: the server may already have it
    try { const s = await m.send('wv_sort_play', { p_v: saved, p_moves: list }); saved = s.state.p[m.seat()].v; if (fails) { fails = 0; dirty = mine.join(';') !== list.join(';'); } }
    catch (e) {
      if (m.state.match !== match) break;
      if (/out of sync|bad move|match over/.test(e.message)) { dirty = false; saved = -1; toast('This board changed in another tab'); break; }   // the next state from the server replaces ours
      dirty = true; if (!fails++) toast(nice(e)); await m.wait(Math.min(8000, 1000 * fails));
      if (m.state.match !== match) break;
    }
  }
  saving = false; if (m.state) sync(m, m.state, false);
}
function sync(x, s, fresh) {
  m = x; start = s.state.b;
  if (fresh) {
    const first = !balls.length; replay = 0; look = m.seat(); dirty = false; mine = m.playing() ? me().m.slice() : []; saved = m.playing() ? me().v : 0;
    shownMoves = other(look).m.slice(); const t = S.play(start, shownMoves);
    if (first || m.still()) snap(t); else fill(t);
  } else if (m.playing() && !dirty && !saving && me().v > saved) {   // played on in another tab or device
    saved = me().v; if (me().m.join(';') !== mine.join(';')) mine = me().m.slice();
  }
  if (!replay && look !== m.seat() && !other(look).m) look = m.seat();
  if (!fresh && !replay) show(own() ? mine : other(look).m);
  controls(); marks();
}
// New match: the old balls tumble away and the new ones drop in, tube by tube.
function fill(t) {
  const d = balls.flat()[0].offsetWidth;
  m.tumble(balls.flat().map(b => ({ el: b, wait: Math.random() * 180 })), b => { b.classList.remove('up'); b.getAnimations().forEach(a => a.cancel()); b.style.setProperty('--d', d + 'px'); });
  balls = []; snap(t);
  balls.forEach((col, i) => col.forEach((b, k) => b.animate([{ transform: `translateY(${-d * (6 + k)}px)`, opacity: 0 }, { opacity: 1, offset: .3 }, { transform: 'none' }], { duration: 420, delay: 350 + (i % 6) * 45 + k * 60, fill: 'backwards', easing: 'cubic-bezier(.5,0,.8,.7)' })));
}

// ---------- around the board ----------
function marks() {
  const on = solving();
  tubes.forEach((b, t) => {
    const x = board[t] || '', f = S.full(x), to = on && sel !== null && S.count(board, sel, t) > 0;
    b.className = 'tube' + (b.classList.contains('no') ? ' no' : '') + (f ? ' full' : '') + (sel === t ? ' from' : '') + (to ? ' to' : '') + (on && (to || (x && !f)) ? ' can' : '');
    b.setAttribute('aria-label', `Tube ${t + 1}: ${!x ? 'empty' : f ? 'finished, ' + NAMES[x[0]] : 'from the top, ' + [...x].reverse().map(c => NAMES[c]).join(', ')}${sel === t ? ', picked up' : ''}`);
  });
}
function paint() { const p = $('#plateBot .pts'); if (m.playing()) p.textContent = points(m.seat()); }
function button(text, fn, o = {}) { const b = el('button', 'btn', text); b.type = 'button'; b.onclick = fn; b.disabled = !!o.off; if (o.on != null) b.setAttribute('aria-pressed', o.on); b.dataset.k = text; return b; }
const whose = x => m.playing() && x === m.seat() ? 'Yours' : m.nameOf(x) + '’s';
function controls() {
  const s = m.state, k = [];
  if (own() && !s.finished && !S.done(board)) k.push(button('Undo', undo, { off: !mine.length }), button('Restart', restart, { off: !mine.length }));
  else if (s.players[1]) {
    for (const x of [m.seat(), 1 - m.seat()]) if (other(x).m) k.push(button(whose(x), () => view(x), { on: look === x }));
    if (other(look).m && other(look).done) k.push(replay ? button('Stop', () => view(look)) : button('Replay', again));
  }
  k.push(button('Shapes', () => { const on = !m.table.classList.contains('marks'); m.table.classList.toggle('marks', on); VS.store.set(MARKS, on); controls(); }, { on: m.table.classList.contains('marks') }));
  const key = k.map(b => b.outerHTML).join('');
  if (tools._k === key) return;
  const had = tools.contains(document.activeElement) ? document.activeElement.dataset.k : null;
  tools._k = key; tools.replaceChildren(...k); if (had) (k.find(b => b.dataset.k === had && !b.disabled) || tubes[0]).focus();
}
function view(x) { replay = 0; look = x; shownMoves = other(x).m.slice(); unselect(); morph(S.play(start, shownMoves)); controls(); marks(); }
async function again() {
  const id = replay = Date.now(), list = other(look).m.slice(); controls();
  shownMoves = []; morph(start.split('/')); await m.wait(700);
  for (let i = 1; i <= list.length; i++) { if (replay !== id) return; show(list.slice(0, i)); await m.wait(430); }
  if (replay === id) { replay = 0; sync(m, m.state, false); }
}
const moves = n => `${n} ${n === 1 ? 'move' : 'moves'}`;
const points = x => { const p = other(x); return x === m.seat() && m.playing() && !m.state.finished ? moves(mine.length) : p.m ? moves(p.m.length) : ''; };

VSMatch({
  id: 'sort', word: 'SORT', race: true, tag: 'Same tubes, same colors. Fewest moves wins.',
  solo: () => S.done(board) ? `Sorted in ${moves(mine.length)}. Send your rival the link and see if they can beat it.` : 'Send your rival the link. You can start sorting now; they get the same puzzle.',
  rules: ['Tap a tube to pick up its top color, then tap where it should go.',
    'Colors land on <b>the same color</b> or in <b>an empty tube</b>. Four balls fill a tube, and everything that fits goes over in one move.',
    'Finish when every color has its own tube. <b>Fewest moves wins</b>; there is no clock.',
    'Undo and restart are free: only the moves in your finished solution count. Once it is solved, it is locked in.',
    'You see how many tubes your rival has sorted, but not their board or moves until you finish.'],
  start: () => ({}),
  build(x) {
    m = x; m.table.classList.toggle('marks', VS.store.get(MARKS, false));
    for (let t = 0; t < 12; t++) { const b = el('button', 'tube'); b.type = 'button'; b.style.left = `calc(var(--w)*${t % 6})`; b.style.top = `calc(var(--row)*${Math.floor(t / 6)})`; b.onclick = () => tap(t); b.onanimationend = () => b.classList.remove('no'); tubes.push(b); m.table.append(b); }
    m.table.after(tools);
    document.addEventListener('keydown', e => {
      if (document.querySelector('dialog[open]') || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
      if (e.key === 'Escape' && sel !== null) { unselect(); marks(); }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
    });
  },
  sync,
  paint: () => {},
  points: (_, x) => points(x),
  note: (_, s, x) => { const p = s.state.p[x]; return s.finished ? '' : p.done ? 'Finished' : s.players[x] && !(m.playing() && x === m.seat()) ? `${p.k} of 10 sorted` : ''; },
  status(_, s) {
    const r = m.nameOf(1 - m.seat()), o = other(1 - m.seat());
    if (!m.playing()) return 'Spectating. Both players have the same puzzle.';
    if (S.done(S.play(start, mine) || [])) return `Sorted in ${moves(mine.length)}. ${r} is still going${s.players[1 - m.seat()].online ? '' : ', but away. The match will keep'}.`;
    if (own() && S.stuck(board)) return [el('span', '', el('strong', '', 'No moves left'), ' — undo a few, or restart')];
    return o.done ? `${r} has finished. Take your time: only the number of moves counts.` : 'Sort every color into its own tube, in as few moves as you can';
  },
  news(_, p, s) {
    const a = p.state.p, b = s.state.p;
    if (s.me != null && s.match === p.match && b[s.me].done && !a[s.me].done) return null;   // our own finish
    if (s.finished && !p.finished) return s.ended === 'resigned' ? (s.winner === s.me || s.me == null ? `${m.nameOf(1 - s.winner)} resigned` : null) : 'Both finished';
    for (const x of [0, 1]) if (s.match === p.match && x !== s.me && b[x].done && !a[x].done) return `${m.nameOf(x)} has finished sorting`;
    return null;
  },
  result(_, s) {
    const n = s.state.p.map(p => p.m.length), w = s.winner, par = s.state.par, low = Math.min(...n);
    const best = low === par ? 'That’s the fewest possible.' : `It can be done in ${par}.`;
    return (w === null ? `A tie at ${moves(low)}. ` : `${m.playing() && w === m.seat() ? 'You win' : m.nameOf(w) + ' wins'}, ${n[w]} moves to ${n[1 - w]}. `) + best;
  },
  side: { title: 'The other board', draw(_, s) {
    const x = m.playing() ? 1 - m.seat() : 1, p = s.state.p[x];
    if (!s.players[x]) return [el('p', 'empty', 'Nobody has joined yet.')];
    const pips = el('div', 'pips'); for (let i = 0; i < 10; i++) pips.append(el('i', i < p.k ? 'on' : ''));
    pips.setAttribute('role', 'img'); pips.setAttribute('aria-label', `${p.k} of 10 tubes sorted`);
    if (!p.m) return [pips, el('p', 'empty', `You’ll see ${m.nameOf(x)}’s tubes when you finish yours.`)];
    const g = el('div', 'mini'); p.b.split('/').forEach(t => g.append(el('span', '', ...[...t].map(c => el('i', c))))); g.setAttribute('aria-hidden', 'true');
    return [pips, g];
  } },
  nums: t => [['Win rate', Math.round(t.w / t.played * 100) + '%'], ['Average moves', t.avg], ['Fewest moves', t.best], ['Average over the shortest', t.over == null ? null : '+' + t.over], ['Perfect sorts', t.perfect]],
});
})();
