// Huone 1259: ajopeli huoneen omilla autoilla. Istu autoon ja paina WASD: juuri se auto lähtee, samassa huonenäkymässä.
//   Vain tämän selaimen piirtoa: huoneen autokalustetta ja istuvaa hahmoa siirretään clientin muistissa, ei paketteja hotellille.
//   Muiden selaimet siirtävät samat oliot oman palvelimen (WebSocket) sijainnin mukaan. Esc tai takaisin paikalle ajaminen palauttaa kaiken.
//   Huoneen ulkopuolinen maa ja puut ovat valeolioita (sama tapa kuin 1167-piirto.js). Vaatii 1259-sim.js:n ja 1259-piirto.js:n.
'use strict';
const HUONE = 1259;
const w = window;
const e = w.NitroDevTools && w.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
const Ajo = w.A1259, Piirto = w.A1259Piirto;
const t = (teksti, arvot) => (w.A1259Kieli ? w.A1259Kieli.t(teksti, arvot) : teksti);
if (!e || huone !== HUONE || !Ajo || !Piirto) return () => {};
if (w.a1259) w.a1259.pura();

const PALVELIMET = w.A1259_PALVELIMET || ['wss://49-12-45-218.sslip.io/ajo/1259/ws', 'wss://static.218.45.12.49.clients.your-server.de/ajo/1259/ws'];
const PAKETIT = '/nitro-assets/bundled/furniture2test1/';
const KUVAT = w.A1259_KUVAT || 'https://nipanii.github.io/huone-efektit/kuvat/1259/';   // osoite tai { lib: kuvan osoite }
const A = Ajo.ASETUS;
const LOHKO = 8;       // maan piirtopalan sivu ruutuina
const MUISTI = 110;    // näin monta maan kuvaa pidetään muistissa (2560 px leveä näkymä tarvitsee noin 60): yksi vie näytönohjaimelta noin 6 Mt
const RAKENNUS = 8;    // ms: näin kauan yhdessä kuvassa saa rakentaa näkyvissä olevaa puuttuvaa maata
const ETUKATEEN = 4;   // ms: ja näin kauan maata, jota ei vielä näy
const LEVOSSA = 10;    // ms: sama, kun kamera on paikallaan
const ENNAKKO = 64;    // ruutua: näin pitkältä tietä edestä maa rakennetaan valmiiksi (boostilla noin 2 s ajoa)
const POHJA = 32;      // karkean pohjakartan palan sivu ruutuina: pohja on aina tarkkojen palojen alla, joten ruutu ei jää tyhjäksi
const POHJAN_TARKKUUS = 1 / 4;   // pohjakartan pikseleitä yhtä maailman pikseliä kohti
const POHJAZOOM = .42;   // tätä pienemmällä zoomilla pelkkä pohjakartta riittää
const POHJAMUISTI = 60;  // pohjakartan paloja, noin 0,7 Mt kappale, pidetään muistissa koko radan ja sen ympäristön verran (2560 px näkymällä 321) ja näin monta lisää
const LATAUKSIA = 6;   // näin monta esinekuvaa ladataan taustalla yhtä aikaa
const BUDJETTI = 3;    // ms: näin kauan yhdessä kuvassa saa luoda tai poistaa maailman paloja
const REUNA = 96;      // piirtopalan ylimääräinen reuna pikseleinä: 3x3 tiepala yltää näin pitkälle
const YLA = 224;       // perusvara ylhäällä; palan omat korkeat puut (esim. dino_c15_tree7 -384, arbol2_h17_blas -499) kasvattavat varaa palakohtaisesti
const RAJAUS = 84;     // kuljettajan kuvasta jää näkyviin yläosa (pää ja ylävartalo), pikseleitä 130:stä
const TIE_ALLA = 20;   // huoneen maan ja tien suhteellinen syvyys: auton syvyys lasketaan sen takakulmasta, joten pitkä auto jää lähempänä olevia paloja taaemmas; 3 ei riittänyt pitkille autoille
const HIEKALLA = TIE_ALLA - .5;   // oman hiekkapalan edessä, autojen ja hahmojen takana
const POHJASYVYYS = 1060;   // pohjakartta kaikkien tarkkojen maan palojen takana: pala ja sen puut yltävät enintään noin 50 syvyyttä taaksepäin
const TAUSTA = 1000;    // maan suhteellinen syvyys: palan omien esineiden takana, mutta huoneen lattiatason edessä (muuten lattian reuna näkyy mustana viivana)

let suljettu = false;
const virheet = [];
const uusi = (leveys, korkeus) => { const c = document.createElement('canvas'); c.width = leveys; c.height = korkeus; return c; };
// crossOrigin: ilman sitä toisen osoitteen kuva ei kelpaa WebGL:lle, ja talo piirtyy mustana laatikkona
const lataaKuva = src => new Promise((ok, ei) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ei(new Error('kuva ' + src)); i.src = src; });
const virhe = (mika, err) => { virheet.push(mika + ' ' + (err && err.message)); console.warn('[ajopeli] ' + mika, err); };
const iso = (x, y) => [(x - y) * 32, (x + y) * 16];

// ---- esineiden kuvat: kalusteen oma Nitro-paketti
async function puraOsa(tavut) {
  const muoto = tavut[0] === 0x1f && tavut[1] === 0x8b ? 'gzip' : tavut[0] === 0x78 ? 'deflate' : 'deflate-raw';
  return new Uint8Array(await new Response(new Blob([tavut]).stream().pipeThrough(new DecompressionStream(muoto))).arrayBuffer());
}
async function lataaPaketti(lib) {
  const r = await fetch(PAKETIT + encodeURIComponent(lib) + '.nitro');
  if (!r.ok) throw new Error('paketti ' + lib + ' HTTP ' + r.status);
  const b = new Uint8Array(await r.arrayBuffer()), v = new DataView(b.buffer), osat = new Map();
  let p = 2;
  for (let i = 0; i < v.getUint16(0); i++) {
    const nl = v.getUint16(p); p += 2;
    const nimi = new TextDecoder().decode(b.subarray(p, p + nl)); p += nl;
    const n = v.getUint32(p); p += 4;
    osat.set(nimi.split('/').pop(), b.subarray(p, p + n)); p += n;
  }
  const jn = [...osat.keys()].find(k => k.endsWith('.json')), pn = [...osat.keys()].find(k => k.endsWith('.png'));
  const json = JSON.parse(new TextDecoder().decode(await puraOsa(osat.get(jn))));
  const osoite = URL.createObjectURL(new Blob([await puraOsa(osat.get(pn))], { type: 'image/png' }));
  try { return { json, kuva: await lataaKuva(osoite) }; } finally { URL.revokeObjectURL(osoite); }
}
const paketit = new Map(), kuvat = new Map(), suunnat = new Map(), viat = new Set();
let latauksia = 0;
const paketti = lib => { if (!paketit.has(lib)) paketit.set(lib, lataaPaketti(lib)); return paketit.get(lib); };
// valmis kuva { c, x0, y0 } tai null, kunnes lataus on valmis
function hae(lib, suunta, tila = 0) {
  const k = lib + ':' + suunta + ':' + tila;
  if (!kuvat.has(k)) {
    kuvat.set(k, null); latauksia++;
    const talo = Ajo.LISTA.talot[lib];
    (talo ? lataaKuva(typeof KUVAT === 'string' ? KUVAT + lib + '.png' : KUVAT[lib]).then(i => {
      const c = uusi(i.width, i.height); c.getContext('2d').drawImage(i, 0, 0); kuvat.set(k, { c, pinta: c, x0: talo.x0, y0: talo.y0 });
    }) : paketti(lib).then(({ json, kuva }) => {
      const s = Piirto.suunnitelma(json, { suunta, vari: 0, tila });
      if (!s.rajat) throw new Error('ei kuvaa');
      const c = uusi(1, 1); Piirto.piirra(c, kuva, s);
      // maapalalle myös kuva ilman takimmaista kerrosta: kaksikerroksisen kaluston (hiekka) takimmainen kerros on pelkkä ääriviiva
      let pinta = c;
      if (s.kerrokset.length > 1) { pinta = uusi(1, 1); Piirto.piirra(pinta, kuva, { rajat: s.rajat, kerrokset: s.kerrokset.slice(1) }); }
      kuvat.set(k, { c, pinta, x0: s.rajat.x0, y0: s.rajat.y0 });
    })).catch(err => { viat.add(k); virhe(k, err); }).finally(() => { latauksia--; });
  }
  return kuvat.get(k);
}
// maiseman kuva: ladattu, tyhjä (lataus epäonnistui) tai null (kesken)
const TYHJA = { c: uusi(1, 1), pinta: uusi(1, 1), x0: 0, y0: 0, vari: 'transparent' };
const maisema = (lib, suunta, tila) => hae(lib, suunta, tila) || (viat.has(lib + ':' + suunta + ':' + tila) ? TYHJA : null);
// koko radan esinekuvat taustalla valmiiksi, lähtöpaikan alueet ensin
const latausjono = (() => {
  const l = [], on = new Set(), lisaa = (q, suunta) => { if (!q || !q.lib) return; const t = [q.lib, suunta, q.tila || 0], k = t.join(':'); if (!on.has(k)) { on.add(k); l.push(t); } };
  const T = Ajo.LISTA.tie;
  for (const q of Object.values(Ajo.LISTA.maa)) lisaa(q, 0);
  for (const d of [0, 2]) lisaa(T.pala, d);
  for (const d of [0, 2, 4, 6]) { lisaa(T.kaarre, d); lisaa(T.sisakaarre, d); }
  const n = Ajo.KARTTA.length, alueet = Ajo.KARTTA.map((a, i) => ({ a, m: Math.min(i, n - i) })).sort((a, b) => a.m - b.m).map(q => q.a);
  for (const a of [...alueet, Ajo.SEKA]) {
    for (const q of [].concat(a.reuna || [])) lisaa(q, 0);
    for (const q of [...(a.hajonta || []), ...(a.esineet || [])]) lisaa(q, q.suunta || 0);
  }
  return l;
})();
const TALOT = Ajo.KARTTA.flatMap(a => (a.esineet || []).filter(q => Ajo.LISTA.talot[q.lib]).map(q => ({ q, nimi: 'puu:' + q.x + ',' + q.y, m: Ajo.LISTA.talot[q.lib], syvyys: -(q.koko[0] + q.koko[1] - 2) / 2 * Math.SQRT1_2 / 2 })));   // syvyys jalanjäljen keskeltä: talon edessä oleva auto eteen, takana oleva taakse
function esilataa() { while (latausjono.length && latauksia < LATAUKSIA) hae(...latausjono.shift()); }
// auton omat kuvasuunnat (clientin kalusteella vain ne)
function libSuunnat(lib) {
  if (!suunnat.has(lib)) {
    suunnat.set(lib, null);
    paketti(lib).then(({ json }) => {
      const v = (json.visualizations || []).find(q => q.size === 64);
      suunnat.set(lib, Object.keys((v && v.directions) || {}).map(Number));
    }).catch(err => virhe('suunnat ' + lib, err));
  }
  return suunnat.get(lib);
}
// takakuvallisen auton takasuunta; F1-kalusteen oma suunta 0 on kuva keulasta (sama kuin suunta 4), joten kuvan olemassaolo ei riitä
const takana = (lib, d) => (d === 0 || d === 6) && Ajo.TAKAKUVAT.includes(lib);
const etuSuunta = (lib, d) => { const q = (d + 4) % 8, s = libSuunnat(lib); return s && s.includes(q) ? q : d; };
// -> { d: kalusteelle annettava suunta, oma: oma kuva { c, x0, y0 } tai null }. Vinosuunta ilman omaa kuvaa = lähin suora suunta
function autonSuunta(lib, d) {
  if (d % 2) { const v = vinoKuva(lib, d); if (v) return { d: 2, oma: v, vino: true }; d = (d + 7) % 8; }
  const s = libSuunnat(lib);
  if (!s || !s.length || (s.includes(d) && !takana(lib, d))) return { d, oma: null };
  return { d: etuSuunta(lib, d), oma: takaKuva(lib, d) };   // ilman omaa kuvaa auto näyttää peruuttavan
}
// vinokuvat: Ajo.VINOT[lib] = { suunta: [x, y] }, kuvan vasen yläkulma auton jalanjäljen keskipisteestä; suunta 5 on tarvittaessa suunnan 1 peilikuva
const vinot = new Map();
function vinoKuva(lib, d) {
  const v = (Ajo.VINOT || {})[lib]; if (!v) return null;
  const peili = d === 5 && !v[5], q = peili ? 1 : d; if (!v[q]) return null;
  const k = lib + ':' + d;
  if (!vinot.has(k)) {
    vinot.set(k, null);
    const nimi = lib + '_' + q, im = new Image(); im.crossOrigin = 'anonymous';
    im.onload = () => {
      const c = uusi(im.width, im.height), g = c.getContext('2d');
      if (peili) { g.translate(im.width, 0); g.scale(-1, 1); }
      g.drawImage(im, 0, 0); vinot.set(k, { c, x0: peili ? -v[q][0] - im.width : v[q][0], y0: v[q][1] });
    };
    im.onerror = () => virhe('vinokuva', new Error(nimi));
    im.src = typeof KUVAT === 'string' ? KUVAT + nimi + '.png' : KUVAT[nimi];
  }
  return vinot.get(k);
}
// kuvan peittävien pikseleiden rajat (varjo ei ole mukana)
function peittoRajat(c) {
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, x1 = 0, y1 = 0;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] === 255) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y1 = Math.max(y1, y + 1); }
  return { kx: (x0 + x1) / 2, ala: y1 };
}
const takat = new Map(), takakuvat = new Map();
// takakuva asemoituna vastakkaisen suunnan oman kuvan pyörien (alareunan) ja keskilinjan mukaan; suunta 0 = suunnan 6 peilikuva
function takaKuva(lib, d) {
  if (!takana(lib, d)) return null;
  const k = lib + ':' + d;
  if (takakuvat.has(k)) return takakuvat.get(k);
  const oma0 = d === 0 && Ajo.OMA_0.includes(lib), nimi = lib + (oma0 ? '_0' : '_6');
  if (!takat.has(nimi)) {
    takat.set(nimi, null);
    const im = new Image(); im.crossOrigin = 'anonymous';
    im.onload = () => takat.set(nimi, im); im.onerror = () => virhe('takakuva', new Error(nimi));
    im.src = (typeof KUVAT === 'string' ? KUVAT + nimi + '.png' : KUVAT[nimi]);
  }
  const im = takat.get(nimi), ref = hae(lib, etuSuunta(lib, d), 0);
  if (!im || !ref) return null;
  const c = uusi(im.width, im.height), g = c.getContext('2d');
  if (d === 0 && !oma0) { g.translate(im.width, 0); g.scale(-1, 1); }
  g.drawImage(im, 0, 0);
  const a = peittoRajat(ref.c), b = peittoRajat(c);
  const oma = { c, x0: ref.x0 + Math.round(a.kx - b.kx), y0: ref.y0 + a.ala - b.ala };
  takakuvat.set(k, oma);
  return oma;
}

// ---- huone ja hahmot (luku)
const sessio = () => { const sm = e._roomSessionManager; return sm && sm.getSession && sm.getSession(HUONE); };
const kayttaja = i => { const s = sessio(); return s && s.userDataManager ? s.userDataManager.getUserDataByIndex(i) : null; };
const omaIndeksi = () => { const s = sessio(); const i = s && s.ownRoomIndex; return i != null && i >= 0 ? i : null; };
const hahmoOlio = i => (i == null ? null : e.getRoomObject(HUONE, i, 100));
const arvo = (o, n) => (o && o.model ? o.model.getValue(n) : null);
const suuntaNyt = o => Ajo.mod(Math.round(o.getDirection().x / 45), 8);
const paikkaNyt = o => { const l = o.getLocation(); return { x: l.x, y: l.y, z: l.z, d: suuntaNyt(o) }; };   // kopio: getLocation palauttaa elävän olion
const muualla = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) > 0.001;   // eri ruudussa; pelkkä kääntyminen ei ole lähtemistä
const sama = (a, b) => Math.abs(a.x - b.x) < 0.001 && Math.abs(a.y - b.y) < 0.001 && Math.abs(a.z - b.z) < 0.001 && a.d === b.d;
let Vektori = null;
function V(x, y, z) {
  if (!Vektori) {
    const o = (e.getRoomObjects(HUONE, 10) || [])[0] || (e.getRoomObjects(HUONE, 100) || [])[0];
    Vektori = o.getLocation().constructor;
  }
  return new Vektori(x, y, z);
}
// auton koko ruutuina suunnalle d (clientin koko on suunnille 0 ja 4)
const koko = (pohja, d) => (d % 4 === 2 ? [pohja[1], pohja[0]] : pohja);
function huoneenAutot(libit = Ajo.ISTUTTAVAT) {
  const ulos = [];
  for (const o of e.getRoomObjects(HUONE, 10) || []) {
    const lib = String(o.type || '').split('*')[0];
    if (!libit.includes(lib)) continue;
    const pohja = [Number(arvo(o, 'furniture_size_x')) || 1, Number(arvo(o, 'furniture_size_y')) || 1];
    const s = siirretyt.get(o), p = s ? s.koti : paikkaNyt(o), [fx, fy] = koko(pohja, p.d);
    ulos.push({ o, id: o.id, lib, pohja, koti: p, cx: p.x + (fx - 1) / 2, cy: p.y + (fy - 1) / 2, fx, fy });
  }
  return ulos;
}
// auto, jonka omalla ruudulla oma hahmo istuu (viereisellä penkillä istuja ei lähde vahingossa ajamaan)
function istuttuAuto() {
  const o = hahmoOlio(omaIndeksi()); if (!o || hotellinAsento(o) !== 'sit') return null;
  const l = o.getLocation();
  let paras = null, pienin = Infinity;
  for (const a of huoneenAutot()) {
    const dx = Math.max(a.koti.x - l.x, 0, l.x - (a.koti.x + a.fx - 1)), dy = Math.max(a.koti.y - l.y, 0, l.y - (a.koti.y + a.fy - 1));
    if (dx >= 0.5 || dy >= 0.5) continue;
    const ero = Math.hypot(a.cx - l.x, a.cy - l.y);
    if (ero < pienin) { pienin = ero; paras = a; }
  }
  return paras;
}

// ---- huoneen olioiden siirto (vain clientin muistissa) ja palautus
// hahmon pään suunta on oma arvonsa: ilman tätä pää jää katsomaan sinne, minne hotelli sen käänsi
const kaannaPaa = (o, d) => { const a = arvo(o, 'head_direction'); if (a !== undefined && a !== null && a !== d * 45) o.model.setValue('head_direction', d * 45); };
const siirretyt = new Map();   // olio -> { koti, asetettu }
// palauttaa true, jos palvelin ehti siirtää oliota muualle kuin kotipaikalle edellisen siirron jälkeen
function siirra(o, x, y, z, d) {
  let s = siirretyt.get(o), muutti = false;
  const nyt = paikkaNyt(o);
  if (!s) siirretyt.set(o, s = { koti: nyt, asetettu: nyt });
  else if (!sama(nyt, s.asetettu) && !sama(nyt, s.koti)) { s.koti = nyt; muutti = true; }
  o.setLocation(V(x, y, z)); o.setDirection(V(d * 45, 0, 0));
  s.asetettu = paikkaNyt(o); kaannaPaa(o, d);
  return muutti;
}
function palauta(o) {
  riisuAuto(o); palautaAsento(o);
  const s = siirretyt.get(o); if (!s) return;
  siirretyt.delete(o);
  if (sama(paikkaNyt(o), s.asetettu)) { o.setLocation(V(s.koti.x, s.koti.y, s.koti.z)); o.setDirection(V(s.koti.d * 45, 0, 0)); kaannaPaa(o, s.koti.d); }
}

// ---- piirtokoukut: clientin oman update-kutsun jälkeen
const koukut = new Map();   // visualization -> { alku, oma, jalki }
function koukuta(vis, jalkeen) {
  let k = koukut.get(vis);
  if (k) { k.jalki = jalkeen; k.seis = false; return; }
  if (!vis || typeof vis.update !== 'function') return;
  k = { alku: vis.update, jalki: jalkeen };
  k.oma = function (geometry, ...muut) {
    const scale = (geometry && geometry.scale) || 64;
    if (!k.seis || k.scale !== scale) k.alku.call(this, geometry, ...muut);
    if (k.jalki && (!k.seis || k.scale !== scale)) { try { k.seis = k.jalki(this, scale) === true; k.scale = scale; } catch (err) { virhe('koukku', err); k.jalki = null; } }
  };
  vis.update = k.oma; koukut.set(vis, k);
}
function irrota(vis) {
  const k = koukut.get(vis); if (!k) return;
  k.jalki = null;
  if (vis.update === k.oma) vis.update = k.alku;
  koukut.delete(vis);
}
const paivitetty = (vis, s) => { if (s.increaseUpdateCounter) s.increaseUpdateCounter(); if (vis.updateSpriteCounter !== undefined) vis.updateSpriteCounter++; };
let Tekstuuri = null;
const tekstuurit = new Map();   // kanvas -> { skaala: tekstuuri }; pixi pitää kanvaksen elossa, kunnes tekstuuri tuhotaan, joten purku vapauttaa kaikki
function tekstuuri(vis, c, scale) {
  if (!Tekstuuri) { const s = vis.sprites[0], t = s && s.texture && s.texture.constructor; if (!t || typeof t.from !== 'function') return null; Tekstuuri = t; }
  let omat = tekstuurit.get(c); if (!omat) tekstuurit.set(c, omat = {});
  if (!omat[scale]) {
    let k = c;
    if (scale !== 64) { k = uusi(Math.max(1, Math.round(c.width * scale / 64)), Math.max(1, Math.round(c.height * scale / 64))); const x = k.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(c, 0, 0, k.width, k.height); }
    const t = omat[scale] = Tekstuuri.from(k);
    if (c.tarkkuus) { t.source.resolution = c.tarkkuus; t.update(); }   // karkea kuva piirtyy täyteen kokoonsa
  }
  return omat[scale];
}
// vaihtaa olion ensimmäisen spriten kuvan ja piilottaa muut; ox, oy pikseleitä skaalassa 64
function vaihdaKuva(vis, scale, c, ox, oy, syvyys) {
  const s = vis.sprites && vis.sprites[0]; if (!s) return false;
  const t = tekstuuri(vis, c, scale); if (!t) return false;
  const x = Math.round(ox * scale / 64), y = Math.round(oy * scale / 64);
  // clientin peilaus pois (suunnan 4 sprite on flipH): muuten oma kuva piirtyisi peilattuna offsetX:stä vasemmalle, auton leveyden verran sivuun kuskista
  if (s.texture !== t || s.offsetX !== x || s.offsetY !== y || !s.visible || s.flipH || s.flipV || (syvyys !== undefined && s.relativeDepth !== syvyys)) {
    s.flipH = false; s.flipV = false;
    s.texture = t; s.offsetX = x; s.offsetY = y; s.visible = true; if (syvyys !== undefined) s.relativeDepth = syvyys;
    paivitetty(vis, s);
  }
  for (let i = 1; i < vis.sprites.length; i++) { const q = vis.sprites[i]; if (q && q.visible) { q.visible = false; paivitetty(vis, q); } }
  return true;
}

