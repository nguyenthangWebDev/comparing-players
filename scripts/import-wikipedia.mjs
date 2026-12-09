#!/usr/bin/env node
/**
 * Nhập thống kê sự nghiệp THẬT từ bảng "Career statistics" trên Wikipedia tiếng Anh (CC BY-SA 4.0).
 *
 *   node scripts/import-wikipedia.mjs                 # tải từ Wikipedia rồi ghi src/data/players/*.json
 *   node scripts/import-wikipedia.mjs --from <dir>    # đọc <dir>/<Trang>.json đã tải sẵn (định dạng action=parse)
 *   node scripts/import-wikipedia.mjs --check         # chỉ phân tích và đối chiếu, không ghi file
 *
 * Bảng Wikipedia chỉ có số TRẬN và BÀN THẮNG, nên mọi trường khác (phút, kiến tạo, pen, đá phạt,
 * hat-trick, đá chính) được để trống — giao diện hiện "—" thay vì số 0 sai.
 * Script tự đối chiếu tổng đã cộng với dòng "Career total"/"Total" của chính bảng; lệch là dừng.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const PLAYERS = [
  {
    page: 'Lionel_Messi',
    slug: 'lionel-messi',
    name: 'Lionel Messi',
    fullName: 'Lionel Andrés Messi',
    birthDate: '1987-06-24',
    nationality: 'AR',
    position: 'W',
    foot: 'left',
    seniorTeam: 'Argentina national football team',
  },
  {
    page: 'Cristiano_Ronaldo',
    slug: 'cristiano-ronaldo',
    name: 'Cristiano Ronaldo',
    fullName: 'Cristiano Ronaldo dos Santos Aveiro',
    birthDate: '1985-02-05',
    nationality: 'PT',
    position: 'FW',
    foot: 'right',
    seniorTeam: 'Portugal national football team',
  },
];

/** Nhóm cột trên bảng CLB → loại giải trong schema. */
const CLUB_GROUPS = {
  League: { type: 'league' },
  'National cup': { type: 'domestic_cup', competition: 'National cup' },
  'League cup': { type: 'league_cup', competition: 'League cup' },
  Continental: { type: 'continental', competition: 'Continental' },
  Other: { type: 'super_cup', competition: 'Other (super cups, Club World Cup, …)' },
};
/** Nhóm cột trên bảng đội tuyển. "Competitive" gộp giải chính thức + vòng loại (Wikipedia không tách). */
const INTL_GROUPS = {
  Competitive: { type: 'intl_tournament', competition: 'Competitive internationals' },
  Friendly: { type: 'intl_friendly', competition: 'Friendlies' },
};

const args = process.argv.slice(2);
const fromDir = args.includes('--from') ? args[args.indexOf('--from') + 1] : null;
const checkOnly = args.includes('--check');

async function loadWikitext(page) {
  if (fromDir) return JSON.parse(readFileSync(join(fromDir, `${page}.json`), 'utf8')).parse.wikitext;
  const url = `https://en.wikipedia.org/w/api.php?action=parse&page=${page}&prop=wikitext&formatversion=2&format=json`;
  const res = await fetch(url, { headers: { 'User-Agent': 'comparing-players-data-import/0.1' } });
  if (!res.ok) throw new Error(`${page}: HTTP ${res.status}`);
  return (await res.json()).parse.wikitext;
}

// ---------- làm sạch wikitext ----------

/** Xóa một template {{name...}} (kể cả lồng nhau); keep=true giữ lại tham số cuối (dùng cho nowrap). */
function stripTemplates(s, names, keep = false) {
  const re = new RegExp(`\\{\\{\\s*(?:${names.join('|')})\\s*[|}]`, 'gi');
  let m;
  while ((m = re.exec(s))) {
    let depth = 0, i = m.index;
    for (; i < s.length; i++) {
      if (s.startsWith('{{', i)) { depth++; i++; } else if (s.startsWith('}}', i)) { depth--; i++; if (depth === 0) break; }
    }
    const inner = s.slice(m.index + 2, i - 1);
    const repl = keep ? inner.slice(inner.indexOf('|') + 1) : '';
    s = s.slice(0, m.index) + repl + s.slice(i + 1);
    re.lastIndex = m.index;
  }
  return s;
}

function clean(s) {
  s = s.replace(/<ref[^>]*\/>/g, '').replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, '');
  s = stripTemplates(s, ['efn', 'efn-ua', 'sfn', 'refn', 'sfnp', 'cn', 'citation needed']);
  return stripTemplates(s, ['nowrap'], true);
}

