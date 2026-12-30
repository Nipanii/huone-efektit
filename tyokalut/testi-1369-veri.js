// Testit huoneet/1369-veri.js -skriptille (Node.js, tynkämoottori).
// Ajo: node tyokalut/testi-1369-veri.js
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT_PATH = path.join(ROOT, 'huoneet', '1369-veri.js');
const VERI_JSON_PATH = path.join(ROOT, 'kuvat', '1369', 'veri.json');
const code = fs.readFileSync(SCRIPT_PATH, 'utf8');
const veriJson = JSON.parse(fs.readFileSync(VERI_JSON_PATH, 'utf8'));

// Lammikkokuvien sallittu paletti (#rrggbb)
const SALLITUT_VARIT = new Set([
  '220405', '4a0a0b', '6c0e0f', '881113', 'a61618', 'c61c1e', 'e44448', 'fab4b6',
]);

function kulmaEroAst(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d) * 180 / Math.PI;
}

// Käänteisprojektio ruutukoordinaateista (sx, sy) ruututasoon (dx, dy)
function ruudultaRuudukkoon(sx, sy) {
  return {
    dx: (sx / 32 + sy / 16) / 2,
    dy: (sy / 16 - sx / 32) / 2,
  };
}

// Laskee piirretyn roiskekankaan pikseleiden painopisteen ruututasossa
function painopisteKulma(kuva) {
  const c = kuva.c;
  assert(c._data, 'kankaalla ei ole pikselidataa (putImageData puuttuu?)');
  const w = c.width;
  const h = c.height;
  const d = c._data;
  let sumX = 0;
  let sumY = 0;
  let n = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = d[(y * w + x) * 4 + 3];
      if (a > 0) {
        const sx = kuva.ox + x;
        const sy = kuva.oy + y;
        const t = ruudultaRuudukkoon(sx, sy);
        sumX += t.dx;
        sumY += t.dy;
        n++;
      }
    }
  }
  assert(n > 0, 'roiskeessa ei ole yhtään näkyvää pikseliä');
  return {
    kulma: Math.atan2(sumY / n, sumX / n),
    dx: sumX / n,
    dy: sumY / n,
    pikseleita: n,
  };
}

function pikselitMerkkijonona(kuva) {
  const c = kuva.c;
  return `${c.width}x${c.height}:${kuva.ox},${kuva.oy}:` + Buffer.from(c._data).toString('base64');
}

