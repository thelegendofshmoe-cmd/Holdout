// Every weapon in the game. Change numbers here to rebalance both modes.
//   dmg     damage per bullet (or pellet) to the body
//   head    headshot multiplier
//   rate    shots per second
//   auto    true = keeps firing while the button is held
//   spread  how far bullets wander from the crosshair (radians)
//   falloff [full damage up to, weakest from] in metres
export const WEAPONS = {
  pistol:   { name: 'Sidearm',  dmg: 26, head: 2.5, rate: 5,   auto: false, mag: 12, reload: 1.1, spread: .008, pellets: 1, falloff: [6, 14],  zoom: 1.25, kick: .7 },
  carbine:  { name: 'Carbine',  dmg: 19, head: 2,   rate: 9,   auto: true,  mag: 30, reload: 1.9, spread: .016, pellets: 1, falloff: [9, 22],  zoom: 1.5,  kick: .55 },
  shotgun:  { name: 'Shotgun',  dmg: 14, head: 1.5, rate: 1.3, auto: false, mag: 6,  reload: 2.2, spread: .055, pellets: 8, falloff: [2.5, 8], zoom: 1.15, kick: 1.6 },
  marksman: { name: 'Marksman', dmg: 85, head: 2.4, rate: 1.1, auto: false, mag: 5,  reload: 2.4, spread: .001, pellets: 1, falloff: [30, 60], zoom: 2.6,  kick: 1.4 },
};

/** Damage of one bullet, after distance and headshot. */
export function bulletDamage(id, metres, isHead, bonus = 1) {
  const w = WEAPONS[id];
  const [near, far] = w.falloff;
  const t = Math.min(1, Math.max(0, (metres - near) / (far - near)));
  return w.dmg * (1 - .65 * t) * (isHead ? w.head : 1) * bonus;
}

/** Ammo, fire rate and reloading for one player. Time is in seconds. */
export class Trigger {
  constructor(owned = ['pistol']) {
    this.mags = {};
    this.owned = [];
    this.reloadSpeed = 1;
    owned.forEach(w => this.give(w));
    this.id = owned[0];
    this.nextShot = 0;
    this.reloadEnd = 0;
    this.released = true;
  }
  get w() { return WEAPONS[this.id]; }
  get ammo() { return this.mags[this.id]; }
  give(id) {
    if (!this.owned.includes(id)) this.owned.push(id);
    this.mags[id] = WEAPONS[id].mag;
  }
  swap(id) {
    if (!this.owned.includes(id) || id === this.id) return false;
    this.id = id;
    this.reloadEnd = 0;
    this.nextShot = 0;
    this.swapped = true;
    return true;
  }
  reload(now) {
    if (this.reloadEnd || this.ammo === this.w.mag) return false;
    this.reloadEnd = now + this.w.reload / this.reloadSpeed;
    return true;
  }
  /** Call every frame. Returns 'shot', 'empty', 'reloaded' or null. */
  update(now, held) {
    if (this.reloadEnd && now >= this.reloadEnd) {
      this.reloadEnd = 0;
      this.mags[this.id] = this.w.mag;
      return 'reloaded';
    }
    if (!held) { this.released = true; return null; }
    if (this.reloadEnd || now < this.nextShot) return null;
    if (!this.w.auto && !this.released) return null;
    this.released = false;
    if (this.ammo <= 0) { this.nextShot = now + .3; return 'empty'; }
    this.mags[this.id]--;
    this.nextShot = now + 1 / this.w.rate;
    return 'shot';
  }
}
