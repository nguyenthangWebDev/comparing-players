/**
 * Đọc/ghi cầu thủ trong CSDL. Mọi thứ ghi vào đều qua schema zod (src/lib/schema.ts) trước,
 * nên CSDL không bao giờ chứa dữ liệu mà web không đọc được.
 */
import { player as playerSchema, type Player, type SeasonRow } from '../src/lib/schema';
import type { Db } from './client';

// ---------- chuyển đổi dòng CSDL ↔ đối tượng ----------

/** Cột tùy chọn: [tên trong JSON, tên cột]. Thứ tự = thứ tự khóa khi xuất JSON. */
const OPTIONAL = [
  ['starts', 'starts'], ['minutes', 'minutes'], ['assists', 'assists'], ['penaltyGoals', 'penalty_goals'],
  ['freeKickGoals', 'free_kick_goals'], ['hatTricks', 'hat_tricks'], ['xg', 'xg'], ['xa', 'xa'],
] as const;
const ROW_COLS = ['player_slug', 'ord', 'season', 'team', 'team_type', 'competition_type', 'competition', 'apps', 'goals',
  ...OPTIONAL.map(([, c]) => c), 'reserve'];

type DbRow = Record<string, unknown>;

function rowToSeason(r: DbRow): SeasonRow {
  const s: Record<string, unknown> = {
    season: r.season, team: r.team, teamType: r.team_type, competitionType: r.competition_type,
    competition: r.competition, apps: Number(r.apps), goals: Number(r.goals),
  };
  for (const [k, c] of OPTIONAL) if (r[c] !== null && r[c] !== undefined) s[k] = Number(r[c]);
  if (r.reserve) s.reserve = true;
  return s as SeasonRow;
}

function rowToPlayer(r: DbRow, seasons: SeasonRow[]): Player {
  const ds = r.data_source as Player['dataSource'];
  const ext = r.external_ids as Record<string, string | number>;
  return {
    slug: r.slug as string,
    name: r.name as string,
    fullName: r.full_name as string,
    birthDate: r.birth_date as string,
    nationality: r.nationality as string,
    position: r.position as Player['position'],
    ...(r.foot ? { foot: r.foot as Player['foot'] } : {}),
    currentTeam: r.current_team as string,
    // jsonb không giữ thứ tự khóa → sắp xếp để file xuất ra luôn ổn định
    externalIds: Object.fromEntries(Object.entries(ext).sort(([a], [b]) => a.localeCompare(b))),
    dataSource: {
      type: ds.type,
      ...(ds.note !== undefined ? { note: ds.note } : {}),
      ...(ds.url !== undefined ? { url: ds.url } : {}),
      updatedAt: ds.updatedAt,
    },
    seasons,
  };
}

const PLAYER_COLS = `slug, name, full_name, birth_date::text as birth_date, nationality, position, foot, current_team,
  external_ids, data_source, status`;

// ---------- đọc ----------

export async function loadPlayer(db: Db, slug: string): Promise<Player | null> {
  const [p] = await db.query(`select ${PLAYER_COLS} from players where slug = $1`, [slug]);
  if (!p) return null;
  const rows = await db.query('select * from season_rows where player_slug = $1 order by ord', [slug]);
  return rowToPlayer(p, rows.map(rowToSeason));
}

export async function loadPlayers(db: Db): Promise<Player[]> {
  const ps = await db.query(`select ${PLAYER_COLS} from players order by slug`);
  const rows = await db.query('select * from season_rows order by player_slug, ord');
  const by = new Map<string, SeasonRow[]>();
  for (const r of rows) {
    const k = r.player_slug as string;
    if (!by.has(k)) by.set(k, []);
    by.get(k)!.push(rowToSeason(r));
  }
  return ps.map((p) => rowToPlayer(p, by.get(p.slug as string) ?? []));
}

export type PlayerStatus = 'active' | 'retired';

export interface PlayerIndexEntry { slug: string; status: PlayerStatus; externalIds: Record<string, string | number> }

