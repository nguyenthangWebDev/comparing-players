/** Tiện ích ngày dạng "YYYY-MM-DD", luôn theo UTC. */
export const toISODate = (d: Date) => d.toISOString().slice(0, 10);

export function addDays(iso: string, n: number): string {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return toISODate(d);
}

export function* eachDay(since: string, until: string): Generator<string> {
  for (let d = since; d <= until; d = addDays(d, 1)) yield d;
}

/** Nhãn mùa cho một ngày: mùa kiểu châu Âu đổi vào 1/8, mùa theo năm đổi vào 1/1. */
export function seasonFor(iso: string, format: 'split' | 'calendar'): string {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  if (format === 'calendar') return String(y);
  return m >= 8 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
}

export const seasonFormat = (season: string): 'split' | 'calendar' => (season.includes('-') ? 'split' : 'calendar');
