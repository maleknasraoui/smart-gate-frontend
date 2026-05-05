/**
 * Smart Gate — Admin Dashboard Logic
 * FIXED VERSION:
 *   - RFID scan modal uses correct ESP32 endpoint /test/rfid
 *   - UID normalized before sending to server
 *   - PIR shown as notification only (no alarm link)
 *   - Add user form properly validates and submits
 */

// ─── Guard + Init ─────────────────────────────────────────────────────────
requireAuth('admin');

const _username  = localStorage.getItem('username') || 'admin';
const usernameEl = document.getElementById('sidebarUser');
if (usernameEl) usernameEl.textContent = _username;

let currentSection  = 'overview';
let yoloFeedTimer   = null;
let statusPollTimer = null;

// ─── UID Helper ───────────────────────────────────────────────────────────

/**
 * FIX: Always normalize UID to no-colon uppercase format
 * "AA:BB:CC:DD" → "AABBCCDD"
 * "aa bb cc dd" → "AABBCCDD"
 */
function normalizeUID(uid) {
  return uid.toUpperCase().replace(/[:\s]/g, '').trim();
}

// ─── Navigation ───────────────────────────────────────────────────────────

function showSection(name) {
  document.querySelectorAll('section[id^="section-"]').forEach(s => {
    s.style.display = 'none';
  });

  document.querySelectorAll('.nav-item').forEach(el => {
    el.classList.remove('active');
  });

  const section = document.getElementById(`section-${name}`);
  if (section) section.style.display = 'block';

  document.querySelectorAll('.nav-item').forEach(el => {
    if (el.getAttribute('onclick')?.includes(`'${name}'`)) {
      el.classList.add('active');
    }
  });

  currentSection = name;

  const titles = {
    overview: '📊 System Overview',
    camera:   '📷 Camera & Stream',
    control:  '🎛️ Hardware Control',
    ai:       '🧠 AI Detection',
    logs:     '📋 Access Logs',
    users:    '👥 User Management'
  };

  const titleEl = document.getElementById('pageTitle');
  if (titleEl) titleEl.textContent = titles[name] || name;

  if (name === 'logs')     loadLogs();
  if (name === 'users')    loadUsers();
  if (name === 'ai')       startYoloFeed();
  if (name === 'camera')   startCameraFeed();
  if (name === 'overview') loadLogs();
}

// ─── Clock ────────────────────────────────────────────────────────────────

function _updateClock() {
  const el = document.getElementById('currentTime');
  if (el) el.textContent = new Date().toLocaleTimeString();
}
setInterval(_updateClock, 1000);
_updateClock();

// ─── Status Card Updates ──────────────────────────────────────────────────

function updateStatusCards(data) {
  if (!data) return;

  if (data.door_open !== undefined) {
    const open    = data.door_open;
    const doorEl  = document.getElementById('doorStatus');
    const doorSub = document.getElementById('doorSub');
    const doorCtl = document.getElementById('doorControlStatus');

    if (doorEl) {
      doorEl.textContent = open ? '🔓 Open' : '🔒 Closed';
      doorEl.className   = `value ${open ? 'status-green' : 'status-red'}`;
    }
    if (doorSub) doorSub.textContent = open ? 'Access in progress' : 'Secure';
    if (doorCtl) {
      doorCtl.textContent = open ? '🔓 OPEN' : '🔒 CLOSED';
      doorCtl.style.color = open ? '#00ff88' : '#888';
    }
  }

  if (data.alarm_active !== undefined) {
    const active   = data.alarm_active;
    const alarmEl  = document.getElementById('alarmStatus');
    const alarmSub = document.getElementById('alarmSub');
    const alarmCtl = document.getElementById('alarmControlStatus');

    if (alarmEl) {
      alarmEl.textContent = active ? '🔔 ACTIVE' : '🔕 Off';
      alarmEl.className   = `value ${active ? 'status-red' : 'status-green'}`;
    }
    if (alarmSub) alarmSub.textContent = active ? 'Alarm active' : 'Normal';
    if (alarmCtl) {
      alarmCtl.textContent = active ? '🔔 ACTIVE' : '🔕 INACTIVE';
      alarmCtl.style.color = active ? '#ff4444' : '#888';
    }
  }

  // FIX: PIR shown as notification only — no alarm link in UI
  if (data.motion !== undefined) {
    const m         = data.motion;
    const motionEl  = document.getElementById('motionStatus');
    const motionSub = document.getElementById('motionSub');

    if (motionEl) {
      motionEl.textContent = m ? '⚠️ Motion Detected' : '✅ Clear';
      motionEl.className   = `value ${m ? 'status-warn' : ''}`;
    }
    if (motionSub) {
      // FIX: clearly say this is a notification
      motionSub.textContent = m
        ? '📡 Notification received'
        : 'Area clear';
    }
  }

  if (data.camera_angle !== undefined) {
    const slider = document.getElementById('cameraSlider');
    const label  = document.getElementById('angleLabel');
    if (slider) slider.value      = data.camera_angle;
    if (label)  label.textContent = data.camera_angle + '°';
  }

  if (data.esp_online !== undefined) {
    const espEl = document.getElementById('espStatus');
    if (espEl) {
      espEl.textContent = data.esp_online ? '🟢 Online' : '🔴 Offline';
      espEl.style.color = data.esp_online ? '#00ff88' : '#ff4444';
    }
  }
}

