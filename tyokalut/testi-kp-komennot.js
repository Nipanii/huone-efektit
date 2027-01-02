'use strict';
// testi-kp-komennot.js — offline-testi kp:n :pr- ja :3d-komennoille.
// Ajetaan ilman verkkoa ja selainta: node tyokalut/testi-kp-komennot.js

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const JUURI = path.join(__dirname, '..');
const PR_HUONE_KOODI = fs.readFileSync(path.join(JUURI, 'huoneet', 'pr-testihuone.js'), 'utf8');
const PR_KOMENTO_KOODI = fs.readFileSync(path.join(JUURI, 'kayttajat', 'kp', 'pr-komento.user.js'), 'utf8');
const NAPPI_3D_KOODI = fs.readFileSync(path.join(JUURI, 'kayttajat', 'kp', '3d-nappi.user.js'), 'utf8');

function flush() {
  return new Promise((resolve) => {
    let n = 0;
    const askel = () => (++n >= 8 ? resolve() : setImmediate(askel));
    askel();
  });
}

function luoMokkisolmu(tag, doc) {
  const solmu = {
    tagName: String(tag || '').toUpperCase(),
    id: '',
    name: '',
    className: '',
    type: '',
    value: '',
    title: '',
    src: '',
    href: '',
    _textContent: '',
    get textContent() { return this._textContent; },
    set textContent(v) {
      this._textContent = v == null ? '' : String(v);
      this.children.length = 0;
    },
    style: { cssText: '', display: '' },
    attrs: {},
    children: [],
    parentNode: null,
    shadowRoot: null,
    listeners: [],
    contentWindow: null,
    contentDocument: null,
    get isConnected() {
      let p = this;
      while (p) {
        if (p === doc.documentElement || p === doc.body) return true;
        p = p.parentNode || p.host;
      }
      return false;
    },
    matches(sel) {
      if (sel === 'input.nitro-chat-input-control') {
        return this.tagName === 'INPUT' && String(this.className || '').split(/\s+/).includes('nitro-chat-input-control');
      }
      return false;
    },
    setAttribute(k, v) {
      this.attrs[k] = String(v);
      if (k === 'id') this.id = String(v);
    },
    getAttribute(k) {
      return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null;
    },
    removeAttribute(k) { delete this.attrs[k]; },
    contains(t) {
      if (!t) return false;
      if (t === this) return true;
      return this.children.some((c) => c.contains && c.contains(t));
    },
    blur() {},
    focus() {},
    attachShadow() {
      const sr = luoMokkisolmu('#shadow-root', doc);
      sr.host = this;
      this.shadowRoot = sr;
      return sr;
    },
    appendChild(child) {
      if (!child) return child;
      if (child.parentNode && child.parentNode.children) {
        const i = child.parentNode.children.indexOf(child);
        if (i >= 0) child.parentNode.children.splice(i, 1);
      }
      child.parentNode = this;
      this.children.push(child);
      return child;
    },
    remove() {
      if (this.parentNode && this.parentNode.children) {
        const i = this.parentNode.children.indexOf(this);
        if (i >= 0) this.parentNode.children.splice(i, 1);
        this.parentNode = null;
      }
    },
    addEventListener(type, fn, opt) { this.listeners.push({ type, fn, opt }); },
    removeEventListener(type, fn) { this.listeners = this.listeners.filter((l) => !(l.type === type && l.fn === fn)); },
    dispatchEvent(ev) {
      const event = ev || { type: '', target: this };
      for (const l of this.listeners.slice()) {
        if (!event.type || l.type === event.type) l.fn.call(this, event);
      }
      return event;
    },
    querySelector(sel) { return etsiEnsimmainen(this, sel); },
    querySelectorAll(sel) { const ulos = []; etsiKaikki(this, sel, ulos); return ulos; },
    getBoundingClientRect() { return { left: 10, top: 10, right: 110, bottom: 50, width: 100, height: 40 }; },
    classList: { add() {}, remove() {} }
  };
  return solmu;
}

