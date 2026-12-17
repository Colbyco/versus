// Sketch Versus. The server keeps the word, the clock and the score; see db/sketch.sql.
// Strokes travel two ways: live over a realtime channel, and saved to the server after each stroke.
(() => {
'use strict';
const { $, el, me: who, settings, rpc, nice, toast } = VS;
const q = new URLSearchParams(location.search), room = (q.get('room') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5), TITLE = document.title;
const DRAW_MS = 80000, PICK_MS = 15000, LEVEL = ['Easy', 'Medium +10', 'Hard +20'];
let s = null, code = null, watchOnly = false, ends = 0, live = null, asked = 0, applied = 0, lastTick = 0, art = null;
const pen = Ink.setup($('#paper')), paper = $('#paper');
// What is on the paper: k names the turn, v counts changes, ops are finished strokes, now is the one being drawn.
let board = { k: null, v: 0, ops: [], now: null, clean: 0, low: 0 };
const secret = () => who.player ? who.player.secret : null;
const P = id => s.players.find(p => p.id === id) || { name: 'Someone', score: 0 };
const drawing = () => !!s && s.phase === 'draw' && s.me !== null && s.drawer === s.me;
const inMatch = () => !!s && s.me !== null && s.roster.includes(s.me);
const here = () => s.players.filter(p => p.online || p.id === s.me);
const still = () => document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches;
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];

// ---------- talking to the server ----------
async function call(fn, args, quiet) {
  const id = ++asked;
  try { const n = await rpc(fn, { p_secret: secret(), p_code: code, ...args }); if (id > applied) { applied = id; accept(n); } return n; }
  catch (e) { if (!quiet) toast(nice(e)); return null; }
}
const refresh = () => code && call('wv_s_state', { p_k: board.k, p_v: board.v }, true);
const poke = () => live && live();

function accept(n) {
  const p = s; s = n; ends = n.ms === null ? 0 : Date.now() + n.ms;
  if (n.k !== board.k) {
    if (board.ops.length && !still()) drop();
    stopPen(); board = { k: n.k, v: n.ink_v + (n.ink_v && n.drawer === n.me ? 3 : 0), ops: n.ink || [], now: null }; board.clean = board.ops.length; trash = null; redraw();
  } else if (n.ink && n.ink_v > board.v && !drawing()) { board.ops = n.ink; board.v = n.ink_v; redraw(); }
  if (n.phase !== 'draw') stopPen();
  if (p) news(p, n);
  paint();
}
function news(p, n) {
  const fresh = n.k !== p.k || n.phase !== p.phase, name = id => P(id).name;
  n.players.filter(x => !p.players.some(y => y.id === x.id)).forEach(x => { if (x.id !== n.me) { toast(`${x.name} joined`); if (settings.nudge) VS.blip(); } });
  if (fresh && n.phase === 'pick' && n.drawer === n.me) {
    if (settings.nudge) { VS.blip(); if (document.hidden) document.title = '● Your turn to draw'; if (navigator.vibrate && navigator.userActivation?.hasBeenActive) navigator.vibrate(40); }
  } else if (fresh && n.phase === 'draw' && n.drawer !== n.me && inMatch()) { if (settings.nudge) VS.click(3); if (matchMedia('(pointer:fine)').matches) setTimeout(() => $('#guessIn').focus(), 0); }
  if (n.k === p.k) n.log.filter(g => g.k === 'yes' && !p.log.some(x => x.i === g.i)).forEach(g => {
    if (g.p === n.me) { VS.blip(); confetti(); } else { VS.click(6); if (n.drawer === n.me) toast(`${name(g.p)} got it`); }
  });
  if (fresh && n.phase === 'over' && p.phase !== 'over') { VS.blip(); if (n.players.some(x => x.id === n.me && x.in && x.score === Math.max(...n.players.filter(y => y.in).map(y => y.score)))) confetti(); }
}

// ---------- the paper ----------
function redraw() { Ink.draw(pen, board.ops); if (board.now) { Ink.stroke(pen, board.now.op, 0, false); board.now.drawn = Ink.count(board.now.op); } }
let saving = false, color = 1, size = 1, held = null, trash = null;   // board.clean: strokes the server already has
function change(n, add) {   // keep n strokes, add some, tell everyone
  board.ops = [...board.ops.slice(0, n), ...add]; board.v++; board.clean = Math.min(board.clean, n); board.low = Math.min(board.low, n);
  if (live) live.send('op', { k: board.k, v: board.v, n, add });
  save(); tools();
}
async function save() {
  if (saving) return; saving = true;
  const b = board;
  while (b === board && drawing() && b.saved !== b.v) {
    const v = b.v, n = b.clean, total = b.ops.length; b.low = total;
    try { await rpc('wv_s_ink', { p_secret: secret(), p_code: code, p_k: b.k, p_n: n, p_ops: b.ops.slice(n), p_v: v }); b.saved = v; b.clean = b.low; }
    catch (e) {
      if (/full|bad drawing/.test(e.message)) { toast(nice(e)); b.saved = b.v; break; }
      await new Promise(r => setTimeout(r, 900));
    }
  }
  saving = false;
  if (b !== board && drawing() && board.saved !== board.v && board.v) save();
}
const spot = e => { const r = paper.getBoundingClientRect(), c = (v, m) => Math.max(0, Math.min(m, Math.round(v))); return [c((e.clientX - r.left) / r.width * Ink.W, Ink.W), c((e.clientY - r.top) / r.height * Ink.H, Ink.H)]; };
function beam() {   // send the points drawn since the last time
  if (!held || !live) return;
  const op = held.op, n = Ink.count(op); if (n === held.sent) return;
  live.send('pts', { k: board.k, v: board.v + 1, c: op[0], s: op[1], o: held.sent, p: op.slice(2 + held.sent * 2) }); held.sent = n;
}
function begin(id, pt) { held = { id, op: [color, size, ...pt], sent: 0, timer: setInterval(beam, 90) }; board.now = { op: held.op, drawn: 1 }; Ink.stroke(pen, held.op, 0, false); }
function finish() { const op = held.op; clearInterval(held.timer); held = null; board.now = null; Ink.stroke(pen, op, Math.max(1, Ink.count(op) - 1), true); trash = null; change(board.ops.length, [op]); }
function stopPen() { if (held) { clearInterval(held.timer); held = null; } board.now = null; }
paper.addEventListener('pointerdown', e => {
  if (!drawing() || held || e.button) return; e.preventDefault();
  try { paper.setPointerCapture(e.pointerId); } catch {}
  begin(e.pointerId, spot(e));
});
paper.addEventListener('pointermove', e => {
  if (!held || e.pointerId !== held.id) return;
  const all = e.getCoalescedEvents ? e.getCoalescedEvents() : [], op = held.op, from = Ink.count(op);
  (all.length ? all : [e]).forEach(x => { const [a, b] = spot(x), l = op.length; if (Math.hypot(a - op[l - 2], b - op[l - 1]) >= 3) op.push(a, b); });
  const n = Ink.count(op); if (n > from) { Ink.stroke(pen, op, from, false); board.now.drawn = n; }
  if (n > 900) { const id = held.id, pt = op.slice(-2); finish(); begin(id, pt); }
});
['pointerup', 'pointercancel'].forEach(t => paper.addEventListener(t, e => { if (held && e.pointerId === held.id) finish(); }));
const undo = () => { if (!drawing() || held) return; if (trash) { const t = trash; trash = null; change(0, t); redraw(); tools(); } else if (board.ops.length) { change(board.ops.length - 1, []); redraw(); } };
$('#undo').onclick = undo;
$('#clear').onclick = () => { if (!drawing() || held || !board.ops.length) return; trash = board.ops; change(0, []); redraw(); };
addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && drawing()) { e.preventDefault(); undo(); } });

