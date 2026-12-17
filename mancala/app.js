(() => {
'use strict';
const { $, el, me: who, settings, rpc, nice, toast } = VS, M = window.Mancala;
const TITLE = document.title, COLORS = ['#7d6eff', '#f7517f', '#1fbf8a', '#f2a33a', '#3aa9ee'];
const q = new URLSearchParams(location.search);

let latest = null;   // newest state known: the server's, or ours plus a move we just made
let view = null;     // what is on the board: { match, n, board, pits: [stone elements per cell] }
let code = null, watchOnly = false, poke = () => {}, sending = false, running = false, armed = 0;
const pitEls = [], wait = ms => new Promise(r => setTimeout(r, ms));
const still = () => document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches;
const seat = () => latest.me ?? 0;   // spectators sit on seat 0's side
const playing = () => latest.me != null;
const nameOf = s => (latest.players[s] || {}).name || 'Rival';
const myTurn = () => playing() && !latest.finished && !!latest.players[1] && latest.turn === latest.me;
const ready = () => view && latest && !running && !sending && myTurn();

// ---------- board and stones ----------
function buildBoard() {
  const t = $('#table');
  for (let i = 0; i < 14; i++) {
    const store = i % 7 === 6, r = (i - seat() * 7 + 14) % 14;
    const p = el(store ? 'div' : 'button', 'pit' + (store ? ' store' : '') + (r > 6 ? ' top' : ''), el('span', 'n', '0'));
    const set = (k, v) => p.style.setProperty(k, v);
    if (store) { set('--lc', r === 6 ? 8 : 1); set('--lr', '1 / 3'); set('--pc', '1 / 3'); set('--pr', r === 6 ? 8 : 1); p.setAttribute('role', 'img'); }
    else {
      set('--lc', r < 6 ? r + 2 : 14 - r); set('--lr', r < 6 ? 2 : 1); set('--pc', r < 6 ? 1 : 2); set('--pr', r < 6 ? r + 2 : 14 - r);
      p.type = 'button'; p.onclick = () => move(i);
      p.onpointerenter = p.onfocus = () => preview(i); p.onpointerleave = p.onblur = () => preview(null);
    }
    pitEls.push(p); t.append(p);
  }
}
// Where stone k of n rests inside a cell, as a transform.
function spot(i, k, n) {
  const p = pitEls[i], store = i % 7 === 6, rx = p.offsetWidth / 2, ry = p.offsetHeight / 2;
  const d = Math.sqrt((k + .5) / Math.max(n, store ? 10 : 5)) * (store ? .66 : .56), a = k * 2.4 + i;
  return `translate(${(p.offsetLeft + rx + Math.cos(a) * d * rx).toFixed(1)}px, ${(p.offsetTop + ry + Math.sin(a) * d * ry).toFixed(1)}px)`;
}
function settle(i) { const s = view.pits[i]; s.forEach((e, k) => { e.style.transform = spot(i, k, s.length); }); label(i); }
function label(i) {
  const n = view.pits[i].length, p = pitEls[i], s = i < 7 ? 0 : 1; p.firstChild.textContent = n;
  const owner = playing() && s === seat() ? 'Your' : `${nameOf(s)}’s`;
  p.setAttribute('aria-label', `${owner} ${i % 7 === 6 ? 'store' : 'pit ' + (i % 7 + 1)}, ${n} stones`);
}
function layout() {
  if (!view || !pitEls[0].offsetWidth) return;
  $('#table').style.setProperty('--s', Math.round(Math.min(pitEls[0].offsetWidth * .28, pitEls[0].offsetHeight * .36)) + 'px');
  for (let i = 0; i < 14; i++) settle(i);
}
// Put the board straight to a position, reusing the 48 stones.
function snap(s) {
  const layer = $('#stones'), pool = view ? view.pits.flat() : [];
  if (!view) { layer.className = 'cold'; requestAnimationFrame(() => requestAnimationFrame(() => { layer.className = ''; })); }   // first paint: no slide-in
  while (pool.length < 48) { const e = el('div', 'stone'); e.style.setProperty('--c', COLORS[pool.length * 7 % 5]); layer.append(e); pool.push(e); }
  view = { match: s.match, n: s.moves.length, board: s.state.board.slice(), pits: s.state.board.map(n => pool.splice(0, n)) };
  layout();
}
function hop(e, to, ms, delay, lift) {
  const from = e.style.transform, xy = t => t.match(/-?[\d.]+/g).map(Number), a = xy(from), b = xy(to);
  e.style.transition = 'none'; e.style.transform = to; e.style.zIndex = 5;
  e.animate([{ transform: from + ' scale(1)' }, { transform: `translate(${(a[0] + b[0]) / 2}px, ${(a[1] + b[1]) / 2 - lift}px) scale(1.4)`, offset: .5 }, { transform: to + ' scale(1)' }],
    { duration: ms, delay, easing: 'cubic-bezier(.35,.1,.4,1)', fill: 'backwards' });
  return wait(ms + delay).then(() => { e.style.transition = ''; e.style.zIndex = ''; });
}
async function gather(cells, store, ms) {
  const moving = cells.flatMap(c => view.pits[c].splice(0)), s = view.pits[store], base = s.length;
  cells.forEach(label);
  await Promise.all(moving.map((e, k) => hop(e, spot(store, base + k, base + moving.length), ms, k * 45, 46).then(() => VS.click(k + 3))));
  s.push(...moving); settle(store);
}
async function sow(pit, by) {
  const r = M.play(view.board, by, pit);
  if (!r) return false;
  preview(null); mark(null);
  const hand = view.pits[pit].splice(0), mine = playing() && by === seat(); label(pit);
  await Promise.all(r.path.map(async (c, k) => {
    const at = view.pits[c].length + r.path.slice(0, k).filter(x => x === c).length;
    await hop(hand[k], spot(c, at, at + 1), 330, k * 125, 52);
    view.pits[c].push(hand[k]); settle(c); VS.click(k);
  }));
  mark(r.path[r.path.length - 1]);
  if (r.capture) {
    await wait(160);
    toast(`${mine ? 'You' : nameOf(by)} stole ${r.capture.n - 1}${mine ? '!' : ''}`);
    await gather(r.capture.from, M.store(by), 420);
  }
  if (r.over) { await wait(220); await Promise.all([0, 1].map(s => gather(r.swept.filter(c => M.owns(s, c)), M.store(s), 480))); }
  else if (r.next === by && mine) toast('In your store — go again');
  view.board = r.board; view.n++;
  return true;
}
function mark(i) { pitEls.forEach((p, k) => p.classList.toggle('last', k === i)); }
function preview(i) {
  pitEls.forEach(p => p.classList.remove('land'));
  if (i === null || !ready() || !M.owns(seat(), i) || !view.board[i]) return;
  const r = M.play(view.board, seat(), i); pitEls[r.path[r.path.length - 1]].classList.add('land');
}

// ---------- new match: stones tumble off, fresh ones drop in ----------
async function sweep(s) {
  if (still()) { snap(s); mark(null); return; }
  const fx = $('#fx'), ghosts = view.pits.flat().map(e => {
    const r = e.getBoundingClientRect(), g = e.cloneNode(); e.style.opacity = 0;
    Object.assign(g.style, { margin: 0, transition: 'none', transform: 'none', width: r.width + 'px', height: r.height + 'px', left: r.left + 'px', top: r.top + 'px' }); fx.append(g);
    const dir = r.left + r.width / 2 < innerWidth / 2 ? -1 : 1;
    return { g, t0: Math.random() * 260, x: 0, y: 0, vx: dir * (120 + Math.random() * 520), vy: -(300 + Math.random() * 480) };
  });
  const start = performance.now(); let last = start;
  requestAnimationFrame(function step(now) {
    const dt = Math.min(.034, Math.max(0, now - last) / 1000); last = now; let alive = false;
    for (const o of ghosts) {
      if (o.done) continue;
      alive = true; if (now - start < o.t0) continue;
      o.vy += 2300 * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.g.style.transform = `translate(${o.x}px,${o.y}px)`;
      if (o.y > innerHeight + 100 || now - start > 4000) { o.g.remove(); o.done = true; }
    }
    if (alive) requestAnimationFrame(step);
  });
  await wait(520); snap(s); mark(null);
  await Promise.all(view.pits.flatMap((p, i) => p.map((e, k) => {
    const to = e.style.transform, delay = (i % 7) * 55 + k * 40; e.style.opacity = '';
    e.animate([{ transform: to + ' translateY(-260px)', opacity: 0 }, { transform: to + ' translateY(0)', opacity: 1, offset: .7 }, { transform: to + ' translateY(-9px)', opacity: 1, offset: .84 }, { transform: to + ' translateY(0)', opacity: 1 }],
      { duration: 460, delay, fill: 'backwards' });
    return wait(460 + delay);
  })));
}

// ---------- keeping the board in step with the room ----------
function accept(s) {
  const p = latest;
  if (p && (s.match < p.match || (s.match === p.match && (s.moves.length < p.moves.length || (p.finished && !s.finished))))) return;
  latest = s;
  if (p) notify(p, s);
  run();
}
function notify(p, s) {
  const first = s.me === s.turn ? 'you go first' : `${nameOf(s.turn)} goes first`;
  if (!p.players[1] && s.players[1]) { if (s.me !== 1) toast(`${nameOf(1)} joined — ${first}`); if (settings.nudge) VS.blip(); }
  else if (s.match > p.match) toast(`Match ${s.match} — ${first}`);
  else if (s.me != null && p.turn !== s.me && s.moves.length > p.moves.length && (s.finished || s.turn === s.me) && settings.nudge) {
    if (!s.finished) toast(`${nameOf(1 - s.me)} played — your move`, 'nudge');
    VS.blip();
    if (document.hidden) document.title = (s.finished ? '● Match over' : '● Your move') + ' · Mancala';
    if (navigator.vibrate) try { navigator.vibrate(40); } catch {}
  }
}
// Plays whatever moves the board has not shown yet, one after another.
async function run() {
  if (running) return;
  running = true; paint();
  try {
    for (;;) {
      const s = latest;
      if (!view) snap(s);
      else if (view.match !== s.match) await sweep({ ...s, moves: [], state: { board: M.start() } });
      else if (view.n < s.moves.length) {
        const pit = s.moves[view.n];   // a pit belongs to one seat, so it also says who moved
        if (still() || !await sow(pit, pit < 7 ? 0 : 1)) snap(s);
      } else {
        if (view.board.join() !== s.state.board.join()) snap(s);
        if (s === latest) break;
      }
      paint();
    }
  } finally { running = false; }
  paint();
}
async function move(pit) {
  if (latest && !latest.players[1]) return toast('Waiting for someone to join first');
  if (!ready() || !M.owns(seat(), pit)) return;
  const s = latest, r = M.play(view.board, seat(), pit); if (!r) return;
  sending = true;
  latest = { ...s, moves: [...s.moves, pit], state: { ...s.state, board: r.board }, turn: r.over ? -1 : r.next };
  run();
  try {
    const n = await rpc('wv_b_move', { p_secret: who.player.secret, p_code: code, p_match: s.match, p_n: s.moves.length, p_move: pit });
    sending = false; accept(n); poke();
  } catch (e) {
    toast(nice(e));
    while (running) await wait(60);
    latest = s; try { latest = await fetchState(); } catch {}
    sending = false; snap(latest);
  }
  if (!running) paint();
}
async function next(b) {
  b.disabled = true;
  try { accept(await rpc('wv_b_next', { p_secret: who.player.secret, p_code: code, p_match: latest.match })); poke(); } catch (e) { toast(nice(e)); b.disabled = false; }
}
const fetchState = () => rpc('wv_b_state', { p_secret: who.player ? who.player.secret : null, p_code: code });
async function refresh() { if (!code || sending) return; try { const s = await fetchState(); if (!sending) accept(s); } catch {} }

// ---------- everything around the board ----------
// Replace a block only when its content changed, so polls never restart animations or drop focus.
function swap(box, kids) {
  const k = kids.map(x => x.outerHTML).join('');
  if (box._k !== k) { box._k = k; box.replaceChildren(...kids); }
}
function paint() {
  const s = latest, m = seat(), can = ready();
  pitEls.forEach((p, i) => { if (i % 7 === 6) return; const ok = !!can && M.owns(m, i) && view.board[i] > 0; p.classList.toggle('can', ok); p.setAttribute('aria-disabled', !ok); });
  $('#matchTag').textContent = 'Match ' + s.match;
  [['#plateBot', m], ['#plateTop', 1 - m]].forEach(([sel, x]) => {
    const p = $(sel), pl = s.players[x], on = !!pl && pl.online, turn = !s.finished && !!s.players[1] && s.turn === x;
    p.classList.toggle('on', on); p.classList.toggle('turn', turn);
    p.querySelector('.who').textContent = !pl ? 'Waiting for a rival' : playing() && x === m ? `${pl.name} (you)` : pl.name;
    p.querySelector('.note').textContent = !pl ? '' : turn ? 'To move' : on ? '' : 'Away';
  });
  status(s, m);
  if (!running) record(s, m);
  $('#resign').hidden = !(playing() && !s.finished && s.players[1]);
}
function status(s, m) {
  const b = s.state.board, kids = [];
  if (!s.players[1]) {
    kids.push(el('span', '', 'Send your rival the link. The match starts when they open it.'));
    const l = el('button', 'btn primary', 'Copy invite link'); l.onclick = () => link(false); kids.push(l);
  } else if (s.finished && !running) {
    const a = b[M.store(m)], z = b[M.store(1 - m)], w = s.winner; let head;
    if (s.ended === 'resigned') head = !playing() ? `${nameOf(1 - w)} resigned — ${nameOf(w)} wins` : w === m ? `${nameOf(1 - m)} resigned — you win` : 'You resigned';
    else if (w === null) head = `A tie, ${a} each`;
    else head = `${playing() && w === m ? 'You win' : nameOf(w) + ' wins'} ${Math.max(a, z)}–${Math.min(a, z)}`;
    const r = el('div', 'result', el('span', 'head', head));
    if (playing()) { const n = el('button', 'btn primary', 'Next match →'); n.onclick = () => next(n); r.append(n); }
    kids.push(r);
  } else if (s.finished || s.turn === -1) kids.push(el('span', '', 'Counting the last stones…'));
  else if (!playing()) kids.push(el('span', '', `Spectating — ${nameOf(s.turn)} to move`));
  else if (s.turn === m) kids.push(el('span', '', el('strong', '', 'Your move'), ' — pick one of your glowing pits'));
  else kids.push(el('span', '', s.players[1 - m].online ? `${nameOf(1 - m)} is thinking` : `${nameOf(1 - m)} is away. The match will keep until they are back.`));
  swap($('#status'), kids);
}
function record(s, m) {
  $('#minePanel').hidden = !playing();
  if (!playing()) return swap($('#h2h'), [el('p', 'empty', s.players[1] ? `In this room: ${nameOf(0)} ${s.tally.w}, ${nameOf(1)} ${s.tally.l}, ties ${s.tally.t}` : 'Waiting for players')]);
  const stats = el('a', '', 'All your stats'); stats.href = '../stats/';
  if (!s.h2h) swap($('#h2h'), [el('p', 'empty', 'Your record against each rival shows up here once they join.')]);
  else {
    const a = s.all, h = s.h2h, more = a.w + a.l + a.t > h.w + h.l + h.t;
    swap($('#h2h'), [el('div', 'vs', el('div', 'who', `You vs ${nameOf(1 - m)}`), VS.wtl(h)), el('p', 'allgames', more ? `Across all games: ${a.w} won, ${a.t} tied, ${a.l} lost. ` : '', stats)]);
  }
  const t = s.totals;
  if (!t.played) return swap($('#mine'), [el('p', 'empty', 'Finish a match to start your record.')]);
  const d = el('dl', 'nums');
  [['Matches', t.played], ['Average stones', t.avg], ['Best haul', t.best], ['Biggest win', t.margin == null ? null : '+' + t.margin], ['Won by stealing', t.cap], ['Extra turns', t.extra]]
    .forEach(([k, v]) => { if (v != null) d.append(el('dt', '', k), el('dd', '', v)); });
  swap($('#mine'), [VS.form(t.form), d]);
}
const link = w => VS.copy(`${location.origin}${location.pathname}?room=${code}${w ? '&watch=1' : ''}`, w ? 'Spectator link copied' : 'Invite link copied');
$('#roomChip').onclick = () => link(watchOnly);
$('#watchCopy').onclick = () => link(true);
$('#resign').onclick = async e => {
  const b = e.currentTarget;
  if (Date.now() - armed > 4000) { armed = Date.now(); b.textContent = 'Sure? Counts as a loss'; setTimeout(() => { b.textContent = 'Resign'; }, 4000); return; }
  armed = 0; b.textContent = 'Resign';
  try { accept(await rpc('wv_b_resign', { p_secret: who.player.secret, p_code: code, p_match: latest.match })); poke(); } catch (err) { toast(nice(err)); }
};

// ---------- rooms and boot ----------
function enter(s) {
  code = s.code; latest = s;
  history.replaceState(null, '', `?room=${code}${watchOnly ? '&watch=1' : ''}`);
  $('#home').hidden = true; $('#game').hidden = false; $('#roomCode').textContent = code;
  if (!playing()) toast('You are watching this match');
  buildBoard(); run();
  poke = VS.live('wvb:' + code, refresh); setInterval(refresh, 4000);
  new ResizeObserver(() => { if (!running) layout(); }).observe($('#table'));
}
async function join(c) {
  try { enter(await rpc('wv_b_join', { p_secret: who.player.secret, p_code: c })); }
  catch (e) { if (e.message !== 'room not found') throw e; await VS.goRoom(c, '../'); }
}
async function watch(c) {
  watchOnly = true; code = c;
  try { enter(await fetchState()); } catch (e) { watchOnly = false; code = null; if (e.message !== 'room not found') throw e; await VS.goRoom(c, '../', true); }
}
const create = async () => enter(await rpc('wv_b_create', { p_secret: who.player.secret, p_game: 'mancala' }));
async function go(fn, needName) {
  const bs = [$('#createBtn'), $('#joinBtn'), $('#watchBtn')]; bs.forEach(b => { b.disabled = true; });
  try { if (needName) await VS.ensurePlayer($('#nameIn').value); await fn(); } catch (e) { toast(nice(e)); if (needName && !who.player) $('#nameIn').focus(); }
  bs.forEach(b => { b.disabled = false; });
}
const typed = fn => { const c = $('#codeIn').value.trim().toUpperCase(); if (c.length < 5) toast('Enter the 5-letter room code'); else fn(c); };
$('#createBtn').onclick = () => go(create, true);
$('#joinBtn').onclick = () => typed(c => go(() => join(c), true));
$('#watchBtn').onclick = () => typed(c => go(() => watch(c), false));
$('#codeIn').onkeydown = e => { if (e.key === 'Enter') $('#joinBtn').click(); };
$('#nameIn').onkeydown = e => { if (e.key === 'Enter') (room ? $('#joinBtn') : $('#createBtn')).click(); };
VS.settingsButton($('#gear'), async () => { await refresh(); poke(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { document.title = TITLE; refresh(); } });

const room = (q.get('room') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5);
(async () => {
  await VS.checkPlayer();
  if (who.player) $('#nameIn').value = who.player.name;
  try {
    if (room && q.has('watch')) return await watch(room);
    if (room && who.player) return await join(room);
    if (q.has('new') && who.player) return await create();
  } catch (e) { toast(nice(e)); history.replaceState(null, '', location.pathname); }
  if (room && !who.player) { $('#codeIn').value = room; const p = $('#invite'); p.hidden = false; p.textContent = `You’ve been challenged in room ${room}. Pick a name and hit Join.`; }
  $('#home').hidden = false;
  if (!who.player) $('#nameIn').focus();
})();
})();
