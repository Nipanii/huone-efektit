// Oikea 3D-näkymä nodessa ilman selainta ja hotellia: ajaa tiedostot 3d-nappi.user.js -> 1167-3d-nakyma.js -> 3d-kalusteet-kytkenta.js sellaisinaan
//   tynkäsivulla (oma pieni canvas, tyhjä DOM, huone annetuista kalusteista) ja piirtää kuvan näkymän omasta verkosta (sama lasku kuin varjostimissa).
//   Ei valaistusta eikä läpikuultavia vaiheita. Käyttö: testi-palikat.js.
//
// avaa({ puu, esineet }) -> { nakyma, askel(), valmiiksi(), kuva({ kulma, korkeus, kohde, etaisyys, w, h }), kolmiot(), sulje() }
//   esineet = [{ id, nimi, typeId, x, y, z, suunta (0, 2, 4, 6), tila, kuvat: laji }], laji = { kuvat: { "tila|suunta": [{ c, x, y, syv, nimi }] }, suunnat: [2, 4], liikkuu }
//   c = Kangas (tai { width, height, data }), x ja y = kerroksen vasen ylänurkka ankkurista, syv = hotellin relativeDepth.
'use strict';
const fs = require('fs'), path = require('path');

// ---- canvas: vain ne toiminnot, joita näkymä käyttää; lähin pikseli, ei pehmennystä ------------------------------------------------
const kerro = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
class Piirto {
  constructor(c) { this.canvas = c; this.nollaa(); }
  nollaa() { this.m = [1, 0, 0, 1, 0, 0]; this.globalAlpha = 1; this.globalCompositeOperation = 'source-over'; this.fillStyle = '#000000'; this.raja = null; this.pino = []; this.polku = null; }
  save() { this.pino.push([this.m, this.globalAlpha, this.globalCompositeOperation, this.fillStyle, this.raja]); }
  restore() { const q = this.pino.pop(); if (q) [this.m, this.globalAlpha, this.globalCompositeOperation, this.fillStyle, this.raja] = q; }
  setTransform(...m) { this.m = m; } translate(x, y) { this.m = kerro(this.m, [1, 0, 0, 1, x, y]); } scale(x, y) { this.m = kerro(this.m, [x, 0, 0, y, 0, 0]); }
  rotate(a) { this.m = kerro(this.m, [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]); }
  beginPath() { this.polku = null; } rect(x, y, w, h) { const [a, b, c, d] = this.alue(x, y, w, h); this.polku = [a, b, c, d]; } clip() { this.raja = this.polku; }
  alue(x, y, w, h) { const m = this.m, P = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].map(([a, b]) => [m[0] * a + m[2] * b + m[4], m[1] * a + m[3] * b + m[5]]); return [Math.min(...P.map(p => p[0])), Math.min(...P.map(p => p[1])), Math.max(...P.map(p => p[0])), Math.max(...P.map(p => p[1]))]; }
  // vari(u, v) -> indeksi lähteeseen tai -1; data = lähteen tavut
  tayta(x, y, w, h, hae) {
    const c = this.canvas, D = c.data, m = this.m, det = m[0] * m[3] - m[1] * m[2]; if (!det) return;
    let [x0, y0, x1, y1] = this.alue(x, y, w, h); if (this.raja) { x0 = Math.max(x0, this.raja[0]); y0 = Math.max(y0, this.raja[1]); x1 = Math.min(x1, this.raja[2]); y1 = Math.min(y1, this.raja[3]); }
    const tapa = this.globalCompositeOperation;
    for (let j = Math.max(0, Math.floor(y0)); j < Math.min(c.height, Math.ceil(y1)); j++) for (let i = Math.max(0, Math.floor(x0)); i < Math.min(c.width, Math.ceil(x1)); i++) {
      const p = i + 0.5 - m[4], q = j + 0.5 - m[5], a = (m[3] * p - m[2] * q) / det, b = (m[0] * q - m[1] * p) / det; if (a < x || b < y || a >= x + w || b >= y + h) continue;
      const s = hae(a, b), k = (j * c.width + i) * 4, sa = s[3] / 255 * this.globalAlpha, da = D[k + 3] / 255;
      if (tapa === 'clear') { D.fill(0, k, k + 4); continue; }
      if (tapa === 'destination-out') { D[k + 3] = da * (1 - sa) * 255; continue; }
      if (tapa === 'destination-in') { D[k + 3] = da * sa * 255; continue; }
      if (!sa) continue;
      if (tapa === 'destination-over') { const o = da + sa * (1 - da); for (let n = 0; n < 3; n++) D[k + n] = (D[k + n] * da + s[n] * sa * (1 - da)) / o; D[k + 3] = o * 255; continue; }
      if (tapa === 'multiply') { for (let n = 0; n < 3; n++) D[k + n] = D[k + n] * (1 - sa) + D[k + n] * s[n] / 255 * sa; continue; }
      if (tapa === 'lighter') { for (let n = 0; n < 3; n++) D[k + n] += s[n] * sa; D[k + 3] = (da + sa) * 255; continue; }
      const o = sa + da * (1 - sa); for (let n = 0; n < 3; n++) D[k + n] = (s[n] * sa + D[k + n] * da * (1 - sa)) / o; D[k + 3] = o * 255;
    }
  }
  drawImage(l, ...q) {
    const L = l.data ? l : null; if (!L) throw new Error('drawImage: tuntematon lähde');
    const [sx, sy, sw, sh, dx, dy, dw, dh] = q.length === 8 ? q : q.length === 4 ? [0, 0, l.width, l.height, ...q] : [0, 0, l.width, l.height, q[0], q[1], l.width, l.height], t = [0, 0, 0, 0];
    this.tayta(dx, dy, dw, dh, (a, b) => { const x = Math.floor(sx + (a - dx) / dw * sw), y = Math.floor(sy + (b - dy) / dh * sh); if (x < 0 || y < 0 || x >= L.width || y >= L.height) return t; const k = (y * L.width + x) * 4; return L.data.subarray(k, k + 4); });
  }
  fillRect(x, y, w, h) { const v = /^#(..)(..)(..)$/.exec(this.fillStyle), s = v ? [parseInt(v[1], 16), parseInt(v[2], 16), parseInt(v[3], 16), 255] : [0, 0, 0, 255]; this.tayta(x, y, w, h, () => s); }
  clearRect(x, y, w, h) { const t = this.globalCompositeOperation; this.globalCompositeOperation = 'clear'; this.tayta(x, y, w, h, () => [0, 0, 0, 0]); this.globalCompositeOperation = t; }
  getImageData(x, y, w, h) { const c = this.canvas, d = new Uint8ClampedArray(w * h * 4); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (x + i >= 0 && y + j >= 0 && x + i < c.width && y + j < c.height) { const k = ((y + j) * c.width + x + i) * 4; d.set(c.data.subarray(k, k + 4), (j * w + i) * 4); } return { width: w, height: h, data: d }; }
  putImageData(q, x, y) { const c = this.canvas; for (let j = 0; j < q.height; j++) for (let i = 0; i < q.width; i++) if (x + i >= 0 && y + j >= 0 && x + i < c.width && y + j < c.height) c.data.set(q.data.subarray((j * q.width + i) * 4, (j * q.width + i) * 4 + 4), ((y + j) * c.width + x + i) * 4); }
  createLinearGradient() { return { addColorStop() {} }; } measureText() { return { width: 0 }; }
  fillText() {} strokeText() {} fill() {} stroke() {} arc() {} ellipse() {} moveTo() {} lineTo() {} closePath() {} roundRect() {}
}
class Kangas {
  constructor(w = 300, h = 150) { this._w = w; this._h = h; this.style = {}; this.isConnected = true; this._uusi(); }
  _uusi() { this.data = new Uint8ClampedArray(this._w * this._h * 4); if (this._g) this._g.nollaa(); }
  get width() { return this._w; } set width(v) { this._w = v; this._uusi(); }
  get height() { return this._h; } set height(v) { this._h = v; this._uusi(); }
  getContext() { return this._g || (this._g = new Piirto(this)); }
  addEventListener() {} removeEventListener() {} setAttribute() {} remove() {} getBoundingClientRect() { return { left: 0, top: 0, width: this._w, height: this._h }; }
}

