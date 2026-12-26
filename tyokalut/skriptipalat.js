#!/usr/bin/env node
// skriptipalat.js: lisää, vaihtaa tai poistaa huoneen skriptipalat (esineet, jotka näkyvät mutta eivät ole tiellä) skriptiin huoneet/skriptipalat.js.
//   node tyokalut/skriptipalat.js <huone> <lista.json> --nimi="<huoneen nimi>"    vaihtaa huoneen koko listan
//   node tyokalut/skriptipalat.js <huone> --pois                                   poistaa huoneen palat
// lista.json = [{"lisaa":<typeId>,"x":,"y":,"z":,"suunta":}, ...], sama muoto kuin sisustussuunnitelman toimet.
// Sen jälkeen: node tyokalut/tiivisteet.js, commit ja julkaisu kuten muutkin huoneskriptit.
const fs = require('fs'), path = require('path');
const juuri = path.join(__dirname, '..'), SKRIPTI = 'huoneet/skriptipalat.js';
const [huone, polku] = process.argv.slice(2).filter(a => !a.startsWith('--'));
const pois = process.argv.includes('--pois'), nimi = (process.argv.find(a => a.startsWith('--nimi=')) || '').slice(7);
const virhe = t => { console.error('🔴 ' + t); process.exit(1); };
if (!/^[1-9][0-9]*$/.test(huone || '') || (!pois && !polku)) virhe('käyttö: skriptipalat.js <huone> <lista.json> --nimi="..." | <huone> --pois');

const F = path.join(juuri, SKRIPTI), s = fs.readFileSync(F, 'utf8');
const m = s.match(/\/\* PALAT-ALKU \*\/\nconst PALAT = (\{[\s\S]*?\n\});\n\/\* PALAT-LOPPU \*\//);
if (!m) virhe('PALAT-lohkoa ei löydy: ' + SKRIPTI);
const data = new Function('return ' + m[1])();
if (pois) delete data[huone];
else {
  const lista = JSON.parse(fs.readFileSync(polku, 'utf8')), nahty = new Set();
  if (!Array.isArray(lista) || !lista.length) virhe('lista on tyhjä: ' + polku);
  data[huone] = lista.map((p, i) => {
    for (const k of ['lisaa', 'x', 'y', 'z', 'suunta']) if (typeof p[k] !== 'number') virhe('pala ' + (i + 1) + ': puuttuu ' + k + ' ' + JSON.stringify(p));
    if (p.tila) virhe('pala ' + (i + 1) + ': tila ' + p.tila + ' ei ole tuettu, palat piirretään tilassa 0');
    const r = [p.lisaa, p.x, p.y, p.z, p.suunta], a = r.join();
    if (nahty.has(a)) virhe('pala ' + (i + 1) + ' on listassa kahdesti: ' + a);
    nahty.add(a); return r;
  });
}
const lohko = 'const PALAT = {\n' + Object.entries(data).map(([h, ps]) => '  ' + h + ': [\n' + ps.map(p => '    ' + JSON.stringify(p) + ',').join('\n') + '\n  ],').join('\n') + '\n};';

const J = path.join(juuri, 'huoneet.json'), json = JSON.parse(fs.readFileSync(J, 'utf8')), h = json.huoneet[huone];
if (pois) {
  if (h) { h.skriptit = h.skriptit.filter(x => x !== SKRIPTI); if (!h.skriptit.length) delete json.huoneet[huone]; }
} else if (h) { if (!h.skriptit.includes(SKRIPTI)) h.skriptit.push(SKRIPTI); }
else { if (!nimi) virhe('huone ' + huone + ' on uusi: anna --nimi="..."'); json.huoneet[huone] = { nimi, skriptit: [SKRIPTI] }; }
fs.writeFileSync(F, s.replace(m[0], () => '/* PALAT-ALKU */\n' + lohko + '\n/* PALAT-LOPPU */'));
fs.writeFileSync(J, JSON.stringify(json, null, 2) + '\n');
console.log('✅ huone ' + huone + ': ' + (pois ? 'palat poistettu' : data[huone].length + ' palaa') + ' · seuraavaksi node tyokalut/tiivisteet.js');
