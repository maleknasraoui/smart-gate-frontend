/**
 * WebSocket Manager — real-time connection to backend
 */

const WS_URL = 'ws://localhost:8000/ws';

class GateWebSocket {
  constructor() {
    this.socket      = null;
    this.handlers    = {};
    this.connected   = false;
    this.retryDelay  = 3000;
    this.pingTimer   = null;
    this._retryTimer = null;
  }

  connect() {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) return;

    console.log('[WS] Connecting to', WS_URL);

    try {
      this.socket = new WebSocket(WS_URL);
    } catch (e) {
      console.error('[WS] Cannot create socket:', e);
      this._scheduleRetry();
      return;
    }

    this.socket.onopen = () => {
      console.log('[WS] Connected');
      this.connected = true;
      this._updateUI(true);
      this._startPing();
      this._emit('connected', {});
    };

    this.socket.onmessage = (event) => {
      if (event.data === 'pong') return;
      try {
        const msg = JSON.parse(event.data);
        console.log('[WS] Event:', msg.event, msg.data);
        this._emit(msg.event, msg.data);
      } catch (e) {
        // ignore malformed
      }
    };

    this.socket.onclose = () => {
      console.log('[WS] Disconnected');
      this.connected = false;
      this._updateUI(false);
      this._stopPing();
      this._scheduleRetry();
    };

    this.socket.onerror = () => {
      this.connected = false;
      this._updateUI(false);
    };
  }

  on(event, callback) {
    if (!this.handlers[event]) this.handlers[event] = [];
    this.handlers[event].push(callback);
    return this;
  }

  disconnect() {
    this._stopPing();
    if (this._retryTimer) clearTimeout(this._retryTimer);
    if (this.socket) this.socket.close();
  }

  _emit(event, data) {
    (this.handlers[event]  || []).forEach(cb => { try { cb(data); } catch(e){} });
    (this.handlers['*']    || []).forEach(cb => { try { cb(event, data); } catch(e){} });
  }

  _scheduleRetry() {
    if (this._retryTimer) clearTimeout(this._retryTimer);
    this._retryTimer = setTimeout(() => {
      if (!this.connected) this.connect();
    }, this.retryDelay);
  }

  _startPing() {
    this.pingTimer = setInterval(() => {
      if (this.socket && this.socket.readyState === WebSocket.OPEN) {
        this.socket.send('ping');
      }
    }, 25000);
  }

  _stopPing() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  _updateUI(connected) {
    document.querySelectorAll('.ws-status').forEach(el => {
      el.textContent = connected ? '🟢 Live' : '🔴 Reconnecting...';
      el.style.color = connected ? '#00ff88' : '#ff4444';
    });
  }
}

const ws = new GateWebSocket();