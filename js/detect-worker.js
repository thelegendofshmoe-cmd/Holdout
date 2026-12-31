// Finds people in a small square picture, off the main thread so the game stays smooth.
let finder;
self.exports = {};
self.onmessage = async ({ data }) => {
  if (data.base) {
    try {
      self.importScripts(data.base + 'vision_bundle.js');
      const { ObjectDetector } = self.exports;
      finder = await ObjectDetector.createFromOptions(
        { wasmLoaderPath: data.base + 'vision_wasm_internal.js', wasmBinaryPath: data.base + 'vision_wasm_internal.wasm' },
        { baseOptions: { modelAssetPath: data.base + 'person.tflite', delegate: 'CPU' }, runningMode: 'IMAGE', scoreThreshold: .38, maxResults: 8, categoryAllowlist: ['person'] });
      self.postMessage({ ready: true });
    } catch (e) { self.postMessage({ error: String(e?.message || e) }); }
    return;
  }
  let boxes = [];
  try {
    const n = data.image.width;
    boxes = finder.detect(data.image).detections.map(d => ({ x: d.boundingBox.originX / n, y: d.boundingBox.originY / n, w: d.boundingBox.width / n, h: d.boundingBox.height / n, s: d.categories[0].score }));
  } catch (e) { self.postMessage({ error: String(e?.message || e) }); return; }
  self.postMessage({ boxes, sent: data.sent });
};
