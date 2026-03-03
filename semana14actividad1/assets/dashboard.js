/* ═══════════════════════════════════════════════════════
   EdgeGuard IoT Dashboard — Simulation & Logic Engine
   UIDE · Semana 14 · Tecnologías Emergentes 2026
═══════════════════════════════════════════════════════ */

// ─── Section Navigation ───────────────────────────────
function showSection(id, el) {
  document.querySelectorAll('.section').forEach(s => {
    s.classList.add('hidden');
    s.classList.remove('active');
  });
  const target = document.getElementById(id);
  if (target) { target.classList.remove('hidden'); target.classList.add('active'); }

  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  if (el) el.classList.add('active');
}

// ─── Metrics State ────────────────────────────────────
const state = {
  temperature: 24,
  latencyHistory: [],
  tempHistory: [],
  msgReceived: 0,
  msgOk: 0,
  msgRetry: 0,
  msgLost: 0,
  esp32Online:   true,
  gatewayOnline: true,
  brokerOnline:  true,
  uptimeESP32:   100,
  uptimeGW:      100,
  uptimeBroker:  100,
  startTime:     Date.now(),
  simDisconnect: false,
};

// ─── Latency Chart ────────────────────────────────────
let latencyChart, backoffChart;

function initCharts() {
  const lCtx = document.getElementById('latencyChart');
  if (!lCtx) return;

  const commonOpts = {
    responsive: true,
    animation: { duration: 300 },
    plugins: { legend: { display: false } },
    scales: {
      x: { display: false },
      y: {
        grid: { color: 'rgba(255,255,255,0.05)' },
        ticks: { color: '#94a3b8', font: { size: 11 } },
      }
    }
  };

  latencyChart = new Chart(lCtx, {
    type: 'line',
    data: {
      labels: [],
      datasets: [
        {
          label: 'Latencia RTT (ms)',
          data: [],
          borderColor: '#38bdf8',
          backgroundColor: 'rgba(56,189,248,0.08)',
          borderWidth: 2,
          tension: 0.4,
          fill: true,
          pointRadius: 2,
        },
        {
          label: 'Umbral crítico',
          data: [],
          borderColor: '#f59e0b',
          borderDash: [5, 5],
          borderWidth: 1,
          pointRadius: 0,
          fill: false,
        }
      ]
    },
    options: {
      ...commonOpts,
      scales: {
        ...commonOpts.scales,
        y: { ...commonOpts.scales.y, min: 0, max: 250 }
      }
    }
  });
}

// ─── Simulated MQTT Data Generator ────────────────────
function generateTemperature() {
  const noise = (Math.random() - 0.5) * 1.5;
  state.temperature = Math.min(45, Math.max(18, state.temperature + noise));
  return parseFloat(state.temperature.toFixed(1));
}

function generateLatency(online) {
  if (!online) return null;
  const base = 12 + Math.random() * 30;
  const spike = Math.random() < 0.08 ? Math.random() * 140 : 0;
  return parseFloat((base + spike).toFixed(1));
}

// ─── Update Gauge ─────────────────────────────────────
function updateGauge(temp) {
  const arc = document.getElementById('gauge-arc');
  const val = document.getElementById('gauge-val');
  if (!arc || !val) return;

  // SVG arc: total length ≈ 283, map 0-50°C
  const pct    = Math.min(Math.max(temp / 50, 0), 1);
  const offset = 283 - (pct * 283);
  arc.style.strokeDashoffset = offset;
  val.textContent = temp.toFixed(1);
}

// ─── Update Status Badges ─────────────────────────────
function updateDeviceStatus() {
  const devices = [
    { key:'esp32',   dot:'dot-esp32',   status:'esp32-status',   online:state.esp32Online },
    { key:'gateway', dot:'dot-gateway', status:'gateway-status', online:state.gatewayOnline },
    { key:'broker',  dot:'dot-broker',  status:'broker-status',  online:state.brokerOnline },
  ];

  devices.forEach(d => {
    const dot = document.getElementById(d.dot);
    const sts = document.getElementById(d.status);
    if (!dot || !sts) return;

    dot.className = 'status-dot ' + (d.online ? 'dot-green pulse' : 'dot-red');
    sts.textContent = d.online ? 'ONLINE' : 'OFFLINE';
    sts.style.color = d.online ? 'var(--green)' : 'var(--red)';
  });
}

