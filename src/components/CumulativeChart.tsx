import { useEffect, useRef, useState } from 'preact/hooks';
import type { CumulativePoint } from '../lib/stats';
import { useTranslations, type Lang } from '../i18n';

export interface ChartSeries {
  name: string;
  /** 'a' | 'b' → màu var(--series-a|b), cố định theo bên */
  side: 'a' | 'b';
  points: CumulativePoint[];
}

/** Kích thước vẽ theo đúng bề rộng khung (1 đơn vị = 1px), để chữ không bị thu nhỏ trên điện thoại. */
function layout(width: number) {
  const W = Math.max(280, Math.round(width));
  const narrow = W < 520;
  const H = narrow ? 260 : 320;
  const M = { top: 16, right: narrow ? 64 : 130, bottom: 36, left: narrow ? 40 : 48 };
  return { W, H, M, IW: W - M.left - M.right, IH: H - M.top - M.bottom, narrow };
}

/** Bước chia trục "đẹp" (1, 2, 5 × 10^n) để có khoảng 4–5 vạch chia số nguyên. */
function niceStep(max: number, ticks = 4): number {
  const raw = Math.max(max, 1) / ticks;
  const p = 10 ** Math.floor(Math.log10(raw));
  return Math.max(1, [1, 2, 5, 10].find((m) => m * p >= raw)! * p);
}

/** Nội suy tuyến tính số bàn cộng dồn tại một độ tuổi; null nếu ngoài khoảng dữ liệu. */
function valueAt(points: CumulativePoint[], age: number): number | null {
  if (!points.length || age < points[0].age || age > points[points.length - 1].age) return null;
  for (let i = 1; i < points.length; i++) {
    const p0 = points[i - 1], p1 = points[i];
    if (age <= p1.age) return p0.goals + ((p1.goals - p0.goals) * (age - p0.age)) / (p1.age - p0.age || 1);
  }
  return points[points.length - 1].goals;
}

