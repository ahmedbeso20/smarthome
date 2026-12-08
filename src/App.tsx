import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Radio, RefreshCw, Sliders } from 'lucide-react';
import { BrokerSettingsView } from './components/BrokerSettingsView';
import { ControlDeck } from './components/ControlDeck';
import { HardwareBenchView, type HardwareScenarioId } from './components/HardwareBenchView';
import { LcdMirrorPanel } from './components/LcdMirrorPanel';
import { MqttLogView } from './components/MqttLogView';
import { TelemetryCharts } from './components/TelemetryCharts';
import { TelemetryStrip } from './components/TelemetryStrip';
import { WokwiFilesView } from './components/WokwiFilesView';
import type {
  BrokerConfig,
  ConnectionStatus,
  DeviceState,
  LcdMode,
  LogCategory,
  MqttLogEntry,
  NavTab,
  OperatingMode,
  ProfileId,
  RgbLightState,
  SerialLine,
  TelemetryPoint,
  ThermostatConfig,
} from './types/smartHome';
import { SmartHomeMqttClient } from './utils/mqttClient';
import {
  applyManualSensorPatch,
  executeSerialCommand,
  fanPctToRpm,
  servoAngleToPulseUs,
  type ManualSensorPatch,
} from './utils/hardwarePinout';
import {
  DEFAULT_BROKER_CONFIG,
  applyProfile,
  buildTopics,
  computeAcLoadWatts,
  computeLcdLines,
  createInitialDeviceState,
  createInitialHistory,
  evaluateAutoFanSpeed,
  evaluateAutoRgbLight,
  evaluateThermostat,
  formatUptime,
  parseTelemetryPayload,
  processFirmwareMqttCommand,
  processKeypadKey,
  processRfidTap,
  stepSimulation,
} from './utils/smartHomeEngine';

const STORAGE_KEY = 'shd_broker_config_v1';

function loadSavedConfig(): BrokerConfig {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_BROKER_CONFIG;
    const parsed = JSON.parse(raw) as Partial<BrokerConfig>;
    return {
      ...DEFAULT_BROKER_CONFIG,
      ...parsed,
    };
  } catch {
    return DEFAULT_BROKER_CONFIG;
  }
}

const NAV_ITEMS: Array<{ id: NavTab; label: string }> = [
  { id: 'dashboard', label: 'لوحة التحكم' },
  { id: 'hardware', label: 'محاكي الهاردوير' },
  { id: 'logs', label: 'سجل MQTT' },
  { id: 'settings', label: 'إعدادات البروكر' },
  { id: 'wokwi', label: 'ملفات Wokwi' },
];

function createBootSerialLines(brokerHost: string, prefix: string): SerialLine[] {
  const now = Date.now();
  return [
    { id: `boot-1-${now}`, ts: now - 3200, text: 'ets Jul 29 2019 12:21:46 · rst:0x1 (POWERON_RESET)', tone: 'boot' },
    { id: `boot-2-${now}`, ts: now - 2600, text: 'I2C Bus (SDA=21, SCL=22): Found LCD1602 @ 0x27, Keypad/RFID @ 0x20', tone: 'boot' },
    { id: `boot-3-${now}`, ts: now - 2000, text: 'WiFi connected to Wokwi-GUEST (RSSI: -58 dBm, Heap: 218 KB)', tone: 'boot' },
    { id: `boot-4-${now}`, ts: now - 1400, text: `MQTT connected -> ${brokerHost}:1883 | prefix=${prefix}`, tone: 'boot' },
    {
      id: `boot-5-${now}`,
      ts: now - 800,
      text: 'All 14 HW devices online: DHT22(15) MQ2(34) LDR(35) WTR(36) PIR(13) US(32/33) RLY1(26) VLV(14) SRV(18) FAN(25) RGB(16-19) BZ(27)',
      tone: 'normal',
    },
  ];
}

