import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialDeviceState } from './smartHomeEngine';
import {
  adcToVoltage,
  applyManualSensorPatch,
  computeGpioStates,
  gasPpmToAdc,
  lightPctToAdc,
} from './hardwarePinout';

test('12-bit ADC and voltage conversions match ESP32 3.3V range', () => {
  assert.equal(gasPpmToAdc(100), 0);
  assert.equal(gasPpmToAdc(800), 4095);
  assert.equal(lightPctToAdc(0), 0);
  assert.equal(lightPctToAdc(100), 4095);
  assert.equal(adcToVoltage(0), '0.00V');
  assert.equal(adcToVoltage(4095), '3.30V');
});

test('applyManualSensorPatch triggers thermostat relay and gas alarm immediately', () => {
  const base = createInitialDeviceState(1000);
  const hot = applyManualSensorPatch(base, { temp: 30.5 }, 2000);
  assert.equal(hot.temp, 30.5);
  assert.equal(hot.relay, true);
  assert.equal(hot.relaySource, 'thermostat');

  const gassy = applyManualSensorPatch(hot, { gas: 620 }, 3000);
  assert.equal(gassy.gas, 620);
  assert.equal(gassy.alarmActive, true);
  assert.ok(gassy.lcdLine1.includes('ALARM'));

  const cleared = applyManualSensorPatch(gassy, { gas: 160 }, 4000);
  assert.equal(cleared.alarmActive, false);
});

test('computeGpioStates reports active pins accurately', () => {
  const base = createInitialDeviceState(1000);
  const active = applyManualSensorPatch(base, { gas: 550, motion: true, temp: 29.0 }, 2000);
  const pins = computeGpioStates(active);
  assert.equal(pins.length, 8);

  const relayPin = pins.find((p) => p.pin === 'GPIO26');
  const buzzerPin = pins.find((p) => p.pin === 'GPIO27');
  const pirPin = pins.find((p) => p.pin === 'GPIO13');
  assert.equal(relayPin?.active, true);
  assert.equal(buzzerPin?.active, true);
  assert.equal(buzzerPin?.level, 'PWM 1800Hz');
  assert.equal(pirPin?.level, 'HIGH (3.3V)');
});
