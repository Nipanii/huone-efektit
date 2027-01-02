'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const peli = require('../huoneet/1369-peli.js');
if (!process.env.SQUID_YDIN) throw new Error('Aseta SQUID_YDIN = pelipalvelimen kupla-squid.js:n polku');
const { luoYdin, VAKIOT } = require(process.env.SQUID_YDIN);
require(process.env.SQUID_YDIN).VAKIOT.LIIKE_MIN_MS = 0; // testien hahmot seisovat: nukke ei jää odottamaan liikettä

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
  y = 39,
  d = 0,
  ydin = null,
  kelloObj = null,
  AudioCtor = null,
  AudioContextCtor = null,
  windowJaettu = null,
  sessionRef = null,
  muutHahmot = [],
} = {}) {
  const kello = kelloObj || luoKello();
  const chatLahetetyt = [];
  const handleMenneet = [];
  const asennot = []; // { roomId, objectId, posture, param }
  const socketit = [];
  const ajastimet = new Map();
  let seuraavaTimerId = 1;

  const alkupHandle = function (...viestit) {
    for (const v of viestit) handleMenneet.push(v);
  };
  const yhteys = {
    _cryptoState: {},
    handleMessages: alkupHandle,
  };

  const omaHahmo = {
    id: userId,
    type: 'user',
    _loc: new Vec3(x, y, 0.5),
    _dir: new Vec3(d * 45, 0, 0),
    getLocation() { return this._loc; },
    getDirection() { return this._dir; },
    move(nx, ny, nz = this._loc.z) { this._loc = new Vec3(nx, ny, nz); },
  };

  const hahmot = [omaHahmo];
  const userDataMap = new Map([[userId, { name: nimi, webID: userId }]]);
  for (const m of muutHahmot) {
    hahmot.push({
      id: m.id,
      type: 'user',
      _loc: new Vec3(m.x, m.y, 0.5),
      _dir: new Vec3((m.d || 0) * 45, 0, 0),
      getLocation() { return this._loc; },
      getDirection() { return this._dir; },
    });
    userDataMap.set(m.id, { name: m.nimi, webID: m.userId || (100 + m.id) });
  }

  const session = sessionRef || {
    ownRoomIndex: userId,
    userDataManager: {
      getUserDataByIndex: (idx) => userDataMap.get(idx) || null,
    },
    sendChatMessage(teksti, tyyli) {
      chatLahetetyt.push({ teksti, tyyli, at: kello.now() });
    },
  };
  if (sessionRef && !sessionRef.sendChatMessage) {
    sessionRef.sendChatMessage = (teksti, tyyli) => {
      chatLahetetyt.push({ teksti, tyyli, at: kello.now() });
    };
  }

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

  const kuuntelijat = new Map();
  const estetytKlikit = [];
  const events = {
    addEventListener(type, fn) {
      if (!kuuntelijat.has(type)) kuuntelijat.set(type, []);
      kuuntelijat.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const l = kuuntelijat.get(type);
      if (!l) return;
      const i = l.indexOf(fn);
      if (i >= 0) l.splice(i, 1);
    },
    dispatchEvent(ev) {
      for (const fn of [...(kuuntelijat.get(ev.type) || [])]) fn(ev);
    },
  };

  const roomEngine = {
    activeRoomId: peli.HUONE,
    moveBlocked: false,
    events,
    _roomObjectEventHandler: {
      setMouseEventId(idx, type, eventId) {
        estetytKlikit.push({ idx, type, eventId });
      },
    },
    _sessionDataManager: { _userId: userId, _name: nimi },
    _roomSessionManager: {
      getSession: (rid) => (rid === peli.HUONE ? session : null),
      conn: yhteys,
    },
    getRoomObject: (rid, id, cat) => {
      if (rid !== peli.HUONE) return null;
      if (cat === 10) return furnit.get(id) || null;
      if (cat === 100) return hahmot.find((h) => h.id === id) || null;
      return null;
    },
    getRoomObjects: (rid, cat) => {
      if (rid !== peli.HUONE) return [];
      if (cat === 10) return [...furnit.values()];
      if (cat === 100) return hahmot;
      return [];
    },
    updateRoomObjectUserPosture: (rid, objectId, posture, param) => {
      asennot.push({ roomId: rid, objectId, posture, param });
      return true;
    },
  };

  const makeEl = (tag) => {
    const ls = new Map();
    const attrs = new Map();
    const el = {
      tagName: String(tag || 'div').toUpperCase(),
      type: '',
      className: '',
      textContent: '',
      title: '',
      style: {},
      parentNode: null,
      children: [],
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k) || null; },
      addEventListener(t, fn) {
        if (!ls.has(t)) ls.set(t, []);
        ls.get(t).push(fn);
      },
      removeEventListener(t, fn) {
        const l = ls.get(t);
        if (!l) return;
        const i = l.indexOf(fn);
        if (i >= 0) l.splice(i, 1);
      },
      dispatch(t, ev = { preventDefault() {}, stopPropagation() {} }) {
        for (const fn of [...(ls.get(t) || [])]) fn(ev);
      },
      appendChild(c) { c.parentNode = el; el.children.push(c); return c; },
      removeChild(c) { const i = el.children.indexOf(c); if (i >= 0) el.children.splice(i, 1); c.parentNode = null; return c; },
      remove() { if (el.parentNode) el.parentNode.removeChild(el); },
    };
    return el;
  };
  const body = makeEl('body');
  const document = { body, createElement: makeEl };

  class FakeWebSocket {
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.onopen = null;
      this.onmessage = null;
      this.onclose = null;
      this.closed = false;
      this._ydinYhteys = null;
      socketit.push(this);
      if (ydin) {
        this._ydinYhteys = ydin.yhdista((data) => {
          if (this.closed || this.readyState !== 1) return;
          if (typeof this.onmessage === 'function') this.onmessage({ data });
        });
      }
    }
    open() {
      if (this.closed) return;
      this.readyState = 1;
      if (typeof this.onopen === 'function') this.onopen();
    }
    send(data) {
      if (this.closed || this.readyState !== 1) return;
      if (this._ydinYhteys) this._ydinYhteys.vastaanota(data);
    }
    close() {
      if (this.closed) return;
      this.closed = true;
      this.readyState = 3;
      if (this._ydinYhteys) this._ydinYhteys.sulje();
      if (typeof this.onclose === 'function') this.onclose();
    }
  }

  const win = windowJaettu || {};
  win.NitroDevTools = { roomEngine };
  win.S1369_PALVELIMET = ['wss://testi.local/squid/1369/ws'];
  if (AudioCtor) win.Audio = AudioCtor;
  if (AudioContextCtor) win.AudioContext = AudioContextCtor;

  const ctx = vm.createContext({
    window: win,
    document,
    kupla: { roomId: () => peli.HUONE },
    WebSocket: FakeWebSocket,
    Date: { now: () => kello.now() },
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Set,
    Map,
    JSON,
    console,
    setInterval(fn, ms) {
      const id = seuraavaTimerId++;
      ajastimet.set(id, { fn, ms, kind: 'interval' });
      return id;
    },
    clearInterval(id) { ajastimet.delete(id); },
    setTimeout(fn, ms) {
      const id = seuraavaTimerId++;
      ajastimet.set(id, { fn, ms, kind: 'timeout' });
      return id;
    },
    clearTimeout(id) { ajastimet.delete(id); },
  });

  const pois = vm.runInContext(`(function() {\n${PELI_KOODI}\n})()`, ctx);

  const avaaUusin = () => {
    const s = socketit[socketit.length - 1];
    if (s && s.readyState === 0) s.open();
    return s;
  };
  const tikitaAjastimet = () => {
    for (const [, t] of [...ajastimet]) {
      if (t.kind === 'interval') t.fn();
    }
  };
  const klikkaa = (category, objectId, eventId = 42) => {
    let pysaytetty = false;
    events.dispatchEvent({
      type: 'ROE_MOUSE_CLICK',
      category,
      objectId,
      eventId,
      stopPropagation() { pysaytetty = true; },
    });
    return pysaytetty;
  };
  const kaiku = (teksti, roomIndex = 1) => {
    yhteys.handleMessages({ parser: { roomIndex, message: teksti } });
  };
  const suorita = () => ({
    pois,
    win,
    api: win.squid1369Peli,
    chatLahetetyt,
    handleMenneet,
    asennot,
    moottori: roomEngine,
    estetytKlikit,
    omaHahmo,
    socketit,
    avaaUusin,
    tikitaAjastimet,
    klikkaa,
    kaiku,
    suljeJaAvaa() {
      const vanha = socketit[socketit.length - 1];
      if (vanha) vanha.close();
      for (const [id, t] of [...ajastimet]) {
        if (t.kind === 'timeout') { ajastimet.delete(id); t.fn(); }
      }
      return avaaUusin();
    },
  });
  return suorita();
}

