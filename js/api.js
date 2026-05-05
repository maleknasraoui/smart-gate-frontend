/**
 * Smart Gate — API Helper
 * All HTTP communication with the backend
 */

const BACKEND_URL = 'https://smart-gate-backend.onrender.com';

const API = {

  // ─── Auth ────────────────────────────────────────────────────────────

  async login(username, password) {
    return this._post('/api/auth/login', { username, password }, false);
  },

  async getMe() {
    return this._get('/api/auth/me');
  },

  async changePassword(oldPw, newPw) {
    return this._post('/api/auth/change-password', {
      old_password: oldPw,
      new_password: newPw
    });
  },

  // ─── Status ──────────────────────────────────────────────────────────

  async getStatus() {
    return this._get('/api/status');
  },

  // ─── Door / Alarm / Camera controls ─────────────────────────────────

  async openDoor() {
    return this._post('/api/control/door', { action: 'open' });
  },

  async closeDoor() {
    return this._post('/api/control/door', { action: 'close' });
  },

  async setAlarm(on) {
    return this._post('/api/control/alarm', { action: on ? 'on' : 'off' });
  },

  async setCamera(angle) {
    return this._post('/api/control/camera', { angle });
  },

  async setTracking(enabled) {
    return this._post('/api/control/tracking', { enabled });
  },

  // ─── Users ───────────────────────────────────────────────────────────

  async getUsers() {
    return this._get('/api/users/');
  },

  async createUser(name, rfid_uid, role = 'user', web_username = '', web_password = '') {
    return this._post('/api/users/', {
      name,
      rfid_uid,
      role,
      web_username: web_username || '',
      web_password: web_password || ''
    });
  },

  async updateUser(id, data) {
    return this._put(`/api/users/${id}`, data);
  },

  async deleteUser(id) {
    return this._delete(`/api/users/${id}`);
  },

  async checkRFID(uid) {
    return this._get(`/api/users/check-rfid/${uid}`);
  },

  // Check card without triggering gate access — for admin registration
  async checkRFIDOnly(uid) {
    return this._post('/api/rfid/check', { uid });
  },

  // ─── Logs ────────────────────────────────────────────────────────────

  async getLogs(limit = 100, access_type = null) {
    let url = `/api/logs/?limit=${limit}`;
    if (access_type) url += `&access_type=${access_type}`;
    return this._get(url);
  },

  async clearLogs() {
    return this._delete('/api/logs/');
  },

  // ─── YOLO ────────────────────────────────────────────────────────────

  async getYoloStatus() {
    return this._get('/api/yolo/status');
  },

  getYoloFrameUrl() {
    return `${BACKEND_URL}/api/yolo/frame?t=${Date.now()}`;
  },

  // ─── Camera ──────────────────────────────────────────────────────────

  getCameraStreamUrl() {
    return `${BACKEND_URL}/api/camera/stream`;
  },

  async listCameras() {
    return this._get('/api/camera/list');
  },

  async selectCamera(index) {
    return this._post('/api/camera/select', { index });
  },

  // ─── Internal HTTP methods ───────────────────────────────────────────

  _getToken() {
    return localStorage.getItem('token');
  },

  _getHeaders(auth = true) {
    const headers = { 'Content-Type': 'application/json' };
    if (auth) {
      const token = this._getToken();
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
    }
    return headers;
  },

  async _request(method, path, body = null, auth = true) {
    const url     = `${BACKEND_URL}${path}`;
    const options = {
      method,
      headers: this._getHeaders(auth)
    };

    if (body !== null) {
      options.body = JSON.stringify(body);
    }

    let res;
    try {
      res = await fetch(url, options);
    } catch (err) {
      throw new Error(
        `Cannot connect to server at ${BACKEND_URL}.\nIs python main.py running?`
      );
    }

    // Token expired or invalid → back to login
    if (res.status === 401 && auth) {
      localStorage.clear();
      window.location.href = 'index.html';
      return;
    }

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      throw new Error(data.detail || `Request failed (${res.status})`);
    }

    return data;
  },

  _get(path, auth = true) {
    return this._request('GET', path, null, auth);
  },

  _post(path, body, auth = true) {
    return this._request('POST', path, body, auth);
  },

  _put(path, body, auth = true) {
    return this._request('PUT', path, body, auth);
  },

  _delete(path, auth = true) {
    return this._request('DELETE', path, null, auth);
  }
};

// ─── Auth Guard ──────────────────────────────────────────────────────────

function requireAuth(requiredRole = null) {
  const token = localStorage.getItem('token');
  const role  = localStorage.getItem('role');

  if (!token) {
    window.location.href = 'index.html';
    return false;
  }

  if (requiredRole && role !== requiredRole) {
    window.location.href = role === 'admin'
      ? 'dashboard-admin.html'
      : 'dashboard-user.html';
    return false;
  }

  return true;
}

function logout() {
  localStorage.clear();
  window.location.href = 'index.html';
}
