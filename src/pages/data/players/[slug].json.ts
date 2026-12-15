import type { APIRoute, GetStaticPaths } from 'astro';
import { getPlayers } from '../../../lib/data';
import type { Player } from '../../../lib/schema';

/** Dữ liệu từng cầu thủ dạng JSON tĩnh — trang so sánh chung nạp khi người dùng chọn cặp. */
export const getStaticPaths: GetStaticPaths = async () =>
  (await getPlayers()).map((p) => ({ params: { slug: p.slug }, props: { player: p } }));

export const GET: APIRoute = ({ props }) =>
  new Response(JSON.stringify((props as { player: Player }).player), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
