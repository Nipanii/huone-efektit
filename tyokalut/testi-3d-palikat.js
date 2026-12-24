// Pinottavat ja vierekkäiset palikat 3D:ssä: ei rakoja, mikään ei työnny ylemmän läpi, ei reikiä ylhäältä eikä sivulta. Mittari: 3d-mittari.js.
//   node tyokalut/testi-3d-palikat.js [työpuu]     oletus tämä työpuu; exit 1, jos jokin kohta ei mene läpi. Ei selainta, ei hotellia.
// Kuvat piirretään tässä laatikoista hotellin kuvakulmasta, ja niissä on samat ansat kuin kalusteissa: kuva pari pikseliä jalanjälkeä kapeampi,
//   kuvan korkeus suurempi kuin pinoamiskorkeus, porras, ja jalanjälki yli yhden ruudun.
'use strict';
const fs = require('fs'), path = require('path'), { avaa } = require('./nakyma-nodessa.js'), { palikat, sivut } = require('./3d-mittari.js');
const PUU = path.resolve(process.argv[2] || path.join(__dirname, '..')), KYNNYS = JSON.parse(fs.readFileSync(path.join(PUU, 'huoneet/3d-kalusteet-muodot.json'), 'utf8')).kynnys;

// osat = [[x0, y0, z0, x1, y1, z1]] kalusteen alkuruudun kulmasta ruutuina, kun kaluste on suunnassa 2. Suunta 4 on sen peilikuva, kuten hotellin kivissä.
function kuva(osat, vari, peili) {
  const o = peili ? osat.map(([a, b, c, d, e, f]) => [b, a, c, e, d, f]) : osat, X = o.flatMap(b => [(b[0] - b[4]) * 32, (b[3] - b[1]) * 32]), Y = o.flatMap(b => [(b[0] + b[1]) * 16 - b[5] * 32, (b[3] + b[4]) * 16 - b[2] * 32]);
  const l = Math.floor(Math.min(...X)), t = Math.floor(Math.min(...Y)), w = Math.ceil(Math.max(...X)) - l, h = Math.ceil(Math.max(...Y)) - t, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = (x + l + 0.5) / 32, s = (y + t + 0.5) / 16; let paras = -Infinity, savy = 0;   // katsesuora: x - y = d, x + y - 2z = s; suurin z on lähinnä katsojaa
    for (const b of o) {
      const kohdat = [[2, b[5], 1], [0, b[3], peili ? 0.8 : 0.6], [1, b[4], peili ? 0.6 : 0.8]];
      for (const [ak, taso, v] of kohdat) {
        const z = ak === 2 ? taso : ak === 0 ? (2 * taso - d - s) / 2 : (2 * taso + d - s) / 2, a = (s + 2 * z + d) / 2, c = (s + 2 * z - d) / 2;
        if (a >= b[0] - 1e-6 && a <= b[3] + 1e-6 && c >= b[1] - 1e-6 && c <= b[4] + 1e-6 && z >= b[2] - 1e-6 && z <= b[5] + 1e-6 && z > paras) { paras = z; savy = v; }
      }
    }
    if (paras > -Infinity) data.set([vari[0] * savy, vari[1] * savy, vari[2] * savy, 255], (y * w + x) * 4);
  }
  // Hotellin ankkuri on alkuruudun keskipiste (ruudun kulma on 16 pikseliä sen yläpuolella)
  return [{ c: { width: w, height: h, data }, x: l, y: t - 16, nimi: 'x' }];
}
const laji = (osat, vari, sx = 1, sy = 1) => ({ suunnat: [2, 4], sx, sy, h: Math.max(...osat.map(b => b[5])), kuvat: { '0|2': kuva(osat, vari, false), '0|4': kuva(osat, vari, true) } });
const V = 1 / 16;   // sovitusaskel eli 2 kuvapistettä: hotellin kiven kuva (61 pikseliä, jalanjälki 64) sovittuu näin vajaaksi
const LAJIT = {
  laatta: laji([[0, 0, 0, 1, 1, 0.4375]], [120, 120, 125]),            // kuva 0,4375 korkea, seuraava pinotaan 0,3:een
  kivi: laji([[0, 0, 0, 1, 1 - V, 2]], [170, 175, 165]),               // jää yhdeltä sivulta vajaaksi
  porras: laji([[0, 0, 0, 1, 1, 1.5], [0, 0, 1.5, 1, 0.5, 2]], [170, 175, 165]),
  kaappi: laji([[0, 0, 0, 1, 1 - V, 2]], [90, 60, 50]),                // sama muoto kuin kivellä, mutta ei rakennuspalikoiden luettelossa
  pitka: laji([[0, 0, 0, 2, 1 - V, 1]], [150, 130, 110], 1, 2),   // mitat ilmoitetaan suunnasta 0: suunnassa 2 jalanjälki on 2 x 1
};
const huone = (() => {
  const t = [], p = (nimi, x, y, z, suunta = 2) => t.push([nimi, x, y, z, suunta]);
  for (let x = 2; x < 5; x++) for (let y = 2; y < 4; y++) { p('kivi', x, y, 0, x % 2 ? 2 : 4); p('laatta', x, y, 2); p('kivi', x, y, 2.3); p('laatta', x, y, 4.3, 4); }   // seinä, jossa laatta on kivien välissä
  for (let x = 2; x < 5; x++) p('laatta', x, 4, 0);        // lattiaa vierekkäin
  p('porras', 6, 2, 0); p('porras', 7, 2, 0, 4); p('laatta', 7, 2, 1.5); p('porras', 6, 4, 0, 4);   // paljas porras ja porras, jonka päällä on laatta
  p('pitka', 2, 6, 0); p('pitka', 4, 6, 0); p('pitka', 2, 7, 0); p('laatta', 2, 6, 1); p('laatta', 3, 6, 1);
  p('kaappi', 6, 7, 0); p('kaappi', 7, 7, 0); p('kaappi', 8, 7, 0); p('kaappi', 8, 7, 1.9);
  return t.map(([nimi, x, y, z, suunta], i) => ({ id: i + 1, nimi: 'koe_' + nimi, typeId: 1 + Object.keys(LAJIT).indexOf(nimi), x, y, z, suunta, tila: 0, kuvat: LAJIT[nimi] }));
})();

