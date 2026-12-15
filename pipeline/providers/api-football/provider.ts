/**
 * Nhà cung cấp dữ liệu API-Football cho luồng cập nhật hằng ngày (pipeline/update.ts).
 *
 * Cấu hình mỗi cầu thủ (src/data/players/<slug>.json → externalIds):
 *   apiFootball          mã cầu thủ                      (bắt buộc)
 *   apiFootballTeam      mã CLB hiện tại                 (bắt buộc)
 *   apiFootballNational  mã đội tuyển quốc gia           (tùy chọn)
 * Tìm các mã này bằng: npm run api-football -- player "<tên>" --team <mã CLB> --season 2024
 *
 * Biến môi trường:
 *   API_FOOTBALL_KEY            key lấy ở dashboard.api-football.com (bắt buộc)
 *   API_FOOTBALL_SEASONS        mùa được phép hỏi, vd "2022-2024" cho gói Free (mặc định: không giới hạn)
 *   API_FOOTBALL_MAX_REQUESTS   ngân sách request cho một lần chạy (mặc định 90)
 *
 * Số request: mỗi đội × mỗi mùa liên quan 1 lần (/fixtures), cộng 1 lần cho mỗi trận đội đó đá
 * (/fixtures/players). Cầu thủ cùng đội dùng chung kết quả.
 */
import type { Player } from '../../../src/lib/schema';
import { seasonFormat } from '../../dates';
import type { DataProvider, FetchRequest } from '../types';
import { ApiFootballClient, PlanError } from './client';
import { FINISHED, matchFromFixture } from './mapping';

/** "2022-2024" hoặc "2022,2024" → tập năm. Trống = không giới hạn. */
export function parseSeasonList(spec: string | undefined): Set<number> | null {
  if (!spec?.trim()) return null;
  const out = new Set<number>();
  for (const part of spec.split(',').map((s) => s.trim()).filter(Boolean)) {
    const m = part.match(/^(\d{4})(?:-(\d{4}))?$/);
    if (!m) throw new Error(`API_FOOTBALL_SEASONS sai định dạng: "${part}"`);
    for (let y = Number(m[1]); y <= Number(m[2] ?? m[1]); y++) out.add(y);
  }
  return out;
}

/**
 * Các mùa (năm bắt đầu theo API) có thể chứa trận trong [since, until].
 * CLB: mùa bắt đầu năm trước cũng có thể còn đá → từ năm(since)-1.
 * Đội tuyển: giải đánh số theo năm diễn ra giải (vd vòng loại World Cup 2026 đá 2023–2025) → thêm 2 năm sau.
 */
export function candidateSeasons(since: string, until: string, teamType: 'club' | 'national', allowed: Set<number> | null): number[] {
  const from = Number(since.slice(0, 4)) - 1;
  const to = Number(until.slice(0, 4)) + (teamType === 'national' ? 2 : 0);
  const out: number[] = [];
  for (let y = from; y <= to; y++) if (!allowed || allowed.has(y)) out.push(y);
  return out;
}

interface TeamRef { id: number; teamType: 'club' | 'national' }

function teamsOf(p: Player): TeamRef[] {
  const ids = p.externalIds;
  const out: TeamRef[] = [];
  if (ids.apiFootballTeam) out.push({ id: Number(ids.apiFootballTeam), teamType: 'club' });
  if (ids.apiFootballNational) out.push({ id: Number(ids.apiFootballNational), teamType: 'national' });
  return out;
}

export function createApiFootballProvider(makeClient: () => ApiFootballClient = () => ApiFootballClient.fromEnv()): DataProvider {
  return {
    name: 'api-football',
    async fetchMatches({ players, since, until, warn = console.warn }: FetchRequest) {
      const client = makeClient();
      const allowed = parseSeasonList(process.env.API_FOOTBALL_SEASONS);
      const out = new Map<string, unknown[]>();
      let ok = 0;
      const planErrors = new Set<string>();

      for (const p of players) {
        const playerId = Number(p.externalIds.apiFootball);
        const teams = teamsOf(p);
        if (!playerId || !teams.length) {
          if (p.externalIds.apiFootball || p.externalIds.apiFootballTeam) {
            warn(`${p.slug}: thiếu apiFootball hoặc apiFootballTeam trong externalIds — bỏ qua`);
          }
          continue;
        }
        const matches: unknown[] = [];
        for (const t of teams) {
          const seasons = candidateSeasons(since, until, t.teamType, allowed);
          if (!seasons.length) {
            warn(`${p.slug}: không có mùa nào trong API_FOOTBALL_SEASONS khớp khoảng ${since} → ${until}`);
            continue;
          }
          const fixtures = new Map<number, any>();
          for (const season of seasons) {
            try {
              const list = await client.get('/fixtures', { team: t.id, season, from: since, to: until, status: FINISHED.join('-') });
              list.forEach((f) => fixtures.set(f.fixture.id, f));
              ok++;
            } catch (e) {
              if (!(e instanceof PlanError)) throw e;
              planErrors.add(`mùa ${season}: ${e.message}`);
            }
          }
          const existingFormat = (team: string) => {
            const rows = p.seasons.filter((r) => r.team === team);
            return rows.length ? seasonFormat(rows.at(-1)!.season) : undefined;
          };
          for (const f of [...fixtures.values()].sort((a, b) => a.fixture.timestamp - b.fixture.timestamp)) {
            // Thống kê cầu thủ là dữ liệu đã chốt của trận đã xong → lưu đĩa để chạy lại không tốn quota.
            const stats = await client.get('/fixtures/players', { fixture: f.fixture.id, team: t.id }, { cache: true });
            const stat = stats?.[0]?.players?.find((x: any) => x.player?.id === playerId)?.statistics?.[0];
            const apiTeamName = f.teams.home.id === t.id ? f.teams.home.name : f.teams.away.name;
            const team = t.teamType === 'national' ? p.nationality : apiTeamName;
            const r = matchFromFixture({ fixture: f, stat, playerId, team, teamId: t.id, teamType: t.teamType, existingFormat: existingFormat(team) });
            if (!r) continue; // không ra sân
            if (r.guessed) warn(`${p.slug}: giải "${f.league.name}" (mã ${f.league.id}) chưa có trong KNOWN_LEAGUES — đoán là ${r.match.competitionType}`);
            matches.push(r.match);
          }
        }
        out.set(p.slug, matches);
      }

      if (planErrors.size) {
        const msg = `Gói API-Football hiện tại không cho xem: ${[...planErrors].join(' | ')}. ` +
          'Gói Free chỉ có mùa 2022–2024: đặt API_FOOTBALL_SEASONS=2022-2024 và chọn --since/--until trong các mùa đó, hoặc nâng gói.';
        if (!ok) throw new PlanError(msg);
        warn(msg);
      }
      console.log(`API-Football: đã dùng ${client.requests} request${client.dailyRemaining !== null ? `, còn ${client.dailyRemaining} trong ngày` : ''}.`);
      return out;
    },
  };
}

export const apiFootballProvider = createApiFootballProvider();
