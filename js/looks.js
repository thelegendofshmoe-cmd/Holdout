// Telling players apart by their clothes. A "look" is a small colour chart of an outfit:
// 12 hues in 2 strengths, plus 5 shades of grey.
const HUES = 12, GREYS = 5;

export function readLook(rgba) {
  const bins = new Array(HUES * 2 + GREYS).fill(0);
  let n = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
    const hi = Math.max(r, g, b), lo = Math.min(r, g, b), c = hi - lo, s = hi ? c / hi : 0;
    n++;
    if (s < .2 || hi < 35) { bins[HUES * 2 + Math.min(GREYS - 1, Math.floor(hi / 256 * GREYS))]++; continue; }
    let h = hi === r ? ((g - b) / c + 6) % 6 : hi === g ? (b - r) / c + 2 : (r - g) / c + 4;
    h = h / 6 * HUES;
    // Share each pixel between its two nearest hues so a small lighting change does not flip it.
    const a = Math.floor(h) % HUES, f = h - Math.floor(h), row = s > .55 ? HUES : 0;
    bins[row + a] += 1 - f;
    bins[row + (a + 1) % HUES] += f;
  }
  return bins.map(v => Math.round(v / (n || 1) * 1000) / 1000);
}

/** 0 = nothing alike, 1 = the same. */
export const alike = (a, b) => a.reduce((s, v, i) => s + Math.min(v, b[i]), 0);

/** Which scanned player is this? Returns { id, score } or null when nobody is close enough. */
export function whoIs(look, players, least = .3) {
  let best = null;
  for (const p of players) if (p.look) {
    const score = alike(look, p.look);
    if (score >= least && (!best || score > best.score)) best = { id: p.id, score };
  }
  return best;
}

/** Middle of the chest: the part of a person box that is mostly clothing. */
export const chestOf = b => ({ x: b.x + b.w * .28, y: b.y + b.h * .22, w: b.w * .44, h: b.h * .28 });

/**
 * What did the crosshair land on? Boxes and point are in 0..1 of the picture.
 * Returns { box, head } for a hit, { box, near: true } for a close miss, or null.
 */
export function aimAt(boxes, x = .5, y = .5, aspect = 1) {
  let hit = null, near = null;
  for (const b of boxes) {
    const padX = b.w * .04, in_ = x > b.x - padX && x < b.x + b.w + padX && y > b.y && y < b.y + b.h;
    // The nearest person (the biggest box) stops the bullet.
    if (in_ && (!hit || b.h > hit.box.h)) {
      // Heads are the top slice of a standing person. A box cut off by the picture edge is mostly body.
      const slice = Math.min(b.h * .17, b.w * .55 * aspect);
      const mid = Math.abs(x - (b.x + b.w / 2)) < b.w * .28;
      hit = { box: b, head: b.y > .005 && mid && y < b.y + slice };
    } else if (!in_ && x > b.x - b.w * .8 && x < b.x + b.w * 1.8 && y > b.y - b.h * .25 && y < b.y + b.h) near = near || { box: b, near: true };
  }
  return hit || near;
}

/** Rough distance to a standing adult from how tall they look. fovV is in radians. */
export const metresAway = (boxH, fovV) => boxH > .97 ? 1.5 : Math.min(40, 1.7 / (2 * Math.tan(fovV / 2) * Math.max(.02, boxH)));
