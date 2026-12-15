import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Player } from '../src/lib/schema';
import { openDb, type Db } from './client';
import { migrate } from './migrate';
import { getRevisions, inferStatus, loadPlayer, loadPlayers, playerIndex, recentLog, savePlayer, setRevision, setStatus } from './repo';

const read = (slug: string): Player => JSON.parse(readFileSync(`src/data/players/${slug}.json`, 'utf8'));
const allSlugs = () => readdirSync('src/data/players').filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));

/** Mặc định PGlite trong bộ nhớ. Đặt TEST_DATABASE_URL để chạy cùng bộ test trên Postgres thật (CSDL sẽ bị xóa sạch!). */
const TEST_URL = process.env.TEST_DATABASE_URL;
async function freshDb(): Promise<Db> {
  const d = TEST_URL ? await openDb({ url: TEST_URL }) : await openDb({ dir: 'memory://' });
  if (TEST_URL) await d.exec('drop schema public cascade; create schema public;');
  return d;
}

let db: Db;
beforeEach(async () => {
  db = await freshDb();
  await migrate(db);
});
afterEach(async () => { await db.close(); });

const count = async (sql: string) => Number(Object.values((await db.query(sql))[0])[0]);

describe('CSDL', () => {
  it('migration chạy lại không lỗi và không áp lại', async () => {
    expect(await migrate(db)).toEqual([]);
  });

  it('khứ hồi JSON → CSDL → JSON giữ nguyên từng byte cho mọi cầu thủ', async () => {
    const slugs = allSlugs();
    for (const s of slugs) await savePlayer(db, read(s), { source: 'test' });
    const out = await loadPlayers(db);
    expect(out).toHaveLength(slugs.length);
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
    const [l] = await db.query<{ t: string }>('select jsonb_typeof(summary) t from change_log limit 1');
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

describe('chuẩn hóa', () => {
  it('mỗi đội / giải chỉ một dòng; dòng thống kê chỉ giữ khóa; tra theo đội bằng SQL', async () => {
    const all = allSlugs().map(read);
    for (const p of all) await savePlayer(db, p, { source: 'test' });
    // Số mong đợi tính từ chính các file JSON (dữ liệu lớn dần theo thời gian)
    const rows = all.flatMap((p) => p.seasons);
    const distinct = (f: (r: (typeof rows)[number]) => string) => new Set(rows.map(f)).size;
    expect(await count("select count(*) from teams where kind = 'club' and name = 'Barcelona'")).toBe(1);
    expect(await count("select count(*) from player_season_stats s join teams t on t.id = s.team_id where t.name = 'Barcelona'"))
      .toBe(rows.filter((r) => r.teamType === 'club' && r.team === 'Barcelona').length);
    // Mỗi đội chỉ một dòng dù xuất hiện ở hàng nghìn dòng thống kê
    expect(await count('select count(*) from teams')).toBe(new Set([...rows.map((r) => `${r.teamType}|${r.team}`),
      ...all.filter((p) => p.currentTeam).map((p) => `club|${p.currentTeam}`)]).size);
    expect(await count('select count(*) from teams')).toBeLessThan(rows.length / 5);
    expect(await count('select count(*) from competitions')).toBe(distinct((r) => `${r.competitionType}|${r.competition}`));
    expect(await count('select count(*) from player_season_stats')).toBe(rows.length);
    const [top] = await db.query<{ slug: string }>(
      `select p.slug from player_season_stats s join teams t on t.id = s.team_id join players p on p.id = s.player_id
       where t.name = 'Barcelona' group by p.slug order by sum(s.goals) desc limit 1`);
    expect(top.slug).toBe('lionel-messi');
  }, 60_000);

  it('mã ngoài là duy nhất theo nguồn: hai cầu thủ không thể cùng một mã', async () => {
    await savePlayer(db, read('pedri'), { source: 'test' });
    const clash = { ...read('rodri'), externalIds: { wikipedia: 'Pedri' } };
    await expect(savePlayer(db, clash, { source: 'test' })).rejects.toThrow();
    expect((await playerIndex(db)).map((p) => p.slug)).toEqual(['pedri']);
  });

  it('cờ đội B thuộc về đội: dữ liệu mâu thuẫn bị từ chối, không sửa ngầm dữ liệu người khác', async () => {
    await savePlayer(db, read('lionel-messi'), { source: 'test' });
    const reserveTeam = read('lionel-messi').seasons.find((r) => r.reserve)!.team;
    const other = read('pedri');
    other.seasons[0] = { ...other.seasons[0], team: reserveTeam };
    delete other.seasons[0].reserve;
    await expect(savePlayer(db, other, { source: 'test' })).rejects.toThrow(/đội B/);
    expect(await loadPlayer(db, 'pedri')).toBeNull();
    expect((await loadPlayer(db, 'lionel-messi'))!.seasons.some((r) => r.team === reserveTeam && r.reserve)).toBe(true);
  });

  it('CSDL tự chặn dòng có loại giải không khớp loại đội', async () => {
    await savePlayer(db, read('pedri'), { source: 'test' });
    await expect(db.query(
      `update player_season_stats set competition_id = (select id from competitions where type like 'intl%' limit 1)
       where id = (select min(id) from player_season_stats)`)).rejects.toThrow(/không khớp/);
  });

  it('nhiều nguồn cùng tồn tại; web chỉ thấy nguồn chính', async () => {
    const wiki = read('pedri');
    await savePlayer(db, wiki, { source: 'test' });
    const manual = structuredClone(wiki);
    manual.dataSource = { type: 'manual', updatedAt: '2026-12-10' };
    manual.seasons = manual.seasons.slice(0, 2);
    await savePlayer(db, manual, { source: 'test' });
    expect((await loadPlayer(db, 'pedri'))!.seasons).toHaveLength(2);
    expect(await count("select count(distinct source_code) from player_season_stats")).toBe(2);
    await savePlayer(db, wiki, { source: 'test' });
    expect((await loadPlayer(db, 'pedri'))!.seasons).toEqual(wiki.seasons);
  });
});

describe('chuyển từ cấu trúc cũ (0001/0002) sang cấu trúc chuẩn hóa (0003)', () => {
  it('giữ nguyên dữ liệu, trạng thái, phiên bản trang và nhật ký', async () => {
    const old = await freshDb();
    await migrate(old, { upTo: '0002_source_title.sql' });
    const players = ['lionel-messi', 'thierry-henry', 'pedri'].map(read);
    for (const p of players) {
      await old.query(
        `insert into players (slug, name, full_name, birth_date, nationality, position, foot, current_team, external_ids, data_source, status)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9::text::jsonb,$10::text::jsonb,$11)`,
        [p.slug, p.name, p.fullName, p.birthDate, p.nationality, p.position, p.foot ?? null, p.currentTeam,
          JSON.stringify(p.externalIds), JSON.stringify(p.dataSource), p.slug === 'thierry-henry' ? 'retired' : 'active']);
      for (const [i, r] of p.seasons.entries()) {
        await old.query(
          `insert into season_rows (player_slug, ord, season, team, team_type, competition_type, competition, apps, goals, reserve)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [p.slug, i, r.season, r.team, r.teamType, r.competitionType, r.competition, r.apps, r.goals, r.reserve ?? false]);
      }
    }
    await old.query(`insert into source_revisions (source, page, player_slug, revision_at, resolved_title)
                     values ('wikipedia', 'Pedri', 'pedri', '2026-12-07T12:06:08Z', 'Pedri')`);
    await old.query(`insert into update_log (player_slug, source, action, summary) values ('pedri', 'seed-json', 'insert', '{"after":{}}'::jsonb)`);

    expect(await migrate(old)).toEqual(['0003_normalize.sql', '0004_catalog.sql', '0005_death_date.sql', '0006_honours_height.sql', '0007_json_sync.sql']);
    // Cấu trúc cũ không có ngày mất/chiều cao/danh hiệu → sau chuyển đổi các trường đó trống
    const legacy = ({ deathDate: _d, heightCm: _h, honours: _o, ...rest }: Player): Player => rest;
    for (const p of players) expect(await loadPlayer(old, p.slug)).toEqual(legacy(p));
    expect((await playerIndex(old)).find((p) => p.slug === 'thierry-henry')!.status).toBe('retired');
    expect((await getRevisions(old, 'wikipedia')).get('Pedri')!.revisionAt).toBe('2026-12-07T12:06:08.000Z');
    expect((await recentLog(old)).map((e) => `${e.slug}:${e.source}`)).toEqual(['pedri:seed-json']);
    expect((await savePlayer(old, legacy(players[0]), { source: 'test' })).action).toBe('unchanged');
    await old.close();
  }, 60_000);
});

import { shouldLoadJson } from './json-sync';
describe('db:seed chọn nạp file JSON', () => {
  const base = { inDb: true, force: false, synced: 'h1', current: 'h1' };
  it('file không đổi kể từ lần đồng bộ trước → giữ bản CSDL (vd. enrich chưa xuất)', () => expect(shouldLoadJson(base)).toBe(false));
  it('file đổi sau git pull → nạp, kể cả khi ngày nguồn trong CSDL mới hơn', () => expect(shouldLoadJson({ ...base, current: 'h2' })).toBe(true));
  it('CSDL cũ chưa ghi lần đồng bộ → nạp bản JSON', () => expect(shouldLoadJson({ ...base, synced: undefined })).toBe(true));
  it('cầu thủ mới hoặc --force → nạp', () => {
    expect(shouldLoadJson({ ...base, inDb: false })).toBe(true);
    expect(shouldLoadJson({ ...base, force: true })).toBe(true);
  });
});

import { backupDb, restoreDb } from './backup';
import { markSynced } from './json-sync';
describe('sao lưu / khôi phục CSDL', () => {
  it('khôi phục ra đúng mọi bảng; id tiếp tục tăng sau khi khôi phục', async () => {
    for (const s of ['erling-haaland', 'lionel-messi', 'pedri']) await savePlayer(db, read(s), { source: 'test' });
    await markSynced(db, 'pedri', '{}');
    const b = JSON.parse(JSON.stringify(await backupDb(db)));
    expect(b.tables.players).toHaveLength(3);

    const other = await openDb({ dir: 'memory://' });
    await migrate(other);
    await savePlayer(other, read('kylian-mbappe'), { source: 'test' }); // dữ liệu cũ ở CSDL đích bị thay hết
    await restoreDb(other, b);
    expect((await backupDb(other)).tables).toEqual(b.tables);
    expect(await loadPlayer(other, 'erling-haaland')).toEqual(await loadPlayer(db, 'erling-haaland'));
    expect(await loadPlayer(other, 'kylian-mbappe')).toBeNull();
    expect((await savePlayer(other, read('kylian-mbappe'), { source: 'test' })).action).toBe('insert');
    await other.close();
  });
});
