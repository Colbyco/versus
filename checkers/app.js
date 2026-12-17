// Checkers' board. Rooms, turns and records come from shared/match.js.
(() => {
'use strict';
const { el, toast } = VS, K = window.Checkers, sq = [];
const CROWN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7l4.6 4L12 4l4.4 7L21 7l-1.8 10H4.8zM5 18.5h14V21H5z"/></svg>';
let m = null, layer, board = K.start(), pcs = {}, last = [];   // pcs: square -> piece element
let legal = [], path = [], shownSteps = 0, drag = null, dragged = false;
// path: squares picked so far this turn; shownSteps: how many of its hops are already on the board

const flip = () => m.seat() === 1, left = c => flip() ? 7 - (c & 7) : c & 7, top = c => flip() ? c >> 3 : 7 - (c >> 3);
const seatOf = (s, i) => i % 2 ? 1 - s.first : s.first;
function put(c, p) {
  const b = el('b'); b.innerHTML = CROWN;
  const e = el('div', `pc s${p.toLowerCase() === 'a' ? 0 : 1}${p === p.toUpperCase() ? ' king' : ''}`, b); at(e, c); layer.append(e); pcs[c] = e;
}
function at(e, c) { e.style.left = `calc(var(--c) * ${left(c)})`; e.style.top = `calc(var(--c) * ${top(c)})`; }
function labels() {
  sq.forEach((b, c) => { const p = board[c], s = p.toLowerCase() === 'a' ? 0 : 1; b.setAttribute('aria-label', `${'abcdefgh'[c & 7]}${(c >> 3) + 1}${p === '.' ? '' : `, ${m.playing() && s === m.seat() ? 'your' : m.nameOf(s) + '’s'} ${p === p.toUpperCase() ? 'king' : 'piece'}`}`); });
}
function snap(s) {
  layer.replaceChildren(); pcs = {}; board = s.state.board; path = []; shownSteps = 0;
  last = s.moves.length ? s.moves[s.moves.length - 1] : [];
  [...board].forEach((p, c) => { if (p !== '.') put(c, p); }); labels();
}
// One hop, gliding for a step and arcing for a jump. The jumped piece stays faint until the turn is complete.
async function hop(from, to, quick) {
  const e = pcs[from], size = e.offsetWidth, jump = Math.abs((from >> 3) - (to >> 3)) === 2; delete pcs[from]; pcs[to] = e; at(e, to);
  if (!quick) {
    const x = (left(from) - left(to)) * size, y = (top(from) - top(to)) * size, ms = jump ? 300 : 200; e.style.zIndex = 5;
    e.animate([{ transform: `translate(${x}px,${y}px)` }, { transform: `translate(${x / 2}px,${y / 2 - (jump ? size * .3 : 0)}px) scale(${jump ? 1.18 : 1.05})`, offset: .5 }, { transform: 'none' }], { duration: ms, easing: 'ease-in-out' });
    await m.wait(ms); e.style.zIndex = '';
  }
  VS.click(jump ? 5 : 1); if (jump && pcs[(from + to) / 2]) pcs[(from + to) / 2].classList.add('gone');
}
async function show(s, i) {
  const mv = s.moves[i], seat = seatOf(s, i), r = K.play(board, seat, mv); if (!r) return false;
  const done = path.length && path.every((c, k) => mv[k] === c) ? shownSteps : 0; path = []; shownSteps = 0; last = [];
  for (let k = done + 1; k < mv.length; k++) await hop(mv[k - 1], mv[k], s.quick);
  const e = pcs[mv[mv.length - 1]];
  r.taken.forEach(c => { const t = pcs[c]; delete pcs[c]; t.animate([{ opacity: .6, transform: 'none' }, { opacity: 0, transform: 'scale(.3)' }], { duration: 220, fill: 'forwards' }); setTimeout(() => t.remove(), 220); });
  if (r.crowned) { e.classList.add('king'); e.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 380 }); VS.click(6); await m.wait(260); }
  board = r.board; last = mv; labels(); await m.wait(80);
  if (r.over) await m.wait(400);
  return true;
}
async function clear(s) {
  const all = Object.entries(pcs).map(([c, e]) => ({ el: e, wait: (left(c) + top(c)) * 18 })); pcs = {}; board = K.start(); path = []; last = []; paint(false);
  const size = layer.offsetWidth / 8; all.forEach(o => o.el.classList.remove('free', 'sel'));
  m.tumble(all, e => { e.style.setProperty('--c', size + 'px'); });
  await m.wait(all.length ? 750 : 0);
  [...board].forEach((p, c) => { if (p === '.') return; put(c, p); pcs[c].animate([{ transform: 'translateY(-40px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, delay: (left(c) + top(c)) * 22, easing: 'cubic-bezier(.3,.8,.4,1.2)', fill: 'backwards' }); });
  labels(); await m.wait(560);
}

// ---------- choosing a move ----------
const going = () => legal.filter(p => path.every((c, i) => p[i] === c));   // legal moves that start with what is picked
const targets = () => { if (!path.length) return new Set(); const g = going(), n = new Set(g.map(p => p[path.length])); g.forEach(p => n.add(p[p.length - 1])); return n; };
// Pick a landing square: the next hop, or the end of a longer jump. Plays once only one way is left.
async function to(c, quick) {
  const g = going(), step = g.filter(p => p[path.length] === c), hit = step.length ? step : g.filter(p => p[p.length - 1] === c).slice(0, 1);
  if (!hit.length) return;
  const from = path[path.length - 1];
  if (step.length > 1) { path.push(c); shownSteps++; paint(true); m.hint(); await hop(from, c, quick); return; }
  if (quick && step.length) { path.push(c); shownSteps++; hop(from, c, true); }
  m.move(hit[0]);
}
function pick(c) {
  if (!m.ready()) return;
  if (path.length && targets().has(c)) return to(c);
  if (shownSteps) { snap(m.state); paint(true); return m.hint(); }   // changed your mind halfway through a jump
  if (legal.some(p => p[0] === c)) path = path[0] === c ? [] : [c];
  else { if (board[c].toLowerCase() === 'ab'[m.seat()]) toast(legal.length && legal[0].length && jumping() ? 'You have to jump' : 'That piece cannot move'); path = []; }
  paint(true);
}
const jumping = () => legal.length > 0 && Math.abs((legal[0][0] >> 3) - (legal[0][1] >> 3)) === 2;
function paint(ready) {
  legal = ready ? K.moves(board, m.seat()) : []; if (!ready && !shownSteps) path = [];
  const t = targets(), from = new Set(legal.map(p => p[0])), cur = path[path.length - 1];
  sq.forEach((b, c) => {
    const can = shownSteps ? c === cur : from.has(c), go = t.has(c);
    b.classList.toggle('can', ready && can); b.classList.toggle('to', ready && go); b.classList.toggle('was', last.includes(c)); b.tabIndex = ready && (can || go) ? 0 : -1;
  });
  for (const c in pcs) { pcs[c].classList.toggle('free', ready && !path.length && from.has(+c)); pcs[c].classList.toggle('sel', ready && +c === cur); }
}
function down(ev, c) {
  dragged = false; if (ev.button || drag || !m.ready() || !sq[c].classList.contains('can')) return;
  drag = { c, id: ev.pointerId, x: ev.clientX, y: ev.clientY, e: pcs[c], on: false, over: null };
}
function move(ev) {
  const d = drag; if (!d || ev.pointerId !== d.id) return;
  const x = ev.clientX - d.x, y = ev.clientY - d.y;
  if (!d.on) { if (Math.hypot(x, y) < 6) return; if (!m.ready()) { drag = null; return; } d.on = dragged = true; if (!shownSteps) path = [d.c]; paint(true); d.e.style.zIndex = 6; }
  d.e.style.transform = `translate(${x}px,${y}px) scale(1.1)`;
  const h = document.elementFromPoint(ev.clientX, ev.clientY), i = h ? sq.indexOf(h) : -1, over = i >= 0 && targets().has(i) ? i : null;
  if (over !== d.over) { if (d.over !== null) sq[d.over].classList.remove('aim'); if (over !== null) sq[over].classList.add('aim'); d.over = over; }
}
function up(ev) {
  const d = drag; if (!d || ev.pointerId !== d.id) return;
  drag = null; if (!d.on) return;
  d.e.style.transform = ''; d.e.style.zIndex = ''; if (d.over !== null) sq[d.over].classList.remove('aim');
  if (!m.ready() || pcs[d.c] !== d.e) return;
  if (ev.type === 'pointerup' && d.over !== null) return to(d.over, true);
  if (!shownSteps) path = []; paint(true);
}
const TIE = { repeat: 'A tie: the same position came up three times', idle: 'A tie: 40 moves each with no progress' };

VSMatch({
  id: 'checkers', word: 'CHECKERS', tag: 'Jump their pieces, crown your own. Last one able to move wins.', ending: '',
  hint: () => shownSteps ? 'keep jumping' : jumping() ? 'you have to jump' : 'pick a piece',
  rules: ['Pieces move one square diagonally, toward the far side.',
    'Jump a neighboring rival piece when the square behind it is free. If you can jump, <b>you must</b>, and you keep going while more jumps are open.',
    'Reach the far side to become a <b>king</b>, which moves both ways. Being crowned ends your turn.',
    'You win when your rival has no pieces left, or none that can move.',
    'It is a tie if the same position comes up three times, or after 40 moves each without a jump or a regular piece moving.'],
  start: () => ({ board: K.start(), won: [0, 0] }),
  build(x) {
    m = x; const g = el('div'); g.id = 'squares'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Board');
    for (let c = 0; c < 64; c++) { const b = el('button', 'sq' + (((c >> 3) + c) % 2 ? '' : ' dark')); b.type = 'button'; b.onclick = () => { if (!dragged) pick(c); }; b.onpointerdown = e => down(e, c); b.style.gridArea = `${top(c) + 1} / ${left(c) + 1}`; sq.push(b); g.append(b); }
    layer = el('div'); layer.id = 'pieces'; layer.setAttribute('aria-hidden', 'true'); m.table.append(g, layer);
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  },
  snap: (_, s) => snap(s),
  play: (_, s, i) => show(s, i),
  same: (_, s) => board === s.state.board,
  reset: (_, s) => clear(s),
  local(_, s, mv) { const r = K.play(board, m.seat(), mv); return r && { state: { ...s.state, board: r.board }, turn: r.next, over: r.over }; },
  paint: (_, ready) => paint(ready),
  points: (_, seat) => { const n = 12 - K.count(board, 1 - seat); return n ? `${n} taken` : ''; },
  news(_, s) {
    const mv = s.moves[s.moves.length - 1], n = Math.abs((mv[0] >> 3) - (mv[1] >> 3)) === 2 ? mv.length - 1 : 0, who = m.nameOf(1 - s.me);
    return n ? `${who} took ${n === 1 ? 'a piece' : n + ' pieces'}` : `${who} moved`;
  },
  result(_, s) {
    const w = s.winner; if (w === null) return TIE[s.state.why] || 'A tie';
    const n = K.count(s.state.board, w), you = m.playing() && w === m.seat();
    return s.state.why === 'blocked' ? `${you ? 'You win' : m.nameOf(w) + ' wins'}: no moves left for ${m.playing() && !you ? 'you' : m.nameOf(1 - w)}` : `${you ? 'You win' : m.nameOf(w) + ' wins'} with ${n} ${n === 1 ? 'piece' : 'pieces'} left`;
  },
  nums: t => [['Win rate', Math.round(t.w / t.played * 100) + '%'], ['Most pieces left in a win', t.left], ['Longest jump', t.jump || null], ['Pieces taken', t.taken], ['Kings crowned', t.kings]],
});
})();
