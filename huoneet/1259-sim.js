// Huone 1259 ajopeli: säädettävät arvot, ajofysiikka, maailma lohkoina ja kisa. Sama tiedosto ajetaan clientissä (globalThis.A1259)
//   ja pelipalvelimella (node: require). Ei DOMia, ei verkkoa.
// Koordinaatit ovat huoneen ruutuja: pääsuora on y 21-26, ajosuunta +x, ja maailma jatkuu huoneen ulkopuolelle samoilla luvuilla.
'use strict';
(function (juuri) {
  // EHDOTUS (Klankku 30.12.2026), kp saa muuttaa: tallin luvut rallirahana. Rallirahaa on vain tässä pelissä, sitä ei voi vaihtaa hotellin kolikoihin eikä toisinpäin.
  const HINNAT = [100, 200, 400];   // osan hinta tasolle 1, 2 ja 3
  const PALKKIO = { kierros: 100, ennatys: 50, voitettu: 50 };   // maaliin ajettu kierros, oma ennätys lisää, jokainen kisassa voitettu kuski
  // EHDOTUS (Klankku 30.12.2026), kp saa muuttaa: kolhut ja korjaamo. raja = törmäysnopeus (ruutua/s), jota hiljempaa ei tule vauriota, kerroin = vaurioprosenttia jokaisesta rajan ylittävästä ruudusta sekunnissa,
  // hidastus = huippunopeudesta lähtevä osa, kun vaurio on 100 % (romukin siis ajaa), hinta = rallirahaa vaurioprosentilta, vali = ms, jonka sisällä uusi osuma on samaa kolaria. 1v1 ja ralli ajetaan ilman vaurioita.
  const VAURIO = { raja: 8, kerroin: 0.5, hidastus: 0.15, hinta: 0.3, vali: 500 };
  const kolhu = v => Math.max(0, Math.round((v - VAURIO.raja) * VAURIO.kerroin));   // törmäysnopeus -> vaurioprosentteja
  const korjausHinta = vaurio => Math.ceil(vaurio * VAURIO.hinta);
  // EHDOTUS (Klankku 30.12.2026), kp saa muuttaa. siima = ruutuja kävelijästä kohoon, odotus = nykäisyyn kuluva aika (ms, vähin ja suurin), aika = ms, jonka aikana pitää vetää, osuus = kalan yleisyys
  const ONGINTA = { siima: 3, odotus: [3000, 9000], aika: 1500, kalat: [
    { nimi: 'Särki', osuus: 40, raha: 2 }, { nimi: 'Ahven', osuus: 30, raha: 4 }, { nimi: 'Hauki', osuus: 14, raha: 10 }, { nimi: 'Kuha', osuus: 6, raha: 20 }, { nimi: 'Vanha saapas', osuus: 10, raha: 0 },
  ] };
  // Koearvot: näitä ei ole vielä päätetty.
  const ASETUS = {
    huippu: 22,         // ruutua sekunnissa tiellä
    nurmiKerroin: 0.7,  // huippunopeus tien ulkopuolella
    kiihtyvyys: 22,     // ruutua/s² paikaltaan; hiipuu huippunopeutta kohti
    hiipuminen: 0.85,   // kuinka suuri osa kiihtyvyydestä on kadonnut huippunopeudessa
    jarru: 22,          // ruutua/s², vastanäppäin
    pito: 18,           // ruutua/s², sivuttaisliikkeen vaimennus käännöksessä
    kitka: 9,           // ruutua/s², näppäimet ylhäällä
    kimmo: 0.5,         // törmäyksessä takaisin kimpoava osa
    jousi: 40,          // tönäistyn parkkiauton palautusjousi (1/s²)
    vaimennus: 9,       // ja sen vaimennus (1/s)
    tonaisy: 0.35,      // osa törmäysnopeudesta, joka siirtyy parkissa olevaan autoon
    autonSade: 0.9,     // esteosuman säde ruutuina
    lahetysMs: 50,      // oman tilan lähetys palvelimelle
    valitysMs: 50,      // palvelin lähettää muiden tilat
    uudelleenMs: 5000,  // katkenneen palvelinyhteyden uusi yritys
    kameraNopeus: 1.5,  // kuinka nopeasti kamera liukuu auton keskittämiseen paikaltaan
    kameraVauhti: 4,    // lisää huippunopeudessa, ettei auto karkaa ruudulta
    paikoitusSade: 1.5, // näin lähellä omaa paikkaa pysähtynyt auto on parkissa (ruutua)
    kuskiKorkeus: 24,   // kuljettajan yläosan alareuna pikseleinä auton keskikohdan yläpuolella
    lohko: 16,          // lohkon sivu ruutuina
    laskentaS: 3,       // lähtölaskenta
    siemen: 443,
    sivuMaasto: 12,     // näin monta ruutua tien sivulle pääsee ajamaan; kauempana on tiheä metsä, kallio tai järvi
    soraPito: 0.35,     // soralla sivuttaisliike vaimenee näin paljon heikommin (luisto)
    soraKiihtyvyys: 0.85,
    boosti: 1.35,       // vauhtilaatta ja shift-boosti nostavat huippunopeuden näin moninkertaiseksi
    boostiVeto: 1.8,    // shift-boostin kiihtyvyyden kerroin
    boostiS: 2.5,       // täysi mittari kestää boostia näin monta sekuntia
    boostiTaytto: 14,   // ja täyttyy tyhjästä näin monessa sekunnissa
    // EHDOTUS (Klankku 30.12.2026), kp saa muuttaa: hyppy kasvaa vauhdin mukana. Huippuvauhdilla noin 17 ruutua ja selvästi toisen auton yli, boostilla noin 30, hiljaa vain pomppu.
    hyppy: 0.36,        // hyppyrin nousunopeus = vauhti * tämä (ruutua/s korkeutta)
    painovoima: 21,
    ramppi: 0.56,       // hyppyrin huulen korkeus (ruutua), pituus RAMPIN_PITUUS
  };
  // EHDOTUS (Klankku 30.12.2026), kp saa muuttaa osien vaikutuksia. Osan taso 0..HINNAT.length muuttaa ajoasetuksia. Peli ajaa niillä ja palvelin tarkistaa niillä nopeuden.
  const OSAT = {
    moottori: { nimi: 'Moottori', kuvaus: 'Lisää huippunopeutta ja kiihdytystä', vaikuta: (A, n) => { A.huippu *= 1 + .04 * n; A.kiihtyvyys *= 1 + .08 * n; } },
    turbo: { nimi: 'Turbo', kuvaus: 'Boosti kestää pidempään ja latautuu nopeammin', vaikuta: (A, n) => { A.boostiS += .5 * n; A.boostiTaytto -= 2 * n; } },
    renkaat: { nimi: 'Renkaat', kuvaus: 'Pitävät soralla ja nurmella', vaikuta: (A, n) => { A.soraPito += .15 * n; A.soraKiihtyvyys += .05 * n; A.nurmiKerroin += .06 * n; } },
  };
  const viritetty = (osat = {}, vaurio = 0) => { const A = { ...ASETUS }; for (const [k, o] of Object.entries(OSAT)) o.vaikuta(A, osat[k] || 0); A.huippu *= 1 - VAURIO.hidastus * vaurio / 100; return A; };
  // Vaihdettava lista tien ja maiseman esineistä (lib = classname, tila = kalusteen state). Samat esineet kuin huoneessa 1259.
  const LISTA = {
    // huoneen tie x-akselin suuntaan: kaistat y0 .. y0+leveys-1, asfalttipalat samassa tahdissa kuin huoneen omat (x = 1, 4, 7 ...)
    // kerrostalojen kuvat kuvat/1259/<avain>.png: kuvan vasen ylänurkka ankkuriruudun keskeltä ja koko pikseleinä
    talot: {
      'talo-tiili': { x0: -205, y0: -327, lev: 411, kork: 504 },
      'talo-kerma': { x0: -141, y0: -281, lev: 347, kork: 426 },
      'talo-lasi': { x0: -205, y0: -600, lev: 411, kork: 777 },
      'talo-sininen': { x0: -205, y0: -281, lev: 347, kork: 426 },
      'talo-korkea': { x0: -205, y0: -519, lev: 411, kork: 696 },
      'talo-hotelli': { x0: -205, y0: -409, lev: 475, kork: 618 },
      'talo-mata1': { x0: -141, y0: -185, lev: 347, kork: 330 },
      'talo-mata2': { x0: -205, y0: -217, lev: 347, kork: 362 },
      'talo-teatteri': { x0: -221, y0: -249, lev: 491, kork: 458 },
      'talo-halli': { x0: -205, y0: -185, lev: 411, kork: 362 },
      'talo-diner': { x0: -141, y0: -122, lev: 347, kork: 267 },
      'talo-kahvila': { x0: -141, y0: -122, lev: 347, kork: 267 },
      'talo-pizza': { x0: -141, y0: -122, lev: 347, kork: 267 },
      'talo-levyt': { x0: -141, y0: -122, lev: 347, kork: 267 },
      'talo-kello': { x0: -132, y0: -510, lev: 265, kork: 623 },
      'talo-parkki': { x0: -195, y0: -315, lev: 455, kork: 524 },
      'talo-kulma': { x0: -269, y0: -409, lev: 539, kork: 650 },
      'talo-maamerkki': { x0: -269, y0: -799, lev: 539, kork: 1040 },
      'talo-hotelli2': { x0: -230, y0: -473, lev: 436, kork: 650 },
    },
    tie: { y0: 21, leveys: 6, x0: 1, palakoko: 3, pala: { lib: 'Yvess5_MKart_Rue_Droit_1', tila: 1 }, lahtoX: 28, ovi: { x: 0, y: 25 },   // oviruutu: huoneen lattiamaali näkyy siinä, joten tie piirretään sen päälle
      kaarre: { lib: 'Yvess5_MKart_Rue_Turne_2', tila: 0 }, sisakaarre: { lib: 'Yvess5_MKart_Rue_Turne_1', tila: 0 } },
    // maa 2x2 paloista, joista leikataan ruudut
    // savy: väri, jolla 2x2-kalusteen kuva kerrotaan (valkoinen = ennallaan)
    maa: {
      nurmi: { lib: 'country_grass', tila: 0 }, hiekka: { lib: 'dino_c15_floor', tila: 1, ruohoinen: 0 }, vesi: { lib: 'bw_water_2', tila: 0 },
      metsa: { lib: 'country_grass', tila: 0, savy: '#8fae86' }, sammal: { lib: 'lt_patch', tila: 0, savy: '#b9cbb0' }, niitty: { lib: 'country_grass', tila: 0, savy: '#eaffb4' },
      ranta: { lib: 'dino_c15_floor', tila: 1, savy: '#fff3d6' }, multa: { lib: 'country_soil', tila: 0 }, vilja: { lib: 'country_grass', tila: 0, savy: '#ffd977' },
      jalkakaytava: { lib: 'es_sidewalk', tila: 0 }, tori: { lib: 'paris_c15_pavement', tila: 0 }, kivi: { lib: 'xmas12_floortile', tila: 0 }, kallio: { lib: 'dino_c15_floor', tila: 1, savy: '#a9a5a8' },
    },
    // tämän alueen (x0 <= x < x1) sisällä huoneen omat kalusteet ovat maisema; sinne ei synny mitään
    huone: { x0: 1, y0: 1, x1: 49, y1: 49 },
  };
  // Kartta: jokainen alue omassa tiedostossaan (huoneet/1259-kartta/, muoto LUE.md). Client lataa ne ennen tätä, node hakee kansion.
  if (!juuri.A1259Kartta && typeof require === 'function' && typeof __dirname === 'string') {
    const fs = require('fs'), kansio = require('path').join(__dirname, '1259-kartta');
    for (const n of fs.readdirSync(kansio).sort()) if (n.endsWith('.js')) require(kansio + '/' + n);
  }
  const KARTTA = Object.entries(juuri.A1259Kartta || {}).map(([nimi, a]) => ({ nimi, ...a })).sort((a, b) => a.nro - b.nro);
  // suljettu lenkki: alueiden pisteet peräkkäin; viimeinen piste on sama kuin ensimmäinen
  const RATA = KARTTA.flatMap((a, i) => a.tie.slice(1).concat(a.loppu)); if (RATA.length) RATA.unshift(KARTTA[0].tie[0]);
  // liitoskohta suoralla tiellä ei saa lyhentää viereistä kaarretta
  for (let i = RATA.length - 2; i > 0; i--) {
    const a = RATA[i - 1], q = RATA[i], b = RATA[i + 1], ux = q.x - a.x, uy = q.y - a.y, wx = b.x - q.x, wy = b.y - q.y;
    if (Math.abs(ux * wy - uy * wx) < 1e-6 && ux * wx + uy * wy > 0 && !q.a === !b.a && (q.l || 6) === (b.l || 6)) RATA.splice(i, 1);
  }
  const SEKA = { hajonta: [], reuna: { lib: 'AC_city_sapin', tila: 0, osuus: 0.3 }, maasto: [] };   // alueiden ulkopuolella
  const alueKohta = (x, y) => KARTTA.find(a => a.laatikot.some(q => x >= q[0] && x < q[2] && y >= q[1] && y < q[3])) || null;
  const sisalla = (k, x, y) => { let s = false; for (let i = 0, j = k.length - 1; i < k.length; j = i++) if ((k[i][1] > y) !== (k[j][1] > y) && x < (k[j][0] - k[i][0]) * (y - k[i][1]) / (k[j][1] - k[i][1]) + k[i][0]) s = !s; return s; };
  const AUTOT = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => 'hbx_r19_car_' + n);
  // huoneen kalusteet, joilla voi ajaa
  const ISTUTTAVAT = ['bw_van', 'bw_van_g', 'bw_van_p', 'val_c22_punkvan', 'val_c22_beachvan', 'army15_ltdhumvee', 'hween_c25_ambulance', 'hween_c25_retrocar1',
    'ads_ontrackgp_f1car', 'hween_c15_car', ...AUTOT, 'js_r16_heli'];
  // EHDOTUS (Klankku 30.12.2026): lentävät kulkupelit ja niiden ajoasetukset. Ne lentävät esteiden ja autojen yli, eivätkä pääse kierrokselle eikä kisaan.
  const LENTAVAT = { js_r16_heli: { huippu: 28, kiihtyvyys: 14, pito: 14, kitka: 8, jarru: 18 } };
  const lentaa = o => Object.hasOwn(LENTAVAT, o.auto || o.lib || '');
  // Törmäyssäde jalanjäljestä (2x2 -> 1, 3x2 -> 1.25). SADE_MAX = suurin auton jalanjälki 2x4.
  const sade = (fx, fy) => (fx + fy) / 4;
  const SADE_MAX = 1.5, PUOLI_MAX = 2;   // PUOLI_MAX = pisimmän auton (4 ruutua) puolikas
  // parkissa olevina törmättävät autot, joilla ei ajeta
  const MUUT_AUTOT = ['mafia_c26_car', 'summer_c17_burgertruck'];
  // autot, joille on oma takakulman kuva (kuvat/1259/<lib>_6.png; suunta 0 on sen peilikuva)
  const TAKAKUVAT = ['bw_van', 'bw_van_g', 'bw_van_p', 'val_c22_punkvan', 'val_c22_beachvan', 'hween_c25_retrocar1', 'army15_ltdhumvee', 'hween_c25_ambulance', 'ads_ontrackgp_f1car'];
  // Kuskin paikka suunnissa 2 (etu) ja 6 (taka); 4 ja 0 ovat peilikuvia. Luvut pikseleitä auton jalanjäljen keskipisteestä:
  // x = hahmon keskikohta, y = kuvan yläreuna, ikkuna = alue, jonka sisällä hahmo näkyy (ovi ja kori peittävät muun). Puuttuva = piilossa.
  const OVI = k => [[-60, -140], [60, -140], [60, k + 30], [-60, k - 30]];   // oven tai kyljen yläreunan yläpuoli, kylki laskee oikealle
  const KUSKI = {
    js_r16_heli: {},   // ohjaamo on suljettu, kuski ei näy
    bw_van: { etu: { x: 0, y: -108 }, taka: { x: -30, y: -106, ikkuna: OVI(-20) } },
    bw_van_g: { etu: { x: 0, y: -108 }, taka: { x: -30, y: -106, ikkuna: OVI(-20) } },
    bw_van_p: { etu: { x: 0, y: -108 }, taka: { x: -30, y: -106, ikkuna: OVI(-20) } },
    ads_ontrackgp_f1car: { etu: { x: 0, y: -87, ikkuna: [[-20, -110], [20, -110], [20, -12], [8, -10], [0, -17], [-14, -25], [-20, -28]] }, taka: { x: -29, y: -102, ikkuna: [[-60, -130], [-11, -130], [-11, -72], [-19, -60], [-20, -44], [-24, -41], [-34, -45], [-44, -52], [-60, -60]] } },
    army15_ltdhumvee: { etu: { x: 0, y: -108, ikkuna: OVI(-33) }, taka: { x: -33, y: -128, ikkuna: [[-10, -110], [-62, -110], [-62, -62], [-39, -64], [-36, -70], [-18, -75], [-10, -72]] } },
    val_c22_punkvan: { etu: { x: 34, y: -92, ikkuna: [[16, -60], [38, -56], [50, -30], [50, -21], [16, -37]] } },
    val_c22_beachvan: { etu: { x: 33, y: -92, ikkuna: [[16, -61], [36, -51], [48, -24], [48, -20], [16, -35]] } },
    hween_c25_retrocar1: { etu: { x: -12, y: -93, ikkuna: [[-25, -59], [-8, -50], [1, -35], [2, -24], [-25, -35]] } },
    hween_c15_car: { etu: { x: 7, y: -85, ikkuna: [[-12, -26], [22, -50], [36, -38], [0, -16]] }, taka: { x: -30, y: -79, ikkuna: [[-15, -27], [-39, -37], [-41, -30], [-17, -14]] } },
    hween_c25_ambulance: { etu: { x: 32, y: -90, ikkuna: [[22, -57], [36, -45], [40, -30], [41, -21], [22, -27]] } },
  };
  for (let n = 1; n <= 9; n++) KUSKI['hbx_r19_car_' + n] = { etu: { x: 10, y: -81, ikkuna: [[1, -27], [27, -46], [33, -33], [6, -14]] }, taka: { x: -25, y: -81, ikkuna: [[-12, -26], [-32, -35], [-34, -28], [-14, -18]] } };   // kaikki värit samaa mallia
  // -> { x, y, ikkuna } valmiiksi peilattuna suunnalle d, tai null = kuski piilossa. Muilla autoilla hahmo auton päällä.
  function kuskiPaikka(lib, d) {
    const k = KUSKI[lib]; if (k && d % 2) return ((A1259.VINOKUSKI || {})[lib] || {})[d] || null;   // 1259-vinot.js; puuttuu = kuski ei näy
    const p = k ? k[d === 2 || d === 4 ? 'etu' : 'taka'] : { x: 0, y: -108 };
    if (!p) return null;
    if (d === 2 || d === 6 || d % 2) return p;
    return { x: -p.x, y: p.y, ikkuna: p.ikkuna && p.ikkuna.map(([x, y]) => [-x, y]) };
  }
  // omat kuvat myös suunnalle 0, kun peilikuva ei kelpaa (teksti väärin päin)
  const OMA_0 = ['val_c22_punkvan', 'ads_ontrackgp_f1car'];
  const YKSI_ISTUIN = ['ads_ontrackgp_f1car'];   // ei matkustajaa
  const SUUNNAT = { w: [0, -1], a: [-1, 0], s: [0, 1], d: [1, 0] };   // sama kuin huoneen 1167 kävely
  const SUORAT = { w: [-1, -1], a: [-1, 1], s: [1, 1], d: [1, -1] };   // vaihtoehtoinen ohjaus: w = ruudulla suoraan ylös, d = suoraan oikealle
  const AINE = { NURMI: 0, TIE: 1, LAHTO: 2, SORA: 3, VESI: 4, METSA: 5 };
  const mod = (a, n) => ((a % n) + n) % n;

  // Kulkusuunnat 0..7 (0 = -y, 2 = +x, 4 = +y, 6 = -x, parittomat vinoon).
  const V = Math.SQRT1_2, KULKU = [[0, -1], [V, -V], [1, 0], [V, V], [0, 1], [-V, V], [-1, 0], [-V, -V]];
  // Auton suunta nopeudesta. Edellinen pidetään, kunnes kulma on selvästi (6 astetta) sen puolikkaan ulkopuolella.
  function kuvaSuunta(vx, vy, edellinen) {
    if (Math.hypot(vx, vy) < 0.05) return edellinen;
    const k = Math.atan2(vy, vx) / (Math.PI / 4) + 2, uusi = mod(Math.round(k), 8);
    const ero = Math.abs(mod(k - edellinen + 4, 8) - 4);
    return ero < 0.5 + 6 / 45 ? edellinen : uusi;
  }

  // ---- auton muoto: suorakaide kulkusuunnassa. auto = { x, y, d, pit, lev }, pit ja lev = puolikas pituus ja leveys ruutuina
  // jalanjälki [leveys, pituus] on kalusteen koko suunnissa 0 ja 4
  const muoto = pohja => ({ pit: pohja[1] / 2, lev: pohja[0] / 2 });
  const tuki = (o, nx, ny) => { const [ux, uy] = KULKU[mod(Math.round(o.d || 0), 8)], r = o.r || 1; return (o.pit || r) * Math.abs(ux * nx + uy * ny) + (o.lev || r) * Math.abs(uy * nx - ux * ny); };
  // päällekkäisyys: { s = syvyys, nx, ny = b:stä a:han }, tai null. sivu = puoli, jolta tultiin (nopea auto ei hyppää toisen läpi)
  function limitys(a, b, sivu) {
    const dx = a.x - b.x, dy = a.y - b.y; let paras = null;
    const akselit = []; for (const o of [a, b]) { const u = KULKU[mod(Math.round(o.d || 0), 8)]; akselit.push(u, [-u[1], u[0]]); }
    for (let [nx, ny] of akselit) {
      const v = dx * nx + dy * ny; if (v < 0) { nx = -nx; ny = -ny; }
      const s = tuki(a, nx, ny) + tuki(b, nx, ny) - Math.abs(v);
      if (s <= 1e-6) return null;
      if (!paras || s < paras.s) paras = { s, nx, ny };
    }
    if (sivu && paras.nx * sivu.x + paras.ny * sivu.y < -0.5) {
      const { x: nx, y: ny } = sivu; paras = { s: tuki(a, nx, ny) + tuki(b, nx, ny) - (dx * nx + dy * ny), nx, ny };
    }
    return paras;
  }
  // omalle lähtöpaikalle pääsee aina: kotipaikoilla jo oleva päällekkäisyys sallitaan
  const kotona = o => ({ ...o, x: o.kotiX, y: o.kotiY, d: o.kotiD === undefined ? o.d : o.kotiD });
  const YLI = 1;   // näin paljon korkeammalla (ruutua) hyppäävä auto menee toisen yli osumatta
  function osuma(auto, muu, sivu) {
    if (lentaa(auto) || lentaa(muu) || Math.abs((auto.h || 0) - (muu.h || 0)) >= YLI) return null;
    const l = limitys(auto, muu, sivu); if (!l) return null;
    if (auto.kotiX !== undefined && muu.kotiX !== undefined) { const k = limitys(kotona(auto), kotona(muu)); if (k) l.s -= k.s; }
    return l.s > 1e-6 ? l : null;
  }

  // hyppyrin kiila auton kohdalla: { u, a } (u = nousun suunta, a = -1.5..0.5 kiilaa pitkin) tai null
  const RAMPIN_PITUUS = 2, NOUSU = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  function ramppi(maasto, x, y) {
    if (!maasto.merkki) return null;
    const rx = Math.round(x), ry = Math.round(y);
    for (let n = 0; n < RAMPIN_PITUUS; n++) for (let i = 0; i < 4; i++) {
      const u = NOUSU[i], mx = rx + n * u[0], my = ry + n * u[1], m = maasto.merkki(mx, my);
      if (m && m.tyyppi === 'hyppy' && m.suunta === i * 2) return { u, a: (x - mx) * u[0] + (y - my) * u[1] };
    }
    return null;
  }
  // auto = {x, y, vx, vy, d}; napit = Set('w','a','s','d'); maasto = { aine(x,y), este(x,y,sade) }
  function aja(auto, napit, dt, maasto, A = ASETUS) {
    let kx = 0, ky = 0;
    const S = napit.suora ? SUORAT : SUUNNAT;
    for (const n of napit) if (S[n]) { kx += S[n][0]; ky += S[n][1]; }
    const pit = Math.hypot(kx, ky), ilmassa = lentaa(auto); if (ilmassa) A = { ...A, ...LENTAVAT[auto.auto || auto.lib] };
    // hyppyrin kiila nostaa autoa ajosuuntaan ajettaessa ja huulelta lähdetään lentoon vauhdin mukaan. Lennossa ei ohjata, jarruteta eikä kuluteta boostia.
    if (!ilmassa && !(auto.lento)) {
      const r = ramppi(maasto, auto.x, auto.y), q = r || auto.rampilla, pitkin = q ? auto.vx * q.u[0] + auto.vy * q.u[1] : 0, sivulle = q ? Math.abs(auto.vx * q.u[1]) + Math.abs(auto.vy * q.u[0]) : 0;
      if (r && (auto.rampilla ? pitkin > -1 : pitkin > sivulle && pitkin > 0)) { auto.rampilla = r; auto.h = A.ramppi * Math.min(1, (r.a + RAMPIN_PITUUS - .5) / RAMPIN_PITUUS); auto.vh = 0; }
      else if (auto.rampilla) { if (!r && pitkin > 1) { auto.vh = pitkin * A.hyppy; auto.lento = true; } else auto.h = 0; auto.rampilla = null; }
    }
    const lennossa = !ilmassa && !!auto.lento;
    const rx = Math.round(auto.x), ry = Math.round(auto.y), pinta = ilmassa ? AINE.TIE : maasto.aine(rx, ry), sora = pinta === AINE.SORA;
    // shift-boosti kuluttaa mittaria; tyhjennyttyään se lähtee vasta, kun näppäin on käynyt ylhäällä
    const shift = !!(napit.has && napit.has('shift')); if (auto.boosti === undefined) auto.boosti = 1;
    if (!shift) auto.boostiTyhja = false;
    auto.boostaa = shift && pit > 0 && !auto.boostiTyhja && auto.boosti > 0 && !lennossa;
    if (!lennossa) auto.boosti = auto.boostaa ? Math.max(0, auto.boosti - dt / A.boostiS) : Math.min(1, auto.boosti + dt / A.boostiTaytto);
    if (auto.boostaa && auto.boosti === 0) auto.boostiTyhja = true;
    const kerroin = auto.boostaa ? A.boosti : 1, huippu = A.huippu * kerroin * (pinta === AINE.NURMI ? A.nurmiKerroin : 1);
    const pito = A.pito * (sora ? A.soraPito : 1), veto = A.kiihtyvyys * (auto.boostaa ? A.boostiVeto : 1) * (sora ? A.soraKiihtyvyys : 1);
    // vauhtilaatta antaa sysäyksen kerran per ylitys
    const merkki = maasto.merkki && !ilmassa ? maasto.merkki(rx, ry) : null, v0 = Math.hypot(auto.vx, auto.vy);
    if (merkki && merkki.tyyppi === 'vauhti' && !auto.merkilla && v0 > 1 && !lennossa) { const k = Math.max(1, A.huippu * A.boosti / v0); auto.vx *= k; auto.vy *= k; }
    auto.merkilla = !!merkki;
    if (lennossa) { auto.h = (auto.h || 0) + auto.vh * dt; auto.vh -= A.painovoima * dt; if (auto.h <= 0) { auto.h = 0; auto.vh = 0; auto.lento = false; } }
    else if (pit) {
      // näppäimen suuntaan kiihdytetään (hiipuen), sivuttaisliike vaimenee pidolla, vastasuuntaan jarrutetaan
      const ux = kx / pit, uy = ky / pit;
      let pitkin = auto.vx * ux + auto.vy * uy, sx = auto.vx - pitkin * ux, sy = auto.vy - pitkin * uy;
      const sivu = Math.hypot(sx, sy), jaa = sivu > pito * dt ? 1 - pito * dt / sivu : 0;
      if (pitkin < 0) pitkin += A.jarru * dt;
      else if (pitkin < huippu) pitkin = Math.min(huippu, pitkin + veto * (1 - A.hiipuminen * pitkin / (A.huippu * kerroin)) * dt);
      else pitkin = Math.max(huippu, pitkin - 2 * A.kitka * dt);
      auto.vx = ux * pitkin + sx * jaa; auto.vy = uy * pitkin + sy * jaa;
    } else {
      const v = Math.hypot(auto.vx, auto.vy), jaa = v > A.kitka * dt ? 1 - A.kitka * dt / v : 0;
      auto.vx *= jaa; auto.vy *= jaa;
    }
    const ux = auto.x + auto.vx * dt, uy = auto.y + auto.vy * dt;
    // koko auton muoto osuu esteisiin; kääntyessä esteen viereen jäänyt kulma ei jumita autoa, vaan silloin riittää keskikohdan säde
    const sade = Math.min(A.autonSade, auto.lev || A.autonSade);
    const ulkona = ilmassa && (!maasto.raja || maasto.raja(auto.x, auto.y));   // rajan ulkopuolelle jäänyt pääsee lentämään takaisin
    const kiinni = !ilmassa && maasto.este(auto.x, auto.y, sade, auto), osuu = (x, y) => (ilmassa ? !ulkona && maasto.raja(x, y) : maasto.este(x, y, sade, kiinni ? null : auto));   // lentävä kulkee kaiken yli, vain maailman reuna pysäyttää
    auto.isku = 0;   // esteeseen pysähtynyt nopeus tällä askeleella
    if (!osuu(ux, auto.y)) auto.x = ux; else { auto.isku = Math.abs(auto.vx); auto.vx = 0; }
    if (!osuu(auto.x, uy)) auto.y = uy; else { auto.isku = Math.hypot(auto.isku, auto.vy); auto.vy = 0; }
    if (ilmassa) auto.isku = 0;   // lentoraja pysäyttää pehmeästi, ei kolhi
    auto.d = kuvaSuunta(auto.vx, auto.vy, auto.d);
    return auto;
  }

  // Parkissa oleva auto kohde = { koti: {x, y}, d, pit, lev, ox, oy, vx, vy } (ox, oy = tönäisyn siirtymä). Muuttaa ajavaa autoa ja
  // kohdetta; palauttaa törmäysnopeuden (0 = ei osumaa). Poispäin ajavaa ei pidätellä, joten kiinni ei voi jäädä.
  function tormaaParkkiin(auto, kohde, A = ASETUS) {
    const l = osuma(auto, { x: kohde.koti.x + kohde.ox, y: kohde.koti.y + kohde.oy, kotiX: kohde.koti.x, kotiY: kohde.koti.y, d: kohde.d, pit: kohde.pit, lev: kohde.lev, r: kohde.r });
    if (!l) return 0;
    const { nx, ny } = l, vn = (auto.vx - kohde.vx) * nx + (auto.vy - kohde.vy) * ny;
    auto.x += nx * l.s * 0.5; auto.y += ny * l.s * 0.5;
    if (vn >= 0) return 0;
    auto.vx -= (1 + A.kimmo) * vn * nx; auto.vy -= (1 + A.kimmo) * vn * ny;
    kohde.vx += vn * A.tonaisy * nx; kohde.vy += vn * A.tonaisy * ny;
    return -vn;
  }
  const massa = o => (o.pit && o.lev ? 4 * o.pit * o.lev : (o.r || 1) ** 2 * 4);
  // Toisen ajajan auto muu = { x, y, d, vx, vy, pit, lev, kotiX, kotiY, kotiD } ennakoituna tähän hetkeen. Palvelin ratkaisee törmäyksen,
  // mutta sen vastaus on verkon viiveen verran myöhässä, joten oma auto kimpoaa heti; toisen selain tekee saman omalle autolleen.
  // muu.sivu muistaa, miltä puolelta tultiin, ettei ennakoinnin hyppäys työnnä autoa toisen läpi. Palauttaa törmäysnopeuden.
  function tormaaAjajaan(auto, muu, A = ASETUS) {
    const l = osuma(auto, muu, muu.sivu);
    if (!l) { const dx = auto.x - muu.x, dy = auto.y - muu.y, d = Math.hypot(dx, dy); muu.sivu = d > 1e-6 && !limitys(auto, muu) ? { x: dx / d, y: dy / d } : muu.sivu; return 0; }
    const { nx, ny } = l, osa = massa(muu) / (massa(auto) + massa(muu));
    muu.sivu = { x: nx, y: ny };
    auto.x += nx * l.s * osa; auto.y += ny * l.s * osa;
    const vn = (auto.vx - muu.vx) * nx + (auto.vy - muu.vy) * ny;
    if (vn >= 0) return 0;
    auto.vx -= (1 + A.kimmo) * vn * osa * nx; auto.vy -= (1 + A.kimmo) * vn * osa * ny;
    return -vn;
  }
  // tönäisty auto palaa jousella paikalleen; false, kun se on taas paikallaan
  function heiluri(k, dt, A = ASETUS) {
    k.vx += (-A.jousi * k.ox - A.vaimennus * k.vx) * dt; k.vy += (-A.jousi * k.oy - A.vaimennus * k.vy) * dt;
    k.ox += k.vx * dt; k.oy += k.vy * dt;
    if (Math.hypot(k.ox, k.oy) < 0.02 && Math.hypot(k.vx, k.vy) < 0.1) { k.ox = k.oy = k.vx = k.vy = 0; return false; }
    return true;
  }
  // palvelimen ratkaisu kahden ajajan törmäykseen: uusi paikka ja nopeus; k = törmäyksen numero, jonka client kuittaa tilassaan
  function kimpoa(auto, m) { auto.x = m.x; auto.y = m.y; auto.vx = m.vx; auto.vy = m.vy; auto.k = m.k; }

  // Lähtöruutu numero i: pareittain rinnakkain lähtöviivan takana, rivien väli = pisin auto + 2 ruutua.
  const paikka = (i, tie = LISTA.tie) => ({ x: tie.lahtoX - 3 - (2 * PUOLI_MAX + 2) * Math.floor(i / 2), y: tie.y0 + (i % 2 ? 4 : 1), d: 2 });

  // Kierros mitataan keskiviivaa pitkin: tila.matka = pisteitä lähtöviivasta (lähtöruudussa negatiivinen, täysi kierros = viiva.length).
  // Eteneminen etsitään vain läheltä edellistä kohtaa, joten oikaisu metsän läpi tai kierroksen ajaminen takaperin ei kerrytä matkaa.
  const TAAKSE = 30, ETEEN = 40;   // pisteitä; 90 asteen kaarteen sisäkulma 15 ruudun päästä viivasta hyppää 30 pistettä
  const lahtoPiste = (viiva, tie = LISTA.tie) => viiva.findIndex((q, i) => q.x >= tie.lahtoX && viiva[mod(i - 1, viiva.length)].x < tie.lahtoX && q.y >= tie.y0 && q.y <= tie.y0 + tie.leveys);
  function kierrosTila(x, y, viiva, i0 = lahtoPiste(viiva)) {   // kohta radalla mistä tahansa: matka -n/2..n/2
    const n = viiva.length; let paras = 0, p = Infinity;
    viiva.forEach((q, i) => { const d = Math.hypot(q.x - x, q.y - y); if (d < p) { p = d; paras = i; } });
    const m = mod(paras - i0, n); return { i0, matka: m > n / 2 ? m - n : m };
  }
  // true, kun koko kierros on ajettu
  function eteneKierros(tila, x, y, viiva, A = ASETUS) {
    const n = viiva.length; let paras = 0, p = Infinity;
    for (let j = -TAAKSE; j <= ETEEN; j++) { const q = viiva[mod(tila.i0 + tila.matka + j, n)], d = Math.hypot(q.x - x, q.y - y); if (d < p || (d === p && Math.abs(j) < Math.abs(paras))) { p = d; paras = j; } }
    if (p <= viiva[mod(tila.i0 + tila.matka + paras, n)].l / 2 + A.sivuMaasto) tila.matka += paras;
    return tila.matka >= n;
  }
  // radan piste ja ajosuunta kohdassa matka: tänne auto palautetaan
  function kierrosKohta(tila, viiva) {
    const n = viiva.length, a = viiva[mod(tila.i0 + tila.matka, n)], b = viiva[mod(tila.i0 + tila.matka + 3, n)];
    return { x: a.x, y: a.y, d: kuvaSuunta(b.x - a.x, b.y - a.y, 2) };
  }

  // deterministinen 0..1 ruudulle
  const arpa = (x, y, s) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };

  // EHDOTUS (30.12.2026): mutkien loivuus ruutuina. Sorakaarre alkaa vähintään näin kaukaa kulmasta, jos suora riittää.
  const MUTKA = 12;
  // asfalttikaaren säde: kaari alkaa 6 x 6 -solun reunasta, joten vaihtoehdot ovat puolitoista ja kaksi ja puoli solua
  const KAARET = [15, 9];
  // radan keskiviiva: asfaltti ruudukkoa pitkin, kulmat ympyränkaarina; sora kaarteissa säteellä r. -> [{x, y, l, a}] noin ruudun välein
  function keskiviiva(rata = RATA, asfalttikaaret = []) {
    const p = [], n = rata.length - 1;   // viimeinen piste on sama kuin ensimmäinen
    const pituus = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
    // suoralla olevan pisteen yli kaari ei mene, mutta sinne asti saa koko välin; kaksi mutkaa jakavat välinsä puoliksi
    const suoralla = i => { const a = rata[(i + n - 1) % n], q = rata[i % n], b = rata[(i + 1) % n]; return Math.abs((q.x - a.x) * (b.y - q.y) - (q.y - a.y) * (b.x - q.x)) < 0.01 * pituus(a, q) * pituus(q, b); };
    const kaaret = rata.slice(0, n).map((q, i) => {
      const ennen = rata[(i + n - 1) % n], jalkeen = rata[(i + 1) % n];
      const u = { x: (ennen.x - q.x) / pituus(ennen, q), y: (ennen.y - q.y) / pituus(ennen, q) }, w = { x: (jalkeen.x - q.x) / pituus(jalkeen, q), y: (jalkeen.y - q.y) / pituus(jalkeen, q) };
      const kulma = Math.acos(Math.max(-1, Math.min(1, u.x * w.x + u.y * w.y)));   // viivojen välinen kulma
      const suora = kulma < 0.01 || Math.PI - kulma < 0.01, vara = Math.min(pituus(ennen, q) / (suoralla(i + n - 1) ? 1 : 2), pituus(jalkeen, q) / (suoralla(i + 1) ? 1 : 2));
      const R = !suora && q.a && jalkeen.a ? KAARET.find(v => v <= vara) : 0;   // asfaltti kulman molemmin puolin
      if (R) {
        const k = { x: q.x + (u.x + w.x) * R, y: q.y + (u.y + w.y) * R, r: R, q, u, w }; asfalttikaaret.push(k);
        return { q, kaari: k, alku: { x: q.x + u.x * R, y: q.y + u.y * R }, loppu: { x: q.x + w.x * R, y: q.y + w.y * R } };
      }
      const r = suora ? 0 : Math.max(q.r || 0, MUTKA);
      const t = r ? Math.min(r / Math.tan(kulma / 2), vara) : 0;
      return { q, alku: { x: q.x + u.x * t, y: q.y + u.y * t }, loppu: { x: q.x + w.x * t, y: q.y + w.y * t } };
    });
    for (let i = 0; i < n; i++) {
      const k = kaaret[i], s = kaaret[(i + 1) % n], seur = rata[(i + 1) % n];
      const m = Math.max(1, Math.round(pituus(k.alku, k.loppu) * 1.2));
      if (k.kaari) { const { x, y, r, u, w } = k.kaari; for (let j = 0; j < m; j++) { const v = j / m * Math.PI / 2, c = Math.cos(v), s = Math.sin(v); p.push({ x: x - r * (w.x * c + u.x * s), y: y - r * (w.y * c + u.y * s), l: 6, a: true }); } } else
      // neliöllinen Bézier kulman kautta
      for (let j = 0; j < m && pituus(k.alku, k.loppu) > 0; j++) { const t = j / m, a = (1 - t) ** 2, b = 2 * t * (1 - t), c = t * t; p.push({ x: a * k.alku.x + b * k.q.x + c * k.loppu.x, y: a * k.alku.y + b * k.q.y + c * k.loppu.y, l: k.q.l || 6, a: !!(k.q.a && s.q.a) }); }
      const d = pituus(k.loppu, s.alku), L = Math.max(1, Math.round(d));
      for (let j = 0; j < L && d > 0; j++) { const t = j / L; p.push({ x: k.loppu.x + (s.alku.x - k.loppu.x) * t, y: k.loppu.y + (s.alku.y - k.loppu.y) * t, l: seur.l || 6, a: !!seur.a }); }
    }
    return p;
  }

  function luoMaailma(lista = LISTA, siemen = ASETUS.siemen, N = ASETUS.lohko) {
    const h = lista.huone, maa = lista.maa, T = lista.tie, M = ASETUS.sivuMaasto, KAUAS = M + 14;
    const huoneessa = (x, y) => x >= h.x0 && x < h.x1 && y >= h.y0 && y < h.y1;
    const avain = (x, y) => x * 4096 + y;
    const kaaret = [], viiva = keskiviiva(RATA, kaaret);
    // asfaltti: 6 x 6 -ruudut ruudukossa (huoneen palojen tahdissa); sora: ruudut keskiviivan leveydellä
    const asfaltti = new Map(), tie = new Map();   // asfaltti: 'cx,cy' -> Set(yhteydet 'ita','lansi','etela','pohjoinen')
    const merkitse = (cx, cy, s) => { const k = cx + ',' + cy; if (!asfaltti.has(k)) asfaltti.set(k, new Set()); if (s) asfaltti.get(k).add(s); };
    const viivaa = (ca, cb) => {
      const dx = Math.sign(cb[0] - ca[0]), dy = Math.sign(cb[1] - ca[1]), eteen = dx > 0 ? 'ita' : dx < 0 ? 'lansi' : dy > 0 ? 'etela' : 'pohjoinen', taakse = { ita: 'lansi', lansi: 'ita', etela: 'pohjoinen', pohjoinen: 'etela' }[eteen];
      for (let x = ca[0], y = ca[1]; ; x += dx, y += dy) {
        const alku = x === ca[0] && y === ca[1], loppu = x === cb[0] && y === cb[1];
        if (!alku) merkitse(x, y, taakse);
        if (!loppu) merkitse(x, y, eteen);
        if (loppu) break;
      }
    };
    for (let i = 0; i + 1 < RATA.length; i++) {
      const a = RATA[i], b = RATA[i + 1]; if (!b.a) continue;
      const solu = q => [Math.round((q.x - 3.5) / 6), Math.round((q.y - 23.5) / 6)];
      viivaa(solu(a), solu(b));
    }
    for (const a of KARTTA) for (const [x0, y0, x1, y1] of a.asfaltti || []) viivaa([x0, y0], [x1, y1]);
    // kaaren solut pois ruudukosta: tie kulkee niissä kaarta pitkin
    for (const { q, u, w, r } of kaaret) for (const s of [u, w]) for (let n = 0; n < r; n += 6) asfaltti.delete(Math.round((q.x + s.x * n - 3.5) / 6) + ',' + Math.round((q.y + s.y * n - 23.5) / 6));
    const kaarella = (x, y) => !asfaltti.has(Math.floor((x - 1) / 6) + ',' + Math.floor((y - 21) / 6));   // asfalttiruutu ilman tiepalaa
    for (const [k] of asfaltti) { const [cx, cy] = k.split(',').map(Number); for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) tie.set(avain(6 * cx + 1 + i, 6 * cy + 21 + j), AINE.TIE); }
    for (const q of viiva) {
      const s = q.l / 2;
      for (let y = Math.floor(q.y - s); y <= Math.ceil(q.y + s); y++) for (let x = Math.floor(q.x - s); x <= Math.ceil(q.x + s); x++) {
        if (Math.abs(x - q.x) <= s && Math.abs(y - q.y) <= s && Math.hypot(x - q.x, y - q.y) <= s + 0.35 && !tie.has(avain(x, y))) tie.set(avain(x, y), q.a ? AINE.TIE : AINE.SORA);
      }
    }
    // etäisyys tiestä ruutuina (kahdeksan naapuria), KAUAS asti
    const etaisyys = new Map();
    let reuna = [...tie.keys()];
    for (const k of reuna) etaisyys.set(k, 0);
    for (let d = 1; d <= KAUAS; d++) {
      const uusi = [];
      for (const k of reuna) for (const dk of [1, -1, 4096, -4096, 4097, 4095, -4095, -4097]) if (!etaisyys.has(k + dk)) { etaisyys.set(k + dk, d); uusi.push(k + dk); }
      reuna = uusi;
    }
    const tienKohta = (x, y) => tie.get(avain(x, y));
    const matka = (x, y) => { const d = etaisyys.get(avain(x, y)); return d === undefined ? KAUAS + 1 : d; };
    const maastoMuisti = new Map();
    const maastoKohta = (x, y) => { const k = avain(x, y); let m = maastoMuisti.get(k); if (m === undefined) { const a = alueKohta(x, y) || SEKA; const q = [...(a.maasto || [])].reverse().find(q => sisalla(q.kulmat, x + 0.5, y + 0.5)); maastoMuisti.set(k, m = q ? q.maa : a.pohja || 'nurmi'); } return m; };
    // vesi ei ylety tielle eikä pientareelle
    const vesi = (x, y) => !huoneessa(x, y) && matka(x, y) > 4 && maastoKohta(x, y) === 'vesi';
    const aine = (x, y) => { const t = tienKohta(x, y); if (t !== undefined) return t; if (vesi(x, y)) return AINE.VESI; return matka(x, y) > M && !huoneessa(x, y) ? AINE.METSA : AINE.NURMI; };
    // peittäisikö sprite (kuva = rajat pikseleinä ankkuriruudun keskeltä) näytöllä tietä tai huonetta: jonkin ruudun vinoneliö osuu suorakaiteeseen
    const peittaa = (x, y, [x0, y0, x1, y1]) => {
      for (let v = Math.floor(y0 / 16); v <= Math.ceil(y1 / 16); v++) for (let u = Math.floor(x0 / 32); u <= Math.ceil(x1 / 32); u++) {
        if ((u + v) & 1) continue;
        const dx = Math.max(x0 - u * 32, 0, u * 32 - x1), dy = Math.max(y0 - v * 16, 0, v * 16 - y1);
        if (dx / 32 + dy / 16 < 1) { const a = x + (u + v) / 2, b = y + (v - u) / 2; if (tienKohta(a, b) !== undefined || huoneessa(a, b)) return true; }
      }
      return false;
    };
    const peittaaHuone = (x, y, [x0, y0, x1, y1]) => {
      for (let v = Math.floor(y0 / 16); v <= Math.ceil(y1 / 16); v++) for (let u = Math.floor(x0 / 32); u <= Math.ceil(x1 / 32); u++) {
        if ((u + v) & 1) continue;
        const dx = Math.max(x0 - u * 32, 0, u * 32 - x1), dy = Math.max(y0 - v * 16, 0, v * 16 - y1);
        if (dx / 32 + dy / 16 < 1) { const a = x + (u + v) / 2, b = y + (v - u) / 2; if (huoneessa(a, b)) return true; }
      }
      return false;
    };
    // alueen yksittäiset esineet: vasen yläruutu -> esine, jalanjäljen ruudut, ja ympärys, johon ei synny satunnaista
    const omat = new Map(), omatRuudut = new Map(), rauha = new Set();
    for (const a of KARTTA) for (const q of a.esineet || []) {
      omat.set(avain(q.x, q.y), q); const [w, k] = q.koko || [1, 1];
      for (let j = -2; j < k + 4; j++) for (let i = -2; i < w + 4; i++) { rauha.add(avain(q.x + i, q.y + j)); if (i >= 0 && j >= 0 && i < w && j < k) omatRuudut.set(avain(q.x + i, q.y + j), q); }
    }
    const YKSI = [1, 1], muisti = laske => { const m = new Map(); return (x, y) => { const k = avain(x, y); let q = m.get(k); if (q === undefined) m.set(k, q = laske(x, y)); return q; }; };
    const kelpaa = (x, y, m) => {
      const [w, k] = m.koko || YKSI;
      for (let j = 0; j < k; j++) for (let i = 0; i < w; i++) { const a = x + i, b = y + j, d = matka(a, b); if (huoneessa(a, b) || d < (m.vali || 3) || d > M || vesi(a, b) || rauha.has(avain(a, b))) return false; }
      return !peittaa(x, y, m.kuva);
    };
    // yhtä ruutua suuremmat syntyvät vain 4 x 4 -solun kulmaan (osuus kerrotaan solun koolla), joten ne eivät mene päällekkäin
    const SOLU = 4;
    // tiheyden pehmeä vaihtelu: alueen vaihtelu 0 = tasainen, 1 = tiheikköjä ja täysin avoimia aukkoja. Kohinan silmä on 14 ruutua.
    const SILMA = 14, pehmea = t => t * t * (3 - 2 * t);
    const kohina = (x, y) => { const i = Math.floor(x / SILMA), j = Math.floor(y / SILMA), u = pehmea(x / SILMA - i), w = pehmea(y / SILMA - j), q = (a, b) => arpa(a, b, siemen + 3); return (q(i, j) * (1 - u) + q(i + 1, j) * u) * (1 - w) + (q(i, j + 1) * (1 - u) + q(i + 1, j + 1) * u) * w; };
    const tiheys = (x, y, a) => { const k = a.vaihtelu || 0; return k ? 1 - k + k * Math.max(0, Math.min(2, (kohina(x, y) - 0.35) * 5)) : 1; };
    // rajan lähellä ruutu lainaa kasvinsa satunnaisesti naapurialueelta: lajit ja tiheys liukuvat, eikä rajalle synny viivaa
    const LIUKU = 14, kasviAlue = (x, y) => { const h = n => (arpa(x, y, siemen + n) + arpa(x, y, siemen + n + 1) - 1) * LIUKU; return alueKohta(x + h(20), y + h(22)) || alueKohta(x, y) || SEKA; };
    // huoneen ympärillä oleva vaihettumisvyöhyke ruutuina: lähellä huonetta samat kirkkaat kuuset ja kivet,
    // tumma tiheä metsä ja alueen oma maa alkavat epätasaisesti pehmeän kohinan mukaan
    const HUONE_RAJA = 18;
    const HUONE_REUNA = [
      { lib: 'xmas_c15_alpinetree', tila: 1, suunta: 0, koko: YKSI, osuus: 0.052, vali: 5, kuva: [-45, -160, 45, 10] },
      { lib: 'kasja_g_rock7', tila: 0, suunta: 2, koko: YKSI, osuus: 0.008, vali: 3, kuva: [-25, -29, 23, 11] },
    ];
    const reunaKuvat = new Map();
    for (const m of HUONE_REUNA) if (m.kuva) reunaKuvat.set(m.lib, m.kuva);
    for (const a of [...KARTTA, SEKA]) for (const m of a.hajonta || []) if (m.kuva && !reunaKuvat.has(m.lib)) reunaKuvat.set(m.lib, m.kuva);
    const huoneMatka = (x, y) => {
      const dx = x < h.x0 ? h.x0 - x : x >= h.x1 ? x - (h.x1 - 1) : 0;
      const dy = y < h.y0 ? h.y0 - y : y >= h.y1 ? y - (h.y1 - 1) : 0;
      return Math.hypot(dx, dy);
    };
    const rajaKohina = (x, y) => {
      const s = 10, i = Math.floor(x / s), j = Math.floor(y / s), u = pehmea(x / s - i), w = pehmea(y / s - j), q = (a, b) => arpa(a, b, siemen + 17);
      return (q(i, j) * (1 - u) + q(i + 1, j) * u) * (1 - w) + (q(i, j + 1) * (1 - u) + q(i + 1, j + 1) * u) * w;
    };
    // 0 = lähellä huoneen reunaa, 1 = täysi ympäröivä maailma
    const huoneVaihe = (x, y) => {
      const d = huoneMatka(x, y);
      if (d <= 0) return 0;
      const n = rajaKohina(x, y);
      const alku = HUONE_RAJA * (0.1 + 0.5 * n);
      const loppu = HUONE_RAJA * (0.65 + 0.7 * n);
      if (d <= alku) return 0;
      if (d >= loppu) return 1;
      return (d - alku) / (loppu - alku);
    };
    const valitse = (x, y, iso) => {
      let a = arpa(x, y, siemen + (iso ? 2 : 0));
      const hv = huoneVaihe(x, y);
      if (hv < 1 && arpa(x, y, siemen + 19) >= hv) {
        if (iso) return null;
        for (const m of HUONE_REUNA) {
          if (a < m.osuus) return kelpaa(x, y, m) ? m : null;
          a -= m.osuus;
        }
        return null;
      }
      const alue = kasviAlue(x, y), t = tiheys(x, y, alue);
      for (const m of alue.hajonta || []) {
        const [w, k] = m.koko || YKSI; if ((w * k > 1) !== iso) continue;
        const osuus = m.osuus * t * (iso ? SOLU * SOLU : 1);
        if (a < osuus) return kelpaa(x, y, m) ? m : null;
        a -= osuus;
      }
      return null;
    };
    const isoSolussa = muisti((x, y) => valitse(x, y, true));
    const isonAlla = (x, y) => { const sx = x - mod(x, SOLU), sy = y - mod(y, SOLU), m = isoSolussa(sx, sy), k = m && m.koko; return !!m && x - sx < k[0] && y - sy < k[1]; };
    const esineKohta = muisti((x, y) => {
      const oma = omat.get(avain(x, y)); if (oma) return oma; if (omatRuudut.has(avain(x, y))) return null;
      if (mod(x, SOLU) === 0 && mod(y, SOLU) === 0 && isoSolussa(x, y)) return isoSolussa(x, y);
      return isonAlla(x, y) ? null : valitse(x, y, false);
    });
    // ajoa estävä ruutu: kartan tiheä reuna, vesi tai esineen koko jalanjälki
    const este = (x, y) => {
      if (huoneessa(x, y) || tienKohta(x, y) !== undefined) return false;
      if (matka(x, y) > M || vesi(x, y)) return true;
      const oma = omatRuudut.get(avain(x, y)); if (oma) return oma.este !== false;
      return isonAlla(x, y) || !!esineKohta(x, y);
    };
    // maailman ulkoreuna lentäville: suorakaide tien ääripäiden ympärillä. Puut, talot ja vedet eivät pysäytä, niiden yli noustaan (kp 30.12.2026 19:34)
    const LAITA = 70;   // vara tien ääripäistä, ruutua
    let reunat4 = null;
    const raja = (x, y) => {
      if (!reunat4) { const X = viiva.map(q => q.x), Y = viiva.map(q => q.y); reunat4 = [Math.min(...X) - LAITA, Math.min(...Y) - LAITA, Math.max(...X) + LAITA, Math.max(...Y) + LAITA]; }
      return x < reunat4[0] || y < reunat4[1] || x > reunat4[2] || y > reunat4[3];
    };
    const merkit = new Map();   // 'x,y' -> { tyyppi, suunta }
    for (const a of KARTTA) for (const { tyyppi, x, y, suunta: d } of a.merkit || []) {
      // poikkisuunta ajosuuntaan nähden; hyppyri vie tiestä puolet, joten sen voi valita tai kiertää
      for (let j = -3; j <= 4; j++) { const [mx, my] = d % 4 === 2 ? [x, y + j] : [x + j, y]; if (tienKohta(mx, my) !== undefined && (tyyppi === 'hyppy' ? j <= 0 : j === -2 || j === -1 || j === 2 || j === 3)) merkit.set(mx + ',' + my, { tyyppi, suunta: d }); }
    }
    // 'x,y' -> asfalttipalan tyyppi ja suunta (vasen yläruutu 3 x 3 -palasta)
    function asfalttipala(x, y) {
      const cx = Math.floor((x - 1) / 6), cy = Math.floor((y - 21) / 6), y6 = asfaltti.get(cx + ',' + cy); if (!y6) return null;
      const qx = Math.floor((x - 1 - 6 * cx) / 3), qy = Math.floor((y - 21 - 6 * cy) / 3);
      const itaLansi = y6.has('ita') || y6.has('lansi'), pohjEtel = y6.has('etela') || y6.has('pohjoinen');
      if (itaLansi && pohjEtel) {   // kulma: ulkonurkka on niillä sivuilla, joilta ei ole yhteyttä
        const ux = y6.has('ita') ? 0 : 1, uy = y6.has('etela') ? 0 : 1;
        const d = [[2, 4], [0, 6]][ux][uy];   // Turne: 0 = (x-min, y-max), 2 = (x-min, y-min), 4 = (x-max, y-min), 6 = (x-max, y-max)
        if (qx === ux && qy === uy) return { ...T.kaarre, suunta: d };
        if (qx !== ux && qy !== uy) return { ...T.sisakaarre, suunta: d };
        return { ...T.pala, suunta: qy === uy ? 2 : 0 };
      }
      return { ...T.pala, suunta: itaLansi ? 2 : 0 };
    }
    // ruudun maa: avain LISTA.maa-taulusta, 'huone' tai null (asfaltti)
    const maaAvain = (x, y) => {
      if (huoneessa(x, y)) return 'huone';
      const t = tienKohta(x, y); if (t === AINE.TIE) return null; if (t === AINE.SORA) return 'hiekka';
      if (vesi(x, y)) return 'vesi';
      const m = maastoKohta(x, y), p = (alueKohta(x, y) || SEKA).pohja || 'nurmi';
      return m === 'vesi' ? p : maa[m] ? m : 'nurmi';
    };
    // kaksi maata sekoittuu rakeina rajan molemmin puolin; rakennetut reunat ja vesiraja jäävät teräviksi
    const TERAVA = new Set(['jalkakaytava', 'tori', 'vesi']);
    function rajaRakeet(x, y, oma, ulos) {
      if (TERAVA.has(oma)) return;
      const parhaat = new Map();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let n = 1; n <= 7; n++) {
        const a = x + dx * n, b = y + dy * n, m = maaAvain(a, b); if (m === oma) continue;
        if (!m || m === 'huone' || TERAVA.has(m)) break;
        const tie = tienKohta(a, b) !== undefined, leveys = tie ? 1 : alueKohta(a, b) !== alueKohta(x, y) ? 7 : 2;
        if (n <= leveys) parhaat.set(m, Math.max(parhaat.get(m) || 0, tie ? 0.35 : 0.5 * (1 - (n - 1) / leveys)));
        break;
      }
      const hv = huoneVaihe(x, y);
      if (hv < 1) {
        // huoneen ala- ja oikea reuna (x 48, y 48) ovat nurmea, muut reunat hiekkaa; kulmissa pehmeä sekoitus
        const nurmiD = Math.max(x >= h.x1 ? x - (h.x1 - 1) : 0, y >= h.y1 ? y - (h.y1 - 1) : 0);
        const hiekkaD = Math.max(x < h.x0 ? h.x0 - x : 0, y < h.y0 ? h.y0 - y : 0);
        const r = 1 - hv;
        if (nurmiD > 0 && hiekkaD > 0) {
          const osuus = pehmea(nurmiD / (nurmiD + hiekkaD));
          if (oma !== 'nurmi') parhaat.set('nurmi', Math.max(parhaat.get('nurmi') || 0, r * osuus));
          if (oma !== 'hiekka') parhaat.set('hiekka', Math.max(parhaat.get('hiekka') || 0, r * (1 - osuus)));
        } else {
          const nimi = nurmiD > 0 ? 'nurmi' : 'hiekka';
          if (nimi !== oma) parhaat.set(nimi, Math.max(parhaat.get(nimi) || 0, r));
        }
      }
      for (const [m, maara] of parhaat) ulos.push({ lib: maa[m].lib, tila: maa[m].tila, savy: maa[m].savy, x, y, maara });
    }
    // aine[x + y*W + z*W*H]; nyt Z = 1, palikkamaailmassa sama taulu jatkuu ylöspäin
    // hiekan toinen tila, jossa on ruohotupsuja: 2x2-pala kerrallaan, nurmen vieressä usein ja keskellä hiekkaa harvoin
    const RUOHOA = { reuna: 0.6, keski: 0.15 };
    const ruohopalat = new Map();
    function ruohoinen(x, y) {
      const i = Math.floor(x / 2), j = Math.floor(y / 2), k = i + ',' + j; let q = ruohopalat.get(k);
      if (q === undefined) {
        let reuna = false;
        for (let b = -1; b <= 2 && !reuna; b++) for (let a = -1; a <= 2; a++) { const X = i * 2 + a, Y = j * 2 + b, t = aine(X, Y); if (t !== AINE.SORA && t !== AINE.TIE && !huoneessa(X, Y) && maa[maastoKohta(X, Y)] !== maa.hiekka) { reuna = true; break; } }
        ruohopalat.set(k, q = arpa(i, j, siemen + 23) < (reuna ? RUOHOA.reuna : RUOHOA.keski));
      }
      return q;
    }
    function lohko(cx, cy) {
      const a = new Uint8Array(N * N), esineet = [], ruudut = [], tiepalat = [], reunat = [], litteat = [], siirtymat = [], rajat = [];
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const x = cx * N + i, y = cy * N + j, t = aine(x, y);
        a[i + j * N] = t;
        if (huoneessa(x, y)) continue;
        const m0 = maastoKohta(x, y), pala = t === AINE.SORA ? maa.hiekka : t === AINE.VESI ? maa.vesi : m0 === 'vesi' ? maa[(alueKohta(x, y) || SEKA).pohja] || maa.nurmi : maa[m0] || maa.nurmi;
        if (t !== AINE.TIE || kaarella(x, y)) { ruudut.push({ lib: pala.lib, tila: pala.ruohoinen !== undefined && ruohoinen(x, y) ? pala.ruohoinen : pala.tila, savy: pala.savy, x, y }); if (t !== AINE.SORA && t !== AINE.TIE) rajaRakeet(x, y, maaAvain(x, y), rajat); }
        else {   // asfaltin pää: soraa sitä tiheämmin, mitä lähempänä soratie alkaa
          let lahin = 9; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let n = 1; n <= 6 && n < lahin; n++) { const b = aine(x + n * dx, y + n * dy); if (b === AINE.SORA) lahin = n; else if (b !== AINE.TIE) break; }
          if (lahin <= 6) siirtymat.push({ lib: maa.hiekka.lib, tila: maa.hiekka.tila, x, y, maara: 1 - lahin / 7 });
        }
        if (mod(x - T.x0, 3) === 0 && mod(y - T.y0, 3) === 0 && t === AINE.TIE) { const p = asfalttipala(x, y); if (p) tiepalat.push({ lib: p.lib, tila: p.tila, x, y, suunta: p.suunta, tie: true }); }
        const m = merkit.get(x + ',' + y);
        if (m) litteat.push({ merkki: m.tyyppi, x, y, suunta: m.suunta });
        const q = esineKohta(x, y);
        if (q) esineet.push({ lib: q.lib, tila: q.tila || 0, x, y, suunta: q.suunta || 0, este: q.este !== false });
        // tiheä reuna maan kuvaan: huoneen lähellä samat kirkkaat kuuset ja kivet, tumma metsä tihenee vähitellen
        const d = matka(x, y);
        if (d > M && t !== AINE.VESI) {
          const hv = huoneVaihe(x, y);
          const onHuoneReuna = hv < 1 && arpa(x, y, siemen + 19) >= hv;
          const r = onHuoneReuna ? HUONE_REUNA : kasviAlue(x, y).reuna || SEKA.reuna;
          let a = rauha.has(avain(x, y)) ? 1 : arpa(x, y, siemen + 1);
          for (const q of Array.isArray(r) ? r : [r]) {
            if (a < q.osuus) {
              const kuva = q.kuva || reunaKuvat.get(q.lib);
              if (kuva && peittaaHuone(x, y, kuva)) {
                if (onHuoneReuna && q.lib === 'xmas_c15_alpinetree') {
                  esineet.push({ lib: q.lib, tila: q.tila || 0, x, y, suunta: q.suunta || 0, este: true });
                }
              } else {
                reunat.push({ lib: q.lib, tila: q.tila || 0, x, y });
              }
              break;
            }
            a -= q.osuus;
          }
        }
      }
      return { cx, cy, W: N, H: N, Z: 1, aine: a, ruudut, palat: tiepalat, esineet, reunat, litteat, siirtymat, rajat };
    }
    return { kaaret, aine, lohko, este, raja, merkki: (x, y) => merkit.get(x + ',' + y), viiva, matka };
  }

  const A1259 = { ASETUS, OSAT, HINNAT, PALKKIO, VAURIO, kolhu, korjausHinta, ONGINTA, viritetty, LISTA, RATA, KARTTA, alueKohta, SEKA, keskiviiva, AUTOT, TAKAKUVAT, OMA_0, YKSI_ISTUIN, KUSKI, kuskiPaikka, ISTUTTAVAT, MUUT_AUTOT, LENTAVAT, lentaa, SADE_MAX, PUOLI_MAX, sade, muoto, limitys, osuma, massa, tormaaParkkiin, tormaaAjajaan, heiluri, kimpoa, SUUNNAT, SUORAT, AINE, mod, kuvaSuunta, aja, paikka, lahtoPiste, kierrosTila, eteneKierros, kierrosKohta, luoMaailma };
  juuri.A1259 = A1259;
  if (typeof module !== 'undefined' && module.exports) module.exports = A1259;
})(typeof globalThis !== 'undefined' ? globalThis : this);
