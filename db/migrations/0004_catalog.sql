-- Danh mục lấy từ API-Football (lớp "staging"): giải, đội, cầu thủ và số liệu mùa ĐÚNG NHƯ NGUỒN TRẢ VỀ.
-- Bảng af_* không hiển thị trực tiếp trên web. Chúng dùng để:
--   - tra mã cầu thủ/đội mà không tốn request,
--   - ghép số liệu bổ sung (kiến tạo, số phút) vào cầu thủ đã có,
--   - chọn cầu thủ mới để nhập.
-- Mã (id) là mã của API-Football, không đổi giữa các mùa.

create table af_leagues (
  id          int primary key,
  name        text not null,
  type        text,
  country     text,
  fetched_at  timestamptz not null default now()
);

create table af_teams (
  id          int primary key,
  name        text not null,
  code        text,
  country     text,
  national    boolean not null default false,
  founded     int,
  venue       text,
  fetched_at  timestamptz not null default now()
);

create table af_league_teams (
  league_id  int not null references af_leagues,
  season     smallint not null,
  team_id    int not null references af_teams,
  primary key (league_id, season, team_id)
);

create table af_players (
  id           int primary key,
  name         text not null,
  firstname    text,
  lastname     text,
  birth_date   date,
  nationality  text,
  height_cm    smallint,
  fetched_at   timestamptz not null default now()
);
create index af_players_birth on af_players (birth_date);

-- Một dòng = cầu thủ × mùa (năm bắt đầu theo API) × đội × giải. Số thiếu để null, không ghi 0.
create table af_player_stats (
  player_id      int not null references af_players on delete cascade,
  season         smallint not null,
  team_id        int not null references af_teams,
  league_id      int not null references af_leagues,
  position       text,
  apps           int,
  starts         int,
  minutes        int,
  goals          int,
  assists        int,
  penalty_goals  int,
  rating         numeric(5, 3),
  primary key (player_id, season, team_id, league_id)
);
create index af_stats_team on af_player_stats (team_id, season);

-- Việc đã xong của trình thu thập (để chạy tiếp hôm sau, không tốn lại quota).
create table af_jobs (
  key       text primary key,
  done_at   timestamptz not null default now(),
  rows      int not null default 0
);
