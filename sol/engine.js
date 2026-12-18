// Solitaire (Klondike, one card at a time from the stock, as many times round as you like).
// wv_sol_run in db/boards.sql is the server's copy; keep the two the same.
// A card is a number 0–51: rank = c >> 2 (0 ace … 12 king), suit = c & 3 (spades, hearts, diamonds, clubs).
// Every card also has an id, its place in the deal: 0–27 are the seven columns (column i holds i + 1 cards, bottom first),
// 28–51 the stock in the order it is turned. see[id] is the card, or -1 while it has not been turned over yet,
// because the browser is only told about cards the player has uncovered.
// A move is [from, to, n]. Piles: 0–6 columns, 7 waste, 8–11 foundations by suit, 12 stock.
// [12, 7, 1] turns a card from the stock, or turns the waste back over when the stock is empty.
(root => {
'use strict';
const rank = c => c >> 2, suit = c => c & 3, red = c => suit(c) === 1 || suit(c) === 2;
function start() {
  const t = []; let id = 0;
  for (let i = 0; i < 7; i++) { t.push([]); for (let j = 0; j <= i; j++) t[i].push(id++); }
  return { t, dn: [0, 1, 2, 3, 4, 5, 6], stock: Array.from({ length: 24 }, (_, i) => 28 + i), waste: [], f: [[], [], [], []] };
}
// The position after a move, or null if it is not allowed.
function apply(s, see, mv) {
  const [f, t, n] = mv; let ids;
  if (f === 12) {
    if (t !== 7 || n !== 1) return null;
    if (s.stock.length) return { ...s, stock: s.stock.slice(1), waste: [...s.waste, s.stock[0]] };
    return s.waste.length ? { ...s, stock: s.waste, waste: [] } : null;
  }
  if (f === 7) { if (n !== 1 || !s.waste.length) return null; ids = s.waste.slice(-1); }
  else if (f >= 0 && f <= 6) { if (!(n >= 1 && n <= s.t[f].length - s.dn[f])) return null; ids = s.t[f].slice(-n); }
  else if (f >= 8 && f <= 11) { if (n !== 1 || !s.f[f - 8].length) return null; ids = s.f[f - 8].slice(-1); }
  else return null;
  const c = see[ids[0]]; if (!(c >= 0)) return null;
  if (t >= 0 && t <= 6) {
    const q = s.t[t]; if (t === f) return null;
    if (!q.length) { if (rank(c) !== 12) return null; }
    else { const d = see[q[q.length - 1]]; if (!(d >= 0) || rank(d) !== rank(c) + 1 || red(d) === red(c)) return null; }
  } else if (t >= 8 && t <= 11) { if (n !== 1 || f >= 8 || suit(c) !== t - 8 || rank(c) !== s.f[t - 8].length) return null; }
  else return null;
  const o = { t: s.t.map(p => p.slice()), dn: s.dn.slice(), stock: s.stock, waste: s.waste, f: s.f.map(p => p.slice()) };
  if (f === 7) o.waste = s.waste.slice(0, -1);
  else if (f <= 6) { o.t[f].length -= n; if (o.t[f].length && o.dn[f] === o.t[f].length) o.dn[f]--; }
  else o.f[f - 8].pop();
  if (t <= 6) o.t[t].push(...ids); else o.f[t - 8].push(ids[0]);
  return o;
}
function play(see, moves) { let s = start(); for (const mv of moves) { s = apply(s, see, mv); if (!s) return null; } return s; }
const home = s => s.f.reduce((a, p) => a + p.length, 0);
const done = s => home(s) === 52;
const open = s => s.dn.every(n => !n);                 // nothing left face down: the rest plays itself
// Every move allowed now, without the pointless ones (a king hopping between empty columns).
function moves(s, see) {
  const o = [];
  const tryAll = (f, n) => { for (let t = 0; t < 12; t++) { if (t === 7) continue; if (apply(s, see, [f, t, n])) o.push([f, t, n]); } };
  for (let f = 0; f < 7; f++) for (let n = 1; n <= s.t[f].length - s.dn[f]; n++) tryAll(f, n);
  tryAll(7, 1);
  for (let f = 8; f < 12; f++) tryAll(f, 1);
  if (s.stock.length || s.waste.length) o.push([12, 7, 1]);
  return o.filter(([f, t, n]) => !(f <= 6 && t <= 6 && !s.t[t].length && n === s.t[f].length));
}
// Where a tapped card (or run) would most like to go: its foundation, then a column with cards, then an empty column.
function best(s, see, f, n) {
  const c = see[(f === 7 ? s.waste : f <= 6 ? s.t[f] : s.f[f - 8]).slice(-n)[0]];
  if (c >= 0 && n === 1 && apply(s, see, [f, 8 + suit(c), 1])) return 8 + suit(c);
  let empty = null;
  for (let t = 0; t < 7; t++) if (apply(s, see, [f, t, n])) { if (s.t[t].length) return t; if (empty === null && !(f <= 6 && n === s.t[f].length)) empty = t; }
  return empty;
}
// The next move when finishing up: any card that can go home, otherwise turn the stock.
function next(s, see) {
  for (let f = 0; f <= 7; f++) { const p = f === 7 ? s.waste : s.t[f]; if (!p.length) continue; const c = see[p[p.length - 1]]; if (c >= 0 && apply(s, see, [f, 8 + suit(c), 1])) return [f, 8 + suit(c), 1]; }
  return s.stock.length || s.waste.length ? [12, 7, 1] : null;
}
root.Sol = { rank, suit, red, start, apply, play, home, done, open, moves, best, next };
if (typeof module !== 'undefined') module.exports = root.Sol;
})(typeof window === 'undefined' ? globalThis : window);
