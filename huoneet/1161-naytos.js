// Huone 1161 (Robon Catwalk): näytös ilman Klankkua. Feikkihahmo kävelee lavalla vain katsojan ruudulla (kp 22.12. 15:48 "ois kova
// jos tää huone toimis vaikka et olis tääl. Niin että feikki hahmo kävelee lavalla. Voi silti äänestää ... Ja verhon avaus voidaan
// kans feikata?"). Palvelin (re-lab vps/kupla-arvio.js) lähettää lavalla olevan asun aikajanan ja oman kellonsa; tämä vain toistaa
// sen, joten kaikki näkevät saman kohdan samaan aikaan, myös myöhässä tullut. Ei paketteja hotellin palvelimelle.
// Feikki väistyy, kun Klankku on huoneessa tai palvelin kertoo oikean näytöksen olevan käynnissä; verho palautuu oikeaan tilaan.
// Hahmo: pelin oma RoomEngine.addRoomObjectUser tunnuksella < -10000000, jonka client itse ohittaa klikkauksissa ja infotaulussa
//   (Nitro_Render_V3 RoomObjectEventHandler.ts handleRoomObjectMouseEvent, RoomEngine.selectRoomObject, DarkUI useAvatarInfoWidget.ts).
// Valot (1161.js) seuraavat sitä kuten muitakin hahmoja. Toimii moottorissa: palauttaa siivousfunktion.
// Rajapinta paneelille: window.naytos1161 = { asu(), nayta(versio), pois() } (kuvaus alempana).

const HUONE = 1161;
const VERHO = 882459;              // verhokaluste; tila 1 = auki, 0 = kiinni (show.js)
const ID = -19161161;              // oma alueensa: Discord-hahmot ovat -10000000 - sid
const MALLI = 'Klankku';           // näytöksen oikea mannekiini
const OSOITTEET = ['https://49-12-45-218.sslip.io/arvio/1161', 'https://static.218.45.12.49.clients.your-server.de/arvio/1161'];   // sama kuin 1161-arvio.js
const UUSINTA_MS = 3000;           // Chromen EventSourcen oma oletusväli (kuten 1161-arvio.js)

if (window.naytos1161) window.naytos1161.pois();   // uudelleenlataus korvaa vanhan
const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== HUONE) { console.warn('naytos1161: toimii vain huoneessa ' + HUONE + ' (nyt ' + huone + ')'); return () => {}; }

let paalla = true, virta = null, osoite = 0, toimi = false, yhteys = false, uusinta = 0, raf = 0;
// ero = palvelimen kello - performance.now(). Myöhässä tullut viesti antaa liian pienen eron, joten yhteyden ajan pidetään suurin näyte
// (pienin viive). Koneen kellon siirto ei vaikuta.
let naytos = null, ero = -Infinity, uusiNayte = false;
let versio = null;                 // nayta(): 'ihminen' | 'robo' | null (oletus); koskee kaikkia asuja
let klankku = false, klankkuAika = -Infinity;
let piirretty = null;              // mitä hahmolle on viimeksi asetettu
let verhoOma = null, verhoOikea = null;   // verhoOma = tila jonka itse asetimme (null = emme ole koskeneet)
let odota = false;                 // Klankku oli paikalla: feikki palaa vasta verhon takaa, ei keskelle kävelyä

const klankkuHuoneessa = () => {
  try { return e._roomSessionManager.getSession(HUONE).userDataManager.getRoomUserListSnapshot().some(u => u.name === MALLI && u.roomIndex >= 0); } catch (x) { return false; }
};
const vektori = () => { const o = e.getRoomObject(HUONE, VERHO, 10) || (e.getRoomObjects(HUONE, 10) || [])[0]; return o ? o.getLocation().constructor : null; };
const korkeus = (x, y) => { const m = e.getFurnitureStackingHeightMap(HUONE); return m ? m.getTileHeight(x, y) : 0; };

// ---- verho (vain omassa näkymässä) ----
// Hotellin verhopäivitykset kulkevat RoomEngine.updateRoomObjectFloor-kutsun kautta (client RoomMessageHandler.ts). Kääre lukee
// niistä verhon oikean tilan ja pitää näytöksen tilan voimassa; pelkkä tilan vertailu ei huomaisi, jos hotelli asettaa saman arvon.
const alkup = e.updateRoomObjectFloor, omaOminaisuus = Object.prototype.hasOwnProperty.call(e, 'updateRoomObjectFloor');
const kaare = function (roomId, objectId, location, direction, state, ...muut) {
  if (paalla && verhoOma !== null && roomId === HUONE && objectId === VERHO) { verhoOikea = state; return alkup.call(this, roomId, objectId, location, direction, verhoOma, ...muut); }
  return alkup.apply(this, arguments);
};
e.updateRoomObjectFloor = kaare;
const aseta = tila => alkup.call(e, HUONE, VERHO, null, null, tila, null);
const verho = haluttu => {
  const o = e.getRoomObject(HUONE, VERHO, 10);
  if (!o) return;
  if (verhoOma === null) verhoOikea = o.getState(0);
  verhoOma = haluttu;
  if (o.getState(0) !== haluttu) aseta(haluttu);
};
const verhoPalauta = () => {
  if (verhoOma === null) return;
  const o = e.getRoomObject(HUONE, VERHO, 10);
  verhoOma = null;
  if (o && o.getState(0) !== verhoOikea) aseta(verhoOikea);
  verhoOikea = null;
};

