'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const TV_POLKU = path.join(__dirname, '..', 'huoneet', '1369-tv.js');
const TV_KOODI = fs.readFileSync(TV_POLKU, 'utf8');
const tv = require(TV_POLKU);

function luoSelainMock(opts = {}) {
  const bodyChildren = [];
  const rafs = [];
  let rafId = 1;
  const createdImages = [];
  const drawCalls = [];

  const mockCtx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: '', textBaseline: '', globalAlpha: 1,
    fillRect() {}, clearRect() {}, beginPath() {}, rect() {}, arc() {}, moveTo() {}, lineTo() {}, stroke() {}, fill() {},
    drawImage(...args) { drawCalls.push(args); },
    measureText: (t) => ({ width: String(t).length * 8 }),
    fillText() {}, save() {}, restore() {}, setTransform() {}, translate() {},
    createPattern: () => null,
  };
  const makeEl = (tag) => {
    const children = [];
    const el = {
      tag, style: { cssText: '', display: '', transform: '' }, width: 0, height: 0, isConnected: true,
      attrs: {}, children,
      setAttribute(k, v) { this.attrs[k] = v; },
      getAttribute(k) { return this.attrs[k]; },
      appendChild(c) { c.parentNode = el; children.push(c); return c; },
      remove() {
        const i = bodyChildren.indexOf(el);
        if (i >= 0) bodyChildren.splice(i, 1);
      },
      getContext: () => mockCtx,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 1200, height: 900 }),
      onmousedown: () => {},
    };
    return el;
  };
  const doc = {
    hidden: Boolean(opts.hidden),
    body: { appendChild: (c) => { bodyChildren.push(c); return c; } },
    createElement: makeEl,
    querySelectorAll: () => [makeEl('canvas')],
  };
  const kalusteet = opts.kalusteet || [];
  const engine = {
    activeRoomId: 1369,
    getRoomObject: (rid, id) => kalusteet.find((o) => o && o.id === id) || null,
    getRoomObjects: (rid, cat) => (cat === 10 ? kalusteet : (opts.hahmot || [])),
    getRoomInstanceRenderingCanvas: () => ({ width: 1200, height: 900, scale: 1, _display: { x: 0, y: 0 } }),
    getRoomInstanceGeometry: opts.geo || (() => ({ scale: 64, getScreenPoint: (l) => ({ x: (l.x - l.y) * 16, y: (l.x + l.y) * 8 - (l.z || 0) * 16 }) })),
  };
  const win = {
    NitroDevTools: { roomEngine: engine },
    requestAnimationFrame: (fn) => { const id = rafId++; rafs.push({ id, fn }); return id; },
    cancelAnimationFrame: (id) => { const i = rafs.findIndex((r) => r.id === id); if (i >= 0) rafs.splice(i, 1); },
    Image: class { constructor() { this.onload = null; this.onerror = null; this.src = ''; createdImages.push(this); } },
  };
  win.window = win;

  const ctx = vm.createContext({
    window: win, document: doc, kupla: { roomId: () => 1369 },
    Image: win.Image, requestAnimationFrame: win.requestAnimationFrame, cancelAnimationFrame: win.cancelAnimationFrame,
    console, Date, Math, Map, Set, Number, String, Array, Object, Boolean, Uint8Array, Uint32Array,
  });
  vm.runInContext(TV_KOODI, ctx);
  return { win, doc, engine, bodyChildren, rafs, createdImages, drawCalls, kalusteet };
}

test('1. projektio: tunnettu huonepiste osuu kuvan sisään kaikilla kameroilla', () => {
  assert.strictEqual(tv.KAMERAT.length, 5);
  for (const k of tv.KAMERAT) {
    const [lx, ly, lz] = k.look;
    const p = tv.kuvaan(k, lx, ly, lz);
    assert.ok(p.w > 0, `${k.nimi}: w > 0`);
    assert.ok(Math.abs(p.x - k.w / 2) < 2, `${k.nimi}: look.x -> center (${p.x} vs ${k.w / 2})`);
    assert.ok(p.y > k.h * 0.3 && p.y < k.h * 0.6, `${k.nimi}: look.y in central band (${p.y} vs ${k.h})`);
    assert.ok(p.koko > 0, `${k.nimi}: koko > 0`);
  }
  const doll = tv.kuvaan(tv.KAMERAT[0], 19, 5, 3.15);
  assert.ok(doll.w > 0 && doll.x > 0 && doll.x < tv.KAMERAT[0].w && doll.y > 0 && doll.y < tv.KAMERAT[0].h, 'doll visible in a1');
});

