// Passing notes between phones before they are linked.
// Each "box" is a different free public service. All of them are used at once, so the game
// still connects when some are down or blocked. Notes are scrambled with a key made from the
// 4-letter code, and only used to introduce the phones: no game data or pictures go this way.
import { schnorr } from '../vendor/schnorr.min.js';
const enc = new TextEncoder(), dec = new TextDecoder();
const hex = b => [...b].map(v => v.toString(16).padStart(2, '0')).join('');
export const newId = () => hex(crypto.getRandomValues(new Uint8Array(6)));

const SERVICES = [
  ['ntfy', 'https://ntfy.sh'],
  ['swarm', 'wss://tracker.openwebtorrent.com'],
  ['nostr', 'wss://nos.lol'],
  ['nostr', 'wss://relay.damus.io'],
  ['nostr', 'wss://relay.primal.net'],
  ['nostr', 'wss://nostr.mom'],
  ['nostr', 'wss://relay.nostr.net'],
  ['mqtt', 'wss://broker.emqx.io:8084/mqtt'],
  ['mqtt', 'wss://broker.hivemq.com:8884/mqtt'],
  ['peer', 'wss://0.peerjs.com/peerjs'],
];
/** ?test=mqtt:1885,peer:9000 swaps in test services running on this computer. */
export function services() {
  const t = new URLSearchParams(location.search).get('test'); if (!/^(\w+:\d+,?)+$/.test(t || '')) return SERVICES;
  return t.split(',').map(v => v.split(':')).map(([k, p]) => [k, { mqtt: `ws://localhost:${p}/mqtt`, peer: `ws://localhost:${p}/peerjs`, swarm: `ws://localhost:${p}`, nostr: `ws://localhost:${p}`, ntfy: `http://localhost:${p}` }[k]]);
}

/** One connection that keeps coming back until it is closed. */
class Box {
  constructor(url, room, me, got) { Object.assign(this, { url, room, me, got, open: false, wait: 700 }); this.dial(); }
  dial() {
    if (this.dead) return;
    let s; try { s = this.s = this.socket(); } catch { return this.again(); }
    s.binaryType = 'arraybuffer';
    const slow = setTimeout(() => s.close(), 9000);
    s.onopen = () => this.hello(); s.onmessage = e => { try { this.read(e.data); } catch { /* not for us */ } };
    s.onclose = () => { clearTimeout(slow); if (this.s !== s) return; this.open = false; clearInterval(this.beat); this.again(); };
    this.ready = () => { clearTimeout(slow); this.open = true; this.wait = 700; clearInterval(this.beat); this.beat = setInterval(() => this.ping(), 5000); this.onready?.(); };
  }
  again() { clearTimeout(this.t); if (!this.dead) this.t = setTimeout(() => this.dial(), this.wait = Math.min(8000, this.wait * 1.7)); }
  /** Phones quietly cut connections while the screen is off. Start fresh when it is back. */
  refresh() { if (this.open && this.s.readyState === 1) return this.ping(); this.wait = 700; const s = this.s; this.s = null; s?.close(); clearTimeout(this.t); this.dial(); }
  close() { this.dead = true; clearTimeout(this.t); clearInterval(this.beat); this.s?.close(); }
}

/** The few parts of MQTT 3.1.1 needed to listen on one topic and post to another. */
class MqttBox extends Box {
  socket() { this.buf = new Uint8Array(0); return new WebSocket(this.url, 'mqtt'); }
  str(s) { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; }
  put(type, body) { const n = []; let l = body.length; do { n.push(l % 128 | (l > 127 ? 128 : 0)); l = Math.floor(l / 128); } while (l); if (this.s?.readyState === 1) this.s.send(new Uint8Array([type, ...n, ...body])); }
  hello() { this.put(0x10, [...this.str('MQTT'), 4, 2, 0, 30, ...this.str('ho' + newId())]); }
  ping() { this.put(0xc0, []); }
  post(to, text) { if (this.open) this.put(0x30, [...this.str(`${this.room}/${to}`), ...enc.encode(text)]); }
  read(data) {
    const all = new Uint8Array(this.buf.length + data.byteLength); all.set(this.buf); all.set(new Uint8Array(data), this.buf.length); let at = 0;
    for (;;) { // packets can arrive glued together or in pieces
      let len = 0, mul = 1, i = at + 1, b;
      do { if (i >= all.length) { this.buf = all.slice(at); return; } b = all[i++]; len += (b & 127) * mul; mul *= 128; } while (b & 128);
      if (i + len > all.length) { this.buf = all.slice(at); return; }
      const kind = all[at] >> 4, body = all.slice(i, i + len); at = i + len;
      if (kind === 2) { if (body[1]) this.s.close(); else this.put(0x82, [0, 1, ...this.str(`${this.room}/${this.me}`), 0]); }
      if (kind === 9) this.ready();
      if (kind === 3) this.got(dec.decode(body.slice(2 + (body[0] << 8 | body[1]))));
    }
  }
}
/** The PeerJS server, spoken to directly. */
class PeerBox extends Box {
  socket() { this.token ||= newId(); return new WebSocket(`${this.url}?key=peerjs&id=${this.room}-${this.me}&token=${this.token}&version=1.5.5`); }
  hello() {}
  ping() { if (this.s?.readyState === 1) this.s.send('{"type":"HEARTBEAT"}'); }
  post(to, text) { if (this.open) this.s.send(JSON.stringify({ type: 'OFFER', dst: `${this.room}-${to}`, payload: { sdp: { type: 'offer', sdp: text }, type: 'data', connectionId: 'dc_' + newId(), label: 'game', reliable: true, serialization: 'json', browser: 'chrome' } })); }
  read(data) { const m = JSON.parse(data); if (m.type === 'OPEN') this.ready(); if (m.type === 'ID-TAKEN') this.s.close(); if (m.type === 'OFFER') this.got(m.payload.sdp.sdp); else if (m.type !== 'OPEN') this.said = 'said ' + m.type + ' ' + (m.payload?.msg || ''); }
}

