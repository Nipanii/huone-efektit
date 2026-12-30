// Huone 1369: omat verikuvat (lammikko kuvana + laukauksen suunnan mukainen roiske koodilla).
// Vain clientin paikallinen piirto, ei paketteja hotellille.
// Sama piirtotapa kuin huoneet/1259-ajopeli.js: koukuta, tekstuuri, vaihdaKuva, vale.
// Palauttaa siivousfunktion.
'use strict';
const HUONE = 1369;
const w = window;
const e = w.NitroDevTools && w.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== HUONE) return () => {};
if (w.squidVeri && typeof w.squidVeri.pois === 'function') w.squidVeri.pois();

const VERSIO = '1369-veri-2';
const KUVAPOLKU = (() => {
  const b = w.SQUID_VERIKUVAT || 'https://nipanii.github.io/huone-efektit/kuvat/1369/';
  return b.endsWith('/') ? b : b + '/';
})();

const LAMMIKOT = ['lammikko1', 'lammikko2', 'lammikko3', 'lammikko4', 'lammikko5', 'lammikko6'];

// Paletti suoraan lammikkokuvista (kuvat/1369/lammikko1-6.png)
const PALETTI = [
  [0, 0, 0, 0],             // 0: läpinäkyvä
  [0x22, 0x04, 0x05, 255],  // 1: tumma reuna (#220405)
  [0x6c, 0x0e, 0x0f, 255],  // 2: tummin runkosävy (#6c0e0f)
  [0x88, 0x11, 0x13, 255],  // 3: keskisävy (#881113)
  [0xa6, 0x16, 0x18, 255],  // 4: kirkas runkosävy (#a61618)
  [0xfa, 0xb4, 0xb6, 255],  // 5: vaalea kiiltopikseli (#fab4b6)
];

// Roiskeen ulkoasun mitat (ruutuja ja pikseleitä mittakaavassa 64)
const MATKA_MIN = 0.3;
const MATKA_MAX = 1.6;
const HAJONTA_RAD = 25 * Math.PI / 180;
const LYHYT_MATKA_MIN = 0.2;
const LYHYT_MATKA_MAX = 0.85;

const LEVITYSKOOT = [0.35, 0.57, 0.78, 1.0];
const LEVIAMIS_MS = 900;
const ASKEL_MS = LEVIAMIS_MS / (LEVITYSKOOT.length - 1);
const SYVYYS_LAMMIKKO = 1000;
const SYVYYS_ROISKE = 1001;
const VANHA_VERI = 'hp_blood';

let suljettu = false;
let seuraavaG = -960001;
let seuraavaHpId = -970001;
const loki = [];
const aktiiviset = new Map();       // avain -> { g, vis, x, y, z, kuva, syvyys, nimi, vaihe, oma, ... }
const varasto = new Map();          // syvyys -> [{ g, vis }]
const hpVeret = new Set();          // fallback hp_blood kaluste-idt
const laajenevat = new Set();       // aktiiviset leviämis-hitit
let ajastin = null;
let viimeLammikko = null;

// ---- V (Vector3d) luetaan huoneen olemassa olevasta oliosta
let V = null;
const haeV = () => {
  if (V) return V;
  try {
    const o = (e.getRoomObjects(HUONE, 100) || [])[0] || (e.getRoomObjects(HUONE, 10) || [])[0];
    if (o && o.getLocation) V = o.getLocation().constructor;
  } catch (err) { /* ignore */ }
  return V || function Vec3(x, y, z) { this.x = x; this.y = y; this.z = z || 0; };
};

const uusiKanvas = (leveys, korkeus) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, leveys);
  c.height = Math.max(1, korkeus);
  return c;
};

const paivitetty = (vis, s) => {
  if (s && s.increaseUpdateCounter) s.increaseUpdateCounter();
  if (vis && vis.updateSpriteCounter !== undefined) vis.updateSpriteCounter++;
};

