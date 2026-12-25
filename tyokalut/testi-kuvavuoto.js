'use strict';
// tyokalut/testi-kuvavuoto.js — ajaa huoneskriptin jäljitellyssä pelissä ja kertoo, kertyykö kankaita muistiin.
// Käyttö: node tyokalut/testi-kuvavuoto.js [skripti.js ...]          työpuun tiedostot (oletus huoneet/1161-tv.js)
//         node tyokalut/testi-kuvavuoto.js --commit <sha> <polku...>  commitin sisältö (pre-push)
//         node tyokalut/testi-kuvavuoto.js --itsetesti                koe kahteen suuntaan: vanha vuotava punainen, korjattu vihreä
// MILLOIN: aina kun huoneskripti muuttuu; .githooks/pre-push ajaa tämän ennen työntöä main-haaraan.
//
// Miksi: 25.12.2026 1161-tv.js (674c233) piti muistissa 36 420 kangasta 2,9 tunnin jälkeen. Peli tekee hahmon kuvaoliot (uid) uudelleen aina, kun
// toiminto vaihtuu, ja välimuistin avaimessa oli uid. Lyhyt mittaus ei näytä tätä, joten ehto on KASVU eikä kiinteä yläraja.
// Jäljitelmässä kaikki toistuu JAKSO-askeleen välein (asennot, suunnat, paikat, asut), mutta kuvaolioiden numerot ja vaihtuvien hahmojen tunnukset
// eivät toistu koskaan. Terve välimuisti on siis täynnä ensimmäisten jaksojen jälkeen, ja elossa olevien kankaiden määrä on jakson samassa
// kohdassa aina sama. Osa hahmoista pysyy huoneessa koko ajan (niiden kertymä), osa vaihtuu (lähteneistä jäävät).
// Punainen: elossa olevia on 2N jakson jälkeen enemmän kuin N jakson jälkeen. N = JAKSOJA (ympäristömuuttuja KIERROKSIA).
// Rajaus: lasketaan vain kankaat (document.createElement('canvas'), OffscreenCanvas, renderöijän generateCanvas ja extract.canvas),
// ja vain ne koodipolut, joihin jäljitelmä vie. Skripti, jota jäljitelmä ei saa käyntiin, tulostetaan nimeltä "EI MITATTU".
const fs = require('fs'), path = require('path'), vm = require('vm'), v8 = require('v8'), cp = require('child_process');
v8.setFlagsFromString('--expose-gc');
const gc = vm.runInNewContext('gc');

const JAKSO = 160;                                    // askelta: kaikkien jäljitelmän jaksojen pienin yhteinen monikerta
const JAKSOJA = Number(process.env.KIERROKSIA) || 3;  // N; mittauskohdat N ja 2N jaksoa (näytekoko, ei yläraja millekään)
const PAKOLLISET = ['huoneet/1161-tv.js'];            // nämä on pystyttävä mittaamaan: muuten jäljitelmä on jäänyt jälkeen, ja se on punainen