// ---- auton kuvan vaihto omaan takakuvaan ja takaisin
const autokuvat = new Map();   // kalu-olio -> { oma, vis, alku: clientin omat spritet ennen vaihtoa }
function pueAuto(o, oma) {
  const vis = o.visualization; if (!vis) return;
  let k = autokuvat.get(o);
  if (k && k.oma === oma) return;
  if (!k) autokuvat.set(o, k = { alku: new Map(), omat: new Set() });
  k.oma = oma; k.vis = vis;
  koukuta(vis, (v, scale) => {
    const t = tekstuuri(v, k.oma.c, scale); if (!t) return;
    k.omat.add(t);
    for (const q of v.sprites) if (q && !k.omat.has(q.texture)) k.alku.set(q, { flipH: q.flipH, flipV: q.flipV, texture: q.texture, offsetX: q.offsetX, offsetY: q.offsetY, visible: q.visible });
    vaihdaKuva(v, scale, k.oma.c, k.oma.x0, k.oma.y0, k.oma.syvyys);
    if (o.id < 0) for (const q of v.sprites) if (q) q.skipMouseHandling = true;   // valikkoautoa ei voi klikata: hotelli ei tunne sitä
  });
  // heti samassa ruudussa kuin paikka ja suunta: clientin seuraavaan päivitykseen asti näkyisi vanha kuva uudessa paikassa
  const koukku = koukut.get(vis); if (koukku && koukku.jalki) koukku.jalki(vis, koukku.scale || 64);
}
function riisuAuto(o) {
  const k = autokuvat.get(o); if (!k) return;
  autokuvat.delete(o);
  if (k.vis) irrota(k.vis);
  for (const [q, v] of k.alku) { Object.assign(q, v); paivitetty(k.vis, q); }
}

// ---- kuljettaja: oman tai toisen istuvan hahmon yläosa auton päällä
const kuskikuvat = new Map();
function kuskiKuva(figure, d) {
  const k = figure + ':' + d;
  if (!kuskikuvat.has(k)) {
    kuskikuvat.set(k, null);
    lataaKuva('/avatarimage?figure=' + encodeURIComponent(figure) + '&size=m&direction=' + d + '&head_direction=' + d + '&action=sit')
      .then(im => { const c = uusi(im.width, RAJAUS); c.getContext('2d').drawImage(im, 0, 0); kuskikuvat.set(k, c); }, err => { virhe('kuski', err); setTimeout(() => kuskikuvat.delete(k), 5000); });   // uusi yritys, ettei kuski jää puuttumaan
  }
  return kuskikuvat.get(k);
}
// matkustajan ikkuna umpiautoissa (suunta 2, suunta 4 peilinä): x = kuvan keskikohta, y = kuvan yläreuna auton keskipisteeseen nähden
const KYYTI = {
  val_c22_punkvan: [[-16, -61], [4, -51], [18, -21], [-16, -36]],
  val_c22_beachvan: [[-16, -61], [4, -51], [18, -21], [-16, -36]],
  hween_c25_retrocar1: [[-48, -65], [-29, -56], [-29, -33], [-48, -43]],
  hween_c25_ambulance: [[-10, -58], [3, -51], [15, -30], [15, -22], [-10, -33]],
};
// -> kuskin paikan muotoinen { x, y, ikkuna }, siirtymä kuvalle, tai null = matkustajaa ei näy tästä suunnasta
function kyytiPaikka(lib, autonD, kuski, nro) {
  const ikk = KYYTI[lib];
  // avoimet autot: kuskin vierelle takavasemmalle
  if (!ikk) return kuski && { ...kuski, sx: -30 * nro, sy: -8 * nro };
  if (autonD !== 2 && autonD !== 4) return null;   // takaa katsottuna umpikorin matkustaja on piilossa
  const m = autonD === 4 ? -1 : 1, ikkuna = ikk.map(([x, y]) => [m * x, y]), xs = ikkuna.map(p => p[0]);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: Math.min(...ikkuna.map(p => p[1])) - 31, ikkuna, sx: 0, sy: 0 };
}
const kuskit = new Map();   // hahmo-olio -> { d, figure, alku: clientin omat spritet ennen vaihtoa }
// kuskin kuva auton suunnassa: rajattu ikkunaan tai oven yläpuolelle; null = lataamatta, { c: null } = piilossa
const rajatut = new Map();
function kuskiAutossa(figure, lib, autonD, paikkaNro = 0) {
  if (autonD % 2 && !vinoKuva(lib, autonD)) autonD = puoli(autonD);   // ilman vinokuvaa auto näkyy suorassa suunnassa
  const kuski = Ajo.kuskiPaikka(lib, autonD), p = paikkaNro ? kyytiPaikka(lib, autonD, kuski, paikkaNro) : kuski;
  if (!p) return { c: null };
  const k = figure + ':' + lib + ':' + autonD + ':' + paikkaNro;
  if (!rajatut.has(k)) {
    const im = kuskiKuva(figure, autonD); if (!im) return null;
    const vasen = p.x - im.width / 2, c = uusi(im.width, im.height), g = c.getContext('2d');
    if (p.ikkuna) { g.beginPath(); p.ikkuna.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x - vasen, y - p.y)); g.closePath(); g.clip(); }
    g.drawImage(im, p.sx || 0, p.sy || 0);
    rajatut.set(k, { c, x: vasen, y: p.y });
  }
  return rajatut.get(k);
}
function puekuski(o, figure, lib, autonD, paikkaNro = 0) {
  const d = puoli(autonD);
  const vis = o.visualization; if (!vis) return;
  let k = kuskit.get(o);
  if (!k) kuskit.set(o, k = { alku: new Map(), omat: new Set() });
  k.figure = figure; k.lib = lib; k.d = autonD; k.vis = vis; k.paikkaNro = paikkaNro;
  koukuta(vis, (v, scale) => {
    const q = kuskiAutossa(k.figure, k.lib, k.d, k.paikkaNro);
    if (q && q.c) k.omat.add(tekstuuri(v, q.c, scale));
    // clientin omat arvot: ensimmäisellä kerralla ja aina kun client on itse piirtänyt näkyvän spriten uudelleen (ei meidän piilottamaa)
    for (const s of v.sprites) if (s && (!k.alku.has(s) || (s.visible && !k.omat.has(s.texture)))) k.alku.set(s, { flipH: s.flipH, flipV: s.flipV, texture: s.texture, offsetX: s.offsetX, offsetY: s.offsetY, visible: s.visible });
    // hahmo-olio on ruudun auton keskipisteen alapuolella (16 px)
    // kuva lataamatta tai umpinainen auto: clientin oma hahmo piiloon, ettei se istu tiellä auton edessä
    if (q && q.c) vaihdaKuva(v, scale, q.c, q.x, q.y - 16);
    else if (v.sprites.some(s => s.visible)) v.sprites.forEach(s => { if (s.visible) { s.visible = false; paivitetty(v, s); } });
  });
}
function riisu(o) {
  const k = kuskit.get(o); if (!k) return;
  kuskit.delete(o);
  if (k.vis) irrota(k.vis);
  for (const [s, v] of k.alku) { Object.assign(s, v); if (k.vis) paivitetty(k.vis, s); }
}

// ---- valeoliot: maan palat ja puut huoneen ulkopuolella
const valeet = new Map();   // avain -> { g, x, y, kuva, vis }
let seuraavaG = -730001;
// Jokainen uusi valeolio on clientille hahmo, jonka kuvan se piirtää näytönohjaimeen, eikä muisti vapaudu poistossa. Siksi vapautunut
// olio jää piilotettuna varastoon ja otetaan sieltä uudelleen; oma varasto joka syvyydelle, koska sprite muistaa syvyytensä.
const varasto = new Map();   // syvyys -> [{ g, vis }]
function vale(avain, x, y, kuva, syvyys) {
  let q = valeet.get(avain);
  if (!q) {
    const vapaa = (varasto.get(syvyys) || []).pop();
    uusiaOlioita = true;
    valeet.set(avain, q = { g: vapaa ? vapaa.g : seuraavaG--, x, y, syvyys, vis: null });
    const vanha = vapaa && e.getRoomObject(HUONE, q.g, 100);
    if (vapaa && (!vanha || vanha.visualization !== vapaa.vis)) irrota(vapaa.vis);
    if (vanha) vanha.setLocation(V(x, y, 0));
  }
  if (q.kuva !== kuva) { q.kuva = kuva; const k = q.vis && koukut.get(q.vis); if (k) k.seis = false; }   // kuva vaihtui samalla paikalla: pysähtynyt koukku piirtää sen
  let o = e.getRoomObject(HUONE, q.g, 100);
  if (!o) {
    const u = kayttaja(omaIndeksi());
    if (!e.addRoomObjectUser(HUONE, q.g, V(x, y, 0), V(90, 0, 0), 90, 1, (u && u.figure) || '')) return;
    o = e.getRoomObject(HUONE, q.g, 100);
  }
  if (!o || !o.visualization || o.visualization === q.vis) return;
  if (q.vis) irrota(q.vis);
  q.vis = o.visualization;
  // true = kuva on paikallaan eikä hahmoa tarvitse enää päivittää (ensimmäisellä kerralla spriteja ei vielä ole)
  koukuta(q.vis, (v, scale) => {
    const valmis = vaihdaKuva(v, scale, q.kuva.c, q.kuva.ox, q.kuva.oy, syvyys);
    const alfa = q.kuulto ? 110 : 255;
    for (const s of v.sprites) if (s) { s.skipMouseHandling = true; if (s.alpha !== alfa) { s.alpha = alfa; paivitetty(v, s); } }   // maa ja puut eivät ota klikkauksia
    return valmis;
  });
}
// oman auton edessä oleva puu tai talo läpikuultavaksi, ettei auto katoa sen taakse
function kuultavat() {
  for (const [avain, q] of valeet) {
    if (!avain.startsWith('puu:') || !q.vis) continue;
    let k = false;
    if (ajo && (ajo.jalka || !Ajo.lentaa(ajo))) { const a = ajo.x - q.x, b = ajo.y - q.y, dx = (a - b) * 32 - q.kuva.ox, dy = (a + b) * 16 - 30 - q.kuva.oy; k = a + b < 0 && dx > -50 && dx < q.kuva.c.width + 50 && dy > -30 && dy < q.kuva.c.height + 30; }
    if (k === !!q.kuulto) continue;
    q.kuulto = k; const h = koukut.get(q.vis); if (h) h.seis = false;
  }
}
function poistaVale(avain) {
  const q = valeet.get(avain); if (!q) return;
  valeet.delete(avain);
  if (!q.vis) { poistaOlio(q); return; }
  const piilota = v => { for (const s of v.sprites) if (s && s.visible) { s.visible = false; paivitetty(v, s); } return true; };
  piilota(q.vis); koukuta(q.vis, piilota);
  if (!varasto.has(q.syvyys)) varasto.set(q.syvyys, []);
  varasto.get(q.syvyys).push({ g: q.g, vis: q.vis });
}
function poistaOlio(q) {
  if (q.vis) irrota(q.vis);
  try { e.removeRoomObjectUser(HUONE, q.g); } catch (err) { virhe('poisto', err); }
}
function tyhjennaVarasto() { for (const l of varasto.values()) l.forEach(poistaOlio); varasto.clear(); }

