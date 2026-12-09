import type { Player, SeasonRow } from '../lib/schema';
import { aggregate, bySeason, formatValue } from '../lib/stats';
import { t } from '../i18n';

/** Bảng theo mùa — cũng là "chế độ xem dạng bảng" cho người không đọc được biểu đồ. */
export default function SeasonTable({ player, rows, side }: { player: Player; rows: SeasonRow[]; side?: 'a' | 'b' }) {
  const seasons = bySeason(player, rows).reverse();
  const total = aggregate(rows);
  const f = (n: number) => formatValue(n, 'int');
  return (
    <div class="table-scroll">
      <table class="data num">
        <caption class="sr-only">{player.name} — {t('compare.seasons')}</caption>
        <thead>
          <tr>
            <th scope="col">{side && <span class={`dot dot-${side}`} aria-hidden="true" />} {t('table.season')}</th>
            <th scope="col" class="left">{t('table.team')}</th>
            <th scope="col">{t('table.age')}</th>
            <th scope="col">{t('table.apps')}</th>
            <th scope="col">{t('table.minutes')}</th>
            <th scope="col">{t('table.goals')}</th>
            <th scope="col">{t('table.assists')}</th>
          </tr>
        </thead>
        <tbody>
          {seasons.map((s) => (
            <tr key={s.season}>
              <td>{s.season}</td>
              <td class="left team" title={s.teams.join(', ')}>{s.teams.join(', ')}</td>
              <td>{Math.floor(s.ageAtStart)}</td>
              <td>{f(s.apps)}</td>
              <td>{f(s.minutes)}</td>
              <td>{f(s.goals)}</td>
              <td>{f(s.assists)}</td>
            </tr>
          ))}
        </tbody>
        {seasons.length > 0 && (
          <tfoot>
            <tr>
              <td>{t('table.total')}</td>
              <td class="left muted">{t('table.season').toLowerCase()}: {total.seasons}</td>
              <td />
              <td>{f(total.apps)}</td>
              <td>{f(total.minutes)}</td>
              <td>{f(total.goals)}</td>
              <td>{f(total.assists)}</td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