// ---- tynkäsivu -------------------------------------------------------------------------------------------------------------------
const elementti = koko => ({ style: {}, dataset: {}, children: [], clientWidth: koko[0], clientHeight: koko[1], parentNode: { insertBefore() {} }, append() {}, appendChild() {}, insertBefore() {}, remove() {}, setAttribute() {}, removeAttribute() {}, addEventListener() {}, removeEventListener() {},
  querySelector: () => null, querySelectorAll: () => [], contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0, width: koko[0], height: koko[1] }), classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, getContext: () => null, blur() {}, focus() {} });
const vaiti = nimi => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => NaN : k === 'then' ? undefined : vaiti(nimi + '.' + String(k))), apply: () => undefined });   // hotellin olion osa, jota tynkä ei tarvitse

// Hotellin kalusteen visualisointi: sama rajapinta kuin FurnitureAnimatedVisualization (main-live), kuvat annetusta lajista
class Visualisointi {
  initialize(data) { this._data = data; this._animatedLayerCount = 1; this.ruutu = 0; this.updateSpriteCounter = 0; this.sprites = []; return true; }
  update(geo) {
    const o = this.object, laji = this._data, d = laji.getValidDirection(geo.scale, (((o.getDirection().x - (geo.direction.x + 135)) % 360) + 360) % 360), avain = o.getState(0) + '|' + d, ruudut = laji.liikkuu || 1;
    const kerrokset = laji.kuvat[avain + '|' + this.ruutu % ruudut] || laji.kuvat[avain] || []; if (this.avain !== avain || laji.liikkuu) { this.updateSpriteCounter++; this.avain = avain; }
    this.sprites = kerrokset.map(k => ({ visible: true, alpha: 255, color: 0xffffff, blendMode: 'normal', flipH: false, flipV: false, name: k.nimi || 'x', offsetX: k.x, offsetY: k.y, relativeDepth: k.syv || 0, texture: k.tekstuuri || (k.tekstuuri = { source: { resource: k.c, resolution: 1 }, frame: { x: 0, y: 0, width: k.c.width, height: k.c.height } }) }));
    this.ruutu++; const loppu = this.ruutu >= ruudut; this._animationData = { animationOver: !laji.liikkuu, getLastFramePlayed: () => loppu };
  }
  dispose() {}
}