// ─── YOLO Display ─────────────────────────────────────────────────────────

function updateYoloDisplay(yolo) {
  if (!yolo) return;

  const countEl  = document.getElementById('objectCount');
  const countSub = document.getElementById('objectSub');
  if (countEl)  countEl.textContent = yolo.object_count || 0;
  if (countSub) {
    if (yolo.person_detected) {
      countSub.textContent = '🟢 Person detected!';
    } else if (yolo.object_count > 0) {
      countSub.textContent = 'Objects present';
    } else {
      countSub.textContent = 'Area clear';
    }
  }

  const fpsEl       = document.getElementById('yoloFps');
  const totalEl     = document.getElementById('yoloTotal');
  const streamEl    = document.getElementById('yoloStream');
  const activeEl    = document.getElementById('yoloActive');
  const trackEl     = document.getElementById('yoloTracking');
  const trackAngleEl = document.getElementById('yoloTrackAngle');

  if (fpsEl)        fpsEl.textContent        = (yolo.fps || 0) + ' FPS';
  if (totalEl)      totalEl.textContent      = yolo.detection_count || 0;
  if (streamEl)     streamEl.textContent     = yolo.stream_url || 'Not connected';
  if (trackAngleEl) trackAngleEl.textContent = (yolo.tracking_angle || 90) + '°';

  if (activeEl) {
    activeEl.textContent = yolo.active ? '🟢 Running' : '🔴 Stopped';
    activeEl.style.color = yolo.active ? '#00ff88' : '#ff4444';
  }
  if (trackEl) {
    trackEl.textContent = yolo.tracking_enabled ? '🟢 ON' : '🔴 OFF';
    trackEl.style.color = yolo.tracking_enabled ? '#00ff88' : '#ff4444';
  }

  const badge = document.getElementById('detectionBadge');
  if (badge) badge.textContent = (yolo.object_count || 0) + ' Objects';

  const primaryCard = document.getElementById('primaryObjectCard');
  if (primaryCard) {
    if (yolo.primary_object) {
      const obj   = yolo.primary_object;
      const icons = {
        person:     '🚶',
        car:        '🚗',
        truck:      '🚛',
        motorcycle: '🏍️',
        bicycle:    '🚲'
      };
      primaryCard.innerHTML = `
        <div style="font-size:52px">${icons[obj.class] || '❓'}</div>
        <div style="font-size:20px;font-weight:700;
                    color:#00ff88;margin-top:10px">
          ${obj.class.toUpperCase()}
        </div>
        <div style="color:#888;margin-top:6px;font-size:14px">
          Confidence: ${Math.round(obj.confidence * 100)}%
        </div>
        <div style="color:#555;margin-top:4px;font-size:12px">
          BBox: [${obj.bbox.join(', ')}]
        </div>`;
    } else {
      primaryCard.innerHTML = `
        <div style="font-size:52px">🔍</div>
        <div style="color:#555;margin-top:12px;font-size:14px">
          No object detected
        </div>`;
    }
  }

  const listEl = document.getElementById('allDetectionsList');
  if (listEl) {
    if (!yolo.objects_detected || yolo.objects_detected.length === 0) {
      listEl.innerHTML = '<span style="color:#555">No objects detected</span>';
    } else {
      listEl.innerHTML = yolo.objects_detected.map((obj, i) => `
        <div style="display:flex;justify-content:space-between;
                    padding:7px 0;
                    border-bottom:1px solid rgba(255,255,255,0.05);">
          <span style="color:#aaa">${i + 1}. ${obj.class}</span>
          <span class="badge badge-${obj.class === 'person' ? 'green' : 'blue'}">
            ${Math.round(obj.confidence * 100)}%
          </span>
        </div>`).join('');
    }
  }

  const yoloStatusBar = document.getElementById('yoloStatus');
  if (yoloStatusBar) {
    yoloStatusBar.textContent = yolo.active ? '🟢 Running' : '🔴 Stopped';
    yoloStatusBar.style.color = yolo.active ? '#00ff88' : '#ff4444';
  }
}

