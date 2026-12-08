import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cpu,
  Pause,
  Play,
  Power,
  RotateCcw,
  Terminal,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { DeviceState, OperatingMode } from '../types/smartHome';
import {
  adcToVoltage,
  computeGpioStates,
  gasPpmToAdc,
  lightPctToAdc,
  type HardwarePartId,
  type ManualSensorPatch,
} from '../utils/hardwarePinout';
import { GAS_ALARM_PPM, formatLcdLine } from '../utils/smartHomeEngine';

export interface SerialLine {
  id: string;
  ts: number;
  text: string;
  tone?: 'normal' | 'boot' | 'warn';
}

interface HardwareBenchViewProps {
  device: DeviceState;
  mode: OperatingMode;
  simPaused: boolean;
  serialLines: readonly SerialLine[];
  onToggleSimPaused: () => void;
  onManualSensorChange: (patch: ManualSensorPatch) => void;
  onToggleRelay: (nextOn: boolean) => void;
  onResetEsp32: () => void;
  onMuteAlarm: () => void;
  onClearSerial: () => void;
  onOpenWokwiFiles: () => void;
}

const PART_NAMES: Record<HardwarePartId, string> = {
  esp32: 'ESP32-DevKitC V4 (المتحكم الرئيسي)',
  lcd: 'شاشة LCD 16×2 I2C (العنوان 0x27)',
  dht22: 'حساس الحرارة والرطوبة DHT22 (GPIO15)',
  mq2: 'حساس الغاز والدخان MQ-2 (GPIO34)',
  ldr: 'حساس الإضاءة الضوئي LDR (GPIO35)',
  pir: 'حساس الحركة HC-SR501 PIR (GPIO13)',
  relay: 'وحدة المرحل Relay + حمل التبريد (GPIO26)',
  buzzer: 'الصافرة الصوتية Piezo Buzzer (GPIO27)',
};

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('en-GB', { hour12: false });
}

