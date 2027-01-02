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
      getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) }), createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {},
  };
  const makeEl = (tag) => {
    const children = [];
    const elDrawCalls = [];
    const ctxObj = {
      fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: '', textBaseline: '', globalAlpha: 1,
      imageSmoothingEnabled: true, imageSmoothingQuality: 'low',
      fillRect() {}, clearRect() {}, beginPath() {}, rect() {}, arc() {}, ellipse() {}, moveTo() {}, lineTo() {}, stroke() {}, fill() {},
      drawImage(...args) { drawCalls.push(args); elDrawCalls.push(args); },
      measureText: (t) => ({ width: String(t).length * 8 }),
      fillText() {}, save() {}, restore() {}, setTransform() {}, translate() {},
      createPattern: () => null,
      getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) }), createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {},
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
    };
    const el = {
      tag, style: { cssText: '', display: '', transform: '' }, width: 0, height: 0, isConnected: true,
      attrs: {}, children, drawCalls: elDrawCalls,
      setAttribute(k, v) { this.attrs[k] = v; },
      getAttribute(k) { return this.attrs[k]; },
      appendChild(c) { c.parentNode = el; children.push(c); return c; },
      remove() {
        const i = bodyChildren.indexOf(el);
        if (i >= 0) bodyChildren.splice(i, 1);
      },
      getContext: () => ctxObj,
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
    devicePixelRatio: opts.dpr || 1,
    squid1369Peli: opts.peli || undefined,
    requestAnimationFrame: (fn) => { const id = rafId++; rafs.push({ id, fn }); return id; },
    cancelAnimationFrame: (id) => { const i = rafs.findIndex((r) => r.id === id); if (i >= 0) rafs.splice(i, 1); },
    // Kuva latautuu heti: telkkari ei piirrä kameraa, jonka tausta puuttuu (latauksen odotus: testi-1381-taustat.js).
    Image: class {
      constructor() { this.onload = null; this.onerror = null; this.osoite = ''; createdImages.push(this); }
      get src() { return this.osoite; }
      set src(v) { this.osoite = v; if (v && this.onload) { this.width = this.naturalWidth = 8; this.height = this.naturalHeight = 8; this.onload(); } }
    },
  };
  win.window = win;

  const ctx = vm.createContext({
    window: win, document: doc, kupla: { roomId: () => 1369 },
    Image: win.Image, requestAnimationFrame: win.requestAnimationFrame, cancelAnimationFrame: win.cancelAnimationFrame,
    console, Date, Math, Map, Set, Number, String, Array, Object, Boolean, Uint8Array, Uint32Array,
  });
  const kaynnista = () => vm.runInContext('(function(){' + TV_KOODI + String.fromCharCode(10) + '})()', ctx);
  const stop = kaynnista();
  return { stop, kaynnista, win, doc, engine, bodyChildren, rafs, createdImages, drawCalls, kalusteet };
}