// ─── Camera Feed ──────────────────────────────────────────────────────────

function startCameraFeed() {
  const feed  = document.getElementById('cameraFeed');
  const urlEl = document.getElementById('cameraUrlDisplay');
  const url   = API.getCameraStreamUrl();

  if (urlEl) urlEl.textContent = url;

  if (feed) {
    feed.src     = '';
    feed.onerror = () => { feed.alt = 'Camera unavailable'; };
    setTimeout(() => { feed.src = url; }, 200);
  }
}

// ─── YOLO Feed ────────────────────────────────────────────────────────────

function startYoloFeed() {
  if (yoloFeedTimer) clearInterval(yoloFeedTimer);

  yoloFeedTimer = setInterval(() => {
    if (currentSection !== 'ai') return;
    const feed = document.getElementById('yoloFeed');
    if (feed) feed.src = API.getYoloFrameUrl();
  }, 500);
}

// ─── Camera Selection ─────────────────────────────────────────────────────

async function detectCameras() {
  const statusEl = document.getElementById('cameraSelectStatus');
  const selectEl = document.getElementById('cameraSelect');
  const listEl   = document.getElementById('cameraList');

  if (statusEl) {
    statusEl.textContent = '🔍 Scanning...';
    statusEl.style.color = '#ffaa00';
  }

  try {
    const result  = await API.listCameras();
    const cameras = result.cameras || [];

    if (selectEl) {
      selectEl.innerHTML = '<option value="">-- Select Camera --</option>';
      cameras.forEach(cam => {
        const opt       = document.createElement('option');
        opt.value       = cam.index;
        opt.textContent = cam.label + (cam.current ? ' ✓' : '');
        if (cam.current) opt.selected = true;
        selectEl.appendChild(opt);
      });
    }

    if (cameras.length === 0) {
      if (statusEl) {
        statusEl.textContent = '✗ No cameras found';
        statusEl.style.color = '#ff4444';
      }
    } else {
      if (statusEl) {
        statusEl.textContent = `✓ Found ${cameras.length} camera(s)`;
        statusEl.style.color = '#00ff88';
      }
      if (listEl) {
        listEl.style.display = 'block';
        listEl.innerHTML = cameras.map(c =>
          `<span style="margin-right:15px;
                        color:${c.current ? '#00ff88' : '#666'}">
            📷 [${c.index}] ${c.resolution}${c.current ? ' ← active' : ''}
          </span>`
        ).join('');
      }
    }
  } catch (e) {
    if (statusEl) {
      statusEl.textContent = '✗ ' + e.message;
      statusEl.style.color = '#ff4444';
    }
  }
}

