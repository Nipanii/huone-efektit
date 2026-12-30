'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const peli = require('../huoneet/1369-peli.js');

const PELI_KOODI = fs.readFileSync(path.join(__dirname, '..', 'huoneet', '1369-peli.js'), 'utf8');
const LATAKKO_KOODI = fs.readFileSync(path.join(__dirname, '..', 'huoneet', '1369.js'), 'utf8');

function luoDeterministinenRnd(arvot) {
  let i = 0;
  return () => {
    const v = arvot[i % arvot.length];
    i++;
    return v;
  };
}

function luoSelainYmparisto({ userId, pelaajat = [], kelloTila = 30, nukkeTila = 0, koodi = PELI_KOODI, mobiili, kangas = null, geo = null, moveBlocked = false, areaSelectionManager = null, localStorage = null, AudioContext = null, Audio = null, console: cons = null, alkuSniperit = null }) {
  const lahetetyt = [];
  const offsetKutsut = [];
  const alkuperainenHandle = function () {};
  const yhteys = {
    _cryptoState: {},
    handleMessages: alkuperainenHandle,
    sendRawPacket(header, body, tag) {
      lahetetyt.push({ header, body, tag });
    },
  };

  const lista = pelaajat.slice();
  const userDataMap = new Map();
  for (const p of lista) userDataMap.set(p.id, { name: p.name, webID: p.webID || p.id });

  const omaP = lista.find((p) => Number(p.webID || p.id) === Number(userId));
  const session = {
    ownRoomIndex: omaP ? omaP.id : (lista.length ? lista[0].id : 0),
    userDataManager: {
      getUserDataByIndex: (idx) => userDataMap.get(idx) || null,
    },
  };

  const furnit = new Map();
  furnit.set(peli.KELLO_ID, {
    id: peli.KELLO_ID,
    model: { getValue: (k) => (k === 'furniture_type_id' ? 3645 : '') },
    getLocation: () => ({ x: 6, y: 5, z: 0 }),
    getState: () => kelloTila,
  });
  furnit.set(peli.NUKKE_ID, {
    id: peli.NUKKE_ID,
    model: { getValue: () => '' },
    getLocation: () => ({ x: 13, y: 5, z: 0 }),
    getState: () => nukkeTila,
  });

  const sniperit = new Map(peli.SNIPERIT.map((id) => [id, alkuSniperit && alkuSniperit.has(id) ? alkuSniperit.get(id) : peli.SNIPERI_LEPO]));
  for (const id of peli.SNIPERIT) furnit.set(id, { id, getState: () => sniperit.get(id) });

  const roomEngine = {
    activeRoomId: peli.HUONE,
    moveBlocked,
    areaSelectionManager,
    _sessionDataManager: { _userId: userId },
    _roomSessionManager: {
      getSession: (roomId) => (roomId === peli.HUONE ? session : null),
      conn: yhteys,
    },
    getRoomObject: (roomId, id, cat) => {
      if (roomId !== peli.HUONE) return null;
      if (cat === 10) return furnit.get(id) || null;
      if (cat === 100) return lista.find((p) => p.id === id) || null;
      return null;
    },
    getRoomObjects: (roomId, cat) => {
      if (roomId !== peli.HUONE) return [];
      if (cat === 10) return [...furnit.values()];
      if (cat === 100) return lista;
      return [];
    },
    getRoomInstanceRenderingCanvas: (roomId, canvasId) => (roomId === peli.HUONE && canvasId === 1 ? kangas : null),
    getRoomInstanceGeometry: (roomId, canvasId) => (roomId === peli.HUONE && canvasId === 1 ? geo : null),
    getRoomInstanceRenderingCanvasOffset: (roomId, canvasId) => (
      roomId === peli.HUONE && canvasId === 1 && kangas
        ? { x: kangas.screenOffsetX, y: kangas.screenOffsetY }
        : null
    ),
    setRoomInstanceRenderingCanvasOffset: (roomId, canvasId, pt) => {
      if (roomId !== peli.HUONE || canvasId !== 1 || !kangas || !pt) return false;
      const x = Math.trunc(pt.x);
      const y = Math.trunc(pt.y);
      offsetKutsut.push({ roomId, canvasId, x, y });
      kangas.screenOffsetX = x;
      kangas.screenOffsetY = y;
      return true;
    },
  };

  const luoElementti = (tag = 'div') => {
    const attrs = {};
    const listeners = {};
    const el = {
      tagName: String(tag).toUpperCase(),
      className: '',
      type: '',
      title: '',
      textContent: '',
      style: { cssText: '', display: 'none' },
      parentNode: null,
      children: [],
      attributes: attrs,
      listeners,
      setAttribute(k, v) { attrs[k] = String(v); },
      getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
      addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); },
      removeEventListener(t, fn) {
        if (!listeners[t]) return;
        const i = listeners[t].indexOf(fn);
        if (i >= 0) listeners[t].splice(i, 1);
      },
      appendChild(child) {
        child.parentNode = el;
        el.children.push(child);
      },
      removeChild(child) {
        child.parentNode = null;
        const i = el.children.indexOf(child);
        if (i >= 0) el.children.splice(i, 1);
      },
      remove() {
        if (el.parentNode) el.parentNode.removeChild(el);
      },
    };
    return el;
  };

  const body = luoElementti('body');

  const win = { NitroDevTools: { roomEngine } };
  if (localStorage) win.localStorage = localStorage;
  if (AudioContext) win.AudioContext = AudioContext;
  if (Audio) win.Audio = Audio;
  if (typeof mobiili === 'boolean') {
    win.matchMedia = (q) => ({ matches: q === '(max-width: 768px)' ? mobiili : false, media: q });
  }
  const kaynnista = () => fn(win, doc, kupla, fakeSetInterval, fakeClearInterval, fakeSetTimeout, fakeClearTimeout, fakeRaf, fakeCaf, cons || globalThis.console);
  const doc = { body, createElement: luoElementti };
  const kupla = { roomId: () => peli.HUONE };

  const ajastimet = new Map();
  const rafit = new Map();
  let seuraavaId = 1;
  let seuraavaRafId = 1;
  const fakeRaf = (cb) => {
    const id = seuraavaRafId++;
    rafit.set(id, cb);
    return id;
  };
  const fakeCaf = (id) => { rafit.delete(id); };
  const fakeSetInterval = (fn) => {
    const id = seuraavaId++;
    ajastimet.set(id, fn);
    return id;
  };
  const fakeClearInterval = (id) => { ajastimet.delete(id); };
  const fakeSetTimeout = (fn) => {
    const id = seuraavaId++;
    ajastimet.set(id, () => { ajastimet.delete(id); fn(); });
    return id;
  };
  const fakeClearTimeout = (id) => { ajastimet.delete(id); };

  const fn = new Function(
    'window',
    'document',
    'kupla',
    'setInterval',
    'clearInterval',
    'setTimeout',
    'clearTimeout',
    'requestAnimationFrame',
    'cancelAnimationFrame',
    'console',
    koodi
  );
  const pois = kaynnista();

  return {
    roomEngine,
    win,
    body,
    yhteys,
    alkuperainenHandle,
    lahetetyt,
    offsetKutsut,
    pois,
    kaynnista,
    sniperit,
    tikki: () => { for (const f of [...ajastimet.values()]) f(); },
    raf: () => {
      const listaRaf = [...rafit.entries()];
      rafit.clear();
      for (const [, cb] of listaRaf) cb(0);
    },
    rafit,
    asetaNukke: (t) => { nukkeTila = t; },
    asetaKello: (t) => { kelloTila = t; },
    lisaaPelaaja: (p) => {
      if (!lista.some((x) => x.id === p.id)) lista.push(p);
      userDataMap.set(p.id, { name: p.name, webID: p.webID || p.id });
    },
    poistaPelaaja: (id) => {
      const i = lista.findIndex((x) => x.id === id);
      if (i >= 0) lista.splice(i, 1);
      userDataMap.delete(id);
    },
    ajastimet,
  };
}

// §5.2 & §5.3: Kolme merkittyä ammutaan erikseen järjestyksessä; sniperit palaavat tilaan 6
test('§5.2 & §5.3: kolme merkittyä ammutaan yksi kerrallaan eri snipereillä, X ennen Y:tä', async () => {
  const tapahtumat = [];
  const paikalla = new Set([10, 11, 12]);
  const res = await peli.ajaAmpumajono(
    [
      { roomIndex: 10, tekoAlku: 0, tekoNyt: 1 },
      { roomIndex: 11, tekoAlku: 0, tekoNyt: 1 },
      { roomIndex: 12, tekoAlku: 0, tekoNyt: 1 },
    ],
    {
      sniperit: peli.SNIPERIT,
      rnd: luoDeterministinenRnd([0.0, 0.25, 0.5, 0.75]),
      odota: async (ms) => { tapahtumat.push({ t: 'odota', ms }); },
      asetaSniperi: (sid, tila) => { tapahtumat.push({ t: 'sniper', sid, tila }); },
      pudotusX: (idx) => (idx === 11 ? null : idx - 4),
      siirraPelaajaX: (idx, x) => { tapahtumat.push({ t: 'x', idx, x }); },
      siirraPelaajaY: (idx, y) => { tapahtumat.push({ t: 'y', idx, y }); },
      onPaikalla: (idx) => paikalla.has(idx),
    }
  );

  assert.equal(res.ammutut, 3);
  assert.equal(res.ohitetut, 0);

  // Sniperit aktivoituvat yksitellen ja palautuvat tilaan 6 ennen seuraavaa pelaajaa
  let aktiiviset = new Set();
  const ampujat = [];
  for (const ev of tapahtumat) {
    if (ev.t === 'sniper' && ev.tila === peli.SNIPERI_AMP) {
      assert.equal(aktiiviset.size, 0, 'vain yksi pelaaja ammutaan kerrallaan');
      aktiiviset.add(ev.sid);
      ampujat.push(ev.sid);
    } else if (ev.t === 'sniper' && ev.tila === peli.SNIPERI_LEPO) {
      aktiiviset.delete(ev.sid);
    } else if (ev.t === 'x') {
      assert.ok(ev.x >= peli.PUDOTUS_X_MIN && ev.x <= peli.PUDOTUS_X_MAX);
    } else if (ev.t === 'y') {
      assert.equal(ev.y, peli.PUDOTUS_RIVI);
    }
  }
  assert.equal(aktiiviset.size, 0, 'kaikki sniperit palaavat tilaan 6');
  assert.equal(ampujat.length, 3);
  assert.notEqual(ampujat[0], ampujat[1], 'eri sniperi kuin edellinen');
  assert.notEqual(ampujat[1], ampujat[2], 'eri sniperi kuin edellinen');

  // Tarkista että X tulee ennen Y:tä jokaiselle pelaajalle
  const siirrot = tapahtumat.filter((ev) => ev.t === 'x' || ev.t === 'y');
  assert.deepEqual(siirrot.map((s) => `${s.t}:${s.idx}`), ['x:10', 'y:10', 'y:11', 'x:12', 'y:12']);
});

