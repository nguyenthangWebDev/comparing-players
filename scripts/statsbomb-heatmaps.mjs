/**
 * Bản đồ nhiệt từ StatsBomb Open Data (https://github.com/statsbomb/open-data).
 *
 *   node scripts/statsbomb-heatmaps.mjs lineups   # tải đội hình mọi trận nam, ghép với cầu thủ của site
 *   node scripts/statsbomb-heatmaps.mjs events    # tải sự kiện các trận có cầu thủ của site, gộp thành lưới
 *   node scripts/statsbomb-heatmaps.mjs report    # xem kết quả ghép tên
 *
 * Điều khoản của StatsBomb (LICENSE.pdf trong kho dữ liệu): không đăng lại dữ liệu gốc, không dùng thương mại,
 * phải ghi nguồn kèm logo. Vì vậy: dữ liệu gốc chỉ nằm ở .cache/ (git bỏ qua); thứ được commit chỉ là lưới đếm
 * đã gộp (src/data/heatmaps/<slug>.json), không có từng pha bóng.
 *
 * Toạ độ StatsBomb: sân 120 x 80, mỗi đội luôn tấn công từ x=0 sang x=120 (đã chuẩn hoá sẵn, không phải lật).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';

const RAW = 'https://raw.githubusercontent.com/statsbomb/open-data/master/data';
const CACHE = '.cache/statsbomb';
const OUT = 'src/data/heatmaps';
export const COLS = 24;
export const ROWS = 16;
const CONCURRENCY = 8;

const norm = (s) => String(s ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

async function get(url, file) {
  if (file && existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'comparing-players-data-import/0.1' } });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(String(r.status));
      const text = await r.text();
      if (file) writeFileSync(file, text);
      return JSON.parse(text);
    } catch (e) {
      if (i === 3) { console.error('lỗi tải', url, String(e)); return undefined; }
      await new Promise((r) => setTimeout(r, 800 * (i + 1)));
    }
  }
}

async function pool(items, fn) {
  let i = 0, done = 0;
  const run = async () => { while (i < items.length) { const it = items[i++]; await fn(it); if (++done % 100 === 0) console.log(`  ${done}/${items.length}`); } };
  await Promise.all(Array.from({ length: CONCURRENCY }, run));
}

const COMP_LABEL = {
  'La Liga': 'La Liga', 'Premier League': 'Premier League', 'Serie A': 'Serie A', 'Ligue 1': 'Ligue 1', '1. Bundesliga': 'Bundesliga',
  'Champions League': 'Champions League', 'UEFA Europa League': 'Europa League', 'Copa del Rey': 'Copa del Rey',
  'FIFA World Cup': 'World Cup', 'UEFA Euro': 'Euro', 'Copa America': 'Copa América', 'African Cup of Nations': 'AFCON',
  'Major League Soccer': 'MLS', 'Indian Super league': 'Indian Super League',
};
const compKey = (name) => norm(COMP_LABEL[name] ?? name).replace(/ /g, '-');

/** Tên quốc gia tiếng Anh của StatsBomb ↔ mã quốc gia của site. */
function countryNames(code) {
  if (code.startsWith('GB-')) return { 'GB-ENG': ['england'], 'GB-SCT': ['scotland'], 'GB-WLS': ['wales'], 'GB-NIR': ['northern ireland'] }[code] ?? [];
  const en = new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? '';
  const extra = { KR: ['korea republic', 'south korea'], CZ: ['czech republic', 'czechia'], CI: ["cote d ivoire", 'ivory coast'], CD: ['congo dr', 'dr congo'], US: ['united states', 'usa'], IR: ['iran'], RU: ['russia'], TR: ['turkey', 'turkiye'] }[code] ?? [];
  return [norm(en), ...extra.map(norm)];
}

function loadSitePlayers() {
  return readdirSync('src/data/players').filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(`src/data/players/${f}`, 'utf8')));
}

/** Một cầu thủ trong đội hình StatsBomb có phải cầu thủ của site không? Tên + quốc tịch cùng khớp. */
function buildMatcher(players) {
  const byName = new Map();
  const add = (n, p) => { if (n) byName.set(n, [...(byName.get(n) ?? []), p]); };
  for (const p of players) { add(norm(p.fullName), p); add(norm(p.name), p); }
  const countries = new Map(players.map((p) => [p.slug, countryNames(p.nationality)]));
  return (sb) => {
    const cands = new Set();
    for (const n of [norm(sb.player_name), norm(sb.player_nickname)]) for (const p of byName.get(n) ?? []) cands.add(p);
    const country = norm(sb.country?.name);
    const ok = [...cands].filter((p) => (countries.get(p.slug) ?? []).includes(country));
    return ok.length === 1 ? ok[0] : null;
  };
}

