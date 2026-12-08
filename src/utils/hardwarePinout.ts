import type { DeviceState } from '../types/smartHome';
import {
  GAS_ALARM_PPM,
  computeLcdLines,
  evaluateAlarm,
  evaluateThermostat,
} from './smartHomeEngine';

export type HardwarePartId =
  | 'esp32'
  | 'lcd'
  | 'dht22'
  | 'mq2'
  | 'ldr'
  | 'pir'
  | 'relay'
  | 'buzzer';

export interface GpioPinState {
  pin: string;
  partId: HardwarePartId;
  component: string;
  mode: 'INPUT' | 'ADC' | 'OUTPUT' | 'I2C';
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
}

export function gasPpmToAdc(ppm: number): number {
  const clamped = Math.max(100, Math.min(800, ppm));
  return Math.round(((clamped - 100) / 700) * 4095);
}

export function lightPctToAdc(pct: number): number {
  const clamped = Math.max(0, Math.min(100, pct));
  return Math.round((clamped / 100) * 4095);
}

export function adcToVoltage(adc: number): string {
  const clamped = Math.max(0, Math.min(4095, adc));
  return `${((clamped / 4095) * 3.3).toFixed(2)}V`;
}

export function computeGpioStates(device: DeviceState): GpioPinState[] {
  const gasAdc = gasPpmToAdc(device.gas);
  const ldrAdc = lightPctToAdc(device.light);

  return [
    {
      pin: 'GPIO15',
      partId: 'dht22',
      component: 'DHT22 Data',
      mode: 'INPUT',
      level: `${device.temp.toFixed(1)}°C / ${device.hum}%`,
      active: true,
      wireColor: '#2563eb',
    },
    {
      pin: 'GPIO34',
      partId: 'mq2',
      component: 'MQ-2 Gas AO',
      mode: 'ADC',
      level: `${gasAdc} (${adcToVoltage(gasAdc)})`,
      active: device.gas >= GAS_ALARM_PPM,
      wireColor: '#9333ea',
    },
    {
      pin: 'GPIO35',
      partId: 'ldr',
      component: 'LDR Light AO',
      mode: 'ADC',
      level: `${ldrAdc} (${adcToVoltage(ldrAdc)})`,
      active: device.light >= 60,
      wireColor: '#0891b2',
    },
    {
      pin: 'GPIO13',
      partId: 'pir',
      component: 'HC-SR501 PIR',
      mode: 'INPUT',
      level: device.motion ? 'HIGH (3.3V)' : 'LOW (0.0V)',
      active: device.motion,
      wireColor: '#ea580c',
    },
    {
      pin: 'GPIO26',
      partId: 'relay',
      component: 'Relay Module IN',
      mode: 'OUTPUT',
      level: device.relay ? 'HIGH (ON)' : 'LOW (OFF)',
      active: device.relay,
      wireColor: '#16a34a',
    },
    {
      pin: 'GPIO27',
      partId: 'buzzer',
      component: 'Piezo Buzzer',
      mode: 'OUTPUT',
      level: device.alarmActive ? 'PWM 1800Hz' : 'LOW (0Hz)',
      active: device.alarmActive,
      wireColor: '#dc2626',
    },
    {
      pin: 'GPIO21 / 22',
      partId: 'lcd',
      component: 'LCD 16x2 I2C (0x27)',
      mode: 'I2C',
      level: 'SDA / SCL ACTIVE',
      active: true,
      wireColor: '#ca8a04',
    },
    {
      pin: 'GPIO2',
      partId: 'esp32',
      component: 'Onboard Status LED',
      mode: 'OUTPUT',
      level: device.relay ? 'HIGH (LED ON)' : 'LOW (LED OFF)',
      active: device.relay,
      wireColor: '#3b82f6',
    },
  ];
}

export function applyManualSensorPatch(
  state: DeviceState,
  patch: ManualSensorPatch,
  now = Date.now(),
): DeviceState {
  const temp =
    patch.temp !== undefined ? Number(Math.max(10, Math.min(45, patch.temp)).toFixed(1)) : state.temp;
  const hum =
    patch.hum !== undefined ? Math.round(Math.max(15, Math.min(95, patch.hum))) : state.hum;
  const gas =
    patch.gas !== undefined ? Math.round(Math.max(100, Math.min(800, patch.gas))) : state.gas;
  const light =
    patch.light !== undefined ? Math.round(Math.max(0, Math.min(100, patch.light))) : state.light;
  const motion = patch.motion !== undefined ? patch.motion : state.motion;

  let relay = state.relay;
  let relaySource = state.relaySource;
  if (state.thermostat.enabled) {
    const autoRelay = evaluateThermostat(temp, state.relay, state.thermostat);
    if (autoRelay !== state.relay) {
      relay = autoRelay;
      relaySource = 'thermostat';
    }
  }

  const hazardPresent = gas >= GAS_ALARM_PPM || (state.alarmArmed && motion);
  const alarmMuted = hazardPresent ? state.alarmMuted : false;
  const alarm = evaluateAlarm({
    gas,
    motion,
    alarmArmed: state.alarmArmed,
    alarmMuted,
  });

  const next: DeviceState = {
    ...state,
    temp,
    hum,
    gas,
    light,
    motion,
    relay,
    relaySource,
    alarmMuted,
    alarmActive: alarm.active,
    alarmReason: alarm.reason,
    lastUpdateTs: now,
  };

  const [lcdLine1, lcdLine2] = computeLcdLines(next);
  return { ...next, lcdLine1, lcdLine2 };
}
