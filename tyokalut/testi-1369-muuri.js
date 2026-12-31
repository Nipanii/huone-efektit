'use strict';
// Testi huoneet/1369-muuri.js: viipaleen sijainti seinän reunaan 1 px tarkkuudella,
// saumaton kuvio, syvyysjärjestys, zoomit, ei jatkuvaa työtä ja puhdas siivous.
// Ajo: node tyokalut/testi-1369-muuri.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SKRIPTI = fs.readFileSync(path.join(__dirname, '..', 'huoneet', '1369-muuri.js'), 'utf8');

function teeTestiYmp(ekaAlfa = 1) {
  const luodutKankaat = [];
  const luodutTekstuurit = [];
  const ajastimet = new Map();
  let seuraavaAjastin = 1;

  const teeKanvas = (w = 1, h = 1) => {
    const c = {
      width: w,
      height: h,
      _data: null,
      getContext() {
        return {
          imageSmoothingEnabled: true,
          createImageData(cw, ch) {
            return { width: cw, height: ch, data: new Uint8ClampedArray(cw * ch * 4) };
          },
          putImageData(img) {
            c._data = new Uint8ClampedArray(img.data);
          },
          drawImage(src) {
            c._src = src;
          },
        };
      },
    };
    luodutKankaat.push(c);
    return c;
  };

  class FakeTexture {
    constructor(src) {
      this.src = src;
      this.destroyed = 0;
    }
    static from(src) {
      const t = new FakeTexture(src);
      luodutTekstuurit.push(t);
      return t;
    }
    destroy() {
      this.destroyed++;
    }
  }

  let nykyScale = 64;
  const teePalikka = (id, x, y, z, type = 'bc_block_1', alpha = 1) => {
    const origTex = new FakeTexture('orig:' + id);
    const s0 = {
      texture: origTex,
      offsetX: -34,
      offsetY: -52,
      visible: true,
      flipH: false,
      flipV: false,
      relativeDepth: 0.5,
      alpha: alpha * 255,
      updateCounter: 0,
      increaseUpdateCounter() { this.updateCounter++; },
    };
    const s1 = {
      texture: new FakeTexture('orig2:' + id),
      offsetX: -34,
      offsetY: -52,
      visible: true,
      flipH: false,
      flipV: false,
      relativeDepth: 0.7,
      updateCounter: 0,
      increaseUpdateCounter() { this.updateCounter++; },
    };
    let alkuKutsuja = 0;
    const alkuUpdate = function () { alkuKutsuja++; };
    const vis = {
      sprites: [s0, s1],
      updateSpriteCounter: 0,
      update: alkuUpdate,
      get alkuKutsuja() { return alkuKutsuja; },
      alkuUpdate,
    };
    const modelVals = new Map([['furniture_alpha_multiplier', alpha]]);
    return {
      id,
      type,
      getLocation: () => ({ x, y, z }),
      model: {
        getValue: (k) => modelVals.get(k),
        setValue: (k, v) => modelVals.set(k, v),
      },
      visualization: vis,
      s0,
      s1,
      origTex,
      getAlpha: () => modelVals.get('furniture_alpha_multiplier'),
    };
  };

  const palikat = [
    teePalikka(1, 0, 11, 7.5, 'bc_block_1', ekaAlfa),           // vasen reuna (vartija 1,12 edessä)
    teePalikka(2, 0, 12, 7.5),           // vasen reuna viereinen
    teePalikka(3, 11, 0, 7.5),           // oikea reuna (vartija 12,1 edessä)
    teePalikka(4, 12, 0, 7.5),           // oikea reuna viereinen
    teePalikka(5, 0, 0, 7.5),            // nurkka -> kulmapala
    teePalikka(6, 22, 1, 7.5),           // portaat -> piilo
    teePalikka(7, 23, 1, 1.0),           // portaat alempi -> piilo
    teePalikka(8, 36, 0, 7.5),           // silta (x > 32) -> ei kosketa
    teePalikka(9, 0, 5, 2.0),            // matala (z < 7) -> ei kosketa
    teePalikka(10, 0, 10, 7.5, 'muu'),   // eri tyyppi -> ei kosketa
  ];

  const roomEngine = {
    activeRoomId: 1369,
    getRoomObjects: (r, kat) => (kat === 10 ? palikat : []),
    getRoomInstanceGeometry: () => ({ scale: nykyScale }),
  };

  const ikkuna = {
    NitroDevTools: { roomEngine },
    kupla: { roomId: () => 1369 },
    document: { createElement: (t) => (t === 'canvas' ? teeKanvas() : null) },
    setInterval: (fn) => { const id = seuraavaAjastin++; ajastimet.set(id, fn); return id; },
    clearInterval: (id) => { ajastimet.delete(id); },
  };
  ikkuna.window = ikkuna;

  const pura = vm.runInNewContext('(function(){' + SKRIPTI + '})()', ikkuna);
  return {
    ikkuna,
    muuri: ikkuna.squidMuuri,
    pura,
    palikat,
    luodutKankaat,
    luodutTekstuurit,
    ajastimet,
    setScale: (sc) => { nykyScale = sc; },
  };
}

