// Gradient's board. Rooms, rematches and records come from shared/match.js, in its "race" mode: both players unscramble the same board at once.
// A tile is the number of the place where it belongs, counted along the rows from 0; board[place] is the tile sitting there.
// wv_hue_run in db/boards.sql replays the same list of swaps on the server.
(() => {
'use strict';
const { $, el, toast, nice } = VS;
let m = null, W = 6, H = 8, corners = [], pin = '', start = [], board = [], tiles = [], key = '';
let mine = [], saved = 0, dirty = false, saving = false, sel = null, look = 0;   // my swaps; the version the server last gave them; the place picked up; whose board is shown
const tools = el('div'); tools.id = 'tools';

const me = () => m.state.state.p[m.seat()], other = x => m.state.state.p[x];
const run = moves => { const b = start.slice(); for (const [f, g] of moves) [b[f], b[g]] = [b[g], b[f]]; return b; };
const done = b => b.every((t, i) => t === i);
const own = () => m.playing() && look === m.seat();
const solving = () => own() && !m.state.finished && !me().done && !done(board);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// A tile's color: the four corner colors blended by where the tile belongs.
function color(t) {
  const u = (t % W) / (W - 1), v = Math.floor(t / W) / (H - 1);
  return 'rgb(' + [0, 1, 2].map(i => Math.round((corners[0][i] * (1 - u) + corners[1][i] * u) * (1 - v) + (corners[2][i] * (1 - u) + corners[3][i] * u) * v)).join(',') + ')';
}
function build(st) {
  W = st.w; H = st.h; pin = st.pin; start = st.b; corners = st.c.map(h => [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)));
  m.table.style.setProperty('--w', W); m.table.style.setProperty('--h', H); m.table.classList.remove('won');
  tiles = start.map((_, t) => {
    const b = el('button', 'tile' + (pin[t] === '1' ? ' pin' : '')); b.type = 'button'; b.style.background = color(t); b.onclick = () => tap(board.indexOf(t));
    b.onanimationend = () => b.classList.remove('no'); return b;
  });
  m.table.replaceChildren(...tiles);
}
function draw() {
  const can = solving(), won = done(board);
  board.forEach((t, place) => {
    const b = tiles[t], x = place % W, y = Math.floor(place / W), fixed = pin[t] === '1';
    b.style.left = x / W * 100 + '%'; b.style.top = y / H * 100 + '%'; b.style.setProperty('--i', x + y);
    b.classList.toggle('sel', sel === place); b.classList.toggle('can', can && !fixed);
    b.tabIndex = can && !fixed ? 0 : -1;
    b.setAttribute('aria-label', `Row ${y + 1}, column ${x + 1}${fixed ? ', fixed' : ''}${sel === place ? ', picked up' : ''}`);
  });
  if (won && !m.table.classList.contains('won') && !m.still()) { void m.table.offsetWidth; }
  m.table.classList.toggle('won', won);
}

// ---------- playing ----------
function tap(place) {
  if (!solving()) return;
  if (pin[place] === '1') { const b = tiles[board[place]]; b.classList.remove('no'); void b.offsetWidth; b.classList.add('no'); return; }
  if (sel === null) { sel = place; VS.click(0); return draw(); }
  if (sel === place) { sel = null; return draw(); }
  mine.push([sel, place]); sel = null; VS.click(4); changed();
}
function undo() { if (!solving() || !mine.length) return; mine.pop(); sel = null; changed(); }
function restart() { if (!solving() || !mine.length) return; mine = []; sel = null; changed(); }

// ---------- saving: one request at a time, always the newest list ----------
function changed() { dirty = true; board = run(mine); if (done(board)) VS.blip(); draw(); controls(); m.refresh(); save(); }
async function save() {
  if (saving || !dirty) return;
  saving = true; let fails = 0, list;
  while (dirty) {
    const match = m.state.match; dirty = false; if (!fails) list = mine.slice();   // after a failure, repeat the same list: the server may already have it
    try { const s = await m.send('wv_hue_play', { p_v: saved, p_moves: list }); saved = s.state.p[m.seat()].v; if (fails) { fails = 0; dirty = !same(mine, list); } }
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
  m = x; const st = s.state, k = s.match + ':' + st.c.join() + st.pin + st.b.join();
  if (fresh || k !== key) { key = k; build(st); sel = null; dirty = false; look = m.seat(); mine = m.playing() ? me().m.slice() : []; saved = m.playing() ? me().v : 0; }
  else if (m.playing() && !dirty && !saving && me().v > saved) {   // played on in another tab or device
    saved = me().v; if (!same(me().m, mine)) { mine = me().m.slice(); sel = null; }
  }
  if (look !== m.seat() && !other(look).m) look = m.seat();
  board = run(own() ? mine : other(look).m || []);
  draw(); controls();
}

// ---------- around the board ----------
function button(text, fn, o = {}) { const b = el('button', 'btn', text); b.type = 'button'; b.onclick = fn; b.disabled = !!o.off; if (o.on != null) b.setAttribute('aria-pressed', o.on); b.dataset.k = text; return b; }
const whose = x => m.playing() && x === m.seat() ? 'Yours' : m.nameOf(x) + '’s';
function controls() {
  const s = m.state, k = [];
  if (solving()) k.push(button('Undo', undo, { off: !mine.length }), button('Start over', restart, { off: !mine.length }));
  else if (s.players[1] && other(0).m && other(1).m) for (const x of [m.seat(), 1 - m.seat()]) k.push(button(whose(x), () => { look = x; sel = null; sync(m, m.state, false); }, { on: look === x }));
  const sig = k.map(b => b.outerHTML).join('');
  if (tools._k === sig) return;
  const had = tools.contains(document.activeElement) ? document.activeElement.dataset.k : null;
  tools._k = sig; tools.replaceChildren(...k); if (had) { const b = k.find(b => b.dataset.k === had && !b.disabled); if (b) b.focus(); }
}
const swaps = n => `${n} ${n === 1 ? 'swap' : 'swaps'}`;
const count = x => m.playing() && x === m.seat() && !m.state.finished && !me().done ? mine.length : other(x).n;

VSMatch({
  id: 'hue', word: 'GRADIENT', race: true, tag: 'One scrambled blend of color. Fewest swaps wins.', again: 'new colors',
  solo: () => done(run(mine)) ? `In order in ${swaps(mine.length)}. Send your rival the link and see if they can beat it.` : 'Send your rival the link. You can start now; they get the same board.',
  rules: ['The tiles blend smoothly from corner to corner, but they have been shuffled. <b>Put every tile back where it belongs.</b>',
    'Tap a tile, then tap another, and the two swap places. Tiles with a <b>dot</b> are already right and never move.',
    'You both get the same board. <b>Fewest swaps wins</b>; there is no clock.',
    'Undo and start over are free: only the swaps in your finished line count. Once the board is in order, it is locked in.',
    'You see how many swaps your rival has made, but not their board until you finish.'],
  start: () => ({}),
  build(x) {
    m = x; m.table.after(tools);
    document.addEventListener('keydown', e => {
      if (document.querySelector('dialog[open]') || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
      if (e.key === 'Escape' && sel !== null) { sel = null; draw(); }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
    });
  },
  sync,
  paint: () => {},
  points: (_, x) => swaps(count(x)),
  note: (_, s, x) => !s.finished && s.state.p[x].done ? 'Finished' : '',
  status(_, s) {
    if (!m.playing()) return 'Spectating. Both players have the same board.';
    const r = m.nameOf(1 - m.seat()), o = other(1 - m.seat());
    if (me().done || done(run(mine))) return `In order in ${swaps(mine.length)}. ${r} is still going${s.players[1 - m.seat()].online ? '' : ', but away. The match will keep'}.`;
    return o.done ? `${r} has finished. Take your time: only the number of swaps counts.` : 'Swap the tiles until the colors blend smoothly, in as few swaps as you can';
  },
  news(_, p, s) {
    const a = p.state.p, b = s.state.p;
    if (s.finished && !p.finished) return s.ended === 'resigned' ? (s.winner === s.me || s.me == null ? `${m.nameOf(1 - s.winner)} resigned` : null) : s.me == null || a[s.me].done ? 'Both finished' : null;
    for (const x of [0, 1]) if (s.match === p.match && x !== s.me && b[x].done && !a[x].done) return `${m.nameOf(x)} has finished`;
    return null;
  },
  result(_, s) {
    const n = s.state.p.map(p => p.n), w = s.winner, par = s.state.par, low = Math.min(...n);
    const best = low === par ? 'That’s the fewest possible.' : `It can be done in ${par}.`;
    return (w === null ? `A tie at ${swaps(low)}. ` : `${m.playing() && w === m.seat() ? 'You win' : m.nameOf(w) + ' wins'}, ${n[w]} swaps to ${n[1 - w]}. `) + best;
  },
  side: { title: 'The other board', draw(_, s) {
    const x = m.playing() ? 1 - m.seat() : 1, p = s.state.p[x];
    if (!s.players[x]) return [el('p', 'empty', 'Nobody has joined yet.')];
    const line = el('p', 'empty', `${m.nameOf(x)} ${p.done ? 'finished in' : 'has made'} ${swaps(p.n)}.`);
    if (!p.m) return [line, el('p', 'empty', 'You’ll see their board when you finish yours.')];
    const g = el('div', 'mini'); g.style.gridTemplateColumns = `repeat(${W},1fr)`; run(p.m).forEach(t => { const i = el('i'); i.style.background = color(t); g.append(i); }); g.setAttribute('aria-hidden', 'true');
    return [line, g];
  } },
  nums: t => [['Win rate', Math.round(t.w / t.played * 100) + '%'], ['Average swaps', t.avg], ['Fewest swaps', t.best], ['Average over the shortest', t.over == null ? null : '+' + t.over], ['Perfect boards', t.perfect]],
});
})();
