'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const peli = require('../huoneet/1369-peli.js');
if (!process.env.SQUID_YDIN) throw new Error('Aseta SQUID_YDIN = pelipalvelimen kupla-squid.js:n polku');
const { luoYdin, VAKIOT: YDIN_VAKIOT } = require(process.env.SQUID_YDIN);
YDIN_VAKIOT.LIIKE_MIN_MS = 0; // testien hahmot seisovat: nukke ei jää odottamaan liikettä

const PELI_KOODI = fs.readFileSync(path.join(__dirname, '..', 'huoneet', '1369-peli.js'), 'utf8');
const LATAKKO_KOODI = fs.readFileSync(path.join(__dirname, '..', 'huoneet', '1369.js'), 'utf8');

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

function luoSelainClient({
  userId = 1,
  nimi = 'Pelaaja1',
  x = 12,
  y = 39,
  d = 0,
  ydin = null,
  mobiili = false,
  kangas = null,
  geo = null,
  moveBlocked = false,
  areaSelectionManager = null,
  localStorage = null,
  AudioContext = null,
  Audio = null,
  alkuNukke = 0,
  alkuKello = 30,
  alkuSniperit = null,
  kelloObj = null,
  lataaVeri = false,
  palvelimet = ['wss://testi.local/squid/1369/ws'],
} = {}) {
  const kello = kelloObj || luoKello();
  const chatLahetetyt = [];
  const handleMenneet = [];
  const offsetKutsut = [];
  const floorAdded = new Map();
  const elementit = [];
  const ajastimet = new Map();
  const rafit = new Map();
  const avatutSocketit = [];
  let seuraavaTimerId = 1;
  let seuraavaRafId = 1;

  const alkuperainenHandle = function (...viestit) {
    for (const v of viestit) handleMenneet.push(v);
  };
  const yhteys = {
    _cryptoState: {},
    handleMessages: alkuperainenHandle,
  };

  const omaHahmo = {
    id: 1,
    type: 'user',
    _loc: new Vec3(x, y, 0.5),
    _dir: new Vec3(d * 45, 0, 0),
    getLocation() { return this._loc; },
    getDirection() { return this._dir; },
    move(nx, ny, nz = this._loc.z) { this._loc = new Vec3(nx, ny, nz); },
    turn(nd) { this._dir = new Vec3(nd * 45, 0, 0); },
  };

  const toinenHahmo = {
    id: 2,
    type: 'user',
    _loc: new Vec3(14, 39, 0.5),
    _dir: new Vec3(0, 0, 0),
    getLocation() { return this._loc; },
    getDirection() { return this._dir; },
  };

  const hahmot = [omaHahmo, toinenHahmo];
  const userDataMap = new Map([
    [1, { name: nimi, webID: userId }],
    [2, { name: 'Toinen', webID: 999 }],
  ]);

  const session = {
    ownRoomIndex: 1,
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
  furnit.set(peli.KELLO_ID, teeKaluste(peli.KELLO_ID, alkuKello, { furniture_type_id: 3645 }, new Vec3(5, 4, 0)));
  furnit.set(peli.NUKKE_ID, teeKaluste(peli.NUKKE_ID, alkuNukke, {}, new Vec3(19, 5, 0)));
  for (const sid of peli.SNIPERIT) {
    const alkup = alkuSniperit && alkuSniperit.has(sid) ? alkuSniperit.get(sid) : peli.SNIPERI_LEPO;
    furnit.set(sid, teeKaluste(sid, alkup, {}, new Vec3(24, 12, 0)));
  }

  const roomEngine = {
    activeRoomId: peli.HUONE,
    moveBlocked,
    areaSelectionManager,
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
      if (cat === 10) return [...furnit.values(), ...floorAdded.values()];
      if (cat === 100) return hahmot;
      return [];
    },
    addFurnitureFloorByTypeName: (rid, id, typeName, loc, dir, state) => {
      if (rid !== peli.HUONE) return false;
      floorAdded.set(id, { id, typeName, loc, dir, state });
      return true;
    },
    removeRoomObjectFloor: (rid, id) => {
      if (rid !== peli.HUONE) return false;
      return floorAdded.delete(id);
    },
    getRoomInstanceRenderingCanvas: (rid, cid) => (rid === peli.HUONE && cid === 1 ? kangas : null),
    getRoomInstanceGeometry: (rid, cid) => (rid === peli.HUONE && cid === 1 ? geo : null),
    getRoomInstanceRenderingCanvasOffset: (rid, cid) => (
      rid === peli.HUONE && cid === 1 && kangas
        ? { x: kangas.screenOffsetX, y: kangas.screenOffsetY }
        : null
    ),
    setRoomInstanceRenderingCanvasOffset: (rid, cid, pt) => {
      if (rid !== peli.HUONE || cid !== 1 || !kangas || !pt) return false;
      offsetKutsut.push({ x: Math.trunc(pt.x), y: Math.trunc(pt.y) });
      kangas.screenOffsetX = Math.trunc(pt.x);
      kangas.screenOffsetY = Math.trunc(pt.y);
      return true;
    },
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
      this.readyState = 0; // CONNECTING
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
    close() {
      this.drop();
    }
  }

  const windowObj = {
    NitroDevTools: { roomEngine },
    S1369_PALVELIMET: palvelimet,
    localStorage,
    AudioContext,
    Audio,
    matchMedia: (q) => ({ matches: q === '(max-width: 768px)' ? Boolean(mobiili) : false }),
  };

  const kuplaObj = { roomId: () => peli.HUONE };
  const dateObj = Object.create(Date);
  dateObj.now = () => kello.now();

  const sandbox = {
    window: windowObj,
    document,
    kupla: kuplaObj,
    roomEngine,
    WebSocket: FakeWebSocket,
    Date: dateObj,
    Math,
    Number,
    String,
    Boolean,
    Set,
    Map,
    Array,
    Object,
    JSON,
    console,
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

  if (lataaVeri) {
    vm.runInNewContext(`(function(kupla){\n${LATAKKO_KOODI}\n})(kupla)`, sandbox, { filename: 'huoneet/1369.js' });
  }
  const cleanup = vm.runInNewContext(`(function(kupla){\n${PELI_KOODI}\n})(kupla)`, sandbox, { filename: 'huoneet/1369-peli.js' });

  const ajaIntervalit = () => {
    for (const t of [...ajastimet.values()]) {
      if (t.kind === 'interval' && ajastimet.has) t.fn();
    }
  };
  const ajaRafit = () => {
    const lista = [...rafit.entries()];
    rafit.clear();
    for (const [, fn] of lista) fn();
  };
  const ajaTimeoutit = () => {
    const nyt = kello.now();
    for (const [id, t] of [...ajastimet.entries()]) {
      if (t.kind === 'timeout' && t.runAt <= nyt) {
        ajastimet.delete(id);
        t.fn();
      }
    }
  };
  const haeViestirivi = () => body.children.find((el) => el.getAttribute('data-squid1369') === 'viestirivi') || null;
  const haeAaniNappi = () => body.children.find((el) => el.className === 's1369-mykka') || null;

  return {
    window: windowObj,
    roomEngine,
    yhteys,
    alkuperainenHandle,
    omaHahmo,
    furnit,
    floorAdded,
    chatLahetetyt,
    handleMenneet,
    offsetKutsut,
    ajastimet,
    rafit,
    avatutSocketit,
    kello,
    body,
    haeViestirivi,
    haeAaniNappi,
    ajaIntervalit,
    ajaRafit,
    ajaTimeoutit,
    cleanup,
  };
}

// ---- Yksikkötestit

test('eleiden tulkinta kattaa kaikki speksatut eleet ja asennonmuutokset', () => {
  const m = peli.luoEleMuisti();
  assert.deepEqual(peli.tulkkaaEle({ unitId: 1, danceId: 1 }, m), [{ unitId: 1, ele: 'tanssi' }]);
  assert.deepEqual(peli.tulkkaaEle({ unitId: 1, danceId: 1 }, m), []);
  assert.deepEqual(peli.tulkkaaEle({ unitId: 1, danceId: 0 }, m), [{ unitId: 1, ele: 'tanssi_loppu' }]);
  assert.deepEqual(peli.tulkkaaEle({ unitId: 2, expression: 1 }, m), [{ unitId: 2, ele: 'heilutus' }]);
  assert.deepEqual(peli.tulkkaaEle({ unitId: 2, expression: 2 }, m), [{ unitId: 2, ele: 'suukko' }]);
  assert.deepEqual(peli.tulkkaaEle({ unitId: 2, expression: 3 }, m), [{ unitId: 2, ele: 'nauru' }]);
  assert.deepEqual(peli.tulkkaaEle({ unitId: 2, expression: 7 }, m), [{ unitId: 2, ele: 'kunnioitus' }]);
  assert.deepEqual(peli.tulkkaaEle({ unitId: 2, expression: 67 }, m), [{ unitId: 2, ele: '67' }]);
  assert.deepEqual(peli.tulkkaaEle({ statuses: [{ id: 3, actions: [{ action: 'sign' }] }] }, m), [{ unitId: 3, ele: 'kyltti' }]);
  assert.deepEqual(peli.tulkkaaEle({ statuses: [{ id: 3, actions: [{ action: 'sit' }] }] }, m), [{ unitId: 3, ele: 'istuminen' }]);
  assert.deepEqual(peli.tulkkaaEle({ statuses: [{ id: 3, actions: [{ action: 'lay' }] }] }, m), [{ unitId: 3, ele: 'makuu' }]);
  assert.deepEqual(peli.tulkkaaEle({ statuses: [{ id: 3, actions: [] }] }, m), [{ unitId: 3, ele: 'nousu' }]);
  assert.deepEqual(peli.tulkkaaEle({ message: 'moi', roomIndex: 1 }, m), []);
});

test('!restart, !lounge ja !sniper: vain sallituille', () => {
  assert.equal(peli.tulkkaaTestikomento('!restart', 245), 'restart');
  assert.equal(peli.tulkkaaTestikomento(' !SNIPER ', 282), 'sniper');
  assert.equal(peli.tulkkaaTestikomento('!lounge', 245), 'lounge');
  assert.equal(peli.tulkkaaTestikomento('!scope', 245), 'scope');
  assert.equal(peli.tulkkaaTestikomento('!scope', 999), null);
  assert.equal(peli.tulkkaaTestikomento('!sniper', 999), null);
  assert.equal(peli.tulkkaaTestikomento('sniper', 245), null);
  assert.equal(peli.tulkkaaTestikomento('toString', 245), null);
});

test('!lopeta: vain sallittu userId [245, 282] ja vain pelin aikana', () => {
  assert.equal(peli.onkoLopetaKomento('!lopeta', 245, 2), true);
  assert.equal(peli.onkoLopetaKomento(' !LOPETA ', 282, 3), true);
  assert.equal(peli.onkoLopetaKomento('!lopeta', 245, 0), false);
  assert.equal(peli.onkoLopetaKomento('!lopeta', 999, 2), false);
  assert.equal(peli.onkoLopetaKomento('hei', 245, 2), false);
});

test('piilokomento: vain oman squid-43-kaiun tunnistus palauttaa true', () => {
  assert.equal(peli.onkoOmaPiiloKaiku({ message: 'squid-43', roomIndex: 1 }, 1), true);
  assert.equal(peli.onkoOmaPiiloKaiku({ message: ' SQUID-43 ', roomIndex: 1 }, 1), true);
  assert.equal(peli.onkoOmaPiiloKaiku({ message: 'squid-43', roomIndex: 2 }, 1), false);
  assert.equal(peli.onkoOmaPiiloKaiku({ message: 'moi', roomIndex: 1 }, 1), false);
});

test('viestirivi: laskenta, kesken tulija, aika loppui ja yhteys katkesi', () => {
  const t = peli.luoViestiTila();
  assert.equal(peli.paivitaViesti(t, { vaihe: 0, laskentaKaynnissa: false, kello: 10, alue: 'kentta', nyt: 0, yhteysAuki: true }), '');
  assert.equal(peli.paivitaViesti(t, { vaihe: 0, laskentaKaynnissa: true, kello: 9, alue: 'lahto', nyt: 1000, yhteysAuki: true }), 'Olet mukana. Peli alkaa 9 s');
  assert.equal(peli.paivitaViesti(t, { vaihe: 0, laskentaKaynnissa: true, kello: 8, alue: 'kentta', nyt: 2000, yhteysAuki: true }), 'Olet mukana. Peli alkaa 8 s');
  assert.equal(peli.paivitaViesti(t, { vaihe: 2, laskentaKaynnissa: false, kello: 120, alue: 'kentta', nyt: 3000, yhteysAuki: true }), '');
  assert.equal(peli.paivitaViesti(t, { vaihe: 0, laskentaKaynnissa: false, kello: 10, alue: 'kentta', nyt: 4000, yhteysAuki: true }), '', 'aikaa oli jäljellä');
  peli.paivitaViesti(t, { vaihe: 1, laskentaKaynnissa: false, kello: 0, alue: 'kentta', nyt: 4200, yhteysAuki: true });
  assert.equal(peli.paivitaViesti(t, { vaihe: 0, laskentaKaynnissa: false, kello: 10, alue: 'kentta', nyt: 4500, yhteysAuki: true }), 'Aika loppui.');
  assert.equal(peli.paivitaViesti(t, { vaihe: 0, laskentaKaynnissa: false, kello: 10, alue: 'kentta', nyt: 5000, yhteysAuki: false }), 'Yhteys peliin katkesi, yhdistetään uudelleen');

  const t2 = peli.luoViestiTila();
  assert.equal(peli.paivitaViesti(t2, { vaihe: 2, laskentaKaynnissa: false, kello: 90, alue: 'kentta', nyt: 1000, yhteysAuki: true }), 'Olet mukana.');
});

test('kävelylukko: avataan kerran käynnistyessä', () => {
  let deact = 0;
  const c = luoSelainClient({
    moveBlocked: true,
    areaSelectionManager: { deactivate: () => { deact++; } },
  });
  assert.equal(c.roomEngine.moveBlocked, false);
  assert.equal(deact, 1);
  c.cleanup();
});

// ---- Integrointitestit oikean kupla-squid.js-ytimen kanssa

test('integrointi: koko peli 3 clientilla (laskenta, vihreä, punainen, putoaminen + veri, maali, uusi kierros)', () => {
  const kello = luoKello(10000);
  const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });

  const c1 = luoSelainClient({ userId: 10, nimi: 'Aino', x: 10, y: 53, ydin, kelloObj: kello, lataaVeri: true });
  const c2 = luoSelainClient({ userId: 11, nimi: 'Mikko', x: 12, y: 53, ydin, kelloObj: kello, lataaVeri: true });
  const c3 = luoSelainClient({ userId: 12, nimi: 'Sara', x: 14, y: 53, ydin, kelloObj: kello, lataaVeri: true });

  for (const c of [c1, c2, c3]) c.avatutSocketit[0].open();

  // Laskenta alkoi heti kun pelaajat olivat lähdössä
  assert.equal(c1.window.squid1369Peli.vaihe(), 0);
  assert.match(c1.haeViestirivi().textContent, /Peli alkaa/);

  // 30 s eteenpäin -> kierros alkaa (vaihe 2, vihreä)
  kello.advance(30000);
  ydin.tikki();
  assert.equal(c1.window.squid1369Peli.vaihe(), 2);
  assert.equal(c1.furnit.get(peli.NUKKE_ID).getState(), 0);
  assert.equal(c1.furnit.get(peli.KELLO_ID).getState(), 40);

  // Vihreällä Aino ja Sara liikkuvat kentälle, Mikko jää kentälle
  c1.omaHahmo.move(10, 20);
  c2.omaHahmo.move(12, 22);
  c3.omaHahmo.move(14, 20);
  for (const c of [c1, c2, c3]) c.ajaIntervalit();

  // Vihreä -> punainen (arpa = 0 => VIHREA_MIN_MS = LAULU_KESTO_MS + VIHREA_VIIVE_MIN_MS = 5083 ms)
  kello.advance((ydin.vaiheMs ? ydin.vaiheMs() : ydin.tila().jaljellaMs));
  ydin.tikki();
  assert.equal(c1.window.squid1369Peli.vaihe(), 3);
  assert.equal(c1.furnit.get(peli.NUKKE_ID).getState(), 1);

  // Armon (1000 ms) jälkeen Mikko liikkuu punaisella
  kello.advance(1100);
  ydin.tikki();
  c2.omaHahmo.move(12, 21);
  c2.ajaIntervalit();

  // Punainen loppuu (PUNAINEN_MIN_MS = 2500 ms) -> ampumisvaihe (vaihe 1)
  kello.advance(1500);
  ydin.tikki();
  assert.equal(c1.window.squid1369Peli.vaihe(), 1);
  // Kaikki vartijat pitävät kiväärin ylhäällä punaisesta vihreään
  const tahtaavat = peli.SNIPERIT.filter((id) => c1.furnit.get(id).getState() === peli.SNIPERI_AMP);
  assert.equal(tahtaavat.length, peli.SNIPERIT.length);

  // Tähtäys ohi (TAHTAYS_MIN_MS = 1500 ms) -> laukaus + veri + Mikko jää makaamaan ('squid-kaadu')
  kello.advance(1500);
  ydin.tikki();
  assert.equal(c2.chatLahetetyt.filter((m) => m.teksti === 'squid-kaadu').length, 1);
  assert.equal(c1.floorAdded.size, 4, 'c1 piirsi 4 verilätäkköä laukaus-viestistä');
  assert.equal(c2.floorAdded.size, 4, 'c2 piirsi 4 verilätäkköä laukaus-viestistä');
  // Nukke tuijottaa hetken laukauksen jälkeen ennen kuin kääntyy pois.
  kello.advance(2500);
  ydin.tikki();
  for (let i = 0; i < 300 && ydin.tila().vaihe === 1; i++) { kello.advance(100); ydin.tikki(); }
  assert.equal(c1.window.squid1369Peli.vaihe(), 2, 'Peli palasi vihreälle');

  // Aino ja Sara maaliin -> jäävät maaliin odottamaan (eivät teleporttaa heti loungeen)
  c1.omaHahmo.move(10, 8);
  c1.ajaIntervalit();
  assert.equal(c1.haeViestirivi().textContent, 'Pääsit maaliin. Odota kierroksen loppua tai mene seinän ovesta.');
  assert.equal(c1.chatLahetetyt.filter((m) => m.teksti === 'squid-lounge').length, 0, 'Voittaja jää maaliin eikä saa heti squid-loungea');

  c3.omaHahmo.move(14, 8);
  c3.ajaIntervalit();
  assert.equal(c3.haeViestirivi().textContent, 'Pääsit maaliin. Odota kierroksen loppua tai mene seinän ovesta.');
  assert.equal(c3.chatLahetetyt.filter((m) => m.teksti === 'squid-lounge').length, 0);

  // Aino ja Sara menevät seinän ovesta [6,6] -> saavat squid-lounge ja kierros päättyy -> Mikko nousee ja siirtyy riville 54
  c1.omaHahmo.move(28, 6);
  c1.ajaIntervalit();
  assert.equal(c1.chatLahetetyt.filter((m) => m.teksti === 'squid-lounge').length, 1);
  assert.equal(c1.window.squid1369Peli.vaihe(), 2, 'Kierros jatkuu vielä kun Sara odottaa maalissa');

  c3.omaHahmo.move(28, 6);
  c3.ajaIntervalit();
  assert.equal(c3.chatLahetetyt.filter((m) => m.teksti === 'squid-lounge').length, 1);

  ydin.tikki();
  assert.equal(c1.window.squid1369Peli.vaihe(), 0);
  const nousut = () => c2.chatLahetetyt.slice(kuollut()).filter((m) => m.teksti === 'squid-nouse').length;
  const kuollut = () => c2.chatLahetetyt.findIndex((m) => m.teksti === 'squid-kaadu');
  assert.ok(kuollut() >= 0);
  assert.equal(nousut(), 0, 'nousee vasta lähdössä');
  c2.omaHahmo.move(10, 54);
  c2.ajaIntervalit();
  const heratessa = nousut();
  assert.ok(heratessa >= 1, 'kesken pelin kuollut herää heti pelin loppuessa');

  // Uusi kierros alkaa -> Mikko herää ja siirtyy lähtöön, veret tyhjenevät
  c1.omaHahmo.move(10, 53);
  c1.ajaIntervalit();
  kello.advance(30000);
  ydin.tikki();
  assert.equal(c1.window.squid1369Peli.vaihe(), 2);
  assert.equal(nousut(), heratessa + 1, 'kävelyn vapautus varmistetaan pelin alkaessa');
  assert.equal(c2.chatLahetetyt.some((m) => m.teksti === 'squid-43'), true);
  assert.equal(c1.floorAdded.size, 0, 'Uusi kierros tyhjensi edellisen kierroksen veret');

  c1.cleanup();
  c2.cleanup();
  c3.cleanup();
});

