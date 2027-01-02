'use strict';
// Kerrosvakiot, kiikarin aikainen nosto/palautus ja puhelimen kolikkorivin väistö.
// Aja: node tyokalut/testi-1381-kerrokset.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const peliPolku = path.join(__dirname, '..', 'huoneet', '1381-peli.js');
const lahde = fs.readFileSync(peliPolku, 'utf8').split('\r\n').join('\n');

global.window = { squidAsetukset: {} };
new Function(fs.readFileSync(path.join(__dirname, '..', 'huoneet', '1381-asetukset.js'), 'utf8'))();
global.kupla = { roomId: () => 1381 };
const peli = require(peliPolku);
delete global.window;
delete global.kupla;

const { KERROKSET, MOBIILI_LEVEYS_PX, ILMOITUS_YLA, laskeKerros, laskeYlaIlmoitusTop } = peli;

test('ei-kiikarikerrokset ovat välillä 91-99 ja säilyttävät järjestyksen', () => {
  const eiKiikari = ['vinkki', 'napit', 'viesti', 'sivuNappi', 'paneeli', 'ilmoitus'];
  for (const nimi of eiKiikari) {
    const z = KERROKSET[nimi];
    assert.equal(Number.isInteger(z), true, nimi);
    assert.ok(z >= 91 && z <= 99, `${nimi}: ${z} ei ole välillä 91-99`);
    assert.ok(z < 100, `${nimi}: pitää olla oikean yläkulman rivin (100) alla`);
    assert.ok(z < 401, `${nimi}: pitää olla hotellin ikkunoiden (401+) alla`);
  }
  assert.ok(KERROKSET.vinkki < KERROKSET.viesti);
  assert.ok(KERROKSET.napit < KERROKSET.sivuNappi);
  assert.ok(KERROKSET.viesti < KERROKSET.ilmoitus);
  assert.ok(KERROKSET.sivuNappi < KERROKSET.ilmoitus);
  assert.ok(KERROKSET.paneeli < KERROKSET.ilmoitus);
});

test('kiikarikerrokset pysyvät päällimmäisinä ja järjestyksessä', () => {
  assert.ok(KERROKSET.kiikariKanvas > 401);
  assert.ok(KERROKSET.kiikariKanvas < KERROKSET.kiikariChat);
  assert.ok(KERROKSET.kiikariChat < KERROKSET.kiikariTahtain);
  assert.ok(KERROKSET.kiikariTahtain < KERROKSET.kiikariNukke);
  assert.equal(KERROKSET.kiikariNapit, KERROKSET.kiikariNukke);
  assert.ok(KERROKSET.kiikariNukke < KERROKSET.kiikariViesti);
  assert.ok(KERROKSET.kiikariViesti < KERROKSET.kiikariIlmoitus);
});

test('laskeKerros nostaa kiikarin ajaksi ja palauttaa sulkiessa', () => {
  assert.equal(laskeKerros(KERROKSET.viesti, KERROKSET.kiikariViesti, false), KERROKSET.viesti);
  assert.equal(laskeKerros(KERROKSET.viesti, KERROKSET.kiikariViesti, true), KERROKSET.kiikariViesti);
  assert.equal(laskeKerros(KERROKSET.ilmoitus, KERROKSET.kiikariIlmoitus, false), KERROKSET.ilmoitus);
  assert.equal(laskeKerros(KERROKSET.ilmoitus, KERROKSET.kiikariIlmoitus, true), KERROKSET.kiikariIlmoitus);
  assert.equal(laskeKerros(KERROKSET.napit, KERROKSET.kiikariNapit, false), KERROKSET.napit);
  assert.equal(laskeKerros(KERROKSET.napit, KERROKSET.kiikariNapit, true), KERROKSET.kiikariNapit);
});