// ---- maailma huoneen ulkopuolella
const maailma = Ajo.luoMaailma(), lohkot = new Map(), maakuvat = new Map();
const lohko = (cx, cy) => { const k = cx + ',' + cy; if (!lohkot.has(k)) lohkot.set(k, maailma.lohko(cx, cy)); return lohkot.get(k); };
const H = Ajo.LISTA.huone;
const huoneessa = (x, y) => x >= H.x0 && x < H.x1 && y >= H.y0 && y < H.y1;
const N = A.lohko;
// palakohtainen yläreunan vara: korkeat reunapuut tarvitsevat enemmän kuin YLA (224), muut eivät
const reunaY0 = new Map([['xmas_c15_alpinetree', -160]]);
for (const a of [...Ajo.KARTTA, Ajo.SEKA]) for (const h of a.hajonta || []) if (h.kuva && !reunaY0.has(h.lib)) reunaY0.set(h.lib, h.kuva[1]);
const YLA_MAKSI = Math.max(YLA, ...[...reunaY0.values()].map(y => -y - 16));
const palanYlaMuisti = new Map();
function palanYla(px, py) {
  const k = px + ',' + py;
  if (palanYlaMuisti.has(k)) return palanYlaMuisti.get(k);
  const x0 = px * LOHKO, y0 = py * LOHKO;
  let yla = YLA;
  for (let cy = Math.floor(y0 / N); cy <= Math.floor((y0 + LOHKO - 1) / N); cy++) for (let cx = Math.floor(x0 / N); cx <= Math.floor((x0 + LOHKO - 1) / N); cx++) {
    for (const q of lohko(cx, cy).reunat) {
      if (q.x < x0 || q.x >= x0 + LOHKO || q.y < y0 || q.y >= y0 + LOHKO) continue;
      const my = reunaY0.get(q.lib); if (my === undefined) continue;
      const [, dy] = iso(q.x - x0, q.y - y0);
      const tarve = -(dy + my) - 16;
      if (tarve > yla) yla = tarve;
    }
  }
  palanYlaMuisti.set(k, yla);
  return yla;
}
// spriten keskiväri: pohjaksi sen alle, ettei palojen väliin jää mustaa saumaa
function keskivari(s) {
  if (!s.vari) {
    const d = s.c.getContext('2d').getImageData(0, 0, s.c.width, s.c.height).data, summa = [0, 0, 0]; let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] === 255) { summa[0] += d[i]; summa[1] += d[i + 1]; summa[2] += d[i + 2]; n++; }
    s.vari = 'rgb(' + summa.map(v => Math.round(v / (n || 1))).join(',') + ')';
  }
  return s.vari;
}
// yksi maaruutu leikattuna 2x2-kalusteen kuvasta; naapuriruudut saavat palan eri neljännekset, joten kuvio jatkuu saumatta
const solut = new Map();
function solu(q) {
  const i = Ajo.mod(q.x, 2), j = Ajo.mod(q.y, 2), k = q.lib + ':' + q.tila + ':' + (q.savy || '') + ':' + i + j;
  if (!solut.has(k)) {
    const s = maisema(q.lib, 0, q.tila); if (!s) return null;
    const c = uusi(68, 36), g = c.getContext('2d'), [dx, dy] = iso(i, j);
    g.beginPath(); g.moveTo(34, 1); g.lineTo(67, 18); g.lineTo(34, 35); g.lineTo(1, 18); g.closePath(); g.clip();
    g.fillStyle = keskivari(s); g.fillRect(0, 0, 68, 36);
    g.drawImage(s.pinta, 34 - dx + s.x0, 18 - dy + s.y0);
    if (q.savy) { g.globalCompositeOperation = 'multiply'; g.fillStyle = q.savy; g.fillRect(0, 0, 68, 36); }
    solut.set(k, c);
  }
  return solut.get(k);
}
// soraruutu, josta on jäljellä vain osa rakeista: neljä pikseliä leveä rae jää, jos sen arpa on alle määrän
const rakeet = new Map();
function rae(q) {
  const i = Ajo.mod(q.x, 4), j = Ajo.mod(q.y, 4), k = q.lib + ':' + q.tila + ':' + (q.savy || '') + ':' + i + ':' + j + ':' + q.maara.toFixed(2);
  if (!rakeet.has(k)) {
    const m = solu(q); if (!m) return null;
    const c = uusi(68, 36), g = c.getContext('2d'); g.drawImage(m, 0, 0);
    for (let y = 0; y < 36; y += 2) for (let x = 0; x < 68; x += 4) { const h = Math.sin(x * 12.9898 + y * 78.233 + i * 37.7 + j * 91.1) * 43758.5453; if (h - Math.floor(h) > q.maara) g.clearRect(x, y, 4, 2); }
    rakeet.set(k, c);
  }
  return rakeet.get(k);
}
// valmis maan pala, false (tyhjä) tai undefined (ei vielä rakennettu)
function maaKuva(k) {
  const m = maakuvat.get(k);
  if (m !== undefined) { maakuvat.delete(k); maakuvat.set(k, m); }   // viimeksi käytetty viimeiseksi
  return m;
}
// Hyppyri: ruudun levyinen, kaksi ruutua pitkä kiila, joka nousee ajosuuntaan. Ruudut piirretään takaa eteen, joten naapuri peittää kiilan sisäsivut.
const RAMPPI = { korkeus: Math.round(A.ramppi * 32), pituus: 2 };
const MERKKISUUNTA = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const monikulmio = g => (vari, ...pisteet) => { g.fillStyle = vari; g.beginPath(); pisteet.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); g.fill(); };
// ruudun (sx, sy) piste: a ruutua ajosuuntaan, b sivulle, h pikseliä ylös
const merkkiPiste = (sx, sy, suunta) => { const u = MERKKISUUNTA[suunta / 2], p = u[0] ? [0, 1] : [1, 0]; return (a, b, h = 0) => { const [x, y] = iso(a * u[0] + b * p[0], a * u[1] + b * p[1]); return [sx + x, sy + y - h]; }; };
function piirraRamppi(g, sx, sy, suunta) {
  const H = RAMPPI.korkeus, L = RAMPPI.pituus, u = MERKKISUUNTA[suunta / 2], k = merkkiPiste(sx, sy, suunta), ala = monikulmio(g);
  const taso = (a, b) => k(a, b, H * (a + L - .5) / L);   // piste kannella
  const T = .5 - L;
  ala('#e2632b', taso(T, -.5), taso(T, .5), taso(.5, .5), taso(.5, -.5));
  for (const a of [T + .3, T + .95]) ala('#fff4dc', taso(a, -.4), taso(a + .35, 0), taso(a, .4), taso(a + .25, .4), taso(a + .6, 0), taso(a + .25, -.4));   // nuolet nousun suuntaan
  ala('#ffd23a', taso(.32, -.5), taso(.32, .5), taso(.5, .5), taso(.5, -.5));
  ala('#8d3516', k(T, .5, 0), k(.5, .5, 0), k(.5, .5, H));
  if (u[0] + u[1] > 0) { ala('#2b2b30', k(.5, -.5, 0), k(.5, .5, 0), k(.5, .5, H), k(.5, -.5, H)); for (const b of [-.5, 0]) ala('#ffd23a', k(.5, b, 0), k(.5, b + .25, 0), k(.5, b + .5, H), k(.5, b + .25, H)); }
}
// Vauhtimatto: kaksi ruutua pitkä, kaksi nuolta ruudulla ajosuuntaan
function piirraMatto(g, sx, sy, suunta) {
  const k = merkkiPiste(sx, sy, suunta), ala = monikulmio(g);
  ala('#16305e', k(-1.5, -.5), k(-1.5, .5), k(.5, .5), k(.5, -.5));
  for (const a of [-1.45, -.95, -.45, .05]) ala(a < -.9 ? '#2fb4e8' : '#7df3ff', k(a, -.5), k(a + .3, 0), k(a, .5), k(a + .2, .5), k(a + .5, 0), k(a + .2, -.5));
}
// LOHKO x LOHKO ruudun maa yhdeksi kuvaksi pätkissä, ettei yksikään kuva veny. yield: ei arvoa = jatkuu, taulukko = odottaa näitä esinekuvia
// asfalttikaari: suoran tien kuva taivutettuna kaarelle pikseli kerrallaan, joten viivat ja asfaltti jatkuvat samanlaisina
const kaarikuvat = new Map();
const KAARIPALA = [Ajo.LISTA.tie.pala.lib, 2, Ajo.LISTA.tie.pala.tila];
function kaarikuva(k) {
  if (kaarikuvat.has(k)) return kaarikuvat.get(k);
  const s = maisema(...KAARIPALA), T = Ajo.LISTA.tie.palakoko, L = Ajo.LISTA.tie.leveys, S = 1024;
  // suora tie: pala alkaa ruudusta (0, 0), tien reunat ovat y = -0,5 ja y = leveys - 0,5
  const m = uusi(S, S), mg = m.getContext('2d', { willReadFrequently: true }); mg.imageSmoothingEnabled = false;
  mg.fillStyle = keskivari(s); mg.fillRect(0, 0, S, S);
  for (let x = -2 * T; x <= 2 * T; x += T) for (let y = 0; y < L; y += T) { const [dx, dy] = iso(x, y); mg.drawImage(s.pinta, S / 2 + dx + s.x0, S / 2 + dy + s.y0); }
  const lahde = new Uint32Array(mg.getImageData(0, 0, S, S).data.buffer);
  const { x: X, y: Y, r, u, w } = k, R = r + L / 2, a = [-w.x, -w.y], b = [-u.x, -u.y];   // a = kaaren alun suunta keskipisteestä, b = lopun
  const kulmat = [[0, 0], [a[0] * R, a[1] * R], [b[0] * R, b[1] * R], [(a[0] + b[0]) * R, (a[1] + b[1]) * R]].map(q => iso(...q)), x0 = Math.floor(Math.min(...kulmat.map(q => q[0]))) - 1, y0 = Math.floor(Math.min(...kulmat.map(q => q[1]))) - 1;
  const W = Math.ceil(Math.max(...kulmat.map(q => q[0]))) + 2 - x0, Hh = Math.ceil(Math.max(...kulmat.map(q => q[1]))) + 2 - y0, c = uusi(W, Hh), g = c.getContext('2d', { willReadFrequently: true }), kuva = g.createImageData(W, Hh), ulos = new Uint32Array(kuva.data.buffer);
  const matka = Math.round(r * Math.PI / 2 / T) * T;   // katkoviivat jatkuvat suoralle: kokonaisia paloja
  const [e1, f1] = iso(1, 0), [e2, f2] = iso(0, 1), det = e1 * f2 - e2 * f1;
  for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) {
    const px = i + x0 + .5, py = j + y0 + .5, wx = (px * f2 - py * e2) / det, wy = (py * e1 - px * f1) / det;
    const p = wx * a[0] + wy * a[1], q = wx * b[0] + wy * b[1]; if (p < 0 || q < 0) continue;   // vain oma neljännes
    const sivu = Math.hypot(p, q) - r; if (Math.abs(sivu) > L / 2) continue;
    const pitkin = Ajo.mod(Math.atan2(q, p) / (Math.PI / 2) * matka, T) - .5, [sx, sy] = iso(pitkin, Math.max(-.48, Math.min(L - .52, sivu + L / 2 - .5)));
    ulos[i + j * W] = lahde[Math.floor(S / 2 + sx) + Math.floor(S / 2 + sy) * S];
  }
  g.putImageData(kuva, 0, 0);
  const t = { c, x0, y0, x: X, y: Y };
  kaarikuvat.set(k, t); return t;
}
const kaarenAlue = k => { const R = k.r + Ajo.LISTA.tie.leveys / 2, x = k.x - (k.u.x + k.w.x) * R, y = k.y - (k.u.y + k.w.y) * R; return [Math.min(k.x, x), Math.min(k.y, y), Math.max(k.x, x), Math.max(k.y, y)]; };
const PATKA = 24;   // piirtoa yhdessä pätkässä
function* rakennaMaa(px, py) {
  const x0 = px * LOHKO, y0 = py * LOHKO, T = Ajo.LISTA.tie.palakoko;
  const lohkoLista = [];
  const oma = (q, m) => q.x >= x0 - m && q.x < x0 + LOHKO + m && q.y >= y0 - m && q.y < y0 + LOHKO + m;
  // tiepalat ja maalaukset myös naapurialueilta: muuten viereisen kuvan maa peittää tien reunan
  for (let cy = Math.floor((y0 - 3) / N); cy <= Math.floor((y0 + LOHKO + 2) / N); cy++) for (let cx = Math.floor((x0 - 3) / N); cx <= Math.floor((x0 + LOHKO + 2) / N); cx++) {
    lohkoLista.push(lohko(cx, cy)); yield;
  }
  const tarve = new Map(), vaadi = (q, suunta) => tarve.set(q.lib + ':' + suunta + ':' + q.tila, [q.lib, suunta, q.tila]);
  for (const l of lohkoLista) {
    for (const q of [...l.ruudut, ...l.rajat, ...l.reunat]) if (oma(q, 0)) vaadi(q, 0);
    for (const q of l.siirtymat) if (oma(q, 3)) vaadi(q, 0);
    for (const q of [...l.palat, ...l.litteat]) if (oma(q, 3) && !q.merkki) vaadi(q, q.suunta);
  }
  const kaaret = maailma.kaaret.filter(k => { const [a, b, c, d] = kaarenAlue(k); return c > x0 - 3 && a < x0 + LOHKO + 3 && d > y0 - 3 && b < y0 + LOHKO + 3; });
  if (kaaret.length) tarve.set('kaari', KAARIPALA);
  for (;;) { const puuttuu = [...tarve.values()].filter(t => !maisema(...t)); if (!puuttuu.length) break; yield puuttuu; }
  yield;
  const maat = [], tiet = [], litteat = [], puut = [], sorat = [], rajat = [];
  for (const l of lohkoLista) {
    for (const q of l.ruudut) if (oma(q, 0)) maat.push({ q, c: solu(q) });
    for (const q of l.rajat) if (oma(q, 0)) rajat.push({ q, c: rae(q) });
    for (const q of l.siirtymat) if (oma(q, 3)) sorat.push({ q, c: rae(q) });
    for (const q of l.palat) if (oma(q, 3)) tiet.push({ q, s: maisema(q.lib, q.suunta, q.tila) });
    for (const q of l.litteat) if (oma(q, 3)) litteat.push({ q, s: q.merkki ? null : maisema(q.lib, q.suunta, q.tila) });
    for (const q of l.reunat) if (oma(q, 0)) puut.push({ q, s: maisema(q.lib, 0, q.tila) });
    yield;
  }
  if (!maat.length && !tiet.length) return false;
  const jarjesta = l => l.sort((a, b) => a.q.x + a.q.y - b.q.x - b.q.y); jarjesta(tiet); jarjesta(litteat); jarjesta(puut);
  let yla = YLA;
  for (const { q, s } of puut) { const [, dy] = iso(q.x - x0, q.y - y0); const tarve = -(dy + s.y0) - 16; if (tarve > yla) yla = tarve; }
  palanYlaMuisti.set(px + ',' + py, yla);
  const c = uusi(LOHKO * 64 + 2 * REUNA, LOHKO * 32 + yla + REUNA), g = c.getContext('2d', { willReadFrequently: true });   // piirto keskusmuistissa: ei toista kopiota näytönohjaimelle
  const origo = [LOHKO * 32 + REUNA, 16 + yla];   // palan ruudun (x0, y0) keskipiste kuvassa
  const kohta = q => { const [dx, dy] = iso(q.x - x0, q.y - y0); return [origo[0] + dx, origo[1] + dy]; };
  let n = 0;
  const piirra = function* (l) { for (const { q, s } of l) { const [sx, sy] = kohta(q); g.drawImage(s.pinta, sx + s.x0, sy + s.y0); if (++n % PATKA === 0) yield; } };
  g.imageSmoothingEnabled = false;
  for (const { q, c: m } of [...maat, ...rajat]) { const [sx, sy] = kohta(q); g.drawImage(m, sx - 34, sy - 18); if (++n % PATKA === 0) yield; }
  // tiepalojen pohjat ennen spritejä, ettei pohja peitä naapurin reunaa
  for (const { q, s } of tiet) {
    const [sx, sy] = kohta(q);
    g.fillStyle = keskivari(s); g.beginPath(); g.moveTo(sx, sy - 16); g.lineTo(sx + 32 * T, sy + 16 * T - 16); g.lineTo(sx, sy + 32 * T - 16); g.lineTo(sx - 32 * T, sy + 16 * T - 16); g.fill();
  }
  if (kaaret.length) {   // rajattu samaan varaan kuin tiepalat
    g.save(); g.beginPath(); for (const [i, q] of [[x0 - 3.5, y0 - 3.5], [x0 + LOHKO + 2.5, y0 - 3.5], [x0 + LOHKO + 2.5, y0 + LOHKO + 2.5], [x0 - 3.5, y0 + LOHKO + 2.5]].entries()) { const [sx, sy] = kohta({ x: q[0], y: q[1] }); if (i) g.lineTo(sx, sy); else g.moveTo(sx, sy); } g.clip();
    for (const k of kaaret) { const t = kaarikuva(k), [sx, sy] = kohta(k); g.drawImage(t.c, Math.round(sx) + t.x0, Math.round(sy) + t.y0); }
    g.restore(); yield;
  }
  yield* piirra(tiet);
  for (const { q, c: m } of sorat) { const [sx, sy] = kohta(q); g.drawImage(m, sx - 34, sy - 18); }
  yield* piirra(litteat.filter(q => q.s));
  for (const { q, s } of litteat) if (!s) { const [sx, sy] = kohta(q); (q.merkki === 'vauhti' ? piirraMatto : piirraRamppi)(g, sx, sy, q.suunta); if (++n % PATKA === 0) yield; }
  yield* piirra(puut);
  return { c, ox: -origo[0], oy: -origo[1], yla };
}
// ---- pohjakartta: POHJA x POHJA ruutua yhdessä karkeassa kuvassa, puut ja talot mukana. Tarkat palat ja oikeat puut tulevat sen päälle.
const pohjakuvat = new Map();   // 'bx,by' -> kuva tai false
function* rakennaPohja(bx, by) {
  const x0 = bx * POHJA, y0 = by * POHJA, n = POHJA / LOHKO, T = POHJAN_TARKKUUS, palat = [], esineet = [];
  for (let q = 0; q < n; q++) for (let p = 0; p < n; p++) palat.push([bx * n + p, by * n + q]);
  palat.sort((a, b) => a[0] + a[1] - b[0] - b[1]);
  const oma = q => q.x >= x0 && q.x < x0 + POHJA && q.y >= y0 && q.y < y0 + POHJA;
  for (let cy = Math.floor(y0 / N); cy <= Math.floor((y0 + POHJA - 1) / N); cy++) for (let cx = Math.floor(x0 / N); cx <= Math.floor((x0 + POHJA - 1) / N); cx++) {
    for (const q of lohko(cx, cy).esineet) if (oma(q) && !huoneessa(q.x, q.y) && !Ajo.LISTA.talot[q.lib]) esineet.push([q, q.suunta, q.tila]);
    yield;
  }
  for (const { q } of TALOT) if (oma(q)) esineet.push([q, 0, 0]);
  esineet.sort((a, b) => a[0].x + a[0].y - b[0].x - b[0].y);
  for (;;) { const puuttuu = esineet.filter(([q, d, t]) => !maisema(q.lib, d, t)).map(([q, d, t]) => [q.lib, d, t]); if (!puuttuu.length) break; yield puuttuu; }
  let yla = YLA;
  for (const [p, q] of palat) yla = Math.max(yla, palanYla(p, q) - iso(p * LOHKO - x0, q * LOHKO - y0)[1]);
  for (const [q, d, t] of esineet) yla = Math.max(yla, -(iso(q.x - x0, q.y - y0)[1] + maisema(q.lib, d, t).y0) - 16);
  const ox = -(POHJA * 32 + REUNA), oy = -(16 + yla), c = uusi(Math.ceil(-2 * ox * T), Math.ceil((POHJA * 32 + yla + REUNA) * T)), g = c.getContext('2d', { willReadFrequently: true });
  c.tarkkuus = T; g.setTransform(T, 0, 0, T, -ox * T, -oy * T); g.imageSmoothingQuality = 'medium';
  let jotain = false;
  for (const [p, q] of palat) {
    const valmis = maakuvat.get(p + ',' + q), m = valmis === undefined ? yield* rakennaMaa(p, q) : valmis; if (!m || !m.c.width) continue;
    const [dx, dy] = iso(p * LOHKO - x0, q * LOHKO - y0); g.drawImage(m.c, dx + m.ox, dy + m.oy); jotain = true;
    if (valmis === undefined) m.c.width = m.c.height = 0;
    yield;
  }
  let i = 0;
  for (const [q, d, t] of esineet) { const m = maisema(q.lib, d, t), [dx, dy] = iso(q.x - x0, q.y - y0); g.drawImage(m.c, dx + m.x0, dy + m.y0); jotain = true; if (++i % PATKA === 0) yield; }
  return jotain && { c, ox, oy, yla };
}
// pohjakartan palat, jotka näkymä (keskikohta x, y ja puolikkaat hw, hh pikseleinä) peittää
function pohjaPalat(x, y, hw, hh, lisaa) {
  const [cx, cy] = iso(x, y), L = POHJA * 32, R = Math.ceil((hw / 32 + (hh + YLA_MAKSI) / 16) / 2 / POHJA) + 1, p0 = Math.floor(x / POHJA), q0 = Math.floor(y / POHJA);
  for (let q = q0 - R; q <= q0 + R; q++) for (let p = p0 - R; p <= p0 + R; p++) {
    const [ix, iy] = iso(p * POHJA, q * POHJA), dx = ix - cx, dy = iy - cy, m = pohjakuvat.get(p + ',' + q);
    if (dx + L < -hw - REUNA || dx - L > hw + REUNA || dy + L < -hh - REUNA || dy - (m ? m.yla : YLA_MAKSI) - 16 > hh) continue;
    lisaa(p + ',' + q, p, q, Math.hypot(dx, 2 * (dy + L / 2)), dx + L > -hw && dx - L < hw && dy + L > -hh && dy < hh);
  }
}
// koko radan pohjakartta taustalla valmiiksi uloimman zoomin (0,25) näkymälle, lähimmät ensin
let pohjiaRadalla = 0, pohjaRata = [], pohjaKoko = '', pohjaKohta = null;
function rakennaPohjarata(loppu) {
  if (!viimeNakyma) return;
  const { x, y, W, H } = viimeNakyma, koko = W + 'x' + H;
  if (koko !== pohjaKoko) {
    pohjaKoko = koko; pohjaKohta = null; const kaikki = new Map(); let ed = null;
    for (const q of maailma.viiva) { if (ed && Math.hypot(q.x - ed.x, q.y - ed.y) < LOHKO) continue; ed = q; pohjaPalat(q.x, q.y, W * 2, H * 2, (k, p, r) => kaikki.set(k, [k, (p + .5) * POHJA, (r + .5) * POHJA])); }
    pohjaRata = [...kaikki.values()]; pohjiaRadalla = pohjaRata.length;
  }
  if (!pohjaRata.length) return;
  if (!pohjaKohta || Math.hypot(x - pohjaKohta.x, y - pohjaKohta.y) > POHJA) {
    pohjaKohta = { x, y }; pohjaRata = pohjaRata.filter(q => !pohjakuvat.has(q[0])).sort((a, b) => Math.hypot(a[1] - x, a[2] - y) - Math.hypot(b[1] - x, b[2] - y));
  }
  while (pohjaRata.length && pohjakuvat.has(pohjaRata[0][0])) pohjaRata.shift();
  rakenna(pohjaRata.slice(0, 4).map(q => q[0]), loppu, pohjakuvat, rakennaPohja);
}
const maatyot = new Map();   // 'px,py' -> { gen, puuttuu }, pohjakartan palat omassaan
const pohjatyot = new Map();
const kuvaValmis = ([lib, suunta, tila]) => { const k = lib + ':' + suunta + ':' + tila; return !!kuvat.get(k) || viat.has(k); };
// rakentaa jonon paloja järjestyksessä, kunnes aika loppuu; esinekuvaa odottava pala ohitetaan
function rakenna(jono, loppu, valmiit = maakuvat, tekija = rakennaMaa) {
  const tyot = valmiit === pohjakuvat ? pohjatyot : maatyot;
  for (const k of jono) {
    if (valmiit.has(k)) continue;
    let t = tyot.get(k); if (!t) tyot.set(k, t = { gen: tekija(...k.split(',').map(Number)), puuttuu: null });
    if (t.puuttuu && !t.puuttuu.every(kuvaValmis)) continue;
    t.puuttuu = null;
    while (!t.puuttuu) {
      if (performance.now() >= loppu) return;
      const r = t.gen.next();
      if (r.done) { valmiit.set(k, r.value); tyot.delete(k); break; }
      if (r.value) t.puuttuu = r.value;
    }
  }
}
// ---- maa valmiiksi etukäteen: palat, jotka tulevat näkyviin, kun näkymä etenee tietä pitkin
let edessa = [], edessaOn = new Set(), ennakkoKohta = null, viimeNakyma = null;
function laskeEnnakko() {
  if (!viimeNakyma) return;
  if (viimeNakyma.kauko) { edessa = []; edessaOn = new Set(); ennakkoKohta = null; maatyot.clear(); return; }   // tarkkoja paloja ei tarvita
  const { x, y, hw, hh } = viimeNakyma, v = maailma.viiva, n = v.length;
  if (ennakkoKohta && ennakkoKohta.ajo === !!ajo && ennakkoKohta.hw === hw && Math.hypot(x - ennakkoKohta.x, y - ennakkoKohta.y) < LOHKO / 2) return;
  ennakkoKohta = { x, y, hw, ajo: !!ajo };
  let j = 0, pienin = Infinity; for (let i = 0; i < n; i++) { const d = Math.hypot(v[i].x - x, v[i].y - y); if (d < pienin) { pienin = d; j = i; } }
  const a = v[j], b = v[(j + 1) % n], kulku = ajo ? ajo.vx * (b.x - a.x) + ajo.vy * (b.y - a.y) : 0;
  const lista = new Set(), R = Math.ceil((hw / 32 + (hh + YLA_MAKSI) / 16) / 2 / LOHKO) + 1;
  const kohdasta = c => {
    const [cx, cy] = iso(c.x, c.y), p0 = Math.floor(c.x / LOHKO), q0 = Math.floor(c.y / LOHKO), omat = [];
    for (let q = q0 - R; q <= q0 + R; q++) for (let p = p0 - R; p <= p0 + R; p++) {
      const k = p + ',' + q; if (lista.has(k)) continue;
      const [ix, iy] = iso(p * LOHKO, q * LOHKO), dx = ix - cx, dy = iy - cy, L = LOHKO * 32;
      if (dx + L < -hw || dx - L > hw || dy + L < -hh - REUNA || dy - palanYla(p, q) - 16 > hh) continue;
      omat.push([Math.hypot(dx, 2 * (dy + L / 2)), k]);
    }
    omat.sort((m, o) => m[0] - o[0]).forEach(o => lista.add(o[1]));
  };
  // lentävä ei seuraa tietä: maa valmiiksi lentosuunnasta
  if (ajo && !ajo.jalka && Ajo.lentaa(ajo)) {
    const pit = Math.hypot(ajo.vx, ajo.vy), ux = pit > 1 ? ajo.vx / pit : 0, uy = pit > 1 ? ajo.vy / pit : 0;
    for (let s = 0; s <= (pit > 1 ? ENNAKKO : 0); s += LOHKO) kohdasta({ x: x + ux * s, y: y + uy * s });
    edessa = [...lista]; edessaOn = lista;
    for (const k of maatyot.keys()) if (!lista.has(k)) maatyot.delete(k);
    return;
  }
  // kumpaankin suuntaan, kunnes auto kulkee: silloin vain eteenpäin
  const suunnat = Math.abs(kulku) > 0.01 ? [Math.sign(kulku)] : [1, -1], i = suunnat.map(() => j), matka = suunnat.map(() => 0);
  for (let raja = 0; raja <= ENNAKKO / suunnat.length; raja += LOHKO) suunnat.forEach((s, m) => {
    while (matka[m] < raja) { const p = v[i[m]]; i[m] = (i[m] + s + n) % n; matka[m] += Math.hypot(v[i[m]].x - p.x, v[i[m]].y - p.y) || 0.01; }
    kohdasta(v[i[m]]);
  });
  edessa = [...lista]; edessaOn = lista;
  for (const k of maatyot.keys()) if (!lista.has(k)) maatyot.delete(k);
}
let liikkuu = false;         // näkymä liikkui edellisen kuvan jälkeen
let uusiaOlioita = false;   // tässä kuvassa luotiin olioita: client piirtää ne samassa kuvassa, joten maata ei rakenneta samalla
function ennakoiMaata() {
  esilataa(); laskeEnnakko();
  if (uusiaOlioita) return;
  const loppu = performance.now() + (liikkuu ? ETUKATEEN : LEVOSSA);
  if (edessa.length) rakenna(edessa, loppu);
  if (performance.now() < loppu) rakennaPohjarata(loppu);
}
// vanhimmat näkymättömät maan kuvat pois, myös näytönohjaimen muistista. Vain edellisissä kuvissa poistetut: client ei enää piirrä niitä
const KARSINTA = 4;   // enintään näin monta kuvaa pois yhdessä kuvassa: satojen poisto kerralla pysäyttäisi piirron
function karsi(varasto, enintaan, etuliite, saasta) {
  let n = 0;
  for (const [k, m] of varasto) {
    if (varasto.size <= enintaan) break;
    if (valeet.has(etuliite + k) || (saasta && saasta.has(k))) continue;
    varasto.delete(k); if (m) vapauta(m);
    if (++n >= KARSINTA) break;
  }
}
function vapauta(m) {
  const omat = tekstuurit.get(m.c);
  if (omat) { tekstuurit.delete(m.c); for (const t of Object.values(omat)) t.destroy(true); }
  m.c.width = m.c.height = 0;
}
// vaihtuneet hiekkarajan kuvat pois, kun mikään näkyvä valeolio ei enää käytä niitä
function vapautaRajat(palat) {
  setTimeout(() => {
    if (suljettu) return;   // purku vapauttaa kaikki
    const kaytossa = new Set([...valeet.values()].map(q => q.kuva)), jaa = palat.filter(q => kaytossa.has(q.kuva));
    for (const q of palat) if (!kaytossa.has(q.kuva)) vapauta(q.kuva);
    if (jaa.length) vapautaRajat(jaa);
  }, 2000);
}
function karsiMaakuvat() { karsi(maakuvat, MUISTI, 'maa:', edessaOn); karsi(pohjakuvat, pohjiaRadalla + POHJAMUISTI, 'pohja:'); }
// oviruudun tienpala: oikeasta tiepalasta leikattu yksi ruutu, huoneen litteän lattiamaalin eteen
let oviKuva = null;
function oviPala() {
  const t = Ajo.LISTA.tie, s = hae(t.pala.lib, 2, t.pala.tila);
  if (!oviKuva && s) {
    const c = uusi(68, 36), g = c.getContext('2d');
    g.beginPath(); g.moveTo(34, 0); g.lineTo(68, 18); g.lineTo(34, 36); g.lineTo(0, 18); g.clip();
    g.fillStyle = keskivari(s); g.fillRect(0, 0, 68, 36);
    const px = t.x0 + Math.floor((t.ovi.x - t.x0) / t.palakoko) * t.palakoko, py = t.y0 + Math.floor((t.ovi.y - t.y0) / t.palakoko) * t.palakoko;
    const [dx, dy] = iso(px - t.ovi.x, py - t.ovi.y);
    g.drawImage(s.pinta, 34 + dx + s.x0, 18 + dy + s.y0);
    oviKuva = { c, ox: -34, oy: -18 };
  }
  return oviKuva;
}
// Huoneen oma hiekka ja nurmi ovat 2x2-paloja, joiden raja on suora viiva: hiekan reunaan ruohonrakeita, tiheimmin rajalla.
const RUOHORAJA = 1.6, RAJAVALI = 5000;   // EHDOTUS: rakeiden leveys ruutuina rajasta; ms: esineet luetaan uudelleen
let rajapalat = [], rajaAvain = '', rajaLuettu = -Infinity, rajatPiirretty = null;   // piirretty: lista, joka on nyt näkyvissä
function hiekkarajat() {
  const nyt = performance.now(); if (nyt - rajaLuettu < RAJAVALI) return rajapalat;
  const { hiekka, nurmi } = Ajo.LISTA.maa, ruoho = new Set(), hiekat = [], peitto = new Set(); rajaLuettu = nyt;
  for (const o of e.getRoomObjects(HUONE, 10) || []) {
    const l = o.getLocation(); if (l.z > LITTEA_Z) continue;
    const lib = String(o.type || '').split('*')[0], fx = Number(arvo(o, 'furniture_size_x')) || 1, fy = Number(arvo(o, 'furniture_size_y')) || 1;
    if (lib === hiekka.lib) { if (o.id > 0) hiekat.push([l.x, l.y]); continue; }
    const ulos = lib === nurmi.lib || lib === 'grassElevatorBw' ? ruoho : Number(arvo(o, 'furniture_size_z')) <= LITTEA_SZ ? peitto : null; if (!ulos) continue;
    for (let i = 0; i < fx; i++) for (let j = 0; j < fy; j++) ulos.add((l.x + i) + ',' + (l.y + j));   // litteät esineet jäävät rakeiden päälle
  }
  // huoneen rajan yli: ulkona on hiekkaa vasemmalla ja ylhäällä, nurmea alhaalla ja oikealla (1259-sim.js rajaRakeet)
  const L = 2 * Math.ceil(RUOHORAJA / 2), ulkona = (x, y) => !huoneessa(x, y) && maailma.aine(x, y) !== Ajo.AINE.TIE;
  for (let y = H.y0 - L; y < H.y1; y += 2) for (let x = H.x0 - L; x < H.x1; x += 2) if (ulkona(x, y)) { hiekat.push([x, y]); for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) if (!ulkona(x + i, y + j)) peitto.add((x + i) + ',' + (y + j)); }
  for (let n = 0; n < L; n++) for (let q = 0; q < Math.max(H.x1, H.y1); q++) for (const [x, y] of [[H.x1 + n, q], [q, H.y1 + n]]) if (ulkona(x, y)) ruoho.add(x + ',' + y);
  const avain = [hiekat.join(';'), [...ruoho].join(';'), [...peitto].join(';')].join('/'); if (avain === rajaAvain) return rajapalat;
  const vanha = rajapalat, uudet = [], M = Math.ceil(RUOHORAJA);
  for (const [X, Y] of hiekat) {
    const lahella = []; for (let y = Y - M; y <= Y + 1 + M; y++) for (let x = X - M; x <= X + 1 + M; x++) if (ruoho.has(x + ',' + y) && !(x >= X && x <= X + 1 && y >= Y && y <= Y + 1)) lahella.push([x, y]);
    if (!lahella.length) continue;
    const c = uusi(132, 68), g = c.getContext('2d'); let rakeita = 0;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      if (peitto.has((X + i) + ',' + (Y + j))) continue;
      const m = solu({ lib: nurmi.lib, tila: nurmi.tila, x: X + i, y: Y + j }); if (!m) { rajaLuettu = nyt - RAJAVALI + 500; return vanha; }   // kuva lataamatta: uusi yritys puolen sekunnin päästä
      const [dx, dy] = iso(i, j); g.drawImage(m, 66 + dx - 34, 18 + dy - 18);
    }
    for (let y = 0; y < 68; y += 2) for (let x = 0; x < 132; x += 4) {
      const a = (x + 2 - 66) / 64, b = (y + 1 - 18) / 32, wx = X + b + a, wy = Y + b - a;   // rakeen paikka ruutuina
      let d = 99; for (const [rx, ry] of lahella) d = Math.min(d, Math.hypot(Math.max(0, Math.abs(wx - rx) - .5), Math.max(0, Math.abs(wy - ry) - .5)));
      const h = Math.sin(x * 12.9898 + y * 78.233 + X * 37.7 + Y * 91.1) * 43758.5453, raja = Math.max(0, 1 - d / RUOHORAJA) ** 1.5;
      if (h - Math.floor(h) >= raja) g.clearRect(x, y, 4, 2); else rakeita++;
    }
    if (rakeita) uudet.push({ nimi: 'raja:' + X + ',' + Y, x: X, y: Y, kuva: { c, ox: -66, oy: -18 } });
  }
  if (vanha.length) vapautaRajat(vanha);
  rajaAvain = avain; return rajapalat = uudet;
}
// huoneen lähireunan tie- ja hiekkapaloilla on tumma ääriviiva, jonka huoneessa peittää naapuripala. Ulkomaailmaa vasten
// se näkyisi viivana tien poikki: hiekan viivakerros piiloon, tiepalan kuva ilman tummaa alareunaa (vain tässä selaimessa).
const reunapalat = new Map();   // olio -> Map(sprite -> clientin omat arvot)
function siistiKuva(s, kynnys = 40) {
  if (!s.siisti || s.siistiKynnys !== kynnys) {
    const c = uusi(s.c.width, s.c.height), g = c.getContext('2d'); g.drawImage(s.c, 0, 0);
    const kuva = g.getImageData(0, 0, c.width, c.height), d = kuva.data;
    for (let x = 0; x < c.width; x++) {
      let y = c.height - 1;
      while (y >= 0 && !d[(y * c.width + x) * 4 + 3]) y--;
      for (; y >= 0; y--) { const i = (y * c.width + x) * 4; if (!d[i + 3] || Math.max(d[i], d[i + 1], d[i + 2]) >= kynnys) break; d[i + 3] = 0; }
    }
    g.putImageData(kuva, 0, 0); s.siisti = c; s.siistiKynnys = kynnys;
  }
  return s.siisti;
}
const LITTEA_SZ = 0.05; // maan tasaisten kalusteiden furniture_size_z-raja: country_grass & tie 0.01, lätäkkö/hiekka/vesi 0; matalin pysty campfire 0.6 (mitattu 30.12.2026)
const LITTEA_Z = 0.05;  // maantason sijoituskorkeus: litteät 0..0.05; mäkinurmi alkaa 2.2, vesiputouksen yläosa 3.3 (huone-tilat/1259 30.12.2026)
function litteaKorkeusOk(o, p) {
  const szRaw = arvo(o, 'furniture_size_z');
  if (szRaw === undefined || szRaw === null || szRaw === '') return false;
  const sz = Number(szRaw);
  return Number.isFinite(sz) && sz >= 0 && sz <= LITTEA_SZ && p.z <= LITTEA_Z;
}
function litteaKuvaOk(v, scale, fx, fy) {
  const ladatut = v.sprites.filter(q => q && q.texture && q.visible !== false);
  if (!ladatut.length) return false;
  const rajaY = (fx + fy) * 16 * ((scale || 64) / 64);
  return ladatut.every(q => (Number.isFinite(q.offsetY) ? -q.offsetY <= rajaY : true));
}
// kerrosten keskinäinen järjestys säilyy: hiekan pinta (5) peittää yhä oman ääriviivansa (9); vain liian lähellä olevat siirtyvät auton taakse
const alkuSyvyys = d => TIE_ALLA + (d >= 3 ? d - 3 : (d || 0) * 0.01);
function siistiReunat() {
  const tie = Ajo.LISTA.tie.pala, hiekka = Ajo.LISTA.maa.hiekka.lib, nurmi = Ajo.LISTA.maa.nurmi.lib;
  for (const o of e.getRoomObjects(HUONE, 10) || []) {
    if (reunapalat.has(o) || !o.visualization) continue;
    const lib = String(o.type || '').split('*')[0];
    const onTie = lib === tie.lib || /_MKart_Rue_/.test(lib);
    const onMaa = lib === hiekka || lib === nurmi;
    const p = paikkaNyt(o), [fx, fy] = koko([Number(arvo(o, 'furniture_size_x')) || 1, Number(arvo(o, 'furniture_size_y')) || 1], p.d);
    const onLittea = !onTie && litteaKorkeusOk(o, p);
    if (!onTie && !onMaa && !onLittea) continue;
    const reuna = p.x + fx >= H.x1 || p.y + fy >= H.y1 || (lib === hiekka && (p.x <= H.x0 || p.y <= H.y0));   // hiekan ääriviiva näkyy portaana myös ylä- ja vasemmalla reunalla
    if (onTie && (!reuna || lib !== tie.lib)) {   // keskellä huonetta kuva jää ennalleen, pala vain autojen taakse
      const alku = new Map(); reunapalat.set(o, alku);
      koukuta(o.visualization, v => {
        for (const q of v.sprites) if (q) { if (!alku.has(q)) alku.set(q, { relativeDepth: q.relativeDepth }); if (q.relativeDepth !== TIE_ALLA) { q.relativeDepth = TIE_ALLA; paivitetty(v, q); } }
        return v.sprites.some(q => q && q.texture);
      });
      continue;
    }
    if (!onTie && (!onMaa || !reuna)) {   // maan tasaiset kalusteet (lammikot, sisäpuolen maa- ja vesipalat): syvyys autojen alle
      if (!onLittea) continue;
      const alku = new Map(); reunapalat.set(o, alku);
      koukuta(o.visualization, (v, scale) => {
        if (!v.sprites.some(q => q && q.texture)) return false;
        if (!litteaKuvaOk(v, scale, fx, fy)) return true;   // korkea kuva (esim. bensapumppu, grilli): ei kosketa
        for (const q of v.sprites) if (q) { if (!alku.has(q)) alku.set(q, { relativeDepth: q.relativeDepth }); const d = alkuSyvyys(alku.get(q).relativeDepth); if (q.relativeDepth !== d) { q.relativeDepth = d; paivitetty(v, q); } }
        return true;
      });
      continue;
    }
    const s = lib === tie.lib ? hae(lib, p.d, tie.tila) : lib === nurmi ? hae(lib, p.d, o.getState ? o.getState(0) : (Ajo.LISTA.maa.nurmi.tila || 0)) : null;
    if ((lib === tie.lib || lib === nurmi) && !s) continue;
    // country_grass (layerCount: 1): alareunan ääriviiva on (37, 41, 12) = max 41, tummin ruohopikseli (61, 67, 21) = max 67; ei piiloteta kerrosta
    const alku = new Map(), oma = s && siistiKuva(s, lib === nurmi ? 42 : 40);
    reunapalat.set(o, alku);
    koukuta(o.visualization, (v, scale) => {
      const t = (lib === tie.lib || lib === nurmi) && oma && tekstuuri(v, oma, scale);
      for (const q of v.sprites) if (q && (!alku.has(q) || (t && q.texture !== t && q.visible))) alku.set(q, { flipH: q.flipH, flipV: q.flipV, texture: q.texture, offsetX: q.offsetX, offsetY: q.offsetY, visible: q.visible, relativeDepth: q.relativeDepth });
      if (lib === tie.lib) return vaihdaKuva(v, scale, oma, s.x0, s.y0, TIE_ALLA);
      if (lib === nurmi) {
        const s0 = v.sprites && v.sprites[0];
        if (!s0 || !t) return false;
        const x = Math.round(s.x0 * scale / 64), y = Math.round(s.y0 * scale / 64);
        if (s0.texture !== t || s0.offsetX !== x || s0.offsetY !== y || !s0.visible || s0.flipH || s0.flipV || s0.relativeDepth !== TIE_ALLA) {
          s0.flipH = false; s0.flipV = false;
          s0.texture = t; s0.offsetX = x; s0.offsetY = y; s0.visible = true; s0.relativeDepth = TIE_ALLA;
          paivitetty(v, s0);
        }
        return true;
      }
      if (v.sprites.length >= 2) {
        const uloin = v.sprites.reduce((a, b) => (b && b.relativeDepth > a.relativeDepth ? b : a));
        if (uloin.visible) { uloin.visible = false; paivitetty(v, uloin); }
        for (const q of v.sprites) if (q) { const d = alkuSyvyys(alku.get(q).relativeDepth); if (q.relativeDepth !== d) { q.relativeDepth = d; paivitetty(v, q); } }
        return true;
      }
      return false;
    });
  }
}
function palautaReunat() {
  for (const [o, alku] of reunapalat) {
    const vis = o.visualization; irrota(vis);
    for (const [q, v] of alku) { Object.assign(q, v); paivitetty(vis, q); }
  }
  reunapalat.clear();
}
// clientin rajamaski leikkaa kuvan 5000 pikselin päästä huoneen reunasta (RoomSpriteCanvas.createMaskPolygon), ja sen takana näkyy
// vain sininen tausta. Kun ulkomaailma on piirretty, kuva rajataan clientin omalla ruudun kokoisella maskilla.
// Client piirtää oviruudun hahmot 3000 ruutua taaemmas (RoomEngine.ts:441-445), seinien taakse. Täällä ei ole seiniä, joten maa peitti
// ovella seisovan hahmon, kunnes hän käveli: siirto pois samalla.
let rajaton = null;   // { kangas, oma, geo, siirrot }
function rajamaskiPois(kangas) {
  if (rajaton && rajaton.kangas === kangas) return;
  rajamaskiTakaisin();
  if (typeof kangas.updateBoundaryMask !== 'function' || !kangas._display || !kangas._mask) return;
  const oma = () => {};
  kangas.updateBoundaryMask = oma; kangas._display.mask = kangas._mask;
  const geo = kangas.geometry, siirrot = geo && geo._displacements ? [...geo._displacements] : [];
  if (siirrot.length) { geo._displacements.clear(); geo._updateId++; }
  rajaton = { kangas, oma, geo, siirrot };
}
function rajamaskiTakaisin() {
  if (!rajaton) return;
  const { kangas, oma, geo, siirrot } = rajaton; rajaton = null;
  if (siirrot.length && geo._displacements) { for (const [k, q] of siirrot) if (!geo._displacements.has(k)) geo._displacements.set(k, q); geo._updateId++; }
  if (kangas.updateBoundaryMask === oma) delete kangas.updateBoundaryMask;
  kangas._lastBoundaryGeometryId = -1;   // client laskee oman maskinsa uudelleen seuraavassa kuvassa
}
// näkyvissä olevat maan palat ja puut valeolioiksi, muut pois
let viimeNyt = '', nakyma = '', puuttuu = 0, vajaa = 0, karkeita = 0;   // ruudussa olevat maan palat, joissa ei ole: puuttuu = tarkkaa eikä karkeaa kuvaa; vajaa = karkeaa pohjaa; karkeita = vain karkea pohja
// oma ja muiden autot: uloimmilla zoomeilla oikeat puut piirretään vain näiden lähelle, jotta auto jää puun taakse
const PUURAJA = 24;   // ruutua: korkein puu yltää noin 16 ruutua taaksepäin, ja palan puolikas päälle
const kulkijat = () => [ajo, ...autot.values()].filter(q => q && Number.isFinite(q.x));
function paivitaMaailma() {
  const kangas = e.getRoomInstanceRenderingCanvas(HUONE, 1), geo = e.getRoomInstanceGeometry(HUONE, 1);
  const nolla = geo && geo.getScreenPosition(V(0, 0, 0)); if (!kangas || !nolla) return;
  rajamaskiPois(kangas); kuultavat();
  const sk = kangas.scale || 1, k = (geo.scale || 64) / 64;
  const nyt = [nolla.x, nolla.y, k, sk, kangas.width, kangas.height, kangas.screenOffsetX, kangas.screenOffsetY, viimeNakyma && viimeNakyma.kauko ? kulkijat().map(q => Math.round(q.x / LOHKO) + ':' + Math.round(q.y / LOHKO)) : ''].join();
  liikkuu = nyt !== viimeNyt; viimeNyt = nyt;
  // huoneen kalusteet latautuvat pikkuhiljaa: hiekan rakeet päivittyvät, vaikka kamera ei liiku (kp 31.12.2026 01:29, osassa hiekoista näkyi suora reuna)
  if (nyt === nakyma && hiekkarajat() === rajatPiirretty && !(ajo && ajo.boostaa) && !valeet.has('liekki:taka') && !valeet.has('liekki:etu')) { liikkuvatPalat(); return; }   // kamera on paikallaan ja kaikki on jo piirretty
  let kesken = false;
  const ruudulla = (x, y) => { const [ix, iy] = iso(x, y); return [(nolla.x + ix * k) * sk + kangas.width / 2 + kangas.screenOffsetX, (nolla.y + iy * k) * sk + kangas.height / 2 + kangas.screenOffsetY]; };
  const tile = (sx, sy) => { const ix = ((sx - kangas.width / 2 - kangas.screenOffsetX) / sk - nolla.x) / k, iy = ((sy - kangas.height / 2 - kangas.screenOffsetY) / sk - nolla.y) / k; return [(ix / 32 + iy / 16) / 2, (iy / 16 - ix / 32) / 2]; };
  const marg = YLA * k * sk, reunaMarg = REUNA * k * sk, alaMarg = (YLA_MAKSI + 16) * k * sk, [W, H] = kankaanKoko(kangas);
  const kulmat = [tile(-reunaMarg, -reunaMarg), tile(W + reunaMarg, -reunaMarg), tile(-reunaMarg, H + alaMarg), tile(W + reunaMarg, H + alaMarg)];
  const x0 = Math.floor(Math.min(...kulmat.map(p => p[0])) / LOHKO), x1 = Math.floor(Math.max(...kulmat.map(p => p[0])) / LOHKO);
  const y0 = Math.floor(Math.min(...kulmat.map(p => p[1])) / LOHKO), y1 = Math.floor(Math.max(...kulmat.map(p => p[1])) / LOHKO);
  karsiMaakuvat();
  const kulkee = kulkijat(), lahella = (x, y) => kulkee.some(q => Math.hypot(q.x - x, q.y - y) < PUURAJA);
  const nakyy = new Set(), alku = performance.now();
  // clientin zoom: kankaan oma taso kerrottuna CSS-kutistuksella
  const kutistus = (e.getRoomInstanceRenderingCanvasScale(HUONE, 1) || sk) / sk, kauko = k * sk * kutistus < POHJAZOOM;
  // auton jättäminen siirtää kameran kerralla kauas: uudet palat luodaan ja vanhat poistetaan monen kuvan aikana
  let olioAlku = 0; const mahtuu = avain => valeet.has(avain) || performance.now() - (olioAlku || (olioAlku = performance.now())) < BUDJETTI;
  const [kx, ky] = ajo ? [ajo.x, ajo.y] : tile(W / 2, H / 2), nakyvat = [];
  viimeNakyma = { x: kx, y: ky, hw: Math.round(W / 2 / (k * sk)) + REUNA, hh: Math.round(H / 2 / (k * sk)), kauko, W: Math.round(W * kutistus), H: Math.round(H * kutistus) };
  const pohjat = []; pohjaPalat(...tile(W / 2, H / 2), W / 2 / (k * sk), H / 2 / (k * sk), (avain, px, py, m, ruudussa) => pohjat.push({ k: avain, x: px * POHJA, y: py * POHJA, m, ruudussa }));
  pohjat.sort((a, b) => b.ruudussa - a.ruudussa || a.m - b.m);
  for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
    const ax = px * LOHKO, ay = py * LOHKO, L = LOHKO, avainK = px + ',' + py;
    const p = [ruudulla(ax, ay), ruudulla(ax + L, ay), ruudulla(ax, ay + L), ruudulla(ax + L, ay + L)];
    const mKuva = maakuvat.get(avainK), ylaMarg = ((mKuva ? (mKuva.yla || -mKuva.oy - 16) : palanYla(px, py)) + 16) * k * sk;
    if (Math.max(...p.map(q => q[0])) < -reunaMarg || Math.min(...p.map(q => q[0])) > W + reunaMarg || Math.max(...p.map(q => q[1])) < -reunaMarg || Math.min(...p.map(q => q[1])) > H + ylaMarg) continue;
    nakyvat.push({ px, py, ax, ay, L, k: avainK, m: Math.hypot(ax + L / 2 - kx, ay + L / 2 - ky), ruudussa: Math.max(...p.map(q => q[0])) > 0 && Math.min(...p.map(q => q[0])) < W && Math.max(...p.map(q => q[1])) > 0 && Math.min(...p.map(q => q[1])) < H });
  }
  const puuttuvat = kauko ? [] : nakyvat.filter(q => !maakuvat.has(q.k)).sort((a, b) => b.ruudussa - a.ruudussa || a.m - b.m);
  if (pohjat.some(q => !pohjakuvat.has(q.k))) rakenna(pohjat.map(q => q.k), alku + RAKENNUS, pohjakuvat, rakennaPohja);
  if (puuttuvat.length) rakenna(puuttuvat.map(q => q.k), alku + RAKENNUS);
  puuttuu = vajaa = karkeita = 0;
  const ruudullaKuva = (q, m) => { const [sx, sy] = ruudulla(q.x, q.y), f = k * sk; const t = m.c.tarkkuus || 1; return sx + (m.ox + m.c.width / t) * f > 0 && sx + m.ox * f < W && sy + (m.oy + m.c.height / t) * f > 0 && sy + m.oy * f < H; };
  const poissa = avain => !(valeet.get(avain) || {}).vis, pohjaton = new Set();
  for (const q of pohjat) {
    const kuva = pohjakuvat.get(q.k), avain = 'pohja:' + q.k;
    if (kuva) { pohjakuvat.delete(q.k); pohjakuvat.set(q.k, kuva); nakyy.add(avain); vale(avain, q.x, q.y, kuva, POHJASYVYYS); }
    if (kuva === undefined || (kuva && poissa(avain))) { kesken = true; pohjaton.add(q.k); if (kuva ? ruudullaKuva(q, kuva) : q.ruudussa) vajaa++; }
  }
  const ilmanPohjaa = (x, y) => pohjaton.has(Math.floor(x / POHJA) + ',' + Math.floor(y / POHJA));
  for (const { px, py, ax, ay, L, k: avainK, ruudussa: r } of nakyvat) {
    // puut ennen maan tarkkaa palaa, joka peittää pohjakartan puut. Uloimmilla zoomeilla oikeat puut vain autojen lähellä, muualla riittävät pohjakartan puut
    if (kauko && !lahella(ax + L / 2, ay + L / 2)) continue;
    let puut = true;
    for (let cy = Math.floor(ay / N); cy <= Math.floor((ay + L - 1) / N); cy++) for (let cx = Math.floor(ax / N); cx <= Math.floor((ax + L - 1) / N); cx++) {
      for (const q of lohko(cx, cy).esineet) {
        if (q.x < ax || q.x >= ax + L || q.y < ay || q.y >= ay + L || huoneessa(q.x, q.y) || Ajo.LISTA.talot[q.lib]) continue;
        const s = maisema(q.lib, q.suunta, q.tila); if (!s) { kesken = true; puut = false; continue; }
        const nimi = 'puu:' + q.x + ',' + q.y;
        s.puu = s.puu || { c: s.c, ox: s.x0, oy: s.y0 };
        nakyy.add(nimi); if (mahtuu(nimi)) vale(nimi, q.x, q.y, s.puu); else { kesken = true; puut = false; }
      }
    }
    if (kauko) continue;
    const avain = 'maa:' + avainK, kuva = maaKuva(avainK);
    if (kuva === undefined) { kesken = true; if (r) { karkeita++; if (ilmanPohjaa(ax, ay)) puuttuu++; } continue; }
    if (!kuva) continue;
    if (valeet.has(avain) || (puut && mahtuu(avain))) { nakyy.add(avain); vale(avain, ax, ay, kuva, TAUSTA); } else kesken = true;
    if (r && poissa(avain)) { karkeita++; if (ilmanPohjaa(ax, ay)) puuttuu++; }
  }
  // talot kuvan koon mukaan: korkean talon katto näkyy, vaikka sen ruudut ovat vielä ruudun alapuolella
  for (const { q, nimi, m, syvyys } of TALOT) {
    const [sx, sy] = ruudulla(q.x, q.y), f = k * sk;
    if (sx + (m.x0 + m.lev) * f < -marg || sx + m.x0 * f > W + marg || sy + (m.y0 + m.kork) * f < -marg || sy + m.y0 * f > H + marg) continue;
    const s = maisema(q.lib, 0, 0); if (!s) { kesken = true; continue; }
    nakyy.add(nimi); s.puu = s.puu || { c: s.c, ox: s.x0, oy: s.y0 }; if (mahtuu(nimi)) vale(nimi, q.x, q.y, s.puu, syvyys); else kesken = true;
    if (poissa(nimi) && ruudullaKuva(q, s.puu)) karkeita++;
  }
  const ovi = oviPala();
  // -0.005: lattiamaalin edessä, mutta hahmojen (-0.01) takana
  if (ovi) { nakyy.add('ovi'); vale('ovi', Ajo.LISTA.tie.ovi.x, Ajo.LISTA.tie.ovi.y, ovi, TIE_ALLA); }
  else kesken = true;
  rajatPiirretty = hiekkarajat();
  for (const q of rajatPiirretty) { nakyy.add(q.nimi); if (mahtuu(q.nimi)) vale(q.nimi, q.x, q.y, q.kuva, HIEKALLA); else kesken = true; }
  liekki(nakyy, performance.now()); for (const a of liikkuvatPalat()) nakyy.add(a);
  if (!poistaPalat(a => !nakyy.has(a))) kesken = true;
  // valeolion kuva asettuu vasta clientin seuraavassa päivityksessä: silloin tarkistetaan vielä kerran
  if ([...valeet.values()].some(q => !q.vis)) kesken = true;
  nakyma = kesken ? '' : nyt;
}
// kopterien varjot ja onget liikkuvat, vaikka kamera on paikallaan
function liikkuvatPalat() {
  const n = new Set(); if (heli) kopterienVarjot(n); hyppyjenVarjot(n); onget(n, performance.now());
  for (const a of [...valeet.keys()]) if (/^(kopteri|hyppy|onki):/.test(a) && !n.has(a)) poistaVale(a);
  return n;
}
// false = aika loppui, loput seuraavassa kuvassa
function poistaPalat(turha) {
  const alku = performance.now();
  for (const a of [...valeet.keys()]) if (turha(a)) { if (performance.now() - alku > BUDJETTI) return false; poistaVale(a); }
  return true;
}
function siivoaMaailma() {
  nakyma = ''; maatyot.clear(); pohjatyot.clear(); pohjaKoko = ''; pohjaRata = []; latausjono.length = 0; edessa = []; edessaOn = new Set();
  for (const a of [...valeet.keys()]) poistaVale(a);
  tyhjennaVarasto(); rajamaskiTakaisin(); palautaReunat();
  // maan kuvat pois näytönohjaimesta, kun client on ehtinyt lopettaa niiden piirtämisen
  const kuvat = [...maakuvat.values(), ...pohjakuvat.values()].filter(Boolean); maakuvat.clear(); pohjakuvat.clear();
  setTimeout(() => kuvat.forEach(vapauta), 1000);
}