test('integrointi: oman squid-43-kaiun nieleminen, toisen viesti ja oma muu puhe näkyvät', () => {
  const c = luoSelainClient({ userId: 10, nimi: 'Aino' });
  c.yhteys.handleMessages(
    { parser: { message: 'squid-43', roomIndex: 1 } }, // oma kaiku -> niellään
    { parser: { message: 'squid-43', roomIndex: 2 } }, // toisen pelaajan -> näkyy
    { parser: { message: 'moi kaikki', roomIndex: 1 } }, // oma muu puhe -> näkyy
  );
  assert.equal(c.handleMenneet.length, 2);
  assert.equal(c.handleMenneet[0].parser.roomIndex, 2);
  assert.equal(c.handleMenneet[0].parser.message, 'squid-43');
  assert.equal(c.handleMenneet[1].parser.roomIndex, 1);
  assert.equal(c.handleMenneet[1].parser.message, 'moi kaikki');
  c.cleanup();
});

test('integrointi: samaa siirry-käskyä ei lähetetä uudelleen 1500 ms sisällä', () => {
  const kello = luoKello(10000);
  const c = luoSelainClient({ userId: 10, nimi: 'Aino', kelloObj: kello });
  const ws = c.avatutSocketit[0];
  ws.open();

  ws.onmessage({ data: JSON.stringify({ t: 'siirry', kohde: 'pudotus' }) });
  assert.equal(c.chatLahetetyt.length, 1);

  kello.advance(1000);
  ws.onmessage({ data: JSON.stringify({ t: 'siirry', kohde: 'pudotus' }) });
  assert.equal(c.chatLahetetyt.length, 1, 'Ei uudelleenlähetystä ennen 1,5 s');

  kello.advance(500);
  ws.onmessage({ data: JSON.stringify({ t: 'siirry', kohde: 'pudotus' }) });
  assert.equal(c.chatLahetetyt.length, 2, '1,5 s jälkeen uudelleenlähetys sallittu');

  c.cleanup();
});

