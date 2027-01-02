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

function luoClient({
  userId = 1,
  nimi = 'P1',
  x = 12,
  y = 53,
  d = 0,
  ydin = null,
  kelloObj = null,
  AudioCtor = null,
} = {}) {
  const kello = kelloObj || luoKello();
  const chatLahetetyt = [];
  const socketit = [];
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
    userDataManager: {
      getUserDataByIndex: (idx) => userDataMap.get(idx) || null,
    },
    sendChatMessage(teksti, tyyli) {
      chatLahetetyt.push({ teksti, tyyli, at: kello.now() });
    },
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

  const elementit = [];
  const luoElementti = (tag) => {
    const kuuntelijat = new Map();
    const attrs = new Map();
    const el = {
      tagName: String(tag).toUpperCase(),
      textContent: '',
      className: '',
      type: '',
      style: { cssText: '', display: '' },
      children: [],
      parentNode: null,
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k); },
      appendChild(ch) { ch.parentNode = el; el.children.push(ch); },
      removeChild(ch) {
        const i = el.children.indexOf(ch);
        if (i >= 0) el.children.splice(i, 1);
        ch.parentNode = null;
      },
      remove() { if (el.parentNode) el.parentNode.removeChild(el); },
      addEventListener(t, fn) {
        if (!kuuntelijat.has(t)) kuuntelijat.set(t, []);
        kuuntelijat.get(t).push(fn);
      },
      removeEventListener(t, fn) {
        const arr = kuuntelijat.get(t);
        if (!arr) return;
        const i = arr.indexOf(fn);
        if (i >= 0) arr.splice(i, 1);
      },
    };
    return el;
  };
  const body = {
    appendChild(el) { el.parentNode = body; elementit.push(el); },
    removeChild(el) {
      const i = elementit.indexOf(el);
      if (i >= 0) elementit.splice(i, 1);
      el.parentNode = null;
    },
  };

  const eventKuuntelijat = new Map();
  const roomEngine = {
    activeRoomId: peli.HUONE,
    moveBlocked: false,
    _sessionDataManager: { _userId: userId, _name: nimi },
    _roomSessionManager: { getSession: (id) => (id === peli.HUONE ? session : null), _conn: yhteys },
    events: {
      addEventListener(t, fn) {
        if (!eventKuuntelijat.has(t)) eventKuuntelijat.set(t, []);
        eventKuuntelijat.get(t).push(fn);
      },
      removeEventListener(t, fn) {
        const arr = eventKuuntelijat.get(t);
        if (!arr) return;
        const i = arr.indexOf(fn);
        if (i >= 0) arr.splice(i, 1);
      },
      dispatchEvent() {},
    },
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
      socketit.push(this);
    }
    open() {
      this.readyState = 1;
      if (ydin) {
        this._peer = ydin.yhdista((teksti) => {
          if (this.readyState === 1 && this.onmessage) this.onmessage({ data: teksti });
        });
      }
      if (this.onopen) this.onopen();
    }
    send(data) {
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
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Set,
    Map,
    WeakMap,
    JSON,
    Error,
    RegExp,
    WebSocket: FakeWS,
    document: { body, createElement: luoElementti },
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
      Audio: AudioCtor || undefined,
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
  const haeViestirivi = () => elementit.find((el) => el.getAttribute('data-squid1369') === 'viestirivi') || null;
  const cleanup = () => {
    if (typeof pois === 'function') pois();
  };

  return {
    window: sandbox.window,
    omaHahmo,
    chatLahetetyt,
    socketit,
    ajaIntervalit,
    haeViestirivi,
    cleanup,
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

function teeFakeAudioLuokka() {
  const soitetut = [];
  class FakeAudio {
    constructor(url) {
      this.url = url;
      this.loop = false;
      this.preload = '';
      this.currentTime = 0;
      this.paused = true;
      this.playCount = 0;
      this.pauseCount = 0;
      this.onerror = null;
      this._listeners = new Map();
      soitetut.push(this);
    }
    addEventListener(t, fn) {
      if (!this._listeners.has(t)) this._listeners.set(t, []);
      this._listeners.get(t).push(fn);
    }
    play() {
      this.paused = false;
      this.playCount++;
      return Promise.resolve();
    }
    pause() {
      this.paused = true;
      this.pauseCount++;
    }
    loppu() {
      this.paused = true;
      for (const fn of (this._listeners.get('ended') || [])) fn();
    }
  }
  return { FakeAudio, soitetut };
}

test('OVI-vakio täsmää clientissä ja palvelimessa ja kierrosaika on 40 s', () => {
  assert.ok(Array.isArray(peli.OVI) && peli.OVI.length > 0, 'clientin OVI puuttuu');
  assert.ok(Array.isArray(ydinMod.OVI) && ydinMod.OVI.length > 0, 'palvelimen OVI puuttuu');
  assert.deepEqual(peli.OVI, ydinMod.OVI);
  assert.deepEqual(peli.OVI, [[28, 5], [28, 6]]);
  assert.equal(VAKIOT.KESTO_MS, 40 * 1000);
  // Portin mitat ja piilokomennot täsmäävät
  assert.deepEqual([peli.PORTTI.xMin, peli.PORTTI.y, peli.PORTTI.xMax - peli.PORTTI.xMin + 1, 1], ydinMod.ALUEET.portti);
  assert.equal(peli.onkoOmaPiiloKaiku({ message: 'squid-auki', roomIndex: 1 }, 1), true);
  assert.equal(peli.onkoOmaPiiloKaiku({ message: 'squid-kiinni', roomIndex: 1 }, 1), true);
  assert.equal(peli.onkoOmaPiiloKaiku({ message: 'squid-auki', roomIndex: 2 }, 1), false);
});

test('asiakkaan ja palvelimen alueet täsmäävät (lähtö, kenttä, maali, ovi, lounge, paluu, parveke, pudotusrivi)', () => {
  const { ALUEET, paikanAlue } = ydinMod;
  const rectToArr = (r) => [r.xMin, r.yMin, r.xMax - r.xMin + 1, r.yMax - r.yMin + 1];

  assert.deepEqual(rectToArr(peli.LAHTO), ALUEET.lahto, 'lahto');
  assert.deepEqual(rectToArr(peli.KENTTA), ALUEET.kentta, 'kentta');
  assert.deepEqual(rectToArr(peli.MAALI), ALUEET.maali, 'maali');
  assert.deepEqual(peli.OVI, ALUEET.ovi, 'ovi');
  assert.deepEqual(peli.LOUNGE_ALUEET, ALUEET.lounge, 'lounge');
  assert.deepEqual(peli.AMPUJA_ALUEET, ALUEET.sniperParveke, 'parveke');
  assert.equal(peli.PUDOTUS_RIVI, ALUEET.pudotusRivi, 'pudotusrivi');

  // Paluulaatta ja pukukopit kuuluvat palvelimella loungeen
  for (let x = peli.PALUU.xMin; x <= peli.PALUU.xMax; x++) {
    for (let y = peli.PALUU.yMin; y <= peli.PALUU.yMax; y++) {
      assert.equal(paikanAlue(x, y), 'lounge', `paluu (${x},${y}) loungessa`);
    }
  }
  for (const k of peli.PUKUKOPIT) {
    assert.equal(paikanAlue(k.x, k.y), 'lounge', `pukukoppi (${k.x},${k.y}) loungessa`);
  }

  // Kaikki kulmapisteet ja pudotusrivi luokitellaan samoin asiakkaassa ja palvelimessa
  for (let x = 0; x <= 52; x++) {
    for (let y = 0; y <= 68; y++) {
      const cAlue = peli.luoPelaajanAlue(x, y);
      const sAlue = paikanAlue(x, y);
      if (sAlue === 'pudotus') {
        assert.equal(y, peli.PUDOTUS_RIVI);
        assert.equal(cAlue, 'muu');
      } else {
        assert.equal(cAlue, sAlue, `alue (${x},${y}): client=${cAlue} server=${sAlue}`);
      }
    }
  }
});

test('yksi pelaaja maaliin: jää maaliin, on turvassa, näkee viestin ja kierros jatkuu kellon loppuun', () => {
  const kello = luoKello(10000);
  const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });
  const c1 = luoClient({ userId: 10, nimi: 'A', x: 10, y: 53, ydin, kelloObj: kello });
  c1.socketit[0].open();

  eteneKello(ydin, kello, VAKIOT.LASKENTA_MS);
  assert.equal(ydin.tila().vaihe, 2);

  // Pelaaja ylittää maaliviivan
  c1.omaHahmo.move(10, 9);
  c1.ajaIntervalit();
  assert.equal(c1.chatLahetetyt.filter((m) => m.teksti === 'squid-lounge').length, 0, 'ei heti loungeen');
  assert.equal(ydin.tila().pelaajat[0].voittaja, true);
  assert.equal(ydin.tila().vaihe, 2, 'kierros ei pääty kun voittaja odottaa maalissa');
  const teksti = c1.haeViestirivi().textContent;
  assert.match(teksti, /odota/i);
  assert.match(teksti, /ove/i);

  // Liikkuminen maalissa punaisella EI aiheuta laukausta
  eteneKello(ydin, kello, VAKIOT.VIHREA_MIN_MS);
  assert.equal(ydin.tila().vaihe, 3, 'nukke kääntyy punaiselle vaikka vain voittaja odottaa');
  eteneKello(ydin, kello, VAKIOT.ARMO_MS);
  c1.omaHahmo.move(11, 8);
  c1.ajaIntervalit();
  eteneKello(ydin, kello, VAKIOT.PUNAINEN_MIN_MS - VAKIOT.ARMO_MS);
  if (VAKIOT.NUKKE_ENNEN_MIN_MS) eteneKello(ydin, kello, VAKIOT.NUKKE_ENNEN_MIN_MS); // 1381: nukke näkyy vielä ennen kääntymistä
  assert.equal(ydin.tila().pelaajat[0].makaa, false, 'voittajaa ei ammuta maalissa');
  assert.equal(ydin.tila().pelaajat[0].voittaja, true, 'säilyy voittajana');
  assert.equal(ydin.tila().vaihe, 2, 'kierros jatkuu seuraavaan vihreään');

  // Viimeinen aika kuluu loppuun -> siirtyy loungeen ja kierros päättyy
  for (let i = 0; i < 2000 && ydin.tila().vaihe !== 0; i++) eteneKello(ydin, kello, 100);
  assert.equal(ydin.tila().vaihe, 0);
  assert.equal(c1.chatLahetetyt.filter((m) => m.teksti === 'squid-lounge').length, 1);

  c1.cleanup();
});

