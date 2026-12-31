// Huone 1369: muurin yläreunan 32 px vinot viipaleet piilotettujen reunapalikoiden (bc_block_1) kohdalle.
// Sininen seinä on huoneen oma seinätaso, joten sen edessä seisovat vartijat ja muurilla kävelevät
// pelaajat piirtyvät muurin päälle. Viipale piirtää saman seinäkuvion vartijoiden eteen (jalat piiloon),
// mutta kello, koristeet, portaat ja silta (x > 31) jäävät ennalleen.
// Koukku samoin kuin huoneet/1369-veri.js: koukuta, tekstuuri, vaihdaKuva.
// Palauttaa siivousfunktion.
'use strict';
const HUONE = 1369;
const KAT_LATTIA = 10;
const w = window;
const e = w.NitroDevTools && w.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== HUONE) return () => {};
if (w.squidMuuri && typeof w.squidMuuri.pois === 'function') w.squidMuuri.pois();

const VERSIO = '1369-muuri-3';
const MUURI_PALIKKA = 'bc_block_1';
const VIIPALE_LEVEYS = 32;
const VIIPALE_PAKSUUS = 36;           // peittää NPC-vartijan jalat (21-22 px) ja pelaajan jalat (29-30 px)
const KANVAS_KORKEUS = 17 + VIIPALE_PAKSUUS; // 17 px nousu + 36 px seinää = 53 px
const VIIPALE_OX = -16;               // keskitetty palikan ruutupisteeseen [-16, +16)
const VIIPALE_OY = -65;               // mitattu 31.12.2026 kuvista viipaleilla ja ilman: -71 oli 6 px seinän reunan yläpuolella
const SYVYYS_VIIPALE = -4.5;          // NPC-vartijan kohdalla on 4 ruutua taaemman palikan viipale: ero 3,98 (mitattu kankaalta); kello -5
const TARKISTUS_MS = 2000;            // sama väli kuin aiemmassa palikoiden piilotuksessa

// Seinätason tarkka 4x2-pisteinen kuvio ja yläreunan porrastus (mitattu seina-live.png:stä, scale 64).
const VARI_POHJA = [161, 199, 199, 255];  // #a1c7c7
const VARI_PISTE = [179, 209, 209, 255];  // #b3d1d1
const kuvioVari = (nousu, dy) => (((nousu + dy * 2) & 3) === 3) ? VARI_PISTE : VARI_POHJA;

// Seinäkerrosten (SG_Hohenheim_MurBle, 4 ruutua leveä) yläreunan peite: sama kuvio valkoisen ja mustan sauman päälle.
const SEINAPALA = 'SG_Hohenheim_MurBle';
const PEITE_LEVEYS = 134, PEITE_PAKSUUS = 10, PEITE_OX = -6, PEITE_OY = -304;
// Vartija seinän reiässä: kuvat/1369/reika-<tila>.png, 6 = tähystää, 8 = ase ulkona. Sama paikka kuin vartijan omalla kuvalla.
const VARTIJA = 'SG_Yvess5_Figurine1';
const REIKA_KUVAT = 'https://nipanii.github.io/huone-efektit/kuvat/1369/';
const REIKA_OX = -32, REIKA_OY = -112;

let suljettu = false;
let ajastin = null;

// Palauttaa 'vasen' | 'oikea' | 'kulma' | 'paa' (viimeinen ennen siltaa) | 'piilo' | null.
const luokittelePalikka = (l) => {
  if (!l) return null;
  const x = Math.round(l.x);
  const y = Math.round(l.y);
  const z = Number(l.z);
  if (z >= 7) {
    if (x === 0 && y >= 1 && y <= 54) return 'vasen';
    if (y === 0 && x >= 1 && x <= 30) return 'oikea';
    if (y === 0 && x === 31) return 'paa';
    if (x === 0 && y === 0) return 'kulma';
  }
  if (y === 1 && (x === 22 || x === 23)) return 'piilo';
  return null;
};