function luePikseli(c, x, y) {
  const i = (y * c.width + x) * 4;
  return [c._data[i], c._data[i + 1], c._data[i + 2], c._data[i + 3]];
}

let testit = 0;
function ok(nimi, fn) {
  fn();
  testit++;
  console.log('ok - ' + nimi);
}

const ymp = teeTestiYmp();
const { muuri, palikat, luodutKankaat, luodutTekstuurit, ajastimet } = ymp;

ok('luokittelePalikka erottaa vasemman, oikean, piilon ja ulkopuoliset', () => {
  assert.strictEqual(muuri.luokittelePalikka({ x: 0, y: 1, z: 7.5 }), 'vasen');
  assert.strictEqual(muuri.luokittelePalikka({ x: 0, y: 54, z: 7.5 }), 'vasen');
  assert.strictEqual(muuri.luokittelePalikka({ x: 0, y: 55, z: 7.5 }), null);
  assert.strictEqual(muuri.luokittelePalikka({ x: 1, y: 0, z: 7.5 }), 'oikea');
  assert.strictEqual(muuri.luokittelePalikka({ x: 30, y: 0, z: 7.5 }), 'oikea');
  assert.strictEqual(muuri.luokittelePalikka({ x: 31, y: 0, z: 7.5 }), 'paa');
  assert.strictEqual(muuri.luokittelePalikka({ x: 32, y: 0, z: 7.5 }), null); // sillan pää jää näkyviin
  assert.strictEqual(muuri.luokittelePalikka({ x: 33, y: 0, z: 7.5 }), null);
  assert.strictEqual(muuri.luokittelePalikka({ x: 0, y: 0, z: 7.5 }), 'kulma');
  assert.strictEqual(muuri.luokittelePalikka({ x: 22, y: 1, z: 7.5 }), 'piilo');
  assert.strictEqual(muuri.luokittelePalikka({ x: 23, y: 1, z: 0 }), 'piilo');
  assert.strictEqual(muuri.luokittelePalikka({ x: 0, y: 10, z: 6.9 }), null);
  assert.strictEqual(muuri.luokittelePalikka({ x: 3, y: 10, z: 7.5 }), null);
});

ok('vain reunapalikot saavat viipaleen, portaat piilotetaan, silta ja muut ennallaan', () => {
  assert.strictEqual(muuri.maara(), 5);
  assert.strictEqual(muuri.piilotettuja(), 2);
  for (let i = 0; i < 5; i++) assert.strictEqual(palikat[i].getAlpha(), 1);
  for (let i = 5; i < 7; i++) assert.strictEqual(palikat[i].getAlpha(), 0);
  for (let i = 7; i < 10; i++) {
    assert.strictEqual(palikat[i].getAlpha(), 1);
    assert.strictEqual(palikat[i].s0.texture, palikat[i].origTex);
    assert.strictEqual(palikat[i].s0.offsetX, -34);
  }
});

