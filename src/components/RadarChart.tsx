import { DIMENSION_LABELS, type DimensionKey } from '../lib/types';

export interface RadarChartProps {
  baseline: Record<DimensionKey, number>;
  scores: Record<DimensionKey, number>;
  weakest: DimensionKey;
}

interface AxisConfig {
  key: DimensionKey;
  shortLabel: string;
  dx: number;
  dy: number;
  labelX: number;
  labelY: number;
  anchor: 'start' | 'middle' | 'end';
}

const CX = 160;
const CY = 128;
const MAX_R = 82;
const LEVELS = [1, 2, 3, 4, 5] as const;

const AXES: readonly AxisConfig[] = [
  {
    key: 'coding',
    shortLabel: '核心编码',
    dx: 0,
    dy: -1,
    labelX: CX,
    labelY: CY - MAX_R - 14,
    anchor: 'middle',
  },
  {
    key: 'architecture',
    shortLabel: '系统架构',
    dx: 1,
    dy: 0,
    labelX: CX + MAX_R + 12,
    labelY: CY + 4,
    anchor: 'start',
  },
  {
    key: 'domain',
    shortLabel: '专题深度',
    dx: 0,
    dy: 1,
    labelX: CX,
    labelY: CY + MAX_R + 22,
    anchor: 'middle',
  },
  {
    key: 'frontier',
    shortLabel: '前沿判断',
    dx: -1,
    dy: 0,
    labelX: CX - MAX_R - 12,
    labelY: CY + 4,
    anchor: 'end',
  },
] as const;

function clamp(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.min(5, Math.max(0, val));
}

function getPoint(axis: AxisConfig, value: number): { x: number; y: number } {
  const ratio = clamp(value) / 5;
  return {
    x: CX + axis.dx * MAX_R * ratio,
    y: CY + axis.dy * MAX_R * ratio,
  };
}

function buildPolygonPoints(values: Record<DimensionKey, number>): string {
  return AXES.map((axis) => {
    const pt = getPoint(axis, values[axis.key]);
    return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
  }).join(' ');
}