// ---- piirtokoukut ja yhteiset tekstuurit (sama malli kuin 1259-ajopeli.js)
const koukut = new Map();           // visualization -> { alku, oma, jalki, seis, scale }
function koukuta(vis, jalkeen) {
  let k = koukut.get(vis);
  if (k) { k.jalki = jalkeen; k.seis = false; return; }
  if (!vis || typeof vis.update !== 'function') return;
  k = { alku: vis.update, jalki: jalkeen, seis: false, scale: undefined };
  k.oma = function (geometry, ...muut) {
    const scale = (geometry && geometry.scale) || 64;
    if (!k.seis || k.scale !== scale) k.alku.call(this, geometry, ...muut);
    if (k.jalki && (!k.seis || k.scale !== scale)) {
      try { k.seis = k.jalki(this, scale) === true; k.scale = scale; }
      catch (err) { loki.push({ koukku: String(err) }); k.jalki = null; }
    }
  };
  vis.update = k.oma;
  koukut.set(vis, k);
}
function irrota(vis) {
  const k = koukut.get(vis);
  if (!k) return;
  k.jalki = null;
  if (vis.update === k.oma) vis.update = k.alku;
  koukut.delete(vis);
}

let Tekstuuri = null;
const tekstuurit = new Map();       // yhteinen kanvas -> { skaala: tekstuuri }
const kankaat = new Set();          // kaikki luodut yhteiset kankaat vapautusta varten
const omatTekstuurit = new Map();   // osuma-olio q -> { skaala: { t, k } }

function varmistaTekstuuriLuokka(vis) {
  if (Tekstuuri) return Tekstuuri;
  const s = vis && vis.sprites && vis.sprites[0];
  const t = s && s.texture && s.texture.constructor;
  if (!t || typeof t.from !== 'function') return null;
  Tekstuuri = t;
  return Tekstuuri;
}

function tekstuuri(vis, c, scale, omistaja) {
  if (!varmistaTekstuuriLuokka(vis)) return null;
  if (omistaja) {
    let omat = omatTekstuurit.get(omistaja);
    if (!omat) omatTekstuurit.set(omistaja, omat = {});
    if (!omat[scale]) {
      let k = c;
      if (scale !== 64) {
        k = uusiKanvas(Math.max(1, Math.round(c.width * scale / 64)), Math.max(1, Math.round(c.height * scale / 64)));
        const x = k.getContext('2d');
        x.imageSmoothingEnabled = false;
        x.drawImage(c, 0, 0, k.width, k.height);
      }
      omat[scale] = { t: Tekstuuri.from(k), k: k === c ? null : k };
    }
    return omat[scale].t;
  }
  let omat = tekstuurit.get(c);
  if (!omat) tekstuurit.set(c, omat = {});
  if (!omat[scale]) {
    let k = c;
    if (scale !== 64) {
      k = uusiKanvas(Math.max(1, Math.round(c.width * scale / 64)), Math.max(1, Math.round(c.height * scale / 64)));
      const x = k.getContext('2d');
      x.imageSmoothingEnabled = false;
      x.drawImage(c, 0, 0, k.width, k.height);
      kankaat.add(k);
    }
    omat[scale] = Tekstuuri.from(k);
  }
  return omat[scale];
}

function vapautaOmaTekstuuri(q) {
  const omat = omatTekstuurit.get(q);
  if (omat) {
    for (const r of Object.values(omat)) {
      if (r.t && typeof r.t.destroy === 'function') r.t.destroy(true);
      if (r.k) { r.k.width = 0; r.k.height = 0; }
    }
    omatTekstuurit.delete(q);
  }
  if (q.oma && q.kuva && q.kuva.c) {
    q.kuva.c.width = 0;
    q.kuva.c.height = 0;
  }
}

function vaihdaKuva(vis, scale, c, ox, oy, syvyys, omistaja) {
  const s = vis.sprites && vis.sprites[0];
  if (!s) return false;
  const t = tekstuuri(vis, c, scale, omistaja);
  if (!t) return false;
  const x = Math.round(ox * scale / 64), y = Math.round(oy * scale / 64);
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
    if (q && q.visible) { q.visible = false; paivitetty(vis, q); }
  }
  return true;
}

// ---- kuvien ja johdettujen kankaiden kertaluontoinen lataus (vain lammikot)
const lammikkoKuvat = new Map();    // nimi -> [{ c, ox, oy }, ...] (4 kokoa)
const vialliset = new Set();        // epäonnistuneet kuvanimet

