// How the game knows where the phone is and what it sees. Three ways, best first:
//   RoomSense  Android with ARCore: full tracking, you can walk around the room
//   TurnSense  any phone: camera + motion sensor, you stand still and turn
//   DragSense  a computer: drag to look, W A S D to walk (also used for testing)
import * as T from '../vendor/three.min.js';

export const EYE = 1.4;              // guess at how high a phone is held, in metres
const LENS = 67 * Math.PI / 180;     // typical main camera, across the long side

export const canTrackRoom = async () => {
  try { return !!navigator.xr && await navigator.xr.isSessionSupported('immersive-ar'); } catch { return false; }
};
export const isPhone = () => matchMedia('(pointer: coarse)').matches;

/** The back camera, shown full screen behind the game. */
export class Cam {
  constructor(video) { this.v = video; this.zoom = 1; }
  async start() {
    if (this.stream?.active) return;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser will not share the camera. Open the game in Chrome or Safari, with an address that starts with https.');
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } });
    } catch (e) {
      throw new Error(e.name === 'NotAllowedError' ? 'The camera is blocked. Allow it for this site in your browser settings, then try again.' : 'No camera could be opened. Close other apps that use it and try again.');
    }
    this.v.srcObject = this.stream;
    this.v.hidden = false;
    await this.v.play().catch(() => {});
  }
  stop() { this.stream?.getTracks().forEach(t => t.stop()); this.stream = null; this.v.srcObject = null; this.v.hidden = true; this.setZoom(1); }
  setZoom(z) { if (z === this.zoom) return; this.zoom = z; this.v.style.transform = z === 1 ? '' : `scale(${z})`; }
  /** Focal length in video pixels. */
  get focal() { return Math.max(this.v.videoWidth || 1280, this.v.videoHeight || 720) / 2 / Math.tan(LENS / 2); }
  /** Up-and-down view angle of the part of the picture that fits the screen (degrees). */
  fov(sw, sh) {
    const vw = this.v.videoWidth || 1280, vh = this.v.videoHeight || 720, k = Math.max(sw / vw, sh / vh);
    return 2 * Math.atan(sh / k / 2 / this.focal) * 180 / Math.PI;
  }
}

/** Points a camera the way the phone is pointing, from its motion sensor. */
class Motion {
  constructor() { this.q = null; this.on = e => { if (e.alpha === null && e.beta === null) return; this.set(e); }; }
  async start() {
    // iPhones ask for permission, and only straight after a tap.
    const D = window.DeviceOrientationEvent;
    if (D?.requestPermission) { try { await D.requestPermission(); } catch { /* the check below notices */ } }
    addEventListener('deviceorientation', this.on);
    for (let i = 0; i < 25 && !this.q; i++) await new Promise(r => setTimeout(r, 100));
    return !!this.q;
  }
  set(e) {
    const d = Math.PI / 180, turn = (screen.orientation?.angle ?? window.orientation ?? 0) * d;
    const q = new T.Quaternion().setFromEuler(new T.Euler((e.beta || 0) * d, (e.alpha || 0) * d, -(e.gamma || 0) * d, 'YXZ'));
    q.multiply(new T.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2)).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), -turn));
    this.q = q;
  }
  stop() { removeEventListener('deviceorientation', this.on); this.q = null; }
}

const fitLens = (stage, cam) => {
  const c = stage.camera, want = cam?.v.videoWidth ? cam.fov(innerWidth, innerHeight) : 58;
  if (Math.abs(c.fov - want) > .05 || c.aspect !== innerWidth / innerHeight || c.zoom !== (cam?.zoom || 1)) { c.fov = want; c.aspect = innerWidth / innerHeight; c.zoom = cam?.zoom || 1; c.updateProjectionMatrix(); }
};

