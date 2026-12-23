// Huone 1167: WASD-kävely tavallisessa näkymässä (kp 23.12.2026 12:41 "hahmo tuntuu jatkavan kävelyä itekseen", 12:42 "kun pysähtyy niin
//   hahmo ottaa askeleen takaspäin"). Vain katsojan oma kävely, vain kun clientin KuplaFix-pelitila (WASD) on päällä.
//   Clientin oma WASD (main-live DarkUI moveAvatar.ts:50) laskee kohteen piirretystä paikasta, lähettää noin 10 pyyntöä sekunnissa (palvelin
//   ottaa 10 kahdessa sekunnissa) eikä tiedä, mitkä näppäimet ovat pohjassa. Tämä ottaa W, A, S ja D ennen sitä ja kävelee samalla
//   ohjaimella kuin 3D (1167-3d-laskenta.js kavelija). Pyyntö on hotellin oma walkToTile, ei omia paketteja.
//   Jos laskentaa ei saada haettua, clientin oma WASD toimii kuten ennen. Konsoli: mc5kavely.luvut()
const HUONE = 1167;
const POHJA = window.__mc3dPohja || 'https://nipanii.github.io/huone-efektit/';   // sama kuin 1167-3d.js
const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== HUONE) return () => {};
if (window.mc5kavely) window.mc5kavely.pois();

let suljettu = false, ohjain = null, ikkunaAuki = false;
const siivoukset = [];
const kuuntele = (kohde, nimi, fn, kaappaus) => { kohde.addEventListener(nimi, fn, kaappaus); siivoukset.push(() => kohde.removeEventListener(nimi, fn, kaappaus)); };
const istunto = () => { const sm = e._roomSessionManager; return sm && sm.getSession && sm.getSession(HUONE); };
const kolmeD = () => !!document.querySelector('[data-mc3d="kerros"]');   // 3D-näkymällä on omat näppäimensä (1167-3d-nakyma.js)

// ---- KuplaFixin omat ehdot (main-live DarkUI KuplaFixGameModeController.tsx, gameMode.ts)
const wasdRuutu = () => document.querySelector('.kuplafix-game-mode-toggle input');   // näkyy vain, kun tila on käytössä
const wasdPaalla = () => { const r = wasdRuutu(); if (!r || !r.checked) return false; try { return localStorage.getItem('kuplafix.gameModeWasdBehavior') !== '"chat"'; } catch (x) { return true; } };
const muuKentta = kohde => {   // gameMode.ts isKuplaFixGameModeKeyBlocked: chat-kenttä on pelitilassa pelin, muut kentät ja ikkunat eivät
  const a = kohde instanceof Element ? kohde : document.activeElement; if (!a) return false;
  if (a.closest('[data-kuplafix-keyboard-block="true"]')) return true;
  if (a.closest('.nitro-chat-input-control')) return false;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName) || !!a.isContentEditable || !!a.closest('[role="dialog"], [aria-modal="true"], .modal');
};
const SUUNNAT = { w: [0, -1], a: [-1, 0], s: [0, 1], d: [1, 0] };   // gameMode.ts getKuplaFixGameModeStep

const kartta = () => {   // pelin kävelykartta; toisen hahmon ruutuun ei pääse (kuten 1167-3d-nakyma.js kavelykartta)
  const m = window.mc5, avoin = m && m.kavelykartta && m.kavelykartta(); if (!avoin) return null;
  const s = istunto(), oma = s ? s.ownRoomIndex : -1, varatut = new Set();
  for (const o of e.getRoomObjects(HUONE, 100) || []) { const l = o && o.id >= 0 && o.id !== oma && o.getLocation && o.getLocation(); if (l) varatut.add(Math.round(l.x) + ',' + Math.round(l.y)); }
  return (x, y) => (varatut.has(x + ',' + y) ? null : avoin(x, y));
};
const teeOhjain = L => L.kavelija({
  nyt: () => performance.now(), avoin: kartta, muisti: window.kavelyEnnakko || (window.kavelyEnnakko = {}),
  suunta: k => { let x = 0, y = 0; for (const n of k) { x += SUUNNAT[n][0]; y += SUUNNAT[n][1]; } return x || y ? [x, y] : null; },
  kavele: (x, y) => { const h = e.objectEventHandler; if (!h || typeof h.walkToTile !== 'function') return false; h.walkToTile(HUONE, x, y); return true; },
  ruutu: () => { const s = istunto(), o = s && e.getRoomObject(HUONE, s.ownRoomIndex, 100), l = o && o.getLocation(); return l ? { x: l.x, y: l.y, z: l.z, makaa: !!o.model && o.model.getValue('figure_posture') === 'lay', suunta: (Math.round(((o.getDirection() || {}).x || 0) / 45) % 8 + 8) % 8 } : null; },
  estetty: () => suljettu || Number(e.activeRoomId) !== HUONE || kolmeD() || !wasdPaalla() || !!e.moveBlocked || muuKentta(null),   // moveBlocked: kuolema (1167-hud.js)
});

