// Huone 1167 (robon Minecraft-huone), peli v5: clientin keskus window.mc5. Omistaja: työ 1. Suunnitelma: re-lab tmp/minecraft/v5-suunnitelma.md (3.3, 3.5).
// kp 22.12.2026: 06:36 "Vps saa tarvittaessa käyttää serverinä" · 07:43 "Mitö enemmän saatte toiminnallisuutta sen parempi" · "Ja se multi-player".
// Tämä tiedosto: yhteys palvelimeen (WebSocket) tai yksin-tila (sama simulaatio 1167-sim*.js selaimessa), tilan peili, kello ja vaihe,
//   window.mc1167-yhteensopivuus (1167-taivas.js lukee phase()), oman avatarin sijainti palvelimelle, kartan rakennus ja lähetys,
//   klikkausten jako (v4 1167.js klikki), kalusteiden luku luokkanimellä/typeId:llä, ilmoitukset ja UI-juuri.
// Ei chattia, ei komentoja, ei kävelyä eikä kalustepaketteja pelaajan nimissä. Pelin säännöt ovat simulaatiossa, eivät täällä.
// Konsolissa: mc5.loki · mc5.tila() · mc5.oma() · mc5.yhteys() · mc5.vaihe() · mc1167.force('night' | null) (vain oma näkymä)

const HUONE = 1167;
const ASETUS = {
  // re-lab vps/kupla-peli5.js (Caddy /mc5/* -> 127.0.0.1:8794). Sama palvelin kahdella nimellä: jotkut DNS-estolistat estävät ||sslip.io^
  //   (yksi pelaaja 22.12.), silloin kokeillaan toista (sama kuin 1161-arvio.js OSOITTEET).
  palvelimet: ['wss://49-12-45-218.sslip.io/mc5/1167/ws', 'wss://static.218.45.12.49.clients.your-server.de/mc5/1167/ws'],
  uudelleenMs: 4000,     // yhteyden uusintaväli = v4 1167.js pollMs (424.js POLLI)
  kehysMs: 250,          // oman sijainnin luku ja 'kehys'-tapahtuma = v4 1167.js tikki-väli
  kalusteMuistiMs: 1000, // v4 1167.js kalusteet(): luku kerran sekunnissa
  viereen: 1,            // v4 1167.js: peliesineitä käytetään viereisestä ruudusta
  // kartta: samat säännöt kuin 1167-taivas.js VALO (luetaan taivas1167.asetus.valo:sta jos ladattu, muuten nämä kopiot)
  kiintea: /^(bc_(?!block_water|block_glass)|woodblock|lodge_dark_floor)/, vesi: /^bc_block_water/, pilvi: /wool/,
};
// ---- PAIKAT: ainoa kohta, jossa on koordinaatteja tai kalustetunnuksia (robo 22.12. 07:42, huone valmis). Muu luetaan huoneesta.
const PAIKAT = Object.assign({
  miekkaArkut: [903492, 903499],       // nest_dragon @34,5 ja oven lähin @34,24: molemmat liittävät (robon pelitesti 22.12.)
  uuninSuu: { x: 17, y: 26 },          // bc_lavarock
  jarvi: { x: 20, y: 55 },
  ovi: { x: 3, y: 29 },
  // Pelialueen siemenet (kartan paikat.ovi, 1167-sim-maailma.js pelialue): maastopisteitä, koska ovi 3,29 on elävänä z 6 ja kopiossa
  //   z 0 (ontto kerros maaston alla). Orkku 22.12. (työ 2): oven vieressä maa (4,29)-(4,31) z 7; toinen siemen mökin edessä.
  pelialue: [{ x: 4, y: 30, z: 7 }, { x: 34, y: 25, z: 7 }],
  // Varjokatot (orkku 22.12., työn 2 löytö): maanalaisen luolan, sinne vievän käytävän ja portaiden päällä on maanpinnan tasossa
  //   katto, joka pysäyttää taivaan valon mutta ei liikettä (kartan aine 3). Luola on pimeä myös päivällä kuten Minecraftissa.
  //   1167-taivas.js lukee samat alueet tästä (taivas1167.asetus.katot), jos mc5.paikat on olemassa.
  //   Käytävän x-väli (62-63) on oletettu portaiden x:stä: robon tarkistettava (spec: "portaat 62-63,31-35, käytävä y 36-44").
  maanpinta: 7,
  // Talot [x0, y0, x1, y1, lattiataso]: ulkoseinät kartan palikoista (huonekopio 22.12.). Pelin säännöissä talon seinäpalikka on
  //   täyskorkuinen ja sisälle ei synny vihollisia (kp 22.12. "zombi tuli talon läpi"); ovi = kohta, jossa lattiatasolla ei ole palikkaa.
  talot: [[33, 19, 39, 23, 9], [7, 18, 14, 23, 9], [54, 21, 59, 25, 8], [33, 50, 39, 56, 8]],   // mökki, sauna, kylätalo, iglu
  katot: [[52, 45, 63, 60], [62, 36, 63, 44], [62, 31, 63, 35]],   // [x0, y0, x1, y1]: luola, käytävä, portaat
  alueet: { mokki: [32, 18, 39, 24], sauna: [7, 17, 14, 23], kylatalo: [54, 21, 59, 25], vuorenLuola: [32, 5, 35, 8], metsa: [4, 1, 30, 25], maanalainen: [52, 45, 63, 60], iglu: [36, 54, 36, 54], mesa: [58, 5, 58, 5] },
}, window.__mc5Paikat || {});
// Luokkanimet ja typeId:t (spec v5, robo 22.12.; huonekopio nitro/data/huoneet/1167-kopio.json). Laji -> kartan paikat.
const LUOKAT = {
  arkku: ['nest_dragon'], sanky: ['bed_budget_one'], uuni: ['bc_lavarock'], hamahakki: [], soihtu: ['Yvess5_Mine_Torche'],
  elain: ['easter_c17_chickens', 'hween13_sheep', 'kasja_sghibli_pig', 'bsstonino_furni1002', 'hp_spider'],   // lehmät = bsstonino_furni1002 903486, 903487 (robo 22.12. 08:58); hp_spider = koristehämähäkit
  puu: ['woodblock_color'],
  lasi: ['bc_block_glass'],   // ikkunat: päästävät valon (ei kiintea), mutta pysäyttävät näön ja ammukset (1167-sim-maailma.js este)
  aita: ['habbox_breana_barriere2'],   // hirviöt eivät pääse yli (1167-sim-maailma.js)
};
const MALMIT = { 5656: 'coal', 5652: 'iron', 5658: 'gold', 5661: 'redstone', 5654: 'lapis', 5655: 'diamond', 5664: 'emerald', 5653: 'amethyst' };
const MUKULAKIVI = 5657;

const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== HUONE) return () => {};
if (window.mc5 && typeof window.mc5.pois === 'function') window.mc5.pois();   // uudelleenlataus korvaa vanhan

const loki = [];
const merkitse = o => { o.t = new Date().toTimeString().slice(0, 8); loki.push(o); if (loki.length > 200) loki.shift(); };   // 200 = v4 1167.js log
let suljettu = false;
const ajastimet = [], siivoukset = [];
const dv = (o, k) => { const d = o && Object.getOwnPropertyDescriptor(o, k); return d && !d.get ? d.value : undefined; };
const omaId = () => { const s = dv(e, '_sessionDataManager'); return Number((s && (dv(s, '_userId') || s.userId)) || 0); };
const omaNimi = () => { const s = dv(e, '_sessionDataManager'); const n = s && (dv(s, '_name') || s.userName); return n ? String(n) : null; };
const istunto = () => { const sm = dv(e, '_roomSessionManager'); return sm && sm.getSession && sm.getSession(huone); };

// ---- tapahtumat
const kuuntelijat = new Map();
const on = (nimi, fn) => { let s = kuuntelijat.get(nimi); if (!s) kuuntelijat.set(nimi, s = new Set()); s.add(fn); return () => s.delete(fn); };
const emit = (nimi, arvo) => { for (const fn of [...(kuuntelijat.get(nimi) || [])]) { try { fn(arvo); } catch (x) { merkitse({ kuuntelijaVirhe: nimi, x: String(x && x.message || x) }); } } };