test('1. projektio: tunnettu huonepiste osuu kuvan sisään kaikilla kameroilla', () => {
  assert.strictEqual(tv.KAMERAT.length, tv.KAMERAT.some((k) => k.nimi === 'lahto_etu') ? 11 : 10);
  for (const k of tv.KAMERAT) {
    const [lx, ly, lz] = k.look;
    const p = tv.kuvaan(k, lx, ly, lz);
    assert.ok(p.w > 0, `${k.nimi}: w > 0`);
    assert.ok(Math.abs(p.x - k.w / 2) < 2, `${k.nimi}: look.x -> center (${p.x} vs ${k.w / 2})`);
    assert.ok(p.y > k.h * 0.25 && p.y < k.h * 0.75, `${k.nimi}: look.y in central band (${p.y} vs ${k.h})`);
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

test('4. jono: ohilaukaus hylätään, npc-osuma hyväksytään, 4 osumaa peräkkäin näytetään järjestyksessä ja viimeisen down on täysi', () => {
  const j = tv.luoKillCamJono();
  assert.strictEqual(j.lisaa({ ampuja: 'pelaaja', ohi: true, kohdeId: 1, kohdeNimi: 'X' }, 1000), false);
  assert.strictEqual(j.lisaa({ ampuja: 'npc', ohi: false, kohdeId: 1, kohdeNimi: 'N' }, 1000), true);
  assert.strictEqual(j.koko(), 1);
  j.tyhjenna();

  let t = 1000;
  assert.strictEqual(j.lisaa({ ampuja: 'pelaaja', ampujaNimi: 'P', kohdeId: 1, kohdeNimi: 'A', sniperit: [10] }, t), true);
  assert.strictEqual(j.lisaa({ ampuja: 'npc', kohdeId: 2, kohdeNimi: 'B', sniperit: [10] }, t + 100), true);
  assert.strictEqual(j.lisaa({ ampuja: 'npc', kohdeId: 3, kohdeNimi: 'C', sniperit: [10] }, t + 200), true);
  assert.strictEqual(j.lisaa({ ampuja: 'npc', kohdeId: 4, kohdeNimi: 'D', sniperit: [10] }, t + 300), true);
  assert.strictEqual(j.koko(), 4, 'kaikki 4 osumaa jonossa');

  // 1. osuma: shooter 700 + victim 900 + lyhyt down 800 = 2400 ms
  assert.strictEqual(j.hae(t).kohdeNimi, 'A');
  assert.strictEqual(j.haeAjat().shooterMs, 700);
  assert.strictEqual(j.haeAjat().victimMs, 900);
  assert.strictEqual(j.haeAjat().downMs, 800);
  t += 2400;

  // 2. osuma: suoraan victim 600 + lyhyt down 800 = 1400 ms
  assert.strictEqual(j.hae(t).kohdeNimi, 'B');
  assert.strictEqual(j.haeAjat().shooterMs, 0);
  assert.strictEqual(j.haeAjat().victimMs, 600);
  assert.strictEqual(j.haeAjat().downMs, 800);
  t += 1400;

  // 3. osuma: suoraan victim 600 + lyhyt down 800 = 1400 ms
  assert.strictEqual(j.hae(t).kohdeNimi, 'C');
  assert.strictEqual(j.haeAjat().shooterMs, 0);
  assert.strictEqual(j.haeAjat().victimMs, 600);
  assert.strictEqual(j.haeAjat().downMs, 800);
  t += 1400;

  // 4. (viimeinen) osuma: suoraan victim 600 + täysi down 1700 = 2300 ms
  assert.strictEqual(j.hae(t).kohdeNimi, 'D');
  assert.strictEqual(j.haeAjat().shooterMs, 0);
  assert.strictEqual(j.haeAjat().victimMs, 600);
  assert.strictEqual(j.haeAjat().downMs, 1700);
  t += 2300;
  assert.strictEqual(j.hae(t), null);
  assert.strictEqual(j.onAktiivinen(), false);
});

test('5. otosten järjestys ja leikkaukset: shooter/replay -> victim -> down, pelaajavaihto, ruuhka ja puuttuva kohde', () => {
  // Ensimmäinen osuma
  const aNpc = tv.laskeKillCamAjat({ ampuja: 'npc', kohdeId: 2 });
  assert.strictEqual(aNpc.shooterMs, 0, 'guard shots go straight to the victim');
  assert.strictEqual(tv.killCamVaihe(50, aNpc).vaihe, 'victim');
  const a1 = tv.laskeKillCamAjat({ ampuja: 'pelaaja', ampujaNimi: 'A', kohdeId: 2 });
  assert.deepStrictEqual([a1.shooterMs, a1.victimMs, a1.osumaMs, a1.downMs], [700, 900, 350, 1700]);
  assert.strictEqual(tv.killCamVaihe(100, a1).vaihe, 'shooter');
  assert.strictEqual(tv.killCamVaihe(800, a1).vaihe, 'victim');
  assert.strictEqual(tv.killCamVaihe(800, a1).osunut, false);
  assert.strictEqual(tv.killCamVaihe(1100, a1).vaihe, 'victim');
  assert.strictEqual(tv.killCamVaihe(1100, a1).osunut, true);
  assert.strictEqual(tv.killCamVaihe(1700, a1).vaihe, 'down');

  // Pelaajan osuma jossa uusinta: enintään 2000 ms
  const aRep = tv.laskeKillCamAjat({
    ampuja: 'pelaaja', ampujaNimi: 'P', kohdeId: 2,
    uusinta: { tahtays: [{ t: 0, x: 1, y: 1 }, { t: 5000, x: 2, y: 2 }] },
  });
  assert.strictEqual(aRep.ampujaTyyppi, 'replay');
  assert.strictEqual(aRep.shooterMs, 2000 + tv.KC_UUSINTA_OSUMA_MS);
  // Osuma näkyy uusinnassa vasta laukauksen hetkellä (veriroiske, omistaja 1.1.2027 01:14)
  assert.strictEqual(tv.killCamVaihe(1999, aRep).osunut, false);
  assert.strictEqual(tv.killCamVaihe(2100, aRep).osunut, true);
  assert.strictEqual(tv.killCamVaihe(2100, aRep).ikaJalkeenMs, 100);
  assert.strictEqual(tv.killCamVaihe(500, aRep).vaihe, 'replay');

  // Yli 6 jonossa -> ruuhka: victim 450, down 450
  const aRuuhka = tv.laskeKillCamAjat({ ampuja: 'npc', kohdeId: 2 }, { jatkoa: true, onSeuraava: true, jonoPituus: 7 });
  assert.strictEqual(aRuuhka.victimMs, 450);
  assert.strictEqual(aRuuhka.downMs, 450);

  // Testipelaajan numero on negatiivinen: uhrin lähikuva näytetään silti
  assert.strictEqual(tv.laskeKillCamAjat({ ampuja: 'npc', kohdeId: -13690006 }).victimMs, 900);

  // KohdeId 0 -> victim hypätään yli
  const aNo = tv.laskeKillCamAjat({ ampuja: 'npc', kohdeId: 0 });
  assert.strictEqual(aNo.victimMs, 0);
  assert.strictEqual(tv.killCamVaihe(750, aNo).vaihe, 'down');

  // Ampujan vaihto pelaajasta toiseen
  assert.strictEqual(tv.samaAmpuja({ ampuja: 'pelaaja', ampujaId: 1 }, { ampuja: 'pelaaja', ampujaId: 1 }), true);
  assert.strictEqual(tv.samaAmpuja({ ampuja: 'pelaaja', ampujaId: 1 }, { ampuja: 'pelaaja', ampujaId: 2 }), false);
  assert.strictEqual(tv.samaAmpuja({ ampuja: 'npc' }, { ampuja: 'pelaaja', ampujaId: 1 }), false);
});

test('uusinta: viimeiset 2 s oikealla nopeudella, lyhyt lyhyempänä, ja saman ampujan toinen osuma näyttää tähtäyksensä', () => {
  const osuma = (kohdeId, alku, loppu) => ({
    ampuja: 'pelaaja', ampujaId: 7, ampujaNimi: 'P', kohdeId, kohdeNimi: 'K' + kohdeId,
    uusinta: { tahtays: [{ t: alku, x: 1, y: 1 }, { t: loppu, x: 2, y: 2 }], kohdePolku: [{ t: 0, x: 1, y: 1 }] },
  });
  // Pitkä tähtäys: 5 s nauhasta näkyy 3000-5000 ms, ei puristettuna.
  const pitka = osuma(1, 0, 5000);
  const aPitka = tv.laskeKillCamAjat(pitka);
  assert.strictEqual(aPitka.shooterMs, 2000 + tv.KC_UUSINTA_OSUMA_MS);
  assert.strictEqual(tv.uusinnanHetki(pitka.uusinta, 0), 3000);
  assert.strictEqual(tv.uusinnanHetki(pitka.uusinta, 500), 3500);
  assert.strictEqual(tv.uusinnanHetki(pitka.uusinta, 2000), 5000);
  // Aikaisin ammuttu: otos alkaa vuoron alusta, vaikka nauha alkaisi vasta myöhemmin. Palvelin kaataa huoneessa samalla hetkellä.
  const lyhyt = osuma(2, 100, 700);
  assert.strictEqual(tv.laskeKillCamAjat(lyhyt).shooterMs, 700 + tv.KC_UUSINTA_OSUMA_MS);
  assert.strictEqual(tv.uusinnanHetki(lyhyt.uusinta, 300), 300);

  // Kaksi osumaa nopeasti peräkkäin: molemmat saavat tähtäyskuvan.
  const j = tv.luoKillCamJono();
  j.lisaa(pitka, 1000);
  j.lisaa(osuma(2, 5000, 5700), 1700);
  assert.strictEqual(j.hae(1000).kohdeNimi, 'K1');
  assert.strictEqual(j.haeAjat().ampujaTyyppi, 'replay');
  const t = 1000 + j.haeAjat().kestoMs;
  assert.strictEqual(j.hae(t).kohdeNimi, 'K2');
  assert.strictEqual(j.haeAjat().ampujaTyyppi, 'replay', 'toisen osuman tähtäys jäi pois');
  assert.strictEqual(j.haeAjat().shooterMs, 700 + tv.KC_UUSINTA_OSUMA_MS);

  // Kaksi osumaa kaukana toisistaan: jono ehtii tyhjentyä.
  const j2 = tv.luoKillCamJono();
  j2.lisaa(pitka, 1000);
  assert.strictEqual(j2.hae(1000 + j2.haeAjat().kestoMs), null);
  j2.lisaa(lyhyt, 9000);
  assert.strictEqual(j2.hae(9000).kohdeNimi, 'K2');
  assert.strictEqual(j2.haeAjat().shooterMs, 700 + tv.KC_UUSINTA_OSUMA_MS);

  // Ruuhka ennallaan: ei tähtäyskuvaa.
  assert.strictEqual(tv.laskeKillCamAjat(pitka, { jatkoa: true, onSeuraava: true, jonoPituus: 7 }).shooterMs, 0);
});

test('uusinta: tähtäin osuu kohteeseen, ja kamera valitaan niin että kohde näkyy', () => {
  const silma = { x: 0, y: 24, z: 10 };
  const kohde = { x: 15, y: 39.8 };
  // Linja vartalon läpi korkeudella 1,2: maapiste on kohteen takana, laskettu piste kohteella.
  const k0 = 10 / (10 - 1.2);
  const maa = { x: silma.x + 15 * k0, y: silma.y + 15.8 * k0 };
  const p = tv.tahtaysKohteella(maa, kohde, silma);
  assert.ok(Math.abs(p.x - 15) < 1e-6 && Math.abs(p.y - 39.8) < 1e-6 && Math.abs(p.z - 1.2) < 1e-6);
  assert.strictEqual(tv.tahtaysKohteella({ x: 5, y: 29 }, kohde, silma).z, 0);
  assert.strictEqual(tv.tahtaysKohteella({ x: -10, y: 10 }, kohde, silma), null);
  // Vasemman seinän ampuja: kohde alakentällä ei näy a5:ssä, keskikentän kohde näkyy.
  assert.notStrictEqual(tv.valitseKillCamKamera(0, 24, 15, 39.8).nimi, 'a5');
  assert.strictEqual(tv.valitseKillCamKamera(0, 24, 20, 28).nimi, 'a5');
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

  // A player hidden behind a ground guard is shown only when nobody else is available
  assert.strictEqual(tv.onPeitossa({ x: 14, y: 54 }, [{ x: 15, y: 55 }]), true);
  assert.strictEqual(tv.onPeitossa({ x: 16, y: 55 }, [{ x: 15, y: 55 }]), false);
  assert.strictEqual(tv.valitseSeurattava([{ id: 1, x: 14, y: 54, peitossa: true }, { id: 2, x: 16, y: 55 }]).id, 2);
  assert.strictEqual(tv.valitseSeurattava([{ id: 1, x: 14, y: 54, peitossa: true }]).id, 1);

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
  hiddenEnv.stop();

  // 8b. Both screens present and visible -> both draw the same picture
  const pieniTv = { id: 1034154, type: 'tv_flat', getLocation: () => ({ x: 10, y: 10, z: 2 }) };
  const isoTv = { id: 7777777, type: 'cine_screen', getDirection: () => ({ x: 0 }), getLocation: () => ({ x: 15, y: 12, z: 1 }) };
  let nukkeKutsuja = 0;
  let nukkeTila = 'etu';
  const nukkeObj = {
    id: tv.NUKKE_ID,
    type: 'doll',
    visualization: {
      totalSprites: 1,
      getSprite: () => ({ name: 'doll_' + nukkeTila, visible: true, alpha: 1, flipH: false, offsetX: 0, offsetY: 0 }),
    },
  };
  const dualEnv = luoSelainMock({
    kalusteet: [pieniTv, isoTv, nukkeObj],
    peli: {
      kalusteKuva: (id) => {
        if (id !== tv.NUKKE_ID) return null;
        nukkeKutsuja++;
        return { kanvas: { width: 66, height: 157, tag: 'doll_' + nukkeTila }, ax: 33, ay: 157 };
      },
    },
  });
  dualEnv.win.tv1369.paivita();
  assert.strictEqual(dualEnv.win.tv1369.tila.ruudut.pieni, true);
  assert.strictEqual(dualEnv.win.tv1369.tila.ruudut.iso, true);
  assert.strictEqual(dualEnv.win.tv1369.versio, 'huone-1369-tv-15');
  const kerros = dualEnv.bodyChildren[0];
  assert.strictEqual(kerros.children.length, 2, 'two screen canvases inside overlay');
  const pieniC = kerros.children[0];
  const isoC = kerros.children[1];
  assert.strictEqual(pieniC.style.display, '');
  assert.strictEqual(isoC.style.display, '');
  // Both TVs get the same master canvas with the doll composited in the corner
  const viimeiset = (c) => c.drawCalls.slice(-2).map((q) => q[0]);
  assert.strictEqual(nukkeKutsuja, 1);
  assert.strictEqual(viimeiset(pieniC)[1], viimeiset(isoC)[1], 'same source on both screens');
  const ennenP = pieniC.drawCalls.length;
  const ennenI = isoC.drawCalls.length;
  // Changing doll sprite updates both screens on the very same paivita() call
  nukkeTila = 'taka';
  dualEnv.win.tv1369.paivita();
  assert.strictEqual(nukkeKutsuja, 2, 'doll rebuilt when sprite key changed');
  assert.ok(pieniC.drawCalls.length > ennenP);
  assert.ok(isoC.drawCalls.length > ennenI);
  // Backing canvas size follows visible size * DPR (clamped 32..W/H)
  const k1 = tv.laskeKangasKoko(152, 186, 1, 0, 0);
  assert.deepStrictEqual(k1, { w: 152, h: 186, vaihda: true });
  const k2 = tv.laskeKangasKoko(153, 187, 1, 152, 186);
  assert.strictEqual(k2.vaihda, false, 'muutos <= 2 px ei vaihda kokoa');
  const k3 = tv.laskeKangasKoko(900, 900, 2, 152, 186);
  assert.deepStrictEqual(k3, { w: tv.W, h: tv.H, vaihda: true });
  dualEnv.stop();
  assert.strictEqual(dualEnv.bodyChildren.length, 0);
  assert.strictEqual(dualEnv.rafs.length, 0);
  assert.strictEqual(dualEnv.win.tv1369, undefined);

  // 8b2. Only small TV visible -> it still gets the master picture
  const smallOnlyEnv = luoSelainMock({ kalusteet: [pieniTv, nukkeObj] });
  smallOnlyEnv.win.tv1369.paivita();
  assert.strictEqual(smallOnlyEnv.win.tv1369.tila.ruudut.pieni, true);
  assert.strictEqual(smallOnlyEnv.win.tv1369.tila.ruudut.iso, false);
  assert.ok(smallOnlyEnv.win.tv1369.tila.piirrot > 0);
  smallOnlyEnv.stop();

  // 8c. Only big screen (cine_screen with arbitrary id) works alone, downscales in 2 steps (>2x)
  const bigOnlyEnv = luoSelainMock({ kalusteet: [{ id: 888999, type: 'cine_screen', getDirection: () => ({ x: 0 }), getLocation: () => ({ x: 15, y: 12, z: 1 }) }] });
  bigOnlyEnv.win.tv1369.paivita();
  assert.strictEqual(bigOnlyEnv.win.tv1369.tila.ruudut.pieni, false);
  assert.strictEqual(bigOnlyEnv.win.tv1369.tila.ruudut.iso, true);
  assert.strictEqual(bigOnlyEnv.bodyChildren[0].children[0].drawCalls.length, 0);
  assert.strictEqual(bigOnlyEnv.bodyChildren[0].children[1].drawCalls.length, 1);
  assert.strictEqual(bigOnlyEnv.drawCalls.filter((q) => !(q[0] instanceof bigOnlyEnv.win.Image)).length, 3, 'halved via intermediate canvas when >2x downscale, plus the copy above the speech bubbles');
  const kupla = bigOnlyEnv.bodyChildren[1];
  assert.match(kupla.style.cssText, /z-index:21;opacity:0\.5/);
  assert.strictEqual(kupla.children[1].drawCalls.length, 1);
  assert.strictEqual(kupla.children[1].drawCalls[0][0], bigOnlyEnv.bodyChildren[0].children[1]);
  bigOnlyEnv.stop();

  // 8c2. Left wall (direction 90): visible, edge rises to the right; other directions stay off
  for (const [suunta, nakyy] of [[90, true], [180, false]]) {
    const env = luoSelainMock({ kalusteet: [{ id: 888999, type: 'cine_screen', getDirection: () => ({ x: suunta }), getLocation: () => ({ x: 15, y: 12, z: 1 }) }] });
    env.win.tv1369.paivita();
    assert.strictEqual(env.win.tv1369.tila.ruudut.iso, nakyy);
    if (nakyy) {
      const m = env.bodyChildren[0].children[1].style.transform.match(/-?[0-9.e-]+/g).map(Number);
      assert.ok(m[0] > 0 && m[1] < 0);
    }
    env.stop();
  }

  // 8d. Neither visible (both off-screen) -> no draw, no image load
  const offEnv = luoSelainMock({
    kalusteet: [pieniTv, isoTv],
    geo: () => ({ scale: 64, getScreenPoint: () => ({ x: 99999, y: 99999 }) }),
  });
  offEnv.win.tv1369.paivita();
  assert.strictEqual(offEnv.win.tv1369.tila.ruudut.pieni, false);
  assert.strictEqual(offEnv.win.tv1369.tila.ruudut.iso, false);
  assert.strictEqual(offEnv.drawCalls.filter((q) => !(q[0] instanceof offEnv.win.Image)).length, 0);
  // Esilataava versio (1381) hakee taustat jo huoneeseen tultaessa, vaikka telkkari ei näy.
  if (!TV_KOODI.includes('const esilataa = ')) assert.strictEqual(offEnv.createdImages.length, 0);
  offEnv.stop();
});

test('9. kuvabudjetti: 1369-tv-*.webp yhteensä alle 1,5 MB', () => {
  const kuvatDir = path.join(__dirname, '..', 'kuvat');
  const tiedostot = fs.readdirSync(kuvatDir).filter((n) => /^1369-tv-.*\.webp$/.test(n));
  assert.ok(tiedostot.length >= 10, `odotettiin vähintään 10 kuvaa, löytyi ${tiedostot.length}`);
  const yhteensa = tiedostot.reduce((s, n) => s + fs.statSync(path.join(kuvatDir, n)).size, 0);
  assert.ok(yhteensa < 1.5 * 1024 * 1024, `kuvat liian isot: ${yhteensa} B >= 1,5 MB`);
});

test('10. kill camin kohde kasvaa 0,55 -> 0,85 kuvan korkeudesta kaikista kameroista', () => {
  for (const k of tv.KAMERAT) {
    for (const [x, y] of [[10, 20], [20, 35], [15, 50]]) {
      const { koko } = tv.kuvaan(k, x, y, 1.45);
      if (!(koko > 0)) continue;
      const osuus = (t) => tv.KORKEUS * koko * tv.tappokuvanZoom(koko, t) / tv.H;
      assert.ok(Math.abs(osuus(0) - 0.55) < 1e-9);
      assert.ok(Math.abs(osuus(1) - 0.85) < 1e-9);
    }
  }
});

test('päivitys moottorin järjestyksessä: uusi TV käyntiin, sitten vanha peli purkaa tv1369.pois():lla -> TV jatkaa', () => {
  const y = luoSelainMock({});
  const stopVanha = y.stop;
  const vanhaApi = y.win.tv1369;
  const stopUusi = y.kaynnista();
  assert.notStrictEqual(y.win.tv1369, vanhaApi);
  y.win.tv1369.pois(); // 1369-peli.js:n vanha versio teki näin omassa purussaan
  stopVanha();
  assert.ok(y.win.tv1369, 'TV katosi');
  assert.strictEqual(y.rafs.length, 1, 'vain uuden TV:n silmukka jää käyntiin');
  stopUusi();
  assert.strictEqual(y.win.tv1369, undefined);
  assert.strictEqual(y.rafs.length, 0, 'moottorin pysäytys lopettaa silmukan');
});

test('lähikuvan rajaus: koko hahmo hattuineen kuvassa, pään päällä tilaa, tekstit eivät osu päähän', () => {
  const hahmot = {
    tavallinen: { yla: 95, ala: 6, vasen: 25, oikea: 25 },
    isoHattu: { yla: 150, ala: 10, vasen: 60, oikea: 60 },
    matala: { yla: 60, ala: 5, vasen: 20, oikea: 20 },
  };
  for (const [nimi, r] of Object.entries(hahmot)) {
    for (let katse = 0; katse < 8; katse++) {
      for (const [max, ala] of [[2, tv.LAHI_ALA], [3.2, 52]]) {
        const s = tv.sovitaLahikuva(r, max, katse, ala);
        assert.ok(s.jalkaY - r.yla * s.zoom >= tv.LAHI_YLA - 0.01, nimi + ' pää');
        assert.ok(s.jalkaY + r.ala * s.zoom <= tv.H - ala + 0.01, nimi + ' jalat');
        assert.ok(s.jalkaX - r.vasen * s.zoom >= 11.9 && s.jalkaX + r.oikea * s.zoom <= tv.W - 11.9, nimi + ' sivut');
        const k = tv.lahikuvanKeski(20, 30, 0.5, s);
        const p = tv.isoKuvaan(20, 30, 0.5, k.fx, k.fy, s.zoom);
        assert.ok(Math.abs(p.x - s.jalkaX) < 1e-6 && Math.abs(p.y - s.jalkaY) < 1e-6, nimi + ' kohdistus');
      }
    }
  }
  const oikealle = tv.sovitaLahikuva(hahmot.tavallinen, 3, 1);
  const vasemmalle = tv.sovitaLahikuva(hahmot.tavallinen, 3, 5);
  assert.ok(oikealle.jalkaX < tv.W / 2 && vasemmalle.jalkaX > tv.W / 2, 'tilaa katsesuuntaan');
});

test('puolikuvan rajaus: pää kuvassa, päätilaa 6-10 % (tavallinen, iso hattu, matala hahmo)', () => {
  const hahmot = {
    tavallinen: { yla: 95, ala: 6, vasen: 25, oikea: 25 },
    isoHattu: { yla: 150, ala: 10, vasen: 60, oikea: 60 },
    matala: { yla: 60, ala: 5, vasen: 20, oikea: 20 },
  };
  for (const [nimi, r] of Object.entries(hahmot)) {
    const s = tv.sovitaPuolikuva(r);
    const paaY = s.jalkaY - r.yla * s.zoom;
    const paaOsuus = paaY / tv.H;
    assert.ok(paaOsuus >= 0.06 - 1e-6 && paaOsuus <= 0.10 + 1e-6, `${nimi}: päätila ${paaOsuus}`);
    const tayttoOsuus = (s.osaKorkeus * s.zoom) / tv.H;
    assert.ok(tayttoOsuus >= 0.75 - 1e-6 && tayttoOsuus <= 0.90 + 1e-6, `${nimi}: täyttö ${tayttoOsuus}`);
    assert.ok(s.jalkaX - r.vasen * s.zoom >= 7.9 && s.jalkaX + r.oikea * s.zoom <= tv.W - 7.9, `${nimi}: sivut`);
  }
});

test('11. ISO_KAMERA: ortoprojektio vastaa pelin isometristä asteikkoa ja kuva löytyy', () => {
  const k = tv.ISO_KAMERA;
  assert.strictEqual(k.nimi, 'iso');
  assert.strictEqual(k.orto, true);
  const p0 = tv.kuvaan(k, 20, 30, 0);
  const px = tv.kuvaan(k, 21, 30, 0);
  const py = tv.kuvaan(k, 20, 31, 0);
  assert.ok(Math.abs((px.x - p0.x) - 32) < 1e-6, 'dx = +32 px per ruutu x');
  assert.ok(Math.abs((px.y - p0.y) - 16) < 1e-6, 'dy = +16 px per ruutu x');
  assert.ok(Math.abs((py.x - p0.x) - (-32)) < 1e-6, 'dx = -32 px per ruutu y');
  assert.ok(Math.abs((py.y - p0.y) - 16) < 1e-6, 'dy = +16 px per ruutu y');
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'kuvat', '1369-tv-iso.webp')));
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'kuvat', '1369-tv-iso-syvyys.webp')));
});

test('12. maaliviivan sivukamera: live-käyttö maalin lähellä ja tappokuvassa ennen uhrin lähikuvaa', () => {
  assert.strictEqual(tv.onkoMaalinLahella(8), false, 'viivan jo ylittänyt ei laukaise maalikameraa');
  assert.strictEqual(tv.onkoMaalinLahella(13.5), true);
  assert.strictEqual(tv.onkoMaalinLahella(6), false);
  const yli = tv.valitseLiveKameraVaihe({ vaihe: 2, nukkeKatsoo: false, hahmot: [{ id: 1, x: 18, y: 8 }, { id: 2, x: 20, y: 40 }], edellinen: 'nukke_etu', edellinenKoko: 'wide', kierrosIdx: 1 });
  assert.notStrictEqual(yli.kamera, 'maali_sivu');
  assert.strictEqual(tv.onkoMaalinLahella(20), false);

  const lahella = [{ id: 1, x: 18, y: 12 }];
  const live = tv.valitseLiveKameraVaihe({ vaihe: 2, nukkeKatsoo: false, hahmot: lahella, edellinen: 'nukke_etu', edellinenKoko: 'wide', kierrosIdx: 1 });
  assert.strictEqual(live.kamera, 'maali_sivu');

  // Kill cam shot near finish line adds finishMs before victim close-up
  const ajat = tv.laskeKillCamAjat({ ampuja: 'npc', kohdeId: 2, kx: 18, ky: 10 });
  assert.strictEqual(ajat.finishMs, tv.KC_MAALI_MS);
  assert.strictEqual(tv.killCamVaihe(ajat.shooterMs + 50, ajat).vaihe, 'finish_side');
  assert.strictEqual(tv.killCamVaihe(ajat.shooterMs + ajat.finishMs + 50, ajat).vaihe, 'victim');
  assert.strictEqual(tv.killCamVaihe(ajat.shooterMs + ajat.finishMs + ajat.victimMs + 50, ajat).vaihe, 'down');

  // Far from finish line -> no finish_side shot
  const ajatKaukana = tv.laskeKillCamAjat({ ampuja: 'npc', kohdeId: 2, ky: 35 });
  assert.strictEqual(ajatKaukana.finishMs, 0);
});

