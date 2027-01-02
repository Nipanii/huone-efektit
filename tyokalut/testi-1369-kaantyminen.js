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

function luoClient({
  userId = 1,
  nimi = 'P1',
  x = 14,
  y = 25,
  d = 0,
  ydin = null,
  kelloObj = null,
} = {}) {
  const kello = kelloObj || luoKello();
  const socketit = [];
  const saadut = [];
  const ajastimet = new Map();
  let seuraavaTimerId = 1;

  const yhteys = {
    _cryptoState: {},
    handleMessages() {},
  };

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

  const hahmot = [omaHahmo];
  const userDataMap = new Map([[userId, { name: nimi, webID: userId }]]);
  const session = {
    ownRoomIndex: userId,
    userDataManager: { getUserDataByIndex: (idx) => userDataMap.get(idx) || null },
    sendChatMessage() {},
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
  for (const sid of peli.SNIPERIT) {
    furnit.set(sid, teeKaluste(sid, peli.SNIPERI_LEPO, {}, new Vec3(0, 12, 0)));
  }

  const roomEngine = {
    activeRoomId: peli.HUONE,
    moveBlocked: false,
    _sessionDataManager: { _userId: userId, _name: nimi },
    _roomSessionManager: { getSession: (id) => (id === peli.HUONE ? session : null), _conn: yhteys },
    events: { addEventListener() {}, removeEventListener() {}, dispatchEvent() {} },
    getRoomObjects: (id, cat) => (id === peli.HUONE ? (cat === 10 ? [...furnit.values()] : hahmot) : []),
    getRoomObject: (id, objId, cat) => {
      if (id !== peli.HUONE) return null;
      if (cat === 10) return furnit.get(objId) || null;
      return hahmot.find((h) => h.id === objId) || null;
    },
    updateRoomObjectUserPosture() {},
    updateRoomObjectUserFigure() {},
    getRoomInstanceRenderingCanvas: () => null,
    getRoomInstanceGeometry: () => null,
  };

  class FakeWS {
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.onopen = null;
      this.onclose = null;
      this.onmessage = null;
      this._peer = null;
      this.lahetetyt = [];
      socketit.push(this);
    }
    open() {
      this.readyState = 1;
      if (ydin) {
        this._peer = ydin.yhdista((teksti) => {
          saadut.push(JSON.parse(teksti));
          if (this.readyState === 1 && this.onmessage) this.onmessage({ data: teksti });
        });
      }
      if (this.onopen) this.onopen();
    }
    send(data) {
      this.lahetetyt.push(JSON.parse(String(data)));
      if (this._peer) this._peer.vastaanota(String(data));
    }
    close() {
      const oli = this.readyState;
      this.readyState = 3;
      if (this._peer) {
        this._peer.sulje();
        this._peer = null;
      }
      if (oli === 1 && this.onclose) this.onclose();
    }
  }

  class FakeDate {
    static now() { return kello.now(); }
  }

  const sandbox = {
    Date: FakeDate,
    Math, Number, String, Boolean, Array, Object, Set, Map, WeakMap, JSON, Error, RegExp,
    WebSocket: FakeWS,
    kupla: { roomId: () => peli.HUONE },
    setInterval(fn) {
      const id = seuraavaTimerId++;
      ajastimet.set(id, { fn, interval: true });
      return id;
    },
    clearInterval(id) { ajastimet.delete(id); },
    setTimeout(fn) {
      const id = seuraavaTimerId++;
      ajastimet.set(id, { fn, interval: false });
      return id;
    },
    clearTimeout(id) { ajastimet.delete(id); },
    requestAnimationFrame() { return 0; },
    cancelAnimationFrame() {},
    window: {
      NitroDevTools: { roomEngine },
      localStorage: { getItem: () => null, setItem() {} },
      matchMedia: () => ({ matches: false }),
    },
  };
  sandbox.globalThis = sandbox;
  sandbox.window.window = sandbox.window;

  const fn = vm.runInNewContext(`(function(){${PELI_KOODI}\n})`, sandbox, { filename: '1369-peli.js' });
  const pois = fn();

  const ajaIntervalit = () => {
    for (const t of [...ajastimet.values()]) {
      if (t.interval) t.fn();
    }
  };
  const syotaParser = (parser) => yhteys.handleMessages({ parser });
  const cleanup = () => { if (typeof pois === 'function') pois(); };

  return { omaHahmo, socketit, saadut, ajaIntervalit, syotaParser, cleanup };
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

function valmistelePunainen(kello) {
  const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });
  const a = luoClient({ userId: 1, nimi: 'A', x: 14, y: 53, d: 0, ydin, kelloObj: kello });
  a.socketit[0].open();
  eteneKello(ydin, kello, VAKIOT.LASKENTA_MS);
  a.omaHahmo.move(14, 25);
  a.ajaIntervalit();
  eteneKello(ydin, kello, VAKIOT.VIHREA_MIN_MS);
  assert.equal(ydin.tila().vaihe, 3, 'punainen valo kaynnissa');
  return { ydin, a };
}

