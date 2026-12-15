/**
 * Bộ tính toán thống kê — thuần TypeScript, không phụ thuộc framework.
 * Chạy được cả lúc build (sinh HTML tĩnh cho SEO) lẫn trên trình duyệt (bộ lọc tương tác).
 */
import type { CompetitionType, Player, SeasonRow } from './schema';

// ---------- Thời gian & tuổi ----------

const YEAR_MS = 365.2425 * 24 * 3600 * 1000;

/** Ngày bắt đầu mùa: "2019-2020" → 01/08/2019, "2019" → 01/01/2019. */
export function seasonStart(season: string): Date {
  const [y, y2] = season.split('-').map(Number);
  return y2 ? new Date(Date.UTC(y, 7, 1)) : new Date(Date.UTC(y, 0, 1));
}

/** Ngày kết thúc mùa: "2019-2020" → 30/06/2020, "2019" → 31/12/2019. */
export function seasonEnd(season: string): Date {
  const [y, y2] = season.split('-').map(Number);
  return y2 ? new Date(Date.UTC(y2, 5, 30)) : new Date(Date.UTC(y, 11, 31));
}

export function ageAt(birthDate: string, date: Date): number {
  return (date.getTime() - new Date(birthDate + 'T00:00:00Z').getTime()) / YEAR_MS;
}

/** Tuổi tròn hiện tại — với người đã mất là tuổi lúc mất. */
export function currentAge(p: Pick<Player, 'birthDate' | 'deathDate'>, now: Date = new Date()): number {
  return Math.floor(ageAt(p.birthDate, p.deathDate ? new Date(p.deathDate + 'T00:00:00Z') : now));
}

/** "1927–2006 †" cho người đã mất (hiển thị thay cho tuổi); null nếu còn sống. */
export function lifeSpan(p: Pick<Player, 'birthDate' | 'deathDate'>): string | null {
  // Nối không ngắt dòng (U+2060 quanh gạch nối, khoảng trắng cứng trước †)
  return p.deathDate ? `${p.birthDate.slice(0, 4)}\u2060–\u2060${p.deathDate.slice(0, 4)}\u00a0†` : null;
}

// ---------- Bộ lọc ----------

export type Scope = 'all' | 'club' | 'national';
export type CompetitionPreset = 'all' | 'league' | 'continental' | 'cups' | 'intl_tournament';

export interface StatsFilter {
  scope: Scope;
  competition: CompetitionPreset;
  /**
   * Tính giao hữu ĐỘI TUYỂN. Giao hữu CLB luôn bị loại (không phải trận chính thức).
   * Mặc định true — cách đếm phổ biến (FIFA, Wikipedia, messivsronaldo.app đều tính giao hữu ĐTQG).
   */
  includeFriendlies: boolean;
  /** Tính đội trẻ / đội B. Mặc định false — các trang thống kê lớn không cộng phần này. */
  includeReserves: boolean;
  /** Chỉ tính các mùa bắt đầu khi cầu thủ chưa quá tuổi này (so sánh "cùng độ tuổi"). */
  maxAge: number | null;
}

export const DEFAULT_FILTER: StatsFilter = {
  scope: 'all',
  competition: 'all',
  includeFriendlies: true,
  includeReserves: false,
  maxAge: null,
};

const PRESET_TYPES: Record<Exclude<CompetitionPreset, 'all'>, CompetitionType[]> = {
  league: ['league'],
  continental: ['continental'],
  cups: ['domestic_cup', 'league_cup', 'super_cup', 'club_world'],
  intl_tournament: ['intl_tournament'],
};