async function switchCamera(index) {
  if (index === '' || index === null) return;

  const statusEl = document.getElementById('cameraSelectStatus');
  if (statusEl) {
    statusEl.textContent = `⌛ Switching to camera ${index}...`;
    statusEl.style.color = '#ffaa00';
  }

  try {
    const result = await API.selectCamera(parseInt(index));

    if (result.ok) {
      if (statusEl) {
        statusEl.textContent = `✓ ${result.message}`;
        statusEl.style.color = '#00ff88';
      }
      showToast(`Switched to Camera ${index}`, 'success');

      setTimeout(() => {
        const feed = document.getElementById('cameraFeed');
        if (feed) {
          feed.src = '';
          setTimeout(() => {
            feed.src = API.getCameraStreamUrl() + '?t=' + Date.now();
          }, 800);
        }
      }, 1000);
    } else {
      if (statusEl) {
        statusEl.textContent = `✗ ${result.message}`;
        statusEl.style.color = '#ff4444';
      }
      showToast(result.message, 'error');
    }
  } catch (e) {
    if (statusEl) {
      statusEl.textContent = '✗ ' + e.message;
      statusEl.style.color = '#ff4444';
    }
    showToast(e.message, 'error');
  }
}

// ─── Tracking Toggle ──────────────────────────────────────────────────────

async function toggleTracking(enabled) {
  try {
    await API.setTracking(enabled);
    showToast(
      enabled ? '🟢 Auto-tracking enabled' : '🔴 Tracking disabled',
      enabled ? 'success' : 'info'
    );
  } catch (e) {
    showToast('Tracking toggle failed: ' + e.message, 'error');
  }
}

// ─── Door / Alarm Controls ────────────────────────────────────────────────

async function quickDoor(action) {
  try {
    await (action === 'open' ? API.openDoor() : API.closeDoor());
    showToast(`Door ${action} command sent`, 'success');
  } catch (e) {
    showToast(e.message, 'error');
  }
}

async function controlDoor(action) {
  await quickDoor(action);
}

async function quickAlarm(alarmState) {
  try {
    await API.setAlarm(alarmState === 'on');
    showToast(
      alarmState === 'on' ? '🔔 Alarm activated' : '🔕 Alarm deactivated',
      alarmState === 'on' ? 'warning' : 'success'
    );
  } catch (e) {
    showToast(e.message, 'error');
  }
}

async function controlAlarm(alarmState) {
  await quickAlarm(alarmState);
}

// ─── Camera Servo ─────────────────────────────────────────────────────────

function updateAngle(val) {
  const label = document.getElementById('angleLabel');
  if (label) label.textContent = val + '°';
}

let _cameraDebounce = null;
async function sendCameraAngle(val) {
  clearTimeout(_cameraDebounce);
  _cameraDebounce = setTimeout(async () => {
    try {
      await API.setCamera(parseInt(val));
    } catch (e) {
      console.error('[Camera]', e.message);
    }
  }, 150);
}

function setCameraPreset(angle) {
  const slider = document.getElementById('cameraSlider');
  if (slider) {
    slider.value = angle;
    updateAngle(angle);
    sendCameraAngle(angle);
  }
}

// ─── Logs ─────────────────────────────────────────────────────────────────

async function loadLogs() {
  const tbody    = document.getElementById('logsTable');
  const filterEl = document.getElementById('logFilter');
  const filter   = filterEl ? filterEl.value : '';

  try {
    const logs = await API.getLogs(100, filter || null);

    const recentEl = document.getElementById('recentLogsTable');
    if (recentEl) {
      if (!logs.length) {
        recentEl.innerHTML = `
          <tr>
            <td colspan="4"
                style="text-align:center;color:#555;padding:18px;">
              No logs yet
            </td>
          </tr>`;
      } else {
        recentEl.innerHTML = logs.slice(0, 8).map(log => `
          <tr>
            <td style="color:#aaa;font-size:12px">
              ${new Date(log.timestamp).toLocaleTimeString()}
            </td>
            <td style="font-family:monospace;font-size:12px;color:#00d4ff">
              ${log.rfid_uid}
            </td>
            <td style="font-size:13px">${log.user_name}</td>
            <td>
              <span class="badge badge-${log.access_type === 'granted' ? 'green' : 'red'}">
                ${log.access_type === 'granted' ? '✓' : '✗'}
              </span>
            </td>
          </tr>`).join('');
      }
    }

    if (!tbody) return;

    if (!logs.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6"
              style="text-align:center;color:#555;padding:25px;">
            No logs found
          </td>
        </tr>`;
      return;
    }

    tbody.innerHTML = logs.map(log => `
      <tr>
        <td style="color:#555;font-size:12px">#${log.id}</td>
        <td style="color:#aaa;font-size:13px">
          ${new Date(log.timestamp).toLocaleString()}
        </td>
        <td style="font-family:monospace;color:#00d4ff;font-size:13px">
          ${log.rfid_uid}
        </td>
        <td style="font-size:13px">${log.user_name}</td>
        <td>
          <span class="badge badge-${log.access_type === 'granted' ? 'green' : 'red'}">
            ${log.access_type === 'granted' ? '✓ Granted' : '✗ Denied'}
          </span>
        </td>
        <td style="color:#555;font-size:12px">${log.note || '—'}</td>
      </tr>`).join('');

  } catch (e) {
    if (tbody) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6"
              style="color:#ff4444;text-align:center;padding:20px;">
            Error: ${e.message}
          </td>
        </tr>`;
    }
  }
}

