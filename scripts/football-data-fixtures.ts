/**
 * Lấy lịch/kết quả từ football-data.org (v4), gộp với src/data/fixtures-manual.json, ghi src/data/fixtures.json.
 *   FOOTBALL_DATA_KEY=... npm run fixtures:fd
 *
 * CHỈ chạy trên máy của bạn hoặc GitHub Actions (không chạy từ máy chủ cloud của phiên làm việc).
 * Không có khóa, hoặc bị chặn/giới hạn giữa chừng → giữ nguyên file cũ và thoát thành công (không ghi dữ liệu dở dang).
 * Khóa lấy miễn phí ở football-data.org; đặt vào GitHub Secrets với tên FOOTBALL_DATA_KEY. Không dán khóa vào chat/mã nguồn.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { mapMatch, mergeFixtures, type FdMatch, type ManualFixture } from '../src/lib/football-data';
import type { Fixture, FixtureFile } from '../src/lib/fixtures';

const key = process.env.FOOTBALL_DATA_KEY ?? '';
if (!key) { console.log('Chưa có FOOTBALL_DATA_KEY — bỏ qua lấy lịch.'); process.exit(0); }

const cfg = JSON.parse(readFileSync('src/data/football-data-leagues.json', 'utf8')) as {
  days: number; pastDays: number; competitions: { code: string; name: string }[];
};
const manual = (JSON.parse(readFileSync('src/data/fixtures-manual.json', 'utf8')) as { fixtures: ManualFixture[] }).fixtures;

const day = (offset: number) => new Date(Date.now() + offset * 86400_000).toISOString().slice(0, 10);
const from = day(-cfg.pastDays);
const to = day(cfg.days);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const api: Fixture[] = [];
const competitions: Record<string, { emblem?: string }> = {};
let ok = 0;
for (const [i, c] of cfg.competitions.entries()) {
  if (i > 0) await sleep(7000); // gói Free: 10 request/phút
  const res = await fetch(`https://api.football-data.org/v4/competitions/${c.code}/matches?dateFrom=${from}&dateTo=${to}`, {
    headers: { 'X-Auth-Token': key },
  });
  if (res.status === 403 || res.status === 404) { console.log(`${c.name}: không có trong gói hiện tại (${res.status}), bỏ qua.`); continue; }
  if (res.status === 429 || res.status === 401) {
    console.log(`Dừng ở ${c.name}: HTTP ${res.status} (giới hạn hoặc khóa sai). Giữ nguyên lịch cũ.`);
    process.exit(0);
  }
  if (!res.ok) throw new Error(`${c.name}: HTTP ${res.status}`);
  const body = (await res.json()) as { matches?: FdMatch[]; competition?: { emblem?: string } };
  if (body.competition?.emblem) competitions[c.name] = { emblem: body.competition.emblem };
  const rows = (body.matches ?? []).map((m) => mapMatch(m, c.name)).filter((f): f is Fixture => f !== null);
  api.push(...rows);
  ok++;
  console.log(`${c.name}: ${rows.length} trận`);
}
if (ok === 0) { console.log('Không giải nào lấy được: giữ nguyên lịch cũ.'); process.exit(0); }

const fixtures = mergeFixtures(api, manual);
const file: FixtureFile = { updatedAt: new Date().toISOString(), source: 'football-data', fixtures, competitions };
writeFileSync('src/data/fixtures.json', JSON.stringify(file, null, 1) + '\n');
console.log(`Đã ghi ${fixtures.length} trận (${api.length} từ API, ${manual.length} nhập tay).`);