export default function CumulativeChart({ series, lang }: { series: ChartSeries[]; lang: Lang }) {
  const tr = useTranslations(lang);
  const { t } = tr;
  const svgRef = useRef<SVGSVGElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [hoverAge, setHoverAge] = useState<number | null>(null);
  // HTML tĩnh vẽ ở 800px; sau khi chạy trên trình duyệt thì vẽ lại theo bề rộng thật
  const [width, setWidth] = useState(800);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { W, H, M, IW, IH, narrow } = layout(width);

  const all = series.flatMap((s) => s.points);
  if (all.length === 0) return <p class="muted">{t('compare.empty')}</p>;

  const x0 = Math.floor(Math.min(...all.map((p) => p.age)));
  const x1 = Math.ceil(Math.max(...all.map((p) => p.age)));
  const maxGoals = Math.max(...all.map((p) => p.goals));
  const yStep = niceStep(maxGoals);
  const y1 = Math.max(yStep, Math.ceil(maxGoals / yStep) * yStep);
  const sx = (age: number) => M.left + ((age - x0) / (x1 - x0 || 1)) * IW;
  const sy = (g: number) => M.top + IH - (g / y1) * IH;

  const xStep = x1 - x0 > (narrow ? 6 : 12) ? (narrow && x1 - x0 > 12 ? 4 : 2) : 1;
  const xTicks: number[] = [];
  for (let a = Math.ceil(x0 / xStep) * xStep; a <= x1; a += xStep) xTicks.push(a);
  const yTicks: number[] = [];
  for (let v = 0; v <= y1; v += yStep) yTicks.push(v);

  // Nhãn trực tiếp ở cuối đường; tránh chồng nhau nếu hai điểm cuối quá gần.
  const ends = series
    .filter((s) => s.points.length)
    .map((s) => ({ s, p: s.points[s.points.length - 1], y: sy(s.points[s.points.length - 1].goals) }))
    .sort((p, q) => p.y - q.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 30) ends[i].y = ends[i - 1].y + 30;
  // Nhãn đặt chung một cột bên phải mọi đường để không bị đường kia cắt qua.
  const labelX = Math.max(...ends.map((e) => sx(e.p.age))) + 12;

  const onMove = (e: PointerEvent) => {
    const svg = svgRef.current;
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    const age = x0 + ((x - M.left) / IW) * (x1 - x0);
    setHoverAge(age < x0 || age > x1 ? null : age);
  };

  const hoverValues = hoverAge === null ? [] : series.map((s) => ({ s, v: valueAt(s.points, hoverAge) }));
  const tipLeft = hoverAge === null ? 0 : Math.min(85, Math.max(15, (sx(hoverAge) / W) * 100));

  return (
    <figure class="chart">
      <div class="legend small" aria-hidden="true">
        {series.map((s) => (
          <span key={s.side}><span class={`dot dot-${s.side}`} /> {s.name}</span>
        ))}
      </div>
      <div class="chart-wrap" ref={wrapRef}>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`${t('compare.chart')}: ${series.map((s) => `${s.name} ${s.points.at(-1)?.goals ?? 0}`).join(', ')}`}
          onPointerMove={onMove}
          onPointerLeave={() => setHoverAge(null)}
        >
          {yTicks.map((v) => (
            <g key={v}>
              <line x1={M.left} x2={M.left + IW} y1={sy(v)} y2={sy(v)} class="grid" />
              <text x={M.left - 8} y={sy(v)} class="tick" text-anchor="end" dominant-baseline="middle">{tr.num(v)}</text>
            </g>
          ))}
          {xTicks.map((a) => (
            <text key={a} x={sx(a)} y={H - M.bottom + 18} class="tick" text-anchor="middle">{a}</text>
          ))}
          <text x={M.left + IW / 2} y={H - 4} class="tick" text-anchor="middle">{t('table.age')}</text>

          {series.map((s) => (
            <polyline
              key={s.side}
              points={s.points.map((p) => `${sx(p.age)},${sy(p.goals)}`).join(' ')}
              class={`line line-${s.side}`}
            />
          ))}

          {ends.map(({ s, p, y }) => (
            <g key={s.side}>
              <circle cx={sx(p.age)} cy={sy(p.goals)} r={4} class={`end end-${s.side}`} />
              <text x={labelX} y={y} class="end-label" dominant-baseline="middle">
                <tspan>{narrow ? s.name.split(' ').at(-1) : s.name}</tspan>
                <tspan x={labelX} dy="1.2em" class="end-value">{tr.num(p.goals)}</tspan>
              </text>
            </g>
          ))}

          {hoverAge !== null && (
            <g>
              <line x1={sx(hoverAge)} x2={sx(hoverAge)} y1={M.top} y2={M.top + IH} class="crosshair" />
              {hoverValues.map(({ s, v }) =>
                v === null ? null : <circle key={s.side} cx={sx(hoverAge)} cy={sy(v)} r={5} class={`end end-${s.side}`} />,
              )}
            </g>
          )}
          {/* Vùng bắt chuột lớn hơn vùng vẽ */}
          <rect x={M.left} y={0} width={IW} height={H} fill="transparent" />
        </svg>
        {hoverAge !== null && (
          <div class="tooltip small" style={{ left: `${tipLeft}%` }} role="status">
            <strong>{t('unit.age', { n: tr.num(hoverAge, { maximumFractionDigits: 1, minimumFractionDigits: 1 }) })}</strong>
            {hoverValues.map(({ s, v }) => (
              <div key={s.side}>
                <span class={`dot dot-${s.side}`} /> {s.name}: <strong class="num">{v === null ? '—' : tr.num(Math.round(v))}</strong>
              </div>
            ))}
          </div>
        )}
      </div>
      <style>{`
        .chart { margin: 0; }
        .chart .legend { display:flex; gap:16px; margin-bottom:8px; color: var(--text-secondary); }
        .chart-wrap { position: relative; }
        .chart svg { width: 100%; height: auto; display:block; touch-action: pan-y; }
        .chart .grid { stroke: var(--grid); stroke-width: 1; }
        .chart .tick { fill: var(--text-secondary); font-size: 12px; }
        .chart .line { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
        .chart .line-a { stroke: var(--series-a); }
        .chart .line-b { stroke: var(--series-b); }
        .chart .end { stroke: var(--surface-1); stroke-width: 2; }
        .chart .end-a { fill: var(--series-a); }
        .chart .end-b { fill: var(--series-b); }
        .chart .end-label { fill: var(--text-primary); font-size: 13px; font-weight: 600; }
        .chart .end-value { fill: var(--text-secondary); font-weight: 400; }
        .chart .crosshair { stroke: var(--text-secondary); stroke-width: 1; stroke-dasharray: 3 3; }
        .chart .tooltip { position:absolute; top: 8px; transform: translateX(-50%); background: var(--surface-1); border:1px solid var(--border); border-radius:8px; padding:6px 10px; pointer-events:none; white-space:nowrap; box-shadow: 0 4px 16px rgb(0 0 0 / .12); }
      `}</style>
    </figure>
  );
}
