'use strict';
// tyokalut/testi-kuvavuoto.js — ajaa huoneskriptin jäljitellyssä pelissä ja kertoo, kertyykö kankaita tai näytönohjaimen olioita muistiin.
// Käyttö: node tyokalut/testi-kuvavuoto.js [skripti.js ...]          työpuun tiedostot (oletus: PAKOLLISET)
//         node tyokalut/testi-kuvavuoto.js --commit <sha> <polku...>  commitin sisältö (pre-push)
//         node tyokalut/testi-kuvavuoto.js --itsetesti                koe kahteen suuntaan: vuotavat punaisia, terveet vihreitä
// MILLOIN: aina kun huoneskripti muuttuu; .githooks/pre-push ajaa tämän ennen työntöä main-haaraan.
//
// Miksi: 25.12.2026 1161-tv.js (674c233) piti muistissa 36 420 kangasta 2,9 tunnin jälkeen. Peli tekee hahmon kuvaoliot (uid) uudelleen aina, kun
// toiminto vaihtuu, ja välimuistin avaimessa oli uid. Lyhyt mittaus ei näytä tätä, joten ehto on KASVU eikä kiinteä yläraja.
// Mitataan kahdesti:
//   1. Pitkä ajo: elossa olevat N jakson ja 2N jakson jälkeen. Jäljitelmässä kaikki toistuu JAKSO-askeleen välein (asennot, suunnat, paikat, zoom,
//      lamppujen käännöt ja siirrot), mutta kuvaolioiden numerot, vaihtuvien hahmojen ja lamppujen tunnukset ja näytöksen asut eivät toistu koskaan.
//      Terve välimuisti on siis täynnä ensimmäisten jaksojen jälkeen, ja jakson samassa kohdassa määrä on aina sama.
//   2. Uudelleenlataukset (moottori lataa skriptin päivityksessä ja huoneeseen palatessa): elossa olevat N ja 2N latauksen jälkeen.
// Lasketaan: kankaat (WeakRef + pakotettu roskienkeruu) sekä luodut miinus vapautetut: WebGL-tekstuurit, puskurit, framebufferit ja muut gl-oliot,
// Pixin lähteet, säiliöt ja spritet, avatar-kuvat, skriptin huoneeseen lisäämät hahmot, tapahtumakuuntelijat ja EventSource-yhteydet.
// Jos skripti käyttää näytönohjainta, se ajetaan erikseen myös 2D-polulla (ei gl:ää).
// Punainen: mikä tahansa näistä on jälkimmäisessä mittauksessa suurempi kuin ensimmäisessä.
// Rajaus: tavallisten JS-olioiden (Map, Set, taulukko) kasvua ei lasketa, ellei se pidä elossa jotain yllä olevaa. Vain ne koodipolut, joihin
// jäljitelmä vie. Skripti, jota jäljitelmä ei saa käyntiin, tulostetaan nimeltä "EI MITATTU".
const fs = require('fs'), path = require('path'), vm = require('vm'), v8 = require('v8'), cp = require('child_process');
v8.setFlagsFromString('--expose-gc');
const gc = vm.runInNewContext('gc');

const JAKSO = 160;                                    // askelta (100 ms): jäljitelmän toistuvien jaksojen pienin yhteinen monikerta
const JAKSOJA = Number(process.env.KIERROKSIA) || 3;  // N; mittauskohdat N ja 2N (näytekoko, ei yläraja millekään)
const PAKOLLISET = ['huoneet/1161-tv.js', 'huoneet/1161.js', 'huoneet/1161-naytos.js'];   // pystyttävä mittaamaan: muuten jäljitelmä on jäänyt jälkeen, ja se on punainen

