import { readFileSync, readdirSync } from 'node:fs';
import type { APIRoute, GetStaticPaths } from 'astro';

/** Lưới bản đồ nhiệt từng cầu thủ (từ StatsBomb Open Data, xem scripts/statsbomb-heatmaps.mjs). Chỉ có với cầu thủ có dữ liệu. */
const DIR = 'src/data/heatmaps';
export const getStaticPaths: GetStaticPaths = () =>
  readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => ({ params: { slug: f.slice(0, -5) } }));

export const GET: APIRoute = ({ params }) =>
  new Response(readFileSync(`${DIR}/${params.slug}.json`, 'utf8'), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
