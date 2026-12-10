/**
 * Khai thác API-Football vào CSDL, theo ngân sách request (gói Free: 100/ngày):
 *
 *   harvest  — danh mục: các đội của từng giải, rồi toàn bộ cầu thủ của từng đội (kèm số liệu mùa).
 *              Việc đã xong được ghi ở af_jobs → hôm sau chạy tiếp từ chỗ dừng.
 *   enrich   — với cầu thủ đã có (nguồn chính Wikipedia): tìm mã API, lấy các mùa 2022–2024, ghép
 *              kiến tạo / số phút / đá chính / bàn phạt đền vào các dòng khớp (db/overlay.ts).
 *
 * Hết ngân sách (QuotaError) không phải lỗi: dừng êm, báo đã làm tới đâu.
 */
import type { Db } from '../../../db/client';
import { catalogStatistics, findCatalogPlayer, jobDone, markJob, storeLeagueTeams, storePlayers } from '../../../db/catalog';
import { teamMatcher } from '../../../db/overlay';
import { providerOf, saveSupplement } from '../../../db/repo';
import type { Player, SeasonRow } from '../../../src/lib/schema';
import { seasonFormat } from '../../dates';
import { ApiFootballClient, PlanError, QuotaError } from './client';
import { countryCode, KNOWN_LEAGUES, seasonRowFromStats } from './mapping';

type Log = (msg: string) => void;

// ---------- dựng dòng mùa ----------

export const rowKey = (r: SeasonRow) => `${r.season}|${r.team}|${r.competition}`;

/** statistics[] của /players → dòng mùa của site. Cùng (mùa, đội, giải) thì cộng lại. */
export function buildRows(
  stats: any[], nationality: string, nationalTeamId: number | undefined, prev: SeasonRow[],
  nationalYear?: (leagueId: number, apiSeason: number) => number | null,
): SeasonRow[] {
  const rows: SeasonRow[] = [];
  for (const s of stats) {
    const existing = prev.filter((r) => r.team === s.team?.name);
    const row = seasonRowFromStats(s, {
      nationality,
      nationalTeamId,
      existingFormat: existing.length ? seasonFormat(existing.at(-1)!.season) : undefined,
      nationalYear,
    });
    if (!row) continue;
    const same = rows.find((r) => rowKey(r) === rowKey(row));
    if (same) {
      // API đôi khi tách một giải thành nhiều dòng (vd. đổi số áo) → gộp lại.
      for (const k of ['apps', 'starts', 'minutes', 'goals', 'assists', 'penaltyGoals'] as const) same[k] = (same[k] ?? 0) + (row[k] ?? 0);
    } else rows.push(row);
  }
  return rows;
}

/** Đội tuyển (không phải CLB): đội trùng tên quốc gia của cầu thủ, đội đánh dấu national, hoặc giải quốc tế. */
export function isNationalStat(s: any, nationality: string): boolean {
  if (s.team?.national) return true;
  if (KNOWN_LEAGUES[s.league?.id]?.startsWith('intl_')) return true;
  return countryCode(s.team?.name) === nationality;
}

// ---------- harvest ----------

/** Giải mặc định: 5 giải lớn châu Âu + Saudi Pro League + MLS (nơi nhiều cầu thủ của site đang đá). */
export const DEFAULT_LEAGUES = [39, 140, 135, 78, 61, 307, 253];

export interface HarvestReport { done: number; skipped: number; total: number; stoppedBy: string | null; rows: number }

export async function harvest(db: Db, client: ApiFootballClient, opts: { leagues: number[]; seasons: number[]; log?: Log }): Promise<HarvestReport> {
  const log = opts.log ?? (() => {});
  const rep: HarvestReport = { done: 0, skipped: 0, total: 0, stoppedBy: null, rows: 0 };
  const run = async (key: string, fn: () => Promise<number>) => {
    rep.total++;
    if (await jobDone(db, key)) { rep.skipped++; return true; }
    try {
      const n = await fn();
      await markJob(db, key, n);
      rep.done++;
      rep.rows += n;
      log(`  ✓ ${key}: ${n}`);
      return true;
    } catch (e) {
      if (e instanceof QuotaError) { rep.stoppedBy = e.message; return false; }
      if (e instanceof PlanError) { log(`  ⊘ ${key}: gói hiện tại không có — ${e.message}`); await markJob(db, key, 0); return true; }
      throw e;
    }
  };

  // 1) Danh sách đội của từng giải (rẻ: 1 request mỗi giải-mùa) — làm hết trước
  for (const season of opts.seasons) for (const league of opts.leagues) {
    const ok = await run(`teams:${league}:${season}`, async () =>
      storeLeagueTeams(db, { id: league }, season, await client.get('/teams', { league, season }, { cache: true })));
    if (!ok) return rep;
  }
  // 2) Cầu thủ của từng đội (mỗi đội 2–4 trang × 1 request), theo thứ tự giải đã chọn
  for (const season of opts.seasons) for (const league of opts.leagues) {
    const teams = await db.query<{ team_id: number }>(
      'select team_id from af_league_teams where league_id = $1 and season = $2 order by team_id', [league, season]);
    for (const { team_id } of teams) {
      const ok = await run(`squad:${team_id}:${season}`, async () =>
        storePlayers(db, await client.get('/players', { team: Number(team_id), season }, { cache: true })));
      if (!ok) return rep;
    }
  }
  return rep;
}