function luoYmparisto({ huone = 1369, scale = 64, puuttuvaKuva = null } = {}) {
  let texUid = 0;
  const tekstuurit = [];
  const kankaat = [];
  const ladatutKuvat = [];
  const oliot = new Map();       // id -> obj
  const kalusteet = [];          // { id, type, loc, dir }
  const ajastimet = new Map();
  let nextTimerId = 1;

  class Vec3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  }

  class FakeTexture {
    constructor(canvas) {
      this.uid = ++texUid;
      this.canvas = canvas;
      this.destroyCalls = 0;
      tekstuurit.push(this);
    }
    static from(canvas) {
      return new FakeTexture(canvas);
    }
    destroy(lahde) {
      this.destroyCalls++;
      this.destroyedWithSource = lahde;
    }
  }

  const alkuTex = new FakeTexture(null);
  tekstuurit.pop(); // älä laske moottorin omaa mallitekstuuria skriptin luomaksi

  function makeCanvas(w = 1, h = 1) {
    const ops = [];
    const c = {
      width: w,
      height: h,
      _ops: ops,
      _data: null,
      getContext: () => ({
        imageSmoothingEnabled: true,
        translate: (x, y) => ops.push(['translate', x, y]),
        scale: (x, y) => ops.push(['scale', x, y]),
        drawImage: (im, dx, dy, dw, dh) => ops.push(['drawImage', im && im._nimi, dx, dy, dw, dh]),
        createImageData: (iw, ih) => ({ width: iw, height: ih, data: new Uint8ClampedArray(iw * ih * 4) }),
        putImageData: (img, dx, dy) => {
          ops.push(['putImageData', img.width, img.height, dx, dy]);
          c._data = new Uint8ClampedArray(img.data);
        },
      }),
    };
    kankaat.push(c);
    return c;
  }

  class FakeImage {
    constructor() {
      this._src = '';
      this.onload = null;
      this.onerror = null;
      this.naturalWidth = 100;
      this.naturalHeight = 60;
      this.width = 100;
      this.height = 60;
      ladatutKuvat.push(this);
    }
    set src(v) {
      this._src = v;
      const m = /\/([^/]+)\.png$/.exec(v);
      const nimi = m ? m[1] : v;
      this._nimi = nimi;
      const info = veriJson.lammikot && veriJson.lammikot[nimi];
      if (info) {
        this.naturalWidth = this.width = info.w;
        this.naturalHeight = this.height = info.h;
      }
      if (puuttuvaKuva && (puuttuvaKuva === '*' || puuttuvaKuva === nimi)) {
        if (this.onerror) this.onerror(new Error('puuttuu ' + nimi));
      } else {
        if (this.onload) this.onload();
      }
    }
    get src() { return this._src; }
  }

  const roomEngine = {
    activeRoomId: huone,
    getRoomInstanceGeometry: () => ({ scale }),
    getLegacyWallGeometry: () => ({ getHeight: () => 99 }), // korkea dummy: veri ei saa käyttää tätä!
    getRoomObjects: (r, cat) => {
      if (cat === 100) return [...oliot.values()];
      return [];
    },
    getRoomObject: (r, id, cat) => (cat === 100 ? (oliot.get(id) || null) : null),
    addRoomObjectUser: (r, id, loc, dir) => {
      const sp = {
        texture: alkuTex,
        offsetX: 0,
        offsetY: 0,
        visible: true,
        flipH: false,
        flipV: false,
        relativeDepth: 0,
        skipMouseHandling: false,
        updateCount: 0,
        increaseUpdateCounter() { this.updateCount++; },
      };
      const vis = {
        sprites: [sp],
        updateSpriteCounter: 0,
        update() {},
      };
      const obj = {
        id,
        loc,
        dir,
        visualization: vis,
        getLocation() { return this.loc; },
        setLocation(l) { this.loc = l; },
      };
      oliot.set(id, obj);
      return true;
    },
    removeRoomObjectUser: (r, id) => {
      oliot.delete(id);
    },
    addFurnitureFloorByTypeName: (r, id, type, loc, dir) => {
      kalusteet.push({ id, type, loc, dir });
      return true;
    },
    removeRoomObjectFloor: (r, id) => {
      const idx = kalusteet.findIndex((k) => k.id === id);
      if (idx >= 0) kalusteet.splice(idx, 1);
    },
    _roomSessionManager: {
      getSession: () => ({
        ownRoomIndex: 1,
        userDataManager: { getUserDataByIndex: () => ({ figure: 'hr-100' }) },
      }),
    },
  };

  const sandbox = {
    window: null,
    document: { createElement: (tag) => (tag === 'canvas' ? makeCanvas() : {}) },
    Image: FakeImage,
    NitroDevTools: { roomEngine },
    kupla: { roomId: () => huone },
    SQUID_VERIKUVAT: 'https://test.invalid/veri/',
    setTimeout: (fn, ms) => {
      const id = nextTimerId++;
      ajastimet.set(id, { fn, ms });
      return id;
    },
    clearTimeout: (id) => { ajastimet.delete(id); },
    console,
    Math, Number, Object, Array, String, JSON, Map, Set, WeakMap, Uint8ClampedArray,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  const suoritaAjastin = () => {
    const first = ajastimet.entries().next();
    if (first.done) return false;
    const [id, t] = first.value;
    ajastimet.delete(id);
    t.fn();
    return true;
  };

  return {
    sandbox,
    roomEngine,
    tekstuurit,
    kankaat,
    ladatutKuvat,
    oliot,
    kalusteet,
    ajastimet,
    suoritaAjastin,
    setScale: (s) => { scale = s; },
    aja: (src = code) => vm.runInNewContext('(function(){' + src + '})()', sandbox, { filename: '1369-veri.js' }),
  };
}

