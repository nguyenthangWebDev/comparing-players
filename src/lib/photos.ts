/**
 * Ảnh cầu thủ lấy từ Wikipedia/Wikimedia Commons (chỉ ảnh giấy phép tự do), xem scripts/player-photos.mjs.
 * Chỉ lưu đường dẫn gọn ("c/c8/Tên_tệp.jpg"; ảnh gốc nhỏ có tiền tố "=") để truyền vào island cho nhẹ;
 * trình duyệt tải ảnh thẳng từ Wikimedia, không lưu ảnh trong repo.
 */
import photos from '../data/photos.json';

/** Đường dẫn gọn của ảnh, hoặc null nếu cầu thủ chưa có ảnh tự do. */
export function photoPath(slug: string): string | null {
  const e = (photos as Record<string, { src: string }>)[slug];
  if (!e) return null;
  const thumb = /\/commons\/thumb\/(.+)\/[^/]+$/.exec(e.src);
  if (thumb) return thumb[1];
  const orig = /\/commons\/(.+)$/.exec(e.src);
  return orig ? `=${orig[1]}` : null;
}

export { photoUrl, photoPage } from './photo-url';