// ---- hahmot ja kalusteet
const mallista = (o, k) => (o && o.model ? o.model.getValue(k) : undefined);
const pelaajat = () => {
  const s = istunto(), ud = s && s.userDataManager, out = [];
  for (const o of e.getRoomObjects(huone, 100) || []) {
    if (!o || o.id < 0) continue;
    const u = ud && ud.getUserDataByIndex && ud.getUserDataByIndex(o.id); if (!u) continue;
    const L = o.getLocation(); if (!L) continue;
    if ((u.type == null ? 1 : Number(u.type)) !== 1 || !Number(u.webID)) continue;
    out.push({ o, id: Number(u.webID), nimi: u.name, i: o.id, x: Math.round(L.x), y: Math.round(L.y), z: Number(L.z) || 0, idle: Number(mallista(o, 'figure_sleep')) > 0 });
  }
  return out;
};
const oma = () => { const id = omaId(); return pelaajat().find(p => p.id === id) || null; };
const luokka = o => String(o.type || '').split('*')[0];
const koko = o => {
  const m = o.model, d = Math.round(((o.getDirection && o.getDirection() && o.getDirection().x) || 0) / 45) % 4;
  let sx = Number(m && m.getValue('furniture_size_x')) || 1, sy = Number(m && m.getValue('furniture_size_y')) || 1;
  if (d === 2) [sx, sy] = [sy, sx];   // sama kierto kuin v4 ruudutKalusteelle ja 1167-taivas.js kalusteTiedot
  return { sx: Math.max(1, Math.round(sx)), sy: Math.max(1, Math.round(sy)), sz: Math.max(1, Math.round(Number(m && m.getValue('furniture_size_z')) || 0)) };
};
const kaluste = o => {
  const L = o && o.getLocation && o.getLocation(); if (!L || o.id < 0) return null;   // id < 0 = kaluste vain omassa näkymässä (sisustusluonnos)
  const k = koko(o), x = Math.round(L.x), y = Math.round(L.y), ruudut = [];
  for (let i = 0; i < k.sx; i++) for (let j = 0; j < k.sy; j++) ruudut.push({ x: x + i, y: y + j });
  return { o, id: o.id, luokka: luokka(o), typeId: Number(mallista(o, 'furniture_type_id')) || 0, x, y, z: Math.floor((Number(L.z) || 0) + 0.01), ...k, ruudut };
};
let kalusteMuisti = null;
const kaikkiKalusteet = () => {
  if (kalusteMuisti && Date.now() - kalusteMuisti.t < ASETUS.kalusteMuistiMs) return kalusteMuisti.l;
  const l = [];
  for (const o of e.getRoomObjects(huone, 10) || []) { const k = kaluste(o); if (k) l.push(k); }
  kalusteMuisti = { t: Date.now(), l }; return l;
};
const lajiKalusteelle = k => {
  if (k.luokka === 'bc_stone') return k.typeId === MUKULAKIVI ? 'kivi' : MALMIT[k.typeId] ? 'malmi' : null;
  for (const [laji, lista] of Object.entries(LUOKAT)) if (lista.includes(k.luokka)) return laji;
  return null;
};
const kalusteet = ehto => kaikkiKalusteet().filter(k => typeof ehto === 'function' ? ehto(k) : (lajiKalusteelle(k) === ehto || k.luokka === ehto));

