/**
 * Nguồn GIẢ LẬP: sinh trận hư cấu, có tính tất định (cùng ngày + cùng cầu thủ → cùng kết quả),
 * để chạy thử toàn bộ luồng cập nhật mà chưa cần API thật. Chỉ dùng cho cầu thủ có externalIds.demo.
 */
import type { Player, SeasonRow } from '../../src/lib/schema';
import { eachDay, seasonFor, seasonFormat } from '../dates';
import type { DataProvider, FetchRequest } from './types';

function rng(seedText: string) {
  let seed = 0;
  for (const ch of seedText) seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) | 0;
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Số ngẫu nhiên theo phân phối Poisson (đủ cho bàn thắng/kiến tạo). */
function poisson(r: () => number, lambda: number) {
  const l = Math.exp(-lambda);
  let k = 0, p = 1;
  do { k++; p *= r(); } while (p > l);
  return k - 1;
}

const CLUBS = ['Atlético Bravo', 'Ostmark 1904', 'Porto Seren', 'Union Kestrel', 'Real Marisma', 'SC Halden', 'Lisbeth City', 'Olympique Cardon', 'Dynamo Vetra', 'Rovers FC'];
const NATIONS = ['BR', 'FR', 'DE', 'IT', 'NL', 'BE', 'UY', 'CO', 'MX', 'JP', 'MA', 'HR'];

/** Thời gian nghỉ giữa mùa: mùa kiểu châu Âu nghỉ tháng 6–7, mùa theo năm nghỉ tháng 12–2. */
const offSeason = (iso: string, format: 'split' | 'calendar') => {
  const m = Number(iso.slice(5, 7));
  return format === 'split' ? m === 6 || m === 7 : m === 12 || m <= 2;
};

function latestClubRow(p: Player, type: SeasonRow['competitionType']): SeasonRow | undefined {
  return p.seasons.filter((r) => r.team === p.currentTeam && r.competitionType === type).at(-1);
}

export function generateDemoMatches(p: Player, since: string, until: string) {
  const league = latestClubRow(p, 'league');
  if (!league) return [];
  const continental = latestClubRow(p, 'continental');
  const format = seasonFormat(league.season);
  const rate = league.minutes ? (league.goals * 90) / league.minutes : 0.3;
  const assistRate = league.minutes && league.assists !== undefined ? (league.assists * 90) / league.minutes : 0.15;
  const matchDay = 6 - (p.slug.length % 2); // thứ Bảy hoặc Chủ nhật tùy cầu thủ
  const out: unknown[] = [];

  for (const date of eachDay(since, until)) {
    const dow = new Date(date + 'T00:00:00Z').getUTCDay();
    const week = Math.floor(Date.parse(date) / (7 * 864e5));
    const day = Number(date.slice(8, 10));
    const month = Number(date.slice(5, 7));
    let fixture: { teamType: 'club' | 'national'; team: string; competitionType: SeasonRow['competitionType']; competition: string; season: string } | null = null;

    const intlWindow = (month === 3 || month === 10 || month === 11) && day >= 12 && day <= 19;
    if (intlWindow && (dow === 4 || dow === 0)) {
      fixture = { teamType: 'national', team: p.nationality, competitionType: 'intl_qualifier', competition: 'Nations Cup Qualifiers', season: date.slice(0, 4) };
    } else if (!intlWindow && !offSeason(date, format)) {
      if (dow === matchDay % 7) {
        fixture = { teamType: 'club', team: league.team, competitionType: 'league', competition: league.competition, season: seasonFor(date, format) };
      } else if (dow === 3 && continental && week % 2 === 0 && seasonFormat(continental.season) === format) {
        fixture = { teamType: 'club', team: continental.team, competitionType: 'continental', competition: continental.competition, season: seasonFor(date, format) };
      }
    }
    if (!fixture) continue;

    const r = rng(`${p.slug}|${date}`);
    if (r() < 0.08) continue; // thỉnh thoảng không ra sân (chấn thương, xoay tua)
    const started = r() < 0.82;
    const minutes = started ? Math.round(70 + r() * 20) : Math.round(8 + r() * 25);
    const goals = poisson(r, (rate * minutes) / 90);
    const assists = poisson(r, (assistRate * minutes) / 90);
    const penaltyGoals = goals > 0 && r() < 0.15 ? 1 : 0;
    const freeKickGoals = goals - penaltyGoals > 0 && r() < 0.04 ? 1 : 0;
    const pool = fixture.teamType === 'national' ? NATIONS.filter((n) => n !== p.nationality) : CLUBS;
    out.push({
      id: `demo:${p.slug}:${date}`,
      date,
      ...fixture,
      opponent: pool[Math.floor(r() * pool.length)],
      home: r() < 0.5,
      started,
      minutes,
      goals,
      assists,
      penaltyGoals,
      freeKickGoals,
      xg: Math.round((goals * 0.8 + r() * 0.6) * 10) / 10,
      xa: Math.round((assists * 0.7 + r() * 0.3) * 10) / 10,
    });
  }
  return out;
}

export const demoProvider: DataProvider = {
  name: 'demo',
  async fetchMatches({ players, since, until }: FetchRequest) {
    return new Map(players.filter((p) => p.externalIds.demo).map((p) => [p.slug, generateDemoMatches(p, since, until)]));
  },
};
