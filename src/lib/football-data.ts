/**
 * Chuyển dữ liệu football-data.org (v4) sang định dạng Fixture của site, và gộp với lịch nhập tay.
 * Hàm thuần (không gọi mạng) nên kiểm thử được; việc gọi API nằm ở scripts/football-data-fixtures.ts.
 */
import { teamKey, type Fixture } from './fixtures';

export interface FdTeam { name?: string | null; shortName?: string | null; crest?: string | null }
export interface FdMatch {
  id: number;
  utcDate: string;
  status: string;
  matchday?: number | null;
  stage?: string | null;
  venue?: string | null;
  homeTeam: FdTeam;
  awayTeam: FdTeam;
  score?: { fullTime?: { home: number | null; away: number | null } };
}

/** Trạng thái football-data.org → mã ngắn của API-Football mà phần còn lại của site dùng. */
const STATUS: Record<string, string> = {
  SCHEDULED: 'NS', TIMED: 'NS', IN_PLAY: 'LIVE', PAUSED: 'HT', FINISHED: 'FT',
  AWARDED: 'AWD', POSTPONED: 'PST', SUSPENDED: 'SUSP', CANCELLED: 'CANC',
};
export const mapStatus = (s: string): string => STATUS[s] ?? 'NS';

/** Trận thiếu tên đội (vòng loại chưa xác định đối thủ) bị bỏ qua, không bịa tên. */
export function mapMatch(m: FdMatch, league: string): Fixture | null {
  const home = m.homeTeam?.name ?? m.homeTeam?.shortName;
  const away = m.awayTeam?.name ?? m.awayTeam?.shortName;
  if (!home || !away || !m.utcDate) return null;
  const ft = m.score?.fullTime;
  const hasScore = ft && ft.home !== null && ft.home !== undefined && ft.away !== null && ft.away !== undefined;
  const status = mapStatus(m.status);
  return {
    id: m.id,
    date: m.utcDate,
    league,
    round: m.matchday ? `Regular Season - ${m.matchday}` : (m.stage ?? undefined),
    status,
    venue: m.venue ?? undefined,
    home: { name: home, ...(m.homeTeam.crest ? { logo: m.homeTeam.crest } : {}) },
    away: { name: away, ...(m.awayTeam.crest ? { logo: m.awayTeam.crest } : {}) },
    // Trận chưa đá: không có tỷ số (không phải 0–0).
    ...(hasScore && status !== 'NS' ? { goals: { home: ft.home, away: ft.away } } : {}),
  };
}

/** Trận nhập tay: như Fixture nhưng không cần id. */
export type ManualFixture = Omit<Fixture, 'id'> & { id?: number };

const pairKey = (f: { date: string; home: { name: string }; away: { name: string } }) =>
  `${f.date.slice(0, 10)}|${teamKey(f.home.name)}|${teamKey(f.away.name)}`;

/**
 * Gộp lịch từ API với lịch nhập tay. Trùng (cùng ngày, cùng cặp đội) thì bản nhập tay thắng
 * vì người nhập đã chủ động sửa. Trận nhập tay không có id được cấp id âm để không đụng id của API.
 */
export function mergeFixtures(api: Fixture[], manual: ManualFixture[]): Fixture[] {
  const byKey = new Map(api.map((f) => [pairKey(f), f]));
  let n = 0;
  for (const m of manual) {
    const f: Fixture = { ...m, id: m.id ?? -(++n) };
    byKey.set(pairKey(f), f);
  }
  return [...byKey.values()].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
}