test('kentalla paikallaan seisova pelaaja kaantyy 0,2 s, 0,6 s ja 1,5 s punaisen alusta', async (t) => {
  for (const viiveMs of [200, 600, 1500]) {
    await t.test(`viive ${viiveMs} ms`, () => {
      const kello = luoKello(10000);
      const { ydin, a } = valmistelePunainen(kello);
      // Client lukee nykysuunnan punaisen ollessa nakyvissa
      a.ajaIntervalit();

      eteneKello(ydin, kello, viiveMs);
      a.omaHahmo.turn(2);
      a.ajaIntervalit();

      // Punaisen loputtua pelaaja tulee ampumisjonoon
      eteneKello(ydin, kello, VAKIOT.PUNAINEN_MIN_MS - viiveMs);
      assert.equal(ydin.tila().vaihe, 1, `viive ${viiveMs} ms: pitaisi merkitä rike ja siirtya ampumiseen`);

      eteneKello(ydin, kello, VAKIOT.TAHTAYS_MIN_MS);
      const laukaus = a.saadut.find((m) => m.t === 'laukaus' && m.kohdeNimi === 'A');
      assert.ok(laukaus, `viive ${viiveMs} ms: pelaajan pitaisi olla ammuttu`);
      a.cleanup();
    });
  }
});

test('ele punaisen nakymisen jalkeen armon aikana on rike', () => {
  const kello = luoKello(10000);
  const { ydin, a } = valmistelePunainen(kello);

  eteneKello(ydin, kello, 200);
  a.syotaParser({ unitId: 1, expression: 1 }); // vilkutus

  eteneKello(ydin, kello, VAKIOT.PUNAINEN_MIN_MS - 200);
  assert.equal(ydin.tila().vaihe, 1, 'ele punaisella armon aikana on rike');
  a.cleanup();
});

test('vanha client ilman punaisella-tietoa sailyttaa armon', () => {
  let nyt = 10000;
  const ydin = luoYdin({ botitAlussa: false, kello: () => nyt, arpa: () => 0 });
  const y = ydin.yhdista(() => {});
  const laheta = (o) => y.vastaanota(JSON.stringify(o));
  const etene = (ms) => { nyt += ms; ydin.tikki(); };

  laheta({ t: 'hei', nimi: 'V', x: 14, y: 53, d: 0 });
  etene(VAKIOT.LASKENTA_MS);
  laheta({ t: 'sijainti', x: 14, y: 25, d: 0 });
  etene(VAKIOT.VIHREA_MIN_MS);
  assert.equal(ydin.tila().vaihe, 3);

  etene(200);
  laheta({ t: 'sijainti', x: 14, y: 25, d: 2 }); // ei punaisella-kenttaa
  laheta({ t: 'ele', ele: 'hyppy' });           // lyhyt ele (700 ms) loppuu ennen armon loppua, ei punaisella-kenttaa
  etene(VAKIOT.PUNAINEN_MIN_MS - 200);
  if (VAKIOT.NUKKE_ENNEN_MIN_MS) etene(VAKIOT.NUKKE_ENNEN_MIN_MS); // 1381: nukke näkyy vielä ennen kääntymistä
  assert.equal(ydin.tila().vaihe, 2, 'vanha client sailyttaa armon');
});

test('kavelyaskel ja askeleen paattyessa muuttuva suunta sailyttavat armon', () => {
  const kello = luoKello(10000);
  const { ydin, a } = valmistelePunainen(kello);
  a.ajaIntervalit(); // luettu punaisella

  // Askel alkanut ennen punaista: paikka ja suunta muuttuvat yhdessa armon aikana
  eteneKello(ydin, kello, 300);
  a.omaHahmo.move(14, 24);
  a.omaHahmo.turn(2);
  a.ajaIntervalit();

  eteneKello(ydin, kello, VAKIOT.PUNAINEN_MIN_MS - 300);
  if (VAKIOT.NUKKE_ENNEN_MIN_MS) eteneKello(ydin, kello, VAKIOT.NUKKE_ENNEN_MIN_MS);
  assert.equal(ydin.tila().vaihe, 2, 'kavelyaskel + suunta sailyttaa armon');
  a.cleanup();
});

test('nopea edestakaisin kaantyminen RoomUnitStatusParserin kautta ei huku', () => {
  const kello = luoKello(10000);
  const { ydin, a } = valmistelePunainen(kello);
  a.ajaIntervalit(); // luettu punaisella (d=0)

  eteneKello(ydin, kello, 200);
  // Edestakaisin kaannos saman poll-valin sisalla (ilman ajaIntervalit-kutsua valissa)
  a.syotaParser({
    statuses: [{ id: 1, x: 14, y: 25, direction: 90, headDirection: 90, didMove: false, actions: [] }],
  });
  a.syotaParser({
    statuses: [{ id: 1, x: 14, y: 25, direction: 0, headDirection: 0, didMove: false, actions: [] }],
  });

  eteneKello(ydin, kello, VAKIOT.PUNAINEN_MIN_MS - 200);
  assert.equal(ydin.tila().vaihe, 1, 'nopea kaannos edestakaisin ei saa hukkua');
  a.cleanup();
});

test('itku-emote (expression 4) lasketaan', () => {
  assert.equal(peli.ELE_NIMET[4], 'itku');
  assert.equal(ELE_NIMET.has('itku'), true);
});
