// Looks for people around the crosshair, several times a second. All on the phone:
// no picture is ever sent anywhere.
import { readLook, chestOf } from './looks.js';
const N = 320;

export class Eyes {
  constructor(cam) {
    this.cam = cam; this.boxes = []; this.age = 9; this.ready = false; this.failed = null; this.ms = 0;
    this.c = document.createElement('canvas'); this.c.width = this.c.height = N; this.g = this.c.getContext('2d', { willReadFrequently: true });
    this.t = document.createElement('canvas'); this.t.width = this.t.height = 24; this.tg = this.t.getContext('2d', { willReadFrequently: true });
  }
  load() {
    if (this.worker) return;
    this.worker = new Worker(new URL('./detect-worker.js' + new URL(import.meta.url).search, import.meta.url));
    this.worker.onerror = e => { this.failed = e.message || 'could not start'; };
    this.worker.onmessage = ({ data }) => {
      if (data.ready) this.ready = true;
      if (data.error) this.failed = data.error;
      if (data.boxes) { this.ms = this.ms * .8 + (performance.now() - data.sent) * .2; this.boxes = data.boxes; this.square = this.asked; this.age = 0; this.busy = false; }
    };
    this.worker.postMessage({ base: new URL('../vendor/vision/', import.meta.url).href });
  }
  /** The middle square of the camera picture. Zooming in makes it smaller, so far people look bigger. */
  region() {
    const { videoWidth: w, videoHeight: h } = this.cam.v, s = Math.min(w, h) / this.cam.zoom;
    return { x: (w - s) / 2, y: (h - s) / 2, s };
  }
  update(dt) {
    this.age += dt;
    if (!this.ready || this.busy || this.cam.v.readyState < 2) return;
    const q = this.region(); if (!q.s) return;
    this.g.drawImage(this.cam.v, q.x, q.y, q.s, q.s, 0, 0, N, N);
    const image = this.g.getImageData(0, 0, N, N);
    this.busy = true; this.asked = q;
    this.worker.postMessage({ image, sent: performance.now() }, [image.data.buffer]);
  }
  /** People seen in the last moment, or none if the picture is stale. */
  get people() { return this.age < .7 ? this.boxes : []; }
  metres(box) { const px = box.h * this.square.s; return box.h > .97 ? 1.5 : Math.min(40, 1.7 * this.cam.focal / Math.max(8, px)); }
  look(box) {
    const c = chestOf(box), q = this.square;
    this.tg.drawImage(this.cam.v, q.x + c.x * q.s, q.y + c.y * q.s, c.w * q.s, c.h * q.s, 0, 0, 24, 24);
    return readLook(this.tg.getImageData(0, 0, 24, 24).data);
  }
}
