'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const peli = require('../huoneet/1369-peli.js');
if (!process.env.SQUID_YDIN) throw new Error('Aseta SQUID_YDIN = pelipalvelimen kupla-squid.js:n polku');
const ydinMod = require(process.env.SQUID_YDIN);
ydinMod.VAKIOT.LIIKE_MIN_MS = 0; // testien hahmot seisovat: nukke ei jää odottamaan liikettä
const { luoYdin, VAKIOT } = ydinMod;

const PELI_KOODI = fs.readFileSync(path.join(__dirname, '..', 'huoneet', '1369-peli.js'), 'utf8');

class Vec3 {
  constructor(x = 0, y = 0, z = 0) {
    this.x = x;
    this.y = y;
    this.z = z;
  }
}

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

function luoRaakaYhteys(ydin, nimi, x, y, d = 0) {
  const saadut = [];
  const y_ = ydin.yhdista((t) => saadut.push(JSON.parse(t)));
  const laheta = (o) => y_.vastaanota(JSON.stringify(o));
  const hei = () => laheta({ t: 'hei', nimi, x, y, d, vierailu: 'v-' + nimi });
  const kaikkien = (t) => saadut.filter((m) => m.t === t);
  const viimeinen = (t) => {
    const lista = kaikkien(t);
    return lista.length ? lista[lista.length - 1] : null;
  };
  return { saadut, laheta, hei, kaikkien, viimeinen, sulje: y_.sulje };
}

function luoClient({ userId = 1, nimi = 'P1', x = 12, y = 53, d = 0, ydin = null, kelloObj = null } = {}) {
  const kello = kelloObj || luoKello();
  const chatLahetetyt = [];
  const socketit = [];
  const ajastimet = new Map();
  let seuraavaTimerId = 1;

  const yhteys = { _cryptoState: {}, handleMessages() {} };
  const omaHahmo = {
    id: userId,
    type: 'user',
    _loc: new Vec3(x, y, 0.5),
    _dir: new Vec3(d * 45, 0, 0),
    getLocation() { return this._loc; },
    getDirection() { return this._dir; },
    move(nx, ny, nz = this._loc.z) { this._loc = new Vec3(nx, ny, nz); },
    turn(nd) { this._dir = new Vec3(nd * 45, 0, 0); },
  };
  const userDataMap = new Map([[userId, { name: nimi, webID: userId }]]);
  const session = {
    ownRoomIndex: userId,
    userDataManager: { getUserDataByIndex: (idx) => userDataMap.get(idx) || null },
    sendChatMessage(teksti, tyyli) { chatLahetetyt.push({ teksti, tyyli, at: kello.now() }); },
  };
  const teeKaluste = (id, tila, modelArvot = {}, loc = new Vec3(0, 0, 0)) => ({
    id,
    _state: tila,
    _loc: loc,
    model: {
      _vals: { ...modelArvot, furniture_data: String(tila) },
      getValue(k) { return this._vals[k]; },
      setValue(k, v) { this._vals[k] = v; },
    },
    visualization: { updateSpriteCounter: 0 },
    getLocation() { return this._loc; },
    getState() { return this._state; },
    setState(s) { this._state = s; this.model.setValue('furniture_data', String(s)); },
  });
  const furnit = new Map();
  furnit.set(peli.KELLO_ID, teeKaluste(peli.KELLO_ID, 30, { furniture_type_id: 3645 }, new Vec3(5, 4, 0)));
  furnit.set(peli.NUKKE_ID, teeKaluste(peli.NUKKE_ID, 0, {}, new Vec3(19, 5, 0)));
  for (const sid of peli.SNIPERIT) furnit.set(sid, teeKaluste(sid, peli.SNIPERI_LEPO, {}, new Vec3(0, 12, 0)));

  const elementit = [];
  const luoElementti = (tag) => ({
    tagName: tag.toUpperCase(),
    textContent: '',
    style: {},
    attrs: {},
    parentNode: null,
    children: [],
    setAttribute(k, v) { this.attrs[k] = String(v); },
    appendChild(el) { el.parentNode = this; this.children.push(el); elementit.push(el); },
    removeChild(el) { const i = this.children.indexOf(el); if (i >= 0) this.children.splice(i, 1); el.parentNode = null; },
    remove() { if (this.parentNode) this.parentNode.removeChild(this); },
    addEventListener() {},
    removeEventListener() {},
  });
  const body = luoElementti('body');
  const roomEngine = {
    activeRoomId: peli.HUONE,
    _sessionDataManager: { _userId: userId, _name: nimi },
    _roomSessionManager: { getSession: (id) => (id === peli.HUONE ? session : null), yhteys },
    events: { addEventListener() {}, removeEventListener() {}, dispatchEvent() {} },
    getRoomObjects(rid, cat) {
      if (rid !== peli.HUONE) return [];
      if (cat === 10) return [...furnit.values()];
      if (cat === 100) return [omaHahmo];
      return [];
    },
    getRoomObject(rid, oid, cat) {
      if (rid !== peli.HUONE) return null;
      if (cat === 10) return furnit.get(oid) || null;
      if (cat === 100 && oid === userId) return omaHahmo;
      return null;
    },
  };
  class FakeWS {
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.sent = [];
      this._ydinYhteys = null;
      socketit.push(this);
    }
    open() {
      this.readyState = 1;
      if (ydin) {
        this._ydinYhteys = ydin.yhdista((data) => {
          if (this.readyState === 1 && typeof this.onmessage === 'function') {
            this.onmessage({ data });
          }
        });
      }
      if (typeof this.onopen === 'function') this.onopen();
    }
    send(data) {
      this.sent.push(JSON.parse(data));
      if (this._ydinYhteys) this._ydinYhteys.vastaanota(data);
    }
    close() {
      this.readyState = 3;
      if (this._ydinYhteys) this._ydinYhteys.sulje();
      if (typeof this.onclose === 'function') this.onclose();
    }
  }
  const win = {
    NitroDevTools: { roomEngine },
    S1369_PALVELIMET: ['wss://test/ws'],
    WebSocket: FakeWS,
    matchMedia: () => ({ matches: false }),
    localStorage: { getItem: () => '0', setItem() {} },
  };
  const ctx = {
    window: win,
    document: { body, createElement: luoElementti },
    WebSocket: FakeWS,
    Date: { now: () => kello.now() },
    setInterval(fn, ms) { const id = seuraavaTimerId++; ajastimet.set(id, { fn, ms, interval: true }); return id; },
    clearInterval(id) { ajastimet.delete(id); },
    setTimeout(fn, ms) { const id = seuraavaTimerId++; ajastimet.set(id, { fn, ms, interval: false }); return id; },
    clearTimeout(id) { ajastimet.delete(id); },
    console, Math, Number, String, Boolean, Array, Object, Set, Map, JSON, Promise, WeakMap,
  };
  vm.runInNewContext(`(function(){${PELI_KOODI}})()`, ctx, { filename: '1369-peli.js' });
  return {
    win,
    omaHahmo,
    socketit,
    chatLahetetyt,
    ajaIntervalit() { for (const t of ajastimet.values()) if (t.interval) t.fn(); },
    viestirivi() { const el = elementit.find((x) => x.attrs['data-squid1369'] === 'viestirivi'); return el ? el.textContent : ''; },
    pois() { if (win.squid1369Peli) win.squid1369Peli.pois(); },
  };
}

