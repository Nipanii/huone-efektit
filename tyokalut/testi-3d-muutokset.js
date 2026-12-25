// Kalusteen muutos 3D:n ollessa auki (hissin laatat, rakentaminen): vain muuttunut kaluste rakennetaan, ja kuva on sama kuin huoneessa, joka avattiin
//   valmiiksi muuttuneena. Ennen korjausta jokainen muutos rakensi koko huoneen (huone 1219: 1691 kalustetta, 6,9 s kerralla, 26.12.2026).
//   node tyokalut/testi-3d-muutokset.js [työpuu]     exit 1, jos jokin kohta ei mene läpi. Ei selainta, ei hotellia.
'use strict';
const path = require('path'), { avaa } = require('./nakyma-nodessa.js');
const PUU = path.resolve(process.argv[2] || path.join(__dirname, '..'));

// Laatikko hotellin kuvakulmasta (sama piirto kuin testi-3d-palikat.js, yksi laatikko): koko jalanjälki, korkeus h, oma väri tilaa kohti
function kuva(h, vari, peili) {
  const l = -32, t = Math.floor(-h * 32), w = 64, H = 32 - t, data = new Uint8ClampedArray(w * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) {
    const d = (x + l + 0.5) / 32, s = (y + t + 0.5) / 16; let paras = -Infinity, savy = 0;
    for (const [ak, taso, v] of [[2, h, 1], [0, 1, peili ? 0.8 : 0.6], [1, 1, peili ? 0.6 : 0.8]]) {
      const z = ak === 2 ? taso : ak === 0 ? (2 * taso - d - s) / 2 : (2 * taso + d - s) / 2, a = (s + 2 * z + d) / 2, c = (s + 2 * z - d) / 2;
      if (a >= -1e-6 && a <= 1 + 1e-6 && c >= -1e-6 && c <= 1 + 1e-6 && z >= -1e-6 && z <= h + 1e-6 && z > paras) { paras = z; savy = v; }
    }
    if (paras > -Infinity) data.set([vari[0] * savy, vari[1] * savy, vari[2] * savy, 255], (y * w + x) * 4);
  }
  return [{ c: { width: w, height: H, data }, x: l, y: t - 16, nimi: 'x' }];
}
const laji = (h, varit) => ({ suunnat: [2, 4], sx: 1, sy: 1, sz: h, kuvat: Object.assign({}, ...varit.map((v, i) => ({ [i + '|2']: kuva(h, v, false), [i + '|4']: kuva(h, v, true) }))) });
// litteä: pelkkä hento risti, josta ei tule kappaletta -> jää kameraan kääntyväksi kuvaksi
const risti = vari => { const w = 40, h = 60, data = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (Math.abs(x - 20) < 2 || Math.abs(y - 20) < 2) data.set([...vari, 255], (y * w + x) * 4); return [{ c: { width: w, height: h, data }, x: -20, y: -60, nimi: 'x' }]; };
const LAJIT = () => ({ kivi: laji(1, [[170, 175, 165], [60, 160, 220]]), laatta: laji(0.4375, [[120, 120, 125], [220, 80, 60]]), risti: { suunnat: [2], sx: 1, sy: 1, sz: 1, kuvat: { '0|2': risti([200, 30, 200]), '1|2': risti([30, 200, 30]) } } });
const HUONE = () => {
  const L = LAJIT(), t = [], p = (nimi, x, y, z, tila = 0) => t.push({ id: t.length + 1, nimi: 'koe_' + nimi, typeId: 1 + Object.keys(L).indexOf(nimi), x, y, z, suunta: 2, tila, kuvat: L[nimi] });
  for (let x = 1; x < 7; x++) for (let y = 1; y < 7; y++) if (x !== 4 || y !== 4) p('kivi', x, y, 0);
  p('laatta', 2, 2, 1); p('kivi', 2, 2, 1.3); p('laatta', 5, 5, 1); p('risti', 3, 5, 1); p('risti', 5, 2, 1); p('laatta', 4, 4, 0);
  return t;
};
const id = (h, nimi, x, y, z) => h.find(q => q.nimi === 'koe_' + nimi && q.x === x && q.y === y && q.z === z).id;
const KOHDE = [4, 1, 4], KULMAT = [[Math.PI / 4, Math.PI / 6], [Math.PI * 1.25, Math.PI / 6], [0.2, 1.1], [2.4, 0.4]];
const kuvat = n => KULMAT.map(([kulma, korkeus]) => { n.nakyma.cam.kulma = kulma; n.nakyma.cam.korkeus = korkeus; return n.kuva({ kulma, korkeus, kohde: KOHDE, w: 420, h: 360 }); });
const pikselit = q => q.data || (q.c && q.c.data) || q;
const erot = (a, b) => { let n = 0; const A = pikselit(a), B = pikselit(b); if (!A.length || A.length !== B.length) return -1; for (let i = 0; i < A.length; i += 4) if (A[i] !== B[i] || A[i + 1] !== B[i + 1] || A[i + 2] !== B[i + 2]) n++; return n; };

