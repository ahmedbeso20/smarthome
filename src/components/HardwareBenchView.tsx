import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Cpu,
  Droplets,
  Flame,
  Home,
  Moon,
  Pause,
  Play,
  Power,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Terminal,
  Trash2,
  UserCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  DeviceState,
  HardwarePartId,
  LcdMode,
  OperatingMode,
  RgbLightState,
  SerialLine,
} from '../types/smartHome';
import { computeGpioStates, type ManualSensorPatch } from '../utils/hardwarePinout';
import {
  playAccessDeniedBuzz,
  playAccessGrantedChime,
  playKeypadTone,
  playPiezoBeep,
  playRelayClick,
  playServoMoveSound,
} from '../utils/soundEngine';
import { CircuitBoardSvg } from './hardware/CircuitBoardSvg';
import { ComponentInspector } from './hardware/ComponentInspector';
import { OscilloscopePanel } from './hardware/OscilloscopePanel';
import { SelfTestRunner } from './hardware/SelfTestRunner';
import { SmartRoomTwin } from './hardware/SmartRoomTwin';
import { HARDWARE_SELF_TEST_STEPS, PART_LABELS } from '../utils/hardwareCatalog';

export type { SerialLine };

export type HardwareScenarioId = 'gas' | 'water' | 'night' | 'welcome' | 'intrusion' | 'normal';

interface HardwareBenchViewProps {
  device: DeviceState;
  mode: OperatingMode;
  simPaused: boolean;
  serialLines: readonly SerialLine[];
  onToggleSimPaused: () => void;
  onTogglePower: () => void;
  onManualSensorChange: (patch: ManualSensorPatch) => void;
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
  onRunScenario: (scenario: HardwareScenarioId) => void;
  onResetEsp32: () => void;
  onRunSerialCommand: (command: string) => void;
  onClearSerial: () => void;
  onOpenWokwiFiles: () => void;
}

type BenchViewMode = 'circuit' | 'room' | 'scope';

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('en-GB', { hour12: false });
}

