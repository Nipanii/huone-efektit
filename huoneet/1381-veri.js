// Huone 1369: omat verikuvat (lammikko kuvana + piirretty roiske käännettynä 24 kulmaan).
// Vain clientin paikallinen piirto, ei paketteja hotellille.
// Sama piirtotapa kuin huoneet/1259-ajopeli.js: koukuta, tekstuuri, vaihdaKuva, vale.
// Palauttaa siivousfunktion.
'use strict';
const AS = (typeof window !== 'undefined' && window.squidAsetukset && typeof kupla !== 'undefined' && kupla && kupla.roomId && window.squidAsetukset[Number(kupla.roomId())]) || {}; // huonekohtaiset luvut (esim. 1381-asetukset.js)
const HUONE = AS.huone || 1369;
const w = window;
const e = w.NitroDevTools && w.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== HUONE) return () => {};
if (w.squidVeri && typeof w.squidVeri.pois === 'function') w.squidVeri.pois();

const VERSIO = '1369-veri-5';
const KUVAPOLKU = (() => {
  const b = w.SQUID_VERIKUVAT || 'https://nipanii.github.io/huone-efektit/kuvat/1369/';
  return b.endsWith('/') ? b : b + '/';
})();

const LAMMIKOT = ['lammikko1', 'lammikko2', 'lammikko3', 'lammikko4', 'lammikko5', 'lammikko6'];
const ROISKEET = ['roiskeet1', 'roiskeet2', 'roiskeet3', 'roiskeet4'];
const KULMAT = Array.from({ length: 24 }, (_, i) => i * 15);

const LEVITYSKOOT = [0.35, 0.57, 0.78, 1.0];
const LEVIAMIS_MS = 900;
const ASKEL_MS = LEVIAMIS_MS / (LEVITYSKOOT.length - 1);
// Kenttä on hiekkaesineitä (xmas14_sand), joiden pinnan syvyys on 6.38: 1000 jäi niiden alle eikä verta näkynyt (mitattu).
// Edessä oleva hiekkapala on enintään noin 2.83 lähempänä, joten 3 riittää hiekan päälle ja jää viivan ja hahmojen (0) taakse.
const SYVYYS_LAMMIKKO = 3;
const SYVYYS_ROISKE = 3.02;
const VANHA_VERI = 'hp_blood';

let suljettu = false;
let seuraavaG = -960001;
let seuraavaHpId = -970001;
const loki = [];
const aktiiviset = new Map();       // avain -> { g, vis, x, y, z, kuva, syvyys, nimi, vaihe, ... }
const varasto = new Map();          // syvyys -> [{ g, vis }]
const hpVeret = new Set();          // fallback hp_blood kaluste-idt
const laajenevat = new Set();       // aktiiviset leviämis-hitit
// Veri jää maahan kierrosten yli ja katoaa itsestään, kun osumasta on kulunut VERI_KESTO_MS.
const VERI_KESTO_MS = 15 * 60 * 1000;
const SIIVOUSVALI_MS = 30 * 1000;
const syntyi = new Map();            // osuman id -> aika
let siivous = null;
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
const tekstuurit = new Map();       // yhteinen kanvas -> { skaala: tekstuuri }
const kankaat = new Set();          // kaikki luodut yhteiset kankaat vapautusta varten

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

// ---- kuvien ja arkkien kertaluontoinen lataus
const lammikkoKuvat = new Map();    // nimi -> [{ c, ox, oy }, ...] (4 kokoa)
const roiskeKuvat = new Map();      // nimi -> Map(deg -> { c, ox, oy })
const roiskeArkit = new Map();      // nimi -> Image
let roiskeMeta = null;              // veri.json.roiskeet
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

