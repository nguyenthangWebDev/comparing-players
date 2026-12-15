import { useEffect, useState } from 'preact/hooks';
import { crestHue, sourceInfo, nextFixture, phaseOf, rebaseDemo, roundNumber, type Fixture, type FixtureFile } from '../lib/fixtures';
import { useTranslations, type Lang } from '../i18n';
import { RELATIVE_LINKS } from '../lib/paths';

interface Who { name: string; team: string; side: 'a' | 'b' }

/** Lịch dùng chung giữa các lần mở trong một phiên (không tải lại khi đổi cầu thủ). */
let cache: Promise<FixtureFile | null> | null = null;
const fixturesUrl = () =>
  RELATIVE_LINKS ? new URL('data/fixtures.json', document.baseURI).toString() : '/data/fixtures.json';
const load = () => (cache ??= fetch(fixturesUrl()).then((r) => (r.ok ? (r.json() as Promise<FixtureFile>).then((f) => rebaseDemo(f, new Date())) : null)).catch(() => null));

/**
 * Dải "Trận kế tiếp" của hai cầu thủ đang so sánh: mỗi người một thẻ (trận gần nhất của CLB hiện tại).
 * Chưa có lịch / cầu thủ đã giải nghệ → ghi rõ, không để trống mơ hồ. Giờ hiển thị theo múi giờ người xem.
 */
export default function NextMatches({ who, lang }: { who: [Who, Who]; lang: Lang }) {
  const tr = useTranslations(lang);
  const { t } = tr;
  const [file, setFile] = useState<FixtureFile | null | undefined>(undefined);
  useEffect(() => { load().then(setFile); }, []);
  const now = new Date();

  const when = (iso: string) => {
    const d = new Date(iso);
    const day = d.toLocaleDateString(tr.tag, { weekday: 'short', day: 'numeric', month: 'short' });
    const time = d.toLocaleTimeString(tr.tag, { hour: '2-digit', minute: '2-digit', hour12: false });
    return { day, time };
  };

  return (
    <section class="next-matches tile" aria-labelledby="h-next">
      <h2 id="h-next" class="t-hl-md">{t('next.title')}</h2>
      <div class="next-grid">
        {who.map((p) => {
          const hit = file && p.team ? nextFixture(p.team, file.fixtures, now) : null;
          return (
            <div key={p.side} class="col gap-xs">
              <h3 class={`t-label-md c-${p.side}`}>{p.side.toUpperCase()} · {p.name}</h3>
              {file === undefined ? <div class="next-card next-skel" aria-hidden="true" />
                : !p.team ? <p class="next-card next-empty">{t('next.retired')}</p>
                : !hit ? <p class="next-card next-empty">{t('next.none')}</p>
                : <Card f={hit.fixture} home={hit.home} side={p.side} lang={lang} when={when} />}
            </div>
          );
        })}
      </div>
      {file && (
        <p class="t-label-sm muted next-foot">
          {t('next.source')}: {file.source === 'manual' ? t('data.manual') : <a href={sourceInfo(file.source).url} rel="noopener">{sourceInfo(file.source).name}</a>}
          {file.source === 'demo' ? ` · ${t('data.demo.short')}` : ` · ${t('next.updated', { date: tr.date(file.updatedAt) })}`}
        </p>
      )}
    </section>
  );
}

function Card({ f, home, side, lang, when }: { f: Fixture; home: boolean; side: 'a' | 'b'; lang: Lang; when: (iso: string) => { day: string; time: string } }) {
  const { t } = useTranslations(lang);
  const ph = phaseOf(f.status);
  const r = roundNumber(f.round);
  const { day, time } = when(f.date);
  const score = f.goals && f.goals.home !== null && f.goals.away !== null ? `${f.goals.home} – ${f.goals.away}` : '—';
  const team = (x: Fixture['home']) => (
    <span class="next-team">
      {x.logo ? <img src={x.logo} alt="" width="28" height="28" loading="lazy" referrerpolicy="no-referrer" /> : <span class="next-logo" style={{ '--h': crestHue(x.name) }} aria-hidden="true">{x.name.slice(0, 2).toUpperCase()}</span>}
      <span class="next-name">{x.name}</span>
    </span>
  );
  return (
    <article class={`next-card next-${side}`}>
      <div class="next-top">
        <p class="next-when num">
          <time dateTime={f.date}><b>{day} · {time}</b></time>
          <span class="muted"> {f.league}{r !== null ? ` · ${t('next.round', { n: r })}` : ''}</span>
        </p>
        <div class="next-side col">
          <span class={`next-status next-status-${ph}`}>{t(`next.status.${ph}`)}</span>
          <span class={`t-label-sm c-${side}`}>{home ? t('next.home') : t('next.away')}{f.venue && home ? ` · ${f.venue}` : ''}</span>
        </div>
      </div>
      <div class="next-teams">
        {team(f.home)}
        <span class={`next-score num ${ph === 'live' ? 'c-live' : ''}`}>{score}</span>
        {team(f.away)}
      </div>
    </article>
  );
}
