/* ─────────────────────────────────────────────
   WakeStop — app.js
   Proximity alarm PWA
───────────────────────────────────────────── */

'use strict';

// ── State ─────────────────────────────────────
const state = {
  destinations: [],       // { id, name, lat, lng, radius, sound, active, triggered }
  monitoring:   false,
  currentPos:   null,     // { lat, lng, accuracy }
  watchId:      null,
  wakeLock:     null,
  selectedDest: null,     // search result picked in form
  alertSound:   'Chime',
  activeAlarm:  null,
};

// Persisted keys
const STORAGE_KEY = 'wakestop_destinations';

// ── Haversine distance (km) ───────────────────
function distanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1 * Math.PI / 180)
    * Math.cos(lat2 * Math.PI / 180)
    * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatDist(km) {
  if (km == null) return '—';
  if (km < 1)     return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(1)} km`;
}

// ── Audio ─────────────────────────────────────
function playSound(type) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc  = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    const t = ctx.currentTime;

    switch (type) {
      case 'Chime':
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, t);
        osc.frequency.exponentialRampToValueAtTime(440, t + 0.6);
        gain.gain.setValueAtTime(0.5, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
        osc.start(t); osc.stop(t + 1.2);
        break;

      case 'Bell':
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(1200, t);
        gain.gain.setValueAtTime(0.6, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 1.8);
        osc.start(t); osc.stop(t + 1.8);
        break;

      case 'Buzz':
        osc.type = 'square';
        osc.frequency.setValueAtTime(200, t);
        gain.gain.setValueAtTime(0.3, t);
        gain.gain.setValueAtTime(0.3, t + 0.15);
        gain.gain.setValueAtTime(0,   t + 0.3);
        gain.gain.setValueAtTime(0.3, t + 0.45);
        gain.gain.setValueAtTime(0,   t + 0.6);
        osc.start(t); osc.stop(t + 0.65);
        break;

      case 'Alarm':
      default:
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(600, t);
        osc.frequency.setValueAtTime(400, t + 0.25);
        osc.frequency.setValueAtTime(600, t + 0.5);
        osc.frequency.setValueAtTime(400, t + 0.75);
        gain.gain.setValueAtTime(0.4, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 1.1);
        osc.start(t); osc.stop(t + 1.1);
        break;
    }
  } catch (e) {
    console.warn('Audio error:', e);
  }
}

// ── Wake Lock (keep screen on — Android) ──────
async function requestWakeLock() {
  if ('wakeLock' in navigator) {
    try {
      state.wakeLock = await navigator.wakeLock.request('screen');
      state.wakeLock.addEventListener('release', () => {
        // Re-acquire if still monitoring
        if (state.monitoring) requestWakeLock();
      });
    } catch (e) {
      console.warn('Wake lock failed:', e);
    }
  }
}

function releaseWakeLock() {
  if (state.wakeLock) {
    state.wakeLock.release();
    state.wakeLock = null;
  }
}

// ── Persistence ───────────────────────────────
function saveDests() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.destinations));
  } catch (e) {}
}

function loadDests() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      state.destinations = JSON.parse(raw);
      // Reset triggered flags on load
      state.destinations.forEach(d => { d.triggered = false; });
    }
  } catch (e) {}
}

// ── Proximity check ───────────────────────────
function checkProximity(pos) {
  state.destinations.forEach(dest => {
    if (!dest.active || dest.triggered) return;
    const d = distanceKm(pos.lat, pos.lng, dest.lat, dest.lng);
    dest._dist = d;

    if (d <= dest.radius) {
      dest.triggered = true;
      saveDests();
      triggerAlarm(dest, d);
    }
  });
  renderDestList();
}

function triggerAlarm(dest, dist) {
  state.activeAlarm = dest;

  // Sound
  playSound(dest.sound);

  // Vibrate (if supported)
  if (navigator.vibrate) {
    navigator.vibrate([500, 200, 500, 200, 1000]);
  }

  // Notification (if permission granted)
  if (Notification.permission === 'granted') {
    new Notification('WakeStop — Wake Up!', {
      body: `You're ${formatDist(dist)} from ${dest.name}`,
      icon: 'icons/icon-192.png',
      tag:  'wakestop-alert',
      requireInteraction: true,
    });
  }

  // Pulse animation
  firePulse();

  // UI banner
  renderAlarmBanner(dest, dist);
}

