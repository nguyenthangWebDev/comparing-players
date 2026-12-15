export interface HeatGroup {
  key: string;
  national: boolean;
  seasons: string[];
  matches: number;
  actions: number[];
  shots: number[];
  goals: number[];
}
export interface HeatData { slug: string; cols: number; rows: number; groups: HeatGroup[] }
export type HeatView = { matches: number; seasons: string[]; actions: number[]; shots: number[]; goals: number[] };

/** Gộp các nhóm giải (hoặc "all" = tất cả). Trả null nếu cầu thủ không có dữ liệu ở giải đã chọn. */
export function heatView(d: HeatData, key: string): HeatView | null {
  const gs = key === 'all' ? d.groups : d.groups.filter((g) => g.key === key);
  if (!gs.length) return null;
  const n = d.cols * d.rows;
  const sum = (f: 'actions' | 'shots' | 'goals') => Array.from({ length: n }, (_, i) => gs.reduce((s, g) => s + g[f][i], 0));
  return {
    matches: gs.reduce((s, g) => s + g.matches, 0),
    seasons: [...new Set(gs.flatMap((g) => g.seasons))].sort(),
    actions: sum('actions'), shots: sum('shots'), goals: sum('goals'),
  };
}

/** Giá trị "đỏ nhất" của bản đồ: phân vị 98 của các ô có số liệu, để vài ô đột biến không làm cả sân nhạt. */
export function heatCeiling(cells: number[]): number {
  const v = cells.filter((x) => x > 0).sort((a, b) => a - b);
  return v.length ? v[Math.min(v.length - 1, Math.floor(v.length * 0.98))] : 1;
}

/** Các nhóm giải xuất hiện ở ít nhất một cầu thủ, theo tổng số trận giảm dần. */
export function heatKeys(ds: (HeatData | null)[]): string[] {
  const t = new Map<string, number>();
  for (const d of ds) for (const g of d?.groups ?? []) t.set(g.key, (t.get(g.key) ?? 0) + g.matches);
  return [...t.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
}
