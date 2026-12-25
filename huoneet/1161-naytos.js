// @peili  (mobiilipeili nitro/mobiili-peili.html)
// Huone 1161 (Robon Catwalk): näytös ilman Klankkua. Feikkihahmot kävelevät lavalla vain katsojan ruudulla (kp 22.12. 15:48 "ois kova
// jos tää huone toimis vaikka et olis tääl. Niin että feikki hahmo kävelee lavalla. Voi silti äänestää ... Ja verhon avaus voidaan
// kans feikata?"). Seuraava asu tulee lavalle, kun edellinen poistuu, ja esitys pyörii aina kun joku on huoneessa (kp 23.12. 11:11, 12:02). Palvelin (re-lab
// vps/kupla-arvio.js) lähettää kävelijöiden aikajanat ja oman kellonsa; tämä vain toistaa ne, joten kaikki näkevät saman kohdan samaan aikaan, myös myöhässä tullut. Ei paketteja hotellin palvelimelle.
// Feikit väistyvät vain, kun palvelin kertoo oikean näytöksen olevan käynnissä (Klankun pelkkä paikallaolo ei haittaa); verho palautuu
// silloin oikeaan tilaan. Vanhempi palvelin lähettää yhden kävelijän (naytos.seg), ja sekin näytetään.
// Hahmo: pelin oma RoomEngine.addRoomObjectUser tunnuksella < -10000000, jonka client itse ohittaa klikkauksissa ja infotaulussa
//   (Nitro_Render_V3 RoomObjectEventHandler.ts handleRoomObjectMouseEvent, RoomEngine.selectRoomObject, DarkUI useAvatarInfoWidget.ts).
// Valot (1161.js) seuraavat sitä kuten muitakin hahmoja. Toimii moottorissa: palauttaa siivousfunktion.
// Voittajakoroke (kp 25.12.2026 09:14 "saadaanko oikee top 3 sinne korokkeille"): Top-listan selvät sijat 1-3 seisovat korokkeella samanlaisina
// hahmoina. Epäselvän sijan paikka jää tyhjäksi (kp 09:22 "ja koroke vaa tyhjäks"). Sijat päättää palvelin, ja ne vaihtuvat heti, kun top 3 muuttuu (kp 09:43).
// Rajapinta paneelille: window.naytos1161 = { asu(tunnus), nayta(versio), pois() } (kuvaus alempana).

const HUONE = 1161;
const VERHO = 882459;              // verhokaluste; tila 1 = auki, 0 = kiinni (show.js)
const IDT = [-19161161, -19161162, -19161163, -19161164];   // oma alueensa: Discord-hahmot ovat -10000000 - sid. Poistuva, lavalla oleva ja seuraava verhon takana; yksi varalla.
const KOROKE = { 1: { x: 17, y: 12, id: -19161165 }, 2: { x: 16, y: 12, id: -19161166 }, 3: { x: 18, y: 12, id: -19161167 } };   // sija -> ruutu ja hahmon tunnus
const KOROKE_IDT = Object.values(KOROKE).map(k => k.id);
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
const hahmot = new Map();          // kävelijän avain -> { id, k (kävelijä), piirretty (mitä hahmolle on viimeksi asetettu) }
const korokkeella = new Map();     // sija -> samanlainen hahmo { id, asu, piirretty }
let verhoOma = null, verhoOikea = null;   // verhoOma = tila jonka itse asetimme (null = emme ole koskeneet)

const OLETUS = { suunta: 4, asento: 'std', tanssi: 0, ele: 0, kyltti: -1 };   // palvelin jättää nämä arvot pois ruuduista (naytos-ohjelma.js)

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

