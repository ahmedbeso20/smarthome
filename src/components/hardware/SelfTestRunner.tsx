import { CheckCircle2, Loader2, Play, Square, Wrench } from 'lucide-react';
import { HARDWARE_SELF_TEST_STEPS } from '../../utils/hardwareCatalog';

interface SelfTestRunnerProps {
  running: boolean;
  currentStepIdx: number;
  completedIds: readonly string[];
  onStart: () => void;
  onStop: () => void;
}

export function SelfTestRunner({
  running,
  currentStepIdx,
  completedIds,
  onStart,
  onStop,
}: SelfTestRunnerProps) {
  const doneCount = completedIds.length;
  const total = HARDWARE_SELF_TEST_STEPS.length;
  const allPassed = !running && doneCount === total;

  return (
    <section
      aria-label="الفحص الذاتي الشامل لأجهزة الهاردوير"
      className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Wrench className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              الاختبار الذاتي الشامل لجميع أجهزة الهاردوير (Hardware Self-Test)
            </h3>
            <p className="text-xs text-slate-500">
              يفحص تلقائياً كل الحساسات والمشغلات الـ14 خطوة بخطوة مع تفعيل الأتمتة الفيزيائية الحقيقية.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {allPassed && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>نجحت كل الأجهزة ({total}/{total})</span>
            </span>
          )}
          {running ? (
            <button
              type="button"
              onClick={onStop}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-rose-700 hover:bg-rose-800 rounded-lg cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" aria-hidden="true" />
              <span>إيقاف الاختبار</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onStart}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>تشغيل اختبار كل الأجهزة</span>
            </button>
          )}
        </div>
      </div>

      {(running || doneCount > 0) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
          {HARDWARE_SELF_TEST_STEPS.map((step, idx) => {
            const passed = completedIds.includes(step.id);
            const active = running && currentStepIdx === idx;
            return (
              <div
                key={step.id}
                className={`rounded-lg border px-3 py-2 flex items-center justify-between gap-2 text-xs transition-colors ${
                  active
                    ? 'bg-blue-50 border-blue-400 text-blue-950'
                    : passed
                      ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                      : 'bg-slate-50 border-slate-200 text-slate-600'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-bold truncate">{step.label}</div>
                  <div className="text-[11px] font-mono text-slate-500 truncate" dir="ltr">
                    {step.detail}
                  </div>
                </div>
                <span className="shrink-0 font-mono text-[11px] font-bold">
                  {active ? (
                    <Loader2 className="w-4 h-4 text-blue-700 animate-spin" aria-label="قيد الاختبار" />
                  ) : passed ? (
                    <span className="text-emerald-700">PASS</span>
                  ) : (
                    <span className="text-slate-400">WAIT</span>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