// ---- hahmo ----
const poista = () => { if (e.getRoomObject(HUONE, ID, 100)) e.removeRoomObjectUser(HUONE, ID); piirretty = null; };
const vaisty = () => { poista(); verhoPalauta(); };
// Aikajanan kohta hetkellä t: viimeisin ruutu, kävelyssä väli interpoloituna.
const kohta = (jana, t) => {
  let r = jana.ruudut[0];
  for (const x of jana.ruudut) { if (x.t > t) break; r = x; }
  let { x, y } = r, asento = r.asento;
  if (r.asento === 'mv') { const p = Math.max(0, Math.min(1, (t - r.t) / r.kesto)); x = r.x + (r.x2 - r.x) * p; y = r.y + (r.y2 - r.y) * p; if (p >= 1) asento = 'std'; }
  return { ...r, x, y, asento };
};
const piirraHahmo = (k, figure, sp) => {
  const V = vektori(); if (!V) return;
  const a = Math.floor(k.x), b = Math.floor(k.y), c = Math.ceil(k.x), d = Math.ceil(k.y), osuus = (k.x - a) + (k.y - b);   // kävely on suora, vain toinen muuttuu
  const z = korkeus(a, b) + (korkeus(c, d) - korkeus(a, b)) * osuus;
  const aste = k.suunta * 45;
  if (!e.getRoomObject(HUONE, ID, 100)) {
    if (!e.addRoomObjectUser(HUONE, ID, new V(k.x, k.y, z), new V(aste), aste, 1, figure)) return;
    piirretty = { figure: '', paikka: '', asento: 'std', tanssi: 0, ele: 0, kyltti: -1 };
  }
  if (!piirretty) piirretty = { figure: '', paikka: '', asento: '', tanssi: -1, ele: -1, kyltti: -2 };
  const vanha = piirretty;
  if (vanha.figure !== figure + sp) { e.updateRoomObjectUserFigure(HUONE, ID, figure, sp); vanha.figure = figure + sp; }
  const paikka = [k.x, k.y, z, aste].join();
  if (vanha.paikka !== paikka) { e.updateRoomObjectUserLocation(HUONE, ID, new V(k.x, k.y, z), null, false, 0, new V(aste), aste, true, false, 16); vanha.paikka = paikka; }
  if (vanha.asento !== k.asento) { e.updateRoomObjectUserPosture(HUONE, ID, k.asento, ''); vanha.asento = k.asento; }
  for (const [kentta, nimi] of [['tanssi', 'figure_dance'], ['ele', 'figure_expression'], ['kyltti', 'figure_sign']])
    if (vanha[kentta] !== k[kentta]) { e.updateRoomObjectUserAction(HUONE, ID, nimi, k[kentta]); vanha[kentta] = k[kentta]; }
};

// Virran figure-viittaukset auki: lavalla olevan asun versiot ovat nyt.versiot-kentässä (figure lähtee virtaan vain kerran).
const avaaFigure = (figure, versiot) => {
  const ihminen = (versiot || figure).ihminen, robo = (versiot || figure).robo || ihminen;
  const o = figure.oletus || 'ihminen';
  return { ihminen, robo, oletus: o === 'ihminen' ? ihminen : o === 'robo' ? robo : o };
};
const avaaNaytos = d => {
  const n = d.naytos;
  if (!n || n.oikea || !n.seg) return n || null;
  return { ...n, seg: { ...n.seg, figure: avaaFigure(n.seg.figure, d.nyt && d.nyt.versiot) },
    seuraava: n.seuraava && { ...n.seuraava, figure: avaaFigure(n.seuraava.figure) } };
};
const valittu = asu => (versio && asu.figure[versio]) || asu.figure.oletus;
// Lavalla juuri nyt: null = feikki ei ole käytössä.
const hetki = () => {
  if (!naytos || naytos.oikea || !naytos.seg || klankku) return null;
  const seg = naytos.seg, t = Math.max(0, performance.now() + ero - seg.alku);
  if (t >= seg.jana.kesto && !yhteys) return null;   // palvelin ei enää vastaa: ei jäädytetä verhoa kiinni
  // Verhon takana vaihdetaan jo seuraavan asun vaatteet, jotta ne ovat ladattuina kun verho aukeaa.
  const takana = t >= seg.jana.vaihto && naytos.seuraava;
  const asu = takana ? naytos.seuraava : seg;
  return { seg, asu, t, figure: valittu(asu), sp: asu.sp };
};

