import { useEffect, useState } from 'preact/hooks';
import type { Player } from '../lib/schema';
import { compareHref } from '../lib/pairs';
import { RELATIVE_LINKS, localeHref } from '../lib/paths';
import { useTranslations, type Lang } from '../i18n';
import CompareView from './CompareView';
import { PlayerPickers, type PlayerOption } from './PlayerSearch';

interface Props {
  players: PlayerOption[];
  lang: Lang;
  nowIso: string;
  /** Cặp gợi ý khi URL chưa chọn ai. */
  defaultA: string;
  defaultB: string;
}

/** File JSON tĩnh của một cầu thủ (pages/data/players/[slug].json.ts). */
const dataUrl = (slug: string) =>
  RELATIVE_LINKS ? new URL(`data/players/${slug}.json`, document.baseURI).toString() : `/data/players/${slug}.json`;

type State = { status: 'idle' } | { status: 'loading' } | { status: 'error' } | { status: 'ready'; a: Player; b: Player };

/**
 * Trang so sánh chung cho mọi cặp không được dựng sẵn: đọc ?a=…&b=…, nạp dữ liệu hai cầu thủ
 * rồi hiển thị CompareView y như trang dựng sẵn.
 */
export default function CompareLoader({ players, lang, nowIso, defaultA, defaultB }: Props) {
  const tr = useTranslations(lang);
  const { t } = tr;
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [state, setState] = useState<State>({ status: 'idle' });
  const known = (s: string | null) => (s && players.some((p) => p.slug === s) ? s : '');

  // Đọc cặp từ URL lúc mở trang
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const qa = known(q.get('a'));
    const qb = known(q.get('b'));
    setA(qa || defaultA);
    setB(qb || defaultB);
    if (qa && qb && qa !== qb) load(qa, qb);
  }, []);

  async function load(x: string, y: string) {
    setState({ status: 'loading' });
    try {
      const [pa, pb] = await Promise.all([x, y].map((s) => fetch(dataUrl(s)).then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json() as Promise<Player>;
      })));
      document.title = t('seo.compare.title', { a: pa.name, b: pb.name });
      setState({ status: 'ready', a: pa, b: pb });
    } catch {
      setState({ status: 'error' });
    }
  }

  const ready = Boolean(a && b && a !== b);
  const go = (e: Event) => {
    e.preventDefault();
    if (!ready) return;
    const target = localeHref(lang, compareHref(a, b));
    // Cặp dựng sẵn có trang riêng → chuyển hẳn sang đó; còn lại ở yên trang này và nạp dữ liệu.
    if (!target.includes('?a=')) { location.href = target; return; }
    const params = new URLSearchParams({ a, b });
    history.replaceState(null, '', location.pathname + '?' + params.toString());
    load(a, b);
  };

  return (
    <div class="col gap-lg">
      <form class="tile col gap-md" onSubmit={go}>
        <span class="t-label-md upper muted">{t('home.quick')}</span>
        <PlayerPickers players={players} lang={lang} a={a} b={b} setA={setA} setB={setB} />
        <div class="row between gap-md wrap-row">
          <span class="t-body-sm muted">{t('compare.any.hint', { n: players.length })}</span>
          <button type="submit" class="btn btn-primary" disabled={!ready}>
            {ready ? `${t('home.compareNow')} →` : a && a === b ? t('search.same') : t('search.pickTwo')}
          </button>
        </div>
      </form>

      {state.status === 'loading' && <p class="tile muted" aria-live="polite">{t('compare.any.loading')}</p>}
      {state.status === 'error' && <p class="banner" role="alert">⚠ {t('compare.any.error')}</p>}
      {state.status === 'ready' && (
        <CompareView key={`${state.a.slug}|${state.b.slug}`} a={state.a} b={state.b} nowIso={nowIso} lang={lang} />
      )}
    </div>
  );
}