test('sijoitaUi nostaa ja palauttaa kiikarin aikana näkyvät elementit', () => {
  const alku = lahde.indexOf('const sijoitaUi = () => {');
  const loppu = lahde.indexOf('const kasitteleUiResize = () => {');
  assert.ok(alku > 0 && loppu > alku);
  const koodi = lahde.slice(alku, loppu);

  const teeEl = () => ({ style: {} });
  const tila = {
    putkiCanvas: null,
    ui: teeEl(),
    kuolemaEl: teeEl(),
    ilmoitusEl: teeEl(),
    rundiTaulu: teeEl(),
    kiikariNapit: { laatikko: teeEl() },
    aaniNappi: teeEl(),
    tauluNappi: teeEl(),
    ohjeNappi: teeEl(),
    ohjePaneeli: teeEl(),
    tauluPaneeli: teeEl(),
  };
  const fn = new Function(
    'window', 'haeElementtiRect', 'laskeViestiriviSijainti', 'laskeSivuNapitSijainti', 'laskeTauluSijainti',
    'laskeKerros', 'laskeYlaIlmoitusTop', 'KERROKSET', 'TAPPOLISTA_YLA', 'ILMOITUS_YLA', 'MOBIILI_LEVEYS_PX', 'tila', 'kolikkoriviRect',
    `let putkiCanvas = null, ui = tila.ui, kuolemaEl = tila.kuolemaEl, ilmoitusEl = tila.ilmoitusEl,
         rundiTaulu = tila.rundiTaulu, kiikariNapit = tila.kiikariNapit, aaniNappi = tila.aaniNappi,
         tauluNappi = tila.tauluNappi, ohjeNappi = tila.ohjeNappi, ohjePaneeli = tila.ohjePaneeli,
         tauluPaneeli = tila.tauluPaneeli;
     ${koodi}
     return { asetaPutki: (v) => { putkiCanvas = v; }, sijoitaUi };`,
  );
  const coinRect = { left: 260, top: 0, right: 412, bottom: 78, width: 152, height: 78 };
  const ohj = fn(
    { innerWidth: 412, innerHeight: 860 },
    (sel) => (sel === '.nitro-right-side' ? coinRect : null),
    peli.laskeViestiriviSijainti,
    peli.laskeSivuNapitSijainti,
    peli.laskeTauluSijainti,
    laskeKerros,
    laskeYlaIlmoitusTop,
    KERROKSET,
    30,
    ILMOITUS_YLA,
    MOBIILI_LEVEYS_PX,
    tila,
    peli.kolikkoriviRect,
  );

  // Kiikari kiinni: 91-99 ja yläilmoitukset kolikkorivin (78 px) alle.
  ohj.sijoitaUi();
  assert.equal(tila.ui.style.zIndex, String(KERROKSET.viesti));
  assert.equal(tila.kuolemaEl.style.zIndex, String(KERROKSET.ilmoitus));
  assert.equal(tila.ilmoitusEl.style.zIndex, String(KERROKSET.ilmoitus));
  assert.equal(tila.rundiTaulu.style.zIndex, String(KERROKSET.ilmoitus));
  assert.equal(tila.kiikariNapit.laatikko.style.zIndex, String(KERROKSET.napit));
  assert.equal(tila.kuolemaEl.style.top, '86px');
  assert.equal(tila.ilmoitusEl.style.top, '86px');
  assert.equal(tila.rundiTaulu.style.top, '18%'); // 155 px > 86 px -> ei siirretä

  // Kiikari auki: kaikki nousevat kiikarin päälle.
  ohj.asetaPutki({});
  ohj.sijoitaUi();
  assert.equal(tila.ui.style.zIndex, String(KERROKSET.kiikariViesti));
  assert.equal(tila.kuolemaEl.style.zIndex, String(KERROKSET.kiikariIlmoitus));
  assert.equal(tila.ilmoitusEl.style.zIndex, String(KERROKSET.kiikariIlmoitus));
  assert.equal(tila.rundiTaulu.style.zIndex, String(KERROKSET.kiikariIlmoitus));
  assert.equal(tila.kiikariNapit.laatikko.style.zIndex, String(KERROKSET.kiikariNapit));
  assert.ok(Number(tila.ui.style.zIndex) > KERROKSET.kiikariKanvas);
  assert.ok(Number(tila.kuolemaEl.style.zIndex) > KERROKSET.kiikariKanvas);
  assert.ok(Number(tila.ilmoitusEl.style.zIndex) > KERROKSET.kiikariKanvas);
  assert.ok(Number(tila.rundiTaulu.style.zIndex) > KERROKSET.kiikariKanvas);
  assert.ok(Number(tila.kiikariNapit.laatikko.style.zIndex) > KERROKSET.kiikariKanvas);

  // Kiikari suljetaan: kaikki palaavat alempiin kerroksiin.
  ohj.asetaPutki(null);
  ohj.sijoitaUi();
  assert.equal(tila.ui.style.zIndex, String(KERROKSET.viesti));
  assert.equal(tila.kuolemaEl.style.zIndex, String(KERROKSET.ilmoitus));
  assert.equal(tila.ilmoitusEl.style.zIndex, String(KERROKSET.ilmoitus));
  assert.equal(tila.rundiTaulu.style.zIndex, String(KERROKSET.ilmoitus));
  assert.equal(tila.kiikariNapit.laatikko.style.zIndex, String(KERROKSET.napit));
});

