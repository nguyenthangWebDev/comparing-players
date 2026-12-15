import { afterEach, describe, expect, it } from 'vitest';
import { player as playerSchema, match as matchSchema, seasonRow } from '../../../src/lib/schema';
import { AccountError, ApiFootballClient, PlanError, QuotaError, throwOnApiErrors } from './client';
import { candidateSeasons, createApiFootballProvider, parseSeasonList } from './provider';
import { classifyLeague, countryCode, matchFromFixture, seasonLabel, seasonRowFromStats } from './mapping';

// Phản hồi mẫu theo đúng dạng của API-Football v3 (rút gọn).
const fixture = (id: number, date: string, season = 2024, league = { id: 39, name: 'Premier League', type: 'League' }) => ({
  fixture: { id, date: `${date}T15:00:00+00:00`, timestamp: Date.parse(date) / 1000, status: { short: 'FT' } },
  league: { ...league, season },
  teams: { home: { id: 50, name: 'Manchester City' }, away: { id: 42, name: 'Arsenal' } },
});
const playerStats = (playerId: number, o: { minutes: number | null; sub?: boolean; goals?: number | null; assists?: number | null; pens?: number }) => ([{
  team: { id: 50, name: 'Manchester City' },
  players: [{
    player: { id: playerId, name: 'X' },
    statistics: [{
      games: { minutes: o.minutes, substitute: o.sub ?? false, position: 'F' },
      goals: { total: o.goals ?? null, conceded: 0, assists: o.assists ?? null, saves: null },
      penalty: { won: null, commited: null, scored: o.pens ?? 0, missed: 0, saved: null },
    }],
  }],
}]);

const P = (slug: string, apiId: number, extra: object = {}) => playerSchema.parse({
  slug, name: slug, fullName: slug, birthDate: '2000-07-21', nationality: 'NO', position: 'ST', currentTeam: 'Manchester City',
  externalIds: { apiFootball: apiId, apiFootballTeam: 50, ...extra },
  dataSource: { type: 'import', updatedAt: '2025-01-01' },
  seasons: [{ season: '2023-2024', team: 'Manchester City', teamType: 'club', competitionType: 'league', competition: 'Premier League',
    apps: 31, starts: 29, minutes: 2550, goals: 27, assists: 5, penaltyGoals: 7, freeKickGoals: 0, hatTricks: 2 }],
});

function mockApi(routes: (path: string, q: URLSearchParams) => { status?: number; body: any }) {
  const calls: string[] = [];
  const fetch = (async (input: string | URL) => {
    const url = new URL(String(input));
    calls.push(url.pathname + url.search);
    const r = routes(url.pathname, url.searchParams);
    return new Response(JSON.stringify({ errors: [], paging: { current: 1, total: 1 }, ...r.body }), {
      status: r.status ?? 200,
      headers: { 'x-ratelimit-requests-remaining': '77' },
    });
  }) as typeof globalThis.fetch;
  return { fetch, calls };
}

const sleeps: number[] = [];
const client = (fetch: typeof globalThis.fetch, extra: object = {}) =>
  new ApiFootballClient({ key: 'test', fetch, minIntervalMs: 6500, sleep: async (ms) => { sleeps.push(ms); }, ...extra });

afterEach(() => {
  delete process.env.API_FOOTBALL_SEASONS;
  sleeps.length = 0;
});

describe('ánh xạ giải', () => {
  it('dùng bảng mã giải khi có', () => {
    expect(classifyLeague({ id: 2, name: 'UEFA Champions League', type: 'Cup' }, 'club')).toEqual({ type: 'continental', guessed: false });
    expect(classifyLeague({ id: 48, name: 'League Cup', type: 'Cup' }, 'club').type).toBe('league_cup');
  });
  it('đoán theo tên khi chưa có mã', () => {
    const g = (name: string, type = 'Cup', t: 'club' | 'national' = 'club') => classifyLeague({ id: 99999, name, type }, t).type;
    expect(g('Taça de Portugal')).toBe('domestic_cup');
    expect(g('Super Cup')).toBe('super_cup');
    expect(g('Eliteserien', 'League')).toBe('league');
    expect(g('Club Friendlies')).toBe('club_friendly');
    expect(g('World Cup - Qualification Europe', 'Cup', 'national')).toBe('intl_qualifier');
    expect(g('Friendlies', 'Cup', 'national')).toBe('intl_friendly');
    expect(classifyLeague({ id: 99999, name: 'x', type: 'League' }, 'club').guessed).toBe(true);
  });
  it('mã giải đội tuyển không áp cho CLB', () => {
    // Friendlies (10) là của đội tuyển; nếu gặp ở CLB thì phải đoán lại, không gán intl_*
    expect(classifyLeague({ id: 10, name: 'Friendlies', type: 'Cup' }, 'club').type).toBe('club_friendly');
  });
});

