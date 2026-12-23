// Kaluste, jonka kappale on valmis, piirretään kappaleena, myös silloin kun huoneessa on kaluste, joka vaihtaa kuvaa.
//   node tyokalut/testi-3d-valikerros.js [työpuu]     oletus tämä työpuu; exit 1, jos jokin kohta ei mene läpi. Ei selainta, ei hotellia.
// Vika 23.-24.12.2026: nappi (3d-nappi.user.js) välitti näkymälle vain osan kytkennän funktioista. Ensimmäinen liikkuva kaluste kaatoi koko
//   huoneen rakennuksen, joten kaikki kalusteet jäivät kameraan kääntyviksi kuviksi, vaikka kappaleet oli laskettu.
'use strict';
const fs = require('fs'), path = require('path'), { avaa } = require('./nakyma-nodessa.js');
const PUU = path.resolve(process.argv[2] || path.join(__dirname, '..'));

// Keksitty 1 x 1 -laatikko, korkeus h ruutua: hotellin kuvakulma (ruutu 64 x 32 pikseliä), ylä- ja sivutahot omilla väreillään.
function laatikkokuva(h, vari) {
  const w = 64, k = 32 + h * 32, data = new Uint8ClampedArray(w * k * 4);
  for (let y = 0; y < k; y++) for (let x = 0; x < w; x++) {
    const X = Math.abs(x + 0.5 - 32) / 32, yla = y + 0.5 >= 16 * X && y + 0.5 <= 32 - 16 * X, sivu = !yla && y + 0.5 > 16 && y + 0.5 <= h * 32 + 32 - 16 * X; if (!yla && !sivu) continue;
    const s = yla ? 1 : x < 32 ? 0.8 : 0.6; data.set([vari[0] * s, vari[1] * s, vari[2] * s, 255], (y * w + x) * 4);
  }
  return [{ c: { width: w, height: k, data }, x: -32, y: -h * 32, nimi: 'x' }];
}
const laji = (h, vari) => ({ suunnat: [2, 4], sz: h, kuvat: { '0|2': laatikkokuva(h, vari), '0|4': laatikkokuva(h, vari) } });
const liikkuva = { suunnat: [2], sz: 1, liikkuu: 2, kuvat: { '0|2': laatikkokuva(1, [200, 60, 60]), '0|2|0': laatikkokuva(1, [200, 60, 60]), '0|2|1': laatikkokuva(1, [60, 60, 200]) } };
const matala = laji(1, [160, 150, 120]), korkea = laji(2, [120, 160, 150]);
const paikallaan = [[2, 2, 2, matala], [3, 2, 4, matala], [2, 3, 2, korkea], [4, 4, 4, korkea]].map(([x, y, suunta, k], i) => ({ id: i + 1, nimi: k === matala ? 'koe_matala' : 'koe_korkea', typeId: k === matala ? 1 : 2, x, y, z: 0, suunta, tila: 0, kuvat: k }));
const vaihtuva = { id: 99, nimi: 'koe_vaihtuva', typeId: 3, x: 6, y: 6, z: 0, suunta: 2, tila: 0, kuvat: liikkuva };

let vikoja = 0;
const kohta = (nimi, ok, tieto) => { if (!ok) vikoja++; console.log((ok ? 'ok   ' : 'VIKA ') + nimi + (ok || !tieto ? '' : ' (' + tieto + ')')); };
// Mitkä kalusteet näkymä on piirtänyt kappaleena: niiden osumalaatikko on verkon neliöiden rajat. Tässä riittää neliöiden määrä kaluste kerrallaan paikan mukaan.
const kappaleina = n => { const nahty = new Set(); for (const { g, laji: tapa } of n.verkot()) if (tapa === 'kappale') for (let i = 0; i < g.position.array.length; i += 12) { const P = g.position.array; let x = 0, y = 0; for (let k = 0; k < 4; k++) { x += P[i + k * 3] / 4; y += P[i + k * 3 + 2] / 4; } for (const q of paikallaan) if (x >= q.x && x <= q.x + 1 && y >= q.y && y <= q.y + 1) nahty.add(q.id); } return nahty.size; };

(async () => {
  console.log('työpuu ' + PUU);
  for (const [nimi, esineet, vanhaNappi] of [['ilman liikkuvaa', paikallaan, false], ['huoneessa liikkuva kaluste', [...paikallaan, vaihtuva], false], ['liikkuva kaluste, sivulla vanha nappi', [...paikallaan, vaihtuva], true]]) {
    const n = await avaa({ puu: PUU, esineet, vanhaNappi });
    try {
      await n.valmiiksi();
      const lajit = Object.entries((n.nakyma.kappaleet() || {}).lajit || {}).filter(([k]) => /koe_(matala|korkea)$/.test(k)), valmiita = lajit.filter(([, q]) => q.vaihe === 'valmis').length, virheet = n.nakyma.tila().virheet, m = kappaleina(n);
      kohta(nimi + ': molempien lajien kappaleet valmiit', valmiita === 2, JSON.stringify(lajit));
      kohta(nimi + ': kaikki ' + paikallaan.length + ' paikallaan olevaa piirretty kappaleena', m === paikallaan.length, m + '/' + paikallaan.length);
      kohta(nimi + ': näkymässä ei virheitä', !virheet.length, String(virheet[0]).split('\n')[0]);
      if (nimi === 'huoneessa liikkuva kaluste') {   // luokka: mikä tahansa funktio, jota näkymä kutsuu, on napin välittämä
        const kutsut = [...new Set([...fs.readFileSync(path.join(PUU, 'huoneet/1167-3d-nakyma.js'), 'utf8').matchAll(/KAPPALEET\.([a-zA-Z]+)/g)].map(q => q[1]))], puuttuu = kutsut.filter(k => !n.valitys().includes(k));
        kohta('nappi välittää kaikki näkymän kutsumat funktiot: ' + kutsut.join(', '), kutsut.length > 0 && !puuttuu.length, 'puuttuu ' + puuttuu.join(', '));
      }
    } finally { n.sulje(); }
  }
  console.log(vikoja ? vikoja + ' kohtaa ei mene läpi' : 'kaikki läpi'); process.exitCode = vikoja ? 1 : 0;
})().catch(x => { console.error(x); process.exit(1); });