function tasmaa(el, sel) {
  if (!el || !sel) return false;
  if (sel.startsWith('#')) return el.id === sel.slice(1);
  if (sel.startsWith('.')) return String(el.className || '').split(/\s+/).includes(sel.slice(1));
  return el.tagName === sel.toUpperCase();
}
function etsiEnsimmainen(juuri, sel) {
  for (const c of juuri.children || []) {
    if (tasmaa(c, sel)) return c;
    const ala = c.shadowRoot ? etsiEnsimmainen(c.shadowRoot, sel) : null;
    if (ala) return ala;
    const syva = etsiEnsimmainen(c, sel);
    if (syva) return syva;
  }
  return null;
}
function etsiKaikki(juuri, sel, ulos) {
  for (const c of juuri.children || []) {
    if (tasmaa(c, sel)) ulos.push(c);
    if (c.shadowRoot) etsiKaikki(c.shadowRoot, sel, ulos);
    etsiKaikki(c, sel, ulos);
  }
}
function keraaTeksti(el) {
  let t = el.textContent || '';
  if (el.shadowRoot) t += ' ' + keraaTeksti(el.shadowRoot);
  for (const c of el.children || []) t += ' ' + keraaTeksti(c);
  return t;
}
function luoAvainKaluste(arvo) {
  const m = { furniture_branding_url: arvo, furniture_data: { clickUrl: arvo } };
  return {
    model: {
      getValue(k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : undefined; },
      setValue() {}
    }
  };
}

