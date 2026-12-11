import type { Player } from './schema';
import { DEFAULT_FILTER, aggregate, filterRows } from './stats';

const LINE: Record<string, string> = { GK: 'gk', CB: 'def', FB: 'def', DM: 'mid', CM: 'mid', AM: 'mid', W: 'att', FW: 'att', ST: 'att' };
const years = (p: Player) => {
  const ys = p.seasons.map((r) => Number(r.season.slice(0, 4)));
  return ys.length ? [Math.min(...ys), Math.max(...ys)] : [0, 0];
};

/**
 * Cầu thủ đáng so sánh với p: cùng tuyến (tiền đạo/tiền vệ/hậu vệ), cùng thời (sự nghiệp giao nhau),
 * cùng quốc tịch, số bàn sự nghiệp gần nhau. Dùng cho gợi ý ở trang hồ sơ.
 */
export function similarPlayers(p: Player, all: Player[], n = 8): Player[] {
  const goals = (x: Player) => aggregate(filterRows(x, DEFAULT_FILTER)).goals;
  const g = goals(p);
  const [a0, a1] = years(p);
  return all
    .filter((o) => o.slug !== p.slug)
    .map((o) => {
      const [b0, b1] = years(o);
      const overlap = Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
      const score = (LINE[o.position] === LINE[p.position] ? 2 : 0)
        + (o.nationality === p.nationality ? 1 : 0)
        + Math.min(overlap, 8) / 4
        - Math.abs(Math.log1p(goals(o)) - Math.log1p(g)) * 1.5;
      return { o, score };
    })
    .sort((x, y) => y.score - x.score || x.o.name.localeCompare(y.o.name))
    .slice(0, n)
    .map((x) => x.o);
}
