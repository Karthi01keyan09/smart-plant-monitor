/* =====================================================
   SMART PLANT MONITOR — IoT Simulation Engine
   Simulates: ESP8266 + DHT11 + Soil Moisture + Relay
   Data flow: Sensor → MQTT → Dashboard → Auto-Watering
   ===================================================== */

'use strict';

// ─────────────────────────────────────────────────
// 1. GLOBAL STATE
// ─────────────────────────────────────────────────
const STATE = {
  moisture: 55,
  temperature: 24,
  humidity: 58,
  health: 85,
  pumpOn: false,
  pumpManual: false,
  autoMode: true,
  waterCount: 0,
  lastWatered: null,
  lastMoisture: 55,
  lastTemp: 24,
  lastHumidity: 58,
  alertCount: 0,
  startTime: Date.now(),
  interval: 5000,
  droughtMode: false,
  overwaterMode: false,
  waterDuration: 10,
  moistureThreshold: 40,
  nextTick: 5,
  reading: 0,
  plantType: 'tropical',
  plantName: 'Monstera Deliciosa',
};

// Preset profiles per plant type
const PLANT_PRESETS = {
  tropical:  { threshold: 40, minMoist: 35, maxMoist: 75, minTemp: 20, maxTemp: 30, minHum: 50, maxHum: 75 },
  succulent: { threshold: 20, minMoist: 10, maxMoist: 40, minTemp: 18, maxTemp: 38, minHum: 25, maxHum: 50 },
  flowering: { threshold: 45, minMoist: 40, maxMoist: 80, minTemp: 16, maxTemp: 28, minHum: 45, maxHum: 70 },
  fern:      { threshold: 55, minMoist: 50, maxMoist: 85, minTemp: 15, maxTemp: 25, minHum: 60, maxHum: 85 },
};

// History arrays (max 50 points for live chart, 24h for history)
const HISTORY = {
  labels:      [],
  moisture:    [],
  temperature: [],
  humidity:    [],
  health:      [],
  events:      [],  // { time, type, msg }
  table:       [],  // last 20 readings
};

const ALERTS = [];
let liveChart = null;
let histMoistChart = null;
let histTempChart = null;
let histHealthChart = null;
let simInterval = null;
let countdownInterval = null;
let uptimeInterval = null;

// ─────────────────────────────────────────────────
// 2. CHART.JS GLOBAL DEFAULTS
// ─────────────────────────────────────────────────
Chart.defaults.color = '#94a3b8';
Chart.defaults.font.family = "'Inter', sans-serif";
Chart.defaults.borderColor = 'rgba(255,255,255,0.05)';

// ─────────────────────────────────────────────────
// 3. LIVE CHART INIT
// ─────────────────────────────────────────────────
function initLiveChart() {
  const ctx = document.getElementById('live-chart').getContext('2d');
  liveChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: [],
      datasets: [
        {
          label: 'Moisture (%)',
          data: [],
          borderColor: '#60a5fa',
          backgroundColor: 'rgba(96,165,250,0.08)',
          fill: true,
          tension: 0.45,
          pointRadius: 3,
          pointBackgroundColor: '#60a5fa',
          yAxisID: 'y',
        },
        {
          label: 'Temperature (°C)',
          data: [],
          borderColor: '#fbbf24',
          backgroundColor: 'rgba(251,191,36,0.06)',
          fill: true,
          tension: 0.45,
          pointRadius: 3,
          pointBackgroundColor: '#fbbf24',
          yAxisID: 'y',
        },
        {
          label: 'Humidity (%)',
          data: [],
          borderColor: '#c084fc',
          backgroundColor: 'rgba(192,132,252,0.06)',
          fill: true,
          tension: 0.45,
          pointRadius: 3,
          pointBackgroundColor: '#c084fc',
          yAxisID: 'y',
        },
      ],
    },
    options: {
      responsive: true,
      animation: { duration: 600, easing: 'easeInOutQuart' },
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#1a2235',
          borderColor: '#243048',
          borderWidth: 1,
          titleColor: '#f0fdf4',
          bodyColor: '#94a3b8',
          padding: 12,
          callbacks: {
            label: ctx => ` ${ctx.dataset.label}: ${ctx.parsed.y.toFixed(1)}`
          }
        },
      },
      scales: {
        x: {
          ticks: { color: '#64748b', font: { size: 10 }, maxTicksLimit: 8 },
          grid: { color: 'rgba(255,255,255,0.04)' },
        },
        y: {
          min: 0, max: 100,
          ticks: { color: '#64748b', font: { size: 10 } },
          grid: { color: 'rgba(255,255,255,0.04)' },
        },
      },
    },
  });
}

