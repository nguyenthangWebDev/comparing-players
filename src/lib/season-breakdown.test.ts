import { describe, expect, it } from 'vitest';
import { seasonBreakdown } from './season-breakdown';
import type { Player, SeasonRow } from './schema';

const row = (season: string, competitionType: SeasonRow['competitionType'], apps: number, goals: number, team = 'Valdora CF'): SeasonRow =>
  ({ season, team, teamType: competitionType.startsWith('intl') ? 'national' : 'club', competitionType, competition: 'x', apps, goals }) as SeasonRow;
const p = { birthDate: '1990-06-01' } as Player;

describe('bảng theo mùa tách theo nhóm giải', () => {
  const rows = [
    row('2019-2020', 'league', 30, 20), row('2019-2020', 'domestic_cup', 4, 3), row('2019-2020', 'super_cup', 1, 1),
    row('2020-2021', 'league', 28, 15), row('2020-2021', 'continental', 8, 6),
    row('2020', 'intl_mixed', 9, 4, 'AR'),
  ];
  it('CLB: cột VĐQG / Cúp / Châu lục, siêu cúp gộp vào Cúp, không có trận thì để trống (không phải 0)', () => {
    const bd = seasonBreakdown(p, rows, 'club');
    expect(bd.cols).toEqual(['league', 'cups', 'continental']);
    expect(bd.seasons.map((s) => s.season)).toEqual(['2019-2020', '2020-2021']);
    expect(bd.seasons[0].by).toEqual({ league: { apps: 30, goals: 20 }, cups: { apps: 5, goals: 4 } });
    expect(bd.seasons[1].by.cups).toBeUndefined();
    expect(bd.totals.league).toEqual({ apps: 58, goals: 35 });
  });
  it('ĐTQG không lẫn mùa CLB', () => {
    const bd = seasonBreakdown(p, rows, 'national');
    expect(bd.cols).toEqual(['mixed']);
    expect(bd.seasons.map((s) => [s.season, s.goals])).toEqual([['2020', 4]]);
  });
});

import { byAge } from './season-breakdown';
describe('gộp theo tuổi', () => {
  it('tuổi tròn lúc bắt đầu mùa; 2 mùa cùng tuổi thì cộng dồn', () => {
    const m = byAge({ birthDate: '1990-09-01' } as Player, [
      row('2019', 'league', 10, 5, 'Harbor City SC'),
      row('2019-2020', 'league', 20, 8),
      row('2020-2021', 'league', 30, 12),
    ]);
    expect([...m.keys()]).toEqual([28, 29]); // 01/01/2019 và 01/08/2019 đều 28 tuổi
    expect(m.get(28)).toEqual({ apps: 30, goals: 13, teams: ['Harbor City SC', 'Valdora CF'], seasons: ['2019', '2019-2020'] });
  });
});
