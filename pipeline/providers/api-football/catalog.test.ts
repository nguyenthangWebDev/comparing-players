import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDb, type Db } from '../../../db/client';
import { catalogCounts, searchCatalog } from '../../../db/catalog';
import { migrate } from '../../../db/migrate';
import { loadPlayer, savePlayer } from '../../../db/repo';
import type { Player } from '../../../src/lib/schema';
import { ApiFootballClient } from './client';
import { enrichPlayer, harvest } from './catalog';

const REAL = JSON.parse(readFileSync(new URL('./fixtures/players-1100-2024.json', import.meta.url), 'utf8')).response;
/** Haaland như Wikipedia nhập (bỏ phần API-Football đã ghép sẵn trong file dữ liệu thật). */
const haaland = (): Player => {
  const p: Player = JSON.parse(readFileSync('src/data/players/erling-haaland.json', 'utf8'));
  const { apiFootball: _id, ...externalIds } = p.externalIds;
  const seasons = p.seasons.map(({ starts: _s, minutes: _m, assists: _a, penaltyGoals: _p, ...r }) => r);
  return { ...p, externalIds, seasons };
};

type Route = (path: string, q: URLSearchParams) => any[] | { errors: any };
function fakeClient(route: Route, maxRequests = 50) {
  const calls: string[] = [];
  const fetch = (async (url: string) => {
    const u = new URL(url);
    calls.push(u.pathname + u.search);
    const r = route(u.pathname, u.searchParams);
    const body = Array.isArray(r) ? { errors: [], paging: { current: 1, total: 1 }, response: r } : { ...r, response: [] };
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => body } as any;
  }) as typeof globalThis.fetch;
  return { client: new ApiFootballClient({ key: 'test', fetch, sleep: async () => {}, minIntervalMs: 0, maxRequests }), calls };
}

let db: Db;
// Đặt TEST_DATABASE_URL để chạy trên Postgres thật (CSDL đó sẽ bị xóa sạch!)
const TEST_URL = process.env.TEST_DATABASE_URL;
beforeEach(async () => {
  db = TEST_URL ? await openDb({ url: TEST_URL }) : await openDb({ dir: 'memory://' });
  if (TEST_URL) await db.exec('drop schema public cascade; create schema public;');
  await migrate(db);
});
afterEach(async () => db.close());

describe('enrich: ghép số liệu API-Football vào cầu thủ Wikipedia', () => {
  const route: Route = (path, q) => {
    if (path === '/players/profiles') return q.get('search') === 'haaland' ? [{ player: { ...REAL[0].player } }, { player: { id: 9, name: 'A. Haaland', birth: { date: '1972-11-23' } } }] : [];
    if (path === '/players') return q.get('season') === '2024' ? REAL : [];
    throw new Error('route ' + path);
  };

  it('tìm mã theo tên + ngày sinh, ghép kiến tạo/phút, giữ trận và bàn của Wikipedia', async () => {
    await savePlayer(db, haaland(), { source: 'wikipedia' });
    const { client, calls } = fakeClient(route);
    const r = await enrichPlayer(db, client, (await loadPlayer(db, 'erling-haaland'))!, [2024]);

    expect(r).toMatchObject({ status: 'ok', apiId: 1100, action: 'update' });
    // Premier League (31 vs 32 trận, cùng 22 bàn), FA Cup, Champions League (9 vs 10, cùng 8 bàn)
    expect(r.matched).toHaveLength(3);
    // Siêu cúp/CWC: API không có → dòng Wikipedia giữ nguyên (không có kiến tạo)
    const p = (await loadPlayer(db, 'erling-haaland'))!;
    const pl = p.seasons.find((s) => s.season === '2024-2025' && s.competitionType === 'league')!;
    expect(pl).toMatchObject({ apps: 31, goals: 22, starts: 31, minutes: 2741, assists: 3, penaltyGoals: 3 });
    expect(p.seasons.find((s) => s.season === '2024-2025' && s.competitionType === 'super_cup')!.assists).toBeUndefined();
    // Đội tuyển không bị ghép (năm dương lịch, có giao hữu lẫn trong dòng Wikipedia)
    expect(p.seasons.filter((s) => s.teamType === 'national').every((s) => s.assists === undefined)).toBe(true);
    expect(p.externalIds).toEqual({ apiFootball: 1100, wikipedia: 'Erling_Haaland' });
    expect(calls).toEqual(['/players/profiles?search=haaland', '/players?id=1100&season=2024']);

    // Wikipedia nạp lại bản KHÔNG có kiến tạo → không mất số liệu bổ sung, không thành "cập nhật" giả
    const again = { ...haaland(), externalIds: { ...p.externalIds } };
    expect((await savePlayer(db, again, { source: 'wikipedia' })).action).toBe('unchanged');
    expect((await loadPlayer(db, 'erling-haaland'))!.seasons.find((s) => s.season === '2024-2025' && s.competitionType === 'league')!.assists).toBe(3);

    // Chạy lại: mã đã lưu, mùa đã lấy → không tốn request
    const second = fakeClient(route);
    expect((await enrichPlayer(db, second.client, (await loadPlayer(db, 'erling-haaland'))!, [2024])).action).toBe('unchanged');
    expect(second.calls).toEqual([]);

    // Đội API được nối với đội trong CSDL
    const [link] = await db.query<{ external_id: string }>(
      `select e.external_id from team_external_ids e join teams t on t.id = e.team_id where t.name = 'Manchester City'`);
    expect(link.external_id).toBe('50');
    // Danh mục giữ nguyên số của API (32 trận), tách khỏi dữ liệu hiển thị
    expect((await searchCatalog(db, 'haaland'))[0]).toMatchObject({ id: 1100, team: 'Manchester City', season: 2024 });
  });

  it('không có ngày sinh khớp → không đoán', async () => {
    await savePlayer(db, { ...haaland(), birthDate: '2000-07-22' }, { source: 'wikipedia' });
    const { client } = fakeClient(route);
    expect((await enrichPlayer(db, client, (await loadPlayer(db, 'erling-haaland'))!, [2024])).status).toBe('not-found');
  });
});