// ---- jäljitelty selain ja peli ----
function peli(huone, ilmanGl) {
  const viitteet = [];
  let askel = 0, kello = 0, uid = 0;
  const virheet = [], varoitukset = [];
  let kutsuja = 0;

  // Luodut miinus vapautetut lajeittain.
  const elavat = new Map(); let luotuja = 0;
  const synny = (laji, o) => { let s = elavat.get(laji); if (!s) elavat.set(laji, s = new Set()); s.add(o); luotuja++; return o; };
  const kuole = (laji, o) => { const s = elavat.get(laji); if (s) s.delete(o); };

  const kuuntelijat = () => {
    const m = new Map();
    return {
      addEventListener(laji, f) { let s = m.get(laji); if (!s) m.set(laji, s = new Map()); if (!s.has(f)) s.set(f, synny('tapahtumakuuntelija', { f })); },
      removeEventListener(laji, f) { const s = m.get(laji); if (s && s.has(f)) { kuole('tapahtumakuuntelija', s.get(f)); s.delete(f); } },
      dispatchEvent(ev) { for (const f of [...(m.get(ev.type) || new Map()).keys()]) aja(() => f(ev)); return true; },
    };
  };

  const liuku = () => ({ addColorStop() {} });
  const konteksti = (kangas) => new Proxy({ canvas: kangas }, {
    get(t, nimi) {
      if (nimi in t) return t[nimi];
      // Ison kuvan (kameran tausta ja syvyys) tavut 100, hahmokuvien 255 (peittävä) ja yksi läpikuultava piste.
      if (nimi === 'getImageData') return (x, y, w, h) => { const data = new Uint8ClampedArray(w * h * 4).fill(kangas.width >= 640 ? 100 : 255); if (kangas.width <= 90) data[3] = 128; return { width: w, height: h, data }; };
      if (nimi === 'createImageData') return (w, h) => new ImageData(w.width || w, w.height || h);
      if (nimi === 'createLinearGradient' || nimi === 'createRadialGradient' || nimi === 'createPattern' || nimi === 'createConicGradient') return liuku;
      if (nimi === 'measureText') return () => ({ width: 10 });
      return () => {};
    },
    set(t, nimi, arvo) { t[nimi] = arvo; return true; },
  });

  let body = null;
  class Elementti {
    constructor(tag) { this.tagName = String(tag).toUpperCase(); this.style = { setProperty() {} }; this.children = []; this.parentNode = null; this.dataset = {}; this.textContent = ''; this.offsetWidth = 100; this.offsetHeight = 20; this.classList = { add() {}, remove() {}, toggle() {}, contains() { return false; } }; }
    get isConnected() { return this === body || (!!this.parentNode && this.parentNode.isConnected); }
    append(...e) { for (const q of e) if (q instanceof Elementti) { q.remove(); q.parentNode = this; this.children.push(q); } }
    appendChild(e) { this.append(e); return e; }
    prepend(...e) { this.append(...e); }
    before(...e) { if (this.parentNode) this.parentNode.append(...e); }
    removeChild(e) { if (e.parentNode !== this) throw new Error("ei lapsi"); e.remove(); return e; }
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
  class Path2D { moveTo() {} lineTo() {} closePath() {} rect() {} arc() {} ellipse() {} addPath() {} }
  const ladattavat = [];
  class Image extends Elementti {
    constructor() { super('img'); this.naturalWidth = 0; this.naturalHeight = 0; this.width = 0; this.height = 0; this.complete = false; this._src = ''; }
    get src() { return this._src; }
    set src(v) { this._src = v; if (v) ladattavat.push(this); }
  }

  body = new Elementti('body');
  const juuri = new Elementti('html');
  const pelikangas = new Kangas(1600, 900); pelikangas.onmousedown = () => {}; body.append(pelikangas);
  const document = Object.assign({
    body, documentElement: juuri, head: new Elementti('head'), hidden: false, visibilityState: 'visible',
    createElement: (tag) => (String(tag).toLowerCase() === 'canvas' ? uusiKangas() : new Elementti(tag)),
    createElementNS: (ns, tag) => new Elementti(tag),
    querySelector: (s) => (/canvas/.test(s) ? pelikangas : null),
    querySelectorAll: (s) => (/canvas/.test(s) ? [pelikangas] : []),
    getElementById: () => null, styleSheets: [],
  }, kuuntelijat());
  juuri.addEventListener = document.addEventListener; juuri.removeEventListener = document.removeEventListener;

  // ---- näytönohjain ja Pixi ----
  const GL = { createTexture: 'gl-tekstuuri', createBuffer: 'gl-puskuri', createFramebuffer: 'gl-framebuffer', createRenderbuffer: 'gl-renderbuffer', createVertexArray: 'gl-vertex-array', createSampler: 'gl-sampler', createProgram: 'gl-ohjelma', createShader: 'gl-varjostin', createQuery: 'gl-kysely', fenceSync: 'gl-sync' };
  const glKanvas = Object.assign({ width: 1600, height: 900 }, kuuntelijat());
  const gl = new Proxy({ canvas: glKanvas }, {
    get(t, nimi) {
      if (nimi in t || typeof nimi !== 'string') return t[nimi];
      if (/^[A-Z0-9_]+$/.test(nimi)) return 1;
      if (GL[nimi]) return () => synny(GL[nimi], {});
      const poisto = /^delete([A-Za-z]+)$/.exec(nimi);
      if (poisto) return (o) => kuole(GL['create' + poisto[1]] || GL.fenceSync, o);
      if (nimi === 'getShaderParameter' || nimi === 'getProgramParameter') return () => true;
      if (nimi === 'getUniformLocation' || nimi === 'getExtension') return () => ({});
      if (nimi === 'getParameter') return () => 0;
      if (nimi === 'isContextLost') return () => false;
      return () => {};
    },
  });
  class Lahde {
    constructor(o) { o = o || {}; this.pixelWidth = o.width || 1; this.pixelHeight = o.height || 1; this.fb = null; synny('pixi-lähde', this); }
    resize(w, h) { this.pixelWidth = w; this.pixelHeight = h; }
    destroy() { kuole('pixi-lähde', this); if (this.fb) kuole('gl-framebuffer', this.fb); this.fb = null; this.destroyed = true; }
  }
  class Tekstuuri {
    constructor(o) { this.uid = ++uid; this.source = o && o.source; }
    destroy(lahde) { this.destroyed = true; if (lahde && this.source && this.source.destroy) this.source.destroy(); }
  }
  class Sailio {
    constructor(peliOma) { this.children = []; this.parent = null; this.visible = true; this.destroyed = false; this.label = ''; this.x = 0; this.y = 0; this.position = { set: (x, y) => { this.x = x; this.y = y; } }; const s = { x: 1, y: 1, set: (a, b) => { s.x = a; s.y = b === undefined ? a : b; } }; this.scale = s; if (peliOma !== true) synny('pixi-säiliö', this); }
    addChild(...l) { for (const c of l) this.addChildAt(c, this.children.length); return l[0]; }
    addChildAt(c, i) { if (c.parent) c.parent.children.splice(c.parent.children.indexOf(c), 1); c.parent = this; this.children.splice(i, 0, c); return c; }
    destroy(o) { if (this.destroyed) return; this.destroyed = true; kuole('pixi-säiliö', this); if (o && o.children) for (const c of [...this.children]) if (c.destroy) c.destroy(o); if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; }
    onViewUpdate() {}
  }
  class Sprite extends Sailio { constructor(tex, peliOma) { super(peliOma); this.texture = tex; this.tint = 0xffffff; } }
  const valmis = (luokka) => { const t = Object.create(Tekstuuri.prototype); t.uid = ++uid; t.source = Object.create(Lahde.prototype); t.nimi = luokka; return t; };
  Tekstuuri.EMPTY = valmis('EMPTY'); Tekstuuri.WHITE = valmis('WHITE');

  const renderoija = {
    texture: { generateCanvas: (t) => uusiKangas(t.width || 90, t.height || 130), getGlSource: () => ({ texture: {} }) },
    extract: { canvas: (t) => uusiKangas((t && t.width) || 20, (t && t.height) || 20) },
    renderTarget: { bind: (l) => { if (!l.fb) l.fb = synny('gl-framebuffer', {}); } },
    resetState() {}, render() {}, lastObjectRendered: {},
    gl: ilmanGl ? undefined : gl,
  };
  const pelinLahde = () => { const s = Object.create(Lahde.prototype); s._events = { update: { context: { _renderer: renderoija } } }; return s; };
  // Pelin oma kuva-aineisto: sama avain antaa aina saman tekstuurin.
  const tekstuurit = new Map();
  const pelinTekstuuri = (w, h) => { const t = Object.create(Tekstuuri.prototype); return Object.assign(t, { uid: ++uid, source: pelinLahde(), width: w, height: h, frame: { width: w, height: h }, trim: null, uvs: { x0: 0, y0: 0, x1: 1, y1: 0, x3: 0, y3: 1 } }); };
  const tekstuuri = (avain, w = 40, h = 60) => { let t = tekstuurit.get(avain); if (!t) tekstuurit.set(avain, t = pelinTekstuuri(w, h)); return t; };
  const kuvaSprite = (texture, ox, oy, lisa) => Object.assign({ visible: true, texture, offsetX: ox, offsetY: oy, alpha: 255, flipH: false, blendMode: 'normal', updateCounter: 1, increaseUpdateCounter() { this.updateCounter++; } }, lisa);

  // ---- hahmot ----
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
      dispose() { this.kuvaoliot = new Map(); kuole('avatar-kuva', this); },
    };
    return synny('avatar-kuva', o);
  };
  const DATA = { createAvatarImage: (figure) => hahmokuva(figure), getValidDirection: (s, d) => ((d % 360) + 360) % 360 };

  class Vektori { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } }
  // Hahmo huoneessa: kuvaolio tekee uuden tekstuurin aina kun toiminto vaihtuu (vaihdaKuva) ja piirtää uuden ruudun samaan tekstuuriin liikkuessa.
  const huonehahmo = (id, figure) => {
    const a = { _actions: [], _mainDirection: 2, _headDirection: 2, _frameCounter: 0, isPlaceholder: () => false, _frameTextures: new Map() };
    const sp = kuvaSprite(null, -45, -114);
    const vis = { _figure: figure, _gender: 'M', _posture: 'std', _postureOffset: 0, _data: DATA, _avatarImage: a, totalSprites: 1, updateSpriteCounter: 1, getSprite: () => sp };
    const h = { id, sign: 0, L: new Vektori(), suunta: 90, vis, a, sp, toiminto: '' };
    h.vaihdaKuva = () => { sp.texture = pelinTekstuuri(90, 130); a._frameTextures = new Map([['ruutu' + uid, sp.texture]]); sp.updateCounter++; };
    h.vaihdaKuva();
    h.olio = { id, type: 'avatar', visualization: vis, updateCounter: 0, getLocation: () => h.L, getDirection: () => ({ x: h.suunta }), model: { getValue: (k) => (k === 'figure_sign' ? h.sign : 0) } };
    return h;
  };

  // Paikat 0-4 pysyvät (lavalla kulkeva, kaksi istujaa, kaksi kävelijää), paikkojen 5-7 hahmo vaihtuu uuteen 40 askeleen välein.
  const PAIKAT = [
    { lava: true }, { x: 13, y: 8, istuu: true }, { x: 8, y: 11, istuu: true, kyltti: true }, { x: 13, y: 10, kavelee: true }, { x: 8, y: 7, kavelee: true },
    { x: 14, y: 12, istuu: true, vaihtuu: true, kyltti: true }, { x: 7, y: 9, vaihtuu: true }, { x: 14, y: 7, kavelee: true, vaihtuu: true },
  ];
  let hahmot = [];
  const skriptinHahmot = new Map();   // e.addRoomObjectUser
  const uusiHahmo = (i) => { const id = PAIKAT[i].vaihtuu ? 1000 + (++uid) : i + 1; return huonehahmo(id, 'asu-' + id); };
  const paivitaHahmot = () => {
    PAIKAT.forEach((P, i) => {
      if (!hahmot[i] || (P.vaihtuu && (askel + i * 7) % 40 === 0)) hahmot[i] = uusiHahmo(i);
      const h = hahmot[i], a = h.a, j = askel % JAKSO;
      if (P.lava) h.L = new Vektori(10, 6 + Math.floor((askel % 80) / 10), 0.8);
      else h.L = new Vektori(P.x, P.y + (P.kavelee ? Math.floor((j % 40) / 10) * 0.25 : 0), 0);
      const kylttiNyt = P.kyltti && j >= 40 && j < 120;
      h.sign = kylttiNyt ? 5 : 0;
      const asento = P.lava || P.kavelee ? 'mv' : P.istuu ? 'sit' : 'std';
      const ele = ['', 'blink', 'talk', 'wave'][Math.floor((askel + i * 3) / 5) % 4];
      const nimi = asento + '|' + ele + '|' + kylttiNyt;
      if (h.toiminto !== nimi) {   // toiminto vaihtui: pelillä on uusi toimintotaulukko ja uusi kuva
        h.toiminto = nimi;
        a._actions = [new Toiminto(asento, '', 0), ...(ele ? [new Toiminto(ele, '', 0)] : []), ...(kylttiNyt ? [new Toiminto('sign', '5', 0)] : [])];
        h.vaihdaKuva();
      } else if (asento === 'mv') h.sp.updateCounter++;
      h.vis._posture = asento;
      a._mainDirection = a._headDirection = (Math.floor(j / 20) + (P.kyltti ? 0 : i)) % 8;
      h.suunta = a._mainDirection * 45;
      a._frameCounter = askel;
    });
  };

  // ---- kalusteet ----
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
  const kaluste = (id, type, x, y, suunta = 0, { z = 0, w = 40, h = 90, kerroksia = 1, lisa = null, vis = null } = {}) => {
    const sprites = Array.from({ length: kerroksia }, (_, i) => kuvaSprite(tekstuuri(type + '|' + i, w, h), -w / 2, -h + 10, lisa));
    const o = { id, type, L: new Vektori(x, y, z), suunta, tila: 1, updateCounter: 1,
      getLocation: () => o.L, getDirection: () => ({ x: o.suunta }), getState: () => o.tila, model: { getValue: () => undefined },
      visualization: vis || { totalSprites: kerroksia, updateSpriteCounter: 1, getSprite: (i) => sprites[i], getBoundingRectangle: () => ({ x: -w / 2, y: -h + 10, width: w, height: h }),
        _layerCount: kerroksia, _spriteAlphas: sprites.map(() => 255), getLayerAlpha: () => 255, getLayerBlendMode: () => (lisa && lisa.blendMode) || 'normal' },
      siirra(x2, y2) { o.L = new Vektori(x2, y2, o.L.z); o.updateCounter++; }, kaanna(d) { o.suunta = d; o.updateCounter++; }, aseta(t) { o.tila = t; o.updateCounter++; } };
    return o;
  };
  const verho = kaluste(882459, 'cine_curtain_red', 5, 5, 0, { w: 200, h: 200 });
  const kaantyva = kaluste(601, 'spotlight', 9, 6, 90, { kerroksia: 2 }), siirtyva = kaluste(602, 'spotlight', 12, 9, 270), sammuva = kaluste(603, 'spotlight', 9, 17, 0), tuoli = kaluste(604, 'runway_chair_2', 12, 8, 0);
  const pysyvat = [kaluste(501, 'cine_screen', 3, 9), kaluste(502, 'runway_fan', 12, 13, 0, { vis: tuuletinVis() }), verho, kaantyva, siirtyva, sammuva, tuoli,
    kaluste(605, 'runway_umbrellalight', 8, 8, 90), kaluste(606, 'usva4_lamp', 16, 16), kaluste(607, 'ads_idol_tube', 3, 16), kaluste(608, 'habbox_vennuz_mur_noir', 3, 9, 180),
    kaluste(609, 'ads_idol_desk', 11, 16), kaluste(610, 'pylvas', 12, 10), kaluste(611, 'runway_block_1', 11, 11, 0, { w: 128, h: 90, kerroksia: 2 })];
  let lisatty = null;   // lamppu, jonka joku nostaa ja asettaa uudelleen: uusi tunnus joka kerta
  const esineet = () => (lisatty ? [...pysyvat, lisatty] : pysyvat);
  const paivitaKalusteet = () => {
    const j = askel % JAKSO;
    if (j % 8 === 0) kaantyva.kaanna((j / 8) % 4 * 90);
    if (j % 20 === 10) siirtyva.siirra(12, 9 + ((j - 10) / 20) % 3);
    if (j % 40 === 20) sammuva.aseta(j % 80 === 20 ? 0 : 1);
    if (j % 32 === 0) tuoli.siirra(12 + (j / 32) % 2, 8);
    if (j % 40 === 0) lisatty = kaluste(2000 + (++uid), 'spotlight', 15, 11, 180);
    if (j % 40 === 30) lisatty = null;
    verho.tila = j % 80 < 60 ? 1 : 0;
  };

  // ---- huone ----
  const lattia = { tag: 'plane.floor@1', texture: { source: { _events: { update: { context: { _renderer: renderoija } } } } } };
  const huonespritet = [kuvaSprite(pelinTekstuuri(1400, 1000), -700, -300)];
  const huoneOlio = { id: -1, type: 'room', getLocation: () => new Vektori(), getDirection: () => ({ x: 0 }), visualization: { totalSprites: 1, getSprite: (i) => huonespritet[i] } };
  const nayttamo = new Sailio(true);
  const uusiMaster = (display) => { const master = new Sailio(true), tausta = new Sprite(Tekstuuri.WHITE, true), mask = new Sprite(Tekstuuri.WHITE, true); tausta.tint = 0x0a0a0a; master.addChild(tausta, display, mask); nayttamo.addChild(master); return { master, mask }; };
  const display = new Sailio(true); display.children.push(lattia);
  const eka = uusiMaster(display);
  const rc = {
    scale: 1, screenOffsetX: 0, screenOffsetY: 0, _width: 1600, _height: 900, _display: display, _master: eka.master, _mask: eka.mask,
    _displaySprites: new Map(), _sortableSprites: [],
    get width() { return this._width * this.scale; }, get height() { return this._height * this.scale; }, get _renderTimestamp() { return kello; },
    render() {},
  };
  const paivitaKanvas = () => {
    const j = askel % JAKSO;
    rc.scale = [1, 2, 1, 0.5][Math.floor(j / 40)];
    rc.screenOffsetX = Math.floor(j / 10) % 4 * 30; rc.screenOffsetY = Math.floor(j / 16) % 3 * -20;
    display.x = rc.screenOffsetX; display.y = rc.screenOffsetY; display.scale.set(rc.scale);
    if (j === 100) { const uusi = uusiMaster(display); rc._master = uusi.master; rc._mask = uusi.mask; }   // peli tekee huonekankaan uudelleen
    rc._sortableSprites = [...hahmot.map((h) => ({ sprite: h.sp, z: 0 })), { sprite: pysyvat[pysyvat.length - 1].visualization.getSprite(0), z: 10 }, { sprite: pysyvat[pysyvat.length - 1].visualization.getSprite(1), z: -10 }];
  };
  const vayla = kuuntelijat();
  const kayttajat = { getUserDataByIndex: (id) => ({ name: 'hahmo' + id }) };
  const istunto = { userDataManager: kayttajat };
  const kaikkiHahmot = () => [...hahmot, ...skriptinHahmot.values()];
  const roomEngine = {
    activeRoomId: huone, _activeRoomActiveCanvas: 1, events: vayla,
    getRoomInstanceRenderingCanvas: () => rc,
    getRoomInstanceGeometry: () => ({ scale: 64, getScreenPoint: (L) => ({ x: (L.x - L.y) * 32, y: (L.x + L.y) * 16 - L.z * 32 - 200 }) }),
    getRoomObjects: (r, luokka) => (luokka === 100 ? kaikkiHahmot().map((h) => h.olio) : luokka === 10 ? esineet() : luokka === 0 ? [huoneOlio] : []),
    getRoomObject: (r, id, luokka) => (luokka === 0 ? huoneOlio : luokka === 10 ? esineet().find((q) => q.id === id) : (kaikkiHahmot().find((h) => h.id === id) || {}).olio) || null,
    getRoomOwnObject: () => null,
    getRoomObjectBoundingRectangle: (r, id) => { const o = esineet().find((q) => q.id === id); return o ? { x: o.L.x * 30, y: o.L.y * 20, width: 40, height: 90 } : null; },
    getFurnitureStackingHeightMap: () => ({ width: 20, height: 20, getTileHeight: (x, y) => (x === tuoli.L.x && y === tuoli.L.y ? 3 : 0) }),
    getLegacyWallGeometry: () => ({ isRoomTile: () => true, getHeight: () => 0 }),
    updateObjectRoomColor() {}, updateRoomObjectFloor() {},
    addRoomObjectUser: (r, id, L, d, hd, tyyppi, figure) => { const h = huonehahmo(id, figure); h.L = L; skriptinHahmot.set(id, synny('huoneeseen lisätty hahmo', h)); return true; },
    removeRoomObjectUser: (r, id) => { kuole('huoneeseen lisätty hahmo', skriptinHahmot.get(id)); skriptinHahmot.delete(id); },
    updateRoomObjectUserFigure: (r, id, figure) => { const h = skriptinHahmot.get(id); if (h) { h.vis._figure = figure; h.vaihdaKuva(); } },
    updateRoomObjectUserLocation: (r, id, L) => { const h = skriptinHahmot.get(id); if (h) { h.L = L; h.sp.updateCounter++; } },
    updateRoomObjectUserPosture: (r, id, asento) => { const h = skriptinHahmot.get(id); if (h) { h.vis._posture = asento; h.vaihdaKuva(); } },
    updateRoomObjectUserAction() {},
    _roomSessionManager: { getSession: () => istunto },
    _roomObjectEventHandler: { setMouseEventId() {} },
  };

  // ---- näytöksen palvelin ----
  const virrat = new Set();
  class EventSource {
    constructor(url) { this.url = url; this.readyState = 1; this.onmessage = null; this.onerror = null; virrat.add(this); synny('EventSource-yhteys', this); }
    close() { this.readyState = 2; virrat.delete(this); kuole('EventSource-yhteys', this); }
  }
  const ASUVALI = 4000, ASUKESTO = 8000;
  const viestiPalvelimelta = () => {
    const nro = Math.floor(kello / ASUVALI);
    const kavelija = (n) => ({ alku: n * ASUVALI, asu: 'a' + n, nimi: 'asu ' + n, sp: 'M', nro: n, yht: 10, sija: 1 + (n % 3), figure: { ihminen: 'kavelija-' + n, robo: 'robo-' + n },
      jana: { kesto: ASUKESTO, vaihto: 7000, verho: [[0, 0], [300, 1], [6500, 0], [7000, 0]], ruudut: [{ t: 0, x: 10, y: 4, suunta: 4, asento: 'mv', x2: 10, y2: 10, kesto: 4000 }, { t: 4000, x: 10, y: 10, suunta: 2, asento: 'std', kyltti: 5 }, { t: 5000, x: 10, y: 10, suunta: 0, asento: 'mv', x2: 10, y2: 4, kesto: 3000 }] } });
    return { naytos: { aika: kello, takana: ASUKESTO, seg: kavelija(nro), kavelijat: [kavelija(nro - 1), kavelija(nro), kavelija(nro + 1)], seuraava: { figure: { ihminen: 'kavelija-' + (nro + 1) }, nimi: 'asu ' + (nro + 1), sp: 'M' } },
      nyt: { asu: 'a' + nro }, korokeAvain: 'k' + nro, sijat: [] };
  };
  const korokelista = () => { const nro = Math.floor(kello / ASUVALI); return [1, 2, 3].map((sija) => ({ sija, asu: 'k' + nro + '-' + sija, nimi: 'koroke ' + sija, sp: 'M', figure: { ihminen: 'koroke-' + nro + '-' + sija } })); };

  // ---- näytös ja valot (1161:n skriptien rajapinnat toisilleen) ----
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
  class ResizeObserver { constructor(f) { this.f = f; } observe() { tarkkailijat.add(synny('ResizeObserver', this)); } unobserve() {} disconnect() { tarkkailijat.delete(this); kuole('ResizeObserver', this); } }
  class MutationObserver { observe() {} disconnect() {} takeRecords() { return []; } }
  const muisti = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
  const ikkuna = Object.assign({
    document, Image, ImageData, OffscreenCanvas, Path2D, HTMLCanvasElement: Kangas, HTMLElement: Elementti, ResizeObserver, MutationObserver, EventSource,
    requestAnimationFrame: lisaa(rafit), cancelAnimationFrame: (i) => rafit.delete(i),
    setTimeout: lisaa(kertaiset), clearTimeout: (i) => kertaiset.delete(i), setInterval: lisaa(toistuvat), clearInterval: (i) => toistuvat.delete(i),
    queueMicrotask: (f) => lisaa(kertaiset)(f),
    performance: { now: () => kello },
    console: { log() {}, info() {}, debug() {}, warn: (...a) => varoitukset.push(a.join(' ')), error: (...a) => virheet.push(a.map((x) => String((x && x.stack) || x)).join(' ')) },
    URL, URLSearchParams, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }),
    innerWidth: 1600, innerHeight: 900, devicePixelRatio: 1,
    location: { href: 'https://peli.invalid/', hostname: 'peli.invalid', search: '' }, navigator: { userAgent: 'testi', maxTouchPoints: 0 },
    localStorage: muisti(), sessionStorage: muisti(),
    fetch: (url) => (/\/koroke$/.test(url) ? Promise.resolve({ ok: true, json: () => Promise.resolve(korokelista()) }) : new Promise(() => {})),
    NitroDevTools: { roomEngine }, kupla: { roomId: () => huone },
    naytos1161: naytos, valot1161: valot,
  }, kuuntelijat());
  ikkuna.window = ikkuna.self = ikkuna.globalThis = ikkuna;

  function aja(f) { kutsuja++; try { f(); } catch (x) { virheet.push(String((x && x.stack) || x)); } }
  const askella = () => {
    askel++; kello += 100;
    paivitaHahmot(); paivitaKalusteet(); paivitaKanvas();
    for (const im of ladattavat.splice(0)) { im.naturalWidth = im.width = 640; im.naturalHeight = im.height = 420; im.complete = true; if (im.onload) aja(() => im.onload()); }
    if (askel % 20 === 0) {
      const d = { nyt: { asu: 'n' + asuNro() }, sija: 1 + (askel % 3), ka: 3.5, n: 4, jaettu: false, kierros: { n: 2, summa: 7 }, uusin: { n: askel, arvo: 1 + ((askel / 20) % 5) } };
      naytos.viesti = d;
      for (const f of viestit) aja(() => f(d));
    }
    if (askel % 10 === 0) for (const v of virrat) if (v.onmessage) aja(() => v.onmessage({ data: JSON.stringify(viestiPalvelimelta()) }));
    if (askel % 40 === 5) for (const id of [-19161161, -19161162, -19161165]) for (const type of ['ROE_MOUSE_ENTER', 'ROE_MOUSE_CLICK', 'ROE_MOUSE_LEAVE']) vayla.dispatchEvent({ type, objectId: id, eventId: 'h' + askel });
    for (const [i, f] of [...kertaiset]) { kertaiset.delete(i); aja(f); }
    for (const f of [...toistuvat.values()]) aja(f);
    aja(() => rc.render());   // pelin oma piirto ennen ruutukutsuja
    for (const [i, f] of [...rafit]) { rafit.delete(i); aja(f); }
    for (const t of tarkkailijat) aja(() => t.f([], t));
  };
  paivitaHahmot(); paivitaKalusteet(); paivitaKanvas();
  return {
    ikkuna, virheet, varoitukset,
    askella: async (n) => { for (let i = 0; i < n && !virheet.length; i++) { askella(); await new Promise(setImmediate); } },
    kutsuja: () => kutsuja,
    luotu: () => viitteet.length + luotuja,
    gpuKaytossa: () => !!(elavat.get('gl-ohjelma') || new Set()).size,
    elossa: async () => {
      for (let i = 0; i < 2; i++) { await new Promise(setImmediate); gc(); }
      const tulos = { kankaat: viitteet.reduce((n, r) => n + (r.deref() ? 1 : 0), 0) };
      for (const [laji, s] of elavat) tulos[laji] = s.size;
      return tulos;
    },
  };
}

