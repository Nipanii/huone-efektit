// @peili  (huonechat-sivun huonekuva: katto piirtyy sielläkin; omaa hahmoa ei ole, joten mitään ei piiloteta)
// Huone 1167: rakennusten katot skriptillä (kp 23.12.2026). Hahmo kävelee aina ruudun ylimmän palikan päällä, joten umpinaisen katon
//   alle ei pääse. Oikeat kattopalikat poistetaan huoneesta ja samat palikat piirretään tässä jokaisen omaan näkymään: palvelin ei
//   tiedä niistä, joten sisälle pääsee. Skriptin palikat ovat vain clientissä (negatiivinen id, furniture_client_only): klikkaus
//   menee läpi, eivätkä ne ole kävelykartassa tai louhittavissa. Pelin karttaan ne lisää 1167-ydin.js (katot1167.kartta), jotta hirviöt, valo ja
//   nuolet toimivat kuin katto olisi oikea. Rakennuksen suorakaide ja lattia ovat myös 1167-ydin.js:n PAIKAT.talot-listassa: muuta molemmat.
// Palikka näytetään vain, jos samassa kohdassa ei ole oikeaa samanlaista palikkaa (oikean poistuessa se vaihtuu samassa ruudussa).
// Kun OMA hahmo on sisällä tai ovella, katto ja kameran puoleiset seinät katoavat omasta näkymästä. 3D:ssä kamera kiertää, joten seinät
//   valitaan sen suunnasta (valinta3d), ja katto katoaa myös silloin, kun vain kamera on talossa. Eyesissa katto ja seinät näkyvät.
// Piilotus: renderer.removeObject (RoomRenderer.ts), palautus addObject; olio jää huoneeseen. 1167-kevennys.js, 1167-taivas.js ja
//   1167-3d-nakyma.js kysyvät window.katot1167:ltä. Konsoli: katot1167.tila(), katot1167.koe(true) (näyttää skriptin palikat oikeiden tilalla),
//   katot1167.koeSisalla('lumimokki') (näkymä kuin olisi sisällä).

const HUONE = 1167;
const VILLA = 5643, LASI = 5612, LANKKU = 425627724, KIVI = 5657, PUNAVILLA = 5648, MARMORI = 5594, HIEKKAPUU = 5609;

