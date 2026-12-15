import { formatValue, roundForFormat, type MetricComparison } from '../lib/stats';
import type { Translator } from '../i18n';

/** Chênh lệch hiển thị cạnh nhãn: số đếm → hiệu tuyệt đối, tỷ lệ → % tương đối. */
export function metricLead(c: MetricComparison, tr: Translator): string | null {
  if ((c.winner !== 'a' && c.winner !== 'b') || c.a === null || c.b === null) return null;
  const [win, lose] = c.winner === 'a' ? [c.a, c.b] : [c.b, c.a];
  if (c.metric.format === 'int') {
    const d = Math.abs(roundForFormat(win, 'int') - roundForFormat(lose, 'int'));
    return `${c.metric.better === 'lower' ? '−' : '+'}${tr.num(d)}`;
  }
  if (lose === 0) return null;
  const pct = Math.abs(win / lose - 1);
  return tr.num(c.metric.better === 'lower' ? -pct : pct, { style: 'percent', maximumFractionDigits: 1, signDisplay: 'always' });
}

/** Dòng chênh lệch dưới tên chỉ số: ai dẫn và dẫn bao nhiêu, hoặc lý do không phân định. */
export function diffLabel(c: MetricComparison, tr: Translator, who?: string, lead?: string | null): string {
  if (c.a === null || c.b === null) {
    return c.a === null && c.b === null ? tr.t('season.missingBoth') : c.a === null ? tr.t('season.missingA') : tr.t('season.missingB');
  }
  if (c.winner !== 'a' && c.winner !== 'b') return tr.t('season.tied');
  if (c.metric.format === 'int' && c.metric.better === 'lower') {
    const d = Math.abs(roundForFormat(c.a, 'int') - roundForFormat(c.b, 'int'));
    return tr.t('metric.fewerMin', { name: who ?? '', d: tr.num(d) });
  }
  return `${who ?? ''} ${lead ?? ''}`.trim();
}

/**
 * Một hàng chỉ số theo thiết kế Bento Night: giá trị trái · nhãn (+chênh lệch, viết tắt bên dẫn) · giá trị phải,
 * thanh hai chiều bên dưới. Bên dẫn tô màu của bên đó, bên thua mờ đi.
 */
export default function MetricRow({ c, tr, short, big = false }: {
  c: MetricComparison; tr: Translator; short?: [string, string]; big?: boolean;
}) {
  const max = Math.max(Math.abs(c.a ?? 0), Math.abs(c.b ?? 0)) || 1;
  const w = (v: number | null) => `${(Math.abs(v ?? 0) / max) * 100}%`;
  const fa = formatValue(c.a, c.metric.format, tr.tag);
  const fb = formatValue(c.b, c.metric.format, tr.tag);
  const lead = metricLead(c, tr);
  const who = c.winner === 'a' ? short?.[0] : c.winner === 'b' ? short?.[1] : undefined;
  return (
    <div class="mrow num">
      <div class="mrow-top">
        <span class={`mval ${c.winner === 'a' ? 'win-a' : ''}`}>{fa}</span>
        <span class="mlabel">
          {tr.t(c.metric.label)}
          {c.metric.better === 'lower' && <span class="muted" title={tr.t('metric.lowerBetter')}> ↓</span>}
          <span class={`mdiff ${c.winner === 'a' || c.winner === 'b' ? `c-${c.winner}` : 'muted'}`}>{diffLabel(c, tr, who, lead)}</span>
        </span>
        <span class={`mval mval-b ${c.winner === 'b' ? 'win-b' : ''}`}>{fb}</span>
      </div>
      <div class={`dbar ${big ? 'dbar-lg' : ''}`} aria-hidden="true">
        <span><i class={c.winner === 'b' ? 'lose' : ''} style={{ width: w(c.a) }} /></span>
        <span><i class={c.winner === 'a' ? 'lose' : ''} style={{ width: w(c.b) }} /></span>
      </div>
    </div>
  );
}
