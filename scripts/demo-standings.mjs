// Sinh src/data/standings.json DỮ LIỆU MINH HỌA (không gọi API). Chạy: node scripts/demo-standings.mjs
import { writeFileSync } from 'node:fs';

const T = {
  'Premier League': ['Arsenal', 'Manchester City', 'Liverpool', 'Chelsea', 'Aston Villa', 'Newcastle', 'Tottenham', 'Brighton', 'Manchester United', 'West Ham', 'Fulham', 'Everton', 'Brentford', 'Crystal Palace', 'Bournemouth', 'Wolverhampton', 'Nottingham Forest', 'Leeds United', 'Burnley', 'Sunderland'],
  'La Liga': ['Barcelona', 'Real Madrid', 'Atlético Madrid', 'Villarreal', 'Real Sociedad', 'Athletic Club', 'Sevilla', 'Valencia', 'Betis', 'Girona', 'Osasuna', 'Celta Vigo', 'Getafe', 'Mallorca', 'Rayo Vallecano', 'Alavés', 'Espanyol', 'Elche', 'Levante', 'Oviedo'],
  'Serie A': ['Inter', 'Napoli', 'AC Milan', 'Juventus', 'Roma', 'Atalanta', 'Lazio', 'Bologna', 'Fiorentina', 'Torino', 'Genoa', 'Udinese', 'Como', 'Cagliari', 'Parma', 'Lecce', 'Sassuolo', 'Cremonese', 'Verona', 'Pisa'],
  Bundesliga: ['Bayern Munich', 'Borussia Dortmund', 'RB Leipzig', 'Bayer Leverkusen', 'Eintracht Frankfurt', 'VfB Stuttgart', 'Freiburg', 'Hoffenheim', 'Werder Bremen', 'Union Berlin', 'Mainz', 'Wolfsburg', 'Augsburg', 'Köln', 'Hamburger SV', 'Heidenheim', 'St. Pauli', 'Gladbach'],
  'Ligue 1': ['Paris Saint-Germain', 'Marseille', 'Monaco', 'Lyon', 'Lille', 'Nice', 'Lens', 'Rennes', 'Strasbourg', 'Toulouse', 'Nantes', 'Brest', 'Angers', 'Lorient', 'Le Havre', 'Auxerre', 'Metz', 'Paris FC'],
};
const h = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const tables = {};
for (const [league, teams] of Object.entries(T)) {
  const n = teams.length, played = 15;
  tables[league] = {
    season: '2026/2027',
    rows: teams.map((name, i) => {
      const won = Math.max(1, Math.round(((n - i) / n) * 11 + (h(name) % 3) - 1));
      const lost = Math.max(0, Math.min(played - won, Math.round((i / n) * 9 + (h(name + 'l') % 2))));
      const draw = played - won - lost;
      const gf = won * 2 + draw + (h(name + 'g') % 6), ga = lost * 2 + draw + (h(name + 'a') % 5);
      const form = [...Array(5)].map((_, k) => 'WDL'[(h(name + k) % 7) < 4 - Math.floor((i / n) * 3) ? 0 : (h(name + k) % 3 === 0 ? 1 : 2)]).join('');
      return { pos: 0, team: { name }, played, won, draw, lost, gf, ga, gd: gf - ga, points: won * 3 + draw, form };
    }).sort((a, b) => b.points - a.points || b.gd - a.gd || b.gf - a.gf).map((r, i) => ({ ...r, pos: i + 1 })),
  };
}
const base = process.argv[2] ?? new Date().toISOString().slice(0, 10);
writeFileSync(new URL('../src/data/standings.json', import.meta.url), JSON.stringify({ updatedAt: `${base}T04:00:00Z`, source: 'demo', tables }, null, 1) + '\n');
console.log('Đã ghi bảng minh họa cho', Object.keys(tables).length, 'giải');
