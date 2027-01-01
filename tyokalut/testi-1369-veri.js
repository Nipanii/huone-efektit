// Testit huoneet/1369-veri.js -skriptille (Node.js, tynkämoottori + oikeat PNG-kuvat).
// Ajo: node tyokalut/testi-1369-veri.js
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const zlib = require('zlib');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT_PATH = path.join(ROOT, 'huoneet', '1369-veri.js');
const KUVAT_DIR = path.join(ROOT, 'kuvat', '1369');
const VERI_JSON_PATH = path.join(KUVAT_DIR, 'veri.json');
const code = fs.readFileSync(SCRIPT_PATH, 'utf8');
const veriJson = JSON.parse(fs.readFileSync(VERI_JSON_PATH, 'utf8'));

// Lammikkokuvien sallittu 8 värin paletti (#rrggbb)
const SALLITUT_VARIT = new Set([
  '220405', '4a0a0b', '6c0e0f', '881113', 'a61618', 'c61c1e', 'e44448', 'fab4b6',
]);

// Puhdas Node-PNG-purkaja (8-bit RGBA/RGB, ei ulkoisia riippuvuuksia)
function luePng(tiedosto) {
  const buf = fs.readFileSync(tiedosto);
  assert.strictEqual(buf.slice(0, 8).toString('hex'), '89504e470d0a1a0a', 'ei PNG: ' + tiedosto);
  let pos = 8;
  let width = 0, height = 0, bitDepth = 0, colorType = 0;
  const idats = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.slice(pos + 4, pos + 8).toString('ascii');
    const data = buf.slice(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idats.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }
  assert.strictEqual(bitDepth, 8, 'vain 8-bit PNG tuettu: ' + tiedosto);
  assert(colorType === 6 || colorType === 2, 'vain RGB/RGBA PNG tuettu: ' + tiedosto);
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idats));
  const out = new Uint8ClampedArray(width * height * 4);
  const prev = new Uint8Array(stride);
  const cur = new Uint8Array(stride);
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    if (pa <= pb && pa <= pc) return a;
    if (pb <= pc) return b;
    return c;
  };
  let off = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[off++];
    for (let i = 0; i < stride; i++) {
      const x = raw[off++];
      const a = i >= bpp ? cur[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      let v = x;
      if (filter === 1) v = (x + a) & 255;
      else if (filter === 2) v = (x + b) & 255;
      else if (filter === 3) v = (x + ((a + b) >> 1)) & 255;
      else if (filter === 4) v = (x + paeth(a, b, c)) & 255;
      cur[i] = v;
    }
    for (let x = 0; x < width; x++) {
      const di = (y * width + x) * 4;
      const si = x * bpp;
      out[di] = cur[si];
      out[di + 1] = cur[si + 1];
      out[di + 2] = cur[si + 2];
      out[di + 3] = bpp === 4 ? cur[si + 3] : 255;
    }
    prev.set(cur);
  }
  return { width, height, data: out };
}

const PNG_LAMMIKOT = {};
for (const nimi of Object.keys(veriJson.lammikot)) {
  PNG_LAMMIKOT[nimi] = luePng(path.join(KUVAT_DIR, nimi + '.png'));
}
const PNG_ROISKEET = {};
for (const nimi of Object.keys(veriJson.roiskeet)) {
  PNG_ROISKEET[nimi] = luePng(path.join(KUVAT_DIR, nimi + '.png'));
}

function kulmaEroAst(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d) * 180 / Math.PI;
}

// Käänteisprojektio ruutukoordinaateista (sx, sy) ruututasoon (dx, dy)
function ruudultaRuudukkoon(sx, sy) {
  return {
    dx: sx / 64 + sy / 32,
    dy: sy / 32 - sx / 64,
  };
}

// Laskee valitun roiskeruudun pikseleiden painopisteen ja kärkietäisyyden oikeasta PNG:stä
function analysoiRuutu(nimi, deg) {
  const png = PNG_ROISKEET[nimi];
  const f = veriJson.roiskeet[nimi].kulmat[String(deg)];
  assert(png && f, `puuttuva roiskeruutu ${nimi}:${deg}`);
  let sumX = 0, sumY = 0, n = 0, maxR = 0;
  for (let y = 0; y < f.h; y++) {
    for (let x = 0; x < f.w; x++) {
      const a = png.data[((f.y + y) * png.width + (f.x + x)) * 4 + 3];
      if (a > 0) {
        const sx = f.ox + x;
        const sy = f.oy + y;
        const t = ruudultaRuudukkoon(sx, sy);
        sumX += t.dx;
        sumY += t.dy;
        const r = Math.hypot(t.dx, t.dy);
        if (r > maxR) maxR = r;
        n++;
      }
    }
  }
  assert(n > 0, `ruudussa ${nimi}:${deg} ei ole näkyviä pikseleitä`);
  return {
    kulma: Math.atan2(sumY / n, sumX / n),
    dx: sumX / n,
    dy: sumY / n,
    maxR,
    pikseleita: n,
  };
}