test('aika loppuu: lahtoalueella seisova ja kentalla oleva ammutaan (AIKA_AMPUU_LAHDOSSA=true)', () => {
  const kello = luoKello(10000);
  const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });
  const cLahto = luoClient({ userId: 1, nimi: 'Lahto', x: 10, y: 53, ydin, kelloObj: kello });
  const cKentta = luoClient({ userId: 2, nimi: 'Kentta', x: 12, y: 53, ydin, kelloObj: kello });
  cLahto.socketit[0].open();
  cKentta.socketit[0].open();

  eteneKello(ydin, kello, VAKIOT.LASKENTA_MS);
  assert.equal(ydin.tila().vaihe, 2);

  // Kentta kävelee kentälle, Lahto jää viivan taakse lähtöalueelle.
  cKentta.omaHahmo.move(12, 20);
  cKentta.ajaIntervalit();
  cLahto.ajaIntervalit();

  for (let i = 0; i < 2000 && ydin.tila().aikaMs > 0 && ydin.tila().vaihe !== 0; i++) {
    eteneKello(ydin, kello, 100);
  }
  for (let i = 0; i < 120 && ydin.tila().vaihe !== 0; i++) {
    eteneKello(ydin, kello, 100);
  }

  const lahtoLaukaukset = cLahto.win.squid1369Peli.loki.filter((x) => x.laukaus !== undefined);
  assert.equal(ydin.tila().vaihe, 0);
  const pLahto = [...ydin.pelaajat.values()].find((p) => p.nimi === 'Lahto');
  const pKentta = [...ydin.pelaajat.values()].find((p) => p.nimi === 'Kentta');
  const ammututIdt = new Set(lahtoLaukaukset.map((x) => x.laukaus));
  assert.equal(ammututIdt.has(pLahto.id), true, 'lahtoalueella seisova ammutaan ajan loppuessa');
  assert.equal(ammututIdt.has(pKentta.id), true, 'kentalla oleva ammutaan');
  assert.equal(lahtoLaukaukset.length, 2);
  assert.match(cLahto.viestirivi(), /aika loppui/i);
  assert.doesNotMatch(cLahto.viestirivi(), /turva/i);
  assert.equal(/[\u2013\u2014]/.test(cLahto.viestirivi()), false, 'ei ajatusviivoja');

  cLahto.pois();
  cKentta.pois();
});

