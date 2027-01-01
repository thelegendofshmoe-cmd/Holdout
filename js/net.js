// Links the phones. One phone hosts; the others connect straight to it (WebRTC).
// mail.js introduces them using the 4-letter code. If a link drops, it is rebuilt quietly.
import { Mail, newId } from './mail.js';

// Left out because they are easy to mix up when read off a screen: B I L O Q S Z G
export const LETTERS = 'ACDEFHJKMNPRTUVWXY';
export const ICE = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
  { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478', 'turn:eu-0.turn.peerjs.com:3478?transport=tcp'], username: 'peerjs', credential: 'peerjsp' },
];
const QUIET = 7000;      // no word for this long means the link is broken
const PATIENCE = 25000;  // how long to keep trying to get it back
const wait = ms => new Promise(r => setTimeout(r, ms));

/** One direct connection to another phone. */
class Link {
  constructor(post, on) {
    this.on = on; this.heard = Date.now(); this.later = [];
    const pc = this.pc = new RTCPeerConnection({ iceServers: ICE });
    // Paths found in the first moment travel with the first note; late ones follow separately.
    pc.onicecandidate = e => { if (e.candidate && this.sent) post({ k: 'ice', d: e.candidate.toJSON() }); };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') this.on.broken(this); };
    pc.ondatachannel = e => this.use(e.channel);
  }
  use(dc) {
    this.dc = dc;
    dc.onopen = () => { this.heard = Date.now(); this.on.open(this); };
    dc.onclose = () => this.on.broken(this);
    dc.onmessage = e => { this.heard = Date.now(); let m; try { m = JSON.parse(e.data); } catch { return; } if (m && typeof m === 'object') this.on.message(this, m); };
  }
  async gathered() { const pc = this.pc; await Promise.race([wait(1300), new Promise(r => { if (pc.iceGatheringState === 'complete') r(); pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && r()); })]); this.sent = true; return pc.localDescription.toJSON(); }
  async offer() { this.use(this.pc.createDataChannel('game')); await this.pc.setLocalDescription(await this.pc.createOffer()); return this.gathered(); }
  async answer(sdp) { await this.pc.setRemoteDescription(sdp); this.flush(); await this.pc.setLocalDescription(await this.pc.createAnswer()); return this.gathered(); }
  async accept(sdp) { if (this.pc.signalingState !== 'have-local-offer') return; await this.pc.setRemoteDescription(sdp); this.flush(); }
  ice(c) { if (this.pc.remoteDescription) this.pc.addIceCandidate(c).catch(() => {}); else this.later.push(c); }
  flush() { this.later.splice(0).forEach(c => this.ice(c)); }
  get open() { return this.dc?.readyState === 'open'; }
  send(m) { if (this.open) try { this.dc.send(JSON.stringify(m)); } catch { /* the watchdog will notice */ } }
  close() { this.on = { open() {}, broken() {}, message() {} }; const pc = this.pc; setTimeout(() => pc.close(), 250); } // leaves time for a last word
}

export class Net {
  constructor() { this.links = new Map(); this.id = 'host'; this.isHost = true; this.run = 0; }

  /** on: { message(from, msg), left(id), lost(reason), wobble(isBroken), back() } */
  async host(on) {
    this.close(); this.on = on; const run = this.run;
    const code = Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
    const mail = await Mail.open(code, 'host', n => this.guestNote(n)); if (run !== this.run) return mail.close();
    this.mail = mail; await this.anyBox(run); this.code = code;
    this.watch(gap => {
      for (const [id, g] of this.links) {
        if (gap) { g.link.heard = Date.now(); continue; }
        if (g.link.open && Date.now() - g.link.heard < QUIET) g.lost = 0; else { g.lost ||= Date.now(); if (Date.now() - g.lost > PATIENCE) this.drop(id); }
      }
      this.cast({ t: 'beat' });
    });
  }
  async guestNote(n) {
    const id = n.from; let g = this.links.get(id) || this.fresh?.get(id);
    if (n.k === 'ice') { if (g?.s === n.s) g.link.ice(n.d); return; }
    if (n.k !== 'offer') return;
    if (g?.s === n.s) { if (g.reply) this.mail.send(id, { k: 'answer', s: n.s, d: g.reply }); return; } // our answer got lost: repeat it
    const link = new Link(m => this.mail?.send(id, { ...m, s: n.s }), {
      open: l => { const old = this.links.get(id); if (old && old.link !== l) old.link.close(); this.links.set(id, g); this.fresh.delete(id); g.lost = 0; },
      broken: () => { const q = this.links.get(id); if (q === g) q.lost ||= Date.now(); },
      message: (l, m) => { if (this.links.get(id) !== g) return; if (m.t === 'bye') return this.drop(id); if (m.t !== 'beat') this.on.message(id, m); },
    });
    this.fresh ||= new Map(); this.fresh.get(id)?.link.close(); g = { s: n.s, link }; this.fresh.set(id, g);
    try { g.reply = await link.answer(n.d); this.mail?.send(id, { k: 'answer', s: n.s, d: g.reply }); } catch (e) { console.warn(e); this.fresh.delete(id); }
  }

