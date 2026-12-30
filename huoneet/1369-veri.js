// Huone 1369: omat verikuvat (lammikko + laukauksen roiske).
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

const VERSIO = '1369-veri-1';
const KUVAPOLKU = (() => {
  const b = w.SQUID_VERIKUVAT || 'https://nipanii.github.io/huone-efektit/kuvat/1369/';
  return b.endsWith('/') ? b : b + '/';
})();

const LAMMIKOT = ['lammikko1', 'lammikko2', 'lammikko3', 'lammikko4', 'lammikko5', 'lammikko6'];
const ROISKEET_ALAS = ['roiske1', 'roiske2'];
const ROISKEET_YLOS = ['roiske3', 'roiske4'];
const KAIKKI_ROISKEET = [...ROISKEET_ALAS, ...ROISKEET_YLOS];
const ALKUPISTEET = {
  roiske1: { ox: 34, oy: 16 },
  roiske2: { ox: 40, oy: 21 },
  roiske3: { ox: 40, oy: 57 },
  roiske4: { ox: 24, oy: 55 },
};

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
const aktiiviset = new Map();       // avain -> { g, vis, x, y, z, kuva, syvyys, nimi, peilaa, vaihe }
const varasto = new Map();          // syvyys -> [{ g, vis }]
const hpVeret = new Set();          // fallback hp_blood kaluste-idt
const laajenevat = new Set();       // aktiiviset leviämis-hitit
let ajastin = null;
let viimeLammikko = null;
let viimeRoiske = null;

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
const tekstuurit = new Map();       // kanvas -> { skaala: tekstuuri }
const kankaat = new Set();          // kaikki luodut yhteiset kankaat vapautusta varten
function tekstuuri(vis, c, scale) {
  if (!Tekstuuri) {
    const s = vis && vis.sprites && vis.sprites[0];
    const t = s && s.texture && s.texture.constructor;
    if (!t || typeof t.from !== 'function') return null;
    Tekstuuri = t;
  }
  let omat = tekstuurit.get(c);
  if (!omat) tekstuurit.set(c, omat = {});
  if (!omat[scale]) {
    let k = c;
    if (scale !== 64) {
      k = uusiKanvas(Math.round(c.width * scale / 64), Math.round(c.height * scale / 64));
      const x = k.getContext('2d');
      x.imageSmoothingEnabled = false;
      x.drawImage(c, 0, 0, k.width, k.height);
      kankaat.add(k);
    }
    omat[scale] = Tekstuuri.from(k);
  }
  return omat[scale];
}

function vaihdaKuva(vis, scale, c, ox, oy, syvyys) {
  const s = vis.sprites && vis.sprites[0];
  if (!s) return false;
  const t = tekstuuri(vis, c, scale);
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

// ---- kuvien ja johdettujen kankaiden kertaluontoinen lataus
const lammikkoKuvat = new Map();    // nimi -> [{ c, ox, oy }, ...] (4 kokoa)
const roiskeKuvat = new Map();      // nimi -> { normaali: { c, ox, oy }, peili: { c, ox, oy } }
const vialliset = new Set();        // epäonnistuneet kuvanimet

const teePeili = (im) => {
  const w0 = im.naturalWidth || im.width, h0 = im.naturalHeight || im.height;
  const c = uusiKanvas(w0, h0);
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.translate(w0, 0);
  g.scale(-1, 1);
  g.drawImage(im, 0, 0);
  kankaat.add(c);
  return c;
};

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

for (const nimi of KAIKKI_ROISKEET) {
  lataaYksi(nimi, (im) => {
    const w0 = im.naturalWidth || im.width;
    const ap = ALKUPISTEET[nimi] || { ox: Math.round(w0 / 2), oy: Math.round((im.naturalHeight || im.height) / 2) };
    const normaaliC = teeKangas(im, 1).c;
    const peiliC = teePeili(im);
    roiskeKuvat.set(nimi, {
      normaali: { c: normaaliC, ox: -ap.ox, oy: -ap.oy },
      peili: { c: peiliC, ox: -(w0 - ap.ox), oy: -ap.oy },
    });
  });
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
      const valmis = vaihdaKuva(v, scale, q.kuva.c, q.kuva.ox, q.kuva.oy, syvyys);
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
      for (const s of (v.sprites || [])) if (s && s.visible) { s.visible = false; paivitetty(v, s); }
      return true;
    };
    piilota(q.vis);
    koukuta(q.vis, piilota);
    if (!varasto.has(q.syvyys)) varasto.set(q.syvyys, []);
    varasto.get(q.syvyys).push({ g: q.g, vis: q.vis });
  } else {
    try { e.removeRoomObjectUser(HUONE, q.g); } catch (err) { /* ignore */ }
  }
}

