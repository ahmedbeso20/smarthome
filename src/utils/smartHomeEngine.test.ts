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
  processFirmwareMqttCommand,
  processKeypadKey,
  processRfidTap,
  sanitizePrefix,
  stepSimulation,
} from './smartHomeEngine';
import { generateWokwiFiles } from './wokwiGenerator';

test('thermostat hysteresis obeys deadband and switches at thresholds', () => {
  const cfg = { enabled: true, targetTemp: 25.0, hysteresis: 1.0 };
  assert.equal(evaluateThermostat(25.2, false, cfg), false);
  assert.equal(evaluateThermostat(25.5, false, cfg), true);
  assert.equal(evaluateThermostat(24.8, true, cfg), true);
  assert.equal(evaluateThermostat(24.5, true, cfg), false);
  assert.equal(evaluateThermostat(35.0, false, { ...cfg, enabled: false }), false);
});

test('alarm evaluates gas spike, water leak, away motion, proximity, and mute correctly', () => {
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

  const waterTrigger = evaluateAlarm({
    gas: 160,
    motion: false,
    alarmArmed: false,
    alarmMuted: false,
    waterLevel: 72,
  });
  assert.equal(waterTrigger.active, true);
  assert.ok(waterTrigger.reason.includes('72'));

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

test('16x2 LCD formatter pads/truncates to exact 16 ASCII characters across modes', () => {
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

  const [s1, s2] = computeLcdLines({ ...state, lcdMode: 'security' });
  assert.equal(s1.length, 16);
  assert.equal(s2.length, 16);
  assert.ok(s1.includes('DOOR:LOCK'));
});

test('applyProfile updates thermostat, alarm arming, door lock, RGB, and relay cleanly', () => {
  const initial = { ...createInitialDeviceState(1000), doorOpen: true, servoAngle: 90 };
  const away = applyProfile(initial, 'away');
  assert.equal(away.profile, 'away');
  assert.equal(away.alarmArmed, true);
  assert.equal(away.thermostat.enabled, false);
  assert.equal(away.relay, false);
  assert.equal(away.doorOpen, false);
  assert.equal(away.servoAngle, 0);

  const night = applyProfile(away, 'night');
  assert.equal(night.profile, 'night');
  assert.equal(night.thermostat.enabled, true);
  assert.equal(night.thermostat.targetTemp, 22.5);
  assert.equal(night.alarmArmed, true);
  assert.equal(night.rgbLight.on, true);
});

test('keypad PIN and RFID access control unlock door or trigger lockout alarm', () => {
  let state = createInitialDeviceState(1000);
  for (const ch of ['1', '2', '3', '4']) {
    state = processKeypadKey(state, ch, 1100).nextState;
  }
  const okRes = processKeypadKey(state, '#', 1200);
  assert.equal(okRes.event, 'granted');
  assert.equal(okRes.nextState.doorOpen, true);
  assert.equal(okRes.nextState.servoAngle, 90);

  // 3 wrong PIN attempts trigger lockout alarm
  let locked = createInitialDeviceState(2000);
  for (let i = 0; i < 3; i += 1) {
    locked = processKeypadKey(locked, '9', 2100 + i).nextState;
    locked = processKeypadKey(locked, '#', 2200 + i).nextState;
  }
  assert.equal(locked.failedPinAttempts, 3);
  assert.equal(locked.alarmActive, true);

  // Authorized RFID card unlocks door & clears alarm
  const rfidOk = processRfidTap(locked, 'A4:7F:21:9C', true, 2500);
  assert.equal(rfidOk.granted, true);
  assert.equal(rfidOk.nextState.doorOpen, true);
  assert.equal(rfidOk.nextState.alarmActive, false);
});

test('stepSimulation handles gas spike, water leak, and unified MQTT firmware command handler', () => {
  const initial = createInitialDeviceState(1000);
  const spiked = stepSimulation(initial, 3000, { gasSpike: true }, () => 0.5);
  assert.equal(spiked.gas, 640);
  assert.equal(spiked.alarmActive, true);
  assert.equal(spiked.fanSpeed, 100);
  assert.ok(spiked.lcdLine1.includes('ALARM'));

  const wet = stepSimulation(initial, 4000, { waterLeak: true }, () => 0.5);
  assert.equal(wet.waterLevel, 85);
  assert.equal(wet.waterValveClosed, true);
  assert.equal(wet.alarmActive, true);

  // Firmware MQTT router executes door, fan, valve, rgb commands
  const topics = buildTopics('shd-sim');
  const doorCmd = processFirmwareMqttCommand(initial, topics, topics.doorSet, 'OPEN', 5000);
  assert.equal(doorCmd.handled, true);
  assert.equal(doorCmd.nextState.doorOpen, true);

  const fanCmd = processFirmwareMqttCommand(doorCmd.nextState, topics, topics.fanSet, '75', 5100);
  assert.equal(fanCmd.handled, true);
  assert.equal(fanCmd.nextState.fanSpeed, 75);

  const parsed = parseTelemetryPayload(
    initial,
    JSON.stringify({
      temp: 27.3,
      hum: 55,
      gas: 210,
      light: 80,
      water: 12,
      dist: 95,
      motion: true,
      relay: true,
      door: true,
      servo: 90,
      fan: 60,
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
  assert.equal(parsed.doorOpen, true);
  assert.equal(parsed.fanSpeed, 60);
  assert.equal(parsed.distanceCm, 95);
  assert.equal(parsed.profile, 'eco');
  assert.equal(parsed.lcdLine1, 'CUSTOM FROM MCU ');
  assert.equal(parsed.lcdLine2, 'LINE TWO OK     ');
});

test('prefix sanitization, topic generation, CSV export, and 6 complete Wokwi files sync', () => {
  assert.equal(sanitizePrefix(' /my home/prefix! '), 'my-home-prefix-');
  const generated = generateSafePrefix(() => 0.1);
  assert.ok(generated.startsWith('shd-'));
  assert.equal(generated.length, 12);

  const topics = buildTopics('shd-demo42');
  assert.equal(topics.telemetry, 'shd-demo42/room1/telemetry');
  assert.equal(topics.relaySet, 'shd-demo42/room1/relay/set');
  assert.equal(topics.doorSet, 'shd-demo42/room1/door/set');
  assert.equal(topics.fanSet, 'shd-demo42/room1/fan/set');
  assert.equal(topics.valveSet, 'shd-demo42/room1/valve/set');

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
  assert.ok(configFile.content.includes('#define PIN_SERVO_DOOR   18'));
  assert.ok(configFile.content.includes('#define PIN_FAN_PWM      25'));

  const diagramFile = files.find((f) => f.filename === 'diagram.json');
  assert.ok(diagramFile);
  const parsedDiagram = JSON.parse(diagramFile.content) as { parts: unknown[]; connections: unknown[] };
  assert.ok(parsedDiagram.parts.length >= 13);
  assert.ok(parsedDiagram.connections.length >= 35);

  const csv = exportHistoryToCsv([
    { ts: 0, temp: 24.5, hum: 50, gas: 160, light: 70, motion: false, relay: true, alarmActive: false, fanSpeed: 40, waterLevel: 5, distanceCm: 120, powerWatts: 1200 },
  ]);
  assert.ok(csv.includes('24.5,50,160,70,0,ON,0,40,5,120,1200'));
});
