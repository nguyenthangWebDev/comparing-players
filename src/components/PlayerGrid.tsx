import { photoUrl } from '../lib/photo-url';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { compareHref } from '../lib/pairs';
import { localeHref } from '../lib/paths';
import { initials, normalize } from '../lib/search';
import { formatValue } from '../lib/stats';
import { useTranslations, type Lang } from '../i18n';
import { PAGE_SIZES, pageList, unpackCards, type PlayerCard, type PosGroup, type Size } from '../lib/player-cards';

export type { PlayerCard, PosGroup } from '../lib/player-cards';

type Status = 'all' | 'active' | 'retired';
type SortKey = 'goals' | 'rate' | 'apps' | 'national' | 'trophies' | 'young' | 'name';
const SORTS: SortKey[] = ['goals', 'rate', 'apps', 'national', 'trophies', 'young', 'name'];
const rateOf = (c: PlayerCard) => (c.apps ? c.goals / c.apps : 0);
const SORT_FN: Record<SortKey, (a: PlayerCard, b: PlayerCard) => number> = {
  goals: (a, b) => b.goals - a.goals,
  rate: (a, b) => rateOf(b) - rateOf(a),
  apps: (a, b) => b.apps - a.apps,
  national: (a, b) => b.national - a.national,
  // Thiếu dữ liệu xếp cuối (không coi là 0)
  trophies: (a, b) => (b.trophies ?? -1) - (a.trophies ?? -1),
  young: (a, b) => a.age - b.age,
  name: (a, b) => a.name.localeCompare(b.name),
};

/** Biểu đồ cột nhỏ: số bàn theo năm. Cột cao nhất tô đậm (mùa đỉnh cao). */
function Trend({ values, side, label }: { values: number[]; side: 'a' | 'b' | null; label: string }) {
  const max = Math.max(...values, 1);
  const peak = values.indexOf(Math.max(...values));
  return (
    <div class="trend" role="img" aria-label={label}>
      {values.map((v, i) => (
        <i key={i} class={`${i === peak ? 'peak' : ''} ${side ? `fill-${side}` : ''}`} style={{ height: `${Math.max((v / max) * 100, v ? 8 : 2)}%` }} />
      ))}
    </div>
  );
}

/**
 * Danh sách cầu thủ: tìm, lọc, sắp xếp, xem dạng thẻ hoặc bảng, chọn 2 người rồi so sánh.
 * Chỉ dựng một trang (10/20/50 cầu thủ) mỗi lần; trang và cỡ trang ghi vào URL (?page=&size=).
 */
