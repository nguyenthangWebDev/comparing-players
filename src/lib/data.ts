/** Truy cập dữ liệu lúc build (đã được kiểm tra schema). */
import { getCollection } from 'astro:content';
import { dataMeta, type DataMeta, type Match, type Player } from './schema';
import metaJson from '../data/meta.json';
import featuredJson from '../data/featured.json';

export async function getPlayers(): Promise<Player[]> {
  const entries = await getCollection('players');
  return entries.map((e) => e.data).sort((x, y) => x.name.localeCompare(y.name));
}

export async function getMatches(): Promise<Map<string, Match[]>> {
  const entries = await getCollection('matches');
  return new Map(entries.map((e) => [e.data.player, e.data.matches]));
}

export const META: DataMeta = dataMeta.parse(metaJson);

/** Cặp nổi bật — báo lỗi build nếu tên cầu thủ không tồn tại. */
export function getFeatured(players: Player[]): [Player, Player][] {
  const bySlug = new Map(players.map((p) => [p.slug, p]));
  return (featuredJson.pairs as [string, string][]).map(([a, b]) => {
    const pa = bySlug.get(a), pb = bySlug.get(b);
    if (!pa || !pb) throw new Error(`featured.json: không tìm thấy cầu thủ "${pa ? b : a}"`);
    return [pa, pb];
  });
}

/** Ngày build — dùng chung cho mọi phép tính tuổi để HTML tĩnh và trình duyệt khớp nhau. */
export const BUILD_DATE = new Date().toISOString().slice(0, 10);