export function filterRows(p: Player, f: StatsFilter): SeasonRow[] {
  return p.seasons.filter((r) => {
    if (f.scope !== 'all' && r.teamType !== f.scope) return false;
    if (r.competitionType === 'club_friendly') return false;
    // intl_mixed có lẫn giao hữu, không tách được → cũng loại khi chỉ tính trận chính thức
    if (!f.includeFriendlies && (r.competitionType === 'intl_friendly' || r.competitionType === 'intl_mixed')) return false;
    if (!f.includeReserves && r.reserve) return false;
    if (f.competition !== 'all' && !PRESET_TYPES[f.competition].includes(r.competitionType)) return false;
    if (f.maxAge !== null && ageAt(p.birthDate, seasonStart(r.season)) >= f.maxAge + 1) return false;
    return true;
  });
}

/**
 * Bộ lọc này có bỏ mất các trận ĐTQG "không tách giao hữu" (intl_mixed) của cầu thủ không?
 * Dùng để hiện ghi chú thay vì để người xem tưởng cầu thủ không có trận/bàn nào.
 */
export function dropsMixedIntl(p: Player, f: StatsFilter): boolean {
  if (f.scope === 'club') return false;
  if (!p.seasons.some((r) => r.competitionType === 'intl_mixed')) return false;
  return !f.includeFriendlies || f.competition === 'intl_tournament';
}

/**
 * Giới hạn tuổi để so sánh công bằng: tuổi hiện tại của cầu thủ trẻ hơn.
 * Ví dụ cầu thủ 19 tuổi vs 32 tuổi → chỉ so các mùa khi cả hai ≤ 19 tuổi.
 */
export function sameAgeLimit(a: Player, b: Player, now: Date = new Date()): number {
  return Math.min(currentAge(a, now), currentAge(b, now));
}

// ---------- Tổng hợp ----------

/** Trường có thể thiếu ở dữ liệu nguồn: tổng = null nếu có dòng nào thiếu. */
export const OPTIONAL_COUNTS = ['starts', 'minutes', 'assists', 'penaltyGoals', 'freeKickGoals', 'hatTricks'] as const;
type OptionalCount = (typeof OPTIONAL_COUNTS)[number];

export interface Totals {
  apps: number;
  goals: number;
  starts: number | null;
  minutes: number | null;
  assists: number | null;
  penaltyGoals: number | null;
  freeKickGoals: number | null;
  hatTricks: number | null;
  /** null nếu có dòng thiếu xG — tránh so sánh số liệu không đầy đủ. */
  xg: number | null;
  xa: number | null;
  seasons: number;
}

/**
 * Số mùa thi đấu: đếm mùa CLB; năm đội tuyển ("2006") trùng với mùa CLB ("2005-2006") nên
 * không cộng thêm. Chỉ khi không có dòng CLB nào (lọc riêng đội tuyển) mới đếm theo năm.
 */
function countSeasons(rows: SeasonRow[]): number {
  const club = rows.filter((r) => r.teamType === 'club');
  return new Set((club.length ? club : rows).map((r) => r.season)).size;
}

export function aggregate(rows: SeasonRow[]): Totals {
  const t: Totals = {
    apps: 0, goals: 0, starts: 0, minutes: 0, assists: 0,
    penaltyGoals: 0, freeKickGoals: 0, hatTricks: 0,
    xg: 0, xa: 0, seasons: countSeasons(rows),
  };
  for (const r of rows) {
    t.apps += r.apps;
    t.goals += r.goals;
    for (const k of OPTIONAL_COUNTS) {
      const v = r[k as OptionalCount];
      t[k] = t[k] === null || v === undefined ? null : t[k]! + v;
    }
    t.xg = t.xg === null || r.xg === undefined ? null : t.xg + r.xg;
    t.xa = t.xa === null || r.xa === undefined ? null : t.xa + r.xa;
  }
  if (rows.length === 0) t.xg = t.xa = null;
  return t;
}

/** Cộng có xét thiếu: null nếu một vế null. */
export const add = (x: number | null, y: number | null) => (x === null || y === null ? null : x + y);
export const sub = (x: number | null, y: number | null) => (x === null || y === null ? null : x - y);

// ---------- Chỉ số so sánh ----------

