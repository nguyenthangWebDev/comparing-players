import { describe, expect, it } from 'vitest';
import type { Player, SeasonRow } from './schema';
import {
  dropsMixedIntl,
  DEFAULT_FILTER, aggregate, ageAt, bySeason, compareTotals, cumulativeGoalsByAge,
  currentAge, decidedMetrics, filterRows, formatValue, lifeSpan, sameAgeLimit, seasonStart,
} from './stats';
import { allPairs, compareHref, pairSlug, parsePair } from './pairs';
import { filterFromParams, filterToParams } from './url-state';

const row = (o: Partial<SeasonRow>): SeasonRow => ({
  season: '2020-2021', team: 'A', teamType: 'club', competitionType: 'league', competition: 'L',
  apps: 10, starts: 10, minutes: 900, goals: 5, assists: 2, penaltyGoals: 1, freeKickGoals: 0, hatTricks: 0,
  xg: 4, xa: 2, ...o,
});

const mk = (slug: string, birthDate: string, seasons: SeasonRow[]): Player => ({
  slug, name: slug, fullName: slug, birthDate, nationality: 'XX', position: 'FW', currentTeam: 'A', externalIds: {},
  dataSource: { type: 'demo', updatedAt: '2026-01-01' }, seasons,
});

const now = new Date('2026-12-09T00:00:00Z');

describe('thời gian', () => {
  it('mùa kiểu châu Âu bắt đầu 1/8, mùa theo năm bắt đầu 1/1', () => {
    expect(seasonStart('2019-2020').toISOString().slice(0, 10)).toBe('2019-08-01');
    expect(seasonStart('2019').toISOString().slice(0, 10)).toBe('2019-01-01');
  });
  it('tính tuổi', () => {
    expect(Math.floor(ageAt('2000-07-21', new Date('2020-07-20T00:00:00Z')))).toBe(19);
    expect(Math.floor(ageAt('2000-07-21', new Date('2020-07-22T00:00:00Z')))).toBe(20);
  });
});

describe('filterRows', () => {
  const p = mk('p', '2000-01-01', [
    row({}),
    row({ competitionType: 'continental' }),
    row({ competitionType: 'club_friendly' }),
    row({ season: '2021', teamType: 'national', competitionType: 'intl_tournament' }),
    row({ season: '2021', teamType: 'national', competitionType: 'intl_friendly' }),
    row({ season: '2030-2031' }),
  ]);
  it('giao hữu CLB luôn bị loại; giao hữu ĐTQG mặc định được tính', () => {
    expect(filterRows(p, DEFAULT_FILTER)).toHaveLength(5);
    expect(filterRows(p, { ...DEFAULT_FILTER, includeFriendlies: false })).toHaveLength(4);
    expect(filterRows(p, DEFAULT_FILTER).some((r) => r.competitionType === 'club_friendly')).toBe(false);
  });
  it('đội trẻ / đội B mặc định không tính', () => {
    const q = mk('q', '2000-01-01', [row({ team: 'Barcelona B', reserve: true }), row({})]);
    expect(filterRows(q, DEFAULT_FILTER)).toHaveLength(1);
    expect(filterRows(q, { ...DEFAULT_FILTER, includeReserves: true })).toHaveLength(2);
  });
  it('ĐTQG không tách giao hữu (intl_mixed): tính mặc định, loại khi chỉ tính trận chính thức, và báo lại', () => {
    const m = mk('m', '2000-01-01', [row({}), row({ season: '2021', teamType: 'national', competitionType: 'intl_mixed' })]);
    expect(filterRows(m, DEFAULT_FILTER)).toHaveLength(2);
    expect(dropsMixedIntl(m, DEFAULT_FILTER)).toBe(false);
    expect(filterRows(m, { ...DEFAULT_FILTER, includeFriendlies: false })).toHaveLength(1);
    expect(dropsMixedIntl(m, { ...DEFAULT_FILTER, includeFriendlies: false })).toBe(true);
    expect(dropsMixedIntl(m, { ...DEFAULT_FILTER, competition: 'intl_tournament' })).toBe(true);
    expect(dropsMixedIntl(m, { ...DEFAULT_FILTER, scope: 'club', includeFriendlies: false })).toBe(false);
    expect(dropsMixedIntl(p, { ...DEFAULT_FILTER, includeFriendlies: false })).toBe(false);
  });
  it('lọc theo phạm vi và giải', () => {
    expect(filterRows(p, { ...DEFAULT_FILTER, scope: 'national' })).toHaveLength(2);
    expect(filterRows(p, { ...DEFAULT_FILTER, competition: 'continental' })).toHaveLength(1);
  });
  it('lọc theo tuổi: chỉ các mùa bắt đầu khi chưa quá maxAge', () => {
    // 2020-2021 bắt đầu lúc 20 tuổi, 2030-2031 lúc 30 tuổi
    expect(filterRows(p, { ...DEFAULT_FILTER, maxAge: 20 }).map((r) => r.season)).not.toContain('2030-2031');
    expect(filterRows(p, { ...DEFAULT_FILTER, maxAge: 19 })).toHaveLength(0);
  });
  it('giới hạn tuổi công bằng = tuổi của người trẻ hơn', () => {
    expect(sameAgeLimit(mk('a', '2007-07-13', [row({})]), mk('b', '1992-02-05', [row({})]), now)).toBe(19);
  });
});

