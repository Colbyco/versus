(() => {
'use strict';
const { $, el, me, rpc, nice } = VS;
const gname = id => (VS_GAMES.find(g => g.id === id) || { name: id }).name;
const sec = (title, ...kids) => el('section', '', el('h2', '', title), ...kids);
const nums = rows => { const d = el('dl', 'nums'); rows.forEach(([k, v]) => { if (v != null) d.append(el('dt', '', k), el('dd', '', v)); }); return d; };
const line = r => `${r.w} W · ${r.t} T · ${r.l} L`;
const add = list => list.reduce((a, r) => ({ w: a.w + r.w, l: a.l + r.l, t: a.t + r.t }), { w: 0, l: 0, t: 0 });

function byGame(rows) { const b = el('div', 'bygame'); rows.forEach(([id, r]) => b.append(el('div', '', el('span', '', gname(id)), el('b', '', line(r))))); return b; }

// One panel of game-specific numbers per game. A new game adds its own entry here.
const panels = {
  words(w) {
    if (!w.played) return [el('p', 'empty', 'No finished rounds yet.')];
    const keys = ['1', '2', '3', '4', '5', '6', 'x'], max = Math.max(1, ...keys.map(k => w.hist[k] || 0)), box = el('div');
    keys.forEach(k => {
      const c = w.hist[k] || 0, bar = el('div', 'bar', c); bar.style.width = (c ? Math.max(10, c / max * 100) : 0) + '%';
      const r = el('div', 'hrow', el('span', '', k === 'x' ? '✕' : k), bar); r.title = k === 'x' ? `Missed: ${c}` : `Solved in ${k}: ${c}`; box.append(r);
    });
    return [box, nums([['Rounds', w.played], ['Solved', Math.round(w.solved / w.played * 100) + '%'], ['Average guesses', w.avg]])];
  },
  mancala(m) {
    if (!m.played) return [el('p', 'empty', 'No finished matches yet.')];
    return [VS.form(m.form), nums([['Matches', m.played], ['Win rate', Math.round(m.w / m.played * 100) + '%'], ['Average stones', m.avg], ['Best haul', m.best], ['Biggest win', m.margin == null ? null : '+' + m.margin], ['Won by stealing', m.cap], ['Extra turns', m.extra]])];
  },
  four(f) {
    if (!f.played) return [el('p', 'empty', 'No finished matches yet.')];
    return [VS.form(f.form), nums([['Matches', f.played], ['Win rate', Math.round(f.w / f.played * 100) + '%'], ['Quickest win', f.fastest == null ? null : f.fastest + ' discs'], ['Won across', f.h], ['Won straight up', f.v], ['Won on a diagonal', f.d]])];
  },
  tiles(t) {
    if (!t.played) return [el('p', 'empty', 'No finished matches yet.')];
    return [VS.form(t.form), nums([['Matches', t.played], ['Win rate', Math.round(t.w / t.played * 100) + '%'], ['Average score', t.avg], ['High score', t.high], ['Biggest win', t.margin == null ? null : '+' + t.margin], ['Best word', t.best ? `${t.best.w} ${t.best.s}` : null], ['All-seven plays', t.sweeps]])];
  },
  checkers(c) {
    if (!c.played) return [el('p', 'empty', 'No finished matches yet.')];
    return [VS.form(c.form), nums([['Matches', c.played], ['Win rate', Math.round(c.w / c.played * 100) + '%'], ['Most pieces left in a win', c.left], ['Longest jump', c.jump || null], ['Pieces taken', c.taken], ['Kings crowned', c.kings]])];
  },
  chess(c) {
    if (!c.played) return [el('p', 'empty', 'No finished matches yet.')];
    return [VS.form(c.form), nums([['Matches', c.played], ['Win rate', Math.round(c.w / c.played * 100) + '%'], ['Checkmates', c.mates], ['Quickest checkmate', c.fastest == null ? null : c.fastest + ' moves'], ['Wins as White', c.white ? `${c.ww} of ${c.white}` : null], ['Wins as Black', c.black ? `${c.bw} of ${c.black}` : null], ['Pawns promoted', c.promo]])];
  },
  sort(c) {
    if (!c.played) return [el('p', 'empty', 'No finished matches yet.')];
    return [VS.form(c.form), nums([['Matches', c.played], ['Win rate', Math.round(c.w / c.played * 100) + '%'], ['Average moves', c.avg], ['Fewest moves', c.best], ['Average over the shortest', c.over == null ? null : '+' + c.over], ['Perfect sorts', c.perfect]])];
  },
  last(c) {
    if (!c.played) return [el('p', 'empty', 'No finished matches yet.')];
    return [VS.form(c.form), nums([['Matches', c.played], ['Win rate', Math.round(c.w / c.played * 100) + '%'], ['Rival left holding, on average', c.avg], ['Most a rival was left holding', c.best], ['Cards picked up per match', c.drawn], ['Wins without picking up', c.clean]])];
  },
  hue(c) {
    if (!c.played) return [el('p', 'empty', 'No finished matches yet.')];
    return [VS.form(c.form), nums([['Matches', c.played], ['Win rate', Math.round(c.w / c.played * 100) + '%'], ['Average swaps', c.avg], ['Fewest swaps', c.best], ['Average over the shortest', c.over == null ? null : '+' + c.over], ['Perfect boards', c.perfect]])];
  },
  sol(c) {
    if (!c.played) return [el('p', 'empty', 'No finished matches yet.')];
    return [VS.form(c.form), nums([['Matches', c.played], ['Win rate', Math.round(c.w / c.played * 100) + '%'], ['Tables cleared', c.cleared], ['Average cards home', c.avg], ['Fewest moves to clear', c.best]])];
  },
  crib(c) {
    if (!c.played) return [el('p', 'empty', 'No finished matches yet.')];
    return [VS.form(c.form), nums([['Matches', c.played], ['Win rate', Math.round(c.w / c.played * 100) + '%'], ['Skunks', c.skunks], ['Biggest win', c.margin == null ? null : '+' + c.margin], ['Best hand', c.best], ['Average hand', c.hand], ['Average crib', c.crib], ['Pegged per deal', c.peg], ['Taken on miscounts', c.mug || null]])];
  },
};
const score = r => r.game === 'words' ? `${r.score === 'X' ? '✕' : r.score} vs ${r.opp_score === 'X' ? '✕' : r.opp_score} guesses` : r.note === 'resigned' ? 'Resigned' : r.game === 'chess' ? ({ mate: `Checkmate in ${r.detail.moves}`, stale: 'Stalemate', material: 'Too few pieces', repeat: 'Repetition', fifty: '50-move rule' }[r.detail.why] || 'Draw agreed') : r.game === 'four' ? (r.outcome === 't' ? 'Board full' : `${r.detail.discs} discs`) : r.game === 'checkers' ? `${r.detail.left} left vs ${12 - r.detail.taken}` : r.game === 'sort' ? `${r.score} vs ${r.opp_score} moves` : r.game === 'sol' ? `${r.score} vs ${r.opp_score} cards home` : r.game === 'hue' ? `${r.score} vs ${r.opp_score} swaps` : r.game === 'last' ? (r.outcome === 'w' ? `Rival left holding ${r.score}` : r.outcome === 'l' ? `Left holding ${r.opp_score}` : 'Nothing left to play') : `${r.score}–${r.opp_score}`;
const when = t => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

function draw(p) {
  const main = $('#main'), all = add(p.rivals), games = {};
  p.rivals.forEach(r => { for (const id in r.by) (games[id] = games[id] || []).push(r.by[id]); });
  const head = el('div', '', el('h1', '', `${p.name}’s record`));
  if (!p.rivals.length && !p.words.played) {
    const a = el('a', 'btn primary', 'Browse the games'); a.href = '../';
    return main.replaceChildren(head, el('p', 'empty', 'Nothing here yet. Finish a match against someone and it will show up.'), el('div', '', a));
  }
  const order = VS_GAMES.filter(g => games[g.id]).map(g => [g.id, add(games[g.id])]);
  const out = [head, sec('All games', el('div', 'panel', VS.wtl(all), byGame(order)))];
  if (p.rivals.length) out.push(sec('Rivals', el('div', 'cols', ...p.rivals.map(r => el('div', 'panel', el('p', 'rname', r.name), VS.wtl(r), byGame(VS_GAMES.filter(g => r.by[g.id]).map(g => [g.id, r.by[g.id]])))))));
  out.push(sec('By game', el('div', 'cols', ...VS_GAMES.filter(g => panels[g.id] && p[g.id]).map(g => el('div', 'panel', el('p', 'rname', g.name), ...panels[g.id](p[g.id]))))));
  if (p.recent.length) {
    const body = el('tbody'); p.recent.forEach(r => body.append(el('tr', '', el('td', 'out ' + r.outcome, { w: 'Won', l: 'Lost', t: 'Tied' }[r.outcome]), el('td', '', r.rival), el('td', '', gname(r.game)), el('td', '', score(r) + (r.game === 'words' ? ` · ${r.note.toUpperCase()}` : '')), el('td', '', when(r.at)))));
    out.push(sec('Recent results', el('div', 'panel tablewrap', el('table', '', el('thead', '', el('tr', '', ...['Result', 'Rival', 'Game', 'Score', 'Date'].map(h => el('th', '', h)))), body))));
  }
  main.replaceChildren(...out);
}
async function load() {
  await VS.checkPlayer();
  if (!me.player) {
    const a = el('a', 'btn primary', 'Go to the games'); a.href = '../';
    return $('#main').replaceChildren(el('h1', '', 'No record on this device yet'), el('p', 'empty', 'Pick a name and play a match. If you already play on another device, open Settings there, copy your player key, and paste it into Settings here.'), el('div', '', a));
  }
  try { draw(await rpc('wv_profile', { p_secret: me.player.secret })); }
  catch (e) { const b = el('button', 'btn', 'Try again'); b.onclick = load; $('#main').replaceChildren(el('p', 'empty', nice(e)), el('div', '', b)); }
}
VS.settingsButton($('#gear'), load);
load();
})();