test('pudotussarake: oma, jos vapaa, muuten lähin vapaa', () => {
  assert.equal(peli.valitsePudotusX(12, new Set()), 12);
  assert.equal(peli.valitsePudotusX(12, new Set([12])), 13);
  assert.equal(peli.valitsePudotusX(12, new Set([12, 13])), 11);
  assert.equal(peli.valitsePudotusX(23, new Set([23])), 22);
  assert.equal(peli.valitsePudotusX(4, new Set()), 5);
});

// §5.6: Paikallaan seisova säilyy
test('§5.6: puhe, pään kääntyminen ja tyhjä ampumajono eivät laukaise toimintoa', async () => {
  const muisti = peli.luoEleMuisti();
  assert.deepEqual(peli.tulkkaaEle({ roomIndex: 5, message: 'hei' }, muisti), []);
  assert.deepEqual(
    peli.tulkkaaEle({ statuses: [{ id: 5, headDirection: 90, direction: 0, actions: [] }] }, muisti),
    []
  );
  assert.deepEqual(
    peli.tulkkaaEle({ statuses: [{ id: 5, headDirection: 180, direction: 0, actions: [] }] }, muisti),
    []
  );

  let kutsut = 0;
  const res = await peli.ajaAmpumajono([], {
    asetaSniperi: () => { kutsut++; },
    siirraPelaajaX: () => { kutsut++; },
    siirraPelaajaY: () => { kutsut++; },
    onPaikalla: () => true,
  });
  assert.equal(res.ammutut, 0);
  assert.equal(kutsut, 0);
});

// §5.7: Poistuva pelaaja kesken tähtäyksen ei jumita jonoa
test('§5.7: kesken tähtäyksen poistuva pelaaja ohitetaan ja sniperi palaa tilaan 6', async () => {
  const paikalla = new Set([20, 21]);
  const sniperTilat = [];
  const siirrot = [];

  const res = await peli.ajaAmpumajono(
    [
      { roomIndex: 20, tekoAlku: 0, tekoNyt: 1 },
      { roomIndex: 21, tekoAlku: 0, tekoNyt: 1 },
    ],
    {
      rnd: () => 0.1,
      odota: async () => {
        // Pelaaja 20 poistuu tähtäyksen aikana
        paikalla.delete(20);
      },
      asetaSniperi: (sid, tila) => { sniperTilat.push({ sid, tila }); },
      siirraPelaajaX: (idx, x) => { siirrot.push({ t: 'x', idx, x }); },
      siirraPelaajaY: (idx, y) => { siirrot.push({ t: 'y', idx, y }); },
      onPaikalla: (idx) => paikalla.has(idx),
    }
  );

  assert.equal(res.ohitetut, 1);
  assert.equal(res.ammutut, 1);
  assert.deepEqual(siirrot.map((s) => `${s.t}:${s.idx}`), ['y:21']);

  const loppu = new Map();
  for (const s of sniperTilat) loppu.set(s.sid, s.tila);
  for (const [, tila] of loppu) assert.equal(tila, peli.SNIPERI_LEPO);
});

// §5.8: Tavallinen rike 1 sniperi, iso rike 1 + 3 sniperiä, kaikki palaavat tilaan 6
test('§5.8: iso rike ($teko +4 tai tanssi) laukaisee 1+3 sniperiä ja kaikki palaavat tilaan 6', async () => {
  const aktiivisetMaarat = [];
  let nytAktiiviset = 0;

  const ajaYksi = async (kohde) => {
    const kerrat = [];
    await peli.ajaAmpumajono([kohde], {
      rnd: luoDeterministinenRnd([0.0, 0.2, 0.4, 0.6]),
      odota: async () => {},
      asetaSniperi: (_sid, tila) => {
        if (tila === peli.SNIPERI_AMP) {
          nytAktiiviset++;
          kerrat.push(nytAktiiviset);
        } else {
          nytAktiiviset--;
        }
      },
      siirraPelaajaX: () => {},
      siirraPelaajaY: () => {},
      onPaikalla: () => true,
    });
    assert.equal(nytAktiiviset, 0, 'kaikki sniperit palautuivat tilaan 6');
    aktiivisetMaarat.push(Math.max(...kerrat));
  };

  await ajaYksi({ roomIndex: 1, tekoAlku: 1, tekoNyt: 2, tanssii: false }); // tavallinen -> 1
  await ajaYksi({ roomIndex: 2, tekoAlku: 1, tekoNyt: 5, tanssii: false }); // +4 -> 4
  await ajaYksi({ roomIndex: 3, tekoAlku: 0, tekoNyt: 1, tanssii: true });  // tanssi -> 4

  assert.deepEqual(aktiivisetMaarat, [1, 4, 4]);
});

// §5.9: Kaikki 10 eletyyppiä tunnistetaan; ennen punaista alkanut tanssi ei laukea
test('§5.9: eleiden tulkinta kattaa kaikki speksatut eleet ja asennonmuutokset', () => {
  const muisti = peli.luoEleMuisti();

  assert.deepEqual(peli.tulkkaaEle({ unitId: 1, danceId: 1 }, muisti), [{ unitId: 1, ele: 'tanssi' }]);
  // Ennen punaista alkanut sama tanssi ei laukea uudelleen
  assert.deepEqual(peli.tulkkaaEle({ unitId: 1, danceId: 1 }, muisti), []);

  assert.deepEqual(peli.tulkkaaEle({ unitId: 2, expression: 1 }, muisti), [{ unitId: 2, ele: 'heilutus' }]);
  assert.deepEqual(peli.tulkkaaEle({ unitId: 2, expression: 2 }, muisti), [{ unitId: 2, ele: 'suukko' }]);
  assert.deepEqual(peli.tulkkaaEle({ unitId: 2, expression: 3 }, muisti), [{ unitId: 2, ele: 'nauru' }]);
  assert.deepEqual(peli.tulkkaaEle({ unitId: 2, expression: 7 }, muisti), [{ unitId: 2, ele: 'kunnioitus' }]);
  assert.deepEqual(peli.tulkkaaEle({ unitId: 2, expression: 67 }, muisti), [{ unitId: 2, ele: '67' }]);
  assert.deepEqual(peli.tulkkaaEle({ unitId: 2, expression: 5 }, muisti), []); // idle

  // Kyltti, istuminen, kyltti istuessa (ei muuta asentoa), nousu, makuu, nousu
  assert.deepEqual(
    peli.tulkkaaEle({ statuses: [{ id: 3, actions: [{ action: 'sign', value: '5' }] }] }, muisti),
    [{ unitId: 3, ele: 'kyltti' }]
  );
  assert.deepEqual(
    peli.tulkkaaEle({ statuses: [{ id: 3, actions: [{ action: 'sit', value: '0.5' }] }] }, muisti),
    [{ unitId: 3, ele: 'istuminen' }]
  );
  // Pysyy istumassa -> ei uutta elettä
  assert.deepEqual(
    peli.tulkkaaEle({ statuses: [{ id: 3, actions: [{ action: 'sit', value: '0.5' }] }] }, muisti),
    []
  );
  // Kyltti istuessa ei saa laukaista nousua
  assert.deepEqual(
    peli.tulkkaaEle({ statuses: [{ id: 3, actions: [{ action: 'sign', value: '1' }] }] }, muisti),
    [{ unitId: 3, ele: 'kyltti' }]
  );
  // Nousu
  assert.deepEqual(
    peli.tulkkaaEle({ statuses: [{ id: 3, actions: [] }] }, muisti),
    [{ unitId: 3, ele: 'nousu' }]
  );
  // Makuu ja nousu
  assert.deepEqual(
    peli.tulkkaaEle({ statuses: [{ id: 3, actions: [{ action: 'lay', value: '0.5' }] }] }, muisti),
    [{ unitId: 3, ele: 'makuu' }]
  );
  assert.deepEqual(
    peli.tulkkaaEle({ statuses: [{ id: 3, actions: [{ action: 'std', value: '' }] }] }, muisti),
    [{ unitId: 3, ele: 'nousu' }]
  );
});

