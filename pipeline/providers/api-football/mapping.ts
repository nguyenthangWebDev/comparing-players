/**
 * Ánh xạ dữ liệu API-Football → schema của site. Các hàm ở đây thuần (không gọi mạng) để test được.
 */
import type { CompetitionType, Match, SeasonRow } from '../../../src/lib/schema';
import { seasonFor } from '../../dates';

export interface ApiLeague { id: number; name: string; type?: string | null; country?: string | null; season?: number | null }

/**
 * Các giải hay gặp, theo mã giải của API-Football. Mã giải KHÔNG đổi giữa các mùa.
 * Chưa chắc một mã? Kiểm tra bằng `npm run api-football -- leagues <tên>`.
 * Giải không có trong bảng → đoán theo tên/loại (classifyLeague); giải mới với cầu thủ sẽ
 * bị giữ lại chờ duyệt (xem anomalies.ts), nên đoán sai sẽ được người kiểm tra trước khi đăng.
 */
export const KNOWN_LEAGUES: Record<number, CompetitionType> = {
  1: 'intl_tournament', // World Cup
  4: 'intl_tournament', // Euro Championship
  5: 'intl_tournament', // UEFA Nations League
  6: 'intl_tournament', // Africa Cup of Nations
  7: 'intl_tournament', // Asian Cup
  9: 'intl_tournament', // Copa America
  10: 'intl_friendly', // Friendlies (đội tuyển)
  2: 'continental', // UEFA Champions League
  3: 'continental', // UEFA Europa League
  848: 'continental', // UEFA Europa Conference League
  13: 'continental', // CONMEBOL Libertadores
  11: 'continental', // CONMEBOL Sudamericana
  15: 'club_world', // FIFA Club World Cup
  531: 'super_cup', // UEFA Super Cup
  667: 'club_friendly', // Friendlies Clubs
  39: 'league', // Premier League
  140: 'league', // La Liga
  135: 'league', // Serie A
  78: 'league', // Bundesliga
  61: 'league', // Ligue 1
  94: 'league', // Primeira Liga
  88: 'league', // Eredivisie
  253: 'league', // Major League Soccer
  307: 'league', // Saudi Pro League
  45: 'domestic_cup', // FA Cup
  143: 'domestic_cup', // Copa del Rey
  137: 'domestic_cup', // Coppa Italia
  81: 'domestic_cup', // DFB Pokal
  66: 'domestic_cup', // Coupe de France
  48: 'league_cup', // League Cup (Anh)
  528: 'super_cup', // Community Shield
  556: 'super_cup', // Supercopa de España
  547: 'super_cup', // Supercoppa Italiana
  529: 'super_cup', // DFL Supercup
  526: 'super_cup', // Trophée des Champions
};

/** Giải theo năm dương lịch (mùa 2024 = cả năm 2024). Bổ sung khi cần. */
export const CALENDAR_LEAGUES = new Set<number>([
  253, // MLS
  71, // Brasileirão Série A
  128, // Liga Profesional Argentina
  98, // J1 League
  292, // K League 1
  169, // Chinese Super League
  113, // Allsvenskan
  103, // Eliteserien
]);

const has = (name: string, ...words: string[]) => words.some((w) => name.includes(w));

