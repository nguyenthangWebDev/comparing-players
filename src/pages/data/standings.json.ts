import type { APIRoute } from 'astro';
import standings from '../../data/standings.json';

/** Bảng xếp hạng dạng JSON tĩnh; trang Lịch thi đấu nạp lười khi người xem mở tab "Bảng xếp hạng". */
export const GET: APIRoute = () =>
  new Response(JSON.stringify(standings), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