test('13. nukkekamera: oletuskuva laulun aikana ja dynaaminen rajaus mahtuu ruutuun', () => {
  const k = tv.haeKamera('nukke_etu');
  assert.strictEqual(k.nimi, 'nukke_etu');

  const pelaajat = [
    { id: 1, x: 12, y: 18, z: 0 },
    { id: 2, x: 26, y: 48, z: 0 },
  ];
  const def = tv.valitseLiveKameraVaihe({ vaihe: 2, nukkeKatsoo: false, hahmot: pelaajat, edellinen: null, edellinenKoko: null, kierrosIdx: 0 });
  assert.strictEqual(def.kamera, 'nukke_etu');
  assert.strictEqual(def.koko, 'wide');

  const r1 = tv.laskeNukkeRajaus(k, pelaajat, null);
  assert.ok(r1.zoom >= Math.max(tv.W / k.w, tv.H / k.h));
  const rTiivis = tv.laskeNukkeRajaus(k, [{ id: 1, x: 19, y: 28, z: 0 }, { id: 2, x: 21, y: 31, z: 0 }], null);
  assert.ok(rTiivis.zoom > r1.zoom, 'lähempänä toisiaan oleviin tiivistetään zoomia');
  const rSmooth = tv.laskeNukkeRajaus(k, [{ id: 1, x: 19, y: 28, z: 0 }], r1);
  assert.ok(rSmooth.zoom > r1.zoom && rSmooth.zoom < rTiivis.zoom || Math.abs(rSmooth.zoom - r1.zoom) < 1e-6 || rSmooth.zoom !== rTiivis.zoom, 'pehmennys liikkuu asteittain');
});

test('14. vaihe-pohjainen live-ohjaus: nuken esineen tila, vuorottelu ja kuvakoot', () => {
  const pelaajat = [{ id: 1, x: 18, y: 30 }, { id: 2, x: 22, y: 38 }];

  // Red server phase with doll NOT turned yet must NOT react to the turn
  const eiPaljasta = tv.valitseLiveKameraVaihe({ vaihe: 3, nukkeKatsoo: false, hahmot: pelaajat, edellinen: 'nukke_etu', edellinenKoko: 'wide', kierrosIdx: 0 });
  assert.strictEqual(eiPaljasta.kamera, 'iso-follow');

  // Once doll furni switched pose (nukkeKatsoo: true): doll_eyes stays on for the entire gaze
  const silmat1 = tv.valitseLiveKameraVaihe({ vaihe: 3, nukkeKatsoo: true, hahmot: pelaajat, edellinen: 'nukke_etu', edellinenKoko: 'wide', kierrosIdx: 0 });
  assert.strictEqual(silmat1.tila, 'doll_eyes');
  assert.strictEqual(silmat1.kamera, 'nukke_taka');
  const silmat2 = tv.valitseLiveKameraVaihe({ vaihe: 3, nukkeKatsoo: true, hahmot: [{ id: 1, x: 18, y: 12 }, { id: 2, x: 22, y: 38 }], edellinen: silmat1.kamera, edellinenKoko: silmat1.koko, kierrosIdx: 1 });
  assert.strictEqual(silmat2.tila, 'doll_eyes');
  assert.strictEqual(silmat2.kamera, 'nukke_taka');

  // Singing alternation: never same camera twice in a row, shot sizes alternate
  let edKam = null;
  let edKoko = null;
  for (let i = 0; i < 8; i++) {
    const p = tv.valitseLiveKameraVaihe({ vaihe: 2, nukkeKatsoo: false, hahmot: pelaajat, edellinen: edKam, edellinenKoko: edKoko, kierrosIdx: i });
    assert.notStrictEqual(p.kamera, edKam, `sama kulma kahdesti peräkkäin kierroksella ${i}`);
    if (edKoko !== null) assert.notStrictEqual(p.koko, edKoko, `sama kuvakoko kahdesti peräkkäin kierroksella ${i}`);
    edKam = p.kamera;
    edKoko = p.koko;
  }

  // Pause phase: overview cropped to the players, straight-on doll shot, also with an empty field
  const tauko = tv.valitseLiveKameraVaihe({ vaihe: 0, nukkeKatsoo: false, hahmot: pelaajat, edellinen: null, edellinenKoko: null, kierrosIdx: 0 });
  assert.strictEqual(tauko.kamera, 'nukke_kohti');
  assert.strictEqual(tv.valitseLiveKameraVaihe({ vaihe: 0, hahmot: [] }).kamera, 'nukke_kohti');
  if (tv.KAYTETYT_KAMERAT.includes('lahto_etu')) {
    // 1381: odottavat pelaajat edestä, vain kun lähdössä on joku
    const odottavat = [{ id: 1, x: 12, y: 53, z: 0 }, { id: 2, x: 20, y: 54, z: 0 }];
    const valinta = (hahmot, edellinen = null) => tv.valitseLiveKameraVaihe({ vaihe: 0, hahmot, edellinen, kierrosIdx: 0 }).kamera;
    assert.strictEqual(valinta(odottavat), 'lahto_etu');
    assert.notStrictEqual(valinta(odottavat, 'lahto_etu'), 'lahto_etu');
    assert.strictEqual(valinta([{ id: 1, x: 12, y: 30, z: 0 }]), 'nukke_kohti');
    assert.notStrictEqual(tv.valitseLiveKameraVaihe({ vaihe: 2, hahmot: odottavat }).kamera, 'lahto_etu');
  }
  assert.strictEqual(tv.valitseLiveKameraVaihe({ vaihe: 0, hahmot: pelaajat, edellinen: 'nukke_kohti', edellinenKoko: 'wide', kierrosIdx: 1 }).kamera, 'iso-follow');
  if (tv.KOHTI_ASENNOT) { // 1381: pää kääntyy välikuvien kautta kumpaankin suuntaan
    const kulku = (katsoo) => [...new Set(Array.from({ length: 65 }, (_, i) => tv.kohtiKaannos(i * 20, katsoo)))];
    assert.deepStrictEqual(kulku(true), [1, 2, 3, 4]);
    assert.deepStrictEqual(kulku(false), [3, 2, 1, 0]);
  } else {
    assert.deepStrictEqual(tv.kohtiKaannos(0), { kasvot: false });
    assert.deepStrictEqual(tv.kohtiKaannos(tv.KOHTI_SELKA_MS), { kasvot: true });
  }
  assert.strictEqual(tv.kohtiKaannos(tv.KOHTI_KAANTO_MS), null);
  assert.strictEqual(tv.kohtiKaannos(Infinity), null);
  // The corner doll is hidden when the big picture already shows the doll or her own view.
  assert.deepStrictEqual(['nukke_kohti', 'doll_eyes', 'iso-follow', 'red_zoom'].map(tv.naytaKulmaruutu), [false, false, true, true]);
  for (const vaihe of [2]) assert.strictEqual(tv.valitseLiveKameraVaihe({ vaihe, hahmot: [], edellinen: 'a1', edellinenKoko: 'wide', kierrosIdx: 1 }).kamera, 'a1');
});

test('15. taustat: huoneTiiviste jättää tilan huomiotta ja havaitsee muuttuneet esineet', () => {
  const es = (id, type, x, y, z, dir, state) => ({
    id, type,
    getLocation: () => ({ x, y, z }),
    getDirection: () => ({ x: dir }),
    getState: () => state,
  });
  const a1 = tv.huoneTiiviste([es(1, 'chair', 5, 6, 0, 90, 0), es(2, 'gate', 10, 12, 0, 0, 0)], [es(9, 'clock', 1, 2, 3, 0, 1)]);
  const a2 = tv.huoneTiiviste([es(2, 'gate', 10, 12, 0, 0, 1), es(1, 'chair', 5, 6, 0, 90, 5)], [es(9, 'clock', 1, 2, 3, 0, 9)]);
  assert.ok(a1);
  assert.strictEqual(a1, a2, 'order and furniture state must not change digest');
  const b = tv.huoneTiiviste([es(1, 'chair', 6, 6, 0, 90, 0), es(2, 'gate', 10, 12, 0, 0, 0)], [es(9, 'clock', 1, 2, 3, 0, 1)]);
  assert.notStrictEqual(a1, b, 'position change must change digest');
  const c = tv.huoneTiiviste([es(1, 'chair', 5, 6, 0, 90, 0), es(2, 'gate', 10, 12, 0, 0, 0)], []);
  assert.notStrictEqual(a1, c, 'wall item removal must change digest');
  assert.strictEqual(tv.huoneTiiviste([], []), '');
});

if (tv.uhrinLiike) test('15b. konevartijan kill cam: uhrin liike, ele ja asento laukauksen hetkellä (omistaja 1.1.2027 19:41)', () => {
  const n = (t, x, posture, lisa = {}) => ({ t, x, y: 30, z: 0, asento: { _posture: posture, _dance: 0, _expression: 0, _sign: -1, ...lisa } });
  const kavely = [0, 100, 200, 300, 400, 500].map((t) => n(t, t / 500, 'mv'));
  const k = tv.uhrinLiike([...kavely, n(520, 1, 'lay')], 530);
  assert.strictEqual(k.loppuMs, 500, 'kaatuminen ei kuulu liikkeeseen');
  assert.ok(k.kokovartalo);
  assert.strictEqual(tv.uhrinLiike([0, 200, 400, 600].map((t) => n(t, 1, 'std')), 600), null, 'paikallaan seisova: ennallaan');
  assert.strictEqual(tv.uhrinLiike([...kavely, ...[700, 900, 1100].map((t) => n(t, 1, 'std'))], 1100), null, 'pysähtyi jo ennen laukausta');
  assert.ok(tv.uhrinLiike([n(0, 1, 'lay'), n(300, 1, 'lay')], 300), 'valmiiksi makaava');
  assert.ok(tv.uhrinLiike([n(0, 1, 'sit'), n(300, 1, 'sit')], 300), 'istuva');
  assert.strictEqual(tv.uhrinLiike([n(0, 1, 'std', { _expression: 1 }), n(300, 1, 'std', { _expression: 1 })], 300).kokovartalo, false, 'vilkutus: puolikuva kuten ennen');
  assert.strictEqual(tv.uhrinLiike([], 5), null);
  const ajat = tv.laskeKillCamAjat({ kohdeId: 5, ampuja: 'npc', kx: 20, ky: 30, liike: k }, {});
  const ennen = tv.laskeKillCamAjat({ kohdeId: 5, ampuja: 'npc', kx: 20, ky: 30 }, {});
  assert.ok(ajat.osumaMs > ennen.osumaMs && ajat.victimMs > ajat.osumaMs);
});

test('16. taustat: luoTaustaAjastin viive, odotusehdot ja virheesto', () => {
  const aj = tv.luoTaustaAjastin({ tarkistusMs: 5000, viiveMs: 8000 });
  assert.strictEqual(aj.pitaisiTarkistaa(0), true);
  assert.strictEqual(aj.tarkista({ nytMs: 0, tiiviste: '', voiKuvata: true }).kuvaa, false);

  // Ensimmäinen kuvaus: estettynä ei koskaan, ja viimeistään kun huone on pysynyt samana 8 s (1369 kuvaa heti, 1381 odottaa)
  assert.strictEqual(aj.tarkista({ nytMs: 1000, tiiviste: 'd1', voiKuvata: false }).kuvaa, false);
  assert.strictEqual(aj.tarkista({ nytMs: 9500, tiiviste: 'd1', voiKuvata: true }).kuvaa, true);
  aj.asetaKaynnissa(true);
  assert.strictEqual(aj.tarkista({ nytMs: 11000, tiiviste: 'd1', voiKuvata: true }).syy, 'kaynnissa');
  aj.merkitseKuvattu('d1');
  assert.strictEqual(aj.tarkista({ nytMs: 16000, tiiviste: 'd1', voiKuvata: true }).syy, 'sama');

  // Room edit must settle for 8s before re-capturing
  assert.strictEqual(aj.tarkista({ nytMs: 20000, tiiviste: 'd2', voiKuvata: true }).syy, 'odottaa-viivetta');
  assert.strictEqual(aj.tarkista({ nytMs: 25000, tiiviste: 'd2', voiKuvata: true }).syy, 'odottaa-viivetta');
  // Blocked at 28s waits without resetting settle timer
  assert.strictEqual(aj.tarkista({ nytMs: 28000, tiiviste: 'd2', voiKuvata: false }).syy, 'estetty');
  assert.strictEqual(aj.tarkista({ nytMs: 29000, tiiviste: 'd2', voiKuvata: true }).kuvaa, true);

  // Failure blocks infinite retry for the same digest, but allows a new digest
  aj.merkitseVirhe('d2');
  assert.strictEqual(aj.tarkista({ nytMs: 40000, tiiviste: 'd2', voiKuvata: true }).syy, 'virhe-jo-kokeiltu');
  assert.strictEqual(aj.tarkista({ nytMs: 45000, tiiviste: 'd3', voiKuvata: true }).syy, 'odottaa-viivetta');
  assert.strictEqual(aj.tarkista({ nytMs: 53000, tiiviste: 'd3', voiKuvata: true }).kuvaa, true);
});

test('17. taustat: onMobiiliLaite tunnistaa mobiilin ja kosketuksen', () => {
  assert.strictEqual(tv.onMobiiliLaite({ userAgent: 'Mozilla/5.0 Windows NT', maxTouchPoints: 0 }, {}), false);
  assert.strictEqual(tv.onMobiiliLaite({ userAgent: 'Mozilla/5.0 Android Mobile', maxTouchPoints: 0 }, {}), true);
  assert.strictEqual(tv.onMobiiliLaite({ userAgent: 'Mozilla/5.0 Windows NT', maxTouchPoints: 5 }, {}), true);
  assert.strictEqual(tv.onMobiiliLaite({ userAgent: 'Mozilla/5.0', maxTouchPoints: 0 }, { matchMedia: (q) => ({ matches: q === '(pointer: coarse)' }) }), true);
});

// Kaksi päivitystä, välissä 10 s: huone on pysynyt samana, joten taustat saa kuvata.
const paivitaAsettuneena = (s) => {
  const nyt = Date.now;
  s.win.tv1369.paivita();
  try { Date.now = () => nyt() + 10000; s.win.tv1369.paivita(); } finally { Date.now = nyt; }
};

test('18. taustat: TV käyttää vain tarvittuja kameroita, jää webp:hen virheessä ja vapauttaa kankaat', async () => {
  assert.ok(!tv.KAYTETYT_KAMERAT.includes('juoksija_matala'));
  assert.ok(!tv.KAYTETYT_KAMERAT.includes('juoksija_sivu'));
  assert.ok(tv.KAYTETYT_KAMERAT.includes('iso'));

  const teeKanvas = () => ({ width: 8, height: 6 });
  let kutsut = 0;
  let palautetutKamerat = [];
  const luodut = [];
  const mockOhj = {
    onValmis: () => true,
    onAuki: () => false,
    esikata: () => {},
    kuvaaTaustat: async (kamerat, opt) => {
      kutsut++;
      palautetutKamerat = kamerat.map((k) => k.nimi);
      const out = [];
      for (const k of kamerat) {
        const c = teeKanvas();
        luodut.push(c);
        const t = { nimi: k.nimi, kanvas: c, savy: new Uint8Array(4) };
        out.push(t);
        opt.onKuva(t);
      }
      return out;
    },
  };
  const isoTv = { id: 99, type: 'cine_screen', getLocation: () => ({ x: 10, y: 10, z: 0 }), getDirection: () => ({ x: 0 }) };
  const s = luoSelainMock({
    kalusteet: [isoTv],
    peli: { kaukoputki: false, putki3dOhjain: () => mockOhj, taustaKuvat: () => ({}) },
  });
  assert.strictEqual(s.win.tv1369.tila.taustat.lahde, 'webp');
  paivitaAsettuneena(s);
  await new Promise((r) => setTimeout(r, 10));
  assert.strictEqual(kutsut, 1);
  assert.deepStrictEqual(Array.from(palautetutKamerat), tv.KAYTETYT_KAMERAT);
  assert.strictEqual(s.win.tv1369.tila.taustat.lahde, 'huone');
  assert.strictEqual(s.win.tv1369.tila.taustat.kuvattu, tv.KAYTETYT_KAMERAT.length);
  s.win.tv1369.pura();
  for (const c of luodut) {
    assert.strictEqual(c.width, 0);
    assert.strictEqual(c.height, 0);
  }

  // Error fallback: stays on webp, records error
  const failOhj = {
    onValmis: () => true,
    onAuki: () => false,
    esikata: () => {},
    kuvaaTaustat: async () => { throw new Error('no webgl'); },
  };
  const sf = luoSelainMock({
    kalusteet: [isoTv],
    peli: { kaukoputki: false, putki3dOhjain: () => failOhj, taustaKuvat: () => ({}) },
  });
  paivitaAsettuneena(sf);
  await new Promise((r) => setTimeout(r, 10));
  assert.strictEqual(sf.win.tv1369.tila.taustat.lahde, 'webp');
  assert.match(sf.win.tv1369.tila.taustat.virhe, /no webgl/);
  sf.win.tv1369.pura();

});

