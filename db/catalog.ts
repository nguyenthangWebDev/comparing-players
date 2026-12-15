/**
 * Danh mục API-Football trong CSDL (bảng af_*, migration 0004): lưu nguyên dạng nguồn trả về,
 * để tra mã và dựng lại số liệu mà không tốn thêm request.
 */
import type { Db } from './client';

const J = (v: unknown) => JSON.stringify(v);
const int = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : typeof v === 'string' && /^\d+/.test(v) ? parseInt(v, 10) : null);

// ---------- việc đã xong ----------

export async function jobDone(db: Db, key: string): Promise<boolean> {
  return (await db.query('select 1 from af_jobs where key = $1', [key])).length > 0;
}

export async function markJob(db: Db, key: string, rows: number): Promise<void> {
  await db.query(`insert into af_jobs (key, rows) values ($1, $2) on conflict (key) do update set rows = excluded.rows, done_at = now()`, [key, rows]);
}

// ---------- ghi ----------

interface LeagueIn { id: number; name?: string | null; type?: string | null; country?: string | null }

/** Giải chưa biết tên (vd. /teams?league= không trả tên giải) → tên tạm, sẽ được thay khi có tên thật. */
async function upsertLeagues(db: Db, leagues: LeagueIn[]) {
  const uniq = [...new Map(leagues.map((l) => [l.id, l])).values()].map((l) => ({
    id: l.id, name: l.name ?? null, type: l.type ?? null, country: l.country ?? null,
  }));
  if (!uniq.length) return;
  await db.query(
    `insert into af_leagues (id, name, type, country)
     select x.id, coalesce(x.name, 'league ' || x.id), x.type, x.country
     from jsonb_to_recordset($1::text::jsonb) as x(id int, name text, type text, country text)
     on conflict (id) do update set
       name = excluded.name,
       type = coalesce(excluded.type, af_leagues.type),
       country = coalesce(excluded.country, af_leagues.country),
       fetched_at = now()
     where excluded.name not like 'league %' or af_leagues.name like 'league %'`,
    [J(uniq)]);
}

interface TeamIn { id: number; name: string; code?: string | null; country?: string | null; national?: boolean | null; founded?: number | null; venue?: string | null }

/** Thông tin đầy đủ (từ /teams) ghi đè; thông tin sơ sài (đội trong /players) không xóa cái đã có. */
async function upsertTeams(db: Db, teams: TeamIn[]) {
  const uniq = [...new Map(teams.map((t) => [t.id, t])).values()].map((t) => ({
    id: t.id, name: t.name, code: t.code ?? null, country: t.country ?? null,
    national: t.national ?? null, founded: t.founded ?? null, venue: t.venue ?? null,
  }));
  if (!uniq.length) return;
  await db.query(
    `insert into af_teams (id, name, code, country, national, founded, venue)
     select x.id, x.name, x.code, x.country, coalesce(x.national, false), x.founded, x.venue
     from jsonb_to_recordset($1::text::jsonb) as x(id int, name text, code text, country text, national boolean, founded int, venue text)
     on conflict (id) do update set
       name = excluded.name,
       code = coalesce(excluded.code, af_teams.code),
       country = coalesce(excluded.country, af_teams.country),
       national = case when $2 then excluded.national else af_teams.national end,
       founded = coalesce(excluded.founded, af_teams.founded),
       venue = coalesce(excluded.venue, af_teams.venue),
       fetched_at = now()`,
    [J(uniq), uniq.every((t) => t.national !== null)]);
}

/** Phản hồi /teams?league=&season= → af_teams + af_league_teams. Trả số đội. */
export async function storeLeagueTeams(db: Db, league: LeagueIn, season: number, response: any[]): Promise<number> {
  await db.transaction(async (tx) => {
    await upsertLeagues(tx, [league]);
    await upsertTeams(tx, response.map((r) => ({
      id: r.team.id, name: r.team.name, code: r.team.code, country: r.team.country,
      national: !!r.team.national, founded: r.team.founded, venue: r.venue?.name,
    })));
    await tx.query(
      `insert into af_league_teams (league_id, season, team_id)
       select $1, $2, t.id from jsonb_array_elements_text($3::text::jsonb) e(v) join af_teams t on t.id = e.v::int
       on conflict do nothing`,
      [league.id, season, J(response.map((r) => r.team.id))]);
  });
  return response.length;
}

