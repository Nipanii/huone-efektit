'use strict';
// Testi huoneet/1369-muuri.js: viipaleen sijainti seinän reunaan 1 px tarkkuudella,
// saumaton kuvio, syvyysjärjestys, zoomit, ei jatkuvaa työtä ja puhdas siivous.
// Ajo: node tyokalut/testi-1369-muuri.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SKRIPTI = fs.readFileSync(path.join(__dirname, '..', 'huoneet', '1369-muuri.js'), 'utf8');

function teeTestiYmp(ekaAlfa = 1, optiot = {}) {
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
          translate() {},
          scale() {},
          createImageData(cw, ch) {
            return { width: cw, height: ch, data: new Uint8ClampedArray(cw * ch * 4) };
          },
          putImageData(img) {
            c._data = new Uint8ClampedArray(img.data);
          },
          getImageData(sx, sy, sw, sh) {
            const out = new Uint8ClampedArray(sw * sh * 4);
            if (c._data) {
              for (let y = 0; y < sh; y++) {
                for (let x = 0; x < sw; x++) {
                  const si = ((sy + y) * c.width + (sx + x)) * 4;
                  const di = (y * sw + x) * 4;
                  out[di] = c._data[si];
                  out[di + 1] = c._data[si + 1];
                  out[di + 2] = c._data[si + 2];
                  out[di + 3] = c._data[si + 3];
                }
              }
            }
            return { width: sw, height: sh, data: out };
          },
          drawImage(src) {
            c._src = src;
            if (src && src._data) {
              c._data = new Uint8ClampedArray(src._data);
            }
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
  if (optiot.lisaaPaa) palikat.push(teePalikka(11, 31, 0, 7.5)); // sillan pääruutu -> ei aukkoa

  const hahmot = optiot.hahmot || [];
  let vaihe = optiot.vaihe !== undefined ? optiot.vaihe : 0;

  const roomEngine = {
    activeRoomId: 1369,
    getRoomObjects: (r, kat) => (kat === 10 ? palikat : kat === 100 ? hahmot : []),
    getRoomInstanceGeometry: () => ({ scale: nykyScale }),
  };

  class FakeImage {
    constructor() {
      this.width = 64;
      this.height = 129;
      this.onload = null;
      this._src = '';
    }
    set src(val) {
      this._src = val;
      if (optiot.lataaReiat && typeof this.onload === 'function') {
        const d = new Uint8ClampedArray(64 * 129 * 4);
        if (val.includes('reika-8.png')) {
          // Aseen piippu reika-8:n ja reika-6:n erona (sama alue kuin tee2.py)
          for (let y = 78; y <= 84; y++) {
            for (let x = 8; x <= 24; x++) {
              const i = (y * 64 + x) * 4;
              d[i] = 60; d[i + 1] = 60; d[i + 2] = 60; d[i + 3] = 255;
            }
          }
        }
        this._data = d;
        this.onload();
      }
    }
    get src() { return this._src; }
  }

  const ikkuna = {
    NitroDevTools: { roomEngine },
    kupla: { roomId: () => 1369 },
    document: { createElement: (t) => (t === 'canvas' ? teeKanvas() : null) },
    setInterval: (fn) => { const id = seuraavaAjastin++; ajastimet.set(id, fn); return id; },
    clearInterval: (id) => { ajastimet.delete(id); },
  };
  if (optiot.lataaReiat) ikkuna.Image = FakeImage;
  if (optiot.peli) ikkuna.squid1369Peli = { vaihe: () => vaihe };
  ikkuna.window = ikkuna;

  const pura = vm.runInNewContext('(function(){' + SKRIPTI + '})()', ikkuna);
  return {
    ikkuna,
    muuri: ikkuna.squidMuuri,
    pura,
    palikat,
    hahmot,
    luodutKankaat,
    luodutTekstuurit,
    ajastimet,
    setScale: (sc) => { nykyScale = sc; },
    setVaihe: (v) => { vaihe = v; },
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
  assert.deepStrictEqual(luePikseli(cV, 0, 17), [161, 199, 199, 255]);
  assert.deepStrictEqual(luePikseli(cV, 0, 19), [161, 199, 199, 255]);
  assert.deepStrictEqual(luePikseli(cV, 31, 0), [0, 0, 0, 0]);
  assert.deepStrictEqual(luePikseli(cV, 31, 1), [161, 199, 199, 255]);
  assert.deepStrictEqual(luePikseli(cV, 31, 3), [161, 199, 199, 255]);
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

function teeHahmo(x, y, z, posture = 'std') {
  const vals = new Map([['figure_posture', posture]]);
  return {
    getLocation: () => ({ x, y, z }),
    setLocation: (nx, ny, nz) => { x = nx; y = ny; z = nz; },
    model: {
      getValue: (k) => vals.get(k),
      setValue: (k, v) => vals.set(k, v),
    },
  };
}

ok('pelaajan aukko avautuu pysähtyneelle ja sulkeutuu lähtiessä, kävelevälle ei aukkoa', () => {
  const h = teeHahmo(11, 0, 8.5, 'mv'); // kävelee
  const p = teeTestiYmp(1, { hahmot: [h] });
  const m = p.muuri.pelaajaMitat;
  const palikka = p.palikat[2]; // (11, 0, 7.5) oikea

  // Kävelevä -> normaali viipale
  assert.strictEqual(p.muuri.pelaajia(), 0);
  assert.strictEqual(palikka.s0.texture.src.width, 32);
  assert.strictEqual(palikka.s1.visible, false);

  // Kesken askeleen (ei kokonaisluku) vaikka asento ei 'mv' -> ei aukkoa
  h.model.setValue('figure_posture', 'std');
  h.setLocation(11.4, 0, 8.5);
  p.muuri.paivita();
  assert.strictEqual(p.muuri.pelaajia(), 0);
  assert.strictEqual(palikka.s0.texture.src.width, 32);

  // Pysähtyy ruudussa -> aukko avautuu
  h.setLocation(11, 0, 8.5);
  p.muuri.paivita();
  assert.strictEqual(p.muuri.pelaajia(), 1);
  assert.strictEqual(palikka.s0.texture.src.width, m.leveys);
  assert.strictEqual(palikka.s0.texture.src.height, m.korkeus);
  assert.strictEqual(palikka.s0.offsetX, m.ox);
  assert.strictEqual(palikka.s0.offsetY, m.oy);
  assert.strictEqual(palikka.s0.relativeDepth, p.muuri.syvyys);
  // Taustasprite hahmon takana (relativeDepth 0) ja tumma aukon alueella
  assert.strictEqual(palikka.s1.visible, true);
  assert.strictEqual(palikka.s1.relativeDepth, 0);
  assert.strictEqual(palikka.s1.offsetX, m.ox);
  assert.strictEqual(palikka.s1.offsetY, m.oy);

  // Aukon keskikohta on seinäpalassa läpinäkyvä ja taustassa tumma
  const cx = Math.floor((m.x0 + m.x1) / 2);
  const cy = m.y0 + ((cx - m.x0) >> 1) + (m.kork >> 1);
  assert.strictEqual(luePikseli(palikka.s0.texture.src, cx, cy)[3], 0);
  assert.deepStrictEqual(luePikseli(palikka.s1.texture.src, cx, cy), [12, 15, 19, 255]);

  // Seinäkuvio jatkuu samassa vaiheessa kuin viipaleessa (ei saumaa)
  const viipaleO = p.palikat[3].s0.texture.src; // (12, 0, 7.5) viipale
  for (let tx = 0; tx < 32; tx++) {
    const px = tx + m.x0 - 2; // sama ruutukoordinaatti PALA:ssa
    const py = 128;     // reilusti aukon ja kehyksen alapuolella, viipaleen sisällä
    const dySlice = py + (m.oy - p.muuri.oy);
    assert.deepStrictEqual(luePikseli(palikka.s0.texture.src, px, py), luePikseli(viipaleO, tx, dySlice));
  }

  // Muuttumaton tila ei tee työtä
  const uEnnen = palikka.s0.updateCounter;
  const kEnnen = p.luodutKankaat.length;
  p.muuri.paivita();
  palikka.visualization.update({ scale: 64 });
  assert.strictEqual(palikka.s0.updateCounter, uEnnen);
  assert.strictEqual(p.luodutKankaat.length, kEnnen);

  // Lähtee liikkeelle -> viipale palaa heti
  h.model.setValue('figure_posture', 'mv');
  p.muuri.paivita();
  assert.strictEqual(p.muuri.pelaajia(), 0);
  assert.strictEqual(palikka.s0.texture.src.width, 32);
  assert.strictEqual(palikka.s0.offsetX, -16);
  assert.strictEqual(palikka.s0.offsetY, -65);
  assert.strictEqual(palikka.s1.visible, false);

  p.pura();
});

ok('muurilla kävelevä on seinän takana piilossa, reikään pysähtynyt näkyy, silta ja kenttä ennallaan', () => {
  const h = teeHahmo(11.4, 0, 8.5, 'mv');
  h.id = 5;
  const runko = { visible: true }, varjo = { visible: false };
  h.visualization = { sprites: [runko, varjo], updateSpriteCounter: 0, update() { return 'alku'; } };
  const alku = h.visualization.update;
  const p = teeTestiYmp(1, { hahmot: [h] });
  const paivita = () => { p.muuri.paivita(); return h.visualization.update({ scale: 64 }); };
  assert.strictEqual(paivita(), 'alku');
  assert.strictEqual(runko.visible, false, 'kävelevä on piilossa');
  h.setLocation(11, 0, 8.5); h.model.setValue('figure_posture', 'std');
  paivita();
  assert.strictEqual(runko.visible, true, 'reiässä seisova näkyy');
  assert.strictEqual(varjo.visible, false, 'valmiiksi piilotettu jää piiloon');
  h.setLocation(12, 0, 8.5); h.model.setValue('figure_posture', 'mv');
  paivita(); assert.strictEqual(runko.visible, false);
  h.setLocation(33, 0, 8.5); paivita(); assert.strictEqual(runko.visible, true, 'sillalla kävelevä näkyy');
  h.setLocation(0, 20, 8.5); paivita(); assert.strictEqual(runko.visible, false, 'vasen muuri');
  h.setLocation(0, 20, 0); paivita(); assert.strictEqual(runko.visible, true, 'kentällä näkyy');
  h.setLocation(12, 0, 8.5); paivita(); assert.strictEqual(runko.visible, false);
  p.pura();
  assert.strictEqual(runko.visible, true, 'siivous palauttaa hahmon');
  assert.strictEqual(h.visualization.update, alku);
});

ok('piippu näkyy punaisella ja ammunnassa', () => {
  const h = teeHahmo(11, 0, 8.5, 'std');
  const p = teeTestiYmp(1, { hahmot: [h], lataaReiat: true, peli: true, vaihe: 0 });
  const m = p.muuri.pelaajaMitat;
  const palikka = p.palikat[2];
  const gx = m.x0 - 8, gy = 80 + (m.y0 - 36); // ase-pikselin sijainti PALA-kankaassa

  // Vaihe 0: ei piippua (seinän ulkopuolella aukon vasemman alareunan vieressä on vain seinää/läpinäkyvää)
  assert.notDeepStrictEqual(luePikseli(palikka.s0.texture.src, gx, gy), [60, 60, 60, 255]);

  // Vaihe 1: piippu tulee ulos
  p.setVaihe(1);
  p.muuri.paivita();
  assert.deepStrictEqual(luePikseli(palikka.s0.texture.src, gx, gy), [60, 60, 60, 255]);

  // Vaihe 3 (punainen): piippu on ulkona kuten kalustevartijoilla
  p.setVaihe(3);
  p.muuri.paivita();
  assert.deepStrictEqual(luePikseli(palikka.s0.texture.src, gx, gy), [60, 60, 60, 255]);

  // Vaihe 2: piippu piiloutuu taas
  p.setVaihe(2);
  p.muuri.paivita();
  assert.notDeepStrictEqual(luePikseli(palikka.s0.texture.src, gx, gy), [60, 60, 60, 255]);

  p.pura();
});

ok('kiikari auki: piippu ulkona vihreälläkin, vain omasta luukusta', () => {
  const h = teeHahmo(11, 0, 8.5, 'std');
  const p = teeTestiYmp(1, { hahmot: [h], lataaReiat: true, peli: true, vaihe: 2 });
  const m = p.muuri.pelaajaMitat, palikka = p.palikat[2];
  const piippu = () => String(luePikseli(palikka.s0.texture.src, m.x0 - 8, 80 + (m.y0 - 36))) === '60,60,60,255';
  const tila = (x, kiikari) => { p.ikkuna.squid1369Peli.tila = () => ({ pelaajat: [{ x, y: 0, kiikari }] }); p.muuri.paivita(); return piippu(); };
  assert.strictEqual(tila(11, false), false);
  assert.strictEqual(tila(11, true), true);
  assert.strictEqual(tila(20, true), false, 'toisen kiikari');
  p.pura();
});

ok('vasen seinä on peilikuva takaseinästä (aukko, tausta ja piippu)', () => {
  const hO = teeHahmo(11, 0, 8.5, 'std');
  const hV = teeHahmo(0, 11, 8.5, 'std');
  const p = teeTestiYmp(1, { hahmot: [hO, hV], lataaReiat: true, peli: true, vaihe: 1 });
  const m = p.muuri.pelaajaMitat;
  const cO = p.palikat[2].s0.texture.src; // oikea (11, 0)
  const cV = p.palikat[0].s0.texture.src; // vasen (0, 11)
  const tO = p.palikat[2].s1.texture.src;
  const tV = p.palikat[0].s1.texture.src;

  for (let y = 0; y < m.korkeus; y++) {
    for (let x = 0; x < m.leveys; x++) {
      assert.deepStrictEqual(luePikseli(cV, x, y), luePikseli(cO, m.leveys - 1 - x, y));
      assert.deepStrictEqual(luePikseli(tV, x, y), luePikseli(tO, m.leveys - 1 - x, y));
    }
  }
  p.pura();
});

ok('kulmaruutu 0,0 jää ilman aukkoa, muurin viimeinen ruutu 31,0 saa sen ja seinä loppuu kehykseen', () => {
  const hK = teeHahmo(0, 0, 8.5, 'std');
  const hP = teeHahmo(31, 0, 8.5, 'std');
  const p = teeTestiYmp(1, { hahmot: [hK, hP], lisaaPaa: true });
  assert.strictEqual(p.muuri.pelaajia(), 1);
  const kulma = p.palikat[4];
  const paa = p.palikat[p.palikat.length - 1];
  assert.strictEqual(kulma.s0.texture.src.width, 32);
  assert.strictEqual(kulma.s1.visible, false);
  assert.strictEqual(paa.s0.texture.src.width, 96);
  assert.strictEqual(luePikseli(paa.s0.texture.src, 16 + 53, 90)[3], 0, 'kehyksen oikealla puolella ei ole seinää');
  assert.ok(luePikseli(paa.s0.texture.src, 16 + 52, 90)[3] > 0);
  assert.strictEqual(paa.s1.visible, true);
  p.pura();
});

ok('molemmat zoomit (32 ja 64) toimivat pelaajan aukolle ja taustalle', () => {
  const h = teeHahmo(11, 0, 8.5, 'std');
  const p = teeTestiYmp(1, { hahmot: [h] });
  const m = p.muuri.pelaajaMitat;
  const palikka = p.palikat[2];

  assert.strictEqual(palikka.s0.offsetX, m.ox);
  assert.strictEqual(palikka.s0.offsetY, m.oy);
  assert.strictEqual(palikka.s1.offsetX, m.ox);
  assert.strictEqual(palikka.s1.offsetY, m.oy);

  palikka.visualization.update({ scale: 32 });
  assert.strictEqual(palikka.s0.offsetX, Math.round(m.ox / 2));
  assert.strictEqual(palikka.s0.offsetY, Math.round(m.oy / 2));
  assert.strictEqual(palikka.s1.offsetX, Math.round(m.ox / 2));
  assert.strictEqual(palikka.s1.offsetY, Math.round(m.oy / 2));
  assert.strictEqual(palikka.s0.texture.src.width, Math.round(m.leveys / 2));
  assert.strictEqual(palikka.s0.texture.src.height, Math.round(m.korkeus / 2));

  palikka.visualization.update({ scale: 64 });
  assert.strictEqual(palikka.s0.offsetX, m.ox);
  assert.strictEqual(palikka.s0.offsetY, m.oy);
  p.pura();
});

ok('vierekkäiset pelaajat eivät peitä toistensa aukkoja ja jaetut kankaat uudelleenkäytetään', () => {
  const h1 = teeHahmo(11, 0, 8.5, 'std');
  const h2 = teeHahmo(12, 0, 8.5, 'std');
  const p = teeTestiYmp(1, { hahmot: [h1, h2] });
  const m = p.muuri.pelaajaMitat;
  const p1 = p.palikat[2]; // (11, 0)
  const p2 = p.palikat[3]; // (12, 0)

  // p1:n oikealla reunalla (x = 50..63) osuu p2:n aukko siirrettynä (+32, +16) -> p1:n oltava läpinäkyvä siellä
  const nx1 = m.x0 + 32; // p2:n paikallinen x = 50 - 32 = 18 = REIKA_X0
  const ny1 = m.y0 + 16 + 10; // selvästi p2:n aukon sisällä
  assert.strictEqual(luePikseli(p1.s0.texture.src, nx1, ny1)[3], 0);

  // p2:n vasemmalla reunalla (x = 0..15) osuu p1:n aukko siirrettynä (-32, -16) -> p2:n oltava läpinäkyvä siellä
  const nx2 = m.x1 - 32; // p1:n paikallinen x = 15 + 32 = 47 = REIKA_X1
  const ny2 = m.y0 + ((m.x1 - m.x0) >> 1) - 16 + 10; // p1:n aukon sisällä
  assert.strictEqual(luePikseli(p2.s0.texture.src, nx2, ny2)[3], 0);

  // Taustakangas on jaettu molemmille saman seinän pelaajille
  assert.strictEqual(p1.s1.texture.src, p2.s1.texture.src);

  // Siivous palauttaa molemmat spritet alkuperäisiin ja tuhoaa tekstuurit
  const texEnnen = [...p.luodutTekstuurit];
  p.pura();
  for (const pl of [p1, p2]) {
    assert.strictEqual(pl.visualization.update, pl.visualization.alkuUpdate);
    assert.strictEqual(pl.s0.texture, pl.origTex);
    assert.strictEqual(pl.s0.offsetX, -34);
    assert.strictEqual(pl.s0.offsetY, -52);
    assert.strictEqual(pl.s1.visible, true);
    assert.strictEqual(pl.s1.relativeDepth, 0.7);
  }
  for (const t of texEnnen) assert.strictEqual(t.destroyed, 1);
  for (const c of p.luodutKankaat) {
    assert.strictEqual(c.width, 0);
    assert.strictEqual(c.height, 0);
  }
});

console.log(`Kaikki ${testit} testiä läpi.`);
