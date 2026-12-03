/*
 * SmartStego - ESP-12E (NodeMCU) + MPU-6050 Sensor Transmitter
 *
 * Wiring (NodeMCU ESP-12E <-> MPU-6050 GY-521):
 *   MPU-6050 VCC -> 3V3
 *   MPU-6050 GND -> GND
 *   MPU-6050 SDA -> D2 (GPIO4)
 *   MPU-6050 SCL -> D1 (GPIO5)
 *
 * Arduino IDE Setup:
 *   Board: "NodeMCU 1.0 (ESP-12E Module)"
 *   No external MPU-6050 library required (uses built-in Wire.h).
 */

#include <ESP8266WiFi.h>
#include <ESP8266HTTPClient.h>
#include <WiFiClient.h>
#include <Wire.h>

// ================= CONFIGURATION =================
const char* WIFI_SSID     = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";

// Replace with your PC's local IPv4 address (run `ipconfig` on Windows)
// Start Next.js with `npm run dev:lan` so it listens on 0.0.0.0:3000
const char* SERVER_URL    = "http://192.168.1.100:3000/api/sensor";

// Must match SENSOR_DEVICE_KEY in .env.local
const char* DEVICE_KEY    = "esp12e-stego-device-key-2026";

const float MOTION_THRESHOLD = 0.25; // Delta in g to trigger motion=1
const unsigned long SEND_INTERVAL_MS = 500;
// =================================================

const int MPU_ADDR = 0x68; // Default I2C address (AD0 = LOW)

float prevAx = 0.0, prevAy = 0.0, prevAz = 1.0;
bool firstRead = true;
unsigned long lastSendTime = 0;

void initMPU6050() {
  Wire.begin(D2, D1); // SDA = D2 (GPIO4), SCL = D1 (GPIO5)
  Wire.beginTransmission(MPU_ADDR);
  Wire.write(0x6B);   // PWR_MGMT_1 register
  Wire.write(0);      // Wake up MPU-6050
  byte err = Wire.endTransmission(true);

  if (err == 0) {
    Serial.println("[MPU6050] Initialized successfully at 0x68");
  } else {
    Serial.printf("[MPU6050] Init error (%d). Check SDA/SCL/VCC/GND wiring!\n", err);
  }
}

bool readMPU6050(float &ax, float &ay, float &az, float &gx, float &gy, float &gz) {
  Wire.beginTransmission(MPU_ADDR);
  Wire.write(0x3B); // Starting register: ACCEL_XOUT_H
  if (Wire.endTransmission(false) != 0) {
    return false;
  }

  Wire.requestFrom(MPU_ADDR, 14, true);
  if (Wire.available() < 14) {
    return false;
  }

  int16_t rawAx = (Wire.read() << 8) | Wire.read();
  int16_t rawAy = (Wire.read() << 8) | Wire.read();
  int16_t rawAz = (Wire.read() << 8) | Wire.read();
  int16_t rawTemp = (Wire.read() << 8) | Wire.read(); // unused
  int16_t rawGx = (Wire.read() << 8) | Wire.read();
  int16_t rawGy = (Wire.read() << 8) | Wire.read();
  int16_t rawGz = (Wire.read() << 8) | Wire.read();
  (void)rawTemp;

  // Convert to g (±2g default range -> 16384 LSB/g) and deg/s (±250 deg/s -> 131 LSB/deg/s)
  ax = rawAx / 16384.0;
  ay = rawAy / 16384.0;
  az = rawAz / 16384.0;
  gx = rawGx / 131.0;
  gy = rawGy / 131.0;
  gz = rawGz / 131.0;

  return true;
}

void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println("\n--- SmartStego ESP-12E + MPU-6050 ---");

  initMPU6050();

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print("[WiFi] Connecting");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.printf("\n[WiFi] Connected! IP: %s\n", WiFi.localIP().toString().c_str());
}

void loop() {
  float ax, ay, az, gx, gy, gz;
  if (!readMPU6050(ax, ay, az, gx, gy, gz)) {
    Serial.println("[MPU6050] Read failed, retrying...");
    delay(500);
    return;
  }

  int motion = 0;
  if (firstRead) {
    firstRead = false;
  } else {
    float delta = fabs(ax - prevAx) + fabs(ay - prevAy) + fabs(az - prevAz);
    if (delta > MOTION_THRESHOLD) {
      motion = 1;
    }
  }
  prevAx = ax;
  prevAy = ay;
  prevAz = az;

  unsigned long now = millis();
  if (motion == 1 || (now - lastSendTime >= SEND_INTERVAL_MS)) {
    lastSendTime = now;

    if (WiFi.status() == WL_CONNECTED) {
      WiFiClient client;
      HTTPClient http;
      http.begin(client, SERVER_URL);
      http.addHeader("Content-Type", "application/json");
      http.addHeader("x-device-key", DEVICE_KEY);

      String payload = String("{\"ax\":") + String(ax, 2) +
                       ",\"ay\":" + String(ay, 2) +
                       ",\"az\":" + String(az, 2) +
                       ",\"gx\":" + String(gx, 1) +
                       ",\"gy\":" + String(gy, 1) +
                       ",\"gz\":" + String(gz, 1) +
                       ",\"motion\":" + String(motion) +
                       ",\"deviceId\":\"ESP-12E-MPU6050\"}";

      int httpCode = http.POST(payload);
      if (httpCode > 0) {
        Serial.printf("[POST %d] %s\n", httpCode, payload.c_str());
      } else {
        Serial.printf("[POST Error] %s\n", http.errorToString(httpCode).c_str());
      }
      http.end();
    } else {
      Serial.println("[WiFi] Disconnected, reconnecting...");
      WiFi.reconnect();
    }
  }

  delay(100);
}
