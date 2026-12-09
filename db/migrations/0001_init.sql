-- Cấu trúc CSDL chính của dự án. SQL Postgres chuẩn: chạy giống nhau trên PGlite (local/test),
-- Postgres cài máy, Supabase hay Neon.

-- Cầu thủ
create table players (
  slug          text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name          text not null,
  full_name     text not null,
  birth_date    date not null,
  nationality   text not null check (nationality ~ '^[A-Z]{2}(-[A-Z]{3})?$'),
  position      text not null check (position in ('GK','CB','FB','DM','CM','AM','W','FW','ST')),
  foot          text check (foot in ('left','right','both')),
  current_team  text not null default '',
  external_ids  jsonb not null default '{}'::jsonb,
  -- { type, note?, url?, updatedAt }
  data_source   jsonb not null,
  -- retired: không tự động hỏi nguồn bên ngoài nữa (chỉ khi chạy với --force)
  status        text not null default 'active' check (status in ('active','retired')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- Thống kê theo mùa / đội / giải. Thiếu số liệu = NULL (không phải 0).
create table season_rows (
  player_slug      text not null references players(slug) on delete cascade,
  ord              integer not null,            -- giữ đúng thứ tự như nguồn
  season           text not null check (season ~ '^\d{4}(-\d{4})?$'),
  team             text not null,
  team_type        text not null check (team_type in ('club','national')),
  competition_type text not null,
  competition      text not null,
  apps             integer not null check (apps >= 0),
  goals            integer not null check (goals >= 0),
  starts           integer check (starts >= 0),
  minutes          integer check (minutes >= 0),
  assists          integer check (assists >= 0),
  penalty_goals    integer check (penalty_goals >= 0),
  free_kick_goals  integer check (free_kick_goals >= 0),
  hat_tricks       integer check (hat_tricks >= 0),
  xg               double precision check (xg >= 0),
  xa               double precision check (xa >= 0),
  reserve          boolean not null default false,
  primary key (player_slug, ord),
  check ((competition_type like 'intl%') = (team_type = 'national'))
);
create index season_rows_player on season_rows (player_slug);

-- Phiên bản trang nguồn đã nhập: nguồn chưa đổi thì không tải lại.
create table source_revisions (
  source       text not null,                   -- 'wikipedia', 'api-football', …
  page         text not null,                   -- tên trang / mã ở nguồn
  player_slug  text references players(slug) on delete set null,
  revision_id  bigint,
  revision_at  timestamptz,
  checked_at   timestamptz not null default now(),
  primary key (source, page)
);

-- Nhật ký mỗi lần dữ liệu một cầu thủ thay đổi: số cũ → số mới, từ nguồn nào.
create table update_log (
  id           bigserial primary key,
  at           timestamptz not null default now(),
  player_slug  text not null,
  source       text not null,
  action       text not null check (action in ('insert','update','status')),
  summary      jsonb not null
);
create index update_log_player on update_log (player_slug, at desc);