/**
 * Phản hồi /players (theo id+mùa hoặc theo đội+mùa) → af_players + af_player_stats.
 * API đôi khi tách một giải thành nhiều phần tử (vd. đổi số áo) → cộng lại.
 * Trả số dòng thống kê.
 */
export async function storePlayers(db: Db, response: any[]): Promise<number> {
  const players = response.map(({ player: p }) => ({
    id: p.id, name: p.name, firstname: p.firstname ?? null, lastname: p.lastname ?? null,
    birth_date: /^\d{4}-\d{2}-\d{2}$/.test(p.birth?.date ?? '') ? p.birth.date : null,
    nationality: p.nationality ?? null, height_cm: int(p.height),
  }));
  const stats = new Map<string, Record<string, any>>();
  const leagues: LeagueIn[] = [];
  const teams: TeamIn[] = [];
  for (const { player: p, statistics } of response) {
    for (const s of statistics ?? []) {
      if (!s.team?.id || !s.league?.id || s.league.season == null) continue;
      leagues.push({ id: s.league.id, name: s.league.name, country: s.league.country });
      teams.push({ id: s.team.id, name: s.team.name });
      const key = `${p.id}|${s.league.season}|${s.team.id}|${s.league.id}`;
      const row = {
        player_id: p.id, season: Number(s.league.season), team_id: s.team.id, league_id: s.league.id,
        position: s.games?.position ?? null,
        apps: int(s.games?.appearences ?? s.games?.appearances), starts: int(s.games?.lineups), minutes: int(s.games?.minutes),
        goals: int(s.goals?.total), assists: int(s.goals?.assists), penalty_goals: int(s.penalty?.scored),
        rating: s.games?.rating ? Number(s.games.rating) : null,
      };
      const prev = stats.get(key);
      if (!prev) stats.set(key, row);
      else for (const k of ['apps', 'starts', 'minutes', 'goals', 'assists', 'penalty_goals'] as const) {
        prev[k] = prev[k] === null && row[k] === null ? null : (prev[k] ?? 0) + (row[k] ?? 0);
      }
    }
  }
  await db.transaction(async (tx) => {
    await upsertLeagues(tx, leagues);
    await upsertTeams(tx, teams);
    await tx.query(
      `insert into af_players (id, name, firstname, lastname, birth_date, nationality, height_cm)
       select x.id, x.name, x.firstname, x.lastname, x.birth_date, x.nationality, x.height_cm
       from jsonb_to_recordset($1::text::jsonb) as x(id int, name text, firstname text, lastname text, birth_date date, nationality text, height_cm smallint)
       on conflict (id) do update set name = excluded.name, firstname = excluded.firstname, lastname = excluded.lastname,
         birth_date = coalesce(excluded.birth_date, af_players.birth_date), nationality = coalesce(excluded.nationality, af_players.nationality),
         height_cm = coalesce(excluded.height_cm, af_players.height_cm), fetched_at = now()`,
      [J([...new Map(players.map((p) => [p.id, p])).values()])]);
    await tx.query(
      `insert into af_player_stats (player_id, season, team_id, league_id, position, apps, starts, minutes, goals, assists, penalty_goals, rating)
       select x.player_id, x.season, x.team_id, x.league_id, x.position, x.apps, x.starts, x.minutes, x.goals, x.assists, x.penalty_goals, x.rating
       from jsonb_to_recordset($1::text::jsonb) as x(player_id int, season smallint, team_id int, league_id int, position text,
         apps int, starts int, minutes int, goals int, assists int, penalty_goals int, rating numeric)
       on conflict (player_id, season, team_id, league_id) do update set position = excluded.position, apps = excluded.apps,
         starts = excluded.starts, minutes = excluded.minutes, goals = excluded.goals, assists = excluded.assists,
         penalty_goals = excluded.penalty_goals, rating = excluded.rating`,
      [J([...stats.values()])]);
  });
  return stats.size;
}

