// Testit huoneet/1259-osumat.js -skriptille (ilman selainta, Node.js).
// Ajo: node tyokalut/testi-1259-osumat.js
'use strict';

const assert = require('assert');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const Ajo = require(path.join(ROOT, 'huoneet', '1259-sim.js'));
const { luoOsumat } = require(path.join(ROOT, 'huoneet', '1259-osumat.js'));

const HUONE = 1259;

function Vec3(x = 0, y = 0, z = 0) {
  this.x = x;
  this.y = y;
  this.z = z;
}

function luoHahmo(id, x, y, z, opt = {}) {
  const arvot = new Map([
    ['figure', opt.figure !== undefined ? opt.figure : 'hr-100-61.hd-180-1'],
    ['figure_posture', opt.posture || 'std'],
  ]);
  let loc = new Vec3(x, y, z);
  let dir = new Vec3(opt.d || 0, 0, 0);
  const sprite = { alpha: opt.alpha !== undefined ? opt.alpha : 255, updates: 0, increaseUpdateCounter() { this.updates++; } };
  const obj = {
    id,
    model: {
      getValue: k => arvot.get(k),
      setValue: (k, v) => arvot.set(k, v),
    },
    getLocation: () => loc,
    setLocation: v => { loc = new Vec3(v.x, v.y, v.z); },
    getDirection: () => dir,
    setDirection: v => { dir = new Vec3(v.x, v.y, v.z); },
    visualization: { sprites: [sprite] },
    _sprite: sprite,
  };
  return obj;
}

function luoTynkaMoottori(hahmot = [], opt = {}) {
  const oliot = new Map();
  for (const h of hahmot) oliot.set(h.id, h);
  const loki = { lisatyt: [], poistetut: [], asennot: [], sijainnit: [] };

  const heightMap = opt.heightMap || {
    validPosition: () => true,
    getTileHeight: () => 0,
  };

  const e = {
    getRoomObjects(huone, kategoria) {
      assert.strictEqual(huone, HUONE);
      assert.strictEqual(kategoria, 100);
      return [...oliot.values()];
    },
    getRoomObject(huone, id, kategoria) {
      if (huone !== HUONE || kategoria !== 100) return null;
      return oliot.get(id) || null;
    },
    addRoomObjectUser(huone, id, loc, dir, headDir, type, figure) {
      if (huone !== HUONE || oliot.has(id)) return false;
      const haamu = luoHahmo(id, loc.x, loc.y, loc.z, { figure, posture: 'std' });
      oliot.set(id, haamu);
      loki.lisatyt.push({ id, x: loc.x, y: loc.y, z: loc.z, figure });
      return true;
    },
    updateRoomObjectUserLocation(huone, id, loc, target, canStand, height, dir, headDir, instant, _a, action) {
      const o = oliot.get(id);
      if (!o || huone !== HUONE) return false;
      o.setLocation(loc);
      if (dir) o.setDirection(dir);
      loki.sijainnit.push({ id, x: loc.x, y: loc.y, z: loc.z, action });
      return true;
    },
    updateRoomObjectUserPosture(huone, id, posture, param) {
      const o = oliot.get(id);
      if (!o || huone !== HUONE) return false;
      o.model.setValue('figure_posture', posture);
      loki.asennot.push({ id, posture, param });
      return true;
    },
    removeRoomObjectUser(huone, id) {
      if (huone !== HUONE) return;
      if (oliot.delete(id)) loki.poistetut.push(id);
    },
    getFurnitureStackingHeightMap(huone) {
      assert.strictEqual(huone, HUONE);
      return heightMap;
    },
  };

  return { e, oliot, loki };
}

function auto(over = {}) {
  return {
    avain: 'oma',
    x: 10,
    y: 23,
    vx: 10,
    vy: 0,
    d: 2,
    pit: 1.5,
    lev: 1.0,
    h: 0,
    ...over,
  };
}

let ajettu = 0;
function testi(nimi, fn) {
  ajettu++;
  fn();
  console.log('OK  ' + nimi);
}