test('integrointi: yhteyden katko ja paluu (teksti, nukke lepotilaan, kukaan ei putoa)', () => {
  const kello = luoKello(10000);
  const ydin = luoYdin({ botitAlussa: false, kello: () => kello.now(), arpa: () => 0 });
  const c1 = luoSelainClient({ userId: 10, nimi: 'Aino', x: 10, y: 53, ydin, kelloObj: kello });
  const c2 = luoSelainClient({ userId: 11, nimi: 'Mikko', x: 12, y: 53, ydin, kelloObj: kello });
  c1.avatutSocketit[0].open();
  c2.avatutSocketit[0].open();

  // Peli käyntiin ja punaiselle
  kello.advance(30000);
  ydin.tikki();
  kello.advance((ydin.vaiheMs ? ydin.vaiheMs() : ydin.tila().jaljellaMs));
  ydin.tikki();
  assert.equal(c1.furnit.get(peli.NUKKE_ID).getState(), 1);
  assert.equal(c2.furnit.get(peli.NUKKE_ID).getState(), 1);

  // Katkaistaan c1:n yhteys (c2 pysyy huoneessa joten peli jatkuu)
  c1.avatutSocketit[0].drop();
  assert.equal(c1.window.squid1369Peli.yhteysAuki, false);
  assert.equal(c1.haeViestirivi().textContent, 'Yhteys peliin katkesi, yhdistetään uudelleen');
  assert.equal(c1.furnit.get(peli.NUKKE_ID).getState(), 0, 'Nukke jäi lepotilaan');
  assert.equal(c1.chatLahetetyt.filter((m) => m.teksti !== peli.PIILO_PORTTI_AUKI && m.teksti !== peli.PIILO_PORTTI_KIINNI && m.teksti !== peli.PIILO_NOUSE).length, 0, 'Kukaan ei putoa katkon aikana');

  // Uudelleenyhdistys 5 s päästä
  kello.advance(peli.UUDELLEEN_MS);
  c1.ajaTimeoutit();
  assert.equal(c1.avatutSocketit.length, 2);
  c1.avatutSocketit[1].open();
  assert.equal(c1.window.squid1369Peli.yhteysAuki, true);
  assert.equal(c1.furnit.get(peli.NUKKE_ID).getState(), 1, 'Tila palautui palvelimelta');

  c1.cleanup();
  c2.cleanup();
});

