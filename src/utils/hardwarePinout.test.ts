import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTopics, createInitialDeviceState } from './smartHomeEngine';
import {
  adcToVoltage,
  applyManualSensorPatch,
  computeGpioStates,
  computePowerBudget,
  distanceToEchoUs,
  executeSerialCommand,
  fanPctToRpm,
  gasPpmToAdc,
  lightPctToAdc,
  servoAngleToPulseUs,
  waterPctToAdc,
} from './hardwarePinout';

test('12-bit ADC, ultrasonic echo, servo pulse, and RPM conversions match ESP32 specs', () => {
  assert.equal(gasPpmToAdc(100), 0);
  assert.equal(gasPpmToAdc(800), 4095);
  assert.equal(lightPctToAdc(0), 0);
  assert.equal(lightPctToAdc(100), 4095);
  assert.equal(waterPctToAdc(0), 0);
  assert.equal(waterPctToAdc(100), 4095);
  assert.equal(adcToVoltage(0), '0.00V');
  assert.equal(adcToVoltage(4095), '3.30V');

  assert.equal(distanceToEchoUs(100), 5820);
  assert.equal(servoAngleToPulseUs(0), 500);
  assert.equal(servoAngleToPulseUs(90), 1500);
  assert.equal(servoAngleToPulseUs(180), 2500);
  assert.equal(fanPctToRpm(0), 0);
  assert.equal(fanPctToRpm(100), 2400);
});

test('applyManualSensorPatch triggers thermostat relay, gas auto-fan, LDR auto-RGB, and water auto-valve', () => {
  const base = createInitialDeviceState(1000);
  const hot = applyManualSensorPatch(base, { temp: 30.5 }, 2000);
  assert.equal(hot.temp, 30.5);
  assert.equal(hot.relay, true);
  assert.equal(hot.relaySource, 'thermostat');

  const gassy = applyManualSensorPatch(hot, { gas: 620 }, 3000);
  assert.equal(gassy.gas, 620);
  assert.equal(gassy.alarmActive, true);
  assert.equal(gassy.fanSpeed, 100);
  assert.ok(gassy.lcdLine1.includes('ALARM'));

  const cleared = applyManualSensorPatch(gassy, { gas: 160 }, 4000);
  assert.equal(cleared.alarmActive, false);

  // Dark room automatically enables RGB LED when autoByLdr is true
  const dark = applyManualSensorPatch(cleared, { light: 12 }, 5000);
  assert.equal(dark.rgbLight.on, true);
  assert.ok(dark.rgbLight.brightness >= 60);

  // Water leak >= 60% automatically closes water shutoff valve (GPIO14) and sounds alarm
  const wet = applyManualSensorPatch(dark, { waterLevel: 82 }, 6000);
  assert.equal(wet.waterValveClosed, true);
  assert.equal(wet.valveSource, 'water-safety');
  assert.equal(wet.alarmActive, true);
  assert.ok(wet.lcdLine2.includes('WATER'));
});

test('computeGpioStates reports all 15 wired hardware channels accurately', () => {
  const base = createInitialDeviceState(1000);
  const active = applyManualSensorPatch(
    { ...base, doorOpen: true, servoAngle: 90 },
    { gas: 550, motion: true, temp: 29.0, waterLevel: 75, distanceCm: 25 },
    2000,
  );
  const pins = computeGpioStates(active);
  assert.equal(pins.length, 15);

  const relayPin = pins.find((p) => p.pin === 'GPIO26');
  const valvePin = pins.find((p) => p.pin === 'GPIO14');
  const buzzerPin = pins.find((p) => p.pin === 'GPIO27');
  const pirPin = pins.find((p) => p.pin === 'GPIO13');
  const servoPin = pins.find((p) => p.pin === 'GPIO18');
  const fanPin = pins.find((p) => p.pin === 'GPIO25');
  assert.equal(relayPin?.active, true);
  assert.equal(valvePin?.active, true);
  assert.equal(buzzerPin?.active, true);
  assert.equal(buzzerPin?.level, 'PWM 1800Hz');
  assert.equal(pirPin?.level, 'HIGH (3.3V)');
  assert.equal(servoPin?.active, true);
  assert.equal(fanPin?.active, true);
});

test('computePowerBudget reflects powered-on vs powered-off electrical draw', () => {
  const onState = createInitialDeviceState(1000);
  const onBudget = computePowerBudget({ ...onState, relay: true, fanSpeed: 100 });
  assert.ok(onBudget.totalDcMa > 300);
  assert.ok(onBudget.acLoadWatts > 1200);

  const offBudget = computePowerBudget({ ...onState, powerOn: false });
  assert.equal(offBudget.totalDcMa, 0);
  assert.equal(offBudget.acLoadWatts, 0);
});

test('executeSerialCommand controls door, fan, rgb, valve, and reports i2cscan', () => {
  const topics = buildTopics('shd-cli');
  const base = createInitialDeviceState(1000);

  const scan = executeSerialCommand('i2cscan', base, topics, 1100);
  assert.ok(scan.output.some((l) => l.text.includes('0x27')));
  assert.ok(scan.output.some((l) => l.text.includes('0x20')));

  const doorRes = executeSerialCommand('door open', base, topics, 1200);
  assert.equal(doorRes.nextState.doorOpen, true);
  assert.equal(doorRes.nextState.servoAngle, 90);
  assert.equal(doorRes.mqttEvent?.topic, topics.doorSet);

  const fanRes = executeSerialCommand('fan 80', doorRes.nextState, topics, 1300);
  assert.equal(fanRes.nextState.fanSpeed, 80);
  assert.equal(fanRes.nextState.fanAuto, false);

  const rgbRes = executeSerialCommand('led 120 200 255', fanRes.nextState, topics, 1400);
  assert.equal(rgbRes.nextState.rgbLight.on, true);
  assert.equal(rgbRes.nextState.rgbLight.r, 120);
  assert.equal(rgbRes.nextState.rgbLight.g, 200);
  assert.equal(rgbRes.nextState.rgbLight.b, 255);
});