// ---- kartta: 1167-taivas.js rakennaMaailma (aine-osa) samoin säännöin; palvelin ja yksin-tila käyttävät tätä
const TAUKO = true;   // yield TAUKO: seuraava vaihe (tiiviste) aloittaa oman palansa
// Rakennus ja kalusteiden tunniste ovat generaattoreita: ne ajetaan paloina (aja), ettei yksikään kehys veny. Synkroninen ajo (loppuun)
//   on vain mc5.kartta() / mc5.rakennaKartta() (testit ja konsoli).
let karttaMuisti = null;
function* karttaVaiheet() {
  const hm = e.getFurnitureStackingHeightMap(huone), wg = e.getLegacyWallGeometry(huone); if (!hm || !wg) return null;
  const V = (window.taivas1167 && window.taivas1167.asetus && window.taivas1167.asetus.valo) || null;
  const kiintea = (V && V.kiintea) || ASETUS.kiintea, vesi = (V && V.vesi) || ASETUS.vesi, pilvi = (V && V.pilvi) || ASETUS.pilvi;
  const lahdeTaso = nimi => { for (const [re, t] of (V && V.lahteet) || []) if (re.test(nimi)) return t; return 0; };
  const W = hm.width, H = hm.height, lattia = new Int32Array(W * H), ka = [];
  for (const o of e.getRoomObjects(huone, 10) || []) { const k = kaluste(o); if (k) ka.push(k); yield; }
  kalusteMuisti = { t: Date.now(), l: ka };
  let Z = 1;
  for (let y = 0; y < H; y++) { for (let x = 0; x < W; x++) if (wg.isRoomTile(x, y)) { const h = Math.floor(wg.getHeight(x, y) + 0.01); lattia[y * W + x] = h > 0 ? h : 0; if (h > Z) Z = h; } yield; }
  for (const k of ka) if (k.z + k.sz > Z) Z = k.z + k.sz;
  const katto = (window.katot1167 && window.katot1167.kartta) || [];   // 1167-katot.js: vain omassa näkymässä piirretyt katot
  for (const q of katto) if (q.z + 1 > Z) Z = q.z + 1;
  Z += 2;
  const N = W * H * Z, aine = new Uint8Array(N), idx = (x, y, z) => x + W * (y + H * z), pilvet = new Set(), lahteet = [], paikat = {};
  for (let y = 0; y < H; y++) { for (let x = 0; x < W; x++) for (let z = 0; z < lattia[y * W + x]; z++) aine[idx(x, y, z)] = 1; yield; }
  for (const k of ka) {
    const a = vesi.test(k.luokka) ? 2 : kiintea.test(k.luokka) ? 1 : 0, taso = lahdeTaso(k.luokka);
    for (const r of k.ruudut) {
      if (r.x < 0 || r.y < 0 || r.x >= W || r.y >= H || k.z < 0) continue;
      if (taso) lahteet.push([r.x, r.y, k.z, taso]);
      if (a) for (let dz = 0; dz < k.sz; dz++) { const i = idx(r.x, r.y, k.z + dz); if (aine[i] !== 1) aine[i] = a; if (a === 1 && pilvi.test(k.luokka)) pilvet.add(i); }
    }
    const laji = lajiKalusteelle(k);
    if (laji) (paikat[laji] = paikat[laji] || []).push({ id: k.id, luokka: k.luokka, typeId: k.typeId, malmi: laji === 'malmi' ? MALMIT[k.typeId] : undefined, x: k.x, y: k.y, z: k.z, sx: k.sx, sy: k.sy });
    yield;
  }
  if (pilvet.size) {   // 1167-taivas.js: maahan liittymättömät villapalikat ovat pilviä -> ilmaa
    const nahty = new Uint8Array(N), jono = [];
    for (let i = 0; i < N; i++) if (aine[i] === 1 && !pilvet.has(i) && i < W * H) { nahty[i] = 1; jono.push(i); }
    for (let i = 0; i < W * H; i++) if (aine[i] === 1 && !nahty[i]) { nahty[i] = 1; jono.push(i); }
    for (let n = 0; n < jono.length; n++) {
      const i = jono[n], x = i % W, y = (i / W | 0) % H, z = i / (W * H) | 0;
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const X = x + dx, Y = y + dy, Zz = z + dz; if (X < 0 || Y < 0 || Zz < 0 || X >= W || Y >= H || Zz >= Z) continue;
        const j = idx(X, Y, Zz); if (aine[j] === 1 && !nahty[j]) { nahty[j] = 1; jono.push(j); }
      }
      if (n % W === 0) yield;
    }
    for (const i of pilvet) if (!nahty[i]) aine[i] = 0;
  }
  // skriptin katot: kartassa kuin oikeat palikat (kiinteä, lasi näköesteenä), vaikka huoneessa niitä ei ole; kartta on sama ennen ja
  //   jälkeen oikean katon poiminnan, ja palvelin saa sen valmiina (palvelimen koodi ei muutu)
  for (const q of katto) {
    if (q.x >= W || q.y >= H) continue;
    if (q.lasi) { const l = paikat.lasi || (paikat.lasi = []); if (!l.some(p => p.x === q.x && p.y === q.y && p.z === q.z)) l.push({ x: q.x, y: q.y, z: q.z, sx: 1, sy: 1 }); }
    else { const i = idx(q.x, q.y, q.z); if (aine[i] === 0 || aine[i] === 3) aine[i] = 1; }
  }
  // varjokatot: aine 3 maanpinnan alimpaan ilmakerrokseen (z = maanpinta - 1) katto-alueilla, jos ruutu on ilmaa
  const zk = Number(PAIKAT.maanpinta) - 1;
  if (zk >= 0 && zk < Z) for (const [x0, y0, x1, y1] of PAIKAT.katot || []) for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) { const i = idx(x, y, zk); if (aine[i] === 0) aine[i] = 3; }
  yield;
  paikat.ovi = PAIKAT.pelialue.map(q => ({ x: q.x, y: q.y, z: q.z }));
  paikat.talo = (PAIKAT.talot || []).map(([x0, y0, x1, y1, z]) => ({ x: x0, y: y0, z, sx: x1 - x0 + 1, sy: y1 - y0 + 1 })).filter(q => q.x + q.sx <= W && q.y + q.sy <= H && q.z < Z);
  // vesiruudut, joiden yllä on ilmaa (kalastus)
  paikat.vesi = [];
  for (let y = 0; y < H; y++) { for (let x = 0; x < W; x++) for (let z = Z - 2; z >= 0; z--) { const a = aine[idx(x, y, z)]; if (a === 1 || a === 3) break; if (a === 2) { paikat.vesi.push({ x, y, z }); break; } } yield; }
  yield TAUKO;
  const M = window.MC5SIM && window.MC5SIM.maailma;
  const k = { W, H, Z, aine, lahteet, paikat };
  k.tiiviste = M && M.tiiviste ? M.tiiviste(k) : null;
  return (karttaMuisti = k);
}
const valmiiksi = g => { let r; do r = g.next(); while (!r.done); return r.value; };
const rakennaKartta = () => valmiiksi(karttaVaiheet());
const kartta = () => karttaMuisti || rakennaKartta();
// Palan pituus: puolet 60 Hz:n kehyksestä (16,7 ms), toinen puoli jää hotellin piirrolle. Työtä ei katkaista, se jatkuu seuraavassa palassa.
const PALA_MS = 8;
const mittaus = { karttaPalaMax: 0, karttaPaloja: 0, tunnistePalaMax: 0 };
const tyot = new Map();   // nimi -> ajastin; sama työ ei ole kahdesti käynnissä
const aja = (nimi, g, valmis) => {
  if (tyot.has(nimi)) return;
  const pala = () => {
    if (suljettu) return;
    const t0 = performance.now(); let r;
    try { do r = g.next(); while (!r.done && r.value !== TAUKO && performance.now() - t0 < PALA_MS); }
    catch (x) { tyot.delete(nimi); merkitse({ tyoVirhe: nimi, x: String(x && x.message || x) }); return; }
    const ms = performance.now() - t0, avain = nimi + 'PalaMax';
    if (ms > mittaus[avain]) mittaus[avain] = ms;
    if (nimi === 'kartta') mittaus.karttaPaloja++;
    if (!r.done) { tyot.set(nimi, setTimeout(pala, 0)); return; }
    tyot.delete(nimi); valmis(r.value);
  };
  tyot.set(nimi, setTimeout(pala, 0));
};
// Kartan seuranta: huone latautuu pala kerrallaan, ja omistaja voi siirtää kalusteita kesken pelin. Kalusteiden tunniste luetaan kerran
//   sekunnissa (kalusteMuistiMs); kartta rakennetaan uudelleen, kun tunniste on muuttunut ja kaksi peräkkäistä lukua ovat samat.
//   Vain kun karttaa tarvitaan (tarvitaanKartta): pelaaja on mukana tai liittymässä, tai palvelimella ei ole karttaa.
let kartanTunniste = null, edellinenTunniste = null, tunnisteLuettu = 0, tuore = false;   // tuore = karttaMuisti vastaa huonetta juuri nyt
function* tunnisteVaiheet() {
  let h = 0, n = 0;
  for (const o of e.getRoomObjects(huone, 10) || []) {
    const L = o && o.id >= 0 && o.getLocation && o.getLocation();
    if (L) { n++; h = (h + Math.imul((o.id * 31 + Math.round(L.x) * 4099 + Math.round(L.y) * 65537 + Math.round(L.z * 100) * 257) | 0, 0x9E3779B1)) | 0; }   // summa: järjestys ei vaikuta
    yield;
  }
  return n + ':' + h + ':' + ((window.katot1167 && window.katot1167.kartta.length) || 0);   // katot latautuvat ytimen jälkeen
}
// Jokainen (oma, palvelimen) tiivistepari lähetetään kerran: kaksi clientiä, joiden näkymä eroaa pysyvästi, eivät jää lähettämään karttaa edestakaisin.
//   Uusi yhteys aloittaa alusta (palvelin on voinut käynnistyä ilman karttaa).
const lahetetytKartat = new Set();
const mukana = () => !!omaTila.liittynyt || liittymassa !== null || !!yksin;
const tarvitaanKartta = () => mukana() || (!!kanava && kanava.laji === 'palvelin' && yhteysTila === 'palvelin' && !tila.kartta);
const sovitaKartta = () => {
  if (!kanava || kanava.laji !== 'palvelin' || !tuore || !tarvitaanKartta()) return;
  const k = karttaMuisti; if (!k || !k.tiiviste || tila.kartta === k.tiiviste) return;
  const pari = k.tiiviste + '>' + tila.kartta; if (lahetetytKartat.has(pari)) return;
  lahetetytKartat.add(pari); kanava.lahetaKartta();
};
const karttaValmistui = k => {
  if (!k) return;
  tuore = true; merkitse({ kartta: k.tiiviste });
  if (yksin && k.tiiviste !== yksin.tiiviste) { yksin.tiiviste = k.tiiviste; yksin.sim.asetaKartta(k); }
  if (!yksin && yhteysTila === 'yksin' && (omaTila.liittynyt || jonossa)) aloitaYksin();
  sovitaKartta();
};
const rakennaPaloina = () => {
  const t = kartanTunniste;
  aja('kartta', karttaVaiheet(), k => { if (!k) kartanTunniste = null; else kartanTunniste = t; karttaValmistui(k); });
};
const karttaTick = () => {
  if (!tarvitaanKartta()) { tuore = false; edellinenTunniste = null; return; }
  if (tyot.has('kartta') || Date.now() - tunnisteLuettu < ASETUS.kalusteMuistiMs) return;
  tunnisteLuettu = Date.now();
  aja('tunniste', tunnisteVaiheet(), t => {
    const vakaa = t === edellinenTunniste; edellinenTunniste = t;
    if (!vakaa) return;
    if (t === kartanTunniste && karttaMuisti) { tuore = true; sovitaKartta(); return; }
    if (!window.MC5SIM || !window.MC5SIM.maailma) return;   // tiiviste tulee simulaatiosta; yritetään seuraavalla luvulla
    kartanTunniste = t; kalusteMuisti = null; tuore = false; rakennaPaloina();
  });
};

// ---- tilan peili ja kello
let tila = {}, omaTila = {}, ero = -Infinity, yhteysTila = 'yhdistaa', pakotettu = null;
const nyt = () => Date.now() + (Number.isFinite(ero) ? ero : 0);
// Kellon ero: suurin (palvelimen nyt - oma saapumishetki): viive vain pienentää näytettä, joten suurin on lähinnä totuutta.
const kello = m => { if (Number.isFinite(Number(m.nyt))) { const d = Number(m.nyt) - Date.now(); if (d > ero) ero = d; } };
const kierto = () => (tila.aika && tila.aika.kierto) || [['day', 600], ['dusk', 90], ['night', 420], ['dawn', 90]];   // Wiki "Daylight cycle" (= 1167-sim.js)
const vaihe = () => {
  if (pakotettu) return { nimi: pakotettu, osa: 0.5, s: Infinity };
  const K = kierto(), KS = K.reduce((a, [, s]) => a + s, 0);
  let t = ((((nyt() + ((tila.aika && tila.aika.s) || 0)) / 1000) % KS) + KS) % KS;
  for (const [nimi, s] of K) { if (t < s) return { nimi, osa: t / s, s: t }; t -= s; }
  return { nimi: 'day', osa: 0, s: 0 };
};
let edellinenVaihe = null;
const vastaanota = m => {
  if (!m || typeof m !== 'object' || suljettu) return;
  kello(m);
  if (m.t === 'tila') { const { t, nyt: _n, oma: o, ...loput } = m; tila = loput; omaTila = Object.assign({}, o || {}); if (omaTila.liittynyt) liittymassa = null; emit('tila', tila); emit('oma', omaTila); return; }
  if (m.t === 'muutos') {
    for (const [k, v] of Object.entries(m)) if (k !== 't' && k !== 'nyt' && k !== 'k' && k !== 'tapahtumat') tila[k] = v;
    emit('muutos', m);
    for (const q of m.tapahtumat || []) emit('tapahtuma', q);
    if (m.kartta !== undefined) sovitaKartta();
    return;
  }
  if (m.t === 'oma') { for (const [k, v] of Object.entries(m)) if (k !== 't' && k !== 'nyt' && k !== 'tapahtumat') omaTila[k] = v; if (omaTila.liittynyt) liittymassa = null; emit('oma', m); for (const q of m.tapahtumat || []) emit('omaTapahtuma', q); return; }
  if (m.t === 'virhe') { if (m.nro === liittymassa) liittymassa = null; merkitse({ virhe: m.syy, nro: m.nro }); emit('virhe', m); return; }
  if (m.t === 'tarvitsen' && m.mita === 'kartta') sovitaKartta();   // jos kalusteet vielä latautuvat, karttaTick lähettää
};