// ---- jäljitelty selain ja peli ----
function peli(huone) {
  const viitteet = [];
  let askel = 0, kello = 0, uid = 0;
  const virheet = [], varoitukset = [];
  let kutsuja = 0;

  const liuku = () => ({ addColorStop() {} });
  const konteksti = (kangas) => new Proxy({ canvas: kangas }, {
    get(t, nimi) {
      if (nimi in t) return t[nimi];
      // Ison kuvan (kameran tausta ja syvyys) tavut 100, hahmokuvien 255 (peittävä).
      if (nimi === 'getImageData') return (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(kangas.width >= 640 ? 100 : 255) });
      if (nimi === 'createImageData') return (w, h) => new ImageData(w.width || w, w.height || h);
      if (nimi === 'createLinearGradient' || nimi === 'createRadialGradient' || nimi === 'createPattern' || nimi === 'createConicGradient') return liuku;
      if (nimi === 'measureText') return () => ({ width: 10 });
      return () => {};
    },
    set(t, nimi, arvo) { t[nimi] = arvo; return true; },
  });

  class Elementti {
    constructor(tag) { this.tagName = String(tag).toUpperCase(); this.style = { setProperty() {} }; this.children = []; this.parentNode = null; this.dataset = {}; this.textContent = ''; this.offsetWidth = 100; this.offsetHeight = 20; this.classList = { add() {}, remove() {}, toggle() {}, contains() { return false; } }; }
    get isConnected() { return true; }
    append(...e) { for (const q of e) if (q instanceof Elementti) { q.remove(); q.parentNode = this; this.children.push(q); } }
    appendChild(e) { this.append(e); return e; }
    prepend(...e) { this.append(...e); }
    before(...e) { if (this.parentNode) this.parentNode.append(...e); }
    remove() { const p = this.parentNode; if (!p) return; p.children.splice(p.children.indexOf(this), 1); this.parentNode = null; }
    replaceChildren(...e) { for (const q of [...this.children]) q.remove(); this.append(...e); }
    setAttribute() {}
    removeAttribute() {}
    addEventListener() {}
    removeEventListener() {}
    getBoundingClientRect() { return { left: 0, top: 0, width: 1600, height: 900, right: 1600, bottom: 900 }; }
    querySelector() { return null; }
    querySelectorAll() { return []; }
  }
  class Kangas extends Elementti {
    constructor(w, h) { super('canvas'); this.width = w === undefined ? 300 : w; this.height = h === undefined ? 150 : h; this.ctx = null; }
    getContext() { return this.ctx || (this.ctx = konteksti(this)); }
    toDataURL() { return 'data:,'; }
    toBlob(f) { if (f) f(null); }
  }
  const uusiKangas = (w, h) => { const c = new Kangas(w, h); viitteet.push(new WeakRef(c)); return c; };
  class OffscreenCanvas extends Kangas { constructor(w, h) { super(w, h); viitteet.push(new WeakRef(this)); } }
  class ImageData { constructor(w, h) { this.width = w; this.height = h; this.data = new Uint8ClampedArray(w * h * 4); } }
  const ladattavat = [];
  class Image extends Elementti {
    constructor() { super('img'); this.naturalWidth = 0; this.naturalHeight = 0; this.width = 0; this.height = 0; this.complete = false; this._src = ''; }
    get src() { return this._src; }
    set src(v) { this._src = v; if (v) ladattavat.push(this); }
  }

  const body = new Elementti('body'), juuri = new Elementti('html');
  const pelikangas = new Kangas(1600, 900); pelikangas.onmousedown = () => {};
  const document = {
    body, documentElement: juuri, head: new Elementti('head'), hidden: false, visibilityState: 'visible',
    createElement: (tag) => (String(tag).toLowerCase() === 'canvas' ? uusiKangas() : new Elementti(tag)),
    createElementNS: (ns, tag) => new Elementti(tag),
    querySelector: (s) => (/canvas/.test(s) ? pelikangas : null),
    querySelectorAll: (s) => (/canvas/.test(s) ? [pelikangas] : []),
    getElementById: () => null, styleSheets: [],
    addEventListener() {}, removeEventListener() {},
  };

  // ---- hahmot ----
  // Tekstuurit ovat pelin omaa kuva-aineistoa: sama asu, toiminto, suunta ja ruutu antavat aina saman tekstuurin.
  const tekstuurit = new Map();
  class Tekstuuri { constructor() { this.uid = ++uid; } }
  Tekstuuri.EMPTY = new Tekstuuri();
  const tekstuuri = (avain) => { let t = tekstuurit.get(avain); if (!t) tekstuurit.set(avain, t = new Tekstuuri()); return t; };
  class Toiminto { constructor(actionType, actionParameter, startFrame) { this.actionType = actionType; this.actionParameter = actionParameter; this.startFrame = startFrame; } }
  const hahmokuva = (asu) => {
    const o = {
      _actions: [], _actionsSorted: true, _frameCounter: 0, _directionOffset: 0, _mainDirection: 2, _headDirection: 2, _scale: 'h', _avatarSpriteData: null,
      _mainAction: { definition: { geometryType: 'vertical' } }, _structure: { getCanvas: () => ({ width: 90, height: 130 }) },
      kuvaoliot: new Map(),   // peli tekee kuvaoliot uudelleen, kun toiminto vaihtuu
      isPlaceholder: () => false,
      initActionAppends() { this._actions = []; this.kuvaoliot = new Map(); },
      appendAction(t, p) { this._actions.push(new Toiminto(t, p, 0)); },
      endActionAppends() { this.kuvaoliot = new Map(); },
      setDirection(osa, s) { const d = ((s % 8) + 8) % 8; if (osa === 'full') this._mainDirection = d; this._headDirection = d; },
      resetAnimationFrameCounter() { this._frameCounter = 0; },
      updateAnimationByFrames(n) { this._frameCounter += n; },
      collectBodyPartImages() {
        const avain = [this._actions.map((a) => a.actionType + (a.actionParameter || '')).join(), this._mainDirection, this._headDirection, this._frameCounter % 4].join('|');
        let q = this.kuvaoliot.get(avain);
        if (!q) {
          q = ['torso', 'head'].map((osa) => ({ regPoint: { x: 0, y: 0 }, uid: ++uid, image: { children: [{ texture: tekstuuri(asu + '|' + osa + '|' + avain), x: 0, y: 0, scale: { x: 1 }, tint: 0xffffff }] } }));
          this.kuvaoliot.set(avain, q);
        }
        return q;
      },
      getFrameKey(pohja, osat) { return pohja.width + 'x' + pohja.height + '|' + osat.map((p) => p.uid).join('|'); },
      getCanvasOffsets: () => [0, 0],
      processAsTexture() { return { width: 90, height: 130 }; },
      dispose() { this.kuvaoliot = new Map(); },
    };
    return o;
  };
  const DATA = { createAvatarImage: (figure) => hahmokuva(figure), getValidDirection: (s, d) => ((d % 360) + 360) % 360 };

  // Paikat 0-4 pysyvät (lavalla kulkeva, kaksi istujaa, kaksi kävelijää), paikkojen 5-7 hahmo vaihtuu uuteen 40 askeleen välein.
  const PAIKAT = [
    { lava: true }, { x: 13, y: 8, istuu: true }, { x: 8, y: 11, istuu: true, kyltti: true }, { x: 13, y: 10, kavelee: true }, { x: 8, y: 7, kavelee: true },
    { x: 14, y: 12, istuu: true, vaihtuu: true, kyltti: true }, { x: 7, y: 9, vaihtuu: true }, { x: 14, y: 7, kavelee: true, vaihtuu: true },
  ];
  let hahmot = [];
  const uusiHahmo = (i) => {
    const P = PAIKAT[i], id = P.vaihtuu ? 1000 + (++uid) : i + 1, asu = 'asu-' + id;
    const a = { _actions: [], _mainDirection: 2, _headDirection: 2, _frameCounter: 0, isPlaceholder: () => false };
    const vis = { _figure: asu, _gender: 'M', _posture: 'std', _postureOffset: 0, _data: DATA, _avatarImage: a };
    const h = { id, i, sign: 0, L: { x: 0, y: 0, z: 0 }, suunta: 90, vis, a, toiminto: '' };
    h.olio = { id, type: 'avatar', visualization: vis, getLocation: () => h.L, getDirection: () => ({ x: h.suunta }), model: { getValue: (k) => (k === 'figure_sign' ? h.sign : 0) } };
    return h;
  };
  const paivitaHahmot = () => {
    PAIKAT.forEach((P, i) => {
      if (!hahmot[i] || (P.vaihtuu && (askel + i * 7) % 40 === 0)) hahmot[i] = uusiHahmo(i);
      const h = hahmot[i], a = h.a, j = askel % JAKSO;
      if (P.lava) h.L = { x: 10, y: 6 + Math.floor((askel % 80) / 10), z: 0.8 };
      else h.L = { x: P.x, y: P.y + (P.kavelee ? Math.floor((j % 40) / 10) * 0.25 : 0), z: 0 };
      const kylttiNyt = P.kyltti && j >= 40 && j < 120;
      h.sign = kylttiNyt ? 5 : 0;
      const asento = P.lava || P.kavelee ? 'mv' : P.istuu ? 'sit' : 'std';
      const ele = ['', 'blink', 'talk', 'wave'][Math.floor((askel + i * 3) / 5) % 4];
      const nimi = asento + '|' + ele + '|' + kylttiNyt;
      if (h.toiminto !== nimi) {   // toiminto vaihtui: pelillä on uusi toimintotaulukko
        h.toiminto = nimi;
        a._actions = [new Toiminto(asento, '', 0), ...(ele ? [new Toiminto(ele, '', 0)] : []), ...(kylttiNyt ? [new Toiminto('sign', '5', 0)] : [])];
      }
      h.vis._posture = asento;
      a._mainDirection = a._headDirection = (Math.floor(j / 20) + (P.kyltti ? 0 : i)) % 8;
      h.suunta = a._mainDirection * 45;
      a._frameCounter = askel;
    });
  };

  // ---- huone ----
  const tuuletinVis = () => {
    class Vis {
      constructor() { this.sprites = []; this._data = DATA; this.asset = null; }
      initialize(d) { this._data = d; return true; }
      update() {}
      updateSprites() { const r = this._animationData && this._animationData.getFrame(0); this.sprites = [{ visible: true, texture: tekstuuri('tuuletin|' + r), alpha: 255, relativeDepth: 0, offsetX: -10, offsetY: -20, name: 'a' }]; }
    }
    const v = new Vis();
    v._animationData = { getFrame: () => askel % 4 };
    Object.defineProperty(v, 'sprites', { get: () => [{ visible: true, name: 'r' + (askel % 4), offsetX: -10, offsetY: -20, alpha: 255 }], set() {}, configurable: true });
    class Kopio extends Vis {
      constructor() { super(); Object.defineProperty(this, 'sprites', { value: [], writable: true }); }
    }
    Object.defineProperty(v, 'constructor', { value: Kopio });
    return v;
  };
  const esine = (id, type, L, vis) => ({ id, type, getLocation: () => L, getDirection: () => ({ x: 0 }), visualization: vis, model: { getValue: () => 0 } });
  const esineet = [esine(501, 'cine_screen', { x: 3, y: 9, z: 0 }, null), esine(502, 'runway_fan', { x: 12, y: 13, z: 0 }, tuuletinVis())];
  const renderoija = { texture: { generateCanvas: (t) => uusiKangas(t.width || 90, t.height || 130) }, extract: { canvas: () => uusiKangas(20, 20) } };
  const lattia = { tag: 'plane.floor@1', texture: { source: { _events: { update: { context: { _renderer: renderoija } } } } } };
  const ruutu = { width: 1600, height: 900, scale: 1, _display: { x: 0, y: 0, children: [lattia] }, get _renderTimestamp() { return kello; } };
  const roomEngine = {
    activeRoomId: huone, _activeRoomActiveCanvas: 1,
    getRoomInstanceRenderingCanvas: () => ruutu,
    getRoomInstanceGeometry: () => ({ scale: 64, getScreenPoint: (L) => ({ x: (L.x - L.y) * 32, y: (L.x + L.y) * 16 - L.z * 32 - 200 }) }),
    getRoomObjects: (r, luokka) => (luokka === 100 ? hahmot.map((h) => h.olio) : luokka === 10 ? esineet : []),
    getRoomObject: (r, id, luokka) => (luokka === 10 ? esineet.find((q) => q.id === id) : (hahmot.find((h) => h.id === id) || {}).olio) || null,
    _roomSessionManager: { getSession: () => ({ userDataManager: { getUserDataByIndex: (id) => ({ name: 'hahmo' + id }) } }) },
  };

  // ---- näytös ja valot (1161:n muiden skriptien rajapinnat) ----
  const asuNro = () => Math.floor(askel / 80) % 2;
  const viestit = new Set();
  const naytos = {
    viestit, viesti: null, kello: () => 0, pois() {},
    lavalla: () => [1],
    asu: () => ({ id: 1, asu: 'n' + asuNro(), otsikko: 'asu', alku: asuNro() * 100000, t: (askel % 80) * 100, jana: { kesto: 8000, verho: [] } }),
    kohta: (jana, t) => ({ x: 10, y: 6 + Math.floor(t / 1000), suunta: 2 }),
    seuraava: () => ({ figure: 'seuraava' + asuNro(), sukupuoli: 'M', otsikko: 'seuraava' }),
    sijat: () => [1, 2, 3].map((sija) => ({ sija, asu: sija < 3 ? { nimi: 'asu' + sija, ka: 4 } : null })),
    osoite: () => null,
  };
  const valot = {
    paalla: () => true, pois() {}, piirrot: 1, lava: 0, tummuus: 0.5, lavaTyhja: 1, lavaHimmennys: 0, lavaVarjo: 0.2, kupoli: 1, pehmeys: 16, savyPehmeys: 16,
    spottiKiila: 0.5, spottiEtu: 0.5, spottiVoima: 0.5, spottiSade: 1, spottiVari: '255,255,255', spottiHohto: 0.5, spottiHohde: 0.5, spottiKiilto: 0.5, keilaVoima: 0.5, lahteet: [{ x: 10, y: 9, z: 0, v: { ymparys: 0, keila: 0, savyt: [] } }],
    muodot: {
      LIUKUMA: [], AUKKO: [], HOHTO: [], KIEKKO: [], HOHDON_SADE: 1.5, KIILTO: { leveys: 1, korkeus: 1, alas: 0 }, LAVAN_PINTA: 0.8, ETUKIILA: { korkeus: 1, leveys: 1 }, KIILAN_LOPPU: 64, LINSSI: { z: 3 },
      liuku, sateile: () => [], pehmea: (x) => x, haeKiila: () => pelikangas,
      heittimet: (L) => [{ x: L.x + 1, y: L.y + 3, z: 3, etu: false, paino: 1 }, { x: L.x, y: L.y + 2, z: 3, etu: true, paino: 1 }],
      // Kohdevalo lavan mallilla ja vaihtuvilla hahmoilla: kiekkokuvat syntyvät ja niiden pitää poistua.
      spotit: { get: (id) => (id === 1 || id >= 1000 ? { a: 1 } : undefined) },
    },
  };

  // ---- ajastimet ----
  const rafit = new Map(), kertaiset = new Map(), toistuvat = new Map(), tarkkailijat = new Set();
  let tunnus = 0;
  const lisaa = (m) => (f, ...args) => { m.set(++tunnus, typeof f === 'function' ? () => f(...args) : () => {}); return tunnus; };
  class ResizeObserver { constructor(f) { this.f = f; } observe() { tarkkailijat.add(this); } unobserve() {} disconnect() { tarkkailijat.delete(this); } }
  class MutationObserver { observe() {} disconnect() {} takeRecords() { return []; } }
  const muisti = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
  const ikkuna = {
    document, Image, ImageData, OffscreenCanvas, HTMLCanvasElement: Kangas, HTMLElement: Elementti, ResizeObserver, MutationObserver,
    requestAnimationFrame: lisaa(rafit), cancelAnimationFrame: (i) => rafit.delete(i),
    setTimeout: lisaa(kertaiset), clearTimeout: (i) => kertaiset.delete(i), setInterval: lisaa(toistuvat), clearInterval: (i) => toistuvat.delete(i),
    queueMicrotask: (f) => lisaa(kertaiset)(f),
    performance: { now: () => kello },
    console: { log() {}, info() {}, debug() {}, warn: (...a) => varoitukset.push(a.join(' ')), error: (...a) => virheet.push(a.join(' ')) },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
    URL, URLSearchParams, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }),
    innerWidth: 1600, innerHeight: 900, devicePixelRatio: 1,
    location: { href: 'https://peli.invalid/', hostname: 'peli.invalid', search: '' }, navigator: { userAgent: 'testi', maxTouchPoints: 0 },
    localStorage: muisti(), sessionStorage: muisti(),
    fetch: () => new Promise(() => {}),
    NitroDevTools: { roomEngine }, kupla: { roomId: () => huone },
    naytos1161: naytos, valot1161: valot,
  };
  ikkuna.window = ikkuna.self = ikkuna.globalThis = ikkuna;

  const aja = (f) => { kutsuja++; try { f(); } catch (x) { virheet.push(String((x && x.stack) || x)); } };
  const askella = () => {
    askel++; kello += 100;
    paivitaHahmot();
    for (const im of ladattavat.splice(0)) { im.naturalWidth = im.width = 640; im.naturalHeight = im.height = 420; im.complete = true; if (im.onload) aja(() => im.onload()); }
    if (askel % 20 === 0) {
      const d = { nyt: { asu: 'n' + asuNro() }, sija: 1 + (askel % 3), ka: 3.5, n: 4, jaettu: false, kierros: { n: 2, summa: 7 }, uusin: { n: askel, arvo: 1 + ((askel / 20) % 5) } };
      naytos.viesti = d;
      for (const f of viestit) aja(() => f(d));
    }
    for (const [i, f] of [...kertaiset]) { kertaiset.delete(i); aja(f); }
    for (const f of [...toistuvat.values()]) aja(f);
    for (const [i, f] of [...rafit]) { rafit.delete(i); aja(f); }
    for (const t of tarkkailijat) aja(() => t.f([], t));
  };
  paivitaHahmot();
  return {
    ikkuna, askella, virheet, varoitukset,
    kutsuja: () => kutsuja,
    luotu: () => viitteet.length,
    elossa: async () => {
      for (let i = 0; i < 2; i++) { await new Promise(setImmediate); gc(); }
      return viitteet.reduce((n, r) => n + (r.deref() ? 1 : 0), 0);
    },
  };
}

