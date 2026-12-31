'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const peli = require('../huoneet/1369-peli.js');
if (!process.env.SQUID_YDIN) throw new Error('Aseta SQUID_YDIN = pelipalvelimen kupla-squid.js:n polku');
const ydinMod = require(process.env.SQUID_YDIN);
const { luoYdin, VAKIOT, OVI } = ydinMod;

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

function odotaVaihe(ydin, kello, kohdeVaihe, maxMs = 15000) {
  let kulunut = 0;
  while (ydin.tila().vaihe !== kohdeVaihe && kulunut < maxMs) {
    kello.advance(100);
    ydin.tikki();
    kulunut += 100;
  }
  assert.equal(ydin.tila().vaihe, kohdeVaihe, `ei paasty vaiheeseen ${kohdeVaihe}`);
}

function eteneAjanLoppuun(ydin, kello, maxMs = 180000) {
  let kulunut = 0;
  while (ydin.tila().aikaMs > 0 && kulunut < maxMs) {
    kello.advance(100);
    ydin.tikki();
    kulunut += 100;
  }
  assert.equal(ydin.tila().aikaMs, 0, 'kello ei ehtinyt loppua');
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
    children: [],
    parentNode: null,
    setAttribute(k, v) { this.attrs[k] = v; },
    addEventListener() {},
    removeEventListener() {},
    appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
    removeChild(c) { this.children = this.children.filter((x) => x !== c); c.parentNode = null; },
    remove() { if (this.parentNode) this.parentNode.removeChild(this); },
  });
  const body = luoElementti('body');
  const document = {
    body,
    createElement(tag) {
      const el = luoElementti(tag);
      elementit.push(el);
      return el;
    },
  };

  class FakeWS {
    constructor(url) {
      this.url = url;
      this.readyState = 1;
      this.onopen = null;
      this.onclose = null;
      this.onmessage = null;
      this._serverConn = null;
      socketit.push(this);
      if (ydin) {
        this._serverConn = ydin.yhdista((data) => {
          if (this.readyState === 1 && typeof this.onmessage === 'function') {
            this.onmessage({ data });
          }
        });
        if (typeof this.onopen === 'function') this.onopen();
      }
    }
    send(data) {
      if (this._serverConn) this._serverConn.vastaanota(data);
    }
    close() {
      this.readyState = 3;
      if (this._serverConn) this._serverConn.sulje();
      if (typeof this.onclose === 'function') this.onclose();
    }
  }

  const roomEngine = {
    activeRoomId: 1369,
    _sessionDataManager: { _userId: userId, _name: nimi },
    _roomSessionManager: { _conn: yhteys, getSession: (id) => (id === 1369 ? session : null) },
    getRoomObjects: (_id, kat) => (kat === 100 ? [omaHahmo] : [...furnit.values()]),
    getRoomObject: (_id, oid, kat) => (kat === 100 ? (oid === userId ? omaHahmo : null) : (furnit.get(oid) || null)),
    events: { addEventListener() {}, removeEventListener() {}, dispatchEvent() {} },
  };

  const fakeDate = Object.assign(function (...a) { return new Date(...a); }, Date, { now: () => kello.now() });
  const win = {
    NitroDevTools: { roomEngine },
    WebSocket: FakeWS,
    S1369_PALVELIMET: ['ws://test/squid/1369/ws'],
    document,
    localStorage: { _m: new Map(), getItem(k) { return this._m.get(k) ?? null; }, setItem(k, v) { this._m.set(k, v); } },
  };
  const ctx = vm.createContext({
    window: win,
    document,
    kupla: { roomId: () => 1369 },
    WebSocket: FakeWS,
    Date: fakeDate,
    setTimeout: (fn) => { const id = seuraavaTimerId++; ajastimet.set(id, { fn, interval: false }); return id; },
    clearTimeout: (id) => ajastimet.delete(id),
    setInterval: (fn) => { const id = seuraavaTimerId++; ajastimet.set(id, { fn, interval: true }); return id; },
    clearInterval: (id) => ajastimet.delete(id),
    console,
    Math,
    Set,
    Map,
    WeakMap,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
  });

  const pois = vm.runInContext(`(function(){\n${PELI_KOODI}\n})()`, ctx);
  for (const s of socketit) {
    if (s.readyState === 1 && typeof s.onopen === 'function' && !s._opened) {
      s._opened = true;
      s.onopen();
    }
  }

  const tikita = () => {
    for (const t of [...ajastimet.values()]) {
      if (t.interval) t.fn();
    }
  };
  const viestiRivi = () => {
    const el = elementit.find((x) => x.attrs['data-squid1369'] === 'viestirivi');
    return el ? el.textContent : '';
  };

  return { win, omaHahmo, chatLahetetyt, tikita, viestiRivi, pois };
}

