import { useEffect, useRef, useState } from 'preact/hooks';
import type { Player, SeasonRow } from '../lib/schema';
import type { BreakdownScope } from '../lib/season-breakdown';
import {
  featured, groupKeys, milestones, sortMilestones, tally, totals,
  type Metric, type Milestone, type Mode, type Side, type Side1, type SortMode,
} from '../lib/season-compare';
import { useTranslations, type Lang } from '../i18n';

const SORTS: SortMode[] = ['newest', 'oldest', 'diff', 'aHigh', 'bHigh'];
const INITIAL = 8;
type Item = { player: Player; rows: SeasonRow[]; side?: 'a' | 'b' };

const lastName = (p: Player) => p.name.trim().split(/\s+/).slice(-1)[0];

/**
 * Mục "Theo mùa" của trang so sánh: mỗi mùa/tuổi một hàng Mốc · A · B · Chênh lệch.
 * Thẻ nổi bật = mốc chênh lệch tuyệt đối lớn nhất (tính trên mọi mốc, kể cả ngoài 8 hàng đầu).
 * `lock`: phạm vi của bộ lọc toàn trang (CLB/Đội tuyển) — khi khác "all" thì bảng chỉ hiện phạm vi đó.
 */
export default function SeasonCompare({ items, lang, lock = null }: { items: Item[]; lang: Lang; lock?: BreakdownScope | null }) {
  const tr = useTranslations(lang);
  const { t } = tr;
  const [L, R] = items;
  const has = (s: BreakdownScope) => items.some((it) => it.rows.some((r) => r.teamType === s));
  const available = (['club', 'national'] as const).filter((s) => has(s) && (!lock || s === lock));
  const [tab, setTab] = useState<BreakdownScope>('club');
  const scope: BreakdownScope = available.includes(tab) ? tab : available[0] ?? lock ?? 'club';
  const [mode, setMode] = useState<Mode>('season');
  const [metric, setMetric] = useState<Metric>('goals');
  const [sort, setSort] = useState<SortMode>('newest');
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [all, setAll] = useState(false);
  const focusKey = useRef<string | null>(null);
  const names: [string, string] = [lastName(L.player), lastName(R.player)];

  const list = milestones(L.player, L.rows, R.player, R.rows, scope, mode, metric);
  const sorted = sortMilestones(list, sort);
  const shown = all ? sorted : sorted.slice(0, INITIAL);
  const feat = featured(list);
  const sum = tally(list);
  const tot = totals(list, metric);
  const cols = groupKeys(scope, list);
  const mark = (m: Milestone) => (mode === 'age' ? tr.t('table.age') + ' ' + m.key : m.key);

  useEffect(() => {
    const k = focusKey.current;
    if (!k) return;
    focusKey.current = null;
    const el = document.getElementById(`sc-${k}`);
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    (el as HTMLElement | null)?.focus({ preventScroll: true });
  });

  const fmt = (v: number | null) =>
    v === null ? '—' : metric === 'goals' ? tr.num(v) : tr.num(v, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtD = (v: number) => fmt(v);

  const goTo = (m: Milestone) => {
    if (sorted.indexOf(m) >= INITIAL) setAll(true);
    setOpen((s) => new Set(s).add(m.key));
    focusKey.current = m.key;
  };
  const toggle = (k: string) => setOpen((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setOpen(new Set()); setAll(false); };

  const cell = (s: Side1 | null, v: number | null, m: Milestone, side: Side) => {
    const win = m.lead === side;
    const max = Math.max(m.va ?? 0, m.vb ?? 0) || 1;
    return (
      <td class={`r sc-val ${win ? `sc-win sc-win-${side}` : ''}`}>
        {v === null ? (
          <span class="sc-num muted" title={t('season.detail.none')}>—</span>
        ) : (
          <>
            <span class={`sc-num ${win ? `c-${side}` : ''}`}>{fmt(v)}</span>
            <span class="sc-bar" aria-hidden="true"><i class={`bar-${side}`} style={{ width: `${(v / max) * 100}%` }} /></span>
          </>
        )}
        {s && <span class="sc-apps">{t('season.apps', { n: tr.num(s.apps) })}</span>}
      </td>
    );
  };
  const diffText = (m: Milestone) => {
    if (m.comparable) return m.lead ? t('season.lead', { name: names[m.lead === 'a' ? 0 : 1], d: fmtD(m.diff!) }) : t('season.tied');
    if (m.va === null && m.vb === null) return t('season.missingBoth');
    return m.va === null ? t('season.missingA') : t('season.missingB');
  };

  return (
    <div class="col sc">
      <div class="row between wrap-row gap-sm season-bar">
        <div class="row wrap-row gap-sm">
          {available.length > 1 ? (
            <div class="seg" role="group" aria-label={t('filter.scope')}>
              {available.map((s) => (
                <button type="button" key={s} aria-pressed={scope === s} onClick={() => reset(setTab)(s)}>{t(`filter.scope.${s}`)}</button>
              ))}
            </div>
          ) : <span class="t-label-md">{t(`filter.scope.${scope}`)}</span>}
          <div class="seg" role="group" aria-label={t('season.view')}>
            {(['season', 'age'] as const).map((v) => (
              <button type="button" key={v} aria-pressed={mode === v} onClick={() => reset(setMode)(v)}>{t(`season.view.${v}`)}</button>
            ))}
          </div>
          <div class="seg" role="group" aria-label={t('season.metric')}>
            {(['goals', 'ratio'] as const).map((v) => (
              <button type="button" key={v} aria-pressed={metric === v} onClick={() => reset(setMetric)(v)}>{t(`season.metric.${v}`)}</button>
            ))}
          </div>
        </div>
        <label class="row gap-xs sc-sort">
          <span class="t-label-sm muted">{t('season.sort')}</span>
          <select class="select" value={sort} onChange={(e) => reset(setSort)((e.target as HTMLSelectElement).value as SortMode)}>
            {SORTS.map((s) => <option key={s} value={s}>{t(`season.sort.${s}`)}</option>)}
          </select>
        </label>
      </div>

      {feat && (
        <div class="sc-feat" role="group" aria-label={t('season.feat.label')}>
          <div class="col gap-xs">
            <span class="t-label-sm upper muted">{t('season.feat.label')}</span>
            <strong class="t-hl-sm">{mark(feat)}</strong>
            <span class={`t-label-md c-${feat.lead}`}>{t('season.lead', { name: names[feat.lead === 'a' ? 0 : 1], d: fmtD(feat.diff!) })}</span>
          </div>
          <div class="sc-feat-nums num">
            <span><b class={feat.lead === 'a' ? 'c-a' : ''}>{fmt(feat.va)}</b><small>{names[0]} · {t('season.apps', { n: tr.num(feat.a!.apps) })}</small></span>
            <span><b class={feat.lead === 'b' ? 'c-b' : ''}>{fmt(feat.vb)}</b><small>{names[1]} · {t('season.apps', { n: tr.num(feat.b!.apps) })}</small></span>
          </div>
          <button type="button" class="pill" onClick={() => goTo(feat)}>{t('season.feat.go')}</button>
        </div>
      )}

      {sum.a + sum.tie + sum.b > 0 && (
        <div class="sc-tally" role="group" aria-label={t('season.tally')}>
          <div class="sc-tile sc-tile-a"><b class="num">{sum.a}</b><span>{t('season.tally.lead', { name: names[0] })}</span></div>
          <div class="sc-tile"><b class="num">{sum.tie}</b><span>{t('season.tally.tie')}</span></div>
          <div class="sc-tile sc-tile-b"><b class="num">{sum.b}</b><span>{t('season.tally.lead', { name: names[1] })}</span></div>
        </div>
      )}

      <div class="table-scroll sc-scroll">
        <table class="tbl tbl-sc">
          <caption class="sr-only">{t('compare.seasons')} · {t(`filter.scope.${scope}`)} · {t(`season.metric.${metric}`)}</caption>
          <thead>
            <tr>
              <th scope="col">{t(mode === 'age' ? 'season.mark.age' : 'season.mark.season')}</th>
              <th scope="col" class="r"><span class="row gap-xs jr"><span class="dot dot-a" aria-hidden="true" />{names[0]}</span></th>
              <th scope="col" class="r"><span class="row gap-xs jr"><span class="dot dot-b" aria-hidden="true" />{names[1]}</span></th>
              <th scope="col" class="r">{t('season.col.diff')}</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={4} class="muted">{t('compare.empty')}</td></tr>}
            {shown.map((m) => {
              const isOpen = open.has(m.key);
              return [
                <tr key={m.key} class={isOpen ? 'sc-open' : ''}>
                  <th scope="row" class="sc-mark">
                    <button type="button" id={`sc-${m.key}`} class="sc-toggle" aria-expanded={isOpen} aria-controls={`scd-${m.key}`}
                      aria-label={t(isOpen ? 'season.collapse.row' : 'season.expand', { mark: mark(m) })} onClick={() => toggle(m.key)}>
                      <span class="sc-chev" aria-hidden="true">{isOpen ? '▾' : '▸'}</span>
                      <span>{m.key}</span>
                    </button>
                  </th>
                  {cell(m.a, m.va, m, 'a')}
                  {cell(m.b, m.vb, m, 'b')}
                  <td class={`r sc-diff ${m.lead ? `c-${m.lead}` : 'muted'}`}>{diffText(m)}</td>
                </tr>,
                isOpen && (
                  <tr key={`${m.key}-d`} class="sc-detail" id={`scd-${m.key}`}>
                    <td colSpan={4}>
                      {cols.length === 0 ? <span class="muted">{t('season.detail.none')}</span> : (
                        <dl class="sc-groups">
                          {cols.map((k) => (
                            <div key={k}>
                              <dt>{t(`season.col.${k}`)}</dt>
                              <dd class="num">
                                <span class="c-a">{m.a?.by[k] ? `${tr.num(m.a.by[k]!.goals)} (${tr.num(m.a.by[k]!.apps)})` : '–'}</span>
                                <span class="c-b">{m.b?.by[k] ? `${tr.num(m.b.by[k]!.goals)} (${tr.num(m.b.by[k]!.apps)})` : '–'}</span>
                              </dd>
                            </div>
                          ))}
                        </dl>
                      )}
                    </td>
                  </tr>
                ),
              ];
            })}
          </tbody>
          {list.length > 0 && (
            <tfoot>
              <tr>
                <th scope="row">{t('season.totalLabel', { n: list.length })}</th>
                <td class={`r sc-val ${tot.lead === 'a' ? 'sc-win sc-win-a' : ''}`}><span class="sc-num">{fmt(tot.a)}</span>{tot.aApps !== null && <span class="sc-apps">{t('season.apps', { n: tr.num(tot.aApps) })}</span>}</td>
                <td class={`r sc-val ${tot.lead === 'b' ? 'sc-win sc-win-b' : ''}`}><span class="sc-num">{fmt(tot.b)}</span>{tot.bApps !== null && <span class="sc-apps">{t('season.apps', { n: tr.num(tot.bApps) })}</span>}</td>
                <td class={`r sc-diff ${tot.lead ? `c-${tot.lead}` : 'muted'}`}>
                  {tot.diff === null ? '—' : tot.lead ? t('season.lead', { name: names[tot.lead === 'a' ? 0 : 1], d: fmtD(tot.diff) }) : t('season.tied')}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {list.length > INITIAL && (
        <div class="row" style={{ justifyContent: 'center', padding: '8px 0 14px' }}>
          <button type="button" class="pill" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? t('season.showLess') : t('season.showAll', { n: list.length })}
          </button>
        </div>
      )}
      {sum.a + sum.tie + sum.b === 0 && list.length > 0 && <p class="t-body-sm muted age-summary">{t('season.noCmp')}</p>}
    </div>
  );
}
