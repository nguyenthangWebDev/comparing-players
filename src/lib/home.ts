/** Số liệu cho trang chủ: bảng xếp hạng và trận gần đây. Thuần TS, có test. */
import type { Match, Player } from './schema';
import { DEFAULT_FILTER, aggregate, filterRows } from './stats';

export interface LeaderRow { player: Player; value: number }

export function leadersGoalsBeforeAge(players: Player[], age: number, limit = 5): LeaderRow[] {
  return players
    .map((p) => ({ player: p, value: aggregate(filterRows(p, { ...DEFAULT_FILTER, maxAge: age - 1 })).goals }))
    .filter((r) => r.value > 0)
    .sort((x, y) => y.value - x.value)
    .slice(0, limit);
}

export function leadersGaPer90(players: Player[], minMinutes: number, limit = 5): LeaderRow[] {
  return players
    .map((p) => {
      const t = aggregate(filterRows(p, DEFAULT_FILTER));
      return { player: p, value: t.minutes !== null && t.assists !== null && t.minutes >= minMinutes ? ((t.goals + t.assists) * 90) / t.minutes : -1 };
    })
    .filter((r) => r.value >= 0)
    .sort((x, y) => y.value - x.value)
    .slice(0, limit);
}

export interface RecentItem { player: Player; match: Match }

/** Các trận gần nhất có đóng góp (bàn hoặc kiến tạo), mới nhất trước. */
export function recentContributions(players: Player[], logs: Map<string, Match[]>, limit = 8): RecentItem[] {
  const bySlug = new Map(players.map((p) => [p.slug, p]));
  const items: RecentItem[] = [];
  for (const [slug, matches] of logs) {
    const player = bySlug.get(slug);
    if (!player) continue;
    for (const match of matches) if (match.goals + match.assists > 0) items.push({ player, match });
  }
  return items
    .sort((x, y) => y.match.date.localeCompare(x.match.date) || (y.match.goals + y.match.assists) - (x.match.goals + x.match.assists))
    .slice(0, limit);
}
