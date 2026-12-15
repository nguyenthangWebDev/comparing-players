import { useEffect, useState } from 'preact/hooks';
import { compareHref } from '../lib/pairs';
import { localeHref } from '../lib/paths';
import { useTranslations, type Lang } from '../i18n';
import { PlayerPickers, type PlayerOption } from './PlayerSearch';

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
  /** Dải tóm tắt dưới tiêu đề: [giá trị đã định dạng, nhãn] */
  stats: [string, string][];
}

/** Hàng bento đầu trang chủ: ô tiêu đề + dải tóm tắt dữ liệu, ô chọn nhanh 2 cầu thủ. */
export default function HomeHero({ players, lang, left, right, quick, title, kicker, subtitle, subtitleBasic, stats }: Props) {
  const { t } = useTranslations(lang);
  const [a, setA] = useState(left);
  const [b, setB] = useState(right);
  // Báo cho phần "Cặp nổi bật" (HTML tĩnh) biết cặp đang chọn, để đổi bên theo khi bấm ⇄
  useEffect(() => {
    document.dispatchEvent(new CustomEvent('home:pair', { detail: { a, b } }));
  }, [a, b]);
  const ready = Boolean(a && b && a !== b);
  const pair = [a, b].map((slug) => players.find((p) => p.slug === slug)).filter((p) => p !== undefined);
  const assistsOk = pair.length < 2 || pair.every((p) => p.hasAssists);
  const target = () => localeHref(lang, compareHref(a, b));

  return (
    <section class="hero-pc" aria-labelledby="h-hero">
      <div class="hero-text">
        <span class="hero-kicker">{kicker}</span>
        <h1 id="h-hero" class="hero-title">{title}</h1>
        <p class="hero-sub pretty">{assistsOk ? subtitle : subtitleBasic}</p>
      </div>

      <form
        class="hero-form col gap-md"
        onSubmit={(e) => { e.preventDefault(); if (ready) location.href = target(); }}
      >
        <PlayerPickers players={players} lang={lang} a={a} b={b} setA={setA} setB={setB} />
        <div class="row wrap-row between gap-md hero-actions">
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
        <dl class="hero-stats">
          {stats.map(([v, l]) => (
            <div key={l}><dd class="num">{v}</dd><dt>{l}</dt></div>
          ))}
        </dl>
      </form>
    </section>
  );
}