test('voittaja palaa maalista kentalle vihrealla: taas mukana, uusi maaliin paasy voittaa uudelleen', () => {
  const kello = luoKello();
  const ydin = luoYdin({ botitAlussa: false, kello: kello.now, arpa: () => 0 });
  const p1 = luoRaakaYhteys(ydin, 'P1', 12, 53);
  p1.hei();
  eteneKello(ydin, kello, VAKIOT.LASKENTA_MS + 100);
  assert.equal(ydin.tila().vaihe, 2);

  p1.laheta({ t: 'sijainti', x: 12, y: 9, d: 0 });
  let s1 = ydin.pelaajat.get('P1');
  assert.equal(s1.voittaja, true);
  assert.equal(s1.maalissa, true);
  assert.equal(s1.ohi, true);
  assert.equal(s1.mukana, false);
  assert.equal(p1.kaikkien('maali').length, 1);

  p1.laheta({ t: 'sijainti', x: 12, y: 10, d: 4 });
  s1 = ydin.pelaajat.get('P1');
  assert.equal(s1.maalissa, false, 'maalissa pitaisi nollautua kentalle palatessa');
  assert.equal(s1.voittaja, false, 'voittaja pitaisi nollautua kentalle palatessa');
  assert.equal(s1.ohi, false, 'ohi pitaisi nollautua kentalle palatessa');
  assert.equal(s1.mukana, true, 'mukana pitaisi olla true kentalle palatessa');
  assert.equal(p1.kaikkien('paluu_radalle').length, 1, 'paluu_radalle viesti puuttuu');

  const tilaJalkeen = p1.viimeinen('tila').pelaajat.find((p) => p.nimi === 'P1');
  assert.equal(tilaJalkeen.voittaja, false);
  assert.equal(tilaJalkeen.mukana, true);

  p1.laheta({ t: 'sijainti', x: 12, y: 9, d: 0 });
  s1 = ydin.pelaajat.get('P1');
  assert.equal(s1.voittaja, true, 'uusi maaliin paasy tekee taas voittajan');
  assert.equal(s1.maalissa, true);
  assert.equal(p1.kaikkien('maali').length, 2, 'uusi maali-tapahtuma puuttuu');
});

test('kentalle palannut entinen voittaja ammutaan ajan loppuessa', () => {
  const kello = luoKello();
  const ydin = luoYdin({ botitAlussa: false, kello: kello.now, arpa: () => 0 });
  const p1 = luoRaakaYhteys(ydin, 'P1', 12, 53);
  p1.hei();
  eteneKello(ydin, kello, VAKIOT.LASKENTA_MS + 100);
  p1.laheta({ t: 'sijainti', x: 12, y: 9, d: 0 });
  assert.equal(ydin.pelaajat.get('P1').voittaja, true);

  p1.laheta({ t: 'sijainti', x: 12, y: 10, d: 4 });
  assert.equal(ydin.pelaajat.get('P1').mukana, true);

  eteneAjanLoppuun(ydin, kello);
  const s1 = ydin.pelaajat.get('P1');
  assert.equal(s1.merkitty, true, 'kentalla oleva entinen voittaja merkitaan ajan loppuessa');
  eteneKello(ydin, kello, 10000);
  assert.ok(p1.kaikkien('laukaus').some((m) => m.kohdeNimi === 'P1'), 'entinen voittaja ammutaan');
});