/** ntfy.sh: post a note to a topic, listen to a topic. Keeps notes for a while, so a phone that was asleep still gets them. */
class NtfyBox extends Box {
  socket() { return new WebSocket(`${this.url.replace('http', 'ws')}/${this.room}-${this.me}/ws?since=20s`); }
  hello() {}
  ping() {}
  post(to, text) { if (this.open) fetch(`${this.url}/${this.room}-${to}`, { method: 'POST', body: text }).then(q => { if (!q.ok) this.said = 'said ' + q.status; }, () => fetch(`${this.url}/${this.room}-${to}/publish?message=${encodeURIComponent(text)}`).catch(e => { this.said = e.message; })); }
  read(data) { const m = JSON.parse(data); if (m.event === 'open') this.ready(); if (m.event === 'message') this.got(m.message); }
}
/** WebTorrent trackers: made for introducing browsers to each other. Everyone in the room gets each note. */
class SwarmBox extends Box {
  socket() { this.myId ||= newId().padEnd(20, '0'); return new WebSocket(this.url); }
  call(extra) { if (this.s?.readyState === 1) this.s.send(JSON.stringify({ action: 'announce', info_hash: this.room.slice(-20), peer_id: this.myId, uploaded: 0, downloaded: 0, left: 1, ...extra })); }
  hello() { this.call({ event: 'started', numwant: 0, offers: [] }); }
  ping() { if (Date.now() - (this.pinged || 0) > 25000) { this.pinged = Date.now(); this.call({ numwant: 0, offers: [] }); } }
  post(to, text) { if (this.open) this.call({ numwant: 8, offers: Array.from({ length: 8 }, () => ({ offer_id: newId().padEnd(20, '0'), offer: { type: 'offer', sdp: text } })) }); }
  read(data) { const m = JSON.parse(data); if (m.info_hash && !this.open && !m['failure reason']) this.ready(); if (m.offer) this.got(m.offer.sdp); if (m['failure reason']) this.said = 'said ' + m['failure reason']; else if (m.complete !== undefined) this.said = `${m.complete + m.incomplete} in room`; }
}
/** Nostr relays: every note is signed with a throwaway key, and relays pass it on without keeping it. */
class NostrBox extends Box {
  socket() { return new WebSocket(this.url); }
  hello() { this.s.send(JSON.stringify(['REQ', 'holdout', { kinds: [27311], '#x': [`${this.room}-${this.me}`] }])); this.ready(); }
  ping() {}
  async post(to, text) {
    if (!this.open) return; this.secret ||= crypto.getRandomValues(new Uint8Array(32)); this.pub ||= hex(schnorr.getPublicKey(this.secret));
    const e = { pubkey: this.pub, created_at: Math.floor(Date.now() / 1000), kind: 27311, tags: [['x', `${this.room}-${to}`]], content: text };
    const id = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(JSON.stringify([0, e.pubkey, e.created_at, e.kind, e.tags, e.content]))));
    if (this.s.readyState === 1) this.s.send(JSON.stringify(['EVENT', { id: hex(id), ...e, sig: hex(schnorr.sign(id, this.secret)) }]));
  }
  read(data) { const m = JSON.parse(data); if (m[0] === 'EVENT') this.got(m[2].content); if ((m[0] === 'OK' && !m[2]) || m[0] === 'CLOSED' || m[0] === 'NOTICE') this.said = 'said ' + String(m.at(-1)).slice(0, 60); }
}
const KINDS = { nostr: NostrBox, ntfy: NtfyBox, swarm: SwarmBox, mqtt: MqttBox, peer: PeerBox };

export class Mail {
  /** `me` is this phone's address in the room, `got(note)` hears every note once. */
  static async open(code, me, got, list = services()) {
    const m = new Mail(), base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('holdout-v2'), iterations: 120000 }, base, 384));
    m.key = await crypto.subtle.importKey('raw', bits.slice(16), 'AES-GCM', false, ['encrypt', 'decrypt']);
    m.me = me; m.seen = new Set(); m.got = got;
    m.boxes = list.map(([kind, url]) => new KINDS[kind](url, 'holdout' + hex(bits.slice(0, 16)), me, t => m.unpack(t)));
    m.boxes.forEach(b => { b.onready = () => m.onready?.(); });
    m.wakeUp = () => { if (!document.hidden) m.boxes.forEach(b => b.refresh()); }; document.addEventListener('visibilitychange', m.wakeUp); addEventListener('online', m.wakeUp);
    return m;
  }
  get up() { return this.boxes.filter(b => b.open).length; }
  async send(to, note) {
    const iv = crypto.getRandomValues(new Uint8Array(12)), body = enc.encode(JSON.stringify({ ...note, to, from: this.me, id: newId() }));
    const out = new Uint8Array([...iv, ...new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, body))]);
    let s = ''; for (const v of out) s += String.fromCharCode(v); const text = btoa(s);
    this.boxes?.forEach(b => b.post(to, text));
  }
  async unpack(text) {
    try {
      const raw = Uint8Array.from(atob(text), c => c.charCodeAt(0));
      const n = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, this.key, raw.slice(12))));
      if (n.to !== this.me || this.seen.has(n.id) || this.shut) return; this.seen.add(n.id); // the same note arrives once per service
      this.got(n);
    } catch { /* someone else's noise */ }
  }
  close() { this.shut = true; document.removeEventListener('visibilitychange', this.wakeUp); removeEventListener('online', this.wakeUp); this.boxes.forEach(b => b.close()); }
}
