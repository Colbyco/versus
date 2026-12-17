-- Sketch Versus: live drawing and guessing for two to eight players. Run after boards.sql.
create table if not exists public.wv_s_words (
  word text primary key,
  level int not null check (level between 0 and 2),
  alt text[] not null default '{}'
);
create table if not exists public.wv_s_rooms (
  code text primary key,
  host uuid not null references public.wv_players(id) on delete cascade,
  match_no int not null default 0,
  phase text not null default 'lobby',  -- lobby, pick, draw, show, wait (too few people here), over
  turn_no int not null default 0,
  turns int not null default 0,
  roster uuid[] not null default '{}',  -- who is playing this match, in drawing order
  drawer uuid,
  options text[] not null default '{}',
  word text,
  level int not null default 0,
  hints int[] not null default '{}',    -- letter positions given away at half time and three quarters
  started timestamptz,
  deadline timestamptz,
  ink jsonb not null default '[]'::jsonb, -- strokes: [colour, size, x, y, x, y, ...]
  ink_v int not null default 0,
  history jsonb not null default '[]'::jsonb,
  used text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.wv_s_members (
  room_code text not null references public.wv_s_rooms(code) on delete cascade,
  player_id uuid not null references public.wv_players(id) on delete cascade,
  score int not null default 0,
  seen timestamptz not null default now(),
  joined_at timestamptz not null default now(),
  primary key (room_code, player_id)
);
create table if not exists public.wv_s_guesses (
  id bigint generated always as identity primary key,
  room_code text not null references public.wv_s_rooms(code) on delete cascade,
  turn_no int not null,
  player_id uuid not null references public.wv_players(id) on delete cascade,
  kind text not null check (kind in ('no','near','yes')),
  body text not null,
  pts int not null default 0,
  ms int not null default 0
);
create table if not exists public.wv_s_art (
  room_code text not null references public.wv_s_rooms(code) on delete cascade,
  turn_no int not null,
  drawer uuid not null references public.wv_players(id) on delete cascade,
  word text not null,
  ink jsonb not null,
  primary key (room_code, turn_no)
);
create table if not exists public.wv_s_results (
  room_code text not null,
  match_no int not null,
  player_id uuid not null references public.wv_players(id) on delete cascade,
  outcome text not null check (outcome in ('w','l','t')),
  score int not null,
  detail jsonb not null default '{}'::jsonb,
  finished_at timestamptz not null default now(),
  primary key (room_code, match_no, player_id)
);
create index if not exists wv_s_members_player_idx on public.wv_s_members(player_id);
create index if not exists wv_s_guesses_room_idx on public.wv_s_guesses(room_code, turn_no);
create index if not exists wv_s_results_player_idx on public.wv_s_results(player_id);
alter table public.wv_s_words enable row level security;
alter table public.wv_s_rooms enable row level security;
alter table public.wv_s_members enable row level security;
alter table public.wv_s_guesses enable row level security;
alter table public.wv_s_art enable row level security;
alter table public.wv_s_results enable row level security;

-- "a/b" means b is accepted as another spelling or name for a.
insert into public.wv_s_words(word, level, alt)
select split_part(x, '/', 1), lv, (string_to_array(x, '/'))[2:] from (
  select btrim(v) x, 0 lv from unnest(string_to_array('apple,banana,ball,balloon,bed,bee,bell,bird,boat,book,bread,bridge,broom,bus,butterfly,cactus,cake,candle,car,carrot,castle,cat,chair,cheese,cherry,clock,cloud,comb,cookie/biscuit,cow,crab,crown,cup,dog,door,drum,duck,ear,egg,elephant,envelope,eye,fish,flag,flower,foot,fork,frog,ghost,giraffe,glasses,grapes,guitar,hammer,hand,hat,heart,house,ice cream,igloo,key,kite,ladder,lamp,leaf,lemon,lips,lion,lollipop,moon,mountain,mouse,mushroom,nose,octopus,owl,pants/trousers,pear,pencil,penguin,piano,pig,pizza,rabbit/bunny,rainbow,ring,robot,rocket,sandwich,scissors,sheep,ship,shoe,skull,snail,snake,snowman,sock,spider,spoon,star,strawberry,sun,sunflower,sword,table,tent,tooth,tree,truck/lorry,turtle/tortoise,umbrella,watch,watermelon,whale,wheel,window,worm,zebra', ',')) v
  union all
  select btrim(v), 1 from unnest(string_to_array('acorn,airport,alarm clock,ambulance,anchor,angel,ant hill,apron,arrow,astronaut,backpack/rucksack,bagpipes,bakery,bandage/plaster,barbecue/bbq,barn,baseball,basketball,bath/bathtub,beach,beard,beehive/hive,binoculars,birthday,blender,bow tie,bowling,bride,bucket,burger/hamburger,bulldozer,camel,camera,campfire,canoe/kayak,caterpillar,cheerleader,chef,chess,chimney,circus,clown,coconut,compass,computer,corn,cowboy,crocodile/alligator,curtains,dentist,desert,detective,diamond,dice,dinosaur,doctor,dolphin,donkey,donut/doughnut,dragon,dragonfly,eagle,earthquake,elevator/lift,eclipse,eskimo pie,farmer,fireworks,fire truck/fire engine,fishing,flamingo,flashlight/torch,fountain,fox,frying pan,garden,genie,gift/present,glove,goat,goldfish,golf,graveyard/cemetery,hair dryer,hammock,handcuffs,hedgehog,helicopter,helmet,hot dog,hourglass,jellyfish,judge,jungle,kangaroo,keyboard,knight,koala,lantern,laundry,lighthouse,lightning,lobster,magnet,magician/wizard,map,mermaid,microphone,microscope,milkshake,monkey,mosquito,motorcycle/motorbike,mummy,museum,necklace,ninja,nurse,orchestra,ostrich,paintbrush,palm tree,pancakes,panda,parachute,parrot,passport,peacock,pillow,pineapple,pirate,playground,police,popcorn,postman/mailman,potato,pumpkin,puzzle/jigsaw,pyramid,queen,raccoon,refrigerator/fridge,reindeer,rhinoceros/rhino,rocking chair,roller coaster,sailor,sandcastle,saxophone,scarecrow,scarf,scorpion,seahorse,seesaw,shark,shower,skateboard,skeleton,ski,sleeping bag,slide,spaceship/ufo,spider web/cobweb,squirrel,stairs,submarine,surfer/surfing,sushi,swan,swing,teapot,telescope,television/tv,tennis,toaster,toilet,tornado,tractor,traffic light,treasure,trophy,trumpet,unicorn,vampire,violin,volcano,waterfall,wheelchair,windmill,witch,xylophone,yo-yo,zipper/zip,zombie', ',')) v
  union all
  select btrim(v), 2 from unnest(string_to_array('allergy,applause,archaeologist,babysitter,bargain,blackout,blizzard,boomerang,bodyguard,brainstorm,bubble wrap,camouflage,cartoon,catapult,chain reaction,chameleon,charades,commute,concert,constellation,crossroads,daydream,deadline,deja vu,detour,diet,drought,echo,electricity,evolution,exam/test,expedition,falling asleep,fashion show,first aid,flood,fortune teller,full moon,gravity,gossip,hangover,haunted house,heatwave,hibernation,hiccups,homesick,hypnosis,iceberg,insomnia,invention,invisible,jackpot,jet lag,jump rope/skipping rope,karaoke,lawn mower,leap year,library,lost and found,lullaby,marathon,meditation,midnight,midnight snack,mirage,moonwalk,mousetrap,nap,nightmare,north pole,optical illusion,origami,password,photobomb,pickpocket,picnic,piggy bank,plumber,power nap,procrastination,quicksand,recycling,reflection,road trip,rush hour,sandstorm,scavenger hunt,shadow,shipwreck,shooting star,silence,sleepwalking,slow motion,sneeze,snowball fight,snoring,spring cleaning,stage fright,sunburn,sunrise,superhero,surprise party,swimming pool,tailor,tango,thief,tightrope,time machine,time travel,traffic jam,treasure hunt,tug of war,vacuum cleaner/hoover,ventriloquist,wedding,wishing well,yoga,zero gravity', ',')) v
) w on conflict do nothing;
delete from public.wv_s_words where word = 'eskimo pie';

create or replace function public.wv_s_norm(p text)
returns text language sql immutable set search_path to 'public' as $$ select regexp_replace(lower(p), '[^a-z0-9]', '', 'g') $$;

-- 'yes', 'near' (one slip away, or part of the answer) or 'no'
create or replace function public.wv_s_judge(p_guess text, p_word text)
returns text language plpgsql stable set search_path to 'public' as $$
declare g text := wv_s_norm(p_guess); w text; res text := 'no'; i int; j int; n int;
begin
  for w in select wv_s_norm(x) from (select p_word x union all select unnest(alt) from wv_s_words where word = p_word) q loop
    if g = w or g = w || 's' or g || 's' = w then return 'yes'; end if;
    n := least(length(g), length(w)); i := 0; j := 0;
    if n >= 4 and (strpos(g, w) > 0 or strpos(w, g) > 0) then res := 'near'; end if;
    if n >= 3 and abs(length(g) - length(w)) <= 1 then
      while i < n and substr(g, i + 1, 1) = substr(w, i + 1, 1) loop i := i + 1; end loop;
      while j < n - i and substr(g, length(g) - j, 1) = substr(w, length(w) - j, 1) loop j := j + 1; end loop;
      if i + j >= greatest(length(g), length(w)) - 1 then res := 'near';
      elsif length(g) = length(w) and i + j = n - 2 and substr(g, i + 1, 1) = substr(w, i + 2, 1) and substr(g, i + 2, 1) = substr(w, i + 1, 1) then res := 'near';
      end if;
    end if;
  end loop;
  return res;
end $$;

-- The word as guessers see it: blanks, spaces kept, and the letters given away so far.
create or replace function public.wv_s_mask(p_word text, p_hints int[], p_done float)
returns text language sql immutable set search_path to 'public' as $$
  select string_agg(case when c !~ '[a-z]' or (p_done >= .5 and i = p_hints[1]) or (p_done >= .75 and i = p_hints[2]) then c else '_' end, '' order by i)
  from regexp_split_to_table(p_word, '') with ordinality t(c, i)
$$;

create or replace function public.wv_s_online(p_code text, p_ids uuid[])
returns int language sql stable set search_path to 'public' as $$
  select count(*)::int from wv_s_members where room_code = p_code and player_id = any(p_ids) and seen > now() - interval '40 seconds'
$$;

-- Opens turn p_turn, passing over drawers who have left. Ends the match when there are no turns left.
create or replace function public.wv_s_begin(p_code text, p_turn int)
returns void language plpgsql security definer set search_path to 'public' as $$
declare r wv_s_rooms; t int := p_turn; d uuid; opts text[];
begin
  select * into r from wv_s_rooms where code = p_code;
  if t <= r.turns and wv_s_online(p_code, r.roster) < 2 then
    update wv_s_rooms set phase = 'wait', turn_no = t, drawer = null, word = null, options = '{}', ink = '[]', ink_v = 0, deadline = null where code = p_code;
    return;
  end if;
  while t <= r.turns loop
    d := r.roster[(t - 1) % cardinality(r.roster) + 1];
    exit when wv_s_online(p_code, array[d]) = 1;
    t := t + 1;
  end loop;
  if t > r.turns then perform wv_s_finish(p_code); return; end if;
  select array_agg(q.word order by q.lv) into opts from (
    select lv, (select w.word from wv_s_words w where w.level = lv and w.word <> all(r.used) order by random() limit 1) as word from generate_series(0, 2) lv) q;
  if array_position(opts, null) is not null then   -- the room has been through every word of a level
    update wv_s_rooms set used = '{}' where code = p_code; r.used := '{}';
    select array_agg(q.word order by q.lv) into opts from (
      select lv, (select w.word from wv_s_words w where w.level = lv order by random() limit 1) as word from generate_series(0, 2) lv) q;
  end if;
  update wv_s_rooms set phase = 'pick', turn_no = t, drawer = d, options = opts, word = null, ink = '[]', ink_v = 0, hints = '{}',
    deadline = now() + interval '15 seconds', started = now(), updated_at = now(), used = used || opts where code = p_code;
end $$;

create or replace function public.wv_s_pick_word(p_code text, p_i int)
returns void language plpgsql security definer set search_path to 'public' as $$
declare r wv_s_rooms; w text; h int[]; n int;
begin
  select * into r from wv_s_rooms where code = p_code; w := r.options[p_i];
  select array_agg(i order by random()) into h from regexp_split_to_table(w, '') with ordinality t(c, i) where c ~ '[a-z]';
  n := cardinality(h);
  update wv_s_rooms set phase = 'draw', word = w, level = p_i - 1, started = now(), deadline = now() + interval '80 seconds', updated_at = now(),
    hints = case when n >= 6 then h[1:2] when n >= 4 then h[1:1] else '{}' end where code = p_code;
end $$;

create or replace function public.wv_s_end_turn(p_code text)
returns void language plpgsql security definer set search_path to 'public' as $$
declare r wv_s_rooms; got int; n int; dp int; g jsonb;
begin
  select * into r from wv_s_rooms where code = p_code;
  select count(*), coalesce(jsonb_object_agg(player_id, pts), '{}') into got, g from wv_s_guesses where room_code = p_code and turn_no = r.turn_no and kind = 'yes';
  select count(*) into n from wv_s_members m where m.room_code = p_code and m.player_id = any(r.roster) and m.player_id <> r.drawer
    and (m.seen > now() - interval '40 seconds' or g ? m.player_id::text);
  dp := round((50 + 10 * r.level) * got::numeric / greatest(n, 1));
  update wv_s_members set score = score + dp where room_code = p_code and player_id = r.drawer;
  insert into wv_s_art(room_code, turn_no, drawer, word, ink) values (p_code, r.turn_no, r.drawer, r.word, r.ink) on conflict do nothing;
  update wv_s_rooms set phase = 'show', deadline = now() + interval '7 seconds', updated_at = now(),
    history = history || jsonb_build_array(jsonb_build_object('t', r.turn_no, 'd', r.drawer, 'w', r.word, 'lv', r.level, 'got', got, 'of', n,
      'gain', g || jsonb_build_object(r.drawer, dp))) where code = p_code;
end $$;

create or replace function public.wv_s_finish(p_code text)
returns void language plpgsql security definer set search_path to 'public' as $$
declare r wv_s_rooms; top int; tops int;
begin
  update wv_s_rooms set phase = 'over', deadline = null, drawer = null, word = null, options = '{}', updated_at = now() where code = p_code returning * into r;
  if jsonb_array_length(r.history) = 0 then return; end if;
  select max(score) into top from wv_s_members where room_code = p_code and player_id = any(r.roster);
  select count(*) into tops from wv_s_members where room_code = p_code and player_id = any(r.roster) and score = top;
  insert into wv_s_results(room_code, match_no, player_id, outcome, score, detail)
  select p_code, r.match_no, m.player_id, case when m.score < top then 'l' when tops > 1 then 't' else 'w' end, m.score, jsonb_build_object(
    'got', (select count(*) from wv_s_guesses g where g.room_code = p_code and g.player_id = m.player_id and g.kind = 'yes'),
    'fast', (select min(g.ms) from wv_s_guesses g where g.room_code = p_code and g.player_id = m.player_id and g.kind = 'yes'),
    'of', (select count(*) from jsonb_array_elements(r.history) h where h->>'d' <> m.player_id::text),
    'drew', (select count(*) from jsonb_array_elements(r.history) h where h->>'d' = m.player_id::text),
    'hit', (select count(*) from jsonb_array_elements(r.history) h where h->>'d' = m.player_id::text and (h->>'got')::int > 0))
  from wv_s_members m where m.room_code = p_code and m.player_id = any(r.roster) on conflict do nothing;
end $$;

-- The clock. There is no timer on the server, so every call from a player first moves the room on if its time is up.
-- The caller must hold the row lock on the room.
create or replace function public.wv_s_tick(p_code text)
returns void language plpgsql security definer set search_path to 'public' as $$
declare r wv_s_rooms; got int; waiting int;
begin
  select * into r from wv_s_rooms where code = p_code;
  if r.phase = 'wait' then
    if wv_s_online(p_code, r.roster) >= 2 then perform wv_s_begin(p_code, r.turn_no); end if;
  elsif r.phase = 'pick' then
    if now() >= r.deadline then
      if wv_s_online(p_code, array[r.drawer]) = 1 then perform wv_s_pick_word(p_code, 1); else perform wv_s_begin(p_code, r.turn_no); end if;
    end if;
  elsif r.phase = 'show' then
    if now() >= r.deadline then perform wv_s_begin(p_code, r.turn_no + 1); end if;
  elsif r.phase = 'draw' then
    select count(*) into got from wv_s_guesses where room_code = p_code and turn_no = r.turn_no and kind = 'yes';
    select count(*) into waiting from wv_s_members m where m.room_code = p_code and m.player_id = any(r.roster) and m.player_id <> r.drawer
      and m.seen > now() - interval '40 seconds'
      and not exists (select 1 from wv_s_guesses g where g.room_code = p_code and g.turn_no = r.turn_no and g.player_id = m.player_id and g.kind = 'yes');
    if now() >= r.deadline or (got > 0 and waiting = 0) then perform wv_s_end_turn(p_code); end if;
  end if;
end $$;

create or replace function public.wv_s_totals(p_pid uuid)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('played', count(*), 'w', count(*) filter (where outcome = 'w'), 'l', count(*) filter (where outcome = 'l'),
    't', count(*) filter (where outcome = 't'), 'avg', round(avg(score)), 'high', max(score),
    'got', coalesce(sum((detail->>'got')::int), 0), 'of', coalesce(sum((detail->>'of')::int), 0), 'fast', min((detail->>'fast')::int),
    'drew', coalesce(sum((detail->>'drew')::int), 0), 'hit', coalesce(sum((detail->>'hit')::int), 0),
    'form', coalesce((select jsonb_agg(o order by fa) from (select outcome o, finished_at fa from wv_s_results
       where player_id = p_pid order by finished_at desc limit 10) f), '[]'::jsonb))
  from wv_s_results where player_id = p_pid
$$;

-- What one person may see. p_k and p_v say which drawing they already have, so it is only sent when it changed.
create or replace function public.wv_s_json(p_pid uuid, p_code text, p_k int default null, p_v int default null)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare r wv_s_rooms; member boolean; knows boolean; k int; calm boolean;
begin
  select * into r from wv_s_rooms where code = p_code;
  if not found then raise exception 'room not found'; end if;
  member := p_pid is not null and exists (select 1 from wv_s_members where room_code = p_code and player_id = p_pid);
  k := r.match_no * 100 + r.turn_no; calm := r.phase in ('lobby', 'wait', 'over');
  knows := r.phase = 'show' or (member and (p_pid = r.drawer or exists (select 1 from wv_s_guesses where room_code = p_code and turn_no = r.turn_no and player_id = p_pid and kind = 'yes')));
  return jsonb_build_object('code', r.code, 'me', case when member then p_pid end, 'match', r.match_no, 'phase', r.phase, 'turn', r.turn_no, 'turns', r.turns,
    'k', k, 'roster', to_jsonb(r.roster), 'drawer', r.drawer, 'level', r.level,
    'ms', case when r.deadline is not null then greatest(0, round(extract(epoch from r.deadline - now()) * 1000)) end,
    'options', case when r.phase = 'pick' and p_pid = r.drawer then to_jsonb(r.options) end,
    'word', case when r.phase in ('draw', 'show') then case when knows then r.word
      else wv_s_mask(r.word, r.hints, extract(epoch from now() - r.started)::float / 80) end end,
    'knows', coalesce(knows, false),
    'players', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'score', m.score, 'online', m.seen > now() - interval '40 seconds',
        'in', p.id = any(r.roster), 'pts', (select g.pts from wv_s_guesses g where g.room_code = p_code and g.turn_no = r.turn_no and g.player_id = p.id and g.kind = 'yes'))
        order by m.joined_at), '[]') from wv_s_members m join wv_players p on p.id = m.player_id where m.room_code = p_code),
    'log', case when r.phase in ('draw', 'show') then (select coalesce(jsonb_agg(jsonb_build_object('i', q.id, 'p', q.player_id, 'k', q.kind, 'pts', q.pts,
        't', case when q.kind = 'no' or (q.kind = 'near' and (r.phase = 'show' or (member and p_pid in (q.player_id, r.drawer)))) then q.body end) order by q.id), '[]')
        from (select * from wv_s_guesses where room_code = p_code and turn_no = r.turn_no order by id desc limit 60) q) else '[]'::jsonb end,
    'history', r.history, 'ink_v', r.ink_v,
    'ink', case when not calm and (p_k is distinct from k or p_v is distinct from r.ink_v) then r.ink end,
    'h2h', case when calm and member then (select coalesce(jsonb_agg(jsonb_build_object('name', p.name, 'w', x.w, 'l', x.l, 't', x.t) order by p.name), '[]')
      from wv_record(p_pid) x join wv_players p on p.id = x.opp where x.game = 'sketch' and exists (select 1 from wv_s_members m where m.room_code = p_code and m.player_id = x.opp)) end,
    'totals', case when calm and member then wv_s_totals(p_pid) end);