async function avaa({ puu, esineet, koko = [900, 700], vanhaNappi = false, rakennus = [] }) {   // rakennus = testin lajit, jotka lisätään rakennuspalikoiden luetteloon
    // vanhaNappi = sivu, jolla nappi on ajalta ennen liikkuvia kappaleita (nappi päivittyy vasta sivun latauksessa, näkymä joka avauksessa)
  const lue = p => fs.readFileSync(path.join(puu, p), 'utf8'), pyynnot = [], ennen = {}, virheloki = [];
  let kello = 1000, valitys = []; const kehykset = [];
  const HUONE = 1, geo = { scale: 64, direction: { x: -135 } }, luoOlio = q => {
    const suunnat = q.kuvat.suunnat, model = { updateCounter: 1, getValue: k => ({ furniture_type_id: q.typeId, furniture_size_x: q.kuvat.sx || 1, furniture_size_y: q.kuvat.sy || 1, furniture_size_z: q.kuvat.sz, furniture_allow_walk: 0 })[k] };
    const o = { id: q.id, type: q.nimi, model, updateCounter: 1, getLocation: () => ({ x: q.x, y: q.y, z: q.z }), getDirection: () => ({ x: q.suunta * 45 }), getState: () => q.tila };
    const V = o.visualization = new Visualisointi(); V.asset = {}; V.object = o;
    if (!q.kuvat.data) q.kuvat.data = Object.assign({}, q.kuvat, { getValidDirection: (s, a) => { const d = Math.round(((a % 360) + 360) % 360 / 45) % 8; let paras = suunnat[0], ero = 99; for (const v of suunnat) { const e = Math.min((v - d + 8) % 8, (d - v + 8) % 8); if (e < ero) { ero = e; paras = v; } } return paras; } });
    V.initialize(q.kuvat.data); V.update(geo); return o;
  }, oliot = esineet.map(luoOlio);
  // hotellin suunta 0..7 -> kopion geometria antaa saman suunnan (näkymän paivitaKopio)
  const e = new Proxy({ activeRoomId: HUONE, getRoomObjects: (h, laji) => (laji === 10 ? oliot : []), getRoomObject: (h, id) => oliot.find(o => o.id === id) || null, getRoomInstanceGeometry: () => geo,
    getFurnitureStackingHeightMap: () => ({ width: Math.max(...esineet.map(q => q.x)) + 3, height: Math.max(...esineet.map(q => q.y)) + 3 }), getRoomInstanceRenderingCanvas: () => null, objectEventHandler: null, events: { addEventListener() {}, removeEventListener() {} } }, { get: (t, k) => (k in t ? t[k] : vaiti('e.' + String(k))) });
  const kanvas = Object.assign(new Kangas(1, 1), { parentNode: { insertBefore() {} } }), dokumentti = { hidden: false, activeElement: null, body: elementti(koko), documentElement: elementti(koko), createElement: n => (n === 'canvas' ? new Kangas() : elementti(koko)), querySelector: () => kanvas, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, exitPointerLock() {} };
  const TYHJA = { avain: () => 'a', tasot: () => [], taustavari: () => 0, seinaesineet: () => [] };
  const globaalit = { document: dokumentti, NitroDevTools: { roomEngine: e }, __mc3dPohja: 'puu/', devicePixelRatio: 1, innerWidth: koko[0], innerHeight: koko[1], matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }), addEventListener() {}, removeEventListener() {}, localStorage: { getItem: () => null, setItem() {} },
    ImageData: class { constructor(data, w, h) { Object.assign(this, { data, width: w, height: h }); } }, HTMLElement: class {}, Worker: undefined, ResizeObserver: class { observe() {} disconnect() {} }, MutationObserver: class { observe() {} disconnect() {} }, requestAnimationFrame: f => { kehykset.push(f); return kehykset.length; }, cancelAnimationFrame() {}, kupla3d: undefined, kupla3dHuone: undefined,
    fetch: async osoite => { const p = osoite.replace('puu/', ''); pyynnot.push(p); if (!fs.existsSync(path.join(puu, p))) return { ok: false, status: 404 }; let t = lue(p);
      if (p.endsWith('1167-3d-three.js')) t += '\n;(typeof exports!=="undefined"?exports:THREE).WebGLRenderer=class{constructor(){this.domElement=document.createElement("canvas");this.capabilities={maxTextureSize:8192};this.info={render:{},memory:{}};}setPixelRatio(){}setSize(){}render(){}dispose(){}forceContextLoss(){}};';
      if (p.endsWith('3d-huone.js')) t = 'const M=(function(){' + t + '\n})();return Object.assign({},M,{luo:y=>M.luo(Object.assign({},y,{lahde:window.__tyhjaHuone}))});';
      if (p.endsWith('3d-kalusteet-muodot.json') && rakennus.length) { const m = JSON.parse(t); m.rakennus = [...(m.rakennus || []), ...rakennus]; t = JSON.stringify(m); }
      if (p.endsWith('1167-3d-nakyma.js')) t = 'ymparisto=window.__tarkkaile(ymparisto);' + t;
      return { ok: true, text: async () => t }; }, __tyhjaHuone: TYHJA, __tarkkaile: y => Object.assign({}, y, { kalusteet: a => { let k = y.kalusteet(a); if (vanhaNappi) k = { piirra: k.piirra, tila: k.tila, sulje: k.sulje }; valitys = Object.keys(k); return k; } }) };
  globaalit.window = globalThis;
  for (const k in globaalit) { ennen[k] = Object.getOwnPropertyDescriptor(globalThis, k); Object.defineProperty(globalThis, k, { value: globaalit[k], configurable: true, writable: true }); }
  const oikeaKello = performance.now, virhe = console.error, varoitus = console.warn; performance.now = () => kello; console.error = (...q) => virheloki.push(q.map(String).join(' ')); console.warn = (...q) => virheloki.push(q.map(String).join(' '));
  const intervalli = globalThis.setInterval; globalThis.setInterval = () => 0;
  const sulje = () => { if (nakyma) nakyma.sulje(); performance.now = oikeaKello; console.error = virhe; console.warn = varoitus; globalThis.setInterval = intervalli; for (const k in ennen) { if (ennen[k]) Object.defineProperty(globalThis, k, ennen[k]); else delete globalThis[k]; } };
  let nakyma = null;
  try {
    new Function(lue('kayttajat/kp/3d-nappi.user.js'))();
    nakyma = await globalThis.kupla3d.avaa(); if (!nakyma) throw new Error('näkymä ei auennut: ' + globalThis.kupla3d.virhe + ' ' + virheloki.join(' / ') + ' haetut: ' + pyynnot.join(', '));
  } catch (x) { sulje(); throw x; }
  // yksi kehys: hotellin oma piirto (animaatio etenee), sitten näkymän kehys; vuoro ajastimille (kappaleiden laskenta)
  const askel = async () => { kello += 300; for (const o of oliot) o.visualization.update(geo); for (const f of kehykset.splice(0)) f(); await new Promise(r => setTimeout(r, 0)); };
  const valmiiksi = async () => { for (let n = 0; n < 3;) { await askel(); n = (nakyma.kappaleet() || {}).jonossa ? 0 : n + 1; } };   // jono tyhjä kolmella peräkkäisellä kehyksellä: tiedostot haettu, lajit laskettu, huone rakennettu niistä
  return { nakyma, askel, valmiiksi, sulje, virheloki, oliot, esine: id => esineet.find(q => q.id === id), lisaa: q => { esineet.push(q); oliot.push(luoOlio(q)); }, kuva: q => piirra(nakyma, q), verkot: () => verkot(nakyma), valitys: () => valitys };
}

