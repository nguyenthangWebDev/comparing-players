-- Chuẩn hóa: mỗi thực thể (quốc gia, đội, giải, nguồn dữ liệu, mã ngoài) lưu MỘT lần; dòng thống kê
-- chỉ giữ khóa tham chiếu và con số. Dữ liệu của cấu trúc cũ (0001/0002) được chuyển sang rồi xóa bảng cũ.

-- ===== Cất bảng cũ sang tên khác (đổi cả tên index/sequence trùng tên với bảng mới) =====
alter table players rename to old_players;
alter index players_pkey rename to old_players_pkey;
alter table season_rows rename to old_season_rows;
alter table source_revisions rename to old_source_revisions;
alter table update_log rename to old_update_log;

-- ===== Bảng tra cứu (thêm giá trị mới = thêm dòng, không cần đổi cấu trúc) =====
create table positions (code text primary key);
insert into positions (code) values ('GK'),('CB'),('FB'),('DM'),('CM'),('AM'),('W'),('FW'),('ST');

create table competition_types (
  code       text primary key,
  team_kind  text not null check (team_kind in ('club','national'))
);
insert into competition_types (code, team_kind) values
  ('league','club'),('domestic_cup','club'),('league_cup','club'),('super_cup','club'),('continental','club'),
  ('club_world','club'),('club_friendly','club'),
  ('intl_tournament','national'),('intl_qualifier','national'),('intl_friendly','national'),('intl_mixed','national');

-- ISO 3166-1 alpha-2, hoặc mã vùng cho đội tuyển không phải quốc gia ISO (GB-ENG, GB-SCT…)
create table countries (code text primary key check (code ~ '^[A-Z]{2}(-[A-Z]{3})?$'));

-- Nhà cung cấp dữ liệu. code trùng với khóa trong externalIds của cầu thủ.
create table sources (
  code      text primary key check (code ~ '^[a-zA-Z][a-zA-Z0-9-]*$'),
  name      text not null,
  license   text,
  homepage  text
);
insert into sources (code, name, license, homepage) values
  ('wikipedia', 'Wikipedia', 'CC BY-SA 4.0', 'https://en.wikipedia.org'),
  ('apiFootball', 'API-Football', null, 'https://www.api-football.com'),
  ('demo', 'Demo data', null, null),
  ('manual', 'Manual entry', null, null);

-- ===== Thực thể =====
create table teams (
  id              bigint generated always as identity primary key,
  kind            text not null check (kind in ('club','national')),
  -- CLB: tên hiển thị; đội tuyển: mã quốc gia (tên theo ngôn ngữ do web dịch)
  name            text not null,
  country_code    text references countries(code),
  is_reserve      boolean not null default false,   -- đội B / đội trẻ (Barcelona B, Castilla…)
  parent_team_id  bigint references teams(id),      -- đội B → đội chính (điền dần)
  unique (kind, name),
  check (kind = 'club' or (country_code is not null and name = country_code))
);
create table team_external_ids (
  team_id      bigint not null references teams(id) on delete cascade,
  source_code  text not null references sources(code),
  external_id  text not null,
  primary key (team_id, source_code),
  unique (source_code, external_id)
);

create table competitions (
  id            bigint generated always as identity primary key,
  type          text not null references competition_types(code),
  name          text not null,
  country_code  text references countries(code),
  unique (type, name)
);

