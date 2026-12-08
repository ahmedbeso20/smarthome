import type { DeviceState, HardwarePartId, ProfileId, RgbLightState } from '../types/smartHome';
import {
  GAS_ALARM_PPM,
  PROFILES,
  PROXIMITY_ALERT_CM,
  WATER_ALARM_PCT,
  applyProfile,
  computeAcLoadWatts,
  computeLcdLines,
  evaluateAlarm,
  evaluateAutoFanSpeed,
  evaluateAutoRgbLight,
  evaluateThermostat,
  formatUptime,
  type TopicMap,
} from './smartHomeEngine';

export type { HardwarePartId };

export interface GpioPinState {
  pin: string;
  partId: HardwarePartId;
  component: string;
  mode: 'INPUT' | 'ADC' | 'OUTPUT' | 'PWM' | 'I2C';
  level: string;
  active: boolean;
  wireColor: string;
}

export interface ManualSensorPatch {
  temp?: number;
  hum?: number;
  gas?: number;
  light?: number;
  motion?: boolean;
  distanceCm?: number;
  waterLevel?: number;
}

export interface PowerRailItem {
  partId: HardwarePartId;
  label: string;
  rail: '3.3V' | '5V';
  currentMa: number;
  active: boolean;
}

export interface HardwarePowerBudget {
  items: PowerRailItem[];
  total3v3Ma: number;
  total5vMa: number;
  totalDcMa: number;
  dcPowerWatts: number;
  acLoadWatts: number;
}

export function gasPpmToAdc(ppm: number): number {
  const clamped = Math.max(100, Math.min(800, ppm));
  return Math.round(((clamped - 100) / 700) * 4095);
}

export function lightPctToAdc(pct: number): number {
  const clamped = Math.max(0, Math.min(100, pct));
  return Math.round((clamped / 100) * 4095);
}

export function waterPctToAdc(pct: number): number {
  const clamped = Math.max(0, Math.min(100, pct));
  return Math.round((clamped / 100) * 4095);
}

export function adcToVoltage(adc: number): string {
  const clamped = Math.max(0, Math.min(4095, adc));
  return `${((clamped / 4095) * 3.3).toFixed(2)}V`;
}

export function distanceToEchoUs(distanceCm: number): number {
  const clamped = Math.max(2, Math.min(400, distanceCm));
  return Math.round(clamped * 58.2);
}

export function servoAngleToPulseUs(angle: number): number {
  const clamped = Math.max(0, Math.min(180, angle));
  return Math.round(500 + (clamped / 180) * 2000);
}

export function fanPctToRpm(pct: number): number {
  const clamped = Math.max(0, Math.min(100, pct));
  if (clamped <= 0) return 0;
  return Math.round(550 + (clamped / 100) * 1850);
}