const teeKangas = (im, koko = 1) => {
  const w0 = im.naturalWidth || im.width, h0 = im.naturalHeight || im.height;
  const cw = Math.max(1, Math.round(w0 * koko));
  const ch = Math.max(1, Math.round(h0 * koko));
  const c = uusiKanvas(cw, ch);
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.drawImage(im, 0, 0, cw, ch);
  kankaat.add(c);
  return { c, ox: -Math.round(cw / 2), oy: -Math.round(ch / 2) };
};

const lataaYksi = (nimi, onOk) => {
  const im = new w.Image();
  if ('crossOrigin' in im) im.crossOrigin = 'anonymous';
  im.onload = () => {
    if (suljettu) return;
    onOk(im);
  };
  im.onerror = () => {
    if (suljettu) return;
    vialliset.add(nimi);
    loki.push({ kuvaPuuttuu: nimi });
  };
  im.src = KUVAPOLKU + nimi + '.png';
};

for (const nimi of LAMMIKOT) {
  lataaYksi(nimi, (im) => {
    lammikkoKuvat.set(nimi, LEVITYSKOOT.map((k) => teeKangas(im, k)));
  });
}

// ---- koodilla piirretty pikseliroiske mihin tahansa kulmaan
const projisoi = (dx, dy) => ({
  sx: (dx - dy) * 32,
  sy: (dx + dy) * 16,
});