/** Đoán loại giải. Trả về `guessed: true` khi không có trong KNOWN_LEAGUES. */
export function classifyLeague(league: ApiLeague, teamType: 'club' | 'national'): { type: CompetitionType; guessed: boolean } {
  const known = KNOWN_LEAGUES[league.id];
  if (known && (teamType === 'national') === known.startsWith('intl_')) return { type: known, guessed: false };

  const n = league.name.toLowerCase();
  const isCup = (league.type ?? '').toLowerCase() === 'cup';
  let type: CompetitionType;
  if (teamType === 'national') {
    if (has(n, 'friendl')) type = 'intl_friendly';
    else if (has(n, 'qualif')) type = 'intl_qualifier';
    else type = 'intl_tournament';
  } else if (has(n, 'friendl')) type = 'club_friendly';
  else if (has(n, 'club world cup')) type = 'club_world';
  else if (has(n, 'super cup', 'supercup', 'supercopa', 'supercoppa', 'community shield', 'trophée des champions', 'shield')) type = 'super_cup';
  else if (has(n, 'champions league', 'europa', 'conference league', 'libertadores', 'sudamericana', 'champions cup', 'caf champions', 'afc champions', 'concacaf')) type = 'continental';
  else if (has(n, 'league cup', 'efl cup', 'carabao', 'coupe de la ligue', 'taça da liga')) type = 'league_cup';
  else type = isCup || has(n, 'cup', 'copa', 'coppa', 'coupe', 'pokal', 'taça', 'beker') ? 'domestic_cup' : 'league';
  return { type, guessed: true };
}

/**
 * Nhãn mùa theo quy ước của site.
 * - Đội tuyển: năm dương lịch của trận (vòng loại World Cup kéo dài nhiều năm, không dùng năm của API).
 * - CLB: API đánh số mùa theo năm bắt đầu (2024 = 2024-25). Theo năm dương lịch nếu đội đó trong dữ liệu
 *   vốn dùng kiểu năm, giải nằm trong CALENDAR_LEAGUES, hoặc trận ở nửa đầu chính năm bắt đầu mùa.
 */
export function seasonLabel(opts: {
  teamType: 'club' | 'national';
  date: string;
  apiSeason: number;
  leagueId: number;
  existingFormat?: 'split' | 'calendar';
}): string {
  const { teamType, date, apiSeason, leagueId, existingFormat } = opts;
  if (teamType === 'national') return seasonFor(date, 'calendar');
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const calendar = existingFormat
    ? existingFormat === 'calendar'
    : CALENDAR_LEAGUES.has(leagueId) || (year === apiSeason && month <= 6);
  return calendar ? String(apiSeason) : `${apiSeason}-${apiSeason + 1}`;
}

/** Trạng thái trận đã kết thúc (hết giờ, hiệp phụ, luân lưu). */
export const FINISHED = ['FT', 'AET', 'PEN'];

const n0 = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Một dòng thống kê cầu thủ trong /fixtures/players. Trả về null nếu không ra sân. */
export function matchFromFixture(opts: {
  fixture: any;
  stat: any;
  playerId: number;
  team: string;
  teamId: number;
  teamType: 'club' | 'national';
  existingFormat?: 'split' | 'calendar';
}): { match: Match; guessed: boolean } | null {
  const { fixture: f, stat, playerId, team, teamId, teamType, existingFormat } = opts;
  const minutes = n0(stat?.games?.minutes);
  if (!stat || minutes <= 0) return null;
  const date = String(f.fixture.date).slice(0, 10);
  const home = f.teams.home.id === teamId;
  const { type, guessed } = classifyLeague(f.league, teamType);
  return {
    guessed,
    match: {
      id: `apifootball:${f.fixture.id}:${playerId}`,
      date,
      season: seasonLabel({ teamType, date, apiSeason: Number(f.league.season), leagueId: f.league.id, existingFormat }),
      team,
      teamType,
      competitionType: type,
      competition: f.league.name,
      opponent: home ? f.teams.away.name : f.teams.home.name,
      home,
      started: stat.games?.substitute === false,
      minutes: Math.min(minutes, 130),
      goals: n0(stat.goals?.total),
      assists: n0(stat.goals?.assists),
      penaltyGoals: n0(stat.penalty?.scored),
      // API không tách bàn đá phạt trực tiếp — sửa tay qua src/data/overrides.json nếu cần.
      freeKickGoals: 0,
    },
  };
}

/**
 * Một phần tử `statistics[]` của /players?id=&season= → một dòng mùa.
 * Hat-trick và bàn đá phạt không có trong thống kê mùa → để 0 (ghi chú trong dataSource).
 */
