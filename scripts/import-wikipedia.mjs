#!/usr/bin/env node
/**
 * Nhập thống kê sự nghiệp THẬT từ bảng "Career statistics" trên Wikipedia tiếng Anh (CC BY-SA 4.0)
 * cho mọi cầu thủ trong scripts/wikipedia-players.json.
 *
 * Ghi vào CSDL (db/): Postgres qua DATABASE_URL, hoặc PGlite ở .data/pglite khi chạy local.
 * Sau đó `npm run db:export` xuất ra src/data/players/*.json cho web.
 *
 *   npm run data:wikipedia                          # chỉ tải trang đã thay đổi từ lần trước
 *   npm run data:wikipedia -- --only Lionel_Messi   # chỉ một số trang (phân tách bằng dấu phẩy)
 *   npm run data:wikipedia -- --force               # tải lại hết, kể cả người đã giải nghệ
 *   npm run data:wikipedia -- --cache <dir>         # nơi lưu bản wikitext đã tải (mặc định .cache/wikipedia)
 *   npm run data:wikipedia -- --offline             # chỉ đọc bản đã lưu, không gọi mạng (để thử parser)
 *   npm run data:wikipedia -- --check               # phân tích + đối chiếu, không ghi gì
 *
 * Tiết kiệm yêu cầu tới Wikipedia:
 *  - Cầu thủ đã giải nghệ (players.status = 'retired') không được hỏi lại, trừ khi --force.
 *  - Trang đã nhập: hỏi kèm If-Modified-Since → trang chưa đổi thì Wikipedia trả 304, không tải lại.
 *
 * Bảng Wikipedia chỉ có số TRẬN và BÀN THẮNG; các trường khác để trống (giao diện hiện "—").
 * Mỗi cầu thủ được đối chiếu với dòng tổng của chính bảng; lệch là bỏ qua cầu thủ đó và GIỮ NGUYÊN
 * dữ liệu cũ trong CSDL — một trang Wikipedia bị sửa hỏng không làm hỏng dữ liệu đang chạy.
 */
import { parseHeight, parseHonours } from './wiki-honours.mjs';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { openDb } from '../db/client.ts';
import { migrate } from '../db/migrate.ts';
import { getRevisions, inferStatus, loadPlayer, playerIndex, savePlayer, setRevision, setStatus, touchRevision } from '../db/repo.ts';

const args = process.argv.slice(2);
const arg = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
/** Tổng lệch tối đa (trận + bàn) giữa các cột giải và cột Total trong một hàng CLB. */
const ROW_TOLERANCE = 4;
const CACHE = arg('--cache') ?? '.cache/wikipedia';
const OFFLINE = args.includes('--offline');
const CHECK = args.includes('--check');
const FORCE = args.includes('--force');
// Dấu phẩy tách trang, trừ dấu phẩy nằm trong tên trang như "Chris_Wood_(footballer,_born_1991)"
const ONLY = arg('--only')?.split(/,(?!_)/);
const UA = 'comparing-players-data-import/0.1';

const CONFIG = JSON.parse(readFileSync('scripts/wikipedia-players.json', 'utf8'));

// ---------- tải wikitext (cache + lịch sự với máy chủ Wikipedia) ----------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastFetch = 0;

/**
 * Tải wikitext thô. ifModifiedSince (ISO) → nếu trang chưa đổi, Wikipedia trả 304 và hàm trả null.
 * Trả về cả Last-Modified để lần sau hỏi lại.
 */
async function fetchRaw(title, ifModifiedSince = null) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const wait = lastFetch + 1500 - Date.now();
    if (wait > 0) await sleep(wait);
    lastFetch = Date.now();
    const headers = { 'User-Agent': UA };
    if (ifModifiedSince) headers['If-Modified-Since'] = new Date(ifModifiedSince).toUTCString();
    const res = await fetch(`https://en.wikipedia.org/w/index.php?title=${encodeURIComponent(title)}&action=raw`, { headers });
    if (res.status === 304) return null;
    if (res.ok) {
      const lm = res.headers.get('last-modified');
      return { text: await res.text(), lastModified: lm ? new Date(lm).toISOString() : null };
    }
    if (res.status === 429 || res.status >= 500) { await sleep(15000 * (attempt + 1)); continue; }
    throw new Error(`HTTP ${res.status}`);
  }
  throw new Error('quá nhiều lần bị từ chối (429)');
}

/** Wikitext của trang (đi theo chuyển hướng). Trả null nếu trang không đổi kể từ `since`. */
async function loadWikitext(page, since = null, resolved = null) {
  mkdirSync(CACHE, { recursive: true });
  const file = join(CACHE, `${page.replace(/\//g, '_')}.wiki`);
  if (OFFLINE) {
    if (!existsSync(file)) throw new Error('không có trong cache');
    return { text: readFileSync(file, 'utf8'), title: resolved ?? page, lastModified: null };
  }
  let title = resolved ?? page, got = null;
  for (let hop = 0; hop < 3; hop++) {
    got = await fetchRaw(title, hop === 0 ? since : null);
    if (got === null) return null;
    const redirect = got.text.match(/^#REDIRECT\s*\[\[([^\]|#]+)/i);
    if (!redirect) break;
    title = redirect[1].trim().replace(/ /g, '_');
  }
  writeFileSync(file, got.text);
  return { text: got.text, title, lastModified: got.lastModified };
}

// ---------- làm sạch wikitext ----------

/** Vị trí kết thúc của template bắt đầu tại i ("{{"), tính cả lồng nhau. */
function templateEnd(s, i) {
  let depth = 0;
  for (; i < s.length; i++) {
    if (s.startsWith('{{', i)) { depth++; i++; } else if (s.startsWith('}}', i)) { depth--; i++; if (depth === 0) return i + 1; }
  }
  return s.length;
}

/** Vị trí "|" đầu tiên không nằm trong template/liên kết lồng nhau. */
function topLevelPipe(s) {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const two = s.slice(i, i + 2);
    if (two === '{{' || two === '[[') { depth++; i++; } else if (two === '}}' || two === ']]') { depth--; i++; } else if (s[i] === '|' && depth === 0) return i;
  }
  return s.length - 1;
}