function luoRng(siemen) {
  let a = siemen >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function teeRoiskeKuva(suunta, siemen) {
  const rng = luoRng(siemen);
  const onSuunta = suunta && (Number(suunta.dx || 0) !== 0 || Number(suunta.dy || 0) !== 0);
  const dx = onSuunta ? Number(suunta.dx || 0) : 0;
  const dy = onSuunta ? Number(suunta.dy || 0) : 0;
  const kulma = onSuunta ? Math.atan2(dy, dx) : 0;

  // Kerätään muodot ennen rajauksen laskemista, jotta kangas on täsmälleen oikean kokoinen
  const pikselit = new Map(); // "x,y" -> paletti-indeksi (2..5)
  const yksittaiset = [];     // [{ x, y, vari }]
  const aseta = (x, y, vari) => {
    const ix = Math.round(x);
    const iy = Math.round(y);
    const avain = ix + ',' + iy;
    const vanha = pikselit.get(avain) || 0;
    if (vari > vanha) pikselit.set(avain, vari);
  };

  // Kapea valuma lammikon reunasta samaan suuntaan
  const piirraValuma = (a, alkuR, loppuR, alkuLev) => {
    const ddx = Math.cos(a);
    const ddy = Math.sin(a);
    const p0 = projisoi(ddx * alkuR, ddy * alkuR);
    const p1 = projisoi(ddx * loppuR, ddy * loppuR);
    const segPit = Math.hypot(p1.sx - p0.sx, p1.sy - p0.sy);
    if (segPit < 1) return;
    const ux = (p1.sx - p0.sx) / segPit;
    const uy = (p1.sy - p0.sy) / segPit;
    const nx = -uy;
    const ny = ux;
    const askeleet = Math.ceil(segPit * 2);
    for (let i = 0; i <= askeleet; i++) {
      const f = i / askeleet;
      const cx = p0.sx + (p1.sx - p0.sx) * f;
      const cy = p0.sy + (p1.sy - p0.sy) * f;
      const r = alkuLev * (1 - f * 0.72);
      const ir = Math.ceil(r);
      for (let off = -ir; off <= ir; off++) {
        if (Math.abs(off) > r) continue;
        const px = cx + nx * off;
        const py = cy + ny * off;
        const vari = py < cy - 0.35 ? 4 : (py > cy + 0.45 ? 2 : 3);
        aseta(px, py, vari);
      }
    }
  };

  // Yksi venytetty pisara projisoidun liikkeen suuntaan ruudulla
  const piirraPisara = (sx, sy, ux, uy, puoliPit, puoliLev, kiilto) => {
    const nx = -uy;
    const ny = ux;
    const span = Math.ceil(Math.max(puoliPit, puoliLev)) + 1;
    const x0 = Math.floor(sx - span);
    const x1 = Math.ceil(sx + span);
    const y0 = Math.floor(sy - span);
    const y1 = Math.ceil(sy + span);
    let parasKiilto = null;
    for (let iy = y0; iy <= y1; iy++) {
      for (let ix = x0; ix <= x1; ix++) {
        const vx = ix - sx;
        const vy = iy - sy;
        const rx = vx * ux + vy * uy;
        const ry = vx * nx + vy * ny;
        const lev = puoliLev * (rx >= 0 ? 1.04 : 0.84);
        const norm = (rx * rx) / (puoliPit * puoliPit) + (ry * ry) / (lev * lev);
        if (norm <= 1) {
          const vari = iy < sy - 0.35 ? 4 : (iy > sy + 0.45 ? 2 : 3);
          aseta(ix, iy, vari);
          if (kiilto && norm <= 0.52) {
            const p = ix * 0.7 + iy;
            if (!parasKiilto || p < parasKiilto.p) parasKiilto = { x: ix, y: iy, p };
          }
        }
      }
    }
    if (parasKiilto) aseta(parasKiilto.x, parasKiilto.y, 5);
  };

  const pisarat = [];
  if (onSuunta) {
    // 2-3 kapeaa valumaa lammikon reunasta samaan suuntaan
    const valumaMaara = 2 + Math.floor(rng() * 2);
    for (let i = 0; i < valumaMaara; i++) {
      const tasa = valumaMaara === 1 ? 0 : (i / (valumaMaara - 1) - 0.5);
      const a = kulma + (tasa * 16 + (rng() - 0.5) * 6) * Math.PI / 180;
      const alkuR = 0.14 + rng() * 0.1;
      const loppuR = 0.52 + rng() * 0.5;
      const alkuLev = 1.6 + rng() * 0.8;
      piirraValuma(a, alkuR, loppuR, alkuLev);
    }

    // Pisarat ruututasossa: lähellä suuria ja tiheässä, kaukana pieniä ja harvassa
    const pisaraMaara = 24 + Math.floor(rng() * 7);
    for (let i = 0; i < pisaraMaara; i++) {
      const t = Math.pow(rng(), 1.55);
      const matka = MATKA_MIN + t * (MATKA_MAX - MATKA_MIN);
      const a = kulma + (rng() + rng() - 1) * HAJONTA_RAD;
      const tx = Math.cos(a) * matka;
      const ty = Math.sin(a) * matka;
      const p = projisoi(tx, ty);
      const dirP = projisoi(Math.cos(a), Math.sin(a));
      const dLen = Math.hypot(dirP.sx, dirP.sy) || 1;
      const ux = dirP.sx / dLen;
      const uy = dirP.sy / dLen;
      const puoliPit = (1 - t) * 4.0 + 1.0 + rng() * 1.4;
      const puoliLev = (1 - t) * 1.55 + 0.65 + rng() * 0.55;
      const kiilto = puoliPit >= 3.2 && puoliLev >= 1.45;
      piirraPisara(p.sx, p.sy, ux, uy, puoliPit, puoliLev, kiilto);
      pisarat.push({ x: tx, y: ty, matka });
    }

    // Muutama yksittäinen pikseli hajallaan
    const hajoMaara = 6 + Math.floor(rng() * 5);
    for (let i = 0; i < hajoMaara; i++) {
      const t = Math.pow(rng(), 1.15);
      const matka = MATKA_MIN + 0.05 + t * (MATKA_MAX - MATKA_MIN);
      const a = kulma + (rng() - 0.5) * 2 * HAJONTA_RAD * 1.1;
      const p = projisoi(Math.cos(a) * matka, Math.sin(a) * matka);
      yksittaiset.push({ x: Math.round(p.sx), y: Math.round(p.sy), vari: rng() < 0.5 ? 1 : 2 });
    }
  } else {
    // Ilman suuntaa: lyhyt roiske joka puolelle
    const valumaMaara = 2 + Math.floor(rng() * 2);
    for (let i = 0; i < valumaMaara; i++) {
      const a = rng() * Math.PI * 2;
      piirraValuma(a, 0.12, 0.34 + rng() * 0.24, 1.3 + rng() * 0.6);
    }
    const pisaraMaara = 14 + Math.floor(rng() * 5);
    for (let i = 0; i < pisaraMaara; i++) {
      const t = Math.pow(rng(), 1.3);
      const matka = LYHYT_MATKA_MIN + t * (LYHYT_MATKA_MAX - LYHYT_MATKA_MIN);
      const a = rng() * Math.PI * 2;
      const tx = Math.cos(a) * matka;
      const ty = Math.sin(a) * matka;
      const p = projisoi(tx, ty);
      const dirP = projisoi(Math.cos(a), Math.sin(a));
      const dLen = Math.hypot(dirP.sx, dirP.sy) || 1;
      const puoliPit = (1 - t) * 2.4 + 0.9 + rng() * 0.9;
      const puoliLev = (1 - t) * 1.1 + 0.65 + rng() * 0.45;
      const kiilto = puoliPit >= 2.6 && puoliLev >= 1.25;
      piirraPisara(p.sx, p.sy, dirP.sx / dLen, dirP.sy / dLen, puoliPit, puoliLev, kiilto);
      pisarat.push({ x: tx, y: ty, matka });
    }
    const hajoMaara = 4 + Math.floor(rng() * 4);
    for (let i = 0; i < hajoMaara; i++) {
      const matka = LYHYT_MATKA_MIN + rng() * (LYHYT_MATKA_MAX - LYHYT_MATKA_MIN + 0.15);
      const a = rng() * Math.PI * 2;
      const p = projisoi(Math.cos(a) * matka, Math.sin(a) * matka);
      yksittaiset.push({ x: Math.round(p.sx), y: Math.round(p.sy), vari: rng() < 0.5 ? 1 : 2 });
    }
  }

  // Reuna (1 pikseli #220405 jokaisen runkopikselin ympärille, 4-naapurusto)
  const lopulliset = new Map(pikselit);
  const naapurit = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const avain of pikselit.keys()) {
    const pilkku = avain.indexOf(',');
    const ix = Number(avain.slice(0, pilkku));
    const iy = Number(avain.slice(pilkku + 1));
    for (const [nx, ny] of naapurit) {
      const na = (ix + nx) + ',' + (iy + ny);
      if (!lopulliset.has(na)) lopulliset.set(na, 1);
    }
  }
  // Yksittäiset hajapikselit ilman reunalaajennusta
  for (const h of yksittaiset) {
    const avain = h.x + ',' + h.y;
    if (!lopulliset.has(avain)) lopulliset.set(avain, h.vari);
  }

  // Rajalaatikko ankkurin (0, 0) suhteen
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const avain of lopulliset.keys()) {
    const pilkku = avain.indexOf(',');
    const ix = Number(avain.slice(0, pilkku));
    const iy = Number(avain.slice(pilkku + 1));
    if (ix < minX) minX = ix;
    if (ix > maxX) maxX = ix;
    if (iy < minY) minY = iy;
    if (iy > maxY) maxY = iy;
  }
  if (!Number.isFinite(minX)) { minX = maxX = minY = maxY = 0; }

  const leveys = maxX - minX + 1;
  const korkeus = maxY - minY + 1;
  const c = uusiKanvas(leveys, korkeus);
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  const img = g.createImageData(leveys, korkeus);
  const data = img.data;
  for (const [avain, idx] of lopulliset.entries()) {
    const pilkku = avain.indexOf(',');
    const ix = Number(avain.slice(0, pilkku)) - minX;
    const iy = Number(avain.slice(pilkku + 1)) - minY;
    const off = (iy * leveys + ix) * 4;
    const vari = PALETTI[idx];
    data[off] = vari[0];
    data[off + 1] = vari[1];
    data[off + 2] = vari[2];
    data[off + 3] = vari[3];
  }
  g.putImageData(img, 0, 0);

  return { c, ox: minX, oy: minY, kulma, siemen: siemen >>> 0, onSuunta: Boolean(onSuunta), pisarat };
}

