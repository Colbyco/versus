// Chess rules, mirrored from wv_chess_* in db/boards.sql. The server is the referee.
// The board is 64 characters, row by row from White's side (a1 = 0, h8 = 63): '.' empty, capitals White, small letters Black.
// A position is { board, cas, ep }: castling rights left ('KQkq') and the square a pawn can be taken on in passing, or null.
// A move is [from, to], or [from, to, 'q' | 'r' | 'b' | 'n'] when a pawn reaches the far side.
(function (root) {
  const start = () => ({ board: 'RNBQKBNRPPPPPPPP................................pppppppprnbqkbnr', cas: 'KQkq', ep: null });
  const HOPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]], LINES = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  const isWhite = p => p !== '.' && p === p.toUpperCase();
  const put = (b, c, p) => b.slice(0, c) + p + b.slice(c + 1);
  const on = (r, f) => r >= 0 && r < 8 && f >= 0 && f < 8 ? r * 8 + f : -1;
  // Is square c attacked by that side?
  function hit(b, c, white) {
    const r = c >> 3, f = c & 7, is = (k, set) => k >= 0 && b[k] !== '.' && isWhite(b[k]) === white && set.includes(b[k].toLowerCase()), back = white ? -1 : 1;
    if (is(on(r + back, f - 1), 'p') || is(on(r + back, f + 1), 'p')) return true;
    if (HOPS.some(([y, x]) => is(on(r + y, f + x), 'n'))) return true;
    return LINES.some(([y, x], i) => {
      for (let n = 1; n < 8; n++) { const k = on(r + y * n, f + x * n); if (k < 0) return false; if (b[k] !== '.') return is(k, (i < 4 ? 'rq' : 'bq') + (n === 1 ? 'k' : '')); }
      return false;
    });
  }
  // The board after a piece goes from a to z, including a pawn taken in passing and the rook's half of castling.
  function shift(b, a, z, ep) {
    const p = b[a], k = p.toLowerCase(); let n = put(put(b, a, '.'), z, p);
    if (k === 'p' && z === ep) n = put(n, (a >> 3) * 8 + (z & 7), '.');
    if (k === 'k' && Math.abs(z - a) === 2) { const from = z > a ? z + 1 : z - 2; n = put(put(n, from, '.'), (a + z) / 2, b[from]); }
    return n;
  }
  const king = (b, white) => b.indexOf(white ? 'K' : 'k');
  // Legal [from, to] pairs for a side, or just for its piece on `only`.
  function steps({ board: b, cas, ep }, white, only) {
    const out = [];
    for (let c = 0; c < 64; c++) {
      if (b[c] === '.' || isWhite(b[c]) !== white || (only !== undefined && only !== c)) continue;
      const r = c >> 3, f = c & 7, p = b[c].toLowerCase(), to = [], free = k => b[k] === '.', foe = k => b[k] !== '.' && isWhite(b[k]) !== white;
      if (p === 'p') {
        const d = white ? 1 : -1, one = on(r + d, f);
        if (one >= 0 && free(one)) { to.push(one); if (r === (white ? 1 : 6) && free(one + d * 8)) to.push(one + d * 8); }
        for (const x of [-1, 1]) { const k = on(r + d, f + x); if (k >= 0 && (foe(k) || k === ep)) to.push(k); }
      } else if (p === 'n') { for (const [y, x] of HOPS) { const k = on(r + y, f + x); if (k >= 0 && (free(k) || foe(k))) to.push(k); } }
      else {
        LINES.forEach(([y, x], i) => {
          if ((p === 'r' && i > 3) || (p === 'b' && i < 4)) return;
          for (let n = 1; n < (p === 'k' ? 2 : 8); n++) { const k = on(r + y * n, f + x * n); if (k < 0) break; if (free(k)) { to.push(k); continue; } if (foe(k)) to.push(k); break; }
        });
        if (p === 'k' && !hit(b, c, !white)) {   // not out of, through or into check
          if (cas.includes(white ? 'K' : 'k') && free(c + 1) && free(c + 2) && !hit(b, c + 1, !white)) to.push(c + 2);
          if (cas.includes(white ? 'Q' : 'q') && free(c - 1) && free(c - 2) && free(c - 3) && !hit(b, c - 1, !white)) to.push(c - 2);
        }
      }
      for (const z of to) { const n = shift(b, c, z, ep); if (!hit(n, king(n, white), !white)) out.push([c, z]); }
    }
    return out;
  }
  const promotes = (b, a, z) => b[a].toLowerCase() === 'p' && (z > 55 || z < 8);
  const moves = (pos, white) => steps(pos, white).flatMap(([a, z]) => promotes(pos.board, a, z) ? ['q', 'r', 'b', 'n'].map(p => [a, z, p]) : [[a, z]]);
  const LOSE = { 0: 'Q', 4: 'KQ', 7: 'K', 56: 'q', 60: 'kq', 63: 'k' };
  // Neither side could ever mate: bare kings, one knight, or bishops that all stand on one colour.
  function bare(b) {
    const rest = [...b].map((p, c) => [p.toLowerCase(), ((c >> 3) + c) % 2]).filter(([p]) => p !== '.' && p !== 'k');
    return !rest.length || (rest.length === 1 && rest[0][0] === 'n') || rest.every(([p, s]) => p === 'b' && s === rest[0][1]);
  }
  // Plays a move. why: 'mate', 'stale' or 'material' when it ends the match. Repetition and the 50-move rule are left to the server.
  function play(pos, white, mv) {
    const [a, z, to] = mv, b = pos.board; if (!steps(pos, white, a).some(m => m[1] === z) || promotes(b, a, z) !== !!to) return null;
    const pawn = b[a].toLowerCase() === 'p', passing = pawn && z === pos.ep, at = passing ? (a >> 3) * 8 + (z & 7) : z, taken = b[at] === '.' ? null : { c: at, p: b[at] };
    const castle = b[a].toLowerCase() === 'k' && Math.abs(z - a) === 2 ? [z > a ? z + 1 : z - 2, (a + z) / 2] : null;
    let board = shift(b, a, z, pos.ep); if (to) board = put(board, z, white ? to.toUpperCase() : to);
    const lost = (LOSE[a] || '') + (LOSE[z] || ''), cas = [...pos.cas].filter(x => !lost.includes(x)).join('');
    let ep = pawn && Math.abs(z - a) === 16 ? (a + z) / 2 : null;
    const next = steps({ board, cas, ep }, !white); if (ep !== null && !next.some(m => m[1] === ep && board[m[0]].toLowerCase() === 'p')) ep = null;
    const check = hit(board, king(board, !white), white), why = !next.length ? (check ? 'mate' : 'stale') : bare(board) ? 'material' : null;
    return { board, cas, ep, taken, castle, promo: to || null, check, why };
  }
  // Standard notation, e.g. Nbd7, exd8=Q+, O-O
  function san(pos, white, mv) {
    const r = play(pos, white, mv); if (!r) return '?';
    const [a, z, to] = mv, p = pos.board[a].toUpperCase(), name = c => 'abcdefgh'[c & 7] + ((c >> 3) + 1), end = r.why === 'mate' ? '#' : r.check ? '+' : '';
    if (r.castle) return (z > a ? 'O-O' : 'O-O-O') + end;
    if (p === 'P') return (r.taken ? 'abcdefgh'[a & 7] + 'x' : '') + name(z) + (to ? '=' + to.toUpperCase() : '') + end;
    const same = steps(pos, white).filter(m => m[1] === z && m[0] !== a && pos.board[m[0]] === pos.board[a]).map(m => m[0]);
    const tell = !same.length ? '' : same.every(c => (c & 7) !== (a & 7)) ? name(a)[0] : same.every(c => c >> 3 !== a >> 3) ? name(a)[1] : name(a);
    return p + tell + (r.taken ? 'x' : '') + name(z) + end;
  }
  const api = { start, moves, play, san, hit, king, isWhite, promotes };
  if (typeof module !== 'undefined') module.exports = api; else root.Chess = api;
})(this);