// ---- kanava: palvelin (WebSocket) tai yksin-tila (sama simulaatio selaimessa)
const ero2 = (vanha, uusi) => { const out = {}; let n = 0; for (const k of Object.keys(uusi)) { const j = JSON.stringify(uusi[k]); if (vanha[k] !== j) { vanha[k] = j; out[k] = uusi[k]; n++; } } return n ? out : null; };
let kanava = null, nro = 0, oliYksin = false, yksinTeot = 0;
let osoite = 0, toimi = false;   // toimi = palvelimelta on tullut viesti; sen jälkeen osoite ei enää vaihdu
const palvelinKanava = () => {
  if (typeof WebSocket !== 'function' || !ASETUS.palvelimet.length) return null;
  let ws; try { ws = new WebSocket(ASETUS.palvelimet[osoite]); } catch (x) { merkitse({ wsVirhe: String(x) }); return null; }
  const k = {
    laji: 'palvelin', auki: false,
    laheta: o => { if (k.auki) { try { ws.send(JSON.stringify(o)); return true; } catch (x) {} } return false; },
    lahetaKartta: () => { const kk = karttaMuisti, M = window.MC5SIM && window.MC5SIM.maailma; if (kk && M && M.koodaa) k.laheta(Object.assign({ t: 'kartta' }, M.koodaa(kk))); },
    sulje: () => { k.suljettu = true; try { ws.close(); } catch (x) {} },
  };
  ws.onopen = () => { k.auki = true; const kk = karttaMuisti; k.laheta({ t: 'hei', v: 5, id: omaId(), nimi: omaNimi(), kartta: kk ? kk.tiiviste : null }); merkitse({ yhteys: 'auki' }); };
  ws.onmessage = ev => {
    let m; try { m = JSON.parse(ev.data); } catch (x) { return; }
    toimi = true;
    if (m.t === 'tila' && yhteysTila !== 'palvelin') {
      if (oliYksin && yksinTeot) ilmoita('Server is back. Single-player progress was not saved.');   // orkku 22.12. K7
      lopetaYksin(); kanava = k; lahetetytKartat.clear(); ero = -Infinity; yhteysTila = 'palvelin'; oliYksin = false; emit('yhteys', { tila: yhteysTila });
      vastaanota(m); sijaintiUudelleen();
      if (jonossa) { const o = jonossa; jonossa = null; k.laheta(o); }   // liittyminen, joka odotti yksin-tilan karttaa
      return;
    }
    vastaanota(m);
  };
  ws.onclose = () => {
    k.auki = false; if (suljettu || k.suljettu) return;
    merkitse({ yhteys: 'kiinni' });
    // Ensimmäinen yhteys kaatui ennen yhtään viestiä: seuraava osoite heti; palvelin on poissa vasta, kun kumpikaan ei vastaa.
    if (!toimi) osoite = (osoite + 1) % ASETUS.palvelimet.length;
    const seuraava = !toimi && osoite !== 0;
    if (kanava === k) { kanava = yksin ? yksin.kanava : null; if (!yksin && !seuraava) palvelinPoissa(); }
    if (seuraava) yhdista(); else ajastimet.push(setTimeout(yhdista, ASETUS.uudelleenMs));
  };
  ws.onerror = () => {};
  return k;
};
let yksin = null, jonossa = null, liittymassa = null;   // jonossa = liittymisteko, joka odottaa yksin-simulaatiota
// Palvelin ei vastaa. Ei-pelaajalle ei käynnistetä simulaatiota eikä näytetä ilmoitusta: hänen näkymänsä vain tyhjenee.
const palvelinPoissa = () => {
  if (suljettu || yksin) return;
  if (yhteysTila !== 'yksin') {
    yhteysTila = 'yksin'; oliYksin = true; yksinTeot = 0; if (!jonossa) liittymassa = null; emit('yhteys', { tila: 'yksin' });
    if (!omaTila.liittynyt && tila.aika) vastaanota({ t: 'tila', aika: tila.aika, mobit: [], soihdut: [], asetetut: [], pelaajat: [], piilotetut: [], piilotetutElaimet: [], elama: [] });
  }
  if (omaTila.liittynyt || jonossa) aloitaYksin();
};
// Simulaatio selaimessa: vain mukana olevalle tai liittyvälle. Kartta rakennetaan ensin paloina (karttaValmistui jatkaa tästä).
const aloitaYksin = () => {
  if (yksin || suljettu) return;
  const S = window.MC5SIM;
  if (!S || typeof S.luo !== 'function') { merkitse({ yksin: 'MC5SIM puuttuu' }); return; }
  if (!karttaMuisti) { rakennaPaloina(); return; }
  const sim = S.luo({ kartta: karttaMuisti, tallenne: null, siemen: HUONE }), vanha = {}, vanhaOma = {};
  sim.liity(omaId(), omaNimi(), Date.now());
  const k = { laji: 'yksin', laheta: o => { if (o.t === 'teko') { yksinTeot++; const r = sim.teko(omaId(), o, Date.now()); if (!r.ok) vastaanota({ t: 'virhe', nro: o.nro, syy: r.syy }); } else if (o.t === 'sijainti') sim.sijainti(omaId(), o, Date.now()); return true; }, lahetaKartta: () => {}, sulje: () => {} };
  const alku = Object.assign({ t: 'tila', nyt: Date.now() }, sim.tila(), { oma: sim.oma(omaId()) }); ero2(vanha, sim.tila()); ero2(vanhaOma, sim.oma(omaId()));
  ero = -Infinity;
  const ajo = setInterval(() => {
    const t = Date.now(), r = sim.tikki(t), m = ero2(vanha, sim.tila()), o = ero2(vanhaOma, sim.oma(omaId())), ev = r.yksityinen.get(omaId());
    if (m || r.julkinen.length) vastaanota(Object.assign({ t: 'muutos', nyt: t }, m || {}, r.julkinen.length ? { tapahtumat: r.julkinen } : {}));
    if (o || ev) vastaanota(Object.assign({ t: 'oma', nyt: t }, o || {}, ev ? { tapahtumat: ev } : {}));
  }, S.ASETUS.tikkiMs);
  yksin = { sim, ajo, kanava: k, tiiviste: karttaMuisti.tiiviste };
  if (!kanava) kanava = k;
  vastaanota(alku); sijaintiUudelleen();
  // Kumpikaan osoite ei ole kertaakaan vastannut: syy voi olla pelaajan päässä.
  ilmoita('Server offline: single player' + (toimi ? '' : ' (an ad blocker or DNS filter may block ' + ASETUS.palvelimet[0].split('/')[2] + ')'));
  if (jonossa) { const o = jonossa; jonossa = null; yksin.kanava.laheta(o); }
};
const lopetaYksin = () => { if (!yksin) return; clearInterval(yksin.ajo); if (kanava === yksin.kanava) kanava = null; yksin = null; };
const yhdista = () => {
  if (suljettu || (kanava && kanava.laji === 'palvelin')) return;
  const k = palvelinKanava();
  if (!k) { palvelinPoissa(); return; }
  // kanava vaihtuu palvelimeen vasta kun se vastaa (tila-viesti); sitä ennen teot menevät yksin-tilaan jos se on päällä
  const vanhaLaheta = k.laheta;
  k.laheta = o => (k.auki ? vanhaLaheta(o) : (yksin ? yksin.kanava.laheta(o) : false));
  kanava = k;
};
const laheta = teko => {
  const n = ++nro, o = Object.assign({}, teko, { t: 'teko', nro: n });
  if ((teko.laji === 'arkku' || teko.laji === 'liity') && !omaTila.liittynyt) {
    liittymassa = n;
    if (yhteysTila === 'yksin' && !yksin) { jonossa = o; aloitaYksin(); return n; }
  }
  if (teko.laji === 'arkku' || teko.laji === 'liity') sijaintiUudelleen();
  if (!kanava || !kanava.laheta(o)) merkitse({ eiLahetetty: teko.laji });
  emit('teko', o);   // aloitusohje: mitä pelaaja on jo tehnyt
  if (teko.laji === 'poistu') {
    liittymassa = null; jonossa = null;
    // yksin-tilassa lopettaminen sammuttaa myös simulaation
    if (yksin && !suljettu) { lopetaYksin(); omaTila = { liittynyt: false }; emit('oma', omaTila); vastaanota({ t: 'tila', aika: tila.aika, mobit: [], soihdut: [], asetetut: [], pelaajat: [], piilotetut: [], piilotetutElaimet: [], elama: [] }); }
  }
  return n;
};