// ---- nimi (kp 23.12. 11:11 "pelaajan nimi on aina asun nimi") ----
// Client ohittaa hiiren hahmoilta, joiden tunnus on alle -10000000, mutta hahmon logiikka lähettää tapahtuman väylälle silti
// (AvatarLogic.ts mouseEvent). Tästä pyydetään pelin oma nimikupla samalla tapahtumalla, jonka oikea pelaaja aiheuttaisi. Client lukee
// nimen kutsun aikana getUserDataByIndex-funktiosta, joten hahmoa ei lisätä huoneen käyttäjälistaan. Infotaulu ei avaudu.
const naytaNimi = (nimi, tekija) => {   // sama sääntö kuin 1161-arvio.js:ssä
  const om = /^(.+), oma asu (\d+)$/.exec(nimi), t = tekija || (om && om[1]);
  if (!t || nimi.toLowerCase() === t.toLowerCase()) return nimi;
  return (om && om[1] === t ? 'Oma asu ' + om[2] : nimi) + ' (' + t + ')';
};
const vayla = e.events;
const huoneTapahtuma = (type, id) => vayla.dispatchEvent({ type, roomId: HUONE, objectId: id, category: 100 });
let nimiVuoro = 0;                 // klikkauksen nimipyyntö; kasvaa, kun katsoja valitsee jotain muuta
let hiirenAlla = null;             // { id, nimi } jonka kupla on pyydetty
// Palauttaa tosi, jos peli haki nimen eli kupla tuli näkyviin (infotaulun ollessa auki se ohittaa pyynnön).
const kerroNimi = (id, nimi) => {
  let haki = false;
  const m = e._roomSessionManager.getSession(HUONE).userDataManager, hae = m.getUserDataByIndex, oma = Object.prototype.hasOwnProperty.call(m, 'getUserDataByIndex');
  m.getUserDataByIndex = function (i) { if (i === id) haki = true; return i === id ? { roomIndex: id, webID: id, name: nimi, type: 3 } : hae.apply(this, arguments); };   // 3 = botti: ei haeta pelaajan tietoja
  try { huoneTapahtuma('REOE_MOUSE_ENTER', id); hiirenAlla = { id, nimi }; }
  finally { if (oma) m.getUserDataByIndex = hae; else delete m.getUserDataByIndex; }
  return haki;
};
const nimiPois = () => { if (!hiirenAlla) return; const { id } = hiirenAlla; hiirenAlla = null; huoneTapahtuma('REOE_MOUSE_LEAVE', id); };
const nimiOn = asu => naytaNimi(asu.nimi, asu.tekija);
const hiiri = ev => {
  if (!paalla || Number(e.activeRoomId) !== HUONE || !(IDT.includes(ev.objectId) || KOROKE_IDT.includes(ev.objectId))) return;
  const id = ev.objectId;
  if (ev.type === 'ROE_MOUSE_LEAVE') { if (hiirenAlla && hiirenAlla.id === id) nimiPois(); return; }
  const omat = () => [...hahmot.values(), ...korokkeella.values()], h = omat().find(x => x.id === id);
  if (!h || !h.asu) return;
  if (ev.type === 'ROE_MOUSE_ENTER') return kerroNimi(id, nimiOn(h.asu));
  // Lattia saisi saman klikkauksen ja katsoja lähtisi kävelemään: merkitään se käsitellyksi kuten client tekee oikean pelaajan kohdalla
  // (RoomObjectEventHandler.handleRoomObjectMouseClickEvent: ROOM = 0).
  try { if (ev.eventId) e._roomObjectEventHandler.setMouseEventId(0, 'click', ev.eventId); } catch (x) {}
  try { if (window.arvio1161 && window.arvio1161.valitse) window.arvio1161.valitse(h.asu.asu); } catch (x) {}   // klikattu asu arvioitavaksi paneeliin
  huoneTapahtuma('REOE_DESELECTED', -1);   // klikkaus: toisen hahmon infotaulu kiinni, muuten client ei näytä nimikuplaa
  // Käyttöliittymä sulkee taulun vasta seuraavilla ruudunpäivityksillä: pyydetään nimeä, kunnes peli hakee sen. Uusi valinta peruu.
  const vuoro = ++nimiVuoro;
  const yrita = () => { if (paalla && vuoro === nimiVuoro && omat().includes(h) && e.getRoomObject(HUONE, id, 100) && !kerroNimi(id, nimiOn(h.asu))) requestAnimationFrame(yrita); };
  setTimeout(yrita, 0);
};
const muuValinta = () => { nimiVuoro++; };
const HIIRI = ['ROE_MOUSE_ENTER', 'ROE_MOUSE_LEAVE', 'ROE_MOUSE_CLICK'];
if (vayla) { for (const laji of HIIRI) vayla.addEventListener(laji, hiiri); vayla.addEventListener('REOE_SELECTED', muuValinta); }

