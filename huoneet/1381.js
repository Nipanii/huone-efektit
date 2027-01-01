// Huone 1369 (Pysähdyspeli testi): paikalliset verilätäköt palvelimen laukaus-viesteistä.
// Pohja: huoneet/656.js:19-32 (fdata, veriLatakko, veriLatakot, hp_blood).
// Vain luku/paikallinen piirto, ei paketteja, ei ääntä, ei välkettä.

const AS = (typeof window !== 'undefined' && window.squidAsetukset && typeof kupla !== 'undefined' && kupla && kupla.roomId && window.squidAsetukset[Number(kupla.roomId())]) || {}; // huonekohtaiset luvut (esim. 1381-asetukset.js)
const HUONE = AS.huone || 1369;
const KAT_LATTIA = 10;
const KAT_HAHMOT = 100;
const VERI = 'hp_blood';
// Kenttä [5,10,31,42] (x 5-35, y 10-51) + portti y 52 + lähtö [5,53,31,2] (x 5-35, y 53-54).
const ALUE = { xMin: 5, xMax: 35, yMin: 10, yMax: 54 };

const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId) || 0);
if (!e || huone !== HUONE) return () => {};

if (window.squid1369 && typeof window.squid1369.pois === 'function') {
  try { window.squid1369.pois(); } catch (err) {}
}

let paalla = true;
let veriId = -955001;
const veret = new Set();
const loki = [];

const dv = (o, k) => {
  const d = o && Object.getOwnPropertyDescriptor(o, k);
  return d && !d.get ? d.value : undefined;
};

const istunto = () => {
  const sm = dv(e, '_roomSessionManager');
  return sm && sm.getSession && sm.getSession(huone);
};

// Vector3d-luokka luetaan hahmosta (kuten huoneet/656.js:19), myös myöhemmin jos huone oli alussa tyhjä.
let V = null;
const haeV = () => {
  try {
    const hahmot = e.getRoomObjects(HUONE, KAT_HAHMOT) || [];
    for (const o of hahmot) {
      const l = o && typeof o.getLocation === 'function' && o.getLocation();
      if (l && typeof l.constructor === 'function') {
        V = l.constructor;
        return V;
      }
    }
  } catch (err) {}
  return V;
};
haeV();

// Sama muoto kuin huoneet/656.js:23-26.
const fdata = (st) => ({
  flags: 0,
  uniqueNumber: 0,
  uniqueSeries: 0,
  rarityLevel: -1,
  state: 0,
  writeRoomObjectModel(m) {
    m.setValue('furniture_data_format', 0);
    m.setValue('furniture_data', st);
  },
  initializeFromRoomObjectModel() {},
  parseWrapper() {},
  getLegacyString() { return st; },
  compare() { return false; },
  setString() {},
  getValue() { return ''; },
});

const rajaa = (v, min, max) => Math.max(min, Math.min(max, v));
const onKentalla = (x, y) => x >= ALUE.xMin && x <= ALUE.xMax && y >= ALUE.yMin && y <= ALUE.yMax;

const veriLatakko = (x, y, z) => {
  try {
    if (!V) haeV();
    if (!V) {
      loki.push({ veri: 'V-luokka puuttuu' });
      return false;
    }
    const id = veriId--;
    const rx = Math.round(x);
    const ry = Math.round(y);
    const lz = Number.isFinite(z) ? z : 0;
    const suunta = Math.floor(Math.random() * 4) * 90;
    // Korkeus = pelaajan z kentällä (ei getLegacyWallGeometry().getHeight, koska hiekkalaatta nostaa lattian).
    if (!e.addFurnitureFloorByTypeName(HUONE, id, VERI, new V(rx, ry, lz), new V(suunta), 0, fdata('0'), NaN, -1, 0, -1, '', true, false)) {
      return false;
    }
    veret.add(id);
    return true;
  } catch (err) {
    loki.push({ veri: String(err) });
    return false;
  }
};

// Kuten huoneet/656.js:32 (1 pää + 3 hajalle), hajalle menevät rajattuna alueelle x 5-35, y 10-54.
const veriLatakot = (x, y, z) => {
  veriLatakko(x, y, z);
  for (let i = 0; i < 3; i++) {
    const sx = rajaa(Math.round(x + (Math.random() * 2 - 1)), ALUE.xMin, ALUE.xMax);
    const sy = rajaa(Math.round(y + (Math.random() * 2 - 1)), ALUE.yMin, ALUE.yMax);
    veriLatakko(sx, sy, z);
  }
};

const tyhjennaLatakot = () => {
  for (const id of veret) {
    try { e.removeRoomObjectFloor(HUONE, id); } catch (err) {}
  }
  veret.clear();
  if (window.squidVeri && typeof window.squidVeri.tyhjenna === 'function') window.squidVeri.tyhjenna();
};