// Lumimökki: harja x 36 (z 15), lappeet x 32+n ja 40-n korkeudella 11+n, päädystä päätyyn y 49..56.
const lumimokki = () => {
  const p = new Map(), lisaa = (x, y, z, typeId, suunta = 0) => p.set(x + ',' + y + ',' + z, { x, y, z, typeId, suunta });
  for (let n = 0; n <= 4; n++) for (const x of [32 + n, 40 - n]) for (let y = 49; y <= 56; y++) lisaa(x, y, 11 + n, VILLA);
  for (const [z, typeId, suunta] of [[10, LANKKU, 90], [11, LANKKU, 90], [12, LASI, 0], [13, LANKKU, 90], [14, LANKKU, 90]]) lisaa(36, 55, z, typeId, suunta);   // oven yläpuoli
  for (let z = 13; z <= 16; z++) lisaa(38, 51, z, KIVI);   // piippu (z 13 korvaa lappeen palikan)
  return [...p.values()];
};
// palikoiden keräys: p(x, y, z, typeId, suunta, jaa); jaa = takapääty, joka pysyy näkyvissä myös sisältä
const keraa = tee => {
  const p = new Map();
  tee((x, y, z, typeId, suunta = 0, jaa = false) => p.set(x + ',' + y + ',' + z, Object.assign({ x, y, z, typeId, suunta }, jaa ? { jaa } : {})));
  return [...p.values()];
};
// Kylätalo (punakatto): täsmälleen huoneen nykyinen katto (harja y 23, z 14) ja oven yläpuoli (57,25,11).
const kylatalo = () => keraa(p => {
  for (const [y, z] of [[20, 11], [21, 12], [22, 13], [23, 14], [24, 13], [25, 12], [26, 11]]) for (let x = 53; x <= 60; x++) p(x, y, z, PUNAVILLA);
  p(57, 25, 11, MARMORI);
});
// Sauna: harjakatto takapalkin (y 18, z 12, oikea) ja etuseinän väliin; päädyt puuta.
const sauna = () => keraa(p => {
  for (const [y, z] of [[19, 13], [20, 14], [21, 14], [22, 13], [23, 12]]) for (let x = y === 23 ? 8 : 7; x <= 14; x++) p(x, y, z, HIEKKAPUU);
  for (const y of [19, 20, 21, 22]) p(14, y, 12, LANKKU, 90);
  for (const y of [20, 21]) { p(14, y, 13, LANKKU, 90); p(7, y, 13, LANKKU, 90, true); }
});
// Keskimökki: harjakatto takapalkin (y 19, z 13, oikea) ja etuseinän väliin; päädyt puuta.
const mokki = () => keraa(p => {
  for (const [y, z] of [[20, 14], [21, 15], [22, 14], [23, 13]]) for (let x = y === 23 ? 34 : 33; x <= 39; x++) p(x, y, z, HIEKKAPUU);
  for (const y of [20, 21, 22]) p(39, y, 13, LANKKU, 90);
  p(39, 21, 14, LANKKU, 90); p(33, 21, 14, LANKKU, 90, true);
});
// Rakennukset ovat dataa: palikat (skripti piirtää), sisa (ruudut [x0, y0, x1, y1] ja hahmon korkeus [alin, ylin]) sekä seinat,
//   jotka katoavat katon mukana (alueet [x0, y0, x1, y1], korkeudesta zAlin ylöspäin).
const RAKENNUKSET = [
  { nimi: 'lumimokki', palikat: lumimokki(), sisa: { ruudut: [[34, 51, 38, 54], [36, 55, 36, 55]], z: [7.5, 10] }, seinat: { alueet: [[39, 50, 39, 55], [33, 55, 39, 55]], zAlin: 9 } },
  { nimi: 'kylatalo', palikat: kylatalo(), sisa: { ruudut: [[55, 22, 58, 24], [57, 25, 57, 25]], z: [7.5, 10] }, seinat: { alueet: [[59, 21, 59, 25], [54, 25, 59, 25]], zAlin: 9 } },
  { nimi: 'sauna', palikat: sauna(), sisa: { ruudut: [[8, 19, 13, 22], [14, 21, 14, 21]], z: [8.5, 11] }, seinat: { alueet: [[14, 18, 14, 23], [7, 23, 14, 23]], zAlin: 10 } },
  { nimi: 'mokki', palikat: mokki(), sisa: { ruudut: [[34, 20, 38, 22], [36, 23, 36, 23]], z: [8.5, 11] }, seinat: { alueet: [[39, 19, 39, 23], [33, 23, 39, 23]], zAlin: 10 } },
];

const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
// peilisivulla skriptin huonenumero on se, jota huonekuva näyttää
if (!e || huone !== HUONE) return () => {};
if (window.katot1167) window.katot1167.pois();

const avain = (x, y, z) => x + ',' + y + ',' + z;
const kohdat = new Map();   // "x,y,z" -> { typeId, r: rakennus } kaikki skriptin palikat
let seuraavaId = -1167000;
const omat = [];            // { id, x, y, z, typeId, suunta, k, r, olio, merkitty }
for (const r of RAKENNUKSET) for (const q of r.palikat) { const m = Object.assign({ id: seuraavaId--, k: avain(q.x, q.y, q.z), r, olio: null, yritys: null }, q); omat.push(m); kohdat.set(m.k, m); }

let suljettu = false, raf = 0, sisalla = null, koe = false, koeSisalla = null, versio = 0;
const piilossa = new Map();   // olio -> id (poistettu renderöijältä)
const haluttu = new Set();    // oliot, joiden kuuluu olla piilossa juuri nyt
const nahty = { olio: [], laskuri: [], n: -1, sisalla: undefined, koe: false };
const tilasto = { luotu: 0, piilossa: 0, laskentoja: 0 };

const data = { flags: 0, uniqueNumber: 0, uniqueSeries: 0, rarityLevel: -1, state: 0,
  writeRoomObjectModel(m) { m.setValue('furniture_data_format', 0); m.setValue('furniture_data', '0'); },
  initializeFromRoomObjectModel() {}, parseWrapper() {}, getLegacyString() { return '0'; }, compare() { return false; }, setString() {}, getValue() { return ''; } };
