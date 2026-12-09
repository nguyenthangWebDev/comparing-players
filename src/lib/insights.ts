/**
 * Số liệu dẫn xuất cho các ô bento (trang chủ, hồ sơ, so sánh). Chỉ dùng dữ liệu site thật sự có:
 * không có danh hiệu, Quả bóng vàng hay kiểu ghi bàn (đầu, sút xa) vì nguồn dữ liệu chưa có.
 */
import type { Player, SeasonRow } from './schema';
import { DEFAULT_FILTER, aggregate, bySeason, filterRows, seasonStart, type CompetitionPreset, type Totals } from './stats';

const per90 = (n: number, minutes: number) => (minutes > 0 ? (n * 90) / minutes : 0);

export type BreakdownKey = 'league' | 'continental' | 'cups' | 'national';
export interface BreakdownRow { key: BreakdownKey; goals: number; apps: number }

/** Bàn / trận theo nhóm đấu trường (không tính giao hữu). */
export function competitionBreakdown(p: Player): BreakdownRow[] {
  const club = (competition: CompetitionPreset) => aggregate(filterRows(p, { ...DEFAULT_FILTER, scope: 'club', competition }));
  const rows: [BreakdownKey, Totals][] = [
    ['league', club('league')],
    ['continental', club('continental')],
    ['cups', club('cups')],
    ['national', aggregate(filterRows(p, { ...DEFAULT_FILTER, scope: 'national' }))],
  ];
  return rows.map(([key, t]) => ({ key, goals: t.goals, apps: t.apps }));
}

export interface ScoringStyle { nonPenalty: number; penalty: number; freeKick: number; openPlay: number }

export function scoringStyle(t: Totals): ScoringStyle {
  return {
    nonPenalty: t.goals - t.penaltyGoals,
    penalty: t.penaltyGoals,
    freeKick: t.freeKickGoals,
    openPlay: Math.max(0, t.goals - t.penaltyGoals - t.freeKickGoals),
  };
}

/** Tách CLB / đội tuyển cho một chỉ số đếm. */
export function clubNationalSplit(p: Player, key: 'goals' | 'assists' | 'apps') {
  const club = aggregate(filterRows(p, { ...DEFAULT_FILTER, scope: 'club' }))[key];
  const national = aggregate(filterRows(p, { ...DEFAULT_FILTER, scope: 'national' }))[key];
  const total = club + national;
  return { club, national, total, clubShare: total ? club / total : 0 };
}

export interface CareerLeader { player: Player; goals: number; apps: number }

export function careerGoalLeaders(players: Player[], limit = 4): CareerLeader[] {
  return players
    .map((p) => {
      const t = aggregate(filterRows(p, DEFAULT_FILTER));
      return { player: p, goals: t.goals, apps: t.apps };
    })
    .sort((x, y) => y.goals - x.goals)
    .slice(0, limit);
}

export interface FormRow { player: Player; season: string; value: number; minutes: number }

/** (Bàn + kiến tạo)/90 ở mùa gần nhất của từng cầu thủ (tối thiểu `minMinutes` phút). */
export function latestSeasonForm(players: Player[], minMinutes = 450, limit = 4): FormRow[] {
  return players
    .map((p) => {
      const seasons = bySeason(p, filterRows(p, DEFAULT_FILTER));
      // Mùa CLB gần nhất (mùa đội tuyển theo năm nằm xen giữa nên lấy mùa bắt đầu muộn nhất có nhiều phút nhất)
      const latest = [...seasons].sort((x, y) => seasonStart(y.season).getTime() - seasonStart(x.season).getTime() || y.minutes - x.minutes)[0];
      return latest && latest.minutes >= minMinutes
        ? { player: p, season: latest.season, value: per90(latest.goals + latest.assists, latest.minutes), minutes: latest.minutes }
        : null;
    })
    .filter((r): r is FormRow => r !== null)
    .sort((x, y) => y.value - x.value)
    .slice(0, limit);
}

export interface BestSeason { season: string; goals: number; apps: number }

export function bestSeason(p: Player): BestSeason | null {
  const s = bySeason(p, filterRows(p, DEFAULT_FILTER)).sort((x, y) => y.goals - x.goals || x.apps - y.apps)[0];
  return s ? { season: s.season, goals: s.goals, apps: s.apps } : null;
}

export function bestRateSeason(p: Player, minMinutes = 900): { season: string; value: number } | null {
  const s = bySeason(p, filterRows(p, DEFAULT_FILTER))
    .filter((x) => x.minutes >= minMinutes)
    .map((x) => ({ season: x.season, value: per90(x.goals + x.assists, x.minutes) }))
    .sort((x, y) => y.value - x.value)[0];
  return s ?? null;
}

export type RecordKind = 'bestSeason' | 'hatTricks' | 'nationalGoals' | 'gaPer90';
export interface RecordItem { kind: RecordKind; player: Player; value: number; season?: string }

/** Kỷ lục trong cơ sở dữ liệu của site. */
export function records(players: Player[], minMinutes = 3000): RecordItem[] {
  const out: RecordItem[] = [];
  const max = <T>(xs: T[], f: (x: T) => number) => xs.reduce<T | null>((m, x) => (m === null || f(x) > f(m) ? x : m), null);

  const seasons = players.map((p) => ({ p, s: bestSeason(p) })).filter((x) => x.s);
  const bs = max(seasons, (x) => x.s!.goals);
  if (bs) out.push({ kind: 'bestSeason', player: bs.p, value: bs.s!.goals, season: bs.s!.season });

  const totals = players.map((p) => ({ p, t: aggregate(filterRows(p, DEFAULT_FILTER)) }));
  const ht = max(totals, (x) => x.t.hatTricks);
  if (ht) out.push({ kind: 'hatTricks', player: ht.p, value: ht.t.hatTricks });

  const nat = max(players.map((p) => ({ p, g: clubNationalSplit(p, 'goals').national })), (x) => x.g);
  if (nat) out.push({ kind: 'nationalGoals', player: nat.p, value: nat.g });

  const rate = max(totals.filter((x) => x.t.minutes >= minMinutes), (x) => per90(x.t.goals + x.t.assists, x.t.minutes));
  if (rate) out.push({ kind: 'gaPer90', player: rate.p, value: per90(rate.t.goals + rate.t.assists, rate.t.minutes) });
  return out;
}

export interface ClubSpell { team: string; from: string; to: string; current: boolean; apps: number; goals: number; assists: number }

/** Các giai đoạn ở từng CLB (không tính giao hữu), mới nhất trước. */
export function clubSpells(p: Player): ClubSpell[] {
  const rows = filterRows(p, { ...DEFAULT_FILTER, scope: 'club' });
  const byTeam = new Map<string, SeasonRow[]>();
  for (const r of rows) byTeam.set(r.team, [...(byTeam.get(r.team) ?? []), r]);
  return [...byTeam.entries()]
    .map(([team, rs]) => {
      const sorted = [...rs].sort((x, y) => seasonStart(x.season).getTime() - seasonStart(y.season).getTime());
      const t = aggregate(rs);
      const last = sorted.at(-1)!.season;
      return {
        team,
        from: sorted[0].season.slice(0, 4),
        to: last.includes('-') ? last.slice(5, 9) : last,
        current: team === p.currentTeam,
        apps: t.apps, goals: t.goals, assists: t.assists,
      };
    })
    .sort((x, y) => Number(y.current) - Number(x.current) || y.to.localeCompare(x.to) || y.from.localeCompare(x.from));
}
