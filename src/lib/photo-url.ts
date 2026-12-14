/** Địa chỉ ảnh từ đường dẫn gọn (xem photos.ts). Tách riêng để island phía client không kéo theo cả bảng ảnh. */
const BASE = 'https://upload.wikimedia.org/wikipedia/commons/';

/** Ảnh gốc nhỏ (tiền tố "=") dùng nguyên bản; còn lại dùng bản thu nhỏ theo chiều rộng `w`. */
export function photoUrl(path: string, w = 500): string {
  if (path.startsWith('=')) return BASE + path.slice(1);
  return `${BASE}thumb/${path}/${w}px-${path.split('/').pop()}`;
}

/** Trang tệp trên Wikimedia Commons (tác giả, giấy phép) để ghi công. */
export const photoPage = (path: string): string =>
  `https://commons.wikimedia.org/wiki/File:${path.replace(/^=/, '').split('/').pop()}`;