test('laskeYlaIlmoitusTop väistää .nitro-right-side-riviä vain puhelinleveydellä leikatessa', () => {
  const rivi = { left: 250, top: 4, right: 412, bottom: 92, width: 162, height: 88 };
  // Puhelin 412px, leikkaa vaakasuunnassa -> siirtyy bottom + 8 = 100 px
  assert.equal(laskeYlaIlmoitusTop({ perusTop: 30, leveys: 412, elVasen: 12, elOikea: 400, oikeaRiviRect: rivi }), 100);
  // Puhelin 412px, ei leikkaa vaakasuunnassa -> pysyy 30 px
  assert.equal(laskeYlaIlmoitusTop({ perusTop: 30, leveys: 412, elVasen: 12, elOikea: 240, oikeaRiviRect: rivi }), 30);
  // Puhelin 412px, perusTop on jo rivin alapuolella -> pysyy perusTop
  assert.equal(laskeYlaIlmoitusTop({ perusTop: 155, leveys: 412, elVasen: 12, elOikea: 400, oikeaRiviRect: rivi }), 155);
  // Puhelin 412px, ei elementtiä -> pysyy 30 px
  assert.equal(laskeYlaIlmoitusTop({ perusTop: 30, leveys: 412, elVasen: 12, elOikea: 400, oikeaRiviRect: null }), 30);
  // Tietokoneen leveys -> ei koskaan muutu
  assert.equal(laskeYlaIlmoitusTop({ perusTop: 30, leveys: 1280, elVasen: 12, elOikea: 432, oikeaRiviRect: { left: 100, top: 0, right: 1280, bottom: 120, width: 1180, height: 120 } }), 30);
  assert.equal(laskeYlaIlmoitusTop({ perusTop: ILMOITUS_YLA, leveys: 1920, elVasen: 12, elOikea: 1908, oikeaRiviRect: { left: 1700, top: 0, right: 1920, bottom: 120, width: 220, height: 120 } }), ILMOITUS_YLA);
});

test('lähdekoodissa ei ole kovakoodattuja 9999x z-index-arvoja KERROKSET-lohkon ulkopuolella', () => {
  const ulkopuolella = lahde.replace(/const KERROKSET = \{[\s\S]*?\};/, '');
  assert.doesNotMatch(ulkopuolella, /z-index:\s*9999\d/);
  assert.match(lahde, /nappi\.style\.cssText = tauluNappi\.style\.cssText \+/);
  assert.match(lahde, /paneeli\.style\.cssText = tauluPaneeli\.style\.cssText;/);
});

test('kolikkoriviRect rajaa huoneen tiedot pois: väistetään vain kolikkoriviä', () => {
  const oikea = { left: 4, right: 408, width: 404, top: 4, height: 290 };
  // Mitattu 2.1.2027 412x860: huoneen tiedot alkavat 54 px kohdalta ja voivat olla satoja pikseleitä korkeat
  assert.equal(peli.kolikkoriviRect(oikea, { top: 54 }).bottom, 54);
  assert.equal(peli.kolikkoriviRect(oikea, null).bottom, 294);
  assert.equal(peli.kolikkoriviRect(oikea, { top: 0 }).bottom, 294);
  assert.equal(peli.kolikkoriviRect(null, { top: 54 }), null);
  assert.equal(laskeYlaIlmoitusTop({ perusTop: 30, leveys: 412, elVasen: 12, elOikea: 400, oikeaRiviRect: peli.kolikkoriviRect(oikea, { top: 54 }) }), 62);
});
