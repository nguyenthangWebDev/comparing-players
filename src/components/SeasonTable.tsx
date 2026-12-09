import type { Player, SeasonRow } from '../lib/schema';
import { aggregate, bySeason } from '../lib/stats';
import { useTranslations, type Lang } from '../i18n';

/** Bảng theo mùa — cũng là "chế độ xem dạng bảng" cho người không đọc được biểu đồ. */
export default function SeasonTable({ player, rows, side, lang }: { player: Player; rows: SeasonRow[]; side?: 'a' | 'b'; lang: Lang }) {
  const tr = useTranslations(lang);
  const { t } = tr;
  const seasons = bySeason(player, rows).reverse();
  const total = aggregate(rows);
  const f = (n: number | null) => (n === null ? '—' : tr.num(n));
  const teamName = (s: (typeof seasons)[number]) =>
    s.teams.map((team) => (rows.some((r) => r.team === team && r.teamType === 'national') ? tr.country(team) : team)).join(', ');
  return (
    <div class="col" style={{ minWidth: 0 }}>
      {side && (
        <div class="row gap-sm t-label-md" style={{ padding: '12px 24px 4px' }}>
          <span class={`dot dot-${side}`} aria-hidden="true" /> {player.name}
        </div>
      )}
      <div class="table-scroll">
        <table class="tbl">
          <caption class="sr-only">{player.name} — {t('compare.seasons')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('table.season')}</th>
              <th scope="col">{t('table.team')}</th>
              <th scope="col" class="r">{t('table.age')}</th>
              <th scope="col" class="r">{t('table.apps')}</th>
              <th scope="col" class="r">{t('table.minutes')}</th>
              <th scope="col" class="r">{t('table.goals')}</th>
              <th scope="col" class="r">{t('table.assists')}</th>
            </tr>
          </thead>
          <tbody>
            {seasons.length === 0 && (
              <tr><td colSpan={7} class="muted">{t('compare.empty')}</td></tr>
            )}
            {seasons.map((s) => (
              <tr key={s.season}>
                <td class="muted">{s.season}</td>
                <td class="team fw-500" title={teamName(s)}>{teamName(s)}</td>
                <td class="r muted">{Math.floor(s.ageAtStart)}</td>
                <td class="r">{f(s.apps)}</td>
                <td class="r muted">{f(s.minutes)}</td>
                <td class={`r fw-600 ${side ? `c-${side}` : ''}`}>{f(s.goals)}</td>
                <td class="r">{f(s.assists)}</td>
              </tr>
            ))}
          </tbody>
          {seasons.length > 0 && (
            <tfoot>
              <tr>
                <td>{t('table.total')}</td>
                <td class="muted">{t('table.seasonsCount', { n: total.seasons })}</td>
                <td />
                <td class="r">{f(total.apps)}</td>
                <td class="r">{f(total.minutes)}</td>
                <td class="r">{f(total.goals)}</td>
                <td class="r">{f(total.assists)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
