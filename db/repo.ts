/**
 * Đọc/ghi cầu thủ trong CSDL đã chuẩn hóa (db/migrations/0003_normalize.sql).
 * Bên ngoài vẫn làm việc với đối tượng Player như file JSON; lớp này lo tách ra bảng
 * (đội, giải, quốc gia, nguồn, mã ngoài) khi ghi và ghép lại khi đọc.
 * Mọi thứ ghi vào đều qua schema zod (src/lib/schema.ts) trước.
 */
import { honours as honoursSchema, player as playerSchema, seasonRow as seasonRowSchema, type Player, type SeasonRow } from '../src/lib/schema';
import type { Db } from './client';
import { overlay, type OverlayResult } from './overlay';

// ---------- chuyển đổi ----------

/** Cột tùy chọn: [tên trong JSON, tên cột]. Thứ tự = thứ tự khóa khi xuất JSON. */
const OPTIONAL = [
  ['starts', 'starts'], ['minutes', 'minutes'], ['assists', 'assists'], ['penaltyGoals', 'penalty_goals'],
  ['freeKickGoals', 'free_kick_goals'], ['hatTricks', 'hat_tricks'], ['xg', 'xg'], ['xa', 'xa'],
] as const;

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

interface PlayerHead {
  id: string | number; slug: string; name: string; full_name: string; birth_date: string; death_date?: string | null; nationality: string;
  position: string; foot: string | null; height_cm?: number | null; honours?: Player['honours'] | null; current_team: string | null; status: PlayerStatus;
  source_code: string; kind: Player['dataSource']['type']; note: string | null; url: string | null; as_of: string;
}

function toPlayer(h: PlayerHead, ext: Record<string, string | number>, seasons: SeasonRow[]): Player {
  return {
    slug: h.slug,
    name: h.name,
    fullName: h.full_name,
    birthDate: h.birth_date,
    ...(h.death_date ? { deathDate: h.death_date } : {}),
    nationality: h.nationality,
    position: h.position as Player['position'],
    ...(h.foot ? { foot: h.foot as Player['foot'] } : {}),
    ...(h.height_cm ? { heightCm: Number(h.height_cm) } : {}),
    currentTeam: h.current_team ?? '',
    externalIds: Object.fromEntries(Object.entries(ext).sort(([a], [b]) => a.localeCompare(b))),
    // jsonb tự xếp lại khóa: dựng lại theo thứ tự của schema để so sánh/xuất JSON ổn định
    ...(h.honours ? { honours: Object.fromEntries(honoursSchema.keyof().options.map((k) => [k, Number(h.honours![k])])) as NonNullable<Player['honours']> } : {}),
    dataSource: {
      type: h.kind,
      ...(h.note !== null ? { note: h.note } : {}),
      ...(h.url !== null ? { url: h.url } : {}),
      updatedAt: h.as_of,
    },
    seasons,
  };
}

/**
 * Nhà cung cấp của bộ số liệu (khóa source_code của các dòng thống kê).
 * Giữ giống câu CASE trong migration 0003.
 */
export function providerOf(p: Player): string {
  if (p.dataSource.url?.includes('wikipedia.org')) return 'wikipedia';
  if (p.externalIds.apiFootball !== undefined) return 'apiFootball';
  if (p.dataSource.type === 'demo') return 'demo';
  return 'manual';
}

// ---------- đọc ----------

const HEAD_SQL = `
  select p.id, p.slug, p.name, p.full_name, p.birth_date::text as birth_date, p.death_date::text as death_date, p.nationality, p.position, p.foot, p.height_cm, p.honours,
         t.name as current_team, p.status, ps.source_code, ps.kind, ps.note, ps.url, ps.as_of::text as as_of
  from players p
  join player_sources ps on ps.player_id = p.id
  left join teams t on t.id = p.current_team_id`;

/** Chỉ lấy dòng thống kê của NGUỒN CHÍNH của từng cầu thủ. */
const ROWS_SQL = `
  select r.* from player_season_rows r
  join player_sources ps on ps.player_id = r.player_id and ps.source_code = r.source_code`;

