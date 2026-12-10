import { useState } from 'preact/hooks';
import { unpackScorers } from '../lib/home';
import { localeHref } from '../lib/paths';
import { formatValue } from '../lib/stats';
import { useTranslations, type Lang } from '../i18n';

type Scope = 0 | 1 | 2;
type Who = 'all' | 'active' | 'retired';
const SCOPES: [Scope, string][] = [[0, 'home.top.total'], [1, 'home.top.club'], [2, 'home.top.national']];

/** Top ghi bàn trong dữ liệu của site: chọn tổng / CLB / ĐTQG và mọi cầu thủ / đang thi đấu / đã giải nghệ. */
export default function TopScorers({ data, lang, sides, limit = 10 }: { data: string; lang: Lang; sides: [string, string]; limit?: number }) {
  const tr = useTranslations(lang);
  const { t } = tr;
  const [scope, setScope] = useState<Scope>(0);
  const [who, setWho] = useState<Who>('all');
  const [rows] = useState(() => unpackScorers(data));
  const shown = rows
    .filter((r) => who === 'all' || (who === 'active') === r.active)
    .sort((x, y) => y.goals[scope] - x.goals[scope] || x.apps[scope] - y.apps[scope])
    .slice(0, limit);
  const max = shown[0]?.goals[scope] || 1;
  const sideOf = (slug: string) => (slug === sides[0] ? 'a' : slug === sides[1] ? 'b' : null);

  return (
    <article class="tile tile-md col gap-md span-7" aria-labelledby="h-top">
      <div class="row wrap-row between gap-sm">
        <h3 id="h-top" class="t-hl-sm">{t('home.top')}</h3>
        <div class="row wrap-row gap-xs">
          <div class="seg" role="group" aria-label={t('home.top.scope')}>
            {SCOPES.map(([k, label]) => <button key={k} type="button" aria-pressed={scope === k} onClick={() => setScope(k)}>{t(label)}</button>)}
          </div>
          <div class="seg" role="group" aria-label={t('players.status')}>
            {(['all', 'active', 'retired'] as const).map((k) => (
              <button key={k} type="button" aria-pressed={who === k} onClick={() => setWho(k)}>{k === 'all' ? t('filter.scope.all') : t(`players.status.${k}`)}</button>
            ))}
          </div>
        </div>
      </div>
      <ol class="list top-list t-body-sm num">
        {shown.map((r, i) => {
          const side = sideOf(r.slug);
          return (
            <li key={r.slug}>
              <span class="muted top-rank">{i + 1}</span>
              <div class="col grow" style={{ gap: '4px', minWidth: 0 }}>
                <div class="row between gap-sm">
                  <a class="fw-500 ellipsis" href={localeHref(lang, `/players/${r.slug}/`)}>
                    {r.name}
                    {!r.active && <span class="muted retired-tag"> · {t('player.retired')}</span>}
                  </a>
                  <span class="row gap-sm shrink-0" style={{ alignItems: 'baseline' }}>
                    <span class="t-label-sm muted">{t('unit.perGame', { v: formatValue(r.apps[scope] ? r.goals[scope] / r.apps[scope] : 0, 'dec2', tr.tag) })}</span>
                    <span class={`t-hl-sm ${side ? `c-${side}` : ''}`}>{tr.num(r.goals[scope])}</span>
                  </span>
                </div>
                <div class="hbar" aria-hidden="true"><i class={side ? `fill-${side}` : ''} style={{ width: `${(r.goals[scope] / max) * 100}%` }} /></div>
              </div>
            </li>
          );
        })}
      </ol>
      <a class="t-label-sm muted link-more" href={localeHref(lang, '/players/')}>{t('home.top.more', { n: rows.length })} →</a>
    </article>
  );
}
