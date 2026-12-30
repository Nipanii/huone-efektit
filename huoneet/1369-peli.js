// Huone 1369: pysähdyspelin huoneskripti.
//   Kaikilla: viestirivi ruudun yläreunassa (vain paikallinen, ei paketteja).
//   Vain ohjaajan clientissä: ohjain-syke, eleiden tunnistus, ampumajono, iso rike ja !lopeta.
// Peruspeli on huoneen skriptilaatikossa ja toimii ilman ohjaajaa ($ohjain laskee nollaan 5 sekunnissa).
//
// Paketit: 7099 [1, maski, huone] ennen ensimmäistä 7012/7016:ta, 7012 [kohde, id] -> 7111 muuttujien arvot,
// 7016 [kohde, id, muuttuja, arvo, 0] kirjoittaa muuttujan (kohde -10 huone, 1 pelaaja, 0 esine).
// Eleet: RoomUnitDanceParser, RoomUnitExpressionParser, RoomUnitStatusParser, AvatarAction (EXPRESSION_MAP).

const HUONE = 1369;
const KAT_LATTIA = 10;
const KAT_HAHMOT = 100;
const OHJAAJAT = [245, 282];                  // userId:t tärkeysjärjestyksessä; ensimmäinen huoneessa oleva ohjaa
const OHJAAJA_ID = OHJAAJAT[0];               // ensisijainen ohjaaja (yhteensopivuus)
const LOPETA_SALLITUT = new Set(OHJAAJAT);    // userId:t, joiden !lopeta päättää pelin

// Muuttujat (luku 1)
const VAR_VAIHE = 'room:2100002364';    // 0 seis, 1 odottaa ampumista, 2 vihreä, 3 punainen
const VAR_JALJELLA = 'room:2100002365';
const VAR_AIKA = 'room:2100002366';     // tikkejä, 0,5 s
const VAR_OHJAIN = 'room:2100003722';
const VAR_MUKANA = 'room:2100002369';
const VAR_MERKITTY = 'room:2100003514';
const VAR_TEKO = 'room:2100003097';

// Alueet ja esineet (luku 3)
const LAHTO = { xMin: 5, xMax: 23, yMin: 38, yMax: 40 };
const KENTTA = { xMin: 5, xMax: 23, yMin: 10, yMax: 37 };
const MAALI = { xMin: 5, xMax: 23, yMin: 8, yMax: 9 };
const PUDOTUS_RIVI = 43;
const PUDOTUS_X_MIN = 5;
const PUDOTUS_X_MAX = 23;

const NUKKE_ID = 1031889;     // ruutu 13,5 (tila 0 vihreä, 1 punainen)
const KELLO_ID = 1031920;
const KELLO_TYPE_ID = 3645;
const KELLO_X = 6;
const KELLO_Y = 5;
const SNIPERIT = [1031897, 1031900, 1031901, 1031902, 1031904, 1031905, 1031921, 1031922];
const SNIPERI_LEPO = 6;
const SNIPERI_AMP = 8;

// Ajoitus ja isot rikkeet (ehdotukset kp:lle, vakioina alussa)
const OHJAIN_ARVO = 10;
const OHJAIN_VALI_MS = 2000;
const OHJAIN_ODOTUS_MS = 6000;                // ylittää $ohjain-sykkeen 5 s vanhenemisen (varapelaaja odottaa ennen ohjausta)
const UI_VALI_MS = 200;
const ARMO_MS = 1000;               // 1 s armo punaisen alusta
const SIIRTO_Y_VIIVE_MS = 180;
const TAHTAYS_MIN_MS = 1500;
const TAHTAYS_MAX_MS = 3500;
const TAUKO_MIN_MS = 500;
const TAUKO_MAX_MS = 1000;
const ISO_RIKE_TEKO_RAJA = 4;       // $teko kasvoi vähintään 4 merkitsemisen jälkeen
const ISO_RIKE_LISA_SNIPERIT = 3;   // 1 + 3 sniperiä samaan pelaajaan
const LOPETA_AIKA = 3;              // $aika := 3
const KYSELY_TIMEOUT_MS = 5000;
const KYSELY_VALI_MS = 250;         // palvelin ohittaa 7012:n, joka tulee alle noin 150 ms edellisestä (mitattu)
const KIRJOITUS_VALI_MS = 220;      // sama raja 7016:lla: 120 ms välein yli puolet katosi, 200 ms välein kaikki menivät (mitattu)
const KERUU_MAX_MS = 5000;          // vastaamatta jäänyt pelaaja ei pidätä ampumajonoa tätä pidempään
const UUSINTA_MS = 1500;            // laatikko poistaa merkinnän riviltä 43 omalla 0,5 s tikillään
const VIESTI_MS = 5000;             // maali- ja aikaviestin näyttöaika
const MAALI_VIIVE_MS = 1500;
const LASKENTA_S = 30;                // lähtölaskennan pituus sekunteina (sama kuin laatikon --laskenta-s)
const KELLO_SEIS_MS = 2500;         // käynnissä oleva kello ei seiso LASKENTA_S:ssä näin kauan

// Äänet (kaikille pelaajille, ei paketteja)
const AANI_AVAIN = 's1369.mykka';
const NUKKE_AANI_URL = '';          // nuken vihreän ajan äänitiedoston osoite (tyhjä = ei ääntä)
const LAUKAUS_S = 0.24;             // laukausäänen kesto s
const KAANNOS_S = 0.14;             // oman kääntymisäänen kesto s

// Elekoodit: AvatarAction.ts:16,54 (1 wave, 2 blow, 3 laugh, 7 respect, 67 six-seven)
const ELE_NIMET = {
  1: 'heilutus',
  2: 'suukko',
  3: 'nauru',
  7: 'kunnioitus',
  67: '67',
};

// ---- Puhdas logiikka (ei sivuvaikutuksia, testattavissa nodella)

const onkoOhjaaja = (userId) => OHJAAJAT.includes(Number(userId));

const valitseOhjaaja = (paikallaUserIdt, ohjaajat = OHJAAJAT) => {
  const joukko = new Set(Array.from(paikallaUserIdt || [], Number));
  for (const id of ohjaajat) {
    if (joukko.has(Number(id))) return Number(id);
  }
  return null;
};

const luoPelaajanAlue = (x, y) => {
  const rx = Math.round(x);
  const ry = Math.round(y);
  if (rx >= LAHTO.xMin && rx <= LAHTO.xMax && ry >= LAHTO.yMin && ry <= LAHTO.yMax) return 'lahto';
  if (rx >= KENTTA.xMin && rx <= KENTTA.xMax && ry >= KENTTA.yMin && ry <= KENTTA.yMax) return 'kentta';
  if (rx >= MAALI.xMin && rx <= MAALI.xMax && ry >= MAALI.yMin && ry <= MAALI.yMax) return 'maali';
  return 'muu';
};

// Pelin tila päätellään kellosta, koska vain ohjaaja saa lukea muuttujat. Alussa kello hyppää LASKENTA_S -> 120,
// pelin aikana se laskee 1/s, ja lopussa laatikko asettaa sen takaisin LASKENTA_S:ään.
const luoViestiTila = () => ({ seis: true, varma: false, seisAt: -Infinity, kello: null, kelloAt: 0, alue: null, viesti: '', viestiAsti: 0 });