const haeHuoneInstanssi = () => {
  if (typeof e.getRoomInstance === 'function') {
    try { return e.getRoomInstance(HUONE); } catch (err) { /* ignore */ }
  }
  if (typeof e.getRoomObjects === 'function') {
    return { getRoomObjectsForCategory: (kat) => e.getRoomObjects(HUONE, kat) };
  }
  return null;
};

const uusiKanvas = (leveys, korkeus) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, leveys);
  c.height = Math.max(1, korkeus);
  return c;
};

const kankaat = new Set();
const teeViipaleKangas = (puoli) => {
  const c = uusiKanvas(VIIPALE_LEVEYS, KANVAS_KORKEUS);
  const g = c.getContext('2d');
  if (g && typeof g.createImageData === 'function' && typeof g.putImageData === 'function') {
    const img = g.createImageData(VIIPALE_LEVEYS, KANVAS_KORKEUS);
    const d = img.data;
    for (let dx = 0; dx < VIIPALE_LEVEYS; dx++) {
      const tx = puoli === 'oikea' || puoli === 'paa' ? (VIIPALE_LEVEYS - 1 - dx) : dx;
      // Kulmassa vasen puolikas nousee ja oikea laskee.
      const nousu = puoli === 'kulma' ? Math.min(dx, VIIPALE_LEVEYS - 1 - dx) : dx;
      const top = 17 - ((nousu + 1) >> 1);
      // Sillan yläpinta alkaa viimeisen viipaleen puolivälistä ja nousee oikealle.
      const ala = puoli === 'paa' && tx >= 16 ? 45 - ((tx - 15) >> 1) : KANVAS_KORKEUS;
      for (let k = 0; k < VIIPALE_PAKSUUS; k++) {
        const dy = top + k;
        if (dy < 0 || dy >= ala) continue;
        let v;
        v = kuvioVari(nousu, dy);   // ei reunaviivoja (omistaja 31.12.2026 07:11)
        const i = (dy * VIIPALE_LEVEYS + tx) * 4;
        d[i] = v[0]; d[i + 1] = v[1]; d[i + 2] = v[2]; d[i + 3] = v[3];
      }
    }
    g.putImageData(img, 0, 0);
  }
  kankaat.add(c);
  return c;
};

const teePeiteKangas = (peili) => {
  const c = uusiKanvas(PEITE_LEVEYS, PEITE_PAKSUUS + (PEITE_LEVEYS >> 1));
  kankaat.add(c);
  const g = c.getContext('2d');
  if (!g || typeof g.fillRect !== 'function') return c;
  for (let x = 0; x < PEITE_LEVEYS; x++) {
    const px = peili ? PEITE_LEVEYS - 1 - x : x;
    for (let k = 0; k < PEITE_PAKSUUS; k++) {
      const y = (x >> 1) + k;
      g.fillStyle = `rgb(${kuvioVari(x, y).slice(0, 3).join(',')})`;
      g.fillRect(px, y, 1, 1);
    }
  }
  return c;
};
const peiteKankaat = { oikea: teePeiteKangas(false), vasen: teePeiteKangas(true) };

const viipaleKankaat = {
  vasen: teeViipaleKangas('vasen'),
  oikea: teeViipaleKangas('oikea'),
  kulma: teeViipaleKangas('kulma'),
  paa: teeViipaleKangas('paa'),
};

const paivitetty = (vis, s) => {
  if (s && s.increaseUpdateCounter) s.increaseUpdateCounter();
  if (vis && vis.updateSpriteCounter !== undefined) vis.updateSpriteCounter++;
};

// Mallin arvo voi olla vanha 0 (skripti päivittyi piilotuksen aikana), eikä pysäytetty kaluste lue sitä.
// Viipale näkyy siksi aina, paitsi kun oma kaukoputki on auki.
const asetaAlfa = (vis) => {
  const s = vis && vis.sprites && vis.sprites[0];
  const a = w.squid1369Peli && w.squid1369Peli.kaukoputki ? 0 : 255;
  if (s && s.alpha !== a) { s.alpha = a; paivitetty(vis, s); }
};