test('purku pois() palauttaa kalusteiden tilat, koukut, yhteyden ja ajastimet', () => {
  const alkuSniperit = new Map([[peli.SNIPERIT[0], peli.SNIPERI_LEPO]]);
  const c = luoSelainClient({ userId: 10, nimi: 'Aino', alkuNukke: 0, alkuKello: 30, alkuSniperit });
  const ws = c.avatutSocketit[0];
  ws.open();
  ws.onmessage({ data: JSON.stringify({ t: 'tila', vaihe: 3, nukke: 1, laskentaKaynnissa: false, aikaMs: 95000, jaljellaMs: 2000, sniperit: [peli.SNIPERIT[0]], pelaajat: [] }) });

  assert.equal(c.furnit.get(peli.NUKKE_ID).getState(), 1);
  assert.equal(c.furnit.get(peli.KELLO_ID).getState(), 95);
  assert.equal(c.furnit.get(peli.SNIPERIT[0]).getState(), peli.SNIPERI_AMP);
  assert.notEqual(c.yhteys.handleMessages, c.alkuperainenHandle);

  c.window.squid1369Peli.pois();

  assert.equal(c.furnit.get(peli.NUKKE_ID).getState(), 0, 'Nuken tila palautettu');
  assert.equal(c.furnit.get(peli.KELLO_ID).getState(), 30, 'Kellon tila palautettu');
  assert.equal(c.furnit.get(peli.SNIPERIT[0]).getState(), peli.SNIPERI_LEPO, 'Sniperin tila palautettu');
  assert.equal(c.yhteys.handleMessages, c.alkuperainenHandle, 'handleMessages palautettu');
  assert.equal(ws.closed, true, 'WebSocket suljettu');
  assert.equal(c.ajastimet.size, 0, 'Ajastimet peruttu');
  assert.equal(c.rafit.size, 0, 'rAF peruttu');
  assert.equal(c.haeViestirivi(), null, 'Viestirivi poistettu');
  assert.equal(c.haeAaniNappi(), null, 'Mykistysnappi poistettu');
  assert.equal(c.window.squid1369Peli, undefined);
});

