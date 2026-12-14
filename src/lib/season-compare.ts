/**
 * Đối chiếu hai cầu thủ theo từng mốc (mùa hoặc tuổi) cho mục "Theo mùa" của trang so sánh.
 * Thuần dữ liệu, không phụ thuộc giao diện. Quy ước: thiếu ≠ 0 — một bên không có mốc thì
 * bên đó là null và mốc không được tính vào thắng/hòa/thua.
 */
import type { Player, SeasonRow } from './schema';
import { bySeason } from './stats';
import { seasonBreakdown, type BreakdownKey, type BreakdownScope, type Cell } from './season-breakdown';

export type Mode = 'season' | 'age';
export type Metric = 'goals' | 'ratio';
export type SortMode = 'newest' | 'oldest' | 'diff' | 'aHigh' | 'bHigh';
export type Side = 'a' | 'b';

export interface Side1 { goals: number; apps: number; by: Partial<Record<BreakdownKey, Cell>>; teams: string[] }
export interface Milestone {
  /** Khóa mốc: "2019-2020" hoặc "28" */
  key: string;
  /** Thứ tự thời gian (mùa: năm bắt đầu, tuổi: chính tuổi) để xác định "mới hơn" */
  order: number;
  a: Side1 | null;
  b: Side1 | null;
  va: number | null;
  vb: number | null;
  /** Chỉ có khi cả hai có giá trị so sánh được; làm tròn 2 số lẻ như hiển thị */
  lead: Side | null;
  diff: number | null;
  comparable: boolean;
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const value = (s: Side1 | null, metric: Metric): number | null =>
  !s ? null : metric === 'goals' ? s.goals : s.apps > 0 ? r2(s.goals / s.apps) : null;

/** Gom số liệu của một cầu thủ theo mốc. */
function collect(p: Player, rows: SeasonRow[], scope: BreakdownScope, mode: Mode): Map<string, { order: number; s: Side1 }> {
  const scoped = rows.filter((r) => r.teamType === scope);
  const bd = seasonBreakdown(p, scoped, scope);
  const out = new Map<string, { order: number; s: Side1 }>();
  for (const season of bd.seasons) {
    const age = Math.floor(season.ageAtStart);
    const key = mode === 'age' ? String(age) : season.season;
    const order = mode === 'age' ? age : Number.parseInt(season.season, 10) || 0;
    const cur = out.get(key) ?? { order, s: { goals: 0, apps: 0, by: {}, teams: [] } };
    cur.s.goals += season.goals;
    cur.s.apps += season.apps;
    for (const t of season.teams) if (!cur.s.teams.includes(t)) cur.s.teams.push(t);
    for (const [k, c] of Object.entries(season.by) as [BreakdownKey, Cell][]) {
      const x = (cur.s.by[k] ??= { apps: 0, goals: 0 });
      x.apps += c.apps;
      x.goals += c.goals;
    }
    out.set(key, cur);
  }
  return out;
}

export function milestones(
  pa: Player, rowsA: SeasonRow[], pb: Player, rowsB: SeasonRow[], scope: BreakdownScope, mode: Mode, metric: Metric,
): Milestone[] {
  const ma = collect(pa, rowsA, scope, mode);
  const mb = collect(pb, rowsB, scope, mode);
  const keys = new Set([...ma.keys(), ...mb.keys()]);
  const out: Milestone[] = [];
  for (const key of keys) {
    const x = ma.get(key), y = mb.get(key);
    const a = x?.s ?? null, b = y?.s ?? null;
    const va = value(a, metric), vb = value(b, metric);
    const comparable = va !== null && vb !== null;
    out.push({
      key, order: (x ?? y)!.order, a, b, va, vb, comparable,
      lead: comparable && va !== vb ? (va > vb ? 'a' : 'b') : null,
      diff: comparable ? r2(Math.abs(va - vb)) : null,
    });
  }
  return out;
}

export function sortMilestones(list: Milestone[], sort: SortMode): Milestone[] {
  const byNew = (x: Milestone, y: Milestone) => y.order - x.order || y.key.localeCompare(x.key);
  const cmp: Record<SortMode, (x: Milestone, y: Milestone) => number> = {
    newest: byNew,
    oldest: (x, y) => -byNew(x, y),
    // Mốc không so sánh được xuống cuối; đồng mức thì mốc mới hơn lên trước
    diff: (x, y) => (y.diff ?? -1) - (x.diff ?? -1) || byNew(x, y),
    aHigh: (x, y) => (y.va ?? -1) - (x.va ?? -1) || byNew(x, y),
    bHigh: (x, y) => (y.vb ?? -1) - (x.vb ?? -1) || byNew(x, y),
  };
  return [...list].sort(cmp[sort]);
}

/** Mốc chênh lệch tuyệt đối lớn nhất trên mọi mốc so sánh được; đồng mức chọn mốc mới hơn. null nếu không có hoặc tất cả hòa. */
export function featured(list: Milestone[]): Milestone | null {
  let best: Milestone | null = null;
  for (const m of list) {
    if (!m.comparable || !m.diff) continue;
    if (!best || m.diff > best.diff! || (m.diff === best.diff && m.order > best.order)) best = m;
  }
  return best;
}

export function tally(list: Milestone[]): { a: number; tie: number; b: number } {
  const t = { a: 0, tie: 0, b: 0 };
  for (const m of list) {
    if (!m.comparable) continue;
    if (m.lead === 'a') t.a++;
    else if (m.lead === 'b') t.b++;
    else t.tie++;
  }
  return t;
}

/** Dòng tổng trên toàn bộ mốc thuộc phạm vi. Bàn/trận = tổng bàn / tổng trận của mỗi người. */
export function totals(list: Milestone[], metric: Metric): { a: number | null; b: number | null; aApps: number | null; bApps: number | null; lead: Side | null; diff: number | null } {
  const sum = (side: Side) => {
    const xs = list.map((m) => m[side]).filter((s): s is Side1 => !!s);
    if (!xs.length) return null;
    return { goals: xs.reduce((n, s) => n + s.goals, 0), apps: xs.reduce((n, s) => n + s.apps, 0) };
  };
  const ta = sum('a'), tb = sum('b');
  const v = (t: ReturnType<typeof sum>) => (!t ? null : metric === 'goals' ? t.goals : t.apps > 0 ? r2(t.goals / t.apps) : null);
  const a = v(ta), b = v(tb);
  const both = a !== null && b !== null;
  return {
    a, b, aApps: ta?.apps ?? null, bApps: tb?.apps ?? null,
    lead: both && a !== b ? (a > b ? 'a' : 'b') : null,
    diff: both ? r2(Math.abs(a - b)) : null,
  };
}

/** Nhóm giải có mặt ở bất kỳ bên nào (thứ tự cột cố định). */
export function groupKeys(scope: BreakdownScope, list: Milestone[]): BreakdownKey[] {
  const order: BreakdownKey[] = scope === 'club' ? ['league', 'cups', 'continental', 'other'] : ['official', 'friendly', 'mixed'];
  return order.filter((k) => list.some((m) => m.a?.by[k] || m.b?.by[k]));
}

export { bySeason };
