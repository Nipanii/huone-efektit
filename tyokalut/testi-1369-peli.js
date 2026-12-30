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

function luoSelainYmparisto({ userId, pelaajat = [], kelloTila = 10, nukkeTila = 0 }) {
  const lahetetyt = [];
  const alkuperainenHandle = function () {};
  const yhteys = {
    _cryptoState: {},
    handleMessages: alkuperainenHandle,
    sendRawPacket(header, body, tag) {
      lahetetyt.push({ header, body, tag });
    },
  };

  const userDataMap = new Map();
  for (const p of pelaajat) userDataMap.set(p.id, { name: p.name, webID: p.webID || p.id });

  const session = {
    ownRoomIndex: pelaajat.length ? pelaajat[0].id : 0,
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

  const sniperit = new Map(peli.SNIPERIT.map((id) => [id, peli.SNIPERI_LEPO]));
  for (const id of peli.SNIPERIT) furnit.set(id, { id, getState: () => sniperit.get(id) });

  const roomEngine = {
    activeRoomId: peli.HUONE,
    _sessionDataManager: { _userId: userId },
    _roomSessionManager: {
      getSession: (roomId) => (roomId === peli.HUONE ? session : null),
      conn: yhteys,
    },
    getRoomObject: (roomId, id, cat) => {
      if (roomId !== peli.HUONE) return null;
      if (cat === 10) return furnit.get(id) || null;
      if (cat === 100) return pelaajat.find((p) => p.id === id) || null;
      return null;
    },
    getRoomObjects: (roomId, cat) => {
      if (roomId !== peli.HUONE) return [];
      if (cat === 10) return [...furnit.values()];
      if (cat === 100) return pelaajat;
      return [];
    },
  };

  const luoElementti = () => ({
    textContent: '',
    style: { cssText: '', display: 'none' },
    parentNode: null,
    setAttribute() {},
    removeChild(child) { child.parentNode = null; },
  });

  const body = luoElementti();
  body.appendChild = (el) => { el.parentNode = body; };

  const win = { NitroDevTools: { roomEngine } };
  const kaynnista = () => fn(win, doc, kupla, fakeSetInterval, fakeClearInterval, fakeSetTimeout, fakeClearTimeout);
  const doc = { body, createElement: luoElementti };
  const kupla = { roomId: () => peli.HUONE };

  const ajastimet = new Map();
  let seuraavaId = 1;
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
    PELI_KOODI
  );
  const pois = kaynnista();

  return {
    win,
    yhteys,
    alkuperainenHandle,
    lahetetyt,
    pois,
    kaynnista,
    sniperit,
    tikki: () => { for (const f of [...ajastimet.values()]) f(); },
    asetaNukke: (t) => { nukkeTila = t; },
    asetaKello: (t) => { kelloTila = t; },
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

test('viestirivi: lähtöohje, laskenta, maali vain kentältä ja aika loppui', () => {
  const aja = (rivit) => {
    const t = peli.luoViestiTila();
    return rivit.map(([nyt, kello, alue]) => peli.paivitaViesti(t, { kello, alue, nyt: nyt * 1000 }));
  };
  const OHJE = 'Kävele lähtöalueelle, peli alkaa itse';
  assert.deepEqual(aja([[0, 10, 'muu'], [1, 10, 'lahto'], [2, 9, 'lahto'], [11, 0, 'lahto'], [12, 120, 'lahto'], [13, 119, 'kentta']]),
    [OHJE, 'Peli alkaa 10 s', 'Peli alkaa 9 s', 'Peli alkaa 0 s', '', '']);
  // maali kesken pelin, kerran; ohi hyppää 100 -> 10
  assert.deepEqual(aja([[0, 10, 'lahto'], [1, 120, 'lahto'], [20, 101, 'kentta'], [21, 100, 'maali'], [22, 10, 'maali'], [27, 10, 'maali'], [28, 10, 'muu']]),
    ['Peli alkaa 10 s', '', '', 'Pääsit maaliin.', 'Pääsit maaliin.', OHJE, OHJE]);
  // peli päättyy (54 -> 10) hetkeä ennen kuin hahmo näkyy maalissa
  assert.deepEqual(aja([[0, 120, 'lahto'], [66, 54, 'kentta'], [66.2, 10, 'kentta'], [66.7, 10, 'maali']]).slice(2), [OHJE, 'Pääsit maaliin.']);
  assert.deepEqual(aja([[0, 10, 'kentta'], [1, 10, 'maali']]), [OHJE, OHJE]);
  // maalialueella valmiiksi seisova ei saa maaliviestiä
  assert.deepEqual(aja([[0, 50, 'maali'], [1, 49, 'maali']]), ['', '']);
  // aika loppuu: kentällä olevalle
  assert.deepEqual(aja([[0, 2, 'lahto'], [1, 120, 'kentta'], [119, 2, 'kentta'], [120, 1, 'kentta'], [121, 0, 'kentta'], [123, 0, 'muu'], [127, 10, 'muu']]).slice(3),
    ['', 'Aika loppui.', 'Aika loppui.', OHJE]);
  assert.deepEqual(aja([[0, 120, 'muu'], [118, 1, 'muu'], [119, 0, 'muu']]), ['', '', '']);
  // lähtöalueelle koko pelin ajaksi jäänyt putoaa myös, joten hän näkee syyn
  assert.deepEqual(aja([[0, 120, 'lahto'], [119, 1, 'lahto'], [120, 0, 'lahto']]), ['', '', 'Aika loppui.']);
  // peli päättyy kohdassa 11 -> 10: kello seisoo
  assert.deepEqual(aja([[0, 120, 'muu'], [109, 11, 'muu'], [110, 10, 'muu'], [113, 10, 'muu']]), ['', '', '', OHJE]);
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
