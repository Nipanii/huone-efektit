// Huone 1369: muurin yläreunan 32 px vinot viipaleet piilotettujen reunapalikoiden (bc_block_1) kohdalle.
// Sininen seinä on huoneen oma seinätaso, joten sen edessä seisovat vartijat ja muurilla kävelevät
// pelaajat piirtyvät muurin päälle. Viipale piirtää saman seinäkuvion vartijoiden eteen (jalat piiloon),
// mutta kello, koristeet, portaat ja silta (x > 31) jäävät ennalleen.
// Koukku samoin kuin huoneet/1369-veri.js: koukuta, tekstuuri, vaihdaKuva.
// Palauttaa siivousfunktion.
'use strict';
const AS = (typeof window !== 'undefined' && window.squidAsetukset && typeof kupla !== 'undefined' && kupla && kupla.roomId && window.squidAsetukset[Number(kupla.roomId())]) || {}; // huonekohtaiset luvut (esim. 1381-asetukset.js)
const HUONE = AS.huone || 1369;
const KAT_LATTIA = 10;
const KAT_HAHMOT = 100;
const w = window;
const e = w.NitroDevTools && w.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== HUONE) return () => {};
if (w.squidMuuri && typeof w.squidMuuri.pois === 'function') w.squidMuuri.pois();

const VERSIO = '1369-muuri-5';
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

// Pelaajavartija seinän reiässä: sama reikä, kehys, niitit ja kaltevuus kuin reika-6.png:ssä,
// nostettuna seisovan hahmon pään ja hartioiden kohdalle.
// Pala on 16 px palikkaa leveämpi kummaltakin puolelta, jotta 90 px leveä asu ei pilkistä sen takaa.
// Koordinaatit x, y lasketaan yhä palikan reunasta (0..63), marginaali on niiden ulkopuolella.
const PALA_MX = 16, PALA_MY = 8;
const PALA_LEVEYS = 64 + 2 * PALA_MX;
const PALA_KORKEUS = 152 + 2 * PALA_MY;
const PALA_OX = -32 - PALA_MX;
const PALA_OY = -156 - PALA_MY;
const REIKA_X0 = 18;
const REIKA_X1 = 47;
const REIKA_Y0 = 40;
const REIKA_KUVA_Y0 = 36;
const REIKA_KORK = 34;
const REIKA_R = 5;
const PAA_X = REIKA_X1 + REIKA_R + 1;  // takamuurin viimeinen ruutu (x = 31): seinä loppuu reiän kehykseen
const SYVYYS_TAUSTA = 0;
const SYVYYS_VARTIJA = -12;           // vartijan aukko viereisen pelaajan seinäpalan edessä, muuten pala leikkaa sen

const VARI_KEHYS = [172, 206, 208, 255];
const VARI_KEHYS_ULKO = [118, 152, 156, 255];
const VARI_KEHYS_SIS = [84, 108, 114, 255];
const VARI_NIITTI = [236, 246, 246, 255];
const VARI_NIITTI_VARJO = [104, 136, 140, 255];
const VARI_TAUSTA = [12, 15, 19, 255];
const VARI_TAUSTA_REUNA = [58, 58, 50, 255];

const reikaAla = (x) => REIKA_Y0 + ((x - REIKA_X0) >> 1);
const reikaSis = (x, y, r = 0) => (
  x >= REIKA_X0 - r &&
  x <= REIKA_X1 + r &&
  y >= reikaAla(x) - r &&
  y < reikaAla(x) + REIKA_KORK + r
);
const NIITIT = new Set();
const NIITTI_VARJOT = new Set();
for (const k of [-2, 10, 22, 34]) {
  for (const nx of [REIKA_X0 - 3, REIKA_X1 + 3]) {
    const ny = reikaAla(nx) + k;
    NIITIT.add(nx + ',' + ny);
    NIITTI_VARJOT.add((nx + 1) + ',' + (ny + 1));
  }
}
for (const nx of [26, 38]) {
  for (const ny of [reikaAla(nx) - 3, reikaAla(nx) + REIKA_KORK + 2]) {
    NIITIT.add(nx + ',' + ny);
    NIITTI_VARJOT.add((nx + 1) + ',' + (ny + 1));
  }
}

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
const asetaAlfa = (vis, k) => {
  const s = vis && vis.sprites && vis.sprites[0];
  const a = w.squid1369Peli && w.squid1369Peli.kaukoputki ? 0 : 255;
  if (s && s.alpha !== a) { s.alpha = a; paivitetty(vis, s); }
  if (k && k.taustaAktiivinen) {
    const s1 = vis && vis.sprites && vis.sprites[1];
    if (s1 && s1.alpha !== a) { s1.alpha = a; paivitetty(vis, s1); }
  }
};

