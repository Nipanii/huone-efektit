'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const peli = require('../huoneet/1369-peli.js');
if (!process.env.SQUID_YDIN) throw new Error('Aseta SQUID_YDIN = pelipalvelimen kupla-squid.js:n polku');
const palvelin = require(process.env.SQUID_YDIN);
palvelin.VAKIOT.LIIKE_MIN_MS = 0; // testien hahmot seisovat: nukke ei jää odottamaan liikettä
const { luoYdin, paikanAlue, VAKIOT } = palvelin;

const PELI_KOODI = fs.readFileSync(path.join(__dirname, '..', 'huoneet', '1369-peli.js'), 'utf8')
  .replace('const AMMU_ILMAN_KIIKARIA = false;', 'const AMMU_ILMAN_KIIKARIA = true;'); // testi ampuu klikkaamalla hahmoa, sama viesti palvelimelle
const VARTIJA_ASU = 'hd-180-1.ch-6589-1856-1408.lg-270-1856.sh-290-1408.ha-910000053-1856.fa-61156507';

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

function luoHuoneYmp({ ydin, kello }) {
  const hahmoData = new Map();
  const hahmoOliot = new Map();
  const figureKutsut = [];
  const engineListeners = new Map();
  const dispatchedEvents = [];
  const mouseEventsBlocked = [];
  const lahetetytPaketit = [];

  const paivitaAsu = function (roomId, objectId, figure, gender, subType, isRiding) {
    figureKutsut.push({ roomId, objectId, figure, gender, subType, isRiding });
    const o = hahmoOliot.get(objectId);
    if (o) o.model.setValue('figure', figure);
  };

  const tapahtumat = {
    addEventListener(type, fn) {
      if (!engineListeners.has(type)) engineListeners.set(type, []);
      engineListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = engineListeners.get(type);
      if (!list) return;
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    },
    dispatchEvent(ev) {
      dispatchedEvents.push(ev);
      const list = engineListeners.get(ev && ev.type);
      if (list) for (const fn of [...list]) fn(ev);
    },
  };

  const asetaHahmo = ({ roomIndex, userId, nimi, x, y, d = 0, figure = 'hd-180-1.ch-210-66', gender = 'M' }) => {
    const o = {
      id: roomIndex,
      type: 'user',
      _loc: new Vec3(x, y, 0.5),
      _dir: new Vec3(d * 45, 0, 0),
      model: {
        _vals: { figure },
        getValue(k) { return this._vals[k]; },
        setValue(k, v) { this._vals[k] = v; },
      },
      getLocation() { return this._loc; },
      getDirection() { return this._dir; },
      move(nx, ny, nz = this._loc.z) { this._loc = new Vec3(nx, ny, nz); },
      turn(nd) { this._dir = new Vec3(nd * 45, 0, 0); },
    };
    hahmoOliot.set(roomIndex, o);
    hahmoData.set(roomIndex, { roomIndex, webID: userId, name: nimi, figure, sex: gender, isRiding: false });
    return o;
  };

  const poistaHahmo = (roomIndex) => {
    hahmoOliot.delete(roomIndex);
    hahmoData.delete(roomIndex);
  };

  const makeClient = ({ roomIndex, userId, nimi, x, y, d = 0, figure = 'hd-180-1.ch-210-66', gender = 'M' }) => {
    const omaHahmo = hahmoOliot.get(roomIndex) || asetaHahmo({ roomIndex, userId, nimi, x, y, d, figure, gender });
    const chatLahetetyt = [];
    const handleMenneet = [];
    const ajastimet = new Map();
    const rafit = new Map();
    const avatutSocketit = [];
    const elementit = [];
    let seuraavaTimerId = 1;
    let seuraavaRafId = 1;

    const alkuperainenHandle = function (...viestit) {
      for (const v of viestit) handleMenneet.push(v);
    };
    const yhteys = {
      _cryptoState: {},
      handleMessages: alkuperainenHandle,
      send(p) { lahetetytPaketit.push(p); return true; },
    };

    const session = {
      ownRoomIndex: roomIndex,
      userDataManager: {
        getUserDataByIndex: (idx) => hahmoData.get(idx) || null,
        getRoomUserListSnapshot: () => [...hahmoData.values()],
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

    const clientListeners = new Map();
    const clientEvents = {
      addEventListener(type, fn) {
        if (!clientListeners.has(type)) clientListeners.set(type, []);
        clientListeners.get(type).push(fn);
        tapahtumat.addEventListener(type, fn);
      },
      removeEventListener(type, fn) {
        const list = clientListeners.get(type);
        if (list) {
          const i = list.indexOf(fn);
          if (i >= 0) list.splice(i, 1);
        }
        tapahtumat.removeEventListener(type, fn);
      },
      dispatchEvent(ev) {
        dispatchedEvents.push(ev);
        const list = clientListeners.get(ev && ev.type);
        if (list) for (const fn of [...list]) fn(ev);
      },
    };

    const clientFigureKutsut = [];
    const clientAlkupFigure = function (rid, oid, fig, gen, sub, riding) {
      clientFigureKutsut.push({ rid, oid, fig, gen, sub, riding });
      paivitaAsu(rid, oid, fig, gen, sub, riding);
    };

    const clientAlkupTehoste = (rid, oid, tehoste) => {
      const o = hahmoOliot.get(oid);
      if (rid === peli.HUONE && o) o.model.setValue('figure_effect', tehoste);
    };

    const roomEngine = {
      activeRoomId: peli.HUONE,
      moveBlocked: false,
      events: clientEvents,
      _sessionDataManager: { _userId: userId, _name: nimi },
      _roomSessionManager: {
        getSession: (rid) => (rid === peli.HUONE ? session : null),
        conn: yhteys,
      },
      _roomObjectEventHandler: {
        setMouseEventId(cat, type, eventId) {
          mouseEventsBlocked.push({ roomIndex, cat, type, eventId });
        },
      },
      updateRoomObjectUserFigure: clientAlkupFigure,
      updateRoomObjectUserEffect: clientAlkupTehoste,
      getRoomObject: (rid, id, cat) => {
        if (rid !== peli.HUONE) return null;
        if (cat === 10) return furnit.get(id) || null;
        if (cat === 100) return hahmoOliot.get(id) || null;
        return null;
      },
      getRoomObjects: (rid, cat) => {
        if (rid !== peli.HUONE) return [];
        if (cat === 10) return [...furnit.values()];
        if (cat === 100) return [...hahmoOliot.values()];
        return [];
      },
      getRoomInstanceRenderingCanvas: () => null,
      getRoomInstanceGeometry: () => null,
      getRoomInstanceRenderingCanvasOffset: () => null,
      setRoomInstanceRenderingCanvasOffset: () => false,
    };

    const makeEl = (tag) => {
      const listeners = new Map();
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
          if (!listeners.has(t)) listeners.set(t, []);
          listeners.get(t).push(fn);
        },
        removeEventListener(t, fn) {
          const list = listeners.get(t);
          if (!list) return;
          const i = list.indexOf(fn);
          if (i >= 0) list.splice(i, 1);
        },
        listenerCount(t) { return (listeners.get(t) || []).length; },
        dispatch(t, ev = { preventDefault() {}, stopPropagation() {} }) {
          for (const fn of [...(listeners.get(t) || [])]) fn(ev);
        },
        appendChild(child) {
          child.parentNode = el;
          el.children.push(child);
          elementit.push(child);
          return child;
        },
        removeChild(child) {
          const i = el.children.indexOf(child);
          if (i >= 0) el.children.splice(i, 1);
          child.parentNode = null;
          return child;
        },
        remove() {
          if (el.parentNode) el.parentNode.removeChild(el);
        },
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
        avatutSocketit.push(this);
        if (ydin) {
          this._ydinYhteys = ydin.yhdista((data) => {
            if (this.closed || this.readyState !== 1) return;
            if (typeof this.onmessage === 'function') {
              this.onmessage({ data });
            }
          });
        }
      }
      open() {
        if (this.closed) return;
        this.readyState = 1;
        if (typeof this.onopen === 'function') this.onopen();
      }
      send(data) {
        if (this.readyState !== 1 || this.closed) return;
        if (this._ydinYhteys) this._ydinYhteys.vastaanota(String(data));
      }
      drop() {
        if (this.closed) return;
        this.closed = true;
        this.readyState = 3;
        if (this._ydinYhteys) this._ydinYhteys.sulje();
        if (typeof this.onclose === 'function') this.onclose();
      }
      close() { this.drop(); }
    }

    const windowObj = {
      NitroDevTools: { roomEngine },
      S1369_PALVELIMET: ['wss://testi.local/squid/1369/ws'],
      matchMedia: () => ({ matches: false }),
    };

    const dateObj = Object.create(Date);
    dateObj.now = () => kello.now();

    const sandbox = {
      window: windowObj,
      document,
      kupla: { roomId: () => peli.HUONE },
      roomEngine,
      WebSocket: FakeWebSocket,
      Date: dateObj,
      Math, Number, String, Boolean, Set, Map, Array, Object, JSON, console,
      setTimeout: (fn, ms) => {
        const id = seuraavaTimerId++;
        ajastimet.set(id, { kind: 'timeout', fn, ms, runAt: kello.now() + ms });
        return id;
      },
      clearTimeout: (id) => { ajastimet.delete(id); },
      setInterval: (fn, ms) => {
        const id = seuraavaTimerId++;
        ajastimet.set(id, { kind: 'interval', fn, ms, runAt: kello.now() + ms });
        return id;
      },
      clearInterval: (id) => { ajastimet.delete(id); },
      requestAnimationFrame: (fn) => {
        const id = seuraavaRafId++;
        rafit.set(id, fn);
        return id;
      },
      cancelAnimationFrame: (id) => { rafit.delete(id); },
    };

    const cleanup = vm.runInNewContext(`(function(kupla){\n${PELI_KOODI}\n})(kupla)`, sandbox, { filename: 'huoneet/1369-peli.js' });

    const ajaIntervalit = () => {
      for (const t of [...ajastimet.values()]) {
        if (t.kind === 'interval') t.fn();
      }
    };
    const klikkaaHahmoa = (targetRoomIndex, eventId = 42) => {
      let stopped = false;
      clientEvents.dispatchEvent({
        type: 'ROE_MOUSE_CLICK',
        objectId: targetRoomIndex,
        category: 100,
        eventId,
        stopPropagation() { stopped = true; },
        preventDefault() {},
      });
      return { stopped };
    };
    const haeViestirivi = () => body.children.find((el) => el.getAttribute('data-squid1369') === 'viestirivi') || null;
    const haeKoppiUi = () => body.children.find((el) => el.getAttribute('data-squid1369') === 'pukukoppi') || null;
    const haeKuuntelijaMaara = (type) => (clientListeners.get(type) || []).length;

    return {
      window: windowObj,
      roomEngine,
      yhteys,
      alkuperainenHandle,
      clientAlkupFigure,
      clientFigureKutsut,
      omaHahmo,
      chatLahetetyt,
      handleMenneet,
      avatutSocketit,
      body,
      ajaIntervalit,
      klikkaaHahmoa,
      haeViestirivi,
      haeKoppiUi,
      haeKuuntelijaMaara,
      cleanup,
      ajastimet,
    };
  };

  return {
    hahmoData,
    hahmoOliot,
    figureKutsut,
    dispatchedEvents,
    mouseEventsBlocked,
    lahetetytPaketit,
    asetaHahmo,
    poistaHahmo,
    makeClient,
  };
}