function luoFakeAudioLuokka(lokilista, { failLaukaus = false } = {}) {
  return class FakeAudio {
    constructor(url) {
      this.url = url;
      this.loop = false;
      this.preload = '';
      this.currentTime = 0;
      this.paused = true;
      this.ended = false;
      this.onerror = null;
      this.onended = null;
      this.playCount = 0;
      this.pauseCount = 0;
      lokilista.push(this);
    }
    play() {
      if (failLaukaus && this.url.includes('laukaus.mp3')) {
        const err = new Error('load failed');
        if (typeof this.onerror === 'function') this.onerror(err);
        return Promise.reject(err);
      }
      this.paused = false;
      this.ended = false;
      this.playCount++;
      return Promise.resolve();
    }
    pause() {
      this.paused = true;
      this.pauseCount++;
    }
    addEventListener(t, fn) {
      if (t === 'ended') this.onended = fn;
      if (t === 'error') this.onerror = fn;
    }
  };
}

function luoFakeAudioContextLuokka(osumaLoki) {
  return class FakeAudioContext {
    constructor() {
      this.state = 'running';
      this.currentTime = 0;
      this.sampleRate = 44100;
      this.destination = {};
    }
    resume() { return Promise.resolve(); }
    close() { return Promise.resolve(); }
    createGain() {
      return {
        gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
        disconnect() {},
      };
    }
    createBuffer(ch, len) {
      const d = new Float32Array(len);
      return { getChannelData: () => d };
    }
    createBufferSource() {
      return {
        buffer: null,
        connect() {},
        disconnect() {},
        start() { osumaLoki.push('buffer-start'); },
        stop() {},
      };
    }
    createBiquadFilter() {
      return {
        type: '',
        frequency: { setValueAtTime() {} },
        Q: { setValueAtTime() {} },
        connect() {},
        disconnect() {},
      };
    }
    createOscillator() {
      return {
        type: '',
        frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
        disconnect() {},
        start() { osumaLoki.push('osc-start'); },
        stop() {},
      };
    }
  };
}