/** [[Đích|Chữ]] → {text, target}. */
function link(cell) {
  const m = cell.match(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/);
  return m ? { target: m[1].trim(), text: (m[2] ?? m[1]).trim() } : { target: null, text: cell.trim() };
}

function section(wikitext, title) {
  const start = wikitext.search(new RegExp(`^===\\s*${title}\\s*===`, 'm'));
  if (start < 0) throw new Error(`Không thấy mục ${title}`);
  const tStart = wikitext.indexOf('{|', start);
  const tEnd = wikitext.indexOf('\n|}', tStart);
  return clean(wikitext.slice(tStart, tEnd));
}

// ---------- phân tích bảng ----------

const ATTR = /^\s*((?:rowspan|colspan|scope|style|class)\s*=\s*"?[^"|\[]*"?\s*)+\|(?!\|)/i;

function parseCell(raw) {
  let span = 1, rowspan = 1;
  const m = raw.match(ATTR);
  if (m) {
    span = Number(m[0].match(/colspan\s*=\s*"?(\d+)/i)?.[1] ?? 1);
    rowspan = Number(m[0].match(/rowspan\s*=\s*"?(\d+)/i)?.[1] ?? 1);
    raw = raw.slice(m[0].length);
  }
  return { text: raw.trim(), span, rowspan };
}

/** Trả về các hàng: { header: bool, cells: [{text, span, rowspan}] }. */
function rows(table) {
  const out = [];
  for (const block of table.split(/\n\|-[^\n]*/)) {
    const lines = block.split('\n').filter((l) => /^[|!]/.test(l) && !/^\|[+}]/.test(l));
    if (!lines.length) continue;
    const cells = [];
    for (const l of lines) for (const c of l.slice(l.startsWith("||") || l.startsWith("!!") ? 2 : 1).split(l[0] === '!' ? /!!|\|\|/ : /\|\|/)) cells.push(parseCell(c));
    out.push({ header: lines[0][0] === '!', cells });
  }
  return out;
}

/** Hàng tiêu đề đầu tiên → tên từng cột (nhóm có colspan được nhân ra). */
function columns(table) {
  const first = rows(table)[0];
  const cols = [];
  for (const c of first.cells) {
    const label = c.text.replace(/\{\{.*$/, '').trim();
    for (let i = 0; i < c.span; i++) cols.push(c.span > 1 ? `${label}#${i}` : label);
  }
  return cols;
}

const num = (s) => {
  const t = s.replace(/,/g, '').trim();
  if (t === '—' || t === '–' || t === '-' || t === '') return null;
  if (!/^\d+$/.test(t)) throw new Error(`Ô không phải số: "${s}"`);
  return Number(t);
};

/** Bung colspan; ô "—" gộp 2 cột thành 2 ô trống. */
const expand = (cells) => cells.flatMap((c) => Array.from({ length: c.span }, () => c.text));

const seasonLabel = (s) => {
  const t = link(s).text;
  const m = t.match(/^(\d{4})[–-](\d{2,4})$/);
  if (m) return `${m[1]}-${m[2].length === 2 ? m[1].slice(0, 2) + m[2] : m[2]}`.replace(/^(\d{2})(\d{2})-\d{2}(00)$/, (_, a, b) => `${a}${b}-${Number(a) + 1}00`);
  if (/^\d{4}$/.test(t)) return t;
  throw new Error(`Mùa không đọc được: ${s}`);
};

/** Bảng CLB → các dòng mùa, kèm tổng để đối chiếu. */
function parseClub(table) {
  const cols = columns(table);
  const width = cols.length;
  const out = [];
  let club = null, left = 0, total = null;
  for (const r of rows(table)) {
    const cells = expand(r.cells);
    if (r.header) {
      if (/Career total/i.test(r.cells[0].text)) total = cells.slice(-2).map(num);
      continue;
    }
    if (cells.length === width) {
      club = link(r.cells[0].text).text;
      left = r.cells[0].rowspan;
      cells.shift();
    } else if (cells.length !== width - 1 || left <= 0) throw new Error(`Hàng CLB lạ (${cells.length} ô): ${cells.join(' | ')}`);
    left--;
    const season = seasonLabel(cells[0]);
    const division = link(cells[1]).text;
    for (const [group, spec] of Object.entries(CLUB_GROUPS)) {
      const i = cols.indexOf(group === 'League' ? 'League#1' : `${group}#0`);
      if (i < 0) continue;
      const apps = num(cells[i - 1]), goals = num(cells[i]);
      if (!apps) continue; // "—" hoặc 0 trận: không có dòng
      const row = { season, team: club, teamType: 'club', competitionType: spec.type, competition: spec.competition ?? division, apps, goals: goals ?? 0 };
      if (isReserve(club)) row.reserve = true; // giữ lại, nhưng giao diện mặc định không cộng
      out.push(row);
    }
  }
  return { rows: out, total };
}

/** Bảng đội tuyển → chỉ đội tuyển quốc gia chính (bỏ U15/U17/U20/U21/U23). */
function parseIntl(table, seniorTarget, code) {
  const cols = columns(table);
  const width = cols.length;
  const out = [];
  let team = null, left = 0, total = null;
  for (const r of rows(table)) {
    const cells = expand(r.cells);
    if (r.header) {
      if (team === seniorTarget && /^Total$/i.test(r.cells[0].text) && !total) total = cells.slice(-2).map(num);
      continue;
    }
    if (cells.length === width) {
      team = link(r.cells[0].text).target;
      left = r.cells[0].rowspan;
      cells.shift();
    } else if (cells.length !== width - 1 || left <= 0) throw new Error(`Hàng đội tuyển lạ (${cells.length} ô): ${cells.join(' | ')}`);
    left--;
    if (team !== seniorTarget) continue;
    const season = seasonLabel(cells[0]);
    for (const [group, spec] of Object.entries(INTL_GROUPS)) {
      const i = cols.indexOf(`${group}#0`); // chỉ số trong cols = chỉ số ô "trận" sau khi bỏ cột đầu + 1
      const apps = num(cells[i - 1]), goals = num(cells[i]);
      if (!apps) continue;
      out.push({ season, team: code, teamType: 'national', competitionType: spec.type, competition: spec.competition, apps, goals: goals ?? 0 });
    }
  }
  return { rows: out, total };
}

/** Đội trẻ / đội B: "Barcelona B", "Barcelona C", "Sporting CP B", "... Juvenil A", "... U19". */
const isReserve = (team) => /\s(B|C|II)$|\b(U\d{2}|Juvenil|Youth|Primavera)\b/.test(team);

const sum = (rs) => [rs.reduce((a, r) => a + r.apps, 0), rs.reduce((a, r) => a + r.goals, 0)];

function updatedDate(wikitext, title) {
  const s = wikitext.slice(wikitext.search(new RegExp(`^===\\s*${title}\\s*===`, 'm')));
  const m = s.match(/\{\{updated\|(?:match played )?(\d{1,2} \w+ \d{4})/i);
  return m ? new Date(`${m[1]} UTC`).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
}

for (const p of PLAYERS) {
  const wikitext = await loadWikitext(p.page);
  const club = parseClub(section(wikitext, 'Club'));
  const intl = parseIntl(section(wikitext, 'International'), p.seniorTeam, p.nationality);

  const [ca, cg] = sum(club.rows);
  const [ia, ig] = sum(intl.rows);
  if (!club.total || ca !== club.total[0] || cg !== club.total[1]) throw new Error(`${p.slug}: tổng CLB ${ca}/${cg} ≠ bảng ${club.total}`);
  if (!intl.total || ia !== intl.total[0] || ig !== intl.total[1]) throw new Error(`${p.slug}: tổng ĐTQG ${ia}/${ig} ≠ bảng ${intl.total}`);

  const lastClub = club.rows.at(-1).team;
  const updatedAt = updatedDate(wikitext, 'Club');
  const data = {
    slug: p.slug,
    name: p.name,
    fullName: p.fullName,
    birthDate: p.birthDate,
    nationality: p.nationality,
    position: p.position,
    foot: p.foot,
    currentTeam: lastClub,
    externalIds: { wikipedia: p.page },
    dataSource: {
      type: 'import',
      note: 'Wikipedia "Career statistics" (CC BY-SA 4.0): apps and goals only. Reserve teams are kept but flagged (not counted by default); "Other" = super cups, Club World Cup and similar; competitive internationals include qualifiers.',
      url: `https://en.wikipedia.org/wiki/${p.page}`,
      updatedAt,
    },
    seasons: [...club.rows, ...intl.rows],
  };
  console.log(`${p.slug}: CLB ${ca} trận/${cg} bàn · ĐTQG ${ia}/${ig} · ${data.seasons.length} dòng · cập nhật ${updatedAt} · CLB hiện tại ${lastClub}`);
  if (checkOnly) continue;
  writeFileSync(`src/data/players/${p.slug}.json`, JSON.stringify(data, null, 2) + '\n');
  const log = `src/data/matches/${p.slug}.json`;
  if (!existsSync(log)) writeFileSync(log, JSON.stringify({ player: p.slug, matches: [] }, null, 2) + '\n');
}