export function computePowerBudget(device: DeviceState): HardwarePowerBudget {
  if (!device.powerOn) {
    return {
      items: [],
      total3v3Ma: 0,
      total5vMa: 0,
      totalDcMa: 0,
      dcPowerWatts: 0,
      acLoadWatts: 0,
    };
  }

  const rgbScale = device.rgbLight.on ? device.rgbLight.brightness / 100 : 0;
  const rgbMa = Math.round(
    rgbScale * ((device.rgbLight.r + device.rgbLight.g + device.rgbLight.b) / 765) * 60,
  );
  const fanControlMa = Math.round((device.fanSpeed / 100) * 180);

  const items: PowerRailItem[] = [
    { partId: 'esp32', label: 'ESP32-WROOM-32 (WiFi TX)', rail: '3.3V', currentMa: device.booting ? 165 : 128, active: true },
    { partId: 'mq2', label: 'MQ-2 Heater Coil', rail: '5V', currentMa: 150, active: true },
    { partId: 'lcd', label: 'LCD 16×2 I2C + Backlight', rail: '5V', currentMa: device.lcdBacklight ? 44 : 18, active: true },
    { partId: 'dht22', label: 'DHT22 + LDR + Water ADC', rail: '3.3V', currentMa: 6, active: true },
    { partId: 'pir', label: 'HC-SR501 PIR Sensor', rail: '5V', currentMa: device.motion ? 12 : 4, active: device.motion },
    { partId: 'ultrasonic', label: 'HC-SR04 Ultrasonic Ping', rail: '5V', currentMa: 15, active: device.distanceCm <= PROXIMITY_ALERT_CM },
    { partId: 'relay', label: 'Relay CH1 Coil (AC Load)', rail: '5V', currentMa: device.relay ? 72 : 2, active: device.relay },
    { partId: 'valve', label: 'Relay CH2 Coil (Water Valve)', rail: '5V', currentMa: device.waterValveClosed ? 72 : 2, active: device.waterValveClosed },
    { partId: 'servo', label: 'SG90 Door Servo Hold', rail: '5V', currentMa: device.doorOpen ? 95 : 18, active: device.doorOpen },
    { partId: 'fan', label: 'Exhaust Fan PWM Driver', rail: '5V', currentMa: fanControlMa, active: device.fanSpeed > 0 },
    { partId: 'rgb', label: 'Smart RGB LED Channels', rail: '3.3V', currentMa: rgbMa, active: device.rgbLight.on },
    { partId: 'buzzer', label: 'Piezo Active Buzzer', rail: '5V', currentMa: device.alarmActive ? 32 : 0, active: device.alarmActive },
    { partId: 'keypad', label: 'Keypad PCF8574 + RFID', rail: '3.3V', currentMa: 26, active: device.lastAccessStatus !== 'idle' },
  ];

  const total3v3Ma = items.filter((i) => i.rail === '3.3V').reduce((s, i) => s + i.currentMa, 0);
  const total5vMa = items.filter((i) => i.rail === '5V').reduce((s, i) => s + i.currentMa, 0);
  const totalDcMa = total3v3Ma + total5vMa;
  const dcPowerWatts = Number(((total3v3Ma * 3.3 + total5vMa * 5.0) / 1000).toFixed(2));
  const acLoadWatts = computeAcLoadWatts(device);

  return {
    items,
    total3v3Ma,
    total5vMa,
    totalDcMa,
    dcPowerWatts,
    acLoadWatts,
  };
}

