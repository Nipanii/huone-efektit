// 3D-näkymän kaksoisnapautus: käytä kalustetta (valo, portti, himmennin, koneet) kuten hotellin tavallisessa näkymässä. Muut huoneet kuin 1167.
//   Ladataan: const tee = new Function(koodi)(); const o = tee({ nakyma, e, HUONE, THREE, huone3d }); o.pois()
//   nakyma = 1167-3d-nakyma.js:n olio (kamera, kohdista, cam, ohjaus), huone3d = 3d-huone.js:n olio (seinäesineet) tai null.
//   Käyttö on clientin oma roomEngine.useRoomObject (sama useObject kuin hiiren kaksoisklikkauksella, main-live FurnitureLogic.ts mouseEvent):
//   ei omia paketteja, ja oikeudet tarkistaa palvelin. Yksi napautus kävelee kuten ennen (näkymän oma koodi, tähän ei kosketa).
'use strict';
const TUPLA_MS = 300;     // hotellin kaksoisklikkaus: main-live DarkUI DispatchMouseEvent.ts ja DispatchTouchEvent.ts (Date.now() - 300)
const RAAHAUS_PX = 15;    // main-live RoomEngine.ts:54 DRAG_THRESHOLD (sama kuin näkymässä): pidempi liike ei ole napautus
const LATTIA = 10, SEINA = 20;   // RoomObjectCategory.FLOOR ja WALL

return ({ nakyma, e, HUONE, THREE, huone3d }) => {
  const dom = nakyma.ohjaus.elementti, kerros = nakyma.ohjaus.kerros, sormet = new Map();
  const lukossa = () => document.pointerLockElement === dom;
  let edellinen = null, viimeisin = null;   // edellinen: { t, x, y, kohde }

  // Kaluste ruudun pisteessä: lattiakaluste, tai seinäesine, jos se on lähempänä. { id, kategoria } tai null
  const kohde = (x, y) => {
    const o = nakyma.kohdista(x, y); let paras = o.kohde.kaluste === undefined ? null : { id: o.kohde.kaluste, kategoria: LATTIA };
    if (huone3d && huone3d.seinaesine) {
      const r = dom.getBoundingClientRect(), k = nakyma.kamera(), p = k.position;
      const v = new THREE.Vector3((x - r.left) / r.width * 2 - 1, -((y - r.top) / r.height) * 2 + 1, 0.5).unproject(k).sub(p).normalize();
      const s = huone3d.seinaesine([p.x, p.y, p.z], [v.x, v.y, v.z]);
      if (s && s.t < o.t) paras = { id: s.id, kategoria: SEINA };
    }
    return paras;
  };
  const kayta = q => { viimeisin = q; return e.useRoomObject(q.id, q.kategoria); };

  const alas = ev => {
    if (sormet.size) for (const q of sormet.values()) q.ohi = true;   // kaksi sormea: nipistys
    sormet.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, lukko: lukossa(), ohi: sormet.size > 0 || ev.button !== 0 });
  };
  const liike = ev => { const q = sormet.get(ev.pointerId); if (q && !q.lukko && Math.hypot(ev.clientX - q.x, ev.clientY - q.y) >= RAAHAUS_PX) q.ohi = true; };
  const ylos = ev => {
    const q = sormet.get(ev.pointerId); sormet.delete(ev.pointerId);
    if (!q || ev.type !== 'pointerup' || q.ohi || q.lukko !== lukossa()) { edellinen = null; return; }   // hiiren lukitseva painallus ei ole napautus
    let { x, y } = q; if (q.lukko) { const r = dom.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top + r.height / 2; }   // silmistä: tähtäin
    const t = Date.now(), v = edellinen;
    if (v && t - v.t <= TUPLA_MS && Math.hypot(x - v.x, y - v.y) < RAAHAUS_PX) {   // ensimmäisen napautuksen kohde: hahmo ja kamera ovat voineet jo lähteä liikkeelle
      edellinen = null; if (v.kohde) kayta(v.kohde); return;
    }
    edellinen = { t, x, y, kohde: kohde(x, y) };
  };
  // Kaappausvaiheessa: kuva ja kosketusohjauksen kerros ovat kumpikin tämän kerroksen sisällä. Nappien painallukset eivät ole napautuksia huoneeseen.
  const nappi = ev => ev.target instanceof Element && !!ev.target.closest('button');
  const kuuntelijat = [['pointerdown', ev => { if (!nappi(ev)) alas(ev); }], ['pointermove', liike], ['pointerup', ylos], ['pointercancel', ylos]];
  for (const [nimi, fn] of kuuntelijat) kerros.addEventListener(nimi, fn, true);
  return { kohde, kayta, viimeisin: () => viimeisin, pois() { for (const [nimi, fn] of kuuntelijat) kerros.removeEventListener(nimi, fn, true); sormet.clear(); edellinen = null; } };
};
