/**
 * Thông tin hiển thị của giải (quốc gia, mùa giải). Khớp theo tên giải trong fixtures.json,
 * có tên gọi khác cho cả football-data.org lẫn API-Football. Giải không có trong bảng → không hiện quốc gia.
 */
export interface LeagueMeta {
  /** Mã ISO 3166 (hoặc GB-ENG… cho các xứ của Anh); 'EU' = giải liên châu Âu, không có cờ quốc gia. */
  cc: string;
  /** Giải đá theo năm dương lịch (mùa "2026"), khác mùa châu Âu "2026/2027". */
  calendarYear?: boolean;
}

const META: Record<string, LeagueMeta> = {
  'Premier League': { cc: 'GB-ENG' },
  Championship: { cc: 'GB-ENG' },
  'La Liga': { cc: 'ES' },
  'Primera Division': { cc: 'ES' },
  'Serie A': { cc: 'IT' },
  Bundesliga: { cc: 'DE' },
  'Ligue 1': { cc: 'FR' },
  Eredivisie: { cc: 'NL' },
  'Primeira Liga': { cc: 'PT' },
  'Campeonato Brasileiro Série A': { cc: 'BR', calendarYear: true },
  'Serie A (Brazil)': { cc: 'BR', calendarYear: true },
  MLS: { cc: 'US', calendarYear: true },
  'Major League Soccer': { cc: 'US', calendarYear: true },
  'Saudi Pro League': { cc: 'SA' },
  'UEFA Champions League': { cc: 'EU' },
  'UEFA Europa League': { cc: 'EU' },
  'UEFA Conference League': { cc: 'EU' },
  'FA Cup': { cc: 'GB-ENG' },
  'V.League 1': { cc: 'VN', calendarYear: false },
  'V.League 2': { cc: 'VN' },
  'Vietnamese National Cup': { cc: 'VN' },
  'Shopee Cup': { cc: 'VN' },
  'AFC Champions League Elite': { cc: 'AS' },
  'AFC Champions League Two': { cc: 'AS' },
  'FIFA U17 World Cup': { cc: 'WORLD', calendarYear: true },
};

/** Tên giải chuẩn dùng trong dữ liệu nhập tay / crawler (đúng chính tả, phân biệt hoa thường). */
export const CANONICAL_LEAGUES = [
  'Premier League', 'Championship', 'FA Cup', 'La Liga', 'Serie A', 'Bundesliga', 'Ligue 1', 'Eredivisie', 'Primeira Liga',
  'Campeonato Brasileiro Série A', 'MLS', 'Saudi Pro League', 'V.League 1', 'V.League 2', 'Vietnamese National Cup', 'Shopee Cup',
  'UEFA Champions League', 'UEFA Europa League', 'UEFA Conference League', 'AFC Champions League Elite', 'AFC Champions League Two',
  'FIFA U17 World Cup',
] as const;

/** Mã không phải quốc gia: giải liên châu lục, không có cờ. */
export const CONTINENTAL = new Set(['EU', 'AS', 'WORLD']);

export const leagueMeta = (name: string): LeagueMeta | null => META[name] ?? null;

/** Ảnh cờ tròn nhỏ (flagcdn.com, cờ là tài sản công cộng); mã dạng "GB-ENG" → "gb-eng". EU không có cờ. */
export const flagUrl = (cc: string): string | null =>
  cc === 'EU' || cc === 'AS' || cc === 'WORLD' ? null : `https://flagcdn.com/w40/${cc.toLowerCase()}.png`;

/** "2026/2027" cho mùa châu Âu (bắt đầu từ tháng 7), "2026" cho giải theo năm. `day` là YYYY-MM-DD. */
export function seasonLabel(name: string, day: string): string {
  const y = Number(day.slice(0, 4));
  const m = Number(day.slice(5, 7));
  if (leagueMeta(name)?.calendarYear) return String(y);
  const start = m >= 7 ? y : y - 1;
  return `${start}/${start + 1}`;
}
