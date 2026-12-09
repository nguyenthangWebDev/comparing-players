import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Player } from '../lib/schema';
import {
  DEFAULT_FILTER, aggregate, compareTotals, cumulativeGoalsByAge, currentAge, filterRows,
  sameAgeLimit, type CompetitionPreset, type Scope, type StatsFilter,
} from '../lib/stats';
import { filterFromParams, filterToParams } from '../lib/url-state';
import { useTranslations, type Lang } from '../i18n';
import { localeHref } from '../lib/paths';
import MetricRow from './MetricRow';
import CumulativeChart from './CumulativeChart';
import SeasonTable from './SeasonTable';

interface Props {
  /** a, b theo thứ tự URL chuẩn; bên hiển thị có thể bị đảo bởi ?swap=1 */
  a: Player;
  b: Player;
  /** Ngày build, để server và trình duyệt tính tuổi giống nhau khi hydrate */
  nowIso: string;
  lang: Lang;
}

const SCOPES: Scope[] = ['all', 'club', 'national'];
const PRESETS: CompetitionPreset[] = ['all', 'league', 'continental', 'cups', 'intl_tournament'];
const GROUPS = ['volume', 'efficiency', 'advanced'] as const;

export default function CompareView({ a, b, nowIso, lang }: Props) {
  const tr = useTranslations(lang);
  const { t } = tr;
  const now = useMemo(() => new Date(nowIso), [nowIso]);
  const [filter, setFilter] = useState<StatsFilter>(DEFAULT_FILTER);
  const [swapped, setSwapped] = useState(false);
  const [copied, setCopied] = useState(false);

  // Đọc trạng thái từ URL sau khi hydrate (HTML tĩnh luôn là góc nhìn mặc định → tốt cho SEO).
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    setFilter(filterFromParams(params));
    setSwapped(params.get('swap') === '1');
  }, []);

  const update = (patch: Partial<StatsFilter>) => {
    const next = { ...filter, ...patch };
    setFilter(next);
    const params = filterToParams(next, new URLSearchParams(location.search));
    const qs = params.toString();
    history.replaceState(null, '', location.pathname + (qs ? `?${qs}` : ''));
  };

  const [left, right] = swapped ? [b, a] : [a, b];
  const ageLimit = sameAgeLimit(left, right, now);

  const leftRows = filterRows(left, filter);
  const rightRows = filterRows(right, filter);
  const comparison = compareTotals(aggregate(leftRows), aggregate(rightRows));
  const decided = comparison.filter((c) => c.winner === 'a' || c.winner === 'b');
  const winsA = decided.filter((c) => c.winner === 'a').length;
  const winsB = decided.filter((c) => c.winner === 'b').length;

  return (
    <div class="compare stack">
      <section class="heads" aria-label={t('compare.players')}>
        {[left, right].map((p, i) => (
          <a class={`card head head-${i ? 'b' : 'a'}`} href={localeHref(lang, `/players/${p.slug}/`)} key={p.slug}>
            <span class="head-name"><span class={`dot dot-${i ? 'b' : 'a'}`} aria-hidden="true" /> {p.name}</span>
            <span class="muted small">
              {t('unit.age', { n: currentAge(p, now) })} · {tr.position(p.position)} · {p.currentTeam} · {tr.country(p.nationality)}
            </span>
            <span class="head-wins small">{t('compare.wins', { n: i ? winsB : winsA, total: decided.length })}</span>
          </a>
        ))}
        <button
          type="button" class="btn swap" title={t('search.swap')} aria-label={t('search.swap')}
          onClick={() => {
            const params = new URLSearchParams(location.search);
            if (swapped) params.delete('swap'); else params.set('swap', '1');
            const qs = params.toString();
            history.replaceState(null, '', location.pathname + (qs ? `?${qs}` : ''));
            setSwapped(!swapped);
          }}
        >⇄</button>
      </section>

      <section class="filters card" aria-label={t('filter.group')}>
        <div class="seg" role="group" aria-label={t('filter.scope')}>
          {SCOPES.map((s) => (
            <button type="button" key={s} class="btn" aria-pressed={filter.scope === s} onClick={() => update({ scope: s, competition: 'all' })}>
              {t(`filter.scope.${s}`)}
            </button>
          ))}
        </div>
        <label class="small">
          <span class="sr-only">{t('filter.competition')}</span>
          <select value={filter.competition} onChange={(e) => update({ competition: (e.target as HTMLSelectElement).value as CompetitionPreset })}>
            {PRESETS.map((c) => <option key={c} value={c}>{t(`filter.comp.${c}`)}</option>)}
          </select>
        </label>
        <label class="small check">
          <input type="checkbox" checked={filter.includeFriendlies} onChange={(e) => update({ includeFriendlies: (e.target as HTMLInputElement).checked })} />
          {t('filter.friendlies')}
        </label>
        <button
          type="button" class="btn" aria-pressed={filter.maxAge !== null}
          title={t('filter.sameAge.hint', { age: ageLimit })}
          onClick={() => update({ maxAge: filter.maxAge === null ? ageLimit : null })}
        >
          {t('filter.sameAge')} (≤ {ageLimit})
        </button>
        <span class="spacer" />
        <button type="button" class="btn" onClick={() => update(DEFAULT_FILTER)}>{t('filter.reset')}</button>
        <button
          type="button" class="btn"
          onClick={async () => {
            try { await navigator.clipboard.writeText(location.href); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch {}
          }}
        >{copied ? t('share.copied') : t('share.copy')}</button>
        {filter.maxAge !== null && <p class="muted small hint">{t('filter.sameAge.hint', { age: filter.maxAge })}</p>}
      </section>

      <section class="card" aria-labelledby="h-summary">
        <h2 id="h-summary">{t('compare.summary')}</h2>
        {leftRows.length + rightRows.length === 0 ? (
          <p class="muted">{t('compare.empty')}</p>
        ) : (
          GROUPS.map((g) => (
            <div class="metric-group" key={g}>
              <h3 class="muted small group-title">{t(`group.${g}`)}</h3>
              {comparison.filter((c) => c.metric.group === g).map((c) => <MetricRow c={c} tr={tr} key={c.metric.key} />)}
            </div>
          ))
        )}
      </section>

      <section class="card" aria-labelledby="h-chart">
        <h2 id="h-chart">{t('compare.chart')}</h2>
        <p class="muted small">{t('compare.chart.desc')}</p>
        <CumulativeChart
          series={[
            { name: left.name, side: 'a', points: cumulativeGoalsByAge(left, leftRows, now) },
            { name: right.name, side: 'b', points: cumulativeGoalsByAge(right, rightRows, now) },
          ]}
          lang={lang}
        />
      </section>

      <section class="card" aria-labelledby="h-seasons">
        <h2 id="h-seasons">{t('compare.seasons')}</h2>
        <div class="season-tables">
          <SeasonTable player={left} rows={leftRows} side="a" lang={lang} />
          <SeasonTable player={right} rows={rightRows} side="b" lang={lang} />
        </div>
      </section>

      <style>{`
        .heads { display:grid; grid-template-columns: 1fr 1fr; gap:12px; position:relative; }
        .head { display:flex; flex-direction:column; gap:4px; text-decoration:none; }
        .head-b { text-align:right; align-items:flex-end; }
        .head-name { font-size: clamp(1.1rem, 3vw, 1.6rem); font-weight: 800; display:flex; align-items:center; gap:8px; }
        .head-wins { color: var(--text-secondary); }
        .heads .swap { position:absolute; left:50%; top:50%; transform:translate(-50%,-50%); border-radius:50%; width:40px; height:40px; justify-content:center; background: var(--surface-1); }
        .filters { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
        .filters .seg { display:flex; }
        .filters .seg .btn { border-radius:0; margin-left:-1px; }
        .filters .seg .btn:first-child { border-radius:8px 0 0 8px; margin-left:0; }
        .filters .seg .btn:last-child { border-radius:0 8px 8px 0; }
        .filters .btn[aria-pressed='true'] { background: var(--accent); color: var(--bg); border-color: var(--accent); }
        .filters .check { display:flex; gap:6px; align-items:center; }
        .filters .spacer { flex:1; }
        .filters .hint { flex-basis:100%; margin:0; }
        .group-title { text-transform: uppercase; letter-spacing:.06em; margin: 16px 0 4px; }
        .season-tables { display:grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 440px), 1fr)); gap:16px; }
        @media (max-width: 720px) {
          .season-tables { grid-template-columns: 1fr; }
          .heads .swap { top: auto; bottom: -20px; }
        }
      `}</style>
    </div>
  );
}
