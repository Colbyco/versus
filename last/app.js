// Last Card's table. Rooms, turns and records come from shared/match.js; the rules are wv_last_apply in db/boards.sql, and only the server can judge a move,
// because it alone knows the deck and the other hand. A card is two characters: a color a/b/c/d and a symbol 0-9, s (skip), v (reverse), d (draw two);
// ww is a wild and w4 a wild draw four.
(() => {
'use strict';
const { el } = VS;
const COLOR = { a: 'Coral', b: 'Gold', c: 'Teal', d: 'Violet' }, PIP = { a: '●', b: '▲', c: '■', d: '◆' };
const blank = () => ({ top: null, col: null, n: [0, 0], deck: 0, pile: 0, drew: false, hand: [], hands: null });
let m = null, V = blank(), can = false, picking = null, said = '', had = {}, topKey = '', box = {}, drawnSig = '', moving = false;

const view = s => { const t = s.state; return { top: t.top, col: t.col, n: t.n.slice(), deck: t.deck, pile: t.pile, drew: t.drew, hand: t.hand ? t.hand.slice() : null, hands: t.hands || null }; };
const wild = c => c[0] === 'w';
const fits = c => wild(c) || c[0] === V.col || (!wild(V.top) && c[1] === V.top[1]);
const sym = c => c === 'ww' ? '★' : c === 'w4' ? '+4' : c[1] === 's' ? '⊘' : c[1] === 'v' ? '⇄' : c[1] === 'd' ? '+2' : c[1];
const name = c => c === 'ww' ? 'a wild' : c === 'w4' ? 'a wild draw four' : `${COLOR[c[0]].toLowerCase()} ${{ s: 'skip', v: 'reverse', d: 'draw two' }[c[1]] || c[1]}`;
const order = c => (wild(c) ? 4 : 'abcd'.indexOf(c[0])) * 20 + '0123456789svdw4'.indexOf(c[1]);
const nothingToDraw = () => V.deck + V.pile < 2;

function face(c, tag = 'div') {
  const e = el(tag, 'card' + (wild(c) ? ' w' : ' k' + c[0]), el('i', 'pip', wild(c) ? '' : PIP[c[0]]), el('b', '', sym(c)), el('i', 'pip r', wild(c) ? '' : PIP[c[0]]));
  if (tag === 'button') e.type = 'button';
  e.setAttribute('aria-label', name(c).replace(/^a /, '')); return e;
}
const back = () => el('div', 'card back');
function fan(n, cards) {   // the other hand: backs while the match is on, faces once it is over
  const f = el('div', 'fan'); f.style.setProperty('--n', Math.max(1, cards ? cards.length : n));
  if (cards) cards.slice().sort((a, b) => order(a) - order(b)).forEach(c => f.append(face(c))); else for (let i = 0; i < n; i++) f.append(back());
  f.setAttribute('role', 'img'); f.setAttribute('aria-label', cards ? 'Left holding ' + cards.map(name).join(', ').replace(/\ba /g, '') : `${n} ${n === 1 ? 'card' : 'cards'}`);
  return f;
}
function act(text, fn, cls) { const b = el('button', 'btn' + (cls || ''), text); b.type = 'button'; b.onclick = fn; return b; }
function render() {
  const sig = JSON.stringify([V, can, picking, said, m.playing() ? m.seat() : null]);   // the page polls: leave the table alone when nothing changed, so buttons keep their focus
  if (sig === drawnSig) return; drawnSig = sig;
  const mine = m.playing() ? m.seat() : null, top = mine === null ? 1 : 1 - mine, bot = 1 - top, over = !!V.hands;
  box.them.replaceChildren(fan(V.n[top], over ? V.hands[top] : null));
  // the middle: the deck, the pile and the color to match
  const deck = el('button', 'card back deck' + (can && !V.drew && !nothingToDraw() ? ' can' : ''), el('b', '', V.deck)); deck.type = 'button';
  deck.setAttribute('aria-label', `Draw a card. ${V.deck} left in the deck`); deck.onclick = () => { if (can && !V.drew && !picking) m.move({ d: 1 }); };
  const key = V.pile + ':' + V.top, pile = V.top ? face(V.top) : el('div', 'card none');
  if (V.top && key !== topKey && topKey && !m.still()) pile.classList.add('in'); topKey = key;
  const chip = el('div', 'chip k' + (V.col || ''), V.col ? el('i', 'pip', PIP[V.col]) : '', V.col ? COLOR[V.col] : '');
  chip.setAttribute('aria-label', V.col ? 'Color to match: ' + COLOR[V.col] : '');
  box.mid.replaceChildren(deck, pile, chip);
  box.say.textContent = said;
  // what you can do besides tapping a card
  const k = [];
  if (picking) { k.push(el('span', 'ask', 'Pick a color')); for (const c of 'abcd') k.push(act(PIP[c] + ' ' + COLOR[c], () => { const p = picking; picking = null; m.move({ p, c }); }, ' pick k' + c)); k.push(act('Cancel', () => { picking = null; render(); })); }
  else if (can && V.drew) k.push(el('span', 'ask', 'You drew a card that fits'), act('Play it', () => tap(V.hand.length - 1), ' primary'), act('Keep it', () => m.move({ k: 1 })));
  else if (can && nothingToDraw()) k.push(el('span', 'ask', 'No cards left to draw'), act('Pass', () => m.move({ k: 1 })));
  box.acts.replaceChildren(...k);
  // your hand, sorted; a spectator sees backs
  const h = el('div', 'hand');
  if (over || mine === null) h.append(fan(V.n[bot], over ? V.hands[bot] : null));
  else {
    const now = {}, idx = V.hand.map((_, i) => i).sort((a, b) => order(V.hand[a]) - order(V.hand[b]) || a - b);
    for (const i of idx) {
      const c = V.hand[i], ok = can && !picking && (V.drew ? i === V.hand.length - 1 : true) && fits(c), b = face(c, 'button');
      now[c] = (now[c] || 0) + 1; if (now[c] > (had[c] || 0) && !m.still()) b.classList.add('in');
      b.classList.toggle('can', ok); b.classList.toggle('new', V.drew && i === V.hand.length - 1); b.classList.toggle('held', picking === c && wild(c));
      b.setAttribute('aria-disabled', !ok); b.onclick = () => tap(i); b.onanimationend = () => b.classList.remove('no', 'in'); h.append(b);
    }
    had = now;
  }
  box.hand.replaceChildren(h);
}
function tap(i) {
  const c = V.hand[i]; if (!can || picking) return;
  if ((V.drew && i !== V.hand.length - 1) || !fits(c)) { const b = [...box.hand.querySelectorAll('button.card')].find(x => x.getAttribute('aria-label') === name(c).replace(/^a /, '')); if (b) { b.classList.remove('no'); void b.offsetWidth; b.classList.add('no'); } return; }
  if (wild(c)) { picking = c; return render(); }
  m.move({ p: c });
}
// One line about a move, for the table and the nudge.
function tell(e, short) {
  const you = m.playing() && e.s === m.seat(), who = you ? 'You' : m.nameOf(e.s), other = m.playing() && 1 - e.s === m.seat() ? 'you' : m.nameOf(1 - e.s), s = you ? '' : 's';
  if (e.p) {
    const t = `${who} played ${name(e.p)}`, col = e.c ? `, and the color is ${COLOR[e.c].toLowerCase()}` : '', miss = other === 'you' ? 'miss a turn' : 'misses a turn';
    if (short) return t + col;
    return t + col + (e.g != null ? `. ${other === 'you' ? 'You pick' : other + ' picks'} up ${e.g} and ${miss}.` : !wild(e.p) && 'sv'.includes(e.p[1]) ? `. ${other === 'you' ? 'You' : other} ${miss}.` : '.');
  }
  if (e.d) return e.k ? `${who} drew a card and it did not fit.` : `${who} drew a card.`;
  return V.drew || !nothingToDraw() ? `${who} kept the card.` : `${who} passed.`;
}
async function play(_, s, i) {
  const e = s.moves[i], last = i === s.moves.length - 1, mine = m.playing() && e.s === m.seat(); picking = null; moving = true; can = false;
  said = tell(e);
  if (e.p) {
    V.top = e.p; V.col = e.c || e.p[0]; V.n[e.s]--; V.pile++; V.drew = false;
    if (mine && V.hand) { const k = V.hand.lastIndexOf(e.p); if (k >= 0) V.hand.splice(k, 1); }
    if (e.g) { V.n[1 - e.s] += e.g; V.deck = Math.max(0, V.deck - e.g); }
    VS.click(wild(e.p) ? 6 : 3);
  } else if (e.d) { V.n[e.s]++; V.deck = Math.max(0, V.deck - 1); VS.click(0); }
  if (last) V = view(s);   // cards you picked up are only known from the state that follows
  render(); rehint(); await m.wait(e.p ? 620 : 420); return true;
}
// The status line is only redrawn when the advice in it changes, so its buttons are not replaced under a finger.
let hinted = '';
function rehint() { const h = hint(); if (h !== hinted) { hinted = h; m.hint(); } }
function hint() { return V.drew ? 'play the card you drew, or keep it' : nothingToDraw() && !(V.hand || []).some(fits) ? 'nothing fits and nothing is left to draw' : (V.hand || []).some(fits) ? 'play a card that matches the color or the symbol' : 'nothing fits, so draw a card'; }

VSMatch({
  id: 'last', word: 'LAST CARD', tag: 'Match the color or the symbol. First to empty their hand wins.', hint, ending: '',
  rules: ['You each start with seven cards. On your turn, play one that matches the top card’s <b>color</b> or its <b>number or symbol</b>.',
    'Nothing fits? <b>Draw a card</b> from the deck. If it fits you may play it at once; otherwise your turn ends. You may also draw instead of playing.',
    '<b>⊘ Skip</b> and <b>⇄ Reverse</b>: your rival misses a turn. <b>+2</b>: they pick up two and miss a turn.',
    '<b>★ Wild</b> goes on anything and you name the next color. <b>+4</b> does the same, and your rival picks up four and misses a turn.',
    'The first to play their last card wins. The fewer cards you have picked up along the way, the better your numbers look.',
    'Each color has its own shape in the corner, so they can be told apart without the color.'],
  start: blank,
  build(x) {
    m = x; for (const k of ['them', 'mid', 'say', 'acts', 'hand']) { box[k] = el('div'); box[k].id = k; }
    box.say.setAttribute('aria-live', 'polite'); m.table.append(box.them, box.mid, box.say, box.acts, box.hand);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && picking) { picking = null; render(); } });
  },
  snap(_, s) { V = view(s); picking = null; moving = false; had = {}; topKey = ''; said = s.moves.length ? tell(s.moves[s.moves.length - 1]) : ''; render(); },
  play,
  same: (_, s) => JSON.stringify(V) === JSON.stringify(view(s)),
  async reset() { V = blank(); picking = null; said = ''; had = {}; topKey = ''; render(); await m.wait(250); },
  paint(_, ready) {   // the page checks for news every few seconds and is not "ready" while it does, so go by whose turn it is and whether cards are still moving
    const s = m.state, turn = m.playing() && !s.finished && !!s.players[1] && s.turn === s.me;
    if (ready) moving = false; can = turn && !moving; if (picking && !turn) picking = null; render(); rehint();
  },
  points: (_, seat) => V.n[seat] === 1 && !V.hands ? 'Last card!' : `${V.n[seat]} ${V.n[seat] === 1 ? 'card' : 'cards'}`,
  news: (_, s) => tell(s.moves[s.moves.length - 1], true),
  result(_, s) {
    const w = s.winner, n = s.state.n;
    if (w === null) return `Nothing left to play: a tie with ${n[0]} cards each`;
    const left = n[1 - w], lost = m.playing() && w !== m.seat() ? 'you were' : m.nameOf(1 - w) + ' was';
    return `${m.playing() && w === m.seat() ? 'You win' : m.nameOf(w) + ' wins'} — ${lost} left holding ${left} ${left === 1 ? 'card' : 'cards'}`;
  },
  side: { title: 'Last plays', draw(_, s) {
    if (!s.moves.length) return [el('p', 'empty', 'Nothing played yet.')];
    const h = el('div', 'plays');
    s.moves.slice(-9).reverse().forEach(e => { const r = el('p', 's' + e.s); if (e.p) r.append(face(e.p)); r.append(el('span', '', tell(e, true).replace(/\.$/, ''))); h.append(r); });
    return [h];
  } },
  nums: t => [['Win rate', Math.round(t.w / t.played * 100) + '%'], ['Rival left holding, on average', t.avg], ['Most a rival was left holding', t.best], ['Cards picked up per match', t.drawn], ['Wins without picking up', t.clean]],
});
})();