// Jokainen muutos: tee(huone) muuttaa kalustelistan; sama lista avataan verrokiksi alusta asti
const MUUTOKSET = {
  'tila vaihtuu (hissin laatta)': h => { h.find(q => q.id === id(h, 'laatta', 5, 5, 1)).tila = 1; },
  'kaluste nousee': h => { h.find(q => q.id === id(h, 'laatta', 4, 4, 0)).z = 2.5; },
  'kaluste vaihtaa ruutua': h => { Object.assign(h.find(q => q.id === id(h, 'laatta', 5, 5, 1)), { x: 6, y: 3 }); },
  'kääntyvä kuva vaihtaa tilaa': h => { h.find(q => q.id === id(h, 'risti', 3, 5, 1)).tila = 1; },
  'kääntyvä kuva siirtyy': h => { Object.assign(h.find(q => q.id === id(h, 'risti', 5, 2, 1)), { x: 6, y: 6 }); },
  'uusi kaluste': h => { h.push({ id: 900, nimi: 'koe_kivi', typeId: 1, x: 4, y: 3, z: 1, suunta: 2, tila: 0, kuvat: h[0].kuvat }); },
  'kaluste poistuu': h => { h.splice(h.findIndex(q => q.id === id(h, 'kivi', 6, 6, 0)), 1); },
  'pinon ylin poistuu (alempi näkyy täyskorkeana)': h => { h.splice(h.findIndex(q => q.id === id(h, 'kivi', 2, 2, 1.3)), 1); },
};

(async () => {
  console.log('työpuu ' + PUU); let vikoja = 0;
  const kohta = (nimi, ok, lisa = '') => { if (!ok) vikoja++; console.log((ok ? 'ok   ' : 'VIKA ') + nimi + (lisa ? ': ' + lisa : '')); };
  const rakennus = ['koe_kivi', 'koe_laatta'];
  const vaihdaHuone = (n, h) => {   // sama kuin palvelimen viesti: oliot pysyvät, laskuri nousee
    const oma = new Map(n.oliot.map(o => [o.id, o]));
    for (const q of h) if (!oma.has(q.id)) n.lisaa(q);
    for (let i = n.oliot.length - 1; i >= 0; i--) if (!h.some(q => q.id === n.oliot[i].id)) n.oliot.splice(i, 1);
    for (const q of h) { const v = n.esine(q.id); if (v && v !== q) Object.assign(v, { x: q.x, y: q.y, z: q.z, tila: q.tila }); const o = n.oliot.find(o => o.id === q.id); o.updateCounter++; }
  };
  for (const [nimi, tee] of Object.entries(MUUTOKSET)) {
    const loppu = HUONE(); tee(loppu);
    let vertailu; { const n = await avaa({ puu: PUU, esineet: loppu, rakennus }); try { await n.valmiiksi(); await n.askel(); vertailu = kuvat(n); } finally { n.sulje(); } }
    const n = await avaa({ puu: PUU, esineet: HUONE(), rakennus });
    try {
      await n.valmiiksi(); await n.askel(); const ennen = kuvat(n), v0 = n.nakyma.vertailu().malliVerkko;
      const uusi = HUONE(); tee(uusi); vaihdaHuone(n, uusi);
      await n.valmiiksi(); await n.askel();
      const jalkeen = kuvat(n), ero = jalkeen.map((k, i) => erot(k, vertailu[i])), muuttui = jalkeen.some((k, i) => erot(k, ennen[i]) !== 0);
      kohta(nimi + ': kuva muuttui', muuttui); kohta(nimi + ': sama kuva kuin alusta avattuna', ero.every(e => e === 0), 'eri pikseleitä ' + ero.join(', '));
      kohta(nimi + ': muuta huonetta ei rakennettu uudestaan', n.nakyma.vertailu().malliVerkko === v0);
      const tilat = n.nakyma.tila(); kohta(nimi + ': ei virheitä', !tilat.virheet.length, tilat.virheet.map(q => q.split('\n')[0]).join(' / '));
    } finally { n.sulje(); }
  }
  // Sama laatta vaihtaa väriä monta kertaa: verkkoja ei kerry
  { const n = await avaa({ puu: PUU, esineet: HUONE(), rakennus }); try {
    await n.valmiiksi(); const h = HUONE(), q = h.find(q => q.id === id(h, 'laatta', 5, 5, 1)); let eka = 0;
    for (let i = 1; i <= 12; i++) { q.tila = i % 2; vaihdaHuone(n, h); await n.valmiiksi(); if (i === 2) eka = n.verkot().length; }
    kohta('12 vaihtoa: verkkoja ei kerry', n.verkot().length === eka, n.verkot().length + ' / ' + eka);
    // laatta ja sen alla oleva kivi, jonka korkeus riippuu laatasta; muu huone pysyy yhdessä verkossa, vaikka kaikkien laskurit nousivat
    kohta('vain muuttuneet irrotettu', n.nakyma.tila().irtaimia <= 2, n.nakyma.tila().irtaimia + ' irtainta');
  } finally { n.sulje(); } }
  console.log(vikoja ? vikoja + ' kohtaa ei mene läpi' : 'kaikki läpi'); process.exitCode = vikoja ? 1 : 0;
})().catch(x => { console.error(x); process.exit(1); });
