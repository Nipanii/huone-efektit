'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const peli = require('../huoneet/1369-peli.js');
if (!process.env.SQUID_YDIN) throw new Error('Aseta SQUID_YDIN = pelipalvelimen kupla-squid.js:n polku');
const ydinMod = require(process.env.SQUID_YDIN);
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

function eteneAjanLoppuun(ydin, kello, maxMs = 180000) {
  let kulunut = 0;
  while (ydin.tila().aikaMs > 0 && kulunut < maxMs) {
    kello.advance(100);
    ydin.tikki();
    kulunut += 100;
  }
  assert.equal(ydin.tila().aikaMs, 0, 'kello ei ehtinyt loppua');
}

function odotaVaihe(ydin, kello, kohdeVaihe, maxMs = 20000) {
  let kulunut = 0;
  while (ydin.tila().vaihe !== kohdeVaihe && kulunut < maxMs) {
    kello.advance(100);
    ydin.tikki();
    kulunut += 100;
  }
  assert.equal(ydin.tila().vaihe, kohdeVaihe, `ei paasty vaiheeseen ${kohdeVaihe}`);
}

function luoRaakaYhteys(ydin, nimi, x, y, d = 0) {
  const saadut = [];
  const y_ = ydin.yhdista((t) => saadut.push(JSON.parse(t)));
  const laheta = (o) => y_.vastaanota(JSON.stringify(o));
  const hei = (lisat = {}) => laheta({ t: 'hei', nimi, x, y, d, vierailu: 'v-' + nimi, ...lisat });
  const kaikkien = (t) => saadut.filter((m) => m.t === t);
  const viimeinen = (t) => {
    const lista = kaikkien(t);
    return lista.length ? lista[lista.length - 1] : null;
  };
  return { saadut, laheta, hei, kaikkien, viimeinen, sulje: y_.sulje };
}

function luoClient({ userId = 1, nimi = 'P1', x = 4, y = 66, d = 0, ydin = null, kelloObj = null, katsojaLippu = '0' } = {}) {
  const kello = kelloObj || luoKello();
  const chatLahetetyt = [];
  const socketit = [];
  const ajastimet = new Map();
  let seuraavaTimerId = 1;
  const store = new Map([['squid1369Katsoja', katsojaLippu]]);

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
  furnit.set(peli.KELLO_ID, teeKaluste(peli.KELLO_ID, 10, { furniture_type_id: 3645 }, new Vec3(5, 4, 0)));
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
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
    },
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
    store,
    omaHahmo,
    socketit,
    chatLahetetyt,
    ajaIntervalit() { for (const t of ajastimet.values()) if (t.interval) t.fn(); },
    ajaTimeoutit() { for (const [id, t] of [...ajastimet.entries()]) if (!t.interval) { ajastimet.delete(id); t.fn(); } },
    viestirivi() { const el = elementit.find((x) => x.attrs['data-squid1369'] === 'viestirivi'); return el ? el.textContent : ''; },
    pois() { if (win.squid1369Peli) win.squid1369Peli.pois(); },
  };
}

test('yksi pelaaja ovella 4,66 kaynnistaa 15 s laskennan ja on heti mukana', () => {
  assert.equal(VAKIOT.LASKENTA_MS, 15000);
  assert.equal(peli.LASKENTA_S, 15);

  const kello = luoKello(10000);
  const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });
  const a = luoRaakaYhteys(ydin, 'Ovi', 4, 66);
  a.hei();

  assert.equal(ydin.tila().vaihe, 0);
  assert.equal(ydin.tila().laskentaKaynnissa, true, 'ovella oleva kaynnistaa laskennan');
  assert.equal(ydin.tila().jaljellaMs, 15000);

  eteneKello(ydin, kello, 14900);
  assert.equal(ydin.tila().vaihe, 0);
  eteneKello(ydin, kello, 100);
  assert.equal(ydin.tila().vaihe, 2, 'peli alkaa 15 s kohdalla');
  assert.equal(ydin.pelaajat.get('Ovi').mukana, true, 'ovella oleva on heti mukana');
});

test('kesken kierroksen tuleva on heti mukana (myos ovella 4,66)', () => {
  const kello = luoKello(10000);
  const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });
  const a = luoRaakaYhteys(ydin, 'A', 4, 66);
  a.hei();
  eteneKello(ydin, kello, VAKIOT.LASKENTA_MS);
  assert.equal(ydin.tila().vaihe, 2);

  const b = luoRaakaYhteys(ydin, 'B', 4, 66);
  b.hei();
  assert.equal(ydin.pelaajat.get('B').mukana, true, 'kesken tuleva on heti mukana');
});