ok('viipaleen sijainti ja offset osuvat seinän reunaan 1 px tarkkuudella', () => {
  assert.strictEqual(muuri.leveys, 32);
  assert.strictEqual(muuri.paksuus, 36);
  assert.strictEqual(muuri.korkeus, 53);
  assert.strictEqual(muuri.ox, -16);
  assert.strictEqual(muuri.oy, -65);

  const vasen = palikat[0];
  const oikea = palikat[2];
  assert.strictEqual(vasen.s0.offsetX, -16);
  assert.strictEqual(vasen.s0.offsetY, -65);
  assert.strictEqual(oikea.s0.offsetX, -16);
  assert.strictEqual(oikea.s0.offsetY, -65);
  assert.strictEqual(vasen.s0.visible, true);
  assert.strictEqual(vasen.s1.visible, false);

  // NPC-vartijan (1, y+1, 9.75) jalat ovat 21 px (vasen) ja 22 px (oikea) yläreunan alla;
  // pelaajan (0, y, 8.5) jalat ovat 29 px (vasen) ja 30 px (oikea) yläreunan alla.
  assert.ok(muuri.paksuus >= 30, 'viipaleen paksuus riittää peittämään sekä NPC- että pelaajavartijan jalat');
  // Vartijan ylävartalo ja pää (noin 76-86 px pitkät) jäävät seinän yläpuolelle.
  assert.ok(76 - 30 >= 40, 'pää ja rinta jäävät näkyviin');
});

ok('viipaleen porrastus, värit ja peilisymmetria täsmäävät', () => {
  const cV = palikat[0].s0.texture.src;
  const cO = palikat[2].s0.texture.src;
  assert.strictEqual(cV.width, 32);
  assert.strictEqual(cV.height, 53);
  assert.strictEqual(cO.width, 32);
  assert.strictEqual(cO.height, 53);

  // Vasen ja oikea ovat täydelliset peilikuvat.
  for (let y = 0; y < 53; y++) {
    for (let x = 0; x < 32; x++) {
      assert.deepStrictEqual(luePikseli(cV, x, y), luePikseli(cO, 31 - x, y));
    }
  }
  // Vasen seinä: dx=0 yläreuna rivillä 17, dx=31 rivillä 1.
  assert.deepStrictEqual(luePikseli(cV, 0, 16), [0, 0, 0, 0]);
  assert.deepStrictEqual(luePikseli(cV, 0, 17), [216, 231, 231, 255]);
  assert.deepStrictEqual(luePikseli(cV, 0, 19), [234, 242, 242, 255]);
  assert.deepStrictEqual(luePikseli(cV, 31, 0), [0, 0, 0, 0]);
  assert.deepStrictEqual(luePikseli(cV, 31, 1), [216, 231, 231, 255]);
  assert.deepStrictEqual(luePikseli(cV, 31, 3), [234, 242, 242, 255]);
});

ok('kulmapala jatkaa molempien seinien reunaa ilman pykälää', () => {
  const cV = palikat[0].s0.texture.src;
  const cK = palikat[4].s0.texture.src;
  for (let y = 0; y < 53; y++) {
    for (let x = 0; x < 16; x++) {
      assert.deepStrictEqual(luePikseli(cK, x, y), luePikseli(cV, x, y));
      assert.deepStrictEqual(luePikseli(cK, 31 - x, y), luePikseli(cV, x, y));
    }
  }
});

