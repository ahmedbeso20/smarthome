import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_BROKER_CONFIG,
  GAS_ALARM_PPM,
  applyProfile,
  buildTopics,
  computeLcdLines,
  createInitialDeviceState,
  evaluateAlarm,
  evaluateThermostat,
  exportHistoryToCsv,
  formatLcdLine,
  generateSafePrefix,
  parseTelemetryPayload,
  sanitizePrefix,
  stepSimulation,
} from './smartHomeEngine';
import { generateWokwiFiles } from './wokwiGenerator';

test('thermostat hysteresis obeys deadband and switches at thresholds', () => {
  const cfg = { enabled: true, targetTemp: 25.0, hysteresis: 1.0 };
  // Deadband is [24.5, 25.5]
  assert.equal(evaluateThermostat(25.2, false, cfg), false);
  assert.equal(evaluateThermostat(25.5, false, cfg), true);
  assert.equal(evaluateThermostat(24.8, true, cfg), true);
  assert.equal(evaluateThermostat(24.5, true, cfg), false);

  // Disabled thermostat preserves current state
  assert.equal(evaluateThermostat(35.0, false, { ...cfg, enabled: false }), false);
});

test('alarm evaluates gas spike, away motion, and mute correctly', () => {
  const safe = evaluateAlarm({ gas: 180, motion: false, alarmArmed: true, alarmMuted: false });
  assert.equal(safe.active, false);

  const gasTrigger = evaluateAlarm({
    gas: GAS_ALARM_PPM,
    motion: false,
    alarmArmed: false,
    alarmMuted: false,
  });
  assert.equal(gasTrigger.active, true);
  assert.ok(gasTrigger.reason.includes(String(GAS_ALARM_PPM)));

  const gasMuted = evaluateAlarm({
    gas: GAS_ALARM_PPM + 50,
    motion: false,
    alarmArmed: false,
    alarmMuted: true,
  });
  assert.equal(gasMuted.active, false);
  assert.ok(gasMuted.reason.length > 0);

  const motionTrigger = evaluateAlarm({
    gas: 160,
    motion: true,
    alarmArmed: true,
    alarmMuted: false,
  });
  assert.equal(motionTrigger.active, true);
});

test('16x2 LCD formatter pads/truncates to exact 16 ASCII characters', () => {
  const line = formatLcdLine('SMART HOME ESP32 EXTRA LONG');
  assert.equal(line.length, 16);
  assert.equal(line, 'SMART HOME ESP32');

  const padded = formatLcdLine('HELLO');
  assert.equal(padded.length, 16);
  assert.equal(padded, 'HELLO           ');

  const state = createInitialDeviceState(1000);
  const [l1, l2] = computeLcdLines(state);
  assert.equal(l1.length, 16);
  assert.equal(l2.length, 16);
  assert.ok(l1.startsWith('T:24.8C'));
});

test('applyProfile updates thermostat, alarm arming, and relay cleanly', () => {
  const initial = createInitialDeviceState(1000);
  const away = applyProfile(initial, 'away');
  assert.equal(away.profile, 'away');
  assert.equal(away.alarmArmed, true);
  assert.equal(away.thermostat.enabled, false);
  assert.equal(away.relay, false);

  const night = applyProfile(away, 'night');
  assert.equal(night.profile, 'night');
  assert.equal(night.thermostat.enabled, true);
  assert.equal(night.thermostat.targetTemp, 22.5);
  assert.equal(night.alarmArmed, true);
});

test('stepSimulation handles gas spike injection and telemetry parser updates state', () => {
  const initial = createInitialDeviceState(1000);
  const spiked = stepSimulation(initial, 3000, { gasSpike: true }, () => 0.5);
  assert.equal(spiked.gas, 640);
  assert.equal(spiked.alarmActive, true);
  assert.ok(spiked.lcdLine1.includes('ALARM'));

  const parsed = parseTelemetryPayload(
    initial,
    JSON.stringify({
      temp: 27.3,
      hum: 55,
      gas: 210,
      light: 80,
      motion: true,
      relay: true,
      alarm: false,
      profile: 'eco',
      uptime: 999,
      rssi: -61,
      lcd1: 'CUSTOM FROM MCU',
      lcd2: 'LINE TWO OK',
    }),
    5000,
  );
  assert.ok(parsed);
  assert.equal(parsed.temp, 27.3);
  assert.equal(parsed.hum, 55);
  assert.equal(parsed.relay, true);
  assert.equal(parsed.profile, 'eco');
  assert.equal(parsed.lcdLine1, 'CUSTOM FROM MCU ');
  assert.equal(parsed.lcdLine2, 'LINE TWO OK     ');
});

test('prefix sanitization, topic generation, CSV export, and 6 Wokwi files sync', () => {
  assert.equal(sanitizePrefix(' /my home/prefix! '), 'my-home-prefix-');
  const generated = generateSafePrefix(() => 0.1);
  assert.ok(generated.startsWith('shd-'));
  assert.equal(generated.length, 12);

  const topics = buildTopics('shd-demo42');
  assert.equal(topics.telemetry, 'shd-demo42/room1/telemetry');
  assert.equal(topics.relaySet, 'shd-demo42/room1/relay/set');

  const files = generateWokwiFiles({
    ...DEFAULT_BROKER_CONFIG,
    prefix: 'shd-custom99',
    tcpHost: 'broker.emqx.io',
    tcpPort: 1883,
  });
  assert.equal(files.length, 6);
  const configFile = files.find((f) => f.filename === 'config.h');
  assert.ok(configFile);
  assert.ok(configFile.content.includes('#define MQTT_PREFIX      "shd-custom99"'));
  assert.ok(configFile.content.includes('#define MQTT_BROKER_HOST "broker.emqx.io"'));

  const diagramFile = files.find((f) => f.filename === 'diagram.json');
  assert.ok(diagramFile);
  const parsedDiagram = JSON.parse(diagramFile.content) as { parts: unknown[]; connections: unknown[] };
  assert.ok(parsedDiagram.parts.length >= 7);
  assert.ok(parsedDiagram.connections.length >= 15);

  const csv = exportHistoryToCsv([
    { ts: 0, temp: 24.5, hum: 50, gas: 160, light: 70, motion: false, relay: true, alarmActive: false },
  ]);
  assert.ok(csv.includes('24.5,50,160,70,0,ON,0'));
});
