import type { CompetitionType, Player, SeasonRow } from './schema';
import { bySeason, type SeasonSummary } from './stats';

/** Nhóm loại giải thành cột của bảng theo mùa. Thứ tự = thứ tự cột. */
const GROUPS = {
  club: [
    { key: 'league', types: ['league'] },
    { key: 'cups', types: ['domestic_cup', 'league_cup', 'super_cup', 'club_world'] },
    { key: 'continental', types: ['continental'] },
    { key: 'other', types: ['club_friendly'] },
  ],
  national: [
    { key: 'official', types: ['intl_tournament', 'intl_qualifier'] },
    { key: 'friendly', types: ['intl_friendly'] },
    { key: 'mixed', types: ['intl_mixed'] },
  ],
} as const satisfies Record<'club' | 'national', readonly { key: string; types: readonly CompetitionType[] }[]>;

export type BreakdownScope = keyof typeof GROUPS;
export type BreakdownKey = (typeof GROUPS)[BreakdownScope][number]['key'];
export interface Cell { apps: number; goals: number }
export interface BreakdownSeason extends SeasonSummary {
  /** Số liệu theo nhóm giải; thiếu khóa = mùa đó không có trận nào ở nhóm này (không phải 0). */
  by: Partial<Record<BreakdownKey, Cell>>;
}
export interface Breakdown {
  /** Nhóm có số liệu; chỉ 1 nhóm thì không cần tách cột (vd. ĐTQG chỉ có bảng theo năm). */
  cols: BreakdownKey[];
  seasons: BreakdownSeason[];
  totals: Partial<Record<BreakdownKey, Cell>>;
}

const groupOf = (scope: BreakdownScope, type: CompetitionType): BreakdownKey | undefined =>
  GROUPS[scope].find((g) => (g.types as readonly CompetitionType[]).includes(type))?.key;

/** Bảng theo mùa của một phạm vi (CLB hoặc ĐTQG), tách theo nhóm giải. Mùa cũ → mới. */
export function seasonBreakdown(p: Player, rows: SeasonRow[], scope: BreakdownScope): Breakdown {
  const scoped = rows.filter((r) => r.teamType === scope);
  const add = (into: Partial<Record<BreakdownKey, Cell>>, r: SeasonRow) => {
    const k = groupOf(scope, r.competitionType);
    if (!k) return;
    const c = (into[k] ??= { apps: 0, goals: 0 });
    c.apps += r.apps;
    c.goals += r.goals;
  };
  const totals: Breakdown['totals'] = {};
  for (const r of scoped) add(totals, r);
  const seasons = bySeason(p, scoped).map((s) => {
    const by: BreakdownSeason['by'] = {};
    for (const r of scoped) if (r.season === s.season) add(by, r);
    return { ...s, by };
  });
  const cols = GROUPS[scope].map((g) => g.key).filter((k) => totals[k]);
  return { cols, seasons, totals };
}

export interface AgeRow { apps: number; goals: number; teams: string[]; seasons: string[] }

/**
 * Gộp số liệu theo tuổi (tuổi tròn lúc bắt đầu mùa) để đặt hai cầu thủ cạnh nhau ở cùng độ tuổi.
 * Một tuổi có thể gồm 2 mùa (vd. chuyển từ giải theo năm dương lịch sang mùa kiểu châu Âu).
 */
export function byAge(p: Player, rows: SeasonRow[]): Map<number, AgeRow> {
  const out = new Map<number, AgeRow>();
  for (const s of bySeason(p, rows)) {
    const age = Math.floor(s.ageAtStart);
    const a = out.get(age) ?? { apps: 0, goals: 0, teams: [], seasons: [] };
    a.apps += s.apps;
    a.goals += s.goals;
    for (const t of s.teams) if (!a.teams.includes(t)) a.teams.push(t);
    a.seasons.push(s.season);
    out.set(age, a);
  }
  return out;
}
