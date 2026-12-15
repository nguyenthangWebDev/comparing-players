import { describe, expect, it } from 'vitest';
import type { SeasonRow } from '../src/lib/schema';
import { normTeam, overlay, teamMatcher } from './overlay';

const R = (o: Partial<SeasonRow>): SeasonRow => ({
  season: '2024-2025', team: 'Manchester City', teamType: 'club', competitionType: 'league', competition: 'Premier League',
  apps: 31, goals: 22, ...o,
});

describe('ghép số liệu bổ sung', () => {
  it('nguồn phụ có trận nhưng 0 phút (không có chi tiết) → không ghép, để trống thay vì ghi 0', () => {
    const r = overlay([R({ apps: 2, goals: 0 })], [R({ apps: 2, goals: 0, starts: 0, minutes: 0, assists: 0, penaltyGoals: 0 })]);
    expect(r.rows[0]).toEqual(R({ apps: 2, goals: 0 }));
    expect(r.skipped[0].reason).toContain('0 phút');
  });
  it('khớp khi bàn bằng nhau, trận lệch ≤ 1; giữ trận/bàn của nguồn chính', () => {
    const { rows, matched, skipped } = overlay([R({})], [R({ apps: 32, starts: 31, minutes: 2741, assists: 3, penaltyGoals: 3 })]);
    expect(rows[0]).toEqual(R({ starts: 31, minutes: 2741, assists: 3, penaltyGoals: 3 }));
    expect(matched).toHaveLength(1);
    expect(skipped).toEqual([]);
  });

  it('đá chính không vượt số trận của nguồn chính', () => {
    expect(overlay([R({ apps: 30 })], [R({ apps: 31, starts: 31, assists: 1 })]).rows[0].starts).toBe(30);
  });

  it('lệch bàn hoặc lệch trận > 1 → không ghép, báo lý do', () => {
    const a = overlay([R({})], [R({ goals: 21, assists: 3 })]);
    expect(a.rows[0].assists).toBeUndefined();
    expect(a.skipped[0].reason).toMatch(/lệch/);
    expect(overlay([R({})], [R({ apps: 33, assists: 3 })]).rows[0].assists).toBeUndefined();
  });

  it('nguồn phụ nhiều dòng cùng khóa → cộng; siêu cúp và Club World Cup chung nhóm "Other"', () => {
    const wiki = R({ competitionType: 'super_cup', competition: 'Other', apps: 3, goals: 2 });
    const api = [
      R({ competitionType: 'super_cup', competition: 'UEFA Super Cup', apps: 1, goals: 1, assists: 0, minutes: 90 }),
      R({ competitionType: 'club_world', competition: 'FIFA Club World Cup', apps: 2, goals: 1, assists: 1, minutes: 150 }),
    ];
    expect(overlay([wiki], api).rows[0]).toMatchObject({ assists: 1, minutes: 240 });
  });

  it('một phần không có số → tổng để trống, không coi là 0', () => {
    const api = [R({ apps: 20, goals: 12, assists: 2 }), R({ apps: 11, goals: 10 })];
    const out = overlay([R({})], api).rows[0];
    expect(out.assists).toBeUndefined();
  });

  it('nguồn chính có nhiều dòng cùng khóa, hoặc không có dòng → bỏ qua', () => {
    const two = overlay([R({ competition: 'A' }), R({ competition: 'B' })], [R({ assists: 1 })]);
    expect(two.rows.every((r) => r.assists === undefined)).toBe(true);
    expect(two.skipped[0].reason).toMatch(/2 dòng/);
    expect(overlay([R({})], [R({ season: '2022-2023', assists: 1 })]).skipped[0].reason).toMatch(/không có dòng/);
  });

  it('tên đội giữa các nguồn', () => {
    expect(normTeam('Bayern München')).toBe('bayern munich');
    expect(normTeam('Paris Saint-Germain F.C.')).toBe('paris saint germain');
    const m = teamMatcher(['Tottenham Hotspur', 'Bayern Munich', 'Manchester City', 'Manchester United', 'Inter Miami']);
    expect(m('Tottenham')).toBe('Tottenham Hotspur');
    expect(m('Bayern München')).toBe('Bayern Munich');
    expect(m('Manchester City')).toBe('Manchester City');
    expect(m('Manchester')).toBeNull(); // hai ứng viên → không đoán
    expect(m('Inter')).toBe('Inter Miami');
    expect(m('Chelsea')).toBeNull();
  });
});
