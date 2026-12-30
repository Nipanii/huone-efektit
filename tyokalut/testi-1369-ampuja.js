'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PELI_POLKU = path.join(__dirname, '..', 'huoneet', '1369-peli.js');
const KOODI = fs.readFileSync(PELI_POLKU, 'utf8');
const YDIN_POLKU = process.env.SQUID_YDIN || path.join(__dirname, '..', 'palvelin-koe', 'kupla-squid.js');
const { luoYdin, VAKIOT } = require(YDIN_POLKU);
const puhdas = require(PELI_POLKU);

class FakeVec {
  constructor(x = 0, y = 0, z = 0) {
    this.x = x;
    this.y = y;
    this.z = z;
  }
}

function luoKello(alku = 1000) {
  let t = alku;
  return {
    nyt: () => t,
    etene(ms, ydin) {
      const loppu = t + ms;
      while (t < loppu) {
        t = Math.min(loppu, t + 100);
        if (ydin) ydin.tikki();
      }
    },
  };
}

function luoYhteys(ydin) {
  const viestit = [];
  const y = ydin.yhdista((s) => viestit.push(JSON.parse(s)));
  return {
    viestit,
    laheta: (o) => y.vastaanota(JSON.stringify(o)),
    sulje: () => y.sulje(),
    viim: (tyyppi) => [...viestit].reverse().find((m) => m.t === tyyppi) || null,
    kaikki: (tyyppi) => viestit.filter((m) => m.t === tyyppi),
    tyhjenna: () => { viestit.length = 0; },
  };
}

function luoMockCtx() {
  const ops = [];
  const noop = (nimi) => (...args) => ops.push([nimi, ...args]);
  return {
    ops,
    save: noop('save'),
    restore: noop('restore'),
    beginPath: noop('beginPath'),
    closePath: noop('closePath'),
    moveTo: noop('moveTo'),
    lineTo: noop('lineTo'),
    arc: noop('arc'),
    rect: noop('rect'),
    stroke: noop('stroke'),
    fill: noop('fill'),
    fillRect: noop('fillRect'),
    strokeRect: noop('strokeRect'),
    clearRect: noop('clearRect'),
    translate: noop('translate'),
    rotate: noop('rotate'),
    fillText: noop('fillText'),
    set strokeStyle(v) { ops.push(['strokeStyle', v]); },
    set fillStyle(v) { ops.push(['fillStyle', v]); },
    set lineWidth(v) { ops.push(['lineWidth', v]); },
    set lineCap(v) { ops.push(['lineCap', v]); },
    set font(v) { ops.push(['font', v]); },
    set textAlign(v) { ops.push(['textAlign', v]); },
  };
}

function luoMockEl(tag) {
  const listeners = new Map();
  const children = [];
  const attrs = new Map();
  const ctx = tag === 'canvas' ? luoMockCtx() : null;
  const el = {
    tagName: String(tag || 'div').toUpperCase(),
    style: { cssText: '', display: '' },
    dataset: {},
    width: 0,
    height: 0,
    parentNode: null,
    children,
    textContent: '',
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: (k) => attrs.get(k) || null,
    appendChild: (c) => {
      c.parentNode = el;
      children.push(c);
      return c;
    },
    removeChild: (c) => {
      const i = children.indexOf(c);
      if (i >= 0) children.splice(i, 1);
      c.parentNode = null;
      return c;
    },
    remove: () => {
      if (el.parentNode) el.parentNode.removeChild(el);
    },
    addEventListener: (t, fn) => {
      if (!listeners.has(t)) listeners.set(t, new Set());
      listeners.get(t).add(fn);
    },
    removeEventListener: (t, fn) => {
      if (listeners.has(t)) listeners.get(t).delete(fn);
    },
    getContext: (kind) => (kind === '2d' ? ctx : null),
    _ctx: ctx,
    _listeners: listeners,
  };
  return el;
}

function luoKaluste(id, x, y, dirDeg = 90, state = 6) {
  const modelMap = new Map([['furniture_data', String(state)]]);
  return {
    id,
    type: 'furniture',
    _loc: new FakeVec(x, y, 0),
    _dir: new FakeVec(dirDeg, 0, 0),
    _state: state,
    visualization: { updateSpriteCounter: 0 },
    model: {
      getValue: (k) => (modelMap.has(k) ? modelMap.get(k) : null),
      setValue: (k, v) => modelMap.set(k, v),
    },
    getLocation() { return this._loc; },
    getDirection() { return this._dir; },
    setDirection(v) { this._dir = new FakeVec((((Math.round(v.x) % 360) + 360) % 360), 0, 0); },
    getState() { return this._state; },
    setState(s) { this._state = s; },
  };
}