// ─── Uptime Bars ──────────────────────────────────────
function updateUptimeBars() {
  const fields = [
    { bar:'esp32-upbar',  pct:'esp32-uptime',  val:state.uptimeESP32 },
    { bar:'gw-upbar',     pct:'gw-uptime',      val:state.uptimeGW },
    { bar:'broker-upbar', pct:'broker-uptime',  val:state.uptimeBroker },
  ];
  fields.forEach(f => {
    const bar = document.getElementById(f.bar);
    const pct = document.getElementById(f.pct);
    if (bar) bar.style.width = Math.max(0, f.val) + '%';
    if (pct) pct.textContent = Math.max(0, f.val).toFixed(1) + '%';
  });
}

// ─── MQTT Log ─────────────────────────────────────────
const logContainer = () => document.getElementById('mqtt-log');

function addLog(type, topic, payload) {
  const el = logContainer();
  if (!el) return;
  const now = new Date();
  const ts  = now.toTimeString().slice(0,8);
  const div = document.createElement('div');
  div.className = 'log-entry';

  if (type === 'msg') {
    div.innerHTML = `<span class="log-time">[${ts}]</span><span class="log-topic">${topic}</span><span class="log-payload">${payload}</span>`;
  } else if (type === 'warn') {
    div.innerHTML = `<span class="log-time">[${ts}]</span><span class="log-warn">⚠ ${topic}: ${payload}</span>`;
  } else {
    div.innerHTML = `<span class="log-time">[${ts}]</span><span class="log-err">✖ ${topic}: ${payload}</span>`;
  }
  el.appendChild(div);
  el.scrollTop = el.scrollHeight;

  // max 80 entries
  while (el.children.length > 80) el.removeChild(el.firstChild);
}

function clearLog() {
  const el = logContainer();
  if (el) el.innerHTML = '';
}

// ─── Temperature Stats ────────────────────────────────
function updateTempStats(temp) {
  state.tempHistory.push(temp);
  if (state.tempHistory.length > 60) state.tempHistory.shift();
  const mn = Math.min(...state.tempHistory).toFixed(1);
  const mx = Math.max(...state.tempHistory).toFixed(1);
  const av = (state.tempHistory.reduce((a,b)=>a+b,0)/state.tempHistory.length).toFixed(1);
  const setT = (id, v) => { const el=document.getElementById(id); if(el) el.textContent=v; };
  setT('temp-min', mn);
  setT('temp-max', mx);
  setT('temp-avg', av);
}

// ─── Message Stats ────────────────────────────────────
function updateMsgStats(ok, retry, lost) {
  state.msgReceived += ok + retry + lost;
  state.msgOk       += ok;
  state.msgRetry    += retry;
  state.msgLost     += lost;

  const setEl = (id, v) => { const el=document.getElementById(id); if(el) el.textContent=v; };
  setEl('msg-received', state.msgReceived);
  setEl('msg-ok',       state.msgOk);
  setEl('msg-retry',    state.msgRetry);
  setEl('msg-lost',     state.msgLost);

  const lossRate = state.msgReceived > 0
    ? ((state.msgLost / state.msgReceived) * 100).toFixed(1)
    : 0;
  const lr = document.getElementById('loss-rate');
  const lf = document.getElementById('loss-bar-fill');
  if (lr) lr.textContent = lossRate + '%';
  if (lf) lf.style.width = Math.min(lossRate * 3, 100) + '%';
}

// ─── Heartbeat Timestamp ──────────────────────────────
function updateHeartbeat() {
  const el = document.getElementById('last-heartbeat');
  if (el) el.textContent = new Date().toTimeString().slice(0,8);
}