create table players (
  id               bigint generated always as identity primary key,
  slug             text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name             text not null,
  full_name        text not null,
  birth_date       date not null,
  nationality      text not null references countries(code),
  position         text not null references positions(code),
  foot             text check (foot in ('left','right','both')),
  current_team_id  bigint references teams(id),
  -- retired: không tự động hỏi nguồn bên ngoài nữa (chỉ khi chạy với --force)
  status           text not null default 'active' check (status in ('active','retired')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index players_current_team on players (current_team_id);
create index players_nationality on players (nationality);

-- Mã của cầu thủ ở từng nhà cung cấp: tra "cầu thủ nào có mã API-Football 154" bằng index
create table player_external_ids (
  player_id    bigint not null references players(id) on delete cascade,
  source_code  text not null references sources(code),
  external_id  text not null,
  is_number    boolean not null default false,       -- giữ đúng kiểu khi xuất JSON
  primary key (player_id, source_code),
  unique (source_code, external_id)
);

-- Nguồn chính của dữ liệu cầu thủ (bộ số liệu nào được hiển thị)
create table player_sources (
  player_id    bigint primary key references players(id) on delete cascade,
  source_code  text not null references sources(code),
  kind         text not null check (kind in ('demo','manual','import')),
  note         text,
  url          text,
  as_of        date not null
);

-- Thống kê: chỉ khóa + con số. Mỗi nguồn có bộ dòng riêng → nhiều nguồn cùng tồn tại để đối chiếu.
create table player_season_stats (
  id               bigint generated always as identity primary key,
  player_id        bigint not null references players(id) on delete cascade,
  source_code      text not null references sources(code),
  sort_order       integer not null,
  season_start     smallint not null check (season_start between 1850 and 2200),
  season_end       smallint not null,
  team_id          bigint not null references teams(id),
  competition_id   bigint not null references competitions(id),
  apps             integer not null check (apps >= 0),
  goals            integer not null check (goals >= 0),
  -- NULL = nguồn không có (không phải 0)
  starts           integer check (starts >= 0 and starts <= apps),
  minutes          integer check (minutes >= 0),
  assists          integer check (assists >= 0),
  penalty_goals    integer check (penalty_goals >= 0),
  free_kick_goals  integer check (free_kick_goals >= 0),
  hat_tricks       integer check (hat_tricks >= 0),
  xg               double precision check (xg >= 0),
  xa               double precision check (xa >= 0),
  unique (player_id, source_code, sort_order),
  check (season_end in (season_start, season_start + 1)),
  check (coalesce(penalty_goals, 0) + coalesce(free_kick_goals, 0) <= goals)
);
create index pss_player_source on player_season_stats (player_id, source_code);
create index pss_team on player_season_stats (team_id);
create index pss_competition on player_season_stats (competition_id);
create index pss_season on player_season_stats (season_start);

-- Loại giải phải khớp loại đội (giải intl_* chỉ cho đội tuyển) — ràng buộc giữa hai bảng nên dùng trigger
create function pss_check_kind() returns trigger language plpgsql as $$
begin
  if (select t.kind from teams t where t.id = new.team_id) is distinct from
     (select ct.team_kind from competitions c join competition_types ct on ct.code = c.type where c.id = new.competition_id) then
    raise exception 'loại giải không khớp loại đội (team %, competition %)', new.team_id, new.competition_id;
  end if;
  return new;
end $$;
create trigger pss_check_kind before insert or update on player_season_stats
  for each row execute function pss_check_kind();

-- Phiên bản trang nguồn đã nhập
create table source_pages (
  source_code     text not null references sources(code),
  page            text not null,
  player_id       bigint references players(id) on delete set null,
  resolved_title  text,
  revision_id     bigint,
  revision_at     timestamptz,
  checked_at      timestamptz not null default now(),
  primary key (source_code, page)
);

-- Nhật ký thay đổi
create table change_log (
  id           bigint generated always as identity primary key,
  at           timestamptz not null default now(),
  player_id    bigint not null references players(id) on delete cascade,
  actor        text not null,                        -- tác vụ đã ghi: 'wikipedia', 'seed-json', 'manual'…
  source_code  text references sources(code),        -- bộ số liệu bị thay đổi
  action       text not null check (action in ('insert','update','status')),
  summary      jsonb not null
);
create index change_log_player on change_log (player_id, at desc);

-- Dạng phẳng như file JSON, để đọc ra (web, xuất file, báo cáo)
create view player_season_rows as
select s.player_id, s.source_code, s.sort_order,
       case when s.season_start = s.season_end then s.season_start::text
            else s.season_start::text || '-' || s.season_end::text end as season,
       s.season_start, s.season_end,
       t.id as team_id, t.name as team, t.kind as team_type, t.is_reserve as reserve,
       c.id as competition_id, c.type as competition_type, c.name as competition,
       s.apps, s.goals, s.starts, s.minutes, s.assists, s.penalty_goals, s.free_kick_goals, s.hat_tricks, s.xg, s.xa
from player_season_stats s
join teams t on t.id = s.team_id
join competitions c on c.id = s.competition_id;

-- ===== Chuyển dữ liệu từ cấu trúc cũ =====
insert into countries (code)
  select nationality from old_players
  union select team from old_season_rows where team_type = 'national';

insert into sources (code, name)
  select distinct e.key, e.key from old_players p, jsonb_each(p.external_ids) e
  on conflict (code) do nothing;

insert into teams (kind, name, country_code, is_reserve)
  select team_type, team, case when team_type = 'national' then team end, bool_or(reserve)
  from old_season_rows group by team_type, team;
insert into teams (kind, name)
  select distinct 'club', current_team from old_players where current_team <> ''
  on conflict (kind, name) do nothing;

insert into competitions (type, name)
  select distinct competition_type, competition from old_season_rows;

insert into players (slug, name, full_name, birth_date, nationality, position, foot, current_team_id, status, created_at, updated_at)
  select o.slug, o.name, o.full_name, o.birth_date, o.nationality, o.position, o.foot, t.id, o.status, o.created_at, o.updated_at
  from old_players o left join teams t on t.kind = 'club' and t.name = o.current_team;

insert into player_external_ids (player_id, source_code, external_id, is_number)
  select p.id, e.key, e.value #>> '{}', jsonb_typeof(e.value) = 'number'
  from old_players o join players p using (slug), jsonb_each(o.external_ids) e;

-- Nguồn chính: giống hàm providerOf() trong db/repo.ts
insert into player_sources (player_id, source_code, kind, note, url, as_of)
  select p.id,
         case when o.data_source->>'url' like '%wikipedia.org%' then 'wikipedia'
              when o.external_ids ? 'apiFootball' then 'apiFootball'
              when o.data_source->>'type' = 'demo' then 'demo'
              else 'manual' end,
         o.data_source->>'type', o.data_source->>'note', o.data_source->>'url', (o.data_source->>'updatedAt')::date
  from old_players o join players p using (slug);

insert into player_season_stats (player_id, source_code, sort_order, season_start, season_end, team_id, competition_id,
    apps, goals, starts, minutes, assists, penalty_goals, free_kick_goals, hat_tricks, xg, xa)
  select p.id, ps.source_code, r.ord, substr(r.season, 1, 4)::smallint,
         coalesce(nullif(substr(r.season, 6, 4), ''), substr(r.season, 1, 4))::smallint,
         t.id, c.id, r.apps, r.goals, r.starts, r.minutes, r.assists, r.penalty_goals, r.free_kick_goals, r.hat_tricks, r.xg, r.xa
  from old_season_rows r
  join players p on p.slug = r.player_slug
  join player_sources ps on ps.player_id = p.id
  join teams t on t.kind = r.team_type and t.name = r.team
  join competitions c on c.type = r.competition_type and c.name = r.competition;

insert into source_pages (source_code, page, player_id, resolved_title, revision_id, revision_at, checked_at)
  select r.source, r.page, p.id, r.resolved_title, r.revision_id, r.revision_at, r.checked_at
  from old_source_revisions r left join players p on p.slug = r.player_slug
  where r.source in (select code from sources);

insert into change_log (at, player_id, actor, action, summary)
  select l.at, p.id, l.source, l.action, l.summary
  from old_update_log l join players p on p.slug = l.player_slug
  order by l.id;

drop table old_update_log, old_source_revisions, old_season_rows, old_players;
