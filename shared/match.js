// Everything a two-player, turn-based game page needs apart from its board: the start screen, joining and
// watching, turns, nudges, rematches, resigning and the record panels. A game calls VSMatch({...}) with:
//   id, word, tag, rules      catalog id, logo word, one-line pitch, how-to-play lines (trusted HTML)
//   hint                      what to do on your turn, after "Your move — "; a string or a function returning one
//   build(m)                  create the board inside m.table; call m.move(x) when the player picks a move
//   snap(m, s)                show state s at once, no animation
//   play(m, s, i)             animate move s.moves[i] from the position before it; return false if it cannot
//   same(m, s)                does the board show exactly state s?
//   reset(m, s)               clear the old match away and set up s, animated
//   local(m, s, move)         your own move applied to s: { state, turn, over }, or null if not allowed.
//                             Leave it out when only the server can judge a move; the board then waits for the answer.
//   points(m, seat)           running score to show beside a player's name (optional)
//   news(m, s)                describes the rival's latest move for the nudge (optional)
//   side                      { title, draw(m, s) } for an extra panel beside the board (optional)
//   paint(m, ready)           refresh highlights; ready is true when the player may move
//   layout(m)                 reposition after a resize (optional)
//   result(m, s)              headline for a finished match
//   draws                     true if players may offer each other a draw (wv_b_draw in db/boards.sql must allow the game too)
//   nums(t)                   [label, value] rows for the player's own numbers
// A game both players play at once, with no turns, sets race: true. Instead of snap/play/same/reset/local/hint it gives:
//   sync(m, s, fresh)         bring the board in line with s; fresh is true for the first state and for each new match
//   status(m, s)              the status line while the match is on: a string or an array of nodes
//   note(m, s, seat)          small text beside a player's name
//   solo()                    status line before a rival has joined
//   news(m, p, s)             a toast for what changed between states p and s, or null
//   acting(m, s, seat)        is it up to that seat to do something? Lights their name plate (optional)
//   busy()                    true while the board is still showing how the match ended, to hold the result back (optional)
//   again                     what a rematch brings, for the toast: "new puzzle" unless given
// and saves moves with m.send(fn, body), and calls m.refresh() to redraw the plates, status and side panel. Its state must carry a counter, state.v, that goes up with every change.
window.VSMatch = cfg => {
'use strict';
const { $, el, me: who, settings, rpc, nice, toast } = VS;
const game = VS_GAMES.find(g => g.id === cfg.id), q = new URLSearchParams(location.search);
const room = (q.get('room') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5);
const TITLE = document.title = `${game.name} · Versus`;

document.body.insertAdjacentHTML('afterbegin', `
<div id="fx" aria-hidden="true"></div>
<main id="home" hidden>
  <a class="chip" href="../">← All games</a>
  <h1 class="mark big">${cfg.word}<span>VERSUS</span></h1>
  <p class="tag">${cfg.tag}</p>
  <div class="card">
    <label for="nameIn">Your name</label>
    <input id="nameIn" maxlength="16" autocomplete="nickname" placeholder="e.g. Sam" spellcheck="false">
    <p id="invite" class="invite" hidden></p>
    <button id="createBtn" class="btn primary">Start a match</button>
    <div class="or"><span>or join with a code</span></div>
    <div class="joinrow">
      <input id="codeIn" maxlength="5" placeholder="CODE" autocomplete="off" spellcheck="false" aria-label="Room code">
      <button id="joinBtn" class="btn">Join</button>
      <button id="watchBtn" class="btn" title="Watch this room without playing">Watch</button>
    </div>
  </div>
</main>
<div id="game" hidden>
  <header>
    <a class="chip" href="../" title="All games" aria-label="All games">←<span class="wide">All games</span></a>
    <span class="mark">${cfg.word}<span>VERSUS</span></span>
    <span id="matchTag" class="chip quiet">Match 1</span>
    <span class="grow"></span>
    <button id="roomChip" class="chip" title="Copy link"><span class="wide">Room</span><b id="roomCode"></b></button>
    <button id="gear" class="icon"></button>
  </header>
  <div class="layout">
    <section id="center">
      <div class="plate" id="plateTop"><span class="who"></span><span class="note"></span><b class="pts"></b></div>
      <div id="table"></div>
      <div class="plate" id="plateBot"><span class="who"></span><span class="note"></span><b class="pts"></b></div>
      <div id="status" role="status" aria-live="polite"></div>
    </section>
    <aside id="record">
      ${cfg.side ? `<section class="panel"><h2>${cfg.side.title}</h2><div id="side"></div></section>` : ''}
      <section class="panel"><h2>Head to head</h2><div id="h2h"></div></section>
      <section class="panel" id="minePanel"><h2>Your ${game.name}</h2><div id="mine"></div></section>
      <section class="panel"><h2>How to play</h2><ul class="rules">${cfg.rules.map(r => `<li>${r}</li>`).join('')}</ul>
        <div class="foot"><button id="watchCopy" class="linkbtn">Copy spectator link</button>${cfg.draws ? '<button id="draw" class="linkbtn quiet">Offer a draw</button>' : ''}<button id="resign" class="linkbtn quiet">Resign</button></div>
      </section>
    </aside>
  </div>
</div>`);

let latest = null;    // newest state known: the server's, or ours plus a move we just made
let shown = null;     // what the board shows: { match, n } where n is the number of moves
let code = null, watchOnly = false, poke = () => {}, sending = false, running = false, armed = 0;
const wait = ms => new Promise(r => setTimeout(r, ms));
const m = {
  table: $('#table'), fx: $('#fx'), wait,
  get state() { return latest; },
  seat: () => latest.me ?? 0,                // spectators sit on seat 0's side
  playing: () => latest.me != null,
  nameOf: s => (latest.players[s] || {}).name || 'Rival',
  still: () => document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches,
  ready: () => !!(shown && latest && !running && !sending && m.playing() && !latest.finished && latest.players[1] && latest.turn === latest.me),
  move, tumble, send,
  refresh: () => { if (latest && shown) paint(); },
  hint: () => { if (latest) status(latest, latest.me); },   // redraw the status line after a change of hint
};
// Knocks elements off the table: each leaps from where it is, after its own delay, and falls off the page.
// list: [{ el, wait }]. prep(el) can fix styles that depended on the board it is leaving.
function tumble(list, prep) {
  const start = performance.now(); let last = start;
  const all = list.map(o => { const r = o.el.getBoundingClientRect(); return { e: o.el, wait: o.wait, x: r.left, y: r.top, a: 0, vx: (Math.random() - .5) * 420, vy: -120 - Math.random() * 320, va: (Math.random() - .5) * 500 }; });
  const draw = o => { o.e.style.transform = `translate(${o.x}px,${o.y}px) rotate(${o.a}deg)`; };
  all.forEach(o => { if (prep) prep(o.e); o.e.style.left = o.e.style.top = '0'; o.e.style.position = 'absolute'; draw(o); m.fx.append(o.e); });
  requestAnimationFrame(function step(now) {
    const dt = Math.min(.034, Math.max(0, now - last) / 1000); last = now; let alive = false;
    for (const o of all) {
      if (o.done) continue;
      alive = true; if (now - start < o.wait) continue;
      o.vy += 2100 * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.a += o.va * dt; draw(o);
      if (o.y > innerHeight + 80 || now - start > 4000) { o.e.remove(); o.done = true; }
    }
    if (alive) requestAnimationFrame(step);
  });
}

// ---------- keeping the board in step with the room ----------
function accept(s) {
  const p = latest;
  if (cfg.race ? p && (s.match < p.match || (s.match === p.match && (s.state.v < p.state.v || (p.finished && !s.finished)))) : p && (s.match < p.match || (s.match === p.match && (s.moves.length < p.moves.length || (p.finished && !s.finished))))) return;
  latest = s;
  if (p) notify(p, s);
  run();
}
function notify(p, s) {
  if (s.me != null && s.match === p.match && !s.finished && s.offer !== p.offer) {
    if (s.offer === 1 - s.me) { toast(`${m.nameOf(s.offer)} offers a draw`, 'nudge'); if (settings.nudge) VS.blip(); }
    else if (p.offer === s.me) toast(`${m.nameOf(1 - s.me)} turned down the draw`);
  }
  if (cfg.race) {
    const t = !p.players[1] && s.players[1] ? (s.me !== 1 ? `${m.nameOf(1)} joined` : null) : s.match > p.match ? `Match ${s.match} — ${cfg.again || 'new puzzle'}` : cfg.news(m, p, s);
    if (!t) return;
    toast(t, 'nudge');
    if (s.me != null && settings.nudge) { VS.blip(); if (document.hidden) document.title = `● ${t} · ${game.name}`; }
    return;
  }
  const first = s.me === s.turn ? 'you go first' : `${m.nameOf(s.turn)} goes first`;
  if (!p.players[1] && s.players[1]) { if (s.me !== 1) toast(`${m.nameOf(1)} joined — ${first}`); if (settings.nudge) VS.blip(); }
  else if (s.match > p.match) toast(`Match ${s.match} — ${first}`);
  else if (s.me != null && p.turn !== s.me && s.moves.length > p.moves.length && (s.finished || s.turn === s.me) && settings.nudge) {
    if (!s.finished) toast(`${cfg.news ? cfg.news(m, s) : m.nameOf(1 - s.me) + ' played'} — your move`, 'nudge');
    VS.blip();
    if (document.hidden) document.title = (s.finished ? '● Match over' : '● Your move') + ` · ${game.name}`;
    if (navigator.vibrate && navigator.userActivation?.hasBeenActive) navigator.vibrate(40);
  }
}
function snap(s) { cfg.snap(m, s); shown = { match: s.match, n: s.moves.length }; }
// Plays whatever moves the board has not shown yet, one after another.
async function run() {
  if (cfg.race) { const fresh = !shown || shown.match !== latest.match; shown = { match: latest.match, n: 0 }; cfg.sync(m, latest, fresh); return paint(); }
  if (running) return;
  running = true; paint();
  try {
    for (;;) {
      const s = latest;
      if (!shown) snap(s);
      else if (shown.match !== s.match) {
        const blank = { ...s, moves: [], state: cfg.start(), finished: false };
        if (m.still()) cfg.snap(m, blank); else await cfg.reset(m, blank);
        shown = { match: s.match, n: 0 };
      } else if (shown.n < s.moves.length) {
        if (m.still() || await cfg.play(m, s, shown.n) === false) snap(s); else shown.n++;
      } else {
        if (!cfg.same(m, s)) snap(s);
        if (s === latest) break;
      }
      paint();
    }
  } finally { running = false; }
  paint();
}
async function move(x) {
  if (latest && !latest.players[1]) return toast('Waiting for someone to join first');
  if (!m.ready()) return;
  const s = latest, r = cfg.local && cfg.local(m, s, x); if (cfg.local && !r) return;
  sending = true;
  if (r) { latest = { ...s, moves: [...s.moves, x], state: r.state, turn: r.over ? -1 : r.turn, offer: s.offer === s.me ? s.offer : null }; run(); } else paint();
  try {
    const n = await rpc('wv_b_move', { p_secret: who.player.secret, p_code: code, p_match: s.match, p_n: s.moves.length, p_move: x });
    sending = false; accept(n); poke();
  } catch (e) {
    toast(nice(e));
    while (running) await wait(60);
    latest = s; try { latest = await fetchState(); } catch {}
    sending = false; snap(latest);
  }
  if (!running) paint();
}
// Saves something for this match and takes in the room's new state. Throws if the server says no.
async function send(fn, body) { const s = await rpc(fn, { p_secret: who.player.secret, p_code: code, p_match: latest.match, ...body }); accept(s); poke(); return s; }
async function draw(yes) {
  try { accept(await rpc('wv_b_draw', { p_secret: who.player.secret, p_code: code, p_match: latest.match, p_n: latest.moves.length, p_yes: yes })); poke(); } catch (e) { toast(nice(e)); refresh(); }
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
  const s = latest, mine = m.seat();
  if (shown) cfg.paint(m, m.ready());
  $('#matchTag').textContent = 'Match ' + s.match;
  [['#plateBot', mine], ['#plateTop', 1 - mine]].forEach(([sel, x]) => {
    const p = $(sel), pl = s.players[x], on = !!pl && pl.online, turn = !s.finished && !!s.players[1] && (cfg.race ? !!cfg.acting && cfg.acting(m, s, x) : s.turn === x);
    p.dataset.seat = x; p.classList.toggle('on', on); p.classList.toggle('turn', turn);
    p.querySelector('.who').textContent = !pl ? 'Waiting for a rival' : m.playing() && x === mine ? `${pl.name} (you)` : pl.name;
    p.querySelector('.pts').textContent = cfg.points && shown && pl ? cfg.points(m, x) : '';
    p.querySelector('.note').textContent = !pl ? '' : cfg.race && cfg.note(m, s, x) ? cfg.note(m, s, x) : turn ? 'To move' : on ? '' : 'Away';
  });
  status(s, mine);
  if (!running) record(s, mine);
  if (cfg.side && shown) swap($('#side'), cfg.side.draw(m, s));
  $('#resign').hidden = !(m.playing() && !s.finished && s.players[1]);
  if (cfg.draws) { const d = $('#draw'); d.hidden = $('#resign').hidden || s.offer === 1 - s.me; d.disabled = s.offer === s.me; d.textContent = d.disabled ? 'Draw offered' : 'Offer a draw'; }
}
function status(s, mine) {
  const kids = [];
  if (!s.players[1]) {
    kids.push(el('span', '', cfg.solo ? cfg.solo() : 'Send your rival the link. The match starts when they open it.'));
    const l = el('button', 'btn primary', 'Copy invite link'); l.onclick = () => link(false); kids.push(l);
  } else if (s.finished && !running && !(cfg.busy && cfg.busy())) {
    const w = s.winner;
    const head = s.ended === 'agreed' ? 'A draw by agreement' : s.ended !== 'resigned' ? cfg.result(m, s) : !m.playing() ? `${m.nameOf(1 - w)} resigned — ${m.nameOf(w)} wins` : w === mine ? `${m.nameOf(1 - mine)} resigned — you win` : 'You resigned';
    const r = el('div', 'result', el('span', 'head', head));
    if (m.playing()) { const n = el('button', 'btn primary', 'Next match →'); n.onclick = () => next(n); r.append(n); }
    kids.push(r);
  } else if (cfg.race) kids.push(...[cfg.status(m, s)].flat().map(x => typeof x === 'string' ? el('span', '', x) : x));
  else if (s.finished || s.turn === -1) kids.push(el('span', '', cfg.ending || ''));
  else if (!m.playing()) kids.push(el('span', '', `Spectating — ${m.nameOf(s.turn)} to move`));
  else if (s.turn === mine) kids.push(el('span', '', el('strong', '', 'Your move'), ' — ' + (typeof cfg.hint === 'function' ? cfg.hint() : cfg.hint)));
  else kids.push(el('span', '', s.players[1 - mine].online ? `${m.nameOf(1 - mine)} is thinking` : `${m.nameOf(1 - mine)} is away. The match will keep until they are back.`));
  if (m.playing() && !s.finished && s.offer === 1 - mine) {
    const yes = el('button', 'btn', 'Accept'), no = el('button', 'btn', 'Decline'); yes.onclick = () => draw(true); no.onclick = () => draw(false);
    kids.push(el('div', 'offer', el('span', '', `${m.nameOf(s.offer)} offers a draw`), yes, no));
  }
  swap($('#status'), kids);
}
function record(s, mine) {
  $('#minePanel').hidden = !m.playing();
  if (!m.playing()) return swap($('#h2h'), [el('p', 'empty', s.players[1] ? `In this room: ${m.nameOf(0)} ${s.tally.w}, ${m.nameOf(1)} ${s.tally.l}, ties ${s.tally.t}` : 'Waiting for players')]);
  const stats = el('a', '', 'All your stats'); stats.href = '../stats/';
  if (!s.h2h) swap($('#h2h'), [el('p', 'empty', 'Your record against each rival shows up here once they join.')]);
  else {
    const a = s.all, h = s.h2h, more = a.w + a.l + a.t > h.w + h.l + h.t;
    swap($('#h2h'), [el('div', 'vs', el('div', 'who', `You vs ${m.nameOf(1 - mine)}`), VS.wtl(h)), el('p', 'allgames', more ? `Across all games: ${a.w} won, ${a.t} tied, ${a.l} lost. ` : '', stats)]);
  }
  const t = s.totals;
  if (!t.played) return swap($('#mine'), [el('p', 'empty', 'Finish a match to start your record.')]);
  const d = el('dl', 'nums');
  [['Matches', t.played], ...cfg.nums(t)].forEach(([k, v]) => { if (v != null) d.append(el('dt', '', k), el('dd', '', v)); });
  swap($('#mine'), [VS.form(t.form), d]);
}
const link = w => VS.copy(`${location.origin}${location.pathname}?room=${code}${w ? '&watch=1' : ''}`, w ? 'Spectator link copied' : 'Invite link copied');
$('#roomChip').onclick = () => link(watchOnly);
$('#watchCopy').onclick = () => link(true);
if (cfg.draws) $('#draw').onclick = () => draw(true);
$('#resign').onclick = async e => {
  const b = e.currentTarget;
  if (Date.now() - armed > 4000) { armed = Date.now(); b.textContent = 'Sure? Counts as a loss'; setTimeout(() => { b.textContent = 'Resign'; }, 4000); return; }
  armed = 0; b.textContent = 'Resign';
  try { accept(await rpc('wv_b_resign', { p_secret: who.player.secret, p_code: code, p_match: latest.match })); poke(); } catch (err) { toast(nice(err)); }
};

// ---------- rooms and boot ----------
function enter(s) {
  if (s.game !== cfg.id) { const g = VS_GAMES.find(x => x.id === s.game); location.replace(`../${g.path}?room=${s.code}${watchOnly ? '&watch=1' : ''}`); return; }
  code = s.code; latest = s;
  history.replaceState(null, '', `?room=${code}${watchOnly ? '&watch=1' : ''}`);
  $('#home').hidden = true; $('#game').hidden = false; $('#roomCode').textContent = code;
  if (!m.playing()) toast('You are watching this match');
  cfg.build(m); run();
  poke = VS.live('wvb:' + code, refresh); setInterval(refresh, 4000);
  if (cfg.layout) new ResizeObserver(() => { if (!running && shown) cfg.layout(m); }).observe(m.table);
}
async function join(c) {
  try { enter(await rpc('wv_b_join', { p_secret: who.player.secret, p_code: c })); }
  catch (e) { if (e.message !== 'room not found') throw e; await VS.goRoom(c, '../'); }
}
async function watch(c) {
  watchOnly = true; code = c;
  try { enter(await fetchState()); } catch (e) { watchOnly = false; code = null; if (e.message !== 'room not found') throw e; await VS.goRoom(c, '../', true); }
}
const create = async () => enter(await rpc('wv_b_create', { p_secret: who.player.secret, p_game: cfg.id }));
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
};
