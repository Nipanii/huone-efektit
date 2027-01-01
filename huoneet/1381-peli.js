// Huone 1369: pysähdyspelin huoneskripti (pelipalvelimen varassa).
//   Palvelin (kupla-squid.js) pitää pelitilan, laskennan, liikerikkeet, ampumajonon ja voittajat.
//   Client lukee oman sijainnin, suunnan ja eleet, piirtää nuken/kellon/sniperit paikallisesti
//   palvelimen tilasta, välittää 'laukaus'-viestin huoneet/1369.js:lle ja lähettää siirroissa
//   piilotetun 'squid-43'-komennon pienelle wired-laatikolle.
// Eleet: RoomUnitDanceParser, RoomUnitExpressionParser, RoomUnitStatusParser, AvatarAction (EXPRESSION_MAP).

const AS = (typeof window !== 'undefined' && window.squidAsetukset && typeof kupla !== 'undefined' && kupla && kupla.roomId && window.squidAsetukset[Number(kupla.roomId())]) || {}; // huonekohtaiset luvut (esim. 1381-asetukset.js)
const HUONE = AS.huone || 1369;
const KAT_LATTIA = 10;
const KAT_HAHMOT = 100;
const LOPETA_SALLITUT = new Set([245, 282, 1]);    // userId:t, joiden !lopeta päättää pelin
const PIILO_KOMENTO = 'squid-43';               // pienen wired-laatikon laukaisin (rivi 54)
const PIILO_LOUNGE = 'squid-lounge';            // loungeen (46,7)
const PIILO_PALUU = 'squid-paluu';              // paluulaatalta (49-50,11-12) odotusriville
const PIILO_KAADU = 'squid-kaadu';              // lukitsee pelaajan paikalleen (wf_act_freeze)
const PIILO_NOUSE = 'squid-nouse';              // vapauttaa pelaajan kävelyn (wf_act_unfreeze)
const PIILO_PORTTI_AUKI = 'squid-auki';         // avaa kaikki 32 lasiporttia (tila 1)
const PIILO_PORTTI_KIINNI = 'squid-kiinni';     // sulkee kaikki 32 lasiporttia (tila 0)
const ON_LOUNGE = true;                         // voittajien lounge ja pelaajasniperi käytössä
// Pelaajien verkkariasu (kp 31.12.2026 06:30), piirretään vain tässä selaimessa. Pää ja hiukset pysyvät omina.
const VERKKARIT = {
  M: 'ch-215-1408.cc-3512-1430-1408.lg-3521-1430-1408.sh-290-1408',
  F: 'ch-630-1408.cc-3513-1430-1408.lg-3521-1430-1408.sh-725-1408',
};
// Hatut (ha) ja päähineet (he) jäävät pois: omistaja 31.12.2026 06:49. Hiukset, lasit ja naama säilyvät.
const PAAN_OSAT = new Set(['hd', 'hr', 'ea', 'fa']);
const teeVerkkariAsu = (figure, sex) => {
  const paa = String(figure || '').split('.').filter((o) => PAAN_OSAT.has(o.split('-')[0]));
  if (!paa.length) return '';
  return paa.concat(VERKKARIT[String(sex || 'M').toUpperCase() === 'F' ? 'F' : 'M']).join('.');
};
// Palauttaa 'vartija', 'verkkarit' tai '' (oma asu).
const valitsePeliasu = (p) => {
  if (!p || p.botti) return '';
  if (p.vartija) return 'vartija';
  if (p.katsoja) return '';
  if (p.alue === 'lounge' || p.alue === 'parveke') return p.verkkarit ? 'verkkarit' : '';
  return 'verkkarit';
};
const VARTIJA_ASU = 'hd-180-1.ch-6589-1856-1408.lg-270-1856.sh-290-1408.ha-910000053-1856.fa-61156507';
const UUDELLEEN_MS = 5000;                      // sama kuin huoneet/1259-sim.js:34

const OLETUS_PALVELIMET = AS.palvelimet || [
  'wss://49-12-45-218.sslip.io/squid/1369/ws',
  'wss://static.218.45.12.49.clients.your-server.de/squid/1369/ws',
];

// Alueet ja esineet
const LAHTO = { xMin: 5, xMax: 35, yMin: 53, yMax: 54 };
const PORTTI = { xMin: 4, xMax: 35, y: 52 };
const PORTTI_TYPE_ID = 3699;
const KENTTA = { xMin: 5, xMax: 35, yMin: 10, yMax: 51 };
const MAALI = { xMin: 5, xMax: 35, yMin: 8, yMax: 9 };
const OVI = AS.ovi || [[28, 5], [28, 6]]; // takaseinän ovi (kaluste 28,4); rivi 5 on nyt kuljettava; sama kuin palvelimen OVI
const PUDOTUS_RIVI = 54;
const AMPUJA_ALUEET = AS.ampujaAlueet || [
  [0, 0, 37, 1],
  [0, 0, 1, 58],
];
const LOUNGE_ALUEET = AS.loungeAlueet || [
  [34, 1, 14, 1],
  [36, 2, 15, 2],
  [37, 4, 14, 10],
];
const PUKUKOPIT = AS.pukukopit || [
  { x: 49, y: 4, verkkarit: true },
  { x: 48, y: 4 },
];
const PALUU = AS.paluu || { xMin: 49, xMax: 50, yMin: 11, yMax: 12 };

const NUKKE_ID = AS.nukkeId || 1031889;     // ruutu 19,5 (tila 0 vihreä/lepo, 1 punainen)
const KELLO_ID = AS.kelloId || 1031920;
const KELLO_TYPE_ID = 3645;
const KELLO_RIVI = 3;                // kello ja säleikkö muurin rivillä: viivan ruuduissa ne tukkivat juoksijan tien
const KELLO_X = 19;
const KELLO_Y = 4;
const SNIPERIT = AS.sniperit || [1031897, 1031902, 1031904, 1031922, 1031896, 1033457, 1033461, 1033460, 1033459, 1031921];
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
const ISKU_MS = 700;                // osuman roiske ja ohilaukauksen hiekkapöly (31.12.2026)
const OSUMAMERKKI_MS = 420;         // ampujan oma osumamerkki
const LATAUS_SADE_PX = 20;           // latausrenkaan säde tähtäyskohdan ympärillä
const LAUKAUS_VALI_MS = 250;        // omistaja 1.1.2027 06:12: "delay between shots 0,25s", sama raja palvelimella
const REKYYLI_MS = 260;             // kaukoputken potku laukauksesta
const LAUKAUS_JUOVA_MS = 380;       // EHDOTUS (30.12.2026): luotijuovan tasainen häipymisaika ms
const SUULIEKKI_MS = 90;            // EHDOTUS (30.12.2026): suuliekin kesto ms (yksi lyhyt välähdys, ei vilku)
const AMPUJA_NOSTO_PX = 28;         // EHDOTUS (30.12.2026): aseen pään pystysuora nosto ampujan ruudusta px (skaalalla 1)
const PELAAJA_AMPUJA_NOSTO_PX = 62; // mitattu huoneessa 31.12.2026: muurilla seisova hahmo on kalustevartijaa alempana, 28 px alkoi muurin reunan alta
const KOHDE_NOSTO_PX = 38;          // mitattu huoneessa 31.12.2026: 18 px päättyi jalkoihin, 38 px osuu vartaloon (skaalalla 1)
const PIIPPU_NOJA_PX = 18;          // EHDOTUS (30.12.2026): aseen piipun siirtymä kohti kohdetta px (skaalalla 1)
const SUULIEKKI_SADE_PX = 11;       // EHDOTUS (30.12.2026): suuliekin säde px (skaalalla 1)
const TAHTAIN_SADE_PX = 120;        // EHDOTUS (30.12.2026): tähtäimen kirkkaan pyöreän alueen säde px
const TAHTAIN_TUMMENNUS = 0.58;     // EHDOTUS (30.12.2026): tähtäimen ulkopuolisen ruudun tummennus
// Omistaja 1.1.2027 02:17: ampuminen ilman kiikaria pois pelistä, koodi säilytetään. true = vanha tapa takaisin.
const AMMU_ILMAN_KIIKARIA = false;
const KAUKOPUTKI_ZOOM = 2;          // EHDOTUS (31.12.2026): kaukoputken suurennos (sama oletus kuin huoneet/kaukoputki-kierto.js:22)
const KAUKOPUTKI_MIN_SADE = 90;     // EHDOTUS (31.12.2026): sama kuin huoneet/kaukoputki-kierto.js:173
const KAUKOPUTKI_MAX_SADE = 520;    // EHDOTUS (31.12.2026): sama kuin huoneet/kaukoputki-kierto.js:173
const KAUKOPUTKI_OHI_MIN = 1.2;       // EHDOTUS (31.12.2026): kaukoputki aukeaa näin monen ruudun päähän kohteesta
const KAUKOPUTKI_OHI_MAX = 2.2;       // EHDOTUS (31.12.2026)
const KAUKOPUTKI_AVAUS_MIN = 14;        // EHDOTUS (1.1.2027): käsin avattu kiikari katsoo vähintään näin monen ruudun päähän, ei muurin juureen
const KAUKOPUTKI_OLETUS_KOHDE = { x: 20, y: 50, z: 0 }; // lähtöviivan edusta, josta pelaajat tulevat, jos ketään ei ole kentällä
const KAUKOPUTKI_MYKKA_LIPPU = 6;  // huoneet/kaukoputki-kierto.js:120 (figure_is_muted IGNORED 2 | HIDDEN 4)
const KILL_CAM_TV_ID = AS.tvId || 1034154;     // voittajien loungen TV (tv_flat, 43,4)
const KILL_CAM_TV_RUUTU = { x: -15, y: -56, w: 55, h: 40, kalle: 0.5 }; // tv_flat suunta 0: lasin vasen yläkulma ja koko, kalle = laskeva reuna (mitattu kuvasta 31.12.2026)
const KILL_CAM_KESTO_MS = 4500;     // EHDOTUS (31.12.2026): kill cam -uusinnan näyttöaika ms
const KILL_CAM_LEVEYS = 320;        // EHDOTUS (31.12.2026): kill cam -kanvaksen leveys px
const KILL_CAM_KORKEUS = 230;       // EHDOTUS (31.12.2026): kill cam -kanvaksen korkeus px
const KILL_CAM_LAUKAUS_OSUUS = 0.78; // EHDOTUS (31.12.2026): kohta uusinnasta jossa laukaus tapahtuu (jälkiosa näyttää kaatumisen)
const KILL_CAM_RUUTU_PX = 24;       // EHDOTUS (31.12.2026): yhden huoneruudun koko kill cam -näkymässä px
const TAHTAYS_MAX_NAYTE = 200;      // tähtäysnäytteiden enimmäismäärä 8 s ikkunassa (palvelin hyväksyy 240)
const TAHTAYS_COORD_MIN = -10;       // samat rajat kuin kupla-squid.js
const TAHTAYS_COORD_MAX = 80;
const TAHTAYS_VALI_MS = 50;         // EHDOTUS (31.12.2026): tähtäyksen tallennusväli ms
const KOHDE_KEHYS_L = 44;           // EHDOTUS (30.12.2026): kohdemerkin kehyksen leveys px (skaalalla 1)
const KOHDE_KEHYS_K = 74;           // EHDOTUS (30.12.2026): kohdemerkin kehyksen korkeus px (skaalalla 1)

const KOPPI_PUE_VIESTI = 'Sait vartijan asun ja sniperin paikan. Astu koppiin uudelleen riisuaksesi sen.';
const VERKKARIT_PUE_VIESTI = 'Puit pelaajan verkkarit. Astu koppiin uudelleen saadaksesi omat vaatteesi.';
const VERKKARIT_RIISU_VIESTI = 'Sait omat vaatteesi takaisin.';
const KOPPI_RIISU_VIESTI = 'Vartijan asu ja sniperin paikka poistettu.';
const AANI_KUVA_PAALLA = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5z" fill="currentColor" stroke="none"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.8 5.2a9.5 9.5 0 0 1 0 13.6"/></svg>';
const AANI_KUVA_POIS = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5z" fill="currentColor" stroke="none"/><path d="M16 9l5 6"/><path d="M21 9l-5 6"/></svg>';
const TAULU_KUVA = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 21h8"/><path d="M12 17v4"/><path d="M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M7 6H4v2a3 3 0 0 0 3 3"/><path d="M17 6h3v2a3 3 0 0 1-3 3"/></svg>';
const TOOLBAR_OLETUS_K = 72;          // mitattu: .nitro-toolbar korkeus 72 px (31.12.2026)
const ZOOMVINKKI_KOKO_KENTTA_PX = 1750; // tällä leveydellä koko kenttä näkyi lähdöstä zoomilla 0.5 (mitattu 31.12.2026)
const ZOOMVINKKI_TIETOKONE = 'Ctrl + hiiren rulla pelin päällä tai :zoom\u00a00.5 (takaisin :zoom\u00a01)';
// Nipistys vie vain tasoon 0,5 (kp 31.12.2026 18:42), siksi puhelimessa neuvotaan komento.
const ZOOMVINKKI_PUHELIN = 'kirjoita :zoom\u00a00.25 (takaisin :zoom\u00a01)';
const CHAT_VALI_PX = 10;              // EHDOTUS (31.12.2026): rako chattikentän yläreunan ja viestirivin välissä
const NAPPI_KOKO_PX = 44;             // EHDOTUS (31.12.2026): kosketusnäytölle helppo napin koko
const NAPPI_VALI_PX = 10;             // EHDOTUS (31.12.2026): väli vasemman reunan nappien välissä
const NAPPI_VASEN_PX = 12;            // EHDOTUS (31.12.2026): vasemman reunan marginaali
const KUOLEMA_ILMOITUS_MS = 7000;     // EHDOTUS (31.12.2026): yksittäisen kuolemailmoituksen näyttöaika ms
const KUOLEMA_HAIPYMA_MS = 800;       // EHDOTUS (31.12.2026): tasaisen loppuhäivytysvaiheen kesto ms
const KUOLEMA_MAX_NAKYVAT = 5;        // EHDOTUS (31.12.2026): enintään 5 riviä (+ N muuta), mahtuu matalallekin näytölle nappien yläpuolelle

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

// Kokonaan seinän takana olevat muurin ruudut; takamuurin seinä loppuu ruutuun x = 31. Sama raja on palvelimessa.
const AMPUJA_X_MAX = 31;
const ampujaPaikalla = (l) => luoPelaajanAlue(l.x, l.y) === 'parveke' && Math.round(l.x) <= AMPUJA_X_MAX;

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

const onkoVerkkarikoppi = (x, y) => {
  const rx = Math.round(x);
  const ry = Math.round(y);
  return PUKUKOPIT.some((k) => k.verkkarit && k.x === rx && k.y === ry);
};

const onkoPaluu = (x, y) => {
  const rx = Math.round(x);
  const ry = Math.round(y);
  return rx >= PALUU.xMin && rx <= PALUU.xMax && ry >= PALUU.yMin && ry <= PALUU.yMax;
};

// Onko piste kuperan monikulmion sisällä.
const pisteSisalla = (p, kulmat) => {
  let merkki = 0;
  for (let i = 0; i < kulmat.length; i++) {
    const a = kulmat[i], b = kulmat[(i + 1) % kulmat.length];
    const risti = Math.sign((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));
    if (risti && merkki && risti !== merkki) return false;
    if (risti) merkki = risti;
  }
  return true;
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

// Pelin tekstit englanniksi muille kuin suomalaisille (omistaja 1.1.2027 03:07). Suomi: Suomen aikavyöhyke tai suomi selaimen kielissä.
const onSuomi = (() => {
  try {
    const oma = typeof localStorage !== 'undefined' && localStorage ? localStorage.getItem('squid1369Kieli') : null;
    if (oma === 'fi' || oma === 'en') return oma === 'fi';
    if (typeof window === 'undefined' || !window.navigator || !window.navigator.language) return true;
    const kielet = [window.navigator.language, ...(window.navigator.languages || [])];
    return kielet.some((k) => /^fi\b/i.test(k)) || /Helsinki|Mariehamn/.test(Intl.DateTimeFormat().resolvedOptions().timeZone || '');
  } catch (err) { return true; }
})();
const ENGLANNIKSI = {
  'Yhteys peliin katkesi, yhdistetään uudelleen': 'Lost connection to the game, reconnecting',
  'Sait vartijan asun ja sniperin paikan. Astu koppiin uudelleen riisuaksesi sen.': 'You got the guard outfit and a sniper spot. Step into the booth again to take it off.',
  'Puit pelaajan verkkarit. Astu koppiin uudelleen saadaksesi omat vaatteesi.': 'You put on the player tracksuit. Step into the booth again to get your own clothes back.',
  'Sait omat vaatteesi takaisin.': 'You got your own clothes back.',
  'Vartijan asu ja sniperin paikka poistettu.': 'Guard outfit and sniper spot removed.',
  'Pääsit maaliin. Odota kierroksen loppua tai mene seinän ovesta.': 'You made it! Wait for the round to end or go through the door in the wall.',
  'Palasit radalle. Olet taas pelissä ja sinuun voidaan osua.': 'You are back on the field. You are in the game again and can be shot.',
  'Haluatko ampujaksi? Astu hohtavaan pukukoppiin, saat vartijan asun. Oikea koppi: pelaajan verkkarit.': 'Want to snipe? Step into the glowing booth for the guard outfit. Right booth: player tracksuit.',
  'Seuraa nuolia portaat ylös muurille. Ammut vasta nuolten päästä.': 'Follow the arrows up the stairs. You can only shoot from where they end.',
  'Pääse maaliin ennen kuin aika loppuu. Älä liiku, kun nukke katsoo.': 'Reach the finish before time runs out. Do not move when the doll is looking.',
  'Olit kentän puolella, sinut siirrettiin lähtöön.': 'You were on the field, so you were moved to the start.',
  'Olet mukana.': 'You are in.',
  'Rundin ampujat': 'Round snipers',
  Pelaaja: 'Player',
  Tapot: 'Kills',
  Pääosumat: 'Headshots',
  Raajaosumat: 'Limb hits',
  Hudit: 'Misses',
  Tarkkuus: 'Accuracy',
  'Kukaan ei ole vielä ampunut.': 'No shots yet.',
  'Sinuun osui. Et voi enää jatkaa peliä.': 'You were hit. You can no longer continue.',
  'Aika loppui.': 'Time ran out.',
  'Liikuit punaisella. Olet pudonnut.': 'You moved on red. You are out.',
  'Väärä kohde, menetit vartijan paikan': 'Wrong target, you lost your guard spot',
  'Komento ei onnistunut.': 'The command failed.',
  'Salasana toimii vasta, kun olet päässyt kerran maaliin.': 'The password works once you have reached the finish.',
  'Pelisi on kesken. Kokeile salasanaa sen jälkeen.': 'Your game is still on. Try the password after it.',
  'Olet jo loungen puolella.': 'You are already in the lounge.',
  'Supervedot eivät toimi tässä pelissä.': 'Super pull is off in this game.',
  'Salasana ei toimi juuri nyt.': 'The password is not working right now.',
  'Äänet mykistetty, ota ääni käyttöön': 'Muted, click to unmute',
  'Mykistä äänet': 'Mute sounds',
  'Koko huoneen kaikki kierrokset: maaliin päässeet / yrittäneet': 'All rounds in this room: finished / tried',
  'Läpi päässeet / yrittäneet': 'Finished / tried',
  'Nopeimmat ylitykset': 'Fastest runs',
  'Ei vielä tuloksia.': 'No results yet.',
  'Eniten ampuneet': 'Most hits',
  'Ei vielä osumia.': 'No hits yet.',
  'ei vielä': 'not yet',
  Vartija: 'Guard',
  Tuntematon: 'Unknown',
  Tilastot: 'Stats',
  Sulje: 'Close',
  Kiikari: 'Scope',
  'Kaikki kohteet kaatuivat': 'All targets down',
  'Tähtää vetämällä · ammu napauttamalla · zoomaa nipistämällä': 'Drag to aim · tap to shoot · pinch to zoom',
  'Ammu klikkaamalla · zoomaa rullalla · autozoom päällä · sulje oikealla napilla': 'Click to shoot · scroll to zoom · auto zoom on · right-click to close',
  'Ammu klikkaamalla · zoomaa rullalla · autozoom pois · sulje oikealla napilla': 'Click to shoot · scroll to zoom · auto zoom off · right-click to close',
  'Autozoom: päällä': 'Auto zoom: on',
  'Autozoom: pois': 'Auto zoom: off',
  Tulokset: 'Scores',
  'Tulokset (Tab)': 'Scores (Tab)',
  'AMPUJAN SILMIN': "SHOOTER'S VIEW",
  UUSINTA: 'REPLAY',
  Ohje: 'Help',
  'Kuolemia yhteensä': 'Total deaths',
};
const ENGLANTI_KAAVAT = [
  [/^Hiiren oikea nappi avaa kiikarin( \(\d+ s\))?$/, 'Right click opens the scope$1'],
  [/^Kiikari-nappi avaa kiikarin( \(\d+ s\))?$/, 'The Scope button opens the scope$1'],
  [/^Peli alkaa (\d+) s$/, 'Game starts in $1 s'],
  [/^Olet mukana\. Peli alkaa (\d+) s$/, 'You are in. Game starts in $1 s'],
  [/^Salasana loungeen: (.+)\. Kirjoita se chattiin, niin pääset tänne suoraan ensi kerralla\.$/, 'Lounge password: $1. Type it in chat to come straight here next time.'],
  [/^Oma aika: ei vielä$/, 'Your time: not yet'],
  [/^Oma aika: (.+)$/, 'Your time: $1'],
  [/^Omat osumat: (\d+)$/, 'Your hits: $1'],
  [/^\+ (\d+) muuta$/, '+ $1 more'],
  [/^Näe koko kenttä: (.+)$/, 'See the whole field: $1'],
  [/^Näe pidemmälle: (.+)$/, 'See further: $1'],
];
const kaanna = (teksti, suomi = onSuomi) => {
  if (suomi || typeof teksti !== 'string') return teksti;
  if (Object.prototype.hasOwnProperty.call(ENGLANNIKSI, teksti)) return ENGLANNIKSI[teksti];
  for (const [re, en] of ENGLANTI_KAAVAT) {
    if (re.test(teksti)) {
      return teksti.replace(re, en).replace('Ctrl + hiiren rulla pelin päällä tai', 'Ctrl + mouse wheel over the game or').replace('kirjoita', 'type').replace('takaisin', 'back with');
    }
  }
  return teksti;
};

const pelaajaTeksti = (numero) => `${kaanna('Pelaaja')} ${String(numero).padStart(3, '0')}`; // ei nimiä, kolme numeroa kuten takissa
const TEKSTIT = AS.tekstit || {};
Object.assign(ENGLANNIKSI, AS.englanniksi || {});
const MAALI_VIESTI = TEKSTIT.maali || 'Pääsit maaliin. Odota kierroksen loppua tai mene seinän ovesta.';
const PALUU_RADALLE_VIESTI = 'Palasit radalle. Olet taas pelissä ja sinuun voidaan osua.';
const LOUNGE_VIHJE = TEKSTIT.vartijanKoppi || 'Haluatko ampujaksi? Astu hohtavaan pukukoppiin, saat vartijan asun. Oikea koppi: pelaajan verkkarit.';
const PORRAS_VIHJE = 'Seuraa nuolia portaat ylös muurille. Ammut vasta nuolten päästä.';
const ASUKOPPI_VIHJE = TEKSTIT.asukoppi || ''; // vain kopiohuoneessa: loungen oma vaihtokoppi
const EI_LIIKKUNUT = kaanna(TEKSTIT.eiLiikkunut || 'Did not move'); // kiikarin tekstit: kopiohuoneessa kielen mukaan
const NUKKE_KATSOO = kaanna(TEKSTIT.nukkeKatsoo || 'Doll is watching');
const LAHTO_VIESTI = 'Pääse maaliin ennen kuin aika loppuu. Älä liiku, kun nukke katsoo.';
const ETULAHTO_VIESTI = 'Olit kentän puolella, sinut siirrettiin lähtöön.';

const PORRAS_VIHJE_MS = 20000; // portaiden nousu kestää noin 10 s
const VIHJE_MS = 10000; // loungen vihje ja hohto häviävät itsestään (omistaja 1.1.2027 06:38)

const luoViestiTila = () => ({
  seis: true,
  kello: null,
  alue: null,
  viesti: '',
  viestiAsti: 0,
  edVaihe: null,
  maaliVihje: false,
  loungeVihje: false,
  asuVihje: false,
  edSali: false,
  edVihjeAlue: false,
  kaynytKopissa: false,
  porrasVihje: false,
  vihjeAsti: 0,
  edVartija: false,
  salasanaVihje: false,
  nakyva: '',          // näkyvän vihjeen laji; tyhjä = pelin tilatieto, jota ei voi sulkea
  nayttoAsti: {},      // vihjeen laji -> milloin häviää (aika alkaa, kun vihje tulee ensi kerran näkyviin)
  suljetut: new Set(), // klikkaamalla suljetut eivät palaa samalla huonekäynnillä
});

// Vihje häviää itsestään ja klikkaamalla (omistaja 1.1.2027 10:05: "Vihjeet ei saa jäädä loputtomiin esiin").
const vihjeNakyy = (t, laji, nyt) => {
  if (t.suljetut.has(laji)) return false;
  if (!t.nayttoAsti[laji]) t.nayttoAsti[laji] = nyt + VIHJE_MS;
  return nyt < t.nayttoAsti[laji];
};
const suljeVihje = (t) => {
  const laji = t.nakyva;
  if (!laji) return false;
  if (laji === 'viesti') { t.viesti = ''; t.viestiAsti = 0; } else t.suljetut.add(laji);
  t.nakyva = '';
  return true;
};

const asetaViesti = (t, teksti, nyt) => {
  t.viesti = teksti;
  t.viestiAsti = nyt + VIESTI_MS;
};

const paivitaViesti = (t, { vaihe = null, laskentaKaynnissa = false, kello = null, alue = null, nyt = 0, yhteysAuki = true, sniperIkkuna = false, ikkunaMs = 0, vartija = false, voittaja = false, kopissa = false, perilla = false, salissa = false, verkkarit = true, vihjeAlueella = null, salasana = '', sivussa = false, kosketus = false }) => {
  if (!yhteysAuki) {
    t.nakyva = '';
    t.seis = true;
    t.alue = alue;
    t.maaliVihje = false;
    t.loungeVihje = false;
    t.asuVihje = false;
    t.porrasVihje = false;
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
      t.nayttoAsti.lahto = 0;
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
  // Kopiohuoneessa käytävä on pitkä: ohjeen aika alkaa vasta vihjealueelta (vihjeAlueella true/false), muuten loungeen tullessa.
  // Ohje ja hohto häviävät ajallaan myös siellä (omistaja 1.1.2027 10:05).
  if (vartija) t.kaynytKopissa = true;
  else if (alue !== 'lounge' && alue !== 'parveke') t.kaynytKopissa = false;
  const tuliVihjeeseen = vihjeAlueella === null ? alue === 'lounge' && edAlue !== 'lounge' && edAlue !== 'parveke' : vihjeAlueella && !t.kaynytKopissa && !t.edVihjeAlue && edAlue !== 'parveke' && !t.edSali;
  t.edVihjeAlue = Boolean(vihjeAlueella);
  if (tuliVihjeeseen && voittaja) {
    t.loungeVihje = true;
    t.porrasVihje = vartija;
    t.vihjeAsti = Math.max(nyt, t.viestiAsti) + (vartija ? PORRAS_VIHJE_MS : VIHJE_MS);
  }
  // Asun saanut ohjataan portaisiin (omistaja 1.1.2027 06:26). Muurilta alas tullutta ei ohjata takaisin.
  if (vartija && !t.edVartija) {
    t.porrasVihje = true;
    t.vihjeAsti = Math.max(nyt, t.viestiAsti) + PORRAS_VIHJE_MS;
  }
  t.edVartija = vartija;
  if (!vartija || perilla || (alue !== 'lounge' && alue !== 'parveke') || nyt >= t.vihjeAsti || t.suljetut.has('porras')) t.porrasVihje = false;
  if (alue !== 'lounge' || kopissa || !voittaja || vartija || nyt >= t.vihjeAsti || t.suljetut.has('lounge')) {
    t.loungeVihje = false;
  }

  // Kopiohuone: loungen ovella vaihtuu vartijan kopin ohjeesta asukopin ohjeeseen.
  if (ASUKOPPI_VIHJE && salissa && !t.edSali && voittaja && verkkarit) { // omissa vaatteissa tulevalle ohje olisi väärä (omistaja 1.1.2027 19:02)
    t.loungeVihje = false;
    t.porrasVihje = false;
    t.asuVihje = true;
    t.vihjeAsti = Math.max(nyt, t.viestiAsti) + VIHJE_MS;
  }
  // Salasana tulee vihjeenä läpäisseelle, joka astuu loungeen, asukopin ohjeen jälkeen (omistaja 1.1.2027 10:05).
  if (salissa && !t.edSali) {
    t.salasanaVihje = true;
    t.nayttoAsti.salasana = 0;
  } else if (!salissa) t.salasanaVihje = false;
  t.edSali = salissa;
  if (!salissa || kopissa || !voittaja || nyt >= t.vihjeAsti || t.suljetut.has('asu')) t.asuVihje = false;

  t.kello = kello;
  t.alue = alue;
  t.nakyva = '';
  const vihje = (laji, teksti) => { t.nakyva = laji; return teksti; };

  if (sniperIkkuna && vartija && alue === 'parveke') {
    const s = Math.max(0, Math.ceil((Number(ikkunaMs) || 0) / 1000));
    // Omistaja 1.1.2027 19:29: "vaan hint että oikealla hiiren napilla avaa scopen tai mobile equivalent".
    const ohje = kosketus ? 'Kiikari-nappi avaa kiikarin' : 'Hiiren oikea nappi avaa kiikarin';
    return s ? `${ohje} (${s} s)` : ohje;
  }
  if (t.viesti && nyt < t.viestiAsti) return vihje('viesti', t.viesti);
  if (t.porrasVihje) return vihje('porras', PORRAS_VIHJE);
  if (t.asuVihje) return vihje('asu', ASUKOPPI_VIHJE);
  if (t.salasanaVihje && salasana && vihjeNakyy(t, 'salasana', nyt)) return vihje('salasana', `Salasana loungeen: ${salasana}. Kirjoita se chattiin, niin pääset tänne suoraan ensi kerralla.`);
  if (t.loungeVihje && alue === 'lounge' && voittaja) return vihje('lounge', LOUNGE_VIHJE);
  if (t.maaliVihje && !t.seis && vihjeNakyy(t, 'maali', nyt)) return vihje('maali', MAALI_VIESTI);
  if (!t.seis && alue === 'lahto' && vihjeNakyy(t, 'lahto', nyt)) return vihje('lahto', LAHTO_VIESTI);
  if (!t.seis || alue === null || kello === null) return '';

  const n = Math.ceil(kello);
  if (!laskentaKaynnissa) {
    return '';
  }
  if (alue === 'maali' || alue === 'lounge' || alue === 'parveke' || vartija || sivussa) { // sivussa: palvelin ei laske mukaan (maaliviivan takana)
    return `Peli alkaa ${n} s`;
  }
  return `Olet mukana. Peli alkaa ${n} s`;
};

const onkoLopetaKomento = (viesti, puhujaId, vaihe) => {
  if (vaihe === 0 || vaihe == null) return false;
  if (typeof viesti !== 'string' || viesti.trim().toLowerCase() !== '!lopeta') return false;
  return LOPETA_SALLITUT.has(Number(puhujaId));
};

const SNIPER_SALLITUT = new Set([555]);         // userId:t, joille vain !sniper
// Testikomennot (samat sallitut kuin !lopeta): toimivat myös tauolla.
const TESTIKOMENNOT = { '!restart': 'restart', '!lounge': 'lounge', '!winners-lobby': 'lounge', '!sniper': 'sniper', '!scope': 'scope', '!bots': 'bots' };
const tulkkaaTestikomento = (viesti, puhujaId) => {
  if (typeof viesti !== 'string') return null;
  const avain = viesti.trim().toLowerCase();
  if (!LOPETA_SALLITUT.has(Number(puhujaId)) && !(avain === '!sniper' && SNIPER_SALLITUT.has(Number(puhujaId)))) return null;
  return Object.prototype.hasOwnProperty.call(TESTIKOMENNOT, avain) ? TESTIKOMENNOT[avain] : null;
};
// Lähtevä puhe, huuto tai kuiskaus, jonka koko teksti on komento: palauttaa komennon nimen, muuten null.
const PUHE_OTSAKE = 1314;
const HUUTO_OTSAKE = 2085;
const KUISKAUS_OTSAKE = 1543;
// Hahmon klikkaus kääntää klikkaajan klikattua kohti (RoomUnitLook ja WiredClickUser). Kuollut ei saa kääntyä maassa.
const KAANTO_OTSAKKEET = new Set([3301, 7004]);
const estetaankoKuolleenKaanto = (otsake, makaa) => Boolean(makaa) && KAANTO_OTSAKKEET.has(otsake);
// Kuollut saa klikata hahmoja (omistaja 1.1.2027 01:03), mutta ei lattiaa eikä esineitä.
const estetaankoKuolleenKlikkaus = (kategoria, makaa) => Boolean(makaa) && kategoria !== KAT_HAHMOT;
const tulkkaaLahtevaKomento = (otsake, arvot, puhujaId) => {
  if (otsake !== PUHE_OTSAKE && otsake !== HUUTO_OTSAKE && otsake !== KUISKAUS_OTSAKE) return null;
  let teksti = Array.isArray(arvot) ? arvot[0] : null;
  if (typeof teksti !== 'string') return null;
  if (otsake === KUISKAUS_OTSAKE) teksti = teksti.slice(teksti.indexOf(' ') + 1); // "saaja teksti"
  if (onkoLopetaKomento(teksti, puhujaId, 1)) return 'lopeta';
  return tulkkaaTestikomento(teksti, puhujaId);
};

// ---- Loungen salasana (omistaja 1.1.2027 09:59): koko puheviesti on salasana -> viesti ei mene huoneeseen, palvelin päättää siirrosta.
// Sana itse tulee palvelimelta vain maaliin päässeelle; täällä on pelkkä tarkiste, jolla viesti tunnistetaan. Kuiskausta ei pysäytetä.
const SALASANA_TARKISTE = Number(AS.salasanaTarkiste) || 0;
const siistiSalasana = (t) => (typeof t === 'string' ? t.normalize('NFKC').toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '') : '');
const laskeTarkiste = (t) => {
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
  return h >>> 0;
};
const onkoSalasana = (otsake, arvot, tarkiste = SALASANA_TARKISTE) => {
  if (!tarkiste || (otsake !== PUHE_OTSAKE && otsake !== HUUTO_OTSAKE)) return false;
  const t = siistiSalasana(Array.isArray(arvot) ? arvot[0] : '');
  return Boolean(t) && laskeTarkiste(t) === tarkiste;
};
const SALASANA_TEKSTIT = {
  ei_lapaisty: 'Salasana toimii vasta, kun olet päässyt kerran maaliin.',
  kesken: 'Pelisi on kesken. Kokeile salasanaa sen jälkeen.',
  perilla: 'Olet jo loungen puolella.',
  vaara: 'Salasana ei toimi juuri nyt.',
};
let loungeSalasana = '';
const SUPERVETO_TEKSTI = 'Supervedot eivät toimi tässä pelissä.';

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

// Superveto vetää toisen huoneen päästä (SuperPullCommand.java: ei etäisyysrajaa), joten se on pois tästä pelistä (omistaja 1.1.2027 10:32).
// Tavallinen työntö ja veto toimivat ja voivat pudottaa toisen. Nimet: finnish-command-aliases-20261228.sql.
const onkoSuperveto = (otsake, arvot) => {
  if (otsake !== PUHE_OTSAKE && otsake !== HUUTO_OTSAKE && otsake !== KUISKAUS_OTSAKE) return false;
  let t = Array.isArray(arvot) && typeof arvot[0] === 'string' ? arvot[0] : '';
  if (otsake === KUISKAUS_OTSAKE) t = t.slice(t.indexOf(' ') + 1); // "saaja teksti"
  return /^\s*:(spull|superpull|superveda)(\s|$)/i.test(t);
};
// Kaiku on sama kuin tavallisella vedolla. Tavallinen kantaa 2 ruutua (PullCommand.java), ja kesken oleva askel voi näkyä
// ruudun jäljessä: vasta yli 3 ruudun matka on varmasti superveto.
const TAVALLINEN_VETO = 2;
const onkoSupervetoMinuun = (teksti, omaNimi, oma, vetaja) => {
  const m = typeof teksti === 'string' && (/^\*\s*vetää\s+pelaajan\s+(.+?)\s+viereensä\s*\*$/i.exec(teksti.trim()) || /^\*\s*pulls\s+(.+?)\s+towards\s+.+\*$/i.exec(teksti.trim()));
  if (!m || !omaNimi || !oma || !vetaja || m[1].toLowerCase() !== String(omaNimi).toLowerCase()) return false;
  return Math.max(Math.abs(oma.x - vetaja.x), Math.abs(oma.y - vetaja.y)) > TAVALLINEN_VETO + 1;
};

// Klikkauskohta hahmon jalkapisteestä (skaalalla 1). Rajataan hahmon päälle: kallomerkin klikkaus osuu päähän.
const klikkausHahmossa = (px, py, jalka) => {
  if (!jalka || !(jalka.sk > 0) || !Number.isFinite(px) || !Number.isFinite(py)) return null;
  return {
    x: Math.max(-16, Math.min(16, (px - jalka.x) / jalka.sk)),
    nosto: Math.max(4, Math.min(66, (jalka.y - py) / jalka.sk)),
  };
};

// Muurilla paikallaan seisova ei saa olla selin kenttään: vasen muuri katsoo +x (90), takamuuri +y (180).
// null = suunta kelpaa jo tai ruutu ei ole muurilla.
const muuriltaKentalle = (x, y, asteet) => {
  const kohti = Math.round(x) === 0 ? 90 : Math.round(y) === 0 ? 180 : null;
  if (kohti === null) return null;
  const ero = Math.abs(((((Number(asteet) || 0) - kohti) % 360) + 540) % 360 - 180);
  return ero < 90 ? null : kohti;
};

const laskeJuovaPaat = (ampujaPt, kohdePt, sk = 1, kohdeNostoPx = KOHDE_NOSTO_PX, ampujaNostoPx = AMPUJA_NOSTO_PX) => {
  if (!ampujaPt || !kohdePt) return null;
  const s = Number.isFinite(sk) && sk > 0 ? sk : 1;
  const ax = ampujaPt.x;
  const ay = ampujaPt.y - ampujaNostoPx * s;
  const x2 = kohdePt.x;
  const y2 = kohdePt.y - kohdeNostoPx * s;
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
    if (px >= m.x && px <= m.x + m.w && py >= m.y && py <= m.y + m.h) {
      if (typeof m.alfa === 'function' && m.w > 0 && m.h > 0) {
        if (m.alfa((px - m.x) / m.w, (py - m.y) / m.h) < 20) continue;
      }
      return m;
    }
  }
  return null;
};

// Isku: osumasta veriroiske luodin suuntaan, ohi menneestä hiekkaa ylös. Hiukkaset lasketaan iästä, joten tilaa ei tarvita.
const piirraIskuEfekti = (ctx, paat, ika, { ohi = false, oma = false } = {}) => {
  if (!ctx || !paat || !(ika >= 0) || ika >= ISKU_MS) return;
  const s = Math.max(0.6, paat.sk || 1);
  const t = ika / ISKU_MS;
  const pit = Math.hypot(paat.x2 - paat.x1, paat.y2 - paat.y1) || 1;
  const ux = (paat.x2 - paat.x1) / pit;
  const maara = ohi ? 30 : 46;
  const arpa = (n) => { const q = Math.sin(n * 127.1 + 311.7) * 43758.5453; return q - Math.floor(q); };
  const lento = 1 - (1 - t) ** 3; // nopea alku, hidastuva loppu
  ctx.save();
  ctx.globalAlpha = Math.min(1, (1 - t) * 2.2);
  for (let i = 0; i < maara; i++) {
    const a = arpa(i);
    const b = arpa(i + 100);
    const vx = ohi ? (a - 0.5) * 44 : ux * (6 + a * a * 74) + (arpa(i + 200) - 0.5) * 26;
    const vy = ohi ? -(6 + b * b * 52) * (1 - Math.abs(a - 0.5)) : -(b * 46) + 8;
    const px = paat.x2 + vx * lento * s;
    const py = paat.y2 + (vy * lento + 44 * t * t) * s;
    const k = Math.max(1, Math.round((i % 5 === 0 ? 4 : i % 2 ? 3 : 2) * s));
    ctx.fillStyle = ohi ? (i % 3 ? '#a98650' : '#f1dfb4') : (i % 3 ? '#b3121d' : '#6e0a12');
    ctx.fillRect(Math.round(px), Math.round(py), k, k);
  }
  if (oma && !ohi && ika < OSUMAMERKKI_MS) {
    const m = ika / OSUMAMERKKI_MS;
    const r1 = (7 + 5 * (1 - m)) * s;
    const r2 = r1 + 9 * s;
    ctx.globalAlpha = 1 - m * m;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(2, 2.5 * s);
    ctx.beginPath();
    for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      ctx.moveTo(paat.x2 + dx * r1 * 0.7, paat.y2 + dy * r1 * 0.7);
      ctx.lineTo(paat.x2 + dx * r2 * 0.7, paat.y2 + dy * r2 * 0.7);
    }
    ctx.stroke();
  }
  ctx.restore();
};

const piirraLaukausEfekti = (ctx, juova, ika) => {
  if (!ctx || !juova || ika < 0 || ika >= LAUKAUS_JUOVA_MS) return;
  const a = Math.max(0, Math.min(1, 1 - ika / LAUKAUS_JUOVA_MS));
  const s = Math.max(0.6, Number.isFinite(juova.sk) && juova.sk > 0 ? juova.sk : 1);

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

// Merkitty pelaaja: pikselikallo pään yläpuolella (kehystä ei piirretä, osuma-alue on yhä vartalo).
const KALLO = [
  '..#######..',
  '.#ooooooo#.',
  '#ooooooooo#',
  '#o###o###o#',
  '#o###o###o#',
  '#oooo#oooo#',
  '.#ooooooo#.',
  '..#o#o#o#..',
  '..#o#o#o#..',
  '...#####...',
];
const MAKAAVAN_PAA = 0.38;
const MAKAAVAN_JALAT = 0.66;
// Mihin kohtaan hahmoa klikattiin: pää 42 % korkeudesta, jalat alin neljännes, kädet vartalon sivuilla.
const klikkausKohta = (m, px, py) => {
  if (!m || !(m.h > 0) || !(m.w > 0)) return 'vartalo';
  if (m.makaako) { // kiikarissa makaava piirretään aina pää vasemmalla, jalat oikealla
    const u = (px - m.x) / m.w;
    if (u > MAKAAVAN_JALAT) return 'jalka';
    if ((py - m.y) / m.h > (u < MAKAAVAN_PAA ? 0.6 : 0.68)) return 'kasi'; // etummainen käsi kulkee vartalon alareunassa
    return u < MAKAAVAN_PAA ? 'paa' : 'vartalo';
  }
  const v = (py - m.y) / m.h;
  if (v < 0.42) return 'paa';
  if (v > 0.74) return 'jalka';
  return Math.abs(px - m.x - m.w / 2) / m.h > 0.16 ? 'kasi' : 'vartalo';
};
// Huonekuvassa kallo ei kutistu uloszoomattunakaan: ampuja etsii kohteen siitä (omistaja 1.1.2027 05:12).
const kallonPikseli = (m) => Math.max(m.huone ? 2 : 1, Math.round(2 * (Number(m.sk) || 1)));
const piirraKohdeMerkki = (ctx, m) => {
  if (!ctx || !m) return;
  const p = kallonPikseli(m);
  piirraKallo(ctx, Math.round(m.x + m.w * (m.makaako ? MAKAAVAN_PAA / 2 : 0.5) - (KALLO[0].length * p) / 2), Math.round(m.y - (KALLO.length + 3) * p), p);
};
const piirraKallo = (ctx, x0, y0, p) => {
  ctx.save();
  KALLO.forEach((rivi, j) => {
    for (let i = 0; i < rivi.length; i++) {
      if (rivi[i] === '.') continue;
      ctx.fillStyle = rivi[i] === '#' ? '#1a0508' : '#ff3b46';
      ctx.fillRect(x0 + i * p, y0 + j * p, p, p);
    }
  });
  ctx.restore();
};

// Laukausväli: tumma rengas ja valkoinen kaari, joka täyttyy tähtäyskohdan ympäri. Katoaa, kun voi taas ampua.
const piirraLataus = (ctx, x, y, osuus) => {
  if (!ctx || !(osuus >= 0 && osuus < 1)) return;
  ctx.save();
  ctx.lineCap = 'butt';
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(12,12,16,0.72)';
  ctx.beginPath();
  ctx.arc(x, y, LATAUS_SADE_PX, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath();
  ctx.arc(x, y, LATAUS_SADE_PX, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * osuus);
  ctx.stroke();
  ctx.restore();
};

const laskeMuuriSuunta = (x, y) => {
  const rx = Math.round(Number(x));
  const ry = Math.round(Number(y));
  // Vasen seinä x = 0 (ry > 0): kamera seisoo seinän takana (-x) ja katsoo oikealle (+x -> direction.x = 0°).
  if (rx === 0 && ry > 0) return { seina: 'vasen', directionX: 0 };
  // Takaseinä y = 0: kamera seisoo seinän takana (-y) ja katsoo kenttää pitkin lähtöön (+y -> direction.x = 90°).
  if (ry === 0) return { seina: 'taka', directionX: 90 };
  return { seina: 'taka', directionX: 90 };
};

const laskeKaukoputkiSade = (leveys, korkeus) => {
  const w = Math.max(1, Number(leveys) || 800);
  const h = Math.max(1, Number(korkeus) || 600);
  return Math.max(KAUKOPUTKI_MIN_SADE, Math.min(KAUKOPUTKI_MAX_SADE, w * 0.46, h * 0.36));
};

const piirraKaukoputki = (ctx, leveys, korkeus, jaljellaS, vihje = 'Klikkaa ampuaksesi · oikea nappi avaa ja sulkee', esto = false, sade = 0) => {
  if (!ctx || leveys <= 0 || korkeus <= 0) return;
  const x = leveys / 2;
  const y = korkeus / 2;
  const R = sade || laskeKaukoputkiSade(leveys, korkeus);
  ctx.save();
  if (typeof ctx.clearRect === 'function') ctx.clearRect(0, 0, leveys, korkeus);
  ctx.fillStyle = 'rgb(4,4,8)';
  ctx.fillRect(0, 0, leveys, korkeus);
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(x, y, R, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';

  if (typeof ctx.createRadialGradient === 'function') {
    const t = ctx.createRadialGradient(x, y, 0, x, y, R);
    t.addColorStop(0, 'rgba(180,210,255,0.03)');
    t.addColorStop(1, 'rgba(100,130,180,0.12)');
    ctx.fillStyle = t;
    ctx.beginPath();
    ctx.arc(x, y, R, 0, Math.PI * 2);
    ctx.fill();

    const v = ctx.createRadialGradient(x, y, R * 0.58, x, y, R);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.52)');
    ctx.fillStyle = v;
    ctx.beginPath();
    ctx.arc(x, y, R, 0, Math.PI * 2);
    ctx.fill();
  }

  // Lasin heijastus.
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, R, 0, Math.PI * 2);
  if (typeof ctx.clip === 'function') ctx.clip();
  ctx.lineCap = 'round';
  ctx.lineWidth = R * 0.14;
  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.beginPath();
  ctx.arc(x, y, R * 0.8, Math.PI * 1.12, Math.PI * 1.48);
  ctx.stroke();
  ctx.restore();

  // Putken reuna (tumma teräs + punainen vartijan reunus).
  ctx.lineWidth = R * 0.11;
  ctx.strokeStyle = '#1f2329';
  ctx.beginPath();
  ctx.arc(x, y, R + R * 0.055, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(224,86,156,0.72)';
  ctx.beginPath();
  ctx.arc(x, y, R + 1.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  ctx.arc(x, y, R + R * 0.11, 0, Math.PI * 2);
  ctx.stroke();

  // Hieno ristikko keskellä (laukaus lähtee täsmälleen keskipisteestä).
  ctx.beginPath();
  ctx.moveTo(x - R + 6, y);
  ctx.lineTo(x - 6, y);
  ctx.moveTo(x + 6, y);
  ctx.lineTo(x + R - 6, y);
  ctx.moveTo(x, y - R + 6);
  ctx.lineTo(x, y - 6);
  ctx.moveTo(x, y + 6);
  ctx.lineTo(x, y + R - 6);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.stroke();
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = esto ? 'rgba(190,195,205,0.55)' : 'rgba(255,70,70,0.88)';
  ctx.stroke();

  ctx.fillStyle = esto ? '#aeb4bf' : '#ff3c3c';
  ctx.beginPath();
  ctx.arc(x, y, 2.5, 0, Math.PI * 2);
  ctx.fill();

  const sek = Math.max(0, Math.ceil(Number(jaljellaS) || 0));
  ctx.font = '700 16px sans-serif';
  ctx.textAlign = 'center';
  if (esto) {
    // Pieni kieltomerkki ristikon keskelle ja syy sen alle.
    const q = Math.max(12, R * 0.07);
    for (const [vari, paksuus] of [['rgba(0,0,0,0.7)', 6], ['#e6e9ef', 3]]) {
      ctx.strokeStyle = vari;
      ctx.lineWidth = paksuus;
      ctx.beginPath();
      ctx.arc(x, y, q, 0, Math.PI * 2);
      ctx.moveTo(x - q * 0.7, y - q * 0.7);
      ctx.lineTo(x + q * 0.7, y + q * 0.7);
      ctx.stroke();
    }
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    if (typeof ctx.strokeText === 'function') ctx.strokeText(EI_LIIKKUNUT, x, y + q + 24);
    ctx.fillStyle = '#e6e9ef';
    ctx.fillText(EI_LIIKKUNUT, x, y + q + 24);
  }
  ctx.fillStyle = '#fff';
  if (sek > 0) ctx.fillText(`${sek} s`, x, y + R + 28);
  if (vihje) {
    ctx.font = '13px sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    // Alareunassa ohje jäi chat-kentän alle (1.1.2027): vaakaruudulla se on ylhäällä, kehyksen ulkoreunan (1,11 R) ja ruudun reunan puolivälissä.
    ctx.fillText(vihje, x, korkeus > leveys ? Math.max(14, y - R - 76) : Math.max(14, (y - R * 1.11) / 2 + 4));
  }
  ctx.restore();
};

const muotoileYlitysAika = (ms) => {
  if (!Number.isFinite(ms) || ms < 0) return 'ei vielä';
  return `${(ms / 1000).toFixed(2).replace('.', ',')} s`;
};

const interpoloiPolku = (polku, tMs) => {
  if (!Array.isArray(polku) || !polku.length) return null;
  const t = Number(tMs) || 0;
  if (polku.length === 1 || t <= polku[0].t) {
    return { x: Number(polku[0].x) || 0, y: Number(polku[0].y) || 0 };
  }
  const viim = polku[polku.length - 1];
  if (t >= viim.t) {
    return { x: Number(viim.x) || 0, y: Number(viim.y) || 0 };
  }
  for (let i = 1; i < polku.length; i++) {
    const a = polku[i - 1];
    const b = polku[i];
    if (t <= b.t) {
      const vali = b.t - a.t;
      const u = vali > 0 ? Math.max(0, Math.min(1, (t - a.t) / vali)) : 1;
      return {
        x: a.x + (b.x - a.x) * u,
        y: a.y + (b.y - a.y) * u,
      };
    }
  }
  return { x: Number(viim.x) || 0, y: Number(viim.y) || 0 };
};

const piirraKillCamKuva = (ctx, leveys, korkeus, laukaus, ikaMs) => {
  if (!ctx || !laukaus || leveys <= 0 || korkeus <= 0) return;
  const edistys = Math.max(0, Math.min(1, (Number(ikaMs) || 0) / KILL_CAM_KESTO_MS));
  const uusinta = laukaus.uusinta && Array.isArray(laukaus.uusinta.tahtays) && laukaus.uusinta.tahtays.length > 0
    ? laukaus.uusinta
    : null;
  ctx.save();
  ctx.fillStyle = '#11151b';
  ctx.fillRect(0, 0, leveys, korkeus);

  if (uusinta) {
    const tahtays = uusinta.tahtays;
    const polku = Array.isArray(uusinta.kohdePolku) && uusinta.kohdePolku.length > 0
      ? uusinta.kohdePolku
      : [{ t: 0, x: Number(laukaus.kx) || 0, y: Number(laukaus.ky) || 0 }];
    const alkuT = Number(tahtays[0].t) || 0;
    const loppuT = Number(tahtays[tahtays.length - 1].t) || alkuT;
    const kestoT = Math.max(1, loppuT - alkuT);
    const laukausOsuus = KILL_CAM_LAUKAUS_OSUUS;
    const toistoOsuus = Math.min(1, edistys / laukausOsuus);
    const toistoT = alkuT + toistoOsuus * kestoT;
    const aim = interpoloiPolku(tahtays, toistoT) || { x: Number(laukaus.kx) || 0, y: Number(laukaus.ky) || 0 };
    const kohde = interpoloiPolku(polku, toistoT) || { x: Number(laukaus.kx) || 0, y: Number(laukaus.ky) || 0 };
    const cx = leveys / 2;
    const cy = korkeus / 2;
    const ruutuPx = KILL_CAM_RUUTU_PX;

    // Kenttäruudukko huoneen koordinaateissa (ampujan tähtäin pysyy keskellä).
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 1;
    const minRx = Math.floor(aim.x - cx / ruutuPx) - 1;
    const maxRx = Math.ceil(aim.x + cx / ruutuPx) + 1;
    const minRy = Math.floor(aim.y - cy / ruutuPx) - 1;
    const maxRy = Math.ceil(aim.y + cy / ruutuPx) + 1;
    for (let rx = minRx; rx <= maxRx; rx++) {
      const sx = cx + (rx - aim.x) * ruutuPx;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, korkeus);
      ctx.stroke();
    }
    for (let ry = minRy; ry <= maxRy; ry++) {
      const sy = cy + (ry - aim.y) * ruutuPx;
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(leveys, sy);
      ctx.stroke();
    }

    // Kohdehahmo tähtäimeen nähden (kaatuu laukauksen jälkeen).
    const tx = cx + (kohde.x - aim.x) * ruutuPx;
    const ty = cy + (kohde.y - aim.y) * ruutuPx;
    const kaato = edistys > laukausOsuus ? Math.min(1, (edistys - laukausOsuus) / (1 - laukausOsuus)) : 0;
    ctx.save();
    ctx.translate(tx, ty + 14);
    ctx.rotate(kaato * 1.45);
    ctx.fillStyle = '#4aa37a';
    ctx.fillRect(-9, -36, 18, 28);
    ctx.fillStyle = '#e8c4a0';
    ctx.beginPath();
    ctx.arc(0, -44, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Laukaushetkellä yksi lyhyt häipyvä välähdys ja osumamerkki keskelle (ei vilku).
    if (edistys >= laukausOsuus) {
      const f = Math.max(0, 1 - (edistys - laukausOsuus) / 0.14);
      if (f > 0) {
        ctx.fillStyle = `rgba(255, 210, 120, ${(f * 0.35).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(cx, cy, 18 + (1 - f) * 18, 0, Math.PI * 2);
        ctx.fill();
      }
      const r = 8 + Math.min(1, (edistys - laukausOsuus) / 0.18) * 14;
      ctx.strokeStyle = 'rgba(255, 64, 64, 0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Pyöreä tähtäinkehys ja kiinteä ristikko keskellä.
    const linssiR = Math.min(leveys, korkeus) * 0.42;
    ctx.strokeStyle = 'rgba(224,86,156,0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, linssiR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 70, 70, 0.9)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(cx - linssiR + 6, cy);
    ctx.lineTo(cx - 5, cy);
    ctx.moveTo(cx + 5, cy);
    ctx.lineTo(cx + linssiR - 6, cy);
    ctx.moveTo(cx, cy - linssiR + 6);
    ctx.lineTo(cx, cy - 5);
    ctx.moveTo(cx, cy + 5);
    ctx.lineTo(cx, cy + linssiR - 6);
    ctx.stroke();
    ctx.fillStyle = '#ff3c3c';
    ctx.beginPath();
    ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Varakuva ilman tähtäysnauhoitetta (esim. hylätty tallenne).
    const cx = leveys * 0.56;
    const cy = korkeus * 0.58;
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.moveTo(cx + i * 26 - 60, cy - 30);
      ctx.lineTo(cx + i * 26 + 60, cy + 30);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + i * 26 + 60, cy - 30);
      ctx.lineTo(cx + i * 26 - 60, cy + 30);
      ctx.stroke();
    }

    const dx = Number(laukaus.kx) - Number(laukaus.ax);
    const dy = Number(laukaus.ky) - Number(laukaus.ay);
    const kulma = (Number.isFinite(dx) && Number.isFinite(dy) && (dx !== 0 || dy !== 0))
      ? Math.atan2(dy, dx)
      : 0;
    const ax = cx - Math.cos(kulma) * leveys * 0.42;
    const ay = cy - Math.sin(kulma) * korkeus * 0.34;
    const lento = Math.min(1, edistys / 0.28);
    const bx = ax + (cx - ax) * lento;
    const by = ay + (cy - ay) * lento;

    ctx.strokeStyle = 'rgba(255, 190, 80, 0.5)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.strokeStyle = '#fff6c8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();

    const kaato = edistys > 0.28 ? Math.min(1, (edistys - 0.28) / 0.22) : 0;
    ctx.save();
    ctx.translate(cx, cy + 16);
    ctx.rotate(kaato * 1.45);
    ctx.fillStyle = '#4aa37a';
    ctx.fillRect(-10, -44, 20, 32);
    ctx.fillStyle = '#e8c4a0';
    ctx.beginPath();
    ctx.arc(0, -54, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (edistys >= 0.26) {
      const r = 8 + Math.min(1, (edistys - 0.26) / 0.2) * 14;
      ctx.strokeStyle = 'rgba(255, 64, 64, 0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy - 12, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Ylä- ja alapalkki.
  ctx.fillStyle = 'rgba(0,0,0,0.68)';
  ctx.fillRect(0, 0, leveys, 28);
  ctx.fillRect(0, korkeus - 30, leveys, 30);

  ctx.fillStyle = '#ff3c3c';
  ctx.font = '700 12px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('KILL CAM', 10, 18);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.textAlign = 'right';
  ctx.fillText(kaanna(uusinta ? 'AMPUJAN SILMIN' : 'UUSINTA'), leveys - 10, 18);

  const ampuja = (laukaus.ampuja === 'pelaaja' && Number.isInteger(laukaus.ampujaNumero)) ? pelaajaTeksti(laukaus.ampujaNumero) : 'Vartija';
  const kohde = Number.isInteger(laukaus.kohdeNumero) ? pelaajaTeksti(laukaus.kohdeNumero) : kaanna('Pelaaja');
  ctx.fillStyle = '#fff';
  ctx.font = '600 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${kaanna(ampuja)} -> ${kohde}`, leveys / 2, korkeus - 11);

  ctx.strokeStyle = 'rgba(224,86,156,0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, leveys - 2, korkeus - 2);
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

const laskeViestiriviSijainti = ({ leveys = 800, korkeus = 600, chattiRect = null, palkkiRect = null, putkiAuki = false, putkiSade = null } = {}) => {
  const vw = Math.max(1, Number(leveys) || 800);
  const vh = Math.max(1, Number(korkeus) || 600);
  const palkkiK = palkkiRect && Number.isFinite(palkkiRect.top) && Number(palkkiRect.height) > 0
    ? Math.max(0, vh - Number(palkkiRect.top))
    : TOOLBAR_OLETUS_K;
  const minBottom = Math.max(40, Math.round(palkkiK + 8));
  let cx = vw / 2;
  let bottom = Math.round(palkkiK + 12);
  if (chattiRect && Number.isFinite(chattiRect.left) && Number.isFinite(chattiRect.top) && Number(chattiRect.width) > 0 && Number(chattiRect.height) > 0) {
    cx = Number(chattiRect.left) + Number(chattiRect.width) / 2;
    bottom = Math.max(minBottom, Math.round(vh - Number(chattiRect.top) + CHAT_VALI_PX));
  }
  if (putkiAuki) {
    const r = Number.isFinite(putkiSade) && putkiSade > 0 ? putkiSade : laskeKaukoputkiSade(vw, vh);
    const putkiAlareuna = vh / 2 + r + 38;
    const maxPutkiBottom = Math.max(40, Math.floor(vh - putkiAlareuna - 8));
    if (bottom > maxPutkiBottom) bottom = maxPutkiBottom;
    if (bottom < 40) bottom = 40;
  }
  const sivuReuna = 12;
  const maxWidth = Math.max(120, Math.min(520, Math.round(vw - sivuReuna * 2)));
  const puoli = Math.min(maxWidth / 2, Math.max(0, (vw - sivuReuna * 2) / 2));
  const left = Math.round(Math.max(sivuReuna + puoli, Math.min(vw - sivuReuna - puoli, cx)));
  const fontSize = vw <= 480 ? 15 : 18;
  return { left, bottom, maxWidth, fontSize };
};

const laskeSivuNapitSijainti = (leveys = 800, korkeus = 600) => {
  const vh = Math.max(1, Number(korkeus) || 600);
  const pinoK = NAPPI_KOKO_PX * 3 + NAPPI_VALI_PX * 2;
  const alkuTop = Math.max(12, Math.round(vh / 2 - pinoK / 2));
  return {
    left: NAPPI_VASEN_PX,
    koko: NAPPI_KOKO_PX,
    tauluTop: alkuTop,
    mykkaTop: alkuTop + NAPPI_KOKO_PX + NAPPI_VALI_PX,
    ohjeTop: alkuTop + 2 * (NAPPI_KOKO_PX + NAPPI_VALI_PX),
    pinoYla: alkuTop,
    pinoAla: alkuTop + pinoK,
    oikeaReuna: NAPPI_VASEN_PX + NAPPI_KOKO_PX,
  };
};

const laskeTauluSijainti = (leveys = 800, korkeus = 600) => {
  const vw = Math.max(1, Number(leveys) || 800);
  const vh = Math.max(1, Number(korkeus) || 600);
  const napit = laskeSivuNapitSijainti(vw, vh);
  const left = napit.oikeaReuna + 10;
  const width = Math.max(140, Math.min(260, Math.round(vw - left - 12)));
  const maxHeight = Math.max(120, Math.min(460, Math.round(vh - 24)));
  const top = Math.max(12, Math.min(vh - maxHeight - 12, Math.round(vh / 2 - maxHeight / 2)));
  return { left, top, width, maxHeight };
};

// Mihin laukaus osui: ampujan viimeinen tähtäyslinja uhrin kohdalla. Hahmo on noin 2,1 ruutua korkea, siitä pää 40 %.
// Konevartijan laukauksessa ei ole tähtäystä: kohtaa ei keksitä.
const AMPUJAN_SILMA_Z = 10; // muurin kävelytaso 8,5 + silmät 1,5 (sama kuin 1369-tv.js)
const laskeOsumakohta = (m) => {
  if (m && m.kohta) return m.kohta === 'paa' ? 'päähän' : '';
  if (m && m.makasi) return '';
  const u = m && m.ampuja === 'pelaaja' ? m.uusinta : null;
  const aim = u && Array.isArray(u.tahtays) ? u.tahtays[u.tahtays.length - 1] : null;
  const polku = u && Array.isArray(u.kohdePolku) ? u.kohdePolku : [];
  const kohde = polku[polku.length - 1] || { x: Number(m && m.kx), y: Number(m && m.ky) };
  const ax = Number(m && m.ax), ay = Number(m && m.ay);
  if (!aim || ![aim.x, aim.y, kohde.x, kohde.y, ax, ay].every(Number.isFinite)) return '';
  const nx = kohde.x - ax, ny = kohde.y - ay;
  const dd = nx * nx + ny * ny;
  const pitkin = (aim.x - ax) * nx + (aim.y - ay) * ny;
  if (!(dd > 1e-6) || !(pitkin > 1e-6)) return '';
  const z = AMPUJAN_SILMA_Z * (1 - Math.min(1, dd / pitkin));
  const sivu = Math.abs((aim.x - ax) * ny - (aim.y - ay) * nx) / Math.sqrt(dd) * Math.min(1, dd / pitkin);
  if (z >= 1.27) return 'päähän';
  if (z < 0.55) return 'jalkaan';
  return sivu > 0.32 ? 'käteen' : z >= 0.9 ? 'rintaan' : 'vatsaan';
};
const muotoileKuolemaTeksti = (m, omaPalvId = 0) => {
  const kohdeNimi = (m && Number.isInteger(m.kohdeNumero)) ? pelaajaTeksti(m.kohdeNumero) : kaanna('Pelaaja');
  const onOma = Boolean(omaPalvId && m && Number(m.kohdeId) === Number(omaPalvId));
  const ampujaNimi = (m && m.ampuja === 'pelaaja' && Number.isInteger(m.ampujaNumero)) ? pelaajaTeksti(m.ampujaNumero) : '';
  const kohta = laskeOsumakohta(m);
  const teksti = onSuomi ? `${ampujaNimi || 'Vartija'} ampui pelaajan ${kohdeNimi}${kohta ? ' ' + kohta : ''}` : `${ampujaNimi || 'Guard'} shot ${kohdeNimi}`;
  return { teksti, onOma, ampuja: ampujaNimi || 'Vartija', kohde: kohdeNimi, kohta };
};

const suodataKuolemaIlmoitukset = (lista, nyt, kestoMs = KUOLEMA_ILMOITUS_MS, maxNaytettavat = KUOLEMA_MAX_NAKYVAT) => {
  const arr = Array.isArray(lista) ? lista : [];
  const aktiiviset = arr.filter((it) => it && Number.isFinite(it.alku) && (nyt - it.alku) < kestoMs);
  aktiiviset.sort((a, b) => b.alku - a.alku || (Number(b.seq) || 0) - (Number(a.seq) || 0));
  const nakyvat = aktiiviset.slice(0, Math.max(1, Number(maxNaytettavat) || KUOLEMA_MAX_NAKYVAT));
  const piilossa = Math.max(0, aktiiviset.length - nakyvat.length);
  return { aktiiviset, nakyvat, piilossa };
};

// Kaukoputki aukeaa kohteen lähelle, ei suoraan kohteeseen: tähtääminen jää ampujalle.
// Siirtymä on aina sivulle katselusuunnasta: ampujaa kohti siirretty piste käänsi kiikarin alas muurin juureen.
const kohteenViereen = (kohde, omaLoc = null) => {
  if (!kohde) return null;
  const matka = (Math.random() < 0.5 ? -1 : 1) * (KAUKOPUTKI_OHI_MIN + Math.random() * (KAUKOPUTKI_OHI_MAX - KAUKOPUTKI_OHI_MIN));
  const dx = omaLoc ? kohde.x - omaLoc.x : 0;
  const dy = omaLoc ? kohde.y - omaLoc.y : 1;
  const d = Math.hypot(dx, dy) || 1;
  return { ...kohde, x: kohde.x - (dy / d) * matka, y: kohde.y + (dx / d) * matka };
};
// Ilman merkittyä kohdetta kiikari aukeaa keskelle porukkaa, ja lähelle jäävä katse nostetaan kauemmas kentälle.
const valitseAvauskohta = (hahmot, omaLoc) => {
  const k = (hahmot || []).filter((h) => h && !h.makaako && h.z <= 3 && h.x >= 1 && h.x <= 36 && h.y >= 1 && h.y <= 56);
  if (!k.length || !omaLoc) return null;
  const kx = k.reduce((a, h) => a + h.x, 0) / k.length;
  const ky = k.reduce((a, h) => a + h.y, 0) / k.length;
  const paras = k.reduce((a, h) => (Math.hypot(h.x - kx, h.y - ky) < Math.hypot(a.x - kx, a.y - ky) ? h : a));
  const dx = paras.x - omaLoc.x;
  const dy = paras.y - omaLoc.y;
  const d = Math.hypot(dx, dy);
  if (d >= KAUKOPUTKI_AVAUS_MIN) return { x: paras.x, y: paras.y, z: paras.z };
  const o = KAUKOPUTKI_OLETUS_KOHDE;
  const od = Math.hypot(o.x - omaLoc.x, o.y - omaLoc.y) || 1;
  const [ux, uy] = d > 1 ? [dx / d, dy / d] : [(o.x - omaLoc.x) / od, (o.y - omaLoc.y) / od];
  return { x: omaLoc.x + ux * KAUKOPUTKI_AVAUS_MIN, y: omaLoc.y + uy * KAUKOPUTKI_AVAUS_MIN, z: paras.z };
};

// Eniten tappaneen otos ensin: nukke odottaa vain sen, muut näkyvät jos aikaa jää (omistaja 1.1.2027 03:59).
const jarjestaUusinnat = (lista) => {
  const tapot = new Map();
  for (const q of lista) tapot.set(q.ampujaId, (tapot.get(q.ampujaId) || 0) + 1);
  return lista.slice().sort((a, b) => tapot.get(b.ampujaId) - tapot.get(a.ampujaId));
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
    VERKKARIT,
    teeVerkkariAsu,
    valitsePeliasu,
    onkoVerkkarikoppi,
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
    KAUKOPUTKI_ZOOM,
    KAUKOPUTKI_OHI_MIN,
    KAUKOPUTKI_OHI_MAX,
    KAUKOPUTKI_MIN_SADE,
    KAUKOPUTKI_MAX_SADE,
    KILL_CAM_TV_ID,
    KILL_CAM_TV_RUUTU,
    KILL_CAM_KESTO_MS,
    KILL_CAM_LAUKAUS_OSUUS,
    TAHTAYS_MAX_NAYTE,
    TAHTAYS_VALI_MS,
    KOPPI_PUE_VIESTI,
    KOPPI_RIISU_VIESTI,
    AANI_KUVA_PAALLA,
    AANI_KUVA_POIS,
    TAULU_KUVA,
    TOOLBAR_OLETUS_K,
    CHAT_VALI_PX,
    NAPPI_KOKO_PX,
    NAPPI_VALI_PX,
    NAPPI_VASEN_PX,
    KUOLEMA_ILMOITUS_MS,
    KUOLEMA_HAIPYMA_MS,
    KUOLEMA_MAX_NAKYVAT,
    KOHDE_KEHYS_L,
    KOHDE_KEHYS_K,
    ELE_NIMET,
    luoPelaajanAlue,
    onkoOvi,
    onkoPukukoppi,
    onkoPaluu,
    pisteSisalla,
    onkoSalasana,
    onkoSuperveto,
    onkoSupervetoMinuun,
    suljeVihje,
    VIHJE_MS,
    PORRAS_VIHJE_MS,
    siistiSalasana,
    laskeTarkiste,
    laskeSuunta4,
    laskeSniperiSuunta4,
    laskeSuunta8,
    laskeMuuriSuunta,
    laskeKaukoputkiSade,
    laskeJuovaPaat,
    klikkausHahmossa,
    muuriltaKentalle,
    piirraIskuEfekti,
    ISKU_MS,
    laskeKohdeLaatikko,
    osuuKohdeMerkkiin,
    piirraLaukausEfekti,
    piirraKohdeMerkki,
    piirraLataus,
    LAUKAUS_VALI_MS,
    piirraKaukoputki,
    jarjestaUusinnat,
    piirraKillCamKuva,
    piirraTahtain,
    interpoloiPolku,
    muotoileYlitysAika,
    laskeViestiriviSijainti,
    laskeSivuNapitSijainti,
    laskeTauluSijainti,
    muotoileKuolemaTeksti,
    klikkausKohta,
    laskeOsumakohta,
    suodataKuolemaIlmoitukset,
    luoViestiTila,
    paivitaViesti,
    onkoLopetaKomento,
    tulkkaaTestikomento,
    kaanna,
    ENGLANNIKSI,
    valitseAvauskohta,
    kohteenViereen,
    tulkkaaLahtevaKomento,
    estetaankoKuolleenKaanto,
    estetaankoKuolleenKlikkaus,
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
// Pelin getSession palauttaa NYKYISEN istunnon huoneen numerosta riippumatta: muualla komento sanottaisiin ääneen sinne.
const istunto = () => {
  if (Number(e.activeRoomId) !== huone) return null;
  const sm = dv(e, '_roomSessionManager');
  const s = sm && sm.getSession && sm.getSession(huone);
  if (!s || (s.roomId !== undefined && Number(s.roomId) !== huone)) return null;
  return s;
};
const ollaanHuoneessa = () => Boolean(istunto());
// Hotellinäkymä (-1) ja esikatselun huoneet eivät ole oikeita huoneita.
const ollaanMuualla = () => {
  const r = Number(e.activeRoomId);
  return r > 0 && r < 0x7FFF0000 && r !== huone;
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
const onTestiBotti = (id) => Boolean(window.squid1369Testi && typeof window.squid1369Testi.onBotti === 'function' && window.squid1369Testi.onBotti(id));
const haeHahmoTieto = (ud, id) => {
  if (window.squid1369Testi && typeof window.squid1369Testi.tiedot === 'function') {
    const bt = window.squid1369Testi.tiedot(id);
    if (bt) return bt;
  }
  return ud && typeof ud.getUserDataByIndex === 'function' ? ud.getUserDataByIndex(id) : null;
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
// Lähtevän paketin luokka: clientissä kartta on luokka -> numero (_messageIdByComposer), vanhemmassa numero -> luokka.
const haeLahettavaLuokka = (c, otsake) => {
  const msgs = c && dv(c, '_messages');
  const vanha = msgs && dv(msgs, '_composers');
  if (vanha && typeof vanha.get === 'function' && vanha.get(otsake)) return vanha.get(otsake);
  const kartta = msgs && dv(msgs, '_messageIdByComposer');
  if (kartta && typeof kartta.forEach === 'function') {
    let loytyi = null;
    kartta.forEach((numero, luokka) => { if (numero === otsake) loytyi = luokka; });
    return loytyi;
  }
  return null;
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

// ---- Viestirivi chattikentän yläpuolella ja kuolemailmoitukset vasemmassa ylänurkassa

let ui = null;
const viestiTila = luoViestiTila();
let viimViesti = '';
let kuolemaEl = null;
let kuolemaAjastin = 0;
let kuolemaIlmoitukset = [];
let kuolemaSeq = 0;
let uiResizeAsennettu = false;

const haeElementtiRect = (valitsin) => {
  if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return null;
  try {
    const el = document.querySelector(valitsin);
    if (!el || typeof el.getBoundingClientRect !== 'function') return null;
    const r = el.getBoundingClientRect();
    return r && Number.isFinite(r.left) && Number.isFinite(r.top) && Number.isFinite(r.width) && Number.isFinite(r.height) ? r : null;
  } catch (err) {
    return null;
  }
};

const sijoitaUi = () => {
  const vw = Math.max(1, Number(typeof window !== 'undefined' && window.innerWidth) || 800);
  const vh = Math.max(1, Number(typeof window !== 'undefined' && window.innerHeight) || 600);
  if (ui && ui.style) {
    const chattiRect = haeElementtiRect('input#darkui-chat-input') || haeElementtiRect('.nitro-chat-input-container');
    const palkkiRect = haeElementtiRect('.nitro-toolbar');
    const sij = laskeViestiriviSijainti({
      leveys: vw,
      korkeus: vh,
      chattiRect,
      palkkiRect,
      putkiAuki: Boolean(typeof putkiCanvas !== 'undefined' && putkiCanvas),
    });
    ui.style.left = `${sij.left}px`;
    ui.style.bottom = `${sij.bottom}px`;
    ui.style.top = 'auto';
    ui.style.maxWidth = `${sij.maxWidth}px`;
    ui.style.fontSize = `${sij.fontSize}px`;
  }
  if (kuolemaEl && kuolemaEl.style) {
    const napit = laskeSivuNapitSijainti(vw, vh);
    const maxH = Math.max(32, napit.pinoYla - TAPPOLISTA_YLA - 8);
    kuolemaEl.style.maxHeight = `${maxH}px`;
    kuolemaEl.style.maxWidth = `${Math.max(140, Math.min(420, vw - 24))}px`;
  }
  if (typeof aaniNappi !== 'undefined' && aaniNappi && aaniNappi.style) {
    const napit = laskeSivuNapitSijainti(vw, vh);
    aaniNappi.style.left = `${napit.left}px`;
    aaniNappi.style.top = `${napit.mykkaTop}px`;
    aaniNappi.style.right = 'auto';
    aaniNappi.style.bottom = 'auto';
  }
  if (typeof tauluNappi !== 'undefined' && tauluNappi && tauluNappi.style) {
    const napit = laskeSivuNapitSijainti(vw, vh);
    tauluNappi.style.left = `${napit.left}px`;
    tauluNappi.style.top = `${napit.tauluTop}px`;
    tauluNappi.style.right = 'auto';
    tauluNappi.style.bottom = 'auto';
  }
  if (typeof ohjeNappi !== 'undefined' && ohjeNappi) {
    const tp = laskeTauluSijainti(vw, vh);
    ohjeNappi.style.top = `${laskeSivuNapitSijainti(vw, vh).ohjeTop}px`;
    Object.assign(ohjePaneeli.style, { left: `${tp.left}px`, top: `${tp.top}px`, width: `${Math.max(tp.width, Math.min(330, vw - tp.left - 8))}px`, maxHeight: `${tp.maxHeight}px` });
  }
  if (typeof tauluPaneeli !== 'undefined' && tauluPaneeli && tauluPaneeli.style) {
    const tp = laskeTauluSijainti(vw, vh);
    tauluPaneeli.style.left = `${tp.left}px`;
    tauluPaneeli.style.top = `${tp.top}px`;
    tauluPaneeli.style.width = `${tp.width}px`;
    tauluPaneeli.style.maxHeight = `${tp.maxHeight}px`;
    tauluPaneeli.style.right = 'auto';
    tauluPaneeli.style.bottom = 'auto';
  }
};

const kasitteleUiResize = () => {
  if (!paalla) return;
  vinkkiZoom = 0; // ikkunan koko muuttaa kerrointa, ei zoomaus
  sijoitaUi();
};

const asennaUiResize = () => {
  if (uiResizeAsennettu || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  window.addEventListener('resize', kasitteleUiResize);
  uiResizeAsennettu = true;
};

const poistaUiResize = () => {
  if (!uiResizeAsennettu || typeof window === 'undefined' || typeof window.removeEventListener !== 'function') return;
  window.removeEventListener('resize', kasitteleUiResize);
  uiResizeAsennettu = false;
};

// Klikkaus tai napautus vihjeeseen sulkee sen eikä mene huoneeseen.
const RUKSI = 'url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2710%27 height=%2710%27%3E%3Cpath d=%27M1 1l8 8M9 1l-8 8%27 stroke=%27%23fff%27 stroke-opacity=%27.7%27 stroke-width=%271.6%27/%3E%3C/svg%3E")';
const asetaSuljettavaksi = (el, suljettava) => {
  Object.assign(el.style, { pointerEvents: suljettava ? 'auto' : 'none', cursor: suljettava ? 'pointer' : '', paddingRight: suljettava ? '28px' : '16px',
    backgroundImage: suljettava ? RUKSI : 'none', backgroundRepeat: 'no-repeat', backgroundPosition: 'right 9px top 9px' });
  el.title = suljettava ? kaanna('Sulje') : '';
};
const kuunteleSulkemista = (el, sulje) => {
  if (typeof el.addEventListener !== 'function') return;
  for (const laji of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'dblclick', 'click']) {
    el.addEventListener(laji, (ev) => {
      ev.stopPropagation();
      if (laji === 'click') sulje();
    });
  }
};

const luoUi = () => {
  if (ui || typeof document === 'undefined' || !document.body) return ui;
  const d = document.createElement('div');
  d.setAttribute('data-squid1369', 'viestirivi');
  d.style.cssText = 'position:fixed;bottom:84px;left:50%;transform:translateX(-50%);z-index:99998;pointer-events:none;'
    + 'box-sizing:border-box;max-width:min(520px,calc(100vw - 24px));padding:9px 16px;border-radius:10px;'
    + 'border:1.5px solid rgba(255,255,255,0.28);background:rgba(14,16,22,0.88);color:#fff;'
    + 'font:700 18px/1.35 sans-serif;text-align:center;white-space:normal;overflow-wrap:anywhere;'
    + 'box-shadow:0 4px 16px rgba(0,0,0,0.55);display:none;';
  kuunteleSulkemista(d, () => { if (suljeVihje(viestiTila)) paivitaUi(); });
  document.body.appendChild(d);
  ui = d;
  sijoitaUi();
  return ui;
};

const asetaNaytettyViesti = (teksti) => {
  const el = luoUi();
  if (!el) {
    viimViesti = teksti;
    return;
  }
  sijoitaUi();
  if (teksti === viimViesti) return;
  el.textContent = kaanna(teksti);
  el.style.display = teksti ? 'block' : 'none';
  asetaSuljettavaksi(el, Boolean(teksti && viestiTila.nakyva));
  viimViesti = teksti;
};

// ---- Zoomivinkki tulijalle (kp 31.12.2026 18:17): oma rivi viestirivin yläpuolella, häviää ajallaan, klikatessa, zoomatessa
// tai seuraavan kierroksen alkaessa. Ei näy kaukoputkessa.
let vinkkiEl = null;
let vinkkiAsti = 0;
let kiikariVihjeAsti = 0; // kiikarin ohjerivi näkyy kerran käynnillä; kiikarissa klikkaus ampuu, joten sen sulkee vain aika
let vinkkiOhi = false;
let vinkkiZoom = 0;
let vinkkiMuuttunut = 0;

const zoominTaso = () => {
  const cv = haeKanvas();
  return cv ? (Number(cv._scale || cv.scale) || 1) * nakymaKerroin(cv) : 0;
};
const poistaZoomVinkki = () => {
  vinkkiOhi = true;
  if (vinkkiEl && vinkkiEl.parentNode) vinkkiEl.parentNode.removeChild(vinkkiEl);
  vinkkiEl = null;
};
const paivitaZoomVinkki = () => {
  if (vinkkiOhi || !paalla || typeof document === 'undefined' || !document.body) return;
  if (putkiCanvas) { // kaukoputki muuttaa kankaan zoomia itse
    if (vinkkiEl) vinkkiEl.style.display = 'none';
    return;
  }
  const z = zoominTaso();
  if (!(z > 0)) return;
  if (!vinkkiZoom) vinkkiZoom = z;
  // Kaksi peräkkäistä lukemaa: ikkunan koon muutos heilauttaa kerrointa hetken.
  vinkkiMuuttunut = Math.abs(z / vinkkiZoom - 1) > 0.02 ? vinkkiMuuttunut + 1 : 0;
  if (vinkkiMuuttunut >= 2 || (vinkkiAsti && Date.now() >= vinkkiAsti)) {
    poistaZoomVinkki();
    return;
  }
  if (!vinkkiEl) {
    vinkkiEl = document.createElement('div');
    vinkkiEl.setAttribute('data-squid1369', 'zoomvinkki');
    vinkkiEl.style.cssText = 'position:fixed;transform:translateX(-50%);z-index:99997;pointer-events:none;box-sizing:border-box;'
      + 'width:max-content;padding:7px 14px;border-radius:10px;border:1.5px solid rgba(255,255,255,0.2);background:rgba(14,16,22,0.82);'
      + 'color:#dfe7f0;font:600 14px/1.35 sans-serif;text-align:center;overflow-wrap:anywhere;box-shadow:0 4px 16px rgba(0,0,0,0.45);';
    vinkkiEl.textContent = kaanna((window.innerWidth >= ZOOMVINKKI_KOKO_KENTTA_PX ? 'Näe koko kenttä: ' : 'Näe pidemmälle: ') + (onKosketusnaytto() ? ZOOMVINKKI_PUHELIN : ZOOMVINKKI_TIETOKONE));
    asetaSuljettavaksi(vinkkiEl, true);
    kuunteleSulkemista(vinkkiEl, poistaZoomVinkki);
    document.body.appendChild(vinkkiEl);
    vinkkiAsti = Date.now() + VIHJE_MS;
  }
  const sij = laskeViestiriviSijainti({
    leveys: window.innerWidth,
    korkeus: window.innerHeight,
    chattiRect: haeElementtiRect('input#darkui-chat-input') || haeElementtiRect('.nitro-chat-input-container'),
    palkkiRect: haeElementtiRect('.nitro-toolbar'),
  });
  const riviK = ui && viimViesti ? (Number(ui.offsetHeight) || 0) + 8 : 0;
  vinkkiEl.style.left = `${sij.left}px`;
  vinkkiEl.style.bottom = `${sij.bottom + riviK}px`;
  vinkkiEl.style.maxWidth = `${sij.maxWidth}px`;
  vinkkiEl.style.fontSize = `${Math.max(13, sij.fontSize - 3)}px`;
  vinkkiEl.style.display = 'block';
};

// Counter-Striken tapaan: ampuja, ase, (pääosuma), uhri (omistaja 1.1.2027 03:22).
const TAPPO_KIVAARI = '<svg width="58" height="18" viewBox="0 0 58 18" fill="#fff"><path d="M1 8h9l3-1h13l1-1h10v1h14v2H37v2h-9l-1 1h-4l-1 5h-4l1-5h-4l-4 1-9 4H1z"/><path d="M19 2h14v3H19z"/><path d="M22 5h2v2h-2zM28 5h2v2h-2zM51 6h5v4h-5z"/></svg>';
const TAPPO_PAA = '<svg width="20" height="18" viewBox="0 0 20 18" style="margin-left:6px"><circle cx="10" cy="9" r="6" fill="none" stroke="#ff4d4d" stroke-width="2"/><path d="M10 0v5M10 13v5M1 9h5M14 9h5" stroke="#ff4d4d" stroke-width="2"/></svg>';
const TAPPOLISTA_YLA = 30; // hotellin FPS-laskuri on vasemmassa yläkulmassa 4-20 px (omistaja 1.1.2027 06:02)
const luoKuolemaEl = () => {
  if (kuolemaEl || typeof document === 'undefined' || !document.body) return kuolemaEl;
  const d = document.createElement('div');
  d.setAttribute('data-squid1369', 'kuolemat');
  d.style.cssText = `position:fixed;top:${TAPPOLISTA_YLA}px;left:12px;z-index:99999;`
    + 'pointer-events:none;'
    + 'display:none;flex-direction:column;gap:6px;align-items:flex-start;overflow:hidden;'
    + 'max-width:min(420px,calc(100vw - 24px));box-sizing:border-box;';
  document.body.appendChild(d);
  kuolemaEl = d;
  sijoitaUi();
  return kuolemaEl;
};

const lopetaKuolemaAjastin = () => {
  if (kuolemaAjastin) {
    clearTimeout(kuolemaAjastin);
    kuolemaAjastin = 0;
  }
};

const piirraKuolemaIlmoitukset = (nyt = Date.now()) => {
  const { aktiiviset, nakyvat, piilossa } = suodataKuolemaIlmoitukset(kuolemaIlmoitukset, nyt);
  kuolemaIlmoitukset = aktiiviset;
  if (!aktiiviset.length) {
    lopetaKuolemaAjastin();
    if (kuolemaEl) {
      kuolemaEl.innerHTML = '';
      if (kuolemaEl.style) kuolemaEl.style.display = 'none';
    }
    return;
  }
  const el = luoKuolemaEl();
  if (!el) return;
  sijoitaUi();
  el.innerHTML = '';
  if (el.style) el.style.display = 'flex';
  const haipymaAlku = KUOLEMA_ILMOITUS_MS - KUOLEMA_HAIPYMA_MS;
  for (const it of nakyvat) {
    const rivi = document.createElement('div');
    if (typeof rivi.setAttribute === 'function') rivi.setAttribute('data-squid1369', 'kuolema-rivi');
    const ika = Math.max(0, nyt - it.alku);
    const opacity = ika <= haipymaAlku ? 1 : Math.max(0, 1 - (ika - haipymaAlku) / KUOLEMA_HAIPYMA_MS);
    if (rivi.style) {
      rivi.style.cssText = 'pointer-events:none;box-sizing:border-box;max-width:100%;display:flex;align-items:center;gap:9px;padding:5px 11px;'
        + 'border-radius:5px;font:700 16px/1.3 Ubuntu,sans-serif;white-space:nowrap;overflow:hidden;color:#fff;text-shadow:0 1px 2px #000;'
        + `background:rgba(10,10,12,0.78);border:2px solid ${it.onOma || it.ampuja === omaNimi() ? '#e0262f' : 'transparent'};transition:opacity 180ms linear;opacity:${opacity.toFixed(3)};`;
    }
    if (typeof rivi.setAttribute === 'function') rivi.setAttribute('aria-label', it.teksti);
    const osa = (teksti, css) => {
      const o = document.createElement('span');
      if (o.style) o.style.cssText = css;
      o.textContent = teksti;
      rivi.appendChild(o);
      return o;
    };
    const nimiCss = 'overflow:hidden;text-overflow:ellipsis;min-width:0;';
    osa(it.ampuja === 'Vartija' ? kaanna('Vartija') : it.ampuja, nimiCss + 'color:#ff7ab8;');
    osa('', 'flex:none;display:flex;').innerHTML = TAPPO_KIVAARI + (it.kohta === 'päähän' ? TAPPO_PAA : '');
    osa(it.kohde === 'Tuntematon' ? kaanna('Tuntematon') : it.kohde, nimiCss + 'color:#7fe0a4;');
    if (it.kohta === 'päähän') osa('HEADSHOT', 'flex:none;font-size:13px;letter-spacing:.5px;color:#ff4d4d;');
    el.appendChild(rivi);
  }
  if (piilossa > 0) {
    const lisa = document.createElement('div');
    if (typeof lisa.setAttribute === 'function') lisa.setAttribute('data-squid1369', 'kuolema-lisa');
    if (lisa.style) {
      lisa.style.cssText = 'pointer-events:none;box-sizing:border-box;padding:3px 9px;border-radius:8px;'
        + 'background:rgba(16,18,24,0.88);border:1px solid rgba(255,255,255,0.2);color:#d7dde6;'
        + 'font:600 12px/1.2 sans-serif;box-shadow:0 2px 8px rgba(0,0,0,0.45);';
    }
    lisa.textContent = kaanna(`+ ${piilossa} muuta`);
    el.appendChild(lisa);
  }

  lopetaKuolemaAjastin();
  let seuraavaMs = 200;
  let lahinHaipyma = Infinity;
  for (const it of aktiiviset) {
    const ika = Math.max(0, nyt - it.alku);
    if (ika < haipymaAlku) lahinHaipyma = Math.min(lahinHaipyma, haipymaAlku - ika);
    else lahinHaipyma = Math.min(lahinHaipyma, Math.min(120, KUOLEMA_ILMOITUS_MS - ika));
  }
  if (Number.isFinite(lahinHaipyma)) seuraavaMs = Math.max(50, Math.min(1000, Math.ceil(lahinHaipyma)));
  kuolemaAjastin = setTimeout(() => {
    kuolemaAjastin = 0;
    if (!paalla) return;
    piirraKuolemaIlmoitukset(Date.now());
  }, seuraavaMs);
};

const lisaaKuolemaIlmoitus = (m, nyt = Date.now()) => {
  if (!paalla || !m) return;
  // Viestissä ei ole ampujan paikkaa: se luetaan huoneen hahmosta, kuten telkkarin uusinnassa.
  const amp = m.ampuja === 'pelaaja' ? etsiVartijaObjekti(m) : null;
  const l = amp && typeof amp.getLocation === 'function' ? amp.getLocation() : null;
  const rivi = muotoileKuolemaTeksti(l ? { ...m, ax: l.x, ay: l.y, kx: m.x, ky: m.y } : m, omaPalvelinId);
  kuolemaIlmoitukset.unshift({ ...rivi, alku: nyt, seq: ++kuolemaSeq });
  piirraKuolemaIlmoitukset(nyt);
};

const nollaaKuolemaIlmoitukset = (poistaElementti = false) => {
  lopetaKuolemaAjastin();
  kuolemaIlmoitukset = [];
  if (kuolemaEl) {
    kuolemaEl.innerHTML = '';
    if (poistaElementti) {
      if (typeof kuolemaEl.remove === 'function') kuolemaEl.remove();
      else if (kuolemaEl.parentNode && typeof kuolemaEl.parentNode.removeChild === 'function') {
        kuolemaEl.parentNode.removeChild(kuolemaEl);
      }
      kuolemaEl = null;
    } else if (kuolemaEl.style) {
      kuolemaEl.style.display = 'none';
    }
  }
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
  const viesti = { t: 'hei', nimi: omaNimi(), x: s.x, y: s.y, d: s.d, vierailu: haeVierailuId(), userId: omaId() };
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

const vartijaNimet = new Map(); // nimi -> 'vartija' | 'verkkarit'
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
// Asu, jolla pelaaja piirretään: vartijan puku, verkkarit tai oma.
const haePeliAsu = (nimi, figure, sex) => {
  const laji = vartijaNimet.get(String(nimi || ''));
  if (laji === 'vartija') return VARTIJA_ASU;
  return (laji === 'verkkarit' && teeVerkkariAsu(figure, sex)) || String(figure || '');
};
const haeNimi = (roomIndex) => {
  const ud = (istunto() || {}).userDataManager;
  const u = ud && typeof ud.getUserDataByIndex === 'function' ? ud.getUserDataByIndex(roomIndex) : null;
  return u && u.name ? String(u.name) : '';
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
      return asuAlkup.call(this, roomId, objectId, haePeliAsu(haeNimi(objectId), figure, gender), gender || 'M', subType ?? null, Boolean(isRiding));
    }
    return asuAlkup.apply(this, arguments);
  };
  e.updateRoomObjectUserFigure = asuKaare;
};

// Pelipuvun päällä ei näy pelaajan omaa tehostetta: se piilotetaan paikallisesti ja palautetaan oman asun kanssa.
const piilotetutTehosteet = new Map(); // roomIndex -> pelaajan oma tehoste
let tehosteAlkup = null;
let tehosteKaare = null;
let tehosteOmaOminaisuus = false;
const asetaTehoste = (roomIndex, tehoste) => {
  const fn = tehosteAlkup || e.updateRoomObjectUserEffect;
  if (typeof fn !== 'function') return;
  try { fn.call(e, huone, roomIndex, tehoste, 0); } catch (err) {}
};
const asennaTehosteKoukku = () => {
  if (tehosteKaare || typeof e.updateRoomObjectUserEffect !== 'function') return;
  tehosteAlkup = e.updateRoomObjectUserEffect;
  tehosteOmaOminaisuus = Object.prototype.hasOwnProperty.call(e, 'updateRoomObjectUserEffect');
  tehosteKaare = function (roomId, objectId, tehoste) {
    if (paalla && roomId === huone && onkoVartijaIndeksi(objectId)) {
      piilotetutTehosteet.set(objectId, Number(tehoste) || 0);
      return tehosteAlkup.call(this, roomId, objectId, 0, 0);
    }
    return tehosteAlkup.apply(this, arguments);
  };
  e.updateRoomObjectUserEffect = tehosteKaare;
};
const piilotaTehoste = (o) => {
  let nyt = 0;
  try { nyt = Number(o.model && typeof o.model.getValue === 'function' ? o.model.getValue('figure_effect') : 0) || 0; } catch (err) {}
  if (nyt <= 0) return;
  piilotetutTehosteet.set(o.id, nyt);
  asetaTehoste(o.id, 0);
};
const palautaTehoste = (roomIndex) => {
  const oma = piilotetutTehosteet.get(roomIndex);
  piilotetutTehosteet.delete(roomIndex);
  if (oma > 0) asetaTehoste(roomIndex, oma);
};
const poistaTehosteKoukku = () => {
  for (const roomIndex of [...piilotetutTehosteet.keys()]) palautaTehoste(roomIndex);
  if (tehosteKaare && e.updateRoomObjectUserEffect === tehosteKaare) {
    if (tehosteOmaOminaisuus) e.updateRoomObjectUserEffect = tehosteAlkup;
    else delete e.updateRoomObjectUserEffect;
  }
  tehosteAlkup = null;
  tehosteKaare = null;
  tehosteOmaOminaisuus = false;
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

const kaannaHahmo = (o, ol, deg) => {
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
  kaannaHahmo(o, ol, deg);
};

const kaannaMuurillaKentalle = (o) => {
  if (vartijaKaannot.has(o.id) || typeof o.getLocation !== 'function' || typeof o.getDirection !== 'function') return;
  const asento = o.model && typeof o.model.getValue === 'function' ? o.model.getValue('figure_posture') : null;
  if (asento && asento !== 'std') return;
  const ol = o.getLocation();
  const d = o.getDirection();
  if (!ol || !d || luoPelaajanAlue(ol.x, ol.y) !== 'parveke') return;
  const deg = muuriltaKentalle(ol.x, ol.y, d.x);
  if (deg !== null) kaannaHahmo(o, ol, deg);
};

const poistaAsuKoukku = () => {
  poistaTehosteKoukku();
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
      const laji = valitsePeliasu(p);
      if (laji && p.nimi) vartijaNimet.set(String(p.nimi), laji);
    }
  }
  if (vartijaNimet.size > 0) { asennaAsuKoukku(); asennaTehosteKoukku(); }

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
      const asu = haePeliAsu(nimi, orig.figure, orig.gender);
      if (nytFig !== asu) {
        asetaPaikallinenAsu(o.id, asu, orig.gender, orig.subType, orig.isRiding);
      }
      piilotaTehoste(o);
      kaannaMuurillaKentalle(o);
    } else if (vartijaAlkuperaiset.has(o.id)) {
      palautaTehoste(o.id);
      const orig = vartijaAlkuperaiset.get(o.id);
      vartijaAlkuperaiset.delete(o.id);
      if (orig && orig.figure) {
        asetaPaikallinenAsu(o.id, orig.figure, orig.gender, orig.subType, orig.isRiding);
      }
    }
  }
  for (const [roomIndex] of [...vartijaAlkuperaiset]) {
    if (!nakyvat.has(roomIndex)) { vartijaAlkuperaiset.delete(roomIndex); piilotetutTehosteet.delete(roomIndex); }
  }
};

// ---- Pukukoppi (automaattinen vaihto ilman valikkoa) ja paluulaatta

let viimKopissa = false;
let viimPaluu = false;

// Puhekuplat osuvat ruudulla juuri muurin päälle ja söivät kävelyklikkaukset (omistaja 31.12.2026 05:33):
// muurilla seisovalle pelkkä klikkaus menee kuplan läpi. Vastausnappi, raahaus ja linkit toimivat kuplassa (omistaja 1.1.2027 03:18).
let kuplatLapi = false;
let kuplaPainallus = null;
const KUPLA_LIIKE_PX = 5;
const asetaKuplatLapi = (lapi) => { kuplatLapi = Boolean(lapi); };
const onKuplaPohja = (el) => Boolean(el && typeof el.closest === 'function' && el.closest('.nitro-chat-widget .bubble-container')
  && !el.closest('a,button,input,img,video,audio,[role="button"],.chat-rx-strip'));
const kasitteleKuplaKlikki = (ev) => {
  if (!ev || ev.isTrusted === false || putkiCanvas) return;
  if (ev.type === 'mousedown') {
    kuplaPainallus = kuplatLapi && Number(ev.button) === 0 && onKuplaPohja(ev.target) ? { x: ev.clientX, y: ev.clientY } : null;
    return;
  }
  const p = kuplaPainallus;
  kuplaPainallus = null;
  if (!p || !kuplatLapi || Math.hypot(ev.clientX - p.x, ev.clientY - p.y) > KUPLA_LIIKE_PX || !onKuplaPohja(ev.target)) return;
  const kangas = document.elementsFromPoint(ev.clientX, ev.clientY).find((el) => el.tagName === 'CANVAS' && getComputedStyle(el).pointerEvents !== 'none');
  if (!kangas) return;
  ev.preventDefault();
  ev.stopImmediatePropagation();
  for (const type of ['mousemove', 'mousedown', 'mouseup', 'click']) {
    kangas.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window, clientX: ev.clientX, clientY: ev.clientY, button: 0, buttons: type === 'mousedown' ? 1 : 0, detail: 1 }));
  }
};

const tarkistaVoittajaRuudut = (s) => {
  if (!s) return;
  asetaKuplatLapi(luoPelaajanAlue(s.x, s.y) === 'parveke');
  const omaT = omaPalvelinTila();
  // Kopit ovat vierekkäin: suora siirtyminen toiseen koppiin on uusi käynti, mutta kopin läpi kävely ei vaihda mitään.
  const kopissa = onkoPukukoppi(s.x, s.y) && Math.round(s.x) + ',' + Math.round(s.y);
  const paluulla = onkoPaluu(s.x, s.y);
  const hahmo = kopissa || paluulla ? omaHahmo() : null;
  const kavelee = Boolean(hahmo && hahmo.model && typeof hahmo.model.getValue === 'function' && hahmo.model.getValue('figure_posture') === 'mv');
  const nyt = Date.now();
  if (kopissa && !kavelee && kopissa !== viimKopissa) {
    if (ASUKOPPI_VIHJE && omaT && omaT.voittaja && omaT.vartija && onkoVerkkarikoppi(s.x, s.y)) {
      // Loungen koppi vie vartijalta asun ja roolin ja antaa omat vaatteet.
      lahetaPalvelimelle({ t: 'vartija', paalla: false });
      lahetaPalvelimelle({ t: 'verkkarit', paalla: false });
      asetaViesti(viestiTila, VERKKARIT_RIISU_VIESTI, nyt);
      paivitaUi(nyt);
      loki.push({ koppi: 'omat' });
    } else if (omaT && omaT.voittaja && onkoVerkkarikoppi(s.x, s.y)) {
      lahetaPalvelimelle({ t: 'verkkarit', paalla: !omaT.verkkarit });
      asetaViesti(viestiTila, omaT.verkkarit ? VERKKARIT_RIISU_VIESTI : VERKKARIT_PUE_VIESTI, nyt);
      paivitaUi(nyt);
      loki.push({ koppi: 'verkkarit' });
    } else if (omaT && omaT.voittaja) {
      if (omaT.vartija) {
        lahetaPalvelimelle({ t: 'vartija', paalla: false });
        asetaViesti(viestiTila, KOPPI_RIISU_VIESTI, nyt);
        paivitaUi(nyt);
        loki.push({ koppi: 'riisu' });
      } else {
        lahetaPalvelimelle({ t: 'vartija', paalla: true });
        asetaViesti(viestiTila, KOPPI_PUE_VIESTI, nyt);
        paivitaUi(nyt);
        loki.push({ koppi: 'pue' });
      }
    }
  }
  if (!kavelee) viimKopissa = kopissa;

  // Laatan yli saa kävellä: siirto vasta, kun hahmo pysähtyy laatalle (omistaja 1.1.2027 09:48).
  if (paluulla && !kavelee) {
    if (!viimPaluu && omaT && omaT.vartija) {
      lahetaPalvelimelle({ t: 'vartija', paalla: false });
    }
    suoritaSiirry('paluu');
  }
  viimPaluu = paluulla && !kavelee;
};

// ---- Kiinni jääneen pelaajan viive (omistaja 1.1.2027 04:55): muut näkevät hänen liikkeensä, eleensä ja puheensa vasta
// uusinnan tahdissa. Hän itse ja ampujat näkevät kaiken livenä.
const VIIVE_ALKAA_MS = 600; // kiinni jäämisen paljastanut askel saa näkyä loppuun
const VIIVE_METODIT = ['updateRoomObjectUserLocation', 'updateRoomObjectUserPosture', 'updateRoomObjectUserAction', 'updateRoomObjectUserGesture'];
const viivastetyt = new Map(); // huoneen hahmo -> { alkaa, viive, jono }
const viiveKoukut = [];
// Hahmon viimeisin siirto ja asento: uusinta alkaa askeleesta, josta liike huomattiin (omistaja 1.1.2027 19:35).
const viimeLiike = new Map(); // huoneen hahmo -> { metodi: { at, aja, alku } }
const VIIME_LIIKE_MS = 1000;
const viivasta = (roomIndex, aja) => {
  const v = viivastetyt.get(roomIndex);
  if (!v) return false;
  if (Date.now() < v.alkaa && v.viive === null) { // näkyy nyt ja uusinnassa uudestaan
    v.jono.push({ at: Date.now(), aja, ajastin: 0, nahty: true });
    return false;
  }
  // Ampuja näkee liikkeen livenä ja uusinnassa uudestaan (omistaja 1.1.2027 05:57).
  const q = { at: Date.now(), aja, ajastin: 0, nahty: v.elava && v.viive === null };
  v.jono.push(q);
  if (v.viive !== null) ajoitaViive(v, q);
  return !(v.elava && v.viive === null);
};
const nakeeLivena = (roomIndex) => {
  const v = viivastetyt.get(roomIndex);
  return Boolean(v && v.viive === null && (v.elava || Date.now() < v.alkaa));
};
const ajaViive = (v, q) => {
  const i = v.jono.indexOf(q);
  if (i < 0) return;
  // Myöhästynyt ajastin ei saa vaihtaa järjestystä.
  for (const edellinen of v.jono.splice(0, i + 1)) {
    clearTimeout(edellinen.ajastin);
    try { edellinen.aja(); } catch (err) {}
  }
};
const ajoitaViive = (v, q) => { q.ajastin = setTimeout(() => ajaViive(v, q), Math.max(0, q.at + v.viive - Date.now())); };
const piilotaVeri = (veriId, piiloon) => {
  if (window.squid1369 && typeof window.squid1369.piilotaVeri === 'function') window.squid1369.piilotaVeri(veriId, piiloon);
};
const vapautaViive = (roomIndex) => {
  const v = viivastetyt.get(roomIndex);
  if (!v) return;
  viivastetyt.delete(roomIndex);
  clearTimeout(v.ajastin);
  if (v.veriId) piilotaVeri(v.veriId, false);
  // Ilman uusintaa nähtyä ei toisteta, paitsi alkuun palautettu siirtyy sinne, missä hän oikeasti on.
  if (v.viive === null && !v.palautettu) v.jono = v.jono.filter((q) => !q.nahty);
  if (v.jono.length) ajaViive(v, v.jono[v.jono.length - 1]);
};
const vapautaViiveet = (vainOdottavat = false) => {
  for (const [id, v] of [...viivastetyt]) if (!vainOdottavat || v.viive === null) vapautaViive(id);
};
// Kiinni jääneet näkevät toisensa livenä (omistaja 1.1.2027 05:09): oma kiinni jääminen purkaa viiveet omasta näkymästä.
let omaKiinni = false;
const hahmonPaikka = (roomIndex) => {
  const o = e.getRoomObject(huone, roomIndex, KAT_HAHMOT);
  const l = o && typeof o.getLocation === 'function' ? o.getLocation() : null;
  const d = o && typeof o.getDirection === 'function' ? o.getDirection() : null;
  if (!l || !d) return null;
  return { l: new l.constructor(l.x, l.y, l.z), d: new d.constructor(d.x, d.y, d.z) };
};
const hahmonArvo = (roomIndex, avain) => {
  const o = e.getRoomObject(huone, roomIndex, KAT_HAHMOT);
  return o && o.model && typeof o.model.getValue === 'function' ? o.model.getValue(avain) : undefined;
};
// Istuva ja makaava palaa alkuun samassa asennossa; kesken askeleen ollut seisoo (omistaja 1.1.2027 19:41).
const hahmonAsento = (roomIndex) => {
  const nimi = hahmonArvo(roomIndex, 'figure_posture');
  return nimi && nimi !== 'mv' ? { nimi, arvo: hahmonArvo(roomIndex, 'figure_posture_parameter') || '' } : { nimi: 'std', arvo: '' };
};
let viiveOhi = false;
const ohiViiveen = (aja) => {
  viiveOhi = true;
  try { return aja(); } finally { viiveOhi = false; }
};
const aloitaViive = (roomIndex, nimi) => {
  if (nimi === omaNimi()) {
    omaKiinni = true;
    vapautaViiveet();
  }
  if (omaKiinni) return;
  if (!roomIndex || viivastetyt.has(roomIndex) || !palvelinTila || !palvelinTila.sniperIkkuna) return;
  if (nimi === omaNimi()) return;
  if (!(palvelinTila.pelaajat || []).some((q) => q && q.nimi === nimi)) return;
  const nyt = Date.now();
  const tuoreet = Object.values(viimeLiike.get(roomIndex) || {}).filter((q) => nyt - q.at <= VIIME_LIIKE_MS).sort((a, b) => a.at - b.at);
  const siirto = tuoreet.find((q) => q.alku), asento = tuoreet.find((q) => q.asento), tanssi = tuoreet.find((q) => q.tanssi !== undefined);
  viivastetyt.set(roomIndex, {
    alkaa: nyt + VIIVE_ALKAA_MS, viive: null, elava: vartijanaParvekkeella(),
    alku: siirto ? siirto.alku : hahmonPaikka(roomIndex),
    asento: asento ? asento.asento : hahmonAsento(roomIndex), tanssi: tanssi ? tanssi.tanssi : hahmonArvo(roomIndex, 'figure_dance'),
    jono: tuoreet.map((q) => ({ at: q.at, aja: q.aja, ajastin: 0, nahty: true })),
  });
  const v = viivastetyt.get(roomIndex);
  // Botin kävelyasento tulee vain kävelyn alussa. Jos se oli ennen paljastumista, uusinnassa botti liukuisi seisten.
  if (!asento && hahmonArvo(roomIndex, 'figure_posture') === 'mv') {
    v.jono.unshift({ at: tuoreet.length ? tuoreet[0].at : nyt, aja: () => ohiViiveen(() => e.updateRoomObjectUserPosture(huone, roomIndex, 'mv', '')), ajastin: 0, nahty: true });
  }
  if (!v.elava) v.ajastin = setTimeout(() => { if (viivastetyt.get(roomIndex) === v) palautaAlkuun(roomIndex); }, VIIVE_ALKAA_MS);
};
// Uusintaa odottava näkyy huoneessa liikkeensä alussa: ampujalle osumasta, muille paljastaneen askeleen jälkeen
// (omistaja 1.1.2027 19:46: "näkyy siinä kohtaa kaikille jossa se liike alko"). Kiikarissa hän makaa kaatumispaikassaan.
const palautaAlkutila = (v, roomIndex) => ohiViiveen(() => {
  e.updateRoomObjectUserLocation(huone, roomIndex, v.alku.l, v.alku.l, false, 0, v.alku.d, v.alku.d.x);
  asetaHahmoAsento(roomIndex, v.asento.nimi, v.asento.arvo);
  const tanssi = Number(v.tanssi || 0);
  if (Number(hahmonArvo(roomIndex, 'figure_dance') || 0) !== tanssi && typeof e.updateRoomObjectUserAction === 'function') ohiViiveen(() => e.updateRoomObjectUserAction(huone, roomIndex, 'figure_dance', tanssi));
});
const palautaAlkuun = (roomIndex) => {
  const v = viivastetyt.get(roomIndex);
  if (!v || v.viive !== null) return;
  v.elava = false;
  v.alkaa = 0;
  if (!v.alku || typeof e.updateRoomObjectUserLocation !== 'function') return;
  v.palautettu = true;
  palautaAlkutila(v, roomIndex);
};
const kaynnistaViiveet = (viiveet) => {
  for (const [nimi, ms] of Object.entries(viiveet || {})) {
    const v = viivastetyt.get(haeHahmonObjektiId(nimi));
    if (!v || !Number.isFinite(Number(ms))) continue;
    clearTimeout(v.ajastin);
    v.viive = Math.max(0, Number(ms));
    if (v.alku && v.jono.length && typeof e.updateRoomObjectUserLocation === 'function') palautaAlkutila(v, haeHahmonObjektiId(nimi));
    for (const q of [...v.jono]) ajoitaViive(v, q);
  }
};
const asennaViiveKoukut = () => {
  const koukku = (olio, nimi, tee) => {
    if (!olio || typeof olio[nimi] !== 'function') return;
    const oma = Object.prototype.hasOwnProperty.call(olio, nimi);
    const alku = olio[nimi];
    const uusi = tee(alku);
    olio[nimi] = uusi;
    viiveKoukut.push(() => {
      if (olio[nimi] !== uusi) return;
      if (oma) olio[nimi] = alku; else delete olio[nimi];
    });
  };
  for (const nimi of VIIVE_METODIT) {
    koukku(e, nimi, (alku) => function viiveKoukku(rid, roomIndex, arvo) {
      // Kaatuneen asento tulee pelistä, ei hotellista: se näytetään heti. Oma makuulle meno kuuluu uusintaan (omistaja 1.1.2027 19:41).
      if (!viiveOhi && rid === huone && !(nimi === 'updateRoomObjectUserPosture' && arvo === 'lay' && (roomIndex < 0 || makaavatIndeksit.has(roomIndex)))) {
        const a = [...arguments], aja = () => alku.apply(this, a);
        const siirto = nimi === 'updateRoomObjectUserLocation';
        // Botin siirto tulee joka kuvassa: sen alku on paikka, jossa se on liikkeen paljastuessa.
        let m = viimeLiike.get(roomIndex);
        if (!m) viimeLiike.set(roomIndex, m = {});
        const toiminto = nimi === 'updateRoomObjectUserAction';
        m[toiminto ? nimi + arvo : nimi] = { at: Date.now(), aja, alku: siirto && roomIndex >= 0 && a[2] && a[6] ? { l: a[2], d: a[6] } : null,
          asento: nimi === 'updateRoomObjectUserPosture' ? hahmonAsento(roomIndex) : null, tanssi: toiminto && arvo === 'figure_dance' ? Number(hahmonArvo(roomIndex, arvo) || 0) : undefined };
        if (viivastetyt.size && viivasta(roomIndex, aja)) return true;
      }
      return alku.apply(this, arguments);
    });
  }
  koukku(e.events, 'dispatchEvent', (alku) => function viivePuhe(ev) {
    if (viivastetyt.size && ev && ev.type === 'RSCE_CHAT_EVENT' && !nakeeLivena(ev.objectId) && viivasta(ev.objectId, () => alku.call(this, ev))) return true;
    return alku.apply(this, arguments);
  });
};
const poistaViiveKoukut = () => {
  vapautaViiveet();
  viimeLiike.clear();
  for (const pura of viiveKoukut.splice(0).reverse()) pura();
};
asennaViiveKoukut(); // ensimmäisenä: muut koukut asettuvat tämän päälle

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

const asetaHahmoAsento = (roomIndex, asento, arvo = '') => {
  const aseta = asentoAlku || e.updateRoomObjectUserPosture;
  if (typeof aseta !== 'function') return false;
  try {
    ohiViiveen(() => aseta.call(e, huone, roomIndex, asento, arvo));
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

// Kävelylukko, siirrot ja portti klikkauspakettina (443) piilotettuun esineeseen, ei chattina: hotelli mykistää oikeudettoman pelaajan, joka
// lähettää 6-9 viestiä muutamassa sekunnissa. Silloin squid-kaadu katosi ja kuollut käveli vapaasti, ja squid-43 katosi ja herännyt jäi
// kentälle kierroksen ulkopuolelle (mitattu 2.1.2027).
const haeYhteys = () => {
  const nahty = new Set();
  let loyty = null;
  const etsi = (o, syvyys) => {
    if (!o || loyty || syvyys > 4 || typeof o !== 'object' || nahty.has(o)) return;
    nahty.add(o);
    if (Object.getOwnPropertyDescriptor(o, '_cryptoState')) { loyty = o; return; }
    for (const n of Object.getOwnPropertyNames(o)) {
      const d = Object.getOwnPropertyDescriptor(o, n);
      if (d && !d.get && d.value && typeof d.value === 'object') etsi(d.value, syvyys + 1);
    }
  };
  const d = Object.getOwnPropertyDescriptor(e, '_roomSessionManager');
  etsi(d && d.value, 0);
  return loyty;
};
const lahetaKlikki = (nimi) => {
  const id = AS.klikit && AS.klikit[nimi];
  if (!id) return false;
  try {
    const c = haeYhteys();
    if (!c || typeof c.sendRawPacket !== 'function' || Number(e.activeRoomId) !== huone) return false;
    c.sendRawPacket(443, [id, 0], 'squid-klikki');
    loki.push({ klikki: nimi });
    return true;
  } catch (err) { loki.push({ klikkiVirhe: String(err) }); }
  return false;
};
const lahetaLukko = (kiinni) => lahetaKlikki(kiinni ? 'kiinni' : 'auki') || lahetaPiiloKomento(kiinni ? PIILO_KAADU : PIILO_NOUSE);

const asetaOmaJaa = (lukittu, pakota = false) => {
  const arvo = Boolean(lukittu);
  if (!pakota && arvo === omaJaa) return;
  if (arvo) {
    if (lahetaLukko(true)) omaJaa = true;
  } else {
    lahetaLukko(false);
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
  // Tilasta puuttuva pelaaja on vapaa: muuten klikkaukset ja kävely jäisivät lukkoon, vaikka hahmo nostetaan pystyyn.
  if (synkronoiOma && (omaT || (palvelinTila && Array.isArray(palvelinTila.pelaajat) && omaNimi()))) {
    const makaaNyt = Boolean(omaT && omaT.makaa);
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
    const u = haeHahmoTieto(ud, o.id);
    const nimi = u && u.name ? String(u.name) : '';
    // Ampujan huonekuvassa uhri on pystyssä uusintaan asti, kiikarissa maassa (omistaja 1.1.2027 05:57 ja 19:45).
    if (nimi && makaavatNimet.has(nimi) && !kiikarissaMaassa.has(o.id)) {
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

// ---- Kaukoputki-tähtäin, kohdemerkit, luotijuovat ja kill cam TV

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
const omatOdotettavatLaukaukset = [];
const omatOdotettavatOhilaukaukset = [];
let painallusAuki = false;
let painallusLaji = '';
let painallusKasitelty = false;
let painallusTulos = '';
let omaLaukausAt = -Infinity;
let sniperPainallusOsui = false;
let putkiPainallusOsui = false;
let putkiPainallusValitetty = false;

// Kaukoputken tila (pohja: huoneet/kaukoputki-kierto.js ja huoneet/682.js:255-360)
let putkiCanvas = null;
let putkiTyyli = null;
let putkiPiirtoRaf = 0;
let putkiKierto = null;
let putkiPanAlku = null;
let putkiEdellinen = null;
let putkiKameraKohde = null;
let putkiOliLukittu = false;
let putkiHiiri = { x: 0, y: 0 };
let putkiOmaPiilo = null;
let putkiEscSuljettu = false;
// Itse suljettu kiikari ei aukea ammuntavuoron alkaessa (omistaja 1.1.2027 03:15). Nollautuu, kun sen avaa itse, kierros vaihtuu tai parveke jää.
let putkiSuljettuKasin = false;
let putkiKeskelleAlustettu = false;
let putkiSeina = null;
let putkiKuuntelijatAsennettu = false;
let putki3dOhjain = null;
let putki3dAuki = false;
let putki3dEdHiiri = null;
let tahtaysTallenne = [];
let tahtaysAlkuAt = 0;
let tahtaysViimAt = 0;
let tahtaysOhitettu = null; // viimeinen tallennusvälin takia ohitettu näyte

// Kill cam TV:n tila (pohja: huoneet/1161-tv.js:15)
let killCamKerros = null;
let killCamCanvas = null;
let killCamLaukaus = null;
let killCamRaf = 0;

// Tilastot (ennätykset ja kuolemalaskuri)
let tilastotData = { ennatykset: [], kuolemat: [], ampumiset: [], huone: null, oma: { ms: null, kuolemat: 0, ampumiset: 0 } };

const rad = (a) => (a / 180) * Math.PI;
const samaVektori = (a, b) => a && b && a.x === b.x && a.y === b.y && a.z === b.z;
const haeKillCamTvId = () => {
  const override = (typeof window !== 'undefined' && Number(window.S1369_KILL_CAM_TV_ID)) || 0;
  return override || KILL_CAM_TV_ID;
};
const haeKillCamTvObjekti = () => {
  const id = haeKillCamTvId();
  if (!id) return null;
  try { return e.getRoomObject(huone, id, KAT_LATTIA) || null; } catch (err) { return null; }
};
const haeKanvas = () => {
  try {
    const cv = typeof e.getRoomInstanceRenderingCanvas === 'function' ? e.getRoomInstanceRenderingCanvas(huone, 1) : null;
    return cv && cv.geometry ? cv : null;
  } catch (err) { return null; }
};
// Ulos zoomattuna ja välitasoilla peli piirtää huoneen ikkunaa suuremmalle kankaalle (0,5x: kaksinkertainen) ja kutistaa
// sen tyylillä: kankaan oma skaala on silloin yhä 1. Kerroin muuttaa kankaan pikselit ruudun pikseleiksi (1x ja yli: 1).
// Moottorin ilmoittama skaala ei kelpaa: kaukoputken aikana se palauttaa edelleen ulos zoomatun arvon.
const nakymaKerroin = (cv) => {
  const leveys = Number(cv && (cv._width || cv.width));
  const ikkuna = Number(typeof window !== 'undefined' && window.innerWidth);
  if (!(leveys > 0) || !(ikkuna > 0)) return 1;
  // Pelissä on 31 zoomitasoa (2^(k/6), 0,25-8), ja välitasoilla kutistus on mitä tahansa väliltä 0,25-1 (myös 1,26x:
  // skaala 2, kutistus 0,63). Pyöristys kahden potenssiin vei veren ja luotiviivan hahmon ohi (mitattu 31.12.2026).
  const suhde = ikkuna / leveys;
  return suhde > 0.995 ? 1 : suhde;
};
const haeHuoneInstanssi = () => {
  try { return typeof e.getRoomInstance === 'function' ? e.getRoomInstance(huone) : null; } catch (err) { return null; }
};

const nayttoKierto = (cv, V, x, y, z, piirretty = null) => {
  const p = cv.geometry.getScreenPoint(new V(x, y, z));
  if (piirretty) return [(p.x + piirretty.w / 2) * piirretty.s + piirretty.x, (p.y + piirretty.h / 2) * piirretty.s + piirretty.y];
  const s = cv._scale || cv.scale || 1;
  const w = cv._width || cv.width || 800;
  const h = cv._height || cv.height || 600;
  const ox = Number.isFinite(cv._screenOffsetX) ? cv._screenOffsetX : (cv.screenOffsetX || 0);
  const oy = Number.isFinite(cv._screenOffsetY) ? cv._screenOffsetY : (cv.screenOffsetY || 0);
  return [(p.x + Math.trunc(w / 2)) * s + ox, (p.y + Math.trunc(h / 2)) * s + oy];
};
// Hiiren alla oleva kentän kohta: oikea nappi avaa kiikarin siihen (omistaja 1.1.2027 05:03). null = ei kenttää siinä kohdassa.
const kentanKohta = (px, py) => {
  const cv = haeKanvas();
  const V = cv && cv.geometry.direction && cv.geometry.direction.constructor;
  if (!V || !Number.isFinite(px) || !Number.isFinite(py)) return null;
  try {
    const nk = nakymaKerroin(cv);
    const [o, a, b] = [[10, 20], [20, 20], [10, 30]].map(([x, y]) => nayttoKierto(cv, V, x, y, 0).map((v) => v * nk));
    const ax = (a[0] - o[0]) / 10, ay = (a[1] - o[1]) / 10, bx = (b[0] - o[0]) / 10, by = (b[1] - o[1]) / 10;
    const det = ax * by - ay * bx;
    if (!(Math.abs(det) > 1e-6)) return null;
    const dx = px - o[0], dy = py - o[1];
    const x = 10 + (dx * by - dy * bx) / det, y = 20 + (ax * dy - ay * dx) / det;
    return x >= 1 && x <= 36 && y >= 1 && y <= 56 ? { x, y, z: 0 } : null;
  } catch (err) { return null; }
};
const haePutki3dOhjain = () => {
  if (putki3dOhjain) return putki3dOhjain;
  const mod = typeof window !== 'undefined' ? window.squid1369Putki3d : null;
  if (!mod || typeof mod.luoPutki3dOhjain !== 'function') return null;
  try {
    putki3dOhjain = mod.luoPutki3dOhjain();
    return putki3dOhjain;
  } catch (err) {
    return null;
  }
};
// Kalusteen kuva pelin omista kerroksista koottuna yhdelle kankaalle (nukke 3D-putkeen).
const kokoaKalusteKuva = (o) => {
  const vis = o && o.visualization;
  if (!vis || typeof vis.getSprite !== 'function' || typeof document === 'undefined') return null;
  const osat = [];
  try {
    for (let i = 0; i < (Number(vis.totalSprites) || 0); i++) {
      const sp = vis.getSprite(i);
      if (!sp || sp.visible === false || !sp.texture || sp.alpha === 0 || /shadow|_sd_/.test(String(sp.name || ''))) continue;
      const c = lueTekstuuriKankaaksi(sp.texture);
      if (c && c.width > 0 && c.height > 0) osat.push({ c, x: Number(sp.offsetX) || 0, y: Number(sp.offsetY) || 0, z: Number(sp.relativeDepth) || 0, peili: Boolean(sp.flipH) });
    }
    if (!osat.length) return null;
    osat.sort((a, b) => b.z - a.z);
    const x0 = Math.min(...osat.map((q) => q.x));
    const y0 = Math.min(...osat.map((q) => q.y));
    const ulos = document.createElement('canvas');
    ulos.width = Math.max(...osat.map((q) => q.x + q.c.width)) - x0;
    ulos.height = Math.max(...osat.map((q) => q.y + q.c.height)) - y0;
    const ctx = ulos.getContext('2d');
    if (!ctx) return null;
    for (const q of osat) {
      ctx.save();
      ctx.translate(q.x - x0 + (q.peili ? q.c.width : 0), q.y - y0);
      if (q.peili) ctx.scale(-1, 1);
      ctx.drawImage(q.c, 0, 0);
      ctx.restore();
    }
    return { kanvas: ulos, ax: -x0, ay: -y0 };
  } catch (err) {
    return null;
  } finally {
    for (const q of osat) { try { q.c.width = 0; q.c.height = 0; } catch (err) {} }
  }
};
const PUTKI3D_NUKKE_ID = AS.nukkeId || 1031889;
const PUTKI3D_POIS = /^(xmas14_sand|Yvess5_MKart_Border|bc_block|SG_Hohenheim_MurBle|cine_screen|tv_flat|wf_|tile_|invisible)/;
let putki3dVarasto = null; // hiekka ja kentän kalusteiden kuvat, kootaan kerran vartijalle
// Litteä kaluste näytetään katsojan suunnasta, jos sillä on kaikki neljä suuntaa (vartijafiguurit, vehnä).
// Hotellin oma kamera on suunnassa 135°. Vartijafiguurin kuvat kiertävät peilattuna (ks. 270 - suunta).
const katselukulma = (tyyppi, suunta, kx, ky, x, y) => {
  const suuntima = laskeKulma(x, y, kx, ky);
  if (suuntima === null) return suunta;
  const kierto = Math.round((suuntima - 135) / 90) * 90;
  const kulma = /Figurine/.test(tyyppi) ? suunta + kierto : suunta - kierto;
  return ((kulma % 360) + 360) % 360;
};
// Kuva toisesta suunnasta: esine käännetään, piirretään kankaalle ja palautetaan saman ruudun aikana.
const kokoaKalusteKuvaSuunnasta = (o, kulma) => {
  const d = o.getDirection();
  const cv = haeKanvas();
  if (!d || d.x === kulma || !cv || !cv.geometry || typeof o.setDirection !== 'function' || typeof o.visualization?.update !== 'function') return kokoaKalusteKuva(o);
  const paivita = () => o.visualization.update(cv.geometry, performance.now(), true, false);
  const alku = new d.constructor(d.x, d.y, d.z);
  try {
    o.setDirection(new d.constructor(kulma, d.y, d.z));
    paivita();
    return kokoaKalusteKuva(o);
  } finally {
    o.setDirection(alku);
    paivita();
  }
};
const lueKentanEsineet = (oma = null) => {
  const kuvat = new Map();
  const ulos = [];
  for (const o of e.getRoomObjects(huone, KAT_LATTIA) || []) {
    if (!o || o.id === PUTKI3D_NUKKE_ID || typeof o.getLocation !== 'function' || PUTKI3D_POIS.test(String(o.type || ''))) continue;
    const l = o.getLocation();
    const tyyppi = String(o.type || '');
    const onKelloTaiTausta = o.id === KELLO_ID || (tyyppi === 'habbox_store_linette' && l && Math.round(l.y) === KELLO_RIVI);
    if (!l || l.x < 1 || l.x >= 36 || l.y < 1 || l.y > 56 || (l.z >= 7 && !onKelloTaiTausta)) continue;
    const d = typeof o.getDirection === 'function' ? o.getDirection() : null;
    const sallitut = o.model && typeof o.model.getValue === 'function' ? o.model.getValue('furniture_allowed_directions') : null;
    const kulma = oma && d && Array.isArray(sallitut) && sallitut.length >= 4 ? katselukulma(String(o.type), d.x, oma.x, oma.y, l.x, l.y) : (d ? d.x : 0);
    const avain = `${o.type}|${kulma}|${typeof o.getState === 'function' ? o.getState(0) : 0}`;
    if (!kuvat.has(avain)) kuvat.set(avain, kokoaKalusteKuvaSuunnasta(o, kulma));
    const q = kuvat.get(avain);
    if (q) ulos.push({ avain, id: o.id, tyyppi: String(o.type), suunta: d ? d.x : 0, tila: typeof o.getState === 'function' ? Number(o.getState(0)) || 0 : 0, x: l.x, y: l.y, z: l.z, ...q });
  }
  return ulos;
};
const vapautaPutki3dVarasto = () => {
  const v = putki3dVarasto;
  putki3dVarasto = null;
  if (!v) return;
  for (const c of new Set([v.hiekka, ...v.esineet.map((q) => q.kanvas), ...Object.values(v.seinat || {})])) { if (c) { try { c.width = 0; c.height = 0; } catch (err) {} } }
};
const luePikselit = (kanvas) => {
  const ctx = kanvas && typeof kanvas.getContext === 'function' ? kanvas.getContext('2d') : null;
  return ctx && typeof ctx.getImageData === 'function' ? ctx.getImageData(0, 0, kanvas.width, kanvas.height) : null;
};
const teeKanvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
};
// Hiekkalevyn 2:1-vinoneliö (2x2 ruutua) suoristettuna neliöksi: x oikealle, y alas, kuten huoneen ruudut.
const HIEKKA_PX = 128;
const suoristaHiekka = (h) => {
  let lahde = null;
  try {
    lahde = teeKanvas(h.w, h.h);
    lahde.getContext('2d').drawImage(h.resource, h.x, h.y, h.w, h.h, 0, 0, h.w, h.h);
    const a = luePikselit(lahde);
    const ulos = teeKanvas(HIEKKA_PX, HIEKKA_PX);
    const uctx = ulos.getContext('2d');
    if (!a || !uctx || typeof uctx.createImageData !== 'function') return null;
    const b = uctx.createImageData(HIEKKA_PX, HIEKKA_PX);
    const REUNA = 5; // tumma reunaviiva pois: reunan pikselit otetaan hieman sisempää
    const raja = (v) => Math.min(HIEKKA_PX - REUNA, Math.max(REUNA, v + 0.5));
    for (let y = 0; y < HIEKKA_PX; y++) {
      for (let x = 0; x < HIEKKA_PX; x++) {
        const u = raja(x);
        const v = raja(y);
        const sx = Math.min(h.w - 1, Math.max(0, Math.floor(h.w / 2 + (u - v) / 2)));
        const sy = Math.min(h.h - 1, Math.max(0, Math.floor((u + v) / 4 + 1)));
        const i = (sy * h.w + sx) * 4;
        const j = (y * HIEKKA_PX + x) * 4;
        for (let k = 0; k < 3; k++) b.data[j + k] = a.data[i + k];
        b.data[j + 3] = 255;
      }
    }
    uctx.putImageData(b, 0, 0);
    return ulos;
  } catch (err) {
    return null;
  } finally {
    if (lahde) { lahde.width = 0; lahde.height = 0; }
  }
};
// Maalattu muuripala (4 ruutua leveä) suoristettuna: jokainen pystyrivi siirretään samalle yläreunalle.
const SEINA_TYYPPI = 'SG_Hohenheim_MurBle';
const SEINA_PX_W = 128;
const SEINA_PX_H = 284;
const suoristaSeina = (o) => {
  const q = kokoaKalusteKuva(o);
  if (!q) return null;
  try {
    const a = luePikselit(q.kanvas);
    const ulos = teeKanvas(SEINA_PX_W, SEINA_PX_H);
    const uctx = ulos.getContext('2d');
    if (!a || !uctx || typeof uctx.createImageData !== 'function') return null;
    const b = uctx.createImageData(SEINA_PX_W, SEINA_PX_H);
    const w = q.kanvas.width;
    const h = q.kanvas.height;
    for (let x = 0; x < SEINA_PX_W; x++) {
      // Vasemmassa laidassa on palan tumma syrjä: se jää pois.
      const sx = Math.max(0, w - SEINA_PX_W + x);
      let y0 = 0;
      while (y0 < h && a.data[(y0 * w + sx) * 4 + 3] < 200) y0++;
      for (let y = 0; y < SEINA_PX_H; y++) {
        const i = (Math.min(h - 1, y0 + 2 + y) * w + sx) * 4;
        const j = (y * SEINA_PX_W + x) * 4;
        for (let k = 0; k < 4; k++) b.data[j + k] = a.data[i + k];
      }
    }
    uctx.putImageData(b, 0, 0);
    return ulos;
  } catch (err) {
    return null;
  } finally {
    q.kanvas.width = 0; q.kanvas.height = 0;
  }
};
// Kentän neljä seinää kaukoputkeen, kuvat vasemmalta oikealle kentältä katsottuna. Vastakkaiset sivut (lounge ja
// lähtöpää) saavat saman kuvan: huoneessa niillä ei ole seinää, vain putki piirtää sen.
const lueSeinaKuvat = (oma = null) => {
  const palat = new Map();
  try {
    const vasen = [];
    const taka = [];
    for (const o of e.getRoomObjects(huone, KAT_LATTIA) || []) {
      if (!o || o.type !== SEINA_TYYPPI || typeof o.getLocation !== 'function') continue;
      const l = o.getLocation();
      const d = o.getDirection();
      const tila = typeof o.getState === 'function' ? Number(o.getState(0)) || 0 : 0;
      if (!l || !d || l.z > 1) continue; // ylempi rivi on pelkkää taivasta
      if (d.x === 90 && l.x === 4) {
        vasen.push({ kohta: l.y, tila });
        if (!palat.has(tila)) palat.set(tila, suoristaSeina(o));
      } else if (d.x === 180 && l.y === 4) taka.push({ kohta: l.x, tila });
    }
    // Yksi pala lisää ampujan omaan nurkkaan (ruudut 0..3): hänen muurinsa takapuoli on näkymätön, joten siihen jäisi aukko.
    if (oma && oma.x < 4) taka.push({ kohta: 0, tila: 2 });
    else if (oma && oma.y < 4) vasen.push({ kohta: 0, tila: 2 });
    const kokoa = (lista, peili) => {
      if (!lista.length || lista.some((q) => !palat.get(q.tila))) return null;
      const c = teeKanvas(lista.length * SEINA_PX_W, SEINA_PX_H);
      const ctx = c.getContext('2d');
      lista.forEach((q, i) => {
        ctx.save();
        ctx.translate((i + (peili ? 1 : 0)) * SEINA_PX_W, 0);
        if (peili) ctx.scale(-1, 1); // hotelli piirtää takaseinän palat samoin päin
        ctx.drawImage(palat.get(q.tila), 0, 0);
        ctx.restore();
      });
      return c;
    };
    const v = kokoa(vasen.sort((p, q) => q.kohta - p.kohta), false);
    const t = kokoa(taka.sort((p, q) => p.kohta - q.kohta), true);
    return v && t ? { vasen: v, taka: t } : null;
  } catch (err) {
    return null;
  } finally {
    for (const c of palat.values()) { if (c) { c.width = 0; c.height = 0; } }
  }
};
const luePutki3dKuvat = () => {
  const kuvat = { hiekka: null, nukke: null, esineet: [], seinat: null };
  const oma = lueSijainti();
  const paikka = oma ? `${Math.round(oma.x)},${Math.round(oma.y)}` : '';
  if (putki3dVarasto && putki3dVarasto.paikka !== paikka) vapautaPutki3dVarasto(); // toinen paikka muurilla = toiset suunnat
  if (putki3dVarasto) {
    Object.assign(kuvat, putki3dVarasto);
    try { kuvat.nukke = kokoaKalusteKuva(e.getRoomObject(huone, PUTKI3D_NUKKE_ID, KAT_LATTIA)); } catch (err) {}
    return kuvat;
  }
  try {
    const h = haeHiekkaKuva(haeHuoneInstanssi());
    if (h) {
      kuvat.hiekka = suoristaHiekka(h) || luoHiekkaLaatta(h);
      if (h.luettu) { h.luettu.width = 0; h.luettu.height = 0; }
    }
    kuvat.esineet = lueKentanEsineet(oma);
    kuvat.seinat = lueSeinaKuvat(oma);
    // Seinän kuva voi vielä latautua: puuttuvaa seinää ei jätetä talteen, muuten viljaseinä puuttuisi kiikarista ja telkkarista.
    if (kuvat.hiekka && kuvat.esineet.length && kuvat.seinat) putki3dVarasto = { hiekka: kuvat.hiekka, esineet: kuvat.esineet, seinat: kuvat.seinat, paikka };
    kuvat.nukke = kokoaKalusteKuva(e.getRoomObject(huone, PUTKI3D_NUKKE_ID, KAT_LATTIA));
  } catch (err) {}
  return kuvat;
};
// Kiikarissa ammuttu pysyy maassa myös uusinnan aikana. Vasta kiikarin sulkenut näkee hänet taas pystyssä ja
// kaatumassa luotien kanssa (omistaja 1.1.2027 06:04). Huoneen hahmo -> paikka, jossa hän kaatui.
const kiikarissaMaassa = new Map();
const kirjaaKiikariosuma = (m) => {
  const id = haeHahmonObjektiId(m.kohdeNimi);
  if (!id) return;
  if (m.uusinnassa) { kiikarissaMaassa.delete(id); return; }
  // Uhri itse ja muut kiinni jääneet elävät livenä: heillä kaatunut jää heti maahan eikä odota uusintaa.
  if (!m.heti || omaKiinni || !Number.isFinite(Number(m.x)) || !Number.isFinite(Number(m.y))) return;
  const o = e.getRoomObject(huone, id, KAT_HAHMOT);
  const l = o && typeof o.getLocation === 'function' ? o.getLocation() : null;
  kiikarissaMaassa.set(id, { x: Number(m.x), y: Number(m.y), z: l && Number.isFinite(l.z) ? l.z : 0 });
};
const luePutki3dHahmot = (muuta = null) => {
  const ulos = [];
  const s = istunto();
  const ud = s && s.userDataManager;
  const oma = omaHahmo();
  const omaObjId = oma ? oma.id : -1;
  const nimiKartta = new Map();
  const pelaajaInfoKartta = new Map();
  if (palvelinTila && Array.isArray(palvelinTila.pelaajat)) {
    for (const p of palvelinTila.pelaajat) {
      if (p && p.nimi) {
        const av = String(p.nimi);
        nimiKartta.set(av, Number(p.id) || 0);
        pelaajaInfoKartta.set(av, p);
      }
    }
  }
  for (const o of e.getRoomObjects(huone, KAT_HAHMOT) || []) {
    // Miinus-id on 1369-veri.js:n näkymätön apuhahmo: se ei saa piirtyä pelaajan päälle eikä napata osumaa.
    // Testipelaaja (1369-testi.js) päästetään läpi.
    if (!o || o.type !== 'user' || (o.id < 0 && !onTestiBotti(o.id)) || (o.id === omaObjId && !muuta) || typeof o.getLocation !== 'function') continue;
    const maassa = muuta ? null : kiikarissaMaassa.get(o.id);
    const l = (muuta && muuta.get(o.id)) || maassa || o.getLocation(); // muuta: uusinnassa hahmo on siinä missä laukauksen aikaan
    if (!l || !Number.isFinite(l.x) || !Number.isFinite(l.y)) continue;
    if (l.x >= 36) continue; // lounge on putken seinän takana: ei piirretä eikä voi tähdätä
    if (l.x < 4 || l.y < 4) continue; // muurin takana kulkeva vartija näkyi seinän läpi (omistaja 1.1.2027 03:44)
    const u = haeHahmoTieto(ud, o.id);
    const nimi = u && u.name ? String(u.name) : '';
    const pInfo = pelaajaInfoKartta.get(nimi) || null;
    const d = typeof o.getDirection === 'function' ? o.getDirection() : null;
    const suunta = d && Number.isFinite(d.x) ? ((Math.round(d.x / 45) % 8) + 8) % 8 : 0;
    const posture = o.model && typeof o.model.getValue === 'function' ? String(o.model.getValue('figure_posture') || 'std') : 'std';
    ulos.push({
      objectId: o.id,
      id: nimiKartta.get(nimi) || 0,
      numero: pInfo && Number.isInteger(pInfo.numero) ? pInfo.numero : null,
      vartija: Boolean(pInfo && pInfo.vartija),
      nimi,
      x: Number(l.x),
      y: Number(l.y),
      z: Number.isFinite(Number(l.z)) ? Number(l.z) : 0,
      suunta,
      figure: u && u.figure ? haePeliAsu(nimi, u.figure, u.sex) : '',
      sex: u && u.sex ? String(u.sex) : 'M',
      makaako: Boolean(maassa) || posture === 'lay' || makaavatIndeksit.has(o.id),
      kavelee: !maassa && posture === 'mv',
      istuu: !maassa && posture === 'sit',
      ...((muuta && muuta.get(o.id) && muuta.get(o.id).tila) || {}),
    });
  }
  return ulos;
};
let isoTvId = 0;
const lueIsoTv = () => {
  const tv = window.tv1369, kanvas = tv && typeof tv.nukenKuva === 'function' ? tv.nukenKuva() : null;
  if (!kanvas) return null;
  let o = isoTvId ? e.getRoomObject(huone, isoTvId, KAT_LATTIA) : null;
  if (!o) {
    o = (e.getRoomObjects(huone, KAT_LATTIA) || []).find((q) => q && q.type === 'cine_screen') || null;
    isoTvId = o ? o.id : 0;
  }
  const l = o && o.getLocation(), d = o && typeof o.getDirection === 'function' ? o.getDirection() : null;
  return l ? { kanvas, nro: tv.tila ? tv.tila.piirrot : 0, x: l.x, y: l.y, z: l.z, suunta: d ? d.x : 0 } : null;
};
const putki3dYmparisto = () => ({
  e,
  huone,
  porttiAuki: Boolean(palvelinTila && palvelinTila.porttiAuki),
  kelloAika: lueEsineTila(etsiKello()),
  tv: lueIsoTv(),
});
// Telkkarin uusinta samalla 3D-kiikarilla kuin ampujalla: puu, telkkari, suurennos ja tähtäin ovat samat (omistaja 1.1.2027 05:31).
// q: { ampuja, katse, fov, leveys, korkeus, sade, hahmot: Map(objektin numero -> { x, y, z, tila }), ohitaVeri }. null = 3D ei ole vielä valmis.
let uusinta3d = null;
const avaaUusinta3d = (koko) => {
  const paa = haePutki3dOhjain();
  if (!paa || typeof paa.three !== 'function') return false;
  if (!paa.three()) { paa.esikata(); return false; }
  if (!uusinta3d) uusinta3d = window.squid1369Putki3d.luoPutki3dOhjain({ THREE: paa.three(), piilossa: true });
  return uusinta3d.onAuki() || Boolean(uusinta3d.avaa({ ...koko, kuvat: luePutki3dKuvat() }));
};
const piirraUusinta3d = (q) => {
  const koko = { leveys: q.leveys, korkeus: q.korkeus, sade: q.sade, omaLoc: q.ampuja };
  if (!avaaUusinta3d(koko)) return null;
  if (!uusinta3d.paivita({ ...koko, ...putki3dYmparisto(), nukkeKatsoo: true, katse: q.katse, fov: q.fov, hahmot: luePutki3dHahmot(q.hahmot), ohitaVeri: q.ohitaVeri })) return null;
  return { kanvas: uusinta3d.kanvas(), kohta: uusinta3d.kohta, laatikot: uusinta3d.haeLaatikot(), ms: uusinta3d.haeTila().renderMs };
};
const paivitaPutki3d = () => {
  if (!putki3dAuki || !putki3dOhjain) return null;
  const w = Math.max(1, Number(window.innerWidth) || 800);
  const h = Math.max(1, Number(window.innerHeight) || 600);
  const sade = laskeKaukoputkiSade(w, h);
  const omaLoc = lueSijainti();
  return putki3dOhjain.paivita({
    omaLoc,
    leveys: w,
    korkeus: h,
    sade,
    ...putki3dYmparisto(),
    hahmot: luePutki3dHahmot(),
    nukkeKatsoo: lueEsineTila(e.getRoomObject(huone, NUKKE_ID, KAT_LATTIA)) === 1,
  });
};
const ruudustaHuoneeksi = (sx, sy, tila = null) => {
  if (putki3dAuki && putki3dOhjain && !tila) {
    return putki3dOhjain.ruudustaHuoneeksi(sx, sy);
  }
  const k = putkiKierto;
  const cv = (k && k.cv) || haeKanvas();
  const V = (k && k.V) || (cv && cv.geometry && cv.geometry.direction && cv.geometry.direction.constructor);
  if (!cv || !V || !cv.geometry || typeof cv.geometry.getScreenPoint !== 'function') return null;
  const nk = nakymaKerroin(cv);
  try {
    const pt = tila || piirrettyTila(cv);
    const p0 = nayttoKierto(cv, V, 0, 0, 0, pt);
    const px = nayttoKierto(cv, V, 1, 0, 0, pt);
    const py = nayttoKierto(cv, V, 0, 1, 0, pt);
    const ax = px[0] - p0[0];
    const ay = px[1] - p0[1];
    const bx = py[0] - p0[0];
    const by = py[1] - p0[1];
    const det = ax * by - bx * ay;
    if (!Number.isFinite(det) || Math.abs(det) < 1e-9) return null;
    const dx = sx / nk - p0[0];
    const dy = sy / nk - p0[1];
    const rx = (dx * by - bx * dy) / det;
    const ry = (ax * dy - dx * ay) / det;
    if (!Number.isFinite(rx) || !Number.isFinite(ry)) return null;
    return {
      x: Math.round(rx * 100) / 100,
      y: Math.round(ry * 100) / 100,
    };
  } catch (err) {
    return null;
  }
};
const laukaustenHetket = new Map(); // kohteen nimi -> viimeisimmän häneen ammutun laukauksen hetki nauhalla
const nollaaTahtaysTallenne = () => {
  laukaustenHetket.clear();
  tahtaysTallenne = [];
  tahtaysAlkuAt = 0;
  tahtaysViimAt = 0;
  tahtaysOhitettu = null;
};
// Lähelle taivaanrantaa osuva linja menee palvelimen rajojen yli, ja yksikin sellainen näyte hylkäisi koko tallenteen.
// Piste vedetään katselinjaa pitkin rajalle, joten suunta säilyy.
const rajaaTahtays = (pt, oma) => {
  if (!pt || !oma) return pt;
  let s = 1;
  for (const a of ['x', 'y']) {
    const ero = pt[a] - oma[a];
    if (pt[a] > TAHTAYS_COORD_MAX) s = Math.min(s, (TAHTAYS_COORD_MAX - oma[a]) / ero);
    else if (pt[a] < TAHTAYS_COORD_MIN) s = Math.min(s, (TAHTAYS_COORD_MIN - oma[a]) / ero);
  }
  return s < 1 ? { x: oma.x + (pt.x - oma.x) * s, y: oma.y + (pt.y - oma.y) * s } : pt;
};
const tallennaTahtaysNayte = (nyt = Date.now(), pakota = false) => {
  if (!sniperIkkunaAukiOma()) return;
  if (!tahtaysAlkuAt) tahtaysAlkuAt = nyt;
  const cx = Math.max(1, Number(window.innerWidth) || 800) / 2;
  const cy = Math.max(1, Number(window.innerHeight) || 600) / 2;
  const sx = putkiCanvas ? cx : (hiiriAlustettu ? hiiriX : cx);
  const sy = putkiCanvas ? cy : (hiiriAlustettu ? hiiriY : cy);
  const in3d = putki3dAuki && putki3dOhjain; // seinään tai taivaalle tähdätessä mukana on korkeus
  const pt = rajaaTahtays(in3d ? putki3dOhjain.ruudustaHuoneeksi(sx, sy, true) : ruudustaHuoneeksi(sx, sy), lueSijainti());
  if (!pt) return;
  const f = putki3dAuki && putki3dOhjain && typeof putki3dOhjain.haeFov === 'function' ? putki3dOhjain.haeFov() : 0;
  const nayte = { t: Math.max(0, Math.round(nyt - tahtaysAlkuAt)), x: pt.x, y: pt.y, ...(pt.z > 0.05 ? { z: Math.round(pt.z * 10) / 10 } : {}), ...(f > 0 ? { f: Math.round(f * 10) / 10 } : {}) };
  // Liian tiheä näyte jää odottamaan: nopean rullauksen tai vedon loppu puuttui uusinnasta ja kuva jäi liian kauas (omistaja 1.1.2027 03:06).
  if (!pakota && tahtaysViimAt && (nyt - tahtaysViimAt) < TAHTAYS_VALI_MS) { tahtaysOhitettu = nayte; return; }
  const lisaa = (n) => {
    // Pitkä vuoro ei mahdu: vanhempi puolikas harvennetaan, ettei otoksen alku katoa.
    if (tahtaysTallenne.length >= TAHTAYS_MAX_NAYTE) tahtaysTallenne = tahtaysTallenne.filter((q, i) => i % 2 === 0 || i >= TAHTAYS_MAX_NAYTE / 2);
    tahtaysTallenne.push(n);
  };
  if (tahtaysOhitettu) lisaa(tahtaysOhitettu);
  tahtaysOhitettu = null;
  // Näyte tulee vain liikkeestä: paikallaan pidetty tähtäin ei saa näkyä uusinnassa hitaana liukumana.
  const ed = tahtaysTallenne[tahtaysTallenne.length - 1];
  if (ed && nayte.t - ed.t > 2 * TAHTAYS_VALI_MS) lisaa({ ...ed, t: nayte.t - TAHTAYS_VALI_MS });
  tahtaysViimAt = nyt;
  lisaa(nayte);
};
// Nauha kulkee koko ampumavuoron läpi, myös hutien ja raajaosumien yli: TV näyttää vuoron yhtenä otoksena (omistaja 1.1.2027 03:59).
// Tappoon asti nauhoitettu osa lähtee tapon mukana, ja seuraava pätkä jatkaa siitä.
const aloitaTahtaysTallenne = () => {
  nollaaTahtaysTallenne();
  if (putkiCanvas) tallennaTahtaysNayte(Date.now(), true);
};
const rakennaAmmuViesti = (kohde, kohta = '') => {
  tallennaTahtaysNayte(Date.now(), true);
  const viesti = { t: 'ammu', kohde: String(kohde), ...(kohta ? { kohta } : {}) };
  if (tahtaysTallenne.length > 0) {
    viesti.tahtays = tahtaysTallenne.slice();
    laukaustenHetket.set(viesti.kohde, tahtaysTallenne[tahtaysTallenne.length - 1].t);
  }
  return viesti;
};
// Palvelin vahvisti oman tapon: sitä vanhempi nauha on jo lähetetty.
const lyhennaTahtaysTallenne = (kohdeNimi) => {
  const t = laukaustenHetket.get(String(kohdeNimi));
  if (t === undefined) return;
  laukaustenHetket.delete(String(kohdeNimi));
  tahtaysTallenne = tahtaysTallenne.filter((q) => q.t >= t);
};
const pidaKeskella = (cv, V, k) => {
  if (!cv || !V || !k || !cv.geometry || typeof cv.geometry.getScreenPoint !== 'function') return;
  const w = cv._width || cv.width || 800;
  const h = cv._height || cv.height || 600;
  const [X, Y] = nayttoKierto(cv, V, k.x, k.y, k.z || 0);
  const dx = Math.round(w / 2 - X);
  // Pelaajaan kohdistettaessa keskipiste on kohdekehyksen keskellä, ei jaloissa.
  const nosto = k.pelaaja ? (KOHDE_KEHYS_K * (cv._scale || cv.scale || 1)) / 2 : 0;
  const dy = Math.round(h / 2 + nosto - Y);
  // Moottorin offset on sama kenttä kuin cv._screenOffsetX/Y: siirto lisätään vain kerran (mitattu 31.12.2026).
  if (Number.isFinite(cv._screenOffsetX) && Number.isFinite(cv._screenOffsetY)) {
    cv._screenOffsetX += dx;
    cv._screenOffsetY += dy;
  } else if (typeof e.setRoomInstanceRenderingCanvasOffset === 'function' && typeof e.getRoomInstanceRenderingCanvasOffset === 'function') {
    const o = e.getRoomInstanceRenderingCanvasOffset(huone, 1);
    if (o && typeof o.constructor === 'function') {
      e.setRoomInstanceRenderingCanvasOffset(huone, 1, new o.constructor(o.x + dx, o.y + dy));
    }
  }
};
const putkiKameraSeuranta = (pois_) => {
  try {
    const c = typeof e.getRoomCamera === 'function' ? e.getRoomCamera(huone) : null;
    if (!c) return;
    if (pois_) {
      if (c.targetId !== -1) {
        putkiKameraKohde = c.targetId;
        c.targetId = -1;
      }
    } else if (putkiKameraKohde != null) {
      if (c.targetId === -1) c.targetId = putkiKameraKohde;
      putkiKameraKohde = null;
    }
  } catch (err) {}
};
const putkiSeinat = (nakyvissa, kohdeKierto = putkiKierto) => {
  if (!kohdeKierto) return;
  try {
    const ri = haeHuoneInstanssi();
    if (!ri || typeof ri.getRoomObjectsForCategory !== 'function') return;
    const ro = (ri.getRoomObjectsForCategory(0) || [])[0];
    const v = ro && ro.visualization;
    if (!v || !Array.isArray(v._typeVisibility)) return;
    if (!nakyvissa) {
      if (!kohdeKierto.seinat) kohdeKierto.seinat = { v, alku: v._typeVisibility.slice() };
      v._typeVisibility[1] = false;
      v._typeVisibility[3] = false;
    } else if (kohdeKierto.seinat && kohdeKierto.seinat.v === v) {
      v._typeVisibility = kohdeKierto.seinat.alku;
      kohdeKierto.seinat = null;
    } else return;
    v._visiblePlanes = [];
    v._visiblePlaneSpriteNumbers = [];
  } catch (err) {}
};
// Ampujan oman muurin palat ja patsaat ovat kameran ja kentän välissä: ne piilotetaan kaukoputken ajaksi.
const PUTKI_PEITTAVAT = /^(SG_Hohenheim_MurBle|SG_Yvess5_Figurine1|bc_block_1|habbox_store_linette|bb_counter)$/;
const PUTKI_HIEKKA_TYYPPI = /^xmas14_sand\b/;
const lueTekstuuriKankaaksi = (tex) => {
  try {
    const kuuntelijat = tex && tex.source && tex.source._events && tex.source._events.update;
    const r = [].concat(kuuntelijat || []).map((q) => q && q.context && q.context._renderer).find((q) => q && q.extract && typeof q.extract.canvas === 'function');
    return r ? r.extract.canvas(tex) || null : null;
  } catch (err) { return null; }
};
const haeHiekkaKuva = (ri) => {
  try {
    const lattia = ri && typeof ri.getRoomObjectsForCategory === 'function' ? ri.getRoomObjectsForCategory(10) || [] : [];
    for (const o of lattia) {
      if (!o || !PUTKI_HIEKKA_TYYPPI.test(String(o.type || ''))) continue;
      const vis = o.visualization;
      if (!vis || typeof vis.getSprite !== 'function') continue;
      const maara = Math.max(1, Number(vis.totalSprites) || 4);
      // Alin kerros on pelkkä valkoinen pohja, hiekka on päällimmäisessä: käydään kerrokset ylhäältä alas.
      for (let i = maara - 1; i >= 0; i--) {
        const sp = vis.getSprite(i);
        if (!sp || sp.visible === false || !sp.texture) continue;
        const tex = sp.texture;
        const TexCtor = tex.constructor;
        if (typeof TexCtor !== 'function' || typeof TexCtor.from !== 'function') continue;
        let resource = (tex.source && tex.source.resource) || (tex.baseTexture && tex.baseTexture.resource && tex.baseTexture.resource.source) || null;
        let fr = tex.frame || { x: 0, y: 0, width: tex.width, height: tex.height };
        let luettu = null;
        if (!resource) {
          // Peli vapauttaa kuvan muistista näytönohjaimelle viennin jälkeen: luetaan pikselit takaisin renderöijältä.
          resource = luettu = lueTekstuuriKankaaksi(tex);
          if (!resource) continue;
          fr = { x: 0, y: 0, width: resource.width, height: resource.height };
        }
        const w = Number(fr.width) || 0;
        const h = Number(fr.height) || 0;
        if (w < 16 || h < 16) continue;
        return { tex, TexCtor, resource, luettu, x: Number(fr.x) || 0, y: Number(fr.y) || 0, w, h };
      }
    }
  } catch (err) {}
  return null;
};
const luoHiekkaLaatta = (hiekka) => {
  if (!hiekka || typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  let canvas = null;
  try {
    // Vinoneliön suurin sisälle mahtuva suorakulmio (marginaali reunoista -> ei läpinäkyviä kulmia).
    const cw = Math.max(8, Math.floor(hiekka.w * 0.4));
    const ch = Math.max(8, Math.floor(hiekka.h * 0.4));
    const cx = Math.floor(hiekka.x + (hiekka.w - cw) / 2);
    const cy = Math.floor(hiekka.y + (hiekka.h - ch) / 2);
    canvas = document.createElement('canvas');
    canvas.width = cw * 2;
    canvas.height = ch * 2;
    const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    if (!ctx || typeof ctx.drawImage !== 'function') {
      try { canvas.width = 0; canvas.height = 0; } catch (err) {}
      return null;
    }
    // 2x2 peilattu laatta toistuu saumattomasti molempiin suuntiin.
    ctx.drawImage(hiekka.resource, cx, cy, cw, ch, 0, 0, cw, ch);
    ctx.save();
    ctx.translate(cw * 2, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(hiekka.resource, cx, cy, cw, ch, 0, 0, cw, ch);
    ctx.restore();
    ctx.save();
    ctx.translate(0, ch * 2);
    ctx.scale(1, -1);
    ctx.drawImage(hiekka.resource, cx, cy, cw, ch, 0, 0, cw, ch);
    ctx.restore();
    ctx.save();
    ctx.translate(cw * 2, ch * 2);
    ctx.scale(-1, -1);
    ctx.drawImage(hiekka.resource, cx, cy, cw, ch, 0, 0, cw, ch);
    ctx.restore();
    return canvas;
  } catch (err) {
    if (canvas) { try { canvas.width = 0; canvas.height = 0; } catch (e2) {} }
    return null;
  }
};
const luoHiekkaLattiaTekstuuri = (TexCtor, laatta, w, h) => {
  if (!TexCtor || typeof TexCtor.from !== 'function' || !laatta || w <= 0 || h <= 0) return null;
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  let canvas = null;
  try {
    canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    if (!ctx || typeof ctx.createPattern !== 'function') {
      try { canvas.width = 0; canvas.height = 0; } catch (err) {}
      return null;
    }
    const pat = ctx.createPattern(laatta, 'repeat');
    if (!pat) {
      try { canvas.width = 0; canvas.height = 0; } catch (err) {}
      return null;
    }
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, w, h);
    const tex = TexCtor.from(canvas);
    if (!tex) {
      try { canvas.width = 0; canvas.height = 0; } catch (err) {}
      return null;
    }
    return { canvas, tex, w, h };
  } catch (err) {
    if (canvas) { try { canvas.width = 0; canvas.height = 0; } catch (e2) {} }
    return null;
  }
};
const vapautaHiekkaTekstuuri = (m) => {
  if (!m) return;
  if (m.tex && typeof m.tex.destroy === 'function') {
    try { m.tex.destroy(true); } catch (err) {
      try { m.tex.destroy(); } catch (e2) {}
    }
  }
  m.tex = null;
  if (m.canvas) {
    try { m.canvas.width = 0; m.canvas.height = 0; } catch (err) {}
    m.canvas = null;
  }
};
const putkiHiekkaTaytto = (paalle, kohdeKierto = putkiKierto) => {
  if (!kohdeKierto) return;
  if (!paalle) {
    const tila = kohdeKierto.hiekka;
    if (!tila) return;
    kohdeKierto.hiekka = null;
    for (const entry of tila.tasot) {
      const p = entry.p;
      try {
        if (entry.omaDesc) Object.defineProperty(p, 'planeTexture', entry.omaDesc);
        else delete p.planeTexture;
      } catch (err) {}
      try { p._geometryUpdateId = -1; } catch (err) {}
      if (entry.cached) {
        vapautaHiekkaTekstuuri(entry.cached);
        entry.cached = null;
      }
    }
    if (tila.laatta) {
      try { tila.laatta.width = 0; tila.laatta.height = 0; } catch (err) {}
      tila.laatta = null;
    }
    try {
      if (tila.v) {
        tila.v._visiblePlanes = [];
        tila.v._visiblePlaneSpriteNumbers = [];
      }
    } catch (err) {}
    return;
  }
  if (kohdeKierto.hiekka) return;
  try {
    const ri = haeHuoneInstanssi();
    if (!ri || typeof ri.getRoomObjectsForCategory !== 'function') return;
    const ro = (ri.getRoomObjectsForCategory(0) || [])[0];
    const v = ro && ro.visualization;
    if (!v || !Array.isArray(v._planes)) return;
    const lattiaTasot = v._planes.filter((p) => p && p.type === 2);
    if (!lattiaTasot.length) return;
    const hiekka = haeHiekkaKuva(ri);
    if (!hiekka) return;
    const laatta = luoHiekkaLaatta(hiekka);
    if (hiekka.luettu) { try { hiekka.luettu.width = 0; hiekka.luettu.height = 0; } catch (err) {} }
    if (!laatta) return;
    const tila = { v, laatta, tasot: [] };
    kohdeKierto.hiekka = tila;
    for (const p of lattiaTasot) {
      const omaDesc = Object.getOwnPropertyDescriptor(p, 'planeTexture') || null;
      const entry = { p, omaDesc, cached: null };
      Object.defineProperty(p, 'planeTexture', {
        configurable: true,
        enumerable: true,
        get() {
          const orig = omaDesc && typeof omaDesc.get === 'function' ? omaDesc.get.call(p) : p._planeTexture;
          const w = Math.max(0, Math.round(p._width || (orig && orig.width) || 0));
          const h = Math.max(0, Math.round(p._height || (orig && orig.height) || 0));
          if (w <= 0 || h <= 0) return orig;
          if (entry.cached && entry.cached.w === w && entry.cached.h === h) return entry.cached.tex;
          if (entry.cached) {
            vapautaHiekkaTekstuuri(entry.cached);
            entry.cached = null;
          }
          entry.cached = luoHiekkaLattiaTekstuuri(hiekka.TexCtor, tila.laatta, w, h);
          return entry.cached ? entry.cached.tex : orig;
        },
      });
      p._geometryUpdateId = -1;
      tila.tasot.push(entry);
    }
    v._visiblePlanes = [];
    v._visiblePlaneSpriteNumbers = [];
  } catch (err) {
    putkiHiekkaTaytto(false, kohdeKierto);
  }
};
const peittaaPutken = (o) => {
  // Lattia on jo täytetty hiekalla: hiekkaesineet jättäisivät siihen vain reunaviivansa ja varjonsa.
  if (putkiKierto && putkiKierto.hiekka && PUTKI_HIEKKA_TYYPPI.test(String(o.type || ''))) return true;
  if (!PUTKI_PEITTAVAT.test(String(o.type || '')) || typeof o.getLocation !== 'function') return false;
  const l = o.getLocation();
  return Boolean(l) && (putkiSeina === 'vasen' ? l.x <= 4 : l.y <= 4);
};
const putkiSeinaEsineet = (piiloon, kohdeKierto = putkiKierto) => {
  if (!kohdeKierto) return;
  try {
    const ri = haeHuoneInstanssi();
    if (!ri || typeof ri.getRoomObjectsForCategory !== 'function') return;
    const lattia = ri.getRoomObjectsForCategory(10) || [];
    for (const o of [...(ri.getRoomObjectsForCategory(20) || []), ...lattia]) {
      const m = o && o.model;
      if (!m || typeof m.getValue !== 'function' || typeof m.setValue !== 'function') continue;
      if (piiloon) {
        if (lattia.includes(o) && !peittaaPutken(o)) continue;
        if (!kohdeKierto.alpha.has(o)) kohdeKierto.alpha.set(o, m.getValue('furniture_alpha_multiplier'));
        if (m.getValue('furniture_alpha_multiplier') !== 0) m.setValue('furniture_alpha_multiplier', 0);
      } else if (kohdeKierto.alpha.has(o)) {
        const a = kohdeKierto.alpha.get(o);
        m.setValue('furniture_alpha_multiplier', a == null ? 1 : a);
      }
    }
    if (!piiloon) kohdeKierto.alpha.clear();
  } catch (err) {}
};
const putkiSiirrot = (palauta, kohdeKierto = putkiKierto) => {
  if (!kohdeKierto || !kohdeKierto.V) return;
  try {
    const ri = haeHuoneInstanssi();
    if (!ri || typeof ri.getRoomObjectsForCategory !== 'function') return;
    const V = kohdeKierto.V;
    const dx = kohdeKierto.dTarget;
    const lx = Math.cos(rad(dx));
    const ly = Math.sin(rad(dx));
    for (const u of ri.getRoomObjectsForCategory(10) || []) {
      if (!u || !u.model || typeof u.getLocation !== 'function' || typeof u.setLocation !== 'function') continue;
      const l = u.getLocation();
      const s = kohdeKierto.siirrot.get(u.id);
      const alkup = s && samaVektori(l, s.siirretty) ? s.alkup : { x: l.x, y: l.y, z: l.z };
      if (palauta) {
        if (s && samaVektori(l, s.siirretty)) u.setLocation(new V(alkup.x, alkup.y, alkup.z));
        continue;
      }
      let sx = u.model.getValue('furniture_size_x') || 1;
      let sy = u.model.getValue('furniture_size_y') || 1;
      const q = Math.trunc((Math.trunc(((u.getDirection && u.getDirection().x) || 0) + 45) % 360) / 90);
      if (q === 1 || q === 3) [sx, sy] = [sy, sx];
      if (sx * sy <= 1) { if (s) kohdeKierto.siirrot.delete(u.id); continue; }
      let best = null;
      for (const cx of [alkup.x, alkup.x + sx - 1]) {
        for (const cy of [alkup.y, alkup.y + sy - 1]) {
          const p = cx * lx + cy * ly;
          if (!best || p > best.p + 1e-9) best = { x: cx, y: cy, p };
        }
      }
      const kohde = { x: best.x, y: best.y, z: alkup.z };
      if (samaVektori(kohde, alkup)) { if (s) kohdeKierto.siirrot.delete(u.id); continue; }
      if (!samaVektori(l, kohde)) u.setLocation(new V(kohde.x, kohde.y, kohde.z));
      kohdeKierto.siirrot.set(u.id, { alkup, siirretty: kohde });
    }
    if (palauta) kohdeKierto.siirrot.clear();
  } catch (err) {}
};
const putkiOmaPiiloon = (on) => {
  try {
    const hs = typeof window !== 'undefined' ? window.huoneskriptit : null;
    if (on) {
      const i = omaIndeksi();
      const o = i == null ? null : e.getRoomObject(huone, i, KAT_HAHMOT);
      if (!o || !o.model || putkiOmaPiilo) return;
      if (hs && hs.itse && typeof hs.itse.salli === 'function') {
        try { hs.itse.salli('squid1369 kaukoputki'); } catch (err) {}
      }
      const alkup = o.model.getValue('figure_is_muted') || 0;
      putkiOmaPiilo = { i, o, alkup, hsSallittu: Boolean(hs && hs.itse && typeof hs.itse.salli === 'function') };
      if ((alkup & KAUKOPUTKI_MYKKA_LIPPU) !== KAUKOPUTKI_MYKKA_LIPPU && typeof e.updateRoomObjectUserAction === 'function') {
        e.updateRoomObjectUserAction(huone, i, 'figure_is_muted', alkup | KAUKOPUTKI_MYKKA_LIPPU);
      }
    } else if (putkiOmaPiilo) {
      const p = putkiOmaPiilo;
      putkiOmaPiilo = null;
      if (e.getRoomObject(huone, p.i, KAT_HAHMOT) === p.o && typeof e.updateRoomObjectUserAction === 'function') {
        e.updateRoomObjectUserAction(huone, p.i, 'figure_is_muted', p.alkup);
      }
      if (p.hsSallittu && hs && hs.itse && typeof hs.itse.kiella === 'function') {
        try { hs.itse.kiella(); } catch (err) {}
      }
    }
  } catch (err) {}
};
const haeEnsimmainenMerkittySijainti = () => {
  if (!kohdeIdt.size || !palvelinTila || !Array.isArray(palvelinTila.pelaajat)) return null;
  const s = istunto();
  const ud = s && s.userDataManager;
  if (!ud || typeof ud.getUserDataByIndex !== 'function') return null;
  const nimiJoukkio = new Set();
  for (const p of palvelinTila.pelaajat) {
    if (p && kohdeIdt.has(Number(p.id)) && p.nimi) nimiJoukkio.add(String(p.nimi));
  }
  for (const o of e.getRoomObjects(huone, KAT_HAHMOT) || []) {
    if (!o || o.type !== 'user' || typeof o.getLocation !== 'function') continue;
    const u = ud.getUserDataByIndex(o.id);
    if (u && u.name && nimiJoukkio.has(String(u.name))) {
      const l = o.getLocation();
      if (l && Number.isFinite(l.x) && Number.isFinite(l.y)) {
        return { x: l.x, y: l.y, z: Number.isFinite(l.z) ? l.z : 0, pelaaja: true };
      }
    }
  }
  return null;
};
// Lähellä muuria oleva kohde: katse jää kauemmas samaan suuntaan, jottei kiikari aukea hiekkaan.
const merkitynViereen = (omaLoc) => {
  const m = haeEnsimmainenMerkittySijainti();
  return m ? kohteenViereen(valitseAvauskohta([m], omaLoc) || m, omaLoc) : null;
};
const asetaPutkiKulma = (omaLoc, fokus) => {
  if (!putkiKierto || !putkiKierto.g || !putkiKierto.V) return;
  const k = putkiKierto;
  const g = k.g;
  const V = k.V;
  const muuri = laskeMuuriSuunta(omaLoc ? omaLoc.x : 0, omaLoc ? omaLoc.y : 0);
  putkiSeina = muuri.seina;
  k.dTarget = muuri.directionX;
  const dx = muuri.directionX;
  const dy = k.d0.y;
  g.direction = new V(dx, dy, k.d0.z);
  if (typeof g.setDepthVector === 'function') g.setDepthVector(new V(dx, dy, 5));
  k.cv._effectDirection = new V(dx, dy, k.d0.z);
  g.location = new V(
    k.o.x + k.L * Math.cos(rad(dx + 180)) * Math.cos(rad(dy)),
    k.o.y + k.L * Math.sin(rad(dx + 180)) * Math.cos(rad(dy)),
    k.o.z + k.L * Math.sin(rad(dy)),
  );
  putkiSiirrot(false);
  if (fokus) {
    k.fokus = fokus;
    pidaKeskella(k.cv, V, fokus);
  }
};
const alustaPutkiKierto = (omaLoc, fokus) => {
  const cv = haeKanvas();
  if (!cv || !cv.geometry) return false;
  const g = cv.geometry;
  const d = g.direction;
  const l = g.location;
  const ax = g.directionAxis;
  if (!d || !l || !ax || !ax.z || typeof d.constructor !== 'function') return false;
  const V = d.constructor;
  const t = -l.z / ax.z;
  const o = { x: l.x + ax.x * t, y: l.y + ax.y * t, z: 0 };
  const of0 = (typeof e.getRoomInstanceRenderingCanvasOffset === 'function' && e.getRoomInstanceRenderingCanvasOffset(huone, 1))
    || { x: cv._screenOffsetX || 0, y: cv._screenOffsetY || 0, constructor: Object };
  // Kankaan oma skaala, ei koko näkymän: muuten ulos zoomattu näkymä pienenisi uudelleen putken sulkeutuessa.
  const s0 = cv._scale || cv.scale || 1;
  putkiKierto = {
    cv,
    g,
    V,
    d0: new V(d.x, d.y, d.z),
    l0: new V(l.x, l.y, l.z),
    e0: cv._effectDirection ? new V(cv._effectDirection.x, cv._effectDirection.y, cv._effectDirection.z) : null,
    o,
    L: Math.hypot(l.x - o.x, l.y - o.y, l.z - o.z),
    s0,
    of0: { x: of0.x, y: of0.y, ctor: of0.constructor },
    seinat: null,
    hiekka: null,
    alpha: new Map(),
    siirrot: new Map(),
    fokus: fokus || KAUKOPUTKI_OLETUS_KOHDE,
    dTarget: d.x,
  };
  asetaPutkiKulma(omaLoc, putkiKierto.fokus);
  putkiSeinat(false);
  putkiHiekkaTaytto(true);
  putkiSeinaEsineet(true);
  if (typeof e.setRoomInstanceRenderingCanvasScale === 'function') {
    e.setRoomInstanceRenderingCanvasScale(huone, 1, KAUKOPUTKI_ZOOM / nakymaKerroin(cv), null, null, false, true);
  }
  pidaKeskella(cv, V, putkiKierto.fokus);
  const z = typeof e.getRoomInstanceRenderingCanvasOffset === 'function' ? e.getRoomInstanceRenderingCanvasOffset(huone, 1) : null;
  putkiPanAlku = z ? { x: z.x, y: z.y } : { x: cv._screenOffsetX || 0, y: cv._screenOffsetY || 0 };
  return true;
};
const palautaPutkiKierto = () => {
  if (!putkiKierto) return;
  const k = putkiKierto;
  putkiKierto = null;
  try {
    const V = k.V;
    if (k.g && V) {
      k.g.direction = new V(k.d0.x, k.d0.y, k.d0.z);
      if (typeof k.g.setDepthVector === 'function') k.g.setDepthVector(new V(k.d0.x, k.d0.y, 5));
      k.g.location = new V(k.l0.x, k.l0.y, k.l0.z);
    }
    if (k.cv) k.cv._effectDirection = k.e0 || new V(k.d0.x, k.d0.y, k.d0.z);
  } catch (err) {}
  putkiSiirrot(true, k);
  putkiHiekkaTaytto(false, k);
  putkiSeinat(true, k);
  putkiSeinaEsineet(false, k);
  try {
    if (k.s0 != null && typeof e.setRoomInstanceRenderingCanvasScale === 'function') {
      e.setRoomInstanceRenderingCanvasScale(huone, 1, k.s0, null, null, false, true);
    }
  } catch (err) {}
  try {
    if (typeof e.setRoomInstanceRenderingCanvasOffset === 'function' && k.of0) {
      const Ctor = k.of0.ctor;
      const vec = (typeof Ctor === 'function' && Ctor !== Object) ? new Ctor(k.of0.x, k.of0.y) : { x: k.of0.x, y: k.of0.y };
      e.setRoomInstanceRenderingCanvasOffset(huone, 1, vec);
    }
  } catch (err) {}
  try {
    if (k.cv && k.of0) {
      if (Number.isFinite(k.cv._screenOffsetX)) k.cv._screenOffsetX = k.of0.x;
      if (Number.isFinite(k.cv._screenOffsetY)) k.cv._screenOffsetY = k.of0.y;
    }
  } catch (err) {}
  putkiPanAlku = null;
  putkiSeina = null;
};
// Panoroinnin nollakohta niin, että nykyinen näkymä vastaa hiiren nykyistä paikkaa.
const asetaPutkiPanAlku = (cv) => {
  const o = typeof e.getRoomInstanceRenderingCanvasOffset === 'function' ? e.getRoomInstanceRenderingCanvasOffset(huone, 1) : null;
  const ox = o ? o.x : (cv._screenOffsetX || 0);
  const oy = o ? o.y : (cv._screenOffsetY || 0);
  const w = Math.max(1, Number(window.innerWidth) || 800);
  const h = Math.max(1, Number(window.innerHeight) || 600);
  putkiPanAlku = {
    x: ox - (w / 2 - putkiHiiri.x) * (KAUKOPUTKI_ZOOM / nakymaKerroin(cv)),
    y: oy - (h / 2 - putkiHiiri.y) * (KAUKOPUTKI_ZOOM / nakymaKerroin(cv)),
  };
};
// Kaukoputken keskipiste pysyy kentällä: [x0, y0, x1, y1] = kenttä, maali ja lähtö.
const KAUKOPUTKI_RAJAT = [5, 8, 35, 55];
const rajaaPutkiOffset = (cv, x, y) => {
  const V = putkiKierto && putkiKierto.V;
  if (!cv || !V) return { x, y };
  const s = cv._scale || cv.scale || 1;
  const nk = nakymaKerroin(cv);
  const w = cv._width || cv.width || 800;
  const h = cv._height || cv.height || 600;
  const tila = { s, x, y, w, h };
  const r = ruudustaHuoneeksi((w / 2) * nk, (h / 2) * nk, tila);
  if (!r) return { x, y };
  const rx = Math.max(KAUKOPUTKI_RAJAT[0], Math.min(KAUKOPUTKI_RAJAT[2], r.x));
  const ry = Math.max(KAUKOPUTKI_RAJAT[1], Math.min(KAUKOPUTKI_RAJAT[3], r.y));
  if (rx === r.x && ry === r.y) return { x, y };
  // Kantavektoreista: getScreenPoint palauttaa null kaukana kentästä.
  const p0 = nayttoKierto(cv, V, 0, 0, 0, tila);
  const px = nayttoKierto(cv, V, 1, 0, 0, tila);
  const py = nayttoKierto(cv, V, 0, 1, 0, tila);
  const dx = r.x - rx;
  const dy = r.y - ry;
  return {
    x: x + dx * (px[0] - p0[0]) + dy * (py[0] - p0[0]),
    y: y + dx * (px[1] - p0[1]) + dy * (py[1] - p0[1]),
  };
};
const putkiPanoroi = () => {
  if (!putkiCanvas) return;
  if (putki3dAuki && putki3dOhjain) {
    if (putki3dEdHiiri) {
      const dx = putkiHiiri.x - putki3dEdHiiri.x;
      const dy = putkiHiiri.y - putki3dEdHiiri.y;
      if (dx !== 0 || dy !== 0) {
        putki3dOhjain.panoroi(dx, dy);
      }
    }
    // Siirtymä on käytetty: laskuri takaisin keskelle, ettei sen raja pysäytä kääntöä.
    putkiHiiri = { x: Math.max(1, Number(window.innerWidth) || 800) / 2, y: Math.max(1, Number(window.innerHeight) || 600) / 2 };
    putki3dEdHiiri = { x: putkiHiiri.x, y: putkiHiiri.y };
    pyydaPutkiPiirto(); // kuva piirtyy kerran ruudussa, ei joka hiiren liikkeestä
    return;
  }
  if (!putkiPanAlku) return;
  try {
    putkiKameraSeuranta(true);
    if (typeof e.getRoomInstanceRenderingCanvasOffset !== 'function' || typeof e.setRoomInstanceRenderingCanvasOffset !== 'function') return;
    const o = e.getRoomInstanceRenderingCanvasOffset(huone, 1);
    if (!o) return;
    const w = Math.max(1, Number(window.innerWidth) || 800);
    const h = Math.max(1, Number(window.innerHeight) || 600);
    const k = KAUKOPUTKI_ZOOM / nakymaKerroin(haeKanvas());
    const x0 = putkiPanAlku.x + (w / 2 - putkiHiiri.x) * k;
    const y0 = putkiPanAlku.y + (h / 2 - putkiHiiri.y) * k;
    const { x, y } = rajaaPutkiOffset(haeKanvas(), x0, y0);
    // Reunalla hiiri jää samaan kohtaan, joten takaisin kääntyminen vaikuttaa heti.
    if (x !== x0) putkiHiiri.x = w / 2 - (x - putkiPanAlku.x) / k;
    if (y !== y0) putkiHiiri.y = h / 2 - (y - putkiPanAlku.y) / k;
    if (Math.round(o.x) !== Math.round(x) || Math.round(o.y) !== Math.round(y)) {
      const vec = (typeof o.constructor === 'function' && o.constructor !== Object) ? new o.constructor(x, y) : { x, y };
      e.setRoomInstanceRenderingCanvasOffset(huone, 1, vec);
    }
  } catch (err) {}
};
const putkiLukittu = () => Boolean(putkiCanvas && typeof document !== 'undefined' && document.pointerLockElement === putkiCanvas);
// Nuken silmien kuva telkkarista kiikarin kulmaan: ampuja näkee, kuka jäi kiinni (omistaja 1.1.2027 04:39).
let nukkeRuutu = null;
let nukkeRuutuNro = -1;
const poistaNukkeRuutu = () => {
  if (!nukkeRuutu) return;
  nukkeRuutu.remove();
  nukkeRuutu = null;
  nukkeRuutuNro = -1;
};
const piirraNukkeRuutu = (w, h) => {
  const tv = window.tv1369;
  const kuva = tv && typeof tv.nukenKuva === 'function' ? tv.nukenKuva() : null;
  if (!kuva) { poistaNukkeRuutu(); return; }
  if (!nukkeRuutu) {
    nukkeRuutu = document.createElement('canvas');
    nukkeRuutu.width = kuva.width;
    nukkeRuutu.height = kuva.height;
    nukkeRuutu.setAttribute('data-squid1369', 'nukkeruutu');
    document.body.appendChild(nukkeRuutu);
  }
  const lev = Math.round(Math.max(120, Math.min(360, h > w ? w * 0.4 : (w / 2 - laskeKaukoputkiSade(w, h)) - 40)));
  const tyyli = `position:fixed;right:16px;top:16px;width:${lev}px;z-index:99997;pointer-events:none;border:3px solid ${typeof tv.nukkeKatsoo === 'function' && !tv.nukkeKatsoo() ? '#3ad17a' : '#e8303c'};border-radius:6px;box-sizing:border-box;`;
  if (nukkeRuutu._tyyli !== tyyli) { nukkeRuutu._tyyli = tyyli; nukkeRuutu.style.cssText = tyyli; }
  // Kopio vain, kun telkkari on piirtänyt uuden kuvan.
  const nro = tv.tila ? tv.tila.piirrot : -1;
  if (nro === nukkeRuutuNro && nro >= 0) return;
  nukkeRuutuNro = nro;
  nukkeRuutu.getContext('2d').drawImage(kuva, 0, 0);
};
// Palvelimen tila tulee ammunnassa vain tapahtumista: sekunnit lasketaan itse, muuten ne seisoivat laukaukseen asti (omistaja 1.1.2027 04:44).
// Nuken skannatessa aika ei kulu: 0 = ei sekunteja näkyviin.
const ampumaAikaMs = (nyt) => {
  if (!palvelinTila || palvelinTila.vaihe === 3) return 0;
  return sniperIkkunaLoppuuAt > 0 ? Math.max(0, sniperIkkunaLoppuuAt - nyt) : Number(palvelinTila.ikkunaMs) || 0;
};
const piirraPutkiNyt = () => {
  putkiPiirtoRaf = 0;
  if (!putkiCanvas) return;
  const w = Math.max(1, Number(window.innerWidth) || 800);
  const h = Math.max(1, Number(window.innerHeight) || 600);
  if (putkiCanvas.width !== w) putkiCanvas.width = w;
  if (putkiCanvas.height !== h) putkiCanvas.height = h;
  const ctx = typeof putkiCanvas.getContext === 'function' ? putkiCanvas.getContext('2d') : null;
  if (!ctx) return;
  const nyt = Date.now();
  const jaljellaMs = ampumaAikaMs(nyt);
  const skannaa = sniperIkkunaLoppuuAt > 0 && Boolean(palvelinTila) && palvelinTila.vaihe === 3;
  if (putki3dAuki && putki3dOhjain) {
    paivitaPutki3d();
  }
  const vihje = kiikariVihjeAsti && nyt >= kiikariVihjeAsti ? '' : putki3dAuki ? kaanna(onKosketusnaytto() ? 'Tähtää vetämällä · ammu napauttamalla · zoomaa nipistämällä' : `Ammu klikkaamalla · zoomaa rullalla · autozoom ${autoZoomPaalla() ? 'päällä' : 'pois'} · sulje oikealla napilla`) : undefined;
  if (!kiikariVihjeAsti) kiikariVihjeAsti = nyt + VIHJE_MS;
  const esto = Boolean(vaaraKohdeKohdassa(w / 2, h / 2));
  // Kehys on koko ruudun kokoinen: se piirretään uudelleen vain, kun jokin siinä muuttuu.
  while (lisaajat.length && nyt - lisaajat[0] >= LISAAIKA_NAKYY_MS) lisaajat.shift();
  const kiinniLuku = sniperIkkunaAukiOma() ? kohdeIdt.size : 0;
  const kehys = [w, h, kiinniLuku, Math.ceil(jaljellaMs / 1000), vihje, esto, nyt < vuoroValmisAsti, lisaajat.length ? nyt : 0, skannaa].join('|');
  if (putkiCanvas._kehys !== kehys) {
    putkiCanvas._kehys = kehys;
    piirraKaukoputki(ctx, w, h, jaljellaMs / 1000, vihje, esto);
    if (kiinniLuku > 0) piirraKiinniLuku(ctx, w, h, kiinniLuku);
    if (lisaajat.length || nyt < vuoroValmisAsti || skannaa) piirraVuoronTekstit(ctx, w, h, nyt, skannaa);
  }
  piirraNukkeRuutu(w, h);
  // Joka ruudulla: 200 ms:n tahdissa juokseva kohde oli kuvassa ja osumatarkistuksessa myöhässä.
  if (putki3dAuki) pyydaPutkiPiirto();
  // Kohdemerkit samasta kuvasta kuin hahmot: omassa silmukassaan ne jäivät käännöksessä ruudun jälkeen.
  if (putki3dAuki && efektiCanvas) piirraEfektitNyt(nyt);
};
const pyydaPutkiPiirto = () => {
  if (!putkiPiirtoRaf && putkiCanvas && typeof requestAnimationFrame === 'function') {
    putkiPiirtoRaf = requestAnimationFrame(piirraPutkiNyt);
  }
};
let putkiOsoitinLiikkui = false;
// Zoom on käsin; etäisyyden mukaan säätyvä automaatti on valinta ja muistetaan selaimessa.
const AUTOZOOM_AVAIN = 'squid1369AutoZoom';
// Auto-scope (omistaja 1.1.2027 05:02): päällä kiikari aukeaa nuken kääntyessä ja sulkeutuu vuoron lopussa,
// pois päältä (oletus, omistaja 05:14) se on auki tai kiinni niin kuin ampuja sen jättää.
// Nappi poistettu (omistaja 1.1.2027 19:40): kiikari ei aukea enää itse. Vain testit avaavat sen näin.
const autoScopePaalla = () => {
  try { return window.__squidAutoScopeTesti === true; } catch (err) { return false; }
};
const autoZoomPaalla = () => {
  try { return window.localStorage.getItem(AUTOZOOM_AVAIN) === '1'; } catch (err) { return false; }
};
const vaihdaAutoZoom = () => {
  const arvo = !autoZoomPaalla();
  try { window.localStorage.setItem(AUTOZOOM_AVAIN, arvo ? '1' : '0'); } catch (err) {}
  if (putki3dOhjain && typeof putki3dOhjain.asetaAutoZoom === 'function') putki3dOhjain.asetaAutoZoom(arvo);
  paivitaKiikariNapit();
  pyydaPutkiPiirto();
};
// Kosketus: yksi sormi vetää tähtäintä, lyhyt napautus ampuu, kaksi sormea zoomaa.
const NAPAUTUS_LIIKE_PX = 10;
const NAPAUTUS_MS = 350;
const kosketukset = new Map();
let napautus = null; // {id, x, y, alku}; null = vedettiin tai käytettiin kahta sormea
const sormienVali = () => {
  const [a, b] = [...kosketukset.values()];
  return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
};
const onKosketus = (ev) => Boolean(ev && (ev.pointerType === 'touch' || ev.pointerType === 'pen'));
const kosketusAlas = (ev) => {
  kosketukset.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  napautus = kosketukset.size === 1 ? { id: ev.pointerId, x: ev.clientX, y: ev.clientY, alku: Date.now() } : null;
};
const kosketusLiike = (ev) => {
  const ed = kosketukset.get(ev.pointerId);
  if (!ed) return;
  const vali = sormienVali();
  const dx = ev.clientX - ed.x;
  const dy = ev.clientY - ed.y;
  if (kosketukset.size === 1 && napautus) {
    if (Math.hypot(ev.clientX - napautus.x, ev.clientY - napautus.y) < NAPAUTUS_LIIKE_PX) return; // sormen tärinä ei siirrä tähtäintä
    napautus = null;
  }
  kosketukset.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  if (kosketukset.size >= 2) {
    const uusi = sormienVali();
    if (vali > 0 && uusi > 0 && putki3dOhjain && typeof putki3dOhjain.zoomaaKerroin === 'function') putki3dOhjain.zoomaaKerroin(uusi / vali);
  } else {
    putkiHiiri = { x: putkiHiiri.x + dx, y: putkiHiiri.y + dy };
    putkiPanoroi();
    tallennaTahtaysNayte(Date.now());
  }
  pyydaPutkiPiirto();
};
const kosketusYlos = (ev) => {
  if (!kosketukset.delete(ev.pointerId)) return;
  const n = napautus;
  napautus = null;
  if (ev.type === 'pointerup' && n && n.id === ev.pointerId && Date.now() - n.alku <= NAPAUTUS_MS) ammuPutkesta();
};
// Lukittu hiiri antaa Chromessa joskus yhden valtavan liikkeen: se ei ole kättä, joten näkymä ei saa hypätä.
// Nopea käden liike kasvaa vaiheittain, joten edellinen liike on silloin jo iso.
const HYPPY_PX = 250;
let putkiEdLiike = { d: 0, x: 0, y: 0, hyppy: false };
const onkoHiirenHyppy = (dx, dy) => {
  const d = Math.hypot(dx, dy);
  const ed = putkiEdLiike;
  // Hypyn jälkeen sama suunta = oikea nopea liike, vastakkainen = hypyn paluu.
  const hyppy = d > HYPPY_PX && (ed.hyppy ? dx * ed.x + dy * ed.y < 0 : d > ed.d * 8);
  putkiEdLiike = { d, x: dx, y: dy, hyppy };
  return hyppy;
};
const kasittelePutkiLiike = (ev) => {
  if (!putkiCanvas || !ev) return;
  if (onKosketus(ev)) { kosketusLiike(ev); return; }
  if (onKosketusnaytto()) return; // napin napautuksesta selain tekee myös hiiren liikkeen
  // Selain lähettää samasta liikkeestä sekä pointermoven että mousemoven: lasketaan vain toinen.
  if (ev.type === 'pointermove') putkiOsoitinLiikkui = true;
  else if (ev.type === 'mousemove' && putkiOsoitinLiikkui) return;
  const w = Math.max(1, Number(window.innerWidth) || 800);
  const h = Math.max(1, Number(window.innerHeight) || 600);
  if (putkiLukittu()) {
    if (onkoHiirenHyppy(Number(ev.movementX) || 0, Number(ev.movementY) || 0)) {
      loki.push({ kiikariHyppy: [ev.movementX, ev.movementY], at: Date.now() });
      return;
    }
    putkiHiiri = {
      x: Math.max(-w, Math.min(2 * w, putkiHiiri.x + (Number(ev.movementX) || 0))),
      y: Math.max(-h, Math.min(2 * h, putkiHiiri.y + (Number(ev.movementY) || 0))),
    };
  } else if (Number.isFinite(ev.clientX) && Number.isFinite(ev.clientY)) {
    // Ilman lukitusta liike lasketaan edellisestä kohdasta, ettei näkymä hyppää ensimmäisestä liikkeestä.
    if (putkiEdellinen) {
      putkiHiiri = {
        x: Math.max(-w, Math.min(2 * w, putkiHiiri.x + ev.clientX - putkiEdellinen.x)),
        y: Math.max(-h, Math.min(2 * h, putkiHiiri.y + ev.clientY - putkiEdellinen.y)),
      };
    }
    putkiEdellinen = { x: ev.clientX, y: ev.clientY };
  }
  putkiKeskelleAlustettu = true; // pelaaja tähtää jo itse: kohteen merkintä ei enää siirrä näkymää
  putkiPanoroi();
  tallennaTahtaysNayte(Date.now());
  pyydaPutkiPiirto();
  if (efektiCanvas && !putki3dAuki) piirraEfektitNyt(Date.now());
};
const kasittelePutkiLukko = () => {
  if (putkiLukittu()) {
    putkiOliLukittu = true;
  } else if (putkiOliLukittu) {
    putkiOliLukittu = false;
    // Lukitus irtoaa Esc-napista tai ikkunan vaihdosta: vain Esc on oma sulkeminen.
    if (putkiCanvas && (typeof document.hasFocus !== 'function' || document.hasFocus())) suljePutkiItse();
    else if (putkiCanvas) {
      putkiEscSuljettu = true;
      suljeKaukoputki();
    }
  }
};
// Ilman lukitusta piilossa oleva osoitin pysähtyy ruudun reunaan eikä kiikari enää käänny (omistaja 1.1.2027 03:30).
// Selain hylkää lukituksen itsestään avautuessa ja heti edellisen jälkeen: yritetään uudelleen ja jokaisella klikkauksella.
let putkiLukkoAjastin = 0;
const lukitsePutkiHiiri = () => {
  if (!putkiCanvas || putkiLukittu() || onKosketusnaytto() || typeof putkiCanvas.requestPointerLock !== 'function') return;
  try {
    const p = putkiCanvas.requestPointerLock();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch (err) {}
};
const kasittelePutkiLukkoVirhe = () => {
  if (putkiLukkoAjastin) clearTimeout(putkiLukkoAjastin);
  putkiLukkoAjastin = setTimeout(() => { putkiLukkoAjastin = 0; lukitsePutkiHiiri(); }, 1400);
  // Pointer lock hylättiin (esim. automaattiavaus ilman käyttäjän elettä): pysytään auki hiiriseurannalla.
  putkiOliLukittu = false;
};
// Chatti toimii myös kaukoputkessa: kenttä näkyy putken päällä ja kirjoitus menee siihen ilman klikkausta.
const CHAT_KENTTA = 'input#darkui-chat-input, .nitro-chat-input-container input';
const haeChatKentta = () => (typeof document !== 'undefined' && typeof document.querySelector === 'function' ? document.querySelector(CHAT_KENTTA) : null);
const onTekstikentta = (el) => Boolean(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable));
const pidaChatAktiivisena = (kentta) => {
  if (kentta && document.activeElement !== kentta && typeof kentta.focus === 'function') kentta.focus({ preventScroll: true });
};
const nostaChatPutkenPaalle = () => {
  const kentta = haeChatKentta();
  let palkki = null;
  for (let el = kentta; el && el !== document.body; el = el.parentElement) {
    if (typeof getComputedStyle === 'function' && getComputedStyle(el).position === 'absolute') palkki = el;
  }
  if (palkki && typeof palkki.setAttribute === 'function') palkki.setAttribute('data-squid1369-chat', '1');
};
const laskeChatAlas = () => {
  if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
  document.querySelectorAll('[data-squid1369-chat]').forEach((el) => el.removeAttribute('data-squid1369-chat'));
};
// Itse suljettu kiikari ei aukea enää itsestään, ennen kuin sen avaa itse: Esc ja oikea nappi (omistaja 1.1.2027 05:04).
const suljePutkiItse = () => {
  putkiKasin = false;
  putkiVapaa = false;
  putkiEscSuljettu = true;
  putkiSuljettuKasin = true;
  suljeKaukoputki();
};
const kasittelePutkiNappain = (ev) => {
  if (!putkiCanvas || !ev) return;
  if (typeof ev.key === 'string' && ev.key.length === 1 && ev.key !== ' ' && !ev.ctrlKey && !ev.metaKey && !onTekstikentta(document.activeElement)) {
    pidaChatAktiivisena(haeChatKentta());
  }
  if (ev.key === 'Escape') {
    if (typeof ev.preventDefault === 'function') ev.preventDefault();
    suljePutkiItse();
  }
};
const onOmaLaukaus = (m) => Boolean(m && omaPalvelinId && Number(m.ampujaId) === Number(omaPalvelinId));

const nollaaOmatLaukausTilat = () => {
  omatOdotettavatLaukaukset.length = 0;
  omatOdotettavatOhilaukaukset.length = 0;
};

const nollaaPainallusTilat = () => {
  painallusAuki = false;
  painallusLaji = '';
  painallusKasitelty = false;
  sniperPainallusOsui = false;
  putkiPainallusOsui = false;
  putkiPainallusValitetty = false;
};

const onEnsisijainenPainallus = (ev) => {
  if (!ev) return false;
  if (ev.pointerType === 'touch' || ev.pointerType === 'pen') return true;
  return ev.button == null || ev.button === 0;
};

const onOmaUiKohde = (target) => {
  // Laukaus vain pelikankaalta: chattikenttä, valikot ja ikkunat toimivat normaalisti myös ammunnan aikana.
  const tagi = target && typeof target.tagName === 'string' ? target.tagName.toUpperCase() : '';
  if (tagi && tagi !== 'CANVAS') return true;
  let el = target;
  while (el) {
    if (el === aaniNappi || el === tauluNappi || el === tauluPaneeli || el === ohjeNappi || el === ohjePaneeli || el === tulosNappi) return true;
    el = el.parentNode || null;
  }
  return false;
};

const kulutaOmaLaukaus = (m) => {
  if (!m || m.ampuja !== 'pelaaja' || !onOmaLaukaus(m)) return false;
  const kid = Number(m.kohdeId) || 0;
  const knimi = m.kohdeNimi ? String(m.kohdeNimi) : '';
  const idx = omatOdotettavatLaukaukset.findIndex((o) => (
    (kid && o.kohdeId && o.kohdeId === kid) || (knimi && o.kohdeNimi && o.kohdeNimi === knimi)
  ));
  if (idx < 0) return false;
  omatOdotettavatLaukaukset.splice(idx, 1);
  return true;
};

const kulutaOmaOhilaukaus = (m) => {
  if (!m || !onOmaLaukaus(m)) return false;
  const x = Number(m.x);
  const y = Number(m.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  const idx = omatOdotettavatOhilaukaukset.findIndex((o) => (
    Math.abs(o.x - x) < 0.011 && Math.abs(o.y - y) < 0.011
  ));
  if (idx < 0) return false;
  omatOdotettavatOhilaukaukset.splice(idx, 1);
  return true;
};

const lisaaOhilaukausEfekti = (m) => {
  if (!paalla || !m) return;
  const x = Number(m.x);
  const y = Number(m.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const haku = { ampuja: 'pelaaja', ampujaId: m.ampujaId, ampujaNimi: m.ampujaNimi };
  const o = onOmaLaukaus(m) ? (omaHahmo() || etsiVartijaObjekti(haku)) : etsiVartijaObjekti(haku);
  const l = o && typeof o.getLocation === 'function' ? o.getLocation() : null;
  const ampujaPos = kopioiSijainti(l);
  if (!ampujaPos) return;
  aktiivisetJuovat.push({ ampujaPos: { ...ampujaPos, pelaaja: true }, kohdePos: { x, y, z: Number(m.z) || 0 }, alku: Date.now(), ohi: true, oma: onOmaLaukaus(m) });
  varmistaEfektiSilmukka();
};

// 0 = juuri ammuttu, 1 = voi ampua. Taaksepäin siirtynyt kello ei lukitse asetta.
const latausOsuus = (nyt = Date.now()) => {
  const kulunut = nyt - omaLaukausAt;
  return kulunut < 0 ? 1 : Math.min(1, kulunut / LAUKAUS_VALI_MS);
};
// Kiikarin ristikon alla seisoo joku, jota ei ole merkitty: silloin ei voi ampua (omistaja 1.1.2027 02:21).
const vaaraKohdeKohdassa = (px, py) => {
  if (!sniperIkkunaAukiOma() || osuuKohdeMerkkiin(px, py, piirretytKohdeMerkit)) return null;
  if (putki3dAuki && putki3dOhjain) {
    return osuuKohdeMerkkiin(px, py, typeof putki3dOhjain.haeLaatikot === 'function' ? putki3dOhjain.haeLaatikot().filter((b) => !b.makaako) : []);
  }
  return osuuKohdeMerkkiin(px, py, luePutki3dHahmot().filter((h) => !h.makaako).map((h) => {
    const pt = ruutuKohta(h);
    return pt ? { nimi: h.nimi, objectId: h.objectId, ...laskeKohdeLaatikko(pt.x, pt.y, pt.sk) } : null;
  }));
};
const ammuPisteesta = (px, py, { kaukoputki = false } = {}) => {
  if (latausOsuus() < 1) return 'lataa'; // liian aikainen klikkaus jää pois eikä jää jonoon
  if (kaukoputki && !AMMU_ILMAN_KIIKARIA) {
    paivitaKohdeMerkit();
    if (vaaraKohdeKohdassa(px, py)) return 'lataa';
  }
  omaLaukausAt = Date.now();
  paivitaKohdeMerkit();
  const osuma = osuuKohdeMerkkiin(px, py, piirretytKohdeMerkit);
  if (osuma && osuma.nimi) {
    const kohdeId = Number(osuma.id) || 0;
    const kohdeNimi = String(osuma.nimi);
    lahetaPalvelimelle(rakennaAmmuViesti(kohdeNimi, kaukoputki ? klikkausKohta(osuma, px, py) : ''));
    omatOdotettavatLaukaukset.push({ kohdeId, kohdeNimi });
    lisaaLaukausEfekti({ ampuja: 'pelaaja', ampujaId: omaPalvelinId, kohdeId, kohdeNimi, tahtays: { x: px, y: py } });
    omaLaukausTuntu();
    soitaLaukaus();
    loki.push({ sniperAmmu: kohdeNimi, objectId: osuma.objectId, kaukoputki: Boolean(kaukoputki), anteeksiantava: !kaukoputki });
    return 'osuma';
  }
  const pt = putki3dAuki && putki3dOhjain ? putki3dOhjain.ruudustaHuoneeksi(px, py, true) : ruudustaHuoneeksi(px, py);
  if (pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
    lahetaPalvelimelle({ t: 'ohilaukaus', x: pt.x, y: pt.y });
    omatOdotettavatOhilaukaukset.push({ x: pt.x, y: pt.y });
    lisaaOhilaukausEfekti({ ampujaId: omaPalvelinId, x: pt.x, y: pt.y, z: pt.z });
    omaLaukausTuntu();
    soitaLaukaus();
    loki.push({ sniperOhi: true, x: pt.x, y: pt.y, kaukoputki: Boolean(kaukoputki) });
    return 'ohi';
  }
  soitaLaukaus();
  return 'ohi';
};

const kasittelePutkiKlikki = (ev) => {
  if (!putkiCanvas || !ev) return;
  if (!ev.isTrusted && ev._s1369Test !== true) return;
  if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
  if (typeof ev.stopImmediatePropagation === 'function') ev.stopImmediatePropagation();
  // Oikean napin pointerdownia ei estetä: esto veisi myös mousedownin, joka sulkee kiikarin (kasitteleOikeaNappi).
  if (ev.type === 'pointerdown' && Number(ev.button) === 2) return;
  if (typeof ev.preventDefault === 'function') ev.preventDefault();
  if (ev.type === 'click') {
    if (putkiPainallusOsui) {
      putkiPainallusOsui = false;
      return;
    }
    if (putkiPainallusValitetty) {
      putkiPainallusValitetty = false;
      return;
    }
    return;
  }
  if (ev.type !== 'pointerdown' && ev.type !== 'mousedown') return;
  if (onKosketus(ev)) { if (ev.type === 'pointerdown') kosketusAlas(ev); return; }
  // Rullan painallus ei vaihda automaattizoomia: se tapahtui vahingossa rullatessa (omistaja 1.1.2027 03:43). Vaihto on napissa.
  if (!onEnsisijainenPainallus(ev)) return;
  lukitsePutkiHiiri();
  if (ev.type === 'mousedown' && painallusAuki && painallusLaji === 'pointerdown') return;
  painallusAuki = true;
  painallusLaji = ev.type;
  ammuPutkesta();
};
const ammuPutkesta = () => {
  painallusKasitelty = true;

  const cx = Math.max(1, Number(window.innerWidth) || 800) / 2;
  const cy = Math.max(1, Number(window.innerHeight) || 600) / 2;
  if (!sniperIkkunaAukiOma()) return; // katselu ammunnan ulkopuolella
  // Ammutaan ristikon keskipisteestä.
  const tulos = ammuPisteesta(cx, cy, { kaukoputki: true });
  painallusTulos = tulos;
  putkiPainallusOsui = tulos === 'osuma';
  putkiPainallusValitetty = false;
  if (tulos !== 'ohi' || !AMMU_ILMAN_KIIKARIA) return; // klikkaus kiikarin läpi osuisi huonekuvassa väärään hahmoon

  // Jos keskellä ei ole kohdemerkkiä, välitetään klikkaus alla olevalle kanvakselle (väärä osuma / tyhjä).
  if (typeof document !== 'undefined' && typeof document.elementFromPoint === 'function') {
    const prev = putkiCanvas.style.pointerEvents;
    putkiCanvas.style.pointerEvents = 'none';
    const alla = document.elementFromPoint(cx, cy);
    putkiCanvas.style.pointerEvents = prev || 'auto';
    if (alla && alla !== putkiCanvas && typeof alla.dispatchEvent === 'function') {
      const MouseCtor = typeof MouseEvent === 'function' ? MouseEvent : null;
      if (MouseCtor) {
        try {
          putkiPainallusValitetty = true;
          const kirjoitti = onTekstikentta(document.activeElement) ? document.activeElement : null;
          alla.dispatchEvent(new MouseCtor('click', { bubbles: true, cancelable: true, clientX: cx, clientY: cy, button: 0 }));
          pidaChatAktiivisena(kirjoitti);
        } catch (err) {}
      }
    }
  }
};
const kasittelePutkiRulla = (ev) => {
  if (!putkiCanvas || !putki3dOhjain || typeof putki3dOhjain.zoomaa !== 'function') return;
  if (typeof ev.preventDefault === 'function') ev.preventDefault();
  if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
  putki3dOhjain.zoomaa(ev.deltaMode === 1 ? ev.deltaY * 33 : ev.deltaY);
  paivitaPutki3d();
  tallennaTahtaysNayte(Date.now());
};
const asennaPutkiKuuntelijat = () => {
  if (putkiKuuntelijatAsennettu || typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
  document.addEventListener('pointermove', kasittelePutkiLiike, true);
  document.addEventListener('mousemove', kasittelePutkiLiike, true);
  document.addEventListener('pointerlockchange', kasittelePutkiLukko);
  document.addEventListener('pointerlockerror', kasittelePutkiLukkoVirhe);
  document.addEventListener('keydown', kasittelePutkiNappain, true);
  window.addEventListener('wheel', kasittelePutkiRulla, { capture: true, passive: false });
  document.addEventListener('pointerup', kosketusYlos, true);
  document.addEventListener('pointercancel', kosketusYlos, true);
  putkiKuuntelijatAsennettu = true;
};
const poistaPutkiKuuntelijat = () => {
  if (!putkiKuuntelijatAsennettu || typeof document === 'undefined' || typeof document.removeEventListener !== 'function') return;
  document.removeEventListener('pointermove', kasittelePutkiLiike, true);
  document.removeEventListener('mousemove', kasittelePutkiLiike, true);
  document.removeEventListener('pointerlockchange', kasittelePutkiLukko);
  document.removeEventListener('pointerlockerror', kasittelePutkiLukkoVirhe);
  document.removeEventListener('keydown', kasittelePutkiNappain, true);
  window.removeEventListener('wheel', kasittelePutkiRulla, true);
  document.removeEventListener('pointerup', kosketusYlos, true);
  document.removeEventListener('pointercancel', kosketusYlos, true);
  kosketukset.clear();
  napautus = null;
  putkiKuuntelijatAsennettu = false;
};
const avaaKaukoputki = (kohta = null) => {
  if (!paalla || putkiCanvas || putkiEscSuljettu) return false;
  if (typeof document === 'undefined' || !document.body) return false;
  const omaLoc = lueSijainti();
  if (!omaLoc) return false;
  const ensi = kohta || merkitynViereen(omaLoc);
  const fokus = ensi || valitseAvauskohta(luePutki3dHahmot(), omaLoc) || KAUKOPUTKI_OLETUS_KOHDE;
  putkiKeskelleAlustettu = Boolean(ensi);
  const w = Math.max(1, Number(window.innerWidth) || 800);
  const h = Math.max(1, Number(window.innerHeight) || 600);
  putkiHiiri = { x: w / 2, y: h / 2 };
  putkiEdellinen = hiiriAlustettu ? { x: hiiriX, y: hiiriY } : null;

  putki3dEdHiiri = { x: w / 2, y: h / 2 };
  const ohj3d = haePutki3dOhjain();
  let avattu3d = false;
  if (ohj3d) {
    if (ohj3d.onValmis()) {
      try {
        avattu3d = Boolean(ohj3d.avaa({
          omaLoc,
          fokus,
          leveys: w,
          korkeus: h,
          sade: laskeKaukoputkiSade(w, h),
          kuvat: luePutki3dKuvat(),
        }));
      } catch (err) {
        avattu3d = false;
      }
    } else {
      ohj3d.esikata();
      // Lataus kesken: aukeaa heti sen jälkeen. Kääntyvä varanäkymä vain, jos 3D ei lataudu.
      if (!ohj3d.haeTila().virhe) {
        putkiKeskelleAlustettu = false;
        return false;
      }
    }
  }
  if (avattu3d) {
    putki3dAuki = true;
    if (typeof ohj3d.asetaAutoZoom === 'function') ohj3d.asetaAutoZoom(autoZoomPaalla());
    paivitaPutki3d();
  } else {
    putki3dAuki = false;
    putkiKameraSeuranta(true);
    if (!alustaPutkiKierto(omaLoc, fokus)) {
      putkiKameraSeuranta(false);
      putkiKeskelleAlustettu = false;
      return false;
    }
  }
  putkiSeina = laskeMuuriSuunta(omaLoc.x, omaLoc.y).seina;
  nollaaTahtaysTallenne();

  const c = document.createElement('canvas');
  c.setAttribute('data-squid1369', 'kaukoputki');
  c.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:99994;pointer-events:auto;cursor:none;touch-action:none;';
  if (typeof c.addEventListener === 'function') {
    c.addEventListener('pointerdown', kasittelePutkiKlikki);
    c.addEventListener('mousedown', kasittelePutkiKlikki);
    c.addEventListener('click', kasittelePutkiKlikki);
  }
  document.body.appendChild(c);
  putkiCanvas = c;

  if (document.head && typeof document.head.appendChild === 'function') {
    const st = document.createElement('style');
    st.setAttribute('data-squid1369', 'kaukoputki-tyyli');
    st.textContent = '.kupla-fps-counter{z-index:99999!important}.bubble-container,.nitro-infostand-container,.nitro-infostand{visibility:hidden!important}canvas{cursor:none!important}'
      + '[data-squid1369-chat]{z-index:99995!important;visibility:hidden!important;pointer-events:none!important}'
      + '[data-squid1369-chat] .nitro-chat-input-container,[data-squid1369-chat] .nitro-chat-input-container *{visibility:visible!important;pointer-events:auto!important}';
    document.head.appendChild(st);
    putkiTyyli = st;
  }

  nostaChatPutkenPaalle();
  putkiOmaPiiloon(true);
  asennaPutkiKuuntelijat();
  putkiPanoroi();
  tallennaTahtaysNayte(Date.now(), true);
  piirraPutkiNyt();
  window.hahmoPiilossa = 'kiikari';
  pysaytaKavely();
  loki.push({ kaukoputki: 'auki', seina: putkiSeina, zoom: KAUKOPUTKI_ZOOM });
  lukitsePutkiHiiri();
  return true;
};
// Kiikarin avaus pysäyttää kävelyn (omistaja 1.1.2027 02:27): määränpääksi annetaan seuraava ruutu.
const KAVELY_OTSAKE = 3320; // UNIT_WALK
const PYSAYTYS_VALI_MS = 120;
let pysaytysAjastin = 0;
const askeleenRuutu = (ed, l) => {
  const suunta = (a, b) => (Math.abs(b - a) < 0.02 ? 0 : Math.sign(b - a));
  const sx = suunta(ed.x, l.x), sy = suunta(ed.y, l.y);
  if (!sx && !sy) return null;
  const r = (v, s) => (s > 0 ? Math.ceil(v - 0.01) : s < 0 ? Math.floor(v + 0.01) : Math.round(v));
  // Palvelin on jo ruudussa, johon askel piirtyy, ja hylkää kävelyn sinne: määränpää on sitä seuraava ruutu.
  return { x: r(l.x, sx) + sx, y: r(l.y, sy) + sy };
};
const pysaytaKavely = () => {
  const paikka = () => {
    const o = omaHahmo();
    const l = o && typeof o.getLocation === 'function' ? o.getLocation() : null;
    return l ? { x: Number(l.x), y: Number(l.y) } : null;
  };
  let ed = paikka();
  let paikallaan = 0;
  let annettu = null;
  if (pysaytysAjastin) clearTimeout(pysaytysAjastin);
  const katso = () => {
    pysaytysAjastin = 0;
    const l = paikka();
    if (!putkiCanvas || !ed || !l) return;
    const ruutu = askeleenRuutu(ed, l);
    ed = l;
    paikallaan = ruutu ? 0 : paikallaan + 1;
    if (paikallaan >= 5) return; // seisoo jo
    // Sama määränpää jää voimaan: uusi lähtee vasta, jos kävely jatkuu sen ohi.
    const ohi = annettu && ruutu && ((l.x - annettu.x) * Math.sign(annettu.sx) > 0.1 || (l.y - annettu.y) * Math.sign(annettu.sy) > 0.1);
    if (ruutu && (!annettu || ohi)) {
      annettu = { ...ruutu, sx: ruutu.x - l.x, sy: ruutu.y - l.y };
      const c = yhteys();
      const Ctor = haeLahettavaLuokka(c, KAVELY_OTSAKE);
      try { if (typeof Ctor === 'function') c.send(new Ctor(ruutu.x, ruutu.y)); } catch (err) {}
    }
    pysaytysAjastin = setTimeout(katso, PYSAYTYS_VALI_MS);
  };
  pysaytysAjastin = setTimeout(katso, PYSAYTYS_VALI_MS);
};
const poistaPiiloLippu = () => { if (window.hahmoPiilossa === 'kiikari') delete window.hahmoPiilossa; };
const suljeKaukoputki = () => {
  poistaNukkeRuutu();
  if (putkiLukkoAjastin) { clearTimeout(putkiLukkoAjastin); putkiLukkoAjastin = 0; }
  poistaPiiloLippu();
  if (putkiPiirtoRaf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(putkiPiirtoRaf);
  putkiPiirtoRaf = 0;
  poistaPutkiKuuntelijat();
  const c = putkiCanvas;
  putkiCanvas = null;
  if (c) {
    try {
      if (typeof document !== 'undefined' && document.pointerLockElement === c && typeof document.exitPointerLock === 'function') {
        document.exitPointerLock();
      }
    } catch (err) {}
    if (typeof c.removeEventListener === 'function') {
      c.removeEventListener('pointerdown', kasittelePutkiKlikki);
      c.removeEventListener('mousedown', kasittelePutkiKlikki);
      c.removeEventListener('click', kasittelePutkiKlikki);
    }
    try { c.width = 0; c.height = 0; } catch (err) {}
    if (typeof c.remove === 'function') c.remove();
    else if (c.parentNode && typeof c.parentNode.removeChild === 'function') c.parentNode.removeChild(c);
  }
  laskeChatAlas();
  putkiOliLukittu = false;
  putkiPainallusOsui = false;
  putkiPainallusValitetty = false;
  nollaaTahtaysTallenne();
  if (putkiTyyli) {
    if (typeof putkiTyyli.remove === 'function') putkiTyyli.remove();
    else if (putkiTyyli.parentNode && typeof putkiTyyli.parentNode.removeChild === 'function') putkiTyyli.parentNode.removeChild(putkiTyyli);
    putkiTyyli = null;
  }
  putkiOmaPiiloon(false);
  if (putki3dAuki && putki3dOhjain) {
    try { putki3dOhjain.sulje(); } catch (err) {}
    putki3dAuki = false;
    putki3dEdHiiri = null;
  }
  palautaPutkiKierto();
  putkiKameraSeuranta(false);
  putkiKeskelleAlustettu = false;
};

// Kill cam TV: delegated to huoneet/1369-tv.js (window.tv1369).
const poistaKillCam = () => {
  if (killCamRaf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(killCamRaf);
  killCamRaf = 0;
  killCamLaukaus = null;
  if (killCamCanvas) {
    try { killCamCanvas.width = 0; killCamCanvas.height = 0; } catch (err) {}
    killCamCanvas = null;
  }
  if (killCamKerros) {
    if (typeof killCamKerros.remove === 'function') killCamKerros.remove();
    else if (killCamKerros.parentNode && typeof killCamKerros.parentNode.removeChild === 'function') killCamKerros.parentNode.removeChild(killCamKerros);
    killCamKerros = null;
  }
  // window.tv1369 on oma skriptinsä: moottori käynnistää ja purkaa sen. Jos peli purkaa sen, TV jää pimeäksi.
};
const haeHahmonObjektiId = (nimi) => {
  const s = istunto();
  const ud = s && s.userDataManager;
  if (!nimi || !e || typeof e.getRoomObjects !== 'function') return null;
  for (const o of e.getRoomObjects(HUONE, KAT_HAHMOT) || []) {
    if (!o || o.type !== 'user') continue;
    const u = ud ? haeHahmoTieto(ud, o.id) : null;
    if (u && String(u.name) === String(nimi)) return o.id;
  }
  return null;
};
const naytaKillCamLaukaus = (m, keraa = null) => {
  if (!paalla || !m || m.ohi || m.heti || m.uusinnassa) return; // salatun laukauksen uusinta tulee 'uusinnat'-viestissä
  const onPieniTv = Boolean(haeKillCamTvObjekti());
  let onIsoTv = false;
  if (!onPieniTv && e && typeof e.getRoomObjects === 'function') {
    try {
      const objs = e.getRoomObjects(HUONE, 10) || [];
      onIsoTv = objs.some((o) => o && o.type === 'cine_screen');
    } catch (err) {
      onIsoTv = false;
    }
  }
  if (!onPieniTv && !onIsoTv) return;
  let ax = 0;
  let ay = 0;
  const sniperit = Array.isArray(m.sniperit) ? m.sniperit.slice() : [];
  const ampObj = m.ampuja === 'pelaaja'
    ? etsiVartijaObjekti(m)
    : (sniperit.length && e && typeof e.getRoomObject === 'function' ? e.getRoomObject(HUONE, sniperit[0], 10) : null);
  if (ampObj && typeof ampObj.getLocation === 'function') {
    const l = ampObj.getLocation();
    if (l && Number.isFinite(l.x) && Number.isFinite(l.y)) { ax = l.x; ay = l.y; }
  }
  const laukaus = {
    alku: Date.now(),
    ampuja: m.ampuja,
    ampujaId: m.ampujaId,
    ampujaObjId: m.ampuja === 'pelaaja' ? haeHahmonObjektiId(m.ampujaNimi) : null,
    ampujaNimi: m.ampujaNimi || 'Guard',
    ampujaNumero: Number.isInteger(m.ampujaNumero) ? m.ampujaNumero : null,
    sniperit,
    kohdeId: haeHahmonObjektiId(m.kohdeNimi), // televisio etsii hahmon huoneesta, palvelimen numero on eri
    kohdePalvId: Number.isInteger(m.kohdeId) ? m.kohdeId : null,
    kohdeNimi: m.kohdeNimi || 'Player',
    kohdeNumero: Number.isInteger(m.kohdeNumero) ? m.kohdeNumero : null,
    ax,
    ay,
    kx: Number(m.x) || 0,
    ky: Number(m.y) || 0,
    ohi: Boolean(m.ohi),
    makasi: Boolean(m.makasi),
    veriId: Number.isInteger(m.veriId) ? m.veriId : null,
    kohta: m.kohta || null, // paa, vartalo, kasi tai jalka
    kd: Number.isFinite(Number(m.d)) ? Number(m.d) : null, // uhrin katse laukauksen hetkellä
    uusinta: m.uusinta && Array.isArray(m.uusinta.tahtays) ? m.uusinta : null,
  };
  merkitytHahmot.delete(laukaus.kohdeId);
  laukaus.merkityt = [...merkitytHahmot]; // TV näyttää samat merkit kuin ampujan kiikari
  if (keraa) {
    keraa.push(laukaus);
    return;
  }
  // Ampuja on kiikarissa vuoronsa ajan eikä näe telkkaria: uusinnat alkavat vasta vuoron loputtua (omistaja 1.1.2027 03:24).
  if (m.ampuja === 'pelaaja' && palvelinTila && palvelinTila.sniperIkkuna) {
    odottavatUusinnat.push(laukaus);
    return;
  }
  toistaLaukaus(laukaus);
};
const odottavatUusinnat = [];
const merkitytHahmot = new Set(); // tällä punaisella liikkuneet, joita ei ole vielä ammuttu (huoneen hahmojen numerot)
const toistaOdottavat = () => {
  for (const laukaus of jarjestaUusinnat(odottavatUusinnat.splice(0))) toistaLaukaus(laukaus);
};
const toistaLaukaus = (laukaus) => {
  const tvApi = typeof window !== 'undefined' ? window.tv1369 : null;
  if (tvApi && typeof tvApi.naytaLaukaus === 'function') {
    if (typeof tvApi.asetaTv === 'function') tvApi.asetaTv({ id: haeKillCamTvId(), ruutu: KILL_CAM_TV_RUUTU });
    tvApi.naytaLaukaus(laukaus);
  }
};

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
  if (!paalla || omaMakaa || !palvelinTila || !palvelinTila.sniperIkkuna) return false;
  const omaT = omaPalvelinTila();
  const omaLoc = lueSijainti();
  return Boolean(omaT && omaT.vartija && omaLoc && ampujaPaikalla(omaLoc));
};

const vartijanaParvekkeella = () => {
  if (!paalla || omaMakaa || !palvelinTila) return false;
  const omaT = omaPalvelinTila();
  const omaLoc = lueSijainti();
  return Boolean(omaT && omaT.vartija && omaLoc && ampujaPaikalla(omaLoc));
};

// Oikea nappi avaa ja sulkee kaukoputken milloin vain; ampua voi vain sniperi-ikkunan aikana.
let putkiKasin = false;
// !scope: kaukoputken kokeilu mistä tahansa ja ilman vartijan paikkaa. Vain oma näkymä, ampua ei voi.
let putkiVapaa = false;
let putkiVapaaOdottaa = false; // 3D-näkymä latautuu: aukeaa heti kun se on valmis
const putkiSallittu = () => vartijanaParvekkeella() || Boolean(putkiVapaa && paalla && !omaMakaa && lueSijainti());
const avaaPutkiKasin = (kohta = null) => {
  putkiSuljettuKasin = false;
  putkiEscSuljettu = false;
  // Ennen avausta: ensimmäinen piirto tarkistaa tämän ja sulki ammunnan jälkeen avatun kiikarin samalla hetkellä (1.1.2027).
  putkiKasin = true;
  const auki = Boolean(avaaKaukoputki(kohta));
  putkiKasin = auki; // itse avattu pysyy auki, kunnes sen itse sulkee (omistaja 1.1.2027 04:39)
  if (auki) putkiKeskelleAlustettu = true;
  return auki;
};
const vaihdaVapaaPutki = () => {
  if (putkiCanvas || putkiVapaaOdottaa) {
    putkiVapaa = false;
    putkiVapaaOdottaa = false;
    putkiKasin = false;
    putkiEscSuljettu = true;
    suljeKaukoputki();
    return;
  }
  putkiVapaa = true;
  putkiVapaaOdottaa = !avaaPutkiKasin();
};
// Kallo tai hahmo hiiren alla: kiikari aukeaa häneen, ei kenttään hänen takanaan (omistaja 1.1.2027 05:12). Muuten kentän kohta.
const klikatunKohta = (px, py) => {
  const KLIKKAUS_YLIN_Z = 1.75; // kallo on pään yllä: sitä klikattaessa tähdätään päähän
  const kallot = paivitaKohdeMerkit().map((m) => {
    const p = kallonPikseli(m), lev = Math.max(m.w, KALLO[0].length * p), ylos = (KALLO.length + 3) * p;
    return { objectId: m.objectId, x: m.x + m.w / 2 - lev / 2, y: m.y - ylos, w: lev, h: m.h + ylos };
  });
  const hahmot = luePutki3dHahmot();
  const laatikot = hahmot.map((h) => { const q = ruutuKohta(h); return q && { objectId: h.objectId, ...laskeKohdeLaatikko(q.x, q.y, q.sk) }; });
  const osuma = osuuKohdeMerkkiin(px, py, kallot) || osuuKohdeMerkkiin(px, py, laatikot);
  const h = osuma && hahmot.find((q) => q.objectId === osuma.objectId);
  if (!h) return kentanKohta(px, py);
  // Tähtäin juuri klikattuun kohtaan, pää on pää (omistaja 1.1.2027 19:39). Huoneen kuvassa ruudun korkeus on 32 px.
  const jalat = ruutuKohta(h), ylos = (jalat.y - py) / (32 * jalat.sk);
  return { x: h.x, y: h.y, z: (h.z || 0) + (h.makaako ? 0.25 : Math.max(0.15, Math.min(KLIKKAUS_YLIN_Z, ylos))), tarkka: true };
};
const kasitteleOikeaNappi = (ev) => {
  if (!ev || (ev.isTrusted === false && ev._s1369Test !== true) || onKosketusnaytto()) return;
  if (ev.type !== 'contextmenu' && Number(ev.button) !== 2) return;
  // Auki oleva kiikari sulkeutuu aina oikeasta napista, vaikka vartijan paikka olisi jo mennyt.
  if (!putkiCanvas && (!putkiSallittu() || onOmaUiKohde(ev.target))) return;
  if (typeof ev.preventDefault === 'function') ev.preventDefault();
  if (typeof ev.stopImmediatePropagation === 'function') ev.stopImmediatePropagation();
  if (ev.type !== 'mousedown') return;
  if (putkiCanvas) {
    putkiKasin = false;
    putkiEscSuljettu = true;
    putkiSuljettuKasin = true;
    suljeKaukoputki();
    return;
  }
  avaaPutkiKasin(klikatunKohta(Number(ev.clientX), Number(ev.clientY)));
};

// Kosketusnäytöllä ei ole oikeaa nappia: kiikari avataan ja suljetaan napista. Hiirellä napit näkyvät muurilla,
// kun kiikari on kiinni (auki ollessa osoitin on lukittu).
let kiikariNapit = null;
// Ennen 1.1.2027 06:45 versiot jättivät napit ruudulle päivittyessään: ne poistetaan käynnistyksessä ja pois()-kutsussa.
const poistaKiikariNapit = () => {
  kiikariNapit = null;
  if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
  for (const el of document.querySelectorAll('[data-squid1369="kiikarinapit"]')) el.remove();
};
poistaKiikariNapit();
const paivitaKiikariNapit = () => {
  if (typeof document === 'undefined' || !document.body) return;
  const kosketus = onKosketusnaytto();
  // Vain vartijan asussa (omistaja 1.1.2027 06:43). Kosketuksella auki olevan kiikarin saa silti aina kiinni.
  const omaT = omaPalvelinTila();
  if (!putkiSallittu() || (!kosketus && putkiCanvas) || (!(omaT && omaT.vartija) && !putkiCanvas)) {
    if (kiikariNapit) { kiikariNapit.laatikko.remove(); kiikariNapit = null; }
    return;
  }
  if (!kiikariNapit) {
    const laatikko = document.createElement('div');
    laatikko.setAttribute('data-squid1369', 'kiikarinapit');
    laatikko.style.cssText = 'position:fixed;right:12px;top:50%;z-index:99997;display:flex;flex-direction:column;gap:10px;';
    const tee = (fn) => {
      const n = document.createElement('button');
      n.type = 'button';
      n.style.cssText = 'min-width:76px;height:48px;padding:0 12px;border:2px solid #9aa4b2;border-radius:10px;background:rgba(16,18,24,.96);color:#fff;font:700 14px sans-serif;touch-action:manipulation;';
      n.addEventListener('click', (ev) => { ev.stopPropagation(); fn(); });
      laatikko.appendChild(n);
      return n;
    };
    const avaa = tee(() => {
      if (putkiCanvas) {
        putkiKasin = false;
        putkiVapaa = false;
        putkiEscSuljettu = true;
        putkiSuljettuKasin = true;
        suljeKaukoputki();
      } else {
        avaaPutkiKasin();
      }
      paivitaKiikariNapit();
    });
    const auto = tee(vaihdaAutoZoom);
    document.body.appendChild(laatikko);
    kiikariNapit = { laatikko, avaa, auto };
  }
  // Pystyssä linssi täyttää leveyden: napit sen yläpuolelle. Vaakana ne mahtuvat linssin viereen.
  const ylos = putkiCanvas && window.innerHeight > window.innerWidth;
  Object.assign(kiikariNapit.laatikko.style, ylos
    ? { left: '50%', right: 'auto', top: `${Math.max(8, Math.round(window.innerHeight / 2 - laskeKaukoputkiSade(window.innerWidth, window.innerHeight) - 62))}px`, transform: 'translateX(-50%)', flexDirection: 'row' }
    : { left: 'auto', right: '12px', top: '50%', transform: 'none', flexDirection: 'column' });
  kiikariNapit.avaa.textContent = putkiCanvas ? kaanna('Sulje') : kaanna('Kiikari') + (kosketus ? '' : ' (M2)');
  kiikariNapit.auto.textContent = kaanna(autoZoomPaalla() ? 'Autozoom: päällä' : 'Autozoom: pois');
  kiikariNapit.auto.style.display = !kosketus || (putkiCanvas && putki3dAuki) ? '' : 'none';
};

// Jokaisesta taposta näkyy vihreä +1 s kellon vieressä (omistaja 1.1.2027 04:33).
const LISAAIKA_NAKYY_MS = 1100;
const lisaajat = []; // tappojen hetket
// Kun viimeinen kohde kaatuu, vuoro päättyy heti: kiikari jää hetkeksi auki ja kertoo miksi, ettei aika näytä loppuneen kesken.
const VUORO_VALMIS_MS = 1500;
let vuoroValmisAsti = 0;
let viimTappoAt = 0;
const livenaNahdyt = new Set();
let vuoroAlkoiAt = 0;
// Kiinni jääneet, joita ei ole vielä ammuttu: kallo ja luku linssin yläosassa, vain ampujalle (omistaja 1.1.2027 05:55).
const piirraKiinniLuku = (ctx, w, h, maara) => {
  const p = 3, lev = KALLO[0].length * p, teksti = String(maara);
  ctx.save();
  ctx.font = '800 30px sans-serif';
  ctx.textAlign = 'left';
  const koko = lev + 8 + (typeof ctx.measureText === 'function' ? ctx.measureText(teksti).width : 17);
  const x0 = Math.round(w / 2 - koko / 2);
  const y0 = Math.round(h / 2 - laskeKaukoputkiSade(w, h) * 0.86);
  piirraKallo(ctx, x0, y0, p);
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(0,0,0,0.75)';
  if (typeof ctx.strokeText === 'function') ctx.strokeText(teksti, x0 + lev + 8, y0 + 26);
  ctx.fillStyle = '#ff3b46';
  ctx.fillText(teksti, x0 + lev + 8, y0 + 26);
  ctx.restore();
};
const piirraVuoronTekstit = (ctx, w, h, nyt, skannaa = false) => {
  const y = h / 2 + laskeKaukoputkiSade(w, h) + 28;
  ctx.save();
  ctx.textAlign = 'left';
  ctx.font = '700 16px sans-serif';
  // "Nukke katsoo" on keskellä samalla rivillä: lisäaika alkaa vasta sen jälkeen, kielen pituuden mukaan.
  const lisaX = w / 2 + (skannaa && typeof ctx.measureText === 'function' ? Math.max(26, ctx.measureText(NUKKE_KATSOO).width / 2 + 12) : 26);
  ctx.font = '800 22px sans-serif';
  for (const alku of lisaajat) {
    const u = (nyt - alku) / LISAAIKA_NAKYY_MS;
    ctx.globalAlpha = Math.max(0, Math.min(1, 2 - 2 * u));
    ctx.fillStyle = '#5dff8f';
    ctx.fillText('+1 s', lisaX, y + 2 - 22 * u);
  }
  if (skannaa) {
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    ctx.font = '700 16px sans-serif';
    ctx.fillStyle = '#ffb3b8';
    ctx.fillText(NUKKE_KATSOO, w / 2, y);
  }
  if (nyt < vuoroValmisAsti) {
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    ctx.font = '800 24px sans-serif';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    const ty = h / 2 - laskeKaukoputkiSade(w, h) * 0.45;
    if (typeof ctx.strokeText === 'function') ctx.strokeText(kaanna('Kaikki kohteet kaatuivat'), w / 2, ty);
    ctx.fillStyle = '#5dff8f';
    ctx.fillText(kaanna('Kaikki kohteet kaatuivat'), w / 2, ty);
  }
  ctx.restore();
};
// Muut näkevät piipun muurin luukusta, kun kiikari on auki (omistaja 1.1.2027 05:16).
let kiikariIlmoitettuAt = 0;
const ilmoitaKiikari = (nyt = Date.now()) => {
  const t = omaPalvelinTila();
  if (!t || !t.vartija || typeof t.kiikari !== 'boolean' || t.kiikari === Boolean(putkiCanvas) || Math.abs(nyt - kiikariIlmoitettuAt) < 400) return;
  kiikariIlmoitettuAt = nyt;
  lahetaPalvelimelle({ t: 'kiikari', auki: Boolean(putkiCanvas) });
};
let piiputAvain = '';
const paivitaPiiput = () => {
  const avain = ((palvelinTila && palvelinTila.pelaajat) || []).filter((p) => p && p.kiikari).map((p) => p.x + ',' + p.y).join(';');
  if (avain === piiputAvain) return;
  piiputAvain = avain;
  if (window.squidMuuri && typeof window.squidMuuri.paivita === 'function') window.squidMuuri.paivita();
};
const synkronoiKaukoputki = () => {
  synkronoiKaukoputkiTila();
  ilmoitaKiikari();
  paivitaKiikariNapit();
};
const synkronoiKaukoputkiTila = () => {
  if (putkiSallittu()) {
    const ohj3d = haePutki3dOhjain();
    if (ohj3d) {
      if (!ohj3d.onValmis()) ohj3d.esikata();
      if (!putki3dVarasto) luePutki3dKuvat();
      if (!putki3dAuki && typeof ohj3d.lammita === 'function') ohj3d.lammita(e, huone, () => luePutki3dHahmot(), lueSijainti());
    }
  }
  if (putkiKasin && !putkiCanvas) putkiKasin = false;
  if (putkiVapaaOdottaa && putkiSallittu() && avaaPutkiKasin()) putkiVapaaOdottaa = false;
  if (putkiKasin && !sniperIkkunaAukiOma() && putkiSallittu()) {
    pyydaPutkiPiirto();
  } else if (sniperIkkunaAukiOma() && (putkiCanvas || !AMMU_ILMAN_KIIKARIA || !onKosketusnaytto())) {
    if (!putkiCanvas && !putkiEscSuljettu && autoScopePaalla()) {
      avaaKaukoputki();
    } else if (putkiCanvas) {
      if (!putkiKeskelleAlustettu && putki3dAuki && putki3dOhjain) {
        const ensi = merkitynViereen(lueSijainti());
        if (ensi) {
          putki3dOhjain.asetaFokus(ensi.x, ensi.y);
          putkiKeskelleAlustettu = true;
        }
      } else if (!putkiKeskelleAlustettu && putkiKierto && putkiKierto.cv && putkiKierto.V) {
        const ensi = merkitynViereen(lueSijainti());
        if (ensi) {
          putkiKierto.fokus = ensi;
          pidaKeskella(putkiKierto.cv, putkiKierto.V, ensi);
          asetaPutkiPanAlku(putkiKierto.cv);
          putkiKeskelleAlustettu = true;
        }
      }
      pyydaPutkiPiirto();
    }
  } else {
    if (!putkiSallittu()) putkiSuljettuKasin = false;
    putkiEscSuljettu = putkiSuljettuKasin;
    if (putkiCanvas && putkiSallittu() && (!autoScopePaalla() || Date.now() < vuoroValmisAsti)) pyydaPutkiPiirto();
    else if (putkiCanvas) suljeKaukoputki();
  }
};

const kopioiSijainti = (l) => (
  l && Number.isFinite(Number(l.x)) && Number.isFinite(Number(l.y))
    ? { x: Number(l.x), y: Number(l.y), z: Number.isFinite(Number(l.z)) ? Number(l.z) : 0 }
    : null
);

const haeKohteenSijainti = (m) => {
  if (!m) return null;
  let kohdeNimi = m.kohdeNimi ? String(m.kohdeNimi) : '';
  if (!kohdeNimi && m.kohdeId != null && palvelinTila && Array.isArray(palvelinTila.pelaajat)) {
    const p = palvelinTila.pelaajat.find((q) => q && Number(q.id) === Number(m.kohdeId));
    if (p && p.nimi) kohdeNimi = String(p.nimi);
  }
  const hahmot = e.getRoomObjects(huone, KAT_HAHMOT) || [];
  const s = istunto();
  const ud = s && s.userDataManager;
  if (kohdeNimi) {
    for (const o of hahmot) {
      if (!o || o.type !== 'user' || typeof o.getLocation !== 'function') continue;
      const u = haeHahmoTieto(ud, o.id);
      if (u && String(u.name) === kohdeNimi) {
        const snap = kopioiSijainti(o.getLocation());
        if (snap) return snap;
      }
    }
  }
  if (m.kohdeId != null) {
    for (const o of hahmot) {
      if (!o || o.type !== 'user' || Number(o.id) !== Number(m.kohdeId) || typeof o.getLocation !== 'function') continue;
      const snap = kopioiSijainti(o.getLocation());
      if (snap) return snap;
    }
  }
  if (Number.isFinite(Number(m.x)) && Number.isFinite(Number(m.y))) {
    return { x: Number(m.x), y: Number(m.y), z: Number.isFinite(Number(m.z)) ? Number(m.z) : 0 };
  }
  return null;
};

const OSUMAN_NOSTO_PX = { paa: 60, jalka: 14 }; // muiden laukaukset: veri siihen kohtaan, johon osui
// Konevartijan osuma ei ole aina samassa pisteessä: veren numero antaa saman siirtymän kaikille katsojille.
const osumanHaja = (m) => {
  if (m.ampuja !== 'npc' || !Number.isInteger(m.veriId)) return [0, 0];
  const r = m.kohta === 'paa' ? 3 : 8;
  return [(m.veriId * 7) % (2 * r + 1) - r, (m.veriId * 5) % (2 * r + 1) - r];
};
const lisaaLaukausEfekti = (m, paikka = null) => {
  if (!paalla || !m) return;
  const kohdePos = paikka || haeKohteenSijainti(m);
  if (!kohdePos) return;
  const nyt = Date.now();
  const lahteet = [];
  if (m.ampuja === 'pelaaja') {
    const o = etsiVartijaObjekti(m);
    const l = o && typeof o.getLocation === 'function' ? o.getLocation() : null;
    const snap = kopioiSijainti(l);
    if (snap) lahteet.push({ ...snap, pelaaja: true });
  } else if (Array.isArray(m.sniperit)) {
    for (const sid of m.sniperit) {
      const o = e.getRoomObject(huone, sid, KAT_LATTIA);
      const l = o && typeof o.getLocation === 'function' ? o.getLocation() : null;
      const snap = kopioiSijainti(l);
      if (snap) lahteet.push(snap);
    }
  }
  const tarkka = m.tahtays && putki3dAuki && putki3dOhjain && typeof putki3dOhjain.osumaPiste === 'function'
    ? putki3dOhjain.osumaPiste(m.tahtays.x, m.tahtays.y, kohdePos)
    : null;
  // Ilman kiikaria jälki tulee klikattuun kohtaan hahmoa, ei aina keskelle vartaloa.
  const klikki = m.tahtays && !putki3dAuki ? klikkausHahmossa(m.tahtays.x, m.tahtays.y, ruutuKohta(kohdePos)) : null;
  for (const ampujaPos of lahteet) {
    aktiivisetJuovat.push({ ampujaPos, kohdePos: { ...kohdePos }, tarkka, klikki, nosto: m.makasi ? 10 : (OSUMAN_NOSTO_PX[m.kohta] || KOHDE_NOSTO_PX) + osumanHaja(m)[1], sivuun: osumanHaja(m)[0], alku: nyt, oma: onOmaLaukaus(m) });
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
  if (putki3dAuki && putki3dOhjain) {
    const merkit3d = putki3dOhjain.haeMerkit(nimiKartta);
    piirretytKohdeMerkit = merkit3d;
    return merkit3d;
  }
  for (const o of e.getRoomObjects(huone, KAT_HAHMOT) || []) {
    if (!o || o.type !== 'user' || typeof o.getLocation !== 'function') continue;
    const u = haeHahmoTieto(ud, o.id);
    if (!u || !u.name) continue;
    const nimi = String(u.name);
    if (!nimiKartta.has(nimi)) continue;
    const pt = ruutuKohta(o.getLocation());
    if (!pt) continue;
    const sk = pt.sk;
    const box = laskeKohdeLaatikko(pt.x, pt.y, sk);
    uudet.push({ id: nimiKartta.get(nimi), nimi, objectId: o.id, huone: true, ...box });
  }
  piirretytKohdeMerkit = uudet;
  return uudet;
};

// Oman laukauksen tuntu: merkitään juova omaksi ja potkaistaan kaukoputken kuvaa. Tähtäyspiste ei muutu.
const omaLaukausTuntu = () => {
  const j = aktiivisetJuovat[aktiivisetJuovat.length - 1];
  if (j) j.oma = true;
  if (putkiCanvas && typeof putkiCanvas.animate === 'function') {
    putkiCanvas.animate(
      [{ transform: 'translateY(16px) scale(1.07)' }, { transform: 'translateY(-3px) scale(1.01)', offset: 0.55 }, { transform: 'none' }],
      { duration: REKYYLI_MS, easing: 'ease-out' },
    );
  }
};

const luoEfektiCanvas = () => {
  if (efektiCanvas || typeof document === 'undefined' || !document.body) return efektiCanvas;
  const c = document.createElement('canvas');
  c.setAttribute('data-squid1369', 'tahtain');
  c.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;z-index:99996;pointer-events:none;display:none;';
  document.body.appendChild(c);
  efektiCanvas = c;
  return efektiCanvas;
};

const piirraEfektitNyt = (nyt = Date.now()) => {
  synkronoiKaukoputki();
  for (let i = aktiivisetJuovat.length - 1; i >= 0; i--) {
    if ((nyt - aktiivisetJuovat[i].alku) >= Math.max(ISKU_MS, LAUKAUS_JUOVA_MS)) {
      aktiivisetJuovat.splice(i, 1);
    }
  }
  const merkit = paivitaKohdeMerkit();
  const naytaKaukoputki = Boolean(putkiCanvas);
  const lataus = latausOsuus(nyt);
  const tarvitaan = aktiivisetJuovat.length > 0 || merkit.length > 0 || lataus < 1;
  if (!tarvitaan) {
    if (efektiCanvas) {
      efektiCanvas.style.display = 'none';
      if (efektiCanvas.dataset) efektiCanvas.dataset.tahtain = naytaKaukoputki ? '1' : '0';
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
  if (c.dataset) c.dataset.tahtain = naytaKaukoputki ? '1' : '0';
  const ctx = typeof c.getContext === 'function' ? c.getContext('2d') : null;
  if (!ctx) return true;
  if (typeof ctx.clearRect === 'function') ctx.clearRect(0, 0, w, h);

  ctx.save();
  if (naytaKaukoputki && typeof ctx.clip === 'function') {
    const r = laskeKaukoputkiSade(w, h);
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2);
    ctx.clip();
  }
  for (const m of merkit) piirraKohdeMerkki(ctx, m);
  for (const j of aktiivisetJuovat) {
    const in3d = putki3dAuki && putki3dOhjain;
    const kohdePt = in3d ? putki3dOhjain.kohta(j.tarkka || j.kohdePos) : ruutuKohta(j.kohdePos);
    // Oma luoti lähtee putken alareunasta, muiden vartijoiden heidän paikaltaan.
    const ampujaPt = in3d
      ? ((j.oma ? null : putki3dOhjain.kohta(j.ampujaPos)) || { x: w / 2 + laskeKaukoputkiSade(w, h) * 0.3, y: h / 2 + laskeKaukoputkiSade(w, h) * 1.15 })
      : ruutuKohta(j.ampujaPos);
    if (!ampujaPt || !kohdePt) continue;
    const sk = kohdePt.sk;
    const klikki = !in3d && j.klikki;
    const loppuPt = klikki ? { x: kohdePt.x + klikki.x * sk, y: kohdePt.y } : j.sivuun ? { x: kohdePt.x + j.sivuun * sk, y: kohdePt.y } : kohdePt;
    const paat = laskeJuovaPaat(ampujaPt, loppuPt, sk, j.ohi || (in3d && j.tarkka) ? 0 : klikki ? klikki.nosto : j.nosto || KOHDE_NOSTO_PX, in3d ? 0 : j.ampujaPos.pelaaja ? PELAAJA_AMPUJA_NOSTO_PX : AMPUJA_NOSTO_PX);
    if (paat) {
      piirraLaukausEfekti(ctx, paat, nyt - j.alku);
      piirraIskuEfekti(ctx, paat, nyt - j.alku, j);
    }
  }
  if (lataus < 1) {
    if (naytaKaukoputki) piirraLataus(ctx, w / 2, h / 2, lataus);
    else if (hiiriAlustettu) piirraLataus(ctx, hiiriX, hiiriY, lataus);
  }
  ctx.restore();
  return true;
};

const efektiSilmukka = () => {
  efektiRaf = 0;
  if (!paalla) return;
  // Kiikarin auki ollessa piirraPutkiNyt piirtää merkit oman kuvansa perään.
  const jatka = putki3dAuki && putkiPiirtoRaf && efektiCanvas ? true : piirraEfektitNyt(Date.now());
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
  seuraaHiirta(ev);
  if (!ev || !Number.isFinite(ev.clientX) || !Number.isFinite(ev.clientY)) return;
  hiiriX = ev.clientX;
  hiiriY = ev.clientY;
  hiiriAlustettu = true;
  if (sniperIkkunaAukiOma() && !onKosketusnaytto() && !(putki3dAuki && efektiCanvas)) piirraEfektitNyt(Date.now());
};

const kasitteleOsoitinYlos = (ev) => {
  if (!ev) return;
  if (ev.type === 'pointerup' || ev.type === 'pointercancel') {
    if (painallusLaji === 'pointerdown') {
      painallusAuki = false;
      painallusLaji = '';
    }
  } else if (ev.type === 'mouseup') {
    painallusAuki = false;
    painallusLaji = '';
  }
};

const kasitteleOsoitinAlas = (ev) => {
  if (!ev || !Number.isFinite(ev.clientX) || !Number.isFinite(ev.clientY)) return;
  if (ev.isTrusted === false && ev._s1369Test !== true) return;
  klikkausX = ev.clientX;
  klikkausY = ev.clientY;
  hiiriX = ev.clientX;
  hiiriY = ev.clientY;
  hiiriAlustettu = true;

  // Kun kaukoputki on auki, putkiCanvas käsittelee laukauksen ristikon keskipisteestä.
  if (putkiCanvas) return;
  if (!sniperIkkunaAukiOma()) return;
  if (!onEnsisijainenPainallus(ev)) return;
  if (onOmaUiKohde(ev.target)) return;
  if (ev.type === 'mousedown' && painallusAuki && painallusLaji === 'pointerdown') return;

  // Hiirellä kiikarin avaa vain oikea nappi: vasen klikkaus avasi sen vahingossa (omistaja 1.1.2027 19:29).
  if (!AMMU_ILMAN_KIIKARIA && !onKosketusnaytto()) return;

  painallusAuki = true;
  painallusLaji = ev.type;
  painallusKasitelty = true;
  if (!AMMU_ILMAN_KIIKARIA) {
    painallusTulos = 'lataa'; // sama klikkaus avaa vain kiikarin, se ei ammu
    avaaPutkiKasin(klikatunKohta(ev.clientX, ev.clientY)); // klikattuun kohtaan niin kuin oikea nappi (omistaja 1.1.2027 06:19)
    return;
  }
  const tulos = ammuPisteesta(ev.clientX, ev.clientY, { kaukoputki: false });
  painallusTulos = tulos;
  sniperPainallusOsui = tulos === 'osuma';
};

const asennaEfektiKuuntelijat = () => {
  if (efektiKuuntelijatAsennettu || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  window.addEventListener('mousemove', kasitteleHiiriLiike, true);
  window.addEventListener('mousedown', kasitteleOikeaNappi, true);
  window.addEventListener('contextmenu', kasitteleOikeaNappi, true);
  window.addEventListener('keydown', kasitteleMuuriNappain, true);
  window.addEventListener('keydown', kasitteleRundiNappain, true);
  window.addEventListener('keyup', kasitteleRundiNappain, true);
  window.addEventListener('blur', piilotaRundi);
  window.addEventListener('mousedown', kasitteleKuplaKlikki, true);
  window.addEventListener('click', kasitteleKuplaKlikki, true);
  window.addEventListener('mousedown', kasitteleOsoitinAlas, true);
  window.addEventListener('pointerdown', kasitteleOsoitinAlas, true);
  window.addEventListener('mouseup', kasitteleOsoitinYlos, true);
  window.addEventListener('pointerup', kasitteleOsoitinYlos, true);
  window.addEventListener('pointercancel', kasitteleOsoitinYlos, true);
  efektiKuuntelijatAsennettu = true;
};

const poistaEfektiKuuntelijat = () => {
  if (!efektiKuuntelijatAsennettu || typeof window === 'undefined' || typeof window.removeEventListener !== 'function') return;
  window.removeEventListener('mousemove', kasitteleHiiriLiike, true);
  window.removeEventListener('mousedown', kasitteleOikeaNappi, true);
  window.removeEventListener('contextmenu', kasitteleOikeaNappi, true);
  window.removeEventListener('keydown', kasitteleMuuriNappain, true);
  window.removeEventListener('keydown', kasitteleRundiNappain, true);
  window.removeEventListener('keyup', kasitteleRundiNappain, true);
  window.removeEventListener('blur', piilotaRundi);
  piilotaRundi();
  window.removeEventListener('mousedown', kasitteleKuplaKlikki, true);
  window.removeEventListener('click', kasitteleKuplaKlikki, true);
  window.removeEventListener('mousedown', kasitteleOsoitinAlas, true);
  window.removeEventListener('pointerdown', kasitteleOsoitinAlas, true);
  window.removeEventListener('mouseup', kasitteleOsoitinYlos, true);
  window.removeEventListener('pointerup', kasitteleOsoitinYlos, true);
  window.removeEventListener('pointercancel', kasitteleOsoitinYlos, true);
  efektiKuuntelijatAsennettu = false;
};

const poistaEfektiCanvas = () => {
  if (efektiRaf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(efektiRaf);
  efektiRaf = 0;
  aktiivisetJuovat.length = 0;
  piirretytKohdeMerkit = [];
  kohdeIdt.clear();
  sniperIkkunaLoppuuAt = 0;
  nollaaOmatLaukausTilat();
  nollaaPainallusTilat();
  if (efektiCanvas) {
    try { efektiCanvas.width = 0; efektiCanvas.height = 0; } catch (err) {}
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

// Pelin oma klikkaustapahtuma kertoo vain lajin (objectType), ei kategoriaa.
const klikkauksenKategoria = (ev) => {
  if (Number.isFinite(ev.category)) return ev.category;
  return typeof e.getRoomObjectCategoryForType === 'function' ? e.getRoomObjectCategoryForType(ev.objectType) : null;
};

const kasitteleSniperKlikkaus = (ev) => {
  if (!paalla || !ev) return;
  if (omaMakaa) {
    if (!estetaankoKuolleenKlikkaus(klikkauksenKategoria(ev), omaMakaa)) return;
    pysaytaKlikkaus(ev);
    loki.push({ klikkausEstetty: true, category: ev.category, objectId: ev.objectId });
    return;
  }
  if (!sniperIkkunaAukiOma()) return;

  // Kesken sniperi-ikkunan klikkaus lattiaan tai esineeseen ei saa kävelyttää ampujaa pois muurilta.
  pysaytaKlikkaus(ev);

  // Väärä osuma (0b): jos painallus osui piirretyn kohdemerkin alueelle, ammuttiin jo painalluksesta.
  const oliDown = painallusKasitelty;
  const osuiDown = sniperPainallusOsui;
  painallusKasitelty = false;
  sniperPainallusOsui = false;
  if (oliDown && (osuiDown || painallusTulos === 'lataa')) return;
  if (!AMMU_ILMAN_KIIKARIA) return;

  if (!oliDown && !putkiCanvas) {
    const px = Number.isFinite(ev.clientX) ? ev.clientX : Number.isFinite(ev.x) ? ev.x : (klikkausX != null ? klikkausX : (hiiriAlustettu ? hiiriX : null));
    const py = Number.isFinite(ev.clientY) ? ev.clientY : Number.isFinite(ev.y) ? ev.y : (klikkausY != null ? klikkausY : (hiiriAlustettu ? hiiriY : null));
    paivitaKohdeMerkit();
    const osuma = osuuKohdeMerkkiin(px, py, piirretytKohdeMerkit);
    if (osuma && osuma.nimi) {
      ammuPisteesta(px, py, { kaukoputki: false });
      return;
    }
  }

  const omaIdx = omaIndeksi();
  if (ev.category === KAT_HAHMOT && (omaIdx == null || ev.objectId !== omaIdx)) {
    const s = istunto();
    const ud = s && s.userDataManager;
    const u = haeHahmoTieto(ud, ev.objectId);
    if (u && u.name) {
      const kohdeObj = e.getRoomObject(huone, ev.objectId, KAT_HAHMOT);
      const kl = kohdeObj && typeof kohdeObj.getLocation === 'function' ? kohdeObj.getLocation() : null;
      const kAlue = kl ? luoPelaajanAlue(kl.x, kl.y) : null;
      if (kAlue !== 'lounge' && kAlue !== 'parveke') {
        // Painalluksesta lähti jo ohilaukaus: hahmoon osunut klikkaus on sama laukaus eikä uusi.
        if (!oliDown) {
          if (latausOsuus() < 1) return;
          omaLaukausAt = Date.now();
        }
        const viesti = rakennaAmmuViesti(u.name);
        if (oliDown) viesti.sama = true;
        lahetaPalvelimelle(viesti);
        loki.push({ sniperAmmu: String(u.name), objectId: ev.objectId });
      }
    }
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
      if (!omaMakaa) lahetaLukko(false);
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
  if (!lahetaKlikki(kohde === 'lounge' ? 'lounge' : 'lahto')) s.sendChatMessage(komento, 0);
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
    if (window.squid1369Testi && typeof window.squid1369Testi.paivita === 'function') {
      window.squid1369Testi.paivita(m);
    }
    if (m.vaihe !== 3) viimSuuntaPunaisella = false;
    if (m.sniperIkkuna) {
      const uusiLoppu = nyt + (Number(m.ikkunaMs) || 0);
      // Saman ikkunan loppuhetki heittää verkon viiveen verran ja siirtyy sekunnin jokaisesta taposta.
      // Nuken skannatessa aika ei kulu, joten loppuhetki siirtyy ilman että ikkuna vaihtuu.
      const uusiIkkuna = !sniperIkkunaLoppuuAt || (edVaihe !== 3 && uusiLoppu - sniperIkkunaLoppuuAt > 3500);
      sniperIkkunaLoppuuAt = uusiLoppu;
      if (uusiIkkuna) {
        aloitaTahtaysTallenne();
        vuoroAlkoiAt = nyt;
      }
    } else {
      // Aikaa jäljellä ja vuorolla tapettu: kaikki kohteet kaatuivat.
      if (putkiCanvas && sniperIkkunaLoppuuAt - nyt > 300 && viimTappoAt >= vuoroAlkoiAt) {
        vuoroValmisAsti = nyt + VUORO_VALMIS_MS;
        setTimeout(synkronoiKaukoputki, VUORO_VALMIS_MS + 20);
      }
      sniperIkkunaLoppuuAt = 0;
      kohdeIdt.clear();
      nollaaOmatLaukausTilat();
    }
    if (!sniperIkkunaAukiOma()) {
      kohdeIdt.clear();
      nollaaOmatLaukausTilat();
    }
    if (edVaihe === 0 && m.vaihe === 2) {
      putkiSuljettuKasin = false;
      poistaZoomVinkki();
      nollaaKuolemaIlmoitukset();
      // Verimoduuli siivoaa omat verensä 15 min iässä; vain varalätäköt pyyhitään kierroksen alussa.
      if (!window.squidVeri && window.squid1369 && typeof window.squid1369.tyhjenna === 'function') {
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
    if (!m.sniperIkkuna) {
      toistaOdottavat();
      if (m.vaihe !== 1) omaKiinni = false;
      vapautaViiveet(m.vaihe === 1); // uusinnassa näkyvät jatkavat viiveellä kaatumiseensa asti
    }
    if (m.vaihe === 2) merkitytHahmot.clear();
    if (m.vaihe !== 1 && m.vaihe !== 3) { kiikarissaMaassa.clear(); livenaNahdyt.clear(); }
    paivitaPiiput();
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

  if (m.t === 'veret') {
    if (window.squid1369 && typeof window.squid1369.veret === 'function') window.squid1369.veret(m);
    return;
  }

  // Käsi- tai jalkaosuma: kaatuu maahan, mutta pysyy kohteena kunnes viimeistellään (omistaja 1.1.2027 03:26).
  if (m.t === 'haavoittui') {
    const oliOma = kulutaOmaLaukaus(m);
    kaannaVartija(m);
    if (!oliOma && !(m.uusinnassa && putkiCanvas)) {
      lisaaLaukausEfekti(m);
      soitaLaukaus();
    }
    kirjaaKiikariosuma(m);
    if (m.kohdeId === omaPalvelinId) {
      asetaViesti(viestiTila, 'Sinuun osui. Et voi enää jatkaa peliä.', nyt);
      paivitaUi(nyt);
    }
    if (window.squid1369 && typeof window.squid1369.laukaus === 'function') window.squid1369.laukaus(m);
    varmistaEfektiSilmukka();
    loki.push({ haavoittui: m.kohdeId, kohta: m.kohta });
    return;
  }

  // Pelaajien laukaukset vuoron lopussa: huone näkee kaatumiset samassa tahdissa kuin uusinta (omistaja 1.1.2027 04:36).
  // Konevartija ampuu loput: heidän liikkeensä näkyy alusta kaatumispaikkaan (omistaja 1.1.2027 19:35 ja 19:41).
  if (m.t === 'liikkeet' || m.t === 'uusinnat') {
    const tvApi = window.tv1369;
    if (tvApi && typeof tvApi.naytaKiinnijaaneet === 'function') tvApi.naytaKiinnijaaneet(Object.keys(m.viiveet || {}).map(haeHahmonObjektiId).filter((id) => id !== null));
  }

  if (m.t === 'liikkeet') {
    for (const nimi of Object.keys(m.viiveet || {})) {
      const id = haeHahmonObjektiId(nimi), v = viivastetyt.get(id);
      if (v && v.elava) vapautaViive(id); // ampuja näki liikkeen jo livenä
    }
    kaynnistaViiveet(m.viiveet);
    return;
  }

  if (m.t === 'uusinnat') {
    kaynnistaViiveet(m.viiveet);
    const otokset = [];
    for (const l of Array.isArray(m.laukaukset) ? m.laukaukset : []) naytaKillCamLaukaus(l, otokset);
    for (const l of otokset) l.muut = (Array.isArray(m.muut) ? m.muut : []).filter((q) => q && q.ampujaId === l.ampujaId);
    // esiMs: uhrin liike alkaa huoneessa näin paljon ennen telkkarin uusintaa (omistaja 1.1.2027 19:47).
    const toista = () => { if (paalla) for (const l of jarjestaUusinnat(otokset)) toistaLaukaus(l); };
    if (Number(m.esiMs) > 0) setTimeout(toista, Number(m.esiMs)); else toista();
    return;
  }

  if (m.t === 'laukaus') {
    const oliOma = kulutaOmaLaukaus(m);
    if (m.ampuja === 'pelaaja' && !m.uusinnassa && onOmaLaukaus(m)) lyhennaTahtaysTallenne(m.kohdeNimi);
    if (m.ampuja === 'pelaaja' && !m.uusinnassa) {
      viimTappoAt = nyt;
      if (putkiCanvas) lisaajat.push(nyt);
    }
    const osumaPaikka = m.heti ? haeKohteenSijainti(m) : null; // ennen kuin uhri palaa liikkeensä alkuun
    if (m.uusinnassa || m.myohassa) vapautaViive(haeHahmonObjektiId(m.kohdeNimi));
    else if (m.heti) palautaAlkuun(haeHahmonObjektiId(m.kohdeNimi));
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
    if (!oliOma && !(m.uusinnassa && putkiCanvas)) { // kiikarissa uusinta näkyy vain telkkarissa
      lisaaLaukausEfekti(m, osumaPaikka);
      soitaLaukaus();
    }
    kirjaaKiikariosuma(m);
    if (m.heti || m.uusinnassa) paivitaMakaavat();
    // Ampuja näki ilmoituksen jo osumasta: uusinta ei lisää sitä toista kertaa.
    if (m.heti) livenaNahdyt.add(m.kohdeId);
    if (!(m.uusinnassa && livenaNahdyt.delete(m.kohdeId))) lisaaKuolemaIlmoitus(m, nyt);
    naytaKillCamLaukaus(m);
    if (m.kohdeId === omaPalvelinId) {
      suljeKaukoputki();
      const aikaLoppui = palvelinTila && Number(palvelinTila.aikaMs) <= 0;
      asetaViesti(viestiTila, aikaLoppui ? 'Aika loppui.' : 'Liikuit punaisella. Olet pudonnut.', nyt);
      paivitaUi(nyt);
    }
    if (window.squid1369 && typeof window.squid1369.laukaus === 'function') {
      window.squid1369.laukaus(m);
    }
    // Ampujan huoneessa uhri palasi liikkeensä alkuun: veri tulee maahan vasta uusinnan laukauksesta.
    const odottaa = m.heti && m.veriId ? viivastetyt.get(haeHahmonObjektiId(m.kohdeNimi)) : null;
    if (odottaa && odottaa.palautettu) {
      odottaa.veriId = m.veriId;
      piilotaVeri(m.veriId, true);
    }
    varmistaEfektiSilmukka();
    loki.push({ laukaus: m.kohdeId, ampuja: m.ampuja, sniperit: m.sniperit });
    return;
  }

  if (m.t === 'ohilaukaus') {
    const x = Number(m.x);
    const y = Number(m.y);
    if (!Number.isFinite(x) || !Number.isFinite(y) || (m.uusinnassa && putkiCanvas)) return;
    if (kulutaOmaOhilaukaus(m)) {
      loki.push({ ohilaukaus: m.ampujaId, x, y, oma: true });
      return;
    }
    lisaaOhilaukausEfekti(m);
    soitaLaukaus();
    varmistaEfektiSilmukka();
    loki.push({ ohilaukaus: m.ampujaId, x, y });
    return;
  }

  if (m.t === 'merkitty') {
    const tvApi = typeof window !== 'undefined' ? window.tv1369 : null;
    const id = haeHahmonObjektiId(m.nimi);
    if (id) merkitytHahmot.add(id);
    aloitaViive(id, m.nimi);
    if (id && tvApi && typeof tvApi.merkitse === 'function') tvApi.merkitse(id);
    return;
  }

  // Ajan loppuessa kentälle jäänyt: sama uusinta kuin liikkeestä kiinni jääneellä.
  if (m.t === 'viive') {
    aloitaViive(haeHahmonObjektiId(m.nimi), m.nimi);
    return;
  }

  if (m.t === 'salasana') {
    if (m.tulos === 'tieto') { loungeSalasana = String(m.sana || ''); paivitaUi(nyt); }
    else if (SALASANA_TEKSTIT[m.tulos]) naytaIlmoitus(SALASANA_TEKSTIT[m.tulos]);
    loki.push({ salasana: m.tulos });
    return;
  }

  if (m.t === 'maali') {
    if (m.id === omaPalvelinId) {
      viestiTila.viesti = '';
      viestiTila.viestiAsti = 0;
      viestiTila.maaliVihje = true;
      viestiTila.nayttoAsti.maali = 0;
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
    nollaaOmatLaukausTilat();
    asetaViesti(viestiTila, 'Väärä kohde, menetit vartijan paikan', nyt);
    paivitaUi(nyt);
    loki.push({ vaaraKohde: true });
    return;
  }

  if (m.t === 'kaadu') {
    omaMakaa = true;
    vapautaPerilla = false;
    nollaaOmatLaukausTilat();
    suljeKaukoputki();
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
      if (!lahetaKlikki(komento === PIILO_PORTTI_AUKI ? 'porttiAuki' : 'porttiKiinni')) lahetaPiiloKomento(komento);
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

  if (m.t === 'rundi') {
    asetaRundi(m.rivit);
    return;
  }

  if (m.t === 'tilastot') {
    tilastotData = {
      ennatykset: Array.isArray(m.ennatykset) ? m.ennatykset : [],
      kuolemat: Array.isArray(m.kuolemat) ? m.kuolemat : [],
      kuolemiaYht: Number.isFinite(m.kuolemiaYht) ? m.kuolemiaYht : null,
      ampumiset: Array.isArray(m.ampumiset) ? m.ampumiset : [],
      huone: m.huone && Number.isFinite(m.huone.lapi) && Number.isFinite(m.huone.yritykset) ? { lapi: m.huone.lapi, yritykset: m.huone.yritykset } : null,
      oma: m.oma && typeof m.oma === 'object' ? {
        ms: Number.isFinite(m.oma.ms) ? m.oma.ms : null,
        kuolemat: Number.isFinite(m.oma.kuolemat) ? m.oma.kuolemat : 0,
        ampumiset: Number.isFinite(m.oma.ampumiset) ? m.oma.ampumiset : 0,
      } : { ms: null, kuolemat: 0, ampumiset: 0 },
    };
    paivitaTauluSisalto();
    return;
  }

  if (m.t === 'virhe') {
    loki.push({ palvelinVirhe: m.syy });
    if (m.syy === 'komento' || m.syy === 'lopeta') naytaIlmoitus('Komento ei onnistunut.');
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
  nollaaOmatLaukausTilat();
  nollaaPainallusTilat();
  if (efektiCanvas) {
    efektiCanvas.style.display = 'none';
    if (efektiCanvas.dataset) efektiCanvas.dataset.tahtain = '0';
  }
  palautaKaikkiAsut();
  palautaVartijaKaannot();
  palautaKaikkiMakaavat();
  suljeKaukoputki();
  if (uusinta3d) {
    try { uusinta3d.pois(); } catch (err) {}
    uusinta3d = null;
  }
  if (putki3dOhjain) {
    try { putki3dOhjain.pois(); } catch (err) {}
    putki3dOhjain = null;
  }
  vapautaPutki3dVarasto();
  poistaKillCam();
  nollaaKuolemaIlmoitukset();
  putkiEscSuljettu = false;
  viimKopissa = false;
  viestiTila.maaliVihje = false;
  viestiTila.loungeVihje = false;
  viestiTila.asuVihje = false;
  viestiTila.porrasVihje = false;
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

// Poissa huoneesta: yhteys kiinni, jotta palvelin ei anna ohjausta poissa olevalle. Paluu avaa sen uudestaan.
let poissaHuoneesta = false;
const tarkistaHuone = () => {
  if (ollaanHuoneessa()) {
    if (poissaHuoneesta) {
      poissaHuoneesta = false;
      yhdista(0);
    }
    return true;
  }
  if (ollaanMuualla()) {
    pois();
    return false;
  }
  if (!poissaHuoneesta) {
    poissaHuoneesta = true;
    clearTimeout(uusinta);
    uusinta = 0;
    const vanha = ws;
    ws = null;
    if (vanha) {
      vanha.onclose = null;
      try { vanha.close(); } catch (err) {}
    }
    yhteysKatkesi();
  }
  return false;
};

const yhdista = (i) => {
  clearTimeout(uusinta);
  uusinta = 0;
  if (!paalla || !PALVELIMET.length || typeof WebSocket !== 'function') return;
  if (!ollaanHuoneessa()) { poissaHuoneesta = true; return; }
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

// Komennot eivät mene huonechattiin: lähtevä viesti pysäytetään ennen verkkoa, joten kukaan ei näe sitä.
// Jokainen lähtevä paketti käy tässä kerran, joten komento toimii tasan kerran.
let lahtevaYhteys = null;
let lahtevaPurku = null;
let ilmoitusEl = null;
let ilmoitusAjastin = 0;
const poistaIlmoitus = () => {
  if (ilmoitusAjastin) clearTimeout(ilmoitusAjastin);
  ilmoitusAjastin = 0;
  if (ilmoitusEl && typeof ilmoitusEl.remove === 'function') ilmoitusEl.remove();
  ilmoitusEl = null;
};
const naytaIlmoitus = (teksti) => {
  loki.push({ ilmoitus: teksti });
  if (typeof document === 'undefined' || !document.body) return;
  poistaIlmoitus();
  const el = document.createElement('div');
  el.setAttribute('data-squid1369', 'ilmoitus');
  el.style.cssText = 'position:fixed;left:50%;top:72px;transform:translateX(-50%);z-index:99999;pointer-events:none;box-sizing:border-box;'
    + 'max-width:calc(100vw - 24px);padding:8px 14px;border-radius:8px;background:rgba(16,18,24,.96);color:#fff;font:13px sans-serif;text-align:center;';
  el.textContent = kaanna(teksti);
  asetaSuljettavaksi(el, true);
  kuunteleSulkemista(el, poistaIlmoitus);
  document.body.appendChild(el);
  ilmoitusEl = el;
  ilmoitusAjastin = setTimeout(poistaIlmoitus, 4000);
};
const suoritaKomento = (nimi) => {
  loki.push({ testikomento: nimi });
  if (nimi === 'scope') return vaihdaVapaaPutki();
  if (!yhteysAuki || !heiLahetetty || !lahetaPalvelimelle(nimi === 'lopeta' ? { t: 'lopeta' } : { t: 'komento', nimi })) {
    return naytaIlmoitus(`!${nimi} ei toiminut: ei yhteyttä pelipalvelimeen. Yritä hetken päästä uudelleen.`);
  }
  if (nimi === 'lopeta' && palvelinTila && palvelinTila.vaihe === 0) naytaIlmoitus('!lopeta: peli ei ole käynnissä.');
};
const poistaLahtevaKoukku = () => {
  if (typeof lahtevaPurku === 'function') { try { lahtevaPurku(); } catch (err) {} }
  lahtevaPurku = null;
  lahtevaYhteys = null;
};
const asennaLahtevaKoukku = (c) => {
  if (lahtevaYhteys === c || typeof c.subscribePacketInterceptor !== 'function') return;
  poistaLahtevaKoukku();
  lahtevaPurku = c.subscribePacketInterceptor((p) => {
    if (!p || p.direction !== 'OUT') return undefined;
    if (estetaankoKuolleenKaanto(p.header, omaMakaa)) return { blocked: true };
    const omaIdx = p.header === PUHE_OTSAKE || p.header === HUUTO_OTSAKE || p.header === KUISKAUS_OTSAKE ? omaIndeksi() : null;
    if (omaIdx == null) return undefined;
    if (onkoSalasana(p.header, p.arguments)) {
      if (!yhteysAuki || !heiLahetetty || !lahetaPalvelimelle({ t: 'salasana', sana: siistiSalasana(p.arguments[0]) })) naytaIlmoitus(SALASANA_TEKSTIT.vaara);
      return { blocked: true };
    }
    if (onkoSuperveto(p.header, p.arguments)) {
      naytaIlmoitus(SUPERVETO_TEKSTI);
      return { blocked: true };
    }
    const komento = tulkkaaLahtevaKomento(p.header, p.arguments, haeKayttajaId(omaIdx));
    if (!komento) return undefined;
    try { suoritaKomento(komento); } catch (err) { naytaIlmoitus(`!${komento} ei toiminut.`); loki.push({ komento: String(err) }); }
    return { blocked: true };
  });
  lahtevaYhteys = c;
};

// Varareitti, jos client ei tue lähtevän viestin pysäytystä. Sama viesti tulee koukulle kahdesti (mitattu 31.12.2026): ilman tätä !scope avasi putken ja sulki sen heti.
let viimeKomento = { nimi: '', aika: -Infinity };
const onkoToistoKomento = (nimi, nyt) => {
  const toisto = nimi === viimeKomento.nimi && nyt - viimeKomento.aika < 500;
  viimeKomento = { nimi, aika: nyt };
  return toisto;
};

// Joku ohitti eston: vedetty palaa ruutuun, jossa hän oli, eikä palvelin laske askelia rikkeeksi. Pyyntö omaan ruutuun ennen
// ensimmäistä askelta ei pysäytä vetoa (mitattu 1.1.2027 10:46), joten se lähtee vasta, kun hahmo on liikkeessä.
let supervetoAjastin = null;
const torjuSuperveto = (p) => {
  const sijainti = (id) => {
    const o = e.getRoomObject(huone, id, KAT_HAHMOT);
    return o && typeof o.getLocation === 'function' ? o.getLocation() : null;
  };
  const omaIdx = omaIndeksi(), oma = sijainti(omaIdx);
  const ud = (istunto() || {}).userDataManager;
  const tieto = ud && haeHahmoTieto(ud, omaIdx);
  if (!onkoSupervetoMinuun(p.message, tieto && tieto.name, oma, sijainti(p.roomIndex))) return;
  if (supervetoAjastin) return; // sama kaiku tulee koukulle kahdesti
  lahetaPalvelimelle({ t: 'superveto' });
  const x = Math.round(oma.x), y = Math.round(oma.y), alku = Date.now();
  supervetoAjastin = setInterval(() => {
    const l = sijainti(omaIdx);
    const liikkuu = l && Math.hypot(l.x - x, l.y - y) > 0.05;
    if (!liikkuu && l && paalla && Date.now() - alku < 2000) return; // veto lähtee viimeistään palvelimen seuraavalla askeleella (500 ms)
    clearInterval(supervetoAjastin);
    supervetoAjastin = null;
    if (!liikkuu) return;
    const c = yhteys(), Ctor = haeLahettavaLuokka(c, KAVELY_OTSAKE);
    if (typeof Ctor === 'function') c.send(new Ctor(x, y));
    loki.push({ superveto: 'torjuttu', x, y });
  }, 50);
};
const asennaKoukku = () => {
  const c = yhteys();
  if (!c || typeof c.handleMessages !== 'function') return null;
  asennaLahtevaKoukku(c);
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
          if (omaIdx != null && p.roomIndex !== omaIdx) torjuSuperveto(p);
          const vaiheNyt = palvelinTila ? palvelinTila.vaihe : null;
          // Vain puhujan oma selain lähettää: komento koskee puhujaa itseään.
          const testikomento = omaIdx != null && !lahtevaPurku && p.roomIndex === omaIdx ? tulkkaaTestikomento(p.message, haeKayttajaId(p.roomIndex)) : null;
          if (testikomento && !onkoToistoKomento(testikomento, Date.now())) {
            if (testikomento === 'scope') vaihdaVapaaPutki();
            else lahetaPalvelimelle({ t: 'komento', nimi: testikomento });
            loki.push({ testikomento });
          }
          if (!(lahtevaPurku && p.roomIndex === omaIdx) && onkoLopetaKomento(p.message, haeKayttajaId(p.roomIndex), vaiheNyt)) {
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
  poistaLahtevaKoukku();
  poistaIlmoitus();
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
    ikkunaMs: ampumaAikaMs(nyt),
    vartija: Boolean(omaT && omaT.vartija),
    voittaja: Boolean(omaT && omaT.voittaja),
    sivussa: Boolean(omaT && ['maali', 'lounge', 'parveke'].includes(omaT.alue)),
    kopissa: Boolean(l && onkoPukukoppi(l.x, l.y)),
    perilla: Boolean(l && ampujaPaikalla(l)),
    vihjeAlueella: AS.vihjeAlue ? Boolean(l && alueissa(Math.round(l.x), Math.round(l.y), AS.vihjeAlue)) : null,
    verkkarit: Boolean(omaT && omaT.verkkarit),
    salissa: Boolean(l && AS.sali && alueissa(Math.round(l.x), Math.round(l.y), AS.sali)),
    salasana: loungeSalasana,
    kosketus: onKosketusnaytto(),
  });
  paivitaAanet();
  paivitaPossu();
  paivitaTulosNappi();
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

// Kankaan piirretty tila: hitaalla koneella kuva seuraa kameraa viiveellä, ja merkkien pitää pysyä kuvassa näkyvän hahmon päällä.
const piirrettyTila = (cv) => {
  const d = cv && cv._display;
  const s = d && d.scale && Number(d.scale.x);
  if (s > 0 && Number.isFinite(d.x) && Number.isFinite(d.y)) {
    const omaSkaala = cv._scale || cv.scale || 1;
    return { s, x: d.x, y: d.y, w: cv._width || cv.width / omaSkaala, h: cv._height || cv.height / omaSkaala };
  }
  return null;
};
const ruutuKohta = (pos) => {
  const kangas = typeof e.getRoomInstanceRenderingCanvas === 'function' ? e.getRoomInstanceRenderingCanvas(huone, 1) : null;
  const geo = typeof e.getRoomInstanceGeometry === 'function' ? e.getRoomInstanceGeometry(huone, 1) : null;
  const sp = geo && typeof geo.getScreenPosition === 'function' ? geo.getScreenPosition(pos) : null;
  if (!kangas || !sp) return null;
  const nk = nakymaKerroin(kangas);
  const pt = piirrettyTila(kangas);
  if (pt) {
    return {
      x: ((sp.x + pt.w / 2) * pt.s + pt.x) * nk,
      y: ((sp.y + pt.h / 2) * pt.s + pt.y) * nk,
      sk: pt.s * nk,
      nk,
      kangas,
    };
  }
  const oma = kangas.scale || 1;
  // x, y ja sk ovat ruudun pikseleitä; nk palauttaa ne kankaan pikseleiksi (kameran siirto).
  return {
    x: (sp.x * oma + kangas.width / 2 + kangas.screenOffsetX) * nk,
    y: (sp.y * oma + kangas.height / 2 + kangas.screenOffsetY) * nk,
    sk: oma * nk,
    nk,
    kangas,
  };
};

// ---- Vihjeen korostus: hohtava ääriviiva pukukopin tai portaiden oviaukon ympärillä (omistaja 1.1.2027 06:26)
const KOROSTE_KOPPI = AS.koppiKoroste || { x: 48, y: 4, h: 3 };
// Kävelyreitti loungesta ensimmäiseen ruutuun, josta voi ampua: [x, y]. Korkeus luetaan huoneesta.
const NUOLI_REITTI = AS.nuoliReitti || [[46, 5], [46, 4], [46, 3], [46, 2], [45, 1], [44, 1], [43, 1], [42, 1], [41, 1], [40, 1], [39, 1], [38, 1], [37, 1], [36, 1], [35, 0], [34, 0], [33, 0], [32, 0], [31, 0]];
const ruudunKorkeus = (x, y) => {
  const kartta = typeof e.getFurnitureStackingHeightMap === 'function' ? e.getFurnitureStackingHeightMap(huone) : null;
  const z = kartta && typeof kartta.getTileHeight === 'function' ? Number(kartta.getTileHeight(x, y)) : NaN;
  return Number.isFinite(z) && z >= 0 ? z : 0;
};
// Porras nielee syvemmän kuvan: nuoli on juuri portaan edessä (0) ja hahmon takana (-0,01).
const NUOLI_SYVYYS = -0.005;
// Lattian suuntainen nuolenkärki ruudussa i kohti seuraavaa ruutua, portaassa nousun suuntainen.
const nuoliPisteet = (i) => {
  const [x, y] = NUOLI_REITTI[i];
  const [ax, ay] = NUOLI_REITTI[Math.max(0, i - 1)];
  const [bx, by] = NUOLI_REITTI[Math.min(NUOLI_REITTI.length - 1, i + 1)];
  const p = Math.hypot(bx - ax, by - ay) || 1;
  const sx = (bx - ax) / p, sy = (by - ay) / p;
  const h = ruudunKorkeus(x, y), nousu = Math.max(0, ruudunKorkeus(bx, by) - h, h - ruudunKorkeus(ax, ay));
  return [[0.38, 0], [0, 0.36], [-0.22, 0.36], [0.14, 0], [-0.22, -0.36], [0, -0.36]]
    .map(([e1, s1]) => [sx * e1 - sy * s1, sy * e1 + sx * s1, nousu * e1]);
};
// Hohdot ja nuolet ovat huoneen omia kuvia (1381-lattia.js): hahmot ja kalusteet jäävät niiden päälle.
const lattia = () => (typeof window !== 'undefined' && window.squidLattia) || null;
const poistaKoroste = () => { const q = lattia(); if (q) q.poista('koroste'); };
const paivitaKoroste = () => {
  const q = lattia();
  const kohde = !paalla || putkiCanvas || viestiTila.porrasVihje ? null : viestiTila.asuVihje ? AS.asuKoroste : viestiTila.loungeVihje ? KOROSTE_KOPPI : null;
  if (!q || !kohde) { poistaKoroste(); return; }
  const a = 0.5, h = kohde.h;
  q.aseta('koroste', `${kohde.x},${kohde.y}`, () => [{ x: kohde.x, y: kohde.y, z: 0, syvyys: 0.02, ...q.monikulmio({
    kulmat: [[-a, -a, h], [a, -a, h], [a, -a, 0], [a, a, 0], [-a, a, 0], [-a, a, h]],
    taytto: 'rgba(255,216,74,0.16)', viiva: '#ffe27a', paksuus: 2.5, hehku: '#ffb000', hehkunKoko: 12,
  }) }]);
  q.kirkkaus('koroste', () => 0.78 + 0.22 * Math.sin(Date.now() / 300));
};

// Iso alas osoittava nuoli ampumapaikan yllä saa olla kaiken päällä, reitin nuolet ovat lattiassa.
let nuolet = null;
const poistaNuolet = () => {
  if (nuolet) nuolet.el.remove();
  nuolet = null;
  const q = lattia();
  if (q) q.poista('nuolet');
};
const paivitaNuolet = () => {
  if (!paalla || putkiCanvas || !viestiTila.porrasVihje || typeof document.createElementNS !== 'function') { poistaNuolet(); return; }
  const NS = 'http://www.w3.org/2000/svg';
  const nyt = Date.now();
  const q = lattia();
  if (q) {
    q.aseta('nuolet', 'reitti', () => NUOLI_REITTI.map(([x, y], i) => ({ x, y, z: ruudunKorkeus(x, y) + 0.05, syvyys: NUOLI_SYVYYS, ...q.monikulmio({
      kulmat: nuoliPisteet(i), taytto: '#ffe27a', viiva: '#5a3a00', paksuus: 1, hehku: '#ffb000', hehkunKoko: 4,
    }) })));
    q.kirkkaus('nuolet', (i) => {
      const vaihe = ((nyt / 90 - i) % 7 + 7) % 7; // valo kulkee reittiä ylös
      return vaihe < 3 ? 1 - vaihe * 0.15 : 0.5;
    });
  }
  const [lx, ly] = NUOLI_REITTI[NUOLI_REITTI.length - 1];
  const m = ruutuKohta({ x: lx, y: ly, z: ruudunKorkeus(lx, ly) });
  if (!m) { if (nuolet) nuolet.iso.style.opacity = '0'; return; }
  if (!nuolet) {
    const el = document.createElementNS(NS, 'svg');
    el.setAttribute('data-squid1369', 'nuolet');
    el.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:1;overflow:visible;filter:drop-shadow(0 0 4px #ffb000);';
    const iso = document.createElementNS(NS, 'polygon');
    iso.setAttribute('fill', '#ffe27a');
    iso.setAttribute('stroke', '#5a3a00');
    iso.setAttribute('stroke-width', '1');
    el.appendChild(iso);
    document.body.appendChild(el);
    nuolet = { el, iso };
  }
  const y = m.y - (82 + 7 * Math.sin(nyt / 220)) * m.sk;
  nuolet.iso.style.opacity = '1';
  nuolet.iso.setAttribute('points', [[0, 0], [-20, -22], [-9, -22], [-9, -46], [9, -46], [9, -22], [20, -22]]
    .map(([dx, dy]) => `${(m.x + dx * m.sk).toFixed(1)},${(y + dy * m.sk).toFixed(1)}`).join(' '));
};

// ---- Oma paikka muurilla: seinä peittää ampujan, joten hänen päällään on merkki ja nuolet paikan vaihtoon.
// Myös näppäimet vasen ja oikea kävelevät muuria pitkin, kun viestikenttä on tyhjä (omistaja 1.1.2027 07:06).
// Muuri yhtenä janana ruudulla vasemmalta oikealle: vasen seinä (0, 51)..(0, 0), sitten takaseinä (0, 0)..(31, 0).
const MUURI_ALKU = -51; // (0, 51) on viimeinen käveltävä ruutu
const MUURI_ASKEL = 2;
const MUURI_TOISTO_MS = 300;
const muuriKohta = (x, y) => (Math.round(x) <= 1 && Math.round(y) > 1 ? -Math.round(y) : Math.round(x));
const muuriRuutu = (s) => {
  const r = Math.max(MUURI_ALKU, Math.min(AMPUJA_X_MAX, s));
  return r < 0 ? { x: 0, y: -r } : { x: r, y: 0 };
};
let muuriSiirto = null; // { at, s, suunta, lisa }: viimeksi lähetetty siirto
const siirryMuurilla = (suunta) => {
  const nyt = Date.now();
  if (putkiCanvas || !vartijanaParvekkeella() || (muuriSiirto && nyt - muuriSiirto.at < MUURI_TOISTO_MS)) return false;
  const l = lueSijainti();
  const s = muuriKohta(l.x, l.y);
  // Paikka ei vaihtunut edellisestä siirrosta: ruudussa on joku, tähdätään sen ohi.
  const jumissa = muuriSiirto && muuriSiirto.s === s && muuriSiirto.suunta === suunta && nyt - muuriSiirto.at > 700 && nyt - muuriSiirto.at < 4000;
  const lisa = jumissa ? muuriSiirto.lisa + 1 : 0;
  const ruutu = muuriRuutu(s + suunta * (MUURI_ASKEL + lisa));
  if (ruutu.x === l.x && ruutu.y === l.y) return false;
  const c = yhteys();
  const Ctor = haeLahettavaLuokka(c, KAVELY_OTSAKE);
  if (typeof Ctor !== 'function') return false;
  muuriSiirto = { at: nyt, s, suunta, lisa };
  try { c.send(new Ctor(ruutu.x, ruutu.y)); } catch (err) { return false; }
  return true;
};
const kasitteleMuuriNappain = (ev) => {
  const suunta = ev && (ev.key === 'ArrowLeft' ? -1 : ev.key === 'ArrowRight' ? 1 : 0);
  if (!suunta || ev.ctrlKey || ev.altKey || ev.metaKey || ev.shiftKey) return;
  if (ev.isTrusted === false && ev._s1369Test !== true) return;
  const k = typeof document !== 'undefined' ? document.activeElement : null;
  if (k && (k.isContentEditable || (/^(INPUT|TEXTAREA|SELECT)$/.test(k.tagName || '') && k.value))) return;
  if (putkiCanvas || !vartijanaParvekkeella()) return;
  ev.preventDefault();
  ev.stopImmediatePropagation();
  siirryMuurilla(suunta);
};

const OMA_MERKKI_NOSTO = 128; // px ruudun pisteestä: muurin reunan ja vartijan reiän yläpuolella
let omaMerkki = null;
const poistaOmaMerkki = () => {
  if (omaMerkki) omaMerkki.remove();
  omaMerkki = null;
};
const paivitaOmaMerkki = () => {
  const o = !putkiCanvas && vartijanaParvekkeella() ? omaHahmo() : null;
  const l = o && typeof o.getLocation === 'function' ? o.getLocation() : null;
  const m = l && ruutuKohta(l);
  if (!m) { poistaOmaMerkki(); return; }
  if (!omaMerkki) {
    const el = document.createElement('div');
    el.setAttribute('data-squid1369', 'omamerkki');
    el.style.cssText = 'position:fixed;left:0;top:0;z-index:2;display:flex;align-items:center;gap:6px;pointer-events:none;user-select:none;';
    const nappi = (merkki, suunta) => {
      const n = document.createElement('button');
      n.type = 'button';
      n.textContent = merkki;
      n.style.cssText = 'pointer-events:auto;width:34px;height:34px;padding:0;border:2px solid #7dffa0;border-radius:50%;background:rgba(10,24,16,.88);color:#7dffa0;font:700 15px sans-serif;cursor:pointer;touch-action:manipulation;';
      n.addEventListener('click', (ev) => { ev.stopPropagation(); n.blur(); siirryMuurilla(suunta); });
      return n;
    };
    const keski = document.createElement('div');
    keski.style.cssText = 'text-align:center;color:#7dffa0;font:800 14px/1.1 sans-serif;text-shadow:0 0 3px #000,0 0 3px #000,0 1px 2px #000;';
    const nimi = document.createElement('div');
    nimi.textContent = onSuomi ? 'SINÄ' : 'YOU';
    const nuoli = document.createElement('div');
    nuoli.textContent = '▼';
    keski.appendChild(nimi);
    keski.appendChild(nuoli);
    el.appendChild(nappi('◀', -1));
    el.appendChild(keski);
    el.appendChild(nappi('▶', 1));
    document.body.appendChild(el);
    omaMerkki = el;
  }
  omaMerkki.style.transform = `translate(${m.x.toFixed(1)}px,${(m.y - OMA_MERKKI_NOSTO * m.sk).toFixed(1)}px) translate(-50%,-100%)`;
};

// ---- Paluulaatan teksti: näkyy vain, kun hiiri on laatan päällä (omistaja 1.1.2027 09:48). Puhelimessa kun oma hahmo on vieressä.
const PALUU_LAHELLA = 2; // ruutua laatan reunasta (puhelin)
let hiiriPaikka = null;
const seuraaHiirta = (ev) => {
  const t = ev && ev.target;
  hiiriPaikka = t && t.tagName === 'CANVAS' ? { x: ev.clientX, y: ev.clientY } : null;
};
let paluuMerkki = null;
const poistaPaluuMerkki = () => {
  if (paluuMerkki) paluuMerkki.el.remove();
  paluuMerkki = null;
  const q = lattia();
  if (q) q.poista('paluu');
};
const paivitaPaluuMerkki = () => {
  if (!paalla || putkiCanvas || typeof document.createElementNS !== 'function') { poistaPaluuMerkki(); return; }
  let nakyy = false;
  let kulmat = null;
  if (onMobiili()) {
    const o = omaHahmo();
    const l = o && typeof o.getLocation === 'function' ? o.getLocation() : null;
    nakyy = Boolean(l) && Math.max(PALUU.xMin - l.x, l.x - PALUU.xMax, PALUU.yMin - l.y, l.y - PALUU.yMax) <= PALUU_LAHELLA;
  }
  if (nakyy || hiiriPaikka) {
    kulmat = [[PALUU.xMin - 0.5, PALUU.yMin - 0.5], [PALUU.xMax + 0.5, PALUU.yMin - 0.5], [PALUU.xMax + 0.5, PALUU.yMax + 0.5], [PALUU.xMin - 0.5, PALUU.yMax + 0.5]]
      .map(([x, y]) => ruutuKohta({ x, y, z: 0.05 }));
    if (kulmat.some((k) => !k)) kulmat = null;
  }
  if (!kulmat || !(nakyy || pisteSisalla(hiiriPaikka, kulmat))) { poistaPaluuMerkki(); return; }
  if (!paluuMerkki) {
    const NS = 'http://www.w3.org/2000/svg';
    const el = document.createElementNS(NS, 'svg');
    el.setAttribute('data-squid1369', 'paluu');
    el.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:1;overflow:visible;';
    const t = document.createElementNS(NS, 'text');
    t.textContent = onSuomi ? 'TAKAISIN PELIIN' : 'BACK TO THE GAME';
    t.setAttribute('text-anchor', 'end');
    t.setAttribute('dominant-baseline', 'central');
    t.style.cssText = 'font-family:Verdana,Geneva,sans-serif;font-weight:700;fill:rgb(255,215,245);stroke:rgb(20,5,20);paint-order:stroke;stroke-linejoin:round;';
    el.appendChild(t);
    document.body.appendChild(el);
    paluuMerkki = { el, t };
  }
  const sk = kulmat[0].sk;
  const koko = Math.max(8, 11 * sk); // neonkyltti omistajan hyväksymästä luonnoksesta (1.1.2027 10:44)
  const q = lattia();
  if (q) q.aseta('paluu', 'laatta', () => q.laatta({ ...PALUU, z: 0.03, syvyys: 1.4, taytto: 'rgba(255,79,216,0.16)', viiva: '#ff9dea', paksuus: 2, hehku: '#ff4fd8', hehkunKoko: 6 }));
  // Teksti huoneen reunan alla mustalla, loppu laatan alakulman kohdalla: ei peitä vartijoita eikä pelaajia.
  paluuMerkki.t.setAttribute('x', (kulmat[2].x - 4 * sk).toFixed(1));
  paluuMerkki.t.setAttribute('y', (kulmat[2].y + 14 * sk + koko / 2).toFixed(1));
  paluuMerkki.t.setAttribute('font-size', koko.toFixed(1));
  paluuMerkki.t.setAttribute('stroke-width', (koko * 2 / 11).toFixed(2));
  const hehku = `drop-shadow(0 0 ${(koko * 1.5 / 11).toFixed(1)}px rgb(255,40,190)) drop-shadow(0 0 ${(koko * 3 / 11).toFixed(1)}px rgb(255,40,190))`;
  if (paluuMerkki.hehku !== hehku) paluuMerkki.el.style.filter = paluuMerkki.hehku = hehku;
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
  const nx = Math.round(o.x + W / 2 - s.x / s.nk);
  const ny = Math.round(o.y + H / 2 - s.y / s.nk);
  if (nx !== o.x || ny !== o.y) {
    o.x = nx;
    o.y = ny;
    e.setRoomInstanceRenderingCanvasOffset(huone, 1, o);
  }
};

const paivitaMerkit = () => {
  paivitaKoroste();
  paivitaNuolet();
  paivitaOmaMerkki();
  paivitaPaluuMerkki();
};
const piirronJalkeen = typeof window !== 'undefined' && window.squidPiirronJalkeen || null;
const lopetaMerkit = piirronJalkeen ? piirronJalkeen.lisaa(() => { if (paalla && kameraRaf) paivitaMerkit(); }) : null;

const kameraSilmukka = () => {
  kameraRaf = 0;
  if (!paalla) return;
  paivitaKamera();
  if (piirronJalkeen && typeof e.getRoomInstanceRenderingCanvas === 'function') piirronJalkeen.kaari(e.getRoomInstanceRenderingCanvas(huone, 1));
  paivitaMerkit();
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

// Omistaja 1.1.2027 02:45 ("se pitäs olla erillään"): hotellin huonekaluäänet ovat useimmilla nollassa, joten niiden liukuri
// ei vaikuta pelin ääniin. Vain huoneen oma kaiutinnappi mykistää.
const PELIN_AANI = 1;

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
  aaniNappi.innerHTML = mykka ? AANI_KUVA_POIS : AANI_KUVA_PAALLA;
  const teksti = kaanna(mykka ? 'Äänet mykistetty, ota ääni käyttöön' : 'Mykistä äänet');
  aaniNappi.title = teksti;
  if (typeof aaniNappi.setAttribute === 'function') {
    aaniNappi.setAttribute('aria-label', teksti);
    aaniNappi.setAttribute('aria-pressed', mykka ? 'true' : 'false');
  }
  if (aaniNappi.style) {
    aaniNappi.style.color = mykka ? '#ff7b7b' : '#fff';
    aaniNappi.style.borderColor = mykka ? '#b84b4b' : '#666';
    aaniNappi.style.opacity = mykka ? '0.95' : '1';
  }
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
  const vw = Math.max(1, Number(typeof window !== 'undefined' && window.innerWidth) || 800);
  const vh = Math.max(1, Number(typeof window !== 'undefined' && window.innerHeight) || 600);
  const napit = laskeSivuNapitSijainti(vw, vh);
  nappi.style.cssText = `position:fixed;left:${napit.left}px;top:${napit.mykkaTop}px;z-index:99998;pointer-events:auto;box-sizing:border-box;display:flex;align-items:center;justify-content:center;width:${NAPPI_KOKO_PX}px;height:${NAPPI_KOKO_PX}px;padding:0;border:2px solid #9aa4b2;border-radius:50%;background:rgba(16,18,24,.96);color:#fff;box-shadow:0 3px 12px rgba(0,0,0,.65);cursor:pointer;touch-action:manipulation;`;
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

// ---- Rundin tulostaulu: näkyy, kun Tab on pohjassa (omistaja 1.1.2027 05:18: "niinku CS")

let rundiRivit = [];
let rundiTaulu = null;
const piilotaRundi = () => {
  if (!rundiTaulu) return;
  rundiTaulu.remove();
  rundiTaulu = null;
};
const naytaRundi = () => {
  if (typeof document === 'undefined' || !document.body) return;
  piilotaRundi();
  const t = document.createElement('div');
  t.setAttribute('data-squid1369', 'rundi');
  t.style.cssText = 'position:fixed;left:50%;top:18%;transform:translateX(-50%);z-index:99999;pointer-events:none;width:min(620px,94vw);box-sizing:border-box;padding:14px 18px 16px;border-radius:8px;background:rgba(12,14,20,.96);border:2px solid #e8308a;color:#fff;font-family:sans-serif;';
  lisaaTauluTeksti(t, 'div', 'Rundin ampujat', 'font-size:18px;font-weight:800;margin-bottom:10px;');
  if (!rundiRivit.length) {
    lisaaTauluTeksti(t, 'div', 'Kukaan ei ole vielä ampunut.', 'font-size:14px;color:#c3cad6;');
  } else {
    const ruudukko = document.createElement('div');
    ruudukko.style.cssText = 'display:grid;grid-template-columns:minmax(0,1fr) repeat(5,auto);column-gap:18px;row-gap:6px;font-size:15px;align-items:baseline;';
    const solu = (teksti, css) => lisaaTauluTeksti(ruudukko, 'div', teksti, css);
    ['Pelaaja', 'Tapot', 'Pääosumat', 'Raajaosumat', 'Hudit', 'Tarkkuus'].forEach((o, i) => solu(o, `font-size:12px;color:#c3cad6;text-align:${i ? 'right' : 'left'};`));
    for (const r of rundiRivit) {
      const osui = r.tapot + r.osumat, kaikki = osui + r.hudit;
      const vari = r.nimi === omaNimi() ? 'color:#ff8fc4;font-weight:700;' : '';
      // Vain numero tulostauluun: ei nimiä pelin ilmoituksissa (kp 1.1.2027 09:19).
      const n = solu('', `overflow:hidden;text-overflow:ellipsis;white-space:nowrap;${vari}`);
      n.textContent = Number.isInteger(r.numero) ? pelaajaTeksti(r.numero) : kaanna('Pelaaja');
      for (const arvo of [r.tapot, r.paa, r.osumat, r.hudit, `${kaikki ? Math.round(100 * osui / kaikki) : 0} %`]) solu(String(arvo), `text-align:right;font-variant-numeric:tabular-nums;${vari}`);
    }
    t.appendChild(ruudukko);
  }
  document.body.appendChild(t);
  rundiTaulu = t;
};
// Sama taulu napista oikeassa reunassa, kaikille (omistaja 1.1.2027 06:43). Kiikarin ollessa auki nappi on piilossa.
let tulosNappi = null;
const paivitaTulosNappi = () => {
  if (!tulosNappi && paalla && typeof document !== 'undefined' && document.body) {
    const n = document.createElement('button');
    n.type = 'button';
    n.setAttribute('data-squid1369', 'tulosnappi');
    n.textContent = kaanna(onKosketusnaytto() ? 'Tulokset' : 'Tulokset (Tab)');
    n.style.cssText = 'position:fixed;right:12px;top:calc(50% - 58px);z-index:99997;min-width:' + (onKosketusnaytto() ? 76 : 131) + 'px;height:48px;padding:0 12px;border:2px solid #9aa4b2;border-radius:10px;background:rgba(16,18,24,.96);color:#fff;font:700 14px sans-serif;touch-action:manipulation;';
    for (const t of ['pointerdown', 'mousedown', 'mouseup']) n.addEventListener(t, estaaAaniKohdistus);
    n.addEventListener('click', (ev) => {
      if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
      if (rundiTaulu) piilotaRundi(); else naytaRundi();
    });
    document.body.appendChild(n);
    tulosNappi = n;
  }
  if (tulosNappi) tulosNappi.style.display = putkiCanvas ? 'none' : '';
};
const poistaTulosNappi = () => {
  if (tulosNappi) tulosNappi.remove();
  tulosNappi = null;
};
const asetaRundi = (rivit) => {
  const luku = (v) => Math.max(0, Math.round(Number(v) || 0));
  rundiRivit = (Array.isArray(rivit) ? rivit : []).filter((r) => r && (r.nimi || Number.isInteger(r.numero)))
    .map((r) => ({ nimi: String(r.nimi || ''), numero: Number.isInteger(r.numero) ? r.numero : null, tapot: luku(r.tapot), paa: luku(r.paa), osumat: luku(r.osumat), hudit: luku(r.hudit) }));
  if (rundiTaulu) naytaRundi();
};
const kasitteleRundiNappain = (ev) => {
  if (!ev || ev.key !== 'Tab') return;
  if (ev.isTrusted === false && ev._s1369Test !== true) return;
  if (ev.type === 'keyup') return piilotaRundi();
  if (ev.ctrlKey || ev.altKey || ev.metaKey || ev.shiftKey || !paalla) return;
  if (typeof ev.preventDefault === 'function') ev.preventDefault();
  if (typeof ev.stopImmediatePropagation === 'function') ev.stopImmediatePropagation();
  if (!ev.repeat && !rundiTaulu) naytaRundi();
};

// ---- Tilastot-taulu ja avauskuvake (mykistyskuvakkeen vieressä, oletuksena kiinni)

let tauluNappi = null;
let tauluPaneeli = null;
let tauluSisalto = null;
let tauluSuljeNappi = null;
let tauluAuki = false;

const lisaaTauluTeksti = (parent, tag, teksti, css = '') => {
  const el = document.createElement(tag);
  if (css && el.style) el.style.cssText = css;
  el.textContent = kaanna(teksti);
  if (parent && typeof parent.appendChild === 'function') parent.appendChild(el);
  return el;
};

const paivitaTauluSisalto = () => {
  if (!tauluSisalto || typeof document === 'undefined') return;
  tauluSisalto.innerHTML = '';
  const oma = tilastotData.oma || { ms: null, kuolemat: 0, ampumiset: 0 };
  const h = tilastotData.huone;
  if (h) {
    const rivi = document.createElement('div');
    if (rivi.style) rivi.style.cssText = 'display:flex;justify-content:space-between;gap:6px;font-size:12px;color:#fff;margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid rgba(255,255,255,0.12);';
    rivi.title = kaanna('Koko huoneen kaikki kierrokset: maaliin päässeet / yrittäneet');
    lisaaTauluTeksti(rivi, 'span', 'Läpi päässeet / yrittäneet', 'white-space:nowrap;');
    lisaaTauluTeksti(rivi, 'span', `${h.lapi} / ${h.yritykset}`, 'color:#a8e6c1;font-weight:700;white-space:nowrap;');
    tauluSisalto.appendChild(rivi);
    if (Number.isFinite(tilastotData.kuolemiaYht)) {
      rivi.style.cssText += 'margin-bottom:2px;padding-bottom:0;border-bottom:none;';
      const k = document.createElement('div');
      k.style.cssText = 'display:flex;justify-content:space-between;gap:6px;font-size:12px;color:#fff;margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid rgba(255,255,255,0.12);';
      lisaaTauluTeksti(k, 'span', 'Kuolemia yhteensä', 'white-space:nowrap;');
      lisaaTauluTeksti(k, 'span', String(tilastotData.kuolemiaYht), 'color:#ff8a8a;font-weight:700;white-space:nowrap;');
      tauluSisalto.appendChild(k);
    }
  }
  lisaaTauluTeksti(
    tauluSisalto,
    'div',
    `Oma aika: ${muotoileYlitysAika(oma.ms)}`,
    'font-size:12px;color:#dfe7f0;margin-bottom:2px;'
  );
  lisaaTauluTeksti(
    tauluSisalto,
    'div',
    `Omat osumat: ${Number(oma.ampumiset) || 0}`,
    'font-size:12px;color:#dfe7f0;margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid rgba(255,255,255,0.12);'
  );

  lisaaTauluTeksti(
    tauluSisalto,
    'div',
    'Nopeimmat ylitykset',
    'font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:#e0a856;margin-bottom:4px;'
  );
  if (!tilastotData.ennatykset.length) {
    lisaaTauluTeksti(tauluSisalto, 'div', 'Ei vielä tuloksia.', 'font-size:12px;color:rgba(255,255,255,0.55);margin-bottom:8px;');
  } else {
    tilastotData.ennatykset.forEach((r, idx) => {
      const rivi = document.createElement('div');
      if (rivi.style) rivi.style.cssText = 'display:flex;justify-content:space-between;gap:8px;font-size:12px;padding:2px 0;color:#fff;';
      lisaaTauluTeksti(rivi, 'span', `${idx + 1}. ${String(r.nimi || '')}`, 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;');
      lisaaTauluTeksti(rivi, 'span', muotoileYlitysAika(Number(r.ms)), 'color:#a8e6c1;white-space:nowrap;');
      tauluSisalto.appendChild(rivi);
    });
  }

  lisaaTauluTeksti(
    tauluSisalto,
    'div',
    'Eniten ampuneet',
    'font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:#f3a6d0;margin:10px 0 4px;'
  );
  const ampLista = Array.isArray(tilastotData.ampumiset) ? tilastotData.ampumiset : [];
  if (!ampLista.length) {
    lisaaTauluTeksti(tauluSisalto, 'div', 'Ei vielä osumia.', 'font-size:12px;color:rgba(255,255,255,0.55);');
  } else {
    ampLista.forEach((r, idx) => {
      const rivi = document.createElement('div');
      if (rivi.style) rivi.style.cssText = 'display:flex;justify-content:space-between;gap:8px;font-size:12px;padding:2px 0;color:#fff;';
      lisaaTauluTeksti(rivi, 'span', `${idx + 1}. ${String(r.nimi || '')}`, 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;');
      lisaaTauluTeksti(rivi, 'span', `${Number(r.maara) || 0}`, 'color:#ffc4e5;white-space:nowrap;');
      tauluSisalto.appendChild(rivi);
    });
  }
};

// Ohjenappi tilastojen ja äänen alla (omistaja 1.1.2027 06:24): säännöt ja ohjaimet.
const OHJEET = onSuomi ? [
  ['Pelaaja', ['Kävele, kun nukke katsoo poispäin. Pysähdy, kun se kääntyy.', 'Myös eleet ja tanssi lasketaan liikkeeksi.', 'Toisen pelaajan takana nukke ei näe sinua.', 'Ehdi maaliin ennen kuin aika loppuu.']],
  ['Ampuja', [TEKSTIT.ohjeAmpuja || 'Loungen vasen pukukoppi antaa vartijan asun. Kävele portaat ylös muurille.', 'Ammu vain pelaajia, joilla on punainen kallo.', 'Pää ja vartalo tappavat, käsi ja jalka vain haavoittavat.', 'Jokainen tappo antaa 1 s lisää.']],
  ['Ohjaimet', ['Oikea klikkaus kenttään: kiikari siihen kohtaan', 'Vasen klikkaus kiikarissa: ammu', 'Rulla: zoom. Rullan painallus: automaattinen zoom', 'Oikea klikkaus: sulje kiikari', 'Tab pohjassa: rundin ampujat']],
] : [
  ['Player', ['Walk while the doll looks away. Stop when it turns.', 'Emotes and dancing count as moving too.', 'The doll cannot see you behind another player.', 'Reach the finish before time runs out.']],
  ['Sniper', [TEKSTIT.ohjeAmpujaEn || 'The left booth in the lounge gives the guard outfit. Walk up the stairs to the wall.', 'Shoot only players with a red skull.', 'Head and body kill, arms and legs only wound.', 'Every kill adds 1 s.']],
  ['Controls', ['Right click the field: scope to that spot', 'Left click in scope: shoot', 'Scroll: zoom. Middle click: auto zoom', 'Right click: close the scope', 'Hold Tab: round snipers']],
];
let ohjeNappi = null;
let ohjePaneeli = null;
const asetaOhjeAuki = (auki) => {
  if (!ohjePaneeli) return;
  if (auki) asetaTauluAuki(false);
  ohjePaneeli.style.display = auki ? 'block' : 'none';
  ohjeNappi.setAttribute('aria-expanded', auki ? 'true' : 'false');
};
const luoOhjeUi = () => {
  if (ohjeNappi || !tauluNappi) return;
  const nappi = document.createElement('button');
  nappi.type = 'button';
  nappi.className = 's1369-ohje-nappi';
  nappi.textContent = '?';
  nappi.title = kaanna('Ohje');
  nappi.setAttribute('aria-label', kaanna('Ohje'));
  nappi.setAttribute('aria-expanded', 'false');
  nappi.style.cssText = tauluNappi.style.cssText + 'font:800 24px/1 Ubuntu,sans-serif;';
  const paneeli = document.createElement('div');
  paneeli.className = 's1369-ohje';
  paneeli.setAttribute('data-squid1369', 'ohje');
  paneeli.style.cssText = tauluPaneeli.style.cssText;
  paneeli.style.display = 'none';
  for (const t of ['pointerdown', 'mousedown', 'mouseup', 'click']) paneeli.addEventListener(t, estaaAaniKohdistus);
  for (const t of ['pointerdown', 'mousedown', 'mouseup']) nappi.addEventListener(t, estaaAaniKohdistus);
  nappi.addEventListener('click', (ev) => {
    if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
    asetaOhjeAuki(paneeli.style.display === 'none');
  });
  OHJEET.forEach(([otsikko, rivit], i) => {
    lisaaTauluTeksti(paneeli, 'div', otsikko, `font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:${['#a8e6c1', '#f3a6d0', '#e0a856'][i]};margin:${i ? 12 : 0}px 0 4px;`);
    for (const r of rivit) lisaaTauluTeksti(paneeli, 'div', r, 'font-size:12px;line-height:1.35;color:#fff;margin-bottom:5px;');
  });
  document.body.appendChild(nappi);
  document.body.appendChild(paneeli);
  ohjeNappi = nappi;
  ohjePaneeli = paneeli;
  sijoitaUi();
};
const poistaOhjeUi = () => {
  if (ohjeNappi) ohjeNappi.remove();
  if (ohjePaneeli) ohjePaneeli.remove();
  ohjeNappi = null;
  ohjePaneeli = null;
};

const asetaTauluAuki = (arvo) => {
  tauluAuki = Boolean(arvo);
  if (tauluNappi && typeof tauluNappi.setAttribute === 'function') {
    tauluNappi.setAttribute('aria-expanded', tauluAuki ? 'true' : 'false');
  }
  if (tauluPaneeli && tauluPaneeli.style) {
    tauluPaneeli.style.display = tauluAuki ? 'block' : 'none';
  }
  if (tauluAuki) paivitaTauluSisalto();
};

const vaihdaTaulu = (ev) => {
  if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
  asetaOhjeAuki(false);
  asetaTauluAuki(!tauluAuki);
};

const suljeTaulu = (ev) => {
  if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
  asetaTauluAuki(false);
};

const luoTauluUi = () => {
  if (tauluNappi || typeof document === 'undefined' || !document.body) return;
  const nappi = document.createElement('button');
  nappi.type = 'button';
  nappi.className = 's1369-ennatykset-nappi';
  nappi.innerHTML = TAULU_KUVA;
  nappi.title = kaanna('Tilastot');
  if (typeof nappi.setAttribute === 'function') {
    nappi.setAttribute('aria-label', kaanna('Tilastot'));
    nappi.setAttribute('aria-expanded', 'false');
  }
  const vw = Math.max(1, Number(typeof window !== 'undefined' && window.innerWidth) || 800);
  const vh = Math.max(1, Number(typeof window !== 'undefined' && window.innerHeight) || 600);
  const napit = laskeSivuNapitSijainti(vw, vh);
  const tp = laskeTauluSijainti(vw, vh);
  nappi.style.cssText = `position:fixed;left:${napit.left}px;top:${napit.tauluTop}px;z-index:99998;pointer-events:auto;box-sizing:border-box;display:flex;align-items:center;justify-content:center;width:${NAPPI_KOKO_PX}px;height:${NAPPI_KOKO_PX}px;padding:0;border:2px solid #f3c669;border-radius:50%;background:rgba(16,18,24,.96);color:#f3c669;box-shadow:0 3px 12px rgba(0,0,0,.65);cursor:pointer;touch-action:manipulation;`;
  if (typeof nappi.addEventListener === 'function') {
    for (const t of ['pointerdown', 'mousedown', 'mouseup']) nappi.addEventListener(t, estaaAaniKohdistus);
    nappi.addEventListener('click', vaihdaTaulu);
  }
  document.body.appendChild(nappi);
  tauluNappi = nappi;

  const paneeli = document.createElement('div');
  paneeli.className = 's1369-ennatykset';
  if (typeof paneeli.setAttribute === 'function') paneeli.setAttribute('data-squid1369', 'ennatykset');
  paneeli.style.cssText = `position:fixed;left:${tp.left}px;top:${tp.top}px;z-index:99998;pointer-events:auto;box-sizing:border-box;width:${tp.width}px;max-height:${tp.maxHeight}px;overflow-y:auto;padding:12px 14px;border:1.5px solid #666;border-radius:10px;background:rgba(16,18,24,.96);color:#fff;font-family:sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.6);display:none;`;
  if (paneeli.style) paneeli.style.display = 'none';
  if (typeof paneeli.addEventListener === 'function') {
    for (const t of ['pointerdown', 'mousedown', 'mouseup', 'click']) paneeli.addEventListener(t, estaaAaniKohdistus);
  }

  const ylarivi = document.createElement('div');
  if (ylarivi.style) ylarivi.style.cssText = 'display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;';
  lisaaTauluTeksti(ylarivi, 'div', 'Tilastot', 'font-size:14px;font-weight:700;color:#fff;');
  const sulje = document.createElement('button');
  sulje.type = 'button';
  sulje.textContent = '×';
  sulje.title = kaanna('Sulje');
  if (typeof sulje.setAttribute === 'function') sulje.setAttribute('aria-label', kaanna('Sulje'));
  sulje.style.cssText = 'border:none;background:transparent;color:#ccc;font-size:18px;line-height:1;padding:0 4px;cursor:pointer;';
  if (typeof sulje.addEventListener === 'function') {
    for (const t of ['pointerdown', 'mousedown', 'mouseup']) sulje.addEventListener(t, estaaAaniKohdistus);
    sulje.addEventListener('click', suljeTaulu);
  }
  ylarivi.appendChild(sulje);
  paneeli.appendChild(ylarivi);

  const sisalto = document.createElement('div');
  paneeli.appendChild(sisalto);
  document.body.appendChild(paneeli);

  tauluPaneeli = paneeli;
  tauluSisalto = sisalto;
  tauluSuljeNappi = sulje;
  paivitaTauluSisalto();
};

const poistaTauluUi = () => {
  tauluAuki = false;
  if (tauluNappi) {
    if (typeof tauluNappi.removeEventListener === 'function') {
      for (const t of ['pointerdown', 'mousedown', 'mouseup']) tauluNappi.removeEventListener(t, estaaAaniKohdistus);
      tauluNappi.removeEventListener('click', vaihdaTaulu);
    }
    if (typeof tauluNappi.remove === 'function') tauluNappi.remove();
    else if (tauluNappi.parentNode && typeof tauluNappi.parentNode.removeChild === 'function') tauluNappi.parentNode.removeChild(tauluNappi);
    tauluNappi = null;
  }
  if (tauluSuljeNappi) {
    if (typeof tauluSuljeNappi.removeEventListener === 'function') {
      for (const t of ['pointerdown', 'mousedown', 'mouseup']) tauluSuljeNappi.removeEventListener(t, estaaAaniKohdistus);
      tauluSuljeNappi.removeEventListener('click', suljeTaulu);
    }
    tauluSuljeNappi = null;
  }
  if (tauluPaneeli) {
    if (typeof tauluPaneeli.removeEventListener === 'function') {
      for (const t of ['pointerdown', 'mousedown', 'mouseup', 'click']) tauluPaneeli.removeEventListener(t, estaaAaniKohdistus);
    }
    if (typeof tauluPaneeli.remove === 'function') tauluPaneeli.remove();
    else if (tauluPaneeli.parentNode && typeof tauluPaneeli.parentNode.removeChild === 'function') tauluPaneeli.parentNode.removeChild(tauluPaneeli);
    tauluPaneeli = null;
  }
  tauluSisalto = null;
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
  const vol = PELIN_AANI;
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
  const vol = PELIN_AANI;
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
  const vol = PELIN_AANI;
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
  const vol = PELIN_AANI;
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
// Kello ja säleikkö ovat 6 ruutua takana ja 6 alempana kuin piirtopaikka (23,9,17.2): sama kohta ruudulla,
// syvyyttä 8,53 enemmän. Nosto palauttaa järjestyksen puuhun ja muuriin.
const ETUALA_KELLORIVI = 8.5277;
const ETUALA_KELLO = 5 + ETUALA_KELLORIVI; // säleikkö ulottuu kellosta 3 ruutua eteenpäin
const ETUALA_SALE = 1 + ETUALA_KELLORIVI; // muurinpala kellon ruudussa peitti viereisen säleen reunan (0,66 syvyyttä)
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
const POSSU_ID = AS.possuId || 1033100;
// Säästöpossun täyttymisen kuvat ovat esineessä valmiina (tilat 0-5). Tila vaihtuu vain omassa näkymässä.
const paivitaPossu = (tila = palvelinTila && Number(palvelinTila.possu)) => {
  const o = e.getRoomObject(huone, POSSU_ID, KAT_LATTIA);
  if (!o || typeof o.setState !== 'function' || !Number.isInteger(tila) || tila < 0 || tila > 5) return;
  if (o.getState(0) !== tila) o.setState(tila, 0);
};
const piilotetutPortit = new Set();
const paivitaEtualat = () => {
  for (const o of e.getRoomObjects(huone, KAT_LATTIA) || []) {
    if (!o || !o.model || typeof o.model.getValue !== 'function' || typeof o.getLocation !== 'function') continue;
    if (String(o.type).endsWith('re_linette')) { nostaEteen(o, ETUALA_SALE); continue; }
    if (Number(o.model.getValue('furniture_type_id')) !== PORTTI_TYPE_ID) continue;
    const l = o.getLocation();
    if (l && Math.round(l.x) === PORTTI.xMin && Math.round(l.y) === PORTTI.y) nostaEteen(o, ETUALA_PORTTI);
    // Lasiportti on näkymätön este: kävely estyy ja aukeaa kuten ennen, kuvaa ei piirretä.
    if (l && Math.round(l.y) === PORTTI.y && typeof o.model.setValue === 'function' && o.model.getValue('furniture_alpha_multiplier') !== 0) {
      o.model.setValue('furniture_alpha_multiplier', 0);
      piilotetutPortit.add(o);
    }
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
  for (const o of piilotetutPortit) { try { o.model.setValue('furniture_alpha_multiplier', 1); } catch (err) {} }
  piilotetutPortit.clear();
};

// ---- Käynnistys

asennaKoukku();
asennaSniperKuuntelija();
asennaEfektiKuuntelijat();
asennaUiResize();
luoAaniNappi();
luoTauluUi();
luoOhjeUi();
// Muurin kävelytason palikoiden piilotus ja reunaviipaleet ovat tiedostossa huoneet/1369-muuri.js.
const uiAjastin = setInterval(() => {
  if (!paalla) return;
  if (!tarkistaHuone()) return;
  asennaKoukku();
  asennaSniperKuuntelija();
  asennaEfektiKuuntelijat();
  tarkistaOmaSijainti();
  raportoiPorttiJosMuuttui();
  paivitaEtualat();
  paivitaVartijaAsut();
  paivitaMakaavat();
  paivitaUi();
  paivitaZoomVinkki();
  varmistaEfektiSilmukka();
  if (putkiCanvas && putkiKierto && haeKanvas() && haeKanvas() !== putkiKierto.cv) {
    suljeKaukoputki();
  }
  if (putkiCanvas && putkiKierto) putkiSiirrot(false);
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
  poistaPiiloLippu();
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
  poistaUiResize();
  poistaZoomVinkki();
  if (ui && ui.parentNode) ui.parentNode.removeChild(ui);
  ui = null;
  nollaaKuolemaIlmoitukset(true);
  sammutaAanet();
  if (ac) {
    try { if (typeof ac.close === 'function') ac.close(); } catch (err) {}
    ac = null;
  }
  nukkeAani = null;
  poistaAaniNappi();
  paivitaPossu(0);
  poistaKoroste();
  poistaNuolet();
  poistaOmaMerkki();
  poistaPaluuMerkki();
  if (supervetoAjastin) { clearInterval(supervetoAjastin); supervetoAjastin = null; }
  if (lopetaMerkit) lopetaMerkit();
  if (kiikariNapit) kiikariNapit.laatikko.remove();
  poistaKiikariNapit();
  poistaTulosNappi();
  poistaOhjeUi();
  poistaTauluUi();
  suljeKaukoputki();
  if (uusinta3d) {
    try { uusinta3d.pois(); } catch (err) {}
    uusinta3d = null;
  }
  if (putki3dOhjain) {
    try { putki3dOhjain.pois(); } catch (err) {}
    putki3dOhjain = null;
  }
  vapautaPutki3dVarasto();
  poistaKillCam();
  poistaSniperKuuntelija();
  poistaEfektiKuuntelijat();
  poistaEfektiCanvas();
  asetaKuplatLapi(false); // muuten puhekuplien klikkaus jäisi pois päältä muissakin huoneissa
  poistaAsuKoukku();
  poistaSijaintiKoukku();
  palautaKaikkiMakaavat();
  poistaViiveKoukut(); // viimeisenä: muut koukut ovat tämän päällä
  poistaKoukku();
  palautaKaikkiEsineSuunnat();
  palautaEsineTilat();
  palautaEtualat();
  if (window.squid1369Testi && typeof window.squid1369Testi.tyhjenna === 'function') {
    window.squid1369Testi.tyhjenna();
  }
  if (window.squid1369Peli === tila) delete window.squid1369Peli;
};

const tila = window.squid1369Peli = {
  versio: 'huone-1369-peli',
  get yhteysAuki() { return yhteysAuki; },
  _viive: { viivasta, jono: (id) => { const v = viivastetyt.get(id); return v ? { maara: v.jono.length, alku: v.alku && v.alku.l, asento: v.asento, valit: v.jono.slice(1).map((q, i) => q.at - v.jono[i].at) } : null; } },
  _kiikarissaMaassa: kiikarissaMaassa,
  _juovat: aktiivisetJuovat,
  get kaukoputki() { return Boolean(putkiKierto || putki3dAuki); },
  vaihe: () => (palvelinTila ? palvelinTila.vaihe : null),
  tila: () => palvelinTila,
  ammu: (kohde) => lahetaPalvelimelle(rakennaAmmuViesti(kohde)),
  tilastot: () => tilastotData,
  vartija: (paalla_) => lahetaPalvelimelle({ t: 'vartija', paalla: Boolean(paalla_) }),
  get mykka() { return mykka; },
  mykista: asetaMykka,
  kalusteKuva: (id) => {
    try { return kokoaKalusteKuva(e.getRoomObject(huone, id, KAT_LATTIA)); } catch (err) { return null; }
  },
  putki3dOhjain: () => haePutki3dOhjain(),
  piirraUusinta3d,
  uusinta3dValmiiksi: (q) => { // kentän rakentaminen vie yli 100 ms: se tehdään tauolla eikä uusinnan alussa
    try { return Boolean(uusinta3d && uusinta3d.onAuki()) || Boolean(piirraUusinta3d({ ampuja: { x: 20, y: 0 }, katse: { x: 20, y: 30 }, fov: 30, ...q })); } catch (err) { return false; }
  },
  piirraIskuEfekti,
  piirraKaukoputki,
  piirraLaukausEfekti,
  piirraKohdeMerkki,
  suomi: onSuomi, // telkkari näyttää tekstit samalla kielellä
  taustaKuvat: (tuore = false) => {
    if (tuore && !putki3dAuki) vapautaPutki3dVarasto();
    return luePutki3dKuvat();
  },
  loki,
  pois,
};

return pois;