testi('osuma kaataa seisovan hahmon, luo haamun, piilottaa oikean ja palaa lopuksi', () => {
  const h = luoHahmo(1, 10, 23, 0);
  const { e, oliot, loki } = luoTynkaMoottori([h]);
  let autot = [auto({ x: 10, y: 23, vx: 12, vy: 0 })];
  const osumat = luoOsumat({ e, HUONE, Ajo, tila: () => autot });

  osumat.paivita(1000);
  assert.strictEqual(osumat.kaatuneita, 1, 'seisova hahmo ei kaatunut');
  assert.strictEqual(loki.lisatyt.length, 1, 'haamua ei luotu');
  assert.strictEqual(loki.lisatyt[0].id, -1259001, 'haamun id ei alkanut -1259001:stä');
  assert.strictEqual(h._sprite.alpha, 0, 'oikean hahmon alfa ei mennyt nollaan');

  // Auto ajaa pois.
  autot = [];
  osumat.paivita(1500);
  osumat.paivita(2300); // > 1000 + 1150 (max lento)
  const haamu = oliot.get(-1259001);
  assert.ok(haamu, 'haamu katosi ennen lepoajan loppua');
  assert.strictEqual(haamu.model.getValue('figure_posture'), 'lay', 'haamu ei mennyt lay-asentoon');

  // Lepoajan (4000 ms) jälkeen haamu poistuu ja oikea palautuu.
  osumat.paivita(6500);
  assert.strictEqual(osumat.kaatuneita, 0, 'kaatunut ei noussut lepoajan jälkeen');
  assert.strictEqual(oliot.has(-1259001), false, 'haamua ei poistettu lepoajan jälkeen');
  assert.strictEqual(h._sprite.alpha, 255, 'oikean hahmon alfaa ei palautettu');
});

testi('matka on 1-3 ruutua sadalla satunnaisella ajolla', () => {
  for (let i = 0; i < 100; i++) {
    const h = luoHahmo(1, 20, 20, 0);
    const { e, oliot } = luoTynkaMoottori([h]);
    let autot = [auto({ x: 20, y: 20, vx: 8, vy: 3, d: 2 })];
    const osumat = luoOsumat({ e, HUONE, Ajo, tila: () => autot });

    osumat.paivita(0);
    assert.strictEqual(osumat.kaatuneita, 1, 'ajossa ' + i + ' hahmo ei kaatunut');
    autot = [];
    osumat.paivita(2000); // varmasti laskeutunut (max lento 1150 ms)
    const haamu = oliot.get(-1259001);
    assert.ok(haamu, 'ajossa ' + i + ' haamu puuttuu');
    const l = haamu.getLocation();
    const matka = Math.hypot(l.x - 20, l.y - 20);
    assert.ok(
      matka >= 1 - 1e-6 && matka <= 3 + 1e-6,
      'ajossa ' + i + ' matka oli ' + matka.toFixed(4) + ' (sallittu 1..3)'
    );
    osumat.pura();
  }
});

testi('istuva hahmo ei kaadu', () => {
  const h = luoHahmo(1, 10, 23, 0, { posture: 'sit' });
  const { e, loki } = luoTynkaMoottori([h]);
  const osumat = luoOsumat({ e, HUONE, Ajo, tila: () => [auto({ x: 10, y: 23, vx: 15, vy: 0 })] });

  osumat.paivita(1000);
  assert.strictEqual(osumat.kaatuneita, 0, 'istuva hahmo kaatui');
  assert.strictEqual(loki.lisatyt.length, 0, 'istuvalle luotiin haamu');
  assert.strictEqual(h._sprite.alpha, 255, 'istuva hahmo piilotettiin');
});

testi('seisova tai liian hidas auto ei kaada', () => {
  const h = luoHahmo(1, 10, 23, 0);
  const { e, loki } = luoTynkaMoottori([h]);
  let autot = [auto({ x: 10, y: 23, vx: 0, vy: 0 })];
  const osumat = luoOsumat({ e, HUONE, Ajo, tila: () => autot });

  osumat.paivita(1000);
  assert.strictEqual(osumat.kaatuneita, 0, 'seisova auto kaatoi hahmon');
  autot = [auto({ x: 10, y: 23, vx: 0.4, vy: 0.2 })]; // hypot ~0.447 <= 0.5
  osumat.paivita(1100);
  assert.strictEqual(osumat.kaatuneita, 0, 'liian hidas auto kaatoi hahmon');
  assert.strictEqual(loki.lisatyt.length, 0);
});

