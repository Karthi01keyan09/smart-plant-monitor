# 🌱 Smart Plant Monitoring & Auto-Watering System

<div align="center">

![Plant Monitor Banner](https://img.shields.io/badge/IoT-Smart%20Plant%20Monitor-34d399?style=for-the-badge&logo=arduino&logoColor=white)
![MQTT](https://img.shields.io/badge/MQTT-HiveMQ-660066?style=for-the-badge)
![Dashboard](https://img.shields.io/badge/Dashboard-Live%20WebApp-3b82f6?style=for-the-badge)
![License](https://img.shields.io/badge/License-MIT-yellow?style=for-the-badge)

**A real-time IoT web dashboard simulating ESP8266 + soil moisture sensor + DHT11 + relay-controlled auto-watering pump.**

[🚀 Live Demo](#) · [📷 Screenshots](#screenshots) · [⚙️ Architecture](#architecture)

</div>

---

## 📌 Table of Contents
- [Overview](#overview)
- [Features](#features)
- [Hardware Architecture](#hardware-architecture)
- [Software Architecture](#software-architecture)
- [Screenshots](#screenshots)
- [Getting Started](#getting-started)
- [Project Structure](#project-structure)
- [MQTT Protocol](#mqtt-protocol)
- [How Auto-Watering Works](#how-auto-watering-works)
- [Future Enhancements](#future-enhancements)
- [Technologies Used](#technologies-used)

---

## 🌿 Overview

The **Smart Plant Monitoring & Auto-Watering System** is an IoT-based solution that continuously monitors plant health using real sensor data and automatically controls a water pump when soil moisture drops below a threshold. The system publishes all sensor readings to an **MQTT broker** and displays them on a **responsive real-time web dashboard**.

> This project demonstrates: IoT data flow, MQTT messaging protocol, sensor integration, automated control systems, real-time data visualization, and full-stack web development.

---

## ✨ Features

| Feature | Description |
|---|---|
| 📡 **Live Sensor Feed** | Real-time soil moisture, temperature & humidity readings |
| 💧 **Auto-Watering**   | Pump triggers automatically when moisture < threshold |
| 🌿 **Health Score**    | AI-calculated plant health score (0-100) based on all sensor data |
| 📈 **History Charts**  | Multi-day historical graphs with Chart.js |
| 🔔 **Smart Alerts**    | Drought alerts, temperature warnings, over-watering detection |
| 📟 **MQTT Console**    | Live log of all MQTT publish/subscribe messages |
| 🌱 **Multi-Plant**     | Supports 4 plant profiles with custom thresholds |
| 🔧 **Settings Panel**  | Adjustable thresholds, intervals, simulation modes |
| 📋 **Data Table**      | Timestamped history of all sensor readings |

---

## 🔧 Hardware Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    PHYSICAL HARDWARE SETUP                       │
│                                                                  │
│  [Soil Moisture]──┐                                              │
│  [DHT11 Sensor]───┤──► [ESP8266 NodeMCU] ──► [WiFi] ──► MQTT   │
│  [Power Supply]───┘         │                   Broker           │
│                             ▼                                    │
│                      [Relay Module] ──► [Water Pump]            │
│                             │                                    │
│                             └──► [Plant Pot]                    │
└─────────────────────────────────────────────────────────────────┘
```

### Components Required (Hardware Build):
| Component | Model | Purpose |
|---|---|---|
| Microcontroller | ESP8266 NodeMCU / Arduino Uno | Brain of the system |
| Soil Moisture Sensor | Capacitive or Resistive | Reads soil water content |
| Temperature & Humidity | DHT11 / DHT22 | Ambient climate sensing |
| Relay Module | 5V Single Channel | Controls pump ON/OFF |
| Water Pump | Submersible DC Pump | Auto irrigation |
| Power Supply | 5V 2A USB | Powers the circuit |

### Circuit Connections (ESP8266):
```
DHT11 DATA  ──► GPIO D4
Moisture    ──► A0 (Analog Input)
Relay IN    ──► GPIO D1
```

---

## 💻 Software Architecture

```
User Browser
     │
     ▼
┌──────────────────────────────────────┐
│        Web Dashboard (index.html)     │
│  ┌──────────┐   ┌─────────────────┐  │
│  │  CSS UI  │   │   JavaScript    │  │
│  │ style.css│   │    app.js       │  │
│  └──────────┘   │  ┌───────────┐ │  │
│                 │  │ Sensor    │ │  │
│                 │  │ Simulator │ │  │
│                 │  └─────┬─────┘ │  │
│                 │        │        │  │
│                 │  ┌─────▼─────┐ │  │
│                 │  │MQTT Engine│ │  │
│                 │  └─────┬─────┘ │  │
│                 └────────┼────────┘  │
└────────────────────────▼─────────────┘
                     Chart.js
              (Live + History Charts)
```

**Data Flow:**
```
Sensor Read → Simulate/Receive → Calculate Health → Check Thresholds
     ↓               ↓                  ↓                  ↓
  Update UI    → MQTT Publish    → Update Charts   → Trigger Pump?
```

---

## 📷 Screenshots

| Dashboard | History | Alerts |
|---|---|---|
| Live sensor cards | Multi-day charts | Smart notification log |

---

## 🚀 Getting Started

### Quick Start (No Installation Required)
```bash
# Clone the repository
git clone https://github.com/YOUR_USERNAME/smart-plant-monitor.git

# Navigate to project folder
cd smart-plant-monitor

# Simply open index.html in your browser!
# No server needed – works entirely in-browser
```

### Or use Live Server (VS Code):
1. Install the **Live Server** extension in VS Code
2. Right-click `index.html` → **Open with Live Server**
3. Dashboard opens automatically at `http://localhost:5500`

---

## 📁 Project Structure

```
smart-plant-monitor/
│
├── index.html              # 🏠 Main dashboard UI
│
├── css/
│   └── style.css           # 🎨 Full dark-theme dashboard styles
│
├── js/
│   └── app.js              # ⚙️ IoT simulation engine + dashboard logic
│
├── data/
│   └── plant_config.json   # 🌱 Plant profiles & MQTT config
│
├── assets/                 # 📷 Screenshots and images
│
└── README.md               # 📖 This file
```

---

## 📡 MQTT Protocol

The system publishes sensor data in JSON format to:
```
Topic:   plant/sensor/data
Broker:  broker.hivemq.com:1883
```

**Payload format:**
```json
{
  "device": "ESP8266-3A7F",
  "topic": "plant/sensor/data",
  "ts": "2026-04-21T18:00:00.000Z",
  "moisture": 42.50,
  "temperature": 24.30,
  "humidity": 61.20,
  "pump": false,
  "health": 87
}
```

**Control topic (subscribe):**
```
Topic:   plant/control/pump
Payload: {"action": "ON"} or {"action": "OFF"}
```

---

## 💧 How Auto-Watering Works

```
Every 5 seconds:
  1. Read soil moisture sensor value
  2. Compare with threshold (default: 40%)
  3. If moisture < threshold:
       → Activate relay (pump ON)
       → Log MQTT event
       → Send alert notification
       → Wait for watering duration (10s)
       → Turn pump OFF
  4. Recalculate plant health score
  5. Update dashboard & charts
```

**Health Score Algorithm:**
```
Score = 100
- Deduct for low moisture (× 1.2 per % below threshold)
- Deduct for high temp    (× 2.0 per °C above max)
- Deduct for low humidity (× 0.5 per % below min)
Score clamped to range [0, 100]
```

---

## 🚀 Future Enhancements

- [ ] Node.js backend with real MQTT WebSocket connection
- [ ] PostgreSQL / InfluxDB database for persistent data storage
- [ ] Mobile push notifications via Firebase
- [ ] ML prediction model for watering schedule optimization
- [ ] Raspberry Pi integration for webcam live feed
- [ ] Multi-plant multi-room monitoring
- [ ] Voice assistant integration (Alexa/Google Home)
- [ ] Solar-powered ESP8266 deployment

---

## 🛠️ Technologies Used

| Technology | Purpose |
|---|---|
| HTML5 / CSS3 | Dashboard structure & styling |
| Vanilla JavaScript | Sensor simulation & UI logic |
| Chart.js 4.x | Real-time & historical graphs |
| MQTT Protocol | IoT messaging standard |
| HiveMQ Broker | Cloud MQTT broker |
| ESP8266 (Hardware) | WiFi-enabled microcontroller |
| DHT11 (Hardware) | Temperature & humidity sensor |
| Capacitive Soil Sensor | Soil moisture measurement |
| Google Fonts (Inter) | Typography |

---

## 👨‍💻 Author

Built as an **IoT portfolio project** for internship applications — demonstrating:
- IoT system design & sensor integration
- Real-time data streaming (MQTT protocol)
- Full-stack dashboard development
- Automated control systems

---

## 📄 License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.

---

<div align="center">
Made with 🌱 and ☕ | Smart Plant Monitor v2.0
</div>
