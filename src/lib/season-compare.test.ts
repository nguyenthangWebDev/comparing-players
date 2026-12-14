import { describe, expect, it } from 'vitest';
import { featured, milestones, sortMilestones, tally, totals } from './season-compare';
import type { Player, SeasonRow } from './schema';

const row = (season: string, competitionType: SeasonRow['competitionType'], apps: number, goals: number, team = 'Valdora CF'): SeasonRow =>
  ({ season, team, teamType: competitionType.startsWith('intl') ? 'national' : 'club', competitionType, competition: 'x', apps, goals }) as SeasonRow;
const A = { birthDate: '1990-01-01' } as Player;
const B = { birthDate: '1991-01-01' } as Player;

const ra = [row('2018-2019', 'league', 30, 20), row('2019-2020', 'league', 30, 25), row('2019-2020', 'domestic_cup', 5, 5), row('2020-2021', 'league', 10, 0)];
const rb = [row('2018-2019', 'league', 20, 20), row('2019-2020', 'league', 40, 20), row('2020-2021', 'league', 0, 0), row('2021-2022', 'league', 30, 30)];

describe('đối chiếu theo mốc', () => {
  const ms = milestones(A, ra, B, rb, 'club', 'season', 'goals');
  it('hợp hai bên; thiếu một bên thì không so sánh', () => {
    expect(ms.map((m) => m.key).sort()).toEqual(['2018-2019', '2019-2020', '2020-2021', '2021-2022']);
    const m22 = ms.find((m) => m.key === '2021-2022')!;
    expect(m22.a).toBeNull();
    expect(m22.comparable).toBe(false);
    expect(m22.lead).toBeNull();
  });
  it('0 là giá trị thật (khác thiếu): 0 bàn vs 0 bàn là hòa', () => {
    const m = ms.find((x) => x.key === '2020-2021')!;
    expect(m.comparable).toBe(true);
    expect(m.lead).toBeNull();
    expect(m.diff).toBe(0);
  });
  it('tổng kết chỉ đếm mốc so sánh được', () => {
    expect(tally(ms)).toEqual({ a: 1, tie: 2, b: 0 });
  });
  it('thẻ nổi bật: chênh tuyệt đối lớn nhất; đồng mức chọn mốc mới hơn; tất cả hòa → null', () => {
    expect(featured(ms)!.key).toBe('2019-2020'); // 30 vs 20
    const tied = ms.filter((m) => m.diff === 0);
    expect(featured(tied)).toBeNull();
    const eq = milestones(A, [row('2018-2019', 'league', 10, 5), row('2019-2020', 'league', 10, 5)], B, [row('2018-2019', 'league', 10, 3), row('2019-2020', 'league', 10, 3)], 'club', 'season', 'goals');
    expect(featured(eq)!.key).toBe('2019-2020');
  });
  it('bàn/trận: mẫu 0 → thiếu, đổi chỉ số tính lại thẻ nổi bật', () => {
    const r = milestones(A, ra, B, rb, 'club', 'season', 'ratio');
    expect(r.find((m) => m.key === '2020-2021')!.comparable).toBe(false); // B 0 trận
    expect(featured(r)!.key).toBe('2019-2020'); // 0.83 vs 0.50 → 0.33; ngang 2018-2019 (0.33) nhưng mới hơn
    expect(r.find((m) => m.key === '2018-2019')!.diff).toBe(0.33); // 0.67 vs 1.0
  });
  it('sắp xếp', () => {
    expect(sortMilestones(ms, 'newest')[0].key).toBe('2021-2022');
    expect(sortMilestones(ms, 'oldest')[0].key).toBe('2018-2019');
    expect(sortMilestones(ms, 'diff')[0].key).toBe('2019-2020');
    expect(sortMilestones(ms, 'diff').at(-1)!.comparable).toBe(false);
    expect(sortMilestones(ms, 'aHigh')[0].key).toBe('2019-2020');
    expect(sortMilestones(ms, 'bHigh')[0].key).toBe('2021-2022');
  });
  it('tổng: bàn/trận = tổng bàn / tổng trận, trên toàn bộ mốc', () => {
    const t = totals(ms, 'goals');
    expect([t.a, t.b, t.lead]).toEqual([50, 70, 'b']);
    const tr = totals(ms, 'ratio');
    expect(tr.a).toBe(0.67); // 50/75
  });
  it('theo tuổi gộp theo tuổi tròn đầu mùa', () => {
    const m = milestones(A, ra, B, rb, 'club', 'age', 'goals');
    expect(m.find((x) => x.key === '28')?.a?.goals).toBe(20);
  });
});