// ---- yksi skripti ----
const OMAT = 'Math, Number, Object, Array, String, JSON, Map, Set, WeakMap, Uint8Array, Uint8ClampedArray, Uint16Array, Uint32Array, Float32Array, Infinity';
async function mittaaPolku(nimi, koodi, ilmanGl) {
  const huone = Number((/const HUONE\s*=\s*(\d+)/.exec(koodi) || /^(\d+)/.exec(path.basename(nimi)) || [0, 1161])[1]);
  const p = peli(huone, ilmanGl);
  const ei = (syy) => ({ nimi, tila: 'EI MITATTU', syy });
  let skripti, konteksti, pura;
  const lataa = () => { pura = skripti.runInContext(konteksti); };
  try {
    // Sisäänrakennetut parametreina: vm-kontekstin globaalin haku joka silmukkakierroksella teki ajosta kymmeniä kertoja hitaamman.
    skripti = new vm.Script('(function (' + OMAT + ') { return (function () {\n' + koodi + '\n})(); })(' + OMAT + ')', { filename: nimi });
    konteksti = vm.createContext(p.ikkuna);
    lataa();
  } catch (x) {
    return ei('ei käynnisty jäljitelmässä: ' + String((x && x.message) || x));
  }
  const virhe = () => ei('virhe ajossa: ' + p.virheet[0].split('\n').slice(0, 2).join(' ').trim());
  const kasvut = [], luvut = [];
  const vertaa = (vaihe, a, b) => { for (const laji of new Set([...Object.keys(a), ...Object.keys(b)])) if ((b[laji] || 0) > (a[laji] || 0)) kasvut.push(vaihe + ': ' + laji + ' ' + (a[laji] || 0) + ' -> ' + b[laji]); };

  let p1;
  await p.askella(JAKSOJA * JAKSO); if (p.virheet.length) return virhe(); p1 = await p.elossa();
  await p.askella(JAKSOJA * JAKSO); if (p.virheet.length) return virhe(); const p2 = await p.elossa();
  vertaa('pitkä ajo', p1, p2); luvut.push(p2);
  if (!p.kutsuja()) return ei('skripti ei jäänyt ajoon (ei yhtään ajastinta tai piirtovuoroa)' + (p.varoitukset.length ? ': ' + p.varoitukset[0] : ''));
  if (!p.luotu()) return ei('ei luonut yhtään kangasta eikä muuta laskettavaa jäljitelmässä' + (p.varoitukset.length ? ': ' + p.varoitukset[0] : ''));
  const gpu = p.gpuKaytossa();

  if (typeof pura === 'function') {
    const lataukset = async () => {
      for (let i = 0; i < JAKSOJA && !p.virheet.length; i++) {
        try { pura(); lataa(); } catch (x) { p.virheet.push(String((x && x.stack) || x)); }
        await p.askella(JAKSO / 4);
      }
      // Sama jakson kohta molemmissa mittauksissa.
      await p.askella(JAKSO - (JAKSOJA * JAKSO / 4) % JAKSO);
    };
    await lataukset(); if (p.virheet.length) return virhe(); const u1 = await p.elossa();
    await lataukset(); if (p.virheet.length) return virhe(); const u2 = await p.elossa();
    vertaa('uudelleenlataukset', u1, u2);
  }
  return { nimi, tila: kasvut.length ? 'PUNAINEN' : 'VIHREÄ', kasvut, elossa: luvut[0], luotu: p.luotu(), gpu };
}

