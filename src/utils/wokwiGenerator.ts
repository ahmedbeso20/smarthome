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
// Smart Home Dashboard — ESP32 Wokwi Configuration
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

// GPIO Pinout
#define PIN_DHT          15
#define PIN_GAS_AO       34
#define PIN_LDR_AO       35
#define PIN_PIR          13
#define PIN_RELAY        26
#define PIN_BUZZER       27
#define PIN_STATUS_LED   2

// Alert threshold and telemetry cadence
#define GAS_ALARM_PPM         450
#define TELEMETRY_INTERVAL_MS 2000
`;

  const topicsH = `#pragma once
#include "config.h"

#define TOPIC_BASE           MQTT_PREFIX "/" DEVICE_ROOM
#define TOPIC_TELEMETRY      TOPIC_BASE "/telemetry"
#define TOPIC_STATUS         TOPIC_BASE "/status"
#define TOPIC_RELAY_STATE    TOPIC_BASE "/relay/state"

#define TOPIC_RELAY_SET      TOPIC_BASE "/relay/set"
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
  bool relayOn,
  bool motion,
  bool alarmActive,
  String& outLine1,
  String& outLine2
) {
  if (alarmActive) {
    outLine1 = lcdPad16("!! ALARM ACTIVE");
    outLine2 = lcdPad16(gasPpm >= GAS_ALARM_PPM ? ("GAS " + String(gasPpm) + "ppm!") : "MOTION ALERT!");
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

#include "config.h"
#include "topics.h"
#include "lcd_ui.h"

#define DHTTYPE DHT22

WiFiClient wifiClient;
PubSubClient mqtt(wifiClient);
DHT dht(PIN_DHT, DHTTYPE);
LiquidCrystal_I2C lcd(0x27, 16, 2);

bool relayState = false;
bool thermostatEnabled = true;
float targetTemp = 24.5f;
float hysteresis = 1.0f;

bool alarmArmed = false;
bool alarmActive = false;
bool alarmMuted = false;
String activeProfile = "home";

bool customLcdActive = false;
String customLine1 = "SMART HOME ESP32";
String customLine2 = "WOKWI MQTT READY";

unsigned long lastTelemetryMs = 0;

void applyRelay(bool on, bool publishState = true) {
  relayState = on;
  digitalWrite(PIN_RELAY, on ? HIGH : LOW);
  digitalWrite(PIN_STATUS_LED, on ? HIGH : LOW);
  if (publishState && mqtt.connected()) {
    mqtt.publish(TOPIC_RELAY_STATE, on ? "ON" : "OFF", true);
  }
}

void applyProfile(const String& p) {
  activeProfile = p;
  if (p == "home") {
    thermostatEnabled = true;
    targetTemp = 24.5f;
    hysteresis = 1.0f;
    alarmArmed = false;
  } else if (p == "away") {
    thermostatEnabled = false;
    targetTemp = 29.0f;
    alarmArmed = true;
    applyRelay(false);
  } else if (p == "night") {
    thermostatEnabled = true;
    targetTemp = 22.5f;
    hysteresis = 0.8f;
    alarmArmed = true;
  } else if (p == "eco") {
    thermostatEnabled = true;
    targetTemp = 27.0f;
    hysteresis = 1.5f;
    alarmArmed = false;
  }
}

void onMqttMessage(char* topic, byte* payload, unsigned int length) {
  String t(topic);
  String msg;
  msg.reserve(length);
  for (unsigned int i = 0; i < length; i++) {
    msg += (char)payload[i];
  }
  msg.trim();

  if (t == TOPIC_RELAY_SET) {
    thermostatEnabled = false;
    applyRelay(msg.equalsIgnoreCase("ON") || msg == "1");
  } else if (t == TOPIC_ALARM_SET) {
    if (msg.equalsIgnoreCase("MUTE")) {
      alarmMuted = true;
      alarmActive = false;
      noTone(PIN_BUZZER);
    } else if (msg.equalsIgnoreCase("ARM")) {
      alarmArmed = true;
      alarmMuted = false;
    } else if (msg.equalsIgnoreCase("DISARM") || msg.equalsIgnoreCase("OFF")) {
      alarmArmed = false;
      alarmActive = false;
      alarmMuted = false;
      noTone(PIN_BUZZER);
    } else if (msg.equalsIgnoreCase("TEST") || msg.equalsIgnoreCase("ON")) {
      alarmMuted = false;
      alarmActive = true;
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
  while (WiFi.status() != WL_CONNECTED) {
    delay(250);
  }
}

void ensureMqtt() {
  if (mqtt.connected()) return;
  String clientId = "esp32-shd-" + String((uint32_t)ESP.getEfuseMac(), HEX);
  bool ok = false;
  if (strlen(MQTT_USERNAME) > 0) {
    ok = mqtt.connect(clientId.c_str(), MQTT_USERNAME, MQTT_PASSWORD, TOPIC_STATUS, 1, true, "offline");
  } else {
    ok = mqtt.connect(clientId.c_str(), TOPIC_STATUS, 1, true, "offline");
  }
  if (ok) {
    mqtt.publish(TOPIC_STATUS, "online", true);
    mqtt.publish(TOPIC_RELAY_STATE, relayState ? "ON" : "OFF", true);
    mqtt.subscribe(TOPIC_RELAY_SET, 1);
    mqtt.subscribe(TOPIC_ALARM_SET, 1);
    mqtt.subscribe(TOPIC_PROFILE_SET, 1);
    mqtt.subscribe(TOPIC_THERMOSTAT_SET, 1);
    mqtt.subscribe(TOPIC_LCD_SET, 1);
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_PIR, INPUT);
  pinMode(PIN_RELAY, OUTPUT);
  pinMode(PIN_BUZZER, OUTPUT);
  pinMode(PIN_STATUS_LED, OUTPUT);

  Wire.begin(21, 22);
  lcd.init();
  lcd.backlight();
  lcdRenderLines(lcd, "SMART HOME ESP32", "BOOTING...");

  dht.begin();
  mqtt.setServer(MQTT_BROKER_HOST, MQTT_BROKER_PORT);
  mqtt.setCallback(onMqttMessage);
  mqtt.setBufferSize(512);

  ensureWifi();
  ensureMqtt();
}

void loop() {
  ensureWifi();
  if (!mqtt.connected()) {
    ensureMqtt();
  }
  mqtt.loop();

  unsigned long now = millis();
  if (now - lastTelemetryMs < TELEMETRY_INTERVAL_MS) return;
  lastTelemetryMs = now;

  float temp = dht.readTemperature();
  float hum = dht.readHumidity();
  if (isnan(temp)) temp = 24.5f;
  if (isnan(hum)) hum = 48.0f;

  int gasRaw = analogRead(PIN_GAS_AO);
  int gasPpm = map(gasRaw, 0, 4095, 100, 800);

  int ldrRaw = analogRead(PIN_LDR_AO);
  int lightPct = map(ldrRaw, 0, 4095, 0, 100);

  bool motion = digitalRead(PIN_PIR) == HIGH;

  if (thermostatEnabled) {
    float halfBand = max(0.2f, hysteresis) / 2.0f;
    if (!relayState && temp >= targetTemp + halfBand) applyRelay(true);
    else if (relayState && temp <= targetTemp - halfBand) applyRelay(false);
  }

  bool hazard = (gasPpm >= GAS_ALARM_PPM) || (alarmArmed && motion);
  if (!hazard) {
    alarmMuted = false;
    alarmActive = false;
  } else if (!alarmMuted) {
    alarmActive = true;
  }

  if (alarmActive) {
    tone(PIN_BUZZER, 1800, 350);
  } else {
    noTone(PIN_BUZZER);
  }

  String line1, line2;
  if (customLcdActive && !alarmActive) {
    line1 = lcdPad16(customLine1);
    line2 = lcdPad16(customLine2);
  } else {
    lcdFormatTelemetry(temp, hum, gasPpm, relayState, motion, alarmActive, line1, line2);
  }
  lcdRenderLines(lcd, line1, line2);

  JsonDocument doc;
  doc["temp"] = round(temp * 10.0f) / 10.0f;
  doc["hum"] = (int)round(hum);
  doc["gas"] = gasPpm;
  doc["light"] = lightPct;
  doc["motion"] = motion;
  doc["relay"] = relayState;
  doc["alarm"] = alarmActive;
  doc["profile"] = activeProfile;
  doc["uptime"] = now / 1000;
  doc["rssi"] = WiFi.RSSI();
  doc["lcd1"] = line1;
  doc["lcd2"] = line2;

  char out[320];
  serializeJson(doc, out, sizeof(out));
  mqtt.publish(TOPIC_TELEMETRY, out);
}
`;

  const diagramJson = JSON.stringify(
    {
      version: 1,
      author: 'Smart Home Dashboard',
      editor: 'wokwi',
      parts: [
        { type: 'board-esp32-devkit-c-v4', id: 'esp', top: 0, left: 0, attrs: {} },
        {
          type: 'wokwi-lcd1602',
          id: 'lcd1',
          top: -140,
          left: 180,
          attrs: { pins: 'i2c', background: 'green' },
        },
        { type: 'wokwi-dht22', id: 'dht1', top: -120, left: -140, attrs: {} },
        { type: 'wokwi-pir-motion-sensor', id: 'pir1', top: 60, left: -160, attrs: {} },
        { type: 'wokwi-gas-sensor', id: 'gas1', top: 180, left: -160, attrs: {} },
        { type: 'wokwi-photoresistor-sensor', id: 'ldr1', top: 190, left: 20, attrs: {} },
        { type: 'wokwi-relay-module', id: 'relay1', top: 60, left: 210, attrs: {} },
        { type: 'wokwi-buzzer', id: 'bz1', top: 180, left: 220, attrs: { volume: '0.3' } },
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
        ['pir1:VCC', 'esp:5V', 'red', []],
        ['pir1:GND', 'esp:GND.1', 'black', []],
        ['pir1:OUT', 'esp:13', 'orange', []],
        ['gas1:VCC', 'esp:5V', 'red', []],
        ['gas1:GND', 'esp:GND.1', 'black', []],
        ['gas1:AOUT', 'esp:34', 'purple', []],
        ['ldr1:VCC', 'esp:3V3', 'red', []],
        ['ldr1:GND', 'esp:GND.1', 'black', []],
        ['ldr1:AO', 'esp:35', 'cyan', []],
        ['relay1:VCC', 'esp:5V', 'red', []],
        ['relay1:GND', 'esp:GND.2', 'black', []],
        ['relay1:IN', 'esp:26', 'green', []],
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
`;

  return [
    {
      filename: 'config.h',
      language: 'cpp',
      description: 'إعدادات WiFi والبروكر والـMQTT_PREFIX (محدّث تلقائياً من إعداداتك)',
      content: configH,
    },
    {
      filename: 'sketch.ino',
      language: 'cpp',
      description: 'الكود الرئيسي للـESP32: قراءة الحساسات، MQTT، التحكم بالـRelay، الإنذار، والـLCD',
      content: sketchIno,
    },
    {
      filename: 'topics.h',
      language: 'cpp',
      description: 'تعريف جميع مسارات MQTT Topics للنشر والاشتراك',
      content: topicsH,
    },
    {
      filename: 'lcd_ui.h',
      language: 'cpp',
      description: 'دوال تنسيق شاشة LCD 16x2 لتطابق المرآة الحية في لوحة التحكم',
      content: lcdUiH,
    },
    {
      filename: 'diagram.json',
      language: 'json',
      description: 'مخطط الدائرة الكامل على Wokwi (ESP32 + LCD 16x2 + DHT22 + MQ-2 + LDR + PIR + Relay + Buzzer)',
      content: diagramJson,
    },
    {
      filename: 'libraries.txt',
      language: 'text',
      description: 'المكتبات المطلوبة لتشغيل المشروع فوراً في Wokwi',
      content: librariesTxt,
    },
  ];
}
