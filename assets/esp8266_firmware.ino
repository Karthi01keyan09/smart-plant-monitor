/*
  ================================================================
  Smart Plant Monitoring & Auto-Watering System
  Hardware: ESP8266 NodeMCU + DHT11 + Soil Moisture + Relay
  
  MQTT Topics:
    Publish:   plant/sensor/data
    Subscribe: plant/control/pump
  
  Libraries Required:
    - ESP8266WiFi
    - PubSubClient (MQTT)
    - DHT sensor library (Adafruit)
    - ArduinoJson
  ================================================================
*/

#include <ESP8266WiFi.h>
#include <PubSubClient.h>
#include <DHT.h>
#include <ArduinoJson.h>

// ─────────────────────────────────────────────────
// CONFIGURATION — Update these values
// ─────────────────────────────────────────────────
const char* WIFI_SSID     = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
const char* MQTT_BROKER   = "broker.hivemq.com";
const int   MQTT_PORT     = 1883;
const char* DEVICE_ID     = "ESP8266-3A7F";

// MQTT Topics
const char* TOPIC_PUBLISH  = "plant/sensor/data";
const char* TOPIC_CONTROL  = "plant/control/pump";

// ─────────────────────────────────────────────────
// PIN CONFIGURATION
// ─────────────────────────────────────────────────
#define DHT_PIN        D4     // DHT11 data pin
#define DHT_TYPE       DHT11
#define MOISTURE_PIN   A0     // Soil moisture sensor (analog)
#define RELAY_PIN      D1     // Relay module (pump control)

// ─────────────────────────────────────────────────
// THRESHOLDS
// ─────────────────────────────────────────────────
const int MOISTURE_THRESHOLD = 40;    // % — pump activates below this
const int WATERING_DURATION  = 10000; // ms — how long pump runs
const int READ_INTERVAL      = 5000;  // ms — sensor read frequency

// ─────────────────────────────────────────────────
// GLOBAL OBJECTS
// ─────────────────────────────────────────────────
WiFiClient    espClient;
PubSubClient  mqttClient(espClient);
DHT           dht(DHT_PIN, DHT_TYPE);

unsigned long lastReadTime    = 0;
unsigned long pumpStartTime   = 0;
bool          pumpActive      = false;

// ─────────────────────────────────────────────────
// SETUP
// ─────────────────────────────────────────────────
void setup() {
  Serial.begin(115200);
  Serial.println("\n🌱 PlantIQ Monitor Booting...");

  // Pin modes
  pinMode(RELAY_PIN, OUTPUT);
  digitalWrite(RELAY_PIN, LOW); // Pump OFF at start

  // Initialize DHT sensor
  dht.begin();
  Serial.println("✅ DHT11 initialized");

  // Connect WiFi
  connectWiFi();

  // Configure MQTT
  mqttClient.setServer(MQTT_BROKER, MQTT_PORT);
  mqttClient.setCallback(mqttCallback);

  Serial.println("✅ System ready — monitoring started");
}

// ─────────────────────────────────────────────────
// MAIN LOOP
// ─────────────────────────────────────────────────
void loop() {
  // Keep MQTT alive
  if (!mqttClient.connected()) reconnectMQTT();
  mqttClient.loop();

  unsigned long now = millis();

  // Sensor read cycle
  if (now - lastReadTime >= READ_INTERVAL) {
    lastReadTime = now;

    float temperature = dht.readTemperature();
    float humidity    = dht.readHumidity();
    int   rawMoisture = analogRead(MOISTURE_PIN);
    int   moisture    = map(rawMoisture, 1023, 0, 0, 100); // Convert to %

    // Validate sensor readings
    if (isnan(temperature) || isnan(humidity)) {
      Serial.println("⚠️ DHT11 read failed — skipping cycle");
      return;
    }

    // Calculate health score
    int healthScore = calcHealth(moisture, temperature, humidity);

    Serial.printf("📊 Moisture: %d%% | Temp: %.1f°C | Humidity: %.1f%% | Health: %d\n",
                  moisture, temperature, humidity, healthScore);

    // Publish to MQTT
    publishSensorData(moisture, temperature, humidity, healthScore);

    // Auto-watering check
    if (moisture < MOISTURE_THRESHOLD && !pumpActive) {
      Serial.println("💧 Moisture low — activating pump!");
      activatePump();
    }
  }

  // Stop pump after duration
  if (pumpActive && (millis() - pumpStartTime >= WATERING_DURATION)) {
    deactivatePump();
  }
}