const PELAAJAT = () => [
  { id: 1, type: 'user', name: 'A', webID: 282, getLocation: () => ({ x: 10, y: 20, z: 0 }) },
  { id: 2, type: 'user', name: 'B', webID: 900, getLocation: () => ({ x: 12, y: 20, z: 0 }) },
];
const kirjoitukset = (lista, muuttuja) => lista.filter((p) => p.header === 7016 && p.body[2] === muuttuja);
const vastaus = (type, objectId, arvot) => ({
  parser: { type, objectId, values: Object.entries(arvot).map(([id, value]) => ({ id, value })), wiredIds: [] },
});

test('vain ohjaajan client lähettää paketteja, ja pois() palauttaa sniperit ja nollaa ohjaimen', () => {
  const muu = luoSelainYmparisto({ userId: 282, pelaajat: PELAAJAT() });
  assert.equal(muu.lahetetyt.length, 0);
  assert.equal(muu.yhteys.handleMessages, muu.alkuperainenHandle);
  muu.pois();
  assert.equal(muu.lahetetyt.length, 0);

  const y = luoSelainYmparisto({ userId: peli.OHJAAJA_ID, pelaajat: PELAAJAT() });
  assert.equal(y.lahetetyt[0].header, 7099);
  y.sniperit.set(peli.SNIPERIT[2], peli.SNIPERI_AMP);
  y.sniperit.set(peli.SNIPERIT[5], peli.SNIPERI_AMP);
  y.tikki();
  y.lahetetyt.length = 0;
  const ennen = 0;
  y.pois();
  for (let i = 0; i < 5; i++) y.tikki();
  const loput = y.lahetetyt.slice(ennen);
  const lepo = kirjoitukset(loput, 'internal:0:@state').filter((p) => p.body[3] === peli.SNIPERI_LEPO);
  assert.deepEqual(lepo.map((p) => p.body[1]), [peli.SNIPERIT[2], peli.SNIPERIT[5]]);
  assert.deepEqual(kirjoitukset(loput, peli.VAR_OHJAIN).map((p) => p.body[3]), [0]);
  assert.equal(y.yhteys.handleMessages, y.alkuperainenHandle);
});

test('§5.11: toinen käynnistys lopettaa ensimmäisen, vain yksi ohjaaja jää', () => {
  const y = luoSelainYmparisto({ userId: peli.OHJAAJA_ID, pelaajat: PELAAJAT() });
  y.tikki();
  const ajastimia = y.ajastimet.size;
  const vanha = y.win.squid1369Peli;
  y.kaynnista();
  assert.notEqual(y.win.squid1369Peli, vanha);
  for (let i = 0; i < 3; i++) y.tikki();
  assert.equal(y.ajastimet.size, ajastimia);
  y.win.squid1369Peli.pois();
  assert.equal(y.yhteys.handleMessages, y.alkuperainenHandle, 'koukkuja ei jää päällekkäin');
  for (let i = 0; i < 3; i++) y.tikki();
  assert.equal(y.ajastimet.size, 0);
});

test('!lopeta: vain sallittu userId ja vain pelin aikana', () => {
  const y = luoSelainYmparisto({ userId: peli.OHJAAJA_ID, pelaajat: PELAAJAT() });
  const sano = (roomIndex) => {
    const ennen = y.lahetetyt.length;
    y.yhteys.handleMessages({ parser: { roomIndex, message: '!lopeta' } });
    for (let i = 0; i < 3; i++) y.tikki();
    return kirjoitukset(y.lahetetyt.slice(ennen), peli.VAR_AIKA).map((p) => p.body[3]);
  };
  assert.deepEqual(sano(1), [], 'vaihe tuntematon');
  y.yhteys.handleMessages(vastaus(-10, 0, { [peli.VAR_VAIHE]: 0 }));
  assert.deepEqual(sano(1), [], 'peli seis');
  y.yhteys.handleMessages(vastaus(-10, 0, { [peli.VAR_VAIHE]: 2 }));
  assert.deepEqual(sano(2), [], 'muu pelaaja');
  assert.deepEqual(sano(1), [peli.LOPETA_AIKA]);
  y.pois();
});

test('ele: vihreällä ja armon aikana ei mitään, punaisella $teko luetaan ensin ja kasvaa yhdellä', () => {
  const y = luoSelainYmparisto({ userId: peli.OHJAAJA_ID, pelaajat: PELAAJAT() });
  const tikki = () => { for (const f of [...y.ajastimet.values()]) f(); };
  const ele = { parser: { unitId: 2, expression: 1 } };
  const oikea = Date.now;
  let nyt = 1e6;
  Date.now = () => nyt;
  try {
    y.yhteys.handleMessages(vastaus(-10, 0, { [peli.VAR_VAIHE]: 2 }));
    y.yhteys.handleMessages(ele);
    y.asetaNukke(1);
    y.yhteys.handleMessages(vastaus(-10, 0, { [peli.VAR_VAIHE]: 3 }));
    tikki();
    nyt += 500;
    y.yhteys.handleMessages(ele);
    y.yhteys.handleMessages(vastaus(1, 2, { [peli.VAR_TEKO]: 5 }));
    assert.equal(kirjoitukset(y.lahetetyt, peli.VAR_TEKO).length, 0);
    nyt += 600;
    y.yhteys.handleMessages(ele);
    assert.equal(kirjoitukset(y.lahetetyt, peli.VAR_TEKO).length, 0, 'arvo luetaan ennen kirjoitusta');
    y.yhteys.handleMessages(vastaus(1, 2, { [peli.VAR_TEKO]: 7 }));
    for (let i = 0; i < 3; i++) tikki();
    assert.deepEqual(kirjoitukset(y.lahetetyt, peli.VAR_TEKO).map((p) => p.body), [[1, 2, peli.VAR_TEKO, 8, 0]]);
  } finally {
    Date.now = oikea;
    y.pois();
  }
});

test('vaihe 1: kysyy kaikilta, ampuu vain merkityn, iso rike punaisen alun arvosta', () => {
  const ajo = (tekoLopussa) => {
    const y = luoSelainYmparisto({ userId: peli.OHJAAJA_ID, pelaajat: PELAAJAT() });
    const tikki = () => { for (const f of [...y.ajastimet.values()]) f(); };
    y.yhteys.handleMessages(vastaus(-10, 0, { [peli.VAR_VAIHE]: 3 }));
    y.yhteys.handleMessages(vastaus(1, 2, { [peli.VAR_TEKO]: 10 }));
    y.yhteys.handleMessages(vastaus(-10, 0, { [peli.VAR_VAIHE]: 1 }));
    tikki();
    y.yhteys.handleMessages(vastaus(1, 1, { [peli.VAR_TEKO]: 3 }));
    y.yhteys.handleMessages(vastaus(1, 2, { [peli.VAR_TEKO]: tekoLopussa, [peli.VAR_MERKITTY]: 1 }));
    for (let i = 0; i < 12; i++) tikki();
    const ampuu = kirjoitukset(y.lahetetyt, 'internal:0:@state').filter((p) => p.body[3] === peli.SNIPERI_AMP).length;
    y.pois();
    return ampuu;
  };
  assert.equal(ajo(11), 1);
  assert.equal(ajo(14), 1);
  assert.equal(ajo(15), 1 + peli.ISO_RIKE_LISA_SNIPERIT);
});

test('viestirivi: kello 30 -> 120 -> 0 -> 30, laskenta koko huoneelle, maali vain kentältä ja aika loppui', () => {
  const aja = (rivit) => {
    const t = peli.luoViestiTila();
    return rivit.map(([nyt, kello, alue]) => peli.paivitaViesti(t, { kello, alue, nyt: nyt * 1000 }));
  };
  assert.equal(peli.LASKENTA_S, 30);
  // Laskenta näkyy koko huoneelle; lähtöalueen ulkopuolella (muu, kentta) kehotetaan palaamaan
  assert.deepEqual(
    aja([[0, 30, 'muu'], [1, 30, 'lahto'], [2, 29, 'muu'], [3, 28, 'kentta'], [4, 27, 'maali'], [31, 0, 'lahto'], [32, 120, 'lahto'], [33, 119, 'kentta']]),
    ['Kävele lähtöalueelle, peli alkaa itse', 'Peli alkaa 30 s', 'Peli alkaa 29 s, palaa lähtöalueelle', 'Peli alkaa 28 s, palaa lähtöalueelle', 'Peli alkaa 27 s', 'Peli alkaa 0 s', '', '']
  );
  // maali kesken pelin, kerran; ohi hyppää 100 -> 30
  assert.deepEqual(
    aja([[0, 30, 'lahto'], [1, 120, 'lahto'], [20, 101, 'kentta'], [21, 100, 'maali'], [22, 30, 'maali'], [27, 30, 'maali'], [28, 30, 'muu']]),
    ['Peli alkaa 30 s', '', '', 'Pääsit maaliin.', 'Pääsit maaliin.', 'Kävele lähtöalueelle, peli alkaa itse', 'Kävele lähtöalueelle, peli alkaa itse']
  );
  // peli päättyy (54 -> 30) hetkeä ennen kuin hahmo näkyy maalissa
  assert.deepEqual(
    aja([[0, 120, 'lahto'], [66, 54, 'kentta'], [66.2, 30, 'kentta'], [66.7, 30, 'maali']]).slice(2),
    ['Kävele lähtöalueelle, peli alkaa itse', 'Pääsit maaliin.']
  );
  assert.deepEqual(aja([[0, 30, 'kentta'], [1, 30, 'maali']]), ['Kävele lähtöalueelle, peli alkaa itse', 'Kävele lähtöalueelle, peli alkaa itse']);
  // maalialueella valmiiksi seisova ei saa maaliviestiä eikä "Olet mukana."
  assert.deepEqual(aja([[0, 50, 'maali'], [1, 49, 'maali']]), ['', '']);
  // aika loppuu: kentällä ja lähtöalueella olevalle
  assert.deepEqual(
    aja([[0, 2, 'lahto'], [1, 120, 'kentta'], [119, 2, 'kentta'], [120, 1, 'kentta'], [121, 0, 'kentta'], [123, 0, 'muu'], [127, 30, 'muu']]).slice(3),
    ['', 'Aika loppui.', 'Aika loppui.', 'Kävele lähtöalueelle, peli alkaa itse']
  );
  assert.deepEqual(aja([[0, 120, 'muu'], [118, 1, 'muu'], [119, 0, 'muu']]), ['Olet mukana.', '', '']);
  assert.deepEqual(aja([[0, 120, 'lahto'], [119, 1, 'lahto'], [120, 0, 'lahto']]), ['Olet mukana.', '', 'Aika loppui.']);
  // peli päättyy kohdassa 31 -> 30: kello seisoo
  assert.deepEqual(aja([[0, 120, 'muu'], [89, 31, 'muu'], [90, 30, 'muu'], [93, 30, 'muu']]), ['Olet mukana.', '', '', 'Kävele lähtöalueelle, peli alkaa itse']);
  // pelin viimeisen 30 s aikana tullut ei näe väärää laskentaa; uusi laskenta näkyy taas
  assert.deepEqual(aja([[0, 25, 'muu'], [1, 24, 'muu'], [25, 30, 'lahto'], [26, 29, 'muu']]), ['', '', 'Peli alkaa 30 s', 'Peli alkaa 29 s, palaa lähtöalueelle']);
});

