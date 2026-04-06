const API = location.origin;
let habits = [];
let doneSets = {};
let calYear = new Date().getFullYear();
let prevScreen = 'home';
let selIcon = '🎯';
let selColor = '#667eea';
let selFreq = 'daily';

const ICONS = ['🎯','🏋️','📚','💧','🧘','🍎','✍️','💤','🏃','🎸','📖','💪','🧠','🌅','🏆','🌿'];
const COLORS = [
  '#667eea','#2d8cf0','#34c759','#ff9500','#ff3b30',
  '#af52de','#5ac8fa','#ff2d55','#764ba2','#007aff','#30d158','#ffd60a'
];
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const DOW = ['M','T','W','T','F','S','S'];

document.addEventListener('DOMContentLoaded', () => { initAddScreen(); load(); });

async function load() {
  habits = await fetch(`${API}/api/habits`).then(r => r.json());
  doneSets = {};
  for (const h of habits) {
    try {
      const cs = await fetch(`${API}/api/completions/${h.id}`).then(r => r.json());
      doneSets[h.id] = new Set(cs.filter(c => c.completed === 1).map(c => c.date));
    } catch { doneSets[h.id] = new Set(); }
  }
  drawHome();
  renderCal();
}

function drawHome() {
  const today = toDateStr(new Date());
  const total = habits.length;
  let done = 0;
  for (const h of habits) { if (doneSets[h.id]?.has(today)) done++; }
  const pct = total ? Math.round((done / total) * 100) : 0;

  // Greeting
  const hr = new Date().getHours();
  const greet = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  document.getElementById('greeting').textContent = greet;
  document.getElementById('greet-date').textContent = new Date().toLocaleDateString('en-US', { weekday:'long', month:'long', day:'numeric' });

  // Subtitle
  const sub = pct === 100 && total > 0 ? 'All done!' : `${done} of ${total} completed`;
  document.getElementById('hero-sub').textContent = sub;

  // Ring
  const circ = 2 * Math.PI * 24; // ~150.8
  const offset = circ - (pct / 100) * circ;
  document.getElementById('ring').style.strokeDashoffset = offset;
  document.getElementById('ring-pct').textContent = pct + '%';

  // Habit cards
  const el = document.getElementById('habit-list');
  if (!total) {
    el.innerHTML = `<div class="empty"><div class="empty-icon">🌱</div><p>No habits yet</p><small>Tap + to start tracking</small></div>`;
    return;
  }

  // Build dot grid: last 7 days
  const days = [];
  const now = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now); d.setDate(now.getDate() - i);
    const ds = toDateStr(d);
    days.push({ date: ds, isToday: ds === today });
  }

  el.innerHTML = habits.map((h, i) => {
    const color = h.color || '#667eea';
    const icon = h.icon || '🎯';
    const on = doneSets[h.id]?.has(today);
    return `
    <div class="habit-card" style="animation-delay:${i * 50}ms">
      <div class="card-inner">
        <div class="card-icon" style="background:${color}">${icon}</div>
        <div class="card-info">
          <div class="card-name">${esc(h.name)}</div>
          <div class="card-freq">${h.frequency}</div>
          <div class="card-dots">${days.map(d => {
            const filled = doneSets[h.id]?.has(d.date);
            return `<div class="card-dot" style="background:${filled ? color : 'var(--t3)'};${d.isToday ? `box-shadow:0 0 0 2px ${color};` : ''}"></div>`;
          }).join('')}</div>
        </div>
        <button class="card-check" style="background:${on ? color : ''};color:${on ? '#fff' : 'var(--t3)'};border:2px solid ${on ? color : 'var(--sep)'}"
          onclick="toggle('${h.id}',${on ? 0 : 1})">
          <svg viewBox="0 0 16 16"><path d="M3 8l4 4 6-6"/></svg>
        </button>
      </div>
      <div class="card-action">
        <button class="card-act-btn card-act-edit" onclick="showEdit('${h.id}')">Edit</button>
        <button class="card-act-btn card-act-del" onclick="askDel('${h.id}')">Delete</button>
      </div>
    </div>`;
  }).join('');
}

