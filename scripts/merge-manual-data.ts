/**
 * Gộp dữ liệu nhập tay / crawler vào dữ liệu của site:  npm run data:merge-manual
 *  - src/data/fixtures-manual.json  → src/data/fixtures.json   (trận trùng ngày + cặp đội: bản nhập tay thắng)
 *  - src/data/standings-manual.json → src/data/standings.json  (bảng cùng giải: bản nhập tay thay thế)
 * Dữ liệu minh họa (source "demo") bị bỏ khi có dữ liệu nhập tay đầu tiên. Kiểm tra trước; có lỗi thì không ghi gì.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { validateFixtures, validateStandings } from '../src/lib/manual-data';
import { mergeFixtures, type ManualFixture } from '../src/lib/football-data';
import type { FixtureFile } from '../src/lib/fixtures';
import type { StandingsFile } from '../src/lib/standings';

const read = <T>(p: string): T | null => (existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')) as T) : null);
const mf = read<{ fixtures: ManualFixture[] }>('src/data/fixtures-manual.json');
const ms = read<{ tables: StandingsFile['tables'] }>('src/data/standings-manual.json');

for (const [name, rep] of [['fixtures-manual', mf && validateFixtures(mf)], ['standings-manual', ms && validateStandings(ms)]] as const) {
  if (rep?.errors.length) {
    console.log(`${name}.json có ${rep.errors.length} lỗi, không gộp. Chạy: npm run data:check-manual`);
    process.exit(1);
  }
}

if (mf?.fixtures.length) {
  const cur = read<FixtureFile>('src/data/fixtures.json');
  const base = cur && cur.source !== 'demo' ? cur : null;
  const fixtures = mergeFixtures(base?.fixtures ?? [], mf.fixtures);
  const out: FixtureFile = { ...(base ?? {}), updatedAt: new Date().toISOString(), source: base?.source ?? 'manual', fixtures };
  writeFileSync('src/data/fixtures.json', JSON.stringify(out, null, 1) + '\n');
  console.log(`fixtures.json: ${fixtures.length} trận (${mf.fixtures.length} từ file nhập tay).`);
}
if (ms && Object.keys(ms.tables).length) {
  const cur = read<StandingsFile>('src/data/standings.json');
  const base = cur && cur.source !== 'demo' ? cur : null;
  const out: StandingsFile = { updatedAt: new Date().toISOString(), source: base?.source ?? 'manual', tables: { ...(base?.tables ?? {}), ...Object.fromEntries(Object.entries(ms.tables).map(([k, v]) => [k, { ...v, source: 'manual' as const }])) } };
  writeFileSync('src/data/standings.json', JSON.stringify(out, null, 1) + '\n');
  console.log(`standings.json: ${Object.keys(out.tables).length} giải.`);
}
if (!mf?.fixtures.length && !(ms && Object.keys(ms.tables).length)) console.log('Không có dữ liệu nhập tay để gộp.');