export function computeGpioStates(device: DeviceState): GpioPinState[] {
  const on = device.powerOn;
  const gasAdc = gasPpmToAdc(device.gas);
  const ldrAdc = lightPctToAdc(device.light);
  const waterAdc = waterPctToAdc(device.waterLevel);
  const echoUs = distanceToEchoUs(device.distanceCm);
  const servoUs = servoAngleToPulseUs(device.servoAngle);
  const fanDuty = Math.round((device.fanSpeed / 100) * 255);

  const scale = device.rgbLight.on ? device.rgbLight.brightness / 100 : 0;
  const rPwm = Math.round(device.rgbLight.r * scale);
  const gPwm = Math.round(device.rgbLight.g * scale);
  const bPwm = Math.round(device.rgbLight.b * scale);

  return [
    {
      pin: 'GPIO15',
      partId: 'dht22',
      component: 'DHT22 Data',
      mode: 'INPUT',
      level: on ? `${device.temp.toFixed(1)}°C / ${device.hum}%` : 'POWER OFF',
      active: on,
      wireColor: '#2563eb',
    },
    {
      pin: 'GPIO34',
      partId: 'mq2',
      component: 'MQ-2 Gas AO',
      mode: 'ADC',
      level: on ? `${gasAdc} (${adcToVoltage(gasAdc)})` : '0 (0.00V)',
      active: on && device.gas >= GAS_ALARM_PPM,
      wireColor: '#9333ea',
    },
    {
      pin: 'GPIO35',
      partId: 'ldr',
      component: 'LDR Light AO',
      mode: 'ADC',
      level: on ? `${ldrAdc} (${adcToVoltage(ldrAdc)})` : '0 (0.00V)',
      active: on && device.light >= 60,
      wireColor: '#0891b2',
    },
    {
      pin: 'GPIO36 (VP)',
      partId: 'water',
      component: 'Water Leak AO',
      mode: 'ADC',
      level: on ? `${waterAdc} (${adcToVoltage(waterAdc)})` : '0 (0.00V)',
      active: on && device.waterLevel >= WATER_ALARM_PCT,
      wireColor: '#0284c7',
    },
    {
      pin: 'GPIO13',
      partId: 'pir',
      component: 'HC-SR501 PIR',
      mode: 'INPUT',
      level: on && device.motion ? 'HIGH (3.3V)' : 'LOW (0.0V)',
      active: on && device.motion,
      wireColor: '#ea580c',
    },
    {
      pin: 'GPIO32 / 33',
      partId: 'ultrasonic',
      component: 'HC-SR04 TRIG/ECHO',
      mode: 'INPUT',
      level: on ? `${device.distanceCm}cm (${echoUs}µs)` : 'IDLE (0µs)',
      active: on && device.distanceCm <= PROXIMITY_ALERT_CM,
      wireColor: '#14b8a6',
    },
    {
      pin: 'GPIO26',
      partId: 'relay',
      component: 'Relay CH1 (AC Load)',
      mode: 'OUTPUT',
      level: on && device.relay ? 'HIGH (ON)' : 'LOW (OFF)',
      active: on && device.relay,
      wireColor: '#16a34a',
    },
    {
      pin: 'GPIO14',
      partId: 'valve',
      component: 'Relay CH2 (Water Valve)',
      mode: 'OUTPUT',
      level: on && device.waterValveClosed ? 'HIGH (SHUTOFF)' : 'LOW (FLOW OPEN)',
      active: on && device.waterValveClosed,
      wireColor: '#0ea5e9',
    },
    {
      pin: 'GPIO18',
      partId: 'servo',
      component: 'SG90 Door Servo',
      mode: 'PWM',
      level: on ? `${device.servoAngle}° (${servoUs}µs / 50Hz)` : '0µs (OFF)',
      active: on && device.doorOpen,
      wireColor: '#f59e0b',
    },
    {
      pin: 'GPIO25',
      partId: 'fan',
      component: 'Exhaust Fan PWM',
      mode: 'PWM',
      level: on ? `${device.fanSpeed}% (Duty ${fanDuty}/255)` : '0% (OFF)',
      active: on && device.fanSpeed > 0,
      wireColor: '#06b6d4',
    },
    {
      pin: 'GPIO16 / 17 / 19',
      partId: 'rgb',
      component: 'Smart RGB LED (R/G/B)',
      mode: 'PWM',
      level: on && device.rgbLight.on ? `PWM (${rPwm}, ${gPwm}, ${bPwm})` : 'OFF (0, 0, 0)',
      active: on && device.rgbLight.on,
      wireColor: '#ec4899',
    },
    {
      pin: 'GPIO27',
      partId: 'buzzer',
      component: 'Piezo Buzzer',
      mode: 'PWM',
      level: on && device.alarmActive ? 'PWM 1800Hz' : 'LOW (0Hz)',
      active: on && device.alarmActive,
      wireColor: '#dc2626',
    },
    {
      pin: 'GPIO21 / 22',
      partId: 'lcd',
      component: 'LCD 16x2 I2C (0x27)',
      mode: 'I2C',
      level: on ? `SDA/SCL · BL:${device.lcdBacklight ? 'ON' : 'OFF'}` : 'BUS IDLE',
      active: on,
      wireColor: '#ca8a04',
    },
    {
      pin: 'I2C 0x20',
      partId: 'keypad',
      component: 'Keypad 4x4 + RFID',
      mode: 'I2C',
      level: on
        ? device.lastAccessStatus === 'granted'
          ? 'ACCESS GRANTED'
          : device.lastAccessStatus === 'denied'
            ? `DENIED (${device.failedPinAttempts}/3)`
            : 'READY (400kHz)'
        : 'OFFLINE',
      active: on && device.lastAccessStatus !== 'idle',
      wireColor: '#8b5cf6',
    },
    {
      pin: 'GPIO2',
      partId: 'esp32',
      component: 'Onboard Status LED',
      mode: 'OUTPUT',
      level: on && device.relay ? 'HIGH (LED ON)' : 'LOW (LED OFF)',
      active: on && device.relay,
      wireColor: '#3b82f6',
    },
  ];
}

