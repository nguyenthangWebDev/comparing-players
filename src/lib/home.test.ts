import { describe, expect, it } from 'vitest';
import type { Player, SeasonRow } from './schema';
import { featuredView, featuredViews, flipView } from './featured';
import { activeRateLeaders, currentClubSeason, legacyPairs, packScorers, risingStars, scorerRows, seasonLeaders, unpackScorers } from './home';
import { ageAtGoals, records } from './insights';

const row = (o: Partial<SeasonRow>): SeasonRow => ({
  season: '2020-2021', team: 'A', teamType: 'club', competitionType: 'league', competition: 'L',
  apps: 10, goals: 5, ...o,
} as SeasonRow);

const mk = (slug: string, birthDate: string, seasons: SeasonRow[], o: Partial<Player> = {}): Player => ({
  slug, name: slug.toUpperCase(), fullName: slug, birthDate, nationality: 'XX', position: 'FW', currentTeam: 'A', externalIds: {},
  dataSource: { type: 'wikipedia', updatedAt: '2026-01-01' }, seasons, ...o,
} as Player);

const now = new Date('2026-12-09T00:00:00Z');
const country = (c: string) => c;

// Già: 2 mùa khi 20 và 21 tuổi, rồi giải nghệ. Trẻ: đang 20 tuổi.
const old = mk('old', '1980-01-01', [
  row({ season: '2000-2001', goals: 30, apps: 30 }),
  row({ season: '2001-2002', goals: 40, apps: 30 }),
  row({ season: '2001', teamType: 'national', competitionType: 'intl_friendly', team: 'XX', goals: 3, apps: 4 }),
], { currentTeam: '' });
const young = mk('young', '2006-01-01', [
  row({ season: '2025-2026', goals: 20, apps: 30 }),
  row({ season: '2026-2027', goals: 10, apps: 12 }),
], { nationality: 'XX' });

describe('cặp nổi bật', () => {
  it('lật trái/phải cho đúng số liệu như khi tính theo chiều ngược lại', () => {
    const ab = featuredView(old, young, { fr: 'on', age: 'career', now, country });
    const ba = featuredView(young, old, { fr: 'on', age: 'career', now, country });
    expect(flipView(ab)).toEqual(ba);
  });

  it('cùng độ tuổi giới hạn theo người trẻ hơn', () => {
    const v = featuredView(old, young, { fr: 'on', age: 'sameAge', now, country });
    expect(v.ageLimit).toBe(20);
    // Người già: chỉ mùa bắt đầu khi ≤ 20 tuổi (2000-2001: 20 tuổi; 2001-2002: 21 tuổi → loại; ĐTQG 2001: 21 tuổi → loại)
    expect(v.score.find((c) => c.key === 'goals')).toMatchObject({ a: 30, b: 30 });
  });

  it('chỉ có bản "không giao hữu" khi tắt giao hữu thật sự đổi số liệu', () => {
    expect(featuredViews(old, young, now, country).frToggle).toBe(true);
    const noFr = mk('nf', '1980-01-01', [row({})]);
    const r = featuredViews(noFr, young, now, country);
    expect(r.frToggle).toBe(false);
    expect(Object.keys(r.views).sort()).toEqual(['on|career', 'on|sameAge']);
  });

  it('dẫn x/y không tính số trận', () => {
    const v = featuredView(old, young, { fr: 'on', age: 'career', now, country });
    const shown = [...v.score, ...v.extra].filter((c) => c.key !== 'apps');
    expect(v.decided).toBeLessThanOrEqual(shown.length);
    expect(v.wins[0] + v.wins[1]).toBe(v.decided);
  });
});

describe('ô trang chủ', () => {
  const players = [old, young, mk('mid', '1996-06-01', [row({ season: '2026-2027', goals: 4, apps: 160 }), row({ season: '2019-2020', goals: 100, apps: 10 })], { nationality: 'XX' })];

  it('top ghi bàn: tổng / CLB / ĐTQG và gói-mở gọn', () => {
    const rows = scorerRows(players);
    expect(rows.find((r) => r.slug === 'old')).toMatchObject({ active: false, goals: [73, 70, 3], apps: [64, 60, 4] });
    expect(unpackScorers(packScorers(rows))).toEqual(rows);
  });

  it('mùa hiện tại và người dẫn đầu mùa (chỉ người đang thi đấu)', () => {
    expect(currentClubSeason(players)).toBe('2026-2027');
    expect(seasonLeaders(players, '2026-2027').map((r) => [r.player.slug, r.value])).toEqual([['young', 10], ['mid', 4]]);
  });

  it('bàn/trận chỉ tính người đủ số trận', () => {
    expect(activeRateLeaders(players, 150).map((r) => r.player.slug)).toEqual(['mid']);
  });

  it('sao trẻ so với người giỏi nhất cùng tuổi trong số người lớn tuổi hơn', () => {
    const [s] = risingStars(players, now, 23);
    expect(s.star.slug).toBe('young');
    expect(s.age).toBe(20);
    expect(s.goals).toBe(30);
    // "mid" ở tuổi ≤ 20 chưa có mùa nào; "old" có 30 bàn
    expect([s.best.slug, s.bestGoals]).toEqual(['old', 30]);
  });

  it('huyền thoại vs hiện tại theo quốc gia, bỏ cặp đã có', () => {
    expect(legacyPairs(players).map((p) => [p.a.slug, p.b.slug])).toEqual([['old', 'mid']]);
    expect(legacyPairs(players, [['mid', 'old']])).toEqual([]);
  });

  it('tuổi cán mốc bàn thắng tính ở cuối mùa', () => {
    expect(ageAtGoals(old, 50)).toBeCloseTo(22.5, 1);
    expect(ageAtGoals(young, 100)).toBeNull();
    const kinds = records(players).map((r) => r.kind);
    expect(kinds).toContain('u21');
    expect(kinds).toContain('youngest100');
  });
});
