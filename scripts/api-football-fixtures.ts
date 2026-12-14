/**
 * Lấy lịch thi đấu sắp tới từ API-Football và ghi src/data/fixtures.json.
 *   API_FOOTBALL_KEY=... npm run fixtures:fetch
 *
 * CHỈ chạy trên máy của bạn hoặc GitHub Actions (không chạy từ máy chủ cloud của phiên làm việc).
 * Mỗi giải trong src/data/fixture-leagues.json tốn 1 request. Gói Free không xem được mùa hiện tại:
 * khi gặp PlanError, script giữ nguyên file cũ (kể cả dữ liệu minh họa) và thoát thành công.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { ApiFootballClient, PlanError, QuotaError, AccountError } from '../pipeline/providers/api-football/client';
import type { Fixture, FixtureFile } from '../src/lib/fixtures';

const key = process.env.API_FOOTBALL_KEY ?? '';
if (!key) { console.log('Chưa có API_FOOTBALL_KEY — bỏ qua lấy lịch.'); process.exit(0); }

const cfg = JSON.parse(readFileSync('src/data/fixture-leagues.json', 'utf8')) as { days: number; leagues: { id: number; name: string }[] };
const today = new Date();
const iso = (d: Date) => d.toISOString().slice(0, 10);
const to = new Date(today.getTime() + cfg.days * 86400_000);
// Mùa châu Âu bắt đầu ~tháng 7; giải theo năm dương lịch (MLS, Saudi…) dùng cùng quy ước của API
const season = Number(process.env.FIXTURES_SEASON) || (today.getUTCMonth() < 6 ? today.getUTCFullYear() - 1 : today.getUTCFullYear());

const client = new ApiFootballClient({ key, maxRequests: Number(process.env.API_FOOTBALL_MAX_REQUESTS) || 20, reserve: 5, log: console.log });
const out: Fixture[] = [];
try {
  for (const lg of cfg.leagues) {
    const rows = await client.get('/fixtures', { league: lg.id, season, from: iso(today), to: iso(to) });
    for (const r of rows) {
      out.push({
        id: r.fixture.id, date: r.fixture.date, league: r.league?.name ?? lg.name, round: r.league?.round,
        status: r.fixture.status?.short ?? 'NS', venue: r.fixture.venue?.name ?? undefined,
        home: { name: r.teams.home.name, logo: r.teams.home.logo }, away: { name: r.teams.away.name, logo: r.teams.away.logo },
        goals: r.goals ? { home: r.goals.home, away: r.goals.away } : undefined,
      });
    }
    console.log(`${lg.name}: ${rows.length} trận`);
  }
} catch (e) {
  if (e instanceof PlanError) { console.log(`Gói hiện tại không xem được mùa ${season}: giữ nguyên lịch cũ. (${e.message})`); process.exit(0); }
  if (e instanceof QuotaError || e instanceof AccountError) { console.log(`Dừng: ${e.message}`); process.exit(0); }
  throw e;
}
out.sort((a, b) => a.date.localeCompare(b.date));
const file: FixtureFile = { updatedAt: new Date().toISOString(), source: 'api-football', fixtures: out };
writeFileSync('src/data/fixtures.json', JSON.stringify(file, null, 1) + '\n');
console.log(`Đã ghi ${out.length} trận (${client.requests} request).`);
