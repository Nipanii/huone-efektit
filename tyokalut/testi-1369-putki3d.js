'use strict';
// Unit tests for huoneet/1369-putki3d.js (3D sniper scope math, hitboxes, bounds, fallback, cleanup).
const test = require('node:test');
const assert = require('node:assert/strict');
const p3d = require('../huoneet/1369-putki3d.js');

const VW = 1280;
const VH = 720;
const R = 160;

test('camera position comes from shooter tile raised above the wall', () => {
  const c1 = p3d.laskeKameranPaikka({ x: 0, y: 30, z: 8.5 });
  assert.deepEqual(c1, { x: 0.5, y: 10, z: 30.5 });

  const c2 = p3d.laskeKameranPaikka({ x: 28, y: 0, z: 8.5 });
  assert.deepEqual(c2, { x: 28.5, y: 10, z: 0.5 });

  // Lower or missing z defaults to wall walk level 8.5 + 1.5
  const c3 = p3d.laskeKameranPaikka({ x: 10, y: 0, z: 0 });
  assert.equal(c3.y, 10);
});

test('zoom keeps a standing character the same size near and far', () => {
  const osuus = [[15, 54], [15, 30]].map(([x, y]) => {
    const cam = p3d.laskeKameranPaikka({ x: 25, y: 0, z: 8.5 });
    const kohde = { x: x + 0.5, y: 0, z: y + 0.5 };
    const d = Math.hypot(kohde.x - cam.x, cam.y, kohde.z - cam.z);
    return 2.45 / (2 * d * Math.tan((p3d.laskeFov(cam, kohde) * Math.PI) / 360));
  });
  for (const o of osuus) assert.ok(Math.abs(o - 1 / 4.4) < 0.01, String(o));
});

test('own wall blocks are filtered out', () => {
  assert.equal(p3d.onOmaMuuriPalikka(0, 12, 7.5), true);
  assert.equal(p3d.onOmaMuuriPalikka(15, 0, 7.0), true);
  assert.equal(p3d.onOmaMuuriPalikka(0, 0, 8.5), true);
  assert.equal(p3d.onOmaMuuriPalikka(15, 25, 0), false);
  assert.equal(p3d.onOmaMuuriPalikka(0, 12, 3.0), false);
});

test('projection and unprojection round-trip to the exact same ground point', () => {
  const shooters = [
    { x: 0, y: 9, z: 8.5 },
    { x: 0, y: 30, z: 8.5 },
    { x: 0, y: 50, z: 8.5 },
    { x: 10, y: 0, z: 8.5 },
    { x: 28, y: 0, z: 8.5 },
  ];
  const targets = [
    { x: 20, y: 30 },
    { x: 12, y: 18 },
    { x: 30, y: 44 },
    { x: 8, y: 50 },
    { x: 32, y: 12 },
  ];

  for (const s of shooters) {
    const camPos = p3d.laskeKameranPaikka(s);
    for (const t of targets) {
      const [lx, ly, lz] = p3d.maailmaan(t.x, t.y, 0);
      const m = p3d.rakennaKameraMatriisit(camPos, { x: lx, y: ly, z: lz }, p3d.PUTKI_FOV, 1);
      const sp = p3d.projisoiPiste(lx, ly, lz, m, VW, VH, R);
      assert.ok(sp, 'target must project in front of camera');
      assert.ok(Math.abs(sp.x - VW / 2) < 1e-6, 'lookAt X must be at reticle center');
      assert.ok(Math.abs(sp.y - VH / 2) < 1e-6, 'lookAt Y must be at reticle center');

      const back = p3d.kaanteisprojisoiMaahan(sp.x, sp.y, m, VW, VH, R);
      assert.ok(back, 'unprojection must hit ground plane');
      assert.ok(Math.abs(back.x - t.x) < 0.02, `expected x=${t.x}, got ${back.x}`);
      assert.ok(Math.abs(back.y - t.y) < 0.02, `expected y=${t.y}, got ${back.y}`);

      // Also test off-center point (offset within scope circle)
      const [ox, oy, oz] = p3d.maailmaan(t.x + 1.5, t.y - 1.25, 0);
      const sp2 = p3d.projisoiPiste(ox, oy, oz, m, VW, VH, R);
      assert.ok(sp2);
      const back2 = p3d.kaanteisprojisoiMaahan(sp2.x, sp2.y, m, VW, VH, R);
      assert.ok(back2);
      assert.ok(Math.abs(back2.x - (t.x + 1.5)) < 0.02);
      assert.ok(Math.abs(back2.y - (t.y - 1.25)) < 0.02);
    }
  }
});

test('click hits avatar head, torso, and feet, and misses adjacent point', () => {
  const camPos = p3d.laskeKameranPaikka({ x: 0, y: 30, z: 8.5 });
  const lookAt = p3d.maailmaan(20, 30, 0);
  const m = p3d.rakennaKameraMatriisit(camPos, { x: lookAt[0], y: lookAt[1], z: lookAt[2] }, p3d.PUTKI_FOV, 1);

  const hahmot = [
    { id: 1, nimi: 'PlayerA', objectId: 101, x: 20, y: 30, z: 0 },
    { id: 2, nimi: 'PlayerB', objectId: 102, x: 18, y: 27, z: 0 },
    { id: 3, nimi: 'PlayerC', objectId: 103, x: 23, y: 32, z: 0 },
  ];
  const boxes = hahmot.map((h) => p3d.laskeHahmoLaatikko(h, m, VW, VH, R));
  for (const b of boxes) {
    assert.ok(b, 'box must project');
    const cx = b.x + b.w / 2;
    const headY = b.y + b.h * 0.1;
    const torsoY = b.y + b.h * 0.5;
    const feetY = b.y + b.h * 0.92;

    assert.equal(p3d.haeOsumaLaatikosta(cx, headY, boxes)?.id, b.id, `head miss for ${b.nimi}`);
    assert.equal(p3d.haeOsumaLaatikosta(cx, torsoY, boxes)?.id, b.id, `torso miss for ${b.nimi}`);
    assert.equal(p3d.haeOsumaLaatikosta(cx, feetY, boxes)?.id, b.id, `feet miss for ${b.nimi}`);

    // Just outside left/right/top/bottom misses
    assert.notEqual(p3d.haeOsumaLaatikosta(b.x - 2, torsoY, boxes)?.id, b.id);
    assert.notEqual(p3d.haeOsumaLaatikosta(b.x + b.w + 2, torsoY, boxes)?.id, b.id);
    assert.notEqual(p3d.haeOsumaLaatikosta(cx, b.y - 2, boxes)?.id, b.id);
    assert.notEqual(p3d.haeOsumaLaatikosta(cx, b.y + b.h + 2, boxes)?.id, b.id);
  }
});