// --- 1. Palvelimen alueet uuden pohjan mukaan ---
test('palvelin: uuden pohjan käveltävät ruudut ovat lounge tai parveke, vanhat alueet säilyvät', () => {
  // Takamuurin taso [0,0,37,1] ja vasemman muurin taso [0,0,1,58]
  for (let x = 0; x < 37; x++) assert.equal(paikanAlue(x, 0), 'parveke', `takamuuri (${x},0)`);
  for (let y = 0; y < 58; y++) assert.equal(paikanAlue(0, y), 'parveke', `vasen muuri (0,${y})`);

  // Portaat y=1 x=37..45, tasanne x=34..36 y=1, käytävä 46,1..46,4
  for (let x = 34; x <= 46; x++) assert.equal(paikanAlue(x, 1), 'lounge', `tasanne/portaat (${x},1)`);
  for (let y = 1; y <= 4; y++) assert.equal(paikanAlue(46, y), 'lounge', `käytävä (46,${y})`);

  // Pukukopit, tulopaikka, paluulaatta
  assert.equal(paikanAlue(48, 4), 'lounge');
  assert.equal(paikanAlue(49, 4), 'lounge');
  assert.equal(paikanAlue(46, 7), 'lounge');
  assert.equal(paikanAlue(49, 11), 'lounge');
  assert.equal(paikanAlue(50, 12), 'lounge');

  // Kenttä-, lähtö-, maali- ja odotusruudut (31x52)
  for (let x = 5; x <= 35; x++) {
    for (let y = 8; y <= 9; y++) assert.equal(paikanAlue(x, y), 'maali', `maali (${x},${y})`);
    for (let y = 10; y <= 51; y++) assert.equal(paikanAlue(x, y), 'kentta', `kentta (${x},${y})`);
    for (let y = 53; y <= 54; y++) assert.equal(paikanAlue(x, y), 'lahto', `lahto (${x},${y})`);
    assert.equal(paikanAlue(x, 54), 'lahto', `lahto/pudotus (${x},54)`);
  }

  // Jos PARAS_POHJA on annettu, tarkistetaan jokainen sen uusi käveltävä ruutu (x>=36 tai y<=1 lounge/muuri-alueella)
  if (process.env.PARAS_POHJA) {
    const pohja = JSON.parse(fs.readFileSync(process.env.PARAS_POHJA, 'utf8'));
    const rows = pohja.kartta.rows;
    for (let y = 0; y < rows.length; y++) {
      for (let x = 0; x < rows[y].length; x++) {
        if (rows[y][x] !== '0') continue;
        const onUusi = (y === 0 && x <= 36) || (x === 0 && y <= 57) || (y === 1 && x >= 34) || (y >= 2 && x >= 36);
        if (!onUusi) continue;
        const alue = paikanAlue(x, y);
        assert.ok(alue === 'lounge' || alue === 'parveke', `uusi käveltävä (${x},${y}) oli '${alue}'`);
      }
    }
  }
});

