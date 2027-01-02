'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PELI_POLKU = path.join(__dirname, '..', 'huoneet', '1369-peli.js');
const peli = require(PELI_POLKU);
const PELI_KOODI = fs.readFileSync(PELI_POLKU, 'utf8');

if (!process.env.SQUID_YDIN) throw new Error('Aseta SQUID_YDIN = pelipalvelimen kupla-squid.js:n polku');
const { luoYdin, VAKIOT, ELE_NIMET } = require(process.env.SQUID_YDIN);
// Nukke odottaa pelaajien liikettä ennen kääntymistä (oma testi palvelimen testeissä). Näissä kokeissa pelaaja seisoo, joten odotus pois.
if (VAKIOT) Object.assign(VAKIOT, { LIIKE_MIN_MS: 0, LIIKE_ODOTUS_MAX_MS: 0 });

function luoKello(alku = 10000) {
  let nyt = alku;
  return {
    now: () => nyt,
    advance: (ms) => { nyt += ms; return nyt; },
  };
}

function eteneKello(ydin, kello, ms, askel = 100) {
  let jaljella = ms;
  while (jaljella > 0) {
    const dt = Math.min(askel, jaljella);
    kello.advance(dt);
    ydin.tikki();
    jaljella -= dt;
  }
}

function yhdistaPelaaja(ydin, nimi, x, y, d = 0) {
  const saadut = [];
  const y_ = ydin.yhdista((t) => saadut.push(JSON.parse(t)));
  const laheta = (o) => y_.vastaanota(JSON.stringify(o));
  laheta({ t: 'hei', nimi, x, y, d, vierailu: 'v-' + nimi });
  return { saadut, laheta, sulje: y_.sulje };
}

function aloitaVihrea(ydin, kello, pelaajat) {
  eteneKello(ydin, kello, VAKIOT.LASKENTA_MS + 100);
  assert.equal(ydin.tila().vaihe, 2);
}

function etenePunaiseen(ydin, kello, maxMs = 20000) {
  let kulunut = 0;
  while (ydin.tila().vaihe === 2 && kulunut < maxMs) {
    eteneKello(ydin, kello, 100, 100);
    kulunut += 100;
  }
  assert.equal(ydin.tila().vaihe, 3, 'piti siirtya punaiseen');
  return kulunut;
}

function eteneSeuraavaanVihreaan(ydin, kello, maxMs = 20000) {
  let kulunut = 0;
  while (ydin.tila().vaihe !== 2 && kulunut < maxMs) {
    eteneKello(ydin, kello, 100, 100);
    kulunut += 100;
  }
  return kulunut;
}

test('vihrealla aloitettu vilkutus joka jatkuu punaisen armon yli on rike', () => {
  const kello = luoKello();
  // arpa=0 => vihrea = 4783 + 300 = 5083 ms; jos vilkutus alkaa juuri ennen punaista, se jatkuu 5000 ms
  const ydin = luoYdin({ botitAlussa: false, kello: kello.now, arpa: () => 0 });
  const p = yhdistaPelaaja(ydin, 'P1', 14, 53);
  aloitaVihrea(ydin, kello, [p]);
  p.laheta({ t: 'sijainti', x: 14, y: 25, d: 0 });
  // etene 4800 ms vihrealla, aloita vilkutus (kesto 5000 ms => kestaa ~4700 ms punaisella)
  eteneKello(ydin, kello, 4800);
  assert.equal(ydin.tila().vaihe, 2);
  p.laheta({ t: 'ele', ele: 'heilutus' });
  etenePunaiseen(ydin, kello);
  // armon aikana ei viela ammuta / merkitä, armon jalkeen merkitaan
  eteneKello(ydin, kello, VAKIOT.ARMO_MS + 200);
  etenePunaiseenLoppu(ydin, kello);
  const laukaukset = p.saadut.filter((m) => m.t === 'laukaus');
  assert.equal(laukaukset.length, 1, 'kesken olevasta vilkutuksesta pitai ampua');
});

function etenePunaiseenLoppu(ydin, kello, maxMs = 20000) {
  let kulunut = 0;
  while (ydin.tila().vaihe !== 2 && ydin.tila().vaihe !== 0 && kulunut < maxMs) {
    eteneKello(ydin, kello, 100, 100);
    kulunut += 100;
  }
}