(async () => {
  console.log('työpuu ' + PUU); let vikoja = 0;
  const kohta = (nimi, vika) => { if (vika.length) vikoja++; console.log((vika.length ? 'VIKA ' : 'ok   ') + nimi + (vika.length ? ': ' + vika.length + ' kpl, esim. ' + vika[0] : '')); };
  const n = await avaa({ puu: PUU, esineet: huone, rakennus: Object.keys(LAJIT).filter(k => k !== 'kaappi').map(k => 'koe_' + k) });
  try {
    await n.valmiiksi(); const lajit = Object.entries(n.nakyma.kappaleet().lajit), m = palikat(n, r => /^koe_(?!kaappi)/.test(r.nimi), r => LAJIT[r.nimi.slice(4)].h);
    console.log(m.esineita + ' esinettä; vastaavuus kuvaan (kynnys ' + KYNNYS + '): ' + lajit.map(([k, q]) => k.split('|')[2] + ' ' + (q.sama || 0).toFixed(3)).join(', '));
    kohta('jokaisen lajin vastaavuus yli kynnyksen', lajit.filter(([, q]) => !(q.sama >= KYNNYS)).map(([k]) => k));
    kohta('jokainen piirretty kappaleena', m.kuvina); kohta('vierekkäiset kohtaavat ilman rakoa', m.raot); kohta('mikään ei työnny ylemmän läpi', m.lapi); kohta('pinotut kohtaavat ilman väliä', m.valit);
    kohta('ylhäältä ja sivuilta umpinainen', m.reiat); kohta('torni ei siirry kameraa kohti', m.siirretty);
    // Portaan jokainen sivu on samassa valossa kuin viereisen kiven sama sivu: lähempänä sitä kuin kiven toista sävyä (valoisa ja varjo)
    const kirkkaus = sivut(n, r => /^koe_(kivi|porras)$/.test(r.nimi)), vaarat = [];
    for (const d of [2, 4]) { const k = kirkkaus['koe_kivi ' + d], p = kirkkaus['koe_porras ' + d], valo = Math.max(k.x1, k.y1), varjo = Math.min(k.x1, k.y1); for (const s of ['x0', 'x1', 'y0', 'y1']) { const toinen = Math.abs(k[s] - valo) < Math.abs(k[s] - varjo) ? varjo : valo; if (!(Math.abs(p[s] - k[s]) < Math.abs(p[s] - toinen))) vaarat.push('suunta ' + d + ' ' + s + ': porras ' + p[s].toFixed(0) + ', kivi ' + k[s].toFixed(0)); } }
    kohta('portaan sivut yhtä valoisat kuin kiven samat sivut', vaarat);
    const kaapit = palikat(n, r => r.nimi === 'koe_kaappi', () => 2);   // piirtyy kuten sovitettiin: reuna jää 1/16 ruutua vajaaksi. Raot: 37-38, 38-39 ja 38-40 (40 alkaa 1,9:stä ja 38 yltää 2:een)
    kohta('kaappi, joka ei ole rakennuspalikka, piirtyy kuten sovitettiin', kaapit.esineita === 4 && !kaapit.kuvina.length && kaapit.raot.length === 3 && kaapit.lapi.length === 1 ? [] : [JSON.stringify(kaapit)]);
    kohta('näkymässä ei virheitä', n.nakyma.tila().virheet.map(t => t.split('\n')[0]));
  } finally { n.sulje(); }
  console.log(vikoja ? vikoja + ' kohtaa ei mene läpi' : 'kaikki läpi'); process.exitCode = vikoja ? 1 : 0;
})().catch(x => { console.error(x); process.exit(1); });