export function applyManualSensorPatch(
  state: DeviceState,
  patch: ManualSensorPatch,
  now = Date.now(),
): DeviceState {
  if (!state.powerOn) return state;

  const temp =
    patch.temp !== undefined ? Number(Math.max(10, Math.min(45, patch.temp)).toFixed(1)) : state.temp;
  const hum =
    patch.hum !== undefined ? Math.round(Math.max(15, Math.min(95, patch.hum))) : state.hum;
  const gas =
    patch.gas !== undefined ? Math.round(Math.max(100, Math.min(800, patch.gas))) : state.gas;
  const light =
    patch.light !== undefined ? Math.round(Math.max(0, Math.min(100, patch.light))) : state.light;
  const motion = patch.motion !== undefined ? patch.motion : state.motion;
  const pirHoldTicks = patch.motion !== undefined ? (patch.motion ? 3 : 0) : state.pirHoldTicks;
  const distanceCm =
    patch.distanceCm !== undefined
      ? Math.round(Math.max(2, Math.min(400, patch.distanceCm)))
      : state.distanceCm;
  const waterLevel =
    patch.waterLevel !== undefined
      ? Math.round(Math.max(0, Math.min(100, patch.waterLevel)))
      : state.waterLevel;

  let relay = state.relay;
  let relaySource = state.relaySource;
  if (state.thermostat.enabled) {
    const autoRelay = evaluateThermostat(temp, state.relay, state.thermostat);
    if (autoRelay !== state.relay) {
      relay = autoRelay;
      relaySource = 'thermostat';
    }
  }

  let waterValveClosed = state.waterValveClosed;
  let valveSource = state.valveSource;
  if (waterLevel >= WATER_ALARM_PCT) {
    waterValveClosed = true;
    valveSource = 'water-safety';
  }

  const fanSpeed = evaluateAutoFanSpeed({
    gas,
    temp,
    targetTemp: state.thermostat.targetTemp,
    currentFanSpeed: state.fanSpeed,
    fanAuto: state.fanAuto,
  });

  const rgbLight = evaluateAutoRgbLight(state.rgbLight, light, motion);

  const hazardPresent =
    gas >= GAS_ALARM_PPM ||
    waterLevel >= WATER_ALARM_PCT ||
    (state.alarmArmed && (motion || distanceCm <= 30)) ||
    state.failedPinAttempts >= 3;
  const alarmMuted = hazardPresent ? state.alarmMuted : false;
  const alarm = evaluateAlarm({
    gas,
    motion,
    alarmArmed: state.alarmArmed,
    alarmMuted,
    waterLevel,
    distanceCm,
    failedPinAttempts: state.failedPinAttempts,
  });

  const next: DeviceState = {
    ...state,
    temp,
    hum,
    gas,
    light,
    motion,
    pirHoldTicks,
    distanceCm,
    waterLevel,
    relay,
    relaySource,
    waterValveClosed,
    valveSource,
    fanSpeed,
    rgbLight,
    alarmMuted,
    alarmActive: alarm.active,
    alarmReason: alarm.reason,
    lastUpdateTs: now,
  };

  const [lcdLine1, lcdLine2] = computeLcdLines(next);
  return { ...next, lcdLine1, lcdLine2 };
}

export interface SerialCommandResult {
  nextState: DeviceState;
  output: Array<{ text: string; tone?: 'normal' | 'boot' | 'warn' }>;
  requestReboot?: boolean;
  requestSelfTest?: boolean;
  mqttEvent?: { topic: string; payload: string };
}

