/** Số liệu cho trang chủ: bảng xếp hạng và trận gần đây. Thuần TS, có test. */
import type { Match, Player } from './schema';
import { DEFAULT_FILTER, aggregate, currentAge, filterRows } from './stats';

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

// ---------- Trang chủ: bảng xếp hạng, cầu thủ đang thi đấu, ngôi sao trẻ, cặp gợi ý ----------

const isActive = (p: Player) => Boolean(p.currentTeam);

/** Một dòng cho bảng "Top ghi bàn" (lọc trên trình duyệt theo phạm vi và trạng thái). */
export interface ScorerRow {
  slug: string; name: string; active: boolean;
  goals: [number, number, number]; apps: [number, number, number];
}

/** goals/apps theo thứ tự [tổng, CLB, ĐTQG]. */
export function scorerRows(players: Player[]): ScorerRow[] {
  return players.map((p) => {
    const all = aggregate(filterRows(p, DEFAULT_FILTER));
    const club = aggregate(filterRows(p, { ...DEFAULT_FILTER, scope: 'club' }));
    const nat = aggregate(filterRows(p, { ...DEFAULT_FILTER, scope: 'national' }));
    return { slug: p.slug, name: p.name, active: isActive(p), goals: [all.goals, club.goals, nat.goals], apps: [all.apps, club.apps, nat.apps] };
  });
}

/** Mùa CLB mới nhất có trong dữ liệu (vd. "2026-2027"): mùa có nhiều cầu thủ đang thi đấu nhất trong các mùa muộn nhất. */
export function currentClubSeason(players: Player[]): string | null {
  const count = new Map<string, number>();
  for (const p of players.filter(isActive)) {
    const seasons = new Set(p.seasons.filter((r) => r.teamType === 'club' && r.season.includes('-')).map((r) => r.season));
    for (const s of seasons) count.set(s, (count.get(s) ?? 0) + 1);
  }
  const latest = [...count.keys()].sort().reverse();
  // Mùa mới nhất chỉ tính khi đủ nhiều người đã có số liệu (tránh mùa chỉ 1–2 người được cập nhật)
  const active = players.filter(isActive).length;
  return latest.find((s) => (count.get(s) ?? 0) >= Math.max(3, active / 3)) ?? latest[0] ?? null;
}

/** Bàn thắng ở CLB trong một mùa, chỉ cầu thủ đang thi đấu. */
export function seasonLeaders(players: Player[], season: string, limit = 5): LeaderRow[] {
  return players
    .filter(isActive)
    .map((p) => ({ player: p, value: aggregate(filterRows(p, { ...DEFAULT_FILTER, scope: 'club' }).filter((r) => r.season === season)).goals }))
    .filter((r) => r.value > 0)
    .sort((x, y) => y.value - x.value)
    .slice(0, limit);
}

/** Bàn/trận cả sự nghiệp, chỉ cầu thủ đang thi đấu, tối thiểu `minApps` trận. */
export function activeRateLeaders(players: Player[], minApps = 150, limit = 5): LeaderRow[] {
  return players
    .filter(isActive)
    .map((p) => ({ player: p, t: aggregate(filterRows(p, DEFAULT_FILTER)) }))
    .filter((x) => x.t.apps >= minApps)
    .map((x) => ({ player: x.player, value: x.t.goals / x.t.apps }))
    .sort((x, y) => y.value - x.value)
    .slice(0, limit);
}

export interface RisingStar { star: Player; age: number; goals: number; best: Player; bestGoals: number }

/**
 * Cầu thủ trẻ (≤ maxAge tuổi), mỗi người so với người ghi nhiều bàn nhất Ở CÙNG ĐỘ TUỔI trong số các cầu thủ lớn tuổi hơn.
 * Cùng độ tuổi tính như trang so sánh: chỉ các mùa bắt đầu khi cầu thủ chưa quá `age` tuổi.
 */
export function risingStars(players: Player[], now: Date, maxAge = 23, limit = 4): RisingStar[] {
  const goalsBy = (p: Player, age: number) => aggregate(filterRows(p, { ...DEFAULT_FILTER, maxAge: age })).goals;
  return players
    .filter((p) => isActive(p) && currentAge(p, now) <= maxAge)
    .map((star) => {
      const age = currentAge(star, now);
      const older = players.filter((p) => currentAge(p, now) > age).map((p) => ({ p, g: goalsBy(p, age) })).sort((x, y) => y.g - x.g)[0];
      return older ? { star, age, goals: goalsBy(star, age), best: older.p, bestGoals: older.g } : null;
    })
    .filter((x): x is RisingStar => x !== null && x.goals > 0)
    // Xếp theo mức "sớm" so với người giỏi nhất cùng tuổi, không theo số bàn tuyệt đối (người 23 tuổi luôn hơn người 19)
    .sort((x, y) => y.goals / Math.max(y.bestGoals, 1) - x.goals / Math.max(x.bestGoals, 1))
    .slice(0, limit);
}

export interface SuggestedPair { a: Player; b: Player; country: string }

/** "Huyền thoại vs người kế thừa": theo từng quốc gia, cầu thủ đã giải nghệ và đang thi đấu ghi nhiều bàn nhất. */
export function legacyPairs(players: Player[], skip: [string, string][] = [], limit = 4): SuggestedPair[] {
  const total = (p: Player) => aggregate(filterRows(p, DEFAULT_FILTER)).goals;
  const seen = new Set(skip.flatMap(([x, y]) => [`${x}|${y}`, `${y}|${x}`]));
  const byCountry = new Map<string, Player[]>();
  for (const p of players) byCountry.set(p.nationality, [...(byCountry.get(p.nationality) ?? []), p]);
  return [...byCountry.entries()]
    .map(([country, ps]) => {
      const top = (xs: Player[]) => [...xs].sort((x, y) => total(y) - total(x))[0];
      const legend = top(ps.filter((p) => !isActive(p)));
      const current = top(ps.filter(isActive));
      return legend && current ? { a: legend, b: current, country, sum: total(legend) + total(current) } : null;
    })
    .filter((x): x is SuggestedPair & { sum: number } => x !== null && !seen.has(`${x.a.slug}|${x.b.slug}`))
    .sort((x, y) => y.sum - x.sum)
    .slice(0, limit)
    .map(({ a, b, country }) => ({ a, b, country }));
}

/** Gói các dòng thành một chuỗi gọn để truyền vào island (mảng đối tượng bị tuần tự hóa rất dài trong HTML). */
export const packScorers = (rows: ScorerRow[]) =>
  rows.map((r) => [r.slug, r.name.replaceAll('|', ' '), r.active ? 1 : 0, ...r.goals, ...r.apps].join('|')).join('\n');

export const unpackScorers = (s: string): ScorerRow[] =>
  s.split('\n').filter(Boolean).map((line) => {
    const [slug, name, active, ...n] = line.split('|');
    const v = n.map(Number);
    return { slug, name, active: active === '1', goals: [v[0], v[1], v[2]], apps: [v[3], v[4], v[5]] };
  });
