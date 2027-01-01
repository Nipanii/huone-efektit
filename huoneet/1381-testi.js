// Huone 1369: testitilan synteettiset pelaajat vain omassa näkymässä.
// Palvelin (kupla-squid.js) lähettää testipelaajat tilaviestin pelaajat-listassa (botti: true).
// Tämä skripti luo, liikuttaa ja poistaa ne huoneen moottorissa tavallisina hahmoina
// tunnusalueella < -10000000, jotta client ohittaa ne klikkauksissa ja infotaulussa
// (sama tapa kuin huoneet/1161-naytos.js) eivätkä ne törmää 1369-veri.js:n apuhahmoihin (-960001).
// Ei paketteja hotellin palvelimelle. Palauttaa siivousfunktion.
'use strict';
const AS = (typeof window !== 'undefined' && window.squidAsetukset && typeof kupla !== 'undefined' && kupla && kupla.roomId && window.squidAsetukset[Number(kupla.roomId())]) || {}; // huonekohtaiset luvut (esim. 1381-asetukset.js)
const HUONE = AS.huone || 1369;
const w = window;
const e = w.NitroDevTools && w.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== HUONE) return () => {};
if (w.squid1369Testi && typeof w.squid1369Testi.pois === 'function') w.squid1369Testi.pois();

const VERSIO = '1369-testi-3';
const ID_ALKU = -13690001; // Oma alue: erillään oikeista (>= 0), 1369-veri.js (-960001) ja 1161-naytos.js (-19161161)
const OLETUS_FIGURE = 'hr-115-42.hd-180-1.ch-255-1208.lg-275-1208.sh-290-62';
const KAVELY_PITO_MS = 200; // tilaviestejä tulee noin 100 ms välein, välillä myöhässä
// Viestit tulevat epätasaisin välein. Siksi reitti kuljetaan omaa tahtia, yksi ruutu askeleen ajassa kuten palvelimella,
// ja vähän jäljessä, ettei myöhästynyt viesti pysäytä kävelyä (omistaja 1.1.2027 19:19: "liike vähän nykii kun botit kulkee").
const ASKEL_MS = 500;
const PUSKURI_MS = 200;
const JONO_MAX_MS = 1500; // tätä enemmän jäljessä (välilehti oli piilossa): suoraan perille
const HYPPY_RAJA = 5; // Jos etäisyys uuteen paikkaan ylittää tämän (esim. palautus lähtöön), siirrytään suoraan
// Elekoodit samat kuin huoneet/1369-peli.js (ELE_NIMET / EXPRESSION_MAP) ja AvatarAction.ts.
const ELE_KOODIT = {
  heilutus: 1,
  suukko: 2,
  nauru: 3,
  itku: 4,
  hyppy: 6,
  kunnioitus: 7,
  '67': 67,
};

let suljettu = false;
let seuraavaId = ID_ALKU;
let V = null;
let rafId = 0;
let ajastinId = 0;

const botit = new Map();          // palvelimen pelaaja-id -> bottitieto
const objectIdKartta = new Map(); // huoneen objectId -> bottitieto

const haeV = () => {
  if (V) return V;
  try {
    const o = (e.getRoomObjects(HUONE, 100) || [])[0] || (e.getRoomObjects(HUONE, 10) || [])[0];
    if (o && typeof o.getLocation === 'function') V = o.getLocation().constructor;
  } catch (err) {}
  return V || function Vec3(x, y, z) { this.x = x; this.y = y; this.z = z || 0; };
};

const korkeus = (x, y) => {
  try {
    const m = typeof e.getFurnitureStackingHeightMap === 'function' ? e.getFurnitureStackingHeightMap(HUONE) : null;
    if (m && typeof m.getTileHeight === 'function') return Number(m.getTileHeight(Math.round(x), Math.round(y))) || 0;
  } catch (err) {}
  return 0;
};