test('eleen loppuminen punaisella (tanssi_loppu) ei ole rike', () => {
  const kello = luoKello();
  const ydin = luoYdin({ botitAlussa: false, kello: kello.now, arpa: () => 0 });
  const p = yhdistaPelaaja(ydin, 'P1', 14, 53);
  aloitaVihrea(ydin, kello, [p]);
  p.laheta({ t: 'sijainti', x: 14, y: 25, d: 0 });
  p.laheta({ t: 'ele', ele: 'tanssi' });
  etenePunaiseen(ydin, kello);
  // pysayta tanssi punaisen armon aikana (ei pitaisi olla rike!)
  eteneKello(ydin, kello, 200);
  p.laheta({ t: 'ele', ele: 'tanssi_loppu', punaisella: true });
  etenePunaiseenLoppu(ydin, kello);
  const laukaukset = p.saadut.filter((m) => m.t === 'laukaus');
  assert.equal(laukaukset.length, 0, 'tanssin loppuminen armon aikana ei saa ampua');
});

test('paikallaan istuminen ja makaaminen ennen punaista ei ole rike', () => {
  const kello = luoKello();
  const ydin = luoYdin({ botitAlussa: false, kello: kello.now, arpa: () => 0 });
  const p1 = yhdistaPelaaja(ydin, 'P1', 14, 53);
  const p2 = yhdistaPelaaja(ydin, 'P2', 15, 53);
  aloitaVihrea(ydin, kello, [p1, p2]);
  p1.laheta({ t: 'sijainti', x: 14, y: 25, d: 0 });
  p2.laheta({ t: 'sijainti', x: 15, y: 25, d: 0 });
  p1.laheta({ t: 'ele', ele: 'istuminen' });
  p2.laheta({ t: 'ele', ele: 'makuu' });
  etenePunaiseen(ydin, kello);
  etenePunaiseenLoppu(ydin, kello);
  assert.equal(p1.saadut.filter((m) => m.t === 'laukaus').length, 0);
  assert.equal(p2.saadut.filter((m) => m.t === 'laukaus').length, 0);
});

test('kello pysahtyy punaisella ja ampumisen aikana ja jatkaa vihrealla', () => {
  const kello = luoKello();
  const ydin = luoYdin({ botitAlussa: false, kello: kello.now, arpa: () => 0 });
  const p = yhdistaPelaaja(ydin, 'P1', 14, 53);
  aloitaVihrea(ydin, kello, [p]);
  p.laheta({ t: 'sijainti', x: 14, y: 25, d: 0 });
  etenePunaiseen(ydin, kello);
  const aikaPunaisenAlussa = ydin.tila().aikaMs;
  assert.ok(aikaPunaisenAlussa > VAKIOT.KESTO_MS - 10000 && aikaPunaisenAlussa < VAKIOT.KESTO_MS - 4000);
  eteneKello(ydin, kello, 1500);
  assert.equal(ydin.tila().vaihe, 3);
  assert.equal(ydin.tila().aikaMs, aikaPunaisenAlussa, 'kellon on pysahdyttava punaisella');
});

test('nuken tahti kiihtyy suoraviivaisesti 1.0 -> 1.6 ja laulu ei katkea millaan kertoimella', () => {
  assert.equal(VAKIOT.LAULU_NOPEUS_ALKU, 1.0);
  assert.equal(VAKIOT.LAULU_NOPEUS_LOPPU, 1.6);

  const kello = luoKello();
  const ydin = luoYdin({ botitAlussa: false, kello: kello.now, arpa: () => 0 });
  const p = yhdistaPelaaja(ydin, 'P1', 14, 53);
  aloitaVihrea(ydin, kello, [p]);
  p.laheta({ t: 'sijainti', x: 14, y: 25, d: 0 });

  const kertoimet = [];
  for (let i = 0; i < 6; i++) {
    const t = ydin.tila();
    assert.equal(t.vaihe, 2);
    assert.equal(typeof t.nopeusKerroin, 'number');
    kertoimet.push(t.nopeusKerroin);
    const lauluMs = VAKIOT.LAULU_KESTO_MS / t.nopeusKerroin;
    assert.ok((ydin.vaiheMs ? ydin.vaiheMs() : ydin.tila().jaljellaMs) >= lauluMs - 1, `laulu ei saa katketa: ${(ydin.vaiheMs ? ydin.vaiheMs() : ydin.tila().jaljellaMs)} < ${lauluMs}`);
    etenePunaiseen(ydin, kello);
    if (ydin.tila().aikaMs <= 0) break;
    eteneSeuraavaanVihreaan(ydin, kello);
    if (ydin.tila().vaihe !== 2) break;
  }
  assert.equal(kertoimet[0], 1.0);
  assert.ok(kertoimet[kertoimet.length - 1] > kertoimet[0], 'kertoimen pitaa nousta kierroksen aikana');
});

