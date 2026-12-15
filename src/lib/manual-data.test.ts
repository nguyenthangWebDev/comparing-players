import { describe, expect, it } from 'vitest';
import { validateFixtures, validateStandings } from './manual-data';

const fx = (o: object = {}) => ({ date: '2026-12-20T12:00:00Z', league: 'V.League 1', status: 'NS', home: { name: 'Hà Nội FC' }, away: { name: 'CAHN' }, ...o });
const row = (pos: number, name: string, o: object = {}) => ({ pos, team: { name }, played: 10, won: 6, draw: 2, lost: 2, gf: 18, ga: 9, gd: 9, points: 20, form: 'WWDLW', ...o });

describe('validateFixtures', () => {
  it('dữ liệu đúng chuẩn thì không có lỗi', () => {
    expect(validateFixtures({ fixtures: [fx(), fx({ status: 'FT', goals: { home: 2, away: 1 }, date: '2026-12-13T12:00:00Z' })] }).errors).toEqual([]);
  });
  it('bắt giờ không phải UTC, giải sai tên, trạng thái lạ', () => {
    const e = validateFixtures({ fixtures: [fx({ date: '2026-12-20 19:00', league: 'Vleague', status: 'Done' })] }).errors.map((x) => x.path);
    expect(e).toEqual(['fixtures[0].date', 'fixtures[0].league', 'fixtures[0].status']);
  });
  it('trận chưa đá không có tỷ số; trận xong phải có; không 0-0 giả', () => {
    expect(validateFixtures({ fixtures: [fx({ goals: { home: 0, away: 0 } })] }).errors[0].message).toContain('0-0');
    expect(validateFixtures({ fixtures: [fx({ status: 'FT' })] }).errors[0].message).toContain('phải có tỷ số');
  });
  it('bắt trận trùng và đội nhà = đội khách', () => {
    expect(validateFixtures({ fixtures: [fx(), fx({ date: '2026-12-20T15:00:00Z' })] }).errors[0].message).toContain('trùng');
    expect(validateFixtures({ fixtures: [fx({ away: { name: 'Viettel' } })] }).errors).toHaveLength(0);
    expect(validateFixtures({ fixtures: [fx({ away: { name: 'Hà Nội' } })] }).errors[0].message).toContain('trùng nhau'); // bỏ hậu tố FC khi so tên
    expect(validateFixtures({ fixtures: [fx({ away: { name: 'Hà Nội FC' } })] }).errors[0].message).toContain('trùng nhau');
  });
});

describe('validateStandings', () => {
  it('bảng đúng chuẩn', () => {
    expect(validateStandings({ tables: { 'V.League 1': { rows: [row(1, 'A'), row(2, 'B')] } } }).errors).toEqual([]);
  });
  it('bắt hiệu số/số trận sai, hạng không liên tục, form sai; trừ điểm chỉ cảnh báo', () => {
    const r = validateStandings({ tables: { 'V.League 1': { rows: [row(1, 'A', { gd: 5, form: 'WWXLL' }), row(3, 'B', { played: 11, points: 18 })] } } });
    const msgs = r.errors.map((e) => e.message).join('|');
    expect(msgs).toContain('gd (5)');
    expect(msgs).toContain('thứ hạng phải liên tục');
    expect(msgs).toContain('played (11)');
    expect(r.errors.some((e) => e.path.endsWith('.form'))).toBe(true);
    expect(r.warnings.some((w) => w.message.includes('trừ điểm'))).toBe(true);
  });
});
