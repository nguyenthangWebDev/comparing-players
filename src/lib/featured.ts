/**
 * Số liệu "Cặp nổi bật" ở trang chủ, tính sẵn lúc build cho MỌI lựa chọn (giao hữu × cùng độ tuổi); đổi bên trái/phải
 * chỉ là lật dữ liệu (flipView).
 * Kết quả chỉ gồm số và khóa dịch (không có hàm) để truyền gọn vào island; đổi lựa chọn trên trang
 * chỉ là chọn bản khác, không phải tải hay tính lại gì.
 */
import type { Player } from './schema';
import { initials } from './search';
import { photoPath } from './photos';
import { clubNationalSplit, competitionBreakdown, scoringStyle, type BreakdownKey } from './insights';
import {
  DEFAULT_FILTER, aggregate, comparable, compareTotals, compareValues, currentAge, decidedMetrics, filterRows, lifeSpan,
  sameAgeLimit, type MetricComparison, type MetricFormat, type Winner,
} from './stats';

export type Fr = 'on' | 'off';
export type AgeMode = 'career' | 'sameAge';
export type Orient = 'ab' | 'ba';

/** Một chỉ số đã so sánh, dạng dữ liệu thuần. */
export interface Cmp { key: string; label: string; format: MetricFormat; better: 'higher' | 'lower'; a: number | null; b: number | null; winner: Winner }
export interface StyleRow { label: string; a: number | null; b: number | null; dec?: boolean }
export interface SideInfo { slug: string; name: string; short: string; last: string; age: number; life: string | null; team: string; country: string; photo: string | null }

export interface FeaturedView {
  a: SideInfo; b: SideInfo;
  /** null = hòa */
  leader: { side: 'a' | 'b'; n: number } | null;
  wins: [number, number];
  /** Số chỉ số phân định thắng/thua trên ô (mẫu số của "dẫn x/y") */
  decided: number;
  score: Cmp[];
  extra: Cmp[];
  breakdown: { key: BreakdownKey; a: { goals: number; apps: number }; b: { goals: number; apps: number } }[];
  styleFallback: boolean;
  styleRows: StyleRow[];
  styleMissing: string[];
  /** Bàn ĐTQG (cho ghi chú giao hữu) */
  national: [number | null, number | null];
  /** Giới hạn tuổi khi so cùng độ tuổi */
  ageLimit: number | null;
}

const BR_METRIC = { league: 'leagueGoals', continental: 'continentalGoals', cups: 'cupGoals', national: 'nationalGoals' } as const;

const toCmp = (c: MetricComparison): Cmp => ({
  key: c.metric.key, label: c.metric.label, format: c.metric.format, better: c.metric.better, a: c.a, b: c.b, winner: c.winner,
});


