'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PELI_POLKU = path.join(__dirname, '..', 'huoneet', '1369-peli.js');
const KOODI = fs.readFileSync(PELI_POLKU, 'utf8');
const ydinPolku = process.env.SQUID_YDIN;
const { luoYdin, VAKIOT } = ydinPolku ? require(ydinPolku) : {};
// Nukke odottaa pelaajien liikettä ennen kääntymistä (oma testi palvelimen testeissä). Näissä kokeissa pelaaja seisoo, joten odotus pois.
if (VAKIOT) Object.assign(VAKIOT, { LIIKE_MIN_MS: 0, LIIKE_ODOTUS_MAX_MS: 0 });

const puhdas = require(PELI_POLKU);

const SNIPERI_PAIKAT = [
  { id: 1031896, x: 20, y: 1, alkup: 90 },
  { id: 1031897, x: 28, y: 1, alkup: 90 },
  { id: 1031902, x: 1, y: 30, alkup: 180 },
  { id: 1031904, x: 1, y: 38, alkup: 180 },
  { id: 1031921, x: 1, y: 46, alkup: 180 },
  { id: 1031922, x: 4, y: 1, alkup: 90 },
  { id: 1033457, x: 12, y: 1, alkup: 90 },
  { id: 1033461, x: 1, y: 22, alkup: 180 },
  { id: 1033460, x: 1, y: 14, alkup: 180 },
  { id: 1033459, x: 1, y: 6, alkup: 180 },
];

const KENTTA_PISTEET = [
  { nimi: 'vasen ylakulma', x: 5, y: 10 },
  { nimi: 'oikea ylakulma', x: 23, y: 10 },
  { nimi: 'vasen alakulma', x: 5, y: 37 },
  { nimi: 'oikea alakulma', x: 23, y: 37 },
  { nimi: 'keski', x: 14, y: 23 },
];

function normDeg(d) {
  return (((Math.round(Number(d)) % 360) + 360) % 360);
}

function odotettuSniperi4(ax, ay, bx, by) {
  const kulma = (((Math.atan2(bx - ax, -(by - ay)) * 180 / Math.PI) % 360) + 360) % 360;
  const oikea4 = (((Math.round(kulma / 90) * 90) % 360) + 360) % 360;
  return (((270 - oikea4) % 360) + 360) % 360;
}

function odotettu8(ax, ay, bx, by) {
  const deg = (((Math.atan2(bx - ax, -(by - ay)) * 180 / Math.PI) % 360) + 360) % 360;
  return (((Math.round(deg / 45) * 45) % 360) + 360) % 360;
}

class FakeVec {
  constructor(x = 0, y = 0, z = 0) {
    this.x = x;
    this.y = y;
    this.z = z;
  }
}

function luoKaluste(id, x, y, dirDeg, state = 6) {
  const modelMap = new Map([['furniture_data', String(state)]]);
  const obj = {
    id,
    type: 'furniture',
    _loc: new FakeVec(x, y, 0),
    _dir: new FakeVec(dirDeg, 0, 0),
    _state: state,
    _updateCounter: 0,
    visualization: { updateSpriteCounter: 0 },
    model: {
      getValue(k) { return modelMap.has(k) ? modelMap.get(k) : null; },
      setValue(k, v) { modelMap.set(k, v); },
    },
    getLocation() { return this._loc; },
    getDirection() { return this._dir; },
    setDirection(v) {
      this._dir = new FakeVec(normDeg(v.x), normDeg(v.y || 0), normDeg(v.z || 0));
      this._updateCounter++;
    },
    getState() { return this._state; },
    setState(s) { this._state = s; this._updateCounter++; },
  };
  return obj;
}

function luoHahmo(id, nimi, x, y, dirDeg = 0, headDirDeg = dirDeg) {
  const modelMap = new Map([
    ['head_direction', headDirDeg],
    ['figure', 'hd-180-1.ch-210-66'],
  ]);
  const obj = {
    id,
    type: 'user',
    _name: nimi,
    _loc: new FakeVec(x, y, 0),
    _dir: new FakeVec(dirDeg, 0, 0),
    _updateCounter: 0,
    visualization: { updateSpriteCounter: 0 },
    model: {
      getValue(k) { return modelMap.has(k) ? modelMap.get(k) : null; },
      setValue(k, v) { modelMap.set(k, v); },
    },
    getLocation() { return this._loc; },
    getDirection() { return this._dir; },
    setDirection(v) {
      this._dir = new FakeVec(normDeg(v.x), normDeg(v.y || 0), normDeg(v.z || 0));
      this._updateCounter++;
    },
  };
  return obj;
}

