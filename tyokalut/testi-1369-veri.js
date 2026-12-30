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
    const ctx = {
      imageSmoothingEnabled: true,
      translate: (x, y) => ops.push(['translate', x, y]),
      scale: (x, y) => ops.push(['scale', x, y]),
      drawImage: (im, dx, dy, dw, dh) => ops.push(['drawImage', im && im._nimi, dx, dy, dw, dh]),
    };
    const c = {
      width: w,
      height: h,
      _ops: ops,
      getContext: () => ctx,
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
      const info = (veriJson.lammikot && veriJson.lammikot[nimi]) || (veriJson.roiskeet && veriJson.roiskeet[nimi]);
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
    Math, Number, Object, Array, String, JSON, Map, Set, WeakMap,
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
    const res = v.osuma(12.5, 8.25, 1.75, { dx: 1, dy: 0 });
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
    // Zoom-koko 32 skaalaa offsetit puoliksi
    env.setScale(32);
    lObj.visualization.update({ scale: 32 });
    assert(lObj.visualization.sprites[0].texture.canvas.width <= Math.ceil(res.lammikko.kuva.c.width / 2) + 1, 'zoom 32 ei skaalannut tekstuuria');
  });

  // b) neljä suuntaa valitsevat oikean kuvan ja peilauksen
  aja('b', () => {
    const env = luoYmparisto();
    env.aja(src);
    const v = env.sandbox.squidVeri;
    const tapaukset = [
      { nimi: '+x (oikealle alas)', s: { dx: 3, dy: 1 }, odotusLista: ['roiske1', 'roiske2'], odotusPeili: false },
      { nimi: '+y (vasemmalle alas)', s: { dx: 1, dy: 3 }, odotusLista: ['roiske1', 'roiske2'], odotusPeili: true },
      { nimi: '-y (oikealle ylös)', s: { dx: 0, dy: -4 }, odotusLista: ['roiske3', 'roiske4'], odotusPeili: false },
      { nimi: '-x (vasemmalle ylös)', s: { dx: -5, dy: 2 }, odotusLista: ['roiske3', 'roiske4'], odotusPeili: true },
    ];
    for (const t of tapaukset) {
      const res = v.osuma(10, 10, 0, t.s);
      assert(t.odotusLista.includes(res.roiske.nimi), `${t.nimi}: väärä kuva ${res.roiske.nimi}`);
      assert.strictEqual(res.roiske.peilaa, t.odotusPeili, `${t.nimi}: väärä peilaus (${res.roiske.peilaa} !== ${t.odotusPeili})`);
      const onScaleFlip = res.roiske.kuva.c._ops.some((op) => op[0] === 'scale' && op[1] === -1);
      assert.strictEqual(onScaleFlip, t.odotusPeili, `${t.nimi}: kankaan peilauspiirto väärin`);
      const info = veriJson.roiskeet[res.roiske.nimi];
      const odotusOx = t.odotusPeili ? -(info.w - info.ox) : -info.ox;
      assert.strictEqual(res.roiske.vis.sprites[0].offsetX, odotusOx, `${t.nimi}: offsetX väärin`);
    }
  });

  // c) leviäminen päättyy täyteen kokoon eikä jätä ajastinta
  aja('c', () => {
    const env = luoYmparisto();
    env.aja(src);
    const v = env.sandbox.squidVeri;
    const res = v.osuma(5, 5, 0, { dx: 1, dy: 0 });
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
    v.osuma(5, 5, 0, { dx: 1, dy: 0 });
    v.osuma(6, 7, 0, { dx: 0, dy: 1 });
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

  // e) 100 osumaa: tekstuurien määrä ei kasva
  aja('e', () => {
    const env = luoYmparisto();
    env.aja(src);
    const v = env.sandbox.squidVeri;
    const suunnat = [{ dx: 1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 0, dy: -1 }, { dx: -1, dy: 0 }];
    for (let i = 0; i < 40; i++) {
      v.osuma(i % 20, i % 15, 0, suunnat[i % 4]);
      while (env.ajastimet.size > 0) env.suoritaAjastin();
    }
    const maara40 = env.tekstuurit.length;
    for (let i = 0; i < 100; i++) {
      v.osuma(i % 20, i % 15, 0, suunnat[i % 4]);
      while (env.ajastimet.size > 0) env.suoritaAjastin();
    }
    assert.strictEqual(env.tekstuurit.length, maara40, `tekstuurit kasvoivat: ${maara40} -> ${env.tekstuurit.length}`);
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

  // g) sama kuva ei tule kahdesti peräkkäin
  aja('g', () => {
    const env = luoYmparisto();
    env.aja(src);
    const v = env.sandbox.squidVeri;
    let edL = null, edR = null;
    for (let i = 0; i < 50; i++) {
      const res = v.osuma(10, 10, 0, { dx: 1, dy: 0 });
      assert.notStrictEqual(res.lammikko.nimi, edL, `sama lammikko kahdesti peräkkäin: ${edL}`);
      assert.notStrictEqual(res.roiske.nimi, edR, `sama roiske kahdesti peräkkäin: ${edR}`);
      edL = res.lammikko.nimi;
      edR = res.roiske.nimi;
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

// 2) Mutaatiokoe 1: peilaus pois -> b kaatuu
const mutPeili = code.replace(/peilaa: true/g, 'peilaa: false');
assert.notStrictEqual(mutPeili, code, 'mutaatio 1 (peilaus pois) ei osunut koodiin');
const resM1 = ajaTestit(mutPeili, 'mutaatio: peilaus pois');
const bKaatui = resM1.some((t) => t.avain === 'b' && !t.ok);
assert(bKaatui, 'MUTAATIOVIRHE: peilaus pois ei kaatanut testiä b!');

// 3) Mutaatiokoe 2: destroy pois -> d kaatuu
const mutDestroy = code.replace(/t\.destroy\(true\);/g, 'void 0;');
assert.notStrictEqual(mutDestroy, code, 'mutaatio 2 (destroy pois) ei osunut koodiin');
const resM2 = ajaTestit(mutDestroy, 'mutaatio: destroy pois');
const dKaatui = resM2.some((t) => t.avain === 'd' && !t.ok && /destroy kutsuttu 0/.test(t.virhe || ''));
assert(dKaatui, 'MUTAATIOVIRHE: destroy pois ei kaatanut testiä d odotetusta syystä!');

console.log('Kaikki testit ja molemmat mutaatiokokeet menivät odotetusti.');