// ---- varasuunnitelma: vanha hp_blood
const fdata = (st) => ({
  flags: 0, uniqueNumber: 0, uniqueSeries: 0, rarityLevel: -1, state: 0,
  writeRoomObjectModel(m) { m.setValue('furniture_data_format', 0); m.setValue('furniture_data', st); },
  initializeFromRoomObjectModel() {}, parseWrapper() {}, getLegacyString() { return st; },
  compare() { return false; }, setString() {}, getValue() { return ''; },
});

function piirraHpBlood(x, y, z, syy) {
  const Vec = haeV();
  const id = seuraavaHpId--;
  loki.push({ hp_blood: syy, x, y, z });
  try {
    const ok = e.addFurnitureFloorByTypeName(
      HUONE, id, VANHA_VERI,
      new Vec(Math.round(x), Math.round(y), z),
      new Vec(Math.floor(Math.random() * 4) * 90, 0, 0),
      0, fdata('0'), NaN, -1, 0, -1, '', true, false
    );
    if (ok) hpVeret.add(id);
  } catch (err) {
    loki.push({ hp_blood_virhe: String(err) });
  }
}

// ---- valeoliot huoneeseen
function omaHahmoFigure() {
  try {
    const sm = Object.getOwnPropertyDescriptor(e, '_roomSessionManager');
    const s = sm && sm.value && sm.value.getSession && sm.value.getSession(HUONE);
    const idx = s && s.ownRoomIndex;
    const u = s && s.userDataManager && idx != null && s.userDataManager.getUserDataByIndex && s.userDataManager.getUserDataByIndex(idx);
    return (u && u.figure) || '';
  } catch (err) { return ''; }
}