end $$;

-- ---------- what the browser calls ----------
create or replace function public.wv_s_create(p_secret uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare pid uuid := wv_me(p_secret); v_code text; alphabet text := 'BCDFGHJKLMNPQRSTVWXZ';
begin
  loop
    select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '') into v_code from generate_series(1, 5);
    exit when wv_find_room(v_code) is null;
  end loop;
  insert into wv_s_rooms(code, host) values (v_code, pid);
  insert into wv_s_members(room_code, player_id) values (v_code, pid);
  return wv_s_json(pid, v_code);
end $$;

create or replace function public.wv_s_state(p_secret uuid, p_code text, p_k int default null, p_v int default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare pid uuid; v text := upper(btrim(p_code));
begin
  if p_secret is not null then pid := wv_me(p_secret); end if;
  perform 1 from wv_s_rooms where code = v for update;
  if not found then raise exception 'room not found'; end if;
  if pid is not null then update wv_s_members set seen = now() where room_code = v and player_id = pid; end if;
  perform wv_s_tick(v);
  return wv_s_json(pid, v, p_k, p_v);
end $$;

create or replace function public.wv_s_join(p_secret uuid, p_code text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare pid uuid := wv_me(p_secret); v text := upper(btrim(p_code));
begin
  perform 1 from wv_s_rooms where code = v for update;
  if not found then raise exception 'room not found'; end if;
  if not exists (select 1 from wv_s_members where room_code = v and player_id = pid) then
    if (select count(*) from wv_s_members where room_code = v) >= 8 then raise exception 'room full'; end if;
    insert into wv_s_members(room_code, player_id) values (v, pid);
  end if;
  return wv_s_state(p_secret, v);
end $$;

-- Starts a match with everyone who is here. p_match guards against two people pressing it.
create or replace function public.wv_s_start(p_secret uuid, p_code text, p_match int)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare pid uuid := wv_me(p_secret); r wv_s_rooms; ids uuid[]; n int;
begin
  select * into r from wv_s_rooms where code = p_code for update;
  if not found then raise exception 'room not found'; end if;
  update wv_s_members set seen = now() where room_code = p_code and player_id = pid;
  if not found then raise exception 'not in room'; end if;
  if r.match_no = p_match and r.phase in ('lobby', 'over') then
    select array_agg(player_id order by random()) into ids from wv_s_members where room_code = p_code and seen > now() - interval '40 seconds';
    n := cardinality(ids);
    if n < 2 then raise exception 'no rival yet'; end if;
    delete from wv_s_guesses where room_code = p_code; delete from wv_s_art where room_code = p_code;
    update wv_s_members set score = 0 where room_code = p_code;
    update wv_s_rooms set match_no = match_no + 1, roster = ids, turns = n * case when n = 2 then 3 when n <= 4 then 2 else 1 end, history = '[]' where code = p_code;
    perform wv_s_begin(p_code, 1);
  end if;
  return wv_s_json(pid, p_code);
end $$;

create or replace function public.wv_s_pick(p_secret uuid, p_code text, p_k int, p_i int)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare pid uuid := wv_me(p_secret); r wv_s_rooms;
begin
  select * into r from wv_s_rooms where code = p_code for update;
  if not found then raise exception 'room not found'; end if;
  if r.phase = 'pick' and r.drawer = pid and r.match_no * 100 + r.turn_no = p_k and p_i between 0 and 2 then perform wv_s_pick_word(p_code, p_i + 1); end if;
  return wv_s_json(pid, p_code);
end $$;

create or replace function public.wv_s_guess(p_secret uuid, p_code text, p_k int, p_text text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare pid uuid := wv_me(p_secret); r wv_s_rooms; kd text; body text := left(btrim(regexp_replace(p_text, '\s+', ' ', 'g')), 40); el int; p int := 0;
begin
  select * into r from wv_s_rooms where code = p_code for update;
  if not found then raise exception 'room not found'; end if;
  if pid <> all(r.roster) or pid = r.drawer then raise exception 'You are not guessing this turn'; end if;
  if r.phase <> 'draw' or r.match_no * 100 + r.turn_no <> p_k or now() >= r.deadline then return wv_s_state(p_secret, p_code); end if;
  if wv_s_norm(body) = '' then raise exception 'Type a guess first'; end if;
  if (select count(*) from wv_s_guesses where room_code = p_code and turn_no = r.turn_no and player_id = pid) >= 80 then raise exception 'That is plenty of guesses for one drawing'; end if;
  if not exists (select 1 from wv_s_guesses where room_code = p_code and turn_no = r.turn_no and player_id = pid and kind = 'yes') then
    kd := wv_s_judge(body, r.word); el := round(extract(epoch from now() - r.started) * 1000);
    if kd = 'yes' then p := 50 + round(50 * greatest(0, 80000 - el) / 80000.0) + 10 * r.level; end if;
    insert into wv_s_guesses(room_code, turn_no, player_id, kind, body, pts, ms) values (p_code, r.turn_no, pid, kd, body, p, el);
    if p > 0 then update wv_s_members set score = score + p where room_code = p_code and player_id = pid; end if;
  end if;
  return wv_s_state(p_secret, p_code);
end $$;

-- Saves the drawing: keep the first p_n strokes, then add p_ops. Undo and clear are the same call with fewer strokes kept.
create or replace function public.wv_s_ink(p_secret uuid, p_code text, p_k int, p_n int, p_ops jsonb, p_v int)
returns int language plpgsql security definer set search_path to 'public' as $$
declare pid uuid := wv_me(p_secret); r wv_s_rooms; res jsonb;
begin
  select * into r from wv_s_rooms where code = p_code for update;
  if not found then raise exception 'room not found'; end if;
  if r.phase <> 'draw' or r.drawer <> pid or r.match_no * 100 + r.turn_no <> p_k or p_v <= r.ink_v then return r.ink_v; end if;
  if jsonb_typeof(p_ops) is distinct from 'array' or p_n is null or p_n < 0 or p_n > jsonb_array_length(r.ink) or octet_length(p_ops::text) > 200000 then raise exception 'bad drawing'; end if;
  if exists (select 1 from jsonb_array_elements(p_ops) o where jsonb_typeof(o) <> 'array' or o::text !~ '^\[\d{1,2}, [0-3](, \d{1,4}, \d{1,4})+\]$') then raise exception 'bad drawing'; end if;
  select coalesce(jsonb_agg(e order by o), '[]') || p_ops into res from jsonb_array_elements(r.ink) with ordinality t(e, o) where o <= p_n;
  if jsonb_array_length(res) > 800 or octet_length(res::text) > 600000 then raise exception 'That drawing is full. Undo or clear to keep going'; end if;
  update wv_s_rooms set ink = res, ink_v = p_v where code = p_code;
  update wv_s_members set seen = now() where room_code = p_code and player_id = pid;
  return p_v;
end $$;

-- Gives up on a match that is stuck waiting for people. Nothing is recorded.
create or replace function public.wv_s_stop(p_secret uuid, p_code text, p_match int)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare pid uuid := wv_me(p_secret);
begin
  update wv_s_rooms set phase = 'lobby', turn_no = 0, turns = 0, roster = '{}', history = '[]', updated_at = now()
  where code = p_code and match_no = p_match and phase = 'wait' and pid = any(roster);
  return wv_s_json(pid, p_code);
end $$;

-- Every drawing from the match, once it is over.
create or replace function public.wv_s_gallery(p_code text, p_match int)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(jsonb_build_object('t', a.turn_no, 'd', a.drawer, 'w', a.word, 'ink', a.ink) order by a.turn_no), '[]')
  from wv_s_art a join wv_s_rooms r on r.code = a.room_code where r.code = p_code and r.match_no = p_match and r.phase = 'over'
$$;

-- ---------- records shared with the other games: these replace the versions in boards.sql ----------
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
  union all
  select 'sketch', b.player_id, count(*) filter (where a.score > b.score), count(*) filter (where a.score < b.score),
    count(*) filter (where a.score = b.score), max(a.finished_at)
  from wv_s_results a join wv_s_results b on b.room_code = a.room_code and b.match_no = a.match_no and b.player_id <> a.player_id
  where a.player_id = p_pid group by b.player_id
$$;

create or replace function public.wv_find_room(p_code text)
returns text language sql stable security definer set search_path to 'public' as $$
  select coalesce((select game from wv_b_rooms where code = upper(btrim(p_code))), (select 'words' from wv_rooms where code = upper(btrim(p_code))),
    (select 'sketch' from wv_s_rooms where code = upper(btrim(p_code))))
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
        union all
        select m.room_code, 'sketch', string_agg(p.name, ', '), null, m.seen
        from wv_s_members m join wv_s_members o on o.room_code = m.room_code and o.player_id <> pid join wv_players p on p.id = o.player_id
        where m.player_id = pid and m.seen > now() - interval '2 days' group by m.room_code, m.seen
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
    'sketch', wv_s_totals(pid),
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
        union all
        select 'sketch', p.name, case when a.score > b.score then 'w' when a.score < b.score then 'l' else 't' end, a.score::text, b.score::text, 'played', a.detail, a.finished_at
        from wv_s_results a join wv_s_results b on b.room_code = a.room_code and b.match_no = a.match_no and b.player_id <> a.player_id
        join wv_players p on p.id = b.player_id where a.player_id = pid
      ) u order by at desc limit 15) q), '[]'::jsonb));
end $$;

revoke execute on function public.wv_s_norm(text), public.wv_s_judge(text,text), public.wv_s_mask(text,int[],float), public.wv_s_online(text,uuid[]),
  public.wv_s_begin(text,int), public.wv_s_pick_word(text,int), public.wv_s_end_turn(text), public.wv_s_finish(text), public.wv_s_tick(text),
  public.wv_s_totals(uuid), public.wv_s_json(uuid,text,int,int) from public, anon, authenticated;
grant execute on function public.wv_s_create(uuid), public.wv_s_state(uuid,text,int,int), public.wv_s_join(uuid,text), public.wv_s_start(uuid,text,int),
  public.wv_s_pick(uuid,text,int,int), public.wv_s_guess(uuid,text,int,text), public.wv_s_ink(uuid,text,int,int,jsonb,int), public.wv_s_stop(uuid,text,int),
  public.wv_s_gallery(text,int) to anon, authenticated;