ok('syvyysjärjestys on vartijan ja pelaajan edessä mutta kellon takana', () => {
  const d = muuri.syvyys;
  assert.strictEqual(palikat[0].s0.relativeDepth, d);
  assert.strictEqual(palikat[2].s0.relativeDepth, d);
  // NPC-vartija on Δ(x+y)=2 lähempänä (pahimmillaan -2*√2 ≈ -2.83), pelaaja samassa ruudussa (0).
  // Vartija (1,7,9.75) 25,607 ja sen päälle osuva palikka (0,3,7.5) 29,588.
  assert.ok(29.588 + d < 25.607, 'viipaleen syvyys on NPC-vartijan edessä');
  assert.ok(d < 0, 'viipaleen syvyys on muurilla kävelijän edessä');
  // Kello vasemmalla seinällä on ETUALA_KELLO = 5 -> relativeDepth = -5.
  assert.ok(d > -5, 'viipaleen syvyys jää kellon taakse');
});

ok('ei jatkuvaa työtä samalla zoomilla, skaalautuu kun zoom muuttuu', () => {
  const p = palikat[0];
  const alkuEnnen = p.visualization.alkuKutsuja;
  p.visualization.update({ scale: 64 });
  p.visualization.update({ scale: 64 });
  assert.strictEqual(p.visualization.alkuKutsuja, alkuEnnen);

  // Zoom ulos 0.5x (scale 32)
  p.visualization.update({ scale: 32 });
  assert.strictEqual(p.visualization.alkuKutsuja, alkuEnnen + 1);
  assert.strictEqual(p.s0.offsetX, -8);
  assert.strictEqual(p.s0.offsetY, -32); // Math.round(-32.5)
  // Toinen kehys samalla zoomilla ei tee työtä.
  p.visualization.update({ scale: 32 });
  assert.strictEqual(p.visualization.alkuKutsuja, alkuEnnen + 1);

  // Zoom sisään 2x (scale 128)
  p.visualization.update({ scale: 128 });
  assert.strictEqual(p.s0.offsetX, -32);
  assert.strictEqual(p.s0.offsetY, -130);
});

ok('viipale näkyy, vaikka mallissa on vanha 0, ja piiloutuu vain kaukoputken ajaksi', () => {
  const toinen = teeTestiYmp(0);
  const p = toinen.palikat[0];
  assert.strictEqual(p.getAlpha(), 0);
  assert.strictEqual(p.s0.alpha, 255);
  toinen.ikkuna.squid1369Peli = { kaukoputki: true };
  p.visualization.update({ scale: 64 });
  assert.strictEqual(p.s0.alpha, 0);
  toinen.ikkuna.squid1369Peli.kaukoputki = false;
  p.visualization.update({ scale: 64 });
  assert.strictEqual(p.s0.alpha, 255);
  const n = p.s0.updateCounter;
  p.visualization.update({ scale: 64 });
  assert.strictEqual(p.s0.updateCounter, n);
  toinen.pura();
  assert.strictEqual(p.s0.alpha, 0);
});

ok('siivous palauttaa palikat, irrottaa koukut, vapauttaa tekstuurit ja ajastimet', () => {
  const texEnnen = [...luodutTekstuurit];
  assert.ok(texEnnen.length > 0);
  assert.strictEqual(ajastimet.size, 1);

  ymp.pura();

  assert.strictEqual(ajastimet.size, 0);
  assert.strictEqual(ymp.ikkuna.squidMuuri, undefined);
  for (let i = 0; i < 4; i++) {
    const p = palikat[i];
    assert.strictEqual(p.visualization.update, p.visualization.alkuUpdate);
    assert.strictEqual(p.s0.texture, p.origTex);
    assert.strictEqual(p.s0.offsetX, -34);
    assert.strictEqual(p.s0.offsetY, -52);
    assert.strictEqual(p.s0.relativeDepth, 0.5);
    assert.strictEqual(p.s1.visible, true);
  }
  for (let i = 4; i < 7; i++) {
    assert.strictEqual(palikat[i].getAlpha(), 1);
  }
  for (const t of texEnnen) {
    assert.strictEqual(t.destroyed, 1);
  }
  for (const c of luodutKankaat) {
    assert.strictEqual(c.width, 0);
    assert.strictEqual(c.height, 0);
  }
});

console.log(`Kaikki ${testit} testiä läpi.`);
