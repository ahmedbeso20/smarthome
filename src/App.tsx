import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Radio, RefreshCw, Sliders } from 'lucide-react';
import { BrokerSettingsView } from './components/BrokerSettingsView';
import { ControlDeck } from './components/ControlDeck';
import { HardwareBenchView, type SerialLine } from './components/HardwareBenchView';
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
  TelemetryPoint,
  ThermostatConfig,
} from './types/smartHome';
import { SmartHomeMqttClient } from './utils/mqttClient';
import { applyManualSensorPatch, type ManualSensorPatch } from './utils/hardwarePinout';
import {
  DEFAULT_BROKER_CONFIG,
  applyProfile,
  buildTopics,
  computeLcdLines,
  createInitialDeviceState,
  createInitialHistory,
  evaluateThermostat,
  formatUptime,
  parseTelemetryPayload,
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
    { id: `boot-2-${now}`, ts: now - 2600, text: 'LCD1602 I2C initialized at 0x27 (SDA=21, SCL=22)', tone: 'boot' },
    { id: `boot-3-${now}`, ts: now - 2000, text: 'WiFi connected to Wokwi-GUEST (RSSI: -58 dBm)', tone: 'boot' },
    { id: `boot-4-${now}`, ts: now - 1400, text: `MQTT connected -> ${brokerHost}:1883 | prefix=${prefix}`, tone: 'boot' },
    { id: `boot-5-${now}`, ts: now - 800, text: 'Sensors ready: DHT22(15) MQ2(34) LDR(35) PIR(13) RLY(26) BZ(27)', tone: 'normal' },
  ];
}

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mode, setMode] = useState<OperatingMode>('sim');
  const [brokerConfig, setBrokerConfig] = useState<BrokerConfig>(() => loadSavedConfig());
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('disconnected');
  const [connectionDetail, setConnectionDetail] = useState('');
  const [activeTransport, setActiveTransport] = useState('none');

  const [device, setDevice] = useState<DeviceState>(() => createInitialDeviceState());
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
        payload: 'تم تشغيل وضع المحاكاة المدمج — يمكنك التبديل إلى اتصال Wokwi الحي في أي وقت.',
      },
    ];
  });

  const mqttRef = useRef<SmartHomeMqttClient | null>(null);
  const topics = useMemo(() => buildTopics(brokerConfig.prefix), [brokerConfig.prefix]);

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
      setLogs((prev) => [entry, ...prev].slice(0, 120));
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
    setSerialLines((prev) => [...prev.slice(-79), line]);
  }, []);

  // Built-in simulation loop when mode === 'sim' and not paused
  useEffect(() => {
    if (mode !== 'sim' || simPaused) return;
    const timer = window.setInterval(() => {
      setDevice((prev) => {
        const next = stepSimulation(prev, Date.now());
        setHistory((hist) => [
          ...hist.slice(-59),
          {
            ts: next.lastUpdateTs,
            temp: next.temp,
            hum: next.hum,
            gas: next.gas,
            light: next.light,
            motion: next.motion,
            relay: next.relay,
            alarmActive: next.alarmActive,
          },
        ]);
        return next;
      });
    }, 2500);

    return () => window.clearInterval(timer);
  }, [mode, simPaused]);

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
        if (topic === activeTopics.telemetry) {
          appendLog('rx', 'telemetry', topic, payload, retain);
          setDevice((prev) => {
            const parsed = parseTelemetryPayload(prev, payload, Date.now());
            if (!parsed) return prev;
            setHistory((hist) => [
              ...hist.slice(-59),
              {
                ts: parsed.lastUpdateTs,
                temp: parsed.temp,
                hum: parsed.hum,
                gas: parsed.gas,
                light: parsed.light,
                motion: parsed.motion,
                relay: parsed.relay,
                alarmActive: parsed.alarmActive,
              },
            ]);
            return parsed;
          });
        } else if (topic === activeTopics.status) {
          const online = payload.trim().toLowerCase() === 'online';
          appendLog('rx', 'system', topic, payload, retain);
          setDevice((prev) => ({ ...prev, deviceOnline: online, lastUpdateTs: Date.now() }));
        } else if (topic === activeTopics.relayState) {
          const on = payload.trim().toUpperCase() === 'ON' || payload.trim() === '1';
          appendLog('rx', 'telemetry', topic, payload, retain);
          setDevice((prev) => {
            const draft = { ...prev, relay: on, lastUpdateTs: Date.now() };
            const [lcdLine1, lcdLine2] = computeLcdLines(draft);
            return { ...draft, lcdLine1, lcdLine2 };
          });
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
  }, [mode, brokerConfig, appendLog]);

  const publishCommand = useCallback(
    (topic: string, payload: string, retain = false, category: LogCategory = 'command') => {
      appendLog('tx', category, topic, payload, retain);
      if (mode === 'live' && mqttRef.current) {
        void mqttRef.current.publish(topic, payload, { qos: 1, retain });
      }
    },
    [mode, appendLog],
  );

  // Handlers
  const handleToggleRelay = (nextOn: boolean) => {
    setDevice((prev) => {
      const draft: DeviceState = {
        ...prev,
        relay: nextOn,
        relaySource: 'manual',
        thermostat: { ...prev.thermostat, enabled: false },
      };
      const [lcdLine1, lcdLine2] = computeLcdLines(draft);
      return { ...draft, lcdLine1, lcdLine2 };
    });
    publishCommand(topics.relaySet, nextOn ? 'ON' : 'OFF');
    appendSerial(`GPIO26 (RELAY) -> ${nextOn ? 'HIGH [ON]' : 'LOW [OFF]'} | GPIO2 LED=${nextOn ? 1 : 0}`);
  };

  const handleToggleAlarmArm = (armed: boolean) => {
    setDevice((prev) => {
      const draft: DeviceState = {
        ...prev,
        alarmArmed: armed,
        alarmMuted: false,
        alarmActive: armed ? prev.alarmActive : false,
        alarmReason: armed ? prev.alarmReason : '',
      };
      const [lcdLine1, lcdLine2] = computeLcdLines(draft);
      return { ...draft, lcdLine1, lcdLine2 };
    });
    publishCommand(topics.alarmSet, armed ? 'ARM' : 'DISARM');
  };

  const handleTestAlarm = () => {
    setDevice((prev) => {
      const draft: DeviceState = {
        ...prev,
        alarmMuted: false,
        alarmActive: true,
        alarmReason: 'اختبار يدوي لنظام الإنذار والصافرة',
      };
      const [lcdLine1, lcdLine2] = computeLcdLines(draft);
      return { ...draft, lcdLine1, lcdLine2 };
    });
    publishCommand(topics.alarmSet, 'TEST', false, 'alert');
  };

  const handleMuteAlarm = () => {
    setDevice((prev) => {
      const draft: DeviceState = {
        ...prev,
        alarmMuted: true,
        alarmActive: false,
      };
      const [lcdLine1, lcdLine2] = computeLcdLines(draft);
      return { ...draft, lcdLine1, lcdLine2 };
    });
    publishCommand(topics.alarmSet, 'MUTE');
  };

  const handleSelectProfile = (profile: ProfileId) => {
    setDevice((prev) => applyProfile(prev, profile));
    publishCommand(topics.profileSet, profile);
  };

  const handleUpdateThermostat = (nextThermostat: ThermostatConfig) => {
    setDevice((prev) => {
      const nextRelay = nextThermostat.enabled
        ? evaluateThermostat(prev.temp, prev.relay, nextThermostat)
        : prev.relay;
      const draft: DeviceState = {
        ...prev,
        thermostat: nextThermostat,
        relay: nextRelay,
        relaySource: nextThermostat.enabled ? 'thermostat' : prev.relaySource,
      };
      const [lcdLine1, lcdLine2] = computeLcdLines(draft);
      return { ...draft, lcdLine1, lcdLine2 };
    });
    publishCommand(topics.thermostatSet, JSON.stringify(nextThermostat));
  };

  const handleChangeLcdMode = (lcdMode: LcdMode) => {
    setDevice((prev) => {
      const draft: DeviceState = { ...prev, lcdMode };
      const [lcdLine1, lcdLine2] = computeLcdLines(draft);
      return { ...draft, lcdLine1, lcdLine2 };
    });
    publishCommand(
      topics.lcdSet,
      JSON.stringify({
        mode: lcdMode,
        line1: device.lcdCustomLine1,
        line2: device.lcdCustomLine2,
      }),
    );
  };

  const handleSendCustomLcd = (line1: string, line2: string) => {
    setDevice((prev) => {
      const draft: DeviceState = {
        ...prev,
        lcdMode: 'custom',
        lcdCustomLine1: line1,
        lcdCustomLine2: line2,
      };
      const [lcdLine1, lcdLine2] = computeLcdLines(draft);
      return { ...draft, lcdLine1, lcdLine2 };
    });
    publishCommand(
      topics.lcdSet,
      JSON.stringify({ mode: 'custom', line1, line2 }),
    );
  };

  const handleSimInject = (kind: 'gas' | 'motion' | 'heat') => {
    setDevice((prev) => {
      const next = stepSimulation(prev, Date.now(), {
        gasSpike: kind === 'gas',
        motionPulse: kind === 'motion',
        heatWave: kind === 'heat',
      });
      setHistory((hist) => [
        ...hist.slice(-59),
        {
          ts: next.lastUpdateTs,
          temp: next.temp,
          hum: next.hum,
          gas: next.gas,
          light: next.light,
          motion: next.motion,
          relay: next.relay,
          alarmActive: next.alarmActive,
        },
      ]);
      const msg =
        kind === 'gas'
          ? `محاكاة تسرب غاز (${next.gas} ppm)`
          : kind === 'motion'
            ? 'محاكاة رصد حركة على مستشعر PIR'
            : `محاكاة موجة حر (${next.temp.toFixed(1)}°C)`;
      appendLog('rx', kind === 'gas' ? 'alert' : 'telemetry', topics.telemetry, msg);
      appendSerial(
        `PUB ${topics.telemetry} -> T=${next.temp.toFixed(1)}C H=${next.hum}% G=${next.gas}ppm PIR=${next.motion ? 1 : 0}`,
        next.alarmActive ? 'warn' : 'normal',
      );
      return next;
    });
  };

  const handleManualSensorChange = (patch: ManualSensorPatch) => {
    const next = applyManualSensorPatch(device, patch, Date.now());
    setDevice(next);
    setHistory((hist) => [
      ...hist.slice(-59),
      {
        ts: next.lastUpdateTs,
        temp: next.temp,
        hum: next.hum,
        gas: next.gas,
        light: next.light,
        motion: next.motion,
        relay: next.relay,
        alarmActive: next.alarmActive,
      },
    ]);
    const parts: string[] = [];
    if (patch.temp !== undefined) parts.push(`DHT22.temp=${next.temp.toFixed(1)}C`);
    if (patch.hum !== undefined) parts.push(`DHT22.hum=${next.hum}%`);
    if (patch.gas !== undefined) parts.push(`MQ2.gas=${next.gas}ppm`);
    if (patch.light !== undefined) parts.push(`LDR.light=${next.light}%`);
    if (patch.motion !== undefined) parts.push(`PIR.GPIO13=${next.motion ? 'HIGH' : 'LOW'}`);
    if (next.alarmActive && !device.alarmActive) {
      appendLog('rx', 'alert', topics.telemetry, `إنذار هاردوير: ${next.alarmReason}`);
      appendSerial(`ALARM TRIGGERED (GPIO27 1800Hz) -> ${parts.join(' ')}`, 'warn');
    } else {
      appendSerial(`HW INPUT: ${parts.join(' ')} | RLY=${next.relay ? 'ON' : 'OFF'}`);
    }
  };

  const handleResetEsp32 = () => {
    const fresh = createInitialDeviceState(Date.now());
    setDevice({ ...fresh, uptimeSec: 0 });
    setSimPaused(false);
    setSerialLines(createBootSerialLines(brokerConfig.tcpHost, brokerConfig.prefix));
    appendLog('sys', 'system', topics.status, 'تم تنفيذ إعادة تشغيل ESP32 (EN RESET)');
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
      // Mirror local command effects in simulation mode
      if (topic === topics.relaySet) {
        const on = payload.trim().toUpperCase() === 'ON' || payload.trim() === '1';
        handleToggleRelay(on);
      } else if (topic === topics.profileSet) {
        const p = payload.trim().toLowerCase();
        if (p === 'home' || p === 'away' || p === 'night' || p === 'eco') {
          handleSelectProfile(p);
        }
      }
    }
  };

  const connectionSummary = useMemo(() => {
    if (mode === 'sim') {
      return {
        label: 'وضع المحاكاة المدمج نشط',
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
  }, [mode, connectionStatus, activeTransport]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-xs border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Single-line Brand wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className="text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            المنزل الذكي
          </button>

          {/* Zone 2: 4 concise single-line nav links */}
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

          {/* Zone 3: 1 primary operating mode toggle action */}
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
                  <span>العودة للمحاكاة</span>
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
        {/* Clean unboxed workspace context strip (Zero-Pill Discipline) */}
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
                {connectionDetail || 'تحقق من إعدادات البروكر أو الشبكة، أو استخدم وضع المحاكاة للتجربة المحلية.'}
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
                تشغيل المحاكاة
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
            onManualSensorChange={handleManualSensorChange}
            onToggleRelay={handleToggleRelay}
            onResetEsp32={handleResetEsp32}
            onMuteAlarm={handleMuteAlarm}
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
          <span>لوحة تحكم المنزل الذكي — ESP32 + Wokwi MQTT over WebSockets</span>
          <div className="flex items-center gap-4">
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
