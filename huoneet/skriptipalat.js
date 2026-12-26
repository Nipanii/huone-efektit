// Skriptipalat: esineitä, jotka näkyvät mutta eivät ole tiellä. Katto portaiden yllä, oven yläpuoli, silta kulkureitin yllä.
//   Hahmo kävelee aina ruudun ylimmän esineen päällä, joten oikea esine portaiden tai oven yllä estäisi kulun. Nämä palat piirretään
//   vain jokaisen omaan näkymään: palvelin ei tiedä niistä, klikkaus menee niiden läpi, eivätkä ne ole ruutukartassa.
//   Isompi malli, jossa katto katoaa oman hahmon ollessa sisällä: 1167-katot.js.
// Palat lisätään työkalulla, ei käsin: node tyokalut/skriptipalat.js <huone> <lista.json> --nimi="<huoneen nimi>"
// Pala: [typeId, x, y, z, suunta], suunta 0-7 kuten huoneen esineillä. Konsoli: skriptipalat.tila(), skriptipalat.pois().
/* PALAT-ALKU */
const PALAT = {
  1225: [
    [5485,53,13,5,0],
    [5485,53,13,6,0],
    [5485,53,13,7,0],
    [5485,53,13,10,0],
    [5485,53,7,10,0],
    [5485,53,8,10,0],
    [5485,53,9,10,0],
    [5485,53,10,10,0],
    [5481,53,13,8,0],
    [5481,53,13,9,0],
    [5481,53,11,10,0],
    [5481,53,12,10,0],
    [2518,53,7,11,0],
    [2518,52,13,11,0],
    [5482,1,27,5,0],
    [5480,1,27,6,0],
    [5480,1,27,7,0],
    [5480,1,27,8,0],
    [5480,1,27,9,0],
    [5480,1,27,10,0],
    [5480,1,27,11,0],
  ],
  1227: [
    [5485,4,13,4,0],
    [5485,4,13,5,0],
    [5485,4,13,6,0],
    [5481,4,13,7,0],
    [5481,4,13,8,0],
    [5485,4,13,9,0],
    [5485,4,7,9,0],
    [5485,4,8,9,0],
    [5485,4,9,9,0],
    [5485,4,10,9,0],
    [5485,4,11,9,0],
    [5485,4,12,9,0],
    [2518,4,7,10,0],
    [2518,3,13,10,0],
  ],
};
/* PALAT-LOPPU */

const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const HUONE = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || !PALAT[HUONE]) return () => {};
if (window.skriptipalat) window.skriptipalat.pois();

const omat = PALAT[HUONE].map(([typeId, x, y, z, suunta], i) => ({ id: -(HUONE * 1000 + i), typeId, x, y, z, suunta, olio: null, yritys: null }));
const data = { flags: 0, uniqueNumber: 0, uniqueSeries: 0, rarityLevel: -1, state: 0,
  writeRoomObjectModel(m) { m.setValue('furniture_data_format', 0); m.setValue('furniture_data', '0'); },
  initializeFromRoomObjectModel() {}, parseWrapper() {}, getLegacyString() { return '0'; }, compare() { return false; }, setString() {}, getValue() { return ''; } };
const renderoija = () => { const i = e.getRoomInstance && e.getRoomInstance(HUONE); return (i && i.renderer) || null; };

let suljettu = false, raf = 0;
// Lisäys jää pelin jonoon, kunnes esineen kuvat on ladattu. Uusi yritys vain, kun huone on ladattu uudelleen tai näkynyt pala on kadonnut.
const luo = R => {
  let V = null, uusia = false;
  for (const m of omat) {
    const o = e.getRoomObject(HUONE, m.id, 10);
    if (!o) {
      if (m.yritys === R && !m.olio) continue;
      if (!V) {
        const a = (e.getRoomObjects(HUONE, 10) || [])[0] || (e.getRoomObjects(HUONE, 100) || [])[0], L = a && a.getLocation && a.getLocation();
        if (!L) return;
        V = L.constructor;
      }
      m.olio = null; m.yritys = R;
      e.addFurnitureFloor(HUONE, m.id, m.typeId, new V(m.x, m.y, m.z), new V(m.suunta * 45), 0, data, NaN, -1, 0, -1, '', false, false);
      continue;
    }
    if (o === m.olio || !o.model) continue;
    m.olio = o; uusia = true;
    o.model.setValue('furniture_client_only', 1);   // RoomSpriteCanvas: ei osumia; TileObjectMap: ei ruutukartassa
    for (const s of (o.visualization && o.visualization.sprites) || []) if (s) { s.clickHandling = false; s.skipMouseHandling = true; }
  }
  if (uusia && e.refreshTileObjectMap) e.refreshTileObjectMap(HUONE, 'skriptipalat');
};
const kehys = () => {
  if (suljettu) return;
  raf = requestAnimationFrame(kehys);
  try { const R = renderoija(); if (R) luo(R); } catch (x) { console.error('skriptipalat', x); pois(); }
};
function pois() {
  if (suljettu) return;
  suljettu = true; cancelAnimationFrame(raf);
  for (const m of omat) { try { e.removeRoomObjectFloor(HUONE, m.id); } catch (x) { console.warn('skriptipalat', x); } m.olio = null; }
  if (window.skriptipalat === api) delete window.skriptipalat;
}
const api = window.skriptipalat = { pois, tila: () => ({ huone: HUONE, paloja: omat.length, valmiina: omat.filter(m => m.olio).length }) };
kehys();
return pois;
