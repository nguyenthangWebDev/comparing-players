/**
 * Lịch thi đấu sắp tới (src/data/fixtures.json, do scripts/api-football-fixtures.ts ghi từ API-Football).
 * Ghép cầu thủ ↔ trận bằng tên CLB hiện tại (chuẩn hóa), nên chỉ áp dụng cho cầu thủ còn thi đấu cho CLB.
 */
export interface FixtureTeam { name: string; logo?: string }
export interface Fixture {
  id: number;
  /** ISO UTC */
  date: string;
  league: string;
  /** Nhãn gốc của API, vd. "Regular Season - 17" */
  round?: string;
  /** Mã trạng thái API-Football: NS, 1H, HT, 2H, FT, PST, CANC… */
  status: string;
  venue?: string;
  home: FixtureTeam;
  away: FixtureTeam;
  goals?: { home: number | null; away: number | null };
}
export interface FixtureFile {
  updatedAt: string;
  /** 'demo' = dữ liệu minh họa (chưa có khóa API hoặc gói không cho xem mùa hiện tại) */
  source: 'demo' | 'api-football' | 'football-data' | 'manual';
  fixtures: Fixture[];
  /** Tuỳ chọn: biểu tượng giải theo tên giải (football-data.org cung cấp `emblem`). */
  competitions?: Record<string, { emblem?: string }>;
}

const NOISE = new Set(['fc', 'cf', 'sc', 'ac', 'afc', 'club', 'cd']);
/** "Al-Nassr" = "Al Nassr"; "Paris Saint-Germain FC" = "Paris Saint Germain". */
export function teamKey(name: string): string {
  return name.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter((w) => !NOISE.has(w)).join('');
}

export type Phase = 'upcoming' | 'live' | 'finished' | 'postponed' | 'cancelled';
const LIVE = new Set(['1H', 'HT', '2H', 'ET', 'BT', 'P', 'LIVE', 'INT']);
const DONE = new Set(['FT', 'AET', 'PEN', 'AWD', 'WO']);
export function phaseOf(status: string): Phase {
  if (LIVE.has(status)) return 'live';
  if (DONE.has(status)) return 'finished';
  if (status === 'PST' || status === 'SUSP') return 'postponed';
  if (status === 'CANC' || status === 'ABD') return 'cancelled';
  return 'upcoming';
}

/** Số vòng từ nhãn "Regular Season - 17"; null nếu không có số (vd. "Quarter-finals"). */
export const roundNumber = (round?: string): number | null => {
  const m = round && /-\s*(\d+)\s*$/.exec(round);
  return m ? Number(m[1]) : null;
};

/**
 * Trận kế tiếp của một CLB: trận đang đá hoặc chưa đá gần nhất (không tính trận đã xong/hủy).
 * Trận hoãn vẫn được giữ nếu còn trong tương lai để người xem biết.
 */
export function nextFixture(team: string, fixtures: Fixture[], now: Date): { fixture: Fixture; home: boolean } | null {
  const key = teamKey(team);
  if (!key) return null;
  let best: { fixture: Fixture; home: boolean } | null = null;
  for (const f of fixtures) {
    const home = teamKey(f.home.name) === key;
    if (!home && teamKey(f.away.name) !== key) continue;
    const ph = phaseOf(f.status);
    if (ph === 'finished' || ph === 'cancelled') continue;
    if (ph !== 'live' && new Date(f.date).getTime() < now.getTime() - 3 * 3600_000) continue;
    if (!best || new Date(f.date) < new Date(best.fixture.date)) best = { fixture: f, home };
  }
  return best;
}

/** Màu ổn định cho huy hiệu giả (khi chưa có logo thật): cùng tên → cùng màu. */
export function crestHue(name: string): number {
  return [...teamKey(name) || name].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 360;
}

const localDay = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
/**
 * Dữ liệu minh họa luôn được dời về quanh "hôm nay" (giữ nguyên khoảng cách giữa các trận),
 * để trang không bị trống khi file minh họa đã cũ. Dữ liệu thật thì giữ nguyên.
 */
export function rebaseDemo(file: FixtureFile, now: Date): FixtureFile {
  if (file.source !== 'demo') return file;
  const days = Math.round((localDay(now) - localDay(new Date(file.updatedAt))) / 86400000);
  if (!days) return file;
  return {
    ...file,
    fixtures: file.fixtures.map((f) => {
      const d = new Date(f.date);
      d.setDate(d.getDate() + days);
      return { ...f, date: d.toISOString() };
    }),
  };
}

/** Nhãn + liên kết nguồn để ghi ở chân trang lịch. */
export function sourceInfo(source: FixtureFile['source']): { name: string; url: string } {
  if (source === 'football-data') return { name: 'football-data.org', url: 'https://www.football-data.org/' };
  if (source === 'manual') return { name: '', url: '' };
  return { name: 'API-Football', url: 'https://www.api-football.com/' };
}