export type MetricFormat = 'int' | 'dec2' | 'dec1' | 'signed1';

export interface Metric {
  key: string;
  /** Khóa i18n */
  label: string;
  group: 'volume' | 'efficiency' | 'advanced';
  better: 'higher' | 'lower';
  format: MetricFormat;
  value: (t: Totals) => number | null;
  /**
   * false = chỉ số bối cảnh, không tính vào "dẫn x/y chỉ số" (đá nhiều trận hơn không phải là "hơn").
   * Mặc định: có tính.
   */
  counted?: boolean;
}

const per = (num: number | null, den: number | null) => (num !== null && den !== null && den > 0 ? num / den : null);
const per90 = (num: number | null, minutes: number | null) => (num !== null && minutes !== null && minutes > 0 ? (num * 90) / minutes : null);

export const METRICS: Metric[] = [
  { key: 'goals', label: 'metric.goals', group: 'volume', better: 'higher', format: 'int', value: (t) => t.goals },
  { key: 'assists', label: 'metric.assists', group: 'volume', better: 'higher', format: 'int', value: (t) => t.assists },
  { key: 'ga', label: 'metric.ga', group: 'volume', better: 'higher', format: 'int', value: (t) => add(t.goals, t.assists) },
  { key: 'apps', label: 'metric.apps', group: 'volume', better: 'higher', format: 'int', value: (t) => t.apps, counted: false },
  { key: 'hatTricks', label: 'metric.hatTricks', group: 'volume', better: 'higher', format: 'int', value: (t) => t.hatTricks },
  { key: 'freeKickGoals', label: 'metric.freeKickGoals', group: 'volume', better: 'higher', format: 'int', value: (t) => t.freeKickGoals },
  { key: 'penaltyGoals', label: 'metric.penaltyGoals', group: 'volume', better: 'higher', format: 'int', value: (t) => t.penaltyGoals },
  { key: 'goalsPerGame', label: 'metric.goalsPerGame', group: 'efficiency', better: 'higher', format: 'dec2', value: (t) => per(t.goals, t.apps) },
  { key: 'minutesPerGoal', label: 'metric.minutesPerGoal', group: 'efficiency', better: 'lower', format: 'int', value: (t) => per(t.minutes, t.goals) },
  { key: 'gaPer90', label: 'metric.gaPer90', group: 'efficiency', better: 'higher', format: 'dec2', value: (t) => per90(add(t.goals, t.assists), t.minutes) },
  { key: 'npgPer90', label: 'metric.npgPer90', group: 'efficiency', better: 'higher', format: 'dec2', value: (t) => per90(sub(t.goals, t.penaltyGoals), t.minutes) },
  { key: 'xg', label: 'metric.xg', group: 'advanced', better: 'higher', format: 'dec1', value: (t) => t.xg },
  { key: 'goalsMinusXg', label: 'metric.goalsMinusXg', group: 'advanced', better: 'higher', format: 'signed1', value: (t) => (t.xg === null ? null : t.goals - t.xg) },
  { key: 'xa', label: 'metric.xa', group: 'advanced', better: 'higher', format: 'dec1', value: (t) => t.xa },
];

export type Winner = 'a' | 'b' | 'tie' | null;

export interface MetricComparison {
  metric: Metric;
  a: number | null;
  b: number | null;
  winner: Winner;
}

/** So sánh hai giá trị đã tính sẵn theo quy tắc của một chỉ số (dùng cho cả chỉ số dẫn xuất). */
export function compareValues(metric: Metric, va: number | null, vb: number | null): MetricComparison {
  let winner: Winner = null;
  if (va !== null && vb !== null) {
    // làm tròn theo định dạng hiển thị để "hòa" khớp với những gì người dùng thấy
    const ra = roundForFormat(va, metric.format);
    const rb = roundForFormat(vb, metric.format);
    winner = ra === rb ? 'tie' : (ra > rb) === (metric.better === 'higher') ? 'a' : 'b';
  }
  return { metric, a: va, b: vb, winner };
}