export function executeSerialCommand(
  rawInput: string,
  state: DeviceState,
  topics: TopicMap,
  now = Date.now(),
): SerialCommandResult {
  const trimmed = rawInput.trim();
  const parts = trimmed.split(/\s+/);
  const cmd = (parts[0] || '').toLowerCase();
  const arg1 = (parts[1] || '').toLowerCase();

  if (!state.powerOn && cmd !== 'power') {
    return {
      nextState: state,
      output: [{ text: 'ERR: ESP32 is powered OFF. Toggle 5V Power or type "power on".', tone: 'warn' }],
    };
  }

  if (cmd === 'help' || cmd === '?') {
    return {
      nextState: state,
      output: [
        { text: 'ESP32 SmartHome CLI Commands:', tone: 'boot' },
        { text: '  status | pins | i2cscan | power' },
        { text: '  relay <on|off> | valve <open|close> | door <open|close|0-180>' },
        { text: '  fan <0-100|auto> | led <on|off|auto|R G B>' },
        { text: '  alarm <arm|disarm|test|mute> | profile <home|away|night|eco>' },
        { text: '  selftest | reboot' },
      ],
    };
  }

  if (cmd === 'status') {
    const budget = computePowerBudget(state);
    return {
      nextState: state,
      output: [
        {
          text: `UP=${formatUptime(state.uptimeSec)} RSSI=${state.rssi}dBm HEAP=${state.freeHeapKb}KB PROF=${PROFILES[state.profile].nameEn}`,
        },
        {
          text: `DHT22=${state.temp.toFixed(1)}C/${state.hum}% MQ2=${state.gas}ppm LDR=${state.light}% PIR=${state.motion ? 1 : 0} DIST=${state.distanceCm}cm WTR=${state.waterLevel}%`,
        },
        {
          text: `RLY=${state.relay ? 'ON' : 'OFF'} VLV=${state.waterValveClosed ? 'SHUT' : 'OPEN'} DOOR=${state.servoAngle}deg FAN=${state.fanSpeed}% RGB=${state.rgbLight.on ? 'ON' : 'OFF'} DC=${budget.totalDcMa}mA AC=${budget.acLoadWatts}W`,
        },
      ],
    };
  }

  if (cmd === 'pins') {
    const pins = computeGpioStates(state);
    return {
      nextState: state,
      output: pins.map((p) => ({
        text: `${p.pin.padEnd(16, ' ')} [${p.mode.padEnd(6, ' ')}] ${p.component.padEnd(24, ' ')} -> ${p.level}`,
      })),
    };
  }

  if (cmd === 'i2cscan') {
    return {
      nextState: state,
      output: [
        { text: 'I2C Bus Scan (SDA=GPIO21, SCL=GPIO22, 400kHz)...', tone: 'boot' },
        { text: '  0x20 -> PCF8574 Keypad 4x4 & RFID Bridge [OK]' },
        { text: '  0x27 -> HD44780 LCD 16x2 I2C Backpack    [OK]' },
        { text: 'Found 2 I2C device(s).' },
      ],
    };
  }

  if (cmd === 'power') {
    if (arg1 === 'on' || arg1 === 'off') {
      const nextOn = arg1 === 'on';
      const draft: DeviceState = { ...state, powerOn: nextOn, deviceOnline: nextOn, lastUpdateTs: now };
      const [lcdLine1, lcdLine2] = computeLcdLines(draft);
      return {
        nextState: { ...draft, lcdLine1, lcdLine2 },
        output: [{ text: `5V/3.3V Main Power Rail -> ${nextOn ? 'ON' : 'OFF'}`, tone: nextOn ? 'boot' : 'warn' }],
        requestReboot: nextOn,
      };
    }
    const budget = computePowerBudget(state);
    return {
      nextState: state,
      output: [
        {
          text: `POWER BUS: 3.3V=${budget.total3v3Ma}mA | 5V=${budget.total5vMa}mA | TotalDC=${budget.dcPowerWatts}W | ACLoad=${budget.acLoadWatts}W | Energy=${state.energyWh.toFixed(2)}Wh`,
        },
      ],
    };
  }

  if (cmd === 'relay' && (arg1 === 'on' || arg1 === 'off')) {
    const on = arg1 === 'on';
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
      output: [{ text: `GPIO26 RELAY -> ${on ? 'HIGH [ON]' : 'LOW [OFF]'} | GPIO2 LED=${on ? 1 : 0}` }],
      mqttEvent: { topic: topics.relaySet, payload: on ? 'ON' : 'OFF' },
    };
  }

  if (cmd === 'valve' && (arg1 === 'open' || arg1 === 'close')) {
    const closed = arg1 === 'close';
    const draft: DeviceState = { ...state, waterValveClosed: closed, valveSource: 'manual', lastUpdateTs: now };
    const [lcdLine1, lcdLine2] = computeLcdLines(draft);
    return {
      nextState: { ...draft, lcdLine1, lcdLine2 },
      output: [{ text: `GPIO14 WATER VALVE -> ${closed ? 'CLOSED [SHUTOFF]' : 'OPEN [FLOW]'}` }],
      mqttEvent: { topic: topics.valveSet, payload: closed ? 'CLOSE' : 'OPEN' },
    };
  }

  if (cmd === 'door' && arg1) {
    let angle = state.servoAngle;
    let open = state.doorOpen;
    if (arg1 === 'open') {
      angle = 90;
      open = true;
    } else if (arg1 === 'close' || arg1 === 'lock') {
      angle = 0;
      open = false;
    } else {
      const n = Number(arg1);
      if (Number.isFinite(n)) {
        angle = Math.max(0, Math.min(180, Math.round(n)));
        open = angle >= 45;
      } else {
        return { nextState: state, output: [{ text: 'Usage: door <open|close|0-180>', tone: 'warn' }] };
      }
    }
    const draft: DeviceState = { ...state, doorOpen: open, servoAngle: angle, lastUpdateTs: now };
    const [lcdLine1, lcdLine2] = computeLcdLines(draft);
    return {
      nextState: { ...draft, lcdLine1, lcdLine2 },
      output: [{ text: `GPIO18 SG90 SERVO -> ${angle}deg (${servoAngleToPulseUs(angle)}us) [${open ? 'OPEN' : 'LOCKED'}]` }],
      mqttEvent: { topic: topics.doorSet, payload: open ? 'OPEN' : 'CLOSE' },
    };
  }

  if (cmd === 'fan' && arg1) {
    if (arg1 === 'auto') {
      const speed = evaluateAutoFanSpeed({
        gas: state.gas,
        temp: state.temp,
        targetTemp: state.thermostat.targetTemp,
        currentFanSpeed: state.fanSpeed,
        fanAuto: true,
      });
      const draft: DeviceState = { ...state, fanAuto: true, fanSpeed: speed, lastUpdateTs: now };
      const [lcdLine1, lcdLine2] = computeLcdLines(draft);
      return {
        nextState: { ...draft, lcdLine1, lcdLine2 },
        output: [{ text: `GPIO25 FAN -> AUTO mode (${speed}% / ${fanPctToRpm(speed)} RPM)` }],
        mqttEvent: { topic: topics.fanSet, payload: 'AUTO' },
      };
    }
    const speed = Number(arg1);
    if (Number.isFinite(speed)) {
      const clamped = Math.max(0, Math.min(100, Math.round(speed)));
      const draft: DeviceState = { ...state, fanAuto: false, fanSpeed: clamped, lastUpdateTs: now };
      const [lcdLine1, lcdLine2] = computeLcdLines(draft);
      return {
        nextState: { ...draft, lcdLine1, lcdLine2 },
        output: [{ text: `GPIO25 FAN PWM -> ${clamped}% (${fanPctToRpm(clamped)} RPM)` }],
        mqttEvent: { topic: topics.fanSet, payload: String(clamped) },
      };
    }
  }

  if (cmd === 'led' && arg1) {
    let nextRgb: RgbLightState = { ...state.rgbLight };
    if (arg1 === 'on') nextRgb = { ...nextRgb, on: true, autoByLdr: false };
    else if (arg1 === 'off') nextRgb = { ...nextRgb, on: false, autoByLdr: false };
    else if (arg1 === 'auto') nextRgb = evaluateAutoRgbLight({ ...nextRgb, autoByLdr: true }, state.light, state.motion);
    else if (parts.length >= 4) {
      const r = Math.max(0, Math.min(255, Number(parts[1]) || 0));
      const g = Math.max(0, Math.min(255, Number(parts[2]) || 0));
      const b = Math.max(0, Math.min(255, Number(parts[3]) || 0));
      nextRgb = { ...nextRgb, on: true, r, g, b, autoByLdr: false };
    } else {
      return { nextState: state, output: [{ text: 'Usage: led <on|off|auto|R G B>', tone: 'warn' }] };
    }
    const draft: DeviceState = { ...state, rgbLight: nextRgb, lastUpdateTs: now };
    return {
      nextState: draft,
      output: [
        {
          text: `GPIO16/17/19 RGB -> ${nextRgb.on ? `ON RGB(${nextRgb.r},${nextRgb.g},${nextRgb.b}) @${nextRgb.brightness}%` : 'OFF'}`,
        },
      ],
      mqttEvent: { topic: topics.rgbSet, payload: JSON.stringify(nextRgb) },
    };
  }

  if (cmd === 'alarm' && arg1) {
    let draft = { ...state, lastUpdateTs: now };
    if (arg1 === 'arm') draft = { ...draft, alarmArmed: true, alarmMuted: false };
    else if (arg1 === 'disarm')
      draft = { ...draft, alarmArmed: false, alarmActive: false, alarmMuted: false, alarmReason: '', failedPinAttempts: 0 };
    else if (arg1 === 'mute') draft = { ...draft, alarmMuted: true, alarmActive: false };
    else if (arg1 === 'test')
      draft = { ...draft, alarmMuted: false, alarmActive: true, alarmReason: 'اختبار عبر Serial CLI' };
    else {
      return { nextState: state, output: [{ text: 'Usage: alarm <arm|disarm|test|mute>', tone: 'warn' }] };
    }
    const [lcdLine1, lcdLine2] = computeLcdLines(draft);
    return {
      nextState: { ...draft, lcdLine1, lcdLine2 },
      output: [
        {
          text: `GPIO27 BUZZER -> ${draft.alarmActive ? 'ACTIVE 1800Hz' : 'SILENT'} | Armed=${draft.alarmArmed ? 'YES' : 'NO'}`,
          tone: draft.alarmActive ? 'warn' : 'normal',
        },
      ],
      mqttEvent: { topic: topics.alarmSet, payload: arg1.toUpperCase() },
    };
  }

  if (cmd === 'profile' && (arg1 === 'home' || arg1 === 'away' || arg1 === 'night' || arg1 === 'eco')) {
    const next = applyProfile({ ...state, lastUpdateTs: now }, arg1 as ProfileId);
    return {
      nextState: next,
      output: [{ text: `Profile switched -> ${PROFILES[arg1 as ProfileId].nameEn}` }],
      mqttEvent: { topic: topics.profileSet, payload: arg1 },
    };
  }

  if (cmd === 'reboot' || cmd === 'reset') {
    return {
      nextState: state,
      output: [{ text: 'Triggering ESP32 software reset (esp_restart)...', tone: 'boot' }],
      requestReboot: true,
    };
  }

  if (cmd === 'selftest') {
    return {
      nextState: state,
      output: [{ text: 'Launching Full Hardware Self-Test across all 14 devices...', tone: 'boot' }],
      requestSelfTest: true,
    };
  }

  return {
    nextState: state,
    output: [{ text: `Unknown command "${trimmed}". Type "help" for available commands.`, tone: 'warn' }],
  };
}