test('aika loppuu viivan takana -> ammutaan, ja AIKA_AMPUU_LAHDOSSA=false sammuttaa sen', () => {
  assert.equal(VAKIOT.AIKA_AMPUU_LAHDOSSA, true);

  // Oletus: AIKA_AMPUU_LAHDOSSA = true -> viivan takana (ja ovella 4,66 / rivilla 54) ammutaan
  {
    const kello = luoKello(10000);
    const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });
    const lahto = luoRaakaYhteys(ydin, 'Lahto', 10, 53);
    const ovi = luoRaakaYhteys(ydin, 'Ovi', 4, 66);
    const taka = luoRaakaYhteys(ydin, 'Taka', 12, 54);
    lahto.hei(); ovi.hei(); taka.hei();
    eteneKello(ydin, kello, VAKIOT.LASKENTA_MS);
    assert.equal(ydin.tila().vaihe, 2);

    eteneAjanLoppuun(ydin, kello);
    odotaVaihe(ydin, kello, 0, 30000);
    const ammutut = new Set(lahto.kaikkien('laukaus').map((m) => m.kohdeNimi));
    assert.equal(ammutut.has('Lahto'), true, 'lahtoalueella oleva ammutaan ajan loppuessa');
    assert.equal(ammutut.has('Ovi'), true, 'ovella oleva ammutaan ajan loppuessa');
    assert.equal(ammutut.has('Taka'), true, 'takarivilla oleva ammutaan ajan loppuessa');
  }

  // AIKA_AMPUU_LAHDOSSA = false -> viivan takana olevaa ei ammuta
  const alkup = VAKIOT.AIKA_AMPUU_LAHDOSSA;
  VAKIOT.AIKA_AMPUU_LAHDOSSA = false;
  try {
    const kello = luoKello(10000);
    const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });
    const lahto = luoRaakaYhteys(ydin, 'Lahto', 10, 53);
    const kentta = luoRaakaYhteys(ydin, 'Kentta', 12, 53);
    lahto.hei(); kentta.hei();
    eteneKello(ydin, kello, VAKIOT.LASKENTA_MS);
    kentta.laheta({ t: 'sijainti', x: 12, y: 20, d: 0 });
    eteneAjanLoppuun(ydin, kello);
    odotaVaihe(ydin, kello, 0, 30000);
    const ammutut = new Set(lahto.kaikkien('laukaus').map((m) => m.kohdeNimi));
    assert.equal(ammutut.has('Lahto'), false, 'AIKA_AMPUU_LAHDOSSA=false suojaa viivan takana');
    assert.equal(ammutut.has('Kentta'), true, 'kentalla oleva ammutaan silti');
  } finally {
    VAKIOT.AIKA_AMPUU_LAHDOSSA = alkup;
  }
});

test('ei suojarajaa: liike viivan takana punaisella on rike, paikallaan seisova ei', () => {
  const kello = luoKello(10000);
  const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });
  const a = luoRaakaYhteys(ydin, 'A', 10, 53);
  const b = luoRaakaYhteys(ydin, 'B', 12, 53);
  a.hei(); b.hei();
  eteneKello(ydin, kello, VAKIOT.LASKENTA_MS);
  odotaVaihe(ydin, kello, 3);
  eteneKello(ydin, kello, VAKIOT.ARMO_MS + 100);

  a.laheta({ t: 'sijainti', x: 11, y: 53, d: 2, punaisella: true });
  const taka = luoRaakaYhteys(ydin, 'Taka', 14, 54);
  taka.hei();
  b.laheta({ t: 'sijainti', x: 12, y: 51, d: 0 }); // ylitys kentalle -> rike

  assert.equal(ydin.pelaajat.get('A').merkitty, true, 'viivan takana liike on rike');
  assert.equal(ydin.pelaajat.get('Taka').merkitty, false, 'kesken punaisen tullut, paikallaan seisova ei ole rikkonut');
  taka.laheta({ t: 'ele', ele: 'tanssi', punaisella: true });
  assert.equal(ydin.pelaajat.get('Taka').merkitty, true, 'ele odotusrivilla on rike');
  assert.equal(ydin.pelaajat.get('B').merkitty, true, 'kentalle astuminen punaisella on rike');
});

