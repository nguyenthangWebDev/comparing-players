import { formatValue, type MetricComparison } from '../lib/stats';
import type { Translator } from '../i18n';

/** Một hàng chỉ số: giá trị hai bên + thanh hai chiều. Bên thua mờ đi, bên thắng in đậm. */
export default function MetricRow({ c, tr }: { c: MetricComparison; tr: Translator }) {
  const max = Math.max(Math.abs(c.a ?? 0), Math.abs(c.b ?? 0)) || 1;
  const w = (v: number | null) => `${(Math.abs(v ?? 0) / max) * 100}%`;
  const fa = formatValue(c.a, c.metric.format, tr.tag);
  const fb = formatValue(c.b, c.metric.format, tr.tag);
  return (
    <div class="mrow num">
      <div class="label">
        {tr.t(c.metric.label)}
        {c.metric.better === 'lower' && <span title={tr.t('metric.lowerBetter')}> ↓</span>}
      </div>
      <span class={`val val-a ${c.winner === 'a' ? 'win' : ''}`}>{fa}</span>
      <div class="bars" aria-hidden="true">
        <div class={`bar-a ${c.winner === 'b' ? 'bar-lose' : ''}`} style={{ width: w(c.a) }} title={fa} />
        <div class={`bar-b ${c.winner === 'a' ? 'bar-lose' : ''}`} style={{ width: w(c.b) }} title={fb} />
      </div>
      <span class={`val val-b ${c.winner === 'b' ? 'win' : ''}`}>{fb}</span>
    </div>
  );
}