// ─────────────────────────────────────────────────
// 4. HISTORY CHARTS
// ─────────────────────────────────────────────────
function initHistoryCharts() {
  const baseOpts = {
    responsive: true,
    animation: { duration: 800 },
    plugins: { legend: { labels: { boxWidth: 10, font: { size: 11 } } } },
    scales: {
      x: { ticks: { color: '#64748b', font: { size: 10 }, maxTicksLimit: 12 }, grid: { color: 'rgba(255,255,255,0.04)' } },
      y: { ticks: { color: '#64748b', font: { size: 10 } }, grid: { color: 'rgba(255,255,255,0.04)' } },
    },
  };

  // Moisture history
  const mCtx = document.getElementById('history-moisture-chart').getContext('2d');
  histMoistChart = new Chart(mCtx, {
    type: 'line',
    data: {
      labels: [],
      datasets: [{
        label: 'Soil Moisture (%)',
        data: [],
        borderColor: '#60a5fa',
        backgroundColor: 'rgba(96,165,250,0.12)',
        fill: true, tension: 0.4, pointRadius: 2,
      }],
    },
    options: { ...baseOpts, scales: { ...baseOpts.scales, y: { ...baseOpts.scales.y, min: 0, max: 100 } } },
  });

  // Temp + Humidity history
  const tCtx = document.getElementById('history-temp-chart').getContext('2d');
  histTempChart = new Chart(tCtx, {
    type: 'line',
    data: {
      labels: [],
      datasets: [
        { label: 'Temperature (°C)', data: [], borderColor: '#fbbf24', backgroundColor: 'rgba(251,191,36,0.08)', fill: false, tension: 0.4, pointRadius: 2 },
        { label: 'Humidity (%)',     data: [], borderColor: '#c084fc', backgroundColor: 'rgba(192,132,252,0.08)', fill: false, tension: 0.4, pointRadius: 2 },
      ],
    },
    options: baseOpts,
  });

  // Health Score history
  const hCtx = document.getElementById('history-health-chart').getContext('2d');
  histHealthChart = new Chart(hCtx, {
    type: 'line',
    data: {
      labels: [],
      datasets: [{
        label: 'Plant Health Score',
        data: [],
        borderColor: '#34d399',
        backgroundColor: 'rgba(52,211,153,0.1)',
        fill: true, tension: 0.4, pointRadius: 3,
        pointBackgroundColor: '#34d399',
      }],
    },
    options: { ...baseOpts, scales: { ...baseOpts.scales, y: { ...baseOpts.scales.y, min: 0, max: 100 } } },
  });

  updateHistoryChart('24h');
}

function updateHistoryChart(range) {
  const n = range === '24h' ? Math.min(HISTORY.moisture.length, 120)
          : range === '7d'  ? Math.min(HISTORY.moisture.length, 200)
          : HISTORY.moisture.length;

  const labels = HISTORY.labels.slice(-n);
  const moist  = HISTORY.moisture.slice(-n);
  const temp   = HISTORY.temperature.slice(-n);
  const hum    = HISTORY.humidity.slice(-n);
  const health = HISTORY.health.slice(-n);

  [histMoistChart, histTempChart, histHealthChart].forEach(c => {
    if (!c) return;
    c.data.labels = [...labels];
    c.update('none');
  });
  histMoistChart.data.datasets[0].data = [...moist];
  histMoistChart.update();
  histTempChart.data.datasets[0].data = [...temp];
  histTempChart.data.datasets[1].data = [...hum];
  histTempChart.update();
  histHealthChart.data.datasets[0].data = [...health];
  histHealthChart.update();
}

