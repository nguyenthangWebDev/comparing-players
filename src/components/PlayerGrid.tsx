import { useMemo, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { compareHref } from '../lib/pairs';
import { localeHref } from '../lib/paths';
import { initials, normalize } from '../lib/search';
import { formatValue } from '../lib/stats';
import { useTranslations, type Lang } from '../i18n';

export type PosGroup = 'fw' | 'mf' | 'df' | 'gk';
export interface PlayerCard {
  slug: string; name: string;
  /** '' khi đã giải nghệ */
  team: string;
  country: string; position: string; group: PosGroup;
  /** null = nguồn không có kiến tạo (vd. Wikipedia) */
  goals: number; assists: number | null; apps: number;
  /** Bàn cho đội tuyển */
  national: number;
  age: number;
  /** Năm bắt đầu / kết thúc sự nghiệp CLB (năm bắt đầu mùa) */
  from: number; to: number;
  /** Bàn thắng theo năm, từ `from` tới `to` (0 nếu năm đó không có bàn) */
  trend: number[];
}

type Status = 'all' | 'active' | 'retired';
type SortKey = 'goals' | 'rate' | 'apps' | 'national' | 'young' | 'name';
const SORTS: SortKey[] = ['goals', 'rate', 'apps', 'national', 'young', 'name'];
const rateOf = (c: PlayerCard) => (c.apps ? c.goals / c.apps : 0);
const SORT_FN: Record<SortKey, (a: PlayerCard, b: PlayerCard) => number> = {
  goals: (a, b) => b.goals - a.goals,
  rate: (a, b) => rateOf(b) - rateOf(a),
  apps: (a, b) => b.apps - a.apps,
  national: (a, b) => b.national - a.national,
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

/** Danh sách cầu thủ: tìm, lọc, sắp xếp, xem dạng thẻ hoặc bảng, chọn 2 người rồi so sánh. */
export default function PlayerGrid({ cards, lang, preselect = [], children }: {
  cards: PlayerCard[]; lang: Lang; preselect?: string[]; children?: ComponentChildren;
}) {
  const tr = useTranslations(lang);
  const { t } = tr;
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<PosGroup | 'all'>('all');
  const [status, setStatus] = useState<Status>('all');
  const [sort, setSort] = useState<SortKey>('goals');
  const [view, setView] = useState<'cards' | 'table'>('cards');
  const [picked, setPicked] = useState<string[]>(preselect.slice(0, 2));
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
      {key ? <button type="button" class={`th-sort ${sort === key ? 'on' : ''}`} onClick={() => setSort(key)}>{label}{sort === key ? ' ↓' : ''}</button> : label}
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
          <input type="search" placeholder={t('players.search')} value={query} onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
        </label>
        <div class="seg" role="group" aria-label={t('players.status')}>
          {(['all', 'active', 'retired'] as const).map((s) => (
            <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)}>
              {s === 'all' ? t('filter.scope.all') : t(`players.status.${s}`)} <span class="seg-n num">{counts[s]}</span>
            </button>
          ))}
        </div>
        <div class="seg" role="group" aria-label={t('players.filter')}>
          <button type="button" aria-pressed={group === 'all'} onClick={() => setGroup('all')}>{t('players.group.all')}</button>
          {groups.map((g) => (
            <button key={g} type="button" aria-pressed={group === g} onClick={() => setGroup(g)}>{t(`players.group.${g}`)}</button>
          ))}
        </div>
        <label class="row gap-xs t-label-sm muted">
          {t('players.sort')}
          <select class="select" value={sort} onChange={(e) => setSort((e.target as HTMLSelectElement).value as SortKey)}>
            {SORTS.map((s) => <option key={s} value={s}>{t(`players.sort.${s}`)}</option>)}
          </select>
        </label>
        <div class="seg" role="group" aria-label={t('players.view')}>
          {(['cards', 'table'] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>{t(`players.view.${v}`)}</button>
          ))}
        </div>
      </div>

      <p class="t-body-sm muted" aria-live="polite">{t('players.showing', { n: shown.length, total: cards.length })}</p>

      {shown.length === 0 && <p class="muted">{t('search.noResults')}</p>}

      {view === 'cards' ? (
        <section aria-label={t('players.list')} class="bento bento-sm-2 bento-lg-3 player-grid">
          {shown.map((c, rank) => {
            const side = sideOf(c.slug);
            return (
              <article key={c.slug} class={`tile tile-md col gap-md pcard ${side ? `pcard-${side}` : ''}`}>
                <div class="row between gap-sm" style={{ alignItems: 'flex-start' }}>
                  <div class="row gap-md" style={{ minWidth: 0 }}>
                    <span class={`av av-44 ${side ? `av-${side}` : ''}`} aria-hidden="true">{initials(c.name)}</span>
                    <div class="col" style={{ minWidth: 0, gap: '2px' }}>
                      <a href={localeHref(lang, `/players/${c.slug}/`)} class="ellipsis pcard-name">
                        <span class="rank num">{rank + 1}</span>
                        <h2 class="t-hl-sm" style={{ display: 'inline' }}>{c.name}</h2>
                      </a>
                      <span class="t-body-sm ellipsis row gap-xs">{sub(c)}</span>
                      <span class="t-label-sm muted">{c.position} · {c.country} · {t('unit.age', { n: c.age })}</span>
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
            <table class="tbl players-tbl">
              <caption class="sr-only">{t('players.list')}</caption>
              <thead>
                <tr>
                  {th(null, '#', 'r')}
                  {th('name', t('players.col.player'))}
                  {th(null, t('players.col.pos'))}
                  {th('young', t('table.age'), 'r')}
                  {th(null, t('players.col.career'))}
                  {th('apps', t('table.apps'), 'r')}
                  {th('goals', t('table.goals'), 'r')}
                  {th('rate', t('metric.goalsPerGame'), 'r')}
                  {th('national', t('players.stat.national'), 'r')}
                  {th(null, '')}
                </tr>
              </thead>
              <tbody>
                {shown.map((c, rank) => {
                  const side = sideOf(c.slug);
                  return (
                    <tr key={c.slug} class={side ? `row-${side}` : ''}>
                      <td class="r muted num">{rank + 1}</td>
                      <td>
                        <a href={localeHref(lang, `/players/${c.slug}/`)} class="fw-600">{c.name}</a>
                        <div class="t-label-sm row gap-xs">{sub(c)}<span class="muted">· {c.country}</span></div>
                      </td>
                      <td class="muted">{c.position}</td>
                      <td class="r num">{c.age}</td>
                      <td class="muted num">{career(c)}</td>
                      <td class="r num">{tr.num(c.apps)}</td>
                      <td class={`r num fw-600 ${side ? `c-${side}` : ''}`}>{tr.num(c.goals)}</td>
                      <td class="r num">{formatValue(rateOf(c), 'dec2', tr.tag)}</td>
                      <td class="r num">{tr.num(c.national)}</td>
                      <td class="r"><SelectBtn c={c} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {picked.length > 0 && (
        <div class="compare-bar" role="region" aria-label={t('players.compareBar')}>
          <div class="tile tile-md row wrap-row between gap-md">
            <span class="row wrap-row gap-sm t-label-lg">
              <span class="dot dot-a" aria-hidden="true" /> {nameOf(picked[0])}
              <span class="muted">vs</span>
              {picked[1]
                ? <><span class="dot dot-b" aria-hidden="true" /> {nameOf(picked[1])}</>
                : <span class="muted">{t('players.pickOne')}</span>}
            </span>
            <span class="row gap-sm">
              <button type="button" class="pill pill-muted" onClick={() => setPicked([])}>{t('players.clear')}</button>
              {picked[1]
                ? <a class="btn btn-primary" href={localeHref(lang, compareHref(picked[0], picked[1]))}>{t('home.compareNow')} →</a>
                : <button type="button" class="btn btn-primary" disabled>{t('home.compareNow')} →</button>}
            </span>
          </div>
        </div>
      )}
    </>
  );
}
