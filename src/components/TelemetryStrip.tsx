import type { DeviceState } from '../types/smartHome';
import { GAS_ALARM_PPM, GAS_WARNING_PPM } from '../utils/smartHomeEngine';

interface TelemetryStripProps {
  device: DeviceState;
}

export function TelemetryStrip({ device }: TelemetryStripProps) {
  const gasStatus =
    device.gas >= GAS_ALARM_PPM
      ? { label: 'خطر تسرب غاز', tone: 'text-rose-700' }
      : device.gas >= GAS_WARNING_PPM
        ? { label: 'ارتفاع ملحوظ', tone: 'text-amber-700' }
        : { label: 'جودة هواء طبيعية', tone: 'text-emerald-700' };

  const tempDelta = device.temp - device.thermostat.targetTemp;
  const tempStatus =
    tempDelta >= 1.0
      ? { label: `أعلى من الهدف (+${tempDelta.toFixed(1)}°)`, tone: 'text-amber-700' }
      : tempDelta <= -1.0
        ? { label: `أبرد من الهدف (${tempDelta.toFixed(1)}°)`, tone: 'text-blue-700' }
        : { label: 'ضمن النطاق المستهدف', tone: 'text-emerald-700' };

  const humStatus =
    device.hum > 68
      ? { label: 'رطوبة مرتفعة', tone: 'text-amber-700' }
      : device.hum < 30
        ? { label: 'هواء جاف', tone: 'text-amber-700' }
        : { label: 'رطوبة متوازنة', tone: 'text-emerald-700' };

  const lightStatus =
    device.light >= 70
      ? { label: 'إضاءة قوية', tone: 'text-slate-600' }
      : device.light >= 30
        ? { label: 'إضاءة متوسطة', tone: 'text-slate-600' }
        : { label: 'إضاءة خافتة', tone: 'text-slate-600' };

  return (
    <section
      aria-label="قراءات الحساسات اللحظية"
      className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-slate-200 overflow-hidden"
    >
      {/* Temperature */}
      <div className="p-4 flex flex-col gap-1">
        <span className="text-xs font-semibold text-slate-500">درجة الحرارة (DHT22)</span>
        <div className="flex items-baseline gap-1 font-mono tabular-nums" dir="ltr">
          <span className="text-2xl sm:text-3xl font-bold text-slate-900">
            {device.temp.toFixed(1)}
          </span>
          <span className="text-xs font-medium text-slate-400">°C</span>
        </div>
        <span className={`text-xs font-semibold ${tempStatus.tone}`}>{tempStatus.label}</span>
      </div>

      {/* Humidity */}
      <div className="p-4 flex flex-col gap-1">
        <span className="text-xs font-semibold text-slate-500">الرطوبة النسبية</span>
        <div className="flex items-baseline gap-1 font-mono tabular-nums" dir="ltr">
          <span className="text-2xl sm:text-3xl font-bold text-slate-900">{device.hum}</span>
          <span className="text-xs font-medium text-slate-400">%RH</span>
        </div>
        <span className={`text-xs font-semibold ${humStatus.tone}`}>{humStatus.label}</span>
      </div>

      {/* Gas / MQ-2 */}
      <div className="p-4 flex flex-col gap-1">
        <span className="text-xs font-semibold text-slate-500">حساس الغاز (MQ-2)</span>
        <div className="flex items-baseline gap-1 font-mono tabular-nums" dir="ltr">
          <span
            className={`text-2xl sm:text-3xl font-bold ${
              device.gas >= GAS_ALARM_PPM ? 'text-rose-700' : 'text-slate-900'
            }`}
          >
            {device.gas}
          </span>
          <span className="text-xs font-medium text-slate-400">ppm</span>
        </div>
        <span className={`text-xs font-semibold ${gasStatus.tone}`}>{gasStatus.label}</span>
      </div>

      {/* Light / LDR */}
      <div className="p-4 flex flex-col gap-1">
        <span className="text-xs font-semibold text-slate-500">شدة الإضاءة (LDR)</span>
        <div className="flex items-baseline gap-1 font-mono tabular-nums" dir="ltr">
          <span className="text-2xl sm:text-3xl font-bold text-slate-900">{device.light}</span>
          <span className="text-xs font-medium text-slate-400">%</span>
        </div>
        <span className={`text-xs font-semibold ${lightStatus.tone}`}>{lightStatus.label}</span>
      </div>

      {/* Motion / PIR */}
      <div className="p-4 flex flex-col gap-1 col-span-2 sm:col-span-1">
        <span className="text-xs font-semibold text-slate-500">مستشعر الحركة (PIR)</span>
        <div className="text-2xl sm:text-3xl font-bold text-slate-900 leading-tight">
          {device.motion ? 'رصد حركة' : 'هادئ'}
        </div>
        <span
          className={`text-xs font-semibold ${
            device.motion
              ? device.alarmArmed
                ? 'text-rose-700'
                : 'text-amber-700'
              : 'text-slate-500'
          }`}
        >
          {device.motion
            ? device.alarmArmed
              ? 'تنبيه أمني مفعّل'
              : 'حركة عادية داخل الغرفة'
            : 'لا توجد حركة حالياً'}
        </span>
      </div>
    </section>
  );
}