async function lineups() {
  mkdirSync(`${CACHE}/matches`, { recursive: true });
  mkdirSync(`${CACHE}/lineups`, { recursive: true });
  const comps = await get(`${RAW}/competitions.json`, `${CACHE}/competitions.json`);
  const male = comps.filter((c) => c.competition_gender === 'male');
  const matches = [];
  for (const c of male) {
    const ms = await get(`${RAW}/matches/${c.competition_id}/${c.season_id}.json`, `${CACHE}/matches/${c.competition_id}_${c.season_id}.json`);
    for (const m of ms ?? []) matches.push({ id: m.match_id, comp: c.competition_name, season: c.season_name, date: m.match_date });
  }
  console.log(`${matches.length} trận nam; tải đội hình…`);
  await pool(matches, (m) => get(`${RAW}/lineups/${m.id}.json`, `${CACHE}/lineups/${m.id}.json`));
  const match = buildMatcher(loadSitePlayers());
  const index = {}; // slug -> { sbIds:Set, matches:[{id,comp,season,sbId,played}] }
  for (const m of matches) {
    const file = `${CACHE}/lineups/${m.id}.json`;
    if (!existsSync(file)) continue;
    for (const team of JSON.parse(readFileSync(file, 'utf8'))) {
      for (const pl of team.lineup) {
        const p = match(pl);
        if (!p) continue;
        const e = (index[p.slug] ??= { sbName: pl.player_name, matches: [] });
        e.matches.push({ id: m.id, comp: m.comp, season: m.season, sbId: pl.player_id, played: (pl.positions?.length ?? 0) > 0 });
      }
    }
  }
  writeFileSync(`${CACHE}/index.json`, JSON.stringify(index));
  report();
}

function report() {
  const index = JSON.parse(readFileSync(`${CACHE}/index.json`, 'utf8'));
  const rows = Object.entries(index).map(([slug, e]) => [slug, e.matches.filter((m) => m.played).length]).sort((a, b) => b[1] - a[1]);
  const ids = new Set(Object.values(index).flatMap((e) => e.matches.filter((m) => m.played).map((m) => m.id)));
  console.log(`${rows.length} cầu thủ của site có dữ liệu; ${ids.size} trận cần tải sự kiện`);
  console.log(rows.slice(0, 40).map(([s, n]) => `${s} ${n}`).join(' | '));
}

const GENERIC_SKIP = new Set(['Starting XI', 'Half Start', 'Half End', 'Substitution', 'Tactical Shift', 'Injury Stoppage', 'Referee Ball-Drop', 'Bad Behaviour', 'Player On', 'Player Off', 'Own Goal Against', 'Own Goal For', 'Camera On', 'Camera off']);
const cell = (x, y) => Math.min(ROWS - 1, Math.max(0, Math.floor((y / 80) * ROWS))) * COLS + Math.min(COLS - 1, Math.max(0, Math.floor((x / 120) * COLS)));

async function events() {
  mkdirSync(`${CACHE}/events-agg`, { recursive: true });
  const index = JSON.parse(readFileSync(`${CACHE}/index.json`, 'utf8'));
  const wanted = new Map(); // matchId -> [{slug, sbId, comp, season}]
  for (const [slug, e] of Object.entries(index)) for (const m of e.matches) if (m.played) wanted.set(m.id, [...(wanted.get(m.id) ?? []), { slug, ...m }]);
  const ids = [...wanted.keys()];
  console.log(`tải sự kiện ${ids.length} trận (chỉ giữ lưới đếm của cầu thủ cần thiết)…`);
  await pool(ids, async (id) => {
    const aggFile = `${CACHE}/events-agg/${id}.json`;
    if (existsSync(aggFile)) return;
    const evs = await get(`${RAW}/events/${id}.json`, null);
    if (!evs) return;
    const mine = new Map(wanted.get(id).map((w) => [w.sbId, w]));
    const out = {};
    for (const ev of evs) {
      const w = mine.get(ev.player?.id);
      if (!w || !ev.location || GENERIC_SKIP.has(ev.type?.name)) continue;
      const a = (out[w.slug] ??= { comp: w.comp, season: w.season, actions: {}, shots: {}, goals: {} });
      const c = cell(ev.location[0], ev.location[1]);
      a.actions[c] = (a.actions[c] ?? 0) + 1;
      if (ev.type.name === 'Shot' && ev.shot?.type?.name !== 'Penalty') {
        a.shots[c] = (a.shots[c] ?? 0) + 1;
        if (ev.shot?.outcome?.name === 'Goal') a.goals[c] = (a.goals[c] ?? 0) + 1;
      }
    }
    writeFileSync(aggFile, JSON.stringify(out));
  });
}

const cmd = process.argv[2];
if (cmd === 'lineups') await lineups();
else if (cmd === 'events') await events();
else if (cmd === 'report') report();
else if (cmd === 'build') await (await import('./statsbomb-heatmaps-build.mjs')).build();
else console.log('Dùng: lineups | events | report | build');
