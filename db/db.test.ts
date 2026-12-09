import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Player } from '../src/lib/schema';
import { openDb, type Db } from './client';
import { migrate } from './migrate';
import { getRevisions, inferStatus, loadPlayer, loadPlayers, playerIndex, recentLog, savePlayer, setRevision, setStatus } from './repo';

const read = (slug: string): Player => JSON.parse(readFileSync(`src/data/players/${slug}.json`, 'utf8'));

let db: Db;
/** Mặc định PGlite trong bộ nhớ. Đặt TEST_DATABASE_URL để chạy cùng bộ test trên Postgres thật (CSDL sẽ bị xóa sạch!). */
const TEST_URL = process.env.TEST_DATABASE_URL;
beforeEach(async () => {
  db = TEST_URL ? await openDb({ url: TEST_URL }) : await openDb({ dir: 'memory://' });
  if (TEST_URL) await db.exec('drop schema public cascade; create schema public;');
  await migrate(db);
});
afterEach(async () => { await db.close(); });

describe('CSDL', () => {
  it('migration chạy lại không lỗi và không áp lại', async () => {
    expect(await migrate(db)).toEqual([]);
  });

  it('khứ hồi JSON → CSDL → JSON giữ nguyên từng byte cho mọi cầu thủ', async () => {
    const files = readdirSync('src/data/players').filter((f) => f.endsWith('.json'));
    for (const f of files) await savePlayer(db, read(f.slice(0, -5)), { source: 'test' });
    const out = await loadPlayers(db);
    expect(out).toHaveLength(files.length);
    for (const p of out) {
      expect(JSON.stringify(p, null, 2) + '\n').toBe(readFileSync(`src/data/players/${p.slug}.json`, 'utf8'));
    }
  }, 60_000);

  it('lưu lại y hệt → không ghi; có thay đổi → cập nhật và ghi nhật ký số cũ/mới', async () => {
    const messi = read('lionel-messi');
    expect((await savePlayer(db, messi, { source: 'test' })).action).toBe('insert');
    expect((await savePlayer(db, messi, { source: 'test' })).action).toBe('unchanged');

    const changed = structuredClone(messi);
    const last = changed.seasons.findLast((r) => r.teamType === 'club')!;
    last.apps += 1;
    last.goals += 2;
    const r = await savePlayer(db, changed, { source: 'wikipedia' });
    expect(r.action).toBe('update');
    if (r.action !== 'update') return;
    expect(r.after.club[0] - r.before.club[0]).toBe(1);
    expect(r.after.club[1] - r.before.club[1]).toBe(2);

    const log = await recentLog(db);
    expect(log.map((e) => e.action)).toEqual(['update', 'insert']);
    expect((await loadPlayer(db, 'lionel-messi'))!.seasons).toEqual(changed.seasons);
  });

  it('thiếu số liệu vẫn là thiếu (không thành 0) sau khi qua CSDL', async () => {
    const p = read('lionel-messi');
    p.seasons[0] = { ...p.seasons[0], minutes: 90, assists: 0 };
    await savePlayer(db, p, { source: 'test' });
    const back = (await loadPlayer(db, 'lionel-messi'))!;
    expect(back.seasons[0].minutes).toBe(90);
    expect(back.seasons[0].assists).toBe(0);
    expect('minutes' in back.seasons[1]).toBe(false);
  });

  it('từ chối dữ liệu sai schema, không ghi gì', async () => {
    const bad = read('lionel-messi');
    bad.seasons[0].goals = -1;
    await expect(savePlayer(db, bad, { source: 'test' })).rejects.toThrow();
    expect(await playerIndex(db)).toHaveLength(0);
  });

  it('trạng thái giải nghệ: đoán khi thêm mới, giữ nguyên khi cập nhật, đổi tay có nhật ký', async () => {
    const henry = read('thierry-henry');
    expect(inferStatus(henry, new Date('2026-12-09'))).toBe('retired');
    expect(inferStatus(read('lionel-messi'), new Date('2026-12-09'))).toBe('active');
    await savePlayer(db, henry, { source: 'test', status: 'retired' });
    expect(await setStatus(db, 'thierry-henry', 'active')).toBe(true);
    const changed = { ...henry, name: 'Thierry Henry (test)' };
    await savePlayer(db, changed, { source: 'test', status: 'retired' });
    expect((await playerIndex(db))[0].status).toBe('active');
  });

  it('cột jsonb lưu đúng đối tượng (không bị mã hóa JSON hai lần)', async () => {
    await savePlayer(db, read('pedri'), { source: 'test' });
    const [r] = await db.query<{ t: string; w: string }>(
      "select jsonb_typeof(external_ids) t, external_ids->>'wikipedia' w from players where slug = 'pedri'");
    expect(r).toEqual({ t: 'object', w: 'Pedri' });
    const [l] = await db.query<{ t: string }>('select jsonb_typeof(summary) t from update_log limit 1');
    expect(l.t).toBe('object');
  });

  it('ghi nhớ phiên bản trang nguồn', async () => {
    await savePlayer(db, read('pedri'), { source: 'test' });
    await setRevision(db, 'wikipedia', { page: 'Pedri', slug: 'pedri', revisionId: 123, revisionAt: '2026-12-01T00:00:00.000Z' });
    await setRevision(db, 'wikipedia', { page: 'Pedri', slug: 'pedri', revisionId: 456, revisionAt: '2026-12-08T00:00:00.000Z' });
    const revs = await getRevisions(db, 'wikipedia');
    expect(revs.get('Pedri')).toEqual({ page: 'Pedri', slug: 'pedri', revisionId: 456, revisionAt: '2026-12-08T00:00:00.000Z', resolvedTitle: null });
  });
});