// ---- Mobiilikamera

function luoKangasJaGeo({ width = 400, height = 800, scale = 1, offsetX = 0, offsetY = 0 } = {}) {
  const kangas = { width, height, _width: width, _height: height, scale, screenOffsetX: offsetX, screenOffsetY: offsetY };
  const geo = { getScreenPosition: (pos) => ({ x: pos.x * 32, y: pos.y * 16 }) };
  return { kangas, geo };
}

test('mobiilikamera a) keskittyy hahmoon heti ja seuraa liikettä', () => {
  const { kangas, geo } = luoKangasJaGeo();
  const c = luoSelainClient({ mobiili: true, kangas, geo, x: 10, y: 39 });
  assert.equal(c.offsetKutsut.length, 1);
  c.omaHahmo.move(10, 35);
  c.ajaRafit();
  assert.equal(c.offsetKutsut.length, 2);
  c.cleanup();
});

test('mobiilikamera b) paikallaan raahaus säilyy ja kamera palaa kun hahmo liikkuu', () => {
  const { kangas, geo } = luoKangasJaGeo();
  const c = luoSelainClient({ mobiili: true, kangas, geo, x: 10, y: 39 });
  const alku = c.offsetKutsut.length;
  kangas.screenOffsetX = 123;
  kangas.screenOffsetY = 456;
  c.ajaRafit();
  assert.equal(c.offsetKutsut.length, alku);
  c.omaHahmo.move(11, 39);
  c.ajaRafit();
  assert.equal(c.offsetKutsut.length, alku + 1);
  c.cleanup();
});

