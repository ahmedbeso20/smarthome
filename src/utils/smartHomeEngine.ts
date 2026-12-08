import type {
  BrokerConfig,
  BrokerPreset,
  DeviceState,
  LcdMode,
  ProfileId,
  TelemetryPoint,
  ThermostatConfig,
} from '../types/smartHome';

export const GAS_WARNING_PPM = 320;
export const GAS_ALARM_PPM = 450;

export const BROKER_PRESETS: readonly BrokerPreset[] = [
  {
    id: 'mosquitto',
    label: 'Mosquitto العام (test.mosquitto.org)',
    wsUrl: 'wss://test.mosquitto.org:8081',
    tcpHost: 'test.mosquitto.org',
    tcpPort: 1883,
    proxyPath: '/mqtt-mosquitto',
    note: 'مجاني بدون حساب — مثالي للتجربة السريعة مع Wokwi.',
  },
  {
    id: 'emqx',
    label: 'EMQX العام (broker.emqx.io)',
    wsUrl: 'wss://broker.emqx.io:8084/mqtt',
    tcpHost: 'broker.emqx.io',
    tcpPort: 1883,
    proxyPath: '/mqtt-emqx',
    note: 'بديل سريع ومستقر في حال ازدحام Mosquitto.',
  },
  {
    id: 'hivemq',
    label: 'HiveMQ العام (broker.hivemq.com)',
    wsUrl: 'wss://broker.hivemq.com:8884/mqtt',
    tcpHost: 'broker.hivemq.com',
    tcpPort: 1883,
    proxyPath: '/mqtt-hivemq',
    note: 'يدعم WSS على المنفذ 8884 وTCP على 1883.',
  },
  {
    id: 'custom',
    label: 'بروكر مخصص (HiveMQ Cloud / خاص)',
    wsUrl: 'wss://your-cluster.s1.eu.hivemq.cloud:8884/mqtt',
    tcpHost: 'your-cluster.s1.eu.hivemq.cloud',
    tcpPort: 8883,
    proxyPath: '',
    note: 'أدخل عنوان WSS وعنوان TCP وبيانات الدخول الخاصة بك.',
  },
];

export const DEFAULT_BROKER_CONFIG: BrokerConfig = {
  preset: 'mosquitto',
  wsUrl: 'wss://test.mosquitto.org:8081',
  tcpHost: 'test.mosquitto.org',
  tcpPort: 1883,
  proxyPath: '/mqtt-mosquitto',
  prefix: 'shd-7f3a91-change-me',
  username: '',
  password: '',
  transport: 'auto',
};

export interface ProfileDefinition {
  id: ProfileId;
  nameAr: string;
  nameEn: string;
  description: string;
  targetTemp: number;
  hysteresis: number;
  thermostatEnabled: boolean;
  alarmArmed: boolean;
  relayDefault?: boolean;
}

export const PROFILES: Record<ProfileId, ProfileDefinition> = {
  home: {
    id: 'home',
    nameAr: 'المنزل',
    nameEn: 'HOME',
    description: 'تكييف مريح عند 24.5°C وإنذار الحركة غير مفعّل.',
    targetTemp: 24.5,
    hysteresis: 1.0,
    thermostatEnabled: true,
    alarmArmed: false,
  },
  away: {
    id: 'away',
    nameAr: 'المغادرة',
    nameEn: 'AWAY',
    description: 'تفعيل إنذار الحركة والغاز وإيقاف التبريد لتوفير الطاقة.',
    targetTemp: 29.0,
    hysteresis: 1.5,
    thermostatEnabled: false,
    alarmArmed: true,
    relayDefault: false,
  },
  night: {
    id: 'night',
    nameAr: 'النوم',
    nameEn: 'NIGHT',
    description: 'تثبيت الحرارة عند 22.5°C مع مراقبة الغاز والحركة.',
    targetTemp: 22.5,
    hysteresis: 0.8,
    thermostatEnabled: true,
    alarmArmed: true,
  },
  eco: {
    id: 'eco',
    nameAr: 'التوفير',
    nameEn: 'ECO',
    description: 'تشغيل التبريد فقط فوق 27.0°C لتقليل الاستهلاك.',
    targetTemp: 27.0,
    hysteresis: 1.5,
    thermostatEnabled: true,
    alarmArmed: false,
  },
};

export interface TopicMap {
  base: string;
  telemetry: string;
  status: string;
  relayState: string;
  relaySet: string;
  alarmSet: string;
  profileSet: string;
  thermostatSet: string;
  lcdSet: string;
}