// ---- piirtokoukut ja yhteiset tekstuurit (sama malli kuin 1369-veri.js)
const koukut = new Map();           // visualization -> { alku, oma, jalki, seis, scale, orig }
function koukuta(vis, jalkeen) {
  let k = koukut.get(vis);
  if (k) { k.jalki = jalkeen; k.seis = false; return; }
  if (!vis || typeof vis.update !== 'function') return;
  k = { alku: vis.update, jalki: jalkeen, seis: false, scale: undefined, orig: new Map() };
  k.oma = function (geometry, ...muut) {
    const scale = (geometry && geometry.scale) || 64;
    if (!k.seis || k.scale !== scale) k.alku.call(this, geometry, ...muut);
    if (k.jalki && (!k.seis || k.scale !== scale)) {
      try { k.seis = k.jalki(this, scale, k.orig) === true; k.scale = scale; }
      catch (err) { k.jalki = null; }
    }
    if (k.jalki) asetaAlfa(this);
  };
  vis.update = k.oma;
  koukut.set(vis, k);
}

function irrota(vis) {
  const k = koukut.get(vis);
  if (!k) return;
  k.jalki = null;
  if (vis.update === k.oma) vis.update = k.alku;
  for (const [s, o] of k.orig) {
    if (!s) continue;
    s.texture = o.texture;
    s.offsetX = o.offsetX;
    s.offsetY = o.offsetY;
    s.visible = o.visible;
    s.flipH = o.flipH;
    s.flipV = o.flipV;
    s.relativeDepth = o.relativeDepth;
    s.alpha = o.alpha;
    paivitetty(vis, s);
  }
  k.orig.clear();
  koukut.delete(vis);
}

let Tekstuuri = null;
const tekstuurit = new Map();       // yhteinen kanvas -> { scale: tekstuuri }

function varmistaTekstuuriLuokka(vis) {
  if (Tekstuuri) return Tekstuuri;
  const s = vis && vis.sprites && vis.sprites[0];
  const t = s && s.texture && s.texture.constructor;
  if (!t || typeof t.from !== 'function') return null;
  Tekstuuri = t;
  return Tekstuuri;
}

function tekstuuri(vis, c, scale) {
  if (!varmistaTekstuuriLuokka(vis)) return null;
  let omat = tekstuurit.get(c);
  if (!omat) tekstuurit.set(c, omat = {});
  if (!omat[scale]) {
    let k = c;
    if (scale !== 64) {
      k = uusiKanvas(Math.max(1, Math.round(c.width * scale / 64)), Math.max(1, Math.round(c.height * scale / 64)));
      const x = k.getContext('2d');
      if (x) {
        x.imageSmoothingEnabled = false;
        x.drawImage(c, 0, 0, k.width, k.height);
      }
      kankaat.add(k);
    }
    omat[scale] = Tekstuuri.from(k);
  }
  return omat[scale];
}

function talletaAlkup(orig, s) {
  if (s && !orig.has(s)) {
    orig.set(s, {
      texture: s.texture,
      offsetX: s.offsetX,
      offsetY: s.offsetY,
      visible: s.visible,
      flipH: s.flipH,
      flipV: s.flipV,
      relativeDepth: s.relativeDepth,
      alpha: s.alpha,
    });
  }
}