function luoYmp({ hahmot = [], omaIdx = 1, omaWebId = 100 } = {}) {
  const kalusteet = new Map();
  kalusteet.set(1031889, luoKaluste(1031889, 19, 5, 180, 0));
  kalusteet.set(1031920, luoKaluste(1031920, 5, 4, 180, 60));
  for (const s of SNIPERI_PAIKAT) {
    kalusteet.set(s.id, luoKaluste(s.id, s.x, s.y, s.alkup, 6));
  }

  const userMap = new Map();
  const userData = new Map();
  for (const h of hahmot) {
    userMap.set(h.id, h);
    userData.set(h.id, { webID: h.id === omaIdx ? omaWebId : (200 + h.id), name: h._name, figure: 'hd-180-1.ch-210-66', sex: 'M' });
  }

  const kuuntelijat = new Map();
  const chatLahetetyt = [];
  const conn = {
    _cryptoState: {},
    handleMessages() {},
  };
  const session = {
    ownRoomIndex: omaIdx,
    userDataManager: {
      getUserDataByIndex(idx) { return userData.get(idx) || null; },
    },
    sendChatMessage(msg) { chatLahetetyt.push(msg); },
    _conn: conn,
  };

  const sijaintiKutsut = [];
  const engine = {
    activeRoomId: 1369,
    _sessionDataManager: { _userId: omaWebId, _name: userData.get(omaIdx) ? userData.get(omaIdx).name : 'Oma' },
    _roomSessionManager: { getSession(r) { return r === 1369 ? session : null; }, _s: session },
    events: {
      addEventListener(t, fn) {
        if (!kuuntelijat.has(t)) kuuntelijat.set(t, new Set());
        kuuntelijat.get(t).add(fn);
      },
      removeEventListener(t, fn) {
        const s = kuuntelijat.get(t);
        if (s) s.delete(fn);
      },
      dispatchEvent() {},
    },
    getRoomObject(roomId, id, cat) {
      if (roomId !== 1369) return null;
      if (cat === 10) return kalusteet.get(id) || null;
      if (cat === 100) return userMap.get(id) || null;
      return null;
    },
    getRoomObjects(roomId, cat) {
      if (roomId !== 1369) return [];
      if (cat === 10) return [...kalusteet.values()];
      if (cat === 100) return [...userMap.values()];
      return [];
    },
    updateRoomObjectUserLocation(roomId, objectId, loc, targetLoc, canStandUp, baseY, dir, headDir) {
      sijaintiKutsut.push({ roomId, objectId, loc, targetLoc, dir, headDir });
      const u = userMap.get(objectId);
      if (!u) return false;
      if (loc) u._loc = new FakeVec(loc.x, loc.y, loc.z || 0);
      if (dir) u.setDirection(dir);
      if (Number.isFinite(headDir)) u.model.setValue('head_direction', normDeg(headDir));
      return true;
    },
    updateRoomObjectUserFigure() {},
    updateRoomObjectUserPosture() {},
  };

  let viimeWs = null;
  class FakeWS {
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.lahetetyt = [];
      viimeWs = this;
    }
    send(data) { this.lahetetyt.push(JSON.parse(data)); }
    close() { this.readyState = 3; if (this.onclose) this.onclose(); }
    avaa() { this.readyState = 1; if (this.onopen) this.onopen(); }
    viesti(o) { if (this.onmessage) this.onmessage({ data: JSON.stringify(o) }); }
  }

  const ajastimet = [];
  const win = {
    NitroDevTools: { roomEngine: engine },
    S1369_PALVELIMET: ['ws://testi'],
    localStorage: { getItem: () => null, setItem: () => {} },
    matchMedia: () => ({ matches: false }),
    setTimeout: (fn) => { const id = ajastimet.length + 1; ajastimet.push(fn); return id; },
    clearTimeout: () => {},
  };
  win.window = win;

  const ctx = vm.createContext({
    window: win,
    kupla: { roomId: () => 1369 },
    WebSocket: FakeWS,
    setTimeout: win.setTimeout,
    clearTimeout: win.clearTimeout,
    setInterval: () => 1,
    clearInterval: () => {},
    console,
    Date,
    Math,
    JSON,
    Map,
    Set,
    WeakMap,
    Number,
    String,
    Array,
    Object,
    Boolean,
    RegExp,
  });

  const pois = vm.runInContext(`(function(){${KOODI}})()`, ctx);
  viimeWs.avaa();
  viimeWs.viesti({ t: 'sinut', id: 1, nimi: 'Oma', uudelleen: false });

  return {
    win,
    engine,
    kalusteet,
    userMap,
    ws: viimeWs,
    chatLahetetyt,
    sijaintiKutsut,
    pois,
  };
}