function ajaTestit(src, nimi = 'normaali') {
  const tulokset = [];
  const aja = (avain, fn) => {
    try { fn(); tulokset.push({ avain, ok: true }); }
    catch (err) { tulokset.push({ avain, ok: false, virhe: err.message }); }
  };

  // a) osuma tekee roiskeen ja lammikon oikeaan ruutuun ja korkeuteen
  aja('a', () => {
    const env = luoYmparisto();
    env.aja(src);
    const v = env.sandbox.squidVeri;
    const res = v.osuma(12.5, 8.25, 1.75, { dx: 1, dy: 0 }, 12345);
    assert(res && res.roiske && res.lammikko, 'osuma ei palauttanut roisketta ja lammikkoa');
    const rObj = env.oliot.get(res.roiske.g);
    const lObj = env.oliot.get(res.lammikko.g);
    assert(rObj && lObj, 'oliot puuttuvat huoneesta');
    assert.strictEqual(rObj.loc.x, 12.5);
    assert.strictEqual(rObj.loc.y, 8.25);
    assert.strictEqual(rObj.loc.z, 1.75, 'roiskeen z väärin (käyttikö geometrian korkeutta 99?)');
    assert.strictEqual(lObj.loc.x, 12.5);
    assert.strictEqual(lObj.loc.y, 8.25);
    assert.strictEqual(lObj.loc.z, 1.75, 'lammikon z väärin (käyttikö geometrian korkeutta 99?)');
    assert(lObj.visualization.sprites[0].relativeDepth < rObj.visualization.sprites[0].relativeDepth, 'lammikon pitää olla roiskeen päällä');
    assert.strictEqual(v.maara(), 2);
    assert(!env.ladatutKuvat.some((im) => /roiske/.test(im._src)), 'ei saa ladata vanhoja roiskekuvia');
    // Zoom-koko 32 skaalaa tekstuurin
    env.setScale(32);
    lObj.visualization.update({ scale: 32 });
    assert(lObj.visualization.sprites[0].texture.canvas.width <= Math.ceil(res.lammikko.kuva.c.width / 2) + 1, 'zoom 32 ei skaalannut tekstuuria');
  });

  // b) neljä pääsuuntaa osoittavat oikeaan suuntaan ruututasossa
  aja('b', () => {
    const env = luoYmparisto();
    env.aja(src);
    const v = env.sandbox.squidVeri;
    const tapaukset = [
      { nimi: '+x (oikealle alas)', s: { dx: 3, dy: 0 } },
      { nimi: '+y (vasemmalle alas)', s: { dx: 0, dy: 3 } },
      { nimi: '-y (oikealle ylös)', s: { dx: 0, dy: -4 } },
      { nimi: '-x (vasemmalle ylös)', s: { dx: -5, dy: 0 } },
    ];
    for (let idx = 0; idx < tapaukset.length; idx++) {
      const t = tapaukset[idx];
      const res = v.osuma(10, 10, 0, t.s, 1000 + idx);
      const odotus = Math.atan2(t.s.dy, t.s.dx);
      const mitattu = painopisteKulma(res.roiske.kuva);
      const ero = kulmaEroAst(mitattu.kulma, odotus);
      assert(ero <= 10, `${t.nimi}: kulmaero ${ero.toFixed(2)}° > 10°`);
    }
  });

  // c) leviäminen päättyy täyteen kokoon eikä jätä ajastinta
  aja('c', () => {
    const env = luoYmparisto();
    env.aja(src);
    const v = env.sandbox.squidVeri;
    const res = v.osuma(5, 5, 0, { dx: 1, dy: 0 }, 42);
    assert.strictEqual(res.lammikko.vaihe, 0, 'lammikon pitää alkaa koosta 0');
    assert.strictEqual(env.ajastimet.size, 1, 'levityksen ajastin puuttuu');
    const alkuLeveys = res.lammikko.kuva.c.width;
    let askeleet = 0;
    while (env.ajastimet.size > 0 && askeleet < 10) {
      env.suoritaAjastin();
      askeleet++;
    }
    assert.strictEqual(env.ajastimet.size, 0, 'ajastin jäi päälle leviämisen jälkeen');
    assert.strictEqual(res.lammikko.vaihe, 3, 'lammikko ei päättynyt viimeiseen kokoon (vaihe 3)');
    assert(res.lammikko.kuva.c.width > alkuLeveys, 'lammikko ei kasvanut');
    assert.strictEqual(res.lammikko.kuva.c.width, veriJson.lammikot[res.lammikko.nimi].w, 'lopullinen koko ei ole 1.0');
  });

  // d) tyhjenna poistaa kaikki, pois vapauttaa jokaisen tekstuurin kerran
  aja('d', () => {
    const env = luoYmparisto();
    env.aja(src);
    const v = env.sandbox.squidVeri;
    v.osuma(5, 5, 0, { dx: 1, dy: 0 }, 11);
    v.osuma(6, 7, 0, { dx: 0, dy: 1 }, 22);
    assert.strictEqual(v.maara(), 4);
    v.tyhjenna();
    assert.strictEqual(v.maara(), 0, 'tyhjenna ei poistanut kaikkia');
    assert.strictEqual(env.ajastimet.size, 0, 'tyhjenna jätti ajastimen');
    assert(env.tekstuurit.length > 0, 'ei luotu tekstuureja');
    v.pois();
    for (const t of env.tekstuurit) {
      assert.strictEqual(t.destroyCalls, 1, `tekstuuri ${t.uid} destroy kutsuttu ${t.destroyCalls} kertaa (odotus 1)`);
    }
    assert.strictEqual(env.sandbox.squidVeri, undefined, 'window.squidVeri jäi pois():n jälkeen');
  });

  // e) 100 osumaa: jaettujen lammikkotekstuurien määrä ei kasva, roisketekstuurit vapautuvat
  aja('e', () => {
    const env = luoYmparisto();
    env.aja(src);
    const v = env.sandbox.squidVeri;
    const suunnat = [{ dx: 1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 0, dy: -1 }, { dx: -1, dy: 0 }];
    for (let i = 0; i < 40; i++) {
      v.osuma(i % 20, i % 15, 0, suunnat[i % 4]);
      while (env.ajastimet.size > 0) env.suoritaAjastin();
    }
    v.tyhjenna();
    const elossa40 = env.tekstuurit.filter((t) => t.destroyCalls === 0).length;
    for (let i = 0; i < 100; i++) {
      v.osuma(i % 20, i % 15, 0, suunnat[i % 4]);
      while (env.ajastimet.size > 0) env.suoritaAjastin();
    }
    v.tyhjenna();
    const elossa140 = env.tekstuurit.filter((t) => t.destroyCalls === 0).length;
    assert.strictEqual(elossa140, elossa40, `elossa olevat tekstuurit kasvoivat: ${elossa40} -> ${elossa140}`);
  });

  // f) puuttuva kuva -> hp_blood ja loki
  aja('f', () => {
    const env = luoYmparisto({ puuttuvaKuva: '*' });
    env.aja(src);
    const v = env.sandbox.squidVeri;
    assert(v.loki.some((r) => r.kuvaPuuttuu), 'lokiin ei kirjattu puuttuvaa kuvaa');
    const res = v.osuma(9, 4, 1.2, { dx: 1, dy: 0 });
    assert.strictEqual(res, null);
    assert.strictEqual(env.kalusteet.length, 1, 'hp_blood ei piirtynyt');
    assert.strictEqual(env.kalusteet[0].type, 'hp_blood');
    assert.strictEqual(env.kalusteet[0].loc.z, 1.2, 'hp_blood z väärin');
    assert(v.loki.some((r) => r.hp_blood), 'lokiin ei kirjattu hp_blood varasuunnitelmaa');
  });

  // g) sama lammikkokuva ei tule kahdesti peräkkäin
  aja('g', () => {
    const env = luoYmparisto();
    env.aja(src);
    const v = env.sandbox.squidVeri;
    let edL = null;
    for (let i = 0; i < 50; i++) {
      const res = v.osuma(10, 10, 0, { dx: 1, dy: 0 });
      assert.notStrictEqual(res.lammikko.nimi, edL, `sama lammikko kahdesti peräkkäin: ${edL}`);
      edL = res.lammikko.nimi;
    }
  });

  // h) väärässä huoneessa ei tee mitään
  aja('h', () => {
    const env = luoYmparisto({ huone: 999 });
    const pura = env.aja(src);
    assert.strictEqual(typeof pura, 'function');
    assert.strictEqual(env.sandbox.squidVeri, undefined, 'window.squidVeri luotiin väärässä huoneessa');
    assert.strictEqual(env.ladatutKuvat.length, 0, 'kuvia ladattiin väärässä huoneessa');
    assert.strictEqual(env.oliot.size, 0, 'olioita luotiin väärässä huoneessa');
    assert.strictEqual(env.ajastimet.size, 0, 'ajastimia luotiin väärässä huoneessa');
    pura();
  });

  // i) 72 suuntaa 5 asteen välein: painopisteen kulma ruututasossa poikkeaa enintään 10 astetta
  aja('i', () => {
    const env = luoYmparisto();
    env.aja(src);
    const v = env.sandbox.squidVeri;
    let suurinEro = 0;
    for (let deg = 0; deg < 360; deg += 5) {
      const rad = deg * Math.PI / 180;
      const dx = Math.cos(rad);
      const dy = Math.sin(rad);
      const res = v.osuma(10, 20, 0, { dx, dy }, 5000 + deg);
      const m = painopisteKulma(res.roiske.kuva);
      const ero = kulmaEroAst(m.kulma, rad);
      if (ero > suurinEro) suurinEro = ero;
      assert(ero <= 10, `suunta ${deg}°: painopisteen kulmaero ${ero.toFixed(2)}° > 10°`);
    }
  });

  // j) kaikki 8 sniperiä x kentän 4 kulmaa ja keskikohta: suunta poispäin sniperistä
  aja('j', () => {
    const env = luoYmparisto();
    env.aja(src);
    const v = env.sandbox.squidVeri;
    const sniperit = [[0, 5], [0, 12], [0, 20], [0, 25], [0, 34], [11, 0], [15, 0], [19, 0]];
    const kohteet = [[5, 10], [23, 10], [5, 40], [23, 40], [14, 25]];
    let n = 0;
    for (const [sx, sy] of sniperit) {
      for (const [px, py] of kohteet) {
        const dx = px - sx;
        const dy = py - sy;
        const odotus = Math.atan2(dy, dx);
        const res = v.osuma(px, py, 0, { dx, dy }, 9000 + n++);
        const m = painopisteKulma(res.roiske.kuva);
        const ero = kulmaEroAst(m.kulma, odotus);
        const dot = m.dx * dx + m.dy * dy;
        assert(dot > 0, `sniper [${sx},${sy}] -> [${px},${py}]: dot <= 0`);
        assert(ero <= 10, `sniper [${sx},${sy}] -> [${px},${py}]: kulmaero ${ero.toFixed(2)}° > 10°`);
      }
    }
  });

  // k) sama sniperi ja sama ruutu 5 kertaa: 5 lammikkoa ja 5 roisketta, kaikki roiskeet erilaisia
  aja('k', () => {
    const env = luoYmparisto();
    env.aja(src);
    const v = env.sandbox.squidVeri;
    const lammikot = new Set();
    const roiskeet = new Set();
    const kuvat = new Set();
    for (let i = 0; i < 5; i++) {
      const res = v.osuma(14, 25, 0, { dx: 14, dy: 20 });
      lammikot.add(res.lammikko.g);
      roiskeet.add(res.roiske.g);
      kuvat.add(pikselitMerkkijonona(res.roiske.kuva));
    }
    assert.strictEqual(lammikot.size, 5, 'ei syntynyt 5 erillistä lammikkoa');
    assert.strictEqual(roiskeet.size, 5, 'ei syntynyt 5 erillistä roisketta');
    assert.strictEqual(kuvat.size, 5, 'roiskeet eivät ole kaikki erilaisia');
    assert.strictEqual(v.maara(), 10, 'huoneessa ei ole 10 verioliota');
  });

  // l) alfa vain 0 tai 255 ja värit lammikkokuvien paletista (+ ilman suuntaa toimii)
  aja('l', () => {
    const env = luoYmparisto();
    env.aja(src);
    const v = env.sandbox.squidVeri;
    const testit = [
      { s: { dx: 1, dy: 0 }, siemen: 101 },
      { s: { dx: -2, dy: 3 }, siemen: 202 },
      { s: null, siemen: 303 },
    ];
    for (const t of testit) {
      const res = v.osuma(10, 10, 0, t.s, t.siemen);
      const d = res.roiske.kuva.c._data;
      assert(d && d.length > 0, 'pikselidata puuttuu');
      let nakyvia = 0;
      for (let i = 0; i < d.length; i += 4) {
        const a = d[i + 3];
        assert(a === 0 || a === 255, `väärä alfa ${a} (sallittu vain 0 tai 255)`);
        if (a === 255) {
          nakyvia++;
          const hex = d[i].toString(16).padStart(2, '0')
            + d[i + 1].toString(16).padStart(2, '0')
            + d[i + 2].toString(16).padStart(2, '0');
          assert(SALLITUT_VARIT.has(hex), `vieras väri #${hex} ei ole lammikkokuvien paletissa`);
        }
      }
      assert(nakyvia > 0, 'roiskeessa ei ole näkyviä pikseleitä');
    }
  });

  // m) tyhjenna vapauttaa jokaisen roisketekstuurin (myös usealla zoom-tasolla)
  aja('m', () => {
    const env = luoYmparisto();
    env.aja(src);
    const v = env.sandbox.squidVeri;
    const osumat = [
      v.osuma(10, 10, 0, { dx: 1, dy: 0 }, 701),
      v.osuma(11, 12, 0, { dx: -1, dy: 2 }, 702),
      v.osuma(12, 13, 0, null, 703),
    ];
    // Pakotetaan myös toinen zoom-taso ensimmäiselle roiskeelle
    env.setScale(32);
    osumat[0].roiske.vis.update({ scale: 32 });
    const roiskeTex = osumat.map((o) => o.roiske.vis.sprites[0].texture);
    assert(roiskeTex.every((t) => t && t.destroyCalls === 0), 'roisketekstuurin pitää olla elossa ennen tyhjenna()');
    const ennenTyhj = env.tekstuurit.filter((t) => t.canvas && t.canvas._data).length;
    assert(ennenTyhj >= 3, 'roisketekstuureja puuttuu');
    v.tyhjenna();
    for (const t of env.tekstuurit) {
      if (t.canvas && t.canvas._data) {
        assert.strictEqual(t.destroyCalls, 1, `roisketekstuuri ${t.uid} ei vapautunut tyhjenna():ssa (destroyCalls=${t.destroyCalls})`);
      }
    }
    v.pois();
    for (const t of env.tekstuurit) {
      assert.strictEqual(t.destroyCalls, 1, `tekstuuri ${t.uid} destroy kutsuttu ${t.destroyCalls} kertaa pois():n jälkeen`);
    }
  });

  const ep = tulokset.filter((t) => !t.ok);
  console.log(`[${nimi}] ${tulokset.length - ep.length}/${tulokset.length} ok`);
  for (const t of tulokset) {
    console.log(`  ${t.ok ? 'OK  ' : 'FAIL'} ${t.avain}${t.ok ? '' : ': ' + t.virhe}`);
  }
  return tulokset;
}

