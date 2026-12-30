// tyokalut/testi-1259-raja.js — tarkistaa huoneen 1259 ja ympäröivän maailman rajan vaihettumisen kaikilta neljältä reunalta.
// Käyttö: node tyokalut/testi-1259-raja.js [työpuu]
'use strict';
const fs = require('fs');
const assert = require('assert');
const path = require('path');
const vm = require('vm');

const juuri = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const Ajo = require(path.join(juuri, 'huoneet/1259-sim.js'));
const H = Ajo.LISTA.huone;
const m = Ajo.luoMaailma();
const N = Ajo.ASETUS.lohko;

// Kerää lohkot kerran muistiin: x, y -> { esineet[], reunat[] }
const lohkoMuisti = new Map();
const haeLohko = (cx, cy) => {
  const k = cx + ',' + cy;
  if (!lohkoMuisti.has(k)) lohkoMuisti.set(k, m.lohko(cx, cy));
  return lohkoMuisti.get(k);
};

const esineetKartta = new Map();
const reunatKartta = new Map();
const reunus = 28;
for (let cy = Math.floor((H.y0 - reunus) / N); cy <= Math.floor((H.y1 + reunus) / N); cy++) {
  for (let cx = Math.floor((H.x0 - reunus) / N); cx <= Math.floor((H.x1 + reunus) / N); cx++) {
    const l = haeLohko(cx, cy);
    for (const q of l.esineet) esineetKartta.set(q.x + ',' + q.y, q);
    for (const q of l.reunat) reunatKartta.set(q.x + ',' + q.y, q);
  }
}

const TUMMAT = new Set([
  'AC_city_sapin', 'tree_1', 'easter_c22_tree', 'dino_c15_tree7', 'dino_c15_tree6',
  'dino_c15_tree2', 'easter_c20_foresttree', 'autumn_c20_tree6', 'pino_h17_exterior',
  'env_tree1', 'env_tree4', 'Tronc_Custom', 'hween_c15_tree', 'anc_comfy_tree',
  'habbox_vennuz_arbre_vide',
]);
const KIRKAS = 'xmas_c15_alpinetree';

const ruutu = (x, y) => reunatKartta.get(x + ',' + y) || esineetKartta.get(x + ',' + y) || null;
const onTumma = (x, y) => { const q = ruutu(x, y); return !!q && TUMMAT.has(q.lib); };
const onKirkas = (x, y) => { const q = ruutu(x, y); return !!q && q.lib === KIRKAS; };
const onTie = (x, y) => m.aine(x, y) === Ajo.AINE.TIE || m.aine(x, y) === Ajo.AINE.SORA;

const REUNAT = [
  { nimi: 'ylä (y < y0)', koord: (s, d) => [s, H.y0 - d], s0: H.x0, s1: H.x1 - 1 },
  { nimi: 'ala (y >= y1)', koord: (s, d) => [s, H.y1 - 1 + d], s0: H.x0, s1: H.x1 - 1 },
  { nimi: 'vasen (x < x0)', koord: (s, d) => [H.x0 - d, s], s0: H.y0, s1: H.y1 - 1 },
  { nimi: 'oikea (x >= x1)', koord: (s, d) => [H.x1 - 1 + d, s], s0: H.y0, s1: H.y1 - 1 },
];

// Huoneen sisäinen kirkkauskuusien tiheys (104 kpl / 48*48 ruutua ≈ 0.0451)
const huoneTiheys = 104 / ((H.x1 - H.x0) * (H.y1 - H.y0));

const kaista = (r, d0, d1, testi) => {
  let kaikki = 0, osumat = 0;
  for (let s = r.s0; s <= r.s1; s++) {
    for (let d = d0; d <= d1; d++) {
      const [x, y] = r.koord(s, d);
      if (onTie(x, y) || m.aine(x, y) === Ajo.AINE.VESI) continue;
      kaikki++;
      if (testi(x, y)) osumat++;
    }
  }
  return { kaikki, osumat, osuus: kaikki ? osumat / kaikki : 0 };
};

let vikoja = 0;
const tarkista = (nimi, fn) => {
  try {
    const info = fn();
    console.log('ok  ' + nimi + (info ? ' — ' + info : ''));
  } catch (e) {
    vikoja++;
    console.log('VIKA ' + nimi + ' — ' + e.message);
  }
};