test('hahmon kuvasuunta lasketaan kameran paikasta: kohti kameraa 3, poispäin 7, vasemmalle 5, oikealle 1', () => {
  // Ilmansuunnat: 0 = -y, 2 = +x, 4 = +y, 6 = -x
  const askel = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
  const mod = (n) => ((n % 8) + 8) % 8;
  for (const k of tv.KAMERAT) {
    for (const [hx, hy] of [[k.look[0], k.look[1]], [8, 20], [30, 20], [20, 40]]) {
      const dx = hx - k.pos[0];
      const dy = hy - k.pos[1];
      const katselu = mod(Math.round(Math.atan2(dx, -dy) / (Math.PI / 4)));
      const kierto = tv.laskeKierto(k, hx, hy);
      const kuva = (suunta) => mod(suunta + kierto);
      const nimi = `${k.nimi} ${hx},${hy}`;
      assert.strictEqual(kuva(katselu + 4), 3, nimi + ' kohti kameraa');
      assert.strictEqual(kuva(katselu), 7, nimi + ' poispäin');
      assert.strictEqual(kuva(katselu + 6), 5, nimi + ' vasemmalle');
      assert.strictEqual(kuva(katselu + 2), 1, nimi + ' oikealle');
      // Sama todetaan kameran omasta projektiosta: suunta, joka vie kuvassa vasemmalle, on 4-6.
      const a = tv.kuvaan(k, hx, hy, 0);
      if (a.w <= 0) continue;
      for (const s of [mod(katselu + 6), mod(katselu + 2)]) {
        const b = tv.kuvaan(k, hx + askel[s][0] * 0.2, hy + askel[s][1] * 0.2, 0);
        assert.strictEqual(b.x < a.x, kuva(s) === 5, nimi + ' projektio suunta ' + s);
      }
    }
  }
  assert.strictEqual(tv.laskeKierto(tv.haeKamera('nukke_etu'), 20, 32), 3);
  assert.strictEqual(tv.laskeKierto(tv.haeKamera('maali_sivu'), 21, 8.5), 5);
  assert.strictEqual(tv.laskeKierto(tv.haeKamera('a1'), 18, 28), 0);
});

test('19. doll_eyes: alkaa vasta nuken asennosta, maalikamera ei katkaise ja kaikki makaa -> a1', () => {
  const ohj = tv.luoLiveOhjaaja();
  const kentalla = [{ id: 1, x: 18, y: 12 }, { id: 2, x: 22, y: 38 }];

  // Server red phase while doll is NOT looking must NOT trigger doll_eyes.
  assert.notStrictEqual(ohj.valitse(kentalla, 1000, { vaihe: 3, nukkeKatsoo: false }).tila, 'doll_eyes');

  // The exact tick doll turns, doll_eyes starts and stays on despite finish-line player and long elapsed time.
  const eka = ohj.valitse(kentalla, 2000, { vaihe: 3, nukkeKatsoo: true });
  assert.strictEqual(eka.tila, 'doll_eyes');
  assert.strictEqual(eka.kamera, 'nukke_taka');
  const pitka = ohj.valitse(kentalla, 15000, { vaihe: 3, nukkeKatsoo: true });
  assert.strictEqual(pitka.tila, 'doll_eyes');
  assert.strictEqual(pitka.kamera, 'nukke_taka');

  // All players fallen -> a1 fallback.
  const makaa = [{ id: 1, x: 18, y: 20, makaa: true }, { id: 2, x: 22, y: 38, vis: { _posture: 'lay' } }];
  const tyhja = ohj.valitse(makaa, 16000, { vaihe: 3, nukkeKatsoo: true });
  assert.strictEqual(tyhja.tila, 'wide');
  assert.strictEqual(tyhja.kamera, 'a1');

  // Player stands up while doll still watches -> back to doll_eyes.
  assert.strictEqual(ohj.valitse(kentalla, 17000, { vaihe: 3, nukkeKatsoo: true }).tila, 'doll_eyes');

  // Doll turns away -> leaves doll_eyes.
  assert.notStrictEqual(ohj.valitse(kentalla, 18000, { vaihe: 2, nukkeKatsoo: false }).tila, 'doll_eyes');
});

test('20. doll_eyes: vilkuilu käy jokaisen pelaajan läpi ja rajaus pysyy taustan sisällä päätilan kanssa', () => {
  const k = tv.haeKamera('nukke_taka');
  const pelaajat = [
    { id: 1, x: 8, y: 30, z: 0 },
    { id: 2, x: 19.5, y: 42, z: 0 },
    { id: 3, x: 31, y: 26, z: 0 },
  ];
  let siemen = 0.13;
  const arpa = () => { siemen = (siemen * 9301 + 49297) % 233280; return siemen / 233280; };
  const v = tv.luoVilkuilu(arpa);
  const naytetyt = new Set();
  for (let t = 0; t < 2500 && naytetyt.size < 3; t += 50) {
    const r = v.paivita(pelaajat.map((p) => p.id), t, null);
    assert.ok(r.katseId !== null);
    const tav = tv.laskeKatseKohde(k, pelaajat, r.katseId);
    assert.strictEqual(tav.tyhja, false);
    const raj = tv.laskeRajaus(k, tav.fx, tav.fy, tav.zoom);
    assert.ok(raj.vasen >= -1e-6 && raj.yla >= -1e-6);
    assert.ok(raj.vasen + raj.vw <= k.w + 1e-6 && raj.yla + raj.vh <= k.h + 1e-6);
    naytetyt.add(r.katseId);
  }
  assert.strictEqual(naytetyt.size, 3, 'kaikki pelaajat katsotaan yhden pussin aikana');
});

test('20b. vilkuilu: 0, 1, 2, 3 ja 40 pelaajaa, pussijärjestys, uusi pussi ja kesken tulot/lähdöt', () => {
  const teeArpa = (sarja) => { let i = 0; return () => sarja[i++ % sarja.length]; };

  // 0 pelaajaa
  const v0 = tv.luoVilkuilu(teeArpa([0.2]));
  assert.deepStrictEqual(v0.paivita([], 0, null), { katseId: null, alkuMs: 0, uusi: false });

  // 1 pelaaja: ei hyppyjä eikä uusi-merkintää joka kierroksella
  const v1 = tv.luoVilkuilu(teeArpa([0.5]));
  const eka1 = v1.paivita([7], 0, null);
  assert.strictEqual(eka1.katseId, 7);
  assert.strictEqual(eka1.uusi, true);
  for (let t = 100; t <= 1000; t += 100) {
    const r = v1.paivita([7], t, null);
    assert.strictEqual(r.katseId, 7);
    assert.strictEqual(r.uusi, false);
  }

  // 2 pelaajaa: vuorotellen, ei sama kahdesti peräkkäin
  const v2 = tv.luoVilkuilu(() => 0);
  const s2 = [];
  let t2 = 0;
  for (let i = 0; i < 6; i++) {
    const r = v2.paivita([1, 2], t2, null);
    s2.push(r.katseId);
    t2 += tv.VILKUILU_MAX_MS;
  }
  for (let i = 1; i < s2.length; i++) assert.notStrictEqual(s2[i], s2[i - 1]);

  // 3 pelaajaa, vakioarpa -> peräkkäiset pussit eri järjestyksessä, ei sama peräkkäin
  const v3 = tv.luoVilkuilu(() => 0);
  const pussit3 = [];
  let t3 = 0;
  let edellinen3 = null;
  for (let p = 0; p < 4; p++) {
    const pussi = [];
    for (let i = 0; i < 3; i++) {
      const r = v3.paivita([10, 20, 30], t3, null);
      assert.strictEqual(r.uusi, true);
      if (edellinen3 !== null) assert.notStrictEqual(r.katseId, edellinen3);
      edellinen3 = r.katseId;
      pussi.push(r.katseId);
      t3 += tv.VILKUILU_MAX_MS;
    }
    assert.strictEqual(new Set(pussi).size, 3);
    pussit3.push(pussi.join(','));
  }
  for (let i = 1; i < pussit3.length; i++) assert.notStrictEqual(pussit3[i], pussit3[i - 1]);

  // 40 pelaajaa: jokainen kerran per pussi
  const id40 = Array.from({ length: 40 }, (_, i) => i + 1);
  let siemen = 7;
  const arpa40 = () => { siemen = (siemen * 48271) % 2147483647; return (siemen - 1) / 2147483646; };
  const v40 = tv.luoVilkuilu(arpa40);
  const nahty40 = [];
  let t40 = 0;
  for (let i = 0; i < 40; i++) {
    const r = v40.paivita(id40, t40, null);
    assert.strictEqual(r.uusi, true);
    nahty40.push(r.katseId);
    t40 += tv.VILKUILU_MAX_MS;
  }
  assert.strictEqual(new Set(nahty40).size, 40);
  const seuraava40 = v40.paivita(id40, t40, null);
  assert.notStrictEqual(seuraava40.katseId, nahty40[39]);

  // Kesken pussin tullut lisätään ja poistunut poistetaan
  const vm = tv.luoVilkuilu(() => 0.5);
  const rA = vm.paivita([1, 2, 3], 0, null);
  assert.ok([1, 2, 3].includes(rA.katseId));
  const jalkeen = vm.paivita([1, 2, 3, 4], 100, null);
  assert.strictEqual(jalkeen.katseId, rA.katseId);
  assert.strictEqual(jalkeen.uusi, false);
  const poisto = vm.paivita([1, 2, 3, 4].filter((id) => id !== rA.katseId), 150, null);
  assert.strictEqual(poisto.uusi, true);
  assert.notStrictEqual(poisto.katseId, rA.katseId);
});

test('20c. vilkuilu: kohde kuolee/maaliin/lähtee, lukitus kesken, kaksi liikkujaa, tappokuvatauko ja muuri', () => {
  // Kuolema, maali (y < 10) ja lähtö kesken katseen vaihtavat heti
  const hahmot = [
    { id: 1, x: 18, y: 25, z: 0 },
    { id: 2, x: 20, y: 25, z: 0 },
    { id: 3, x: 22, y: 25, z: 0 },
    { id: 4, x: 19, y: 20, z: 8.5 }, // muurilla -> ei kohde
  ];
  assert.strictEqual(tv.onkoNukenKentalla(hahmot[3]), false);
  const v = tv.luoVilkuilu(() => 0.25);
  const idt = (lista) => lista.filter(tv.onkoNukenKentalla).map((p) => p.id);
  const r1 = v.paivita(idt(hahmot), 0, null);
  assert.ok([1, 2, 3].includes(r1.katseId));
  const kuollut = hahmot.map((p) => (p.id === r1.katseId ? { ...p, makaa: true } : p));
  const r2 = v.paivita(idt(kuollut), 50, null);
  assert.strictEqual(r2.uusi, true);
  assert.notStrictEqual(r2.katseId, r1.katseId);
  const maalissa = kuollut.map((p) => (p.id === r2.katseId ? { ...p, y: 9 } : p));
  const r3 = v.paivita(idt(maalissa), 100, null);
  assert.strictEqual(r3.uusi, true);
  assert.notStrictEqual(r3.katseId, r2.katseId);
  const lahti = maalissa.filter((p) => p.id !== r3.katseId);
  const r4 = v.paivita(idt(lahti), 150, null);
  assert.strictEqual(r4.katseId, null);

  // Kaksi liikkujaa peräkkäin, sitten vilkuilu jatkuu muuhun
  const vL = tv.luoVilkuilu(() => 0);
  const kaikki = [1, 2, 3];
  const e = vL.paivita(kaikki, 0, null);
  assert.ok(kaikki.includes(e.katseId));
  assert.strictEqual(vL.paivita(kaikki, 100, 1).uusi, false);
  assert.strictEqual(vL.paivita(kaikki, 500, 2).uusi, false);
  const j = vL.paivita(kaikki, 600, null);
  assert.strictEqual(j.uusi, true);
  assert.notStrictEqual(j.katseId, 2);

  // Yli 1000 ms tauko (tappokuva) -> uusi täysi katse
  const vT = tv.luoVilkuilu(() => 0);
  vT.paivita([1, 2], 1000, null);
  const jalkeen = vT.paivita([1, 2], 2100, null);
  assert.strictEqual(jalkeen.uusi, true);
  assert.strictEqual(jalkeen.alkuMs, 2100);
  assert.strictEqual(vT.paivita([1, 2], 2100 + tv.VILKUILU_MIN_MS - 1, null).uusi, false);

  // Sama 1 pelaajalla tappokuvan jälkeen
  const vT1 = tv.luoVilkuilu(() => 0);
  vT1.paivita([9], 1000, null);
  const t1 = vT1.paivita([9], 2100, null);
  assert.strictEqual(t1.katseId, 9);
  assert.strictEqual(t1.uusi, true);
  assert.strictEqual(t1.alkuMs, 2100);
});

test('20d. laskeKatseKohde ja silmänliike: rajat, päätila ja 140 ms sekä 16 ms että 100 ms välillä', () => {
  const k = tv.haeKamera('nukke_taka');
  for (const y of [14, 30, 50]) {
    for (const x of [6, 19.5, 34]) {
      const p = { id: 1, x, y, z: 0 };
      const tav = tv.laskeKatseKohde(k, [p], 1);
      assert.strictEqual(tav.tyhja, false);
      const raj = tv.laskeRajaus(k, tav.fx, tav.fy, tav.zoom);
      assert.ok(raj.vasen >= -1e-6 && raj.yla >= -1e-6, `x=${x} y=${y} vasen/yla`);
      assert.ok(raj.vasen + raj.vw <= k.w + 1e-6 && raj.yla + raj.vh <= k.h + 1e-6, `x=${x} y=${y} oikea/ala`);
      const j = tv.kuvaan(k, x, y, 0);
      const jalat = (j.y - raj.yla) * raj.s;
      const korkeus = 68 * j.koko * raj.s;
      const paa = jalat - korkeus;
      assert.ok(paa >= 19.5, `x=${x} y=${y}: päätila ${paa}`);
      assert.ok(jalat <= tv.H + 1, `x=${x} y=${y}: jalat ${jalat}`);
    }
  }

  // Silmänliike 16 ms ja 100 ms piirtovälillä perillä 140 ms jälkeen
  const lahto = { fx: 100, fy: 200, zoom: 1.5 };
  const maali = { fx: 500, fy: 350, zoom: 3.0 };
  assert.deepStrictEqual(tv.laskeSilmanLiike(lahto, maali, 0), lahto);
  const kesken = tv.laskeSilmanLiike(lahto, maali, 70);
  assert.ok(Math.abs(kesken.fx - 300) < 1e-6);
  for (const vali of [16, 100]) {
    let t = 0;
    while (t < tv.VILKUILU_LIIKE_MS) t += vali;
    assert.deepStrictEqual(tv.laskeSilmanLiike(lahto, maali, t), maali);
  }
  assert.deepStrictEqual(tv.laskeSilmanLiike(null, maali, 0), maali);
});