test('viestirivi: myöhässä tulija (kello > 30) näkee "Olet mukana.", maalialueella ei', () => {
  const t1 = peli.luoViestiTila();
  assert.equal(peli.paivitaViesti(t1, { kello: 85, alue: 'muu', nyt: 1000 }), 'Olet mukana.');
  assert.equal(peli.paivitaViesti(t1, { kello: 84, alue: 'lahto', nyt: 2000 }), 'Olet mukana.');
  assert.equal(peli.paivitaViesti(t1, { kello: 79, alue: 'kentta', nyt: 6500 }), '');

  const t2 = peli.luoViestiTila();
  assert.equal(peli.paivitaViesti(t2, { kello: 85, alue: 'maali', nyt: 1000 }), '');
});

test('kävelylukko: avataan kerran käynnistyessä, ei kosketa myöhemmin', () => {
  let deactivateKutsut = 0;
  const asm = { deactivate: () => { deactivateKutsut++; } };
  const y = luoSelainYmparisto({ userId: 900, pelaajat: [PELAAJA_900()], moveBlocked: true, areaSelectionManager: asm });
  assert.equal(deactivateKutsut, 1, 'deactivate() kutsutaan kerran käynnistyessä');
  assert.equal(y.roomEngine.moveBlocked, false, 'moveBlocked nollataan käynnistyessä');

  // Rakentaja käynnistää aluevalinnan myöhemmin huoneessa: skripti ei saa häiritä
  y.roomEngine.moveBlocked = true;
  for (let i = 0; i < 5; i++) y.tikki();
  y.raf();
  assert.equal(deactivateKutsut, 1, 'deactivate() ei toistu');
  assert.equal(y.roomEngine.moveBlocked, true, 'myöhemmin asetettu moveBlocked säilyy');
  y.pois();

  // Kun moveBlocked on false alussa, deactivate() ei kutsuta
  let deactivateFalse = 0;
  const y2 = luoSelainYmparisto({ userId: 900, pelaajat: [PELAAJA_900()], moveBlocked: false, areaSelectionManager: { deactivate: () => { deactivateFalse++; } } });
  assert.equal(deactivateFalse, 0);
  y2.pois();
});

// huoneet/1369.js: lätäköt eivät tyhjene kun kello 0 -> 10, mutta tyhjenevät kun 10 -> 120
test('huoneet/1369.js: lätäköt eivät tyhjene kellon 0 -> 10, mutta tyhjenevät 10 -> 120', () => {
  class V3 { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } }
  let kelloArvo = 0;
  let rafCb = null;
  const poistetut = [];
  const lisatyt = [];

  const kelloObj = {
    id: peli.KELLO_ID,
    model: { getValue: (k) => (k === 'furniture_type_id' ? 3645 : '') },
    getLocation: () => new V3(6, 5, 0),
    getState: () => kelloArvo,
  };
  const hahmo = {
    id: 1,
    getLocation: () => new V3(10, 20, 0),
  };

  const roomEngine = {
    activeRoomId: peli.HUONE,
    getRoomObjects: (roomId, cat) => {
      if (roomId !== peli.HUONE) return [];
      if (cat === 10) return [kelloObj];
      if (cat === 100) return [hahmo];
      return [];
    },
    getRoomObject: () => null,
    addFurnitureFloorByTypeName: (_h, id) => { lisatyt.push(id); return true; },
    removeRoomObjectFloor: (_h, id) => { poistetut.push(id); },
  };

  const win = { NitroDevTools: { roomEngine } };
  const fn = new Function(
    'window',
    'kupla',
    'performance',
    'requestAnimationFrame',
    'cancelAnimationFrame',
    LATAKKO_KOODI
  );
  const pois = fn(
    win,
    { roomId: () => peli.HUONE },
    { now: () => 1000 },
    (cb) => { rafCb = cb; return 1; },
    () => { rafCb = null; }
  );

  // Lisää yksi lätäkkö ja lue alkuarvo kello = 0
  assert.equal(win.squid1369.veri(10, 20, 0), true);
  assert.equal(win.squid1369.latakot(), 1);
  rafCb();
  assert.equal(win.squid1369.latakot(), 1);

  // 0 -> 10: EI tyhjene
  kelloArvo = 10;
  rafCb();
  assert.equal(win.squid1369.latakot(), 1, 'kello 0 -> 10 ei saa tyhjentää lätäköitä');
  assert.equal(poistetut.length, 0);

  // 10 -> 120: TYHJENEE
  kelloArvo = 120;
  rafCb();
  assert.equal(win.squid1369.latakot(), 0, 'kello 10 -> 120 pitää tyhjentää lätäköt');
  assert.equal(poistetut.length, 1);

  pois();
});

// ---- Kahden ohjaajan vaihto (OHJAAJAT = [245, 282])

const OHJAAJA_245 = () => ({ id: 10, type: 'user', name: 'D1', webID: 245, getLocation: () => ({ x: 8, y: 20, z: 0 }) });
const OHJAAJA_282 = () => ({ id: 1, type: 'user', name: 'D2', webID: 282, getLocation: () => ({ x: 10, y: 20, z: 0 }) });
const PELAAJA_900 = () => ({ id: 2, type: 'user', name: 'P', webID: 900, getLocation: () => ({ x: 12, y: 20, z: 0 }) });

const kellonKanssa = async (fn) => {
  const oikea = Date.now;
  let nyt = 1e6;
  Date.now = () => nyt;
  try {
    return await fn({
      nyt: () => nyt,
      etene: (ms) => { nyt += ms; },
    });
  } finally {
    Date.now = oikea;
  }
};

test('valitseOhjaaja: tärkeysjärjestys [245, 282]', () => {
  assert.deepEqual(peli.OHJAAJAT, [245, 282]);
  assert.equal(peli.OHJAIN_ODOTUS_MS, 6000);
  assert.equal(peli.valitseOhjaaja([245, 282, 900]), 245);
  assert.equal(peli.valitseOhjaaja([282, 900]), 282);
  assert.equal(peli.valitseOhjaaja([245, 900]), 245);
  assert.equal(peli.valitseOhjaaja([900]), null);
  assert.equal(peli.valitseOhjaaja([]), null);
});

test('ohjausvaihto a) molemmat huoneessa: vain 245 lähettää, 282 lähettää 0 pakettia', () => {
  kellonKanssa(({ etene }) => {
    const a = luoSelainYmparisto({ userId: 245, pelaajat: [OHJAAJA_245(), OHJAAJA_282(), PELAAJA_900()] });
    const b = luoSelainYmparisto({ userId: 282, pelaajat: [OHJAAJA_245(), OHJAAJA_282(), PELAAJA_900()] });
    assert.equal(a.win.squid1369Peli.onOhjaaja, true);
    assert.equal(b.win.squid1369Peli.onOhjaaja, false);
    assert.ok(a.lahetetyt.length > 0, '245 lähettää heti');
    assert.equal(a.lahetetyt[0].header, 7099);

    for (let i = 0; i < 10; i++) {
      etene(1000);
      a.tikki();
      b.tikki();
    }
    assert.equal(b.lahetetyt.length, 0, '282 lähettää 0 pakettia kun 245 on huoneessa');
    assert.equal(b.yhteys.handleMessages, b.alkuperainenHandle, '282 ei asenna koukkua');
    a.pois();
    b.pois();
  });
});