// Näytönohjainta käyttävä skripti mitataan myös 2D-polulla.
async function mittaa(nimi, koodi) {
  const eka = await mittaaPolku(nimi, koodi, false);
  if (!eka.gpu) return [eka];
  eka.polku = 'näytönohjain';
  const toka = await mittaaPolku(nimi, koodi, true); toka.polku = '2D';
  return [eka, toka];
}
const yhteistila = (l) => (l.some((t) => t.tila === 'PUNAINEN') ? 'PUNAINEN' : l.some((t) => t.tila === 'EI MITATTU') ? 'EI MITATTU' : 'VIHREÄ');

const rivi = (t) => {
  const nimi = t.nimi + (t.polku ? ' [' + t.polku + ']' : '');
  if (t.tila === 'EI MITATTU') return 'EI MITATTU ' + nimi + ': ' + t.syy;
  const elossa = Object.entries(t.elossa).filter(([, n]) => n).map(([k, n]) => k + ' ' + n).join(', ');
  return t.tila + ' ' + nimi + ': ' + (t.kasvut.length ? 'KASVAA ' + t.kasvut.join('; ') : 'ei kasva') + ' | elossa ' + (2 * JAKSOJA * JAKSO) + ' askeleen jälkeen: ' + (elossa || 'ei mitään') + ' | luotu ' + t.luotu;
};