test('puhtaat suuntafunktiot: 4 suuntaa ja 8 suuntaa huoneen koordinaateissa', () => {
  assert.strictEqual(typeof puhdas.laskeSuunta4, 'function', 'laskeSuunta4 puuttuu');
  assert.strictEqual(typeof puhdas.laskeSuunta8, 'function', 'laskeSuunta8 puuttuu');

  assert.strictEqual(puhdas.laskeSuunta4(10, 10, 10, 5), 0);
  assert.strictEqual(puhdas.laskeSuunta4(10, 10, 15, 10), 90);
  assert.strictEqual(puhdas.laskeSuunta4(10, 10, 10, 15), 180);
  assert.strictEqual(puhdas.laskeSuunta4(10, 10, 5, 10), 270);
  assert.strictEqual(puhdas.laskeSuunta4(10, 10, 10, 10), null);

  assert.strictEqual(typeof puhdas.laskeSniperiSuunta4, 'function', 'laskeSniperiSuunta4 puuttuu');
  // NPC-sniperin peilattu esinesuunta: (270 - oikea kulma) mod 360
  assert.strictEqual(puhdas.laskeSniperiSuunta4(10, 1, 10, 15), 90);  // takaseina (y=1) kohti kenttaa (+y)
  assert.strictEqual(puhdas.laskeSniperiSuunta4(1, 20, 15, 20), 180); // vasen seina (x=1) kohti kenttaa (+x)
  assert.strictEqual(puhdas.laskeSniperiSuunta4(10, 10, 5, 10), 0);    // kohti pienempaa x:aa
  assert.strictEqual(puhdas.laskeSniperiSuunta4(10, 10, 10, 5), 270);  // kohti pienempaa y:ta
  assert.strictEqual(puhdas.laskeSniperiSuunta4(10, 10, 10, 10), null);

  assert.strictEqual(puhdas.laskeSuunta8(10, 10, 10, 5), 0);
  assert.strictEqual(puhdas.laskeSuunta8(10, 10, 15, 5), 45);
  assert.strictEqual(puhdas.laskeSuunta8(10, 10, 15, 10), 90);
  assert.strictEqual(puhdas.laskeSuunta8(10, 10, 15, 15), 135);
  assert.strictEqual(puhdas.laskeSuunta8(10, 10, 10, 15), 180);
  assert.strictEqual(puhdas.laskeSuunta8(10, 10, 5, 15), 225);
  assert.strictEqual(puhdas.laskeSuunta8(10, 10, 5, 10), 270);
  assert.strictEqual(puhdas.laskeSuunta8(10, 10, 5, 5), 315);
  assert.strictEqual(puhdas.laskeSuunta8(10, 10, 10, 10), null);
});

test('jokainen NPC-sniperi kaantyy kohti jokaista kulmaa ja keskustaa seka palaa lepoon', () => {
  const h = luoHahmo(1, 'Oma', 14, 23, 0);
  const ymp = luoYmp({ hahmot: [h] });

  for (const s of SNIPERI_PAIKAT) {
    for (const p of KENTTA_PISTEET) {
      ymp.ws.viesti({ t: 'sniperit', tila: 'tahtaa', sniperit: [s.id], kohdeX: p.x, kohdeY: p.y });
      const o = ymp.kalusteet.get(s.id);
      const odotettu = odotettuSniperi4(s.x, s.y, p.x, p.y);
      assert.strictEqual(o.getState(), 8, `sniperi ${s.id} tila tahtaa`);
      assert.strictEqual(o.getDirection().x, odotettu, `sniperi ${s.id} (${s.x},${s.y}) -> ${p.nimi} (${p.x},${p.y})`);

      ymp.ws.viesti({ t: 'sniperit', tila: 'lepo', sniperit: [s.id] });
      assert.strictEqual(o.getState(), 6, `sniperi ${s.id} tila lepo`);
      assert.strictEqual(o.getDirection().x, s.alkup, `sniperi ${s.id} palautus alkuperaiseen suuntaan`);
    }
  }
  ymp.pois();
});

