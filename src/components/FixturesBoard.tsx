import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { crestHue, sourceInfo, phaseOf, rebaseDemo, roundNumber, type Fixture, type FixtureFile } from '../lib/fixtures';
import { useTranslations, type Lang } from '../i18n';
import { RELATIVE_LINKS } from '../lib/paths';

const fixturesUrl = () =>
  RELATIVE_LINKS ? new URL('data/fixtures.json', document.baseURI).toString() : '/data/fixtures.json';

const pad = (n: number) => String(n).padStart(2, '0');
/** Khóa ngày theo múi giờ người xem: YYYY-MM-DD. */
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromKey = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const dm = (k: string) => `${k.slice(8)}/${k.slice(5, 7)}`;
const addDays = (k: string, n: number) => { const d = fromKey(k); d.setDate(d.getDate() + n); return dayKey(d); };

/**
 * Trang lịch thi đấu: danh sách giải bên trái, dải 7 ngày + lịch tháng, danh sách trận nhóm theo ngày.
 * Giờ hiển thị theo múi giờ người xem. Chưa có dữ liệu cho ngày nào thì ghi rõ "Không có trận đấu", không để trống.
 */
export default function FixturesBoard({ lang }: { lang: Lang }) {
  const tr = useTranslations(lang);
  const { t } = tr;
  const [file, setFile] = useState<FixtureFile | null | undefined>(undefined);
  const todayKey = dayKey(new Date());
  const [league, setLeague] = useState('');
  const [sel, setSel] = useState(todayKey);
  const [cal, setCal] = useState(false);
  const [favs, setFavs] = useState<string[]>([]);
  useEffect(() => { try { setFavs(JSON.parse(localStorage.getItem('fx-fav') ?? '[]')); } catch { /* bỏ qua */ } }, []);
  const toggleFav = (l: string) => {
    const next = favs.includes(l) ? favs.filter((x) => x !== l) : [...favs, l];
    setFavs(next);
    try { localStorage.setItem('fx-fav', JSON.stringify(next)); } catch { /* bỏ qua */ }
  };

  useEffect(() => {
    fetch(fixturesUrl()).then((r) => (r.ok ? (r.json() as Promise<FixtureFile>).then((f) => rebaseDemo(f, new Date())) : null)).catch(() => null).then(setFile);
  }, []);

  const all = file?.fixtures ?? [];
  const leagues = useMemo(() => {
    const ls = [...new Set(all.map((f) => f.league))].sort((a, b) => a.localeCompare(b));
    return [...ls.filter((l) => favs.includes(l)), ...ls.filter((l) => !favs.includes(l))]; // yêu thích lên đầu
  }, [all, favs]);
  const shown = useMemo(() => all.filter((f) => !league || f.league === league), [all, league]);
  const byDay = useMemo(() => {
    const m = new Map<string, Fixture[]>();
    for (const f of shown) {
      const k = dayKey(new Date(f.date));
      (m.get(k) ?? m.set(k, []).get(k)!).push(f);
    }
    for (const list of m.values()) list.sort((a, b) => a.date.localeCompare(b.date));
    return m;
  }, [shown]);
  const hasLive = shown.some((f) => phaseOf(f.status) === 'live');
  const nearest = useMemo(() => {
    const keys = [...byDay.keys()].sort();
    return keys.find((k) => k >= todayKey) ?? keys[keys.length - 1] ?? null;
  }, [byDay, todayKey]);

  const fmt = (k: string, o: Intl.DateTimeFormatOptions) => fromKey(k).toLocaleDateString(tr.tag, o);
  const strip = Array.from({ length: 7 }, (_, i) => addDays(sel, i - 3));
  const list = Array.from({ length: 7 }, (_, i) => addDays(sel, i));
  const dayTitle = (k: string) =>
    `${k === todayKey ? t('fix.today') : fmt(k, { weekday: 'long' })}, ${fmt(k, { day: '2-digit', month: '2-digit', year: 'numeric' })}`;

  return (
    <div class="fx">
      <nav class="fx-side" aria-label={t('fix.leagues')}>
        <button type="button" class="fx-lg" aria-pressed={league === ''} onClick={() => setLeague('')}>
          <span class="fx-lg-ic" aria-hidden="true">★</span><span>{t('fix.all')}</span>
        </button>
        {leagues.map((l) => (
          <button key={l} type="button" class="fx-lg" aria-pressed={league === l} onClick={() => setLeague(l)}>
            <span class="fx-lg-ic" style={{ '--h': crestHue(l) }} aria-hidden="true">{l.replace(/^(UEFA|Major League)\s+/, '').split(' ').map((w) => w[0]).join('').slice(0, 3).toUpperCase()}</span><span>{l}</span>{favs.includes(l) && <span class="fx-lg-star" aria-hidden="true">★</span>}
          </button>
        ))}
      </nav>

      <section class="fx-main" aria-labelledby="fx-h">
        <header class="fx-head">
          <div class="fx-title-row">
            <h2 id="fx-h" class="t-hl-lg">{league || t('fix.all')}</h2>
            {hasLive && <span class="fx-livechip"><i aria-hidden="true" />{t('fix.live')}</span>}
            {league && (
              <button type="button" class="fx-fav" aria-pressed={favs.includes(league)} onClick={() => toggleFav(league)}>
                <span aria-hidden="true">{favs.includes(league) ? '★' : '☆'}</span> {t('fix.fav')}
              </button>
            )}
          </div>
          <div class="fx-bar">
            <button type="button" class="fx-arrow" aria-label={t('fix.prev')} onClick={() => setSel(addDays(sel, -1))}>‹</button>
            <ul class="fx-strip">
              {strip.map((k) => (
                <li key={k}>
                  <button type="button" class="fx-day" aria-pressed={k === sel} aria-current={k === todayKey ? 'date' : undefined} onClick={() => setSel(k)}>
                    <span class="fx-dow">{k === todayKey ? t('fix.today') : fmt(k, { weekday: 'short' })}</span>
                    <span class="fx-dm num">{dm(k)}</span>
                    <i class="fx-dot" data-on={byDay.has(k) ? '1' : undefined} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" class="fx-arrow" aria-label={t('fix.next')} onClick={() => setSel(addDays(sel, 1))}>›</button>
            <div class="fx-calwrap">
              <button type="button" class="fx-calbtn" aria-label={t('fix.pickDate')} aria-expanded={cal} aria-haspopup="dialog" onClick={() => setCal(!cal)}>▦</button>
              {cal && <Calendar sel={sel} todayKey={todayKey} marked={byDay} lang={lang} onPick={(k) => { setSel(k); setCal(false); }} onClose={() => setCal(false)} />}
            </div>
          </div>
        </header>

        {file === undefined ? (
          <div class="fx-skel" aria-hidden="true"><i /><i /><i /></div>
        ) : file === null || all.length === 0 ? (
          <p class="fx-empty">{t('next.none')}</p>
        ) : (
          <div class="fx-list">
            {nearest && !list.some((k) => byDay.has(k)) && (
              <p class="fx-jump">
                {t('fix.noneWeek')}{' '}
                <button type="button" class="fx-link" onClick={() => setSel(nearest)}>{t('fix.jump', { date: dm(nearest) })}</button>
              </p>
            )}
            {list.map((k) => {
              const items = byDay.get(k) ?? [];
              return (
                <section key={k} class="fx-group" aria-label={dayTitle(k)}>
                  <h3 class="fx-gh">{dayTitle(k)}</h3>
                  {items.length === 0 ? <p class="fx-none">{t('fix.none')}</p> : items.map((f) => <Row key={f.id} f={f} lang={lang} showLeague={!league} />)}
                </section>
              );
            })}
          </div>
        )}

        {file && (
          <p class="t-label-sm muted fx-foot">
            {t('next.source')}: <a href={sourceInfo(file.source).url} rel="noopener">{sourceInfo(file.source).name}</a>
            {file.source === 'demo' ? ` · ${t('data.demo.short')}` : ` · ${t('next.updated', { date: tr.date(file.updatedAt) })}`}
          </p>
        )}
      </section>
    </div>
  );
}

function Row({ f, lang, showLeague }: { f: Fixture; lang: Lang; showLeague: boolean }) {
  const tr = useTranslations(lang);
  const { t } = tr;
  const ph = phaseOf(f.status);
  const r = roundNumber(f.round);
  const time = new Date(f.date).toLocaleTimeString(tr.tag, { hour: '2-digit', minute: '2-digit', hour12: false });
  const g = f.goals && f.goals.home !== null && f.goals.away !== null ? f.goals : null;
  const team = (x: Fixture['home']) => (
    x.logo ? <img src={x.logo} alt="" width="28" height="28" loading="lazy" referrerpolicy="no-referrer" />
      : <span class="fx-logo" style={{ '--h': crestHue(x.name) }} aria-hidden="true">{x.name.slice(0, 2).toUpperCase()}</span>
  );
  return (
    <article class={`fx-row fx-${ph}`}>
      <div class="fx-st">
        <span class={`fx-status fx-status-${ph}`}>{ph === 'upcoming' ? time : t(`next.status.${ph}`)}</span>
        <span class="fx-meta muted">{showLeague ? f.league : ''}{showLeague && r !== null ? ' · ' : ''}{r !== null ? t('next.round', { n: r }) : ''}</span>
      </div>
      <div class="fx-match">
        <span class="fx-t fx-th"><b>{f.home.name}</b>{team(f.home)}</span>
        <span class="fx-sc num">{g ? <>{g.home}<i> – </i>{g.away}</> : <i>{ph === 'upcoming' ? 'vs' : '—'}</i>}</span>
        <span class="fx-t fx-ta">{team(f.away)}<b>{f.away.name}</b></span>
      </div>
      {f.venue && <span class="fx-venue muted">{f.venue}</span>}
    </article>
  );
}

function Calendar({ sel, todayKey, marked, lang, onPick, onClose }: {
  sel: string; todayKey: string; marked: Map<string, Fixture[]>; lang: Lang; onPick: (k: string) => void; onClose: () => void;
}) {
  const tr = useTranslations(lang);
  const { t } = tr;
  const [month, setMonth] = useState(() => { const d = fromKey(sel); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const down = (e: MouseEvent) => { if (ref.current && !ref.current.parentElement?.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, []);
  const first = (month.getDay() + 6) % 7; // tuần bắt đầu từ thứ Hai
  const start = new Date(month.getFullYear(), month.getMonth(), 1 - first);
  const cells = Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  const dows = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(tr.tag, { weekday: 'narrow' }));
  const shift = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  return (
    <div class="fx-cal" ref={ref} role="dialog" aria-label={t('fix.pickDate')}>
      <div class="fx-cal-h">
        <button type="button" class="fx-arrow" aria-label={t('fix.prevMonth')} onClick={() => shift(-1)}>‹</button>
        <b>{month.toLocaleDateString(tr.tag, { month: 'long', year: 'numeric' })}</b>
        <button type="button" class="fx-arrow" aria-label={t('fix.nextMonth')} onClick={() => shift(1)}>›</button>
      </div>
      <div class="fx-cal-g" role="grid">
        {dows.map((d, i) => <span key={i} class="fx-cal-dow" aria-hidden="true">{d}</span>)}
        {cells.map((d) => {
          const k = dayKey(d);
          const out = d.getMonth() !== month.getMonth();
          return (
            <button key={k} type="button" class="fx-cal-d" data-out={out ? '1' : undefined} data-today={k === todayKey ? '1' : undefined}
              data-has={marked.has(k) ? '1' : undefined} aria-pressed={k === sel}
              aria-label={d.toLocaleDateString(tr.tag, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
              onClick={() => onPick(k)}>{d.getDate()}</button>
          );
        })}
      </div>
    </div>
  );
}