export function featuredView(pa: Player, pb: Player, opts: { fr: Fr; age: AgeMode; now: Date; country: (code: string) => string }): FeaturedView {
  const ageLimit = opts.age === 'sameAge' ? sameAgeLimit(pa, pb, opts.now) : null;
  const filter = { ...DEFAULT_FILTER, includeFriendlies: opts.fr === 'on', maxAge: ageLimit };
  const ta = aggregate(filterRows(pa, filter));
  const tb = aggregate(filterRows(pb, filter));
  const comparison = compareTotals(ta, tb);
  const brA = competitionBreakdown(pa, filter);
  const brB = competitionBreakdown(pb, filter);
  const derived = brA.map((ra, i) =>
    compareValues({ key: BR_METRIC[ra.key], label: `metric.${BR_METRIC[ra.key]}`, group: 'volume', better: 'higher', format: 'int', value: () => null }, ra.goals, brB[i].goals),
  );
  const all = [...comparison, ...derived];
  const pick = (key: string) => {
    const c = all.find((x) => x.metric.key === key);
    if (!c) throw new Error(`Chỉ số không tồn tại: ${key}`);
    return c;
  };
  /** Ưu tiên theo thứ tự, chỉ lấy chỉ số mà CẢ HAI bên có số liệu. */
  const choose = (keys: string[], n: number, skip: string[] = []) => keys.filter((k) => !skip.includes(k) && comparable(pick(k))).slice(0, n);
  const scoreKeys = choose(['goals', 'assists', 'gaPer90', 'apps', 'goalsPerGame', 'nationalGoals'], 4);
  const extraKeys = choose(['hatTricks', 'freeKickGoals', 'penaltyGoals', 'goalsPerGame', 'nationalGoals', 'leagueGoals', 'continentalGoals', 'cupGoals'], 4, scoreKeys);
  // "Dẫn x/y" đếm đúng các chỉ số đang hiện trên ô, bỏ số trận (nhiều trận hơn không phải là "hơn")
  const decided = decidedMetrics([...scoreKeys, ...extraKeys].filter((k) => k !== 'apps').map(pick));
  const winsA = decided.filter((c) => c.winner === 'a').length;
  const winsB = decided.length - winsA;

  const styleA = scoringStyle(ta);
  const styleB = scoringStyle(tb);
  const styleMissing = ([[pa, styleA], [pb, styleB]] as const).filter(([, st]) => st.penalty === null).map(([p]) => p.name);
  const styleFallback = styleMissing.length === 2;
  const split = (p: Player) => {
    const g = clubNationalSplit(p, 'goals', filter);
    const a = clubNationalSplit(p, 'apps', filter);
    return { club: g.club, national: g.national, clubRate: a.club ? g.club! / a.club : null, nationalRate: a.national ? g.national! / a.national : null };
  };
  const [spA, spB] = [split(pa), split(pb)];
  const styleRows: StyleRow[] = styleFallback
    ? [
        { label: 'home.split.club', a: spA.club, b: spB.club },
        { label: 'home.split.national', a: spA.national, b: spB.national },
        { label: 'home.split.clubRate', a: spA.clubRate, b: spB.clubRate, dec: true },
        { label: 'home.split.nationalRate', a: spA.nationalRate, b: spB.nationalRate, dec: true },
      ]
    : (['nonPenalty', 'penalty', 'freeKick', 'openPlay'] as const).map((k) => ({ label: `style.${k}`, a: styleA[k], b: styleB[k] }));

  const side = (p: Player): SideInfo => ({
    slug: p.slug, name: p.name, short: initials(p.name), last: p.name.split(' ').at(-1)!,
    age: currentAge(p, opts.now), life: lifeSpan(p), team: p.currentTeam, country: opts.country(p.nationality), photo: photoPath(p.slug),
  });
  return {
    a: side(pa), b: side(pb),
    leader: winsA === winsB ? null : winsA > winsB ? { side: 'a', n: winsA } : { side: 'b', n: winsB },
    wins: [winsA, winsB], decided: decided.length,
    score: scoreKeys.map(pick).map(toCmp),
    extra: extraKeys.map(pick).map(toCmp),
    breakdown: brA.map((ra, i) => ({ key: ra.key, a: { goals: ra.goals, apps: ra.apps }, b: { goals: brB[i].goals, apps: brB[i].apps } })),
    styleFallback, styleRows, styleMissing,
    national: [spA.national, spB.national],
    ageLimit,
  };
}

export type FeaturedViews = Partial<Record<`${Fr}|${AgeMode}`, FeaturedView>>;

const flipW = (w: Winner): Winner => (w === 'a' ? 'b' : w === 'b' ? 'a' : w);
const flipCmp = (c: Cmp): Cmp => ({ ...c, a: c.b, b: c.a, winner: flipW(c.winner) });

/** Cùng số liệu, đổi trái ↔ phải (thay cho việc tính sẵn thêm một bản cho mỗi chiều). */
export function flipView(v: FeaturedView): FeaturedView {
  return {
    ...v,
    a: v.b, b: v.a,
    leader: v.leader && { side: v.leader.side === 'a' ? 'b' : 'a', n: v.leader.n },
    wins: [v.wins[1], v.wins[0]],
    score: v.score.map(flipCmp),
    extra: v.extra.map(flipCmp),
    breakdown: v.breakdown.map((r) => ({ ...r, a: r.b, b: r.a })),
    styleRows: v.styleRows.map((r) => ({ ...r, a: r.b, b: r.a })),
    styleMissing: [...v.styleMissing].reverse(),
    national: [v.national[1], v.national[0]],
  };
}

/** Mọi bản cần cho trang chủ. Bản "off" chỉ có khi tắt giao hữu thật sự đổi số liệu. */
export function featuredViews(fa: Player, fb: Player, now: Date, country: (code: string) => string): { views: FeaturedViews; frToggle: boolean } {
  const views: FeaturedViews = {};
  const make = (fr: Fr) => {
    for (const age of ['career', 'sameAge'] as const) views[`${fr}|${age}`] = featuredView(fa, fb, { fr, age, now, country });
  };
  make('on');
  // Nguồn không tách giao hữu ĐTQG (intl_mixed) → tắt giao hữu sẽ xóa sạch số ĐTQG của bên đó, nên không cho tắt
  const hasMixed = [fa, fb].some((p) => p.seasons.some((r) => r.competitionType === 'intl_mixed'));
  if (!hasMixed) {
    const on = views['on|career']!;
    const off = featuredView(fa, fb, { fr: 'off', age: 'career', now, country });
    const differs = [...on.score, ...on.extra].some((c, i) => {
      const o = [...off.score, ...off.extra][i];
      return !o || o.a !== c.a || o.b !== c.b;
    }) || on.national[0] !== off.national[0] || on.national[1] !== off.national[1];
    if (differs) { make('off'); return { views, frToggle: true }; }
  }
  return { views, frToggle: false };
}
