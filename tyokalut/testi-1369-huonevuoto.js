'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const peli = require('../huoneet/1369-peli.js');
if (!process.env.SQUID_YDIN) throw new Error('Aseta SQUID_YDIN = pelipalvelimen kupla-squid.js:n polku');
const ydinMod = require(process.env.SQUID_YDIN); // huone vaihtuu: yksikään squid-komento ei saa lähteä muualle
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

function luoClient({ userId = 1, nimi = 'P1', x = 12, y = 53, d = 0, ydin = null, kelloObj = null, alkuHuone = peli.HUONE } = {}) {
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
    roomId: peli.HUONE,
    ownRoomIndex: userId,
    userDataManager: { getUserDataByIndex: (idx) => userDataMap.get(idx) || null },
    sendChatMessage(teksti, tyyli) { chatLahetetyt.push({ teksti, tyyli, at: kello.now(), huone: session.roomId }); },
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
    activeRoomId: alkuHuone,
    _sessionDataManager: { _userId: userId, _name: nimi },
    _roomSessionManager: { _conn: yhteys, getSession: () => session },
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
    kupla: { roomId: () => peli.HUONE },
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

  return { win, omaHahmo, chatLahetetyt, tikita, viestiRivi, pois, roomEngine, session, socketit, ajastimet };
}

const KASKYT = [
  { t: 'portti_komento', tila: 0 }, { t: 'portti_komento', tila: 1 }, { t: 'kaadu' }, { t: 'nouse' },
  { t: 'siirry', kohde: 'pudotus' }, { t: 'siirry', kohde: 'lahto' }, { t: 'siirry', kohde: 'lounge' }, { t: 'siirry', kohde: 'paluu' },
];
const anna = (c, kaskyt = KASKYT) => {
  for (const s of c.socketit) for (const m of kaskyt) if (typeof s.onmessage === 'function') s.onmessage({ data: JSON.stringify(m) });
};
const avoimet = (c) => c.socketit.filter((s) => s.readyState === 1).length;
const intervallit = (c) => [...c.ajastimet.values()].filter((t) => t.interval).length;
const siirry = (c, r) => { c.roomEngine.activeRoomId = r; if (r > 0) c.session.roomId = r; c.chatLahetetyt.length = 0; };

test('huoneessa käskyt lähtevät (vertailu)', () => {
  const c = luoClient();
  c.tikita();
  c.chatLahetetyt.length = 0;
  anna(c);
  const t = c.chatLahetetyt.map((m) => m.teksti);
  for (const k of ['squid-kiinni', 'squid-auki']) assert.ok(t.includes(k), k + ' puuttuu');
  assert.ok(t.length >= 4, t.join());
});

test('toinen huone: käsky ennen ensimmäistä tikkiä ei lähde, sitten yhteys ja ajastimet kiinni', () => {
  const c = luoClient();
  c.tikita();
  assert.equal(avoimet(c), 1);
  siirry(c, 376);
  anna(c);
  assert.deepEqual(c.chatLahetetyt, []);
  c.tikita();
  assert.equal(avoimet(c), 0, 'palvelinyhteys jäi auki');
  assert.equal(intervallit(c), 0, 'ajastimia jäi');
  for (let i = 0; i < 30; i++) { anna(c); c.tikita(); }
  for (const t of [...c.ajastimet.values()]) t.fn();
  assert.deepEqual(c.chatLahetetyt, []);
  assert.equal(c.socketit.length, 1, 'avasi yhteyden uudestaan');
});

test('istunto on jo toisessa huoneessa, vaikka huoneen numero ei ole vielä vaihtunut', () => {
  const c = luoClient();
  c.tikita();
  c.chatLahetetyt.length = 0;
  c.session.roomId = 376;
  anna(c);
  assert.deepEqual(c.chatLahetetyt, []);
});

test('kuolleena lähtevä: purku ei sano squid-nouse uudessa huoneessa', () => {
  const c = luoClient();
  c.tikita();
  c.chatLahetetyt.length = 0;
  anna(c, [{ t: 'kaadu' }]);
  assert.ok(c.chatLahetetyt.some((m) => m.teksti === 'squid-kaadu'));
  siirry(c, 376);
  c.pois();
  assert.deepEqual(c.chatLahetetyt, []);
});

test('hotellinäkymä ja paluu: yhteys kiinni, paluu avaa uuden ja käskyt toimivat', () => {
  const c = luoClient();
  c.tikita();
  siirry(c, -1);
  anna(c);
  c.tikita();
  c.tikita();
  assert.equal(avoimet(c), 0);
  assert.deepEqual(c.chatLahetetyt, []);
  siirry(c, peli.HUONE);
  c.tikita();
  c.tikita();
  assert.equal(avoimet(c), 1, 'yhteys ei auennut paluussa');
  anna(c, [{ t: 'portti_komento', tila: 0 }]);
  assert.ok(c.chatLahetetyt.some((m) => m.teksti === 'squid-kiinni'));
});

test('sivun lataus: skripti käynnistyy ennen kuin huone on auki', () => {
  const c = luoClient({ alkuHuone: -1 });
  assert.equal(c.socketit.length, 0);
  siirry(c, peli.HUONE);
  c.tikita();
  assert.equal(avoimet(c), 1);
});