// ─── Main Simulation Tick ─────────────────────────────
function tick() {
  const allOnline = state.esp32Online && state.gatewayOnline && state.brokerOnline;

  const temp    = generateTemperature();
  const latency = generateLatency(allOnline);
  const ts      = new Date().toTimeString().slice(0,8);

  // Temperature
  updateGauge(temp);
  updateTempStats(temp);

  // Latency chart update
  if (latencyChart) {
    const labels = latencyChart.data.labels;
    labels.push(ts);
    if (labels.length > 20) labels.shift();

    const ds0 = latencyChart.data.datasets[0].data;
    ds0.push(latency || 0);
    if (ds0.length > 20) ds0.shift();

    const ds1 = latencyChart.data.datasets[1].data;
    ds1.push(150);
    if (ds1.length > 20) ds1.shift();

    latencyChart.update('none');
  }

  // Latency badge
  const lb = document.getElementById('latency-badge');
  if (lb) {
    if (latency !== null) {
      lb.textContent = latency + ' ms';
      lb.style.color = latency > 150 ? 'var(--red)' : latency > 80 ? 'var(--amber)' : 'var(--accent)';
    } else {
      lb.textContent = '— ms';
      lb.style.color = 'var(--red)';
    }
  }

  // Uptime decay when offline
  if (!state.esp32Online)   state.uptimeESP32   = Math.max(0, state.uptimeESP32   - 0.3);
  if (!state.gatewayOnline) state.uptimeGW       = Math.max(0, state.uptimeGW       - 0.5);
  if (!state.brokerOnline)  state.uptimeBroker   = Math.max(0, state.uptimeBroker   - 0.2);
  updateUptimeBars();
  updateDeviceStatus();

  // MQTT log + stats
  if (allOnline) {
    const rand = Math.random();
    if (rand < 0.08) {
      addLog('warn', 'mqtt/qos', 'Retransmisión QoS1 detectada');
      updateMsgStats(0, 1, 0);
    } else if (rand < 0.03) {
      addLog('error', 'mqtt/timeout', 'Mensaje perdido — sin ACK');
      updateMsgStats(0, 0, 1);
    } else {
      addLog('msg', 'sensors/esp32/temperature', `{"temp":${temp},"ts":${Date.now()}}`);
      updateMsgStats(1, 0, 0);
    }
    updateHeartbeat();
  } else {
    addLog('error', 'connection', state.gatewayOnline ? 'ESP32 no responde' : 'Gateway OFFLINE — LWT publicado');
    updateMsgStats(0, 0, 1);
  }
}

// ─── Simulate Disconnect / Reconnect ─────────────────
function simulateDisconnect() {
  state.gatewayOnline = false;
  state.esp32Online   = false;
  addLog('error', 'GATEWAY',   '🔴 Desconexión inesperada (simulada)');
  addLog('warn',  'BROKER LWT','Publicando: gateway/status = "offline"');
  updateDeviceStatus();
}

function simulateReconnect() {
  state.gatewayOnline = true;
  state.esp32Online   = true;
  state.uptimeGW      = Math.max(state.uptimeGW, 60);
  state.uptimeESP32   = Math.max(state.uptimeESP32, 60);
  addLog('msg', 'GATEWAY', '🟢 Reconectado. Publicando: gateway/status = "online"');
  updateDeviceStatus();
}

// ─── Backoff Exponential Demo ─────────────────────────
let backoffRunning = false;
let backoffTimeout = null;
const backoffChartData = { labels:[], delays:[] };

function resetBackoff() {
  if (backoffTimeout) { clearTimeout(backoffTimeout); backoffTimeout = null; }
  backoffRunning = false;
  const viz = document.getElementById('backoff-viz');
  if (viz) viz.innerHTML = '';
  backoffChartData.labels = [];
  backoffChartData.delays = [];
  if (backoffChart) {
    backoffChart.data.labels = [];
    backoffChart.data.datasets[0].data = [];
    backoffChart.update();
  }
  const btn = document.getElementById('btn-backoff');
  if (btn) btn.textContent = '▶ Ejecutar Simulación';
}