const suuntaKulkusuunnasta = (dx, dy, varasuunta) => {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.hypot(dx, dy) < 1e-3) {
    return ((Number(varasuunta) || 0) % 8 + 8) % 8;
  }
  return (Math.round(Math.atan2(dx, -dy) / (Math.PI / 4)) + 8) % 8;
};

const poistaBotti = (id) => {
  const b = botit.get(id);
  if (!b) return;
  botit.delete(id);
  objectIdKartta.delete(b.objectId);
  try {
    if (e.getRoomObject(HUONE, b.objectId, 100)) {
      e.removeRoomObjectUser(HUONE, b.objectId);
    }
  } catch (err) {}
};

const pysaytaSilmukka = () => {
  if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
  rafId = 0;
  if (ajastinId) clearTimeout(ajastinId);
  ajastinId = 0;
};

const piirraBotti = (b, x, y, asento, suunta, eleNimi = '') => {
  const Vec = haeV();
  const h = korkeus(x, y);
  const z = h < 2 ? h : 0; // TV:n tai muurin päällä oleva ruutu ei nosta bottia ilmaan
  const aste = ((Number(suunta) || 0) % 8 + 8) % 8 * 45;
  const o = e.getRoomObject(HUONE, b.objectId, 100);
  if (!o) {
    if (typeof e.addRoomObjectUser !== 'function') return;
    if (!e.addRoomObjectUser(HUONE, b.objectId, new Vec(x, y, z), new Vec(aste), aste, 1, b.figure)) return;
    b.piirretty = { figure: b.figure + '|' + b.sex, paikka: '', asento: 'std', tanssi: 0, ele: 0 };
  }
  const vanha = b.piirretty || (b.piirretty = { figure: '', paikka: '', asento: 'std', tanssi: 0, ele: 0 });
  const fAvain = b.figure + '|' + b.sex;
  if (vanha.figure !== fAvain && typeof e.updateRoomObjectUserFigure === 'function') {
    e.updateRoomObjectUserFigure(HUONE, b.objectId, b.figure, b.sex);
    vanha.figure = fAvain;
  }
  const paikka = x.toFixed(3) + ',' + y.toFixed(3) + ',' + z.toFixed(2) + ',' + aste;
  if (vanha.paikka !== paikka && typeof e.updateRoomObjectUserLocation === 'function') {
    e.updateRoomObjectUserLocation(HUONE, b.objectId, new Vec(x, y, z), null, false, 0, new Vec(aste), aste, true, false, 16);
    vanha.paikka = paikka;
  }
  if (vanha.asento !== asento && typeof e.updateRoomObjectUserPosture === 'function') {
    e.updateRoomObjectUserPosture(HUONE, b.objectId, asento, '');
    vanha.asento = asento;
  }
  if (typeof e.updateRoomObjectUserAction === 'function') {
    const tanssiArvo = (asento !== 'lay' && eleNimi === 'tanssi') ? (b.tanssi || 1) : 0; // palvelin arpoo maalissa juhlivalle tanssin 1-4
    const eleArvo = (asento !== 'lay' && Object.prototype.hasOwnProperty.call(ELE_KOODIT, eleNimi)) ? ELE_KOODIT[eleNimi] : 0;
    if (vanha.tanssi !== tanssiArvo) {
      // Yhtä aikaa luotujen hahmojen kuvalaskurit käyvät samassa tahdissa: sama tanssi näytti peilikuvalta (omistaja 1.1.2027 06:48).
      const hahmonObj = tanssiArvo && e.getRoomObject(HUONE, b.objectId, 100);
      const kuva = hahmonObj && hahmonObj.visualization && hahmonObj.visualization._avatarImage;
      if (kuva && typeof kuva.updateAnimationByFrames === 'function') kuva.updateAnimationByFrames(1 + Math.floor(Math.random() * 40));
      e.updateRoomObjectUserAction(HUONE, b.objectId, 'figure_dance', tanssiArvo);
      vanha.tanssi = tanssiArvo;
    }
    if (vanha.ele !== eleArvo) {
      e.updateRoomObjectUserAction(HUONE, b.objectId, 'figure_expression', eleArvo);
      vanha.ele = eleArvo;
    }
  }
  b.x = x;
  b.y = y;
  b.asento = asento;
  b.d = ((Number(suunta) || 0) % 8 + 8) % 8;
};