  /** `say(text)` reports progress while joining. */
  async join(code, on, say = () => {}) {
    this.close(); this.on = on; this.isHost = false; this.id = newId(); const run = this.run;
    say('Looking for the game...');
    try {
      const mail = await Mail.open(code, this.id, n => this.hostNote(n)); if (run !== this.run) return mail.close();
      this.mail = mail; await this.anyBox(run); this.code = code; await this.reach(run, say);
    } catch (e) { if (run === this.run) this.close(); throw e; }
    this.watch(gap => {
      if (gap) this.up.heard = Date.now();
      this.send({ t: 'beat' });
      if (!this.fixing && (!this.up.open || Date.now() - this.up.heard > QUIET)) this.repair(run);
    });
  }
  hostNote(n) { const t = this.trying; if (!t || n.s !== t.s) return; if (n.k === 'answer') { t.found = true; t.link.accept(n.d).catch(e => console.warn(e)); } if (n.k === 'ice') t.link.ice(n.d); }
  /** Sends an offer again and again until the host's phone picks up. */
  async reach(run, say = () => {}) {
    for (let round = 0; round < 2; round++) {
      const s = newId(), t = this.trying = { s }; let won;
      const opened = new Promise(r => { won = r; });
      const link = t.link = new Link(m => this.mail?.send('host', { ...m, s }), {
        open: () => won(true), broken: () => { if (this.up !== link) won(false); else if (!this.fixing) this.repair(run); },
        message: (l, m) => { if (this.up !== l) { this.up = l; } if (m.t === 'bye') { const on = this.on; this.close(); on.lost('The host left the game.'); } else if (m.t !== 'beat') this.on.message('host', m); },
      });
      const d = await link.offer(), start = Date.now(); let ok;
      while (ok === undefined && Date.now() - start < (t.found ? 14000 : 9000) && run === this.run) { if (!t.found) this.mail.send('host', { k: 'offer', s, d }); else say('Found it. Linking the phones...'); ok = await Promise.race([opened, wait(1800)]); }
      if (run !== this.run) { link.close(); throw new Error('Stopped.'); }
      if (ok) { if (this.up !== link) this.up?.close(); this.up = link; link.heard = Date.now(); return; }
      link.close(); this.found ||= t.found;
      if (!t.found) break;
    }
    throw new Error(this.found ? 'Found the game, but the phones could not link up. Put both on the same Wi-Fi, or connect one to the other\'s hotspot. If either phone uses a VPN, turn it off. Then try again.' : 'No game found with that code. Check the letters, and keep the game open on the host\'s phone.');
  }
  async repair(run) {
    this.fixing = true; this.on.wobble?.(true); const until = Date.now() + PATIENCE;
    while (run === this.run && Date.now() < until) {
      try { this.found = false; await this.reach(run); this.fixing = false; this.on.wobble?.(false); this.on.back?.(); return; } catch { if (run === this.run) await wait(500); }
    }
    if (run !== this.run) return;
    const on = this.on; this.close(); on.lost('Lost the connection to the host.');
  }

  async anyBox(run) {
    for (let i = 0; i < 75; i++) { if (run !== this.run) throw new Error('Stopped.'); if (this.mail.up) return; await wait(200); }
    throw new Error(navigator.onLine === false ? 'This phone is offline. Connect to Wi-Fi or mobile data, then try again.' : 'This network is blocking the game from finding other phones. Switch between Wi-Fi and mobile data, then try again.');
  }
  /** Runs `f` every 2 seconds. `gap` is true right after the phone was asleep, when silence means nothing. */
  watch(f) { let last = Date.now(); clearInterval(this.beat); this.beat = setInterval(() => { const now = Date.now(), gap = now - last > 4500; last = now; f(gap); }, 2000); }
  drop(id) { const g = this.links.get(id); if (!g) return; this.links.delete(id); g.link.close(); this.on.left(id); }
  /** To the host. On the host's own phone it is handled right away. */
  send(m) { if (this.isHost) this.on?.message('host', m); else this.up?.send(m); }
  /** From the host to everyone else. */
  cast(m) { for (const g of this.links.values()) g.link.send(m); }
  to(id, m) { this.links.get(id)?.link.send(m); }
  close() {
    this.run++; clearInterval(this.beat);
    if (this.isHost) this.cast({ t: 'bye' }); else this.send({ t: 'bye' });
    for (const g of [...this.links.values(), ...(this.fresh?.values() || [])]) g.link.close(); this.links.clear(); this.fresh?.clear();
    this.trying?.link?.close(); this.trying = null; this.up?.close(); this.up = null; this.mail?.close(); this.mail = null;
    this.code = null; this.isHost = true; this.id = 'host'; this.fixing = false; this.found = false;
  }
}
