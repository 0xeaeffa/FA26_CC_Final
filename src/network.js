const QUALITY_EVENT = new Set([
  'join',
  'joined',
  'disconnected',
  'pick_char',
  'ready',
  'start',
  'tile_move',
  'hit',
  'gameover',
  'rematch',
  'change_chars',
]); // these use QoS 1; everything else QoS 0

const Net = {
  client: null,
  room: null,
  role: null, // role: 'host' | 'guest'
  handlers: {},

  // ---------- public API (same shape as before) ----------
  on(type, fn) {
    // (this.handlers[type] ||= []).push(fn); // this is the shorthand
    if (!this.handlers[type]) {
      this.handlers[type] = [];
    }
    this.handlers[type].push(fn);
  },
  clearHandlers() {
    this.handlers = {};
  },
  emit(msg) {
    (this.handlers[msg.type] || []).forEach((fn) => fn(msg));
  },

  send(type, data = {}) {
    if (!this.client || !this.client.connected) return;

    const topic = (this.role === 'host') ? this._t('toGuest') : this._t('toHost');
    this.client.publish(topic, JSON.stringify({ type, ...data }), {
      qos: QUALITY_EVENT.has(type) ? 1 : 0,
    });
  },

  host() {
    this.role = 'host';
    this.room = makeCode();
    this._open(
      {
        will: { topic: this._t('presence'), payload: '', retain: true, qos: 1 },
      },
      () => {
        this.client.subscribe(this._t('toHost'), { qos: 1 });
        this._setPresence('open');
        this.emit({ type: 'hosted', code: this.room });
      },
    );
  },

  join(code) {
    this.role = 'guest';
    this.room = code.toUpperCase().trim();
    let found = false;

    this._open(
      {
        will: {
          topic: this._t('toHost'),
          payload: JSON.stringify({ type: 'disconnected' }),
          qos: 1,
        },
      },
      () => {
        this.client.subscribe([this.t('presence'), this.t('toGuest')], {
          qos: 1,
        });

        // retained presence arrives right away if the room exists
        setTimeout(() => {
          if (!found) {
            this.emit({ type: 'join_error', reason: 'Room not found' });
            this.leave();
          }
        }, 1500);
      },
    );

    // guest-only: watch presence
    this.onPresence = (state) => {
      if (state === null) {
        // empty payload = host gone
        if (found) this.emit({ type: 'disconnected' }); // what the fuck 
        return;
      }
      if (!found) {
        found = true;
        if (state.state === 'full') {
          this.emit({ type: 'join_error', reason: 'Room is full' });
          this.leave();
        } else {
          this.send('join');
        }
      }
    };
  },

  leave() {
    if (this.client) {
      if (this.role === 'host')
        this.client.publish(this._t('presence'), '', { retain: true });
      else this.send('disconnected');
      this.client.end(true);
    }
    this.client = null;
  },

  _t(name) {
    return `${TOPIC_BASE}/${this.room}/${name}`;
  },

  _setPresence(state) {
    this.client.publish(this._t('presence'), JSON.stringify({ state }), {
      retain: true,
      qos: 1,
    });
  },

  _open(opts, onConnect) {
    this.client = mqtt.connect(MQTT_URL, {
      keepalive: 15, // so Last Will fires within ~20s of a dropped tab
      reconnectPeriod: 0, // don't silently reconnect mid-game
      connectTimeout: 8000,
      ...opts,
    });
    this.client.on('connect', onConnect);
    this.client.on('error', () => this.emit({ type: 'server_error' }));
    this.client.on('close', () => this.emit({ type: 'disconnected' }));
    this.client.on('message', (topic, payload) => this._route(topic, payload));
  },

  _route(topic, payload) {
    const text = payload.toString();

    if (topic.endsWith('/presence')) {
      // guest only
      this.onPresence && this.onPresence(text ? JSON.parse(text) : null);
      return;
    }
    let msg;
    try {
      msg = JSON.parse(text);
    } catch {
      return;
    }

    if (this.role === 'host' && msg.type === 'join') {
      // host handles joins itself
      this._setPresence('full');
      this.send('joined');
      this.emit({ type: 'peer_joined' });
      return;
    }
    if (this.role === 'guest' && msg.type === 'joined') {
      this.emit(msg);
      return;
    }
    this.emit(msg); // everything else goes to the game
  },
};

function makeCode() {
  const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  return Array.from(
    { length: 5 },
    () => L[Math.floor(Math.random() * L.length)],
  ).join('');
}