const jaljella = (b) => b.jono.reduce((s, q) => s + q.ms, 0) - b.kuljettu;
const kuljeta = (b, nyt) => {
  let dt = nyt - b.edMs;
  b.edMs = nyt;
  if (!b.jono.length || nyt < b.lahtoMs) return;
  const jaa = jaljella(b);
  if (jaa > JONO_MAX_MS) dt = jaa;
  else if (jaa > 2 * PUSKURI_MS) dt *= Math.min(2, 1 + (jaa - 2 * PUSKURI_MS) / 1000); // jäljessä: kiritään huomaamatta
  else if (jaa < PUSKURI_MS / 2) dt *= 0.9; // puskuri loppumassa: hidastetaan huomaamatta, ettei kävely seisahdu
  b.kuljettu += dt;
  while (b.jono.length && b.kuljettu >= b.jono[0].ms) {
    const q = b.jono.shift();
    b.kuljettu -= q.ms;
    b.x = q.tx;
    b.y = q.ty;
    b.tavoiteD = q.d;
  }
  const q = b.jono[0];
  if (!q) {
    b.kuljettu = 0;
    b.perillaMs = nyt;
    return;
  }
  b.x = q.px + (q.tx - q.px) * b.kuljettu / q.ms;
  b.y = q.py + (q.ty - q.py) * b.kuljettu / q.ms;
  b.tavoiteD = q.d;
};

const askel = () => {
  rafId = 0;
  ajastinId = 0;
  if (suljettu || !botit.size) return;
  const nyt = Date.now();
  let liikkuvia = false;
  for (const b of botit.values()) {
    if (!b.liikkuu) continue;
    kuljeta(b, nyt);
    // Kävelyasento pysyy tilaviestien välin yli: jokainen vaihto std <-> mv nollaisi askelkuvan ja hahmo liukuisi.
    const kavelee = (b.jono.length > 0 && nyt >= b.lahtoMs) || nyt - b.perillaMs < KAVELY_PITO_MS;
    piirraBotti(b, b.x, b.y, kavelee ? 'mv' : 'std', b.tavoiteD, b.ele);
    if (kavelee) liikkuvia = true;
    else if (!b.jono.length) b.liikkuu = false;
    else liikkuvia = true; // lähtö odottaa puskuria
  }
  if (liikkuvia && !suljettu) kaynnistaSilmukka();
};

const kaynnistaSilmukka = () => {
  if (suljettu || rafId || ajastinId) return;
  if (typeof requestAnimationFrame === 'function') {
    rafId = requestAnimationFrame(askel);
  } else {
    ajastinId = setTimeout(askel, 16);
  }
};

