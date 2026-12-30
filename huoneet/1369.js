// Huone 1369 (Pysähdyspeli testi): paikalliset verilätäköt pelin pudotuksiin.
// Pohja: huoneet/656.js:19-32 (fdata, veriLatakko, veriLatakot, hp_blood).
// Vain luku, ei paketteja, ei ääntä, ei välkettä.
// Kellon (tyyppi 3645, ruutu 6,5) tilan luku clientin lähteestä:
//   - Nitro_Render_V3/packages/api/src/nitro/room/object/RoomObjectCategory.ts:6 (FLOOR = 10, WALL = 20, UNIT = 100)
//   - Nitro_Render_V3/packages/api/src/nitro/room/object/RoomObjectVariable.ts:52,80 (FURNITURE_DATA, FURNITURE_TYPE_ID)
//   - Nitro_Render_V3/packages/room/src/object/logic/furniture/FurnitureLogic.ts:243-254 (processDataUpdateMessage: setState + writeRoomObjectModel)
//   - Nitro_Render_V3/packages/room/src/object/RoomObject.ts:87-95 (getState(0) palauttaa this._states[0])
//   - DarkUI/src/components/room/widgets/context-menu/useTakeSimilarFurni.ts:21,27,34 (model.getValue('furniture_type_id'), 'furniture_data', getState(0))
// Mitattu huoneessa 1369: kello on lattiaesine (luokka 10), getState(0) = jäljellä olevat sekunnit (116 pelin aikana, 0 pelin jälkeen).

const HUONE = 1369;
const KAT_LATTIA = 10;
const KAT_HAHMOT = 100;
const VERI = 'hp_blood';
// Kenttä [5,10,19,28] (x 5-23, y 10-37) + lähtö [5,38,19,3] (x 5-23, y 38-40).
const ALUE = { xMin: 5, xMax: 23, yMin: 10, yMax: 40 };
const PUDOTUS_RIVI = 43;
const HISTORIA_MS = 2000; // näytehistorian pituus 2 s (speksattu ikkuna pudotuksen ja lähtöpaikan hakuun)
const PUDOTUS_LAHTORAJA_Y = 40.5; // kenttä/lähtö päättyy riville 40 (reuna 40.5); mitattu liuku alkaa tältä tai pienemmältä y:ltä
const PUDOTUS_MAX_MS = 700; // kävellen 40.5 -> 42.5 vie vähintään 1000 ms (2 ruutua/s), liuku alimmaltakin lähtöriviltä noin 330 ms
const LAHTO_VERTAILU_MS = 100; // aikaväli liikkumattomuuden/kävelynopeuden tarkistukseen ennen lähtöä
const LAHTO_MAX_SIIRTYMA = 0.4; // 4 ruutua/s * 100 ms; kävely 2 ruutua/s (vinottain ~2,8) jää alle, x-hyppy/liuku menee yli
const LIUKU_HAKU_MS = 1500; // siirto voi tulla kahtena liukuna (ensin x, sitten y), enintään noin 0,8 s ennen perille tuloa
const SNIPERIT = [1031897, 1031900, 1031901, 1031902, 1031904, 1031905, 1031921, 1031922];
const SNIPERI_AMP = 8; // tähtää tai ampuu
const AMPUJA_MS = 1500; // ampuja on voinut palata lepoon juuri ennen kuin pudonnut on perillä
const KELLO_TYPE_ID = 3645;
const KELLO_X = 6;
const KELLO_Y = 5;

const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId) || 0);
if (!e || huone !== HUONE) return () => {};

if (window.squid1369 && typeof window.squid1369.pois === 'function') {
  try { window.squid1369.pois(); } catch (err) {}
}

let paalla = true;
let raf = 0;
let veriId = -955001;
const veret = new Set();
const historia = new Map(); // oid -> Array<[aika, x, y, z]>
let edellinenKelloTila = null;
let kelloPuuttuuLogattu = false;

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
const onPudotusrivi = (x, y) => x >= ALUE.xMin && x <= ALUE.xMax && y === PUDOTUS_RIVI;