export function HardwareBenchView({
  device,
  mode,
  simPaused,
  serialLines,
  onToggleSimPaused,
  onTogglePower,
  onManualSensorChange,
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
  onRunScenario,
  onResetEsp32,
  onRunSerialCommand,
  onClearSerial,
  onOpenWokwiFiles,
}: HardwareBenchViewProps) {
  const [selectedPart, setSelectedPart] = useState<HardwarePartId>('esp32');
  const [viewMode, setViewMode] = useState<BenchViewMode>('circuit');
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [serialInput, setSerialInput] = useState('');
  const [uartBlink, setUartBlink] = useState(false);

  // Automated Self-Test Runner state
  const [selfTestRunning, setSelfTestRunning] = useState(false);
  const [selfTestIdx, setSelfTestIdx] = useState(-1);
  const [selfTestCompleted, setSelfTestCompleted] = useState<string[]>([]);
  const selfTestTimerRef = useRef<number | null>(null);
  const serialScrollRef = useRef<HTMLDivElement | null>(null);

  const gpioStates = useMemo(() => computeGpioStates(device), [device]);

  // Blink UART TX/RX LED whenever new serial lines arrive and scroll to bottom
  useEffect(() => {
    if (serialLines.length === 0) return;
    if (serialScrollRef.current) {
      serialScrollRef.current.scrollTop = serialScrollRef.current.scrollHeight;
    }
    const onTimer = window.setTimeout(() => setUartBlink(true), 0);
    const offTimer = window.setTimeout(() => setUartBlink(false), 260);
    return () => {
      window.clearTimeout(onTimer);
      window.clearTimeout(offTimer);
    };
  }, [serialLines.length]);

  // Continuous Piezo Buzzer Web Audio alarm when sound is enabled and alarm is active
  useEffect(() => {
    if (!soundEnabled || !device.powerOn || !device.alarmActive) return;

    const playAlarmTone = () => {
      if (device.gas >= 450 || device.waterLevel >= 60) {
        playPiezoBeep(1950, 0.16, 0.05);
        window.setTimeout(() => playPiezoBeep(2350, 0.16, 0.05), 180);
      } else {
        playPiezoBeep(1800, 0.25, 0.05);
      }
    };

    playAlarmTone();
    const timer = window.setInterval(playAlarmTone, 900);
    return () => window.clearInterval(timer);
  }, [soundEnabled, device.powerOn, device.alarmActive, device.gas, device.waterLevel]);

  // Cleanup self-test timer on unmount
  useEffect(() => {
    return () => {
      if (selfTestTimerRef.current !== null) {
        window.clearTimeout(selfTestTimerRef.current);
      }
    };
  }, []);

  const stopSelfTest = () => {
    if (selfTestTimerRef.current !== null) {
      window.clearTimeout(selfTestTimerRef.current);
      selfTestTimerRef.current = null;
    }
    setSelfTestRunning(false);
    setSelfTestIdx(-1);
  };

  const startSelfTest = () => {
    stopSelfTest();
    if (!device.powerOn) {
      onTogglePower();
    }
    setSelfTestRunning(true);
    setSelfTestCompleted([]);
    setSelfTestIdx(0);

    const runStep = (idx: number) => {
      if (idx >= HARDWARE_SELF_TEST_STEPS.length) {
        onRunScenario('normal');
        setSelfTestRunning(false);
        setSelfTestIdx(-1);
        return;
      }
      const step = HARDWARE_SELF_TEST_STEPS[idx];
      setSelfTestIdx(idx);
      setSelectedPart(step.partId);

      switch (step.id) {
        case 'i2c':
          onUpdateLcdHardware({ backlight: true, mode: 'telemetry' });
          break;
        case 'dht':
          onManualSensorChange({ temp: 31.5, hum: 62 });
          break;
        case 'relay':
          onToggleRelay(true);
          if (soundEnabled) playRelayClick();
          break;
        case 'mq2-fan':
          onManualSensorChange({ gas: 520 });
          onSetFan(100, true);
          break;
        case 'ldr-rgb':
          onManualSensorChange({ light: 14 });
          onUpdateRgb({ ...device.rgbLight, on: true, r: 96, g: 165, b: 250, brightness: 90, autoByLdr: true });
          break;
        case 'water-valve':
          onManualSensorChange({ gas: 165, waterLevel: 78 });
          break;
        case 'us-pir':
          onManualSensorChange({ waterLevel: 4, distanceCm: 24, motion: true });
          onToggleValve(false);
          break;
        case 'servo-rfid':
          onRfidTap('A4:7F:21:9C', true);
          if (soundEnabled) playAccessGrantedChime();
          break;
        case 'buzzer':
          onTestAlarm();
          if (soundEnabled) playPiezoBeep(1800, 0.25, 0.05);
          break;
      }

      selfTestTimerRef.current = window.setTimeout(() => {
        setSelfTestCompleted((prev) => [...prev, step.id]);
        runStep(idx + 1);
      }, 950);
    };

    runStep(0);
  };

  // Sound-wrapped direct actions
  const handleRelayAction = (nextOn: boolean) => {
    if (soundEnabled && device.powerOn) playRelayClick();
    onToggleRelay(nextOn);
  };

  const handleValveAction = (closed: boolean) => {
    if (soundEnabled && device.powerOn) playRelayClick();
    onToggleValve(closed);
  };

  const handleDoorAngleAction = (angle: number) => {
    if (soundEnabled && device.powerOn) playServoMoveSound();
    onSetDoorAngle(angle);
  };

  const handleKeypadAction = (key: string) => {
    if (soundEnabled && device.powerOn) {
      if (key === '#') {
        if (device.keypadBuffer === device.accessPin) playAccessGrantedChime();
        else playAccessDeniedBuzz();
      } else {
        playKeypadTone();
      }
    }
    onKeypadPress(key);
  };

  const handleRfidAction = (uid: string, authorized: boolean) => {
    if (soundEnabled && device.powerOn) {
      if (authorized) playAccessGrantedChime();
      else playAccessDeniedBuzz();
    }
    onRfidTap(uid, authorized);
  };

  const handleCycleFan = () => {
    const next = device.fanSpeed === 0 ? 50 : device.fanSpeed < 90 ? 100 : 0;
    onSetFan(next, false);
  };

  const handleCycleDaylight = () => {
    const nextLight = device.light > 60 ? 45 : device.light > 30 ? 12 : 86;
    onManualSensorChange({ light: nextLight });
  };

  const handleClickBuzzer = () => {
    if (device.alarmActive) {
      onMuteAlarm();
    } else {
      onTestAlarm();
    }
  };

  const handleSerialSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = serialInput.trim();
    if (!cmd) return;
    if (cmd.toLowerCase() === 'selftest') {
      startSelfTest();
    }
    onRunSerialCommand(cmd);
    setSerialInput('');
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Workbench Header Toolbar */}
      <section
        aria-label="شريط أدوات محاكي الهاردوير"
        className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-center gap-2.5">
          <Cpu className="w-5 h-5 text-blue-700 shrink-0" aria-hidden="true" />
          <div>
            <h2 className="text-base font-bold text-slate-900">
              المحاكي الافتراضي الكامل لأجهزة الهاردوير (ESP32 + 14 وحدة فعّالة)
            </h2>
            <p className="text-xs text-slate-500">
              كل الأجهزة شغّالة ومترابطة فيزيائياً: DHT22 · MQ-2 · LDR · PIR · HC-SR04 · حساس مياه · LCD 16×2 · Relay AC · صمام مياه · Servo باب · مروحة PWM · إضاءة RGB · Keypad/RFID · صافرة.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onTogglePower}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              device.powerOn
                ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                : 'bg-rose-700 hover:bg-rose-800 text-white'
            }`}
          >
            <Power className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{device.powerOn ? 'طاقة 5V: متصلة' : 'طاقة 5V: مفصولة'}</span>
          </button>

          {mode === 'sim' && (
            <button
              type="button"
              onClick={onToggleSimPaused}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                simPaused
                  ? 'bg-blue-700 hover:bg-blue-800 text-white'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
              }`}
            >
              {simPaused ? (
                <>
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>استئناف الفيزياء</span>
                </>
              ) : (
                <>
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>تثبيت يدوي</span>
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
            <span>{soundEnabled ? 'أصوات الهاردوير مفعّلة' : 'أصوات الهاردوير صامتة'}</span>
          </button>

          <button
            type="button"
            onClick={onResetEsp32}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>EN Reset</span>
          </button>

          <button
            type="button"
            onClick={onOpenWokwiFiles}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>ملفات Wokwi</span>
          </button>
        </div>
      </section>

      {/* One-Click Multi-Device Hardware Scenarios Strip */}
      <section
        aria-label="سيناريوهات اختبار متكاملة للهاردوير"
        className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2.5"
      >
        <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
          <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-hidden="true" />
          <span>سيناريوهات تشغيل حية:</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setSelectedPart('mq2');
              onRunScenario('gas');
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-rose-800 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg cursor-pointer"
          >
            <Flame className="w-3.5 h-3.5" aria-hidden="true" />
            <span>تسرب غاز + شفط تلقائي</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedPart('water');
              onRunScenario('water');
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-sky-900 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg cursor-pointer"
          >
            <Droplets className="w-3.5 h-3.5" aria-hidden="true" />
            <span>تسرب مياه + غلق الصمام</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedPart('rgb');
              onRunScenario('night');
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg cursor-pointer"
          >
            <Moon className="w-3.5 h-3.5" aria-hidden="true" />
            <span>ليل ذكي + إضاءة LDR</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedPart('keypad');
              if (soundEnabled) playAccessGrantedChime();
              onRunScenario('welcome');
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer"
          >
            <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>دخول المالك (RFID + باب)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedPart('pir');
              onRunScenario('intrusion');
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg cursor-pointer"
          >
            <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
            <span>اقتحام ليلي (PIR + سونار)</span>
          </button>
          <button
            type="button"
            onClick={() => onRunScenario('normal')}
            className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            استقرار طبيعي
          </button>
        </div>
      </section>

      {/* Main Split: Interactive Stage (Circuit / Room Twin / Scope) + Component Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <section
          aria-label="منصة محاكاة الهاردوير التفاعلية"
          className={`${
            viewMode === 'scope' ? 'xl:col-span-12' : 'xl:col-span-8'
          } bg-slate-950 border border-slate-800 rounded-xl p-4 flex flex-col gap-3 overflow-hidden`}
        >
          {/* Stage Mode Switcher Header */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 bg-slate-900 p-1 rounded-lg border border-slate-800">
              <button
                type="button"
                onClick={() => setViewMode('circuit')}
                aria-pressed={viewMode === 'circuit'}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                  viewMode === 'circuit' ? 'bg-blue-700 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                <Cpu className="w-3.5 h-3.5" aria-hidden="true" />
                <span>الدائرة الإلكترونية (PCB)</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('room')}
                aria-pressed={viewMode === 'room'}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                  viewMode === 'room' ? 'bg-blue-700 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                <Home className="w-3.5 h-3.5" aria-hidden="true" />
                <span>التوأم الرقمي للغرفة الذكية</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('scope')}
                aria-pressed={viewMode === 'scope'}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                  viewMode === 'scope' ? 'bg-blue-700 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                <span>راسم الإشارة والطاقة (Scope)</span>
              </button>
            </div>

            <div className="text-xs font-mono text-slate-400 flex items-center gap-2" dir="ltr">
              <span className="text-slate-200 font-semibold">{PART_LABELS[selectedPart].pin}</span>
              <span>·</span>
              <span>{device.powerOn ? (device.booting ? 'BOOTING' : '5V OK') : 'PWR OFF'}</span>
            </div>
          </div>

          {viewMode === 'circuit' && (
            <CircuitBoardSvg
              device={device}
              selectedPart={selectedPart}
              uartBlink={uartBlink}
              onSelectPart={setSelectedPart}
              onTogglePower={onTogglePower}
              onResetEsp32={onResetEsp32}
              onTogglePir={() => onManualSensorChange({ motion: !device.motion })}
              onToggleRelay={() => handleRelayAction(!device.relay)}
              onToggleValve={() => handleValveAction(!device.waterValveClosed)}
              onToggleDoor={() => handleDoorAngleAction(device.doorOpen ? 0 : 90)}
              onCycleFan={handleCycleFan}
              onToggleRgb={() => onUpdateRgb({ ...device.rgbLight, on: !device.rgbLight.on, autoByLdr: false })}
              onClickBuzzer={handleClickBuzzer}
            />
          )}

          {viewMode === 'room' && (
            <SmartRoomTwin
              device={device}
              selectedPart={selectedPart}
              onSelectPart={setSelectedPart}
              onToggleRelay={() => handleRelayAction(!device.relay)}
              onToggleValve={() => handleValveAction(!device.waterValveClosed)}
              onToggleDoor={() => handleDoorAngleAction(device.doorOpen ? 0 : 90)}
              onCycleFan={handleCycleFan}
              onToggleRgb={() => onUpdateRgb({ ...device.rgbLight, on: !device.rgbLight.on, autoByLdr: false })}
              onTogglePir={() => onManualSensorChange({ motion: !device.motion })}
              onCycleDaylight={handleCycleDaylight}
              onClickBuzzer={handleClickBuzzer}
            />
          )}

          {viewMode === 'scope' && (
            <OscilloscopePanel device={device} onSelectPart={(p) => {
              setSelectedPart(p);
              setViewMode('circuit');
            }} />
          )}
        </section>

        {viewMode !== 'scope' && (
          <div className="xl:col-span-4">
            <ComponentInspector
              device={device}
              selectedPart={selectedPart}
              onSelectPart={setSelectedPart}
              onManualSensorChange={onManualSensorChange}
              onTogglePower={onTogglePower}
              onResetEsp32={onResetEsp32}
              onToggleRelay={handleRelayAction}
              onToggleValve={handleValveAction}
              onSetDoorAngle={handleDoorAngleAction}
              onSetFan={onSetFan}
              onUpdateRgb={onUpdateRgb}
              onToggleAlarmArm={onToggleAlarmArm}
              onTestAlarm={onTestAlarm}
              onMuteAlarm={onMuteAlarm}
              onKeypadPress={handleKeypadAction}
              onRfidTap={handleRfidAction}
              onUpdateLcdHardware={onUpdateLcdHardware}
            />
          </div>
        )}
      </div>

      {/* Automated Full Hardware Self-Test Runner */}
      <SelfTestRunner
        running={selfTestRunning}
        currentStepIdx={selfTestIdx}
        completedIds={selfTestCompleted}
        onStart={startSelfTest}
        onStop={stopSelfTest}
      />

      {/* Bottom Split: Live GPIO Pin Matrix (15 channels) + Interactive ESP32 Serial Monitor CLI */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <section
          aria-label="حالة أرجل ESP32 GPIO"
          className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900">مصفوفة أرجل المتحكم (Live GPIO Matrix)</h3>
            <span className="text-xs font-mono text-slate-400" dir="ltr">
              {gpioStates.length} Wired Channels
            </span>
          </div>

          <div className="overflow-x-auto max-h-[370px] overflow-y-auto border border-slate-200 rounded-lg">
            <table className="w-full text-right border-collapse text-xs">
              <thead className="sticky top-0 z-10">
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

        {/* Interactive ESP32 Serial Monitor CLI */}
        <section
          aria-label="شاشة Serial Monitor التفاعلية للـESP32"
          className="lg:col-span-6 bg-slate-950 border border-slate-800 rounded-xl overflow-hidden flex flex-col"
        >
          <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-mono text-slate-200" dir="ltr">
              <Terminal className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              <span className="font-bold">ESP32 Serial Monitor CLI</span>
              <span className="text-slate-500">· 115200 baud</span>
            </div>

            <div className="flex items-center gap-1.5" dir="ltr">
              {['status', 'i2cscan', 'power', 'help'].map((quick) => (
                <button
                  key={quick}
                  type="button"
                  onClick={() => onRunSerialCommand(quick)}
                  className="px-2 py-1 text-[11px] font-mono text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded cursor-pointer"
                >
                  {quick}
                </button>
              ))}
              <button
                type="button"
                onClick={onClearSerial}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded cursor-pointer"
                dir="rtl"
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" />
                <span>مسح</span>
              </button>
            </div>
          </div>

          <div
            ref={serialScrollRef}
            data-testid="serial-monitor"
            dir="ltr"
            className="p-4 font-mono text-xs leading-6 h-[290px] overflow-y-auto flex flex-col gap-0.5"
          >
            {serialLines.length === 0 ? (
              <span className="text-slate-500">
                Serial monitor cleared. Type &quot;help&quot;, &quot;status&quot;, &quot;i2cscan&quot;, or interact with any device.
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
                        : line.tone === 'cmd'
                          ? 'text-amber-300 font-semibold'
                          : 'text-emerald-300/90'
                  }
                >
                  <span className="text-slate-500 mr-2">[{formatTime(line.ts)}]</span>
                  <span>{line.text}</span>
                </div>
              ))
            )}
          </div>

          {/* Interactive Serial Command Input */}
          <form
            onSubmit={handleSerialSubmit}
            dir="ltr"
            className="border-t border-slate-800 bg-slate-900/90 px-3 py-2 flex items-center gap-2"
          >
            <span className="font-mono text-xs font-bold text-emerald-400 select-none">&gt;</span>
            <input
              type="text"
              value={serialInput}
              onChange={(e) => setSerialInput(e.target.value)}
              placeholder='Type ESP32 command (e.g. door open, fan 80, led 255 180 80, pins, selftest)...'
              aria-label="أمر Serial Monitor للـESP32"
              className="flex-1 min-w-0 bg-transparent text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono font-bold text-white bg-blue-700 hover:bg-blue-800 rounded cursor-pointer shrink-0"
            >
              <Send className="w-3 h-3" aria-hidden="true" />
              <span>SEND</span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
