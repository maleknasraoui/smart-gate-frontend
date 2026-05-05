/**
 * User Dashboard Logic
 * Handles the user-facing portal (non-admin)
 */

// ─── Auth Guard ───────────────────────────────────────
requireAuth();  // Just needs to be logged in (any role)

// ─── State ───────────────────────────────────────────
let allUserLogs = [];
let currentSection = 'home';

// ─── Init UI ─────────────────────────────────────────
const username = localStorage.getItem('username') || 'User';
const role     = localStorage.getItem('role') || 'user';

// If admin somehow lands here, redirect
if (role === 'admin') {
  window.location.href = 'dashboard-admin.html';
}

// Set username displays
document.getElementById('sidebarUsername').textContent = username;
document.getElementById('welcomeName').textContent     = username;

// Profile section
const profileUsernameEl = document.getElementById('profileUsername');
const profileRoleEl     = document.getElementById('profileRole');
if (profileUsernameEl) profileUsernameEl.textContent = username;
if (profileRoleEl)     profileRoleEl.textContent     = role;

// ─── Clock ───────────────────────────────────────────
function updateClock() {
  const el = document.getElementById('currentTime');
  if (el) el.textContent = new Date().toLocaleString();
}
setInterval(updateClock, 1000);
updateClock();

// ─── Navigation ──────────────────────────────────────
function showSection(name) {
  // Hide all sections
  document.querySelectorAll('section[id^="section-"]').forEach(s => {
    s.style.display = 'none';
  });

  // Remove active from all nav items
  document.querySelectorAll('.nav-item').forEach(el => {
    el.classList.remove('active');
  });

  // Show selected section
  const section = document.getElementById(`section-${name}`);
  if (section) section.style.display = 'block';

  // Mark correct nav item active
  document.querySelectorAll('.nav-item').forEach(el => {
    if (el.getAttribute('onclick')?.includes(`'${name}'`)) {
      el.classList.add('active');
    }
  });

  currentSection = name;

  // Page title map
  const titles = {
    home:    '🏠 Home',
    logs:    '📋 My Access Logs',
    account: '⚙️ My Account'
  };
  const titleEl = document.getElementById('pageTitle');
  if (titleEl) titleEl.textContent = titles[name] || name;

  // Load data for the section
  if (name === 'logs')    loadUserLogs();
  if (name === 'account') loadAccountInfo();
}

// ─── Gate Status UI Update ────────────────────────────
function updateGateStatus(doorOpen, alarmActive, motionDetected) {
  // Main gate banner (Home section)
  const banner  = document.getElementById('gateStatusBanner');
  const icon    = document.getElementById('gateIcon');
  const text    = document.getElementById('gateStatusText');
  const sub     = document.getElementById('gateStatusSub');

  // Account gate display
  const accIcon = document.getElementById('accountGateIcon');
  const accText = document.getElementById('accountGateText');
  const accSub  = document.getElementById('accountGateSub');

  if (doorOpen) {
    // Door open
    if (banner) { banner.className = 'gate-status-banner open'; }
    if (icon)   icon.textContent   = '🔓';
    if (text)   { text.textContent = 'Gate is OPEN'; text.style.color = '#00ff88'; }
    if (sub)    sub.textContent    = 'You may enter — door will close automatically';
    if (accIcon) accIcon.textContent = '🔓';
    if (accText) { accText.textContent = 'Gate OPEN'; accText.style.color = '#00ff88'; }
    if (accSub)  accSub.textContent   = 'Door is currently open';

  } else {
    // Door closed
    if (banner) { banner.className = 'gate-status-banner closed'; }
    if (icon)   icon.textContent   = '🔒';
    if (text)   { text.textContent = 'Gate is CLOSED'; text.style.color = '#888'; }
    if (sub)    sub.textContent    = 'Scan your RFID card to request access';
    if (accIcon) accIcon.textContent = '🔒';
    if (accText) { accText.textContent = 'Gate CLOSED'; accText.style.color = '#888'; }
    if (accSub)  accSub.textContent   = 'Door is locked and secure';
  }

  // Motion alert banner
  const motionAlert = document.getElementById('motionAlert');
  if (motionAlert) {
    motionAlert.style.display = motionDetected ? 'flex' : 'none';
  }
}

