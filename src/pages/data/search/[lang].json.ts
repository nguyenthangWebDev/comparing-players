import type { APIRoute, GetStaticPaths } from 'astro';
import { getPlayers } from '../../../lib/data';
import { playerOptions } from '../../../lib/options';
import { LOCALES, useTranslations, type Lang } from '../../../i18n';

/** Danh sách cho ô tìm cầu thủ ở trang hồ sơ — nạp khi người dùng chạm vào ô (không nhúng vào từng trang). */
export const getStaticPaths: GetStaticPaths = () => LOCALES.map((lang) => ({ params: { lang } }));

export const GET: APIRoute = async ({ params }) =>
  new Response(JSON.stringify(playerOptions(await getPlayers(), useTranslations(params.lang as Lang))), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