async function clearAllLogs() {
  if (!confirm('Delete ALL access logs? This cannot be undone.')) return;
  try {
    const r = await API.clearLogs();
    showToast(`Cleared ${r.deleted} logs`, 'success');
    loadLogs();
  } catch (e) {
    showToast(e.message, 'error');
  }
}

// ─── Users ────────────────────────────────────────────────────────────────

async function loadUsers() {
  const tbody = document.getElementById('usersTable');
  if (!tbody) return;

  try {
    const users = await API.getUsers();

    if (!users.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6"
              style="text-align:center;color:#555;padding:20px;">
            No users registered yet
          </td>
        </tr>`;
      return;
    }

    tbody.innerHTML = users.map(user => `
      <tr>
        <td style="color:#555">${user.id}</td>
        <td><strong>${user.name}</strong></td>
        <td style="font-family:monospace;color:#00d4ff;font-size:13px">
          ${user.rfid_uid}
        </td>
        <td>
          <span class="badge badge-${user.role === 'admin' ? 'blue' : 'green'}">
            ${user.role}
          </span>
        </td>
        <td>
          <span class="badge badge-${user.active ? 'green' : 'red'}">
            ${user.active ? 'Active' : 'Disabled'}
          </span>
        </td>
        <td>
          <button class="btn btn-ghost btn-sm"
                  onclick="toggleUser(${user.id}, ${!user.active})">
            ${user.active ? 'Disable' : 'Enable'}
          </button>
          <button class="btn btn-danger btn-sm"
                  onclick="deleteUser(${user.id},
                    '${user.name.replace(/'/g, "\\'")}')">
            Delete
          </button>
        </td>
      </tr>`).join('');

  } catch (e) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6"
            style="color:#ff4444;text-align:center;padding:20px;">
          Error: ${e.message}
        </td>
      </tr>`;
  }
}

// ─── Add User ─────────────────────────────────────────────────────────────

