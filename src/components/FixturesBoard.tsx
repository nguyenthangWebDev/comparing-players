import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { crestHue, sourceInfo, phaseOf, rebaseDemo, roundNumber, type Fixture, type FixtureFile } from '../lib/fixtures';
import { useTranslations, type Lang } from '../i18n';
import StandingsTable from './StandingsTable';
import leagueLogos from '../data/league-logos.json';

type WikiLogo = { src: string; file: string; license: string; author: string; page: string };
const wikiLogo = (l: string): WikiLogo | undefined => (l && l !== '$comment' ? (leagueLogos as unknown as Record<string, WikiLogo>)[l] : undefined);
import { baseLeague, tablesOf, type StandingsFile } from '../lib/standings';
import { flagUrl, leagueMeta, seasonLabel } from '../lib/league-meta';
import { RELATIVE_LINKS } from '../lib/paths';

const fixturesUrl = () =>
  RELATIVE_LINKS ? new URL('data/fixtures.json', document.baseURI).toString() : '/data/fixtures.json';

const pad = (n: number) => String(n).padStart(2, '0');
/** Khóa ngày theo múi giờ người xem: YYYY-MM-DD. */
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromKey = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const RANGE = 28; // số ngày dựng sẵn trong danh sách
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
  /** Ngày đang "active" (theo vị trí cuộn hoặc do người dùng chọn) và ngày bắt đầu của danh sách. */
  const [active, setActive] = useState(todayKey);
  const [anchor, setAnchor] = useState(todayKey);
  const [liveOnly, setLiveOnly] = useState(false);
  const [view, setView] = useState<'matches' | 'table'>('matches');
  const [standings, setStandings] = useState<StandingsFile | null>(null);
  const lockUntil = useRef(0);
  const pending = useRef<string | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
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

  useEffect(() => {
    const url = RELATIVE_LINKS ? new URL('data/standings.json', document.baseURI).toString() : '/data/standings.json';
    fetch(url).then((r) => (r.ok ? (r.json() as Promise<StandingsFile>) : null)).catch(() => null).then(setStandings);
  }, []);
  const groups = useMemo(() => (league ? tablesOf(standings?.tables, league) : []), [league, standings]);
  const table = groups[0]?.table ?? null;
  useEffect(() => {
    // Đổi giải: mở tab Lịch đấu; giải chỉ có bảng xếp hạng (chưa có trận nào) thì mở thẳng tab bảng
    if (table && file && !file.fixtures.some((f) => f.league === league)) setView('table');
    else setView('matches');
  }, [table, league, file]);

  const all = file?.fixtures ?? [];
  const leagues = useMemo(() => {
    // Giải có lịch hoặc có bảng xếp hạng (giải chỉ có bảng vẫn được chọn)
    const ls = [...new Set([...all.map((f) => f.league), ...Object.keys(standings?.tables ?? {}).map(baseLeague)])].sort((a, b) => a.localeCompare(b));
    return [...ls.filter((l) => favs.includes(l)), ...ls.filter((l) => !favs.includes(l))]; // yêu thích lên đầu
  }, [all, favs, standings]);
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
  const liveList = useMemo(() => shown.filter((f) => phaseOf(f.status) === 'live').sort((a, b) => a.date.localeCompare(b.date)), [shown]);
  const nearest = useMemo(() => {
    const keys = [...byDay.keys()].sort();
    return keys.find((k) => k >= todayKey) ?? keys[keys.length - 1] ?? null;
  }, [byDay, todayKey]);

  const fmt = (k: string, o: Intl.DateTimeFormatOptions) => fromKey(k).toLocaleDateString(tr.tag, o);
  const meta = league ? leagueMeta(league) : null;
  const strip = Array.from({ length: 7 }, (_, i) => addDays(active, i - 3));
  const list = Array.from({ length: RANGE }, (_, i) => addDays(anchor, i));
  const dayTitle = (k: string) =>
    `${k === todayKey ? t('fix.today') : fmt(k, { weekday: 'long' })}, ${fmt(k, { day: '2-digit', month: '2-digit', year: 'numeric' })}`;

  /** Mép dưới của thanh ngày đang dính: phần danh sách phải nằm dưới mép này. */
  const stickyBottom = () => (barRef.current?.getBoundingClientRect().bottom ?? 0) + 8;
  const scrollToDay = (k: string) => {
    const el = document.getElementById(`fx-d-${k}`);
    if (!el) return;
    lockUntil.current = Date.now() + 900; // đang cuộn có chủ đích: đừng để scroll-spy đổi ngày giữa chừng
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - stickyBottom(), behavior: reduce ? 'auto' : 'smooth' });
    setTimeout(spy, 950);
  };
  /** Chọn một ngày: cuộn tới nhóm ngày đó, hoặc dựng lại danh sách từ ngày đó nếu nằm ngoài khoảng đang hiển thị. */
  const goTo = (k: string) => {
    setActive(k);
    if (liveOnly) { setLiveOnly(false); pending.current = k; setAnchor(k); return; } // đang xem "Live": quay lại lịch rồi cuộn tới ngày
    if (k >= anchor && k < addDays(anchor, RANGE)) scrollToDay(k);
    else { pending.current = k; setAnchor(k); }
  };
  useEffect(() => {
    const k = pending.current;
    if (!k || liveOnly) return;
    pending.current = null;
    requestAnimationFrame(() => scrollToDay(k));
  }, [anchor, liveOnly]);

  /** Scroll-spy: ngày nào đang ở ngay dưới thanh dính thì là ngày active. */
  function spy() {
    if (Date.now() < lockUntil.current) return;
    const groups = listRef.current?.querySelectorAll<HTMLElement>('.fx-group');
    if (!groups?.length) return;
    const line = stickyBottom() + 4;
    let cur = groups[0];
    for (const g of groups) { if (g.getBoundingClientRect().top <= line) cur = g; else break; }
    const k = cur.dataset.day;
    if (k) setActive((a) => (a === k ? a : k));
  }
  useEffect(() => {
    let raf = 0;
    const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(spy); };
    window.addEventListener('scroll', on, { passive: true });
    return () => { window.removeEventListener('scroll', on); cancelAnimationFrame(raf); };
  }, [file, anchor]);
  /** Dải ngày cuộn ngang được (mobile): giữ ngày active ở giữa dải. */
  useEffect(() => {
    const ul = barRef.current?.querySelector<HTMLElement>('.fx-strip');
    const on = ul?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (ul && on) ul.scrollLeft = on.offsetLeft - (ul.clientWidth - on.offsetWidth) / 2;
  }, [active, liveOnly, file]);
  /** Chiều cao thanh header của site (dính ở desktop, tĩnh ở mobile) để thanh ngày dính ngay dưới nó. */
  useEffect(() => {
    const set = () => {
      const h = document.querySelector<HTMLElement>('.site-header');
      const top = h && getComputedStyle(h).position === 'sticky' ? h.offsetHeight : 0;
      document.documentElement.style.setProperty('--fx-top', `${top}px`);
    };
    set();
    window.addEventListener('resize', set);
    return () => window.removeEventListener('resize', set);
  }, []);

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
        <header class="fx-head" style={{ '--h': crestHue(league || 'all') }}>
          <Emblem league={league} src={league ? file?.competitions?.[league]?.emblem ?? wikiLogo(league)?.src : undefined} plate={!!league && !file?.competitions?.[league]?.emblem && !!wikiLogo(league)} />
          <div class="fx-hmeta">
            <h2 id="fx-h" class="t-hl-lg">{league || t('fix.all')}</h2>
            <p class="fx-sub">
              {league ? (
                <>
                  {meta && <><Flag cc={meta.cc} /><span>{meta.cc === 'EU' ? t('fix.europe') : meta.cc === 'AS' ? t('fix.asia') : meta.cc === 'WORLD' ? t('fix.world') : tr.country(meta.cc)}</span></>}
                  <span class="fx-season">{seasonLabel(league, active)}</span>
                </>
              ) : <span>{t('fix.count', { n: leagues.length })}</span>}
            </p>
          </div>
          <div class="fx-hside">
            {league && (
              <button type="button" class="fx-fav" aria-pressed={favs.includes(league)} onClick={() => toggleFav(league)}>
                <span aria-hidden="true">{favs.includes(league) ? '★' : '☆'}</span> {t('fix.fav')}
              </button>
            )}
          </div>
        </header>
        {table && (
          <div class="fx-tabs" role="tablist" aria-label={league}>
            {(['matches', 'table'] as const).map((v) => (
              <button key={v} type="button" role="tab" class="fx-tab" aria-selected={view === v} onClick={() => setView(v)}>
                {t(v === 'matches' ? 'fix.tabMatches' : 'fix.tabTable')}
              </button>
            ))}
          </div>
        )}

        {view === 'table' && table ? (
          <>
            {groups.map((g) => (
              <section key={g.key} class="fx-group">
                {g.label && <h3 class="t-title-sm fx-group-h">{g.label}</h3>}
                <StandingsTable league={league} table={g.table} lang={lang} />
              </section>
            ))}
            <p class="t-label-sm muted fx-foot">
              {t('tbl.source')}: {(table.source ?? standings!.source) === 'manual' ? t('data.manual') : <a href={sourceInfo(standings!.source).url} rel="noopener">{sourceInfo(standings!.source).name}</a>}
              {(table.source ?? standings!.source) === 'demo' ? ` · ${t('data.demo.short')}` : ` · ${t('next.updated', { date: tr.date(standings!.updatedAt) })}`}
            </p>
          </>
        ) : (
          <>
        <div class="fx-bar" ref={barRef}>
            <button type="button" class="fx-livebtn" aria-pressed={liveOnly} data-on={liveList.length ? '1' : undefined} onClick={() => setLiveOnly(!liveOnly)}>
              <i aria-hidden="true" />{t('fix.liveChip')}{liveList.length > 0 && <b class="num">{liveList.length}</b>}
            </button>
            <button type="button" class="fx-arrow" aria-label={t('fix.prev')} onClick={() => goTo(addDays(active, -1))}>‹</button>
            <ul class="fx-strip">
              {strip.map((k) => (
                <li key={k}>
                  <button type="button" class="fx-day" aria-pressed={k === active} aria-current={k === todayKey ? 'date' : undefined} onClick={() => goTo(k)}>
                    <span class="fx-dow">{k === todayKey ? t('fix.today') : fmt(k, { weekday: 'short' })}</span>
                    <span class="fx-dm num">{dm(k)}</span>
                    <i class="fx-dot" data-on={byDay.has(k) ? '1' : undefined} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" class="fx-arrow" aria-label={t('fix.next')} onClick={() => goTo(addDays(active, 1))}>›</button>
            <div class="fx-calwrap">
              <button type="button" class="fx-calbtn" aria-label={t('fix.pickDate')} aria-expanded={cal} aria-haspopup="dialog" onClick={() => setCal(!cal)}>▦</button>
              {cal && <Calendar sel={active} todayKey={todayKey} marked={byDay} lang={lang} onPick={(k) => { goTo(k); setCal(false); }} onClose={() => setCal(false)} />}
            </div>
        </div>

        {file === undefined ? (
          <div class="fx-skel" aria-hidden="true"><i /><i /><i /></div>
        ) : file === null || all.length === 0 ? (
          <p class="fx-empty">{t('next.none')}</p>
        ) : liveOnly ? (
          <div class="fx-list" ref={listRef}>
            <section class="fx-group" aria-label={t('fix.liveTitle')}>
              <h3 class="fx-gh">{t('fix.liveTitle')}</h3>
              {liveList.length === 0
                ? <p class="fx-none">{t('fix.liveEmpty')}</p>
                : liveList.map((f) => <Row key={f.id} f={f} lang={lang} showLeague={!league} />)}
            </section>
            <p class="t-label-sm muted">{t('fix.liveNote')}</p>
          </div>
        ) : (
          <div class="fx-list" ref={listRef}>
            {nearest && !list.some((k) => byDay.has(k)) && (
              <p class="fx-jump">
                {t('fix.noneWeek')}{' '}
                <button type="button" class="fx-link" onClick={() => goTo(nearest)}>{t('fix.jump', { date: dm(nearest) })}</button>
              </p>
            )}
            {list.map((k) => {
              const items = byDay.get(k) ?? [];
              return (
                <section key={k} id={`fx-d-${k}`} data-day={k} class="fx-group" aria-label={dayTitle(k)}>
                  <h3 class="fx-gh">{dayTitle(k)}</h3>
                  {items.length === 0 ? <p class="fx-none">{t('fix.none')}</p> : items.map((f) => <Row key={f.id} f={f} lang={lang} showLeague={!league} />)}
                </section>
              );
            })}
          </div>
        )}

        {file && (
          <p class="t-label-sm muted fx-foot">
            {t('next.source')}: {file.source === 'manual' ? t('data.manual') : <a href={sourceInfo(file.source).url} rel="noopener">{sourceInfo(file.source).name}</a>}
            {file.source === 'demo' ? ` · ${t('data.demo.short')}` : ` · ${t('next.updated', { date: tr.date(file.updatedAt) })}`}
            {file.source !== 'manual' && file.fixtures.some((f) => f.id < 0) ? ` · ${t('data.manualSome')}` : ''}
          </p>
        )}
          </>
        )}
        {(() => {
          const w = league && !file?.competitions?.[league]?.emblem ? wikiLogo(league) : undefined;
          return w ? (
            <p class="t-label-sm muted fx-foot">
              {t('fix.logoCredit')}: <a href={w.page} rel="noopener">{w.file}</a> · {w.author} · {w.license} · Wikimedia Commons
            </p>
          ) : null;
        })()}
      </section>
    </div>
  );
}

/** Biểu tượng giải lớn ở đầu trang; không có ảnh thì dùng huy hiệu chữ viết tắt cùng tông màu. */
function Emblem({ league, src, plate }: { league: string; src?: string; plate?: boolean }) {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [src]);
  if (src && !bad) return <span class={plate ? 'fx-emblem fx-emblem-plate' : 'fx-emblem'}><img src={src} alt="" width="64" height="64" referrerpolicy="no-referrer" onError={() => setBad(true)} /></span>;
  const txt = league ? league.replace(/^(UEFA|Major League)\s+/, '').split(' ').map((w) => w[0]).join('').slice(0, 3).toUpperCase() : '★';
  return <span class="fx-emblem fx-emblem-fb" aria-hidden="true">{txt}</span>;
}