/** Xóa template theo tên; keep=true giữ lại tham số cuối (dùng cho nowrap, small…). */
function stripTemplates(s, names, keep = false) {
  const re = new RegExp(`\\{\\{\\s*(?:${names.join('|')})\\s*[|}]`, 'gi');
  let m;
  while ((m = re.exec(s))) {
    const end = templateEnd(s, m.index);
    const inner = s.slice(m.index + 2, end - 2);
    const repl = keep ? inner.slice(topLevelPipe(inner) + 1) : '';
    s = s.slice(0, m.index) + repl + s.slice(end);
    re.lastIndex = m.index;
  }
  return s;
}

function clean(s) {
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(/<ref[^>]*\/>/gi, '').replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '');
  s = stripTemplates(s, ['efn', 'efn-ua', 'efn-lr', 'efn-lg', 'sfn', 'sfnp', 'refn', 'cn', 'citation needed', 'ref label', 'note label', 'rp', 'dagger', 'sup']);
  s = stripTemplates(s, ['nowrap', 'small', 'center', 'nobold', 'sort', 'sortname', 'flagicon'], true);
  return s.replace(/<\/?(small|span|sup|br|b|i)[^>]*>/gi, '').replace(/'''?/g, '');
}

/** [[Đích|Chữ]] → {text, target}. */
function link(cell) {
  const m = cell.match(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/);
  return m ? { target: m[1].trim(), text: (m[2] ?? m[1]).trim() } : { target: null, text: cell.replace(/\[\[|\]\]/g, '').trim() };
}

/** Bảng đầu tiên sau tiêu đề (cấp bất kỳ) khớp regex, trong phạm vi mục "Career statistics". */
function tableAfter(wikitext, heading) {
  const career = wikitext.search(/^==\s*Career statistics\s*==/im);
  if (career < 0) throw new Error('không có mục "Career statistics"');
  const rest = wikitext.slice(career);
  const h = rest.search(new RegExp(`^={3,4}\\s*${heading}\\s*={3,4}`, 'im'));
  if (h < 0) throw new Error(`không có mục ${heading}`);
  const start = rest.indexOf('{|', h);
  const next = rest.slice(h + 3).search(/^==[^=]/m);
  if (start < 0 || (next >= 0 && start > h + 3 + next)) throw new Error(`mục ${heading} không có bảng`);
  return { table: clean(rest.slice(start, rest.indexOf('\n|}', start))), heading: rest.slice(h, start) };
}

// ---------- phân tích bảng ----------

const ATTR = /^\s*((?:rowspan|colspan|scope|style|class|align|width|data-sort-value)\s*=\s*("[^"]*"|[^\s|]*)\s*)+\|(?!\|)/i;

function parseCell(raw) {
  let span = 1, rowspan = 1;
  const m = raw.match(ATTR);
  if (m) {
    span = Number(m[0].match(/colspan\s*=\s*"?(\d+)/i)?.[1] ?? 1);
    rowspan = Number(m[0].match(/rowspan\s*=\s*"?(\d+)/i)?.[1] ?? 1);
    raw = raw.slice(m[0].length);
  }
  // "1|||0": ô thứ hai có phần thuộc tính rỗng ("|0") → nội dung là "0"
  return { text: raw.replace(/^\|(?!\|)/, '').trim(), span, rowspan };
}

/** Các hàng: { header, cells: [{text, span, rowspan}] }. */
function rows(table) {
  const out = [];
  for (const block of table.split(/\n\|-[^\n]*/)) {
    const lines = block.split('\n').filter((l) => /^[|!]/.test(l) && !/^\|[+}]/.test(l) && !/^\{\|/.test(l));
    if (!lines.length) continue;
    const cells = [];
    for (const l of lines) {
      const body = l.slice(l.startsWith('||') || l.startsWith('!!') ? 2 : 1);
      for (const c of body.split(l[0] === '!' ? /!!|\|\|/ : /\|\|/)) cells.push(parseCell(c));
    }
    out.push({ header: lines.every((l) => l[0] === '!'), firstHeader: lines[0][0] === '!', cells });
  }
  return out;
}

/**
 * Cột của bảng từ 1–2 hàng tiêu đề: [{group, sub}]. Ô có rowspan=2 ở hàng 1 là cột đơn;
 * ô có colspan ở hàng 1 là nhóm, tên cột con lấy lần lượt từ hàng 2.
 */
function columns(rs) {
  const [h1, h2] = rs;
  const cols = [];
  const subs = h2 && h2.header ? h2.cells.flatMap((c) => Array(c.span).fill(c.text)) : [];
  let si = 0;
  for (const c of h1.cells) {
    const label = link(c.text).text.replace(/\{\{.*$/, '').trim();
    if (c.span === 1 && (c.rowspan > 1 || !subs.length)) cols.push({ group: label, sub: label });
    else for (let i = 0; i < c.span; i++) cols.push({ group: label, sub: subs[si++] ?? '' });
  }
  return { cols, headerRows: subs.length ? 2 : 1 };
}

const num = (s) => {
  // "3*": dấu chú thích sau con số ("16+" = "ít nhất 16" thì không đoán)
  const t = link(s).text.replace(/[,\s]/g, '').replace(/^\((\d+)\)$/, '$1').replace(/^(\d+)[*†‡]$/, '$1');
  if (/^(—|–|―|-|−|n\/a|)$/i.test(t)) return null;
  if (!/^\d+$/.test(t)) throw new Error(`ô không phải số: "${s}"`);
  return Number(t);
};

const expand = (cells) => cells.flatMap((c) => Array.from({ length: c.span }, () => c.text));

/**
 * Trải các hàng dữ liệu thành lưới đủ `width` cột, theo đúng luật rowspan/colspan của bảng:
 * ô có rowspan=n chiếm chỗ ở n-1 hàng tiếp theo (vd. tên CLB, hoặc cột "Division" gộp nhiều mùa).
 * full[i] === undefined nghĩa là hàng thiếu ô; overflow = hàng thừa ô.
 */
function fillRows(rs, width) {
  const carry = Array(width).fill(null);
  return rs.map((r) => {
    const full = Array(width).fill(undefined);
    for (let i = 0; i < width; i++) if (carry[i]?.left > 0) { full[i] = carry[i].text; carry[i].left--; }
    let col = 0, overflow = false;
    for (const c of r.cells) for (let k = 0; k < c.span; k++) {
      while (col < width && full[col] !== undefined) col++;
      if (col >= width) { overflow = true; continue; }
      full[col] = c.text;
      if (c.rowspan > 1) carry[col] = { text: c.text, left: c.rowspan - 1 };
      col++;
    }
    return { ...r, full, complete: full.every((x) => x !== undefined), overflow };
  });
}

function seasonLabel(s) {
  const t = link(s).text.replace(/\s/g, '').replace(/[*†‡]+$/, ''); // "1993*" = có chú thích
  let m = t.match(/^(\d{4})[–\-/](\d{2}|\d{4})$/);
  if (m) {
    const y = Number(m[1]);
    const end = m[2].length === 2 ? Math.floor(y / 100) * 100 + Number(m[2]) + (Number(m[2]) < y % 100 ? 100 : 0) : Number(m[2]);
    if (end !== y + 1) throw new Error(`mùa lạ: ${s}`);
    return `${y}-${end}`;
  }
  if ((m = t.match(/^(\d{4})$/))) return m[1];
  throw new Error(`mùa không đọc được: "${s}"`);
}

/** Tên nhóm cột trên bảng CLB → loại giải. */
function clubGroupType(label) {
  const l = label.toLowerCase();
  if (/^total$/.test(l)) return 'total';
  if (/league cup|efl cup|coupe de la ligue|copa de la liga|taça da liga/.test(l)) return 'league_cup';
  if (/^league$|^division$/.test(l)) return 'league';
  if (/cup|pokal|coppa|copa|coupe|taça|knvb/.test(l) && !/champions|uefa|europe|continental|club world/.test(l)) return 'domestic_cup';
  if (/continental|europe|uefa|champions|libertadores|sudamericana|concacaf|afc|caf/.test(l)) return 'continental';
  if (/other|state/.test(l)) return 'super_cup';
  return null;
}
const CLUB_COMPETITION = {
  domestic_cup: 'National cup', league_cup: 'League cup', continental: 'Continental',
  super_cup: 'Other (super cups, Club World Cup, …)',
};

/** Đội trẻ / đội B: "Barcelona B", "Sporting CP B", "Real Madrid Castilla", "... U19"… */
const isReserve = (team) => /\s(B|C|II|III)$|\b(U-?\d{2}|Juvenil|Youth|Primavera|Castilla|Atlètic|Atlético B|Reserves|Jong)\b/i.test(team);

function parseClub(table) {
  const rs = rows(table);
  const { cols, headerRows } = columns(rs);
  const width = cols.length;
  const groups = [...new Set(cols.map((c) => c.group))].slice(2);
  const plan = [];
  // Cột "Division" đứng riêng (không thuộc nhóm League) → dùng làm tên giải cho nhóm League
  const soloDiv = cols.findIndex((c) => /^division$/i.test(c.group) && c.group === c.sub);
  for (const g of groups) {
    if (/^division$/i.test(g) && soloDiv >= 0) continue;
    const type = clubGroupType(g);
    if (!type) throw new Error(`nhóm cột CLB không rõ: "${g}"`);
    if (type === 'total') continue;
    const idx = (sub) => cols.findIndex((c) => c.group === g && new RegExp(`^${sub}$`, 'i').test(c.sub));
    const apps = idx('apps?'), goals = idx('goals?');
    const div = idx('division|league') >= 0 ? idx('division|league') : type === 'league' ? soloDiv : -1;
    if (apps < 0 || goals < 0) throw new Error(`nhóm "${g}" thiếu cột Apps/Goals`);
    plan.push({ type, apps, goals, div, label: /state/i.test(g) ? 'State league' : null });
  }
  const tg = groups.find((g) => clubGroupType(g) === 'total');
  const totApps = cols.findIndex((c) => c.group === tg && /^apps?$/i.test(c.sub));
  const totGoals = cols.findIndex((c) => c.group === tg && /^goals?$/i.test(c.sub));
  let rowTotals = [0, 0];
  const rowNotes = [];
  const out = [];
  let club = null, total = null;
  for (const r of fillRows(rs.slice(headerRows), width)) {
    const cells = expand(r.cells);
    if (r.firstHeader) {
      if (/career total/i.test(r.cells[0].text)) total = cells.slice(-2).map(num);
      continue;
    }
    if (!r.complete || r.overflow) throw new Error(`hàng CLB lạ (${cells.length}/${width} ô): ${cells.slice(0, 4).join(' | ')}`);
    const row = r.full;
    club = link(row[0]).text.replace(/^→\s*/, '').replace(/\s*\(loan\)$/i, '');
    if (/total/i.test(row[1])) continue;
    const season = seasonLabel(row[1]);
    // Mỗi hàng phải tự khớp: tổng các giải = cột Total của chính hàng đó
    if (totApps >= 0) {
      const [ta, tgoals] = [num(row[totApps]) ?? 0, num(row[totGoals]) ?? 0];
      const sa = plan.reduce((a, p) => a + (num(row[p.apps]) ?? 0), 0);
      const sg = plan.reduce((a, p) => a + (num(row[p.goals]) ?? 0), 0);
      if (sa !== ta || sg !== tgoals) {
        // Lệch nhỏ trong một hàng (nguồn quên cập nhật cột Total hoặc một cột giải): tin các cột theo giải,
        // vì đó là số được lưu từng dòng, và ghi chú lại. Lệch lớn thì bảng không đáng tin → bỏ qua cầu thủ.
        if (Math.abs(sa - ta) + Math.abs(sg - tgoals) > ROW_TOLERANCE) throw new Error(`${club} ${season}: các cột cộng lại ${sa}/${sg} ≠ cột Total ${ta}/${tgoals}`);
        rowNotes.push(`${club} ${season}: cột Total ghi ${ta}/${tgoals}, cộng các giải ra ${sa}/${sg}`);
      }
      rowTotals = [rowTotals[0] + sa, rowTotals[1] + sg];
    }
    for (const p of plan) {
      const apps = num(row[p.apps]), goals = num(row[p.goals]);
      if (!apps) continue;
      const competition = p.type === 'league' ? (p.div >= 0 ? link(row[p.div]).text : '') || 'League' : p.label ?? CLUB_COMPETITION[p.type];
      const out1 = { season, team: club, teamType: 'club', competitionType: p.type, competition, apps, goals: goals ?? 0 };
      if (isReserve(club)) out1.reserve = true;
      out.push(out1);
    }
  }
  return { rows: out, total, rowTotals: totApps >= 0 ? rowTotals : null, notes: rowNotes };
}

/** Đội tuyển chính: "Argentina national football team" (không phải under-21, Olympic…). */
const seniorCountry = (target) => {
  const m = target?.match(/^(.+?) (?:men's )?national (?:association )?(?:football|soccer) team$/i);
  return m && !/under|olympic|youth|\bU-?\d/i.test(target) ? m[1] : null;
};

/** Cùng một đội tuyển: trùng tên, hoặc hai tên của cùng liên đoàn (SFR/FR Yugoslavia → Serbia, Tây Đức → Đức). */
const sameTeam = (a, b) => a === b || (a != null && b != null && NAME_TO_CODE[a] !== undefined && NAME_TO_CODE[a] === NAME_TO_CODE[b]);

function parseIntl(table) {
  const rs = rows(table);
  const { cols, headerRows } = columns(rs);
  const width = cols.length;
  const find = (group, sub) => cols.findIndex((c) => group.test(c.group) && sub.test(c.sub));
  const comp = { apps: find(/competitive|official/i, /apps?/i), goals: find(/competitive|official/i, /goals?/i) };
  const fr = { apps: find(/friendl/i, /apps?/i), goals: find(/friendl/i, /goals?/i) };
  const split = comp.apps >= 0 && fr.apps >= 0;
  // Bảng không tách giao hữu: lấy cột Apps/Goals tổng (cột cuối cùng mang tên đó)
  const allApps = cols.map((c, i) => (/^apps?$/i.test(c.sub) ? i : -1)).filter((i) => i >= 0).at(-1);
  const allGoals = cols.map((c, i) => (/^goals?$/i.test(c.sub) ? i : -1)).filter((i) => i >= 0).at(-1);
  if (allApps === undefined || allGoals === undefined) throw new Error('bảng đội tuyển thiếu cột Apps/Goals');
  const yearCol = cols.findIndex((c) => /year|season/i.test(c.group));
  if (yearCol < 0) throw new Error('bảng đội tuyển không có cột năm');

  // Gom theo từng đội tuyển (đội một); đội kế thừa gộp làm một (sameTeam). Cầu thủ đổi đội tuyển
  // (vd. Zaha: Anh 2 trận giao hữu → Bờ Biển Ngà) lấy đội đá nhiều trận nhất.
  const teams = []; // { name, rows, total }
  const teamOf = (name) => {
    let t = teams.find((x) => sameTeam(x.name, name));
    if (!t) teams.push(t = { name, rows: [], totals: [] });
    return t;
  };
  let team = null; // tên đội của hàng hiện tại (đội một) hoặc null (đội trẻ/khác)
  for (const r of rs.slice(headerRows)) {
    const cells = expand(r.cells);
    if (r.firstHeader) {
      const label = r.cells[0].text;
      if (/total/i.test(label) && team) {
        teamOf(team).totals.push([num(cells.at(allApps - width) ?? ''), num(cells.at(allGoals - width) ?? '')]);
      }
      // Một số bảng ghi tên đội ở ô tiêu đề hàng
      const target = link(label).target;
      if (target && cells.length < width && /national/i.test(target)) team = seniorCountry(target);
      continue;
    }
    let row;
    const target0 = link(r.cells[0].text).target;
    if (cells.length === 1 && target0 && seniorCountry(target0) !== undefined) {
      team = seniorCountry(target0); // hàng chỉ có tên đội (rowspan), các hàng sau thiếu cột đầu
      continue;
    }
    if (cells.length === width) {
      team = target0 && /national/i.test(target0) ? seniorCountry(target0) : seniorCountry(target0) ?? (target0 ? null : r.cells[0].text);
      row = cells;
    } else if (cells.length === width - 1 && team !== undefined) row = [team, ...cells];
    else throw new Error(`hàng đội tuyển lạ (${cells.length}/${width} ô): ${cells.slice(0, 4).join(' | ')}`);
    if (!team) continue;
    if (/total/i.test(row[yearCol])) continue;
    const season = seasonLabel(row[yearCol]);
    const out = teamOf(team).rows;
    const push = (type, competition, a, g) => {
      const apps = num(row[a]), goals = num(row[g]);
      if (apps) out.push({ season, team, teamType: 'national', competitionType: type, competition, apps, goals: goals ?? 0 });
    };
    if (split) {
      push('intl_tournament', 'Competitive internationals', comp.apps, comp.goals);
      push('intl_friendly', 'Friendlies', fr.apps, fr.goals);
    } else {
      push('intl_mixed', 'Internationals (incl. friendlies)', allApps, allGoals);
    }
  }
  const appsOf = (t) => t.rows.reduce((n, x) => n + x.apps, 0);
  const main = teams.filter((t) => t.rows.length).sort((x, y) => appsOf(y) - appsOf(x))[0];
  if (!main) return { rows: [], total: null, country: teams[0]?.name ?? null };
  // Dòng tổng: có thể một dòng chung, hoặc mỗi tên đội một dòng (Tây Đức + Đức) → lấy cách khớp với các hàng;
  // không khớp thì để dòng cuối, bước đối chiếu phía sau sẽ báo lỗi và bỏ qua trang (không đoán).
  const sum = [appsOf(main), main.rows.reduce((n, x) => n + x.goals, 0)];
  const eq = (t) => t && t[0] === sum[0] && t[1] === sum[1];
  const added = main.totals.length > 1 ? main.totals.reduce((a, t) => [a[0] + (t[0] ?? 0), a[1] + (t[1] ?? 0)], [0, 0]) : null;
  const total = main.totals.find(eq) ?? (eq(added) ? added : main.totals.at(-1) ?? null);
  return { rows: main.rows.map((x) => ({ ...x, team: main.name })), total, country: main.name };
}

// ---------- infobox ----------

function infobox(wikitext) {
  const i = wikitext.search(/\{\{\s*Infobox (?:football|soccer) biography/i);
  if (i < 0) throw new Error('không có infobox cầu thủ');
  const body = wikitext.slice(i + 2, templateEnd(wikitext, i) - 2);
  // Tách tham số theo "|" ở cấp ngoài cùng
  const params = {};
  let depth = 0, cur = '';
  const parts = [];
  for (let k = 0; k < body.length; k++) {
    const two = body.slice(k, k + 2);
    if (two === '{{' || two === '[[') { depth++; cur += two; k++; continue; }
    if (two === '}}' || two === ']]') { depth--; cur += two; k++; continue; }
    if (body[k] === '|' && depth === 0) { parts.push(cur); cur = ''; continue; }
    cur += body[k];
  }
  parts.push(cur);
  for (const p of parts.slice(1)) {
    const eq = p.indexOf('=');
    if (eq > 0) params[p.slice(0, eq).trim().toLowerCase()] = p.slice(eq + 1).trim();
  }
  return params;
}

const POSITIONS = [
  [/goalkeeper/i, 'GK'], [/centre[- ]back|center[- ]back|sweeper/i, 'CB'], [/full[- ]back|wing[- ]back|left[- ]back|right[- ]back/i, 'FB'],
  [/defender/i, 'CB'], [/defensive[- ]midfielder/i, 'DM'], [/attacking[- ]midfielder/i, 'AM'], [/winger/i, 'W'],
  [/midfielder/i, 'CM'], [/striker|centre[- ]forward|center[- ]forward/i, 'ST'], [/forward/i, 'FW'],
];
/** Vị trí được nhắc ĐẦU TIÊN trong infobox (vị trí chính), không phải mẫu khớp đầu tiên trong danh sách. */
const position = (s) => POSITIONS.map(([re, code]) => [s.search(re), code]).filter(([i]) => i >= 0)
  .sort((a, b) => a[0] - b[0] || 0)[0]?.[1];

function birthDate(s) {
  const m = s.match(/\{\{\s*(?:birth date(?: and age)?|bda|dob)\s*\|(?:[a-z]+=[^|]*\|)*\s*(\d{4})\s*\|\s*(\d{1,2})\s*\|\s*(\d{1,2})/i);
  if (!m) throw new Error('không đọc được ngày sinh');
  return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
}

/** Ngày mất trong infobox ({{death date and age|YYYY|MM|DD|…}}); không có → undefined. */
function deathDate(s) {
  const m = (s ?? '').match(/\{\{\s*(?:death date(?: and age)?|dda)\s*\|(?:[a-z]+=[^|]*\|)*\s*(\d{4})\s*\|\s*(\d{1,2})\s*\|\s*(\d{1,2})/i);
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : undefined;
}

// ---------- quốc gia → mã ----------

const COUNTRY_ALIASES = {
  France: 'FR', England: 'GB-ENG', Scotland: 'GB-SCT', Wales: 'GB-WLS', 'Northern Ireland': 'GB-NIR',
  'Republic of Ireland': 'IE', 'Ivory Coast': 'CI', 'United States': 'US', 'Czech Republic': 'CZ',
  Turkey: 'TR', 'South Korea': 'KR', 'North Korea': 'KP', 'DR Congo': 'CD', 'Congo DR': 'CD',
  'Cape Verde': 'CV', 'North Macedonia': 'MK', Russia: 'RU', Iran: 'IR', Syria: 'SY', 'Bosnia and Herzegovina': 'BA',
  // Liên đoàn kế thừa (FIFA coi là cùng một đội tuyển)
  'West Germany': 'DE',
  // Nam Tư / Serbia & Montenegro: FIFA coi Serbia là liên đoàn kế thừa
  Yugoslavia: 'RS', 'FR Yugoslavia': 'RS', 'Serbia and Montenegro': 'RS',
  'Trinidad and Tobago': 'TT',
  // Intl trả cùng tên "Serbia" cho mã cũ YU (Nam Tư) — phải chỉ rõ
  Serbia: 'RS',
};
const NAME_TO_CODE = (() => {
  const dn = new Intl.DisplayNames(['en'], { type: 'region' });
  const map = {};
  for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
    const code = String.fromCharCode(a, b);
    try { const n = dn.of(code); if (n && n !== code) map[n] = code; } catch {}
  }
  return { ...map, ...COUNTRY_ALIASES };
})();

// ---------- tiện ích ----------

const slugify = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ø/g, 'o').replace(/ł/g, 'l')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function updatedDate(heading) {
  const m = heading.match(/\{\{\s*updated\s*\|(?:\s*match played\s*)?([^}]+)\}\}/i);
  const d = m && new Date(`${m[1].replace(/\[\[|\]\]/g, '').trim()} UTC`);
  return d && !isNaN(d) ? d.toISOString().slice(0, 10) : null;
}

/**
 * CLB hiện tại, hoặc '' nếu không còn thi đấu. Ô current_club của infobox không đủ tin:
 * người đã giải nghệ hay ghi đội họ đang làm HLV / cộng tác ("Salernitana (technical collaborator)"),
 * còn người đang đá đôi khi để trống. Quy tắc:
 *   1. Ô infobox có chức danh trong ngoặc (HLV, giám đốc…) → bỏ.
 *   2. Ô infobox trùng một CLB trong 2 mùa gần nhất của bảng (kể cả CLB chủ quản khi đang cho mượn),
 *      và mùa CLB gần nhất mới kết thúc chưa quá 1 năm → nhận.
 *   3. Không thì: bảng có mùa đang diễn ra (vd. 2026-2027 khi đang là 12/2026) → CLB của mùa đó.
 */
function currentClub(raw, clubRows, now = new Date()) {
  const rows = clubRows.filter((r) => !r.reserve);
  if (!rows.length) return '';
  const start = (s) => Number(s.slice(0, 4));
  const end = (s) => (s.includes('-') ? new Date(Date.UTC(start(s) + 1, 5, 30)) : new Date(Date.UTC(start(s), 11, 31)));
  // Mùa muộn nhất (bảng có thể xếp đội cho mượn sau đội chủ quản, nên không lấy hàng cuối)
  const last = rows.reduce((a, r) => (start(r.season) > start(a.season) ? r : a));
  const recent = rows.filter((r) => start(r.season) >= start(last.season) - 1);
  // Infobox ghi CLB hiện tại khớp một CLB gần đây → tin infobox kể cả khi bảng thống kê chậm cập nhật (tới 3 năm).
  const fresh = end(last.season) >= new Date(now.getTime() - 3 * 365 * 864e5);
  const norm = (x) => x.toLowerCase().replace(/\b(fc|cf|sc|ac|f\.c\.)\b|[^a-z0-9à-ÿ ]/g, '').replace(/\s+/g, ' ').trim();
  const role = /\((?:[^)]*\b(?:coach|manager|director|collaborator|ambassador|president|assistant|staff|owner|scout)\b[^)]*)\)/i;
  const cur = raw && !role.test(raw) ? link(raw.replace(/\(on loan[^)]*\)/i, '')).text.trim() : '';
  if (cur && fresh) {
    const hit = recent.find((r) => norm(r.team).includes(norm(cur)) || norm(cur).includes(norm(r.team)));
    if (hit) return cur;
  }
  return end(last.season) >= now ? last.team : '';
}

const sum = (rs) => [rs.reduce((a, r) => a + r.apps, 0), rs.reduce((a, r) => a + r.goals, 0)];

// ---------- chạy ----------

const db = CHECK ? null : await openDb();
if (db) await migrate(db);
const known = new Map(db ? (await playerIndex(db)).filter((p) => p.externalIds.wikipedia).map((p) => [p.externalIds.wikipedia, p]) : []);
const revisions = db ? await getRevisions(db, 'wikipedia') : new Map();

const report = { ok: [], failed: [], unchanged: [], retired: [], saved: { insert: 0, update: 0, unchanged: 0 } };
for (const entry of CONFIG.players.filter((e) => !ONLY || ONLY.includes(e.page))) {
  const { page } = entry;
  const existing = known.get(page);
  if (existing?.status === 'retired' && !FORCE && !ONLY) { report.retired.push(existing.slug); continue; }
  const rev = revisions.get(page);
  try {
    const loaded = await loadWikitext(page, existing && !FORCE ? rev?.revisionAt ?? null : null, rev?.resolvedTitle ?? null);
    if (loaded === null) {
      report.unchanged.push(existing.slug);
      await touchRevision(db, 'wikipedia', page);
      continue;
    }
    const wikitext = loaded.text;
    const info = infobox(wikitext);
    const club = tableAfter(wikitext, 'Club');
    const intl = tableAfter(wikitext, 'International');
    const c = parseClub(club.table);
    const n = parseIntl(intl.table);

    const [ca, cg] = sum(c.rows);
    const [ia, ig] = sum(n.rows);
    if (!c.rows.length) throw new Error('bảng CLB trống');
    const notes = [...c.notes];
    if (c.total && (ca !== c.total[0] || cg !== c.total[1])) {
      // Từng hàng đã khớp cột Total của nó; nếu dòng "Career total" lệch so với chính các hàng
      // thì dòng tổng đó mới là chỗ sai (chưa ai cập nhật) → dùng tổng các hàng và ghi chú.
      if (c.rowTotals && c.rowTotals[0] === ca && c.rowTotals[1] === cg && Math.abs(ca - c.total[0]) + Math.abs(cg - c.total[1]) <= 6) {
        notes.push(`dòng "Career total" của nguồn ghi ${c.total.join('/')}, cộng từng mùa ra ${ca}/${cg}`);
      } else throw new Error(`tổng CLB ${ca}/${cg} ≠ bảng ${c.total.join('/')}`);
    }
    if (n.total && (ia !== n.total[0] || ig !== n.total[1])) {
      // Dòng tổng ĐTQG lệch 1–2 so với cộng từng năm: thường là dòng tổng chưa cập nhật → dùng tổng các năm.
      if (Math.abs(ia - n.total[0]) + Math.abs(ig - n.total[1]) > 2) throw new Error(`tổng ĐTQG ${ia}/${ig} ≠ bảng ${n.total.join('/')}`);
      notes.push(`dòng tổng ĐTQG của nguồn ghi ${n.total.join('/')}, cộng từng năm ra ${ia}/${ig}`);
    }
    // Đối chiếu thêm với số trận/bàn ĐTQG trong infobox (do người khác cập nhật riêng)
    const caps = Object.keys(info).filter((k) => /^national_team\d+$/.test(k) && sameTeam(seniorCountry(link(info[k]).target), n.country));
    for (const k of caps) {
      const i = k.match(/\d+$/)[0];
      const [a, g] = [Number(link(clean(info[`national_caps${i}`] ?? '')).text.replace(/\{\{[^}]*\}\}/g, '').replace(/\D/g, '')), Number(link(clean(info[`national_goals${i}`] ?? '')).text.replace(/\{\{[^}]*\}\}/g, '').replace(/\D/g, ''))];
      if (a && (a !== ia || g !== ig)) notes.push(`infobox ghi ĐTQG ${a}/${g}, bảng ${ia}/${ig}`);
    }

    const country = entry.nationality ?? NAME_TO_CODE[n.country];
    if (!country) throw new Error(`không có mã quốc gia cho "${n.country}"`);
    for (const r of n.rows) r.team = NAME_TO_CODE[n.country] ?? country;
    // Bỏ tước hiệu in nhỏ ("<small>Sir</small><br>David Beckham") trước khi lấy dòng tên đầu tiên
    const name = entry.name ?? (clean((info.name ?? '').replace(/<small>[\s\S]*?<\/small>/gi, '').replace(/^(\s*<br\s*\/?>)+/i, '').split(/<br\s*\/?>/i)[0]).replace(/\{\{[\s\S]*?\}\}/g, '').trim() || page.replace(/_\(.*\)$/, '').replace(/_/g, ' '));
    // Lấy chữ hiển thị của liên kết: "[[Midfielder|Winger]]" là tiền vệ cánh, không phải tiền vệ trung tâm
    const pos = entry.position ?? position(clean(info.position ?? '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1'));
    if (!pos) throw new Error(`không rõ vị trí: "${info.position}"`);
    const hon = parseHonours(wikitext);
    const height = parseHeight(wikitext);
    const died = entry.deathDate ?? deathDate(info.death_date ?? wikitext.match(/\|\s*death_date\s*=([^\n]*)/)?.[1]);
    // Người đã mất thì không còn "đội hiện tại" dù bảng/infobox còn ghi.
    const current = died ? '' : currentClub(clean(info.currentclub ?? info.current_club ?? '').trim(), c.rows);

    const data = {
      slug: entry.slug ?? slugify(name),
      name,
      fullName: entry.fullName ?? (link(clean(info.full_name ?? info.fullname ?? '')).text || name),
      birthDate: entry.birthDate ?? birthDate(info.birth_date ?? wikitext.match(/\|\s*birth_date\s*=([^\n]*)/)?.[1] ?? ''),
      ...(died ? { deathDate: died } : {}),
      nationality: country,
      position: pos,
      ...(entry.foot ? { foot: entry.foot } : {}),
      ...(height ? { heightCm: height } : {}),
      currentTeam: current,
      // Giữ mã ở các nguồn khác đã ghép trước đó (vd. apiFootball), chỉ đặt lại mã Wikipedia
      externalIds: { ...(existing?.externalIds ?? {}), wikipedia: page },
      ...(hon ? { honours: hon } : {}),
      dataSource: {
        type: 'import',
        note: 'Wikipedia "Career statistics" (CC BY-SA 4.0): apps and goals only' + (hon ? '; honours counted from the "Honours" section (senior titles, runners-up excluded).' : '.') + ' Reserve teams are flagged (not counted by default); "Other" = super cups, Club World Cup and similar.' +
          (n.rows.some((r) => r.competitionType === 'intl_mixed') ? ' International friendlies are not split out by the source.' : ' Competitive internationals include qualifiers.'),
        url: `https://en.wikipedia.org/wiki/${encodeURIComponent(page)}`,
        // Ngày ghi trên bảng; không có thì ngày trang được sửa; không có nữa thì giữ ngày cũ trong CSDL.
        // KHÔNG lấy "hôm nay" — nếu không mỗi lần chạy đều thành một lần "cập nhật" giả.
        updatedAt: updatedDate(club.heading) ?? loaded.lastModified?.slice(0, 10)
          ?? (existing && db ? (await loadPlayer(db, existing.slug))?.dataSource.updatedAt : null)
          ?? new Date().toISOString().slice(0, 10),
      },
      seasons: [...c.rows, ...n.rows],
    };
    report.ok.push(`${data.slug}: CLB ${ca}/${cg} · ĐTQG ${ia}/${ig}${n.total ? '' : ' (bảng không có dòng tổng)'} · ${data.seasons.length} dòng${notes.length ? ' ⚠ ' + notes.join('; ') : ''}`);
    if (CHECK) continue;
    const saved = await savePlayer(db, data, { source: 'wikipedia' });
    report.saved[saved.action]++;
    // Trạng thái theo dữ liệu mới: có CLB hiện tại → đang đá (cả khi trước đó bị xếp nhầm là giải nghệ)
    const status = data.currentTeam ? 'active' : inferStatus(data);
    if (existing && existing.status !== status && await setStatus(db, data.slug, status, 'wikipedia')) {
      report.ok[report.ok.length - 1] += ` · trạng thái ${existing.status} → ${status}`;
    }
    if (saved.action === 'update') {
      const d = (k) => `${saved.after[k][0] - saved.before[k][0] >= 0 ? '+' : ''}${saved.after[k][0] - saved.before[k][0]} trận/${saved.after[k][1] - saved.before[k][1] >= 0 ? '+' : ''}${saved.after[k][1] - saved.before[k][1]} bàn`;
      report.ok[report.ok.length - 1] += ` → cập nhật (CLB ${d('club')}, ĐTQG ${d('national')})`;
    }
    // Chỉ ghi nhớ phiên bản khi đã lưu thành công → trang lỗi sẽ được thử lại lần sau
    if (loaded.lastModified) {
      await setRevision(db, 'wikipedia', { page, slug: data.slug, revisionId: null, revisionAt: loaded.lastModified, resolvedTitle: loaded.title });
    }
  } catch (e) {
    report.failed.push(`${page}: ${e.message}`);
  }
}

await db?.close();
console.log(`✓ ${report.ok.length} trang đọc được` + (CHECK ? '' : ` — thêm ${report.saved.insert}, cập nhật ${report.saved.update}, giữ nguyên ${report.saved.unchanged}`));
for (const l of report.ok) console.log('  ' + l);
if (report.unchanged.length) console.log(`= ${report.unchanged.length} trang chưa đổi trên Wikipedia (không tải lại)`);
if (report.retired.length) console.log(`⏸ ${report.retired.length} cầu thủ đã giải nghệ (không hỏi lại, dùng --force nếu cần): ${report.retired.join(', ')}`);
if (report.failed.length) {
  console.log(`✗ ${report.failed.length} bỏ qua (giữ nguyên dữ liệu cũ):`);
  for (const l of report.failed) console.log('  ' + l);
}
// Chỉ coi là lỗi khi có trang cần đọc mà không đọc được trang nào
if (!report.ok.length && report.failed.length) process.exit(1);