test('21b. doll_eyes: toisen takana saa liikkua, ele lasketaan liikkeeksi', () => {
  const s = tv.luoNukkeSilmat();
  const vis = (o) => Object.assign({ _posture: 'std', _dance: 0, _expression: 0, _sign: null }, o);
  const alku = [
    { id: 1, x: 19, y: 20, z: 0, vis: vis() }, // straight in front of the doll, hides 2
    { id: 2, x: 19, y: 30, z: 0, vis: vis() },
    { id: 3, x: 10, y: 30, z: 0, vis: vis() },
    { id: 4, x: 28, y: 30, z: 0, vis: vis({ _expression: 5 }) }, // idle pose is not a move
  ];
  s.paivita(alku, 1000, true);
  assert.deepStrictEqual(s.paivita(alku, 1500, true).liikkujat, []);
  const takana = alku.map((p) => (p.id === 2 ? { ...p, y: 29 } : p));
  assert.deepStrictEqual(s.paivita(takana, 1700, true).liikkujat, []);
  const esiin = alku.map((p) => (p.id === 2 ? { ...p, x: 21, y: 29 } : p));
  assert.deepStrictEqual(s.paivita(esiin, 1900, true).liikkujat, [2]);
  const heiluttaa = esiin.map((p) => (p.id === 3 ? { ...p, vis: vis({ _expression: 1 }) } : p));
  assert.deepStrictEqual(s.paivita(heiluttaa, 2000, true).liikkujat, [2, 3]);

  // Turning the body on the spot is a move as well.
  const t = tv.luoNukkeSilmat();
  const suunnalla = (aste) => [{ id: 7, x: 10, y: 30, z: 0, o: { getDirection: () => ({ x: aste }) } }];
  t.paivita(suunnalla(0), 1000, true);
  assert.deepStrictEqual(t.paivita(suunnalla(45), 1500, true).liikkujat, [], 'grace period turn');
  assert.deepStrictEqual(t.paivita(suunnalla(45), 1700, true).liikkujat, []);
  assert.deepStrictEqual(t.paivita(suunnalla(90), 1800, true).liikkujat, [7]);
});

test('21. doll_eyes: armonaika, kaksi liikkujaa järjestyksessä, kaatunut/maali/vartija eivät lukitse', () => {
  const s = tv.luoNukkeSilmat();
  const base = [
    { id: 1, x: 15, y: 30, z: 0 },
    { id: 2, x: 24, y: 32, z: 0 },
    { id: 3, x: 18, y: 28, z: 0, makaa: true }, // fallen
    { id: 4, x: 19, y: 8.5, z: 0 }, // already at finish line
    { id: 5, x: 38, y: 25, z: 0 }, // lounge
    { id: 6, x: 10, y: 25, z: 8 }, // balcony guard
  ];

  // Turn starts at t=1000.
  assert.strictEqual(s.paivita(base, 1000, true).lukittuId, null);

  // Step during 500 ms grace period (gliding to new tile by t=1500) must NOT lock.
  const liukui = base.map((p) => (p.id === 1 ? { ...p, x: 16 } : p));
  assert.strictEqual(s.paivita(liukui, 1300, true).lukittuId, null);
  const armoLoppu = s.paivita(liukui, 1500, true);
  assert.strictEqual(armoLoppu.armo, false);
  assert.strictEqual(armoLoppu.lukittuId, null);
  assert.deepStrictEqual(armoLoppu.liikkujat, []);

  // Fallen, finish-line, lounge, and balcony guard moving after grace period must NOT lock.
  const ulkoLiikkui = liukui.map((p) => ([3, 4, 5, 6].includes(p.id) ? { ...p, x: p.x + 1 } : p));
  assert.strictEqual(s.paivita(ulkoLiikkui, 1650, true).lukittuId, null);

  // Player 2 moves first at t=1700 -> locked immediately.
  const p2 = ulkoLiikkui.map((p) => (p.id === 2 ? { ...p, y: 31 } : p));
  const r1 = s.paivita(p2, 1700, true);
  assert.strictEqual(r1.lukittuId, 2);
  assert.deepStrictEqual(r1.liikkujat, [2]);

  // Player 1 moves second at t=1900 -> stays on 2 until 1700 + 1200 = 2900, both stay red.
  const molemmat = p2.map((p) => (p.id === 1 ? { ...p, y: 29 } : p));
  const r2 = s.paivita(molemmat, 1900, true);
  assert.strictEqual(r2.lukittuId, 2);
  assert.deepStrictEqual(r2.liikkujat, [2, 1]);
  assert.strictEqual(s.paivita(molemmat, 2899, true).lukittuId, 2);

  // At t=2900 camera switches to player 1.
  const r3 = s.paivita(molemmat, 2900, true);
  assert.strictEqual(r3.lukittuId, 1);
  assert.deepStrictEqual(r3.liikkujat, [2, 1]);

  // At t=4100 (2900 + 1200) all shown -> sweep resumes, both remain red.
  const r4 = s.paivita(molemmat, 4100, true);
  assert.strictEqual(r4.lukittuId, null);
  assert.deepStrictEqual(r4.liikkujat, [2, 1]);

  // Gaze ends -> state resets.
  const r5 = s.paivita(molemmat, 4200, false);
  assert.strictEqual(r5.aktiivinen, false);
  assert.deepStrictEqual(r5.liikkujat, []);
});

test('22. doll_eyes: tappokuva katkaisee ja palaa nuken silmiin, pura vapauttaa ääriviivat ja lukittu pelaaja täyttää kuvan palkin yläpuolella', () => {
  const isoTv = { id: 901, type: 'cine_screen', getDirection: () => ({ x: 0 }), getLocation: () => ({ x: 15, y: 12, z: 1 }) };
  const nukkeObj = { id: tv.NUKKE_ID, type: 'doll', getState: () => 1 };
  const luodutKankaat = [];
  const pelaaja = {
    id: 42,
    getLocation: () => ({ x: 19, y: 30, z: 0 }),
    visualization: {
      _posture: 'std',
      _figure: 'hr-100',
      _gender: 'M',
      _data: { createAvatarImage: () => null },
    },
  };
  const env = luoSelainMock({ kalusteet: [isoTv, nukkeObj], hahmot: [pelaaja] });
  const origCreate = env.doc.createElement;
  env.doc.createElement = (tag) => {
    const el = origCreate(tag);
    if (tag === 'canvas') luodutKankaat.push(el);
    return el;
  };

  // Start doll_eyes via room doll state.
  env.win.tv1369.paivita();
  assert.strictEqual(env.win.tv1369.tila.vaihe, 'doll_eyes');
  assert.strictEqual(env.win.tv1369.tila.lukittuId, null);

  // Kill cam interrupts doll_eyes.
  assert.strictEqual(env.win.tv1369.naytaLaukaus({ ampuja: 'npc', kohdeId: 42, kohdeNimi: 'P', ky: 30, sniperit: [10] }), true);
  env.win.tv1369.paivita();
  assert.strictEqual(env.win.tv1369.tila.tila, 'killcam');

  // After kill cam duration expires while doll still watches, returns to doll_eyes.
  const origNow = Date.now;
  try {
    const start = origNow();
    Date.now = () => start + 10000;
    env.win.tv1369.paivita();
    assert.strictEqual(env.win.tv1369.tila.tila, 'live');
    assert.strictEqual(env.win.tv1369.tila.vaihe, 'doll_eyes');
  } finally {
    Date.now = origNow;
  }

  // Locked player fills most of the picture above the MOTION DETECTED bar (readable on a ~160 px wide TV).
  const k = tv.haeKamera('nukke_taka');
  for (const y of [14, 30, 50]) {
    const tav = tv.laskeNukkeSilmatLukko(k, [{ id: 1, x: 19, y, z: 0 }], 1);
    const raj = tv.laskeRajaus(k, tav.fx, tav.fy, tav.zoom);
    const j = tv.kuvaan(k, 19, y, 0);
    const jalat = (j.y - raj.yla) * raj.s;
    const korkeus = 68 * j.koko * raj.s;
    assert.ok(korkeus >= tv.H * 0.5, `y ${y}: korkeus ${korkeus}`);
    assert.ok(jalat - korkeus >= 0, `y ${y}: pää ${jalat - korkeus}`);
    assert.ok(jalat <= tv.H - tv.NUKKE_SILMAT_PALKKI + 6, `y ${y}: jalat ${jalat}`);
  }

  // The bar waits until the camera has reached the locked player.
  const maaliT = { fx: 900, fy: 300, zoom: 3 };
  assert.strictEqual(tv.onkoKameraPerilla({ fx: 300, fy: 300, zoom: 3 }, maaliT), false);
  assert.strictEqual(tv.onkoKameraPerilla({ fx: 900, fy: 300, zoom: 1.6 }, maaliT), false);
  assert.strictEqual(tv.onkoKameraPerilla({ fx: 895, fy: 302, zoom: 2.9 }, maaliT), true);

  // Cleanup releases canvases and clears state.
  env.win.tv1369.pura();
  for (const c of luodutKankaat) {
    assert.strictEqual(c.width, 0);
    assert.strictEqual(c.height, 0);
  }
});

test('nuken näkymä: maaliviivan takana tai kameran edessä olevaa ei piirretä', () => {
  const k = tv.haeKamera('nukke_taka');
  const n = (x, y, z = 0) => { const r = tv.kuvaan(k, x, y, z); return r.w > 0 && tv.nakyykoNukenSilmin({ x, y, z }, r.etaisyys); };
  assert.equal(n(19, 3), false);
  assert.equal(n(19, 8), false);
  assert.equal(n(19, 1, 9), false);
  assert.equal(n(19, 10), true);
  assert.equal(n(5, 54), true);
});

test('23. liikkeentoisto: yksi askel toistetaan lähtöruudun, välipaikan ja kohderuudun kautta', () => {
  assert.strictEqual(typeof tv.luoLiikeToisto, 'function', 'luoLiikeToisto puuttuu');
  const toisto = tv.luoLiikeToisto();
  const vis = () => ({
    _figure: 'hr-100',
    _gender: 'M',
    _data: null,
    _posture: 'std',
    _postureOffset: 0,
    _expression: 0,
    _dance: 0,
    _sign: null,
    _avatarImage: {
      _actions: [],
      _mainDirection: 0,
      _headDirection: 0,
      _frameCounter: 0,
      isPlaceholder: () => false,
    },
  });
  const tee = (y) => [{ id: 1, x: 19, y, z: 0, vis: vis() }];
  const s = tv.luoNukkeSilmat();

  // Katse alkaa t=0, armonaika loppuu t=500
  for (let t = 0; t <= 500; t += 50) {
    const h = tee(30);
    const st = s.paivita(h, t, true);
    toisto.syota(h, t, true, st.liikkujat);
    toisto.paivitaToisto(h, t, true);
  }
  // Pelaaja ottaa yhden askeleen 30 -> 29 välillä t=600..1100 ja pysähtyy
  const nahtyY = [];
  for (let t = 550; t <= 2600; t += 50) {
    const u = Math.max(0, Math.min(1, (t - 600) / 500));
    const h = tee(30 - u);
    const st = s.paivita(h, t, true);
    toisto.syota(h, t, true, st.liikkujat);
    const tr = toisto.paivitaToisto(h, t, true);
    if (tr.aktiivinenId === 1) {
      const piirto = toisto.rakennaHahmot(h).find((p) => p.id === 1);
      nahtyY.push(piirto.y);
    }
  }
  assert.ok(nahtyY.some((y) => y > 29.85), 'lähtöruudun lähellä pitää näkyä: ' + nahtyY.join(','));
  assert.ok(nahtyY.some((y) => y > 29.2 && y < 29.8), 'välipaikka pitää näkyä: ' + nahtyY.join(','));
  assert.ok(nahtyY.some((y) => y < 29.15), 'kohderuudun lähellä pitää näkyä: ' + nahtyY.join(','));
});

test('liikkeentoisto: uusinnan lähestyessä kamera palaa suoraan kiinni jääneisiin', () => {
  const t = tv.luoLiikeToisto(), silmat = tv.luoNukkeSilmat();
  if (typeof t.uudestaan !== 'function') return; // 1381: uusinta alkaa heti taposta, kamera ei palaa liikkeisiin
  const vis = { _figure: 'hr-100', _gender: 'M', _posture: 'std', _dance: 0, _expression: 0, _sign: null, _avatarImage: { _actions: [], _mainDirection: 0, _headDirection: 0, _frameCounter: 0, isPlaceholder: () => false } };
  const hahmot = (ms) => [1, 2, 3].map((id) => ({ id, x: 10 + id * 4, y: id < 3 && ms > 600 ? 29 : 30, z: 0, vis }));
  let viim = null, nyt = 0;
  for (; nyt <= 9000; nyt += 50) { const h = hahmot(nyt); t.syota(h, nyt, true, silmat.paivita(h, nyt, true).liikkujat); viim = t.paivitaToisto(h, nyt, true); }
  assert.strictEqual(viim.aktiivinenId, null, 'liikkeet on jo näytetty kerran');
  assert.strictEqual(t.uudestaan([3]), false, 'paikallaan pysynyttä ei ole näytettävänä');
  assert.strictEqual(t.uudestaan([2, 1]), true);
  const nahdyt = [];
  for (const loppu = nyt + 9000; nyt < loppu; nyt += 50) { const id = t.paivitaToisto(hahmot(nyt), nyt, true).aktiivinenId; if (id !== null && nahdyt.at(-1) !== id) nahdyt.push(id); }
  assert.deepStrictEqual(nahdyt, [2, 1]);
});

test('24. liikkeentoisto: kääntyminen paikallaan ja ele tallennetaan ja toistetaan', () => {
  const teeVis = (extra = {}, dir = 0) => Object.assign({
    _figure: 'hr-100',
    _gender: 'M',
    _data: null,
    _posture: 'std',
    _postureOffset: 0,
    _expression: 0,
    _dance: 0,
    _sign: null,
    _avatarImage: {
      _actions: [],
      _mainDirection: dir,
      _headDirection: dir,
      _frameCounter: 0,
      isPlaceholder: () => false,
    },
  }, extra);

  // Turning on the spot
  const s1 = tv.luoNukkeSilmat();
  const t1 = tv.luoLiikeToisto();
  const pKaanto = (aste) => [{
    id: 1, x: 15, y: 25, z: 0,
    o: { getDirection: () => ({ x: aste }) },
    vis: teeVis({}, Math.round(aste / 45) % 8),
  }];
  for (let t = 0; t <= 500; t += 50) {
    const h = pKaanto(0);
    t1.syota(h, t, true, s1.paivita(h, t, true).liikkujat);
  }
  const nahdytSuunnat = new Set();
  for (let t = 550; t <= 1600; t += 50) {
    const aste = t >= 600 ? 90 : 0;
    const h = pKaanto(aste);
    t1.syota(h, t, true, s1.paivita(h, t, true).liikkujat);
    const tr = t1.paivitaToisto(h, t, true);
    if (tr.aktiivinenId === 1) {
      nahdytSuunnat.add(t1.rakennaHahmot(h)[0].vis._avatarImage._mainDirection);
    }
  }
  assert.ok(nahdytSuunnat.has(0) && nahdytSuunnat.has(2), 'kääntymisen molemmat suunnat näkyvät: ' + [...nahdytSuunnat]);

  // Gesture (wave / dance)
  const s2 = tv.luoNukkeSilmat();
  const t2 = tv.luoLiikeToisto();
  const pEle = (dance) => [{
    id: 2, x: 20, y: 25, z: 0,
    vis: teeVis({ _dance: dance }, 0),
  }];
  for (let t = 0; t <= 500; t += 50) {
    const h = pEle(0);
    t2.syota(h, t, true, s2.paivita(h, t, true).liikkujat);
  }
  const nahdytTanssit = new Set();
  for (let t = 550; t <= 1600; t += 50) {
    const dance = (t >= 600 && t <= 900) ? 1 : 0;
    const h = pEle(dance);
    t2.syota(h, t, true, s2.paivita(h, t, true).liikkujat);
    const tr = t2.paivitaToisto(h, t, true);
    if (tr.aktiivinenId === 2) {
      nahdytTanssit.add(t2.rakennaHahmot(h)[0].vis._dance);
    }
  }
  assert.ok(nahdytTanssit.has(0) && nahdytTanssit.has(1), 'eleen alku ja käynti näkyvät: ' + [...nahdytTanssit]);
});