test('kentalla rikkeestä merkitty ja lähtöalueelle palannut ammutaan silti', () => {
  const kello = luoKello(10000);
  const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });
  const a = luoRaakaYhteys(ydin, 'Rikkoja', 10, 53);
  const b = luoRaakaYhteys(ydin, 'Odottaja', 12, 53);
  a.hei();
  b.hei();

  eteneKello(ydin, kello, VAKIOT.LASKENTA_MS);
  // A kentälle, sitten punaiselle ja A liikkuu armon jälkeen -> merkitään.
  a.laheta({ t: 'sijainti', x: 10, y: 20, d: 0 });
  eteneKello(ydin, kello, VAKIOT.VIHREA_MIN_MS + 100);
  assert.equal(ydin.tila().vaihe, 3);
  eteneKello(ydin, kello, VAKIOT.ARMO_MS + 100);
  a.laheta({ t: 'sijainti', x: 10, y: 19, d: 0 });
  // Palaa lähtöalueelle ennen ampumista.
  a.laheta({ t: 'sijainti', x: 10, y: 53, d: 0 });

  eteneKello(ydin, kello, VAKIOT.PUNAINEN_MIN_MS + VAKIOT.TAHTAYS_MAX_MS + 1000);

  const pA = [...ydin.pelaajat.values()].find((p) => p.nimi === 'Rikkoja');
  const pB = [...ydin.pelaajat.values()].find((p) => p.nimi === 'Odottaja');
  const laukaukset = a.kaikkien('laukaus').map((m) => m.kohdeId);
  assert.equal(laukaukset.includes(pA.id), true, 'jo merkitty ammutaan vaikka palasi viivan taakse');
  assert.equal(laukaukset.includes(pB.id), false, 'lahtoalueella odottanutta ei ammuta');
});

