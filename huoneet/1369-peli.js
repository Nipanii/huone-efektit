// Huone 1369: pysähdyspelin huoneskripti (pelipalvelimen varassa).
//   Palvelin (kupla-squid.js) pitää pelitilan, laskennan, liikerikkeet, ampumajonon ja voittajat.
//   Client lukee oman sijainnin, suunnan ja eleet, piirtää nuken/kellon/sniperit paikallisesti
//   palvelimen tilasta, välittää 'laukaus'-viestin huoneet/1369.js:lle ja lähettää siirroissa
//   piilotetun 'squid-43'-komennon pienelle wired-laatikolle.
// Eleet: RoomUnitDanceParser, RoomUnitExpressionParser, RoomUnitStatusParser, AvatarAction (EXPRESSION_MAP).

const HUONE = 1369;
const KAT_LATTIA = 10;
const KAT_HAHMOT = 100;
const LOPETA_SALLITUT = new Set([245, 282]);    // userId:t, joiden !lopeta päättää pelin
const PIILO_KOMENTO = 'squid-43';               // pienen wired-laatikon laukaisin (rivi 43)
const ON_LOUNGE = false;                        // loungea ei ole vielä rakennettu: voittaja jää maaliin
const UUDELLEEN_MS = 5000;                      // sama kuin huoneet/1259-sim.js:34

const OLETUS_PALVELIMET = [
  'wss://49-12-45-218.sslip.io/squid/1369/ws',
  'wss://static.218.45.12.49.clients.your-server.de/squid/1369/ws',
];

// Alueet ja esineet
const LAHTO = { xMin: 5, xMax: 23, yMin: 38, yMax: 40 };
const KENTTA = { xMin: 5, xMax: 23, yMin: 10, yMax: 37 };
const MAALI = { xMin: 5, xMax: 23, yMin: 8, yMax: 9 };
const PUDOTUS_RIVI = 43;

const NUKKE_ID = 1031889;     // ruutu 13,5 (tila 0 vihreä/lepo, 1 punainen)
const KELLO_ID = 1031920;
const KELLO_TYPE_ID = 3645;
const KELLO_X = 6;
const KELLO_Y = 5;
const SNIPERIT = [1031897, 1031900, 1031901, 1031902, 1031904, 1031905, 1031921, 1031922];
const SNIPERI_LEPO = 6;
const SNIPERI_AMP = 8;

// Ajoitus
const UI_VALI_MS = 200;
const UUSINTA_MS = 1500;            // mitattu: wired-siirto riville 43 kestää noin 1,5 s
const VIESTI_MS = 5000;             // maali- ja aikaviestin näyttöaika
const LASKENTA_S = 30;              // lähtölaskennan pituus sekunteina

// Yhteysteksti
const YHTEYS_KATKESI = 'Yhteys peliin katkesi, yhdistetään uudelleen';

// Äänet (kaikille pelaajille, ei paketteja)
const AANI_AVAIN = 's1369.mykka';
const NUKKE_AANI_URL = 'https://nipanii.github.io/huone-efektit/kuvat/1369/nukke.mp3'; // nuken laulu vihreän ajan (tyhjä = ei ääntä)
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

const luoPelaajanAlue = (x, y) => {
  const rx = Math.round(x);
  const ry = Math.round(y);
  if (rx >= LAHTO.xMin && rx <= LAHTO.xMax && ry >= LAHTO.yMin && ry <= LAHTO.yMax) return 'lahto';
  if (rx >= KENTTA.xMin && rx <= KENTTA.xMax && ry >= KENTTA.yMin && ry <= KENTTA.yMax) return 'kentta';
  if (rx >= MAALI.xMin && rx <= MAALI.xMax && ry >= MAALI.yMin && ry <= MAALI.yMax) return 'maali';
  return 'muu';
};

const luoViestiTila = () => ({
  seis: true,
  kello: null,
  alue: null,
  viesti: '',
  viestiAsti: 0,
  edVaihe: null,
});