// --- 2. ON_LOUNGE ja piilokomennot ---
test('ON_LOUNGE on true ja maali -> lounge-komento lähtee, kaiut niellään', () => {
  assert.equal(peli.ON_LOUNGE, true);
  assert.equal(peli.onkoOmaPiiloKaiku({ message: 'squid-lounge', roomIndex: 1 }, 1), true);
  assert.equal(peli.onkoOmaPiiloKaiku({ message: 'squid-paluu', roomIndex: 1 }, 1), true);
  assert.equal(peli.onkoOmaPiiloKaiku({ message: 'squid-43', roomIndex: 1 }, 1), true);
  assert.equal(peli.onkoOmaPiiloKaiku({ message: 'squid-lounge', roomIndex: 2 }, 1), false);
});

// --- 3. Koko voittajan polku oikealla palvelinytimellä ---
test('voittajan polku: maali -> lounge -> pukukoppi -> portaat -> muuri -> oikea laukaus -> paluulaatta', () => {
  const kello = luoKello(10000);
  const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });
  const ymp = luoHuoneYmp({ ydin, kello });

  const c1 = ymp.makeClient({ roomIndex: 1, userId: 10, nimi: 'Voittaja', x: 10, y: 53, figure: 'hd-180-1.ch-100-1', gender: 'M' });
  const c2 = ymp.makeClient({ roomIndex: 2, userId: 11, nimi: 'Juoksija', x: 12, y: 53, figure: 'hd-180-1.ch-200-2', gender: 'F' });
  const c3 = ymp.makeClient({ roomIndex: 3, userId: 12, nimi: 'Paikallaan', x: 14, y: 53, figure: 'hd-180-1.ch-300-3', gender: 'M' });

  for (const c of [c1, c2, c3]) c.avatutSocketit[0].open();

  // Kierros käyntiin
  kello.advance(VAKIOT.LASKENTA_MS);
  ydin.tikki();

  // c1 ylittää maalin -> jää maaliin, sitten astuu seinän ovelle [6,6] -> squid-lounge lähtee
  c1.omaHahmo.move(10, 8);
  c1.ajaIntervalit();
  assert.equal(c1.chatLahetetyt.filter((m) => m.teksti === 'squid-lounge').length, 0);
  assert.equal(c1.haeViestirivi().textContent, 'Pääsit maaliin. Odota kierroksen loppua tai mene seinän ovesta.');

  c1.omaHahmo.move(28, 6);
  c1.ajaIntervalit();
  assert.equal(c1.chatLahetetyt.filter((m) => m.teksti === 'squid-lounge').length, 1);
  assert.equal(c1.chatLahetetyt.filter((m) => m.teksti === 'squid-lounge')[0].teksti, 'squid-lounge');

  // c1 saapuu tulopaikalle 46,7
  c1.omaHahmo.move(46, 7);
  c1.ajaIntervalit();

  // Ei-voittaja c2 käy pukukopilla (jos sinne pääsisi) -> ei valintaa eikä roolia
  c2.omaHahmo.move(48, 4);
  c2.ajaIntervalit();
  assert.equal(c2.haeKoppiUi(), null, 'ei-voittajalle ei näytetä pukukoppivalintaa');
  c2.omaHahmo.move(12, 30);
  c2.ajaIntervalit();

  // Voittaja c1 astuu koppiin 48,4 -> ei valikkoa, vaan asu ja rooli menevät heti päälle + ilmoitus
  c1.omaHahmo.move(48, 4);
  c1.ajaIntervalit();
  assert.equal(c1.haeKoppiUi(), null, 'pukukoppivalikkoa ei enää näytetä');
  assert.equal(ydin.tila().pelaajat.find((p) => p.nimi === 'Voittaja').vartija, true);
  assert.equal(c1.omaHahmo.model.getValue('figure'), VARTIJA_ASU);
  assert.ok(c1.haeViestirivi().textContent.includes('Astu koppiin uudelleen'));
  assert.equal(ymp.lahetetytPaketit.length, 0, 'asupakettia ei saa lähettää palvelimelle');

  // Kopissa seisominen (tai siirtyminen suoraan viereiseen koppiruutuun 48,4) ei vaihda edestakaisin
  c1.omaHahmo.move(48, 4);
  c1.ajaIntervalit();
  assert.equal(ydin.tila().pelaajat.find((p) => p.nimi === 'Voittaja').vartija, true, 'kopissa pysyminen ei riisu roolia');

  // Poistutaan kopista -> sitten uudelleen koppiin -> rooli ja asu pois
  c1.omaHahmo.move(49, 5);
  c1.ajaIntervalit();
  assert.equal(ydin.tila().pelaajat.find((p) => p.nimi === 'Voittaja').vartija, true);
  c1.omaHahmo.move(48, 4);
  c1.ajaIntervalit();
  assert.equal(ydin.tila().pelaajat.find((p) => p.nimi === 'Voittaja').vartija, false);
  assert.equal(c1.omaHahmo.model.getValue('figure'), 'hd-180-1.ch-100-1');
  assert.ok(c1.haeViestirivi().textContent.includes('poistettu'));

  // Poistutaan kopista -> takaisin koppiin -> asu ja rooli taas päälle jatkoa varten
  c1.omaHahmo.move(49, 5);
  c1.ajaIntervalit();
  c1.omaHahmo.move(48, 4);
  c1.ajaIntervalit();

  // Kaikki huoneessa näkevät vartijan asussa, eikä asupakettia lähetetä palvelimelle
  assert.equal(ydin.tila().pelaajat.find((p) => p.nimi === 'Voittaja').vartija, true);
  assert.equal(c1.omaHahmo.model.getValue('figure'), VARTIJA_ASU);
  assert.equal(ymp.lahetetytPaketit.length, 0, 'asupakettia ei saa lähettää palvelimelle');

  // Kävely käytävää, portaita ja tasannetta pitkin muurin taakse säilyttää roolin
  const reitti = [
    [46, 4], [46, 3], [46, 2], [46, 1],
    [45, 1], [42, 1], [39, 1], [37, 1],
    [36, 1], [35, 1], [34, 1],
    [34, 0], [15, 0], [5, 0], [0, 0], [0, 12],
  ];
  for (const [rx, ry] of reitti) {
    c1.omaHahmo.move(rx, ry);
    c1.ajaIntervalit();
    assert.equal(ydin.tila().pelaajat.find((p) => p.nimi === 'Voittaja').vartija, true, `rooli säilyy ruudussa (${rx},${ry})`);
  }

  // Hotelli päivittää vartijan asun roolin aikana kaikille clienteille -> pysyy vartija-asussa, uusi asu talteen
  for (const c of [c1, c2, c3]) {
    c.roomEngine.updateRoomObjectUserFigure(peli.HUONE, 1, 'hd-180-1.ch-999-9', 'M', null, false);
  }
  assert.equal(c1.omaHahmo.model.getValue('figure'), VARTIJA_ASU, 'vartija-asu ei vilahda pois hotellin päivityksessä');
  // Oma tehoste ei näy vartijan asun päällä, mutta se palaa oman asun mukana.
  c1.roomEngine.updateRoomObjectUserEffect(peli.HUONE, 1, 236, 0);
  assert.equal(c1.omaHahmo.model.getValue('figure_effect'), 0);

  // Punainen valo -> Juoksija (c2) liikkuu, Paikallaan (c3) ei
  kello.advance(VAKIOT.VIHREA_MIN_MS);
  ydin.tikki();
  assert.equal(ydin.tila().vaihe, 3);

  // Klikkaus ikkunan ulkopuolella ei lähetä ammu-viestiä
  c1.klikkaaHahmoa(2, 101);
  assert.equal(ydin.tila().vaihe, 3);

  kello.advance(VAKIOT.ARMO_MS);
  ydin.tikki();
  c2.omaHahmo.move(12, 29);
  c2.ajaIntervalit();

  kello.advance(VAKIOT.PUNAINEN_MIN_MS - VAKIOT.ARMO_MS);
  ydin.tikki();
  assert.equal(ydin.tila().vaihe, 1);
  assert.equal(ydin.tila().sniperIkkuna, true);

  // Tila-viesti ei paljasta liikkunutta
  const tilaStr = JSON.stringify(ydin.tila());
  assert.equal(tilaStr.includes('merkitty'), false);
  assert.equal(tilaStr.includes('ohi'), false);
  assert.equal(tilaStr.includes('teko'), false);
  assert.equal(tilaStr.includes('ammuttu'), false);
  assert.equal(tilaStr.includes('pendingSiirry'), false);

  // Oma ruutu näyttää ohjeen ja jäljellä olevat sekunnit
  c1.ajaIntervalit();
  assert.match(c1.haeViestirivi().textContent, /(Klikkaa hävinnyttä|avaa kiikarin).*\d+\s*s/);

  // Oikea klikkaus ampuu c2:n, ei kävelytä omaa hahmoa eikä avaa infotaulua
  const blockEnnen = ymp.mouseEventsBlocked.length;
  const deselectEnnen = ymp.dispatchedEvents.filter((ev) => ev.type === 'REOE_DESELECTED').length;
  c1.klikkaaHahmoa(2, 202);
  assert.ok(ymp.mouseEventsBlocked.length > blockEnnen, 'kävely klikkauksesta estettiin');
  assert.ok(ymp.dispatchedEvents.filter((ev) => ev.type === 'REOE_DESELECTED').length > deselectEnnen, 'infotaulu suljettiin');
  kello.advance(100); // muut näkevät kaatumisen vasta uusinnan tahdissa
  ydin.tikki();
  assert.equal(c2.chatLahetetyt.at(-1).teksti, 'squid-kaadu', 'ammuttu jää makaamaan ja lukitaan');
  // Nukke tuijottaa hetken laukauksen jälkeen ennen kuin kääntyy pois.
  kello.advance(2500);
  ydin.tikki();
  for (let i = 0; i < 300 && ydin.tila().vaihe === 1; i++) { kello.advance(100); ydin.tikki(); }
  assert.equal(ydin.tila().vaihe, 2, 'peli palasi vihreälle');

  // Roolista luopuminen koppiin astumalla palauttaa hotellin päivittämän uuden asun
  c1.omaHahmo.move(48, 4);
  c1.ajaIntervalit();
  assert.equal(ydin.tila().pelaajat.find((p) => p.nimi === 'Voittaja').vartija, false);
  assert.equal(c1.omaHahmo.model.getValue('figure'), 'hd-180-1.ch-999-9', 'päivitetty alkuperäinen asu palautui');

  // Oikea koppi 49,4: pelaajan verkkarit takaisin päälle, uudelleen astuminen palauttaa oman asun
  const VERKKARIASU = peli.teeVerkkariAsu('hd-180-1.ch-999-9', 'M');
  assert.equal(VERKKARIASU, `hd-180-1.${peli.VERKKARIT.M}`, 'pää säilyy omana');
  c1.omaHahmo.move(49, 5);
  c1.ajaIntervalit();
  c1.omaHahmo.move(49, 4);
  c1.ajaIntervalit();
  assert.equal(ydin.tila().pelaajat.find((p) => p.nimi === 'Voittaja').verkkarit, true);
  assert.equal(ydin.tila().pelaajat.find((p) => p.nimi === 'Voittaja').vartija, false);
  assert.equal(c1.omaHahmo.model.getValue('figure'), VERKKARIASU);
  // Suoraan kopista toiseen: vasen koppi antaa vartijan, oikea takaisin verkkarit
  c1.omaHahmo.move(48, 4);
  c1.ajaIntervalit();
  assert.equal(ydin.tila().pelaajat.find((p) => p.nimi === 'Voittaja').vartija, true, 'viereinen koppi vaihtaa vartijaksi');
  // Vartijan kopista lähtevä kulkee toisen kopin läpi: rooli säilyy
  c1.omaHahmo.model.setValue('figure_posture', 'mv');
  c1.omaHahmo.move(49, 4);
  c1.ajaIntervalit();
  assert.equal(ydin.tila().pelaajat.find((p) => p.nimi === 'Voittaja').vartija, true, 'kopin läpi kävely ei riisu vartijaa');
  c1.omaHahmo.move(48, 4);
  c1.ajaIntervalit();
  c1.omaHahmo.model.setValue('figure_posture', 'std');
  c1.ajaIntervalit();
  assert.equal(ydin.tila().pelaajat.find((p) => p.nimi === 'Voittaja').verkkarit, false);
  c1.omaHahmo.move(49, 4);
  c1.ajaIntervalit();
  assert.equal(c1.omaHahmo.model.getValue('figure'), VERKKARIASU);
  c1.omaHahmo.move(49, 5);
  c1.ajaIntervalit();
  c1.omaHahmo.move(49, 4);
  c1.ajaIntervalit();
  assert.equal(c1.omaHahmo.model.getValue('figure'), 'hd-180-1.ch-100-1', 'oma asu takaisin (istunnon tiedoista)');
  // Kentällä oleva pelaaja piirretään verkkareissa, asupaketteja ei lähetetä
  assert.ok(String(c3.omaHahmo.model.getValue('figure')).endsWith(peli.VERKKARIT.M), 'kentällä verkkarit');
  assert.ok(!/(^|.)(ha|he)-/.test(String(c3.omaHahmo.model.getValue('figure'))), 'verkkareissa ei hattua');
  assert.equal(ymp.lahetetytPaketit.length, 0, 'asupakettia ei saa lähettää palvelimelle');

  // Paluulaatta (49,11) lähettää squid-paluu
  c1.omaHahmo.move(49, 11);
  c1.ajaIntervalit();
  assert.equal(c1.chatLahetetyt.at(-1).teksti, 'squid-paluu');

  // Siivous
  for (const c of [c1, c2, c3]) c.cleanup();
});