test('etulähtö maaliin, kentälle ja taakse (y<53, x 5-35): siirto lähtöön, viesti ja siirtoviiveen suoja', () => {
  const kello = luoKello(10000);
  const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });
  const cOdottaja = luoClient({ userId: 1, nimi: 'Odottaja', x: 10, y: 53, ydin, kelloObj: kello });
  const cMaali = luoClient({ userId: 2, nimi: 'Maalissa', x: 12, y: 8, ydin, kelloObj: kello });
  const cKentta = luoClient({ userId: 3, nimi: 'Kentalla', x: 14, y: 20, ydin, kelloObj: kello });
  const cTakana = luoClient({ userId: 4, nimi: 'Takana', x: 16, y: 6, ydin, kelloObj: kello });
  const cLounge = luoClient({ userId: 5, nimi: 'Loungessa', x: 34, y: 1, ydin, kelloObj: kello });
  const cParveke = luoClient({ userId: 6, nimi: 'Parveke', x: 10, y: 0, ydin, kelloObj: kello });
  for (const c of [cOdottaja, cMaali, cKentta, cTakana, cLounge, cParveke]) c.socketit[0].open();

  eteneKello(ydin, kello, VAKIOT.LASKENTA_MS);
  assert.equal(ydin.tila().vaihe, 2);

  for (const c of [cMaali, cKentta, cTakana]) {
    assert.equal(c.chatLahetetyt.some((m) => m.teksti === 'squid-43'), true, `${c.omaHahmo.id} siirretaan lahtoon`);
    assert.notEqual(c.viestirivi(), '', `${c.omaHahmo.id} nakee etulahtoviestin`);
    assert.equal(/[\u2013\u2014]/.test(c.viestirivi()), false, 'ei ajatusviivoja');
  }
  for (const c of [cOdottaja, cLounge, cParveke]) {
    assert.equal(c.chatLahetetyt.some((m) => m.teksti === 'squid-43'), false, `${c.omaHahmo.id} ei siirreta`);
  }

  // Siirtoviiveen aikana liike maalille, ovelle tai punaisella ei tuota rikettä, voittoa eikä ovesta pääsyä.
  cMaali.omaHahmo.move(6, 6); cMaali.ajaIntervalit();
  cTakana.omaHahmo.move(8, 8); cTakana.ajaIntervalit();
  cTakana.omaHahmo.move(6, 6); cTakana.ajaIntervalit();
  eteneKello(ydin, kello, VAKIOT.VIHREA_MIN_MS + 100);
  assert.equal(ydin.tila().vaihe, 3);
  eteneKello(ydin, kello, VAKIOT.ARMO_MS + 100);
  cKentta.omaHahmo.move(14, 19); cKentta.ajaIntervalit();
  cMaali.omaHahmo.move(9, 8); cMaali.ajaIntervalit();
  cTakana.omaHahmo.move(8, 8); cTakana.ajaIntervalit();

  for (const nimi of ['Maalissa', 'Kentalla', 'Takana']) {
    const p = [...ydin.pelaajat.values()].find((q) => q.nimi === nimi);
    assert.equal(p.voittaja, false, `${nimi} ei tule voittajaksi siirtoviiveen aikana`);
    assert.equal(p.merkitty, false, `${nimi} ei saa rikettä siirtoviiveen aikana`);
  }
  for (const c of [cMaali, cKentta, cTakana]) {
    assert.equal(c.chatLahetetyt.some((m) => m.teksti === 'squid-lounge'), false, 'ei paase ovesta siirtoviiveella');
  }

  // Kun siirto toteutuu (rivi 54 tai lahto), pelaaja voi lähteä heti mukaan ja voittaa normaalisti.
  eteneKello(ydin, kello, VAKIOT.PUNAINEN_MAX_MS);
  assert.equal(ydin.tila().vaihe, 2);
  cMaali.omaHahmo.move(12, 54); cMaali.ajaIntervalit();
  cMaali.omaHahmo.move(12, 53); cMaali.ajaIntervalit();
  cMaali.omaHahmo.move(12, 8); cMaali.ajaIntervalit();
  const pMaali = [...ydin.pelaajat.values()].find((q) => q.nimi === 'Maalissa');
  assert.equal(pMaali.voittaja, true, 'siirron jalkeen voi osallistua ja voittaa');

  for (const c of [cOdottaja, cMaali, cKentta, cTakana, cLounge, cParveke]) c.pois();
});

test('edellisen kierroksen voittaja maalissa siirtyy loungeen, ei lähtöön', () => {
  const kello = luoKello(10000);
  const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });
  const a = luoRaakaYhteys(ydin, 'Voittaja', 10, 53);
  const b = luoRaakaYhteys(ydin, 'Toinen', 12, 53);
  a.hei();
  b.hei();

  eteneKello(ydin, kello, VAKIOT.LASKENTA_MS);
  a.laheta({ t: 'sijainti', x: 10, y: 8, d: 0 });
  assert.equal([...ydin.pelaajat.values()].find((p) => p.nimi === 'Voittaja').voittaja, true);

  // Kierros päättyy ajan loppuun, mutta simuloidaan ettei Voittajan lounge-siirto ole vielä toteutunut.
  for (let i = 0; i < 2000 && ydin.tila().aikaMs > 0 && ydin.tila().vaihe !== 0; i++) {
    eteneKello(ydin, kello, 100);
  }
  eteneKello(ydin, kello, VAKIOT.TAHTAYS_MAX_MS + 1000);
  for (let i = 0; i < 200 && ydin.tila().vaihe === 1; i++) eteneKello(ydin, kello, 100); // telkkarin uusinta ja nuken kääntyminen
  assert.equal(ydin.tila().vaihe, 0);

  a.saadut.length = 0;
  // Uusi kierros alkaa B:n seistessä lähtöalueella.
  b.laheta({ t: 'sijainti', x: 12, y: 53, d: 0 });
  for (let i = 0; i < 200 && ydin.tila().vaihe === 0; i++) eteneKello(ydin, kello, 100);
  assert.equal(ydin.tila().vaihe, 2);

  assert.deepEqual(a.viimeinen('siirry'), { t: 'siirry', kohde: 'lounge' });
  assert.equal(a.kaikkien('etulahto').length, 0);
});