test('2. tähtäimen korkeus vartaloon 0.5x / 1x / 2x -zoomilla', () => {
  const teeProj = (s) => (x, y, z) => ({
    x: (x - y) * 32 * s,
    y: (x + y) * 16 * s - z * 32 * s,
  });
  const target = { x: 18, y: 30, z: 0 };
  const odotetut = [0, 0.5, 1.4, 2.2, 2.8];
  const tulokset = [];
  for (const zoom of [0.5, 1, 2]) {
    const proj = teeProj(zoom);
    const rivi = [];
    for (const hTrue of odotetut) {
      const aimOnFloor = { x: target.x - hTrue, y: target.y - hTrue };
      const res = tv.laskeTahtaysKorkeus(aimOnFloor, target, proj);
      assert.ok(Math.abs(res.h - hTrue) < 1e-6, `zoom ${zoom} h=${hTrue}: got ${res.h}`);
      assert.ok(Math.abs(res.sivuttain) < 1e-6, `zoom ${zoom} sivuttain=${res.sivuttain}`);
      rivi.push(res.h);
    }
    tulokset.push(rivi);
  }
  for (let i = 0; i < odotetut.length; i++) {
    assert.ok(Math.abs(tulokset[0][i] - tulokset[1][i]) < 1e-9);
    assert.ok(Math.abs(tulokset[1][i] - tulokset[2][i]) < 1e-9);
  }
});

test('3. kameran valinta: live (laaja vs lähtö) ja kill cam (lähin parveke)', () => {
  assert.strictEqual(tv.valitseLiveKamera([]).nimi, 'a1');
  assert.strictEqual(tv.valitseLiveKamera([{ x: 18, y: 15 }]).nimi, 'a1');
  assert.strictEqual(tv.valitseLiveKamera([{ x: 12, y: 53 }, { x: 24, y: 54 }]).nimi, 'a2');
  assert.strictEqual(tv.valitseLiveKamera([{ x: 12, y: 53 }, { x: 20, y: 20 }]).nimi, 'a1');
  assert.strictEqual(tv.valitseKillCamKamera(10, 0).nimi, 'a3');
  assert.strictEqual(tv.valitseKillCamKamera(30, 0).nimi, 'a4');
  assert.strictEqual(tv.valitseKillCamKamera(0, 28).nimi, 'a5');
});

test('4. jono: ohilaukaus ei käynnistä, monta laukausta peräkkäin -> uusin voittaa, palaa liveen', () => {
  const j = tv.luoKillCamJono();
  assert.strictEqual(j.lisaa({ ampuja: 'pelaaja', ohi: true, kohdeNimi: 'X' }, 1000), false);
  assert.strictEqual(j.lisaa({ ampuja: 'npc', ohi: false, kohdeNimi: 'X' }, 1000), false);
  assert.strictEqual(j.hae(1000), null);

  assert.strictEqual(j.lisaa({ ampuja: 'pelaaja', kohdeNimi: 'A', ax: 10, ay: 0 }, 1000), true);
  assert.strictEqual(j.lisaa({ ampuja: 'pelaaja', kohdeNimi: 'B', ax: 20, ay: 0 }, 1500), true);
  assert.strictEqual(j.lisaa({ ampuja: 'pelaaja', kohdeNimi: 'C', ax: 30, ay: 0 }, 2000), true);
  assert.strictEqual(j.koko(), 2, 'active + latest only');
  assert.strictEqual(j.hae(2500).kohdeNimi, 'A');

  const c = j.hae(1000 + tv.KILL_CAM_KESTO_MS);
  assert.ok(c && c.kohdeNimi === 'C');
  assert.strictEqual(j.hae(1000 + tv.KILL_CAM_KESTO_MS * 2), null);
  assert.strictEqual(j.onAktiivinen(), false);
});