// ---- oma sijainti palvelimelle kun ruutu, idle tai sänky muuttuu
let lahetettySijainti = '';
// Sängyt kartan paikoista (ei 6000 kalusteen läpikäyntiä); vain mukana olevalle, muille sängyllä ei ole merkitystä.
const sankyRuudussa = p => {
  if (!mukana() || !karttaMuisti) return null;
  const s = (karttaMuisti.paikat.sanky || []).find(k => p.x >= k.x && p.x < k.x + k.sx && p.y >= k.y && p.y < k.y + k.sy);
  return s ? s.id : null;
};
const sijaintiTick = () => {
  const p = oma(); if (!p || !kanava) return;
  const s = { t: 'sijainti', x: p.x, y: p.y, z: p.z, idle: p.idle ? 1 : 0, sanky: sankyRuudussa(p) }, a = JSON.stringify(s);
  if (a !== lahetettySijainti && kanava.laheta(s)) lahetettySijainti = a;
};
// Uusi vastaanottaja (yksin-simulaatio käynnistyi, palvelin vastasi, liittyminen): sijainti lähtee heti, vaikka pelaaja seisoo
//   paikallaan (työ 6: muuten jokainen teko kaatuu syyhyn ei_sijaintia).
const sijaintiUudelleen = () => { lahetettySijainti = ''; sijaintiTick(); };

// ---- ilmoitus ja UI-juuri (lyhyt, häipyy itse; v4 1167.js ilmoita)
const ilmoitukset = new Set();
const ilmoita = teksti => {
  if (suljettu || !document.body) return;
  const d = document.createElement('div'); d.textContent = teksti;
  d.style.cssText = 'position:fixed;left:50%;top:18%;transform:translateX(-50%);z-index:99999;pointer-events:none;padding:8px 16px;'
    + 'background:rgba(0,0,0,.75);color:#fff;font:bold 15px sans-serif;border-radius:6px;transition:opacity .4s';   // ulkonäköarvot (v4)
  document.body.appendChild(d); ilmoitukset.add(d);
  ajastimet.push(setTimeout(() => { d.style.opacity = '0'; }, 2600), setTimeout(() => { d.remove(); ilmoitukset.delete(d); }, 3100));   // v4 ilmoita
};
let uiJuuri = null;
const ui = () => {
  if (uiJuuri || suljettu) return uiJuuri;
  uiJuuri = document.createElement('div'); uiJuuri.setAttribute('data-mc5', 'ui');
  uiJuuri.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:9999;pointer-events:none';
  document.body.appendChild(uiJuuri); return uiJuuri;
};

