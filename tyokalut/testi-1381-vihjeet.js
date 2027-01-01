'use strict';
// Vihjeet häviävät itsestään ja klikkaamalla, suljettu ei palaa (omistaja 1.1.2027 10:05). Aja: node tyokalut/testi-1381-vihjeet.js
const test = require('node:test');
const assert = require('node:assert/strict');
global.window = { squidAsetukset: {} };
new Function(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'huoneet', '1381-asetukset.js'), 'utf8'))();
global.kupla = { roomId: () => 1381 };
const peli = require('../huoneet/1381-peli.js');
delete global.window;
delete global.kupla;
const { luoViestiTila, paivitaViesti, suljeVihje, VIHJE_MS, PORRAS_VIHJE_MS } = peli;

// Jokainen vihje: miten se tulee näkyviin ja missä pelaaja seisoo sen jälkeen.
const LOUNGE = { vaihe: 2, kello: 20, alue: 'lounge', voittaja: true, vihjeAlueella: false };
const VIHJEET = {
  lounge: { ennen: { ...LOUNGE, alue: 'maali' }, nyt: { ...LOUNGE, vihjeAlueella: true }, teksti: /Haluatko ampujaksi/, kesto: VIHJE_MS },
  porras: { ennen: LOUNGE, nyt: { ...LOUNGE, vartija: true }, teksti: /Seuraa nuolia/, kesto: PORRAS_VIHJE_MS },
  'porras muurilla': { ennen: LOUNGE, nyt: { ...LOUNGE, vartija: true, alue: 'parveke' }, teksti: /Seuraa nuolia/, kesto: PORRAS_VIHJE_MS },
  asu: { ennen: LOUNGE, nyt: { ...LOUNGE, salissa: true }, teksti: /Omat vaatteet/, kesto: VIHJE_MS },
  maali: { ennen: { ...LOUNGE, alue: 'kentta' }, nyt: { ...LOUNGE, alue: 'maali' }, alusta: (t) => { t.maaliVihje = true; }, teksti: /Pääsit maaliin/, kesto: VIHJE_MS },
  lahto: { ennen: { ...LOUNGE, vaihe: 0, alue: 'lahto', voittaja: false }, nyt: { ...LOUNGE, alue: 'lahto', voittaja: false }, teksti: /Pääse maaliin/, kesto: VIHJE_MS },
};
const alku = (v) => {
  const t = luoViestiTila();
  const aja = (o, nyt) => paivitaViesti(t, { laskentaKaynnissa: true, yhteysAuki: true, ...o, nyt });
  aja(v.ennen, 10000);
  aja(v.ennen, 20000);
  if (v.alusta) v.alusta(t);
  return { t, aja };
};

for (const [nimi, v] of Object.entries(VIHJEET)) {
  test(`${nimi}: häviää ajallaan, vaikka pelaaja jää paikalleen`, () => {
    const { aja } = alku(v);
    assert.match(aja(v.nyt, 20100), v.teksti);
    assert.match(aja(v.nyt, 20100 + v.kesto - 200), v.teksti);
    for (let ms = v.kesto; ms < v.kesto + 120000; ms += 1000) assert.doesNotMatch(aja(v.nyt, 20100 + ms), v.teksti, `${ms} ms`);
  });
  test(`${nimi}: klikkaus sulkee heti eikä sama vihje palaa samalla käynnillä`, () => {
    const { t, aja } = alku(v);
    assert.match(aja(v.nyt, 20100), v.teksti);
    assert.equal(suljeVihje(t), true);
    assert.doesNotMatch(aja(v.nyt, 20200), v.teksti);
    aja(v.ennen, 21000);
    if (v.alusta) v.alusta(t);
    assert.doesNotMatch(aja(v.nyt, 22000), v.teksti);
  });
}

