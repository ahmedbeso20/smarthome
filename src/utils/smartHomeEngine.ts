import type {
  BrokerConfig,
  BrokerPreset,
  DeviceState,
  LcdMode,
  ProfileId,
  RgbLightState,
  TelemetryPoint,
  ThermostatConfig,
} from '../types/smartHome';

export const GAS_WARNING_PPM = 320;
export const GAS_ALARM_PPM = 450;
export const WATER_ALARM_PCT = 60;
export const PROXIMITY_ALERT_CM = 45;
export const LDR_NIGHT_THRESHOLD = 35;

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
  doorDefault?: boolean;
  rgbDefault?: Partial<RgbLightState>;
}

export const PROFILES: Record<ProfileId, ProfileDefinition> = {
  home: {
    id: 'home',
    nameAr: 'المنزل',
    nameEn: 'HOME',
    description: 'تكييف مريح 24.5°C، إضاءة ذكية تلقائية، وإنذار الحركة متوقف.',
    targetTemp: 24.5,
    hysteresis: 1.0,
    thermostatEnabled: true,
    alarmArmed: false,
    rgbDefault: { autoByLdr: true },
  },
  away: {
    id: 'away',
    nameAr: 'المغادرة',
    nameEn: 'AWAY',
    description: 'قفل الباب تلقائياً، تفعيل الحماية، إيقاف التكييف والإضاءة.',
    targetTemp: 29.0,
    hysteresis: 1.5,
    thermostatEnabled: false,
    alarmArmed: true,
    relayDefault: false,
    doorDefault: false,
    rgbDefault: { on: false, autoByLdr: false },
  },
  night: {
    id: 'night',
    nameAr: 'النوم',
    nameEn: 'NIGHT',
    description: 'تثبيت الحرارة 22.5°C، قفل الباب، إضاءة ليلية خافتة، وحماية مفعّلة.',
    targetTemp: 22.5,
    hysteresis: 0.8,
    thermostatEnabled: true,
    alarmArmed: true,
    doorDefault: false,
    rgbDefault: { on: true, r: 96, g: 165, b: 250, brightness: 25, autoByLdr: false },
  },
  eco: {
    id: 'eco',
    nameAr: 'التوفير',
    nameEn: 'ECO',
    description: 'تشغيل التبريد فوق 27.0°C وخفض استهلاك الإضاءة والمروحة.',
    targetTemp: 27.0,
    hysteresis: 1.5,
    thermostatEnabled: true,
    alarmArmed: false,
    rgbDefault: { brightness: 45, autoByLdr: true },
  },
};

export interface TopicMap {
  base: string;
  telemetry: string;
  status: string;
  relayState: string;
  relaySet: string;
  valveState: string;
  valveSet: string;
  doorState: string;
  doorSet: string;
  fanState: string;
  fanSet: string;
  rgbState: string;
  rgbSet: string;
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
    valveState: `${base}/valve/state`,
    valveSet: `${base}/valve/set`,
    doorState: `${base}/door/state`,
    doorSet: `${base}/door/set`,
    fanState: `${base}/fan/state`,
    fanSet: `${base}/fan/set`,
    rgbState: `${base}/rgb/state`,
    rgbSet: `${base}/rgb/set`,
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
  waterLevel?: number;
  distanceCm?: number;
  failedPinAttempts?: number;
}): { active: boolean; reason: string } {
  const gasDanger = input.gas >= GAS_ALARM_PPM;
  const waterDanger = (input.waterLevel ?? 0) >= WATER_ALARM_PCT;
  const motionIntrusion = input.alarmArmed && input.motion;
  const proximityIntrusion =
    input.alarmArmed &&
    input.distanceCm !== undefined &&
    input.distanceCm > 0 &&
    input.distanceCm <= 30;
  const pinLockout = (input.failedPinAttempts ?? 0) >= 3;

  if (gasDanger) {
    return {
      active: !input.alarmMuted,
      reason: `ارتفاع خطير في الغاز (${Math.round(input.gas)} ppm)`,
    };
  }
  if (waterDanger) {
    return {
      active: !input.alarmMuted,
      reason: `تم رصد تسرب مياه (${Math.round(input.waterLevel ?? 0)}%) — تم إغلاق الصمام تلقائياً`,
    };
  }
  if (pinLockout) {
    return {
      active: !input.alarmMuted,
      reason: 'محاولات إدخال رمز خاطئ متكررة على لوحة المفاتيح',
    };
  }
  if (motionIntrusion) {
    return {
      active: !input.alarmMuted,
      reason: 'تم رصد حركة أثناء تفعيل الحماية',
    };
  }
  if (proximityIntrusion) {
    return {
      active: !input.alarmMuted,
      reason: `اقتراب مشبوه عند المدخل (${Math.round(input.distanceCm ?? 0)} سم)`,
    };
  }
  return { active: false, reason: '' };
}

