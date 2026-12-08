export type OperatingMode = 'sim' | 'live';

export type NavTab = 'dashboard' | 'hardware' | 'logs' | 'settings' | 'wokwi';

export type ProfileId = 'home' | 'away' | 'night' | 'eco';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export type TransportPreference = 'auto' | 'direct-wss' | 'vite-proxy' | 'http-bridge';

export type BrokerPresetId = 'mosquitto' | 'emqx' | 'hivemq' | 'custom';

export type LcdMode = 'telemetry' | 'status' | 'custom';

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

export interface TelemetryPoint {
  ts: number;
  temp: number;
  hum: number;
  gas: number;
  light: number;
  motion: boolean;
  relay: boolean;
  alarmActive: boolean;
}

export interface DeviceState {
  deviceOnline: boolean;
  temp: number;
  hum: number;
  gas: number;
  light: number;
  motion: boolean;
  relay: boolean;
  relaySource: 'manual' | 'thermostat' | 'profile';
  alarmArmed: boolean;
  alarmActive: boolean;
  alarmMuted: boolean;
  alarmReason: string;
  profile: ProfileId;
  thermostat: ThermostatConfig;
  uptimeSec: number;
  rssi: number;
  lastUpdateTs: number;
  lcdMode: LcdMode;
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