const paivita = (tila) => {
  if (suljettu) return;
  const lista = tila && Array.isArray(tila.pelaajat)
    ? tila.pelaajat.filter((p) => p && p.botti === true)
    : [];
  const nyt = Date.now();
  const nahty = new Set();
  let liikkuvia = false;

  for (const p of lista) {
    const id = Number(p.id);
    if (!Number.isFinite(id)) continue;
    nahty.add(id);
    const tx = Number(p.x) || 0;
    const ty = Number(p.y) || 0;
    const td = Number.isFinite(Number(p.d)) ? Number(p.d) : 0;
    const figure = typeof p.figure === 'string' && p.figure ? p.figure : OLETUS_FIGURE;
    const sex = p.sex === 'F' ? 'F' : 'M';
    // Ampuja näkee botin huoneessa pystyssä uusintaan asti, kiikarissa maassa (omistaja 1.1.2027 05:57 ja 19:45).
    const maassa = window.squid1369Peli && window.squid1369Peli._kiikarissaMaassa, ennestaan = botit.get(id);
    const makaa = Boolean(p.makaa) && !(maassa && ennestaan && maassa.has(ennestaan.objectId));
    const ele = (!makaa && typeof p.ele === 'string') ? p.ele : '';
    const nimi = p.nimi ? String(p.nimi) : `Testi-${id}`;

    let b = botit.get(id);
    if (!b) {
      const objectId = seuraavaId--;
      b = {
        id,
        objectId,
        nimi,
        figure,
        sex,
        ele,
        x: tx,
        y: ty,
        tx,
        ty,
        jono: [], // kuljettavat pätkät: { px, py, tx, ty, d, ms }
        kuljettu: 0,
        lahtoMs: 0,
        edMs: nyt,
        perillaMs: 0,
        d: td,
        tavoiteD: td,
        makaa,
        asento: makaa ? 'lay' : 'std',
        liikkuu: false,
        piirretty: null,
      };
      botit.set(id, b);
      objectIdKartta.set(objectId, b);
      piirraBotti(b, tx, ty, b.asento, td, ele);
    } else {
      const matka = Math.hypot(tx - b.tx, ty - b.ty);
      b.nimi = nimi;
      b.figure = figure;
      b.sex = sex;
      b.ele = ele;
      b.tanssi = Number.isInteger(p.tanssi) && p.tanssi >= 1 && p.tanssi <= 4 ? p.tanssi : 1;
      b.makaa = makaa;
      if (matka < 1e-3 && b.liikkuu && !makaa) {
        // Sama paikka uudelleen kesken kävelyn: silmukka lopettaa kävelyn itse.
      } else if (matka > HYPPY_RAJA || makaa || matka < 1e-3) {
        b.jono.length = 0;
        b.kuljettu = 0;
        b.tx = tx;
        b.ty = ty;
        b.tavoiteD = td;
        b.liikkuu = false;
        piirraBotti(b, tx, ty, makaa ? 'lay' : 'std', td, ele);
      } else {
        if (!b.jono.length) {
          b.lahtoMs = nyt - b.perillaMs < KAVELY_PITO_MS ? nyt : nyt + PUSKURI_MS; // kesken kävelyn jatketaan heti
          b.edMs = nyt;
        }
        b.jono.push({
          px: b.tx, py: b.ty, tx, ty,
          d: suuntaKulkusuunnasta(tx - b.tx, ty - b.ty, td),
          ms: Math.max(Math.abs(tx - b.tx), Math.abs(ty - b.ty)) * ASKEL_MS,
        });
        b.tx = tx;
        b.ty = ty;
        b.liikkuu = true;
        liikkuvia = true;
      }
    }
  }

  for (const id of [...botit.keys()]) {
    if (!nahty.has(id)) poistaBotti(id);
  }

  if (liikkuvia) kaynnistaSilmukka();
  else if (!botit.size) pysaytaSilmukka();
};

const onBotti = (objectId) => objectIdKartta.has(Number(objectId));

const tiedot = (objectId) => {
  const b = objectIdKartta.get(Number(objectId));
  if (!b) return null;
  return {
    roomIndex: b.objectId,
    webID: b.objectId,
    name: b.nimi,
    figure: b.figure,
    sex: b.sex,
    type: 3,
  };
};

const tyhjenna = () => {
  pysaytaSilmukka();
  for (const id of [...botit.keys()]) poistaBotti(id);
  objectIdKartta.clear();
};

const pois = () => {
  if (suljettu) return;
  suljettu = true;
  tyhjenna();
  if (w.squid1369Testi === api) delete w.squid1369Testi;
};

const api = w.squid1369Testi = {
  versio: VERSIO,
  paivita,
  onBotti,
  tiedot,
  tyhjenna,
  maara: () => botit.size,
  idt: () => [...objectIdKartta.keys()],
  pois,
};

return pois;