// ---- näppäimet
const napit = new Map();   // ev.code -> suunta, jonka se painoi: keyupin ev.key voi olla toinen merkki (Macin Option+W = ∑, näppäinasettelun vaihto)
kuuntele(window, 'keydown', ev => {
  if (kolmeD() || !ohjain || ev.defaultPrevented || ev.isComposing) return;
  const k = String(ev.key).toLowerCase();
  if (k === 'meta') { ohjain.nollaa(); return; }   // macOS ei lähetä muiden näppäinten keyupia, kun Cmd on pohjassa
  if (!SUUNNAT[k] || ev.altKey || ev.ctrlKey || ev.metaKey) { ohjain.muuNappain(); return; }
  if (ev.shiftKey || !wasdPaalla() || muuKentta(ev.target) || !(window.mc5 && window.mc5.kavelykartta)) return;
  ev.preventDefault(); ev.stopImmediatePropagation(); kytke();
  if (ev.repeat && ikkunaAuki) return;   // reppu auki: pohjaan jäänyt näppäin ei jatka kävelyä
  const ennen = napit.get(ev.code); if (ennen && ennen !== k) ohjain.ylos(ennen);
  napit.set(ev.code, k); ohjain.alas(k, ev.repeat, ev.timeStamp);
}, true);
kuuntele(window, 'keyup', ev => { const k = napit.get(ev.code); napit.delete(ev.code); if (ohjain && k) ohjain.ylos(k); }, true);
// Keyup ei tule perille, kun ikkuna vaihtuu, selaimen oma valikko aukeaa tai välilehti piiloutuu.
const nollaa = () => { if (ohjain) ohjain.nollaa(); };
kuuntele(window, 'blur', nollaa);
kuuntele(window, 'contextmenu', ev => { if (!ev.defaultPrevented) nollaa(); });
kuuntele(document, 'visibilitychange', () => { if (document.hidden) nollaa(); });
kuuntele(window, 'focusin', ev => { const a = ev.target; if (a && (['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName) || a.isContentEditable)) nollaa(); });

// Tämä on ennen reppua huoneet.json:ssa, joten 1167-reppu.js kuplaFixPeraan siirtää KuplaFixin tämänkin perään. Jos KuplaFix silti ehtii ensin
//   (se kertoo tapahtumalla), vaihdetaan sen tila ja heti takaisin: silloin se rekisteröi kuuntelijansa uudestaan eli tämän perään.
let vaihdossa = false;
kuuntele(window, 'kuplafix.game-mode.move', () => {
  const r = wasdRuutu(); if (!ohjain || vaihdossa || kolmeD() || !r || !window.mc5) return;
  const aseta = armed => window.dispatchEvent(new CustomEvent('kuplafix.game-mode.toggle', { detail: { armed } }));
  const takaisin = () => { if (r.isConnected !== false && r.checked) { setTimeout(takaisin, 0); return; } vaihdossa = false; aseta(true); };   // vasta kun client on piirtänyt vaihdon
  vaihdossa = true; aseta(false); setTimeout(takaisin, 0);
});
// Pelin ydin voi käynnistyä uudestaan, joten repun avaus kuunnellaan aina nykyisestä.
let kytketty = null, irrota = () => {};
const kytke = () => {
  const m = window.mc5; if (m === kytketty) return;
  irrota(); kytketty = m; ikkunaAuki = false;
  irrota = m && m.on ? m.on('ikkuna', auki => { ikkunaAuki = !!auki; if (auki) nollaa(); }) : () => {};
};
siivoukset.push(() => irrota());

fetch(POHJA + 'huoneet/1167-3d-laskenta.js', { cache: 'no-cache' }).then(v => { if (!v.ok) throw new Error('HTTP ' + v.status); return v.text(); }).then(koodi => {
  if (suljettu) return;
  const L = new Function(koodi)(); if (!L.kavelija) return;   // Pages voi antaa hetken vanhaa tiedostoa
  ohjain = teeOhjain(L);
  siivoukset.push(L.kuunteleTilaa(e, HUONE, () => { const s = istunto(); return s ? s.ownRoomIndex : -1; }, ohjain.tila), () => ohjain.pura());
}).catch(x => console.warn('mc5kavely: hotellin oma WASD jää käyttöön', x));

const pois = () => { if (suljettu) return; suljettu = true; for (const f of siivoukset.splice(0).reverse()) f(); if (window.mc5kavely === api) delete window.mc5kavely; };
const api = window.mc5kavely = { luvut: () => ohjain && ohjain.luvut(), muuNappain: () => { if (ohjain) ohjain.muuNappain(); }, pois };
return pois;
