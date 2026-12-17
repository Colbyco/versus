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
  ended text,               -- 'played' or 'resigned'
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

-- ---------- per-game dispatch: add a branch here for each new game ----------
create or replace function public.wv_b_init(p_game text)
returns jsonb language plpgsql immutable set search_path to 'public' as $$
begin
  if p_game = 'mancala' then
    return '{"board":[4,4,4,4,4,4,0,4,4,4,4,4,4,0],"cap":[0,0],"extra":[0,0]}'::jsonb;
  elsif p_game = 'four' then
    return jsonb_build_object('board', to_jsonb(array_fill(-1, array[42])), 'won', '[0,0]'::jsonb, 'line', '[]'::jsonb, 'dir', null);
  end if;
  raise exception 'unknown game';
end $$;
create or replace function public.wv_b_apply(p_game text, p_state jsonb, p_seat int, p_move jsonb)
returns jsonb language plpgsql immutable set search_path to 'public' as $$
begin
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
    when 'four' then array[(p_state#>>'{won,0}')::int, (p_state#>>'{won,1}')::int]
    else array[0,0] end
$$;
create or replace function public.wv_b_detail(p_game text, p_state jsonb, p_seat int)
returns jsonb language sql immutable set search_path to 'public' as $$
  select case p_game
    when 'mancala' then jsonb_build_object('cap', p_state->'cap'->p_seat, 'extra', p_state->'extra'->p_seat)
    when 'four' then jsonb_build_object('dir', p_state->'dir',
      'discs', (select count(*) from jsonb_array_elements_text(p_state->'board') x where x = p_seat::text))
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
    'state', r.state, 'moves', r.moves, 'finished', r.finished, 'winner', r.winner, 'ended', r.ended,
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
  update wv_b_rooms set finished = true, winner = p_winner, ended = p_ended, updated_at = now() where code = p_code returning * into r;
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
  update wv_b_rooms set state = res->'state', turn = (res->>'turn')::int, moves = moves || jsonb_build_array(p_move), updated_at = now(),
    seen0 = case when seat = 0 then now() else seen0 end, seen1 = case when seat = 1 then now() else seen1 end where code = p_code;
  if (res->>'over')::boolean then
    sc := wv_b_scores(r.game, res->'state');
    perform wv_b_finish(p_code, case when sc[1] > sc[2] then 0 when sc[2] > sc[1] then 1 end, 'played');
  end if;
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

-- Rematch: the other player opens. Safe to press twice (p_match guards it).
create or replace function public.wv_b_next(p_secret uuid, p_code text, p_match int)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare pid uuid := wv_me(p_secret);
begin
  update wv_b_rooms set match_no = match_no + 1, first = 1 - first, turn = 1 - first, state = wv_b_init(game), moves = '[]'::jsonb,
    finished = false, winner = null, ended = null, updated_at = now()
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
        select r.code, r.game, p.name as rival, r.turn = (case when r.p0 = pid then 0 else 1 end) as my_turn, r.updated_at as at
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
revoke execute on function public.wv_mancala_apply(jsonb,int,int), public.wv_four_apply(jsonb,int,int), public.wv_b_init(text), public.wv_b_apply(text,jsonb,int,jsonb),
  public.wv_b_scores(text,jsonb), public.wv_b_detail(text,jsonb,int), public.wv_record(uuid), public.wv_b_totals(uuid,text),
  public.wv_b_json(uuid,text), public.wv_b_finish(text,int,text) from public, anon, authenticated;
grant execute on function public.wv_b_create(uuid,text), public.wv_b_join(uuid,text), public.wv_b_state(uuid,text),
  public.wv_b_move(uuid,text,int,int,jsonb), public.wv_b_resign(uuid,text,int), public.wv_b_next(uuid,text,int),
  public.wv_find_room(text), public.wv_lobby(uuid), public.wv_profile(uuid) to anon, authenticated;