test(':jump (expression 6) ja :67 (expression 67) tunnistetaan eleiksi', () => {
  assert.equal(peli.ELE_NIMET[6], 'hyppy');
  assert.equal(peli.ELE_NIMET[67], '67');
  assert.ok(ELE_NIMET.has('hyppy'));
  assert.ok(ELE_NIMET.has('67'));

  const muisti = peli.luoEleMuisti();
  assert.deepEqual(peli.tulkkaaEle({ unitId: 1, expression: 6 }, muisti), [{ unitId: 1, ele: 'hyppy' }]);
  assert.deepEqual(peli.tulkkaaEle({ unitId: 1, expression: 67 }, muisti), [{ unitId: 1, ele: '67' }]);
});

test('tyonto- ja vetokomennon kaiku tunnistetaan ja TYONTAJA_RIKE-vakio ohjaa riketta', () => {
  assert.equal(VAKIOT.TYONTAJA_RIKE, true);
  assert.ok(ELE_NIMET.has('tyonto'));
  assert.ok(ELE_NIMET.has('veto'));
  assert.equal(peli.onkoTyonnosKaiku('* Työntää pelaajaa Testi kauemmas *'), 'tyonto');
  assert.equal(peli.onkoTyonnosKaiku('* Vetää pelaajan Testi viereensä *'), 'veto');
  assert.equal(peli.onkoTyonnosKaiku('* Pushes Testi away from him *'), 'tyonto');
  assert.equal(peli.onkoTyonnosKaiku('* Pulls Testi towards her *'), 'veto');
  assert.equal(peli.onkoTyonnosKaiku('hei kaikki'), null);

  const kello = luoKello();
  const ydin = luoYdin({ botitAlussa: false, kello: kello.now, arpa: () => 0 });
  const p = yhdistaPelaaja(ydin, 'P1', 14, 53);
  aloitaVihrea(ydin, kello, [p]);
  p.laheta({ t: 'sijainti', x: 14, y: 25, d: 0 });
  etenePunaiseen(ydin, kello);
  p.laheta({ t: 'ele', ele: 'tyonto', punaisella: true });
  etenePunaiseenLoppu(ydin, kello);
  assert.equal(p.saadut.filter((m) => m.t === 'laukaus').length, 1, 'tyontaja punaisella ammutaan');
});

test('100 kierroksen simulaatio: montako % tarkoista pelaajista ehtii maaliin (reagointi 0,3 s ja 0,8 s)', () => {
  // Kentan pituus: y=53 -> y=9 = 53 ruutua, habbo kavely ~0,5 s/ruutu (2 ruutua/s)
  const MATKA_S = 53 * 0.5;
  function simuloi(reagointiS) {
    let maaliin = 0;
    for (let k = 0; k < 100; k++) {
      let siemen = (k + 1) * 2654435761 >>> 0;
      const rnd = () => { siemen = (siemen * 1664525 + 1013904223) >>> 0; return siemen / 0x100000000; };
      let kelloMs = VAKIOT.KESTO_MS;
      let edettyS = 0;
      while (kelloMs > 0 && edettyS < MATKA_S) {
        const osuus = Math.max(0, Math.min(1, (VAKIOT.KESTO_MS - kelloMs) / VAKIOT.KESTO_MS));
        const kerroin = VAKIOT.LAULU_NOPEUS_ALKU + osuus * (VAKIOT.LAULU_NOPEUS_LOPPU - VAKIOT.LAULU_NOPEUS_ALKU);
        const lauluMs = VAKIOT.LAULU_KESTO_MS / kerroin;
        const viiveMs = (VAKIOT.VIHREA_VIIVE_MIN_MS + rnd() * (VAKIOT.VIHREA_VIIVE_MAX_MS - VAKIOT.VIHREA_VIIVE_MIN_MS)) / kerroin;
        const vihreaMs = lauluMs + viiveMs;
        const todellinenVihreaMs = Math.min(kelloMs, vihreaMs);
        const liikkuS = Math.max(0, (todellinenVihreaMs / 1000) - reagointiS);
        edettyS += liikkuS;
        kelloMs -= todellinenVihreaMs;
      }
      if (edettyS >= MATKA_S) maaliin++;
    }
    return maaliin;
  }
  const p03 = simuloi(0.3);
  const p08 = simuloi(0.8);
  console.log(`SIMULAATIO (100 kierrosta, loppu=${VAKIOT.LAULU_NOPEUS_LOPPU}): 0.3s -> ${p03}%, 0.8s -> ${p08}%`);
  assert.ok(Number.isFinite(p03) && p03 >= 0 && p03 <= 100);
  assert.ok(Number.isFinite(p08) && p08 >= 0 && p08 <= 100);
});
