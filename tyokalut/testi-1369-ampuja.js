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
    _innerHTML: '',
    get innerHTML() { return this._innerHTML; },
    set innerHTML(v) {
      this._innerHTML = String(v || '');
      if (this._innerHTML === '') children.length = 0;
    },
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
  ilmanKiikaria = kosketus, // vanha tapa (AMMU_ILMAN_KIIKARIA) on pois pelistä, mutta koodi säilyy ja testataan
  soundManager = null,
  audioTapahtumat = null,
  siirto = null,
  moottori = {},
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
    ...(siirto ? { updateRoomObjectUserLocation: siirto } : {}),
    ...moottori,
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
    getRoomInstanceRenderingCanvas: () => {
      if (!engine._mockCanvas) {
        const geo = {
          direction: new FakeVec(135, 30, 0),
          location: new FakeVec(0, 0, 10),
          directionAxis: new FakeVec(1, 1, -1),
          setDepthVector() {},
          getScreenPoint: (p) => ({ x: (p.x - p.y) * 16, y: (p.x + p.y) * 8 - (p.z || 0) * 16 }),
          getScreenPosition: (p) => ({ x: (p.x - p.y) * 16, y: (p.x + p.y) * 8 - (p.z || 0) * 16 }),
        };
        engine._mockCanvas = {
          scale: 1,
          _scale: 1,
          width: 800,
          height: 600,
          _width: 800,
          _height: 600,
          screenOffsetX: 0,
          screenOffsetY: 0,
          _screenOffsetX: 0,
          _screenOffsetY: 0,
          geometry: geo,
        };
      }
      return engine._mockCanvas;
    },
    getRoomInstanceGeometry: () => engine.getRoomInstanceRenderingCanvas().geometry,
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
  const head = luoMockEl('head');
  const document = {
    body,
    head,
    pointerLockElement: null,
    exitPointerLockCalls: 0,
    exitPointerLock() {
      this.exitPointerLockCalls++;
      this.pointerLockElement = null;
    },
    _listeners: new Map(),
    addEventListener(t, fn) {
      if (!this._listeners.has(t)) this._listeners.set(t, new Set());
      this._listeners.get(t).add(fn);
    },
    removeEventListener(t, fn) {
      if (this._listeners.has(t)) this._listeners.get(t).delete(fn);
    },
    dispatchEvent(t, ev) {
      const set = this._listeners.get(t);
      if (set) for (const fn of [...set]) fn(ev);
    },
    elementFromPoint: () => null,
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
    localStorage: { getItem: (k) => (k === 'squid1369AutoScope' ? '1' : null), setItem: () => {} }, // pelissä oletus on pois
    __squidAutoScopeTesti: true, // 1381: asetusta ei ole, vain testit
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

  const pois = vm.runInContext(`(function(){${(ilmanKiikaria ? KOODI.replace('const AMMU_ILMAN_KIIKARIA = false;', 'const AMMU_ILMAN_KIIKARIA = true;') : KOODI)}})()`, ctx);
  viimeWs.avaa();
  viimeWs.viesti({ t: 'sinut', id: 1, nimi: (userMap.get(omaIdx) || {}).name || '', uudelleen: false });

  if (audioTapahtumat) {
    for (const ev of audioTapahtumat) events.dispatchEvent(ev);
  }

  return {
    win,
    body,
    head,
    document,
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

// Pelaajan laukausväli on 0,5 s: testin kello siirtyy eteenpäin ilman odotusta.
let kellonSiirto = 0;
const aitoNow = Date.now.bind(Date);
Date.now = () => aitoNow() + kellonSiirto;
const odotaLaukausvali = (ms = 520) => { kellonSiirto += ms; };

test('1. ase pysyy ylhäällä laukauksen jälkeen, ja punaisella kaikki vartijat nostavat kiväärin', () => {
  const k = luoKello();
  const ydin = luoYdin({ botitAlussa: false, kello: k.nyt, arpa: () => 0 });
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

  // Seuraavalla punaisella kaikki nostavat kiväärin ilman vanhaa kohdetta
  while (ydin.tila().vaihe !== 3) k.etene(100, ydin);
  assert.strictEqual(ydin.tila().vaihe, 3);
  assert.strictEqual(katsoja.kaikki('sniperit').filter((m) => m.tila === 'lepo').length, 0);
  assert.strictEqual(ydin.tila().sniperit.length, 10);
  assert.deepStrictEqual(ydin.tila().sniperKohteet, {});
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
  const ydin = luoYdin({ botitAlussa: false, kello: k.nyt, arpa: () => 0 });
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

test('4. kaukoputki-tähtäin avautuu työpöydällä, puuttuu kosketusnäytöltä ja poistuu ikkunan loputtua', () => {
  const g = luoHahmo(1, 'Vartija', 0, 20, 0);
  g._nimi = 'Vartija';
  const r = luoHahmo(2, 'R', 15, 25, 0);
  r._nimi = 'R';

  // Työpöytä: kaukoputki päällä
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

  const putki = ymp.body.children.find((el) => el.getAttribute('data-squid1369') === 'kaukoputki');
  assert.ok(putki, 'kaukoputki-canvas puuttuu');
  assert.ok(putki._ctx.ops.some((o) => o[0] === 'fillText' && /\d+\s*s/.test(String(o[1]))), 'jäljellä olevat sekunnit puuttuvat');
  const c = ymp.body.children.find((el) => el.getAttribute('data-squid1369') === 'tahtain');
  assert.ok(c, 'merkkicanvas puuttuu');
  assert.ok(c.style.cssText.includes('pointer-events:none'), 'pointer-events:none puuttuu');
  assert.strictEqual(c.dataset.tahtain, '1');

  // Oikean napin pointerdownia ei saa estää: selain jättäisi mousedownin pois eikä kiikari sulkeutuisi.
  for (const [nappi, odotettu] of [[2, false]]) {
    let estetty = false;
    for (const fn of putki._listeners.get('pointerdown') || []) fn({ type: 'pointerdown', button: nappi, isTrusted: true, clientX: 400, clientY: 300, pointerType: 'mouse', preventDefault() { estetty = true; }, stopPropagation() {}, stopImmediatePropagation() {} });
    assert.strictEqual(estetty, odotettu, `nappi ${nappi}`);
  }

  // Ikkuna loppuu -> kaukoputki ja merkit pois
  ymp.ws.viesti({ t: 'tila', vaihe: 2, nukke: 0, sniperIkkuna: false, ikkunaMs: 0, sniperit: [], pelaajat: [{ id: 1, nimi: 'Vartija', vartija: true, alue: 'parveke' }] });
  assert.strictEqual(ymp.body.children.find((el) => el.getAttribute('data-squid1369') === 'kaukoputki'), undefined);
  assert.strictEqual(c.style.display, 'none');
  assert.strictEqual(c.dataset.tahtain, '0');
  ymp.pois();

  // Kosketusnäyttö: ei kaukoputkea, vain merkit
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
  assert.strictEqual(ympK.body.children.find((el) => el.getAttribute('data-squid1369') === 'kaukoputki'), undefined, 'kaukoputki ei saa avautua kosketusnäytöllä');
  const cK = ympK.body.children.find((el) => el.getAttribute('data-squid1369') === 'tahtain');
  assert.ok(cK, 'merkkicanvas puuttuu kosketusnäytöllä');
  assert.strictEqual(cK.dataset.tahtain, '0');
  assert.ok(cK._ctx.ops.filter((o) => o[0] === 'fillRect').length > 50, 'kallomerkki puuttuu kosketusnäytöllä');
  assert.ok(!cK._ctx.ops.some((o) => o[0] === 'strokeRect'), 'punaista kehystä ei piirretä');
  ympK.pois();
});

test('5. anteeksiantava klikkaus osuu kohdemerkkiin ja klikkaus lattiaan ei kävelytä pois muurilta', () => {
  const g = luoHahmo(1, 'Vartija', 0, 20, 0);
  g._nimi = 'Vartija';
  const r = luoHahmo(2, 'R', 15, 25, 0);
  r._nimi = 'R';
  const s = luoHahmo(3, 'S', 15, 25, 0);
  s._nimi = 'S';
  const ymp = luoSelainYmp({ hahmot: [g, r, s], omaIdx: 1, kosketus: true });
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
      { id: 3, nimi: 'S', alue: 'kentta' },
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

  odotaLaukausvali();
  // 0b: Klikkaus syyttömään hahmoon S kohdemerkin sisällä -> ammutaan merkitty R
  let stopped2 = 0;
  ymp.win.lahetaWinTapahtuma('mousedown', { clientX: box.x + 5, clientY: box.y + 5 });
  ymp.events.dispatchEvent({ type: 'ROE_MOUSE_CLICK', category: 100, objectId: 3, eventId: 11, stopPropagation: () => { stopped2++; } });
  assert.strictEqual(stopped2, 1);
  let ammuViestit = ymp.lahetetytWs.filter((m) => m.t === 'ammu');
  assert.strictEqual(ammuViestit.length, 1);
  assert.strictEqual(ammuViestit[0].kohde, 'R');

  odotaLaukausvali();
  // Merkin ulkopuolella oleva väärä hahmo ampuu väärän (vie roolin palvelimella)
  ymp.win.lahetaWinTapahtuma('mousedown', { clientX: 20, clientY: 20 });
  ymp.events.dispatchEvent({ type: 'ROE_MOUSE_CLICK', category: 100, objectId: 3, eventId: 12, stopPropagation: () => {} });
  ammuViestit = ymp.lahetetytWs.filter((m) => m.t === 'ammu');
  assert.strictEqual(ammuViestit.length, 2);
  assert.strictEqual(ammuViestit[1].kohde, 'S');
  ymp.pois();
});

test('5b. ilman kiikaria ei ammuta: kiikari aukeaa itse, kosketuksella myös napautuksesta', () => {
  // 1381: hiiren vasen nappi ei avaa kiikaria (omistaja 1.1.2027 19:29). 1369 avaa sen yhä.
  const vainOikea = require('fs').readFileSync(require('path').join(__dirname, '../huoneet/1369-peli.js'), 'utf8').includes('Hiiren oikea nappi avaa kiikarin');
  for (const kosketus of [false, true]) {
    const g = luoHahmo(1, 'Vartija', 0, 20, 0);
    g._nimi = 'Vartija';
    const r = luoHahmo(2, 'R', 15, 25, 0);
    r._nimi = 'R';
    const ymp = luoSelainYmp({ hahmot: [g, r], omaIdx: 1, kosketus, ilmanKiikaria: false });
    const kiikari = () => ymp.body.children.find((el) => el.getAttribute('data-squid1369') === 'kaukoputki');
    const ammuttu = () => ymp.lahetetytWs.filter((m) => m.t === 'ammu' || m.t === 'ohilaukaus').length;
    ymp.ws.viesti({
      t: 'tila', vaihe: 1, nukke: 1, sniperIkkuna: true, ikkunaMs: 4000, sniperit: [],
      pelaajat: [{ id: 1, nimi: 'Vartija', vartija: true, alue: 'parveke' }, { id: 2, nimi: 'R', alue: 'kentta' }],
    });
    ymp.ws.viesti({ t: 'kohteet', idt: [2] });
    assert.ok(kiikari(), 'kiikari ei auennut itse');
    ymp.document.dispatchEvent('keydown', { key: 'Escape', preventDefault: () => {} });
    assert.strictEqual(kiikari(), undefined);
    let stop = 0;
    ymp.events.dispatchEvent({ type: 'ROE_MOUSE_CLICK', category: 100, objectId: 2, eventId: 1, stopPropagation: () => { stop++; } });
    assert.strictEqual(stop, 1, 'kävely muurilta pysäytetään yhä');
    const p = ymp.ruutuKohta(r.getLocation());
    ymp.win.lahetaWinTapahtuma('mousedown', { clientX: p.x, clientY: p.y - 20 });
    ymp.events.dispatchEvent({ type: 'ROE_MOUSE_CLICK', category: 100, objectId: 2, eventId: 2, stopPropagation: () => {} });
    assert.strictEqual(ammuttu(), 0, 'ammuttiin ilman kiikaria');
    if (vainOikea && !kosketus) assert.strictEqual(kiikari(), undefined, 'vasen klikkaus avasi kiikarin');
    else assert.ok(kiikari(), 'klikkaus ei avannut kiikaria');
    ymp.pois();
  }
});

test('5c. kiikari ei ammu merkitsemätöntä: ristikko näyttää eston, merkitty ja tyhjä kohta toimivat', () => {
  const g = luoHahmo(1, 'Vartija', 0, 20, 0), r = luoHahmo(2, 'R', 15, 25, 0), s = luoHahmo(3, 'S', 22, 40, 0);
  g._nimi = 'Vartija'; r._nimi = 'R'; s._nimi = 'S';
  const ymp = luoSelainYmp({ hahmot: [g, r, s], omaIdx: 1 });
  ymp.ws.viesti({
    t: 'tila', vaihe: 1, nukke: 1, sniperIkkuna: true, ikkunaMs: 4000, sniperit: [],
    pelaajat: [{ id: 1, nimi: 'Vartija', vartija: true, alue: 'parveke' }, { id: 2, nimi: 'R', alue: 'kentta' }, { id: 3, nimi: 'S', alue: 'kentta' }],
  });
  const c = ymp.body.children.find((el) => el.getAttribute('data-squid1369') === 'kaukoputki');
  assert.ok(c);
  const viestit = () => ymp.lahetetytWs.filter((m) => m.t === 'ammu' || m.t === 'ohilaukaus').map((m) => m.t + ':' + (m.kohde || ''));
  const ammu = () => {
    odotaLaukausvali();
    for (const type of ['pointerdown', 'click']) for (const fn of c._listeners.get(type) || []) fn({ type, button: 0, isTrusted: true, pointerType: 'mouse', clientX: 400, clientY: 300, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
    ymp.events.dispatchEvent({ type: 'ROE_MOUSE_CLICK', category: 100, objectId: 3, eventId: Date.now(), stopPropagation: () => {} });
    ymp.win.lahetaWinTapahtuma('pointerup', { type: 'pointerup', button: 0 });
  };
  // S:n kohdemerkki keskelle kuvaa (sama tapa kuin testissä 22).
  const cv = ymp.engine.getRoomInstanceRenderingCanvas();
  const sp = cv.geometry.getScreenPosition(s.getLocation());
  const W = ymp.win.innerWidth, H = ymp.win.innerHeight;
  cv.screenOffsetX = cv._screenOffsetX = W / 2 - (sp.x * cv.scale + cv.width / 2);
  cv.screenOffsetY = cv._screenOffsetY = H / 2 + (puhdas.KOHDE_KEHYS_K * cv.scale) / 2 - (sp.y * cv.scale + cv.height / 2);
  ymp.ws.viesti({ t: 'kohteet', idt: [2] });
  ammu();
  assert.deepStrictEqual(viestit(), [], 'merkitsemätöntä ammuttiin');
  ymp.ws.viesti({ t: 'kohteet', idt: [2, 3] });
  ammu();
  assert.deepStrictEqual(viestit(), ['ammu:S']);
  ymp.pois();
});

test('6. pelin äänet eivät riipu hotellin liukurista, huoneen oma mykistys estää ne', () => {
  const g = luoHahmo(1, 'Vartija', 1, 20, 0);
  g._nimi = 'Vartija';
  const ymp = luoSelainYmp({ hahmot: [g], omaIdx: 1, audioTapahtumat: [{ type: 'NSE_SETTINGS_UPDATED', volumeFurni: 0 }] });
  const laukaus = () => ymp.ws.viesti({ t: 'laukaus', kohdeId: 2, kohdeNimi: 'R', ampuja: 'npc', sniperit: [1031897], x: 15, y: 25 });
  laukaus();
  assert.strictEqual(ymp.audioLuodut.length, 1, 'ääni kuuluu, vaikka hotellin huonekaluäänet ovat nollassa');
  assert.strictEqual(ymp.audioLuodut[0].volume, 1);
  ymp.win.squid1369Peli.mykista(true);
  laukaus();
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

test('8. kaukoputki: eri kuvakulma vasemmalla ja takaseinällä, suurennos ja täsmällinen kameran palautus', () => {
  assert.notStrictEqual(
    puhdas.laskeMuuriSuunta(0, 20).directionX,
    puhdas.laskeMuuriSuunta(20, 0).directionX,
    'vasemman ja takaseinän kuvakulmien pitää olla eri',
  );
  assert.strictEqual(puhdas.laskeMuuriSuunta(0, 20).seina, 'vasen');
  assert.strictEqual(puhdas.laskeMuuriSuunta(20, 0).seina, 'taka');

  const g = luoHahmo(1, 'Vartija', 0, 20, 0);
  g._nimi = 'Vartija';
  const r = luoHahmo(2, 'R', 15, 25, 0);
  r._nimi = 'R';
  const ymp = luoSelainYmp({ hahmot: [g, r], omaIdx: 1 });

  // Rakennetaan oikeanmuotoinen kamera + geometria kaukoputkea varten
  let skaala = 1;
  let offset = new FakeVec(12, -34, 0);
  const cam = { targetId: 1 };
  const geo = {
    direction: new FakeVec(-135, 30, 0),
    location: new FakeVec(10, 10, 10),
    directionAxis: new FakeVec(1, 1, -1),
    setDepthVector(v) { this._depth = v; },
    getScreenPoint: (p) => ({ x: (p.x - p.y) * 16, y: (p.x + p.y) * 8 - (p.z || 0) * 16 }),
    getScreenPosition: (p) => ({ x: (p.x - p.y) * 16, y: (p.x + p.y) * 8 - (p.z || 0) * 16 }),
  };
  const cv = {
    geometry: geo,
    _scale: 1,
    scale: 1,
    _width: 800,
    _height: 600,
    width: 800,
    height: 600,
    _screenOffsetX: 12,
    _screenOffsetY: -34,
    screenOffsetX: 12,
    screenOffsetY: -34,
    _effectDirection: new FakeVec(-135, 30, 0),
  };
  ymp.engine.getRoomCamera = () => cam;
  ymp.engine.getRoomInstanceRenderingCanvas = () => cv;
  ymp.engine.getRoomInstanceGeometry = () => geo;
  ymp.engine.getRoomInstanceRenderingCanvasScale = () => skaala;
  ymp.engine.setRoomInstanceRenderingCanvasScale = (_h, _c, s) => { skaala = s; cv._scale = s; cv.scale = s; };
  ymp.engine.getRoomInstanceRenderingCanvasOffset = () => offset;
  ymp.engine.setRoomInstanceRenderingCanvasOffset = (_h, _c, o) => { offset = o; cv._screenOffsetX = o.x; cv._screenOffsetY = o.y; cv.screenOffsetX = o.x; cv.screenOffsetY = o.y; };

  ymp.ws.viesti({
    t: 'tila', vaihe: 1, nukke: 1, sniperIkkuna: true, ikkunaMs: 4000, sniperit: [],
    pelaajat: [{ id: 1, nimi: 'Vartija', vartija: true, alue: 'parveke' }, { id: 2, nimi: 'R', alue: 'kentta' }],
  });
  ymp.ws.viesti({ t: 'kohteet', idt: [2] });

  assert.ok(ymp.body.children.find((el) => el.getAttribute('data-squid1369') === 'kaukoputki'));
  assert.strictEqual(skaala, puhdas.KAUKOPUTKI_ZOOM, 'kaukoputki zoomaa sisään');
  assert.strictEqual(geo.direction.x, 0, 'vasemmalta seinältä katse +x-suuntaan');
  assert.strictEqual(cam.targetId, -1, 'kameranseuranta pois putken ajaksi');

  // Esc sulkee ja palauttaa kameran täsmälleen
  ymp.document.dispatchEvent('keydown', { key: 'Escape', preventDefault: () => {} });
  assert.strictEqual(ymp.body.children.find((el) => el.getAttribute('data-squid1369') === 'kaukoputki'), undefined);
  assert.strictEqual(skaala, 1, 'zoom palautui');
  assert.strictEqual(geo.direction.x, -135, 'kameran suunta palautui');
  assert.strictEqual(offset.x, 12, 'offset X palautui');
  assert.strictEqual(offset.y, -34, 'offset Y palautui');
  assert.strictEqual(cam.targetId, 1, 'kameranseuranta palautui');

  // Yhteys katkeaa -> kaukoputki ei jää auki ja elementit siivoutuvat
  ymp.ws.viesti({
    t: 'tila', vaihe: 2, nukke: 0, sniperIkkuna: false, ikkunaMs: 0, sniperit: [],
    pelaajat: [{ id: 1, nimi: 'Vartija', vartija: false, alue: 'parveke' }], // muurilta pois: Esc-sulkeminen unohtuu
  });
  ymp.ws.viesti({
    t: 'tila', vaihe: 1, nukke: 1, sniperIkkuna: true, ikkunaMs: 4000, sniperit: [],
    pelaajat: [{ id: 1, nimi: 'Vartija', vartija: true, alue: 'parveke' }],
  });
  assert.ok(ymp.body.children.find((el) => el.getAttribute('data-squid1369') === 'kaukoputki'));
  ymp.ws.viesti({ t: 'kaadu' });
  assert.strictEqual(ymp.body.children.find((el) => el.getAttribute('data-squid1369') === 'kaukoputki'), undefined, 'oma kuolema sulkee kaukoputken');
  assert.strictEqual(cam.targetId, 1);

  ymp.pois();
});

test('9. kill cam TV: ei tee mitään ilman televisiota; TV:n kanssa välittää pelaajalaukauksen tv1369:lle siirtämättä kameraa', () => {
  const g = luoHahmo(1, 'Vartija', 0, 20, 0);
  g._nimi = 'Vartija';
  const r = luoHahmo(2, 'R', 15, 25, 0);
  r._nimi = 'R';

  // Ilman televisiota -> ei kutsua tv1369:lle
  const ympIlman = luoSelainYmp({ hahmot: [g, r], omaIdx: 1 });
  const kutsutIlman = [];
  ympIlman.win.tv1369 = { naytaLaukaus: (m) => kutsutIlman.push(m), asetaTv: () => {}, pois: () => {} };
  ympIlman.ws.viesti({ t: 'laukaus', kohdeId: 2, kohdeNimi: 'R', ampuja: 'pelaaja', ampujaId: 1, ampujaNimi: 'Vartija', sniperit: [], x: 15, y: 25 });
  assert.strictEqual(kutsutIlman.length, 0);
  ympIlman.pois();

  // TV huoneessa -> pelaajalaukaus välittyy tv1369:lle, ohilaukaus ei, kamera ei siirry
  const ympTv = luoSelainYmp({ hahmot: [g, r], omaIdx: 1 });
  const kutsut = [];
  let asetetut = null;
  let poisKutsuja = 0;
  ympTv.win.tv1369 = {
    asetaTv: (c) => { asetetut = c; },
    naytaLaukaus: (m) => kutsut.push(m),
    pois: () => { poisKutsuja++; },
  };
  ympTv.kalusteet.set(999111, luoKaluste(999111, 42, 6, 0, 0));
  ympTv.win.S1369_KILL_CAM_TV_ID = 999111;
  let camMoved = 0;
  ympTv.engine.setRoomInstanceRenderingCanvasOffset = () => { camMoved++; };
  ympTv.ws.viesti({ t: 'laukaus', kohdeId: 2, kohdeNimi: 'R', ampuja: 'pelaaja', ampujaId: 1, ampujaNimi: 'Vartija', sniperit: [], x: 15, y: 25 });
  assert.strictEqual(kutsut.length, 1, 'tv1369.naytaLaukaus ei kutsuttu');
  assert.strictEqual(asetetut && asetetut.id, 999111, 'TV-id ei välittynyt');
  assert.strictEqual(camMoved, 0, 'kill cam ei saa siirtää kameraa');
  ympTv.ws.viesti({ t: 'laukaus', kohdeId: 2, kohdeNimi: 'R', ampuja: 'pelaaja', ampujaId: 1, ampujaNimi: 'Vartija', ohi: true, sniperit: [], x: 15, y: 25 });
  assert.strictEqual(kutsut.length, 1, 'ohilaukaus ei saa käynnistää kill camia');
  ympTv.ws.viesti({ t: 'laukaus', kohdeId: 2, kohdeNimi: 'R', ampuja: 'npc', ampujaNimi: 'Vartija', sniperit: [1031897], x: 15, y: 25 });
  assert.strictEqual(kutsut.length, 2, 'NPC-osuma tulee välittää tv1369:lle');
  assert.deepStrictEqual(kutsut[1].sniperit, [1031897], 'sniperit tulee välittää tv1369:lle');
  ympTv.ws.close();
  assert.strictEqual(poisKutsuja, 0, 'yhteyskatko ei saa purkaa TV:tä');
  ympTv.pois();
  assert.strictEqual(poisKutsuja, 0, 'pelin pois() ei saa purkaa TV:tä');
});

test('11. kill cam -uusinta: tähtäys huonekoordinaatteina, validointi, kohdePolku ja virheellinen tallenne ei estä laukausta', () => {
  const { tarkistaTahtaysTallenne, suurinViesti, TAHTAYS_MAX_NAYTE } = require(YDIN_POLKU);
  const kello = luoKello(1000);
  const ydin = luoYdin({ botitAlussa: false, kello: kello.nyt, arpa: () => 0.1 });

  // suurinViesti kattaa enimmäiskokoisen tähtäysnauhoitteen.
  const maxPayload = JSON.stringify({
    t: 'ammu',
    kohde: 'Kohde',
    tahtays: Array.from({ length: TAHTAYS_MAX_NAYTE }, (_, i) => ({ t: i * 30, x: 15.25, y: 20.75 })),
  });
  assert.ok(Buffer.byteLength(maxPayload) <= suurinViesti(), 'suurinViesti ei riitä täydelle tähtäysnauhoitteelle');

  // tarkistaTahtaysTallenne hylkää virheelliset.
  assert.strictEqual(tarkistaTahtaysTallenne(null), null);
  assert.strictEqual(tarkistaTahtaysTallenne([]), null);
  assert.strictEqual(tarkistaTahtaysTallenne([{ t: 100, x: 10, y: 10 }, { t: 50, x: 11, y: 11 }]), null, 'laskeva aikaleima');
  assert.strictEqual(tarkistaTahtaysTallenne([{ t: 0, x: 999, y: 10 }]), null, 'alueen ulkopuolella');
  assert.strictEqual(tarkistaTahtaysTallenne([{ t: 0, x: NaN, y: 10 }]), null, 'NaN');
  assert.strictEqual(tarkistaTahtaysTallenne(Array.from({ length: TAHTAYS_MAX_NAYTE + 1 }, (_, i) => ({ t: i, x: 10, y: 10 }))), null, 'liikaa näytteitä');

  const v = luoYhteys(ydin);
  const k = luoYhteys(ydin);
  v.laheta({ t: 'hei', nimi: 'V', x: 10, y: 54, d: 0 });
  k.laheta({ t: 'hei', nimi: 'K', x: 10, y: 54, d: 0 });
  kello.etene(16000, ydin);
  assert.strictEqual(ydin.tila().vaihe, 2);
  v.laheta({ t: 'sijainti', x: 10, y: 9, d: 0 });
  v.laheta({ t: 'sijainti', x: 48, y: 4, d: 0 });
  v.laheta({ t: 'vartija', paalla: true });
  v.laheta({ t: 'sijainti', x: 0, y: 20, d: 0 });
  k.laheta({ t: 'sijainti', x: 10, y: 30, d: 0 });
  while (ydin.tila().vaihe === 2) kello.etene(100, ydin);
  assert.strictEqual(ydin.tila().vaihe, 3);
  kello.etene(1000, ydin);
  k.laheta({ t: 'sijainti', x: 10, y: 29, d: 0 });
  while (ydin.tila().vaihe === 3) kello.etene(100, ydin);
  assert.strictEqual(ydin.tila().vaihe, 1);

  // Kohde liikkuu ikkunan aikana.
  kello.etene(200, ydin);
  k.laheta({ t: 'sijainti', x: 11, y: 29, d: 0 });

  // Lähetetään kelvollinen tähtäysnauhoite.
  const nauhoite = [
    { t: 0, x: 10, y: 30 },
    { t: 250, x: 11, y: 29 },
  ];
  v.tyhjenna();
  k.tyhjenna();
  v.laheta({ t: 'ammu', kohde: 'K', tahtays: nauhoite });
  const laukaus = k.viim('uusinnat') ? k.viim('uusinnat').laukaukset[0] : k.viim('laukaus'); // 1381: kaikki saavat laukauksen heti
  assert.ok(laukaus.uusinta, 'uusinta puuttuu');
  assert.deepStrictEqual(laukaus.uusinta.tahtays.map(({ x, y }) => ({ x, y })), nauhoite.map(({ x, y }) => ({ x, y })));
  assert.ok(Array.isArray(laukaus.uusinta.kohdePolku) && laukaus.uusinta.kohdePolku.length >= 2, 'kohdePolku puuttuu');

  // Clientin kill cam -piirto toimii ampujan silmin ilman poikkeuksia.
  const ctx = luoMockCtx();
  puhdas.piirraKillCamKuva(ctx, 320, 230, { ampujaNimi: 'V', kohdeNimi: 'K', ax: 0, ay: 20, kx: 11, ky: 29, uusinta: laukaus.uusinta }, 1000);
  assert.ok(ctx.ops.some((o) => o[0] === 'fillText' && o[1] === 'AMPUJAN SILMIN'));
});

// Kaukoputki auki: kellon ja kameran ohjaus, laukaus ristikon keskeltä.
const ajaTahtays = (fn) => {
  const oikeaNow = Date.now;
  let nyt = oikeaNow();
  Date.now = () => nyt;
  let ymp = null;
  try {
    const g = luoHahmo(1, 'Vartija', 0, 20, 0);
    g._nimi = 'Vartija';
    const hahmot = { R: luoHahmo(2, 'R', 15, 25, 0), S: luoHahmo(3, 'S', 22, 33, 0) };
    hahmot.R._nimi = 'R';
    hahmot.S._nimi = 'S';
    ymp = luoSelainYmp({ hahmot: [g, hahmot.R, hahmot.S], omaIdx: 1, kosketus: false });
    ymp.win.innerWidth = 800;
    ymp.win.innerHeight = 600;
    const cv = ymp.engine.getRoomInstanceRenderingCanvas();
    Object.assign(cv, { scale: 1, _scale: 1, width: 800, _width: 800, height: 600, _height: 600 });
    const tila = (ikkunaMs, vaihe = ikkunaMs ? 1 : 2) => {
      ymp.ws.viesti({
        t: 'tila', vaihe, nukke: 1, sniperIkkuna: ikkunaMs > 0, ikkunaMs, sniperit: [],
        pelaajat: [{ id: 1, nimi: 'Vartija', vartija: true, alue: 'parveke' }, { id: 2, nimi: 'R', alue: 'kentta' }, { id: 3, nimi: 'S', alue: 'kentta' }],
      });
      if (ikkunaMs) ymp.ws.viesti({ t: 'kohteet', idt: [2, 3] });
    };
    const putki = () => ymp.body.children.find((el) => el.getAttribute('data-squid1369') === 'kaukoputki');
    const kohdista = (nimi) => {
      const sp = cv.geometry.getScreenPosition(hahmot[nimi].getLocation());
      const x = -sp.x;
      const y = puhdas.KOHDE_KEHYS_K / 2 - sp.y;
      Object.assign(cv, { screenOffsetX: x, _screenOffsetX: x, screenOffsetY: y, _screenOffsetY: y });
    };
    const ammu = (nimi) => {
      if (nimi) kohdista(nimi);
      else Object.assign(cv, { screenOffsetX: 350, _screenOffsetX: 350, screenOffsetY: 250, _screenOffsetY: 250 });
      ymp.win.lahetaWinTapahtuma('pointerup', { type: 'pointerup', button: 0, pointerType: 'mouse' });
      ymp.win.lahetaWinTapahtuma('mouseup', { type: 'mouseup', button: 0 });
      for (const type of ['pointerdown', 'mousedown', 'click']) {
        for (const f of putki()._listeners.get(type) || []) f({ type, _s1369Test: true, button: 0, pointerType: 'mouse', stopPropagation() {}, stopImmediatePropagation() {}, preventDefault() {} });
      }
    };
    const laukaukset = () => ymp.lahetetytWs.filter((m) => m.t === 'ammu');
    fn({ ymp, tila, putki, ammu, laukaukset, etene: (ms) => { nyt += ms; } });
  } finally {
    if (ymp) ymp.pois();
    Date.now = oikeaNow;
  }
};
const kesto = (m) => m.tahtays[m.tahtays.length - 1].t - m.tahtays[0].t;
const vahvista = (ymp, nimi) => ymp.ws.viesti({ t: 'laukaus', ampuja: 'pelaaja', ampujaId: 1, ampujaNimi: 'Vartija', kohdeId: nimi === 'R' ? 2 : 3, kohdeNimi: nimi, sniperit: [], x: 15, y: 25 });

test('uusinta: tallenne jatkuu hudin yli ja lyhenee vasta vahvistetusta omasta taposta', () => {
  ajaTahtays(({ ymp, tila, ammu, laukaukset, etene }) => {
    tila(8000);
    etene(4000);
    ammu('R');
    vahvista(ymp, 'R');
    etene(700);
    ammu('S');
    assert.deepStrictEqual(laukaukset().map((m) => m.kohde), ['R', 'S']);
    assert.strictEqual(kesto(laukaukset()[0]), 4000);
    assert.strictEqual(kesto(laukaukset()[1]), 700, 'toinen tallenne sisältää ensimmäisen tähtäyksen');
  });
  ajaTahtays(({ tila, ammu, laukaukset, etene }) => {
    tila(8000);
    etene(3000);
    ammu(null);
    etene(900);
    ammu('R');
    assert.strictEqual(kesto(laukaukset()[0]), 3900, 'huti katkaisi nauhan');
  });
});

test('uusinta: ennen ikkunaa auki ollut kiikari ei siirrä kelloa eikä palvelin hylkää tallennetta', () => {
  const { tarkistaTahtaysTallenne } = require(YDIN_POLKU);
  ajaTahtays(({ ymp, tila, putki, ammu, laukaukset, etene }) => {
    tila(0, 3);
    ymp.win.lahetaWinTapahtuma('mousedown', { type: 'mousedown', button: 2, clientX: 400, clientY: 300, preventDefault() {} });
    ymp.win.lahetaWinTapahtuma('mouseup', { type: 'mouseup', button: 2 });
    assert.ok(putki(), 'kiikari ei auennut ennen ikkunaa');
    etene(12000);
    tila(8000);
    etene(3000);
    ammu('R');
    const m = laukaukset()[0];
    assert.strictEqual(m.tahtays[0].t, 0);
    assert.strictEqual(kesto(m), 3000);
    assert.ok(tarkistaTahtaysTallenne(m.tahtays), 'palvelin hylkää tallenteen');
    // Seuraava ikkuna samalla kiikarilla alkaa alusta.
    tila(0, 3);
    etene(20000);
    tila(8000);
    etene(1500);
    ammu('S');
    assert.strictEqual(kesto(laukaukset()[1]), 1500);
  });
});

test('uusinta: palvelin siirtää tähtäyksen kohteen kelloon, ja kohde seisoo ennen askelta', () => {
  const kello = luoKello(1000);
  const ydin = luoYdin({ botitAlussa: false, kello: kello.nyt, arpa: () => 0.1 });
  const v = luoYhteys(ydin);
  const k = luoYhteys(ydin);
  v.laheta({ t: 'hei', nimi: 'V', x: 10, y: 54, d: 0 });
  k.laheta({ t: 'hei', nimi: 'K', x: 10, y: 54, d: 0 });
  kello.etene(16000, ydin);
  v.laheta({ t: 'sijainti', x: 10, y: 9, d: 0 });
  v.laheta({ t: 'sijainti', x: 48, y: 4, d: 0 });
  v.laheta({ t: 'vartija', paalla: true });
  v.laheta({ t: 'sijainti', x: 0, y: 20, d: 0 });
  k.laheta({ t: 'sijainti', x: 10, y: 30, d: 0 });
  while (ydin.tila().vaihe === 2) kello.etene(100, ydin);
  kello.etene(1000, ydin);
  k.laheta({ t: 'sijainti', x: 10, y: 29, d: 0 });
  while (ydin.tila().vaihe === 3) kello.etene(100, ydin);
  kello.etene(4000, ydin);
  k.laheta({ t: 'sijainti', x: 11, y: 29, d: 0 });
  kello.etene(1000, ydin);
  v.laheta({ t: 'ammu', kohde: 'K', tahtays: [{ t: 0, x: 10, y: 29 }, { t: 700, x: 11, y: 29 }] });
  const u = v.viim('laukaus').uusinta;
  const osui = u.tahtays[1].t; // kello alkaa nuken kääntymisestä
  assert.ok(osui > 5000);
  assert.strictEqual(u.tahtays[0].t, osui - 700);
  assert.strictEqual(puhdas.interpoloiPolku(u.kohdePolku, osui - 2000).x, 10, 'kohde liukuu ennen askelta');
  assert.strictEqual(puhdas.interpoloiPolku(u.kohdePolku, osui - 1000).x, 11);
});

test('uusinta: nukke tuijottaa, kunnes koko kiikariotos on näytetty', () => {
  const kello = luoKello(1000);
  const ydin = luoYdin({ botitAlussa: false, kello: kello.nyt, arpa: () => 0.1 });
  const [v, k, l, m] = [1, 2, 3, 4].map(() => luoYhteys(ydin));
  [[v, 'V'], [k, 'K'], [l, 'L'], [m, 'M']].forEach(([q, nimi], i) => q.laheta({ t: 'hei', nimi, x: 10 + i * 3, y: 54, d: 0 }));
  kello.etene(16000, ydin);
  v.laheta({ t: 'sijainti', x: 10, y: 9, d: 0 });
  v.laheta({ t: 'sijainti', x: 48, y: 4, d: 0 });
  v.laheta({ t: 'vartija', paalla: true });
  v.laheta({ t: 'sijainti', x: 0, y: 20, d: 0 });
  [k, l, m].forEach((q, i) => q.laheta({ t: 'sijainti', x: 10 + i * 5, y: 30, d: 0 }));
  while (ydin.tila().vaihe === 2) kello.etene(100, ydin);
  kello.etene(1000, ydin);
  [k, l].forEach((q, i) => q.laheta({ t: 'sijainti', x: 10 + i * 5, y: 29, d: 0 }));
  while (ydin.tila().vaihe === 3) kello.etene(100, ydin);
  const ammu = (kohde) => v.laheta({ t: 'ammu', kohde, tahtays: [{ t: 0, x: 10, y: 29 }, { t: 700, x: 11, y: 29 }] });
  kello.etene(3000, ydin);
  ammu('K');
  kello.etene(3000, ydin);
  ammu('L');
  let ms = 0;
  while (ydin.tila().vaihe === 1 && ms < 20000) { kello.etene(100, ydin); ms += 100; }
  // 2 s ennen ensimmäistä tappoa + 3 s tappojen väli + 1,5 s viimeinen osuma
  // Palvelin 1.1.2027 19:47: ennen otosta huoneessa näkyy uhrin liike alusta asti (esiMs).
  if (!v.viim('uusinnat')) { // 1381: uusinta alkoi jo ensimmäisestä taposta, 3,5 s jäljellä + ruutu varoineen palvelimen vakioista + nukke paikallaan
    const ruutu = (VAKIOT.TAULU_MS || 6200) + (VAKIOT.TAULU_VARA_MS || 300);
    assert.ok(ms >= 3500 + ruutu + 1000 && ms <= 3500 + ruutu + 3000 + 300, 'nukke kääntyi ' + ms + ' ms kohdalla');
    return;
  }
  const esiMs = v.viim('uusinnat').esiMs;
  assert.ok(esiMs > 0, 'liike kesti kauemmin kuin otos näyttää');
  assert.ok(ms - esiMs >= 6400 && ms - esiMs <= 6700, 'nukke kääntyi ' + ms + ' ms kohdalla, josta liikettä ' + esiMs);
});

test('11b. virheellinen tähtäysnauhoite hylätään, mutta laukaus menee silti perille', () => {
  const kello = luoKello(1000);
  const ydin = luoYdin({ botitAlussa: false, kello: kello.nyt, arpa: () => 0.1 });
  const v = luoYhteys(ydin);
  const k = luoYhteys(ydin);
  v.laheta({ t: 'hei', nimi: 'V', x: 10, y: 54, d: 0 });
  k.laheta({ t: 'hei', nimi: 'K', x: 10, y: 54, d: 0 });
  kello.etene(16000, ydin);
  v.laheta({ t: 'sijainti', x: 10, y: 9, d: 0 });
  v.laheta({ t: 'sijainti', x: 48, y: 4, d: 0 });
  v.laheta({ t: 'vartija', paalla: true });
  v.laheta({ t: 'sijainti', x: 0, y: 20, d: 0 });
  k.laheta({ t: 'sijainti', x: 10, y: 30, d: 0 });
  while (ydin.tila().vaihe === 2) kello.etene(100, ydin);
  kello.etene(1000, ydin);
  k.laheta({ t: 'sijainti', x: 10, y: 29, d: 0 });
  while (ydin.tila().vaihe === 3) kello.etene(100, ydin);
  assert.strictEqual(ydin.tila().vaihe, 1);

  v.laheta({ t: 'ammu', kohde: 'K', tahtays: 'rikki' });
  const laukaus = v.viim('laukaus');
  assert.ok(laukaus, 'laukaus ei mennyt perille virheellisellä tallenteella');
  assert.strictEqual(laukaus.uusinta, undefined, 'virheellinen tallenne olisi pitänyt hylätä');
  assert.strictEqual(ydin.kuolemat.get('K'), 1);
});

test('12. ennätykset ja kuolemalaskuri: vihreä aika ilman punaista, yksi kuolema per laukaus, levytallennus', () => {
  const { lueTulokset, tallennaTulokset } = require(YDIN_POLKU);
  const os = require('node:os');
  const tmpFile = path.join(os.tmpdir(), `squid-tulokset-testi-${Date.now()}.json`);
  try {
    const kello = luoKello(1000);
    const ennatykset = new Map();
    const kuolemat = new Map();
    const ydin = luoYdin({
      kello: kello.nyt,
      botitAlussa: false, arpa: () => 0.1,
      ennatykset,
      kuolemat,
      tallenna: (t) => tallennaTulokset(tmpFile, t),
    });
    const a = luoYhteys(ydin);
    const b = luoYhteys(ydin);
    a.laheta({ t: 'hei', nimi: 'A', x: 10, y: 54, d: 0 });
    b.laheta({ t: 'hei', nimi: 'B', x: 12, y: 54, d: 0 });
    kello.etene(16000, ydin);
    assert.strictEqual(ydin.tila().vaihe, 2);
    a.laheta({ t: 'sijainti', x: 10, y: 40, d: 0 });
    b.laheta({ t: 'sijainti', x: 12, y: 40, d: 0 });

    // Odotetaan vihreää 2 s (punaisen aika ei saa laskea ylitysaikaan).
    const alkuAikaMs = ydin.tila().aikaMs;
    kello.etene(2000, ydin);
    const vihreaAika = Math.max(0, Math.round(VAKIOT.KESTO_MS - ydin.tila().aikaMs));
    assert.ok(ydin.tila().aikaMs < alkuAikaMs, 'pelikellon pitää kulua vihreällä');

    // A liikkuu maaliin vihreän aikana.
    a.laheta({ t: 'sijainti', x: 10, y: 9, d: 0 });
    const maali = a.viim('maali');
    assert.ok(maali, 'maali puuttuu');
    assert.strictEqual(maali.uusiEnnatys, true);
    assert.strictEqual(maali.ylitysMs, vihreaAika);
    assert.strictEqual(ennatykset.get('A').ms, vihreaAika);

    // B liikkuu punaisella -> kuolee kerran (ei kahdesti).
    while (ydin.tila().vaihe === 2) kello.etene(100, ydin);
    assert.strictEqual(ydin.tila().vaihe, 3);
    kello.etene(700, ydin);
    b.laheta({ t: 'sijainti', x: 12, y: 39, d: 0 });
    kello.etene(12000, ydin);
    assert.strictEqual(kuolemat.get('B'), 1, 'B:llä pitää olla täsmälleen 1 kuolema');

    // Luetaan levyltä uudelleen (vastaa uudelleenkäynnistystä).
    const ladattu = lueTulokset(tmpFile);
    assert.strictEqual(ladattu.ennatykset.get('A').ms, vihreaAika);
    assert.strictEqual(ladattu.kuolemat.get('B'), 1);

    // Uudelleen yhdistäessä oma aika ja omat kuolemat tulevat tilastot-viestissä.
    const ydin2 = luoYdin({ botitAlussa: false, kello: kello.nyt, ennatykset: ladattu.ennatykset, kuolemat: ladattu.kuolemat });
    const a2 = luoYhteys(ydin2);
    a2.laheta({ t: 'hei', nimi: 'A', x: 10, y: 50, d: 0 });
    const til = a2.viim('tilastot');
    assert.ok(til, 'tilastot-viesti puuttuu hei:n jälkeen');
    assert.strictEqual(til.oma.ms, vihreaAika);
    assert.strictEqual(til.oma.kuolemat, 0);
    assert.strictEqual(til.ennatykset[0].nimi, 'A');
    assert.strictEqual(til.kuolemat[0].nimi, 'B');
    assert.strictEqual(til.kuolemiaYht, 1);
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
});

test('13. Tilastot-taulu: kuvake mykistyksen vieressä, oletuksena kiinni, avaus/sulku, sisällöt ja pois()', () => {
  const g = luoHahmo(1, 'A', 10, 50, 0);
  g._nimi = 'A';
  const ymp = luoSelainYmp({ hahmot: [g], omaIdx: 1 });
  const nappi = ymp.body.children.find((el) => el.className === 's1369-ennatykset-nappi');
  const paneeli = ymp.body.children.find((el) => el.className === 's1369-ennatykset');
  assert.ok(nappi, 'Tilastot-kuvake puuttuu');
  assert.ok(paneeli, 'Tilastot-paneeli puuttuu');
  assert.strictEqual(paneeli.style.display, 'none', 'Taulun pitää olla kiinni oletuksena');
  assert.strictEqual(nappi.getAttribute('aria-expanded'), 'false');

  ymp.ws.viesti({
    t: 'tilastot',
    ennatykset: [{ nimi: 'A', ms: 12340 }],
    kuolemat: [{ nimi: 'B', maara: 4 }],
    kuolemiaYht: 31,
    huone: { yritykset: 87, lapi: 12 },
    oma: { ms: 12340, kuolemat: 1 },
  });

  for (const fn of nappi._listeners.get('click') || []) fn({ stopPropagation() {} });
  assert.strictEqual(paneeli.style.display, 'block', 'Taulu ei auennut');
  assert.strictEqual(nappi.getAttribute('aria-expanded'), 'true');
  const tekstit = [];
  const keraa = (el) => {
    if (!el) return;
    if (el.textContent) tekstit.push(el.textContent);
    for (const c of el.children || []) keraa(c);
  };
  keraa(paneeli);
  assert.ok(tekstit.some((t) => t.includes('12,34 s')), 'oma/listan aika puuttuu');
  assert.strictEqual(nappi.title, 'Tilastot');
  assert.ok(tekstit.includes('Tilastot') && !tekstit.some((t) => /ennäty/i.test(t)), 'taulun nimi on Tilastot');
  assert.ok(tekstit.includes('Läpi päässeet / yrittäneet') && tekstit.includes('12 / 87'), 'koko huoneen luku puuttuu');
  // Omistaja 1.1.2027 06:24 ja 19:22: taulussa on vain kuolemien kokonaismäärä, ei pelaajakohtaista listaa.
  assert.ok(tekstit.includes('Kuolemia yhteensä') && tekstit.includes('31'), 'kuolemien summa puuttuu');
  assert.ok(!tekstit.some((t) => /kuolleet/i.test(t) || t.includes('B')), 'kuolleita pelaajia ei saa listata');

  // Ohje avautuu omasta napista ja sulkee taulun, ja päinvastoin.
  const ohjeNappi = ymp.body.children.find((el) => el.className === 's1369-ohje-nappi');
  const ohje = ymp.body.children.find((el) => el.className === 's1369-ohje');
  const paina = (n) => { for (const fn of n._listeners.get('click') || []) fn({ stopPropagation() {} }); };
  assert.strictEqual(ohje.style.display, 'none');
  paina(ohjeNappi);
  assert.deepStrictEqual([ohje.style.display, paneeli.style.display], ['block', 'none']);
  paina(nappi);
  assert.deepStrictEqual([ohje.style.display, paneeli.style.display], ['none', 'block']);

  // Suljetaan napista.
  for (const fn of nappi._listeners.get('click') || []) fn({ stopPropagation() {} });
  assert.strictEqual(paneeli.style.display, 'none', 'Taulu ei sulkeutunut');

  ymp.pois();
  assert.strictEqual(ymp.body.children.find((el) => el.className === 's1369-ennatykset-nappi'), undefined);
  assert.strictEqual(ymp.body.children.find((el) => el.className === 's1369-ennatykset'), undefined);
  assert.strictEqual(ymp.body.children.find((el) => /s1369-ohje/.test(el.className)), undefined);
});

test('13b. komennot eivät mene huonechattiin: lähtevä viesti pysäytetään, komento toimii tasan kerran', () => {
  const PUHE = 1314, HUUTO = 2085, KUISKAUS = 1543;
  const aja = (omaIdx) => {
    const g = luoHahmo(omaIdx, 0, 10, 53, 0);
    g._nimi = 'A';
    const ymp = luoSelainYmp({ hahmot: [g], omaIdx });
    // Clientin oma pysäytyspiste (SocketConnection.subscribePacketInterceptor), sama päätöslogiikka.
    const pysayttajat = new Set();
    const verkko = [];
    const conn = {
      _cryptoState: {},
      _messages: { _composers: new Map() },
      send() {},
      handleMessages() {},
      subscribePacketInterceptor(fn) { pysayttajat.add(fn); return () => pysayttajat.delete(fn); },
    };
    ymp.engine._roomSessionManager.conn = conn;
    const kay = () => { for (const f of [...ymp.intervals.values()]) (f.fn || f)(); };
    kay(); kay();
    const laheta = (header, ...args) => {
      let estetty = false;
      for (const f of pysayttajat) { const r = f({ direction: 'OUT', header, arguments: args, timestamp: 0 }); if (r && r.blocked) estetty = true; }
      if (!estetty) {
        verkko.push(args[0]);
        const kaiku = { parser: { roomIndex: omaIdx, message: header === KUISKAUS ? args[0].slice(args[0].indexOf(' ') + 1) : args[0] } };
        conn.handleMessages(kaiku); conn.handleMessages(kaiku); // viesti tulee koukulle kahdesti
      }
    };
    const komennot = () => ymp.lahetetytWs.filter((m) => m.t === 'komento' || m.t === 'lopeta').map((m) => m.nimi || m.t);
    const ilmoitus = () => ymp.body.children.filter((el) => el.getAttribute && el.getAttribute('data-squid1369') === 'ilmoitus').map((el) => el.textContent);
    return { ymp, laheta, verkko, komennot, ilmoitus, pysayttajat };
  };

  const t = aja(24.5); // käyttäjä 245 on sallittu
  t.ymp.ws.readyState = 3;
  t.laheta(PUHE, '!bots', 0, '');
  assert.deepStrictEqual(t.verkko, [], 'komento ei mene huoneeseen ilman yhteyttäkään');
  assert.strictEqual(t.komennot().length, 0);
  assert.ok(/ei yhteyttä/.test(t.ilmoitus().join()), 'yhteyden puute kerrotaan pelaajalle');
  t.ymp.ws.readyState = 1;
  t.laheta(PUHE, '!bots', 0, '');
  t.laheta(PUHE, ' !SNIPER ', 0, '');
  t.laheta(HUUTO, '!Restart', 0, '');
  t.laheta(KUISKAUS, 'Joku !lounge', 0);
  t.laheta(KUISKAUS, ' !bots', 0);
  t.laheta(PUHE, '!lopeta', 0, '');
  assert.deepStrictEqual(t.verkko, [], 'yksikään komento ei mene huoneeseen');
  assert.deepStrictEqual(t.komennot(), ['bots', 'sniper', 'restart', 'lounge', 'bots', 'lopeta'], 'jokainen toimii tasan kerran');
  t.laheta(PUHE, '!scope', 0, '');
  assert.deepStrictEqual(t.verkko, []);
  t.laheta(PUHE, 'kokeile !scope', 0, '');
  t.laheta(PUHE, 'moi', 0, '');
  t.laheta(PUHE, 'squid-43', 0, '');
  t.laheta(KUISKAUS, 'Joku kokeile !bots', 0);
  t.laheta(2228, '!bots');
  assert.deepStrictEqual(t.verkko, ['kokeile !scope', 'moi', 'squid-43', 'Joku kokeile !bots', '!bots'], 'muu puhe ja muut paketit menevät läpi');
  assert.strictEqual(t.komennot().length, 6);
  t.ymp.ws.viesti({ t: 'virhe', syy: 'komento' });
  assert.ok(/ei onnistunut/.test(t.ilmoitus().join()), 'palvelimen hylkäys kerrotaan');
  t.ymp.pois();
  assert.strictEqual(t.pysayttajat.size, 0, 'pois() purkaa koukun');
  assert.strictEqual(t.ilmoitus().length, 0, 'pois() poistaa ilmoituksen');

  const m = aja(3); // käyttäjä 30 ei ole sallittu
  m.laheta(PUHE, '!bots', 0, '');
  m.laheta(PUHE, '!lopeta', 0, '');
  assert.deepStrictEqual(m.verkko, ['!bots', '!lopeta'], 'ilman oikeutta tavallinen puhe');
  assert.strictEqual(m.komennot().length, 0);
  m.ymp.pois();
});

test('14. katselmointikorjaukset: puuttuva geometry ei avaa rikkinäistä putkea ja kanvaspuskuri nollataan', () => {
  const g = luoHahmo(1, 'Vartija', 0, 20, 0);
  g._nimi = 'Vartija';
  const ymp = luoSelainYmp({ hahmot: [g], omaIdx: 1, kosketus: false });
  ymp.engine.getRoomInstanceRenderingCanvas = () => ({ scale: 1, width: 800, height: 600, screenOffsetX: 0, screenOffsetY: 0 });
  ymp.ws.viesti({
    t: 'tila',
    vaihe: 1,
    nukke: 1,
    sniperIkkuna: true,
    ikkunaMs: 4000,
    sniperit: [],
    pelaajat: [{ id: 1, nimi: 'Vartija', vartija: true, alue: 'parveke' }],
  });
  assert.strictEqual(ymp.body.children.find((el) => el.getAttribute('data-squid1369') === 'kaukoputki'), undefined, 'putki ei saa aueta ilman geometrya');
  ymp.pois();
});

test('15. kaukoputken hiekkatäyttö: molemmat seinät, päällä putken ajan, täsmällinen palautus ja ei oliovuotoa', () => {
  const luodutTekstuurit = [];
  const tuhotutTekstuurit = [];
  const luodutKankaat = [];
  let jaettuSandTuhottu = false;

  class FakeTex {
    constructor(canvas, onDestroy) {
      this.canvas = canvas;
      this.width = (canvas && canvas.width) || 0;
      this.height = (canvas && canvas.height) || 0;
      this.destroyed = false;
      this._onDestroy = onDestroy || null;
    }
    destroy() {
      if (this.destroyed) return;
      this.destroyed = true;
      if (this._onDestroy) this._onDestroy();
      else tuhotutTekstuurit.push(this);
    }
    static from(canvas) {
      const t = new FakeTex(canvas);
      luodutTekstuurit.push(t);
      return t;
    }
  }

  const ajaSeina = (nimi, ox, oy, odotettuDx) => {
    luodutTekstuurit.length = 0;
    tuhotutTekstuurit.length = 0;
    luodutKankaat.length = 0;
    jaettuSandTuhottu = false;

    const g = luoHahmo(1, 'Vartija', ox, oy, 0);
    g._nimi = 'Vartija';
    const ymp = luoSelainYmp({ hahmot: [g], omaIdx: 1 });

    // Seurataan luotuja kankaita ja tuetaan drawImage + createPattern jäljitelmässä.
    const alkupCreate = ymp.document.createElement;
    ymp.document.createElement = (tag) => {
      const el = alkupCreate(tag);
      if (String(tag).toLowerCase() === 'canvas') {
        luodutKankaat.push(el);
        const alkupGetCtx = el.getContext.bind(el);
        el.getContext = (type) => {
          const ctx = alkupGetCtx(type);
          if (ctx) {
            ctx.drawImage = (...args) => ctx.ops.push(['drawImage', ...args]);
            ctx.scale = (...args) => ctx.ops.push(['scale', ...args]);
            ctx.createPattern = (img, mode) => ({ _pat: true, img, mode });
          }
          return ctx;
        };
      }
      return el;
    };

    const alkupLattiaTex = { id: 'alkup-lattia-' + nimi, width: 640, height: 480 };
    const alkupSeinaTex = { id: 'alkup-seina-' + nimi, width: 200, height: 300 };
    class FakePlane {
      constructor(type, tex, w, h) {
        this.type = type;
        this._planeTexture = tex;
        this._width = w;
        this._height = h;
        this._geometryUpdateId = 7;
      }
      get planeTexture() {
        return this._planeTexture;
      }
    }
    const lattiaTaso = new FakePlane(2, alkupLattiaTex, 640, 480);
    const seinaTaso = new FakePlane(1, alkupSeinaTex, 200, 300);
    const huoneObj = {
      visualization: {
        _planes: [lattiaTaso, seinaTaso],
        _typeVisibility: [false, true, true, true],
        _visiblePlanes: [lattiaTaso, seinaTaso],
        _visiblePlaneSpriteNumbers: [0, 1],
      },
    };
    const jaettuSandTex = new FakeTex({ width: 129, height: 70 }, () => { jaettuSandTuhottu = true; });
    // Kuten oikeassa pelissä: kuva on vapautettu muistista (resource null), pikselit saa vain renderöijältä,
    // ja alin kerros on pelkkä valkoinen pohja.
    const pohjaTex = new FakeTex({ width: 129, height: 70 });
    const luetut = [];
    const renderoija = { extract: { canvas: (t) => { const c = { tagName: 'CANVAS', width: 129, height: 70, lahde: t }; luetut.push(c); return c; } } };
    const lahde = { resource: null, _events: { update: [{ context: {} }, { context: { _renderer: renderoija } }] } };
    jaettuSandTex.source = lahde;
    pohjaTex.source = lahde;
    pohjaTex.frame = { x: 0, y: 0, width: 129, height: 70 };
    jaettuSandTex.frame = { x: 0, y: 0, width: 129, height: 70 };
    const sandObj = {
      id: 9001,
      type: 'xmas14_sand',
      getLocation: () => ({ x: 10, y: 10, z: 0 }),
      model: { arvot: { furniture_alpha_multiplier: 1 }, getValue(k) { return this.arvot[k]; }, setValue(k, v) { this.arvot[k] = v; } },
      visualization: {
        totalSprites: 3,
        getSprite: (i) => [{ visible: true, texture: pohjaTex }, { visible: true, texture: jaettuSandTex }, { visible: true, texture: null }][i],
      },
    };
    ymp.engine.getRoomInstance = () => ({
      getRoomObjectsForCategory: (cat) => {
        if (cat === 0) return [huoneObj];
        if (cat === 10) return [sandObj];
        return [];
      },
    });

    let skaala = 1;
    let offset = new FakeVec(0, 0, 0);
    const cam = { targetId: 1 };
    const geo = {
      direction: new FakeVec(-135, 30, 0),
      location: new FakeVec(10, 10, 10),
      directionAxis: new FakeVec(1, 1, -1),
      setDepthVector(v) { this._depth = v; },
      getScreenPoint: (p) => ({ x: (p.x - p.y) * 16, y: (p.x + p.y) * 8 - (p.z || 0) * 16 }),
      getScreenPosition: (p) => ({ x: (p.x - p.y) * 16, y: (p.x + p.y) * 8 - (p.z || 0) * 16 }),
    };
    const cv = {
      geometry: geo, _scale: 1, scale: 1, _width: 800, _height: 600, width: 800, height: 600,
      _screenOffsetX: 0, _screenOffsetY: 0, screenOffsetX: 0, screenOffsetY: 0,
      _effectDirection: new FakeVec(-135, 30, 0),
    };
    ymp.engine.getRoomCamera = () => cam;
    ymp.engine.getRoomInstanceRenderingCanvas = () => cv;
    ymp.engine.getRoomInstanceGeometry = () => geo;
    ymp.engine.getRoomInstanceRenderingCanvasScale = () => skaala;
    ymp.engine.setRoomInstanceRenderingCanvasScale = (_h, _c, s) => { skaala = s; cv._scale = s; cv.scale = s; };
    ymp.engine.getRoomInstanceRenderingCanvasOffset = () => offset;
    ymp.engine.setRoomInstanceRenderingCanvasOffset = (_h, _c, o) => { offset = o; cv._screenOffsetX = o.x; cv._screenOffsetY = o.y; };

    const kierros = (k) => {
      ymp.ws.viesti({
        t: 'tila', vaihe: 1, nukke: 1, sniperIkkuna: true, ikkunaMs: 4000, sniperit: [],
        pelaajat: [{ id: 1, nimi: 'Vartija', vartija: true, alue: 'parveke' }],
      });
      assert.strictEqual(geo.direction.x, odotettuDx, `${nimi} kierros ${k}: kulma`);
      assert.strictEqual(lattiaTaso._geometryUpdateId, -1, `${nimi} kierros ${k}: lattia merkitty päivitettäväksi`);
      const texA = lattiaTaso.planeTexture;
      const texB = lattiaTaso.planeTexture;
      assert.notStrictEqual(texA, alkupLattiaTex, `${nimi} kierros ${k}: hiekkatäyttö päällä`);
      assert.strictEqual(texA, texB, `${nimi} kierros ${k}: sama välimuistitekstuuri palautetaan`);
      assert.strictEqual(luetut.length, k, `${nimi} kierros ${k}: pikselit luettiin renderöijältä`);
      assert.strictEqual(luetut[k - 1].lahde, jaettuSandTex, `${nimi} kierros ${k}: kuva on hiekkakerros eikä valkoinen pohja`);
      assert.strictEqual(luetut[k - 1].width, 0, `${nimi} kierros ${k}: luettu kangas vapautettu`);
      assert.strictEqual(sandObj.model.arvot.furniture_alpha_multiplier, 0, `${nimi} kierros ${k}: hiekkaesineen reunaviivat piilossa`);
      assert.strictEqual(texA.width, 640);
      assert.strictEqual(texA.height, 480);
      assert.strictEqual(seinaTaso.planeTexture, alkupSeinaTex, `${nimi} kierros ${k}: seinätaso koskematon`);

      // Suljetaan Escillä ja varmistetaan täsmällinen palautus.
      ymp.document.dispatchEvent('keydown', { key: 'Escape', preventDefault: () => {} });
      assert.strictEqual(lattiaTaso.planeTexture, alkupLattiaTex, `${nimi} kierros ${k}: lattia palautui alkuperäiseksi`);
      assert.strictEqual(Object.prototype.hasOwnProperty.call(lattiaTaso, 'planeTexture'), false, `${nimi} kierros ${k}: oma getter poistettu`);
      assert.strictEqual(sandObj.model.arvot.furniture_alpha_multiplier, 1, `${nimi} kierros ${k}: hiekkaesine palautui näkyviin`);
      assert.strictEqual(texA.destroyed, true, `${nimi} kierros ${k}: luotu tekstuuri tuhottu`);
      assert.strictEqual(jaettuSandTuhottu, false, `${nimi} kierros ${k}: jaettua hiekkatekstuuria ei tuhottu`);
      assert.strictEqual(luodutTekstuurit.length - tuhotutTekstuurit.length, 0, `${nimi} kierros ${k}: ei elossa olevaa tekstuurivuotoa`);
      for (const c of luodutKankaat) {
        if (c.getAttribute('data-squid1369') === 'kaukoputki') continue;
        assert.strictEqual(c.width, 0, `${nimi} kierros ${k}: kankaan leveys nollattu`);
        assert.strictEqual(c.height, 0, `${nimi} kierros ${k}: kankaan korkeus nollattu`);
      }

      // Suljetaan ikkuna tilaviestillä ennen seuraavaa avausta.
      ymp.ws.viesti({
        t: 'tila', vaihe: 2, nukke: 0, sniperIkkuna: false, ikkunaMs: 0, sniperit: [],
        pelaajat: [{ id: 1, nimi: 'Vartija', vartija: false, alue: 'parveke' }],
      });
    };

    kierros(1);
    const lkm1 = luodutTekstuurit.length - tuhotutTekstuurit.length;
    kierros(2);
    const lkm2 = luodutTekstuurit.length - tuhotutTekstuurit.length;
    assert.strictEqual(lkm1, 0, `${nimi}: 1. avauksen jälkeen elossa olevia tekstuureja 0`);
    assert.strictEqual(lkm2, 0, `${nimi}: 2. avauksen jälkeen elossa olevia tekstuureja 0`);

    ymp.pois();
  };

  ajaSeina('vasen', 0, 20, 0);
  ajaSeina('taka', 20, 0, 90);
});

test('16. ohjetekstit: chattikentän yläpuolella, isompi teksti, resize, puuttuva kenttä ja siivous', () => {
  // Puhdas laskenta: mitattu 1751x1153 sivu
  const s1 = puhdas.laskeViestiriviSijainti({
    leveys: 1751,
    korkeus: 1153,
    chattiRect: { left: 666, top: 1097, width: 372, height: 40 },
    palkkiRect: { left: 0, top: 1081, width: 1751, height: 72 },
  });
  assert.strictEqual(s1.left, 852, 'keskitetty chattikenttään (666 + 372/2)');
  assert.ok(s1.bottom >= 80, 'ylittää sekä chattikentän että 72 px alapalkin');
  assert.ok(s1.fontSize >= 17, 'teksti on selvästi isompi kuin vanha 14px');

  // Kapea puhelin ja puuttuva chattikenttä
  const sMobiili = puhdas.laskeViestiriviSijainti({
    leveys: 360,
    korkeus: 640,
    chattiRect: null,
    palkkiRect: null,
  });
  assert.strictEqual(sMobiili.left, 180);
  assert.strictEqual(sMobiili.bottom, 84, 'varakohta alapalkin yläpuolella');
  assert.ok(sMobiili.maxWidth <= 336, 'mahtuu 360 px näytölle');

  // Kaukoputki auki: ei peitä tähtäintä eikä putken alatekstiä (bottom >= 40)
  const sPutki = puhdas.laskeViestiriviSijainti({
    leveys: 1024,
    korkeus: 600,
    chattiRect: { left: 320, top: 540, width: 360, height: 40 },
    palkkiRect: { left: 0, top: 528, width: 1024, height: 72 },
    putkiAuki: true,
    putkiSade: 144,
  });
  assert.ok(sPutki.bottom >= 40, 'putken alateksti ei peity');
  const putkiAla = 300 + 144 + 38;
  assert.ok(600 - sPutki.bottom >= putkiAla, 'ei peitä kaukoputken kelloa/tähtäintä');

  // Selainajossa: chattikentän sijainti ja resize-kuuntelija
  const p = luoHahmo(1, 'A', 10, 53, 0);
  p._nimi = 'A';
  const ymp = luoSelainYmp({ hahmot: [p], omaIdx: 1 });
  let chattiRect = { left: 500, top: 550, width: 300, height: 40 };
  let palkkiRect = { left: 0, top: 528, width: 1000, height: 72 };
  ymp.win.innerWidth = 1000;
  ymp.win.innerHeight = 600;
  ymp.document.querySelector = (sel) => {
    if (sel === 'input#darkui-chat-input') return { getBoundingClientRect: () => chattiRect };
    if (sel === '.nitro-toolbar') return { getBoundingClientRect: () => palkkiRect };
    return null;
  };
  ymp.ws.viesti({ t: 'tila', vaihe: 0, jaljellaMs: 10000, laskentaKaynnissa: true, pelaajat: [{ id: 1, nimi: 'A', alue: 'lahto' }] });
  const rivi = ymp.body.children.find((el) => el.getAttribute('data-squid1369') === 'viestirivi');
  assert.ok(rivi, 'viestirivi luodaan');
  assert.strictEqual(rivi.style.left, '650px', 'keskitetty chattikenttään');
  assert.strictEqual(rivi.style.bottom, '80px', 'palkin ja chattikentän yläpuolella');

  // Ikkunan koon muutos päivittää paikan
  chattiRect = { left: 200, top: 440, width: 200, height: 40 };
  palkkiRect = { left: 0, top: 428, width: 600, height: 72 };
  ymp.win.innerWidth = 600;
  ymp.win.innerHeight = 500;
  for (const fn of ymp.winListeners.get('resize') || []) fn();
  assert.strictEqual(rivi.style.left, '300px', 'päivittyi resizen jälkeen');
  assert.strictEqual(rivi.style.bottom, '80px');

  ymp.pois();
  assert.strictEqual(ymp.body.children.find((el) => el.getAttribute('data-squid1369') === 'viestirivi'), undefined, 'viestirivi siivottu');
  assert.strictEqual((ymp.winListeners.get('resize') || new Set()).size, 0, 'resize-kuuntelija poistettu');
});

test('zoomivinkki: tulijalle viestirivin yläpuolelle, pois zoomatessa, kierroksen alussa ja poistuessa, piilossa kiikarissa', () => {
  const aja = (kosketus, fn) => {
    const g = luoHahmo(1, 'Vartija', 0, 20, 0);
    g._nimi = 'Vartija';
    const ymp = luoSelainYmp({ hahmot: [g], omaIdx: 1, kosketus });
    const cv = ymp.engine.getRoomInstanceRenderingCanvas();
    Object.assign(cv, { scale: 1, _scale: 1, width: ymp.win.innerWidth, _width: ymp.win.innerWidth });
    const vinkki = () => ymp.body.children.find((el) => el.getAttribute('data-squid1369') === 'zoomvinkki');
    const tila = (vaihe) => ymp.ws.viesti({ t: 'tila', vaihe, nukke: 0, jaljellaMs: 9000, sniperit: [], pelaajat: [{ id: 1, nimi: 'Vartija', vartija: true, alue: 'parveke' }] });
    [...ymp.intervals.values()].forEach((f) => f());
    fn({ ymp, cv, vinkki, tila });
    ymp.pois();
    assert.strictEqual(vinkki(), undefined);
  };
  aja(false, ({ ymp, cv, vinkki, tila }) => {
    assert.ok(/Ctrl \+ hiiren rulla pelin päällä/.test(vinkki().textContent));
    assert.ok(vinkki().style.cssText.includes('pointer-events:none'));
    tila(2); // kesken kierroksen tullut näkee vinkin seuraavaan alkuun asti
    [...ymp.intervals.values()].forEach((f) => f());
    assert.ok(vinkki());
    ymp.win.lahetaWinTapahtuma('mousedown', { type: 'mousedown', button: 2, clientX: 400, clientY: 300, preventDefault() {} });
    [...ymp.intervals.values()].forEach((f) => f());
    assert.strictEqual(vinkki().style.display, 'none', 'näkyy kiikarissa');
    ymp.win.lahetaWinTapahtuma('mouseup', { type: 'mouseup', button: 2 });
    ymp.win.lahetaWinTapahtuma('mousedown', { type: 'mousedown', button: 2, clientX: 400, clientY: 300, preventDefault() {} });
    [...ymp.intervals.values()].forEach((f) => f());
    assert.strictEqual(vinkki().style.display, 'block');
    Object.assign(cv, { width: ymp.win.innerWidth * 2, _width: ymp.win.innerWidth * 2 });
    [...ymp.intervals.values()].forEach((f) => f());
    [...ymp.intervals.values()].forEach((f) => f());
    assert.strictEqual(vinkki(), undefined, 'zoomaus ei poistanut vinkkiä');
  });
  aja(true, ({ ymp, vinkki, tila }) => {
    assert.ok(/Näe pidemmälle: kirjoita :zoom.0.25/.test(vinkki().textContent));
    tila(0);
    tila(2);
    [...ymp.intervals.values()].forEach((f) => f());
    assert.strictEqual(vinkki(), undefined, 'kierroksen alku ei poistanut vinkkiä');
  });
});

test('17. kuolemailmoitukset: pelaaja/NPC/oma, monta yhtä aikaa, HTML-nimi, häviäminen ja siivous', () => {
  assert.deepStrictEqual(
    puhdas.muotoileKuolemaTeksti({ kohdeId: 2, kohdeNimi: 'Matti', ampuja: 'npc' }, 1),
    { teksti: 'Vartija ampui pelaajan Matti', onOma: false, ampuja: 'Vartija', kohde: 'Matti', kohta: '' }
  );
  assert.deepStrictEqual(
    puhdas.muotoileKuolemaTeksti({ kohdeId: 2, kohdeNimi: 'Matti', ampuja: 'pelaaja', ampujaNimi: 'Vartija1' }, 1),
    { teksti: 'Vartija1 ampui pelaajan Matti', onOma: false, ampuja: 'Vartija1', kohde: 'Matti', kohta: '' }
  );
  assert.deepStrictEqual(
    puhdas.muotoileKuolemaTeksti({ kohdeId: 1, kohdeNimi: 'Mina', ampuja: 'npc' }, 1),
    { teksti: 'Vartija ampui pelaajan Mina', onOma: true, ampuja: 'Vartija', kohde: 'Mina', kohta: '' }
  );

  // Katto ja häviäminen
  const lista = [
    { teksti: 'A kuoli', alku: 1000, seq: 1 },
    { teksti: 'B kuoli', alku: 1100, seq: 2 },
    { teksti: 'C kuoli', alku: 1200, seq: 3 },
    { teksti: 'D kuoli', alku: 1300, seq: 4 },
    { teksti: 'E kuoli', alku: 1400, seq: 5 },
    { teksti: 'F kuoli', alku: 1390, seq: 6 },
    { teksti: 'G kuoli', alku: 900, seq: 7 },
  ];
  const s1 = puhdas.suodataKuolemaIlmoitukset(lista, 1500);
  assert.strictEqual(s1.nakyvat.length, 5);
  assert.strictEqual(s1.nakyvat[0].teksti, 'E kuoli', 'uusin ylimpänä');
  assert.strictEqual(s1.piilossa, 2, '+ 2 muuta');
  const s2 = puhdas.suodataKuolemaIlmoitukset(lista, 1500 + puhdas.KUOLEMA_ILMOITUS_MS + 10);
  assert.strictEqual(s2.nakyvat.length, 0, 'vanhat häviävät ajan kuluttua');

  // Selainajo: elementti, HTML-nimi tekstinä, monta yhtä aikaa, pointer-events:none, siivous
  const p = luoHahmo(1, 'Oma', 10, 40, 0);
  p._nimi = 'Oma';
  const ymp = luoSelainYmp({ hahmot: [p], omaIdx: 1 });
  const xssNimi = '<img src=x onerror=alert(1)>';
  ymp.ws.viesti({ t: 'laukaus', kohdeId: 2, kohdeNimi: xssNimi, ampuja: 'npc', sniperit: [1031897], x: 10, y: 30, d: 0 });
  ymp.ws.viesti({ t: 'laukaus', kohdeId: 3, kohdeNimi: 'Toka', ampuja: 'pelaaja', ampujaId: 9, ampujaNimi: 'Vartija1', x: 11, y: 30, d: 0 });
  ymp.ws.viesti({ t: 'laukaus', kohdeId: 1, kohdeNimi: 'Oma', ampuja: 'npc', sniperit: [1031897], x: 10, y: 40, d: 0 });
  ymp.ws.viesti({ t: 'laukaus', kohdeId: 4, kohdeNimi: 'Neljas', ampuja: 'npc', sniperit: [1031897], x: 12, y: 30, d: 0 });
  ymp.ws.viesti({ t: 'laukaus', kohdeId: 5, kohdeNimi: 'Viides', ampuja: 'npc', sniperit: [1031897], x: 13, y: 30, d: 0 });

  const kEl = ymp.body.children.find((el) => el.getAttribute('data-squid1369') === 'kuolemat');
  assert.ok(kEl, 'kuolemailmoituskontti puuttuu');
  assert.ok(kEl.style.cssText.includes('pointer-events:none'), 'pointer-events:none vaaditaan');
  assert.ok(kEl.style.cssText.includes('z-index:99999'), 'näkyy myös kaukoputken päällä');
  const tekstit = kEl.children.map((c) => c.getAttribute('aria-label'));
  assert.deepStrictEqual(tekstit.slice(0, 4), ['Viides', 'Neljas', 'Oma'].map((n) => `Vartija ampui pelaajan ${n}`).concat('Vartija1 ampui pelaajan Toka'), 'uusin ylimpänä');
  assert.ok(kEl.children[2].style.cssText.includes('#e0262f'), 'oma kuolema erottuu värillä');

  // Tarkistetaan HTML-nimi erikseen (vain textContent, ei innerHTML)
  ymp.ws.viesti({ t: 'laukaus', kohdeId: 6, kohdeNimi: xssNimi, ampuja: 'npc', sniperit: [1031897], x: 10, y: 30, d: 0 });
  assert.strictEqual(kEl.children[0].children[2].textContent, xssNimi);
  assert.strictEqual(kEl.children[0].children[2].children.length, 0, 'HTML-nimi ei luo lapsielementtejä');
  assert.strictEqual(kEl.children[5].textContent, '+ 1 muuta');

  // Yhteyden katkeaminen siivoaa ilmoitukset
  ymp.ws.close();
  assert.strictEqual(kEl.children.length, 0, 'yhteysKatkesi siivoaa ilmoitukset');

  // pois() poistaa kontin ja ajastimet
  ymp.pois();
  assert.strictEqual(ymp.body.children.find((el) => el.getAttribute('data-squid1369') === 'kuolemat'), undefined, 'pois() poistaa kuolemailmoituskontin');
});

test('18. mykistys- ja ennätysnapit: vasen reuna allekkain, eivät peity ilmoitusten tai taulun alle, klikkaus ja siivous', () => {
  const napit = puhdas.laskeSivuNapitSijainti(360, 640);
  assert.strictEqual(napit.left, 12);
  assert.ok(napit.koko >= 44, 'helppo osua sormella');
  assert.ok(napit.mykkaTop > napit.tauluTop + napit.koko - 1, 'napit ovat allekkain ilman päällekkäisyyttä');
  const taulu = puhdas.laskeTauluSijainti(360, 640);
  assert.ok(taulu.left >= napit.oikeaReuna, 'avattu taulu ei peitä nappeja');
  assert.ok(taulu.left + taulu.width <= 360 - 12, 'avattu taulu ei mene oikeasta reunasta yli');
  assert.ok(taulu.top >= 12 && taulu.top + taulu.maxHeight <= 640 - 12, 'avattu taulu pysyy pystysuunnassa ruudulla');

  const p = luoHahmo(1, 'A', 10, 40, 0);
  p._nimi = 'A';
  const ymp = luoSelainYmp({ hahmot: [p], omaIdx: 1 });
  ymp.win.innerWidth = 360;
  ymp.win.innerHeight = 420;
  ymp.ws.viesti({ t: 'laukaus', kohdeId: 2, kohdeNimi: 'B', ampuja: 'npc', sniperit: [1031897], x: 10, y: 30, d: 0 });
  const mykkaN = ymp.body.children.find((el) => el.className === 's1369-mykka');
  const tauluN = ymp.body.children.find((el) => el.className === 's1369-ennatykset-nappi');
  const tauluP = ymp.body.children.find((el) => el.className === 's1369-ennatykset');
  const kEl = ymp.body.children.find((el) => el.getAttribute('data-squid1369') === 'kuolemat');
  assert.ok(mykkaN && tauluN && tauluP && kEl);
  for (const fn of ymp.winListeners.get('resize') || []) fn();
  const maxH = parseInt(kEl.style.maxHeight, 10);
  const tauluTop = parseInt(tauluN.style.top, 10);
  assert.ok(12 + maxH <= tauluTop, 'kuolemailmoitukset eivät ulotu nappien päälle matalallakaan näytöllä');

  // Klikkaukset toimivat
  for (const fn of mykkaN._listeners.get('click') || []) fn({ stopPropagation() {} });
  assert.strictEqual(ymp.win.squid1369Peli.mykka, true);
  for (const fn of tauluN._listeners.get('click') || []) fn({ stopPropagation() {} });
  assert.strictEqual(tauluP.style.display, 'block');
  ymp.pois();
  assert.strictEqual(ymp.body.children.find((el) => el.className === 's1369-mykka'), undefined);
  assert.strictEqual(ymp.body.children.find((el) => el.className === 's1369-ennatykset-nappi'), undefined);
});

test('19. luodin viiva: huonekoordinaatit, kameran siirto, hahmon todellinen paikka ja siirretty kuollut', () => {
  const ampuja = luoHahmo(10, 'Vartija', 0, 20, 90);
  ampuja._nimi = 'Vartija';
  const kohde = luoHahmo(20, 'Kohde', 14, 30, 0);
  kohde._nimi = 'Kohde';
  const ymp = luoSelainYmp({ hahmot: [ampuja, kohde], omaIdx: 10 });
  const c = ymp.engine.getRoomInstanceRenderingCanvas();
  // Laukaushetkellä palvelimen ruutu (5,5) eroaa hahmon todellisesta paikasta (14,30).
  ymp.ws.viesti({
    t: 'laukaus',
    kohdeId: 20,
    kohdeNimi: 'Kohde',
    ampuja: 'pelaaja',
    ampujaId: 10,
    ampujaNimi: 'Vartija',
    x: 5,
    y: 5,
    d: 0,
  });
  const efekti = ymp.body.children.find((el) => el.getAttribute('data-squid1369') === 'tahtain');
  assert.ok(efekti, 'efektikangas puuttuu');
  const lueViiva = () => {
    const ops = efekti._ctx.ops;
    for (let i = 1; i < ops.length; i++) {
      if (ops[i][0] === 'lineTo' && ops[i - 1][0] === 'moveTo') {
        return { x1: ops[i - 1][1], y1: ops[i - 1][2], x2: ops[i][1], y2: ops[i][2] };
      }
    }
    return null;
  };
  const v1 = lueViiva();
  const odotettuKohde = ymp.ruutuKohta({ x: 14, y: 30, z: 0 });
  const odotettuServeri = ymp.ruutuKohta({ x: 5, y: 5, z: 0 });
  assert.strictEqual(v1.x2, odotettuKohde.x, 'viiva päättyy hahmon todelliseen x-koordinaattiin');
  assert.strictEqual(v1.y2, odotettuKohde.y - puhdas.KOHDE_NOSTO_PX, 'viiva päättyy hahmon vartaloon');
  assert.notStrictEqual(v1.x2, odotettuServeri.x, 'ei käytä palvelimen ruutua kun hahmo löytyy');

  // Siirretään kuollut hahmo pois -> viiva EI saa seurata.
  kohde._loc = new FakeVec(30, 50, 0);
  // Siirretään kameraa -> molempien päiden pitää siirtyä täsmälleen (+40, -25).
  c.screenOffsetX = 40;
  c.screenOffsetY = -25;
  efekti._ctx.ops.length = 0;
  ymp.ajaRaf();
  const v2 = lueViiva();
  assert.strictEqual(v2.x1 - v1.x1, 40, 'alkupään x siirtyy kameran mukana');
  assert.strictEqual(v2.y1 - v1.y1, -25, 'alkupään y siirtyy kameran mukana');
  assert.strictEqual(v2.x2 - v1.x2, 40, 'loppupään x siirtyy kameran mukana eikä seuraa kuollutta');
  assert.strictEqual(v2.y2 - v1.y2, -25, 'loppupään y siirtyy kameran mukana eikä seuraa kuollutta');
  ymp.pois();
});

test('20. Eniten ampuneet: lista näkyy selaimessa ja vanha palvelin ilman listaa ei kaada', () => {
  const g = luoHahmo(1, 'A', 10, 50, 0);
  g._nimi = 'A';
  const ymp = luoSelainYmp({ hahmot: [g], omaIdx: 1 });
  const paneeli = ymp.body.children.find((el) => el.className === 's1369-ennatykset');
  const keraa = (el, out = []) => {
    if (!el) return out;
    if (el.textContent) out.push(el.textContent);
    for (const c of el.children || []) keraa(c, out);
    return out;
  };
  ymp.ws.viesti({
    t: 'tilastot',
    ennatykset: [{ nimi: 'A', ms: 12000 }],
    kuolemat: [{ nimi: 'B', maara: 2 }],
    ampumiset: [{ nimi: 'Vartija', maara: 5 }],
    oma: { ms: 12000, kuolemat: 1, ampumiset: 5 },
  });
  let tekstit = keraa(paneeli);
  assert.ok(tekstit.some((t) => t.includes('Eniten ampuneet')));
  assert.ok(tekstit.some((t) => t.includes('Omat osumat: 5')));
  assert.ok(tekstit.some((t) => t.includes('Vartija')));

  // Vanha palvelin ilman ampumiset-kenttää
  ymp.ws.viesti({
    t: 'tilastot',
    ennatykset: [],
    kuolemat: [],
    oma: { ms: null, kuolemat: 0 },
  });
  tekstit = keraa(paneeli);
  assert.ok(tekstit.some((t) => t.includes('Omat osumat: 0')));
  assert.ok(tekstit.some((t) => t.includes('Ei vielä osumia.')));
  ymp.pois();
});

test('21. välitön laukaus ja ohilaukaus: painalluksesta kerran, ei tuplaääntä/-viivaa, toisen pelaajan laukaus, syytön ja suljettu ikkuna', () => {
  const g = luoHahmo(1, 'Vartija', 0, 20, 0);
  g._nimi = 'Vartija';
  const r = luoHahmo(2, 'R', 15, 25, 0);
  r._nimi = 'R';
  const s = luoHahmo(3, 'S', 18, 25, 0);
  s._nimi = 'S';
  const ymp = luoSelainYmp({ hahmot: [g, r, s], omaIdx: 1, kosketus: true });
  const lueViivat = (el) => {
    const out = [];
    const ops = (el && el._ctx && el._ctx.ops) || [];
    for (let i = 2; i < ops.length; i++) {
      if (ops[i][0] === 'stroke' && ops[i - 1][0] === 'lineTo' && ops[i - 2][0] === 'moveTo') {
        out.push({ x1: ops[i - 2][1], y1: ops[i - 2][2], x2: ops[i - 1][1], y2: ops[i - 1][2] });
      }
    }
    return out;
  };

  const laukausAanet = () => ymp.audioLuodut.filter((a) => a.url === puhdas.LAUKAUS_AANI_URL).length;

  // Ikkuna kiinni: painallus ei ammu eikä pysäytä tavallista klikkausta.
  let pysaytettyKiinni = 0;
  ymp.win.lahetaWinTapahtuma('pointerdown', { type: 'pointerdown', clientX: 100, clientY: 100, button: 0, pointerType: 'touch' });
  ymp.win.lahetaWinTapahtuma('mousedown', { type: 'mousedown', clientX: 100, clientY: 100, button: 0 });
  ymp.events.dispatchEvent({ type: 'ROE_MOUSE_CLICK', category: 0, objectId: 99, eventId: 1, stopPropagation: () => { pysaytettyKiinni++; } });
  ymp.win.lahetaWinTapahtuma('pointerup', { type: 'pointerup', button: 0, pointerType: 'touch' });
  ymp.win.lahetaWinTapahtuma('mouseup', { type: 'mouseup', button: 0 });
  assert.strictEqual(pysaytettyKiinni, 0, 'ikkunan ollessa kiinni klikkausta ei saa pysäyttää');
  assert.strictEqual(ymp.lahetetytWs.filter((m) => m.t === 'ammu' || m.t === 'ohilaukaus').length, 0);
  assert.strictEqual(laukausAanet(), 0);

  // Avataan sniperi-ikkuna
  ymp.ws.viesti({
    t: 'tila',
    vaihe: 1,
    nukke: 1,
    sniperIkkuna: true,
    ikkunaMs: 8000,
    sniperit: [],
    pelaajat: [
      { id: 1, nimi: 'Vartija', vartija: true, alue: 'parveke' },
      { id: 2, nimi: 'R', alue: 'kentta' },
      { id: 3, nimi: 'S', alue: 'kentta' },
    ],
  });
  ymp.ws.viesti({ t: 'kohteet', idt: [2] });

  const efekti = ymp.body.children.find((el) => el.getAttribute('data-squid1369') === 'tahtain');
  assert.ok(efekti, 'efekticanvas puuttuu');

  // Pelin oma käyttöliittymä (chattikenttä, valikot) ei ammu, vaikka ikkuna on auki.
  for (const tagName of ['INPUT', 'BUTTON', 'DIV']) {
    ymp.win.lahetaWinTapahtuma('pointerdown', { type: 'pointerdown', clientX: 120, clientY: 140, button: 0, pointerType: 'mouse', target: { tagName, parentNode: null } });
    ymp.win.lahetaWinTapahtuma('pointerup', { type: 'pointerup', button: 0, pointerType: 'mouse' });
  }
  assert.strictEqual(ymp.lahetetytWs.filter((m) => m.t === 'ammu' || m.t === 'ohilaukaus').length, 0, 'käyttöliittymän klikkaus ei ammu');
  assert.strictEqual(laukausAanet(), 0);

  // 1) Ohilaukaus painalluksesta: ääni + viiva heti, ei ammu vaan ohilaukaus
  const rPt = ymp.ruutuKohta(r.getLocation());
  const box = puhdas.laskeKohdeLaatikko(rPt.x, rPt.y, 1);
  const ohiX = 120;
  const ohiY = 140;
  efekti._ctx.ops.length = 0;
  ymp.win.lahetaWinTapahtuma('pointerdown', { type: 'pointerdown', clientX: ohiX, clientY: ohiY, button: 0, pointerType: 'mouse' });
  ymp.win.lahetaWinTapahtuma('mousedown', { type: 'mousedown', clientX: ohiX, clientY: ohiY, button: 0 });
  assert.strictEqual(ymp.lahetetytWs.filter((m) => m.t === 'ammu').length, 0, 'ohi ei saa lähettää ammu');
  const ohiViestit = ymp.lahetetytWs.filter((m) => m.t === 'ohilaukaus');
  assert.strictEqual(ohiViestit.length, 1, 'ohi lähettää täsmälleen yhden ohilaukauksen vaikka pointerdown+mousedown');
  assert.strictEqual(laukausAanet(), 1, 'ohilaukausääni soi heti painalluksesta');
  const ohiViivat = lueViivat(efekti);
  assert.ok(ohiViivat.length >= 1, 'ohilaukausviiva piirtyy heti painalluksesta');
  assert.ok(Math.abs(ohiViivat[0].x2 - ohiX) < 1 && Math.abs(ohiViivat[0].y2 - ohiY) < 1, 'ohilaukausviiva päättyy tähtäyspisteeseen');

  // Click samassa painalluksessa pysäytetään mutta ei lähetä uutta laukausta
  let pysaytettyOhi = 0;
  ymp.events.dispatchEvent({ type: 'ROE_MOUSE_CLICK', category: 0, objectId: 99, eventId: 2, stopPropagation: () => { pysaytettyOhi++; } });
  ymp.win.lahetaWinTapahtuma('pointerup', { type: 'pointerup', button: 0, pointerType: 'mouse' });
  ymp.win.lahetaWinTapahtuma('mouseup', { type: 'mouseup', button: 0 });
  assert.strictEqual(pysaytettyOhi, 1);
  assert.strictEqual(ymp.lahetetytWs.filter((m) => m.t === 'ohilaukaus').length, 1);
  assert.strictEqual(laukausAanet(), 1);

  // Palvelimen vahvistus omalle ohilaukaukselle EI toista ääntä tai viivaa
  efekti._ctx.ops.length = 0;
  ymp.ws.viesti({ t: 'ohilaukaus', ampujaId: 1, x: ohiViestit[0].x, y: ohiViestit[0].y });
  assert.strictEqual(laukausAanet(), 1, 'oma ohilaukausvahvistus ei saa toistaa ääntä');
  assert.strictEqual(lueViivat(efekti).length, 0, 'oma ohilaukausvahvistus ei saa piirtää viivaa uudelleen');

  // Vanhan palvelimen virhe tuntemattomasta viestistä ei kaada skriptiä
  ymp.ws.viesti({ t: 'virhe', syy: 'tuntematon' });

  odotaLaukausvali();
  // 2) Osuma painalluksesta kerran vaikka pointerdown + mousedown + click
  const aaniEnnenOsumaa = laukausAanet();
  ymp.win.lahetaWinTapahtuma('pointerdown', { type: 'pointerdown', clientX: box.x + 10, clientY: box.y + 10, button: 0, pointerType: 'mouse' });
  ymp.win.lahetaWinTapahtuma('mousedown', { type: 'mousedown', clientX: box.x + 10, clientY: box.y + 10, button: 0 });
  let pysaytettyOsuma = 0;
  ymp.events.dispatchEvent({ type: 'ROE_MOUSE_CLICK', category: 100, objectId: 2, eventId: 3, stopPropagation: () => { pysaytettyOsuma++; } });
  ymp.win.lahetaWinTapahtuma('pointerup', { type: 'pointerup', button: 0, pointerType: 'mouse' });
  ymp.win.lahetaWinTapahtuma('mouseup', { type: 'mouseup', button: 0 });
  assert.strictEqual(pysaytettyOsuma, 1, 'click pysäytetään');
  assert.strictEqual(ymp.lahetetytWs.filter((m) => m.t === 'ammu').length, 1, 'yksi painallus = yksi ammu');
  assert.strictEqual(laukausAanet(), aaniEnnenOsumaa + 1, 'osumaääni soi heti painalluksesta');

  // Palvelimen vahvistus omalle osumalle EI toista ääntä (mutta lisää kuolemailmoituksen)
  ymp.ws.viesti({ t: 'laukaus', kohdeId: 2, kohdeNimi: 'R', ampuja: 'pelaaja', ampujaId: 1, ampujaNimi: 'Vartija', sniperit: [], x: 15, y: 25 });
  assert.strictEqual(laukausAanet(), aaniEnnenOsumaa + 1, 'oma laukausvahvistus ei saa toistaa ääntä');
  const kuolemat = ymp.body.children.find((el) => el.getAttribute('data-squid1369') === 'kuolemat');
  assert.ok(kuolemat && kuolemat.children.some((c) => String(c.getAttribute('aria-label')).includes('pelaajan R')), 'kuolemailmoitus tulee palvelimen viestistä');

  // 3) Toisen pelaajan laukaus ja ohilaukaus soivat ja piirtyvät
  const aaniEnnenToista = laukausAanet();
  ymp.ws.viesti({ t: 'ohilaukaus', ampujaId: 1, x: 12, y: 22 });
  assert.strictEqual(laukausAanet(), aaniEnnenToista + 1, 'kuittaamaton oma/toisen ohilaukaus soi');
  ymp.ws.viesti({ t: 'laukaus', kohdeId: 3, kohdeNimi: 'S', ampuja: 'pelaaja', ampujaId: 99, ampujaNimi: 'Toinen', sniperit: [], x: 18, y: 25 });
  assert.strictEqual(laukausAanet(), aaniEnnenToista + 2, 'toisen pelaajan laukaus soi');

  odotaLaukausvali();
  // 4) Syyttömän hahmon klikkaus vie roolin kuten nyt (ei kehystä)
  const ammuEnnenSyyton = ymp.lahetetytWs.filter((m) => m.t === 'ammu').length;
  ymp.win.lahetaWinTapahtuma('pointerdown', { type: 'pointerdown', clientX: 50, clientY: 50, button: 0, pointerType: 'mouse' });
  ymp.events.dispatchEvent({ type: 'ROE_MOUSE_CLICK', category: 100, objectId: 3, eventId: 4, stopPropagation: () => {} });
  ymp.win.lahetaWinTapahtuma('pointerup', { type: 'pointerup', button: 0, pointerType: 'mouse' });
  assert.strictEqual(ymp.lahetetytWs.filter((m) => m.t === 'ammu').length, ammuEnnenSyyton + 1);
  assert.strictEqual(ymp.lahetetytWs.filter((m) => m.t === 'ammu').at(-1).kohde, 'S');
  ymp.pois();
});

test('21b. laukausväli 0,25 s: 10 klikkausta sekunnissa, ohi ja osuma, kiikarilla ja ilman, ei ääntä eikä jonoa liian aikaisesta', () => {
  for (const putki of [false, true]) {
    const g = luoHahmo(1, 'Vartija', 0, 20, 0), r = luoHahmo(2, 'R', 15, 25, 0), s = luoHahmo(3, 'S', 18, 25, 0);
    g._nimi = 'Vartija'; r._nimi = 'R'; s._nimi = 'S';
    const ymp = luoSelainYmp({ hahmot: [g, r, s], omaIdx: 1, kosketus: !putki });
    ymp.ws.viesti({
      t: 'tila', vaihe: 1, nukke: 1, sniperIkkuna: true, ikkunaMs: 60000, sniperit: [],
      pelaajat: [{ id: 1, nimi: 'Vartija', vartija: true, alue: 'parveke' }, { id: 2, nimi: 'R', alue: 'kentta' }, { id: 3, nimi: 'S', alue: 'kentta' }],
    });
    ymp.ws.viesti({ t: 'kohteet', idt: [2] });
    const pc = putki && ymp.body.children.find((el) => el.getAttribute('data-squid1369') === 'kaukoputki');
    const rPt = ymp.ruutuKohta(r.getLocation()), box = puhdas.laskeKohdeLaatikko(rPt.x, rPt.y, 1);
    const klikkaa = (x, y, kohde) => {
      if (putki) {
        for (const type of ['pointerdown', 'mousedown', 'click']) for (const fn of pc._listeners.get(type) || []) fn({ type, _s1369Test: true, button: 0, pointerType: 'mouse', stopPropagation() {}, stopImmediatePropagation() {}, preventDefault() {} });
        ymp.win.lahetaWinTapahtuma('pointerup', { type: 'pointerup', button: 0, pointerType: 'mouse' });
        return;
      }
      ymp.win.lahetaWinTapahtuma('pointerdown', { type: 'pointerdown', clientX: x, clientY: y, button: 0, pointerType: 'touch' });
      ymp.events.dispatchEvent({ type: 'ROE_MOUSE_CLICK', category: kohde ? 100 : 0, objectId: kohde || 99, eventId: 1, stopPropagation() {} });
      ymp.win.lahetaWinTapahtuma('pointerup', { type: 'pointerup', button: 0, pointerType: 'touch' });
    };
    const laukaukset = () => ymp.lahetetytWs.filter((m) => m.t === 'ohilaukaus' || (m.t === 'ammu' && !m.sama)).length;
    const aanet = () => ymp.audioLuodut.filter((a) => a.url === puhdas.LAUKAUS_AANI_URL).length;
    odotaLaukausvali(2000);
    const alku = Date.now(), ajat = [];
    for (let i = 0; i < 31; i++) { // 3 s, joka toinen osuu merkkiin, joka viides suoraan syyttömään hahmoon
      const ennen = laukaukset();
      if (i % 5 === 4) klikkaa(20, 20, 3);
      else if (i % 2) klikkaa(box.x + 5, box.y + 5, 2);
      else klikkaa(20, 20, 0);
      assert.ok(laukaukset() - ennen <= 1);
      if (laukaukset() > ennen) ajat.push(Date.now() - alku);
      kellonSiirto += 100;
    }
    assert.ok(ajat.length >= 9 && ajat.length <= 11, (putki ? 'kiikari' : 'ilman') + ': 3 s aikana ' + ajat.length + ' laukausta');
    for (let i = 1; i < ajat.length; i++) assert.ok(ajat[i] - ajat[i - 1] >= 250, 'väli ' + (ajat[i] - ajat[i - 1]));
    assert.strictEqual(aanet(), ajat.length, 'ääni vain oikeista laukauksista');
    assert.ok(ymp.lahetetytWs.filter((m) => m.t === 'ammu').length <= ajat.length, 'liian aikainen hahmon klikkaus ei ammu');
    kellonSiirto += 600;
    assert.strictEqual(laukaukset(), ajat.length, 'liian aikainen klikkaus ei jää jonoon');
    ymp.pois();
  }
});

test('22. välitön osuma ja ohilaukaus 0,5x- ja 2x-zoomilla kaukoputkella ja ilman', () => {
  const ajaZoom = ({ nimi, scale, width, height, winW, winH, putki }) => {
    const g = luoHahmo(1, 'Vartija', 0, 20, 0);
    g._nimi = 'Vartija';
    const r = luoHahmo(2, 'R', 15, 25, 0);
    r._nimi = 'R';
    const ymp = luoSelainYmp({ hahmot: [g, r], omaIdx: 1, kosketus: !putki });
    ymp.win.innerWidth = winW;
    ymp.win.innerHeight = winH;
    const cv = ymp.engine.getRoomInstanceRenderingCanvas();
    cv.scale = scale;
    cv._scale = scale;
    cv.width = width;
    cv._width = width;
    cv.height = height;
    cv._height = height;
    cv.screenOffsetX = 0;
    cv._screenOffsetY = 0;

    ymp.ws.viesti({
      t: 'tila',
      vaihe: 1,
      nukke: 1,
      sniperIkkuna: true,
      ikkunaMs: 8000,
      sniperit: [],
      pelaajat: [
        { id: 1, nimi: 'Vartija', vartija: true, alue: 'parveke' },
        { id: 2, nimi: 'R', alue: 'kentta' },
      ],
    });
    ymp.ws.viesti({ t: 'kohteet', idt: [2] });

    const nk = Math.min(1, winW / width);
    const laskePt = (pos) => {
      const sp = cv.geometry.getScreenPosition(pos);
      return {
        x: (sp.x * scale + width / 2 + cv.screenOffsetX) * nk,
        y: (sp.y * scale + height / 2 + cv.screenOffsetY) * nk,
        sk: scale * nk,
      };
    };

    if (putki) {
      const pc = ymp.body.children.find((el) => el.getAttribute('data-squid1369') === 'kaukoputki');
      assert.ok(pc, `${nimi}: kaukoputki puuttuu`);
      const lahetaPutki = (type) => {
        for (const fn of pc._listeners.get(type) || []) {
          fn({ type, _s1369Test: true, button: 0, pointerType: 'mouse', stopPropagation() {}, stopImmediatePropagation() {}, preventDefault() {} });
        }
      };

      // Ohi ristikon keskipisteestä (siirretään kamera kauas kohteesta)
      cv.screenOffsetX = 350;
      cv.screenOffsetY = 250;
      cv._screenOffsetX = 350;
      cv._screenOffsetY = 250;
      lahetaPutki('pointerdown');
      lahetaPutki('mousedown');
      lahetaPutki('click');
      assert.strictEqual(ymp.lahetetytWs.filter((m) => m.t === 'ohilaukaus').length, 1, `${nimi}: putki ohi lähettää yhden ohilaukauksen`);
      assert.strictEqual(ymp.lahetetytWs.filter((m) => m.t === 'ammu').length, 0, `${nimi}: putki ohi ei lähetä ammu`);

      odotaLaukausvali();
      // Osuma ristikon keskipisteestä (keskitetään R:n kohdemerkki ruudun keskelle)
      const rSp = cv.geometry.getScreenPosition(r.getLocation());
      const boxKeskNosto = (puhdas.KOHDE_KEHYS_K * scale * nk) / 2;
      const offX = winW / (2 * nk) - (rSp.x * scale + width / 2);
      const offY = (winH / 2 + boxKeskNosto) / nk - (rSp.y * scale + height / 2);
      cv.screenOffsetX = offX;
      cv.screenOffsetY = offY;
      cv._screenOffsetX = offX;
      cv._screenOffsetY = offY;
      ymp.win.lahetaWinTapahtuma('pointerup', { type: 'pointerup', button: 0, pointerType: 'mouse' });
      ymp.win.lahetaWinTapahtuma('mouseup', { type: 'mouseup', button: 0 });
      lahetaPutki('pointerdown');
      lahetaPutki('mousedown');
      lahetaPutki('click');
      assert.strictEqual(ymp.lahetetytWs.filter((m) => m.t === 'ammu').length, 1, `${nimi}: putki osuma lähettää yhden ammu`);
      assert.strictEqual(ymp.lahetetytWs.filter((m) => m.t === 'ammu')[0].kohde, 'R');
    } else {
      const rPt = laskePt(r.getLocation());
      const box = puhdas.laskeKohdeLaatikko(rPt.x, rPt.y, rPt.sk);
      // Ohi kehyksen ulkopuolelle
      ymp.win.lahetaWinTapahtuma('pointerdown', { type: 'pointerdown', clientX: box.x - 40, clientY: box.y - 40, button: 0, pointerType: 'touch' });
      ymp.win.lahetaWinTapahtuma('pointerup', { type: 'pointerup', button: 0, pointerType: 'touch' });
      assert.strictEqual(ymp.lahetetytWs.filter((m) => m.t === 'ohilaukaus').length, 1, `${nimi}: ohi lähettää ohilaukauksen`);
      assert.strictEqual(ymp.lahetetytWs.filter((m) => m.t === 'ammu').length, 0, `${nimi}: ohi ei lähetä ammu`);

      odotaLaukausvali();
      // Osuma kehyksen sisään
      ymp.win.lahetaWinTapahtuma('pointerdown', { type: 'pointerdown', clientX: box.x + box.w / 2, clientY: box.y + box.h / 2, button: 0, pointerType: 'touch' });
      ymp.win.lahetaWinTapahtuma('mousedown', { type: 'mousedown', clientX: box.x + box.w / 2, clientY: box.y + box.h / 2, button: 0 });
      ymp.events.dispatchEvent({ type: 'ROE_MOUSE_CLICK', category: 100, objectId: 2, eventId: 10, stopPropagation() {} });
      ymp.win.lahetaWinTapahtuma('pointerup', { type: 'pointerup', button: 0, pointerType: 'touch' });
      assert.strictEqual(ymp.lahetetytWs.filter((m) => m.t === 'ammu').length, 1, `${nimi}: osuma lähettää yhden ammu`);
      assert.strictEqual(ymp.lahetetytWs.filter((m) => m.t === 'ammu')[0].kohde, 'R');
    }
    ymp.pois();
  };

  ajaZoom({ nimi: '0.5x ilman putkea', scale: 1, width: 1600, height: 1200, winW: 800, winH: 600, putki: false });
  ajaZoom({ nimi: '2x ilman putkea', scale: 2, width: 800, height: 600, winW: 800, winH: 600, putki: false });
  // Pelin välitasot (2^(k/6)): kutistus ei ole kahden potenssi. 1,26x = skaala 2 ja kutistus 0,63.
  ajaZoom({ nimi: '0.63x ilman putkea', scale: 1, width: 1270, height: 953, winW: 800, winH: 600, putki: false });
  ajaZoom({ nimi: '0.79x ilman putkea', scale: 1, width: 1008, height: 756, winW: 800, winH: 600, putki: false });
  ajaZoom({ nimi: '1.26x ilman putkea', scale: 2, width: 1270, height: 953, winW: 800, winH: 600, putki: false });
  ajaZoom({ nimi: '0.63x putkella', scale: 1, width: 1270, height: 953, winW: 800, winH: 600, putki: true });
  ajaZoom({ nimi: '0.5x putkella', scale: 1, width: 1600, height: 1200, winW: 800, winH: 600, putki: true });
  ajaZoom({ nimi: '2x putkella', scale: 2, width: 800, height: 600, winW: 800, winH: 600, putki: true });
});

test('23. kuittaamaton oma laukaus ei jää jumiin eikä niele seuraavaa vahvistusta', () => {
  const g = luoHahmo(1, 'Vartija', 0, 20, 0);
  g._nimi = 'Vartija';
  const r = luoHahmo(2, 'R', 15, 25, 0);
  r._nimi = 'R';
  const ymp = luoSelainYmp({ hahmot: [g, r], omaIdx: 1, kosketus: true });

  // Ikkuna 1: ammutaan R:ään, mutta palvelin ei koskaan vahvista (esim. katkos/myöhässä).
  ymp.ws.viesti({
    t: 'tila', vaihe: 1, nukke: 1, sniperIkkuna: true, ikkunaMs: 8000, sniperit: [],
    pelaajat: [{ id: 1, nimi: 'Vartija', vartija: true, alue: 'parveke' }, { id: 2, nimi: 'R', alue: 'kentta' }],
  });
  ymp.ws.viesti({ t: 'kohteet', idt: [2] });
  const laukausAanet = () => ymp.audioLuodut.filter((a) => a.url === puhdas.LAUKAUS_AANI_URL).length;
  const rPt = ymp.ruutuKohta(r.getLocation());
  const box = puhdas.laskeKohdeLaatikko(rPt.x, rPt.y, 1);
  ymp.win.lahetaWinTapahtuma('pointerdown', { type: 'pointerdown', clientX: box.x + 10, clientY: box.y + 10, button: 0, pointerType: 'touch' });
  ymp.win.lahetaWinTapahtuma('pointerup', { type: 'pointerup', button: 0, pointerType: 'touch' });
  assert.strictEqual(laukausAanet(), 1);

  // Ikkuna 1 sulkeutuu ilman vahvistusta -> odottava tila nollataan.
  ymp.ws.viesti({
    t: 'tila', vaihe: 2, nukke: 0, sniperIkkuna: false, ikkunaMs: 0, sniperit: [],
    pelaajat: [{ id: 1, nimi: 'Vartija', vartija: true, alue: 'parveke' }, { id: 2, nimi: 'R', alue: 'kentta' }],
  });

  // Seuraava laukausvahvistus palvelimelta (ilman uutta omaa painallusta) EI saa tulla niellyksi.
  ymp.ws.viesti({ t: 'laukaus', kohdeId: 2, kohdeNimi: 'R', ampuja: 'pelaaja', ampujaId: 1, ampujaNimi: 'Vartija', sniperit: [], x: 15, y: 25 });
  assert.strictEqual(laukausAanet(), 2, 'edellisen ikkunan kuittaamaton laukaus nieli seuraavan vahvistuksen');
  ymp.pois();
});

test('24. isku: osuma roiskii ja merkki näkyy vain ampujalle, ohi nostaa hiekkaa, loppuu ajallaan', () => {
  const piirra = (ika, liput) => {
    const varit = new Set();
    let viivoja = 0;
    const ctx = { save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() { viivoja++; }, fillRect(x, y) { assert.ok(Number.isFinite(x) && Number.isFinite(y)); varit.add(this.fillStyle); } };
    puhdas.piirraIskuEfekti(ctx, { x1: 0, y1: 0, x2: 50, y2: 50, sk: 1 }, ika, liput);
    return { varit: [...varit], viivoja };
  };
  const oma = piirra(50, { oma: true });
  const muun = piirra(50, {});
  const ohi = piirra(50, { oma: true, ohi: true });
  assert.ok(oma.varit.includes('#b3121d') && oma.viivoja === 1);
  assert.ok(muun.varit.includes('#b3121d') && muun.viivoja === 0);
  assert.ok(ohi.varit.length > 0 && !ohi.varit.includes('#b3121d') && ohi.viivoja === 0);
  assert.strictEqual(piirra(puhdas.ISKU_MS, { oma: true }).varit.length, 0);
});

test('25. oikea nappi avaa ja sulkee kaukoputken myös ammunnan ulkopuolella, eikä silloin ammuta', () => {
  const g = luoHahmo(1, 'Vartija', 0, 20, 0);
  g._nimi = 'Vartija';
  const r = luoHahmo(2, 'R', 15, 25, 0);
  r._nimi = 'R';
  const ymp = luoSelainYmp({ hahmot: [g, r], omaIdx: 1 });
  const tila = (vartija, auki) => ymp.ws.viesti({
    t: 'tila', vaihe: auki ? 1 : 2, nukke: auki ? 1 : 0, sniperIkkuna: auki, ikkunaMs: auki ? 8000 : 0, sniperit: [],
    pelaajat: [{ id: 1, nimi: 'Vartija', vartija, alue: 'parveke' }, { id: 2, nimi: 'R', alue: 'kentta' }],
  });
  const putki = () => ymp.body.children.some((el) => el.getAttribute('data-squid1369') === 'kaukoputki');
  const nappi = (button) => {
    let estetty = 0;
    ymp.win.lahetaWinTapahtuma('mousedown', { type: 'mousedown', button, clientX: 400, clientY: 300, preventDefault() { estetty++; } });
    ymp.win.lahetaWinTapahtuma('mouseup', { type: 'mouseup', button });
    return estetty;
  };
  ymp.ws.viesti({ t: 'sinut', id: 1 });
  tila(false, false);
  nappi(2);
  assert.strictEqual(putki(), false, 'muu kuin vartija ei saa kaukoputkea');
  tila(true, false);
  assert.strictEqual(putki(), false);
  assert.ok(nappi(2) > 0);
  assert.strictEqual(putki(), true, 'oikea nappi avaa vihreällä');
  tila(true, false);
  assert.strictEqual(putki(), true, 'pysyy auki tilaviestin yli');
  nappi(0);
  assert.strictEqual(ymp.lahetetytWs.filter((m) => m.t === 'ammu' || m.t === 'ohilaukaus').length, 0, 'vihreällä ei ammuta');
  nappi(2);
  assert.strictEqual(putki(), false, 'oikea nappi sulkee');
  tila(true, false);
  tila(true, true);
  assert.strictEqual(putki(), false, 'itse suljettu ei aukea ammunnan alussa (omistaja 1.1.2027 03:15)');
  nappi(2);
  assert.strictEqual(putki(), true, 'oikea nappi avaa sen');
  nappi(2);
  tila(true, true);
  assert.strictEqual(putki(), false, 'suljettu pysyy kiinni ammunnan aikana');
  nappi(2);
  assert.strictEqual(putki(), true, 'ja aukeaa uudestaan');
  ymp.pois();
});

test('muurilla selin seisova kaannetaan kentalle, sivuttain katsova jaa ennalleen', () => {
  assert.equal(puhdas.muuriltaKentalle(0, 24, 270), 90);
  assert.equal(puhdas.muuriltaKentalle(0, 24, 0), 90);
  assert.equal(puhdas.muuriltaKentalle(0, 24, 45), null);
  assert.equal(puhdas.muuriltaKentalle(0, 24, 90), null);
  assert.equal(puhdas.muuriltaKentalle(20, 0, 0), 180);
  assert.equal(puhdas.muuriltaKentalle(20, 0, 225), null);
  assert.equal(puhdas.muuriltaKentalle(14, 25, 0), null);
});

test('ilman kiikaria osumajalki tulee klikattuun kohtaan kaikilla zoomeilla', () => {
  for (const sk of [0.5, 1, 1.125, 2, 4]) {
    const jalka = { x: 700, y: 500, sk };
    for (const [dx, nosto] of [[0, 10], [-9, 38], [12, 60]]) {
      const px = jalka.x + dx * sk;
      const py = jalka.y - nosto * sk;
      const k = puhdas.klikkausHahmossa(px, py, jalka);
      const paat = puhdas.laskeJuovaPaat({ x: 0, y: 0 }, { x: jalka.x + k.x * sk, y: jalka.y }, sk, k.nosto);
      assert.ok(Math.hypot(paat.x2 - px, paat.y2 - py) < 1e-6);
    }
    assert.equal(puhdas.klikkausHahmossa(jalka.x, jalka.y - 200 * sk, jalka).nosto, 66);
  }
  assert.equal(puhdas.klikkausHahmossa(1, 1, null), null);
});

test('itsestään auennut kiikari sulkeutuu vuoron lopussa, itse avattu jää auki', () => {
  const g = luoHahmo(1, 'Vartija', 0, 20, 0);
  g._nimi = 'Vartija';
  const ymp = luoSelainYmp({ hahmot: [g], omaIdx: 1 });
  Object.assign(ymp.engine.getRoomInstanceRenderingCanvas(), { scale: 1, _scale: 1 });
  const putki = () => ymp.body.children.some((el) => el.getAttribute('data-squid1369') === 'kaukoputki');
  const oikea = () => { for (const type of ['mouseup', 'mousedown']) ymp.win.lahetaWinTapahtuma(type, { type, button: 2, clientX: 400, clientY: 300, preventDefault() {} }); };
  const tila = (ikkuna) => {
    ymp.ws.viesti({ t: 'tila', vaihe: 1, nukke: 1, jaljellaMs: 9000, sniperIkkuna: ikkuna, ikkunaMs: ikkuna ? 8000 : 0, sniperit: [], pelaajat: [{ id: 1, nimi: 'Vartija', vartija: true, alue: 'parveke' }] });
    [...ymp.intervals.values()].forEach((f) => f());
  };
  ymp.ws.viesti({ t: 'sinut', id: 1 });
  tila(true);
  assert.ok(putki(), 'aukeaa itsestään');
  tila(false);
  assert.ok(!putki(), 'sulkeutuu vuoron lopussa');
  tila(true);
  oikea();
  assert.ok(!putki());
  oikea();
  assert.ok(putki(), 'aukeaa uudelleen');
  tila(false);
  assert.ok(putki(), 'itse avattu jää auki vuoron yli');
  oikea();
  tila(false);
  tila(true);
  assert.ok(!putki(), 'itse suljettu ei aukea vuoron alkaessa');
  oikea();
  assert.ok(putki(), 'oikea nappi avaa sen taas');
  ymp.pois();
});

// 1381: uusinta alkaa heti taposta, testi 'laukaus: kaatuminen, veri, luotiviiva ja uusinta heti'
if (require('fs').readFileSync(require('path').join(__dirname, '../huoneet/1369-peli.js'), 'utf8').includes('const viivastetyt = ')) test('pelaajan tappo uusitaan telkkarissa vasta ampumavuoron loputtua', () => {
  const g = luoHahmo(1, 'Vartija', 0, 20, 0);
  g._nimi = 'Vartija';
  const ymp = luoSelainYmp({ hahmot: [g], omaIdx: 1 });
  const kutsut = [];
  ymp.win.tv1369 = { naytaLaukaus: (m) => kutsut.push(m.kohdeNimi), asetaTv: () => {}, pois: () => {} };
  ymp.win.S1369_KILL_CAM_TV_ID = 777;
  const vanha = ymp.engine.getRoomObject.bind(ymp.engine);
  ymp.engine.getRoomObject = (h, id, kat) => (id === 777 ? { id: 777, type: 'tv' } : vanha(h, id, kat));
  const tila = (ikkuna) => ymp.ws.viesti({ t: 'tila', vaihe: 1, nukke: 1, sniperIkkuna: ikkuna, ikkunaMs: ikkuna ? 8000 : 0, sniperit: [], pelaajat: [{ id: 1, nimi: 'Vartija', vartija: true, alue: 'parveke' }] });
  ymp.ws.viesti({ t: 'sinut', id: 1 });
  tila(true);
  for (const n of ['A', 'B']) ymp.ws.viesti({ t: 'laukaus', kohdeId: 5, kohdeNimi: n, ampuja: 'pelaaja', ampujaId: 1, ampujaNimi: 'Vartija', x: 10, y: 30 });
  tila(true);
  assert.deepStrictEqual(kutsut, [], 'ei kesken vuoron');
  tila(false);
  assert.deepStrictEqual(kutsut, ['A', 'B']);
  tila(false);
  assert.strictEqual(kutsut.length, 2, 'vain kerran');
  ymp.pois();
});

// 1369 viivästää kiinni jääneet uusintaan, 1381 näyttää kaiken heti (omistaja 2.1.2027 03:39: "ampumiset näkyy vaan heti").
const PELI_LAHDE = require('fs').readFileSync(require('path').join(__dirname, '../huoneet/1369-peli.js'), 'utf8');
const VIIVE = PELI_LAHDE.includes('const viivastetyt = ');
const ajaHetikoe = (omaNimi, fn) => {
  const g = luoHahmo(1, omaNimi, 14, omaNimi === 'Vartija' ? 0 : 50, 0), h = luoHahmo(3, 'Toinen', 20, 0, 0), p = luoHahmo(2, 'P', 15, 30, 0);
  g._nimi = omaNimi; h._nimi = 'Toinen'; p._nimi = 'P';
  const o = { siirrot: [], asennot: [], toiminnot: [], puheet: 0, tv: [], veri: [] };
  const ymp = luoSelainYmp({ hahmot: [g, h, p], omaIdx: 1, moottori: {
    updateRoomObjectUserLocation: (rid, i, l, k) => { if (i === 2) o.siirrot.push(k.y); return true; },
    updateRoomObjectUserPosture: (rid, i, a) => { if (i === 2) o.asennot.push(a); return true; },
    updateRoomObjectUserAction: (rid, i, nimi, arvo) => { if (i === 2) o.toiminnot.push(nimi + arvo); return true; },
  } });
  ymp.win.tv1369 = { naytaLaukaus: (m) => o.tv.push(m), asetaTv: () => {}, pois: () => {} };
  ymp.win.S1369_KILL_CAM_TV_ID = 777;
  ymp.engine.getRoomObject = ((alku) => (r, id, kat) => (id === 777 ? { id: 777 } : alku.call(ymp.engine, r, id, kat)))(ymp.engine.getRoomObject);
  ymp.win.squid1369 = { laukaus: (m) => o.veri.push(m.veriId), piilotaVeri: () => o.veri.push('piilo') };
  const tila = (makaa, muuta = {}) => ymp.ws.viesti({ t: 'tila', vaihe: 1, nukke: 1, jaljellaMs: 0, sniperIkkuna: true, ikkunaMs: 6000, sniperit: [], pelaajat: [
    { id: 1, nimi: omaNimi, vartija: omaNimi === 'Vartija', alue: omaNimi === 'Vartija' ? 'parveke' : 'kentta' }, { id: 3, nimi: 'Toinen', vartija: true, alue: 'parveke' }, { id: 2, nimi: 'P', alue: 'kentta', makaa }], ...muuta });
  const V = p.getLocation().constructor;
  const askel = (y) => ymp.engine.updateRoomObjectUserLocation(1369, 2, new V(15, y, 0), new V(15, y - 1, 0), false, 0, new V(0, 0, 0), 0);
  const laukaus = (muuta = {}) => ymp.ws.viesti({ t: 'laukaus', heti: true, kohdeId: 2, kohdeNimi: 'P', ampuja: 'pelaaja', ampujaId: 3, ampujaNimi: 'Toinen', sniperit: [], x: 15, y: 30, d: 0, veriId: 7, ...muuta });
  try {
    ymp.ws.viesti({ t: 'sinut', id: 1 });
    tila(false);
    fn({ ymp, o, tila, askel, laukaus });
  } finally { ymp.pois(); }
};
if (!VIIVE) test('kiinni jääneen liike, ele ja asento näkyvät kaikille heti', () => {
  for (const nimi of ['Katsoja', 'Vartija']) ajaHetikoe(nimi, ({ ymp, o, askel }) => {
    ymp.ws.viesti({ t: 'merkitty', nimi: 'P' });
    askel(30); askel(29);
    ymp.engine.updateRoomObjectUserAction(1369, 2, 'figure_dance', 2);
    ymp.engine.updateRoomObjectUserPosture(1369, 2, 'sit', '');
    assert.deepStrictEqual([o.siirrot, o.toiminnot, o.asennot], [[29, 28], ['figure_dance2'], ['sit']], nimi);
  });
});
if (!VIIVE) test('laukaus: kaatuminen, veri, luotiviiva ja uusinta heti ja kerran, kukaan ei siirry', () => {
  for (const nimi of ['Katsoja', 'Vartija']) ajaHetikoe(nimi, ({ ymp, o, tila, laukaus }) => {
    ymp.ws.viesti({ t: 'merkitty', nimi: 'P' });
    const muut = [{ ampujaId: 3, t: 100 }, { ampujaId: 9, t: 200 }];
    laukaus({ tv: true, muut, uusinta: { tahtays: [{ t: 0, x: 15, y: 30 }], kohdePolku: [] } });
    tila(true);
    assert.strictEqual(o.asennot.at(-1), 'lay', nimi + ': makaa heti');
    assert.deepStrictEqual(o.siirrot, [], nimi + ': huoneen hahmoa ei siirretä');
    assert.deepStrictEqual(o.veri, [7], nimi + ': veri heti, ei piiloteta');
    assert.strictEqual(ymp.win.squid1369Peli._juovat.at(-1).kohdePos.y, 30, 'luotiviiva kaatumispaikkaan');
    assert.strictEqual(o.tv.length, 1, nimi + ': uusinta alkaa jo ampumisen aikana');
    assert.deepStrictEqual(o.tv[0].muut, [muut[0]], 'vain saman ampujan luodit');
    tila(true, { sniperIkkuna: false });
    tila(true, { sniperIkkuna: false, vaihe: 2 });
    assert.strictEqual(o.tv.length, 1, 'vuoron loppu ei toista uusintaa');
    assert.deepStrictEqual(o.siirrot, []);
  });
});
if (!VIIVE) test('vanha palvelin ja uusi sivu: viivästetyt viestit eivät lukitse eivätkä siirrä ketään', () => ajaHetikoe('Katsoja', ({ ymp, o, tila, askel, laukaus }) => {
  for (const m of [{ t: 'merkitty', nimi: 'P' }, { t: 'viive', nimi: 'P' }, { t: 'liikkeet', viiveet: { P: 4000 } }, { t: 'uusinnat', laukaukset: [], muut: [], viiveet: { P: 5000 }, esiMs: 900 }]) ymp.ws.viesti(m);
  askel(30);
  assert.deepStrictEqual(o.siirrot, [29], 'liike näkyy');
  laukaus({ heti: undefined, uusinnassa: true });
  tila(true, { sniperIkkuna: false });
  assert.strictEqual(o.asennot.at(-1), 'lay');
  tila(false, { sniperIkkuna: false, vaihe: 2 });
  assert.strictEqual(o.asennot.at(-1), 'std', 'nousee uudella kierroksella');
}));

if (VIIVE) test('uusinnat-viesti: salattu laukaus toistuu telkkarissa kerran, vaikka huoneen kaatuminen tulee erikseen', () => {
  const g = luoHahmo(1, 'Vartija', 0, 20, 0);
  g._nimi = 'Vartija';
  const ymp = luoSelainYmp({ hahmot: [g], omaIdx: 1 });
  const kutsut = [];
  ymp.win.tv1369 = { naytaLaukaus: (m) => kutsut.push(m.kohdeNimi), asetaTv: () => {}, pois: () => {} };
  ymp.win.S1369_KILL_CAM_TV_ID = 777;
  ymp.engine.getRoomObject = ((alku) => (h, id, kat) => (id === 777 ? { id: 777 } : alku.call(ymp.engine, h, id, kat)))(ymp.engine.getRoomObject);
  const l = (n) => ({ t: 'laukaus', kohdeId: n, kohdeNimi: 'K' + n, ampuja: 'pelaaja', ampujaId: 9, ampujaNimi: 'Vartija', sniperit: [], x: 10, y: 20, d: 0 });
  ymp.ws.viesti({ ...l(2), heti: true });
  assert.deepStrictEqual(kutsut, []);
  ymp.ws.viesti({ t: 'uusinnat', laukaukset: [l(2), l(3)] });
  assert.deepStrictEqual(kutsut, ['K2', 'K3']);
  ymp.ws.viesti({ ...l(3), uusinnassa: true });
  assert.strictEqual(kutsut.length, 2);
  ymp.pois();
});

test('kiikari aukeaa oikealla napilla myös ensimmäisen laukauksen jälkeen', () => {
  const lahde = require('fs').readFileSync(require('path').join(__dirname, '..', 'huoneet', '1369-peli.js'), 'utf8');
  const avaus = lahde.slice(lahde.indexOf('const avaaPutkiKasin = '), lahde.indexOf('const vaihdaVapaaPutki = '));
  assert.ok(avaus.indexOf('putkiKasin = true;') > 0 && avaus.indexOf('putkiKasin = true;') < avaus.indexOf('avaaKaukoputki('), 'lippu ennen avausta: ensimmäinen piirto sulkee muuten kiikarin');
});

const ajaViivekoe = (omaNimi, fn) => {
  const g = luoHahmo(1, omaNimi, 20, 50, 0), p = luoHahmo(2, 'P', 15, 30, 0);
  g._nimi = omaNimi; p._nimi = 'P';
  const ymp = luoSelainYmp({ hahmot: [g, p], omaIdx: 1 });
  return fn(ymp);
};
// 1381: uusinta alkaa askeleesta, josta liike huomattiin (omistaja 1.1.2027 19:35). 1369 alkaa 0,6 s myöhemmin.
const ALUSTA_ASTI = !VIIVE || PELI_LAHDE.includes('const viimeLiike = ');
if (VIIVE && ALUSTA_ASTI) test('ammuttu kaatuu omalla ruudullaan heti, ampujan huonekuvassa vasta uusinnassa', () => {
  for (const [omaNimi, asento] of [['P', 'lay'], ['Vartija', 'std']]) {
    const g = luoHahmo(1, 'Vartija', 14, 0, 0), p = luoHahmo(2, 'P', 15, 28, 0);
    g._nimi = 'Vartija'; p._nimi = 'P';
    const ymp = luoSelainYmp({ hahmot: [g, p], omaIdx: omaNimi === 'P' ? 2 : 1, ennen: null });
    try {
      const tila = (makaa) => ymp.ws.viesti({ t: 'tila', vaihe: 3, nukke: 1, jaljellaMs: 9000, sniperIkkuna: true, ikkunaMs: 6000, sniperit: [], pelaajat: [{ id: 1, nimi: 'Vartija', vartija: true, alue: 'parveke' }, { id: 2, nimi: 'P', alue: 'kentta', makaa }] });
      ymp.ws.viesti({ t: 'sinut', id: omaNimi === 'P' ? 2 : 1 });
      tila(false);
      ymp.ws.viesti({ t: 'merkitty', nimi: 'P' });
      ymp.ws.viesti({ t: 'laukaus', heti: true, kohdeId: 2, kohdeNimi: 'P', ampuja: 'pelaaja', ampujaId: 1, ampujaNimi: 'Vartija', sniperit: [], x: 15, y: 28, d: 0 });
      tila(true);
      const maassa = ymp.win.squid1369Peli._kiikarissaMaassa.has(2);
      assert.strictEqual(maassa, omaNimi !== 'P', omaNimi + ': ' + asento);
    } finally { ymp.pois(); }
  }
});
if (VIIVE && ALUSTA_ASTI) test('uusinta toistaa myös paljastaneen askeleen ja alkaa sen lähtöruudusta', async () => {
  for (const omaNimi of ['Vartija', 'Katsoja']) {
    const g = luoHahmo(1, omaNimi, 14, 0, 0), p = luoHahmo(2, 'P', 15, 28, 0);
    g._nimi = omaNimi; p._nimi = 'P';
    const siirrot = [];
    const ymp = luoSelainYmp({ hahmot: [g, p], omaIdx: 1, siirto: (rid, id, l, t) => { siirrot.push([l.y, t && t.y]); return true; } });
    const nyt = Date.now;
    let t = nyt();
    Date.now = () => t;
    try {
      const tila = (ikkuna, vaihe) => ymp.ws.viesti({ t: 'tila', vaihe, nukke: 1, jaljellaMs: 9000, sniperIkkuna: ikkuna, ikkunaMs: ikkuna ? 6000 : 0, sniperit: [], pelaajat: [{ id: 1, nimi: omaNimi, vartija: omaNimi === 'Vartija', alue: omaNimi === 'Vartija' ? 'parveke' : 'kentta' }, { id: 2, nimi: 'P', alue: 'kentta' }] });
      ymp.ws.viesti({ t: 'sinut', id: 1 });
      tila(true, 3);
      const V = p.getLocation().constructor, v = (x, y) => Object.assign(Object.create(V.prototype), { x, y, z: 0 });
      const askel = (y) => ymp.engine.updateRoomObjectUserLocation(1369, 2, v(15, y), v(15, y - 1), false, 0, v(0, 0), 0);
      const alku = ymp.engine.updateRoomObjectUserLocation;
      assert.strictEqual(typeof alku, 'function');
      askel(30);
      t += 100;
      ymp.ws.viesti({ t: 'merkitty', nimi: 'P' });
      for (const y of [29, 28, 27]) { t += 500; askel(y); }
      const api = ymp.win.squid1369Peli._viive;
      const jono = api.jono(2);
      assert.strictEqual(jono.maara, 4, `${omaNimi}: paljastanut askel ja kolme seuraavaa`);
      assert.strictEqual(jono.alku.y, 30, `${omaNimi}: alkaa paljastaneen askeleen lähtöruudusta`);
      siirrot.length = 0;
      ymp.ws.viesti({ t: 'uusinnat', laukaukset: [], viiveet: { P: 5000 } });
      tila(false, 1);
      ymp.ws.viesti({ t: 'laukaus', kohdeId: 2, kohdeNimi: 'P', ampuja: 'pelaaja', ampujaId: 9, ampujaNimi: 'V', sniperit: [], x: 15, y: 26, d: 0, uusinnassa: true });
      assert.deepStrictEqual(siirrot, [[30, 30], [30, 29], [29, 28], [28, 27], [27, 26]], `${omaNimi}: paluu alkuun ja jokainen askel`);
      tila(false, 2);
      assert.strictEqual(api.jono(2), null, 'ampumatta jäänyt: viive päättyy');
    } finally { Date.now = nyt; ymp.pois(); }
  }
});
if (VIIVE) test('uusinta toistaa oikean kulun: mutka, käännös, tanssi, istuminen, makuulle meno ja samat välit, myös botille', () => {
  for (const id of [2, -13690001]) {
    const g = luoHahmo(1, 'Katsoja', 14, 0, 0), p = luoHahmo(id, 'P', 15, 30, 0);
    g._nimi = 'Katsoja'; p._nimi = 'P';
    p.model.setValue('figure_posture', 'sit'); p.model.setValue('figure_posture_parameter', '0.5');
    const naytetty = [];
    const ymp = luoSelainYmp({ hahmot: [g, p], omaIdx: 1, moottori: {
      updateRoomObjectUserLocation: (rid, i, l, q) => { if (i === id) naytetty.push(l.x + ',' + l.y + '>' + q.x + ',' + q.y); return true; },
      updateRoomObjectUserPosture: (rid, i, asento) => { if (i === id) naytetty.push(asento); return true; },
      updateRoomObjectUserAction: (rid, i, nimi, arvo) => { if (i === id) naytetty.push(nimi + arvo); return true; },
    } });
    if (id < 0) ymp.win.squid1369Testi = { tiedot: (q) => (q === id ? { name: 'P' } : null), tyhjenna() {} };
    const nyt = Date.now;
    let t = nyt();
    Date.now = () => t;
    try {
      const E = ymp.engine, V = p.getLocation().constructor, v = (x, y) => new V(x, y, 0);
      const api = ymp.win.squid1369Peli._viive;
      const tila = (ikkuna, vaihe) => ymp.ws.viesti({ t: 'tila', vaihe, nukke: 1, jaljellaMs: 9000, sniperIkkuna: ikkuna, ikkunaMs: ikkuna ? 6000 : 0, sniperit: [], pelaajat: [{ id: 1, nimi: 'Katsoja' }, { id: 7, nimi: 'P', botti: id < 0, x: 15, y: 30 }] });
      ymp.ws.viesti({ t: 'sinut', id: 1 });
      tila(true, 3);
      ymp.ws.viesti({ t: 'merkitty', nimi: 'P' });
      assert.ok(api.jono(id), `${id}: viive alkaa`);
      assert.strictEqual(JSON.stringify(api.jono(id).asento), '{"nimi":"sit","arvo":"0.5"}', `${id}: istuva palaa istumaan`);
      t += 700;
      const a0 = api.jono(id).maara;
      E.updateRoomObjectUserLocation(1369, id, v(15, 30), v(16, 30), false, 0, v(90, 0), 90); t += 500;
      E.updateRoomObjectUserLocation(1369, id, v(16, 30), v(15, 30), false, 0, v(270, 0), 270); t += 1300;
      E.updateRoomObjectUserAction(1369, id, 'figure_dance', 2); t += 400;
      if (id > 0) { E.updateRoomObjectUserPosture(1369, id, 'lay', ''); t += 300; }
      E.updateRoomObjectUserLocation(1369, id, v(15, 30), v(15, 29), false, 0, v(0, 0), 0);
      assert.strictEqual(api.jono(id).maara - a0, id > 0 ? 5 : 4, `${id}: jokainen siirto, tanssi ja makuulle meno odottaa uusintaa`);
      assert.strictEqual(api.jono(id).valit.slice(a0).join(), id > 0 ? '500,1300,400,300' : '500,1300,400', `${id}: samat välit kuin oikeasti`);
      assert.ok(!naytetty.includes('figure_dance2'), `${id}: muut eivät näe ennen uusintaa`);
      naytetty.length = 0;
      ymp.ws.viesti({ t: 'uusinnat', laukaukset: [], viiveet: { P: 5000 } });
      ymp.ws.viesti({ t: 'laukaus', kohdeId: 7, kohdeNimi: 'P', ampuja: 'pelaaja', ampujaId: 9, ampujaNimi: 'V', sniperit: [], x: 15, y: 29, d: 0, uusinnassa: true });
      assert.strictEqual(naytetty.join(' '), '15,30>15,30 sit 15,30>16,30 16,30>15,30 figure_dance2 ' + (id > 0 ? 'lay ' : '') + '15,30>15,29', `${id}: sama kulku samassa järjestyksessä`);
    } finally { Date.now = nyt; ymp.pois(); }
  }
});
if (VIIVE) test('ennen paljastumista kävelemään lähtenyt botti kävelee uusinnassakin, ei liukua', () => {
  const id = -13690001, g = luoHahmo(1, 'Katsoja', 14, 0, 0), b = luoHahmo(id, 'B', 15, 30, 0);
  g._nimi = 'Katsoja'; b._nimi = 'B'; b.model.setValue('figure_posture', 'mv');
  const naytetty = [];
  const ymp = luoSelainYmp({ hahmot: [g, b], omaIdx: 1, moottori: {
    updateRoomObjectUserLocation: (rid, i, l, q) => { if (i === id) naytetty.push(q.x + ',' + q.y); return true; },
    updateRoomObjectUserPosture: (rid, i, asento) => { if (i === id) naytetty.push(asento); return true; },
  } });
  ymp.win.squid1369Testi = { tiedot: (q) => (q === id ? { name: 'B' } : null), tyhjenna() {} };
  const nyt = Date.now; let t = nyt(); Date.now = () => t;
  try {
    const E = ymp.engine, V = b.getLocation().constructor, v = (x, y) => new V(x, y, 0);
    ymp.ws.viesti({ t: 'tila', vaihe: 3, nukke: 1, jaljellaMs: 9000, sniperIkkuna: true, ikkunaMs: 6000, sniperit: [], pelaajat: [{ id: 1, nimi: 'Katsoja', x: 14, y: 0, alue: 'kentta' }, { id: 7, nimi: 'B', x: 15, y: 30, alue: 'kentta', mukana: true }] });
    E.updateRoomObjectUserLocation(1369, id, v(15, 30), v(15, 29), false, 0, v(0, 0), 0); t += 100;
    ymp.ws.viesti({ t: 'merkitty', nimi: 'B' });
    naytetty.length = 0;
    const ennen = new Set(ymp.timeouts.keys());
    ymp.ws.viesti({ t: 'uusinnat', laukaukset: [], viiveet: { B: 5000 } });
    t += 5000;
    for (const [id2, q] of [...ymp.timeouts]) if (!ennen.has(id2)) { ymp.timeouts.delete(id2); (q.fn || q)(); }
    assert.strictEqual(naytetty.slice(-2).join(' '), 'mv 15,29', 'kävely näkyy uusinnan aikana: ' + naytetty.join(' '));
    ymp.ws.viesti({ t: 'laukaus', kohdeId: 7, kohdeNimi: 'B', ampuja: 'pelaaja', ampujaId: 9, ampujaNimi: 'V', sniperit: [], x: 15, y: 29, d: 0, uusinnassa: true });
    assert.strictEqual(naytetty.filter((q) => q === 'mv').length, 1, 'kävelyasento kerran: ' + naytetty.join(' '));
  } finally { Date.now = nyt; ymp.pois(); }
});
test('kun oma pelaaja puuttuu palvelimen tilasta, klikkaukset, lukitus ja asento vapautuvat yhdessä', () => {
  const g = luoHahmo(1, 'P', 15, 30, 0), b = luoHahmo(2, 'B', 16, 30, 0); g._nimi = 'P'; b._nimi = 'B';
  const asennot = [], komennot = [];
  const ymp = luoSelainYmp({ hahmot: [g, b], omaIdx: 1, moottori: { updateRoomObjectUserPosture: (rid, i, asento) => { if (i === 1) asennot.push(asento); return true; } } });
  const sm = Object.getOwnPropertyDescriptor(ymp.engine, '_roomSessionManager').value, s = sm.getSession(1369);
  s.sendChatMessage = (x) => { komennot.push(x); }; sm.getSession = () => s;
  const klik = (category) => { let n = 0; ymp.events.dispatchEvent({ type: 'ROE_MOUSE_CLICK', category, objectId: 99, eventId: 1, stopPropagation: () => { n++; } }); return n; };
  const tila = (pelaajat) => ymp.ws.viesti({ t: 'tila', vaihe: 1, nukke: 1, jaljellaMs: 9000, sniperIkkuna: false, sniperit: [], pelaajat });
  const oma = (makaa) => ({ id: 1, nimi: 'P', x: 15, y: 30, alue: 'kentta', makaa }), toinen = { id: 2, nimi: 'B', x: 16, y: 30, alue: 'kentta', makaa: false };
  try {
    ymp.ws.viesti({ t: 'sinut', id: 1, nimi: 'P' });
    ymp.ws.viesti({ t: 'kaadu' }); tila([oma(true), toinen]);
    assert.ok(klik(0) && klik(10), 'kuolleena lattia ja tavara eivät toimi');
    assert.strictEqual(asennot.at(-1), 'lay'); assert.strictEqual(komennot.at(-1), 'squid-kaadu');
    tila([toinen]);
    assert.strictEqual(klik(0) + klik(10), 0, 'tilasta puuttuva pelaaja saa klikata');
    assert.strictEqual(asennot.at(-1), 'std'); assert.strictEqual(komennot.at(-1), 'squid-nouse', 'kävelylukko auki');
    tila([oma(true), toinen]);
    assert.ok(klik(0), 'makaavana palannut on taas lukossa'); assert.strictEqual(asennot.at(-1), 'lay'); assert.strictEqual(komennot.at(-1), 'squid-kaadu');
    tila([oma(false), toinen]);
    assert.strictEqual(klik(0), 0); assert.strictEqual(asennot.at(-1), 'std'); assert.strictEqual(komennot.at(-1), 'squid-nouse');
  } finally { ymp.pois(); }
});
if (VIIVE) test('toisen vartijan laukaus piirtyy kaatumispaikkaan, ei alkuun palautetun uhrin päälle', () => {
  const g = luoHahmo(1, 'Vartija', 14, 0, 0), h = luoHahmo(3, 'Toinen', 20, 0, 0), p = luoHahmo(2, 'P', 15, 30, 0);
  g._nimi = 'Vartija'; h._nimi = 'Toinen'; p._nimi = 'P';
  const V = p.getLocation().constructor; let paikka = new V(15, 30, 0); p.getLocation = () => paikka;
  const ymp = luoSelainYmp({ hahmot: [g, h, p], omaIdx: 1, moottori: { updateRoomObjectUserLocation: (rid, i, l, kohde) => { if (i === 2) paikka = kohde || l; return true; } } });
  try {
    const E = ymp.engine;
    ymp.ws.viesti({ t: 'sinut', id: 1 });
    ymp.ws.viesti({ t: 'tila', vaihe: 3, nukke: 1, jaljellaMs: 9000, sniperIkkuna: true, ikkunaMs: 6000, sniperit: [], pelaajat: [{ id: 1, nimi: 'Vartija', vartija: true, alue: 'parveke' }, { id: 3, nimi: 'Toinen', vartija: true, alue: 'parveke' }, { id: 2, nimi: 'P', alue: 'kentta', makaa: false }] });
    E.updateRoomObjectUserLocation(1369, 2, new V(15, 30, 0), new V(15, 28, 0), false, 0, new V(0, 0, 0), 0);
    ymp.ws.viesti({ t: 'merkitty', nimi: 'P' });
    ymp.ws.viesti({ t: 'laukaus', heti: true, kohdeId: 2, kohdeNimi: 'P', ampuja: 'pelaaja', ampujaId: 3, ampujaNimi: 'Toinen', sniperit: [], x: 15, y: 28, d: 0 });
    assert.strictEqual(paikka.y, 30, 'uhri palasi liikkeensä alkuun');
    const j = ymp.win.squid1369Peli._juovat.at(-1);
    assert.ok(j, 'laukaus piirtyy');
    assert.strictEqual(j.kohdePos.y, 28, 'luotiviiva ja roiske kaatumispaikassa');
  } finally { ymp.pois(); }
});
if (VIIVE) test('ampuja näkee kiinni jääneen livenä ja uusinnassa uudestaan alusta', async () => {
  const g = luoHahmo(1, 'Vartija', 14, 0, 0), p = luoHahmo(2, 'P', 15, 30, 0);
  g._nimi = 'Vartija'; p._nimi = 'P';
  const ymp = luoSelainYmp({ hahmot: [g, p], omaIdx: 1, moottori: { updateRoomObjectUserLocation: () => true } });
  const nahty = [], siirrot = [];
  const nyt = Date.now;
  let t = nyt();
  Date.now = () => t;
  try {
    const tila = (ikkuna, vaihe, makaa) => ymp.ws.viesti({ t: 'tila', vaihe, nukke: 1, jaljellaMs: 9000, sniperIkkuna: ikkuna, ikkunaMs: ikkuna ? 6000 : 0, sniperit: [], pelaajat: [{ id: 1, nimi: 'Vartija', vartija: true, alue: 'parveke' }, { id: 2, nimi: 'P', alue: 'kentta', makaa }] });
    ymp.ws.viesti({ t: 'sinut', id: 1 });
    tila(true, 3, false);
    const api = ymp.win.squid1369Peli._viive;
    ymp.ws.viesti({ t: 'merkitty', nimi: 'P' });
    t += 700;
    assert.strictEqual(api.viivasta(2, () => nahty.push('a')), false, 'liike näkyy heti');
    const kuolemat = () => ymp.win.squid1369Peli.loki.filter((q) => q.laukaus === 2).length;
    const l = { t: 'laukaus', kohdeId: 2, kohdeNimi: 'P', ampuja: 'pelaaja', ampujaId: 1, ampujaNimi: 'Vartija', sniperit: [], x: 15, y: 30, d: 0 };
    const verta = [];
    ymp.win.squid1369 = { laukaus: () => verta.push('veri'), piilotaVeri: (id, piiloon) => verta.push(id + (piiloon ? ' piiloon' : ' esiin')) };
    l.veriId = 77;
    ymp.ws.viesti({ ...l, heti: true });
    tila(true, 3, true);
    const alku = ymp.engine.updateRoomObjectUserLocation;
    ymp.engine.updateRoomObjectUserLocation = function (...a) { siirrot.push(a); return alku && alku.apply(this, a); };
    const maassa = ymp.win.squid1369Peli._kiikarissaMaassa;
    assert.strictEqual(maassa.get(2).y, 30);
    ymp.ws.viesti({ t: 'uusinnat', laukaukset: [], viiveet: { P: 5000 } });
    tila(false, 1, false);
    assert.strictEqual(maassa.size, 1, 'kiikarissa uhri pysyy maassa uusinnan ajan');
    assert.strictEqual(siirrot.length, 1, 'palaa uusinnan alkupaikkaan');
    assert.strictEqual(siirrot[0][2].y, 30);
    assert.deepStrictEqual(nahty, []);
    assert.deepStrictEqual(verta, ['veri', '77 piiloon'], 'veri odottaa uusinnan laukausta');
    ymp.ws.viesti({ ...l, uusinnassa: true });
    assert.strictEqual(verta[2], '77 esiin', 'veri tulee maahan uusinnan laukauksesta');
    assert.deepStrictEqual(nahty, ['a'], 'liike toistui ennen kaatumista');
    assert.strictEqual(kuolemat(), 2);
    assert.strictEqual(maassa.size, 0);
  } finally { Date.now = nyt; ymp.pois(); }
});
if (VIIVE) test('kiinni jääneen pelaajan liike ja puhe tulevat muille uusinnan viiveellä, oikeassa järjestyksessä', async () => {
  await ajaViivekoe('Katsoja', async (ymp) => {
    const nahty = [];
    const tila = (ikkuna, vaihe = 3) => ymp.ws.viesti({ t: 'tila', vaihe, nukke: 1, jaljellaMs: 9000, sniperIkkuna: ikkuna, ikkunaMs: ikkuna ? 6000 : 0, sniperit: [], pelaajat: [{ id: 1, nimi: 'Katsoja', alue: 'kentta' }, { id: 2, nimi: 'P', alue: 'kentta' }] });
    ymp.ws.viesti({ t: 'sinut', id: 1 });
    tila(true);
    const api = ymp.win.squid1369Peli._viive;
    const nyt = Date.now;
    let t = nyt();
    Date.now = () => t;
    try {
      ymp.ws.viesti({ t: 'merkitty', nimi: 'P' });
      assert.strictEqual(api.viivasta(2, () => nahty.push('askel0')), false, 'paljastanut askel näkyy heti');
      t += 700;
      assert.strictEqual(api.viivasta(2, () => nahty.push('a')), true);
      t += 100;
      assert.strictEqual(api.viivasta(2, () => nahty.push('b')), true);
      assert.strictEqual(api.viivasta(1, () => {}), false, 'muita ei viivästetä');
      assert.deepStrictEqual(nahty, []);
      ymp.ws.viesti({ t: 'uusinnat', laukaukset: [], viiveet: { P: 5000 } });
      tila(false, 1);
      assert.deepStrictEqual(nahty, [], 'odottaa uusinnan kohtaa');
      ymp.ws.viesti({ t: 'laukaus', kohdeId: 2, kohdeNimi: 'P', ampuja: 'pelaaja', ampujaId: 9, ampujaNimi: 'V', sniperit: [], x: 15, y: 30, d: 0, uusinnassa: true });
      assert.deepStrictEqual(nahty, [...(ALUSTA_ASTI ? ['askel0'] : []), 'a', 'b'], 'viimeistään kaatuessa kaikki on näytetty');
      assert.strictEqual(api.viivasta(2, () => {}), false, 'viive päättyi');
      tila(true);
      ymp.ws.viesti({ t: 'merkitty', nimi: 'P' });
      t += 700;
      api.viivasta(2, () => nahty.push('c'));
      tila(false, 1);
      assert.deepStrictEqual(nahty.slice(-3), ['a', 'b', 'c'], 'ampumatta jäänyt näkyy heti vuoron loputtua');
    } finally { Date.now = nyt; ymp.pois(); }
  });
});

test('Auto-scope: päällä aukeaa ja sulkeutuu itse, pois päältä pysyy niin kuin ampuja jättää', () => {
  const g = luoHahmo(1, 'Vartija', 0, 20, 0);
  g._nimi = 'Vartija';
  const ymp = luoSelainYmp({ hahmot: [g], omaIdx: 1 });
  Object.assign(ymp.engine.getRoomInstanceRenderingCanvas(), { scale: 1, _scale: 1 });
  let arvo = '1';
  ymp.win.localStorage = { getItem: (k) => (k === 'squid1369AutoScope' ? arvo : null), setItem: () => {} };
  Object.defineProperty(ymp.win, '__squidAutoScopeTesti', { get: () => arvo === '1' });
  const putki = () => ymp.body.children.some((el) => el.getAttribute('data-squid1369') === 'kaukoputki');
  const tila = (ikkuna, vaihe) => {
    ymp.ws.viesti({ t: 'tila', vaihe, nukke: 1, jaljellaMs: 9000, sniperIkkuna: ikkuna, ikkunaMs: ikkuna ? 6000 : 0, sniperit: [], pelaajat: [{ id: 1, nimi: 'Vartija', vartija: true, alue: 'parveke' }] });
    [...ymp.intervals.values()].forEach((f) => f());
  };
  ymp.ws.viesti({ t: 'sinut', id: 1 });
  tila(true, 3);
  assert.ok(putki(), 'aukeaa nuken kääntyessä');
  arvo = null;
  tila(false, 2);
  assert.ok(putki(), 'pois päältä: jää auki vihreälle');
  arvo = '1';
  tila(false, 2);
  assert.ok(!putki(), 'päällä: sulkeutuu');
  arvo = null;
  tila(true, 3);
  assert.ok(!putki(), 'pois päältä: ei aukea itse');
  ymp.pois();
});

test('Esc sulkee kiikarin eikä se aukea itsestään seuraavallakaan vuorolla; Auto-scopen kytkentä palauttaa', () => {
  const g = luoHahmo(1, 'Vartija', 0, 20, 0);
  g._nimi = 'Vartija';
  const ymp = luoSelainYmp({ hahmot: [g], omaIdx: 1 });
  Object.assign(ymp.engine.getRoomInstanceRenderingCanvas(), { scale: 1, _scale: 1 });
  const putki = () => ymp.body.children.some((el) => el.getAttribute('data-squid1369') === 'kaukoputki');
  const tila = (ikkuna) => {
    ymp.ws.viesti({ t: 'tila', vaihe: 1, nukke: 1, jaljellaMs: 9000, sniperIkkuna: ikkuna, ikkunaMs: ikkuna ? 8000 : 0, sniperit: [], pelaajat: [{ id: 1, nimi: 'Vartija', vartija: true, alue: 'parveke' }] });
    [...ymp.intervals.values()].forEach((f) => f());
  };
  ymp.ws.viesti({ t: 'sinut', id: 1 });
  tila(true);
  assert.ok(putki());
  ymp.document.dispatchEvent('keydown', { key: 'Escape', preventDefault: () => {} });
  assert.ok(!putki());
  tila(true); tila(false); tila(true);
  assert.ok(!putki(), 'ei aukea uusiksi');
  ymp.win.lahetaWinTapahtuma('mousedown', { type: 'mousedown', button: 2, clientX: 400, clientY: 300, preventDefault() {} });
  assert.ok(putki());
  ymp.pois();
});

if (VIIVE) test('kiinni jääneet näkevät toisensa livenä, seuraavalla kierroksella viive palaa', () => ajaViivekoe('Katsoja', (ymp) => {
  const nahty = [];
  const tila = (ikkuna, vaihe = 3) => ymp.ws.viesti({ t: 'tila', vaihe, nukke: 1, jaljellaMs: 9000, sniperIkkuna: ikkuna, ikkunaMs: ikkuna ? 6000 : 0, sniperit: [], pelaajat: [{ id: 1, nimi: 'Katsoja', alue: 'kentta' }, { id: 2, nimi: 'P', alue: 'kentta' }] });
  ymp.ws.viesti({ t: 'sinut', id: 1 });
  tila(true);
  const api = ymp.win.squid1369Peli._viive, nyt = Date.now;
  let t = nyt();
  Date.now = () => t;
  try {
    ymp.ws.viesti({ t: 'merkitty', nimi: 'P' });
    t += 700;
    assert.strictEqual(api.viivasta(2, () => nahty.push('a')), true);
    ymp.ws.viesti({ t: 'merkitty', nimi: 'Katsoja' });
    assert.deepStrictEqual(nahty, ['a'], 'oma kiinni jääminen purkaa odottavat');
    ymp.ws.viesti({ t: 'merkitty', nimi: 'P' });
    t += 700;
    assert.strictEqual(api.viivasta(2, () => {}), false, 'toinen kiinni jäänyt näkyy livenä');
    tila(false, 1);
    tila(false, 2);
    tila(true);
    ymp.ws.viesti({ t: 'merkitty', nimi: 'P' });
    t += 700;
    assert.strictEqual(api.viivasta(2, () => {}), true, 'uudella vuorolla viive toimii taas');
  } finally { Date.now = nyt; ymp.pois(); }
}));

test('oikea nappi kallon tai hahmon päällä avaa kiikarin häneen, tyhjässä kohdassa kenttään', () => {
  const lahde = require('fs').readFileSync(require('path').join(__dirname, '..', 'huoneet', '1369-peli.js'), 'utf8');
  const osa = lahde.slice(lahde.indexOf('const klikatunKohta = '), lahde.indexOf('const kasitteleOikeaNappi = '));
  const hahmot = [{ objectId: 5, x: 10, y: 20, z: 0 }, { objectId: 6, x: 12, y: 24, z: 0 }];
  const laatikko = (x, y) => ({ x: x - 22, y: y - 74, w: 44, h: 74 });
  const f = new Function('paivitaKohdeMerkit', 'kallonPikseli', 'KALLO', 'luePutki3dHahmot', 'ruutuKohta', 'laskeKohdeLaatikko', 'osuuKohdeMerkkiin', 'kentanKohta', osa + '\nreturn klikatunKohta;')(
    () => [{ objectId: 5, huone: true, ...laatikko(100, 200) }], () => 2, Array(10).fill('...........'), () => hahmot,
    (h) => ({ x: h.objectId === 5 ? 100 : 300, y: 200, sk: 1 }), laatikko, puhdas.osuuKohdeMerkkiin, () => 'kentta');
  if (ALUSTA_ASTI) { // 1381: klikattu korkeus säilyy
    assert.deepStrictEqual(f(100, 110), { x: 10, y: 20, z: 1.75, tarkka: true }, 'kallo: päähän');
    assert.deepStrictEqual(f(300, 168), { x: 12, y: 24, z: 1, tarkka: true }, 'rintaan');
    assert.deepStrictEqual(f(300, 199), { x: 12, y: 24, z: 0.15, tarkka: true }, 'jalkoihin');
  } else {
    assert.deepStrictEqual(f(100, 110), { x: 10, y: 20, z: 0 }, 'kallo');
    assert.deepStrictEqual(f(300, 150), { x: 12, y: 24, z: 0 }, 'merkitsemätön hahmo');
  }
  assert.strictEqual(f(300, 110), 'kentta', 'kallon korkeudella ilman merkkiä');
  assert.strictEqual(f(200, 150), 'kentta');
});

// 1381: kiikari avataan hiiren oikealla napilla, § jää selaimelle (omistaja 1.1.2027 19:29).
const PYKALA = require('fs').readFileSync(require('path').join(__dirname, '../huoneet/1369-peli.js'), 'utf8').includes("'Backquote'");
test('§ avaa ja sulkee kiikarin vain vanhassa huoneessa', () => {
  const g = luoHahmo(1, 'Vartija', 0, 20, 0);
  g._nimi = 'Vartija';
  const ymp = luoSelainYmp({ hahmot: [g], omaIdx: 1 });
  Object.assign(ymp.engine.getRoomInstanceRenderingCanvas(), { scale: 1, _scale: 1 });
  const putki = () => ymp.body.children.some((el) => el.getAttribute('data-squid1369') === 'kaukoputki');
  let estetty = 0;
  const tab = (lisa = {}) => ymp.win.lahetaWinTapahtuma('keydown', { type: 'keydown', key: '§', code: 'Backquote', preventDefault() { estetty++; }, ...lisa });
  const tila = (vartija) => ymp.ws.viesti({ t: 'tila', vaihe: 2, nukke: 0, sniperIkkuna: false, ikkunaMs: 0, sniperit: [], pelaajat: [{ id: 1, nimi: 'Vartija', vartija, alue: 'parveke' }] });
  ymp.ws.viesti({ t: 'sinut', id: 1 });
  tila(false);
  tab();
  assert.ok(!putki() && estetty === 0, 'ei vartija: näppäin toimii normaalisti');
  tila(true);
  tab();
  if (!PYKALA) {
    assert.ok(!putki() && estetty === 0, '§ ei avaa kiikaria');
    ymp.pois();
    return;
  }
  assert.ok(putki());
  tab({ repeat: true });
  assert.ok(putki(), 'pohjassa pidetty ei vilkuta');
  tab();
  assert.ok(!putki());
  assert.strictEqual(estetty, 3);
  ymp.pois();
});

test('kiikarin avaus ja sulkeminen ilmoitetaan palvelimelle kerran', () => {
  const g = luoHahmo(1, 'Vartija', 0, 20, 0);
  g._nimi = 'Vartija';
  const ymp = luoSelainYmp({ hahmot: [g], omaIdx: 1 });
  Object.assign(ymp.engine.getRoomInstanceRenderingCanvas(), { scale: 1, _scale: 1 });
  const nyt = Date.now;
  let t = nyt();
  Date.now = () => t;
  try {
    const ilmoitukset = () => ymp.lahetetytWs.filter((m) => m.t === 'kiikari').map((m) => m.auki);
    const tila = (kiikari) => {
      t += 500;
      ymp.ws.viesti({ t: 'tila', vaihe: 2, nukke: 0, sniperIkkuna: false, ikkunaMs: 0, sniperit: [], pelaajat: [{ id: 1, nimi: 'Vartija', vartija: true, alue: 'parveke', x: 0, y: 20, kiikari }] });
      [...ymp.intervals.values()].forEach((f) => f());
    };
    const oikea = () => ymp.win.lahetaWinTapahtuma('mousedown', { type: 'mousedown', button: 2, clientX: 400, clientY: 300, preventDefault() {} });
    ymp.ws.viesti({ t: 'sinut', id: 1 });
    tila(false);
    assert.deepStrictEqual(ilmoitukset(), []);
    oikea(); tila(false); tila(true); tila(true);
    assert.deepStrictEqual(ilmoitukset().slice(0, 1), [true]);
    assert.ok(ilmoitukset().every(Boolean));
    const n = ilmoitukset().length;
    oikea(); tila(true); tila(false); tila(false);
    assert.deepStrictEqual(ilmoitukset().slice(n), [false]);
  } finally { Date.now = nyt; ymp.pois(); }
});

test('Tab pohjassa näyttää rundin taulun, irti piilottaa', () => {
  const g = luoHahmo(1, 'G', 20, 50, 0);
  g._nimi = 'G';
  const ymp = luoSelainYmp({ hahmot: [g], omaIdx: 1 });
  const taulu = () => ymp.body.children.find((el) => el.getAttribute('data-squid1369') === 'rundi');
  const teksti = (el) => [el.textContent || '', ...(el.children || []).map(teksti)].join('|');
  const nappi = (type) => ymp.win.lahetaWinTapahtuma(type, { type, key: 'Tab', preventDefault() {} });
  nappi('keydown');
  assert.ok(taulu(), 'tyhjänäkin');
  ymp.ws.viesti({ t: 'rundi', rivit: [{ nimi: 'Tapot', tapot: 3, paa: 2, osumat: 1, hudit: 4 }] });
  assert.match(teksti(taulu()), /Tapot.*3.*2.*1.*4.*50 %/s);
  nappi('keyup');
  assert.ok(!taulu());
  // Sama taulu napista; kiikarinapit vain vartijan asussa.
  const hae = (nimi) => ymp.body.children.find((el) => el.getAttribute('data-squid1369') === nimi);
  const tila = (vartija) => {
    ymp.ws.viesti({ t: 'tila', vaihe: 2, nukke: 0, jaljellaMs: 9000, sniperit: [], pelaajat: [{ id: 1, nimi: 'G', vartija, alue: 'parveke' }] });
    [...ymp.intervals.values()].forEach((f) => f());
  };
  ymp.ws.viesti({ t: 'sinut', id: 1 });
  g.move ? g.move(20, 0) : Object.assign(g.getLocation(), { x: 20, y: 0 });
  tila(false);
  assert.ok(hae('tulosnappi') && !hae('kiikarinapit'), 'ilman asua vain tulosnappi');
  const paina = () => { for (const fn of hae('tulosnappi')._listeners.get('click')) fn({ stopPropagation() {} }); };
  paina();
  assert.ok(taulu(), 'nappi avaa');
  paina();
  assert.ok(!taulu(), 'nappi sulkee');
  tila(true);
  assert.ok(hae('kiikarinapit'), 'asu päällä: kiikarinapit näkyvät');
  ymp.pois();
  assert.ok(!hae('tulosnappi') && !hae('kiikarinapit'), 'pois() siivoaa napit');
});