test('kaksi voittajaa: ovi laukeaa kerran per käynti ja kierros päättyy vasta viimeisen lähdettyä', () => {
  const kello = luoKello(10000);
  const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });
  const c1 = luoClient({ userId: 10, nimi: 'A', x: 10, y: 53, ydin, kelloObj: kello });
  const c2 = luoClient({ userId: 11, nimi: 'B', x: 12, y: 53, ydin, kelloObj: kello });
  c1.socketit[0].open();
  c2.socketit[0].open();

  eteneKello(ydin, kello, VAKIOT.LASKENTA_MS);
  c1.omaHahmo.move(10, 9); c1.ajaIntervalit();
  c2.omaHahmo.move(12, 9); c2.ajaIntervalit();
  assert.equal(ydin.tila().vaihe, 2);
  assert.equal(c1.chatLahetetyt.filter((m) => m.teksti === 'squid-lounge').length, 0);
  assert.equal(c2.chatLahetetyt.filter((m) => m.teksti === 'squid-lounge').length, 0);

  // c1 astuu ovelle [6,6] -> lähtee kerran, kääntyminen ei laukaise uudelleen
  c1.omaHahmo.move(28, 6); c1.ajaIntervalit();
  assert.equal(c1.chatLahetetyt.filter((m) => m.teksti === 'squid-lounge').length, 1);
  c1.omaHahmo.turn(2); c1.ajaIntervalit();
  assert.equal(c1.chatLahetetyt.filter((m) => m.teksti === 'squid-lounge').length, 1, 'ei uudelleen samalla käynnillä');

  // Kierros jatkuu koska c2 odottaa yhä maalissa
  assert.equal(ydin.tila().vaihe, 2);

  // Poistuminen ja paluu ovelle ennen siirtoa -> laukeaa uudelleen (yli 1500 ms myöhemmin)
  kello.advance(2000);
  c1.omaHahmo.move(6, 8); c1.ajaIntervalit();
  c1.omaHahmo.move(28, 6); c1.ajaIntervalit();
  assert.equal(c1.chatLahetetyt.filter((m) => m.teksti === 'squid-lounge').length, 2, 'uusi käynti laukaisee uudelleen');

  // c2 astuu ovelle -> ei ketään maalissa eikä kentällä -> kierros päättyy
  c2.omaHahmo.move(28, 6); c2.ajaIntervalit();
  assert.equal(c2.chatLahetetyt.filter((m) => m.teksti === 'squid-lounge').length, 1);
  assert.equal(ydin.tila().vaihe, 0);

  c1.cleanup();
  c2.cleanup();
});

