// Mancala (Kalah) rules, mirrored from wv_mancala_apply in db/boards.sql. The server is the referee;
// this copy drives the animation, the landing preview and instant feedback on your own moves.
// Cells: 0-5 seat 0's pits, 6 seat 0's store, 7-12 seat 1's pits, 13 seat 1's store.
(function (root) {
  const start = () => [4, 4, 4, 4, 4, 4, 0, 4, 4, 4, 4, 4, 4, 0];
  const store = seat => seat * 7 + 6;
  const owns = (seat, pit) => pit >= seat * 7 && pit < seat * 7 + 6;
  function play(board, seat, pit) {
    if (!owns(seat, pit) || !board[pit]) return null;
    const b = board.slice(), path = []; let pos = pit, hand = b[pit], capture = null, next = 1 - seat;
    b[pit] = 0;
    while (hand) { pos = (pos + 1) % 14; if (pos === store(1 - seat)) continue; b[pos]++; hand--; path.push(pos); }
    if (pos === store(seat)) next = seat;
    else if (owns(seat, pos) && b[pos] === 1 && b[12 - pos]) {
      capture = { from: [pos, 12 - pos], n: b[12 - pos] + 1 };
      b[store(seat)] += capture.n; b[pos] = b[12 - pos] = 0;
    }
    const sum = s => b.slice(s * 7, s * 7 + 6).reduce((x, y) => x + y, 0);
    const over = !sum(0) || !sum(1), swept = [];
    if (over) for (const s of [0, 1]) for (let i = s * 7; i < s * 7 + 6; i++) if (b[i]) { swept.push(i); b[store(s)] += b[i]; b[i] = 0; }
    return { board: b, path, capture, next, over, swept };
  }
  const api = { start, store, owns, play };
  if (typeof module !== 'undefined') module.exports = api; else root.Mancala = api;
})(this);
