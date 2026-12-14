import type { APIRoute } from 'astro';
import fixtures from '../../data/fixtures.json';

/** Lịch thi đấu sắp tới dạng JSON tĩnh; trang so sánh nạp lười và ghép theo CLB hiện tại của cầu thủ. */
export const GET: APIRoute = () =>
  new Response(JSON.stringify(fixtures), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
