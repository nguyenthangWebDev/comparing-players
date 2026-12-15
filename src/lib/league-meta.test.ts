import { describe, expect, it } from 'vitest';
import { flagUrl, leagueMeta, seasonLabel } from './league-meta';

describe('league-meta', () => {
  it('mùa châu Âu đổi vào tháng 7', () => {
    expect(seasonLabel('Premier League', '2026-12-15')).toBe('2026/2027');
    expect(seasonLabel('Premier League', '2027-03-01')).toBe('2026/2027');
    expect(seasonLabel('Premier League', '2027-07-01')).toBe('2027/2028');
  });
  it('giải theo năm dương lịch chỉ có một năm', () => {
    expect(seasonLabel('MLS', '2026-12-15')).toBe('2026');
    expect(seasonLabel('Major League Soccer', '2026-03-01')).toBe('2026');
  });
  it('cờ: xứ của Anh dùng gb-eng, giải châu Âu không có cờ, giải lạ không có thông tin', () => {
    expect(flagUrl(leagueMeta('Premier League')!.cc)).toContain('gb-eng.png');
    expect(flagUrl('EU')).toBeNull();
    expect(leagueMeta('Giải làng')).toBeNull();
  });
});
