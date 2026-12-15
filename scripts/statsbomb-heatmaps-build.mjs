/** Gộp lưới đếm từng trận (.cache/statsbomb/events-agg) thành một file cho mỗi cầu thủ: src/data/heatmaps/<slug>.json */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';

const CACHE = '.cache/statsbomb';
const OUT = 'src/data/heatmaps';
const CELLS = 24 * 16;
const LABEL = {
  'La Liga': 'La Liga', 'Premier League': 'Premier League', 'Serie A': 'Serie A', 'Ligue 1': 'Ligue 1', '1. Bundesliga': 'Bundesliga',
  'Champions League': 'Champions League', 'UEFA Europa League': 'Europa League', 'Copa del Rey': 'Copa del Rey',
  'FIFA World Cup': 'World Cup', 'UEFA Euro': 'Euro', 'Copa America': 'Copa América', 'African Cup of Nations': 'AFCON',
  'Major League Soccer': 'MLS', 'Indian Super league': 'Indian Super League',
};
const NATIONAL = new Set(['FIFA World Cup', 'UEFA Euro', 'Copa America', 'African Cup of Nations', 'FIFA U20 World Cup']);
const MIN_ACTIONS = 300; // ít hơn thì bản đồ không có ý nghĩa

const dense = (sparse) => { const a = new Array(CELLS).fill(0); for (const [c, n] of Object.entries(sparse)) a[Number(c)] = n; return a; };
const add = (into, sparse) => { for (const [c, n] of Object.entries(sparse)) into[Number(c)] += n; };

export function build() {
  const index = JSON.parse(readFileSync(`${CACHE}/index.json`, 'utf8'));
  const played = new Map(); // `${slug}|${matchId}` có đá không
  for (const [slug, e] of Object.entries(index)) for (const m of e.matches) if (m.played) played.set(`${slug}|${m.id}`, m);
  const per = {}; // slug -> key -> group
  for (const f of readdirSync(`${CACHE}/events-agg`)) {
    const matchId = Number(f.slice(0, -5));
    const data = JSON.parse(readFileSync(`${CACHE}/events-agg/${f}`, 'utf8'));
    for (const [slug, a] of Object.entries(data)) {
      const key = LABEL[a.comp] ?? a.comp;
      const g = ((per[slug] ??= {})[key] ??= { label: key, national: NATIONAL.has(a.comp), seasons: new Set(), matches: 0, actions: new Array(CELLS).fill(0), shots: new Array(CELLS).fill(0), goals: new Array(CELLS).fill(0) });
      g.matches++; g.seasons.add(a.season);
      add(g.actions, a.actions); add(g.shots, a.shots); add(g.goals, a.goals);
    }
  }
  mkdirSync(OUT, { recursive: true });
  for (const f of readdirSync(OUT)) rmSync(`${OUT}/${f}`);
  let players = 0, groupsTotal = 0;
  for (const [slug, groups] of Object.entries(per)) {
    const kept = Object.values(groups)
      .filter((g) => g.actions.reduce((s, n) => s + n, 0) >= MIN_ACTIONS)
      .sort((a, b) => b.matches - a.matches)
      .map((g) => ({ key: g.label, national: g.national, seasons: [...g.seasons].sort(), matches: g.matches, actions: g.actions, shots: g.shots, goals: g.goals }));
    if (!kept.length) continue;
    writeFileSync(`${OUT}/${slug}.json`, JSON.stringify({ slug, cols: 24, rows: 16, groups: kept }) + '\n');
    players++; groupsTotal += kept.length;
  }
  console.log(`Ghi ${players} cầu thủ (${groupsTotal} nhóm giải) vào ${OUT}`);
}
