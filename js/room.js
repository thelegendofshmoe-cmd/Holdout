// The scanned room: a list of floor corners, in order, measured in metres.
// The "room frame" starts at corner 1 with its x axis running to corner 2.
// Two phones that mark the same first two corners therefore share one frame,
// which is what lets friends see the same zombie in the same spot.

export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function area(pts) {
  let s = 0;
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; s += p.x * q.z - q.x * p.z; });
  return Math.abs(s) / 2;
}

export function inside(pts, p) {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.z > p.z) !== (b.z > p.z) && p.x < (b.x - a.x) * (p.z - a.z) / (b.z - a.z) + a.x) hit = !hit;
  }
  return hit;
}

export function centre(pts) {
  const c = pts.reduce((s, p) => ({ x: s.x + p.x, z: s.z + p.z }), { x: 0, z: 0 });
  return { x: c.x / pts.length, z: c.z / pts.length };
}

function crosses(a, b, c, d) {
  const o = (p, q, r) => (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

/** Says what is wrong with a scan in plain words, or null when it is usable. */
export function problem(pts) {
  if (pts.length < 3) return 'Mark at least 3 corners.';
  const n = pts.length;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    if (crosses(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) return 'Two walls cross. Go around the room in order.';
  }
  if (area(pts) < 2) return 'That space is too small. Mark a bigger area.';
  if (area(pts) > 400) return 'That space is too big. Aim lower, where the wall meets the floor.';
  return null;
}

/** Changes corners from the phone's own space into the room frame. */
export function toFrame(pts) {
  const o = pts[0], dx = pts[1].x - o.x, dz = pts[1].z - o.z, l = Math.hypot(dx, dz) || 1;
  const c = dx / l, s = dz / l;
  return {
    origin: { x: o.x, z: o.z },
    yaw: Math.atan2(-s, c), // turn the 3D scene uses for the same frame
    pts: pts.map(p => ({ x: (p.x - o.x) * c + (p.z - o.z) * s, z: -(p.x - o.x) * s + (p.z - o.z) * c })),
  };
}

/** Walls with their inward direction, so nothing depends on which way round you marked them. */
export function walls(pts) {
  return pts.map((a, i) => {
    const b = pts[(i + 1) % pts.length], len = dist(a, b) || 1e-6;
    const dir = { x: (b.x - a.x) / len, z: (b.z - a.z) / len };
    let n = { x: -dir.z, z: dir.x };
    const mid = { x: (a.x + b.x) / 2 + n.x * .05, z: (a.z + b.z) / 2 + n.z * .05 };
    if (!inside(pts, mid)) n = { x: -n.x, z: -n.z };
    return { a, b, len, dir, n };
  });
}

export const HOLE = { w: .95, h: 1.85 };

/** Picks where zombies break in: longest walls first, spaced out, nudged by `rand`. */
export function pickBreaches(pts, count, rand = Math.random) {
  const ws = walls(pts).map((w, i) => ({ ...w, i })).filter(w => w.len >= HOLE.w + .3).sort((a, b) => b.len - a.len);
  const out = [];
  for (let round = 0; round < 3 && out.length < count; round++) for (const w of ws) {
    if (out.length >= count) break;
    const pad = HOLE.w / 2 + .15, room = w.len - pad * 2;
    for (let tries = 0; tries < 12; tries++) {
      const u = pad + rand() * room;
      const p = { x: w.a.x + w.dir.x * u, z: w.a.z + w.dir.z * u };
      const back = { x: p.x - w.n.x * 1.2, z: p.z - w.n.z * 1.2 };
      if (inside(pts, back)) continue; // would open into another part of the room
      if (out.some(o => Math.hypot(o.x - p.x, o.z - p.z) < 1.4)) continue;
      out.push({ wall: w.i, u, x: p.x, z: p.z, nx: w.n.x, nz: w.n.z });
      break;
    }
  }
  return out;
}

/** A ready-made room around the player, for when scanning is not wanted. */
export const boxRoom = (w = 3.6, d = 3.6) => [{ x: -w / 2, z: -d / 2 }, { x: w / 2, z: -d / 2 }, { x: w / 2, z: d / 2 }, { x: -w / 2, z: d / 2 }];