function luoYmparisto(opt = {}) {
  const lsMap = new Map(Object.entries(opt.localStorage || {}));
  const createSessionKutsut = [];
  const fetchHaut = [];
  const consoleCalls = [];
  const windowListeners = [];
  const observers = [];
  const roomObjects = new Map();
  if (opt.roomObjects) {
    for (const [rid, objs] of Object.entries(opt.roomObjects)) {
      roomObjects.set(Number(rid), objs.slice());
    }
  }

  class MockHTMLInputElement {}
  Object.defineProperty(MockHTMLInputElement.prototype, 'value', {
    configurable: true,
    get() { return this._val || ''; },
    set(v) { this._val = String(v); }
  });

  const doc = {
    documentElement: null,
    body: null,
    listeners: [],
    addEventListener(type, fn, opt) { this.listeners.push({ type, fn, opt }); },
    removeEventListener(type, fn) { this.listeners = this.listeners.filter((l) => !(l.type === type && l.fn === fn)); },
    createElement(tag) {
      const el = luoMokkisolmu(tag, doc);
      if (String(tag).toLowerCase() === 'input') {
        delete el.value;
        Object.setPrototypeOf(el, MockHTMLInputElement.prototype);
      }
      if (String(tag).toLowerCase() === 'iframe') {
        el.contentWindow = { __kuplaPrTestiKehys: false, __kuplaPrTestiVersio: null };
        el.contentDocument = {
          open() {},
          write(html) { el._writtenHtml = (el._writtenHtml || '') + html; },
          close() {}
        };
      }
      return el;
    },
    getElementById(id) { return etsiEnsimmainen(doc.documentElement, '#' + id); },
    querySelector(sel) { return etsiEnsimmainen(doc.documentElement, sel); },
    querySelectorAll(sel) { const ulos = []; etsiKaikki(doc.documentElement, sel, ulos); return ulos; }
  };
  doc.documentElement = luoMokkisolmu('html', doc);
  doc.body = luoMokkisolmu('body', doc);
  doc.documentElement.appendChild(doc.body);

  const mockConn = { _cryptoState: {}, _intentionalClose: false, dispose() {} };
  const roomEngine = {
    activeRoomId: opt.roomId !== undefined ? opt.roomId : 49,
    _sessionDataManager: { userId: opt.userId !== undefined ? opt.userId : 282 },
    _roomSessionManager: {
      nested: { connection: mockConn },
      createSession(id) {
        createSessionKutsut.push(id);
        if (typeof opt.onCreateSession === 'function') opt.onCreateSession(id, roomEngine, roomObjects, doc);
      }
    },
    getRoomObjects(roomId, category) {
      if (category === 10) return roomObjects.get(Number(roomId)) || [];
      return [];
    },
    objectsInitialized() {},
    addFurnitureFloor() {},
    updateRoomObjectFloor() {},
    addFurnitureWall() {},
    updateRoomObjectWall() {},
    dispose() {}
  };

  const locationObj = {
    href: 'https://kupla.cc/' + (opt.pathname || '').replace(/^\//, '') + (opt.search || '') + (opt.hash || ''),
    pathname: opt.pathname || '/',
    search: opt.search || '',
    hash: opt.hash || '',
    reload() {}
  };

  const windowObj = {
    innerWidth: 390,
    innerHeight: 844,
    name: '',
    HTMLInputElement: MockHTMLInputElement,
    localStorage: {
      getItem(k) { return lsMap.has(k) ? lsMap.get(k) : null; },
      setItem(k, v) { lsMap.set(k, String(v)); },
      removeItem(k) { lsMap.delete(k); }
    },
    location: locationObj,
    matchMedia: () => ({ matches: false }),
    NitroDevTools: { roomEngine },
    huoneskriptit: {
      versio: '0.8.1',
      hae: async (polku) => {
        if (polku === 'huoneet/pr-testihuone.js') return PR_HUONE_KOODI;
        throw new Error('Tuntematon skripti: ' + polku);
      },
      pysayta() {}
    },
    addEventListener(type, fn, o) { windowListeners.push({ type, fn, o }); },
    removeEventListener(type, fn) {
      const i = windowListeners.findIndex((l) => l.type === type && l.fn === fn);
      if (i >= 0) windowListeners.splice(i, 1);
    }
  };
  windowObj.self = windowObj;
  windowObj.top = windowObj;
  windowObj.parent = windowObj;

  const fetchFn = async (url, init) => {
    fetchHaut.push({ url, init });
    if (opt.fetchHandler) return opt.fetchHandler(url, init);
    return { ok: true, status: 200, async json() { return []; }, async text() { return ''; } };
  };

  const timers = new Set();
  const ctx = vm.createContext({
    window: windowObj,
    document: doc,
    fetch: fetchFn,
    encodeURIComponent,
    URL, Set, Map, Array, Object, Number, String, Boolean, JSON, Math, Error, Promise, Date,
    Event: class Event { constructor(type) { this.type = type; } },
    AbortController: class AbortController { constructor() { this.signal = {}; } abort() {} },
    MutationObserver: class MutationObserver {
      constructor(cb) {
        this.cb = cb;
        this.disconnected = false;
        observers.push(this);
      }
      observe() {}
      disconnect() { this.disconnected = true; }
    },
    addEventListener: windowObj.addEventListener.bind(windowObj),
    removeEventListener: windowObj.removeEventListener.bind(windowObj),
    setInterval: () => { const id = Symbol(); timers.add(id); return id; },
    clearInterval: (id) => timers.delete(id),
    setTimeout: () => { const id = Symbol(); timers.add(id); return id; },
    clearTimeout: (id) => timers.delete(id),
    console: {
      log: (...a) => consoleCalls.push(a.join(' ')),
      warn: (...a) => consoleCalls.push(a.join(' ')),
      error: (...a) => consoleCalls.push(a.join(' '))
    }
  });

  function lahetaKomento(teksti, key = 'Enter', keyCode = 13) {
    const input = doc.createElement('input');
    input.className = 'nitro-chat-input-control';
    input.value = teksti;
    let prevented = false;
    let stopped = false;
    let inputTapahtuma = false;
    input.addEventListener('input', () => { inputTapahtuma = true; });
    const ev = {
      type: 'keydown',
      key,
      keyCode,
      isComposing: false,
      repeat: false,
      target: input,
      preventDefault() { prevented = true; },
      stopImmediatePropagation() { stopped = true; },
      stopPropagation() { stopped = true; }
    };
    for (const l of windowListeners.slice()) {
      if (l.type === 'keydown') l.fn(ev);
    }
    return { prevented, stopped, tyhjennetty: input.value === '', inputTapahtuma, arvo: input.value };
  }

  return {
    window: windowObj,
    document: doc,
    ctx,
    lsMap,
    roomEngine,
    roomObjects,
    createSessionKutsut,
    fetchHaut,
    consoleCalls,
    observers,
    lahetaKomento,
    ajaKomentoSkripti: () => vm.runInContext(PR_KOMENTO_KOODI, ctx),
    ajaHuonePr: (roomId = 295) => {
      const fn = vm.runInContext('(function(kupla){' + PR_HUONE_KOODI + '\n})', ctx);
      return fn({ roomId: () => roomId, moottori: '0.8.1' });
    },
    aja3d: (vainHuone) => {
      const fn = vm.runInContext('(function(vainHuone){' + NAPPI_3D_KOODI + '\n})', ctx);
      return fn(vainHuone);
    }
  };
}

const TESTIT = [
  {
    nimi: 'komento :pr ja variantit eivät lähde chattiin ja kenttä tyhjenee (myös mobiili)',
    aja: async () => {
      const env = luoYmparisto({ userId: 282, roomId: 49, localStorage: { 'kuplaPrTesti.avain': 'avain-1' } });
      env.ajaKomentoSkripti();
      for (const [k, key, kc] of [
        [':pr', 'Enter', 13],
        [':PR', 'NumpadEnter', 13],
        [':pr superbundle', 'Enter', 13],
        [':pr super bundle', 'Unidentified', 13],
        [':pr bundle', 'Enter', 13],
        ['  :PR   Super  Bundle  ', 'Enter', 13]
      ]) {
        const t = env.lahetaKomento(k, key, kc);
        assert.strictEqual(t.prevented, true, k + ' pitää estää oletus');
        assert.strictEqual(t.stopped, true, k + ' ei saa lähteä chattiin');
        assert.strictEqual(t.tyhjennetty, true, k + ' pitää tyhjentää kenttä');
        assert.strictEqual(t.inputTapahtuma, true, k + ' pitää lähettää input-tapahtuma');
      }
      // Tavallinen viesti ja tuntematon :pr-komento menevät läpi
      for (const k of ['hei', ':pr tuntematon', ':pr2']) {
        const t = env.lahetaKomento(k);
        assert.strictEqual(t.prevented, false, k + ' ei saa estää');
        assert.strictEqual(t.stopped, false, k + ' pitää päästää chattiin');
      }
    }
  },
  {
    nimi: 'käyttäjän 1 :pr toimii kuten käyttäjän 282',
    aja: async () => {
      const env = luoYmparisto({ userId: 1, roomId: 49, localStorage: { 'kuplaPrTesti.avain': 'avain-1' } });
      env.ajaKomentoSkripti();
      const t = env.lahetaKomento(':pr');
      assert.strictEqual(t.prevented, true);
    }
  },
  {
    nimi: 'ei-282 käyttäjän :pr ei kaappaa viestiä',
    aja: async () => {
      const env = luoYmparisto({ userId: 999, roomId: 49 });
      env.ajaKomentoSkripti();
      const t = env.lahetaKomento(':pr');
      assert.strictEqual(t.prevented, false);
      assert.strictEqual(t.stopped, false);
      assert.strictEqual(env.createSessionKutsut.length, 0);
    }
  },
  {
    nimi: ':pr avaa ja toinen :pr sulkee valikon toisessa huoneessa tallennetulla avaimella',
    aja: async () => {
      const env = luoYmparisto({
        userId: 282,
        roomId: 49,
        localStorage: { 'kuplaPrTesti.avain': 'tallennettu-avain' },
        fetchHandler: async (url) => {
          if (url.endsWith('/versiot.json')) {
            return { ok: true, status: 200, async json() { return [{ id: 'mobiilipaketti', nimi: 'Superbundle' }]; } };
          }
          return { ok: true, status: 200, async json() { return { avoimet: [], huomiot: [] }; } };
        }
      });
      env.ajaKomentoSkripti();
      env.lahetaKomento(':pr');
      await flush();
      assert.strictEqual(env.createSessionKutsut.length, 0, 'ei saa vaihtaa huonetta kun avain on jo tallessa');
      assert.strictEqual(env.window.__kuplaPrTesti.onkoPaneeliAuki(), true, 'valikon pitää aueta');
      assert.ok(env.document.getElementById('kupla-pr-testi-root'));

      env.lahetaKomento(':pr');
      await flush();
      assert.strictEqual(env.window.__kuplaPrTesti.onkoPaneeliAuki(), false, 'toisen :pr:n pitää sulkea valikko');
    }
  },
  {
    nimi: 'huoneen vaihto ei sulje komennolla avattua valikkoa eikä huoneessa 295 synny kahta valikkoa',
    aja: async () => {
      const env = luoYmparisto({
        userId: 282,
        roomId: 295,
        roomObjects: { 295: [luoAvainKaluste('prtesti:salainen-295')] },
        fetchHandler: async (url) => {
          if (url.endsWith('/versiot.json')) return { ok: true, status: 200, async json() { return []; } };
          return { ok: true, status: 200, async json() { return { avoimet: [], huomiot: [] }; } };
        }
      });
      const huonePura = env.ajaHuonePr(295);
      await flush();
      assert.strictEqual(env.lsMap.get('kuplaPrTesti.avain'), 'salainen-295', 'kp:n avain tallentuu localStorageen');
      assert.strictEqual(env.document.querySelectorAll('#kupla-pr-testi-root').length, 1);

      env.ajaKomentoSkripti();
      // Uusi huoneet/pr-testihuone.js ajo ei saa luoda toista valikkoa
      const toinenPura = env.ajaHuonePr(295);
      await flush();
      assert.strictEqual(env.document.querySelectorAll('#kupla-pr-testi-root').length, 1, 'vain yksi valikko huoneessa 295');

      // Komento ottaa hallinnan -> huoneesta lähteminen ei sulje valikkoa
      env.lahetaKomento(':pr'); // sulkee
      await flush();
      env.lahetaKomento(':pr'); // avaa komennolla
      await flush();
      assert.strictEqual(env.window.__kuplaPrTesti.onkoPaneeliAuki(), true);
      huonePura();
      toinenPura();
      assert.strictEqual(env.window.__kuplaPrTesti.onkoPaneeliAuki(), true, 'huoneen vaihto ei saa sulkea komennolla avattua valikkoa');
      assert.strictEqual(env.document.querySelectorAll('#kupla-pr-testi-root').length, 1);
    }
  },
  {
    nimi: 'linkkityön jälkiä ei ole koodissa',
    aja: async () => {
      for (const kielletty of [
        'pr-laite',
        'lunasta',
        'LUNASTA_URL',
        'sessionStorage',
        'LIITTAMATON_VIESTI',
        'KOODI_SS',
        'HASH_NIMI'
      ]) {
        assert.ok(!PR_KOMENTO_KOODI.includes(kielletty), 'pr-komento.user.js ei saa sisältää: ' + kielletty);
      }
    }
  },
  {
    nimi: 'ilman avainta :pr ilmoittaa hausta, hakee avaimen huoneesta 295, avaa valikon ja palaa aloitushuoneeseen; toisella kerralla huoneeseen ei mennä',
    aja: async () => {
      const avain = 'huone-avain-295-testi';
      const env = luoYmparisto({
        userId: 282,
        roomId: 49,
        onCreateSession(id, re, objs) {
          re.activeRoomId = id;
          if (id === 295) {
            objs.set(295, [luoAvainKaluste('prtesti:' + avain)]);
          }
        },
        fetchHandler: async (url) => {
          if (url.endsWith('/versiot.json')) {
            return { ok: true, status: 200, async json() { return [{ id: 'mobiilipaketti', nimi: 'Superbundle' }]; } };
          }
          return { ok: true, status: 200, async json() { return { avoimet: [], huomiot: [] }; } };
        }
      });
      env.ajaKomentoSkripti();
      env.lahetaKomento(':pr');
      await flush();

      assert.strictEqual(env.createSessionKutsut[0], 295, 'ilman avainta pitää mennä huoneeseen 295');
      assert.ok(
        keraaTeksti(env.document.body).includes('Haetaan valikko PR-huoneesta'),
        'pitää näyttää ilmoitus "Haetaan valikko PR-huoneesta"'
      );
      assert.strictEqual(env.window.__kuplaPrTesti.onkoPaneeliAuki(), false, 'valikko ei aukea ennen avaimen saapumista');

      // Avainkaluste saapuu huoneen 295 tapahtumana
      env.roomEngine.objectsInitialized(295);
      await flush();

      assert.strictEqual(env.lsMap.get('kuplaPrTesti.avain'), avain, 'avain tallentuu localStorageen');
      assert.strictEqual(env.window.__kuplaPrTesti.onkoPaneeliAuki(), true, 'valikon pitää aueta avaimen jälkeen');
      assert.deepStrictEqual(env.createSessionKutsut, [295, 49], 'pitää palata aloitushuoneeseen 49');
      assert.strictEqual(env.observers.every((o) => o.disconnected), true, 'MutationObserver pitää katkaista');
      assert.ok(!keraaTeksti(env.document.body).includes(avain), 'avain ei saa näkyä ruudulla');
      assert.ok(!env.consoleCalls.join('\n').includes(avain), 'avain ei saa näkyä konsolissa');

      // Suljetaan ja avataan uudestaan: huoneeseen 295 ei enää mennä
      env.lahetaKomento(':pr');
      await flush();
      assert.strictEqual(env.window.__kuplaPrTesti.onkoPaneeliAuki(), false);
      env.lahetaKomento(':pr');
      await flush();
      assert.strictEqual(env.window.__kuplaPrTesti.onkoPaneeliAuki(), true);
      assert.deepStrictEqual(env.createSessionKutsut, [295, 49], 'toisella kerralla huoneeseen 295 ei saa mennä');
    }
  },
  {
    nimi: 'ilman avainta :pr ei palaa mihinkään jos pelaaja ei ollut huoneessa',
    aja: async () => {
      const avain = 'huone-avain-ei-paluuta';
      const env = luoYmparisto({
        userId: 282,
        roomId: 0,
        onCreateSession(id, re, objs) {
          re.activeRoomId = id;
          if (id === 295) objs.set(295, [luoAvainKaluste('prtesti:' + avain)]);
        },
        fetchHandler: async (url) => {
          if (url.endsWith('/versiot.json')) return { ok: true, status: 200, async json() { return []; } };
          return { ok: true, status: 200, async json() { return { avoimet: [], huomiot: [] }; } };
        }
      });
      env.ajaKomentoSkripti();
      env.lahetaKomento(':pr');
      await flush();
      env.roomEngine.objectsInitialized(295);
      await flush();
      assert.deepStrictEqual(env.createSessionKutsut, [295], 'ei saa yrittää palata huoneeseen 0');
      assert.strictEqual(env.window.__kuplaPrTesti.onkoPaneeliAuki(), true);
      assert.ok(!keraaTeksti(env.document.body).includes(avain), 'avain ei saa näkyä ruudulla');
    }
  },
  {
    nimi: 'ilman avainta :pr superbundle hakee avaimen huoneesta 295, avaa mobiilipaketin ja palaa aloitushuoneeseen',
    aja: async () => {
      const avain = 'huone-avain-bundle';
      let indexHaut = 0;
      const env = luoYmparisto({
        userId: 282,
        roomId: 77,
        onCreateSession(id, re, objs) {
          re.activeRoomId = id;
          if (id === 295) objs.set(295, [luoAvainKaluste('prtesti:' + avain)]);
        },
        fetchHandler: async (url) => {
          if (url.endsWith('/versiot.json')) {
            return { ok: true, status: 200, async json() { return [{ id: 'mobiilipaketti', nimi: 'Superbundle' }]; } };
          }
          if (url.endsWith('/mobiilipaketti/index.html')) {
            indexHaut += 1;
            return { ok: true, status: 200, async text() { return '<!doctype html><html><body>bundle</body></html>'; } };
          }
          return { ok: true, status: 200, async json() { return { avoimet: [], huomiot: [] }; } };
        }
      });
      env.ajaKomentoSkripti();
      env.lahetaKomento(':pr superbundle');
      await flush();
      assert.deepStrictEqual(env.createSessionKutsut, [295]);
      env.roomEngine.objectsInitialized(295);
      await flush();
      assert.strictEqual(indexHaut, 1, 'mobiilipaketti pitää avata');
      assert.strictEqual(env.window.__kuplaPrTesti.onkoVersioAuki(), true);
      assert.strictEqual(env.window.__kuplaPrTesti.avattuVersioId(), 'mobiilipaketti');
      assert.deepStrictEqual(env.createSessionKutsut, [295, 77], 'pitää palata aloitushuoneeseen 77');
      assert.ok(!keraaTeksti(env.document.body).includes(avain), 'avain ei saa näkyä ruudulla');
      assert.ok(!env.consoleCalls.join('\n').includes(avain), 'avain ei saa näkyä konsolissa');
    }
  },
  {
    nimi: 'huoneen 295 estodialogit (salasana, ovikello, täynnä) ilmoitetaan, tarkkailu pysähtyy eikä paluuta tehdä',
    aja: async () => {
      for (const [dialogiTeksti, odotettuViesti] of [
        ['Huone vaatii salasanan', 'PR-huone vaatii salasanan.'],
        ['Soita ovikelloa päästäksesi sisään', 'PR-huoneeseen tarvitaan ovikello.'],
        ['Huone on täynnä', 'PR-huone on täynnä.']
      ]) {
        const env = luoYmparisto({
          userId: 282,
          roomId: 49,
          fetchHandler: async () => ({ ok: true, status: 200, async json() { return []; } })
        });
        env.ajaKomentoSkripti();
        env.lahetaKomento(':pr');
        await flush();
        assert.deepStrictEqual(env.createSessionKutsut, [295]);
        assert.strictEqual(env.observers.length, 1, 'MutationObserver pitää käynnistää');

        const dialogi = env.document.createElement('div');
        dialogi.textContent = dialogiTeksti;
        env.observers[0].cb([{ addedNodes: [dialogi] }]);
        await flush();

        assert.strictEqual(env.observers[0].disconnected, true, 'observer pitää katkaista estodialogin jälkeen');
        assert.ok(keraaTeksti(env.document.body).includes(odotettuViesti), 'pitää näyttää ilmoitus: ' + odotettuViesti);
        assert.deepStrictEqual(env.createSessionKutsut, [295], 'estodialogin jälkeen ei saa palata');
        assert.strictEqual(env.window.__kuplaPrTesti.onkoPaneeliAuki(), false);
      }
    }
  },
  {
    nimi: 'suora avaus :pr superbundle huoneessa 295 ja kaksi kutsua avaa vain kerran',
    aja: async () => {
      let indexHaut = 0;
      const env = luoYmparisto({
        userId: 282,
        roomId: 295,
        roomObjects: { 295: [luoAvainKaluste('prtesti:suora-avain')] },
        fetchHandler: async (url) => {
          if (url.endsWith('/versiot.json')) {
            return { ok: true, status: 200, async json() { return [{ id: 'mobiilipaketti', nimi: 'Superbundle' }]; } };
          }
          if (url.endsWith('/mobiilipaketti/index.html')) {
            indexHaut += 1;
            return { ok: true, status: 200, async text() { return '<!doctype html><html><body>bundle</body></html>'; } };
          }
          return { ok: true, status: 200, async json() { return { avoimet: [], huomiot: [] }; } };
        }
      });
      env.ajaKomentoSkripti();
      env.lahetaKomento(':pr superbundle');
      env.lahetaKomento(':pr bundle');
      await flush();
      assert.strictEqual(indexHaut, 1, 'version saa avata vain kerran');
      assert.strictEqual(env.window.__kuplaPrTesti.onkoVersioAuki(), true);
      assert.strictEqual(env.window.__kuplaPrTesti.avattuVersioId(), 'mobiilipaketti');
      assert.ok(env.document.getElementById('kupla-pr-testi-kehys'), 'iframe pitää olla luotu');

      env.lahetaKomento(':pr superbundle');
      await flush();
      assert.strictEqual(indexHaut, 1, 'kolmas kutsu ei saa avata uudelleen');
      assert.ok(keraaTeksti(env.document.body).includes('jo auki'), 'pitää ilmoittaa että versio on jo auki');
    }
  },
  {
    nimi: 'avainta ei lueta muusta huoneesta kuin 295 ja 404 poistaa tallennetun avaimen',
    aja: async () => {
      const salaisuus = 'sala-avain-ei-saa-vuotaa';
      const env = luoYmparisto({
        userId: 282,
        roomId: 49,
        roomObjects: { 49: [luoAvainKaluste('prtesti:' + salaisuus)] },
        localStorage: { 'kuplaPrTesti.avain': salaisuus },
        fetchHandler: async () => ({ ok: false, status: 404, async json() { return []; }, async text() { return ''; } })
      });
      env.ajaKomentoSkripti();
      // 404 -> vanha avain poistetaan
      env.lahetaKomento(':pr');
      await flush();
      assert.strictEqual(env.lsMap.has('kuplaPrTesti.avain'), false, '404 pitää poistaa tallennettu avain');
      assert.strictEqual(env.window.__kuplaPrTesti.onkoAvain(), false, 'huoneen 49 esineestä ei saa lukea avainta');
      assert.ok(!keraaTeksti(env.document.body).includes(salaisuus), 'avain ei saa näkyä ruudulla');
      assert.ok(!env.consoleCalls.join('\n').includes(salaisuus), 'avain ei saa näkyä konsolissa');
    }
  },
  {
    nimi: '3D-nappi on kp:llä oletuksena piilossa, :3d näyttää ja piilottaa (ja sulkee näkymän)',
    aja: async () => {
      const env = luoYmparisto({ userId: 282, roomId: 49 });
      env.aja3d(undefined);
      const rivi = env.document.querySelector('[data-kupla3d]') || env.document.body.children.find((c) => c.getAttribute('data-kupla3d') === 'napit');
      assert.ok(rivi, '3D-napin rivi pitää olla olemassa');
      assert.strictEqual(env.window.kupla3d.nakyy(), false, 'oletuksena piilossa');
      assert.strictEqual(rivi.style.display, 'none', 'CSS display none oletuksena');

      // :3d näyttää napin ja tallentaa valinnan
      const t1 = env.lahetaKomento(':3d');
      assert.strictEqual(t1.prevented, true);
      assert.strictEqual(t1.stopped, true);
      assert.strictEqual(t1.tyhjennetty, true);
      assert.strictEqual(env.window.kupla3d.nakyy(), true);
      assert.strictEqual(rivi.style.display, 'flex');
      assert.strictEqual(env.lsMap.get('kupla3d.nayta'), '1');

      // Simuloidaan auki oleva 3D-näkymä
      let suljettu = 0;
      env.window.kupla3d.nakyma = { ohjaus: { elementti: { isConnected: true } }, cam: { silmat: false }, sulje() { suljettu += 1; env.window.kupla3d.nakyma = null; } };

      // Toinen :3d piilottaa napin ja sulkee 3D-näkymän
      env.lahetaKomento(':3D');
      assert.strictEqual(env.window.kupla3d.nakyy(), false);
      assert.strictEqual(rivi.style.display, 'none');
      assert.strictEqual(suljettu, 1, 'auki oleva 3D-näkymä pitää sulkea');
      assert.strictEqual(env.lsMap.get('kupla3d.nayta'), '0');
    }
  },
  {
    nimi: 'muilla pelaajilla huoneen 3D-nappi näkyy ennallaan, kp:llä se väistää',
    aja: async () => {
      // Muiden pelaajien huone 698 ilman window.kupla3d:tä
      const muiden = luoYmparisto({ userId: 500, roomId: 698 });
      muiden.aja3d(698);
      const muidenRivi = muiden.document.body.children.find((c) => c.getAttribute('data-kupla3d') === 'napit');
      assert.strictEqual(muiden.window.kupla3dHuone.nakyy(), true);
      assert.strictEqual(muidenRivi.style.display, 'flex', 'muilla pelaajilla huoneen 3D-nappi näkyy');

      // kp:llä oma kupla3d on piilossa -> huoneen nappi väistää myös
      const kp = luoYmparisto({ userId: 282, roomId: 698 });
      kp.aja3d(undefined);
      kp.aja3d(698);
      const rivit = kp.document.body.children.filter((c) => c.getAttribute('data-kupla3d') === 'napit');
      assert.strictEqual(rivit.length, 2);
      assert.strictEqual(rivit[0].style.display, 'none', 'kp:n oma nappi piilossa');
      assert.strictEqual(rivit[1].style.display, 'none', 'huoneen nappi piilossa kp:llä kun oma on piilossa');
    }
  },
  {
    nimi: 'uusissa ja muutetuissa skripteissä ei ole ajatusviivoja',
    aja: async () => {
      for (const [nimi, koodi] of [
        ['kayttajat/kp/pr-komento.user.js', PR_KOMENTO_KOODI],
        ['kayttajat/kp/3d-nappi.user.js', NAPPI_3D_KOODI]
      ]) {
        assert.ok(!koodi.includes('\u2014') && !koodi.includes('\u2013'), nimi + ': ei saa sisältää ajatusviivaa');
      }
    }
  }
];

(async () => {
  let epaonnistui = 0;
  for (const t of TESTIT) {
    try {
      await t.aja();
      console.log('PASS ' + t.nimi);
    } catch (err) {
      epaonnistui += 1;
      console.error('FAIL ' + t.nimi + ': ' + (err && err.stack ? err.stack : err));
    }
  }
  console.log(epaonnistui ? (epaonnistui + ' testiä kaatui') : ('Kaikki ' + TESTIT.length + ' testiä läpi'));
  process.exitCode = epaonnistui ? 1 : 0;
})();