describe('nhãn mùa', () => {
  const L = (date: string, apiSeason: number, leagueId = 39, extra = {}) => seasonLabel({ teamType: 'club', date, apiSeason, leagueId, ...extra });
  it('mùa châu Âu: năm bắt đầu theo API', () => {
    expect(L('2024-08-17', 2024)).toBe('2024-2025');
    expect(L('2025-03-01', 2024)).toBe('2024-2025');
    expect(L('2024-07-20', 2024, 667)).toBe('2024-2025'); // giao hữu tiền mùa vẫn thuộc mùa mới
  });
  it('giải theo năm', () => {
    expect(L('2024-03-02', 2024, 253)).toBe('2024');
    expect(L('2024-03-02', 2024, 77777)).toBe('2024'); // nửa đầu đúng năm bắt đầu → kiểu năm
    expect(L('2024-10-02', 2024, 39, { existingFormat: 'calendar' })).toBe('2024');
  });
  it('đội tuyển: theo năm của trận', () => {
    expect(seasonLabel({ teamType: 'national', date: '2024-09-05', apiSeason: 2026, leagueId: 32 })).toBe('2024');
  });
  it('mã quốc gia', () => {
    expect(countryCode('Norway')).toBe('NO');
    expect(countryCode('England')).toBe('GB-ENG');
    expect(countryCode('Korea Republic')).toBe('KR');
    expect(countryCode('Atlantis')).toBeNull();
  });
});

describe('chuyển trận', () => {
  const base = { playerId: 1100, team: 'Manchester City', teamId: 50, teamType: 'club' as const };
  it('trận đá chính có bàn, null → 0, kết quả hợp lệ theo schema', () => {
    const stat = playerStats(1100, { minutes: 90, goals: 2, assists: null, pens: 1 })[0].players[0].statistics[0];
    const r = matchFromFixture({ ...base, fixture: fixture(1, '2024-08-18'), stat })!;
    expect(r.match).toMatchObject({ id: 'apifootball:1:1100', season: '2024-2025', home: true, opponent: 'Arsenal', started: true, goals: 2, assists: 0, penaltyGoals: 1 });
    expect(matchSchema.parse(r.match)).toBeTruthy();
  });
  it('không ra sân → null', () => {
    const stat = playerStats(1100, { minutes: null, sub: true })[0].players[0].statistics[0];
    expect(matchFromFixture({ ...base, fixture: fixture(1, '2024-08-18'), stat })).toBeNull();
  });
});

describe('thống kê mùa', () => {
  it('ra dòng mùa hợp lệ', () => {
    const row = seasonRowFromStats({
      team: { id: 50, name: 'Manchester City' }, league: { id: 39, name: 'Premier League', type: 'League', season: 2022 },
      games: { appearences: 35, lineups: 33, minutes: 2769 }, goals: { total: 36, assists: 8 }, penalty: { scored: 7 },
    }, { nationality: 'NO' })!;
    expect(row).toMatchObject({ season: '2022-2023', team: 'Manchester City', competitionType: 'league', apps: 35, starts: 33, goals: 36, penaltyGoals: 7 });
    expect(seasonRow.parse(row)).toBeTruthy();
  });
  it('đội tuyển → mã quốc gia, mùa theo năm', () => {
    const row = seasonRowFromStats({
      team: { id: 1090, name: 'Norway' }, league: { id: 5, name: 'UEFA Nations League', type: 'Cup', season: 2022 },
      games: { appearences: 4, lineups: 4, minutes: 360 }, goals: { total: 4, assists: null }, penalty: { scored: 1 },
    }, { nationality: 'NO', nationalTeamId: 1090, nationalYear: () => 2022 })!;
    expect(row).toMatchObject({ season: '2022', team: 'NO', teamType: 'national', competitionType: 'intl_tournament' });
    expect(seasonRow.parse(row)).toBeTruthy();
  });
  // Dữ liệu thật (Haaland, /players?id=1100&season=2024): vòng loại World Cup 2026 mang nhãn mùa 2024
  // nhưng đá năm 2025 — phải ra dòng năm 2025, không phải 2024.
  const wcq = {
    team: { id: 1090, name: 'Norway' }, league: { id: 32, name: 'World Cup - Qualification Europe', type: 'Cup', season: 2024 },
    games: { appearences: 8, lineups: 8, minutes: 706 }, goals: { total: 16, assists: 2 }, penalty: { scored: 0 },
  };
  it('đội tuyển: năm lấy theo ngày đá thật, không theo nhãn mùa của API', () => {
    const years = new Map([['32|2024', 2025], ['5|2024', 2024]]);
    const row = seasonRowFromStats(wcq, { nationality: 'NO', nationalTeamId: 1090, nationalYear: (l, s) => years.get(`${l}|${s}`) ?? null })!;
    expect(row.season).toBe('2025');
  });
  it('đội tuyển: giải trải qua nhiều năm (không tách được số tổng) → bỏ dòng; thiếu lịch → báo lỗi', () => {
    expect(seasonRowFromStats(wcq, { nationality: 'NO', nationalTeamId: 1090, nationalYear: () => null })).toBeNull();
    expect(() => seasonRowFromStats(wcq, { nationality: 'NO', nationalTeamId: 1090 })).toThrow();
  });
  it('API không có bàn đá phạt / hat-trick → để trống, không ghi 0', () => {
    const row = seasonRowFromStats(wcq, { nationality: 'NO', nationalTeamId: 1090, nationalYear: () => 2025 })!;
    expect('freeKickGoals' in row).toBe(false);
    expect('hatTricks' in row).toBe(false);
  });
  it('0 trận → bỏ', () => {
    expect(seasonRowFromStats({ team: { id: 1 }, league: { id: 39, name: 'x', season: 2022 }, games: { appearences: 0 } }, { nationality: 'NO' })).toBeNull();
  });
});