/** Danh sách gọn (không kèm thống kê) — để trình nhập biết ai đã có, ai đã giải nghệ. */
export async function playerIndex(db: Db): Promise<PlayerIndexEntry[]> {
  return (await db.query<{ slug: string; status: PlayerStatus; external_ids: Record<string, string | number> }>(
    'select slug, status, external_ids from players order by slug',
  )).map((r) => ({ slug: r.slug, status: r.status, externalIds: r.external_ids }));
}

// ---------- ghi ----------

export interface Totals { club: [number, number]; national: [number, number]; rows: number }

export function totals(p: Player): Totals {
  const t: Totals = { club: [0, 0], national: [0, 0], rows: p.seasons.length };
  for (const r of p.seasons) {
    if (r.reserve || r.competitionType === 'club_friendly') continue;
    const k = r.teamType === 'club' ? 'club' : 'national';
    t[k][0] += r.apps;
    t[k][1] += r.goals;
  }
  return t;
}

/**
 * Đoán trạng thái: không có CLB hiện tại và mùa CLB gần nhất đã cũ hơn năm ngoái → đã giải nghệ.
 * Chỉ dùng khi thêm cầu thủ mới; sau đó trạng thái chỉ đổi khi gọi setStatus.
 */
export function inferStatus(p: Player, now = new Date()): PlayerStatus {
  if (p.currentTeam) return 'active';
  const last = Math.max(...p.seasons.filter((r) => r.teamType === 'club').map((r) => Number(r.season.slice(0, 4))));
  return last < now.getUTCFullYear() - 1 ? 'retired' : 'active';
}

export type SaveResult =
  | { action: 'unchanged' }
  | { action: 'insert'; after: Totals }
  | { action: 'update'; before: Totals; after: Totals };

/**
 * Thêm hoặc cập nhật một cầu thủ (thay toàn bộ các dòng mùa), trong một giao dịch.
 * Dữ liệu y hệt bản đang có → không ghi gì. Có thay đổi → ghi một dòng update_log.
 */
export async function savePlayer(db: Db, input: Player, opts: { source: string; status?: PlayerStatus }): Promise<SaveResult> {
  const p = playerSchema.parse(input);
  const before = await loadPlayer(db, p.slug);
  if (before && JSON.stringify(before) === JSON.stringify(normalize(p))) return { action: 'unchanged' };

  const after = totals(p);
  await db.transaction(async (tx) => {
    await tx.query(
      `insert into players (slug, name, full_name, birth_date, nationality, position, foot, current_team, external_ids, data_source, status)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9::text::jsonb, $10::text::jsonb, $11)
       on conflict (slug) do update set
         name = excluded.name, full_name = excluded.full_name, birth_date = excluded.birth_date,
         nationality = excluded.nationality, position = excluded.position, foot = excluded.foot,
         current_team = excluded.current_team, external_ids = excluded.external_ids,
         data_source = excluded.data_source, updated_at = now()`,
      [p.slug, p.name, p.fullName, p.birthDate, p.nationality, p.position, p.foot ?? null, p.currentTeam,
        JSON.stringify(p.externalIds), JSON.stringify(p.dataSource), opts.status ?? inferStatus(p)],
    );
    await tx.query('delete from season_rows where player_slug = $1', [p.slug]);
    // Chèn theo lô (giới hạn số tham số của Postgres là 65535)
    const per = ROW_COLS.length;
    for (let i = 0; i < p.seasons.length; i += 500) {
      const chunk = p.seasons.slice(i, i + 500);
      const values: unknown[] = [];
      const tuples = chunk.map((r, j) => {
        values.push(p.slug, i + j, r.season, r.team, r.teamType, r.competitionType, r.competition, r.apps, r.goals,
          ...OPTIONAL.map(([k]) => r[k] ?? null), r.reserve ?? false);
        return `(${ROW_COLS.map((_, c) => `$${j * per + c + 1}`).join(', ')})`;
      });
      await tx.query(`insert into season_rows (${ROW_COLS.join(', ')}) values ${tuples.join(', ')}`, values);
    }
    await tx.query(
      'insert into update_log (player_slug, source, action, summary) values ($1, $2, $3, $4::text::jsonb)',
      [p.slug, opts.source, before ? 'update' : 'insert', JSON.stringify(before ? { before: totals(before), after } : { after })],
    );
  });
  return before ? { action: 'update', before: totals(before), after } : { action: 'insert', after };
}