// ── GPS monitoring ────────────────────────────
function startMonitoring() {
  if (!navigator.geolocation) {
    alert('Geolocation is not supported by your browser.');
    return;
  }

  // Request notification permission
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission();
  }

  state.monitoring = true;
  requestWakeLock();

  const options = {
    enableHighAccuracy: true,
    maximumAge:         10000,
    timeout:            15000,
  };

  state.watchId = navigator.geolocation.watchPosition(
    pos => {
      state.currentPos = {
        lat:      pos.coords.latitude,
        lng:      pos.coords.longitude,
        accuracy: pos.coords.accuracy,
      };
      renderGPS();
      checkProximity(state.currentPos);
    },
    err => {
      console.warn('GPS error:', err.message);
      renderGPS(err.message);
    },
    options
  );

  renderMonitorBtn();
}

function stopMonitoring() {
  state.monitoring = false;
  if (state.watchId !== null) {
    navigator.geolocation.clearWatch(state.watchId);
    state.watchId = null;
  }
  releaseWakeLock();
  // Reset triggered so alarms can re-fire on next session
  state.destinations.forEach(d => { d.triggered = false; });
  saveDests();
  renderMonitorBtn();
  renderGPS();
}

// ── Geocoding via Nominatim (free, no key) ────
let searchTimer = null;

