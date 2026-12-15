/**
 * Client HTTP cho API-Football v3 (gọi thẳng api-sports.io, không qua RapidAPI).
 *
 * Gói miễn phí: 100 request/ngày, ~10 request/phút, chỉ các mùa 2022–2024.
 * Client này:
 *   - giãn cách request để không vượt giới hạn theo phút,
 *   - dừng khi chạm ngân sách request của lần chạy (mặc định 90) hoặc khi quota ngày còn ít,
 *   - nhớ kết quả trong bộ nhớ (hai cầu thủ cùng đội chỉ tốn một lần gọi),
 *   - tùy chọn lưu đĩa các phản hồi không đổi nữa (trận đã xong, mùa đã qua) để thử lại không tốn quota,
 *   - đổi lỗi "gói không có quyền xem mùa này" thành PlanError dễ hiểu.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const API_BASE = 'https://v3.football.api-sports.io';

export class ApiFootballError extends Error {}
/** Gói hiện tại không được xem mùa/tham số này (vd. gói Free hỏi mùa hiện tại). */
export class PlanError extends ApiFootballError {}
/** Hết ngân sách request của lần chạy hoặc hết quota ngày. */
export class QuotaError extends ApiFootballError {}
/** Key sai, hoặc tài khoản bị khóa: gọi tiếp cũng vô ích → dừng cả lần chạy. */
export class AccountError extends ApiFootballError {}

export interface ClientOptions {
  key: string;
  /** Số request tối đa cho một lần chạy. */
  maxRequests?: number;
  /** Chừa lại bấy nhiêu request trong quota ngày (cho việc khác/chạy tay). Mặc định 0. */
  reserve?: number;
  /** Khoảng cách tối thiểu giữa hai request (ms). Free: 10/phút → ~6,5 s. */
  minIntervalMs?: number;
  /** Thư mục lưu đĩa các phản hồi gọi với `{ cache: true }`. Bỏ trống = không lưu. */
  cacheDir?: string;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  log?: (msg: string) => void;
}

type Params = Record<string, string | number | undefined>;

export class ApiFootballClient {
  readonly maxRequests: number;
  requests = 0;
  /** Quota ngày còn lại theo header gần nhất (null nếu chưa biết). */
  dailyRemaining: number | null = null;
  private last = 0;
  private memo = new Map<string, Promise<any[]>>();
  private opts: Required<Omit<ClientOptions, 'cacheDir'>> & { cacheDir?: string };

  constructor(opts: ClientOptions) {
    if (!opts.key) throw new ApiFootballError('Thiếu API key (biến môi trường API_FOOTBALL_KEY).');
    this.opts = {
      maxRequests: 90,
      reserve: 0,
      minIntervalMs: 6500,
      fetch: globalThis.fetch.bind(globalThis),
      sleep: (ms: number) => new Promise((r) => setTimeout(r, ms)),
      log: () => {},
      // Bỏ khóa undefined (vd. biến môi trường không đặt) để không đè mất giá trị mặc định
      ...Object.fromEntries(Object.entries(opts).filter(([, v]) => v !== undefined)),
    } as unknown as typeof this.opts;
    this.maxRequests = this.opts.maxRequests;
  }

  static fromEnv(overrides: Partial<ClientOptions> = {}): ApiFootballClient {
    // Chạy trên máy: cho phép đặt key trong file .env (đã nằm trong .gitignore).
    if (!process.env.API_FOOTBALL_KEY && existsSync('.env')) process.loadEnvFile('.env');
    const env = process.env;
    return new ApiFootballClient({
      key: env.API_FOOTBALL_KEY ?? '',
      maxRequests: env.API_FOOTBALL_MAX_REQUESTS ? Number(env.API_FOOTBALL_MAX_REQUESTS) : undefined,
      reserve: env.API_FOOTBALL_RESERVE ? Number(env.API_FOOTBALL_RESERVE) : undefined,
      minIntervalMs: env.API_FOOTBALL_MIN_INTERVAL_MS ? Number(env.API_FOOTBALL_MIN_INTERVAL_MS) : undefined,
      cacheDir: env.API_FOOTBALL_CACHE_DIR ?? 'pipeline/.cache/api-football',
      log: (m) => console.log(m),
      ...overrides,
    });
  }

