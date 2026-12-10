import { z } from 'astro/zod';

/** Loại giải đấu — dùng để lọc ("chỉ giải VĐQG", "chỉ cúp châu lục"...). */
export const COMPETITION_TYPES = [
  'league',
  'domestic_cup',
  'league_cup',
  'super_cup',
  'continental',
  'club_world',
  'club_friendly',
  'intl_tournament',
  'intl_qualifier',
  'intl_friendly',
  /** Trận ĐTQG mà nguồn không tách chính thức / giao hữu (vd. bảng theo năm của Wikipedia). */
  'intl_mixed',
] as const;

export const competitionType = z.enum(COMPETITION_TYPES);

/** Mã vị trí — tên hiển thị nằm trong từ điển i18n (position.*). */
export const POSITIONS = ['GK', 'CB', 'FB', 'DM', 'CM', 'AM', 'W', 'FW', 'ST'] as const;

/**
 * Mã quốc gia/đội tuyển: ISO 3166-1 alpha-2 ("AR", "PT"), hoặc mã vùng cho các đội tuyển
 * không phải quốc gia ISO ("GB-ENG", "GB-SCT", "GB-WLS", "GB-NIR"). Tên hiển thị theo
 * ngôn ngữ do Intl.DisplayNames / từ điển lo — dữ liệu không chứa chữ của ngôn ngữ nào.
 */
export const countryCode = z.string().regex(/^[A-Z]{2}(-[A-Z]{3})?$/, 'mã quốc gia dạng "AR" hoặc "GB-ENG"');

/**
 * Một dòng = thống kê của 1 cầu thủ, trong 1 mùa, cho 1 đội, ở 1 giải.
 * season: "2019-2020" (mùa kiểu châu Âu) hoặc "2019" (mùa theo năm dương lịch / đội tuyển).
 */
export const seasonRow = z
  .object({
    season: z.string().regex(/^\d{4}(-\d{4})?$/, 'season phải là "YYYY" hoặc "YYYY-YYYY"'),
    team: z.string().min(1),
    teamType: z.enum(['club', 'national']),
    competitionType,
    competition: z.string().min(1),
    apps: z.number().int().nonnegative(),
    goals: z.number().int().nonnegative(),
    /**
     * Các trường dưới đây có thể THIẾU khi nguồn không cung cấp (vd. bảng sự nghiệp trên Wikipedia
     * chỉ có trận + bàn). Thiếu ≠ 0: mọi tổng có dòng thiếu sẽ thành null và hiển thị "—".
     */
    starts: z.number().int().nonnegative().optional(),
    minutes: z.number().int().nonnegative().optional(),
    assists: z.number().int().nonnegative().optional(),
    penaltyGoals: z.number().int().nonnegative().optional(),
    freeKickGoals: z.number().int().nonnegative().optional(),
    hatTricks: z.number().int().nonnegative().optional(),
    /** xG/xA không phải mùa nào cũng có (dữ liệu cũ) → để trống thay vì ghi 0. */
    xg: z.number().nonnegative().optional(),
    xa: z.number().nonnegative().optional(),
    /** Đội trẻ / đội B (vd. Barcelona B). Giữ trong dữ liệu nhưng mặc định không cộng vào tổng. */
    reserve: z.boolean().optional(),
  })
  .refine((r) => r.starts === undefined || r.starts <= r.apps, { message: 'starts không được lớn hơn apps' })
  .refine((r) => (r.penaltyGoals ?? 0) + (r.freeKickGoals ?? 0) <= r.goals, {
    message: 'penaltyGoals + freeKickGoals không được lớn hơn goals',
  })
  .refine((r) => r.competitionType.startsWith('intl') === (r.teamType === 'national'), {
    message: 'competitionType intl_* chỉ dành cho teamType "national"',
  })
  .refine((r) => r.teamType !== 'national' || countryCode.safeParse(r.team).success, {
    message: 'Với đội tuyển, team phải là mã quốc gia (ví dụ "AR")',
  });

