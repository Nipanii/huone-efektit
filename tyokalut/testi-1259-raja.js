// tyokalut/testi-1259-raja.js — tarkistaa huoneen 1259 ja ympäröivän maailman rajan vaihettumisen kaikilta neljältä reunalta.
// Käyttö: node tyokalut/testi-1259-raja.js [työpuu]
'use strict';
const assert = require('assert');
const path = require('path');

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

if (vikoja) {
  console.log(`\nEPÄONNISTUI: ${vikoja} kohtaa`);
  process.exit(1);
}
console.log('\nKAIKKI 12 TARKISTUSTA LÄPI');