test('ohjausvaihto b) vain 282 huoneessa: 6 s jälkeen 282 ohjaa ja koko ammuntaketju + !lopeta toimivat', async () => {
  await kellonKanssa(async ({ etene }) => {
    const y = luoSelainYmparisto({ userId: 282, pelaajat: [OHJAAJA_282(), PELAAJA_900()] });
    assert.equal(y.win.squid1369Peli.onOhjaaja, false);
    assert.equal(y.lahetetyt.length, 0, 'sivun latauksessa 282 odottaa 6 s');

    etene(peli.OHJAIN_ODOTUS_MS - 1);
    y.tikki();
    assert.equal(y.win.squid1369Peli.onOhjaaja, false, '5999 ms ei riitä');
    assert.equal(y.lahetetyt.length, 0);

    etene(1);
    y.tikki();
    assert.equal(y.win.squid1369Peli.onOhjaaja, true, '6000 ms kohdalla 282 ottaa ohjauksen');
    assert.equal(y.lahetetyt[0].header, 7099);

    // Uusi peli alkaa vaiheesta 0 -> 2 -> 3 -> 1
    y.yhteys.handleMessages(vastaus(-10, 0, { [peli.VAR_VAIHE]: 0 }));
    y.yhteys.handleMessages(vastaus(-10, 0, { [peli.VAR_VAIHE]: 2 }));
    y.asetaNukke(1);
    y.yhteys.handleMessages(vastaus(-10, 0, { [peli.VAR_VAIHE]: 3 }));
    y.yhteys.handleMessages(vastaus(1, 2, { [peli.VAR_TEKO]: 3 }));
    y.tikki();
    etene(peli.ARMO_MS + 100);
    y.yhteys.handleMessages({ parser: { unitId: 2, expression: 1 } });
    y.yhteys.handleMessages(vastaus(1, 2, { [peli.VAR_TEKO]: 3 }));
    for (let i = 0; i < 3; i++) y.tikki();
    assert.deepEqual(kirjoitukset(y.lahetetyt, peli.VAR_TEKO).map((p) => p.body), [[1, 2, peli.VAR_TEKO, 4, 0]]);

    // Vaihe 1: ammutaan merkitty pelaaja ja sniperi palaa lepoon
    y.yhteys.handleMessages(vastaus(-10, 0, { [peli.VAR_VAIHE]: 1 }));
    y.tikki();
    y.yhteys.handleMessages(vastaus(1, 1, { [peli.VAR_TEKO]: 0, [peli.VAR_MERKITTY]: 0 }));
    y.yhteys.handleMessages(vastaus(1, 2, { [peli.VAR_TEKO]: 4, [peli.VAR_MERKITTY]: 1 }));
    for (let i = 0; i < 20; i++) {
      y.tikki();
      await Promise.resolve();
    }

    const amp = kirjoitukset(y.lahetetyt, 'internal:0:@state').filter((p) => p.body[3] === peli.SNIPERI_AMP);
    const lepo = kirjoitukset(y.lahetetyt, 'internal:0:@state').filter((p) => p.body[3] === peli.SNIPERI_LEPO);
    const pudotus = kirjoitukset(y.lahetetyt, 'internal:1:@position.y').filter((p) => p.body[3] === peli.PUDOTUS_RIVI);
    assert.equal(amp.length, 1, '282 tähtää sniperillä');
    assert.equal(lepo.length, 1, '282 palauttaa sniperin lepoon');
    assert.equal(pudotus.length, 1, '282 pudottaa merkityn pelaajan');

    // !lopeta toimii molemmilta (245 ja 282) myös kun 282 ohjaa
    const ennenLopeta = y.lahetetyt.length;
    y.yhteys.handleMessages({ parser: { roomIndex: 1, message: '!lopeta' } });
    for (let i = 0; i < 30; i++) y.tikki();
    assert.deepEqual(kirjoitukset(y.lahetetyt.slice(ennenLopeta), peli.VAR_AIKA).map((p) => p.body[3]), [peli.LOPETA_AIKA]);

    y.lisaaPelaaja(OHJAAJA_245());
    // HUOM: tässä ei ole vielä tikattu, joten 282 ohjaa vielä hetken; testaa !lopeta myös 245:n omalla clientillä erikseen alla
    y.pois();

    const y2 = luoSelainYmparisto({ userId: 245, pelaajat: [OHJAAJA_245(), OHJAAJA_282(), PELAAJA_900()] });
    y2.yhteys.handleMessages(vastaus(-10, 0, { [peli.VAR_VAIHE]: 2 }));
    const ennenLopeta2 = y2.lahetetyt.length;
    y2.yhteys.handleMessages({ parser: { roomIndex: 1, message: '!lopeta' } });
    for (let i = 0; i < 5; i++) y2.tikki();
    assert.deepEqual(kirjoitukset(y2.lahetetyt.slice(ennenLopeta2), peli.VAR_AIKA).map((p) => p.body[3]), [peli.LOPETA_AIKA]);
    const ennenLopeta3 = y2.lahetetyt.length;
    y2.yhteys.handleMessages({ parser: { roomIndex: 10, message: '!lopeta' } });
    for (let i = 0; i < 5; i++) y2.tikki();
    assert.deepEqual(kirjoitukset(y2.lahetetyt.slice(ennenLopeta3), peli.VAR_AIKA).map((p) => p.body[3]), [peli.LOPETA_AIKA]);
    y2.pois();
  });
});

test('ohjausvaihto c) 245 lähtee kesken punaisen: 282 ei ammu tällä punaisella, seuraavalla kyllä', async () => {
  await kellonKanssa(async ({ etene }) => {
    const y = luoSelainYmparisto({ userId: 282, pelaajat: [OHJAAJA_245(), OHJAAJA_282(), PELAAJA_900()], nukkeTila: 1 });
    assert.equal(y.win.squid1369Peli.onOhjaaja, false);

    // 245 poistuu kesken punaisen
    y.poistaPelaaja(10);
    y.tikki();
    assert.equal(y.win.squid1369Peli.onOhjaaja, false, 'ei heti kun 245 lähti');

    etene(peli.OHJAIN_ODOTUS_MS);
    y.tikki();
    assert.equal(y.win.squid1369Peli.onOhjaaja, true);

    // Ensimmäinen vaihevastaus on sama kesken ollut punainen (3)
    y.yhteys.handleMessages(vastaus(-10, 0, { [peli.VAR_VAIHE]: 3 }));
    y.tikki();
    etene(peli.ARMO_MS + 200);
    y.yhteys.handleMessages({ parser: { unitId: 2, expression: 1 } });
    y.yhteys.handleMessages(vastaus(1, 2, { [peli.VAR_TEKO]: 5 }));
    for (let i = 0; i < 3; i++) y.tikki();
    assert.equal(kirjoitukset(y.lahetetyt, peli.VAR_TEKO).length, 0, 'ei kirjoita $teko vanhalla punaisella');

    // Heti perään tuleva vaihe 1 (saman punaisen ammunta) ohitetaan myös
    y.yhteys.handleMessages(vastaus(-10, 0, { [peli.VAR_VAIHE]: 1 }));
    y.tikki();
    y.yhteys.handleMessages(vastaus(1, 1, { [peli.VAR_TEKO]: 0, [peli.VAR_MERKITTY]: 0 }));
    y.yhteys.handleMessages(vastaus(1, 2, { [peli.VAR_TEKO]: 5, [peli.VAR_MERKITTY]: 1 }));
    for (let i = 0; i < 20; i++) {
      y.tikki();
      await Promise.resolve();
    }
    assert.equal(
      kirjoitukset(y.lahetetyt, 'internal:0:@state').filter((p) => p.body[3] === peli.SNIPERI_AMP).length,
      0,
      'ei ammu vanhan punaisen perusteella'
    );

    // Seuraava kierros: vihreä (2) -> uusi punainen (3) -> vaihe 1 (ammunta)
    y.asetaNukke(0);
    y.yhteys.handleMessages(vastaus(-10, 0, { [peli.VAR_VAIHE]: 2 }));
    y.tikki();
    y.asetaNukke(1);
    y.yhteys.handleMessages(vastaus(-10, 0, { [peli.VAR_VAIHE]: 3 }));
    y.yhteys.handleMessages(vastaus(1, 2, { [peli.VAR_TEKO]: 6 }));
    y.tikki();
    etene(peli.ARMO_MS + 200);
    y.yhteys.handleMessages({ parser: { unitId: 2, expression: 1 } });
    y.yhteys.handleMessages(vastaus(1, 2, { [peli.VAR_TEKO]: 6 }));
    for (let i = 0; i < 3; i++) y.tikki();
    assert.deepEqual(kirjoitukset(y.lahetetyt, peli.VAR_TEKO).map((p) => p.body), [[1, 2, peli.VAR_TEKO, 7, 0]]);

    y.yhteys.handleMessages(vastaus(-10, 0, { [peli.VAR_VAIHE]: 1 }));
    y.tikki();
    y.yhteys.handleMessages(vastaus(1, 1, { [peli.VAR_TEKO]: 0, [peli.VAR_MERKITTY]: 0 }));
    y.yhteys.handleMessages(vastaus(1, 2, { [peli.VAR_TEKO]: 7, [peli.VAR_MERKITTY]: 1 }));
    for (let i = 0; i < 20; i++) {
      y.tikki();
      await Promise.resolve();
    }
    assert.equal(
      kirjoitukset(y.lahetetyt, 'internal:0:@state').filter((p) => p.body[3] === peli.SNIPERI_AMP).length,
      1,
      'seuraavalla punaisella 282 ampuu normaalisti'
    );
    y.pois();
  });
});