test('voittaja + kentällä oleva ajan loppuessa: voittaja loungeen, kentällä oleva ammutaan', () => {
  const kello = luoKello(10000);
  const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });
  const c1 = luoClient({ userId: 10, nimi: 'V', x: 10, y: 53, ydin, kelloObj: kello });
  const c2 = luoClient({ userId: 11, nimi: 'K', x: 12, y: 53, ydin, kelloObj: kello });
  c1.socketit[0].open();
  c2.socketit[0].open();

  eteneKello(ydin, kello, VAKIOT.LASKENTA_MS);
  c1.omaHahmo.move(10, 9); c1.ajaIntervalit();
  c2.omaHahmo.move(12, 25); c2.ajaIntervalit();
  assert.equal(c1.chatLahetetyt.filter((m) => m.teksti === 'squid-lounge').length, 0, 'voittaja odottaa maalissa ennen ajan loppua');

  for (let i = 0; i < 4000 && ydin.tila().aikaMs > 0; i++) eteneKello(ydin, kello, 100);
  assert.equal(c1.chatLahetetyt.filter((m) => m.teksti === 'squid-lounge').length, 1, 'voittaja siirtyy loungeen ajan loppuessa');
  assert.equal(ydin.tila().vaihe, 1, 'kentällä olevaa ammutaan');

  eteneKello(ydin, kello, VAKIOT.TAHTAYS_MIN_MS);
  assert.equal(c2.chatLahetetyt.some((m) => m.teksti === 'squid-kaadu'), true, 'kentällä oleva ammuttiin');
  for (let i = 0; i < 200 && ydin.tila().vaihe === 1; i++) eteneKello(ydin, kello, 100);
  assert.equal(ydin.tila().vaihe, 0);

  c1.cleanup();
  c2.cleanup();
});

