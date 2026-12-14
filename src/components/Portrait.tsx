import { useState } from 'preact/hooks';
import { photoUrl } from '../lib/photo-url';

/**
 * Ảnh chân dung làm nền thẻ (mờ dần về phía trái). Không có ảnh hoặc ảnh lỗi → chữ cái viết tắt cỡ lớn.
 * Cha phải là phần tử `position: relative; overflow: hidden`.
 */
export default function Portrait({ path, initials, side }: { path?: string | null; initials: string; side?: 'a' | 'b' }) {
  const [failed, setFailed] = useState(false);
  if (!path || failed) return <span class={`av ${side ? `av-${side}` : ''}`} aria-hidden="true">{initials}</span>;
  return <img class="photo-bg" src={photoUrl(path)} alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onError={() => setFailed(true)} />;
}