const count = z.number().int().min(0);
/** Danh hiệu: tập thể (đội một, không tính á quân/đội trẻ) và vài giải cá nhân lớn. */
export const honours = z.object({
  /** Tổng danh hiệu tập thể */
  trophies: count,
  /** Vô địch quốc gia */
  league: count,
  /** Cúp CLB châu lục cao nhất (C1/Champions League, Libertadores…) */
  continental: count,
  worldCup: count,
  /** Euro, Copa América, CAN, Asian Cup, Gold Cup */
  intlMajor: count,
  ballonDor: count,
  /** FIFA World Player of the Year / The Best */
  worldBest: count,
  goldenShoe: count,
});
export type Honours = z.infer<typeof honours>;

export const player = z.object({
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  name: z.string(),
  fullName: z.string(),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** Ngày mất (nếu có) — để không hiển thị "tuổi" cho người đã qua đời. */
  deathDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  nationality: countryCode,
  position: z.enum(POSITIONS),
  foot: z.enum(['left', 'right', 'both']).optional(),
  /** Chiều cao (cm), từ infobox */
  heightCm: z.number().int().min(140).max(220).optional(),
  currentTeam: z.string(),
  /** Mã cầu thủ ở các nhà cung cấp dữ liệu, để luồng cập nhật tự động tìm đúng người. */
  externalIds: z.record(z.string(), z.union([z.string(), z.number()])).default({}),
  /** Danh hiệu (mục "Honours" của nguồn). Không có = nguồn không có mục này, KHÔNG phải 0 danh hiệu. */
  honours: honours.optional(),
  dataSource: z.object({
    /** demo = dữ liệu minh họa; manual = nhập tay đã kiểm chứng; import = nhập từ nguồn có giấy phép */
    type: z.enum(['demo', 'manual', 'import']),
    note: z.string().optional(),
    url: z.string().url().optional(),
    updatedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
  seasons: z.array(seasonRow).min(1),
});

/**
 * Một trận đấu của một cầu thủ, do luồng cập nhật hằng ngày nạp vào.
 * Được cộng dồn vào dòng mùa tương ứng (season, team, competitionType, competition).
 */
export const match = z
  .object({
    /** Mã trận duy nhất theo nhà cung cấp, ví dụ "demo:2026-12-06:leo-varela" */
    id: z.string().min(1),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    season: z.string().regex(/^\d{4}(-\d{4})?$/),
    team: z.string().min(1),
    teamType: z.enum(['club', 'national']),
    competitionType,
    competition: z.string().min(1),
    opponent: z.string().min(1),
    home: z.boolean(),
    started: z.boolean(),
    minutes: z.number().int().min(0).max(130),
    goals: z.number().int().nonnegative(),
    assists: z.number().int().nonnegative(),
    penaltyGoals: z.number().int().nonnegative().default(0),
    freeKickGoals: z.number().int().nonnegative().default(0),
    xg: z.number().nonnegative().optional(),
    xa: z.number().nonnegative().optional(),
  })
  .refine((m) => m.penaltyGoals + m.freeKickGoals <= m.goals, { message: 'penaltyGoals + freeKickGoals > goals' });

export const matchLog = z.object({
  player: z.string(),
  matches: z.array(match),
});

/** Trạng thái lần cập nhật gần nhất — hiển thị "Cập nhật lúc ..." trên trang. */
export const dataMeta = z.object({
  lastUpdated: z.string().datetime(),
  provider: z.string(),
  /** Ngày (UTC) mà dữ liệu đã được nạp đầy đủ tới — lần chạy sau bắt đầu từ ngày kế tiếp. */
  coveredUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export type Match = z.infer<typeof match>;
export type MatchLog = z.infer<typeof matchLog>;
export type DataMeta = z.infer<typeof dataMeta>;
export type Position = (typeof POSITIONS)[number];
export type CompetitionType = z.infer<typeof competitionType>;
export type SeasonRow = z.infer<typeof seasonRow>;
export type Player = z.infer<typeof player>;