for (const r of REUNAT) {
  const lahi = kaista(r, 1, 2, onTumma);
  const keski = kaista(r, 5, 14, onTumma);
  const kauas = kaista(r, 19, 25, onTumma);
  const kirkasLahi = kaista(r, 1, 4, onKirkas);

  tarkista(r.nimi + ' (a) tummat puut kasvavat etäisyyden mukana eivätkä hyppää reunalla', () => {
    assert(lahi.osuus < 0.02, `reunan vieressä (d=1..2) liikaa tummia puita: ${(lahi.osuus * 100).toFixed(1)}% (${lahi.osumat}/${lahi.kaikki})`);
    assert(kauas.osuus > 0.04, `kaukana (d=19..25) liian vähän tummia puita: ${(kauas.osuus * 100).toFixed(1)}% (${kauas.osumat}/${kauas.kaikki})`);
    assert(kauas.osuus > keski.osuus && keski.osuus >= lahi.osuus,
      `ei kasva tasaisesti: d=1..2 ${(lahi.osuus * 100).toFixed(1)}%, d=5..14 ${(keski.osuus * 100).toFixed(1)}%, d=19..25 ${(kauas.osuus * 100).toFixed(1)}%`);
    return `d=1..2 ${(lahi.osuus * 100).toFixed(1)}%, d=5..14 ${(keski.osuus * 100).toFixed(1)}%, d=19..25 ${(kauas.osuus * 100).toFixed(1)}%`;
  });

  tarkista(r.nimi + ' (b) kirkkaiden kuusten osuus reunan vieressä on huoneen luokkaa', () => {
    assert(kirkasLahi.osuus > huoneTiheys * 0.25 && kirkasLahi.osuus < huoneTiheys * 3.0,
      `d=1..4 kirkkaat kuuset ${(kirkasLahi.osuus * 100).toFixed(1)}% (${kirkasLahi.osumat}/${kirkasLahi.kaikki}), huoneessa ~${(huoneTiheys * 100).toFixed(1)}%`);
    return `${(kirkasLahi.osuus * 100).toFixed(1)}% (${kirkasLahi.osumat}/${kirkasLahi.kaikki}), huone ~${(huoneTiheys * 100).toFixed(1)}%`;
  });

  tarkista(r.nimi + ' (c) tumman metsän alkukohta vaihtelee reunan suunnassa', () => {
    const alut = [];
    for (let s = r.s0; s <= r.s1; s++) {
      let loytyi = -1;
      for (let d = 1; d <= 25; d++) {
        const [x, y] = r.koord(s, d);
        if (onTie(x, y)) continue;
        if (onTumma(x, y)) { loytyi = d; break; }
      }
      if (loytyi > 0) alut.push(loytyi);
    }
    assert(alut.length >= 10, `liian vähän näytteitä: ${alut.length}`);
    const min = Math.min(...alut), max = Math.max(...alut);
    assert(max - min >= 6, `alkukohta ei vaihtele tarpeeksi: min=${min}, max=${max} (ero ${max - min})`);
    assert(min >= 3, `tumma metsä alkaa heti reunalla: min=${min}`);
    return `alku min=${min}, max=${max}, ero=${max - min}, n=${alut.length}`;
  });
}

// (d), (e), (f) — kierros 2: huoneen lattian peitto, kuusten tila ja reunapuiden mahtuminen lohkokuvaan
const kuvaKartta = new Map([[KIRKAS, [-45, -160, 45, 10]]]);
for (const a of [...Ajo.KARTTA, Ajo.SEKA]) {
  for (const h of a.hajonta || []) {
    if (h.kuva && !kuvaKartta.has(h.lib)) kuvaKartta.set(h.lib, h.kuva);
  }
}
const huoneessa = (x, y) => x >= H.x0 && x < H.x1 && y >= H.y0 && y < H.y1;
const peittaaHuone = (x, y, [x0, y0, x1, y1]) => {
  for (let v = Math.floor(y0 / 16); v <= Math.ceil(y1 / 16); v++) {
    for (let u = Math.floor(x0 / 32); u <= Math.ceil(x1 / 32); u++) {
      if ((u + v) & 1) continue;
      const dx = Math.max(x0 - u * 32, 0, u * 32 - x1);
      const dy = Math.max(y0 - v * 16, 0, v * 16 - y1);
      if (dx / 32 + dy / 16 < 1) {
        const a = x + (u + v) / 2, b = y + (v - u) / 2;
        if (huoneessa(a, b)) return true;
      }
    }
  }
  return false;
};

tarkista('(d) yhdenkään reunat-puun kuva ei osu huoneen lattiaan', () => {
  const osumat = [];
  for (const q of reunatKartta.values()) {
    const k = kuvaKartta.get(q.lib);
    if (k && peittaaHuone(q.x, q.y, k)) osumat.push(`${q.lib}@${q.x},${q.y}`);
  }
  assert.strictEqual(osumat.length, 0,
    `${osumat.length} reunat-puuta osuu huoneen lattiaan: ${osumat.slice(0, 6).join(', ')}${osumat.length > 6 ? ' ...' : ''}`);
  return `0/${reunatKartta.size} reunat-puuta osuu huoneeseen`;
});