test('palaava askel maalista kentalle punaisella: armoa kunnioitetaan, armon jalkeen rike', () => {
  // Armon aikana
  {
    const kello = luoKello();
    const ydin = luoYdin({ botitAlussa: false, kello: kello.now, arpa: () => 0 });
    const p1 = luoRaakaYhteys(ydin, 'P1', 12, 53);
    p1.hei();
    eteneKello(ydin, kello, VAKIOT.LASKENTA_MS + 100);
    p1.laheta({ t: 'sijainti', x: 12, y: 9, d: 0 });
    odotaVaihe(ydin, kello, 3);
    eteneKello(ydin, kello, VAKIOT.ARMO_MS - 100);
    p1.laheta({ t: 'sijainti', x: 12, y: 10, d: 4 });
    const s1 = ydin.pelaajat.get('P1');
    assert.equal(s1.maalissa, false);
    assert.equal(s1.voittaja, false);
    assert.equal(s1.mukana, true);
    assert.equal(s1.merkitty, false, 'armon aikana palaava askel ei ole rike');
  }

  // Armon jalkeen
  {
    const kello = luoKello();
    const ydin = luoYdin({ botitAlussa: false, kello: kello.now, arpa: () => 0 });
    const p1 = luoRaakaYhteys(ydin, 'P1', 12, 53);
    const p2 = luoRaakaYhteys(ydin, 'P2', 14, 53);
    p1.hei();
    p2.hei();
    eteneKello(ydin, kello, VAKIOT.LASKENTA_MS + 100);
    p1.laheta({ t: 'sijainti', x: 12, y: 9, d: 0 });
    odotaVaihe(ydin, kello, 3);
    eteneKello(ydin, kello, VAKIOT.ARMO_MS + 100);
    p1.laheta({ t: 'sijainti', x: 12, y: 10, d: 4 });
    const s1 = ydin.pelaajat.get('P1');
    assert.equal(s1.maalissa, false);
    assert.equal(s1.voittaja, false);
    assert.equal(s1.merkitty, true, 'armon jalkeen palaava askel on rike');
    assert.equal(s1.ohi, true);

    // Takaisin maaliin astuminen rike-merkinnän jalkeen ei enaa pelasta
    p1.laheta({ t: 'sijainti', x: 12, y: 9, d: 0 });
    assert.equal(ydin.pelaajat.get('P1').voittaja, false);
    odotaVaihe(ydin, kello, 1);
    eteneKello(ydin, kello, 10000);
    assert.ok(p1.kaikkien('laukaus').some((m) => m.kohdeNimi === 'P1'), 'rikkeen tehnyt ammutaan');
  }
});

test('turva-alueet pysyvat turvassa: maali, nuken puoli (y 5-7), ovi, lounge, muuri ja paluulaatta', () => {
  const kello = luoKello();
  const ydin = luoYdin({ botitAlussa: false, kello: kello.now, arpa: () => 0 });
  const p1 = luoRaakaYhteys(ydin, 'P1', 12, 53);
  const p2 = luoRaakaYhteys(ydin, 'P2', 14, 53);
  p1.hei();
  p2.hei();
  eteneKello(ydin, kello, VAKIOT.LASKENTA_MS + 100);
  p2.laheta({ t: 'sijainti', x: 14, y: 20, d: 0 });
  p1.laheta({ t: 'sijainti', x: 12, y: 9, d: 0 });
  odotaVaihe(ydin, kello, 3);
  eteneKello(ydin, kello, VAKIOT.ARMO_MS + 100);

  // Nuken puoli (y 5-7) pysyy turvassa
  for (const y of [7, 6, 5]) {
    p1.laheta({ t: 'sijainti', x: 12, y, d: 0 });
    const s1 = ydin.pelaajat.get('P1');
    assert.equal(s1.voittaja, true, `y=${y} pitaa olla turvassa`);
    assert.equal(s1.maalissa, true, `y=${y} pitaa sailyttaa maalissa`);
    assert.equal(s1.merkitty, false, `y=${y} ei saa merkitä`);
  }
  assert.equal(p1.kaikkien('paluu_radalle').length, 0);

  // Ovi vie loungeen ilman paluu_radalle-viestia
  const [ox, oy] = OVI[0];
  p1.laheta({ t: 'sijainti', x: ox, y: oy, d: 0 });
  assert.equal(p1.viimeinen('siirry').kohde, 'lounge');
  assert.equal(ydin.pelaajat.get('P1').maalissa, false);
  assert.equal(ydin.pelaajat.get('P1').voittaja, true);
  assert.equal(p1.kaikkien('paluu_radalle').length, 0);

  // Lounge ja muuri (parveke) pysyvat turvassa, vartija toimii ja lahto poistaa vartijan
  p1.laheta({ t: 'sijainti', x: 46, y: 7, d: 0 });
  p1.laheta({ t: 'vartija', paalla: true });
  assert.equal(ydin.pelaajat.get('P1').vartija, true);
  p1.laheta({ t: 'sijainti', x: 0, y: 10, d: 0 });
  assert.equal(ydin.pelaajat.get('P1').vartija, true);
  assert.equal(ydin.pelaajat.get('P1').voittaja, true);
  p1.laheta({ t: 'sijainti', x: 12, y: 53, d: 0 });
  assert.equal(ydin.pelaajat.get('P1').vartija, false);
  assert.equal(p1.kaikkien('paluu_radalle').length, 0);
});