test('overlapping avatars hit the frontmost one', () => {
  const camPos = p3d.laskeKameranPaikka({ x: 0, y: 30, z: 8.5 });
  const lookAt = p3d.maailmaan(20, 30, 0);
  const m = p3d.rakennaKameraMatriisit(camPos, { x: lookAt[0], y: lookAt[1], z: lookAt[2] }, p3d.PUTKI_FOV, 1);

  const far = p3d.laskeHahmoLaatikko({ id: 10, nimi: 'Far', objectId: 201, x: 25, y: 30, z: 0 }, m, VW, VH, R);
  const near = p3d.laskeHahmoLaatikko({ id: 20, nimi: 'Near', objectId: 202, x: 18, y: 30, z: 0 }, m, VW, VH, R);
  assert.ok(near.syvyys < far.syvyys);

  // Even when passed far-first, haeOsumaLaatikosta must pick near (frontmost)
  const cx = near.x + near.w / 2;
  const cy = near.y + near.h / 2;
  assert.equal(p3d.haeOsumaLaatikosta(cx, cy, [far, near])?.id, 20);
  assert.equal(p3d.haeOsumaLaatikosta(cx, cy, [near, far])?.id, 20);
});

test('transparent pixels in alpha mask pass through to avatar behind', () => {
  const back = { id: 1, x: 100, y: 100, w: 50, h: 100, syvyys: 20 };
  const front = {
    id: 2, x: 100, y: 100, w: 50, h: 100, syvyys: 10,
    alfa: (u, v) => (v > 0.3 ? 255 : 0),
  };
  // Top transparent pixel passes through to back
  assert.equal(p3d.haeOsumaLaatikosta(125, 110, [back, front])?.id, 1);
  // Solid lower pixel hits front
  assert.equal(p3d.haeOsumaLaatikosta(125, 160, [back, front])?.id, 2);
});

test('aim may go past the far walls but never behind the shooter', () => {
  const taka = p3d.rajatKameralle(p3d.laskeKameranPaikka({ x: 25, y: 0, z: 8.5 }));
  const vasen = p3d.rajatKameralle(p3d.laskeKameranPaikka({ x: 0, y: 30, z: 8.5 }));
  const kulma = p3d.rajatKameralle(p3d.laskeKameranPaikka({ x: 0, y: 0, z: 8.5 }));
  assert.ok(taka[0] < 0 && taka[1] > 1);
  assert.ok(vasen[1] < 0 && vasen[0] > 1);
  assert.ok(kulma[0] > 1 && kulma[1] > 1);
});

test('bounds clamping and immediate edge turn-back', () => {
  const [x0, y0, x1, y1] = p3d.PUTKI_RAJAT;
  assert.deepEqual(p3d.rajaaFokus(-10, -10), { x: x0, y: y0 });
  assert.deepEqual(p3d.rajaaFokus(999, 999), { x: x1, y: y1 });

  const camPos = p3d.laskeKameranPaikka({ x: 0, y: 30, z: 8.5 });
  const lookAt = p3d.maailmaan(x1, 30, 0);
  const m = p3d.rakennaKameraMatriisit(camPos, { x: lookAt[0], y: lookAt[1], z: lookAt[2] }, p3d.PUTKI_FOV, 1);

  const kulmat = (f) => {
    const k = p3d.katseenKohde(f);
    return [Math.atan2(k.z - camPos.z, k.x - camPos.x), Math.atan2(k.y - camPos.y, Math.hypot(k.x - camPos.x, k.z - camPos.z))];
  };
  // Pushing far up stops at the pitch limit, and turning back responds at once
  const pushed = p3d.panoroiFokus({ x: x1, y: 30 }, 0, -99999, camPos, m, VW, VH, R);
  assert.ok(kulmat(p3d.panoroiFokus(pushed, 0, 50, camPos, m, VW, VH, R))[1] < kulmat(pushed)[1]);
});

if (p3d.fokusPisteenLapi) test('opening on a clicked head puts the crosshair on the head, not the feet', () => {
  for (const paikka of [{ x: 0, y: 42, z: 8.5 }, { x: 7, y: 0, z: 8.5 }, { x: 34, y: 0, z: 8.5 }]) {
    const cam = p3d.laskeKameranPaikka(paikka);
    for (const [x, y] of [[10, 15], [18, 35], [33, 53], [5, 50]]) {
      for (const z of [0.15, 1, 1.75]) {
        const k = p3d.katseenKohde(p3d.fokusPisteenLapi({ x, y, z }, cam));
        const [px, py, pz] = p3d.maailmaan(x, y, z);
        const a = [k.x - cam.x, k.y - cam.y, k.z - cam.z], c = [px - cam.x, py - cam.y, pz - cam.z];
        const kulma = Math.acos(Math.min(1, (a[0] * c[0] + a[1] * c[1] + a[2] * c[2]) / Math.hypot(...a) / Math.hypot(...c)));
        assert.ok(kulma * Math.hypot(...c) < 0.02, `${x},${y},${z}: ${kulma * Math.hypot(...c)}`);
      }
    }
  }
});