const paivitaViesti = (t, { kello, alue, nyt }) => {
  // viimeisen pelaajan maali päättää pelin jo ennen kuin hahmo ehtii näkyä maalissa
  const seisEnnen = t.seis;
  if (kello !== null) {
    // kesken tullut ei voi pelkästä luvusta 0-30 tietää, onko se laskenta vai pelin loppu
    if (kello >= LASKENTA_S || (t.kello !== null && kello > t.kello)) t.varma = true;
    if (kello !== t.kello) {
      if (kello > LASKENTA_S && (t.kello === null || kello > t.kello)) {
        if (t.kello !== null) {
          t.viesti = '';
          t.viestiAsti = 0;
        } else if (alue !== null && alue !== 'maali') {
          t.viesti = 'Olet mukana.';
          t.viestiAsti = nyt + VIESTI_MS;
        }
        t.seis = false;
      } else if (!t.seis && t.kello !== null) {
        const aikaLoppu = kello === 0 || (t.kello <= 1 && kello === LASKENTA_S);
        if (aikaLoppu && t.kello > 0 && (alue === 'kentta' || alue === 'lahto')) { t.viesti = 'Aika loppui.'; t.viestiAsti = nyt + VIESTI_MS; }
        if (kello <= LASKENTA_S && (kello > t.kello || (kello === LASKENTA_S && t.kello > LASKENTA_S + 2))) t.seis = true;
      }
      t.kello = kello;
      t.kelloAt = nyt;
    } else if (!t.seis && kello === LASKENTA_S && nyt - t.kelloAt > KELLO_SEIS_MS) {
      t.seis = true;
    }
  }
  if (t.seis && !seisEnnen) t.seisAt = nyt;
  if ((!t.seis || nyt - t.seisAt < MAALI_VIIVE_MS) && t.alue === 'kentta' && alue === 'maali') { t.viesti = 'Pääsit maaliin.'; t.viestiAsti = nyt + VIESTI_MS; }
  t.alue = alue;

  if (t.viesti && nyt < t.viestiAsti) return t.viesti;
  if (!t.seis || alue === null) return '';
  if (t.kello === null || !t.varma || t.kello > LASKENTA_S) return '';
  const n = Math.ceil(t.kello);
  if (t.kello === LASKENTA_S) return alue !== 'lahto' ? 'Kävele lähtöalueelle, peli alkaa itse' : `Peli alkaa ${n} s`;
  if (alue !== 'lahto' && alue !== 'maali') return `Peli alkaa ${n} s, palaa lähtöalueelle`;
  return `Peli alkaa ${n} s`;
};

const onkoLopetaKomento = (viesti, puhujaId, vaihe) => {
  if (vaihe === 0 || vaihe == null) return false;
  if (typeof viesti !== 'string' || viesti.trim().toLowerCase() !== '!lopeta') return false;
  return LOPETA_SALLITUT.has(Number(puhujaId));
};

const onkoIsoRike = ({ tekoAlku = 0, tekoNyt = 0, tanssii = false, raja = ISO_RIKE_TEKO_RAJA }) =>
  Boolean(tanssii) || ((tekoNyt - tekoAlku) >= raja);

const luoEleMuisti = () => ({
  tanssi: new Map(), // unitId -> danceId
  asento: new Map(), // unitId -> 'std' | 'sit' | 'lay'
});

const tulkkaaEle = (parser, muisti) => {
  const tulokset = [];
  if (!parser) return tulokset;

  // RoomUnitDanceParser.ts:5-6,26-34 (unitId, danceId)
  if (typeof parser.danceId === 'number' && typeof parser.unitId === 'number') {
    const ed = muisti.tanssi.get(parser.unitId) || 0;
    muisti.tanssi.set(parser.unitId, parser.danceId);
    if (parser.danceId > 0 && parser.danceId !== ed) {
      tulokset.push({ unitId: parser.unitId, ele: 'tanssi' });
    }
    return tulokset;
  }

  // RoomUnitExpressionParser.ts:5-6,26-34 (unitId, expression)
  if (typeof parser.expression === 'number' && typeof parser.unitId === 'number') {
    if (Object.prototype.hasOwnProperty.call(ELE_NIMET, parser.expression)) {
      tulokset.push({ unitId: parser.unitId, ele: ELE_NIMET[parser.expression] });
    }
    return tulokset;
  }

  // RoomUnitStatusParser.ts:96-123, RoomUnitStatusMessage.ts:17,36-39,96-99,
  // RoomUnitStatusAction.ts:12-20, RoomMessageHandler.ts:2369-2373
  if (Array.isArray(parser.statuses)) {
    for (const st of parser.statuses) {
      if (!st || typeof st.id !== 'number') continue;
      const actions = Array.isArray(st.actions) ? st.actions : [];
      let onSign = false;
      let onSit = false;
      let onLay = false;
      let vainEiAsento = actions.length > 0;
      for (const a of actions) {
        const k = a && a.action;
        if (k === 'sign') {
          onSign = true;
        } else if (k === 'sit') {
          onSit = true;
          vainEiAsento = false;
        } else if (k === 'lay') {
          onLay = true;
          vainEiAsento = false;
        } else if (k === 'gst' || k === 'flatctrl' || k === 'trd') {
          // ei muuta asentoa
        } else if (k) {
          vainEiAsento = false;
        }
      }
      if (onSign) {
        tulokset.push({ unitId: st.id, ele: 'kyltti' });
      }
      if (actions.length === 0 || !vainEiAsento) {
        const ed = muisti.asento.get(st.id) || 'std';
        const uusi = onSit ? 'sit' : onLay ? 'lay' : 'std';
        muisti.asento.set(st.id, uusi);
        if (uusi !== ed) {
          if (uusi === 'sit') tulokset.push({ unitId: st.id, ele: 'istuminen' });
          else if (uusi === 'lay') tulokset.push({ unitId: st.id, ele: 'makuu' });
          else if ((ed === 'sit' || ed === 'lay') && uusi === 'std') {
            tulokset.push({ unitId: st.id, ele: 'nousu' });
          }
        }
      }
    }
    return tulokset;
  }

  // Puhe (RoomUnitChatParser) ja tuntemattomat parserit eivät laukaise eleitä.
  return tulokset;
};

const valitseSniperit = (maara, edellinen, sniperit = SNIPERIT, rnd = Math.random) => {
  const lista = Array.isArray(sniperit) ? sniperit : SNIPERIT;
  if (!lista.length || maara <= 0) return [];
  const ehdokkaat = (lista.length > 1 && edellinen != null)
    ? lista.filter((id) => id !== edellinen)
    : lista.slice();
  const valitut = [];
  const jaljella = ehdokkaat.slice();
  while (valitut.length < maara && jaljella.length > 0) {
    const idx = Math.min(jaljella.length - 1, Math.floor(rnd() * jaljella.length));
    valitut.push(jaljella.splice(idx, 1)[0]);
  }
  if (valitut.length < maara && edellinen != null && !valitut.includes(edellinen) && lista.includes(edellinen)) {
    valitut.push(edellinen);
  }
  return valitut;
};

// Oma sarake, jos rivin 43 ruutu on vapaa (silloin riittää yksi siirto), muuten lähin vapaa sarake.
const valitsePudotusX = (omaX, varatut) => {
  const alku = Math.max(PUDOTUS_X_MIN, Math.min(PUDOTUS_X_MAX, Math.round(omaX)));
  for (let d = 0; d <= PUDOTUS_X_MAX - PUDOTUS_X_MIN; d++) {
    for (const x of [alku + d, alku - d]) {
      if (x >= PUDOTUS_X_MIN && x <= PUDOTUS_X_MAX && !varatut.has(x)) return x;
    }
  }
  return alku;
};