// ─────────────────────────────────────────────────
// WIFI CONNECTION
// ─────────────────────────────────────────────────
void connectWiFi() {
  Serial.printf("📶 Connecting to WiFi: %s", WIFI_SSID);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.printf("\n✅ WiFi connected! IP: %s\n", WiFi.localIP().toString().c_str());
}

// ─────────────────────────────────────────────────
// MQTT RECONNECT
// ─────────────────────────────────────────────────
void reconnectMQTT() {
  while (!mqttClient.connected()) {
    Serial.print("📡 Connecting to MQTT broker...");
    if (mqttClient.connect(DEVICE_ID)) {
      Serial.println("✅ MQTT Connected!");
      mqttClient.subscribe(TOPIC_CONTROL);
      Serial.printf("📥 Subscribed to: %s\n", TOPIC_CONTROL);
    } else {
      Serial.printf("❌ Failed (rc=%d) — retrying in 5s\n", mqttClient.state());
      delay(5000);
    }
  }
}

// ─────────────────────────────────────────────────
// MQTT MESSAGE CALLBACK (Receives pump control)
// ─────────────────────────────────────────────────
void mqttCallback(char* topic, byte* payload, unsigned int length) {
  String msg = "";
  for (int i = 0; i < length; i++) msg += (char)payload[i];

  Serial.printf("📨 MQTT received [%s]: %s\n", topic, msg.c_str());

  // Parse JSON control command
  StaticJsonDocument<64> doc;
  if (!deserializeJson(doc, msg)) {
    const char* action = doc["action"];
    if (strcmp(action, "ON") == 0)  activatePump();
    if (strcmp(action, "OFF") == 0) deactivatePump();
  }
}

// ─────────────────────────────────────────────────
// PUBLISH SENSOR DATA
// ─────────────────────────────────────────────────
void publishSensorData(int moisture, float temp, float hum, int health) {
  StaticJsonDocument<256> doc;
  doc["device"]      = DEVICE_ID;
  doc["topic"]       = TOPIC_PUBLISH;
  doc["moisture"]    = moisture;
  doc["temperature"] = temp;
  doc["humidity"]    = hum;
  doc["pump"]        = pumpActive;
  doc["health"]      = health;

  char buffer[256];
  serializeJson(doc, buffer);

  if (mqttClient.publish(TOPIC_PUBLISH, buffer)) {
    Serial.printf("✅ MQTT published: %s\n", buffer);
  } else {
    Serial.println("❌ MQTT publish failed");
  }
}

// ─────────────────────────────────────────────────
// PUMP CONTROL
// ─────────────────────────────────────────────────
void activatePump() {
  if (pumpActive) return;
  pumpActive    = true;
  pumpStartTime = millis();
  digitalWrite(RELAY_PIN, HIGH); // Relay ON → Pump ON
  Serial.println("💧 PUMP ACTIVATED");
}

void deactivatePump() {
  pumpActive = false;
  digitalWrite(RELAY_PIN, LOW); // Relay OFF → Pump OFF
  Serial.println("⏹️ PUMP DEACTIVATED");
}

// ─────────────────────────────────────────────────
// HEALTH SCORE CALCULATION
// ─────────────────────────────────────────────────
int calcHealth(int moisture, float temp, float hum) {
  int score = 100;
  
  if (moisture < MOISTURE_THRESHOLD)
    score -= (MOISTURE_THRESHOLD - moisture) * 1.2;
  else if (moisture > 85)
    score -= (moisture - 85) * 0.8;

  if (temp > 32) score -= (temp - 32) * 2;
  if (temp < 16) score -= (16 - temp) * 2;

  if (hum < 40)  score -= (40 - hum) * 0.5;
  if (hum > 80)  score -= (hum - 80) * 0.4;

  return constrain(score, 0, 100);
}