test('pelkka katsoja ei kaynnista pelia, hanta ei ammuta eika siirreta, ja peli pysahtyy kun vain katsojia', () => {
  const kello = luoKello(10000);
  const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });

  // Pelkkä katsoja clientin kautta (localStorage squid1369Katsoja = '1')
  const cKat = luoClient({ userId: 1, nimi: 'Botti', x: 10, y: 20, ydin, kelloObj: kello, katsojaLippu: '1' });
  try {
    cKat.socketit[0].open();
    const heiViesti = cKat.socketit[0].sent.find((m) => m.t === 'hei');
    assert.equal(heiViesti.katsoja, true, 'client lahettaa katsoja: true kun localStorage squid1369Katsoja = 1');
    assert.equal(ydin.tila().laskentaKaynnissa, false, 'pelkka katsoja ei kaynnista laskentaa');
    eteneKello(ydin, kello, 15000);
    assert.equal(ydin.tila().vaihe, 0, 'pelkka katsoja ei kaynnista pelia');

    // Oikea pelaaja liittyy -> peli alkaa
    const p1 = luoRaakaYhteys(ydin, 'P1', 4, 66);
    p1.hei();
    assert.equal(ydin.tila().laskentaKaynnissa, true);
    eteneKello(ydin, kello, VAKIOT.LASKENTA_MS);
    assert.equal(ydin.tila().vaihe, 2);

    // Kenttä tyhjenee pelien välissä: myös katsoja siirretään lähtöön (omistaja 30.12. 23:13), mutta häntä ei ammuta
    assert.equal(cKat.chatLahetetyt.some((m) => m.teksti === 'squid-43'), true, 'katsojakin siirretaan tauolla');
    assert.equal(ydin.pelaajat.get('Botti').mukana, false, 'katsoja ei ole mukana');

    eteneAjanLoppuun(ydin, kello);
    odotaVaihe(ydin, kello, 0, 30000);
    const ammutut = new Set(p1.kaikkien('laukaus').map((m) => m.kohdeNimi));
    assert.equal(ammutut.has('Botti'), false, 'katsojaa ei ammuta');
    assert.equal(ammutut.has('P1'), true, 'oikea pelaaja ammutaan');

    // Uusi kierros alkaa -> ainoa pelaaja lähtee -> vain katsoja jää -> peli pysähtyy
    eteneKello(ydin, kello, VAKIOT.VALI_MS);
    assert.equal(ydin.tila().vaihe, 2);
    p1.sulje();
    assert.equal(ydin.tila().vaihe, 0, 'peli pysahtyy kun huoneessa on vain katsojia');
    assert.equal(ydin.tila().laskentaKaynnissa, false);
  } finally {
    cKat.pois();
  }

  // Lippu luetaan jokaisen hein yhteydessä (katsoja -> ei-katsoja -> katsoja)
  {
    const kello2 = luoKello(10000);
    const ydin2 = luoYdin({ botitAlussa: false, kello: () => kello2.now(), arpa: () => 0 });
    const c = luoClient({ userId: 2, nimi: 'Vaihtaja', x: 4, y: 66, ydin: ydin2, kelloObj: kello2, katsojaLippu: '1' });
    try {
      c.socketit[0].open();
      assert.equal(c.socketit[0].sent.find((m) => m.t === 'hei').katsoja, true);
      assert.equal(ydin2.tila().laskentaKaynnissa, false);

      c.socketit[0].close();
      c.store.set('squid1369Katsoja', '0');
      c.ajaTimeoutit();
      const ws2 = c.socketit[1];
      ws2.open();
      assert.equal(ws2.sent.find((m) => m.t === 'hei').katsoja, undefined);
      assert.equal(ydin2.tila().laskentaKaynnissa, true, 'ilman katsojalippua kaynnistaa pelin');
    } finally {
      c.pois();
    }
  }
});

