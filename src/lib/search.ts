/** Tìm kiếm không phân biệt dấu/hoa thường: "tomas" khớp "Tomás", "mbappe" khớp "Mbappé". */
export const normalize = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

export interface SearchItem {
  slug: string;
  name: string;
  fullName: string;
  team: string;
}

/** Xếp hạng: khớp đầu tên > đầu một từ > chứa trong tên/tên đầy đủ/đội. */
export function searchPlayers<T extends SearchItem>(items: T[], query: string, limit = 8): T[] {
  const q = normalize(query);
  if (!q) return items.slice(0, limit);
  const scored: { item: T; score: number }[] = [];
  for (const item of items) {
    const name = normalize(item.name);
    const full = normalize(item.fullName);
    const team = normalize(item.team);
    let score = -1;
    if (name.startsWith(q)) score = 3;
    else if (name.split(/\s+/).some((w) => w.startsWith(q)) || full.split(/\s+/).some((w) => w.startsWith(q))) score = 2;
    else if (name.includes(q) || full.includes(q)) score = 1;
    else if (team.includes(q)) score = 0;
    if (score >= 0) scored.push({ item, score });
  }
  return scored.sort((x, y) => y.score - x.score || x.item.name.localeCompare(y.item.name)).slice(0, limit).map((s) => s.item);
}

/** Cầu thủ nổi bật khi chưa gõ: ghi nhiều bàn nhất (thiếu số bàn xếp cuối). */
export function topScorers<T extends SearchItem & { goals?: number }>(items: T[], limit = 10): T[] {
  return [...items]
    .sort((x, y) => (y.goals ?? -1) - (x.goals ?? -1) || x.name.localeCompare(y.name))
    .slice(0, limit);
}

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');
