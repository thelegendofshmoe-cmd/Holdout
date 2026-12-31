// Everything about holding a gun that both modes share.
import { Trigger, WEAPONS } from './weapons.js';
import { Gun } from './gun.js';
import { $, vitals } from './ui.js';
import { play, buzz } from './sound.js';

export class Shooter {
  constructor(stage, controls) {
    this.stage = stage; this.c = controls; this.gun = new Gun(); this.gun.visible = false; stage.camera.add(this.gun); this.bloom = 0;
    controls.reload = () => { if (this.live) this.reload(); };
    controls.swap = () => { if (this.live) this.cycle(); };
  }
  equip(owned) { this.t = new Trigger(owned); this.gun.use(owned[0]); this.label(); this.c.reset(); }
  start() { this.live = true; this.gun.visible = true; }
  stop() { this.live = false; this.gun.visible = false; this.c.reset(); $('scope').style.opacity = 0; }
  label() { const i = this.t.owned.indexOf(this.t.id), next = this.t.owned[(i + 1) % this.t.owned.length]; $('swap').hidden = this.t.owned.length < 2; $('swap').textContent = WEAPONS[next].name; }
  give(id) { this.t.give(id); this.take(id); }
  take(id) { if (this.t.swap(id)) { this.gun.use(id); this.c.setAim(false); } this.label(); }
  cycle() { this.take(this.t.owned[(this.t.owned.indexOf(this.t.id) + 1) % this.t.owned.length]); }
  reload() { if (this.t.reload(this.stage.now)) { play('reload'); this.c.setAim(false); } }
  /** Runs every frame. Calls onShot(weaponId, spread) for each trigger pull that fires. */
  update(dt, can, zooms, onShot) {
    const now = this.stage.now, t = this.t, w = t.w, aiming = this.c.aim && !t.reloadEnd;
    const r = t.update(now, can && this.c.fire);
    if (r === 'shot') {
      play(t.id); buzz(Math.min(45, 14 + w.kick * 16)); this.gun.fire(w.kick); this.bloom = Math.min(1.6, this.bloom + (w.auto ? .28 : .6));
      onShot(t.id, (w.spread * (aiming ? .35 : 1)) * (w.pellets > 1 ? 1 : 1 + this.bloom));
    } else if (r === 'empty') { play('empty'); this.reload(); } else if (r === 'reloaded') play('loaded');
    if (t.ammo === 0 && !t.reloadEnd && now > t.nextShot) this.reload();
    this.bloom = Math.max(0, this.bloom - dt * 3.2);
    this.zoom = (this.zoom || 1) + ((aiming && zooms ? w.zoom : 1) - (this.zoom || 1)) * Math.min(1, dt * 14); if (Math.abs(this.zoom - 1) < .004) this.zoom = 1;
    const p = t.reloadEnd ? 1 - (t.reloadEnd - now) * t.reloadSpeed / w.reload : 0;
    this.gun.update(dt, this.stage.camera, aiming, Math.min(1, Math.max(0, p)), now);
    const scoped = aiming && t.id === 'marksman' && this.gun.aim > .8; $('scope').style.opacity = scoped ? 1 : 0;
    $('cross').style.opacity = aiming && w.pellets === 1 ? 0 : 1; $('cross').style.setProperty('--s', 6 + w.spread * 260 + this.bloom * 9 + 'px');
  }
  hud(hp, max) { vitals(hp, max, this.t.ammo, this.t.w.mag, !!this.t.reloadEnd); }
}
/** A random nudge inside a circle, for bullet spread. */
export const scatter = s => { const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * s; return [Math.cos(a) * r, Math.sin(a) * r]; };