/** Đưa về đúng dạng loadPlayer trả ra, để so sánh "có gì đổi không". */
function normalize(p: Player): Player {
  return rowToPlayer(
    { slug: p.slug, name: p.name, full_name: p.fullName, birth_date: p.birthDate, nationality: p.nationality,
      position: p.position, foot: p.foot ?? null, current_team: p.currentTeam, external_ids: p.externalIds, data_source: p.dataSource },
    p.seasons.map((r) => rowToSeason({
      season: r.season, team: r.team, team_type: r.teamType, competition_type: r.competitionType, competition: r.competition,
      apps: r.apps, goals: r.goals, ...Object.fromEntries(OPTIONAL.map(([k, c]) => [c, r[k] ?? null])), reserve: r.reserve ?? false,
    })),
  );
}

export async function setStatus(db: Db, slug: string, status: PlayerStatus, source = 'manual'): Promise<boolean> {
  const [cur] = await db.query<{ status: PlayerStatus }>('select status from players where slug = $1', [slug]);
  if (!cur || cur.status === status) return false;
  await db.transaction(async (tx) => {
    await tx.query('update players set status = $2, updated_at = now() where slug = $1', [slug, status]);
    await tx.query('insert into update_log (player_slug, source, action, summary) values ($1, $2, $3, $4::text::jsonb)',
      [slug, source, 'status', JSON.stringify({ from: cur.status, to: status })]);
  });
  return true;
}

// ---------- phiên bản trang nguồn ----------

export interface Revision {
  page: string;
  slug: string | null;
  revisionId: number | null;
  /** Thời điểm trang nguồn được sửa lần cuối (vd. header Last-Modified) */
  revisionAt: string | null;
  /** Tên trang đích nếu trang bị chuyển hướng */
  resolvedTitle?: string | null;
}

export async function getRevisions(db: Db, source: string): Promise<Map<string, Revision>> {
  const rows = await db.query<{ page: string; player_slug: string | null; revision_id: string | number | null; revision_at: Date | string | null; resolved_title: string | null }>(
    'select page, player_slug, revision_id, revision_at, resolved_title from source_revisions where source = $1', [source]);
  return new Map(rows.map((r) => [r.page, {
    page: r.page, slug: r.player_slug,
    revisionId: r.revision_id === null ? null : Number(r.revision_id),
    revisionAt: r.revision_at === null ? null : new Date(r.revision_at).toISOString(),
    resolvedTitle: r.resolved_title,
  }]));
}

export async function setRevision(db: Db, source: string, rev: Revision): Promise<void> {
  await db.query(
    `insert into source_revisions (source, page, player_slug, revision_id, revision_at, resolved_title, checked_at)
     values ($1, $2, $3, $4, $5, $6, now())
     on conflict (source, page) do update set player_slug = excluded.player_slug, revision_id = excluded.revision_id,
       revision_at = excluded.revision_at, resolved_title = excluded.resolved_title, checked_at = now()`,
    [source, rev.page, rev.slug, rev.revisionId, rev.revisionAt, rev.resolvedTitle ?? null],
  );
}

/** Chỉ đánh dấu "đã hỏi nguồn lúc này" (nguồn không đổi). */
export async function touchRevision(db: Db, source: string, page: string): Promise<void> {
  await db.query('update source_revisions set checked_at = now() where source = $1 and page = $2', [source, page]);
}

// ---------- nhật ký ----------

export interface LogEntry { at: string; slug: string; source: string; action: string; summary: unknown }

export async function recentLog(db: Db, limit = 50): Promise<LogEntry[]> {
  return (await db.query<{ at: Date | string; player_slug: string; source: string; action: string; summary: unknown }>(
    'select at, player_slug, source, action, summary from update_log order by id desc limit $1', [limit],
  )).map((r) => ({ at: new Date(r.at).toISOString(), slug: r.player_slug, source: r.source, action: r.action, summary: r.summary }));
}
