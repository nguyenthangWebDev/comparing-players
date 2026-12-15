import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Player } from '../lib/schema';
import {
  DEFAULT_FILTER, aggregate, compareTotals, cumulativeGoalsByAge, currentAge, filterRows, formatValue, lifeSpan,
  sameAgeLimit, type CompetitionPreset, type Scope, type StatsFilter,
  decidedMetrics, dropsMixedIntl,
} from '../lib/stats';
import { filterFromParams, filterToParams } from '../lib/url-state';
import { useTranslations, type Lang } from '../i18n';
import { localeHref } from '../lib/paths';
import { compareHref } from '../lib/pairs';
import { Combo, type PlayerOption } from './PlayerSearch';
import Portrait from './Portrait';
import NextMatches from './NextMatches';
import MetricRow, { diffLabel, metricLead } from './MetricRow';
import { honourComparisons } from '../lib/honours';
import CumulativeChart from './CumulativeChart';
import SeasonTabs from './SeasonTable';
import HeatmapPanel from './HeatmapPanel';
import { initials } from '../lib/search';
import { bestRateSeason, bestSeason, clubNationalSplit } from '../lib/insights';

interface Props {
  /** a, b theo thứ tự URL chuẩn; bên hiển thị có thể bị đảo bởi ?swap=1 */
  a: Player;
  b: Player;
  /** Ngày build, để server và trình duyệt tính tuổi giống nhau khi hydrate */
  nowIso: string;
  lang: Lang;
  /** Danh sách để đổi cầu thủ ngay trên thẻ (không có thì ẩn nút "Đổi"). */
  players?: PlayerOption[];
  /** Trang tự nạp cặp mới (CompareLoader); không truyền thì chuyển trang. */
  onPick?: (left: string, right: string) => void;
}

/** Ô tìm cầu thủ hiện tại chỗ trên thẻ; rời ô hoặc Esc thì đóng. */
function ChangePlayer({ side, label, players, current, lang, onPick, onClose }: {
  side: 'a' | 'b'; label: string; players: PlayerOption[]; current: string; lang: Lang;
  onPick: (slug: string) => void; onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.querySelector('input')?.focus(); }, []);
  return (
    <div
      ref={ref}
      class="head-edit"
      onFocusOut={(e) => { if (!ref.current?.contains(e.relatedTarget as Node)) onClose(); }}
      onKeyDown={(e) => { if (e.key === 'Escape') { onClose(); requestAnimationFrame(() => document.getElementById(`cv-change-${side}`)?.focus()); } }}
    >
      <Combo id={`cv-${side}`} side={side} label={label} players={players} value={current} lang={lang}
        onChange={(slug) => { if (slug && slug !== current) onPick(slug); }} />
    </div>
  );
}

/** Giải nào hợp với phạm vi nào (CLB không có giải quốc tế; đội tuyển chỉ có giải quốc tế). */
const allowedComp = (scope: Scope, c: CompetitionPreset) =>
  scope === 'club' ? c !== 'intl_tournament' : scope === 'national' ? c === 'all' || c === 'intl_tournament' : true;
const SCOPES: Scope[] = ['all', 'club', 'national'];
const PRESETS: CompetitionPreset[] = ['all', 'league', 'continental', 'cups', 'intl_tournament'];
const GROUPS = ['volume', 'efficiency', 'advanced'] as const;

