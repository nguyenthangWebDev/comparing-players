// Sinh dữ liệu MINH HỌA cho các cầu thủ HƯ CẤU.
// Đây không phải số liệu thật. Thay bằng dữ liệu thật đã kiểm chứng trước khi phát hành.
// Chạy: npm run data:demo
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '../src/data/players');
const UPDATED_AT = '2026-12-09';

function rng(seed) {
  // mulberry32 — có seed để mỗi lần chạy ra cùng một kết quả
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ageAt = (birth, isoDate) =>
  (new Date(isoDate) - new Date(birth)) / (365.2425 * 24 * 3600 * 1000);

/** Hệ số phong độ theo tuổi: tăng tới đỉnh ~27 rồi giảm dần. */
const form = (age) => Math.max(0.25, 1 - ((age - 27) / 11) ** 2);

function makeRow(r, { season, team, teamType, competitionType, competition }, rate, apps, assistRatio, partial = 1) {
  apps = Math.max(1, Math.round(apps * partial * (0.8 + r() * 0.3)));
  const starts = Math.round(apps * (0.75 + r() * 0.2));
  const minutes = Math.round(starts * (78 + r() * 10) + (apps - starts) * (15 + r() * 15));
  const goals = Math.round((minutes / 90) * rate * (0.75 + r() * 0.5));
  const assists = Math.round(goals * assistRatio * (0.7 + r() * 0.6));
  const penaltyGoals = Math.min(goals, Math.round(goals * (0.08 + r() * 0.12)));
  const freeKickGoals = Math.min(goals - penaltyGoals, Math.round(goals * r() * 0.08));
  const hatTricks = goals >= 6 ? Math.floor((goals / 18) * (0.5 + r())) : 0;
  const round1 = (x) => Math.round(x * 10) / 10;
  return {
    season, team, teamType, competitionType, competition,
    apps, starts, minutes, goals, assists, penaltyGoals, freeKickGoals, hatTricks,
    xg: round1(goals * (0.82 + r() * 0.3)),
    xa: round1(assists * (0.8 + r() * 0.35)),
  };
}

/**
 * stints: các giai đoạn ở CLB. format 'split' = mùa giải kiểu châu Âu (2019-2020),
 * 'calendar' = mùa theo năm (2019).
 */
function buildPlayer(p) {
  const r = rng(p.seed);
  const seasons = [];
  for (const s of p.stints) {
    for (let y = s.from; y < s.to; y++) {
      const split = s.format === 'split';
      const season = split ? `${y}-${y + 1}` : String(y);
      const mid = split ? `${y + 1}-01-01` : `${y}-07-01`;
      const age = ageAt(p.birthDate, mid);
      if (age < 16.5) continue;
      const partial = (split ? y === 2026 : y === 2027) ? 0.4 : 1; // mùa đang diễn ra
      const rate = p.peakRate * form(age) * s.level;
      const base = { season, team: s.team, teamType: 'club' };
      const share = Math.min(1, (age - 16) / 3); // cầu thủ trẻ đá ít hơn
      seasons.push(makeRow(r, { ...base, competitionType: 'league', competition: s.league }, rate, 34 * share, p.assistRatio, partial));
      seasons.push(makeRow(r, { ...base, competitionType: 'domestic_cup', competition: s.cup }, rate * 1.15, 4 * share, p.assistRatio, partial));
      if (s.continental) {
        seasons.push(makeRow(r, { ...base, competitionType: 'continental', competition: s.continental }, rate * 0.9, 9 * share, p.assistRatio, partial));
      }
    }
  }
  for (let y = p.intlFrom; y <= 2026; y++) {
    const age = ageAt(p.birthDate, `${y}-07-01`);
    const rate = p.peakRate * form(age) * 0.75;
    const base = { season: String(y), team: p.nationality, teamType: 'national' };
    seasons.push(makeRow(r, { ...base, competitionType: y % 2 === 0 ? 'intl_tournament' : 'intl_qualifier', competition: y % 2 === 0 ? 'Nations Cup' : 'Nations Cup Qualifiers' }, rate, 6, p.assistRatio));
    seasons.push(makeRow(r, { ...base, competitionType: 'intl_friendly', competition: 'International Friendly' }, rate, 3, p.assistRatio));
  }
  const { seed, stints, intlFrom, peakRate, assistRatio, ...profile } = p;
  return {
    ...profile,
    externalIds: { demo: p.slug },
    dataSource: { type: 'demo', updatedAt: UPDATED_AT },
    seasons,
  };
}

const UCL = 'Continental Champions Cup';
const players = [
  {
    seed: 10, slug: 'leo-varela', name: 'Leo Varela', fullName: 'Leonardo Varela Sosa',
    birthDate: '1994-06-12', nationality: 'AR', position: 'W', foot: 'left',
    currentTeam: 'Harbor City SC', peakRate: 0.95, assistRatio: 0.55, intlFrom: 2013,
    stints: [
      { team: 'Valdora CF', from: 2011, to: 2021, format: 'split', league: 'Liga Valdora', cup: 'Copa Valdora', continental: UCL, level: 1 },
      { team: 'Lumière FC', from: 2021, to: 2023, format: 'split', league: 'Ligue Lumière', cup: 'Coupe Lumière', continental: UCL, level: 0.85 },
      { team: 'Harbor City SC', from: 2023, to: 2027, format: 'calendar', league: 'Harbor League', cup: 'Harbor Cup', level: 0.95 },
    ],
  },
  {
    seed: 20, slug: 'rui-monteiro', name: 'Rui Monteiro', fullName: 'Rui Alexandre Monteiro',
    birthDate: '1992-02-05', nationality: 'PT', position: 'FW', foot: 'right',
    currentTeam: 'Al-Fajr Club', peakRate: 0.92, assistRatio: 0.3, intlFrom: 2011,
    stints: [
      { team: 'Sporting Calvera', from: 2009, to: 2010, format: 'split', league: 'Liga Calvera', cup: 'Taça Calvera', level: 0.8 },
      { team: 'Northbridge United', from: 2010, to: 2016, format: 'split', league: 'Northbridge Premier', cup: 'Northbridge Cup', continental: UCL, level: 1 },
      { team: 'Real Serrano', from: 2016, to: 2020, format: 'split', league: 'Liga Serrano', cup: 'Copa Serrano', continental: UCL, level: 1.05 },
      { team: 'AC Torrevento', from: 2020, to: 2022, format: 'split', league: 'Serie Torrevento', cup: 'Coppa Torrevento', continental: UCL, level: 0.95 },
      { team: 'Al-Fajr Club', from: 2022, to: 2027, format: 'split', league: 'Fajr Pro League', cup: 'Fajr Cup', level: 1.1 },
    ],
  },
  {
    seed: 30, slug: 'kai-lindqvist', name: 'Kai Lindqvist', fullName: 'Kai Erling Lindqvist',
    birthDate: '2000-07-21', nationality: 'NO', position: 'ST', foot: 'left',
    currentTeam: 'Northbridge United', peakRate: 1.0, assistRatio: 0.2, intlFrom: 2019,
    stints: [
      { team: 'Rosendal BK', from: 2017, to: 2019, format: 'calendar', league: 'Rosendal Liga', cup: 'Rosendal Cup', level: 0.9 },
      { team: 'FC Ostmark', from: 2019, to: 2022, format: 'split', league: 'Ostmark Liga', cup: 'Ostmark Pokal', continental: UCL, level: 1.05 },
      { team: 'Northbridge United', from: 2022, to: 2027, format: 'split', league: 'Northbridge Premier', cup: 'Northbridge Cup', continental: UCL, level: 1 },
    ],
  },
  {
    seed: 40, slug: 'tomas-arriaga', name: 'Tomás Arriaga', fullName: 'Tomás Arriaga Ruiz',
    birthDate: '2007-07-13', nationality: 'ES', position: 'W', foot: 'left',
    currentTeam: 'Valdora CF', peakRate: 0.85, assistRatio: 0.8, intlFrom: 2024,
    stints: [
      { team: 'Valdora CF', from: 2023, to: 2027, format: 'split', league: 'Liga Valdora', cup: 'Copa Valdora', continental: UCL, level: 1.1 },
    ],
  },
  {
    seed: 50, slug: 'mateo-sandoval', name: 'Mateo Sandoval', fullName: 'Mateo Andrés Sandoval',
    birthDate: '1997-03-28', nationality: 'CO', position: 'AM', foot: 'right',
    currentTeam: 'Real Serrano', peakRate: 0.5, assistRatio: 1.1, intlFrom: 2017,
    stints: [
      { team: 'Atlético Cordillera', from: 2015, to: 2018, format: 'calendar', league: 'Liga Cordillera', cup: 'Copa Cordillera', level: 0.85 },
      { team: 'AC Torrevento', from: 2018, to: 2022, format: 'split', league: 'Serie Torrevento', cup: 'Coppa Torrevento', continental: UCL, level: 1 },
      { team: 'Real Serrano', from: 2022, to: 2027, format: 'split', league: 'Liga Serrano', cup: 'Copa Serrano', continental: UCL, level: 1.05 },
    ],
  },
  {
    seed: 60, slug: 'jonas-becker', name: 'Jonas Becker', fullName: 'Jonas Matthias Becker',
    birthDate: '1995-11-02', nationality: 'DE', position: 'CM', foot: 'right',
    currentTeam: 'FC Ostmark', peakRate: 0.3, assistRatio: 1.4, intlFrom: 2016,
    stints: [
      { team: 'FC Ostmark', from: 2013, to: 2019, format: 'split', league: 'Ostmark Liga', cup: 'Ostmark Pokal', continental: UCL, level: 1 },
      { team: 'Northbridge United', from: 2019, to: 2024, format: 'split', league: 'Northbridge Premier', cup: 'Northbridge Cup', continental: UCL, level: 1 },
      { team: 'FC Ostmark', from: 2024, to: 2027, format: 'split', league: 'Ostmark Liga', cup: 'Ostmark Pokal', continental: UCL, level: 1 },
    ],
  },
];

// ONLY=slug1,slug2 → chỉ sinh các cầu thủ này (không ghi đè cầu thủ đã được pipeline cập nhật)
const only = process.env.ONLY?.split(',').filter(Boolean);
mkdirSync(OUT, { recursive: true });
for (const p of players.filter((x) => !only || only.includes(x.slug))) {
  const data = buildPlayer(p);
  writeFileSync(join(OUT, `${p.slug}.json`), JSON.stringify(data, null, 2) + '\n');
  const g = data.seasons.reduce((s, x) => s + x.goals, 0);
  console.log(`${p.slug}: ${data.seasons.length} dòng, ${g} bàn`);
}