export function sanitizePrefix(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .replace(/[^a-zA-Z0-9_-]/g, '-');
  return cleaned || 'shd-room1';
}

export function generateSafePrefix(rng: () => number = Math.random): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  let token = '';
  for (let i = 0; i < 8; i += 1) {
    token += alphabet[Math.floor(rng() * alphabet.length)];
  }
  return `shd-${token}`;
}

export function buildTopics(prefix: string): TopicMap {
  const safe = sanitizePrefix(prefix);
  const base = `${safe}/room1`;
  return {
    base,
    telemetry: `${base}/telemetry`,
    status: `${base}/status`,
    relayState: `${base}/relay/state`,
    relaySet: `${base}/relay/set`,
    alarmSet: `${base}/alarm/set`,
    profileSet: `${base}/profile/set`,
    thermostatSet: `${base}/thermostat/set`,
    lcdSet: `${base}/lcd/set`,
  };
}

/**
 * Pure thermostat hysteresis logic:
 * - Turn ON when temp >= target + hysteresis / 2
 * - Turn OFF when temp <= target - hysteresis / 2
 * - Keep current relay state inside deadband
 */
export function evaluateThermostat(
  temp: number,
  currentRelay: boolean,
  thermostat: ThermostatConfig,
): boolean {
  if (!thermostat.enabled) return currentRelay;
  const halfBand = Math.max(0.2, thermostat.hysteresis) / 2;
  if (temp >= thermostat.targetTemp + halfBand) return true;
  if (temp <= thermostat.targetTemp - halfBand) return false;
  return currentRelay;
}

export function evaluateAlarm(input: {
  gas: number;
  motion: boolean;
  alarmArmed: boolean;
  alarmMuted: boolean;
}): { active: boolean; reason: string } {
  const gasDanger = input.gas >= GAS_ALARM_PPM;
  const motionIntrusion = input.alarmArmed && input.motion;

  if (gasDanger) {
    return {
      active: !input.alarmMuted,
      reason: `ارتفاع خطير في الغاز (${Math.round(input.gas)} ppm)`,
    };
  }
  if (motionIntrusion) {
    return {
      active: !input.alarmMuted,
      reason: 'تم رصد حركة أثناء تفعيل الحماية',
    };
  }
  return { active: false, reason: '' };
}

export function formatLcdLine(text: string): string {
  const ascii = text.replace(/[^\x20-\x7e]/g, ' ');
  return ascii.slice(0, 16).padEnd(16, ' ');
}

export function computeLcdLines(state: {
  temp: number;
  hum: number;
  gas: number;
  light: number;
  motion: boolean;
  relay: boolean;
  alarmActive: boolean;
  alarmReason: string;
  profile: ProfileId;
  thermostat: ThermostatConfig;
  lcdMode: LcdMode;
  lcdCustomLine1: string;
  lcdCustomLine2: string;
}): [string, string] {
  if (state.alarmActive) {
    const reasonTag = state.gas >= GAS_ALARM_PPM ? `GAS ${Math.round(state.gas)}ppm!` : 'MOTION ALERT!';
    return [formatLcdLine('!! ALARM ACTIVE'), formatLcdLine(reasonTag)];
  }

  if (state.lcdMode === 'custom') {
    return [formatLcdLine(state.lcdCustomLine1), formatLcdLine(state.lcdCustomLine2)];
  }

  if (state.lcdMode === 'status') {
    const prof = PROFILES[state.profile].nameEn;
    const auto = state.thermostat.enabled ? `A:${state.thermostat.targetTemp.toFixed(0)}C` : 'MAN';
    const line1 = `MODE:${prof} ${auto}`;
    const line2 = `RLY:${state.relay ? 'ON ' : 'OFF'} PIR:${state.motion ? 'YES' : 'NO'}`;
    return [formatLcdLine(line1), formatLcdLine(line2)];
  }

  const tStr = state.temp.toFixed(1);
  const hStr = Math.round(state.hum).toString().padStart(2, ' ');
  const gStr = Math.round(state.gas).toString().padStart(3, ' ');
  const rStr = state.relay ? 'ON ' : 'OFF';
  const line1 = `T:${tStr}C H:${hStr}%`;
  const line2 = `G:${gStr} R:${rStr} ${state.motion ? 'M' : '-'}`;
  return [formatLcdLine(line1), formatLcdLine(line2)];
}