// ---- yksi skripti ----
async function mittaa(nimi, koodi) {
  const huone = Number((/const HUONE\s*=\s*(\d+)/.exec(koodi) || /^(\d+)/.exec(path.basename(nimi)) || [0, 1161])[1]);
  const p = peli(huone);
  const ei = (syy) => ({ nimi, tila: 'EI MITATTU', syy });
  try {
    new vm.Script('(function () {\n' + koodi + '\n})()', { filename: nimi }).runInContext(vm.createContext(p.ikkuna));
  } catch (x) {
    return ei('ei käynnisty jäljitelmässä: ' + String((x && x.message) || x));
  }
  const N = JAKSOJA * JAKSO;
  const tulos = [];
  for (let kohta = 1; kohta <= 2; kohta++) {
    for (let i = 0; i < N && !p.virheet.length; i++) p.askella();
    if (p.virheet.length) return ei('virhe ajossa: ' + p.virheet[0].split('\n')[0]);
    tulos.push(await p.elossa());
  }
  if (!p.kutsuja()) return ei('skripti ei jäänyt ajoon (ei yhtään ajastinta tai piirtovuoroa)' + (p.varoitukset.length ? ': ' + p.varoitukset[0] : ''));
  if (!p.luotu()) return ei('ei luonut yhtään kangasta jäljitelmässä' + (p.varoitukset.length ? ': ' + p.varoitukset[0] : ''));
  const [a, b] = tulos;
  return { nimi, tila: b > a ? 'PUNAINEN' : 'VIHREÄ', a, b, luotu: p.luotu() };
}

