import { useMemo, useRef, useState } from 'preact/hooks';
import { compareHref } from '../lib/pairs';
import { localeHref } from '../lib/paths';
import { initials, searchPlayers, type SearchItem } from '../lib/search';
import { useTranslations, type Lang } from '../i18n';

export interface PlayerOption extends SearchItem {
  /** Dòng phụ đã dịch sẵn: "Tiền đạo · Bồ Đào Nha" */
  meta: string;
}

interface Props {
  players: PlayerOption[];
  lang: Lang;
  left?: string;
  right?: string;
}

/** Hai ô tìm cầu thủ (mẫu ARIA combobox) + nút đổi bên + nút So sánh. */
export default function PlayerSearch({ players, lang, left = '', right = '' }: Props) {
  const { t } = useTranslations(lang);
  const [a, setA] = useState(left);
  const [b, setB] = useState(right);
  const ready = a && b && a !== b;

  return (
    <form
      class="psearch"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) location.href = localeHref(lang, compareHref(a, b));
      }}
    >
      <Combo id="ps-a" side="a" label={t('search.left')} players={players} value={a} onChange={setA} lang={lang} />
      <button type="button" class="btn psearch-swap" title={t('search.swap')} aria-label={t('search.swap')} onClick={() => { setA(b); setB(a); }}>⇄</button>
      <Combo id="ps-b" side="b" label={t('search.right')} players={players} value={b} onChange={setB} lang={lang} />
      <button type="submit" class="btn btn-primary psearch-go" disabled={!ready}>
        {ready ? t('search.go') : a && a === b ? t('search.same') : t('search.pickTwo')}
      </button>
    </form>
  );
}

function Combo({ id, side, label, players, value, onChange, lang }: {
  id: string; side: 'a' | 'b'; label: string; players: PlayerOption[]; value: string;
  onChange: (slug: string) => void; lang: Lang;
}) {
  const { t } = useTranslations(lang);
  const selected = players.find((p) => p.slug === value);
  const [query, setQuery] = useState(selected?.name ?? '');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const results = useMemo(
    () => searchPlayers(players, query === selected?.name ? '' : query),
    [players, query, selected],
  );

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
      <div class="combo-field">
        <span class="avatar" aria-hidden="true">{selected ? initials(selected.name) : '?'}</span>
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
        <ul id={listId} role="listbox" class="combo-list" aria-label={label}>
          {results.length === 0 && <li class="combo-empty muted">{t('search.noResults')}</li>}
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
              <span class="avatar" aria-hidden="true">{initials(p.name)}</span>
              <span class="combo-text">
                <strong>{p.name}</strong>
                <span class="muted small">{p.team} · {p.meta}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