test('aim moves with the mouse inside the arena and slides along its edges', () => {
  for (const paikka of [{ x: 0, y: 42, z: 8.5 }, { x: 27, y: 0, z: 8.5 }, { x: 0, y: 0, z: 8.5 }]) {
    const cam = p3d.laskeKameranPaikka(paikka);
    for (const [dx, dy] of [[10, 0], [-10, 0], [0, -10], [0, 10], [7, -7], [-7, 7]]) {
      let f = { x: 20, y: 30 };
      for (let i = 0; i < 400; i++) {
        const m = p3d.rakennaKameraMatriisit(cam, p3d.katseenKohde(f), 20, 1);
        const g = p3d.panoroiFokus(f, dx, dy, cam, m, VW, VH, R);
        const k = p3d.katseenKohde(g);
        assert.ok(k.x > 3.9 && k.x < 36.1 && k.z > 3.9 && k.z < 56.1 && k.y >= 0 && k.y <= 16.1, `outside the arena: ${JSON.stringify(g)}`);
        const q = p3d.projisoiPiste(k.x, k.y, k.z, m, VW, VH, R);
        if (i < 5) assert.ok(Math.abs(Math.hypot(q.x - VW / 2, q.y - VH / 2) - Math.hypot(dx, dy)) < 1.5, 'moves exactly as far as the mouse');
        f = g;
      }
      const loppu = p3d.katseenKohde(f);
      assert.ok(loppu.y <= 5.01 || (loppu.z < 4.5 && Math.abs(loppu.x - 19.5) < 9), 'high only at the timer');
      // At the edge the opposite movement and the sideways movement both respond at once.
      const m = p3d.rakennaKameraMatriisit(cam, p3d.katseenKohde(f), 20, 1);
      const back = p3d.panoroiFokus(f, -dx, -dy, cam, m, VW, VH, R);
      assert.ok(Math.hypot(back.x - f.x, back.y - f.y, (back.z || 0) - (f.z || 0)) > 0.01, 'turns back at once');
    }
  }
});

test('same avatar from two different wall positions projects differently and hits accurately', () => {
  const target = { id: 7, nimi: 'Runner', objectId: 701, x: 20, y: 30, z: 0 };
  const look = p3d.maailmaan(20, 30, 0);

  const camA = p3d.laskeKameranPaikka({ x: 0, y: 15, z: 8.5 });
  const mA = p3d.rakennaKameraMatriisit(camA, { x: look[0], y: look[1], z: look[2] }, p3d.PUTKI_FOV, 1);
  const boxA = p3d.laskeHahmoLaatikko(target, mA, VW, VH, R);

  const camB = p3d.laskeKameranPaikka({ x: 0, y: 45, z: 8.5 });
  const mB = p3d.rakennaKameraMatriisit(camB, { x: look[0], y: look[1], z: look[2] }, p3d.PUTKI_FOV, 1);
  const boxB = p3d.laskeHahmoLaatikko(target, mB, VW, VH, R);

  // Use a second reference object to verify perspective angle shifts significantly
  const ref = { id: 8, nimi: 'Ref', objectId: 702, x: 26, y: 30, z: 0 };
  const refA = p3d.laskeHahmoLaatikko(ref, mA, VW, VH, R);
  const refB = p3d.laskeHahmoLaatikko(ref, mB, VW, VH, R);
  assert.ok(Math.abs((refA.x - boxA.x) - (refB.x - boxB.x)) > 15, 'moving along wall must visibly change parallax');

  // Hitboxes still hit accurately from both cameras
  assert.equal(p3d.haeOsumaLaatikosta(boxA.x + boxA.w / 2, boxA.y + boxA.h / 2, [boxA, refA])?.id, 7);
  assert.equal(p3d.haeOsumaLaatikosta(boxB.x + boxB.w / 2, boxB.y + boxB.h / 2, [boxB, refB])?.id, 7);
});

