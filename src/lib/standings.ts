/**
 * Bảng xếp hạng (src/data/standings.json, do scripts/football-data-fixtures.ts ghi từ football-data.org).
 * Chuyển đổi và vùng xếp hạng là hàm thuần để kiểm thử được.
 */
export interface StandingRow {
  pos: number;
  team: { name: string; logo?: string };
  played: number;
  won: number;
  draw: number;
  lost: number;
  gf: number;
  ga: number;
  gd: number;
  points: number;
  /** 5 trận gần nhất, cũ → mới: "WDLWW"; có thể rỗng. */
  form: string;
}
export interface StandingTable { season?: string; /** 'manual' khi bảng này nhập tay/crawler (khác nguồn chung của file) */ source?: 'manual'; rows: StandingRow[] }
export interface StandingsFile {
  updatedAt: string;
  source: 'demo' | 'football-data' | 'manual';
  tables: Record<string, StandingTable>;
}

/** Phần của response /competitions/{code}/standings mà ta dùng. */
export interface FdStandings {
  season?: { startDate?: string; endDate?: string };
  standings?: {
    type?: string;
    group?: string | null;
    table?: {
      position: number;
      team: { name?: string | null; shortName?: string | null; crest?: string | null };
      playedGames: number; won: number; draw: number; lost: number;
      points: number; goalsFor: number; goalsAgainst: number; goalDifference: number;
      form?: string | null;
    }[];
  }[];
}

/** Lấy bảng tổng (type TOTAL, nếu không có thì bảng đầu tiên); thiếu dữ liệu → null, không bịa. */
export function mapStandings(body: FdStandings): StandingTable | null {
  const st = body.standings?.find((s) => s.type === 'TOTAL') ?? body.standings?.[0];
  const rows = (st?.table ?? [])
    .filter((r) => r.team?.name || r.team?.shortName)
    .map((r): StandingRow => ({
      pos: r.position,
      team: { name: (r.team.name ?? r.team.shortName)!, ...(r.team.crest ? { logo: r.team.crest } : {}) },
      played: r.playedGames, won: r.won, draw: r.draw, lost: r.lost,
      gf: r.goalsFor, ga: r.goalsAgainst, gd: r.goalDifference, points: r.points,
      form: (r.form ?? '').split(',').map((x) => x.trim()).filter((x) => /^[WDL]$/.test(x)).join(''),
    }));
  if (!rows.length) return null;
  const y1 = body.season?.startDate?.slice(0, 4);
  const y2 = body.season?.endDate?.slice(0, 4);
  return { ...(y1 ? { season: y2 && y2 !== y1 ? `${y1}/${y2}` : y1 } : {}), rows };
}

export type Zone = 'cl' | 'el' | 'rel';
/** Số suất theo giải (đầu bảng đi cúp châu Âu, cuối bảng xuống hạng). Giải không có trong bảng → không tô vùng. */
const ZONES: Record<string, { cl?: number; el?: number; rel?: number }> = {
  'Premier League': { cl: 4, el: 5, rel: 3 },
  'La Liga': { cl: 4, el: 5, rel: 3 },
  'Serie A': { cl: 4, el: 5, rel: 3 },
  Bundesliga: { cl: 4, el: 5, rel: 3 },
  'Ligue 1': { cl: 3, el: 4, rel: 3 },
};
export function zoneOf(league: string, pos: number, total: number): Zone | null {
  const z = ZONES[league];
  if (!z) return null;
  if (z.cl && pos <= z.cl) return 'cl';
  if (z.el && pos <= z.el) return 'el';
  if (z.rel && pos > total - z.rel) return 'rel';
  return null;
}
export const hasZones = (league: string): boolean => league in ZONES;

/** Khóa bảng dạng "Giải - Nhóm A" thuộc giải gốc "Giải". */
export const baseLeague = (key: string): string => key.split(' - ')[0].trim();

/** Các bảng của một giải: bảng chung (khóa = tên giải) hoặc nhiều bảng theo nhóm/khu vực, giữ thứ tự khóa. */
export function tablesOf(tables: StandingsFile['tables'] | undefined, league: string): { key: string; label: string; table: StandingTable }[] {
  return Object.entries(tables ?? {})
    .filter(([k]) => baseLeague(k) === league)
    .map(([key, table]) => ({ key, label: key === league ? '' : key.slice(league.length + 3), table }));
}

/** Trận đã đá (đủ để tính phong độ); cùng dạng với FdMatch của football-data.org. */
export interface FdFinished {
  utcDate: string;
  status: string;
  stage?: string | null;
  homeTeam: { name?: string | null; shortName?: string | null };
  awayTeam: { name?: string | null; shortName?: string | null };
  score?: { fullTime?: { home: number | null; away: number | null } };
}

/**
 * Điền phong độ (5 trận gần nhất, cũ → mới) cho các dòng chưa có, từ danh sách trận đã đá cả mùa.
 * Chỉ điền khi số trận tìm thấy của đội đúng bằng `played` của bảng (đủ dữ liệu); thiếu hay thừa → để trống, không đoán.
 */
export function fillForm(table: StandingTable, matches: FdFinished[]): StandingTable {
  const done = matches.filter((m) => m.status === 'FINISHED' && m.score?.fullTime?.home != null && m.score.fullTime.away != null);
  const tableStages = new Set(['REGULAR_SEASON', 'LEAGUE_STAGE', 'GROUP_STAGE']);
  const staged = done.filter((m) => m.stage && tableStages.has(m.stage));
  const pool = (staged.length ? staged : done).slice().sort((a, b) => a.utcDate.localeCompare(b.utcDate));
  const nm = (t: { name?: string | null; shortName?: string | null }) => t.name ?? t.shortName ?? '';
  const res = new Map<string, string[]>();
  for (const m of pool) {
    const h = m.score!.fullTime!.home!, a = m.score!.fullTime!.away!;
    const push = (team: string, r: string) => { if (team) (res.get(team) ?? res.set(team, []).get(team)!).push(r); };
    push(nm(m.homeTeam), h > a ? 'W' : h < a ? 'L' : 'D');
    push(nm(m.awayTeam), a > h ? 'W' : a < h ? 'L' : 'D');
  }
  return {
    ...table,
    rows: table.rows.map((r) => {
      if (r.form) return r;
      const all = res.get(r.team.name) ?? [];
      return all.length === r.played && all.length ? { ...r, form: all.slice(-5).join('') } : r;
    }),
  };
}
