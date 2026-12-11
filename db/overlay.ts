/**
 * Ghép số liệu BỔ SUNG từ nguồn phụ (vd. kiến tạo, số phút của API-Football) vào các dòng của nguồn chính
 * (vd. Wikipedia chỉ có trận + bàn). Hàm thuần, không đụng CSDL.
 *
 * Quy tắc (thà để trống còn hơn ghép sai):
 *   - Khớp theo (mùa, loại đội, đội, nhóm giải). Siêu cúp và Club World Cup chung một nhóm, vì Wikipedia
 *     gộp chúng vào cột "Other".
 *   - Phía nguồn phụ: nhiều dòng cùng khóa thì cộng lại. Phía nguồn chính: phải đúng MỘT dòng.
 *   - Số bàn phải bằng nhau, số trận lệch tối đa 1 (các nguồn hay lệch 1 trận vào sân từ ghế dự bị).
 *   - Nguồn chính giữ nguyên trận và bàn; chỉ nhận thêm các trường trong OVERLAY_FIELDS.
 *   - Nguồn phụ có trận nhưng 0 phút = nguồn không có chi tiết giải đó (vd. API-Football với King Cup) →
 *     không ghép, để trống thay vì ghi 0 phút / 0 kiến tạo (thiếu ≠ 0).
 */
import type { SeasonRow } from '../src/lib/schema';

export const OVERLAY_FIELDS = ['starts', 'minutes', 'assists', 'penaltyGoals'] as const;
type Field = (typeof OVERLAY_FIELDS)[number];

const group = (t: SeasonRow['competitionType']) => (t === 'club_world' ? 'super_cup' : t);
export const overlayKey = (r: SeasonRow) => `${r.season}|${r.teamType}|${r.team}|${group(r.competitionType)}`;

export interface OverlayResult {
  rows: SeasonRow[];
  matched: string[];
  skipped: { key: string; reason: string }[];
}

export function overlay(primary: SeasonRow[], supplement: SeasonRow[]): OverlayResult {
  const sum = new Map<string, { apps: number; goals: number } & Partial<Record<Field, number>>>();
  for (const r of supplement) {
    const k = overlayKey(r);
    const cur = sum.get(k);
    if (!cur) {
      sum.set(k, { apps: r.apps, goals: r.goals, ...Object.fromEntries(OVERLAY_FIELDS.filter((f) => r[f] !== undefined).map((f) => [f, r[f]])) });
      continue;
    }
    cur.apps += r.apps;
    cur.goals += r.goals;
    for (const f of OVERLAY_FIELDS) cur[f] = cur[f] === undefined || r[f] === undefined ? undefined : cur[f]! + r[f]!;
  }
  const count = new Map<string, number>();
  for (const r of primary) count.set(overlayKey(r), (count.get(overlayKey(r)) ?? 0) + 1);

  const matched: string[] = [];
  const skipped: OverlayResult['skipped'] = [];
  for (const [k, s] of sum) {
    const n = count.get(k) ?? 0;
    if (n === 0) skipped.push({ key: k, reason: 'nguồn chính không có dòng tương ứng' });
    else if (n > 1) skipped.push({ key: k, reason: `nguồn chính có ${n} dòng cùng khóa` });
  }
  const rows = primary.map((r) => {
    const k = overlayKey(r);
    const s = sum.get(k);
    if (!s || count.get(k) !== 1) return r;
    if (s.apps > 0 && s.minutes === 0) {
      skipped.push({ key: k, reason: `nguồn phụ không có chi tiết (${s.apps} trận nhưng 0 phút)` });
      return r;
    }
    if (s.goals !== r.goals || Math.abs(s.apps - r.apps) > 1) {
      skipped.push({ key: k, reason: `lệch số liệu: trận ${r.apps}/${s.apps}, bàn ${r.goals}/${s.goals} (chính/phụ)` });
      return r;
    }
    const out: SeasonRow = { ...r };
    for (const f of OVERLAY_FIELDS) if (s[f] !== undefined) out[f] = s[f];
    if (out.starts !== undefined) out.starts = Math.min(out.starts, out.apps);
    if (out.penaltyGoals !== undefined) out.penaltyGoals = Math.min(out.penaltyGoals, out.goals - (out.freeKickGoals ?? 0));
    matched.push(k);
    return out;
  });
  return { rows, matched, skipped };
}

// ---------- tên đội giữa các nguồn ----------

const STOP = new Set(['fc', 'cf', 'ac', 'sc', 'afc', 'ssc', 'as', 'club', 'de', 'calcio', 'the', 'cd', 'sl', 'sv', 'us', 'ca', 'rc', 'rcd', 'vfl', 'tsg', 'fk', 'sk', 'if']);
/** Tên khác hẳn nhau giữa API-Football và Wikipedia (đã chuẩn hóa). */
const ALIASES: Record<string, string> = {
  'bayern munchen': 'bayern munich',
  'internazionale': 'inter milan',
  'paris sg': 'paris saint germain',
  'psg': 'paris saint germain',
  'sporting cp': 'sporting',
  'al hilal saudi': 'al hilal',
};

export function normTeam(name: string): string {
  const s = name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/ß/g, 'ss').replace(/\./g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter((w) => w && !STOP.has(w)).join(' ');
  return ALIASES[s] ?? s;
}

/**
 * Trả hàm đổi tên đội của nguồn phụ → tên đội trong danh sách `ours` (các đội của chính cầu thủ đó).
 * Khớp nguyên tên đã chuẩn hóa; nếu không, khớp khi tập chữ của tên này nằm trong tên kia
 * ("Tottenham" ↔ "Tottenham Hotspur") và chỉ có đúng một ứng viên. Không khớp → null.
 */
export function teamMatcher(ours: string[]): (theirs: string) => string | null {
  const list = [...new Set(ours)].map((name) => ({ name, n: normTeam(name), w: new Set(normTeam(name).split(' ')) }));
  return (theirs) => {
    const n = normTeam(theirs);
    const exact = list.filter((t) => t.n === n);
    if (exact.length === 1) return exact[0].name;
    const w = n.split(' ');
    const sub = list.filter((t) => w.every((x) => t.w.has(x)) || [...t.w].every((x) => w.includes(x)));
    return sub.length === 1 ? sub[0].name : null;
  };
}
