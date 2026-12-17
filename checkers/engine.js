// Checkers rules, mirrored from wv_checkers_apply in db/boards.sql. The server is the referee.
// The board is 64 characters, row by row from seat 0's side: '.' empty, a/b a piece of seat 0/1, A/B a king.
// A move is the squares one piece visits in a turn: [from, to] or, for jumps, [from, to, to, ...].
(function (root) {
  const start = () => 'a.a.a.a..a.a.a.aa.a.a.a..................b.b.b.bb.b.b.b..b.b.b.b';
  const put = (b, c, p) => b.slice(0, c) + p + b.slice(c + 1);
  // [over, landing] for each diagonal a piece may take from c; landing is null off the board
  function ways(p, c) {
    const out = [], r = c >> 3, k = c & 7;
    for (const dr of [1, -1]) {
      if ((p === 'a' && dr < 0) || (p === 'b' && dr > 0)) continue;
      for (const dc of [-1, 1]) {
        const on = (y, x) => y >= 0 && y < 8 && x >= 0 && x < 8 ? y * 8 + x : null, near = on(r + dr, k + dc);
        if (near !== null) out.push([near, on(r + 2 * dr, k + 2 * dc)]);
      }
    }
    return out;
  }
  function jumps(b, c) {   // every complete jump from c
    const p = b[c], foe = p.toLowerCase() === 'a' ? 'b' : 'a', out = [];
    for (const [mid, to] of ways(p, c)) {
      if (to === null || b[to] !== '.' || b[mid].toLowerCase() !== foe) continue;
      const crowned = (p === 'a' && to > 55) || (p === 'b' && to < 8), more = crowned ? [] : jumps(put(put(put(b, c, '.'), mid, '.'), to, p), to);
      if (more.length) more.forEach(m => out.push([c, ...m])); else out.push([c, to]);
    }
    return out;
  }
  // All legal moves for a seat. If any piece can jump, only jumps are legal.
  function moves(b, seat) {
    const own = 'ab'[seat], mine = [...b].map((p, c) => p.toLowerCase() === own ? c : -1).filter(c => c >= 0), j = mine.flatMap(c => jumps(b, c));
    return j.length ? j : mine.flatMap(c => ways(b[c], c).filter(([near]) => b[near] === '.').map(([near]) => [c, near]));
  }
  function play(b, seat, path) {
    const key = path.join(); if (!moves(b, seat).some(m => m.join() === key)) return null;
    const taken = []; let p = b[path[0]], crowned = false;
    for (let i = 1; i < path.length; i++) {
      const f = path[i - 1], t = path[i];
      if (Math.abs((t >> 3) - (f >> 3)) === 2) { const mid = (f + t) / 2; taken.push(mid); b = put(b, mid, '.'); }
      if ((p === 'a' && t > 55) || (p === 'b' && t < 8)) { p = p.toUpperCase(); crowned = true; }
      b = put(put(b, f, '.'), t, p);
    }
    return { board: b, taken, crowned, next: 1 - seat, over: !moves(b, 1 - seat).length };
  }
  const count = (b, seat) => [...b].filter(p => p.toLowerCase() === 'ab'[seat]).length;
  const api = { start, moves, play, count };
  if (typeof module !== 'undefined') module.exports = api; else root.Checkers = api;
})(this);