test('kaksi sniperia samaan kohteeseen kaantyvat kumpikin omasta paikastaan', () => {
  const h = luoHahmo(1, 'Oma', 20, 30, 0);
  const ymp = luoYmp({ hahmot: [h] });
  const a = SNIPERI_PAIKAT.find((s) => s.id === 1031922); // (2, 1)
  const b = SNIPERI_PAIKAT.find((s) => s.id === 1031902); // (1, 34)

  ymp.ws.viesti({ t: 'sniperit', tila: 'tahtaa', sniperit: [a.id, b.id], kohdeX: 20, kohdeY: 30 });
  assert.strictEqual(ymp.kalusteet.get(a.id).getDirection().x, odotettuSniperi4(a.x, a.y, 20, 30));
  assert.strictEqual(ymp.kalusteet.get(b.id).getDirection().x, odotettuSniperi4(b.x, b.y, 20, 30));
  assert.notStrictEqual(ymp.kalusteet.get(a.id).getDirection().x, ymp.kalusteet.get(b.id).getDirection().x);

  ymp.ws.viesti({ t: 'sniperit', tila: 'lepo', sniperit: [a.id] });
  assert.strictEqual(ymp.kalusteet.get(a.id).getDirection().x, a.alkup);
  assert.strictEqual(ymp.kalusteet.get(b.id).getDirection().x, odotettuSniperi4(b.x, b.y, 20, 30));

  ymp.ws.viesti({ t: 'sniperit', tila: 'lepo', sniperit: [b.id] });
  assert.strictEqual(ymp.kalusteet.get(b.id).getDirection().x, b.alkup);
  ymp.pois();
});

test('yhteyden katkeaminen ja skriptin purku palauttavat suunnat', () => {
  const guard = luoHahmo(2, 'Vartija', 1, 20, 0, 0);
  const oma = luoHahmo(1, 'Oma', 14, 20, 0, 0);
  const ymp = luoYmp({ hahmot: [oma, guard] });

  // Katkos palauttaa NPC-sniperit ja pelaajavartijan
  ymp.ws.viesti({ t: 'sniperit', tila: 'tahtaa', sniperit: [1031897], kohdeX: 16, kohdeY: 30 });
  ymp.ws.viesti({ t: 'laukaus', kohdeId: 3, kohdeNimi: 'Kohde', ampuja: 'pelaaja', ampujaId: 2, ampujaNimi: 'Vartija', x: 14, y: 20 });
  assert.strictEqual(ymp.kalusteet.get(1031897).getDirection().x, 90);
  assert.strictEqual(guard.getDirection().x, 90);
  assert.strictEqual(guard.model.getValue('head_direction'), 90);

  ymp.ws.close();
  assert.strictEqual(ymp.kalusteet.get(1031897).getDirection().x, 90);
  assert.strictEqual(guard.getDirection().x, 0);
  assert.strictEqual(guard.model.getValue('head_direction'), 0);

  // Skriptin purku palauttaa NPC-sniperit ja pelaajavartijan
  const ymp2 = luoYmp({ hahmot: [luoHahmo(1, 'Oma', 14, 20, 0, 0), luoHahmo(2, 'Vartija', 1, 20, 0, 0)] });
  const guard2 = ymp2.userMap.get(2);
  ymp2.ws.viesti({ t: 'sniperit', tila: 'tahtaa', sniperit: [1031904], kohdeX: 20, kohdeY: 48 });
  ymp2.ws.viesti({ t: 'laukaus', kohdeId: 3, kohdeNimi: 'Kohde', ampuja: 'pelaaja', ampujaId: 2, ampujaNimi: 'Vartija', x: 20, y: 20 });
  assert.strictEqual(ymp2.kalusteet.get(1031904).getDirection().x, 180);
  assert.strictEqual(guard2.getDirection().x, 90);

  ymp2.pois();
  assert.strictEqual(ymp2.kalusteet.get(1031904).getDirection().x, 180);
  assert.strictEqual(guard2.getDirection().x, 0);
  assert.strictEqual(guard2.model.getValue('head_direction'), 0);
});