test('fallback when WebGL or Three.js fails and cleanup releases everything', () => {
  // Missing Three.js returns false cleanly
  const ohjNoThree = p3d.luoPutki3dOhjain({});
  assert.equal(ohjNoThree.onValmis(), false);
  assert.equal(ohjNoThree.avaa({ omaLoc: { x: 0, y: 30, z: 8.5 } }), false);
  assert.equal(ohjNoThree.onAuki(), false);
  ohjNoThree.pois();

  // Failing WebGLRenderer constructor falls back cleanly without throwing
  const origDoc = global.document;
  global.document = { body: { appendChild() {} }, createElement: () => ({ width: 0, height: 0, getContext: () => null, style: {}, setAttribute() {}, remove() {} }) };
  try {
    const fakeThree = {
      WebGLRenderer: function () { throw new Error('WebGL unavailable'); },
    };
    const ohjFail = p3d.luoPutki3dOhjain({ THREE: fakeThree });
    assert.equal(ohjFail.avaa({ omaLoc: { x: 0, y: 30, z: 8.5 } }), false);
    assert.equal(ohjFail.onAuki(), false);
    assert.match(ohjFail.haeTila().virhe, /WebGL unavailable/);
    ohjFail.pois();

    // Cleanup path: dispose, forceContextLoss, canvas removal
    let disposed = false;
    let contextLost = false;
    let removed = false;
    const domEl = {
      width: 320, height: 320, style: {},
      setAttribute() {},
      remove() { removed = true; },
    };
    const cleanThree = {
      WebGLRenderer: function () {
        this.domElement = domEl;
        this.setClearColor = () => {};
        this.setPixelRatio = () => {};
        this.setSize = () => {};
        this.render = () => {};
        this.dispose = () => { disposed = true; };
        this.forceContextLoss = () => { contextLost = true; };
      },
      Scene: function () { this.add = () => {}; this.remove = () => {}; this.background = null; },
      Color: function () {},
      PerspectiveCamera: function () { this.position = { set() {} }; this.lookAt = () => {}; this.updateMatrixWorld = () => {}; },
      PlaneGeometry: function () { this.dispose = () => {}; },
      BoxGeometry: function () { this.dispose = () => {}; },
      MeshBasicMaterial: function () { this.dispose = () => {}; this.clone = () => new cleanThree.MeshBasicMaterial(); },
      Mesh: function (g, m) { this.geometry = g; this.material = m; this.rotation = { x: 0 }; this.position = { set() {}, y: 0 }; this.lookAt = () => {}; },
      CanvasTexture: function () { this.dispose = () => {}; },
      RepeatWrapping: 0, ClampToEdgeWrapping: 0, NearestFilter: 0, DoubleSide: 0,
    };
    const ohjOk = p3d.luoPutki3dOhjain({ THREE: cleanThree });
    assert.equal(ohjOk.avaa({ omaLoc: { x: 0, y: 30, z: 8.5 }, leveys: 1280, korkeus: 720, sade: 160 }), true);
    assert.equal(ohjOk.onAuki(), true);
    ohjOk.sulje();
    assert.equal(ohjOk.onAuki(), false);
    assert.equal(disposed, true);
    assert.equal(contextLost, true);
    assert.equal(removed, true);
    assert.equal(domEl.width, 0);
    assert.equal(domEl.height, 0);
    ohjOk.pois();
  } finally {
    if (origDoc === undefined) delete global.document;
    else global.document = origDoc;
  }
});

test('mouse wheel zooms the scope in and out within limits', () => {
  const o = p3d.luoPutki3dOhjain();
  const alku = o.zoomaa(0);
  assert.ok(o.zoomaa(-100) < alku);
  for (let i = 0; i < 40; i++) o.zoomaa(-100);
  const lahin = o.zoomaa(-100);
  assert.ok(lahin > 0.5 && lahin < alku, String(lahin));
  for (let i = 0; i < 40; i++) o.zoomaa(100);
  assert.ok(o.zoomaa(100) > alku);
  // Nipistys: sormet kaksi kertaa kauempana toisistaan = kaksi kertaa lähempi kuva.
  const ennen = o.zoomaaKerroin(1);
  assert.ok(Math.abs(o.zoomaaKerroin(2) - ennen / 2) < 1e-9);
  assert.strictEqual(o.zoomaaKerroin(NaN), ennen / 2);
});

test('manual zoom keeps the same angle at every distance, auto zoom follows the distance', () => {
  const cam = { x: 0, y: 10, z: 0 };
  const lahi = { x: 12, y: 0, z: 0 }, kauko = { x: 45, y: 0, z: 0 };
  assert.strictEqual(p3d.laskeFov(cam, lahi, 2.2, false), p3d.laskeFov(cam, kauko, 2.2, false));
  assert.ok(p3d.laskeFov(cam, lahi, 2.2, true) > p3d.laskeFov(cam, kauko, 2.2, true));
});

function luoMockThree(opts = {}) {
  const stats = {
    renderers: 0,
    disposedRenderers: 0,
    contextLost: 0,
    disposedGeoms: 0,
    disposedMats: 0,
    disposedTex: 0,
    renders: 0,
    renderErrorAt: opts.renderErrorAt || 0,
  };
  const makeMat = (kind) => ({
    kind,
    map: null,
    alphaTest: 0,
    side: 0,
    dispose() { stats.disposedMats++; },
    clone() { return makeMat(kind + '-clone'); },
  });
  const makeQuat = () => ({
    x: 0, y: 0, z: 0, w: 1,
    clone() { return makeQuat(); },
    copy() {},
  });
  const makeVec2 = (x = 0, y = 0) => ({ x, y, multiplyScalar() { return this; } });
  const makeTex = () => ({
    wrapS: 0, wrapT: 0, magFilter: 0, anisotropy: 1, needsUpdate: false,
    repeat: { set() {}, multiplyScalar() { return this; } },
    clone() { return makeTex(); },
    dispose() { stats.disposedTex++; },
  });
  const makeMesh = (g, m) => ({
    isMesh: true,
    geometry: g,
    material: m,
    visible: true,
    rotation: { x: 0, y: 0, z: 0 },
    position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    scale: { x: 1, y: 1, z: 1, set() {} },
    quaternion: makeQuat(),
    lookAt() {},
    clone() { return makeMesh(g, m); },
    traverse(fn) { fn(this); },
  });
  const T = {
    WebGLRenderer: function () {
      stats.renderers++;
      this.domElement = { width: 100, height: 100, style: {}, setAttribute() {}, remove() {} };
      this.setClearColor = () => {};
      this.setPixelRatio = () => {};
      this.setSize = (w, h) => { this.domElement.width = w; this.domElement.height = h; };
      this.setViewport = () => {};
      this.setScissorTest = () => {};
      this.render = () => {
        stats.renders++;
        if (stats.renderErrorAt && stats.renders >= stats.renderErrorAt) throw new Error('render boom');
      };
      this.dispose = () => { stats.disposedRenderers++; };
      this.forceContextLoss = () => { stats.contextLost++; };
    },
    Scene: function () {
      const objs = [];
      this.background = null;
      this.add = (o) => objs.push(o);
      this.remove = (o) => { const i = objs.indexOf(o); if (i >= 0) objs.splice(i, 1); };
      this.traverse = (fn) => { for (const o of objs.slice()) fn(o); };
      this.updateMatrixWorld = () => {};
    },
    Color: function (c) { this.c = c; },
    Camera: function () {
      this.projectionMatrix = { fromArray() { return this; }, copy() { return this; }, invert() { return this; } };
      this.projectionMatrixInverse = { copy() { return this; }, invert() { return this; } };
      this.matrixAutoUpdate = true;
      this.matrixWorldAutoUpdate = true;
    },
    PerspectiveCamera: function () {
      this.position = { set() {} };
      this.lookAt = () => {};
      this.updateMatrixWorld = () => {};
      this.updateProjectionMatrix = () => {};
    },
    Vector2: function (x, y) { return makeVec2(x, y); },
    PlaneGeometry: function (w, h) {
      this.parameters = { width: w, height: h };
      this.translate = () => {};
      this.dispose = () => { stats.disposedGeoms++; };
    },
    BoxGeometry: function () { this.dispose = () => { stats.disposedGeoms++; }; },
    MeshBasicMaterial: function (cfg) {
      const m = makeMat('basic');
      if (cfg && cfg.map) m.map = cfg.map;
      if (cfg && cfg.alphaTest) m.alphaTest = cfg.alphaTest;
      return m;
    },
    ShaderMaterial: function () { return makeMat('shader'); },
    Mesh: function (g, m) { return makeMesh(g, m); },
    CanvasTexture: function () { return makeTex(); },
    RepeatWrapping: 0, ClampToEdgeWrapping: 0, NearestFilter: 0, DoubleSide: 0,
  };
  return { T, stats };
}