// ─────────────────────────────────────────────────
// 5. SENSOR SIMULATION ENGINE
// ─────────────────────────────────────────────────
function simtick(preset) {
  const drift = (val, min, max, speed = 0.8) => {
    const d = (Math.random() - 0.48) * speed;
    return Math.min(max, Math.max(min, val + d));
  };

  if (STATE.droughtMode) {
    STATE.moisture = Math.max(5, STATE.moisture - (Math.random() * 1.2 + 0.3));
  } else if (STATE.overwaterMode) {
    STATE.moisture = Math.min(95, STATE.moisture + (Math.random() * 1.5 + 0.3));
  } else if (STATE.pumpOn) {
    STATE.moisture = Math.min(preset.maxMoist + 5, STATE.moisture + (Math.random() * 3 + 1.5));
  } else {
    STATE.moisture = drift(STATE.moisture, preset.minMoist - 5, preset.maxMoist + 5, 0.6);
    STATE.moisture = Math.max(5, Math.min(95, STATE.moisture));
  }

  STATE.temperature = drift(STATE.temperature, preset.minTemp, preset.maxTemp, 0.3);
  STATE.humidity    = drift(STATE.humidity, preset.minHum - 5, preset.maxHum + 5, 0.5);
}

function calcHealth() {
  const preset = PLANT_PRESETS[STATE.plantType];
  let score = 100;

  // Moisture scoring
  if (STATE.moisture < STATE.moistureThreshold)       score -= (STATE.moistureThreshold - STATE.moisture) * 1.2;
  else if (STATE.moisture > preset.maxMoist + 10)     score -= (STATE.moisture - preset.maxMoist) * 0.8;

  // Temp scoring
  if (STATE.temperature < preset.minTemp)             score -= (preset.minTemp - STATE.temperature) * 2;
  else if (STATE.temperature > preset.maxTemp)        score -= (STATE.temperature - preset.maxTemp) * 2;

  // Humidity scoring
  if (STATE.humidity < preset.minHum)                 score -= (preset.minHum - STATE.humidity) * 0.5;
  else if (STATE.humidity > preset.maxHum + 10)       score -= (STATE.humidity - preset.maxHum) * 0.4;

  return Math.max(0, Math.min(100, Math.round(score)));
}

// ─────────────────────────────────────────────────
// 6. DOM UPDATE
// ─────────────────────────────────────────────────
function updateDisplay() {
  const m = STATE.moisture.toFixed(1);
  const t = STATE.temperature.toFixed(1);
  const h = STATE.humidity.toFixed(1);

  // Moisture card
  set('moisture-value', m);
  setBar('moisture-bar', STATE.moisture);
  setTrend('moisture-trend', STATE.moisture, STATE.lastMoisture);
  updateBadge('moisture-status-badge', STATE.moisture < STATE.moistureThreshold ? 'danger' :
    STATE.moisture > 80 ? 'warn' : 'normal',
    STATE.moisture < STATE.moistureThreshold ? 'Dry!' : STATE.moisture > 80 ? 'Wet' : 'Normal');

  // Temp card
  const tempP = PLANT_PRESETS[STATE.plantType];
  set('temp-value', t);
  setBar('temp-bar', (STATE.temperature / 50) * 100);
  setTrend('temp-trend', STATE.temperature, STATE.lastTemp);
  updateBadge('temp-status-badge',
    STATE.temperature > tempP.maxTemp + 3 ? 'danger' : STATE.temperature < tempP.minTemp - 2 ? 'warn' : 'normal',
    STATE.temperature > tempP.maxTemp + 3 ? 'Hot!' : STATE.temperature < tempP.minTemp - 2 ? 'Cold' : 'Normal');

  // Humidity card
  set('humidity-value', h);
  setBar('humidity-bar', STATE.humidity);
  setTrend('humidity-trend', STATE.humidity, STATE.lastHumidity);
  updateBadge('humidity-status-badge',
    STATE.humidity < tempP.minHum ? 'warn' : STATE.humidity > tempP.maxHum + 10 ? 'warn' : 'normal',
    STATE.humidity < tempP.minHum ? 'Low' : STATE.humidity > tempP.maxHum + 10 ? 'High' : 'Normal');

  // Health
  STATE.health = calcHealth();
  set('health-value', STATE.health);
  set('health-label-text', healthLabel(STATE.health));
  updateHealthRing(STATE.health);

  STATE.lastMoisture  = STATE.moisture;
  STATE.lastTemp      = STATE.temperature;
  STATE.lastHumidity  = STATE.humidity;
}