test('mobiilikamera c) tietokoneella ei siirrä kameraa', () => {
  const { kangas, geo } = luoKangasJaGeo();
  const c = luoSelainClient({ mobiili: false, kangas, geo, x: 10, y: 39 });
  c.omaHahmo.move(12, 30);
  c.ajaRafit();
  assert.equal(c.offsetKutsut.length, 0);
  c.cleanup();
});

// ---- Äänet ja mykistysnappi

function luoFakeAudioContext() {
  const tila = { closed: false, laukaukset: 0, kaannokset: 0 };
  class FakeAC {
    constructor() {
      this.state = 'running';
      this.currentTime = 0;
      this.sampleRate = 22050;
      this.destination = {};
    }
    resume() { return Promise.resolve(); }
    close() { tila.closed = true; return Promise.resolve(); }
    createGain() {
      return {
        gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
        disconnect() {},
      };
    }
    createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
    createBufferSource() { return { buffer: null, connect() {}, disconnect() {}, start() { tila.laukaukset++; }, stop() {} }; }
    createBiquadFilter() { return { type: '', frequency: { setValueAtTime() {} }, Q: { setValueAtTime() {} }, connect() {}, disconnect() {} }; }
    createOscillator() {
      return {
        type: '',
        frequency: { setValueAtTime(f) { if (f === 520) tila.kaannokset++; }, exponentialRampToValueAtTime() {} },
        connect() {},
        disconnect() {},
        start() {},
        stop() {},
      };
    }
  }
  return { FakeAC, tila };
}