// --- 4. Väärä klikkaus vie roolin ja siirtää loungeen ---
test('sniperi: väärä klikkaus vie roolin, näyttää viestin, siirtää loungeen ja palauttaa asun', () => {
  const kello = luoKello(10000);
  const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });
  const ymp = luoHuoneYmp({ ydin, kello });

  const c1 = ymp.makeClient({ roomIndex: 1, userId: 10, nimi: 'Vartija', x: 10, y: 53, figure: 'hd-180-1.ch-111-1' });
  const c2 = ymp.makeClient({ roomIndex: 2, userId: 11, nimi: 'Liikkuja', x: 12, y: 53 });
  const c3 = ymp.makeClient({ roomIndex: 3, userId: 12, nimi: 'Syyton', x: 14, y: 53 });
  for (const c of [c1, c2, c3]) c.avatutSocketit[0].open();

  kello.advance(VAKIOT.LASKENTA_MS);
  ydin.tikki();
  c1.omaHahmo.move(10, 8);
  c1.ajaIntervalit();
  c1.omaHahmo.move(48, 4);
  c1.ajaIntervalit();
  c1.omaHahmo.move(10, 0);
  c1.ajaIntervalit();

  assert.equal(c1.omaHahmo.model.getValue('figure'), VARTIJA_ASU);

  // Punainen valo -> armon jälkeen c2 liikkuu, c3 ei
  kello.advance(VAKIOT.VIHREA_MIN_MS);
  ydin.tikki();
  assert.equal(ydin.tila().vaihe, 3);
  kello.advance(VAKIOT.ARMO_MS);
  ydin.tikki();
  c2.omaHahmo.move(12, 51);
  c2.ajaIntervalit();
  kello.advance(VAKIOT.PUNAINEN_MIN_MS - VAKIOT.ARMO_MS);
  ydin.tikki();
  assert.equal(ydin.tila().vaihe, 1);
  assert.equal(ydin.tila().sniperIkkuna, true);

  const chatEnnen = c1.chatLahetetyt.length;
  // Klikataan syytöntä c3
  c1.klikkaaHahmoa(3, 303);

  assert.equal(ydin.tila().pelaajat.find((p) => p.nimi === 'Vartija').vartija, false);
  assert.equal(c1.haeViestirivi().textContent, 'Väärä kohde, menetit vartijan paikan');
  assert.equal(c1.chatLahetetyt.length, chatEnnen + 1);
  assert.equal(c1.chatLahetetyt.at(-1).teksti, 'squid-lounge');
  assert.equal(c1.omaHahmo.model.getValue('figure'), 'hd-180-1.ch-111-1', 'asu palautui');

  for (const c of [c1, c2, c3]) c.cleanup();
});