export function evaluateAutoFanSpeed(input: {
  gas: number;
  temp: number;
  targetTemp: number;
  currentFanSpeed: number;
  fanAuto: boolean;
}): number {
  if (!input.fanAuto) return input.currentFanSpeed;
  if (input.gas >= GAS_ALARM_PPM) return 100;
  if (input.gas >= GAS_WARNING_PPM) return 70;
  if (input.temp >= input.targetTemp + 3.0) return 60;
  if (input.temp >= input.targetTemp + 1.5) return 35;
  if (input.gas < 220 && input.temp <= input.targetTemp + 0.5) return 0;
  return input.currentFanSpeed;
}

export function evaluateAutoRgbLight(
  rgb: RgbLightState,
  lightPct: number,
  motion: boolean,
): RgbLightState {
  if (!rgb.autoByLdr) return rgb;
  if (lightPct <= LDR_NIGHT_THRESHOLD) {
    const targetBrightness = Math.max(
      30,
      Math.min(100, Math.round((45 - lightPct) * 2 + (motion ? 20 : 0))),
    );
    return { ...rgb, on: true, brightness: targetBrightness };
  }
  if (lightPct >= LDR_NIGHT_THRESHOLD + 12) {
    return { ...rgb, on: false };
  }
  return rgb;
}

export function computeAcLoadWatts(state: Pick<DeviceState, 'powerOn' | 'relay' | 'fanSpeed' | 'rgbLight' | 'waterValveClosed'>): number {
  if (!state.powerOn) return 0;
  const mcuBaseW = 3.5;
  const acRelayW = state.relay ? 1180 : 0;
  const fanW = Math.round((state.fanSpeed / 100) * 38 * 10) / 10;
  const rgbW = state.rgbLight.on ? Math.round((state.rgbLight.brightness / 100) * 14 * 10) / 10 : 0;
  const valveW = state.waterValveClosed ? 12 : 0;
  return Number((mcuBaseW + acRelayW + fanW + rgbW + valveW).toFixed(1));
}

export function formatLcdLine(text: string): string {
  const ascii = text.replace(/[^\x20-\x7e]/g, ' ');
  return ascii.slice(0, 16).padEnd(16, ' ');
}