test('laulu soi loppuun kierroksen päättyessä eikä uusi ala päälle; katkeaa vain kun on ammuttavia', () => {
  // 1) Viimeinen lähtee ovesta kesken laulun -> laulu soi loppuun, uusi kierros ei aloita päälle
  {
    const { FakeAudio, soitetut } = teeFakeAudioLuokka();
    const kello = luoKello(10000);
    const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });
    const c1 = luoClient({ userId: 10, nimi: 'A', x: 10, y: 53, ydin, kelloObj: kello, AudioCtor: FakeAudio });
    c1.socketit[0].open();

    eteneKello(ydin, kello, VAKIOT.LASKENTA_MS);
    const a = soitetut.find((x) => x.url.includes('nukke.mp3'));
    assert.ok(a && a.playCount === 1 && a.paused === false, 'laulu alkoi');

    c1.omaHahmo.move(10, 9); c1.ajaIntervalit();
    c1.omaHahmo.move(28, 6); c1.ajaIntervalit();
    assert.equal(ydin.tila().vaihe, 0);
    assert.equal(a.paused, false, 'laulu EI katkea viimeisen lähtiessä ovesta');

    // Uusi kierros alkaa laulun vielä soidessa -> uusi ei ala päälle
    c1.omaHahmo.move(10, 53); c1.ajaIntervalit();
    eteneKello(ydin, kello, VAKIOT.VALI_MS);
    assert.equal(ydin.tila().vaihe, 2);
    assert.equal(a.playCount, 1, 'uusi laulu ei ala vanhan päälle');

    a.loppu();
    c1.cleanup();
  }

  // 2) Ajan loppuminen kesken laulun: ilman ammuttavia soi loppuun
  {
    const { FakeAudio, soitetut } = teeFakeAudioLuokka();
    const kello = luoKello(10000);
    const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0.5 });
    const c1 = luoClient({ userId: 10, nimi: 'A', x: 10, y: 53, ydin, kelloObj: kello, AudioCtor: FakeAudio });
    c1.socketit[0].open();

    eteneKello(ydin, kello, VAKIOT.LASKENTA_MS);
    c1.omaHahmo.move(10, 9); c1.ajaIntervalit();
    while (!(ydin.tila().vaihe === 2 && ydin.tila().aikaMs <= (ydin.vaiheMs ? ydin.vaiheMs() : ydin.tila().jaljellaMs) && ydin.tila().aikaMs <= VAKIOT.LAULU_KESTO_MS)) {
      eteneKello(ydin, kello, 100);
      if (ydin.tila().vaihe === 0) break;
    }
    const a = soitetut.find((x) => x.url.includes('nukke.mp3'));
    assert.ok(a && a.paused === false, 'laulu soi ennen ajan loppua');
    eteneKello(ydin, kello, ydin.tila().aikaMs);
    assert.equal(ydin.tila().vaihe, 0);
    assert.equal(a.paused, false, 'ei ammuttavia -> laulu soi loppuun');
    c1.cleanup();
  }

  // 3) Ajan loppuminen kesken laulun: kentällä on ammuttava -> laulu katkeaa
  {
    const { FakeAudio, soitetut } = teeFakeAudioLuokka();
    const kello = luoKello(10000);
    const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0.5 });
    const c1 = luoClient({ userId: 10, nimi: 'A', x: 10, y: 53, ydin, kelloObj: kello, AudioCtor: FakeAudio });
    c1.socketit[0].open();

    eteneKello(ydin, kello, VAKIOT.LASKENTA_MS);
    c1.omaHahmo.move(10, 20); c1.ajaIntervalit();
    while (!(ydin.tila().vaihe === 2 && ydin.tila().aikaMs <= (ydin.vaiheMs ? ydin.vaiheMs() : ydin.tila().jaljellaMs) && ydin.tila().aikaMs <= VAKIOT.LAULU_KESTO_MS)) {
      eteneKello(ydin, kello, 100);
      if (ydin.tila().vaihe === 0) break;
    }
    const a = soitetut.find((x) => x.url.includes('nukke.mp3'));
    assert.ok(a && a.paused === false, 'laulu soi ennen ajan loppua');
    eteneKello(ydin, kello, ydin.tila().aikaMs);
    assert.equal(ydin.tila().vaihe, 1);
    assert.equal(a.paused, true, 'kentällä on ammuttavia -> laulu katkeaa');
    c1.cleanup();
  }
});

