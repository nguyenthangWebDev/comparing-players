/** Thẻ cầu thủ cho trang danh sách: kiểu dữ liệu, gói/mở gọn để truyền vào island, phân trang. */

export type PosGroup = 'fw' | 'mf' | 'df' | 'gk';
export interface PlayerCard {
  slug: string; name: string;
  /** '' khi đã giải nghệ */
  team: string;
  country: string; position: string; group: PosGroup;
  /** null = nguồn không có kiến tạo (vd. Wikipedia) */
  goals: number; assists: number | null; apps: number;
  /** Bàn cho đội tuyển */
  national: number;
  age: number;
  /** "1927–2006 †" nếu đã mất (thay cho tuổi), '' nếu còn sống */
  life: string;
  /** Danh hiệu tập thể; null = nguồn không có mục danh hiệu */
  trophies: number | null;
  /** Năm bắt đầu / kết thúc sự nghiệp CLB (năm bắt đầu mùa) */
  from: number; to: number;
  /** Bàn thắng theo năm, từ `from` tới `to` (0 nếu năm đó không có bàn) */
  trend: number[];
  /** Đường dẫn gọn tới ảnh (lib/photo-url); '' = chưa có */
  photo: string;
}

/** Gói danh sách thẻ thành chuỗi gọn (mảng đối tượng tuần tự hóa vào HTML rất dài). Mỗi dòng một cầu thủ. */
const FIELDS = ['slug', 'name', 'team', 'country', 'position', 'group', 'goals', 'assists', 'apps', 'national', 'age', 'from', 'to', 'trend', 'life', 'trophies', 'photo'] as const;
export const packCards = (cards: PlayerCard[]) => cards.map((c) => FIELDS.map((k) => {
  const v = c[k];
  return k === 'trend' ? (v as number[]).join(',') : v === null ? '' : String(v).replace(/[|\n]/g, ' ');
}).join('|')).join('\n');
export const unpackCards = (data: string): PlayerCard[] => data.split('\n').filter(Boolean).map((line) => {
  const v = line.split('|');
  const n = (i: number) => Number(v[i]);
  return {
    slug: v[0], name: v[1], team: v[2], country: v[3], position: v[4], group: v[5] as PosGroup,
    goals: n(6), assists: v[7] === '' ? null : n(7), apps: n(8), national: n(9), age: n(10), from: n(11), to: n(12),
    trend: v[13] ? v[13].split(',').map(Number) : [], life: v[14] ?? '', trophies: v[15] === undefined || v[15] === '' ? null : n(15), photo: v[16] ?? '',
  };
});

export const PAGE_SIZES = [10, 20, 50] as const;
export type Size = (typeof PAGE_SIZES)[number];

/** Số trang cần hiện: trang đầu, cuối, quanh trang hiện tại; khoảng trống thành "…". */
export function pageList(page: number, count: number): (number | null)[] {
  const keep = new Set([0, count - 1, page - 1, page, page + 1].filter((i) => i >= 0 && i < count));
  const out: (number | null)[] = [];
  [...keep].sort((a, b) => a - b).forEach((i, k, xs) => {
    if (k > 0 && i - xs[k - 1] > 1) out.push(i - xs[k - 1] === 2 ? i - 1 : null);
    out.push(i);
  });
  return out;
}