export default function CompareView({ a, b, nowIso, lang, players, onPick }: Props) {
  const tr = useTranslations(lang);
  const { t } = tr;
  const now = useMemo(() => new Date(nowIso), [nowIso]);
  const [filter, setFilter] = useState<StatsFilter>(DEFAULT_FILTER);
  const [swapped, setSwapped] = useState(false);
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState<'a' | 'b' | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);

  // Đọc trạng thái từ URL sau khi hydrate (HTML tĩnh luôn là góc nhìn mặc định → tốt cho SEO).
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const f = filterFromParams(params);
    // ?age=same (từ trang chủ): giới hạn theo tuổi của cầu thủ trẻ hơn
    if (params.get('age') === 'same') {
      f.maxAge = sameAgeLimit(a, b, now);
      params.set('age', String(f.maxAge));
      history.replaceState(null, '', location.pathname + '?' + params.toString() + location.hash);
    }
    setFilter(f);
    setSwapped(params.get('swap') === '1');
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, []);

  const update = (patch: Partial<StatsFilter>) => {
    const next = { ...filter, ...patch };
    setFilter(next);
    const params = filterToParams(next, new URLSearchParams(location.search));
    const qs = params.toString();
    history.replaceState(null, '', location.pathname + (qs ? `?${qs}` : '') + location.hash);
  };

  const [left, right] = swapped ? [b, a] : [a, b];
  const ageLimit = sameAgeLimit(left, right, now);
  const activeChips: { key: string; text: string; clear: Partial<StatsFilter> }[] = [];
  if (filter.scope !== DEFAULT_FILTER.scope) activeChips.push({ key: 'scope', text: t(`filter.scope.${filter.scope}`), clear: { scope: 'all', competition: 'all' } });
  if (filter.competition !== DEFAULT_FILTER.competition) activeChips.push({ key: 'comp', text: t(`filter.comp.${filter.competition}`), clear: { competition: 'all' } });
  if (filter.maxAge !== null) activeChips.push({ key: 'age', text: `${t('filter.sameAge')} · ${t('unit.age', { n: filter.maxAge })}`, clear: { maxAge: null } });
  if (filter.includeFriendlies !== DEFAULT_FILTER.includeFriendlies) activeChips.push({ key: 'fr', text: t(filter.includeFriendlies ? 'filter.friendlies' : 'filter.noFriendlies'), clear: { includeFriendlies: DEFAULT_FILTER.includeFriendlies } });
  if (filter.includeReserves) activeChips.push({ key: 'res', text: t('filter.reserves'), clear: { includeReserves: false } });

  const leftRows = filterRows(left, filter);
  const rightRows = filterRows(right, filter);
  const comparison = compareTotals(aggregate(leftRows), aggregate(rightRows));
  /** Chỉ số mà nguồn của CẢ HAI không có (vd. phút với dữ liệu Wikipedia) — ẩn đi và ghi chú. */
  const hiddenMetrics = comparison.filter((c) => c.metric.group !== 'advanced' && c.a === null && c.b === null).length;
  const decided = decidedMetrics(comparison);
  /** Cầu thủ có trận ĐTQG bị bộ lọc bỏ vì nguồn không tách giao hữu. */
  const mixedDropped = [left, right].filter((p) => dropsMixedIntl(p, filter)).map((p) => p.name);
  const winsA = decided.filter((c) => c.winner === 'a').length;
  const winsB = decided.filter((c) => c.winner === 'b').length;

  const short: [string, string] = [initials(left.name), initials(right.name)];
  /** Danh hiệu cả sự nghiệp — không phụ thuộc bộ lọc giải/mùa, không tính vào "dẫn x/y". */
  const honourRows = honourComparisons(left, right);
  const leader = winsA === winsB ? null : winsA > winsB ? { p: left, side: 'a', n: winsA } : { p: right, side: 'b', n: winsB };
  const rate = comparison.find((c) => c.metric.key === 'gaPer90')!;
  const ratePct = rate.a && rate.b && leader
    ? tr.num(leader.side === 'a' ? rate.a / rate.b - 1 : rate.b / rate.a - 1, { style: 'percent', maximumFractionDigits: 0, signDisplay: 'always' })
    : null;
  const goalsSplit = (rows: typeof leftRows) => {
    const club = rows.filter((r) => r.teamType === 'club').reduce((s, r) => s + r.goals, 0);
    const nat = rows.filter((r) => r.teamType === 'national').reduce((s, r) => s + r.goals, 0);
    return { club, nat, total: club + nat };
  };
  const pct = (x: number, total: number) => tr.num(total ? x / total : 0, { style: 'percent', maximumFractionDigits: 1 });
  const swap = () => {
    const params = new URLSearchParams(location.search);
    if (swapped) params.delete('swap'); else params.set('swap', '1');
    const qs = params.toString();
    history.replaceState(null, '', location.pathname + (qs ? `?${qs}` : '') + location.hash);
    setSwapped(!swapped);
  };
  // Bản đồ nhiệt chỉ có với cầu thủ nằm trong dữ liệu mở của StatsBomb (cờ heat do trang truyền vào)
  const heatOf = (slug: string) => players?.find((o) => o.slug === slug)?.heat === true;
  const showHeat = heatOf(left.slug) || heatOf(right.slug);
  const sections = (['overview', 'split', 'chart', 'milestones', ...(honourRows.length ? ['honours' as const] : []), ...(showHeat ? ['heatmap' as const] : []), 'seasons'] as const);
  const [current, setCurrent] = useState<string | null>(null);
  // Mục đang xem = mục cuối cùng có đầu mục đã cuộn qua vạch ~1/3 màn hình
  useEffect(() => {
    const onScroll = () => {
      const line = innerHeight / 3;
      let cur: string | null = null;
      for (const k of sections) {
        const el = document.getElementById(k);
        if (el && el.getBoundingClientRect().top <= line) cur = k;
      }
      setCurrent(cur);
      // Chỉ cuộn ngang trong thanh (scrollIntoView sẽ kéo cả trang về, giành cuộn với người dùng)
      const bar = document.querySelector<HTMLElement>('.jump-bar');
      const a = cur ? bar?.querySelector<HTMLElement>(`a[href="#${cur}"]`) : null;
      if (bar && a && (a.offsetLeft < bar.scrollLeft || a.offsetLeft + a.offsetWidth > bar.scrollLeft + bar.clientWidth)) {
        bar.scrollLeft = a.offsetLeft - 16;
      }
    };
    onScroll();
    addEventListener('scroll', onScroll, { passive: true });
    return () => removeEventListener('scroll', onScroll);
  }, [sections.length]);
  /** Đổi một bên; chọn trùng người bên kia thì coi như đổi bên. */
  const pick = (side: 'a' | 'b', slug: string) => {
    setEditing(null);
    let [l, r] = side === 'a' ? [slug, right.slug] : [left.slug, slug];
    if (l === r) [l, r] = [right.slug, left.slug];
    if (onPick) onPick(l, r);
    else location.href = localeHref(lang, compareHref(l, r));
  };

  return (
    <div class="col gap-xl">
      {/* 1) Hai thẻ cầu thủ */}
      <section aria-label={t('compare.players')} class="col gap-md">
        <div class="heads">
          {[left, right].map((p, i) => {
            const side = i ? 'b' : 'a';
            const tot = aggregate(i ? rightRows : leftRows);
            return (
              <article class={`tile tile-md head-card head-${side}`} key={p.slug}>
                {editing === side && players ? (
                  <div class="who">
                    <ChangePlayer side={side} label={t(i ? 'search.right' : 'search.left')} players={players} current={p.slug}
                      lang={lang} onPick={(slug) => pick(side, slug)} onClose={() => setEditing(null)} />
                  </div>
                ) : (
                  <div class="who">
                    <Portrait side={side} initials={initials(p.name)} path={players?.find((o) => o.slug === p.slug)?.photo} />
                    <div class="col gap-xs" style={{ minWidth: 0 }}>
                      <div class="row gap-sm name-row">
                        <span class={`dot dot-lg dot-${side}`} aria-hidden="true" />
                        <a href={localeHref(lang, `/players/${p.slug}/`)}><h2 class="t-hl-md">{p.name}</h2></a>
                        {players && (
                          <button type="button" id={`cv-change-${side}`} class="pill pill-sm change-btn" aria-label={t('compare.change.aria', { name: p.name })}
                            onClick={() => setEditing(side)}>✎ {t('compare.change')}</button>
                        )}
                      </div>
                      <p class="t-body-sm muted num">
                        {lifeSpan(p) ?? t('unit.age', { n: currentAge(p, now) })} · {tr.position(p.position)} · {p.currentTeam || t('player.retired')} · {tr.country(p.nationality)}
                      </p>
                    </div>
                  </div>
                )}
                <div class="row between gap-sm divider-top foot" style={{ paddingTop: '8px' }}>
                  <span class="row gap-xs name-row">
                    <span class={`dot dot-${side}`} aria-hidden="true" />
                    <span class="t-label-md num">{t('compare.wins', { n: i ? winsB : winsA, total: decided.length })}</span>
                  </span>
                  <span class="t-label-sm muted num">{tr.tn('unit.goals', tot.goals)} · {tr.tn('unit.apps', tot.apps)}</span>
                </div>
              </article>
            );
          })}
          <button type="button" class="btn btn-icon swap" title={t('search.swap')} aria-label={t('search.swap')} onClick={swap}>⇄</button>
        </div>

        <div class="row wrap-row between gap-md">
          <span class="pill pill-wrap" style={{ cursor: 'default', background: 'var(--surface)' }}>
            <span class={`dot ${leader ? `dot-${leader.side}` : 'dot-live'}`} aria-hidden="true" />
            <span class="num">
              {leader
                ? t('compare.verdict', { name: leader.p.name, n: leader.n, total: decided.length })
                : t('compare.level', { a: winsA, b: winsB })}
              {ratePct && ` · ${t('compare.verdict.rate', { pct: ratePct })}`}
              {decided.length > 0 && <span class="muted"> · {t('compare.counted', { list: decided.map((c) => t(c.metric.label as never)).join(', ') })}</span>}
            </span>
          </span>
        </div>
      </section>

      <NextMatches lang={lang} who={[{ name: left.name, team: left.currentTeam, side: 'a' }, { name: right.name, team: right.currentTeam, side: 'b' }]} />

      {/* Bảng nhanh 3 chỉ số: thanh chung thang, xuất phát từ mép giữa */}
      <section class="quick" aria-label={t('compare.quick')}>
        {(['goals', 'assists', 'goalsPerGame'] as const).map((k) => {
          const c = comparison.find((x) => x.metric.key === k);
          if (!c) return null;
          const fa = formatValue(c.a, c.metric.format, tr.tag), fb = formatValue(c.b, c.metric.format, tr.tag);
          const total = Math.abs(c.a ?? 0) + Math.abs(c.b ?? 0);
          const lastName = (n: string) => n.trim().split(/\s+/).slice(-1)[0];
          const who = c.winner === 'a' ? lastName(left.name) : c.winner === 'b' ? lastName(right.name) : undefined;
          return (
            <div class="quick-card" key={k}>
              <div class="quick-head">
                <h3 class="t-label-md">{t(c.metric.label as never)}</h3>
                <span class={`t-label-sm ${c.winner === 'a' || c.winner === 'b' ? `c-${c.winner}` : 'muted'}`}>{diffLabel(c, tr, who, metricLead(c, tr))}</span>
              </div>
              <div class="quick-line num">
                <span class={`quick-n ${c.winner === 'a' ? 'c-a' : ''} ${c.a === null ? 'muted' : ''}`}>{fa}</span>
                <span class={`quick-n quick-r ${c.winner === 'b' ? 'c-b' : ''} ${c.b === null ? 'muted' : ''}`}>{fb}</span>
              </div>
              <div class="quick-track" aria-hidden="true">
                <i class="bar-a" style={{ flex: total ? Math.abs(c.a ?? 0) : 1 }} />
                <i class="bar-b" style={{ flex: total ? Math.abs(c.b ?? 0) : 1 }} />
              </div>
            </div>
          );
        })}
      </section>

      {/* Thanh nhảy mục: dính trên cùng khi cuộn, tô sáng mục đang xem */}
      <nav aria-label={t('compare.jump')} class="jump-bar">
        {sections.map((k) => (
          <a key={k} class={`pill pill-sm ${current === k ? 'on' : ''}`} href={`#${k}`} aria-current={current === k ? 'true' : undefined}>
            {t(`compare.jump.${k}`)}
          </a>
        ))}
      </nav>

      {/* 2) Bộ lọc: hàng nhanh + bảng thu gọn + các bộ lọc đang áp dụng */}
      <section class="filters-wrap" aria-label={t('filter.group')}>
        <div class="row wrap-row between gap-sm">
          <div class="presets" role="group" aria-label={t('filter.presets')}>
            <button type="button" aria-pressed={filter.maxAge === null} onClick={() => update({ maxAge: null })}>{t('filter.career')}</button>
            <button type="button" aria-pressed={filter.maxAge !== null} title={t('filter.sameAge.hint', { age: ageLimit })}
              onClick={() => update({ maxAge: filter.maxAge === null ? ageLimit : null })}>{t('filter.sameAge')}</button>
            {(['club', 'national'] as const).map((sc) => (
              <button type="button" key={sc} aria-pressed={filter.scope === sc} onClick={() => update({ scope: filter.scope === sc ? 'all' : sc, competition: 'all' })}>
                {t(`filter.scope.${sc}`)}
              </button>
            ))}
          </div>
          <div class="row gap-xs">
            <button type="button" class="pill" aria-expanded={filtersOpen} aria-controls="filter-panel" onClick={() => setFiltersOpen(!filtersOpen)}>
              {t('filter.group')}{activeChips.length > 0 && <span class="seg-n"> ({activeChips.length})</span>} {filtersOpen ? '▴' : '▾'}
            </button>
            <button
              type="button" class="pill"
              onClick={async () => {
                try { await navigator.clipboard.writeText(location.href); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch {}
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>
              {t('share.copy')}
            </button>
          </div>
        </div>
        <span role="status" class="sr-only">{copied ? t('share.copied') : ''}</span>
        {copied && <p class="t-label-sm c-a" aria-hidden="true">{t('share.copied')}</p>}

        {filtersOpen && (
          <div id="filter-panel" class="tile filter-panel">
            <div class="filter-grid">
              <div class="col gap-xs">
                <span class="t-label-sm muted">{t('filter.scope')}</span>
                <div class="seg" role="group" aria-label={t('filter.scope')}>
                  {SCOPES.map((sc) => (
                    <button type="button" key={sc} aria-pressed={filter.scope === sc} onClick={() => update({ scope: sc, competition: 'all' })}>{t(`filter.scope.${sc}`)}</button>
                  ))}
                </div>
              </div>
              <label class="col gap-xs">
                <span class="t-label-sm muted">{t('filter.competition')}</span>
                <select class="select" value={filter.competition} onChange={(e) => update({ competition: (e.target as HTMLSelectElement).value as CompetitionPreset })}>
                  {PRESETS.filter((c) => allowedComp(filter.scope, c)).map((c) => <option key={c} value={c}>{t(`filter.comp.${c}`)}</option>)}
                </select>
              </label>
              <label class="check check-row">
                <span>{t('filter.friendlies')}</span>
                <input type="checkbox" checked={filter.includeFriendlies} onChange={(e) => update({ includeFriendlies: (e.target as HTMLInputElement).checked })} />
              </label>
              <label class="check check-row">
                <span>{t('filter.reserves')}</span>
                <input type="checkbox" checked={filter.includeReserves} onChange={(e) => update({ includeReserves: (e.target as HTMLInputElement).checked })} />
              </label>
            </div>
            <div class="row between gap-sm">
              <button type="button" class="pill pill-muted" onClick={() => update(DEFAULT_FILTER)} disabled={activeChips.length === 0}>{t('filter.reset')}</button>
              <button type="button" class="pill" onClick={() => setFiltersOpen(false)}>{t('filter.done')}</button>
            </div>
          </div>
        )}

        {activeChips.length > 0 && (
          <div class="chips-applied" role="group" aria-label={t('filter.applied')}>
            {activeChips.map((c) => (
              <button type="button" key={c.key} class="pill pill-sm" aria-label={t('filter.remove', { name: c.text })} onClick={() => update(c.clear)}>
                {c.text} <span aria-hidden="true">×</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* 3) Tổng quan */}
      <section id="overview" aria-labelledby="h-summary" class="tile tile-flush">
        <header class="tile-head">
          <h2 id="h-summary" class="t-hl-md">{t('compare.summary')}</h2>
          <div class="row gap-md t-label-sm muted">
            <span class="row gap-xs"><span class="dot dot-a" aria-hidden="true" /> {left.name}</span>
            <span class="row gap-xs"><span class="dot dot-b" aria-hidden="true" /> {right.name}</span>
          </div>
        </header>
        <div class="tile-body">
          {leftRows.length + rightRows.length === 0 ? (
            <p class="muted">{t('compare.empty')}</p>
          ) : (
            GROUPS.map((g) => {
              const rows = comparison.filter((c) => c.metric.group === g && (c.a !== null || c.b !== null));
              if (!rows.length) return null;
              return (
                <div class="mgroup" key={g} id={g === 'efficiency' ? 'efficiency' : undefined}>
                  <h3 class="t-label-sm upper muted">{t(`group.${g}`)}</h3>
                  {rows.map((c) => <MetricRow c={c} tr={tr} short={short} big key={c.metric.key} />)}
                </div>
              );
            })
          )}
          {hiddenMetrics > 0 && <p class="t-body-sm muted">{t('compare.hiddenMetrics', { n: hiddenMetrics })}</p>}
          {mixedDropped.length > 0 && <p class="t-body-sm muted" role="note">{t('compare.mixedIntl', { names: mixedDropped.join(', ') })}</p>}
        </div>
      </section>

      {/* 4) Phân bổ bàn thắng */}
      <section id="split" aria-labelledby="h-split" class="tile col gap-lg num">
        <div class="row wrap-row between gap-sm">
          <h2 id="h-split" class="t-hl-sm">{t('compare.split')}</h2>
          <span class="t-label-sm muted">{t('compare.split.note')}</span>
        </div>
        <div class="bento bento-md-2" style={{ gap: '24px' }}>
          {[left, right].map((p, i) => {
            const side = i ? 'b' : 'a';
            const g = goalsSplit(i ? rightRows : leftRows);
            return (
              <div class="col gap-sm" key={p.slug}>
                <div class="row between gap-sm t-body-sm">
                  <span class="fw-500">{p.name} ({tr.tn('unit.goals', g.total)})</span>
                  <span class="muted">{pct(g.club, g.total)} {t('filter.scope.club')} · {pct(g.nat, g.total)} {t('compare.split.nt')}</span>
                </div>
                <div class="split split-lg" aria-hidden="true">
                  <i class={`fill-${side}`} style={{ width: `${g.total ? (g.club / g.total) * 100 : 0}%` }} />
                  <i class={`fill-${side} soft`} style={{ width: `${g.total ? (g.nat / g.total) * 100 : 0}%` }} />
                </div>
                <div class="row between t-label-sm muted">
                  <span>{t('filter.scope.club')}: {tr.tn('unit.goals', g.club)}</span>
                  <span>{tr.country(p.nationality)}: {tr.tn('unit.goals', g.nat)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 5) Biểu đồ */}
      <section id="chart" class="tile" aria-labelledby="h-chart">
        <div class="row wrap-row between gap-sm">
          <h2 id="h-chart" class="t-hl-sm">{t('compare.chart')}</h2>
          <span class="t-label-sm muted">{t('compare.chart.desc')}</span>
        </div>
        <div class="chart-wrap">
          <CumulativeChart
            series={[
              { name: left.name, side: 'a', points: cumulativeGoalsByAge(left, leftRows, now) },
              { name: right.name, side: 'b', points: cumulativeGoalsByAge(right, rightRows, now) },
            ]}
            lang={lang}
          />
        </div>
      </section>

      {/* 6) Cột mốc */}
      <section id="milestones" aria-label={t('compare.jump.milestones')} class="bento bento-md-2 num">
        {[left, right].map((p, i) => {
          const side = i ? 'b' : 'a';
          const other = i ? left : right;
          const best = bestSeason(p);
          const bestO = bestSeason(other);
          const rateS = bestRateSeason(p);
          const rateO = bestRateSeason(other);
          const tot = aggregate(filterRows(p, DEFAULT_FILTER));
          const totO = aggregate(filterRows(other, DEFAULT_FILTER));
          const nat = clubNationalSplit(p, 'goals').national;
          const natO = clubNationalSplit(other, 'goals').national;
          /** Dòng mà nguồn của CẢ HAI không có thì ẩn (thiếu ≠ 0). */
          const all: [string, string, boolean, boolean][] = [
            [t('milestone.bestSeason'), best ? `${tr.tn('unit.goals', best.goals)} (${best.season})` : '—', (best?.goals ?? 0) > (bestO?.goals ?? 0), true],
            [t('milestone.bestRate'), rateS ? `${formatValue(rateS.value, 'dec2', tr.tag)} (${rateS.season})` : '—', (rateS?.value ?? 0) > (rateO?.value ?? 0), !!(rateS || rateO)],
            [t('metric.hatTricks'), tot.hatTricks === null ? '—' : tr.num(tot.hatTricks), (tot.hatTricks ?? -1) > (totO.hatTricks ?? -1), tot.hatTricks !== null || totO.hatTricks !== null],
            [t('milestone.national', { country: tr.country(p.nationality) }), tr.tn('unit.goals', nat ?? 0), (nat ?? 0) > (natO ?? 0), true],
          ];
          const items = all.filter((x) => x[3]);
          return (
            <article class="tile tile-md col gap-md" key={p.slug}>
              <div class="row gap-sm">
                <span class={`dot dot-lg dot-${side}`} aria-hidden="true" />
                <h2 class="t-hl-sm">{t('compare.milestones', { name: p.name })}</h2>
              </div>
              <ul class="list list-div t-body-sm">
                {items.map(([label, value, win]) => (
                  <li class="row between gap-sm" style={{ padding: '8px 0' }} key={label}>
                    <span class="muted">{label}</span>
                    <span class={`fw-600 ${win ? `c-${side}` : ''}`} style={{ fontWeight: 700 }}>{value}</span>
                  </li>
                ))}
              </ul>
            </article>
          );
        })}
      </section>

      {honourRows.length > 0 && (
        <section id="honours" class="tile col gap-md" aria-labelledby="h-honours">
          <h2 id="h-honours" class="t-hl-md">{t('honours.title')}</h2>
          <div class="col gap-md">
            {honourRows.map((c) => <MetricRow c={c} tr={tr} short={short} key={c.metric.key} />)}
          </div>
          <p class="t-body-sm muted">{t('honours.note')}</p>
        </section>
      )}

      {showHeat && <HeatmapPanel lang={lang} who={[{ slug: left.slug, name: left.name, side: 'a', has: heatOf(left.slug) }, { slug: right.slug, name: right.name, side: 'b', has: heatOf(right.slug) }]} />}

      {/* 7) Theo mùa */}
      <section id="seasons" class="tile tile-flush" aria-labelledby="h-seasons">
        <header class="tile-head"><h2 id="h-seasons" class="t-hl-md">{t('compare.seasons')}</h2></header>
        <SeasonTabs lang={lang} lock={filter.scope === 'all' ? null : filter.scope} items={[{ player: left, rows: leftRows, side: 'a' }, { player: right, rows: rightRows, side: 'b' }]} />
      </section>
    </div>
  );
}
