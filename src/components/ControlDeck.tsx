import {
  BellOff,
  Flame,
  Footprints,
  Power,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  ThermometerSun,
} from 'lucide-react';
import type { DeviceState, OperatingMode, ProfileId, ThermostatConfig } from '../types/smartHome';
import { PROFILES } from '../utils/smartHomeEngine';

interface ControlDeckProps {
  device: DeviceState;
  mode: OperatingMode;
  onToggleRelay: (nextOn: boolean) => void;
  onToggleAlarmArm: (armed: boolean) => void;
  onTestAlarm: () => void;
  onMuteAlarm: () => void;
  onSelectProfile: (profile: ProfileId) => void;
  onUpdateThermostat: (next: ThermostatConfig) => void;
  onSimInject: (kind: 'gas' | 'motion' | 'heat') => void;
}

const PROFILE_ORDER: ProfileId[] = ['home', 'away', 'night', 'eco'];

export function ControlDeck({
  device,
  mode,
  onToggleRelay,
  onToggleAlarmArm,
  onTestAlarm,
  onMuteAlarm,
  onSelectProfile,
  onUpdateThermostat,
  onSimInject,
}: ControlDeckProps) {
  const halfBand = Math.max(0.2, device.thermostat.hysteresis) / 2;
  const turnOnTemp = (device.thermostat.targetTemp + halfBand).toFixed(1);
  const turnOffTemp = (device.thermostat.targetTemp - halfBand).toFixed(1);

  return (
    <div className="flex flex-col gap-5">
      {/* Relay & Alarm Control Panel */}
      <section
        aria-label="التحكم بالمرحل والإنذار"
        className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-5"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900">التحكم الفوري بالمخارج</h2>
          <span className="text-xs font-mono text-slate-400" dir="ltr">
            GPIO26 / GPIO27
          </span>
        </div>

        {/* Relay Control */}
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="min-w-0">
            <div className="text-sm font-bold text-slate-900">المرحل الكهربائي (Relay)</div>
            <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
              <span className={device.relay ? 'text-emerald-700 font-semibold' : 'text-slate-600 font-semibold'}>
                {device.relay ? 'مُشغّل (ON)' : 'متوقف (OFF)'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {device.relaySource === 'thermostat'
                  ? 'تحكم تلقائي عبر الثرموستات'
                  : device.relaySource === 'profile'
                    ? 'مضبوط عبر الوضع النشط'
                    : 'تحكم يدوي مباشر'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onToggleRelay(!device.relay)}
            aria-pressed={device.relay}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              device.relay
                ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                : 'bg-slate-900 hover:bg-slate-800 text-white'
            }`}
          >
            <Power className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{device.relay ? 'إيقاف Relay' : 'تشغيل Relay'}</span>
          </button>
        </div>

        {/* Alarm & Buzzer Control */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900">نظام الإنذار والصافرة (Buzzer)</div>
              <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                <span
                  className={
                    device.alarmActive
                      ? 'text-rose-700 font-bold'
                      : device.alarmArmed
                        ? 'text-amber-700 font-semibold'
                        : 'text-slate-600'
                  }
                >
                  {device.alarmActive
                    ? 'إنذار نشط الآن'
                    : device.alarmArmed
                      ? 'حماية الحركة مفعّلة (Armed)'
                      : 'مراقبة الغاز فقط (Disarmed)'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onToggleAlarmArm(!device.alarmArmed)}
                aria-pressed={device.alarmArmed}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  device.alarmArmed
                    ? 'bg-amber-100 text-amber-900 hover:bg-amber-200'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{device.alarmArmed ? 'تعطيل الحماية' : 'تفعيل الحماية'}</span>
              </button>

              {device.alarmActive ? (
                <button
                  type="button"
                  onClick={onMuteAlarm}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-white bg-rose-700 hover:bg-rose-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>كتم الإنذار</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onTestAlarm}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>اختبار</span>
                </button>
              )}
            </div>
          </div>

          {device.alarmActive && (
            <div
              role="alert"
              className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-900 flex items-center justify-between gap-3"
            >
              <span className="font-semibold">
                سبب الإنذار: {device.alarmReason || 'اختبار يدوي للصافرة'}
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Thermostat Automation Panel */}
      <section
        aria-label="التحكم الحراري التلقائي"
        className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
            <h2 className="text-base font-bold text-slate-900">التحكم الحراري التلقائي (Thermostat)</h2>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={device.thermostat.enabled}
            onClick={() =>
              onUpdateThermostat({
                ...device.thermostat,
                enabled: !device.thermostat.enabled,
              })
            }
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              device.thermostat.enabled
                ? 'bg-blue-700 text-white hover:bg-blue-800'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {device.thermostat.enabled ? 'مُفعّل تلقائياً' : 'متوقف (يدوي)'}
          </button>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between">
            <label htmlFor="target-temp-slider" className="text-xs font-semibold text-slate-600">
              درجة الحرارة المستهدفة
            </label>
            <div className="font-mono tabular-nums text-xl font-bold text-slate-900" dir="ltr">
              {device.thermostat.targetTemp.toFixed(1)}
              <span className="text-xs font-medium text-slate-400 ml-1">°C</span>
            </div>
          </div>

          <input
            id="target-temp-slider"
            type="range"
            min={18}
            max={34}
            step={0.5}
            value={device.thermostat.targetTemp}
            onChange={(e) =>
              onUpdateThermostat({
                ...device.thermostat,
                targetTemp: Number(e.target.value),
              })
            }
            className="w-full accent-blue-700 cursor-pointer"
          />

          <div className="flex items-center justify-between text-xs text-slate-500 font-mono tabular-nums" dir="ltr">
            <span>18.0°C</span>
            <span>
              ON ≥ {turnOnTemp}°C · OFF ≤ {turnOffTemp}°C
            </span>
            <span>34.0°C</span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
          <span className="text-xs font-semibold text-slate-600">هامش الاستقرار (Hysteresis)</span>
          <div role="group" aria-label="هامش الاستقرار الحراري" className="inline-flex gap-1 p-1 bg-slate-100 rounded-lg">
            {[0.5, 1.0, 1.5, 2.0].map((h) => {
              const active = Math.abs(device.thermostat.hysteresis - h) < 0.05;
              return (
                <button
                  key={h}
                  type="button"
                  onClick={() => onUpdateThermostat({ ...device.thermostat, hysteresis: h })}
                  aria-pressed={active}
                  className={`px-2.5 py-1 text-xs font-mono font-semibold rounded-md transition-colors cursor-pointer ${
                    active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                  dir="ltr"
                >
                  ±{(h / 2).toFixed(2)}°
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Operating Profiles */}
      <section
        aria-label="أوضاع المنزل الذكي"
        className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-3"
      >
        <h2 className="text-base font-bold text-slate-900">أوضاع التشغيل السريعة (Profiles)</h2>
        <div className="grid grid-cols-2 gap-2.5">
          {PROFILE_ORDER.map((pid) => {
            const p = PROFILES[pid];
            const active = device.profile === pid;
            return (
              <button
                key={pid}
                type="button"
                onClick={() => onSelectProfile(pid)}
                aria-pressed={active}
                className={`text-right p-3 rounded-lg border transition-colors cursor-pointer flex flex-col gap-1 ${
                  active
                    ? 'bg-blue-50 border-blue-600 text-slate-900'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold">{p.nameAr}</span>
                  <span className="text-[11px] font-mono text-slate-500" dir="ltr">
                    {p.nameEn}
                  </span>
                </div>
                <span className="text-xs text-slate-500 leading-relaxed">{p.description}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Simulation Event Injector (only in simulation mode) */}
      {mode === 'sim' && (
        <section
          aria-label="اختبار سيناريوهات المحاكاة"
          className="bg-slate-100/80 border border-slate-200 rounded-xl p-4 flex flex-col gap-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold text-slate-700">اختبار حساسات المحاكي المدمج</h2>
            <span className="text-[11px] text-slate-500">لتجربة الأتمتة والإنذار بدون Wokwi</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onSimInject('gas')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-800 bg-white border border-slate-200 hover:border-rose-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Flame className="w-3.5 h-3.5" aria-hidden="true" />
              <span>محاكاة تسرب غاز</span>
            </button>
            <button
              type="button"
              onClick={() => onSimInject('motion')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-900 bg-white border border-slate-200 hover:border-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Footprints className="w-3.5 h-3.5" aria-hidden="true" />
              <span>محاكاة حركة PIR</span>
            </button>
            <button
              type="button"
              onClick={() => onSimInject('heat')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-900 bg-white border border-slate-200 hover:border-blue-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ThermometerSun className="w-3.5 h-3.5" aria-hidden="true" />
              <span>محاكاة ارتفاع حرارة</span>
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
