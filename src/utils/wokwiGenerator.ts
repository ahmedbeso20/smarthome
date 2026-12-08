import type { BrokerConfig, WokwiFile } from '../types/smartHome';
import { sanitizePrefix } from './smartHomeEngine';

function escapeCString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

export function generateWokwiFiles(config: BrokerConfig): WokwiFile[] {
  const prefix = sanitizePrefix(config.prefix);
  const host = escapeCString(config.tcpHost || 'test.mosquitto.org');
  const port = Number.isFinite(config.tcpPort) ? config.tcpPort : 1883;
  const user = escapeCString(config.username || '');
  const pass = escapeCString(config.password || '');

  const configH = `#pragma once

// ============================================================
// Smart Home Dashboard — Full ESP32 Wokwi Hardware Config
// Auto-synced with your active MQTT broker and prefix settings
// ============================================================

#define WIFI_SSID        "Wokwi-GUEST"
#define WIFI_PASSWORD    ""

#define MQTT_BROKER_HOST "${host}"
#define MQTT_BROKER_PORT ${port}
#define MQTT_USERNAME    "${user}"
#define MQTT_PASSWORD    "${pass}"

// Unique prefix to isolate your device on a public MQTT broker
#define MQTT_PREFIX      "${escapeCString(prefix)}"
#define DEVICE_ROOM      "room1"

// GPIO Pinout (All ADC sensors use ADC1 so WiFi remains stable)
#define PIN_DHT          15
#define PIN_GAS_AO       34
#define PIN_LDR_AO       35
#define PIN_WATER_AO     36
#define PIN_PIR          13
#define PIN_US_TRIG      32
#define PIN_US_ECHO      33

// Actuators & Outputs
#define PIN_RELAY_AC     26
#define PIN_RELAY_VALVE  14
#define PIN_BUZZER       27
#define PIN_SERVO_DOOR   18
#define PIN_FAN_PWM      25
#define PIN_RGB_R        16
#define PIN_RGB_G        17
#define PIN_RGB_B        19
#define PIN_STATUS_LED   2

// I2C Bus (LCD 16x2 @ 0x27 + Keypad/RFID Bridge @ 0x20)
#define PIN_I2C_SDA      21
#define PIN_I2C_SCL      22

// Alert thresholds and telemetry cadence
#define GAS_ALARM_PPM         450
#define GAS_WARNING_PPM       320
#define WATER_ALARM_PCT       60
#define LDR_NIGHT_THRESHOLD   35
#define TELEMETRY_INTERVAL_MS 2000
`;

  const topicsH = `#pragma once
#include "config.h"

#define TOPIC_BASE           MQTT_PREFIX "/" DEVICE_ROOM
#define TOPIC_TELEMETRY      TOPIC_BASE "/telemetry"
#define TOPIC_STATUS         TOPIC_BASE "/status"
#define TOPIC_RELAY_STATE    TOPIC_BASE "/relay/state"
#define TOPIC_VALVE_STATE    TOPIC_BASE "/valve/state"
#define TOPIC_DOOR_STATE     TOPIC_BASE "/door/state"
#define TOPIC_FAN_STATE      TOPIC_BASE "/fan/state"
#define TOPIC_RGB_STATE      TOPIC_BASE "/rgb/state"

#define TOPIC_RELAY_SET      TOPIC_BASE "/relay/set"
#define TOPIC_VALVE_SET      TOPIC_BASE "/valve/set"
#define TOPIC_DOOR_SET       TOPIC_BASE "/door/set"
#define TOPIC_FAN_SET        TOPIC_BASE "/fan/set"
#define TOPIC_RGB_SET        TOPIC_BASE "/rgb/set"
#define TOPIC_ALARM_SET      TOPIC_BASE "/alarm/set"
#define TOPIC_PROFILE_SET    TOPIC_BASE "/profile/set"
#define TOPIC_THERMOSTAT_SET TOPIC_BASE "/thermostat/set"
#define TOPIC_LCD_SET        TOPIC_BASE "/lcd/set"
`;

  const lcdUiH = `#pragma once
#include <Arduino.h>
#include <LiquidCrystal_I2C.h>

inline String lcdPad16(const String& src) {
  String out = src;
  if (out.length() > 16) out = out.substring(0, 16);
  while (out.length() < 16) out += ' ';
  return out;
}

inline void lcdRenderLines(
  LiquidCrystal_I2C& lcd,
  const String& line1,
  const String& line2
) {
  lcd.setCursor(0, 0);
  lcd.print(lcdPad16(line1));
  lcd.setCursor(0, 1);
  lcd.print(lcdPad16(line2));
}

inline void lcdFormatTelemetry(
  float temp,
  float hum,
  int gasPpm,
  int waterPct,
  bool relayOn,
  bool motion,
  bool alarmActive,
  String& outLine1,
  String& outLine2
) {
  if (alarmActive) {
    outLine1 = lcdPad16("!! ALARM ACTIVE");
    if (gasPpm >= GAS_ALARM_PPM) {
      outLine2 = lcdPad16("GAS " + String(gasPpm) + "ppm!");
    } else if (waterPct >= WATER_ALARM_PCT) {
      outLine2 = lcdPad16("WATER LEAK " + String(waterPct) + "%!");
    } else {
      outLine2 = lcdPad16("MOTION ALERT!");
    }
    return;
  }
  char b1[24];
  char b2[24];
  snprintf(b1, sizeof(b1), "T:%4.1fC H:%2d%%", temp, (int)round(hum));
  snprintf(b2, sizeof(b2), "G:%3d R:%s %c", gasPpm, relayOn ? "ON " : "OFF", motion ? 'M' : '-');
  outLine1 = lcdPad16(String(b1));
  outLine2 = lcdPad16(String(b2));
}
`;

  const sketchIno = `#include <WiFi.h>
#include <PubSubClient.h>
#include <DHT.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <ArduinoJson.h>
#include <ESP32Servo.h>

#include "config.h"
#include "topics.h"
#include "lcd_ui.h"

#define DHTTYPE DHT22

WiFiClient wifiClient;
PubSubClient mqtt(wifiClient);
DHT dht(PIN_DHT, DHTTYPE);
LiquidCrystal_I2C lcd(0x27, 16, 2);
Servo doorServo;

bool relayState = false;
bool valveClosed = false;
bool doorOpen = false;
int servoAngle = 0;

int fanSpeed = 0;
bool fanAuto = true;

bool rgbOn = false;
bool rgbAutoLdr = true;
int rgbR = 255, rgbG = 204, rgbB = 128;
int rgbBrightness = 75;

bool thermostatEnabled = true;
float targetTemp = 24.5f;
float hysteresis = 1.0f;

bool alarmArmed = false;
bool alarmActive = false;
bool alarmMuted = false;
String activeProfile = "home";

bool customLcdActive = false;
bool lcdBacklightOn = true;
String customLine1 = "SMART HOME ESP32";
String customLine2 = "WOKWI MQTT READY";

unsigned long lastTelemetryMs = 0;

void applyRelay(bool on, bool publishState = true) {
  relayState = on;
  digitalWrite(PIN_RELAY_AC, on ? HIGH : LOW);
  digitalWrite(PIN_STATUS_LED, on ? HIGH : LOW);
  if (publishState && mqtt.connected()) {
    mqtt.publish(TOPIC_RELAY_STATE, on ? "ON" : "OFF", true);
  }
}

void applyValve(bool closed, bool publishState = true) {
  valveClosed = closed;
  digitalWrite(PIN_RELAY_VALVE, closed ? HIGH : LOW);
  if (publishState && mqtt.connected()) {
    mqtt.publish(TOPIC_VALVE_STATE, closed ? "CLOSED" : "OPEN", true);
  }
}

void applyDoor(int angle, bool publishState = true) {
  servoAngle = constrain(angle, 0, 180);
  doorOpen = servoAngle >= 45;
  doorServo.write(servoAngle);
  if (publishState && mqtt.connected()) {
    mqtt.publish(TOPIC_DOOR_STATE, doorOpen ? "OPEN" : "LOCKED", true);
  }
}

void applyFan(int pct, bool publishState = true) {
  fanSpeed = constrain(pct, 0, 100);
  analogWrite(PIN_FAN_PWM, map(fanSpeed, 0, 100, 0, 255));
  if (publishState && mqtt.connected()) {
    mqtt.publish(TOPIC_FAN_STATE, String(fanSpeed).c_str(), true);
  }
}

void applyRgb(bool publishState = true) {
  float scale = rgbOn ? (rgbBrightness / 100.0f) : 0.0f;
  analogWrite(PIN_RGB_R, (int)(rgbR * scale));
  analogWrite(PIN_RGB_G, (int)(rgbG * scale));
  analogWrite(PIN_RGB_B, (int)(rgbB * scale));
  if (publishState && mqtt.connected()) {
    JsonDocument doc;
    doc["on"] = rgbOn;
    doc["r"] = rgbR;
    doc["g"] = rgbG;
    doc["b"] = rgbB;
    doc["brightness"] = rgbBrightness;
    doc["autoByLdr"] = rgbAutoLdr;
    char buf[128];
    serializeJson(doc, buf, sizeof(buf));
    mqtt.publish(TOPIC_RGB_STATE, buf, true);
  }
}

int readUltrasonicCm() {
  digitalWrite(PIN_US_TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(PIN_US_TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(PIN_US_TRIG, LOW);
  long duration = pulseIn(PIN_US_ECHO, HIGH, 26000);
  if (duration <= 0) return 150;
  return constrain((int)(duration / 58.2f), 2, 400);
}

void applyProfile(const String& p) {
  activeProfile = p;
  if (p == "home") {
    thermostatEnabled = true;
    targetTemp = 24.5f;
    hysteresis = 1.0f;
    alarmArmed = false;
    rgbAutoLdr = true;
  } else if (p == "away") {
    thermostatEnabled = false;
    targetTemp = 29.0f;
    alarmArmed = true;
    applyRelay(false);
    applyDoor(0);
    rgbOn = false;
    rgbAutoLdr = false;
    applyRgb();
  } else if (p == "night") {
    thermostatEnabled = true;
    targetTemp = 22.5f;
    hysteresis = 0.8f;
    alarmArmed = true;
    applyDoor(0);
    rgbOn = true; rgbR = 96; rgbG = 165; rgbB = 250; rgbBrightness = 25; rgbAutoLdr = false;
    applyRgb();
  } else if (p == "eco") {
    thermostatEnabled = true;
    targetTemp = 27.0f;
    hysteresis = 1.5f;
    alarmArmed = false;
    rgbBrightness = 45;
    rgbAutoLdr = true;
    applyRgb();
  }
}

void onMqttMessage(char* topic, byte* payload, unsigned int length) {
  String t(topic);
  String msg;
  msg.reserve(length);
  for (unsigned int i = 0; i < length; i++) msg += (char)payload[i];
  msg.trim();

  if (t == TOPIC_RELAY_SET) {
    thermostatEnabled = false;
    applyRelay(msg.equalsIgnoreCase("ON") || msg == "1");
  } else if (t == TOPIC_VALVE_SET) {
    applyValve(msg.equalsIgnoreCase("CLOSE") || msg.equalsIgnoreCase("CLOSED") || msg == "1");
  } else if (t == TOPIC_DOOR_SET) {
    if (msg.equalsIgnoreCase("OPEN") || msg.equalsIgnoreCase("UNLOCK")) applyDoor(90);
    else if (msg.equalsIgnoreCase("CLOSE") || msg.equalsIgnoreCase("LOCK")) applyDoor(0);
    else applyDoor(msg.toInt());
  } else if (t == TOPIC_FAN_SET) {
    if (msg.equalsIgnoreCase("AUTO")) {
      fanAuto = true;
    } else {
      fanAuto = false;
      applyFan(msg.toInt());
    }
  } else if (t == TOPIC_RGB_SET) {
    if (msg.equalsIgnoreCase("ON")) { rgbOn = true; rgbAutoLdr = false; applyRgb(); }
    else if (msg.equalsIgnoreCase("OFF")) { rgbOn = false; rgbAutoLdr = false; applyRgb(); }
    else if (msg.equalsIgnoreCase("AUTO")) { rgbAutoLdr = true; applyRgb(); }
    else {
      JsonDocument doc;
      if (deserializeJson(doc, msg) == DeserializationError::Ok) {
        if (doc["on"].is<bool>()) rgbOn = doc["on"];
        if (doc["r"].is<int>()) rgbR = doc["r"];
        if (doc["g"].is<int>()) rgbG = doc["g"];
        if (doc["b"].is<int>()) rgbB = doc["b"];
        if (doc["brightness"].is<int>()) rgbBrightness = doc["brightness"];
        if (doc["autoByLdr"].is<bool>()) rgbAutoLdr = doc["autoByLdr"];
        applyRgb();
      }
    }
  } else if (t == TOPIC_ALARM_SET) {
    if (msg.equalsIgnoreCase("MUTE")) {
      alarmMuted = true; alarmActive = false; noTone(PIN_BUZZER);
    } else if (msg.equalsIgnoreCase("ARM")) {
      alarmArmed = true; alarmMuted = false;
    } else if (msg.equalsIgnoreCase("DISARM") || msg.equalsIgnoreCase("OFF")) {
      alarmArmed = false; alarmActive = false; alarmMuted = false; noTone(PIN_BUZZER);
    } else if (msg.equalsIgnoreCase("TEST") || msg.equalsIgnoreCase("ON")) {
      alarmMuted = false; alarmActive = true;
    }
  } else if (t == TOPIC_PROFILE_SET) {
    msg.toLowerCase();
    applyProfile(msg);
  } else if (t == TOPIC_THERMOSTAT_SET) {
    JsonDocument doc;
    if (deserializeJson(doc, msg) == DeserializationError::Ok) {
      if (doc["enabled"].is<bool>()) thermostatEnabled = doc["enabled"];
      if (doc["targetTemp"].is<float>()) targetTemp = doc["targetTemp"];
      if (doc["hysteresis"].is<float>()) hysteresis = doc["hysteresis"];
    }
  } else if (t == TOPIC_LCD_SET) {
    JsonDocument doc;
    if (deserializeJson(doc, msg) == DeserializationError::Ok) {
      if (doc["backlight"].is<bool>()) {
        lcdBacklightOn = doc["backlight"];
        if (lcdBacklightOn) lcd.backlight(); else lcd.noBacklight();
      }
      String mode = doc["mode"] | "custom";
      if (mode == "telemetry") {
        customLcdActive = false;
      } else {
        customLcdActive = true;
        customLine1 = String((const char*)(doc["line1"] | ""));
        customLine2 = String((const char*)(doc["line2"] | ""));
        lcdRenderLines(lcd, customLine1, customLine2);
      }
    }
  }
}

void ensureWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  lcdRenderLines(lcd, "Connecting WiFi", WIFI_SSID);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD, 6);
  while (WiFi.status() != WL_CONNECTED) delay(250);
}

void ensureMqtt() {
  if (mqtt.connected()) return;
  String clientId = "esp32-shd-" + String((uint32_t)ESP.getEfuseMac(), HEX);
  bool ok = strlen(MQTT_USERNAME) > 0
    ? mqtt.connect(clientId.c_str(), MQTT_USERNAME, MQTT_PASSWORD, TOPIC_STATUS, 1, true, "offline")
    : mqtt.connect(clientId.c_str(), TOPIC_STATUS, 1, true, "offline");
  if (ok) {
    mqtt.publish(TOPIC_STATUS, "online", true);
    mqtt.publish(TOPIC_RELAY_STATE, relayState ? "ON" : "OFF", true);
    mqtt.publish(TOPIC_VALVE_STATE, valveClosed ? "CLOSED" : "OPEN", true);
    mqtt.publish(TOPIC_DOOR_STATE, doorOpen ? "OPEN" : "LOCKED", true);
    mqtt.publish(TOPIC_FAN_STATE, String(fanSpeed).c_str(), true);
    mqtt.subscribe(TOPIC_RELAY_SET, 1);
    mqtt.subscribe(TOPIC_VALVE_SET, 1);
    mqtt.subscribe(TOPIC_DOOR_SET, 1);
    mqtt.subscribe(TOPIC_FAN_SET, 1);
    mqtt.subscribe(TOPIC_RGB_SET, 1);
    mqtt.subscribe(TOPIC_ALARM_SET, 1);
    mqtt.subscribe(TOPIC_PROFILE_SET, 1);
    mqtt.subscribe(TOPIC_THERMOSTAT_SET, 1);
    mqtt.subscribe(TOPIC_LCD_SET, 1);
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_PIR, INPUT);
  pinMode(PIN_US_TRIG, OUTPUT);
  pinMode(PIN_US_ECHO, INPUT);
  pinMode(PIN_RELAY_AC, OUTPUT);
  pinMode(PIN_RELAY_VALVE, OUTPUT);
  pinMode(PIN_BUZZER, OUTPUT);
  pinMode(PIN_FAN_PWM, OUTPUT);
  pinMode(PIN_RGB_R, OUTPUT);
  pinMode(PIN_RGB_G, OUTPUT);
  pinMode(PIN_RGB_B, OUTPUT);
  pinMode(PIN_STATUS_LED, OUTPUT);

  doorServo.attach(PIN_SERVO_DOOR, 500, 2500);
  doorServo.write(0);

  Wire.begin(PIN_I2C_SDA, PIN_I2C_SCL);
  lcd.init();
  lcd.backlight();
  lcdRenderLines(lcd, "SMART HOME ESP32", "BOOTING...");

  dht.begin();
  mqtt.setServer(MQTT_BROKER_HOST, MQTT_BROKER_PORT);
  mqtt.setCallback(onMqttMessage);
  mqtt.setBufferSize(768);

  ensureWifi();
  ensureMqtt();
}

void loop() {
  ensureWifi();
  if (!mqtt.connected()) ensureMqtt();
  mqtt.loop();

  unsigned long now = millis();
  if (now - lastTelemetryMs < TELEMETRY_INTERVAL_MS) return;
  lastTelemetryMs = now;

  float temp = dht.readTemperature();
  float hum = dht.readHumidity();
  if (isnan(temp)) temp = 24.5f;
  if (isnan(hum)) hum = 48.0f;

  int gasPpm = map(analogRead(PIN_GAS_AO), 0, 4095, 100, 800);
  int lightPct = map(analogRead(PIN_LDR_AO), 0, 4095, 0, 100);
  int waterPct = map(analogRead(PIN_WATER_AO), 0, 4095, 0, 100);
  bool motion = digitalRead(PIN_PIR) == HIGH;
  int distCm = readUltrasonicCm();

  if (thermostatEnabled) {
    float halfBand = max(0.2f, hysteresis) / 2.0f;
    if (!relayState && temp >= targetTemp + halfBand) applyRelay(true);
    else if (relayState && temp <= targetTemp - halfBand) applyRelay(false);
  }

  if (waterPct >= WATER_ALARM_PCT && !valveClosed) {
    applyValve(true);
  }

  if (fanAuto) {
    int targetFan = fanSpeed;
    if (gasPpm >= GAS_ALARM_PPM) targetFan = 100;
    else if (gasPpm >= GAS_WARNING_PPM) targetFan = 70;
    else if (temp >= targetTemp + 3.0f) targetFan = 60;
    else if (gasPpm < 220 && temp <= targetTemp + 0.5f) targetFan = 0;
    if (targetFan != fanSpeed) applyFan(targetFan);
  }

  if (rgbAutoLdr) {
    bool shouldLight = lightPct <= LDR_NIGHT_THRESHOLD;
    if (shouldLight != rgbOn) {
      rgbOn = shouldLight;
      applyRgb();
    }
  }

  bool hazard = (gasPpm >= GAS_ALARM_PPM) || (waterPct >= WATER_ALARM_PCT) || (alarmArmed && (motion || distCm <= 30));
  if (!hazard) {
    alarmMuted = false;
    alarmActive = false;
  } else if (!alarmMuted) {
    alarmActive = true;
  }

  if (alarmActive) tone(PIN_BUZZER, 1800, 350);
  else noTone(PIN_BUZZER);

  String line1, line2;
  if (customLcdActive && !alarmActive) {
    line1 = lcdPad16(customLine1);
    line2 = lcdPad16(customLine2);
  } else {
    lcdFormatTelemetry(temp, hum, gasPpm, waterPct, relayState, motion, alarmActive, line1, line2);
  }
  lcdRenderLines(lcd, line1, line2);

  JsonDocument doc;
  doc["temp"] = round(temp * 10.0f) / 10.0f;
  doc["hum"] = (int)round(hum);
  doc["gas"] = gasPpm;
  doc["light"] = lightPct;
  doc["water"] = waterPct;
  doc["dist"] = distCm;
  doc["motion"] = motion;
  doc["relay"] = relayState;
  doc["valveClosed"] = valveClosed;
  doc["door"] = doorOpen;
  doc["servo"] = servoAngle;
  doc["fan"] = fanSpeed;
  doc["alarm"] = alarmActive;
  doc["profile"] = activeProfile;
  doc["uptime"] = now / 1000;
  doc["rssi"] = WiFi.RSSI();
  doc["heap"] = ESP.getFreeHeap() / 1024;
  doc["lcd1"] = line1;
  doc["lcd2"] = line2;

  char out[512];
  serializeJson(doc, out, sizeof(out));
  mqtt.publish(TOPIC_TELEMETRY, out);
}
`;

  const diagramJson = JSON.stringify(
    {
      version: 1,
      author: 'Smart Home Dashboard (Complete Hardware Lab)',
      editor: 'wokwi',
      parts: [
        { type: 'board-esp32-devkit-c-v4', id: 'esp', top: 0, left: 0, attrs: {} },
        {
          type: 'wokwi-lcd1602',
          id: 'lcd1',
          top: -170,
          left: 190,
          attrs: { pins: 'i2c', background: 'green' },
        },
        { type: 'wokwi-dht22', id: 'dht1', top: -150, left: -170, attrs: {} },
        { type: 'wokwi-gas-sensor', id: 'gas1', top: -20, left: -190, attrs: {} },
        { type: 'wokwi-photoresistor-sensor', id: 'ldr1', top: 100, left: -190, attrs: {} },
        { type: 'wokwi-pir-motion-sensor', id: 'pir1', top: 210, left: -190, attrs: {} },
        { type: 'wokwi-hc-sr04', id: 'us1', top: -220, left: -10, attrs: {} },
        { type: 'wokwi-slide-potentiometer', id: 'water1', top: 270, left: -20, attrs: { travelLength: '30' } },
        { type: 'wokwi-relay-module', id: 'relay1', top: -20, left: 220, attrs: {} },
        { type: 'wokwi-relay-module', id: 'valve1', top: 90, left: 220, attrs: {} },
        { type: 'wokwi-servo', id: 'servo1', top: 200, left: 220, attrs: {} },
        { type: 'wokwi-rgb-led', id: 'rgb1', top: 310, left: 150, attrs: { common: 'cathode' } },
        { type: 'wokwi-led', id: 'fan_pwm', top: 310, left: 250, attrs: { color: 'cyan', label: 'FAN PWM' } },
        { type: 'wokwi-buzzer', id: 'bz1', top: 190, left: 370, attrs: { volume: '0.3' } },
      ],
      connections: [
        ['esp:TX', '$serialMonitor:RX', '', []],
        ['esp:RX', '$serialMonitor:TX', '', []],
        ['lcd1:VCC', 'esp:5V', 'red', []],
        ['lcd1:GND', 'esp:GND.2', 'black', []],
        ['lcd1:SDA', 'esp:21', 'green', []],
        ['lcd1:SCL', 'esp:22', 'yellow', []],
        ['dht1:VCC', 'esp:3V3', 'red', []],
        ['dht1:GND', 'esp:GND.1', 'black', []],
        ['dht1:SDA', 'esp:15', 'blue', []],
        ['gas1:VCC', 'esp:5V', 'red', []],
        ['gas1:GND', 'esp:GND.1', 'black', []],
        ['gas1:AOUT', 'esp:34', 'purple', []],
        ['ldr1:VCC', 'esp:3V3', 'red', []],
        ['ldr1:GND', 'esp:GND.1', 'black', []],
        ['ldr1:AO', 'esp:35', 'cyan', []],
        ['pir1:VCC', 'esp:5V', 'red', []],
        ['pir1:GND', 'esp:GND.1', 'black', []],
        ['pir1:OUT', 'esp:13', 'orange', []],
        ['us1:VCC', 'esp:5V', 'red', []],
        ['us1:GND', 'esp:GND.1', 'black', []],
        ['us1:TRIG', 'esp:32', 'teal', []],
        ['us1:ECHO', 'esp:33', 'turquoise', []],
        ['water1:VCC', 'esp:3V3', 'red', []],
        ['water1:GND', 'esp:GND.1', 'black', []],
        ['water1:SIG', 'esp:VP', 'deepskyblue', []],
        ['relay1:VCC', 'esp:5V', 'red', []],
        ['relay1:GND', 'esp:GND.2', 'black', []],
        ['relay1:IN', 'esp:26', 'green', []],
        ['valve1:VCC', 'esp:5V', 'red', []],
        ['valve1:GND', 'esp:GND.2', 'black', []],
        ['valve1:IN', 'esp:14', 'dodgerblue', []],
        ['servo1:V+', 'esp:5V', 'red', []],
        ['servo1:GND', 'esp:GND.2', 'black', []],
        ['servo1:PWM', 'esp:18', 'gold', []],
        ['rgb1:COM', 'esp:GND.2', 'black', []],
        ['rgb1:R', 'esp:16', 'red', []],
        ['rgb1:G', 'esp:17', 'green', []],
        ['rgb1:B', 'esp:19', 'blue', []],
        ['fan_pwm:C', 'esp:GND.2', 'black', []],
        ['fan_pwm:A', 'esp:25', 'cyan', []],
        ['bz1:1', 'esp:GND.2', 'black', []],
        ['bz1:2', 'esp:27', 'red', []],
      ],
      dependencies: {},
    },
    null,
    2,
  );

  const librariesTxt = `# Wokwi Library List
# https://docs.wokwi.com/guides/libraries

PubSubClient
DHT sensor library
Adafruit Unified Sensor
LiquidCrystal I2C
ArduinoJson
ESP32Servo
`;

  return [
    {
      filename: 'config.h',
      language: 'cpp',
      description: 'إعدادات WiFi والبروكر وخريطة أرجل GPIO الكاملة لجميع الحساسات والمشغلات',
      content: configH,
    },
    {
      filename: 'sketch.ino',
      language: 'cpp',
      description: 'البرنامج الثابت الكامل للـESP32: الحساسات + Relay AC + صمام المياه + Servo الباب + مروحة PWM + RGB LED + Ultrasonic + LCD',
      content: sketchIno,
    },
    {
      filename: 'topics.h',
      language: 'cpp',
      description: 'تعريف جميع مسارات MQTT Topics لكل أجهزة الهاردوير للنشر والاشتراك',
      content: topicsH,
    },
    {
      filename: 'lcd_ui.h',
      language: 'cpp',
      description: 'دوال تنسيق شاشة LCD 16x2 لتطابق المرآة الحية في لوحة التحكم ومحاكي الهاردوير',
      content: lcdUiH,
    },
    {
      filename: 'diagram.json',
      language: 'json',
      description: 'مخطط الدائرة الكامل على Wokwi (ESP32 + 13 وحدة هاردوير موصولة بالكامل)',
      content: diagramJson,
    },
    {
      filename: 'libraries.txt',
      language: 'text',
      description: 'المكتبات المطلوبة لتشغيل المشروع الكامل فوراً في Wokwi (بما فيها ESP32Servo)',
      content: librariesTxt,
    },
  ];
}