test('äänet: mykistysnappi, tallennus, laukaus-viesti, nuken kääntyminen ja pois()', () => {
  const store = new Map();
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };
  const { FakeAC, tila } = luoFakeAudioContext();
  const c = luoSelainClient({ localStorage, AudioContext: FakeAC });
  const nappi = c.haeAaniNappi();
  assert.ok(nappi);
  assert.ok(String(nappi.innerHTML || '').includes('<svg'), 'mykistysnappi on kaiutinkuvake');
  assert.equal(nappi.title, 'Mykistä äänet');
  assert.equal(nappi.getAttribute('aria-label'), 'Mykistä äänet');
  assert.equal(nappi.getAttribute('aria-pressed'), 'false');

  const ws = c.avatutSocketit[0];
  ws.open();
  ws.onmessage({ data: JSON.stringify({ t: 'tila', vaihe: 2, nukke: 0, laskentaKaynnissa: false, aikaMs: 120000, jaljellaMs: 3000, sniperit: [], pelaajat: [] }) });
  ws.onmessage({ data: JSON.stringify({ t: 'tila', vaihe: 3, nukke: 1, laskentaKaynnissa: false, aikaMs: 117000, jaljellaMs: 3000, sniperit: [], pelaajat: [] }) });
  ws.onmessage({ data: JSON.stringify({ t: 'laukaus', kohdeId: 2, kohdeNimi: 'Toinen', ampuja: 'npc', sniperit: [peli.SNIPERIT[0]], x: 12, y: 20 }) });

  assert.equal(tila.kaannokset, 1, 'Nuken kääntymisääni soi 0 -> 1');
  assert.equal(tila.laukaukset, 1, 'Laukausääni soi laukaus-viestistä');

  nappi.dispatch('click');
  assert.ok(String(nappi.innerHTML || '').includes('<svg'));
  assert.equal(nappi.title, 'Äänet mykistetty, ota ääni käyttöön');
  assert.equal(nappi.getAttribute('aria-label'), 'Äänet mykistetty, ota ääni käyttöön');
  assert.equal(nappi.getAttribute('aria-pressed'), 'true');
  assert.equal(store.get(peli.AANI_AVAIN), '1');

  ws.onmessage({ data: JSON.stringify({ t: 'laukaus', kohdeId: 3, kohdeNimi: 'Kolmas', ampuja: 'npc', sniperit: [peli.SNIPERIT[0]], x: 12, y: 20 }) });
  assert.equal(tila.laukaukset, 1, 'Mykistettynä ei uusia laukauksia');

  c.cleanup();
  assert.equal(tila.closed, true, 'AudioContext suljettu pois():ssa');
  assert.equal(c.haeAaniNappi(), null, 'Mykistysnappi poistettu pois():ssa');
});

