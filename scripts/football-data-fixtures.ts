/**
 * Lấy lịch/kết quả từ football-data.org (v4), gộp với src/data/fixtures-manual.json, ghi src/data/fixtures.json.
 *   FOOTBALL_DATA_KEY=... npm run fixtures:fd
 *
 * CHỈ chạy trên máy của bạn hoặc GitHub Actions (không chạy từ máy chủ cloud của phiên làm việc).
 * Không có khóa, hoặc bị chặn/giới hạn giữa chừng → giữ nguyên file cũ và thoát thành công (không ghi dữ liệu dở dang).
 * Khóa lấy miễn phí ở football-data.org; đặt vào GitHub Secrets với tên FOOTBALL_DATA_KEY. Không dán khóa vào chat/mã nguồn.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fillForm, mapStandings, type FdFinished, type FdStandings } from '../src/lib/standings';
import type { StandingTable, StandingsFile } from '../src/lib/standings';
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

const tables: Record<string, StandingTable> = {};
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
  // Bảng xếp hạng (best-effort: lỗi thì bỏ qua giải này, không làm hỏng lịch)
  await sleep(7000);
  const sr = await fetch(`https://api.football-data.org/v4/competitions/${c.code}/standings`, { headers: { 'X-Auth-Token': key } });
  if (sr.ok) {
    let tb = mapStandings((await sr.json()) as FdStandings);
    if (tb && tb.rows.some((r) => !r.form)) {
      // Gói Free không trả phong độ → tính từ các trận đã đá cả mùa (1 request); lỗi thì để trống
      await sleep(7000);
      const fr = await fetch(`https://api.football-data.org/v4/competitions/${c.code}/matches?status=FINISHED`, { headers: { 'X-Auth-Token': key } });
      if (fr.ok) tb = fillForm(tb, ((await fr.json()) as { matches?: FdFinished[] }).matches ?? []);
      else console.log(`${c.name}: không lấy được trận đã đá để tính phong độ (HTTP ${fr.status}).`);
    }
    if (tb) { tables[c.name] = tb; console.log(`${c.name}: bảng xếp hạng ${tb.rows.length} đội, phong độ ${tb.rows.filter((r) => r.form).length} đội`); }
  } else console.log(`${c.name}: bảng xếp hạng không lấy được (HTTP ${sr.status}), bỏ qua.`);
}
if (ok === 0) { console.log('Không giải nào lấy được: giữ nguyên lịch cũ.'); process.exit(0); }

const fixtures = mergeFixtures(api, manual);
const file: FixtureFile = { updatedAt: new Date().toISOString(), source: 'football-data', fixtures, competitions };
writeFileSync('src/data/fixtures.json', JSON.stringify(file, null, 1) + '\n');
// Bảng nhập tay được giữ lại và thắng bảng cùng giải từ API (để lượt cập nhật tự động không xóa mất dữ liệu nhập tay)
let manualTables: StandingsFile['tables'] = {};
try { manualTables = (JSON.parse(readFileSync('src/data/standings-manual.json', 'utf8')) as { tables?: StandingsFile['tables'] }).tables ?? {}; } catch { /* không có file */ }
for (const [k, v] of Object.entries(manualTables)) tables[k] = { ...v, source: 'manual' };
if (Object.keys(tables).length) {
  const sf: StandingsFile = { updatedAt: new Date().toISOString(), source: 'football-data', tables };
  writeFileSync('src/data/standings.json', JSON.stringify(sf, null, 1) + '\n');
  console.log(`Đã ghi bảng xếp hạng cho ${Object.keys(tables).length} giải.`);
}
console.log(`Đã ghi ${fixtures.length} trận (${api.length} từ API, ${manual.length} nhập tay).`);