// ---- kamera seuraa autoa: alussa ruutukohta säilyy (ei hyppyä), sitten liukuu kohti näkymän keskikohtaa
let kamera = null, kameraKaare = null;
// piirtoalueen koko kuvapisteinä: kangas.width ja kangas.height ovat koko kerrottuna zoomilla
function kankaanKoko(kangas) { const sk = kangas.scale || 1; return [kangas._width || kangas.width / sk, kangas._height || kangas.height / sk]; }
function ruutuKohta(x, y, z) {
  const kangas = e.getRoomInstanceRenderingCanvas(HUONE, 1), geo = e.getRoomInstanceGeometry(HUONE, 1);
  const sp = geo && geo.getScreenPosition(V(x, y, z)); if (!kangas || !sp) return null;
  const sk = kangas.scale || 1;
  return { x: sp.x * sk + kangas.width / 2 + kangas.screenOffsetX, y: sp.y * sk + kangas.height / 2 + kangas.screenOffsetY, kangas };
}
function seuraa(x, y, z, dt, vauhti) {
  const s = ruutuKohta(x, y, z); if (!s) return;
  const [W, H] = kankaanKoko(s.kangas), sk = s.kangas.scale || 1;
  if (!kamera) {
    kamera = { alku: e.getRoomInstanceRenderingCanvasOffset(HUONE, 1), W0: W, H0: H, sk0: sk, W, H, tx: s.x, ty: s.y };
    if (typeof e.updateRoomCameras === 'function') {
      const alku = e.updateRoomCameras, oma = function (...a) { return kamera ? undefined : alku.apply(this, a); };
      e.updateRoomCameras = oma; kameraKaare = { alku, oma };
    }
    return;
  }
  const osa = Math.min(1, dt * (A.kameraNopeus + A.kameraVauhti * vauhti / A.huippu));
  if (kamera.W !== W || kamera.H !== H) { kamera.tx *= W / kamera.W; kamera.ty *= H / kamera.H; kamera.W = W; kamera.H = H; }   // zoomaus muutti kankaan kokoa
  kamera.tx += (W / 2 - kamera.tx) * osa; kamera.ty += (H / 2 - kamera.ty) * osa;
  const o = e.getRoomInstanceRenderingCanvasOffset(HUONE, 1); if (!o) return;
  o.x = Math.round(o.x + kamera.tx - s.x); o.y = Math.round(o.y + kamera.ty - s.y);
  e.setRoomInstanceRenderingCanvasOffset(HUONE, 1, o);
}
// hotellin oma kamera liukuisi ajon jälkeen hahmon luo: heti paluun jälkeen se siirtyy kohteeseensa kerralla (kp 30.12.2026 19:38)
const PALUU_MS = 1500;   // näin kauan ajon lopusta huoneen mitat ja hahmon paikka voivat vielä muuttua
let kameraPalasi = -Infinity;
function hotellinKameraPerille(nyt) {
  if (kamera || nyt - kameraPalasi > PALUU_MS) return;
  const d = typeof e.getRoomInstanceData === 'function' ? e.getRoomInstanceData(HUONE) : null, k = d && d.roomCamera;
  if (k && k.target && typeof k.resetLocation === 'function') k.resetLocation(k.target);
}
function kameraPois() {
  if (!kamera) return;
  kameraPalasi = performance.now();
  const { alku, W0, H0, sk0 } = kamera, kangas = e.getRoomInstanceRenderingCanvas(HUONE, 1); kamera = null;
  if (kameraKaare) { if (e.updateRoomCameras === kameraKaare.oma) e.updateRoomCameras = kameraKaare.alku; kameraKaare = null; }
  if (!alku) return;
  if (kangas) {   // sama huoneen kohta keskelle, vaikka ajon aikana zoomattiin
    const [W, H] = kankaanKoko(kangas), sk = kangas.scale || 1, siirto = (o, a, b) => Math.round(b / 2 - sk * ((a / 2 - o) / sk0 - a / 2 + b / 2));
    if (sk !== sk0 || W !== W0 || H !== H0) { alku.x = siirto(alku.x, W0, W); alku.y = siirto(alku.y, H0, H); }
  }
  e.setRoomInstanceRenderingCanvasOffset(HUONE, 1, alku);
}