const rivi = (t) => t.tila === 'EI MITATTU'
  ? 'EI MITATTU ' + t.nimi + ': ' + t.syy
  : t.tila + ' ' + t.nimi + ': elossa ' + t.a + ' kangasta (' + JAKSOJA * JAKSO + ' askelta) -> ' + t.b + ' (' + 2 * JAKSOJA * JAKSO + ' askelta), luotu ' + t.luotu;

// Synteettiset vuotajat: eri tapa kuin 1161-tv:ssä, jotta testi mittaa luokkaa eikä yhtä tapausta.
const SYNTEETTISET = {
  'synteettinen-taulukko.js': 'const k = []; let i = 0; const f = () => { requestAnimationFrame(f); if (++i % 50 === 0) k.push(document.createElement("canvas")); }; requestAnimationFrame(f);',
  'synteettinen-offscreen.js': 'const k = new Map(), e = window.NitroDevTools.roomEngine; setInterval(() => { for (const o of e.getRoomObjects(1161, 100)) if (!k.has(o.id)) k.set(o.id, new OffscreenCanvas(8, 8)); }, 100);',
};
const git = (args) => cp.execFileSync('git', args, { encoding: 'utf8', maxBuffer: Infinity });

async function itsetesti() {
  const tapaukset = [
    ['674c233 1161-tv.js (vuotaa)', 'PUNAINEN', git(['show', '674c233:huoneet/1161-tv.js'])],
    ['c4d8fff 1161-tv.js (korjattu)', 'VIHREÄ', git(['show', 'c4d8fff:huoneet/1161-tv.js'])],
    ...Object.entries(SYNTEETTISET).map(([n, k]) => [n, 'PUNAINEN', k]),
  ];
  let vaarin = 0;
  for (const [nimi, odotus, koodi] of tapaukset) {
    const t = await mittaa(nimi, koodi);
    if (t.tila !== odotus) vaarin++;
    console.log((t.tila === odotus ? 'ok    ' : 'VÄÄRIN') + ' odotus ' + odotus + ' | ' + rivi(t));
  }
  process.exit(vaarin ? 1 : 0);
}