const ajaAmpumajono = async (kohteet, opts) => {
  const {
    sniperit = SNIPERIT,
    rnd = Math.random,
    odota = (ms) => new Promise((r) => setTimeout(r, ms)),
    asetaSniperi,
    siirraPelaajaX,
    siirraPelaajaY,
    onPaikalla,
    onPeruttu,
    lueTanssi,
    pudotusX = () => null,          // null = oma sarake, vain y kirjoitetaan
    kirjoituksetMenneet = async () => {},
    alkuEdellinen = null,
    tahtaysMinMs = TAHTAYS_MIN_MS,
    tahtaysMaxMs = TAHTAYS_MAX_MS,
    taukoMinMs = TAUKO_MIN_MS,
    taukoMaxMs = TAUKO_MAX_MS,
    isoRikeLisa = ISO_RIKE_LISA_SNIPERIT,
    isoRikeTekoRaja = ISO_RIKE_TEKO_RAJA,
    siirtoYViiveMs = SIIRTO_Y_VIIVE_MS,
  } = opts || {};

  let edellinen = alkuEdellinen;
  let ammutut = 0;
  let ohitetut = 0;

  for (let i = 0; i < kohteet.length; i++) {
    if (onPeruttu && onPeruttu()) break;
    const k = kohteet[i];
    if (!onPaikalla || !onPaikalla(k.roomIndex)) {
      ohitetut++;
      continue;
    }

    const tanssii = lueTanssi ? Boolean(lueTanssi(k.roomIndex)) : Boolean(k.tanssii);
    const iso = onkoIsoRike({
      tekoAlku: k.tekoAlku || 0,
      tekoNyt: k.tekoNyt || 0,
      tanssii,
      raja: isoRikeTekoRaja,
    });
    const maara = iso ? (1 + isoRikeLisa) : 1;
    const valitut = valitseSniperit(maara, edellinen, sniperit, rnd);
    if (valitut.length) edellinen = valitut[0];

    for (const sid of valitut) asetaSniperi(sid, SNIPERI_AMP);

    const tahtaysMs = tahtaysMinMs + Math.round(rnd() * (tahtaysMaxMs - tahtaysMinMs));
    await odota(tahtaysMs);

    if (onPeruttu && onPeruttu()) {
      for (const sid of valitut) asetaSniperi(sid, SNIPERI_LEPO);
      break;
    }

    if (!onPaikalla(k.roomIndex)) {
      for (const sid of valitut) asetaSniperi(sid, SNIPERI_LEPO);
      ohitetut++;
      continue;
    }

    const x = pudotusX(k.roomIndex);
    if (x !== null) {
      siirraPelaajaX(k.roomIndex, x);
      await odota(siirtoYViiveMs);
    }

    if (onPaikalla(k.roomIndex) && !(onPeruttu && onPeruttu())) {
      siirraPelaajaY(k.roomIndex, PUDOTUS_RIVI);
    }

    for (const sid of valitut) asetaSniperi(sid, SNIPERI_LEPO);
    ammutut++;
    await kirjoituksetMenneet();     // sniperit lepoon ennen seuraavaa tähtäystä

    if (i < kohteet.length - 1 && !(onPeruttu && onPeruttu())) {
      const taukoMs = taukoMinMs + Math.round(rnd() * (taukoMaxMs - taukoMinMs));
      await odota(taukoMs);
    }
  }

  return { edellinen, ammutut, ohitetut };
};

const lueMuuttuja = (values, id) => {
  if (!Array.isArray(values)) return null;
  const r = values.find((x) => x && x.id === id);
  return r ? Number(r.value) : null;
};

// Node-testien vienti (selaimessa module ei ole määritelty)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    HUONE,
    OHJAAJAT,
    OHJAAJA_ID,
    OHJAIN_ODOTUS_MS,
    VAR_VAIHE,
    VAR_JALJELLA,
    VAR_AIKA,
    VAR_OHJAIN,
    VAR_MUKANA,
    VAR_MERKITTY,
    VAR_TEKO,
    LAHTO,
    KENTTA,
    MAALI,
    PUDOTUS_RIVI,
    PUDOTUS_X_MIN,
    PUDOTUS_X_MAX,
    NUKKE_ID,
    KELLO_ID,
    SNIPERIT,
    SNIPERI_LEPO,
    SNIPERI_AMP,
    OHJAIN_ARVO,
    ARMO_MS,
    ISO_RIKE_TEKO_RAJA,
    ISO_RIKE_LISA_SNIPERIT,
    LOPETA_AIKA,
    LASKENTA_S,
    AANI_AVAIN,
    NUKKE_AANI_URL,
    ELE_NIMET,
    onkoOhjaaja,
    valitseOhjaaja,
    luoPelaajanAlue,
    luoViestiTila,
    paivitaViesti,
    onkoLopetaKomento,
    onkoIsoRike,
    luoEleMuisti,
    tulkkaaEle,
    valitseSniperit,
    valitsePudotusX,
    ajaAmpumajono,
    lueMuuttuja,
  };
  return () => {};
}

// ---- Selainajon alustus

const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId) || 0);
if (!e || huone !== HUONE) return () => {};

if (window.squid1369Peli && typeof window.squid1369Peli.pois === 'function') {
  try { window.squid1369Peli.pois(); } catch (err) {}
}

// Kertaluonteinen kävelylukon avaus (clientin aluevalinta voi jäädä päälle huoneen vaihtuessa).
if (e.moveBlocked) {
  try {
    if (e.areaSelectionManager && typeof e.areaSelectionManager.deactivate === 'function') {
      e.areaSelectionManager.deactivate();
    }
  } catch (err) {}
  e.moveBlocked = false;
}