// ---- klikkaukset (v4 1167.js klikki, he-1161 1161-bazooka.js): painallus menee aina pelille (kameran raahaus), teko vasta click-tapahtumassa,
//   ei raahauksen jälkeen (RoomEngine._activeRoomWasDragged). Vain niele-teot estävät pelin oman klikkauksen.
const tarjoajat = [];
const lisaaTarjoaja = t => { tarjoajat.push(t); tarjoajat.sort((a, b) => (a.jarjestys || 0) - (b.jarjestys || 0)); return () => { const i = tarjoajat.indexOf(t); if (i >= 0) tarjoajat.splice(i, 1); }; };
const kanvas = () => { for (const c of document.querySelectorAll('.roomView-background > canvas')) return c; return document.querySelector('canvas'); };
const kanvasPiste = ev => {
  if (ev.kohde3d) return null;   // suora kohde (3D): ei ruudun pistettä
  const cv = kanvas(), rc = e.getRoomInstanceRenderingCanvas(huone, 1); if (!cv || !rc) return null;
  const r = cv.getBoundingClientRect(), k = r.width / (rc.width || r.width);   // zoom alle 1 = CSS-skaala (v4)
  return { x: (ev.clientX - r.left) / k, y: (ev.clientY - r.top) / k, rc };
};
// Olion kuvan laatikko SAMOISSA kanvaspikseleissä kuin kanvasPiste: KAIKKI osumatestit käyttävät tätä (mc5.laatikko).
//   Ei e.getRoomObjectBoundingRectangle / ScreenLocation: zoom alle 1 kertoo ne CSS-kutistuksella (DarkUI RoomZoomController.ts:730-745),
//   ja osumat menivät ohi (22.12. 11:45 jousi ei osunut, k = 0,561). Kaava = RoomEngine.getRoomObjectBoundingRectangle ilman käärettä.
const laatikko = (id, kategoria) => {
  const rc = e.getRoomInstanceRenderingCanvas(huone, 1), geo = e.getRoomInstanceGeometry && e.getRoomInstanceGeometry(huone, 1), o = e.getRoomObject(huone, id, kategoria);
  const r = o && o.visualization && o.visualization.getBoundingRectangle(); if (!rc || !geo || !r) return null;
  const sp = geo.getScreenPosition(o.getLocation()); if (!sp) return null;
  const s = rc.scale || 1;
  return { x: (r.x + Math.round(sp.x)) * s + Math.round(rc.width / 2) + rc.screenOffsetX, y: (r.y + Math.round(sp.y)) * s + Math.round(rc.height / 2) + rc.screenOffsetY, width: r.width * s, height: r.height * s };
};
// Sama laatikko ikkunan CSS-pikseleinä (kanvasPisteen käänteinen): ruudulle piirrettävän tekstin paikka.
const laatikkoNaytolla = (id, kategoria) => {
  const cv = kanvas(), rc = e.getRoomInstanceRenderingCanvas(huone, 1), b = laatikko(id, kategoria); if (!cv || !rc || !b) return null;
  const r = cv.getBoundingClientRect(), k = r.width / (rc.width || r.width);
  return { x: r.left + b.x * k, y: r.top + b.y * k, width: b.width * k, height: b.height * k };
};
// Suora kohde (3D-näkymän säde, mc5.klikki.kohde): ev.kohde3d = { kaluste, mob, pelaaja (käyttäjä-id), ruutu: {x,y,z}, tahko: [nx,ny,nz] }.
//   Samat osumatestit vastaavat siitä, joten tarjoajat, järjestys ja palvelinviestit ovat samat kuin hiirellä.
const osuu = (ev, id, kategoria) => {
  if (ev.kohde3d) return kategoria === 100 ? ev.kohde3d.pelaaja != null && pelaajat().some(q => q.i === id && q.id === ev.kohde3d.pelaaja) : ev.kohde3d.kaluste === id;
  const p = kanvasPiste(ev); if (!p) return false;
  const b = laatikko(id, kategoria); if (!b || !(b.width > 0)) return false;
  return p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height;
};
// Päällimmäinen kaluste osoittimen alla hotellin omasta piirrosta (piirtojärjestys ja kuvapisteet: main-live Nitro_Render_V3
//   room/src/renderer/RoomSpriteCanvas.ts:1206 getHitObject). null = jokin muu olio tai ei tietoa.
const paallimmainen = ev => {
  if (ev.kohde3d) return ev.kohde3d.kaluste != null ? ev.kohde3d.kaluste : null;
  const p = kanvasPiste(ev), h = p && typeof p.rc.getHitObject === 'function' ? p.rc.getHitObject(p.x, p.y) : null, o = h && h.object;
  return o && e.getRoomObject(huone, o.id, 10) === o ? o.id : null;
};
// Klikatut lajin kalusteet (pois = piilotettujen id:t): päällimmäinen, jos se on tätä lajia; muuten kaikki, joiden kuvan laatikkoon osoitin osuu.
const klikatut = (ev, laji, pois) => { const L = kalusteet(laji).filter(q => !(pois && pois.has(q.id)) && osuu(ev, q.id, 10)), id = paallimmainen(ev), p = L.filter(q => q.id === id); return p.length ? p : L; };
let Vektori = null;
const vektori = () => { if (!Vektori) { const o = (e.getRoomObjects(huone, 10) || [])[0]; if (o && o.getLocation) Vektori = o.getLocation().constructor; } return Vektori; };
const ruutuNaytolla = (ev, ruudut) => {   // v4 1167.js: yläpinnan salmiakki, sama muunnos kuin RoomSpriteCanvas
  if (ev.kohde3d) {   // suora kohde: sama ruutu ja sama korkeus (0,01 = kaluste()-funktion korkeuden pyöristysvara)
    const r = ev.kohde3d.ruutu, hm3 = e.getFurnitureStackingHeightMap(huone); if (!r || !hm3) return null;
    return ruudut.find(q => q.x === r.x && q.y === r.y && Math.abs((q.z != null ? q.z : (Number(hm3.getTileHeight(q.x, q.y)) || 0)) - r.z) < 0.01) || null;
  }
  const p = kanvasPiste(ev), geo = e.getRoomInstanceGeometry && e.getRoomInstanceGeometry(huone, 1), hm = e.getFurnitureStackingHeightMap(huone), V = vektori();
  if (!p || !geo || !V || !hm) return null;
  const s = p.rc.scale || 1, kk = (geo.scale || 64) * s;
  for (const q of ruudut) {
    const sp = geo.getScreenPosition(new V(q.x, q.y, q.z != null ? q.z : (Number(hm.getTileHeight(q.x, q.y)) || 0))); if (!sp) continue;
    const x = sp.x * s + p.rc.width / 2 + p.rc.screenOffsetX, y = sp.y * s + p.rc.height / 2 + p.rc.screenOffsetY;
    if (Math.abs(p.x - x) / (kk / 2) + Math.abs(p.y - y) / (kk / 4) <= 1) return q;
  }
  return null;
};
const vierella = (p, ruudut) => ruudut.some(r => Math.max(Math.abs(r.x - p.x), Math.abs(r.y - p.y)) <= ASETUS.viereen);
// Yltääkö pelaaja palikkaan tai olioon: sama mitta kuin palvelimella (MC5SIM.etaisyys, matkat MC5SIM.YLTYY).
const yltaa = (p, k, matka) => { const S = window.MC5SIM; return !!S && S.etaisyys(p, { x: k.x, y: k.y, z: k.z, sx: k.sx, sy: k.sy }) <= S.YLTYY[matka]; };
// Klikkaus peliesineeseen liian kaukaa (robon pelitesti 22.12.): viesti "Too far away", ja hahmo kävelee ruutuun, josta yltää: ensisijaisesti
//   kohteen viereen, niistä lähimpään. Vain ruutu, johon hotelli päästää nykyisestä ruudusta (robo 22.12. 14.41: aitauksen sisäruutu ei käy);
//   jos sellaista ei ole, hahmo pysyy paikallaan. Kävely on sama sendWalkUpdate kuin pelaajan omalla klikkauksella.
// Hotellin kävelysäännöt (Habbo-Daybreak 63afa375): leveyshaku pelaajan ruudusta.
const ASKEL = 1.1;      // PluginManager.java:105 pathfinder.step.maximum.height (ylös; alas saa pudota: pathfinder.step.allow.falling = 1)
const SULJETTU = 40;    // RoomObjectEventHandler.ts SURFACE_BLOCKED_HEIGHT: pinoamisen estävä ruutu saapuu korkeutena 64
const kavelykartta = () => {
  const hm = e.getFurnitureStackingHeightMap(huone), wg = e.getLegacyWallGeometry(huone), h = e.objectEventHandler; if (!hm || !wg) return null;
  // ei käveltävät kalusteet (palvelimen allow_walk, mm. aita, eläin, sänky, arkku): ruutu on kiinni, jos sellainen ylettyy pinnan tasolle
  const esteet = new Map();
  for (const k of kaikkiKalusteet()) {
    if (mallista(k.o, 'furniture_allow_walk') !== 0) continue;
    const L = k.o.getLocation(), ylin = L.z + (Number(mallista(k.o, 'furniture_server_height')) || 0);
    for (const r of k.ruudut) { const a = r.x + ',' + r.y; if (!(esteet.get(a) >= ylin)) esteet.set(a, ylin); }
  }
  const muisti = new Map();
  return (x, y) => {   // ruudun pinnan korkeus, tai null kun ruutuun ei voi kävellä
    const a = x + ',' + y; let z = muisti.get(a); if (z !== undefined) return z;
    z = null;
    if (x >= 0 && y >= 0 && x < hm.width && y < hm.height && wg.isRoomTile(x, y) && !hm.isStackingBlocked(x, y)) {
      const k = Number(hm.getTileHeight(x, y)) || 0;
      if (k < SULJETTU && !(esteet.get(a) >= k - 1 / 256) && !(h && typeof h.isSurfaceTileOpen === 'function' && h.isSurfaceTileOpen(huone, x, y) === false)) z = k;   // 1/256: korkeuskartan tarkkuus (HeightMapMessageComposer)
    }
    muisti.set(a, z); return z;
  };
};
// Kaikki ruudut, joihin ruudusta p pääsee: [x, y, z]. Vinoon vain, jos toinen sivuruuduista on auki (AdjacentTileFinder.isBlockedDiagonal).
const tavoitettavat = (p, avoin) => {
  const jono = [[p.x, p.y, p.z]], nahty = new Set([p.x + ',' + p.y]);
  for (let n = 0; n < jono.length; n++) {
    const [x, y, z] = jono[n];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const i = x + dx, j = y + dy, a = i + ',' + j; if (nahty.has(a)) continue;
      const k = avoin(i, j); if (k === null || k - z > ASKEL) continue;
      if (dx && dy && avoin(i, y) === null && avoin(x, j) === null) continue;
      nahty.add(a); jono.push([i, j, k]);
    }
  }
  return jono;
};
// vieressa: vain kohteen viereiset ruudut (ilman sitä kauempikin kelpaa, kunhan yltää).
const kavelyRuutu = (k, matka, vieressa) => {
  const S = window.MC5SIM, p = oma(), avoin = S && p && kavelykartta(); if (!avoin) return null;
  const sx = k.sx || 1, sy = k.sy || 1, varatut = new Set(); let paras = null;
  for (const o of e.getRoomObjects(huone, 100) || []) { const L = o && o.id !== p.i && o.getLocation && o.getLocation(); if (L) varatut.add(Math.round(L.x) + ',' + Math.round(L.y)); }   // toisen hahmon ruutuun ei pääse
  for (const [x, y] of tavoitettavat(p, avoin)) {
    const z = avoin(x, y), vieri = Math.max(k.x - x - 0.5, x + 0.5 - (k.x + sx), k.y - y - 0.5, y + 0.5 - (k.y + sy));
    if (z === null || vieri <= 0 || (vieressa && vieri > 1) || varatut.has(x + ',' + y) || S.etaisyys({ x, y, z }, k) > S.YLTYY[matka]) continue;   // vieri <= 0: kohteen oma ruutu
    const q = { x, y, vieri: Math.ceil(vieri), oma: Math.hypot(x - p.x, y - p.y) };
    if (!paras || q.vieri < paras.vieri || (q.vieri === paras.vieri && q.oma < paras.oma)) paras = q;
  }
  return paras && { x: paras.x, y: paras.y };
};
const liianKaukana = (k, matka) => ({ niele: true, ilmanKavelya: () => ilmoita('Too far away'), teko: () => {   // ilmanKavelya: 3D:n hiiri ei kävelytä
  ilmoita('Too far away');
  const q = kavelyRuutu(k, matka), h = e.objectEventHandler;
  if (q && h && typeof h.sendWalkUpdate === 'function') h.sendWalkUpdate(q.x, q.y);
} });
// Klikkaus kalusteen läpi (B1063, robo 23.12.: sänky vei kaukaiseen ruutuun). Hotelli (main-live RoomObjectEventHandler.ts handleMoveTargetFurni)
//   etsii kalusteen takaa ruudun, johon pääsee, ja jos sitä ei ole, klikkaus jää huoneen pohjalattialle (handleClickOnTile). Täällä maa on
//   palikoista korkeudella 7, joten pohjalattian ruutu samassa kohdassa kuvaa on aivan muualla. Sänky ei kelpaa hotellille koskaan: palvelin
//   ei lähetä sille kävelykorkeutta (Habbo-Daybreak HabboItem.java serializeFloorData: vain allowWalk ja allowSit), vaikka siihen saa mennä.
// Sänky: palvelin vie minkä tahansa sen ruudun klikkauksen tyynylle (MoveAvatarMessageEvent.java handleLay), jos tyynyn viereen pääsee.
const sangylle = k => {
  const p = oma(), avoin = p && kavelykartta(); if (!avoin) return null;
  if (k.ruudut.some(r => r.x === p.x && r.y === p.y)) return { x: p.x, y: p.y };   // jo sängyllä
  const vieri = ([x, y]) => Math.max(Math.abs(x - k.x), Math.abs(y - k.y)) === 1 && !(x !== k.x && y !== k.y && avoin(x, k.y) === null && avoin(k.x, y) === null);
  return tavoitettavat(p, avoin).some(vieri) ? { x: k.x, y: k.y } : null;
};
// Kalusteelle tai pelissä asetetulle esineelle klikkauksen ruutu: sänky itse, muuten viereinen ruutu, johon pääsee, tai null.
const esineenRuutu = k => (k.luokka && lajiKalusteelle(k) === 'sanky' && sangylle(k)) || kavelyRuutu(k, 'kaytto', true);
{
  const h = e.objectEventHandler;
  if (h && typeof h.handleMoveTargetFurni === 'function' && typeof e.getRoomObjectCategoryForType === 'function') {
    const alku = h.handleMoveTargetFurni;
    // true = klikkaus on käsitelty, hotelli ei tarjoa sitä pohjalattialle. Valinta, kalustekortti ja muut klikkauksen teot jäävät hotellille.
    const kaare = function (h1, ev, ...muut) {
      const s = istunto();
      if (suljettu || h1 !== huone || !ev || ev.altKey || ev.ctrlKey || ev.shiftKey || e.moveBlocked || e.isDecorating || !s || s.isSpectator) return alku.call(this, h1, ev, ...muut);
      const laji = e.getRoomObjectCategoryForType(ev.objectType), o = laji === 10 || (laji === 100 && ev.objectId < 0) ? e.getRoomObject(huone, ev.objectId, laji) : null;
      let k = null;
      if (o && laji === 10) {
        if (mallista(o, 'furniture_allow_walk') !== 0 && alku.call(this, h1, ev, ...muut)) return true;   // käveltävä pinta: hotellin oma valinta
        k = kaluste(o);
      } else if (o) {   // pelissä asetettu työpöytä tai uuni on oman näkymän hahmo-olio (1167-piirto.js)
        const L = o.getLocation(); k = (tila.asetetut || []).find(q => q.x === Math.round(L.x) && q.y === Math.round(L.y) && Math.abs(q.z - L.z) < 0.01) || null;
      }
      if (!k) return alku.call(this, h1, ev, ...muut);
      const q = esineenRuutu(k), p = oma();
      if (q && !(p && p.x === q.x && p.y === q.y)) this.sendWalkUpdate(q.x, q.y);
      return true;
    };
    h.handleMoveTargetFurni = kaare;
    siivoukset.push(() => { if (h.handleMoveTargetFurni === kaare) h.handleMoveTargetFurni = alku; });
  }
}
const siirtaa = () => { try { const h = e.objectEventHandler; return !!(h && h.getSelectedRoomObjectData && h.getSelectedRoomObjectData(huone)); } catch (x) { return false; } };
const peliklikkaus = ev => ev.target && ev.target === kanvas() && !ev.shiftKey && !ev.ctrlKey && !ev.altKey && !ev.metaKey && !e.isDecorating && !siirtaa();
const kohde = ev => {
  const p = oma(); if (!p) return null;
  const k = { p, oma: omaTila, tila, liittynyt: !!omaTila.liittynyt };
  // tapa (kun tapahtumalla on nappi): 'isku' = vasen nappi (lyö, louhi), 'kaytto' = oikea (aseta, käytä), puuttuu = kumpikin.
  //   ev.nappi on hiirellä 0 tai 2 (2D ja 3D); sormella sitä ei ole, joten sille kaikki käyvät.
  for (const t of tarjoajat) { let r = null; try { r = t.kohde(ev, k); } catch (x) { merkitse({ tarjoajaVirhe: t.nimi, x: String(x && x.message || x) }); } if (r && !(ev.nappi === 0 && r.tapa === 'kaytto') && !(ev.nappi === 2 && r.tapa === 'isku')) { r.nimi = t.nimi; return r; } }
  return null;
};
// Kohde suoraan (3D): sama vaiheistus kuin hiirellä, kutsuja ajaa palautetun olion alas / ylos / peru / teko. nappi: 0, 2 tai puuttuu (sormi).
const suoraKohde = (kohde3d, nappi) => (e.isDecorating || siirtaa() ? null : kohde({ kohde3d, nappi }));
let odottaa = null, kosketus = false, nipistys = false;
// Hiiren oikea nappi 2D:ssä (käytä ja aseta). Luetaan mousedown/mouseup-tapahtumista: toinen nappi toisen ollessa pohjassa ei tee
//   pointerdown-tapahtumaa. Kun peli käyttää painalluksen, hotelli ei saa sitä eikä contextmenua (main-live SurfaceWalkMenuView avaisi
//   siitä kävelyvalikon sängyn tai soihdun päälle).
let oikea = null, valikkoNielty = false;
const oikeaKlikki = ev => {
  if (ev.type === 'mousedown') {
    if (oikea && oikea.peru) oikea.peru();
    oikea = null; valikkoNielty = false;
    if (!peliklikkaus(ev)) return;
    ev.nappi = 2;
    const r = kohde(ev); if (!r || !r.niele) return;
    oikea = r; valikkoNielty = true;
    ev.stopImmediatePropagation();
    if (r.alas && !r.teko) r.alas();   // jousen jännitys
    return;
  }
  if (!oikea) return;
  const q = oikea; oikea = null;
  ev.stopImmediatePropagation();
  if (ev.target !== kanvas()) { if (q.peru) q.peru(); return; }
  if (q.teko) q.teko(); else if (q.ylos) q.ylos();
};
const klikki = ev => {
  if (ev.type === 'contextmenu') { if (valikkoNielty) { valikkoNielty = false; ev.preventDefault(); ev.stopImmediatePropagation(); } return; }
  if (ev.button === 2 && (ev.type === 'mousedown' || ev.type === 'mouseup')) { oikeaKlikki(ev); return; }
  if (ev.type === 'pointerdown') valikkoNielty = false;
  if (ev.type === 'pointercancel' && oikea) { if (oikea.peru) oikea.peru(); oikea = null; }
  if (ev.type === 'touchstart') { if (ev.touches && ev.touches.length >= 2) nipistys = true; return; }
  if (ev.type === 'touchend') { if (kosketus && odottaa && odottaa.niele && !nipistys) ev.stopImmediatePropagation(); return; }
  if (ev.type === 'pointercancel') { if (odottaa && odottaa.peru) odottaa.peru(); odottaa = null; kosketus = false; return; }
  const kanvaksella = !!ev.target && ev.target === kanvas();
  if (ev.type === 'pointerdown') {
    if (ev.isPrimary === false) return;
    odottaa = null; kosketus = nipistys = false;
    if (ev.button !== 0 || !peliklikkaus(ev)) return;
    if (ev.pointerType === 'mouse') ev.nappi = 0;
    odottaa = kohde(ev); kosketus = !!(ev.pointerType && ev.pointerType !== 'mouse');
    if (odottaa && odottaa.alas) odottaa.alas();   // painallus pohjassa -tekojen alku (louhinta)
    return;
  }
  if (!odottaa) return;
  if (!kanvaksella) { if (ev.type === 'pointerup' || ev.type === 'click') { if (odottaa.peru) odottaa.peru(); odottaa = null; kosketus = false; } return; }
  if (ev.type === 'pointerup') { if (odottaa.ylos) odottaa.ylos(); return; }
  if (e._activeRoomWasDragged) { if (ev.type === 'click') { if (odottaa.peru) odottaa.peru(); odottaa = null; kosketus = false; } return; }
  if (odottaa.niele && (kosketus || ev.type === 'click')) { ev.preventDefault(); ev.stopImmediatePropagation(); }
  if (ev.type === 'click') { const q = odottaa; odottaa = null; kosketus = false; if (q.teko) q.teko(); }
};
const TAPAHTUMAT = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'contextmenu', 'pointercancel', 'touchstart', 'touchend'];
for (const t of TAPAHTUMAT) addEventListener(t, klikki, true);