async function addUser() {
  const nameEl    = document.getElementById('newUserName');
  const uidEl     = document.getElementById('newUserUID');
  const roleEl    = document.getElementById('newUserRole');
  const webUserEl = document.getElementById('newWebUsername');
  const webPassEl = document.getElementById('newWebPassword');
  const alertEl   = document.getElementById('addUserAlert');

  const name        = nameEl    ? nameEl.value.trim()    : '';
  const rawUid      = uidEl     ? uidEl.value.trim()     : '';
  const role        = roleEl    ? roleEl.value            : 'user';
  const webUsername = webUserEl ? webUserEl.value.trim() : '';
  const webPassword = webPassEl ? webPassEl.value.trim() : '';

  // FIX: Normalize UID before validation and submission
  const uid = normalizeUID(rawUid);

  // Validate
  if (!name) {
    showAlert(alertEl, '✗ Full name is required', 'danger');
    nameEl?.focus();
    return;
  }
  if (!uid) {
    showAlert(
      alertEl,
      '✗ RFID UID is required — type it manually or click 📟 Scan',
      'danger'
    );
    uidEl?.focus();
    return;
  }
  if (uid.length < 4) {
    showAlert(
      alertEl,
      '✗ UID too short — must be at least 4 hex characters (e.g. AABBCCDD)',
      'danger'
    );
    uidEl?.focus();
    return;
  }

  // Web account validation
  if (webUsername && !webPassword) {
    showAlert(alertEl, '✗ Password required for web account', 'danger');
    webPassEl?.focus();
    return;
  }
  if (!webUsername && webPassword) {
    showAlert(alertEl, '✗ Username required for web account', 'danger');
    webUserEl?.focus();
    return;
  }
  if (webPassword && webPassword.length < 4) {
    showAlert(alertEl, '✗ Password must be at least 4 characters', 'danger');
    webPassEl?.focus();
    return;
  }

  // FIX: Update the input to show the normalized UID
  if (uidEl) uidEl.value = uid;

  // Show loading state
  showAlert(alertEl, '⌛ Adding user...', 'info');

  try {
    const result = await API.createUser(
      name,
      uid,          // FIX: Send normalized UID
      role,
      webUsername,
      webPassword
    );

    let msg = `✓ User "${name}" added successfully`;
    if (result.web_created) {
      msg += `<br>🌐 Web account "${webUsername}" created`;
    }
    showAlert(alertEl, msg, 'success');

    // Clear form
    if (nameEl)    nameEl.value    = '';
    if (uidEl)     uidEl.value     = '';
    if (webUserEl) webUserEl.value = '';
    if (webPassEl) webPassEl.value = '';

    // Refresh user table
    loadUsers();

  } catch (e) {
    showAlert(alertEl, '✗ ' + e.message, 'danger');
  }
}

async function toggleUser(id, newActive) {
  try {
    await API.updateUser(id, { active: newActive });
    showToast(
      newActive ? '✓ User enabled' : '✓ User disabled',
      'success'
    );
    loadUsers();
  } catch (e) {
    showToast(e.message, 'error');
  }
}

async function deleteUser(id, name) {
  if (!confirm(
    `Delete user "${name}"?\nThis also removes their web account.`
  )) return;

  try {
    await API.deleteUser(id);
    showToast(`✓ User "${name}" deleted`, 'success');
    loadUsers();
  } catch (e) {
    showToast(e.message, 'error');
  }
}

// ─── RFID Scan Modal ──────────────────────────────────────────────────────

async function scanForUID() {
  const modal  = document.getElementById('scanModal');
  const result = document.getElementById('scanResult');

  if (modal) modal.style.display = 'flex';

  if (result) {
    result.innerHTML   = '⌛ Ready to scan...';
    result.style.color = '#ffaa00';
  }

  // FIX: Default ESP32 IP — no prompt needed in most cases
  // User's PC is connected to SmartGate-ESP32 hotspot
  // ESP32 is always at 192.168.4.1
  const espIp = '192.168.4.1';

  if (result) {
    result.innerHTML = `
      ⌛ Connecting to ESP32 at ${espIp}...<br>
      <small style="color:#888">Hold your RFID card near the reader now</small>`;
    result.style.color = '#ffaa00';
  }

  try {
    // FIX: Use correct endpoint /test/rfid (not /rfid)
    // This endpoint on the ESP32 waits 3 seconds for a card
    const controller = new AbortController();
    const timeout    = setTimeout(() => controller.abort(), 8000);

    const scanResp = await fetch(
      `http://${espIp}/test/rfid`,
      { signal: controller.signal }
    );
    clearTimeout(timeout);

    const scanData = await scanResp.json();

    if (!scanData.uid) {
      if (result) {
        result.innerHTML = `
          ✗ No card detected<br>
          <small style="color:#888">
            Hold card very close to the reader and try again
          </small>`;
        result.style.color = '#ff4444';
      }
      return;
    }

    // FIX: Normalize the UID received from ESP32
    const uid = normalizeUID(scanData.uid);

    if (result) {
      result.innerHTML = `
        ⌛ Card found: <strong style="color:#00d4ff">${uid}</strong><br>
        Checking database...`;
      result.style.color = '#ffaa00';
    }

    // Check if card is already registered
    const check = await API.checkRFIDOnly(uid);

    if (result) {
      if (check.registered) {
        result.innerHTML = `
          ⚠️ Card already registered!<br>
          UID: <strong style="color:#00d4ff;letter-spacing:2px">${uid}</strong><br>
          <span style="color:#ffaa00">
            Owner: ${check.user_name}
            (${check.active ? 'Active' : 'Disabled'})
          </span>`;
        result.style.color = '#ffaa00';
      } else {
        result.innerHTML = `
          ✓ New card detected!<br>
          UID: <strong style="color:#00d4ff;letter-spacing:2px">${uid}</strong><br>
          <span style="color:#00ff88">Ready to register — filling form...</span>`;
        result.style.color = '#00ff88';

        // FIX: Auto-fill the UID field with normalized value
        const uidEl = document.getElementById('newUserUID');
        if (uidEl) {
          uidEl.value = uid;
          // Highlight the field so user notices it was filled
          uidEl.style.borderColor = '#00ff88';
          setTimeout(() => {
            uidEl.style.borderColor = '';
          }, 3000);
        }

        // Auto-close modal after 2 seconds
        setTimeout(closeScanModal, 2000);
      }
    }

  } catch (e) {
    let errMsg = e.message;

    // FIX: Helpful error messages
    if (e.name === 'AbortError') {
      errMsg = 'Timeout — ESP32 did not respond in 8 seconds';
    } else if (errMsg.includes('Failed to fetch') ||
               errMsg.includes('NetworkError')) {
      errMsg = `Cannot reach ESP32 at ${espIp}`;
    }

    if (result) {
      result.innerHTML = `
        ✗ ${errMsg}<br>
        <small style="color:#555">
          Make sure:<br>
          1. Your PC is connected to SmartGate-ESP32 WiFi<br>
          2. ESP32 is powered on<br>
          3. Try opening http://192.168.4.1 in your browser first
        </small>`;
      result.style.color = '#ff4444';
    }
  }
}