// --- 5. Asun palautus lähdössä ja pois() siivouksessa ---
test('asu palautuu pelaajan lähtiessä ja pois() poistaa kuuntelijat, elementit ja palauttaa asun', () => {
  const kello = luoKello(10000);
  const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });
  const ymp = luoHuoneYmp({ ydin, kello });

  const c1 = ymp.makeClient({ roomIndex: 1, userId: 10, nimi: 'Vartija', x: 10, y: 53, figure: 'hd-180-1.ch-777-7' });
  const c2 = ymp.makeClient({ roomIndex: 2, userId: 11, nimi: 'Katsoja', x: 12, y: 53, figure: 'hd-180-1.ch-888-8' });
  c1.avatutSocketit[0].open();
  c2.avatutSocketit[0].open();

  kello.advance(VAKIOT.LASKENTA_MS);
  ydin.tikki();
  c1.omaHahmo.move(10, 8);
  c1.ajaIntervalit();
  c1.omaHahmo.move(48, 4);
  c1.ajaIntervalit();

  assert.equal(c1.omaHahmo.model.getValue('figure'), VARTIJA_ASU);
  assert.equal(c1.haeKuuntelijaMaara('ROE_MOUSE_CLICK'), 1);

  c1.roomEngine.updateRoomObjectUserEffect(peli.HUONE, 1, 236, 0);
  assert.equal(c1.omaHahmo.model.getValue('figure_effect'), 0, 'tehoste piilossa puvun päällä');

  // c2 purkaa skriptin -> kuuntelijat ja elementit poistuvat, updateRoomObjectUserFigure palautuu, asu palautuu
  c2.window.squid1369Peli.pois();
  assert.equal(c2.haeKuuntelijaMaara('ROE_MOUSE_CLICK'), 0);
  assert.equal(c2.roomEngine.updateRoomObjectUserFigure, c2.clientAlkupFigure);
  assert.equal(c2.haeViestirivi(), null);
  assert.equal(c2.haeKoppiUi(), null);
  assert.equal(c1.omaHahmo.model.getValue('figure'), 'hd-180-1.ch-777-7', 'pois() palautti vartijan asun');

  // c1 lähtee (drop) -> c1 pois() siivoaa kaiken
  c1.window.squid1369Peli.pois();
  assert.equal(c1.omaHahmo.model.getValue('figure_effect'), 236, 'oma tehoste palautui');
  assert.equal(c1.haeKuuntelijaMaara('ROE_MOUSE_CLICK'), 0);
  assert.equal(c1.haeKoppiUi(), null);
  assert.equal(c1.ajastimet.size, 0);
});