// ---- satunnaisuus ilman peräkkäistä samaa
function valitseEiSama(lista, viime) {
  if (lista.length <= 1) return lista[0];
  const ehdokkaat = lista.filter((n) => n !== viime);
  return ehdokkaat[Math.floor(Math.random() * ehdokkaat.length)];
}

function ratkaiseSuunta(suunta) {
  if (!suunta || (Number(suunta.dx || 0) === 0 && Number(suunta.dy || 0) === 0)) {
    const n = Math.floor(Math.random() * 4);
    if (n === 0) return { lista: ROISKEET_ALAS, peilaa: false };
    if (n === 1) return { lista: ROISKEET_ALAS, peilaa: true };
    if (n === 2) return { lista: ROISKEET_YLOS, peilaa: false };
    return { lista: ROISKEET_YLOS, peilaa: true };
  }
  const dx = Number(suunta.dx || 0);
  const dy = Number(suunta.dy || 0);
  if (Math.abs(dx) >= Math.abs(dy)) {
    // +x oikealle alas (ei peiliä), -x vasemmalle ylös (peili)
    return dx >= 0
      ? { lista: ROISKEET_ALAS, peilaa: false }
      : { lista: ROISKEET_YLOS, peilaa: true };
  }
  // +y vasemmalle alas (peili), -y oikealle ylös (ei peiliä)
  return dy >= 0
    ? { lista: ROISKEET_ALAS, peilaa: true }
    : { lista: ROISKEET_YLOS, peilaa: false };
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

function osuma(x, y, z, suunta) {
  if (suljettu) return null;
  const lz = (z !== undefined && z !== null && Number.isFinite(Number(z))) ? Number(z) : 0;
  const { lista, peilaa } = ratkaiseSuunta(suunta);
  const roiskeNimi = valitseEiSama(lista, viimeRoiske);
  const lammikkoNimi = valitseEiSama(LAMMIKOT, viimeLammikko);
  viimeRoiske = roiskeNimi;
  viimeLammikko = lammikkoNimi;

  const roiskeData = roiskeKuvat.get(roiskeNimi);
  const lammikkoSarja = lammikkoKuvat.get(lammikkoNimi);

  if (!roiskeData || !lammikkoSarja) {
    piirraHpBlood(x, y, lz, !roiskeData ? roiskeNimi : lammikkoNimi);
    return null;
  }

  const id = ++hitNro;
  const rKuva = peilaa ? roiskeData.peili : roiskeData.normaali;
  const roiske = luoVale('r:' + id, x, y, lz, rKuva, SYVYYS_ROISKE, {
    tyyppi: 'roiske', nimi: roiskeNimi, peilaa,
  });
  const lammikko = luoVale('l:' + id, x, y, lz, lammikkoSarja[0], SYVYYS_LAMMIKKO, {
    tyyppi: 'lammikko', nimi: lammikkoNimi, peilaa: false, vaihe: 0,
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
  // vapauta jokainen tekstuuri täsmälleen kerran
  for (const omat of tekstuurit.values()) {
    for (const t of Object.values(omat)) {
      if (t && typeof t.destroy === 'function') t.destroy(true);
    }
  }
  tekstuurit.clear();
  for (const c of kankaat) { c.width = 0; c.height = 0; }
  kankaat.clear();
  lammikkoKuvat.clear();
  roiskeKuvat.clear();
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