// ---------- đọc ----------

export interface CatalogPlayer { id: number; name: string; firstname: string | null; lastname: string | null; birthDate: string | null; nationality: string | null }

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Tìm trong danh mục: cùng ngày sinh và có chung ít nhất một chữ trong tên. Chỉ trả khi đúng một người. */
export async function findCatalogPlayer(db: Db, q: { birthDate: string; names: string[] }): Promise<CatalogPlayer | null> {
  const rows = await db.query<{ id: number; name: string; firstname: string | null; lastname: string | null; birth_date: string | null; nationality: string | null }>(
    `select id, name, firstname, lastname, birth_date::text as birth_date, nationality from af_players where birth_date = $1`, [q.birthDate]);
  const words = new Set(q.names.flatMap((n) => fold(n).split(/[^a-z]+/)).filter((w) => w.length >= 3));
  const hits = rows.filter((r) => fold(`${r.name} ${r.firstname ?? ''} ${r.lastname ?? ''}`).split(/[^a-z]+/).some((w) => words.has(w)));
  if (hits.length !== 1) return null;
  const h = hits[0];
  return { id: Number(h.id), name: h.name, firstname: h.firstname, lastname: h.lastname, birthDate: h.birth_date, nationality: h.nationality };
}

/** Tìm theo tên (không tốn request). */
export async function searchCatalog(db: Db, text: string, limit = 30) {
  return db.query<{ id: number; name: string; birth_date: string | null; nationality: string | null; team: string | null; season: number | null }>(
    `select p.id, p.name, p.birth_date::text as birth_date, p.nationality,
            (select t.name from af_player_stats s join af_teams t on t.id = s.team_id where s.player_id = p.id and not t.national
             order by s.season desc, s.apps desc nulls last limit 1) as team,
            (select max(season) from af_player_stats s where s.player_id = p.id) as season
     from af_players p
     where lower(p.name || ' ' || coalesce(p.firstname, '') || ' ' || coalesce(p.lastname, '')) like '%' || lower($1) || '%'
     order by p.name limit $2`, [text, limit]);
}

/**
 * Dựng lại phần tử statistics[] giống phản hồi /players của API (để dùng chung hàm ánh xạ).
 */
export async function catalogStatistics(db: Db, playerId: number, seasons: number[]): Promise<any[]> {
  const rows = await db.query<Record<string, any>>(
    `select s.*, t.name as team_name, t.national as team_national, l.name as league_name, l.type as league_type, l.country as league_country
     from af_player_stats s join af_teams t on t.id = s.team_id join af_leagues l on l.id = s.league_id
     where s.player_id = $1 and s.season = any($2::int[]) order by s.season, s.league_id`, [playerId, `{${seasons.join(',')}}`]);
  return rows.map((r) => ({
    team: { id: Number(r.team_id), name: r.team_name, national: !!r.team_national },
    league: { id: Number(r.league_id), name: r.league_name, type: r.league_type, country: r.league_country, season: Number(r.season) },
    games: { appearences: r.apps, lineups: r.starts, minutes: r.minutes, position: r.position },
    goals: { total: r.goals, assists: r.assists },
    penalty: { scored: r.penalty_goals },
  }));
}

export async function catalogCounts(db: Db) {
  const [c] = await db.query<Record<string, string | number>>(
    `select (select count(*) from af_leagues) as leagues, (select count(*) from af_teams) as teams,
            (select count(*) from af_players) as players, (select count(*) from af_player_stats) as stats,
            (select count(*) from af_jobs) as jobs`);
  return Object.fromEntries(Object.entries(c).map(([k, v]) => [k, Number(v)]));
}
