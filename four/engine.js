// Four in a Row rules, mirrored from wv_four_apply in db/boards.sql. The server is the referee.
// Cells run left to right from the bottom row: cell = row * 7 + column. -1 is empty, else the seat that owns it.
(function (root) {
  const start = () => Array(42).fill(-1);
  function land(board, col) { for (let r = 0; r < 6; r++) if (board[r * 7 + col] === -1) return r * 7 + col; return -1; }
  function play(board, seat, col) {
    const cell = col >= 0 && col < 7 ? land(board, col) : -1;
    if (cell < 0) return null;
    const b = board.slice(), r = Math.floor(cell / 7), line = new Set(); let dir = null; b[cell] = seat;
    [[1, 0, 'h'], [0, 1, 'v'], [1, 1, 'd'], [1, -1, 'd']].forEach(([dc, dr, name]) => {
      const run = [cell];
      for (const s of [1, -1]) for (let c = col + s * dc, y = r + s * dr; c >= 0 && c < 7 && y >= 0 && y < 6 && b[y * 7 + c] === seat; c += s * dc, y += s * dr) run.push(y * 7 + c);
      if (run.length >= 4) { run.forEach(x => line.add(x)); dir = dir || name; }
    });
    return { board: b, cell, line: [...line].sort((x, y) => x - y), dir, next: 1 - seat, over: line.size > 0 || !b.includes(-1) };
  }
  const api = { start, land, play };
  if (typeof module !== 'undefined') module.exports = api; else root.Four = api;
})(this);
