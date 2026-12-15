/**
 * Kết nối CSDL. Có DATABASE_URL (Supabase, Neon, Postgres cài máy) → dùng Postgres thật.
 * Không có → PGlite: Postgres chạy ngay trong Node, lưu ở thư mục .data/pglite (không cần cài gì,
 * không cần tài khoản). Test dùng PGLITE_DIR=memory:// để mỗi lần chạy là một CSDL trống.
 */
export interface Db {
  readonly kind: 'pglite' | 'postgres';
  /** Một câu lệnh, tham số $1, $2… */
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Nhiều câu lệnh không tham số (migration). */
  exec(sql: string): Promise<void>;
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export async function openDb(opts: { url?: string; dir?: string } = {}): Promise<Db> {
  const url = opts.url ?? process.env.DATABASE_URL;
  if (url) return openPostgres(url);
  return openPglite(opts.dir ?? process.env.PGLITE_DIR ?? '.data/pglite');
}

async function openPglite(dir: string): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  if (!dir.startsWith('memory://')) (await import('node:fs')).mkdirSync(dir, { recursive: true });
  const pg = new PGlite(dir);
  type Q = Pick<typeof pg, 'query' | 'exec'>;
  const wrap = (q: Q, tx: boolean): Db => ({
    kind: 'pglite',
    query: async <T>(sql: string, params: unknown[] = []) => (await q.query<T>(sql, params)).rows,
    exec: async (sql: string) => { await q.exec(sql); },
    transaction: (fn) => (tx ? fn(wrap(q, true)) : pg.transaction((t) => fn(wrap(t, true)))),
    close: async () => { if (!tx) await pg.close(); },
  });
  return wrap(pg, false);
}

async function openPostgres(url: string): Promise<Db> {
  const { default: postgres } = await import('postgres');
  // prepare:false để chạy được qua connection pooler của Supabase (chế độ transaction)
  const sql = postgres(url, { max: 4, prepare: false, onnotice: () => {} });
  /** Phần chung của kết nối và giao dịch mà lớp này dùng tới. */
  type Runner = { unsafe: (text: string, params?: never[]) => PromiseLike<unknown> };
  const wrap = (s: Runner, tx: boolean): Db => ({
    kind: 'postgres',
    query: async <T>(text: string, params: unknown[] = []) => (await s.unsafe(text, params as never[])) as T[],
    exec: async (text: string) => { await s.unsafe(text); },
    transaction: async <T>(fn: (tx: Db) => Promise<T>) =>
      tx ? fn(wrap(s, true)) : ((await sql.begin((t) => fn(wrap(t as unknown as Runner, true)))) as T),
    close: async () => { if (!tx) await sql.end(); },
  });
  return wrap(sql as unknown as Runner, false);
}