function luoHahmo(id, nimi, x, y, dirDeg = 0) {
  const modelMap = new Map([['head_direction', dirDeg], ['figure', 'hd-180-1']]);
  return {
    id,
    type: 'user',
    _loc: new FakeVec(x, y, 0),
    _dir: new FakeVec(dirDeg, 0, 0),
    visualization: { updateSpriteCounter: 0 },
    model: {
      getValue: (k) => (modelMap.has(k) ? modelMap.get(k) : null),
      setValue: (k, v) => modelMap.set(k, v),
    },
    getLocation() { return this._loc; },
    getDirection() { return this._dir; },
    setDirection(v) { this._dir = new FakeVec((((Math.round(v.x) % 360) + 360) % 360), 0, 0); },
  };
}

function luoSelainYmp({
  hahmot = [],
  omaIdx = 1,
  kosketus = false,
  soundManager = null,
  audioTapahtumat = null,
} = {}) {
  const kalusteet = new Map();
  kalusteet.set(1031889, luoKaluste(1031889, 19, 5, 180, 0));
  kalusteet.set(1031920, luoKaluste(1031920, 4, 28, 180, 40));
  kalusteet.set(1031897, luoKaluste(1031897, 28, 1, 90, 6));
  kalusteet.set(1031900, luoKaluste(1031900, 1, 27, 180, 6));
  kalusteet.set(1031922, luoKaluste(1031922, 12, 1, 90, 6));

  const hahmoMap = new Map();
  const userMap = new Map();
  for (const h of hahmot) {
    hahmoMap.set(h.id, h);
    userMap.set(h.id, { webID: h.id * 10, name: h._nimi || `P${h.id}`, figure: 'hd-180-1', sex: 'M' });
  }

  const eventListeners = new Map();
  const dispatched = [];
  const winListeners = new Map();
  const rafs = [];
  let rafId = 1;
  let intervalId = 1;
  const intervals = new Map();
  const timeouts = new Map();
  let timeoutId = 1;

  const events = {
    addEventListener(t, fn) {
      if (!eventListeners.has(t)) eventListeners.set(t, new Set());
      eventListeners.get(t).add(fn);
    },
    removeEventListener(t, fn) {
      if (eventListeners.has(t)) eventListeners.get(t).delete(fn);
    },
    dispatchEvent(ev) {
      dispatched.push(ev);
      const set = eventListeners.get(ev.type);
      if (set) {
        for (const fn of [...set]) fn(ev);
      }
    },
  };

  const session = {
    ownRoomIndex: omaIdx,
    userDataManager: { getUserDataByIndex: (idx) => userMap.get(idx) || null },
    sendChatMessage: () => {},
  };

  const engine = {
    activeRoomId: 1369,
    moveBlocked: false,
    events,
    _roomSessionManager: { getSession: (id) => (id === 1369 ? session : null) },
    _sessionDataManager: { _userId: omaIdx * 10, _name: (userMap.get(omaIdx) || {}).name || '' },
    _roomObjectEventHandler: {
      mouseEvents: [],
      setMouseEventId(val, kind, id) { this.mouseEvents.push({ val, kind, id }); },
    },
    getRoomObject(roomId, id, cat) {
      if (roomId !== 1369) return null;
      if (cat === 10) return kalusteet.get(id) || null;
      if (cat === 100) return hahmoMap.get(id) || null;
      return null;
    },
    getRoomObjects(roomId, cat) {
      if (roomId !== 1369) return [];
      if (cat === 10) return [...kalusteet.values()];
      if (cat === 100) return [...hahmoMap.values()];
      return [];
    },
    getRoomInstanceRenderingCanvas: () => ({ scale: 1, width: 800, height: 600, screenOffsetX: 0, screenOffsetY: 0 }),
    getRoomInstanceGeometry: () => ({
      getScreenPosition: (p) => ({
        x: (p.x - p.y) * 16,
        y: (p.x + p.y) * 8 - (p.z || 0) * 16,
      }),
    }),
  };

  let viimeWs = null;
  const lahetetytWs = [];
  class FakeWS {
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      viimeWs = this;
    }
    send(s) { lahetetytWs.push(JSON.parse(s)); }
    close() { this.readyState = 3; if (this.onclose) this.onclose(); }
    avaa() { this.readyState = 1; if (this.onopen) this.onopen(); }
    viesti(o) { if (this.onmessage) this.onmessage({ data: JSON.stringify(o) }); }
  }

  const body = luoMockEl('body');
  const document = {
    body,
    createElement: (tag) => luoMockEl(tag),
  };

  const audioLuodut = [];
  class FakeAudio {
    constructor(url) {
      this.url = url;
      this.volume = 1;
      this.loop = false;
      this.preload = '';
      this.currentTime = 0;
      audioLuodut.push(this);
    }
    play() { return Promise.resolve(); }
    pause() {}
    addEventListener() {}
  }

  const gainArvot = [];
  class FakeAudioCtx {
    constructor() { this.currentTime = 0; this.sampleRate = 22050; this.state = 'running'; this.destination = {}; }
    resume() { return Promise.resolve(); }
    close() { return Promise.resolve(); }
    createGain() {
      const g = {
        gain: {
          setValueAtTime: (v) => gainArvot.push(['set', v]),
          linearRampToValueAtTime: (v) => gainArvot.push(['ramp', v]),
          exponentialRampToValueAtTime: () => {},
        },
        connect: () => {},
        disconnect: () => {},
      };
      return g;
    }
    createOscillator() {
      return {
        type: '',
        frequency: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
        connect: () => {},
        disconnect: () => {},
        start: () => {},
        stop: () => {},
      };
    }
    createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
    createBufferSource() { return { buffer: null, connect: () => {}, disconnect: () => {}, start: () => {}, stop: () => {} }; }
    createBiquadFilter() { return { type: '', frequency: { setValueAtTime: () => {} }, Q: { setValueAtTime: () => {} }, connect: () => {}, disconnect: () => {} }; }
  }

  const win = {
    NitroDevTools: soundManager ? { roomEngine: engine, soundManager } : { roomEngine: engine },
    S1369_PALVELIMET: ['ws://testi'],
    localStorage: { getItem: () => null, setItem: () => {} },
    innerWidth: 800,
    innerHeight: 600,
    Audio: FakeAudio,
    AudioContext: FakeAudioCtx,
    matchMedia: (q) => ({ matches: kosketus && String(q).includes('pointer: coarse') }),
    addEventListener(t, fn) {
      if (!winListeners.has(t)) winListeners.set(t, new Set());
      winListeners.get(t).add(fn);
    },
    removeEventListener(t, fn) {
      if (winListeners.has(t)) winListeners.get(t).delete(fn);
    },
    lahetaWinTapahtuma(t, ev) {
      const set = winListeners.get(t);
      if (set) for (const fn of [...set]) fn(ev);
    },
    setTimeout: (fn) => { const id = timeoutId++; timeouts.set(id, fn); return id; },
    clearTimeout: (id) => timeouts.delete(id),
    requestAnimationFrame: (fn) => { const id = rafId++; rafs.push({ id, fn }); return id; },
    cancelAnimationFrame: (id) => {
      const i = rafs.findIndex((r) => r.id === id);
      if (i >= 0) rafs.splice(i, 1);
    },
  };
  win.window = win;

  const ctx = vm.createContext({
    window: win,
    document,
    kupla: { roomId: () => 1369 },
    WebSocket: FakeWS,
    setTimeout: win.setTimeout,
    clearTimeout: win.clearTimeout,
    setInterval: (fn) => { const id = intervalId++; intervals.set(id, fn); return id; },
    clearInterval: (id) => intervals.delete(id),
    requestAnimationFrame: win.requestAnimationFrame,
    cancelAnimationFrame: win.cancelAnimationFrame,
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
    Float32Array,
  });

  const pois = vm.runInContext(`(function(){${KOODI}})()`, ctx);
  viimeWs.avaa();
  viimeWs.viesti({ t: 'sinut', id: 1, nimi: (userMap.get(omaIdx) || {}).name || '', uudelleen: false });

  if (audioTapahtumat) {
    for (const ev of audioTapahtumat) events.dispatchEvent(ev);
  }

  return {
    win,
    body,
    events,
    eventListeners,
    winListeners,
    dispatched,
    kalusteet,
    ws: viimeWs,
    lahetetytWs,
    audioLuodut,
    gainArvot,
    rafs,
    intervals,
    timeouts,
    engine,
    ruutuKohta: (p) => {
      const sp = engine.getRoomInstanceGeometry().getScreenPosition(p);
      return { x: sp.x + 400, y: sp.y + 300 };
    },
    ajaRaf: () => {
      const kopio = rafs.splice(0, rafs.length);
      for (const r of kopio) r.fn();
    },
    pois,
  };
}

