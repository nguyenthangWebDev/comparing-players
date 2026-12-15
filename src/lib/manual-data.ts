/**
 * Kiểm tra dữ liệu nhập tay / crawler (fixtures-manual.json, standings-manual.json) trước khi dùng.
 * Trả về danh sách lỗi (chặn) và cảnh báo (không chặn), mỗi mục có đường dẫn rõ để sửa.
 */
import { CANONICAL_LEAGUES } from './league-meta';
import { teamKey } from './fixtures';

export interface Issue { path: string; message: string }
export interface Report { errors: Issue[]; warnings: Issue[] }

const STATUSES = new Set(['NS', '1H', 'HT', '2H', 'ET', 'LIVE', 'FT', 'AET', 'PEN', 'PST', 'CANC']);
const NO_SCORE = new Set(['NS', 'PST', 'CANC']);
const LEAGUES = new Set<string>(CANONICAL_LEAGUES);
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$/;
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export function validateFixtures(json: unknown): Report {
  const r: Report = { errors: [], warnings: [] };
  const err = (path: string, message: string) => r.errors.push({ path, message });
  const warn = (path: string, message: string) => r.warnings.push({ path, message });
  const list = isObj(json) ? json.fixtures : null;
  if (!Array.isArray(list)) { err('fixtures', 'phải là một mảng'); return r; }
  const seen = new Map<string, number>();
  list.forEach((f, i) => {
    const p = `fixtures[${i}]`;
    if (!isObj(f)) return err(p, 'phải là object');
    if (typeof f.date !== 'string' || !ISO_UTC.test(f.date) || Number.isNaN(Date.parse(f.date))) err(`${p}.date`, 'phải là giờ UTC dạng ISO, kết thúc bằng Z (vd. 2026-12-20T12:00:00Z)');
    if (typeof f.league !== 'string' || !LEAGUES.has(f.league)) err(`${p}.league`, `tên giải không thuộc danh sách chuẩn: ${JSON.stringify(f.league)}`);
    if (typeof f.status !== 'string' || !STATUSES.has(f.status)) err(`${p}.status`, `trạng thái phải là một trong ${[...STATUSES].join(', ')}`);
    const name = (side: string) => {
      const t = f[side];
      const n = isObj(t) ? t.name : undefined;
      if (typeof n !== 'string' || !n.trim()) { err(`${p}.${side}.name`, 'thiếu tên đội'); return ''; }
      if (n !== n.trim() || /\s{2,}/.test(n)) warn(`${p}.${side}.name`, 'tên có khoảng trắng thừa');
      return n;
    };
    const home = name('home'), away = name('away');
    if (home && away && teamKey(home) === teamKey(away)) err(p, 'đội nhà và đội khách trùng nhau');
    const g = f.goals;
    if (g !== undefined) {
      if (!isObj(g) || !isInt(g.home) || !isInt(g.away)) err(`${p}.goals`, 'phải là {home, away} số nguyên không âm');
      else if (typeof f.status === 'string' && NO_SCORE.has(f.status)) err(`${p}.goals`, `trận ${f.status} không được có tỷ số (đừng ghi 0-0)`);
    } else if (typeof f.status === 'string' && ['FT', 'AET', 'PEN'].includes(f.status)) err(`${p}.goals`, 'trận đã xong phải có tỷ số');
    if (f.round !== undefined && (typeof f.round !== 'string' || !f.round.trim())) err(`${p}.round`, 'bỏ trường nếu không có, đừng để rỗng');
    if (f.venue !== undefined && (typeof f.venue !== 'string' || !f.venue.trim())) err(`${p}.venue`, 'bỏ trường nếu không có, đừng để rỗng');
    if (home && away && typeof f.date === 'string') {
      const k = `${f.date.slice(0, 10)}|${teamKey(home)}|${teamKey(away)}`;
      if (seen.has(k)) err(p, `trùng với fixtures[${seen.get(k)}] (cùng ngày, cùng cặp đội)`); else seen.set(k, i);
    }
  });
  return r;
}

export function validateStandings(json: unknown): Report {
  const r: Report = { errors: [], warnings: [] };
  const err = (path: string, message: string) => r.errors.push({ path, message });
  const warn = (path: string, message: string) => r.warnings.push({ path, message });
  const tables = isObj(json) ? json.tables : null;
  if (!isObj(tables)) { err('tables', 'phải là object (khóa = tên giải)'); return r; }
  for (const [league, tb] of Object.entries(tables)) {
    const lp = `tables[${JSON.stringify(league)}]`;
    const [base, ...rest] = league.split(' - ');
    if (!LEAGUES.has(base) || (rest.length && (rest.length > 1 || !rest[0].trim() || rest[0] !== rest[0].trim()))) err(lp, 'tên giải không thuộc danh sách chuẩn (dạng nhóm: "Giải - Nhóm A")');
    const rows = isObj(tb) ? tb.rows : null;
    if (!Array.isArray(rows) || !rows.length) { err(`${lp}.rows`, 'phải là mảng không rỗng'); continue; }
    const names = new Set<string>();
    rows.forEach((row, i) => {
      const p = `${lp}.rows[${i}]`;
      if (!isObj(row)) return err(p, 'phải là object');
      if (row.pos !== i + 1) err(`${p}.pos`, `thứ hạng phải liên tục từ 1 (mong ${i + 1}, có ${JSON.stringify(row.pos)})`);
      const n = isObj(row.team) ? row.team.name : undefined;
      if (typeof n !== 'string' || !n.trim()) err(`${p}.team.name`, 'thiếu tên đội');
      else if (names.has(teamKey(n))) err(`${p}.team.name`, `đội trùng trong bảng: ${n}`); else names.add(teamKey(n));
      const nums = ['played', 'won', 'draw', 'lost', 'gf', 'ga', 'points'] as const;
      for (const k of nums) if (!isInt(row[k])) err(`${p}.${k}`, 'phải là số nguyên không âm');
      if (typeof row.gd !== 'number' || !Number.isInteger(row.gd)) err(`${p}.gd`, 'phải là số nguyên (có thể âm)');
      if (nums.every((k) => isInt(row[k])) && typeof row.gd === 'number') {
        const { played, won, draw, lost, gf, ga, points, gd } = row as Record<string, number>;
        if (played !== won + draw + lost) err(p, `played (${played}) ≠ won + draw + lost (${won + draw + lost})`);
        if (gd !== gf - ga) err(p, `gd (${gd}) ≠ gf − ga (${gf - ga})`);
        if (points !== won * 3 + draw) warn(p, `points (${points}) ≠ 3·won + draw (${won * 3 + draw}); đúng nếu đội bị trừ điểm`);
      }
      if (typeof row.form !== 'string' || !/^[WDL]{0,5}$/.test(row.form)) err(`${p}.form`, 'phải là chuỗi tối đa 5 ký tự W/D/L ("" nếu không có)');
    });
  }
  return r;
}
