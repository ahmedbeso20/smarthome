import { useEffect, useState } from 'react';
import { Activity, Cpu, Zap } from 'lucide-react';
import type { DeviceState, HardwarePartId } from '../../types/smartHome';
import {
  adcToVoltage,
  computePowerBudget,
  distanceToEchoUs,
  gasPpmToAdc,
  lightPctToAdc,
  servoAngleToPulseUs,
  waterPctToAdc,
} from '../../utils/hardwarePinout';

interface OscilloscopePanelProps {
  device: DeviceState;
  onSelectPart: (part: HardwarePartId) => void;
}

function buildPwmWavePath(dutyPct: number, cycles: number, phaseOffset: number, width = 340, height = 34): string {
  const clamped = Math.max(0, Math.min(100, dutyPct));
  const yLow = height - 5;
  const yHigh = 6;
  if (clamped <= 0) return `M 0 ${yLow} H ${width}`;
  if (clamped >= 100) return `M 0 ${yHigh} H ${width}`;

  const period = width / cycles;
  const highW = period * (clamped / 100);
  const shift = ((phaseOffset % 1) + 1) % 1;
  const startX = -shift * period;

  const segments: string[] = [];
  for (let i = -1; i <= cycles + 1; i += 1) {
    const x0 = startX + i * period;
    const x1 = x0 + highW;
    const x2 = x0 + period;
    if (x2 < 0 || x0 > width) continue;
    const c0 = Math.max(0, x0);
    const c1 = Math.max(0, Math.min(width, x1));
    const c2 = Math.min(width, x2);
    if (segments.length === 0) {
      segments.push(`M ${c0.toFixed(1)} ${c0 < x1 ? yHigh : yLow}`);
    }
    if (x0 >= 0 && x0 <= width) {
      segments.push(`L ${x0.toFixed(1)} ${yHigh}`);
    }
    if (c1 > c0) {
      segments.push(`L ${c1.toFixed(1)} ${yHigh}`);
    }
    if (x1 >= 0 && x1 <= width) {
      segments.push(`L ${x1.toFixed(1)} ${yLow}`);
    }
    if (c2 > c1) {
      segments.push(`L ${c2.toFixed(1)} ${yLow}`);
    }
  }
  return segments.join(' ') || `M 0 ${yLow} H ${width}`;
}