// ---- hotellin kalustekortti (Siirrä, Käännä, Poimi) pois pelin ajaksi (robon pelitesti 22.12.): liittyneen omassa näkymässä huoneen kalusteet
//   merkitään valinta estetyiksi. main-live DarkUI IsFurnitureSelectionDisabled.ts (hooks/rooms/useRoom.ts SELECTED): kortti ei aukea, klikkaus
//   ja kävely toimivat ennallaan (moderaattorilla ja kalustevalitsimesta kortti aukeaa yhä). Ei liittyneenä, rakennustilassa ja purettaessa palautetaan.
const VALINTA_ESTO = 'furniture_selection_disabled';   // Nitro_Render_V3 RoomObjectVariable.FURNITURE_SELECTION_DISABLED
const estetytKalusteet = new Map();   // kalusteolio -> aiempi arvo
let estoLuettu = 0;
const palautaValinnat = () => { for (const [o, v] of estetytKalusteet) { try { o.model.setValue(VALINTA_ESTO, v); } catch (x) {} } estetytKalusteet.clear(); estoLuettu = 0; };
const suojaaValinta = () => {
  if (!omaTila.liittynyt || e.isDecorating) { if (estetytKalusteet.size) palautaValinnat(); return; }
  if (Date.now() - estoLuettu < ASETUS.kalusteMuistiMs) return;
  estoLuettu = Date.now();
  for (const o of e.getRoomObjects(huone, 10) || []) {
    const m = o && o.model; if (!m || typeof m.setValue !== 'function') continue;
    const v = m.getValue(VALINTA_ESTO); if (v === 1) continue;
    estetytKalusteet.set(o, v || 0); m.setValue(VALINTA_ESTO, 1);
  }
};
on('oma', suojaaValinta);

