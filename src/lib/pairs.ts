import featuredJson from '../data/featured.json';
/**
 * URL so sánh chuẩn hóa: /compare/<a>-vs-<b>/ với a < b theo thứ tự chữ cái.
 * Mỗi cặp chỉ có 1 URL → không trùng nội dung (tốt cho SEO).
 * Thứ tự hiển thị trái/phải có thể đảo bằng tham số ?swap=1.
 */
export const PAIR_SEPARATOR = '-vs-';

export function pairSlug(a: string, b: string): string {
  if (a === b) throw new Error('Không thể so sánh một cầu thủ với chính họ');
  const [x, y] = [a, b].sort();
  return `${x}${PAIR_SEPARATOR}${y}`;
}

export function parsePair(slug: string): [string, string] | null {
  const parts = slug.split(PAIR_SEPARATOR);
  if (parts.length !== 2 || !parts[0] || !parts[1] || parts[0] === parts[1]) return null;
  return [parts[0], parts[1]];
}

export function allPairs(slugs: string[]): [string, string][] {
  const sorted = [...slugs].sort();
  const out: [string, string][] = [];
  for (let i = 0; i < sorted.length; i++)
    for (let j = i + 1; j < sorted.length; j++) out.push([sorted[i], sorted[j]]);
  return out;
}

/**
 * Các cặp được dựng sẵn thành trang riêng (tốt cho SEO): cặp nổi bật trong featured.json.
 * Mọi cặp khác dùng trang so sánh chung /compare/?a=…&b=…, nạp dữ liệu khi mở —
 * số cặp tăng theo bình phương số cầu thủ nên không thể dựng sẵn tất cả.
 */
export const PRERENDERED_PAIRS: ReadonlySet<string> = new Set(
  (featuredJson.pairs as [string, string][]).map(([a, b]) => pairSlug(a, b)),
);

/** Đường dẫn tới trang so sánh, giữ thứ tự trái/phải mà người dùng chọn. */
export function compareHref(left: string, right: string): string {
  const slug = pairSlug(left, right);
  if (!PRERENDERED_PAIRS.has(slug)) return `/compare/?a=${encodeURIComponent(left)}&b=${encodeURIComponent(right)}`;
  return `/compare/${slug}/` + (slug.startsWith(left + PAIR_SEPARATOR) ? '' : '?swap=1');
}
