import {
  BellOff,
  DoorClosed,
  DoorOpen,
  Droplets,
  Fan,
  Flame,
  Footprints,
  Lightbulb,
  Moon,
  Power,
  Radar,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  ThermometerSun,
} from 'lucide-react';
import type {
  DeviceState,
  OperatingMode,
  ProfileId,
  RgbLightState,
  ThermostatConfig,
} from '../types/smartHome';
import { PROFILES } from '../utils/smartHomeEngine';
import { fanPctToRpm } from '../utils/hardwarePinout';

interface ControlDeckProps {
  device: DeviceState;
  mode: OperatingMode;
  onToggleRelay: (nextOn: boolean) => void;
  onToggleValve: (closed: boolean) => void;
  onSetDoorAngle: (angle: number) => void;
  onSetFan: (speed: number, auto: boolean) => void;
  onUpdateRgb: (next: RgbLightState) => void;
  onToggleAlarmArm: (armed: boolean) => void;
  onTestAlarm: () => void;
  onMuteAlarm: () => void;
  onSelectProfile: (profile: ProfileId) => void;
  onUpdateThermostat: (next: ThermostatConfig) => void;
  onSimInject: (kind: 'gas' | 'motion' | 'heat' | 'water' | 'night' | 'approach') => void;
}

const PROFILE_ORDER: ProfileId[] = ['home', 'away', 'night', 'eco'];

const RGB_SWATCHES: Array<{ label: string; r: number; g: number; b: number }> = [
  { label: 'دافئ', r: 255, g: 200, b: 120 },
  { label: 'أبيض', r: 245, g: 250, b: 255 },
  { label: 'ليلي', r: 80, g: 155, b: 255 },
  { label: 'زمردي', r: 52, g: 211, b: 153 },
  { label: 'تنبيه', r: 239, g: 68, b: 68 },
];

