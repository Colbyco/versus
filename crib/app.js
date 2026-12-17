// Cribbage's table. Rooms, rematches and records come from shared/match.js, in its "race" mode, because both players discard at once.
// The table shows one hand (rec) and the first k entries of its log. pump() walks k forward one entry at a time, so everything
// on screen, from the pegs to the count, is worked out from (rec, k) in view() and draw().
(() => {
'use strict';
const { $, el, toast, nice } = VS, SEEN = 'wv_crib_seen';   // SEEN: the last hand whose count this player has looked at
const RANK = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'], SUIT = '♠♥♦♣';
const RNAME = ['Ace', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Jack', 'Queen', 'King'], SNAME = ['spades', 'hearts', 'diamonds', 'clubs'];
const rank = c => c >> 2, suit = c => c & 3, val = c => Math.min(rank(c) + 1, 10);
const short = c => RANK[rank(c)] + SUIT[suit(c)], long = c => `${RNAME[rank(c)]} of ${SNAME[suit(c)]}`;
const cap = t => t[0].toUpperCase() + t.slice(1);

let m = null, rec = null, k = 0, G = null;
let picked = [], pumping = false, sending = false, mem = null, shownPanel = '';
const cards = new Map(), at = {}, from = {};   // elements on the mat by key; where each one sits; where one about to appear flies in from
let mat, show, pill, bubble, tag, pegs;

// ---------- what the table should look like ----------
function recOf(s, last) {
  const st = s.state, src = last ? st.last : st, me = m.playing() ? m.seat() : null;
  const mine = me == null ? null : last ? (src.log.find(e => e.t === 'show' && e.k === 'hand' && e.s === me) || { c: [] }).c : st.mine;
  return { match: s.match, hand: src.hand, dealer: src.dealer, sc0: src.sc0, log: src.log, mine, disc: last ? [true, true] : st.disc, now: !last };
}
function view() {
  const L = rec.log.slice(0, k), pile = []; let series = 0;
  L.forEach(e => { if (e.t === 'play') pile.push({ c: e.c, s: e.s, series }); else if (e.t === 'end') series++; });
  return { L, pile, series, sc: k ? L[k - 1].sc : rec.sc0, count: pile.filter(p => p.series === series).reduce((a, p) => a + val(p.c), 0),
    cut: L.find(e => e.t === 'cut'), shows: L.filter(e => e.t === 'show') };
}
const atRest = () => !!rec && rec.now && k === rec.log.length && !pumping;
const acting = (s, x) => atRest() && !s.finished && !!s.players[1] && (s.state.phase === 'discard' ? !s.state.disc[x] : s.state.phase === 'peg' && s.state.turn === x);
const myMove = () => m.playing() && !sending && acting(m.state, m.seat());
const isMe = s => m.playing() && s === m.seat();
const whose = s => isMe(s) ? 'Your' : m.nameOf(s) + '’s';
const does = (s, verb, rest) => `${isMe(s) ? 'You ' + verb : m.nameOf(s) + ' ' + verb + 's'} ${rest}`;

function measure() {
  const W = mat.clientWidth, cw = Math.max(36, Math.min(78, W / 7)), ch = cw * 1.4;
  mat.style.setProperty('--cw', cw + 'px');
  G = { W, cw, ch, mid: ch * .62 + cw * .3, bot: ch * 1.47 + cw * .74 };
}
const tf = p => `translate(${p[0]}px,${p[1]}px) scale(${p[2]})`;
const spot = s => s === m.seat() ? [(G.W - G.cw) / 2, G.bot, 1] : [(G.W - G.cw * .62) / 2, 0, .62];   // the middle of a player's hand
function draw() {
  if (!rec || !G) return;
  const v = view(), st = m.state.state, me = m.seat(), top = 1 - me, items = [], can = myMove();
  const put = (key, c, x, y, sc, z, cls, o) => items.push({ key, c, p: [x, y, sc], z, cls: cls || '', ...o });
  const held = s => (rec.disc[s] ? 4 : 6) - v.pile.filter(p => p.s === s).length;
  const row = (n, f) => { const gap = n > 1 ? Math.min(G.cw * 1.08, (G.W - G.cw) / (n - 1)) : 0, x0 = (G.W - G.cw - gap * (n - 1)) / 2; for (let i = 0; i < n; i++) f(i, x0 + gap * i); };
  if (rec.mine) {
    const hand = rec.mine.filter(c => !v.pile.some(p => p.c === c)).sort((a, b) => a - b);
    picked = picked.filter(c => hand.includes(c));
    row(hand.length, (i, x) => {
      const c = hand[i], up = picked.includes(c), no = can && st.phase === 'peg' && val(c) + v.count > 31;
      put('c' + c, c, x, G.bot - (up ? G.ch * .2 : 0), 1, 20 + i, (can && !no ? 'can' : '') + (no ? ' dim' : '') + (up ? ' up' : ''), { tap: true, up });
    });
  } else row(held(me), (i, x) => put('a' + i, null, x, G.bot, 1, 20 + i));
  const nT = held(top), wT = G.cw * .62;
  for (let i = 0; i < nT; i++) put('b' + i, null, (G.W - wT - (nT - 1) * wT * .55) / 2 + i * wT * .55, 0, .62, 10 + i);
  put('deck', null, 0, G.mid, .85, 1);
  if (v.cut) put('c' + v.cut.c, v.cut.c, 0, G.mid, .85, 2, 'cut');
  const w = G.cw * .85, x0 = G.cw * 1.05, gap = Math.min(w * .62, (G.W - x0 - G.cw * .8 - w) / 7);
  v.pile.forEach((p, i) => put('c' + p.c, p.c, x0 + gap * i, G.mid + (p.s === me ? 1 : -1) * G.ch * .06, .85, 30 + i, p.series < v.series ? 'old' : '', { from: p.s === me && rec.mine ? null : spot(p.s) }));
  [0, 1].forEach(s => { if (rec.disc[s]) for (let i = 0; i < 2; i++) { const n = (s === rec.dealer ? 0 : 2) + i; put(`k${s}_${i}`, null, G.W - G.cw * .62 - n * 1.5, G.mid + n * 1.5, .62, 3 + n, '', { from: spot(s) }); } });

  const seen = new Set(), fresh = [];
  for (const it of items) {
    seen.add(it.key); let e = cards.get(it.key);
    if (!e) {
      e = el(it.tap ? 'button' : 'div', 'pc'); if (it.tap) { e.type = 'button'; e.onclick = () => tap(it.c); }
      if (it.c != null) e.innerHTML = `<b>${RANK[rank(it.c)]}</b><i>${SUIT[suit(it.c)]}</i><em>${SUIT[suit(it.c)]}</em>`;
      e.style.transition = 'none'; e.style.transform = tf(from[it.key] || it.from || [0, G.mid, .85]); delete from[it.key];
      mat.append(e); cards.set(it.key, e); fresh.push(e);
    }
    e.className = `pc ${it.c == null ? 'back' : 's' + suit(it.c)} ${it.cls}`;
    if (it.c != null) e.setAttribute('aria-label', long(it.c) + (it.up ? ', picked' : '')); else e.setAttribute('aria-hidden', 'true');
    if (e.tagName === 'BUTTON') e.tabIndex = it.tap && it.cls.includes('can') ? 0 : -1;
    e.style.zIndex = it.z; e._p = it.p; at[it.key] = it.p;
  }
  for (const [key, e] of cards) if (!seen.has(key)) { e.remove(); cards.delete(key); }
  if (fresh.length) void mat.offsetWidth;
  fresh.forEach((e, i) => { e.style.transition = ''; if (fresh.length > 3) { e.style.transitionDelay = i * 35 + 'ms'; setTimeout(() => { e.style.transitionDelay = ''; }, 700); } });
  for (const e of cards.values()) e.style.transform = tf(e._p);

  pill.hidden = !v.cut || v.shows.length > 0; pill.textContent = 'Count ' + v.count;
  tag.textContent = `${whose(rec.dealer)} crib`; tag.style.top = G.mid - 16 + 'px';
  panel(v);
  mat.style.height = Math.max(G.bot + G.ch, show.hidden ? 0 : show.offsetHeight) + 'px';
  // pegs: the front one marks the score, the back one where it was before
  if (!mem) mem = [0, 1].map(s => { let f = 0, b = -1; for (const h of [...(rec.now && st.last ? [st.last.sc0, ...st.last.log.map(e => e.sc)] : []), rec.sc0, ...v.L.map(e => e.sc)]) if (h[s] !== f) { b = f; f = h[s]; } return [f, b]; });
  [0, 1].forEach(s => {
    if (v.sc[s] !== mem[s][0]) mem[s] = v.sc[s] > mem[s][0] ? [v.sc[s], mem[s][0]] : [v.sc[s], -1];
    mem[s].forEach((n, i) => { const [x, y] = hole(s === me ? 1 : 0, n); pegs[s === me ? 1 : 0][i].style.transform = `translate(${x}px,${y}px)`; });
  });
}
const mini = (c, cls) => { const e = el('span', `mc s${suit(c)} ${cls || ''}`, short(c)); e.setAttribute('aria-label', long(c)); return e; };
const KIND = { fifteen: 'Fifteens', pair: 'Pairs', run: 'Runs', flush: 'Flush', nobs: 'Jack of the turned-up suit' };
function panel(v) {
  const key = v.shows.length ? rec.match + ':' + rec.hand + ':' + v.shows.length : '';
  if (key === shownPanel) return;
  shownPanel = key; show.hidden = !key;
  show.replaceChildren(...v.shows.map(e => {
    const sum = {}; e.parts.forEach(p => { sum[p.w] = (sum[p.w] || 0) + p.n; });
    return el('div', 'count', el('b', 't', `${whose(e.s)} ${e.k}`), el('b', 'n', e.n),
      el('span', 'cs', ...e.c.slice().sort((a, b) => a - b).map(c => mini(c)), mini(v.cut.c, 'cut')),
      el('p', 'why', Object.keys(sum).map(w => `${KIND[w]} ${sum[w]}`).join(' · ') || 'Nothing to count'));
  }));
}

// ---------- the peg board: three streets of 40 holes, two tracks ----------
function hole(t, n) {   // t: 0 the far player's track, 1 the near one. n: 0 and -1 are the starting holes, 121 is home.
  if (n <= 0) return [n ? 4 : 10.500, 14 + t * 10];
  if (n >= 121) return [421, 75];
  const s = Math.floor((n - 1) / 40), i = (n - 1) % 40, x = 18 + i * 9.600 + Math.floor(i / 5) * 2.400;
  return [s === 1 ? 427.200 - x : x, 14 + s * 28 + t * 10];
}
function buildBoard(box) {
  let h = '<path class="skunk" d="M112.800 65v20"/><text class="skunk" x="112.800" y="92">S</text>';
  for (const t of [0, 1]) for (let n = -1; n <= 120; n++) { const [x, y] = hole(t, n); h += `<circle class="h" cx="${x}" cy="${y}" r="1.900"/>`; }
  h += '<circle class="h" cx="421" cy="75" r="2.600"/>';
  for (const t of [0, 1]) for (const i of [1, 0]) h += `<circle class="peg p${t}${i ? ' back' : ''}" r="3.300"/>`;
  box.innerHTML = `<svg viewBox="0 0 428 96" aria-hidden="true">${h}</svg>`;
  const p = [...box.querySelectorAll('.peg')]; pegs = [[p[1], p[0]], [p[3], p[2]]];
  pegs.forEach((q, t) => q.forEach((e, i) => { const [x, y] = hole(t, -i); e.style.transform = `translate(${x}px,${y}px)`; }));
}

// ---------- walking through what happened ----------
let seenMem = null;
const seenHand = s => { const x = VS.store.get(SEEN, null) || seenMem; return x && x.code === s.code && x.match === s.match ? x.hand : null; };
const mark = (s, hand) => VS.store.set(SEEN, seenMem = { code: s.code, match: s.match, hand });
function open(s) {
  const st = s.state, was = seenHand(s);
  picked = []; mem = null;
  if (st.last && m.playing() && was != null && was < st.last.hand) { rec = recOf(s, true); k = Math.max(0, rec.log.findIndex(e => e.t === 'show')); }   // the count we never saw
  else { rec = recOf(s, false); k = rec.log.length; if (m.playing() && was == null) mark(s, st.hand - 1); }
}
function say(text, s) {
  bubble.textContent = text; bubble.style.top = (s === m.seat() ? G.mid + G.ch * .85 - 8 : G.mid - 22) + 'px';
  bubble.classList.remove('go'); void bubble.offsetWidth; bubble.classList.add('go');
}
function announce(e) {
  if (e.t === 'play') { VS.click(e.count); if (e.n) say(`${cap(e.why.join(' and '))} for ${e.n}`, e.s); }
  else if (e.t === 'go') say('Go', e.s);
  else if (e.t === 'end') { if (e.n) say(`${cap(e.why)} for 1`, e.s); }
  else if (e.t === 'cut') { VS.click(2); if (e.n) say('A jack turns up: 2 for the dealer', e.s); }
  else VS.click(e.n);
}
const dur = e => e.t === 'play' ? (e.n ? 1150 : isMe(e.s) ? 380 : 650) : e.t === 'go' ? 800 : e.t === 'end' ? (e.n ? 900 : 300) : e.t === 'cut' ? (e.n ? 1300 : 700) : 1300;
function line(e) {
  if (e.t === 'play') return does(e.s, 'play', `${short(e.c)}, count ${e.count}`) + (e.n ? ` — ${e.why.join(' and ')} for ${e.n}` : '');
  if (e.t === 'go') return does(e.s, 'say', 'go');
  if (e.t === 'end') return e.n ? does(e.s, 'take', `1 for ${e.why}`) : 'Thirty-one. The count starts again.';
  if (e.t === 'cut') return `${short(e.c)} turns up` + (e.n ? ` — 2 for ${isMe(e.s) ? 'you' : m.nameOf(e.s)}` : '');
  return `${whose(e.s)} ${e.k} counts ${e.n}`;
}
async function pump() {
  if (pumping) return;
  pumping = true;
  try {
    for (;;) {
      const s = m.state, st = s.state;
      if (!rec || rec.match !== s.match || (rec.hand !== st.hand && !(st.last && rec.hand === st.last.hand))) { clear(); open(s); draw(); continue; }
      const last = rec.hand !== st.hand;
      rec = recOf(s, last);
      if (k < rec.log.length) {
        const e = rec.log[k++]; draw(); m.refresh();
        if (!m.still()) { announce(e); await m.wait(dur(e)); }
        continue;
      }
      if (!last) break;
      if (m.playing()) { if (!(seenHand(s) >= rec.hand)) break; }   // wait for "Deal the next hand"
      else if (!m.still()) await m.wait(3500);
      clear(true); if (!m.still()) await m.wait(330);
      rec = recOf(m.state, false); k = 0; picked = []; draw(); m.refresh();
      if (!m.still()) await m.wait(450);
    }
  } finally { pumping = false; }
  draw(); m.refresh();
}
// Takes the cards off the mat: gathered back into the deck between hands, or knocked off the table for a new match.
function clear(gather) {
  const list = [...cards.values()]; cards.clear();
  if (!list.length || !G || m.still()) return list.forEach(e => e.remove());
  if (gather) { list.forEach(e => { e.style.transform = tf([0, G.mid, .85]); e.style.opacity = 0; }); setTimeout(() => list.forEach(e => e.remove()), 320); }
  else m.tumble(list.map(e => ({ el: e, wait: Math.random() * 200 })), e => { e.style.setProperty('--cw', e.getBoundingClientRect().width + 'px'); e.style.transition = 'none'; });
}

// ---------- playing ----------
function tap(c) {
  if (!myMove()) return;
  const st = m.state.state;
  if (st.phase === 'discard') { picked = picked.includes(c) ? picked.filter(x => x !== c) : [...picked, c].slice(-2); VS.click(picked.length); }
  else {
    if (val(c) + st.count > 31) return toast('That would take the count past 31');
    if (picked[0] === c) return act({ c });
    picked = [c]; VS.click(1);
  }
  draw(); m.hint();
}
async function act(move) {
  if (sending || !myMove()) return;
  sending = true; m.hint();
  if (move.d) move.d.forEach((c, i) => { from[`k${m.seat()}_${i}`] = at['c' + c]; });
  try { await m.send('wv_crib_play', { p_hand: rec.hand, p_n: rec.log.length, p_move: move }); picked = []; }
  catch (e) { if (!/out of sync|match over/.test(e.message)) toast(nice(e)); }
  sending = false; if (!pumping) { draw(); m.refresh(); }
}
function button(text, fn, off) { const b = el('button', 'btn primary', text); b.type = 'button'; b.onclick = fn; b.disabled = !!off; return b; }

VSMatch({
  id: 'crib', word: 'CRIBBAGE', race: true, again: 'new deal', tag: 'Fifteens, pairs and runs. First to 121 wins.',
  solo: () => 'Send your rival the link. The cards are dealt, and the hand starts when they open it.',
  rules: ['First to <b>121</b> wins. Every hand has three parts: the crib, the play, and the count.',
    '<b>The crib.</b> You get six cards and put two face down in the crib, a spare hand that scores for the dealer. The deal swaps every hand.',
    '<b>The play.</b> Take turns laying a card and adding to the count, which can’t pass <b>31</b>. Making 15 or 31 scores 2; a pair 2, three of a kind 6, four 12; a run of three or more scores a point a card, in any order. The last card before the count restarts scores 1.',
    '<b>The count.</b> Each hand, then the crib, is counted with the turned-up card: every set of cards adding to 15 scores 2, every pair 2, runs a point a card, four cards of one suit 4 (5 with the turned-up card), and the jack of the turned-up suit 1.',
    'Counting is done for you, and “go” is called for you when you can’t play. A jack turned up is 2 for the dealer.',
    'Win before your rival reaches 91 and it’s a <b>skunk</b>.'],
  build(x) {
    m = x;
    const board = el('div'); board.id = 'pegboard'; buildBoard(board);
    const felt = el('div'); felt.id = 'felt'; mat = el('div'); mat.id = 'mat'; felt.append(mat);
    show = el('div'); show.id = 'show'; show.hidden = true; pill = el('div'); pill.id = 'count'; pill.hidden = true;
    bubble = el('div'); bubble.id = 'say'; bubble.setAttribute('aria-hidden', 'true'); tag = el('div'); tag.id = 'cribtag';
    mat.append(show, pill, bubble, tag); m.table.append(board, felt); measure();
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && picked.length && !document.querySelector('dialog[open]')) { picked = []; draw(); m.hint(); } });
  },
  sync(x, s, fresh) { m = x; if (fresh && rec) { clear(); rec = null; } pump(); },
  layout() { measure(); draw(); },
  paint: () => {},
  busy: () => !!rec && (pumping || k < rec.log.length),
  acting: (_, s, x) => acting(s, x),
  points: (_, x) => rec ? view().sc[x] : '',
  note(_, s, x) {
    if (!rec || s.finished || !s.players[x]) return '';
    const t = [x === rec.dealer && 'dealer', acting(s, x) && (s.state.phase === 'discard' ? 'choosing' : 'to play'), !s.players[x].online && !isMe(x) && 'away'].filter(Boolean).join(' · ');
    return t && cap(t);
  },
  status(_, s) {
    const st = s.state, me = m.seat(), r = m.nameOf(1 - me);
    if (!rec) return '';
    if (!atRest()) {
      if (!pumping && !rec.now && k === rec.log.length && m.playing()) return [el('span', '', `Hand ${rec.hand} is counted.`), button('Deal the next hand', () => { mark(m.state, rec.hand); pump(); })];
      return k ? line(rec.log[k - 1]) : 'Dealing';
    }
    if (!m.playing()) return 'Spectating — ' + (st.phase === 'discard' ? 'they are choosing cards for the crib' : `${m.nameOf(st.turn)} to play, count ${st.count}`);
    const waiting = s.players[1 - me].online ? '' : ` ${r} is away; the match will keep.`;
    if (st.phase === 'discard') {
      if (st.disc[me]) return `Waiting for ${r} to choose.` + waiting;
      return [el('span', '', el('strong', '', 'Pick two cards'), ` for ${rec.dealer === me ? 'your' : r + '’s'} crib`), button(sending ? 'Sending' : 'Send to the crib', () => act({ d: picked.slice() }), picked.length !== 2 || sending)];
    }
    if (st.turn === me) return [el('span', '', el('strong', '', 'Your turn'), ` — the count is ${st.count}. ${picked.length ? 'Tap it again to play it.' : 'Tap a card to pick it.'}`)];
    return s.players[1 - me].online ? `${r} is thinking` : `${r} is away. The match will keep until they are back.`;
  },
  news(_, p, s) {
    if (s.me == null) return null;
    if (s.finished) return !p.finished && s.ended === 'resigned' && s.winner === s.me ? `${m.nameOf(1 - s.me)} resigned` : null;
    const mine = x => !!x.players[1] && (x.state.phase === 'discard' ? !x.state.disc[x.me] : x.state.turn === x.me);
    if (!mine(s) || (mine(p) && p.state.hand === s.state.hand)) return null;
    return s.state.hand !== p.state.hand ? (document.hidden ? `Hand ${s.state.hand} is dealt` : null) : `${m.nameOf(1 - s.me)} played — your turn`;
  },
  result(_, s) {
    const sc = s.state.scores, w = s.winner, l = sc[1 - w];
    return `${isMe(w) ? 'You win' : m.nameOf(w) + ' wins'}, ${sc[w]} to ${l}.${l < 61 ? ' A double skunk!' : l < 91 ? ' A skunk!' : ''}`;
  },
  side: { title: 'This hand', draw() {
    if (!rec) return [];
    const head = el('p', 'empty', `Hand ${rec.hand} · ${isMe(rec.dealer) ? 'your' : m.nameOf(rec.dealer) + '’s'} crib`), list = el('ul', 'tally');
    view().L.forEach(e => { if (e.n) list.append(el('li', '', el('span', '', `${isMe(e.s) ? 'You' : m.nameOf(e.s)} · ${e.t === 'play' ? e.why.join(', ') : e.t === 'end' ? e.why : e.t === 'cut' ? 'jack turned up' : e.k}`), el('b', '', '+' + e.n))); });
    return list.children.length ? [head, list] : [head, el('p', 'empty', 'No points yet.')];
  } },
  nums: t => [['Win rate', Math.round(t.w / t.played * 100) + '%'], ['Skunks', t.skunks], ['Biggest win', t.margin == null ? null : '+' + t.margin], ['Best hand', t.best], ['Average hand', t.hand], ['Average crib', t.crib], ['Pegged per deal', t.peg]],
});
})();