export function applyProfile(state: DeviceState, profileId: ProfileId): DeviceState {
  const def = PROFILES[profileId];
  const nextThermostat: ThermostatConfig = {
    enabled: def.thermostatEnabled,
    targetTemp: def.targetTemp,
    hysteresis: def.hysteresis,
  };
  let nextRelay = state.relay;
  let relaySource = state.relaySource;
  if (typeof def.relayDefault === 'boolean') {
    nextRelay = def.relayDefault;
    relaySource = 'profile';
  } else if (nextThermostat.enabled) {
    nextRelay = evaluateThermostat(state.temp, state.relay, nextThermostat);
    relaySource = 'thermostat';
  }

  const alarm = evaluateAlarm({
    gas: state.gas,
    motion: state.motion,
    alarmArmed: def.alarmArmed,
    alarmMuted: false,
  });

  const draft: DeviceState = {
    ...state,
    profile: profileId,
    thermostat: nextThermostat,
    alarmArmed: def.alarmArmed,
    alarmMuted: false,
    alarmActive: alarm.active,
    alarmReason: alarm.reason,
    relay: nextRelay,
    relaySource,
  };

  const [lcdLine1, lcdLine2] = computeLcdLines(draft);
  return { ...draft, lcdLine1, lcdLine2 };
}

export function createInitialDeviceState(now = Date.now()): DeviceState {
  const base: DeviceState = {
    deviceOnline: true,
    temp: 24.8,
    hum: 48,
    gas: 165,
    light: 68,
    motion: false,
    relay: false,
    relaySource: 'thermostat',
    alarmArmed: false,
    alarmActive: false,
    alarmMuted: false,
    alarmReason: '',
    profile: 'home',
    thermostat: {
      enabled: true,
      targetTemp: 24.5,
      hysteresis: 1.0,
    },
    uptimeSec: 1420,
    rssi: -58,
    lastUpdateTs: now,
    lcdMode: 'telemetry',
    lcdCustomLine1: 'SMART HOME ESP32',
    lcdCustomLine2: 'WOKWI MQTT READY',
    lcdLine1: '',
    lcdLine2: '',
  };
  const [lcdLine1, lcdLine2] = computeLcdLines(base);
  return { ...base, lcdLine1, lcdLine2 };
}

export function createInitialHistory(now = Date.now(), count = 24): TelemetryPoint[] {
  const points: TelemetryPoint[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const phase = (count - i) * 0.35;
    const temp = Number((24.2 + Math.sin(phase) * 1.4).toFixed(1));
    const hum = Math.round(47 + Math.cos(phase * 0.8) * 5);
    const gas = Math.round(158 + Math.sin(phase * 1.3) * 18);
    const light = Math.round(66 + Math.cos(phase * 0.5) * 8);
    const relay = temp >= 25.0;
    points.push({
      ts: now - i * 3000,
      temp,
      hum,
      gas,
      light,
      motion: i % 9 === 0,
      relay,
      alarmActive: false,
    });
  }
  return points;
}

export interface SimulationInjection {
  gasSpike?: boolean;
  heatWave?: boolean;
  motionPulse?: boolean;
}

export function stepSimulation(
  state: DeviceState,
  now = Date.now(),
  injection?: SimulationInjection,
  rng: () => number = Math.random,
): DeviceState {
  // Thermal physics: cooling pulls temp down when relay is ON; ambient pulls toward 26.8°C
  const ambientTemp = injection?.heatWave ? 31.5 : 26.8;
  const coolingDelta = state.relay ? -0.35 : 0.14;
  const drift = (ambientTemp - state.temp) * 0.05 + coolingDelta + (rng() - 0.5) * 0.25;
  const nextTemp = Number(Math.max(16, Math.min(42, state.temp + drift)).toFixed(1));

  const humDrift = (49 - state.hum) * 0.08 + (state.relay ? -0.4 : 0.2) + (rng() - 0.5) * 1.2;
  const nextHum = Math.round(Math.max(20, Math.min(90, state.hum + humDrift)));

  let nextGas = state.gas;
  if (injection?.gasSpike) {
    nextGas = 640;
  } else {
    // Natural ventilation decays elevated gas gradually back toward baseline ~165 ppm
    const gasTarget = 165;
    const gasPull = (gasTarget - state.gas) * 0.07 + (rng() - 0.5) * 10;
    nextGas = Math.round(Math.max(90, Math.min(900, state.gas + gasPull)));
  }

  const lightDrift = (68 - state.light) * 0.06 + (rng() - 0.5) * 3.5;
  const nextLight = Math.round(Math.max(5, Math.min(100, state.light + lightDrift)));

  const nextMotion = injection?.motionPulse ? true : rng() < 0.14;

  let nextRelay = state.relay;
  let nextRelaySource = state.relaySource;
  if (state.thermostat.enabled) {
    const autoRelay = evaluateThermostat(nextTemp, state.relay, state.thermostat);
    if (autoRelay !== state.relay) {
      nextRelay = autoRelay;
      nextRelaySource = 'thermostat';
    }
  }

  // Clear mute once hazard clears
  const hazardStillPresent =
    nextGas >= GAS_ALARM_PPM || (state.alarmArmed && nextMotion);
  const nextMuted = hazardStillPresent ? state.alarmMuted : false;

  const alarm = evaluateAlarm({
    gas: nextGas,
    motion: nextMotion,
    alarmArmed: state.alarmArmed,
    alarmMuted: nextMuted,
  });

  const nextRssi = Math.max(-85, Math.min(-42, state.rssi + Math.round((rng() - 0.5) * 2)));

  const nextState: DeviceState = {
    ...state,
    deviceOnline: true,
    temp: nextTemp,
    hum: nextHum,
    gas: nextGas,
    light: nextLight,
    motion: nextMotion,
    relay: nextRelay,
    relaySource: nextRelaySource,
    alarmMuted: nextMuted,
    alarmActive: alarm.active,
    alarmReason: alarm.reason,
    uptimeSec: state.uptimeSec + 2,
    rssi: nextRssi,
    lastUpdateTs: now,
  };

  const [lcdLine1, lcdLine2] = computeLcdLines(nextState);
  return { ...nextState, lcdLine1, lcdLine2 };
}