test('OVI on takaseinällä [[28, 5], [28, 6]]: voittaja säilyttää voittonsa y 5-7 ja pääsee ovesta, ei-voittaja ei', () => {
  assert.deepEqual(peli.OVI, [[28, 5], [28, 6]]);
  assert.deepEqual(ydinMod.OVI, [[28, 5], [28, 6]]);

  const kello = luoKello(10000);
  const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });
  const voittaja = luoRaakaYhteys(ydin, 'Voittaja', 10, 53);
  const eiVoittaja = luoRaakaYhteys(ydin, 'Muu', 12, 53);
  voittaja.hei();
  eiVoittaja.hei();

  eteneKello(ydin, kello, VAKIOT.LASKENTA_MS);
  // Voittaja maaliin (y=8), kävelee y 7 -> 6 -> 5 (x=8), ei ole rike punaisella.
  voittaja.laheta({ t: 'sijainti', x: 10, y: 8, d: 0 });
  eteneKello(ydin, kello, VAKIOT.VIHREA_MIN_MS + 100);
  assert.equal(ydin.tila().vaihe, 3);
  eteneKello(ydin, kello, VAKIOT.ARMO_MS + 100);

  voittaja.laheta({ t: 'sijainti', x: 8, y: 7, d: 0 });
  voittaja.laheta({ t: 'sijainti', x: 8, y: 6, d: 0 });
  const pV = [...ydin.pelaajat.values()].find((p) => p.nimi === 'Voittaja');
  assert.equal(pV.voittaja, true);
  assert.equal(pV.merkitty, false, 'y 5-7 on voittajalle turvallinen');
  assert.equal(pV.maalissa, true, 'voittaja sailyttaa maalissa-tilansa y 5-7');
  assert.equal(voittaja.viimeinen('siirry'), null);

  // Voittaja astuu ovelle [6, 6] -> kerran loungeen.
  voittaja.laheta({ t: 'sijainti', x: 28, y: 6, d: 0 });
  assert.deepEqual(voittaja.viimeinen('siirry'), { t: 'siirry', kohde: 'lounge' });
  assert.equal(voittaja.kaikkien('siirry').length, 1);

  // Ei-voittaja ei pääse ovesta [6, 6] vaiheessa 0.
  eteneKello(ydin, kello, VAKIOT.PUNAINEN_MAX_MS);
  eiVoittaja.laheta({ t: 'sijainti', x: 28, y: 6, d: 0 });
  assert.equal(eiVoittaja.viimeinen('siirry'), null);
});

test('viesti kierroksen aikana lähtöalueella olevalle kertoo liikkumisesta ja aikarajasta', () => {
  const t = peli.luoViestiTila();
  // Ensin kierros alkaa -> mahdollinen 'Olet mukana.' tai ei mitään; 6 s kuluttua pysyvä lähtöviesti.
  peli.paivitaViesti(t, { vaihe: 2, laskentaKaynnissa: false, kello: 55, alue: 'lahto', nyt: 1000, yhteysAuki: true });
  const msg = peli.paivitaViesti(t, { vaihe: 2, laskentaKaynnissa: false, kello: 49, alue: 'lahto', nyt: 7000, yhteysAuki: true });
  assert.match(msg, /älä liiku/i);
  assert.match(msg, /maaliin/i);
  assert.match(msg, /aika/i);
  assert.doesNotMatch(msg, /turva/i);
  assert.equal(/[\u2013\u2014]/.test(msg), false, 'ei ajatusviivoja');
});

test('aika loppuu: takarivillä (rivi 54) seisova ammutaan (AIKA_AMPUU_LAHDOSSA=true)', () => {
  const kello = luoKello(10000);
  const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });
  const taka = luoRaakaYhteys(ydin, 'Taka', 10, 54);
  const kentta = luoRaakaYhteys(ydin, 'Kentta', 12, 53);
  taka.hei();
  kentta.hei();
  kentta.laheta({ t: 'sijainti', x: 12, y: 53, d: 0 });
  eteneKello(ydin, kello, VAKIOT.LASKENTA_MS);
  assert.equal(ydin.tila().vaihe, 2);
  kentta.laheta({ t: 'sijainti', x: 12, y: 20, d: 0 });
  for (let i = 0; i < 2000 && ydin.tila().aikaMs > 0 && ydin.tila().vaihe !== 0; i++) eteneKello(ydin, kello, 100);
  for (let i = 0; i < 120 && ydin.tila().vaihe !== 0; i++) eteneKello(ydin, kello, 100);
  const idt = new Map([...ydin.pelaajat.values()].map((p) => [p.nimi, p.id]));
  const ammutut = new Set(taka.kaikkien('laukaus').map((m) => m.kohdeId));
  assert.equal(ammutut.has(idt.get('Kentta')), true);
  assert.equal(ammutut.has(idt.get('Taka')), true);
});