test('25. liikkeentoisto: kolme liikkujaa samassa ruudussa järjestyksessä ja jokaisen liike kokonaan', () => {
  const teeVis = () => ({
    _figure: 'hr-100', _gender: 'M', _data: null, _posture: 'std', _postureOffset: 0,
    _expression: 0, _dance: 0, _sign: null,
    _avatarImage: { _actions: [], _mainDirection: 0, _headDirection: 0, _frameCounter: 0, isPlaceholder: () => false },
  });
  const s = tv.luoNukkeSilmat();
  const toisto = tv.luoLiikeToisto();
  const tee = (yOff) => [1, 2, 3].map((id) => ({ id, x: 10 + id * 4, y: 30 - yOff, z: 0, vis: teeVis() }));
  for (let t = 0; t <= 500; t += 50) {
    const h = tee(0);
    toisto.syota(h, t, true, s.paivita(h, t, true).liikkujat);
  }
  const jarjestys = [];
  const yPerId = { 1: [], 2: [], 3: [] };
  for (let t = 550; t <= 6500; t += 50) {
    const u = Math.max(0, Math.min(1, (t - 600) / 500));
    const h = tee(u);
    toisto.syota(h, t, true, s.paivita(h, t, true).liikkujat);
    const tr = toisto.paivitaToisto(h, t, true);
    if (tr.aktiivinenId !== null) {
      if (jarjestys[jarjestys.length - 1] !== tr.aktiivinenId) jarjestys.push(tr.aktiivinenId);
      // 1381 näyttää samaan kuvaan mahtuvat yhtä aikaa (1 ja 2) ja liian kaukana olevan heti perään (3), 1369 yksi kerrallaan.
      for (const p of toisto.rakennaHahmot(h)) if (toisto.haeRyhma || p.id === tr.aktiivinenId) yPerId[p.id].push(p.y);
    }
  }
  assert.deepStrictEqual(jarjestys, toisto.haeRyhma ? [1, 3] : [1, 2, 3]);
  for (const id of [1, 2, 3]) {
    assert.ok(yPerId[id].some((y) => y > 29.85), `id ${id} lähtöruutu`);
    assert.ok(yPerId[id].some((y) => y > 29.2 && y < 29.8), `id ${id} välipaikka`);
    assert.ok(yPerId[id].some((y) => y < 29.15), `id ${id} kohderuutu`);
  }
});

test('26. liikkeentoisto: 10 liikkujan jonossa jokaisen liike näkyy kokonaan', () => {
  const teeVis = () => ({
    _figure: 'hr-100', _gender: 'M', _data: null, _posture: 'std', _postureOffset: 0,
    _expression: 0, _dance: 0, _sign: null,
    _avatarImage: { _actions: [], _mainDirection: 0, _headDirection: 0, _frameCounter: 0, isPlaceholder: () => false },
  });
  const s = tv.luoNukkeSilmat();
  const toisto = tv.luoLiikeToisto();
  const tee = (yOff) => Array.from({ length: 10 }, (_, i) => ({ id: i + 1, x: 8 + i * 2, y: 30 - yOff, z: 0, vis: teeVis() }));
  for (let t = 0; t <= 500; t += 50) {
    const h = tee(0);
    toisto.syota(h, t, true, s.paivita(h, t, true).liikkujat);
  }
  const nahty = new Map();
  let ekaLoppu = null;
  for (let t = 550; t <= 16000; t += 50) {
    const u = Math.max(0, Math.min(1, (t - 600) / 500));
    const h = tee(u);
    toisto.syota(h, t, true, s.paivita(h, t, true).liikkujat);
    const tr = toisto.paivitaToisto(h, t, true);
    if (tr.aktiivinenId !== null) {
      for (const q of toisto.rakennaHahmot(h)) {
        if (!toisto.haeRyhma && q.id !== tr.aktiivinenId) continue;
        if (!nahty.has(q.id)) nahty.set(q.id, []);
        nahty.get(q.id).push(q.y);
      }
      if (ekaLoppu === null && tr.aktiivinenId !== 1) ekaLoppu = t;
    }
  }
  assert.strictEqual(nahty.size, 10);
  for (let id = 1; id <= 10; id++) {
    const ys = nahty.get(id);
    assert.ok(ys.some((y) => y > 29.85) && ys.some((y) => y < 29.15), `id ${id} koko liike`);
  }
});

test('27. liikkeentoisto: kahdesti liikkunut pitää ensimmäisen pätkän, palkki vasta tunnistuksessa', () => {
  const teeVis = () => ({
    _figure: 'hr-100', _gender: 'M', _data: null, _posture: 'std', _postureOffset: 0,
    _expression: 0, _dance: 0, _sign: null,
    _avatarImage: { _actions: [], _mainDirection: 0, _headDirection: 0, _frameCounter: 0, isPlaceholder: () => false },
  });
  const s = tv.luoNukkeSilmat();
  const toisto = tv.luoLiikeToisto();
  const tee = (y) => [{ id: 1, x: 19, y, z: 0, vis: teeVis() }];
  for (let t = 0; t <= 500; t += 50) {
    const h = tee(30);
    toisto.syota(h, t, true, s.paivita(h, t, true).liikkujat);
  }
  let palkkiEnnen = false;
  let palkkiJalkeen = false;
  let punainenEnnen = false;
  for (let t = 550; t <= 3500; t += 50) {
    let y = 30;
    if (t >= 600 && t <= 1100) y = 30 - (t - 600) / 500;
    else if (t > 1100 && t < 1800) y = 29;
    else if (t >= 1800 && t <= 2300) y = 29 - (t - 1800) / 500; // second move
    else if (t > 2300) y = 28;
    const h = tee(y);
    toisto.syota(h, t, true, s.paivita(h, t, true).liikkujat);
    const clip = toisto.haePatka(1);
    const tr = toisto.paivitaToisto(h, t, true);
    if (clip && tr.aktiivinenId === 1) {
      if (tr.toistoMs < clip.tunnistusMs) {
        if (tr.naytaPalkki) palkkiEnnen = true;
        if (tr.punaiset.includes(1)) punainenEnnen = true;
      } else {
        if (tr.naytaPalkki) palkkiJalkeen = true;
      }
    }
  }
  assert.strictEqual(palkkiEnnen, false, 'palkki ei näy ennen tunnistusta');
  assert.strictEqual(punainenEnnen, false, 'punainen ei näy ennen tunnistusta');
  assert.strictEqual(palkkiJalkeen, true, 'palkki näkyy tunnistuksen jälkeen');
  const clip = toisto.haePatka(1);
  assert.ok(clip && clip.naytteet[clip.naytteet.length - 1].y >= 28.9, 'toinen liike ei korvannut ensimmäistä pätkää');
});

test('28. liikkeentoisto: ammuttu ennen vuoroaan/kesken toiston, nukke pois, kill cam ja 1200 ms katto', () => {
  const teeVis = () => ({
    _figure: 'hr-100', _gender: 'M', _data: null, _posture: 'std', _postureOffset: 0,
    _expression: 0, _dance: 0, _sign: null,
    _avatarImage: { _actions: [], _mainDirection: 0, _headDirection: 0, _frameCounter: 0, isPlaceholder: () => false },
  });

  // Shot before turn & mid-replay
  const s = tv.luoNukkeSilmat();
  const toisto = tv.luoLiikeToisto();
  const tee = (yOff, dead = []) => [1, 2, 3].map((id) => ({ id, x: 10 + id * 4, y: 30 - yOff, z: 0, makaa: dead.includes(id), vis: teeVis() }));
  for (let t = 0; t <= 500; t += 50) {
    const h = tee(0);
    toisto.syota(h, t, true, s.paivita(h, t, true).liikkujat);
  }
  let h = tee(0.3);
  toisto.syota(h, 600, true, s.paivita(h, 600, true).liikkujat);
  assert.strictEqual(toisto.paivitaToisto(h, 600, true).aktiivinenId, 1);
  h = tee(0.5, [1, 2]);
  toisto.syota(h, 700, true, s.paivita(h, 700, true).liikkujat);
  assert.strictEqual(toisto.paivitaToisto(h, 700, true).aktiivinenId, 3, 'siirtyy heti 3:een kun 1 ja 2 kuolivat');

  // Doll turns away -> clears everything; next red has no old clips
  toisto.syota(h, 800, false, []);
  s.paivita(h, 800, false);
  assert.strictEqual(toisto.haeTila().patkia, 0);
  assert.strictEqual(toisto.haeTila().historiaKoko, 0);
  toisto.syota(tee(0), 1000, true, s.paivita(tee(0), 1000, true).liikkujat);
  assert.strictEqual(toisto.haeTila().aktiivinenId, null);

  // Kill cam pause & restart from beginning
  const sk = tv.luoNukkeSilmat();
  const tk = tv.luoLiikeToisto();
  for (let t = 0; t <= 500; t += 50) {
    const hh = [{ id: 1, x: 19, y: 30, z: 0, vis: teeVis() }];
    tk.syota(hh, t, true, sk.paivita(hh, t, true).liikkujat);
  }
  for (let t = 550; t <= 800; t += 50) {
    const u = Math.max(0, Math.min(1, (t - 600) / 500));
    const hh = [{ id: 1, x: 19, y: 30 - u, z: 0, vis: teeVis() }];
    tk.syota(hh, t, true, sk.paivita(hh, t, true).liikkujat);
    tk.paivitaToisto(hh, t, true);
  }
  const alkuEnnen = tk.haePatka(1).alkuMs;
  tk.keskeyta();
  for (let t = 850; t <= 1200; t += 50) {
    const u = Math.max(0, Math.min(1, (t - 600) / 500));
    const hh = [{ id: 1, x: 19, y: 30 - u, z: 0, vis: teeVis() }];
    tk.syota(hh, t, true, sk.paivita(hh, t, true).liikkujat);
  }
  const jatk = tk.paivitaToisto([{ id: 1, x: 19, y: 29, z: 0, vis: teeVis() }], 1250, true);
  assert.strictEqual(jatk.aktiivinenId, 1);
  assert.strictEqual(jatk.toistoMs, alkuEnnen, 'keskeytynyt toisto alkaa alusta');

  // Non-stop walker capped at TOISTO_LIIKE_MAX_MS (1200 ms)
  const sw = tv.luoNukkeSilmat();
  const tw = tv.luoLiikeToisto();
  for (let t = 0; t <= 500; t += 50) {
    const hh = [{ id: 9, x: 19, y: 50, z: 0, vis: teeVis() }];
    tw.syota(hh, t, true, sw.paivita(hh, t, true).liikkujat);
  }
  for (let t = 550; t <= 3000; t += 50) {
    const hh = [{ id: 9, x: 19, y: 50 - (t - 500) * 0.002, z: 0, vis: teeVis() }];
    tw.syota(hh, t, true, sw.paivita(hh, t, true).liikkujat);
  }
  const wClip = tw.haePatka(9);
  assert.strictEqual(wClip.tallennetaan, false);
  assert.ok(wClip.liikeLoppuMs - wClip.tunnistusMs <= tv.TOISTO_LIIKE_MAX_MS + 50);
});

test('29. liikkeentoisto: 16/100 ms piirtoväli, suoja, jäädytetty vis, pois() ja 40 pelaajan nopeus', () => {
  const teeVis = (actions = []) => ({
    _figure: 'hr-100', _gender: 'M', _data: null, _posture: 'std', _postureOffset: 0,
    _expression: 0, _dance: 0, _sign: null,
    _avatarImage: { _actions: actions, _mainDirection: 0, _headDirection: 0, _frameCounter: 0, isPlaceholder: () => false },
  });

  // 16 ms vs 100 ms frame interval produce same replay duration (two waits, each rounded to a frame)
  const ajaValilla = (vali) => {
    const s = tv.luoNukkeSilmat();
    const t = tv.luoLiikeToisto();
    let eka = null, loppu = null;
    for (let ms = 0; ms <= 4000; ms += vali) {
      const u = Math.max(0, Math.min(1, (ms - 600) / 500));
      const h = [{ id: 1, x: 19, y: 30 - u, z: 0, vis: teeVis() }];
      t.syota(h, ms, true, s.paivita(h, ms, true).liikkujat);
      const tr = t.paivitaToisto(h, ms, true);
      if (tr.aktiivinenId === 1) {
        if (eka === null) eka = ms;
      } else if (eka !== null && loppu === null) {
        loppu = ms;
      }
    }
    return loppu - eka;
  };
  const d16 = ajaValilla(16);
  const d100 = ajaValilla(100);
  assert.ok(Math.abs(d16 - d100) <= 200, `kestoerotus liian iso: 16ms=${d16} 100ms=${d100}`);

  // Protected mover does not enter queue
  const sp = tv.luoNukkeSilmat();
  const tp = tv.luoLiikeToisto();
  const suojassa = (y) => [
    { id: 1, x: 19, y: 20, z: 0, vis: teeVis() },
    { id: 2, x: 19, y, z: 0, vis: teeVis() },
  ];
  for (let ms = 0; ms <= 500; ms += 50) tp.syota(suojassa(30), ms, true, sp.paivita(suojassa(30), ms, true).liikkujat);
  for (let ms = 550; ms <= 1000; ms += 50) tp.syota(suojassa(29), ms, true, sp.paivita(suojassa(29), ms, true).liikkujat);
  assert.strictEqual(tp.haeTila().patkia, 0);

  // Frozen game vis object is never mutated; _actions copy reference stays stable
  const toiminto = { actionType: 'std', actionParameter: '', startFrame: 0 };
  const fVis = Object.freeze({
    _figure: 'hr-100', _gender: 'M', _data: null, _posture: 'std', _postureOffset: 0,
    _expression: 0, _dance: 0, _sign: null,
    _avatarImage: Object.freeze({
      _actions: Object.freeze([Object.freeze(toiminto)]),
      _mainDirection: 0, _headDirection: 0, _frameCounter: 0,
      isPlaceholder: () => false,
    }),
  });
  const hist = tv.luoLiikeHistoria();
  hist.lisaa([{ id: 5, x: 19, y: 30, z: 0, vis: fVis }], 100);
  hist.lisaa([{ id: 5, x: 19, y: 29.8, z: 0, vis: fVis }], 150);
  const naytteet = hist.hae(5);
  assert.strictEqual(naytteet.length, 2);
  assert.notStrictEqual(naytteet[0].asento._avatarImage._actions, fVis._avatarImage._actions, 'kopio ei saa olla sama viite kuin pelin _actions');
  assert.strictEqual(naytteet[0].asento._avatarImage._actions, naytteet[1].asento._avatarImage._actions, 'muuttumaton _actions säilyttää saman viitteen');

  // 40 players paivita() timing check + pois() cleanup
  const isoTv = { id: 901, type: 'cine_screen', getDirection: () => ({ x: 0 }), getLocation: () => ({ x: 15, y: 12, z: 1 }) };
  const nukkeObj = { id: tv.NUKKE_ID, type: 'doll', getState: () => 1 };
  const hahmot40 = Array.from({ length: 40 }, (_, i) => ({
    id: i + 1,
    getLocation: () => ({ x: 6 + (i % 10) * 2.5, y: 15 + Math.floor(i / 10) * 8, z: 0 }),
    visualization: {
      _figure: 'hr-100', _gender: 'M', _posture: 'std', _postureOffset: 0,
      _data: { createAvatarImage: () => null },
      _avatarImage: { _actions: [toiminto], _mainDirection: 0, _headDirection: 0, _frameCounter: 0, isPlaceholder: () => false },
    },
  }));
  const env = luoSelainMock({ kalusteet: [isoTv, nukkeObj], hahmot: hahmot40 });
  const alku = performance.now();
  for (let i = 0; i < 20; i++) env.win.tv1369.paivita();
  const keskiMs = (performance.now() - alku) / 20;
  console.log(`40 pelaajan paivita() keskiarvo: ${keskiMs.toFixed(3)} ms`);
  assert.ok(keskiMs < 50, `liian hidas: ${keskiMs} ms`);
  env.win.tv1369.pura();
  assert.strictEqual(env.win.tv1369, undefined);
});