const haeHahmonZ = (nimi) => {
  if (!nimi) return 0;
  try {
    const s = istunto();
    const ud = s && s.userDataManager;
    if (!ud || typeof ud.getUserDataByIndex !== 'function') return 0;
    for (const o of e.getRoomObjects(HUONE, KAT_HAHMOT) || []) {
      if (!o || o.id < 0 || typeof o.getLocation !== 'function') continue;
      const u = ud.getUserDataByIndex(o.id);
      if (u && u.name === nimi) {
        const l = o.getLocation();
        if (l && Number.isFinite(l.z)) return l.z;
      }
    }
  } catch (err) {}
  return 0;
};

const ampumasuunta = (viesti, x, y) => {
  if (!viesti || viesti.ampuja !== 'npc') return null;
  if (!Array.isArray(viesti.sniperit) || !viesti.sniperit.length) return null;
  const o = e.getRoomObject(HUONE, viesti.sniperit[0], KAT_LATTIA);
  const l = o && typeof o.getLocation === 'function' ? o.getLocation() : null;
  return l ? { dx: x - l.x, dy: y - l.y } : null;
};

// Ainoa paikka, joka piirtää osuman. suunta = pelaaja - sniperi ruutuina, tai null, jos ampujaa ei löydy.
const veri = (x, y, z, suunta) => {
  if (window.squidVeri && typeof window.squidVeri.osuma === 'function') {
    const q = window.squidVeri.osuma(x, y, z, suunta);
    return q ? q.id : null;
  }
  veriLatakot(x, y, z);
  return null;
};

// Osumat, jotka tapahtuivat ennen kuin tämä sivu tuli huoneeseen: palvelimen 'veret'-viesti.
// Palvelin lähettää listan myös uudelleenyhdistyksessä, joten jo piirretyt ohitetaan numeron perusteella.
const piirretyt = new Set();
const osumaIdt = new Map(); // palvelimen veriId -> squidVeri-osuman id
const piilotaVeri = (veriId, piiloon) => {
  const sv = window.squidVeri;
  if (osumaIdt.has(veriId) && sv && typeof sv.piilota === 'function') sv.piilota(osumaIdt.get(veriId), piiloon);
};
let odottavat = [];
let odotus = null;
const piirraOdottavat = () => {
  odotus = null;
  if (!paalla || !odottavat.length) return;
  const sv = window.squidVeri;
  if (!sv || typeof sv.osuma !== 'function' || (typeof sv.valmis === 'function' && !sv.valmis())) {
    odotus = setTimeout(piirraOdottavat, 250);
    return;
  }
  const lista = odottavat;
  odottavat = [];
  for (const q of lista) {
    const x = Number(q.x);
    const y = Number(q.y);
    if (!Number.isFinite(x) || !Number.isFinite(y) || piirretyt.has(q.id)) continue;
    piirretyt.add(q.id);
    if (!onKentalla(Math.round(x), Math.round(y))) continue;
    sv.osuma(x, y, 0, ampumasuunta({ ampuja: 'npc', sniperit: [q.sniperi] }, x, y), { ika: q.ika, siemen: q.id });
  }
  loki.push({ veret: lista.length });
};
const kasitteleVeret = (viesti) => {
  if (!paalla || !viesti || !Array.isArray(viesti.veret)) return false;
  odottavat.push(...viesti.veret.filter((q) => q && !piirretyt.has(q.id)));
  if (odotus === null) piirraOdottavat();
  return true;
};

// Palvelimen 'laukaus'-viestin käsittely:
// { t: 'laukaus', kohdeId, kohdeNimi, ampuja, ampujaId, sniperit, x, y, d, pudotusX, pudotusY }
const kasitteleLaukaus = (viesti) => {
  if (!paalla || !viesti || typeof viesti !== 'object') return false;
  const x = Number(viesti.x);
  const y = Number(viesti.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  if (!onKentalla(Math.round(x), Math.round(y))) {
    loki.push({ laukaus: 'alueen ulkopuolella', x, y });
    return false;
  }
  if (viesti.uusinnassa && piirretyt.has(viesti.veriId)) return true; // ampuja näki saman osuman jo livenä
  if (viesti.veriId) piirretyt.add(viesti.veriId);
  const z = Number.isFinite(viesti.z) ? viesti.z : haeHahmonZ(viesti.kohdeNimi);
  const suunta = ampumasuunta(viesti, x, y);
  const osumaId = veri(x, y, z, suunta);
  if (viesti.veriId && osumaId !== null) osumaIdt.set(viesti.veriId, osumaId);
  loki.push({ laukaus: 'osuma', kohdeId: viesti.kohdeId, kohdeNimi: viesti.kohdeNimi, x, y, z, ampuja: viesti.ampuja });
  return true;
};

const pois = () => {
  if (!paalla) return;
  paalla = false;
  if (odotus !== null) clearTimeout(odotus);
  odotus = null;
  tyhjennaLatakot();
  if (window.squid1369 === tila) delete window.squid1369;
};

const tila = window.squid1369 = {
  versio: 'huone-1369',
  latakot: () => veret.size,
  veri: (x, y, z) => veriLatakko(x, y, z),
  laukaus: kasitteleLaukaus,
  piilotaVeri,
  veret: kasitteleVeret,
  tyhjenna: tyhjennaLatakot,
  loki,
  pois,
};

return pois;