// ─── Load User Logs ───────────────────────────────────
async function loadUserLogs() {
  const tbody    = document.getElementById('userLogsTable');
  const countEl  = document.getElementById('logCount');
  const filter   = document.getElementById('userLogFilter')?.value || '';

  if (tbody) {
    tbody.innerHTML = `
      <tr>
        <td colspan="3" style="text-align:center;padding:20px;color:#555;">
          Loading...
        </td>
      </tr>`;
  }

  try {
    const logs = await API.getLogs(200, filter || null);
    allUserLogs = logs;

    // Update home section preview (last 5)
    renderHomeLogPreview(logs.slice(0, 5));

    // Update stats
    updateLogStats(logs);

    if (countEl) countEl.textContent = `${logs.length} record(s) found`;

    if (!tbody) return;

    if (!logs.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="3" style="text-align:center;padding:30px;color:#555;">
            No access logs found for your account.
          </td>
        </tr>`;
      return;
    }

    tbody.innerHTML = logs.map(log => `
      <tr>
        <td style="color:#aaa;">
          ${new Date(log.timestamp).toLocaleString()}
        </td>
        <td>
          <span class="badge badge-${log.access_type === 'granted' ? 'green' : 'red'}">
            ${log.access_type === 'granted' ? '✓ Granted' : '✗ Denied'}
          </span>
        </td>
        <td style="color:#666;font-size:12px;">
          ${log.note || '—'}
        </td>
      </tr>
    `).join('');

  } catch (err) {
    if (tbody) {
      tbody.innerHTML = `
        <tr>
          <td colspan="3"
              style="color:#ff4444;text-align:center;padding:20px;">
            Error loading logs: ${err.message}
          </td>
        </tr>`;
    }
  }
}

// ─── Home Section Log Preview ─────────────────────────
function renderHomeLogPreview(logs) {
  const container = document.getElementById('homeLogsContainer');
  if (!container) return;

  if (!logs || !logs.length) {
    container.innerHTML = `
      <div style="text-align:center;color:#555;padding:20px;">
        No access history found for your account yet.<br>
        <span style="font-size:12px;">
          Your RFID card may not be linked to this account.
          Contact your administrator.
        </span>
      </div>`;
    return;
  }

  container.innerHTML = `
    <table style="width:100%;border-collapse:collapse;font-size:14px;">
      <thead>
        <tr>
          <th style="text-align:left;padding:10px 12px;color:#888;
                     font-size:12px;border-bottom:1px solid rgba(255,255,255,0.08);">
            Date & Time
          </th>
          <th style="text-align:left;padding:10px 12px;color:#888;
                     font-size:12px;border-bottom:1px solid rgba(255,255,255,0.08);">
            Result
          </th>
        </tr>
      </thead>
      <tbody>
        ${logs.map(log => `
          <tr>
            <td style="padding:10px 12px;color:#aaa;
                       border-bottom:1px solid rgba(255,255,255,0.04);">
              ${new Date(log.timestamp).toLocaleString()}
            </td>
            <td style="padding:10px 12px;
                       border-bottom:1px solid rgba(255,255,255,0.04);">
              <span class="badge badge-${log.access_type === 'granted' ? 'green' : 'red'}">
                ${log.access_type === 'granted' ? '✓ Granted' : '✗ Denied'}
              </span>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
    <div style="text-align:right;margin-top:12px;">
      <a onclick="showSection('logs')"
         style="color:#00d4ff;font-size:13px;cursor:pointer;">
        View full history →
      </a>
    </div>
  `;
}

// ─── Stats Calculation ────────────────────────────────
function updateLogStats(logs) {
  const granted = logs.filter(l => l.access_type === 'granted').length;
  const denied  = logs.filter(l => l.access_type === 'denied').length;
  const total   = logs.length;

  // Today's count
  const today     = new Date().toDateString();
  const todayLogs = logs.filter(l =>
    new Date(l.timestamp).toDateString() === today
  ).length;

  const grantedEl = document.getElementById('statGranted');
  const deniedEl  = document.getElementById('statDenied');
  const todayEl   = document.getElementById('statToday');
  const totalEl   = document.getElementById('totalAccessCount');

  if (grantedEl) grantedEl.textContent = granted;
  if (deniedEl)  deniedEl.textContent  = denied;
  if (todayEl)   todayEl.textContent   = todayLogs;
  if (totalEl)   totalEl.textContent   = total;

  // Welcome sub text
  const sub = document.getElementById('welcomeSub');
  if (sub) {
    if (total === 0) {
      sub.textContent = 'No access history yet';
    } else {
      const lastLog     = logs[0];
      const lastDate    = new Date(lastLog.timestamp);
      const lastResult  = lastLog.access_type === 'granted' ? '✓ Granted' : '✗ Denied';
      sub.textContent   = `Last access: ${lastDate.toLocaleString()} — ${lastResult}`;
    }
  }
}

// ─── Account Info ─────────────────────────────────────
async function loadAccountInfo() {
  try {
    const me = await API.getMe();

    const usernameEl = document.getElementById('profileUsername');
    const roleEl     = document.getElementById('profileRole');
    const rfidEl     = document.getElementById('profileRFID');

    if (usernameEl) usernameEl.textContent = me.username;
    if (roleEl)     roleEl.textContent     = me.role;

    // Try to show linked RFID from local storage or API
    // (Backend returns linked_rfid in /me if we add it)
    if (rfidEl) {
      rfidEl.textContent = me.linked_rfid || 'Not linked — contact admin';
      rfidEl.style.color = me.linked_rfid ? '#00d4ff' : '#888';
    }

  } catch (err) {
    console.error('Error loading account info:', err);
  }
}

// ─── Change Password ──────────────────────────────────
async function changePassword() {
  const currentPw = document.getElementById('currentPw').value;
  const newPw     = document.getElementById('newPw').value;
  const confirmPw = document.getElementById('confirmPw').value;
  const alertEl   = document.getElementById('pwAlert');

  // Validation
  if (!currentPw || !newPw || !confirmPw) {
    showUserAlert(alertEl, 'Please fill in all password fields', 'danger');
    return;
  }

  if (newPw.length < 4) {
    showUserAlert(alertEl, 'New password must be at least 4 characters', 'danger');
    return;
  }

  if (newPw !== confirmPw) {
    showUserAlert(alertEl, 'New passwords do not match', 'danger');
    return;
  }

  try {
    await API.changePassword(currentPw, newPw);
    showUserAlert(alertEl, '✓ Password changed successfully', 'success');

    // Clear fields
    document.getElementById('currentPw').value = '';
    document.getElementById('newPw').value      = '';
    document.getElementById('confirmPw').value  = '';

  } catch (err) {
    showUserAlert(alertEl, '✗ ' + err.message, 'danger');
  }
}

// ─── Alert Helper ─────────────────────────────────────
function showUserAlert(el, msg, type) {
  if (!el) return;
  el.innerHTML = `<div class="alert alert-${type}">${msg}</div>`;
  setTimeout(() => { if (el) el.innerHTML = ''; }, 5000);
}

// ─── WebSocket Real-Time Updates ──────────────────────
ws.connect();

ws.on('initial_state', (data) => {
  updateGateStatus(data.door_open, data.alarm_active, data.motion);
});

ws.on('status_update', (data) => {
  updateGateStatus(data.door_open, data.alarm_active, data.motion);
});

ws.on('rfid_scan', (data) => {
  // Only show notification if it's our own card
  // (We can't know for sure without linked_rfid, so show all)
  if (data.access_granted) {
    showGateNotification('✓ Gate opened — Welcome!', 'success');
  } else {
    showGateNotification('✗ Access denied for card ' + data.uid, 'warning');
  }
  // Refresh logs in case it's ours
  if (currentSection === 'logs') loadUserLogs();
  setTimeout(loadUserLogs, 1000);  // Refresh home stats too
});

ws.on('motion', (data) => {
  const motionAlert = document.getElementById('motionAlert');
  if (motionAlert) {
    motionAlert.style.display = data.detected ? 'flex' : 'none';
  }
});

// ─── Gate Notification Toast ──────────────────────────
function showGateNotification(message, type = 'info') {
  const colors = {
    success: { bg: '#003318', border: '#00ff88', text: '#00ff88' },
    warning: { bg: '#332200', border: '#ffaa00', text: '#ffaa00' },
    info:    { bg: '#001833', border: '#00d4ff', text: '#00d4ff' },
    error:   { bg: '#330000', border: '#ff4444', text: '#ff4444' }
  };

  const c     = colors[type] || colors.info;
  const toast = document.createElement('div');

  toast.style.cssText = `
    position: fixed;
    bottom: 20px;
    right: 20px;
    background: ${c.bg};
    border: 1px solid ${c.border};
    color: ${c.text};
    padding: 14px 22px;
    border-radius: 10px;
    font-size: 15px;
    z-index: 9999;
    max-width: 360px;
    box-shadow: 0 4px 20px rgba(0,0,0,0.4);
  `;

  toast.textContent = message;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 4000);
}

// ─── Initial Data Load ────────────────────────────────
async function initialLoad() {
  try {
    // Load gate status
    const status = await API.getStatus();
    updateGateStatus(
      status.door_open,
      status.alarm_active,
      status.motion
    );

    // Load logs (for home preview and stats)
    await loadUserLogs();

  } catch (err) {
    console.error('Initial load error:', err.message);
    showGateNotification(
      'Cannot connect to server. Check your connection.',
      'error'
    );
  }
}

// Start everything
initialLoad();