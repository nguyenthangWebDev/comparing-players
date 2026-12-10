import { useEffect, useState } from 'preact/hooks';
import { compareHref } from '../lib/pairs';
import { localeHref } from '../lib/paths';
import { useTranslations, type Lang } from '../i18n';
import { PlayerPickers, type PlayerOption } from './PlayerSearch';

/** CompareView phát sự kiện này khi người dùng bấm ⇄ trên thẻ cầu thủ. */
export const SWAP_EVENT = 'compare:swap';

interface Props {
  players: PlayerOption[];
  lang: Lang;
  /** Cặp đang hiển thị (thứ tự URL chuẩn). */
  a: string;
  b: string;
  /** Không truyền: chuyển trang tới cặp mới. Có truyền: trang cha tự nạp (CompareLoader). */
  onGo?: (a: string, b: string) => void;
}

/** Thanh chọn 2 cầu thủ trên đầu mọi trang so sánh — đổi một hoặc cả hai bên rồi bấm So sánh. */
export default function ComparePicker({ players, lang, a: initA, b: initB, onGo }: Props) {
  const { t } = useTranslations(lang);
  const [cur, setCur] = useState<[string, string]>([initA, initB]);
  const [a, setA] = useState(initA);
  const [b, setB] = useState(initB);

  // Đồng bộ với cặp đang xem: trang dựng sẵn có thể đảo bên (?swap=1) và nút ⇄ trên thẻ cầu thủ
  // đổi bên không tải lại trang — ô chọn luôn hiển thị đúng như thẻ cầu thủ bên dưới.
  useEffect(() => {
    const flip = !onGo && new URLSearchParams(location.search).get('swap') === '1';
    const [x, y] = flip ? [initB, initA] : [initA, initB];
    setA(x); setB(y); setCur([x, y]);
  }, [initA, initB]);
  useEffect(() => {
    const onSwap = () => {
      setCur(([x, y]) => [y, x]);
      setA(b); setB(a);
    };
    addEventListener(SWAP_EVENT, onSwap);
    return () => removeEventListener(SWAP_EVENT, onSwap);
  }, [a, b]);

  const valid = Boolean(a && b && a !== b);
  const changed = a !== cur[0] || b !== cur[1];
  const go = (e: Event) => {
    e.preventDefault();
    if (!valid || !changed) return;
    if (onGo) { setCur([a, b]); onGo(a, b); return; }
    location.href = localeHref(lang, compareHref(a, b));
  };

  return (
    <form class="tile picker-bar" onSubmit={go} aria-label={t('compare.pick.title')}>
      <PlayerPickers players={players} lang={lang} a={a} b={b} setA={setA} setB={setB} />
      <div class="picker-go">
        <button type="submit" class="btn btn-primary" disabled={!valid || !changed}>
          {!valid ? (a && a === b ? t('search.same') : t('search.pickTwo')) : `${t('home.compareNow')} →`}
        </button>
        <span class="t-body-sm muted">{t('compare.any.hint', { n: players.length })}</span>
      </div>
    </form>
  );
}