export function ControlDeck({
  device,
  mode,
  onToggleRelay,
  onToggleValve,
  onSetDoorAngle,
  onSetFan,
  onUpdateRgb,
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
  const disabled = !device.powerOn;

  return (
    <div className="flex flex-col gap-5">
      {/* Primary Outputs & Actuators Control Panel */}
      <section
        aria-label="التحكم الفوري بالمخارج والأجهزة"
        className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900">التحكم الفوري بجميع أجهزة الهاردوير</h2>
          <span className="text-xs font-mono text-slate-400" dir="ltr">
            6 Actuators
          </span>
        </div>

        {/* 1. Relay CH1 — AC Cooling */}
        <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-slate-100">
          <div className="min-w-0">
            <div className="text-sm font-bold text-slate-900">المرحل CH1 — التكييف (GPIO26)</div>
            <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
              <span className={device.relay ? 'text-emerald-700 font-semibold' : 'text-slate-600 font-semibold'}>
                {device.relay ? 'مُشغّل (ON · 1180W)' : 'متوقف (OFF)'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {device.relaySource === 'thermostat'
                  ? 'ثرموستات تلقائي'
                  : device.relaySource === 'profile'
                    ? 'الوضع النشط'
                    : 'تحكم يدوي'}
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={disabled}
            onClick={() => onToggleRelay(!device.relay)}
            aria-pressed={device.relay}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${
              device.relay
                ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                : 'bg-slate-900 hover:bg-slate-800 text-white'
            }`}
          >
            <Power className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{device.relay ? 'إيقاف Relay' : 'تشغيل Relay'}</span>
          </button>
        </div>

        {/* 2. Smart Door Servo (SG90 GPIO18) */}
        <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-slate-100">
          <div className="min-w-0">
            <div className="text-sm font-bold text-slate-900">قفل الباب الذكي (SG90 · GPIO18)</div>
            <div className="text-xs text-slate-500 mt-0.5">
              <span className={device.doorOpen ? 'text-amber-700 font-semibold' : 'text-slate-600 font-semibold'}>
                {device.doorOpen ? `مفتوح (${device.servoAngle}°)` : `مقفول بإحكام (${device.servoAngle}°)`}
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={disabled}
            onClick={() => onSetDoorAngle(device.doorOpen ? 0 : 90)}
            aria-pressed={device.doorOpen}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${
              device.doorOpen
                ? 'bg-amber-600 hover:bg-amber-700 text-white'
                : 'bg-slate-900 hover:bg-slate-800 text-white'
            }`}
          >
            {device.doorOpen ? (
              <>
                <DoorClosed className="w-3.5 h-3.5" aria-hidden="true" />
                <span>قفل الباب</span>
              </>
            ) : (
              <>
                <DoorOpen className="w-3.5 h-3.5" aria-hidden="true" />
                <span>فتح الباب</span>
              </>
            )}
          </button>
        </div>

        {/* 3. Safety Water Valve CH2 (GPIO14) */}
        <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-slate-100">
          <div className="min-w-0">
            <div className="text-sm font-bold text-slate-900">صمام المياه الذكي (CH2 · GPIO14)</div>
            <div className="text-xs text-slate-500 mt-0.5">
              <span className={device.waterValveClosed ? 'text-rose-700 font-semibold' : 'text-sky-700 font-semibold'}>
                {device.waterValveClosed ? 'مغلق (قطع طارئ)' : 'مفتوح (تدفق طبيعي)'}
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={disabled}
            onClick={() => onToggleValve(!device.waterValveClosed)}
            aria-pressed={device.waterValveClosed}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${
              device.waterValveClosed
                ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                : 'bg-sky-700 hover:bg-sky-800 text-white'
            }`}
          >
            <Droplets className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{device.waterValveClosed ? 'فتح الصمام' : 'غلق الصمام'}</span>
          </button>
        </div>

        {/* 4. Exhaust Ventilation Fan PWM (GPIO25) */}
        <div className="flex flex-col gap-2 pb-3.5 border-b border-slate-100">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Fan className="w-4 h-4 text-cyan-600 shrink-0" aria-hidden="true" />
              <span>مروحة الشفط (PWM · GPIO25)</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold text-slate-700 tabular-nums" dir="ltr">
                {device.fanSpeed}% · {fanPctToRpm(device.fanSpeed)} RPM
              </span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onSetFan(device.fanSpeed, !device.fanAuto)}
                className={`px-2 py-1 text-[11px] font-bold rounded-md cursor-pointer ${
                  device.fanAuto ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {device.fanAuto ? 'تلقائي' : 'يدوي'}
              </button>
            </div>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            disabled={disabled}
            aria-label="سرعة مروحة الشفط"
            value={device.fanSpeed}
            onChange={(e) => onSetFan(Number(e.target.value), false)}
            className="w-full accent-cyan-600 cursor-pointer"
          />
        </div>

        {/* 5. Smart RGB Lighting (GPIO16/17/19) */}
        <div className="flex flex-col gap-2.5 pb-3.5 border-b border-slate-100">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Lightbulb className="w-4 h-4 text-amber-500 shrink-0" aria-hidden="true" />
              <span>الإضاءة الذكية RGB (GPIO16-19)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={disabled}
                onClick={() => onUpdateRgb({ ...device.rgbLight, autoByLdr: !device.rgbLight.autoByLdr })}
                className={`px-2 py-1 text-[11px] font-bold rounded-md cursor-pointer ${
                  device.rgbLight.autoByLdr ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {device.rgbLight.autoByLdr ? 'تلقائي LDR' : 'يدوي'}
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onUpdateRgb({ ...device.rgbLight, on: !device.rgbLight.on, autoByLdr: false })}
                className={`px-3 py-1 text-xs font-bold rounded-md cursor-pointer ${
                  device.rgbLight.on ? 'bg-amber-600 text-white' : 'bg-slate-900 text-white'
                }`}
              >
                {device.rgbLight.on ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {RGB_SWATCHES.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  disabled={disabled}
                  title={s.label}
                  onClick={() =>
                    onUpdateRgb({ ...device.rgbLight, on: true, r: s.r, g: s.g, b: s.b, autoByLdr: false })
                  }
                  className="w-6 h-6 rounded-full border border-slate-300 hover:scale-110 transition-transform cursor-pointer"
                  style={{ backgroundColor: `rgb(${s.r},${s.g},${s.b})` }}
                />
              ))}
            </div>
            <div className="flex items-center gap-2 flex-1 min-w-[120px] max-w-[180px]">
              <input
                type="range"
                min={10}
                max={100}
                disabled={disabled}
                aria-label="سطوع الإضاءة الذكية RGB"
                value={device.rgbLight.brightness}
                onChange={(e) =>
                  onUpdateRgb({ ...device.rgbLight, on: true, brightness: Number(e.target.value), autoByLdr: false })
                }
                className="w-full accent-amber-600 cursor-pointer"
              />
              <span className="text-[11px] font-mono text-slate-500 w-8 text-left" dir="ltr">
                {device.rgbLight.brightness}%
              </span>
            </div>
          </div>
        </div>

        {/* 6. Alarm & Buzzer Control */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900">نظام الإنذار والصافرة (GPIO27)</div>
              <div className="text-xs text-slate-500 mt-0.5">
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
                      ? 'حماية مفعّلة (Armed)'
                      : 'مراقبة الغاز والمياه فقط'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={disabled}
                onClick={() => onToggleAlarmArm(!device.alarmArmed)}
                aria-pressed={device.alarmArmed}
                className={`inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  device.alarmArmed
                    ? 'bg-amber-100 text-amber-900 hover:bg-amber-200'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{device.alarmArmed ? 'تعطيل' : 'تفعيل'}</span>
              </button>

              {device.alarmActive ? (
                <button
                  type="button"
                  onClick={onMuteAlarm}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-bold text-white bg-rose-700 hover:bg-rose-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>كتم</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={onTestAlarm}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
              className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-900"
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
            <h2 className="text-base font-bold text-slate-900">الثرموستات التلقائي (Thermostat)</h2>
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

      {/* Simulation Event Injector */}
      {mode === 'sim' && (
        <section
          aria-label="اختبار سيناريوهات المحاكاة"
          className="bg-slate-100/80 border border-slate-200 rounded-xl p-4 flex flex-col gap-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold text-slate-700">حقن أحداث الحساسات الفيزيائية</h2>
            <span className="text-[11px] text-slate-500">تختبر الأتمتة والمشغلات فوراً</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onSimInject('gas')}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-rose-800 bg-white border border-slate-200 hover:border-rose-300 rounded-lg cursor-pointer"
            >
              <Flame className="w-3.5 h-3.5" aria-hidden="true" />
              <span>تسرب غاز MQ-2</span>
            </button>
            <button
              type="button"
              onClick={() => onSimInject('water')}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-sky-900 bg-white border border-slate-200 hover:border-sky-300 rounded-lg cursor-pointer"
            >
              <Droplets className="w-3.5 h-3.5" aria-hidden="true" />
              <span>تسرب مياه</span>
            </button>
            <button
              type="button"
              onClick={() => onSimInject('motion')}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-amber-900 bg-white border border-slate-200 hover:border-amber-300 rounded-lg cursor-pointer"
            >
              <Footprints className="w-3.5 h-3.5" aria-hidden="true" />
              <span>حركة PIR</span>
            </button>
            <button
              type="button"
              onClick={() => onSimInject('heat')}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-blue-900 bg-white border border-slate-200 hover:border-blue-300 rounded-lg cursor-pointer"
            >
              <ThermometerSun className="w-3.5 h-3.5" aria-hidden="true" />
              <span>موجة حر DHT22</span>
            </button>
            <button
              type="button"
              onClick={() => onSimInject('night')}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-200 hover:border-slate-400 rounded-lg cursor-pointer"
            >
              <Moon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>حلول الليل LDR</span>
            </button>
            <button
              type="button"
              onClick={() => onSimInject('approach')}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-teal-900 bg-white border border-slate-200 hover:border-teal-300 rounded-lg cursor-pointer"
            >
              <Radar className="w-3.5 h-3.5" aria-hidden="true" />
              <span>اقتراب سونار</span>
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