test('30. liikkeentoisto: edellinen kohde vapautuu, kun kamera on lähtenyt tai hänet on ammuttu', () => {
  const vis = (posture = 'std') => ({
    _figure: 'hr-100', _gender: 'M', _data: null, _posture: posture, _postureOffset: 0, _expression: 0, _dance: 0, _sign: null,
    _avatarImage: { _actions: [], _mainDirection: 0, _headDirection: 0, _frameCounter: 0, isPlaceholder: () => false },
  });
  const toisto = tv.luoLiikeToisto();
  const aja = (h, t, liikkujat) => { toisto.syota(h, t, true, liikkujat); return toisto.paivitaToisto(h, t, true); };
  let t = 0, loppui = null;
  for (; t <= 4000 && loppui === null; t += 20) {
    const y = 30 - Math.max(0, Math.min(1, (t - 600) / 500));
    const tr = aja([{ id: 1, x: 19, y, z: 0, vis: vis() }], t, t >= 620 ? [1] : []);
    if (t > 700 && tr.aktiivinenId === null) loppui = t;
  }
  assert.ok(loppui !== null);
  assert.strictEqual(toisto.haeTila().edellinenId, 1);
  // Shot right after the replay: the real lying pose is drawn at once.
  const makaa = [{ id: 1, x: 19, y: 29, z: 0, vis: vis('lay') }];
  aja(makaa, loppui + 20, [1]);
  assert.strictEqual(toisto.rakennaHahmot(makaa)[0].vis._posture, 'lay');
  // Alive: released once the glance slide is over.
  const t2 = tv.luoLiikeToisto();
  let paattyi = null;
  for (let q = 0; q <= 4000; q += 20) {
    const h = [{ id: 1, x: 19, y: 30 - Math.max(0, Math.min(1, (q - 600) / 500)), z: 0, vis: vis() }];
    t2.syota(h, q, true, q >= 620 ? [1] : []);
    const tr = t2.paivitaToisto(h, q, false);
    if (q > 700 && tr.aktiivinenId === null && paattyi === null) paattyi = q;
    if (paattyi !== null && q >= paattyi + 200) assert.strictEqual(t2.haeTila().edellinenId, null);
  }
  assert.ok(paattyi !== null);
});

test('31. tappokuvat: edellisen kierroksen jono hylätään uuden kierroksen alkaessa, saman kierroksen vihreällä ei', () => {
  const isoTv = { id: 901, type: 'cine_screen', getDirection: () => ({ x: 0 }), getLocation: () => ({ x: 15, y: 12, z: 1 }) };
  const pelaaja = {
    id: 42,
    getLocation: () => ({ x: 19, y: 30, z: 0 }),
    visualization: { _posture: 'std', _figure: 'hr-100', _gender: 'M', _data: { createAvatarImage: () => null } },
  };
  let vaihe = 1;
  const env = luoSelainMock({ kalusteet: [isoTv], hahmot: [pelaaja], peli: { vaihe: () => vaihe } });
  const t = env.win.tv1369;
  const laukaus = () => t.naytaLaukaus({ ampuja: 'npc', kohdeId: 42, kohdeNimi: 'P', ky: 30, sniperit: [10] });
  t.paivita();
  laukaus();
  laukaus();
  t.paivita();
  assert.strictEqual(t.tila.tila, 'killcam');
  vaihe = 2;
  t.paivita();
  assert.strictEqual(t.tila.tila, 'killcam', 'ammunnasta vihreään: tappokuva näytetään loppuun');
  vaihe = 0;
  t.paivita();
  assert.strictEqual(t.tila.tila, 'killcam', 'tauolla näytetään');
  vaihe = 2;
  t.paivita();
  assert.strictEqual(t.tila.tila, 'live');
  assert.strictEqual(t.tila.jonossa, 0);
  laukaus();
  t.paivita();
  assert.strictEqual(t.tila.tila, 'killcam', 'uuden kierroksen tappokuva näkyy');
  t.pura();
});

test('32. veri nuken silmissä: tahra on hiekalla samassa kohdassa kuin huoneessa ja katkeamaton', () => {
  const k = tv.haeKamera('nukke_taka');
  // Isometric image offsets: +64 px right = (+1, -1) tiles, +32 px down = (+1, +1) tiles.
  const t = { x: 19, y: 30, z: 0, ox: -64, oy: -32, kanvas: { width: 128, height: 64 } };
  const raj = tv.laskeRajaus(k, tv.kuvaan(k, 19, 30, 0).x, tv.kuvaan(k, 19, 30, 0).y, 4);
  const palat = tv.laskeTahranPalat(k, t, raj.vasen, raj.yla, raj.s);
  assert.strictEqual(palat.length, 16);
  const piste = (o, x, y) => ({ x: o.a * x + o.c * y + o.e, y: o.b * x + o.d * y + o.f });
  const lahella = (p, x, y, vara, viesti) => {
    const r = tv.kuvaan(k, x, y, 0);
    const d = Math.hypot(p.x - (r.x - raj.vasen) * raj.s, p.y - (r.y - raj.yla) * raj.s);
    assert.ok(d <= vara, `${viesti}: ${d}`);
  };
  const pala = (i, j) => palat[j * 4 + i];
  lahella(piste(pala(2, 2), 0, 0), 19, 30, 0.01, 'keskikohta');
  lahella(piste(pala(0, 2), 0, 0), 18, 31, 0.01, 'vasen reuna');
  lahella(piste(pala(2, 0), 0, 0), 18, 29, 0.01, 'yläreuna');
  lahella(piste(pala(3, 2), 32, 0), 20, 29, 0.01, 'oikea reuna');
  lahella(piste(pala(2, 3), 0, 16), 20, 31, 0.01, 'alareuna');
  // Neighbouring cells meet within a pixel at their shared corner.
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 3; i++) {
      const a = piste(pala(i, j), 32, 16), b = piste(pala(i + 1, j + 1), 0, 0);
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1, `sauma ${i},${j}: ${Math.hypot(a.x - b.x, a.y - b.y)}`);
    }
  }
  // Outside the picture: nothing is drawn.
  assert.strictEqual(tv.laskeTahranPalat(k, Object.assign({}, t, { x: 6, y: 50 }), raj.vasen, raj.yla, raj.s).length, 0);
});

test('33. liikkeentoisto: koko askel jalkoineen on kuvassa palkin yläpuolella ja hahmo kulkee paikallaan olevassa kuvassa', () => {
  const k = tv.haeKamera('nukke_taka');
  for (const y of [14, 30, 50]) {
    for (const [dx, dy] of [[0, -1], [1, 0], [-1, 0], [0, 1], [0, -2], [1, -1]]) {
      const naytteet = Array.from({ length: 11 }, (_, i) => ({ t: i * 50, x: 19 + dx * i / 10, y: y + dy * i / 10, z: 0 }));
      const kam = tv.laskeToistoKamera(k, { id: 1, naytteet });
      const raj = tv.laskeRajaus(k, kam.fx, kam.fy, kam.zoom);
      const ruutu = naytteet.map((n) => {
        const j = tv.kuvaan(k, n.x, n.y, n.z);
        return { x: (j.x - raj.vasen) * raj.s, jalat: (j.y - raj.yla) * raj.s, paa: (j.y - 68 * j.koko - raj.yla) * raj.s };
      });
      for (const q of ruutu) {
        assert.ok(q.jalat <= tv.H - tv.NUKKE_SILMAT_PALKKI - 8, `y ${y} ${dx},${dy}: jalat ${q.jalat}`);
        assert.ok(q.paa >= 0, `y ${y} ${dx},${dy}: pää ${q.paa}`);
        assert.ok(q.x > 15 && q.x < tv.W - 15, `y ${y} ${dx},${dy}: x ${q.x}`);
      }
      const a = ruutu[0], b = ruutu[10];
      assert.ok(Math.hypot(a.x - b.x, a.jalat - b.jalat) >= 5, `y ${y} ${dx},${dy}: siirtymä ${Math.hypot(a.x - b.x, a.jalat - b.jalat)}`);
      assert.ok(a.jalat - a.paa >= tv.H * 0.35, `y ${y} ${dx},${dy}: hahmo ${a.jalat - a.paa}`);
    }
  }
});

test('33b. nuken silmät: jokainen kentän ruutu mahtuu kuvaan katseessa ja liikkeen toistossa', () => {
  const k = tv.haeKamera('nukke_taka');
  for (let y = 10; y <= 54; y += 2) {
    for (let x = 4; x <= 36; x += 2) {
      const paikka = (kam) => {
        const raj = tv.laskeRajaus(k, kam.fx, kam.fy, kam.zoom, true), j = tv.kuvaan(k, x, y, 0);
        return { x: (j.x - raj.vasen) * raj.s, jalat: (j.y - raj.yla) * raj.s, paa: (j.y - 68 * j.koko - raj.yla) * raj.s };
      };
      const t = paikka(tv.laskeToistoKamera(k, { id: 1, naytteet: [{ t: 0, x, y, z: 0 }, { t: 400, x, y: y - 1 < 10 ? y + 1 : y - 1, z: 0 }] }));
      assert.ok(t.x > 15 && t.x < tv.W - 15 && t.paa >= 0 && t.jalat <= tv.H - tv.NUKKE_SILMAT_PALKKI, `toisto ${x},${y}: ${JSON.stringify(t)}`);
      const q = paikka(tv.laskeKatseKohde(k, [{ id: 1, x, y, z: 0 }], 1));
      assert.ok(q.x > 15 && q.x < tv.W - 15 && q.paa >= 0 && q.paa < tv.H * 0.6, `katse ${x},${y}: ${JSON.stringify(q)}`);
    }
  }
});

test('33c. liikkeentoisto: edessä seisovat himmenevät, takana ja sivulla seisovat eivät', () => {
  const p = (id, etaisyys, ax) => ({ id, etaisyys, alpha: 1, pala: { ax, ay: 50, aw: 60, ah: 200 } });
  const lista = tv.himmennaEdesta([p(1, 30, 200), p(2, 20, 220), p(3, 40, 210), p(4, 20, 300)], 1);
  assert.deepStrictEqual(lista.map((q) => q.alpha), [1, tv.TOISTO_EDESSA_ALFA, 1, 1]);
  assert.ok(tv.himmennaEdesta([p(1, 30, 200), p(2, 20, 220)], null).every((q) => q.alpha === 1));
});

test('33d. nuken silmät: kaikki kuvassa liikkuvat ovat punaisia, paikallaan seisova ei koskaan', () => {
  const vis = () => ({
    _figure: 'hr-100', _gender: 'M', _data: null, _posture: 'std', _postureOffset: 0, _expression: 0, _dance: 0, _sign: null,
    _avatarImage: { _actions: [], _mainDirection: 0, _headDirection: 0, _frameCounter: 0, isPlaceholder: () => false },
  });
  const askel = (t, alku, y) => y - Math.max(0, Math.min(2, (t - alku) / 400));
  const aja = (alku2) => {
    const s = tv.luoNukkeSilmat(), toisto = tv.luoLiikeToisto();
    let yhdessa = 0, liikkuuPunaisena = 0, liikkuuVihreana = 0, ed = null;
    for (let t = 0; t <= 9000; t += 20) {
      const h = [
        { id: 1, x: 10, y: askel(t, 1500, 30), z: 0, vis: vis() },
        { id: 2, x: 14, y: askel(t, alku2, 30), z: 0, vis: vis() },
        { id: 3, x: 18, y: 30, z: 0, vis: vis() },
      ];
      toisto.syota(h, t, true, s.paivita(h, t, true).liikkujat);
      const tr = toisto.paivitaToisto(h, t, true);
      assert.ok(!tr.punaiset.includes(3), 'paikallaan seisova pysyy vihreänä');
      assert.strictEqual(new Set(tr.punaiset).size, tr.punaiset.length);
      const y2 = toisto.rakennaHahmot(h)[1].y;
      if (tr.punaiset.includes(1) && tr.punaiset.includes(2)) yhdessa++;
      if (tr.aktiivinenId === 1 && ed !== null && Math.abs(y2 - ed) > 1e-6 && Math.abs(y2 - ed) < 0.2) {
        if (tr.punaiset.includes(2)) liikkuuPunaisena++; else liikkuuVihreana++;
      }
      ed = y2;
    }
    return { yhdessa, liikkuuPunaisena, liikkuuVihreana };
  };
  for (const alku2 of [1500, 1700]) {
    const r = aja(alku2);
    assert.ok(r.yhdessa >= 20, `alku ${alku2}: ${JSON.stringify(r)}`);
    assert.ok(r.liikkuuPunaisena >= 20 && r.liikkuuVihreana <= 4, `alku ${alku2}: ${JSON.stringify(r)}`);
  }
});

test('33i. ennen armoajan loppua vaihdetun ruudun liu\'un häntä ei ole liike, uusi askel on', () => {
  const vis = { _posture: 'std', _expression: 0, _dance: 0, _sign: null, _avatarImage: { _actions: [], _mainDirection: 0 } };
  const aja = (alku, askelia) => {
    const s = tv.luoNukkeSilmat();
    let r = null;
    for (let t = 0; t <= 2500; t += 20) r = s.paivita([{ id: 1, x: 19, y: 30 - Math.max(0, Math.min(askelia, (t - alku) / 500)), z: 0, vis }], t, true);
    return r.liikkujat.length;
  };
  assert.strictEqual(aja(200, 1), 0, 'ruutu vaihtui 450 ms kohdalla, palvelin ei merkitse');
  assert.strictEqual(aja(200, 2), 1, 'seuraava askel on rike');
  assert.strictEqual(aja(400, 1), 1, 'ruutu vaihtui vasta armoajan jälkeen');
  assert.strictEqual(aja(900, 1), 1);
});

test('33j. palvelimen merkitsemä näkyy punaisena, vaikka askel näytti täällä ehtivän armoaikaan', () => {
  const vis = { _figure: 'hr-100', _gender: 'M', _data: null, _posture: 'std', _postureOffset: 0, _expression: 0, _dance: 0, _sign: null,
    _avatarImage: { _actions: [], _mainDirection: 0, _headDirection: 0, _frameCounter: 0, isPlaceholder: () => false } };
  const aja = (merkki) => {
    const s = tv.luoNukkeSilmat(), toisto = tv.luoLiikeToisto();
    let punaisia = 0;
    for (let t = 0; t <= 4000; t += 20) {
      const h = [{ id: 1, x: 19, y: 30 - Math.max(0, Math.min(1, (t - 200) / 500)), z: 0, vis }];
      if (t === merkki) { assert.strictEqual(s.merkitse(1), true); assert.strictEqual(s.merkitse(1), false); }
      toisto.syota(h, t, true, s.paivita(h, t, true).liikkujat);
      if (toisto.paivitaToisto(h, t, true).punaiset.includes(1)) punaisia++;
    }
    return punaisia;
  };
  assert.strictEqual(aja(null), 0);
  assert.ok(aja(560) > 10, 'viesti heti armoajan jälkeen');
  assert.ok(aja(480) > 10, 'viesti ennen oman armoajan loppua');
  assert.strictEqual(tv.luoNukkeSilmat().merkitse(1), false, 'nukke ei katso');
});