test('Kiikari aukeaa keskelle porukkaa eikä muurin juureen', () => {
  const oma = { x: 20, y: 0, z: 7 };
  const h = (x, y, muu = {}) => ({ x, y, z: 0, makaako: false, ...muu });
  const k = peli.valitseAvauskohta([h(20, 4), h(18, 30), h(20, 32), h(22, 34), h(5, 50, { makaako: true })], oma);
  assert.deepEqual([k.x, k.y], [18, 30], 'porukan keskeltä, ei lähintä');
  const lahi = peli.valitseAvauskohta([h(20, 4)], oma);
  assert.ok(Math.hypot(lahi.x - oma.x, lahi.y - oma.y) >= 13.9, 'yksin lähellä seisova ei käännä katsetta alas');
  assert.equal(peli.valitseAvauskohta([h(20, 30, { makaako: true })], oma), null);
  for (let i = 0; i < 50; i++) {
    const v = peli.kohteenViereen({ x: 20, y: 20, z: 0 }, oma);
    assert.ok(Math.abs(v.y - 20) < 1e-9, 'siirtymä on sivulle, ei ampujaa kohti');
    assert.ok(Math.abs(v.x - 20) >= peli.KAUKOPUTKI_OHI_MIN - 1e-9 && Math.abs(v.x - 20) <= peli.KAUKOPUTKI_OHI_MAX + 1e-9);
  }
});

test('Pelin tekstit kääntyvät englanniksi, suomi pysyy', () => {
  assert.equal(peli.kaanna('Vartija', false), 'Guard');
  // 1369: vanha vihje, 1381: oikean napin vihje
  assert.ok(peli.kaanna('Klikkaa hävinnyttä (8 s)', false) === 'Click a loser (8 s)'
    || (peli.kaanna('Hiiren oikea nappi avaa kiikarin (8 s)', false) === 'Right click opens the scope (8 s)'
      && peli.kaanna('Kiikari-nappi avaa kiikarin (8 s)', false) === 'The Scope button opens the scope (8 s)'));
  assert.equal(peli.kaanna('Aika loppui.', false), 'Time ran out.');
  assert.equal(peli.kaanna('Aika loppui.', true), 'Aika loppui.');
  assert.equal(peli.kaanna('tuntematon teksti', false), 'tuntematon teksti');
});

test('Osumakohta lasketaan tähtäyslinjasta, konevartijalta sitä ei keksitä', () => {
  const k = { x: 20, y: 30 };
  const m = (z, sivu = 0) => { // linja muurilta (20, 0, 10) uhrin kohdalle korkeuteen z
    const s = 10 / (10 - z);
    return { ampuja: 'pelaaja', ax: 20, ay: 0, kx: 20, ky: 30, uusinta: { tahtays: [{ t: 0, x: 20 + sivu * s, y: 30 * s }], kohdePolku: [{ t: 0, ...k }] } };
  };
  assert.equal(peli.laskeOsumakohta(m(1.7)), 'päähän');
  assert.equal(peli.laskeOsumakohta(m(1.05)), 'rintaan');
  assert.equal(peli.laskeOsumakohta(m(0.7)), 'vatsaan');
  assert.equal(peli.laskeOsumakohta(m(0.9, 0.4)), 'käteen');
  assert.equal(peli.laskeOsumakohta(m(0.3)), 'jalkaan');
  assert.equal(peli.laskeOsumakohta({ ...m(1.7), ampuja: 'npc' }), '');
  assert.equal(peli.laskeOsumakohta({ ampuja: 'pelaaja' }), '');
});