tarkista('(e) uusien kirkkaiden kuusten (xmas_c15_alpinetree) tila on 1', () => {
  let kaikki = 0;
  const vaarat = [];
  for (const q of [...reunatKartta.values(), ...esineetKartta.values()]) {
    if (q.lib !== KIRKAS) continue;
    kaikki++;
    if (q.tila !== 1) vaarat.push(`${q.x},${q.y} (tila=${q.tila})`);
  }
  assert(kaikki > 0, 'yhtään xmas_c15_alpinetree-kuusta ei löytynyt');
  assert.strictEqual(vaarat.length, 0,
    `${vaarat.length}/${kaikki} kuusta on väärässä tilassa: ${vaarat.slice(0, 6).join(', ')}${vaarat.length > 6 ? ' ...' : ''}`);
  return `${kaikki}/${kaikki} kuusta tilassa 1`;
});

tarkista('(f) jokaisen maan kuvaan piirrettävän puun koko kuva mahtuu lohkokuvaan', () => {
  const ajopeliSrc = fs.readFileSync(path.join(juuri, 'huoneet/1259-ajopeli.js'), 'utf8');
  const lueVakio = nimi => {
    const m = ajopeliSrc.match(new RegExp('const\\s+' + nimi + '\\s*=\\s*(\\d+)'));
    assert(m, `vakiota ${nimi} ei löytynyt tiedostosta 1259-ajopeli.js`);
    return Number(m[1]);
  };
  const LOHKO = lueVakio('LOHKO');
  const YLA = lueVakio('YLA');
  const REUNA = lueVakio('REUNA');
  const onPalakohtainen = /function\s+palanYla\s*\(/.test(ajopeliSrc);
  const cW = LOHKO * 64 + 2 * REUNA;

  const palanKorkeus = (px, py) => {
    if (!onPalakohtainen) return YLA;
    const x0 = px * LOHKO, y0 = py * LOHKO;
    let yla = YLA;
    for (let y = y0; y < y0 + LOHKO; y++) for (let x = x0; x < x0 + LOHKO; x++) {
      const q = reunatKartta.get(x + ',' + y);
      if (!q) continue;
      const k = kuvaKartta.get(q.lib);
      if (!k) continue;
      const dy = (x - x0 + y - y0) * 16;
      const tarve = -(dy + k[1]) - 16;
      if (tarve > yla) yla = tarve;
    }
    return yla;
  };

  const ylitse = [];
  let maxYla = YLA;
  for (const q of reunatKartta.values()) {
    const k = kuvaKartta.get(q.lib);
    if (!k) continue;
    const px = Math.floor(q.x / LOHKO);
    const py = Math.floor(q.y / LOHKO);
    const palaYla = palanKorkeus(px, py);
    if (palaYla > maxYla) maxYla = palaYla;
    const cH = LOHKO * 32 + palaYla + REUNA;
    const origoX = LOHKO * 32 + REUNA;
    const origoY = 16 + palaYla;
    const x0 = px * LOHKO;
    const y0 = py * LOHKO;
    const sx = origoX + (q.x - x0 - (q.y - y0)) * 32;
    const sy = origoY + (q.x - x0 + (q.y - y0)) * 16;
    if (sy + k[1] < 0 || sx + k[0] < 0 || sx + k[2] > cW || sy + k[3] > cH) {
      ylitse.push(`${q.lib}@${q.x},${q.y} (y0=${sy + k[1]}, x0=${sx + k[0]}, x1=${sx + k[2]}, y1=${sy + k[3]})`);
    }
  }
  const korkeimmatY = [];
  for (const a of [...Ajo.KARTTA, Ajo.SEKA]) {
    const r = Array.isArray(a.reuna) ? a.reuna : (a.reuna ? [a.reuna] : []);
    for (const q of r) {
      const k = kuvaKartta.get(q.lib);
      if (!k) continue;
      const origoY = 16 + (onPalakohtainen ? Math.max(YLA, -k[1] - 16) : YLA);
      if (origoY + k[1] < 0) korkeimmatY.push(`${q.lib} (${k[1]} < -${origoY})`);
    }
  }
  assert(ylitse.length === 0 && korkeimmatY.length === 0,
    `LOHKO=${LOHKO} YLA=${YLA}${onPalakohtainen ? '+palakohtainen' : ''} REUNA=${REUNA}: ${ylitse.length} puuta yltää lohkokuvan yli` +
    (ylitse.length ? ` (${ylitse.slice(0, 4).join(', ')}${ylitse.length > 4 ? ' ...' : ''})` : '') +
    (korkeimmatY.length ? `; liian korkeat lajit koko kartalla: ${[...new Set(korkeimmatY)].join(', ')}` : ''));
  return `LOHKO=${LOHKO} YLA=${YLA}${onPalakohtainen ? `..${maxYla} (palakohtainen)` : ''} REUNA=${REUNA}, 0/${reunatKartta.size} puuta yli`;
});

tarkista('(g) country_grass-palan ruohokerros on näkyvissä siistiReunat()-kutsun jälkeen', () => {
  const ajopeliSrc = fs.readFileSync(path.join(juuri, 'huoneet/1259-ajopeli.js'), 'utf8');
  const alkuIdx = ajopeliSrc.indexOf('const reunapalat = new Map();');
  const loppuIdx = ajopeliSrc.indexOf('function palautaReunat()');
  assert(alkuIdx >= 0 && loppuIdx > alkuIdx, 'siistiReunat()-lohkoa ei löytynyt tiedostosta 1259-ajopeli.js');
  const lohkoKoodi = ajopeliSrc.slice(alkuIdx, loppuIdx);

  // Minimal mock canvas holding RGBA pixels: bottom row outline (37,41,12,255), above it grass (61,67,21,255)
  const makeCanvas = (w, h, data) => {
    const px = new Uint8ClampedArray(data || w * h * 4);
    const ctx = {
      drawImage(src) { px.set(src._px); },
      getImageData() { return { data: new Uint8ClampedArray(px) }; },
      putImageData(img) { px.set(img.data); },
    };
    return { width: w, height: h, _px: px, getContext: () => ctx };
  };
  const srcData = new Uint8ClampedArray([
    61, 67, 21, 255,  61, 67, 21, 255,
    37, 41, 12, 255,  37, 41, 12, 255,
  ]);
  const grassAsset = { c: makeCanvas(2, 2, srcData), x0: -62, y0: -20 };
  const s0 = { visible: true, relativeDepth: 2000, texture: { orig: true }, offsetX: -62, offsetY: -20, flipH: false, flipV: false };
  const s1 = { visible: true, relativeDepth: 0, texture: { shadow: true }, offsetX: 0, offsetY: 0, flipH: false, flipV: false };
  const vis = { sprites: [s0, s1] };
  const o = {
    type: 'country_grass*1',
    getState: () => 0,
    visualization: vis,
    _p: { x: H.x1 - 2, y: 20, z: 0, d: 0 },
  };
  let koukkuFn = null;
  let viimTexCanvas = null;
  const ctx = {
    Ajo,
    H,
    HUONE: 1259,
    TIE_ALLA: 3,
    e: { getRoomObjects: () => [o] },
    paikkaNyt: obj => obj._p,
    koko: pohja => pohja,
    arvo: () => 2,
    hae: (lib) => (lib === 'country_grass' ? grassAsset : null),
    uusi: (w, h) => makeCanvas(w, h),
    koukuta: (_vis, fn) => { koukkuFn = fn; },
    tekstuuri: (_vis, c) => { viimTexCanvas = c; return { cleaned: true, c }; },
    vaihdaKuva: () => true,
    paivitetty: () => {},
  };
  vm.runInNewContext(lohkoKoodi + '\nsiistiReunat();', ctx);
  assert(typeof koukkuFn === 'function', 'country_grass ei saanut siistiReunat()-koukkua');
  koukkuFn(vis, 64);
  assert.strictEqual(s0.visible, true, 'country_grass-palan ruohokerros (sprite 0) piilotettiin');
  assert.strictEqual(s1.visible, true, 'country_grass-palan sprite 1 piilotettiin');
  assert(viimTexCanvas, 'country_grass-kuvaa ei puhdistettu');
  const d = viimTexCanvas._px;
  assert.strictEqual(d[3], 255, 'ruohopikseli (61,67,21) ei säilynyt peittävänä');
  assert.strictEqual(d[7], 255, 'ruohopikseli (61,67,21) ei säilynyt peittävänä');
  assert.strictEqual(d[11], 0, 'alareunan ääriviiva (37,41,12) ei puhdistunut läpinäkyväksi');
  assert.strictEqual(d[15], 0, 'alareunan ääriviiva (37,41,12) ei puhdistunut läpinäkyväksi');
  return 'ruohokerros näkyy (2/2 spriteä visible), ääriviiva (37,41,12) poistettu';
});

if (vikoja) {
  console.log(`\nEPÄONNISTUI: ${vikoja} kohtaa`);
  process.exit(1);
}
console.log('\nKAIKKI 16 TARKISTUSTA LÄPI');
