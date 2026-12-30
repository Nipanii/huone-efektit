// Huone 1369 (Pysähdyspeli testi): paikalliset verilätäköt pelin pudotuksiin.
// Pohja: huoneet/656.js:19-32 (fdata, veriLatakko, veriLatakot, hp_blood).
// Vain luku, ei paketteja, ei ääntä, ei välkettä.
// Kellon tilan luku clientin lähteestä:
//   - Nitro_Render_V3/packages/api/src/nitro/room/object/RoomObjectCategory.ts:6 (WALL = 20, FLOOR = 10, UNIT = 100)
//   - Nitro_Render_V3/packages/api/src/nitro/room/object/RoomObjectVariable.ts:52,80 (FURNITURE_DATA, FURNITURE_TYPE_ID)
//   - Nitro_Render_V3/packages/room/src/object/logic/furniture/FurnitureLogic.ts:243-254 (processDataUpdateMessage: setState + writeRoomObjectModel)
//   - Nitro_Render_V3/packages/room/src/object/RoomObject.ts:87-95 (getState(0) palauttaa this._states[0])
//   - Nitro_Render_V3/packages/room/src/RoomEngine.ts:2327-2345 (updateRoomObjectWall -> ObjectDataUpdateMessage)
//   - Nitro_Render_V3/packages/room/src/RoomMessageHandler.ts:1722,2634,2759 (seinäkalusteet välittävät state + stuffData)
//   - DarkUI/src/components/room/widgets/context-menu/useTakeSimilarFurni.ts:21,27,34 (model.getValue('furniture_type_id'), 'furniture_data', getState(0))

const HUONE = 1369;
const KAT_SEINA = 20;
const KAT_HAHMOT = 100;
const VERI = 'hp_blood';
// Kenttä [5,10,19,28] (x 5-23, y 10-37) + lähtö [5,38,19,3] (x 5-23, y 38-40).
const ALUE = { xMin: 5, xMax: 23, yMin: 10, yMax: 40 };
const PUDOTUS_RIVI = 43;
const MIN_SIIRTYMA = 2; // pudotus = siirtymä yli 2 ruutua edellisestä lukemasta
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
const edelliset = new Map(); // oid -> { x, y, z, oliKentalla }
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
    const seinat = e.getRoomObjects(HUONE, KAT_SEINA) || [];
    for (const o of seinat) {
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
  if (edellinenKelloTila !== null && tilaNyt > edellinenKelloTila) {
    const maara = veret.size;
    tyhjennaLatakot();
    loki.push({ kello: 'nollaus', vanha: edellinenKelloTila, uusi: tilaNyt, poistettu: maara });
  }
  edellinenKelloTila = tilaNyt;
};

const tarkistaHahmot = () => {
  let hahmot = [];
  try {
    hahmot = e.getRoomObjects(HUONE, KAT_HAHMOT) || [];
  } catch (err) {
    loki.push({ hahmot: String(err) });
    return;
  }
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
    const ed = edelliset.get(o.id);
    const nytKentalla = onKentalla(rx, ry);
    const nytPudotus = onPudotusrivi(rx, ry);
    if (ed && ed.oliKentalla && nytPudotus && Math.hypot(l.x - ed.x, l.y - ed.y) > MIN_SIIRTYMA) {
      veriLatakot(ed.x, ed.y, ed.z);
    }
    edelliset.set(o.id, { x: l.x, y: l.y, z, oliKentalla: nytKentalla });
  }
  for (const id of edelliset.keys()) {
    if (!nahdyt.has(id)) edelliset.delete(id);
  }
};

const silmukka = () => {
  if (!paalla) return;
  tarkistaKello();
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
  edelliset.clear();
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
