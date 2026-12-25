// Play with your body: reads the camera with MoveNet, shows what it sees, and turns steps, jumps and
// crouches into lane changes, jumps and slides. Images never leave the device.
// Units: positions are in video heights, x is mirrored (right on screen = the player's right);
// movements are measured in torsos (shoulder-hip distance), so distance from the camera does not matter.
const Body = (() => {
  const TF = 'https://cdnjs.cloudflare.com/ajax/libs/tensorflow/4.22.0/tf.min.js';
  const BONES = [[5, 6], [5, 7], [7, 9], [6, 8], [8, 10], [5, 11], [6, 12], [11, 12], [11, 13], [13, 15], [12, 14], [14, 16]];
  const OK = .3, NEAR = { lane: .62, back: .36, jump: .2, duck: .36 };
  const B = {
    on: false, easy: false, phase: 'off', lane: 0, duck: false, seen: false, hint: '', progress: 0, label: '', fps: 0,
    video: null, view: null, onJump() {}, onDuck() {}, onHand() {}, onBoth() {}, onLost() {}, onPhase() {}, context: () => '',
  };
  let model, stream, running = 0, facing = 'user', camIds = [], camI = -1, loading;
  let W = 640, H = 480, crop = null, base = null, sm = null, still = null, lowN = 0;
  let lastSeen = 0, lostSent = false, upArmed = true, jumpAt = -9, duckAt = -9, offT = 0, handT = 0, bothT = 0, handArmed = false, ctx0 = '', prevY = null, tPrev = 0, kp = null;
  const input = document.createElement('canvas'); input.width = input.height = 192;
  const ic = input.getContext('2d', { willReadFrequently: true });

  const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('rete')); document.head.appendChild(s); });
  function load() {
    return loading = loading || (async () => {
      if (await startWorker()) return;
      if (!window.tf) await script(TF);
      await tf.ready();
      const r = await fetch('movenet.json'); if (!r.ok) throw new Error('modello'); // weights travel as base64 text: public visitors are not served .bin files
      const m = await r.json(), parts = m.data.map(atob), buf = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let q = 0;
      for (const p of parts) for (let i = 0; i < p.length; i++) buf[q++] = p.charCodeAt(i);
      model = await tf.loadGraphModel(tf.io.fromMemory({ modelTopology: m.topology, weightSpecs: m.specs, weightData: buf.buffer, signature: m.signature, format: 'graph-model' }));
      const z = tf.zeros([1, 192, 192, 3], 'int32'), o = model.execute(z); await o.data(); z.dispose(); o.dispose(); // compiles the shaders now, not at the first jump
    })().catch(e => { loading = null; throw e; });
  }
  let worker = null, wid = 0; const waits = new Map();
  function startWorker() { // false: this browser cannot, so the page reads the body itself
    return new Promise(ok => {
      try {
        const w = new Worker('pose-worker.js'), to = setTimeout(() => { w.terminate(); ok(false); }, 45000);
        const no = () => { clearTimeout(to); w.terminate(); worker = null; for (const f of waits.values()) f(null); waits.clear(); ok(false); };
        w.onerror = no;
        w.onmessage = ({ data: m }) => {
          if (m.ready) { clearTimeout(to); worker = w; ok(true); } else if (m.fail) no();
          else { B.ms = m.ms; waits.get(m.id)?.(m.d || null); waits.delete(m.id); }
        };
      } catch (e) { ok(false); }
    });
  }
  async function camera() {
    stream?.getTracks().forEach(t => t.stop());
    const size = { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } };
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: camI >= 0 ? { ...size, deviceId: { exact: camIds[camI] } } : { ...size, facingMode: facing } });
    const v = B.video; v.srcObject = stream; v.muted = true; v.playsInline = true; await v.play();
    try { camIds = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput' && d.deviceId).map(d => d.deviceId); } catch (e) { camIds = []; }
    B.cams = camIds.length;
  }
  B.start = async () => {
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('camera'), { name: 'NotFoundError' });
    B.on = true; const me = ++running;
    try { await camera(); if (me !== running) return; recalibrate(); loop(me); await load(); }
    catch (e) { if (me === running) B.stop(); throw e; }
  };
  B.stop = () => { running++; B.on = false; stream?.getTracks().forEach(t => t.stop()); stream = null; if (B.video) B.video.srcObject = null; setPhase('off'); };
  B.nextCamera = async () => { // front, back, or an iPhone used as the Mac's camera
    if (camIds.length < 2) return;
    const cur = stream?.getVideoTracks()[0]?.getSettings?.().deviceId, i = camI >= 0 ? camI : Math.max(0, camIds.indexOf(cur));
    camI = (i + 1) % camIds.length; await camera(); recalibrate();
  };
  function setPhase(p) { if (B.phase !== p) { B.phase = p; B.onPhase(p); } }
  function recalibrate() { base = sm = still = crop = prevY = null; B.lane = 0; B.duck = false; B.progress = 0; B.seen = false; handArmed = false; lastSeen = performance.now(); setPhase('cal'); }
  B.recalibrate = recalibrate;

  async function loop(me) {
    let vt = -1, n = 0, t0 = performance.now();
    while (me === running) {
      const v = B.video;
      if (v.readyState >= 2 && v.currentTime !== vt) {
        vt = v.currentTime; W = v.videoWidth || W; H = v.videoHeight || H;
        if (model || worker) {
          try { const k = await detect(v); if (me !== running) return; if (k) B.feed(k, performance.now()); }
          catch (e) { console.warn('lettura corpo', e); }
          n++; const el = performance.now() - t0; if (el > 1000) { B.fps = Math.round(n / el * 1000); n = 0; t0 = performance.now(); }
        }
        draw();
      } else if (performance.now() - lastSeen > 1300) lost();
      await new Promise(r => requestAnimationFrame(r));
    }
  }
  async function detect(v) {
    const full = Math.max(W, H), c = crop || { x: W / 2, y: H / 2, s: full };
    ic.fillStyle = '#000'; ic.fillRect(0, 0, 192, 192);
    const k = 192 / c.s; ic.drawImage(v, (0 - (c.x - c.s / 2)) * k, (0 - (c.y - c.s / 2)) * k, W * k, H * k);
    let d;
    if (worker) { const px = ic.getImageData(0, 0, 192, 192).data.buffer, id = ++wid; d = await new Promise(ok => { waits.set(id, ok); worker.postMessage({ id, px }, [px]); }); if (!d) return null; }
    else { const x = tf.tidy(() => tf.expandDims(tf.browser.fromPixels(input), 0).toInt()), o = model.execute(x); d = await o.data(); x.dispose(); o.dispose(); }
    const out = []; for (let i = 0; i < 17; i++) out.push({ x: (W - (c.x - c.s / 2 + d[i * 3 + 1] * c.s)) / H, y: (c.y - c.s / 2 + d[i * 3] * c.s) / H, s: d[i * 3 + 2] });
    return out;
  }
  function lost() { B.seen = false; crop = null; if (B.phase === 'live' && !lostSent) { lostSent = true; B.onLost(); } if (B.phase === 'cal') { B.hint = 'Mettiti davanti alla fotocamera'; B.progress = 0; still = null; } }

  // one reading: 17 points {x, y, s}
  B.feed = (k, now) => {
    kp = k; const dt = Math.min(.2, (now - tPrev) / 1000 || .03); tPrev = now;
    const c = B.context(); if (c !== ctx0) { ctx0 = c; handArmed = false; handT = bothT = 0; }
    const mid = (a, b) => ({ x: (k[a].x + k[b].x) / 2, y: (k[a].y + k[b].y) / 2 });
    if (k[5].s < OK || k[6].s < OK) { if (++lowN > 6) crop = null; if (now - lastSeen > 1300) lost(); return; }
    lowN = 0; lastSeen = now; lostSent = false; B.seen = true;
    const sh = mid(5, 6), hips = k[11].s > OK && k[12].s > OK, hp = hips ? mid(11, 12) : null, wide = Math.abs(k[5].x - k[6].x);
    const torso = hips ? Math.max(hp.y - sh.y, wide * .9) : (base ? base.t : wide * 1.5);
    const bx = hips && !B.easy ? (sh.x + hp.x) / 2 : sh.x;
    { // follow the player with the square that the model looks at
      const full = Math.max(W, H), t = (base ? base.t : torso) * H, s = Math.max(full * .3, Math.min(full, t * 5.6)), y = (sh.y + torso * .9) * H, x = W - sh.x * H;
      if (!crop) crop = { x, y, s }; else { const a = Math.min(1, dt * 12); crop.x += (x - crop.x) * a; crop.y += (y - crop.y) * a; crop.s += (s - crop.s) * a * .5; }
    }
    if (B.phase === 'cal') return calibrate(sh, hp, torso, bx, k, now);
    const dx = (bx - base.x) / base.t;
    sm = sm ?? dx; sm += (dx - sm) * Math.min(1, dt * 22); B.dx = sm;
    // lanes, with a margin so standing on the edge does not flicker
    const L = B.reach, back = L * .6;
    if (B.lane === 0) { if (sm > L) B.lane = 1; else if (sm < -L) B.lane = -1; }
    else if (B.lane * sm < back) B.lane = B.lane * sm < -L ? -B.lane : 0;
    if (B.easy) { hands(k, dt); if (now > sayT) B.label = ['Sinistra', 'Centro', 'Destra'][B.lane + 1]; B.moved = { lane: B.lane }; return; }
    // up and down
    const rise = (base.y - sh.y) / base.t, hrise = hips ? (base.h - hp.y) / base.t : rise * .8, v = prevY === null ? 0 : (prevY - sh.y) / base.t / dt; prevY = sh.y; B.rise = rise;
    if (upArmed && ((rise > NEAR.jump && hrise > NEAR.jump * .6) || (rise > .11 && hrise > .07 && v > 1.3)) && now - jumpAt > 450) {
      upArmed = false; jumpAt = now; B.duck = false; say('Salto!', now); B.onJump();
    }
    if (rise < .08) upArmed = true;
    const deep = rise < -NEAR.duck && now - jumpAt > 700 || rise < -.6 && now - jumpAt > 350;
    if (!B.duck && deep) { B.duck = true; duckAt = now; say('Giù!', now); B.onDuck(); }
    else if (B.duck && rise > -NEAR.duck * .6) B.duck = false;
    // the resting height slowly follows small drifts; a height held for long becomes the new rest
    offT = Math.abs(rise) > .15 ? offT + dt : 0;
    const a = Math.abs(rise) < .12 ? dt * .5 : offT > 3 ? dt * 3 : 0;
    if (a) { base.y += (sh.y - base.y) * a; if (hips) { base.h += (hp.y - base.h) * a; base.t += (torso - base.t) * a * (Math.abs(rise) < .12 ? 1 : 0); } }
    hands(k, dt);
    B.moved = { lane: B.lane, rise };
    if (now > sayT) B.label = B.duck ? 'Giù' : ['Sinistra', 'Centro', 'Destra'][B.lane + 1];
  };
  function hands(k, dt) { // one hand up: the main button; both: the Smart
    const up = [9, 10].map(i => k[i].s > OK && k[i].y < k[0].y - .1 * base.t), n = up[0] + up[1];
    if (!n) { handArmed = true; handT = bothT = 0; } else if (handArmed) {
      handT += dt; bothT = n === 2 ? bothT + dt : 0;
      if (bothT > .5) { handArmed = false; B.onBoth(); } else if (handT > .8 && n === 1) { handArmed = false; B.onHand(); }
    }
    B.hand = handArmed ? Math.min(1, handT / .8) : 0;
  }
  let sayT = 0; const say = (t, now) => { B.label = t; sayT = now + 500; };
  function calibrate(sh, hp, t, x, k, now) {
    const w = W / H, side = Math.abs(x - w / 2) > w * .2 ? (x > w / 2 ? 'Spostati un po\' a sinistra' : 'Spostati un po\' a destra') : '', bad =
      B.easy && t > .55 ? 'Fai un passo indietro' : B.easy && t >= .09 ? side :
      !hp ? 'Fai un passo indietro: devo vederti fino ai fianchi' :
      t > .36 || k[0].y - t * .55 < 0 ? 'Fai un passo indietro' :
      t < .09 ? 'Avvicinati un po\'' :
      side;
    if (bad) { B.hint = bad; still = null; B.progress = 0; return; }
    if (!still || Math.hypot(x - still.x, sh.y - still.y) > t * .14) still = { x, y: sh.y, t0: now, n: 0, sx: 0, sy: 0, sh: 0, st: 0 };
    still.n++; still.sx += x; still.sy += sh.y; still.sh += hp ? hp.y : sh.y + t; still.st += t;
    B.hint = 'Perfetto, resta fermo'; B.progress = Math.min(1, (now - still.t0) / 1400);
    if (B.progress >= 1 && still.n > 4) {
      const n = still.n; base = { x: still.sx / n, y: still.sy / n, h: still.sh / n, t: still.st / n }; sm = null; prevY = null; B.duck = false; B.lane = 0;
      const room = Math.min(base.x, w - base.x) / base.t - .45; B.reach = Math.max(.34, Math.min(B.easy ? .5 : NEAR.lane, room * .7)); // a narrow picture needs shorter steps
      setPhase('live');
    }
  }
  B.reach = NEAR.lane;

  // what the game sees: mirrored picture, skeleton, the three lanes
  function draw() {
    const cv = B.view; if (!cv) return; const big = B.small ? 320 : 640, w = W >= H ? big : Math.round(big * W / H), h = Math.round(w * H / W);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const c = cv.getContext('2d'), u = Math.max(w, h) / 640; c.save(); c.translate(w, 0); c.scale(-1, 1); c.drawImage(B.video, 0, 0, w, h); c.restore();
    c.fillStyle = 'rgba(20,10,40,.28)'; c.fillRect(0, 0, w, h);
    if (base) {
      const x0 = base.x * h, d = B.reach * base.t * h, e = [0, x0 - d, x0 + d, w];
      c.fillStyle = B.lane === 0 ? 'rgba(255,255,255,.12)' : 'rgba(255,159,10,.34)'; c.fillRect(e[B.lane + 1], 0, e[B.lane + 2] - e[B.lane + 1], h);
      c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 3 * u; c.setLineDash([12 * u, 12 * u]);
      for (const x of [e[1], e[2]]) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
      const line = (y, col) => { c.strokeStyle = col; c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); };
      if (!B.easy) { line((base.y - NEAR.jump * base.t) * h, 'rgba(48,209,88,.9)'); line((base.y + NEAR.duck * base.t) * h, 'rgba(100,190,255,.95)'); } c.setLineDash([]);
    }
    if (!kp || !B.seen) return;
    const col = B.duck ? '#64beff' : !upArmed ? '#30d158' : '#ffb340', P = i => [kp[i].x * h, kp[i].y * h];
    c.lineCap = 'round'; c.lineWidth = 9 * u; c.strokeStyle = col;
    for (const [a, b] of BONES) if (kp[a].s > OK && kp[b].s > OK) { c.beginPath(); c.moveTo(...P(a)); c.lineTo(...P(b)); c.stroke(); }
    c.fillStyle = '#fff'; for (let i = 5; i < 17; i++) if (kp[i].s > OK) { c.beginPath(); c.arc(...P(i), 7 * u, 0, 7); c.fill(); }
    if (kp[0].s > OK) { c.strokeStyle = col; c.lineWidth = 7 * u; c.beginPath(); c.arc(...P(0), Math.max(14 * u, Math.abs(kp[3].x - kp[4].x) * h * .75), 0, 7); c.stroke(); }
  }
  return B;
})();
window.Body = Body;