// ---- kuva näkymän verkosta: varjostimien palikka ja levyt laskettuna prosessorilla ---------------------------------------------------
const verkot = nakyma => { const v = nakyma.vertailu(), ulos = []; v.scene.traverseVisible(m => { const g = m.geometry && m.geometry.attributes, k = m.material && m.material.uniforms && m.material.uniforms.kaista; if (!g || !m.material.uniforms || k && k.value > 1) return; if (g.kulma || g.normaali) ulos.push({ m, g, laji: g.kulma ? 'kuva' : 'kappale' }); }); return ulos; };
function piirra(nakyma, { kulma = Math.PI / 4, korkeus = Math.PI / 6, kohde, etaisyys = 200, w = 900, h = 700, skaala = 1, tausta = [154, 152, 98] }) {
  const { ZS } = nakyma.vertailu(), data = new Uint8ClampedArray(w * h * 4), Z = new Float64Array(w * h).fill(Infinity), nro = new Int32Array(w * h).fill(-1); for (let i = 0; i < w * h; i++) data.set([...tausta, 255], i * 4);
  // kamera kaukana kohteesta; skaala = kuvan pikseliä hotellin pikseliä kohti kohteen kohdalla. Akselit puristetussa avaruudessa kuten näkymässä.
  const c = Math.cos(korkeus), s = Math.sin(korkeus), F = [Math.cos(kulma) * c, s, Math.sin(kulma) * c], R = [Math.sin(kulma), 0, -Math.cos(kulma)], Y = [-Math.cos(kulma) * s, c, -Math.sin(kulma) * s];
  const E = [kohde[0] + F[0] * etaisyys, kohde[1] + F[1] * etaisyys / ZS, kohde[2] + F[2] * etaisyys], f = skaala * 32 * Math.SQRT2 * etaisyys, SN = Math.tan(Math.PI / 6) / ZS, VARA = 0.15, NOJA = 16 * Math.SQRT2 / 32;
  const katso = p => { const d = [p[0] - E[0], (p[1] - E[1]) * ZS, p[2] - E[2]], z = -(d[0] * F[0] + d[1] * F[1] + d[2] * F[2]); return [w / 2 + (d[0] * R[0] + d[1] * R[1] + d[2] * R[2]) / z * f, h / 2 - (d[0] * Y[0] + d[1] * Y[1] + d[2] * Y[2]) / z * f, z]; };
  const siirra = (p, k) => p.map((v, i) => v + (E[i] - v) * k), katse = [F[0], F[1], F[2]];
  verkot(nakyma).forEach(({ m, g, laji }, mi) => {
    const tex = m.material.uniforms.map.value.image, W = tex.width, H = tex.height, D = tex.data, P = g.position.array, U = g.uv.array, I = m.geometry.index.array, n = P.length / 3, kaista = m.material.uniforms.kaista ? m.material.uniforms.kaista.value : 0, S = new Array(n);
    for (let i = 0; i < n; i++) {
      let p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
      if (laji === 'kuva') {
        const K = g.kulma.array, x = K[i * 4], y = K[i * 4 + 1], z = K[i * 4 + 2], e = K[i * 4 + 3]; p = [p[0] + R[0] * x - R[2] * z, p[1] + y, p[2] + R[2] * x + R[0] * z];
        const k = [E[0] - p[0], E[1] - p[1], E[2] - p[2]]; let q = e / Math.hypot(k[0], k[2]); if (e < 0 && k[1] > 0) q = Math.max(q, -0.98 * Math.max(0, y - VARA) / k[1]); p = siirra(p, Math.min(q, 0.9));
      } else {
        if (g.suunta) { const a = Math.hypot(g.suunta.array[i * 3], g.suunta.array[i * 3 + 1]); if (a) { const su = [g.suunta.array[i * 3], g.suunta.array[i * 3 + 1], g.suunta.array[i * 3 + 2]], o = Math.max(-1, Math.min(1, 3 * (katse[0] * su[0] + katse[2] * su[1]) / a * katse[1])); if (a > 1.5 && o < 0 || su[2] * (su[0] * katse[2] - su[1] * katse[0]) / a < -0.382683 * Math.hypot(katse[0], katse[2])) { S[i] = null; continue; } p = p.map((v, j) => v + (g.taka.array[i * 3 + j] - v) * (1 - o) / 2); } }
        const nousu = g.nousu ? g.nousu.array[i] : 0, k = [E[0] - p[0], E[1] - p[1], E[2] - p[2]]; if (nousu > 0 && k[1] > 0) p = siirra(p, Math.min(nousu / k[1], nousu / (Math.hypot(k[0], k[2]) * SN), 0.9));
      }
      S[i] = katso(p);
    }
    const etu = m.material.side === 0;   // THREE.FrontSide
    for (let t = 0; t < I.length; t += 3) {
      const [i, j, k] = [I[t], I[t + 1], I[t + 2]], A = S[i], B = S[j], C = S[k]; if (!A || !B || !C) continue;
      const det = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]); if (!det || etu && det > 0) continue;   // ruudun y alas: etupuoli kiertää vastapäivään
      for (let y = Math.max(0, Math.ceil(Math.min(A[1], B[1], C[1]) - 0.5)); y <= Math.min(h - 1, Math.max(A[1], B[1], C[1]) - 0.5); y++) for (let x = Math.max(0, Math.ceil(Math.min(A[0], B[0], C[0]) - 0.5)); x <= Math.min(w - 1, Math.max(A[0], B[0], C[0]) - 0.5); x++) {
        const px = x + 0.5, py = y + 0.5, b = ((px - A[0]) * (C[1] - A[1]) - (py - A[1]) * (C[0] - A[0])) / det, q = ((B[0] - A[0]) * (py - A[1]) - (B[1] - A[1]) * (px - A[0])) / det, a = 1 - b - q; if (a < -1e-9 || b < -1e-9 || q < -1e-9) continue;
        const iz = a / A[2] + b / B[2] + q / C[2], z = 1 / iz, o = y * w + x; if (z >= Z[o]) continue;
        const u = (a * U[i * 2] / A[2] + b * U[j * 2] / B[2] + q * U[k * 2] / C[2]) * z, v = (a * U[i * 2 + 1] / A[2] + b * U[j * 2 + 1] / B[2] + q * U[k * 2 + 1] / C[2]) * z, d = (Math.min(H - 1, Math.max(0, Math.floor(v * H))) * W + Math.min(W - 1, Math.max(0, Math.floor(u * W)))) * 4;
        if (D[d + 3] < (kaista === 0 ? 0.08 : 0.996) * 255) continue;
        Z[o] = z; nro[o] = mi * 1e6 + t / 3; data.set([D[d], D[d + 1], D[d + 2], 255], o * 4);
      }
    }
  });
  return { w, h, data, nro, Z };
}

module.exports = { avaa, Kangas, piirra, verkot };
