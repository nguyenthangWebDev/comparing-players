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
] as const;

export const competitionType = z.enum(COMPETITION_TYPES);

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
    starts: z.number().int().nonnegative(),
    minutes: z.number().int().nonnegative(),
    goals: z.number().int().nonnegative(),
    assists: z.number().int().nonnegative(),
    penaltyGoals: z.number().int().nonnegative().default(0),
    freeKickGoals: z.number().int().nonnegative().default(0),
    hatTricks: z.number().int().nonnegative().default(0),
    /** xG/xA không phải mùa nào cũng có (dữ liệu cũ) → để trống thay vì ghi 0. */
    xg: z.number().nonnegative().optional(),
    xa: z.number().nonnegative().optional(),
  })
  .refine((r) => r.starts <= r.apps, { message: 'starts không được lớn hơn apps' })
  .refine((r) => r.penaltyGoals + r.freeKickGoals <= r.goals, {
    message: 'penaltyGoals + freeKickGoals không được lớn hơn goals',
  })
  .refine((r) => r.competitionType.startsWith('intl') === (r.teamType === 'national'), {
    message: 'competitionType intl_* chỉ dành cho teamType "national"',
  });

export const player = z.object({
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  name: z.string(),
  fullName: z.string(),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  nationality: z.string(),
  position: z.string(),
  foot: z.enum(['left', 'right', 'both']).optional(),
  currentTeam: z.string(),
  dataSource: z.object({
    /** demo = dữ liệu minh họa; manual = nhập tay đã kiểm chứng; import = nhập từ nguồn có giấy phép */
    type: z.enum(['demo', 'manual', 'import']),
    note: z.string().optional(),
    url: z.string().url().optional(),
    updatedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
  seasons: z.array(seasonRow).min(1),
});

export type CompetitionType = z.infer<typeof competitionType>;
export type SeasonRow = z.infer<typeof seasonRow>;
export type Player = z.infer<typeof player>;