const dv = (o, k) => { const d = o && Object.getOwnPropertyDescriptor(o, k); return d && !d.get ? d.value : undefined; };
const renderoija = () => { const i = e.getRoomInstance && e.getRoomInstance(HUONE); const r = i && i.renderer; return r && r.removeObject && r.addObject && r.objects ? r : null; };
const olio = id => e.getRoomObject(HUONE, id, 10);

// ---- 3D (1167-3d-nakyma.js): mitä jätetään pois, kun kamera kiertää ----
const SEINAA = new Set([LANKKU, LASI, MARMORI]);   // skriptin palikat, jotka ovat seinää (päädyt, oven yläpuoli); muut ovat kattoa
const ruudussa = (r, x, y) => r.sisa.ruudut.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
// Onko ruutu seinässä, jonka ulkopuolella kamera on? Seinät kiertävät sisätilaa (ensimmäinen ruutualue) ruudun levyisinä; nurkka kuuluu molempiin.
const kameranSeina = (v, x, y) => {
  const [x0, y0, x1, y1] = v.r.sisa.ruudut[0];
  if (x < x0 - 1 || x > x1 + 1 || y < y0 - 1 || y > y1 + 1) return false;
  return (v.dx > 0 && x === x1 + 1) || (v.dx < 0 && x === x0 - 1) || (v.dy > 0 && y === y1 + 1) || (v.dy < 0 && y === y0 - 1);
};
// kulma = suunta hahmosta kameraan (x = cos, y = sin), k* = kameran paikka huoneen koordinaatteina. null = mitään ei jätetä pois.
const valinta3d = (kulma, kx, ky, kz) => {
  const suunta = a => (Math.abs(a) < 1e-9 ? 0 : Math.sign(a));   // 1e-9: cos(90°) ei ole liukulukuna tasan 0
  if (sisalla) { const dx = suunta(Math.cos(kulma)), dy = suunta(Math.sin(kulma)); return { r: sisalla, sisalla: true, dx, dy, avain: sisalla.nimi + dx + ',' + dy }; }
  const x = Math.floor(kx), y = Math.floor(ky), z = Math.floor(kz);
  const r = RAKENNUKSET.find(q => kz >= q.sisa.z[0] && ruudussa(q, x, y) && q.palikat.some(p => p.x === x && p.y === y && p.z >= z));   // katon alla
  return r ? { r, sisalla: false, dx: 0, dy: 0, avain: r.nimi } : null;
};
const poissa3d = (v, m) => v.r === m.r && (!SEINAA.has(m.typeId) || (v.sisalla && kameranSeina(v, m.x, m.y)));   // m = skriptin palikka

// Oma hahmo (1167-ydin.js pelaajat): rakennus, jonka sisällä tai ovella se on, tai null.
const omaRakennus = () => {
  const s = dv(e, '_sessionDataManager'), oma = Number((s && (dv(s, '_userId') || s.userId)) || 0); if (!oma) return null;
  const sm = dv(e, '_roomSessionManager'), is = sm && sm.getSession && sm.getSession(HUONE), ud = is && is.userDataManager; if (!ud || !ud.getUserDataByIndex) return null;
  for (const o of e.getRoomObjects(HUONE, 100) || []) {
    if (!o || o.id < 0) continue;
    const u = ud.getUserDataByIndex(o.id); if (!u || Number(u.webID) !== oma) continue;
    const L = o.getLocation(); if (!L) return null;
    const x = Math.round(L.x), y = Math.round(L.y), z = Number(L.z) || 0;
    return RAKENNUKSET.find(r => z >= r.sisa.z[0] && z <= r.sisa.z[1] && ruudussa(r, x, y)) || null;
  }
  return null;
};

