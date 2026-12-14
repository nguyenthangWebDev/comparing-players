import type { PlayerOption } from '../components/PlayerSearch';
import type { Player } from './schema';
import { DEFAULT_FILTER, aggregate, filterRows } from './stats';
import type { Translator } from '../i18n';
import { existsSync } from 'node:fs';
import { photoPath } from './photos';

/** Danh sách cầu thủ cho ô tìm kiếm (đã dịch sẵn vị trí, quốc tịch). */
export function playerOptions(players: Player[], tr: Translator): PlayerOption[] {
  return players.map((p) => {
    const tot = aggregate(filterRows(p, DEFAULT_FILTER));
    return {
      slug: p.slug, name: p.name, fullName: p.fullName, team: p.currentTeam,
      meta: `${tr.position(p.position)} · ${tr.country(p.nationality)}`,
      goals: tot.goals, heat: existsSync(`src/data/heatmaps/${p.slug}.json`), hasMinutes: tot.minutes !== null, hasAssists: tot.assists !== null, photo: photoPath(p.slug) ?? undefined,
    };
  });
}
