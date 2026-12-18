-- Turn-based two-player board games. Generic room + results tables; each game supplies an
-- "init" state and an "apply move" function (see wv_b_init / wv_b_apply at the bottom of the rules section).
create table if not exists public.wv_b_rooms (
  code text primary key,
  game text not null,
  match_no int not null default 1,
  p0 uuid not null references public.wv_players(id) on delete cascade,
  p1 uuid references public.wv_players(id) on delete cascade,
  seen0 timestamptz not null default now(),
  seen1 timestamptz,
  first int not null,
  turn int not null,
  state jsonb not null,
  moves jsonb not null default '[]'::jsonb,
  finished boolean not null default false,
  winner int,               -- 0 / 1, or null for a tie (when finished)
  ended text,               -- 'played', 'resigned' or 'agreed'
  offer int,                -- the seat with a draw offer on the table
  offered int[] not null default '{-9,-9}',   -- how many moves had been made when each seat last offered
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.wv_b_results (
  room_code text not null,
  match_no int not null,
  game text not null,
  player_id uuid not null references public.wv_players(id) on delete cascade,
  opp_id uuid not null references public.wv_players(id) on delete cascade,
  outcome text not null check (outcome in ('w','l','t')),
  score int not null,
  opp_score int not null,
  detail jsonb not null default '{}'::jsonb,
  finished_at timestamptz not null default now(),
  primary key (room_code, match_no, player_id)
);
create index if not exists wv_b_results_player_idx on public.wv_b_results(player_id, game);
create index if not exists wv_b_results_opp_idx on public.wv_b_results(opp_id);
create index if not exists wv_b_rooms_p0_idx on public.wv_b_rooms(p0);
create index if not exists wv_b_rooms_p1_idx on public.wv_b_rooms(p1);
alter table public.wv_b_rooms enable row level security;
alter table public.wv_b_results enable row level security;

-- ---------- rules: Mancala (Kalah, 6 pits, 4 stones) ----------
-- Board cells: 0-5 seat 0's pits, 6 seat 0's store, 7-12 seat 1's pits, 13 seat 1's store.
create or replace function public.wv_mancala_apply(p_state jsonb, p_seat int, p_pit int)
returns jsonb language plpgsql immutable set search_path to 'public' as $$
declare b int[]; cap int[]; ext int[]; hand int; pos int := p_pit; own int := p_seat * 7; store int := p_seat * 7 + 6;
  skip int := (1 - p_seat) * 7 + 6; nxt int := 1 - p_seat; s0 int; s1 int; i int; opp int; got int; over boolean := false;
begin
  select array_agg(v::int order by o) into b from jsonb_array_elements_text(p_state->'board') with ordinality t(v, o);
  select array_agg(v::int order by o) into cap from jsonb_array_elements_text(p_state->'cap') with ordinality t(v, o);
  select array_agg(v::int order by o) into ext from jsonb_array_elements_text(p_state->'extra') with ordinality t(v, o);
  if p_pit is null or p_pit < own or p_pit > own + 5 then raise exception 'bad move'; end if;
  hand := b[p_pit + 1];
  if hand = 0 then raise exception 'bad move'; end if;
  b[p_pit + 1] := 0;
  while hand > 0 loop
    pos := (pos + 1) % 14;
    if pos = skip then continue; end if;
    b[pos + 1] := b[pos + 1] + 1; hand := hand - 1;
  end loop;
  if pos = store then
    nxt := p_seat;
  elsif pos between own and own + 5 and b[pos + 1] = 1 then
    opp := 12 - pos;
    if b[opp + 1] > 0 then
      got := b[opp + 1] + 1; b[opp + 1] := 0; b[pos + 1] := 0; b[store + 1] := b[store + 1] + got;
      cap[p_seat + 1] := cap[p_seat + 1] + got;
    end if;
  end if;
  s0 := b[1]+b[2]+b[3]+b[4]+b[5]+b[6]; s1 := b[8]+b[9]+b[10]+b[11]+b[12]+b[13];
  if s0 = 0 or s1 = 0 then
    over := true; b[7] := b[7] + s0; b[14] := b[14] + s1;
    for i in 1..6 loop b[i] := 0; b[i + 7] := 0; end loop;
  elsif nxt = p_seat then
    ext[p_seat + 1] := ext[p_seat + 1] + 1;
  end if;
  return jsonb_build_object('state', jsonb_build_object('board', to_jsonb(b), 'cap', to_jsonb(cap), 'extra', to_jsonb(ext)),
    'turn', nxt, 'over', over);
end $$;

-- ---------- rules: Four in a Row (7 columns, 6 rows) ----------
-- Cells run left to right from the bottom row: cell = row * 7 + column. -1 is empty, else the owning seat.
create or replace function public.wv_four_apply(p_state jsonb, p_seat int, p_col int)
returns jsonb language plpgsql immutable set search_path to 'public' as $$
declare b int[]; r int := 0; c int; y int; k int; s int; run int[]; line int[] := '{}'; dir text; won int[] := array[0, 0]; over boolean;
  dc int[] := array[1, 0, 1, 1]; dr int[] := array[0, 1, 1, -1]; nm text[] := array['h', 'v', 'd', 'd'];
begin
  if p_col is null or p_col < 0 or p_col > 6 then raise exception 'bad move'; end if;
  select array_agg(v::int order by o) into b from jsonb_array_elements_text(p_state->'board') with ordinality t(v, o);
  while r < 6 and b[r * 7 + p_col + 1] <> -1 loop r := r + 1; end loop;
  if r > 5 then raise exception 'bad move'; end if;
  b[r * 7 + p_col + 1] := p_seat;
  for k in 1..4 loop
    run := array[r * 7 + p_col];
    foreach s in array array[1, -1] loop
      c := p_col + s * dc[k]; y := r + s * dr[k];
      while c between 0 and 6 and y between 0 and 5 loop
        exit when b[y * 7 + c + 1] <> p_seat;
        run := run || (y * 7 + c); c := c + s * dc[k]; y := y + s * dr[k];
      end loop;
    end loop;
    if cardinality(run) >= 4 then line := line || run; dir := coalesce(dir, nm[k]); won[p_seat + 1] := 1; end if;
  end loop;
  over := cardinality(line) > 0 or not (-1 = any(b));
  return jsonb_build_object('turn', 1 - p_seat, 'over', over, 'state', jsonb_build_object('board', to_jsonb(b), 'won', to_jsonb(won), 'dir', dir,
    'line', coalesce((select jsonb_agg(distinct x) from unnest(line) x), '[]'::jsonb)));
end $$;

-- ---------- rules: Tilework (crossword tiles, 13 by 13) ----------
-- Board: 169 characters row by row, '.' empty, 'A' a tile, 'a' a wild tile standing for A.
-- Moves in: {"p": [[cell, letter], ...]} to play, {"x": "ABC"} to swap (empty to pass).
create table if not exists public.wv_dict (word text primary key);   -- filled from an-array-of-english-words, 2 to 13 letters
alter table public.wv_dict enable row level security;

create or replace function public.wv_shuffle(p text)
returns text language sql volatile set search_path to 'public' as $$
  select coalesce(string_agg(c, '' order by random()), '') from regexp_split_to_table(p, '') c where c <> ''
$$;

create or replace function public.wv_tiles_init()
returns jsonb language plpgsql volatile set search_path to 'public' as $$
declare bag text := wv_shuffle('EEEEEEEEEAAAAAAAIIIIIIOOOOOOUUUSSSSSRRRRRTTTTTNNNNNLLLLDDDGGGCCCMMPPPBBHHFYYWKVJQXZ??');
begin
  return jsonb_build_object('board', repeat('.', 169), 'racks', jsonb_build_array(substr(bag, 1, 7), substr(bag, 8, 7)), 'bag', substr(bag, 15),
    'scores', '[0,0]'::jsonb, 'idle', 0, 'best', '[null,null]'::jsonb, 'sweeps', '[0,0]'::jsonb, 'adj', '[0,0]'::jsonb);
end $$;

create or replace function public.wv_tiles_apply(p_state jsonb, p_seat int, p_move jsonb)
returns jsonb language plpgsql volatile set search_path to 'public' as $$
declare
  vals int[] := array[1,4,3,2,1,5,3,4,1,9,5,2,3,1,1,3,10,1,1,1,2,5,5,7,4,8];
  bonus text := '..W...l..L....l.....w...l......L...l..WL.lw.....w.........l.......w...l.l..L..l...l...l...l..L..l.l...w.......l.........w.....wl.LW..l...L......l...w.....l....L..l...W..';
  old text := p_state->>'board'; b text := p_state->>'board'; racks text[]; rack text; bag text := p_state->>'bag';
  sc int[]; sweeps int[]; best jsonb := p_state->'best'; idle int := (p_state->>'idle')::int; adj int[] := array[0, 0];
  e jsonb; ch text; c int; at int; cells int[] := '{}'; n int; flat boolean; up boolean; step int; st int; k int; s int;
  a int; z int; w text; sum_ int; mul int; v int; x text; words text[] := '{}'; bad text; score int := 0; rec jsonb; over boolean := false; give text;
begin
  select array_agg(q order by o) into racks from jsonb_array_elements_text(p_state->'racks') with ordinality t(q, o);
  select array_agg(q::int order by o) into sc from jsonb_array_elements_text(p_state->'scores') with ordinality t(q, o);
  select array_agg(q::int order by o) into sweeps from jsonb_array_elements_text(p_state->'sweeps') with ordinality t(q, o);
  rack := racks[p_seat + 1];
  if jsonb_typeof(p_move->'p') = 'array' then
    n := jsonb_array_length(p_move->'p');
    if n < 1 or n > 7 then raise exception 'bad move'; end if;
    for e in select * from jsonb_array_elements(p_move->'p') loop
      if jsonb_typeof(e) <> 'array' or (e->>0) !~ '^\d{1,3}$' or (e->>1) !~ '^[A-Za-z]$' or jsonb_array_length(e) <> 2 then raise exception 'bad move'; end if;
      c := (e->>0)::int; ch := e->>1;
      if c > 168 or substr(b, c + 1, 1) <> '.' then raise exception 'That square is taken'; end if;
      at := strpos(rack, case when ch ~ '[a-z]' then '?' else ch end);
      if at = 0 then raise exception 'bad move'; end if;
      rack := overlay(rack placing '' from at for 1); b := overlay(b placing ch from c + 1 for 1); cells := cells || c;
    end loop;
    select array_agg(q order by q), bool_and(q / 13 = cells[1] / 13), bool_and(q % 13 = cells[1] % 13) into cells, flat, up from unnest(cells) q;
    if not flat and not up then raise exception 'Tiles must go in one row or column'; end if;
    step := case when flat then 1 else 13 end;
    c := cells[1];
    while c <= cells[n] loop
      if substr(b, c + 1, 1) = '.' then raise exception 'No gaps between your tiles'; end if;
      c := c + step;
    end loop;
    if old = repeat('.', 169) then
      if not 84 = any(cells) then raise exception 'The first word must cover the center'; end if;
      if n < 2 then raise exception 'The first word needs two letters'; end if;
    elsif not exists (select 1 from unnest(cells) q where (q % 13 > 0 and substr(old, q, 1) <> '.') or (q % 13 < 12 and substr(old, q + 2, 1) <> '.')
        or (q >= 13 and substr(old, q - 12, 1) <> '.') or (q < 156 and substr(old, q + 14, 1) <> '.')) then
      raise exception 'Connect to a word on the board';
    end if;
    -- the line the tiles share, then the line crossing each tile
    for k in 0..n loop
      st := case when k = 0 then step else 14 - step end; c := cells[greatest(k, 1)];
      a := case when st = 1 then c / 13 * 13 else c % 13 end; z := a + st * 12;
      while c > a and substr(b, c - st + 1, 1) <> '.' loop c := c - st; end loop;
      w := ''; sum_ := 0; mul := 1;
      while c <= z loop
        ch := substr(b, c + 1, 1); exit when ch = '.';
        v := case when ch between 'A' and 'Z' and ch = upper(ch) then vals[ascii(ch) - 64] else 0 end;
        if substr(old, c + 1, 1) = '.' then
          x := substr(bonus, c + 1, 1);
          if x = 'l' then v := v * 2; elsif x = 'L' then v := v * 3; elsif x = 'w' then mul := mul * 2; elsif x = 'W' then mul := mul * 3; end if;
        end if;
        w := w || ch; sum_ := sum_ + v; c := c + st;
      end loop;
      if length(w) > 1 then words := words || upper(w); score := score + sum_ * mul; end if;
    end loop;
    select string_agg(distinct q, ', ') into bad from unnest(words) q where not exists (select 1 from wv_dict d where d.word = lower(q));
    if bad is not null then raise exception 'Not in the dictionary: %', bad; end if;
    if n = 7 then score := score + 40; sweeps[p_seat + 1] := sweeps[p_seat + 1] + 1; end if;
    sc[p_seat + 1] := sc[p_seat + 1] + score; idle := 0;
    if score > coalesce((best->p_seat->>'s')::int, -1) then best := jsonb_set(best, array[p_seat::text], jsonb_build_object('w', words[1], 's', score)); end if;
    rec := jsonb_build_object('p', p_move->'p', 'w', to_jsonb(words), 's', score);
    k := 7 - length(rack); rack := rack || substr(bag, 1, k); bag := substr(bag, k + 1);
  elsif jsonb_typeof(p_move->'x') = 'string' then
    -- swap: the new tiles are drawn before the old ones go back. An empty swap is a pass.
    give := p_move->>'x'; n := length(give);
    if n > 7 or n > length(bag) then raise exception 'Not enough tiles left in the bag'; end if;
    for s in 1..n loop
      at := strpos(rack, substr(give, s, 1)); if at = 0 then raise exception 'bad move'; end if;
      rack := overlay(rack placing '' from at for 1);
    end loop;
    rack := rack || substr(bag, 1, n); bag := case when n > 0 then wv_shuffle(substr(bag, n + 1) || give) else bag end;
    idle := idle + 1; rec := jsonb_build_object('x', n);
  else raise exception 'bad move';
  end if;
  racks[p_seat + 1] := rack;
  -- over when someone runs out with the bag empty, or after four turns in a row without a word
  if rack = '' or idle >= 4 then
    over := true;
    for s in 1..2 loop
      select -coalesce(sum(vals[ascii(q) - 64]), 0) into v from regexp_split_to_table(racks[s], '') q where q between 'A' and 'Z';
      adj[s] := v; sc[s] := sc[s] + v;
    end loop;
  end if;
  return jsonb_build_object('turn', 1 - p_seat, 'over', over, 'move', rec, 'state', jsonb_build_object('board', b, 'racks', to_jsonb(racks), 'bag', bag,
    'scores', to_jsonb(sc), 'idle', idle, 'best', best, 'sweeps', to_jsonb(sweeps), 'adj', to_jsonb(adj)));
end $$;

-- What one seat may see of a match. Tilework hides the bag and the rival's tiles until the match is over; Cribbage hides the hands, the crib and the starter.
-- Solitaire never shows the deal, and shows the other board only to a player who has finished their own.
create or replace function public.wv_b_view(p_game text, p_state jsonb, p_seat int, p_finished boolean)
returns jsonb language sql immutable set search_path to 'public' as $$
  select case when p_game = 'sort' then jsonb_build_object('b', p_state->'b', 'v', p_state->'v', 'par', case when p_finished then p_state->'par' end,
    'p', (select jsonb_agg(case when p_finished or p_seat is null or i = p_seat or (p_state#>>array['p', p_seat::text, 'done'])::boolean then p_state->'p'->i
       else jsonb_build_object('k', p_state->'p'->i->'k', 'done', p_state->'p'->i->'done') end order by i) from generate_series(0, 1) i))
    when p_game = 'hue' then (p_state - 'par' - 'p') || jsonb_build_object('par', case when p_finished then p_state->'par' end,
      'p', (select jsonb_agg(case when p_finished or p_seat is null or i = p_seat or (p_state#>>array['p', p_seat::text, 'done'])::boolean then p_state->'p'->i
       else jsonb_build_object('n', p_state->'p'->i->'n', 'done', p_state->'p'->i->'done') end order by i) from generate_series(0, 1) i))
    when p_game = 'sol' then jsonb_build_object('v', p_state->'v', 'p', (select jsonb_agg(case when p_finished or i = p_seat
        or (p_seat is not null and ((p_state#>>array['p', p_seat::text, 'done'])::boolean or (p_state#>>array['p', p_seat::text, 'stop'])::boolean)) then p_state->'p'->i
       else jsonb_build_object('k', p_state->'p'->i->'k', 'done', p_state->'p'->i->'done', 'stop', p_state->'p'->i->'stop') end order by i) from generate_series(0, 1) i))
    when p_game = 'crib' then (p_state - 'hands' - 'left' - 'crib' - 'cut' - 'series' - 'stat') || jsonb_build_object('mine', case when p_seat is not null then p_state->'hands'->p_seat end,
      'crib', case when p_state->>'phase' = 'count' then p_state->'crib' end)
    when p_game = 'last' then (p_state - 'hands' - 'deck' - 'pile' - 'drawn') || jsonb_build_object('top', p_state->'pile'->-1, 'deck', jsonb_array_length(p_state->'deck'),
      'pile', jsonb_array_length(p_state->'pile'), 'n', jsonb_build_array(jsonb_array_length(p_state->'hands'->0), jsonb_array_length(p_state->'hands'->1)),
      'hand', case when p_seat is not null then p_state->'hands'->p_seat end, 'hands', case when p_finished then p_state->'hands' end)
    when p_game in ('checkers', 'chess') then p_state - 'seen' when p_game <> 'tiles' then p_state else (p_state - 'racks' - 'bag') || jsonb_build_object(
    'bag', length(p_state->>'bag'), 'held', jsonb_build_array(length(p_state->'racks'->>0), length(p_state->'racks'->>1)),
    'rack', case when p_seat is not null then p_state->'racks'->>p_seat end,
    'racks', case when p_finished then p_state->'racks' end) end
$$;

-- ---------- rules: Checkers (American) ----------
-- Board: 64 characters row by row from seat 0's side, '.' empty, a/b pieces of seat 0/1, A/B kings. A move is the squares visited: [from, to, ...].
-- wv_checkers_can: 2 if the seat (or just its piece on p_only) can jump, 1 if it can only step, 0 if stuck.
create or replace function public.wv_checkers_can(b text, p_seat int, p_only int default null)
returns int language plpgsql immutable set search_path to 'public' as $$
declare own text := case p_seat when 0 then 'a' else 'b' end; p text; q text; c int; dr int; dc int; r int; k int; best int := 0;
begin
  for c in 0..63 loop
    p := substr(b, c + 1, 1);
    continue when lower(p) <> own or (p_only is not null and c <> p_only);
    foreach dr in array array[-1, 1] loop
      continue when (p = 'a' and dr = -1) or (p = 'b' and dr = 1);
      foreach dc in array array[-1, 1] loop
        r := c / 8 + dr; k := c % 8 + dc;
        continue when r not between 0 and 7 or k not between 0 and 7;
        q := substr(b, r * 8 + k + 1, 1);
        if q = '.' then best := 1;
        elsif lower(q) <> own and r + dr between 0 and 7 and k + dc between 0 and 7 and substr(b, (r + dr) * 8 + k + dc + 1, 1) = '.' then return 2;
        end if;
      end loop;
    end loop;
  end loop;
  return best;
end $$;

create or replace function public.wv_checkers_apply(p_state jsonb, p_seat int, p_move jsonb)
returns jsonb language plpgsql immutable set search_path to 'public' as $$
declare b text := p_state->>'board'; own text := case p_seat when 0 then 'a' else 'b' end; foe text := case p_seat when 0 then 'b' else 'a' end;
  path int[]; n int; i int; f int; t int; dr int; dc int; mid int; p text; man boolean; can int; taken int := 0; crowned boolean := false;
  idle int := (p_state->>'idle')::int; seen jsonb := p_state->'seen'; cnt int; kings int[]; best int[]; won int[] := array[0, 0]; why text;
begin
  if jsonb_typeof(p_move) is distinct from 'array' or p_move::text !~ '^\[\d{1,2}(, ?\d{1,2}){1,12}\]$' then raise exception 'bad move'; end if;
  select array_agg(v::int order by o) into path from jsonb_array_elements_text(p_move) with ordinality x(v, o);
  select array_agg(v::int order by o) into kings from jsonb_array_elements_text(p_state->'kings') with ordinality x(v, o);
  select array_agg(v::int order by o) into best from jsonb_array_elements_text(p_state->'best') with ordinality x(v, o);
  n := cardinality(path);
  if 63 < any(path) then raise exception 'bad move'; end if;
  p := substr(b, path[1] + 1, 1); man := p = own;
  if lower(p) <> own then raise exception 'bad move'; end if;
  can := wv_checkers_can(b, p_seat);
  for i in 2..n loop
    f := path[i - 1]; t := path[i]; dr := t / 8 - f / 8; dc := t % 8 - f % 8;
    if crowned or substr(b, t + 1, 1) <> '.' or (p = 'a' and dr < 0) or (p = 'b' and dr > 0) then raise exception 'bad move'; end if;
    if abs(dr) = 1 and abs(dc) = 1 and n = 2 then
      if can = 2 then raise exception 'You have to jump'; end if;
    elsif abs(dr) = 2 and abs(dc) = 2 then
      mid := (f + t) / 2;
      if lower(substr(b, mid + 1, 1)) <> foe then raise exception 'bad move'; end if;
      b := overlay(b placing '.' from mid + 1 for 1); taken := taken + 1;
    else raise exception 'bad move';
    end if;
    if p = own and t / 8 = (1 - p_seat) * 7 then p := upper(p); crowned := true; kings[p_seat + 1] := kings[p_seat + 1] + 1; end if;
    b := overlay(overlay(b placing '.' from f + 1 for 1) placing p from t + 1 for 1);
  end loop;
  if taken > 0 and not crowned and wv_checkers_can(b, p_seat, t) = 2 then raise exception 'Keep jumping'; end if;
  best[p_seat + 1] := greatest(best[p_seat + 1], taken);
  if taken > 0 or man then idle := 0; seen := '{}'::jsonb; else idle := idle + 1; end if;
  cnt := coalesce((seen->>(b || p_seat))::int, 0) + 1; seen := seen || jsonb_build_object(b || p_seat, cnt);
  if wv_checkers_can(b, 1 - p_seat) = 0 then
    won[p_seat + 1] := 1; why := case when strpos(lower(b), foe) = 0 then 'cleared' else 'blocked' end;
  elsif cnt >= 3 then why := 'repeat';
  elsif idle >= 80 then why := 'idle';
  end if;
  return jsonb_build_object('turn', 1 - p_seat, 'over', why is not null, 'state', jsonb_build_object('board', b, 'won', to_jsonb(won),
    'kings', to_jsonb(kings), 'best', to_jsonb(best), 'idle', idle, 'seen', seen, 'why', why));
end $$;

-- ---------- rules: Chess ----------
-- Board: 64 characters row by row from White's side (a1 = 0, h8 = 63), '.' empty, capitals White, small letters Black. Whoever moves first is White.
-- A move is [from, to], plus "q", "r", "b" or "n" when a pawn reaches the far side. Mirrors chess/engine.js.
-- wv_chess_hit: is square k attacked by that side?
create or replace function public.wv_chess_hit(b text, k int, p_white boolean)
returns boolean language plpgsql immutable set search_path to 'public' as $$
declare r int := k / 8; f int := k % 8; y int; x int; i int; n int; p text; own text := case when p_white then 'KQRBNP' else 'kqrbnp' end;
  dy int[] := array[1,-1,0,0,1,1,-1,-1, 1,2,2,1,-1,-2,-2,-1]; dx int[] := array[0,0,1,-1,1,-1,1,-1, 2,1,-1,-2,-2,-1,1,2];
begin
  y := r + case when p_white then -1 else 1 end;
  if y between 0 and 7 then
    if f > 0 and substr(b, y * 8 + f, 1) = substr(own, 6, 1) then return true; end if;
    if f < 7 and substr(b, y * 8 + f + 2, 1) = substr(own, 6, 1) then return true; end if;
  end if;
  for i in 1..16 loop
    for n in 1..(case when i > 8 then 1 else 7 end) loop
      y := r + dy[i] * n; x := f + dx[i] * n;
      exit when y not between 0 and 7 or x not between 0 and 7;
      p := substr(b, y * 8 + x + 1, 1);
      continue when p = '.';
      exit when strpos(own, p) = 0;
      p := lower(p);
      if i > 8 then if p = 'n' then return true; end if;
      elsif p = 'q' or (n = 1 and p = 'k') or p = (case when i < 5 then 'r' else 'b' end) then return true;
      end if;
      exit;
    end loop;
  end loop;
  return false;
end $$;

-- The board after a move, including a pawn taken in passing and the rook's half of castling.
create or replace function public.wv_chess_shift(b text, a int, z int, p_ep int)
returns text language plpgsql immutable set search_path to 'public' as $$
declare p text := substr(b, a + 1, 1); n text; c int;
begin
  n := overlay(overlay(b placing '.' from a + 1 for 1) placing p from z + 1 for 1);
  if lower(p) = 'p' and z = p_ep then n := overlay(n placing '.' from (a / 8) * 8 + z % 8 + 1 for 1); end if;
  if lower(p) = 'k' and abs(z - a) = 2 then
    c := case when z > a then z + 1 else z - 2 end;
    n := overlay(overlay(n placing '.' from c + 1 for 1) placing substr(b, c + 1, 1) from (a + z) / 2 + 1 for 1);
  end if;
  return n;
end $$;

-- Legal moves for a side, or just for its piece on p_only. p_one stops at the first one found.
create or replace function public.wv_chess_moves(b text, p_cas text, p_ep int, p_white boolean, p_only int default null, p_one boolean default false)
returns table(src int, dst int) language plpgsql immutable set search_path to 'public' as $$
declare c int; r int; f int; d int; i int; n int; k int; y int; x int; z int; p text; q text; nb text; tg int[];
  own text := case when p_white then 'KQRBNP' else 'kqrbnp' end; foe text := case when p_white then 'kqrbnp' else 'KQRBNP' end;
  dy int[] := array[1,-1,0,0,1,1,-1,-1, 1,2,2,1,-1,-2,-2,-1]; dx int[] := array[0,0,1,-1,1,-1,1,-1, 2,1,-1,-2,-2,-1,1,2];
begin
  for c in 0..63 loop
    p := substr(b, c + 1, 1);
    continue when p = '.' or strpos(own, p) = 0 or (p_only is not null and c <> p_only);
    r := c / 8; f := c % 8; p := lower(p); tg := '{}';
    if p = 'p' then
      d := case when p_white then 1 else -1 end;
      if r + d between 0 and 7 then
        k := c + d * 8;
        if substr(b, k + 1, 1) = '.' then
          tg := tg || k;
          if r = (case when p_white then 1 else 6 end) and substr(b, k + d * 8 + 1, 1) = '.' then tg := tg || (k + d * 8); end if;
        end if;
        foreach x in array array[-1, 1] loop
          continue when f + x not between 0 and 7;
          q := substr(b, k + x + 1, 1);
          if (q <> '.' and strpos(foe, q) > 0) or k + x = p_ep then tg := tg || (k + x); end if;
        end loop;
      end if;
    else
      for i in 1..16 loop
        continue when (p = 'n') <> (i > 8) or (p = 'r' and i > 4) or (p = 'b' and i < 5);
        for n in 1..(case when p in ('k', 'n') then 1 else 7 end) loop
          y := r + dy[i] * n; x := f + dx[i] * n;
          exit when y not between 0 and 7 or x not between 0 and 7;
          q := substr(b, y * 8 + x + 1, 1);
          exit when q <> '.' and strpos(own, q) > 0;
          tg := tg || (y * 8 + x);
          exit when q <> '.';
        end loop;
      end loop;
      -- castling: not out of, through or into check
      if p = 'k' and strpos(p_cas, case when p_white then 'K' else 'k' end) > 0 and substr(b, c + 2, 2) = '..'
        and not wv_chess_hit(b, c, not p_white) and not wv_chess_hit(b, c + 1, not p_white) then tg := tg || (c + 2); end if;
      if p = 'k' and strpos(p_cas, case when p_white then 'Q' else 'q' end) > 0 and substr(b, c - 2, 3) = '...'
        and not wv_chess_hit(b, c, not p_white) and not wv_chess_hit(b, c - 1, not p_white) then tg := tg || (c - 2); end if;
    end if;
    foreach z in array tg loop
      nb := wv_chess_shift(b, c, z, p_ep);
      if not wv_chess_hit(nb, strpos(nb, substr(own, 1, 1)) - 1, not p_white) then
        src := c; dst := z; return next;
        if p_one then return; end if;
      end if;
    end loop;
  end loop;
end $$;

create or replace function public.wv_chess_apply(p_state jsonb, p_seat int, p_move jsonb)
returns jsonb language plpgsql immutable set search_path to 'public' as $$
declare b text := p_state->>'board'; cas text := p_state->>'cas'; ep int := (p_state->>'ep')::int; half int := (p_state->>'half')::int; seen jsonb := p_state->'seen';
  first int := coalesce((p_state->>'white')::int, p_seat); wh boolean := first = p_seat; a int; z int; pro text; p text; nb text; nep int; pawn boolean; taken boolean;
  chk boolean; cnt int; k text; rest text; won int[] := array[0, 0]; promo jsonb := p_state->'promo'; why text;
begin
  if jsonb_typeof(p_move) is distinct from 'array' or p_move::text !~ '^\[\d{1,2}, ?\d{1,2}(, ?"[qrbn]")?\]$' then raise exception 'bad move'; end if;
  a := (p_move->>0)::int; z := (p_move->>1)::int; pro := p_move->>2;
  if a > 63 or z > 63 or not exists (select 1 from wv_chess_moves(b, cas, ep, wh, a) m where m.dst = z) then raise exception 'bad move'; end if;
  p := substr(b, a + 1, 1); pawn := lower(p) = 'p';
  if (pawn and (z > 55 or z < 8)) <> (pro is not null) then raise exception 'bad move'; end if;
  taken := substr(b, z + 1, 1) <> '.' or (pawn and z is not distinct from ep);
  nb := wv_chess_shift(b, a, z, ep);
  if pro is not null then
    nb := overlay(nb placing case when wh then upper(pro) else pro end from z + 1 for 1);
    promo := jsonb_set(promo, array[p_seat::text], to_jsonb((promo->>p_seat)::int + 1));
  end if;
  -- moving a king or rook, or losing a rook, ends castling on that side
  if 4 in (a, z) then cas := translate(cas, 'KQ', ''); end if;
  if 60 in (a, z) then cas := translate(cas, 'kq', ''); end if;
  if 0 in (a, z) then cas := replace(cas, 'Q', ''); end if;
  if 7 in (a, z) then cas := replace(cas, 'K', ''); end if;
  if 56 in (a, z) then cas := replace(cas, 'q', ''); end if;
  if 63 in (a, z) then cas := replace(cas, 'k', ''); end if;
  if pawn and abs(z - a) = 16 then   -- remembered only if a rival pawn can really take it
    nep := (a + z) / 2;
    if not exists (select 1 from wv_chess_moves(nb, cas, nep, not wh) m where m.dst = nep and lower(substr(nb, m.src + 1, 1)) = 'p') then nep := null; end if;
  end if;
  if pawn or taken then half := 0; seen := '{}'::jsonb; else half := half + 1; end if;
  k := nb || cas || coalesce(nep::text, '-') || p_seat;
  cnt := coalesce((seen->>k)::int, 0) + 1; seen := seen || jsonb_build_object(k, cnt);
  chk := wv_chess_hit(nb, strpos(nb, case when wh then 'k' else 'K' end) - 1, wh);
  rest := regexp_replace(lower(nb), '[.k]', '', 'g');
  if not exists (select 1 from wv_chess_moves(nb, cas, nep, not wh, null, true)) then
    if chk then why := 'mate'; won[p_seat + 1] := 1; else why := 'stale'; end if;
  elsif rest in ('', 'n') or (rest ~ '^b+$' and (select count(distinct (g / 8 + g) % 2) from generate_series(0, 63) g where lower(substr(nb, g + 1, 1)) = 'b') = 1) then why := 'material';
  elsif cnt >= 3 then why := 'repeat';
  elsif half >= 100 then why := 'fifty';
  end if;
  return jsonb_build_object('turn', 1 - p_seat, 'over', why is not null, 'state', jsonb_build_object('board', nb, 'cas', cas, 'ep', nep, 'half', half,
    'ply', (p_state->>'ply')::int + 1, 'white', first, 'check', chk, 'won', to_jsonb(won), 'promo', promo, 'seen', seen, 'why', why));
end $$;

-- ---------- rules: Cribbage (two players, six cards, first to 121) ----------
-- A card is 0-51: rank = card / 4 (0 ace ... 10 jack, 11 queen, 12 king), suit = card % 4.
-- Both players discard at once and "go" is called automatically, so this game uses wv_crib_play, not wv_b_move.
-- state.log lists what has happened in the hand so far; every entry carries the scores after it. state.last keeps the hand before.
-- state.self: the players count their own hands and crib this hand (see the 'count' phase in wv_crib_apply). state.want is the choice for the next deal.
create or replace function public.wv_ints(p jsonb)
returns int[] language sql immutable set search_path to 'public' as $$
  select coalesce(array_agg(x::int order by o), '{}') from jsonb_array_elements_text(p) with ordinality t(x, o)
$$;
create or replace function public.wv_crib_deal()
returns jsonb language sql volatile set search_path to 'public' as $$
  select jsonb_build_object('hands', jsonb_build_array(to_jsonb(d[1:6]), to_jsonb(d[7:12])), 'cut', d[13])
  from (select array_agg(i order by gen_random_uuid()) d from generate_series(0, 51) i) q
$$;
create or replace function public.wv_crib_init()
returns jsonb language sql volatile set search_path to 'public' as $$
  select wv_crib_deal() || jsonb_build_object('v', 0, 'self', false, 'want', false, 'hand', 1, 'dealer', 0, 'turn', 1, 'phase', 'discard', 'disc', '[false,false]'::jsonb, 'count', 0, 'go', null,
    'scores', '[0,0]'::jsonb, 'sc0', '[0,0]'::jsonb, 'left', '[[],[]]'::jsonb, 'crib', '[]'::jsonb, 'series', '[]'::jsonb, 'log', '[]'::jsonb, 'last', null,
    'stat', '[{"peg":0,"hand":0,"hn":0,"crib":0,"cn":0,"best":0},{"peg":0,"hand":0,"hn":0,"crib":0,"cn":0,"best":0}]'::jsonb)
$$;
-- Points for the card just played, given every card played since the count was last reset.
create or replace function public.wv_crib_peg(p_series int[])
returns jsonb language plpgsql immutable set search_path to 'public' as $$
declare n int := cardinality(p_series); cnt int; pts int := 0; why text[] := '{}'; k int := 1; len int; d int; lo int; hi int;
begin
  select sum(least(x / 4 + 1, 10)) into cnt from unnest(p_series) x;
  if cnt = 15 then pts := 2; why := why || 'fifteen'::text; end if;
  if cnt = 31 then pts := 2; why := why || 'thirty-one'::text; end if;
  while k < n and p_series[n - k] / 4 = p_series[n] / 4 loop k := k + 1; end loop;
  if k > 1 then pts := pts + k * (k - 1); why := why || (array['pair', 'three of a kind', 'four of a kind'])[k - 1]; end if;
  for len in reverse n..3 loop
    select count(distinct x / 4), min(x / 4), max(x / 4) into d, lo, hi from unnest(p_series[n - len + 1:n]) x;
    if d = len and hi - lo = len - 1 then pts := pts + len; why := why || ('run of ' || len); exit; end if;
  end loop;
  return jsonb_build_object('n', pts, 'why', to_jsonb(why));
end $$;
-- Counts four cards with the turned-up card. A crib only scores a flush when all five match.
create or replace function public.wv_crib_show(p_hand int[], p_cut int, p_crib boolean)
returns jsonb language plpgsql immutable set search_path to 'public' as $$
declare a int[] := p_hand || p_cut; parts jsonb := '[]'::jsonb; sub int[]; m int; i int; j int; len int; found boolean; x int;
begin
  for m in 1..31 loop
    select array_agg(a[g] order by g) into sub from generate_series(1, 5) g where (m >> (g - 1)) & 1 = 1;
    if (select sum(least(q / 4 + 1, 10)) from unnest(sub) q) = 15 then parts := parts || jsonb_build_object('w', 'fifteen', 'n', 2, 'c', to_jsonb(sub)); end if;
  end loop;
  for i in 1..4 loop for j in i + 1..5 loop
    if a[i] / 4 = a[j] / 4 then parts := parts || jsonb_build_object('w', 'pair', 'n', 2, 'c', jsonb_build_array(a[i], a[j])); end if;
  end loop; end loop;
  for len in reverse 5..3 loop
    found := false;
    for m in 1..31 loop
      select array_agg(a[g] order by a[g]) into sub from generate_series(1, 5) g where (m >> (g - 1)) & 1 = 1;
      if cardinality(sub) = len and (select count(distinct q / 4) = len and max(q / 4) - min(q / 4) = len - 1 from unnest(sub) q) then
        found := true; parts := parts || jsonb_build_object('w', 'run', 'n', len, 'c', to_jsonb(sub));
      end if;
    end loop;
    exit when found;
  end loop;
  if (select count(distinct q % 4) from unnest(p_hand) q) = 1 then
    if p_cut % 4 = p_hand[1] % 4 then parts := parts || jsonb_build_object('w', 'flush', 'n', 5, 'c', to_jsonb(a));
    elsif not p_crib then parts := parts || jsonb_build_object('w', 'flush', 'n', 4, 'c', to_jsonb(p_hand)); end if;
  end if;
  foreach x in array p_hand loop
    if x / 4 = 10 and x % 4 = p_cut % 4 then parts := parts || jsonb_build_object('w', 'nobs', 'n', 1, 'c', jsonb_build_array(x)); end if;
  end loop;
  return jsonb_build_object('n', coalesce((select sum((e->>'n')::int) from jsonb_array_elements(parts) e), 0), 'parts', parts);
end $$;
-- One action by a seat: {"d": [card, card]} sends two cards to the crib, {"c": card} plays a card. Returns the new state.
-- With self counting there are three more, each a set of numbers from 0 to 29: {"n"} the non-dealer's own hand; then {"m", "n", "k"} from the dealer:
-- what the rival's hand is really worth, their own hand, their crib; then {"m", "k"} from the non-dealer: what the dealer's hand and crib are really worth.
-- p_hand and p_n (the hand number and how long its log is) must match, so nobody acts on a table they have not seen.
create or replace function public.wv_crib_apply(p_state jsonb, p_seat int, p_hand int, p_n int, p_move jsonb)
returns jsonb language plpgsql volatile set search_path to 'public' as $$
declare st jsonb := p_state; dealer int := (p_state->>'dealer')::int; oth int := 1 - p_seat; sc int[] := wv_ints(p_state->'scores'); log jsonb := p_state->'log';
  stat jsonb := p_state->'stat'; cut int := (p_state->>'cut')::int; go int := (p_state->>'go')::int; d int[]; mine int[]; theirs int[]; series int[]; cards int[];
  cnt int; c int; v int; n int := 0; s int; step int; turn int; pg jsonb; res jsonb; done boolean := false; over boolean := false;
  self boolean := coalesce((p_state->>'self')::boolean, false); tally jsonb := p_state->'tally'; ops jsonb; op jsonb; ev jsonb; key text; j int; said int; worth int; back int;
begin
  if (st->>'hand')::int is distinct from p_hand then raise exception 'out of sync'; end if;
  if st->>'phase' = 'discard' then
    if (st->'disc'->>p_seat)::boolean then raise exception 'out of sync'; end if;
    if coalesce((p_move->'d')::text, '') !~ '^\[\d{1,2}, \d{1,2}\]$' then raise exception 'bad move'; end if;
    d := wv_ints(p_move->'d'); mine := wv_ints(st->'hands'->p_seat);
    if d[1] = d[2] or not d[1] = any(mine) or not d[2] = any(mine) then raise exception 'bad move'; end if;
    mine := array_remove(array_remove(mine, d[1]), d[2]);
    st := jsonb_set(jsonb_set(jsonb_set(st, array['hands', p_seat::text], to_jsonb(mine)), '{crib}', (st->'crib') || to_jsonb(d)), array['disc', p_seat::text], 'true');
    if (st->'disc'->>oth)::boolean then   -- both are in: turn up the starter. A jack is two for the dealer.
      n := case when cut / 4 = 10 then 2 else 0 end;
      sc[dealer + 1] := least(121, sc[dealer + 1] + n); over := sc[dealer + 1] >= 121;
      stat := jsonb_set(stat, array[dealer::text, 'peg'], to_jsonb((stat->dealer->>'peg')::int + n));
      log := log || jsonb_build_object('t', 'cut', 's', dealer, 'c', cut, 'n', n, 'sc', to_jsonb(sc));
      st := st || jsonb_build_object('phase', 'peg', 'left', st->'hands', 'turn', 1 - dealer, 'count', 0, 'series', '[]'::jsonb, 'go', null);
    end if;
  elsif st->>'phase' = 'peg' then
    if jsonb_array_length(log) is distinct from p_n then raise exception 'out of sync'; end if;
    if (st->>'turn')::int <> p_seat then raise exception 'not your turn'; end if;
    if coalesce((p_move->'c')::text, '') !~ '^\d{1,2}$' then raise exception 'bad move'; end if;
    c := (p_move->>'c')::int; mine := wv_ints(st->'left'->p_seat); theirs := wv_ints(st->'left'->oth); series := wv_ints(st->'series'); cnt := (st->>'count')::int;
    if not c = any(mine) then raise exception 'bad move'; end if;
    v := least(c / 4 + 1, 10);
    if cnt + v > 31 then raise exception 'That card would take the count past 31'; end if;
    mine := array_remove(mine, c); series := series || c; cnt := cnt + v; turn := p_seat;
    pg := wv_crib_peg(series); n := (pg->>'n')::int; sc[p_seat + 1] := least(121, sc[p_seat + 1] + n);
    log := log || jsonb_build_object('t', 'play', 's', p_seat, 'c', c, 'count', cnt, 'n', n, 'why', pg->'why', 'sc', to_jsonb(sc));
    if sc[p_seat + 1] >= 121 then over := true;
    elsif cnt < 31 and exists (select 1 from unnest(theirs) x where least(x / 4 + 1, 10) <= 31 - cnt) then turn := oth;
    else
      if cnt < 31 and cardinality(theirs) > 0 and go is null then go := oth; log := log || jsonb_build_object('t', 'go', 's', oth, 'sc', to_jsonb(sc)); end if;
      if cnt = 31 or not exists (select 1 from unnest(mine) x where least(x / 4 + 1, 10) <= 31 - cnt) then   -- nobody can add to this count
        v := case when cnt = 31 then 0 else 1 end; n := n + v; sc[p_seat + 1] := least(121, sc[p_seat + 1] + v);
        done := cardinality(mine) + cardinality(theirs) = 0;
        log := log || jsonb_build_object('t', 'end', 's', p_seat, 'n', v, 'why', case when v = 0 then null when done then 'last card' else 'go' end, 'sc', to_jsonb(sc));
        cnt := 0; series := '{}'; go := null; over := sc[p_seat + 1] >= 121;
        turn := case when cardinality(theirs) > 0 then oth else p_seat end;
      end if;
    end if;
    stat := jsonb_set(stat, array[p_seat::text, 'peg'], to_jsonb((stat->p_seat->>'peg')::int + n));
    st := st || jsonb_build_object('left', jsonb_set(st->'left', array[p_seat::text], to_jsonb(mine)), 'series', to_jsonb(series), 'count', cnt, 'go', go, 'turn', turn);
    if done and not over and self then   -- the players count for themselves: the 'count' phase below
      st := st || jsonb_build_object('phase', 'count', 'tally', jsonb_build_object('step', 0), 'turn', 1 - dealer); done := false;
    elsif done and not over then   -- the count: the non-dealer's hand first, then the dealer's, then the crib. It stops the moment someone is home.
      for step in 0..2 loop
        s := case when step = 0 then 1 - dealer else dealer end;
        cards := wv_ints(case when step = 2 then st->'crib' else st->'hands'->s end);
        res := wv_crib_show(cards, cut, step = 2); n := (res->>'n')::int; sc[s + 1] := least(121, sc[s + 1] + n);
        log := log || jsonb_build_object('t', 'show', 's', s, 'k', case when step = 2 then 'crib' else 'hand' end, 'c', to_jsonb(cards), 'parts', res->'parts', 'n', n, 'sc', to_jsonb(sc));
        stat := jsonb_set(stat, array[s::text], (stat->s) || case when step = 2 then jsonb_build_object('crib', (stat->s->>'crib')::int + n, 'cn', (stat->s->>'cn')::int + 1)
          else jsonb_build_object('hand', (stat->s->>'hand')::int + n, 'hn', (stat->s->>'hn')::int + 1, 'best', greatest((stat->s->>'best')::int, n)) end);
        if sc[s + 1] >= 121 then over := true; exit; end if;
      end loop;
    end if;
  elsif st->>'phase' = 'count' then
    -- Self counting, still in the usual order: non-dealer's hand, dealer's hand, crib. Whoever counts scores what they say, up to what the cards are worth.
    -- The rival then says what it is really worth and takes the difference (muggins). Any number that is too high gives the extra to the other player.
    if jsonb_array_length(log) is distinct from p_n then raise exception 'out of sync'; end if;
    if (st->>'turn')::int <> p_seat then raise exception 'not your turn'; end if;
    step := (tally->>'step')::int;
    foreach key in array (case step when 0 then array['n'] when 1 then array['m', 'n', 'k'] else array['m', 'k'] end) loop
      if coalesce((p_move->key)::text, '') !~ '^\d{1,2}$' or (p_move->>key)::int > 29 then raise exception 'bad move'; end if;
    end loop;
    ops := case step
      when 0 then jsonb_build_array(jsonb_build_object('o', 'claim', 'k', 'hand', 's', 1 - dealer, 'v', p_move->'n'))
      when 1 then jsonb_build_array(jsonb_build_object('o', 'judge', 'k', 'hand', 's', 1 - dealer, 'v', p_move->'m'), jsonb_build_object('o', 'claim', 'k', 'hand', 's', dealer, 'v', p_move->'n'))
      else jsonb_build_array(jsonb_build_object('o', 'judge', 'k', 'hand', 's', dealer, 'v', p_move->'m'),
        jsonb_build_object('o', 'claim', 'k', 'crib', 's', dealer, 'v', tally->'k'), jsonb_build_object('o', 'judge', 'k', 'crib', 's', dealer, 'v', p_move->'k')) end;
    for op in select * from jsonb_array_elements(ops) loop   -- s owns the cards, j is the other player
      s := (op->>'s')::int; j := 1 - s; v := (op->>'v')::int;
      cards := wv_ints(case when op->>'k' = 'crib' then st->'crib' else st->'hands'->s end);
      res := wv_crib_show(cards, cut, op->>'k' = 'crib'); worth := (res->>'n')::int;
      if op->>'o' = 'claim' then
        n := least(v, worth); back := greatest(v - worth, 0);
        sc[s + 1] := least(121, sc[s + 1] + n);
        if sc[s + 1] < 121 then sc[j + 1] := least(121, sc[j + 1] + back); else back := 0; end if;
        ev := jsonb_build_object('t', 'claim', 's', s, 'k', op->'k', 'c', to_jsonb(cards), 'said', v, 'n', n, 'over', back, 'sc', to_jsonb(sc));
        if v > worth then ev := ev || jsonb_build_object('worth', worth, 'parts', res->'parts'); end if;   -- counted too high: nothing left to spot
        log := log || ev;
        stat := jsonb_set(stat, array[s::text], (stat->s) || case when op->>'k' = 'crib' then jsonb_build_object('crib', (stat->s->>'crib')::int + n, 'cn', (stat->s->>'cn')::int + 1)
          else jsonb_build_object('hand', (stat->s->>'hand')::int + n, 'hn', (stat->s->>'hn')::int + 1, 'best', greatest((stat->s->>'best')::int, n)) end);
        stat := jsonb_set(stat, array[j::text, 'mug'], to_jsonb(coalesce((stat->j->>'mug')::int, 0) + back));
      else
        select e into ev from jsonb_array_elements(log) e where e->>'t' = 'claim' and (e->>'s')::int = s and e->>'k' = op->>'k';
        said := (ev->>'said')::int;
        continue when said > worth;
        if v < said then raise exception 'bad move'; end if;
        n := case when v <= worth then v - said else 0 end; back := greatest(v - worth, 0);
        sc[j + 1] := least(121, sc[j + 1] + n);
        if sc[j + 1] < 121 then sc[s + 1] := least(121, sc[s + 1] + back); else back := 0; end if;
        log := log || jsonb_build_object('t', 'judge', 's', j, 'o', s, 'k', op->'k', 'call', v, 'n', n, 'back', back, 'worth', worth, 'parts', res->'parts', 'sc', to_jsonb(sc));
        stat := jsonb_set(jsonb_set(stat, array[j::text, 'mug'], to_jsonb(coalesce((stat->j->>'mug')::int, 0) + n)), array[s::text, 'mug'], to_jsonb(coalesce((stat->s->>'mug')::int, 0) + back));
      end if;
      over := sc[1] >= 121 or sc[2] >= 121;
      exit when over;
    end loop;
    done := step = 2 and not over;
    st := st || jsonb_build_object('turn', 1 - p_seat, 'tally', case step when 1 then jsonb_build_object('step', 2, 'k', p_move->'k') else jsonb_build_object('step', step + 1) end);
  else raise exception 'match over';
  end if;
  st := st || jsonb_build_object('scores', to_jsonb(sc), 'log', log, 'stat', stat, 'v', (st->>'v')::int + 1);
  if over then return st || jsonb_build_object('phase', 'over'); end if;
  if done then   -- next hand: the deal passes to the other player
    return st || wv_crib_deal() || jsonb_build_object('hand', p_hand + 1, 'dealer', 1 - dealer, 'turn', dealer, 'phase', 'discard', 'disc', '[false,false]'::jsonb,
      'sc0', to_jsonb(sc), 'left', '[[],[]]'::jsonb, 'crib', '[]'::jsonb, 'log', '[]'::jsonb, 'self', coalesce(st->'want', 'false'::jsonb), 'tally', null,
      'last', jsonb_build_object('hand', p_hand, 'dealer', dealer, 'sc0', st->'sc0', 'log', log));
  end if;
  return st;
end $$;

-- ---------- per-game dispatch: add a branch here for each new game ----------
-- ---------- rules: Color Sort ----------
-- Both players sort the same tubes at the same time; fewest moves wins. There are no turns, so this game uses wv_sort_play, not wv_b_move.
-- A board is text: tubes separated by "/", each from the bottom up, one letter per color. par is the proven shortest solution.
-- wv_sort_boards is filled from db/sort_boards.txt ("board par" on each line).
create table if not exists public.wv_sort_boards (id int generated always as identity primary key, board text not null unique, par int not null);
alter table public.wv_sort_boards enable row level security;

-- A stored board with its colors swapped around and its tubes shuffled, so repeats do not look alike.
create or replace function public.wv_sort_init()
returns jsonb language plpgsql volatile set search_path to 'public' as $$
declare r wv_sort_boards; b text; one jsonb;
begin
  select * into r from wv_sort_boards order by random() limit 1;
  if not found then raise exception 'no boards'; end if;
  select string_agg(translate(x, 'ABCDEFGHIJ', k.k), '/' order by x = '', random()) into b
  from unnest(string_to_array(r.board, '/')) x, (select wv_shuffle('ABCDEFGHIJ') as k offset 0) k;
  one := jsonb_build_object('b', b, 'm', '[]'::jsonb, 'k', 0, 'done', false, 'v', 0);
  return jsonb_build_object('b', b, 'par', r.par, 'v', 0, 'p', jsonb_build_array(one, one));
end $$;

-- Replays a list of [from, to] moves. Everything of the top color goes, or as much as fits. k counts finished tubes.
create or replace function public.wv_sort_run(p_board text, p_moves jsonb)
returns jsonb language plpgsql immutable set search_path to 'public' as $$
declare t text[] := string_to_array(p_board, '/'); mv jsonb; f int; g int; x text; y text; c text; n int; k int;
begin
  for mv in select value from jsonb_array_elements(p_moves) with ordinality o(value, i) order by i loop
    if mv::text !~ '^\[\d{1,2}, \d{1,2}\]$' then raise exception 'bad move'; end if;
    f := (mv->>0)::int + 1; g := (mv->>1)::int + 1; x := t[f]; y := t[g];
    if f = g or x is null or y is null or x = '' then raise exception 'bad move'; end if;
    c := right(x, 1); n := length(x) - length(rtrim(x, c));
    if y = '' then
      if n = length(x) then raise exception 'bad move'; end if;
    elsif right(y, 1) <> c or length(y) >= 4 then raise exception 'bad move';
    else n := least(n, 4 - length(y)); end if;
    t[f] := left(x, length(x) - n); t[g] := y || repeat(c, n);
  end loop;
  select count(*) into k from unnest(t) u where length(u) = 4 and rtrim(u, left(u, 1)) = '';
  return jsonb_build_object('b', array_to_string(t, '/'), 'm', p_moves, 'k', k,
    'done', (select bool_and(u = '' or (length(u) = 4 and rtrim(u, left(u, 1)) = '')) from unnest(t) u));
end $$;

-- ---------- rules: Last Card ----------
-- A shedding game: play a card that matches the top of the pile by color or by symbol, and be first to empty your hand.
-- A card is two characters: a color a/b/c/d and a symbol 0-9, s (skip), v (reverse), d (draw two); ww is a wild and w4 a wild draw four.
-- state: hands (one list per seat), deck (draw pile, first is next), pile (played cards, last is on top), col (the color to match),
-- drew (the player to move has drawn this turn and may only play that card, the last in the hand, or keep it), idle (passes in a row with nothing to draw),
-- drawn (cards each seat has picked up). With two players a skip and a reverse both give the same player another turn, and so do the draw cards.
-- Moves: {"p": card} or {"p": "ww", "c": color} to play, {"d": 1} to draw, {"k": 1} to keep the drawn card.
-- The moves list records {s, p, c, g} (g: cards the rival had to pick up), {s, d, k} (k: it did not fit, so the turn passed) and {s, k}.
create or replace function public.wv_texts(p jsonb)
returns text[] language sql immutable set search_path to 'public' as $$
  select coalesce(array_agg(v order by i), '{}') from jsonb_array_elements_text(p) with ordinality o(v, i)
$$;
create or replace function public.wv_last_init()
returns jsonb language plpgsql volatile set search_path to 'public' as $$
declare deck text[]; at int;
begin
  select array_agg(c order by random()) into deck from (
    select k || x as c from unnest(array['a','b','c','d']) k, unnest(array['0','1','2','3','4','5','6','7','8','9','1','2','3','4','5','6','7','8','9','s','s','v','v','d','d']) x
    union all select w from unnest(array['ww','w4']) w, generate_series(1, 4)) q;
  select min(i) into at from generate_series(15, 108) i where deck[i] ~ '^[abcd][0-9]$';   -- the first card turned over is always a number
  return jsonb_build_object('hands', jsonb_build_array(to_jsonb(deck[1:7]), to_jsonb(deck[8:14])), 'deck', to_jsonb(deck[15:at - 1] || deck[at + 1:108]),
    'pile', jsonb_build_array(deck[at]), 'col', left(deck[at], 1), 'drew', false, 'idle', 0, 'drawn', '[0,0]'::jsonb);
end $$;
create or replace function public.wv_last_apply(p_state jsonb, p_seat int, p_move jsonb)
returns jsonb language plpgsql volatile set search_path to 'public' as $$
declare mine text[] := wv_texts(p_state->'hands'->p_seat); theirs text[] := wv_texts(p_state->'hands'->(1 - p_seat));
  deck text[] := wv_texts(p_state->'deck'); pile text[] := wv_texts(p_state->'pile'); col text := p_state->>'col';
  drew boolean := (p_state->>'drew')::boolean; idle int := (p_state->>'idle')::int; drawn int[] := wv_ints(p_state->'drawn');
  top text := pile[cardinality(pile)]; card text; at int; nxt int := 1 - p_seat; rec jsonb; over boolean := false;
  give int := 0; self boolean := false; got int := 0; fits boolean; hands jsonb;
begin
  if jsonb_typeof(p_move) is distinct from 'object' then raise exception 'bad move'; end if;
  if p_move ? 'p' then
    card := p_move->>'p';
    if jsonb_typeof(p_move->'p') <> 'string' or card !~ '^([abcd][0-9svd]|ww|w4)$' then raise exception 'bad move'; end if;
    at := case when drew then case when mine[cardinality(mine)] = card then cardinality(mine) end else array_position(mine, card) end;
    if at is null then raise exception 'bad move'; end if;
    if not (left(card, 1) = 'w' or left(card, 1) = col or (left(top, 1) <> 'w' and right(card, 1) = right(top, 1))) then raise exception 'That card does not fit'; end if;
    if left(card, 1) = 'w' then
      if jsonb_typeof(p_move->'c') is distinct from 'string' or p_move->>'c' !~ '^[abcd]$' then raise exception 'bad move'; end if;
      col := p_move->>'c';
    else col := left(card, 1);
    end if;
    mine := mine[1:at - 1] || mine[at + 1:cardinality(mine)]; pile := pile || card; top := card; idle := 0; drew := false;
    if card = 'w4' then give := 4; nxt := p_seat;
    elsif left(card, 1) <> 'w' and right(card, 1) = 'd' then give := 2; nxt := p_seat;
    elsif left(card, 1) <> 'w' and right(card, 1) in ('s', 'v') then nxt := p_seat;
    end if;
  elsif p_move ? 'd' then
    if drew then raise exception 'bad move'; end if;
    if cardinality(deck) = 0 and cardinality(pile) < 2 then raise exception 'Nothing left to draw'; end if;
    give := 1; self := true;
  elsif p_move ? 'k' then
    if drew then drew := false;
    elsif cardinality(deck) = 0 and cardinality(pile) < 2 then idle := idle + 1;
    else raise exception 'bad move';
    end if;
    rec := jsonb_build_object('s', p_seat, 'k', 1);
  else raise exception 'bad move';
  end if;
  for i in 1..give loop
    if cardinality(deck) = 0 then   -- the pile, all but its top card, is shuffled into a new deck
      exit when cardinality(pile) < 2;
      select array_agg(c order by random()) into deck from unnest(pile[1:cardinality(pile) - 1]) c; pile := array[top];
    end if;
    if self then mine := mine || deck[1]; else theirs := theirs || deck[1]; end if;
    deck := deck[2:cardinality(deck)]; got := got + 1;
  end loop;
  if self then
    drawn[p_seat + 1] := drawn[p_seat + 1] + got; card := mine[cardinality(mine)];
    fits := left(card, 1) = 'w' or left(card, 1) = col or (left(top, 1) <> 'w' and right(card, 1) = right(top, 1));
    if fits then drew := true; nxt := p_seat; end if;
    rec := jsonb_build_object('s', p_seat, 'd', 1) || case when fits then '{}'::jsonb else '{"k":1}'::jsonb end;
  elsif card is not null then
    drawn[2 - p_seat] := drawn[2 - p_seat] + got;
    rec := jsonb_build_object('s', p_seat, 'p', card) || case when left(card, 1) = 'w' then jsonb_build_object('c', col) else '{}'::jsonb end
      || case when give > 0 then jsonb_build_object('g', got) else '{}'::jsonb end;
  end if;
  over := cardinality(mine) = 0 or idle >= 2;
  hands := case p_seat when 0 then jsonb_build_array(to_jsonb(mine), to_jsonb(theirs)) else jsonb_build_array(to_jsonb(theirs), to_jsonb(mine)) end;
  return jsonb_build_object('turn', nxt, 'over', over, 'move', rec, 'state', jsonb_build_object('hands', hands, 'deck', to_jsonb(deck), 'pile', to_jsonb(pile),
    'col', col, 'drew', drew, 'idle', idle, 'drawn', to_jsonb(drawn)));
end $$;

-- ---------- rules: Gradient ----------
-- A 6 by 8 board of tiles that blend between four corner colors, scrambled. Both players put the same board back in order at once; fewest swaps wins,
-- so like Color Sort it has no turns and its own save function, wv_hue_play. state.c is the corner colors (top left, top right, bottom left, bottom right),
-- state.pin marks the tiles that never move, and state.b[place] is the tile there at the start: a tile is the number of the place where it belongs,
-- counted along the rows from 0. par is the fewest swaps that can do it. The palettes were picked so that no two tiles of a board look alike.
create or replace function public.wv_hue_init()
returns jsonb language plpgsql volatile set search_path to 'public' as $$
declare pals text[] := array[
    '9c4507,50c63a,6f1d86,276697', '2f94cd,68c627,c912c4,f01b63', 'f88d73,7828a2,c4f40e,55c1e2', '1bccc3,e2ca25,3e58e9,ed407f', '8bbedd,451a92,2f912b,e67b4b', 'b91892,dda674,129ce0,74ee6a',
    '2e2284,1fa9f9,e08a5d,c1d633', 'de63a1,48d34b,4735f1,84eafa', 'f71d33,ae1b88,50881b,76cedd', 'f13516,5a9228,d15399,37adf4', 'ed5f7c,fb6be6,7cf831,3fcef1', 'dd5b6a,b6d364,093bbb,6be0f2',
    '86d4f1,743bd5,3fef9c,de6642', '159687,c28bd9,ecc614,ee5a49', 'ed38b2,621ec5,9a6307,50e2a4', 'e62876,b570e9,d9ec09,6fea7c', 'd7a86d,77d97b,dc13c2,51a4d4', 'e86ff8,941341,4bc2d6,a9c443',
    '0609ac,e06c3e,42c4aa,cef820', 'dd0c16,82c42a,1121af,e588f3', 'ccdb39,67e89a,bb3a2e,e195d2', 'faee55,ea77b7,17aeae,593dea', '827ef9,e2397f,237f8c,cdf450', '6e9cde,6b2ba0,52d041,b85925',
    '7caeea,f456d4,45df7c,b9500e', '53ced6,e0bf44,231dc4,ab2d86', '80a110,28af95,953e1f,bb52df', '21209c,ec62ac,0ad5f3,3ce73c', '5419f2,4b96ee,892525,13a428', '911378,842fe5,e0e689,24ece2',
    '7142c2,e282af,56f1cd,60c449', 'b27238,701587,76f5b3,48d3f2', 'd07648,7b2185,77dc86,83cdfa', 'ea4aab,4c1daf,9df866,2f975d', '98432b,d2e440,cc2aae,6a8dd9', '86b926,15f1f1,ed6b50,9f1ea8',
    'cf84e7,f3600e,76d9e6,cad756', '6cc811,6be1dc,82232f,9e3fd3', 'c525a5,bd561f,07e8ef,7df893', '42c28b,f1dc0c,ea39e7,9f3013', '2e0b9b,19daec,d17280,a9f71d', '3eb4e5,48ee78,2438c5,ef5345',
    'a71135,92bb08,bf27f0,0cc8c7', '3479be,b02ff5,bac851,c8521c', '6fe1ca,60ec70,4d25be,d92655', '25a649,932f24,6b9ed3,cf23c0', 'd7d64d,1b8956,a93e2e,d18ee4', '14abd4,efe04c,261fdc,e86034'];
  c text[] := string_to_array(pals[1 + floor(random() * array_length(pals, 1))::int], ','); pat int := floor(random() * 5)::int;
  pin text := ''; free int[] := '{}'; sh int[]; b int[] := array_fill(0, array[48]); x int; y int; fixed boolean; n int; cyc int := 0; seen boolean[] := array_fill(false, array[48]); j int; one jsonb;
begin
  if random() < .5 then c := array[c[2], c[1], c[4], c[3]]; end if;
  if random() < .5 then c := array[c[3], c[4], c[1], c[2]]; end if;
  for i in 0..47 loop
    x := i % 6; y := i / 6;
    fixed := case pat when 0 then x in (0, 5) and y in (0, 7) when 1 then x in (0, 5) or y in (0, 7) when 2 then y in (0, 7) when 3 then x in (0, 5)
      else (x in (0, 5) and y in (0, 7)) or (x in (2, 3) and y in (3, 4)) end;
    pin := pin || case when fixed then '1' else '0' end; b[i + 1] := i;
    if not fixed then free := free || i; end if;
  end loop;
  n := array_length(free, 1);
  loop   -- shuffle the loose tiles until none is left where it belongs
    select array_agg(f order by random()) into sh from unnest(free) f;
    exit when not exists (select 1 from generate_series(1, n) k where sh[k] = free[k]);
  end loop;
  for k in 1..n loop b[free[k] + 1] := sh[k]; end loop;
  for k in 1..n loop   -- every loop of tiles that sit in each other's places takes one swap less than it has tiles
    j := free[k];
    if not seen[j + 1] then cyc := cyc + 1; while not seen[j + 1] loop seen[j + 1] := true; j := b[j + 1]; end loop; end if;
  end loop;
  one := jsonb_build_object('m', '[]'::jsonb, 'n', 0, 'done', false, 'v', 0);
  return jsonb_build_object('v', 0, 'w', 6, 'h', 8, 'c', to_jsonb(c), 'pin', pin, 'b', to_jsonb(b), 'par', n - cyc, 'p', jsonb_build_array(one, one));
end $$;

-- Replays a list of [place, place] swaps on a board. Pinned tiles cannot be swapped.
create or replace function public.wv_hue_run(p_b int[], p_pin text, p_moves jsonb)
returns jsonb language plpgsql immutable set search_path to 'public' as $$
declare b int[] := p_b; mv jsonb; f int; g int; t int; n int := array_length(p_b, 1);
begin
  for mv in select value from jsonb_array_elements(p_moves) with ordinality o(value, i) order by i loop
    if mv::text !~ '^\[\d{1,2}, \d{1,2}\]$' then raise exception 'bad move'; end if;
    f := (mv->>0)::int + 1; g := (mv->>1)::int + 1;
    if f = g or f > n or g > n or substr(p_pin, f, 1) <> '0' or substr(p_pin, g, 1) <> '0' then raise exception 'bad move'; end if;
    t := b[f]; b[f] := b[g]; b[g] := t;
  end loop;
  return jsonb_build_object('m', p_moves, 'n', jsonb_array_length(p_moves), 'done', not exists (select 1 from generate_series(1, n) i where b[i] <> i - 1));
end $$;

-- ---------- rules: Solitaire ----------
-- Klondike, one card at a time from the stock. Both players get the same deal and play it at once, so like Color Sort it has no turns and its own save
-- function, wv_sol_play. state.deal lists the 52 cards (0-51: rank = c / 4 from ace, suit = c % 4 as spades, hearts, diamonds, clubs) by place in the deal:
-- 28 for the seven columns (column i holds i + 1, bottom first), then the stock in the order it is turned. It never leaves the server: each player's "see"
-- is the same list with -1 for every card their moves have not turned over.
-- A move is [from, to, n]: piles 0-6 columns, 7 waste, 8-11 foundations by suit, 12 stock. [12, 7, 1] turns a stock card, or the waste back over.
create or replace function public.wv_sol_run(p_deal int[], p_moves jsonb)
returns jsonb language plpgsql immutable set search_path to 'public' as $$
declare tab text[] := array_fill(''::text, array[7]); dn int[] := array[0,1,2,3,4,5,6]; stock text := ''; waste text := ''; fnd int[] := array[0,0,0,0];
  seen boolean[] := array_fill(false, array[52]); mv jsonb; f int; t int; n int; x text; c int; d int; id int := 0;   -- a card is one character, chr(48 + card)
begin
  for i in 0..6 loop
    for j in 0..i loop id := id + 1; tab[i + 1] := tab[i + 1] || chr(48 + p_deal[id]); end loop;
    seen[p_deal[id] + 1] := true;
  end loop;
  for i in 29..52 loop stock := stock || chr(48 + p_deal[i]); end loop;
  for mv in select value from jsonb_array_elements(p_moves) with ordinality o(value, i) order by i loop
    if mv::text !~ '^\[\d{1,2}, \d{1,2}, \d{1,2}\]$' then raise exception 'bad move'; end if;
    f := (mv->>0)::int; t := (mv->>1)::int; n := (mv->>2)::int;
    if f = 12 then
      if t <> 7 or n <> 1 then raise exception 'bad move'; end if;
      if stock <> '' then seen[ascii(stock) - 47] := true; waste := waste || left(stock, 1); stock := substr(stock, 2);
      elsif waste <> '' then stock := waste; waste := '';
      else raise exception 'bad move'; end if;
      continue;
    end if;
    if f = 7 then
      if n <> 1 or waste = '' then raise exception 'bad move'; end if;
      x := right(waste, 1);
    elsif f between 0 and 6 then
      if n < 1 or n > length(tab[f + 1]) - dn[f + 1] then raise exception 'bad move'; end if;
      x := right(tab[f + 1], n);
    elsif f between 8 and 11 then
      if n <> 1 or fnd[f - 7] = 0 then raise exception 'bad move'; end if;
      x := chr(48 + (fnd[f - 7] - 1) * 4 + f - 8);
    else raise exception 'bad move'; end if;
    c := ascii(x) - 48;
    if t between 0 and 6 then
      if t = f then raise exception 'bad move'; end if;
      if tab[t + 1] = '' then
        if c / 4 <> 12 then raise exception 'bad move'; end if;
      else
        d := ascii(right(tab[t + 1], 1)) - 48;
        if d / 4 <> c / 4 + 1 or (d % 4 in (1, 2)) = (c % 4 in (1, 2)) then raise exception 'bad move'; end if;
      end if;
    elsif t between 8 and 11 then
      if n <> 1 or f >= 8 or c % 4 <> t - 8 or c / 4 <> fnd[t - 7] then raise exception 'bad move'; end if;
    else raise exception 'bad move'; end if;
    if f = 7 then waste := left(waste, length(waste) - 1);
    elsif f <= 6 then
      tab[f + 1] := left(tab[f + 1], length(tab[f + 1]) - n);
      if tab[f + 1] <> '' and dn[f + 1] = length(tab[f + 1]) then dn[f + 1] := dn[f + 1] - 1; seen[ascii(right(tab[f + 1], 1)) - 47] := true; end if;   -- the card underneath turns over
    else fnd[f - 7] := fnd[f - 7] - 1; end if;
    if t <= 6 then tab[t + 1] := tab[t + 1] || x; else fnd[t - 7] := fnd[t - 7] + 1; end if;
  end loop;
  n := fnd[1] + fnd[2] + fnd[3] + fnd[4];
  return jsonb_build_object('m', p_moves, 'k', n, 'done', n = 52,
    'see', (select jsonb_agg(case when seen[p_deal[i] + 1] then p_deal[i] else -1 end order by i) from generate_series(1, 52) i));
end $$;

create or replace function public.wv_sol_init()
returns jsonb language sql volatile set search_path to 'public' as $$
  select jsonb_build_object('v', 0, 'deal', to_jsonb(q.d), 'p', jsonb_build_array(one, one))
  from (select array_agg(i order by gen_random_uuid()) d from generate_series(0, 51) i) q,
    lateral (select wv_sol_run(q.d, '[]'::jsonb) || jsonb_build_object('stop', false, 'v', 0) as one) o
$$;

create or replace function public.wv_b_init(p_game text)
returns jsonb language plpgsql volatile set search_path to 'public' as $$
begin
  if p_game = 'mancala' then
    return '{"board":[4,4,4,4,4,4,0,4,4,4,4,4,4,0],"cap":[0,0],"extra":[0,0]}'::jsonb;
  elsif p_game = 'four' then
    return jsonb_build_object('board', to_jsonb(array_fill(-1, array[42])), 'won', '[0,0]'::jsonb, 'line', '[]'::jsonb, 'dir', null);
  elsif p_game = 'checkers' then
    return jsonb_build_object('board', 'a.a.a.a..a.a.a.aa.a.a.a..................b.b.b.bb.b.b.b..b.b.b.b', 'won', '[0,0]'::jsonb, 'kings', '[0,0]'::jsonb,
      'best', '[0,0]'::jsonb, 'idle', 0, 'seen', '{}'::jsonb, 'why', null);
  elsif p_game = 'chess' then
    return jsonb_build_object('board', 'RNBQKBNRPPPPPPPP................................pppppppprnbqkbnr', 'cas', 'KQkq', 'ep', null, 'half', 0, 'ply', 0,
      'white', null, 'check', false, 'won', '[0,0]'::jsonb, 'promo', '[0,0]'::jsonb, 'seen', '{}'::jsonb, 'why', null);
  elsif p_game = 'tiles' then return wv_tiles_init();
  elsif p_game = 'sort' then return wv_sort_init();
  elsif p_game = 'sol' then return wv_sol_init();
  elsif p_game = 'hue' then return wv_hue_init();
  elsif p_game = 'last' then return wv_last_init();
  elsif p_game = 'crib' then return wv_crib_init();
  end if;
  raise exception 'unknown game';
end $$;
create or replace function public.wv_b_apply(p_game text, p_state jsonb, p_seat int, p_move jsonb)
returns jsonb language plpgsql volatile set search_path to 'public' as $$
begin
  if p_game = 'checkers' then return wv_checkers_apply(p_state, p_seat, p_move); end if;
  if p_game = 'chess' then return wv_chess_apply(p_state, p_seat, p_move); end if;
  if p_game = 'tiles' then return wv_tiles_apply(p_state, p_seat, p_move); end if;
  if p_game = 'last' then return wv_last_apply(p_state, p_seat, p_move); end if;
  if p_game in ('mancala', 'four') then
    if jsonb_typeof(p_move) is distinct from 'number' or p_move::text !~ '^\d{1,2}$' then raise exception 'bad move'; end if;
    if p_game = 'four' then return wv_four_apply(p_state, p_seat, p_move::text::int); end if;
    return wv_mancala_apply(p_state, p_seat, p_move::text::int);
  end if;
  raise exception 'unknown game';
end $$;
create or replace function public.wv_b_scores(p_game text, p_state jsonb)
returns int[] language sql immutable set search_path to 'public' as $$
  select case p_game
    when 'mancala' then array[(p_state#>>'{board,6}')::int, (p_state#>>'{board,13}')::int]
    when 'checkers' then array[(p_state#>>'{won,0}')::int, (p_state#>>'{won,1}')::int]
    when 'chess' then array[(p_state#>>'{won,0}')::int, (p_state#>>'{won,1}')::int]
    when 'four' then array[(p_state#>>'{won,0}')::int, (p_state#>>'{won,1}')::int]
    when 'tiles' then array[(p_state#>>'{scores,0}')::int, (p_state#>>'{scores,1}')::int]
    when 'sort' then array[jsonb_array_length(p_state#>'{p,0,m}'), jsonb_array_length(p_state#>'{p,1,m}')]
    when 'crib' then array[(p_state#>>'{scores,0}')::int, (p_state#>>'{scores,1}')::int]
    when 'sol' then array[(p_state#>>'{p,0,k}')::int, (p_state#>>'{p,1,k}')::int]
    when 'hue' then array[(p_state#>>'{p,0,n}')::int, (p_state#>>'{p,1,n}')::int]
    when 'last' then array[jsonb_array_length(p_state#>'{hands,1}'), jsonb_array_length(p_state#>'{hands,0}')]   -- what the other player was left holding
    else array[0,0] end
$$;
create or replace function public.wv_b_detail(p_game text, p_state jsonb, p_seat int)
returns jsonb language sql immutable set search_path to 'public' as $$
  select case p_game
    when 'mancala' then jsonb_build_object('cap', p_state->'cap'->p_seat, 'extra', p_state->'extra'->p_seat)
    when 'four' then jsonb_build_object('dir', p_state->'dir',
      'discs', (select count(*) from jsonb_array_elements_text(p_state->'board') x where x = p_seat::text))
    when 'checkers' then jsonb_build_object('why', p_state->'why', 'kings', p_state->'kings'->p_seat, 'jump', p_state->'best'->p_seat,
      'left', length(regexp_replace(lower(p_state->>'board'), case p_seat when 0 then '[^a]' else '[^b]' end, '', 'g')),
      'taken', 12 - length(regexp_replace(lower(p_state->>'board'), case p_seat when 0 then '[^b]' else '[^a]' end, '', 'g')))
    when 'chess' then jsonb_build_object('why', p_state->'why', 'white', (p_state->>'white')::int = p_seat, 'moves', ((p_state->>'ply')::int + 1) / 2, 'promo', p_state->'promo'->p_seat)
    when 'tiles' then jsonb_build_object('best', p_state->'best'->p_seat, 'sweeps', p_state->'sweeps'->p_seat)
    when 'sort' then jsonb_build_object('par', p_state->'par', 'solved', p_state->'p'->p_seat->'done')
    when 'hue' then jsonb_build_object('par', p_state->'par', 'solved', p_state->'p'->p_seat->'done')
    when 'last' then jsonb_build_object('left', jsonb_array_length(p_state->'hands'->p_seat), 'drawn', p_state->'drawn'->p_seat)
    when 'sol' then jsonb_build_object('moves', jsonb_array_length(p_state->'p'->p_seat->'m'), 'cleared', p_state->'p'->p_seat->'done')
    when 'crib' then (p_state->'stat'->p_seat) || jsonb_build_object('deals', p_state->'hand', 'skunk', (p_state->'scores'->>(1 - p_seat))::int < 91)
    else '{}'::jsonb end
$$;

-- ---------- records ----------
-- One row per (game, rival) for a player, across every game on the site.
create or replace function public.wv_record(p_pid uuid)
returns table(game text, opp uuid, w bigint, l bigint, t bigint, last_at timestamptz)
language sql stable security definer set search_path to 'public' as $$
  select 'words', b.player_id,
    count(*) filter (where a.solved and (not b.solved or a.guesses < b.guesses)),
    count(*) filter (where b.solved and (not a.solved or b.guesses < a.guesses)),
    count(*) filter (where (a.solved and b.solved and a.guesses = b.guesses) or (not a.solved and not b.solved)),
    max(a.finished_at)
  from wv_results a join wv_results b on b.room_code = a.room_code and b.round = a.round and b.player_id <> a.player_id
  where a.player_id = p_pid group by b.player_id
  union all
  select r.game, r.opp_id, count(*) filter (where r.outcome = 'w'), count(*) filter (where r.outcome = 'l'),
    count(*) filter (where r.outcome = 't'), max(r.finished_at)
  from wv_b_results r where r.player_id = p_pid group by r.game, r.opp_id
$$;
create or replace function public.wv_b_totals(p_pid uuid, p_game text)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('played', count(*), 'w', count(*) filter (where outcome = 'w'), 'l', count(*) filter (where outcome = 'l'),
    't', count(*) filter (where outcome = 't'),
    'form', coalesce((select jsonb_agg(o order by fa) from (select outcome o, finished_at fa from wv_b_results
       where player_id = p_pid and game = p_game order by finished_at desc limit 10) f), '[]'::jsonb))
  || case p_game
    when 'mancala' then jsonb_build_object(
      'avg', round(avg(score) filter (where detail->>'ended' = 'played'), 1),
      'best', max(score), 'margin', max(score - opp_score) filter (where outcome = 'w' and detail->>'ended' = 'played'),
      'cap', coalesce(sum((detail->>'cap')::int), 0), 'extra', coalesce(sum((detail->>'extra')::int), 0))
    when 'four' then jsonb_build_object(
      'fastest', min((detail->>'discs')::int) filter (where outcome = 'w' and detail->>'ended' = 'played'),
      'h', count(*) filter (where outcome = 'w' and detail->>'dir' = 'h'),
      'v', count(*) filter (where outcome = 'w' and detail->>'dir' = 'v'),
      'd', count(*) filter (where outcome = 'w' and detail->>'dir' = 'd'))
    when 'checkers' then jsonb_build_object(
      'left', max((detail->>'left')::int) filter (where outcome = 'w' and detail->>'ended' = 'played'),
      'jump', max((detail->>'jump')::int), 'taken', coalesce(sum((detail->>'taken')::int), 0), 'kings', coalesce(sum((detail->>'kings')::int), 0))
    when 'chess' then jsonb_build_object(
      'mates', count(*) filter (where outcome = 'w' and detail->>'why' = 'mate'), 'fastest', min((detail->>'moves')::int) filter (where outcome = 'w' and detail->>'why' = 'mate'),
      'white', count(*) filter (where (detail->>'white')::boolean), 'ww', count(*) filter (where (detail->>'white')::boolean and outcome = 'w'),
      'black', count(*) filter (where not (detail->>'white')::boolean), 'bw', count(*) filter (where not (detail->>'white')::boolean and outcome = 'w'),
      'promo', coalesce(sum((detail->>'promo')::int), 0))
    when 'sort' then jsonb_build_object(
      'avg', round(avg(score) filter (where (detail->>'solved')::boolean), 1), 'best', min(score) filter (where (detail->>'solved')::boolean),
      'over', round(avg(score - (detail->>'par')::int) filter (where (detail->>'solved')::boolean), 1),
      'perfect', count(*) filter (where (detail->>'solved')::boolean and score = (detail->>'par')::int))
    when 'hue' then jsonb_build_object(
      'avg', round(avg(score) filter (where (detail->>'solved')::boolean), 1), 'best', min(score) filter (where (detail->>'solved')::boolean),
      'over', round(avg(score - (detail->>'par')::int) filter (where (detail->>'solved')::boolean), 1),
      'perfect', count(*) filter (where (detail->>'solved')::boolean and score = (detail->>'par')::int))
    when 'last' then jsonb_build_object(
      'avg', round(avg(score) filter (where outcome = 'w' and detail->>'ended' = 'played'), 1), 'best', max(score) filter (where outcome = 'w' and detail->>'ended' = 'played'),
      'drawn', round(avg((detail->>'drawn')::int) filter (where detail->>'ended' = 'played'), 1),
      'clean', count(*) filter (where outcome = 'w' and detail->>'ended' = 'played' and (detail->>'drawn')::int = 0))
    when 'sol' then jsonb_build_object(
      'cleared', count(*) filter (where (detail->>'cleared')::boolean), 'avg', round(avg(score) filter (where detail->>'ended' = 'played'), 1),
      'best', min((detail->>'moves')::int) filter (where (detail->>'cleared')::boolean))
    when 'crib' then jsonb_build_object(
      'skunks', count(*) filter (where outcome = 'w' and detail->>'ended' = 'played' and (detail->>'skunk')::boolean),
      'margin', max(score - opp_score) filter (where outcome = 'w' and detail->>'ended' = 'played'), 'best', max((detail->>'best')::int),
      'hand', round(sum((detail->>'hand')::int)::numeric / nullif(sum((detail->>'hn')::int), 0), 1),
      'crib', round(sum((detail->>'crib')::int)::numeric / nullif(sum((detail->>'cn')::int), 0), 1),
      'peg', round(sum((detail->>'peg')::int)::numeric / nullif(sum((detail->>'deals')::int), 0), 1),
      'mug', coalesce(sum((detail->>'mug')::int), 0))
    when 'tiles' then jsonb_build_object(
      'avg', round(avg(score) filter (where detail->>'ended' = 'played')),
      'high', max(score), 'margin', max(score - opp_score) filter (where outcome = 'w' and detail->>'ended' = 'played'),
      'sweeps', coalesce(sum((detail->>'sweeps')::int), 0),
      'best', (select x.detail->'best' from wv_b_results x where x.player_id = p_pid and x.game = p_game
        order by (x.detail#>>'{best,s}')::int desc nulls last limit 1))
    else '{}'::jsonb end
  from wv_b_results where player_id = p_pid and game = p_game
$$;

-- ---------- rooms ----------
create or replace function public.wv_b_json(p_pid uuid, p_code text)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare r wv_b_rooms; seat int; rival uuid;
begin
  select * into r from wv_b_rooms where code = p_code;
  if not found then raise exception 'room not found'; end if;
  seat := case when p_pid = r.p0 then 0 when p_pid = r.p1 then 1 end;
  rival := case seat when 0 then r.p1 when 1 then r.p0 end;
  return jsonb_build_object('code', r.code, 'game', r.game, 'match', r.match_no, 'me', seat, 'first', r.first, 'turn', r.turn,
    'state', wv_b_view(r.game, r.state, seat, r.finished), 'moves', r.moves, 'finished', r.finished, 'winner', r.winner, 'ended', r.ended, 'offer', r.offer,
    'players', jsonb_build_array(
      (select jsonb_build_object('name', name, 'online', r.seen0 > now() - interval '75 seconds') from wv_players where id = r.p0),
      (select jsonb_build_object('name', name, 'online', r.seen1 > now() - interval '75 seconds') from wv_players where id = r.p1)),
    'tally', (select jsonb_build_object('w', count(*) filter (where outcome = 'w'), 'l', count(*) filter (where outcome = 'l'),
       't', count(*) filter (where outcome = 't')) from wv_b_results where room_code = r.code and player_id = r.p0),
    'h2h', case when rival is not null then (select jsonb_build_object('w', coalesce(sum(w), 0), 'l', coalesce(sum(l), 0), 't', coalesce(sum(t), 0))
       from wv_record(p_pid) x where x.opp = rival and x.game = r.game) end,
    'all', case when rival is not null then (select jsonb_build_object('w', coalesce(sum(w), 0), 'l', coalesce(sum(l), 0), 't', coalesce(sum(t), 0))
       from wv_record(p_pid) x where x.opp = rival) end,
    'totals', case when seat is not null then wv_b_totals(p_pid, r.game) end);
end $$;

create or replace function public.wv_b_finish(p_code text, p_winner int, p_ended text)
returns void language plpgsql security definer set search_path to 'public' as $$
declare r wv_b_rooms; sc int[];
begin
  update wv_b_rooms set finished = true, winner = p_winner, ended = p_ended, offer = null, updated_at = now() where code = p_code returning * into r;
  sc := wv_b_scores(r.game, r.state);
  insert into wv_b_results(room_code, match_no, game, player_id, opp_id, outcome, score, opp_score, detail)
  select r.code, r.match_no, r.game, case s when 0 then r.p0 else r.p1 end, case s when 0 then r.p1 else r.p0 end,
    case when p_winner is null then 't' when p_winner = s then 'w' else 'l' end, sc[s + 1], sc[2 - s],
    wv_b_detail(r.game, r.state, s) || jsonb_build_object('ended', p_ended)
  from generate_series(0, 1) s on conflict do nothing;
end $$;

create or replace function public.wv_b_create(p_secret uuid, p_game text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare pid uuid := wv_me(p_secret); v_code text; alphabet text := 'BCDFGHJKLMNPQRSTVWXZ'; f int := floor(random() * 2)::int; st jsonb := wv_b_init(p_game);
begin
  if p_game = 'crib' then st := st || jsonb_build_object('dealer', 1 - f, 'turn', f); end if;   -- whoever is "first" leads; the other deals
  loop
    select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '') into v_code from generate_series(1, 5);
    continue when exists (select 1 from wv_rooms where code = v_code);
    begin
      insert into wv_b_rooms(code, game, p0, first, turn, state) values (v_code, p_game, pid, f, f, st); exit;
    exception when unique_violation then null; end;
  end loop;
  return wv_b_json(pid, v_code);
end $$;

-- Takes the free seat if there is one; otherwise you come in as a spectator (me = null).
create or replace function public.wv_b_join(p_secret uuid, p_code text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare pid uuid := wv_me(p_secret); v text := upper(btrim(p_code)); r wv_b_rooms;
begin
  select * into r from wv_b_rooms where code = v for update;
  if not found then raise exception 'room not found'; end if;
  if r.p0 = pid then update wv_b_rooms set seen0 = now() where code = v;
  elsif r.p1 is null then update wv_b_rooms set p1 = pid, seen1 = now(), updated_at = now() where code = v;
  elsif r.p1 = pid then update wv_b_rooms set seen1 = now() where code = v;
  end if;
  return wv_b_json(pid, v);
end $$;

create or replace function public.wv_b_state(p_secret uuid, p_code text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare pid uuid; v text := upper(btrim(p_code));
begin
  if p_secret is not null then
    pid := wv_me(p_secret);
    update wv_b_rooms set seen0 = case when p0 = pid then now() else seen0 end, seen1 = case when p1 = pid then now() else seen1 end
    where code = v and pid in (p0, p1);
  end if;
  return wv_b_json(pid, v);
end $$;

create or replace function public.wv_b_move(p_secret uuid, p_code text, p_match int, p_n int, p_move jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare pid uuid := wv_me(p_secret); r wv_b_rooms; seat int; res jsonb; sc int[];
begin
  select * into r from wv_b_rooms where code = p_code for update;
  if not found then raise exception 'room not found'; end if;
  seat := case when pid = r.p0 then 0 when pid = r.p1 then 1 end;
  if seat is null then raise exception 'not in room'; end if;
  if r.p1 is null then raise exception 'no rival yet'; end if;
  if r.finished or r.match_no <> p_match then raise exception 'match over'; end if;
  if jsonb_array_length(r.moves) <> p_n then raise exception 'out of sync'; end if;
  if r.turn <> seat then raise exception 'not your turn'; end if;
  res := wv_b_apply(r.game, r.state, seat, p_move);
  update wv_b_rooms set state = res->'state', turn = (res->>'turn')::int, moves = moves || jsonb_build_array(coalesce(res->'move', p_move)), offer = nullif(offer, 1 - seat), updated_at = now(),
    seen0 = case when seat = 0 then now() else seen0 end, seen1 = case when seat = 1 then now() else seen1 end where code = p_code;
  if (res->>'over')::boolean then
    sc := wv_b_scores(r.game, res->'state');
    perform wv_b_finish(p_code, case when sc[1] > sc[2] then 0 when sc[2] > sc[1] then 1 end, 'played');
  end if;
  return wv_b_json(pid, p_code);
end $$;

-- Color Sort: saves a player's whole line of moves so far, so undo and restart are just a shorter list. Works before the rival has joined.
-- p_v is the caller's last known version of their own tubes, so a second tab cannot overwrite newer moves.
create or replace function public.wv_sort_play(p_secret uuid, p_code text, p_match int, p_v int, p_moves jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare pid uuid := wv_me(p_secret); r wv_b_rooms; seat int; me jsonb; res jsonb; sc int[];
begin
  select * into r from wv_b_rooms where code = p_code for update;
  if not found or r.game <> 'sort' then raise exception 'room not found'; end if;
  seat := case when pid = r.p0 then 0 when pid = r.p1 then 1 end;
  if seat is null then raise exception 'not in room'; end if;
  if r.finished or r.match_no <> p_match then raise exception 'match over'; end if;
  me := r.state->'p'->seat;
  if (me->>'v')::int = p_v + 1 and me->'m' = p_moves then return wv_b_json(pid, p_code); end if;   -- a retry whose first answer got lost
  if (me->>'done')::boolean or (me->>'v')::int is distinct from p_v then raise exception 'out of sync'; end if;
  if jsonb_typeof(p_moves) is distinct from 'array' or jsonb_array_length(p_moves) > 400 then raise exception 'bad move'; end if;
  res := wv_sort_run(r.state->>'b', p_moves) || jsonb_build_object('v', p_v + 1);
  update wv_b_rooms set state = jsonb_set(jsonb_set(state, array['p', seat::text], res), '{v}', to_jsonb((state->>'v')::int + 1)), updated_at = now(),
    seen0 = case when seat = 0 then now() else seen0 end, seen1 = case when seat = 1 then now() else seen1 end
  where code = p_code returning * into r;
  if (r.state#>>'{p,0,done}')::boolean and (r.state#>>'{p,1,done}')::boolean then
    sc := wv_b_scores(r.game, r.state);
    perform wv_b_finish(p_code, case when sc[1] < sc[2] then 0 when sc[2] < sc[1] then 1 end, 'played');
  end if;
  return wv_b_json(pid, p_code);
end $$;

-- Gradient: the same, for a list of swaps.
create or replace function public.wv_hue_play(p_secret uuid, p_code text, p_match int, p_v int, p_moves jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare pid uuid := wv_me(p_secret); r wv_b_rooms; seat int; me jsonb; res jsonb; sc int[];
begin
  select * into r from wv_b_rooms where code = p_code for update;
  if not found or r.game <> 'hue' then raise exception 'room not found'; end if;
  seat := case when pid = r.p0 then 0 when pid = r.p1 then 1 end;
  if seat is null then raise exception 'not in room'; end if;
  if r.finished or r.match_no <> p_match then raise exception 'match over'; end if;
  me := r.state->'p'->seat;
  if (me->>'v')::int = p_v + 1 and me->'m' = p_moves then return wv_b_json(pid, p_code); end if;   -- a retry whose first answer got lost
  if (me->>'done')::boolean or (me->>'v')::int is distinct from p_v then raise exception 'out of sync'; end if;
  if jsonb_typeof(p_moves) is distinct from 'array' or jsonb_array_length(p_moves) > 600 then raise exception 'bad move'; end if;
  res := wv_hue_run(wv_ints(r.state->'b'), r.state->>'pin', p_moves) || jsonb_build_object('v', p_v + 1);
  update wv_b_rooms set state = jsonb_set(jsonb_set(state, array['p', seat::text], res), '{v}', to_jsonb((state->>'v')::int + 1)), updated_at = now(),
    seen0 = case when seat = 0 then now() else seen0 end, seen1 = case when seat = 1 then now() else seen1 end
  where code = p_code returning * into r;
  if (r.state#>>'{p,0,done}')::boolean and (r.state#>>'{p,1,done}')::boolean then
    sc := wv_b_scores(r.game, r.state);
    perform wv_b_finish(p_code, case when sc[1] < sc[2] then 0 when sc[2] < sc[1] then 1 end, 'played');
  end if;
  return wv_b_json(pid, p_code);
end $$;

-- Solitaire: saves a player's whole line of moves so far, like wv_sort_play. p_stop ends their game where it stands.
-- The match is over when both have cleared the board or stopped, or as soon as one has more cards home than a rival who stopped.
-- More cards home wins; level on cards, fewer moves wins.
create or replace function public.wv_sol_play(p_secret uuid, p_code text, p_match int, p_v int, p_moves jsonb, p_stop boolean)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare pid uuid := wv_me(p_secret); r wv_b_rooms; seat int; me jsonb; res jsonb; a jsonb; b jsonb; ka int; kb int; na int; nb int; oa boolean; ob boolean;
begin
  select * into r from wv_b_rooms where code = p_code for update;
  if not found or r.game <> 'sol' then raise exception 'room not found'; end if;
  seat := case when pid = r.p0 then 0 when pid = r.p1 then 1 end;
  if seat is null then raise exception 'not in room'; end if;
  if r.finished or r.match_no <> p_match then raise exception 'match over'; end if;
  me := r.state->'p'->seat;
  if (me->>'v')::int = p_v + 1 and me->'m' = p_moves and ((me->>'stop')::boolean or (me->>'done')::boolean or not coalesce(p_stop, false)) then return wv_b_json(pid, p_code); end if;   -- a retry whose first answer got lost
  if (me->>'done')::boolean or (me->>'stop')::boolean or (me->>'v')::int is distinct from p_v then raise exception 'out of sync'; end if;
  if jsonb_typeof(p_moves) is distinct from 'array' or jsonb_array_length(p_moves) > 1500 then raise exception 'bad move'; end if;
  res := wv_sol_run(wv_ints(r.state->'deal'), p_moves);
  res := res || jsonb_build_object('v', p_v + 1, 'stop', coalesce(p_stop, false) and not (res->>'done')::boolean);
  update wv_b_rooms set state = jsonb_set(jsonb_set(state, array['p', seat::text], res), '{v}', to_jsonb((state->>'v')::int + 1)), updated_at = now(),
    seen0 = case when seat = 0 then now() else seen0 end, seen1 = case when seat = 1 then now() else seen1 end
  where code = p_code returning * into r;
  if r.p1 is not null then
    a := r.state->'p'->0; b := r.state->'p'->1; ka := (a->>'k')::int; kb := (b->>'k')::int; na := jsonb_array_length(a->'m'); nb := jsonb_array_length(b->'m');
    oa := (a->>'done')::boolean or (a->>'stop')::boolean; ob := (b->>'done')::boolean or (b->>'stop')::boolean;
    if oa and ob then perform wv_b_finish(p_code, case when ka > kb then 0 when kb > ka then 1 when na < nb then 0 when nb < na then 1 end, 'played');
    elsif (a->>'stop')::boolean and kb > ka then perform wv_b_finish(p_code, 1, 'played');
    elsif (b->>'stop')::boolean and ka > kb then perform wv_b_finish(p_code, 0, 'played');
    end if;
  end if;
  return wv_b_json(pid, p_code);
end $$;

-- Cribbage: a discard or a played card. Counting, "go" and the next deal all happen here, inside wv_crib_apply.
create or replace function public.wv_crib_play(p_secret uuid, p_code text, p_match int, p_hand int, p_n int, p_move jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare pid uuid := wv_me(p_secret); r wv_b_rooms; seat int; st jsonb;
begin
  select * into r from wv_b_rooms where code = p_code for update;
  if not found or r.game <> 'crib' then raise exception 'room not found'; end if;
  seat := case when pid = r.p0 then 0 when pid = r.p1 then 1 end;
  if seat is null then raise exception 'not in room'; end if;
  if r.p1 is null then raise exception 'no rival yet'; end if;
  if r.finished or r.match_no <> p_match then raise exception 'match over'; end if;
  st := wv_crib_apply(r.state, seat, p_hand, p_n, p_move);
  update wv_b_rooms set state = st, turn = (st->>'turn')::int, updated_at = now(),
    seen0 = case when seat = 0 then now() else seen0 end, seen1 = case when seat = 1 then now() else seen1 end where code = p_code;
  if st->>'phase' = 'over' then perform wv_b_finish(p_code, case when (st#>>'{scores,0}')::int > (st#>>'{scores,1}')::int then 0 else 1 end, 'played'); end if;
  return wv_b_json(pid, p_code);
end $$;

-- Cribbage: turns self counting on or off for the room. It starts with the next deal, or at once if nobody has discarded in the first hand.
create or replace function public.wv_crib_option(p_secret uuid, p_code text, p_match int, p_self boolean)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare pid uuid := wv_me(p_secret); r wv_b_rooms; st jsonb;
begin
  select * into r from wv_b_rooms where code = p_code for update;
  if not found or r.game <> 'crib' then raise exception 'room not found'; end if;
  if pid is distinct from r.p0 and pid is distinct from r.p1 then raise exception 'not in room'; end if;
  if r.match_no <> p_match then raise exception 'match over'; end if;
  st := r.state || jsonb_build_object('want', coalesce(p_self, false), 'v', (r.state->>'v')::int + 1);
  if (st->>'hand')::int = 1 and st->>'phase' = 'discard' and st->'disc' = '[false,false]'::jsonb then st := st || jsonb_build_object('self', coalesce(p_self, false)); end if;
  update wv_b_rooms set state = st, updated_at = now() where code = p_code;
  return wv_b_json(pid, p_code);
end $$;

create or replace function public.wv_b_resign(p_secret uuid, p_code text, p_match int)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare pid uuid := wv_me(p_secret); r wv_b_rooms;
begin
  select * into r from wv_b_rooms where code = p_code for update;
  if not found then raise exception 'room not found'; end if;
  if pid is distinct from r.p0 and pid is distinct from r.p1 then raise exception 'not in room'; end if;
  if r.p1 is null then raise exception 'no rival yet'; end if;
  if r.finished or r.match_no <> p_match then raise exception 'match over'; end if;
  perform wv_b_finish(p_code, case when pid = r.p0 then 1 else 0 end, 'resigned');
  return wv_b_json(pid, p_code);
end $$;

-- p_yes: offer a draw, or accept the rival's. Otherwise turn their offer down. Moving also turns it down.
create or replace function public.wv_b_draw(p_secret uuid, p_code text, p_match int, p_n int, p_yes boolean)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare pid uuid := wv_me(p_secret); r wv_b_rooms; seat int;
begin
  select * into r from wv_b_rooms where code = p_code for update;
  if not found then raise exception 'room not found'; end if;
  seat := case when pid = r.p0 then 0 when pid = r.p1 then 1 end;
  if seat is null then raise exception 'not in room'; end if;
  if r.p1 is null then raise exception 'no rival yet'; end if;
  if r.game <> 'chess' then raise exception 'No draw offers in this game'; end if;
  if r.finished or r.match_no <> p_match then raise exception 'match over'; end if;
  if r.offer = 1 - seat then
    if p_yes then
      if jsonb_array_length(r.moves) <> p_n then raise exception 'out of sync'; end if;
      perform wv_b_finish(p_code, null, 'agreed');
    end if;
    update wv_b_rooms set offer = null, updated_at = now() where code = p_code;
  elsif p_yes and r.offer is null then
    if jsonb_array_length(r.moves) - r.offered[seat + 1] < 2 then raise exception 'You can offer again after your next move'; end if;
    update wv_b_rooms set offer = seat, offered[seat + 1] = jsonb_array_length(r.moves), updated_at = now() where code = p_code;
  end if;
  return wv_b_json(pid, p_code);
end $$;

-- Rematch: the other player opens. Safe to press twice (p_match guards it).
create or replace function public.wv_b_next(p_secret uuid, p_code text, p_match int)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare pid uuid := wv_me(p_secret);
begin
  update wv_b_rooms set match_no = match_no + 1, first = 1 - first, turn = 1 - first,
    state = wv_b_init(game) || case when game = 'crib' then jsonb_build_object('dealer', first, 'turn', 1 - first,
      'self', coalesce(state->'want', 'false'::jsonb), 'want', coalesce(state->'want', 'false'::jsonb)) else '{}'::jsonb end, moves = '[]'::jsonb,
    finished = false, winner = null, ended = null, offer = null, offered = '{-9,-9}', updated_at = now()
  where code = p_code and match_no = p_match and finished and pid in (p0, p1);
  return wv_b_json(pid, p_code);
end $$;

-- ---------- library and stats ----------
create or replace function public.wv_find_room(p_code text)
returns text language sql stable security definer set search_path to 'public' as $$
  select coalesce((select game from wv_b_rooms where code = upper(btrim(p_code))), (select 'words' from wv_rooms where code = upper(btrim(p_code))))
$$;

create or replace function public.wv_lobby(p_secret uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare pid uuid := wv_me(p_secret);
begin
  return jsonb_build_object(
    'open', coalesce((select jsonb_agg(to_jsonb(q) order by q.at desc) from (
      select * from (
        select r.code, r.game, p.name as rival, case when r.game in ('sort', 'hue') then not (r.state#>>array['p', case when r.p0 = pid then '0' else '1' end, 'done'])::boolean
          when r.game = 'sol' then not ((r.state#>>array['p', case when r.p0 = pid then '0' else '1' end, 'done'])::boolean or (r.state#>>array['p', case when r.p0 = pid then '0' else '1' end, 'stop'])::boolean)
          when r.game = 'crib' and r.state->>'phase' = 'discard' then not (r.state->'disc'->>(case when r.p0 = pid then 0 else 1 end))::boolean
          else r.turn = (case when r.p0 = pid then 0 else 1 end) end as my_turn, r.updated_at as at
        from wv_b_rooms r join wv_players p on p.id = case when r.p0 = pid then r.p1 else r.p0 end
        where pid in (r.p0, r.p1) and not r.finished and r.updated_at > now() - interval '14 days'
        union all
        select r.code, 'words', string_agg(p.name, ', '), null, m.last_seen
        from wv_members m join wv_rooms r on r.code = m.room_code
        join wv_members o on o.room_code = r.code and o.player_id <> pid join wv_players p on p.id = o.player_id
        where m.player_id = pid and m.last_seen > now() - interval '2 days' group by r.code, m.last_seen
      ) u order by at desc limit 6) q), '[]'::jsonb),
    'games', coalesce((select jsonb_object_agg(game, jsonb_build_object('w', w, 'l', l, 't', t)) from (
      select game, sum(w) w, sum(l) l, sum(t) t from wv_record(pid) group by game) g), '{}'::jsonb));
end $$;

create or replace function public.wv_profile(p_secret uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare pid uuid := wv_me(p_secret);
begin
  return jsonb_build_object(
    'name', (select name from wv_players where id = pid),
    'rivals', coalesce((select jsonb_agg(to_jsonb(q) order by q.last_at desc) from (
      select p.id, p.name, sum(x.w) w, sum(x.l) l, sum(x.t) t, max(x.last_at) last_at,
        jsonb_object_agg(x.game, jsonb_build_object('w', x.w, 'l', x.l, 't', x.t)) as by
      from wv_record(pid) x join wv_players p on p.id = x.opp group by p.id, p.name) q), '[]'::jsonb),
    'words', (select jsonb_build_object('played', count(*), 'solved', count(*) filter (where solved),
      'avg', round(avg(guesses) filter (where solved), 1),
      'hist', coalesce((select jsonb_object_agg(k, c) from (select case when solved then guesses::text else 'x' end k, count(*) c
         from wv_results where player_id = pid group by 1) h), '{}'::jsonb)) from wv_results where player_id = pid),
    'mancala', wv_b_totals(pid, 'mancala'),
    'four', wv_b_totals(pid, 'four'),
    'tiles', wv_b_totals(pid, 'tiles'),
    'checkers', wv_b_totals(pid, 'checkers'),
    'chess', wv_b_totals(pid, 'chess'),
    'sort', wv_b_totals(pid, 'sort'),
    'crib', wv_b_totals(pid, 'crib'),
    'sol', wv_b_totals(pid, 'sol'),
    'hue', wv_b_totals(pid, 'hue'),
    'last', wv_b_totals(pid, 'last'),
    'recent', coalesce((select jsonb_agg(to_jsonb(q) order by q.at desc) from (
      select * from (
        select 'words' as game, p.name as rival,
          case when a.solved and (not b.solved or a.guesses < b.guesses) then 'w'
               when b.solved and (not a.solved or b.guesses < a.guesses) then 'l' else 't' end as outcome,
          case when a.solved then a.guesses::text else 'X' end as score, case when b.solved then b.guesses::text else 'X' end as opp_score,
          a.answer as note, '{}'::jsonb as detail, a.finished_at as at
        from wv_results a join wv_results b on b.room_code = a.room_code and b.round = a.round and b.player_id <> a.player_id
        join wv_players p on p.id = b.player_id where a.player_id = pid
        union all
        select r.game, p.name, r.outcome, r.score::text, r.opp_score::text, r.detail->>'ended', r.detail, r.finished_at
        from wv_b_results r join wv_players p on p.id = r.opp_id where r.player_id = pid
      ) u order by at desc limit 15) q), '[]'::jsonb));
end $$;

-- Only the public API is callable from the browser.
revoke execute on function public.wv_mancala_apply(jsonb,int,int), public.wv_four_apply(jsonb,int,int), public.wv_checkers_can(text,int,int), public.wv_checkers_apply(jsonb,int,jsonb),
  public.wv_chess_hit(text,int,boolean), public.wv_chess_shift(text,int,int,int), public.wv_chess_moves(text,text,int,boolean,int,boolean), public.wv_chess_apply(jsonb,int,jsonb),
  public.wv_shuffle(text), public.wv_tiles_init(), public.wv_sort_init(), public.wv_sort_run(text,jsonb), public.wv_sol_init(), public.wv_sol_run(int[],jsonb), public.wv_hue_init(), public.wv_hue_run(int[],text,jsonb), public.wv_texts(jsonb), public.wv_last_init(), public.wv_last_apply(jsonb,int,jsonb),
  public.wv_ints(jsonb), public.wv_crib_deal(), public.wv_crib_init(), public.wv_crib_peg(int[]), public.wv_crib_show(int[],int,boolean), public.wv_crib_apply(jsonb,int,int,int,jsonb),
  public.wv_tiles_apply(jsonb,int,jsonb), public.wv_b_view(text,jsonb,int,boolean), public.wv_b_init(text), public.wv_b_apply(text,jsonb,int,jsonb),
  public.wv_b_scores(text,jsonb), public.wv_b_detail(text,jsonb,int), public.wv_record(uuid), public.wv_b_totals(uuid,text),
  public.wv_b_json(uuid,text), public.wv_b_finish(text,int,text) from public, anon, authenticated;
grant execute on function public.wv_b_create(uuid,text), public.wv_b_join(uuid,text), public.wv_b_state(uuid,text),
  public.wv_b_move(uuid,text,int,int,jsonb), public.wv_b_resign(uuid,text,int), public.wv_sort_play(uuid,text,int,int,jsonb), public.wv_sol_play(uuid,text,int,int,jsonb,boolean), public.wv_hue_play(uuid,text,int,int,jsonb), public.wv_crib_play(uuid,text,int,int,int,jsonb), public.wv_crib_option(uuid,text,int,boolean), public.wv_b_draw(uuid,text,int,int,boolean), public.wv_b_next(uuid,text,int),
  public.wv_find_room(text), public.wv_lobby(uuid), public.wv_profile(uuid) to anon, authenticated;