const asetaViesti = (t, teksti, nyt) => {
  t.viesti = teksti;
  t.viestiAsti = nyt + VIESTI_MS;
};

const paivitaViesti = (t, { vaihe = null, laskentaKaynnissa = false, kello = null, alue = null, nyt = 0, yhteysAuki = true }) => {
  if (!yhteysAuki) {
    t.seis = true;
    t.alue = alue;
    return YHTEYS_KATKESI;
  }

  if (vaihe !== null) {
    const seisNyt = vaihe === 0;
    if (t.edVaihe === null && !seisNyt && alue !== null && alue !== 'maali') {
      asetaViesti(t, 'Olet mukana.', nyt);
    } else if (t.edVaihe !== null && t.edVaihe !== 0 && seisNyt && t.kello === 0 && (alue === 'kentta' || alue === 'lahto')) {
      asetaViesti(t, 'Aika loppui.', nyt);
    } else if (t.edVaihe === 0 && !seisNyt) {
      t.viesti = '';
      t.viestiAsti = 0;
    }
    t.seis = seisNyt;
    t.edVaihe = vaihe;
  }

  t.kello = kello;
  t.alue = alue;

  if (t.viesti && nyt < t.viestiAsti) return t.viesti;
  if (!t.seis || alue === null || kello === null) return '';

  const n = Math.ceil(kello);
  if (!laskentaKaynnissa && n >= LASKENTA_S) {
    return alue !== 'lahto' ? 'Kävele lähtöalueelle, peli alkaa itse' : `Peli alkaa ${n} s`;
  }
  if (alue !== 'lahto' && alue !== 'maali') return `Peli alkaa ${n} s, palaa lähtöalueelle`;
  return `Peli alkaa ${n} s`;
};

const onkoLopetaKomento = (viesti, puhujaId, vaihe) => {
  if (vaihe === 0 || vaihe == null) return false;
  if (typeof viesti !== 'string' || viesti.trim().toLowerCase() !== '!lopeta') return false;
  return LOPETA_SALLITUT.has(Number(puhujaId));
};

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

  // RoomUnitStatusParser.ts:96-123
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

const onkoOmaPiiloKaiku = (parser, omaIdx) => {
  if (!parser || typeof parser.message !== 'string' || typeof parser.roomIndex !== 'number') return false;
  if (omaIdx == null || parser.roomIndex !== omaIdx) return false;
  return parser.message.trim().toLowerCase() === PIILO_KOMENTO;
};

// Node-testien vienti (selaimessa module ei ole määritelty)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    HUONE,
    PIILO_KOMENTO,
    ON_LOUNGE,
    UUDELLEEN_MS,
    UUSINTA_MS,
    YHTEYS_KATKESI,
    OLETUS_PALVELIMET,
    LOPETA_SALLITUT,
    LAHTO,
    KENTTA,
    MAALI,
    PUDOTUS_RIVI,
    NUKKE_ID,
    KELLO_ID,
    SNIPERIT,
    SNIPERI_LEPO,
    SNIPERI_AMP,
    LASKENTA_S,
    AANI_AVAIN,
    NUKKE_AANI_URL,
    ELE_NIMET,
    luoPelaajanAlue,
    luoViestiTila,
    paivitaViesti,
    onkoLopetaKomento,
    onkoOmaPiiloKaiku,
    luoEleMuisti,
    tulkkaaEle,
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

