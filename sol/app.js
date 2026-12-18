// Solitaire's table. Rooms, rematches and records come from shared/match.js, in its "race" mode: both players play the same deal at once.
// The browser never has the deal. `see` holds the cards this player has turned over so far (by place in the deal, see engine.js);
// a move that turns a new card shows its back until the server's answer says what it is.
(() => {
'use strict';
const { $, el, toast, nice } = VS, S = window.Sol;
const RANK = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'], SUIT = '♠♥♦♣';
const RNAME = ['Ace', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Jack', 'Queen', 'King'], SNAME = ['spades', 'hearts', 'diamonds', 'clubs'];
const PILE = p => p <= 6 ? `column ${p + 1}` : p === 7 ? 'the waste' : p === 12 ? 'the stock' : `the ${SNAME[p - 8]} pile`;
const blank = () => Array(52).fill(-1), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

let m = null, G = null, mat = null;
let see = blank(), mine = [], saved = 0, dirty = false, saving = false, stopping = false;   // my cards and moves; the version the server last gave them
let sel = null, look = 0, auto = false, armed = 0;                                          // sel: { pile, n } picked up; look: whose board is on screen
const cards = [], slots = [], tools = el('div'); tools.id = 'tools';

const me = () => m.state.state.p[m.seat()], other = x => m.state.state.p[x];
const over = p => p.done || p.stop;
const own = () => m.playing() && look === m.seat();
const now = () => S.play(see, mine) || S.start();
const solving = () => own() && !m.state.finished && !over(me()) && !stopping && !S.done(now());
// The position on screen, and the cards known for it.
function table() {
  if (own()) return { s: now(), v: see, live: true };
  const p = other(look);
  return p.m && S.play(p.see, p.m) ? { s: S.play(p.see, p.m), v: p.see } : { s: S.start(), v: blank() };
}

// ---------- drawing ----------
function measure() {
  const W = mat.clientWidth, gap = W * .02, cw = (W - gap * 6) / 7, ch = cw * 1.4;
  G = { gap, cw, ch, y0: ch + gap * 1.8, H: ch * 3.9 };
  mat.style.setProperty('--cw', cw + 'px'); mat.style.height = G.y0 + G.H + 'px';
  slots.forEach((b, p) => { b.style.transform = `translate(${X(p <= 6 ? p : p === 7 ? 1 : p === 12 ? 0 : p - 5)}px,${p <= 6 ? G.y0 : 0}px)`; });
}
const X = i => i * (G.cw + G.gap);
function draw() {
  if (!G) return;
  const { s, v, live } = table(), can = solving(), pos = [];
  const picked = (p, fromTop) => sel && sel.pile === p && fromTop < sel.n ? ' up' : '';
  s.t.forEach((p, i) => {
    const nd = s.dn[i], nu = p.length - nd, dOff = G.ch * .13, uOff = nu > 1 ? Math.min(G.ch * .3, (G.H - G.ch - nd * dOff) / (nu - 1)) : 0;
    p.forEach((id, j) => { pos[id] = { x: X(i), y: G.y0 + (j < nd ? j * dOff : nd * dOff + (j - nd) * uOff), z: 10 + j, up: j >= nd, top: true, cls: picked(i, p.length - 1 - j) }; });
  });
  s.stock.forEach((id, j) => { pos[id] = { x: X(0), y: 0, z: 10 + s.stock.length - j, up: false, top: j === 0, cls: '' }; });
  s.waste.forEach((id, j) => { pos[id] = { x: X(1), y: 0, z: 10 + j, up: true, top: j === s.waste.length - 1, cls: picked(7, s.waste.length - 1 - j) }; });
  s.f.forEach((p, k) => p.forEach((id, j) => { pos[id] = { x: X(3 + k), y: 0, z: 10 + j, up: true, top: j === p.length - 1, cls: picked(8 + k, p.length - 1 - j) }; }));
  cards.forEach((e, id) => {
    const o = pos[id], c = o.up ? v[id] : -1, face = c >= 0, tap = can && o.top && (face || !o.up);
    if (e._c !== c) {
      const turned = e._c !== undefined && face; e._c = c;
      e.innerHTML = face ? `<b>${RANK[c >> 2]}</b><i>${SUIT[c & 3]}</i><em>${SUIT[c & 3]}</em>` : '';
      if (turned && !m.still()) e.animate([{ scale: '0 1' }, { scale: '1 1' }], { duration: 170, easing: 'ease-out' });
    }
    e.className = `pc ${face ? 's' + (c & 3) : 'back'}${o.up && !face && live ? ' wait' : ''}${o.cls}${tap ? ' can' : ''}`;
    if (face) { e.setAttribute('aria-label', `${RNAME[c >> 2]} of ${SNAME[c & 3]}${o.cls ? ', picked up' : ''}`); e.removeAttribute('aria-hidden'); } else { e.removeAttribute('aria-label'); e.setAttribute('aria-hidden', 'true'); }
    e.tabIndex = tap && face ? 0 : -1;
    if (e._x !== o.x || e._y !== o.y) {      // a card on the move rides above the rest until it lands
      e.style.zIndex = 300 + o.z; clearTimeout(e._t); e._t = setTimeout(() => { e._t = 0; e.style.zIndex = e._z; }, 300);
      e.style.transform = `translate(${o.x}px,${o.y}px)`; e._x = o.x; e._y = o.y;
    } else if (!e._t) e.style.zIndex = o.z;
    e._z = o.z;
  });
  slots.forEach((b, p) => {
    b.className = 'slot' + (p >= 8 && p <= 11 ? ' f s' + (p - 8) : '') + (can && (p === 12 ? s.stock.length || s.waste.length : sel && S.apply(s, v, [sel.pile, p, sel.n])) ? ' can' : '');
    if (p === 12) { b.textContent = !s.stock.length && s.waste.length ? '↻' : ''; b.setAttribute('aria-label', s.stock.length ? `Stock, ${s.stock.length} cards: turn one` : s.waste.length ? 'Stock is empty: turn the waste back over' : 'Stock, empty'); b.tabIndex = can ? 0 : -1; }
    else b.tabIndex = can && sel && !(p <= 6 ? s.t[p] : p === 7 ? s.waste : s.f[p - 8]).length ? 0 : -1;
  });
}

// ---------- playing ----------
function locate(s, id) {
  for (let i = 0; i < 7; i++) { const j = s.t[i].indexOf(id); if (j >= 0) return [i, j, s.t[i].length]; }
  let j = s.waste.indexOf(id); if (j >= 0) return [7, j, s.waste.length];
  for (let k = 0; k < 4; k++) { j = s.f[k].indexOf(id); if (j >= 0) return [8 + k, j, s.f[k].length]; }
  return [12, s.stock.indexOf(id), s.stock.length];
}
function push(mv) {
  const s = S.apply(now(), see, mv); if (!s) return false;
  mine.push(mv); sel = null; VS.click(mv[0] === 12 ? 1 : mv[1] >= 8 ? 6 : 3); changed(); return true;
}
// Tap a card to pick it up (with everything on top of it), then tap where it goes. Tap it again and it goes where it fits best.
function tapCard(id) {
  if (!solving() || auto) return;
  const s = now(), [p, j, len] = locate(s, id);
  if (p === 12) return void push([12, 7, 1]);
  if ((p <= 6 && j < s.dn[p]) || see[id] < 0 || (p > 6 && j !== len - 1)) return;
  if (sel && sel.pile !== p && push([sel.pile, p, sel.n])) return;
  const n = p <= 6 ? len - j : 1;
  if (sel && sel.pile === p && sel.n === n) {
    const b = S.best(s, see, p, n); if (b != null) return void push([p, b, n]);
    sel = null; nope(cards[id]); return draw();
  }
  sel = { pile: p, n }; VS.click(0); draw();
}
function tapPile(p) {
  if (!solving() || auto) return;
  if (p === 12) return void push([12, 7, 1]);
  if (sel && sel.pile !== p && push([sel.pile, p, sel.n])) return;
  if (sel) { sel = null; draw(); }
}
function nope(e) { if (!m.still()) e.animate([{ translate: '-4px 0' }, { translate: '4px 0' }, { translate: '0 0' }], { duration: 220 }); }
function undo() { if (!solving() || auto || !mine.length) return; mine.pop(); sel = null; changed(); }
// With nothing left face down the rest is only housekeeping, so it can play itself. Stock cards still have to come back from the server one by one.
async function finishUp() {
  if (auto || !solving()) return;
  auto = true; sel = null; controls();
  const match = m.state.match;
  while (auto && m.state.match === match && solving()) {
    const s = now();
    if (s.waste.some(id => see[id] < 0)) { await m.wait(100); continue; }
    const mv = S.next(s, see); if (!mv || !push(mv)) break;
    await m.wait(120);
  }
  auto = false; controls();
}
function stop() {
  if (!solving()) return;
  if (Date.now() - armed > 4000) { armed = Date.now(); controls(); setTimeout(controls, 4100); return; }
  armed = 0; stopping = true; auto = false; sel = null; dirty = true; draw(); controls(); m.refresh(); save();
}

// ---------- saving: one request at a time, always the newest list ----------
function changed() { dirty = true; if (S.done(now())) VS.blip(); draw(); controls(); m.refresh(); save(); }
async function save() {
  if (saving || !dirty) return;
  saving = true; let fails = 0, list, quit;
  while (dirty) {
    const match = m.state.match; dirty = false; if (!fails) { list = mine.slice(); quit = stopping; }   // after a failure, repeat the same list: the server may already have it
    try { const s = await m.send('wv_sol_play', { p_v: saved, p_moves: list, p_stop: quit }); saved = s.state.p[m.seat()].v; if (fails) { fails = 0; dirty = !same(mine, list); } }
    catch (e) {
      if (m.state.match !== match) break;
      if (/match over/.test(e.message)) { stopping = false; break; }                // the rival's last move ended it first; the next state shows how
      if (/out of sync|bad move/.test(e.message)) { saved = -1; stopping = false; toast('This game changed in another tab'); break; }   // the next state from the server replaces ours
      dirty = true; if (!fails++) toast(nice(e)); await m.wait(Math.min(8000, 1000 * fails));
      if (m.state.match !== match) break;
    }
  }
  saving = false; if (m.state) sync(m, m.state, false);
}
function sync(x, s, fresh) {
  m = x;
  if (fresh) { see = blank(); sel = null; auto = false; stopping = false; armed = 0; dirty = false; look = m.seat(); mine = m.playing() ? me().m.slice() : []; saved = m.playing() ? me().v : 0; }
  else if (m.playing() && !dirty && !saving && me().v > saved) {   // played on in another tab or device
    saved = me().v; if (!same(me().m, mine)) { mine = me().m.slice(); sel = null; }
  }
  if (m.playing()) me().see.forEach((c, i) => { if (c >= 0) see[i] = c; });
  if (look !== m.seat() && !other(look).m) look = m.seat();
  draw(); controls();
}

// ---------- around the table ----------
function button(text, fn, o = {}) { const b = el('button', 'btn' + (o.main ? ' primary' : ''), text); b.type = 'button'; b.onclick = fn; b.disabled = !!o.off; if (o.on != null) b.setAttribute('aria-pressed', o.on); b.dataset.k = o.k || text; return b; }
const whose = x => m.playing() && x === m.seat() ? 'Yours' : m.nameOf(x) + '’s';
function controls() {
  const s = m.state, k = [];
  if (solving()) {
    const cur = now();
    k.push(button('Undo', undo, { off: !mine.length || auto }));
    if (S.open(cur)) k.push(button(auto ? 'Finishing' : 'Finish up', finishUp, { off: auto, main: true, k: 'finish' }));
    k.push(button(Date.now() - armed < 4000 ? 'Sure? This ends your game' : 'I’m stuck', stop, { k: 'stop' }));
  } else if (s.players[1] && other(0).m && other(1).m) for (const x of [m.seat(), 1 - m.seat()]) k.push(button(whose(x), () => { look = x; sel = null; draw(); controls(); }, { on: look === x }));
  const key = k.map(b => b.outerHTML).join('');
  if (tools._k === key) return;
  const had = tools.contains(document.activeElement) ? document.activeElement.dataset.k : null;
  tools._k = key; tools.replaceChildren(...k); if (had) { const b = k.find(b => b.dataset.k === had && !b.disabled); if (b) b.focus(); }
}
const moves = n => `${n} ${n === 1 ? 'move' : 'moves'}`;
const homeOf = x => m.playing() && x === m.seat() && !m.state.finished && !over(me()) ? S.home(now()) : other(x).k;

VSMatch({
  id: 'sol', word: 'SOLITAIRE', race: true, tag: 'One deal, two players. Most cards home wins.', again: 'new deal',
  solo: () => S.done(now()) ? `Cleared in ${moves(mine.length)}. Send your rival the link and see if they can match it.` : m.playing() && (me().stop || stopping) ? `You stopped with ${me().k} home. Send your rival the link and see if they can beat it.`
    : 'Send your rival the link. You can start now; they get the same deal.',
  rules: ['Build the four piles at the top from <b>ace to king</b>, one suit each. Every card you get there is a card home.',
    'In the columns, cards go down in rank and <b>alternate red and black</b>. A run moves together, and only a king can start an empty column.',
    'Tap the stock to turn a card. When it runs out, tap it again to go round once more, as often as you like.',
    'Tap a card to pick it up, then tap where it goes. <b>Tap it a second time</b> and it goes where it fits best.',
    'You both get the same deal. <b>More cards home wins</b>; if that is level, fewer moves wins. There is no clock, and undo is free.',
    'When nothing more will go, press <b>I’m stuck</b> to stand on what you have. If your rival already has more home, that settles it.',
    'You see how many cards your rival has home, but not their table until you have finished.'],
  start: () => ({}),
  build(x) {
    m = x; mat = el('div'); mat.id = 'mat'; m.table.append(mat);
    for (let p = 0; p <= 12; p++) { const b = el('button', 'slot', p >= 8 && p <= 11 ? SUIT[p - 8] : ''); b.type = 'button'; b.onclick = () => tapPile(p); if (p !== 12) b.setAttribute('aria-label', 'Empty: ' + PILE(p)); slots.push(b); mat.append(b); }
    for (let id = 0; id < 52; id++) { const e = el('button', 'pc back'); e.type = 'button'; e.onclick = () => tapCard(id); cards.push(e); mat.append(e); }
    m.table.after(tools); measure();
    document.addEventListener('keydown', e => {
      if (document.querySelector('dialog[open]') || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
      if (e.key === 'Escape' && sel) { sel = null; draw(); }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
    });
  },
  layout() { measure(); draw(); },
  sync,
  paint: () => {},
  points: (_, x) => homeOf(x) + '/52',
  note: (_, s, x) => { const p = s.state.p[x]; return s.finished ? '' : p.done ? 'Cleared' : p.stop ? 'Stopped' : ''; },
  status(_, s) {
    if (!m.playing()) return 'Spectating. Both tables stay hidden until the match is over.';
    const r = m.nameOf(1 - m.seat()), o = other(1 - m.seat()), p = me(), away = s.players[1 - m.seat()].online ? '' : ', but away. The match will keep';
    if (p.done || S.done(now())) return `Cleared in ${moves(mine.length)}. ${r} is still playing${away}.`;
    if (p.stop || stopping) return `You stopped with ${p.k} home. ${r} is still playing${away}.`;
    if (o.done) return `${r} has cleared the table. Clear yours in fewer moves to win.`;
    if (o.stop) return `${r} stopped with ${o.k} home. Get more than that home and you win.`;
    return 'Get every card onto the four piles, ace to king. Tap a card twice to send it where it fits.';
  },
  news(_, p, s) {
    const a = p.state.p, b = s.state.p;
    if (s.finished && !p.finished) return s.ended === 'resigned' ? (s.winner === s.me || s.me == null ? `${m.nameOf(1 - s.winner)} resigned` : null) : s.me == null || over(a[s.me]) ? 'The match is over' : null;
    for (const x of [0, 1]) if (s.match === p.match && x !== s.me) {
      if (b[x].done && !a[x].done) return `${m.nameOf(x)} has cleared the table`;
      if (b[x].stop && !a[x].stop) return `${m.nameOf(x)} stopped with ${b[x].k} home`;
    }
    return null;
  },
  result(_, s) {
    const p = s.state.p, k = p.map(x => x.k), n = p.map(x => x.m.length), w = s.winner, who = x => m.playing() && x === m.seat() ? 'You win' : m.nameOf(x) + ' wins';
    const both = k[0] === 52 ? 'Both cleared the table' : `${k[0]} home each`;
    if (w === null) return `A tie: ${both.toLowerCase()}, in ${moves(n[0])}.`;
    return k[0] !== k[1] ? `${who(w)}, ${k[w]} cards home to ${k[1 - w]}.` : `${both}. ${who(w)} on moves, ${n[w]} to ${n[1 - w]}.`;
  },
  side: { title: 'Cards home', draw(_, s) {
    return [0, 1].filter(x => s.players[x]).sort((a, b) => (a === m.seat() ? 0 : 1) - (b === m.seat() ? 0 : 1)).map(x => {
      const k = homeOf(x), bar = el('div', 'bar', el('i')); bar.firstChild.style.width = k / 52 * 100 + '%';
      const row = el('div', 'race', el('span', '', m.playing() && x === m.seat() ? 'You' : m.nameOf(x)), el('b', '', k), bar);
      row.setAttribute('role', 'img'); row.setAttribute('aria-label', `${m.nameOf(x)}: ${k} of 52 cards home`); return row;
    }).concat(s.players[1] ? [] : [el('p', 'empty', 'Nobody has joined yet.')]);
  } },
  nums: t => [['Win rate', Math.round(t.w / t.played * 100) + '%'], ['Tables cleared', t.cleared], ['Average cards home', t.avg], ['Fewest moves to clear', t.best]],
});
})();