function toTelemetryPoint(state: DeviceState): TelemetryPoint {
  return {
    ts: state.lastUpdateTs,
    temp: state.temp,
    hum: state.hum,
    gas: state.gas,
    light: state.light,
    motion: state.motion,
    relay: state.relay,
    alarmActive: state.alarmActive,
    fanSpeed: state.fanSpeed,
    waterLevel: state.waterLevel,
    distanceCm: state.distanceCm,
    powerWatts: computeAcLoadWatts(state),
  };
}

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mode, setMode] = useState<OperatingMode>('sim');
  const [brokerConfig, setBrokerConfig] = useState<BrokerConfig>(() => loadSavedConfig());
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('disconnected');
  const [connectionDetail, setConnectionDetail] = useState('');
  const [activeTransport, setActiveTransport] = useState('none');

  const [device, setDevice] = useState<DeviceState>(() => createInitialDeviceState());
  const deviceRef = useRef<DeviceState>(device);
  useEffect(() => {
    deviceRef.current = device;
  }, [device]);

  const [history, setHistory] = useState<TelemetryPoint[]>(() => createInitialHistory());
  const [simPaused, setSimPaused] = useState(false);
  const [serialLines, setSerialLines] = useState<SerialLine[]>(() => {
    const saved = loadSavedConfig();
    return createBootSerialLines(saved.tcpHost, saved.prefix);
  });
  const [logs, setLogs] = useState<MqttLogEntry[]>(() => {
    const t = buildTopics(loadSavedConfig().prefix);
    return [
      {
        id: 'init-1',
        ts: Date.now() - 2000,
        direction: 'sys',
        category: 'system',
        topic: t.base,
        payload: 'تم تشغيل المحاكي الافتراضي الكامل لجميع أجهزة الهاردوير (14 وحدة فعّالة) — يمكنك التبديل لاتصال Wokwi الحي في أي وقت.',
      },
    ];
  });

  const mqttRef = useRef<SmartHomeMqttClient | null>(null);
  const bootTimerRef = useRef<number | null>(null);
  const topics = useMemo(() => buildTopics(brokerConfig.prefix), [brokerConfig.prefix]);

  const commitDevice = useCallback((next: DeviceState, recordHistory = false) => {
    deviceRef.current = next;
    setDevice(next);
    if (recordHistory) {
      setHistory((hist) => [...hist.slice(-59), toTelemetryPoint(next)]);
    }
  }, []);

  const appendLog = useCallback(
    (
      direction: 'rx' | 'tx' | 'sys',
      category: LogCategory,
      topic: string,
      payload: string,
      retain = false,
    ) => {
      const entry: MqttLogEntry = {
        id: `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
        ts: Date.now(),
        direction,
        category,
        topic,
        payload,
        retain,
      };
      setLogs((prev) => [entry, ...prev].slice(0, 150));
    },
    [],
  );

  const appendSerial = useCallback((text: string, tone: SerialLine['tone'] = 'normal') => {
    const line: SerialLine = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
      ts: Date.now(),
      text,
      tone,
    };
    setSerialLines((prev) => [...prev.slice(-99), line]);
  }, []);

  // Cleanup boot timer on unmount
  useEffect(() => {
    return () => {
      if (bootTimerRef.current !== null) window.clearTimeout(bootTimerRef.current);
    };
  }, []);

  // Built-in simulation loop when mode === 'sim' and not paused
  useEffect(() => {
    if (mode !== 'sim' || simPaused) return;
    const timer = window.setInterval(() => {
      const prev = deviceRef.current;
      if (!prev.powerOn || prev.booting) return;
      const next = stepSimulation(prev, Date.now());
      commitDevice(next, true);
    }, 2500);

    return () => window.clearInterval(timer);
  }, [mode, simPaused, commitDevice]);

  // Live MQTT connection lifecycle when mode === 'live'
  useEffect(() => {
    if (mode !== 'live') {
      if (mqttRef.current) {
        mqttRef.current.disconnect(true);
        mqttRef.current = null;
      }
      return;
    }

    const activeTopics = buildTopics(brokerConfig.prefix);
    const client = new SmartHomeMqttClient(brokerConfig, {
      onStatus: (status, detail, transport) => {
        setConnectionStatus(status);
        setConnectionDetail(detail);
        setActiveTransport(transport);
        if (status === 'connected') {
          appendLog('sys', 'system', activeTopics.base, `متصل بالبروكر (${transport}: ${detail})`);
        } else if (status === 'error') {
          appendLog('sys', 'alert', activeTopics.base, `خطأ اتصال: ${detail}`);
        }
      },
      onMessage: ({ topic, payload, retain }) => {
        const prev = deviceRef.current;
        if (topic === activeTopics.telemetry) {
          appendLog('rx', 'telemetry', topic, payload, retain);
          const parsed = parseTelemetryPayload(prev, payload, Date.now());
          if (parsed) {
            commitDevice(parsed, true);
          }
        } else if (topic === activeTopics.status) {
          const online = payload.trim().toLowerCase() === 'online';
          appendLog('rx', 'system', topic, payload, retain);
          commitDevice({ ...prev, deviceOnline: online, lastUpdateTs: Date.now() });
        } else if (topic === activeTopics.relayState) {
          const on = payload.trim().toUpperCase() === 'ON' || payload.trim() === '1';
          appendLog('rx', 'telemetry', topic, payload, retain);
          const draft = { ...prev, relay: on, lastUpdateTs: Date.now() };
          const [lcdLine1, lcdLine2] = computeLcdLines(draft);
          commitDevice({ ...draft, lcdLine1, lcdLine2 });
        } else if (topic === activeTopics.valveState) {
          const closed = payload.trim().toUpperCase() === 'CLOSED' || payload.trim() === '1';
          appendLog('rx', 'telemetry', topic, payload, retain);
          const draft = { ...prev, waterValveClosed: closed, lastUpdateTs: Date.now() };
          const [lcdLine1, lcdLine2] = computeLcdLines(draft);
          commitDevice({ ...draft, lcdLine1, lcdLine2 });
        } else if (topic === activeTopics.doorState) {
          const open = payload.trim().toUpperCase() === 'OPEN';
          appendLog('rx', 'telemetry', topic, payload, retain);
          const draft = { ...prev, doorOpen: open, servoAngle: open ? 90 : 0, lastUpdateTs: Date.now() };
          const [lcdLine1, lcdLine2] = computeLcdLines(draft);
          commitDevice({ ...draft, lcdLine1, lcdLine2 });
        } else if (topic === activeTopics.fanState) {
          const speed = Number(payload.trim());
          appendLog('rx', 'telemetry', topic, payload, retain);
          if (Number.isFinite(speed)) {
            const draft = { ...prev, fanSpeed: Math.max(0, Math.min(100, Math.round(speed))), lastUpdateTs: Date.now() };
            const [lcdLine1, lcdLine2] = computeLcdLines(draft);
            commitDevice({ ...draft, lcdLine1, lcdLine2 });
          }
        } else if (topic === activeTopics.rgbState) {
          appendLog('rx', 'telemetry', topic, payload, retain);
          try {
            const parsed = JSON.parse(payload) as Partial<RgbLightState>;
            commitDevice({
              ...prev,
              rgbLight: { ...prev.rgbLight, ...parsed },
              lastUpdateTs: Date.now(),
            });
          } catch {
            // ignore malformed rgb payload
          }
        } else {
          appendLog('rx', 'telemetry', topic, payload, retain);
        }
      },
    });

    mqttRef.current = client;
    client.connect();

    return () => {
      client.disconnect(true);
      if (mqttRef.current === client) {
        mqttRef.current = null;
      }
    };
  }, [mode, brokerConfig, appendLog, commitDevice]);

  const publishCommand = useCallback(
    (topic: string, payload: string, retain = false, category: LogCategory = 'command') => {
      appendLog('tx', category, topic, payload, retain);
      if (mode === 'live' && mqttRef.current) {
        void mqttRef.current.publish(topic, payload, { qos: 1, retain });
      }
    },
    [mode, appendLog],
  );

  const runEsp32BootSequence = useCallback(
    (freshState = false) => {
      if (bootTimerRef.current !== null) window.clearTimeout(bootTimerRef.current);
      const base = freshState ? createInitialDeviceState(Date.now()) : deviceRef.current;
      const bootingDraft: DeviceState = {
        ...base,
        powerOn: true,
        booting: true,
        deviceOnline: false,
        uptimeSec: 0,
        lastUpdateTs: Date.now(),
      };
      const [bL1, bL2] = computeLcdLines(bootingDraft);
      commitDevice({ ...bootingDraft, lcdLine1: bL1, lcdLine2: bL2 });
      setSimPaused(false);
      setSerialLines([
        {
          id: `rst-0-${Date.now()}`,
          ts: Date.now(),
          text: 'ets Jul 29 2019 12:21:46 · rst:0x1 (POWERON_RESET) · Booting ESP32...',
          tone: 'boot',
        },
      ]);

      bootTimerRef.current = window.setTimeout(() => {
        const readyDraft: DeviceState = {
          ...deviceRef.current,
          powerOn: true,
          booting: false,
          deviceOnline: true,
          lastUpdateTs: Date.now(),
        };
        const [rL1, rL2] = computeLcdLines(readyDraft);
        commitDevice({ ...readyDraft, lcdLine1: rL1, lcdLine2: rL2 }, true);
        setSerialLines(createBootSerialLines(brokerConfig.tcpHost, brokerConfig.prefix));
        appendLog('sys', 'system', topics.status, 'online (ESP32 Boot Complete — 14 HW modules ready)');
      }, 900);
    },
    [brokerConfig.prefix, brokerConfig.tcpHost, topics.status, appendLog, commitDevice],
  );

  const handleTogglePower = () => {
    const prev = deviceRef.current;
    if (prev.powerOn) {
      if (bootTimerRef.current !== null) window.clearTimeout(bootTimerRef.current);
      const offDraft: DeviceState = {
        ...prev,
        powerOn: false,
        booting: false,
        deviceOnline: false,
        alarmActive: false,
        lastUpdateTs: Date.now(),
      };
      const [l1, l2] = computeLcdLines(offDraft);
      commitDevice({ ...offDraft, lcdLine1: l1, lcdLine2: l2 });
      appendSerial('5V USB POWER CUT -> ESP32 & peripherals powered OFF', 'warn');
      appendLog('sys', 'system', topics.status, 'offline (فصل الطاقة 5V عن اللوحة)');
    } else {
      runEsp32BootSequence(false);
    }
  };

  const handleResetEsp32 = () => {
    runEsp32BootSequence(true);
    appendLog('sys', 'system', topics.status, 'تم تنفيذ إعادة تشغيل ESP32 (EN RESET)');
  };

  const handleToggleRelay = (nextOn: boolean) => {
    const prev = deviceRef.current;
    if (!prev.powerOn) return;
    const draft: DeviceState = {
      ...prev,
      relay: nextOn,
      relaySource: 'manual',
      thermostat: { ...prev.thermostat, enabled: false },
      lastUpdateTs: Date.now(),
    };
    const [lcdLine1, lcdLine2] = computeLcdLines(draft);
    commitDevice({ ...draft, lcdLine1, lcdLine2 });
    publishCommand(topics.relaySet, nextOn ? 'ON' : 'OFF');
    appendSerial(`GPIO26 (RELAY CH1 AC) -> ${nextOn ? 'HIGH [ON 1180W]' : 'LOW [OFF]'} | GPIO2 LED=${nextOn ? 1 : 0}`);
  };

  const handleToggleValve = (closed: boolean) => {
    const prev = deviceRef.current;
    if (!prev.powerOn) return;
    const draft: DeviceState = {
      ...prev,
      waterValveClosed: closed,
      valveSource: 'manual',
      lastUpdateTs: Date.now(),
    };
    const [lcdLine1, lcdLine2] = computeLcdLines(draft);
    commitDevice({ ...draft, lcdLine1, lcdLine2 });
    publishCommand(topics.valveSet, closed ? 'CLOSE' : 'OPEN');
    appendSerial(`GPIO14 (RELAY CH2 VALVE) -> ${closed ? 'HIGH [SHUTOFF]' : 'LOW [FLOW OPEN]'}`);
  };

  const handleSetDoorAngle = (angle: number) => {
    const prev = deviceRef.current;
    if (!prev.powerOn) return;
    const clamped = Math.max(0, Math.min(180, Math.round(angle)));
    const doorOpen = clamped >= 45;
    const draft: DeviceState = {
      ...prev,
      servoAngle: clamped,
      doorOpen,
      lastUpdateTs: Date.now(),
    };
    const [lcdLine1, lcdLine2] = computeLcdLines(draft);
    commitDevice({ ...draft, lcdLine1, lcdLine2 });
    publishCommand(topics.doorSet, doorOpen ? String(clamped) : 'LOCK');
    appendSerial(`GPIO18 (SG90 SERVO) -> ${clamped}deg (${servoAngleToPulseUs(clamped)}us) [${doorOpen ? 'OPEN' : 'LOCKED'}]`);
  };

  const handleSetFan = (speed: number, auto: boolean) => {
    const prev = deviceRef.current;
    if (!prev.powerOn) return;
    const nextSpeed = auto
      ? evaluateAutoFanSpeed({
          gas: prev.gas,
          temp: prev.temp,
          targetTemp: prev.thermostat.targetTemp,
          currentFanSpeed: speed,
          fanAuto: true,
        })
      : Math.max(0, Math.min(100, Math.round(speed)));
    const draft: DeviceState = {
      ...prev,
      fanSpeed: nextSpeed,
      fanAuto: auto,
      lastUpdateTs: Date.now(),
    };
    const [lcdLine1, lcdLine2] = computeLcdLines(draft);
    commitDevice({ ...draft, lcdLine1, lcdLine2 });
    publishCommand(topics.fanSet, auto ? 'AUTO' : String(nextSpeed));
    appendSerial(`GPIO25 (EXHAUST FAN PWM) -> ${nextSpeed}% (${fanPctToRpm(nextSpeed)} RPM) [${auto ? 'AUTO' : 'MANUAL'}]`);
  };

  const handleUpdateRgb = (nextRgb: RgbLightState) => {
    const prev = deviceRef.current;
    if (!prev.powerOn) return;
    const resolved = nextRgb.autoByLdr ? evaluateAutoRgbLight(nextRgb, prev.light, prev.motion) : nextRgb;
    commitDevice({ ...prev, rgbLight: resolved, lastUpdateTs: Date.now() });
    publishCommand(topics.rgbSet, JSON.stringify(resolved));
    appendSerial(
      `GPIO16/17/19 (RGB LED) -> ${resolved.on ? `ON RGB(${resolved.r},${resolved.g},${resolved.b}) @${resolved.brightness}%` : 'OFF'}${resolved.autoByLdr ? ' [AUTO-LDR]' : ''}`,
    );
  };

  const handleToggleAlarmArm = (armed: boolean) => {
    const prev = deviceRef.current;
    if (!prev.powerOn) return;
    const draft: DeviceState = {
      ...prev,
      alarmArmed: armed,
      alarmMuted: false,
      alarmActive: armed ? prev.alarmActive : false,
      alarmReason: armed ? prev.alarmReason : '',
      failedPinAttempts: armed ? prev.failedPinAttempts : 0,
      lastUpdateTs: Date.now(),
    };
    const [lcdLine1, lcdLine2] = computeLcdLines(draft);
    commitDevice({ ...draft, lcdLine1, lcdLine2 });
    publishCommand(topics.alarmSet, armed ? 'ARM' : 'DISARM');
    appendSerial(`SECURITY SYSTEM -> ${armed ? 'ARMED (PIR + Ultrasonic Active)' : 'DISARMED'}`);
  };

  const handleTestAlarm = () => {
    const prev = deviceRef.current;
    if (!prev.powerOn) return;
    const draft: DeviceState = {
      ...prev,
      alarmMuted: false,
      alarmActive: true,
      alarmReason: 'اختبار يدوي لنظام الإنذار والصافرة',
      lastUpdateTs: Date.now(),
    };
    const [lcdLine1, lcdLine2] = computeLcdLines(draft);
    commitDevice({ ...draft, lcdLine1, lcdLine2 });
    publishCommand(topics.alarmSet, 'TEST', false, 'alert');
    appendSerial('GPIO27 (PIEZO BUZZER) -> TEST TONE 1800Hz ACTIVE', 'warn');
  };

  const handleMuteAlarm = () => {
    const prev = deviceRef.current;
    const draft: DeviceState = {
      ...prev,
      alarmMuted: true,
      alarmActive: false,
      failedPinAttempts: 0,
      lastUpdateTs: Date.now(),
    };
    const [lcdLine1, lcdLine2] = computeLcdLines(draft);
    commitDevice({ ...draft, lcdLine1, lcdLine2 });
    publishCommand(topics.alarmSet, 'MUTE');
    appendSerial('GPIO27 (PIEZO BUZZER) -> MUTED (0Hz)');
  };

  const handleSelectProfile = (profile: ProfileId) => {
    const prev = deviceRef.current;
    if (!prev.powerOn) return;
    const next = applyProfile(prev, profile);
    commitDevice(next);
    publishCommand(topics.profileSet, profile);
    appendSerial(`PROFILE -> ${profile.toUpperCase()} | AC=${next.relay ? 'ON' : 'OFF'} DOOR=${next.doorOpen ? 'OPEN' : 'LOCK'} ARM=${next.alarmArmed ? 'YES' : 'NO'}`);
  };

  const handleUpdateThermostat = (nextThermostat: ThermostatConfig) => {
    const prev = deviceRef.current;
    const nextRelay = nextThermostat.enabled
      ? evaluateThermostat(prev.temp, prev.relay, nextThermostat)
      : prev.relay;
    const draft: DeviceState = {
      ...prev,
      thermostat: nextThermostat,
      relay: nextRelay,
      relaySource: nextThermostat.enabled ? 'thermostat' : prev.relaySource,
      lastUpdateTs: Date.now(),
    };
    const [lcdLine1, lcdLine2] = computeLcdLines(draft);
    commitDevice({ ...draft, lcdLine1, lcdLine2 });
    publishCommand(topics.thermostatSet, JSON.stringify(nextThermostat));
  };

  const handleChangeLcdMode = (lcdMode: LcdMode) => {
    const prev = deviceRef.current;
    const draft: DeviceState = { ...prev, lcdMode, lastUpdateTs: Date.now() };
    const [lcdLine1, lcdLine2] = computeLcdLines(draft);
    commitDevice({ ...draft, lcdLine1, lcdLine2 });
    publishCommand(
      topics.lcdSet,
      JSON.stringify({
        mode: lcdMode,
        backlight: prev.lcdBacklight,
        line1: prev.lcdCustomLine1,
        line2: prev.lcdCustomLine2,
      }),
    );
  };

  const handleUpdateLcdHardware = (patch: { backlight?: boolean; contrast?: number; mode?: LcdMode }) => {
    const prev = deviceRef.current;
    const draft: DeviceState = {
      ...prev,
      lcdBacklight: patch.backlight !== undefined ? patch.backlight : prev.lcdBacklight,
      lcdContrast: patch.contrast !== undefined ? patch.contrast : prev.lcdContrast,
      lcdMode: patch.mode !== undefined ? patch.mode : prev.lcdMode,
      lastUpdateTs: Date.now(),
    };
    const [lcdLine1, lcdLine2] = computeLcdLines(draft);
    commitDevice({ ...draft, lcdLine1, lcdLine2 });
    if (patch.backlight !== undefined || patch.mode !== undefined) {
      publishCommand(
        topics.lcdSet,
        JSON.stringify({
          mode: draft.lcdMode,
          backlight: draft.lcdBacklight,
          line1: draft.lcdCustomLine1,
          line2: draft.lcdCustomLine2,
        }),
      );
      appendSerial(`I2C 0x27 (LCD1602) -> BL=${draft.lcdBacklight ? 'ON' : 'OFF'} MODE=${draft.lcdMode}`);
    }
  };

  const handleSendCustomLcd = (line1: string, line2: string) => {
    const prev = deviceRef.current;
    const draft: DeviceState = {
      ...prev,
      lcdMode: 'custom',
      lcdCustomLine1: line1,
      lcdCustomLine2: line2,
      lastUpdateTs: Date.now(),
    };
    const [lcdLine1, lcdLine2] = computeLcdLines(draft);
    commitDevice({ ...draft, lcdLine1, lcdLine2 });
    publishCommand(topics.lcdSet, JSON.stringify({ mode: 'custom', line1, line2, backlight: prev.lcdBacklight }));
    appendSerial(`I2C 0x27 (LCD1602) -> "${line1}" / "${line2}"`);
  };

  const handleKeypadPress = (key: string) => {
    const res = processKeypadKey(deviceRef.current, key, Date.now());
    commitDevice(res.nextState);
    appendSerial(res.message, res.event === 'denied' ? 'warn' : 'normal');
    if (res.event === 'granted') {
      appendLog('rx', 'system', topics.doorState, res.nextState.doorOpen ? 'OPEN (Keypad PIN)' : 'LOCKED (Keypad PIN)');
    } else if (res.event === 'denied') {
      appendLog('rx', 'alert', topics.status, res.nextState.lastAccessLabel);
    }
  };

  const handleRfidTap = (uid: string, authorized: boolean) => {
    const res = processRfidTap(deviceRef.current, uid, authorized, Date.now());
    commitDevice(res.nextState);
    appendSerial(res.message, res.granted ? 'normal' : 'warn');
    appendLog(
      'rx',
      res.granted ? 'system' : 'alert',
      topics.doorState,
      res.granted ? `RFID ${uid} GRANTED -> ${res.nextState.doorOpen ? 'OPEN' : 'LOCKED'}` : `RFID ${uid} DENIED`,
    );
  };

  const handleSimInject = (kind: 'gas' | 'motion' | 'heat' | 'water' | 'night' | 'approach') => {
    const prev = deviceRef.current;
    if (!prev.powerOn) return;
    const next = stepSimulation(prev, Date.now(), {
      gasSpike: kind === 'gas',
      motionPulse: kind === 'motion',
      heatWave: kind === 'heat',
      waterLeak: kind === 'water',
      nightFall: kind === 'night',
      doorApproach: kind === 'approach',
    });
    commitDevice(next, true);
    const msgMap: Record<typeof kind, string> = {
      gas: `محاكاة تسرب غاز (${next.gas} ppm) -> شفاط ${next.fanSpeed}%`,
      motion: 'محاكاة رصد حركة على مستشعر PIR (GPIO13 HIGH)',
      heat: `محاكاة موجة حر (${next.temp.toFixed(1)}°C)`,
      water: `محاكاة تسرب مياه (${next.waterLevel}%) -> صمام المياه ${next.waterValveClosed ? 'مغلق تلقائياً' : 'مفتوح'}`,
      night: `محاكاة حلول الليل (LDR ${next.light}%) -> إضاءة RGB ${next.rgbLight.on ? 'تعمل تلقائياً' : 'متوقفة'}`,
      approach: `محاكاة اقتراب عند المدخل (HC-SR04: ${next.distanceCm} cm)`,
    };
    appendLog('rx', kind === 'gas' || kind === 'water' ? 'alert' : 'telemetry', topics.telemetry, msgMap[kind]);
    appendSerial(
      `SIM INJECT [${kind.toUpperCase()}] -> T=${next.temp.toFixed(1)}C G=${next.gas}ppm W=${next.waterLevel}% L=${next.light}% D=${next.distanceCm}cm FAN=${next.fanSpeed}%`,
      next.alarmActive ? 'warn' : 'normal',
    );
  };

  const handleManualSensorChange = (patch: ManualSensorPatch) => {
    const prev = deviceRef.current;
    if (!prev.powerOn) return;
    const next = applyManualSensorPatch(prev, patch, Date.now());
    commitDevice(next, true);

    const parts: string[] = [];
    if (patch.temp !== undefined) parts.push(`DHT22.temp=${next.temp.toFixed(1)}C`);
    if (patch.hum !== undefined) parts.push(`DHT22.hum=${next.hum}%`);
    if (patch.gas !== undefined) parts.push(`MQ2.gas=${next.gas}ppm`);
    if (patch.light !== undefined) parts.push(`LDR.light=${next.light}%`);
    if (patch.motion !== undefined) parts.push(`PIR.GPIO13=${next.motion ? 'HIGH' : 'LOW'}`);
    if (patch.distanceCm !== undefined) parts.push(`HCSR04.dist=${next.distanceCm}cm`);
    if (patch.waterLevel !== undefined) parts.push(`WATER.GPIO36=${next.waterLevel}%`);

    if (next.alarmActive && !prev.alarmActive) {
      appendLog('rx', 'alert', topics.telemetry, `إنذار هاردوير: ${next.alarmReason}`);
      appendSerial(`ALARM TRIGGERED (GPIO27 1800Hz) -> ${parts.join(' ')}`, 'warn');
    } else if (parts.length > 0) {
      appendSerial(`HW INPUT: ${parts.join(' ')} | RLY=${next.relay ? 'ON' : 'OFF'} FAN=${next.fanSpeed}% VLV=${next.waterValveClosed ? 'SHUT' : 'OPEN'}`);
    }
  };

  const handleRunScenario = (scenario: HardwareScenarioId) => {
    const prev = deviceRef.current;
    const base = prev.powerOn ? prev : { ...prev, powerOn: true, booting: false, deviceOnline: true };
    const now = Date.now();

    if (scenario === 'gas') {
      const next = applyManualSensorPatch({ ...base, fanAuto: true, alarmMuted: false }, { gas: 660 }, now);
      commitDevice(next, true);
      appendSerial('SCENARIO [GAS LEAK]: MQ-2=660ppm -> Buzzer 1800Hz + Exhaust Fan 100% PWM!', 'warn');
      appendLog('rx', 'alert', topics.telemetry, 'سيناريو تسرب غاز: تم تفعيل الصافرة ومروحة الشفط 100%');
      return;
    }

    if (scenario === 'water') {
      const next = applyManualSensorPatch({ ...base, alarmMuted: false }, { waterLevel: 86 }, now);
      commitDevice(next, true);
      appendSerial('SCENARIO [WATER LEAK]: GPIO36=86% -> Auto-Closing Safety Water Valve (GPIO14)!', 'warn');
      appendLog('rx', 'alert', topics.valveState, 'CLOSED (إغلاق تلقائي بسبب تسرب المياه 86%)');
      return;
    }

    if (scenario === 'night') {
      const nightProf = applyProfile(base, 'night');
      const next = applyManualSensorPatch(
        {
          ...nightProf,
          rgbLight: { ...nightProf.rgbLight, autoByLdr: true, r: 255, g: 196, b: 120 },
        },
        { light: 12, gas: 165, waterLevel: 4, motion: false, distanceCm: 180 },
        now,
      );
      commitDevice(next, true);
      appendSerial('SCENARIO [SMART NIGHT]: LDR=12% -> Auto RGB Light ON + Door LOCKED + Security ARMED');
      appendLog('rx', 'system', topics.profileSet, 'سيناريو الليل الذكي: قفل الباب + إضاءة تلقائية + تفعيل الحماية');
      return;
    }

    if (scenario === 'welcome') {
      const homeProf = applyProfile(base, 'home');
      const rfid = processRfidTap(
        {
          ...homeProf,
          doorOpen: false,
          servoAngle: 0,
          gas: 160,
          waterLevel: 4,
          waterValveClosed: false,
          rgbLight: { on: true, r: 255, g: 204, b: 128, brightness: 85, autoByLdr: false },
        },
        'A4:7F:21:9C',
        true,
        now,
      );
      commitDevice(rfid.nextState, true);
      appendSerial('SCENARIO [WELCOME HOME]: Valid RFID -> Door Servo 90deg OPEN + Warm RGB Light ON');
      appendLog('rx', 'system', topics.doorState, 'OPEN (ترحيب بالمالك عبر بطاقة RFID)');
      return;
    }

    if (scenario === 'intrusion') {
      const armed = applyProfile(base, 'away');
      const next = applyManualSensorPatch(
        { ...armed, alarmMuted: false },
        { motion: true, distanceCm: 22 },
        now,
      );
      commitDevice(next, true);
      appendSerial('SCENARIO [INTRUSION]: Armed + PIR HIGH + Ultrasonic 22cm -> ALARM ACTIVE!', 'warn');
      appendLog('rx', 'alert', topics.telemetry, 'سيناريو اقتحام: رصد حركة واقتراب 22 سم أثناء تفعيل الحماية');
      return;
    }

    // Normal baseline
    const clean = createInitialDeviceState(now);
    commitDevice({ ...clean, uptimeSec: base.uptimeSec, energyWh: base.energyWh }, true);
    appendSerial('SCENARIO [NORMAL]: All sensors & actuators restored to safe baseline');
    appendLog('sys', 'system', topics.base, 'تمت استعادة الحالة الطبيعية المستقرة لجميع الأجهزة');
  };

  const handleRunSerialCommand = (rawCommand: string) => {
    appendSerial(`> ${rawCommand}`, 'cmd');
    const result = executeSerialCommand(rawCommand, deviceRef.current, topics, Date.now());
    if (result.nextState !== deviceRef.current) {
      commitDevice(result.nextState, true);
    }
    for (const line of result.output) {
      appendSerial(line.text, line.tone ?? 'normal');
    }
    if (result.mqttEvent) {
      publishCommand(result.mqttEvent.topic, result.mqttEvent.payload);
    }
    if (result.requestReboot) {
      runEsp32BootSequence(false);
    }
  };

  const handleSaveBrokerConfig = (next: BrokerConfig) => {
    setBrokerConfig(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
    appendLog(
      'sys',
      'system',
      buildTopics(next.prefix).base,
      `تم تحديث إعدادات البروكر: ${next.tcpHost} (Prefix: ${next.prefix})`,
    );
  };

  const handleReconnect = () => {
    if (mode !== 'live') {
      setMode('live');
      return;
    }
    mqttRef.current?.connect();
  };

  const handlePublishCustom = (topic: string, payload: string, retain: boolean) => {
    publishCommand(topic, payload, retain);
    if (mode === 'sim') {
      const res = processFirmwareMqttCommand(deviceRef.current, topics, topic, payload, Date.now());
      if (res.handled) {
        commitDevice(res.nextState, true);
      }
      appendSerial(res.serialLog, res.handled ? 'normal' : 'warn');
    }
  };

  const connectionSummary = useMemo(() => {
    if (!device.powerOn) {
      return {
        label: 'طاقة لوحة ESP32 مفصولة (5V OFF)',
        tone: 'text-rose-700',
      };
    }
    if (mode === 'sim') {
      return {
        label: 'المحاكي الافتراضي الكامل نشط (14 جهاز هاردوير)',
        tone: 'text-blue-700',
      };
    }
    if (connectionStatus === 'connected') {
      return {
        label: `متصل بـWokwi MQTT (${activeTransport})`,
        tone: 'text-emerald-700',
      };
    }
    if (connectionStatus === 'connecting') {
      return {
        label: 'جارٍ الاتصال بالبروكر...',
        tone: 'text-amber-700',
      };
    }
    if (connectionStatus === 'error') {
      return {
        label: 'تعذر الاتصال بالبروكر',
        tone: 'text-rose-700',
      };
    }
    return {
      label: 'غير متصل',
      tone: 'text-slate-600',
    };
  }, [device.powerOn, mode, connectionStatus, activeTransport]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-xs border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Brand wordmark with single semantic h1 */}
          <h1 className="m-0 text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className="cursor-pointer hover:text-blue-700 transition-colors"
            >
              المنزل الذكي
            </button>
          </h1>

          {/* Zone 2: Concise single-line nav links */}
          <nav
            aria-label="التنقل الرئيسي"
            className="hidden md:flex items-center gap-6 text-sm font-semibold"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-blue-700 text-blue-700'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Operating mode toggle */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setMode((prev) => (prev === 'sim' ? 'live' : 'sim'))}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'live'
                  ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                  : 'bg-blue-700 hover:bg-blue-800 text-white'
              }`}
            >
              {mode === 'live' ? (
                <>
                  <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>العودة للمحاكي</span>
                </>
              ) : (
                <>
                  <Radio className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>اتصال حي بـWokwi</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Mobile navigation row */}
        <nav
          aria-label="التنقل للجوال"
          className="md:hidden border-t border-slate-100 px-3 py-2 flex items-center gap-1 overflow-x-auto"
        >
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? 'bg-blue-50 text-blue-700' : 'text-slate-600'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 flex flex-col gap-6">
        {/* Clean Workspace Context Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 text-xs">
          <div className="flex flex-wrap items-center gap-2.5 text-slate-600">
            <span className={`font-bold ${connectionSummary.tone}`}>
              {connectionSummary.label}
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="font-mono text-slate-700" dir="ltr">
              {brokerConfig.tcpHost}
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="font-mono text-slate-500" dir="ltr">
              prefix: {brokerConfig.prefix}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-slate-500 font-mono tabular-nums" dir="ltr">
            <span>UP {formatUptime(device.uptimeSec)}</span>
            <span aria-hidden="true" className="text-slate-300">/</span>
            <span>WiFi {device.rssi} dBm</span>
            <span aria-hidden="true" className="text-slate-300">/</span>
            <span>{computeAcLoadWatts(device)} W</span>
            {mode === 'live' && (
              <button
                type="button"
                onClick={handleReconnect}
                className="inline-flex items-center gap-1 text-blue-700 hover:text-blue-900 font-sans font-semibold cursor-pointer"
                dir="rtl"
              >
                <RefreshCw className="w-3 h-3" aria-hidden="true" />
                <span>إعادة الاتصال</span>
              </button>
            )}
          </div>
        </div>

        {/* Connection error guidance when in live mode */}
        {mode === 'live' && connectionStatus === 'error' && (
          <div
            role="alert"
            className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs text-rose-900 flex flex-wrap items-center justify-between gap-3"
          >
            <div>
              <span className="font-bold block">تعذر الاتصال المباشر ببروكر MQTT</span>
              <span className="text-rose-800">
                {connectionDetail || 'تحقق من إعدادات البروكر أو الشبكة، أو استخدم المحاكي الافتراضي المدمج.'}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleReconnect}
                className="px-3 py-1.5 font-semibold text-rose-900 bg-white border border-rose-200 hover:bg-rose-100 rounded-lg cursor-pointer"
              >
                إعادة المحاولة
              </button>
              <button
                type="button"
                onClick={() => setMode('sim')}
                className="px-3 py-1.5 font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                تشغيل المحاكي
              </button>
            </div>
          </div>
        )}

        {/* Active View */}
        {activeTab === 'dashboard' && (
          <div className="flex flex-col gap-6">
            <TelemetryStrip device={device} />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 flex flex-col gap-6">
                <LcdMirrorPanel
                  device={device}
                  onChangeMode={handleChangeLcdMode}
                  onToggleBacklight={() => handleUpdateLcdHardware({ backlight: !device.lcdBacklight })}
                  onSendCustomText={handleSendCustomLcd}
                />
                <TelemetryCharts
                  history={history}
                  onClearHistory={() => setHistory([])}
                />
              </div>

              <div className="lg:col-span-5">
                <ControlDeck
                  device={device}
                  mode={mode}
                  onToggleRelay={handleToggleRelay}
                  onToggleValve={handleToggleValve}
                  onSetDoorAngle={handleSetDoorAngle}
                  onSetFan={handleSetFan}
                  onUpdateRgb={handleUpdateRgb}
                  onToggleAlarmArm={handleToggleAlarmArm}
                  onTestAlarm={handleTestAlarm}
                  onMuteAlarm={handleMuteAlarm}
                  onSelectProfile={handleSelectProfile}
                  onUpdateThermostat={handleUpdateThermostat}
                  onSimInject={handleSimInject}
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === 'hardware' && (
          <HardwareBenchView
            device={device}
            mode={mode}
            simPaused={simPaused}
            serialLines={serialLines}
            onToggleSimPaused={() => setSimPaused((prev) => !prev)}
            onTogglePower={handleTogglePower}
            onManualSensorChange={handleManualSensorChange}
            onToggleRelay={handleToggleRelay}
            onToggleValve={handleToggleValve}
            onSetDoorAngle={handleSetDoorAngle}
            onSetFan={handleSetFan}
            onUpdateRgb={handleUpdateRgb}
            onToggleAlarmArm={handleToggleAlarmArm}
            onTestAlarm={handleTestAlarm}
            onMuteAlarm={handleMuteAlarm}
            onKeypadPress={handleKeypadPress}
            onRfidTap={handleRfidTap}
            onUpdateLcdHardware={handleUpdateLcdHardware}
            onRunScenario={handleRunScenario}
            onResetEsp32={handleResetEsp32}
            onRunSerialCommand={handleRunSerialCommand}
            onClearSerial={() => setSerialLines([])}
            onOpenWokwiFiles={() => setActiveTab('wokwi')}
          />
        )}

        {activeTab === 'logs' && (
          <MqttLogView
            logs={logs}
            prefix={brokerConfig.prefix}
            onClearLogs={() => setLogs([])}
            onPublishCustom={handlePublishCustom}
          />
        )}

        {activeTab === 'settings' && (
          <BrokerSettingsView
            config={brokerConfig}
            onSaveConfig={handleSaveBrokerConfig}
            onReconnect={handleReconnect}
          />
        )}

        {activeTab === 'wokwi' && <WokwiFilesView config={brokerConfig} />}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>لوحة تحكم المنزل الذكي والمحاكي الافتراضي الكامل — ESP32 + 14 وحدة هاردوير + Wokwi MQTT</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setActiveTab('hardware')}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              محاكي الهاردوير
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              إعدادات البروكر
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('wokwi')}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              ملفات Wokwi (6 ملفات)
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
