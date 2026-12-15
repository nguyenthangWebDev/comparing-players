import { describe, expect, it } from 'vitest';
import { nextFixture, phaseOf, roundNumber, teamKey, type Fixture } from './fixtures';

const fx = (id: number, date: string, home: string, away: string, status = 'NS'): Fixture =>
  ({ id, date, league: 'L', status, home: { name: home }, away: { name: away } });
const now = new Date('2026-12-14T12:00:00Z');

describe('lịch thi đấu', () => {
  it('chuẩn hóa tên đội để ghép', () => {
    expect(teamKey('Al-Nassr')).toBe(teamKey('Al Nassr'));
    expect(teamKey('Paris Saint-Germain FC')).toBe('parissaintgermain');
    expect(teamKey('Atlético Madrid')).toBe('atleticomadrid');
  });
  it('chọn trận chưa đá gần nhất, bỏ trận đã xong/hủy và trận quá cũ', () => {
    const list = [
      fx(1, '2026-12-10T19:00:00Z', 'Inter Miami', 'X', 'FT'),
      fx(2, '2026-12-20T19:00:00Z', 'Y', 'Inter Miami'),
      fx(3, '2026-12-15T19:00:00Z', 'Inter Miami', 'Z'),
      fx(4, '2026-12-12T19:00:00Z', 'Inter Miami', 'W', 'NS'), // quá hạn mà vẫn NS → bỏ
      fx(5, '2026-12-13T19:00:00Z', 'Inter Miami', 'V', 'CANC'),
    ];
    const r = nextFixture('Inter Miami', list, now)!;
    expect(r.fixture.id).toBe(3);
    expect(r.home).toBe(true);
    expect(nextFixture('Y', list, now)!.home).toBe(true);
    expect(nextFixture('Nobody', list, now)).toBeNull();
    expect(nextFixture('', list, now)).toBeNull();
  });
  it('trận đang đá vẫn được tính, hoãn thì giữ nếu còn ở tương lai', () => {
    const live = fx(1, '2026-12-14T11:00:00Z', 'A', 'B', '2H');
    expect(nextFixture('A', [live], now)!.fixture.id).toBe(1);
    const pst = fx(2, '2026-12-16T11:00:00Z', 'A', 'B', 'PST');
    expect(phaseOf('PST')).toBe('postponed');
    expect(nextFixture('A', [pst], now)!.fixture.id).toBe(2);
  });
  it('số vòng', () => {
    expect(roundNumber('Regular Season - 17')).toBe(17);
    expect(roundNumber('Quarter-finals')).toBeNull();
    expect(roundNumber(undefined)).toBeNull();
  });
});
