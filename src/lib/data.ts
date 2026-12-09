/** Truy cập dữ liệu cầu thủ lúc build (đã được kiểm tra schema bởi content collection). */
import { getCollection } from 'astro:content';
import type { Player } from './schema';

export async function getPlayers(): Promise<Player[]> {
  const entries = await getCollection('players');
  return entries.map((e) => e.data).sort((x, y) => x.name.localeCompare(y.name));
}

/** Ngày build — dùng chung cho mọi phép tính tuổi để HTML tĩnh và trình duyệt khớp nhau. */
export const BUILD_DATE = new Date().toISOString().slice(0, 10);