test('1. ase pysyy ylhäällä laukauksen jälkeen seuraavaan punaiseen tai pelin loppuun', () => {
  const k = luoKello();
  const ydin = luoYdin({ kello: k.nyt, arpa: () => 0 });
  const p1 = luoYhteys(ydin);
  const p2 = luoYhteys(ydin);
  const katsoja = luoYhteys(ydin);
  katsoja.laheta({ t: 'katso' });
  p1.laheta({ t: 'hei', nimi: 'A', x: 10, y: 53, d: 0 });
  p2.laheta({ t: 'hei', nimi: 'B', x: 20, y: 53, d: 0 });

  k.etene(VAKIOT.LASKENTA_MS + 100, ydin);
  assert.strictEqual(ydin.tila().vaihe, 2);
  p1.laheta({ t: 'sijainti', x: 10, y: 30, d: 0 });
  p2.laheta({ t: 'sijainti', x: 20, y: 30, d: 0 });

  // Vihreä -> punainen
  while (ydin.tila().vaihe === 2) k.etene(100, ydin);
  assert.strictEqual(ydin.tila().vaihe, 3);

  // A liikkuu punaisella armon jälkeen -> merkitään rikkeestä
  k.etene(VAKIOT.ARMO_MS + 100, ydin);
  p1.laheta({ t: 'sijainti', x: 10, y: 29, d: 0 });

  // Punainen -> ampuminen (ei pelaajavartijoita -> NPC alkaa heti)
  p1.tyhjenna();
  p2.tyhjenna();
  katsoja.tyhjenna();
  while (ydin.tila().vaihe === 3) k.etene(100, ydin);
  assert.strictEqual(ydin.tila().vaihe, 1);

  const tahtaa = katsoja.viim('sniperit');
  assert.ok(tahtaa && tahtaa.tila === 'tahtaa' && tahtaa.sniperit.length > 0);
  const nostettu = tahtaa.sniperit[0];

  // Etene yli tähtäyksen -> laukaus lähtee
  k.etene(VAKIOT.TAHTAYS_MAX_MS + 200, ydin);
  const laukaus = katsoja.viim('laukaus');
  assert.ok(laukaus && laukaus.ampuja === 'npc');

  // Laukauksen jälkeen EI saa tulla lepo-viestiä ennen seuraavaa punaista
  const lepot = katsoja.kaikki('sniperit').filter((m) => m.tila === 'lepo');
  assert.strictEqual(lepot.length, 0, 'ase laskettiin heti laukauksen jälkeen');
  assert.ok(ydin.tila().sniperit.includes(nostettu), 'tila.sniperit ei pidä asetta ylhäällä');
  assert.ok(ydin.tila().sniperKohteet && ydin.tila().sniperKohteet[nostettu], 'tila.sniperKohteet puuttuu');

  // Kun seuraava punainen alkaa, ase laskee
  while (ydin.tila().vaihe === 2) k.etene(100, ydin);
  assert.strictEqual(ydin.tila().vaihe, 3);
  const lepotPunaisella = katsoja.kaikki('sniperit').filter((m) => m.tila === 'lepo');
  assert.ok(lepotPunaisella.length >= 1, 'ase ei laskenut seuraavan punaisen alkaessa');
  assert.strictEqual(ydin.tila().sniperit.length, 0);
});