async function assemble(db: Db, heads: PlayerHead[], where: string, params: unknown[]): Promise<Player[]> {
  if (!heads.length) return [];
  const ext = await db.query<{ player_id: string | number; source_code: string; external_id: string; is_number: boolean }>(
    `select e.player_id, e.source_code, e.external_id, e.is_number from player_external_ids e
     join players p on p.id = e.player_id ${where}`, params);
  const rows = await db.query(`${ROWS_SQL} join players p on p.id = r.player_id ${where} order by r.player_id, r.sort_order`, params);
  const extBy = new Map<string, Record<string, string | number>>();
  for (const e of ext) {
    const k = String(e.player_id);
    if (!extBy.has(k)) extBy.set(k, {});
    extBy.get(k)![e.source_code] = e.is_number ? Number(e.external_id) : e.external_id;
  }
  const rowsBy = new Map<string, SeasonRow[]>();
  for (const r of rows) {
    const k = String(r.player_id);
    if (!rowsBy.has(k)) rowsBy.set(k, []);
    rowsBy.get(k)!.push(rowToSeason(r));
  }
  return heads.map((h) => toPlayer(h, extBy.get(String(h.id)) ?? {}, rowsBy.get(String(h.id)) ?? []));
}

export async function loadPlayer(db: Db, slug: string): Promise<Player | null> {
  const heads = await db.query<PlayerHead>(`${HEAD_SQL} where p.slug = $1`, [slug]);
  return (await assemble(db, heads, 'where p.slug = $1', [slug]))[0] ?? null;
}

export async function loadPlayers(db: Db): Promise<Player[]> {
  const heads = await db.query<PlayerHead>(`${HEAD_SQL} order by p.slug`);
  return assemble(db, heads, '', []);
}

export type PlayerStatus = 'active' | 'retired';

export interface PlayerIndexEntry { slug: string; status: PlayerStatus; externalIds: Record<string, string | number> }

/** Danh sách gọn (không kèm thống kê) — để trình nhập biết ai đã có, ai đã giải nghệ. */
export async function playerIndex(db: Db): Promise<PlayerIndexEntry[]> {
  const ps = await db.query<{ id: string | number; slug: string; status: PlayerStatus }>('select id, slug, status from players order by slug');
  const ext = await db.query<{ player_id: string | number; source_code: string; external_id: string; is_number: boolean }>(
    'select player_id, source_code, external_id, is_number from player_external_ids');
  return ps.map((p) => ({
    slug: p.slug, status: p.status,
    externalIds: Object.fromEntries(ext.filter((e) => String(e.player_id) === String(p.id))
      .map((e) => [e.source_code, e.is_number ? Number(e.external_id) : e.external_id])),
  }));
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
  if (p.deathDate) return 'retired';
  if (p.currentTeam) return 'active';
  const last = Math.max(...p.seasons.filter((r) => r.teamType === 'club').map((r) => Number(r.season.slice(0, 4))));
  return last < now.getUTCFullYear() - 1 ? 'retired' : 'active';
}

export type SaveResult =
  | { action: 'unchanged' }
  | { action: 'insert'; after: Totals }
  | { action: 'update'; before: Totals; after: Totals };

/** Tham số dạng mảng đối tượng → jsonb_to_recordset (chạy giống nhau trên PGlite và postgres.js). */
const J = (v: unknown) => JSON.stringify(v);

/**
 * Thêm hoặc cập nhật một cầu thủ, trong một giao dịch: tạo đội/giải/quốc gia/nguồn còn thiếu,
 * rồi thay bộ dòng thống kê của nguồn đó. Dữ liệu y hệt bản đang có → không ghi gì.
 * opts.source = tác vụ thực hiện (ghi vào nhật ký), không phải nguồn của số liệu.
 */
