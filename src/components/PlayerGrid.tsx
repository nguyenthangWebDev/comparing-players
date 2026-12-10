import { useMemo, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { compareHref } from '../lib/pairs';
import { localeHref } from '../lib/paths';
import { initials, normalize } from '../lib/search';
import { formatValue } from '../lib/stats';
import { useTranslations, type Lang } from '../i18n';

export type PosGroup = 'fw' | 'mf' | 'df' | 'gk';
export interface PlayerCard {
  /** team = '' khi đã giải nghệ */
  slug: string; name: string; team: string; country: string; position: string; group: PosGroup;
  /** null = nguồn không có kiến tạo (vd. Wikipedia) */
  goals: number; assists: number | null; apps: number;
}

/** Lưới thẻ cầu thủ: tìm, lọc theo tuyến, chọn 2 người rồi so sánh. */
export default function PlayerGrid({ cards, lang, preselect = [], children }: {
  cards: PlayerCard[]; lang: Lang; preselect?: string[]; children?: ComponentChildren;
}) {
  const tr = useTranslations(lang);
  const { t } = tr;
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<PosGroup | 'all'>('all');
  const [status, setStatus] = useState<'all' | 'active' | 'retired'>('all');
  const statusOf = (c: PlayerCard) => (c.team ? 'active' : 'retired');
  const [picked, setPicked] = useState<string[]>(preselect.slice(0, 2));
  const groups = (['fw', 'mf', 'df', 'gk'] as const).filter((g) => cards.some((c) => c.group === g));
  // Thanh so sánh dùng bàn/trận: chỉ số mọi cầu thủ đều có, nên các thẻ so được với nhau
  const maxRate = Math.max(...cards.map((c) => (c.apps ? c.goals / c.apps : 0)), 0.01);

  const shown = useMemo(() => {
    const q = normalize(query.trim());
    return cards.filter((c) => (group === 'all' || c.group === group) && (status === 'all' || statusOf(c) === status)
      && (!q || normalize(`${c.name} ${c.team} ${c.country}`).includes(q)));
  }, [cards, query, group, status]);

  const toggle = (slug: string) => setPicked((cur) => {
    if (cur.includes(slug)) return cur.filter((s) => s !== slug);
    return cur.length < 2 ? [...cur, slug] : [cur[0], slug];
  });
  const nameOf = (slug: string) => cards.find((c) => c.slug === slug)?.name ?? '';

  return (
    <>
      <section aria-labelledby="players-heading" class="tile col gap-lg">
      {children}
      <div class="row wrap-row gap-md divider-top" style={{ paddingTop: '16px' }}>
        <label class="field grow" style={{ minWidth: '220px' }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="muted" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" stroke-linecap="round" /></svg>
          <span class="sr-only">{t('players.search')}</span>
          <input type="search" placeholder={t('players.search')} value={query} onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
        </label>
        <div class="row wrap-row gap-xs" role="group" aria-label={t('players.filter')}>
          <button type="button" class="pill pill-muted" aria-pressed={group === 'all'} onClick={() => setGroup('all')}>{t('filter.scope.all')}</button>
          {groups.map((g) => (
            <button key={g} type="button" class="pill pill-muted" aria-pressed={group === g} onClick={() => setGroup(g)}>{t(`players.group.${g}`)}</button>
          ))}
        </div>
        <div class="row wrap-row gap-xs" role="group" aria-label={t('players.status')}>
          {(['active', 'retired'] as const).map((s) => (
            <button key={s} type="button" class="pill pill-muted" aria-pressed={status === s} onClick={() => setStatus(status === s ? 'all' : s)}>
              {t(`players.status.${s}`)} <span class="muted num">{cards.filter((c) => statusOf(c) === s).length}</span>
            </button>
          ))}
        </div>
      </div>
      </section>

      <section aria-label={t('players.list')} class="bento bento-sm-2 bento-lg-3 player-grid">
        {shown.length === 0 && <p class="muted">{t('search.noResults')}</p>}
        {shown.map((c) => {
          const idx = picked.indexOf(c.slug);
          const side = idx === 0 ? 'a' : idx === 1 ? 'b' : null;
          const rate = c.apps ? c.goals / c.apps : 0;
          return (
            <article key={c.slug} class="tile tile-md col between gap-md" style={side ? { borderColor: `var(--${side})` } : undefined}>
              <div class="row between gap-sm" style={{ alignItems: 'flex-start' }}>
                <div class="row gap-md" style={{ minWidth: 0 }}>
                  <span class={`av av-44 ${side ? `av-${side}` : ''}`} aria-hidden="true">{initials(c.name)}</span>
                  <div class="col" style={{ minWidth: 0 }}>
                    <a href={localeHref(lang, `/players/${c.slug}/`)} class="ellipsis" style={{ textDecoration: 'none' }}>
                      <h2 class="t-hl-sm" style={{ display: 'inline' }}>{c.name}</h2>
                    </a>
                    <span class="t-body-sm muted ellipsis">
                      {c.team ? <span class="club-name">{c.team}</span> : <span class="retired-tag">{t('player.retired')}</span>} · {c.country}
                    </span>
                  </div>
                </div>
                <button type="button" class={`pill pill-sm shrink-0 ${side ? `pill-${side}` : ''}`} aria-pressed={side !== null} onClick={() => toggle(c.slug)}>
                  {side ? t('players.selected', { n: idx + 1 }) : t('players.select')}
                </button>
              </div>
              <div class="col gap-sm divider-top num">
                <div class="bento" style={{ gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: '8px' }}>
                  {([['goals', c.goals], ['assists', c.assists], ['apps', c.apps]] as const).map(([k, v], i) => (
                    <div key={k}>
                      <div class={`t-hl-lg ${i === 0 && side ? `c-${side}` : v === null ? 'muted' : ''}`}>{v === null ? '—' : tr.num(v)}</div>
                      <div class="t-label-sm muted">{t(`metric.${k}`)}</div>
                    </div>
                  ))}
                </div>
                <div class="row gap-sm">
                  <div class="hbar grow" aria-hidden="true"><i class={side ? `fill-${side}` : ''} style={{ width: `${(rate / maxRate) * 100}%` }} /></div>
                  <span class="t-label-sm muted shrink-0">{t('players.rate', { v: formatValue(rate, 'dec2', tr.tag) })}</span>
                </div>
              </div>
            </article>
          );
        })}
      </section>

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
