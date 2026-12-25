// Runs MoveNet away from the page, on the processor, so reading the body never slows the game's graphics.
const V = '4.22.0', CDN = 'https://cdn.jsdelivr.net/npm/@tensorflow/';
let model;
const ready = (async () => {
  importScripts(`${CDN}tfjs@${V}/dist/tf.min.js`, `${CDN}tfjs-backend-wasm@${V}/dist/tf-backend-wasm.min.js`);
  tf.wasm.setWasmPaths(`${CDN}tfjs-backend-wasm@${V}/dist/`);
  await tf.setBackend('wasm'); await tf.ready();
  const m = await (await fetch('movenet.json')).json(), parts = m.data.map(atob), buf = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let q = 0;
  for (const p of parts) for (let i = 0; i < p.length; i++) buf[q++] = p.charCodeAt(i);
  model = await tf.loadGraphModel(tf.io.fromMemory({ modelTopology: m.topology, weightSpecs: m.specs, weightData: buf.buffer, signature: m.signature, format: 'graph-model' }));
  read(new Uint8ClampedArray(192 * 192 * 4));
  postMessage({ ready: true });
})().catch(e => postMessage({ fail: String(e) }));
function read(px) {
  const rgb = new Int32Array(192 * 192 * 3); for (let i = 0, j = 0; i < px.length; i += 4) { rgb[j++] = px[i]; rgb[j++] = px[i + 1]; rgb[j++] = px[i + 2]; }
  const x = tf.tensor4d(rgb, [1, 192, 192, 3], 'int32'), o = model.execute(x), d = o.dataSync().slice(); x.dispose(); o.dispose(); return d;
}
onmessage = async e => { await ready; const t = performance.now(); try { const d = read(new Uint8ClampedArray(e.data.px)); postMessage({ id: e.data.id, d, ms: performance.now() - t }); } catch (err) { postMessage({ id: e.data.id, err: String(err) }); } };
