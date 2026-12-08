import { useMemo, useState } from 'react';
import { Download, RotateCcw, TrendingUp } from 'lucide-react';
import type { TelemetryPoint } from '../types/smartHome';
import { exportHistoryToCsv } from '../utils/smartHomeEngine';

interface TelemetryChartsProps {
  history: readonly TelemetryPoint[];
  onClearHistory: () => void;
}

type ChannelId = 'climate' | 'gas' | 'light' | 'hardware';

const CHANNELS: Array<{ id: ChannelId; label: string }> = [
  { id: 'climate', label: 'الحرارة والرطوبة' },
  { id: 'gas', label: 'الغاز' },
  { id: 'light', label: 'الإضاءة' },
  { id: 'hardware', label: 'المروحة والمياه' },
];

const W = 720;
const H = 220;
const PAD_L = 44;
const PAD_R = 24;
const PAD_T = 16;
const PAD_B = 28;
const PLOT_W = W - PAD_L - PAD_R;
const PLOT_H = H - PAD_T - PAD_B;

function buildPath(values: number[], min: number, max: number): string {
  if (values.length === 0) return '';
  const span = Math.max(1, max - min);
  return values
    .map((v, i) => {
      const x = PAD_L + (values.length === 1 ? PLOT_W / 2 : (i / (values.length - 1)) * PLOT_W);
      const y = PAD_T + PLOT_H - ((v - min) / span) * PLOT_H;
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString('en-GB', { hour12: false });
}

export function TelemetryCharts({ history, onClearHistory }: TelemetryChartsProps) {
  const [channel, setChannel] = useState<ChannelId>('climate');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const chartData = useMemo(() => {
    if (history.length === 0) {
      return {
        min: 0,
        max: 100,
        unit: '',
        series: [] as Array<{ label: string; color: string; path: string; values: number[]; unit: string }>,
      };
    }

    if (channel === 'climate') {
      const temps = history.map((p) => p.temp);
      const hums = history.map((p) => p.hum);
      return {
        min: 0,
        max: 100,
        unit: '°C / %',
        series: [
          {
            label: 'الحرارة (°C)',
            color: '#2563eb',
            path: buildPath(temps, 0, 100),
            values: temps,
            unit: '°C',
          },
          {
            label: 'الرطوبة (%)',
            color: '#0d9488',
            path: buildPath(hums, 0, 100),
            values: hums,
            unit: '%',
          },
        ],
      };
    }

    if (channel === 'gas') {
      const gases = history.map((p) => p.gas);
      const maxVal = Math.max(600, ...gases);
      return {
        min: 0,
        max: maxVal,
        unit: 'ppm',
        series: [
          {
            label: 'تركيز الغاز (ppm)',
            color: '#d97706',
            path: buildPath(gases, 0, maxVal),
            values: gases,
            unit: 'ppm',
          },
        ],
      };
    }

    if (channel === 'hardware') {
      const fans = history.map((p) => p.fanSpeed ?? 0);
      const waters = history.map((p) => p.waterLevel ?? 0);
      return {
        min: 0,
        max: 100,
        unit: '%',
        series: [
          {
            label: 'مروحة الشفط (%)',
            color: '#0891b2',
            path: buildPath(fans, 0, 100),
            values: fans,
            unit: '%',
          },
          {
            label: 'تسرب المياه (%)',
            color: '#0284c7',
            path: buildPath(waters, 0, 100),
            values: waters,
            unit: '%',
          },
        ],
      };
    }

    const lights = history.map((p) => p.light);
    return {
      min: 0,
      max: 100,
      unit: '%',
      series: [
        {
          label: 'شدة الإضاءة (%)',
          color: '#0284c7',
          path: buildPath(lights, 0, 100),
          values: lights,
          unit: '%',
        },
      ],
    };
  }, [history, channel]);

  const handleExportCsv = () => {
    const csv = exportHistoryToCsv(history);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smart-home-telemetry-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeIndex = hoverIdx !== null && hoverIdx < history.length ? hoverIdx : null;
  const activePoint = activeIndex !== null ? history[activeIndex] : null;
  const activeX =
    activeIndex !== null && history.length > 1
      ? PAD_L + (activeIndex / (history.length - 1)) * PLOT_W
      : PAD_L + PLOT_W / 2;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({
    y: PAD_T + PLOT_H - ratio * PLOT_H,
    label: Math.round(chartData.min + ratio * (chartData.max - chartData.min)),
  }));

  return (
    <section
      aria-label="الرسوم البيانية الحية للقراءات"
      className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <TrendingUp className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
          <h2 className="text-base font-bold text-slate-900">
            السلسلة الزمنية للقراءات الحية
          </h2>
          <span className="text-xs text-slate-500 font-mono tabular-nums" dir="ltr">
            {history.length} pts
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="اختيار قناة الرسم البياني"
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
          >
            {CHANNELS.map((c) => {
              const active = channel === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setChannel(c.id)}
                  aria-pressed={active}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={history.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={onClearHistory}
            disabled={history.length === 0}
            aria-label="مسح سجل الرسم البياني"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>مسح</span>
          </button>
        </div>
      </div>

      {/* Legend & Live Hover Readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-4">
          {chartData.series.map((s) => (
            <span key={s.label} className="inline-flex items-center gap-1.5 font-medium">
              <span
                className="w-3 h-0.5 rounded-full inline-block"
                style={{ backgroundColor: s.color }}
                aria-hidden="true"
              />
              {s.label}
            </span>
          ))}
          {channel === 'gas' && (
            <span className="inline-flex items-center gap-1.5 text-rose-700 font-medium">
              <span className="w-3 h-0.5 border-t border-dashed border-rose-600 inline-block" aria-hidden="true" />
              حد الإنذار (450 ppm)
            </span>
          )}
          {channel === 'hardware' && (
            <span className="inline-flex items-center gap-1.5 text-rose-700 font-medium">
              <span className="w-3 h-0.5 border-t border-dashed border-rose-600 inline-block" aria-hidden="true" />
              حد تسرب المياه (60%)
            </span>
          )}
        </div>

        {activePoint ? (
          <div className="flex flex-wrap items-center gap-2.5 font-mono tabular-nums text-slate-800" dir="ltr">
            <span>{formatTime(activePoint.ts)}</span>
            <span>T:{activePoint.temp.toFixed(1)}°C</span>
            <span>H:{activePoint.hum}%</span>
            <span>G:{activePoint.gas}ppm</span>
            <span>FAN:{activePoint.fanSpeed ?? 0}%</span>
            <span>W:{activePoint.waterLevel ?? 0}%</span>
          </div>
        ) : (
          <span className="text-slate-400">مرّر المؤشر فوق الرسم لمعاينة القيم الدقيقة</span>
        )}
      </div>

      {history.length === 0 ? (
        <div className="h-[220px] flex flex-col items-center justify-center text-center bg-slate-50 border border-dashed border-slate-200 rounded-lg p-4">
          <p className="text-sm font-semibold text-slate-700">لا توجد نقاط قراءة مسجلة حالياً</p>
          <p className="text-xs text-slate-500 mt-1">
            ستظهر القراءات تلقائياً مع أول حزمة Telemetry من المحاكي أو جهاز ESP32.
          </p>
        </div>
      ) : (
        <div className="w-full overflow-hidden" dir="ltr">
          <svg
            data-testid="telemetry-chart"
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-[220px] cursor-crosshair select-none"
            onMouseLeave={() => setHoverIdx(null)}
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const relX = ((e.clientX - rect.left) / rect.width) * W;
              const clamped = Math.max(PAD_L, Math.min(W - PAD_R, relX));
              const ratio = (clamped - PAD_L) / PLOT_W;
              const idx = Math.round(ratio * Math.max(0, history.length - 1));
              setHoverIdx(idx);
            }}
          >
            {yTicks.map((t) => (
              <g key={t.y}>
                <line
                  x1={PAD_L}
                  y1={t.y}
                  x2={W - PAD_R}
                  y2={t.y}
                  stroke="#e2e8f0"
                  strokeWidth="1"
                />
                <text
                  x={PAD_L - 8}
                  y={t.y + 4}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px] font-mono"
                >
                  {t.label}
                </text>
              </g>
            ))}

            {channel === 'gas' && (
              <line
                x1={PAD_L}
                y1={PAD_T + PLOT_H - (450 / chartData.max) * PLOT_H}
                x2={W - PAD_R}
                y2={PAD_T + PLOT_H - (450 / chartData.max) * PLOT_H}
                stroke="#e11d48"
                strokeWidth="1.25"
                strokeDasharray="5 4"
              />
            )}

            {channel === 'hardware' && (
              <line
                x1={PAD_L}
                y1={PAD_T + PLOT_H - (60 / 100) * PLOT_H}
                x2={W - PAD_R}
                y2={PAD_T + PLOT_H - (60 / 100) * PLOT_H}
                stroke="#e11d48"
                strokeWidth="1.25"
                strokeDasharray="5 4"
              />
            )}

            {chartData.series.map((s) => (
              <path
                key={s.label}
                d={s.path}
                fill="none"
                stroke={s.color}
                strokeWidth="2.25"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}

            {activeIndex !== null && (
              <g>
                <line
                  x1={activeX}
                  y1={PAD_T}
                  x2={activeX}
                  y2={H - PAD_B}
                  stroke="#64748b"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                {chartData.series.map((s) => {
                  const val = s.values[activeIndex];
                  const span = Math.max(1, chartData.max - chartData.min);
                  const cy = PAD_T + PLOT_H - ((val - chartData.min) / span) * PLOT_H;
                  return (
                    <circle
                      key={s.label}
                      cx={activeX}
                      cy={cy}
                      r="4"
                      fill="#ffffff"
                      stroke={s.color}
                      strokeWidth="2.25"
                    />
                  );
                })}
              </g>
            )}

            {[0, Math.floor((history.length - 1) / 2), history.length - 1]
              .filter((v, idx, arr) => arr.indexOf(v) === idx)
              .map((idx, pos, list) => {
                const x =
                  history.length === 1
                    ? PAD_L + PLOT_W / 2
                    : PAD_L + (idx / (history.length - 1)) * PLOT_W;
                const anchor =
                  list.length === 1
                    ? 'middle'
                    : pos === 0
                      ? 'start'
                      : pos === list.length - 1
                        ? 'end'
                        : 'middle';
                return (
                  <text
                    key={`tx-${idx}`}
                    x={x}
                    y={H - 8}
                    textAnchor={anchor}
                    className="fill-slate-400 text-[10px] font-mono"
                  >
                    {formatTime(history[idx].ts)}
                  </text>
                );
              })}
          </svg>
        </div>
      )}
    </section>
  );
}