// ---- palvelin: muiden autot
const autot = new Map();   // id -> muiden ajot palvelimelta
let ws = null, omaId = 0, uusinta = 0, ajo = null, viritys = A, vaurio = 0, kolhittu = -Infinity;   // viritys = asetukset tallin osilla ja kolhuilla; kisat ajetaan vakioilla
const laheta = o => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
const heiViesti = () => { const u = kayttaja(omaIndeksi()) || {}; return ajo.kalu === null ? { t: 'hei', nimi: String(u.name || ''), hahmo: String(u.figure || ''), jalan: true } : { t: 'hei', nimi: String(u.name || ''), hahmo: String(u.figure || ''), auto: ajo.lib, kalu: ajo.kalu, x: ajo.x, y: ajo.y, d: ajo.d, r: ajo.r, pit: ajo.pit, lev: ajo.lev }; };
let viive = 0, pingissa = false;   // edestakainen viive palvelimelle (ms), muiden autojen ennakointiin: viimeisten mittausten mediaani, ettei yksi hidas paketti siirrä autoja
const viiveet = [], ENNUSTE_MS = 400, VIRHEEN_HAIHTUMINEN = 12;   // ennustetta jatketaan enintään näin kauan; ennusteen virhe haihtuu näin nopeasti (1/s)
function yhdista(i) {
  clearTimeout(uusinta);
  if (suljettu || !PALVELIMET.length || typeof WebSocket !== 'function') return;
  let s; try { s = new WebSocket(PALVELIMET[i]); } catch (err) { s = null; }
  let auki = false;
  const seuraava = () => {
    autot.clear(); omaId = 0; ws = null; if (kierros) kierros.nollaa(true);
    if (suljettu) return;
    if (!auki && i + 1 < PALVELIMET.length) yhdista(i + 1); else uusinta = setTimeout(() => yhdista(0), A.uudelleenMs);
  };
  if (!s) return seuraava();
  ws = s;
  s.onopen = () => { auki = true; pingissa = false; laheta({ t: 'katso' }); if (ajo) laheta(heiViesti()); };
  s.onclose = seuraava;
  s.onmessage = ev => {
    let m; try { m = JSON.parse(ev.data); } catch (err) { return; }
    if (m.t === 'sinut') { omaId = m.id; if (kierros) kierros.oma(omaId); }
    else if (m.t === 'lahto' || m.t === 'siirto') { if (!ajo) return; siirraAuto(m); if (kierros) kierros.viesti(m); }
    else if (m.t === 'toot') { const q = autot.get(m.id); if (q) { if (m.pitka) q.tootti = true; else toottaa(q); } }
    else if (m.t === 'tootPois') { const q = autot.get(m.id); if (q) q.tootti = false; }
    else if (['maali', 'tulokset', 'ennatykset', 'kutsu', 'kierrosPois'].includes(m.t)) { if (kierros) kierros.viesti(m); }
    else if (m.t === 'onki' || m.t === 'saalis') { if (kalastus) kalastus.viesti(m); }
    else if (m.t === 'talli') { viritys = Ajo.viritetty(m.osat, m.vaurio); vaurio = m.vaurio || 0; if (talli) talli.viesti(m); }
    else if (m.t === 'kyyti') { if (ajo && ajo.kalu === null) { if (m.id) ajo.kyyti = m.id; else poisKyydista(); } }
    else if (m.t === 'pong') { viiveet.push(performance.now() - m.t0); if (viiveet.length > 21) viiveet.shift(); viive = [...viiveet].sort((a, b) => a - b)[viiveet.length >> 1]; pingissa = false; }
    else if (m.t === 'kimpoa') { if (ajo) Ajo.kimpoa(ajo, m); }
    else if (m.t === 'tonaisy') {
      const k = parkkiautot(new Set(ajo ? [ajo.kalu] : [])).find(q => q.id === m.kalu);
      if (k) { k.vx = m.vx; k.vy = m.vy; tonaistyt.set(k.id, k); }
    }
    else if (m.t === 'varattu') { if (ajo && ajo.kalu === m.kalu) lopeta(t('auto on varattu')); }
    else if (m.t === 'tilat') {
      const nyt = performance.now(), mukana = new Set();
      if (!pingissa) { pingissa = true; laheta({ t: 'ping', t0: nyt }); }
      for (const q of m.autot) {
        if (q.id === omaId || !(Number.isInteger(q.kalu) || q.jalka)) continue;   // kalu null = kävelijä ilman autoa
        mukana.add(q.id);
        const m0 = autot.get(q.id) || { nx: q.x, ny: q.y };
        // ajajan kellon ero omaan: pienin nähty, joten myöhässä tullut paketti ei siirrä autoa. Hiipii ylös, jos matka pitenee; kello alkaa alusta, kun ajaja lataa sivun
        const siirtyma = Number.isFinite(q.aika) ? Math.min(Number.isFinite(m0.aika) && m0.aika <= q.aika ? m0.siirtyma + 0.5 : Infinity, nyt - q.aika) : null;
        autot.set(q.id, Object.assign(m0, { aika: null }, q, { saatu: nyt, siirtyma }));
      }
      for (const k of autot.keys()) if (!mukana.has(k)) autot.delete(k);
    } else if (m.t === 'poistui') autot.delete(m.id);
  };
}

// ---- oma ajo
const napit = new Set();
// ohjaustapa: suora (oletus, W = ruudulla suoraan ylös) tai vino (W = tien suuntaan ylös oikealle); valinta säilyy selaimessa
const OHJAUS = 'a1259-ohjaus';
try { napit.suora = w.localStorage.getItem(OHJAUS) !== 'vino'; } catch (x) { napit.suora = true; }
let ohjausnappi = null, nappiMitattu = 0;
function ohjausNakyviin(nakyy) {
  if (!nakyy) { if (ohjausnappi) { ohjausnappi.remove(); ohjausnappi = null; nappiMitattu = 0; } return; }
  if (!ohjausnappi) {
    const b = ohjausnappi = w.document.createElement('button'); b.type = 'button'; b.className = 'a1259-ohjaus';
    b.style.cssText = 'position:fixed;left:50%;bottom:78px;transform:translateX(-50%);z-index:71;padding:5px 12px;border:1px solid #555;border-radius:6px;background:rgba(24,26,28,.88);color:#fff;font:14px Ubuntu,sans-serif;white-space:nowrap;cursor:pointer';
    b.title = t('Vaihda ohjaustapa');
    // painallus ei saa siirtää kohdistusta: muuten näppäimet menisivät napille
    for (const t of ['pointerdown', 'mousedown', 'mouseup']) b.addEventListener(t, ev => { ev.preventDefault(); ev.stopPropagation(); });
    b.addEventListener('click', ev => { ev.stopPropagation(); napit.suora = !napit.suora; try { w.localStorage.setItem(OHJAUS, napit.suora ? 'suora' : 'vino'); } catch (x) {} });
    w.document.body.appendChild(b);
  }
  const teksti = napit.suora ? t('Ohjaus: W suoraan ylös ↑') : t('Ohjaus: W tien suuntaan ↗');
  if (ohjausnappi.textContent !== teksti) ohjausnappi.textContent = teksti;
  // chattikentän paikka ja koko vaihtelevat (ikkunan leveys, puhelin, näppäimistö): nappi mitataan sen yläpuolelle
  if (performance.now() - nappiMitattu < 250) return;
  nappiMitattu = performance.now();
  const kentta = w.document.querySelector('.nitro-chat-input-shell'), r = kentta && kentta.getBoundingClientRect(), o = r && r.height ? r : null;
  const puoli2 = ohjausnappi.offsetWidth / 2 + 4, x = o ? o.left + o.width / 2 : w.innerWidth / 2;
  ohjausnappi.style.left = Math.round(Math.max(puoli2, Math.min(w.innerWidth - puoli2, x))) + 'px';
  ohjausnappi.style.bottom = Math.round(o ? w.innerHeight - o.top + 10 : 78) + 'px';
}
// palvelin siirsi oman auton: lähtöruutuun tai takaisin tielle
function siirraAuto(m) { Object.assign(ajo, { x: m.x, y: m.y, d: m.d, k: m.k, vx: 0, vy: 0, h: 0, vh: 0, lento: false, rampilla: null, lahtenyt: true, jalka: null }); if (kamera) { kamera.tx = kamera.W / 2; kamera.ty = kamera.H / 2; } }   // kamera suoraan uuteen kohtaan
let ilmoitus = '';
function aloita(a) {
  if (ajo || suljettu) return false;
  if ([...autot.values()].some(m => m.kalu === a.id)) { ilmoitus = t('auto on varattu'); return false; }
  const istuin = paikkaNyt(hahmoOlio(omaIndeksi()));
  ajo = { kalu: a.id, lib: a.lib, pohja: a.pohja, z: a.koti.z, x: a.cx, y: a.cy, kotiX: a.cx, kotiY: a.cy, vx: 0, vy: 0, d: a.koti.d, kotiD: a.koti.d, istuin, lahtenyt: false, r: Ajo.sade(a.fx, a.fy), ...Ajo.muoto(a.pohja), k: 0 };
  ilmoitus = '';
  laheta(heiViesti());
  return true;
}
function lopeta(syy = '', autonVaihto = false) {
  if (!ajo) return;
  const id = ajo.kalu, h = hahmoOlio(omaIndeksi());
  ajo = null; ilmoitus = syy; napit.clear();
  if (h) { riisu(h); palauta(h); }
  palautaKalu(id, kaluOlio(id));
  if (!autonVaihto) kameraPois();   // autoa vaihtaessa kamera jatkaa samasta kohdasta
  if (omaId) { laheta({ t: 'pois' }); omaId = 0; }
  if (kierros) { kierros.nollaa(false); kierros.oma(0); } if (talli) talli.vaihda(false);
}
// lähin tien kohta, jossa ei ole toista autoa
function vapaaTie(p, muoto) {
  const v = maailma.viiva, n = v.length, varatut = [...parkkiautot(new Set()).map(k => ({ x: k.koti.x, y: k.koti.y, d: k.d, pit: k.pit, lev: k.lev })), ...[...autot.values()].filter(m => m.kalu !== null)];
  const kohdat = v.map((q, i) => ({ x: q.x, y: q.y, d: Ajo.kuvaSuunta(v[(i + 3) % n].x - q.x, v[(i + 3) % n].y - q.y, 2), m: Math.hypot(q.x - p.x, q.y - p.y) })).sort((a, b) => a.m - b.m);
  return kohdat.find(q => !varatut.some(a => Ajo.limitys({ ...q, ...muoto }, a))) || kohdat[0];
}
// valikosta valittu auto ilmestyy tielle pelaajan lähelle; ajossa oleva auto vaihtuu samaan paikkaan
async function valitseAuto(lib) {
  let pohja; try { pohja = await haePohja(lib).lupaus; } catch (err) { return false; }
  const i = omaIndeksi(), u = kayttaja(i), h = hahmoOlio(i);
  if (suljettu || !h || !u || !(u.webID > 0)) return false;
  const { x, y, d } = ajo && !ajo.jalka && (!Ajo.lentaa(ajo) || Ajo.lentaa({ lib })) ? ajo : vapaaTie(ajo ? ajo.jalka || ajo : paikkaNyt(h), Ajo.muoto(pohja));   // kopteri voi olla metsän tai järven päällä, auto alkaa tieltä
  lopeta('', true);
  ajo = { kalu: -u.webID, lib, pohja, z: 0, x, y, kotiX: x, kotiY: y, vx: 0, vy: 0, d, kotiD: d, istuin: paikkaNyt(h), lahtenyt: true, r: Ajo.sade(...koko(pohja, d)), ...Ajo.muoto(pohja), k: 0, jalka: null, hotelliSiirsi: hotellinAsento(h) === 'mv' ? performance.now() : -Infinity };
  ilmoitus = '';
  laheta(heiViesti());
  return true;
}
// ---- kävely: kuski nousee autosta, ja auto jää siihen
const KAVELY = 2;      // ruutua sekunnissa: hotellin oma kävelyvauhti
const PELIKAVELY = 4;  // EHDOTUS: näppäimillä ja kartan klikkauksella kaksi kertaa hotellin vauhti (kp 30.12. 20:19)
const JALKA = 0.35;    // hahmon säde (1259-osumat.js HAHMO_PUOLI)
const SEIS = new Set();   // auto rullaa ilman kuskia
const autonLuona = () => { const j = ajo.jalka; return ajo.kalu !== null && Math.hypot(j.x - ajo.x, j.y - ajo.y) < ajo.pit + 1.5; };   // pisimmän sivun päästä yltää ruudun verran oven viereen
// vapaa kohta auton vieressä: ajosuunnan vasen ja oikea puoli, sitten perä. Esteiden välissä lähin kohta, josta pääsee suoraan tielle, ja viimeisenä tie itse
function autonViereen(a) {
  const [ux, uy] = KULKU[a.d], m = a.lev + 0.6, t = a.pit + 0.6;
  const vapaa = q => !maasto.este(q.x, q.y, JALKA), kohta = [[uy * m, -ux * m], [-uy * m, ux * m], [-ux * t, -uy * t]].map(([x, y]) => ({ x: a.x + x, y: a.y + y })).find(vapaa);
  if (kohta) return kohta;
  const vali = (p, q) => Math.hypot(p.x - q.x, p.y - q.y), tie = maailma.viiva.filter(vapaa).reduce((p, q) => (vali(q, a) < vali(p, a) ? q : p));
  const auki = q => { const n = Math.ceil(vali(q, tie) / JALKA); for (let i = 0; i <= n; i++) if (!vapaa({ x: q.x + (tie.x - q.x) * i / (n || 1), y: q.y + (tie.y - q.y) * i / (n || 1) })) return false; return true; };
  for (let R = m; R < vali(a, tie); R += JALKA) for (const [x, y] of KULKU) { const q = { x: a.x + x * R, y: a.y + y * R }; if (auki(q)) return q; }
  return { x: tie.x, y: tie.y };
}
// kävely ilman autoa: omasta paikasta huoneessa, siitä missä jo kävellään tai auton vierestä
function kavelemaan() {
  const h = hahmoOlio(omaIndeksi()); if (suljettu || !h || (kierros && kierros.lukossa)) return;
  const { x, y, d } = ajo ? ajo.jalka || { ...autonViereen(ajo), d: ajo.d } : paikkaNyt(h);
  lopeta('', true);
  ajo = { kalu: null, lib: null, z: 0, x, y, vx: 0, vy: 0, d: puoli(d), k: 0, istuin: paikkaNyt(h), kyyti: null, jalka: { x, y, d: puoli(d), liikkuu: false, lahella: false } };
  laheta(heiViesti());
}
// toisen kuskin auto, johon tästä yltää: paikallaan tai kävelyvauhtia, eikä siinä ole vielä matkustajaa
const kyytiAuto = () => { const j = ajo.jalka, q = !ajo.kyyti && [...autot].find(([id, m]) => m.kalu !== null && !Ajo.YKSI_ISTUIN.includes(m.auto) && m.nx !== undefined && Math.hypot(j.x - m.nx, j.y - m.ny) < m.pit + 1.5 && Math.hypot(m.vx, m.vy) <= KAVELY && ![...autot.values()].some(o => o.kyyti === id)); return q ? q[0] : null; };
function poisKyydista() {
  if (!ajo || !ajo.kyyti) return;
  const m = autot.get(ajo.kyyti), kohta = m && m.nx !== undefined && autonViereen({ ...m, x: m.nx, y: m.ny });
  ajo.kyyti = null; if (kohta) Object.assign(ajo.jalka, kohta);
}
// kävelijän kuva: hahmo kävelee itse tai istuu toisen autossa (silloin kuljetaMatkustajat asettaa sen)
// hotellin askelten välissä hahmo on hetken perillä: kävely jatkuu silti samana
const kavelyssa = (h, j, nyt) => j.liikkuu || (!!j.hotelli && nyt - ajo.hotelliSiirsi < HOTELLIN_ASKEL && hotellinAsento(h) === 'mv');
function jalan(h, dt, nyt) {
  const j = ajo.jalka, m = ajo.kyyti ? autot.get(ajo.kyyti) : null;
  if (ajo.kyyti && !m) poisKyydista();
  if (m) Object.assign(j, { x: m.nx, y: m.ny, d: puoli(m.d), liikkuu: false });
  else {
    for (let q = dt; q > 0; q -= 1 / 60) kavele(Math.min(q, 1 / 60));
    kavelijanKuva(h, j.x, j.y, j.d, kavelyssa(h, j, nyt)); seuraa(j.x, j.y, 0, dt, 0);
  }
  ajo.x = j.x; ajo.y = j.y;
  if (nyt - lahetetty >= A.lahetysMs && omaId) { lahetetty = nyt; laheta({ t: 'tila', aika: nyt, x: j.x, y: j.y, vx: 0, vy: 0, d: j.d, k: ajo.k, jx: j.x, jy: j.y, jd: j.d }); }
}
function nouse() {
  if (!ajo || (kierros && kierros.lukossa)) return;
  if (ajo.kyyti) { poisKyydista(); laheta({ t: 'kyyti', id: null }); }
  else if (ajo.jalka && !autonLuona()) {
    const id = kyytiAuto(); if (!id) return;
    if (ajo.kalu !== null) kavelemaan();   // oma auto jää pois
    laheta({ t: 'kyyti', id });
    return;
  }
  else if (ajo.jalka) ajo.jalka = null;
  else {
    ajo.jalka = { ...autonViereen(ajo), d: puoli(ajo.d), liikkuu: false, lahella: true };
    const h = hahmoOlio(omaIndeksi()); if (h) riisu(h);
  }
  napit.clear();
  const p = ruutuKohta((ajo.jalka || ajo).x, (ajo.jalka || ajo).y, 0); if (p && kamera) { kamera.tx = p.x; kamera.ty = p.y; }   // kamera liukuu uuteen kohteeseen
}
// ralli, 1v1 ja lähtölaskenta: autosta poistuminen lopettaa ajon
const kilpailussa = () => !!kierros && (kierros.lukossa || !!(kierros.tila && kierros.tila.laji !== 'kierros'));
const HOTELLIN_ASKEL = 1000;   // ms: hotellin askel kestää 500, joten tätä lyhyempi väli on samaa kävelyä
// hotelli siirsi omaa hahmoa, nosti sen autosta tai auto katosi: hahmo jää auton viereen kävelemään, ei palaa huoneeseen
function tarkistaPaikka(nyt) {
  const h = hahmoOlio(omaIndeksi()), autoa = ajo.kalu !== null; if (!h) return lopeta(t('nousit autosta'));
  if (autoa && !kaluOlio(ajo.kalu, true)) { if (kilpailussa()) lopeta(); else kavelemaan(); ilmoitus = t('auto poistui huoneesta'); return; }
  const s = siirretyt.get(h), p = paikkaNyt(h), siirtyi = !!s && muualla(p, s.asetettu) && muualla(p, s.koti), nousi = autoa && ajo.kalu >= 0 && !ajo.noussut && hotellinAsento(h) !== 'sit';
  if (!siirtyi && !nousi) return;
  const samaKavely = nyt - ajo.hotelliSiirsi < HOTELLIN_ASKEL, j = ajo.jalka;
  if (siirtyi) ajo.hotelliSiirsi = nyt;
  if (nousi) ajo.noussut = true;   // istuin huoneessa on tyhjä, autoon pääsee silti takaisin
  // huoneen lattialla ilman autoa kävelevä, jonka hotelli siirtää, jatkaa hotellin omaa kävelyä; oma auto pysyy, missä se on
  if (kilpailussa() || (j && !autoa && siirtyi && !samaKavely && huoneessa(j.x, j.y))) { if (siirtyi) siirretyt.delete(h); lopeta(nousi ? t('nousit autosta') : t('siirryit pois autolta')); }
  else if (!j && (nousi || !samaKavely)) nouse();   // auton valinta kesken kävelyn: hotellin loput askeleet eivät nosta autosta
  // auto huoneessa ja hahmo sen ulkopuolella: hahmo kävelee sinne, minne hotelli sitä vie
  const k = ajo.jalka, x = Math.round(p.x), y = Math.round(p.y);
  if (autoa && siirtyi && k && !ajo.kyyti && !napit.size && huoneessa(k.x, k.y) && (!k.hotelli || k.hotelli.x !== x || k.hotelli.y !== y)) { k.hotelli = { x, y }; k.reitti = reitti(k, k.hotelli); }
}
function kavele(dt) {
  const j = ajo.jalka, S = napit.suora ? Ajo.SUORAT : Ajo.SUUNNAT; let kx = 0, ky = 0;
  if (!(osumat && osumat.kaatunut(omaIndeksi()))) for (const n of napit) if (S[n]) { kx += S[n][0]; ky += S[n][1]; }
  if (kx || ky) j.reitti = j.hotelli = null;   // näppäimet menevät klikatun reitin edelle
  const kohde = j.reitti && j.reitti[0]; if (kohde) { kx = kohde.x - j.x; ky = kohde.y - j.y; }
  const pit = Math.max(Math.abs(kx), Math.abs(ky)); j.liikkuu = pit > 0; j.lahella = autonLuona(); j.kyytiin = !j.lahella && !!kyytiAuto(); if (!pit) return;
  const vauhti = (kohde && j.hotelli ? KAVELY : PELIKAVELY) * (napit.has('shift') ? A.boosti : 1) * dt, m = (kohde ? Math.min(vauhti, pit) : vauhti) / pit;
  const jumissa = maasto.este(j.x, j.y, JALKA);   // hotelli päästää esim. veteen: sieltä pääsee aina pois
  const xAuki = jumissa || !maasto.este(j.x + kx * m, j.y, JALKA); if (xAuki) j.x += kx * m;
  const yAuki = jumissa || !maasto.este(j.x, j.y + ky * m, JALKA); if (yAuki) j.y += ky * m;
  j.d = Ajo.mod(Math.round(Math.atan2(kx, -ky) / (Math.PI / 4)), 8);
  if (!kohde) return;
  if (vauhti >= pit) j.reitti.shift(); else if ((!xAuki || !kx) && (!yAuki || !ky)) j.reitti = [];   // este edessä
  if (!j.reitti.length) {
    j.reitti = null;
    // huoneeseen klikannut hahmo on hotellissakin kävellyt samaan ruutuun: jatketaan hotellin omaa kävelyä
    const s = siirretyt.get(hahmoOlio(omaIndeksi())); if (ajo.kalu === null && huoneessa(j.x, j.y) && s && Math.hypot(s.koti.x - j.x, s.koti.y - j.y) < 1.5) lopeta();
  }
}
// ---- klikattu paikka kartalla
// lyhin reitti ruutuja pitkin (8 suuntaa, ei kulmien läpi). Klikattu este (puu, talo, vesi) tai umpinainen piha: mennään sen lähimpään ruutuun, johon pääsee.
function reitti(j, klikattu) {
  const auki = (x, y) => !maasto.este(x, y, JALKA), suljetut = new Set(), tunnus = (x, y) => x + ',' + y;
  for (let R = 0; ; R++) {
    const reuna = []; for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x += Math.abs(y) === R || !R ? 1 : 2 * R) { const a = klikattu.x + x, b = klikattu.y + y; if (!suljetut.has(tunnus(a, b)) && auki(a, b)) reuna.push({ x: a, y: b, m: Math.hypot(x, y), oma: Math.hypot(a - j.x, b - j.y) }); }
    reuna.sort((a, b) => a.m - b.m || a.oma - b.oma);
    for (const kohde of reuna) {
      if (suljetut.has(tunnus(kohde.x, kohde.y))) continue;
      const r = reittiRuutuun(j, kohde, auki, suljetut); if (r !== undefined) return r;
    }
  }
}
// reitti vapaaseen ruutuun; undefined = kohde on umpinaisella alueella, jonka ruudut lisättiin suljettuihin
function reittiRuutuun(j, kohde, auki, suljetut) {
  const N = 4096, avain = (x, y) => (x + N / 2) * N + y + N / 2, kesken = [], hinnat = new Map(), mista = new Map(), valmiit = new Set();
  const arvio = (x, y) => { const a = Math.abs(x - kohde.x), b = Math.abs(y - kohde.y); return Math.max(a, b) + (Math.SQRT2 - 1) * Math.min(a, b); };
  const lisaa = (x, y, g) => { const q = { x, y, g, f: g + arvio(x, y) }; let i = kesken.push(q) - 1; while (i) { const v = (i - 1) >> 1; if (kesken[v].f <= q.f) break; kesken[i] = kesken[v]; i = v; } kesken[i] = q; };
  const ota = () => { const eka = kesken[0], q = kesken.pop(); if (kesken.length) { let i = 0; for (;;) { let l = 2 * i + 1; if (l >= kesken.length) break; if (l + 1 < kesken.length && kesken[l + 1].f < kesken[l].f) l++; if (kesken[l].f >= q.f) break; kesken[i] = kesken[l]; i = l; } kesken[i] = q; } return eka; };
  const suoraan = q => { const n = Math.ceil(Math.hypot(q.x - j.x, q.y - j.y) / JALKA) || 1; for (let i = 1; i <= n; i++) if (!auki(j.x + (q.x - j.x) * i / n, j.y + (q.y - j.y) * i / n)) return false; return true; };
  for (const x of new Set([Math.floor(j.x), Math.ceil(j.x)])) for (const y of new Set([Math.floor(j.y), Math.ceil(j.y)])) if (auki(x, y) && suoraan({ x, y })) { const g = Math.hypot(x - j.x, y - j.y); hinnat.set(avain(x, y), g); lisaa(x, y, g); }
  let paras = null, parasArvio = Infinity;
  // kohteesta leviää samaa tahtia vastahaku: jos se loppuu kesken, kohde on umpinaisella alueella eikä koko karttaa tarvitse käydä läpi
  const alue = new Map([[avain(kohde.x, kohde.y), kohde]]), jono = [kohde]; let seuraava = 0;
  while (kesken.length) {
    if (seuraava === jono.length) {
      if (![...hinnat.keys()].some(a => alue.has(a))) { for (const q of jono) suljetut.add(q.x + ',' + q.y); return undefined; }
    } else {
      const q = jono[seuraava++];
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const x = q.x + dx, y = q.y + dy, a = avain(x, y); if (alue.has(a) || !auki(x, y) || (dx && dy && (!auki(q.x + dx, q.y) || !auki(q.x, q.y + dy)))) continue; const r = { x, y }; alue.set(a, r); jono.push(r); }
    }
    const q = ota(), a = avain(q.x, q.y); if (valmiit.has(a)) continue; valmiit.add(a);
    const matka = arvio(q.x, q.y); if (matka < parasArvio) { paras = q; parasArvio = matka; } if (!matka) break;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      if (!dx && !dy) continue;
      const x = q.x + dx, y = q.y + dy, b = avain(x, y); if (valmiit.has(b) || !auki(x, y) || (dx && dy && (!auki(q.x + dx, q.y) || !auki(q.x, q.y + dy)))) continue;
      const g = q.g + Math.hypot(dx, dy); if (g >= (hinnat.has(b) ? hinnat.get(b) : Infinity)) continue;
      hinnat.set(b, g); mista.set(b, q); lisaa(x, y, g);
    }
  }
  const tie = []; for (let q = paras; q; q = mista.get(avain(q.x, q.y))) tie.push({ x: q.x, y: q.y });
  suorista(tie.reverse(), auki);
  if (tie.length && Math.hypot(tie[0].x - j.x, tie[0].y - j.y) < 1e-6) tie.shift();   // jo siinä ruudussa
  return tie.length ? tie : null;
}
// sama matka vähemmillä käännöksillä: väli kuljetaan ensin vinoon ja sitten suoraan (tai toisin päin) aina, kun se on auki, kuten hotellissa
function suorista(tie, auki) {
  const vali = (a, b, vinoEnsin) => {
    const ruudut = [], sx = Math.sign(b.x - a.x), sy = Math.sign(b.y - a.y), lx = Math.abs(b.x - a.x), ly = Math.abs(b.y - a.y), vinot = Math.min(lx, ly), n = Math.max(lx, ly); let { x, y } = a;
    for (let i = 0; i < n; i++) {
      const vino = vinoEnsin ? i < vinot : i >= n - vinot, dx = vino || lx > ly ? sx : 0, dy = vino || ly > lx ? sy : 0;
      if (!auki(x + dx, y + dy) || (dx && dy && (!auki(x + dx, y) || !auki(x, y + dy)))) return null;
      ruudut.push({ x: x += dx, y: y += dy });
    }
    return ruudut;
  };
  for (let i = 0; i < tie.length - 2;) {
    let r = null, k = tie.length; while (!r && --k > i + 1) r = vali(tie[i], tie[k], true) || vali(tie[i], tie[k], false);
    if (r) { tie.splice(i + 1, k - i, ...r); i = k; } else i++;
  }
}
const onKalu = o => arvo(o, 'furniture_size_x') !== undefined;
// ruutu, johon selaimen kohta osuu: näkymä on affiini, joten kolme pistettä riittää
function klikattuRuutu(cx, cy) {
  const o = ruutuKohta(0, 0, 0), a = ruutuKohta(1, 0, 0), b = ruutuKohta(0, 1, 0); if (!o || !a || !b) return null;
  const k = o.kangas, sk = k.scale || 1, g = (e.getRoomInstanceRenderingCanvasScale(HUONE, 1) || sk) / sk, px = cx / g, py = cy / g;
  // hahmon klikkaus on hotellin, samoin kalusteen, ellei pelissä jo kävellä: silloin huoneenkin lattia on karttaa. Ilman omaa autoa huoneen autoon pääsee klikkaamalla.
  const pelissa = !!(ajo && ajo.jalka);
  const omat = new Set([...valeet.values()].map(q => q.g)), X = (px - k.screenOffsetX) / sk, Y = (py - k.screenOffsetY) / sk;
  for (let i = k._activeSpriteCount - 1; i >= 0; i--) {
    const s = k.getExtendedSprite(i); if (!s || s.skipMouseHandling || !s.containsPoint({ x: X - s.x, y: Y - s.y })) continue;
    const olio = k._container.getRoomObject(parseInt(s.label)); if (!olio || omat.has(olio.id)) continue;
    if (olio.type === 'room') break;
    if (!pelissa || !onKalu(olio) || (ajo.kalu === null && Ajo.ISTUTTAVAT.includes(String(olio.type).split('*')[0]))) return null;
    break;
  }
  const ax = a.x - o.x, ay = a.y - o.y, bx = b.x - o.x, by = b.y - o.y, D = ax * by - ay * bx, dx = px - o.x, dy = py - o.y;
  return { x: Math.round((dx * by - dy * bx) / D), y: Math.round((ax * dy - ay * dx) / D) };
}
// klikkaus kartalla vie kävellen sinne; autossa klikkaus ei tee mitään, ja hotellin kävelijä kävelee huoneessa hotellin omaa kävelyä. true = klikkaus oli pelin
function kavelePaikkaan(cx, cy) {
  if (suljettu || (ajo && (!ajo.jalka || ajo.kyyti)) || omaKyyti) return false;
  const q = klikattuRuutu(cx, cy); if (!q || (!ajo && huoneessa(q.x, q.y))) return false;
  if (!ajo) kavelemaan();
  if (!ajo || !ajo.jalka) return false;
  ajo.jalka.hotelli = null; ajo.jalka.reitti = reitti(ajo.jalka, q); return true;
}
// huoneen oma vesi on este autolle ja kävelijälle, laituri sen päällä ei; esineet luetaan uudelleen VESI_VALI:n välein
const VESI = ['bw_water_2', 'jungle_c16_watertile'], LAITURI = ['qt_sum11_platfrm'], VESI_VALI = 2000;   // ms
let vedet = new Set(), vedetLuettu = -Infinity;
function huoneenVesi(x, y) {
  const nyt = performance.now();
  if (nyt - vedetLuettu > VESI_VALI) {
    vedetLuettu = nyt; vedet = new Set(); const sillat = new Set();
    for (const o of e.getRoomObjects(HUONE, 10) || []) {
      const lib = String(o.type || '').split('*')[0], ulos = VESI.includes(lib) ? vedet : LAITURI.includes(lib) ? sillat : null; if (!ulos) continue;
      const q = paikkaNyt(o), [fx, fy] = koko([Number(arvo(o, 'furniture_size_x')) || 1, Number(arvo(o, 'furniture_size_y')) || 1], q.d);
      for (let i = 0; i < fx; i++) for (let j = 0; j < fy; j++) ulos.add((q.x + i) + ',' + (q.y + j));
    }
    for (const k of sillat) vedet.delete(k);
  }
  return vedet.has(x + ',' + y);
}
const maasto = {
  aine: (x, y) => (huoneessa(x, y) ? Ajo.AINE.TIE : maailma.aine(x, y)),
  este(x, y, sade, auto) {
    const m = auto ? { ...auto, x, y } : null, R = m ? Math.max(sade, auto.pit + auto.lev) : sade;
    for (let j = Math.floor(y - R); j <= Math.ceil(y + R); j++) for (let i = Math.floor(x - R); i <= Math.ceil(x + R); i++) {
      if (!maailma.este(i, j) && !huoneenVesi(i, j)) continue;
      if (Math.hypot(i - x, j - y) < sade || (m && Ajo.limitys(m, { x: i, y: j, d: 0, pit: 0.35, lev: 0.35 }))) return true;
    }
    return false;
  },
  merkki: (x, y) => (huoneessa(x, y) ? undefined : maailma.merkki(x, y)),
  raja: (x, y) => maailma.raja(x, y),
};