export function computeLcdLines(state: {
  powerOn?: boolean;
  booting?: boolean;
  temp: number;
  hum: number;
  gas: number;
  light: number;
  motion: boolean;
  distanceCm?: number;
  waterLevel?: number;
  doorOpen?: boolean;
  waterValveClosed?: boolean;
  fanSpeed?: number;
  failedPinAttempts?: number;
  relay: boolean;
  alarmActive: boolean;
  alarmReason: string;
  profile: ProfileId;
  thermostat: ThermostatConfig;
  lcdMode: LcdMode;
  lcdCustomLine1: string;
  lcdCustomLine2: string;
}): [string, string] {
  if (state.powerOn === false) {
    return [formatLcdLine(''), formatLcdLine('')];
  }

  if (state.booting) {
    return [formatLcdLine('SMART HOME ESP32'), formatLcdLine('BOOTING... WIFI ')];
  }

  if (state.alarmActive) {
    let reasonTag = 'MOTION ALERT!';
    if (state.gas >= GAS_ALARM_PPM) {
      reasonTag = `GAS ${Math.round(state.gas)}ppm!`;
    } else if ((state.waterLevel ?? 0) >= WATER_ALARM_PCT) {
      reasonTag = `WATER LEAK ${Math.round(state.waterLevel ?? 0)}%!`;
    } else if ((state.failedPinAttempts ?? 0) >= 3) {
      reasonTag = 'ACCESS DENIED!';
    } else if (state.distanceCm !== undefined && state.distanceCm <= 30 && !state.motion) {
      reasonTag = `PROX ALERT ${Math.round(state.distanceCm)}cm`;
    }
    return [formatLcdLine('!! ALARM ACTIVE'), formatLcdLine(reasonTag)];
  }

  if (state.lcdMode === 'custom') {
    return [formatLcdLine(state.lcdCustomLine1), formatLcdLine(state.lcdCustomLine2)];
  }

  if (state.lcdMode === 'security') {
    const doorStr = state.doorOpen ? 'OPEN' : 'LOCK';
    const valveStr = state.waterValveClosed ? 'SHUT' : 'OPEN';
    const distStr = String(Math.round(state.distanceCm ?? 145)).padStart(3, ' ');
    const waterStr = String(Math.round(state.waterLevel ?? 0)).padStart(2, ' ');
    return [
      formatLcdLine(`DOOR:${doorStr} VLV:${valveStr}`),
      formatLcdLine(`D:${distStr}cm WTR:${waterStr}%`),
    ];
  }

  if (state.lcdMode === 'status') {
    const prof = PROFILES[state.profile].nameEn;
    const auto = state.thermostat.enabled ? `A:${state.thermostat.targetTemp.toFixed(0)}C` : 'MAN';
    const fanStr = String(Math.round(state.fanSpeed ?? 0)).padStart(3, ' ');
    const line1 = `MODE:${prof} ${auto}`;
    const line2 = `RLY:${state.relay ? 'ON ' : 'OFF'} FAN:${fanStr}%`;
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

  const doorOpen = typeof def.doorDefault === 'boolean' ? def.doorDefault : state.doorOpen;
  const servoAngle = doorOpen ? 90 : 0;

  let nextRgb: RgbLightState = def.rgbDefault
    ? { ...state.rgbLight, ...def.rgbDefault }
    : state.rgbLight;
  if (nextRgb.autoByLdr) {
    nextRgb = evaluateAutoRgbLight(nextRgb, state.light, state.motion);
  }

  const nextFanSpeed = evaluateAutoFanSpeed({
    gas: state.gas,
    temp: state.temp,
    targetTemp: nextThermostat.targetTemp,
    currentFanSpeed: state.fanSpeed,
    fanAuto: state.fanAuto,
  });

  const alarm = evaluateAlarm({
    gas: state.gas,
    motion: state.motion,
    alarmArmed: def.alarmArmed,
    alarmMuted: false,
    waterLevel: state.waterLevel,
    distanceCm: state.distanceCm,
    failedPinAttempts: 0,
  });

  const draft: DeviceState = {
    ...state,
    profile: profileId,
    thermostat: nextThermostat,
    alarmArmed: def.alarmArmed,
    alarmMuted: false,
    alarmActive: alarm.active,
    alarmReason: alarm.reason,
    failedPinAttempts: 0,
    relay: nextRelay,
    relaySource,
    doorOpen,
    servoAngle,
    fanSpeed: nextFanSpeed,
    rgbLight: nextRgb,
  };

  const [lcdLine1, lcdLine2] = computeLcdLines(draft);
  return { ...draft, lcdLine1, lcdLine2 };
}

export function createInitialDeviceState(now = Date.now()): DeviceState {
  const base: DeviceState = {
    powerOn: true,
    booting: false,
    deviceOnline: true,
    temp: 24.8,
    hum: 48,
    gas: 165,
    light: 68,
    motion: false,
    pirHoldTicks: 0,
    distanceCm: 145,
    waterLevel: 4,
    relay: false,
    relaySource: 'thermostat',
    waterValveClosed: false,
    valveSource: 'manual',
    doorOpen: false,
    servoAngle: 0,
    fanSpeed: 0,
    fanAuto: true,
    rgbLight: {
      on: false,
      r: 255,
      g: 204,
      b: 128,
      brightness: 75,
      autoByLdr: true,
    },
    keypadBuffer: '',
    accessPin: '1234',
    failedPinAttempts: 0,
    lastAccessStatus: 'idle',
    lastAccessLabel: 'جاهز لإدخال الرمز أو البطاقة',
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
    freeHeapKb: 218,
    energyWh: 42.6,
    lastUpdateTs: now,
    lcdMode: 'telemetry',
    lcdBacklight: true,
    lcdContrast: 85,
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
    const fanSpeed = temp >= 25.5 ? 35 : 0;
    const waterLevel = Math.max(0, Math.round(4 + Math.sin(phase * 0.6) * 2));
    const distanceCm = Math.round(145 + Math.cos(phase * 0.9) * 22);
    const powerWatts = Number((3.5 + (relay ? 1180 : 0) + (fanSpeed / 100) * 38).toFixed(1));
    points.push({
      ts: now - i * 3000,
      temp,
      hum,
      gas,
      light,
      motion: i % 9 === 0,
      relay,
      alarmActive: false,
      fanSpeed,
      waterLevel,
      distanceCm,
      powerWatts,
    });
  }
  return points;
}

export interface SimulationInjection {
  gasSpike?: boolean;
  heatWave?: boolean;
  motionPulse?: boolean;
  waterLeak?: boolean;
  nightFall?: boolean;
  doorApproach?: boolean;
}

export function stepSimulation(
  state: DeviceState,
  now = Date.now(),
  injection?: SimulationInjection,
  rng: () => number = Math.random,
): DeviceState {
  if (!state.powerOn || state.booting) {
    return state;
  }

  // Thermal physics: AC Relay cooling + Exhaust Fan cooling vs ambient
  const ambientTemp = injection?.heatWave ? 32.5 : 26.8;
  const fanCooling = -(state.fanSpeed / 100) * 0.22;
  const coolingDelta = (state.relay ? -0.35 : 0.14) + fanCooling;
  const drift = (ambientTemp - state.temp) * 0.05 + coolingDelta + (rng() - 0.5) * 0.25;
  const nextTemp = Number(Math.max(14, Math.min(44, state.temp + drift)).toFixed(1));

  // Humidity physics: AC dehumidifies and Exhaust Fan vents moisture
  const humVent = -(state.fanSpeed / 100) * 0.65;
  const humDrift = (49 - state.hum) * 0.08 + (state.relay ? -0.4 : 0.2) + humVent + (rng() - 0.5) * 1.2;
  const nextHum = Math.round(Math.max(18, Math.min(92, state.hum + humDrift)));

  // Gas physics: Exhaust Fan accelerates gas ventilation 3x!
  let nextGas = state.gas;
  if (injection?.gasSpike) {
    nextGas = 640;
  } else {
    const gasTarget = 165;
    const ventFactor = 0.07 + (state.fanSpeed / 100) * 0.22;
    const gasPull = (gasTarget - state.gas) * ventFactor + (rng() - 0.5) * 10;
    nextGas = Math.round(Math.max(90, Math.min(900, state.gas + gasPull)));
  }

  // Ambient Light (LDR)
  let nextLight = state.light;
  if (injection?.nightFall) {
    nextLight = 12;
  } else {
    const lightDrift = (68 - state.light) * 0.04 + (rng() - 0.5) * 3.0;
    nextLight = Math.round(Math.max(5, Math.min(100, state.light + lightDrift)));
  }

  // PIR Motion with hold timer
  let nextMotion = state.motion;
  let nextPirHold = state.pirHoldTicks;
  if (injection?.motionPulse) {
    nextMotion = true;
    nextPirHold = 2;
  } else if (nextPirHold > 0) {
    nextPirHold -= 1;
    nextMotion = nextPirHold > 0;
  } else {
    nextMotion = rng() < 0.1;
    if (nextMotion) nextPirHold = 1;
  }

  // Ultrasonic HC-SR04 proximity
  let nextDistance = state.distanceCm;
  if (injection?.doorApproach) {
    nextDistance = 24;
  } else {
    const distPull = (150 - state.distanceCm) * 0.08 + (rng() - 0.5) * 8;
    nextDistance = Math.round(Math.max(5, Math.min(400, state.distanceCm + distPull)));
  }

  // Water Leak Sensor & Auto Safety Shutoff Valve (Relay 2)
  let nextWater = state.waterLevel;
  let nextValveClosed = state.waterValveClosed;
  let nextValveSource = state.valveSource;
  if (injection?.waterLeak) {
    nextWater = 85;
  } else if (state.waterValveClosed && state.waterLevel > 4) {
    // Once valve is closed, moisture dries down gradually
    nextWater = Math.max(4, Math.round(state.waterLevel - 8));
  } else if (state.waterLevel > 10) {
    nextWater = Math.max(4, Math.round(state.waterLevel - 2));
  } else {
    nextWater = Math.max(0, Math.min(100, Math.round(state.waterLevel + (rng() - 0.5) * 2)));
  }
  if (nextWater >= WATER_ALARM_PCT) {
    nextValveClosed = true;
    nextValveSource = 'water-safety';
  }

  // Thermostat -> Relay 1 (AC)
  let nextRelay = state.relay;
  let nextRelaySource = state.relaySource;
  if (state.thermostat.enabled) {
    const autoRelay = evaluateThermostat(nextTemp, state.relay, state.thermostat);
    if (autoRelay !== state.relay) {
      nextRelay = autoRelay;
      nextRelaySource = 'thermostat';
    }
  }

  // Auto Exhaust Fan -> GPIO25 PWM
  const nextFanSpeed = evaluateAutoFanSpeed({
    gas: nextGas,
    temp: nextTemp,
    targetTemp: state.thermostat.targetTemp,
    currentFanSpeed: state.fanSpeed,
    fanAuto: state.fanAuto,
  });

  // Auto RGB Night Lighting -> GPIO16/17/19 PWM
  const nextRgb = evaluateAutoRgbLight(state.rgbLight, nextLight, nextMotion);

  // Clear mute once all hazards clear
  const hazardStillPresent =
    nextGas >= GAS_ALARM_PPM ||
    nextWater >= WATER_ALARM_PCT ||
    (state.alarmArmed && (nextMotion || nextDistance <= 30)) ||
    state.failedPinAttempts >= 3;
  const nextMuted = hazardStillPresent ? state.alarmMuted : false;

  const alarm = evaluateAlarm({
    gas: nextGas,
    motion: nextMotion,
    alarmArmed: state.alarmArmed,
    alarmMuted: nextMuted,
    waterLevel: nextWater,
    distanceCm: nextDistance,
    failedPinAttempts: state.failedPinAttempts,
  });

  const nextRssi = Math.max(-85, Math.min(-42, state.rssi + Math.round((rng() - 0.5) * 2)));
  const nextHeap = Math.max(180, Math.min(248, state.freeHeapKb + Math.round((rng() - 0.5) * 2)));

  const draftForPower = {
    powerOn: true,
    relay: nextRelay,
    fanSpeed: nextFanSpeed,
    rgbLight: nextRgb,
    waterValveClosed: nextValveClosed,
  };
  const watts = computeAcLoadWatts(draftForPower);
  const nextEnergyWh = Number((state.energyWh + (watts * 2.5) / 3600).toFixed(3));

  const nextState: DeviceState = {
    ...state,
    deviceOnline: true,
    temp: nextTemp,
    hum: nextHum,
    gas: nextGas,
    light: nextLight,
    motion: nextMotion,
    pirHoldTicks: nextPirHold,
    distanceCm: nextDistance,
    waterLevel: nextWater,
    relay: nextRelay,
    relaySource: nextRelaySource,
    waterValveClosed: nextValveClosed,
    valveSource: nextValveSource,
    fanSpeed: nextFanSpeed,
    rgbLight: nextRgb,
    alarmMuted: nextMuted,
    alarmActive: alarm.active,
    alarmReason: alarm.reason,
    uptimeSec: state.uptimeSec + 2,
    rssi: nextRssi,
    freeHeapKb: nextHeap,
    energyWh: nextEnergyWh,
    lastUpdateTs: now,
  };

  const [lcdLine1, lcdLine2] = computeLcdLines(nextState);
  return { ...nextState, lcdLine1, lcdLine2 };
}

export function processKeypadKey(
  state: DeviceState,
  key: string,
  now = Date.now(),
): { nextState: DeviceState; event: 'digit' | 'clear' | 'granted' | 'denied' | 'profile'; message: string } {
  if (!state.powerOn || state.booting) {
    return { nextState: state, event: 'clear', message: 'ESP32 متوقف عن التشغيل' };
  }

  // Profile shortcut keys A/B/C/D
  const profileMap: Record<string, ProfileId> = {
    A: 'home',
    B: 'away',
    C: 'night',
    D: 'eco',
  };
  if (key in profileMap) {
    const pid = profileMap[key];
    const next = applyProfile({ ...state, keypadBuffer: '', lastUpdateTs: now }, pid);
    return {
      nextState: next,
      event: 'profile',
      message: `KEYPAD '${key}' -> Profile=${PROFILES[pid].nameEn}`,
    };
  }

  if (key === '*') {
    const draft: DeviceState = {
      ...state,
      keypadBuffer: '',
      lastAccessStatus: 'idle',
      lastAccessLabel: 'تم مسح الإدخال',
      lastUpdateTs: now,
    };
    const [lcdLine1, lcdLine2] = computeLcdLines(draft);
    return {
      nextState: { ...draft, lcdLine1, lcdLine2 },
      event: 'clear',
      message: 'KEYPAD [*] -> Input buffer cleared',
    };
  }

  if (key === '#') {
    const entered = state.keypadBuffer;
    if (entered === state.accessPin) {
      const nextDoorOpen = !state.doorOpen;
      const draft: DeviceState = {
        ...state,
        keypadBuffer: '',
        doorOpen: nextDoorOpen,
        servoAngle: nextDoorOpen ? 90 : 0,
        failedPinAttempts: 0,
        alarmArmed: nextDoorOpen ? false : state.alarmArmed,
        alarmActive: nextDoorOpen ? false : state.alarmActive,
        alarmMuted: false,
        alarmReason: nextDoorOpen ? '' : state.alarmReason,
        lastAccessStatus: 'granted',
        lastAccessLabel: nextDoorOpen ? 'رمز صحيح — تم فتح القفل وإلغاء الحماية' : 'رمز صحيح — تم قفل الباب',
        lastUpdateTs: now,
      };
      const [lcdLine1, lcdLine2] = computeLcdLines(draft);
      return {
        nextState: { ...draft, lcdLine1, lcdLine2 },
        event: 'granted',
        message: `KEYPAD PIN OK -> Door Servo ${nextDoorOpen ? '90° [OPEN]' : '0° [LOCKED]'}`,
      };
    }

    const failed = state.failedPinAttempts + 1;
    const alarm = evaluateAlarm({
      gas: state.gas,
      motion: state.motion,
      alarmArmed: state.alarmArmed,
      alarmMuted: false,
      waterLevel: state.waterLevel,
      distanceCm: state.distanceCm,
      failedPinAttempts: failed,
    });
    const draft: DeviceState = {
      ...state,
      keypadBuffer: '',
      failedPinAttempts: failed,
      alarmMuted: false,
      alarmActive: alarm.active,
      alarmReason: alarm.reason || state.alarmReason,
      lastAccessStatus: 'denied',
      lastAccessLabel: `رمز خاطئ (${failed}/3)`,
      lastUpdateTs: now,
    };
    const [lcdLine1, lcdLine2] = computeLcdLines(draft);
    return {
      nextState: { ...draft, lcdLine1, lcdLine2 },
      event: 'denied',
      message: `KEYPAD PIN DENIED (attempts=${failed}/3)${failed >= 3 ? ' -> ALARM TRIGGERED!' : ''}`,
    };
  }

  // Digit 0-9
  const nextBuf = (state.keypadBuffer + key).slice(0, 6);
  const draft: DeviceState = {
    ...state,
    keypadBuffer: nextBuf,
    lastAccessLabel: `إدخال الرمز: ${'*'.repeat(nextBuf.length)}`,
    lastUpdateTs: now,
  };
  return {
    nextState: draft,
    event: 'digit',
    message: `KEYPAD key '${key}' (len=${nextBuf.length})`,
  };
}

export function processRfidTap(
  state: DeviceState,
  uid: string,
  authorized: boolean,
  now = Date.now(),
): { nextState: DeviceState; granted: boolean; message: string } {
  if (!state.powerOn || state.booting) {
    return { nextState: state, granted: false, message: 'ESP32 متوقف عن التشغيل' };
  }

  if (authorized) {
    const nextDoor = !state.doorOpen;
    const draft: DeviceState = {
      ...state,
      doorOpen: nextDoor,
      servoAngle: nextDoor ? 90 : 0,
      failedPinAttempts: 0,
      alarmArmed: nextDoor ? false : state.alarmArmed,
      alarmActive: nextDoor ? false : state.alarmActive,
      alarmMuted: false,
      alarmReason: nextDoor ? '' : state.alarmReason,
      lastAccessStatus: 'granted',
      lastAccessLabel: nextDoor
        ? `بطاقة المالك (${uid}) — تم فتح الباب`
        : `بطاقة المالك (${uid}) — تم قفل الباب`,
      lastUpdateTs: now,
    };
    const [lcdLine1, lcdLine2] = computeLcdLines(draft);
    return {
      nextState: { ...draft, lcdLine1, lcdLine2 },
      granted: true,
      message: `RFID UID=${uid} AUTHORIZED -> Servo=${nextDoor ? '90° OPEN' : '0° LOCKED'}`,
    };
  }

  const failed = state.failedPinAttempts + 1;
  const alarm = evaluateAlarm({
    gas: state.gas,
    motion: state.motion,
    alarmArmed: state.alarmArmed,
    alarmMuted: false,
    waterLevel: state.waterLevel,
    distanceCm: state.distanceCm,
    failedPinAttempts: failed,
  });
  const draft: DeviceState = {
    ...state,
    failedPinAttempts: failed,
    alarmMuted: false,
    alarmActive: alarm.active || state.alarmArmed,
    alarmReason:
      alarm.reason ||
      (state.alarmArmed ? `بطاقة RFID غير مصرح بها (${uid})` : state.alarmReason),
    lastAccessStatus: 'denied',
    lastAccessLabel: `بطاقة غير مصرحة (${uid}) — مرفوض`,
    lastUpdateTs: now,
  };
  const [lcdLine1, lcdLine2] = computeLcdLines(draft);
  return {
    nextState: { ...draft, lcdLine1, lcdLine2 },
    granted: false,
    message: `RFID UID=${uid} UNAUTHORIZED -> ACCESS DENIED`,
  };
}

/**
 * Unified virtual ESP32 firmware MQTT handler for Simulation Mode.
 * Mirrors the exact command parsing inside Wokwi sketch.ino.
 */
export function processFirmwareMqttCommand(
  state: DeviceState,
  topics: TopicMap,
  topic: string,
  payload: string,
  now = Date.now(),
): { nextState: DeviceState; serialLog: string; handled: boolean } {
  if (!state.powerOn || state.booting) {
    return { nextState: state, serialLog: 'MQTT RX ignored (ESP32 powered off)', handled: false };
  }
  const msg = payload.trim();

  if (topic === topics.relaySet) {
    const on = msg.toUpperCase() === 'ON' || msg === '1';
    const draft: DeviceState = {
      ...state,
      relay: on,
      relaySource: 'manual',
      thermostat: { ...state.thermostat, enabled: false },
      lastUpdateTs: now,
    };
    const [lcdLine1, lcdLine2] = computeLcdLines(draft);
    return {
      nextState: { ...draft, lcdLine1, lcdLine2 },
      serialLog: `MQTT RX ${topic}=${msg} -> GPIO26 RELAY=${on ? 'HIGH' : 'LOW'}`,
      handled: true,
    };
  }

  if (topic === topics.valveSet) {
    const closed = msg.toUpperCase() === 'CLOSE' || msg.toUpperCase() === 'CLOSED' || msg === '1';
    const draft: DeviceState = {
      ...state,
      waterValveClosed: closed,
      valveSource: 'manual',
      lastUpdateTs: now,
    };
    const [lcdLine1, lcdLine2] = computeLcdLines(draft);
    return {
      nextState: { ...draft, lcdLine1, lcdLine2 },
      serialLog: `MQTT RX ${topic}=${msg} -> GPIO14 VALVE=${closed ? 'CLOSED' : 'OPEN'}`,
      handled: true,
    };
  }

  if (topic === topics.doorSet) {
    const numAngle = Number(msg);
    let angle = state.servoAngle;
    let open = state.doorOpen;
    if (Number.isFinite(numAngle) && msg !== '') {
      angle = Math.max(0, Math.min(180, Math.round(numAngle)));
      open = angle >= 45;
    } else {
      open = msg.toUpperCase() === 'OPEN' || msg.toUpperCase() === 'UNLOCK';
      angle = open ? 90 : 0;
    }
    const draft: DeviceState = {
      ...state,
      doorOpen: open,
      servoAngle: angle,
      lastUpdateTs: now,
    };
    const [lcdLine1, lcdLine2] = computeLcdLines(draft);
    return {
      nextState: { ...draft, lcdLine1, lcdLine2 },
      serialLog: `MQTT RX ${topic}=${msg} -> GPIO18 SERVO=${angle}deg (${open ? 'OPEN' : 'LOCKED'})`,
      handled: true,
    };
  }

  if (topic === topics.fanSet) {
    let fanSpeed = state.fanSpeed;
    let fanAuto = state.fanAuto;
    if (msg.toUpperCase() === 'AUTO') {
      fanAuto = true;
      fanSpeed = evaluateAutoFanSpeed({
        gas: state.gas,
        temp: state.temp,
        targetTemp: state.thermostat.targetTemp,
        currentFanSpeed: state.fanSpeed,
        fanAuto: true,
      });
    } else {
      const parsed = Number(msg);
      if (Number.isFinite(parsed)) {
        fanAuto = false;
        fanSpeed = Math.max(0, Math.min(100, Math.round(parsed)));
      }
    }
    const draft: DeviceState = {
      ...state,
      fanSpeed,
      fanAuto,
      lastUpdateTs: now,
    };
    const [lcdLine1, lcdLine2] = computeLcdLines(draft);
    return {
      nextState: { ...draft, lcdLine1, lcdLine2 },
      serialLog: `MQTT RX ${topic}=${msg} -> GPIO25 FAN=${fanSpeed}% (${fanAuto ? 'AUTO' : 'MANUAL'})`,
      handled: true,
    };
  }

  if (topic === topics.rgbSet) {
    let nextRgb = { ...state.rgbLight };
    if (msg.toUpperCase() === 'ON') {
      nextRgb = { ...nextRgb, on: true, autoByLdr: false };
    } else if (msg.toUpperCase() === 'OFF') {
      nextRgb = { ...nextRgb, on: false, autoByLdr: false };
    } else if (msg.toUpperCase() === 'AUTO') {
      nextRgb = evaluateAutoRgbLight({ ...nextRgb, autoByLdr: true }, state.light, state.motion);
    } else {
      try {
        const parsed = JSON.parse(msg) as Partial<RgbLightState>;
        nextRgb = {
          on: typeof parsed.on === 'boolean' ? parsed.on : nextRgb.on,
          r: typeof parsed.r === 'number' ? Math.max(0, Math.min(255, Math.round(parsed.r))) : nextRgb.r,
          g: typeof parsed.g === 'number' ? Math.max(0, Math.min(255, Math.round(parsed.g))) : nextRgb.g,
          b: typeof parsed.b === 'number' ? Math.max(0, Math.min(255, Math.round(parsed.b))) : nextRgb.b,
          brightness:
            typeof parsed.brightness === 'number'
              ? Math.max(0, Math.min(100, Math.round(parsed.brightness)))
              : nextRgb.brightness,
          autoByLdr: typeof parsed.autoByLdr === 'boolean' ? parsed.autoByLdr : nextRgb.autoByLdr,
        };
      } catch {
        return { nextState: state, serialLog: `MQTT RX ${topic} invalid JSON`, handled: false };
      }
    }
    const draft: DeviceState = { ...state, rgbLight: nextRgb, lastUpdateTs: now };
    return {
      nextState: draft,
      serialLog: `MQTT RX ${topic} -> RGB(${nextRgb.r},${nextRgb.g},${nextRgb.b}) ${nextRgb.on ? `${nextRgb.brightness}%` : 'OFF'}`,
      handled: true,
    };
  }

  if (topic === topics.alarmSet) {
    const upper = msg.toUpperCase();
    let draft = { ...state, lastUpdateTs: now };
    if (upper === 'MUTE') {
      draft = { ...draft, alarmMuted: true, alarmActive: false };
    } else if (upper === 'ARM') {
      draft = { ...draft, alarmArmed: true, alarmMuted: false };
    } else if (upper === 'DISARM' || upper === 'OFF') {
      draft = { ...draft, alarmArmed: false, alarmActive: false, alarmMuted: false, alarmReason: '', failedPinAttempts: 0 };
    } else if (upper === 'TEST' || upper === 'ON') {
      draft = { ...draft, alarmMuted: false, alarmActive: true, alarmReason: 'اختبار يدوي لنظام الإنذار والصافرة' };
    }
    const [lcdLine1, lcdLine2] = computeLcdLines(draft);
    return {
      nextState: { ...draft, lcdLine1, lcdLine2 },
      serialLog: `MQTT RX ${topic}=${upper} -> GPIO27 BUZZER=${draft.alarmActive ? '1800Hz' : 'SILENT'}`,
      handled: true,
    };
  }

  if (topic === topics.profileSet) {
    const p = msg.toLowerCase();
    if (p === 'home' || p === 'away' || p === 'night' || p === 'eco') {
      const next = applyProfile({ ...state, lastUpdateTs: now }, p);
      return {
        nextState: next,
        serialLog: `MQTT RX ${topic}=${p} -> Profile applied`,
        handled: true,
      };
    }
  }

  if (topic === topics.thermostatSet) {
    try {
      const parsed = JSON.parse(msg) as Partial<ThermostatConfig>;
      const nextThermostat: ThermostatConfig = {
        enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : state.thermostat.enabled,
        targetTemp:
          typeof parsed.targetTemp === 'number'
            ? Math.max(16, Math.min(36, parsed.targetTemp))
            : state.thermostat.targetTemp,
        hysteresis:
          typeof parsed.hysteresis === 'number'
            ? Math.max(0.2, Math.min(4, parsed.hysteresis))
            : state.thermostat.hysteresis,
      };
      const nextRelay = nextThermostat.enabled
        ? evaluateThermostat(state.temp, state.relay, nextThermostat)
        : state.relay;
      const draft: DeviceState = {
        ...state,
        thermostat: nextThermostat,
        relay: nextRelay,
        relaySource: nextThermostat.enabled ? 'thermostat' : state.relaySource,
        lastUpdateTs: now,
      };
      const [lcdLine1, lcdLine2] = computeLcdLines(draft);
      return {
        nextState: { ...draft, lcdLine1, lcdLine2 },
        serialLog: `MQTT RX ${topic} -> Thermostat target=${nextThermostat.targetTemp}C`,
        handled: true,
      };
    } catch {
      return { nextState: state, serialLog: `MQTT RX ${topic} invalid JSON`, handled: false };
    }
  }

  if (topic === topics.lcdSet) {
    try {
      const parsed = JSON.parse(msg) as { mode?: LcdMode; line1?: string; line2?: string; backlight?: boolean };
      const lcdMode: LcdMode =
        parsed.mode === 'telemetry' ||
        parsed.mode === 'status' ||
        parsed.mode === 'security' ||
        parsed.mode === 'custom'
          ? parsed.mode
          : 'custom';
      const draft: DeviceState = {
        ...state,
        lcdMode,
        lcdBacklight: typeof parsed.backlight === 'boolean' ? parsed.backlight : state.lcdBacklight,
        lcdCustomLine1: typeof parsed.line1 === 'string' ? parsed.line1 : state.lcdCustomLine1,
        lcdCustomLine2: typeof parsed.line2 === 'string' ? parsed.line2 : state.lcdCustomLine2,
        lastUpdateTs: now,
      };
      const [lcdLine1, lcdLine2] = computeLcdLines(draft);
      return {
        nextState: { ...draft, lcdLine1, lcdLine2 },
        serialLog: `MQTT RX ${topic} -> LCD mode=${lcdMode}`,
        handled: true,
      };
    } catch {
      return { nextState: state, serialLog: `MQTT RX ${topic} invalid JSON`, handled: false };
    }
  }

  return { nextState: state, serialLog: `MQTT RX ${topic}: ${msg}`, handled: false };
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
      if (typeof v === 'string') return v.toUpperCase() === 'ON' || v === 'true' || v === '1' || v.toUpperCase() === 'OPEN';
      return fallback;
    };

    const temp = Number(num('temp', num('t', prev.temp)).toFixed(1));
    const hum = Math.round(num('hum', num('h', prev.hum)));
    const gas = Math.round(num('gas', num('g', prev.gas)));
    const light = Math.round(num('light', num('lux', prev.light)));
    const motion = bool('motion', bool('pir', prev.motion));
    const distanceCm = Math.round(num('dist', num('distance', prev.distanceCm)));
    const waterLevel = Math.round(num('water', prev.waterLevel));
    const relay = bool('relay', prev.relay);
    const waterValveClosed = bool('valveClosed', prev.waterValveClosed);
    const doorOpen = bool('door', prev.doorOpen);
    const servoAngle = Math.round(num('servo', doorOpen ? 90 : 0));
    const fanSpeed = Math.round(num('fan', prev.fanSpeed));
    const alarmActiveFromDevice = bool('alarm', prev.alarmActive);
    const uptimeSec = Math.round(num('uptime', prev.uptimeSec));
    const rssi = Math.round(num('rssi', prev.rssi));
    const freeHeapKb = Math.round(num('heap', prev.freeHeapKb));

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
      waterLevel,
      distanceCm,
      failedPinAttempts: prev.failedPinAttempts,
    });

    const draft: DeviceState = {
      ...prev,
      powerOn: true,
      booting: false,
      deviceOnline: true,
      temp,
      hum,
      gas,
      light,
      motion,
      distanceCm,
      waterLevel,
      relay,
      waterValveClosed,
      doorOpen,
      servoAngle,
      fanSpeed,
      profile,
      uptimeSec,
      rssi,
      freeHeapKb,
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
  const header = 'timestamp,temp_c,humidity_pct,gas_ppm,light_pct,motion,relay,alarm,fan_pct,water_pct,distance_cm,power_w';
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
      p.fanSpeed ?? 0,
      p.waterLevel ?? 0,
      p.distanceCm ?? 145,
      p.powerWatts ?? 0,
    ].join(','),
  );
  return [header, ...rows].join('\n');
}
