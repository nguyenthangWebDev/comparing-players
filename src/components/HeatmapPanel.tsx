import { useEffect, useMemo, useState } from 'preact/hooks';
import { RELATIVE_LINKS } from '../lib/paths';
import { heatCeiling, heatKeys, heatView, type HeatData } from '../lib/heatmap';
import { useTranslations, type Lang } from '../i18n';

const dataUrl = (slug: string) =>
  RELATIVE_LINKS ? new URL(`data/heatmaps/${slug}.json`, document.baseURI).toString() : `/data/heatmaps/${slug}.json`;
const logoUrl = () => (RELATIVE_LINKS ? new URL('statsbomb-logo.svg', document.baseURI).toString() : '/statsbomb-logo.svg');

type Mode = 'actions' | 'shots';
interface Who { slug: string; name: string; side?: 'a' | 'b'; /** Có dữ liệu (tránh tải file không tồn tại). Mặc định: có. */ has?: boolean }

/** Sân 120 × 80 (hệ toạ độ StatsBomb): các đường kẻ vẽ bằng SVG. */
function Pitch() {
  return (
    <g fill="none" stroke="currentColor" stroke-width="0.4" opacity="0.55">
      <rect x="0" y="0" width="120" height="80" />
      <line x1="60" y1="0" x2="60" y2="80" />
      <circle cx="60" cy="40" r="9.15" />
      <rect x="0" y="18" width="18" height="44" />
      <rect x="102" y="18" width="18" height="44" />
      <rect x="0" y="30" width="6" height="20" />
      <rect x="114" y="30" width="6" height="20" />
      <path d="M18 33.5 A9.15 9.15 0 0 1 18 46.5" />
      <path d="M102 33.5 A9.15 9.15 0 0 0 102 46.5" />
    </g>
  );
}

function PitchMap({ view: v, mode, side, cols, rows }: {
  view: NonNullable<ReturnType<typeof heatView>>; mode: Mode; side: 'a' | 'b'; cols: number; rows: number;
}) {
  const cw = 120 / cols, ch = 80 / rows;
  const cells = mode === 'actions' ? v.actions : v.shots;
  const max = useMemo(() => heatCeiling(cells), [cells]);
  const color = `var(--${side})`;
  return (
    <svg viewBox="-2 -2 124 84" class="pitch" role="img" aria-hidden="true">
      <defs><filter id={`blur-${side}`} x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="2.2" /></filter></defs>
      <g class="pitch-lines"><Pitch /></g>
      {mode === 'actions' ? (
        <g filter={`url(#blur-${side})`}>
          {cells.map((n, i) => n > 0 && (
            <rect key={i} x={(i % cols) * cw} y={Math.floor(i / cols) * ch} width={cw} height={ch} fill={color}
              opacity={Math.min(1, Math.sqrt(n / max)) * 0.9} />
          ))}
        </g>
      ) : (
        <g>
          {cells.map((n, i) => n > 0 && (
            <g key={i}>
              <circle cx={(i % cols) * cw + cw / 2} cy={Math.floor(i / cols) * ch + ch / 2} r={Math.min(4.5, 1.1 + Math.sqrt(n) * 0.7)}
                fill={color} opacity={0.55} />
              {v.goals[i] > 0 && (
                <circle cx={(i % cols) * cw + cw / 2} cy={Math.floor(i / cols) * ch + ch / 2} r={Math.min(4.8, 1.4 + Math.sqrt(v.goals[i]) * 0.7)}
                  fill="none" stroke="var(--text)" stroke-width="0.7" />
              )}
            </g>
          ))}
        </g>
      )}
    </svg>
  );
}

/**
 * Bản đồ nhiệt từ dữ liệu sự kiện của StatsBomb Open Data (chỉ một phần số trận — luôn ghi rõ số trận).
 * Một hoặc hai cầu thủ; chọn giải và loại pha bóng dùng chung. Dữ liệu tải khi người dùng cuộn tới.
 */