const dv = (o, k) => {
  const d = o && Object.getOwnPropertyDescriptor(o, k);
  return d && !d.get ? d.value : undefined;
};
const istunto = () => {
  const sm = dv(e, '_roomSessionManager');
  return sm && sm.getSession && sm.getSession(huone);
};
const omaId = () => Number((dv(e, '_sessionDataManager') || {})._userId || 0);
const omaIndeksi = () => {
  const s = istunto();
  const i = s && s.ownRoomIndex;
  if (i != null && i >= 0) return i;
  const ud = s && s.userDataManager;
  const id = omaId();
  if (!ud || !ud.getUserDataByIndex || !id) return null;
  for (const o of e.getRoomObjects(huone, KAT_HAHMOT) || []) {
    const u = o && ud.getUserDataByIndex(o.id);
    if (o.type === 'user' && u && Number(u.webID) === id) {
      return o.id;
    }
  }
  return null;
};
const omaHahmo = () => {
  const i = omaIndeksi();
  return i == null ? null : e.getRoomObject(huone, i, KAT_HAHMOT);
};
const yhteys = () => {
  const nahty = new Set();
  let c = null;
  const etsi = (o, d) => {
    if (!o || c || d > 4 || typeof o !== 'object' || nahty.has(o)) return;
    nahty.add(o);
    if (Object.getOwnPropertyDescriptor(o, '_cryptoState')) { c = o; return; }
    for (const k of Object.getOwnPropertyNames(o)) {
      const de = Object.getOwnPropertyDescriptor(o, k);
      if (de && !de.get && de.value && typeof de.value === 'object') etsi(de.value, d + 1);
    }
  };
  etsi(dv(e, '_roomSessionManager'), 0);
  return c;
};
const haeKayttajaId = (roomIndex) => {
  const s = istunto();
  const ud = s && s.userDataManager;
  const u = ud && ud.getUserDataByIndex && ud.getUserDataByIndex(roomIndex);
  return u ? Number(u.webID) : 0;
};
const haePelaajat = () => {
  const out = [];
  for (const o of e.getRoomObjects(huone, KAT_HAHMOT) || []) {
    if (!o || o.id < 0 || String(o.type) !== 'user') continue;
    out.push(o);
  }
  return out;
};
const onPaikalla = (roomIndex) => {
  for (const o of e.getRoomObjects(huone, KAT_HAHMOT) || []) {
    if (o && o.id === roomIndex && String(o.type) === 'user') return true;
  }
  return false;
};
const lueEsineTila = (o) => {
  if (!o) return null;
  if (typeof o.getState === 'function') {
    const s = Number(o.getState(0));
    if (Number.isFinite(s)) return s;
  }
  if (o.model && typeof o.model.getValue === 'function') {
    const d = o.model.getValue('furniture_data');
    if (typeof d === 'string' && d.trim() !== '') {
      const n = Number(d);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
};
const etsiKello = () => {
  const suora = e.getRoomObject(huone, KELLO_ID, KAT_LATTIA);
  if (suora) return suora;
  for (const o of e.getRoomObjects(huone, KAT_LATTIA) || []) {
    if (!o || !o.model || typeof o.model.getValue !== 'function') continue;
    if (Number(o.model.getValue('furniture_type_id')) !== KELLO_TYPE_ID) continue;
    const l = typeof o.getLocation === 'function' ? o.getLocation() : null;
    if (l && Math.round(l.x) === KELLO_X && Math.round(l.y) === KELLO_Y) return o;
  }
  return null;
};

const omaUserId = omaId();
const omaSija = OHJAAJAT.indexOf(omaUserId);
const voiOhjata = omaSija >= 0;
const paremmatOhjaajat = voiOhjata ? OHJAAJAT.slice(0, omaSija) : [];
let onOhjaaja = false;
let parempiPoissaAlkoiAt = 0;
let ohjausKerta = 0;
let odottaaSeuraavaaVaihetta = false;
let ohitettuVaihe = null;
const aktiivisetSniperit = new Set();
let paalla = true;
const loki = [];
const ajastimet = new Set();
const odota = (ms) => new Promise((resolve) => {
  const id = setTimeout(() => {
    ajastimet.delete(id);
    resolve();
  }, ms);
  ajastimet.add(id);
});

// ---- 2a. Viestirivi ruudun yläreunassa (kaikilla, vain paikallista)

let ui = null;
const viestiTila = luoViestiTila();
let viimViesti = '';

const luoUi = () => {
  if (ui || typeof document === 'undefined' || !document.body) return ui;
  const d = document.createElement('div');
  d.setAttribute('data-squid1369', 'viestirivi');
  d.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:99998;pointer-events:none;'
    + 'padding:6px 14px;border-radius:6px;background:rgba(0,0,0,0.68);color:#fff;'
    + 'font:600 14px/1.3 sans-serif;text-align:center;display:none;';
  document.body.appendChild(d);
  ui = d;
  return ui;
};

const paivitaUi = () => {
  if (!paalla) return;
  const oma = omaHahmo();
  const l = oma && typeof oma.getLocation === 'function' ? oma.getLocation() : null;
  const teksti = paivitaViesti(viestiTila, {
    kello: lueEsineTila(etsiKello()),
    alue: l ? luoPelaajanAlue(l.x, l.y) : null,
    nyt: Date.now(),
  });
  paivitaAanet();                 // vasta tässä: tarvitsee tiedon, onko peli käynnissä
  if (teksti === viimViesti) return;
  const el = luoUi();
  if (!el) return;
  el.textContent = teksti;
  el.style.display = teksti ? 'block' : 'none';
  viimViesti = teksti;
};

// ---- 2b. Ohjaajan tila ja paketit (vain ohjaajan client)

let koukkuYhteys = null;
let koukkuOma = null;
let koukkuAlkup = null;
let capabilitiesLahetetty = false;
const jono = [];                  // roomIndexit, joiden muuttujat kysytään seuraavaksi
const kyselyt = new Map();        // 'kohde:id' -> lähetysaika; näiden vastaukset ovat meidän
let vuoroHuone = true;

let vaihe = null;
let nukkeEdellinen = null;
let punainenAlkoiAt = 0;

const eleMuisti = luoEleMuisti();
const odottavatEleet = new Map(); // roomIndex -> eleitä, jotka lisätään $teko:on, kun sen arvo on luettu
const tekoAlussa = new Map();     // roomIndex -> $teko punaisen alussa
let edellinenSniperi = null;
let ammuntaKaynnissa = false;
let ammuntaAika = 0;
let ammuntaLoppui = 0;
let keruu = null;                 // vaihe 1: { alkoi, saatu: Map(roomIndex -> { merkitty, teko }) }
const ammuttu = new Map();        // roomIndex -> montako kertaa ammuttu tässä vaiheessa 1
let luovutettu = false;           // siirto ei tehoa: laatikko siirtää merkityt itse

const laheta = (header, body, pakko = false) => {
  if (!onOhjaaja && !pakko) return false;
  const c = yhteys();
  if (!c || typeof c.sendRawPacket !== 'function') return false;
  if (!capabilitiesLahetetty) {
    c.sendRawPacket(7099, [1, 524287, HUONE], 'h1369');
    capabilitiesLahetetty = true;
  }
  c.sendRawPacket(header, body, 'h1369');
  return true;
};

// Kirjoitukset lähtevät jonosta KIRJOITUS_VALI_MS välein. Palautukset menevät loppuun myös pois()/luovutuksen jälkeen.
const kirjoitukset = [];
let kirjoitusKaynnissa = false;
let kirjoitusAjastin = 0;
const pumppaaKirjoitukset = () => {
  kirjoitusAjastin = 0;
  const alkio = kirjoitukset.shift();
  kirjoitusKaynnissa = Boolean(alkio);
  if (!alkio) return;
  if (Number(e.activeRoomId) === HUONE && laheta(7016, alkio.body, Boolean(alkio.palautus))) {
    if (alkio.body[0] === 0 && alkio.body[2] === 'internal:0:@state') {
      if (alkio.body[3] === SNIPERI_AMP) aktiivisetSniperit.add(alkio.body[1]);
      else if (alkio.body[3] === SNIPERI_LEPO) aktiivisetSniperit.delete(alkio.body[1]);
    }
  }
  kirjoitusAjastin = setTimeout(pumppaaKirjoitukset, KIRJOITUS_VALI_MS);
};
const kirjoitaMuuttuja = (kohde, id, muuttuja, arvo) => {
  if (!onOhjaaja) return;
  kirjoitukset.push({ body: [kohde, id, muuttuja, arvo, 0], palautus: false });
  if (!kirjoitusKaynnissa) pumppaaKirjoitukset();
};

const asetaSniperi = (furniId, tila) =>
  kirjoitaMuuttuja(0, furniId, 'internal:0:@state', tila);

const keraaPalautettavatSniperit = () => {
  const palautettavat = new Set(aktiivisetSniperit);
  for (const sid of SNIPERIT) {
    const t = lueEsineTila(e.getRoomObject(huone, sid, KAT_LATTIA));
    if (t !== null && t !== SNIPERI_LEPO) palautettavat.add(sid);
  }
  return [...palautettavat];
};

// Sniperit, jotka ovat jääneet tähtäämään (esim. sivu suljettiin kesken), palautetaan lepoon.
const palautaSniperit = () => {
  for (const sid of keraaPalautettavatSniperit()) {
    asetaSniperi(sid, SNIPERI_LEPO);
  }
};

const kysyPelaaja = (roomIndex) => { if (!jono.includes(roomIndex)) jono.push(roomIndex); };

// Yksi kysely kerrallaan KYSELY_VALI_MS välein: pelaajat ja huone vuorotellen.
const lahetaKysely = () => {
  if (!paalla || !asennaKoukku()) return;
  const idx = !vuoroHuone && jono.length ? jono.shift() : null;
  vuoroHuone = idx !== null || !jono.length;
  const [kohde, id] = idx === null ? [-10, 0] : [1, idx];
  if (idx !== null && !onPaikalla(idx)) return;
  kyselyt.set(`${kohde}:${id}`, Date.now());
  laheta(7012, [kohde, id]);
};

const kasitteleEleet = (parser) => {
  if (!onOhjaaja) return;
  const eleet = tulkkaaEle(parser, eleMuisti);
  if (!eleet.length) return;
  if (odottaaSeuraavaaVaihetta || vaihe !== 3) return;
  const nukke = e.getRoomObject(huone, NUKKE_ID, KAT_LATTIA);
  if (lueEsineTila(nukke) !== 1) return;
  if (!punainenAlkoiAt || (Date.now() - punainenAlkoiAt) < ARMO_MS) return;

  for (const { unitId, ele } of eleet) {
    if (!onPaikalla(unitId)) continue;
    // arvo luetaan ensin: laatikko kasvattaa samaa muuttujaa askelista, ja vain kasvu pudottaa
    odottavatEleet.set(unitId, (odottavatEleet.get(unitId) || 0) + 1);
    kysyPelaaja(unitId);
    loki.push({ ele, unitId });
  }
};

const kaynnistaAmpumajono = (kohteet) => {
  if (!onOhjaaja || ammuntaKaynnissa || !kohteet.length) return;
  const kerta = ohjausKerta;
  ammuntaKaynnissa = true;
  ammuntaAika = Date.now();
  loki.push({ vaihe1: 'ampu', maara: kohteet.length });
  ajaAmpumajono(kohteet, {
    sniperit: SNIPERIT,
    odota,
    asetaSniperi,
    siirraPelaajaX: (idx, x) => kirjoitaMuuttuja(1, idx, 'internal:1:@position.x', x),
    siirraPelaajaY: (idx, y) => kirjoitaMuuttuja(1, idx, 'internal:1:@position.y', y),
    onPaikalla,
    onPeruttu: () => !paalla || !onOhjaaja || kerta !== ohjausKerta || vaihe !== 1,
    lueTanssi: (idx) => (eleMuisti.tanssi.get(idx) || 0) > 0,
    pudotusX: (idx) => {
      const varatut = new Set();
      let omaX = null;
      for (const o of e.getRoomObjects(huone, KAT_HAHMOT) || []) {
        const l = o && o.id >= 0 && o.getLocation();
        if (!l) continue;
        if (o.id === idx) omaX = Math.round(l.x);
        else if (Math.round(l.y) === PUDOTUS_RIVI) varatut.add(Math.round(l.x));
      }
      const x = omaX === null ? null : valitsePudotusX(omaX, varatut);
      return x === omaX ? null : x;
    },
    kirjoituksetMenneet: async () => { while (paalla && onOhjaaja && kerta === ohjausKerta && kirjoitusKaynnissa) await odota(50); },
    alkuEdellinen: edellinenSniperi,
  })
    .then((res) => {
      if (kerta !== ohjausKerta || !onOhjaaja) return;
      edellinenSniperi = res.edellinen;
      for (const k of kohteet) {
        const n = (ammuttu.get(k.roomIndex) || 0) + 1;
        ammuttu.set(k.roomIndex, n);
        if (n >= 2 && !luovutettu) {
          luovutettu = true;
          kirjoitaMuuttuja(-10, 0, VAR_OHJAIN, 0);
          loki.push({ vaihe1: 'luovutettu', roomIndex: k.roomIndex });
        }
      }
      loki.push({ vaihe1: 'valmis', ammutut: res.ammutut, ohitetut: res.ohitetut });
    })
    .catch((err) => {
      if (kerta !== ohjausKerta) return;
      loki.push({ vaihe1: 'virhe', err: String(err) });
    })
    .finally(() => {
      if (kerta !== ohjausKerta) return;
      ammuntaKaynnissa = false;
      keruu = null;   // jos vaihe 1 jatkuu, kysytään uudelleen, jäikö joku merkityksi
      ammuntaLoppui = Date.now();
    });
};

// Vaihe 1: kysytään kaikilta $merkitty ja $teko, ja kun vastaukset ovat koossa, ammutaan merkityt.
const hoidaVaihe1 = () => {
  if (odottaaSeuraavaaVaihetta || vaihe !== 1 || ammuntaKaynnissa || luovutettu) return;
  const nyt = Date.now();
  const paikalla = haePelaajat().map((o) => o.id);
  if (!keruu) {
    if (nyt - ammuntaLoppui < UUSINTA_MS) return;
    keruu = { alkoi: nyt, saatu: new Map() };
    for (const idx of paikalla) kysyPelaaja(idx);
    return;
  }
  const puuttuu = paikalla.filter((idx) => !keruu.saatu.has(idx));
  if (puuttuu.length && nyt - keruu.alkoi < Math.max(KERUU_MAX_MS, paikalla.length * KYSELY_VALI_MS * 3)) {
    for (const idx of puuttuu) {
      if (nyt - (kyselyt.get(`1:${idx}`) || 0) > 1000) kysyPelaaja(idx);
    }
    return;
  }
  const kohteet = [];
  for (const [idx, info] of keruu.saatu) {
    if (!(info.merkitty > 0) || !onPaikalla(idx)) continue;
    // $teko punaisen alussa + 1 = arvo merkintähetkellä (ensimmäinen teko merkitsee)
    const alku = tekoAlussa.has(idx) ? tekoAlussa.get(idx) + 1 : info.teko;
    kohteet.push({ roomIndex: idx, tekoAlku: alku, tekoNyt: info.teko });
  }
  keruu = null;
  if (kohteet.length) kaynnistaAmpumajono(kohteet);
};

const vaihdaVaihe = (uusi) => {
  if (odottaaSeuraavaaVaihetta) {
    if (ohitettuVaihe === null) {
      if (uusi === 0) {
        odottaaSeuraavaaVaihetta = false;
      } else {
        ohitettuVaihe = uusi;
        vaihe = uusi;
        loki.push({ vaihe: uusi, ohitettu: true, t: Date.now() });
        return;
      }
    } else {
      const jatkuvaVanha = (uusi === ohitettuVaihe) || (ohitettuVaihe === 3 && uusi === 1);
      if (jatkuvaVanha) {
        vaihe = uusi;
        return;
      }
      odottaaSeuraavaaVaihetta = false;
      ohitettuVaihe = null;
    }
  }
  const ed = vaihe;
  vaihe = uusi;
  if (uusi === ed) return;
  loki.push({ vaihe: uusi, t: Date.now() });
  if (uusi !== 1) {
    keruu = null;
    ammuttu.clear();
    luovutettu = false;
  }
  if (uusi === 3) {
    tekoAlussa.clear();
    odottavatEleet.clear();
    for (const o of haePelaajat()) kysyPelaaja(o.id);
  }
};

// Palauttaa false, kun vastaus on oman kyselyn (ei viedä clientin wired-valikolle).
const kasittele7111 = (p) => {
  const avain = `${p.type}:${p.objectId}`;
  const meille = Date.now() - (kyselyt.get(avain) || 0) < KYSELY_TIMEOUT_MS;
  if (p.type === -10) {
    const v = lueMuuttuja(p.values, VAR_VAIHE);
    if (v !== null) vaihdaVaihe(v);
  } else if (p.type === 1 && !odottaaSeuraavaaVaihetta) {
    const idx = p.objectId;
    const teko = lueMuuttuja(p.values, VAR_TEKO) || 0;
    if (vaihe === 3 && !tekoAlussa.has(idx)) tekoAlussa.set(idx, teko);
    if (keruu) keruu.saatu.set(idx, { merkitty: lueMuuttuja(p.values, VAR_MERKITTY) || 0, teko });
    const eleita = odottavatEleet.get(idx) || 0;
    if (eleita) {
      odottavatEleet.delete(idx);
      if (vaihe === 3) {
        kirjoitaMuuttuja(1, idx, VAR_TEKO, teko + eleita);
        loki.push({ teko: teko + eleita, unitId: idx });
      }
    }
  }
  if (meille) kyselyt.delete(avain);
  return !meille;
};

const asennaKoukku = () => {
  if (!onOhjaaja) return null;
  const c = yhteys();
  if (!c || typeof c.handleMessages !== 'function') return null;
  if (koukkuYhteys === c) return c;
  const alkup = c.handleMessages;
  const oma = function (...viestit) {
    try {
      viestit = viestit.filter((v) => {
        const p = v && v.parser;
        if (!p) return true;
        if (typeof p.message === 'string' && typeof p.roomIndex === 'number') {
          if (onkoLopetaKomento(p.message, haeKayttajaId(p.roomIndex), vaihe)) {
            kirjoitaMuuttuja(-10, 0, VAR_AIKA, LOPETA_AIKA);
            loki.push({ lopeta: p.roomIndex, vaihe });
          }
          return true;
        }
        if (Array.isArray(p.values) && Array.isArray(p.wiredIds)) {
          return kasittele7111(p);
        }
        kasitteleEleet(p);
        return true;
      });
      if (!viestit.length) return;
    } catch (err) {
      loki.push({ koukku: String(err) });
    }
    return alkup.apply(this, viestit);
  };
  c.handleMessages = oma;
  koukkuYhteys = c;
  koukkuOma = oma;
  koukkuAlkup = alkup;
  return c;
};

const paivitaNukke = () => {
  if (!onOhjaaja) return;
  const nukke = e.getRoomObject(huone, NUKKE_ID, KAT_LATTIA);
  const tila = lueEsineTila(nukke);
  if (tila === 1 && nukkeEdellinen !== 1) {
    punainenAlkoiAt = Date.now();
  } else if (tila !== 1) {
    punainenAlkoiAt = 0;
  }
  nukkeEdellinen = tila;
};

const lahetaOhjainSyke = () => {
  if (!onOhjaaja || !paalla) return;
  const oma = omaIndeksi();
  if (luovutettu) return;
  const muita = haePelaajat().some((o) => o.id !== oma);
  const kaynnissa = vaihe !== null && vaihe !== 0;
  if (muita || kaynnissa) {
    kirjoitaMuuttuja(-10, 0, VAR_OHJAIN, OHJAIN_ARVO);
  }
};

const poistaKoukku = () => {
  if (koukkuYhteys && koukkuYhteys.handleMessages === koukkuOma) {
    koukkuYhteys.handleMessages = koukkuAlkup;
  }
  koukkuYhteys = null;
  koukkuOma = null;
  koukkuAlkup = null;
};

const onParempiPaikalla = () => {
  if (!paremmatOhjaajat.length) return false;
  for (const o of haePelaajat()) {
    if (paremmatOhjaajat.includes(haeKayttajaId(o.id))) return true;
  }
  return false;
};

const nollaaOhjausMuisti = () => {
  jono.length = 0;
  kyselyt.clear();
  vuoroHuone = true;
  vaihe = null;
  nukkeEdellinen = null;
  punainenAlkoiAt = 0;
  eleMuisti.tanssi.clear();
  eleMuisti.asento.clear();
  odottavatEleet.clear();
  tekoAlussa.clear();
  edellinenSniperi = null;
  ammuntaKaynnissa = false;
  ammuntaAika = 0;
  ammuntaLoppui = 0;
  keruu = null;
  ammuttu.clear();
  luovutettu = false;
};

const otaOhjaus = (vaihdosta) => {
  if (onOhjaaja) return;
  ohjausKerta++;
  nollaaOhjausMuisti();
  odottaaSeuraavaaVaihetta = Boolean(vaihdosta);
  ohitettuVaihe = null;
  onOhjaaja = true;
  asennaKoukku();
  lahetaOhjainSyke();
  lahetaKysely();
  loki.push({ ohjaus: 'alkoi', userId: omaUserId, vaihdosta: Boolean(vaihdosta) });
};

const luovutaOhjaus = () => {
  if (!onOhjaaja) return;
  ohjausKerta++;
  // Tyhjennä odottava kirjoitusjono heti lähettämättä.
  kirjoitukset.length = 0;
  if (kirjoitusAjastin) {
    clearTimeout(kirjoitusAjastin);
    kirjoitusAjastin = 0;
  }
  kirjoitusKaynnissa = false;

  // Palauta tähtäävät sniperit lepoon ENNEN luovutusta.
  const palautettavat = keraaPalautettavatSniperit();
  aktiivisetSniperit.clear();
  for (const sid of palautettavat) {
    kirjoitukset.push({ body: [0, sid, 'internal:0:@state', SNIPERI_LEPO, 0], palautus: true });
  }
  if (kirjoitukset.length) pumppaaKirjoitukset();

  onOhjaaja = false;
  odottaaSeuraavaaVaihetta = false;
  ohitettuVaihe = null;
  nollaaOhjausMuisti();
  poistaKoukku();
  loki.push({ ohjaus: 'luovutti', userId: omaUserId });
};

const arvioiOhjaus = () => {
  if (!paalla || !voiOhjata) return;
  const nyt = Date.now();
  if (onParempiPaikalla()) {
    parempiPoissaAlkoiAt = 0;
    if (onOhjaaja) luovutaOhjaus();
    return;
  }
  if (onOhjaaja) return;
  if (!paremmatOhjaajat.length) {
    otaOhjaus(false);
    return;
  }
  if (!parempiPoissaAlkoiAt) {
    parempiPoissaAlkoiAt = nyt;
    return;
  }
  if (nyt - parempiPoissaAlkoiAt >= OHJAIN_ODOTUS_MS) {
    otaOhjaus(true);
  }
};

// ---- 2c. Mobiilikamera: RoomEngine.ts isMobileViewport ei seuraa omaa hahmoa mobiiliasettelussa.
// Sama ehto kuin RoomEngine.ts (isMobileViewport). Paikallaan seistessä pelaaja saa raahata näkymää vapaasti.

const onMobiili = () => (typeof window !== 'undefined')
  && (typeof window.matchMedia === 'function')
  && window.matchMedia('(max-width: 768px)').matches;

const kankaanKoko = (kangas) => {
  const sk = kangas.scale || 1;
  return [kangas._width || kangas.width / sk, kangas._height || kangas.height / sk];
};

const ruutuKohta = (pos) => {
  const kangas = typeof e.getRoomInstanceRenderingCanvas === 'function' ? e.getRoomInstanceRenderingCanvas(huone, 1) : null;
  const geo = typeof e.getRoomInstanceGeometry === 'function' ? e.getRoomInstanceGeometry(huone, 1) : null;
  const sp = geo && typeof geo.getScreenPosition === 'function' ? geo.getScreenPosition(pos) : null;
  if (!kangas || !sp) return null;
  const sk = kangas.scale || 1;
  return {
    x: sp.x * sk + kangas.width / 2 + kangas.screenOffsetX,
    y: sp.y * sk + kangas.height / 2 + kangas.screenOffsetY,
    kangas,
  };
};

let viimKameraSijainti = null;
let kameraRaf = 0;

const paivitaKamera = () => {
  if (!paalla || !onMobiili()) return;
  if (typeof e.getRoomInstanceRenderingCanvasOffset !== 'function' || typeof e.setRoomInstanceRenderingCanvasOffset !== 'function') return;
  const oma = omaHahmo();
  const l = oma && typeof oma.getLocation === 'function' ? oma.getLocation() : null;
  if (!l) return;
  const liikkui = !viimKameraSijainti
    || l.x !== viimKameraSijainti.x
    || l.y !== viimKameraSijainti.y
    || l.z !== viimKameraSijainti.z;
  if (!liikkui) return;
  const s = ruutuKohta(l);
  if (!s) return;
  const [W, H] = kankaanKoko(s.kangas);
  const o = e.getRoomInstanceRenderingCanvasOffset(huone, 1);
  if (!o) return;
  viimKameraSijainti = { x: l.x, y: l.y, z: l.z };
  const nx = Math.round(o.x + W / 2 - s.x);
  const ny = Math.round(o.y + H / 2 - s.y);
  if (nx !== o.x || ny !== o.y) {
    o.x = nx;
    o.y = ny;
    e.setRoomInstanceRenderingCanvasOffset(huone, 1, o);
  }
};

const kameraSilmukka = () => {
  kameraRaf = 0;
  if (!paalla) return;
  paivitaKamera();
  if (paalla && typeof requestAnimationFrame === 'function') {
    kameraRaf = requestAnimationFrame(kameraSilmukka);
  }
};

// ---- 2d. Äänet ja mykistysnappi (kaikilla, vain paikallista, ei paketteja)

const lueMykka = () => {
  try {
    return !!(window.localStorage && window.localStorage.getItem(AANI_AVAIN) === '1');
  } catch (err) {
    return false;
  }
};
const tallennaMykka = (arvo) => {
  try {
    if (window.localStorage) window.localStorage.setItem(AANI_AVAIN, arvo ? '1' : '0');
  } catch (err) {}
};

let mykka = lueMykka();
let ac = null;
let audioEstetty = false;
const aanet = new Set();
let nukkeAani = null;
let nukkeAaniPuuttuu = false;
let nukkeAaniEdellinen = null;
let nukkeSoi = false;
const sniperEdelliset = new Map();
let aaniNappi = null;
let aaniNappiMykka = null;

const sammutaSolmu = (solmu) => {
  aanet.delete(solmu);
  for (const osa of [solmu.src, solmu.osc]) {
    try { if (osa && typeof osa.stop === 'function') osa.stop(); } catch (err) {}
  }
  for (const osa of [solmu.src, solmu.osc, solmu.filter, solmu.gain]) {
    try { if (osa && typeof osa.disconnect === 'function') osa.disconnect(); } catch (err) {}
  }
};

const lopetaNukkeAani = () => {
  if (!nukkeAani) return;
  try { if (typeof nukkeAani.pause === 'function') nukkeAani.pause(); } catch (err) {}
  try { nukkeAani.currentTime = 0; } catch (err) {}
};

const sammutaAanet = () => {
  lopetaNukkeAani();
  for (const solmu of [...aanet]) sammutaSolmu(solmu);
};

const paivitaAaniNappi = () => {
  if (!aaniNappi || aaniNappiMykka === mykka) return;
  aaniNappiMykka = mykka;
  aaniNappi.textContent = mykka ? 'Äänet: pois' : 'Äänet: päällä';
  const teksti = mykka ? 'Äänet mykistetty, ota ääni käyttöön' : 'Mykistä äänet';
  aaniNappi.title = teksti;
  if (typeof aaniNappi.setAttribute === 'function') {
    aaniNappi.setAttribute('aria-label', teksti);
    aaniNappi.setAttribute('aria-pressed', mykka ? 'true' : 'false');
  }
  if (aaniNappi.style) aaniNappi.style.opacity = mykka ? '0.75' : '1';
};

const asetaMykka = (arvo) => {
  mykka = !!arvo;
  tallennaMykka(mykka);
  paivitaAaniNappi();
  if (mykka) sammutaAanet();
};

const estaaAaniKohdistus = (ev) => {
  if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
  if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
};
const vaihdaMykka = (ev) => {
  if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
  asetaMykka(!mykka);
};

const luoAaniNappi = () => {
  if (aaniNappi || typeof document === 'undefined' || !document.body) return aaniNappi;
  const nappi = document.createElement('button');
  nappi.type = 'button';
  nappi.className = 's1369-mykka';
  nappi.style.cssText = 'position:fixed;top:12px;left:12px;z-index:99998;pointer-events:auto;box-sizing:border-box;padding:5px 8px;border:1px solid #555;border-radius:6px;background:rgba(24,26,28,.88);color:#fff;font:13px Ubuntu,sans-serif;white-space:nowrap;cursor:pointer;';
  if (typeof nappi.addEventListener === 'function') {
    for (const t of ['pointerdown', 'mousedown', 'mouseup']) nappi.addEventListener(t, estaaAaniKohdistus);
    nappi.addEventListener('click', vaihdaMykka);
  }
  aaniNappi = nappi;
  aaniNappiMykka = null;
  paivitaAaniNappi();
  document.body.appendChild(nappi);
  return nappi;
};

const poistaAaniNappi = () => {
  if (!aaniNappi) return;
  if (typeof aaniNappi.removeEventListener === 'function') {
    for (const t of ['pointerdown', 'mousedown', 'mouseup']) aaniNappi.removeEventListener(t, estaaAaniKohdistus);
    aaniNappi.removeEventListener('click', vaihdaMykka);
  }
  if (typeof aaniNappi.remove === 'function') aaniNappi.remove();
  else if (aaniNappi.parentNode && typeof aaniNappi.parentNode.removeChild === 'function') aaniNappi.parentNode.removeChild(aaniNappi);
  aaniNappi = null;
  aaniNappiMykka = null;
};

const haeAudioContext = () => {
  if (purettuAani() || mykka || audioEstetty) return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    if (!ac) ac = new AC();
    if (ac.state === 'suspended' && typeof ac.resume === 'function') {
      const p = ac.resume();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
    return ac;
  } catch (err) {
    if (!ac) audioEstetty = true;
    return null;
  }
};
const purettuAani = () => !paalla;

const soitaLaukaus = () => {
  const ctx = haeAudioContext();
  if (!ctx) return;
  try {
    const t = Number(ctx.currentTime) || 0;
    const gain = ctx.createGain();
    if (gain.gain) {
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.32, t + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + LAUKAUS_S);
    }
    if (typeof gain.connect === 'function') gain.connect(ctx.destination);

    let src = null;
    let filter = null;
    if (typeof ctx.createBuffer === 'function' && typeof ctx.createBufferSource === 'function') {
      const sr = Number(ctx.sampleRate) || 22050;
      const pit = Math.max(1, Math.floor(sr * LAUKAUS_S));
      const buf = ctx.createBuffer(1, pit, sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < pit; i++) data[i] = (Math.random() * 2 - 1) * Math.exp((-i / pit) * 6);
      src = ctx.createBufferSource();
      src.buffer = buf;
      if (typeof ctx.createBiquadFilter === 'function') {
        filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        if (filter.frequency && filter.frequency.setValueAtTime) filter.frequency.setValueAtTime(950, t);
        if (filter.Q && filter.Q.setValueAtTime) filter.Q.setValueAtTime(0.7, t);
        if (typeof src.connect === 'function') src.connect(filter);
        if (typeof filter.connect === 'function') filter.connect(gain);
      } else if (typeof src.connect === 'function') {
        src.connect(gain);
      }
    }

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    if (osc.frequency && osc.frequency.setValueAtTime) osc.frequency.setValueAtTime(180, t);
    if (osc.frequency && osc.frequency.exponentialRampToValueAtTime) osc.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    if (typeof osc.connect === 'function') osc.connect(gain);

    const solmu = { src, osc, filter, gain };
    aanet.add(solmu);
    const loppu = () => sammutaSolmu(solmu);
    if (src) src.onended = loppu;
    else osc.onended = loppu;

    if (src && typeof src.start === 'function') src.start(t);
    if (typeof osc.start === 'function') osc.start(t);
    if (typeof osc.stop === 'function') osc.stop(t + 0.13);
    if (src && typeof src.stop === 'function') src.stop(t + LAUKAUS_S);
  } catch (err) {}
};

const soitaKaannos = () => {
  const ctx = haeAudioContext();
  if (!ctx) return;
  try {
    const t = Number(ctx.currentTime) || 0;
    const gain = ctx.createGain();
    if (gain.gain) {
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.16, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + KAANNOS_S);
    }
    if (typeof gain.connect === 'function') gain.connect(ctx.destination);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    if (osc.frequency && osc.frequency.setValueAtTime) osc.frequency.setValueAtTime(520, t);
    if (osc.frequency && osc.frequency.exponentialRampToValueAtTime) osc.frequency.exponentialRampToValueAtTime(240, t + KAANNOS_S);
    if (typeof osc.connect === 'function') osc.connect(gain);

    const solmu = { src: null, osc, filter: null, gain };
    aanet.add(solmu);
    osc.onended = () => sammutaSolmu(solmu);

    if (typeof osc.start === 'function') osc.start(t);
    if (typeof osc.stop === 'function') osc.stop(t + KAANNOS_S);
  } catch (err) {}
};