testi('hyppäävä auto (h > 0) ei kaada', () => {
  const h = luoHahmo(1, 10, 23, 0);
  const { e, loki } = luoTynkaMoottori([h]);
  const osumat = luoOsumat({ e, HUONE, Ajo, tila: () => [auto({ x: 10, y: 23, vx: 15, vy: 0, h: 0.5 })] });

  osumat.paivita(1000);
  assert.strictEqual(osumat.kaatuneita, 0, 'hyppäävä auto kaatoi hahmon');
  assert.strictEqual(loki.lisatyt.length, 0);
});

testi('pura() palauttaa alfat ja poistaa haamut', () => {
  const h1 = luoHahmo(1, 10, 23, 0, { alpha: 200 });
  const h2 = luoHahmo(2, 11, 23, 0, { alpha: 255 });
  const { e, oliot, loki } = luoTynkaMoottori([h1, h2]);
  const osumat = luoOsumat({ e, HUONE, Ajo, tila: () => [auto({ x: 10.5, y: 23, vx: 12, vy: 0 })] });

  osumat.paivita(1000);
  assert.strictEqual(osumat.kaatuneita, 2);
  assert.strictEqual(h1._sprite.alpha, 0);
  assert.strictEqual(h2._sprite.alpha, 0);

  osumat.pura();
  assert.strictEqual(osumat.kaatuneita, 0);
  assert.strictEqual(loki.poistetut.length, 2);
  assert.strictEqual(oliot.has(-1259001), false);
  assert.strictEqual(oliot.has(-1259002), false);
  assert.strictEqual(h1._sprite.alpha, 200, 'h1 alkuperäinen alfa ei palautunut');
  assert.strictEqual(h2._sprite.alpha, 255, 'h2 alfa ei palautunut');
});

testi('hahmon käveltyä pois haamu poistuu ja alfa palautuu heti', () => {
  const h = luoHahmo(1, 10, 23, 0);
  const { e, oliot, loki } = luoTynkaMoottori([h]);
  let autot = [auto({ x: 10, y: 23, vx: 10, vy: 0 })];
  const osumat = luoOsumat({ e, HUONE, Ajo, tila: () => autot });

  osumat.paivita(1000);
  assert.strictEqual(osumat.kaatuneita, 1);
  assert.strictEqual(h._sprite.alpha, 0);

  autot = [];
  h.setLocation(new Vec3(11, 23, 0));
  osumat.paivita(1100);
  assert.strictEqual(osumat.kaatuneita, 0, 'haamu ei poistunut hahmon käveltyä pois');
  assert.strictEqual(oliot.has(-1259001), false, 'haamu jäi huoneeseen');
  assert.strictEqual(loki.poistetut.includes(-1259001), true);
  assert.strictEqual(h._sprite.alpha, 255, 'hahmon alfa ei palautunut kävelyn jälkeen');
});

testi('ilmassa oleva ei lennä uudestaan; maassa makaava lentää kun auto kävi irti', () => {
  const h = luoHahmo(1, 10, 23, 0);
  const { e, oliot, loki } = luoTynkaMoottori([h]);
  let autot = [auto({ x: 10, y: 23, vx: 10, vy: 0 })];
  const osumat = luoOsumat({ e, HUONE, Ajo, tila: () => autot });

  osumat.paivita(0);
  assert.strictEqual(osumat.kaatuneita, 1);
  const ekaLento = loki.sijainnit.length;

  // Sama auto päällä ilmassa -> ei uutta lentoa.
  osumat.paivita(100);
  const haamu = oliot.get(-1259001);
  const l1 = haamu.getLocation();
  // Annetaan laskeutua.
  autot = [];
  osumat.paivita(2000);
  assert.strictEqual(haamu.model.getValue('figure_posture'), 'lay');
  const lMaassa = haamu.getLocation();

  // Auto ajaa takaisin makaavan päälle (oli välillä irti).
  autot = [auto({ x: lMaassa.x, y: lMaassa.y, vx: 10, vy: 0 })];
  osumat.paivita(2100);
  // 2200 ms: jos lensi uudelleen, korkeus z > 0.
  autot = [];
  osumat.paivita(2300);
  const lUusi = haamu.getLocation();
  assert.ok(lUusi.z > 0, 'maassa makaava ei lentänyt uudelleen kun auto kävi irti');
  assert.ok(l1 && loki.sijainnit.length > ekaLento);
});

console.log('\nKaikki ' + ajettu + ' testiä läpi.');
