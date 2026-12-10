import { useEffect, useState } from 'preact/hooks';
import { compareHref } from '../lib/pairs';
import { localeHref } from '../lib/paths';
import { useTranslations, type Lang } from '../i18n';
import { PlayerPickers, type PlayerOption } from './PlayerSearch';

type Mode = 'career' | 'sameAge' | 'per90';
const MODES: Mode[] = ['career', 'sameAge', 'per90'];

interface Props {
  players: PlayerOption[];
  lang: Lang;
  left: string;
  right: string;
  /** Cặp chọn nhanh: [slug trái, slug phải, nhãn] */
  quick: [string, string, string][];
  title: string;
  kicker: string;
  subtitle: string;
  /** Câu mô tả không nhắc tới kiến tạo, dùng khi cặp đang chọn không có số kiến tạo. */
  subtitleBasic: string;
}

/** Hàng bento đầu trang chủ: ô tiêu đề + chế độ xem, ô chọn nhanh 2 cầu thủ. */
export default function HomeHero({ players, lang, left, right, quick, title, kicker, subtitle, subtitleBasic }: Props) {
  const { t } = useTranslations(lang);
  const [a, setA] = useState(left);
  const [b, setB] = useState(right);
  const [mode, setMode] = useState<Mode>('career');
  // Báo cho phần "Cặp nổi bật" (HTML tĩnh) biết cặp đang chọn, để đổi bên theo khi bấm ⇄
  useEffect(() => {
    document.dispatchEvent(new CustomEvent('home:pair', { detail: { a, b } }));
  }, [a, b]);
  const ready = Boolean(a && b && a !== b);
  const nameOf = (slug: string) => players.find((p) => p.slug === slug)?.name ?? '';
  const pair = [a, b].map((slug) => players.find((p) => p.slug === slug)).filter((p) => p !== undefined);
  // Chế độ "Mỗi 90'" chỉ có nghĩa khi CẢ HAI có số phút; thiếu thì ẩn nút và quay về tổng sự nghiệp.
  const per90Ok = pair.length < 2 || pair.every((p) => p.hasMinutes);
  const assistsOk = pair.length < 2 || pair.every((p) => p.hasAssists);
  const modes = MODES.filter((m) => m !== 'per90' || per90Ok);
  const activeMode: Mode = mode === 'per90' && !per90Ok ? 'career' : mode;

  const target = () => {
    const base = localeHref(lang, compareHref(a, b));
    if (activeMode === 'sameAge') return base + (base.includes('?') ? '&' : '?') + 'age=same';
    if (activeMode === 'per90') return base + '#efficiency';
    return base;
  };

  return (
    <section class="bento bento-12">
      <div class="tile span-5 col between gap-lg">
        <div class="col gap-sm">
          <span class="t-label-md upper c-live">{kicker}</span>
          <h1 class="t-display">{title}</h1>
          <p class="t-body-md muted pretty">{assistsOk ? subtitle : subtitleBasic}</p>
        </div>
        <div class="row wrap-row gap-xs divider-top" role="group" aria-label={t('home.mode.label')}>
          <span class="t-label-sm muted" style={{ marginRight: '4px' }}>{t('home.mode.label')}</span>
          {modes.map((m) => (
            <button key={m} type="button" class="pill pill-muted" aria-pressed={activeMode === m} onClick={() => setMode(m)}>
              {t(`home.mode.${m}`)}
            </button>
          ))}
        </div>
      </div>

      <form
        class="tile span-7 col between gap-lg"
        onSubmit={(e) => { e.preventDefault(); if (ready) location.href = target(); }}
      >
        <div class="row wrap-row between gap-sm">
          <span class="t-label-md upper muted">{t('home.quick')}</span>
          <span class="t-body-sm muted">{t('home.quick.default', { a: nameOf(left), b: nameOf(right) })}</span>
        </div>
        <PlayerPickers players={players} lang={lang} a={a} b={b} setA={setA} setB={setB} />
        <div class="row wrap-row between gap-md divider-top">
          <div class="row wrap-row gap-xs">
            {quick.map(([x, y, label]) => {
              const on = (a === x && b === y) || (a === y && b === x);
              return (
                <button key={label} type="button" class="pill pill-sm" style={on ? { borderColor: 'var(--a)' } : undefined}
                  onClick={() => { setA(x); setB(y); }}>{label}</button>
              );
            })}
          </div>
          <button type="submit" class="btn btn-primary" disabled={!ready}>
            {ready ? `${t('home.compareNow')} →` : a && a === b ? t('search.same') : t('search.pickTwo')}
          </button>
        </div>
      </form>
    </section>
  );
}