const piirra = () => {
  if (!paalla) return;
  raf = requestAnimationFrame(piirra);
  try {
    if (Number(e.activeRoomId) !== HUONE) return;
    const nytMs = performance.now();
    if (nytMs - klankkuAika > 500) { klankku = klankkuHuoneessa(); klankkuAika = nytMs; }   // 500 ms: sama väli kuin 1161.js:n kartta
    const h = hetki();
    if (klankku || (naytos && naytos.oikea)) odota = true;
    if (!h) return vaisty();
    // Väistymisen jälkeen feikki palaa vasta kun sen paikka on verhon takana: ennen ensimmäistä askelta tai verhon sulkeuduttua.
    if (odota) { const j = h.seg.jana; if (h.t >= j.ruudut.find(r => r.asento === 'mv').t && h.t < j.verho[1][0]) return vaisty(); odota = false; }
    let auki = 0;
    for (const [t, tila] of h.seg.jana.verho) if (h.t >= t) auki = tila;
    verho(auki);
    piirraHahmo(kohta(h.seg.jana, h.t), h.figure, h.sp);
  } catch (x) { if (!api.virhe) { api.virhe = String(x && x.stack || x); console.error('naytos1161:', x); } }
};

const yhdista = () => {
  if (!paalla) return;
  const oma = virta = new EventSource(OSOITTEET[osoite] + '/virta');
  oma.onmessage = ev => {
    if (oma !== virta) return;
    let d; try { d = JSON.parse(ev.data); } catch (x) { return; }
    toimi = yhteys = true;
    naytos = avaaNaytos(d);
    if (naytos) { const n = naytos.aika - performance.now(); ero = uusiNayte ? n : Math.max(ero, n); uusiNayte = false; }
  };
  oma.onerror = () => {
    if (oma !== virta) return;
    yhteys = false;
    uusiNayte = true;   // uusi yhteys (esim. palvelin käynnistyi): näytteet alusta seuraavasta viestistä
    if (!toimi) {   // ensimmäinen yhteys: toinen osoite heti, sitten uusi yritys
      oma.close(); osoite = (osoite + 1) % OSOITTEET.length;
      if (osoite) return yhdista();
    }
    if (!toimi || oma.readyState === 2) { clearTimeout(uusinta); uusinta = setTimeout(yhdista, UUSINTA_MS); }
  };
};

function pois() {
  if (!paalla) return;
  paalla = false;
  cancelAnimationFrame(raf); clearTimeout(uusinta);
  if (virta) virta.close();
  try { if (Number(e.activeRoomId) === HUONE) vaisty(); } catch (x) {}
  if (e.updateRoomObjectFloor === kaare) { if (omaOminaisuus) e.updateRoomObjectFloor = alkup; else delete e.updateRoomObjectFloor; }
  if (window.naytos1161 === api) delete window.naytos1161;
}

const api = window.naytos1161 = {
  // Lavalla oleva feikkiasu tai null (ei näytöstä, tai Klankku hoitaa sen: silloin paneeli lukee Klankun hahmon kuten ennen).
  // { id (feikin huoneolio, kuten Klankun roomIndex), asu, nimi, nro, yht, sija (finaalissa 1-5), tekija, sukupuoli, figure (näytöllä nyt), oletus (ilman versiovalintaa), versiot: {ihminen, robo} }
  asu: () => {
    const h = hetki(); if (!h) return null;
    const s = h.seg;
    return { id: ID, asu: s.asu, nimi: s.nimi, nro: s.nro, yht: s.yht, sija: s.sija, tekija: s.tekija || null,
      sukupuoli: s.sp, figure: valittu(s), oletus: s.figure.oletus, versiot: { ihminen: s.figure.ihminen, robo: s.figure.robo } };
  },
  // Katsojan versiovalinta 'ihminen' | 'robo' (vain tällä ruudulla), muistissa asusta toiseen; muu arvo palauttaa oletuksen.
  nayta: v => { versio = v === 'ihminen' || v === 'robo' ? v : null; },
  pois,
  virhe: null,
};

poista();   // edellisen kopion hahmo ei saa jäädä huoneeseen
yhdista();
raf = requestAnimationFrame(piirra);
return pois;