function buildRingPoints(level: number): string {
  const ratio = level / 5;
  return AXES.map((axis) => {
    const x = CX + axis.dx * MAX_R * ratio;
    const y = CY + axis.dy * MAX_R * ratio;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
}

export function RadarChart({ baseline, scores, weakest }: RadarChartProps) {
  const baselinePoints = buildPolygonPoints(baseline);
  const currentPoints = buildPolygonPoints(scores);

  return (
    <section className="surface-card p-5" aria-label="四维能力雷达图">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text)]">四维工程能力雷达</h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            基于初始基线与近 8 次实战评测加权计算（满分 5.0）
          </p>
        </div>

        <div className="flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block h-0 w-3.5 border-t border-dashed border-[var(--text-muted)]"
            />
            初始基线
          </span>
          <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
            <span
              aria-hidden="true"
              className="inline-block h-2 w-2 rounded-full bg-[var(--accent)]"
            />
            当前综合
          </span>
        </div>
      </div>

      <div className="mt-3 flex justify-center">
        <svg
          viewBox="0 0 320 256"
          role="img"
          aria-label={`四维能力雷达图：核心编码 ${scores.coding.toFixed(2)}，系统架构 ${scores.architecture.toFixed(2)}，专题深度 ${scores.domain.toFixed(2)}，前沿判断 ${scores.frontier.toFixed(2)}`}
          className="h-auto w-full max-w-[330px] overflow-visible select-none"
        >
          {/* 5 concentric diamond grid rings (L1–L5) */}
          {LEVELS.map((level) => (
            <polygon
              key={level}
              points={buildRingPoints(level)}
              fill="none"
              stroke="var(--border)"
              strokeWidth={level === 5 ? 1.25 : 1}
              strokeOpacity={level === 5 ? 1 : 0.75}
            />
          ))}

          {/* Axis crosshairs */}
          <line
            x1={CX}
            y1={CY - MAX_R}
            x2={CX}
            y2={CY + MAX_R}
            stroke="var(--border)"
            strokeWidth="1"
          />
          <line
            x1={CX - MAX_R}
            y1={CY}
            x2={CX + MAX_R}
            y2={CY}
            stroke="var(--border)"
            strokeWidth="1"
          />

          {/* Level scale labels (L1–L5) */}
          {LEVELS.map((level) => {
            const y = CY - (MAX_R * level) / 5;
            return (
              <text
                key={`label-${level}`}
                x={CX + 4}
                y={y + 3}
                fontSize="9"
                fill="var(--text-muted)"
                className="tabular-nums"
              >
                L{level}
              </text>
            );
          })}

          {/* Baseline dashed polygon */}
          <polygon
            points={baselinePoints}
            fill="none"
            stroke="var(--text-muted)"
            strokeWidth="1.5"
            strokeDasharray="4 3"
            strokeLinejoin="round"
            strokeOpacity="0.8"
          />

          {/* Current merged scores solid polygon */}
          <polygon
            points={currentPoints}
            fill="var(--accent)"
            fillOpacity="0.12"
            stroke="var(--accent)"
            strokeWidth="2"
            strokeLinejoin="round"
          />

          {/* Vertex dots */}
          {AXES.map((axis) => {
            const pt = getPoint(axis, scores[axis.key]);
            const isWeakest = axis.key === weakest;
            return (
              <g key={`dot-${axis.key}`}>
                {isWeakest && (
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r="7.5"
                    fill="var(--status-warning)"
                    fillOpacity="0.18"
                  />
                )}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r="4"
                  fill="var(--surface)"
                  stroke={isWeakest ? 'var(--status-warning)' : 'var(--accent)'}
                  strokeWidth="2"
                >
                  <title>
                    {DIMENSION_LABELS[axis.key]}：{scores[axis.key].toFixed(2)}（基线{' '}
                    {baseline[axis.key].toFixed(2)}）
                  </title>
                </circle>
              </g>
            );
          })}

          {/* Axis labels */}
          {AXES.map((axis) => {
            const isWeakest = axis.key === weakest;
            return (
              <text
                key={`axis-${axis.key}`}
                x={axis.labelX}
                y={axis.labelY}
                textAnchor={axis.anchor}
                fontSize="11.5"
                fontWeight={isWeakest ? 600 : 500}
                fill={isWeakest ? 'var(--status-warning)' : 'var(--text-secondary)'}
              >
                {axis.shortLabel}
              </text>
            );
          })}
        </svg>
      </div>

      {/* 4-cell tabular-nums readout grid */}
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        {AXES.map((axis) => {
          const current = scores[axis.key];
          const base = baseline[axis.key];
          const diff = Math.round((current - base) * 100) / 100;
          const isWeakest = axis.key === weakest;

          return (
            <div
              key={axis.key}
              className={`rounded-[var(--radius-md)] border px-3 py-2.5 ${
                isWeakest
                  ? 'border-[var(--status-warning)]/45 bg-[var(--status-warning-bg)]'
                  : 'border-[var(--border)] bg-[var(--surface-subtle)]'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-xs font-medium text-[var(--text)]">{axis.shortLabel}</span>
                {isWeakest ? (
                  <span className="shrink-0 rounded-full bg-[var(--surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--status-warning)] border border-[var(--status-warning)]/30">
                    待优先强化
                  </span>
                ) : (
                  <span className="tabular-nums text-[11px] text-[var(--text-muted)]">
                    基线 {base.toFixed(1)}
                  </span>
                )}
              </div>

              <div className="mt-1.5 flex items-baseline justify-between gap-2">
                <span className="tabular-nums text-lg font-semibold tracking-tight text-[var(--text)]">
                  {current.toFixed(2)}
                  <span className="ml-0.5 text-[11px] font-normal text-[var(--text-muted)]">
                    / 5.0
                  </span>
                </span>
                <span
                  className={`tabular-nums text-[11px] font-medium ${
                    diff > 0
                      ? 'text-[var(--status-success)]'
                      : diff < 0
                        ? 'text-[var(--status-danger)]'
                        : 'text-[var(--text-muted)]'
                  }`}
                >
                  {diff > 0 ? `+${diff.toFixed(2)}` : diff < 0 ? diff.toFixed(2) : '持平'}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default RadarChart;