// ---- selaimen lisäosat pois pelin syötteiden päältä (22.12.: rulla laski hahmon maan sisään eikä peli saanut sitä, nuolet teleporttasivat).
//   Kun pelaaja on liittynyt tai 3D on auki, lisäosan oma kytkin käännetään pois; sen jälkeen (myös purettaessa) palautetaan aiempi arvo.
//   Lisäosa voi latautua vasta pelin aikana (kehys huomaa sen) tai puuttua. Jos käyttäjä kääntää kytkimen itse takaisin, sitä ei yliajeta.
const LISAOSAKYTKIMET = [['__kuplaNuoliliike', 'paalla'], ['__kt', 'teleportMode']];   // nuoliliike: rulla, nuolet, PageUp/Down · superkyvyt: nuolet teleporttina
const sammutetut = new Map();   // lisäosan olio -> [kytkin, aiempi arvo]
const palautaLisaosat = () => { for (const [o, [k, v]] of sammutetut) { try { if (o[k] === false) o[k] = v; } catch (x) {} } sammutetut.clear(); };
const syotePelille = () => {
  if (suljettu || !(omaTila.liittynyt || (window.mc3d && window.mc3d.nakyma))) { if (sammutetut.size) palautaLisaosat(); return; }
  for (const [nimi, k] of LISAOSAKYTKIMET) {
    const o = window[nimi]; if (!o || sammutetut.has(o)) continue;
    sammutetut.set(o, [k, o[k]]); o[k] = false;
  }
};
on('oma', syotePelille);
on('3d', syotePelille);

// ---- kehys: sijainti, vaihe ja 'kehys'-tapahtuma muille moduuleille
const kehys = () => {
  karttaTick();
  suojaaValinta();
  syotePelille();
  if (yhteysTila === 'yksin' && !yksin && (omaTila.liittynyt || jonossa)) aloitaYksin();
  sijaintiTick();
  const v = vaihe();
  if (v.nimi !== edellinenVaihe) { edellinenVaihe = v.nimi; emit('vaihe', v); merkitse({ vaihe: v.nimi }); }
  emit('kehys', v);
};
ajastimet.push(setInterval(kehys, ASETUS.kehysMs));

const lopetaPeli = () => { if (kanava && (omaTila.liittynyt || liittymassa !== null)) laheta({ laji: 'poistu' }); };

const pois = () => {
  if (suljettu) return;
  suljettu = true;
  palautaValinnat();
  palautaLisaosat();
  for (const f of siivoukset.splice(0).reverse()) { try { f(); } catch (x) {} }
  for (const a of ajastimet) { clearInterval(a); clearTimeout(a); }
  for (const a of tyot.values()) clearTimeout(a);
  tyot.clear();
  // Huoneesta lähtö (ei skriptin uudelleenlataus, v4 1167.js:n sama ehto): kerro palvelimelle, että pelaaja lopetti pelin.
  //   Client (RoomEngine.onRoomSessionEvent ENDED) asettaa activeRoomId = -1 ennen removeRoomInstancea, jonka moottori on käärinyt;
  //   huoneen vaihto ja hotellinäkymä kulkevat samaa reittiä.
  //   Sivun päivitys (F5) ja verkkokatko eivät ole lopetus: palvelin merkitsee vain yhteyden poikki, ja pelaaja jatkaa samasta (orkku 22.12.).
  if (Number(e.activeRoomId) !== HUONE) lopetaPeli();
  lopetaYksin(); if (kanava) kanava.sulje(); kanava = null;
  for (const t of TAPAHTUMAT) removeEventListener(t, klikki, true);
  for (const d of ilmoitukset) d.remove();
  if (uiJuuri) uiJuuri.remove();
  kuuntelijat.clear(); tarjoajat.length = 0;
  if (window.mc5 === api) delete window.mc5;
  if (window.mc1167 === yhteensopiva) delete window.mc1167;
};

const api = window.mc5 = {
  versio: 5, asetus: ASETUS, paikat: PAIKAT, luokat: LUOKAT, malmit: MALMIT, loki, pois,
  on, emit, laheta,
  tila: () => tila, oma: () => omaTila, omaId, omaPelaaja: oma, pelaajat, liittynyt: () => !!omaTila.liittynyt,
  yhteys: () => yhteysTila, nyt, vaihe,
  klikki: { lisaa: lisaaTarjoaja, kohde: suoraKohde }, kavelykartta,
  kanvas, kanvasPiste, laatikko, laatikkoNaytolla, osuu, paallimmainen, klikatut, ruutuNaytolla, vierella, yltaa, liianKaukana, vektori,
  kalusteet, kartta, karttaValmis: () => karttaMuisti, mittaus, rakennaKartta: () => { karttaMuisti = null; return kartta(); },
  ilmoita, ui, siivous: fn => { siivoukset.push(fn); },
};
// v4-yhteensopivuus: 1167-taivas.js lukee vaiheen window.mc1167.phase():sta (myös aamuhypyn)
const yhteensopiva = window.mc1167 = {
  phase: () => Object.assign(vaihe(), { clockSynced: Number.isFinite(ero), offsetMs: Number.isFinite(ero) ? Math.round(ero) : 0, skippedMs: (tila.aika && tila.aika.s) || 0, forced: !!pakotettu, yhteys: yhteysTila }),
  force: n => { pakotettu = kierto().some(([k]) => k === n) ? n : null; kehys(); return yhteensopiva.phase(); },
  tila: () => JSON.parse(JSON.stringify({ tila, oma: omaTila, yhteys: yhteysTila })),
  log: loki,
};

// Osat (piirto, äänet, HUD, reppu) rekisteröivät käynnistysfunktionsa window.mc5Osat-olioon: moottori päivittää vain muuttuneen
//   tiedoston, joten uusi ydin käynnistää ne itse uudelleen (vanha ydin pysäytti ne siivouksessaan).
for (const [nimi, kaynnista] of Object.entries(window.mc5Osat || {})) { try { kaynnista(); } catch (x) { merkitse({ osaVirhe: nimi, x: String(x && x.message || x) }); } }
yhdista();
kehys();
return pois;