test('2. laukaus piirtää suoran luotijuovan ja suuliekin (NPC ja pelaaja-ampuja) yhdellä tasaisella häivytyksellä', () => {
  assert.strictEqual(typeof puhdas.LAUKAUS_JUOVA_MS, 'number');
  assert.ok(puhdas.LAUKAUS_JUOVA_MS > 0);
  assert.strictEqual(typeof puhdas.SUULIEKKI_MS, 'number');

  // Puhdas piirtotarkistus: alkuvaiheessa sekä juova että suuliekki piirtyvät, lopussa eivät.
  const ctxAlku = luoMockCtx();
  const juova = puhdas.laskeJuovaPaat({ x: 100, y: 120 }, { x: 400, y: 300 }, 1);
  puhdas.piirraLaukausEfekti(ctxAlku, juova, 10);
  const strokeAlku = ctxAlku.ops.filter((o) => o[0] === 'stroke').length;
  const fillAlku = ctxAlku.ops.filter((o) => o[0] === 'fill').length;
  assert.ok(strokeAlku >= 2, 'luotijuova puuttuu');
  assert.ok(fillAlku >= 2, 'suuliekki puuttuu');

  // Myöhemmin (suuliekin jälkeen) vain juova, pienemmällä läpinäkyvyydellä
  const ctxKeski = luoMockCtx();
  puhdas.piirraLaukausEfekti(ctxKeski, juova, puhdas.SUULIEKKI_MS + 20);
  const fillKeski = ctxKeski.ops.filter((o) => o[0] === 'fill').length;
  assert.strictEqual(fillKeski, 0, 'suuliekki näkyy vielä SUULIEKKI_MS jälkeen');
  const alphaAlku = Number(String(ctxAlku.ops.find((o) => o[0] === 'strokeStyle')[1]).match(/([\d.]+)\)$/)[1]);
  const alphaKeski = Number(String(ctxKeski.ops.find((o) => o[0] === 'strokeStyle')[1]).match(/([\d.]+)\)$/)[1]);
  assert.ok(alphaKeski < alphaAlku, 'luotijuova ei häivy tasaisesti');

  // Keston jälkeen ei piirretä mitään
  const ctxLoppu = luoMockCtx();
  puhdas.piirraLaukausEfekti(ctxLoppu, juova, puhdas.LAUKAUS_JUOVA_MS);
  assert.strictEqual(ctxLoppu.ops.length, 0, 'luotijuova ei katoa keston jälkeen');

  // Selainajossa sekä NPC- että pelaaja-ampujan laukaus luo efektikerroksen
  const g = luoHahmo(1, 'Vartija', 0, 20, 0);
  g._nimi = 'Vartija';
  const t = luoHahmo(2, 'Kohde', 15, 25, 0);
  t._nimi = 'Kohde';
  const ymp = luoSelainYmp({ hahmot: [g, t], omaIdx: 1 });
  ymp.ws.viesti({ t: 'tila', vaihe: 1, nukke: 1, sniperIkkuna: false, ikkunaMs: 0, sniperit: [1031897], pelaajat: [{ id: 1, nimi: 'Vartija', vartija: true, alue: 'parveke' }, { id: 2, nimi: 'Kohde', alue: 'kentta' }] });
  ymp.ws.viesti({ t: 'laukaus', kohdeId: 2, kohdeNimi: 'Kohde', ampuja: 'npc', sniperit: [1031897], x: 15, y: 25 });
  const c = ymp.body.children.find((el) => el.getAttribute('data-squid1369') === 'tahtain');
  assert.ok(c && c.style.display === 'block', 'efekticanvas ei näy NPC-laukauksessa');
  assert.ok(c._ctx.ops.some((o) => o[0] === 'stroke'), 'NPC-laukaus ei piirtänyt juovaa');
  c._ctx.ops.length = 0;

  ymp.ws.viesti({ t: 'laukaus', kohdeId: 2, kohdeNimi: 'Kohde', ampuja: 'pelaaja', ampujaId: 1, ampujaNimi: 'Vartija', sniperit: [], x: 15, y: 25 });
  assert.ok(c._ctx.ops.some((o) => o[0] === 'stroke'), 'pelaaja-ampujan laukaus ei piirtänyt juovaa');
  ymp.pois();
});

