// Huone 1167, peli v5: kameralukko. Oma hahmo pysyy ruudun keskellä; HUDin kameranappi ja Alt+K vaihtavat (localStorage 'mc5.kamera').
//   Ilman omaa valintaa liittyneellä päällä ja muilla pois (kp 22.12.: "optionaalisena mc huoneeseen"). Kopio huoneet/zombit-jaettu.js kameralukosta (kameraLukitse, kameraKaari, kameraRuutu, siivous),
//   kp:n hyväksymä: kp 31.10. 17:01 "eiks meil ollu robo shooteris kameran keskitys pelaajaa" (shooter-1.15.2 :1994-2034). 1167: Res 22.12. "tähän sopis se
//   kamera lock", kp "joo nii sopis". Jalkapiste ruudun keskelle (opittu jalka->laatikon keskusero per huone+zoom), ajo moottorin _roomManager.update-kääreessä
//   ennen piirtoa, clientin oma updateRoomCameras ohitetaan kun lukko on päällä.
//   KOORDINAATIT: kaikki kanvaspikseleinä (sp * scale + leveys / 2 + screenOffset). Ei getRoomObjectScreenLocation / BoundingRectangle: kun huone on
//   zoomattu alle 1 (DarkUI RoomZoomController.ts:730-745), ne kerrotaan CSS-kutistuksella, ja hahmo jäi kohtaan keskikohta / k (mitattu 22.12. 11:52, k = 0,561). Vain oma näkymä: ei paketteja eikä chattia.

const HUONE = 1167;
const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== HUONE) return () => {};

const MUISTI = 'mc5.kamera';

const alusta = () => {
const mc5 = window.mc5;
let suljettu = false, raf = null;
let valinta = null; try { valinta = localStorage.getItem(MUISTI); } catch (x) {}
const paalla = () => valinta === 'on' || (valinta !== 'off' && !!(mc5.oma() || {}).liittynyt);   // ei valintaa: oletus roolin mukaan
const opittu = {};
const dv = (o, k) => { const d = o && Object.getOwnPropertyDescriptor(o, k); return d && !d.get ? d.value : undefined; };
// istunnon ownRoomIndex kelpaa vain jos sen käyttäjä on oma id (zombit F9: vanhentunut indeksi); muuten haku käyttäjälistasta
const omaIndeksi = () => {
  const sm = dv(e, '_roomSessionManager'), s = sm && sm.getSession && sm.getSession(HUONE), i = s && s.ownRoomIndex, ud = s && s.userDataManager;
  if (i != null && i >= 0) { const u = ud && ud.getUserDataByIndex && ud.getUserDataByIndex(i); if (u && Number(u.webID) === mc5.omaId()) return i; }
  const p = mc5.omaPelaaja(); return p ? p.i : null;
};
const aktiivinen = () => !suljettu && paalla() && Number(e.activeRoomId) === HUONE;
const lukitse = () => {
  if (!aktiivinen()) return;
  try {
    const oma = omaIndeksi(); if (oma == null || oma < 0) return;
    const kangas = e.getRoomInstanceRenderingCanvas(HUONE, 1), geo = e.getRoomInstanceGeometry(HUONE, 1), olio = e.getRoomObject(HUONE, oma, 100); if (!kangas || !geo || !olio) return;
    const sp = geo.getScreenPosition(olio.getLocation()); if (!sp) return;
    const sk = kangas.scale || 1, cx = kangas.width / 2, cy = kangas.height / 2, avain = HUONE + ':' + sk;
    const S = { x: sp.x * sk + cx + kangas.screenOffsetX, y: sp.y * sk + cy + kangas.screenOffsetY };
    if (!opittu[avain]) { const b = olio.visualization && olio.visualization.getBoundingRectangle(); if (b && b.width > 0) opittu[avain] = [-(b.x + b.width / 2) * sk, -(b.y + b.height / 2) * sk]; }
    const k = opittu[avain]; if (!k) return;
    const dx = Math.round(cx + k[0] - S.x), dy = Math.round(cy + k[1] - S.y); if (!dx && !dy) return;
    const o = e.getRoomInstanceRenderingCanvasOffset(HUONE, 1); if (!o) return;
    o.x += dx; o.y += dy; e.setRoomInstanceRenderingCanvasOffset(HUONE, 1, o);
  } catch (x) {}
};
const kaari = () => {
  const rm = e && e._roomManager; if (!rm || typeof rm.update !== 'function') return false;
  window.__mc5KameraFn = lukitse; window.__mc5KameraAkt = aktiivinen;   // kääre kutsuu aina uusinta asennusta
  if (!rm.__mc5Kamera) { const alkup = rm.update; rm.__mc5Kamera = true; rm.update = function () { try { if (window.__mc5KameraFn) window.__mc5KameraFn(); } catch (x) {} return alkup.apply(this, arguments); }; }
  if (typeof e.updateRoomCameras === 'function' && !e.__mc5KameraCam) {
    const alkupCam = e.updateRoomCameras; e.__mc5KameraCam = true;
    e.updateRoomCameras = function () { if (window.__mc5KameraAkt && window.__mc5KameraAkt()) return; return alkupCam.apply(this, arguments); };
  }
  return true;
};
let kaaritty = false;
const ruutu = () => { if (suljettu) return; raf = requestAnimationFrame(ruutu); if (!kaaritty) kaaritty = kaari(); if (!kaaritty) lukitse(); };
if (typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(ruutu);

const vaihda = () => {
  valinta = paalla() ? 'off' : 'on'; try { localStorage.setItem(MUISTI, valinta); } catch (x) {}
  mc5.ilmoita('Camera lock ' + valinta + ' (Alt+K)');
  mc5.emit('kamera');
  return paalla();
};
const rajapinta = window.mc5kamera = { paalla, vaihda };   // HUDin kameranappi (1167-hud.js)
mc5.emit('kamera');
const kirjoittaa = () => { const a = document.activeElement; return !!a && (['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName) || !!a.isContentEditable); };   // sama kuin 1167-reppu.js
const nappain = ev => {
  if (!ev.altKey || ev.ctrlKey || ev.metaKey || String(ev.key || '').toLowerCase() !== 'k') return;   // ctrl+alt = AltGr
  if (kirjoittaa()) return;
  ev.preventDefault(); ev.stopImmediatePropagation();
  if (!ev.repeat) vaihda();
};
addEventListener('keydown', nappain, true);

const pois = () => {
  if (suljettu) return;
  suljettu = true;
  if (window.__mc5KameraFn === lukitse) { window.__mc5KameraFn = null; window.__mc5KameraAkt = null; }   // kääre jää, mutta ei tee mitään
  if (raf !== null) cancelAnimationFrame(raf);
  removeEventListener('keydown', nappain, true);
  if (window.mc5kamera === rajapinta) { delete window.mc5kamera; mc5.emit('kamera'); }
};
if (mc5.siivous) mc5.siivous(pois);
return pois;
};
// ---- osarekisteri: ydin käynnistää osan uudelleen aina, kun uusi ydin syntyy (kuten 1167-hud.js)
const osat = window.mc5Osat = window.mc5Osat || {};
let pura = null;
const pysayta = () => { const f = pura; pura = null; if (f) f(); };
const kaynnista = () => { pysayta(); pura = alusta(); };
osat.kamera = kaynnista;
if (window.mc5) kaynnista();
return () => { if (osat.kamera === kaynnista) delete osat.kamera; pysayta(); if (window.mc5Osat === osat && !Object.keys(osat).length) delete window.mc5Osat; };
