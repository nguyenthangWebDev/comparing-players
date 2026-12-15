import { describe, expect, it } from 'vitest';
import { hasZones, mapStandings, zoneOf } from './standings';

const row = (position: number, name: string, form: string | null = 'W,D,L') => ({
  position, team: { name, crest: 'https://c/1.png' }, playedGames: 10, won: 5, draw: 3, lost: 2,
  points: 18, goalsFor: 15, goalsAgainst: 9, goalDifference: 6, form,
});

describe('standings', () => {
  it('lấy bảng TOTAL, ghép phong độ, đặt mùa', () => {
    const t = mapStandings({
      season: { startDate: '2026-08-15', endDate: '2027-05-23' },
      standings: [{ type: 'HOME', table: [row(1, 'X')] }, { type: 'TOTAL', table: [row(1, 'Arsenal FC'), row(2, 'Chelsea FC', null)] }],
    })!;
    expect(t.season).toBe('2026/2027');
    expect(t.rows.map((r) => r.team.name)).toEqual(['Arsenal FC', 'Chelsea FC']);
    expect(t.rows[0].form).toBe('WDL');
    expect(t.rows[1].form).toBe('');
  });
  it('giải theo năm dương lịch chỉ có một năm; thiếu bảng → null', () => {
    expect(mapStandings({ season: { startDate: '2026-01-01', endDate: '2026-12-31' }, standings: [{ type: 'TOTAL', table: [row(1, 'A')] }] })!.season).toBe('2026');
    expect(mapStandings({ standings: [] })).toBeNull();
  });
  it('vùng xếp hạng: đầu bảng đi cúp, cuối bảng xuống hạng, giải lạ không tô', () => {
    expect([1, 4, 5, 6, 17, 18, 20].map((p) => zoneOf('Premier League', p, 20))).toEqual(['cl', 'cl', 'el', null, null, 'rel', 'rel']);
    expect(zoneOf('Ligue 1', 18, 18)).toBe('rel');
    expect(zoneOf('MLS', 1, 30)).toBeNull();
    expect(hasZones('Serie A')).toBe(true);
  });
});

import { baseLeague as _bl, tablesOf as _to } from './standings';
describe('nhóm bảng', () => {
  const t = (n: number) => ({ rows: Array.from({ length: n }, () => ({}) as never) });
  it('gom theo giải gốc', () => {
    const tables = { 'Shopee Cup - Group A': t(1), 'Shopee Cup - Group B': t(2), MLS: t(3) } as never;
    expect(_bl('Shopee Cup - Group A')).toBe('Shopee Cup');
    expect(_to(tables, 'Shopee Cup').map((g) => g.label)).toEqual(['Group A', 'Group B']);
    expect(_to(tables, 'MLS')[0].label).toBe('');
  });
});

import { fillForm as _ff } from './standings';
describe('fillForm', () => {
  const row = (name: string, played: number) => ({ pos: 1, team: { name }, played, won: 0, draw: 0, lost: 0, gf: 0, ga: 0, gd: 0, points: 0, form: '' });
  const m = (d: string, h: string, a: string, x: number, y: number, stage = 'REGULAR_SEASON') =>
    ({ utcDate: d, status: 'FINISHED', stage, homeTeam: { name: h }, awayTeam: { name: a }, score: { fullTime: { home: x, away: y } } });
  const ms = [m('2026-08-03', 'A', 'B', 0, 0), m('2026-08-01', 'A', 'B', 2, 1), m('2026-08-05', 'B', 'A', 3, 0), m('2026-07-01', 'A', 'Z', 1, 0, 'QUALIFICATION')];
  it('tính cũ → mới, bỏ vòng loại', () => {
    const t = _ff({ rows: [row('A', 3), row('B', 3)] }, ms);
    expect(t.rows.map((r) => r.form)).toEqual(['WDL', 'LDW']);
  });
  it('thiếu trận → để trống', () => {
    expect(_ff({ rows: [row('A', 4)] }, ms).rows[0].form).toBe('');
  });
  it('lấy 5 trận cuối', () => {
    const many = Array.from({ length: 7 }, (_, i) => m(`2026-08-1${i}`, 'A', 'B', i % 2, 0));
    expect(_ff({ rows: [row('A', 7)] }, many).rows[0].form).toBe('DWDWD');
  });
});