function laskeLammikonUlkopuolella(roiskeNimi, deg, lammikkoNimi) {
  const rPng = PNG_ROISKEET[roiskeNimi];
  const f = veriJson.roiskeet[roiskeNimi].kulmat[String(deg)];
  const lPng = PNG_LAMMIKOT[lammikkoNimi];
  const lw = lPng.width, lh = lPng.height;
  const lcx = Math.floor(lw / 2), lcy = Math.floor(lh / 2);
  let total = 0, outside = 0;
  for (let y = 0; y < f.h; y++) {
    for (let x = 0; x < f.w; x++) {
      const a = rPng.data[((f.y + y) * rPng.width + (f.x + x)) * 4 + 3];
      if (a > 0) {
        total++;
        const sx = f.ox + x;
        const sy = f.oy + y;
        const lx = sx + lcx;
        const ly = sy + lcy;
        const alla = lx >= 0 && lx < lw && ly >= 0 && ly < lh
          && lPng.data[(ly * lw + lx) * 4 + 3] > 0;
        if (!alla) outside++;
      }
    }
  }
  return total > 0 ? outside / total : 0;
}

function luoYmparisto({ huone = 1369, scale = 64, puuttuvaKuva = null } = {}) {
  let texUid = 0;
  const tekstuurit = [];
  const kankaat = [];
  const ladatutKuvat = [];
  const oliot = new Map();
  const kalusteet = [];
  const ajastimet = new Map();
  const toistot = new Map();
  const kello = { nyt: 1000000 };
  const fetchKutsut = [];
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
  tekstuurit.pop();

  function makeCanvas(w = 1, h = 1) {
    const ops = [];
    const c = {
      width: w,
      height: h,
      _ops: ops,
      getContext: () => ({
        imageSmoothingEnabled: true,
        drawImage: (...args) => ops.push(['drawImage', ...args]),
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
      const lInfo = veriJson.lammikot && veriJson.lammikot[nimi];
      const rInfo = veriJson.roiskeet && veriJson.roiskeet[nimi];
      const info = lInfo || rInfo;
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

  // Synkroninen mini-thenable testejä varten, jotta osuma() toimii heti ajon jälkeen
  function fakeFetch(url) {
    fetchKutsut.push(url);
    if (puuttuvaKuva === '*' || puuttuvaKuva === 'veri.json') {
      return {
        then() { return this; },
        catch(fn) { fn(new Error('puuttuva veri.json')); return this; },
      };
    }
    const resp = { ok: true, status: 200, json: () => veriJson };
    const wrap = (val) => ({
      then(fn) {
        try { return wrap(fn(val)); }
        catch (err) { return { then() { return this; }, catch(cf) { cf(err); return this; } }; }
      },
      catch() { return this; },
    });
    return wrap(resp);
  }

  const roomEngine = {
    activeRoomId: huone,
    getRoomInstanceGeometry: () => ({ scale }),
    getLegacyWallGeometry: () => ({ getHeight: () => 99 }),
    getRoomObjects: (r, cat) => (cat === 100 ? [...oliot.values()] : []),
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
    removeRoomObjectUser: (r, id) => { oliot.delete(id); },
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
    fetch: fakeFetch,
    Promise: { resolve: (v) => v },
    NitroDevTools: { roomEngine },
    kupla: { roomId: () => huone },
    SQUID_VERIKUVAT: 'https://test.invalid/veri/',
    setTimeout: (fn, ms) => {
      const id = nextTimerId++;
      ajastimet.set(id, { fn, ms });
      return id;
    },
    clearTimeout: (id) => { ajastimet.delete(id); },
    setInterval: (fn, ms) => {
      const id = nextTimerId++;
      toistot.set(id, { fn, ms });
      return id;
    },
    clearInterval: (id) => { toistot.delete(id); },
    Date: { now: () => kello.nyt },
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
    fetchKutsut,
    oliot,
    kalusteet,
    ajastimet,
    suoritaAjastin,
    toistot,
    kello,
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

  // vanha osuma palvelimelta: heti täysikokoinen, sama siemen antaa samat kuvat, ikä lasketaan osumasta
  aja('vanha', () => {
    const env = luoYmparisto();
    env.aja(src);
    const v = env.sandbox.squidVeri;
    assert.strictEqual(v.valmis(), true, 'kuvat ladattu');
    const r1 = v.osuma(6, 12, 0, null, { ika: 60000, siemen: 9 });
    const r2 = v.osuma(6, 12, 0, null, { ika: 60000, siemen: 9 });
    assert.strictEqual(r1.lammikko.vaihe, 3, 'lammikko heti täysi');
    assert.strictEqual(r1.lammikko.nimi, r2.lammikko.nimi);
    assert.strictEqual(r1.roiske.nimi, r2.roiske.nimi);
    assert.strictEqual(r1.roiske.kulmaAst, r2.roiske.kulmaAst);
  });

  // a) osuma tekee roiskeen ja lammikon oikeaan ruutuun ja korkeuteen; arkit ladataan kerran
  aja('a', () => {
    const env = luoYmparisto();
    env.aja(src);
    const v = env.sandbox.squidVeri;
    assert.strictEqual(env.ladatutKuvat.length, 10, 'pitää ladata täsmälleen 6 lammikkoa + 4 roiskearkkia');
    assert.strictEqual(env.fetchKutsut.length, 1, 'veri.json pitää hakea täsmälleen kerran');
    const res = v.osuma(12.5, 8.25, 1.75, { dx: 1, dy: 0 });
    assert(res && res.roiske && res.lammikko, 'osuma ei palauttanut roisketta ja lammikkoa');
    const rObj = env.oliot.get(res.roiske.g);
    const lObj = env.oliot.get(res.lammikko.g);
    assert(rObj && lObj, 'oliot puuttuvat huoneesta');
    assert.strictEqual(rObj.loc.x, 12.5);
    assert.strictEqual(rObj.loc.y, 8.25);
    assert.strictEqual(rObj.loc.z, 1.75, 'roiskeen z väärin');
    assert.strictEqual(lObj.loc.x, 12.5);
    assert.strictEqual(lObj.loc.y, 8.25);
    assert.strictEqual(lObj.loc.z, 1.75, 'lammikon z väärin');
    assert(lObj.visualization.sprites[0].relativeDepth < rObj.visualization.sprites[0].relativeDepth, 'lammikon pitää olla roiskeen päällä');
    assert.strictEqual(v.maara(), 2);
    // Zoom-koko 32 skaalaa tekstuurin
    env.setScale(32);
    lObj.visualization.update({ scale: 32 });
    assert(lObj.visualization.sprites[0].texture.canvas.width <= Math.ceil(res.lammikko.kuva.c.width / 2) + 1, 'zoom 32 ei skaalannut tekstuuria');
    // Toinen osuma ei lataa kuvia uudestaan
    v.osuma(1, 2, 0, { dx: 0, dy: 1 });
    assert.strictEqual(env.ladatutKuvat.length, 10, 'osuma ei saa ladata uusia kuvia');
  });

  // b) neljä pääsuuntaa osoittavat oikeaan suuntaan ruututasossa (oikeista PNG-kuvista)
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
    for (const t of tapaukset) {
      const res = v.osuma(10, 10, 0, t.s);
      const odotus = Math.atan2(t.s.dy, t.s.dx);
      const mitattu = analysoiRuutu(res.roiske.nimi, res.roiske.kulmaAst);
      const ero = kulmaEroAst(mitattu.kulma, odotus);
      assert(ero <= 12, `${t.nimi}: kulmaero ${ero.toFixed(2)}° > 12°`);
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

  // d) tyhjenna poistaa kaikki, pois vapauttaa jokaisen tekstuurin täsmälleen kerran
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

  // d2) veri säilyy kierrosten yli ja katoaa 15 minuutin iässä, vanhin ensin
  aja('d2', () => {
    const env = luoYmparisto();
    env.aja(src);
    const v = env.sandbox.squidVeri;
    const siivoa = () => { for (const t of [...env.toistot.values()]) t.fn(); };
    v.osuma(5, 5, 0, { dx: 1, dy: 0 });
    env.kello.nyt += 10 * 60 * 1000;
    v.osuma(6, 7, 0, { dx: 0, dy: 1 });
    assert.strictEqual(env.toistot.size, 1, 'siivousajastimia pitää olla yksi');
    siivoa();
    assert.strictEqual(v.maara(), 4, 'veri katosi liian aikaisin');
    env.kello.nyt += 5 * 60 * 1000;
    siivoa();
    assert.strictEqual(v.maara(), 2, 'vanhin veri ei kadonnut 15 minuutissa');
    env.kello.nyt += 10 * 60 * 1000;
    siivoa();
    assert.strictEqual(v.maara(), 0, 'toinen veri ei kadonnut');
    assert.strictEqual(env.toistot.size, 0, 'siivousajastin jäi päälle');
    v.osuma(5, 5, 0, null);
    v.pois();
    assert.strictEqual(env.toistot.size, 0, 'pois jätti siivousajastimen');
  });

  // e) 100 osumaa: jaettujen tekstuurien määrä ei kasva (enintään 24 lammikko- + 16 roisketekstuuria)
  aja('e', () => {
    const env = luoYmparisto();
    env.aja(src);
    const v = env.sandbox.squidVeri;
    const suunnat = [{ dx: 1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 0, dy: -1 }, { dx: -1, dy: 0 }];
    // Lämmitä kaikki 4 suuntaa (6 lammikkoa x 4 kokoa + 4 roisketta x 4 suuntaa = max 40 tekstuuria)
    for (let i = 0; i < 100; i++) {
      v.osuma(i % 20, i % 15, 0, suunnat[i % 4]);
      while (env.ajastimet.size > 0) env.suoritaAjastin();
    }
    const maara100 = env.tekstuurit.length;
    assert(maara100 <= 40, `liikaa jaettuja tekstuureja 4 suunnalle: ${maara100} > 40`);
    for (let i = 0; i < 100; i++) {
      v.osuma(i % 20, i % 15, 0, suunnat[i % 4]);
      while (env.ajastimet.size > 0) env.suoritaAjastin();
    }
    const maara200 = env.tekstuurit.length;
    assert.strictEqual(maara200, maara100, `tekstuurien määrä kasvoi: ${maara100} -> ${maara200}`);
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

  // g) sama lammikkokuva eikä sama roiskelähde ei tule kahdesti peräkkäin
  aja('g', () => {
    const env = luoYmparisto();
    env.aja(src);
    const v = env.sandbox.squidVeri;
    let edL = null, edR = null;
    for (let i = 0; i < 60; i++) {
      const res = v.osuma(10, 10, 0, { dx: 1, dy: 0 });
      assert.notStrictEqual(res.lammikko.nimi, edL, `sama lammikko kahdesti peräkkäin: ${edL}`);
      assert.notStrictEqual(res.roiske.nimi, edR, `sama roiskelähde kahdesti peräkkäin: ${edR}`);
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

  // i) 72 suuntaa 5 asteen välein: valitun kuvan suihkun painopiste ruututasossa <= 12° pyydetystä (oikeista PNG-kuvista)
  aja('i', () => {
    const env = luoYmparisto();
    env.aja(src);
    const v = env.sandbox.squidVeri;
    let suurinEro = 0;
    for (let deg = 0; deg < 360; deg += 5) {
      const rad = deg * Math.PI / 180;
      const dx = Math.cos(rad);
      const dy = Math.sin(rad);
      const res = v.osuma(10, 20, 0, { dx, dy });
      const m = analysoiRuutu(res.roiske.nimi, res.roiske.kulmaAst);
      const ero = kulmaEroAst(m.kulma, rad);
      if (ero > suurinEro) suurinEro = ero;
      assert(ero <= 12, `suunta ${deg}° (${res.roiske.nimi}:${res.roiske.kulmaAst}): painopisteen kulmaero ${ero.toFixed(2)}° > 12°`);
    }
  });

  // j) kaikki 8 sniperiä x kentän 4 kulmaa ja keskikohta: suunta poispäin sniperistä
  aja('j', () => {
    const env = luoYmparisto();
    env.aja(src);
    const v = env.sandbox.squidVeri;
    const sniperit = [[0, 5], [0, 12], [0, 20], [0, 25], [0, 34], [11, 0], [15, 0], [19, 0]];
    const kohteet = [[5, 10], [23, 10], [5, 40], [23, 40], [14, 25]];
    for (const [sx, sy] of sniperit) {
      for (const [px, py] of kohteet) {
        const dx = px - sx;
        const dy = py - sy;
        const odotus = Math.atan2(dy, dx);
        const res = v.osuma(px, py, 0, { dx, dy });
        const m = analysoiRuutu(res.roiske.nimi, res.roiske.kulmaAst);
        const ero = kulmaEroAst(m.kulma, odotus);
        const dot = m.dx * dx + m.dy * dy;
        assert(dot > 0, `sniper [${sx},${sy}] -> [${px},${py}]: dot <= 0`);
        assert(ero <= 12, `sniper [${sx},${sy}] -> [${px},${py}]: kulmaero ${ero.toFixed(2)}° > 12°`);
      }
    }
  });

  // k) sama sniperi ja sama ruutu 5 kertaa: 5 omaa lammikkoa ja 5 omaa roisketta, peräkkäiset eroavat
  aja('k', () => {
    const env = luoYmparisto();
    env.aja(src);
    const v = env.sandbox.squidVeri;
    const lammikot = new Set();
    const roiskeet = new Set();
    let edL = null, edR = null;
    for (let i = 0; i < 5; i++) {
      const res = v.osuma(14, 25, 0, { dx: 14, dy: 20 });
      lammikot.add(res.lammikko.g);
      roiskeet.add(res.roiske.g);
      assert.notStrictEqual(res.lammikko.nimi, edL, 'peräkkäiset lammikot samoja');
      assert.notStrictEqual(res.roiske.nimi, edR, 'peräkkäiset roiskeet samoja');
      edL = res.lammikko.nimi;
      edR = res.roiske.nimi;
    }
    assert.strictEqual(lammikot.size, 5, 'ei syntynyt 5 erillistä lammikkoa');
    assert.strictEqual(roiskeet.size, 5, 'ei syntynyt 5 erillistä roisketta');
    assert.strictEqual(v.maara(), 10, 'huoneessa ei ole 10 verioliota');
  });

  // l) oikeissa PNG-kuvissa alfa vain 0 tai 255, enintään 8 väriä samasta paletista, ei vihreää; ilman suuntaa toimii
  aja('l', () => {
    const kaikissa = { ...PNG_LAMMIKOT, ...PNG_ROISKEET };
    for (const [kuvaNimi, png] of Object.entries(kaikissa)) {
      const varit = new Set();
      const d = png.data;
      for (let i = 0; i < d.length; i += 4) {
        const a = d[i + 3];
        assert(a === 0 || a === 255, `${kuvaNimi}: väärä alfa ${a}`);
        if (a === 255) {
          const hex = d[i].toString(16).padStart(2, '0')
            + d[i + 1].toString(16).padStart(2, '0')
            + d[i + 2].toString(16).padStart(2, '0');
          assert(SALLITUT_VARIT.has(hex), `${kuvaNimi}: vieras väri #${hex}`);
          assert(!(d[i + 1] > d[i] && d[i + 1] > d[i + 2]), `${kuvaNimi}: vihreä pikseli #${hex}`);
          varit.add(hex);
        }
      }
      assert(varit.size > 0 && varit.size <= 8, `${kuvaNimi}: väärä värimäärä ${varit.size}`);
    }
    // Ilman suuntaa: satunnainen kulma kelpaa
    const env = luoYmparisto();
    env.aja(src);
    const res = env.sandbox.squidVeri.osuma(10, 10, 0, null);
    assert(res && res.roiske && res.roiske.kulmaAst % 15 === 0, 'ilman suuntaa ei valinnut 15° kulmaa');
  });

  // m) tyhjenna jättää yhteiset tekstuurit eloon, pois vapauttaa jokaisen täsmälleen kerran (myös zoom 32)
  aja('m', () => {
    const env = luoYmparisto();
    env.aja(src);
    const v = env.sandbox.squidVeri;
    const osumat = [
      v.osuma(10, 10, 0, { dx: 1, dy: 0 }),
      v.osuma(11, 12, 0, { dx: -1, dy: 2 }),
      v.osuma(12, 13, 0, null),
    ];
    env.setScale(32);
    osumat[0].roiske.vis.update({ scale: 32 });
    assert(env.tekstuurit.every((t) => t.destroyCalls === 0), 'yhteinen tekstuuri ei saa tuhoutua ennen pois()');
    v.tyhjenna();
    assert(env.tekstuurit.every((t) => t.destroyCalls === 0), 'tyhjenna() ei saa tuhota yhteisiä tekstuureja');
    v.pois();
    for (const t of env.tekstuurit) {
      assert.strictEqual(t.destroyCalls, 1, `tekstuuri ${t.uid} destroy kutsuttu ${t.destroyCalls} kertaa pois():n jälkeen`);
    }
  });

  // p) uusintaa odottavan uhrin veri: piilossa huoneessa, mutta kaukoputken ja TV:n listassa; näkyviin samalla kutsulla
  aja('p', () => {
    const env = luoYmparisto();
    env.aja(src);
    const v = env.sandbox.squidVeri;
    if (!v.piilota) return; // vain huone 1381
    const a = v.osuma(14, 25, 0, { dx: 1, dy: 2 }), b = v.osuma(20, 25, 0, null);
    const nakyy = (q) => q.vis.sprites.some((s) => s && s.visible);
    v.piilota(a.id, true);
    for (const scale of [64, 32, 64]) { env.setScale(scale); a.roiske.vis.update({ scale }); a.lammikko.vis.update({ scale }); }
    assert(!nakyy(a.roiske) && !nakyy(a.lammikko), 'piilotettu veri näkyy');
    assert(nakyy(b.roiske) && nakyy(b.lammikko), 'toisen uhrin veri katosi');
    assert.strictEqual(v.tahrat().length, 4, 'kaukoputken lista muuttui');
    v.piilota(a.id, false);
    assert(nakyy(a.roiske) && nakyy(a.lammikko), 'veri ei palannut');
    v.pois();
  });

  // n) jokaisessa 96 kuvassa suihku yltää 1,8-2,3 ruutuun ja >= 50 % pisaroista keskikokoisen lammikon ulkopuolella
  aja('n', () => {
    // Tarkista myös lammikoiden leveys 66-86 px
    for (const [lNimi, info] of Object.entries(veriJson.lammikot)) {
      assert(info.w >= 66 && info.w <= 86, `${lNimi}: leveys ${info.w} ei ole 66-86 px`);
    }
    const keskikokoinen = 'lammikko4';
    let laskuri = 0;
    for (const rNimi of Object.keys(veriJson.roiskeet)) {
      const kulmat = Object.keys(veriJson.roiskeet[rNimi].kulmat);
      assert.strictEqual(kulmat.length, 24, `${rNimi}: pitäisi olla 24 kulmaa`);
      for (const degS of kulmat) {
        const deg = Number(degS);
        const a = analysoiRuutu(rNimi, deg);
        assert(a.maxR >= 1.8 && a.maxR <= 2.3, `${rNimi}:${deg}° kärkietäisyys ${a.maxR.toFixed(3)} ei ole 1.8-2.3 ruutua`);
        const ulko = laskeLammikonUlkopuolella(rNimi, deg, keskikokoinen);
        assert(ulko >= 0.5, `${rNimi}:${deg}° vain ${(ulko * 100).toFixed(1)}% pikseleistä lammikon ulkopuolella (< 50%)`);
        laskuri++;
      }
    }
    assert.strictEqual(laskuri, 96, `pitäisi tarkistaa 96 kuvaa, oli ${laskuri}`);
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

// 2) Mutaatiokoe 1: kierron etumerkki käännetty -> i kaatuu
const mutRot = code.replace(
  'Math.atan2(Number(suunta.dy || 0), Number(suunta.dx || 0))',
  'Math.atan2(-Number(suunta.dy || 0), Number(suunta.dx || 0))'
);
assert.notStrictEqual(mutRot, code, 'mutaatio 1 (kierron etumerkki) ei osunut koodiin');
const resM1 = ajaTestit(mutRot, 'mutaatio: kierron etumerkki kaannetty');
const iKaatui = resM1.some((t) => t.avain === 'i' && !t.ok);
assert(iKaatui, 'MUTAATIOVIRHE: kierron etumerkin kääntö ei kaatanut testiä i!');

// 3) Mutaatiokoe 2: destroy pois -> d ja m kaatuvat
const mutDestroy = code.replace(/\.destroy\(true\);/g, '; void 0;');
assert.notStrictEqual(mutDestroy, code, 'mutaatio 2 (destroy pois) ei osunut koodiin');
const resM2 = ajaTestit(mutDestroy, 'mutaatio: destroy pois');
const dKaatui = resM2.some((t) => t.avain === 'd' && !t.ok && /destroy kutsuttu 0/.test(t.virhe || ''));
const mKaatui = resM2.some((t) => t.avain === 'm' && !t.ok);
assert(dKaatui && mKaatui, 'MUTAATIOVIRHE: destroy pois ei kaatanut testejä d ja m!');

console.log('Kaikki testit ja molemmat mutaatiokokeet menivät odotetusti.');