// Watching someone else draw: points arrive in bunches and are played out smoothly.
let playing = false;
function play() {
  if (playing) return; playing = true; let t = performance.now();
  requestAnimationFrame(function step(now) {
    const w = board.now; if (!w || held) { playing = false; return; }
    const k = Math.min(w.wait.length, 2 * Math.max(1, Math.ceil(w.wait.length / 2 * Math.min(1, (now - t) / 110)))); t = now;
    if (k) { const from = Ink.count(w.op); w.op.push(...w.wait.splice(0, k)); Ink.stroke(pen, w.op, from, false); w.drawn = Ink.count(w.op); }
    if (w.wait.length) requestAnimationFrame(step); else playing = false;
  });
}
const numbers = a => Array.isArray(a) && a.length < 8000 && a.every(x => Number.isFinite(x));
function onPts(m) {
  if (!s || drawing() || m.k !== board.k || m.v !== board.v + 1 || !numbers(m.p)) return;
  let w = board.now;
  if (!w || w.v !== m.v) { if (m.o !== 0) return; w = board.now = { v: m.v, op: [m.c, m.s], wait: [], got: 0, drawn: 0 }; }
  if (m.o !== w.got) return;   // missed some; the finished stroke will fill the gap
  w.got += m.p.length / 2; w.wait.push(...m.p);
  if (document.hidden) w.op.push(...w.wait.splice(0)); else play();
}
function onOp(m) {
  if (!s || drawing()) return;
  if (m.k !== board.k || m.v > board.v + 1) return void setTimeout(refresh, 400);
  if (m.v <= board.v || !Array.isArray(m.add) || !m.add.every(numbers)) return;
  board.ops = [...board.ops.slice(0, m.n), ...m.add]; board.v = m.v; board.now = null; redraw();
}