const makeMockCanvas = (w, h) => ({
  width: w,
  height: h,
  getContext: () => ({
    imageSmoothingEnabled: true,
    imageSmoothingQuality: 'low',
    drawImage() {},
    getImageData: () => ({ data: new Uint8ClampedArray(w * h * 4) }),
  }),
});

test('kuvaaTaustat renders cameras one per frame in isolated scene and releases everything', async () => {
  const { T, stats } = luoMockThree();
  const ohj = p3d.luoPutki3dOhjain({ THREE: T });
  const kamerat = [
    { nimi: 'a1', w: 8, h: 6, dw: 4, dh: 3, pos: [38, 59, 25], syvyys: [-58, -4], pv: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, -1, 0, 0, 0, 1] },
    { nimi: 'iso', orto: true, nx: -0.7, ny: -0.7, w: 8, h: 6, dw: 4, dh: 3, syvyys: [-72, -1], pv: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] },
  ];
  let tauot = 0;
  const saadut = [];
  const res = await ohj.kuvaaTaustat(kamerat, {
    kuvat: {},
    luoKanvas: makeMockCanvas,
    tauko: async () => { tauot++; },
    onKuva: (t) => saadut.push(t.nimi),
  });
  assert.equal(res.length, 2);
  assert.deepEqual(saadut, ['a1', 'iso']);
  assert.equal(tauot, 1);
  assert.equal(res[0].savy instanceof Uint8Array, true);
  assert.equal(res[0].savy.length, 12);
  assert.equal(stats.renderers, 1);
  assert.equal(stats.disposedRenderers, 1);
  assert.equal(stats.contextLost, 1);
  assert.ok(stats.disposedGeoms > 0);
  assert.ok(stats.disposedMats > 0);
  assert.equal(ohj.onAuki(), false);
  ohj.pois();
});

test('kuvaaTaustat releases resources on error and on cancellation', async () => {
  // Error path
  const eMock = luoMockThree({ renderErrorAt: 1 });
  const ohjErr = p3d.luoPutki3dOhjain({ THREE: eMock.T });
  const k = [{ nimi: 'a1', w: 4, h: 4, dw: 2, dh: 2, pos: [10, 10, 10], syvyys: [1, 10], pv: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, -1, 0, 0, 0, 1] }];
  await assert.rejects(() => ohjErr.kuvaaTaustat(k, { kuvat: {}, luoKanvas: makeMockCanvas, tauko: async () => {} }), /render boom/);
  assert.equal(eMock.stats.disposedRenderers, 1);
  assert.equal(eMock.stats.contextLost, 1);
  assert.ok(eMock.stats.disposedGeoms > 0);
  ohjErr.pois();

  // Cancellation path (stop after first camera)
  const cMock = luoMockThree();
  const ohjCancel = p3d.luoPutki3dOhjain({ THREE: cMock.T });
  let count = 0;
  const kamerat = [
    { nimi: 'a1', w: 4, h: 4, dw: 2, dh: 2, pos: [10, 10, 10], syvyys: [1, 10], pv: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, -1, 0, 0, 0, 1] },
    { nimi: 'a2', w: 4, h: 4, dw: 2, dh: 2, pos: [10, 10, 10], syvyys: [1, 10], pv: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, -1, 0, 0, 0, 1] },
  ];
  const res = await ohjCancel.kuvaaTaustat(kamerat, {
    kuvat: {},
    luoKanvas: makeMockCanvas,
    tauko: async () => {},
    peruttu: () => count >= 1,
    onKuva: () => { count++; },
  });
  assert.equal(res.length, 1);
  assert.equal(cMock.stats.disposedRenderers, 1);
  assert.equal(cMock.stats.contextLost, 1);
  ohjCancel.pois();
});

