// The 3D view shared by the menu and both game modes.
import * as T from '../vendor/three.min.js';
export class Stage {
  constructor(canvas) {
    let r; try { r = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' }); } catch (e) { console.warn(e); r = noPicture(); this.blind = true; }
    this.renderer = r;
    r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.setSize(innerWidth, innerHeight, false);
    this.scene = new T.Scene(); this.camera = new T.PerspectiveCamera(58, innerWidth / innerHeight, .02, 60); this.scene.add(this.camera);
    this.scene.add(new T.HemisphereLight(0xffeee0, 0x4a302a, 2.1));
    const sun = new T.DirectionalLight(0xffcfa6, 1.7); sun.position.set(1, 3, 2); this.scene.add(sun);
    this.tick = null; this.last = 0; this.slow = 0;
    addEventListener('resize', () => { if (r.xr.isPresenting) return; r.setSize(innerWidth, innerHeight, false); this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); });
    r.setAnimationLoop((t, frame) => {
      const dt = Math.min(.05, (t - this.last) / 1000 || .016), raw = t - this.last; this.last = t; this.now = t / 1000;
      // Struggling phones get a slightly softer picture instead of a choppy one.
      if (!r.xr.isPresenting && raw < 400) { this.slow += raw > 30 ? 1 : -1; this.slow = Math.max(0, this.slow); if (this.slow > 90 && r.getPixelRatio() > 1) { this.slow = 0; r.setPixelRatio(Math.max(1, r.getPixelRatio() - .5)); r.setSize(innerWidth, innerHeight, false); } }
      this.camera.zoomed = this.camera.zoom;
      this.tick?.(dt, frame); r.render(this.scene, this.camera);
    });
  }
  resetCamera() { const c = this.camera; c.zoom = 1; c.fov = 58; c.aspect = innerWidth / innerHeight; c.position.set(0, 1.4, 0); c.quaternion.identity(); c.updateProjectionMatrix(); this.renderer.setSize(innerWidth, innerHeight, false); }
  /** Where the crosshair points: start and direction, in the given object's own space. */
  ray(space) {
    const c = this.camera; c.updateMatrixWorld();
    const o = new T.Vector3().setFromMatrixPosition(c.matrixWorld), p = new T.Vector3(0, 0, .5).unproject(c);
    if (space) { space.updateMatrixWorld(); space.worldToLocal(o); space.worldToLocal(p); }
    return { o, d: p.sub(o).normalize() };
  }
}
/** Stands in when a browser has no 3D, so the menus still work and can say so. */
const noPicture = () => ({ xr: { isPresenting: false }, setPixelRatio() {}, getPixelRatio: () => 1, setSize() {}, render() {}, setAnimationLoop(f) { const go = t => { f(t); requestAnimationFrame(go); }; requestAnimationFrame(go); } });
