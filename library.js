(() => {
'use strict';
const { $, el, me, rpc, nice, toast } = VS;
const game = id => VS_GAMES.find(g => g.id === id);
const records = {};

function card(g) {
  const c = el('article', 'gcard'), art = el('div', 'art ' + g.id); art.innerHTML = VS_ART[g.id] || '';
  const play = el('a', 'btn primary', 'Start a match'); play.href = g.path + '?new=1';
  play.onclick = e => { if (me.player) return; e.preventDefault(); toast('Pick a name first'); $('#nameIn').focus(); };
  const more = el('a', 'btn', 'Open'); more.href = g.path; more.setAttribute('aria-label', `Open ${g.name}`);
  const rec = records[g.id] = el('p', 'rec', 'No matches yet');
  c.append(art, el('div', 'body', el('h3', '', g.name), el('p', 'blurb', g.blurb), el('p', 'meta', g.meta.join(' · ')), rec, el('div', 'acts', play, more)));
  return c;
}
function hello() {
  const p = me.player;
  $('#nameForm').hidden = !!p;
  $('#sub').textContent = p ? `Playing as ${p.name}. Your record follows you through every game.` : 'No account needed. Pick a name and your record is kept on this device.';
}
async function lobby() {
  if (!me.player) return;
  let l; try { l = await rpc('wv_lobby', { p_secret: me.player.secret }); } catch { return; }
  for (const id in records) {
    const r = l.games[id]; if (!r) continue;
    records[id].replaceChildren(el('b', 'w', r.w), ' won · ', el('b', '', r.t), ' tied · ', el('b', 'l', r.l), ' lost');
  }
  const open = l.open.filter(o => game(o.game));
  $('#openWrap').hidden = !open.length;
  $('#open').replaceChildren(...open.map(o => {
    const a = el('a', 'openrow' + (o.my_turn ? ' mine' : ''), el('b', '', game(o.game).name), el('span', '', 'vs ' + o.rival), el('span', 'turn', o.my_turn === null ? 'Room ' + o.code : ['sort', 'sol', 'hue'].includes(o.game) ? (o.my_turn ? 'Yours to finish' : 'Waiting on them') : o.my_turn ? 'Your move' : 'Their move'));
    a.href = `${game(o.game).path}?room=${o.code}`; return a;
  }));
}
$('#games').append(...VS_GAMES.map(card));
$('#nameForm').onsubmit = async e => { e.preventDefault(); try { await VS.ensurePlayer($('#nameIn').value); hello(); toast(`Welcome, ${me.player.name}`); } catch (err) { toast(nice(err)); } };
$('#codeForm').onsubmit = async e => { e.preventDefault(); try { await VS.goRoom($('#codeIn').value, ''); } catch (err) { toast(nice(err)); } };
VS.settingsButton($('#gear'), hello);
document.addEventListener('visibilitychange', () => { if (!document.hidden) lobby(); });
addEventListener('pageshow', e => { if (e.persisted) lobby(); });
setInterval(() => { if (!document.hidden) lobby(); }, 15000);
hello(); VS.checkPlayer().then(() => { hello(); lobby(); });
})();