export async function savePlayer(db: Db, input: Player, opts: { source: string; status?: PlayerStatus }): Promise<SaveResult> {
  const parsed = playerSchema.parse(input);
  const provider = providerOf(parsed);
  // Số liệu bổ sung của nguồn phụ (kiến tạo, số phút…) luôn được ghép lại khi ghi, nên nguồn chính
  // nạp lại bản thiếu các trường đó cũng không làm mất chúng (và không thành "thay đổi" giả).
  const p = { ...parsed, seasons: (await applySupplements(db, parsed.slug, provider, parsed.seasons)).rows };
  const before = await loadPlayer(db, p.slug);
  if (before && JSON.stringify(before) === JSON.stringify(roundTrip(p))) return { action: 'unchanged' };

  const after = totals(p);

  await db.transaction(async (tx) => {
    await tx.query(`insert into sources (code, name) select x, x from jsonb_array_elements_text($1::text::jsonb) x on conflict do nothing`,
      [J([provider, ...Object.keys(p.externalIds)])]);
    const seasons = await ensureEntities(tx, p.nationality, p.seasons, p.currentTeam);

    // Cầu thủ
    const [{ id }] = await tx.query<{ id: string | number }>(
      `insert into players (slug, name, full_name, birth_date, nationality, position, foot, current_team_id, status, death_date, height_cm, honours)
       values ($1, $2, $3, $4, $5, $6, $7, (select id from teams where kind = 'club' and name = $8), $9, $10, $11, $12::text::jsonb)
       on conflict (slug) do update set
         name = excluded.name, full_name = excluded.full_name, birth_date = excluded.birth_date, death_date = excluded.death_date,
         height_cm = excluded.height_cm, honours = excluded.honours,
         nationality = excluded.nationality, position = excluded.position, foot = excluded.foot,
         current_team_id = excluded.current_team_id, updated_at = now()
       returning id`,
      [p.slug, p.name, p.fullName, p.birthDate, p.nationality, p.position, p.foot ?? null, p.currentTeam, opts.status ?? inferStatus(p), p.deathDate ?? null,
       p.heightCm ?? null, p.honours ? J(p.honours) : null]);

    await tx.query('delete from player_external_ids where player_id = $1', [id]);
    await tx.query(
      `insert into player_external_ids (player_id, source_code, external_id, is_number)
       select $1, x.key, x.value #>> '{}', jsonb_typeof(x.value) = 'number' from jsonb_each($2::text::jsonb) x`,
      [id, J(p.externalIds)]);

    await tx.query(
      `insert into player_sources (player_id, source_code, kind, note, url, as_of) values ($1, $2, $3, $4, $5, $6)
       on conflict (player_id) do update set source_code = excluded.source_code, kind = excluded.kind,
         note = excluded.note, url = excluded.url, as_of = excluded.as_of`,
      [id, provider, p.dataSource.type, p.dataSource.note ?? null, p.dataSource.url ?? null, p.dataSource.updatedAt]);

    await replaceRows(tx, p.slug, id, provider, seasons);

    await tx.query(
      `insert into change_log (player_id, actor, source_code, action, summary) values ($1, $2, $3, $4, $5::text::jsonb)`,
      [id, opts.source, provider, before ? 'update' : 'insert', J(before ? { before: totals(before), after } : { after })]);
  });
  return before ? { action: 'update', before: totals(before), after } : { action: 'insert', after };
}

type RowParam = ReturnType<typeof toRowParams>[number];

function toRowParams(rows: SeasonRow[]) {
  return rows.map((r, i) => {
    const [a, b] = r.season.split('-');
    return {
      ord: i, ss: Number(a), se: Number(b ?? a), kind: r.teamType, team: r.team, reserve: r.reserve ?? false,
      ctype: r.competitionType, comp: r.competition, apps: r.apps, goals: r.goals,
      ...Object.fromEntries(OPTIONAL.map(([k, c]) => [c, r[k] ?? null])),
    };
  });
}

/** Tạo quốc gia, đội, giải còn thiếu cho các dòng này. */
async function ensureEntities(tx: Db, nationality: string | null, rows: SeasonRow[], currentTeam?: string): Promise<RowParam[]> {
  const seasons = toRowParams(rows);
  const codes = [...new Set([...(nationality ? [nationality] : []), ...rows.filter((r) => r.teamType === 'national').map((r) => r.team)])];
  await tx.query(`insert into countries (code) select x from jsonb_array_elements_text($1::text::jsonb) x on conflict do nothing`, [J(codes)]);
  const teams = new Map<string, { kind: string; name: string; reserve: boolean }>();
  for (const s of seasons) {
    const k = `${s.kind}|${s.team}`;
    teams.set(k, { kind: s.kind, name: s.team, reserve: (teams.get(k)?.reserve ?? false) || s.reserve });
  }
  if (currentTeam && !teams.has(`club|${currentTeam}`)) teams.set(`club|${currentTeam}`, { kind: 'club', name: currentTeam, reserve: false });
  await tx.query(
    `insert into teams (kind, name, country_code, is_reserve)
     select x.kind, x.name, case when x.kind = 'national' then x.name end, x.reserve
     from jsonb_to_recordset($1::text::jsonb) as x(kind text, name text, reserve boolean)
     on conflict (kind, name) do nothing`,
    [J([...teams.values()])]);
  await tx.query(
    `insert into competitions (type, name)
     select distinct x.ctype, x.comp from jsonb_to_recordset($1::text::jsonb) as x(ctype text, comp text)
     on conflict (type, name) do nothing`,
    [J(seasons)]);
  return seasons;
}

