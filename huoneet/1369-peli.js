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
const PIILO_KOMENTO = 'squid-43';               // pienen wired-laatikon laukaisin (rivi 54)
const PIILO_LOUNGE = 'squid-lounge';            // loungeen (46,7)
const PIILO_PALUU = 'squid-paluu';              // paluulaatalta (49-50,11-12) odotusriville
const PIILO_KAADU = 'squid-kaadu';              // lukitsee pelaajan paikalleen (wf_act_freeze)
const PIILO_NOUSE = 'squid-nouse';              // vapauttaa pelaajan kävelyn (wf_act_unfreeze)
const PIILO_PORTTI_AUKI = 'squid-auki';         // avaa kaikki 32 lasiporttia (tila 1)
const PIILO_PORTTI_KIINNI = 'squid-kiinni';     // sulkee kaikki 32 lasiporttia (tila 0)
const ON_LOUNGE = true;                         // voittajien lounge ja pelaajasniperi käytössä
const VARTIJA_ASU = 'hd-180-1.ch-6589-1856-1408.lg-270-1856.sh-290-1408.ha-910000053-1856.fa-61156507';
const UUDELLEEN_MS = 5000;                      // sama kuin huoneet/1259-sim.js:34

const OLETUS_PALVELIMET = [
  'wss://49-12-45-218.sslip.io/squid/1369/ws',
  'wss://static.218.45.12.49.clients.your-server.de/squid/1369/ws',
];

// Alueet ja esineet
const LAHTO = { xMin: 5, xMax: 35, yMin: 53, yMax: 54 };
const PORTTI = { xMin: 4, xMax: 35, y: 52 };
const PORTTI_TYPE_ID = 3699;
const KENTTA = { xMin: 5, xMax: 35, yMin: 10, yMax: 51 };
const MAALI = { xMin: 5, xMax: 35, yMin: 8, yMax: 9 };
const OVI = [[28, 5], [28, 6]]; // takaseinän ovi (kaluste 28,4); rivi 5 on nyt kuljettava; sama kuin palvelimen OVI
const PUDOTUS_RIVI = 54;
const AMPUJA_ALUEET = [
  [0, 0, 37, 1],
  [0, 0, 1, 58],
];
const LOUNGE_ALUEET = [
  [34, 1, 14, 1],
  [36, 2, 15, 2],
  [37, 4, 14, 10],
];
const PUKUKOPIT = [
  { x: 48, y: 4 },
  { x: 49, y: 4 },
];
const PALUU = { xMin: 49, xMax: 50, yMin: 11, yMax: 12 };

const NUKKE_ID = 1031889;     // ruutu 19,5 (tila 0 vihreä/lepo, 1 punainen)
const KELLO_ID = 1031920;
const KELLO_TYPE_ID = 3645;
const KELLO_X = 4;
const KELLO_Y = 28;
const SNIPERIT = [1031897, 1031900, 1031901, 1031902, 1031904, 1031905, 1031921, 1031922, 1031896, 1033457, 1033462, 1033461, 1033460, 1033459];
const SNIPERI_LEPO = 6;
const SNIPERI_AMP = 8;

// Ajoitus
const UI_VALI_MS = 200;
const UUSINTA_MS = 1500;            // mitattu: wired-siirto riville 54 kestää noin 1,5 s
const VIESTI_MS = 5000;             // maali- ja aikaviestin näyttöaika
const LASKENTA_S = 15;              // lähtölaskennan pituus sekunteina (omistaja 30.12.2026)
const KATSOJA_AVAIN = 'squid1369Katsoja'; // localStorage = '1' -> lähetetään hei-viestissä katsoja: true

// Yhteysteksti
const YHTEYS_KATKESI = 'Yhteys peliin katkesi, yhdistetään uudelleen';

// Äänet (kaikille pelaajille, ei paketteja)
const AANI_AVAIN = 's1369.mykka';
const NUKKE_AANI_URL = 'https://nipanii.github.io/huone-efektit/kuvat/1369/nukke.mp3'; // nuken laulu vihreän ajan (tyhjä = ei ääntä)
const LAUKAUS_AANI_URL = 'https://nipanii.github.io/huone-efektit/kuvat/1369/laukaus.mp3'; // laukausääni (tyhjä = synteesi)
const LAUKAUS_S = 0.24;             // laukausäänen kesto s
const KAANNOS_S = 0.14;             // oman kääntymisäänen kesto s
const LAUKAUS_JUOVA_MS = 380;       // EHDOTUS (30.12.2026): luotijuovan tasainen häipymisaika ms
const SUULIEKKI_MS = 90;            // EHDOTUS (30.12.2026): suuliekin kesto ms (yksi lyhyt välähdys, ei vilku)
const AMPUJA_NOSTO_PX = 28;         // EHDOTUS (30.12.2026): aseen pään pystysuora nosto ampujan ruudusta px (skaalalla 1)
const KOHDE_NOSTO_PX = 18;          // EHDOTUS (30.12.2026): osumakohdan pystysuora nosto kohteen ruudusta px (skaalalla 1)
const PIIPPU_NOJA_PX = 18;          // EHDOTUS (30.12.2026): aseen piipun siirtymä kohti kohdetta px (skaalalla 1)
const SUULIEKKI_SADE_PX = 11;       // EHDOTUS (30.12.2026): suuliekin säde px (skaalalla 1)
const TAHTAIN_SADE_PX = 120;        // EHDOTUS (30.12.2026): tähtäimen kirkkaan pyöreän alueen säde px
const TAHTAIN_TUMMENNUS = 0.58;     // EHDOTUS (30.12.2026): tähtäimen ulkopuolisen ruudun tummennus
const KOHDE_KEHYS_L = 44;           // EHDOTUS (30.12.2026): kohdemerkin kehyksen leveys px (skaalalla 1)
const KOHDE_KEHYS_K = 74;           // EHDOTUS (30.12.2026): kohdemerkin kehyksen korkeus px (skaalalla 1)
const KOHDE_NUOLI_KOKO = 10;        // EHDOTUS (30.12.2026): kohdemerkin nuolen korkeus px (skaalalla 1)
const KOHDE_NUOLI_RAKO = 6;         // EHDOTUS (30.12.2026): väli kehyksen ja nuolen kärjen välissä px (skaalalla 1)
const HOTELLI_AANI_TAPAHTUMA = 'NSE_SETTINGS_UPDATED'; // NitroSettingsEvent.SETTINGS_UPDATED

// Elekoodit: AvatarAction.ts:16,54 (1 wave, 2 blow, 3 laugh, 4 cry, 6 jump, 7 respect, 67 six-seven)
const ELE_NIMET = {
  1: 'heilutus',
  2: 'suukko',
  3: 'nauru',
  4: 'itku',
  6: 'hyppy',
  7: 'kunnioitus',
  67: '67',
};

// ---- Puhdas logiikka (ei sivuvaikutuksia, testattavissa nodella)

const alueissa = (rx, ry, lista) => lista.some(([ax, ay, aw, al]) => (
  rx >= ax && rx < ax + aw && ry >= ay && ry < ay + al
));

const luoPelaajanAlue = (x, y) => {
  const rx = Math.round(x);
  const ry = Math.round(y);
  if (rx >= LAHTO.xMin && rx <= LAHTO.xMax && ry >= LAHTO.yMin && ry <= LAHTO.yMax) return 'lahto';
  if (rx >= PORTTI.xMin && rx <= PORTTI.xMax && ry === PORTTI.y) return 'portti';
  if (rx >= KENTTA.xMin && rx <= KENTTA.xMax && ry >= KENTTA.yMin && ry <= KENTTA.yMax) return 'kentta';
  if (rx >= MAALI.xMin && rx <= MAALI.xMax && ry >= MAALI.yMin && ry <= MAALI.yMax) return 'maali';
  if (alueissa(rx, ry, AMPUJA_ALUEET)) return 'parveke';
  if (alueissa(rx, ry, LOUNGE_ALUEET)) return 'lounge';
  return 'muu';
};

const onkoOvi = (x, y) => {
  const rx = Math.round(x);
  const ry = Math.round(y);
  return OVI.some(([ox, oy]) => ox === rx && oy === ry);
};

const onkoPukukoppi = (x, y) => {
  const rx = Math.round(x);
  const ry = Math.round(y);
  return PUKUKOPIT.some((k) => k.x === rx && k.y === ry);
};

const onkoPaluu = (x, y) => {
  const rx = Math.round(x);
  const ry = Math.round(y);
  return rx >= PALUU.xMin && rx <= PALUU.xMax && ry >= PALUU.yMin && ry <= PALUU.yMax;
};

// Huoneen koordinaatit (kamera -135°, RoomEngine.ts / RoomGeometry.ts):
// 0° = (0,-1), 90° = (+1,0), 180° = (0,+1), 270° = (-1,0).
const laskeKulma = (ax, ay, bx, by) => {
  const dx = bx - ax;
  const dy = by - ay;
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || (dx === 0 && dy === 0)) return null;
  return (((Math.atan2(dx, -dy) * 180 / Math.PI) % 360) + 360) % 360;
};

const laskeSuunta4 = (ax, ay, bx, by) => {
  const kulma = laskeKulma(ax, ay, bx, by);
  if (kulma === null) return null;
  return (((Math.round(kulma / 90) * 90) % 360) + 360) % 360;
};

// NPC-sniperin esinekuva on peilattu: 0 = -x, 90 = +y, 180 = +x, 270 = -y.
const laskeSniperiSuunta4 = (ax, ay, bx, by) => {
  const suunta = laskeSuunta4(ax, ay, bx, by);
  if (suunta === null) return null;
  return (((270 - suunta) % 360) + 360) % 360;
};

const laskeSuunta8 = (ax, ay, bx, by) => {
  const kulma = laskeKulma(ax, ay, bx, by);
  if (kulma === null) return null;
  return (((Math.round(kulma / 45) * 45) % 360) + 360) % 360;
};

const MAALI_VIESTI = 'Pääsit maaliin. Odota kierroksen loppua tai mene seinän ovesta.';
const PALUU_RADALLE_VIESTI = 'Palasit radalle. Olet taas pelissä ja sinuun voidaan osua.';
const LOUNGE_VIHJE = 'Pukukopista saat vartijan asun ja sniperin paikan.';
const LAHTO_VIESTI = 'Pääse maaliin ennen kuin aika loppuu. Älä liiku, kun nukke katsoo.';
const ETULAHTO_VIESTI = 'Olit kentän puolella, sinut siirrettiin lähtöön.';

const luoViestiTila = () => ({
  seis: true,
  kello: null,
  alue: null,
  viesti: '',
  viestiAsti: 0,
  edVaihe: null,
  maaliVihje: false,
  loungeVihje: false,
});

const asetaViesti = (t, teksti, nyt) => {
  t.viesti = teksti;
  t.viestiAsti = nyt + VIESTI_MS;
};