// ---- hahmo ----
const poistaHahmo = (avain, joukko = hahmot) => {
  const { id } = joukko.get(avain);
  joukko.delete(avain);
  if (hiirenAlla && hiirenAlla.id === id) nimiPois();
  if (e.getRoomObject(HUONE, id, 100)) e.removeRoomObjectUser(HUONE, id);
};
const vaisty = () => { for (const avain of [...hahmot.keys()]) poistaHahmo(avain); verhoPalauta(); };
// Aikajanan kohta hetkellä t: viimeisin ruutu, kävelyssä väli interpoloituna.
const kohta = (jana, t) => {
  let r = jana.ruudut[0];
  for (const x of jana.ruudut) { if (x.t > t) break; r = x; }
  let { x, y } = r, asento = r.asento || 'std';
  if (r.asento === 'mv') { const p = Math.max(0, Math.min(1, (t - r.t) / r.kesto)); x = r.x + (r.x2 - r.x) * p; y = r.y + (r.y2 - r.y) * p; if (p >= 1) asento = 'std'; }
  return { ...OLETUS, ...r, x, y, asento };
};
const piirraHahmo = (h, k, figure, sp, kasi) => {   // kasi = asun käsiesine (handitem-id), useimmilta asuilta puuttuu
  const V = vektori(), id = h.id; if (!V) return;
  const a = Math.floor(k.x), b = Math.floor(k.y), c = Math.ceil(k.x), d = Math.ceil(k.y), osuus = (k.x - a) + (k.y - b);   // kävely on suora, vain toinen muuttuu
  const z = korkeus(a, b) + (korkeus(c, d) - korkeus(a, b)) * osuus;
  const aste = k.suunta * 45;
  if (!e.getRoomObject(HUONE, id, 100)) {
    if (!e.addRoomObjectUser(HUONE, id, new V(k.x, k.y, z), new V(aste), aste, 1, figure)) return;
    h.piirretty = { figure: '', paikka: '', asento: 'std', tanssi: 0, ele: 0, kyltti: -1, kasi: 0 };
  }
  const vanha = h.piirretty;
  if (vanha.figure !== figure + sp) { e.updateRoomObjectUserFigure(HUONE, id, figure, sp); vanha.figure = figure + sp; }
  const paikka = [k.x, k.y, z, aste].join();
  if (vanha.paikka !== paikka) { e.updateRoomObjectUserLocation(HUONE, id, new V(k.x, k.y, z), null, false, 0, new V(aste), aste, true, false, 16); vanha.paikka = paikka; }
  if (vanha.asento !== k.asento) { e.updateRoomObjectUserPosture(HUONE, id, k.asento, ''); vanha.asento = k.asento; }
  for (const [kentta, nimi] of [['tanssi', 'figure_dance'], ['ele', 'figure_expression'], ['kyltti', 'figure_sign']])
    if (vanha[kentta] !== k[kentta]) { e.updateRoomObjectUserAction(HUONE, id, nimi, k[kentta]); vanha[kentta] = k[kentta]; }
  // Asu ilman esinettä nollaa sen, ettei edellisen asun esine jää käteen.
  if (vanha.kasi !== (kasi || 0)) { e.updateRoomObjectUserAction(HUONE, id, 'figure_carry_object', kasi || 0); vanha.kasi = kasi || 0; }
};

