export type OperatingMode = 'sim' | 'live';

export type NavTab = 'dashboard' | 'hardware' | 'logs' | 'settings' | 'wokwi';

export type ProfileId = 'home' | 'away' | 'night' | 'eco';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export type TransportPreference = 'auto' | 'direct-wss' | 'vite-proxy' | 'http-bridge';

export type BrokerPresetId = 'mosquitto' | 'emqx' | 'hivemq' | 'custom';

export type LcdMode = 'telemetry' | 'status' | 'security' | 'custom';

export type HardwarePartId =
  | 'esp32'
  | 'lcd'
  | 'dht22'
  | 'mq2'
  | 'ldr'
  | 'pir'
  | 'ultrasonic'
  | 'water'
  | 'relay'
  | 'valve'
  | 'servo'
  | 'fan'
  | 'rgb'
  | 'buzzer'
  | 'keypad';

export interface BrokerConfig {
  preset: BrokerPresetId;
  wsUrl: string;
  tcpHost: string;
  tcpPort: number;
  proxyPath: string;
  prefix: string;
  username: string;
  password: string;
  transport: TransportPreference;
}

export interface ThermostatConfig {
  enabled: boolean;
  targetTemp: number;
  hysteresis: number;
}

export interface RgbLightState {
  on: boolean;
  r: number;
  g: number;
  b: number;
  brightness: number; // 0..100
  autoByLdr: boolean;
}

export interface TelemetryPoint {
  ts: number;
  temp: number;
  hum: number;
  gas: number;
  light: number;
  motion: boolean;
  relay: boolean;
  alarmActive: boolean;
  fanSpeed?: number;
  waterLevel?: number;
  distanceCm?: number;
  powerWatts?: number;
}

export interface DeviceState {
  powerOn: boolean;
  booting: boolean;
  deviceOnline: boolean;
  temp: number;
  hum: number;
  gas: number;
  light: number;
  motion: boolean;
  pirHoldTicks: number;
  distanceCm: number;
  waterLevel: number;
  relay: boolean;
  relaySource: 'manual' | 'thermostat' | 'profile';
  waterValveClosed: boolean;
  valveSource: 'manual' | 'water-safety' | 'profile';
  doorOpen: boolean;
  servoAngle: number; // 0 = locked, 90 = open (0..180)
  fanSpeed: number; // 0..100 PWM %
  fanAuto: boolean;
  rgbLight: RgbLightState;
  keypadBuffer: string;
  accessPin: string;
  failedPinAttempts: number;
  lastAccessStatus: 'idle' | 'granted' | 'denied';
  lastAccessLabel: string;
  alarmArmed: boolean;
  alarmActive: boolean;
  alarmMuted: boolean;
  alarmReason: string;
  profile: ProfileId;
  thermostat: ThermostatConfig;
  uptimeSec: number;
  rssi: number;
  freeHeapKb: number;
  energyWh: number;
  lastUpdateTs: number;
  lcdMode: LcdMode;
  lcdBacklight: boolean;
  lcdContrast: number; // 0..100
  lcdCustomLine1: string;
  lcdCustomLine2: string;
  lcdLine1: string;
  lcdLine2: string;
}

export type LogCategory = 'telemetry' | 'command' | 'alert' | 'system';

export interface MqttLogEntry {
  id: string;
  ts: number;
  direction: 'rx' | 'tx' | 'sys';
  category: LogCategory;
  topic: string;
  payload: string;
  retain?: boolean;
}

export interface SerialLine {
  id: string;
  ts: number;
  text: string;
  tone?: 'normal' | 'boot' | 'warn' | 'cmd';
}

export interface BrokerPreset {
  id: BrokerPresetId;
  label: string;
  wsUrl: string;
  tcpHost: string;
  tcpPort: number;
  proxyPath: string;
  note: string;
}

export interface WokwiFile {
  filename: string;
  language: 'cpp' | 'json' | 'text';
  description: string;
  content: string;
}
