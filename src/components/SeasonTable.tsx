import { useState } from 'preact/hooks';
import type { Player, SeasonRow } from '../lib/schema';
import { aggregate } from '../lib/stats';
import { byAge, seasonBreakdown, type BreakdownKey, type BreakdownScope, type BreakdownSeason, type Cell } from '../lib/season-breakdown';
import { useTranslations, type Lang } from '../i18n';

type SortKey = 'season' | 'total' | BreakdownKey;
const SCOPES: BreakdownScope[] = ['club', 'national'];

/**
 * Bảng theo mùa, tách CLB / Đội tuyển thành 2 tab (mùa giải và năm dương lịch không xen kẽ nhau),
 * mỗi mùa chia cột theo nhóm giải: VĐQG · Cúp · Châu lục (ĐTQG: Chính thức · Giao hữu).
 * Một tab và một cách sắp xếp dùng chung cho mọi bảng bên trong (trang so sánh có 2 bảng cạnh nhau).
 */
export default function SeasonTabs({ items, lang }: {
  items: { player: Player; rows: SeasonRow[]; side?: 'a' | 'b' }[]; lang: Lang;
}) {
  const { t } = useTranslations(lang);
  const [tab, setTab] = useState<BreakdownScope>('club');
  const [sort, setSort] = useState<SortKey>('season');
  const [view, setView] = useState<'season' | 'age'>('season');
  const pair = items.length === 2;
  const available = SCOPES.filter((s) => items.some((it) => it.rows.some((r) => r.teamType === s)));
  const scope = available.includes(tab) ? tab : available[0] ?? 'club';
  return (
    <div class="col">
      <div class="row between wrap-row gap-sm season-bar">
        {available.length > 1 ? (
          <div class="seg" role="group" aria-label={t('filter.scope')}>
            {available.map((s) => (
              <button type="button" key={s} aria-pressed={scope === s} onClick={() => { setTab(s); setSort('season'); }}>
                {t(`filter.scope.${s}`)}
              </button>
            ))}
          </div>
        ) : <span class="t-label-md">{available[0] && t(`filter.scope.${available[0]}`)}</span>}
        {pair && (
          <div class="seg" role="group" aria-label={t('season.view')}>
            {(['season', 'age'] as const).map((v) => (
              <button type="button" key={v} aria-pressed={view === v} onClick={() => setView(v)}>{t(`season.view.${v}`)}</button>
            ))}
          </div>
        )}
        <span class="t-body-sm muted season-legend">{t(pair && view === 'age' ? 'season.age.legend' : 'season.legend')}</span>
      </div>
      {pair && view === 'age' ? (
        <AgeTable items={items} scope={scope} lang={lang} />
      ) : (
        <div class={items.length > 1 ? 'bento bento-md-2' : ''} style={{ gap: 0 }}>
          {items.map((it) => (
            <SeasonTable key={it.player.slug} {...it} scope={scope} sort={sort} onSort={setSort} lang={lang} />
          ))}
        </div>
      )}
    </div>
  );
}