test('osumapiste kohteen etäisyydellä piirtyy täsmälleen ristikkoon', () => {
  const camPos = p3d.laskeKameranPaikka({ x: 0, y: 30, z: 10 });
  const [lx, ly, lz] = p3d.maailmaan(20, 30, 0.8);
  const m = p3d.rakennaKameraMatriisit(camPos, { x: lx, y: ly, z: lz }, p3d.PUTKI_FOV, 1);
  const h = p3d.kaanteisprojisoiMaahan(400, 300, m, 800, 600, 200, false, Math.hypot(lx - camPos.x, lz - camPos.z));
  assert.ok(Math.abs(h.x - 20) < 0.02 && Math.abs(h.y - 30) < 0.02 && Math.abs(h.z - 0.8) < 0.02, JSON.stringify(h));
});

test('hutipiste taivaalle ja seinään jää palvelimen rajoihin säteen suunnassa', () => {
  const camPos = p3d.laskeKameranPaikka({ x: 0, y: 30, z: 10 });
  const [lx, ly, lz] = p3d.maailmaan(20, 30, 14);
  const m = p3d.rakennaKameraMatriisit(camPos, { x: lx, y: ly, z: lz }, p3d.PUTKI_FOV, 1);
  assert.equal(p3d.kaanteisprojisoiMaahan(400, 300, m, 800, 600, 200), null);
  const h = p3d.kaanteisprojisoiMaahan(400, 300, m, 800, 600, 200, true);
  assert.ok(h.x > 20 && h.x <= 80 && h.y >= -10 && h.y <= 80, JSON.stringify(h));
  const s = p3d.projisoiPiste(...p3d.maailmaan(h.x, h.y, h.z), m, 800, 600, 200);
  assert.ok(Math.abs(s.x - 400) < 1 && Math.abs(s.y - 300) < 1, JSON.stringify(s));
});

test('doll angle selection and mirroring from 8 directions', () => {
  const nx = 19;
  const ny = 5;
  const tapaukset = [
    // [nimi, dx, dy, kulmaStr, peilaus]
    ['suoraan kentältä', 0, 10, '000', false],
    ['etu-vasen (pieni x, suuri y)', -10, 10, '045', false],
    ['vasen muuri (pieni x)', -19, 0, '090', false],
    ['taka-vasen (pieni x, pieni y)', -10, -10, '135', false],
    ['suoraan takaa', 0, -10, '180', false],
    ['taka-oikea (suuri x, pieni y)', 10, -10, '135', true],
    ['oikea reuna (suuri x)', 19, 0, '090', true],
    ['etu-oikea (suuri x, suuri y)', 10, 10, '045', true],
  ];
  for (const [nimi, dx, dy, odotKulma, odotPeili] of tapaukset) {
    const suora = p3d.laskeNukkeKuva(nx + dx, ny + dy, nx, ny, true, null);
    assert.equal(suora.kulmaStr, odotKulma, `${nimi} kulma`);
    assert.equal(suora.peilaus, odotPeili, `${nimi} peilaus`);
    assert.equal(suora.asento, 'suora', `${nimi} asento`);
    assert.equal(suora.avain, `s-${odotKulma}-suora`, `${nimi} avain`);
    assert.equal(p3d.nukkeKuvaPolku(suora.kulmaStr, suora.asento), `kuvat/1369/nukke/s-${odotKulma}-suora.png`);

    const kaannetty = p3d.laskeNukkeKuva(nx + dx, ny + dy, nx, ny, false, null);
    assert.equal(kaannetty.asento, 'kaannetty');
    assert.equal(kaannetty.avain, `s-${odotKulma}-kaannetty`);
  }
});

test('intermediate doll angles 67.5, 72 and 80 fill the gap on both sides', () => {
  const kulmat = [0, 45, 67.5, 72, 80, 90, 135, 180];
  const kuva = (deg, ed = null) => p3d.laskeNukkeKuva(19 + Math.sin((deg * Math.PI) / 180) * 10, 5 + Math.cos((deg * Math.PI) / 180) * 10, 19, 5, true, ed, 6, kulmat);
  assert.deepEqual([34, 36, 51, 53, 67, 69, 81, 84, 110, 115].map((d) => kuva(d).kulmaStr), ['045', '067', '067', '072', '072', '080', '080', '090', '090', '135']);
  assert.equal(kuva(55).peilaus, true);
  assert.equal(kuva(-55).peilaus, false);
  assert.equal(kuva(-50).avain, 's-067-suora');
  assert.equal(kuva(-72).avain, 's-080-suora');
  assert.equal(kuva(-60).avain, 's-072-suora');
  assert.equal(kuva(40, kuva(33)).kulmaStr, '045');
  assert.equal(kuva(42, kuva(33)).kulmaStr, '067');
});

test('doll angle hysteresis prevents flapping across boundaries', () => {
  const nx = 19;
  const ny = 5;
  const piste = (deg) => [nx + Math.sin((deg * Math.PI) / 180) * 10, ny + Math.cos((deg * Math.PI) / 180) * 10];
  // Start at 000
  const alku = p3d.laskeNukkeKuva(...piste(0), nx, ny, true, null, 6);
  assert.equal(alku.kulmaStr, '000');
  // At 26 deg (past 22.5, inside 22.5+6=28.5), sticks to 000
  const rajalla = p3d.laskeNukkeKuva(...piste(26), nx, ny, true, alku, 6);
  assert.equal(rajalla.kulmaStr, '000');
  // At 30 deg (past 28.5), switches to 045
  const yli = p3d.laskeNukkeKuva(...piste(30), nx, ny, true, rajalla, 6);
  assert.equal(yli.kulmaStr, '045');
  assert.equal(yli.peilaus, true);
  // Stepping back to 20 deg stays on 045 until below 22.5-6=16.5
  const takaisinRajalla = p3d.laskeNukkeKuva(...piste(20), nx, ny, true, yli, 6);
  assert.equal(takaisinRajalla.kulmaStr, '045');
  // Stepping to 15 deg returns to 000
  const takaisinYli = p3d.laskeNukkeKuva(...piste(15), nx, ny, true, takaisinRajalla, 6);
  assert.equal(takaisinYli.kulmaStr, '000');
  assert.equal(takaisinYli.peilaus, false);
});