export function parseTelemetryPayload(
  prev: DeviceState,
  rawJson: string,
  now = Date.now(),
): DeviceState | null {
  try {
    const data = JSON.parse(rawJson) as Record<string, unknown>;
    const num = (key: string, fallback: number): number => {
      const v = data[key];
      return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
    };
    const bool = (key: string, fallback: boolean): boolean => {
      const v = data[key];
      if (typeof v === 'boolean') return v;
      if (typeof v === 'number') return v !== 0;
      if (typeof v === 'string') return v.toUpperCase() === 'ON' || v === 'true' || v === '1';
      return fallback;
    };

    const temp = Number(num('temp', num('t', prev.temp)).toFixed(1));
    const hum = Math.round(num('hum', num('h', prev.hum)));
    const gas = Math.round(num('gas', num('g', prev.gas)));
    const light = Math.round(num('light', num('lux', prev.light)));
    const motion = bool('motion', bool('pir', prev.motion));
    const relay = bool('relay', prev.relay);
    const alarmActiveFromDevice = bool('alarm', prev.alarmActive);
    const uptimeSec = Math.round(num('uptime', prev.uptimeSec));
    const rssi = Math.round(num('rssi', prev.rssi));

    const profileRaw = typeof data.profile === 'string' ? data.profile.toLowerCase() : prev.profile;
    const profile: ProfileId =
      profileRaw === 'home' || profileRaw === 'away' || profileRaw === 'night' || profileRaw === 'eco'
        ? profileRaw
        : prev.profile;

    const evaluatedAlarm = evaluateAlarm({
      gas,
      motion,
      alarmArmed: prev.alarmArmed,
      alarmMuted: prev.alarmMuted,
    });

    const draft: DeviceState = {
      ...prev,
      deviceOnline: true,
      temp,
      hum,
      gas,
      light,
      motion,
      relay,
      profile,
      uptimeSec,
      rssi,
      alarmActive: alarmActiveFromDevice || evaluatedAlarm.active,
      alarmReason: evaluatedAlarm.reason || (alarmActiveFromDevice ? 'إنذار مفعّل من جهاز ESP32' : ''),
      lastUpdateTs: now,
    };

    const [fallbackL1, fallbackL2] = computeLcdLines(draft);
    const lcdLine1 = typeof data.lcd1 === 'string' ? formatLcdLine(data.lcd1) : fallbackL1;
    const lcdLine2 = typeof data.lcd2 === 'string' ? formatLcdLine(data.lcd2) : fallbackL2;

    return { ...draft, lcdLine1, lcdLine2 };
  } catch {
    return null;
  }
}

export function formatUptime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function exportHistoryToCsv(points: readonly TelemetryPoint[]): string {
  const header = 'timestamp,temp_c,humidity_pct,gas_ppm,light_pct,motion,relay,alarm';
  const rows = points.map((p) =>
    [
      new Date(p.ts).toISOString(),
      p.temp.toFixed(1),
      p.hum,
      p.gas,
      p.light,
      p.motion ? 1 : 0,
      p.relay ? 'ON' : 'OFF',
      p.alarmActive ? 1 : 0,
    ].join(','),
  );
  return [header, ...rows].join('\n');
}