function etene(kello, ydin, ms, askel = 100) {
  let j = ms;
  while (j > 0) {
    const d = Math.min(askel, j);
    kello.advance(d);
    j -= d;
    ydin.tikki();
  }
}

test('kuollut makaa ruudussaan, lukitaan squid-kaadu:lla, klikkaus niellään, ja myöhään tullut näkee makaavan', () => {
  const kello = luoKello();
  const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });
  const c1 = luoClient({ userId: 1, nimi: 'P1', x: 12, y: 53, ydin, kelloObj: kello, muutHahmot: [{ id: 2, nimi: 'P2', x: 14, y: 39 }] });
  const c2 = luoClient({ userId: 2, nimi: 'P2', x: 14, y: 53, ydin, kelloObj: kello, muutHahmot: [{ id: 1, nimi: 'P1', x: 12, y: 39 }] });
  c1.avaaUusin();
  c2.avaaUusin();

  // Aloita kierros -> vihreä -> punainen -> armo ohi -> P1 liikkuu -> NPC ampuu P1:n
  etene(kello, ydin, VAKIOT.LASKENTA_MS);
  assert.equal(ydin.tila().vaihe, 2);
  etene(kello, ydin, VAKIOT.VIHREA_MIN_MS);
  assert.equal(ydin.tila().vaihe, 3);
  etene(kello, ydin, VAKIOT.ARMO_MS);
  c1.omaHahmo.move(12, 30);
  c1.tikitaAjastimet();
  etene(kello, ydin, VAKIOT.PUNAINEN_MIN_MS + VAKIOT.TAHTAYS_MIN_MS);

  // P1 on ammuttu, makaa ruudussaan, ei siirry riville 43 vielä
  const p1Tila = ydin.tila().pelaajat.find((p) => p.nimi === 'P1');
  assert.equal(p1Tila.makaa, true);
  assert.equal(p1Tila.mukana, false);
  assert.equal(c1.chatLahetetyt.some((m) => m.teksti === 'squid-43'), false);
  assert.equal(c1.chatLahetetyt.some((m) => m.teksti === 'squid-kaadu'), true);

  // Oman clientin piilokaiku niellään
  c1.kaiku('squid-kaadu', 1);
  assert.equal(c1.handleMenneet.length, 0);

  // Paikallinen klikkaus niellään
  const pysaytetty = c1.klikkaa(10, 0, 99);
  assert.equal(pysaytetty, true);
  assert.equal(c1.estetytKlikit.length, 1);

  // Hahmoa saa klikata kuolleenakin (omistaja 1.1.2027 01:03), mutta klikkaus ei saa kääntää kuollutta
  assert.equal(c1.klikkaa(100, 2, 100), false);
  assert.equal(c1.estetytKlikit.length, 1);

  // Sekä P1 että P2 näkevät P1:n makaavan
  assert.equal(c1.asennot.some((a) => a.objectId === 1 && a.posture === 'lay'), true);
  assert.equal(c2.asennot.some((a) => a.objectId === 1 && a.posture === 'lay'), true);

  // Palvelimen tilapaketti ei nosta kaatunutta pystyyn (vilkkuminen, 30.12. 22:57), muut hahmot ennallaan
  for (const asento of ['std', 'mv']) {
    c1.moottori.updateRoomObjectUserPosture(1369, 1, asento, '');
    assert.equal(c1.asennot.at(-1).posture, 'lay');
    c1.moottori.updateRoomObjectUserPosture(1369, 2, asento, '');
    assert.equal(c1.asennot.at(-1).posture, asento);
  }

  // Myöhään huoneeseen tuleva (katsomassa/maalissa/kentällä) näkee makaavan tila-viestistä
  const c3 = luoClient({ userId: 3, nimi: 'P3', x: 18, y: 8, ydin, kelloObj: kello, muutHahmot: [{ id: 1, nimi: 'P1', x: 12, y: 30 }] });
  c3.avaaUusin();
  assert.equal(c3.asennot.some((a) => a.objectId === 1 && a.posture === 'lay'), true);

  // Kierros päättyy (P2 maaliin ja ovesta [6,6]) -> P1 nousee, unfreeze ja siirtyy riville 43
  for (let i = 0; i < 300 && ydin.tila().vaihe === 1; i++) { kello.advance(100); ydin.tikki(); }
  c2.omaHahmo.move(14, 8);
  c2.tikitaAjastimet();
  assert.equal(ydin.tila().vaihe, 2);
  c2.omaHahmo.move(28, 6);
  c2.tikitaAjastimet();
  assert.equal(ydin.tila().vaihe, 0);
  c1.omaHahmo.move(14, 54);
  c1.tikitaAjastimet();
  assert.equal(ydin.tila().pelaajat.find((p) => p.nimi === 'P1').makaa, false, 'kesken pelin kuollut herää heti pelin loppuessa');
  for (let i = 0; i < 400 && ydin.tila().vaihe === 0; i++) { kello.advance(100); ydin.tikki(); }
  assert.equal(ydin.tila().vaihe, 2);
  const p1Lopussa = ydin.tila().pelaajat.find((p) => p.nimi === 'P1');
  assert.equal(p1Lopussa.makaa, false);
  assert.equal(c1.chatLahetetyt.some((m) => m.teksti === 'squid-nouse'), true);
  assert.equal(c1.chatLahetetyt.some((m) => m.teksti === 'squid-43'), true);
  assert.equal(c1.asennot.some((a) => a.objectId === 1 && a.posture === 'std'), true);

  // Siirto palauttaa perillä lähtöhetken kävelyluvan: vapautus lähetetään uudelleen, kun paikka on vaihtunut (livekoe 30.12. 19:08)
  const nouseita = () => c1.chatLahetetyt.filter((m) => m.teksti === 'squid-nouse').length;
  const ennenPerille = nouseita();
  c1.tikitaAjastimet();
  assert.equal(nouseita(), ennenPerille);
  c1.omaHahmo.move(12, 54);
  c1.tikitaAjastimet();
  assert.equal(nouseita(), ennenPerille + 1);
  c1.omaHahmo.move(12, 66);
  c1.tikitaAjastimet();
  assert.equal(nouseita(), ennenPerille + 1);

  // Nousun jälkeen palvelimen asento menee taas läpi
  c1.moottori.updateRoomObjectUserPosture(1369, 1, 'mv', '');
  assert.equal(c1.asennot.at(-1).posture, 'mv');

  // Klikkaus ei enää niele nousun jälkeen
  const pysaytetty2 = c1.klikkaa(10, 0, 100);
  assert.equal(pysaytetty2, false);

  c1.pois(); c2.pois(); c3.pois();
});

