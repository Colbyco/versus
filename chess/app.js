// The chess board. Rooms, turns, draws and records come from shared/match.js.
(() => {
'use strict';
const { el, $ } = VS, K = window.Chess, man = window.ChessPieces, sq = [];
const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }, WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
let m = null, layer, pos = K.start(), white = 0, pcs = {}, last = [];   // white: the seat playing White; pcs: square -> piece element
let legal = [], sel = null, drag = null, dragged = false, dropped = '', list = { raw: '', sans: [], pos: null };

const flip = () => m.seat() !== white, left = c => flip() ? 7 - (c & 7) : c & 7, top = c => flip() ? c >> 3 : 7 - (c >> 3);
const side = seat => seat === white, name = c => 'abcdefgh'[c & 7] + ((c >> 3) + 1);
function at(e, c) { e.style.left = `calc(var(--c) * ${left(c)})`; e.style.top = `calc(var(--c) * ${top(c)})`; }
function put(c, p) { const e = el('div', 'pc'); e.innerHTML = man(p); at(e, c); layer.append(e); pcs[c] = e; }
function labels() {
  sq.forEach((b, c) => { const p = pos.board[c]; b.setAttribute('aria-label', name(c) + (p === '.' ? '' : `, ${K.isWhite(p) ? 'white' : 'black'} ${NAMES[p.toLowerCase()]}`)); });
}
// You always sit at the bottom, so the squares turn round when the colours change hands.
function turnBoard(s) {
  white = s.first;
  sq.forEach((b, c) => {
    b.style.gridArea = `${top(c) + 1} / ${left(c) + 1}`; b.replaceChildren(...(left(c) === 0 ? [el('i', '', (c >> 3) + 1)] : []));
    if (top(c) === 7) b.dataset.f = 'abcdefgh'[c & 7]; else delete b.dataset.f;
  });
}
function snap(s) {
  turnBoard(s); ask(null); layer.replaceChildren(); pcs = {}; pos = s.state; sel = null; dropped = '';
  last = s.moves.length ? s.moves[s.moves.length - 1].slice(0, 2) : [];
  [...pos.board].forEach((p, c) => { if (p !== '.') put(c, p); }); labels();
}
async function glide(a, z, quick) {
  const e = pcs[a], w = e.offsetWidth, x = (left(a) - left(z)) * w, y = (top(a) - top(z)) * w; delete pcs[a]; at(e, z);
  if (!quick) {
    const ms = Math.min(340, 170 + Math.hypot(x, y) / w * 26); e.style.zIndex = 5;
    e.animate([{ transform: `translate(${x}px,${y}px)` }, { transform: `translate(${x / 2}px,${y / 2}px) scale(1.1)`, offset: .5 }, { transform: 'none' }], { duration: ms, easing: 'ease-in-out' });
    await m.wait(ms); e.style.zIndex = '';
  }
  return e;
}
async function show(s, i) {
  const mv = s.moves[i], w = side(i % 2 ? 1 - s.first : s.first), r = K.play(pos, w, mv); if (!r) return false;
  const quick = dropped === String(mv); dropped = ''; sel = null; last = [];
  const [e, rook] = await Promise.all([glide(mv[0], mv[1], quick), r.castle && glide(r.castle[0], r.castle[1])]);
  if (r.taken) { const t = pcs[r.taken.c]; delete pcs[r.taken.c]; t.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.4)' }], { duration: 200, fill: 'forwards' }); setTimeout(() => t.remove(), 200); }
  pcs[mv[1]] = e; if (rook) pcs[r.castle[1]] = rook;
  if (r.promo) { e.innerHTML = man(r.board[mv[1]]); e.animate([{ transform: 'scale(.6)' }, { transform: 'scale(1.3)' }, { transform: 'none' }], { duration: 340 }); }
  VS.click(r.check ? 6 : r.taken ? 4 : 1); pos = r; last = mv.slice(0, 2); labels(); await m.wait(90);
  if (r.why) await m.wait(500);
  return true;
}
async function clear(s) {
  const all = Object.entries(pcs).map(([c, e]) => ({ el: e, wait: (left(c) + top(c)) * 18 })), size = layer.offsetWidth / 8;
  ask(null); pcs = {}; pos = K.start(); sel = null; last = []; paint(false);
  m.tumble(all, e => { e.style.setProperty('--c', size + 'px'); });
  await m.wait(all.length ? 750 : 0); turnBoard(s); paint(false);
  [...pos.board].forEach((p, c) => { if (p === '.') return; put(c, p); pcs[c].animate([{ transform: 'translateY(-40px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, delay: (left(c) + top(c)) * 20, easing: 'cubic-bezier(.3,.8,.4,1.2)', fill: 'backwards' }); });
  labels(); await m.wait(540);
}

// ---------- choosing a move ----------
const goes = (a, z) => legal.some(x => x[0] === a && x[1] === z);
function choose(a, z, quick) {
  if (!K.promotes(pos.board, a, z)) { if (quick) dropped = String([a, z]); return m.move([a, z]); }
  ask(z, p => m.move([a, z, p]));
}
// The promotion picker, opening from the square the pawn will land on. ask(null) closes it.
function ask(z, done) {
  const old = $('#promo'); if (old) old.remove(); if (z === null) return;
  const w = side(m.seat()), box = el('div'), back = el('div', '', box); back.id = 'promo'; box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Promote to');
  ['q', 'n', 'r', 'b'].forEach(p => { const b = el('button'); b.type = 'button'; b.innerHTML = man(w ? p.toUpperCase() : p); b.setAttribute('aria-label', NAMES[p]); b.onclick = e => { e.stopPropagation(); ask(null); done(p); }; box.append(b); });
  box.style.left = `calc(var(--c) * ${left(z)})`; box.style.top = 0;
  back.onclick = () => { ask(null); sel = null; paint(m.ready()); }; back.onkeydown = e => { if (e.key === 'Escape') back.onclick(); };
  m.table.append(back); box.firstChild.focus({ preventScroll: true });
}
function pick(c) {
  if (!m.ready()) return;
  if (sel !== null && goes(sel, c)) return choose(sel, c);
  if (sel !== c && legal.some(x => x[0] === c)) sel = c;
  else {
    const p = pos.board[c]; if (sel !== c && p !== '.' && K.isWhite(p) === side(m.seat())) VS.toast(pos.check ? 'You are in check, and that piece cannot help' : 'That piece cannot move');
    sel = null;
  }
  paint(true);
}
function paint(ready) {
  legal = ready ? K.moves(pos, side(m.seat())) : []; if (!ready) { sel = null; ask(null); }
  // The king in check is the one that is attacked; only one side can be at a time.
  const from = new Set(legal.map(x => x[0])), hot = pos.check ? [true, false].map(w => [K.king(pos.board, w), w]).filter(([k, w]) => K.hit(pos.board, k, !w)).map(([k]) => k)[0] : -1;
  sq.forEach((b, c) => {
    const can = from.has(c), go = sel !== null && goes(sel, c);
    b.classList.toggle('can', can); b.classList.toggle('to', go); b.classList.toggle('take', go && (pos.board[c] !== '.' || (c === pos.ep && pos.board[sel].toLowerCase() === 'p')));
    b.classList.toggle('sel', c === sel); b.classList.toggle('was', last.includes(c)); b.classList.toggle('check', c === hot); b.tabIndex = can || go ? 0 : -1;
  });
  [['#plateBot', m.seat()], ['#plateTop', 1 - m.seat()]].forEach(([s, x]) => { $(s).classList.toggle('white', side(x)); const h = lost(x), box = $(s + ' .lost'); if (box._h !== h) { box._h = h; box.innerHTML = h; } });
}
function down(ev, c) {
  dragged = false; if (ev.button || drag || !m.ready() || !sq[c].classList.contains('can')) return;
  drag = { c, id: ev.pointerId, x: ev.clientX, y: ev.clientY, e: pcs[c], on: false, over: null };
}
function move(ev) {
  const d = drag; if (!d || ev.pointerId !== d.id) return;
  const x = ev.clientX - d.x, y = ev.clientY - d.y;
  if (!d.on) { if (Math.hypot(x, y) < 6) return; if (!m.ready()) { drag = null; return; } d.on = dragged = true; sel = d.c; paint(true); d.e.style.zIndex = 6; }
  d.e.style.transform = `translate(${x}px,${y}px) scale(1.15)`;
  const h = document.elementFromPoint(ev.clientX, ev.clientY), i = h ? sq.indexOf(h.closest('.sq')) : -1, over = i >= 0 && goes(d.c, i) ? i : null;
  if (over !== d.over) { if (d.over !== null) sq[d.over].classList.remove('aim'); if (over !== null) sq[over].classList.add('aim'); d.over = over; }
}
function up(ev) {
  const d = drag; if (!d || ev.pointerId !== d.id) return;
  drag = null; if (!d.on) return;
  d.e.style.transform = ''; d.e.style.zIndex = ''; if (d.over !== null) sq[d.over].classList.remove('aim');
  if (!m.ready() || pcs[d.c] !== d.e) return;
  if (ev.type === 'pointerup' && d.over !== null) return choose(d.c, d.over, true);
  sel = null; paint(true);
}

// ---------- beside the board ----------
// Pieces a seat has captured: what the other side started with, less what is left. Extra queens and so on count as pawns gone.
const FULL = { q: 1, r: 2, b: 2, n: 2, p: 8 };
const tally = w => { const n = { q: 0, r: 0, b: 0, n: 0, p: 0, k: 0 }; for (const p of pos.board) if (p !== '.' && K.isWhite(p) === w) n[p.toLowerCase()]++; return n; };
function lost(seat) {
  const foe = !side(seat), n = tally(foe), extra = ['q', 'r', 'b', 'n'].reduce((a, p) => a + Math.max(0, n[p] - FULL[p]), 0);
  return ['q', 'r', 'b', 'n', 'p'].map(p => {
    const k = Math.max(0, FULL[p] - n[p] - (p === 'p' ? extra : 0)), svg = man(foe ? p.toUpperCase() : p); return k ? svg.repeat(k - 1) + svg.replace('class="', 'class="gap ') : '';
  }).join('');
}
const lead = seat => { const sum = w => { const n = tally(w); return Object.keys(n).reduce((a, p) => a + n[p] * WORTH[p], 0); }; return sum(side(seat)) - sum(!side(seat)); };
// Standard notation for the moves so far, worked out once per move.
function sans(s) {
  const raw = s.moves.map(x => x.join('-') + ' ').join(''), had = list.raw && raw.startsWith(list.raw) && list.sans.length <= s.moves.length;
  if (!had) list = { raw: '', sans: [], pos: K.start() };
  while (list.sans.length < s.moves.length) { const i = list.sans.length, w = i % 2 === 0; list.sans.push(K.san(list.pos, w, s.moves[i])); list.pos = K.play(list.pos, w, s.moves[i]) || list.pos; }
  list.raw = raw; return list.sans;
}
function moves(_, s) {
  const a = sans(s); if (!a.length) return [el('p', 'empty', 'Moves show up here as you play.')];
  const o = el('ol', 'moves'); a.forEach((x, i) => { if (i % 2 === 0) o.append(el('li', 'n', i / 2 + 1 + '.')); o.append(el('li', i === a.length - 1 ? 'now' : '', x)); });
  requestAnimationFrame(() => { const b = $('#side .moves'); if (b && b._n !== a.length) { b._n = a.length; b.scrollTop = b.scrollHeight; } });
  return [o];
}
const TIE = { stale: 'A draw by stalemate: not in check, but no legal move', material: 'A draw: neither side has enough left to checkmate', repeat: 'A draw: the same position came up three times', fifty: 'A draw: 50 moves each without a capture or a pawn move' };

VSMatch({
  id: 'chess', word: 'CHESS', tag: 'Corner the king. Take your time, or play it live.', ending: '', draws: true,
  hint: () => pos.check ? 'you are in check' : `you are ${side(m.seat()) ? 'White' : 'Black'}`,
  rules: ['White moves first, and you swap colors each match.',
    'Tap a piece to see where it can go, or drag it there.',
    '<b>Checkmate wins</b>: the king is attacked and nothing can save it.',
    'To castle, move the king two squares toward a rook. Neither may have moved, and the king cannot be in check or pass through it.',
    'A pawn that has just moved two squares can be taken by a pawn beside it, as if it had moved one.',
    'It is a draw by stalemate, agreement, the same position three times, 50 moves each with no capture or pawn move, or too few pieces left to checkmate.'],
  side: { title: 'Moves', draw: moves },
  start: () => ({ ...K.start(), check: false }),
  build(x) {
    m = x; const g = el('div'); g.id = 'squares'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Board');
    for (let c = 0; c < 64; c++) { const b = el('button', 'sq' + (((c >> 3) + c) % 2 ? '' : ' dark')); b.type = 'button'; b.onclick = () => { if (!dragged) pick(c); }; b.onpointerdown = e => down(e, c); sq.push(b); g.append(b); }
    layer = el('div'); layer.id = 'pieces'; layer.setAttribute('aria-hidden', 'true'); m.table.append(g, layer);
    ['#plateTop', '#plateBot'].forEach(s => $(s + ' .who').after(el('span', 'lost')));
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  },
  snap: (_, s) => snap(s),
  play: (_, s, i) => show(s, i),
  same: (_, s) => pos.board === s.state.board && white === s.first,
  reset: (_, s) => clear(s),
  local(_, s, mv) { const r = K.play(pos, side(m.seat()), mv); return r && { state: { ...s.state, board: r.board, cas: r.cas, ep: r.ep, check: r.check }, turn: 1 - m.seat(), over: !!r.why }; },
  paint: (_, ready) => paint(ready),
  points: (_, seat) => { const n = lead(seat); return n > 0 ? '+' + n : ''; },
  news: (_, s) => `${m.nameOf(1 - s.me)} played ${sans(s)[s.moves.length - 1]}`,
  result(_, s) {
    const w = s.winner; if (w === null) return TIE[s.state.why] || 'A draw';
    const n = Math.ceil(s.moves.length / 2); return `Checkmate in ${n} moves. ${m.playing() && w === m.seat() ? 'You win' : m.nameOf(w) + ' wins'}`;
  },
  nums: t => [['Win rate', Math.round(t.w / t.played * 100) + '%'], ['Checkmates', t.mates], ['Quickest checkmate', t.fastest == null ? null : t.fastest + ' moves'], ['Wins as White', t.white ? `${t.ww} of ${t.white}` : null], ['Wins as Black', t.black ? `${t.bw} of ${t.black}` : null], ['Pawns promoted', t.promo]],
});
})();
