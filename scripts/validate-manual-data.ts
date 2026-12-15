/**
 * Kiểm tra dữ liệu nhập tay / crawler trước khi dùng:  npm run data:check-manual [-- đường-dẫn.json ...]
 * Mặc định kiểm tra src/data/fixtures-manual.json và src/data/standings-manual.json (nếu có).
 * Thoát mã 1 nếu có lỗi (cảnh báo không chặn).
 */
import { existsSync, readFileSync } from 'node:fs';
import { validateFixtures, validateStandings, type Report } from '../src/lib/manual-data';

const files = process.argv.slice(2);
const targets = files.length ? files : ['src/data/fixtures-manual.json', 'src/data/standings-manual.json'];
let bad = 0;
for (const f of targets) {
  if (!existsSync(f)) { console.log(`- ${f}: không có, bỏ qua`); continue; }
  const json = JSON.parse(readFileSync(f, 'utf8'));
  const isTable = typeof json === 'object' && json !== null && 'tables' in json;
  const rep: Report = isTable ? validateStandings(json) : validateFixtures(json);
  console.log(`${rep.errors.length ? '✗' : '✓'} ${f}: ${rep.errors.length} lỗi, ${rep.warnings.length} cảnh báo`);
  for (const e of rep.errors) console.log(`   LỖI  ${e.path}: ${e.message}`);
  for (const w of rep.warnings) console.log(`   CẢNH BÁO  ${w.path}: ${w.message}`);
  bad += rep.errors.length;
}
process.exit(bad ? 1 : 0);
