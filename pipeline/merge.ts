/**
 * Cộng dồn trận vào dòng mùa. Thuần TS, không đọc/ghi file — để test được.
 *
 * Bất biến: dòng mùa = dữ liệu gốc + tổng các trận đã nạp. Nạp lại cùng một trận không đổi gì
 * (idempotent); nếu nhà cung cấp sửa số liệu một trận, chỉ phần chênh lệch được áp dụng.
 */
import type { Match, Player, SeasonRow } from '../src/lib/schema';

export const rowKey = (r: Pick<SeasonRow, 'season' | 'team' | 'competitionType' | 'competition'>) =>
  `${r.season}|${r.team}|${r.competitionType}|${r.competition}`;

type Counted = 'apps' | 'starts' | 'minutes' | 'goals' | 'assists' | 'penaltyGoals' | 'freeKickGoals' | 'hatTricks';
const COUNTED: Counted[] = ['apps', 'starts', 'minutes', 'goals', 'assists', 'penaltyGoals', 'freeKickGoals', 'hatTricks'];

function contribution(m: Match): Record<Counted, number> {
  return {
    apps: 1,
    starts: m.started ? 1 : 0,
    minutes: m.minutes,
    goals: m.goals,
    assists: m.assists,
    penaltyGoals: m.penaltyGoals,
    freeKickGoals: m.freeKickGoals,
    hatTricks: m.goals >= 3 ? 1 : 0,
  };
}

const round1 = (x: number) => Math.round(x * 10) / 10;

function applyTo(row: SeasonRow, m: Match, sign: 1 | -1) {
  const c = contribution(m);
  for (const k of COUNTED) {
    const next = (row[k] ?? 0) + sign * c[k];
    row[k] = next;
    if (next < 0) throw new Error(`Dòng ${rowKey(row)}: ${k} bị âm sau khi áp trận ${m.id}`);
  }
  // xG/xA: chỉ giữ khi mọi trận đều có; thiếu một trận là cả dòng "không đầy đủ".
  row.xg = row.xg === undefined || m.xg === undefined ? undefined : round1(row.xg + sign * m.xg);
  row.xa = row.xa === undefined || m.xa === undefined ? undefined : round1(row.xa + sign * m.xa);
}

function emptyRow(m: Match): SeasonRow {
  return {
    season: m.season, team: m.team, teamType: m.teamType, competitionType: m.competitionType, competition: m.competition,
    apps: 0, starts: 0, minutes: 0, goals: 0, assists: 0, penaltyGoals: 0, freeKickGoals: 0, hatTricks: 0, xg: 0, xa: 0,
  };
}

const same = (a: Match, b: Match) => JSON.stringify(a) === JSON.stringify(b);

export interface MergeResult {
  player: Player;
  log: Match[];
  added: Match[];
  updated: Match[];
}

export function mergeMatches(player: Player, log: Match[], incoming: Match[]): MergeResult {
  const seasons = player.seasons.map((r) => ({ ...r }));
  const byKey = new Map(seasons.map((r) => [rowKey(r), r]));
  const byId = new Map(log.map((m) => [m.id, m]));
  const added: Match[] = [];
  const updated: Match[] = [];

  const rowFor = (m: Match) => {
    let row = byKey.get(rowKey(m));
    if (!row) {
      row = emptyRow(m);
      seasons.push(row);
      byKey.set(rowKey(m), row);
    }
    return row;
  };

  for (const m of incoming) {
    const prev = byId.get(m.id);
    if (prev && same(prev, m)) continue;
    if (prev) applyTo(rowFor(prev), prev, -1);
    applyTo(rowFor(m), m, 1);
    byId.set(m.id, m);
    (prev ? updated : added).push(m);
  }

  return {
    player: { ...player, seasons },
    log: [...byId.values()].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)),
    added,
    updated,
  };
}