async function geocodeSearch(query) {
  if (!query || query.length < 2) return [];
  try {
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=6&addressdetails=0`;
    const res  = await fetch(url, { headers: { 'Accept-Language': 'en' } });
    const data = await res.json();
    return data.map(r => ({
      name: r.display_name.split(',').slice(0, 3).join(', '),
      lat:  parseFloat(r.lat),
      lng:  parseFloat(r.lon),
    }));
  } catch (e) {
    return [];
  }
}

// ── Pulse animation ───────────────────────────
function firePulse() {
  const overlay = document.getElementById('pulse-overlay');
  overlay.innerHTML = '';
  [0, 1, 2].forEach(i => {
    const ring = document.createElement('div');
    const size = 160 + i * 100;
    ring.style.cssText = `
      position:absolute; width:${size}px; height:${size}px;
      border-radius:50%; border:2px solid #4ade80; opacity:0;
      animation: pulseRing 1.6s ease-out ${i * 0.35}s forwards;
    `;
    overlay.appendChild(ring);
  });
  // Clear after animation
  setTimeout(() => { overlay.innerHTML = ''; }, 2800);
}

// ── Render helpers ────────────────────────────
function renderMonitorBtn() {
  const btn = document.getElementById('monitor-btn');
  const lbl = document.getElementById('status-label');

  if (state.monitoring) {
    btn.textContent = '◉ MONITORING ACTIVE — TAP TO STOP';
    btn.className   = 'active';
    lbl.textContent = '● ACTIVE';
    lbl.style.color = '#4ade80';
    lbl.classList.add('blinking');
  } else {
    btn.textContent = '▶ START MONITORING';
    btn.className   = 'idle';
    lbl.textContent = '○ IDLE';
    lbl.style.color = 'var(--text3)';
    lbl.classList.remove('blinking');
  }
}

function renderGPS(errMsg) {
  const badge = document.getElementById('gps-badge');
  const coords = document.getElementById('gps-coords');

  if (!state.monitoring && !state.currentPos) {
    badge.style.display = 'none';
    return;
  }

  badge.style.display = 'block';
  if (errMsg) {
    coords.textContent = `⚠ ${errMsg}`;
  } else if (state.currentPos) {
    const { lat, lng, accuracy } = state.currentPos;
    coords.textContent = `${lat.toFixed(5)}°N  ${lng.toFixed(5)}°E  ±${Math.round(accuracy || 0)}m`;
  } else {
    coords.textContent = 'acquiring…';
  }
}

function renderAlarmBanner(dest, dist) {
  const banner = document.getElementById('alarm-banner');
  document.getElementById('alarm-name').textContent = dest.name;
  document.getElementById('alarm-sub').textContent =
    `Within ${dest.radius} km radius · ${formatDist(dist)} away · ${dest.sound} fired`;
  banner.style.display = 'block';
}

function renderDestList() {
  const list  = document.getElementById('dest-list');
  const empty = document.getElementById('empty-state');
  const label = document.getElementById('dest-label');

  label.textContent = `SAVED DESTINATIONS (${state.destinations.length})`;
  empty.style.display = state.destinations.length ? 'none' : 'block';

  // Rebuild cards
  list.innerHTML = '';
  state.destinations.forEach(dest => {
    const dist = dest._dist;
    const near = dist != null && dist <= dest.radius;

    // Distance colour
    let distColor = 'var(--text)';
    if (near) distColor = 'var(--green)';
    else if (dist != null && dist <= dest.radius * 3) distColor = 'var(--yellow)';

    const card = document.createElement('div');
    card.className = `dest-card${near ? ' near' : ''}`;
    card.dataset.id = dest.id;

    card.innerHTML = `
      <div class="scan-line"></div>
      <div class="dest-top">
        <div>
          <div class="dest-name">${escHtml(dest.name)}</div>
          <div class="dest-meta">
            Alert at ${dest.radius} km · ${dest.sound}
            ${dest.triggered ? '<span class="dest-triggered">✓ TRIGGERED</span>' : ''}
          </div>
        </div>
        <div class="dest-dist">
          <div class="dest-dist-val" style="color:${distColor}">${formatDist(dist)}</div>
          <div class="dest-dist-label">DISTANCE</div>
        </div>
      </div>
      <div class="dest-actions">
        <button class="btn-toggle ${dest.active ? 'on' : 'off'}" data-action="toggle" data-id="${dest.id}">
          ${dest.active ? '● ACTIVE' : '○ PAUSED'}
        </button>
        <button class="btn-remove" data-action="remove" data-id="${dest.id}">✕ REMOVE</button>
      </div>
    `;
    list.appendChild(card);
  });
}

function escHtml(s) {
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

// ── Add form ──────────────────────────────────
function openAddForm() {
  document.getElementById('add-btn').style.display  = 'none';
  document.getElementById('add-form').style.display = 'block';
  document.getElementById('search-input').focus();
}

function closeAddForm() {
  document.getElementById('add-btn').style.display  = 'block';
  document.getElementById('add-form').style.display = 'none';
  document.getElementById('search-input').value   = '';
  document.getElementById('search-results').style.display = 'none';
  document.getElementById('search-results').innerHTML = '';
  document.getElementById('selected-label').style.display = 'none';
  document.getElementById('radius-slider').value = 5;
  document.getElementById('radius-val').textContent = '5 km';
  document.getElementById('save-btn').className = 'unready';
  document.getElementById('save-btn').disabled = true;
  // Reset sound to Chime
  document.querySelectorAll('.sound-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.sound === 'Chime');
  });
  state.alertSound   = 'Chime';
  state.selectedDest = null;
}

function setSelectedDest(dest) {
  state.selectedDest = dest;
  document.getElementById('search-input').value = dest.name;
  document.getElementById('search-results').style.display = 'none';
  document.getElementById('selected-label').textContent  = `✓ ${dest.name}`;
  document.getElementById('selected-label').style.display = 'block';
  document.getElementById('save-btn').className = 'ready';
  document.getElementById('save-btn').disabled  = false;
}

function saveDestination() {
  if (!state.selectedDest) return;
  const radius = parseFloat(document.getElementById('radius-slider').value);
  const newDest = {
    id:        Date.now(),
    name:      state.selectedDest.name,
    lat:       state.selectedDest.lat,
    lng:       state.selectedDest.lng,
    radius,
    sound:     state.alertSound,
    active:    true,
    triggered: false,
    _dist:     state.currentPos
      ? distanceKm(state.currentPos.lat, state.currentPos.lng, state.selectedDest.lat, state.selectedDest.lng)
      : null,
  };
  state.destinations.push(newDest);
  saveDests();
  closeAddForm();
  renderDestList();
}

// ── Event delegation ──────────────────────────
document.addEventListener('click', e => {
  const action = e.target.dataset.action;
  const id     = e.target.dataset.id ? parseInt(e.target.dataset.id) : null;

  if (action === 'toggle') {
    const dest = state.destinations.find(d => d.id === id);
    if (dest) { dest.active = !dest.active; dest.triggered = false; saveDests(); renderDestList(); }
  }

  if (action === 'remove') {
    state.destinations = state.destinations.filter(d => d.id !== id);
    saveDests(); renderDestList();
  }
});

// Monitor button
document.getElementById('monitor-btn').addEventListener('click', () => {
  state.monitoring ? stopMonitoring() : startMonitoring();
});

// Dismiss alarm
document.getElementById('dismiss-btn').addEventListener('click', () => {
  document.getElementById('alarm-banner').style.display = 'none';
  state.activeAlarm = null;
});

// Add / Cancel
document.getElementById('add-btn').addEventListener('click', openAddForm);
document.getElementById('cancel-btn').addEventListener('click', closeAddForm);

// Save
document.getElementById('save-btn').addEventListener('click', saveDestination);

// Search input
document.getElementById('search-input').addEventListener('input', e => {
  const q = e.target.value.trim();
  state.selectedDest = null;
  document.getElementById('selected-label').style.display = 'none';
  document.getElementById('save-btn').className = 'unready';
  document.getElementById('save-btn').disabled  = true;

  clearTimeout(searchTimer);
  if (!q) {
    document.getElementById('search-results').style.display = 'none';
    return;
  }
  searchTimer = setTimeout(async () => {
    const results = await geocodeSearch(q);
    const container = document.getElementById('search-results');
    container.innerHTML = '';
    if (!results.length) {
      container.innerHTML = '<div class="search-item" style="opacity:0.5;cursor:default">No results found</div>';
    } else {
      results.forEach(r => {
        const el = document.createElement('div');
        el.className = 'search-item';
        el.textContent = '◎ ' + r.name;
        el.addEventListener('click', () => setSelectedDest(r));
        container.appendChild(el);
      });
    }
    container.style.display = 'block';
  }, 450);
});

// Radius slider
document.getElementById('radius-slider').addEventListener('input', e => {
  const v = parseFloat(e.target.value);
  document.getElementById('radius-val').textContent =
    v < 1 ? `${v * 1000} m` : `${v} km`;
});

// Sound buttons
document.getElementById('sound-picker').addEventListener('click', e => {
  if (!e.target.classList.contains('sound-btn')) return;
  document.querySelectorAll('.sound-btn').forEach(b => b.classList.remove('active'));
  e.target.classList.add('active');
  state.alertSound = e.target.dataset.sound;
  playSound(state.alertSound);
});

// ── PWA Install ───────────────────────────────
let deferredPrompt = null;

window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredPrompt = e;
  document.getElementById('install-banner').style.display = 'block';
});

document.getElementById('install-btn').addEventListener('click', async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  const { outcome } = await deferredPrompt.userChoice;
  deferredPrompt = null;
  if (outcome === 'accepted') {
    document.getElementById('install-banner').style.display = 'none';
  }
});

window.addEventListener('appinstalled', () => {
  document.getElementById('install-banner').style.display = 'none';
});

// ── iOS hint ──────────────────────────────────
function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function isInStandaloneMode() {
  return window.matchMedia('(display-mode: standalone)').matches
    || window.navigator.standalone;
}

if (isIos() && !isInStandaloneMode()) {
  document.getElementById('ios-hint').style.display = 'block';
}

// ── Re-acquire Wake Lock on tab visibility ────
document.addEventListener('visibilitychange', () => {
  if (state.monitoring && document.visibilityState === 'visible' && !state.wakeLock) {
    requestWakeLock();
  }
});

// ── Service Worker registration ───────────────
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js')
      .then(reg => console.log('SW registered:', reg.scope))
      .catch(err => console.warn('SW failed:', err));
  });
}

// ── Init ──────────────────────────────────────
loadDests();
renderDestList();
renderMonitorBtn();