test('ohjausvaihto d) 245 tulee kesken 282:n ammunnan: 282 palauttaa sniperit, lopettaa ja 0 kirjoitusta sen jälkeen', async () => {
  const oikea = Date.now;
  let nyt = 1e6;
  Date.now = () => nyt;
  try {
    const y = luoSelainYmparisto({ userId: 282, pelaajat: [OHJAAJA_282(), PELAAJA_900()] });
    y.tikki();
    nyt += peli.OHJAIN_ODOTUS_MS;
    y.tikki();
    assert.equal(y.win.squid1369Peli.onOhjaaja, true);

    // Uusi peli vaiheeseen 1 niin että 282 aloittaa tähtäyksen
    y.yhteys.handleMessages(vastaus(-10, 0, { [peli.VAR_VAIHE]: 0 }));
    y.yhteys.handleMessages(vastaus(-10, 0, { [peli.VAR_VAIHE]: 1 }));
    y.tikki();
    y.yhteys.handleMessages(vastaus(1, 1, { [peli.VAR_TEKO]: 0, [peli.VAR_MERKITTY]: 0 }));
    y.yhteys.handleMessages(vastaus(1, 2, { [peli.VAR_TEKO]: 1, [peli.VAR_MERKITTY]: 1 }));
    for (let i = 0; i < 5; i++) {
      y.tikki();
      await Promise.resolve();
      if (kirjoitukset(y.lahetetyt, 'internal:0:@state').some((p) => p.body[3] === peli.SNIPERI_AMP)) break;
    }
    assert.equal(y.win.squid1369Peli.ammuntaKaynnissa(), true, '282 aloitti tähtäyksen');

    const amp = kirjoitukset(y.lahetetyt, 'internal:0:@state').filter((p) => p.body[3] === peli.SNIPERI_AMP);
    assert.equal(amp.length, 1);
    const sniperId = amp[0].body[1];
    // Simuloi että palvelin ei ole vielä välttämättä päivittänyt sniperin tilaa (tai on): testi kattaa molemmat
    const ennenPalautusta = y.lahetetyt.length;

    // 245 saapuu huoneeseen kesken ammunnan
    y.lisaaPelaaja(OHJAAJA_245());
    y.tikki();
    assert.equal(y.win.squid1369Peli.onOhjaaja, false, '282 luovutti ohjauksen heti');
    assert.equal(y.yhteys.handleMessages, y.alkuperainenHandle, 'koukku poistettiin');

    const luovutuksessa = y.lahetetyt.slice(ennenPalautusta);
    const lepo = kirjoitukset(luovutuksessa, 'internal:0:@state').filter((p) => p.body[3] === peli.SNIPERI_LEPO);
    assert.deepEqual(lepo.map((p) => p.body[1]), [sniperId], 'tähtäävä sniperi palautetaan lepoon luovutuksessa');

    // Luovutuksen jälkeen 0 uutta pakettia / kirjoitusta, kukaan ei tule ammutuksi
    const luovutusJalkeen = y.lahetetyt.length;
    for (let i = 0; i < 15; i++) {
      nyt += 1000;
      y.tikki();
      await Promise.resolve();
    }
    assert.equal(y.lahetetyt.length, luovutusJalkeen, 'luovutuksen jälkeen 0 uutta pakettia');
    assert.equal(
      kirjoitukset(y.lahetetyt, 'internal:1:@position.y').filter((p) => p.body[3] === peli.PUDOTUS_RIVI).length,
      0,
      '282 ei pudottanut pelaajaa luovutuksen jälkeen'
    );
    y.pois();
  } finally {
    Date.now = oikea;
  }
});

test('ohjausvaihto e) kolmas käyttäjä yksin: 0 pakettia', () => {
  kellonKanssa(({ etene }) => {
    const y = luoSelainYmparisto({ userId: 900, pelaajat: [PELAAJA_900()] });
    assert.equal(y.win.squid1369Peli.onOhjaaja, false);
    for (let i = 0; i < 15; i++) {
      etene(1000);
      y.tikki();
    }
    assert.equal(y.lahetetyt.length, 0);
    assert.equal(y.yhteys.handleMessages, y.alkuperainenHandle);
    y.pois();
    assert.equal(y.lahetetyt.length, 0);
  });
});

test('ohjausvaihto f) pois() siivoaa sekä 245:llä että ohjaavalla 282:lla', () => {
  kellonKanssa(({ etene }) => {
    const y = luoSelainYmparisto({ userId: 282, pelaajat: [OHJAAJA_282(), PELAAJA_900()] });
    y.tikki();
    etene(peli.OHJAIN_ODOTUS_MS);
    y.tikki();
    assert.equal(y.win.squid1369Peli.onOhjaaja, true);
    y.sniperit.set(peli.SNIPERIT[1], peli.SNIPERI_AMP);
    y.lahetetyt.length = 0;
    y.pois();
    for (let i = 0; i < 5; i++) y.tikki();
    assert.deepEqual(
      kirjoitukset(y.lahetetyt, 'internal:0:@state').filter((p) => p.body[3] === peli.SNIPERI_LEPO).map((p) => p.body[1]),
      [peli.SNIPERIT[1]]
    );
    assert.deepEqual(kirjoitukset(y.lahetetyt, peli.VAR_OHJAIN).map((p) => p.body[3]), [0]);
    assert.equal(y.yhteys.handleMessages, y.alkuperainenHandle);
    assert.equal(y.ajastimet.size, 0);
    assert.equal(y.win.squid1369Peli, undefined);
  });
});

test('ohjausvaihto mutaatiot: 6 s odotus nollaan ja tärkeysjärjestys pois kaatavat testit', () => {
  kellonKanssa(() => {
    // Mutaatio 1: 6 s odotus nollaan -> 282 ottaa ohjauksen liian aikaisin
    const mut1 = PELI_KOODI.replace('const OHJAIN_ODOTUS_MS = 6000;', 'const OHJAIN_ODOTUS_MS = 0;');
    assert.notEqual(mut1, PELI_KOODI);
    const y1 = luoSelainYmparisto({ userId: 282, pelaajat: [OHJAAJA_282(), PELAAJA_900()], koodi: mut1 });
    y1.tikki();
    assert.equal(y1.win.squid1369Peli.onOhjaaja, true, 'mutaatio 1: 282 ohjaa heti ilman 6 s odotusta');
    y1.pois();

    // Mutaatio 2: tärkeysjärjestys pois (molemmat ohjaavat) -> 282 lähettää vaikka 245 on huoneessa
    const mut2 = PELI_KOODI.replace(
      'const paremmatOhjaajat = voiOhjata ? OHJAAJAT.slice(0, omaSija) : [];',
      'const paremmatOhjaajat = [];'
    );
    assert.notEqual(mut2, PELI_KOODI);
    const y2 = luoSelainYmparisto({ userId: 282, pelaajat: [OHJAAJA_245(), OHJAAJA_282(), PELAAJA_900()], koodi: mut2 });
    assert.equal(y2.win.squid1369Peli.onOhjaaja, true, 'mutaatio 2: 282 ohjaa vaikka 245 on huoneessa');
    assert.ok(y2.lahetetyt.length > 0, 'mutaatio 2: molemmat lähettävät');
    y2.pois();
  });
});

// ---- Mobiilikamera (RoomEngine.ts isMobileViewport: '(max-width: 768px)')

const luoKameraTesti = ({ mobiili, scale = 1, alkuX = 4, alkuY = 42, alkuZ = 0, offsetX = 0, offsetY = 0, width = 393, height = 780 }) => {
  const sijainti = { x: alkuX, y: alkuY, z: alkuZ };
  const kangas = {
    scale,
    _width: width,
    _height: height,
    get width() { return this._width * this.scale; },
    get height() { return this._height * this.scale; },
    screenOffsetX: offsetX,
    screenOffsetY: offsetY,
  };
  const geo = {
    getScreenPosition: (p) => ({
      x: (p.x - p.y) * 32,
      y: (p.x + p.y) * 16 - p.z * 32,
    }),
  };
  const ruutuKohta = () => {
    const sp = geo.getScreenPosition(sijainti);
    return {
      x: sp.x * kangas.scale + kangas.width / 2 + kangas.screenOffsetX,
      y: sp.y * kangas.scale + kangas.height / 2 + kangas.screenOffsetY,
    };
  };
  const oma = { id: 5, type: 'user', name: 'P', webID: 900, getLocation: () => ({ ...sijainti }) };
  const y = luoSelainYmparisto({ userId: 900, pelaajat: [oma], mobiili, kangas, geo });
  return {
    y,
    kangas,
    sijainti,
    ruutuKohta,
    siirra: (x, yVal, z = 0) => { sijainti.x = x; sijainti.y = yVal; sijainti.z = z; },
  };
};

test('mobiilikamera a) keskittyy hahmoon heti huoneeseen tultaessa ja seuraa liikettä sekä siirtoa takaisin', () => {
  for (const scale of [1, 2]) {
    const t = luoKameraTesti({ mobiili: true, scale, alkuX: 4, alkuY: 42, offsetX: -100, offsetY: -50 });
    t.y.raf();
    const keskX = t.kangas._width / 2;
    const keskY = t.kangas._height / 2;

    const p1 = t.ruutuKohta();
    assert.ok(Math.abs(p1.x - keskX) <= 1, `scale ${scale}: tulo x=${p1.x} odotus ${keskX}`);
    assert.ok(Math.abs(p1.y - keskY) <= 1, `scale ${scale}: tulo y=${p1.y} odotus ${keskY}`);

    // Kävely
    t.siirra(10, 30, 0);
    t.y.raf();
    const p2 = t.ruutuKohta();
    assert.ok(Math.abs(p2.x - keskX) <= 1, `scale ${scale}: liike x=${p2.x} odotus ${keskX}`);
    assert.ok(Math.abs(p2.y - keskY) <= 1, `scale ${scale}: liike y=${p2.y} odotus ${keskY}`);

    // Pelin siirto (esim. pudotus takaisin lähtöön)
    t.siirra(5, 43, 0);
    t.y.raf();
    const p3 = t.ruutuKohta();
    assert.ok(Math.abs(p3.x - keskX) <= 1, `scale ${scale}: siirto x=${p3.x} odotus ${keskX}`);
    assert.ok(Math.abs(p3.y - keskY) <= 1, `scale ${scale}: siirto y=${p3.y} odotus ${keskY}`);

    t.y.pois();
  }
});