test('WS-katko säilyttää makaamisen, mutta huoneeseen uudelleentulo nollaa sen; purku ja katko vapauttavat eston', () => {
  const kello = luoKello();
  const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });
  const sessio1 = {
    ownRoomIndex: 1,
    userDataManager: { getUserDataByIndex: (idx) => (idx === 1 ? { name: 'P1', webID: 1 } : null) },
  };
  const c1 = luoClient({ userId: 1, nimi: 'P1', x: 12, y: 53, ydin, kelloObj: kello, sessionRef: sessio1, muutHahmot: [{ id: 2, nimi: 'P2', x: 14, y: 39 }] });
  const c2 = luoClient({ userId: 2, nimi: 'P2', x: 14, y: 53, ydin, kelloObj: kello });
  c1.avaaUusin();
  c2.avaaUusin();

  etene(kello, ydin, VAKIOT.LASKENTA_MS);
  etene(kello, ydin, VAKIOT.VIHREA_MIN_MS);
  etene(kello, ydin, VAKIOT.ARMO_MS);
  c1.omaHahmo.move(12, 30);
  c1.tikitaAjastimet();
  etene(kello, ydin, VAKIOT.PUNAINEN_MIN_MS + VAKIOT.TAHTAYS_MIN_MS);
  assert.equal(ydin.tila().pelaajat.find((p) => p.nimi === 'P1').makaa, true);

  // WS-katko vapauttaa paikallisen eston, jotta kukaan ei jää jumiin
  const vanhaSocket = c1.socketit[c1.socketit.length - 1];
  const nouseEnnen = c1.chatLahetetyt.filter((m) => m.teksti === 'squid-nouse').length;
  vanhaSocket.close();
  assert.equal(c1.chatLahetetyt.filter((m) => m.teksti === 'squid-nouse').length, nouseEnnen + 1);
  assert.equal(c1.klikkaa(10, 0, 101), false);

  // WS palaa samassa huoneistunnossa -> sama vierailu -> P1 on yhä makaa ja jäädytetään uudelleen
  const kaaduEnnen = c1.chatLahetetyt.filter((m) => m.teksti === 'squid-kaadu').length;
  c1.suljeJaAvaa();
  assert.equal(ydin.tila().pelaajat.find((p) => p.nimi === 'P1').makaa, true);
  assert.equal(c1.chatLahetetyt.filter((m) => m.teksti === 'squid-kaadu').length, kaaduEnnen + 1);

  // Skriptin purku pois() vapauttaa eston ja palauttaa asennon
  const nouseEnnenPois = c1.chatLahetetyt.filter((m) => m.teksti === 'squid-nouse').length;
  c1.pois();
  assert.equal(c1.chatLahetetyt.filter((m) => m.teksti === 'squid-nouse').length, nouseEnnenPois + 1);
  assert.equal(c1.asennot.some((a) => a.objectId === 1 && a.posture === 'std'), true);

  // Uusi huonekäynti (uusi session-olio) -> P1 ei makaa ja pääsee mukaan uudelleen
  const c1Uusi = luoClient({ userId: 1, nimi: 'P1', x: 12, y: 53, ydin, kelloObj: kello });
  c1Uusi.avaaUusin();
  const p1Uusi = ydin.tila().pelaajat.find((p) => p.nimi === 'P1');
  assert.equal(p1Uusi.makaa, false);
  assert.equal(p1Uusi.mukana, true);
  assert.equal(c1Uusi.chatLahetetyt.some((m) => m.teksti === 'squid-nouse'), true);
  assert.equal(c1Uusi.klikkaa(10, 0, 102), false);

  c1Uusi.pois(); c2.pois();
});