test('pelaajavartija kaantyy 8 suuntaan (vartalo ja paa), palautuu kavellessa tai pelin omassa suuntamuutoksessa', () => {
  const oma = luoHahmo(1, 'Oma', 14, 20, 0, 0);
  const guard = luoHahmo(2, 'Vartija', 10, 20, 0, 0);
  const ymp = luoYmp({ hahmot: [oma, guard] });

  const kohteet = [
    { x: 10, y: 10 },
    { x: 20, y: 10 },
    { x: 20, y: 20 },
    { x: 20, y: 30 },
    { x: 10, y: 30 },
    { x: 0, y: 30 },
    { x: 0, y: 20 },
    { x: 0, y: 10 },
  ];

  for (const k of kohteet) {
    ymp.ws.viesti({ t: 'laukaus', kohdeId: 3, kohdeNimi: 'Kohde', ampuja: 'pelaaja', ampujaId: 2, ampujaNimi: 'Vartija', x: k.x, y: k.y });
    const od = odotettu8(10, 20, k.x, k.y);
    assert.strictEqual(guard.getDirection().x, od, `vartalo -> (${k.x},${k.y})`);
    assert.strictEqual(guard.model.getValue('head_direction'), od, `paa -> (${k.x},${k.y})`);
  }

  // Sama paikka ja sama alkusuunta: koukku pitaa kaannon
  ymp.engine.updateRoomObjectUserLocation(1369, 2, new FakeVec(10, 20, 0), null, false, 0, new FakeVec(0, 0, 0), 0);
  assert.strictEqual(guard.getDirection().x, 315);
  assert.strictEqual(guard.model.getValue('head_direction'), 315);

  // Pelin oma suuntamuutos: vapauttaa kaannon
  ymp.engine.updateRoomObjectUserLocation(1369, 2, new FakeVec(10, 20, 0), null, false, 0, new FakeVec(180, 0, 0), 180);
  assert.strictEqual(guard.getDirection().x, 180);
  assert.strictEqual(guard.model.getValue('head_direction'), 180);

  // Uusi laukaus -> kavely vapauttaa kaannon
  ymp.ws.viesti({ t: 'laukaus', kohdeId: 3, kohdeNimi: 'Kohde', ampuja: 'pelaaja', ampujaId: 2, ampujaNimi: 'Vartija', x: 20, y: 20 });
  assert.strictEqual(guard.getDirection().x, 90);
  ymp.engine.updateRoomObjectUserLocation(1369, 2, new FakeVec(10, 20, 0), new FakeVec(10, 21, 0), false, 0, new FakeVec(180, 0, 0), 180);
  assert.strictEqual(guard.getDirection().x, 180);
  assert.strictEqual(guard.model.getValue('head_direction'), 180);

  assert.strictEqual(ymp.chatLahetetyt.length, 0, 'ei paketteja hotellin palvelimelle');
  ymp.pois();
});

test('palvelinydin lahettaa kohdeX/kohdeY tahtayksen alkaessa ja lukitsee ne', { skip: !luoYdin }, () => {
  let nyt = 1000;
  const ydin = luoYdin({ botitAlussa: false, kello: () => nyt, arpa: () => 0 });
  const luoP = (nimi, x, py) => {
    const saadut = [];
    const y = ydin.yhdista((t) => saadut.push(JSON.parse(t)));
    y.vastaanota(JSON.stringify({ t: 'hei', nimi, x, y: py, d: 0 }));
    return { saadut, y, laheta: (o) => y.vastaanota(JSON.stringify(o)) };
  };
  const a = luoP('A', 14, 53);
  const b = luoP('B', 10, 53);
  const etene = (ms) => { nyt += ms; ydin.tikki(); };

  etene(VAKIOT.LASKENTA_MS);
  b.laheta({ t: 'sijainti', x: 10, y: 20, d: 0 });
  etene(VAKIOT.VIHREA_MIN_MS);
  etene(VAKIOT.ARMO_MS);
  b.laheta({ t: 'sijainti', x: 11, y: 21, d: 0 });
  etene(VAKIOT.PUNAINEN_MIN_MS);

  const tahtaa = [...a.saadut].reverse().find((m) => m.t === 'sniperit' && m.tila === 'tahtaa');
  assert.ok(tahtaa, 'tahtaa-viesti lahetetty');
  assert.strictEqual(tahtaa.kohdeX, 11);
  assert.strictEqual(tahtaa.kohdeY, 21);
  assert.strictEqual(tahtaa.kohdeId, undefined);
  assert.strictEqual(tahtaa.kohdeNimi, undefined);
  assert.deepStrictEqual(ydin.tila().sniperKohde, { x: 11, y: 21 });

  // Kohde liikkuu tahtayksen aikana -> sniperKohde pysyy lukittuna
  b.laheta({ t: 'sijainti', x: 15, y: 25, d: 0 });
  assert.deepStrictEqual(ydin.tila().sniperKohde, { x: 11, y: 21 });
});