/** Thay bộ dòng thống kê của một nguồn bằng một câu lệnh, nối khóa đội/giải ngay trong SQL. */
async function replaceRows(tx: Db, slug: string, id: string | number, source: string, seasons: RowParam[]) {
  await tx.query('delete from player_season_stats where player_id = $1 and source_code = $2', [id, source]);
  const inserted = await tx.query<{ id: string }>(
    `insert into player_season_stats (player_id, source_code, sort_order, season_start, season_end, team_id, competition_id,
       apps, goals, ${OPTIONAL.map(([, c]) => c).join(', ')})
     select $1, $2, x.ord, x.ss, x.se, t.id, c.id, x.apps, x.goals, ${OPTIONAL.map(([, c]) => `x.${c}`).join(', ')}
     from jsonb_to_recordset($3::text::jsonb) as x(ord int, ss smallint, se smallint, kind text, team text, ctype text, comp text,
       apps int, goals int, starts int, minutes int, assists int, penalty_goals int, free_kick_goals int, hat_tricks int,
       xg double precision, xa double precision)
     join teams t on t.kind = x.kind and t.name = x.team
     join competitions c on c.type = x.ctype and c.name = x.comp
     returning id`,
    [id, source, J(seasons)]);
  if (inserted.length !== seasons.length) throw new Error(`${slug}: chỉ ghi được ${inserted.length}/${seasons.length} dòng thống kê`);

  // Đội B/đội trẻ là thuộc tính của ĐỘI: dữ liệu nói khác với CSDL thì dừng, không âm thầm sửa
  const conflicts = await tx.query<{ name: string }>(
    `select distinct t.name from jsonb_to_recordset($1::text::jsonb) as x(kind text, team text, reserve boolean)
     join teams t on t.kind = x.kind and t.name = x.team where t.is_reserve <> x.reserve`, [J(seasons)]);
  if (conflicts.length) {
    throw new Error(`${slug}: đánh dấu đội B/đội trẻ khác với CSDL: ${conflicts.map((c) => c.name).join(', ')}`);
  }
}

// ---------- nguồn bổ sung ----------

/** Dòng của các nguồn PHỤ (khác nguồn chính) của một cầu thủ. */
export async function supplementRows(db: Db, slug: string, primary: string): Promise<SeasonRow[]> {
  const rows = await db.query(
    `select r.* from player_season_rows r join players p on p.id = r.player_id
     where p.slug = $1 and r.source_code <> $2 order by r.source_code, r.sort_order`, [slug, primary]);
  return rows.map(rowToSeason);
}

async function applySupplements(db: Db, slug: string, primary: string, rows: SeasonRow[]): Promise<OverlayResult> {
  return overlay(rows, await supplementRows(db, slug, primary));
}

/**
 * Lưu bộ dòng của một nguồn PHỤ cho cầu thủ đã có (vd. API-Football cho mùa 2022–2024), gắn mã cầu thủ
 * ở nguồn đó, rồi ghi lại cầu thủ để ghép các trường bổ sung vào dòng của nguồn chính.
 * Trả kết quả ghép (khớp / bỏ qua kèm lý do) để người chạy kiểm tra.
 */
export async function saveSupplement(
  db: Db, slug: string, source: string, rows: SeasonRow[], opts: { externalId?: string | number; actor: string },
): Promise<OverlayResult & { save: SaveResult }> {
  const cur = await loadPlayer(db, slug);
  if (!cur) throw new Error(`${slug}: chưa có trong CSDL`);
  const primary = providerOf(cur);
  if (primary === source) throw new Error(`${slug}: ${source} đang là nguồn chính, không thể là nguồn bổ sung`);
  for (const r of rows) seasonRowSchema.parse(r);
  const [{ id }] = await db.query<{ id: string | number }>('select id from players where slug = $1', [slug]);
  await db.transaction(async (tx) => {
    await tx.query(`insert into sources (code, name) values ($1, $1) on conflict do nothing`, [source]);
    await replaceRows(tx, slug, id, source, await ensureEntities(tx, null, rows));
  });
  const result = overlay(cur.seasons, rows);
  const externalIds = opts.externalId === undefined ? cur.externalIds : { ...cur.externalIds, [source]: opts.externalId };
  const save = await savePlayer(db, { ...cur, externalIds }, { source: opts.actor });
  return { ...result, save };
}