function closeScanModal() {
  const modal = document.getElementById('scanModal');
  if (modal) modal.style.display = 'none';
}

// ─── Toast Notifications ──────────────────────────────────────────────────

function showToast(message, type = 'info') {
  const colors = {
    success: { bg: '#0d2e1a', border: '#00ff88', text: '#00ff88' },
    error:   { bg: '#2e0d0d', border: '#ff4444', text: '#ff4444' },
    warning: { bg: '#2e1f0d', border: '#ffaa00', text: '#ffaa00' },
    info:    { bg: '#0d1a2e', border: '#00d4ff', text: '#00d4ff' }
  };

  const c     = colors[type] || colors.info;
  const toast = document.createElement('div');
  toast.style.cssText = `
    position:fixed;bottom:24px;right:24px;
    background:${c.bg};border:1px solid ${c.border};
    color:${c.text};padding:14px 22px;border-radius:10px;
    font-size:14px;font-weight:500;z-index:9999;
    max-width:400px;
    box-shadow:0 4px 24px rgba(0,0,0,0.5);
    line-height:1.5;
  `;
  toast.innerHTML = message;
  document.body.appendChild(toast);
  setTimeout(() => { if (toast.parentNode) toast.remove(); }, 3500);
}

function showAlert(el, message, type) {
  if (!el) return;
  const colors = {
    success: { bg:'#0d2e1a', border:'#00ff88', text:'#00ff88' },
    danger:  { bg:'#2e0d0d', border:'#ff4444', text:'#ff4444' },
    info:    { bg:'#0d1a2e', border:'#00d4ff', text:'#00d4ff' },
    warning: { bg:'#2e1f0d', border:'#ffaa00', text:'#ffaa00' }
  };
  const c = colors[type] || colors.info;
  el.innerHTML = `
    <div style="background:${c.bg};border:1px solid ${c.border};
                color:${c.text};padding:12px 16px;border-radius:8px;
                font-size:13px;margin-bottom:12px;line-height:1.6;">
      ${message}
    </div>`;
  if (type !== 'info') {
    setTimeout(() => { if (el) el.innerHTML = ''; }, 7000);
  }
}

// ─── WebSocket Events ─────────────────────────────────────────────────────

ws.connect();

ws.on('connected', () => {
  const el = document.getElementById('backendStatus');
  if (el) {
    el.textContent = '🟢 Connected';
    el.style.color = '#00ff88';
  }
});