  static url(path: string, params: Params = {}): string {
    const q = Object.entries(params)
      .filter(([, v]) => v !== undefined && v !== '')
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
      .join('&');
    return `${API_BASE}${path}${q ? '?' + q : ''}`;
  }

  /** GET, trả về mảng `response`. Tự lật trang nếu API báo nhiều trang. */
  get(path: string, params: Params = {}, { cache = false, maxPages = Infinity } = {}): Promise<any[]> {
    const url = ApiFootballClient.url(path, params);
    let p = this.memo.get(url);
    if (!p) {
      p = this.load(url, cache, maxPages);
      this.memo.set(url, p);
      p.catch(() => this.memo.delete(url));
    }
    return p;
  }

  private cacheFile(url: string) {
    return this.opts.cacheDir ? join(this.opts.cacheDir, createHash('sha1').update(url).digest('hex') + '.json') : null;
  }

  private async load(url: string, cache: boolean, maxPages: number): Promise<any[]> {
    const file = cache ? this.cacheFile(url) : null;
    if (file && existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')).response;

    const first = await this.request(url);
    let all: any[] = first.response ?? [];
    // maxPages: chặn các tìm kiếm quá rộng (vd. tên phổ biến ra hàng chục trang) tốn quota
    const total = Math.min(Number(first.paging?.total ?? 1), maxPages);
    for (let page = 2; page <= total; page++) {
      const next = await this.request(`${url}${url.includes('?') ? '&' : '?'}page=${page}`);
      all = all.concat(next.response ?? []);
    }
    if (file) {
      mkdirSync(this.opts.cacheDir!, { recursive: true });
      writeFileSync(file, JSON.stringify({ url, response: all }));
    }
    return all;
  }

  private async request(url: string): Promise<any> {
    if (this.requests >= this.maxRequests) {
      throw new QuotaError(`Đã dùng hết ngân sách ${this.maxRequests} request cho lần chạy này (API_FOOTBALL_MAX_REQUESTS).`);
    }
    if (this.dailyRemaining !== null && this.dailyRemaining <= this.opts.reserve) {
      throw new QuotaError(this.opts.reserve
        ? `Quota ngày chỉ còn ${this.dailyRemaining} (chừa lại ${this.opts.reserve} theo API_FOOTBALL_RESERVE).`
        : 'Đã hết quota request trong ngày của gói API-Football.');
    }
    const wait = this.last + this.opts.minIntervalMs - Date.now();
    if (this.last && wait > 0) await this.opts.sleep(wait);
    this.last = Date.now();
    this.requests++;

    const res = await this.opts.fetch(url, { headers: { 'x-apisports-key': this.opts.key } });
    const remaining = res.headers.get('x-ratelimit-requests-remaining');
    if (remaining !== null && remaining !== '') this.dailyRemaining = Number(remaining);
    this.opts.log(`  ↳ API ${url.replace(API_BASE, '')} (${this.requests}/${this.maxRequests}${this.dailyRemaining !== null ? `, còn ${this.dailyRemaining} hôm nay` : ''})`);

    if (res.status === 429) throw new QuotaError('API-Football trả 429 — vượt giới hạn request.');
    if (res.status === 401 || res.status === 403) throw new AccountError(`API-Football ${res.status}: key sai hoặc bị khóa.`);
    if (!res.ok) throw new ApiFootballError(`API-Football ${res.status} ${url}`);
    const body = await res.json();
    throwOnApiErrors(body.errors);
    return body;
  }
}

/** API báo lỗi trong trường `errors` (object hoặc mảng) kèm HTTP 200. */
export function throwOnApiErrors(errors: unknown): void {
  const list = Array.isArray(errors) ? errors.map(String) : errors && typeof errors === 'object' ? Object.entries(errors).map(([k, v]) => `${k}: ${v}`) : [];
  if (!list.length) return;
  const msg = list.join('; ');
  if (/plan|subscription|access to this season/i.test(msg)) throw new PlanError(msg);
  if (/suspended/i.test(msg)) throw new AccountError(`Tài khoản API-Football đang bị khóa — mở dashboard.api-football.com để xem lý do (${msg})`);
  if (/token|key/i.test(msg)) throw new AccountError(`Key không hợp lệ — ${msg}`);
  if (/rate ?limit|requests? limit|too many/i.test(msg)) throw new QuotaError(msg);
  throw new ApiFootballError(msg);
}