export function compareTotals(a: Totals, b: Totals): MetricComparison[] {
  return METRICS.map((metric) => compareValues(metric, metric.value(a), metric.value(b)));
}

/** Cả hai bên đều có số liệu (nguồn không thiếu trường này). */
export const comparable = (c: MetricComparison) => c.a !== null && c.b !== null;

/** Các chỉ số có người thắng rõ ràng và được tính vào tỷ số "dẫn x/y". */
export const decidedMetrics = (cs: MetricComparison[]) =>
  cs.filter((c) => c.metric.counted !== false && (c.winner === 'a' || c.winner === 'b'));

const DECIMALS: Record<MetricFormat, number> = { int: 0, dec2: 2, dec1: 1, signed1: 1 };

export function roundForFormat(v: number, format: MetricFormat): number {
  const f = 10 ** DECIMALS[format];
  return Math.round(v * f) / f;
}

/** Định dạng theo ngôn ngữ: "1.234" / "0,61" (vi), "1,234" / "0.61" (en). */
export function formatValue(v: number | null, format: MetricFormat, locale = 'en-GB'): string {
  if (v === null || !Number.isFinite(v)) return '—';
  const d = DECIMALS[format];
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
    signDisplay: format === 'signed1' ? 'exceptZero' : 'auto',
  }).format(roundForFormat(v, format));
}

// ---------- Theo mùa & theo tuổi ----------

export interface SeasonSummary extends Totals {
  season: string;
  teams: string[];
  ageAtStart: number;
}

/** Gộp các dòng theo mùa, sắp xếp theo thời gian. */
export function bySeason(p: Player, rows: SeasonRow[]): SeasonSummary[] {
  const groups = new Map<string, SeasonRow[]>();
  for (const r of rows) groups.set(r.season, [...(groups.get(r.season) ?? []), r]);
  return [...groups.entries()]
    .map(([season, rs]) => ({
      ...aggregate(rs),
      season,
      teams: [...new Set(rs.map((r) => r.team))],
      ageAtStart: ageAt(p.birthDate, seasonStart(season)),
    }))
    .sort((x, y) => seasonStart(x.season).getTime() - seasonStart(y.season).getTime() || x.season.localeCompare(y.season));
}

export interface CumulativePoint {
  /** Tuổi (số thực) tại thời điểm kết thúc giai đoạn */
  age: number;
  goals: number;
  /** Nhãn mùa đóng góp vào điểm này (để hiện tooltip) */
  season: string;
}

/**
 * Số bàn thắng cộng dồn theo tuổi. Mỗi dòng được tính vào thời điểm kết thúc mùa của nó.
 * Mùa CLB (2019-2020) và năm đội tuyển (2019) đan xen nên sắp theo ngày kết thúc.
 */
export function cumulativeGoalsByAge(p: Player, rows: SeasonRow[], now: Date = new Date()): CumulativePoint[] {
  const events = rows
    .map((r) => {
      const end = seasonEnd(r.season);
      return { date: end > now ? now : end, goals: r.goals, season: r.season };
    })
    .sort((x, y) => x.date.getTime() - y.date.getTime());
  const points: CumulativePoint[] = [];
  let total = 0;
  for (const e of events) {
    total += e.goals;
    const age = ageAt(p.birthDate, e.date);
    const last = points[points.length - 1];
    if (last && Math.abs(last.age - age) < 1e-6) {
      last.goals = total;
      if (!last.season.split(' · ').includes(e.season)) last.season += ' · ' + e.season;
    } else {
      points.push({ age, goals: total, season: e.season });
    }
  }
  if (points.length) {
    const firstStart = Math.min(...rows.map((r) => ageAt(p.birthDate, seasonStart(r.season))));
    points.unshift({ age: firstStart, goals: 0, season: '' });
  }
  return points;
}