const PALVELIMET = Array.isArray(window.S1369_PALVELIMET) ? window.S1369_PALVELIMET : OLETUS_PALVELIMET;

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
const omaNimi = () => {
  const s = istunto();
  const i = omaIndeksi();
  const ud = s && s.userDataManager;
  const u = (ud && ud.getUserDataByIndex && i != null) ? ud.getUserDataByIndex(i) : null;
  if (u && u.name) return String(u.name);
  const sd = dv(e, '_sessionDataManager');
  return sd && sd._name ? String(sd._name) : '';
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
const lueSuunta = (o) => {
  const d = o && typeof o.getDirection === 'function' ? o.getDirection() : null;
  if (!d || !Number.isFinite(d.x)) return 0;
  return (((Math.round(d.x / 45)) % 8) + 8) % 8;
};
const lueSijainti = () => {
  const oma = omaHahmo();
  const l = oma && typeof oma.getLocation === 'function' ? oma.getLocation() : null;
  if (!l || !Number.isFinite(l.x) || !Number.isFinite(l.y)) return null;
  return { x: Math.round(l.x), y: Math.round(l.y), d: lueSuunta(oma) };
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

let paalla = true;
const loki = [];

// ---- Kalusteiden paikallinen tila ja palautus

const alkuperaisetTilat = new Map(); // olio -> alkuperäinen numeroarvo

const asetaEsineTila = (o, uusiTila) => {
  if (!o) return false;
  if (!alkuperaisetTilat.has(o)) {
    const alkup = lueEsineTila(o);
    if (alkup !== null) alkuperaisetTilat.set(o, alkup);
  }
  let muutettu = false;
  if (typeof o.setState === 'function') {
    try { o.setState(uusiTila); muutettu = true; } catch (err) {}
  }
  if (o.model && typeof o.model.setValue === 'function') {
    try { o.model.setValue('furniture_data', String(uusiTila)); muutettu = true; } catch (err) {}
  }
  if (o.visualization && typeof o.visualization.updateSpriteCounter === 'number') {
    o.visualization.updateSpriteCounter++;
  }
  return muutettu;
};

const palautaEsineTilat = () => {
  for (const [o, alkup] of alkuperaisetTilat) {
    if (typeof o.setState === 'function') {
      try { o.setState(alkup); } catch (err) {}
    }
    if (o.model && typeof o.model.setValue === 'function') {
      try { o.model.setValue('furniture_data', String(alkup)); } catch (err) {}
    }
    if (o.visualization && typeof o.visualization.updateSpriteCounter === 'number') {
      o.visualization.updateSpriteCounter++;
    }
  }
  alkuperaisetTilat.clear();
};

const asetaSniperit = (tahtaavatLista) => {
  const joukko = new Set(Array.isArray(tahtaavatLista) ? tahtaavatLista : []);
  for (const sid of SNIPERIT) {
    const o = e.getRoomObject(huone, sid, KAT_LATTIA);
    if (o) asetaEsineTila(o, joukko.has(sid) ? SNIPERI_AMP : SNIPERI_LEPO);
  }
};

const asetaNukkeJaKello = (nukkeTila, kelloS) => {
  const nukke = e.getRoomObject(huone, NUKKE_ID, KAT_LATTIA);
  if (nukke && nukkeTila !== null) asetaEsineTila(nukke, nukkeTila);
  const kello = etsiKello();
  if (kello && kelloS !== null) asetaEsineTila(kello, kelloS);
};

// ---- Viestirivi ruudun yläreunassa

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

const asetaNaytettyViesti = (teksti) => {
  if (teksti === viimViesti) return;
  const el = luoUi();
  if (!el) {
    viimViesti = teksti;
    return;
  }
  el.textContent = teksti;
  el.style.display = teksti ? 'block' : 'none';
  viimViesti = teksti;
};

// ---- Palvelinyhteys (WebSocket)

let ws = null;
let yhteysAuki = false;
let heiLahetetty = false;
let omaPalvelinId = 0;
let uusinta = 0;
let viimSijainti = null;
let palvelinTila = null;
let aktiivisetSniperit = new Set();
let edellinenSiirry = { kohde: null, at: 0 };

const lahetaPalvelimelle = (o) => {
  if (!ws || ws.readyState !== 1) return false;
  try {
    ws.send(JSON.stringify(o));
    return true;
  } catch (err) {
    return false;
  }
};

const lahetaHeiJosValmis = () => {
  if (!yhteysAuki || heiLahetetty) return false;
  const s = lueSijainti();
  if (!s) return false;
  if (lahetaPalvelimelle({ t: 'hei', nimi: omaNimi(), x: s.x, y: s.y, d: s.d })) {
    heiLahetetty = true;
    viimSijainti = s;
    return true;
  }
  return false;
};

const tarkistaOmaSijainti = () => {
  if (!yhteysAuki) return;
  if (!heiLahetetty) {
    lahetaHeiJosValmis();
    return;
  }
  const s = lueSijainti();
  if (!s) return;
  if (!viimSijainti || s.x !== viimSijainti.x || s.y !== viimSijainti.y || s.d !== viimSijainti.d) {
    viimSijainti = s;
    lahetaPalvelimelle({ t: 'sijainti', x: s.x, y: s.y, d: s.d });
  }
};

const suoritaSiirry = (kohde) => {
  if (kohde === 'lounge') {
    if (!ON_LOUNGE) {
      loki.push({ siirry: 'lounge_ohitettu' });
      return;
    }
  }
  if (kohde !== 'pudotus' && kohde !== 'lahto' && kohde !== 'lounge') return;

  const nyt = Date.now();
  if (edellinenSiirry.kohde === kohde && (nyt - edellinenSiirry.at) < UUSINTA_MS) {
    loki.push({ siirry: 'odotetaan', kohde });
    return;
  }
  const s = istunto();
  if (!s || typeof s.sendChatMessage !== 'function') {
    loki.push({ siirry: 'ei_istuntoa', kohde });
    return;
  }
  asennaKoukku();
  edellinenSiirry = { kohde, at: nyt };
  s.sendChatMessage(PIILO_KOMENTO, 0);
  loki.push({ siirry: 'lahetetty', kohde, komento: PIILO_KOMENTO });
};

const kasittelePalvelinViesti = (m) => {
  if (!paalla || !m || typeof m !== 'object') return;
  const nyt = Date.now();

  if (m.t === 'sinut') {
    omaPalvelinId = m.id;
    loki.push({ sinut: m.id, uudelleen: Boolean(m.uudelleen) });
    return;
  }

  if (m.t === 'tila') {
    const edVaihe = palvelinTila ? palvelinTila.vaihe : null;
    palvelinTila = m;
    if (edVaihe === 0 && m.vaihe === 2) {
      if (window.squid1369 && typeof window.squid1369.tyhjenna === 'function') {
        window.squid1369.tyhjenna();
      }
    }
    const kelloS = m.vaihe === 0
      ? Math.ceil((Number(m.jaljellaMs) || 0) / 1000)
      : Math.ceil((Number(m.aikaMs) || 0) / 1000);
    asetaNukkeJaKello(Number(m.nukke), kelloS);
    aktiivisetSniperit = new Set(Array.isArray(m.sniperit) ? m.sniperit : []);
    asetaSniperit([...aktiivisetSniperit]);
    paivitaUi(nyt);
    return;
  }

  if (m.t === 'sniperit') {
    const lista = Array.isArray(m.sniperit) ? m.sniperit : [];
    if (m.tila === 'tahtaa') {
      for (const id of lista) aktiivisetSniperit.add(id);
    } else if (m.tila === 'lepo') {
      for (const id of lista) aktiivisetSniperit.delete(id);
    }
    asetaSniperit([...aktiivisetSniperit]);
    return;
  }

  if (m.t === 'laukaus') {
    soitaLaukaus();
    if (m.kohdeId === omaPalvelinId) {
      const aikaLoppui = palvelinTila && Number(palvelinTila.aikaMs) <= 0;
      asetaViesti(viestiTila, aikaLoppui ? 'Aika loppui.' : 'Liikuit punaisella. Olet pudonnut.', nyt);
      paivitaUi(nyt);
    }
    if (window.squid1369 && typeof window.squid1369.laukaus === 'function') {
      window.squid1369.laukaus(m);
    }
    loki.push({ laukaus: m.kohdeId, ampuja: m.ampuja });
    return;
  }

  if (m.t === 'maali') {
    if (m.id === omaPalvelinId) {
      asetaViesti(viestiTila, 'Pääsit maaliin.', nyt);
      paivitaUi(nyt);
    }
    loki.push({ maali: m.id, nimi: m.nimi });
    return;
  }

  if (m.t === 'siirry') {
    suoritaSiirry(m.kohde);
    return;
  }

  if (m.t === 'virhe') {
    loki.push({ palvelinVirhe: m.syy });
  }
};

const yhteysKatkesi = () => {
  yhteysAuki = false;
  heiLahetetty = false;
  omaPalvelinId = 0;
  palvelinTila = null;
  aktiivisetSniperit.clear();
  asetaNukkeJaKello(0, null);
  asetaSniperit([]);
  paivitaAanet();
  asetaNaytettyViesti(YHTEYS_KATKESI);
  loki.push({ yhteys: 'katkesi' });
};

const yhdista = (i) => {
  clearTimeout(uusinta);
  uusinta = 0;
  if (!paalla || !PALVELIMET.length || typeof WebSocket !== 'function') return;
  let s;
  try { s = new WebSocket(PALVELIMET[i]); } catch (err) { s = null; }
  let oliAuki = false;
  const seuraava = () => {
    if (ws === s) ws = null;
    if (!paalla) return;
    yhteysKatkesi();
    if (!oliAuki && i + 1 < PALVELIMET.length) yhdista(i + 1);
    else uusinta = setTimeout(() => yhdista(0), UUDELLEEN_MS);
  };
  if (!s) { seuraava(); return; }
  ws = s;
  s.onopen = () => {
    if (!paalla || ws !== s) return;
    oliAuki = true;
    yhteysAuki = true;
    heiLahetetty = false;
    edellinenSiirry = { kohde: null, at: 0 };
    loki.push({ yhteys: 'auki', osoite: PALVELIMET[i] });
    lahetaHeiJosValmis();
    paivitaUi();
  };
  s.onclose = seuraava;
  s.onmessage = (ev) => {
    if (!paalla || ws !== s) return;
    let m;
    try { m = JSON.parse(ev.data); } catch (err) { return; }
    kasittelePalvelinViesti(m);
  };
};

// ---- HandleMessages-koukku: oman 'squid-43'-kaiun nieleminen, eleet palvelimelle ja !lopeta

let koukkuYhteys = null;
let koukkuOma = null;
let koukkuAlkup = null;
const eleMuisti = luoEleMuisti();

const kasitteleEleet = (parser) => {
  const eleet = tulkkaaEle(parser, eleMuisti);
  if (!eleet.length || !yhteysAuki || !heiLahetetty) return;
  const oma = omaIndeksi();
  if (oma == null) return;
  for (const { unitId, ele } of eleet) {
    if (unitId === oma) {
      lahetaPalvelimelle({ t: 'ele', ele });
      loki.push({ ele, unitId });
    }
  }
};

const asennaKoukku = () => {
  const c = yhteys();
  if (!c || typeof c.handleMessages !== 'function') return null;
  if (koukkuYhteys === c) return c;
  const alkup = c.handleMessages;
  const oma = function (...viestit) {
    try {
      const omaIdx = omaIndeksi();
      viestit = viestit.filter((v) => {
        const p = v && v.parser;
        if (!p) return true;
        if (typeof p.message === 'string' && typeof p.roomIndex === 'number') {
          // Niellään vain oman 'squid-43'-siirtokomennon kaiku; toisen pelaajan samansisältöinen viesti ja oma muu puhe säilyvät.
          if (onkoOmaPiiloKaiku(p, omaIdx)) {
            loki.push({ piilo: 'kaiku nielty' });
            return false;
          }
          const vaiheNyt = palvelinTila ? palvelinTila.vaihe : null;
          if (onkoLopetaKomento(p.message, haeKayttajaId(p.roomIndex), vaiheNyt)) {
            lahetaPalvelimelle({ t: 'lopeta' });
            loki.push({ lopeta: p.roomIndex, vaihe: vaiheNyt });
          }
          return true;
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

const poistaKoukku = () => {
  if (koukkuYhteys && koukkuYhteys.handleMessages === koukkuOma) {
    koukkuYhteys.handleMessages = koukkuAlkup;
  }
  koukkuYhteys = null;
  koukkuOma = null;
  koukkuAlkup = null;
};

// ---- UI-päivitys

const paivitaUi = (nyt = Date.now()) => {
  if (!paalla) return;
  const oma = omaHahmo();
  const l = oma && typeof oma.getLocation === 'function' ? oma.getLocation() : null;
  const kelloS = palvelinTila
    ? (palvelinTila.vaihe === 0
      ? Math.ceil((Number(palvelinTila.jaljellaMs) || 0) / 1000)
      : Math.ceil((Number(palvelinTila.aikaMs) || 0) / 1000))
    : lueEsineTila(etsiKello());
  const teksti = paivitaViesti(viestiTila, {
    vaihe: palvelinTila ? palvelinTila.vaihe : null,
    laskentaKaynnissa: palvelinTila ? Boolean(palvelinTila.laskentaKaynnissa) : false,
    kello: kelloS,
    alue: l ? luoPelaajanAlue(l.x, l.y) : null,
    nyt,
    yhteysAuki,
  });
  paivitaAanet();
  asetaNaytettyViesti(teksti);
};

// ---- Mobiilikamera: RoomEngine.ts isMobileViewport ei seuraa omaa hahmoa mobiiliasettelussa.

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

// ---- Äänet ja mykistysnappi (kaikille, vain paikallista, ei paketteja)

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
  if (!paalla || mykka || audioEstetty) return null;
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
  const nukkeTila = palvelinTila ? Number(palvelinTila.nukke) : lueEsineTila(e.getRoomObject(huone, NUKKE_ID, KAT_LATTIA));
  if (nukkeTila !== null && Number.isFinite(nukkeTila)) {
    const soi = yhteysAuki && nukkeTila === 0 && !viestiTila.seis;
    if (soi && !nukkeSoi) aloitaNukkeAani();
    else if (!soi && nukkeSoi) lopetaNukkeAani();
    nukkeSoi = soi;
    if (nukkeAaniEdellinen === 0 && nukkeTila === 1) soitaKaannos();
    nukkeAaniEdellinen = nukkeTila;
  }
};

// ---- Käynnistys

asennaKoukku();
luoAaniNappi();
const uiAjastin = setInterval(() => {
  if (!paalla) return;
  asennaKoukku();
  tarkistaOmaSijainti();
  paivitaUi();
}, UI_VALI_MS);

paivitaUi();
paivitaKamera();
if (typeof requestAnimationFrame === 'function') {
  kameraRaf = requestAnimationFrame(kameraSilmukka);
}
yhdista(0);

const pois = () => {
  if (!paalla) return;
  paalla = false;
  clearInterval(uiAjastin);
  clearTimeout(uusinta);
  uusinta = 0;
  if (ws) {
    const vanha = ws;
    ws = null;
    try { vanha.close(); } catch (err) {}
  }
  yhteysAuki = false;
  heiLahetetty = false;
  if (kameraRaf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(kameraRaf);
  kameraRaf = 0;
  viimKameraSijainti = null;
  if (ui && ui.parentNode) ui.parentNode.removeChild(ui);
  ui = null;
  sammutaAanet();
  if (ac) {
    try { if (typeof ac.close === 'function') ac.close(); } catch (err) {}
    ac = null;
  }
  nukkeAani = null;
  poistaAaniNappi();
  poistaKoukku();
  palautaEsineTilat();
  if (window.squid1369Peli === tila) delete window.squid1369Peli;
};

const tila = window.squid1369Peli = {
  versio: 'huone-1369-peli',
  get yhteysAuki() { return yhteysAuki; },
  vaihe: () => (palvelinTila ? palvelinTila.vaihe : null),
  tila: () => palvelinTila,
  ammu: (kohde) => lahetaPalvelimelle({ t: 'ammu', kohde }),
  vartija: (paalla_) => lahetaPalvelimelle({ t: 'vartija', paalla: Boolean(paalla_) }),
  get mykka() { return mykka; },
  mykista: asetaMykka,
  loki,
  pois,
};

return pois;