test('position correction table places doll, tree, clock, and backing tiles correctly', () => {
  assert.deepEqual(p3d.oikaiseEsineSijainti({ id: 1031889, tyyppi: 'other', x: 22, y: 10, z: 3 }), { x: 19, y: 7, z: 0 });
  assert.deepEqual(p3d.oikaiseEsineSijainti({ id: 1, tyyppi: 'BW_PlatanoPicchiatore', x: 22, y: 7, z: 3 }), { x: 19, y: 4, z: 0 });
  // The clock stands at 19,4,13.8 in the scope, wherever the room keeps the furniture (the two rooms differ)
  const k = p3d.KELLO_SIIRTO, kelloHuoneessa = { x: 19 - k.x, y: 4 - k.y };
  assert.equal(kelloHuoneessa.y, p3d.KELLO_TAUSTA_Y);
  assert.ok(Math.abs(p3d.KELLO_OLETUS_SIJAINTI.z - 13.8) < 1e-9);
  assert.deepEqual(p3d.oikaiseEsineSijainti({ id: p3d.KELLO_ID, tyyppi: 'bb_counter', ...kelloHuoneessa, z: 17 }), { x: 19, y: 4, z: 17 + k.z });
  assert.deepEqual(p3d.oikaiseEsineSijainti({ id: 2, tyyppi: 'habbox_store_linette', ...kelloHuoneessa, z: 16 }), { x: 19, y: 4, z: 16 + k.z });
  // Other tiles stay untouched
  assert.deepEqual(p3d.oikaiseEsineSijainti({ id: 3, tyyppi: 'habbox_store_linette', x: 23, y: 12, z: 2 }), { x: 23, y: 12, z: 2 });
  assert.deepEqual(p3d.oikaiseEsineSijainti({ id: 4, tyyppi: 'tuoli', x: 10, y: 20, z: 0 }), { x: 10, y: 20, z: 0 });
});

test('clock formatting and front/back visibility', () => {
  assert.equal(p3d.muotoileKelloAika(null), '--:--');
  assert.equal(p3d.muotoileKelloAika(undefined), '--:--');
  assert.equal(p3d.muotoileKelloAika(0), '00:00');
  assert.equal(p3d.muotoileKelloAika(65), '01:05');
  assert.equal(p3d.muotoileKelloAika(180), '03:00');
  assert.equal(p3d.nakyykoKelloEdesta(30, 5), true);
  assert.equal(p3d.nakyykoKelloEdesta(5.1, 5), true);
  assert.equal(p3d.nakyykoKelloEdesta(5, 5), false);
  assert.equal(p3d.nakyykoKelloEdesta(0, 5), false);
});

test('scope picture covers the opening through the whole recoil kick without changing scale or centre', () => {
  const peli = require('fs').readFileSync(require('path').join(__dirname, '../huoneet/1369-peli.js'), 'utf8');
  const kehys = [...peli.matchAll(/transform: 'translateY\((-?\d+)px\) scale\(([\d.]+)\)'/g)].map((m) => [Number(m[1]), Number(m[2])]);
  assert.ok(kehys.length >= 2, 'recoil keyframes found');
  const origDoc = global.document;
  global.document = { body: { appendChild() {} }, createElement: () => ({ width: 0, height: 0, getContext: () => null, style: {}, setAttribute() {}, remove() {} }) };
  try {
    for (const R of [80, 160, 277]) {
      const { T } = luoMockThree();
      const Kamera = T.PerspectiveCamera;
      let nakyma = null;
      let kanvas = null;
      T.PerspectiveCamera = function () { Kamera.call(this); this.setViewOffset = (...q) => { nakyma = q; }; };
      const Piirrin = T.WebGLRenderer;
      T.WebGLRenderer = function () { Piirrin.call(this); kanvas = this.domElement; };
      const ohj = p3d.luoPutki3dOhjain({ THREE: T });
      assert.equal(ohj.avaa({ omaLoc: { x: 0, y: 30, z: 8.5 }, leveys: 1280, korkeus: 720, sade: R }), true);
      const koko = parseFloat(kanvas.style.width);
      const x = parseFloat(kanvas.style.left) + koko / 2;
      const y = parseFloat(kanvas.style.top) + koko / 2;
      assert.ok(Math.abs(x - 640) <= 1 && Math.abs(y - 360) <= 1, 'centre stays');
      for (const [dy, k] of kehys) assert.ok(koko / 2 >= R * k + Math.abs(dy), `R ${R}: gap at ${dy}px ${k}`);
      const [fw, fh, ox, oy, w, h] = nakyma;
      assert.equal(fw, 2 * R); assert.equal(fh, 2 * R); // same scale as the hit test
      assert.equal(w, koko); assert.equal(h, koko);
      assert.equal(ox, (fw - w) / 2); assert.equal(oy, (fh - h) / 2);
      ohj.pois();
    }
  } finally {
    if (origDoc === undefined) delete global.document;
    else global.document = origDoc;
  }
});