test('100 arvottua kierrosta: vihreä kestää aina vähintään laulu + alaraja ja korkeintaan laulu + yläraja', () => {
  assert.equal(typeof VAKIOT.LAULU_KESTO_MS, 'number');
  assert.equal(typeof VAKIOT.VIHREA_VIIVE_MIN_MS, 'number');
  assert.equal(typeof VAKIOT.VIHREA_VIIVE_MAX_MS, 'number');
  assert.ok(VAKIOT.LAULU_KESTO_MS > 0);
  assert.ok(VAKIOT.VIHREA_VIIVE_MIN_MS > 0);
  assert.ok(VAKIOT.VIHREA_VIIVE_MAX_MS > VAKIOT.VIHREA_VIIVE_MIN_MS);

  let siemen = 1369;
  const arpa = () => {
    siemen = (siemen * 1664525 + 1013904223) >>> 0;
    return siemen / 4294967296;
  };
  let minVihrea = Infinity;
  let maxVihrea = -Infinity;

  for (let i = 0; i < 100; i++) {
    const kello = luoKello(100000 + i * 1000000);
    const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa });
    const y = ydin.yhdista(() => {});
    y.vastaanota(JSON.stringify({ t: 'hei', nimi: 'A', x: 14, y: 53, d: 0 }));
    etene(kello, ydin, VAKIOT.LASKENTA_MS);
    assert.equal(ydin.tila().vaihe, 2);
    const vihreaMs = (ydin.vaiheMs ? ydin.vaiheMs() : ydin.tila().jaljellaMs);
    if (vihreaMs < minVihrea) minVihrea = vihreaMs;
    if (vihreaMs > maxVihrea) maxVihrea = vihreaMs;
    assert.ok(
      vihreaMs >= VAKIOT.LAULU_KESTO_MS + VAKIOT.VIHREA_VIIVE_MIN_MS,
      `kierros ${i}: ${vihreaMs} < ${VAKIOT.LAULU_KESTO_MS + VAKIOT.VIHREA_VIIVE_MIN_MS}`
    );
    assert.ok(
      vihreaMs <= VAKIOT.LAULU_KESTO_MS + VAKIOT.VIHREA_VIIVE_MAX_MS,
      `kierros ${i}: ${vihreaMs} > ${VAKIOT.LAULU_KESTO_MS + VAKIOT.VIHREA_VIIVE_MAX_MS}`
    );
    y.sulje();
  }
  assert.ok(minVihrea < VAKIOT.LAULU_KESTO_MS + VAKIOT.VIHREA_VIIVE_MIN_MS + 300);
  assert.ok(maxVihrea > VAKIOT.LAULU_KESTO_MS + VAKIOT.VIHREA_VIIVE_MAX_MS - 300);
});

