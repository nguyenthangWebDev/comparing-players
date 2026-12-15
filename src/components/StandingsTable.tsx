import { zoneOf, hasZones, type StandingRow, type StandingTable, type Zone } from '../lib/standings';
import { crestHue } from '../lib/fixtures';
import { useState } from 'preact/hooks';
import { useTranslations, type Lang } from '../i18n';

/**
 * Bảng xếp hạng một giải: vùng đi cúp / xuống hạng tô bằng vạch màu ở đầu hàng, 5 trận gần nhất dạng chấm W/D/L.
 * Thiếu dữ liệu một cột thì ghi "—", không điền 0. Mobile ẩn bớt cột (giữ Trận, Hiệu số, Điểm).
 */
export default function StandingsTable({ league, table, lang }: { league: string; table: StandingTable; lang: Lang }) {
  const { t, num } = useTranslations(lang);
  const n = table.rows.length;
  // Không hiện cột Phong độ khi cả bảng không có dữ liệu này (cột toàn dấu — chỉ gây nhiễu)
  const hasForm = table.rows.some((r) => r.form);
  const zones: Zone[] = ['cl', 'el', 'rel'];
  const used = new Set(table.rows.map((r) => zoneOf(league, r.pos, n)));
  const signed = (v: number) => (v > 0 ? `+${num(v)}` : num(v));
  return (
    <div class="st">
      <div class="st-scroll">
        <table class="st-table">
          <caption class="sr-only">{t('tbl.caption', { league })}</caption>
          <thead>
            <tr>
              <th scope="col" class="st-pos">#</th>
              <th scope="col" class="st-team">{t('tbl.team')}</th>
              <th scope="col" title={t('tbl.played')}>{t('tbl.p')}</th>
              <th scope="col" class="st-opt" title={t('tbl.won')}>{t('tbl.w')}</th>
              <th scope="col" class="st-opt" title={t('tbl.draw')}>{t('tbl.d')}</th>
              <th scope="col" class="st-opt" title={t('tbl.lost')}>{t('tbl.l')}</th>
              <th scope="col" class="st-opt" title={t('tbl.goals')}>{t('tbl.gf')}:{t('tbl.ga')}</th>
              <th scope="col" title={t('tbl.gdFull')}>{t('tbl.gd')}</th>
              <th scope="col" class="st-pts" title={t('tbl.ptsFull')}>{t('tbl.pts')}</th>
              {hasForm && <th scope="col" class="st-opt st-formh">{t('tbl.form')}</th>}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r) => <Row key={r.pos} r={r} zone={zoneOf(league, r.pos, n)} signed={signed} num={num} lang={lang} hasForm={hasForm} />)}
          </tbody>
        </table>
      </div>
      {hasZones(league) && (
        <ul class="st-legend" aria-label={t('tbl.legend')}>
          {zones.filter((z) => used.has(z)).map((z) => <li key={z}><i class={`st-z st-z-${z}`} aria-hidden="true" />{t(`zone.${z}`)}</li>)}
        </ul>
      )}
    </div>
  );
}

function Row({ r, zone, signed, num, lang, hasForm }: { r: StandingRow; zone: Zone | null; signed: (v: number) => string; num: (v: number) => string; lang: Lang; hasForm: boolean }) {
  const { t } = useTranslations(lang);
  return (
    <tr class={zone ? `st-${zone}` : undefined}>
      <td class="st-pos"><span class="st-zbar" aria-hidden="true" />{num(r.pos)}</td>
      <th scope="row" class="st-team"><Crest name={r.team.name} logo={r.team.logo} /><span>{r.team.name}</span></th>
      <td class="num">{num(r.played)}</td>
      <td class="num st-opt">{num(r.won)}</td>
      <td class="num st-opt">{num(r.draw)}</td>
      <td class="num st-opt">{num(r.lost)}</td>
      <td class="num st-opt">{num(r.gf)}:{num(r.ga)}</td>
      <td class="num">{signed(r.gd)}</td>
      <td class="num st-pts"><b>{num(r.points)}</b></td>
      {hasForm && <td class="st-opt">
        {r.form
          ? <span class="st-form" role="img" aria-label={[...r.form].map((c) => t(`tbl.${c}`)).join(', ')}>{[...r.form].map((c, i) => <i key={i} class={`st-f st-f-${c}`} aria-hidden="true">{c === 'W' ? t('tbl.fW') : c === 'D' ? t('tbl.fD') : t('tbl.fL')}</i>)}</span>
          : <span class="muted">—</span>}
      </td>}
    </tr>
  );
}

function Crest({ name, logo }: { name: string; logo?: string }) {
  const [bad, setBad] = useState(false);
  return logo && !bad
    ? <img src={logo} alt="" width="24" height="24" loading="lazy" referrerpolicy="no-referrer" onError={() => setBad(true)} />
    : <span class="fx-logo st-logo" style={{ '--h': crestHue(name) }} aria-hidden="true">{name.slice(0, 2).toUpperCase()}</span>;
}