// ---- törmäykset autoihin
// parkissa olevat autot, joihin voi törmätä: tönäisy siirtää niitä vain näkymässä ja jousi palauttaa ne paikalleen
const tonaistyt = new Map();   // kalu-id -> { o, z, d, koti: {x, y}, r, ox, oy, vx, vy }
function parkkiautot(ajossa) {
  const ulos = [];
  for (const a of huoneenAutot([...Ajo.ISTUTTAVAT, ...Ajo.MUUT_AUTOT])) {
    if (ajossa.has(a.id)) continue;
    ulos.push(tonaistyt.get(a.id) || { id: a.id, o: a.o, z: a.koti.z, d: a.koti.d, koti: { x: a.cx, y: a.cy }, dx: a.koti.x - a.cx, dy: a.koti.y - a.cy, r: Ajo.sade(a.fx, a.fy), ...Ajo.muoto(a.pohja), ox: 0, oy: 0, vx: 0, vy: 0 });
  }
  return ulos;
}
// oma osuma: kohde heilahtaa täällä ja muilla sama heilahdus palvelimen kautta
function osui(k, nopeus) {
  if (!nopeus) return;
  tonaistyt.set(k.id, k);
  laheta({ t: 'tonaisy', kalu: k.id, vx: k.vx, vy: k.vy });
}
// kova törmäys kolhii omaa autoa; palvelin laskee vaurion ja vastaa tallin tilalla
function kolhi(v) {
  const nyt = performance.now(); if (!Ajo.kolhu(v) || nyt - kolhittu < Ajo.VAURIO.vali) return;
  kolhittu = nyt; laheta({ t: 'kolhu', v });
}
function liikutaTonaistyt(dt, ajossa) {
  for (const [id, k] of tonaistyt) {
    if (ajossa.has(id)) { tonaistyt.delete(id); continue; }   // autolla lähdettiin ajamaan
    let liikkuu = true;
    for (let j = dt; j > 0 && liikkuu; j -= 1 / 60) liikkuu = Ajo.heiluri(k, Math.min(j, 1 / 60));
    if (liikkuu) siirra(k.o, k.koti.x + k.dx + k.ox, k.koti.y + k.dy + k.oy, k.z, k.d);
    else { palauta(k.o); tonaistyt.delete(id); }
  }
}
// toisen ajajan auto ennakoituna tähän hetkeen: viestin ikä palvelimella, matka tänne ja edestakainen viive
function ennakoi(m, nyt) {
  const T = Math.min(ENNUSTE_MS, (!Number.isFinite(m.siirtyma) ? nyt - m.saatu + (m.ika || 0) : nyt - m.aika - m.siirtyma) + viive) / 1000;
  return { x: m.x + m.vx * T, y: m.y + m.vy * T, vx: m.vx, vy: m.vy, d: m.d, r: m.r, pit: m.pit, lev: m.lev, kotiX: m.kotiX, kotiY: m.kotiY, kotiD: m.kotiD, sivu: m.sivu, auto: m.auto, h: m.nh || 0 };
}