test('loppunut laulu ei ala uudelleen satunnaisen viiveen aikana, ja seuraava vihreä soittaa sen taas', () => {
  const kello = luoKello();
  const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 1 });
  const audiot = [];
  const c = luoClient({ userId: 1, nimi: 'P1', x: 14, y: 53, ydin, kelloObj: kello, AudioCtor: luoFakeAudioLuokka(audiot) });
  c.avaaUusin();
  c.tikitaAjastimet();
  const laulut = () => audiot.filter((a) => a.url.includes('nukke.mp3')).reduce((n, a) => n + a.playCount, 0);
  assert.equal(laulut(), 0);
  etene(kello, ydin, VAKIOT.LASKENTA_MS);
  assert.equal(laulut(), 1);
  etene(kello, ydin, VAKIOT.LAULU_KESTO_MS);
  const a = audiot.find((x) => x.url.includes('nukke.mp3'));
  a.paused = true; a.ended = true; if (a.onended) a.onended();
  for (let i = 0; i < 10; i++) { etene(kello, ydin, 200); c.tikitaAjastimet(); }
  assert.equal(ydin.tila().vaihe, 2);
  assert.equal(laulut(), 1);
  for (let i = 0; i < 200 && laulut() < 2; i++) etene(kello, ydin, 100);
  assert.equal(laulut(), 2);
  c.pois();
});