function set(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

function setBar(id, pct) {
  const el = document.getElementById(id);
  if (el) el.style.width = Math.max(0, Math.min(100, pct)) + '%';
}

function setTrend(id, cur, prev) {
  const el = document.getElementById(id);
  if (!el) return;
  const diff = cur - prev;
  if (diff > 0.3) { el.textContent = '↑'; el.style.color = '#34d399'; }
  else if (diff < -0.3) { el.textContent = '↓'; el.style.color = '#f87171'; }
  else { el.textContent = '↔'; el.style.color = '#64748b'; }
}

function updateBadge(id, type, text) {
  const el = document.getElementById(id);
  if (!el) return;
  el.className = 'card-status-badge' + (type !== 'normal' ? ` ${type}` : '');
  el.textContent = text;
}

function healthLabel(score) {
  if (score >= 85) return '🌸 Thriving!';
  if (score >= 65) return '✅ Healthy';
  if (score >= 45) return '⚠️ Needs Care';
  if (score >= 25) return '🚨 Stressed';
  return '💀 Critical';
}

function updateHealthRing(score) {
  const ring = document.getElementById('health-ring-fill');
  const emoji = document.getElementById('ring-emoji');
  if (!ring) return;
  const circumference = 188.5;
  const offset = circumference - (score / 100) * circumference;
  ring.style.strokeDashoffset = offset;
  ring.style.stroke = score >= 75 ? '#34d399' : score >= 50 ? '#fbbf24' : '#f87171';
  if (emoji) emoji.textContent = score >= 75 ? '🌿' : score >= 50 ? '🌱' : '🥀';

  // Sidebar health
  const sh = document.getElementById('sidebar-health');
  if (sh) {
    sh.textContent = `● ${score >= 75 ? 'Healthy' : score >= 50 ? 'Needs Care' : 'Critical'}`;
    sh.style.color = score >= 75 ? '#34d399' : score >= 50 ? '#fbbf24' : '#f87171';
  }
}

// ─────────────────────────────────────────────────
// 7. AUTO-WATERING LOGIC
// ─────────────────────────────────────────────────
function checkAutoWatering() {
  if (!STATE.autoMode) return;
  if (STATE.pumpOn) return;
  if (STATE.moisture < STATE.moistureThreshold) {
    triggerWatering('auto');
  }
}

function triggerWatering(mode = 'auto') {
  if (STATE.pumpOn) return;
  STATE.pumpOn = true;
  STATE.waterCount++;
  STATE.lastWatered = new Date().toLocaleTimeString();

  // UI
  const pumpIcon = document.getElementById('pump-icon');
  const pumpText = document.getElementById('pump-status-text');
  const pumpSince = document.getElementById('pump-since');
  if (pumpIcon) pumpIcon.classList.add('active');
  if (pumpText) { pumpText.textContent = '💧 Pump Running'; pumpText.className = 'pump-status on'; }
  if (pumpSince) pumpSince.textContent = `Started at ${STATE.lastWatered}`;

  set('water-count', STATE.waterCount);
  set('last-watered', STATE.lastWatered);

  // Log
  addLog(`[${mode.toUpperCase()}] 🚿 Water pump triggered — Moisture: ${STATE.moisture.toFixed(1)}%`, 'info');

  // Alert
  addAlert('info', '💧 Auto-Watering Activated',
    `Pump turned ON — soil moisture dropped to ${STATE.moisture.toFixed(1)}% (threshold: ${STATE.moistureThreshold}%)`,
    'success');

  showToast(`💧 Watering started! (${mode === 'manual' ? 'Manual' : 'Auto'})`, 'success');

  // Card highlight
  const card = document.getElementById('card-moisture');
  if (card) { card.style.borderColor = '#34d399'; card.style.boxShadow = '0 0 20px rgba(52,211,153,0.2)'; }

  // History event
  HISTORY.events.push({ time: new Date().toISOString(), type: 'water', msg: `Pump ON (${mode})` });

  // Stop after waterDuration
  setTimeout(() => stopWatering(), STATE.waterDuration * 1000);
}

function stopWatering() {
  STATE.pumpOn = false;
  const pumpIcon = document.getElementById('pump-icon');
  const pumpText = document.getElementById('pump-status-text');
  const pumpSince = document.getElementById('pump-since');
  if (pumpIcon) pumpIcon.classList.remove('active');
  if (pumpText) { pumpText.textContent = 'Pump Idle'; pumpText.className = 'pump-status'; }
  if (pumpSince) pumpSince.textContent = `Last run: ${STATE.lastWatered}`;

  const card = document.getElementById('card-moisture');
  if (card) { card.style.borderColor = ''; card.style.boxShadow = ''; }

  addLog(`[SYSTEM] Pump stopped after ${STATE.waterDuration}s`, 'info');
}

function manualWater() {
  triggerWatering('manual');
}

function toggleAutoMode() {
  STATE.autoMode = document.getElementById('auto-mode').checked;
  set('auto-mode-label', STATE.autoMode ? 'Auto ON' : 'Auto OFF');
  addLog(`[SYSTEM] Auto-mode ${STATE.autoMode ? 'enabled' : 'disabled'}`, 'info');
}

// ─────────────────────────────────────────────────
// 8. MQTT LOG
// ─────────────────────────────────────────────────
function addLog(msg, type = 'normal') {
  const log = document.getElementById('mqtt-log');
  if (!log) return;
  const time = new Date().toLocaleTimeString('en-US', { hour12: false });
  const entry = document.createElement('div');
  entry.className = `log-entry ${type}`;
  entry.textContent = `[${time}] ${msg}`;
  log.insertBefore(entry, log.firstChild);
  while (log.children.length > 30) log.removeChild(log.lastChild);
}

function clearLog() {
  const log = document.getElementById('mqtt-log');
  if (log) log.innerHTML = '';
}

// ─────────────────────────────────────────────────
// 9. ALERTS
// ─────────────────────────────────────────────────
function addAlert(type, title, desc, level = 'info') {
  const alert = { type, title, desc, time: new Date().toLocaleString(), level };
  ALERTS.unshift(alert);
  STATE.alertCount++;

  const badge = document.getElementById('alert-badge');
  if (badge) badge.textContent = STATE.alertCount;

  renderAlerts();
}

function renderAlerts() {
  const list = document.getElementById('alert-list');
  if (!list) return;
  if (ALERTS.length === 0) {
    list.innerHTML = '<p class="empty-state">No alerts yet — your plant is happy! 🌿</p>';
    return;
  }
  list.innerHTML = ALERTS.map(a => `
    <div class="alert-item ${a.level}">
      <div class="alert-icon">${alertIcon(a.level)}</div>
      <div class="alert-body">
        <div class="alert-title">${a.title}</div>
        <div class="alert-desc">${a.desc}</div>
        <div class="alert-time">${a.time}</div>
      </div>
    </div>`).join('');
}

function alertIcon(level) {
  return { danger: '🚨', warn: '⚠️', info: '💧', success: '✅' }[level] || '📢';
}

function clearAlerts() {
  ALERTS.length = 0;
  STATE.alertCount = 0;
  const badge = document.getElementById('alert-badge');
  if (badge) badge.textContent = 0;
  renderAlerts();
}

// ─────────────────────────────────────────────────
// 10. TOAST NOTIFICATION
// ─────────────────────────────────────────────────
let toastTimer = null;
function showToast(msg, type = 'success') {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = msg;
  toast.className = `toast ${type} show`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3500);
}

