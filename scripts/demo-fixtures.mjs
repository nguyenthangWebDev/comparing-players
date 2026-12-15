// Sinh src/data/fixtures.json DỮ LIỆU MINH HỌA (không gọi API). Chạy: node scripts/demo-fixtures.mjs
// Ngày được quy về "hôm nay" ngay khi hiển thị (xem rebaseDemo trong src/lib/fixtures.ts), nên luôn có trận.
import { writeFileSync } from 'node:fs';

const BASE = process.argv[2] ?? new Date().toISOString().slice(0, 10); // ngày gốc, offset tính từ đây
const L = {
  'Premier League': { r: 17, v: ['Etihad Stadium', 'Anfield', 'Emirates Stadium', 'Stamford Bridge', 'Old Trafford', "St James' Park"] },
  'La Liga': { r: 17, v: ['Camp Nou', 'Santiago Bernabéu', 'Metropolitano', 'La Cartuja', 'Mestalla'] },
  'Serie A': { r: 16, v: ['San Siro', 'Allianz Stadium', 'Olimpico', 'Diego Armando Maradona'] },
  Bundesliga: { r: 15, v: ['Allianz Arena', 'Signal Iduna Park', 'BayArena', 'Deutsche Bank Park'] },
  'Ligue 1': { r: 16, v: ['Parc des Princes', 'Vélodrome', 'Groupama Stadium', 'Stade Louis II'] },
  'UEFA Champions League': { r: 0, v: ['Wembley', 'Johan Cruyff Arena', 'Estádio da Luz', 'Philips Stadion'] },
  MLS: { r: 17, v: ['Chase Stadium', 'BMO Stadium', 'Lumen Field', 'Yankee Stadium'] },
  'Saudi Pro League': { r: 17, v: ['Al-Awwal Park', 'Kingdom Arena', 'Al-Inma Stadium', 'Prince Faisal Stadium'] },
};
// [giải, ngày lệch, giờ UTC, nhà, khách]
const M = [
  ['Premier League', -2, 15, 'Chelsea', 'Everton'], ['Premier League', -1, 17, 'Brighton', 'Fulham'],
  ['Premier League', 0, 12, 'Newcastle', 'West Ham'], ['Premier League', 0, 19, 'Arsenal', 'Aston Villa'],
  ['Premier League', 2, 20, 'Manchester City', 'Liverpool'], ['Premier League', 3, 15, 'Tottenham', 'Manchester United'],
  ['Premier League', 5, 17, 'Chelsea', 'Newcastle'],
  ['La Liga', -1, 20, 'Sevilla', 'Valencia'], ['La Liga', 0, 20, 'Atlético Madrid', 'Villarreal'],
  ['La Liga', 3, 20, 'Barcelona', 'Real Madrid'], ['La Liga', 4, 18, 'Real Sociedad', 'Athletic Club'],
  ['Serie A', -1, 19, 'Napoli', 'Lazio'], ['Serie A', 0, 17, 'Juventus', 'Roma'],
  ['Serie A', 2, 19, 'Inter', 'AC Milan'], ['Serie A', 4, 14, 'Atalanta', 'Fiorentina'],
  ['Bundesliga', -1, 17, 'Borussia Dortmund', 'RB Leipzig'], ['Bundesliga', 1, 17, 'Bayern Munich', 'Bayer Leverkusen'],
  ['Bundesliga', 4, 14, 'Eintracht Frankfurt', 'VfB Stuttgart'],
  ['Ligue 1', 0, 20, 'Paris Saint-Germain', 'Marseille'], ['Ligue 1', 2, 19, 'Lyon', 'Monaco'], ['Ligue 1', 5, 20, 'Lille', 'Nice'],
  ['UEFA Champions League', 1, 20, 'Real Madrid', 'Bayern Munich'], ['UEFA Champions League', 1, 20, 'Manchester City', 'Inter'],
  ['UEFA Champions League', 2, 20, 'Barcelona', 'Paris Saint-Germain'],
  ['MLS', 0, 23, 'Inter Miami', 'Los Angeles FC'], ['MLS', 2, 1, 'Seattle Sounders', 'LA Galaxy'], ['MLS', 4, 23, 'New York City FC', 'Inter Miami'],
  ['Saudi Pro League', 0, 17, 'Al Nassr', 'Al Hilal'], ['Saudi Pro League', 2, 17, 'Al Ittihad', 'Al Ahli'], ['Saudi Pro League', 5, 17, 'Al Nassr', 'Al Ettifaq'],
];
const h = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const base = new Date(BASE + 'T00:00:00Z');
const out = M.map(([league, off, hour, home, away], i) => {
  const d = new Date(base); d.setUTCDate(d.getUTCDate() + off); d.setUTCHours(hour, 0, 0, 0);
  const cfg = L[league];
  const live = home === 'Newcastle' || (home === 'Al Nassr' && off === 0);
  const pst = home === 'Lyon';
  const done = off < 0 || (off === 0 && hour <= 12 && !live);
  const status = pst ? 'PST' : live ? '1H' : done ? 'FT' : 'NS';
  const f = {
    id: 9000001 + i, date: d.toISOString().replace('.000Z', 'Z'), league,
    ...(cfg.r ? { round: `Regular Season - ${cfg.r}` } : { round: 'League Stage - 6' }),
    status, venue: cfg.v[h(home) % cfg.v.length], home: { name: home }, away: { name: away },
  };
  if (done || live) f.goals = { home: h(home + away) % 4, away: h(away + home) % 3 };
  return f;
}).sort((a, b) => a.date.localeCompare(b.date));
writeFileSync(new URL('../src/data/fixtures.json', import.meta.url), JSON.stringify({ updatedAt: `${BASE}T04:00:00Z`, source: 'demo', fixtures: out }, null, 1) + '\n');
console.log(out.length, 'trận minh họa, gốc', BASE);
