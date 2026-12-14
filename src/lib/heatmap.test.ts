import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { heatCeiling, heatKeys, heatView, type HeatData } from './heatmap';

const cells = (o: Record<number, number>) => Array.from({ length: 384 }, (_, i) => o[i] ?? 0);
const g = (key: string, matches: number, a: Record<number, number>): HeatData['groups'][number] =>
  ({ key, national: false, seasons: ['2020'], matches, actions: cells(a), shots: cells({}), goals: cells({}) });
const d: HeatData = { slug: 'x', cols: 24, rows: 16, groups: [g('La Liga', 10, { 5: 2 }), g('World Cup', 4, { 5: 1, 6: 3 })] };

describe('bản đồ nhiệt', () => {
  it('gộp các giải, hoặc chọn một giải; không có dữ liệu ở giải đó → null', () => {
    const all = heatView(d, 'all')!;
    expect(all.matches).toBe(14);
    expect(all.actions[5]).toBe(3);
    expect(all.actions[6]).toBe(3);
    expect(heatView(d, 'World Cup')!.actions[5]).toBe(1);
    expect(heatView(d, 'Serie A')).toBeNull();
  });
  it('danh sách giải theo số trận giảm dần, gộp nhiều cầu thủ', () => {
    expect(heatKeys([d, null, { ...d, groups: [g('World Cup', 20, {})] }])).toEqual(['World Cup', 'La Liga']);
  });
  it('phân vị 98 không bị một ô đột biến kéo lên', () => {
    const many = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [i, 10]));
    expect(heatCeiling(cells({ ...many, 200: 5000 }))).toBe(10);
    expect(heatCeiling(cells({}))).toBe(1);
  });
});

describe('dữ liệu bản đồ nhiệt đã tạo', () => {
  const files = readdirSync('src/data/heatmaps').filter((f) => f.endsWith('.json'));
  it('mọi file hợp lệ: đúng kích thước lưới, số không âm, có ít nhất một giải', () => {
    expect(files.length).toBeGreaterThan(100);
    for (const f of files) {
      const h: HeatData = JSON.parse(readFileSync(`src/data/heatmaps/${f}`, 'utf8'));
      expect(h.slug + '.json').toBe(f);
      expect(h.groups.length).toBeGreaterThan(0);
      for (const grp of h.groups) {
        for (const k of ['actions', 'shots', 'goals'] as const) {
          expect(grp[k]).toHaveLength(h.cols * h.rows);
          expect(grp[k].every((n) => Number.isInteger(n) && n >= 0)).toBe(true);
        }
        // bàn ≤ cú sút ở từng ô; cú sút ≤ mọi pha bóng
        grp.goals.forEach((n, i) => { expect(n).toBeLessThanOrEqual(grp.shots[i]); expect(grp.shots[i]).toBeLessThanOrEqual(grp.actions[i]); });
      }
    }
  });
  it('khớp tên không nhầm người: Messi có La Liga, Ronaldo không có Serie A (không có trong dữ liệu mở)', () => {
    const messi: HeatData = JSON.parse(readFileSync('src/data/heatmaps/lionel-messi.json', 'utf8'));
    expect(messi.groups.map((x) => x.key)).toContain('La Liga');
    const cr: HeatData = JSON.parse(readFileSync('src/data/heatmaps/cristiano-ronaldo.json', 'utf8'));
    expect(cr.groups.map((x) => x.key)).not.toContain('Serie A');
  });
});
