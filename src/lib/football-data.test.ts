import { describe, expect, it } from 'vitest';
import { mapMatch, mapStatus, mergeFixtures } from './football-data';

const m = (o: object = {}) => ({
  id: 1, utcDate: '2026-12-20T15:00:00Z', status: 'TIMED', matchday: 17,
  homeTeam: { name: 'Arsenal FC', crest: 'https://crests.football-data.org/57.png' }, awayTeam: { name: 'Chelsea FC' },
  score: { fullTime: { home: null, away: null } }, ...o,
});

describe('football-data', () => {
  it('đổi trạng thái sang mã ngắn', () => {
    expect([mapStatus('TIMED'), mapStatus('IN_PLAY'), mapStatus('FINISHED'), mapStatus('POSTPONED'), mapStatus('???')]).toEqual(['NS', 'LIVE', 'FT', 'PST', 'NS']);
  });
  it('trận chưa đá không có tỷ số (không phải 0–0), có logo khi API cho', () => {
    const f = mapMatch(m(), 'Premier League')!;
    expect(f.goals).toBeUndefined();
    expect(f.round).toBe('Regular Season - 17');
    expect(f.home.logo).toContain('57.png');
    expect(f.away.logo).toBeUndefined();
  });
  it('trận đã xong giữ tỷ số, kể cả 0–0', () => {
    const f = mapMatch(m({ status: 'FINISHED', score: { fullTime: { home: 0, away: 0 } } }), 'PL')!;
    expect(f.status).toBe('FT');
    expect(f.goals).toEqual({ home: 0, away: 0 });
  });
  it('bỏ trận chưa rõ đội', () => {
    expect(mapMatch(m({ homeTeam: { name: null } }), 'CL')).toBeNull();
  });
  it('gộp: nhập tay thắng khi trùng ngày + cặp đội, và được cấp id âm', () => {
    const api = [mapMatch(m(), 'PL')!];
    const out = mergeFixtures(api, [
      { date: '2026-12-20T18:00:00Z', league: 'PL', status: 'NS', home: { name: 'Arsenal' }, away: { name: 'Chelsea' }, venue: 'Sửa tay' },
      { date: '2026-12-21T01:00:00Z', league: 'MLS', status: 'NS', home: { name: 'Inter Miami' }, away: { name: 'LAFC' } },
    ]);
    expect(out).toHaveLength(2);
    expect(out[0].venue).toBe('Sửa tay');
    expect(out[1].id).toBeLessThan(0);
  });
});
