import { describe, expect, it } from 'vitest';
import type { Match, Player } from '../src/lib/schema';
import { player as playerSchema } from '../src/lib/schema';
import { mergeMatches } from './merge';
import { findAnomalies } from './anomalies';
import { seasonFor, eachDay, addDays } from './dates';
import { generateDemoMatches } from './providers/demo';

const base: Player = playerSchema.parse({
  slug: 'p', name: 'P', fullName: 'P P', birthDate: '2000-01-01', nationality: 'AR', position: 'FW',
  currentTeam: 'Club A', externalIds: { demo: 'p' }, dataSource: { type: 'demo', updatedAt: '2026-01-01' },
  seasons: [{
    season: '2026-2027', team: 'Club A', teamType: 'club', competitionType: 'league', competition: 'Liga',
    apps: 10, starts: 8, minutes: 800, goals: 5, assists: 2, penaltyGoals: 1, freeKickGoals: 0, hatTricks: 0, xg: 4, xa: 2,
  }],
});

const m = (o: Partial<Match> = {}): Match => ({
  id: 'x1', date: '2026-12-06', season: '2026-2027', team: 'Club A', teamType: 'club', competitionType: 'league',
  competition: 'Liga', opponent: 'B', home: true, started: true, minutes: 90, goals: 1, assists: 0,
  penaltyGoals: 0, freeKickGoals: 0, xg: 0.7, xa: 0.1, ...o,
});

describe('mergeMatches', () => {
  it('cộng trận mới vào đúng dòng mùa', () => {
    const r = mergeMatches(base, [], [m({ goals: 3 })]);
    const row = r.player.seasons[0];
    expect([row.apps, row.starts, row.minutes, row.goals, row.hatTricks]).toEqual([11, 9, 890, 8, 1]);
    expect(row.xg).toBe(4.7);
    expect(r.added).toHaveLength(1);
  });
  it('idempotent: nạp lại cùng trận không đổi gì', () => {
    const once = mergeMatches(base, [], [m()]);
    const twice = mergeMatches(once.player, once.log, [m()]);
    expect(twice.player.seasons).toEqual(once.player.seasons);
    expect(twice.added).toHaveLength(0);
    expect(twice.updated).toHaveLength(0);
  });
  it('nguồn sửa số liệu: chỉ áp phần chênh lệch', () => {
    const once = mergeMatches(base, [], [m({ goals: 1 })]);
    const fixed = mergeMatches(once.player, once.log, [m({ goals: 2, assists: 1 })]);
    expect(fixed.player.seasons[0].goals).toBe(7);
    expect(fixed.player.seasons[0].assists).toBe(3);
    expect(fixed.player.seasons[0].apps).toBe(11);
    expect(fixed.updated).toHaveLength(1);
  });
  it('trận ở giải/mùa mới tạo dòng mới; thiếu xG làm dòng thành "không đầy đủ"', () => {
    const r = mergeMatches(base, [], [m({ id: 'c1', competitionType: 'continental', competition: 'Cup', xg: undefined })]);
    expect(r.player.seasons).toHaveLength(2);
    expect(r.player.seasons[1].apps).toBe(1);
    expect(r.player.seasons[1].xg).toBeUndefined();
    expect(() => playerSchema.parse(r.player)).not.toThrow();
  });
  it('không làm thay đổi dữ liệu đầu vào', () => {
    mergeMatches(base, [], [m()]);
    expect(base.seasons[0].apps).toBe(10);
  });
});

describe('findAnomalies', () => {
  it('trận bình thường không bị gắn cờ', () => expect(findAnomalies(base, m(), '2026-12-09')).toEqual([]));
  it('gắn cờ số liệu lạ', () => {
    expect(findAnomalies(base, m({ goals: 7 }), '2026-12-09')).toHaveLength(1);
    expect(findAnomalies(base, m({ date: '2026-12-20' }), '2026-12-09')).toHaveLength(1);
    expect(findAnomalies(base, m({ team: 'Club Z' }), '2026-12-09')[0]).toMatch(/đội mới/);
    expect(findAnomalies(base, m({ season: '2026' }), '2026-12-09')[0]).toMatch(/định dạng mùa/);
    expect(findAnomalies(base, m({ competition: 'Copa Nueva', competitionType: 'domestic_cup' }), '2026-12-09')[0]).toMatch(/giải mới/);
    expect(findAnomalies(base, m({ teamType: 'national', team: 'BR', competitionType: 'intl_qualifier' }), '2026-12-09')[0]).toMatch(/quốc tịch/);
  });
});

describe('ngày & nguồn giả lập', () => {
  it('nhãn mùa', () => {
    expect(seasonFor('2026-07-31', 'split')).toBe('2025-2026');
    expect(seasonFor('2026-08-01', 'split')).toBe('2026-2027');
    expect(seasonFor('2026-08-01', 'calendar')).toBe('2026');
    expect([...eachDay('2026-12-30', '2027-01-02')]).toHaveLength(4);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
  it('tất định và đúng schema', () => {
    const a = generateDemoMatches(base, '2026-11-01', '2026-11-30');
    expect(a).toEqual(generateDemoMatches(base, '2026-11-01', '2026-11-30'));
    expect(a.length).toBeGreaterThan(2);
    const r = mergeMatches(base, [], a as Match[]);
    expect(() => playerSchema.parse(r.player)).not.toThrow();
  });
});