function Flag({ cc }: { cc: string }) {
  const [bad, setBad] = useState(false);
  const url = flagUrl(cc);
  if (!url || bad) return null;
  return <img class="fx-flag" src={url} alt="" width="20" height="20" loading="lazy" referrerpolicy="no-referrer" onError={() => setBad(true)} />;
}

/** Logo đội; tải lỗi (hoặc không có) thì dùng huy hiệu chữ viết tắt thay vì hiện ảnh hỏng. */
function Crest({ x }: { x: Fixture['home'] }) {
  const [bad, setBad] = useState(false);
  return x.logo && !bad
    ? <img src={x.logo} alt="" width="28" height="28" loading="lazy" referrerpolicy="no-referrer" onError={() => setBad(true)} />
    : <span class="fx-logo" style={{ '--h': crestHue(x.name) }} aria-hidden="true">{x.name.slice(0, 2).toUpperCase()}</span>;
}

function Row({ f, lang, showLeague }: { f: Fixture; lang: Lang; showLeague: boolean }) {
  const tr = useTranslations(lang);
  const { t } = tr;
  const ph = phaseOf(f.status);
  const r = roundNumber(f.round);
  const time = new Date(f.date).toLocaleTimeString(tr.tag, { hour: '2-digit', minute: '2-digit', hour12: false });
  const g = f.goals && f.goals.home !== null && f.goals.away !== null ? f.goals : null;
  const team = (x: Fixture['home']) => <Crest x={x} />;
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