// ─────────────────────────────────────────────────
// 11. LIVE CHART UPDATE
// ─────────────────────────────────────────────────
function pushLiveChart() {
  if (!liveChart) return;
  const time = new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const MAX = 25;

  liveChart.data.labels.push(time);
  liveChart.data.datasets[0].data.push(+STATE.moisture.toFixed(1));
  liveChart.data.datasets[1].data.push(+STATE.temperature.toFixed(1));
  liveChart.data.datasets[2].data.push(+STATE.humidity.toFixed(1));

  if (liveChart.data.labels.length > MAX) {
    liveChart.data.labels.shift();
    liveChart.data.datasets.forEach(d => d.data.shift());
  }
  liveChart.update('none');
}

// ─────────────────────────────────────────────────
// 12. HISTORY DATA
// ─────────────────────────────────────────────────
function pushHistory() {
  const time = new Date().toLocaleTimeString('en-US', { hour12: false });
  const MAX = 500;

  HISTORY.labels.push(time);
  HISTORY.moisture.push(+STATE.moisture.toFixed(1));
  HISTORY.temperature.push(+STATE.temperature.toFixed(1));
  HISTORY.humidity.push(+STATE.humidity.toFixed(1));
  HISTORY.health.push(STATE.health);

  if (HISTORY.labels.length > MAX) {
    ['labels','moisture','temperature','humidity','health'].forEach(k => HISTORY[k].shift());
  }

  // Table
  HISTORY.table.unshift({
    time: new Date().toLocaleString(),
    moisture: STATE.moisture.toFixed(1),
    temp: STATE.temperature.toFixed(1),
    humidity: STATE.humidity.toFixed(1),
    health: STATE.health,
    pump: STATE.pumpOn,
  });
  if (HISTORY.table.length > 20) HISTORY.table.pop();

  STATE.reading++;
}