const loki = [];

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
    // Korkeus = pelaajan viimeinen z kentällä (ei getLegacyWallGeometry().getHeight, koska hiekkalaatta nostaa lattian).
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

// Kuten huoneet/656.js:32 (1 pää + 3 hajalle), hajalle menevät rajattuna alueelle x 5-23, y 10-40.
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

const lueKellonTila = (o) => {
  if (!o) return null;
  if (typeof o.getState === 'function') {
    const s = Number(o.getState(0));
    if (Number.isFinite(s)) return s;
  }
  if (o.model && typeof o.model.getValue === 'function') {
    const d = o.model.getValue('furniture_data');
    if (typeof d === 'string' && d.trim() !== '') {
      const n = Number(d);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
};

const etsiKello = () => {
  try {
    const lattia = e.getRoomObjects(HUONE, KAT_LATTIA) || [];
    for (const o of lattia) {
      if (!o || !o.model || typeof o.model.getValue !== 'function') continue;
      const typeId = Number(o.model.getValue('furniture_type_id'));
      if (typeId !== KELLO_TYPE_ID) continue;
      const l = typeof o.getLocation === 'function' ? o.getLocation() : null;
      if (!l) continue;
      if (Math.round(l.x) === KELLO_X && Math.round(l.y) === KELLO_Y) return o;
    }
  } catch (err) {
    loki.push({ kello: String(err) });
  }
  return null;
};

const tarkistaKello = () => {
  const kello = etsiKello();
  if (!kello) {
    if (!kelloPuuttuuLogattu) {
      kelloPuuttuuLogattu = true;
      loki.push({ kello: 'ei löydy', tyyppi: KELLO_TYPE_ID, ruutu: [KELLO_X, KELLO_Y] });
    }
    return;
  }
  kelloPuuttuuLogattu = false;
  const tilaNyt = lueKellonTila(kello);
  if (tilaNyt === null) return;
  if (edellinenKelloTila !== null && tilaNyt > 30 && tilaNyt > edellinenKelloTila) {
    const maara = veret.size;
    tyhjennaLatakot();
    loki.push({ kello: 'nollaus', vanha: edellinenKelloTila, uusi: tilaNyt, poistettu: maara });
  }
  edellinenKelloTila = tilaNyt;
};

const ampuja = { id: null, loppui: 0 };
const tarkistaAmpuja = (nyt) => {
  const tahtaa = SNIPERIT.filter((id) => {
    const o = e.getRoomObject(HUONE, id, KAT_LATTIA);
    return o && Number(o.getState(0)) === SNIPERI_AMP;
  });
  if (!tahtaa.length) return;
  // ensimmäisenä tähdännyt pysyy ampujana, vaikka isossa rikkeessä muut liittyvät mukaan
  if (!tahtaa.includes(ampuja.id)) ampuja.id = tahtaa[0];
  ampuja.loppui = nyt;
};
const ampumasuunta = (x, y, nyt) => {
  if (ampuja.id === null || nyt - ampuja.loppui > AMPUJA_MS) return null;
  const o = e.getRoomObject(HUONE, ampuja.id, KAT_LATTIA);
  const l = o && o.getLocation();
  return l ? { dx: x - l.x, dy: y - l.y } : null;
};

// Ainoa paikka, joka piirtää osuman. suunta = pelaaja - sniperi ruutuina, tai null, jos kukaan ei ampunut.
const veri = (x, y, z, suunta) => {
  if (window.squidVeri && typeof window.squidVeri.osuma === 'function') {
    window.squidVeri.osuma(x, y, z, suunta);
    return;
  }
  veriLatakot(x, y, z);
};

// Lähtöpaikka = viimeinen näyte ennen ensimmäistä liukua (nopeampaa kuin kävely).
const etsiLahtopaikka = (hist) => {
  const loppu = hist[hist.length - 1][0];
  for (let i = 0; i < hist.length; i++) {
    const s = hist[i];
    if (loppu - s[0] > LIUKU_HAKU_MS || !onKentalla(Math.round(s[1]), Math.round(s[2]))) continue;
    let j = i + 1;
    while (j < hist.length - 1 && hist[j][0] - s[0] < LAHTO_VERTAILU_MS) j++;
    if (j >= hist.length) break;
    const nopeus = Math.hypot(hist[j][1] - s[1], hist[j][2] - s[2]) / Math.max(1, hist[j][0] - s[0]);
    if (nopeus > LAHTO_MAX_SIIRTYMA / LAHTO_VERTAILU_MS) return s;
  }
  return null;
};

const tarkistaHahmot = () => {
  let hahmot = [];
  try {
    hahmot = e.getRoomObjects(HUONE, KAT_HAHMOT) || [];
  } catch (err) {
    loki.push({ hahmot: String(err) });
    return;
  }
  const nyt = performance.now();
  const nahdyt = new Set();
  for (const o of hahmot) {
    if (!o || o.id < 0 || typeof o.getLocation !== 'function') continue;
    const l = o.getLocation();
    if (!l || !Number.isFinite(l.x) || !Number.isFinite(l.y)) continue;
    if (!V && typeof l.constructor === 'function') V = l.constructor;
    nahdyt.add(o.id);
    const rx = Math.round(l.x);
    const ry = Math.round(l.y);
    const z = Number.isFinite(l.z) ? l.z : 0;
    let hist = historia.get(o.id);
    if (!hist) {
      hist = [];
      historia.set(o.id, hist);
    }
    const ed = hist.length ? hist[hist.length - 1] : null;
    const oliPudotus = ed ? onPudotusrivi(Math.round(ed[1]), Math.round(ed[2])) : false;
    const nytPudotus = onPudotusrivi(rx, ry);
    hist.push([nyt, l.x, l.y, z]);
    while (hist.length > 0 && nyt - hist[0][0] > HISTORIA_MS) {
      hist.shift();
    }
    if (ed && !oliPudotus && nytPudotus) {
      let viimY = null;
      for (let i = hist.length - 1; i >= 0; i--) {
        if (hist[i][2] <= PUDOTUS_LAHTORAJA_Y) {
          viimY = hist[i];
          break;
        }
      }
      if (viimY !== null && nyt - viimY[0] < PUDOTUS_MAX_MS) {
        const lahto = etsiLahtopaikka(hist);
        if (lahto) {
          veri(lahto[1], lahto[2], lahto[3], ampumasuunta(lahto[1], lahto[2], nyt));
          historia.delete(o.id);
        } else {
          loki.push({ pudotus: 'lähtöpaikka puuttuu', id: o.id, t: nyt - viimY[0], loppu: [l.x, l.y] });
        }
      }
    }
  }
  for (const id of historia.keys()) {
    if (!nahdyt.has(id)) historia.delete(id);
  }
};

const silmukka = () => {
  if (!paalla) return;
  tarkistaKello();
  tarkistaAmpuja(performance.now());
  tarkistaHahmot();
  if (paalla) raf = requestAnimationFrame(silmukka);
};

const pois = () => {
  if (!paalla) return;
  paalla = false;
  if (raf) {
    cancelAnimationFrame(raf);
    raf = 0;
  }
  tyhjennaLatakot();
  historia.clear();
  if (window.squid1369 === tila) delete window.squid1369;
};

const tila = window.squid1369 = {
  versio: 'huone-1369',
  latakot: () => veret.size,
  veri: (x, y, z) => veriLatakko(x, y, z),
  loki,
  pois,
};

raf = requestAnimationFrame(silmukka);

return pois;