export default function PlayerGrid({ data, lang, preselect = [], children }: {
  data: string; lang: Lang; preselect?: string[]; children?: ComponentChildren;
}) {
  const cards = useMemo(() => unpackCards(data), [data]);
  const tr = useTranslations(lang);
  const { t } = tr;
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<PosGroup | 'all'>('all');
  const [status, setStatus] = useState<Status>('all');
  const [sort, setSort] = useState<SortKey>('goals');
  const [view, setView] = useState<'cards' | 'table'>('cards');
  const [picked, setPicked] = useState<string[]>(preselect.slice(0, 2));
  const [size, setSize] = useState<Size>(20);
  const [page, setPage] = useState(0);
  const listTop = useRef<HTMLParagraphElement>(null);
  const groups = (['fw', 'mf', 'df', 'gk'] as const).filter((g) => cards.some((c) => c.group === g));
  const statusOf = (c: PlayerCard): Exclude<Status, 'all'> => (c.team ? 'active' : 'retired');
  const counts = { all: cards.length, active: cards.filter((c) => c.team).length, retired: cards.filter((c) => !c.team).length };

  const shown = useMemo(() => {
    const q = normalize(query.trim());
    return cards
      .filter((c) => (group === 'all' || c.group === group) && (status === 'all' || statusOf(c) === status)
        && (!q || normalize(`${c.name} ${c.team} ${c.country}`).includes(q)))
      .sort(SORT_FN[sort]);
  }, [cards, query, group, status, sort]);
  const pages = Math.max(1, Math.ceil(shown.length / size));
  const cur = Math.min(page, pages - 1);
  const items = shown.slice(cur * size, cur * size + size);
  const offset = cur * size;

  // Đọc trang từ URL sau khi hydrate (HTML tĩnh luôn là trang 1)
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const sz = Number(q.get('size'));
    if ((PAGE_SIZES as readonly number[]).includes(sz)) setSize(sz as Size);
    const pg = Number(q.get('page'));
    if (pg > 1) setPage(pg - 1);
  }, []);
  // Ghi trang vào URL (để chia sẻ / quay lại đúng chỗ)
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const u = new URL(location.href);
    if (cur > 0) u.searchParams.set('page', String(cur + 1)); else u.searchParams.delete('page');
    if (size !== 20) u.searchParams.set('size', String(size)); else u.searchParams.delete('size');
    history.replaceState(null, '', u.pathname + u.search + u.hash);
  }, [cur, size]);
  /** Đổi bộ lọc/sắp xếp → về trang 1 */
  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(0); };
  const goPage = (i: number) => {
    setPage(i);
    listTop.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };

  const toggle = (slug: string) => setPicked((cur) => {
    if (cur.includes(slug)) return cur.filter((s) => s !== slug);
    return cur.length < 2 ? [...cur, slug] : [cur[0], slug];
  });
  const sideOf = (slug: string) => { const i = picked.indexOf(slug); return i === 0 ? 'a' : i === 1 ? 'b' : null; };
  const nameOf = (slug: string) => cards.find((c) => c.slug === slug)?.name ?? '';
  const career = (c: PlayerCard) => `${c.from}–${c.team ? t('players.now') : c.to}`;
  const sub = (c: PlayerCard) => (c.team
    ? <><span class="live-dot" aria-hidden="true" /><span class="club-name">{c.team}</span></>
    : <span class="retired-tag">{t('player.retired')} · {career(c)}</span>);
  /** Tên đầy đủ trên màn rộng, chỉ họ trên điện thoại (thanh so sánh một dòng). */
  const Nm = ({ slug }: { slug: string }) => {
    const full = nameOf(slug);
    return <><span class="nm-full">{full}</span><span class="nm-short">{full.split(' ').slice(-1)[0]}</span></>;
  };
  const SelectBtn = ({ c }: { c: PlayerCard }) => {
    const side = sideOf(c.slug);
    return (
      <button type="button" class={`pill pill-sm shrink-0 ${side ? `pill-${side}` : ''}`} aria-pressed={side !== null} onClick={() => toggle(c.slug)}
        aria-label={`${side ? t('players.selected', { n: picked.indexOf(c.slug) + 1 }) : t('players.select')}: ${c.name}`}>
        {side ? t('players.selected', { n: picked.indexOf(c.slug) + 1 }) : `+ ${t('players.select')}`}
      </button>
    );
  };
  const th = (key: SortKey | null, label: string, cls = '') => (
    <th scope="col" class={cls} aria-sort={key && sort === key ? (key === 'name' || key === 'young' ? 'ascending' : 'descending') : undefined}>
      {key ? <button type="button" class={`th-sort ${sort === key ? 'on' : ''}`} onClick={() => reset(setSort)(key)}>{label}{sort === key ? ' ↓' : ''}</button> : label}
    </th>
  );

  return (
    <>
      <section aria-labelledby="players-heading" class="tile col gap-lg">
        {children}
      </section>

      <div class="players-toolbar tile tile-md" role="search">
        <label class="field grow" style={{ minWidth: '200px' }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="muted" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" stroke-linecap="round" /></svg>
          <span class="sr-only">{t('players.search')}</span>
          <input type="search" placeholder={t('players.search')} value={query} onInput={(e) => reset(setQuery)((e.target as HTMLInputElement).value)} />
        </label>
        <div class="seg" role="group" aria-label={t('players.status')}>
          {(['all', 'active', 'retired'] as const).map((s) => (
            <button key={s} type="button" aria-pressed={status === s} onClick={() => reset(setStatus)(s)}>
              {s === 'all' ? t('filter.scope.all') : t(`players.status.${s}`)} <span class="seg-n num">{counts[s]}</span>
            </button>
          ))}
        </div>
        <div class="seg" role="group" aria-label={t('players.filter')}>
          <button type="button" aria-pressed={group === 'all'} onClick={() => reset(setGroup)('all')}>{t('players.group.all')}</button>
          {groups.map((g) => (
            <button key={g} type="button" aria-pressed={group === g} onClick={() => reset(setGroup)(g)}>{t(`players.group.${g}`)}</button>
          ))}
        </div>
        <label class="row gap-xs t-label-sm muted">
          {t('players.sort')}
          <select class="select" value={sort} onChange={(e) => reset(setSort)((e.target as HTMLSelectElement).value as SortKey)}>
            {SORTS.map((s) => <option key={s} value={s}>{t(`players.sort.${s}`)}</option>)}
          </select>
        </label>
        <div class="seg" role="group" aria-label={t('players.view')}>
          {(['cards', 'table'] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>{t(`players.view.${v}`)}</button>
          ))}
        </div>
      </div>

      <p ref={listTop} class="t-body-sm muted list-top" aria-live="polite">
        {shown.length === cards.length
          ? t('players.range', { from: shown.length ? offset + 1 : 0, to: offset + items.length, n: shown.length })
          : t('players.rangeOf', { from: shown.length ? offset + 1 : 0, to: offset + items.length, n: shown.length, total: cards.length })}
      </p>

      {shown.length === 0 && <p class="muted">{t('search.noResults')}</p>}

      {view === 'cards' ? (
        <section aria-label={t('players.list')} class="bento bento-sm-2 bento-lg-3 player-grid">
          {items.map((c, i) => {
                  const rank = offset + i;
            const side = sideOf(c.slug);
            return (
              <article key={c.slug} class={`tile tile-md col gap-md pcard ${side ? `pcard-${side}` : ''}`}>
                <div class="row between gap-sm" style={{ alignItems: 'flex-start' }}>
                  <div class="row gap-md" style={{ minWidth: 0 }}>
                    <span class={`av av-44 ${side ? `av-${side}` : ''}`} aria-hidden="true">
                      {c.photo ? <img class="av-img" src={photoUrl(c.photo, 120)} alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onError={(e) => ((e.target as HTMLImageElement).style.display = 'none')} /> : null}
                      <span class="av-txt">{initials(c.name)}</span>
                    </span>
                    <div class="col" style={{ minWidth: 0, gap: '2px' }}>
                      <a href={localeHref(lang, `/players/${c.slug}/`)} class="ellipsis pcard-name">
                        <span class="rank num">{rank + 1}</span>
                        <h2 class="t-hl-sm" style={{ display: 'inline' }}>{c.name}</h2>
                      </a>
                      <span class="t-body-sm ellipsis row gap-xs">{sub(c)}</span>
                      <span class="t-label-sm muted">{c.position} · {c.country} · {c.life || t('unit.age', { n: c.age })}</span>
                    </div>
                  </div>
                  <SelectBtn c={c} />
                </div>

                <div class="pcard-stats num">
                  <div class="pcard-big">
                    <span class={`t-hl-lg ${side ? `c-${side}` : ''}`}>{tr.num(c.goals)}</span>
                    <span class="t-label-sm muted">{t('metric.goals')}</span>
                  </div>
                  {([['apps', tr.num(c.apps)], ['rate', formatValue(rateOf(c), 'dec2', tr.tag)], ['national', tr.num(c.national)]] as const).map(([k, v]) => (
                    <div key={k} class="pcard-small">
                      <span class="t-label-lg">{v}</span>
                      <span class="t-label-sm muted">{t(`players.stat.${k}`)}</span>
                    </div>
                  ))}
                </div>

                <div class="col" style={{ gap: '4px' }}>
                  <Trend values={c.trend} side={side} label={t('players.trend.aria', { name: c.name, from: c.from, to: c.to })} />
                  <div class="row between t-label-sm muted num"><span>{c.from}</span><span>{t('players.trend')}</span><span>{c.team ? t('players.now') : c.to}</span></div>
                </div>
              </article>
            );
          })}
        </section>
      ) : (
        <section aria-label={t('players.list')} class="tile tile-flush">
          <div class="table-scroll">
            <table class="tbl tbl-sticky players-tbl">
              <caption class="sr-only">{t('players.list')}</caption>
              <thead>
                <tr>
                  {th('name', t('players.col.player'))}
                  {th('goals', t('table.goals'), 'r')}
                  {th('apps', t('table.apps'), 'r')}
                  {th('rate', t('metric.goalsPerGame'), 'r')}
                  {th('national', t('players.stat.national'), 'r')}
                  {th('trophies', t('players.col.trophies'), 'r')}
                  {th('young', t('table.age'), 'r')}
                  {th(null, t('players.col.pos'))}
                  {th(null, t('players.col.career'))}
                  {th(null, '')}
                </tr>
              </thead>
              <tbody>
                {items.map((c, i) => {
                  const rank = offset + i;
                  const side = sideOf(c.slug);
                  return (
                    <tr key={c.slug} class={side ? `row-${side}` : ''}>
                      <td class="name-cell">
                        <span class="rank-n num" aria-hidden="true">{rank + 1}</span>
                        <a href={localeHref(lang, `/players/${c.slug}/`)} class="fw-600">{c.name}</a>
                        <div class="t-label-sm row gap-xs sub-line">{sub(c)}<span class="muted">· {c.country}</span></div>
                      </td>
                      <td class={`r num fw-600 ${side ? `c-${side}` : ''}`}>{tr.num(c.goals)}</td>
                      <td class="r num">{tr.num(c.apps)}</td>
                      <td class="r num">{formatValue(rateOf(c), 'dec2', tr.tag)}</td>
                      <td class="r num">{tr.num(c.national)}</td>
                      <td class="r num">{c.trophies === null ? '—' : tr.num(c.trophies)}</td>
                      <td class="r num">{c.life || c.age}</td>
                      <td class="muted">{c.position}</td>
                      <td class="muted num">{career(c)}</td>
                      <td class="r"><SelectBtn c={c} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {shown.length > 0 && (
        <nav class="pager row wrap-row between gap-md" aria-label={t('players.pagination')}>
          <label class="row gap-xs t-label-sm muted">
            {t('players.perPage')}
            <select class="select" value={size} onChange={(e) => { setSize(Number((e.target as HTMLSelectElement).value) as Size); setPage(0); }}>
              {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          {pages > 1 && (
            <div class="row wrap-row gap-xs num">
              <button type="button" class="pill pill-sm" disabled={cur === 0} onClick={() => goPage(cur - 1)}>← {t('players.prev')}</button>
              {pageList(cur, pages).map((i, k) => i === null
                ? <span key={`gap${k}`} class="muted pager-gap" aria-hidden="true">…</span>
                : <button key={i} type="button" class={`pill pill-sm ${i === cur ? 'pill-on' : ''}`} aria-current={i === cur ? 'page' : undefined}
                    aria-label={t('players.page', { n: i + 1 })} onClick={() => goPage(i)}>{i + 1}</button>)}
              <button type="button" class="pill pill-sm" disabled={cur === pages - 1} onClick={() => goPage(cur + 1)}>{t('players.next')} →</button>
            </div>
          )}
        </nav>
      )}

      {picked.length > 0 && (
        <div class="compare-bar" role="region" aria-label={t('players.compareBar')}>
          <div class="tile cb-in">
            <span class="cb-names t-label-lg">
              <span class="cb-side"><span class="dot dot-a" aria-hidden="true" /> <Nm slug={picked[0]} /></span>
              <span class="muted cb-vs"> vs </span>
              {picked[1]
                ? <span class="cb-side"><span class="dot dot-b" aria-hidden="true" /> <Nm slug={picked[1]} /></span>
                : <span class="muted cb-side">{t('players.pickOne')}</span>}
            </span>
            <button type="button" class="pill pill-muted cb-clear" onClick={() => setPicked([])} aria-label={t('players.clear')} title={t('players.clear')}>
              <span aria-hidden="true">×</span><span class="cb-clear-txt">{t('players.clear')}</span>
            </button>
            {picked[1]
              ? <a class="btn btn-primary cb-go" href={localeHref(lang, compareHref(picked[0], picked[1]))}>{t('home.compareNow')} →</a>
              : <button type="button" class="btn btn-primary cb-go" disabled>{t('home.compareNow')} →</button>}
          </div>
        </div>
      )}
    </>
  );
}