describe('aggregate & compare', () => {
  it('cộng dồn và xG = null khi có dòng thiếu', () => {
    const t = aggregate([row({}), row({ season: '2021-2022', xg: undefined })]);
    expect(t.goals).toBe(10);
    expect(t.seasons).toBe(2);
    expect(t.xg).toBeNull();
  });
  it('rỗng thì không chia cho 0', () => {
    const cmp = compareTotals(aggregate([]), aggregate([row({})]));
    const gpg = cmp.find((c) => c.metric.key === 'goalsPerGame')!;
    expect(gpg.a).toBeNull();
    expect(gpg.winner).toBeNull();
  });
  it('"phút/bàn" thấp hơn là tốt hơn', () => {
    const cmp = compareTotals(aggregate([row({ goals: 10 })]), aggregate([row({ goals: 5 })]));
    expect(cmp.find((c) => c.metric.key === 'minutesPerGoal')!.winner).toBe('a');
    expect(cmp.find((c) => c.metric.key === 'goals')!.winner).toBe('a');
  });
  it('hòa theo giá trị hiển thị', () => {
    const cmp = compareTotals(aggregate([row({ apps: 300, goals: 100 })]), aggregate([row({ apps: 301, goals: 100 })]));
    expect(cmp.find((c) => c.metric.key === 'goalsPerGame')!.winner).toBe('tie');
  });
  it('định dạng', () => {
    expect(formatValue(1234, 'int')).toBe('1,234');
    expect(formatValue(2.345, 'signed1')).toBe('+2.3');
    expect(formatValue(-0.04, 'signed1')).toBe('0.0');
    expect(formatValue(null, 'dec2')).toBe('—');
    expect(formatValue(1234, 'int', 'vi-VN')).toBe('1.234');
    expect(formatValue(0.614, 'dec2', 'vi-VN')).toBe('0,61');
    expect(formatValue(0.614, 'dec2', 'es-ES')).toBe('0,61');
  });
});

describe('theo mùa & tuổi', () => {
  const p = mk('p', '2000-01-01', [
    row({ season: '2021-2022', goals: 3 }),
    row({ season: '2020-2021', goals: 5 }),
    row({ season: '2020-2021', competitionType: 'domestic_cup', goals: 1 }),
    row({ season: '2021', teamType: 'national', competitionType: 'intl_tournament', goals: 2 }),
  ]);
  it('gộp theo mùa, sắp xếp theo thời gian', () => {
    const s = bySeason(p, p.seasons);
    expect(s.map((x) => x.season)).toEqual(['2020-2021', '2021', '2021-2022']);
    expect(s[0].goals).toBe(6);
  });
  it('cộng dồn bàn thắng theo tuổi, kết thúc bằng tổng', () => {
    const pts = cumulativeGoalsByAge(p, p.seasons, now);
    expect(pts[0].goals).toBe(0);
    expect(pts.at(-1)!.goals).toBe(11);
    for (let i = 1; i < pts.length; i++) expect(pts[i].age).toBeGreaterThan(pts[i - 1].age);
  });
});

describe('URL', () => {
  it('cặp chuẩn hóa theo thứ tự chữ cái', () => {
    expect(pairSlug('rui', 'leo')).toBe('leo-vs-rui');
    expect(parsePair('leo-vs-rui')).toEqual(['leo', 'rui']);
    expect(parsePair('leo')).toBeNull();
    expect(allPairs(['c', 'a', 'b'])).toEqual([['a', 'b'], ['a', 'c'], ['b', 'c']]);
    // Cặp nổi bật (featured.json) có trang dựng sẵn; slug cặp theo thứ tự chữ cái
    expect(compareHref('cristiano-ronaldo', 'lionel-messi')).toBe('/compare/cristiano-ronaldo-vs-lionel-messi/');
    expect(compareHref('lionel-messi', 'cristiano-ronaldo')).toBe('/compare/cristiano-ronaldo-vs-lionel-messi/?swap=1');
    // Cặp khác: trang so sánh động
    expect(compareHref('pedri', 'kaka')).toBe('/compare/?a=pedri&b=kaka');
  });
  it('bộ lọc ↔ query string', () => {
    const f = { scope: 'club', competition: 'league', includeFriendlies: false, includeReserves: true, maxAge: 21 } as const;
    expect(filterFromParams(filterToParams(f))).toEqual(f);
    expect(filterToParams({ ...DEFAULT_FILTER, includeFriendlies: false }).toString()).toBe('friendlies=0');
    expect(filterFromParams(new URLSearchParams('friendlies=1')).includeFriendlies).toBe(true);
    expect(filterToParams(DEFAULT_FILTER).toString()).toBe('');
    expect(filterFromParams(new URLSearchParams('scope=hack&age=999')).scope).toBe('all');
  });
});