// ---- joka kuva ennen piirtoa
let ennen = performance.now(), lahetetty = 0, siistitty = -Infinity;
const ajetut = new Map();   // ajajan id -> { kalu-olio, hahmo-olio }
// vinokuvan paikka on jalanjäljen keskipisteestä, kalusteen kuva piirretään sen alkuruudusta
const keskitetyt = new Map();   // vinokuva -> siirretty kopio
function keskelle(oma, fx, fy) {
  let k = keskitetyt.get(oma);
  if (!k) keskitetyt.set(oma, k = { c: oma.c, x0: oma.x0 + (fx - fy) * 16, y0: oma.y0 + (fx + fy - 2) * 8 });
  return k;
}
// ---- valikkoauto: pelin oma auto ilman huoneen kalustetta, piirretään valeolioon. Tunnus on -(kuskin käyttäjänumero), joten se on kaikilla sama
const valikkoautot = new Map();   // kalu-id -> valeolion tunnus
let seuraavaAutoG = -1730001;
const kaluOlio = (id, luo = false) => {
  if (id === null) return null;   // kävelijä ilman autoa
  if (id >= 0) return e.getRoomObject(HUONE, id, 10);
  let g = valikkoautot.get(id), o = g && e.getRoomObject(HUONE, g, 100);
  if (o || !luo) return o || null;
  if (!g) valikkoautot.set(id, g = seuraavaAutoG--);
  const u = kayttaja(omaIndeksi());
  return e.addRoomObjectUser(HUONE, g, V(0, 0, 0), V(90, 0, 0), 90, 1, (u && u.figure) || '') ? e.getRoomObject(HUONE, g, 100) : null;
};
// auto takaisin paikalleen huoneeseen, valikkoauto pois
function palautaKalu(id, o) {
  if (id >= 0) { if (o) palauta(o); return; }
  const g = valikkoautot.get(id); if (!g) return;
  valikkoautot.delete(id);
  const q = o || e.getRoomObject(HUONE, g, 100); if (q) { riisuAuto(q); siirretyt.delete(q); }
  try { e.removeRoomObjectUser(HUONE, g); } catch (err) { virhe('valikkoauto', err); }
}
// auton jalanjälki [leveys, pituus] sen omasta paketista; null, kunnes paketti on ladattu
const pohjat = new Map();
function haePohja(lib) {
  if (!pohjat.has(lib)) {
    libSuunnat(lib);
    pohjat.set(lib, { pohja: null, lupaus: paketti(lib).then(({ json }) => { const k = json.logic.model.dimensions; return pohjat.get(lib).pohja = [k.x, k.y]; }) });
    pohjat.get(lib).lupaus.catch(err => { virhe('pohja ' + lib, err); setTimeout(() => { pohjat.delete(lib); paketit.delete(lib); }, 5000); });
  }
  return pohjat.get(lib);
}
// ---- hahmon asento näkymässä: kävelijä kävelee ja kuski istuu, vaikka hotelli pitää hahmoa muussa asennossa
const asennot = new Map();   // hahmo -> { oma, hotelli, lepo, merkki, par }
// hotelli kirjoittaa asennon ja sen parametrin aina yhdessä: pelin oma merkki parametrissa kertoo, onko hotelli kirjoittanut välissä samankin asennon
const PAR = 'figure_posture_parameter', MERKKI = { sit: '0.50', lay: '0.50' }, merkki = oma => MERKKI[oma] || ' ', hotelliKirjoitti = (h, q) => !q || arvo(h, 'figure_posture') !== q.oma || arvo(h, PAR) !== q.merkki;
const hotellinAsento = h => { const q = asennot.get(h), nyt = arvo(h, 'figure_posture'); return hotelliKirjoitti(h, q) ? nyt : q.hotelli; };
// :sit ja :lay kävellessä: hotelli lähettää asennon uudelleen joka komennolla. Se näkyy, kunnes hahmo liikkuu tai hotelli nostaa sen.
const LEPO = ['sit', 'lay'];
const seisova = h => { const q = asennot.get(h), nyt = arvo(h, 'figure_posture'); return q && (hotelliKirjoitti(h, q) ? (q.oma === 'std' || q.lepo) && LEPO.includes(nyt) && nyt : q.lepo) || 'std'; };
const lepoKorkeus = oma => (oma === 'sit' ? 0.5 : 0);   // hotelli nostaa lattialla istuvan näin, ja client piirtää sen saman verran alemmas
function asento(h, oma, lepo = null) {
  const hotelli = hotellinAsento(h), vanha = asennot.get(h), par = hotelliKirjoitti(h, vanha) ? arvo(h, PAR) : vanha.par;
  asennot.set(h, { oma, hotelli, lepo, par, merkki: merkki(oma) }); if (arvo(h, PAR) !== merkki(oma)) h.model.setValue(PAR, merkki(oma));
  if (arvo(h, 'figure_posture') !== oma) h.model.setValue('figure_posture', oma);
}
function kavelijanKuva(h, x, y, d, liikkuu) {
  const lepo = liikkuu ? null : seisova(h), oma = lepo || 'mv';
  const lepaa = LEPO.includes(oma), oliLepo = (asennot.get(h) || {}).lepo;
  // oma hahmo lähti liikkeelle: se nousee myös hotellissa, muuten seuraava :sit ei tee makaavalle mitään
  if (liikkuu && oliLepo && h.id === omaIndeksi()) { const i = sessio(); if (i && i.sendChatMessage) i.sendChatMessage(':stand', 0, ''); }
  asento(h, oma, lepaa ? oma : null); siirra(h, x, y, lepoKorkeus(oma), lepaa ? d - d % 2 : d);   // istuvasta ja makaavasta on kuvat vain parillisiin suuntiin, kuten hotellissa
}
function palautaAsento(h) { if (!asennot.has(h)) return; const a = hotellinAsento(h), q = asennot.get(h), par = hotelliKirjoitti(h, q) ? arvo(h, PAR) : q.par; asennot.delete(h); const b = a === 'mv' ? 'std' : a; h.model.setValue(PAR, a === 'mv' ? '' : par); if (arvo(h, 'figure_posture') !== b) h.model.setValue('figure_posture', b); }   // hotellin kävely on voinut loppua huomaamatta; jatkuvaan kävelyyn hotelli asettaa asennon askeleella itse
// helikopteri (1259-heli.js): runko ja lavat ilmassa, varjo maassa omana valeolionaan
const heli = w.A1259Heli ? w.A1259Heli.luo({ osoite: n => (typeof KUVAT === 'string' ? KUVAT + n + '.png' : KUVAT[n]), virhe }) : null;
const ILMASSA = -200;   // syvyys: lentävä kopteri piirtyy edempänäkin olevien talojen, puiden ja huoneen kattojen päälle, jotka -60:llä jäivät sen eteen (korkein talo 1040 px, eli ulottuu ruudulla 65 ruutuaskelta taakse)
const kopterit = new Map();   // kalu-id -> { x, y, oma, lento }
// Kopteri nousee vain, kun reitillä on este, joka on lentokorkeutta korkeampi. Kivien, pensaiden ja aitojen yli pääsee muutenkin (kp 31.12.2026 00:34).
const ESTEKOOT = new Map();   // 'x,y' (kartan omat) tai lib (hajonta) -> jalanjälki
for (const a of [...Ajo.KARTTA, Ajo.SEKA]) { for (const q of a.hajonta || []) if (q.koko) ESTEKOOT.set(q.lib, q.koko); for (const q of a.esineet || []) if (q.koko) ESTEKOOT.set(q.x + ',' + q.y, q.koko); }
const estekorkeudet = new Map();   // lohko -> Map('x,y' -> esteen korkeus pikseleinä)
function lohkonEsteet(cx, cy) {
  const k = cx + ',' + cy; if (estekorkeudet.has(k)) return estekorkeudet.get(k);
  const m = new Map(), l = lohko(cx, cy); let valmis = true;
  for (const q of [...l.esineet, ...l.reunat]) {
    const kuva = maisema(q.lib, q.suunta || 0, q.tila || 0); if (!kuva) { valmis = false; continue; }
    const [a, b] = ESTEKOOT.get(q.x + ',' + q.y) || ESTEKOOT.get(q.lib) || [1, 1];
    for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) { const r = (q.x + i) + ',' + (q.y + j); m.set(r, Math.max(m.get(r) || 0, -kuva.y0)); }
  }
  if (valmis) estekorkeudet.set(k, m);   // kesken latauksen lasketaan uudelleen
  return m;
}
const LAHILOHKOT = [[0, 0], [-1, 0], [0, -1], [-1, -1]];   // iso esine voi alkaa edellisestä lohkosta
const esteKorkeus = (x, y) => { if (huoneessa(x, y)) return 0; const cx = Math.floor(x / N), cy = Math.floor(y / N), r = x + ',' + y; let h = 0; for (const [a, b] of LAHILOHKOT) h = Math.max(h, lohkonEsteet(cx + a, cy + b).get(r) || 0); return h; };
const KOPTERIN_VAUHTI = 40, YLHAALLA_MS = 1000;   // EHDOTUS: nopeampi siirtymä on hyppy paikasta toiseen; näin kauan ylhäällä viimeisen korkean esteen jälkeen
// katsotaan niin kauas eteen, että nousu ehtii valmiiksi ennen estettä, ja ruutu molemmille sivuille
function korkeaEdessa(x, y, vx, vy) {
  const v = Math.hypot(vx, vy), matka = v * heli.NOUSUAIKA, ux = v > .5 ? vx / v : 1, uy = v > .5 ? vy / v : 0;
  for (let s = -1; s <= matka + 1; s++) for (let t = -1; t <= 1; t++) if (esteKorkeus(Math.round(x + ux * s - uy * t), Math.round(y + uy * s + ux * t)) > heli.KORKEUS) return true;
  return false;
}
function kopterinLento(id, x, y, nyt) {
  const q = kopterit.get(id), l = (q && q.lento) || { x, y, nyt, vx: 0, vy: 0, korkea: -Infinity }, dt = (nyt - l.nyt) / 1000;
  if (dt > .004) {
    const vx = (x - l.x) / dt, vy = (y - l.y) / dt, hyppy = Math.hypot(vx, vy) > KOPTERIN_VAUHTI, a = Math.min(1, dt * 8);
    l.vx = hyppy ? 0 : l.vx + (vx - l.vx) * a; l.vy = hyppy ? 0 : l.vy + (vy - l.vy) * a; l.x = x; l.y = y; l.nyt = nyt;
  }
  if (korkeaEdessa(x, y, l.vx, l.vy)) l.korkea = nyt;
  return l;
}
function asetaKopteri(kalu, lib, pohja, x, y, z, d, maassa) {
  const [fx, fy] = pohja, nyt = performance.now(), lento = kopterinLento(kalu.id, x, y, nyt), k = heli.kuva(lib, d, kalu.id, maassa, nyt, nyt - lento.korkea < YLHAALLA_MS), vanha = kopterit.get(kalu.id);
  siirra(kalu, x - (fx - 1) / 2, y - (fy - 1) / 2, z, 2);
  let oma = TYHJA;
  if (k) { const x0 = k.x0 + (fx - fy) * 16, y0 = k.y0 + (fx + fy - 2) * 8, syvyys = k.ilmassa ? ILMASSA : 0; oma = vanha && vanha.oma.c === k.c && vanha.oma.x0 === x0 && vanha.oma.y0 === y0 && vanha.oma.syvyys === syvyys ? vanha.oma : { c: k.c, x0, y0, syvyys }; }
  kopterit.set(kalu.id, { x, y, oma, lento });
  pueAuto(kalu, oma);
}
function kopterienVarjot(nakyy) {
  for (const [id, q] of kopterit) {
    if (!e.getRoomObject(HUONE, id, 100)) { kopterit.delete(id); heli.unohda(id); continue; }
    const nimi = 'kopteri:' + id; nakyy.add(nimi); vale(nimi, q.x, q.y, heli.varjo());
    const v = valeet.get(nimi), o = v && e.getRoomObject(HUONE, v.g, 100); if (o) o.setLocation(V(q.x, q.y, 0));
  }
}
// hyppäävän auton varjo maassa, oma ja muiden: mitä korkeammalla auto on, sitä pienempi varjo
const VARJOLLA = 0.1;   // ruutua: matalammalla auto peittää varjonsa
const hyppyvarjot = [];
function hyppyvarjo(h) {
  const n = Math.min(3, Math.round(h)); if (hyppyvarjot[n]) return hyppyvarjot[n];
  const l = 76 - n * 8, c = w.document.createElement('canvas'), g = c.getContext('2d'); c.width = l; c.height = l / 2;
  g.fillStyle = 'rgba(0,0,0,.4)';
  for (let y = 0; y < l / 2; y += 2) { const lev = Math.round(l / 4 * Math.sqrt(Math.max(0, 1 - ((y + 1 - l / 4) / (l / 4)) ** 2))) * 2; g.fillRect(l / 2 - lev, y, lev * 2, 2); }   // kahden kuvapisteen askelin kuten pelin kuvat
  return hyppyvarjot[n] = { c, ox: -l / 2, oy: -l / 4 };
}
function hyppyjenVarjot(nakyy) {
  const lista = ajo && ajo.kalu !== null && !ajo.jalka ? [['oma', ajo.x, ajo.y, ajo.h || 0]] : [];
  for (const [id, m] of autot) if (ajetut.has(id)) lista.push([id, m.nx, m.ny, m.nh || 0]);
  for (const [id, x, y, h] of lista) {
    if (h < VARJOLLA) continue;
    const nimi = 'hyppy:' + id; nakyy.add(nimi); vale(nimi, x, y, hyppyvarjo(h), LIEKKI_ALLA);
    const q = valeet.get(nimi), o = q && e.getRoomObject(HUONE, q.g, 100); if (o) o.setLocation(V(x, y, 0));
  }
}
function asetaAuto(kalu, lib, pohja, x, y, z, d, maassa = false) {
  if (heli && Ajo.lentaa({ lib })) return asetaKopteri(kalu, lib, pohja, x, y, z, d, maassa);
  const nakyva = autonSuunta(lib, d), [fx, fy] = koko(pohja, nakyva.d);
  siirra(kalu, x - (fx - 1) / 2, y - (fy - 1) / 2, z, nakyva.d);
  const oma = (nakyva.vino ? keskelle(nakyva.oma, fx, fy) : nakyva.oma) || (libSuunnat(lib) && hae(lib, nakyva.d, ajoTila(kalu, lib))) || (kalu.id < 0 ? TYHJA : null);
  if (oma) pueAuto(kalu, oma); else riisuAuto(kalu);
}
const puoli = d => (d % 2 ? (d + 7) % 8 : d);
// pakun tila 1 on poikkileikkaus sisätiloihin: ajossa piirretään aina umpikori (tila 0), parkissa client näyttää huoneen oman tilan
const AVATTAVAT = ['val_c22_punkvan', 'val_c22_beachvan'];
const ajoTila = (kalu, lib) => (kalu.id < 0 || AVATTAVAT.includes(lib) || !kalu.getState ? 0 : kalu.getState(0));
// ajossa auto piirretään omana yhtenä kuvanaan: suunta, paikka ja kuva vaihtuvat samassa ruudussa (clientin spritet tulevat ruudun jäljessä)
const ajoKuvat = (kalu, lib) => { for (const d of [2, 4]) hae(lib, d, ajoTila(kalu, lib)); };
// ---- nimilaput: ajossa olevan auton yllä kuskin nimi, clientin oman nimikyltin luokilla (tyyli tulee pelin CSS:stä)
const laput = new Map();   // auton id -> div
function nimilappu(id, nimi) {
  let d = laput.get(id);
  if (!d) {
    d = w.document.createElement('div'); d.className = 'nitro-context-menu name-only a1259-nimi';
    d.style.cssText = 'position:absolute;pointer-events:none;white-space:nowrap';
    const t = d.appendChild(w.document.createElement('div')); t.className = 'text-shadow';
    (w.document.querySelector('.nitro-room-widgets') || w.document.body).appendChild(d);
    laput.set(id, d);
  }
  if (d.firstChild.textContent !== nimi) d.firstChild.textContent = nimi;
  return d;
}
function nimilaput() {
  const geo = e.getRoomInstanceGeometry(HUONE, 1), ajot = [];
  if (ajo && !ajo.jalka) ajot.push([kaluOlio(ajo.kalu), omaIndeksi()]);
  for (const a of ajetut.values()) if (a.h && !a.jalka) ajot.push([a.kalu, a.h.id]);
  const nakyvat = [];
  for (const [o, hahmo] of ajot) {
    if (!o) continue;
    const id = o.id, kyyti = [...kyydissa].filter(([, auto]) => auto === id).map(([h]) => h.id);
    const k = autokuvat.get(o), nimi = [hahmo, ...kyyti].map(i => (kayttaja(i) || {}).name).filter(Boolean).join(', ');
    if (!k || !nimi) continue;
    const l = o.getLocation(), p = ruutuKohta(l.x, l.y, l.z); if (!p) continue;
    const s = ((geo && geo.scale) || 64) / 64 * (p.kangas.scale || 1), d = nimilappu(id, nimi);
    // kokonaisten zoomitasojen välissä client kutistaa kankaan CSS:llä; lappu on kankaan ulkopuolella, joten se kerrotaan samalla
    const g = (e.getRoomInstanceRenderingCanvasScale(HUONE, 1) || p.kangas.scale || 1) / (p.kangas.scale || 1);
    // keskelle auton kuvaa, sen yläreunan päälle
    nakyvat.push({ id, d, x: Math.round((p.x + (k.oma.x0 + k.oma.c.width / 2) * s) * g - d.offsetWidth / 2), y: Math.round((p.y + k.oma.y0 * s) * g - d.offsetHeight - 2), w: d.offsetWidth, h: d.offsetHeight });
  }
  for (const [id, d] of [...laput]) if (!nakyvat.some(q => q.id === id)) { d.remove(); laput.delete(id); }
  // päällekkäiset laput pinoon: alempi (lähempänä katsojaa) pitää paikkansa, muut nousevat sen päälle
  nakyvat.sort((a, b) => b.y - a.y || a.id - b.id);
  const paikoillaan = [];
  for (const q of nakyvat) {
    for (let osui = true; osui;) {
      osui = false;
      for (const r of paikoillaan) if (q.x < r.x + r.w && r.x < q.x + q.w && q.y < r.y + r.h && r.y < q.y + q.h) { q.y = r.y - q.h - 1; osui = true; }
    }
    paikoillaan.push(q);
    q.d.style.left = q.x + 'px'; q.d.style.top = q.y + 'px';
  }
}
function poistaLaput() { for (const d of laput.values()) d.remove(); laput.clear(); }

// ---- matkustajat: muut, jotka istuvat ajossa olevan auton omalla ruudulla, kulkevat mukana (vain piirto; ohjaus on kuskilla)
let kyydissa = new Map();   // hahmo-olio -> auton id
let omaKyyti = false;       // oma hahmo on jonkun muun kyydissä
// hahmon paikka huoneessa (palvelimen mukaan), vaikka olisimme siirtäneet sitä
const hahmonKoti = h => {
  const s = siirretyt.get(h), p = paikkaNyt(h);
  if (!s) return p;
  if (!sama(p, s.asetettu) && !sama(p, s.koti)) s.koti = p;
  return s.koti;
};
function kuljetaMatkustajat(dt) {
  const autossa = [];   // [auton olio, x, y, z, suunta, kuskin hahmo, kuskin id, auto]
  if (ajo && ajo.kalu !== null) autossa.push([kaluOlio(ajo.kalu), ajo.x, ajo.y, ajo.z, ajo.d, hahmoOlio(omaIndeksi()), omaId, ajo.lib]);
  for (const [id, a] of ajetut) { const m = autot.get(id), s = siirretyt.get(a.kalu); if (m && s) autossa.push([a.kalu, m.nx, m.ny, a.id < 0 ? 0 : s.koti.z, m.d, a.h, id, a.id < 0 ? m.auto : String(a.kalu.type).split('*')[0]]); }
  const kuskit_ = new Set(autossa.map(a => a[5]));
  const uudet = new Map(); let oma = null;
  for (const [kalu, x, y, z, d, kuski, kuskiId, lib] of autossa) {
    const s = kalu && siirretyt.get(kalu); if (!s) continue;
    let nro = 0;
    const kyytiin = h => {
      uudet.set(h, kalu.id); nro++;
      // hieman kuskia kauempana, niin kuski piirtyy päälle
      siirra(h, x + 0.5 - 0.01 * nro, y + 0.5 - 0.01 * nro, z, puoli(d));
      puekuski(h, (kayttaja(h.id) || {}).figure, lib, d, nro);
      if (h.id === omaIndeksi()) oma = { x, y, z, v: 0 };
    };
    // pyydetty kyyti: matkustajan oma hahmo voi olla huoneessa missä tahansa
    for (const [id, a] of ajetut) if (a.h && a.jalka && autot.get(id).kyyti === kuskiId) { asento(a.h, 'sit'); kyytiin(a.h); }
    if (ajo && ajo.kyyti && ajo.kyyti === kuskiId) { const h = hahmoOlio(omaIndeksi()); if (h) { asento(h, 'sit'); kyytiin(h); } }
    if (kalu.id < 0) continue;   // valikkoautossa ei ole huoneen istumapaikkoja
    const pohja = [Number(arvo(kalu, 'furniture_size_x')) || 1, Number(arvo(kalu, 'furniture_size_y')) || 1], [fx, fy] = koko(pohja, s.koti.d);
    for (const h of e.getRoomObjects(HUONE, 100) || []) {
      if (h.id < 0 || kuskit_.has(h) || uudet.has(h) || hotellinAsento(h) !== 'sit') continue;
      const p = hahmonKoti(h), dx = Math.max(s.koti.x - p.x, 0, p.x - (s.koti.x + fx - 1)), dy = Math.max(s.koti.y - p.y, 0, p.y - (s.koti.y + fy - 1));
      if (dx >= 0.5 || dy >= 0.5) continue;
      kyytiin(h);
    }
  }
  // kyydistä noussut kävelijä on jo paikallaan: vain kuva takaisin
  const jalkeilla = new Set([...ajetut.values()].filter(a => a.jalka).map(a => a.h)); if (ajo && ajo.jalka) jalkeilla.add(hahmoOlio(omaIndeksi()));
  const kaikki = new Set(e.getRoomObjects(HUONE, 100) || []);
  for (const h of kyydissa.keys()) {
    if (uudet.has(h) || kuskit_.has(h)) continue;
    if (kaikki.has(h) && jalkeilla.has(h)) riisu(h);
    else if (kaikki.has(h)) { hahmonKoti(h); riisu(h); palauta(h); } else { riisu(h); siirretyt.delete(h); }
  }
  kyydissa = uudet;
  // matkustajan kamera seuraa autoa
  if (oma) seuraa(oma.x, oma.y, oma.z, dt, 0);
  else if (omaKyyti && !ajo) kameraPois();
  omaKyyti = !!oma;
}
// ---- auton alle jäävä kävelijä lentää 1-3 ruutua ja jää hetkeksi makaamaan (1259-osumat.js); jokainen client laskee osumat itse
const liikkuvat = () => { const l = ajo && ajo.kalu !== null && !Ajo.lentaa(ajo) ? [{ avain: 'oma', x: ajo.x, y: ajo.y, vx: ajo.vx, vy: ajo.vy, d: ajo.d, pit: ajo.pit, lev: ajo.lev, h: ajo.h || 0 }] : []; for (const [id, m] of autot) if (m.kalu !== null && m.nx !== undefined && !Ajo.lentaa(m)) l.push({ avain: id, x: m.nx, y: m.ny, vx: m.vx, vy: m.vy, d: m.d, pit: m.pit, lev: m.lev, h: m.nh || 0 }); return l; };
const osumat = w.A1259Osumat ? w.A1259Osumat.luoOsumat({ e, HUONE, Ajo, tila: liikkuvat }) : null;
function ruutu() {
  if (suljettu || Number(e.activeRoomId) !== HUONE) return;
  const nyt = performance.now(), dt = Math.min(0.25, Math.max(0, (nyt - ennen) / 1000)); ennen = nyt;
  const ajossa = new Set([...autot.values()].map(m => m.kalu)); if (ajo) ajossa.add(ajo.kalu);
  const parkissa = ajossa.size ? parkkiautot(ajossa) : [];
  if (ajo) tarkistaPaikka(nyt);
  if (ajo) {
    const vapaa = ajo.kalu === null, kalu = vapaa || kaluOlio(ajo.kalu, true), h = hahmoOlio(omaIndeksi());
    if (vapaa) jalan(h, dt, nyt);
    else {
      const kisassa = !!(kierros && kierros.tila && kierros.tila.laji !== 'kierros');   // 1v1 ja ralli: vakioautot, ei vaurioita
      const muut = [...autot.values()].filter(m => m.kalu !== null && m.kalu !== ajo.kalu).map(m => ({ m, muu: ennakoi(m, nyt) }));
      for (let j = kierros && kierros.lukossa ? 0 : dt; j > 0; j -= 1 / 60) {
        Ajo.aja(ajo, ajo.jalka ? SEIS : napit, Math.min(j, 1 / 60), maasto, kisassa ? A : viritys); let isku = ajo.isku;
        if (ajo.jalka) kavele(Math.min(j, 1 / 60));
        for (const k of parkissa) { const v = Ajo.tormaaParkkiin(ajo, k); osui(k, v); isku = Math.max(isku, v); }
        for (const { m, muu } of muut) { isku = Math.max(isku, Ajo.tormaaAjajaan(ajo, muu)); m.sivu = muu.sivu; }
        if (!kisassa) kolhi(isku);
      }
      const ero = Math.hypot(ajo.x - ajo.kotiX, ajo.y - ajo.kotiY);
      if (ero > A.paikoitusSade * 2) ajo.lahtenyt = true;
      const z = ajo.z + (ajo.h || 0);
      asetaAuto(kalu, ajo.lib, ajo.pohja, ajo.x, ajo.y, z, ajo.d, !!ajo.jalka);
      const d = puoli(ajo.d), jk = ajo.jalka;
      if (jk) { kavelijanKuva(h, jk.x, jk.y, jk.d, kavelyssa(h, jk, nyt)); seuraa(jk.x, jk.y, 0, dt, 0); }
      else {
        asento(h, 'sit'); siirra(h, ajo.x + 0.5, ajo.y + 0.5, z, d);
        puekuski(h, (kayttaja(omaIndeksi()) || {}).figure, ajo.lib, ajo.d);
        seuraa(ajo.x, ajo.y, ajo.z, dt, Math.hypot(ajo.vx, ajo.vy));
      }
      if (nyt - lahetetty >= A.lahetysMs && omaId) { lahetetty = nyt; laheta({ t: 'tila', aika: nyt, x: ajo.x, y: ajo.y, vx: ajo.vx, vy: ajo.vy, d: ajo.d, auto: ajo.lib, k: ajo.k, ...(ajo.h > 0 && { h: ajo.h }), ...(jk && { jx: jk.x, jy: jk.y, jd: jk.d }) }); }
      if (ajo.kalu >= 0 && !jk && ajo.lahtenyt && !(kierros && kierros.kisassa) && !napit.size && ero < A.paikoitusSade && Math.hypot(ajo.vx, ajo.vy) < 0.5) lopeta('parkissa');
    }
  }
  // muiden ajot
  const mukana = new Set();
  for (const [id, m] of autot) {
    if (ajo && m.kalu !== null && ajo.kalu === m.kalu) continue;
    const vpohja = m.kalu < 0 ? haePohja(m.auto).pohja : null; if (m.kalu < 0 && !vpohja) continue;   // valikkoauton paketti latautuu
    const kalu = kaluOlio(m.kalu, true); if (!kalu && m.kalu !== null) continue;
    const h = (e.getRoomObjects(HUONE, 100) || []).find(o => o.id >= 0 && o.id !== omaIndeksi() && (kayttaja(o.id) || {}).name === m.nimi);
    // auto etenee omalla vauhdillaan ja vain ennusteen virhe tasoitetaan: liike ei riipu siitä, kuinka tasaisesti kuvat piirtyvät
    const nyky = ennakoi(m, nyt), k = 1 - Math.exp(-dt * VIRHEEN_HAIHTUMINEN), etenee = nyt - m.saatu < ENNUSTE_MS ? dt : 0;
    m.nx += m.vx * etenee; m.ny += m.vy * etenee; m.nx += (nyky.x - m.nx) * k; m.ny += (nyky.y - m.ny) * k; m.nh = (m.nh || 0) + ((m.h || 0) - (m.nh || 0)) * k;
    mukana.add(id);
    const vanha = ajetut.get(id);
    if (vanha && vanha.h && vanha.h !== h) { riisu(vanha.h); palauta(vanha.h); }
    if (vanha && vanha.id !== m.kalu) palautaKalu(vanha.id, vanha.kalu);
    const jk = m.jalka || null;
    if (jk) { if (m.jx === undefined) { m.jx = jk.x; m.jy = jk.y; } m.jx += (jk.x - m.jx) * Math.min(1, dt * 10); m.jy += (jk.y - m.jy) * Math.min(1, dt * 10); } else m.jx = undefined;
    ajetut.set(id, { id: m.kalu, kalu, h, jalka: jk });
    const kavelija = () => { riisu(h); kavelijanKuva(h, m.jx, m.jy, jk.d, Math.hypot(jk.x - m.jx, jk.y - m.jy) > 0.05); };
    if (!kalu) { m.nx = m.jx; m.ny = m.jy; if (h && !autot.has(m.kyyti)) kavelija(); continue; }   // ilman autoa; kyydissä olevan asettaa kuljetaMatkustajat
    const pohja = vpohja || [Number(arvo(kalu, 'furniture_size_x')) || 1, Number(arvo(kalu, 'furniture_size_y')) || 1];
    const z = m.kalu < 0 ? 0 : (siirretyt.get(kalu) || { koti: paikkaNyt(kalu) }).koti.z, lib = m.kalu < 0 ? m.auto : String(kalu.type).split('*')[0];
    asetaAuto(kalu, lib, pohja, m.nx, m.ny, z + m.nh, m.d, !!jk);
    if (h && jk) kavelija();
    else if (h) { asento(h, 'sit'); const d = puoli(m.d); siirra(h, m.nx + 0.5, m.ny + 0.5, z + m.nh, d); puekuski(h, (kayttaja(h.id) || {}).figure, lib, m.d); }
  }
  for (const [id, a] of [...ajetut]) if (!mukana.has(id)) { if (a.h) { riisu(a.h); palauta(a.h); } palautaKalu(a.id, a.kalu); ajetut.delete(id); }
  kuljetaMatkustajat(dt);
  liikutaTonaistyt(dt, ajossa);
  if (osumat) osumat.paivita(nyt);
  const istuttu = istuttuAuto();
  ohjausNakyviin(!!(ajo || istuttu));
  if (istuttu) ajoKuvat(istuttu.o, istuttu.lib);   // valmiiksi ennen lähtöä
  // ulkomaailma näkyy kaikille heti huoneeseen tullessa
  hotellinKameraPerille(performance.now());
  uusiaOlioita = false; paivitaMaailma(); ennakoiMaata();
  if (nyt - siistitty > 1000) { siistitty = nyt; siistiReunat(); }   // huoneen kalusteet voivat vaihtua
  nimilaput(); paivitaNaytot(nyt);
}