test('salasana: loungeen astuessa asukopin ohjeen jälkeen, peräkkäin, oma 10 s', () => {
  const v = VIHJEET.asu;
  const sali = { ...v.nyt, salasana: 'sana' };
  const a = alku(v);
  assert.match(a.aja(sali, 20100), /Omat vaatteet/);
  assert.equal(a.aja(sali, 20100 + VIHJE_MS), 'Salasana loungeen: sana. Kirjoita se chattiin, niin pääset tänne suoraan ensi kerralla.');
  assert.match(a.aja(sali, 20100 + 2 * VIHJE_MS - 100), /Salasana/);
  for (let ms = 2 * VIHJE_MS; ms < 200000; ms += 1000) assert.doesNotMatch(a.aja(sali, 20100 + ms), /Salasana|vaatteet/);
  // Suljettu asukopin ohje päästää salasanan heti; suljettu salasana ei palaa.
  const b = alku(v);
  b.aja(sali, 20100);
  suljeVihje(b.t);
  assert.match(b.aja(sali, 20200), /Salasana/);
  suljeVihje(b.t);
  assert.doesNotMatch(b.aja(sali, 20300), /Salasana/);
  b.aja(v.ennen, 21000);
  assert.doesNotMatch(b.aja(sali, 22000), /Salasana/);
});
test('salasana: ei maalissa, ei ilman läpäisyä', () => {
  const m = alku(VIHJEET.maali);
  assert.doesNotMatch(m.aja({ ...VIHJEET.maali.nyt, salasana: 'sana' }, 20100), /Salasana/);
  const a = alku(VIHJEET.asu);
  for (let ms = 0; ms < 60000; ms += 1000) assert.doesNotMatch(a.aja(VIHJEET.asu.nyt, 20100 + ms), /Salasana/);
});
test('pelin tilatieto ei sulkeudu: aloituslaskuri ja yhteyskatko', () => {
  const t = luoViestiTila();
  const o = { vaihe: 0, laskentaKaynnissa: true, kello: 9, alue: 'lahto', yhteysAuki: true };
  assert.match(paivitaViesti(t, { ...o, nyt: 1000 }), /Peli alkaa 9 s/);
  assert.equal(suljeVihje(t), false);
  assert.match(paivitaViesti(t, { ...o, nyt: 90000 }), /Peli alkaa 9 s/);
  assert.match(paivitaViesti(t, { ...o, yhteysAuki: false, nyt: 91000 }), /katkesi/);
  assert.equal(suljeVihje(t), false);
});
test('salasanan tunnistus: koko viesti, puhe ja huuto, ei kuiskaus eikä lause', () => {
  const k = peli.laskeTarkiste('sana');
  for (const s of ['sana', 'SANA', ' Sana! ', '!sana']) assert.equal(peli.onkoSalasana(1314, [s], k), true, s);
  for (const s of ['tämä on sana', 'sanat', '', null]) assert.equal(peli.onkoSalasana(1314, [s], k), false, String(s));
  assert.equal(peli.onkoSalasana(2085, ['sana'], k), true);
  assert.equal(peli.onkoSalasana(1543, ['kaveri sana'], k), false);
});
test('paluulaatta: piste kallistetun nelikulmion sisällä', () => {
  const q = [{ x: 0, y: 0 }, { x: 20, y: 10 }, { x: 0, y: 20 }, { x: -20, y: 10 }];
  assert.equal(peli.pisteSisalla({ x: 0, y: 10 }, q), true);
  assert.equal(peli.pisteSisalla({ x: 15, y: 2 }, q), false);
});

test('superveto pysähtyy, tavallinen veto, työntö ja muu puhe menevät läpi', () => {
  const { onkoSuperveto, onkoSupervetoMinuun } = peli;
  for (const t of [':spull Kalle', ' :SuperPull kalle', ':superveda Kalle', ':spull']) for (const o of [1314, 2085]) assert.equal(onkoSuperveto(o, [t, 0]), true, t);
  assert.equal(onkoSuperveto(1543, ['Kalle :spull Kalle', 0]), true);
  for (const t of [':pull Kalle', ':push Kalle', ':veda Kalle', 'sano :spull Kalle', ':spullo', 'spull']) assert.equal(onkoSuperveto(1314, [t, 0]), false, t);
  assert.equal(onkoSuperveto(3320, [':spull x']), false);
  const veto = '* vetää pelaajan Kalle viereensä *';
  assert.equal(onkoSupervetoMinuun(veto, 'kalle', { x: 10, y: 10 }, { x: 20, y: 10 }), true);
  assert.equal(onkoSupervetoMinuun(veto, 'kalle', { x: 10, y: 10 }, { x: 12, y: 12 }), false);
  assert.equal(onkoSupervetoMinuun(veto, 'kalle', { x: 10, y: 10 }, { x: 13, y: 10 }), false); // askel kesken: ei varma
  assert.equal(onkoSupervetoMinuun(veto, 'Ville', { x: 10, y: 10 }, { x: 20, y: 10 }), false);
  assert.equal(onkoSupervetoMinuun('* pulls Kalle towards them *', 'Kalle', { x: 10, y: 10 }, { x: 10, y: 30 }), true);
});
