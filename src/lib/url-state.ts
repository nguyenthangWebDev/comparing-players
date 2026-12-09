/** Đồng bộ bộ lọc ↔ query string để mọi góc nhìn đều chia sẻ được bằng link. */
import { DEFAULT_FILTER, type CompetitionPreset, type Scope, type StatsFilter } from './stats';

const SCOPES: Scope[] = ['all', 'club', 'national'];
const PRESETS: CompetitionPreset[] = ['all', 'league', 'continental', 'cups', 'intl_tournament'];

export function filterFromParams(params: URLSearchParams): StatsFilter {
  const scope = params.get('scope') as Scope;
  const comp = params.get('comp') as CompetitionPreset;
  const age = Number(params.get('age'));
  return {
    scope: SCOPES.includes(scope) ? scope : DEFAULT_FILTER.scope,
    competition: PRESETS.includes(comp) ? comp : DEFAULT_FILTER.competition,
    // "0" = chỉ trận chính thức; thiếu hoặc "1" (link cũ) = theo mặc định / có giao hữu ĐTQG
    includeFriendlies: params.get('friendlies') === '0' ? false : params.get('friendlies') === '1' ? true : DEFAULT_FILTER.includeFriendlies,
    includeReserves: params.get('reserves') === '1',
    maxAge: Number.isInteger(age) && age >= 15 && age <= 50 ? age : null,
  };
}

/** Chỉ ghi những giá trị khác mặc định → URL ngắn gọn. */
export function filterToParams(f: StatsFilter, base = new URLSearchParams()): URLSearchParams {
  const p = new URLSearchParams(base);
  const set = (k: string, v: string | null) => (v === null ? p.delete(k) : p.set(k, v));
  set('scope', f.scope === DEFAULT_FILTER.scope ? null : f.scope);
  set('comp', f.competition === DEFAULT_FILTER.competition ? null : f.competition);
  set('friendlies', f.includeFriendlies === DEFAULT_FILTER.includeFriendlies ? null : f.includeFriendlies ? '1' : '0');
  set('reserves', f.includeReserves ? '1' : null);
  set('age', f.maxAge === null ? null : String(f.maxAge));
  return p;
}