test('3. palvelin lähettää {t:"kohteet"} VAIN muurilla oleville vartijoille eikä koskaan muille yhteyksille', () => {
  const k = luoKello();
  const ydin = luoYdin({ kello: k.nyt, arpa: () => 0 });
  const vMuuri = luoYhteys(ydin);
  const vLounge = luoYhteys(ydin);
  const syyton = luoYhteys(ydin);
  const rikkoja = luoYhteys(ydin);
  const katsoja = luoYhteys(ydin);

  katsoja.laheta({ t: 'katso' });
  vMuuri.laheta({ t: 'hei', nimi: 'V1', x: 10, y: 53, d: 0 });
  vLounge.laheta({ t: 'hei', nimi: 'V2', x: 12, y: 53, d: 0 });
  syyton.laheta({ t: 'hei', nimi: 'S', x: 14, y: 53, d: 0 });
  rikkoja.laheta({ t: 'hei', nimi: 'R', x: 16, y: 53, d: 0 });

  const vMuuriId = vMuuri.viim('sinut').id;
  const rikkojaId = rikkoja.viim('sinut').id;

  // Aloita kierros
  k.etene(VAKIOT.LASKENTA_MS + 100, ydin);
  assert.strictEqual(ydin.tila().vaihe, 2);
  syyton.laheta({ t: 'sijainti', x: 14, y: 30, d: 0 });
  rikkoja.laheta({ t: 'sijainti', x: 16, y: 30, d: 0 });

  // V1 ja V2 maaliin -> lounge -> vartija-asu; vain V1 muurille
  vMuuri.laheta({ t: 'sijainti', x: 10, y: 8, d: 0 });
  vLounge.laheta({ t: 'sijainti', x: 12, y: 8, d: 0 });
  vMuuri.laheta({ t: 'sijainti', x: 46, y: 7, d: 0 });
  vLounge.laheta({ t: 'sijainti', x: 46, y: 7, d: 0 });
  vMuuri.laheta({ t: 'vartija', paalla: true });
  vLounge.laheta({ t: 'vartija', paalla: true });
  vMuuri.laheta({ t: 'sijainti', x: 10, y: 0, d: 4 }); // parveke

  // Vihreä -> punainen
  while (ydin.tila().vaihe === 2) k.etene(100, ydin);
  assert.strictEqual(ydin.tila().vaihe, 3);

  // R liikkuu punaisella
  k.etene(VAKIOT.ARMO_MS + 100, ydin);
  rikkoja.laheta({ t: 'sijainti', x: 16, y: 29, d: 0 });

  // Nollataan kerätyt viestit ennen ikkunan alkua
  for (const y of [vMuuri, vLounge, syyton, rikkoja, katsoja]) y.tyhjenna();

  // Punainen -> sniperi-ikkuna alkaa
  while (ydin.tila().vaihe === 3) k.etene(100, ydin);
  assert.strictEqual(ydin.tila().sniperIkkuna, true);

  // Vain vMuuri saa kohteet-viestin
  assert.deepStrictEqual(vMuuri.kaikki('kohteet').at(-1), { t: 'kohteet', idt: [rikkojaId] });
  for (const [nimi, y] of [['vLounge', vLounge], ['syyton', syyton], ['rikkoja', rikkoja], ['katsoja', katsoja]]) {
    assert.strictEqual(y.kaikki('kohteet').length, 0, `${nimi} sai kohteet-viestin`);
    for (const m of y.kaikki('tila')) {
      assert.strictEqual(m.merkitty, undefined);
      assert.strictEqual(m.kohdeIdt, undefined);
      const rTila = (m.pelaajat || []).find((p) => p.id === rikkojaId);
      assert.strictEqual(rTila.mukana, true, `${nimi}: rikkojan mukana-tila vuosi`);
    }
  }

  // V2 tulee muurille kesken ikkunan -> saa ajantasaisen listan
  vLounge.laheta({ t: 'sijainti', x: 12, y: 0, d: 4 });
  assert.deepStrictEqual(vLounge.kaikki('kohteet').at(-1), { t: 'kohteet', idt: [rikkojaId] });

  // V1 ampuu rikkojan -> lista tyhjenee molemmilla muurilla olevilla vartijoilla
  vMuuri.laheta({ t: 'ammu', kohde: 'R' });
  assert.deepStrictEqual(vMuuri.kaikki('kohteet').at(-1), { t: 'kohteet', idt: [] });
  assert.deepStrictEqual(vLounge.kaikki('kohteet').at(-1), { t: 'kohteet', idt: [] });
  for (const [nimi, y] of [['syyton', syyton], ['rikkoja', rikkoja], ['katsoja', katsoja]]) {
    assert.strictEqual(y.kaikki('kohteet').length, 0, `${nimi} sai kohteet-viestin laukauksen jälkeen`);
  }
  assert.ok(vMuuriId > 0);
});