test('5. otosten järjestys laukauksen jälkeen: 3D-tähtäys -> laukaus -> isometrinen kaatunut lähikuva', () => {
  const v1 = tv.killCamVaihe(100);
  assert.strictEqual(v1.vaihe, 'aim');
  assert.strictEqual(v1.osunut, false);

  const v2 = tv.killCamVaihe(tv.KILL_CAM_KESTO_MS * (tv.KILL_CAM_AMPUMIS_OSUUS + 0.05));
  assert.strictEqual(v2.vaihe, 'shot');
  assert.strictEqual(v2.osunut, true);
  assert.ok(v2.ikaJalkeenMs > 0);

  const v3 = tv.killCamVaihe(tv.KILL_CAM_KESTO_MS * (tv.KILL_CAM_LEIKKAUS_OSUUS + 0.1));
  assert.strictEqual(v3.vaihe, 'down');
  assert.strictEqual(v3.osunut, true);
});

test('6. rajaus ja zoom pysyvät kamerakuvan sisällä', () => {
  const k = tv.KAMERAT[2];
  const r1 = tv.laskeRajaus(k, 0, 0, 2);
  assert.ok(r1.vasen >= 0 && r1.yla >= 0 && r1.vasen + r1.vw <= k.w && r1.yla + r1.vh <= k.h);
  const r2 = tv.laskeRajaus(k, k.w, k.h, 3);
  assert.ok(r2.vasen >= 0 && r2.yla >= 0 && r2.vasen + r2.vw <= k.w + 1e-6 && r2.yla + r2.vh <= k.h + 1e-6);
});

test('7. seurattavan valinta ja rauhallinen live-ohjaaja', () => {
  assert.strictEqual(tv.valitseSeurattava([]), null);
  assert.strictEqual(tv.valitseSeurattava([{ id: 1, x: 20, y: 20, makaa: true }]), null);

  // Leader (smallest y) wins when nobody moved recently
  const lead = tv.valitseSeurattava([
    { id: 1, x: 20, y: 40 },
    { id: 2, x: 18, y: 18 },
    { id: 3, x: 22, y: 30 },
  ]);
  assert.strictEqual(lead.id, 2);

  // Recently moved player takes priority over stationary leader
  const liike = new Map([[3, { liikeMs: 9500 }], [2, { liikeMs: 1000 }]]);
  const act = tv.valitseSeurattava([
    { id: 2, x: 18, y: 18 },
    { id: 3, x: 22, y: 30 },
  ], liike, 10000);
  assert.strictEqual(act.id, 3);

  // Director holds wide calmly before cutting to follow, then returns to wide
  const ohj = tv.luoLiveOhjaaja();
  const pelaajat = [{ id: 1, x: 18, y: 35 }, { id: 2, x: 20, y: 22 }];
  assert.strictEqual(ohj.valitse(pelaajat, 1000).tila, 'wide');
  assert.strictEqual(ohj.valitse(pelaajat, 1000 + 2000).tila, 'wide'); // no flicker before hold expires
  const follow = ohj.valitse(pelaajat, 1000 + tv.LIVE_LAAJA_KESTO_MS + 100);
  assert.strictEqual(follow.tila, 'follow');
  assert.strictEqual(follow.kohde.id, 2);
  const backWide = ohj.valitse(pelaajat, 1000 + tv.LIVE_LAAJA_KESTO_MS + tv.LIVE_SEURANTA_KESTO_MS + 200);
  assert.strictEqual(backWide.tila, 'wide');
  // Empty field always returns wide
  assert.strictEqual(ohj.valitse([], 20000).tila, 'wide');
});

