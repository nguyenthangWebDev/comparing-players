import Portrait from './Portrait';
import { useEffect, useState } from 'preact/hooks';
import { flipView, type AgeMode, type Cmp, type FeaturedView, type FeaturedViews, type Fr, type Orient } from '../lib/featured';
import { compareHref } from '../lib/pairs';
import { localeHref } from '../lib/paths';
import { formatValue, type MetricComparison } from '../lib/stats';
import { useTranslations, type Lang, type Translator } from '../i18n';
import MetricRow, { metricLead } from './MetricRow';

const BR_LABEL = { league: 'filter.comp.league', continental: 'filter.comp.continental', cups: 'filter.comp.cups', national: 'filter.scope.national' };

/** MetricRow/metricLead chỉ đọc nhãn, định dạng, chiều tốt hơn và giá trị. */
const asComparison = (c: Cmp) => ({ metric: { key: c.key, label: c.label, format: c.format, better: c.better }, a: c.a, b: c.b, winner: c.winner }) as unknown as MetricComparison;

function ScoreCell({ c, v, tr }: { c: Cmp; v: FeaturedView; tr: Translator }) {
  const { t } = tr;
  const max = Math.max(c.a ?? 0, c.b ?? 0) || 1;
  const win = c.winner === 'a' || c.winner === 'b' ? c.winner : null;
  const lead = metricLead(asComparison(c), tr);
  let pct: string | null = null;
  if (win && c.a && c.b) {
    const [w, l] = win === 'a' ? [c.a, c.b] : [c.b, c.a];
    pct = tr.num(c.better === 'lower' ? l / w - 1 : w / l - 1, { style: 'percent', maximumFractionDigits: 1 });
  }
  const winner = win ? v[win] : null;
  return (
    <div>
      <div class="row between gap-xs">
        <span class="t-label-sm upper muted">{t(c.label)}</span>
        {win && lead && <span class={`badge badge-${win}`}>{lead} {v[win].short}</span>}
      </div>
      <div class="score-nums">
        <span class={win === 'a' ? 'win-num c-a' : 'lose-num'}>{formatValue(c.a, c.format, tr.tag)}</span>
        <span class="t-label-sm muted">vs</span>
        <span class={win === 'b' ? 'win-num c-b' : 'lose-num'}>{formatValue(c.b, c.format, tr.tag)}</span>
      </div>
      <div class="dbar" aria-hidden="true">
        <span><i class={win === 'b' ? 'lose' : ''} style={{ width: `${((c.a ?? 0) / max) * 100}%` }} /></span>
        <span><i class={win === 'a' ? 'lose' : ''} style={{ width: `${((c.b ?? 0) / max) * 100}%` }} /></span>
      </div>
      <span class="row gap-xs t-body-sm muted">
        {winner && pct ? <><span class={`dot dot-${win}`} aria-hidden="true" />{t('home.ahead', { name: winner.last, pct })}</> : t('home.tied')}
      </span>
    </div>
  );
}

/**
 * Cặp nổi bật ở trang chủ. Mọi bản số liệu (giao hữu × cùng độ tuổi) đã tính sẵn lúc build, đổi bên chỉ là lật trái/phải;
 * các nút chỉ chọn bản hiện. Ô chọn nhanh ở đầu trang báo cặp đang chọn qua sự kiện `home:pair`,
 * nên bấm ⇄ ở trên thì phần này đổi bên theo ngay.
 */