describe('harvest: danh mục đội và cầu thủ', () => {
  const team = (id: number, name: string) => ({ team: { id, name, code: name.slice(0, 3).toUpperCase(), country: 'England', founded: 1900, national: false }, venue: { name: `${name} Stadium` } });
  const route: Route = (path, q) => {
    if (path === '/teams') return [team(50, 'Manchester City'), team(33, 'Manchester United')];
    if (path === '/players') {
      const id = Number(q.get('team'));
      return [{
        player: { id: id * 1000, name: `P. ${id}`, firstname: 'P', lastname: String(id), birth: { date: '2001-01-01' }, nationality: 'England', height: '180 cm' },
        statistics: [{ team: { id, name: 'x' }, league: { id: 39, name: 'Premier League', country: 'England', season: 2024 },
          games: { appearences: 10, lineups: 8, minutes: 800 }, goals: { total: 2, assists: null }, penalty: { scored: 0 } }],
      }];
    }
    throw new Error('route ' + path);
  };

  it('dừng êm khi hết ngân sách, hôm sau chạy tiếp từ chỗ dừng', async () => {
    const day1 = fakeClient(route, 2);
    const r1 = await harvest(db, day1.client, { leagues: [39], seasons: [2024] });
    expect(r1).toMatchObject({ done: 2, stoppedBy: expect.stringMatching(/ngân sách/) });

    const day2 = fakeClient(route, 5);
    const r2 = await harvest(db, day2.client, { leagues: [39], seasons: [2024] });
    expect(r2).toMatchObject({ done: 1, skipped: 2, stoppedBy: null });
    expect(day2.calls).toEqual(['/players?season=2024&team=50']);

    expect(await catalogCounts(db)).toMatchObject({ leagues: 1, teams: 2, players: 2, stats: 2, jobs: 3 });
    const [t] = await db.query<{ name: string; venue: string }>('select name, venue from af_teams where id = 33');
    // Tên đầy đủ từ /teams không bị tên sơ sài trong /players ghi đè... trừ tên, luôn theo bản mới nhất
    expect(t.venue).toBe('Manchester United Stadium');
    const [l] = await db.query<{ name: string }>('select name from af_leagues where id = 39');
    expect(l.name).toBe('Premier League');
    // Không có số kiến tạo → để trống, không ghi 0
    const [s] = await db.query<{ assists: number | null }>('select assists from af_player_stats where player_id = 33000');
    expect(s.assists).toBeNull();
  });
});