const leikkaaArkki = (nimi) => {
  if (suljettu || roiskeKuvat.has(nimi)) return;
  const im = roiskeArkit.get(nimi);
  const info = roiskeMeta && roiskeMeta[nimi];
  if (!im || !info || !info.kulmat) return;
  const ruudut = new Map();
  for (const deg of KULMAT) {
    const f = info.kulmat[String(deg)];
    if (!f) continue;
    const c = uusiKanvas(f.w, f.h);
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(im, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
    kankaat.add(c);
    ruudut.set(deg, { c, ox: f.ox, oy: f.oy });
  }
  if (ruudut.size) roiskeKuvat.set(nimi, ruudut);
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

for (const nimi of ROISKEET) {
  lataaYksi(nimi, (im) => {
    roiskeArkit.set(nimi, im);
    leikkaaArkki(nimi);
  });
}

if (typeof w.fetch === 'function') {
  Promise.resolve(w.fetch(KUVAPOLKU + 'veri.json'))
    .then((r) => (r && r.ok ? r.json() : Promise.reject(new Error('veri.json status ' + (r && r.status)))))
    .then((d) => {
      if (suljettu) return;
      if (d && d.roiskeet) {
        roiskeMeta = d.roiskeet;
        for (const nimi of ROISKEET) leikkaaArkki(nimi);
      }
    })
    .catch((err) => {
      if (suljettu) return;
      vialliset.add('veri.json');
      loki.push({ kuvaPuuttuu: 'veri.json', virhe: String(err) });
    });
} else {
  vialliset.add('veri.json');
  loki.push({ kuvaPuuttuu: 'veri.json' });
}

// ---- kulman pyöristys lähimpään 15 asteeseen
function valitseKulmaAst(suunta) {
  const onSuunta = suunta && (Number(suunta.dx || 0) !== 0 || Number(suunta.dy || 0) !== 0);
  if (!onSuunta) return KULMAT[Math.floor(Math.random() * KULMAT.length)];
  const rad = Math.atan2(Number(suunta.dy || 0), Number(suunta.dx || 0));
  return ((Math.round((rad * 180 / Math.PI) / 15) * 15) % 360 + 360) % 360;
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
      if (q.piilossa) return piilotaKuvat(v);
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

const piilotaKuvat = (v) => {
  for (const s of (v.sprites || [])) {
    if (s && s.visible) { s.visible = false; paivitetty(v, s); }
  }
  return true;
};

function poistaVale(avain) {
  const q = aktiiviset.get(avain);
  if (!q) return;
  aktiiviset.delete(avain);
  laajenevat.delete(q);
  if (q.vis) {
    piilotaKuvat(q.vis);
    koukuta(q.vis, piilotaKuvat);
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

// vanha = { ika, siemen }: ennen huoneeseen tuloa syntynyt osuma palvelimelta. Piirretään valmiiksi levinneenä,
// ja siemen (osuman numero) valitsee kuvat, joten uusi lataus näyttää aina saman jäljen.
function osuma(x, y, z, suunta, vanha = null) {
  if (suljettu) return null;
  const lz = (z !== undefined && z !== null && Number.isFinite(Number(z))) ? Number(z) : 0;

  const lammikkoLista = LAMMIKOT.filter((n) => lammikkoKuvat.has(n));
  const roiskeLista = ROISKEET.filter((n) => roiskeKuvat.has(n));
  if (!lammikkoLista.length) {
    piirraHpBlood(x, y, lz, 'lammikot');
    return null;
  }
  if (!roiskeLista.length) {
    piirraHpBlood(x, y, lz, 'roiskeet');
    return null;
  }

  const siemen = vanha ? Number(vanha.siemen) || 0 : 0;
  const lammikkoNimi = vanha ? lammikkoLista[siemen % lammikkoLista.length] : valitseEiSama(lammikkoLista, viimeLammikko);
  viimeLammikko = lammikkoNimi;
  const roiskeNimi = vanha ? roiskeLista[siemen % roiskeLista.length] : valitseEiSama(roiskeLista, viimeRoiske);
  viimeRoiske = roiskeNimi;

  const lammikkoSarja = lammikkoKuvat.get(lammikkoNimi);
  const kulmaAst = vanha && !suunta ? KULMAT[(siemen * 7) % KULMAT.length] : valitseKulmaAst(suunta);
  const rKuva = roiskeKuvat.get(roiskeNimi).get(kulmaAst);
  if (!lammikkoSarja || !rKuva) {
    piirraHpBlood(x, y, lz, !lammikkoSarja ? lammikkoNimi : roiskeNimi + ':' + kulmaAst);
    return null;
  }

  const id = ++hitNro;
  const roiske = luoVale('r:' + id, x, y, lz, rKuva, SYVYYS_ROISKE, {
    tyyppi: 'roiske', nimi: roiskeNimi, kulmaAst, kulma: kulmaAst * Math.PI / 180,
  });
  const alkuVaihe = vanha ? lammikkoSarja.length - 1 : 0;
  const lammikko = luoVale('l:' + id, x, y, lz, lammikkoSarja[alkuVaihe], SYVYYS_LAMMIKKO, {
    tyyppi: 'lammikko', nimi: lammikkoNimi, vaihe: alkuVaihe,
  });
  if (!vanha) laajenevat.add(lammikko);
  syntyi.set(id, Date.now() - (vanha ? Math.max(0, Number(vanha.ika) || 0) : 0));
  if (siivous === null) siivous = setInterval(siivoaVanhat, SIIVOUSVALI_MS);
  kaynnistaAjastin();
  return { id, roiske, lammikko };
}

// Uusintaa odottava uhri on lähtöruudussaan: hänen verensä näkyy huoneessa vasta uusinnan laukauksesta.
// Kaukoputki ja TV lukevat tahrat(), joten niissä veri on heti osumasta.
function piilota(id, paalla) {
  for (const avain of ['r:' + id, 'l:' + id]) {
    const q = aktiiviset.get(avain);
    if (!q || Boolean(q.piilossa) === Boolean(paalla)) continue;
    q.piilossa = Boolean(paalla);
    const k = q.vis && koukut.get(q.vis);
    if (!k || !k.jalki) continue;
    const geo = e.getRoomInstanceGeometry && e.getRoomInstanceGeometry(HUONE, 1);
    k.scale = (geo && geo.scale) || 64;
    k.seis = k.jalki(q.vis, k.scale) === true;
  }
}

function pysaytaSiivous() {
  if (siivous !== null) {
    clearInterval(siivous);
    siivous = null;
  }
}

function siivoaVanhat() {
  const raja = Date.now() - VERI_KESTO_MS;
  for (const [id, aika] of syntyi) {
    if (aika > raja) continue;
    poistaVale('r:' + id);
    poistaVale('l:' + id);
    syntyi.delete(id);
  }
  if (!syntyi.size) pysaytaSiivous();
}

function tyhjenna() {
  pysaytaAjastin();
  pysaytaSiivous();
  syntyi.clear();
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
  roiskeKuvat.clear();
  roiskeArkit.clear();
  roiskeMeta = null;
  vialliset.clear();
  if (w.squidVeri === rajapinta) delete w.squidVeri;
}

const rajapinta = w.squidVeri = {
  versio: VERSIO,
  osuma,
  piilota,
  // kaikki kuvat ladattu tai todettu puuttuviksi
  valmis: () => LAMMIKOT.every((n) => lammikkoKuvat.has(n) || vialliset.has(n))
    && (vialliset.has('veri.json') || ROISKEET.every((n) => roiskeKuvat.has(n) || vialliset.has(n))),
  tyhjenna,
  maara: () => aktiiviset.size + hpVeret.size,
  // näkyvät tahrat kaukoputkelle ja TV:lle: paikka ruutuina, kuva ja sen siirto pikseleinä (zoom 64)
  tahrat: () => [...aktiiviset].map(([avain, q]) => ({
    avain, x: q.x, y: q.y, z: q.z, tyyppi: q.tyyppi, kanvas: q.kuva.c, ox: q.kuva.ox, oy: q.kuva.oy, piilossa: Boolean(q.piilossa),
  })).sort((a, b) => (a.tyyppi === 'lammikko') - (b.tyyppi === 'lammikko')),
  loki,
  pois,
};

return () => pois();
