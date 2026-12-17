// Color Sort rules. A board is text: tubes separated by "/", each tube's balls from the bottom up, one letter per color.
// wv_sort_run in db/boards.sql is the server's copy; keep the two the same.
(root => {
'use strict';
const CAP = 4;
const run = x => { let n = 0; while (n < x.length && x[x.length - 1 - n] === x[x.length - 1]) n++; return n; };   // same-color balls on top
// How many balls tube f would send to tube g; 0 if that is not allowed.
function count(t, f, g) {
  const x = t[f], y = t[g];
  if (f === g || x === undefined || y === undefined || !x) return 0;
  const n = run(x);
  if (!y) return n === x.length ? 0 : n;      // a tube already down to one color gains nothing from an empty one
  return y[y.length - 1] === x[x.length - 1] ? Math.min(n, CAP - y.length) : 0;
}
function pour(t, f, g) {
  const n = count(t, f, g); if (!n) return null;
  const u = t.slice(); u[f] = t[f].slice(0, -n); u[g] = t[g] + t[f].slice(-n); return u;
}
const full = x => x.length === CAP && run(x) === CAP;
const sorted = t => t.filter(full).length;
const done = t => t.every(x => !x || full(x));
function play(start, moves) { let t = start.split('/'); for (const [f, g] of moves) { t = pour(t, f, g); if (!t) return null; } return t; }
const stuck = t => !done(t) && !t.some((_, f) => t.some((_, g) => count(t, f, g)));
root.Sort = { CAP, run, count, pour, full, sorted, done, play, stuck };
if (typeof module !== 'undefined') module.exports = root.Sort;
})(typeof window === 'undefined' ? globalThis : window);