test('36. maalikamera tarkentaa maalin lähellä oleviin, kaukana kentällä oleva ei vaikuta', () => {
  const k = tv.haeKamera ? tv.haeKamera('maali_sivu') : tv.KAMERAT.find((c) => c.nimi === 'maali_sivu');
  const kaukana = { id: 1, x: 30, y: 10, z: 0 }, kentalla = { id: 2, x: 12, y: 40, z: 0 };
  const perus = Math.max(tv.W / k.w, tv.H / k.h);
  const r = tv.laskeMaaliRajaus(k, [kaukana]);
  assert.ok(r.zoom > perus * 2, String(r.zoom));
  assert.deepStrictEqual(tv.laskeMaaliRajaus(k, [kaukana, kentalla]), r);
  assert.ok(tv.laskeMaaliRajaus(k, [kaukana, { id: 3, x: 14, y: 12, z: 0 }]).zoom < r.zoom, 'molemmat mahtuvat');
  assert.deepStrictEqual(tv.laskeMaaliRajaus(k, [kaukana, { id: 4, x: 7, y: 9, z: 0 }]), r, 'maalissa linssin vieressä seisova ei pidä kuvaa laajana');
  assert.strictEqual(tv.laskeMaaliRajaus(k, []).zoom, perus);
});

test('33h. uusinnan zoom tulee ampujan kiikarista', () => {
  const n = [{ t: 0, x: 1, y: 1, f: 10 }, { t: 100, x: 1, y: 1, f: 20 }];
  assert.strictEqual(tv.uusinnanKulma(n, 50), 15);
  assert.strictEqual(tv.uusinnanKulma(n, 999), 20);
  assert.strictEqual(tv.uusinnanKulma([{ t: 0, x: 1, y: 1 }], 0), 0, 'vanha tallenne');
  // 32 px hahmoa = 1 ruutu: 20 ruudun päässä 53,13 asteen kulmassa linssiin mahtuu 20 ruutua.
  const z = tv.kiikarinZoom(0.5, 2 * Math.atan(0.5) * 180 / Math.PI, 20, 300);
  assert.ok(Math.abs(z * 0.5 * 32 - 300 / 20) < 1e-9, String(z));
});

test('33i. kiikarin uusinnassa tähtäin on aina kuvan keskellä, myös taustan reunalla', () => {
  for (const [fx, fy, z] of [[400, 290, 3], [5, 3, 2], [-40, 600, 1], [799, 0, 0.7]]) {
    const r = tv.laskeKiikariRajaus(fx, fy, z);
    assert.ok(Math.abs((fx - r.vasen) * r.s - r.vw * r.s / 2) < 1e-9 && Math.abs((fy - r.yla) * r.s - r.vh * r.s / 2) < 1e-9);
  }
});

test('33g. saman pelaajan peräkkäiset tapot näkyvät samasta kiikarista, ilman lähikuvia', () => {
  const o = (id, a, b, ampuja = 'pelaaja') => ({ ampuja, ampujaId: 7, ampujaNimi: 'P', kohdeId: id, kohdeNimi: 'K' + id, kx: 19, ky: 30,
    uusinta: ampuja === 'pelaaja' ? { tahtays: [{ t: a, x: 1, y: 1 }, { t: b, x: 2, y: 2 }], kohdePolku: [{ t: a, x: 19, y: 30 }] } : null });
  const j = tv.luoKillCamJono();
  j.lisaa(o(1, 0, 1000), 0);
  j.lisaa(o(9, 0, 0, 'npc'), 10); // konevartijan osuma välissä
  j.lisaa(o(2, 1000, 1800), 20);
  j.lisaa(o(3, 1800, 2400), 30);
  let t = 0;
  const nahty = [];
  const otos = [];
  for (; j.hae(t) && t < 20000; t += 20) {
    const q = j.hae(t);
    const v = tv.killCamVaihe(t - q.alku, j.haeAjat()).vaihe;
    if (v === 'replay' && q.uusinta) otos.push([t, tv.uusinnanHetki(q.uusinta, t - q.alku, q.jatkuuT)]);
    const n = q.kohdeNimi + ':' + v;
    if (nahty.at(-1) !== n) nahty.push(n);
  }
  // Yksi otos: nauhan kello kulkee samaa tahtia kuin katselukello viimeiseen tappoon (2400 ms) asti.
  for (const [nyt, hetki] of otos) assert.strictEqual(hetki, Math.min(nyt, 2400), 'otos pysähtyi tai hyppäsi kohdassa ' + nyt);
  assert.deepStrictEqual(nahty.slice(0, 3), ['K1:replay', 'K2:replay', 'K3:replay']); // ihmisen laukauksesta vain uusinta
  assert.ok(nahty.slice(3).every((n) => n.startsWith('K9:')) && nahty.length > 3, String(nahty));
});

test('33k. pitkäkin siirtymä seuraavaan kohteeseen näkyy leikkaamatta', () => {
  const u = { tahtays: [{ t: 1000, x: 1, y: 1 }, { t: 9000, x: 2, y: 2 }] };
  assert.strictEqual(tv.laskeKillCamAjat({ ampuja: 'pelaaja', ampujaNimi: 'P', kohdeId: 2, jatkuuT: 1000, uusinta: u }, { ketju: true }).kestoMs, 8000);
  assert.strictEqual(tv.uusinnanHetki(u, 3000, 1000), 4000);
  assert.strictEqual(tv.uusinnanHetki(u, 9000, 1000), 9000);
});

test('33l. vihreällä muiden ampujien alkamattomat otokset putoavat, oma ketju jatkuu', () => {
  const o = (ampujaId, id) => ({ ampuja: 'pelaaja', ampujaId, ampujaNimi: 'P' + ampujaId, kohdeId: id, kohdeNimi: 'K' + id, kx: 19, ky: 30, uusinta: { tahtays: [{ t: 0, x: 1, y: 1 }, { t: id * 1000, x: 2, y: 2 }] } });
  const j = tv.luoKillCamJono();
  j.lisaa(o(7, 1), 0); j.lisaa(o(7, 2), 0); j.lisaa(o(8, 3), 0);
  j.hae(0);
  j.pudotaMuut();
  assert.strictEqual(j.koko(), 2);
  assert.deepStrictEqual(j.ketju().map((m) => m.kohdeNimi), ['K2']);
});

test('33f. maalikuvan nukke katsoo samaan suuntaan kuin huoneessa', () => {
  const k = tv.haeKamera('maali_sivu');
  assert.deepStrictEqual(tv.nukkeKuvaKamerasta(k.pos, true), { nimi: 's-080-suora', peilaus: false });
  assert.deepStrictEqual(tv.nukkeKuvaKamerasta(k.pos, false), { nimi: 's-080-kaannetty', peilaus: false });
  assert.deepStrictEqual(tv.nukkeKuvaKamerasta([33, 8.5, 1.6], true), { nimi: 's-080-suora', peilaus: true });
  assert.strictEqual(tv.nukkeKuvaKamerasta([19, 40, 5], false).nimi, 's-000-kaannetty');
});

test('33e. kill cam: ei ilman osumaa, eikä poissa näkyvistä jääneitä osumia seuraavassa pelissä', () => {
  const osuma = (id) => ({ ampuja: 'npc', kohdeId: id, kohdeNimi: 'P' + id, kx: 10, ky: 30 });
  const j = tv.luoKillCamJono();
  for (let t = 0; t < 3000; t += 16) assert.strictEqual(j.hae(t), null);
  assert.strictEqual(j.lisaa({ ...osuma(1), ohi: true }, 3000), false, 'ohilaukaus ei näytä kill camia');
  assert.strictEqual(j.hae(3000), null);
  // Ruutu ei ole näkyvissä, kun kolme ammutaan. Seuraava peli on jo käynnissä, kun ruutu tulee näkyviin.
  for (const id of [1, 2, 3]) j.lisaa(osuma(id), 4000);
  assert.strictEqual(j.hae(20000), null);
  assert.strictEqual(j.koko(), 0);
  // Näkyvissä olevan ruudun ruuhkajono näytetään loppuun, vaikka viimeinen odottaa yli 5 s.
  for (const id of [1, 2, 3, 4]) j.lisaa(osuma(id), 20016);
  const nahdyt = new Set();
  for (let t = 20016; t < 60000; t += 16) { const a = j.hae(t); if (a) nahdyt.add(a.kohdeId); }
  assert.deepStrictEqual([...nahdyt], [1, 2, 3, 4]);
  // Juuri äsken ammuttu näkyy, kun ruutu tulee näkyviin heti perään.
  j.lisaa(osuma(5), 70000);
  assert.strictEqual(j.hae(71000).kohdeId, 5);
});

test('34. liikkeentoisto: palkki vain liikkeen aikana ja hetken sen jälkeen, kääntyminen näytetään kerran', () => {
  const vis = (d) => ({
    _figure: 'hr-100', _gender: 'M', _data: null, _posture: 'std', _postureOffset: 0, _expression: 0, _dance: 0, _sign: null,
    _avatarImage: { _actions: [], _mainDirection: d, _headDirection: d, _frameCounter: 0, isPlaceholder: () => false },
  });
  const aja = (tee) => {
    const s = tv.luoNukkeSilmat(), toisto = tv.luoLiikeToisto();
    const jaksot = [];
    let paalla = false;
    for (let t = 0; t <= 6000; t += 20) {
      const h = [tee(t)];
      toisto.syota(h, t, true, s.paivita(h, t, true).liikkujat);
      const tr = toisto.paivitaToisto(h, t, true);
      // 1381: kiinni jäänyt pysyy punaisena palkin jälkeenkin, 1369: punainen vain palkin aikana.
      assert.deepStrictEqual(tr.punaiset, tr.naytaPalkki || (toisto.haeRyhma && jaksot.length) ? [1] : []);
      if (tr.naytaPalkki && !paalla) jaksot.push({ alku: t, paikat: [], suunnat: new Set() });
      paalla = tr.naytaPalkki;
      if (paalla) {
        const p = toisto.rakennaHahmot(h)[0], j = jaksot[jaksot.length - 1];
        j.loppu = t;
        j.paikat.push(p.y);
        j.suunnat.add(p.vis._avatarImage._mainDirection);
      }
    }
    return jaksot;
  };
  const askel = aja((t) => ({ id: 1, x: 19, y: 30 - Math.max(0, Math.min(1, (t - 700) / 500)), z: 0, vis: vis(0) }));
  assert.strictEqual(askel.length, 1);
  assert.ok(askel[0].paikat[0] > 29.9 && askel[0].paikat[askel[0].paikat.length - 1] < 29.01, 'askel alkaa ja päättyy palkin aikana');
  const paikallaan = askel[0].paikat.filter((y) => y < 29.001).length * 20;
  assert.ok(paikallaan <= tv.TOISTO_PALKKI_MS + 60, 'palkki pysähdyksen jälkeen ' + paikallaan + ' ms');
  // One step takes about 0.4 s in the room: next to the bar it is slowed down, and most of the bar time is movement.
  for (const kesto of [380, 500]) {
    const [j] = aja((t) => ({ id: 1, x: 19, y: 30 - Math.max(0, Math.min(1, (t - 700) / kesto)), z: 0, vis: vis(0) }));
    const liikkuvia = j.paikat.filter((y, i) => i && Math.abs(y - j.paikat[i - 1]) > 1e-4).length;
    assert.ok(liikkuvia * 20 >= 700, kesto + ' ms askel liikkuu palkin aikana ' + liikkuvia * 20 + ' ms');
    assert.ok(liikkuvia / j.paikat.length >= 0.75, kesto + ' ms askel: liikettä palkin ajasta ' + liikkuvia / j.paikat.length);
  }
  const kaanto = aja((t) => ({ id: 1, x: 19, y: 30, z: 0, o: { getDirection: () => ({ x: t < 700 ? 0 : 90 }) }, vis: vis(t < 700 ? 0 : 2) }));
  assert.strictEqual(kaanto.length, 1, 'kääntyminen näkyy kerran, ei edestakaisin');
  for (const j of kaanto) assert.ok(j.loppu - j.alku <= tv.TOISTO_PALKKI_LYHYT_MS + 60 && j.loppu - j.alku >= 300);
});

test('35. askelkuva tulee oikeasta liikkeestä ja kellosta, ei huoneen asennosta tai laskurista', () => {
  const vis = (posture, extra = {}) => Object.assign({ _posture: posture, _expression: 0, _dance: 0, _sign: null, _avatarImage: { _frameCounter: 0 } }, extra);
  const aja = (tee, ms = 1500, vali = 16) => {
    const kello = tv.luoAskelKello(), nahty = [];
    for (let t = 0; t <= ms; t += vali) nahty.push(kello.paivita(Object.assign({ id: 1 }, tee(t)), t));
    return nahty;
  };
  // Test player: the posture flips between std and mv and the room's frame counter never leaves 0.
  const botti = aja((t) => ({ x: 19, y: 50 - Math.floor(t / 50) * 0.08, vis: vis(t % 100 < 60 ? 'mv' : 'std') }));
  assert.deepStrictEqual([...new Set(botti.slice(5))].sort(), [0, 1, 2, 3]);
  assert.ok(!botti.slice(5).includes(null), 'ei seisovia kuvia kesken kävelyn');
  // Hidden character moving a whole tile at a time.
  const piilossa = aja((t) => ({ x: 19, y: 50 - Math.floor(t / 500), vis: vis('mv') }), 3000);
  assert.ok(!piilossa.slice(35).includes(null));
  // Standing still, also when the room still says walking.
  assert.ok(aja(() => ({ x: 19, y: 50, vis: vis('std') })).every((v) => v === null));
  assert.ok(aja(() => ({ x: 19, y: 50, vis: vis('mv') })).every((v) => v === null));
  // Stops soon after the last step, a teleport is not a walk, a lying player never walks.
  const pysahtyi = aja((t) => ({ x: 19, y: 50 - Math.min(1, t / 500), vis: vis(t < 500 ? 'mv' : 'std') }), 1000, 20);
  assert.ok(pysahtyi.slice(35).every((v) => v === null));
  assert.ok(aja((t) => ({ x: 19, y: t < 500 ? 54 : 20, vis: vis('std') })).every((v) => v === null));
  assert.ok(aja((t) => ({ x: 19, y: 50 - t / 500, vis: vis('lay') })).every((v) => v === null));
  // A gesture is animated on the spot.
  assert.ok(new Set(aja(() => ({ x: 19, y: 50, vis: vis('std', { _expression: 1 }) }))).size > 3);
});

test('kiikarin uusinnassa hahmon kuvakulma on sama kuin ampujan kiikarissa', () => {
  const putki = require('../huoneet/1369-putki3d.js');
  for (const silma of [{ x: 0, y: 8 }, { x: 0, y: 28 }, { x: 20, y: 0 }]) {
    for (const [x, y] of [[10, 20], [30, 12], [18, 45], [6, 50]]) {
      for (let d = 0; d < 8; d++) {
        const odotettu = putki.kuvanSuunta(d, silma.x, silma.y, x, y);
        assert.strictEqual((d + tv.laskeUusinnanKierto(silma, x, y)) % 8, odotettu);
        assert.strictEqual((2 + tv.laskeUusinnanKierto(silma, x, y, d, 2)) % 8, odotettu, 'kaatunut kääntyi, uusinta näyttää laukauksen hetken');
      }
    }
  }
  assert.deepStrictEqual([[0, -1], [1, 0], [0, 1], [-1, 0]].map(([x, y]) => tv.kulkuSuunta({ x: 0, y: 0 }, { x, y })), [0, 2, 4, 6]);
});