// Virran figure-viittaukset auki: lavalla olevien versiot ovat nyt- ja toinen-kentissä ja seuraavan figure seuraava-kentässä
// (figure lähtee virtaan vain kerran).
const avaaFigure = (figure, versiot) => {
  const ihminen = (versiot || figure).ihminen, robo = (versiot || figure).robo || ihminen;
  const o = figure.oletus || 'ihminen';
  return { ihminen, robo, oletus: o === 'ihminen' ? ihminen : o === 'robo' ? robo : o };
};
const avaaNaytos = d => {
  const n = d.naytos;
  if (!n || n.oikea || !n.seg) return n || null;
  const seuraava = n.seuraava && { ...n.seuraava, figure: avaaFigure(n.seuraava.figure) };
  if (!n.kavelijat) {   // vanhempi palvelin: yksi hahmo, joka vaihtaa asua verhon takana
    return { ...n, seuraava, takana: 0, kavelijat: [{ ...n.seg, avain: 'yksi', vaihtuu: seuraava, figure: avaaFigure(n.seg.figure, d.nyt && d.nyt.versiot) }] };
  }
  const lavalla = [d.nyt, d.toinen && d.toinen.nyt].filter(Boolean);
  return { ...n, seuraava, kavelijat: n.kavelijat.map(k => ({ ...k, avain: k.alku + '|' + k.asu,
    figure: k.figure ? avaaFigure(k.figure, k.figure.ihminen ? null : (lavalla.find(x => x.asu === k.asu) || {}).versiot) : seuraava.figure })) };
};
const valittu = asu => (versio && asu.figure[versio]) || asu.figure.oletus;
// Huoneessa juuri nyt olevat kävelijät: [{ k, t, asu }]. Tyhjä = feikit eivät ole käytössä.
const nytPaikalla = () => {
  if (!naytos || naytos.oikea || !naytos.kavelijat) return [];
  const kello = performance.now() + ero, ulos = [];
  for (const k of naytos.kavelijat) {
    let t = kello - k.alku;
    if (k.avain === 'yksi') { t = Math.max(0, t); if (t >= k.jana.kesto && !yhteys) continue; }   // palvelin ei enää vastaa: ei jäädytetä verhoa kiinni
    else if (t < -naytos.takana || t >= k.jana.kesto) continue;
    // Vanhan palvelimen ainoa hahmo pukee seuraavan asun verhon takana, jotta vaatteet ovat ladattuina kun verho aukeaa.
    ulos.push({ k, t, asu: k.vaihtuu && t >= k.jana.vaihto ? k.vaihtuu : k });
  }
  return ulos;
};

// ---- voittajakoroke ----
let korokeAsut = [], korokeAvain = null, korokeHaku = null;   // korokeAvain = palvelimen avain, jonka asut ovat korokeAsut; korokeHaku = sama kesken olevalle haulle
// Virran viesti kertoo avaimen, ja asut haetaan vain sen vaihtuessa. Epäonnistunut haku yritetään uudestaan seuraavasta viestistä; siihen asti entiset jäävät.
const haeKoroke = d => {
  const avain = d.korokeAvain;
  if (!avain) { korokeAsut = []; korokeAvain = null; return; }   // vanha palvelin
  if (avain === korokeAvain) { korokeHaku = null; return; }   // sijat ehtivät palata: kesken oleva haku on vanha
  if (avain === korokeHaku) return;
  korokeHaku = avain;
  fetch(OSOITTEET[osoite] + '/koroke').then(r => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status)))).then(l => {
    if (!paalla || korokeHaku !== avain) return;
    korokeAsut = l.filter(a => a.figure && a.sp).map(a => ({ ...a, figure: avaaFigure(a.figure) })); korokeAvain = avain;
  }).catch(x => { console.warn('naytos1161 koroke: ' + (x && x.message)); }).finally(() => { if (korokeHaku === avain) korokeHaku = null; });
};
// MILLOIN KOROKKEEN HAHMOT NÄKYVÄT: koko ajan (kp 25.12.2026 09:43 "koko ajan"), myös finaalissa: lavan mallit eivät kävele korokkeen ruuduissa.
const korokeNakyy = () => true;
// Vaatteet ladataan ennen kuin hahmo tehdään tai vaihtaa asua: keskeneräisenä peli piirtäisi kasvottoman varahahmon. Peli kutsuu resetFigure-funktiota,
// kun lataus on valmis (client AvatarAssetDownloadManager.ts), ja silloin kokeillaan uudestaan.
const vaatteet = new Map();        // figure + sukupuoli -> true (valmis) tai false (latautuu)
const vaatteetValmiina = (figure, sp) => {
  const avain = figure + '/' + sp;
  if (vaatteet.has(avain)) return vaatteet.get(avain);
  const o = (e.getRoomObjects(HUONE, 100) || []).find(q => q && q.visualization && q.visualization._data && q.visualization._data.createAvatarImage);
  const kuva = o && o.visualization._data.createAvatarImage(figure, 64, sp, { disposed: false, dispose() {}, resetFigure() { vaatteet.delete(avain); } });
  if (!kuva) return false;
  const valmis = !(kuva.isPlaceholder && kuva.isPlaceholder());
  kuva.dispose(); vaatteet.set(avain, valmis);
  return valmis;
};
// Ruudussa seisova tai sen läpi kävelevä pelaaja saa paikan: oma hahmo väistyy eikä piirry hänen päälleen.
const varattu = ({ x, y }) => (e.getRoomObjects(HUONE, 100) || []).some(o => { const L = o && !KOROKE_IDT.includes(o.id) && o.getLocation(); return !!L && Math.round(L.x) === x && Math.round(L.y) === y; });
const piirraKoroke = () => {
  const nakyy = korokeNakyy();
  for (const [avain, paikka] of Object.entries(KOROKE)) {
    const sija = Number(avain), asu = korokeAsut.find(a => a.sija === sija); let h = korokkeella.get(sija);
    if (!nakyy || !asu || varattu(paikka)) { if (h) poistaHahmo(sija, korokkeella); continue; }
    const figure = valittu(asu);
    if (vaatteetValmiina(figure, asu.sp)) {
      if (!h) korokkeella.set(sija, h = { id: paikka.id, piirretty: null });
      h.asu = asu; h.figure = figure;
      if (hiirenAlla && hiirenAlla.id === h.id && hiirenAlla.nimi !== nimiOn(asu)) nimiPois();
    } else if (h && h.asu.asu !== asu.asu) { poistaHahmo(sija, korokkeella); continue; }   // väärä asu ei jää sijalle latauksen ajaksi
    if (h) piirraHahmo(h, { ...OLETUS, x: paikka.x, y: paikka.y }, h.figure, h.asu.sp, h.asu.kasi);
  }
};