import { initials, normalize, searchPlayers, topScorers } from './search';
describe('tìm cầu thủ', () => {
  const items = [
    { slug: 'tomas', name: 'Tomás Arriaga', fullName: 'Tomás Arriaga Ruiz', team: 'Valdora CF' },
    { slug: 'leo', name: 'Leo Varela', fullName: 'Leonardo Varela Sosa', team: 'Harbor City SC' },
    { slug: 'rui', name: 'Rui Monteiro', fullName: 'Rui Alexandre Monteiro', team: 'Al-Fajr Club' },
  ];
  it('không phân biệt dấu', () => {
    expect(normalize('Tomás')).toBe('tomas');
    expect(searchPlayers(items, 'tomas').map((x) => x.slug)).toEqual(['tomas']);
  });
  it('ưu tiên khớp đầu tên, rồi đầu từ, rồi đội', () => {
    expect(searchPlayers(items, 'var').map((x) => x.slug)).toEqual(['leo']);
    expect(searchPlayers(items, 'r').map((x) => x.slug)).toEqual(['rui', 'tomas', 'leo']); // Rui: đầu tên; Tomás: từ "Ruiz"; Leo: chỉ chứa "r"
    expect(searchPlayers(items, 'harbor').map((x) => x.slug)).toEqual(['leo']);
    expect(searchPlayers(items, '').length).toBe(3);
  });
  it('chữ cái đầu', () => expect(initials('Tomás Arriaga Ruiz')).toBe('TA'));
  it('gợi ý khi chưa gõ: ghi nhiều bàn nhất, thiếu số bàn xếp cuối', () => {
    const g = [{ ...items[0], goals: 5 }, { ...items[1] }, { ...items[2], goals: 9 }];
    expect(topScorers(g, 2).map((x) => x.slug)).toEqual(['rui', 'tomas']);
    expect(searchPlayers(items, 'r', Infinity).length).toBe(3);
  });
});

describe('số liệu thiếu (nguồn chỉ có trận + bàn)', () => {
  const partial = (o: Partial<SeasonRow>): SeasonRow => {
    const { starts, minutes, assists, penaltyGoals, freeKickGoals, hatTricks, xg, xa, ...rest } = row(o);
    void starts; void minutes; void assists; void penaltyGoals; void freeKickGoals; void hatTricks; void xg; void xa;
    return rest;
  };
  it('một dòng thiếu là cả tổng thành null, không phải 0', () => {
    const t = aggregate([row({}), partial({ season: '2021-2022' })]);
    expect(t.goals).toBe(10);
    expect(t.apps).toBe(20);
    expect(t.assists).toBeNull();
    expect(t.minutes).toBeNull();
    expect(t.hatTricks).toBeNull();
  });
  it('chỉ số dựa trên trường thiếu không có người thắng', () => {
    const c = compareTotals(aggregate([partial({ goals: 9 })]), aggregate([partial({ goals: 7 })]));
    const by = (k: string) => c.find((x) => x.metric.key === k)!;
    expect(by('goals').winner).toBe('a');
    expect(by('goalsPerGame').a).toBeCloseTo(0.9);
    expect(by('gaPer90').winner).toBeNull();
    expect(by('assists').a).toBeNull();
  });
});

describe('tỷ số "dẫn x/y"', () => {
  it('không tính số trận: đá nhiều trận hơn không phải là hơn', () => {
    const c = compareTotals(aggregate([row({ apps: 50, goals: 5 })]), aggregate([row({ apps: 10, goals: 5 })]));
    expect(c.find((x) => x.metric.key === 'apps')!.winner).toBe('a');
    expect(decidedMetrics(c).some((x) => x.metric.key === 'apps')).toBe(false);
  });
});

describe('người đã mất', () => {
  it('tuổi = tuổi lúc mất, lifeSpan thay cho tuổi', () => {
    const p = { birthDate: '1927-04-01', deathDate: '2006-11-17' };
    expect(currentAge(p, new Date('2026-12-10'))).toBe(79);
    expect(lifeSpan(p)).toBe('1927\u2060–\u20602006\u00a0†');
    expect(lifeSpan({ birthDate: '2000-01-01' })).toBeNull();
  });
});