/** Đưa về đúng dạng loadPlayer trả ra, để so sánh "có gì đổi không". */
function roundTrip(p: Player): Player {
  return toPlayer(
    { id: 0, slug: p.slug, name: p.name, full_name: p.fullName, birth_date: p.birthDate, death_date: p.deathDate ?? null, nationality: p.nationality,
      position: p.position, foot: p.foot ?? null, height_cm: p.heightCm ?? null, honours: p.honours ?? null, current_team: p.currentTeam || null, status: 'active',
      source_code: providerOf(p), kind: p.dataSource.type, note: p.dataSource.note ?? null, url: p.dataSource.url ?? null,
      as_of: p.dataSource.updatedAt },
    p.externalIds,
    p.seasons.map((r) => rowToSeason({
      season: r.season, team: r.team, team_type: r.teamType, competition_type: r.competitionType, competition: r.competition,
      apps: r.apps, goals: r.goals, ...Object.fromEntries(OPTIONAL.map(([k, c]) => [c, r[k] ?? null])), reserve: r.reserve ?? false,
    })),
  );
}

export async function setStatus(db: Db, slug: string, status: PlayerStatus, source = 'manual'): Promise<boolean> {
  const [cur] = await db.query<{ id: string | number; status: PlayerStatus }>('select id, status from players where slug = $1', [slug]);
  if (!cur || cur.status === status) return false;
  await db.transaction(async (tx) => {
    await tx.query('update players set status = $2, updated_at = now() where id = $1', [cur.id, status]);
    await tx.query(`insert into change_log (player_id, actor, action, summary) values ($1, $2, 'status', $3::text::jsonb)`,
      [cur.id, source, J({ from: cur.status, to: status })]);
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
  const rows = await db.query<{ page: string; slug: string | null; revision_id: string | number | null; revision_at: Date | string | null; resolved_title: string | null }>(
    `select s.page, p.slug, s.revision_id, s.revision_at, s.resolved_title
     from source_pages s left join players p on p.id = s.player_id where s.source_code = $1`, [source]);
  return new Map(rows.map((r) => [r.page, {
    page: r.page, slug: r.slug,
    revisionId: r.revision_id === null ? null : Number(r.revision_id),
    revisionAt: r.revision_at === null ? null : new Date(r.revision_at).toISOString(),
    resolvedTitle: r.resolved_title,
  }]));
}

export async function setRevision(db: Db, source: string, rev: Revision): Promise<void> {
  await db.query(`insert into sources (code, name) values ($1, $1) on conflict do nothing`, [source]);
  await db.query(
    `insert into source_pages (source_code, page, player_id, revision_id, revision_at, resolved_title, checked_at)
     values ($1, $2, (select id from players where slug = $3), $4, $5, $6, now())
     on conflict (source_code, page) do update set player_id = excluded.player_id, revision_id = excluded.revision_id,
       revision_at = excluded.revision_at, resolved_title = excluded.resolved_title, checked_at = now()`,
    [source, rev.page, rev.slug, rev.revisionId, rev.revisionAt, rev.resolvedTitle ?? null],
  );
}

/** Chỉ đánh dấu "đã hỏi nguồn lúc này" (nguồn không đổi). */
export async function touchRevision(db: Db, source: string, page: string): Promise<void> {
  await db.query('update source_pages set checked_at = now() where source_code = $1 and page = $2', [source, page]);
}

// ---------- nhật ký ----------

export interface LogEntry { at: string; slug: string; source: string; action: string; summary: unknown }

export async function recentLog(db: Db, limit = 50): Promise<LogEntry[]> {
  return (await db.query<{ at: Date | string; slug: string; actor: string; action: string; summary: unknown }>(
    `select l.at, p.slug, l.actor, l.action, l.summary from change_log l join players p on p.id = l.player_id
     order by l.id desc limit $1`, [limit],
  )).map((r) => ({ at: new Date(r.at).toISOString(), slug: r.slug, source: r.actor, action: r.action, summary: r.summary }));
}