test('4. tähtäin seuraa hiirtä, ei estä klikkausta (pointer-events: none), puuttuu kosketusnäytöltä ja poistuu ikkunan loputtua', () => {
  const g = luoHahmo(1, 'Vartija', 0, 20, 0);
  g._nimi = 'Vartija';
  const r = luoHahmo(2, 'R', 15, 25, 0);
  r._nimi = 'R';

  // Työpöytä: tähtäin päällä
  const ymp = luoSelainYmp({ hahmot: [g, r], omaIdx: 1, kosketus: false });
  ymp.ws.viesti({
    t: 'tila',
    vaihe: 1,
    nukke: 1,
    sniperIkkuna: true,
    ikkunaMs: 4000,
    sniperit: [],
    pelaajat: [
      { id: 1, nimi: 'Vartija', vartija: true, alue: 'parveke' },
      { id: 2, nimi: 'R', alue: 'kentta' },
    ],
  });
  ymp.ws.viesti({ t: 'kohteet', idt: [2] });
  ymp.win.lahetaWinTapahtuma('mousemove', { clientX: 321, clientY: 234 });

  const c = ymp.body.children.find((el) => el.getAttribute('data-squid1369') === 'tahtain');
  assert.ok(c, 'tähtäin-canvas puuttuu');
  assert.ok(c.style.cssText.includes('pointer-events:none'), 'pointer-events:none puuttuu');
  assert.strictEqual(c.dataset.tahtain, '1', 'tähtäimen pitäisi näkyä työpöydällä');
  assert.ok(c._ctx.ops.some((o) => o[0] === 'arc' && o[1] === 321 && o[2] === 234), 'tähtäin ei seuraa hiirtä');
  assert.ok(c._ctx.ops.some((o) => o[0] === 'fillText' && /\d+\s*s/.test(String(o[1]))), 'jäljellä olevat sekunnit puuttuvat');

  // Ikkuna loppuu -> tähtäin ja merkit piiloon
  ymp.ws.viesti({ t: 'tila', vaihe: 2, nukke: 0, sniperIkkuna: false, ikkunaMs: 0, sniperit: [], pelaajat: [{ id: 1, nimi: 'Vartija', vartija: true, alue: 'parveke' }] });
  assert.strictEqual(c.style.display, 'none');
  assert.strictEqual(c.dataset.tahtain, '0');
  ymp.pois();

  // Kosketusnäyttö: ei tähtäintä, vain merkit
  const ympK = luoSelainYmp({ hahmot: [g, r], omaIdx: 1, kosketus: true });
  ympK.ws.viesti({
    t: 'tila',
    vaihe: 1,
    nukke: 1,
    sniperIkkuna: true,
    ikkunaMs: 4000,
    sniperit: [],
    pelaajat: [
      { id: 1, nimi: 'Vartija', vartija: true, alue: 'parveke' },
      { id: 2, nimi: 'R', alue: 'kentta' },
    ],
  });
  ympK.ws.viesti({ t: 'kohteet', idt: [2] });
  const cK = ympK.body.children.find((el) => el.getAttribute('data-squid1369') === 'tahtain');
  assert.ok(cK, 'merkkicanvas puuttuu kosketusnäytöllä');
  assert.strictEqual(cK.dataset.tahtain, '0', 'tähtäin ei saa näkyä kosketusnäytöllä');
  assert.ok(cK._ctx.ops.some((o) => o[0] === 'strokeRect'), 'kohdemerkki puuttuu kosketusnäytöllä');
  ympK.pois();
});