export default function HomeFeatured({ views, frToggle, lang }: { views: FeaturedViews; frToggle: boolean; lang: Lang }) {
  const tr = useTranslations(lang);
  const { t } = tr;
  const [fr, setFr] = useState<Fr>('on');
  const [age, setAge] = useState<AgeMode>('career');
  const [or, setOr] = useState<Orient>('ab');
  const pickView = (f: Fr) => { const x = views[`${f}|${age}`]; return x && (or === 'ba' ? flipView(x) : x); };
  const v = pickView(fr)!;
  const base = views['on|career']!;

  useEffect(() => {
    const onPair = (e: Event) => {
      const { a, b } = (e as CustomEvent<{ a: string; b: string }>).detail;
      if (a === base.a.slug && b === base.b.slug) setOr('ab');
      else if (a === base.b.slug && b === base.a.slug) setOr('ba');
    };
    document.addEventListener('home:pair', onPair);
    return () => document.removeEventListener('home:pair', onPair);
  }, []);
  // Các ô phía dưới trang (top ghi bàn, kỷ lục…) tô màu theo bên trái/phải → đổi màu khi đổi bên
  useEffect(() => {
    document.querySelectorAll('[data-flip]').forEach((el) => el.classList.toggle('flip-sides', or === 'ba'));
  }, [or]);

  const report = (() => {
    const href = localeHref(lang, compareHref(v.a.slug, v.b.slug));
    const params = [fr === 'off' && 'friendlies=0', age === 'sameAge' && 'age=same'].filter(Boolean).join('&');
    return params ? href + (href.includes('?') ? '&' : '?') + params : href;
  })();
  const mode = age === 'sameAge' ? t('home.featured.sameAge', { n: v.ageLimit ?? 0 }) : t('home.mode.career');
  const off = frToggle ? pickView('off') : undefined;
  const on = pickView('on')!;
  const fmtGoals = (x: number | null) => (x === null ? '—' : tr.num(x));

  return (
    <>
      <section aria-labelledby="h-featured" class="tile tile-flush">
        <div class="tile-head">
          <div class="row wrap-row gap-md">
            <h2 id="h-featured" class="t-label-md upper">{t('home.featured')} · {mode}</h2>
            {v.leader
              ? <span class={`badge badge-${v.leader.side} num`}>{t('compare.leads', { name: v[v.leader.side].last, n: v.leader.n, total: v.decided })}</span>
              : <span class="badge badge-tie num">{t('compare.level', { a: v.wins[0], b: v.wins[1] })}</span>}
            <div class="seg" role="group" aria-label={t('home.mode.label')}>
              {(['career', 'sameAge'] as const).map((m) => (
                <button key={m} type="button" aria-pressed={age === m} onClick={() => setAge(m)}>{t(`home.mode.${m}`)}</button>
              ))}
            </div>
            {frToggle && (
              <div class="seg" role="group" aria-label={t('filter.friendlies')}>
                {(['on', 'off'] as const).map((k) => (
                  <button key={k} type="button" aria-pressed={fr === k} onClick={() => setFr(k)}>{t(`home.fr.${k}`)}</button>
                ))}
              </div>
            )}
          </div>
          <a class="link-more" href={report}>{t('home.featured.report')} →</a>
        </div>

        <div class="faceoff">
          {(['a', 'b'] as const).map((s, i) => {
            const p = v[s];
            return (
              <>
                {i === 1 && <div class="vs-wrap row" style={{ justifyContent: 'center' }}><span class="vs-chip">VS</span></div>}
                <a key={s} href={localeHref(lang, `/players/${p.slug}/`)} class={`face-card face-${s}`}>
                  <Portrait side={s} initials={p.short} path={p.photo} />
                  <span class={`face-badge face-badge-${s}`}><span class={`dot dot-${s}`} aria-hidden="true" /> {s.toUpperCase()} · {t('compare.wins', { n: v.wins[i], total: v.decided })}</span>
                  <h3 class="face-name">{p.name}</h3>
                  <p class="t-body-sm num face-sub">{p.country} · {p.life ?? t('unit.age', { n: p.age })}<br />{p.team || t('player.retired')}</p>
                </a>
              </>
            );
          })}
        </div>
        {age === 'sameAge' && (
          <p class="tile-body t-body-sm muted num age-note">{t('home.sameAge.note', { n: v.ageLimit ?? 0, n1: (v.ageLimit ?? 0) + 1, name: v.a.age <= v.b.age ? v.a.name : v.b.name })}</p>
        )}

        <div class="score-grid num">
          {v.score.map((c) => <ScoreCell key={c.key} c={c} v={v} tr={tr} />)}
        </div>
        <div class="tile-body bento bento-md-2">
          {v.extra.map((c) => <MetricRow key={c.key} c={asComparison(c)} tr={tr} short={[v.a.short, v.b.short]} />)}
        </div>
        {off && (
          <p class="tile-body t-body-sm muted num fr-note">
            {t('home.fr.note', {
              off: `${fmtGoals(off.national[0])} vs ${fmtGoals(off.national[1])}`,
              on: `${fmtGoals(on.national[0])} vs ${fmtGoals(on.national[1])}`,
            })}
          </p>
        )}
      </section>

      <section class="bento bento-12" aria-label={t('home.byComp')}>
        <article class="tile tile-flush span-7 col">
          <header class="tile-head">
            <h3 class="t-hl-sm">{t('home.byComp')}</h3>
            <span class="t-label-sm muted">{t('home.byComp.unit')}</span>
          </header>
          <div class="table-scroll">
            <table class="tbl">
              <thead>
                <tr>
                  <th scope="col">{t('table.competition')}</th>
                  <th scope="col" class="r"><span class="dot dot-a" aria-hidden="true" /> <abbr title={v.a.name}>{v.a.last}</abbr></th>
                  <th scope="col" class="r"><span class="dot dot-b" aria-hidden="true" /> <abbr title={v.b.name}>{v.b.last}</abbr></th>
                  <th scope="col" class="r">{t('table.ahead')}</th>
                </tr>
              </thead>
              <tbody>
                {v.breakdown.map((r) => {
                  const d = r.a.goals - r.b.goals;
                  return (
                    <tr key={r.key}>
                      <td class="fw-500">{t(BR_LABEL[r.key])}</td>
                      <td class={`r ${d > 0 ? 'c-a fw-600' : ''}`}>{tr.num(r.a.goals)}<span class="muted">/{tr.num(r.a.apps)}</span></td>
                      <td class={`r ${d < 0 ? 'c-b fw-600' : ''}`}>{tr.num(r.b.goals)}<span class="muted">/{tr.num(r.b.apps)}</span></td>
                      <td class={`r fw-600 ${d > 0 ? 'c-a' : d < 0 ? 'c-b' : 'muted'}`}>{d === 0 ? '=' : `+${tr.num(Math.abs(d))} ${d > 0 ? v.a.short : v.b.short}`}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </article>

        <article class="tile span-5 col gap-md num">
          <div class="row between">
            <h3 class="t-hl-sm">{t(v.styleFallback ? 'home.split' : 'home.style')}</h3>
            <span class="t-label-sm muted">{t(v.styleFallback ? (fr === 'off' ? 'home.split.note' : 'home.split.noteOn') : 'home.style.note')}</span>
          </div>
          <div class="col gap-md">
            {v.styleRows.map((r) => {
              const { a, b } = r;
              const fmt = (x: number | null) => (x === null ? '—' : r.dec ? formatValue(x, 'dec2', tr.tag) : tr.num(x));
              const max = Math.max(a ?? 0, b ?? 0) || 1;
              const aWin = a !== null && b !== null && a > b;
              const bWin = a !== null && b !== null && b > a;
              return (
                <div key={r.label} class="col" style={{ gap: '4px' }}>
                  <div class="row between" style={{ alignItems: 'baseline' }}>
                    <span class={`t-hl-sm ${aWin ? 'c-a' : a === null ? 'muted' : ''}`}>{fmt(a)}</span>
                    <span class="t-body-sm muted">{t(r.label)}</span>
                    <span class={`t-hl-sm ${bWin ? 'c-b' : b === null ? 'muted' : ''}`}>{fmt(b)}</span>
                  </div>
                  <div class="dbar" aria-hidden="true">
                    <span><i class={bWin ? 'lose' : ''} style={{ width: `${((a ?? 0) / max) * 100}%` }} /></span>
                    <span><i class={aWin ? 'lose' : ''} style={{ width: `${((b ?? 0) / max) * 100}%` }} /></span>
                  </div>
                </div>
              );
            })}
          </div>
          {v.styleMissing.length > 0 && !v.styleFallback && <p class="t-body-sm muted">{t('home.style.missing', { names: v.styleMissing.join(', ') })}</p>}
        </article>
      </section>
    </>
  );
}