function SeasonTable({ player, rows, side, lang, scope, sort, onSort }: {
  player: Player; rows: SeasonRow[]; side?: 'a' | 'b'; lang: Lang;
  scope: BreakdownScope; sort: SortKey; onSort: (k: SortKey) => void;
}) {
  const tr = useTranslations(lang);
  const { t } = tr;
  const scoped = rows.filter((r) => r.teamType === scope);
  const bd = seasonBreakdown(player, scoped, scope);
  // 1 nhóm duy nhất (vd. ĐTQG theo năm của Wikipedia) thì cột "Tổng" là đủ
  const cols = bd.cols.length > 1 ? bd.cols : [];
  const total = aggregate(scoped);
  const showMin = bd.seasons.some((s) => s.minutes !== null);
  const showAst = bd.seasons.some((s) => s.assists !== null);
  const val = (s: BreakdownSeason, k: SortKey) => (k === 'total' ? s.goals : k === 'season' ? 0 : s.by[k]?.goals ?? -1);
  const seasons = sort === 'season'
    ? [...bd.seasons].reverse()
    : [...bd.seasons].sort((x, y) => val(y, sort) - val(x, sort) || y.season.localeCompare(x.season));
  const teamName = (team: string) => (scope === 'national' ? tr.country(team) : team);
  const f = (n: number | null) => (n === null ? '—' : tr.num(n));
  const cell = (c: Cell | undefined, strong = false) => c
    ? <><span class={strong ? `fw-600 ${side ? `c-${side}` : ''}` : 'fw-500'}>{tr.num(c.goals)}</span> <span class="ga-apps">({tr.num(c.apps)})</span></>
    : <span class="muted">–</span>;
  const head = (k: SortKey, label: string) => (
    <th scope="col" class="r" aria-sort={sort === k ? 'descending' : undefined}>
      <button type="button" class={`th-sort ${sort === k ? 'on' : ''}`} onClick={() => onSort(k)}>{label}{sort === k ? ' ↓' : ''}</button>
    </th>
  );
  const colCount = 4 + cols.length + (showAst ? 1 : 0) + (showMin ? 1 : 0);
  return (
    <div class="col" style={{ minWidth: 0 }}>
      {side && (
        <div class="row gap-sm t-label-md" style={{ padding: '12px 24px 4px' }}>
          <span class={`dot dot-${side}`} aria-hidden="true" /> {player.name}
        </div>
      )}
      <div class="table-scroll">
        <table class="tbl tbl-sticky tbl-seasons">
          <caption class="sr-only">{player.name} — {t('compare.seasons')} · {t(`filter.scope.${scope}`)}</caption>
          <thead>
            <tr>
              <th scope="col" aria-sort={sort === 'season' ? 'descending' : undefined}>
                <button type="button" class={`th-sort ${sort === 'season' ? 'on' : ''}`} onClick={() => onSort('season')}>{t('table.season')}{sort === 'season' ? ' ↓' : ''}</button>
              </th>
              <th scope="col">{t('table.team')}</th>
              <th scope="col" class="r">{t('table.age')}</th>
              {cols.map((k) => head(k, t(`season.col.${k}`)))}
              {head('total', t('table.total'))}
              {showAst && <th scope="col" class="r">{t('table.assists')}</th>}
              {showMin && <th scope="col" class="r">{t('table.minutes')}</th>}
            </tr>
          </thead>
          <tbody>
            {seasons.length === 0 && <tr><td colSpan={colCount} class="muted">{t('compare.empty')}</td></tr>}
            {seasons.map((s) => {
              const teams = s.teams.map(teamName).join(', ');
              return (
                <tr key={s.season}>
                  <td class="muted">{s.season}</td>
                  <td class="team fw-500" title={teams}>{teams}</td>
                  <td class="r muted">{Math.floor(s.ageAtStart)}</td>
                  {cols.map((k) => <td class="r" key={k}>{cell(s.by[k])}</td>)}
                  <td class="r">{cell(s, true)}</td>
                  {showAst && <td class="r">{f(s.assists)}</td>}
                  {showMin && <td class="r muted">{f(s.minutes)}</td>}
                </tr>
              );
            })}
          </tbody>
          {seasons.length > 0 && (
            <tfoot>
              <tr>
                <td>{t('table.total')}</td>
                <td class="muted">{t('table.seasonsCount', { n: total.seasons })}</td>
                <td />
                {cols.map((k) => <td class="r" key={k}>{cell(bd.totals[k])}</td>)}
                <td class="r">{cell(total)}</td>
                {showAst && <td class="r">{f(total.assists)}</td>}
                {showMin && <td class="r">{f(total.minutes)}</td>}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}

/**
 * Đối chiếu theo tuổi: mỗi dòng một độ tuổi, hai cầu thủ hai bên (A | Tuổi | B).
 * Bên ghi nhiều bàn hơn ở tuổi đó được tô màu; chỉ 3 cột nên điện thoại không phải cuộn ngang.
 */
function AgeTable({ items, scope, lang }: {
  items: { player: Player; rows: SeasonRow[]; side?: 'a' | 'b' }[]; scope: BreakdownScope; lang: Lang;
}) {
  const tr = useTranslations(lang);
  const { t } = tr;
  const [L, R] = items;
  const ml = byAge(L.player, L.rows.filter((r) => r.teamType === scope));
  const mr = byAge(R.player, R.rows.filter((r) => r.teamType === scope));
  const ages = [...new Set([...ml.keys(), ...mr.keys()])].sort((x, y) => x - y);
  const team = (x: string) => (scope === 'national' ? tr.country(x) : x);
  let winsL = 0, winsR = 0, ties = 0, both = 0;
  const rows = ages.map((age) => {
    const l = ml.get(age), r = mr.get(age);
    let win: 'a' | 'b' | null = null;
    if (l && r) {
      both++;
      if (l.goals > r.goals) { win = 'a'; winsL++; } else if (r.goals > l.goals) { win = 'b'; winsR++; } else ties++;
    }
    return { age, l, r, win };
  });
  const side = (x: ReturnType<typeof ml.get>, s: 'a' | 'b', win: 'a' | 'b' | null) => x ? (
    <div class="age-side">
      <span class="num"><span class={win === s ? `fw-700 c-${s}` : win ? 'muted fw-500' : 'fw-600'}>{tr.num(x.goals)}</span> <span class="ga-apps">({tr.num(x.apps)})</span></span>
      <span class="age-team" title={`${x.teams.map(team).join(', ')} · ${x.seasons.join(', ')}`}>{x.teams.map(team).join(', ')}</span>
    </div>
  ) : <span class="muted">–</span>;
  const lead = winsL === winsR ? null : winsL > winsR ? { p: L.player, n: winsL } : { p: R.player, n: winsR };
  return (
    <div class="col">
      <div class="table-scroll">
        <table class="tbl tbl-age">
          <caption class="sr-only">{t('season.view.age')} · {t(`filter.scope.${scope}`)}</caption>
          <thead>
            <tr>
              <th scope="col" class="r"><span class="row gap-xs" style={{ justifyContent: 'flex-end' }}><span class="dot dot-a" aria-hidden="true" />{L.player.name}</span></th>
              <th scope="col" class="c">{t('table.age')}</th>
              <th scope="col"><span class="row gap-xs"><span class="dot dot-b" aria-hidden="true" />{R.player.name}</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={3} class="muted">{t('compare.empty')}</td></tr>}
            {rows.map(({ age, l, r, win }) => (
              <tr key={age}>
                <td class="r">{side(l, 'a', win)}</td>
                <th scope="row" class="c age-col">{age}</th>
                <td>{side(r, 'b', win)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {both > 0 && (
        <p class="t-body-sm muted age-summary">
          {lead ? t('season.age.lead', { name: lead.p.name, n: lead.n, total: both }) : t('season.age.even', { total: both })}
          {ties > 0 && ` · ${t('season.age.ties', { n: ties })}`}
        </p>
      )}
    </div>
  );
}
