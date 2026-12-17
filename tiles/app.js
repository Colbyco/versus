// Tilework's board and hand. Rooms, turns and records come from shared/match.js.
// The server checks words and deals tiles, so a play is sent first and only settles once it comes back.
(() => {
'use strict';
const { el, toast } = VS, T = window.Tiles, N = T.N;
const KINDS = { l: 'L2', L: 'L3', w: 'W2', W: 'W3' }, SAID = { l: 'letter times 2', L: 'letter times 3', w: 'word times 2', W: 'word times 3' };
const cells = [];
let m = null, rackEl, say, bagEl, btn = {}, board = T.start(), pts = [0, 0];
let hand = [];              // your tiles: { ch, as, cell, el }; cell is where one is waiting on the board, or null
let order = [];             // the waiting ones, in the order you placed them
let picked = null, cur = null, swapping = null, drag = null, onTile = false, wildDone = null;   // cur: typing cursor { cell, step }

// ---------- tiles ----------
const face = (ch, cls) => { const w = ch === '?' || ch !== ch.toUpperCase(); return el('div', `tile ${cls}${w ? ' wild' : ''}`, ch === '?' ? '★' : ch.toUpperCase(), w ? null : el('i', '', T.value(ch))); };
function fixed(cell, ch, seat) { const t = face(ch, 's' + seat); cells[cell].append(t); return t; }
function label(c) {
  const p = order.find(t => t.cell === c), ch = p ? p.as || p.ch : board[c], k = T.BONUS[c];
  cells[c].setAttribute('aria-label', `Row ${Math.floor(c / N) + 1}, column ${c % N + 1}, ${ch !== '.' ? ch.toUpperCase() + (p ? ', not played yet' : '') : k !== '.' ? SAID[k] : c === T.MID ? 'center' : 'empty'}`);
}
const open = c => board[c] === '.' && !hand.some(t => t.cell === c);
const letters = () => order.map(t => [t.cell, t.ch === '?' ? t.as.toLowerCase() : t.ch]);
const live = () => m.playing() && !m.state.finished;

function dress(t) {   // (re)build a hand tile's element; a wild tile shows the letter it stands for
  const e = face(t.as ? t.as.toLowerCase() : t.ch, 'mine'); e.onpointerdown = ev => grab(ev, t);
  e.setAttribute('role', 'img'); e.setAttribute('aria-label', t.ch === '?' ? `Wild tile${t.as ? ' as ' + t.as : ''}` : `${t.ch}, ${T.value(t.ch)}`);
  if (t.el) t.el.replaceWith(e);
  t.el = e; return t;
}
function layHand() { const free = hand.filter(t => t.cell === null); if (rackEl.children.length !== free.length || free.some((t, i) => rackEl.children[i] !== t.el)) rackEl.replaceChildren(...free.map(t => t.el)); }
// Match the hand to the server's, keeping the order you put your tiles in.
function syncHand(rack, animate) {
  let left = rack || ''; const keep = [];
  hand.forEach(t => { if (left.includes(t.ch)) { left = left.replace(t.ch, ''); keep.push(t); } else t.el.remove(); });
  const fresh = [...left].map(ch => dress({ ch, as: null, cell: null, el: null })); hand = [...keep, ...fresh]; order = order.filter(t => hand.includes(t)); layHand();
  if (animate) fresh.forEach((t, i) => { t.el.animate([{ transform: 'translateY(50px) scale(.7)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, delay: i * 60, easing: 'cubic-bezier(.2,.9,.3,1.2)', fill: 'backwards' }); setTimeout(() => VS.click(i), i * 60); });
}

// ---------- arranging your turn ----------
function askWild() {
  return new Promise(done => {
    const d = document.querySelector('#wild'); wildDone = v => { wildDone = null; done(v); if (d.open) d.close(); };
    d.showModal();
  });
}
async function place(t, cell, as) {
  if (!open(cell)) return;
  if (t.ch === '?' && !t.as) { as = as || await askWild(); if (!as || !hand.includes(t) || !open(cell)) return refresh(); t.as = as; dress(t); }
  const was = t.cell; t.cell = cell; cells[cell].append(t.el); order = order.filter(x => x !== t); order.push(t);
  picked = null; VS.click(2); if (was !== null) label(was); label(cell); layHand(); refresh();
}
function back(t) { const was = t.cell; t.cell = null; if (t.as) { t.as = null; dress(t); } order = order.filter(x => x !== t); if (was !== null) label(was); layHand(); refresh(); }
function recall() { [...order].forEach(back); cur = null; refresh(); }
function shuffle() {
  const at = new Map(hand.filter(t => t.cell === null).map(t => [t, t.el.offsetLeft]));
  for (let i = hand.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [hand[i], hand[j]] = [hand[j], hand[i]]; }
  layHand(); VS.click(4);
  at.forEach((x, t) => t.el.animate([{ transform: `translateX(${x - t.el.offsetLeft}px)` }, { transform: 'none' }], { duration: 240, easing: 'ease-out' }));
}
function swapMode(on) { if (on) recall(); swapping = on ? new Set() : null; picked = null; refresh(); }

function tapTile(t) {
  if (swapping) { if (!swapping.delete(t)) swapping.add(t); }
  else if (t.cell !== null) return back(t);
  else picked = picked === t ? null : t;
  refresh();
}
function tapCell(c) {
  if (!live() || swapping || !open(c) || onTile) return;   // onTile: this click is the end of a press that picked up a tile here
  if (picked) return place(picked, c);
  cur = !cur || cur.cell !== c ? { cell: c, step: cur ? cur.step : 1 } : cur.step === 1 ? { cell: c, step: N } : null;
  refresh();
}
// Drag with mouse, pen or finger. A press that does not move is a tap.
function grab(ev, t) {
  if (ev.button || drag || !live()) return;
  const r = t.el.getBoundingClientRect();
  drag = { t, id: ev.pointerId, x: ev.clientX, y: ev.clientY, dx: ev.clientX - r.left, dy: ev.clientY - r.top, w: r.width, lift: ev.pointerType === 'mouse' ? 0 : 34, ghost: null, over: null };
}
function dragMove(ev) {
  const d = drag; if (!d || ev.pointerId !== d.id) return;
  if (!d.ghost) {
    if (swapping || Math.hypot(ev.clientX - d.x, ev.clientY - d.y) < 6) return;
    d.ghost = d.t.el.cloneNode(true); d.ghost.className = 'tile' + (d.t.ch === '?' ? ' wild' : ''); d.ghost.style.setProperty('--s', d.w + 2 + 'px');
    m.fx.append(d.ghost); d.t.el.classList.add('lifted'); picked = null; refresh();
  }
  const x = ev.clientX - d.dx, y = ev.clientY - d.dy - d.lift; d.cx = x + d.w / 2; d.cy = y + d.w / 2;   // a finger would hide the tile, so it rides above
  d.ghost.style.transform = `translate(${x}px,${y}px) scale(1.08)`;
  const hit = document.elementFromPoint(d.cx, d.cy), c = hit && hit.closest('.cell'), i = c ? cells.indexOf(c) : -1, over = i >= 0 && (open(i) || d.t.cell === i) ? i : null;
  if (over !== d.over) { if (d.over !== null) cells[d.over].classList.remove('aim'); if (over !== null) cells[over].classList.add('aim'); d.over = over; }
}
function dragEnd(ev) {
  const d = drag; if (!d || ev.pointerId !== d.id) return;
  drag = null;
  if (!d.ghost) { if (ev.type === 'pointerup' && hand.includes(d.t)) tapTile(d.t); return; }
  d.ghost.remove(); d.t.el.classList.remove('lifted'); if (d.over !== null) cells[d.over].classList.remove('aim');
  if (ev.type !== 'pointerup' || !hand.includes(d.t)) return;
  if (d.over !== null) { if (d.over !== d.t.cell) place(d.t, d.over); return; }
  if (d.t.cell !== null) back(d.t);
  const r = rackEl.getBoundingClientRect();
  if (d.cy > r.top - 30 && d.cy < r.bottom + 40) {   // dropped on the hand: reorder
    const rest = hand.filter(t => t !== d.t), i = rest.findIndex(t => { if (t.cell !== null) return false; const b = t.el.getBoundingClientRect(); return b.left + b.width / 2 > d.cx; });
    hand = i < 0 ? [...rest, d.t] : [...rest.slice(0, i), d.t, ...rest.slice(i)]; layHand();
  }
}
// Typing: click a square, then type. Arrows move, Backspace takes back, Enter plays.
const inside = (c, st) => st === 1 ? c % N < N - 1 : c < N * (N - 1);
function skip(c, st) { while (c !== null && !open(c)) c = inside(c, st) ? c + st : null; return c; }
function key(e) {
  const a = document.activeElement, onCell = !!a && a.classList.contains('cell');
  if (!live() || swapping || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || (a && a !== document.body && !onCell)) return;
  if (e.key === 'Escape') { picked = null; return recall(); }
  if (e.key === 'Enter' && order.length) { e.preventDefault(); return submit(); }
  if (e.key === 'Backspace' && order.length) { e.preventDefault(); const t = order[order.length - 1]; cur = { cell: t.cell, step: cur ? cur.step : 1 }; return back(t); }
  const go = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
  if (go && (cur || onCell)) {
    e.preventDefault(); const c = cur ? cur.cell : cells.indexOf(a), r = Math.floor(c / N) + go[0], k = c % N + go[1];
    if (r >= 0 && r < N && k >= 0 && k < N) { cur = { cell: r * N + k, step: go[0] ? N : 1 }; cells[cur.cell].focus({ preventScroll: true }); refresh(); }
  } else if (cur && /^[a-z]$/i.test(e.key)) {
    e.preventDefault();
    const L = e.key.toUpperCase(), c = skip(cur.cell, cur.step), free = hand.filter(t => t.cell === null), t = free.find(x => x.ch === L) || free.find(x => x.ch === '?');
    if (c === null) return;
    if (!t) return toast(`You have no ${L}`);
    place(t, c, L); const n = inside(c, cur.step) ? skip(c + cur.step, cur.step) : null; cur = { cell: n === null ? c : n, step: cur.step }; refresh();
  }
}
function submit() {
  if (!m.ready()) return toast(m.state.players[1] ? 'Wait for your turn' : 'Waiting for someone to join first');
  const r = T.play(board, letters()); if (r.err) return toast(r.err);
  cur = null; m.move({ p: letters() });
}
function refresh() {
  const s = m.state, can = m.ready(), r = order.length ? T.play(board, letters()) : null, on = live();
  hand.forEach(t => { t.el.classList.toggle('sel', picked === t); t.el.classList.toggle('give', !!swapping && swapping.has(t)); });
  const here = cur && on && !swapping && open(cur.cell) ? cur.cell : -1, old = m.table.querySelector('.arrow');
  if (old) old.remove();
  if (here >= 0) cells[here].append(el('span', 'arrow', cur.step === 1 ? '→' : '↓'));
  rackEl.hidden = btn.box.hidden = say.hidden = !on;
  const n = swapping ? swapping.size : 0, bag = s.state.bag;
  btn.shuffle.hidden = !!swapping || order.length > 0; btn.recall.hidden = !!swapping || !order.length;
  btn.swap.textContent = swapping ? 'Cancel' : 'Swap'; btn.swap.disabled = !swapping && !can;
  btn.play.textContent = swapping ? (n ? `Swap ${n}` : 'Pass turn') : r && !r.err ? `Play +${r.score}` : 'Play';
  btn.play.disabled = !can || (swapping ? n > bag : !r || !!r.err);
  bagEl.textContent = `${bag} in bag`;
  const line = swapping ? [n > bag ? `Only ${bag} left in the bag` : 'Tap tiles to trade in, or none to pass. It uses your turn.']
    : !r ? [''] : r.err ? [r.err] : [el('b', '', r.words.join(', ')), r.sweep ? ` · all seven, +${T.SWEEP}` : ''];
  say.replaceChildren(...line);
}

// ---------- showing the match ----------
const seatOf = (s, i) => i % 2 ? 1 - s.first : s.first;
function snap(s) {
  cells.forEach(c => c.querySelectorAll('.tile:not(.mine), .pop').forEach(t => t.remove())); board = s.state.board; pts = [0, 0];
  s.moves.forEach((x, i) => { pts[seatOf(s, i)] += x.s || 0; (x.p || []).forEach(([c, ch]) => fixed(c, ch, seatOf(s, i))); });
  if (s.finished) pts = s.state.scores.slice();
  [...order].forEach(t => { if (board[t.cell] !== '.') back(t); });
  swapping = null; cur = null; syncHand(m.playing() ? s.state.rack : ''); cells.forEach((_, c) => label(c));
}
async function show(s, i) {
  const x = s.moves[i], seat = seatOf(s, i), mine = m.playing() && seat === m.seat(), end = i === s.moves.length - 1;
  if (x.p) {
    const r = T.play(board, x.p); if (r.err) return false;
    const from = document.querySelector('#plateTop').getBoundingClientRect(), put = [];
    if (mine) { order.forEach(t => t.el.remove()); hand = hand.filter(t => t.cell === null); order = []; }
    else x.p.forEach(([c]) => { const t = order.find(h => h.cell === c); if (t) back(t); });   // a rival took a square you were planning on
    for (const [c, ch] of [...x.p].sort((a, b) => a[0] - b[0])) {
      const t = fixed(c, ch, seat), q = t.getBoundingClientRect(); put.push(t); cells[c].style.zIndex = 4;
      t.animate(mine ? [{ transform: 'scale(1.22)' }, { transform: 'none' }] : [{ transform: `translate(${from.left + from.width / 2 - q.left}px,${from.top - q.top}px) scale(1.5)`, opacity: 0 }, { opacity: 1, offset: .3 }, { transform: 'none' }], { duration: mine ? 200 : 380, easing: 'cubic-bezier(.3,.7,.3,1)' });
      setTimeout(() => VS.click(put.length), mine ? 0 : 340); await m.wait(mine ? 60 : 130);
    }
    await m.wait(mine ? 150 : 300);
    board = r.board; x.p.forEach(([c]) => { label(c); cells[c].style.zIndex = ''; }); put.forEach(t => t.classList.add('last'));
    const at = cells[x.p[x.p.length - 1][0]], pop = el('div', 'pop', '+' + x.s); at.append(pop); at.style.zIndex = 5;
    pop.animate([{ opacity: 0, scale: .5 }, { opacity: 1, scale: 1, offset: .15 }, { opacity: 1, translate: '0 -14px', offset: .75 }, { opacity: 0, translate: '0 -26px' }], { duration: 1300, fill: 'forwards' });
    setTimeout(() => { pop.remove(); at.style.zIndex = ''; }, 1300);
    if (x.p.length === T.HAND) toast(`${mine ? 'You' : m.nameOf(seat)} used all seven tiles, +${T.SWEEP}`);
    pts[seat] += x.s; await m.wait(350);
  } else if (mine) toast(x.x ? `You swapped ${x.x} ${x.x === 1 ? 'tile' : 'tiles'}` : 'You passed');
  if (mine) { swapping = null; if (end) syncHand(s.state.rack, true); }
  if (end && s.finished) { await m.wait(600); pts = s.state.scores.slice(); }
  return true;
}
// Played tiles slide off the board and tumble away, then a new hand is dealt.
async function clear(s) {
  const all = [], start = performance.now(); let last = start;
  swapping = null; recall(); hand.forEach(t => t.el.remove()); hand = [];
  cells.forEach((c, i) => c.querySelectorAll('.tile').forEach(t => { const r = t.getBoundingClientRect(); all.push({ t, w: r.width, x: r.left, y: r.top, vx: (Math.random() - .5) * 420, vy: -120 - Math.random() * 320, a: 0, va: (Math.random() - .5) * 500, wait: (i % N + Math.floor(i / N)) * 14 }); }));
  all.forEach(o => { const z = o.t.style; z.setProperty('--s', o.w + 2 + 'px'); z.setProperty('--k', o.t.classList.contains('s0') ? '#6d5cff' : '#ff9a3d'); o.t.classList.remove('last'); z.transform = `translate(${o.x}px,${o.y}px)`; m.fx.append(o.t); });
  board = T.start(); pts = [0, 0]; cells.forEach((_, c) => label(c));
  requestAnimationFrame(function step(now) {
    const dt = Math.min(.034, Math.max(0, now - last) / 1000); last = now; let alive = false;
    for (const o of all) {
      if (o.done) continue;
      alive = true; if (now - start < o.wait) continue;
      o.vy += 2100 * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.a += o.va * dt; o.t.style.transform = `translate(${o.x}px,${o.y}px) rotate(${o.a}deg)`;
      if (o.y > innerHeight + 60 || now - start > 4000) { o.t.remove(); o.done = true; }
    }
    if (alive) requestAnimationFrame(step);
  });
  await m.wait(all.length ? 800 : 0);
  const now = m.state; if (m.playing() && now.match === s.match && !now.moves.length) { syncHand(now.state.rack, true); await m.wait(500); }
}
const sorted = t => [...(t || '')].sort().join('');

VSMatch({
  id: 'tiles', word: 'TILEWORK', tag: 'Build words off each other’s words. Highest score wins.', hint: 'build a word', ending: 'Counting what is left…',
  rules: ['Place tiles in one line to make a word. Every new word it forms, in both directions, must be real, and all of them score.',
    'The first word covers the center. After that, connect to what is there.',
    '<span class="key l">L2</span> <span class="key L">L3</span> multiply a letter, <span class="key w">W2</span> <span class="key W">W3</span> the whole word, for the turn that covers them.',
    `Use <b>all seven</b> tiles in one turn for ${T.SWEEP} extra. Wild tiles (★) are any letter, worth nothing.`,
    'A word that is not in the dictionary comes back to you, no penalty.',
    'It ends when the bag is empty and someone runs out, or after four turns in a row with no word. Leftover tiles count against you.',
    'Drag tiles, tap to place, or click a square and type.'],
  start: () => ({ board: T.start(), scores: [0, 0], bag: 71 }),
  side: {
    title: 'Words played',
    draw(_, s) {
      if (!s.moves.length) return [el('p', 'empty', 'Nothing yet.')];
      const h = el('div', 'hist');
      s.moves.map((x, i) => [x, seatOf(s, i)]).reverse().forEach(([x, seat]) => h.append(el('i', 's' + seat),
        x.p ? el('span', '', el('b', '', x.w[0]), x.w.length > 1 ? ', ' + x.w.slice(1).join(', ') : '') : el('span', '', x.x ? `swapped ${x.x}` : 'passed'), el('b', '', x.p ? x.s : '–')));
      const left = s.finished && s.state.racks ? [0, 1].filter(k => s.state.racks[k]).map(k => el('p', 'allgames', `${m.nameOf(k)} had ${[...s.state.racks[k]].join(' ')} left${s.state.adj[k] ? ` (${s.state.adj[k]})` : ''}`)) : [];
      return [...left, h];
    },
  },
  build(x) {
    m = x; const b = el('div'); b.id = 'board'; b.setAttribute('role', 'group'); b.setAttribute('aria-label', 'Board');
    for (let i = 0; i < N * N; i++) {
      const k = T.BONUS[i], c = el('button', 'cell' + (i === T.MID ? ' mid' : ''), i === T.MID ? '◆' : KINDS[k] || ''); c.type = 'button'; if (k !== '.') c.dataset.k = k;
      c.tabIndex = i === T.MID ? 0 : -1; c.onclick = e => { if (!e.target.closest('.tile')) tapCell(i); }; cells.push(c); b.append(c);
    }
    const mk = (t, f, c) => { const e = el('button', 'btn' + (c || ''), t); e.type = 'button'; e.onclick = f; return e; };
    rackEl = el('div'); rackEl.id = 'rack'; say = el('div'); say.id = 'say'; say.setAttribute('aria-live', 'polite'); bagEl = el('span'); bagEl.id = 'bag';
    btn = { shuffle: mk('Shuffle', shuffle), recall: mk('Take back', recall), swap: mk('Swap', () => swapMode(!swapping)), box: el('div'),
      play: mk('Play', () => swapping ? m.move({ x: [...swapping].map(t => t.ch).join('') }) : submit(), ' primary') };
    btn.box.id = 'acts'; btn.box.append(btn.shuffle, btn.recall, btn.swap, btn.play, bagEl);
    const d = el('dialog'), g = el('div', 'grid'); d.id = 'wild'; d.append(el('h2', '', 'Wild tile: pick a letter'), g);
    [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].forEach(L => g.append(mk(L, () => wildDone && wildDone(L))));
    d.addEventListener('close', () => wildDone && wildDone(null)); d.addEventListener('click', e => { if (e.target === d) d.close(); });
    d.addEventListener('keydown', e => { if (/^[a-z]$/i.test(e.key) && wildDone) { e.preventDefault(); e.stopPropagation(); wildDone(e.key.toUpperCase()); } });
    m.table.append(b, rackEl, say, btn.box); document.body.append(d);
    addEventListener('pointerdown', e => { onTile = !!e.target.closest('.tile'); }, true);
    addEventListener('pointermove', dragMove); addEventListener('pointerup', dragEnd); addEventListener('pointercancel', dragEnd); addEventListener('keydown', key);
  },
  snap: (_, s) => snap(s),
  play: (_, s, i) => show(s, i),
  same: (_, s) => board === s.state.board && (!m.playing() || sorted(hand.map(t => t.ch)) === sorted(s.state.rack)) && (!s.finished || pts.join() === s.state.scores.join()),
  reset: (_, s) => clear(s),
  paint: refresh,
  points: (_, seat) => pts[seat],
  news(_, s) { const x = s.moves[s.moves.length - 1], who = m.nameOf(1 - s.me); return x.p ? `${who} played ${x.w[0]} for ${x.s}` : x.x ? `${who} swapped ${x.x}` : `${who} passed`; },
  result(_, s) { const [a, z] = s.state.scores, w = s.winner; return w === null ? `A tie, ${a} each` : `${m.playing() && w === m.seat() ? 'You win' : m.nameOf(w) + ' wins'} ${Math.max(a, z)}–${Math.min(a, z)}`; },
  nums: t => [['Average score', t.avg], ['High score', t.high], ['Biggest win', t.margin == null ? null : '+' + t.margin], ['Best word', t.best ? `${t.best.w} ${t.best.s}` : null], ['All-seven plays', t.sweeps]],
});
})();