// Puuttuvat palikat huoneeseen. Lisäys on jonossa, kunnes moottori on ladannut tyypin; uusi yritys vain, kun huoneen renderöijä vaihtuu
//   tai jo näkynyt olio on kadonnut.
const luo = R => {
  let V = null, uusia = false;
  for (const m of omat) {
    const o = olio(m.id);
    if (!o) {
      if (m.yritys === R && !m.olio) continue;
      if (!V) { const a = (e.getRoomObjects(HUONE, 10) || [])[0] || (e.getRoomObjects(HUONE, 100) || [])[0]; const L = a && a.getLocation && a.getLocation(); if (!L) return; V = L.constructor; }
      m.olio = null; m.yritys = R;
      e.addFurnitureFloor(HUONE, m.id, m.typeId, new V(m.x, m.y, m.z), new V(m.suunta), 0, data, NaN, -1, 0, -1, '', false, false);
      continue;
    }
    if (o === m.olio || !o.model) continue;
    m.olio = o; uusia = true; tilasto.luotu++;
    o.model.setValue('furniture_client_only', 1);   // RoomSpriteCanvas: ei osumia; TileObjectMap: ei ruutukartassa
    o.model.setValue('mc1167_katto', 1);            // 1167-taivas.js valaisee kuin oikean palikan, 1167-3d-nakyma.js piirtää
    for (const s of (o.visualization && o.visualization.sprites) || []) if (s) { s.clickHandling = false; s.skipMouseHandling = true; }
  }
  if (uusia && e.refreshTileObjectMap) e.refreshTileObjectMap(HUONE, '1167-katot');
};

const nayta = (R, o, id) => { piilossa.delete(o); if (olio(id) === o) R.addObject(o); };
const laske = lista => {
  const oikeat = new Map();   // "x,y,z" -> huoneen omat oliot skriptin palikoiden ja piilotettavien seinien kohdilla
  const seinat = [];
  for (const o of lista) {
    if (!o || o.id < 0) continue;
    const L = o.getLocation(); if (!L) continue;
    const x = Math.round(L.x), y = Math.round(L.y), z = Math.floor(L.z + 0.01), k = avain(x, y, z);
    if (kohdat.has(k)) { let a = oikeat.get(k); if (!a) oikeat.set(k, a = []); a.push(o); }
    else if (sisalla && z >= sisalla.seinat.zAlin && sisalla.seinat.alueet.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1)) seinat.push(o);
  }
  haluttu.clear();
  for (const o of seinat) haluttu.add(o);
  for (const m of omat) {
    const samat = (oikeat.get(m.k) || []).filter(o => Number(o.model && o.model.getValue('furniture_type_id')) === m.typeId);
    const piiloon = sisalla === m.r && !m.jaa;
    if (m.olio) {
      if (samat.length && !koe) { haluttu.add(m.olio); m.varjo = true; } else { m.varjo = false; if (piiloon) haluttu.add(m.olio); }
    }
    // kokeessa oikea väistyy vasta, kun skriptin palikka on valmis
    if (piiloon || (koe && m.olio)) for (const o of oikeat.get(m.k) || []) haluttu.add(o);
  }
};

const tarkista = () => {
  if (suljettu) return;
  const R = renderoija(); if (!R) return;
  luo(R);
  const lista = e.getRoomObjects(HUONE, 10) || [], nyt = koeSisalla || omaRakennus();
  let muuttui = lista.length !== nahty.n || nyt !== nahty.sisalla || koe !== nahty.koe;
  for (let i = 0; !muuttui && i < lista.length; i++) muuttui = nahty.olio[i] !== lista[i] || nahty.laskuri[i] !== lista[i].updateCounter;
  if (muuttui) {
    nahty.n = lista.length; nahty.sisalla = sisalla = nyt; nahty.koe = koe;
    nahty.olio.length = nahty.laskuri.length = lista.length;
    for (let i = 0; i < lista.length; i++) { nahty.olio[i] = lista[i]; nahty.laskuri[i] = lista[i].updateCounter; }
    laske(lista); versio++; tilasto.laskentoja++;
    for (const [o, id] of [...piilossa]) if (!haluttu.has(o)) nayta(R, o, id);
    // näytettävät skriptin palikat takaisin (uusi olio on jo renderöijällä)
    for (const m of omat) if (m.olio && !haluttu.has(m.olio) && !R.objects.has(m.olio.instanceId)) R.addObject(m.olio);
  }
  // kirjataan myös jo poistettu (kevennys): näytettäessä tämä palauttaa sen ja kevennys päättää peittymisen uudestaan
  for (const o of haluttu) { if (R.objects.has(o.instanceId)) R.removeObject(o); piilossa.set(o, o.id); }
  tilasto.piilossa = piilossa.size;
};