test('5. anteeksiantava klikkaus osuu kohdemerkkiin ja klikkaus lattiaan ei kävelytä pois muurilta', () => {
  const g = luoHahmo(1, 'Vartija', 0, 20, 0);
  g._nimi = 'Vartija';
  const r = luoHahmo(2, 'R', 15, 25, 0);
  r._nimi = 'R';
  const ymp = luoSelainYmp({ hahmot: [g, r], omaIdx: 1 });
  ymp.ws.viesti({
    t: 'tila',
    vaihe: 1,
    nukke: 1,
    sniperIkkuna: true,
    ikkunaMs: 4000,
    sniperit: [],
    pelaajat: [
      { id: 1, nimi: 'Vartija', vartija: true, alue: 'parveke' },
      { id: 2, nimi: 'R', alue: 'kentta' },
    ],
  });
  ymp.ws.viesti({ t: 'kohteet', idt: [2] });

  const rPt = ymp.ruutuKohta(r.getLocation());
  const box = puhdas.laskeKohdeLaatikko(rPt.x, rPt.y, 1);

  // Klikkaus lattiaan (category 0) kauas kohteesta -> kävely pysäytetään, ei laukausta
  let stopped = 0;
  ymp.win.lahetaWinTapahtuma('mousedown', { clientX: 20, clientY: 20 });
  ymp.events.dispatchEvent({ type: 'ROE_MOUSE_CLICK', category: 0, objectId: 99, eventId: 10, stopPropagation: () => { stopped++; } });
  assert.strictEqual(stopped, 1, 'lattiaklikkausta ei pysäytetty');
  assert.strictEqual(ymp.lahetetytWs.filter((m) => m.t === 'ammu').length, 0);

  // Klikkaus lattiaan (category 0) kohdemerkin sisällä -> osuu R:ään
  let stopped2 = 0;
  ymp.win.lahetaWinTapahtuma('mousedown', { clientX: box.x + 5, clientY: box.y + 5 });
  ymp.events.dispatchEvent({ type: 'ROE_MOUSE_CLICK', category: 0, objectId: 100, eventId: 11, stopPropagation: () => { stopped2++; } });
  assert.strictEqual(stopped2, 1);
  const ammuViestit = ymp.lahetetytWs.filter((m) => m.t === 'ammu');
  assert.strictEqual(ammuViestit.length, 1);
  assert.strictEqual(ammuViestit[0].kohde, 'R');
  ymp.pois();
});

