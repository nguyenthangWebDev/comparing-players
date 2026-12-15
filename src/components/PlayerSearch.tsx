import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { initials, searchPlayers, topScorers, type SearchItem } from '../lib/search';
import { useTranslations, type Lang } from '../i18n';

export interface PlayerOption extends SearchItem {
  /** Dòng phụ đã dịch sẵn: "Tiền đạo · Bồ Đào Nha" */
  meta: string;
  /** Tổng số bàn (bộ lọc mặc định) — để gợi ý cầu thủ nổi bật khi chưa gõ. */
  goals?: number;
  /** Có bản đồ nhiệt (dữ liệu StatsBomb) cho cầu thủ này. */
  heat?: boolean;
  /** Đường dẫn gọn tới ảnh chân dung (lib/photo-url), nếu có ảnh giấy phép tự do. */
  photo?: string;
  /** Nguồn có số phút / kiến tạo (Wikipedia thì không) — để ẩn chế độ "Mỗi 90'" và chữ "kiến tạo". */
  hasMinutes?: boolean;
  hasAssists?: boolean;
}

/** Hai ô chọn cầu thủ (mẫu ARIA combobox) + nút đổi bên. Trạng thái do component cha giữ. */
export function PlayerPickers({ players, lang, a, b, setA, setB }: {
  players: PlayerOption[]; lang: Lang; a: string; b: string; setA: (s: string) => void; setB: (s: string) => void;
}) {
  const { t } = useTranslations(lang);
  return (
    <div class="psearch">
      <Combo id="ps-a" side="a" label={t('search.left')} players={players} value={a} onChange={setA} lang={lang} />
      <button type="button" class="btn btn-icon" title={t('search.swap')} aria-label={t('search.swap')} onClick={() => { setA(b); setB(a); }}>⇄</button>
      <Combo id="ps-b" side="b" label={t('search.right')} players={players} value={b} onChange={setB} lang={lang} />
    </div>
  );
}

const FEATURED = 10;
const MAX_RESULTS = 50;

export function Combo({ id, side, label, players, value, onChange, lang, loading }: {
  id: string; side: 'a' | 'b'; label: string; players: PlayerOption[]; value: string;
  onChange: (slug: string) => void; lang: Lang;
  /** Danh sách đang tải (ô ở trang hồ sơ nạp danh sách khi người dùng chạm vào). */
  loading?: boolean;
}) {
  const { t, tn, num } = useTranslations(lang);
  const selected = players.find((p) => p.slug === value);
  const [query, setQuery] = useState(selected?.name ?? '');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const q = query === selected?.name ? '' : query.trim();
  // Chưa gõ: cầu thủ ghi nhiều bàn nhất. Đã gõ: tối đa MAX kết quả, cuộn được, kèm tổng số khớp.
  const { results, total } = useMemo(() => {
    if (!q) return { results: topScorers(players, FEATURED), total: 0 };
    const all = searchPlayers(players, q, Infinity);
    return { results: all.slice(0, MAX_RESULTS), total: all.length };
  }, [players, q]);

  // Điều hướng bằng phím: giữ mục đang chọn trong vùng nhìn thấy của danh sách cuộn
  useEffect(() => {
    if (open && results[active]) document.getElementById(`${id}-opt-${results[active].slug}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active, results]);

  // Giữ ô nhập đồng bộ khi giá trị đổi từ ngoài (nút đổi bên)
  if (selected && !open && query !== selected.name) setQuery(selected.name);
  if (!selected && !open && value === '' && query && players.some((p) => p.name === query)) setQuery('');

  const choose = (p: PlayerOption) => {
    onChange(p.slug);
    setQuery(p.name);
    setOpen(false);
  };

  const listId = `${id}-list`;
  return (
    <div class={`combo combo-${side}`}>
      <label for={id} class="combo-label"><span class={`dot dot-${side}`} aria-hidden="true" /> {label}</label>
      <div class="field">
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          autocomplete="off"
          spellcheck={false}
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open && results[active] ? `${id}-opt-${results[active].slug}` : undefined}
          placeholder={t('search.placeholder')}
          value={query}
          onFocus={(e) => { (e.target as HTMLInputElement).select(); setOpen(true); setActive(0); }}
          onBlur={() => setOpen(false)}
          onInput={(e) => {
            setQuery((e.target as HTMLInputElement).value);
            setOpen(true);
            setActive(0);
            if (value) onChange('');
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((i) => Math.min(i + 1, results.length - 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
            else if (e.key === 'Enter' && open && results[active]) { e.preventDefault(); choose(results[active]); }
            else if (e.key === 'Escape') { setOpen(false); }
          }}
        />
      </div>
      {open && (
        <div class="combo-pop" onMouseDown={(e) => e.preventDefault()}>
          {q ? (
            total > 0 && (
              <div class="combo-head" aria-live="polite">
                {total > results.length ? t('search.countMore', { shown: num(results.length), n: num(total) }) : tn('search.count', total)}
              </div>
            )
          ) : (
            <div class="combo-head">{t('search.featured')}</div>
          )}
          <ul id={listId} role="listbox" class="combo-list" aria-label={label}>
            {results.length === 0 && <li class="combo-empty" role="presentation">{loading ? t('compare.any.loading') : t('search.noResults')}</li>}
            {results.map((p, i) => (
              <li
                key={p.slug}
                id={`${id}-opt-${p.slug}`}
                role="option"
                aria-selected={i === active}
                class={i === active ? 'active' : ''}
                onMouseDown={(e) => { e.preventDefault(); choose(p); }}
                onMouseEnter={() => setActive(i)}
              >
                <span class="av av-sm" aria-hidden="true">{initials(p.name)}</span>
                <span class="combo-text">
                  <strong class="fw-600">{p.name}</strong>
                  <span class="meta">{p.team ? `${p.team} · ${p.meta}` : p.meta}</span>
                </span>
                {p.goals !== undefined && <span class="combo-goals">{tn('unit.goals', p.goals)}</span>}
              </li>
            ))}
          </ul>
          {!q && players.length > 0 && <div class="combo-foot">{t('search.typeHint', { n: num(players.length) })}</div>}
        </div>
      )}
    </div>
  );
}