// renderer.update ajetaan logiikkapäivitysten jälkeen juuri ennen piirtoa (sama kääre kuin 1167-kevennys.js)
let kaaritty = null, alkup = null, oliOma = false, koukku = null;
const irrota = () => { if (kaaritty && kaaritty.update === koukku) { if (oliOma) kaaritty.update = alkup; else delete kaaritty.update; } kaaritty = null; };
const kaari = () => {
  const R = renderoija(); if (!R || R === kaaritty) return;
  irrota(); piilossa.clear(); haluttu.clear(); nahty.n = -1;
  const a = R.update; kaaritty = R; alkup = a; oliOma = Object.prototype.hasOwnProperty.call(R, 'update');
  koukku = function (...args) { try { tarkista(); } catch (x) { console.error('katot1167', x); pois(); } return a.apply(this, args); };
  R.update = koukku;
};
const ruudunvaihto = () => { if (suljettu) return; raf = requestAnimationFrame(ruudunvaihto); kaari(); };

function pois() {
  if (suljettu) return;
  suljettu = true; cancelAnimationFrame(raf); irrota();
  const R = renderoija();
  // omat (negatiivinen id) poistetaan kokonaan, huoneen oliot palautetaan näkyviin
  if (R) for (const [o, id] of [...piilossa]) if (id >= 0) nayta(R, o, id);
  piilossa.clear(); haluttu.clear();
  for (const m of omat) { try { e.removeRoomObjectFloor(HUONE, m.id); } catch (x) { console.warn('katot1167', x); } m.olio = null; }
  versio++;
  if (window.katot1167 === api) delete window.katot1167;
}
const api = window.katot1167 = {
  pois,
  // 1167-ydin.js: katon palikat pelin karttaan (hirviöt, valo, nuolet ja nukkuminen kuin katto olisi paikallaan)
  kartta: omat.map(m => ({ x: m.x, y: m.y, z: m.z, lasi: m.typeId === LASI })),
  rakennukset: RAKENNUKSET,
  versio: () => versio,
  piilossa: o => haluttu.has(o),   // 1167-kevennys.js: ei palauta eikä laske peittäjäksi
  // 1167-3d-nakyma.js: jätetäänkö olio pois 3D:stä. silmat = Eyes-tila, jossa katto ja seinät näkyvät. v = valinta3d(...);
  //   ilman sitä (jo avoinna oleva vanhempi näkymä) seinät valitaan tavallisen näkymän suunnasta.
  valinta3d,
  pois3d: (o, silmat, v = sisalla && { r: sisalla, sisalla: true, dx: 1, dy: 1 }) => {
    if (o.id < 0) { const m = omat.find(q => q.olio === o); return !!m && (!!m.varjo || (!silmat && !!v && poissa3d(v, m))); }
    if (!koe && (silmat || !v)) return false;
    const L = o.getLocation(); if (!L) return false;
    const x = Math.round(L.x), y = Math.round(L.y), z = Math.floor(L.z + 0.01), m = kohdat.get(avain(x, y, z));
    if (m) return (koe && !!m.olio) || (!silmat && !!v && poissa3d(v, m));
    return !silmat && !!v && v.sisalla && z >= v.r.seinat.zAlin && kameranSeina(v, x, y);
  },
  // Katto, joka on pois vain siksi, että kamera on talossa, on kameralle yhä kiinteä: muuten kamera nousisi katon läpi, katto palaisi
  //   ja kamera putoaisi takaisin sisään joka kehyksessä.
  kiintea3d: (v, x, y, z) => { if (v.sisalla) return false; const m = kohdat.get(avain(x, y, z)); return !!m && poissa3d(v, m); },
  koe: v => { koe = !!v; return koe; },
  // näkymä kuin oma hahmo olisi rakennuksessa nimi (null = oikea hahmo ratkaisee)
  koeSisalla: nimi => { koeSisalla = RAKENNUKSET.find(r => r.nimi === nimi) || null; return !!koeSisalla; },
  tila: () => Object.assign({ sisalla: sisalla && sisalla.nimi, koe, palikoita: omat.length, valmiina: omat.filter(m => m.olio).length, varjossa: omat.filter(m => m.varjo).length }, tilasto),
};
ruudunvaihto();
return pois;