const virhe = x => { if (!api.virhe) { api.virhe = String(x && x.stack || x); console.error('naytos1161:', x); } };
const piirra = () => {
  if (!paalla) return;
  raf = requestAnimationFrame(piirra);
  try {
    if (Number(e.activeRoomId) !== HUONE) return;
    try { piirraKoroke(); } catch (x) { virhe(x); }   // korokkeen virhe ei saa viedä mallia lavalta
    const paikalla = nytPaikalla();
    if (!paikalla.length) return vaisty();
    for (const avain of [...hahmot.keys()]) if (!paikalla.some(p => p.k.avain === avain)) poistaHahmo(avain);
    let auki = 0;
    for (const { k, t } of paikalla) { let a = 0; for (const [hetki, tila] of k.jana.verho) if (t >= hetki) a = tila; auki = auki || a; }
    verho(auki);
    for (const { k, t, asu } of paikalla) {
      let h = hahmot.get(k.avain);
      if (!h) { const varatut = new Set([...hahmot.values()].map(x => x.id)); h = { id: IDT.find(i => !varatut.has(i)), piirretty: null }; hahmot.set(k.avain, h); }
      h.asu = asu;
      if (hiirenAlla && hiirenAlla.id === h.id && hiirenAlla.nimi !== nimiOn(asu)) nimiPois();   // asu vaihtui hiiren alla
      piirraHahmo(h, kohta(k.jana, t), valittu(asu), asu.sp, asu.kasi);
    }
  } catch (x) { virhe(x); }
};