async function toggle(id, val) {
  await fetch(`${API}/api/habits/${val ? 'check' : 'uncheck'}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ habit_id: id })
  });
  load();
}

// ── Navigation ──
function go(name) {
  document.querySelectorAll('.bn-btn').forEach(b => b.classList.toggle('active', b.dataset.s === name));
  document.getElementById('screen-home').style.display = name === 'home' ? 'flex' : 'none';
  document.getElementById('screen-cal').style.display = name === 'cal' ? 'flex' : 'none';
  document.getElementById('screen-add').style.display = name === 'add' ? 'flex' : 'none';
  document.getElementById('screen-date-detail').style.display = name === 'adddetail' ? 'flex' : 'none';
}

// ── Calendar ──
function renderCal() {
  document.getElementById('cal-yr').textContent = calYear;
  const el = document.getElementById('cal-grid');
  if (!habits.length) {
    el.innerHTML = '<div class="empty"><div class="empty-icon">📅</div><p>No habits</p></div>';
    return;
  }

  // Count total completions this year
  let yearCount = 0;
  for (const h of habits) {
    for (const ds of (doneSets[h.id] || [])) {
      if (ds.startsWith(String(calYear))) yearCount++;
    }
  }

  let html = `<div class="cal-legend">
    <div><span class="cal-legend-dot" style="background:var(--ok)"></span>Completed</div>
    <span>${yearCount} completions in ${calYear}</span>
  </div>`;

  for (let m = 0; m < 12; m++) {
    html += renderMonth(calYear, m, m * 60);
  }
  el.innerHTML = html;
  setTimeout(scrollToMonth, 100);
}

function renderMonth(y, m, delay) {
  const first = new Date(y, m, 1);
  const dim = new Date(y, m + 1, 0).getDate();
  let dow = first.getDay() - 1; if (dow < 0) dow = 6;
  const today = toDateStr(new Date());

  let h = `<div class="cm-card" style="animation-delay:${delay}ms">
    <div class="cm-head"><span class="cm-name">${MONTHS[m]}</span>
    <span class="cm-badge">${countCompletions(y, m)} days</span></div>
    <div class="cm-dow-row">`;

  for (const d of DOW) h += `<div class="cm-dow">${d}</div>`;

  h += `</div><div class="cm-grid">`;
  for (let i = 0; i < dow; i++) h += '<div class="cm-cell ghost"></div>';
  for (let d = 1; d <= dim; d++) {
    const ds = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const filled = habits.some(h => doneSets[h.id]?.has(ds));
    const isToday = ds === today;
    h += `<div class="cm-cell${filled ? ' filled' : ''}${isToday ? ' today' : ''}">${d}</div>`;
  }
  const rem = (7 - (dow + dim) % 7) % 7;
  for (let i = 0; i < rem; i++) h += '<div class="cm-cell ghost"></div>';
  h += `</div></div>`;
  return h;
}

function countCompletions(y, m) {
  let count = 0;
  for (const h of habits) {
    for (const ds of (doneSets[h.id] || [])) {
      const [yy, mm] = ds.split('-').map(Number);
      if (yy === y && mm === m + 1) count++;
    }
  }
  return count;
}

function calNav(delta) {
  calYear += delta;
  if (calYear < 2020) calYear = 2120;
  if (calYear > 2120) calYear = 2020;
  renderCal();
  scrollToMonth();
}

function scrollToMonth() {
  const now = new Date();
  const curMonth = now.getMonth();
  const grid = document.getElementById('cal-grid');
  const cards = grid.querySelectorAll('.cm-card');
  if (cards[curMonth]) {
    cards[curMonth].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

function handleCalClick(e) {
  const cell = e.target.closest('.cm-cell');
  if (!cell || cell.classList.contains('ghost')) return;
  if (!habits.length) return;

  // Figure out which day was clicked
  const dayNum = parseInt(cell.textContent);
  if (isNaN(dayNum)) return;

  // Find the parent month card to extract month/year
  const card = cell.closest('.cm-card');
  if (!card) return;
  const monthName = card.querySelector('.cm-name').textContent;
  const m = MONTHS.indexOf(monthName);
  if (m === -1) return;

  const dateStr = `${calYear}-${String(m + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
  const dateObj = new Date(dateStr + 'T00:00:00');
  const formatted = dateObj.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

  let html = '';
  for (const h of habits) {
    const completions = doneSets[h.id] || new Set();
    const done = completions.has(dateStr);
    const icon = h.icon || '🎯';
    const color = h.color || '#667eea';
    html += `<div style="display:flex;align-items:center;gap:12px;padding:14px 0;border-bottom:1px solid var(--sep)">
      <div style="width:44px;height:44px;border-radius:12px;display:grid;place-items:center;font-size:1.3rem;flex-shrink:0;box-shadow:0 2px 8px rgba(0,0,0,.15);background:${color}">${icon}</div>
      <div style="flex:1;min-width:0">
        <div style="font-size:.95rem;font-weight:600">${esc(h.name)}</div>
        <div style="font-size:.68rem;color:var(--t2);margin-top:1px">${h.frequency}</div>
      </div>
      <div style="font-size:.75rem;font-weight:600;color:${done ? 'var(--ok)' : 'var(--t3)'}">${done ? 'Done' : 'Missed'}</div>
    </div>`;
  }

  prevScreen = 'cal';
  document.getElementById('detail-title').textContent = formatted;
  document.getElementById('detail-content').innerHTML = html;
  go('adddetail');
}

// ── Add/Edit ──
function initAddScreen() {
  document.getElementById('freq-row').querySelectorAll('.f-btn').forEach(b => {
    b.addEventListener('click', () => { selFreq = b.dataset.f; refreshFreq(); });
  });
  renderIcons();
  renderColors();
}

function renderIcons() {
  document.getElementById('icon-row').innerHTML = ICONS.map(ic =>
    `<button class="icon-opt${ic === selIcon ? ' sel' : ''}" onclick="pickIcon('${ic}')">${ic}</button>`
  ).join('');
}

function renderColors() {
  document.getElementById('clr-row').innerHTML = COLORS.map(c =>
    `<div class="clr-opt${c === selColor ? ' sel' : ''}" style="background:${c}" onclick="pickColor('${c}')"></div>`
  ).join('');
}

function refreshFreq() {
  document.getElementById('freq-row').querySelectorAll('.f-btn').forEach(b => b.classList.toggle('on', b.dataset.f === selFreq));
}

function pickIcon(ic) { selIcon = ic; renderIcons(); }
function pickColor(c) { selColor = c; renderColors(); }

function showAdd() {
  prevScreen = document.getElementById('screen-home').style.display === 'none' ? 'cal' : 'home';
  document.getElementById('add-id').value = '';
  document.getElementById('add-name').value = '';
  document.getElementById('add-title').textContent = 'New Habit';
  selIcon = '🎯'; selColor = '#667eea'; selFreq = 'daily';
  renderIcons(); renderColors(); refreshFreq();
  go('add');
  document.getElementById('add-name').focus();
}

function showEdit(id) {
  const h = habits.find(x => x.id === id);
  if (!h) return;
  prevScreen = 'home';
  document.getElementById('add-id').value = h.id;
  document.getElementById('add-name').value = h.name;
  document.getElementById('add-title').textContent = 'Edit Habit';
  selIcon = h.icon || '🎯';
  selColor = h.color || '#667eea';
  selFreq = h.frequency || 'daily';
  renderIcons(); renderColors(); refreshFreq();
  go('add');
}

function goHome() {
  go(prevScreen);
  if (prevScreen === 'cal') { calYear = new Date().getFullYear(); renderCal(); setTimeout(scrollToMonth, 50); }
}

async function save() {
  const name = document.getElementById('add-name').value.trim();
  if (!name) { document.getElementById('add-name').focus(); return; }
  const id = document.getElementById('add-id').value;
  if (id) {
    await fetch(`${API}/api/habits/${id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, frequency: selFreq, icon: selIcon, color: selColor })
    });
  } else {
    await fetch(`${API}/api/habits`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, frequency: selFreq, icon: selIcon, color: selColor })
    });
  }
  goHome();
  load();
}

// ── Delete ──
function askDel(id) {
  const h = habits.find(x => x.id === id);
  if (!h) return;
  if (confirm(`Delete "${h.name}"? This can't be undone.`)) {
    fetch(`${API}/api/habits/${id}`, { method: 'DELETE' }).then(() => load());
  }
}

// ── Helpers ──
function toDateStr(d) { return d.toISOString().split('T')[0]; }
function esc(s) { const d = document.createElement('div'); d.textContent = s; return d.innerHTML; }