// 1) Varsinaiset testit
const paa = ajaTestit(code, '1369-veri');
if (paa.some((t) => !t.ok)) process.exit(1);

// 2) Mutaatiokoe 1: käännä projektion dy:n merkki -> i tai j kaatuu
const mutDy = code.replace('sx: (dx - dy) * 32,', 'sx: (dx + dy) * 32,').replace('sy: (dx + dy) * 16,', 'sy: (dx - dy) * 16,');
assert.notStrictEqual(mutDy, code, 'mutaatio 1 (dy:n merkki) ei osunut koodiin');
const resM1 = ajaTestit(mutDy, 'mutaatio: dy merkki kaannetty');
const ijKaatui = resM1.some((t) => (t.avain === 'i' || t.avain === 'j') && !t.ok);
assert(ijKaatui, 'MUTAATIOVIRHE: dy:n merkin kääntö ei kaatanut testiä i tai j!');

// 3) Mutaatiokoe 2: destroy pois -> d ja m kaatuvat
const mutDestroy = code.replace(/\.destroy\(true\);/g, '; void 0;');
assert.notStrictEqual(mutDestroy, code, 'mutaatio 2 (destroy pois) ei osunut koodiin');
const resM2 = ajaTestit(mutDestroy, 'mutaatio: destroy pois');
const dKaatui = resM2.some((t) => t.avain === 'd' && !t.ok && /destroy kutsuttu 0/.test(t.virhe || ''));
const mKaatui = resM2.some((t) => t.avain === 'm' && !t.ok);
assert(dKaatui && mKaatui, 'MUTAATIOVIRHE: destroy pois ei kaatanut testejä d ja m!');

console.log('Kaikki testit ja molemmat mutaatiokokeet menivät odotetusti.');