function initBackoffChart() {
  const canvas = document.getElementById('backoffChart');
  if (!canvas || backoffChart) return;
  backoffChart = new Chart(canvas, {
    type: 'bar',
    data: {
      labels: [],
      datasets: [{
        label: 'Tiempo de espera (s)',
        data: [],
        backgroundColor: (ctx) => {
          const v = ctx.raw;
          if (v === null) return 'rgba(34,197,94,0.6)';
          return v >= 300 ? 'rgba(245,158,11,0.7)' : 'rgba(56,189,248,0.6)';
        },
        borderColor: (ctx) => {
          const v = ctx.raw;
          if (v === null) return '#22c55e';
          return v >= 300 ? '#f59e0b' : '#38bdf8';
        },
        borderWidth: 1,
        borderRadius: 4,
      }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: ctx => ctx.raw === null ? '✅ Conectado!' : ctx.raw + 's' } }
      },
      scales: {
        x: { ticks:{ color:'#94a3b8', font:{size:11} }, grid:{ display:false } },
        y: { ticks:{ color:'#94a3b8' }, grid:{ color:'rgba(255,255,255,0.05)' },
             title:{ display:true, text:'Espera (s)', color:'#94a3b8' } }
      }
    }
  });
}

function runBackoffDemo() {
  if (backoffRunning) return;
  backoffRunning = true;
  initBackoffChart();

  const btn = document.getElementById('btn-backoff');
  if (btn) btn.textContent = '⏳ Ejecutando...';

  const BASE    = 1, MULT = 2, MAX = 300;
  let delay     = BASE;
  let attempt   = 0;
  const maxAttempts = 9;  // show 9 attempts then succeed

  const viz = document.getElementById('backoff-viz');

  function step() {
    attempt++;
    const isLast = attempt > maxAttempts;

    if (isLast) {
      // Success bar
      const bar = document.createElement('div');
      bar.className = 'backoff-bar';
      bar.innerHTML = `<div class="bb-fill bb-ok" style="height:30px"></div>
                       <div class="bb-label">✅</div>
                       <div class="bb-attempt">OK!</div>`;
      if (viz) viz.appendChild(bar);

      if (backoffChart) {
        backoffChart.data.labels.push(`#${attempt}`);
        backoffChart.data.datasets[0].data.push(0);
        backoffChart.update();
      }

      const btn = document.getElementById('btn-backoff');
      if (btn) btn.textContent = '✅ Completado';
      backoffRunning = false;
      return;
    }

    const jitter = (Math.random() - 0.5) * 0.25 * delay;
    const actual = parseFloat((delay + jitter).toFixed(1));
    const cappedDelay = Math.min(actual, MAX);
    const barH   = Math.min(cappedDelay / MAX * 120, 120);

    const bar = document.createElement('div');
    bar.className = 'backoff-bar';
    bar.style.opacity = '0';
    bar.innerHTML = `<div class="bb-fill" style="height:${barH}px"></div>
                     <div class="bb-label">${cappedDelay}s</div>
                     <div class="bb-attempt">#${attempt}</div>`;
    if (viz) viz.appendChild(bar);
    setTimeout(() => { bar.style.transition='opacity .3s'; bar.style.opacity='1'; }, 50);

    if (backoffChart) {
      backoffChart.data.labels.push(`#${attempt}`);
      backoffChart.data.datasets[0].data.push(cappedDelay);
      backoffChart.update();
    }

    // next delay
    delay = Math.min(delay * MULT, MAX);
    backoffTimeout = setTimeout(step, Math.min(cappedDelay * 400, 2500));
  }

  step();
}

// ─── Init ─────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  initCharts();
  tick();
  setInterval(tick, 2000);
  addLog('msg', 'system/boot', '🟢 Panel de diagnóstico iniciado. Simulación MQTT activa.');
  addLog('msg', 'gateway/status', '"online" — LWT registrado en broker');
});