export class TurnSense {
  constructor(stage, cam) { this.stage = stage; this.cam = cam; this.motion = new Motion(); this.walks = false; this.floorY = 0; }
  async start() {
    const [moving] = await Promise.all([this.motion.start(), this.cam.start()]);
    if (!moving) throw new Error('This phone did not share its motion sensor. Allow motion access for this site, then try again.');
    this.stage.camera.position.set(0, EYE, 0);
  }
  update(dt) { fitLens(this.stage, this.cam); if (this.motion.q) this.stage.camera.quaternion.slerp(this.motion.q, Math.min(1, dt * 28)); }
  stop() { this.motion.stop(); this.cam.stop(); }
}

export class DragSense {
  constructor(stage, cam, pad) { this.stage = stage; this.cam = cam; this.pad = pad; this.walks = true; this.floorY = 0; this.yaw = 0; this.pitch = -.1; this.keys = {}; }
  async start() {
    await this.cam.start().catch(() => {}); // fine without one: a plain backdrop shows
    this.stage.camera.position.set(0, EYE, 0);
    const ab = this.ab = new AbortController(), o = { signal: ab.signal };
    this.pad.addEventListener('pointermove', e => { if (!e.buttons) return; this.yaw -= e.movementX * .004; this.pitch = Math.max(-1.4, Math.min(1.4, this.pitch - e.movementY * .004)); }, o);
    addEventListener('keydown', e => { this.keys[e.key.toLowerCase()] = 1; }, o); addEventListener('keyup', e => { this.keys[e.key.toLowerCase()] = 0; }, o);
  }
  update(dt) {
    fitLens(this.stage, this.cam);
    const c = this.stage.camera, k = this.keys, f = (k.w ? 1 : 0) - (k.s ? 1 : 0), r = (k.d ? 1 : 0) - (k.a ? 1 : 0);
    c.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    c.position.x += (-Math.sin(this.yaw) * f + Math.cos(this.yaw) * r) * dt * 1.6; c.position.z += (-Math.cos(this.yaw) * f - Math.sin(this.yaw) * r) * dt * 1.6;
  }
  stop() { this.ab?.abort(); this.cam.stop(); }
}

export class RoomSense {
  constructor(stage, overlay) { this.stage = stage; this.overlay = overlay; this.walks = true; this.floorY = null; }
  /** Must be called straight from a tap. */
  async start() {
    const s = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test', 'dom-overlay'], domOverlay: { root: this.overlay } });
    this.session = s; document.body.classList.add('ar');
    s.addEventListener('end', () => { this.session = null; this.onend?.(); });
    // Taps on buttons should not also count as taps on the room.
    this.block = e => e.preventDefault(); this.overlay.addEventListener('beforexrselect', this.block);
    const r = this.stage.renderer; r.xr.enabled = true; r.xr.setReferenceSpaceType('local');
    await r.xr.setSession(s);
    this.space = r.xr.getReferenceSpace();
    this.hits = await s.requestHitTestSource({ space: await s.requestReferenceSpace('viewer') });
  }
  update(dt, frame) {
    if (!frame || !this.hits) return;
    this.space = this.stage.renderer.xr.getReferenceSpace();
    const eye = frame.getViewerPose(this.space)?.transform.position.y; if (eye === undefined) return; // not tracking yet
    for (const h of frame.getHitTestResults(this.hits)) {
      const m = h.getPose(this.space)?.transform.matrix; if (!m) continue;
      // Level surface, well below the phone. Keep the lowest one: tables are higher than floors.
      if (m[5] > .92 && eye - m[13] > .5 && eye - m[13] < 2.3 && (this.floorY === null || m[13] < this.floorY + .03)) this.floorY = this.floorY === null ? m[13] : Math.min(this.floorY, m[13]);
    }
  }
  stop() { document.body.classList.remove('ar'); this.onend = null; this.overlay.removeEventListener('beforexrselect', this.block); this.hits?.cancel?.(); this.hits = null; this.session?.end().catch(() => {}); this.stage.renderer.xr.enabled = false; }
}
