import { useState } from 'react';
import {
  BellOff,
  CreditCard,
  DoorClosed,
  DoorOpen,
  Droplets,
  Fan,
  KeyRound,
  Lightbulb,
  Power,
  Radar,
  ShieldAlert,
  Sliders,
  Sun,
  Moon,
  Sunset,
} from 'lucide-react';
import type { DeviceState, HardwarePartId, LcdMode, RgbLightState } from '../../types/smartHome';
import {
  adcToVoltage,
  computePowerBudget,
  distanceToEchoUs,
  fanPctToRpm,
  gasPpmToAdc,
  lightPctToAdc,
  servoAngleToPulseUs,
  waterPctToAdc,
  type ManualSensorPatch,
} from '../../utils/hardwarePinout';
import { GAS_ALARM_PPM, PROXIMITY_ALERT_CM, WATER_ALARM_PCT } from '../../utils/smartHomeEngine';
import { PART_LABELS } from '../../utils/hardwareCatalog';

const RGB_SCENES: Array<{ label: string; r: number; g: number; b: number; brightness: number }> = [
  { label: 'دافئ', r: 255, g: 196, b: 120, brightness: 80 },
  { label: 'أبيض نهاري', r: 245, g: 250, b: 255, brightness: 100 },
  { label: 'أزرق ليلي', r: 80, g: 155, b: 255, brightness: 35 },
  { label: 'أخضر هادئ', r: 52, g: 211, b: 153, brightness: 65 },
  { label: 'طوارئ أحمر', r: 239, g: 68, b: 68, brightness: 100 },
];

const KEYPAD_KEYS = [
  ['1', '2', '3', 'A'],
  ['4', '5', '6', 'B'],
  ['7', '8', '9', 'C'],
  ['*', '0', '#', 'D'],
];

interface ComponentInspectorProps {
  device: DeviceState;
  selectedPart: HardwarePartId;
  onSelectPart: (part: HardwarePartId) => void;
  onManualSensorChange: (patch: ManualSensorPatch) => void;
  onTogglePower: () => void;
  onResetEsp32: () => void;
  onToggleRelay: (nextOn: boolean) => void;
  onToggleValve: (closed: boolean) => void;
  onSetDoorAngle: (angle: number) => void;
  onSetFan: (speed: number, auto: boolean) => void;
  onUpdateRgb: (next: RgbLightState) => void;
  onToggleAlarmArm: (armed: boolean) => void;
  onTestAlarm: () => void;
  onMuteAlarm: () => void;
  onKeypadPress: (key: string) => void;
  onRfidTap: (uid: string, authorized: boolean) => void;
  onUpdateLcdHardware: (patch: { backlight?: boolean; contrast?: number; mode?: LcdMode }) => void;
}

