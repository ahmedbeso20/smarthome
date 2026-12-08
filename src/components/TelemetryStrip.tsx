import type { DeviceState } from '../types/smartHome';
import { computeAcLoadWatts, GAS_ALARM_PPM, GAS_WARNING_PPM, PROXIMITY_ALERT_CM, WATER_ALARM_PCT } from '../utils/smartHomeEngine';
import { fanPctToRpm } from '../utils/hardwarePinout';

interface TelemetryStripProps {
  device: DeviceState;
}

export function TelemetryStrip({ device }: TelemetryStripProps) {
  const watts = computeAcLoadWatts(device);
  const fanRpm = fanPctToRpm(device.fanSpeed);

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
      ? { label: 'إضاءة نهارية قوية', tone: 'text-slate-600' }
      : device.light > 35
        ? { label: 'إضاءة متوسطة', tone: 'text-slate-600' }
        : { label: 'إضاءة ليلية خافتة', tone: 'text-blue-700' };

  return (
    <div className="flex flex-col gap-3">
      {/* Row 1: Core Environmental & Security Sensors */}
      <section
        aria-label="قراءات الحساسات اللحظية"
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-slate-200 overflow-hidden"
      >
        <div className="p-4 flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-500">درجة الحرارة (DHT22)</span>
          <div className="flex items-baseline gap-1 font-mono tabular-nums" dir="ltr">
            <span className="text-2xl sm:text-3xl font-bold text-slate-900">
              {device.powerOn ? device.temp.toFixed(1) : '--.-'}
            </span>
            <span className="text-xs font-medium text-slate-400">°C</span>
          </div>
          <span className={`text-xs font-semibold ${tempStatus.tone}`}>{tempStatus.label}</span>
        </div>

        <div className="p-4 flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-500">الرطوبة النسبية</span>
          <div className="flex items-baseline gap-1 font-mono tabular-nums" dir="ltr">
            <span className="text-2xl sm:text-3xl font-bold text-slate-900">
              {device.powerOn ? device.hum : '--'}
            </span>
            <span className="text-xs font-medium text-slate-400">%RH</span>
          </div>
          <span className={`text-xs font-semibold ${humStatus.tone}`}>{humStatus.label}</span>
        </div>

        <div className="p-4 flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-500">حساس الغاز (MQ-2)</span>
          <div className="flex items-baseline gap-1 font-mono tabular-nums" dir="ltr">
            <span
              className={`text-2xl sm:text-3xl font-bold ${
                device.gas >= GAS_ALARM_PPM ? 'text-rose-700' : 'text-slate-900'
              }`}
            >
              {device.powerOn ? device.gas : '---'}
            </span>
            <span className="text-xs font-medium text-slate-400">ppm</span>
          </div>
          <span className={`text-xs font-semibold ${gasStatus.tone}`}>{gasStatus.label}</span>
        </div>

        <div className="p-4 flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-500">شدة الإضاءة (LDR)</span>
          <div className="flex items-baseline gap-1 font-mono tabular-nums" dir="ltr">
            <span className="text-2xl sm:text-3xl font-bold text-slate-900">
              {device.powerOn ? device.light : '--'}
            </span>
            <span className="text-xs font-medium text-slate-400">%</span>
          </div>
          <span className={`text-xs font-semibold ${lightStatus.tone}`}>{lightStatus.label}</span>
        </div>

        <div className="p-4 flex flex-col gap-1 col-span-2 sm:col-span-1">
          <span className="text-xs font-semibold text-slate-500">مستشعر الحركة (PIR)</span>
          <div className="text-2xl sm:text-3xl font-bold text-slate-900 leading-tight">
            {!device.powerOn ? 'متوقف' : device.motion ? 'رصد حركة' : 'هادئ'}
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
                : 'حركة داخل الغرفة'
              : 'لا توجد حركة حالياً'}
          </span>
        </div>
      </section>

      {/* Row 2: Extended Smart Hardware Telemetry Strip */}
      <section
        aria-label="حالة الأجهزة والمشغلات الإضافية"
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-slate-200 overflow-hidden text-xs"
      >
        <div className="px-4 py-3 flex flex-col gap-0.5">
          <span className="text-slate-500 font-semibold">مسافة المدخل (HC-SR04)</span>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono font-bold text-base text-slate-900 tabular-nums" dir="ltr">
              {device.powerOn ? `${device.distanceCm} cm` : '---'}
            </span>
            <span className={device.distanceCm <= PROXIMITY_ALERT_CM ? 'text-teal-700 font-bold' : 'text-slate-500'}>
              {device.distanceCm <= PROXIMITY_ALERT_CM ? 'اقتراب' : 'آمن'}
            </span>
          </div>
        </div>

        <div className="px-4 py-3 flex flex-col gap-0.5">
          <span className="text-slate-500 font-semibold">تسرب المياه والصمام</span>
          <div className="flex items-baseline justify-between gap-2">
            <span
              className={`font-mono font-bold text-base tabular-nums ${
                device.waterLevel >= WATER_ALARM_PCT ? 'text-rose-700' : 'text-slate-900'
              }`}
              dir="ltr"
            >
              {device.powerOn ? `${device.waterLevel}%` : '--%'}
            </span>
            <span className={device.waterValveClosed ? 'text-rose-700 font-bold' : 'text-emerald-700 font-semibold'}>
              {device.waterValveClosed ? 'الصمام مغلق' : 'التدفق مفتوح'}
            </span>
          </div>
        </div>

        <div className="px-4 py-3 flex flex-col gap-0.5">
          <span className="text-slate-500 font-semibold">قفل الباب (SG90 Servo)</span>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-bold text-base text-slate-900">
              {device.doorOpen ? 'مفتوح' : 'مقفول'}
            </span>
            <span className="font-mono text-slate-500 tabular-nums" dir="ltr">
              {device.servoAngle}°
            </span>
          </div>
        </div>

        <div className="px-4 py-3 flex flex-col gap-0.5">
          <span className="text-slate-500 font-semibold">شفاط التهوية (PWM)</span>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono font-bold text-base text-slate-900 tabular-nums" dir="ltr">
              {device.fanSpeed}%
            </span>
            <span className="font-mono text-slate-500 tabular-nums" dir="ltr">
              {fanRpm} RPM
            </span>
          </div>
        </div>

        <div className="px-4 py-3 flex flex-col gap-0.5 col-span-2 sm:col-span-1">
          <span className="text-slate-500 font-semibold">الحمل الكهربائي والطاقة</span>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono font-bold text-base text-slate-900 tabular-nums" dir="ltr">
              {watts} W
            </span>
            <span className="font-mono text-slate-500 tabular-nums" dir="ltr">
              {device.energyWh.toFixed(1)} Wh
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
