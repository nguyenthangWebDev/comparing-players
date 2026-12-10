import { useEffect, useState } from 'preact/hooks';
import type { Player } from '../lib/schema';
import { compareHref } from '../lib/pairs';
import { RELATIVE_LINKS, localeHref } from '../lib/paths';
import { useTranslations, type Lang } from '../i18n';
import CompareView from './CompareView';
import ComparePicker from './ComparePicker';
import type { PlayerOption } from './PlayerSearch';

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
    // Chưa chọn cặp (hoặc cặp không hợp lệ): hiện luôn cặp gợi ý thay vì trang trống
    const [x, y] = qa && qb && qa !== qb ? [qa, qb] : [defaultA, defaultB];
    setA(x);
    setB(y);
    load(x, y);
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

  const go = (x: string, y: string) => {
    setA(x); setB(y);
    const target = localeHref(lang, compareHref(x, y));
    // Cặp dựng sẵn có trang riêng → chuyển hẳn sang đó; còn lại ở yên trang này và nạp dữ liệu.
    if (!target.includes('?a=')) { location.href = target; return; }
    history.replaceState(null, '', location.pathname + '?' + new URLSearchParams({ a: x, b: y }).toString());
    load(x, y);
  };

  return (
    <div class="col gap-lg">
      {a && b && <ComparePicker players={players} lang={lang} a={a} b={b} onGo={go} />}

      {state.status === 'loading' && <p class="tile muted" aria-live="polite">{t('compare.any.loading')}</p>}
      {state.status === 'error' && <p class="banner" role="alert">⚠ {t('compare.any.error')}</p>}
      {state.status === 'ready' && (
        <CompareView key={`${state.a.slug}|${state.b.slug}`} a={state.a} b={state.b} nowIso={nowIso} lang={lang} />
      )}
    </div>
  );
}
