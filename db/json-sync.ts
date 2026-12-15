import { createHash } from 'node:crypto';
import type { Db } from './client';

export const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

export async function syncedHashes(db: Db): Promise<Map<string, string>> {
  const rows = await db.query<{ slug: string; sha256: string }>('select slug, sha256 from json_sync');
  return new Map(rows.map((r) => [r.slug, r.sha256]));
}

export async function markSynced(db: Db, slug: string, text: string): Promise<void> {
  await db.query(
    `insert into json_sync (slug, sha256) values ($1, $2)
     on conflict (slug) do update set sha256 = excluded.sha256, synced_at = now()`,
    [slug, sha256(text)],
  );
}

/**
 * db:seed có nạp file JSON này vào CSDL không?
 * - cầu thủ chưa có trong CSDL, hoặc --force: nạp;
 * - file giống hệt lần đồng bộ trước: không nạp — CSDL có thể đang giữ việc chưa xuất (vd. enrich);
 * - file đã đổi từ bên ngoài (git pull), hoặc CSDL cũ chưa từng ghi lại lần đồng bộ: nạp — JSON trong git là
 *   bản dùng chung. Phần bổ sung từ API-Football lưu riêng trong CSDL nên vẫn được ghép lại sau khi nạp.
 */
export function shouldLoadJson(o: { inDb: boolean; force: boolean; synced: string | undefined; current: string }): boolean {
  return o.force || !o.inDb || o.synced !== o.current;
}
