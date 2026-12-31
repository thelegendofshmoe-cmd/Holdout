// Links the phones. One phone hosts; the others connect straight to it.
// A free matchmaking server (PeerJS) introduces them using the 4-letter code, then steps aside.
const PREFIX = 'holdout-v1-', LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const opts = () => { // ?peer=localhost:9000 points at a test server on this computer
  const p = new URLSearchParams(location.search).get('peer')?.match(/^localhost:(\d+)$/);
  return p ? { host: 'localhost', port: +p[1], path: '/', secure: false } : {};
};
const why = e => ({
  'peer-unavailable': 'No game with that code. Check the letters, and that the host still has it open.',
  network: 'Could not reach the matchmaking server. Check your internet connection.',
  'server-error': 'The matchmaking server is not answering. Try again in a minute.',
  'browser-incompatible': 'This browser cannot link phones. Use Chrome or Safari.',
})[e.type] || 'The phones could not connect. Try putting them on the same Wi-Fi.';

export class Net {
  constructor() { this.links = new Map(); this.seen = new Map(); this.id = 'host'; this.isHost = true; }
  /** on: { message(from, msg), left(id), lost(reason) } */
  async host(on) {
    this.on = on; this.isHost = true; this.id = 'host';
    for (let tries = 0; ; tries++) {
      const code = Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
      try { await this.open(PREFIX + code); this.code = code; break; } catch (e) { if (e.type !== 'unavailable-id' || tries > 4) throw new Error(why(e)); }
    }
    this.peer.on('connection', c => {
      c.on('open', () => { this.links.set(c.peer, c); this.seen.set(c.peer, Date.now()); });
      c.on('data', m => { this.seen.set(c.peer, Date.now()); if (m && typeof m === 'object' && this.links.has(c.peer)) on.message(c.peer, m); });
      c.on('close', () => this.drop(c.peer)); c.on('error', () => this.drop(c.peer));
    });
    this.peer.on('disconnected', () => { if (!this.gone) setTimeout(() => { try { this.peer?.reconnect(); } catch { /* links already made keep working */ } }, 2000); });
    this.beat = setInterval(() => { for (const [id, t] of this.seen) if (Date.now() - t > 12000) this.drop(id); this.cast({ t: 'beat' }); }, 2000);
  }
  async join(code, on) {
    this.on = on; this.isHost = false;
    try { await this.open(); } catch (e) { throw new Error(why(e)); }
    this.id = this.peer.id; this.code = code;
    await new Promise((ok, no) => {
      const c = this.up = this.peer.connect(PREFIX + code, { serialization: 'json', reliable: true });
      const late = setTimeout(() => no(new Error(why({}))), 15000);
      c.on('open', () => { clearTimeout(late); ok(); }); this.peer.on('error', e => { clearTimeout(late); no(new Error(why(e))); });
      c.on('data', m => { this.heard = Date.now(); if (m && typeof m === 'object') on.message('host', m); });
      c.on('close', () => { if (!this.gone) on.lost('The host left the game.'); });
    }).catch(e => { this.close(); throw e; });
    this.heard = Date.now();
    this.beat = setInterval(() => { this.send({ t: 'beat' }); if (Date.now() - this.heard > 12000) { on.lost('Lost the connection to the host.'); } }, 2000);
  }
  open(id) {
    this.gone = false;
    return new Promise((ok, no) => { const p = this.peer = id ? new Peer(id, opts()) : new Peer(opts()); p.on('open', () => ok()); p.on('error', no); setTimeout(() => no({ type: 'network' }), 12000); });
  }
  drop(id) { const c = this.links.get(id); if (!c) return; this.links.delete(id); this.seen.delete(id); c.close(); this.on.left(id); }
  /** To the host. On the host's own phone it is handled right away. */
  send(m) { if (this.isHost) this.on?.message('host', m); else if (this.up?.open) this.up.send(m); }
  /** From the host to everyone else. */
  cast(m) { for (const c of this.links.values()) if (c.open) c.send(m); }
  to(id, m) { this.links.get(id)?.send(m); }
  close() { this.gone = true; clearInterval(this.beat); this.peer?.destroy(); this.peer = null; this.links.clear(); this.seen.clear(); this.up = null; this.code = null; this.isHost = true; this.id = 'host'; }
}