// ---- minikartta ja mittarit (1259-naytto.js), töötti ja boostin liekit (1259-tehosteet.js)
let naytto = null, tehosteet = null;
let valikko = null;
var talli = null;
var kalastus = null;
var kierros = null;   // var: yhteyden viestit voivat tulla ennen tätä riviä
// pelin paneelit omassa kerroksessaan puhekuplien (.nitro-chat-widget, z-index 20) päällä, mutta työkalurivin (70) alla
let paneelit = null;
function paivitaNaytot(nyt) {
  if (!paneelit) {
    paneelit = w.document.createElement('div'); paneelit.className = 'a1259-paneelit'; paneelit.style.cssText = 'position:absolute;inset:0;z-index:21;pointer-events:none;';
    (w.document.querySelector('.nitro-room-widgets') || w.document.body).appendChild(paneelit);
  }
  const juuri = paneelit;
  if (!naytto && w.A1259Naytto) naytto = w.A1259Naytto.luo({ juuri, Ajo });
  if (!talli && w.A1259Talli) talli = w.A1259Talli.luo({ juuri, Ajo, laheta });
  if (!kalastus && w.A1259Kalastus) kalastus = w.A1259Kalastus.luo({ juuri, Ajo, laheta, vesi: (x, y) => maasto.aine(x, y) === Ajo.AINE.VESI });
  if (kalastus) kalastus.paivita(nyt, omaId && ajo && ajo.jalka && !ajo.kyyti ? ajo.jalka : null);
  if (!kierros && w.A1259Kierros) kierros = w.A1259Kierros.luo({ juuri, Ajo, laheta, toottaa: pohjassa => { if (pohjassa) { napit.add('tootti'); omaTootti(); } else napit.delete('tootti'); }, nouse, kavelemaan, huoneeseen: () => lopeta(), valikko: () => { if (talli) talli.vaihda(false); if (valikko) valikko.vaihda(); }, talli: () => { if (valikko) valikko.sulje(); if (talli) talli.vaihda(); },
    alkuun: teko => { const q = ajo || omaKyyti ? null : istuttuAuto(); if ((ajo && ajo.kalu !== null && !Ajo.lentaa(ajo)) || (q && aloita(q))) teko(); else if (valikko) valikko.avaa(teko); } });
  if (!valikko && w.A1259Autot) valikko = w.A1259Autot.luo({ juuri, Ajo, kuva: lib => (heli && Ajo.lentaa({ lib }) ? heli.nayte(lib) : hae(lib, 2, 0)), valitse: valitseAuto });
  if (valikko) valikko.paivita(ajo && ajo.lib);
  if (!tehosteet && w.A1259Tehosteet) tehosteet = w.A1259Tehosteet.luo({ juuri });
  if (naytto) {
    const pisteet = [...autot].filter(([, m]) => (m.kalu === null ? !m.kyyti : !ajo || m.kalu !== ajo.kalu)).map(([id, m]) => ({ id, x: m.nx, y: m.ny }));
    if (ajo) pisteet.push({ id: 'oma', x: ajo.x, y: ajo.y, oma: true });
    naytto.paivita({ autot: pisteet, boosti: ajo && ajo.boosti !== undefined ? ajo.boosti : 1, boostaa: !!(ajo && ajo.boostaa), nopeus: ajo ? Math.hypot(ajo.vx, ajo.vy) : 0, vaurio: ajo && ajo.kalu !== null && !Ajo.lentaa(ajo) ? vaurio : 0 });
  }
  boostipalkki(juuri);
  tootit(); if (tehosteet) tehosteet.paivita(nyt);
  if (kierros) kierros.paivita(nyt, { auto: ajo, muut: [...autot.values()], yhteys: !!ws && ws.readyState === 1 });
}
// oman auton boosti palkkina auton alla: täysi sininen, käytössä oranssi, loppunut punainen
let palkki = null;
function boostipalkki(juuri) {
  const p = ajo && !ajo.jalka && ajo.kalu !== null ? ruutuKohta(ajo.x, ajo.y, ajo.z) : null;
  if (!p) { if (palkki) palkki.style.display = 'none'; return; }
  if (!palkki) {
    palkki = w.document.createElement('div'); palkki.className = 'a1259-boostipalkki'; palkki.title = t('Boosti (Shift)');
    palkki.style.cssText = 'position:absolute;left:0;top:0;width:64px;height:8px;box-sizing:border-box;border:1px solid #000;border-radius:4px;background:rgba(0,0,0,.6);overflow:hidden;pointer-events:none;';
    palkki.appendChild(w.document.createElement('div')).style.cssText = 'height:100%;width:100%;transform-origin:0 50%;'; juuri.appendChild(palkki);
  }
  const sk = p.kangas.scale || 1, g = (e.getRoomInstanceRenderingCanvasScale(HUONE, 1) || sk) / sk, b = ajo.boosti === undefined ? 1 : ajo.boosti, tyyli = palkki.firstChild.style;
  palkki.style.display = 'block'; palkki.style.transform = `translate(${Math.round(p.x * g - 32)}px,${Math.round((p.y + 46 * sk) * g)}px)`;
  tyyli.transform = `scaleX(${b.toFixed(3)})`; tyyli.background = ajo.boostaa ? '#ff9a2e' : ajo.boostiTyhja || b < .15 ? '#ff5b4e' : '#39c5ff';
}
// töötti soi niin kauan kuin H tai nappi on pohjassa; toisen kuskin (q) töötti vaimenee matkan mukaan
const TOOTTI_KUULUU = 15;   // ruutua, pelin omistajan pyytämä enimmäiskuuluvuus
function tootinTila(q) {
  if (q ? q.jalka || q.kalu === null : !ajo || ajo.jalka) return null;
  const x = q ? q.nx : ajo.x, y = q ? q.ny : ajo.y, p = tehosteet && ruutuKohta(x, y, q ? 0 : ajo.z); if (!p) return null;
  let voima = 1;
  if (q) { const o = ajo ? ajo.jalka || ajo : paikkaNyt(hahmoOlio(omaIndeksi())); voima = o ? 1 - Math.hypot(o.x - x, o.y - y) / TOOTTI_KUULUU : 0; if (!(voima > 0)) return null; }
  const sk = p.kangas.scale || 1, g = (e.getRoomInstanceRenderingCanvasScale(HUONE, 1) || sk) / sk;   // clientin CSS-kutistus, kuten nimilapuissa
  return { x: p.x * g, y: (p.y - 110 * sk) * g, voima, lib: q ? q.auto : ajo.lib };
}
function toottaa(q) { const t = tootinTila(q); if (t) tehosteet.toot(t); }   // lyhyt töötti
const TOOTTI_VANHA = 1000;   // ms: näin kauan ilman uutta tilaa palvelimelta toisen kuskin töötti saa soida
const TOOTIN_VALI = 350;   // ms, sama kuin palvelimella (kupla-ajopeli.js)
let tootti = { soi: false, muille: false, lahetetty: -Infinity }, soivat = new Set();
function omaTootti() {
  const t = napit.has('h') || napit.has('tootti') ? tootinTila() : null, nyt = performance.now();
  if (t || tootti.soi) tehosteet.pida('oma', t);
  tootti.soi = !!t;
  if (t && !tootti.muille && nyt - tootti.lahetetty >= TOOTIN_VALI) { tootti.muille = true; tootti.lahetetty = nyt; laheta({ t: 'toot', pitka: true }); }
  else if (!t && tootti.muille) { tootti.muille = false; laheta({ t: 'tootPois' }); }
}
function tootit() {
  if (!tehosteet) return;
  omaTootti();
  for (const id of new Set([...soivat, ...autot.keys()])) { const q = autot.get(id), t = q && q.tootti && performance.now() - q.saatu < TOOTTI_VANHA ? tootinTila(q) : null; if (t) soivat.add(id); else if (!soivat.delete(id)) continue; tehosteet.pida(id, t); }
}
// liekki auton perän taakse omana valeolionaan, joten auto peittää sen oikein; kuva vaihtuu, joten koukku ajetaan joka kerta
const LIEKIN_VAIHE = 70;   // ms
const LIEKKI_ALLA = 2;     // suhteellinen syvyys: auton ja tien (TIE_ALLA 3) välissä
function liekki(nakyy, nyt) {
  if (!ajo || !ajo.boostaa || !tehosteet || Ajo.lentaa(ajo)) return;
  const [ux, uy] = KULKU[ajo.d], l = ajo.pit + 0.1, x = ajo.x - ux * l, y = ajo.y - uy * l;
  // perä on katsojasta poispäin: liekki auton alle, mutta tien päälle (TIE_ALLA). Muuten liekki on auton edessä.
  const taka = ux + uy >= 0, nimi = taka ? 'liekki:taka' : 'liekki:etu';
  nakyy.add(nimi); vale(nimi, x, y, tehosteet.liekit(Math.floor(nyt / LIEKIN_VAIHE), ajo.d), taka ? LIEKKI_ALLA : undefined);
  const q = valeet.get(nimi), o = q && e.getRoomObject(HUONE, q.g, 100), k = q && q.vis && koukut.get(q.vis);
  if (o) o.setLocation(V(x, y, ajo.z + (ajo.h || 0))); if (k) k.seis = false;
}
// onki, siima ja koho kävelijän kohdalla, oma ja muiden
function onget(nakyy, nyt) {
  if (!kalastus) return;
  const l = ajo && ajo.jalka && kalastus.oma ? [['oma', ajo.jalka.x, ajo.jalka.y, kalastus.oma]] : [];
  for (const [id, m] of autot) if (m.onki && m.jalka && m.jx !== undefined) l.push([id, m.jx, m.jy, m.onki]);
  for (const [id, x, y, o] of l) {
    const nimi = 'onki:' + id, kuva = kalastus.kuva(o.x - x, o.y - y, !!o.nappaa, nyt), s = kuva.siirto; nakyy.add(nimi); vale(nimi, x + s, y + s, kuva);
    const q = valeet.get(nimi), olio = q && e.getRoomObject(HUONE, q.g, 100), k = q && q.vis && koukut.get(q.vis);
    if (olio) olio.setLocation(V(x + s, y + s, 0)); if (k) k.seis = false;
  }
}
const S2 = Math.SQRT1_2, KULKU = [[0, -1], [S2, -S2], [1, 0], [S2, S2], [0, 1], [-S2, S2], [-1, 0], [-S2, -S2]];

// ---- näppäimet
let chatKlikattu = false, chatValittu = false;   // valittu = klikattu eikä sen jälkeen ajettu
const chatKentta = () => { const a = document.activeElement; return a && a.closest && a.closest('.nitro-chat-input-control') ? a : null; };
// tyhjä chat-kenttä, johon client siirsi kohdistuksen itse, on pelin (kuten 1167-kavely.js); klikattu tai kirjoitettu kenttä on kirjoittamista
const kirjoittaa = () => {
  const a = document.activeElement; if (!a) return false;
  if (chatKentta()) return chatKlikattu || !/^[wasdhref ]*$/i.test(a.value || '');   // pelkät ajonäppäimet klikkaamattomassa kentässä ovat ajamista
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName) || !!a.isContentEditable;
};
const VETO = 5;   // px: pidempi liike on näkymän raahaamista
let painettu = null, pelinKlikkaus = false, chatistaPois = false;
const irti = ev => {
  const p = painettu; painettu = null;
  if (p && p.id === ev.pointerId && Math.hypot(ev.clientX - p.x, ev.clientY - p.y) <= VETO) pelinKlikkaus = chatistaPois || kavelePaikkaan(ev.clientX, ev.clientY);
};
// sama klikkaus ei saa kävelyttää hahmoa myös hotellissa
const klikkaus = ev => { if (!pelinKlikkaus) return; pelinKlikkaus = false; if (ev.target && ev.target.tagName === 'CANVAS') ev.stopImmediatePropagation(); };
const osoitin = ev => {
  pelinKlikkaus = false;
  // autossa klikkaus pois chatista vain lopettaa kirjoittamisen: hotellin kävely nostaisi autosta (kp 31.12.2026 01:30). Seuraava klikkaus toimii tavallisesti.
  chatistaPois = !!chatKentta() && !!(ajo ? !ajo.jalka || ajo.kyyti : omaKyyti || istuttuAuto());
  painettu = ev.button === 0 && ev.isPrimary && ev.target && ev.target.tagName === 'CANVAS' && !ev.ctrlKey && !ev.shiftKey && !ev.altKey ? { id: ev.pointerId, x: ev.clientX, y: ev.clientY } : null;
  chatValittu = chatKlikattu = !!(ev.target && ev.target.closest && ev.target.closest('.nitro-chat-input-control')); if ((ajo || chatistaPois) && !chatKlikattu && chatKentta()) chatKentta().blur();
};
// E, R, F ja H voivat olla myös viestin ensimmäinen kirjain: toiminto odottaa hetken, ja jos heti perään tulee toinen merkki, molemmat menevät chattiin
const KIRJOITUS_MS = 250;   // EHDOTUS: näin nopeasti perään painettu merkki on kirjoittamista
let odottaa = null;   // { merkki, ajastin }
function kohtaTeko(ev, teko) {
  if (odottaa) clearTimeout(odottaa.ajastin);
  if ([...napit].some(n => Ajo.SUUNNAT[n])) { odottaa = null; teko(); return; }   // ajonäppäin pohjassa: ei kirjoiteta
  odottaa = { merkki: ev.key, ajastin: setTimeout(() => { odottaa = null; if (ajo) teko(); }, KIRJOITUS_MS) };
}
function olikinViesti(k, merkkiNyt) {
  if (!odottaa || k.length !== 1 || k === ' ') return false;
  // töötin perään ajonäppäin tai toinen töötti on ajamista (sona 31.12.2026 01:23: HDHHHSDS meni chattiin). Merkit muistetaan: jos heti perään tulee muu kirjain, sana menee kokonaan chattiin.
  if (/^h/i.test(odottaa.merkki)) {
    if ('wasdh'.includes(k)) { odottaa.merkki += merkkiNyt; clearTimeout(odottaa.ajastin); odottaa.ajastin = setTimeout(() => { odottaa = null; }, KIRJOITUS_MS); return false; }
    if (odottaa.merkki.length > 2 || ('erfqzxc'.includes(k) && [...napit].some(n => Ajo.SUUNNAT[n]))) { clearTimeout(odottaa.ajastin); odottaa = null; return false; }   // monta ajonäppäintä peräkkäin tai ajonäppäin pohjassa: toiminto tai ohilyönti
  }
  const { merkki, ajastin } = odottaa, c = document.querySelector('.nitro-chat-input-control input, .nitro-chat-input-control textarea, input.nitro-chat-input-control, textarea.nitro-chat-input-control'); if (!c) return false;
  odottaa = null; clearTimeout(ajastin); for (const n of merkki.toLowerCase()) napit.delete(n);
  c.focus(); document.execCommand('insertText', false, merkki); chatKlikattu = true;
  return true;   // toinen merkki kirjoittuu itse, koska kenttä on nyt valittu
}
const alas = ev => {
  if (ev.ctrlKey || ev.altKey || ev.metaKey || ev.isComposing) return;
  const k = String(ev.key).toLowerCase();
  if (!ev.repeat && olikinViesti(k, ev.key)) return;
  if (k === 'enter') { if (chatKentta()) chatKlikattu = false; return; }   // viesti lähti: näppäimet ovat taas pelin
  if (chatValittu && !ev.repeat && 'erfh'.includes(k) && chatKentta()) chatKlikattu = true;
  if (k === 'shift') { if (ajo && !kirjoittaa()) napit.add('shift'); return; }
  // client siirtää kohdistuksen chattiin mistä tahansa kirjaimesta: ohilyönti ajonäppäin pohjassa tai wasd:n vierestä auton liikkuessa ei aloita viestiä, ja pohjassa pidetty ajonäppäin on ajamista
  if (ajo && k.length === 1) {
    const ohjaa = !!Ajo.SUUNNAT[k];
    if (ohjaa && ev.repeat && !chatKlikattu && chatKentta()) chatKentta().blur();
    if (!ohjaa && !' erh'.includes(k) && !(k === 'f' && ajo.jalka) && !kirjoittaa() && ([...napit].some(n => Ajo.SUUNNAT[n]) || ('qzxcf'.includes(k) && !ajo.jalka && Math.hypot(ajo.vx || 0, ajo.vy || 0) > 1))) { ev.preventDefault(); ev.stopImmediatePropagation(); return; }
  }
  if (k === 'escape') { if (valikko && valikko.auki) valikko.sulje(); else if (!ajo) return; else if (!ev.repeat) { if (ajo.jalka || kilpailussa()) lopeta(); else nouse(); } }   // ensin ulos autosta, kävellessä takaisin huoneeseen
  else if (k === 'r') { if (!ajo || ajo.kalu === null || kirjoittaa()) return; if (!ev.repeat) kohtaTeko(ev, () => laheta({ t: 'reset' })); }
  else if (k === 'f') { if (!ajo || !ajo.jalka || !kalastus || kirjoittaa()) return; if (!ev.repeat) kohtaTeko(ev, () => { if (ajo.jalka) kalastus.teko(); }); }
  else if (k === ' ' || k === 'e' || k === 'h') { if (!ajo || kirjoittaa()) return; if (!ev.repeat) { if (k === 'h') { napit.add('h'); omaTootti(); if (!odottaa) kohtaTeko(ev, () => {}); } else if (k === 'e') kohtaTeko(ev, nouse); else nouse(); } }
  else {
    if (!Ajo.SUUNNAT[k] || kirjoittaa()) return;
    if (!ajo) { if (omaKyyti) { ilmoitus = t('auto on varattu'); return; } const a = istuttuAuto(); if (!a || !aloita(a)) return; }
    napit.add(k); chatValittu = false;
  }
  ev.preventDefault(); ev.stopImmediatePropagation();
};
const ylos = ev => { napit.delete(String(ev.key).toLowerCase()); };
const nollaa = () => napit.clear();
w.addEventListener('keydown', alas, true); w.addEventListener('keyup', ylos, true); w.addEventListener('blur', nollaa); w.document.addEventListener('visibilitychange', nollaa);
w.addEventListener('pointerdown', osoitin, true); w.addEventListener('pointerup', irti, true); w.addEventListener('click', klikkaus, true);

// ---- tahti: clientin päivityksen edellä, jotta siirrot näkyvät samassa kuvassa
let raf = 0, kaare = null;
const askel = () => { try { ruutu(); } catch (err) { if (virheet.length < 1 || !virheet[virheet.length - 1].startsWith('ruutu ')) virhe('ruutu', err); } };
const rm = e._roomManager;
if (rm && typeof rm.update === 'function') {
  const alku = rm.update, oma = function (...a) { if (!suljettu) askel(); return alku.apply(this, a); };
  rm.update = oma; kaare = { alku, oma };
} else {
  const kierros = () => { if (suljettu) return; raf = requestAnimationFrame(kierros); askel(); };
  raf = requestAnimationFrame(kierros);
}
// huone vaihtui: kaikki pois, vaikka clientin päivitys ei enää kutsuisi meitä
const vahti = setInterval(() => { if (Number(e.activeRoomId) !== HUONE) rajapinta.pura(); }, 500);

const rajapinta = w.a1259 = {
  virheet, lopeta,
  get ajo() { return ajo; },
  get muut() { return autot; }, get omaId() { return omaId; }, pohja: lib => haePohja(lib).pohja,
  get ilmoitus() { return ilmoitus; },
  get yhteys() { return !!ws && ws.readyState === 1; },
  get valeita() { return valeet.size; },
  get lataus() { return { puuttuu, vajaa, karkeita, pohjia: pohjakuvat.size, pohjiaJonossa: pohjaRata.length, maakuvia: maakuvat.size, edessa: edessa.length, edessaPuuttuu: edessa.filter(k => !maakuvat.has(k)).length, kuviaJonossa: latausjono.length + latauksia }; },
  istuttu() { const a = istuttuAuto(); return a ? { kalu: a.id, lib: a.lib, x: a.cx, y: a.cy } : null; },
  get kierros() { return kierros; },
  get tonaistyja() { return tonaistyt.size; },
  get kaatuneita() { return osumat ? osumat.kaatuneita : 0; },
  valitseAuto, nouse, kavelemaan,
  kuvat: { autonSuunta, hae, kuskiAutossa },   // koontikuvaa ja testiä varten
  autotHuoneessa: () => huoneenAutot().map(a => ({ kalu: a.id, lib: a.lib, x: a.cx, y: a.cy, d: a.koti.d })),
  pura() {
    if (suljettu) return;
    lopeta();
    suljettu = true;
    clearTimeout(uusinta); clearInterval(vahti); cancelAnimationFrame(raf);
    if (kaare && rm.update === kaare.oma) rm.update = kaare.alku;
    for (const a of ajetut.values()) { if (a.h) { riisu(a.h); palauta(a.h); } palautaKalu(a.id, a.kalu); }
    for (const id of [...valikkoautot.keys()]) palautaKalu(id);
    if (valikko) valikko.pura(); if (talli) talli.pura(); if (kalastus) kalastus.pura();
    ajetut.clear(); siivoaMaailma(); poistaLaput(); ohjausNakyviin(false);
    if (naytto) naytto.pura(); if (tehosteet) tehosteet.pura(); if (osumat) osumat.pura(); if (kierros) kierros.pura(); if (paneelit) paneelit.remove();
    for (const h of kyydissa.keys()) { riisu(h); palauta(h); }
    kyydissa.clear(); if (omaKyyti) kameraPois();
    for (const k of tonaistyt.values()) palauta(k.o);
    tonaistyt.clear();
    for (const o of [...kuskit.keys()]) riisu(o); for (const o of [...autokuvat.keys()]) riisuAuto(o);   // yksikään sprite ei saa jäädä näyttämään omaa kuvaa
    w.removeEventListener('keydown', alas, true); w.removeEventListener('keyup', ylos, true); w.removeEventListener('blur', nollaa); w.document.removeEventListener('visibilitychange', nollaa); w.removeEventListener('pointerdown', osoitin, true); w.removeEventListener('pointerup', irti, true); w.removeEventListener('click', klikkaus, true);
    if (ws) { ws.onclose = null; ws.onmessage = null; ws.close(); ws = null; }
    // omat kuvat pois, kun client on ehtinyt lopettaa niiden piirtämisen: muuten jokainen päivitys jättäisi vanhan version kuvat muistiin
    setTimeout(() => { for (const c of [...tekstuurit.keys()]) vapauta({ c }); for (const m of [solut, rakeet, kaarikuvat, kuvat, vinot, takakuvat, kuskikuvat, rajatut, keskitetyt]) m.clear(); rajapalat = []; oviKuva = null; }, 1500);
    if (w.a1259 === rajapinta) delete w.a1259;
  },
};
yhdista(0);
return () => rajapinta.pura();