export default function HeatmapPanel({ who, lang }: { who: Who[]; lang: Lang }) {
  const { t, num } = useTranslations(lang);
  const [data, setData] = useState<Record<string, HeatData | null> | null>(null);
  const [key, setKey] = useState('all');
  const [mode, setMode] = useState<Mode>('actions');
  // Logo chính thức của StatsBomb do chủ site bỏ vào public/statsbomb-logo.svg; chưa có thì ghi tên bằng chữ
  const [logoOk, setLogoOk] = useState(false);
  useEffect(() => {
    const img = new Image();
    img.onload = () => setLogoOk(true);
    img.src = logoUrl();
  }, []);
  const ids = who.map((w) => w.slug).join('|');

  useEffect(() => {
    let live = true;
    setData(null);
    Promise.all(who.map((w) => (w.has === false ? Promise.resolve(null) : fetch(dataUrl(w.slug)).then((r) => (r.ok ? (r.json() as Promise<HeatData>) : null)).catch(() => null))))
      .then((ds) => { if (live) setData(Object.fromEntries(who.map((w, i) => [w.slug, ds[i]]))); });
    return () => { live = false; };
  }, [ids]);

  const list = data ? who.map((w) => data[w.slug]) : [];
  const keys = useMemo(() => heatKeys(list), [data]);
  if (data && list.every((d) => !d)) return null; // không ai có dữ liệu → không hiện mục này

  const comp = (k: string) => (k === 'all' ? t('heat.comp.all') : k);
  return (
    <section id="heatmap" class="tile col gap-md" aria-labelledby="h-heat">
      <div class="row between wrap-row gap-md">
        <div class="col gap-xs">
          <h2 id="h-heat" class="t-hl-md">{t('heat.title')}</h2>
          <p class="t-body-sm muted">{t('heat.sub')}</p>
        </div>
        <div class="row wrap-row gap-sm">
          <div class="seg" role="group" aria-label={t('heat.mode')}>
            {(['actions', 'shots'] as const).map((m) => (
              <button type="button" key={m} aria-pressed={mode === m} onClick={() => setMode(m)}>{t(`heat.mode.${m}`)}</button>
            ))}
          </div>
          {keys.length > 1 && (
            <label>
              <span class="sr-only">{t('filter.competition')}</span>
              <select class="select" value={key} onChange={(e) => setKey((e.target as HTMLSelectElement).value)}>
                {['all', ...keys].map((k) => <option key={k} value={k}>{comp(k)}</option>)}
              </select>
            </label>
          )}
        </div>
      </div>

      {!data ? <p class="muted" aria-live="polite">{t('compare.any.loading')}</p> : (
        <div class={who.length > 1 ? 'bento bento-md-2' : ''}>
          {who.map((w, i) => {
            const d = list[i];
            const v = d ? heatView(d, key) : null;
            const side = w.side ?? 'a';
            return (
              <figure class="col gap-sm heat-fig" key={w.slug}>
                {who.length > 1 && <figcaption class="row gap-sm t-label-md"><span class={`dot dot-${side}`} aria-hidden="true" />{w.name}</figcaption>}
                {v ? (
                  <>
                    <div class="pitch-wrap">
                      <PitchMap view={v} mode={mode} side={side} cols={d!.cols} rows={d!.rows} />
                      <span class="pitch-dir" aria-hidden="true">{t('heat.attack')} →</span>
                    </div>
                    <p class="t-body-sm muted num">
                      {mode === 'actions'
                        ? t('heat.summary.actions', { n: num(v.actions.reduce((s, x) => s + x, 0)), m: num(v.matches) })
                        : t('heat.summary.shots', { n: num(v.shots.reduce((s, x) => s + x, 0)), g: num(v.goals.reduce((s, x) => s + x, 0)), m: num(v.matches) })}
                      {' · '}{v.seasons.length > 4 ? `${v.seasons[0]} – ${v.seasons[v.seasons.length - 1]}` : v.seasons.join(', ')}
                    </p>
                  </>
                ) : (
                  <p class="banner">{d ? t('heat.noComp', { name: w.name, comp: comp(key) }) : t('heat.none', { name: w.name })}</p>
                )}
              </figure>
            );
          })}
        </div>
      )}

      <p class="t-body-sm muted">{mode === 'shots' ? t('heat.shots.legend') : t('heat.actions.legend')} {t('heat.note')}</p>
      <p class="t-body-sm muted row gap-sm wrap-row heat-credit">
        <span>{t('heat.credit')}</span>
        <a href="https://statsbomb.com" target="_blank" rel="noopener">
          {logoOk ? <img src={logoUrl()} alt="StatsBomb" height="18" /> : <strong>StatsBomb</strong>}
        </a>
      </p>
    </section>
  );
}