export function ComponentInspector({
  device,
  selectedPart,
  onSelectPart,
  onManualSensorChange,
  onTogglePower,
  onResetEsp32,
  onToggleRelay,
  onToggleValve,
  onSetDoorAngle,
  onSetFan,
  onUpdateRgb,
  onToggleAlarmArm,
  onTestAlarm,
  onMuteAlarm,
  onKeypadPress,
  onRfidTap,
  onUpdateLcdHardware,
}: ComponentInspectorProps) {
  const [panelTab, setPanelTab] = useState<'selected' | 'all'>('selected');

  const meta = PART_LABELS[selectedPart];
  const gasAdc = gasPpmToAdc(device.gas);
  const ldrAdc = lightPctToAdc(device.light);
  const waterAdc = waterPctToAdc(device.waterLevel);
  const power = computePowerBudget(device);
  const disabled = !device.powerOn;

  return (
    <section
      aria-label="فحص ومعايرة أجهزة الهاردوير"
      className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col gap-4"
    >
      {/* Inspector Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-slate-900 truncate">
            {panelTab === 'selected' ? meta.title : 'معايرة جميع الحساسات والمشغلات'}
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5 truncate">
            {panelTab === 'selected' ? `${meta.pin} · ${meta.role}` : 'تحكم سريع ومباشر بكل أجهزة الدائرة'}
          </p>
        </div>

        <div className="inline-flex p-0.5 bg-slate-100 rounded-lg shrink-0">
          <button
            type="button"
            onClick={() => setPanelTab('selected')}
            className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
              panelTab === 'selected' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            الجهاز المحدد
          </button>
          <button
            type="button"
            onClick={() => setPanelTab('all')}
            className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
              panelTab === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            كل الأجهزة
          </button>
        </div>
      </div>

      {/* Quick Part Selector Pills when in Selected mode */}
      {panelTab === 'selected' && (
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['esp32', 'ESP32'],
              ['keypad', 'Keypad/RFID'],
              ['servo', 'الباب Servo'],
              ['rgb', 'إضاءة RGB'],
              ['fan', 'المروحة'],
              ['relay', 'التكييف'],
              ['valve', 'الصمام'],
              ['dht22', 'DHT22'],
              ['mq2', 'غاز MQ-2'],
              ['ldr', 'إضاءة LDR'],
              ['pir', 'حركة PIR'],
              ['ultrasonic', 'المسافة'],
              ['water', 'المياه'],
              ['lcd', 'LCD'],
              ['buzzer', 'الصافرة'],
            ] as Array<[HardwarePartId, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => onSelectPart(id)}
              className={`px-2 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                selectedPart === id
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {/* Power-off warning banner */}
      {disabled && (
        <div
          role="alert"
          className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2.5 text-xs text-amber-900 flex items-center justify-between gap-2"
        >
          <span className="font-semibold">مصدر الطاقة 5V متوقف — شغّل الطاقة لتفعيل الدائرة.</span>
          <button
            type="button"
            onClick={onTogglePower}
            className="px-2.5 py-1 font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer shrink-0"
          >
            تشغيل 5V
          </button>
        </div>
      )}

      {/* === CONTEXTUAL SELECTED COMPONENT INSPECTOR === */}
      {panelTab === 'selected' && (
        <div className="flex flex-col gap-3.5">
          {selectedPart === 'esp32' && (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                  <span className="text-slate-500 block">جهد وتيار اللوحة</span>
                  <span className="font-mono font-bold text-slate-900" dir="ltr">
                    {power.totalDcMa} mA ({power.dcPowerWatts}W)
                  </span>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                  <span className="text-slate-500 block">حمل الـAC المتصل</span>
                  <span className="font-mono font-bold text-emerald-700" dir="ltr">
                    {power.acLoadWatts} W · {device.energyWh.toFixed(2)} Wh
                  </span>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                  <span className="text-slate-500 block">الذاكرة الحرة (Heap)</span>
                  <span className="font-mono font-bold text-slate-900" dir="ltr">
                    {device.freeHeapKb} KB
                  </span>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                  <span className="text-slate-500 block">قوة WiFi</span>
                  <span className="font-mono font-bold text-slate-900" dir="ltr">
                    {device.rssi} dBm
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onTogglePower}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold rounded-lg cursor-pointer ${
                    device.powerOn
                      ? 'bg-rose-700 hover:bg-rose-800 text-white'
                      : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                  }`}
                >
                  <Power className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{device.powerOn ? 'فصل طاقة 5V' : 'توصيل طاقة 5V'}</span>
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={onResetEsp32}
                  className="px-3 py-2 text-xs font-bold bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white rounded-lg cursor-pointer"
                >
                  إعادة تشغيل EN RESET
                </button>
              </div>
            </div>
          )}

          {selectedPart === 'keypad' && (
            <div className="flex flex-col gap-3">
              <div className="bg-slate-900 text-slate-100 rounded-lg p-3 flex items-center justify-between gap-2 font-mono text-xs" dir="ltr">
                <span className="flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                  <span>PIN: {device.keypadBuffer ? '*'.repeat(device.keypadBuffer.length) : '____'}</span>
                </span>
                <span className="text-slate-400">Default: {device.accessPin}#</span>
              </div>

              <div className="text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                الحالة: {device.lastAccessLabel}
              </div>

              {/* Real 4x4 Interactive Membrane Keypad */}
              <div className="grid grid-cols-4 gap-1.5" dir="ltr">
                {KEYPAD_KEYS.flat().map((k) => (
                  <button
                    key={k}
                    type="button"
                    disabled={disabled}
                    onClick={() => onKeypadPress(k)}
                    className={`py-2.5 text-sm font-mono font-bold rounded-lg border transition-colors cursor-pointer disabled:opacity-40 ${
                      k === '#'
                        ? 'bg-emerald-700 hover:bg-emerald-800 text-white border-emerald-700'
                        : k === '*'
                          ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                          : ['A', 'B', 'C', 'D'].includes(k)
                            ? 'bg-blue-50 hover:bg-blue-100 text-blue-800 border-blue-200'
                            : 'bg-slate-50 hover:bg-slate-200 text-slate-900 border-slate-200'
                    }`}
                  >
                    {k}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-500">
                أدخل <span className="font-mono font-bold">{device.accessPin}#</span> لفتح/قفل الباب · <span className="font-mono">*</span> للمسح · <span className="font-mono">A/B/C/D</span> لتبديل الأوضاع (Home/Away/Night/Eco).
              </p>

              {/* RFID Cards */}
              <div className="pt-2 border-t border-slate-100 flex flex-col gap-2">
                <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                  <span>تمرير بطاقة RFID / NFC</span>
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onRfidTap('A4:7F:21:9C', true)}
                    className="px-3 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 rounded-lg cursor-pointer"
                  >
                    بطاقة المالك (مصرح)
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onRfidTap('FF:00:13:88', false)}
                    className="px-3 py-2 text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 disabled:opacity-40 rounded-lg cursor-pointer"
                  >
                    بطاقة مجهولة (مرفوض)
                  </button>
                </div>
              </div>
            </div>
          )}

          {selectedPart === 'servo' && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">زاوية محرك السيرفو SG90</span>
                <span className="font-mono font-bold text-slate-900" dir="ltr">
                  {device.servoAngle}° · {servoAngleToPulseUs(device.servoAngle)}µs
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={180}
                step={5}
                disabled={disabled}
                value={device.servoAngle}
                onChange={(e) => onSetDoorAngle(Number(e.target.value))}
                className="w-full accent-amber-600 cursor-pointer"
              />
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onSetDoorAngle(0)}
                  className={`inline-flex items-center justify-center gap-1 py-2 text-xs font-bold rounded-lg cursor-pointer ${
                    device.servoAngle < 45 ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <DoorClosed className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>قفل (0°)</span>
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onSetDoorAngle(90)}
                  className={`inline-flex items-center justify-center gap-1 py-2 text-xs font-bold rounded-lg cursor-pointer ${
                    device.servoAngle >= 45 && device.servoAngle <= 110
                      ? 'bg-amber-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <DoorOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>فتح (90°)</span>
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onSetDoorAngle(150)}
                  className="py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg cursor-pointer"
                >
                  فتح واسع (150°)
                </button>
              </div>
            </div>
          )}

          {selectedPart === 'rgb' && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onUpdateRgb({ ...device.rgbLight, on: !device.rgbLight.on, autoByLdr: false })}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg cursor-pointer ${
                    device.rgbLight.on ? 'bg-amber-600 text-white' : 'bg-slate-900 text-white'
                  }`}
                >
                  <Lightbulb className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{device.rgbLight.on ? 'إطفاء الإضاءة' : 'تشغيل الإضاءة'}</span>
                </button>

                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onUpdateRgb({ ...device.rgbLight, autoByLdr: !device.rgbLight.autoByLdr })}
                  className={`px-3 py-2 text-xs font-semibold rounded-lg cursor-pointer ${
                    device.rgbLight.autoByLdr ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {device.rgbLight.autoByLdr ? 'تلقائي مع LDR: مفعّل' : 'تحكم يدوي'}
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {RGB_SCENES.map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      onUpdateRgb({
                        ...device.rgbLight,
                        on: true,
                        r: s.r,
                        g: s.g,
                        b: s.b,
                        brightness: s.brightness,
                        autoByLdr: false,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-slate-300"
                      style={{ backgroundColor: `rgb(${s.r},${s.g},${s.b})` }}
                    />
                    <span>{s.label}</span>
                  </button>
                ))}
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-slate-700">شدة السطوع (PWM Duty)</span>
                  <span className="font-mono font-bold" dir="ltr">{device.rgbLight.brightness}%</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  disabled={disabled}
                  value={device.rgbLight.brightness}
                  onChange={(e) => onUpdateRgb({ ...device.rgbLight, on: true, brightness: Number(e.target.value), autoByLdr: false })}
                  className="w-full accent-pink-600 cursor-pointer"
                />
              </div>
            </div>
          )}

          {selectedPart === 'fan' && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                  <Fan className="w-3.5 h-3.5 text-cyan-600" aria-hidden="true" />
                  <span>سرعة مروحة الشفط (PWM)</span>
                </span>
                <span className="font-mono font-bold" dir="ltr">
                  {device.fanSpeed}% · {fanPctToRpm(device.fanSpeed)} RPM
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                disabled={disabled}
                value={device.fanSpeed}
                onChange={(e) => onSetFan(Number(e.target.value), false)}
                className="w-full accent-cyan-600 cursor-pointer"
              />
              <div className="flex flex-wrap items-center gap-2">
                {[0, 40, 75, 100].map((v) => (
                  <button
                    key={v}
                    type="button"
                    disabled={disabled}
                    onClick={() => onSetFan(v, false)}
                    className={`px-3 py-1.5 text-xs font-mono font-bold rounded-lg cursor-pointer ${
                      !device.fanAuto && device.fanSpeed === v
                        ? 'bg-cyan-700 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {v}%
                  </button>
                ))}
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onSetFan(device.fanSpeed, !device.fanAuto)}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer ${
                    device.fanAuto ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {device.fanAuto ? 'شفط تلقائي للغاز: مفعّل' : 'تفعيل التلقائي'}
                </button>
              </div>
            </div>
          )}

          {selectedPart === 'dht22' && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <div className="flex justify-between text-xs">
                  <label htmlFor="insp-temp" className="font-semibold text-slate-700">درجة الحرارة (DHT22)</label>
                  <span className="font-mono font-bold" dir="ltr">{device.temp.toFixed(1)} °C</span>
                </div>
                <input
                  id="insp-temp"
                  type="range"
                  min={10}
                  max={45}
                  step={0.5}
                  disabled={disabled}
                  value={device.temp}
                  onChange={(e) => onManualSensorChange({ temp: Number(e.target.value) })}
                  className="w-full accent-blue-700 cursor-pointer"
                />
              </div>
              <div className="flex flex-col gap-1">
                <div className="flex justify-between text-xs">
                  <label htmlFor="insp-hum" className="font-semibold text-slate-700">الرطوبة النسبية</label>
                  <span className="font-mono font-bold" dir="ltr">{device.hum} %RH</span>
                </div>
                <input
                  id="insp-hum"
                  type="range"
                  min={15}
                  max={95}
                  step={1}
                  disabled={disabled}
                  value={device.hum}
                  onChange={(e) => onManualSensorChange({ hum: Number(e.target.value) })}
                  className="w-full accent-teal-600 cursor-pointer"
                />
              </div>
            </div>
          )}

          {selectedPart === 'mq2' && (
            <div className="flex flex-col gap-3">
              <div className="flex justify-between text-xs">
                <label htmlFor="insp-gas" className="font-semibold text-slate-700">تركيز الغاز (MQ-2)</label>
                <span className={`font-mono font-bold ${device.gas >= GAS_ALARM_PPM ? 'text-rose-700' : 'text-slate-900'}`} dir="ltr">
                  {device.gas} ppm · {adcToVoltage(gasAdc)}
                </span>
              </div>
              <input
                id="insp-gas"
                type="range"
                min={100}
                max={800}
                step={10}
                disabled={disabled}
                value={device.gas}
                onChange={(e) => onManualSensorChange({ gas: Number(e.target.value) })}
                className="w-full accent-amber-600 cursor-pointer"
              />
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onManualSensorChange({ gas: 650 })}
                  className="py-2 text-xs font-bold text-white bg-rose-700 hover:bg-rose-800 rounded-lg cursor-pointer"
                >
                  حقن تسرب غاز (650 ppm)
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onManualSensorChange({ gas: 160 })}
                  className="py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  تهوية فورية (160 ppm)
                </button>
              </div>
            </div>
          )}

          {selectedPart === 'ldr' && (
            <div className="flex flex-col gap-3">
              <div className="flex justify-between text-xs">
                <label htmlFor="insp-ldr" className="font-semibold text-slate-700">شدة الإضاءة المحيطة (LDR)</label>
                <span className="font-mono font-bold" dir="ltr">{device.light}% · {adcToVoltage(ldrAdc)}</span>
              </div>
              <input
                id="insp-ldr"
                type="range"
                min={0}
                max={100}
                step={1}
                disabled={disabled}
                value={device.light}
                onChange={(e) => onManualSensorChange({ light: Number(e.target.value) })}
                className="w-full accent-cyan-600 cursor-pointer"
              />
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onManualSensorChange({ light: 88 })}
                  className="inline-flex items-center justify-center gap-1 py-2 text-xs font-semibold bg-amber-50 text-amber-900 border border-amber-200 rounded-lg cursor-pointer"
                >
                  <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>نهار (88%)</span>
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onManualSensorChange({ light: 46 })}
                  className="inline-flex items-center justify-center gap-1 py-2 text-xs font-semibold bg-orange-50 text-orange-900 border border-orange-200 rounded-lg cursor-pointer"
                >
                  <Sunset className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>غروب (46%)</span>
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onManualSensorChange({ light: 12 })}
                  className="inline-flex items-center justify-center gap-1 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg cursor-pointer"
                >
                  <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>ليل (12%)</span>
                </button>
              </div>
            </div>
          )}

          {selectedPart === 'water' && (
            <div className="flex flex-col gap-3">
              <div className="flex justify-between text-xs">
                <label htmlFor="insp-water" className="font-semibold text-slate-700 flex items-center gap-1">
                  <Droplets className="w-3.5 h-3.5 text-sky-600" aria-hidden="true" />
                  <span>نسبة الرطوبة / تسرب المياه</span>
                </label>
                <span className={`font-mono font-bold ${device.waterLevel >= WATER_ALARM_PCT ? 'text-rose-700' : 'text-slate-900'}`} dir="ltr">
                  {device.waterLevel}% · {adcToVoltage(waterAdc)}
                </span>
              </div>
              <input
                id="insp-water"
                type="range"
                min={0}
                max={100}
                step={1}
                disabled={disabled}
                value={device.waterLevel}
                onChange={(e) => onManualSensorChange({ waterLevel: Number(e.target.value) })}
                className="w-full accent-sky-600 cursor-pointer"
              />
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onManualSensorChange({ waterLevel: 88 })}
                  className="py-2 text-xs font-bold text-white bg-sky-700 hover:bg-sky-800 rounded-lg cursor-pointer"
                >
                  محاكاة تسرب (88%)
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onManualSensorChange({ waterLevel: 4 })}
                  className="py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  تجفيف الحساس (4%)
                </button>
              </div>
            </div>
          )}

          {selectedPart === 'ultrasonic' && (
            <div className="flex flex-col gap-3">
              <div className="flex justify-between text-xs">
                <label htmlFor="insp-us" className="font-semibold text-slate-700 flex items-center gap-1">
                  <Radar className="w-3.5 h-3.5 text-teal-600" aria-hidden="true" />
                  <span>مسافة الجسم أمام المدخل</span>
                </label>
                <span className="font-mono font-bold" dir="ltr">
                  {device.distanceCm} cm · {distanceToEchoUs(device.distanceCm)}µs
                </span>
              </div>
              <input
                id="insp-us"
                type="range"
                min={5}
                max={400}
                step={1}
                disabled={disabled}
                value={device.distanceCm}
                onChange={(e) => onManualSensorChange({ distanceCm: Number(e.target.value) })}
                className="w-full accent-teal-600 cursor-pointer"
              />
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onManualSensorChange({ distanceCm: 22 })}
                  className="py-2 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                >
                  اقتراب عند الباب (22 سم)
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onManualSensorChange({ distanceCm: 180 })}
                  className="py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  إبعاد الهدف (180 سم)
                </button>
              </div>
            </div>
          )}

          {selectedPart === 'pir' && (
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                disabled={disabled}
                onClick={() => onManualSensorChange({ motion: !device.motion })}
                className={`py-2.5 text-xs font-bold rounded-lg cursor-pointer ${
                  device.motion ? 'bg-orange-600 hover:bg-orange-700 text-white' : 'bg-slate-900 hover:bg-slate-800 text-white'
                }`}
              >
                {device.motion ? 'PIR: رصد حركة (HIGH 3.3V) — اضغط للإيقاف' : 'تفعيل نبضة حركة PIR'}
              </button>
            </div>
          )}

          {selectedPart === 'relay' && (
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                disabled={disabled}
                onClick={() => onToggleRelay(!device.relay)}
                className={`py-2.5 text-xs font-bold rounded-lg cursor-pointer ${
                  device.relay ? 'bg-emerald-700 hover:bg-emerald-800 text-white' : 'bg-slate-900 hover:bg-slate-800 text-white'
                }`}
              >
                {device.relay ? 'إيقاف مرحل التكييف (ON · 1180W)' : 'تشغيل مرحل التكييف (OFF)'}
              </button>
            </div>
          )}

          {selectedPart === 'valve' && (
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                disabled={disabled}
                onClick={() => onToggleValve(!device.waterValveClosed)}
                className={`py-2.5 text-xs font-bold rounded-lg cursor-pointer ${
                  device.waterValveClosed
                    ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                    : 'bg-rose-700 hover:bg-rose-800 text-white'
                }`}
              >
                {device.waterValveClosed ? 'إعادة فتح صمام المياه الرئيسي' : 'إغلاق صمام المياه (قطع فوري)'}
              </button>
            </div>
          )}

          {selectedPart === 'lcd' && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">الإضاءة الخلفية (Backlight)</span>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onUpdateLcdHardware({ backlight: !device.lcdBacklight })}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer ${
                    device.lcdBacklight ? 'bg-emerald-700 text-white' : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {device.lcdBacklight ? 'مُشغّلة ON' : 'مُطفأة OFF'}
                </button>
              </div>
              <div className="flex flex-col gap-1">
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-slate-700">تباين الشاشة (Potentiometer)</span>
                  <span className="font-mono font-bold" dir="ltr">{device.lcdContrast}%</span>
                </div>
                <input
                  type="range"
                  min={25}
                  max={100}
                  disabled={disabled}
                  value={device.lcdContrast}
                  onChange={(e) => onUpdateLcdHardware({ contrast: Number(e.target.value) })}
                  className="w-full accent-emerald-700 cursor-pointer"
                />
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    ['telemetry', 'قراءات الحساسات'],
                    ['status', 'حالة التشغيل'],
                    ['security', 'الأمان والأبواب'],
                    ['custom', 'نص مخصص'],
                  ] as Array<[LcdMode, string]>
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    disabled={disabled}
                    onClick={() => onUpdateLcdHardware({ mode: m })}
                    className={`py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                      device.lcdMode === m ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {selectedPart === 'buzzer' && (
            <div className="flex flex-col gap-2.5">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onToggleAlarmArm(!device.alarmArmed)}
                  className={`py-2 text-xs font-bold rounded-lg cursor-pointer ${
                    device.alarmArmed ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-800'
                  }`}
                >
                  {device.alarmArmed ? 'تعطيل الحماية' : 'تفعيل الحماية'}
                </button>
                {device.alarmActive ? (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={onMuteAlarm}
                    className="inline-flex items-center justify-center gap-1 py-2 text-xs font-bold text-white bg-rose-700 hover:bg-rose-800 rounded-lg cursor-pointer"
                  >
                    <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>كتم الصافرة</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={onTestAlarm}
                    className="inline-flex items-center justify-center gap-1 py-2 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg cursor-pointer"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>اختبار الصافرة</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* === ALL-IN-ONE PHYSICAL SENSORS & ACTUATORS CALIBRATION === */}
      {panelTab === 'all' && (
        <div className="flex flex-col gap-3">
          {/* DHT22 Temp */}
          <div className="flex flex-col gap-1">
            <div className="flex justify-between text-xs">
              <label htmlFor="hw-temp-slider" className="font-semibold text-slate-700">حرارة DHT22 (GPIO15)</label>
              <span className="font-mono font-bold" dir="ltr">{device.temp.toFixed(1)} °C</span>
            </div>
            <input
              id="hw-temp-slider"
              type="range"
              min={10}
              max={45}
              step={0.5}
              disabled={disabled}
              value={device.temp}
              onChange={(e) => {
                onSelectPart('dht22');
                onManualSensorChange({ temp: Number(e.target.value) });
              }}
              className="w-full accent-blue-700 cursor-pointer"
            />
          </div>

          {/* DHT22 Hum */}
          <div className="flex flex-col gap-1">
            <div className="flex justify-between text-xs">
              <label htmlFor="hw-hum-slider" className="font-semibold text-slate-700">رطوبة DHT22</label>
              <span className="font-mono font-bold" dir="ltr">{device.hum} %RH</span>
            </div>
            <input
              id="hw-hum-slider"
              type="range"
              min={15}
              max={95}
              step={1}
              disabled={disabled}
              value={device.hum}
              onChange={(e) => {
                onSelectPart('dht22');
                onManualSensorChange({ hum: Number(e.target.value) });
              }}
              className="w-full accent-teal-600 cursor-pointer"
            />
          </div>

          {/* MQ-2 Gas */}
          <div className="flex flex-col gap-1 pt-2 border-t border-slate-100">
            <div className="flex justify-between text-xs">
              <label htmlFor="hw-gas-slider" className="font-semibold text-slate-700">غاز MQ-2 (GPIO34)</label>
              <span className={`font-mono font-bold ${device.gas >= GAS_ALARM_PPM ? 'text-rose-700' : ''}`} dir="ltr">
                {device.gas} ppm · {adcToVoltage(gasAdc)}
              </span>
            </div>
            <input
              id="hw-gas-slider"
              type="range"
              min={100}
              max={800}
              step={10}
              disabled={disabled}
              value={device.gas}
              onChange={(e) => {
                onSelectPart('mq2');
                onManualSensorChange({ gas: Number(e.target.value) });
              }}
              className="w-full accent-amber-600 cursor-pointer"
            />
          </div>

          {/* LDR Light */}
          <div className="flex flex-col gap-1 pt-2 border-t border-slate-100">
            <div className="flex justify-between text-xs">
              <label htmlFor="hw-ldr-slider" className="font-semibold text-slate-700">إضاءة LDR (GPIO35)</label>
              <span className="font-mono font-bold" dir="ltr">{device.light}% · {adcToVoltage(ldrAdc)}</span>
            </div>
            <input
              id="hw-ldr-slider"
              type="range"
              min={0}
              max={100}
              step={1}
              disabled={disabled}
              value={device.light}
              onChange={(e) => {
                onSelectPart('ldr');
                onManualSensorChange({ light: Number(e.target.value) });
              }}
              className="w-full accent-cyan-600 cursor-pointer"
            />
          </div>

          {/* Water Leak */}
          <div className="flex flex-col gap-1 pt-2 border-t border-slate-100">
            <div className="flex justify-between text-xs">
              <label htmlFor="hw-water-slider" className="font-semibold text-slate-700">تسرب المياه (GPIO36)</label>
              <span className={`font-mono font-bold ${device.waterLevel >= WATER_ALARM_PCT ? 'text-rose-700' : ''}`} dir="ltr">
                {device.waterLevel}%
              </span>
            </div>
            <input
              id="hw-water-slider"
              type="range"
              min={0}
              max={100}
              step={1}
              disabled={disabled}
              value={device.waterLevel}
              onChange={(e) => {
                onSelectPart('water');
                onManualSensorChange({ waterLevel: Number(e.target.value) });
              }}
              className="w-full accent-sky-600 cursor-pointer"
            />
          </div>

          {/* Ultrasonic Distance */}
          <div className="flex flex-col gap-1 pt-2 border-t border-slate-100">
            <div className="flex justify-between text-xs">
              <label htmlFor="hw-us-slider" className="font-semibold text-slate-700">مسافة HC-SR04 (GPIO32/33)</label>
              <span className={`font-mono font-bold ${device.distanceCm <= PROXIMITY_ALERT_CM ? 'text-teal-700' : ''}`} dir="ltr">
                {device.distanceCm} cm
              </span>
            </div>
            <input
              id="hw-us-slider"
              type="range"
              min={5}
              max={400}
              step={1}
              disabled={disabled}
              value={device.distanceCm}
              onChange={(e) => {
                onSelectPart('ultrasonic');
                onManualSensorChange({ distanceCm: Number(e.target.value) });
              }}
              className="w-full accent-teal-600 cursor-pointer"
            />
          </div>

          {/* Quick Actuator Toggles */}
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={disabled}
              onClick={() => onManualSensorChange({ motion: !device.motion })}
              className={`py-2 text-xs font-bold rounded-lg cursor-pointer ${
                device.motion ? 'bg-orange-600 text-white' : 'bg-slate-100 text-slate-800'
              }`}
            >
              {device.motion ? 'PIR: حركة' : 'تفعيل PIR'}
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onToggleRelay(!device.relay)}
              className={`py-2 text-xs font-bold rounded-lg cursor-pointer ${
                device.relay ? 'bg-emerald-700 text-white' : 'bg-slate-900 text-white'
              }`}
            >
              {device.relay ? 'AC Relay: ON' : 'AC Relay: OFF'}
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onSetDoorAngle(device.doorOpen ? 0 : 90)}
              className={`py-2 text-xs font-bold rounded-lg cursor-pointer ${
                device.doorOpen ? 'bg-amber-600 text-white' : 'bg-slate-100 text-slate-800'
              }`}
            >
              {device.doorOpen ? 'الباب: مفتوح' : 'الباب: مقفول'}
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onToggleValve(!device.waterValveClosed)}
              className={`py-2 text-xs font-bold rounded-lg cursor-pointer ${
                device.waterValveClosed ? 'bg-rose-700 text-white' : 'bg-sky-700 text-white'
              }`}
            >
              {device.waterValveClosed ? 'الصمام: مغلق' : 'الصمام: مفتوح'}
            </button>
          </div>
        </div>
      )}

      {/* Always-visible Active Alarm Banner inside Inspector */}
      {device.alarmActive && (
        <div
          role="alert"
          className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2.5 flex items-center justify-between gap-2 text-xs"
        >
          <span className="font-semibold text-rose-900">
            {device.alarmReason || 'الصافرة نشطة الآن'}
          </span>
          <button
            type="button"
            onClick={onMuteAlarm}
            className="px-2.5 py-1 font-bold text-white bg-rose-700 hover:bg-rose-800 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
          >
            كتم
          </button>
        </div>
      )}

      {/* Quick switch hint */}
      <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1">
          <Sliders className="w-3 h-3" aria-hidden="true" />
          <span>اضغط أي قطعة على اللوحة للتبديل الفوري</span>
        </span>
        <span className="font-mono" dir="ltr">15 Modules</span>
      </div>
    </section>
  );
}