test('mobiilikamera b) paikallaan seisottaessa raahaus säilyy ja kamera palaa kun hahmo liikkuu', () => {
  const t = luoKameraTesti({ mobiili: true, alkuX: 10, alkuY: 30 });
  t.y.raf();
  const keskX = t.kangas._width / 2;
  const keskY = t.kangas._height / 2;

  // Pelaaja raahaa näkymää hahmon seisoessa paikallaan
  t.kangas.screenOffsetX += 140;
  t.kangas.screenOffsetY -= 90;
  const raahattuX = t.kangas.screenOffsetX;
  const raahattuY = t.kangas.screenOffsetY;
  const kutsutEnnen = t.y.offsetKutsut.length;

  t.y.raf();
  t.y.raf();
  assert.equal(t.y.offsetKutsut.length, kutsutEnnen, 'seisottaessa kameraan ei kosketa');
  assert.equal(t.kangas.screenOffsetX, raahattuX, 'raahattu x säilyy');
  assert.equal(t.kangas.screenOffsetY, raahattuY, 'raahattu y säilyy');

  // Hahmo liikkuu -> kamera palaa hahmoon
  t.siirra(10, 29, 0);
  t.y.raf();
  const p = t.ruutuKohta();
  assert.ok(Math.abs(p.x - keskX) <= 1, `paluu x=${p.x} odotus ${keskX}`);
  assert.ok(Math.abs(p.y - keskY) <= 1, `paluu y=${p.y} odotus ${keskY}`);

  t.y.pois();
});

test('mobiilikamera c) tietokoneasettelussa setRoomInstanceRenderingCanvasOffset ei kutsuta kertaakaan', () => {
  const t = luoKameraTesti({ mobiili: false, width: 1280, height: 720, alkuX: 4, alkuY: 42 });
  t.y.raf();
  t.siirra(12, 20, 0);
  t.y.raf();
  t.siirra(5, 43, 0);
  t.y.raf();
  assert.equal(t.y.offsetKutsut.length, 0, 'tietokoneella kameraan ei kosketa');
  t.y.pois();
});

test('mobiilikamera d) siivouksen jälkeen ei kutsuja eikä jääviä rAF-kutsuja', () => {
  const t = luoKameraTesti({ mobiili: true, alkuX: 4, alkuY: 42 });
  t.y.raf();
  const kutsutEnnen = t.y.offsetKutsut.length;
  assert.ok(kutsutEnnen > 0, 'mobiilissa kamera keskittyi ennen siivousta');

  t.y.pois();
  assert.equal(t.y.rafit.size, 0, 'pois() peruuttaa rAF:n');

  t.siirra(20, 10, 0);
  t.y.raf();
  t.y.tikki();
  assert.equal(t.y.offsetKutsut.length, kutsutEnnen, 'pois():n jälkeen ei uusia kamerakutsuja');
});

// ---- Äänet ja mykistysnappi (huone 1369)

const luoFakeStorage = (alku = {}) => {
  const data = new Map(Object.entries(alku));
  return {
    data,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => { data.set(k, String(v)); },
  };
};

const luoFakeAudioContext = () => {
  const stats = {
    luotu: 0,
    suljettu: 0,
    resumeKutsut: 0,
    osc: [],
    bufferSources: [],
    gains: [],
    filters: [],
    biquads: 0,
  };
  const luoParam = () => ({
    value: 0,
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
  });
  class FakeAudioContext {
    constructor() {
      stats.luotu++;
      this.state = 'suspended';
      this.currentTime = 0;
      this.sampleRate = 22050;
      this.destination = { id: 'dest' };
    }
    resume() {
      stats.resumeKutsut++;
      this.state = 'running';
      return Promise.resolve();
    }
    close() {
      stats.suljettu++;
      this.state = 'closed';
      return Promise.resolve();
    }
    createGain() {
      const g = { gain: luoParam(), connected: true, connect() {}, disconnect() { g.connected = false; } };
      stats.gains.push(g);
      return g;
    }
    createOscillator() {
      const o = {
        type: 'sine',
        frequency: luoParam(),
        onended: null,
        started: 0,
        stopped: 0,
        connected: true,
        connect() {},
        disconnect() { o.connected = false; },
        start() { o.started++; },
        stop() { o.stopped++; },
      };
      stats.osc.push(o);
      return o;
    }
    createBiquadFilter() {
      stats.biquads++;
      const f = { type: 'bandpass', frequency: luoParam(), Q: luoParam(), connected: true, connect() {}, disconnect() { f.connected = false; } };
      stats.filters.push(f);
      return f;
    }
    createBuffer(channels, length, sampleRate) {
      const ch = new Float32Array(length);
      return { channels, length, sampleRate, getChannelData: () => ch };
    }
    createBufferSource() {
      const s = {
        buffer: null,
        onended: null,
        started: 0,
        stopped: 0,
        connected: true,
        connect() {},
        disconnect() { s.connected = false; },
        start() { s.started++; },
        stop() { s.stopped++; },
      };
      stats.bufferSources.push(s);
      return s;
    }
  }
  return { FakeAudioContext, stats };
};

const luoFakeAudio = ({ epaonnistuu = false } = {}) => {
  const instanssit = [];
  class FakeAudio {
    constructor(src) {
      this.src = src;
      this.loop = false;
      this.preload = '';
      this.currentTime = 0;
      this.volume = 1;
      this.playKutsut = 0;
      this.pauseKutsut = 0;
      this.onerror = null;
      instanssit.push(this);
    }
    play() {
      this.playKutsut++;
      if (epaonnistuu) {
        if (typeof this.onerror === 'function') this.onerror(new Error('404'));
        return Promise.reject(new Error('404'));
      }
      return Promise.resolve();
    }
    pause() {
      this.pauseKutsut++;
    }
  }
  return { FakeAudio, instanssit };
};

const etsiMykistysNappi = (body) => body.children.find((el) => el.tagName === 'BUTTON' && el.className === 's1369-mykka');
const klikkaa = (el) => {
  for (const fn of el.listeners.click || []) fn({ stopPropagation() {}, preventDefault() {} });
};
const koodiNukkeUrlilla = (url) => {
  const uusi = PELI_KOODI.replace(/const NUKKE_AANI_URL = '[^']*';/, `const NUKKE_AANI_URL = '${url}';`);
  assert.notEqual(uusi, PELI_KOODI, 'NUKKE_AANI_URL-vakio pitää löytyä huoneet/1369-peli.js:stä');
  return uusi;
};

test('äänet: mykistysnappi "Äänet: päällä/pois", tallennus selaimeen ja kaikkien äänien mykistys', () => {
  const storage = luoFakeStorage();
  const { FakeAudioContext, stats } = luoFakeAudioContext();
  const { FakeAudio, instanssit } = luoFakeAudio();
  const koodi = koodiNukkeUrlilla('https://example.invalid/nukke.mp3');

  const y = luoSelainYmparisto({
    kelloTila: 100,
    userId: 900,
    pelaajat: [PELAAJA_900()],
    nukkeTila: 1,
    koodi,
    localStorage: storage,
    AudioContext: FakeAudioContext,
    Audio: FakeAudio,
  });

  const nappi = etsiMykistysNappi(y.body);
  assert.ok(nappi, 'mykistysnappi on luotu DOMiin');
  assert.equal(nappi.textContent, 'Äänet: päällä');
  assert.equal(nappi.getAttribute('aria-pressed'), 'false');

  // Nappi pois päältä -> tallentuu selaimeen
  klikkaa(nappi);
  assert.equal(nappi.textContent, 'Äänet: pois');
  assert.equal(nappi.getAttribute('aria-pressed'), 'true');
  assert.equal(storage.getItem(peli.AANI_AVAIN), '1');

  // Mykistettynä ei soi laukaus, ei nuken ääni eikä kääntymisääni
  y.sniperit.set(peli.SNIPERIT[0], peli.SNIPERI_AMP);
  y.tikki();
  y.asetaNukke(0);
  y.tikki();
  y.asetaNukke(1);
  y.tikki();
  assert.equal(stats.bufferSources.length, 0, 'mykistettynä ei laukausta');
  assert.equal(stats.osc.length, 0, 'mykistettynä ei oskillaattoria');
  assert.equal(instanssit.length, 0, 'mykistettynä ei nuken äänitiedostoa');

  // Äänet päälle -> muistaa valinnan
  klikkaa(nappi);
  assert.equal(nappi.textContent, 'Äänet: päällä');
  assert.equal(storage.getItem(peli.AANI_AVAIN), '0');

  // Käynnistä nuken ääni ja laukaus, sitten mykistä kesken -> katkeavat heti
  y.asetaNukke(0);
  y.tikki();
  assert.equal(instanssit.length, 1);
  assert.equal(instanssit[0].playKutsut, 1);
  y.sniperit.set(peli.SNIPERIT[1], peli.SNIPERI_AMP);
  y.tikki();
  assert.ok(stats.bufferSources.length > 0 || stats.osc.length > 0);

  klikkaa(nappi);
  assert.equal(instanssit[0].pauseKutsut, 1, 'mykistys katkaisee nuken äänen heti');
  assert.ok(stats.osc.every((o) => o.stopped >= 1 && !o.connected), 'mykistys sammuttaa aktiiviset oskillaattorit');
  assert.ok(stats.bufferSources.every((s) => s.stopped >= 1 && !s.connected), 'mykistys sammuttaa aktiiviset kohinapurskeet');
  assert.equal(y.lahetetyt.length, 0, 'tavallinen pelaaja ei lähetä paketteja');
  y.pois();

  // Uusi istunto lukee tallennetun mykistyksen localStoragesta
  const y2 = luoSelainYmparisto({
    kelloTila: 100,
    userId: 900,
    pelaajat: [PELAAJA_900()],
    koodi,
    localStorage: storage,
    AudioContext: FakeAudioContext,
    Audio: FakeAudio,
  });
  const nappi2 = etsiMykistysNappi(y2.body);
  assert.ok(nappi2);
  assert.equal(nappi2.textContent, 'Äänet: pois');
  assert.equal(nappi2.getAttribute('aria-pressed'), 'true');
  y2.pois();
});