test('yksi laulu kerrallaan (ei silmukkaa), katkeaa katkolla/mykistyksellä/purussa eikä ala kesken vihreän', () => {
  const kello = luoKello();
  const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });
  const audiot = [];
  const AudioCtor = luoFakeAudioLuokka(audiot);
  const winJaettu = {};
  const sessio = {
    ownRoomIndex: 1,
    userDataManager: { getUserDataByIndex: (idx) => (idx === 1 ? { name: 'P1', webID: 1 } : null) },
  };
  const c = luoClient({ userId: 1, nimi: 'P1', x: 14, y: 53, ydin, kelloObj: kello, AudioCtor, windowJaettu: winJaettu, sessionRef: sessio });
  const c2 = luoClient({ userId: 2, nimi: 'P2', x: 16, y: 53, ydin, kelloObj: kello });
  c.avaaUusin();
  c2.avaaUusin();

  etene(kello, ydin, VAKIOT.LASKENTA_MS);
  const nukkeAudiot = () => audiot.filter((a) => a.url.includes('nukke.mp3'));
  assert.equal(nukkeAudiot().length, 1);
  assert.equal(nukkeAudiot()[0].loop, false);
  assert.equal(nukkeAudiot()[0].paused, false);

  // Mykistys pysäyttää; kesken vihreän laulu ei ala alusta, koska kääntyminen katkaisisi sen
  c.api.mykista(true);
  assert.equal(nukkeAudiot().filter((a) => !a.paused).length, 0);
  c.api.mykista(false);
  c.tikitaAjastimet();
  assert.equal(nukkeAudiot().filter((a) => !a.paused).length, 0);

  // Seuraava vihreä soittaa; WS-katko pysäyttää, paluu odottaa seuraavaa vihreää
  const seuraavaVihrea = () => { while (ydin.tila().vaihe === 2) etene(kello, ydin, 100); while (ydin.tila().vaihe !== 2) etene(kello, ydin, 100); };
  seuraavaVihrea();
  assert.equal(nukkeAudiot().filter((a) => !a.paused).length, 1);
  c.suljeJaAvaa();
  assert.equal(nukkeAudiot().filter((a) => !a.paused).length, 0);
  seuraavaVihrea();
  assert.equal(nukkeAudiot().filter((a) => !a.paused).length, 1);

  // Skriptin uudelleenlataus pysäyttää edellisen soittimen ennen uuden käynnistystä
  const cUusi = luoClient({ userId: 1, nimi: 'P1', x: 14, y: 53, ydin, kelloObj: kello, AudioCtor, windowJaettu: winJaettu, sessionRef: sessio });
  cUusi.avaaUusin();
  seuraavaVihrea();
  assert.equal(nukkeAudiot().filter((a) => !a.paused).length, 1);

  cUusi.pois();
  c2.pois();
  assert.equal(nukkeAudiot().filter((a) => !a.paused).length, 0);
});

test('soitaLaukaus soittaa laukaustiedostoa päällekkäin ja putoaa varasynteesiin virheessä', async () => {
  const kello = luoKello();
  const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });
  const audiot1 = [];
  const ctxLoki1 = [];
  const c1 = luoClient({
    userId: 1,
    nimi: 'P1',
    x: 14,
    y: 53,
    ydin,
    kelloObj: kello,
    AudioCtor: luoFakeAudioLuokka(audiot1, { failLaukaus: false }),
    AudioContextCtor: luoFakeAudioContextLuokka(ctxLoki1),
  });
  c1.avaaUusin();
  // Kaksi laukausta peräkkäin -> kaksi erillistä ääniolea soi päällekkäin
  const ws1 = c1.socketit[0];
  ws1.onmessage({ data: JSON.stringify({ t: 'laukaus', kohdeId: 99, ampuja: 'npc', x: 10, y: 20 }) });
  ws1.onmessage({ data: JSON.stringify({ t: 'laukaus', kohdeId: 98, ampuja: 'npc', x: 11, y: 20 }) });
  const laukaukset1 = audiot1.filter((a) => a.url.includes('laukaus.mp3'));
  assert.equal(laukaukset1.length, 2);
  assert.equal(laukaukset1.filter((a) => !a.paused).length, 2);
  assert.equal(ctxLoki1.length, 0);
  c1.pois();

  // Varapolku: tiedoston lataus epäonnistuu -> vanha synteesi soi
  const audiot2 = [];
  const ctxLoki2 = [];
  const c2 = luoClient({
    userId: 2,
    nimi: 'P2',
    x: 14,
    y: 53,
    ydin,
    kelloObj: kello,
    AudioCtor: luoFakeAudioLuokka(audiot2, { failLaukaus: true }),
    AudioContextCtor: luoFakeAudioContextLuokka(ctxLoki2),
  });
  c2.avaaUusin();
  const ws2 = c2.socketit[0];
  ws2.onmessage({ data: JSON.stringify({ t: 'laukaus', kohdeId: 99, ampuja: 'npc', x: 10, y: 20 }) });
  await Promise.resolve();
  await Promise.resolve();
  assert.ok(ctxLoki2.includes('osc-start'), 'varapolun oskillaattorin pitää käynnistyä');
  c2.pois();
});
