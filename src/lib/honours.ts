import type { Honours, Player } from './schema';
import { compareValues, type MetricComparison } from './stats';

export type HonourKey = keyof Honours;

/** Danh hiệu tập thể (theo thứ tự hiển thị) và cá nhân. */
export const TEAM_HONOURS: HonourKey[] = ['trophies', 'league', 'continental', 'worldCup', 'intlMajor'];
export const INDIVIDUAL_HONOURS: HonourKey[] = ['ballonDor', 'worldBest', 'goldenShoe'];

/** Giá trị một danh hiệu; null khi nguồn không có mục danh hiệu (thiếu ≠ 0). */
export const honourOf = (p: Pick<Player, 'honours'>, k: HonourKey): number | null => p.honours?.[k] ?? null;

/**
 * So sánh danh hiệu hai cầu thủ. Bỏ dòng mà cả hai đều thiếu, và dòng giải cá nhân mà cả hai đều 0
 * (để bảng không đầy những "0 – 0" ít ý nghĩa). Không tính vào "dẫn x/y chỉ số".
 */
export function honourComparisons(a: Player, b: Player): MetricComparison[] {
  return [...TEAM_HONOURS, ...INDIVIDUAL_HONOURS]
    .map((k) => compareValues(
      { key: k, label: `honours.${k}`, group: 'volume', better: 'higher', format: 'int', value: () => null, counted: false },
      honourOf(a, k), honourOf(b, k),
    ))
    .filter((c) => {
      if (c.a === null && c.b === null) return false;
      if (INDIVIDUAL_HONOURS.includes(c.metric.key as HonourKey) && !c.a && !c.b) return false;
      return true;
    });
}