test('ei-voittaja ovella ei siirry; maaliviivan ylitys suoraan oviruudulle jättää maaliin', () => {
  const kello = luoKello(10000);
  const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });
  const c1 = luoClient({ userId: 10, nimi: 'E', x: 10, y: 53, ydin, kelloObj: kello });
  c1.socketit[0].open();

  // Ennen kierrosta ei-voittaja käy ovella -> ei mitään
  c1.omaHahmo.move(28, 6); c1.ajaIntervalit();
  assert.equal(c1.chatLahetetyt.filter((m) => m.teksti === 'squid-lounge').length, 0);

  // Kierros käyntiin, pelaaja maaliin -> jää maaliin
  c1.omaHahmo.move(10, 53); c1.ajaIntervalit();
  eteneKello(ydin, kello, VAKIOT.LASKENTA_MS);
  c1.omaHahmo.move(8, 8); c1.ajaIntervalit();
  assert.equal(ydin.tila().pelaajat[0].voittaja, true);
  assert.equal(c1.chatLahetetyt.filter((m) => m.teksti === 'squid-lounge').length, 0, 'maaliviivan ylitys jättää maaliin');

  // Astuu maalista ovelle [6,6] -> nyt siirtyy
  c1.omaHahmo.move(28, 6); c1.ajaIntervalit();
  assert.equal(c1.chatLahetetyt.filter((m) => m.teksti === 'squid-lounge').length, 1);

  c1.cleanup();
});