// ---- piirtokoukut ja yhteiset tekstuurit (sama malli kuin 1369-veri.js)
const koukut = new Map();           // visualization -> { alku, oma, jalki, seis, scale, orig, tila, haeTila, taustaAktiivinen }
function koukuta(vis, jalkeen, haeTila) {
  let k = koukut.get(vis);
  if (k) { k.jalki = jalkeen; k.haeTila = haeTila || null; k.seis = false; return; }
  if (!vis || typeof vis.update !== 'function') return;
  k = { alku: vis.update, jalki: jalkeen, haeTila: haeTila || null, seis: false, scale: undefined, tila: undefined, taustaAktiivinen: false, orig: new Map() };
  k.oma = function (geometry, ...muut) {
    const scale = (geometry && geometry.scale) || 64;
    const uusiTila = k.haeTila ? k.haeTila() : undefined;
    const muuttui = !k.seis || k.scale !== scale || (uusiTila !== undefined && k.tila !== uusiTila);
    if (muuttui) k.alku.call(this, geometry, ...muut);
    if (k.jalki && muuttui) {
      try {
        k.seis = k.jalki(this, scale, k.orig, k) === true;
        k.scale = scale;
        k.tila = uusiTila;
      } catch (err) { k.jalki = null; }
    }
    if (k.jalki) asetaAlfa(this, k);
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
const taustaKankaat = { oikea: null, vasen: null };
const pelaajaKankaat = new Map();
let aseData = null;                 // { width, height, data } poimittuna reika-8 vs reika-6 eroista

function asetaPikseli(d, wPx, x, y, v) {
  const i = (y * wPx + x) * 4;
  d[i] = v[0]; d[i + 1] = v[1]; d[i + 2] = v[2]; d[i + 3] = v[3];
}
const asetaPalaan = (d, x, y, v) => asetaPikseli(d, PALA_LEVEYS, x + PALA_MX, y + PALA_MY, v);

function haeTaustaKangas(puoli) {
  if (taustaKankaat[puoli]) return taustaKankaat[puoli];
  const c = uusiKanvas(PALA_LEVEYS, PALA_KORKEUS);
  const g = c.getContext('2d');
  if (g && typeof g.createImageData === 'function' && typeof g.putImageData === 'function') {
    const img = g.createImageData(PALA_LEVEYS, PALA_KORKEUS);
    const d = img.data;
    for (let y = 0; y < 152; y++) {
      for (let x = 0; x < 64; x++) {
        if (!reikaSis(x, y, 0)) continue;
        const px = puoli === 'vasen' ? 63 - x : x;
        const v = (REIKA_X1 - x < 4) ? VARI_TAUSTA_REUNA : VARI_TAUSTA;
        asetaPalaan(d, px, y, v);
      }
    }
    g.putImageData(img, 0, 0);
  }
  kankaat.add(c);
  taustaKankaat[puoli] = c;
  return c;
}

function poimiAseData() {
  if (aseData || !reikaKankaat[6] || !reikaKankaat[8]) return;
  try {
    const c6 = reikaKankaat[6].oikea;
    const c8 = reikaKankaat[8].oikea;
    const g6 = c6 && c6.getContext && c6.getContext('2d');
    const g8 = c8 && c8.getContext && c8.getContext('2d');
    if (!g6 || !g8 || typeof g6.getImageData !== 'function' || typeof g8.getImageData !== 'function') return;
    const cw = Math.min(c6.width, c8.width);
    const ch = Math.min(c6.height, c8.height);
    if (cw <= 0 || ch <= 0) return;
    const d6 = g6.getImageData(0, 0, cw, ch).data;
    const d8 = g8.getImageData(0, 0, cw, ch).data;
    const out = new Uint8ClampedArray(cw * ch * 4);
    let loytyi = 0;
    for (let i = 0; i < out.length; i += 4) {
      const eri = d8[i] !== d6[i] || d8[i + 1] !== d6[i + 1] || d8[i + 2] !== d6[i + 2] || d8[i + 3] !== d6[i + 3];
      if (eri && d8[i + 3] > 0) {
        out[i] = d8[i]; out[i + 1] = d8[i + 1]; out[i + 2] = d8[i + 2]; out[i + 3] = d8[i + 3];
        loytyi++;
      }
    }
    if (loytyi > 0) aseData = { width: cw, height: ch, data: out };
  } catch (err) { /* ignore */ }
}

function haePelaajaKangas(puoli, maski, ase) {
  const kaytaAse = !!(ase && aseData);
  const avain = `${puoli}:${maski}:${kaytaAse ? 1 : 0}`;
  const valmis = pelaajaKankaat.get(avain);
  if (valmis) return valmis;
  const c = uusiKanvas(PALA_LEVEYS, PALA_KORKEUS);
  const g = c.getContext('2d');
  if (g && typeof g.createImageData === 'function' && typeof g.putImageData === 'function') {
    const img = g.createImageData(PALA_LEVEYS, PALA_KORKEUS);
    const d = img.data;
    const onNaapuriReika = (x, y) => (
      ((maski & 1) && reikaSis(x + 32, y + 16, 0)) ||
      ((maski & 2) && reikaSis(x - 32, y - 16, 0))
    );
    // Rakennetaan ensin takaseinän (oikea) koordinaateissa; vasen on täydellinen peilikuva.
    const buf = puoli === 'vasen' ? new Uint8ClampedArray(PALA_LEVEYS * PALA_KORKEUS * 4) : d;
    const xAlku = (maski & 4) ? 0 : -PALA_MX;            // muurin pää: ei seinää pään yli
    const xLoppu = (maski & 16) ? PAA_X : (maski & 8) ? 64 : 64 + PALA_MX;
    for (let x = xAlku; x < xLoppu; x++) {
      const nousu = 47 - x;             // sama vaihe kuin viipaleessa: tx_slice = x - 16, nousu = 31 - tx_slice
      const yla = x >> 1;               // seinän yläkaltevuus +1 px / 2 px oikealle
      const ala = Math.min(152 + PALA_MY, 144 - ((nousu + 1) >> 1));
      for (let y = yla; y < ala; y++) {
        const dySlice = y + (PALA_OY + PALA_MY - VIIPALE_OY);
        asetaPalaan(buf, x, y, kuvioVari(nousu, dySlice));
      }
    }
    for (let y = 0; y < 152; y++) {
      for (let x = 0; x < 64; x++) {
        let v = null;
        if (reikaSis(x, y, REIKA_R)) {
          v = VARI_KEHYS;
          if (!reikaSis(x, y, REIKA_R - 1)) v = VARI_KEHYS_ULKO;
          else if (reikaSis(x, y, 1) && !reikaSis(x, y, 0)) v = VARI_KEHYS_SIS;
        }
        const av = x + ',' + y;
        if (NIITIT.has(av)) v = VARI_NIITTI;
        if (NIITTI_VARJOT.has(av)) v = VARI_NIITTI_VARJO;
        if (v) asetaPalaan(buf, x, y, v);
        if (reikaSis(x, y, 0)) asetaPalaan(buf, x, y, [0, 0, 0, 0]);
      }
    }
    if (kaytaAse) {
      const dyAse = REIKA_Y0 - REIKA_KUVA_Y0;
      for (let y = 0; y < aseData.height; y++) {
        const ty = y + dyAse;
        if (ty < 0 || ty >= 152) continue;
        for (let x = 0; x < aseData.width; x++) {
          if (x >= 64) continue;
          const si = (y * aseData.width + x) * 4;
          if (aseData.data[si + 3] === 0) continue;
          const ti = ((ty + PALA_MY) * PALA_LEVEYS + x + PALA_MX) * 4;
          buf[ti] = aseData.data[si];
          buf[ti + 1] = aseData.data[si + 1];
          buf[ti + 2] = aseData.data[si + 2];
          buf[ti + 3] = aseData.data[si + 3];
        }
      }
    }
    if (maski & 3) {
      for (let y = -PALA_MY; y < 152 + PALA_MY; y++) {
        for (let x = -PALA_MX; x < 64 + PALA_MX; x++) {
          if (onNaapuriReika(x, y)) asetaPalaan(buf, x, y, [0, 0, 0, 0]);
        }
      }
    }
    if (puoli === 'vasen') {
      for (let y = 0; y < PALA_KORKEUS; y++) {
        for (let x = 0; x < PALA_LEVEYS; x++) {
          const si = (y * PALA_LEVEYS + x) * 4;
          const di = (y * PALA_LEVEYS + (PALA_LEVEYS - 1 - x)) * 4;
          d[di] = buf[si]; d[di + 1] = buf[si + 1]; d[di + 2] = buf[si + 2]; d[di + 3] = buf[si + 3];
        }
      }
    }
    g.putImageData(img, 0, 0);
  }
  kankaat.add(c);
  pelaajaKankaat.set(avain, c);
  return c;
}

// Vartija kääntyy tähdätessään, mutta reikä pysyy seinän suuntaisena: puoli luetaan paikasta, ei katseesta.
const reianSeina = (l) => Number(l.z) < 7 ? null : Math.round(l.y) === 1 ? 'oikea' : Math.round(l.x) === 1 ? 'vasen' : null;
function vartijaReikaan(o) {
  return (vis, scale, orig) => {
    const s = vis.sprites && vis.sprites[0];
    const l = o.getLocation && o.getLocation(), seina = l && reianSeina(l);
    if (!s || !seina) return false;
    const kuva = reikaKankaat[Number(o.getState && o.getState(0)) === 8 ? 8 : 6];
    if (!kuva) return false;
    asetaSprite(vis, scale, s, kuva[seina], REIKA_OX, REIKA_OY, SYVYYS_VARTIJA, orig);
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
    poimiAseData();
    kasitteleMuurinPalikat();
  };
  im.src = `${REIKA_KUVAT}reika-${tila}.png?v=1`;
}

// Piilotetut (portaat), koukutetut reunapalat ja seisovat pelaajat.
const piilotetutPalikat = new Map();
const viipalePalikat = new Set();
const viipaleTiedot = new Map();    // visualization -> { luokka, rx, ry }
let seisovat = new Set();           // "x,y"
let ammunta = false;
let kiikarit = new Set();           // "x,y": pelaajalla kiikari auki, piippu ulkona vaiheesta riippumatta

function paivitaSeisovat() {
  const seuraava = new Set();
  const hahmot = (typeof e.getRoomObjects === 'function' ? e.getRoomObjects(HUONE, KAT_HAHMOT) : null) || [];
  for (const h of hahmot) {
    if (!h || typeof h.getLocation !== 'function') continue;
    const l = h.getLocation();
    if (!l || Number(l.z) < 7) continue;
    const rx = Math.round(l.x);
    const ry = Math.round(l.y);
    if (l.x !== rx || l.y !== ry) continue;
    const asento = h.model && typeof h.model.getValue === 'function' ? h.model.getValue('figure_posture') : null;
    if (asento === 'mv' || asento === 'lay') continue;
    const luokka = luokittelePalikka(l);
    if (luokka === 'oikea' || luokka === 'vasen' || luokka === 'paa') seuraava.add(rx + ',' + ry);
  }
  seisovat = seuraava;
  const vaihe = w.squid1369Peli && typeof w.squid1369Peli.vaihe === 'function' ? w.squid1369Peli.vaihe() : 0;
  const tila = w.squid1369Peli && typeof w.squid1369Peli.tila === 'function' ? w.squid1369Peli.tila() : null;
  kiikarit = new Set(((tila && tila.pelaajat) || []).filter((p) => p && p.kiikari).map((p) => Math.round(p.x) + ',' + Math.round(p.y)));
  ammunta = vaihe === 1 || vaihe === 3; // kuten kalustevartijoilla: ase ylhäällä punaisella ja ammunnassa
}

// Muurilla kävelevä on seinän takana. Hahmo piirtyy aina seinätason päälle, joten se piilotetaan, kunnes
// se pysähtyy ja seinään tulee reikä (omistaja 1.1.2027 03:04: "pelaaja näkyy seinän läpi").
// Seinä loppuu ruudun x = 31 reunaan; sillalla (x 32) hahmo on jo sen ulkopuolella (omistaja 1.1.2027 05:04).
const onSeinanTakana = (l) => Boolean(l) && Number(l.z) >= 7
  && ((Math.abs(l.y) < 0.5 && l.x <= 31.5) || (Math.abs(l.x) < 0.5 && l.y <= 54.5));
const hahmoKoukut = new Map();      // visualization -> { alku, oma, piilotetut, paikka }
let paivitysTilattu = false;
function tilaaPaivitys() {
  if (paivitysTilattu || suljettu) return;
  paivitysTilattu = true;
  Promise.resolve().then(() => { paivitysTilattu = false; kasitteleMuurinPalikat(); });
}
function koukutaHahmo(o) {
  const vis = o && o.visualization;
  if (!vis || typeof vis.update !== 'function' || !vis.sprites || hahmoKoukut.has(vis) || Number(o.id) < 0) return;
  const k = { alku: vis.update, piilotetut: new Set(), paikka: '', pois: false };
  k.oma = function (...muut) {
    const tulos = k.alku.apply(this, muut);
    if (k.pois) return tulos;
    const l = o.getLocation && o.getLocation();
    const takana = onSeinanTakana(l);
    const asento = takana && o.model && o.model.getValue('figure_posture');
    const av = takana ? Math.round(l.x) + ',' + Math.round(l.y) : '';
    const paikka = takana && l.x === Math.round(l.x) && l.y === Math.round(l.y) && asento !== 'mv' && asento !== 'lay' ? av : '';
    if (paikka !== k.paikka) { k.paikka = paikka; tilaaPaivitys(); }   // reikä auki tai kiinni heti
    asetaHahmonPiilo(this, k, takana && !(paikka && seisovat.has(paikka)));
    return tulos;
  };
  vis.update = k.oma;
  hahmoKoukut.set(vis, k);
}
function asetaHahmonPiilo(vis, k, piiloon) {
  if (piiloon) {
    for (const s of vis.sprites) if (s && s.visible) { s.visible = false; k.piilotetut.add(s); paivitetty(vis, s); }
  } else if (k.piilotetut.size) {
    for (const s of k.piilotetut) { s.visible = true; paivitetty(vis, s); }
    k.piilotetut.clear();
  }
}
function irrotaHahmo(vis) {
  const k = hahmoKoukut.get(vis);
  if (!k) return;
  k.pois = true;
  if (vis.update === k.oma) vis.update = k.alku;
  asetaHahmonPiilo(vis, k, false);
  hahmoKoukut.delete(vis);
}
function koukutaHahmot() {
  const hahmot = (typeof e.getRoomObjects === 'function' ? e.getRoomObjects(HUONE, KAT_HAHMOT) : null) || [];
  const elossa = new Set();
  for (const h of hahmot) { if (h && h.visualization) elossa.add(h.visualization); koukutaHahmo(h); }
  for (const vis of [...hahmoKoukut.keys()]) if (!elossa.has(vis)) irrotaHahmo(vis);
}

const VASEN_PAA_Y = 51; // viimeinen ruutu, jolla vasemmalla muurilla voi seistä: seinän kuva päättyy sen reunaan
function laskePalikanTila(tieto) {
  if (tieto.luokka === 'kulma') return { avain: 'viipale', reika: false, maski: 0, ase: false };
  const av = tieto.rx + ',' + tieto.ry;
  if (!seisovat.has(av)) return { avain: 'viipale', reika: false, maski: 0, ase: false };
  const edel = tieto.luokka !== 'vasen' ? (tieto.rx - 1) + ',' + tieto.ry : tieto.rx + ',' + (tieto.ry - 1);
  const seur = tieto.luokka !== 'vasen' ? (tieto.rx + 1) + ',' + tieto.ry : tieto.rx + ',' + (tieto.ry + 1);
  const n = tieto.luokka !== 'vasen' ? tieto.rx : tieto.ry;
  const maski = (seisovat.has(edel) ? 1 : 0) | (seisovat.has(seur) ? 2 : 0)
    | (n <= 1 ? 4 : 0) | (tieto.luokka === 'vasen' && n >= VASEN_PAA_Y ? 8 : 0) | (tieto.luokka === 'paa' ? 16 : tieto.luokka === 'oikea' && n === 30 ? 8 : 0);
  const ase = !!((ammunta || kiikarit.has(av)) && aseData);
  return { avain: `reika:${maski}:${ase ? 1 : 0}`, reika: true, maski, ase };
}

function piirraPalikka(vis, scale, orig, tieto, k) {
  const tila = laskePalikanTila(tieto);
  if (!tila.reika) {
    if (k) k.taustaAktiivinen = false;
    return vaihdaKuva(vis, scale, viipaleKankaat[tieto.luokka], VIIPALE_OX, VIIPALE_OY, SYVYYS_VIIPALE, orig);
  }
  const s0 = vis.sprites && vis.sprites[0];
  if (!s0) return false;
  const kangas = haePelaajaKangas(tieto.luokka === 'vasen' ? 'vasen' : 'oikea', tila.maski, tila.ase);
  const t0 = tekstuuri(vis, kangas, scale);
  if (!t0) return false;
  talletaAlkup(orig, s0);
  const ox = Math.round(PALA_OX * scale / 64);
  const oy = Math.round(PALA_OY * scale / 64);
  if (s0.texture !== t0 || s0.offsetX !== ox || s0.offsetY !== oy || !s0.visible || s0.flipH || s0.flipV || s0.relativeDepth !== SYVYYS_VIIPALE) {
    s0.flipH = false;
    s0.flipV = false;
    s0.texture = t0;
    s0.offsetX = ox;
    s0.offsetY = oy;
    s0.visible = true;
    s0.relativeDepth = SYVYYS_VIIPALE;
    paivitetty(vis, s0);
  }
  const s1 = vis.sprites && vis.sprites[1];
  if (s1) {
    asetaSprite(vis, scale, s1, haeTaustaKangas(tieto.luokka === 'vasen' ? 'vasen' : 'oikea'), PALA_OX, PALA_OY, SYVYYS_TAUSTA, orig);
    if (k) k.taustaAktiivinen = true;
  } else if (k) {
    k.taustaAktiivinen = false;
  }
  for (let i = 2; i < vis.sprites.length; i++) {
    const q = vis.sprites[i];
    if (q) {
      talletaAlkup(orig, q);
      if (q.visible) { q.visible = false; paivitetty(vis, q); }
    }
  }
  return true;
}

function kasitteleMuurinPalikat() {
  if (suljettu) return;
  try {
    paivitaSeisovat();
    koukutaHahmot();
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
        if (k && k.jalki) k.jalki(v, scale, k.orig, k);
        continue;
      }
      if (o.type !== MUURI_PALIKKA) continue;
      const l = o.getLocation();
      const luokka = luokittelePalikka(l);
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
      if (!vis) continue;
      if (!koukut.has(vis)) {
        const tieto = { luokka, rx: Math.round(l.x), ry: Math.round(l.y) };
        viipaleTiedot.set(vis, tieto);
        const haeTila = () => laskePalikanTila(tieto).avain;
        koukuta(vis, (v, sc, orig, k) => piirraPalikka(v, sc, orig, tieto, k), haeTila);
        const k = koukut.get(vis);
        if (k && k.jalki) {
          k.seis = k.jalki(vis, scale, k.orig, k) === true;
          k.scale = scale;
          k.tila = haeTila();
          asetaAlfa(vis, k);
        }
        viipalePalikat.add(vis);
        continue;
      }
      const tieto = viipaleTiedot.get(vis);
      const k = koukut.get(vis);
      if (tieto && k && k.jalki) {
        const uusiTila = laskePalikanTila(tieto).avain;
        if (k.tila !== uusiTila || k.scale !== scale) {
          k.seis = k.jalki(vis, scale, k.orig, k) === true;
          k.scale = scale;
          k.tila = uusiTila;
        }
        asetaAlfa(vis, k);
      }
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
  for (const vis of [...hahmoKoukut.keys()]) irrotaHahmo(vis);
  viipalePalikat.clear();
  viipaleTiedot.clear();
  seisovat.clear();
  ammunta = false;
  pelaajaKankaat.clear();
  taustaKankaat.oikea = null;
  taustaKankaat.vasen = null;
  aseData = null;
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
  pelaajaMitat: {
    leveys: PALA_LEVEYS,
    korkeus: PALA_KORKEUS,
    ox: PALA_OX,
    oy: PALA_OY,
    x0: REIKA_X0 + PALA_MX, // kankaan pikseleinä
    x1: REIKA_X1 + PALA_MX,
    y0: REIKA_Y0 + PALA_MY,
    kork: REIKA_KORK,
    r: REIKA_R,
    taustaSyvyys: SYVYYS_TAUSTA,
  },
  luokittelePalikka,
  reianSeina,
  onSeinanTakana,
  paivita: kasitteleMuurinPalikat,
  maara: () => viipalePalikat.size,
  pelaajia: () => seisovat.size,
  piilotettuja: () => piilotetutPalikat.size,
  pois,
};

kasitteleMuurinPalikat();
lataaReika(6);
lataaReika(8);
ajastin = setInterval(kasitteleMuurinPalikat, TARKISTUS_MS);

return () => pois();
