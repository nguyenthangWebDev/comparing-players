import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Player } from '../lib/schema';
import {
  DEFAULT_FILTER, aggregate, compareTotals, cumulativeGoalsByAge, currentAge, filterRows,
  formatValue, sameAgeLimit, type CompetitionPreset, type MetricComparison, type Scope, type StatsFilter,
} from '../lib/stats';
import { filterFromParams, filterToParams } from '../lib/url-state';
import { href } from '../lib/paths';
import { t } from '../i18n';
import CumulativeChart from './CumulativeChart';
import SeasonTable from './SeasonTable';

interface Props {
  /** a, b theo thứ tự URL chuẩn; bên hiển thị có thể bị đảo bởi ?swap=1 */
  a: Player;
  b: Player;
  /** Ngày build, để server và trình duyệt tính tuổi giống nhau khi hydrate */
  nowIso: string;
}

const SCOPES: Scope[] = ['all', 'club', 'national'];
const PRESETS: CompetitionPreset[] = ['all', 'league', 'continental', 'cups', 'intl_tournament'];
const GROUPS = ['volume', 'efficiency', 'advanced'] as const;

export default function CompareView({ a, b, nowIso }: Props) {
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
      <section class="heads" aria-label="Cầu thủ">
        {[left, right].map((p, i) => (
          <a class={`card head head-${i ? 'b' : 'a'}`} href={href(`/players/${p.slug}/`)} key={p.slug}>
            <span class="head-name"><span class={`dot dot-${i ? 'b' : 'a'}`} aria-hidden="true" /> {p.name}</span>
            <span class="muted small">
              {t('player.age', { age: currentAge(p, now) })} · {p.position} · {p.currentTeam} · {p.nationality}
            </span>
            <span class="head-wins small">{t('compare.wins', { n: i ? winsB : winsA, total: decided.length })}</span>
          </a>
        ))}
        <button
          type="button" class="btn swap" title={t('picker.swap')} aria-label={t('picker.swap')}
          onClick={() => {
            const params = new URLSearchParams(location.search);
            if (swapped) params.delete('swap'); else params.set('swap', '1');
            const qs = params.toString();
            history.replaceState(null, '', location.pathname + (qs ? `?${qs}` : ''));
            setSwapped(!swapped);
          }}
        >⇄</button>
      </section>

      <section class="filters card" aria-label="Bộ lọc">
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
              {comparison.filter((c) => c.metric.group === g).map((c) => <MetricRow c={c} key={c.metric.key} />)}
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
        />
      </section>

      <section class="card" aria-labelledby="h-seasons">
        <h2 id="h-seasons">{t('compare.seasons')}</h2>
        <div class="season-tables">
          <SeasonTable player={left} rows={leftRows} side="a" />
          <SeasonTable player={right} rows={rightRows} side="b" />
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
        .mrow { display:grid; grid-template-columns: 4.5rem 1fr 4.5rem; gap: 2px 10px; align-items:center; padding:6px 0; border-bottom:1px solid var(--grid); }
        .mrow:last-child { border-bottom:0; }
        .mrow .label { grid-column: 1 / -1; text-align:center; font-size:.85rem; color: var(--text-secondary); }
        .mrow .val { font-size:1.05rem; }
        .mrow .val-a { text-align:left; }
        .mrow .val-b { text-align:right; }
        .mrow .win { font-weight:800; }
        .mrow .bars { display:grid; grid-template-columns: 1fr 1fr; gap:2px; height:10px; }
        .mrow .bar-a { justify-self:end; background: var(--series-a); border-radius: 4px 0 0 4px; height:100%; }
        .mrow .bar-b { justify-self:start; background: var(--series-b); border-radius: 0 4px 4px 0; height:100%; }
        .mrow .bar-lose { opacity:.45; }
        .season-tables { display:grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 440px), 1fr)); gap:16px; }
        @media (max-width: 720px) {
          .season-tables { grid-template-columns: 1fr; }
          .heads .swap { top: auto; bottom: -20px; }
        }
      `}</style>
    </div>
  );
}

function MetricRow({ c }: { c: MetricComparison }) {
  const max = Math.max(Math.abs(c.a ?? 0), Math.abs(c.b ?? 0)) || 1;
  const w = (v: number | null) => `${(Math.abs(v ?? 0) / max) * 100}%`;
  const fa = formatValue(c.a, c.metric.format);
  const fb = formatValue(c.b, c.metric.format);
  const lower = c.metric.better === 'lower';
  return (
    <div class="mrow num">
      <div class="label">
        {t(c.metric.label)}{lower && <span title={t('metric.lowerBetter')}> ↓</span>}
      </div>
      <span class={`val val-a ${c.winner === 'a' ? 'win' : ''}`}>{fa}</span>
      <div class="bars" aria-hidden="true">
        <div class={`bar-a ${c.winner === 'b' ? 'bar-lose' : ''}`} style={{ width: w(c.a) }} title={fa} />
        <div class={`bar-b ${c.winner === 'a' ? 'bar-lose' : ''}`} style={{ width: w(c.b) }} title={fb} />
      </div>
      <span class={`val val-b ${c.winner === 'b' ? 'win' : ''}`}>{fb}</span>
    </div>
  );
}