// ---------- enrich ----------

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Tìm mã API của cầu thủ: mã đã lưu → danh mục trong CSDL (miễn phí) → /players/profiles theo tên. */
export async function findApiId(db: Db, client: ApiFootballClient, p: Player): Promise<{ id: number; via: string } | null> {
  if (p.externalIds.apiFootball !== undefined) return { id: Number(p.externalIds.apiFootball), via: 'đã lưu' };
  const names = [p.name, p.fullName];
  const local = await findCatalogPlayer(db, { birthDate: p.birthDate, names });
  if (local) return { id: local.id, via: 'danh mục' };
  // Tìm theo chữ dài nhất trong tên (ít trùng nhất), tối đa 2 chữ × 2 trang
  const words = [...new Set(names.flatMap((n) => fold(n).split(/[^a-z]+/)).filter((w) => w.length >= 3))].sort((a, b) => b.length - a.length);
  for (const search of words.slice(0, 2)) {
    const res = await client.get('/players/profiles', { search }, { cache: true, maxPages: 2 });
    const hits = res.filter((r) => r.player?.birth?.date === p.birthDate);
    if (hits.length) await storePlayers(db, hits.map((h) => ({ player: h.player, statistics: [] })));
    if (hits.length === 1) return { id: hits[0].player.id, via: `tìm "${search}"` };
  }
  return null;
}

export interface EnrichResult {
  slug: string;
  status: 'ok' | 'not-found' | 'no-data' | 'skipped';
  apiId?: number;
  via?: string;
  matched?: string[];
  unmatched?: { key: string; reason: string }[];
  action?: string;
}

/** Bổ sung cho một cầu thủ. Ném QuotaError nếu hết ngân sách giữa chừng (việc đã xong vẫn được nhớ). */
export async function enrichPlayer(db: Db, client: ApiFootballClient, p: Player, seasons: number[]): Promise<EnrichResult> {
  const minSeason = Math.min(...seasons);
  if (!p.seasons.some((r) => r.teamType === 'club' && Number(r.season.slice(0, 4)) >= minSeason)) {
    return { slug: p.slug, status: 'skipped' };
  }
  if (providerOf(p) === 'apiFootball') return { slug: p.slug, status: 'skipped' };
  const found = await findApiId(db, client, p);
  if (!found) return { slug: p.slug, status: 'not-found' };

  for (const season of seasons) {
    const key = `player:${found.id}:${season}`;
    if (await jobDone(db, key)) continue;
    try {
      const res = await client.get('/players', { id: found.id, season }, { cache: true });
      await markJob(db, key, await storePlayers(db, res));
    } catch (e) {
      if (e instanceof PlanError) { await markJob(db, key, 0); continue; }
      throw e;
    }
  }

  const stats = (await catalogStatistics(db, found.id, seasons)).filter((s) => !isNationalStat(s, p.nationality));
  if (!stats.length) return { slug: p.slug, status: 'no-data', apiId: found.id, via: found.via };

  // Đổi tên đội của API sang tên đội trong dữ liệu của chính cầu thủ ("Bayern München" → "Bayern Munich")
  const toOurs = teamMatcher(p.seasons.filter((r) => r.teamType === 'club').map((r) => r.team));
  const pairs: [number, string][] = [];
  const renamed = stats.map((s) => {
    const ours = toOurs(s.team.name);
    if (ours) pairs.push([s.team.id, ours]);
    return ours ? { ...s, team: { ...s.team, name: ours } } : s;
  });
  const rows = buildRows(renamed, p.nationality, undefined, p.seasons);
  const res = await saveSupplement(db, p.slug, 'apiFootball', rows, { externalId: found.id, actor: 'apiFootball' });
  await linkTeams(db, pairs);
  return { slug: p.slug, status: 'ok', apiId: found.id, via: found.via, matched: res.matched, unmatched: res.skipped, action: res.save.action };
}

/** Ghi nhớ đội API ↔ đội trong CSDL (team_external_ids) để lần sau và các công cụ khác dùng lại. */
async function linkTeams(db: Db, pairs: [number, string][]) {
  if (!pairs.length) return;
  await db.query(
    `insert into team_external_ids (team_id, source_code, external_id)
     select t.id, 'apiFootball', x.ext from jsonb_to_recordset($1::text::jsonb) as x(ext text, name text)
     join teams t on t.kind = 'club' and t.name = x.name
     on conflict do nothing`,
    [JSON.stringify([...new Map(pairs.map(([ext, name]) => [ext, { ext: String(ext), name }])).values()])]);
}