const yhdista = () => {
  if (!paalla) return;
  const oma = virta = new EventSource(OSOITTEET[osoite] + '/virta');
  oma.onmessage = ev => {
    if (oma !== virta) return;
    let d; try { d = JSON.parse(ev.data); } catch (x) { return; }
    toimi = yhteys = true; api.viesti = d;
    naytos = avaaNaytos(d);
    if (naytos) { const n = naytos.aika - performance.now(); ero = uusiNayte ? n : Math.max(ero, n); uusiNayte = false; }
    haeKoroke(d);
    for (const f of api.viestit) f(d);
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
  if (vayla) { for (const laji of HIIRI) vayla.removeEventListener(laji, hiiri); vayla.removeEventListener('REOE_SELECTED', muuValinta); }
  try { for (const sija of [...korokkeella.keys()]) poistaHahmo(sija, korokkeella); } catch (x) {}
  try { if (Number(e.activeRoomId) === HUONE) vaisty(); } catch (x) {}
  if (e.updateRoomObjectFloor === kaare) { if (omaOminaisuus) e.updateRoomObjectFloor = alkup; else delete e.updateRoomObjectFloor; }
  if (window.naytos1161 === api) delete window.naytos1161;
}

const api = window.naytos1161 = {
  // Feikkiasu tai null (ei näytöstä, tai Klankku hoitaa sen: silloin paneeli lukee Klankun hahmon kuten ennen). tunnus = asun julkinen
  // tunnus (nyt.asu); ilman sitä viimeksi lavalle lähtenyt.
  // { id (feikin huoneolio, kuten Klankun roomIndex; null = hahmo ei ole vielä huoneessa), asu, nimi, otsikko (nimi ja tekijä kuten nimikuplassa), nro, yht, sija (finaalissa 1-10), tekija, sukupuoli,
  //   figure (näytöllä nyt), oletus (ilman versiovalintaa), versiot: {ihminen, robo}, jana ja sen alku (palvelimen kello), t (ms lähdöstä) }
  asu: tunnus => {
    const paikalla = nytPaikalla(); if (!paikalla.length) return null;
    const lahteneet = paikalla.filter(p => p.t >= 0), viimeisin = lahteneet[lahteneet.length - 1];
    const s = tunnus ? naytos.kavelijat.find(k => k.asu === tunnus) : viimeisin && viimeisin.k;
    if (!s) return null;
    const h = hahmot.get(s.avain);
    return { id: h ? h.id : null, asu: s.asu, nimi: s.nimi, otsikko: nimiOn(s), nro: s.nro, yht: s.yht, sija: s.sija, tekija: s.tekija || null,
      sukupuoli: s.sp, figure: valittu(s), oletus: s.figure.oletus, versiot: { ihminen: s.figure.ihminen, robo: s.figure.robo },
      alku: s.alku, t: performance.now() + ero - s.alku, jana: s.jana };
  },
  // Lavalla nyt näkyvien asujen tunnukset: lähtöhetkestä siihen, kun hahmo on verhon takana.
  lavalla: () => nytPaikalla().filter(p => p.t >= 0 && (!p.k.jana.verho[3] || p.t < p.k.jana.verho[3][0])).map(p => p.k.asu),
  // Katsojan versiovalinta 'ihminen' | 'robo' (vain tällä ruudulla), muistissa asusta toiseen; muu arvo palauttaa oletuksen.
  nayta: v => { versio = v === 'ihminen' || v === 'robo' ? v : null; },
  // Seuraavaksi lavalle lähtevä { otsikko, figure, sukupuoli } tai null
  seuraava: () => { const s = naytos && !naytos.oikea && naytos.seuraava; return s ? { otsikko: nimiOn(s), figure: valittu(s), sukupuoli: s.sp } : null; },
  // Top-listan sijat 1-3 korokkeelle ja valkokankaalle (sääntö: re-lab vps/kupla-arvio.js sijat()). null = vanha palvelin tai ei vielä viestiä, muuten aina
  // kolme riviä { sija, asu: { asu, nimi, tekija?, ka, n } | null, selitys }. asu null = sija ei ole selvä, ja selitys on valmis teksti.
  sijat: () => (api.viesti && api.viesti.sijat) || null,
  // Virran viimeisin viesti ja kuuntelijat f(viesti), jotta valkokangas (1161-tv.js) ei avaa omaa yhteyttä. kello = palvelimen aika nyt,
  // kohta(jana, t) = hahmon paikka ja suunta aikajanalla
  viesti: null, viestit: new Set(), osoite: () => OSOITTEET[osoite], kello: () => performance.now() + ero, kohta,
  pois,
  virhe: null,
};

for (const id of [...IDT, ...KOROKE_IDT]) if (e.getRoomObject(HUONE, id, 100)) e.removeRoomObjectUser(HUONE, id);   // edellisen kopion hahmot eivät saa jäädä huoneeseen
yhdista();
raf = requestAnimationFrame(piirra);
return pois;
