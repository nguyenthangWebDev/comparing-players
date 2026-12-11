import { useState } from 'preact/hooks';
import { compareHref } from '../lib/pairs';
import { RELATIVE_LINKS, localeHref } from '../lib/paths';
import { useTranslations, type Lang } from '../i18n';
import { Combo, type PlayerOption } from './PlayerSearch';

/** Danh sách tìm kiếm tải khi cần (một file cho mỗi ngôn ngữ, trình duyệt lưu đệm). */
const searchUrl = (lang: Lang) =>
  RELATIVE_LINKS ? new URL(`data/search/${lang}.json`, document.baseURI).toString() : `/data/search/${lang}.json`;

/** Ô "So sánh với…" ở trang hồ sơ: gõ tên bất kỳ, chọn là chuyển tới trang so sánh. */
export default function CompareWith({ slug, lang }: { slug: string; lang: Lang }) {
  const { t } = useTranslations(lang);
  const [players, setPlayers] = useState<PlayerOption[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () => {
    if (players || failed) return;
    fetch(searchUrl(lang))
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((list: PlayerOption[]) => setPlayers(list.filter((p) => p.slug !== slug)))
      .catch(() => setFailed(true));
  };
  return (
    <div class="compare-with" onFocusIn={load} onPointerEnter={load}>
      <Combo id="cw" side="b" label={t('player.compareSearch')} players={players ?? []} value="" lang={lang} loading={!players && !failed}
        onChange={(s) => { if (s) location.href = localeHref(lang, compareHref(slug, s)); }} />
      {failed && <p class="t-body-sm muted">⚠ {t('compare.any.error')}</p>}
    </div>
  );
}