function luoVale(avain, x, y, z, kuva, syvyys, meta) {
  const Vec = haeV();
  const vapaa = (varasto.get(syvyys) || []).pop();
  const q = { g: vapaa ? vapaa.g : seuraavaG--, x, y, z, syvyys, kuva, vis: null, ...meta };
  aktiiviset.set(avain, q);
  const vanha = vapaa && e.getRoomObject(HUONE, q.g, 100);
  if (vapaa && (!vanha || vanha.visualization !== vapaa.vis)) irrota(vapaa.vis);
  if (vanha) vanha.setLocation(new Vec(x, y, z));
  let o = e.getRoomObject(HUONE, q.g, 100);
  if (!o) {
    if (!e.addRoomObjectUser(HUONE, q.g, new Vec(x, y, z), new Vec(90, 0, 0), 90, 1, omaHahmoFigure())) {
      return q;
    }
    o = e.getRoomObject(HUONE, q.g, 100);
  }
  if (o && o.visualization) {
    q.vis = o.visualization;
    koukuta(q.vis, (v, scale) => {
      const valmis = vaihdaKuva(v, scale, q.kuva.c, q.kuva.ox, q.kuva.oy, syvyys, q.oma ? q : null);
      for (const s of (v.sprites || [])) if (s) s.skipMouseHandling = true;
      return valmis;
    });
    const k = koukut.get(q.vis);
    if (k && k.jalki) {
      const geo = e.getRoomInstanceGeometry && e.getRoomInstanceGeometry(HUONE, 1);
      const scale = (geo && geo.scale) || 64;
      k.seis = k.jalki(q.vis, scale) === true;
      k.scale = scale;
    }
  }
  return q;
}

function poistaVale(avain) {
  const q = aktiiviset.get(avain);
  if (!q) return;
  aktiiviset.delete(avain);
  laajenevat.delete(q);
  if (q.vis) {
    const piilota = (v) => {
      for (const s of (v.sprites || [])) {
        if (s && s.visible) { s.visible = false; paivitetty(v, s); }
        if (q.oma && s) s.texture = null;
      }
      return true;
    };
    piilota(q.vis);
    koukuta(q.vis, piilota);
    if (!varasto.has(q.syvyys)) varasto.set(q.syvyys, []);
    varasto.get(q.syvyys).push({ g: q.g, vis: q.vis });
  } else {
    try { e.removeRoomObjectUser(HUONE, q.g); } catch (err) { /* ignore */ }
  }
  if (q.oma) vapautaOmaTekstuuri(q);
}

// ---- satunnaisuus ilman peräkkäistä samaa
function valitseEiSama(lista, viime) {
  if (lista.length <= 1) return lista[0];
  const ehdokkaat = lista.filter((n) => n !== viime);
  return ehdokkaat[Math.floor(Math.random() * ehdokkaat.length)];
}

// ---- lammikon leviäminen neljässä koossa (0,9 s), ei ajastinta kun kaikki valmiita
function pysaytaAjastin() {
  if (ajastin !== null) {
    clearTimeout(ajastin);
    ajastin = null;
  }
}