// Synteettiset vuotajat: eri tapa kuin 1161-tv:ssä, jotta testi mittaa luokkaa eikä yhtä tapausta.
const SYNTEETTISET = {
  'synteettinen-taulukko.js': 'const k = []; let i = 0; const f = () => { requestAnimationFrame(f); if (++i % 50 === 0) k.push(document.createElement("canvas")); }; requestAnimationFrame(f);',
  'synteettinen-offscreen.js': 'const k = new Map(), e = window.NitroDevTools.roomEngine; setInterval(() => { for (const o of e.getRoomObjects(1161, 100)) if (!k.has(o.id)) k.set(o.id, new OffscreenCanvas(8, 8)); }, 100);',
  'synteettinen-kuuntelija.js': 'const f = () => {}; window.addEventListener("resize", () => f()); requestAnimationFrame(f); return () => {};',
};
const git = (args) => cp.execFileSync('git', args, { encoding: 'utf8', maxBuffer: Infinity });
const POHJA = 'c4d8fff';   // tiedetyt terveet versiot; mutaatiot tehdään näihin, jotta ne eivät vanhene
const mutaatio = (tiedosto, pois) => { const koodi = git(['show', POHJA + ':' + tiedosto]); if (!koodi.includes(pois)) throw new Error('mutaatio ei osunut: ' + pois); return koodi.replace(pois, ''); };