const aloitaNukkeAani = () => {
  if (!paalla || mykka || nukkeAaniPuuttuu || !NUKKE_AANI_URL) return;
  const AudioCtor = window.Audio;
  if (typeof AudioCtor !== 'function') return;
  try {
    if (!nukkeAani) {
      nukkeAani = new AudioCtor(NUKKE_AANI_URL);
      nukkeAani.loop = true;
      nukkeAani.preload = 'auto';
      nukkeAani.onerror = () => {
        nukkeAaniPuuttuu = true;
        lopetaNukkeAani();
      };
    }
    try { nukkeAani.currentTime = 0; } catch (err) {}
    const p = nukkeAani.play();
    if (p && typeof p.catch === 'function') {
      // keskeytetty tai selaimen estämä toisto (AbortError, NotAllowedError) saa yrittää seuraavalla vihreällä uudelleen
      p.catch((err) => {
        if (err && (err.name === 'AbortError' || err.name === 'NotAllowedError')) return;
        nukkeAaniPuuttuu = true;
        lopetaNukkeAani();
      });
    }
  } catch (err) {
    nukkeAaniPuuttuu = true;
    lopetaNukkeAani();
  }
};

const paivitaAanet = () => {
  if (!paalla) return;
  const nukke = e.getRoomObject(huone, NUKKE_ID, KAT_LATTIA);
  const nukkeTila = lueEsineTila(nukke);
  if (nukkeTila !== null) {
    // Nuken ääni soi vain pelin vihreällä. Pelien välissä nukke on valmiiksi vihreä, joten pelin
    // ensimmäisellä vihreällä nuken tila ei vaihdu: siksi katsotaan myös, onko peli käynnissä.
    const soi = nukkeTila === 0 && !viestiTila.seis;
    if (soi && !nukkeSoi) aloitaNukkeAani();
    else if (!soi && nukkeSoi) lopetaNukkeAani();
    nukkeSoi = soi;
    if (nukkeAaniEdellinen === 0 && nukkeTila === 1) soitaKaannos();
    nukkeAaniEdellinen = nukkeTila;
  }

  for (const sid of SNIPERIT) {
    const t = lueEsineTila(e.getRoomObject(huone, sid, KAT_LATTIA));
    if (t === null) continue;
    const ed = sniperEdelliset.get(sid);
    sniperEdelliset.set(sid, t);
    if (ed !== undefined && ed !== SNIPERI_AMP && t === SNIPERI_AMP) {
      soitaLaukaus();
    }
  }
};