const paivitaViesti = (t, { vaihe = null, laskentaKaynnissa = false, kello = null, alue = null, nyt = 0, yhteysAuki = true, sniperIkkuna = false, ikkunaMs = 0, vartija = false, voittaja = false, kopissa = false }) => {
  if (!yhteysAuki) {
    t.seis = true;
    t.alue = alue;
    t.maaliVihje = false;
    t.loungeVihje = false;
    return YHTEYS_KATKESI;
  }

  const edAlue = t.alue;
  if (vaihe !== null) {
    const seisNyt = vaihe === 0;
    if (t.edVaihe === null && !seisNyt && alue !== null && alue !== 'maali' && alue !== 'lounge' && alue !== 'parveke') {
      asetaViesti(t, 'Olet mukana.', nyt);
    } else if (t.edVaihe !== null && t.edVaihe !== 0 && seisNyt && t.kello === 0 && (alue === 'kentta' || alue === 'lahto')) {
      asetaViesti(t, 'Aika loppui.', nyt);
    } else if (t.edVaihe === 0 && !seisNyt) {
      t.viesti = '';
      t.viestiAsti = 0;
    }
    if (seisNyt) {
      t.maaliVihje = false;
    }
    t.seis = seisNyt;
    t.edVaihe = vaihe;
  }

  if (alue === 'lounge' || alue === 'parveke') {
    t.maaliVihje = false;
  }
  if (alue === 'lounge' && edAlue !== 'lounge' && edAlue !== 'parveke' && voittaja) {
    t.loungeVihje = true;
  }
  if (alue !== 'lounge' || kopissa || !voittaja) {
    t.loungeVihje = false;
  }

  t.kello = kello;
  t.alue = alue;

  if (sniperIkkuna && vartija && alue === 'parveke') {
    const s = Math.max(0, Math.ceil((Number(ikkunaMs) || 0) / 1000));
    return `Klikkaa hävinnyttä (${s} s)`;
  }
  if (t.viesti && nyt < t.viestiAsti) return t.viesti;
  if (t.loungeVihje && alue === 'lounge' && voittaja) return LOUNGE_VIHJE;
  if (t.maaliVihje && !t.seis) return MAALI_VIESTI;
  if (!t.seis && alue === 'lahto') return LAHTO_VIESTI;
  if (!t.seis || alue === null || kello === null) return '';

  const n = Math.ceil(kello);
  if (!laskentaKaynnissa) {
    return '';
  }
  if (alue === 'lounge' || alue === 'parveke' || vartija) {
    return `Peli alkaa ${n} s`;
  }
  return `Olet mukana. Peli alkaa ${n} s`;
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
    } else if (parser.danceId === 0 && ed > 0) {
      tulokset.push({ unitId: parser.unitId, ele: 'tanssi_loppu' });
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
  const msg = parser.message.trim().toLowerCase();
  return msg === PIILO_KOMENTO || msg === PIILO_LOUNGE || msg === PIILO_PALUU || msg === PIILO_KAADU || msg === PIILO_NOUSE || msg === PIILO_PORTTI_AUKI || msg === PIILO_PORTTI_KIINNI;
};

// Palvelimen onnistuneen :push/:pull/:spull -komennon kaiku (finnish-command-texts-20261127.sql ja rollback).
const onkoTyonnosKaiku = (teksti) => {
  if (typeof teksti !== 'string') return null;
  const t = teksti.trim();
  if (/^\*\s*työntää\s+pelaajaa\s+.+\s+kauemmas\s*\*$/i.test(t)) return 'tyonto';
  if (/^\*\s*vetää\s+pelaajan\s+.+\s+viereensä\s*\*$/i.test(t)) return 'veto';
  if (/^\*\s*pushes\s+.+\s+away from\s+.+\s*\*$/i.test(t)) return 'tyonto';
  if (/^\*\s*pulls\s+.+\s+towards\s+.+\s*\*$/i.test(t)) return 'veto';
  return null;
};

const laskeJuovaPaat = (ampujaPt, kohdePt, sk = 1) => {
  if (!ampujaPt || !kohdePt) return null;
  const s = Number.isFinite(sk) && sk > 0 ? sk : 1;
  const ax = ampujaPt.x;
  const ay = ampujaPt.y - AMPUJA_NOSTO_PX * s;
  const x2 = kohdePt.x;
  const y2 = kohdePt.y - KOHDE_NOSTO_PX * s;
  const dx = x2 - ax;
  const dy = y2 - ay;
  const pit = Math.hypot(dx, dy);
  const noja = pit > 1 ? Math.min(PIIPPU_NOJA_PX * s, pit * 0.45) : 0;
  const x1 = pit > 1 ? ax + (dx / pit) * noja : ax;
  const y1 = pit > 1 ? ay + (dy / pit) * noja : ay;
  return { x1, y1, x2, y2, sk: s };
};

const laskeKohdeLaatikko = (sx, sy, sk = 1) => {
  const s = Number.isFinite(sk) && sk > 0 ? sk : 1;
  const w = KOHDE_KEHYS_L * s;
  const h = KOHDE_KEHYS_K * s;
  return { x: sx - w / 2, y: sy - h, w, h, sk: s };
};

const osuuKohdeMerkkiin = (px, py, merkit) => {
  if (!Number.isFinite(px) || !Number.isFinite(py) || !Array.isArray(merkit)) return null;
  for (const m of merkit) {
    if (!m) continue;
    if (px >= m.x && px <= m.x + m.w && py >= m.y && py <= m.y + m.h) return m;
  }
  return null;
};

const laskeHotelliAani = (soundManager, asetusFurni = null) => {
  try {
    if (soundManager && typeof soundManager.getVolumesSnapshot === 'function') {
      const snap = soundManager.getVolumesSnapshot();
      if (snap && Number.isFinite(snap.furni)) return Math.max(0, Math.min(1, snap.furni));
    }
    if (soundManager && Number.isFinite(soundManager.furniVolume)) {
      return Math.max(0, Math.min(1, soundManager.furniVolume));
    }
  } catch (err) {}
  if (Number.isFinite(asetusFurni)) return Math.max(0, Math.min(1, asetusFurni));
  return 1;
};