function leviaAskel() {
  ajastin = null;
  if (suljettu || !laajenevat.size) return;
  for (const q of [...laajenevat]) {
    const sarja = lammikkoKuvat.get(q.nimi);
    if (!sarja) { laajenevat.delete(q); continue; }
    q.vaihe++;
    if (q.vaihe >= sarja.length) {
      q.vaihe = sarja.length - 1;
      laajenevat.delete(q);
      continue;
    }
    q.kuva = sarja[q.vaihe];
    if (q.vis) {
      const k = koukut.get(q.vis);
      if (k) {
        k.seis = false;
        const geo = e.getRoomInstanceGeometry && e.getRoomInstanceGeometry(HUONE, 1);
        const scale = (geo && geo.scale) || 64;
        if (k.jalki) {
          k.seis = k.jalki(q.vis, scale) === true;
          k.scale = scale;
        }
      }
    }
    if (q.vaihe >= sarja.length - 1) laajenevat.delete(q);
  }
  if (laajenevat.size) {
    ajastin = setTimeout(leviaAskel, ASKEL_MS);
  }
}

function kaynnistaAjastin() {
  if (ajastin === null && laajenevat.size) {
    ajastin = setTimeout(leviaAskel, ASKEL_MS);
  }
}

// ---- julkinen rajapinta
let hitNro = 0;

function osuma(x, y, z, suunta, siemen) {
  if (suljettu) return null;
  const lz = (z !== undefined && z !== null && Number.isFinite(Number(z))) ? Number(z) : 0;
  const lammikkoNimi = valitseEiSama(LAMMIKOT, viimeLammikko);
  viimeLammikko = lammikkoNimi;

  const lammikkoSarja = lammikkoKuvat.get(lammikkoNimi);
  if (!lammikkoSarja) {
    piirraHpBlood(x, y, lz, lammikkoNimi);
    return null;
  }

  const id = ++hitNro;
  const kaytaSiemen = (siemen !== undefined && siemen !== null && Number.isFinite(Number(siemen)))
    ? (Number(siemen) >>> 0)
    : ((Math.floor(Math.random() * 0x100000000) ^ Math.imul(id, 0x9e3779b1)) >>> 0);
  const rKuva = teeRoiskeKuva(suunta, kaytaSiemen);

  const roiske = luoVale('r:' + id, x, y, lz, rKuva, SYVYYS_ROISKE, {
    tyyppi: 'roiske', oma: true, siemen: kaytaSiemen, kulma: rKuva.kulma,
  });
  const lammikko = luoVale('l:' + id, x, y, lz, lammikkoSarja[0], SYVYYS_LAMMIKKO, {
    tyyppi: 'lammikko', nimi: lammikkoNimi, vaihe: 0, oma: false,
  });
  laajenevat.add(lammikko);
  kaynnistaAjastin();
  return { id, roiske, lammikko };
}

function tyhjenna() {
  pysaytaAjastin();
  laajenevat.clear();
  for (const avain of [...aktiiviset.keys()]) poistaVale(avain);
  for (const id of hpVeret) {
    try { e.removeRoomObjectFloor(HUONE, id); } catch (err) { /* ignore */ }
  }
  hpVeret.clear();
}

function pois() {
  if (suljettu) return;
  suljettu = true;
  tyhjenna();
  // vapauta varaston oliot ja koukut
  for (const lista of varasto.values()) {
    for (const q of lista) {
      if (q.vis) irrota(q.vis);
      try { e.removeRoomObjectUser(HUONE, q.g); } catch (err) { /* ignore */ }
    }
  }
  varasto.clear();
  // vapauta jokainen yhteinen tekstuuri täsmälleen kerran
  for (const omat of tekstuurit.values()) {
    for (const t of Object.values(omat)) {
      if (t && typeof t.destroy === 'function') t.destroy(true);
    }
  }
  tekstuurit.clear();
  for (const c of kankaat) { c.width = 0; c.height = 0; }
  kankaat.clear();
  lammikkoKuvat.clear();
  vialliset.clear();
  if (w.squidVeri === rajapinta) delete w.squidVeri;
}

const rajapinta = w.squidVeri = {
  versio: VERSIO,
  osuma,
  tyhjenna,
  maara: () => aktiiviset.size + hpVeret.size,
  loki,
  pois,
};

return () => pois();
