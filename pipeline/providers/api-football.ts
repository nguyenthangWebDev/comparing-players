/**
 * Bộ chuyển đổi cho API-Football (api-sports.io) — KHUNG, CHƯA CHẠY THỬ với API thật.
 * Cần kiểm tra lại với tài liệu chính thức và một API key trước khi dùng:
 *   - endpoint, tên trường, giới hạn số request/ngày của gói đã mua,
 *   - điều khoản cho phép HIỂN THỊ LẠI dữ liệu trên website.
 *
 * Cấu hình cho mỗi cầu thủ (src/data/players/<slug>.json):
 *   "externalIds": { "apiFootball": <player id>, "apiFootballTeam": <club id> }
 * Biến môi trường: API_FOOTBALL_KEY (GitHub: Settings → Secrets → Actions).
 */
import type { Player, SeasonRow } from '../../src/lib/schema';
import { seasonFor, seasonFormat } from '../dates';
import type { DataProvider, FetchRequest } from './types';

const BASE = 'https://v3.football.api-sports.io';

/** Mã giải → loại giải. Điền dần theo các giải mà cầu thủ của bạn thi đấu. */
const LEAGUE_TYPES: Record<number, SeasonRow['competitionType']> = {
  // ví dụ — KIỂM TRA LẠI mã giải trong tài liệu API:
  // 39: 'league',        // Premier League
  // 2: 'continental',    // UEFA Champions League
};

async function get(path: string, key: string): Promise<any> {
  const res = await fetch(BASE + path, { headers: { 'x-apisports-key': key } });
  if (!res.ok) throw new Error(`API-Football ${res.status} ${path}`);
  const body = await res.json();
  if (body.errors && Object.keys(body.errors).length) throw new Error(`API-Football: ${JSON.stringify(body.errors)}`);
  return body.response;
}

function seasonLabel(p: Player, team: string, date: string) {
  const last = p.seasons.filter((r) => r.team === team).at(-1);
  return seasonFor(date, last ? seasonFormat(last.season) : 'split');
}

export const apiFootballProvider: DataProvider = {
  name: 'api-football',
  async fetchMatches({ players, since, until }: FetchRequest) {
    const key = process.env.API_FOOTBALL_KEY;
    if (!key) throw new Error('Thiếu API_FOOTBALL_KEY');
    const out = new Map<string, unknown[]>();
    for (const p of players) {
      const playerId = Number(p.externalIds.apiFootball);
      const teamId = Number(p.externalIds.apiFootballTeam);
      if (!playerId || !teamId) continue;
      const fixtures = await get(`/fixtures?team=${teamId}&from=${since}&to=${until}&status=FT`, key);
      const matches: unknown[] = [];
      for (const f of fixtures) {
        const type = LEAGUE_TYPES[f.league.id];
        if (!type) continue; // giải chưa được ánh xạ → bỏ qua, không đoán
        const lineups = await get(`/fixtures/players?fixture=${f.fixture.id}&team=${teamId}`, key);
        const stat = lineups?.[0]?.players?.find((x: any) => x.player.id === playerId)?.statistics?.[0];
        if (!stat || !stat.games?.minutes) continue; // không ra sân
        const home = f.teams.home.id === teamId;
        const date = String(f.fixture.date).slice(0, 10);
        matches.push({
          id: `apifootball:${f.fixture.id}:${playerId}`,
          date,
          season: seasonLabel(p, p.currentTeam, date),
          team: p.currentTeam,
          teamType: 'club',
          competitionType: type,
          competition: f.league.name,
          opponent: home ? f.teams.away.name : f.teams.home.name,
          home,
          started: !stat.games.substitute,
          minutes: stat.games.minutes,
          goals: stat.goals?.total ?? 0,
          assists: stat.goals?.assists ?? 0,
          penaltyGoals: stat.penalty?.scored ?? 0,
          freeKickGoals: 0, // API không tách bàn đá phạt — bổ sung tay qua overrides nếu cần
        });
      }
      out.set(p.slug, matches);
    }
    return out;
  },
};