export function seasonRowFromStats(
  s: any,
  opts: {
    nationality: string;
    nationalTeamId?: number;
    existingFormat?: 'split' | 'calendar';
    /**
     * Đội tuyển: "mùa" của API là chu kỳ giải (vòng loại World Cup 2026 ở châu Âu mang nhãn 2024 nhưng
     * đá năm 2025), còn site đếm theo năm dương lịch. Hàm này trả năm thật của (giải, mùa API) dựa trên
     * lịch thi đấu, hoặc null nếu các trận trải qua nhiều năm (không tách được số tổng) → bỏ dòng.
     */
    nationalYear?: (leagueId: number, apiSeason: number) => number | null;
  },
): SeasonRow | null {
  const apps = n0(s.games?.appearences ?? s.games?.appearances);
  if (apps <= 0) return null;
  const national = opts.nationalTeamId ? s.team?.id === opts.nationalTeamId : !!KNOWN_LEAGUES[s.league?.id]?.startsWith('intl_');
  const teamType: 'club' | 'national' = national ? 'national' : 'club';
  const apiSeason = Number(s.league.season);
  const { type } = classifyLeague(s.league, teamType);
  let nationalYear = apiSeason;
  if (teamType === 'national') {
    if (!opts.nationalYear) throw new Error('Thiếu lịch thi đấu đội tuyển để biết năm thật của các trận');
    const y = opts.nationalYear(Number(s.league.id), apiSeason);
    if (y === null) return null;
    nationalYear = y;
  }
  const goals = n0(s.goals?.total);
  const pens = Math.min(n0(s.penalty?.scored), goals);
  return {
    season: teamType === 'national'
      ? String(nationalYear)
      : seasonLabel({ teamType, date: `${apiSeason}-09-01`, apiSeason, leagueId: s.league.id, existingFormat: opts.existingFormat }),
    team: teamType === 'national' ? opts.nationality : s.team.name,
    teamType,
    competitionType: type,
    competition: s.league.name,
    apps,
    starts: Math.min(n0(s.games?.lineups), apps),
    minutes: n0(s.games?.minutes),
    goals,
    assists: n0(s.goals?.assists),
    penaltyGoals: pens,
    // API không có bàn đá phạt và hat-trick theo mùa → để trống (giao diện hiện "—"), KHÔNG ghi 0
  };
}

const SPECIAL_COUNTRIES: Record<string, string> = {
  england: 'GB-ENG', scotland: 'GB-SCT', wales: 'GB-WLS', 'northern ireland': 'GB-NIR',
  usa: 'US', 'korea republic': 'KR', 'south korea': 'KR', 'korea dpr': 'KP', 'congo dr': 'CD', 'dr congo': 'CD',
  "côte d'ivoire": 'CI', 'ivory coast': 'CI', 'czech republic': 'CZ', turkey: 'TR', 'türkiye': 'TR',
  'republic of ireland': 'IE', ireland: 'IE', 'cape verde islands': 'CV', 'cape verde': 'CV',
  'bosnia': 'BA', 'bosnia and herzegovina': 'BA', 'north macedonia': 'MK', 'fyr macedonia': 'MK',
  russia: 'RU', 'china pr': 'CN', iran: 'IR', 'chinese taipei': 'TW', kosovo: 'XK',
};

let countryIndex: Map<string, string> | null = null;
/** Tên quốc gia tiếng Anh của API → mã ISO (hoặc GB-ENG...). null nếu không nhận ra. */
export function countryCode(name: string | null | undefined): string | null {
  if (!name) return null;
  const key = name.trim().toLowerCase();
  if (SPECIAL_COUNTRIES[key]) return SPECIAL_COUNTRIES[key];
  if (!countryIndex) {
    countryIndex = new Map();
    const dn = new Intl.DisplayNames(['en'], { type: 'region' });
    for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
      const code = String.fromCharCode(a, b);
      const label = dn.of(code);
      if (label && label !== code) countryIndex.set(label.toLowerCase(), code);
    }
  }
  return countryIndex.get(key) ?? null;
}