test('scope doll uses fallback when images fail and disposes all preloaded textures on close', () => {
  const origDoc = global.document;
  const origImg = global.Image;
  const kuvat = [];
  const luodutTekstuurit = [];
  const luodutMeshit = [];
  let kuvatOnnistuu = false;

  global.Image = function () {
    const im = this;
    this.crossOrigin = '';
    this.width = 400;
    this.height = 400;
    this.naturalWidth = 400;
    this.naturalHeight = 400;
    Object.defineProperty(this, 'src', {
      set(v) {
        im._src = v;
        kuvat.push(im);
        if (kuvatOnnistuu && typeof im.onload === 'function') im.onload();
        else if (!kuvatOnnistuu && typeof im.onerror === 'function') im.onerror();
      },
      get() { return im._src; },
    });
  };
  global.document = {
    body: { appendChild() {} },
    createElement: () => ({
      width: 0, height: 0, style: {}, setAttribute() {}, remove() {},
      getContext: () => ({
        clearRect() {}, fillRect() {}, strokeRect() {}, beginPath() {}, arc() {}, fill() {}, fillText() {},
      }),
    }),
  };

  try {
    const { T, stats } = luoMockThree();
    T.Texture = function (img) {
      const t = { img, magFilter: 0, needsUpdate: false, disposed: false, dispose() { this.disposed = true; stats.disposedTex++; } };
      luodutTekstuurit.push(t);
      return t;
    };
    const origMesh = T.Mesh;
    T.Mesh = function (g, m) {
      const mesh = new origMesh(g, m);
      mesh.scale = { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
      luodutMeshit.push(mesh);
      return mesh;
    };
    T.FrontSide = 0;

    // 1) Failure path -> falls back cleanly without throwing
    const ohjFail = p3d.luoPutki3dOhjain({ THREE: T });
    assert.equal(ohjFail.avaa({ omaLoc: { x: 0, y: 30, z: 8.5 }, leveys: 800, korkeus: 600, sade: 140 }), true);
    ohjFail.paivita({ omaLoc: { x: 0, y: 30, z: 8.5 }, nukkeKatsoo: true, kelloAika: 90 });
    assert.equal(kuvat.length, 17); // 16 doll + 1 tree
    assert.equal(luodutTekstuurit.length, 0); // none created from failed images
    ohjFail.sulje();
    ohjFail.pois();

    // 2) Loaded path -> all 10 doll textures + tree texture created & disposed on close, clock hides behind
    kuvat.length = 0;
    luodutTekstuurit.length = 0;
    luodutMeshit.length = 0;
    kuvatOnnistuu = true;
    const ohjOk = p3d.luoPutki3dOhjain({ THREE: T });
    assert.equal(ohjOk.avaa({ omaLoc: { x: 0, y: 30, z: 8.5 }, leveys: 800, korkeus: 600, sade: 140 }), true);
    ohjOk.paivita({ omaLoc: { x: 0, y: 30, z: 8.5 }, nukkeKatsoo: true, kelloAika: 42 });
    assert.equal(luodutTekstuurit.length, 17); // 16 doll + 1 tree shared textures

    // Clock mesh is visible from front (y=30 > 5) and hidden from behind (y=0 < 5)
    const kelloMesh = luodutMeshit.find((m) => Math.abs(m.position.y - 13.8) < 0.01 && Math.abs(m.position.x - 19.5) < 0.01);
    assert.ok(kelloMesh, 'clock mesh must exist at (19.5, 13.8, ~4.62)');
    assert.equal(kelloMesh.visible, true);
    const puu = luodutMeshit.find((m) => m.position.x === 19.5 && m.position.z === 4.5 && typeof m.visible === 'boolean');
    assert.equal(puu && puu.visible, true, 'tree is shown from the field side');
    ohjOk.paivita({ omaLoc: { x: 19, y: 0, z: 8.5 }, nukkeKatsoo: false, kelloAika: 41 });
    assert.equal(kelloMesh.visible, false);
    assert.equal(puu.visible && puu.material.opacity < 0.5, true, 'tree is see-through right behind it on the back wall');
    ohjOk.paivita({ omaLoc: { x: 29, y: 0, z: 8.5 }, nukkeKatsoo: false, kelloAika: 41 });
    assert.equal(puu.visible && puu.material.opacity, 1, 'tree is solid from further along the wall');

    ohjOk.sulje();
    assert.equal(luodutTekstuurit.every((t) => t.disposed), true, 'every preloaded texture must be disposed on sulje()');
    assert.ok(stats.disposedTex >= 13);
    ohjOk.pois();
  } finally {
    global.document = origDoc;
    global.Image = origImg;
  }
});

test('aiming past the back wall lifts the view so the timer is in the picture', () => {
  assert.equal(p3d.katseenKohde({ x: 20, y: 30 }).y, 0);
  assert.equal(p3d.katseenKohde({ x: 20, y: 0 }).y, 0);
  const cam = p3d.laskeKameranPaikka({ x: 0, y: 44, z: 8.5 });
  const kohde = p3d.katseenKohde(p3d.rajaaFokus(34, -30, p3d.rajatKameralle(cam)));
  const m = p3d.rakennaKameraMatriisit(cam, kohde, p3d.laskeFov(cam, kohde));
  const k = p3d.KELLO_OLETUS_SIJAINTI;
  const [x, y, z] = p3d.maailmaan(k.x, k.y, k.z);
  const q = p3d.projisoiPiste(x, y, z, m, VW, VH, R);
  assert.ok(Math.hypot(q.ndcX, q.ndcY) < 0.9, `timer at ${q.ndcX}, ${q.ndcY}`);
});

test('iso telkkari on muurin pinnassa samassa kohdassa kuin huonekuvassa', () => {
  const p = p3d.laskeTvPaikka({ x: 4, y: 27, z: 5.4, suunta: 90 });
  assert.ok(p.x > 1 && p.x < 1.3 && p.kulma > 1.5, JSON.stringify(p));
  const px = (x, y, z) => [(x - y) * 32, (x + y) * 16 - z * 32];
  const a = px(0.5, p.z - 0.5, p.y), b = px(4, 29, 5.4 + 0.5 + 138 / 64);
  assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6, a + ' | ' + b);
});