export function OscilloscopePanel({ device, onSelectPart }: OscilloscopePanelProps) {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    if (!device.powerOn) return;
    const id = window.setInterval(() => {
      setPhase((prev) => (prev + 0.08) % 10);
    }, 120);
    return () => window.clearInterval(id);
  }, [device.powerOn]);

  const on = device.powerOn;
  const power = computePowerBudget(device);
  const servoUs = servoAngleToPulseUs(device.servoAngle);
  const servoDutyVis = on ? Math.round(((servoUs - 400) / 2200) * 70 + 10) : 0;
  const fanDuty = on ? device.fanSpeed : 0;
  const buzzerDuty = on && device.alarmActive ? 50 : 0;
  const rgbDuty = on && device.rgbLight.on ? device.rgbLight.brightness : 0;

  const gasAdc = on ? gasPpmToAdc(device.gas) : 0;
  const ldrAdc = on ? lightPctToAdc(device.light) : 0;
  const waterAdc = on ? waterPctToAdc(device.waterLevel) : 0;
  const echoUs = on ? distanceToEchoUs(device.distanceCm) : 0;

  const channels: Array<{
    partId: HardwarePartId;
    pin: string;
    label: string;
    detail: string;
    color: string;
    path: string;
  }> = [
    {
      partId: 'servo',
      pin: 'GPIO18',
      label: 'SG90 Servo PWM (50Hz)',
      detail: on ? `${device.servoAngle}° · ${servoUs}µs` : '0µs (OFF)',
      color: '#f59e0b',
      path: buildPwmWavePath(servoDutyVis, 4, phase * 0.4),
    },
    {
      partId: 'fan',
      pin: 'GPIO25',
      label: 'Exhaust Fan LEDC PWM',
      detail: on ? `${device.fanSpeed}% · ${Math.round((device.fanSpeed / 100) * 255)}/255` : '0% (OFF)',
      color: '#06b6d4',
      path: buildPwmWavePath(fanDuty, 6, phase * 0.9),
    },
    {
      partId: 'rgb',
      pin: 'GPIO16/17/19',
      label: 'Smart RGB PWM Brightness',
      detail: on && device.rgbLight.on ? `${device.rgbLight.brightness}% (${device.rgbLight.r},${device.rgbLight.g},${device.rgbLight.b})` : 'OFF',
      color: '#ec4899',
      path: buildPwmWavePath(rgbDuty, 5, phase * 0.6),
    },
    {
      partId: 'buzzer',
      pin: 'GPIO27',
      label: 'Piezo Buzzer Tone',
      detail: on && device.alarmActive ? '1800 Hz SQUARE' : '0 Hz SILENT',
      color: '#ef4444',
      path: buildPwmWavePath(buzzerDuty, 12, phase * 1.8),
    },
    {
      partId: 'relay',
      pin: 'GPIO26 / 14',
      label: 'Relay CH1 (AC) & CH2 (Valve)',
      detail: on ? `AC:${device.relay ? 'HIGH' : 'LOW'} · VLV:${device.waterValveClosed ? 'HIGH' : 'LOW'}` : 'LOW / LOW',
      color: '#22c55e',
      path: buildPwmWavePath(on && (device.relay || device.waterValveClosed) ? 100 : 0, 1, 0),
    },
    {
      partId: 'ultrasonic',
      pin: 'GPIO32 / 33',
      label: 'HC-SR04 Echo Pulse',
      detail: on ? `${device.distanceCm} cm · ${echoUs}µs` : 'IDLE',
      color: '#14b8a6',
      path: buildPwmWavePath(on ? Math.min(90, Math.max(8, (device.distanceCm / 400) * 85)) : 0, 3, phase * 0.35),
    },
  ];

  const adcChannels: Array<{
    partId: HardwarePartId;
    pin: string;
    label: string;
    adc: number;
    pct: number;
    color: string;
  }> = [
    { partId: 'mq2', pin: 'GPIO34 (ADC1_6)', label: 'MQ-2 Gas Sensor', adc: gasAdc, pct: (gasAdc / 4095) * 100, color: '#a855f7' },
    { partId: 'ldr', pin: 'GPIO35 (ADC1_7)', label: 'LDR Photoresistor', adc: ldrAdc, pct: (ldrAdc / 4095) * 100, color: '#06b6d4' },
    { partId: 'water', pin: 'GPIO36 (ADC1_0)', label: 'Water Leak Sensor', adc: waterAdc, pct: (waterAdc / 4095) * 100, color: '#0ea5e9' },
  ];

  return (
    <div className="flex flex-col gap-4" dir="ltr">
      {/* Logic Analyzer / PWM Waveforms */}
      <div className="bg-slate-950 border border-slate-800 rounded-lg p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-slate-200 font-mono font-bold">
            <Activity className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            <span>LIVE PWM &amp; DIGITAL LOGIC ANALYZER</span>
          </div>
          <span className="font-mono text-slate-400">
            {on ? 'SAMPLING 10 kS/s · TRIG AUTO' : 'POWER OFF — NO SIGNAL'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {channels.map((ch) => (
            <button
              key={ch.pin}
              type="button"
              onClick={() => onSelectPart(ch.partId)}
              className="text-left bg-slate-900/90 hover:bg-slate-900 border border-slate-800 rounded-lg p-3 flex flex-col gap-2 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                <span className="font-bold text-slate-200">
                  <span style={{ color: ch.color }}>{ch.pin}</span> · {ch.label}
                </span>
                <span className="text-slate-400 tabular-nums">{ch.detail}</span>
              </div>
              <svg viewBox="0 0 340 34" className="w-full h-9 bg-[#070d19] rounded border border-slate-800/80">
                <line x1="0" y1="17" x2="340" y2="17" stroke="#1e293b" strokeDasharray="3 3" />
                <path
                  d={ch.path}
                  fill="none"
                  stroke={on ? ch.color : '#334155'}
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          ))}
        </div>

        {/* 12-bit ADC Analog Voltage Meters */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-800">
          {adcChannels.map((a) => (
            <button
              key={a.pin}
              type="button"
              onClick={() => onSelectPart(a.partId)}
              className="text-left bg-slate-900/80 hover:bg-slate-900 border border-slate-800 rounded-lg p-3 flex flex-col gap-1.5 cursor-pointer"
            >
              <div className="flex items-center justify-between text-[11px] font-mono">
                <span className="text-slate-300 font-bold">{a.pin}</span>
                <span className="text-slate-200 font-bold tabular-nums">{adcToVoltage(a.adc)}</span>
              </div>
              <div className="text-[10px] font-mono text-slate-400">
                {a.label} · RAW {a.adc}/4095
              </div>
              <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full transition-all duration-200"
                  style={{ width: `${Math.min(100, Math.max(0, a.pct))}%`, backgroundColor: a.color }}
                />
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Bottom Row: Power Bus Budget + I2C Bus Devices */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-slate-950 border border-slate-800 rounded-lg p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
            <div className="flex items-center gap-2 text-amber-300 font-bold">
              <Zap className="w-4 h-4" aria-hidden="true" />
              <span>DC POWER RAILS (3.3V / 5V) &amp; AC LOAD MONITOR</span>
            </div>
            <div className="flex items-center gap-3 text-slate-300 tabular-nums">
              <span>3.3V: {power.total3v3Ma}mA</span>
              <span>5V: {power.total5vMa}mA</span>
              <span className="text-emerald-400 font-bold">AC: {power.acLoadWatts}W</span>
              <span className="text-sky-300">{device.energyWh.toFixed(2)} Wh</span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {power.items.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => onSelectPart(item.partId)}
                className="text-left bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-md px-2.5 py-2 flex items-center justify-between gap-2 text-[11px] font-mono cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-slate-200 truncate">{item.label}</div>
                  <div className="text-[10px] text-slate-500">{item.rail} rail</div>
                </div>
                <span className={`font-bold tabular-nums shrink-0 ${item.active ? 'text-amber-300' : 'text-slate-500'}`}>
                  {item.currentMa}mA
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-4 bg-slate-950 border border-slate-800 rounded-lg p-4 flex flex-col gap-3">
          <div className="flex items-center gap-2 text-xs font-mono font-bold text-sky-300">
            <Cpu className="w-4 h-4" aria-hidden="true" />
            <span>I2C BUS SCANNER (GPIO21/22)</span>
          </div>
          <div className="flex flex-col gap-2 text-xs font-mono">
            <div className="bg-slate-900 border border-slate-800 rounded-md p-2.5 flex items-center justify-between">
              <div>
                <div className="text-emerald-400 font-bold">0x20 · ACK</div>
                <div className="text-[10px] text-slate-400">PCF8574 Keypad 4×4 + RFID</div>
              </div>
              <span className="text-[10px] text-slate-400">{on ? '400kHz' : 'OFF'}</span>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-md p-2.5 flex items-center justify-between">
              <div>
                <div className="text-emerald-400 font-bold">0x27 · ACK</div>
                <div className="text-[10px] text-slate-400">HD44780 LCD 16×2 Backpack</div>
              </div>
              <span className="text-[10px] text-slate-400">{on ? '400kHz' : 'OFF'}</span>
            </div>
            <div className="text-[10px] text-slate-400 pt-1">
              Total I2C Slaves: {on ? '2 Online' : '0 (Bus Powered Off)'} · Pull-ups: 4.7kΩ
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