async function itsetesti() {
  const terve = (f) => [POHJA + ' ' + f, 'VIHREÄ', f, git(['show', POHJA + ':' + f])];
  const tapaukset = [
    ['674c233 1161-tv.js (vuotaa)', 'PUNAINEN', 'huoneet/1161-tv.js', git(['show', '674c233:huoneet/1161-tv.js'])],
    terve('huoneet/1161-tv.js'), terve('huoneet/1161.js'), terve('huoneet/1161-naytos.js'),
    ['1161.js ilman lamppukuvien poistoa', 'PUNAINEN', 'huoneet/1161.js', mutaatio('huoneet/1161.js', 'for (const id of lamppuKuvat.keys()) if (!lahteet.some(l => l.id === id)) lamppuKuvat.delete(id);')],
    ['1161.js ilman gl-tekstuurien poistoa', 'PUNAINEN', 'huoneet/1161.js', mutaatio('huoneet/1161.js', 'for (const t of Object.values(omat)) gl.deleteTexture(t); ')],
    ['1161.js ilman vanhan säiliön tuhoamista', 'PUNAINEN', 'huoneet/1161.js', mutaatio('huoneet/1161.js', 'if (sailio && !sailio.destroyed) sailio.destroy({ children: true }); ')],
    ['1161-naytos.js ilman avatar-kuvan vapautusta', 'PUNAINEN', 'huoneet/1161-naytos.js', mutaatio('huoneet/1161-naytos.js', 'kuva.dispose(); ')],
    ...Object.entries(SYNTEETTISET).map(([n, k]) => [n, 'PUNAINEN', n, k]),
  ];
  let vaarin = 0;
  for (const [otsikko, odotus, nimi, koodi] of tapaukset) {
    const l = await mittaa(nimi, koodi), tila = yhteistila(l);
    if (tila !== odotus) vaarin++;
    console.log((tila === odotus ? 'ok    ' : 'VÄÄRIN') + ' odotus ' + odotus + ' | ' + otsikko);
    for (const t of l) console.log('         ' + rivi(t));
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
  if (!args.length) args.push(...PAKOLLISET.map((p) => (typeof __dirname === 'undefined' ? p : path.join(__dirname, '..', p))));
  let punaisia = 0;
  for (const polku of args) {
    const koodi = commit ? git(['cat-file', 'blob', commit + ':' + polku]) : fs.readFileSync(polku, 'utf8');
    const l = await mittaa(polku, koodi), tila = yhteistila(l);
    for (const t of l) console.log(rivi(t));
    const pakollinen = PAKOLLISET.some((p) => polku.replace(/\\/g, '/').endsWith(p));
    if (tila === 'EI MITATTU' && pakollinen) { console.log('  PUNAINEN: ' + polku + ' on pystyttävä mittaamaan. Päivitä jäljitelmä (tyokalut/testi-kuvavuoto.js).'); punaisia++; }
    if (tila === 'PUNAINEN') punaisia++;
  }
  process.exit(punaisia ? 1 : 0);
}
paa().catch((x) => { console.error('testi-kuvavuoto KAATUI:', (x && x.stack) || x); process.exit(1); });