test('kierros toistuu automaattisesti 20 s valilla ja ammuttu heraa vasta seuraavan pelin alkaessa', () => {
  const kello = luoKello(10000);
  const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });
  const a = luoRaakaYhteys(ydin, 'A', 4, 66);
  a.hei();
  luoRaakaYhteys(ydin, 'B', 6, 66).hei(); // kaksi pelaajaa: yksin kuollut saisi uuden pelin jo 10 s päästä

  eteneKello(ydin, kello, VAKIOT.LASKENTA_MS);
  assert.equal(ydin.tila().vaihe, 2);

  eteneAjanLoppuun(ydin, kello);
  odotaVaihe(ydin, kello, 0, 30000);
  assert.equal(ydin.tila().vaihe, 0);
  assert.equal(ydin.tila().laskentaKaynnissa, true, 'uusi laskenta kaynnistyy heti kierroksen jalkeen');
  assert.equal(ydin.tila().jaljellaMs, 20000);
  assert.equal(ydin.pelaajat.get('A').makaa, true, 'ammuttu makaa tauon ajan');
  const nousut = () => a.kaikkien('nouse').length;
  const ennen = nousut();

  eteneKello(ydin, kello, VAKIOT.VALI_MS - VAKIOT.HERAA_ENNEN_MS - 200);
  assert.equal(nousut(), ennen, 'makaa viela 10,2 s ennen pelia');
  assert.equal(ydin.pelaajat.get('A').makaa, true);
  eteneKello(ydin, kello, 200);
  assert.equal(ydin.tila().vaihe, 0);
  assert.equal(nousut(), ennen + 1, 'heraa 10 s ennen seuraavaa pelia');
  assert.equal(ydin.pelaajat.get('A').makaa, false);
  eteneKello(ydin, kello, VAKIOT.HERAA_ENNEN_MS);
  assert.equal(ydin.tila().vaihe, 2, 'toinen kierros alkaa 20 s kuluttua');
  assert.equal(nousut(), ennen + 2, 'kävelyn vapautus varmistetaan pelin alkaessa');
  assert.equal(ydin.pelaajat.get('A').makaa, false);
  assert.equal(ydin.pelaajat.get('A').mukana, true, 'viivan takana herannyt on heti mukana');
});

test('vartija ja loungessa oleva eivat ole mukana eivatka kaynnista pelia', () => {
  const kello = luoKello(10000);
  const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });
  const l = luoRaakaYhteys(ydin, 'Loungessa', 46, 7);
  const m = luoRaakaYhteys(ydin, 'Muurilla', 0, 12);
  l.hei(); m.hei();
  assert.equal(ydin.tila().laskentaKaynnissa, false, 'lounge/muuri ei kaynnista pelia');

  // Annetaan pelaajalle voittaja-tila ja vartija-rooli
  const v = luoRaakaYhteys(ydin, 'Vartija', 4, 66);
  v.hei();
  eteneKello(ydin, kello, VAKIOT.LASKENTA_MS);
  v.laheta({ t: 'sijainti', x: 10, y: 8, d: 0 }); // maali -> voittaja
  v.laheta({ t: 'sijainti', x: 46, y: 7, d: 0 }); // lounge
  v.laheta({ t: 'vartija', paalla: true });
  v.laheta({ t: 'sijainti', x: 0, y: 12, d: 0 }); // parveke
  assert.equal(ydin.pelaajat.get('Vartija').vartija, true);

  // Odotetaan kierroksen loppumista -> vain loungessa/muurilla olevat vartijat/katsojat -> ei uutta kierrosta
  eteneKello(ydin, kello, 1000);
  assert.equal(ydin.tila().vaihe, 0);
  assert.equal(ydin.tila().laskentaKaynnissa, false, 'vain lounge/muuri/vartija -> ei laskentaa');
});

test('viestit: laskennan aikana mukana, viivan takana liikunta+aika, ei lahtoaluekehotusta eika turvalupausta', () => {
  const t = peli.luoViestiTila();
  const laskenta = peli.paivitaViesti(t, { vaihe: 0, laskentaKaynnissa: true, kello: 10, alue: 'muu', nyt: 0, yhteysAuki: true });
  assert.match(laskenta, /mukana/i);
  assert.match(laskenta, /peli alkaa/i);
  assert.doesNotMatch(laskenta, /lähtöalue/i);
  assert.equal(/[\u2013\u2014]/.test(laskenta), false, 'ei ajatusviivoja');

  const lahto = peli.paivitaViesti(t, { vaihe: 2, laskentaKaynnissa: false, kello: 50, alue: 'lahto', nyt: 1000, yhteysAuki: true });
  assert.match(lahto, /älä liiku/i);
  assert.match(lahto, /maaliin/i);
  assert.match(lahto, /aika/i);
  assert.doesNotMatch(lahto, /turvassa/i);
  assert.equal(/[\u2013\u2014]/.test(lahto), false, 'ei ajatusviivoja');

  const aikaLoppu = peli.paivitaViesti(t, { vaihe: 0, laskentaKaynnissa: false, kello: 10, alue: 'lahto', nyt: 2000, yhteysAuki: true });
  assert.doesNotMatch(aikaLoppu, /turvassa/i);
  assert.equal(/[\u2013\u2014]/.test(aikaLoppu), false, 'ei ajatusviivoja');
});