function vaihdaKuva(vis, scale, c, ox, oy, syvyys, orig) {
  const s = vis.sprites && vis.sprites[0];
  if (!s) return false;
  const t = tekstuuri(vis, c, scale);
  if (!t) return false;
  talletaAlkup(orig, s);
  const x = Math.round(ox * scale / 64);
  const y = Math.round(oy * scale / 64);
  if (s.texture !== t || s.offsetX !== x || s.offsetY !== y || !s.visible || s.flipH || s.flipV || (syvyys !== undefined && s.relativeDepth !== syvyys)) {
    s.flipH = false;
    s.flipV = false;
    s.texture = t;
    s.offsetX = x;
    s.offsetY = y;
    s.visible = true;
    if (syvyys !== undefined) s.relativeDepth = syvyys;
    paivitetty(vis, s);
  }
  for (let i = 1; i < vis.sprites.length; i++) {
    const q = vis.sprites[i];
    if (q) {
      talletaAlkup(orig, q);
      if (q.visible) { q.visible = false; paivitetty(vis, q); }
    }
  }
  return true;
}

// Asettaa yhden spriten kuvan; palauttaa aina false, joten kalusteen oma päivitys jatkuu (kääntö, tilan vaihto).
function asetaSprite(vis, scale, s, c, ox, oy, syvyys, orig) {
  const t = s && tekstuuri(vis, c, scale);
  if (!t) return;
  talletaAlkup(orig, s);
  const x = Math.round(ox * scale / 64), y = Math.round(oy * scale / 64);
  if (s.texture === t && s.offsetX === x && s.offsetY === y && s.visible && !s.flipH && s.relativeDepth === syvyys) return;
  s.texture = t; s.offsetX = x; s.offsetY = y; s.visible = true; s.flipH = false; s.flipV = false; s.relativeDepth = syvyys;
  paivitetty(vis, s);
}

function peitaSauma(vis, scale, orig) {
  const eka = vis.sprites && vis.sprites[0], s = vis.sprites && vis.sprites[4];
  if (!eka || !s || !eka.width || eka.width <= 1) return false;
  const oikea = eka.flipH;            // suunta 4 = takaseinä, piirretään peilattuna
  asetaSprite(vis, scale, s, oikea ? peiteKankaat.oikea : peiteKankaat.vasen,
    oikea ? PEITE_OX : -PEITE_OX - PEITE_LEVEYS, PEITE_OY, -0.003, orig);
  return false;
}

// Seinällä seisova vartija (kävelysilta z >= 7) näkyy reiässä. Kentän ja huoneiden vartijat jäävät ennalleen.
const reikaKankaat = { 6: null, 8: null };
// Vartija kääntyy tähdätessään, mutta reikä pysyy seinän suuntaisena: puoli luetaan paikasta, ei katseesta.
const reianSeina = (l) => Number(l.z) < 7 ? null : Math.round(l.y) === 1 ? 'oikea' : Math.round(l.x) === 1 ? 'vasen' : null;
function vartijaReikaan(o) {
  return (vis, scale, orig) => {
    const s = vis.sprites && vis.sprites[0];
    const l = o.getLocation && o.getLocation(), seina = l && reianSeina(l);
    if (!s || !seina) return false;
    const kuva = reikaKankaat[Number(o.getState && o.getState(0)) === 8 ? 8 : 6];
    if (!kuva) return false;
    asetaSprite(vis, scale, s, kuva[seina], REIKA_OX, REIKA_OY, 0, orig);
    return false;
  };
}
function lataaReika(tila) {
  if (typeof Image !== 'function') return;
  const im = new Image();
  im.crossOrigin = 'anonymous';
  im.onload = () => {
    if (suljettu) return;
    const tee = (peili) => {
      const c = uusiKanvas(im.width, im.height), g = c.getContext('2d');
      if (peili) { g.translate(im.width, 0); g.scale(-1, 1); }
      g.drawImage(im, 0, 0);
      kankaat.add(c);
      return c;
    };
    reikaKankaat[tila] = { oikea: tee(false), vasen: tee(true) };
    kasitteleMuurinPalikat();
  };
  im.src = `${REIKA_KUVAT}reika-${tila}.png?v=1`;
}

// Piilotetut (portaat) ja koukutetut reunapalat.
const piilotetutPalikat = new Map();
const viipalePalikat = new Set();

