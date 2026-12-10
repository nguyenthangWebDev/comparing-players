/**
 * Số liệu dẫn xuất cho các ô bento (trang chủ, hồ sơ, so sánh). Chỉ dùng dữ liệu site thật sự có:
 * không có danh hiệu, Quả bóng vàng hay kiểu ghi bàn (đầu, sút xa) vì nguồn dữ liệu chưa có.
 */
import type { Player, SeasonRow } from './schema';
import { DEFAULT_FILTER, add, ageAt, aggregate, bySeason, filterRows, seasonEnd, seasonStart, sub, type CompetitionPreset, type StatsFilter, type Totals } from './stats';

const per90 = (n: number | null, minutes: number | null) => (n !== null && minutes !== null && minutes > 0 ? (n * 90) / minutes : null);

export type BreakdownKey = 'league' | 'continental' | 'cups' | 'national';
export interface BreakdownRow { key: BreakdownKey; goals: number; apps: number }

/** Bàn / trận theo nhóm đấu trường (không tính giao hữu). */
export function competitionBreakdown(p: Player, base: StatsFilter = DEFAULT_FILTER): BreakdownRow[] {
  const club = (competition: CompetitionPreset) => aggregate(filterRows(p, { ...base, scope: 'club', competition }));
  const rows: [BreakdownKey, Totals][] = [
    ['league', club('league')],
    ['continental', club('continental')],
    ['cups', club('cups')],
    ['national', aggregate(filterRows(p, { ...base, scope: 'national' }))],
  ];
  return rows.map(([key, t]) => ({ key, goals: t.goals, apps: t.apps }));
}

export interface ScoringStyle { nonPenalty: number | null; penalty: number | null; freeKick: number | null; openPlay: number | null }

export function scoringStyle(t: Totals): ScoringStyle {
  const open = sub(sub(t.goals, t.penaltyGoals), t.freeKickGoals);
  return {
    nonPenalty: sub(t.goals, t.penaltyGoals),
    penalty: t.penaltyGoals,
    freeKick: t.freeKickGoals,
    openPlay: open === null ? null : Math.max(0, open),
  };
}

/** Tách CLB / đội tuyển cho một chỉ số đếm. */
export function clubNationalSplit(p: Player, key: 'goals' | 'assists' | 'apps', base: StatsFilter = DEFAULT_FILTER) {
  const club = aggregate(filterRows(p, { ...base, scope: 'club' }))[key];
  const national = aggregate(filterRows(p, { ...base, scope: 'national' }))[key];
  const total = add(club, national);
  return { club, national, total, clubShare: total && club !== null ? club / total : 0 };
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
      const latest = [...seasons].sort((x, y) => seasonStart(y.season).getTime() - seasonStart(x.season).getTime() || (y.minutes ?? 0) - (x.minutes ?? 0))[0];
      const value = latest ? per90(add(latest.goals, latest.assists), latest.minutes) : null;
      return latest && value !== null && latest.minutes! >= minMinutes
        ? { player: p, season: latest.season, value, minutes: latest.minutes! }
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
    .filter((x) => (x.minutes ?? 0) >= minMinutes)
    .map((x) => ({ season: x.season, value: per90(add(x.goals, x.assists), x.minutes) }))
    .filter((x): x is { season: string; value: number } => x.value !== null)
    .sort((x, y) => y.value - x.value)[0];
  return s ?? null;
}

export type RecordKind = 'bestSeason' | 'hatTricks' | 'nationalGoals' | 'gaPer90' | 'goalsPerGame' | 'careerGoals' | 'u21' | 'youngest100';
export interface RecordItem { kind: RecordKind; player: Player; value: number; season?: string }

/** Kỷ lục trong cơ sở dữ liệu của site. */
export function records(players: Player[], minMinutes = 3000): RecordItem[] {
  const out: RecordItem[] = [];
  const max = <T>(xs: T[], f: (x: T) => number) => xs.reduce<T | null>((m, x) => (m === null || f(x) > f(m) ? x : m), null);

  const seasons = players.map((p) => ({ p, s: bestSeason(p) })).filter((x) => x.s);
  const bs = max(seasons, (x) => x.s!.goals);
  if (bs) out.push({ kind: 'bestSeason', player: bs.p, value: bs.s!.goals, season: bs.s!.season });

  const totals = players.map((p) => ({ p, t: aggregate(filterRows(p, DEFAULT_FILTER)) }));
  // Kỷ lục chỉ có nghĩa khi MỌI cầu thủ đều có số liệu trường đó — nếu không, người thiếu dữ liệu bị loại âm thầm.
  const complete = totals.every((x) => x.t.hatTricks !== null && x.t.minutes !== null && x.t.assists !== null);
  if (complete) {
    const ht = max(totals, (x) => x.t.hatTricks!);
    if (ht) out.push({ kind: 'hatTricks', player: ht.p, value: ht.t.hatTricks! });
  } else {
    const cg = max(totals, (x) => x.t.goals);
    if (cg) out.push({ kind: 'careerGoals', player: cg.p, value: cg.t.goals });
  }

  const nat = max(players.map((p) => ({ p, g: clubNationalSplit(p, 'goals').national ?? 0 })), (x) => x.g);
  if (nat) out.push({ kind: 'nationalGoals', player: nat.p, value: nat.g });

  if (complete) {
    const rates = totals
      .map((x) => ({ p: x.p, v: x.t.minutes! >= minMinutes ? per90(add(x.t.goals, x.t.assists), x.t.minutes) : null }))
      .filter((x): x is { p: Player; v: number } => x.v !== null);
    const rate = max(rates, (x) => x.v);
    if (rate) out.push({ kind: 'gaPer90', player: rate.p, value: rate.v });
  } else {
    const gpg = max(totals.filter((x) => x.t.apps >= 100), (x) => x.t.goals / x.t.apps);
    if (gpg) out.push({ kind: 'goalsPerGame', player: gpg.p, value: gpg.t.goals / gpg.t.apps });
  }

  // Bàn trước tuổi 21 (các mùa bắt đầu khi chưa tròn 21)
  const u21 = max(players.map((p) => ({ p, g: aggregate(filterRows(p, { ...DEFAULT_FILTER, maxAge: 20 })).goals })), (x) => x.g);
  if (u21 && u21.g > 0) out.push({ kind: 'u21', player: u21.p, value: u21.g });

  // Trẻ nhất cán mốc 100 bàn (tuổi tính ở cuối mùa đạt mốc)
  const young = players
    .map((p) => ({ p, age: ageAtGoals(p, 100) }))
    .filter((x): x is { p: Player; age: number } => x.age !== null)
    .sort((x, y) => x.age - y.age)[0];
  if (young) out.push({ kind: 'youngest100', player: young.p, value: young.age });
  return out;
}

/** Tuổi (cuối mùa) khi cán mốc `n` bàn; null nếu chưa đạt. Độ chi tiết theo mùa, như mọi số liệu tuổi trên site. */
export function ageAtGoals(p: Player, n: number): number | null {
  const rows = [...filterRows(p, DEFAULT_FILTER)].sort((x, y) => seasonEnd(x.season).getTime() - seasonEnd(y.season).getTime());
  let sum = 0;
  for (const r of rows) {
    sum += r.goals;
    if (sum >= n) return ageAt(p.birthDate, seasonEnd(r.season));
  }
  return null;
}

export interface ClubSpell { team: string; from: string; to: string; current: boolean; apps: number; goals: number; assists: number | null }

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