// ---------- effects ----------
function drop() {   // the old drawing falls off the page
  const r = paper.getBoundingClientRect(), c = el('canvas'); c.width = paper.width; c.height = paper.height; c.getContext('2d').drawImage(paper, 0, 0);
  Object.assign(c.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); $('#fx').append(c);
  const d = innerHeight - r.top + 80, a = (Math.random() < .5 ? -1 : 1) * (14 + Math.random() * 12);
  c.animate([{ transform: 'none' }, { transform: `translateY(-22px) rotate(${a * .15}deg)`, offset: .22, easing: 'cubic-bezier(.5,0,.9,.5)' }, { transform: `translate(${a * 4}px,${d}px) rotate(${a}deg)` }], { duration: 850, easing: 'ease-out' });
  setTimeout(() => c.remove(), 850);
}
function confetti() {
  if (still()) return; const r = $('#stage').getBoundingClientRect();
  for (let i = 0; i < 36; i++) {
    const e = el('i'), x = (Math.random() - .5) * r.width * .9, y = -80 - Math.random() * 180; e.style.background = Ink.COLORS[3 + i % 9]; e.style.left = r.left + r.width / 2 + 'px'; e.style.top = r.bottom - 60 + 'px'; $('#fx').append(e);
    e.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${x * .7}px,${y}px) rotate(${x}deg)`, offset: .4, easing: 'ease-in' }, { transform: `translate(${x}px,${y + 340}px) rotate(${x * 3}deg)`, opacity: 0 }], { duration: 1100 + Math.random() * 500, easing: 'cubic-bezier(.1,.7,.4,1)', fill: 'forwards' });
    setTimeout(() => e.remove(), 1700);
  }
}

// ---------- everything around the paper ----------
function swap(box, kids) { const k = kids.map(x => x.outerHTML).join(''); if (box._k !== k) { box._k = k; box.replaceChildren(...kids); return true; } return false; }
function button(text, cls, fn) { const b = el('button', 'btn ' + cls, text); b.onclick = async () => { b.disabled = true; await fn(); b.disabled = false; }; return b; }
function tools() { $('#undo').disabled = !board.ops.length && !trash; $('#clear').disabled = !board.ops.length; }
function wordRow() {
  if (s.phase === 'pick') return [el('span', '', s.drawer === s.me ? 'Your turn to draw' : `${P(s.drawer).name} draws next`)];
  if (s.phase !== 'draw' && s.phase !== 'show') return [];
  if (s.phase === 'draw' && s.drawer === s.me) return [el('small', '', 'Draw'), el('span', '', s.word)];
  if (s.knows) return [el('span', s.phase === 'draw' ? 'got' : '', s.word)];
  const parts = s.word.split(/([^a-z_])/).filter(Boolean), out = parts.filter(x => x !== ' ').map(x => /[a-z_]/.test(x) ? el('span', 'w', ...[...x].map(c => el('i', c === '_' ? '' : 'on', c === '_' ? '' : c))) : el('span', '', x));
  out.push(el('small', '', `(${s.word.split(' ').map(x => x.length).join(', ')})`)); return out;
}
function cover() {
  const c = $('#cover'), drawer = s.drawer && P(s.drawer).name, play = inMatch();
  const last = s.history[s.history.length - 1]; let kids = [];
  if (s.phase === 'lobby' || (s.phase === 'over' && !s.history.length)) {
    const on = here(), go = el('div', 'go'), n = on.length;
    if (s.me !== null && n > 1) go.append(button(n === 2 ? 'Start match' : `Start with ${n} players`, 'primary', start));
    go.append(button('Copy invite link', n > 1 ? '' : 'primary', async () => link(false)));
    kids = [el('h3', '', n > 1 ? `${list(on.map(p => p.name))} ${n === 2 ? 'are' : 'are all'} here` : 'Waiting for someone to join'), el('p', '', n > 1 ? `Each of you draws ${n === 2 ? 'three times' : n < 5 ? 'twice' : 'once'}.` : 'Send the link to your friends. Two to eight can play.'), go];
  } else if (s.phase === 'pick') {
    if (s.options) {
      const b = el('div', 'picks'); s.options.forEach((w, i) => { const x = button(w, '', async () => { if (await call('wv_s_pick', { p_k: s.k, p_i: i })) poke(); }); x.append(el('small', '', LEVEL[i])); b.append(x); });
      kids = [el('h3', '', 'Pick a word to draw'), b];
    } else kids = [el('h3', '', `${drawer} is choosing a word`)];
  } else if (s.phase === 'show' && last) {
    const g = el('div', 'gains'); s.players.filter(p => p.in).map(p => [p, last.gain[p.id] || 0]).sort((a, b) => b[1] - a[1]).forEach(([p, n]) => g.append(el('span', n ? '' : 'none', p.name, el('b', '', n ? '+' + n : '0'))));
    kids = [el('h3', '', last.got ? `It was ${last.w}` : `Nobody got it. It was ${last.w}`), g];
  } else if (s.phase === 'wait') {
    const gone = s.players.filter(p => p.in && !p.online && p.id !== s.me).map(p => p.name);
    kids = [el('h3', '', `Waiting for ${gone.length > 1 ? 'someone' : gone[0] || 'your rival'} to come back`), el('p', '', 'The match carries on as soon as two of you are here.')];
    if (play) kids.push(el('div', 'go', button('End this match', '', () => call('wv_s_stop', { p_match: s.match }).then(poke))));
  } else if (s.phase === 'over') {
    const r = s.players.filter(p => p.in).sort((a, b) => b.score - a.score), top = r.filter(p => p.score === r[0].score), you = top.some(p => p.id === s.me);
    kids = [el('h3', '', top.length > 1 ? `A tie on ${top[0].score}` : `${you ? 'You win' : top[0].name + ' wins'} with ${top[0].score}`), el('p', '', r.filter(p => !top.includes(p) || top.length > 1).map(p => `${p.name} ${p.score}`).join(' · '))];
    const go = el('div', 'go'); if (s.me !== null) go.append(here().length > 1 ? button('Play again', 'primary', start) : button('Copy invite link', 'primary', async () => link(false))); kids.push(go);
  }
  c.hidden = !kids.length; c.className = s.phase === 'show' ? 'band' : ''; swap(c, kids);
}
const start = async () => { if (await call('wv_s_start', { p_match: s.match })) poke(); };
function people() {
  const on = s.phase !== 'lobby' && s.roster.length, rows = [...s.players].sort((a, b) => on ? b.in - a.in || b.score - a.score : 0);
  swap($('#players'), rows.map(p => {
    const draws = p.id === s.drawer && s.phase !== 'over', got = p.pts !== null && s.phase !== 'over' && s.phase !== 'pick';
    const note = draws ? (s.phase === 'pick' ? 'choosing' : 'drawing') : got ? '+' + p.pts : !p.online && p.id !== s.me ? 'away' : on && !p.in ? 'next match' : '';
    return el('li', `${p.online || p.id === s.me ? 'on' : ''} ${draws ? 'draws' : got ? 'got' : ''}`, el('span', 'n', p.name + (p.id === s.me ? ' (you)' : '')), note ? el('small', '', note) : null, on && p.in ? el('b', '', p.score) : null);
  }));
}
function log() {
  const active = s.phase === 'draw' || s.phase === 'show'; $('#chat').hidden = !active;
  if (!active) return;
  const rows = s.log.map(g => {
    const n = g.p === s.me ? 'You' : P(g.p).name;
    if (g.k === 'yes') return el('p', 'yes', `${n} got it, +${g.pts}`);
    if (g.k === 'near') return g.t === null ? el('p', 'near', `${n} is close`) : el('p', 'near', el('b', '', n), g.t, ' (close!)');
    return el('p', '', el('b', '', n), g.t);
  });
  const box = $('#log'), end = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  if (swap(box, rows.length ? rows : [el('p', 'sys', 'No guesses yet')]) && end) box.scrollTop = box.scrollHeight;
}
let kept = {};
function records() {
  if (s.h2h) kept = { h2h: s.h2h, totals: s.totals };
  $('#h2hPanel').hidden = $('#minePanel').hidden = s.me === null || !kept.h2h;
  if (s.me === null || !kept.h2h) return;
  const h = kept.h2h || [], t = kept.totals, stats = el('a', '', 'All your stats'); stats.href = '../stats/';
  swap($('#h2h'), h.length ? [...h.map(r => el('div', 'vs', el('div', 'who', `You vs ${r.name}`), VS.wtl(r))), el('p', 'allgames', stats)] : [el('p', 'empty', 'Your record against each rival shows up here after a match.')]);
  if (!t || !t.played) return swap($('#mine'), [el('p', 'empty', 'Finish a match to start your record.')]);
  const d = el('dl', 'nums'), pct = (a, b) => b ? `${a} of ${b}` : null;
  [['Matches', t.played], ['Average score', t.avg], ['High score', t.high], ['Words guessed', pct(t.got, t.of)], ['Fastest guess', t.fast === null ? null : (t.fast / 1000).toFixed(1) + ' s'], ['Drawings guessed', pct(t.hit, t.drew)]].forEach(([k, v]) => { if (v != null) d.append(el('dt', '', k), el('dd', '', v)); });
  swap($('#mine'), [VS.form(t.form), d]);
}
async function gallery() {
  const g = $('#gallery'), show = s.phase === 'over' && s.history.length > 0, id = code + s.match;
  g.hidden = !show || art !== id + '!';
  if (!show) { art = null; return; }
  if (art) return; art = id;
  try {
    const a = await rpc('wv_s_gallery', { p_code: code, p_match: s.match }); if (art !== id) return;
    g.lastElementChild.replaceChildren(...a.map(x => { const c = el('canvas'); Ink.draw(Ink.setup(c, .5), x.ink); c.setAttribute('role', 'img'); c.setAttribute('aria-label', `${x.w} by ${P(x.d).name}`); return el('figure', '', c, el('figcaption', '', el('b', '', x.w), ' by ' + P(x.d).name)); }));
    art = id + '!'; g.hidden = !a.length;
  } catch { art = null; }
}
function paint() {
  const mine = drawing(), can = s.phase === 'draw' && inMatch() && !mine && !s.knows;
  $('#matchTag').textContent = s.match ? 'Match ' + s.match : 'New room';
  $('#turnTag').textContent = s.turns && s.phase !== 'over' && s.phase !== 'lobby' ? `Drawing ${s.turn} of ${s.turns}` : '';
  swap($('#word'), wordRow()); cover(); people(); log(); records(); gallery();
  $('#stage').classList.toggle('mine', mine); $('#tools').hidden = !mine; $('#guess').hidden = !can; if (mine) tools();
  const note = s.phase !== 'draw' || mine || can ? '' : s.me === null ? 'You are watching this room' : !inMatch() ? 'This match started without you. You are in from the next one.' : 'You got it. Enjoy the rest of the drawing.';
  $('#note').hidden = !note; $('#note').textContent = note; tick();
}
function tick() {
  const total = { draw: DRAW_MS, pick: PICK_MS }[s.phase], left = Math.max(0, ends - Date.now()), sec = Math.ceil(left / 1000), low = !!total && sec <= 10;
  $('#clock').textContent = total ? sec : ''; $('#clock').classList.toggle('low', low); $('#time').classList.toggle('low', low);
  $('#time i').style.transform = `scaleX(${total ? left / total : 0})`;
  if (s.phase === 'draw' && sec <= 5 && sec > 0 && sec !== lastTick && inMatch() && !document.hidden) VS.click(0);
  lastTick = sec;
}
let late = 0;
setInterval(() => { if (!s) return; tick(); if (ends && Date.now() > ends + 120 && Date.now() - late > 900) { late = Date.now(); refresh(); } }, 200);

// ---------- input ----------
const CLEAN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4l6 6-9 9H7l-4-4z" fill="#ff9dbf" stroke="#22222e" stroke-width="2" stroke-linejoin="round"/></svg>';
function radios(box, items, get, set) {
  items.forEach((b, i) => { b.type = 'button'; b.setAttribute('role', 'radio'); b.onclick = () => { set(i); mark(); }; box.append(b); });
  const mark = () => items.forEach((b, i) => b.setAttribute('aria-checked', i === get())); mark();
}
radios($('#colors'), Ink.COLORS.map((c, i) => { const b = el('button', i ? '' : 'er'); b.style.background = c; b.title = Ink.NAMES[i]; b.setAttribute('aria-label', Ink.NAMES[i]); if (!i) b.innerHTML = CLEAN; return b; }), () => color, i => { color = i; });
radios($('#sizes'), Ink.SIZES.map((_, i) => { const b = el('button'), d = el('i'); d.style.width = d.style.height = [5, 10, 17, 26][i] + 'px'; b.append(d); b.setAttribute('aria-label', ['Thin', 'Medium', 'Thick', 'Huge'][i] + ' brush'); return b; }), () => size, i => { size = i; });
$('#guess').onsubmit = async e => {
  e.preventDefault(); const i = $('#guessIn'), t = i.value.trim(); if (!t) return;
  i.value = ''; const k = s.k, n = await call('wv_s_guess', { p_k: k, p_text: t });
  if (!n) { if (!i.value) i.value = t; return; }
  poke(); const mine = n.log.filter(g => g.p === n.me).pop();
  if (n.k === k && mine && mine.k === 'near') toast(`“${t}” is close`);
  if (n.k === k && mine && mine.k === 'no') { const f = $('#guess'); f.classList.remove('bad'); void f.offsetWidth; f.classList.add('bad'); }
};
const link = w => VS.copy(`${location.origin}${location.pathname}?room=${code}${w ? '&watch=1' : ''}`, w ? 'Spectator link copied' : 'Invite link copied');
$('#roomChip').onclick = () => link(watchOnly);
$('#watchCopy').onclick = () => link(true);

// ---------- rooms and boot ----------
function enter(n) {
  code = n.code; history.replaceState(null, '', `?room=${code}${watchOnly ? '&watch=1' : ''}`);
  $('#home').hidden = true; $('#game').hidden = false; $('#roomCode').textContent = code; accept(n);
  live = VS.live('wvs:' + code, refresh, { pts: onPts, op: onOp }); setInterval(refresh, 2500);
}
async function join(c) { try { enter(await rpc('wv_s_join', { p_secret: secret(), p_code: c })); } catch (e) { if (e.message !== 'room not found') throw e; await VS.goRoom(c, '../'); } }
async function watch(c) {
  watchOnly = true;
  try { enter(await rpc('wv_s_state', { p_secret: secret(), p_code: c })); if (s.me === null) toast('You are watching this room'); }
  catch (e) { watchOnly = false; if (e.message !== 'room not found') throw e; await VS.goRoom(c, '../', true); }
}
const create = async () => enter(await rpc('wv_s_create', { p_secret: secret() }));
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
  if (room && !who.player) { $('#codeIn').value = room; const p = $('#invite'); p.hidden = false; p.textContent = `You’ve been invited to room ${room}. Pick a name and hit Join.`; }
  $('#home').hidden = false;
  if (!who.player) $('#nameIn').focus();
})();
})();