ws.on('initial_state', (data) => {
  updateStatusCards(data);
  if (data.yolo) updateYoloDisplay(data.yolo);
});

ws.on('status_update', (data) => {
  updateStatusCards(data);
});

ws.on('yolo_update', (data) => {
  updateYoloDisplay(data);
});

// Replace the existing ws.on('motion') handler with this:
ws.on('motion', (data) => {
  updateStatusCards({ motion: data.detected });

  if (data.detected && data.window_open) {
    // Show countdown notification
    showToast(
      `👁️ Motion detected!<br>⏱ Scan RFID within ` +
      `<strong>${data.seconds_remaining}s</strong> or alarm activates`,
      'warning'
    );
  } else if (!data.detected) {
    // Motion cleared
    showToast('👁️ Motion cleared', 'info');
  }
});

// Add this new handler for PIR countdown updates:
ws.on('pir_countdown', (data) => {
  // Update motion card sub-text with countdown
  const motionSub = document.getElementById('motionSub');
  if (motionSub && data.window_open) {
    motionSub.textContent = `⏱ ${data.seconds_remaining}s to scan RFID!`;
    motionSub.style.color = data.seconds_remaining < 15
      ? '#ff4444' : '#ffaa00';
  }

  // Update motion status value
  const motionEl = document.getElementById('motionStatus');
  if (motionEl && data.window_open) {
    motionEl.textContent = `⚠️ Window: ${data.seconds_remaining}s`;
    motionEl.className   = 'value status-warn';
  }
});

// Add handler for when PIR alarm triggers:
ws.on('pir_alarm', (data) => {
  showToast(
    '🚨 ALARM TRIGGERED!<br>No RFID scan in 60 seconds',
    'error'
  );
  updateStatusCards({ alarm_active: true });
});

ws.on('rfid_scan', (data) => {
  const msg = data.access_granted
    ? `✓ Access granted: ${data.user_name} (${data.uid})`
    : `✗ Access denied: unknown card ${data.uid}`;
  showToast(msg, data.access_granted ? 'success' : 'error');

  setTimeout(() => {
    if (currentSection === 'logs' || currentSection === 'overview') {
      loadLogs();
    }
  }, 800);
});

ws.on('door_control', (data) => {
  showToast(`Door command sent: ${data.action}`, 'info');
});

ws.on('alarm_control', (data) => {
  showToast(
    `Alarm: ${data.action}`,
    data.action === 'on' ? 'warning' : 'info'
  );
});

ws.on('camera_connected', () => {
  showToast('📷 Camera connected!', 'success');
  const el = document.getElementById('cameraStatus');
  if (el) {
    el.textContent = '🟢 Online';
    el.style.color = '#00ff88';
  }
});

// ─── Initial Load ─────────────────────────────────────────────────────────

async function initialLoad() {
  try {
    const status = await API.getStatus();
    updateStatusCards(status);
    if (status.yolo) updateYoloDisplay(status.yolo);

    const b = document.getElementById('backendStatus');
    const e = document.getElementById('espStatus');
    const c = document.getElementById('cameraStatus');
    const y = document.getElementById('yoloStatus');

    if (b) { b.textContent = '🟢 Online'; b.style.color = '#00ff88'; }

    if (e) {
      e.textContent = status.esp_online ? '🟢 Online' : '🔴 Offline';
      e.style.color = status.esp_online ? '#00ff88'   : '#ff4444';
    }
    if (c) { c.textContent = '🟢 Online'; c.style.color = '#00ff88'; }
    if (y) {
      const on  = status.yolo?.active;
      y.textContent = on ? '🟢 Running' : '🔴 Stopped';
      y.style.color = on ? '#00ff88'    : '#ff4444';
    }

    loadLogs();

  } catch (e) {
    const b = document.getElementById('backendStatus');
    if (b) { b.textContent = '🔴 Offline'; b.style.color = '#ff4444'; }
    showToast(
      'Cannot connect to backend.<br>Is <code>python main.py</code> running?',
      'error'
    );
  }
}

initialLoad();
statusPollTimer = setInterval(initialLoad, 15000);