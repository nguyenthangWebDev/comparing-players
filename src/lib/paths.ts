/**
 * Tạo đường dẫn nội bộ. Bình thường trả về nguyên đường dẫn tuyệt đối ("/compare/a-vs-b/").
 * Khi build với PUBLIC_RELATIVE_LINKS=1 (bản xem trước không chạy ở gốc tên miền),
 * bỏ "/" đầu và thêm "index.html"; trang đặt <base> trỏ về gốc site lúc chạy (xem Base.astro).
 */
export const RELATIVE_LINKS = import.meta.env.PUBLIC_RELATIVE_LINKS === '1';

export function href(path: string): string {
  if (!RELATIVE_LINKS) return path;
  const [pathname, query] = path.replace(/^\//, '').split('?');
  const file = pathname === '' || pathname.endsWith('/') ? pathname + 'index.html' : pathname;
  return file + (query ? `?${query}` : '');
}