async function paa() {
  const args = process.argv.slice(2);
  if (args[0] === '--itsetesti' && args.length === 1) return itsetesti();
  let commit = null;
  if (args[0] === '--commit') { commit = args[1]; args.splice(0, 2); if (!commit || !args.length) { console.error('Käyttö: --commit <sha> <polku...>'); process.exit(2); } }
  const tuntematon = args.find((a) => a.startsWith('-'));
  if (tuntematon) { console.error('Tuntematon lippu: ' + tuntematon); process.exit(2); }
  if (!args.length) args.push(typeof __dirname === 'undefined' ? PAKOLLISET[0] : path.join(__dirname, '..', PAKOLLISET[0]));
  let punaisia = 0;
  for (const polku of args) {
    const koodi = commit ? git(['cat-file', 'blob', commit + ':' + polku]) : fs.readFileSync(polku, 'utf8');
    const t = await mittaa(polku, koodi);
    console.log(rivi(t));
    const pakollinen = PAKOLLISET.some((p) => polku.replace(/\\/g, '/').endsWith(p));
    if (t.tila === 'EI MITATTU' && pakollinen) { console.log('  PUNAINEN: ' + polku + ' on pystyttävä mittaamaan. Päivitä jäljitelmä (tyokalut/testi-kuvavuoto.js).'); punaisia++; }
    if (t.tila === 'PUNAINEN') punaisia++;
  }
  process.exit(punaisia ? 1 : 0);
}
paa().catch((x) => { console.error('testi-kuvavuoto KAATUI:', (x && x.stack) || x); process.exit(1); });