test('asun löytäminen loungessa: näkyy voittajalle kunnes menee koppiin tai lähtee loungesta, ei ajatusviivoja', () => {
  const kello = luoKello(10000);
  const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });
  const c1 = luoClient({ userId: 10, nimi: 'V', x: 10, y: 53, ydin, kelloObj: kello });
  const c2 = luoClient({ userId: 11, nimi: 'E', x: 12, y: 53, ydin, kelloObj: kello });
  c1.socketit[0].open();
  c2.socketit[0].open();

  eteneKello(ydin, kello, VAKIOT.LASKENTA_MS);
  c1.omaHahmo.move(10, 9); c1.ajaIntervalit();
  c1.omaHahmo.move(28, 6); c1.ajaIntervalit();

  // Voittaja saapuu loungeen -> vihje näkyy ja pysyy
  c1.omaHahmo.move(46, 7); c1.ajaIntervalit();
  const v = c1.haeViestirivi().textContent;
  assert.match(v, /pukukop/i);
  assert.match(v, /vartijan asu/i);
  assert.match(v, /ampuja/i);
  assert.equal(/[-–—]/.test(v), false, 'ei ajatusviivoja tekstissä: ' + v);

  kello.advance(4000);
  c1.ajaIntervalit();
  assert.equal(c1.haeViestirivi().textContent, v, 'näkyy 10 s');
  kello.advance(12000);
  c1.ajaIntervalit();
  assert.equal(/pukukop/i.test(c1.haeViestirivi().textContent), false, 'häviää itsestään');

  // Ei-voittaja ei näe vihjettä
  c2.omaHahmo.move(46, 7); c2.ajaIntervalit();
  assert.equal(/pukukop/i.test(c2.haeViestirivi().textContent), false);

  // Voittaja menee pukukoppiin -> vihje katoaa
  c1.omaHahmo.move(48, 4); c1.ajaIntervalit();
  assert.equal(/pukukop/i.test(c1.haeViestirivi().textContent), false);

  // Asun saatuaan vihje ohjaa portaisiin, kunnes hän on muurilla
  kello.advance(6000); c1.ajaIntervalit();
  assert.match(c1.haeViestirivi().textContent, /nuolia portaat ylös/i);

  // Voittaja palaa loungesta pois -> ei näy muurilla
  c1.omaHahmo.move(36, 3); c1.ajaIntervalit();
  c1.omaHahmo.move(0, 12); c1.ajaIntervalit();
  assert.equal(/portaat/i.test(c1.haeViestirivi().textContent), false, 'ampumapaikalla ei ohjata portaisiin');
  c1.omaHahmo.move(40, 1); c1.ajaIntervalit();
  c1.omaHahmo.move(34, 0); c1.ajaIntervalit();
  assert.match(c1.haeViestirivi().textContent, /nuolia portaat ylös/i, 'seinän takana ohjataan vielä eteenpäin');
  c1.omaHahmo.move(31, 0); c1.ajaIntervalit();
  assert.equal(/portaat/i.test(c1.haeViestirivi().textContent), false, 'perillä vihje häviää');
  assert.equal(/pukukop/i.test(c1.haeViestirivi().textContent), false);

  // Voittaja palaa pelialueelta uudelleen loungeen (pukukoppiohjeen näyttöajan jälkeen) -> näkyy taas kunnes lähtee loungesta
  kello.advance(6000);
  c1.omaHahmo.move(10, 54); c1.ajaIntervalit();
  c1.omaHahmo.move(46, 7); c1.ajaIntervalit();
  assert.match(c1.haeViestirivi().textContent, /nuolia portaat ylös/i, 'asu on jo päällä: ohjataan portaisiin');
  c1.omaHahmo.move(10, 54); c1.ajaIntervalit();
  assert.equal(/pukukop/i.test(c1.haeViestirivi().textContent), false);

  c1.cleanup();
  c2.cleanup();
});