test('client nayttaa selvan viestin radalle palatessa ja tyhjentaa maalivihjeen', () => {
  const kello = luoKello();
  const ydin = luoYdin({ botitAlussa: false, kello: kello.now, arpa: () => 0 });
  const c1 = luoClient({ userId: 1, nimi: 'P1', x: 12, y: 53, ydin, kelloObj: kello });
  try {
    eteneKello(ydin, kello, VAKIOT.LASKENTA_MS + 100);
    c1.omaHahmo.move(12, 9);
    c1.tikita();
    assert.match(c1.viestiRivi(), /maaliin/i);

    c1.omaHahmo.move(12, 10);
    c1.tikita();
    const viesti = c1.viestiRivi();
    assert.match(viesti, /peliss[aä]/i, `viestin pitaa kertoa peliin palaamisesta: ${viesti}`);
    assert.match(viesti, /osu/i, `viestin pitaa kertoa etta voi osua: ${viesti}`);
    assert.ok(!/[–—-]/.test(viesti), `ei ajatusviivoja viestissa: ${viesti}`);

    // Toastin vanhennuttua ei nay enaa maalivihjetta
    kello.advance(6000);
    c1.tikita();
    assert.doesNotMatch(c1.viestiRivi(), /maaliin/i);
  } finally {
    c1.pois();
  }
});

test('vanhentunut alue loungessa: tauolla (vaihe 0) siirtyminen paivittaa clientin tilan heti', () => {
  const kello = luoKello();
  const ydin = luoYdin({ botitAlussa: false, kello: kello.now, arpa: () => 0 });
  const c1 = luoClient({ userId: 1, nimi: 'P1', x: 12, y: 53, ydin, kelloObj: kello });
  try {
    eteneKello(ydin, kello, VAKIOT.LASKENTA_MS + 100);
    c1.omaHahmo.move(12, 9);
    c1.tikita();
    assert.equal(ydin.pelaajat.get('P1').voittaja, true);

    eteneAjanLoppuun(ydin, kello);
    assert.equal(ydin.tila().vaihe, 0);
    assert.equal(ydin.tila().laskentaKaynnissa, false);

    // Pelaaja siirtyy loungeen (46, 7) tauon aikana
    c1.omaHahmo.move(46, 7);
    kello.advance(200);
    c1.tikita();
    ydin.tikki();

    assert.equal(ydin.pelaajat.get('P1').alue, 'lounge', 'palvelimella alue on lounge');
    const c1Tila = c1.win.squid1369Peli.tila().pelaajat.find((p) => p.nimi === 'P1');
    assert.equal(c1Tila.alue, 'lounge', `clientin tilassa alue ei saa jaada vanhaksi (${c1Tila.alue})`);

    // Varmistus: vartijan roolin ottaminen loungessa onnistuu
    c1.omaHahmo.move(48, 4);
    kello.advance(200);
    c1.tikita();
    c1.win.squid1369Peli.vartija(true);
    assert.equal(ydin.pelaajat.get('P1').vartija, true, 'vartijan roolin ottamisen pitaa onnistua loungessa');
  } finally {
    c1.pois();
  }
});