function updateTable() {
  const tbody = document.getElementById('data-table-body');
  if (!tbody) return;
  tbody.innerHTML = HISTORY.table.map(r => `
    <tr>
      <td>${r.time}</td>
      <td>${r.moisture}</td>
      <td>${r.temp}</td>
      <td>${r.humidity}</td>
      <td>${r.health}</td>
      <td><span class="${r.pump ? 'pump-on' : 'pump-off'}">${r.pump ? '💧 ON' : 'OFF'}</span></td>
    </tr>`).join('');
}

// ─────────────────────────────────────────────────
// 13. MAIN SIMULATION TICK
// ─────────────────────────────────────────────────
function tick() {
  const preset = PLANT_PRESETS[STATE.plantType];
  simtick(preset);
  updateDisplay();
  pushLiveChart();
  pushHistory();
  updateTable();
  checkAutoWatering();
  mqttPublish();

  // Anomaly alerts
  checkAnomalies();
}

function checkAnomalies() {
  const preset = PLANT_PRESETS[STATE.plantType];

  if (STATE.moisture < 20 && !STATE.pumpOn) {
    addLog(`[WARN] Critical moisture: ${STATE.moisture.toFixed(1)}%`, 'warn');
    addAlert('warn', '🏜️ Critical Soil Dryness', `Moisture at ${STATE.moisture.toFixed(1)}% — below danger level!`, 'danger');
    document.getElementById('card-moisture')?.classList.add('alert-blink');
    setTimeout(() => document.getElementById('card-moisture')?.classList.remove('alert-blink'), 3000);
  }
  if (STATE.temperature > preset.maxTemp + 5) {
    addLog(`[WARN] High temperature: ${STATE.temperature.toFixed(1)}°C`, 'warn');
    addAlert('warn', '🌡️ High Temperature Alert', `Temperature ${STATE.temperature.toFixed(1)}°C exceeds safe range`, 'danger');
  }
  if (STATE.humidity < preset.minHum - 10) {
    addLog(`[WARN] Low humidity: ${STATE.humidity.toFixed(1)}%`, 'warn');
    addAlert('warn', '💨 Low Humidity', `Humidity ${STATE.humidity.toFixed(1)}% is too low — consider misting`, 'warn');
  }
}