test('8. kaksi näyttöä samasta kankaasta, yksin toimiminen, cine_screen tyypillä, piilossa ei piirtoa ja siivous', () => {
  // 8a. Hidden tab -> no draw, no image load
  const hiddenEnv = luoSelainMock({
    hidden: true,
    kalusteet: [{ id: 1034154, type: 'tv_flat', getLocation: () => ({ x: 43, y: 4, z: 2.7 }) }],
  });
  hiddenEnv.win.tv1369.paivita();
  assert.strictEqual(hiddenEnv.win.tv1369.tila.piirrot, 0);
  assert.strictEqual(hiddenEnv.createdImages.length, 0);
  hiddenEnv.win.tv1369.pois();

  // 8b. Both screens present and visible -> same master canvas copied to both slots
  const pieniTv = { id: 1034154, type: 'tv_flat', getLocation: () => ({ x: 10, y: 10, z: 2 }) };
  const isoTv = { id: 7777777, type: 'cine_screen', getDirection: () => ({ x: 0 }), getLocation: () => ({ x: 15, y: 12, z: 1 }) };
  const dualEnv = luoSelainMock({ kalusteet: [pieniTv, isoTv] });
  dualEnv.win.tv1369.paivita();
  assert.strictEqual(dualEnv.win.tv1369.tila.ruudut.pieni, true);
  assert.strictEqual(dualEnv.win.tv1369.tila.ruudut.iso, true);
  const kerros = dualEnv.bodyChildren[0];
  assert.strictEqual(kerros.children.length, 2, 'two screen canvases inside overlay');
  assert.strictEqual(kerros.children[0].style.display, '');
  assert.strictEqual(kerros.children[1].style.display, '');
  // Both canvases must have received the master canvas via drawImage
  assert.strictEqual(dualEnv.drawCalls.length, 2, 'same master canvas copied to both visible screens');
  assert.strictEqual(dualEnv.drawCalls[0][0], dualEnv.drawCalls[1][0], 'identical source canvas');
  dualEnv.win.tv1369.pois();
  assert.strictEqual(dualEnv.bodyChildren.length, 0);
  assert.strictEqual(dualEnv.rafs.length, 0);
  assert.strictEqual(dualEnv.win.tv1369, undefined);

  // 8c. Only big screen (cine_screen with arbitrary id) works alone
  const bigOnlyEnv = luoSelainMock({ kalusteet: [{ id: 888999, type: 'cine_screen', getDirection: () => ({ x: 0 }), getLocation: () => ({ x: 15, y: 12, z: 1 }) }] });
  bigOnlyEnv.win.tv1369.paivita();
  assert.strictEqual(bigOnlyEnv.win.tv1369.tila.ruudut.pieni, false);
  assert.strictEqual(bigOnlyEnv.win.tv1369.tila.ruudut.iso, true);
  assert.strictEqual(bigOnlyEnv.drawCalls.length, 1);
  bigOnlyEnv.win.tv1369.pois();

  // 8d. Neither visible (both off-screen) -> no draw, no image load
  const offEnv = luoSelainMock({
    kalusteet: [pieniTv, isoTv],
    geo: () => ({ scale: 64, getScreenPoint: () => ({ x: 99999, y: 99999 }) }),
  });
  offEnv.win.tv1369.paivita();
  assert.strictEqual(offEnv.win.tv1369.tila.ruudut.pieni, false);
  assert.strictEqual(offEnv.win.tv1369.tila.ruudut.iso, false);
  assert.strictEqual(offEnv.drawCalls.length, 0);
  assert.strictEqual(offEnv.createdImages.length, 0);
  offEnv.win.tv1369.pois();
});

test('9. kuvabudjetti: 1369-tv-*.webp yhteensä alle 1 MB', () => {
  const kuvatDir = path.join(__dirname, '..', 'kuvat');
  const tiedostot = fs.readdirSync(kuvatDir).filter((n) => /^1369-tv-.*\.webp$/.test(n));
  assert.ok(tiedostot.length >= 10, `odotettiin vähintään 10 kuvaa, löytyi ${tiedostot.length}`);
  const yhteensa = tiedostot.reduce((s, n) => s + fs.statSync(path.join(kuvatDir, n)).size, 0);
  assert.ok(yhteensa < 1024 * 1024, `kuvat liian isot: ${yhteensa} B >= 1 MB`);
});

test('10. kill camin kohde on neljäsosa kuvasta alussa ja puolet laukauksessa kaikista kameroista', () => {
  for (const k of tv.KAMERAT) {
    for (const [x, y] of [[10, 20], [20, 35], [15, 50]]) {
      const { koko } = tv.kuvaan(k, x, y, 1.45);
      if (!(koko > 0)) continue;
      const osuus = (t) => tv.KORKEUS * koko * tv.tappokuvanZoom(koko, t) / 345;
      assert.ok(Math.abs(osuus(0) - 0.26) < 1e-9);
      assert.ok(Math.abs(osuus(1) - 0.5) < 1e-9);
    }
  }
});
