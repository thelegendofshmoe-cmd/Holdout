// Ties the screens, the two modes and the phone link together.
import * as T from '../vendor/three.min.js';
import qrcode from '../vendor/qrcode.mjs';
import { Stage } from './stage.js';
import { Shooter } from './shooter.js';
import { Survive } from './survive.js';
import { Versus } from './versus.js';
import { Eyes } from './detect.js';
import { Net, LETTERS } from './net.js';
import { Cam, RoomSense, TurnSense, DragSense, canTrackRoom, isPhone } from './sense.js';
import { RoomView } from './roomview.js';
import { ZombieView } from './zombieview.js';
import { boxRoom } from './room.js';
import { unlock, play } from './sound.js';
import * as ui from './ui.js';
const { $ } = ui;
const save = { get: (k, d) => { try { return localStorage.getItem('holdout.' + k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('holdout.' + k, v); } catch { /* private window */ } } };

class App {
  constructor() {
    this.stage = new Stage($('view')); this.controls = ui.controls(); this.shooter = new Shooter(this.stage, this.controls);
    this.cam = new Cam($('cam')); this.eyes = new Eyes(this.cam); this.net = new Net(); this.survive = new Survive(this); this.versus = new Versus(this);
    this.hosting = { message: (f, m) => this.hostHears(f, m), left: id => this.playerLeft(id) }; this.net.on = this.hosting;
    this.looks = new Map(); this.crew = []; this.mode = null; this.stage.tick = (dt, f) => this.tick(dt, f);
    canTrackRoom().then(v => { this.tracks = v; this.trackNote(); });
    $('name').value = save.get('name', ''); this.wire(); this.home(); if (this.stage.blind) ui.toast('This browser has 3D graphics turned off, so the game cannot be shown here. Try Chrome or Safari.', 8000);
    const code = new URLSearchParams(location.search).get('join'); if (/^[A-Za-z]{4}$/.test(code || '')) { $('code').value = code.toUpperCase(); ui.show('join'); }
  }
  trackNote() { $('trackNote').textContent = this.tracks ? 'This phone can track your room, so you can walk around in the game.' : isPhone() ? 'This phone cannot track a room, so you will stand in one spot and turn. Room tracking needs Chrome on an Android phone that supports ARCore.' : 'On a computer: drag to look, W A S D to walk, Space to fire, R to reload, E to board up.'; }
  get name() { return $('name').value.trim().slice(0, 12) || 'Player'; }

  /* ---------- menu ---------- */
  home() {
    this.leave(); ui.show('home'); const w = +save.get('wave', 0); $('best').textContent = w ? `Your best: wave ${w}` : '';
    this.stage.resetCamera(); const m = this.menu = new T.Group(), pts = boxRoom(4.6, 4), b = [{ wall: 0, u: 2.3, x: 0, z: -2, nx: 0, nz: 1 }];
    m.room = new RoomView(pts, b, { solid: true }); m.room.gates[0].planks.forEach((p, i) => { p.visible = i === 0 || i === 2; }); m.z = new ZombieView(); m.add(m.room, m.z); this.stage.scene.add(m); m.list = [{ id: 3, kind: 'walker', x: .02, z: -2.42, face: 0, st: 'tear', b: 0, t: 0 }, { id: 8, kind: 'runner', x: -.75, z: -3.5, face: .2, st: 'out', b: 0, t: 0 }, { id: 6, kind: 'walker', x: .6, z: -3.3, face: -.2, st: 'out', b: 0, t: 0 }]; m.z.sync(m.list);
  }
  menuTick(dt) {
    const m = this.menu, c = this.stage.camera, n = this.stage.now, tall = innerHeight > innerWidth;
    c.position.set(Math.sin(n * .25) * .18, tall ? 1.42 : 1.35, tall ? 1.15 : .7); c.lookAt(tall ? 0 : -.75, tall ? .72 : .98, -2); m.z.update(dt, n); m.room.update(dt); if (Math.sin(n * 1.3) > .4) m.room.rattle(0);
  }
  dropMenu() { if (!this.menu) return; this.menu.room.dispose(); this.menu.removeFromParent(); this.menu = null; }
  leave() {
    this.dropMenu(); this.net.close(); this.survive.clear(); this.versus.clear(); this.shooter.stop(); this.sense?.stop(); this.sense = null; this.cam.stop(); this.mode = null; this.crew = []; this.looks.clear(); this.guide = null; this.playing = false; this.scanFor = null; ui.bigOff();
    this.lock?.release?.().catch(() => {}); this.lock = null;
  }
  /** From a tap: sound on, screen kept awake. Never goes full screen by itself. */
  wake() { unlock(); navigator.wakeLock?.request('screen').then(l => { this.lock = l; }).catch(() => {}); }
  fill() { return document.fullscreenElement ? Promise.resolve() : Promise.resolve(document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })).catch(() => {}); }

  /* ---------- sideways ---------- */
  // Turning the phone always works when auto-rotate is on. This button is for when it is off.
  // Browsers only allow it in full screen, and iPhones do not allow it at all, so there it stays hidden.
  get sideways() { return innerWidth > innerHeight; }
  turnLabel() { const can = isPhone() && !!screen.orientation?.lock && !!document.documentElement.requestFullscreen; document.querySelectorAll('.turn').forEach(b => { b.hidden = !can; b.textContent = this.sideways ? 'Turn upright' : 'Turn sideways'; }); }
  async turn() {
    const to = this.sideways ? 'portrait' : 'landscape'; if (!this.stage.renderer.xr.isPresenting) await this.fill();
    try { await screen.orientation.lock(to); this.held = to; } catch { ui.toast('This phone would not switch by itself. Turn on auto-rotate, then turn the phone.', 5000); }
  }
  fullLabel() { const can = isPhone() && !!document.documentElement.requestFullscreen; document.querySelectorAll('.full').forEach(b => { b.hidden = !can || this.stage.renderer.xr.isPresenting; b.textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen'; }); }
  async full() { if (document.fullscreenElement) { this.held = null; await document.exitFullscreen().catch(() => {}); } else await this.fill(); }
  holdTurn() { if (this.held) screen.orientation?.lock?.(this.held).catch(() => {}); }

  wire() {
    const tap = (id, f) => $(id).addEventListener('click', () => { unlock(); f(); });
    document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => { unlock(); ui.show(b.dataset.go); $('joinBad').textContent = ''; }));
    $('name').addEventListener('input', () => save.set('name', $('name').value));
    tap('solo', () => { this.net.on = this.hosting; this.mode = 'zombies'; this.crew = [{ id: 'host', name: this.name }]; this.enterRoom(); });
    tap('hostZ', () => this.hostGame('zombies')); tap('hostV', () => this.hostGame('versus')); tap('warm', () => this.warm());
    tap('goJoin', () => this.join()); $('code').addEventListener('keydown', e => { if (e.key === 'Enter') this.join(); });
    tap('leave', () => this.home()); tap('lobbyGo', () => this.lobbyGo()); tap('share', () => this.shareLink());
    tap('mark', () => this.scanFor ? this.takeLook() : this.survive.mark()); $('pad').addEventListener('click', () => { if (isPhone() && !this.scanFor && this.survive.phase === 'scan') this.survive.mark(); });
    tap('undo', () => this.survive.undo()); tap('scanDone', () => this.survive.finishScan()); tap('skip', () => this.survive.skip()); tap('scanQuit', () => this.scanFor ? this.endLook() : this.home());
    tap('pause', () => { this.fullLabel(); $('pauseText').textContent = this.net.links.size || !this.net.isHost ? 'The others keep playing while this is open.' : 'Everything is frozen until you come back.'; this.survive.frozen = !this.net.links.size && this.net.isHost; this.controls.reset(); ui.sheet('paused'); });
    tap('resume', () => { this.survive.frozen = false; ui.sheet('paused', false); }); tap('quit', () => this.home()); tap('overHome', () => this.home());
    tap('again', () => this.again()); tap('waitQuit', () => this.home()); tap('waitGo', () => this.waitGo?.());
    document.querySelectorAll('.turn').forEach(b => b.addEventListener('click', () => this.turn())); addEventListener('resize', () => this.turnLabel()); this.turnLabel();
    document.querySelectorAll('.full').forEach(b => b.addEventListener('click', () => this.full())); document.addEventListener('fullscreenchange', () => this.fullLabel()); this.fullLabel();
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.controls.reset(); if (this.playing && this.sense && this.mode === 'zombies' && !this.net.links.size && this.net.isHost) $('pause').click(); } else { if (this.playing) this.wake(); if (this.cam.stream) (this.cam.stream.active ? this.cam.v.play() : this.cam.start()).catch(() => {}); } });
  }

  /* ---------- lobby ---------- */
  async hostGame(mode) {
    this.wake(); this.mode = mode; ui.show('lobby'); $('lobbyCode').textContent = '....'; $('qr').replaceChildren(); this.crew = [{ id: 'host', name: this.name }]; this.drawLobby();
    if (mode === 'versus') this.openCamera();
    try { await this.net.host(this.hosting); } catch (e) { ui.toast(e.message, 6000); return this.home(); }
    if (this.mode !== mode) return;
    $('lobbyCode').textContent = this.net.code; const q = qrcode(0, 'M'); q.addData(this.link); q.make(); $('qr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); this.drawLobby();
  }
  get link() { const u = new URL(location.href); u.hash = ''; u.searchParams.delete('v'); u.searchParams.set('join', this.net.code); return u.href; }
  async shareLink() { const url = this.link; try { if (navigator.share) await navigator.share({ title: 'Holdout', text: 'Join my game: ' + this.net.code, url }); else { await navigator.clipboard.writeText(url); ui.toast('Link copied.'); } } catch (e) { if (e.name !== 'AbortError') ui.toast(url, 8000); } }
  async join() {
    const code = $('code').value.trim().toUpperCase(); if (!/^[A-Z]{4}$/.test(code)) { $('joinBad').textContent = 'The code is 4 letters.'; return; }
    const odd = [...code].filter(c => !LETTERS.includes(c)); if (odd.length) { $('joinBad').textContent = `Codes never use the letter ${odd[0]}. Look at the host's screen again.`; return; }
    this.wake(); $('goJoin').disabled = true; const say = t => { $('joinBad').textContent = t; };
    try { await this.net.join(code, { message: (f, m) => this.guestHears(m), lost: why => { ui.toast(why, 6000); this.home(); }, wobble: bad => ui.toast(bad ? 'Connection lost. Reconnecting...' : 'Reconnected.', bad ? 26000 : 1800), back: () => this.net.send({ t: 'hi', name: this.name }) }, say); this.sayHi(); $('joinBad').textContent = ''; } catch (e) { $('joinBad').textContent = e.message; } finally { $('goJoin').disabled = false; }
  }
  /** Keep knocking until the host answers, in case the first hello got lost. */
  sayHi(tries = 0) { if (this.mode || !this.net.up) return; if (tries > 9) { ui.toast('The host did not answer. Try joining again.', 5000); return this.home(); } this.net.send({ t: 'hi', name: this.name }); setTimeout(() => this.sayHi(tries + 1), 1500); }
  async openCamera() { this.dropMenu(); this.eyes.load(); try { await this.cam.start(); } catch (e) { ui.toast(e.message, 8000); } if (this.mode) this.drawLobby(); }
  drawLobby() {
    const host = this.net.isHost, v = this.mode === 'versus', n = this.crew.length;
    $('lobbyMode').textContent = v ? 'Versus. Friends join with this code:' : 'Zombies. Friends join with this code:'; if (!host) $('lobbyCode').textContent = this.net.code; $('qr').hidden = $('share').hidden = !host;
    $('crew').replaceChildren(...this.crew.map(p => {
      const li = ui.el('li'), me = p.id === this.net.id; li.append(ui.el('span', p.name + (me ? ' (you)' : '')));
      if (v && n > 2) { if (me) li.append(ui.el('small', p.seen ? 'outfit scanned' : 'needs a scan by someone else')); else { const b = ui.el('button', p.seen ? 'Scan again' : 'Scan outfit'); b.onclick = () => { unlock(); this.startLook(p); }; li.append(b); } } else if (p.note) li.append(ui.el('small', p.note));
      return li;
    }));
    const need = v && n > 2 && this.crew.some(p => !p.seen);
    $('lobbyNote').textContent = !host ? (v ? 'Waiting for the host to start.' : 'Waiting for the host to scan the room.') : n < 2 ? 'Waiting for someone to join.' : need ? 'With 3 or more, the game tells you apart by your clothes. Scan each player, and wear different colours.' : v ? 'Everyone ready.' : 'You scan the room first. Then they line up with it.';
    $('lobbyGo').hidden = !host; $('lobbyGo').textContent = v ? 'Start the match' : 'Scan the room'; $('lobbyGo').disabled = n < 2 || need;
  }
  tellLobby() { this.net.cast({ t: 'lobby', mode: this.mode, crew: this.crew }); if (!$('lobby').hidden) this.drawLobby(); if (!$('wait').hidden) this.drawWait(); }
  lobbyGo() { if (this.mode === 'zombies') return this.enterRoom(); this.wake(); this.net.cast({ t: 'go' }); this.playing = true; this.versus.startPlay(); this.versus.hostStart(this.crew, this.looks); }

  hostHears(from, m) {
    if (m.t === 'hi' && this.crew.some(p => p.id === from)) { this.net.to(from, { t: 'lobby', mode: this.mode, crew: this.crew }); if (this.guide) this.net.to(from, { t: 'room', room: this.guide }); if (this.playing) this.net.to(from, { t: this.mode === 'versus' ? 'go' : 'play' }); }
    if (m.t === 'hi' && !this.crew.some(p => p.id === from)) {
      if (this.crew.length >= 8) return this.net.drop(from);
      let name = String(m.name || 'Player').slice(0, 12); while (this.crew.some(p => p.name === name)) name = name.slice(0, 10) + ' ' + (2 + Math.floor(Math.random() * 8));
      this.crew.push({ id: from, name }); play('mark'); this.tellLobby();
      if (this.playing && this.mode === 'versus') { this.versus.duel.addPlayer(from, name); this.net.to(from, { t: 'go' }); }
      if (this.mode === 'zombies' && this.guide) this.net.to(from, { t: 'room', room: this.guide });
    }
    if (m.t === 'look' && Array.isArray(m.look) && m.look.length === 29 && m.look.every(Number.isFinite)) this.setLook(m.id, m.look);
    if (m.t === 'ready') { const p = this.crew.find(q => q.id === from); if (p) { p.ready = true; p.note = 'ready'; if (this.playing && this.survive.horde && !this.survive.horde.players[from]) { this.survive.horde.addPlayer(from, p.name); this.net.to(from, { t: 'play' }); } this.tellLobby(); } }
    if (this.playing) (this.mode === 'zombies' ? this.survive : this.versus).hostMessage(from, m);
  }
  playerLeft(id) { const p = this.crew.find(q => q.id === id); this.crew = this.crew.filter(q => q.id !== id); this.looks.delete(id); this.survive.horde?.removePlayer(id); this.versus.duel?.removePlayer(id); if (p) ui.toast(`${p.name} left.`); this.tellLobby(); }
  guestHears(m) {
    if (m.t === 'lobby') { const first = this.mode === null; this.mode = m.mode; this.crew = m.crew; if (first) { ui.show('lobby'); if (this.mode === 'versus') this.openCamera(); } if (!$('lobby').hidden) this.drawLobby(); }
    if (m.t === 'go' && this.versus.phase !== 'play') { this.playing = true; this.endLook(true); this.versus.startPlay(); }
    if (m.t === 'room' && !this.guide) { this.guide = m.room; $('waitTitle').textContent = 'Room scanned'; $('waitText').textContent = 'Go to the room, then tap below. You will mark its first two corners, so ask the host which ones they marked first.'; $('waitGo').hidden = false; $('waitGo').textContent = 'Enter the room'; this.waitGo = () => this.enterRoom(this.guide); ui.show('none'); ui.sheet('wait'); }
    if (m.t === 'play') { this.playing = true; if (this.survive.phase === 'set') this.survive.startPlay(); }
    if (m.t === 's' && this.playing) { const g = this.mode === 'zombies' ? this.survive : this.versus; if (g.phase === 'play') g.receive(m.s, m.e); }
    if (m.t === 'again') { this.playing = this.mode === 'versus'; if (this.mode === 'versus') this.versus.startPlay(); else if (this.survive.phase === 'play' || this.survive.phase === 'done') { this.survive.phase = 'set'; this.readyUp(); } }
  }

  /* ---------- outfit scan (3 or more players) ---------- */
  startLook(p) { this.scanFor = p; this.picked = []; ui.show('scan'); $('undo').hidden = $('scanDone').hidden = true; $('skip').textContent = ''; $('scanTitle').textContent = `Scan ${p.name}`; $('mark').textContent = 'Scan'; }
  lookTick(dt) {
    this.eyes.update(dt); const e = this.eyes, big = e.people.filter(b => b.x < .5 && b.x + b.w > .5).sort((a, b) => b.h - a.h)[0]; this.facing = big; this.versus.outline(big ? [big] : [], this.scanFor.name);
    $('mark').disabled = !big; $('scanText').textContent = e.failed ? 'The person finder could not start on this phone.' : !e.ready ? 'Loading the person finder. This takes a few seconds the first time.' : big ? 'Got them. Tap Scan.' : 'Point the dot at their chest from a few steps away.';
  }
  takeLook() { if (!this.facing) return; this.net.send({ t: 'look', id: this.scanFor.id, look: this.eyes.look(this.facing) }); play('loaded'); ui.toast(`${this.scanFor.name} scanned.`); this.endLook(); }
  endLook(quiet) { if (!this.scanFor) return; this.scanFor = null; $('mark').textContent = 'Mark corner'; $('boxes').replaceChildren(); if (!quiet) { ui.show('lobby'); this.drawLobby(); } }
  setLook(id, look) { const p = this.crew.find(q => q.id === id); if (!p) return; this.looks.set(id, look); p.seen = true; if (this.versus.duel?.players[id]) this.versus.duel.players[id].look = look; this.tellLobby(); }

  async warm() { this.wake(); this.mode = 'versus'; this.dropMenu(); this.eyes.load(); this.playing = true; this.versus.startPlay({ alone: true }); try { await this.cam.start(); } catch (e) { ui.toast(e.message, 8000); this.home(); } }

  /* ---------- zombies: into the room ---------- */
  /** Another app or the Back button closed the room camera. Keep the game and the other players, and offer a way back. */
  cameraClosed() {
    const old = this.sense, z = this.survive; this.sense = null; old.stop(); this.shooter.stop(); ui.show('none'); ui.bigOff();
    if (!z.room) { z.cancelScan(); $('waitText').textContent = 'Another app or the Back button closed it. Nobody was disconnected, but the corners need marking again.'; $('waitGo').textContent = 'Scan again'; this.waitGo = () => this.enterRoom(this.net.isHost ? undefined : this.guide); }
    else { z.stepOut(); $('waitText').textContent = 'Another app or the Back button closed it. Your game is still here. Mark the same first two corners to line it up again.'; $('waitGo').textContent = 'Get back in'; this.waitGo = () => this.enterRoom({ pts: z.pts, breaches: z.breaches }); }
    $('waitTitle').textContent = 'The camera view closed'; $('waitGo').hidden = false; this.away = true; ui.sheet('wait');
  }
  /** Lined up again after the camera view closed. */
  roomBack(playing) {
    this.survive.frozen = false; this.controls.reset(); ui.show(playing ? 'hud' : 'none');
    if (playing) { this.shooter.start(); return; }
    if (this.net.isHost) { this.drawWait(); ui.sheet('wait'); } else this.readyUp();
  }
  async enterRoom(guide) {
    this.away = false; ui.show('none');
    this.dropMenu(); $('mark').textContent = 'Mark corner';
    const fail = e => { ui.toast(e.message, 9000); this.home(); };
    if (this.tracks) {
      const s = new RoomSense(this.stage, $('app')); s.onend = () => { if (this.sense === s) this.cameraClosed(); };
      try { const go = s.start(); this.wake(); await go; this.sense = s; this.holdTurn(); } catch (e) { console.warn(e); s.stop(); ui.toast('Room tracking would not start, so stand in one spot instead.', 5000); }
    }
    if (!this.sense) { const s = isPhone() ? new TurnSense(this.stage, this.cam) : new DragSense(this.stage, this.cam, $('pad')); const go = s.start(); this.wake(); try { await go; this.sense = s; } catch (e) { s.stop(); return fail(e); } }
    this.survive.beginScan(guide);
  }
  /** The room is built. Solo starts at once; a group waits for everyone to line up. */
  roomReady(room) {
    ui.show('none');
    if (this.net.isHost && this.crew.length === 1 && !this.net.code) return this.beginZombies();
    if (this.net.isHost) { this.guide = room; this.net.cast({ t: 'room', room }); this.drawWait(); ui.sheet('wait'); } else this.readyUp();
  }
  readyUp() { this.net.send({ t: 'ready' }); ui.show('none'); $('waitTitle').textContent = 'You are in'; $('waitText').textContent = 'Waiting for the host to start.'; $('waitGo').hidden = true; ui.sheet('wait'); if (this.playing) this.survive.startPlay(); }
  drawWait() { if (!this.net.isHost || this.playing || this.away) return; const others = this.crew.slice(1), late = others.filter(p => !p.ready).map(p => p.name); $('waitTitle').textContent = 'Room ready'; $('waitText').textContent = late.length ? `Waiting for ${late.join(' and ')} to line up. Show them which two corners you marked first.` : 'Everyone is lined up.'; $('waitGo').hidden = false; $('waitGo').textContent = late.length ? 'Start without them' : 'Start'; this.waitGo = () => this.beginZombies(); }
  beginZombies() { this.playing = true; this.survive.hostStart(this.crew.filter((p, i) => !i || p.ready)); this.survive.startPlay(); this.net.cast({ t: 'play' }); }

  /* ---------- the end ---------- */
  finish(title, text, rows) { this.shooter.stop(); $('overTitle').textContent = title; $('overText').textContent = text; ui.ranks(rows); $('again').hidden = !this.net.isHost; ui.show('none'); ui.sheet('over'); ui.bigOff(); }
  gameOver(wave, crew) {
    this.survive.phase = 'done'; this.playing = this.playing && !this.net.isHost; const best = +save.get('wave', 0); if (wave > best) save.set('wave', wave); play('down');
    this.finish('Overrun', wave > best ? `You made it to wave ${wave}. That is your best yet.` : `You made it to wave ${wave}.`, [...crew].sort((a, b) => b.points - a.points).map(p => [p.name, `${p.kills} kills, ${p.points} pts`]));
  }
  duelOver(list) { this.versus.phase = 'done'; const r = [...list].sort((a, b) => b.kills - a.kills || a.downs - b.downs), win = r[0].id === this.net.id; play(win ? 'clear' : 'down'); this.finish(r[1] && r[0].kills === r[1].kills ? 'Draw' : win ? 'You win' : `${r[0].name} wins`, '', r.map(p => [p.name, `${p.kills} takedown${p.kills === 1 ? '' : 's'}, down ${p.downs}`])); }
  again() {
    if (this.mode === 'versus') { this.net.cast({ t: 'again' }); this.versus.startPlay(); this.versus.hostStart(this.crew, this.looks); return; }
    const z = this.survive; z.zombies.sync([]); z.breaches.forEach((b, i) => z.room.setBoards(i, 5)); z.phase = 'set';
    if (this.crew.length === 1) return this.beginZombies();
    this.crew.forEach((p, i) => { if (i) { p.ready = false; p.note = ''; } }); this.playing = false; this.net.cast({ t: 'again' }); ui.show('none'); this.drawWait(); ui.sheet('wait');
  }

  tick(dt, frame) {
    if (this.menu) return this.menuTick(dt);
    this.sense?.update(dt, frame);
    if (this.scanFor) return this.lookTick(dt);
    if (this.mode === 'zombies' && this.sense) this.survive.update(dt);
    if (this.mode === 'versus') { this.stage.camera.fov = 58; this.versus.update(dt); }
  }
}
window.app = new App();