test('äänet: tasan yksi laukausääni per sniperin tilanvaihto 6 -> 8, ei ääntä kesken tullessa', () => {
  const { FakeAudioContext, stats } = luoFakeAudioContext();
  const alku = new Map([[peli.SNIPERIT[0], peli.SNIPERI_AMP]]);

  const y = luoSelainYmparisto({
    kelloTila: 100,
    userId: 900,
    pelaajat: [PELAAJA_900()],
    alkuSniperit: alku,
    AudioContext: FakeAudioContext,
  });

  // Kesken tullessa valmiiksi ampuva sniperi EI soi
  y.tikki();
  y.tikki();
  assert.equal(stats.bufferSources.length, 0, 'ei laukausta kun sniperi ampui jo ennen tuloa');
  assert.equal(stats.osc.length, 0);

  // Sniperi 1 vaihtuu 6 -> 8: täsmälleen yksi laukausääni
  y.sniperit.set(peli.SNIPERIT[1], peli.SNIPERI_AMP);
  y.tikki();
  assert.equal(stats.bufferSources.length, 1, 'yksi kohinapurske per laukaus');
  assert.equal(stats.osc.length, 1, 'yksi runko-oskillaattori per laukaus');

  // Pysyy tilassa 8 -> ei uutta ääntä
  y.tikki();
  y.tikki();
  assert.equal(stats.bufferSources.length, 1);
  assert.equal(stats.osc.length, 1);

  // Paluu lepoon 8 -> 6 -> ei ääntä
  y.sniperit.set(peli.SNIPERIT[1], peli.SNIPERI_LEPO);
  y.tikki();
  assert.equal(stats.bufferSources.length, 1);
  assert.equal(stats.osc.length, 1);

  // Toinen laukaus 6 -> 8 -> tasan toinen ääni
  y.sniperit.set(peli.SNIPERIT[1], peli.SNIPERI_AMP);
  y.tikki();
  assert.equal(stats.bufferSources.length, 2);
  assert.equal(stats.osc.length, 2);

  // Iso rike: kaksi uutta sniperiä vaihtuu 6 -> 8 yhtä aikaa -> kaksi laukausta
  y.sniperit.set(peli.SNIPERIT[2], peli.SNIPERI_AMP);
  y.sniperit.set(peli.SNIPERIT[3], peli.SNIPERI_AMP);
  y.tikki();
  assert.equal(stats.bufferSources.length, 4);
  assert.equal(stats.osc.length, 4);
  assert.equal(y.lahetetyt.length, 0);
  y.pois();
});

test('äänet: nuken ääni soi vihreällä, katkeaa punaiseen ja soittaa oman kääntymisäänen', () => {
  const { FakeAudioContext, stats } = luoFakeAudioContext();
  const { FakeAudio, instanssit } = luoFakeAudio();
  const koodi = koodiNukkeUrlilla('https://example.invalid/nukke.mp3');

  const y = luoSelainYmparisto({
    kelloTila: 100,
    userId: 900,
    pelaajat: [PELAAJA_900()],
    nukkeTila: 0,
    koodi,
    AudioContext: FakeAudioContext,
    Audio: FakeAudio,
  });

  // Kesken vihreän tullut kuulee nuken heti kuten muutkin, mutta ei kääntymisääntä
  y.tikki();
  assert.equal(instanssit.length, 1);
  assert.equal(instanssit[0].loop, true);
  assert.equal(instanssit[0].playKutsut, 1);
  assert.equal(stats.osc.length, 0, 'ei kääntymisääntä tulossa');
  const katkot = instanssit[0].pauseKutsut;

  // Vihreä -> punainen: nuken ääni katkeaa ja kääntymisääni soi
  y.asetaNukke(1);
  y.tikki();
  assert.equal(instanssit[0].pauseKutsut, katkot + 1, 'nuken ääni katkeaa punaisella');
  assert.equal(instanssit[0].currentTime, 0, 'nuken ääni nollataan alkuun');
  assert.equal(stats.osc.length, 1, 'kääntymisääni punaiselle käännyttäessä');

  // Punainen -> vihreä: sama ääni alkaa alusta kerran, eikä käynnisty uudelleen vihreän aikana
  y.asetaNukke(0);
  y.tikki();
  y.tikki();
  y.tikki();
  assert.equal(instanssit.length, 1);
  assert.equal(instanssit[0].playKutsut, 2);
  assert.equal(stats.osc.length, 1);
  assert.equal(y.lahetetyt.length, 0);
  y.pois();
});

test('äänet: puuttuva nuken äänitiedosto ei kaada peliä eikä kirjoita virheitä', async () => {
  const { FakeAudioContext, stats } = luoFakeAudioContext();
  const { FakeAudio, instanssit } = luoFakeAudio({ epaonnistuu: true });
  const virheet = [];
  const fakeConsole = {
    error: (...a) => virheet.push(['error', ...a]),
    warn: (...a) => virheet.push(['warn', ...a]),
    log: () => {},
  };
  const koodi = koodiNukkeUrlilla('https://example.invalid/puuttuu.mp3');

  const y = luoSelainYmparisto({
    kelloTila: 100,
    userId: 900,
    pelaajat: [PELAAJA_900()],
    nukkeTila: 1,
    koodi,
    AudioContext: FakeAudioContext,
    Audio: FakeAudio,
    console: fakeConsole,
  });

  // Punainen -> vihreä: tiedosto puuttuu -> ei virhettä eikä poikkeusta
  y.asetaNukke(0);
  y.tikki();
  await Promise.resolve();
  assert.equal(virheet.length, 0, 'puuttuva tiedosto ei saa kirjoittaa virheitä');
  assert.equal(instanssit.length, 1);

  // Peli jatkuu: punainen soittaa silti WebAudio-kääntymisäänen
  y.asetaNukke(1);
  y.tikki();
  assert.equal(stats.osc.length, 1, 'kääntymisääni toimii vaikka tiedosto puuttuu');

  // Seuraava vihreä ei yritä rikkinäistä tiedostoa uudelleen
  y.asetaNukke(0);
  y.tikki();
  assert.equal(instanssit[0].playKutsut, 1, 'puuttuvaa tiedostoa ei yritetä loputtomasti');
  assert.equal(virheet.length, 0);
  y.pois();
});

test('äänet: pois() pysäyttää äänet, sulkee AudioContextin ja poistaa napin', () => {
  const { FakeAudioContext, stats } = luoFakeAudioContext();
  const { FakeAudio, instanssit } = luoFakeAudio();
  const koodi = koodiNukkeUrlilla('https://example.invalid/nukke.mp3');

  const y = luoSelainYmparisto({
    kelloTila: 100,
    userId: 900,
    pelaajat: [PELAAJA_900()],
    nukkeTila: 1,
    koodi,
    AudioContext: FakeAudioContext,
    Audio: FakeAudio,
  });

  const nappi = etsiMykistysNappi(y.body);
  assert.ok(nappi);
  assert.equal(nappi.parentNode, y.body);

  // Käynnistä nuken ääni ja laukaus
  y.asetaNukke(0);
  y.tikki();
  y.sniperit.set(peli.SNIPERIT[0], peli.SNIPERI_AMP);
  y.tikki();
  assert.equal(instanssit[0].playKutsut, 1);
  assert.equal(stats.bufferSources.length, 1);
  assert.equal(stats.osc.length, 1);

  y.pois();
  assert.equal(nappi.parentNode, null, 'nappi poistetaan DOMista');
  assert.equal(instanssit[0].pauseKutsut, 1, 'nuken ääni pysäytetään purussa');
  assert.equal(stats.suljettu, 1, 'AudioContext suljetaan purussa');
  assert.ok(stats.osc.every((o) => o.stopped >= 1 && !o.connected), 'oskillaattorit sammutetaan purussa');
  assert.ok(stats.bufferSources.every((s) => s.stopped >= 1 && !s.connected), 'kohinapurskeet sammutetaan purussa');
  assert.equal(y.ajastimet.size, 0, 'ajastimia ei jää');

  // Purun jälkeen tilanvaihto ei soita mitään
  y.sniperit.set(peli.SNIPERIT[2], peli.SNIPERI_AMP);
  y.tikki();
  assert.equal(stats.bufferSources.length, 1);
  assert.equal(stats.osc.length, 1);
});

test('äänet: nuken ääni alkaa pelin ensimmäisellä vihreällä, vaikka nukke on jo vihreä, ja loppuu pelin loppuun', () => {
  const { FakeAudioContext } = luoFakeAudioContext();
  const { FakeAudio, instanssit } = luoFakeAudio();
  const y = luoSelainYmparisto({
    userId: 900,
    pelaajat: [PELAAJA_900()],
    kelloTila: 30,
    nukkeTila: 0,
    koodi: koodiNukkeUrlilla('https://example.invalid/nukke.mp3'),
    AudioContext: FakeAudioContext,
    Audio: FakeAudio,
  });
  y.tikki();
  y.asetaKello(12);
  y.tikki();
  assert.equal(instanssit.length, 0, 'laskennassa ei ääntä');
  y.asetaKello(120);
  y.tikki();
  assert.equal(instanssit.length, 1, 'pelin alku');
  assert.equal(instanssit[0].playKutsut, 1);
  y.asetaKello(30);
  y.tikki();
  assert.equal(instanssit[0].pauseKutsut, 1, 'pelin loppu katkaisee äänen');
  y.tikki();
  assert.equal(instanssit[0].playKutsut, 1, 'ei ala uudelleen pelien välissä');
  y.pois();
});
