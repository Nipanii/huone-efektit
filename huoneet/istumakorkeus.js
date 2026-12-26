// Istumakorkeus: tuolit, joiden istumakorkeus on palvelimella 0, jolloin istuva hahmo uppoaa tuoliin. Väliaikainen, kunnes tuolien
//   korkeus on korjattu palvelimelle. Istuva hahmo nostetaan vain jokaisen omassa näkymässä; kävelyyn ja klikkauksiin ei kosketa.
// Kun palvelin antaa oikean korkeuden, hahmo on jo tuolin yläpuolella eikä skripti tee enää mitään.
// Konsoli: istumakorkeus.tila(), istumakorkeus.pois().
const KORKEUS = new Map();   // typeId -> istuimen korkeus tuolin alareunasta
for (let id = 5666000; id <= 5666009; id++) KORKEUS.set(id, 0.8);   // mode_gold_armchair, kaikki värit; verrattu kuvista 0.8, 1.0 ja 1.2, ja 1.0 oli pelissä liian korkea

const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const HUONE = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || !HUONE) return () => {};
if (window.istumakorkeus) window.istumakorkeus.pois();

let suljettu = false, raf = 0, tuolit = new Map(), lista = [], laskurit = [];
const nostetut = new Map();   // hahmon olio -> { z, uusi }: alkuperäinen ja meidän asettama korkeus

const ruutu = L => Math.round(L.x) + ',' + Math.round(L.y);
// Tuolit luetaan uudestaan vain, kun esineitä tulee, lähtee tai liikkuu.
const lueTuolit = () => {
  const nyt = e.getRoomObjects(HUONE, 10) || [];
  let sama = nyt.length === lista.length;
  for (let i = 0; sama && i < nyt.length; i++) sama = nyt[i] === lista[i] && nyt[i].updateCounter === laskurit[i];
  if (sama) return;
  lista = nyt.slice(); laskurit = nyt.map(o => o.updateCounter); tuolit = new Map();
  for (const o of nyt) {
    const korkeus = o.model && KORKEUS.get(Number(o.model.getValue('furniture_type_id')));
    if (korkeus) { const L = o.getLocation(); tuolit.set(ruutu(L), { z: L.z, korkeus }); }
  }
};
const aseta = (o, z) => { const L = o.getLocation(); o.setLocation(new L.constructor(L.x, L.y, z)); };
const tarkista = () => {
  lueTuolit();
  const hahmot = new Set(e.getRoomObjects(HUONE, 100) || []);
  for (const o of nostetut.keys()) if (!hahmot.has(o)) nostetut.delete(o);
  for (const o of hahmot) {
    const n = nostetut.get(o), L = o.getLocation();
    if (n && L.z !== n.uusi) nostetut.delete(o);   // palvelin on jo antanut uuden paikan
    const t = o.model && o.model.getValue('figure_posture') === 'sit' && tuolit.get(ruutu(L));
    if (!t) { const m = nostetut.get(o); if (m) { nostetut.delete(o); aseta(o, m.z); } continue; }
    if (nostetut.has(o) || Math.abs(L.z - t.z) > 0.01) continue;   // jo nostettu, tai korkeus on palvelimella kunnossa
    const z = L.z, uusi = t.z + t.korkeus;   // z talteen ensin: L muuttuu, kun paikka asetetaan
    aseta(o, uusi); nostetut.set(o, { z, uusi });
  }
};
const kehys = () => {
  if (suljettu) return;
  raf = requestAnimationFrame(kehys);
  if (e.activeRoomId !== HUONE) return;
  try { tarkista(); } catch (x) { console.error('istumakorkeus', x); pois(); }
};
function pois() {
  if (suljettu) return;
  suljettu = true; cancelAnimationFrame(raf);
  for (const [o, n] of nostetut) { try { if (o.getLocation().z === n.uusi) aseta(o, n.z); } catch (x) { console.warn('istumakorkeus', x); } }
  nostetut.clear();
  if (window.istumakorkeus === api) delete window.istumakorkeus;
}
const api = window.istumakorkeus = { pois, tila: () => ({ huone: HUONE, tuoleja: tuolit.size, nostettuja: nostetut.size }) };
kehys();
return pois;