const piirraLaukausEfekti = (ctx, juova, ika) => {
  if (!ctx || !juova || ika < 0 || ika >= LAUKAUS_JUOVA_MS) return;
  const a = Math.max(0, Math.min(1, 1 - ika / LAUKAUS_JUOVA_MS));
  const s = Number.isFinite(juova.sk) && juova.sk > 0 ? juova.sk : 1;

  ctx.save();
  ctx.lineCap = 'round';
  // Pehmeä oranssi-keltainen hohto + kirkas ydinjuova, häipyy tasaisesti kerran.
  ctx.strokeStyle = `rgba(255, 180, 70, ${(a * 0.55).toFixed(3)})`;
  ctx.lineWidth = 4.5 * s;
  ctx.beginPath();
  ctx.moveTo(juova.x1, juova.y1);
  ctx.lineTo(juova.x2, juova.y2);
  ctx.stroke();

  ctx.strokeStyle = `rgba(255, 248, 210, ${a.toFixed(3)})`;
  ctx.lineWidth = 1.8 * s;
  ctx.beginPath();
  ctx.moveTo(juova.x1, juova.y1);
  ctx.lineTo(juova.x2, juova.y2);
  ctx.stroke();

  // Suuliekki aseen päähän: yksi lyhyt häipyvä välähdys (ei vilku).
  if (ika < SUULIEKKI_MS) {
    const fa = Math.max(0, Math.min(1, 1 - ika / SUULIEKKI_MS));
    const r = SUULIEKKI_SADE_PX * s * (0.7 + 0.3 * fa);
    const kulma = Math.atan2(juova.y2 - juova.y1, juova.x2 - juova.x1);
    ctx.translate(juova.x1, juova.y1);
    ctx.rotate(kulma);

    ctx.fillStyle = `rgba(255, 160, 40, ${(fa * 0.85).toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(r * 1.6, 0);
    ctx.lineTo(0, -r * 0.65);
    ctx.lineTo(-r * 0.35, 0);
    ctx.lineTo(0, r * 0.65);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = `rgba(255, 250, 220, ${fa.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(r * 0.25, 0, r * 0.42, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
};

const piirraKohdeMerkki = (ctx, merkki) => {
  if (!ctx || !merkki) return;
  const s = Number.isFinite(merkki.sk) && merkki.sk > 0 ? merkki.sk : 1;
  ctx.save();
  ctx.strokeStyle = '#ff2a2a';
  ctx.lineWidth = Math.max(2, 2.5 * s);
  ctx.fillStyle = 'rgba(255, 42, 42, 0.12)';
  ctx.fillRect(merkki.x, merkki.y, merkki.w, merkki.h);
  ctx.strokeRect(merkki.x, merkki.y, merkki.w, merkki.h);

  // Alaspäin osoittava punainen nuoli kehyksen yläpuolella (ei vilku).
  const cx = merkki.x + merkki.w / 2;
  const karkiY = merkki.y - KOHDE_NUOLI_RAKO * s;
  const koko = KOHDE_NUOLI_KOKO * s;
  ctx.fillStyle = '#ff2a2a';
  ctx.beginPath();
  ctx.moveTo(cx, karkiY);
  ctx.lineTo(cx - koko * 0.85, karkiY - koko * 1.3);
  ctx.lineTo(cx + koko * 0.85, karkiY - koko * 1.3);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
};

const piirraTahtain = (ctx, leveys, korkeus, x, y, jaljellaS) => {
  if (!ctx || leveys <= 0 || korkeus <= 0) return;
  const r = TAHTAIN_SADE_PX;
  ctx.save();
  // Tummempi ulkopuoli, kirkas pyöreä aukko hiiren kohdalla.
  ctx.fillStyle = `rgba(0, 0, 0, ${TAHTAIN_TUMMENNUS})`;
  ctx.beginPath();
  ctx.rect(0, 0, leveys, korkeus);
  ctx.arc(x, y, r, 0, Math.PI * 2, true);
  ctx.fill('evenodd');

  // Ristikko ja ulkorengas.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 60, 60, 0.85)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x - r, y);
  ctx.lineTo(x - 10, y);
  ctx.moveTo(x + 10, y);
  ctx.lineTo(x + r, y);
  ctx.moveTo(x, y - r);
  ctx.lineTo(x, y - 10);
  ctx.moveTo(x, y + 10);
  ctx.lineTo(x, y + r);
  ctx.stroke();

  ctx.fillStyle = '#ff3c3c';
  ctx.beginPath();
  ctx.arc(x, y, 2.5, 0, Math.PI * 2);
  ctx.fill();

  const sek = Math.max(0, Math.ceil(Number(jaljellaS) || 0));
  ctx.font = '700 15px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.fillText(`${sek} s`, x, y + r + 22);
  ctx.restore();
};

// Node-testien vienti (selaimessa module ei ole määritelty)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    HUONE,
    PIILO_KOMENTO,
    PIILO_LOUNGE,
    PIILO_PALUU,
    PIILO_KAADU,
    PIILO_NOUSE,
    PIILO_PORTTI_AUKI,
    PIILO_PORTTI_KIINNI,
    ON_LOUNGE,
    VARTIJA_ASU,
    UUDELLEEN_MS,
    UUSINTA_MS,
    YHTEYS_KATKESI,
    OLETUS_PALVELIMET,
    LOPETA_SALLITUT,
    LAHTO,
    PORTTI,
    PORTTI_TYPE_ID,
    KENTTA,
    MAALI,
    OVI,
    PUDOTUS_RIVI,
    AMPUJA_ALUEET,
    LOUNGE_ALUEET,
    PUKUKOPIT,
    PALUU,
    NUKKE_ID,
    KELLO_ID,
    SNIPERIT,
    SNIPERI_LEPO,
    SNIPERI_AMP,
    LASKENTA_S,
    KATSOJA_AVAIN,
    AANI_AVAIN,
    NUKKE_AANI_URL,
    LAUKAUS_AANI_URL,
    LAUKAUS_JUOVA_MS,
    SUULIEKKI_MS,
    AMPUJA_NOSTO_PX,
    KOHDE_NOSTO_PX,
    PIIPPU_NOJA_PX,
    SUULIEKKI_SADE_PX,
    TAHTAIN_SADE_PX,
    TAHTAIN_TUMMENNUS,
    KOHDE_KEHYS_L,
    KOHDE_KEHYS_K,
    KOHDE_NUOLI_KOKO,
    KOHDE_NUOLI_RAKO,
    HOTELLI_AANI_TAPAHTUMA,
    ELE_NIMET,
    luoPelaajanAlue,
    onkoOvi,
    onkoPukukoppi,
    onkoPaluu,
    laskeSuunta4,
    laskeSniperiSuunta4,
    laskeSuunta8,
    laskeJuovaPaat,
    laskeKohdeLaatikko,
    osuuKohdeMerkkiin,
    laskeHotelliAani,
    piirraLaukausEfekti,
    piirraKohdeMerkki,
    piirraTahtain,
    luoViestiTila,
    paivitaViesti,
    onkoLopetaKomento,
    onkoOmaPiiloKaiku,
    onkoTyonnosKaiku,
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
  const k = typeof vartijaKaannot !== 'undefined' && oma ? vartijaKaannot.get(oma.id) : null;
  const d = k ? (((Math.round(k.origDir.x / 45)) % 8) + 8) % 8 : lueSuunta(oma);
  return { x: Math.round(l.x), y: Math.round(l.y), d };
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
const luePorttiTila = () => {
  const esineet = e.getRoomObjects(huone, KAT_LATTIA) || [];
  let auki = 0;
  let kiinni = 0;
  let yhteensa = 0;
  for (const o of esineet) {
    if (!o || !o.model || typeof o.model.getValue !== 'function') continue;
    if (Number(o.model.getValue('furniture_type_id')) !== PORTTI_TYPE_ID) continue;
    const l = typeof o.getLocation === 'function' ? o.getLocation() : null;
    if (!l || Math.round(l.y) !== PORTTI.y) continue;
    const rx = Math.round(l.x);
    if (rx < PORTTI.xMin || rx > PORTTI.xMax) continue;
    yhteensa++;
    const tila = lueEsineTila(o);
    if (tila === 1) auki++;
    else if (tila === 0) kiinni++;
  }
  const tila = yhteensa === 0 ? null : auki === yhteensa ? 1 : kiinni === yhteensa ? 0 : 'seka';
  return { tila, auki, kiinni, yhteensa };
};

let paalla = true;
const loki = [];

// ---- Kalusteiden paikallinen tila ja palautus

const alkuperaisetTilat = new Map(); // olio -> alkuperäinen numeroarvo
const alkuperaisetSuunnat = new Map(); // olio -> { x, y, z, ctor }
let sniperKohde = null; // { x, y } tai null
const sniperKohteet = new Map(); // sid -> { x, y } (jokaisen nostetun sniperin oma kohderuutu)

const normAsteet = (deg) => (((Math.round(Number(deg)) % 360) + 360) % 360);

const teeSuuntaVektori = (deg, orig) => {
  const d = normAsteet(deg);
  const y = orig && Number.isFinite(orig.y) ? orig.y : 0;
  const z = orig && Number.isFinite(orig.z) ? orig.z : 0;
  const Ctor = orig && orig.ctor;
  if (typeof Ctor === 'function' && Ctor !== Object) {
    try { return new Ctor(d, y, z); } catch (err) {}
  }
  return { x: d, y, z };
};

const asetaEsineSuunta = (o, deg) => {
  if (!o || typeof o.setDirection !== 'function') return false;
  if (!alkuperaisetSuunnat.has(o)) {
    const alkup = typeof o.getDirection === 'function' ? o.getDirection() : null;
    if (alkup && Number.isFinite(alkup.x)) {
      alkuperaisetSuunnat.set(o, {
        x: normAsteet(alkup.x),
        y: Number.isFinite(alkup.y) ? alkup.y : 0,
        z: Number.isFinite(alkup.z) ? alkup.z : 0,
        ctor: alkup.constructor,
      });
    }
  }
  const orig = alkuperaisetSuunnat.get(o);
  try {
    o.setDirection(teeSuuntaVektori(deg, orig));
    if (o.visualization && typeof o.visualization.updateSpriteCounter === 'number') {
      o.visualization.updateSpriteCounter++;
    }
    return true;
  } catch (err) {
    return false;
  }
};

const palautaEsineSuunta = (o) => {
  if (!o || !alkuperaisetSuunnat.has(o)) return false;
  const orig = alkuperaisetSuunnat.get(o);
  alkuperaisetSuunnat.delete(o);
  if (typeof o.setDirection === 'function') {
    try { o.setDirection(teeSuuntaVektori(orig.x, orig)); } catch (err) {}
  }
  if (o.visualization && typeof o.visualization.updateSpriteCounter === 'number') {
    o.visualization.updateSpriteCounter++;
  }
  return true;
};

const palautaKaikkiEsineSuunnat = () => {
  for (const o of [...alkuperaisetSuunnat.keys()]) {
    palautaEsineSuunta(o);
  }
  alkuperaisetSuunnat.clear();
  sniperKohde = null;
  sniperKohteet.clear();
};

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

const asetaSniperit = (tahtaavatLista, kohde = sniperKohde, kohteetKartta = sniperKohteet) => {
  const joukko = new Set(Array.isArray(tahtaavatLista) ? tahtaavatLista : []);
  for (const sid of SNIPERIT) {
    const o = e.getRoomObject(huone, sid, KAT_LATTIA);
    if (!o) continue;
    if (joukko.has(sid)) {
      asetaEsineTila(o, SNIPERI_AMP);
      const omaKohde = (kohteetKartta && kohteetKartta.get(sid)) || kohde;
      if (omaKohde && Number.isFinite(omaKohde.x) && Number.isFinite(omaKohde.y) && typeof o.getLocation === 'function') {
        const l = o.getLocation();
        if (l && Number.isFinite(l.x) && Number.isFinite(l.y)) {
          const suunta = laskeSniperiSuunta4(l.x, l.y, omaKohde.x, omaKohde.y);
          if (suunta !== null) asetaEsineSuunta(o, suunta);
        }
      }
    } else {
      asetaEsineTila(o, SNIPERI_LEPO);
      palautaEsineSuunta(o);
    }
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
let viimSuuntaPunaisella = false;
let palvelinTila = null;
let aktiivisetSniperit = new Set();
let kohdeIdt = new Set();
let sniperIkkunaLoppuuAt = 0;
let edellinenSiirry = { kohde: null, at: 0 };
let viimPorttiRaportti = '';

const raportoiPorttiJosMuuttui = (pakota = false) => {
  if (!yhteysAuki || !heiLahetetty) return;
  const pt = luePorttiTila();
  if (pt.yhteensa === 0) return;
  const avain = `${pt.tila}:${pt.auki}:${pt.kiinni}:${pt.yhteensa}`;
  if (!pakota && avain === viimPorttiRaportti) return;
  viimPorttiRaportti = avain;
  lahetaPalvelimelle({ t: 'portti', tila: pt.tila, auki: pt.auki, kiinni: pt.kiinni, yhteensa: pt.yhteensa });
};

const lahetaPalvelimelle = (o) => {
  if (!ws || ws.readyState !== 1) return false;
  try {
    ws.send(JSON.stringify(o));
    return true;
  } catch (err) {
    return false;
  }
};

const teeVierailuId = () => `v${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
let varavierailuId = null;
const haeVierailuId = () => {
  const s = istunto();
  if (s && typeof s === 'object' && typeof WeakMap === 'function') {
    if (!window.__squid1369Vierailut) window.__squid1369Vierailut = new WeakMap();
    let vid = window.__squid1369Vierailut.get(s);
    if (!vid) {
      vid = teeVierailuId();
      window.__squid1369Vierailut.set(s, vid);
    }
    return vid;
  }
  if (!varavierailuId) varavierailuId = teeVierailuId();
  return varavierailuId;
};

const lueKatsoja = () => {
  try {
    return !!(window.localStorage && window.localStorage.getItem(KATSOJA_AVAIN) === '1');
  } catch (err) {
    return false;
  }
};

const lahetaHeiJosValmis = () => {
  if (!yhteysAuki || heiLahetetty) return false;
  const s = lueSijainti();
  if (!s) return false;
  const viesti = { t: 'hei', nimi: omaNimi(), x: s.x, y: s.y, d: s.d, vierailu: haeVierailuId() };
  if (lueKatsoja()) viesti.katsoja = true;
  if (lahetaPalvelimelle(viesti)) {
    heiLahetetty = true;
    viimSijainti = s;
    viimSuuntaPunaisella = Boolean(palvelinTila && palvelinTila.vaihe === 3);
    viimPorttiRaportti = '';
    raportoiPorttiJosMuuttui(true);
    return true;
  }
  return false;
};

const omaPalvelinTila = () => {
  if (!palvelinTila || !Array.isArray(palvelinTila.pelaajat)) return null;
  if (omaPalvelinId) {
    const byId = palvelinTila.pelaajat.find((p) => p && p.id === omaPalvelinId);
    if (byId) return byId;
  }
  const n = omaNimi();
  return n ? (palvelinTila.pelaajat.find((p) => p && p.nimi === n) || null) : null;
};

// ---- Vartija-asu (vain paikallinen renderöinti, ei asupaketteja palvelimelle)

const vartijaNimet = new Set();
const vartijaAlkuperaiset = new Map(); // roomIndex -> { figure, gender, subType, isRiding }
let asuAlkup = null;
let asuKaare = null;
let asuOmaOminaisuus = false;

const onkoVartijaIndeksi = (roomIndex) => {
  const s = istunto();
  const ud = s && s.userDataManager;
  const u = ud && typeof ud.getUserDataByIndex === 'function' ? ud.getUserDataByIndex(roomIndex) : null;
  return Boolean(u && u.name && vartijaNimet.has(String(u.name)));
};

const lueAlkuperainenAsu = (roomIndex) => {
  const s = istunto();
  const ud = s && s.userDataManager;
  const u = ud && typeof ud.getUserDataByIndex === 'function' ? ud.getUserDataByIndex(roomIndex) : null;
  const o = e.getRoomObject(huone, roomIndex, KAT_HAHMOT);
  let fig = (u && u.figure) ? String(u.figure) : '';
  if (!fig && o && o.model && typeof o.model.getValue === 'function') {
    fig = String(o.model.getValue('figure') || '');
  }
  return {
    figure: fig,
    gender: (u && u.sex) ? String(u.sex) : 'M',
    subType: null,
    isRiding: Boolean(u && u.isRiding),
  };
};

const asetaPaikallinenAsu = (roomIndex, figure, gender, subType, isRiding) => {
  const fn = asuAlkup || e.updateRoomObjectUserFigure;
  if (typeof fn !== 'function') return;
  try { fn.call(e, huone, roomIndex, figure, gender || 'M', subType ?? null, Boolean(isRiding)); } catch (err) {}
};

const asennaAsuKoukku = () => {
  if (asuKaare || typeof e.updateRoomObjectUserFigure !== 'function') return;
  asuAlkup = e.updateRoomObjectUserFigure;
  asuOmaOminaisuus = Object.prototype.hasOwnProperty.call(e, 'updateRoomObjectUserFigure');
  asuKaare = function (roomId, objectId, figure, gender, subType, isRiding) {
    if (paalla && roomId === huone && onkoVartijaIndeksi(objectId)) {
      vartijaAlkuperaiset.set(objectId, {
        figure: String(figure || ''),
        gender: gender || 'M',
        subType: subType ?? null,
        isRiding: Boolean(isRiding),
      });
      return asuAlkup.call(this, roomId, objectId, VARTIJA_ASU, gender || 'M', subType ?? null, Boolean(isRiding));
    }
    return asuAlkup.apply(this, arguments);
  };
  e.updateRoomObjectUserFigure = asuKaare;
};

const palautaKaikkiAsut = () => {
  for (const [roomIndex, orig] of vartijaAlkuperaiset) {
    if (orig && orig.figure && e.getRoomObject(huone, roomIndex, KAT_HAHMOT)) {
      asetaPaikallinenAsu(roomIndex, orig.figure, orig.gender, orig.subType, orig.isRiding);
    }
  }
  vartijaAlkuperaiset.clear();
  vartijaNimet.clear();
};

// ---- Pelaajavartijan kääntö laukausta kohti (paikallinen, ei paketteja hotellille)

const vartijaKaannot = new Map(); // roomIndex -> { origDir, origHeadDir, x, y, appliedDeg }
let sijaintiAlkup = null;
let sijaintiKaare = null;
let sijaintiOmaOminaisuus = false;

const asetaHahmoSuunta = (o, deg, headDeg, origDir) => {
  if (!o) return;
  if (typeof o.setDirection === 'function') {
    try { o.setDirection(teeSuuntaVektori(deg, origDir)); } catch (err) {}
  }
  if (o.model && typeof o.model.setValue === 'function' && Number.isFinite(headDeg)) {
    try { o.model.setValue('head_direction', normAsteet(headDeg)); } catch (err) {}
  }
  if (o.visualization && typeof o.visualization.updateSpriteCounter === 'number') {
    o.visualization.updateSpriteCounter++;
  }
};

const asennaSijaintiKoukku = () => {
  if (sijaintiKaare || typeof e.updateRoomObjectUserLocation !== 'function') return;
  sijaintiAlkup = e.updateRoomObjectUserLocation;
  sijaintiOmaOminaisuus = Object.prototype.hasOwnProperty.call(e, 'updateRoomObjectUserLocation');
  sijaintiKaare = function (roomId, objectId, location, targetLocation, canStandUp, baseY, direction, headDirection, skipLocationFix, isSlide, duration) {
    if (paalla && roomId === huone && vartijaKaannot.has(objectId)) {
      const k = vartijaKaannot.get(objectId);
      const liikkui = Boolean(
        (location && (Math.round(location.x) !== k.x || Math.round(location.y) !== k.y))
        || (targetLocation && (Math.round(targetLocation.x) !== k.x || Math.round(targetLocation.y) !== k.y))
      );
      const suuntaMuuttui = Boolean(
        (direction && Number.isFinite(direction.x) && normAsteet(direction.x) !== k.origDir.x)
        || (Number.isFinite(headDirection) && normAsteet(headDirection) !== k.origHeadDir)
      );
      if (liikkui || suuntaMuuttui) {
        vartijaKaannot.delete(objectId);
      } else {
        const v = teeSuuntaVektori(k.appliedDeg, direction ? { x: k.appliedDeg, y: direction.y || 0, z: direction.z || 0, ctor: direction.constructor } : k.origDir);
        return sijaintiAlkup.call(this, roomId, objectId, location, targetLocation, canStandUp, baseY, v, k.appliedDeg, skipLocationFix, isSlide, duration);
      }
    }
    return sijaintiAlkup.apply(this, arguments);
  };
  e.updateRoomObjectUserLocation = sijaintiKaare;
};

const palautaVartijaKaannot = () => {
  for (const [roomIndex, k] of [...vartijaKaannot]) {
    const o = e.getRoomObject(huone, roomIndex, KAT_HAHMOT);
    if (o) asetaHahmoSuunta(o, k.origDir.x, k.origHeadDir, k.origDir);
  }
  vartijaKaannot.clear();
};

const poistaSijaintiKoukku = () => {
  palautaVartijaKaannot();
  if (sijaintiKaare && e.updateRoomObjectUserLocation === sijaintiKaare) {
    if (sijaintiOmaOminaisuus) e.updateRoomObjectUserLocation = sijaintiAlkup;
    else delete e.updateRoomObjectUserLocation;
  }
  sijaintiAlkup = null;
  sijaintiKaare = null;
  sijaintiOmaOminaisuus = false;
};

const etsiVartijaObjekti = (m) => {
  let nimi = m && m.ampujaNimi ? String(m.ampujaNimi) : '';
  if (!nimi && m && m.ampujaId != null && palvelinTila && Array.isArray(palvelinTila.pelaajat)) {
    const p = palvelinTila.pelaajat.find((q) => q && q.id === m.ampujaId);
    if (p && p.nimi) nimi = String(p.nimi);
  }
  if (!nimi) return null;
  const s = istunto();
  const ud = s && s.userDataManager;
  if (!ud || typeof ud.getUserDataByIndex !== 'function') return null;
  for (const o of e.getRoomObjects(huone, KAT_HAHMOT) || []) {
    if (!o || o.type !== 'user') continue;
    const u = ud.getUserDataByIndex(o.id);
    if (u && u.name && String(u.name) === nimi) return o;
  }
  return null;
};

const kaannaVartija = (m) => {
  if (!paalla || !m || m.ampuja !== 'pelaaja') return;
  const kx = Number(m.x);
  const ky = Number(m.y);
  if (!Number.isFinite(kx) || !Number.isFinite(ky)) return;
  const o = etsiVartijaObjekti(m);
  if (!o || typeof o.getLocation !== 'function') return;
  const ol = o.getLocation();
  if (!ol || !Number.isFinite(ol.x) || !Number.isFinite(ol.y)) return;
  const deg = laskeSuunta8(ol.x, ol.y, kx, ky);
  if (deg === null) return;

  let k = vartijaKaannot.get(o.id);
  if (!k) {
    const d = typeof o.getDirection === 'function' ? o.getDirection() : null;
    const origDir = {
      x: d && Number.isFinite(d.x) ? normAsteet(d.x) : 0,
      y: d && Number.isFinite(d.y) ? d.y : 0,
      z: d && Number.isFinite(d.z) ? d.z : 0,
      ctor: d ? d.constructor : Object,
    };
    let headVal = origDir.x;
    if (o.model && typeof o.model.getValue === 'function') {
      const hv = Number(o.model.getValue('head_direction'));
      if (Number.isFinite(hv)) headVal = normAsteet(hv);
    }
    k = { origDir, origHeadDir: headVal, x: Math.round(ol.x), y: Math.round(ol.y), appliedDeg: deg };
    vartijaKaannot.set(o.id, k);
  } else {
    k.appliedDeg = deg;
  }
  asennaSijaintiKoukku();
  asetaHahmoSuunta(o, deg, deg, k.origDir);
};

const poistaAsuKoukku = () => {
  palautaKaikkiAsut();
  if (asuKaare && e.updateRoomObjectUserFigure === asuKaare) {
    if (asuOmaOminaisuus) e.updateRoomObjectUserFigure = asuAlkup;
    else delete e.updateRoomObjectUserFigure;
  }
  asuAlkup = null;
  asuKaare = null;
  asuOmaOminaisuus = false;
};

const paivitaVartijaAsut = () => {
  if (!paalla) return;
  vartijaNimet.clear();
  if (palvelinTila && Array.isArray(palvelinTila.pelaajat)) {
    for (const p of palvelinTila.pelaajat) {
      if (p && p.vartija && p.nimi) vartijaNimet.add(String(p.nimi));
    }
  }
  if (vartijaNimet.size > 0) asennaAsuKoukku();

  const s = istunto();
  const ud = s && s.userDataManager;
  const nakyvat = new Set();
  for (const o of e.getRoomObjects(huone, KAT_HAHMOT) || []) {
    if (!o || o.type !== 'user') continue;
    nakyvat.add(o.id);
    const u = ud && typeof ud.getUserDataByIndex === 'function' ? ud.getUserDataByIndex(o.id) : null;
    const nimi = u && u.name ? String(u.name) : '';
    const onVartija = Boolean(nimi && vartijaNimet.has(nimi));
    if (onVartija) {
      if (!vartijaAlkuperaiset.has(o.id)) {
        vartijaAlkuperaiset.set(o.id, lueAlkuperainenAsu(o.id));
      }
      const orig = vartijaAlkuperaiset.get(o.id);
      let nytFig = null;
      try { nytFig = o.model && typeof o.model.getValue === 'function' ? o.model.getValue('figure') : null; } catch (err) {}
      if (nytFig !== VARTIJA_ASU) {
        asetaPaikallinenAsu(o.id, VARTIJA_ASU, orig.gender, orig.subType, orig.isRiding);
      }
    } else if (vartijaAlkuperaiset.has(o.id)) {
      const orig = vartijaAlkuperaiset.get(o.id);
      vartijaAlkuperaiset.delete(o.id);
      if (orig && orig.figure) {
        asetaPaikallinenAsu(o.id, orig.figure, orig.gender, orig.subType, orig.isRiding);
      }
    }
  }
  for (const [roomIndex] of [...vartijaAlkuperaiset]) {
    if (!nakyvat.has(roomIndex)) vartijaAlkuperaiset.delete(roomIndex);
  }
};

// ---- Pukukopin valinta ja paluulaatta

let koppiUi = null;
let koppiKylla = null;
let koppiEi = null;
let viimKoppiRuutu = null;
let viimPaluu = false;

const kasitteleKoppiKylla = (ev) => {
  if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
  piilotaKoppiUi();
  lahetaPalvelimelle({ t: 'vartija', paalla: true });
};

const kasitteleKoppiEi = (ev) => {
  if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
  piilotaKoppiUi();
};

const luoKoppiUi = () => {
  if (koppiUi || typeof document === 'undefined' || !document.body) return koppiUi;
  const box = document.createElement('div');
  box.setAttribute('data-squid1369', 'pukukoppi');
  box.style.cssText = 'position:fixed;bottom:64px;left:50%;transform:translateX(-50%);z-index:99998;pointer-events:auto;'
    + 'display:none;flex-direction:column;gap:8px;align-items:center;padding:10px 14px;border-radius:8px;'
    + 'background:rgba(0,0,0,0.82);border:1px solid #555;color:#fff;font:600 14px/1.3 sans-serif;text-align:center;';

  const nappiTyyli = 'padding:8px 14px;border:1px solid #555;border-radius:6px;background:rgba(24,26,28,.95);'
    + 'color:#fff;font:600 13px/1.3 sans-serif;cursor:pointer;touch-action:manipulation;';

  const kylla = document.createElement('button');
  kylla.type = 'button';
  kylla.textContent = 'Pue vartijan asu ja ota sniperin paikka';
  kylla.style.cssText = nappiTyyli + 'border-color:#e0569c;';

  const ei = document.createElement('button');
  ei.type = 'button';
  ei.textContent = 'Ei kiitos';
  ei.style.cssText = nappiTyyli;

  if (typeof kylla.addEventListener === 'function') {
    for (const t of ['pointerdown', 'mousedown', 'mouseup']) kylla.addEventListener(t, estaaAaniKohdistus);
    kylla.addEventListener('click', kasitteleKoppiKylla);
  }
  if (typeof ei.addEventListener === 'function') {
    for (const t of ['pointerdown', 'mousedown', 'mouseup']) ei.addEventListener(t, estaaAaniKohdistus);
    ei.addEventListener('click', kasitteleKoppiEi);
  }

  box.appendChild(kylla);
  box.appendChild(ei);
  document.body.appendChild(box);
  koppiUi = box;
  koppiKylla = kylla;
  koppiEi = ei;
  return koppiUi;
};

const naytaKoppiUi = () => {
  const el = luoKoppiUi();
  if (el) el.style.display = 'flex';
};

const piilotaKoppiUi = () => {
  if (koppiUi) koppiUi.style.display = 'none';
};

const poistaKoppiUi = () => {
  if (koppiKylla && typeof koppiKylla.removeEventListener === 'function') {
    for (const t of ['pointerdown', 'mousedown', 'mouseup']) koppiKylla.removeEventListener(t, estaaAaniKohdistus);
    koppiKylla.removeEventListener('click', kasitteleKoppiKylla);
  }
  if (koppiEi && typeof koppiEi.removeEventListener === 'function') {
    for (const t of ['pointerdown', 'mousedown', 'mouseup']) koppiEi.removeEventListener(t, estaaAaniKohdistus);
    koppiEi.removeEventListener('click', kasitteleKoppiEi);
  }
  if (koppiUi && typeof koppiUi.remove === 'function') koppiUi.remove();
  else if (koppiUi && koppiUi.parentNode && typeof koppiUi.parentNode.removeChild === 'function') {
    koppiUi.parentNode.removeChild(koppiUi);
  }
  koppiUi = null;
  koppiKylla = null;
  koppiEi = null;
};

const tarkistaVoittajaRuudut = (s) => {
  if (!s) return;
  const omaT = omaPalvelinTila();
  const kopissa = onkoPukukoppi(s.x, s.y);
  const koppiAvain = kopissa ? `${s.x},${s.y}` : null;
  if (kopissa && koppiAvain !== viimKoppiRuutu) {
    if (omaT && omaT.voittaja) {
      if (omaT.vartija) {
        if (!viimKoppiRuutu) {
          lahetaPalvelimelle({ t: 'vartija', paalla: false });
          piilotaKoppiUi();
        }
      } else {
        naytaKoppiUi();
      }
    } else {
      piilotaKoppiUi();
    }
  } else if (!kopissa && viimKoppiRuutu) {
    piilotaKoppiUi();
  }
  viimKoppiRuutu = koppiAvain;

  const paluulla = onkoPaluu(s.x, s.y);
  if (paluulla) {
    if (!viimPaluu && omaT && omaT.vartija) {
      lahetaPalvelimelle({ t: 'vartija', paalla: false });
    }
    suoritaSiirry('paluu');
  }
  viimPaluu = paluulla;
};

// ---- Kuolleen makaaminen ja kävelyn esto (paikallinen asento + freeze/unfreeze + klikkauksen nieleminen)

const makaavatIndeksit = new Set(); // roomIndex, joille asetettu 'lay'
let omaMakaa = false;
let omaJaa = false;
// Siirto muistaa kävelyluvan lähtöhetkeltä ja palauttaa sen perillä: jos se ehti nähdä pelaajan lukittuna,
// lukko jäisi päälle. Siksi vapautus lähetetään vielä kerran, kun paikka on vaihtunut.
let vapautaPerilla = false;

// Palvelimen tilapaketti asettaa kaatuneen hahmon hetkeksi pystyyn, ja se näkyi vilkkumisena.
// Kaatuneelle välitetään siksi aina makuuasento, jo ennen piirtoa.
let asentoAlku = null;
let asentoOma = false;
const asennaAsentoKoukku = () => {
  if (asentoAlku || typeof e.updateRoomObjectUserPosture !== 'function') return;
  asentoOma = Object.prototype.hasOwnProperty.call(e, 'updateRoomObjectUserPosture');
  asentoAlku = e.updateRoomObjectUserPosture;
  const alku = asentoAlku;
  e.updateRoomObjectUserPosture = function asentoKoukku(rid, roomIndex, asento, param) {
    if (rid === huone && asento !== 'lay' && makaavatIndeksit.has(roomIndex)) return alku.call(this, rid, roomIndex, 'lay', '');
    return alku.apply(this, arguments);
  };
};
const poistaAsentoKoukku = () => {
  if (!asentoAlku) return;
  if (asentoOma) e.updateRoomObjectUserPosture = asentoAlku;
  else delete e.updateRoomObjectUserPosture;
  asentoAlku = null;
};

const asetaHahmoAsento = (roomIndex, asento) => {
  const aseta = asentoAlku || e.updateRoomObjectUserPosture;
  if (typeof aseta !== 'function') return false;
  try {
    aseta.call(e, huone, roomIndex, asento, '');
    return true;
  } catch (err) {
    return false;
  }
};

const lahetaPiiloKomento = (komento) => {
  const s = istunto();
  if (!s || typeof s.sendChatMessage !== 'function') return false;
  asennaKoukku();
  s.sendChatMessage(komento, 0);
  loki.push({ piiloKomento: komento });
  return true;
};

const asetaOmaJaa = (lukittu, pakota = false) => {
  const arvo = Boolean(lukittu);
  if (!pakota && arvo === omaJaa) return;
  if (arvo) {
    if (lahetaPiiloKomento(PIILO_KAADU)) omaJaa = true;
  } else {
    lahetaPiiloKomento(PIILO_NOUSE);
    omaJaa = false;
  }
};

const paivitaMakaavat = (synkronoiOma = true) => {
  const makaavatNimet = new Set();
  if (palvelinTila && Array.isArray(palvelinTila.pelaajat)) {
    for (const p of palvelinTila.pelaajat) {
      if (p && p.makaa && p.nimi) makaavatNimet.add(String(p.nimi));
    }
  }
  const omaT = omaPalvelinTila();
  if (synkronoiOma && omaT) {
    const makaaNyt = Boolean(omaT.makaa);
    omaMakaa = makaaNyt;
    asetaOmaJaa(makaaNyt);
  }
  const omaN = omaNimi();
  if (!synkronoiOma && omaMakaa && omaN) {
    makaavatNimet.add(omaN);
  } else if (!synkronoiOma && !omaMakaa && omaN) {
    makaavatNimet.delete(omaN);
  }

  const s = istunto();
  const ud = s && s.userDataManager;
  const nakyvat = new Set();
  for (const o of e.getRoomObjects(huone, KAT_HAHMOT) || []) {
    if (!o || o.type !== 'user') continue;
    nakyvat.add(o.id);
    const u = ud && typeof ud.getUserDataByIndex === 'function' ? ud.getUserDataByIndex(o.id) : null;
    const nimi = u && u.name ? String(u.name) : '';
    if (nimi && makaavatNimet.has(nimi)) {
      asennaAsentoKoukku();
      makaavatIndeksit.add(o.id);
      asetaHahmoAsento(o.id, 'lay');
    } else if (makaavatIndeksit.has(o.id)) {
      makaavatIndeksit.delete(o.id);
      asetaHahmoAsento(o.id, 'std');
    }
  }
  for (const roomIndex of [...makaavatIndeksit]) {
    if (!nakyvat.has(roomIndex)) makaavatIndeksit.delete(roomIndex);
  }
};

const palautaKaikkiMakaavat = () => {
  for (const roomIndex of [...makaavatIndeksit]) {
    if (e.getRoomObject(huone, roomIndex, KAT_HAHMOT)) {
      asetaHahmoAsento(roomIndex, 'std');
    }
  }
  makaavatIndeksit.clear();
  poistaAsentoKoukku();
  omaMakaa = false;
  if (omaJaa) asetaOmaJaa(false);
};

// ---- Sniperin tähtäin, kohdemerkit ja luotijuovat (overlay canvas, pointer-events: none)

let efektiCanvas = null;
let efektiRaf = 0;
let efektiKuuntelijatAsennettu = false;
let hiiriX = 0;
let hiiriY = 0;
let hiiriAlustettu = false;
let klikkausX = null;
let klikkausY = null;
const aktiivisetJuovat = [];
let piirretytKohdeMerkit = [];

const onKosketusnaytto = () => {
  try {
    return typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(pointer: coarse)').matches;
  } catch (err) {
    return false;
  }
};

const sniperIkkunaAukiOma = () => {
  if (!paalla || !palvelinTila || !palvelinTila.sniperIkkuna) return false;
  const omaT = omaPalvelinTila();
  const omaLoc = lueSijainti();
  return Boolean(omaT && omaT.vartija && omaLoc && luoPelaajanAlue(omaLoc.x, omaLoc.y) === 'parveke');
};

const haeKohteenRuutu = (m) => {
  if (!m) return null;
  let z = Number.isFinite(m.z) ? Number(m.z) : 0;
  if (!Number.isFinite(m.z) && m.kohdeNimi) {
    const s = istunto();
    const ud = s && s.userDataManager;
    if (ud && typeof ud.getUserDataByIndex === 'function') {
      for (const o of e.getRoomObjects(huone, KAT_HAHMOT) || []) {
        if (!o || o.type !== 'user') continue;
        const u = ud.getUserDataByIndex(o.id);
        if (u && String(u.name) === String(m.kohdeNimi) && typeof o.getLocation === 'function') {
          const l = o.getLocation();
          if (l && Number.isFinite(l.z)) { z = l.z; break; }
        }
      }
    }
  }
  return ruutuKohta({ x: Number(m.x), y: Number(m.y), z });
};

const lisaaLaukausEfekti = (m) => {
  if (!paalla || !m || !Number.isFinite(Number(m.x)) || !Number.isFinite(Number(m.y))) return;
  const kohdePt = haeKohteenRuutu(m);
  if (!kohdePt) return;
  const sk = (kohdePt.kangas && kohdePt.kangas.scale) || 1;
  const nyt = Date.now();
  const lahteet = [];
  if (m.ampuja === 'pelaaja') {
    const o = etsiVartijaObjekti(m);
    const l = o && typeof o.getLocation === 'function' ? o.getLocation() : null;
    if (l) {
      const p = ruutuKohta(l);
      if (p) lahteet.push(p);
    }
  } else if (Array.isArray(m.sniperit)) {
    for (const sid of m.sniperit) {
      const o = e.getRoomObject(huone, sid, KAT_LATTIA);
      const l = o && typeof o.getLocation === 'function' ? o.getLocation() : null;
      if (!l) continue;
      const p = ruutuKohta(l);
      if (p) lahteet.push(p);
    }
  }
  for (const ampujaPt of lahteet) {
    const paat = laskeJuovaPaat(ampujaPt, kohdePt, sk);
    if (paat) aktiivisetJuovat.push({ ...paat, alku: nyt });
  }
  if (lahteet.length) varmistaEfektiSilmukka();
};

const paivitaKohdeMerkit = () => {
  const uudet = [];
  if (!sniperIkkunaAukiOma() || !kohdeIdt.size || !palvelinTila || !Array.isArray(palvelinTila.pelaajat)) {
    piirretytKohdeMerkit = uudet;
    return uudet;
  }
  const s = istunto();
  const ud = s && s.userDataManager;
  if (!ud || typeof ud.getUserDataByIndex !== 'function') {
    piirretytKohdeMerkit = uudet;
    return uudet;
  }
  const nimiKartta = new Map();
  for (const p of palvelinTila.pelaajat) {
    if (p && kohdeIdt.has(Number(p.id)) && p.nimi) {
      nimiKartta.set(String(p.nimi), Number(p.id));
    }
  }
  for (const o of e.getRoomObjects(huone, KAT_HAHMOT) || []) {
    if (!o || o.type !== 'user' || typeof o.getLocation !== 'function') continue;
    const u = ud.getUserDataByIndex(o.id);
    if (!u || !u.name) continue;
    const nimi = String(u.name);
    if (!nimiKartta.has(nimi)) continue;
    const pt = ruutuKohta(o.getLocation());
    if (!pt) continue;
    const sk = (pt.kangas && pt.kangas.scale) || 1;
    const box = laskeKohdeLaatikko(pt.x, pt.y, sk);
    uudet.push({ id: nimiKartta.get(nimi), nimi, objectId: o.id, ...box });
  }
  piirretytKohdeMerkit = uudet;
  return uudet;
};

const luoEfektiCanvas = () => {
  if (efektiCanvas || typeof document === 'undefined' || !document.body) return efektiCanvas;
  const c = document.createElement('canvas');
  c.setAttribute('data-squid1369', 'tahtain');
  c.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;z-index:99995;pointer-events:none;display:none;';
  document.body.appendChild(c);
  efektiCanvas = c;
  return efektiCanvas;
};

const piirraEfektitNyt = (nyt = Date.now()) => {
  for (let i = aktiivisetJuovat.length - 1; i >= 0; i--) {
    if ((nyt - aktiivisetJuovat[i].alku) >= LAUKAUS_JUOVA_MS) {
      aktiivisetJuovat.splice(i, 1);
    }
  }
  const merkit = paivitaKohdeMerkit();
  const naytaTahtain = sniperIkkunaAukiOma() && !onKosketusnaytto();
  const tarvitaan = aktiivisetJuovat.length > 0 || merkit.length > 0 || naytaTahtain;
  if (!tarvitaan) {
    if (efektiCanvas) {
      efektiCanvas.style.display = 'none';
      if (efektiCanvas.dataset) efektiCanvas.dataset.tahtain = '0';
    }
    return false;
  }
  const c = luoEfektiCanvas();
  if (!c) return true;
  const w = Math.max(1, Number(window.innerWidth) || 800);
  const h = Math.max(1, Number(window.innerHeight) || 600);
  if (c.width !== w) c.width = w;
  if (c.height !== h) c.height = h;
  c.style.display = 'block';
  if (c.dataset) c.dataset.tahtain = naytaTahtain ? '1' : '0';
  const ctx = typeof c.getContext === 'function' ? c.getContext('2d') : null;
  if (!ctx) return true;
  if (typeof ctx.clearRect === 'function') ctx.clearRect(0, 0, w, h);

  for (const m of merkit) piirraKohdeMerkki(ctx, m);
  for (const j of aktiivisetJuovat) piirraLaukausEfekti(ctx, j, nyt - j.alku);
  if (naytaTahtain) {
    const tx = hiiriAlustettu ? hiiriX : w / 2;
    const ty = hiiriAlustettu ? hiiriY : h / 2;
    const jaljellaMs = sniperIkkunaLoppuuAt > 0
      ? Math.max(0, sniperIkkunaLoppuuAt - nyt)
      : (palvelinTila ? Number(palvelinTila.ikkunaMs) || 0 : 0);
    piirraTahtain(ctx, w, h, tx, ty, jaljellaMs / 1000);
  }
  return true;
};

const efektiSilmukka = () => {
  efektiRaf = 0;
  if (!paalla) return;
  const jatka = piirraEfektitNyt(Date.now());
  if (jatka && paalla && typeof requestAnimationFrame === 'function') {
    efektiRaf = requestAnimationFrame(efektiSilmukka);
  }
};

const varmistaEfektiSilmukka = () => {
  if (!paalla) return;
  const jatka = piirraEfektitNyt(Date.now());
  if (jatka && !efektiRaf && typeof requestAnimationFrame === 'function') {
    efektiRaf = requestAnimationFrame(efektiSilmukka);
  }
};

const kasitteleHiiriLiike = (ev) => {
  if (!ev || !Number.isFinite(ev.clientX) || !Number.isFinite(ev.clientY)) return;
  hiiriX = ev.clientX;
  hiiriY = ev.clientY;
  hiiriAlustettu = true;
  if (sniperIkkunaAukiOma() && !onKosketusnaytto()) piirraEfektitNyt(Date.now());
};

const kasitteleOsoitinAlas = (ev) => {
  if (!ev || !Number.isFinite(ev.clientX) || !Number.isFinite(ev.clientY)) return;
  klikkausX = ev.clientX;
  klikkausY = ev.clientY;
  hiiriX = ev.clientX;
  hiiriY = ev.clientY;
  hiiriAlustettu = true;
};

const asennaEfektiKuuntelijat = () => {
  if (efektiKuuntelijatAsennettu || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  window.addEventListener('mousemove', kasitteleHiiriLiike, true);
  window.addEventListener('mousedown', kasitteleOsoitinAlas, true);
  window.addEventListener('pointerdown', kasitteleOsoitinAlas, true);
  efektiKuuntelijatAsennettu = true;
};

const poistaEfektiKuuntelijat = () => {
  if (!efektiKuuntelijatAsennettu || typeof window === 'undefined' || typeof window.removeEventListener !== 'function') return;
  window.removeEventListener('mousemove', kasitteleHiiriLiike, true);
  window.removeEventListener('mousedown', kasitteleOsoitinAlas, true);
  window.removeEventListener('pointerdown', kasitteleOsoitinAlas, true);
  efektiKuuntelijatAsennettu = false;
};

const poistaEfektiCanvas = () => {
  if (efektiRaf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(efektiRaf);
  efektiRaf = 0;
  aktiivisetJuovat.length = 0;
  piirretytKohdeMerkit = [];
  kohdeIdt.clear();
  sniperIkkunaLoppuuAt = 0;
  if (efektiCanvas) {
    if (typeof efektiCanvas.remove === 'function') efektiCanvas.remove();
    else if (efektiCanvas.parentNode && typeof efektiCanvas.parentNode.removeChild === 'function') {
      efektiCanvas.parentNode.removeChild(efektiCanvas);
    }
    efektiCanvas = null;
  }
};

// ---- Sniperin klikkauskuuntelija (ei kävelyä eikä infotaulua)

let sniperKuuntelijaAsennettu = false;

const pysaytaKlikkaus = (ev) => {
  try {
    if (ev.eventId != null && e._roomObjectEventHandler && typeof e._roomObjectEventHandler.setMouseEventId === 'function') {
      e._roomObjectEventHandler.setMouseEventId(0, 'click', ev.eventId);
    }
  } catch (err) {}
  try {
    if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
  } catch (err) {}
  try {
    if (e.events && typeof e.events.dispatchEvent === 'function') {
      e.events.dispatchEvent({ type: 'REOE_DESELECTED', objectId: -1, roomId: huone });
    }
  } catch (err) {}
};

const kasitteleSniperKlikkaus = (ev) => {
  if (!paalla || !ev) return;
  if (omaMakaa) {
    pysaytaKlikkaus(ev);
    loki.push({ klikkausEstetty: true, category: ev.category, objectId: ev.objectId });
    return;
  }
  if (!sniperIkkunaAukiOma()) return;

  // Kesken sniperi-ikkunan klikkaus lattiaan tai esineeseen ei saa kävelyttää ampujaa pois muurilta.
  pysaytaKlikkaus(ev);

  const omaIdx = omaIndeksi();
  if (ev.category === KAT_HAHMOT && (omaIdx == null || ev.objectId !== omaIdx)) {
    const s = istunto();
    const ud = s && s.userDataManager;
    const u = ud && typeof ud.getUserDataByIndex === 'function' ? ud.getUserDataByIndex(ev.objectId) : null;
    if (u && u.name) {
      const kohdeObj = e.getRoomObject(huone, ev.objectId, KAT_HAHMOT);
      const kl = kohdeObj && typeof kohdeObj.getLocation === 'function' ? kohdeObj.getLocation() : null;
      const kAlue = kl ? luoPelaajanAlue(kl.x, kl.y) : null;
      if (kAlue !== 'lounge' && kAlue !== 'parveke') {
        lahetaPalvelimelle({ t: 'ammu', kohde: String(u.name) });
        loki.push({ sniperAmmu: String(u.name), objectId: ev.objectId });
        return;
      }
    }
  }

  // Anteeksiantava klikkaus: jos ei osuttu hahmoon mutta osuttiin piirretyn kohdemerkin alueelle.
  const px = Number.isFinite(ev.clientX) ? ev.clientX : Number.isFinite(ev.x) ? ev.x : (klikkausX != null ? klikkausX : (hiiriAlustettu ? hiiriX : null));
  const py = Number.isFinite(ev.clientY) ? ev.clientY : Number.isFinite(ev.y) ? ev.y : (klikkausY != null ? klikkausY : (hiiriAlustettu ? hiiriY : null));
  paivitaKohdeMerkit();
  const osuma = osuuKohdeMerkkiin(px, py, piirretytKohdeMerkit);
  if (osuma && osuma.nimi) {
    lahetaPalvelimelle({ t: 'ammu', kohde: String(osuma.nimi) });
    loki.push({ sniperAmmu: String(osuma.nimi), objectId: osuma.objectId, anteeksiantava: true });
  }
};

const asennaSniperKuuntelija = () => {
  if (sniperKuuntelijaAsennettu) return;
  if (!e.events || typeof e.events.addEventListener !== 'function') return;
  e.events.addEventListener('ROE_MOUSE_CLICK', kasitteleSniperKlikkaus);
  sniperKuuntelijaAsennettu = true;
};

const poistaSniperKuuntelija = () => {
  if (!sniperKuuntelijaAsennettu) return;
  if (e.events && typeof e.events.removeEventListener === 'function') {
    e.events.removeEventListener('ROE_MOUSE_CLICK', kasitteleSniperKlikkaus);
  }
  sniperKuuntelijaAsennettu = false;
};

const kasitteleOmaSijainti = (s) => {
  if (!s) return;
  const punainenNyt = Boolean(palvelinTila && palvelinTila.vaihe === 3);
  if (!viimSijainti || s.x !== viimSijainti.x || s.y !== viimSijainti.y || s.d !== viimSijainti.d) {
    const paikkaVaihtui = !viimSijainti || s.x !== viimSijainti.x || s.y !== viimSijainti.y;
    const kaantyiPaikallaan = !paikkaVaihtui && Boolean(viimSijainti) && s.d !== viimSijainti.d;
    const punaisella = Boolean(kaantyiPaikallaan && viimSuuntaPunaisella && punainenNyt);
    viimSijainti = s;
    const viesti = { t: 'sijainti', x: s.x, y: s.y, d: s.d };
    if (punaisella) viesti.punaisella = true;
    lahetaPalvelimelle(viesti);
    if (paikkaVaihtui && vapautaPerilla) {
      vapautaPerilla = false;
      if (!omaMakaa) lahetaPiiloKomento(PIILO_NOUSE);
    }
  }
  viimSuuntaPunaisella = punainenNyt;
  tarkistaVoittajaRuudut(s);
};

const tarkistaOmaSijainti = () => {
  if (!yhteysAuki) return;
  if (!heiLahetetty) {
    lahetaHeiJosValmis();
    return;
  }
  kasitteleOmaSijainti(lueSijainti());
};

const suoritaSiirry = (kohde) => {
  if (kohde === 'lounge' && !ON_LOUNGE) {
    loki.push({ siirry: 'lounge_ohitettu' });
    return;
  }
  if (kohde !== 'pudotus' && kohde !== 'lahto' && kohde !== 'lounge' && kohde !== 'paluu') return;

  const komento = kohde === 'lounge' ? PIILO_LOUNGE : kohde === 'paluu' ? PIILO_PALUU : PIILO_KOMENTO;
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
  s.sendChatMessage(komento, 0);
  loki.push({ siirry: 'lahetetty', kohde, komento });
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
    if (m.vaihe !== 3) viimSuuntaPunaisella = false;
    if (m.sniperIkkuna && m.vaihe === 1) {
      sniperIkkunaLoppuuAt = nyt + (Number(m.ikkunaMs) || 0);
    } else {
      sniperIkkunaLoppuuAt = 0;
      kohdeIdt.clear();
    }
    if (!sniperIkkunaAukiOma()) {
      kohdeIdt.clear();
    }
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
    if (m.vaihe === 0 || m.vaihe === 3 || aktiivisetSniperit.size === 0) {
      sniperKohteet.clear();
      sniperKohde = null;
    } else {
      if (m.sniperKohteet && typeof m.sniperKohteet === 'object') {
        for (const [sidStr, k] of Object.entries(m.sniperKohteet)) {
          const sid = Number(sidStr);
          if (Number.isFinite(sid) && k && Number.isFinite(k.x) && Number.isFinite(k.y)) {
            sniperKohteet.set(sid, { x: k.x, y: k.y });
          }
        }
      }
      if (m.sniperKohde && Number.isFinite(m.sniperKohde.x) && Number.isFinite(m.sniperKohde.y)) {
        sniperKohde = { x: m.sniperKohde.x, y: m.sniperKohde.y };
        for (const sid of aktiivisetSniperit) {
          if (!sniperKohteet.has(sid)) sniperKohteet.set(sid, { x: m.sniperKohde.x, y: m.sniperKohde.y });
        }
      }
    }
    asetaSniperit([...aktiivisetSniperit], sniperKohde, sniperKohteet);
    paivitaVartijaAsut();
    paivitaMakaavat();
    paivitaUi(nyt);
    varmistaEfektiSilmukka();
    return;
  }

  if (m.t === 'kohteet') {
    kohdeIdt = new Set(Array.isArray(m.idt) ? m.idt.map(Number).filter(Number.isFinite) : []);
    varmistaEfektiSilmukka();
    return;
  }

  if (m.t === 'sniperit') {
    const lista = Array.isArray(m.sniperit) ? m.sniperit : [];
    if (m.tila === 'tahtaa') {
      if (Number.isFinite(m.kohdeX) && Number.isFinite(m.kohdeY)) {
        sniperKohde = { x: m.kohdeX, y: m.kohdeY };
        for (const id of lista) sniperKohteet.set(id, { x: m.kohdeX, y: m.kohdeY });
      }
      for (const id of lista) aktiivisetSniperit.add(id);
    } else if (m.tila === 'lepo') {
      for (const id of lista) {
        aktiivisetSniperit.delete(id);
        sniperKohteet.delete(id);
      }
      if (aktiivisetSniperit.size === 0) sniperKohde = null;
    }
    asetaSniperit([...aktiivisetSniperit], sniperKohde, sniperKohteet);
    return;
  }

  if (m.t === 'laukaus') {
    kohdeIdt.delete(Number(m.kohdeId));
    if (m.ampuja === 'pelaaja') {
      kaannaVartija(m);
    } else if (m.ampuja === 'npc' && Array.isArray(m.sniperit) && Number.isFinite(Number(m.x)) && Number.isFinite(Number(m.y))) {
      for (const sid of m.sniperit) {
        aktiivisetSniperit.add(sid);
        sniperKohteet.set(sid, { x: Number(m.x), y: Number(m.y) });
      }
      asetaSniperit([...aktiivisetSniperit], sniperKohde, sniperKohteet);
    }
    lisaaLaukausEfekti(m);
    soitaLaukaus();
    if (m.kohdeId === omaPalvelinId) {
      const aikaLoppui = palvelinTila && Number(palvelinTila.aikaMs) <= 0;
      asetaViesti(viestiTila, aikaLoppui ? 'Aika loppui.' : 'Liikuit punaisella. Olet pudonnut.', nyt);
      paivitaUi(nyt);
    }
    if (window.squid1369 && typeof window.squid1369.laukaus === 'function') {
      window.squid1369.laukaus(m);
    }
    varmistaEfektiSilmukka();
    loki.push({ laukaus: m.kohdeId, ampuja: m.ampuja });
    return;
  }

  if (m.t === 'maali') {
    if (m.id === omaPalvelinId) {
      viestiTila.viesti = '';
      viestiTila.viestiAsti = 0;
      viestiTila.maaliVihje = true;
      paivitaUi(nyt);
    }
    loki.push({ maali: m.id, nimi: m.nimi });
    return;
  }

  if (m.t === 'paluu_radalle') {
    viestiTila.maaliVihje = false;
    asetaViesti(viestiTila, PALUU_RADALLE_VIESTI, nyt);
    paivitaUi(nyt);
    loki.push({ paluuRadalle: true });
    return;
  }

  if (m.t === 'vaara_kohde') {
    asetaViesti(viestiTila, 'Väärä kohde, menetit vartijan paikan', nyt);
    paivitaUi(nyt);
    loki.push({ vaaraKohde: true });
    return;
  }

  if (m.t === 'kaadu') {
    omaMakaa = true;
    vapautaPerilla = false;
    asetaOmaJaa(true);
    paivitaMakaavat(false);
    loki.push({ kaadu: true });
    return;
  }

  if (m.t === 'nouse') {
    omaMakaa = false;
    vapautaPerilla = true;
    asetaOmaJaa(false, true);
    paivitaMakaavat(false);
    loki.push({ nouse: true });
    return;
  }

  if (m.t === 'siirry') {
    suoritaSiirry(m.kohde);
    return;
  }

  if (m.t === 'portti_komento') {
    const komento = m.tila === 1 ? PIILO_PORTTI_AUKI : m.tila === 0 ? PIILO_PORTTI_KIINNI : (typeof m.komento === 'string' ? m.komento : '');
    if (komento === PIILO_PORTTI_AUKI || komento === PIILO_PORTTI_KIINNI) {
      lahetaPiiloKomento(komento);
      loki.push({ porttiKomento: komento, tila: m.tila });
    }
    return;
  }

  if (m.t === 'etulahto') {
    asetaViesti(viestiTila, ETULAHTO_VIESTI, nyt);
    paivitaUi(nyt);
    loki.push({ etulahto: true });
    return;
  }

  if (m.t === 'virhe') {
    loki.push({ palvelinVirhe: m.syy });
  }
};

const yhteysKatkesi = () => {
  yhteysAuki = false;
  heiLahetetty = false;
  viimSuuntaPunaisella = false;
  viimPorttiRaportti = '';
  omaPalvelinId = 0;
  palvelinTila = null;
  aktiivisetSniperit.clear();
  sniperKohde = null;
  sniperKohteet.clear();
  kohdeIdt.clear();
  sniperIkkunaLoppuuAt = 0;
  aktiivisetJuovat.length = 0;
  piirretytKohdeMerkit = [];
  if (efektiCanvas) {
    efektiCanvas.style.display = 'none';
    if (efektiCanvas.dataset) efektiCanvas.dataset.tahtain = '0';
  }
  palautaKaikkiAsut();
  palautaVartijaKaannot();
  palautaKaikkiMakaavat();
  piilotaKoppiUi();
  viestiTila.maaliVihje = false;
  viestiTila.loungeVihje = false;
  asetaNukkeJaKello(0, null);
  asetaSniperit([]);
  palautaKaikkiEsineSuunnat();
  nukkeAaniEdellinen = null;
  viimVihrea = null;
  lopetaNukkeAani();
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
  if (!yhteysAuki || !heiLahetetty) return;
  const oma = omaIndeksi();
  if (oma == null) return;
  const punaisella = Boolean(palvelinTila && palvelinTila.vaihe === 3);

  // Tapahtumapohjainen vartalon suunnan luku (pään suuntaa ei lueta rikkeeksi).
  if (parser && Array.isArray(parser.statuses)) {
    for (const st of parser.statuses) {
      if (!st || st.id !== oma || !Number.isFinite(st.direction)) continue;
      if (!Number.isFinite(st.x) || !Number.isFinite(st.y)) continue;
      const d = (((Math.round(st.direction / 45)) % 8) + 8) % 8;
      if (!st.didMove) {
        kasitteleOmaSijainti({ x: Math.round(st.x), y: Math.round(st.y), d });
      }
    }
  }

  if (!eleet.length) return;
  for (const { unitId, ele } of eleet) {
    if (unitId === oma) {
      const viesti = { t: 'ele', ele };
      if (punaisella) viesti.punaisella = true;
      lahetaPalvelimelle(viesti);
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
          const tyonnos = omaIdx != null && p.roomIndex === omaIdx ? onkoTyonnosKaiku(p.message) : null;
          if (tyonnos && yhteysAuki && heiLahetetty) {
            const viesti = { t: 'ele', ele: tyonnos };
            if (palvelinTila && palvelinTila.vaihe === 3) viesti.punaisella = true;
            lahetaPalvelimelle(viesti);
            loki.push({ ele: tyonnos, unitId: p.roomIndex });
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
  const omaT = omaPalvelinTila();
  const teksti = paivitaViesti(viestiTila, {
    vaihe: palvelinTila ? palvelinTila.vaihe : null,
    laskentaKaynnissa: palvelinTila ? Boolean(palvelinTila.laskentaKaynnissa) : false,
    kello: kelloS,
    alue: l ? luoPelaajanAlue(l.x, l.y) : null,
    nyt,
    yhteysAuki,
    sniperIkkuna: palvelinTila ? Boolean(palvelinTila.sniperIkkuna) : false,
    ikkunaMs: palvelinTila ? (Number(palvelinTila.ikkunaMs) || 0) : 0,
    vartija: Boolean(omaT && omaT.vartija),
    voittaja: Boolean(omaT && omaT.voittaja),
    kopissa: Boolean(l && onkoPukukoppi(l.x, l.y)),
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
let viimVihrea = null;              // null = ei vielä nähty, silloin kesken olevaa vihreää ei lauleta
let laukausAaniPuuttuu = false;
const laukausAudiot = new Set();
let aaniNappi = null;
let aaniNappiMykka = null;
let hotelliAaniArvo = null;
let aaniAsetusKuuntelijaAsennettu = false;

const haeHotelliAani = () => {
  const sm = window.NitroDevTools && window.NitroDevTools.soundManager;
  return laskeHotelliAani(sm, hotelliAaniArvo);
};

const paivitaSoivienVoimakkuus = () => {
  const vol = haeHotelliAani();
  if (nukkeAani) {
    try { nukkeAani.volume = vol; } catch (err) {}
  }
  for (const a of laukausAudiot) {
    try { a.volume = vol; } catch (err) {}
  }
};

const kasitteleAaniAsetus = (ev) => {
  if (!ev || !Number.isFinite(ev.volumeFurni)) return;
  hotelliAaniArvo = Math.max(0, Math.min(1, ev.volumeFurni / 100));
  paivitaSoivienVoimakkuus();
};

const asennaAaniAsetusKuuntelija = () => {
  if (aaniAsetusKuuntelijaAsennettu || !e.events || typeof e.events.addEventListener !== 'function') return;
  e.events.addEventListener(HOTELLI_AANI_TAPAHTUMA, kasitteleAaniAsetus);
  aaniAsetusKuuntelijaAsennettu = true;
};

const poistaAaniAsetusKuuntelija = () => {
  if (!aaniAsetusKuuntelijaAsennettu) return;
  if (e.events && typeof e.events.removeEventListener === 'function') {
    e.events.removeEventListener(HOTELLI_AANI_TAPAHTUMA, kasitteleAaniAsetus);
  }
  aaniAsetusKuuntelijaAsennettu = false;
};

const sammutaSolmu = (solmu) => {
  aanet.delete(solmu);
  for (const osa of [solmu.src, solmu.osc]) {
    try { if (osa && typeof osa.stop === 'function') osa.stop(); } catch (err) {}
  }
  for (const osa of [solmu.src, solmu.osc, solmu.filter, solmu.gain]) {
    try { if (osa && typeof osa.disconnect === 'function') osa.disconnect(); } catch (err) {}
  }
};

const pysaytaAudioOlio = (a) => {
  if (!a) return;
  try { if (typeof a.pause === 'function') a.pause(); } catch (err) {}
  try { a.currentTime = 0; } catch (err) {}
};

const lopetaNukkeAani = () => {
  nukkeSoi = false;
  if (window.__squid1369NukkeAani && window.__squid1369NukkeAani !== nukkeAani) {
    pysaytaAudioOlio(window.__squid1369NukkeAani);
    window.__squid1369NukkeAani = null;
  }
  if (!nukkeAani) return;
  pysaytaAudioOlio(nukkeAani);
  if (window.__squid1369NukkeAani === nukkeAani) window.__squid1369NukkeAani = null;
};

const sammutaAanet = () => {
  lopetaNukkeAani();
  for (const a of [...laukausAudiot]) {
    laukausAudiot.delete(a);
    pysaytaAudioOlio(a);
  }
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

const soitaLaukausSynteesi = () => {
  const vol = haeHotelliAani();
  if (vol <= 0) return;
  const ctx = haeAudioContext();
  if (!ctx) return;
  try {
    const t = Number(ctx.currentTime) || 0;
    const gain = ctx.createGain();
    if (gain.gain) {
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.32 * vol, t + 0.005);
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

const soitaLaukaus = () => {
  const vol = haeHotelliAani();
  if (!paalla || mykka || vol <= 0) return;
  const AudioCtor = window.Audio;
  if (!laukausAaniPuuttuu && LAUKAUS_AANI_URL && typeof AudioCtor === 'function') {
    let a = null;
    try {
      a = new AudioCtor(LAUKAUS_AANI_URL);
      a.loop = false;
      a.preload = 'auto';
      try { a.volume = vol; } catch (err) {}
      laukausAudiot.add(a);
      const poista = () => { laukausAudiot.delete(a); };
      if (typeof a.addEventListener === 'function') {
        a.addEventListener('ended', poista);
      } else {
        a.onended = poista;
      }
      a.onerror = () => {
        poista();
        laukausAaniPuuttuu = true;
      };
      const p = a.play();
      if (p && typeof p.catch === 'function') {
        p.catch((err) => {
          poista();
          if (err && (err.name === 'AbortError' || err.name === 'NotAllowedError')) return;
          laukausAaniPuuttuu = true;
          soitaLaukausSynteesi();
        });
      }
      return;
    } catch (err) {
      if (a) laukausAudiot.delete(a);
      laukausAaniPuuttuu = true;
    }
  }
  soitaLaukausSynteesi();
};

const soitaKaannos = () => {
  const vol = haeHotelliAani();
  if (vol <= 0) return;
  const ctx = haeAudioContext();
  if (!ctx) return;
  try {
    const t = Number(ctx.currentTime) || 0;
    const gain = ctx.createGain();
    if (gain.gain) {
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.16 * vol, t + 0.01);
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
  const vol = haeHotelliAani();
  if (!paalla || mykka || vol <= 0 || nukkeAaniPuuttuu || !NUKKE_AANI_URL) return;
  const AudioCtor = window.Audio;
  if (typeof AudioCtor !== 'function') return;
  try {
    lopetaNukkeAani();
    if (!nukkeAani) {
      nukkeAani = new AudioCtor(NUKKE_AANI_URL);
      nukkeAani.loop = false;
    try { nukkeAani.volume = vol; } catch (err) {}
      nukkeAani.preload = 'auto';
      nukkeAani.onerror = () => {
        nukkeAaniPuuttuu = true;
        lopetaNukkeAani();
      };
      if (typeof nukkeAani.addEventListener === 'function') {
        nukkeAani.addEventListener('ended', () => { nukkeSoi = false; });
      }
    }
    nukkeAani.loop = false;
    try { nukkeAani.volume = vol; } catch (err) {}
    const kerroinRaaka = palvelinTila && Number(palvelinTila.nopeusKerroin);
    const kerroin = Number.isFinite(kerroinRaaka) && kerroinRaaka > 0 ? kerroinRaaka : 1;
    try {
      nukkeAani.playbackRate = kerroin;
      nukkeAani.preservesPitch = true;
      nukkeAani.mozPreservesPitch = true;
      nukkeAani.webkitPreservesPitch = true;
    } catch (err) {}
    window.__squid1369NukkeAani = nukkeAani;
    try { nukkeAani.currentTime = 0; } catch (err) {}
    nukkeSoi = true;
    const p = nukkeAani.play();
    if (p && typeof p.catch === 'function') {
      p.catch((err) => {
        if (err && (err.name === 'AbortError' || err.name === 'NotAllowedError')) {
          nukkeSoi = false;
          return;
        }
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
    // Laulu alkaa vain vihreän alusta, ei uutta vanhan päälle, ja soi loppuun myös kierroksen päättyessä (nukke 0).
    // Ajan loppuminen katkaisee laulun vain, kun kentällä on ammuttavia (palvelin kääntää nuken punaiseksi).
    const vihrea = yhteysAuki && !!palvelinTila && Number(palvelinTila.vaihe) === 2 && nukkeTila === 0 && !viestiTila.seis;
    const katkaise = !yhteysAuki || mykka || nukkeTila !== 0;
    if (vihrea && viimVihrea === false && !mykka && !nukkeSoi) aloitaNukkeAani();
    else if (katkaise && nukkeSoi) lopetaNukkeAani();
    if (palvelinTila) viimVihrea = vihrea;
    if (nukkeAaniEdellinen === 0 && nukkeTila === 1) soitaKaannos();
    nukkeAaniEdellinen = nukkeTila;
  }
};

// ---- Piirtojärjestys: reunaportti vehnäseinän eteen, kello säleikön eteen (vain oma näkymä)
const ETUALA_PORTTI = 0.01;         // seinäpala samassa ruudussa: syvyydet 0 … -0.002
const ETUALA_KELLO = 5;             // säleikkö ulottuu kellosta 3 ruutua eteenpäin
const ETUALA_SALE = 1;              // muurinpala kellon ruudussa peitti viereisen säleen reunan (0,66 syvyyttä)
const etualat = new Map();          // visualization -> { alku, oma }
const nostaEteen = (o, maara) => {
  const vis = o && o.visualization;
  if (!vis || typeof vis.update !== 'function' || etualat.has(vis)) return;
  const asetetut = new Map();       // sprite -> meidän asettamamme syvyys
  const nosta = () => {
    let muuttui = false;
    for (const q of vis.sprites || []) {
      if (!q || asetetut.get(q) === q.relativeDepth) continue;
      q.relativeDepth -= maara;
      asetetut.set(q, q.relativeDepth);
      muuttui = true;
    }
    if (muuttui && typeof vis.updateSpriteCounter === 'number') vis.updateSpriteCounter++;
  };
  const k = { alku: vis.update, asetetut, maara };
  k.oma = function (...a) { const r = k.alku.apply(this, a); nosta(); return r; };
  vis.update = k.oma;
  etualat.set(vis, k);
  nosta();
};
const paivitaEtualat = () => {
  for (const o of e.getRoomObjects(huone, KAT_LATTIA) || []) {
    if (!o || !o.model || typeof o.model.getValue !== 'function' || typeof o.getLocation !== 'function') continue;
    if (String(o.type).endsWith('re_linette')) { nostaEteen(o, ETUALA_SALE); continue; }
    if (Number(o.model.getValue('furniture_type_id')) !== PORTTI_TYPE_ID) continue;
    const l = o.getLocation();
    if (l && Math.round(l.x) === PORTTI.xMin && Math.round(l.y) === PORTTI.y) nostaEteen(o, ETUALA_PORTTI);
  }
  nostaEteen(etsiKello(), ETUALA_KELLO);
};
const palautaEtualat = () => {
  for (const [vis, k] of etualat) {
    if (vis.update === k.oma) vis.update = k.alku;
    for (const [q, d] of k.asetetut) if (q.relativeDepth === d) q.relativeDepth += k.maara;
    if (typeof vis.updateSpriteCounter === 'number') vis.updateSpriteCounter++;
  }
  etualat.clear();
};

// ---- Käynnistys

asennaKoukku();
asennaSniperKuuntelija();
asennaEfektiKuuntelijat();
asennaAaniAsetusKuuntelija();
luoAaniNappi();
const uiAjastin = setInterval(() => {
  if (!paalla) return;
  asennaKoukku();
  asennaSniperKuuntelija();
  asennaEfektiKuuntelijat();
  asennaAaniAsetusKuuntelija();
  tarkistaOmaSijainti();
  raportoiPorttiJosMuuttui();
  paivitaEtualat();
  paivitaVartijaAsut();
  paivitaMakaavat();
  paivitaUi();
  varmistaEfektiSilmukka();
}, UI_VALI_MS);

paivitaEtualat();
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
  poistaAaniAsetusKuuntelija();
  poistaKoppiUi();
  poistaSniperKuuntelija();
  poistaEfektiKuuntelijat();
  poistaEfektiCanvas();
  poistaAsuKoukku();
  poistaSijaintiKoukku();
  palautaKaikkiMakaavat();
  poistaKoukku();
  palautaKaikkiEsineSuunnat();
  palautaEsineTilat();
  palautaEtualat();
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
