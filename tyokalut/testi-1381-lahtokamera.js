// node tyokalut/testi-1381-lahtokamera.js : lähtörivillä odottavat pelaajat mahtuvat lahto_etu-kameran syvyysasteikkoon (muuten peite pyyhkii heidät kokonaan)
const fs = require('fs'), path = require('path'), test = require('node:test'), assert = require('node:assert');
const l = fs.readFileSync(path.join(__dirname, '../huoneet/1381-tv.js'), 'utf8');
const a = l.indexOf("nimi: 'lahto_etu'"), o = l.slice(a, l.indexOf('},', a));
const luku = (n) => { const b = o.indexOf('[', o.indexOf(n + ': [')); return JSON.parse(o.slice(b, o.indexOf(']', b) + 1)); };

test('rivit 52-55 ovat asteikon sisällä, syvyys mitataan huoneen nollasta', () => {
  const [s0, s1] = luku('syvyys'), m = luku('pv'), n = Math.hypot(m[3], m[11]);
  for (let x = 4; x <= 35; x++) for (let y = 52; y <= 55; y++) {
    const arvo = (((x + 0.5) * m[3] + (y + 0.5) * m[11]) / n - s0) / (s1 - s0) * 254;
    assert.ok(arvo > 0 && arvo < 254, x + ',' + y + ' -> ' + arvo);
  }
});