// ─────────────────────────────────────────────────
// 14. SIMULATED MQTT PUBLISH
// ─────────────────────────────────────────────────
function mqttPublish() {
  const payload = JSON.stringify({
    device: 'ESP8266-3A7F',
    topic: 'plant/sensor/data',
    ts: new Date().toISOString(),
    moisture: +STATE.moisture.toFixed(2),
    temperature: +STATE.temperature.toFixed(2),
    humidity: +STATE.humidity.toFixed(2),
    pump: STATE.pumpOn,
    health: STATE.health,
  });
  addLog(`[MQTT] plant/sensor/data → ${payload}`, 'normal');
}

// ─────────────────────────────────────────────────
// 15. CLOCK & UPTIME
// ─────────────────────────────────────────────────
function startClock() {
  function update() {
    const now = new Date();
    const el = document.getElementById('live-clock');
    if (el) el.textContent = now.toLocaleString('en-IN', {
      weekday: 'short', year: 'numeric', month: 'short',
      day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
  }
  update();
  setInterval(update, 1000);
}

function startUptime() {
  uptimeInterval = setInterval(() => {
    const elapsed = Math.floor((Date.now() - STATE.startTime) / 1000);
    const h = String(Math.floor(elapsed / 3600)).padStart(2, '0');
    const m = String(Math.floor((elapsed % 3600) / 60)).padStart(2, '0');
    const s = String(elapsed % 60).padStart(2, '0');
    set('uptime-display', `${h}:${m}:${s}`);
  }, 1000);
}

// ─────────────────────────────────────────────────
// 16. COUNTDOWN TIMER
// ─────────────────────────────────────────────────
function startCountdown() {
  STATE.nextTick = STATE.interval / 1000;
  set('next-check', STATE.nextTick + 's');

  countdownInterval = setInterval(() => {
    STATE.nextTick = Math.max(0, STATE.nextTick - 1);
    set('next-check', STATE.nextTick + 's');
    if (STATE.nextTick === 0) STATE.nextTick = STATE.interval / 1000;
  }, 1000);
}

// ─────────────────────────────────────────────────
// 17. USER CONTROLS
// ─────────────────────────────────────────────────
function showSection(name, el) {
  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  const section = document.getElementById(`section-${name}`);
  if (section) section.classList.add('active');
  if (el) el.classList.add('active');
  set('section-title', {
    dashboard: '🌱 Live Dashboard',
    history:   '📈 Plant Health History',
    alerts:    '🔔 Alert Log',
    settings:  '⚙️ System Settings',
  }[name] || '');

  if (name === 'history') {
    updateHistoryChart(document.getElementById('history-range')?.value || '24h');
  }
  if (name === 'alerts') renderAlerts();
}

function changePlant(type) {
  STATE.plantType = type;
  const names = { monstera: 'Monstera Deliciosa', cactus: 'Cactus (Opuntia)', rose: 'Rose (Hybrid Tea)', fern: 'Boston Fern' };
  STATE.plantName = names[type] || 'Unknown Plant';
  set('sidebar-plant-name', STATE.plantName);
  document.getElementById('set-plant-name').value = STATE.plantName;
  applyPlantPreset();
  showToast(`🌱 Switched to ${STATE.plantName}`, 'success');
  addLog(`[SYSTEM] Plant profile changed to: ${STATE.plantName}`, 'info');
}

function applyPlantPreset() {
  const type = document.getElementById('set-plant-type')?.value || STATE.plantType;
  STATE.plantType = type;
  const preset = PLANT_PRESETS[type];
  STATE.moistureThreshold = preset.threshold;
  document.getElementById('set-moisture-threshold').value = preset.threshold;
  document.getElementById('set-moisture-val').textContent = preset.threshold + '%';
  set('moisture-threshold', preset.threshold);
}

function updatePlantName() {
  STATE.plantName = document.getElementById('set-plant-name').value;
  set('sidebar-plant-name', STATE.plantName);
}

function updateThreshold(key, val) {
  if (key === 'moisture') {
    STATE.moistureThreshold = +val;
    document.getElementById('set-moisture-val').textContent = val + '%';
    set('moisture-threshold', val);
  }
  if (key === 'duration') {
    STATE.waterDuration = +val;
    document.getElementById('set-duration-val').textContent = val + 's';
  }
}

function updateInterval(val) {
  STATE.interval = val * 1000;
  document.getElementById('set-interval-val').textContent = val + 's';
  clearInterval(simInterval);
  clearInterval(countdownInterval);
  STATE.nextTick = +val;
  simInterval = setInterval(tick, STATE.interval);
  startCountdown();
  addLog(`[SYSTEM] Update interval changed to ${val}s`, 'info');
}

function toggleDrought() {
  STATE.droughtMode = document.getElementById('sim-drought').checked;
  if (STATE.droughtMode) {
    document.getElementById('sim-overwater').checked = false;
    STATE.overwaterMode = false;
    showToast('🏜️ Drought simulation ON', 'warn');
    addLog('[SIM] Drought mode activated', 'warn');
  }
}

function toggleOverwater() {
  STATE.overwaterMode = document.getElementById('sim-overwater').checked;
  if (STATE.overwaterMode) {
    document.getElementById('sim-drought').checked = false;
    STATE.droughtMode = false;
    showToast('🌊 Overwater simulation ON', 'warn');
    addLog('[SIM] Overwater mode activated', 'warn');
  }
}

// ─────────────────────────────────────────────────
// 18. SEED INITIAL HISTORY (24h back-fill)
// ─────────────────────────────────────────────────
function seedHistory() {
  const preset = PLANT_PRESETS[STATE.plantType];
  const now = Date.now();
  const pts = 120; // 2 min intervals → 4 hours of data
  const intervalMs = 2 * 60 * 1000;

  let m = 60, t = 24, h = 60;
  for (let i = pts; i >= 0; i--) {
    const ts = new Date(now - i * intervalMs);
    const label = ts.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' });
    m = Math.min(95, Math.max(5, m + (Math.random() - 0.48) * 3));
    t = Math.min(preset.maxTemp + 2, Math.max(preset.minTemp - 1, t + (Math.random() - 0.5) * 0.5));
    h = Math.min(90, Math.max(25, h + (Math.random() - 0.5) * 1.5));

    HISTORY.labels.push(label);
    HISTORY.moisture.push(+m.toFixed(1));
    HISTORY.temperature.push(+t.toFixed(1));
    HISTORY.humidity.push(+h.toFixed(1));

    let score = 100;
    if (m < preset.threshold) score -= (preset.threshold - m) * 1.2;
    if (t > preset.maxTemp)   score -= (t - preset.maxTemp) * 2;
    if (h < preset.minHum)    score -= (preset.minHum - h) * 0.5;
    HISTORY.health.push(Math.max(0, Math.min(100, Math.round(score))));

    HISTORY.table.unshift({
      time: ts.toLocaleString(),
      moisture: m.toFixed(1),
      temp: t.toFixed(1),
      humidity: h.toFixed(1),
      health: Math.max(0, Math.min(100, Math.round(score))),
      pump: m < preset.threshold,
    });
  }
}

// ─────────────────────────────────────────────────
// 19. BOOT SEQUENCE
// ─────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', () => {
  addLog('[BOOT] 🔌 PlantIQ Monitor v2.0 initializing...', 'info');
  addLog('[BOOT] Connecting to MQTT broker.hivemq.com...', 'normal');
  addLog('[BOOT] Subscribing to: plant/sensor/data, plant/control/#', 'normal');

  setTimeout(() => {
    addLog('[BOOT] ✅ MQTT connection established', 'info');
    addLog('[BOOT] ESP8266-3A7F device online', 'info');
    addLog('[BOOT] DHT11 sensor OK | Soil moisture sensor OK | Relay module OK', 'info');

    seedHistory();
    initLiveChart();
    initHistoryCharts();
    updateTable();
    updateDisplay();
    startClock();
    startUptime();
    startCountdown();

    simInterval = setInterval(tick, STATE.interval);
    addLog('[SYSTEM] ✅ All systems operational — monitoring started', 'info');

    showToast('🌱 PlantIQ Dashboard online!', 'success');
    addAlert('info', '🚀 System Started', 'PlantIQ Monitor v2.0 is now running. All sensors active.', 'success');
  }, 600);
});