// ---- Ajastimet

const uiAjastin = setInterval(paivitaUi, UI_VALI_MS);
let ohjainAjastin = 0;
let vaiheAjastin = 0;

if (voiOhjata) {
  arvioiOhjaus();
  ohjainAjastin = setInterval(lahetaOhjainSyke, OHJAIN_VALI_MS);
  vaiheAjastin = setInterval(() => {
    if (!paalla) return;
    arvioiOhjaus();
    if (!onOhjaaja) return;
    paivitaNukke();
    hoidaVaihe1();
    if (!ammuntaKaynnissa && !kirjoitusKaynnissa) palautaSniperit();
    lahetaKysely();
  }, KYSELY_VALI_MS);
}

luoAaniNappi();
paivitaUi();
paivitaKamera();
if (typeof requestAnimationFrame === 'function') {
  kameraRaf = requestAnimationFrame(kameraSilmukka);
}

const pois = () => {
  if (!paalla) return;
  paalla = false;
  clearInterval(uiAjastin);
  if (ohjainAjastin) clearInterval(ohjainAjastin);
  if (vaiheAjastin) clearInterval(vaiheAjastin);
  if (kameraRaf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(kameraRaf);
  kameraRaf = 0;
  viimKameraSijainti = null;
  for (const id of ajastimet) clearTimeout(id);
  ajastimet.clear();
  if (ui && ui.parentNode) ui.parentNode.removeChild(ui);
  ui = null;
  sammutaAanet();
  if (ac) {
    try { if (typeof ac.close === 'function') ac.close(); } catch (err) {}
    ac = null;
  }
  nukkeAani = null;
  sniperEdelliset.clear();
  poistaAaniNappi();

  if (onOhjaaja) {
    kirjoitukset.length = 0;
    if (kirjoitusAjastin) {
      clearTimeout(kirjoitusAjastin);
      kirjoitusAjastin = 0;
    }
    kirjoitusKaynnissa = false;
    kirjoitaMuuttuja(-10, 0, VAR_OHJAIN, 0);
    palautaSniperit();
    poistaKoukku();
  }

  if (window.squid1369Peli === tila) delete window.squid1369Peli;
};

const tila = window.squid1369Peli = {
  versio: 'huone-1369-peli',
  get onOhjaaja() { return onOhjaaja; },
  vaihe: () => vaihe,
  ammuntaKaynnissa: () => ammuntaKaynnissa,
  ammuntaAika: () => ammuntaAika,
  get mykka() { return mykka; },
  mykista: asetaMykka,
  loki,
  pois,
};

return pois;