export function HardwareBenchView({
  device,
  mode,
  simPaused,
  serialLines,
  onToggleSimPaused,
  onManualSensorChange,
  onToggleRelay,
  onResetEsp32,
  onMuteAlarm,
  onClearSerial,
  onOpenWokwiFiles,
}: HardwareBenchViewProps) {
  const [selectedPart, setSelectedPart] = useState<HardwarePartId>('esp32');
  const [soundEnabled, setSoundEnabled] = useState(false);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const gpioStates = useMemo(() => computeGpioStates(device), [device]);
  const gasAdc = gasPpmToAdc(device.gas);
  const ldrAdc = lightPctToAdc(device.light);
  const lcdL1 = formatLcdLine(device.lcdLine1);
  const lcdL2 = formatLcdLine(device.lcdLine2);

  // Optional real Web Audio 1800Hz Piezo Buzzer beep while alarm is active
  useEffect(() => {
    if (!soundEnabled || !device.alarmActive) return;

    const playBeep = () => {
      try {
        const AudioCtx = window.AudioContext;
        if (!AudioCtx) return;
        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioCtx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') {
          void ctx.resume();
        }
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.value = 1800;
        gain.gain.setValueAtTime(0.05, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.26);
      } catch {
        // ignore audio restriction errors
      }
    };

    playBeep();
    const timer = window.setInterval(playBeep, 900);
    return () => window.clearInterval(timer);
  }, [soundEnabled, device.alarmActive]);

  const wireStroke = (part: HardwarePartId, baseColor: string, active: boolean) => ({
    stroke: baseColor,
    strokeWidth: selectedPart === part ? 3.5 : active ? 2.6 : 1.8,
    opacity: selectedPart === part || active ? 1 : 0.65,
  });

  return (
    <div className="flex flex-col gap-6">
      {/* Workbench Header Toolbar */}
      <section
        aria-label="شريط أدوات محاكي الهاردوير"
        className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-center gap-2.5">
          <Cpu className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
          <div>
            <h2 className="text-base font-bold text-slate-900">
              محاكي دائرة الهاردوير التفاعلي (ESP32 + 7 وحدات)
            </h2>
            <p className="text-xs text-slate-500">
              اضغط على أي حساس أو وحدة على الدائرة للتحكم المباشر، أو عدّل القيم الفيزيائية ومراقبة أرجل الـGPIO والـSerial Monitor لحظياً.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mode === 'sim' && (
            <button
              type="button"
              onClick={onToggleSimPaused}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                simPaused
                  ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
              }`}
            >
              {simPaused ? (
                <>
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>استئناف الفيزياء التلقائية</span>
                </>
              ) : (
                <>
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>تثبيت القراءات اليدوية</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setSoundEnabled((prev) => !prev)}
            aria-pressed={soundEnabled}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              soundEnabled
                ? 'bg-amber-100 text-amber-900 hover:bg-amber-200'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {soundEnabled ? (
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{soundEnabled ? 'صوت الصافرة مفعّل' : 'صوت الصافرة صامت'}</span>
          </button>

          <button
            type="button"
            onClick={onResetEsp32}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>إعادة تشغيل ESP32 (EN)</span>
          </button>

          <button
            type="button"
            onClick={onOpenWokwiFiles}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>نسخ ملفات Wokwi</span>
          </button>
        </div>
      </section>

      {/* Main Split: Interactive SVG Hardware Circuit + Direct Sensor Sliders */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Interactive Hardware Circuit Canvas */}
        <section
          aria-label="مخطط دائرة ESP32 التفاعلي"
          className="xl:col-span-8 bg-slate-950 border border-slate-800 rounded-xl p-4 flex flex-col gap-3 overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
            <span className="font-semibold text-white">{PART_NAMES[selectedPart]}</span>
            <span className="font-mono text-slate-400" dir="ltr">
              5V / 3.3V · ESP-WROOM-32 · 115200 baud
            </span>
          </div>

          <div className="w-full overflow-x-auto" dir="ltr">
            <svg
              data-testid="hardware-bench-svg"
              viewBox="0 0 900 520"
              className="w-full min-w-[680px] h-auto select-none"
              role="img"
              aria-label="محاكي الدائرة الكهربائية للـESP32 والحساسات والمرحل والشاشة"
            >
              <defs>
                <pattern id="pcb-dots" width="20" height="20" patternUnits="userSpaceOnUse">
                  <circle cx="2" cy="2" r="1" fill="#1e293b" />
                </pattern>
              </defs>

              {/* Workbench Mat */}
              <rect x="0" y="0" width="900" height="520" rx="10" fill="#0b1220" />
              <rect x="0" y="0" width="900" height="520" rx="10" fill="url(#pcb-dots)" />

              {/* === JUMPER WIRES (matching diagram.json pinout) === */}
              {/* DHT22 -> GPIO15 (Blue) */}
              <path
                d="M 218 82 H 280 V 188 H 336"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                {...wireStroke('dht22', '#3b82f6', true)}
              />
              {/* MQ-2 -> GPIO34 (Purple) */}
              <path
                d="M 218 214 H 264 V 236 H 336"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                {...wireStroke('mq2', '#a855f7', device.gas >= GAS_ALARM_PPM)}
              />
              {/* LDR -> GPIO35 (Cyan) */}
              <path
                d="M 218 334 H 264 V 284 H 336"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                {...wireStroke('ldr', '#06b6d4', device.light >= 60)}
              />
              {/* PIR -> GPIO13 (Orange) */}
              <path
                d="M 218 450 H 280 V 332 H 336"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                {...wireStroke('pir', '#f97316', device.motion)}
              />
              {/* LCD SDA -> GPIO21 (Green) & SCL -> GPIO22 (Yellow) */}
              <path
                d="M 534 188 H 568 V 96 H 604"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                {...wireStroke('lcd', '#22c55e', true)}
              />
              <path
                d="M 534 220 H 580 V 114 H 604"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                {...wireStroke('lcd', '#eab308', true)}
              />
              {/* Relay -> GPIO26 (Emerald) */}
              <path
                d="M 534 276 H 604"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                {...wireStroke('relay', '#10b981', device.relay)}
              />
              {/* Buzzer -> GPIO27 (Red) */}
              <path
                d="M 534 324 H 570 V 434 H 604"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                {...wireStroke('buzzer', '#ef4444', device.alarmActive)}
              />

              {/* === CENTER: ESP32-DevKitC V4 === */}
              <g
                onClick={() => setSelectedPart('esp32')}
                className="cursor-pointer"
              >
                <rect
                  x="336"
                  y="108"
                  width="198"
                  height="312"
                  rx="10"
                  fill="#111827"
                  stroke={selectedPart === 'esp32' ? '#60a5fa' : '#334155'}
                  strokeWidth={selectedPart === 'esp32' ? 2.5 : 1.5}
                />
                {/* RF Antenna PCB Trace */}
                <rect x="388" y="114" width="94" height="24" rx="3" fill="#0f172a" stroke="#334155" />
                <path d="M 398 132 V 120 H 410 V 132 H 422 V 120 H 434 V 132 H 446 V 120 H 458 V 132 H 470 V 120" fill="none" stroke="#d97706" strokeWidth="2" />
                {/* Metallic ESP-WROOM-32 Shield */}
                <rect x="388" y="144" width="94" height="106" rx="5" fill="#cbd5e1" stroke="#64748b" />
                <text x="435" y="188" textAnchor="middle" className="fill-slate-800 text-[10px] font-mono font-bold">
                  ESP-WROOM-32
                </text>
                <text x="435" y="206" textAnchor="middle" className="fill-slate-600 text-[8.5px] font-mono">
                  WiFi · MQTT
                </text>
                <text x="435" y="224" textAnchor="middle" className="fill-slate-600 text-[9px] font-mono">
                  {device.rssi} dBm
                </text>

                {/* Left GPIO Header Pins */}
                {[
                  { y: 188, label: 'G15', active: true },
                  { y: 236, label: 'G34', active: device.gas >= GAS_ALARM_PPM },
                  { y: 284, label: 'G35', active: device.light >= 60 },
                  { y: 332, label: 'G13', active: device.motion },
                ].map((p) => (
                  <g key={p.label}>
                    <circle cx="347" cy={p.y} r="4.5" fill={p.active ? '#facc15' : '#475569'} stroke="#94a3b8" />
                    <text x="357" y={p.y + 3} className="fill-slate-300 text-[9.5px] font-mono">
                      {p.label}
                    </text>
                  </g>
                ))}

                {/* Right GPIO Header Pins */}
                {[
                  { y: 188, label: 'G21', active: true },
                  { y: 220, label: 'G22', active: true },
                  { y: 276, label: 'G26', active: device.relay },
                  { y: 324, label: 'G27', active: device.alarmActive },
                ].map((p) => (
                  <g key={p.label}>
                    <circle cx="523" cy={p.y} r="4.5" fill={p.active ? '#facc15' : '#475569'} stroke="#94a3b8" />
                    <text x="513" y={p.y + 3} textAnchor="end" className="fill-slate-300 text-[9.5px] font-mono">
                      {p.label}
                    </text>
                  </g>
                ))}

                {/* Onboard PWR LED (Red) + GPIO2 LED (Blue synced to Relay) */}
                <circle cx="404" cy="364" r="5" fill="#ef4444" />
                <text x="404" y="379" textAnchor="middle" className="fill-slate-400 text-[8px] font-mono">
                  PWR
                </text>

                <circle
                  cx="466"
                  cy="364"
                  r="5.5"
                  fill={device.relay ? '#3b82f6' : '#1e293b'}
                  stroke="#64748b"
                />
                {device.relay && (
                  <circle cx="466" cy="364" r="10" fill="#3b82f6" opacity="0.25" />
                )}
                <text x="466" y="379" textAnchor="middle" className="fill-slate-400 text-[8px] font-mono">
                  IO2
                </text>

                {/* Tactile EN Reset Button */}
                <g
                  onClick={(e) => {
                    e.stopPropagation();
                    onResetEsp32();
                  }}
                  className="cursor-pointer"
                >
                  <rect x="415" y="294" width="40" height="24" rx="4" fill="#334155" stroke="#94a3b8" />
                  <circle cx="435" cy="306" r="5" fill="#e2e8f0" />
                  <text x="435" y="330" textAnchor="middle" className="fill-slate-300 text-[9px] font-mono">
                    EN RESET
                  </text>
                </g>

                {/* Micro USB Connector */}
                <rect x="412" y="406" width="46" height="18" rx="2" fill="#94a3b8" stroke="#475569" />
                <text x="435" y="418" textAnchor="middle" className="fill-slate-900 text-[8px] font-mono font-bold">
                  USB
                </text>
              </g>

              {/* === LEFT 1: DHT22 Temperature & Humidity === */}
              <g onClick={() => setSelectedPart('dht22')} className="cursor-pointer">
                <rect
                  x="30"
                  y="32"
                  width="188"
                  height="98"
                  rx="8"
                  fill="#1e293b"
                  stroke={selectedPart === 'dht22' ? '#60a5fa' : '#334155'}
                  strokeWidth={selectedPart === 'dht22' ? 2.5 : 1.5}
                />
                <rect x="44" y="46" width="48" height="68" rx="4" fill="#f8fafc" stroke="#cbd5e1" />
                {/* DHT22 Grille */}
                {[56, 66, 76, 86, 96].map((gy) => (
                  <line key={gy} x1="52" y1={gy} x2="84" y2={gy} stroke="#cbd5e1" strokeWidth="2" />
                ))}
                <text x="104" y="58" className="fill-slate-300 text-[11px] font-mono font-bold">
                  DHT22
                </text>
                <text x="104" y="80" className="fill-sky-400 text-[15px] font-mono font-bold">
                  {device.temp.toFixed(1)}°C
                </text>
                <text x="104" y="100" className="fill-teal-300 text-[13px] font-mono">
                  {device.hum}% RH
                </text>
                <text x="206" y="118" textAnchor="end" className="fill-slate-400 text-[9px] font-mono">
                  GPIO15
                </text>
              </g>

              {/* === LEFT 2: MQ-2 Gas Sensor === */}
              <g onClick={() => setSelectedPart('mq2')} className="cursor-pointer">
                <rect
                  x="30"
                  y="160"
                  width="188"
                  height="104"
                  rx="8"
                  fill={device.gas >= GAS_ALARM_PPM ? '#450a0a' : '#1e293b'}
                  stroke={
                    device.gas >= GAS_ALARM_PPM
                      ? '#ef4444'
                      : selectedPart === 'mq2'
                        ? '#c084fc'
                        : '#334155'
                  }
                  strokeWidth={selectedPart === 'mq2' || device.gas >= GAS_ALARM_PPM ? 2.5 : 1.5}
                />
                {/* Metallic gas mesh dome */}
                <circle cx="68" cy="212" r="24" fill="#94a3b8" stroke="#e2e8f0" strokeWidth="2" />
                <circle cx="68" cy="212" r="16" fill="#475569" stroke="#cbd5e1" strokeDasharray="3 2" />
                {device.gas >= GAS_ALARM_PPM && (
                  <circle cx="68" cy="212" r="30" fill="none" stroke="#f87171" strokeWidth="2" strokeDasharray="4 3" />
                )}
                <text x="104" y="184" className="fill-slate-300 text-[11px] font-mono font-bold">
                  MQ-2 GAS
                </text>
                <text
                  x="104"
                  y="208"
                  className={`text-[16px] font-mono font-bold ${
                    device.gas >= GAS_ALARM_PPM ? 'fill-rose-400' : 'fill-amber-300'
                  }`}
                >
                  {device.gas} ppm
                </text>
                <text x="104" y="228" className="fill-slate-400 text-[10px] font-mono">
                  ADC {gasAdc}
                </text>
                <text x="206" y="252" textAnchor="end" className="fill-slate-400 text-[9px] font-mono">
                  GPIO34
                </text>
              </g>

              {/* === LEFT 3: LDR Light Sensor === */}
              <g onClick={() => setSelectedPart('ldr')} className="cursor-pointer">
                <rect
                  x="30"
                  y="288"
                  width="188"
                  height="92"
                  rx="8"
                  fill="#1e293b"
                  stroke={selectedPart === 'ldr' ? '#22d3ee' : '#334155'}
                  strokeWidth={selectedPart === 'ldr' ? 2.5 : 1.5}
                />
                <circle cx="68" cy="334" r="20" fill="#fef3c7" stroke="#d97706" strokeWidth="2" />
                <path d="M 55 328 Q 68 320 81 328 Q 68 336 55 342 Q 68 348 81 342" fill="none" stroke="#b45309" strokeWidth="2.5" />
                <text x="104" y="312" className="fill-slate-300 text-[11px] font-mono font-bold">
                  LDR LIGHT
                </text>
                <text x="104" y="336" className="fill-cyan-300 text-[16px] font-mono font-bold">
                  {device.light}%
                </text>
                <text x="104" y="356" className="fill-slate-400 text-[10px] font-mono">
                  ADC {ldrAdc}
                </text>
                <text x="206" y="368" textAnchor="end" className="fill-slate-400 text-[9px] font-mono">
                  GPIO35
                </text>
              </g>

              {/* === LEFT 4: PIR Motion Sensor (Click to trigger motion) === */}
              <g
                onClick={() => {
                  setSelectedPart('pir');
                  onManualSensorChange({ motion: !device.motion });
                }}
                className="cursor-pointer"
              >
                <rect
                  x="30"
                  y="404"
                  width="188"
                  height="88"
                  rx="8"
                  fill={device.motion ? '#431407' : '#1e293b'}
                  stroke={device.motion ? '#f97316' : selectedPart === 'pir' ? '#fb923c' : '#334155'}
                  strokeWidth={selectedPart === 'pir' || device.motion ? 2.5 : 1.5}
                />
                <circle
                  cx="68"
                  cy="448"
                  r="22"
                  fill={device.motion ? '#fed7aa' : '#e2e8f0'}
                  stroke={device.motion ? '#f97316' : '#94a3b8'}
                  strokeWidth="2"
                />
                <circle cx="68" cy="448" r="10" fill="none" stroke="#94a3b8" strokeDasharray="3 2" />
                <text x="104" y="428" className="fill-slate-300 text-[11px] font-mono font-bold">
                  PIR MOTION
                </text>
                <text
                  x="102"
                  y="450"
                  className={`text-[12.5px] font-mono font-bold ${
                    device.motion ? 'fill-orange-400' : 'fill-slate-400'
                  }`}
                >
                  {device.motion ? 'HIGH (MOTION)' : 'LOW (IDLE)'}
                </text>
                <text x="102" y="472" className="fill-slate-400 text-[9px] font-mono">
                  Click · GPIO13
                </text>
              </g>

              {/* === RIGHT 1: LCD 16x2 I2C Module === */}
              <g onClick={() => setSelectedPart('lcd')} className="cursor-pointer">
                <rect
                  x="604"
                  y="32"
                  width="266"
                  height="128"
                  rx="8"
                  fill="#1e293b"
                  stroke={selectedPart === 'lcd' ? '#4ade80' : '#334155'}
                  strokeWidth={selectedPart === 'lcd' ? 2.5 : 1.5}
                />
                <text x="618" y="50" className="fill-slate-400 text-[9px] font-mono">
                  LCD1602 I2C · 0x27 (SDA:21 SCL:22)
                </text>
                <rect
                  x="618"
                  y="58"
                  width="238"
                  height="78"
                  rx="5"
                  fill={device.alarmActive ? '#dc2626' : '#84b049'}
                  stroke="#0f172a"
                  strokeWidth="3"
                />
                <text
                  x="630"
                  y="88"
                  className={`text-[17px] font-mono font-bold ${
                    device.alarmActive ? 'fill-white' : 'fill-[#11240a]'
                  }`}
                  xmlSpace="preserve"
                >
                  {lcdL1}
                </text>
                <text
                  x="630"
                  y="116"
                  className={`text-[17px] font-mono font-bold ${
                    device.alarmActive ? 'fill-white' : 'fill-[#11240a]'
                  }`}
                  xmlSpace="preserve"
                >
                  {lcdL2}
                </text>
              </g>

              {/* === RIGHT 2: Relay Module + Connected AC/Fan Load (Click to toggle) === */}
              <g
                onClick={() => {
                  setSelectedPart('relay');
                  onToggleRelay(!device.relay);
                }}
                className="cursor-pointer"
              >
                <rect
                  x="604"
                  y="192"
                  width="266"
                  height="156"
                  rx="8"
                  fill={device.relay ? '#052e16' : '#1e293b'}
                  stroke={device.relay ? '#22c55e' : selectedPart === 'relay' ? '#4ade80' : '#334155'}
                  strokeWidth={selectedPart === 'relay' || device.relay ? 2.5 : 1.5}
                />
                <text x="620" y="214" className="fill-slate-300 text-[11px] font-mono font-bold">
                  RELAY MODULE (GPIO26)
                </text>

                {/* Blue Songle Relay Coil Cube */}
                <rect x="620" y="226" width="84" height="62" rx="4" fill="#1d4ed8" stroke="#60a5fa" />
                <text x="662" y="253" textAnchor="middle" className="fill-white text-[9px] font-mono font-bold">
                  SRD-05VDC
                </text>
                <text x="662" y="270" textAnchor="middle" className="fill-blue-100 text-[9px] font-mono">
                  10A 250VAC
                </text>

                {/* Mechanical Switch Schematic */}
                <circle cx="726" cy="242" r="4" fill="#94a3b8" />
                <circle cx="726" cy="274" r="4" fill="#94a3b8" />
                <circle cx="766" cy="258" r="4" fill="#facc15" />
                <line
                  x1="766"
                  y1="258"
                  x2="726"
                  y2={device.relay ? 242 : 274}
                  stroke={device.relay ? '#4ade80' : '#94a3b8'}
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                <text x="716" y="236" textAnchor="end" className="fill-slate-400 text-[8px] font-mono">
                  NO
                </text>
                <text x="716" y="282" textAnchor="end" className="fill-slate-400 text-[8px] font-mono">
                  NC
                </text>

                {/* Connected Cooling/Lamp Load Indicator */}
                <circle
                  cx="822"
                  cy="258"
                  r="26"
                  fill={device.relay ? '#16a34a' : '#0f172a'}
                  stroke={device.relay ? '#86efac' : '#475569'}
                  strokeWidth="2"
                />
                <text
                  x="822"
                  y="255"
                  textAnchor="middle"
                  className={`text-[10px] font-mono font-bold ${
                    device.relay ? 'fill-white' : 'fill-slate-400'
                  }`}
                >
                  AC LOAD
                </text>
                <text
                  x="822"
                  y="270"
                  textAnchor="middle"
                  className={`text-[10px] font-mono font-bold ${
                    device.relay ? 'fill-emerald-100' : 'fill-slate-500'
                  }`}
                >
                  {device.relay ? 'ON' : 'OFF'}
                </text>

                {/* Relay LED & Hint */}
                <circle cx="628" cy="316" r="5" fill={device.relay ? '#22c55e' : '#334155'} />
                <text x="640" y="320" className="fill-slate-300 text-[10px] font-mono">
                  {device.relay ? 'CONTACT CLOSED (ENERGIZED)' : 'CONTACT OPEN (IDLE)'}
                </text>
                <text x="620" y="338" className="fill-slate-400 text-[9px] font-mono">
                  Click relay module to toggle manually
                </text>
              </g>

              {/* === RIGHT 3: Piezo Active Buzzer === */}
              <g onClick={() => setSelectedPart('buzzer')} className="cursor-pointer">
                <rect
                  x="604"
                  y="376"
                  width="266"
                  height="116"
                  rx="8"
                  fill={device.alarmActive ? '#450a0a' : '#1e293b'}
                  stroke={device.alarmActive ? '#ef4444' : selectedPart === 'buzzer' ? '#f87171' : '#334155'}
                  strokeWidth={selectedPart === 'buzzer' || device.alarmActive ? 2.5 : 1.5}
                />
                {/* Buzzer Cylinder */}
                <circle cx="654" cy="434" r="28" fill="#0f172a" stroke="#64748b" strokeWidth="2" />
                <circle cx="654" cy="434" r="7" fill={device.alarmActive ? '#ef4444' : '#334155'} />
                {device.alarmActive && (
                  <>
                    <circle cx="654" cy="434" r="35" fill="none" stroke="#f87171" strokeWidth="2" strokeDasharray="5 4" />
                    <circle cx="654" cy="434" r="42" fill="none" stroke="#fca5a5" strokeWidth="1.5" strokeDasharray="3 5" />
                  </>
                )}

                <text x="708" y="408" className="fill-slate-300 text-[11px] font-mono font-bold">
                  PIEZO BUZZER
                </text>
                <text
                  x="708"
                  y="432"
                  className={`text-[15px] font-mono font-bold ${
                    device.alarmActive ? 'fill-rose-400' : 'fill-slate-400'
                  }`}
                >
                  {device.alarmActive ? 'ALARM 1800 Hz' : 'SILENT (0 Hz)'}
                </text>
                <text x="708" y="454" className="fill-slate-400 text-[10px] font-mono">
                  GPIO27 · {device.alarmArmed ? 'ARMED' : 'DISARMED'}
                </text>
              </g>
            </svg>
          </div>
        </section>

        {/* Right Side: Direct Physical Sensor Controls (Like Wokwi Sensor Popups) */}
        <section
          aria-label="التحكم المباشر بقيم الحساسات"
          className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900">معايرة الحساسات الفيزيائية</h3>
            <span className="text-xs text-slate-500">تحكم مباشر</span>
          </div>

          {/* DHT22 Temp */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between text-xs">
              <label htmlFor="hw-temp-slider" className="font-semibold text-slate-700">
                حرارة DHT22 (GPIO15)
              </label>
              <span className="font-mono tabular-nums font-bold text-slate-900" dir="ltr">
                {device.temp.toFixed(1)} °C
              </span>
            </div>
            <input
              id="hw-temp-slider"
              type="range"
              min={10}
              max={45}
              step={0.5}
              value={device.temp}
              onChange={(e) => {
                setSelectedPart('dht22');
                onManualSensorChange({ temp: Number(e.target.value) });
              }}
              className="w-full accent-blue-700 cursor-pointer"
            />
          </div>

          {/* DHT22 Humidity */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between text-xs">
              <label htmlFor="hw-hum-slider" className="font-semibold text-slate-700">
                رطوبة DHT22 (GPIO15)
              </label>
              <span className="font-mono tabular-nums font-bold text-slate-900" dir="ltr">
                {device.hum} %RH
              </span>
            </div>
            <input
              id="hw-hum-slider"
              type="range"
              min={15}
              max={95}
              step={1}
              value={device.hum}
              onChange={(e) => {
                setSelectedPart('dht22');
                onManualSensorChange({ hum: Number(e.target.value) });
              }}
              className="w-full accent-teal-600 cursor-pointer"
            />
          </div>

          {/* MQ-2 Gas */}
          <div className="flex flex-col gap-1.5 pt-2 border-t border-slate-100">
            <div className="flex items-baseline justify-between text-xs">
              <label htmlFor="hw-gas-slider" className="font-semibold text-slate-700">
                غاز MQ-2 (GPIO34)
              </label>
              <span
                className={`font-mono tabular-nums font-bold ${
                  device.gas >= GAS_ALARM_PPM ? 'text-rose-700' : 'text-slate-900'
                }`}
                dir="ltr"
              >
                {device.gas} ppm · {adcToVoltage(gasAdc)}
              </span>
            </div>
            <input
              id="hw-gas-slider"
              type="range"
              min={100}
              max={800}
              step={10}
              value={device.gas}
              onChange={(e) => {
                setSelectedPart('mq2');
                onManualSensorChange({ gas: Number(e.target.value) });
              }}
              className="w-full accent-amber-600 cursor-pointer"
            />
            <div className="flex justify-between text-[11px] font-mono text-slate-400" dir="ltr">
              <span>100 ppm</span>
              <span className="text-rose-600">Alarm ≥ 450 ppm</span>
              <span>800 ppm</span>
            </div>
          </div>

          {/* LDR Light */}
          <div className="flex flex-col gap-1.5 pt-2 border-t border-slate-100">
            <div className="flex items-baseline justify-between text-xs">
              <label htmlFor="hw-ldr-slider" className="font-semibold text-slate-700">
                إضاءة LDR (GPIO35)
              </label>
              <span className="font-mono tabular-nums font-bold text-slate-900" dir="ltr">
                {device.light}% · {adcToVoltage(ldrAdc)}
              </span>
            </div>
            <input
              id="hw-ldr-slider"
              type="range"
              min={0}
              max={100}
              step={1}
              value={device.light}
              onChange={(e) => {
                setSelectedPart('ldr');
                onManualSensorChange({ light: Number(e.target.value) });
              }}
              className="w-full accent-cyan-600 cursor-pointer"
            />
          </div>

          {/* PIR & Relay Direct Hardware Buttons */}
          <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                setSelectedPart('pir');
                onManualSensorChange({ motion: !device.motion });
              }}
              aria-pressed={device.motion}
              className={`px-3 py-2.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                device.motion
                  ? 'bg-orange-600 hover:bg-orange-700 text-white'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
              }`}
            >
              {device.motion ? 'PIR: حركة (HIGH)' : 'تفعيل حركة PIR'}
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectedPart('relay');
                onToggleRelay(!device.relay);
              }}
              aria-pressed={device.relay}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                device.relay
                  ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                  : 'bg-slate-900 hover:bg-slate-800 text-white'
              }`}
            >
              <Power className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{device.relay ? 'Relay: ON' : 'Relay: OFF'}</span>
            </button>
          </div>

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
        </section>
      </div>

      {/* Bottom Split: Live GPIO Pin Matrix + ESP32 Serial Monitor (115200 baud) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Live GPIO Pin Table */}
        <section
          aria-label="حالة أرجل ESP32 GPIO"
          className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900">حالة أرجل المتحكم (Live GPIO Matrix)</h3>
            <span className="text-xs font-mono text-slate-400" dir="ltr">
              8 Wired Channels
            </span>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-right border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                  <th className="py-2 px-3 whitespace-nowrap">الرجل (Pin)</th>
                  <th className="py-2 px-3 whitespace-nowrap">الوحدة المتصلة</th>
                  <th className="py-2 px-3 whitespace-nowrap">الوضع</th>
                  <th className="py-2 px-3 whitespace-nowrap">القيمة الحية</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {gpioStates.map((row) => (
                  <tr
                    key={row.pin}
                    onClick={() => setSelectedPart(row.partId)}
                    className={`cursor-pointer transition-colors ${
                      selectedPart === row.partId ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2 px-3 font-mono font-bold text-slate-900 whitespace-nowrap" dir="ltr">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-xs inline-block shrink-0"
                          style={{ backgroundColor: row.wireColor }}
                          aria-hidden="true"
                        />
                        {row.pin}
                      </span>
                    </td>
                    <td className="py-2 px-3 font-medium text-slate-700 whitespace-nowrap" dir="ltr">
                      {row.component}
                    </td>
                    <td className="py-2 px-3 font-mono text-slate-500 whitespace-nowrap" dir="ltr">
                      {row.mode}
                    </td>
                    <td
                      className={`py-2 px-3 font-mono tabular-nums font-semibold whitespace-nowrap ${
                        row.active ? 'text-emerald-700' : 'text-slate-600'
                      }`}
                      dir="ltr"
                    >
                      {row.level}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Live ESP32 Serial Monitor */}
        <section
          aria-label="شاشة Serial Monitor للـESP32"
          className="lg:col-span-6 bg-slate-950 border border-slate-800 rounded-xl overflow-hidden flex flex-col"
        >
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-mono text-slate-200" dir="ltr">
              <Terminal className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              <span className="font-bold">ESP32 Serial Monitor</span>
              <span className="text-slate-500">· 115200 baud</span>
            </div>

            <button
              type="button"
              onClick={onClearSerial}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-md transition-colors cursor-pointer"
            >
              <Trash2 className="w-3 h-3" aria-hidden="true" />
              <span>مسح</span>
            </button>
          </div>

          <div
            data-testid="serial-monitor"
            dir="ltr"
            className="p-4 font-mono text-xs leading-6 h-[296px] overflow-y-auto flex flex-col gap-0.5"
          >
            {serialLines.length === 0 ? (
              <span className="text-slate-500">
                Serial monitor cleared. Interact with sensors or press EN Reset.
              </span>
            ) : (
              serialLines.map((line) => (
                <div
                  key={line.id}
                  className={
                    line.tone === 'warn'
                      ? 'text-rose-400'
                      : line.tone === 'boot'
                        ? 'text-sky-300'
                        : 'text-emerald-300/90'
                  }
                >
                  <span className="text-slate-500 mr-2">[{formatTime(line.ts)}]</span>
                  <span>{line.text}</span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