test('6. äänten voimakkuus noudattaa hotellin efektiääniasetusta ja oma mykistys toimii lisäksi', () => {
  assert.strictEqual(puhdas.laskeHotelliAani({ furniVolume: 0.4 }), 0.4);
  assert.strictEqual(puhdas.laskeHotelliAani({ getVolumesSnapshot: () => ({ furni: 0.25 }) }), 0.25);
  assert.strictEqual(puhdas.laskeHotelliAani(null, 0.6), 0.6);
  assert.strictEqual(puhdas.laskeHotelliAani(null, null), 1);

  const g = luoHahmo(1, 'Vartija', 1, 20, 0);
  g._nimi = 'Vartija';
  const ymp = luoSelainYmp({
    hahmot: [g],
    omaIdx: 1,
    audioTapahtumat: [{ type: puhdas.HOTELLI_AANI_TAPAHTUMA, volumeFurni: 30 }],
  });
  ymp.ws.viesti({ t: 'laukaus', kohdeId: 2, kohdeNimi: 'R', ampuja: 'npc', sniperit: [1031897], x: 15, y: 25 });
  assert.strictEqual(ymp.audioLuodut.length, 1);
  assert.ok(Math.abs(ymp.audioLuodut[0].volume - 0.3) < 0.001, `odotus 0.3, saatu ${ymp.audioLuodut[0].volume}`);

  // Hotellin ääni nollassa -> ei soi
  ymp.events.dispatchEvent({ type: puhdas.HOTELLI_AANI_TAPAHTUMA, volumeFurni: 0 });
  ymp.ws.viesti({ t: 'laukaus', kohdeId: 2, kohdeNimi: 'R', ampuja: 'npc', sniperit: [1031897], x: 15, y: 25 });
  assert.strictEqual(ymp.audioLuodut.length, 1, 'ääni soi vaikka hotellin ääniasetus on 0');

  // Hotellin ääni palautetaan, oma mykistys estää
  ymp.events.dispatchEvent({ type: puhdas.HOTELLI_AANI_TAPAHTUMA, volumeFurni: 80 });
  ymp.win.squid1369Peli.mykista(true);
  ymp.ws.viesti({ t: 'laukaus', kohdeId: 2, kohdeNimi: 'R', ampuja: 'npc', sniperit: [1031897], x: 15, y: 25 });
  assert.strictEqual(ymp.audioLuodut.length, 1, 'ääni soi vaikka oma mykistys on päällä');
  ymp.pois();
});

test('7. pois() siivoaa kaikki kuuntelijat, elementit, ajastimet ja oliot', () => {
  const g = luoHahmo(1, 'Vartija', 1, 20, 0);
  g._nimi = 'Vartija';
  const r = luoHahmo(2, 'R', 15, 25, 0);
  r._nimi = 'R';
  const ymp = luoSelainYmp({ hahmot: [g, r], omaIdx: 1 });
  ymp.ws.viesti({
    t: 'tila',
    vaihe: 1,
    nukke: 1,
    sniperIkkuna: true,
    ikkunaMs: 4000,
    sniperit: [],
    pelaajat: [
      { id: 1, nimi: 'Vartija', vartija: true, alue: 'parveke' },
      { id: 2, nimi: 'R', alue: 'kentta' },
    ],
  });
  ymp.ws.viesti({ t: 'kohteet', idt: [2] });
  assert.ok(ymp.body.children.length > 0);
  assert.ok(ymp.winListeners.get('mousemove').size === 1);
  assert.ok(ymp.eventListeners ? ymp.eventListeners.size : true);

  ymp.pois();
  assert.strictEqual(ymp.body.children.length, 0, 'DOM-elementtejä jäi jäljelle');
  assert.strictEqual(ymp.intervals.size, 0, 'interval-ajastimia jäi jäljelle');
  assert.strictEqual(ymp.rafs.length, 0, 'rAF jäi jäljelle');
  for (const [k, s] of ymp.winListeners) {
    assert.strictEqual(s.size, 0, `window-kuuntelija ${k} jäi jäljelle`);
  }
  assert.strictEqual(ymp.win.squid1369Peli, undefined);
});
