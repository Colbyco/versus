// Things every page on the site shares: backend calls, the player identity, toasts, sound and the settings dialog.
// Player and settings use the same storage keys as Word Versus, so it is one identity everywhere.
window.VS = (() => {
  'use strict';
  const BASE = 'https://qcnyqoaqizhlnokulnxh.supabase.co';
  const KEY = 'sb_publishable_Ufn5c14m6In5aKE-LwmCdA_rdrPl7qb'; // public browser key; tables are locked behind functions
  const $ = s => document.querySelector(s);
  const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter(k => k != null).map(k => k instanceof Node ? k : String(k))); return e; };
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  };
  const me = { player: store.get('wv_player', null) };
  const settings = Object.assign({ nudge: true, sound: true }, store.get('wv_settings', {}));

  async function rpc(fn, body) {
    const r = await fetch(`${BASE}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const t = await r.text();
    if (!r.ok) { let m = 'Something went wrong'; try { m = JSON.parse(t).message || m; } catch {} throw new Error(m); }
    return t ? JSON.parse(t) : null;
  }
  const nice = e => ({ 'room not found': 'No room with that code', 'unknown player': 'Player not recognised', 'Failed to fetch': 'Connection problem — try again', 'no rival yet': 'Waiting for someone to join first', 'match over': 'That match is over', 'room full': 'That room is full' }[e.message] || e.message);

  let box;
  function toast(msg, cls) {
    if (!box) { box = el('div'); box.id = 'toasts'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.append(box); }
    const t = el('div', 'toast' + (cls ? ' ' + cls : ''), msg); box.append(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 320); }, 2600);
  }
  let ac;
  function tone(notes, type, vol, len) {
    if (!settings.sound) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
      notes.forEach(([f, d]) => {
        const t = ac.currentTime + d, o = ac.createOscillator(), g = ac.createGain();
        o.type = type; o.frequency.value = f;
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .006); g.gain.exponentialRampToValueAtTime(.001, t + len);
        o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len + .03);
      });
    } catch {}
  }
  const blip = () => tone([[660, 0], [880, .09]], 'sine', .12, .22);
  const click = k => tone([[520 + (k % 7) * 36, 0]], 'triangle', .05, .07);

  async function ensurePlayer(name) {
    name = (name || '').trim();
    if (!me.player) {
      if (!name) throw new Error('Pick a name first');
      me.player = await rpc('wv_register', { p_name: name });
    } else if (name && name !== me.player.name) me.player.name = (await rpc('wv_rename', { p_secret: me.player.secret, p_name: name })).name;
    store.set('wv_player', me.player);
    return me.player;
  }
  // Confirms the stored key is still good. Keeps it if the network is down.
  async function checkPlayer() {
    if (!me.player) return null;
    try {
      const w = await rpc('wv_whoami', { p_secret: me.player.secret });
      if (w) Object.assign(me.player, w); else { me.player = null; localStorage.removeItem('wv_player'); }
    } catch {}
    return me.player;
  }
  // Sends you to whichever game a room code belongs to.
  async function goRoom(code, root, watch) {
    code = code.trim().toUpperCase();
    if (!/^[A-Z]{5}$/.test(code)) throw new Error('Enter the 5-letter room code');
    const id = await rpc('wv_find_room', { p_code: code }), g = window.VS_GAMES.find(x => x.id === id);
    if (!g) throw new Error('room not found');
    location.href = `${root}${g.path}?room=${code}${watch ? '&watch=1' : ''}`;
  }
  async function copy(text, msg) { try { await navigator.clipboard.writeText(text); toast(msg); } catch { prompt('Copy this', text); } }

  // Realtime "something changed" pokes. Pages also poll, so this is only for speed.
  // on: { event: handler } for a game's own messages, sent with the returned poke's .send(event, payload).
  function live(topic, onPoke, on = {}) {
    try {
      const c = window.supabase.createClient(BASE, KEY, { auth: { persistSession: false } }).channel(topic, { config: { broadcast: { self: false } } });
      const poke = () => { try { c.send({ type: 'broadcast', event: 'poke', payload: {} }); } catch {} };
      poke.send = (event, payload) => { try { c.send({ type: 'broadcast', event, payload }); } catch {} };
      for (const k in on) c.on('broadcast', { event: k }, m => on[k](m.payload));
      c.on('broadcast', { event: 'poke' }, onPoke).subscribe(st => { if (st === 'SUBSCRIBED') poke(); });
      return poke;
    } catch { const none = () => {}; none.send = none; return none; }
  }

  const GEAR = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="8" cy="17" r="2" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
  function settingsButton(btn, onRename) {
    btn.innerHTML = GEAR; btn.setAttribute('aria-label', 'Settings');
    const d = el('dialog'), q = s => d.querySelector(s);
    d.innerHTML = `<form method="dialog"><h2>Settings</h2>
      <label class="row"><span>Nudge me when my rival plays</span><input type="checkbox" class="switch" data-k="nudge"></label>
      <label class="row"><span>Sounds</span><input type="checkbox" class="switch" data-k="sound"></label>
      <label class="stack"><span>Display name</span><input data-name maxlength="16" spellcheck="false"></label>
      <details><summary>Play as me on another device</summary>
        <p class="small">Your record is tied to this player key — no password needed. Copy it, then paste it on the other device.</p>
        <div class="joinrow"><input data-out readonly aria-label="Your player key"><button type="button" class="btn" data-copy>Copy</button></div>
        <div class="joinrow"><input data-in placeholder="Paste a player key" spellcheck="false" aria-label="Player key to use"><button type="button" class="btn" data-use>Use</button></div>
      </details><button class="btn primary" value="ok">Done</button></form>`;
    document.body.append(d);
    btn.onclick = () => {
      d.querySelectorAll('[data-k]').forEach(i => { i.checked = settings[i.dataset.k]; });
      q('[data-name]').value = me.player ? me.player.name : ''; q('[data-out]').value = me.player ? me.player.secret : ''; q('[data-in]').value = '';
      d.showModal();
    };
    d.querySelectorAll('[data-k]').forEach(i => { i.onchange = () => { settings[i.dataset.k] = i.checked; store.set('wv_settings', settings); if (i.dataset.k === 'sound' && i.checked) blip(); }; });
    d.addEventListener('close', async () => {
      const n = q('[data-name]').value.trim();
      if (!n || (me.player && n === me.player.name)) return;
      try { await ensurePlayer(n); if (onRename) onRename(); } catch (e) { toast(nice(e)); }
    });
    q('[data-copy]').onclick = () => me.player ? copy(me.player.secret, 'Player key copied') : toast('Pick a name first');
    q('[data-use]').onclick = async () => {
      const k = q('[data-in]').value.trim();
      try { const w = await rpc('wv_whoami', { p_secret: k }); if (!w) throw new Error(); store.set('wv_player', { id: w.id, name: w.name, secret: k }); location.reload(); }
      catch { toast('That key was not recognised'); }
    };
  }

  // Win / tie / loss block used by the game panels and the stats page.
  function wtl(r) {
    const v = el('div'), g = el('div', 'wtl'), bar = el('div', 'split');
    [['w', 'Wins'], ['t', 'Ties'], ['l', 'Losses']].forEach(([c, lab]) => {
      g.append(el('div', c, el('b', '', r[c]), el('span', '', lab)));
      if (r[c]) { const i = el('i', c); i.style.flex = r[c]; bar.append(i); }
    });
    bar.setAttribute('role', 'img'); bar.setAttribute('aria-label', `${r.w} wins, ${r.t} ties, ${r.l} losses`);
    v.append(g, bar); return v;
  }
  function form(list) {
    const f = el('div', 'form'); list.forEach(o => f.append(el('i', o, o.toUpperCase())));
    f.setAttribute('role', 'img'); f.setAttribute('aria-label', 'Last results, oldest first: ' + list.join(' ')); return f;
  }

  return { $, el, store, me, settings, rpc, nice, toast, blip, click, ensurePlayer, checkPlayer, goRoom, copy, live, settingsButton, wtl, form };
})();