describe('client', () => {
  it('nhận ra lỗi gói Free', () => {
    expect(() => throwOnApiErrors({ plan: 'Free plans do not have access to this season, try from 2022 to 2024.' })).toThrow(PlanError);
    expect(() => throwOnApiErrors([])).not.toThrow();
  });
  it('giãn cách request, nhớ kết quả, dừng khi hết ngân sách', async () => {
    const api = mockApi(() => ({ body: { response: [{ ok: 1 }] } }));
    const c = client(api.fetch, { maxRequests: 2 });
    await c.get('/a');
    await c.get('/a'); // lấy từ bộ nhớ
    await c.get('/b');
    expect(api.calls).toEqual(['/a', '/b']);
    expect(sleeps).toHaveLength(1);
    expect(c.dailyRemaining).toBe(77);
    await expect(c.get('/c')).rejects.toBeInstanceOf(QuotaError);
  });
  it('lật trang', async () => {
    const api = mockApi((_, q) => ({ body: { paging: { current: Number(q.get('page') ?? 1), total: 2 }, response: [q.get('page') ?? '1'] } }));
    expect(await client(api.fetch).get('/players', { id: 1, season: 2022 })).toEqual(['1', '2']);
  });
});

describe('nhà cung cấp', () => {
  it('mùa liên quan', () => {
    expect(candidateSeasons('2024-12-01', '2024-12-07', 'club', null)).toEqual([2023, 2024]);
    expect(candidateSeasons('2024-12-01', '2024-12-07', 'club', parseSeasonList('2022-2023'))).toEqual([2023]);
    expect(candidateSeasons('2024-12-01', '2024-12-07', 'national', null)).toEqual([2023, 2024, 2025, 2026]);
  });

  it('lấy trận, dùng chung đội, bỏ trận không ra sân, báo giải đoán', async () => {
    process.env.API_FOOTBALL_SEASONS = '2022-2024';
    const api = mockApi((path, q) => {
      if (path === '/fixtures') {
        expect(q.get('status')).toBe('FT-AET-PEN');
        return { body: { response: q.get('season') === '2024'
          ? [fixture(11, '2024-12-01'), fixture(12, '2024-12-04', 2024, { id: 45001, name: 'Mystery Cup', type: 'Cup' })]
          : [] } };
      }
      if (path === '/fixtures/players') {
        return { body: { response: q.get('fixture') === '11'
          ? [{ ...playerStats(1100, { minutes: 90, goals: 1 })[0], players: [
              ...playerStats(1100, { minutes: 90, goals: 1 })[0].players,
              ...playerStats(631, { minutes: 15, sub: true, assists: 1 })[0].players] }]
          : playerStats(1100, { minutes: 120, goals: 0 }) } };
      }
      throw new Error('route ' + path);
    });
    const warnings: string[] = [];
    const provider = createApiFootballProvider(() => client(api.fetch, { cacheDir: undefined }));
    const out = await provider.fetchMatches({ players: [P('haaland', 1100), P('foden', 631)], since: '2024-12-01', until: '2024-12-07', warn: (w) => warnings.push(w) });

    expect(out.get('haaland')!.map((m: any) => m.id)).toEqual(['apifootball:11:1100', 'apifootball:12:1100']);
    expect(out.get('foden')).toEqual([expect.objectContaining({ started: false, minutes: 15, assists: 1 })]);
    // 2 mùa × 1 đội + 2 trận; cầu thủ thứ hai không tốn thêm request
    expect(api.calls).toHaveLength(4);
    expect(warnings.some((w) => w.includes('Mystery Cup'))).toBe(true);
  });

  it('gói Free hỏi mùa hiện tại → lỗi dễ hiểu', async () => {
    const api = mockApi(() => ({ body: { errors: { plan: 'Free plans do not have access to this season, try from 2022 to 2024.' }, response: [] } }));
    const provider = createApiFootballProvider(() => client(api.fetch));
    await expect(provider.fetchMatches({ players: [P('haaland', 1100)], since: '2026-12-01', until: '2026-12-07' }))
      .rejects.toThrow(/API_FOOTBALL_SEASONS=2022-2024/);
  });
});

describe('cấu hình client', () => {
  it('biến môi trường không đặt không đè mất ngân sách mặc định', () => {
    const c = new ApiFootballClient({ key: 'k', maxRequests: undefined, reserve: undefined });
    expect(c.maxRequests).toBe(90);
  });
  it('lỗi tài khoản bị khóa → AccountError (dừng cả lần chạy)', () => {
    expect(() => throwOnApiErrors({ access: 'Your account is suspended, check on https://dashboard.api-football.com.' })).toThrow(AccountError);
  });
});