function kasitteleMuurinPalikat() {
  if (suljettu) return;
  try {
    const ri = haeHuoneInstanssi();
    if (!ri || typeof ri.getRoomObjectsForCategory !== 'function') return;
    const geo = e.getRoomInstanceGeometry && e.getRoomInstanceGeometry(HUONE, 1);
    const scale = (geo && geo.scale) || 64;
    for (const o of ri.getRoomObjectsForCategory(KAT_LATTIA) || []) {
      if (!o || typeof o.getLocation !== 'function') continue;
      if (o.type === SEINAPALA || o.type === VARTIJA) {
        const v = o.visualization, l = o.getLocation();
        if (!v || !v.sprites || koukut.has(v)) continue;
        if (o.type === VARTIJA && (Number(l.z) < 7 || !reikaKankaat[6] || !reikaKankaat[8])) continue;
        koukuta(v, o.type === SEINAPALA ? peitaSauma : vartijaReikaan(o));
        const k = koukut.get(v);
        if (k && k.jalki) k.jalki(v, scale, k.orig);
        continue;
      }
      if (o.type !== MUURI_PALIKKA) continue;
      const luokka = luokittelePalikka(o.getLocation());
      if (!luokka) continue;
      if (luokka === 'piilo') {
        if (!o.model || typeof o.model.setValue !== 'function' || typeof o.model.getValue !== 'function') continue;
        const a = o.model.getValue('furniture_alpha_multiplier');
        if (a === 0) continue;
        if (!piilotetutPalikat.has(o)) piilotetutPalikat.set(o, a);
        o.model.setValue('furniture_alpha_multiplier', 0);
        continue;
      }
      const vis = o.visualization;
      if (!vis || koukut.has(vis)) continue;
      const kangas = viipaleKankaat[luokka];
      koukuta(vis, (v, sc, orig) => vaihdaKuva(v, sc, kangas, VIIPALE_OX, VIIPALE_OY, SYVYYS_VIIPALE, orig));
      const k = koukut.get(vis);
      if (k && k.jalki) {
        k.seis = k.jalki(vis, scale, k.orig) === true;
        k.scale = scale;
        asetaAlfa(vis);
      }
      viipalePalikat.add(vis);
    }
  } catch (err) { /* ignore */ }
}

function pois() {
  if (suljettu) return;
  suljettu = true;
  if (ajastin !== null) {
    clearInterval(ajastin);
    ajastin = null;
  }
  for (const vis of [...koukut.keys()]) irrota(vis);
  viipalePalikat.clear();
  for (const [o, a] of piilotetutPalikat) {
    try { o.model.setValue('furniture_alpha_multiplier', a == null ? 1 : a); } catch (err) { /* ignore */ }
  }
  piilotetutPalikat.clear();
  for (const omat of tekstuurit.values()) {
    for (const t of Object.values(omat)) {
      if (t && typeof t.destroy === 'function') t.destroy(true);
    }
  }
  tekstuurit.clear();
  for (const c of kankaat) { c.width = 0; c.height = 0; }
  kankaat.clear();
  if (w.squidMuuri === rajapinta) delete w.squidMuuri;
}

const rajapinta = w.squidMuuri = {
  versio: VERSIO,
  ox: VIIPALE_OX,
  oy: VIIPALE_OY,
  leveys: VIIPALE_LEVEYS,
  paksuus: VIIPALE_PAKSUUS,
  korkeus: KANVAS_KORKEUS,
  syvyys: SYVYYS_VIIPALE,
  luokittelePalikka,
  reianSeina,
  paivita: kasitteleMuurinPalikat,
  maara: () => viipalePalikat.size,
  piilotettuja: () => piilotetutPalikat.size,
  pois,
};

kasitteleMuurinPalikat();
lataaReika(6);
lataaReika(8);
ajastin = setInterval(kasitteleMuurinPalikat, TARKISTUS_MS);

return () => pois();
