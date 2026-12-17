// Tilework rules, mirrored from wv_tiles_apply in db/boards.sql. The server is the referee and holds the dictionary.
// The board is a string of 169 cells, row by row: '.' empty, 'A' a tile, 'a' a wild tile standing for A (worth nothing).
(function (root) {
  const N = 13, MID = 84, HAND = 7, SWEEP = 40;
  const VALUES = { A: 1, B: 4, C: 3, D: 2, E: 1, F: 5, G: 3, H: 4, I: 1, J: 9, K: 5, L: 2, M: 3, N: 1, O: 1, P: 3, Q: 10, R: 1, S: 1, T: 1, U: 2, V: 5, W: 5, X: 7, Y: 4, Z: 8 };
  // Bonus squares: one arm of a pinwheel, turned four ways. l/L = letter x2/x3, w/W = word x2/x3.
  const BONUS = (() => {
    const g = Array(N * N).fill('.');
    const arm = { W: [[0, 2]], w: [[3, 3], [1, 7]], L: [[2, 5], [0, 9]], l: [[1, 1], [4, 6], [2, 9], [0, 6], [5, 5]] };
    for (const k in arm) for (let [r, c] of arm[k]) for (let i = 0; i < 4; i++) { if (g[r * N + c] !== '.') throw new Error('bonus overlap'); g[r * N + c] = k; [r, c] = [c, N - 1 - r]; }
    return g.join('');
  })();
  const value = ch => VALUES[ch] || 0;
  // tiles: [[cell, letter], ...]. Returns { err } or { board, words, score, sweep }.
  function play(board, tiles) {
    if (!tiles.length) return { err: 'Place some tiles' };
    const b = board.split(''), cells = tiles.map(t => t[0]).sort((x, y) => x - y);
    for (const [c, ch] of tiles) { if (b[c] !== '.') return { err: 'That square is taken' }; b[c] = ch; }
    const row = c => Math.floor(c / N), flat = cells.every(c => row(c) === row(cells[0])), up = cells.every(c => c % N === cells[0] % N);
    if (!flat && !up) return { err: 'Tiles must go in one row or column' };
    const step = flat ? 1 : N;
    for (let c = cells[0]; c <= cells[cells.length - 1]; c += step) if (b[c] === '.') return { err: 'No gaps between your tiles' };
    if (/^\.+$/.test(board)) {
      if (!cells.includes(MID)) return { err: 'The first word must cover the center' };
      if (cells.length < 2) return { err: 'The first word needs two letters' };
    } else if (!cells.some(c => [[c % N > 0, -1], [c % N < N - 1, 1], [c >= N, -N], [c < N * (N - 1), N]].some(([ok, d]) => ok && board[c + d] !== '.'))) return { err: 'Connect to a word on the board' };
    const words = []; let score = 0;
    const read = (c, st) => {
      const first = st === 1 ? row(c) * N : c % N, last = first + st * (N - 1);
      while (c > first && b[c - st] !== '.') c -= st;
      let w = '', sum = 0, mul = 1;
      for (; c <= last && b[c] !== '.'; c += st) {
        let v = value(b[c]); const k = board[c] === '.' ? BONUS[c] : '.';
        if (k === 'l') v *= 2; else if (k === 'L') v *= 3; else if (k === 'w') mul *= 2; else if (k === 'W') mul *= 3;
        w += b[c]; sum += v;
      }
      if (w.length > 1) { words.push(w.toUpperCase()); score += sum * mul; }
    };
    read(cells[0], step); cells.forEach(c => read(c, N + 1 - step));
    const sweep = tiles.length === HAND;
    return { board: b.join(''), words, score: score + (sweep ? SWEEP : 0), sweep };
  }
  const api = { N, MID, HAND, SWEEP, VALUES, BONUS, value, play, start: () => '.'.repeat(N * N) };
  if (typeof module !== 'undefined') module.exports = api; else root.Tiles = api;
})(this);
