// Valeria drawn in 2D (menu, game over, and the face texture of the 3D model).
// Exposes window.Hero2D = { drawHero, drawFace, SKIN, OUT }.
(() => {
const OUT = '#2a1c14';
const SKIN = { c: '#f4caa9', d: '#dca383' };

// ================= the character =================
const COL = { hair: '#ecc77f', hairD: '#c69a50', hairL: '#f8e2ae', top: '#2e2e38', topD: '#1e1e26', topL: '#45455280', jean: '#3b5180', jeanD: '#2a3a5e', shoe: '#ffffff', sole: '#b9b9c2', accent: '#e4572e' };
function limb(c, pts, w, col, colD, lw) {
  c.lineCap = 'round'; c.lineJoin = 'round';
  const path = () => { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); };
  path(); c.strokeStyle = OUT; c.lineWidth = w + lw * 2; c.stroke();
  path(); c.strokeStyle = col; c.lineWidth = w; c.stroke();
  if (colD) { c.save(); c.translate(w * .22, 0); path(); c.strokeStyle = colD; c.lineWidth = w * .4; c.stroke(); c.restore(); }
}
function blob(c, fill, lw, draw) { c.beginPath(); draw(); c.fillStyle = fill; c.fill(); if (lw) { c.strokeStyle = OUT; c.lineWidth = lw; c.stroke(); } }
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

// U = pixels per world unit, origin at the feet. o = {pose, phase, face, t, power}
function drawHero(c, U, o) {
  const lw = Math.max(1.3, U * .028);
  const t = o.t || 0, pose = o.pose;
  c.save(); c.scale(U, U); const L = lw / U;
  let hipY = -.6, shY = -1.02, bob = 0, tilt = o.tilt || 0;
  const legs = [], arms = [];
  if (pose === 'run') {
    const p = o.phase; bob = -Math.abs(Math.sin(p)) * .06;
    for (const s of [-1, 1]) {
      const l = Math.max(0, Math.sin(p) * s);
      legs.push({ s, l, hip: [s * .1, hipY + bob], knee: [s * .13, hipY + bob + .3 - l * .2], foot: [s * .12, -l * .24] });
      const f = (-Math.sin(p) * s + 1) / 2;
      arms.push({ s, f, sh: [s * .25, shY + .06 + bob], el: [s * (.35 - f * .05), -.8 + bob - f * .06], hd: mix([s * .36, -.6 + bob], [s * .17, -.88 + bob], f) });
    }
  } else if (pose === 'jump') {
    for (const s of [-1, 1]) {
      legs.push({ s, l: .6, hip: [s * .1, hipY], knee: [s * .2, -.42], foot: [s * .13, -.2] });
      arms.push({ s, f: .5, sh: [s * .25, shY + .06], el: [s * .48, -1.12], hd: [s * .64, -1.3] });
    }
  } else if (pose === 'slide') {
    hipY = -.32; shY = -.74; tilt += 0;
    for (const s of [-1, 1]) {
      legs.push({ s, l: 1, hip: [s * .1, hipY], knee: [s * .22, -.2], foot: [s * .26, -.02] });
      arms.push({ s, f: 0, sh: [s * .25, shY + .06], el: [s * .42, -.56], hd: [s * .56, -.42] });
    }
  } else if (pose === 'ko') {
    tilt = Math.sin(t * 3) * .08;
    for (const s of [-1, 1]) {
      legs.push({ s, l: 0, hip: [s * .1, hipY], knee: [s * .14, -.3], foot: [s * .16, 0] });
      arms.push({ s, f: 0, sh: [s * .25, shY + .06], el: [s * .34, -.78], hd: [s * .3, -.56] });
    }
  } else { // idle / wave
    bob = Math.sin(t * 3) * .015;
    for (const s of [-1, 1]) {
      legs.push({ s, l: 0, hip: [s * .1, hipY + bob], knee: [s * .11, -.3], foot: [s * .12, 0] });
      if (s > 0 && pose === 'wave') arms.push({ s, f: 1, sh: [.25, shY + .06 + bob], el: [.42, -1.12], hd: [.5 + Math.sin(t * 9) * .06, -1.36] });
      else arms.push({ s, f: 0, sh: [s * .25, shY + .06 + bob], el: [s * .34, -.8 + bob], hd: [s * .33, -.6 + bob] });
    }
  }
  c.rotate(tilt);
  // ---- legs: back leg first (the less lifted one)
  legs.sort((a, b) => a.l - b.l).forEach(g => {
    limb(c, [g.hip, g.knee, g.foot], .17, COL.jean, COL.jeanD, L);
    const k = 1 + g.l * .3, [fx, fy] = g.foot;
    blob(c, COL.sole, L, () => c.ellipse(fx, fy + .015, .11 * k, .055 * k, 0, 0, 7));
    blob(c, COL.shoe, L, () => c.ellipse(fx, fy - .02, .1 * k, .06 * k, 0, Math.PI, 0));
    c.fillStyle = COL.accent; c.fillRect(fx - .05 * k, fy - .045 * k, .1 * k, .022 * k);
  });
  // ---- back arms (hand lower than shoulder & swinging back)
  const drawArm = a => {
    limb(c, [a.sh, a.el, a.hd], .1, SKIN.c, SKIN.d, L);
    blob(c, SKIN.c, L, () => c.arc(a.hd[0], a.hd[1], .065 * (1 + a.f * .25), 0, 7));
  };
  arms.filter(a => a.f < .5).forEach(drawArm);
  // ---- torso
  const sy = shY + bob, hy = hipY + bob;
  blob(c, COL.jean, L, () => { c.moveTo(-.25, hy - .06); c.lineTo(.25, hy - .06); c.lineTo(.23, hy + .1); c.lineTo(-.23, hy + .1); c.closePath(); });
  const torso = () => {
    c.moveTo(-.2, sy);
    c.quadraticCurveTo(-.3, sy, -.3, sy + .1);
    c.quadraticCurveTo(-.26, (sy + hy) / 2, -.27, hy + .02);
    c.quadraticCurveTo(0, hy + .08, .27, hy + .02);
    c.quadraticCurveTo(.26, (sy + hy) / 2, .3, sy + .1);
    c.quadraticCurveTo(.3, sy, .2, sy); c.closePath();
  };
  blob(c, o.power ? '#3b2d26' : COL.top, L, torso);
  c.save(); c.beginPath(); torso(); c.clip();
  c.fillStyle = COL.topD; c.fillRect(.12, sy, .3, hy - sy + .1);
  c.fillStyle = COL.topL; c.fillRect(-.22, sy + .06, .07, (hy - sy) * .6);
  c.restore();
  // neckline
  blob(c, SKIN.c, L, () => { c.moveTo(-.09, sy - .01); c.quadraticCurveTo(0, sy + .1, .09, sy - .01); c.closePath(); });
  c.strokeStyle = '#e9c46a'; c.lineWidth = .018; c.beginPath(); c.moveTo(-.1, sy + .01); c.quadraticCurveTo(0, sy + .2, .1, sy + .01); c.stroke();
  blob(c, '#e9c46a', L * .6, () => c.arc(0, sy + .13, .025, 0, 7));
  // ---- front arms
  arms.filter(a => a.f >= .5).forEach(drawArm);
  // sleeves over shoulders
  for (const s of [-1, 1]) blob(c, o.power ? '#3b2d26' : COL.top, L, () => c.ellipse(s * .27, sy + .1, .09, .11, s * .4, 0, 7));
  // ---- head
  const hcY = sy - .43, hb = pose === 'run' ? Math.sin(o.phase * 2) * .012 : 0, HY = hcY + hb;
  c.save(); c.translate(0, HY); c.rotate(pose === 'ko' ? -.15 : (pose === 'run' ? Math.sin(o.phase) * .03 : 0)); c.translate(0, -HY);
  // hair behind: shoulder-length bob
  blob(c, COL.hairD, L, () => {
    c.moveTo(-.44, HY + .3);
    c.bezierCurveTo(-.56, HY - .1, -.46, HY - .52, 0, HY - .52);
    c.bezierCurveTo(.46, HY - .52, .56, HY - .1, .44, HY + .3);
    c.quadraticCurveTo(.42, HY + .42, .3, HY + .38);
    c.lineTo(-.3, HY + .38);
    c.quadraticCurveTo(-.42, HY + .42, -.44, HY + .3); c.closePath();
  });
  // neck + ears + face base
  blob(c, SKIN.d, L, () => c.rect(-.07, HY + .26, .14, .12));
  for (const s of [-1, 1]) blob(c, SKIN.c, L, () => c.ellipse(s * .3, HY + .06, .05, .07, 0, 0, 7));
  blob(c, SKIN.c, L, () => c.ellipse(0, HY + .04, .31, .37, 0, 0, 7));
  drawFace(c, HY, o.face || 'run', pose, t, L);
  // fringe & side locks in front
  blob(c, COL.hair, L, () => {
    c.moveTo(-.36, HY + .02);
    c.bezierCurveTo(-.42, HY - .3, -.26, HY - .5, 0, HY - .5);
    c.bezierCurveTo(.3, HY - .5, .44, HY - .3, .37, HY + .02);
    c.quadraticCurveTo(.33, HY - .2, .2, HY - .28);
    c.quadraticCurveTo(.02, HY - .3, -.16, HY - .2);
    c.quadraticCurveTo(-.27, HY - .14, -.36, HY + .02); c.closePath();
  });
  for (const s of [-1, 1]) blob(c, COL.hair, L, () => {
    c.moveTo(s * .33, HY - .14); c.quadraticCurveTo(s * .46, HY + .06, s * .44, HY + .36);
    c.quadraticCurveTo(s * .38, HY + .32, s * .33, HY + .38); c.quadraticCurveTo(s * .37, HY + .1, s * .3, HY - .08); c.closePath();
  });
  c.strokeStyle = COL.hairL; c.lineWidth = .025; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-.2, HY - .4); c.quadraticCurveTo(0, HY - .47, .2, HY - .4); c.stroke();
  c.beginPath(); c.moveTo(.34, HY - .1); c.quadraticCurveTo(.4, HY + .05, .4, HY + .25); c.stroke();
  c.restore();
  // power sparkle
  if (o.power) for (let i = 0; i < 4; i++) {
    const a = t * 3 + i * 1.57, x = Math.cos(a) * .55, y = HY - .1 + Math.sin(a) * .5;
    star(c, x, y, .06, '#ffe08a');
  }
  if (pose === 'ko') for (let i = 0; i < 3; i++) { const a = t * 4 + i * 2.1; star(c, Math.cos(a) * .35, HY - .55 + Math.sin(a) * .08, .05, '#ffd34d'); }
  c.restore();
}
// cartoon face: round, fair skin, light blue-grey eyes, warm smile
function drawFace(c, HY, mood, pose, t, L) {
  const ko = pose === 'ko' || mood === 'oh' && pose === 'ko';
  const blink = !ko && (t % 3.7) < .12;
  // blush
  c.fillStyle = '#f29b8a66';
  for (const s of [-1, 1]) { c.beginPath(); c.ellipse(s * .17, HY + .14, .07, .045, 0, 0, 7); c.fill(); }
  // eyebrows
  c.strokeStyle = '#a87b45'; c.lineWidth = .028; c.lineCap = 'round';
  const browUp = mood === 'oh' ? -.05 : mood === 'happy' ? -.02 : 0;
  for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * .06, HY - .1 + browUp + (mood === 'run' ? .01 : 0)); c.quadraticCurveTo(s * .13, HY - .15 + browUp, s * .21, HY - .1 + browUp); c.stroke(); }
  // eyes
  for (const s of [-1, 1]) {
    const ex = s * .125, ey = HY - .01;
    if (ko) { c.strokeStyle = OUT; c.lineWidth = .026; c.beginPath(); c.moveTo(ex - .045, ey - .045); c.lineTo(ex + .045, ey + .045); c.moveTo(ex + .045, ey - .045); c.lineTo(ex - .045, ey + .045); c.stroke(); continue; }
    if (blink || mood === 'happy') { c.strokeStyle = OUT; c.lineWidth = .026; c.beginPath(); c.moveTo(ex - .055, ey + .01); c.quadraticCurveTo(ex, ey - (mood === 'happy' ? .055 : .01), ex + .055, ey + .01); c.stroke(); continue; }
    const r = mood === 'oh' ? 1.15 : 1;
    blob(c, '#fff', L, () => c.ellipse(ex, ey, .058 * r, .066 * r, 0, 0, 7));
    c.fillStyle = '#6f94b8'; c.beginPath(); c.arc(ex + s * .004, ey + .008, .038 * r, 0, 7); c.fill();
    c.fillStyle = '#1c1a22'; c.beginPath(); c.arc(ex + s * .004, ey + .01, .02 * r, 0, 7); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(ex - .012, ey - .012, .011, 0, 7); c.fill();
    // upper lid + lashes
    c.strokeStyle = OUT; c.lineWidth = .02; c.beginPath(); c.ellipse(ex, ey, .06 * r, .068 * r, 0, Math.PI * 1.08, Math.PI * 1.92); c.stroke();
    c.beginPath(); c.moveTo(ex + s * .055, ey - .035); c.lineTo(ex + s * .075, ey - .05); c.stroke();
  }
  // nose
  c.strokeStyle = SKIN.d; c.lineWidth = .022;
  c.beginPath(); c.moveTo(-.005, HY + .05); c.quadraticCurveTo(.03, HY + .1, -.012, HY + .11); c.stroke();
  // mouth
  const my = HY + .19;
  c.lineWidth = .024; c.strokeStyle = OUT;
  if (ko) { c.beginPath(); c.moveTo(-.07, my); for (let i = 1; i <= 4; i++) c.lineTo(-.07 + i * .035, my + (i % 2 ? .02 : -.01)); c.stroke(); }
  else if (mood === 'oh') { blob(c, '#7a2b2b', L, () => c.ellipse(0, my + .01, .045, .055, 0, 0, 7)); }
  else if (mood === 'happy') {
    blob(c, '#8c2f35', L, () => { c.moveTo(-.1, my - .02); c.quadraticCurveTo(0, my - .01, .1, my - .02); c.quadraticCurveTo(.08, my + .09, 0, my + .09); c.quadraticCurveTo(-.08, my + .09, -.1, my - .02); c.closePath(); });
    c.fillStyle = '#fff'; c.fillRect(-.065, my - .015, .13, .025);
    c.fillStyle = '#e7737b'; c.beginPath(); c.ellipse(0, my + .065, .04, .02, 0, 0, 7); c.fill();
  } else {
    c.beginPath(); c.moveTo(-.075, my - .005); c.quadraticCurveTo(0, my + .06, .075, my - .005); c.stroke();
    c.strokeStyle = '#d98a7e'; c.lineWidth = .014; c.beginPath(); c.moveTo(-.03, my + .045); c.quadraticCurveTo(0, my + .055, .03, my + .045); c.stroke();
  }
  // small gold earrings
  c.fillStyle = '#e9c46a'; for (const s of [-1, 1]) { c.beginPath(); c.arc(s * .31, HY + .13, .022, 0, 7); c.fill(); }
}
function star(c, x, y, r, col) {
  c.beginPath();
  for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, rr = i % 2 ? r * .45 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  c.closePath(); c.fillStyle = col; c.fill(); c.strokeStyle = OUT; c.lineWidth = r * .2; c.stroke();
}

window.Hero2D = { drawHero, drawFace, SKIN, OUT, star, COL };
})();
