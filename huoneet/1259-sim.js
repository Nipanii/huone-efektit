// Huone 1259 ajopeli: säädettävät arvot, ajofysiikka, maailma lohkoina ja kisa. Sama tiedosto ajetaan clientissä (globalThis.A1259)
//   ja pelipalvelimella (node: require). Ei DOMia, ei verkkoa.
// Koordinaatit ovat huoneen ruutuja: pääsuora on y 21-26, ajosuunta +x, ja maailma jatkuu huoneen ulkopuolelle samoilla luvuilla.
'use strict';
(function (juuri) {
  // Koearvot: näitä ei ole vielä päätetty.
  const ASETUS = {
    huippu: 18,         // ruutua sekunnissa tiellä
    nurmiKerroin: 0.45, // huippunopeus tien ulkopuolella
    kiihtyvyys: 14,     // ruutua/s² paikaltaan; hiipuu huippunopeutta kohti
    hiipuminen: 0.75,   // kuinka suuri osa kiihtyvyydestä on kadonnut huippunopeudessa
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
    kierroksia: 1,
    siemen: 443,
    sivuMaasto: 12,     // näin monta ruutua tien sivulle pääsee ajamaan; kauempana on tiheä metsä, kallio tai järvi
    soraPito: 0.35,     // soralla sivuttaisliike vaimenee näin paljon heikommin (luisto)
    soraKiihtyvyys: 0.85,
    boosti: 1.35,       // vauhtilaatta nostaa vauhdin näin moninkertaiseksi huippunopeudesta
    hyppy: 0.11,        // hyppyrin nousunopeus = vauhti * tämä (ruutua/s korkeutta)
    painovoima: 9,
  };
  // Vaihdettava lista tien ja maiseman esineistä (lib = classname, tila = kalusteen state). Samat esineet kuin huoneessa 1259.
  const LISTA = {
    // huoneen tie x-akselin suuntaan: kaistat y0 .. y0+leveys-1, asfalttipalat samassa tahdissa kuin huoneen omat (x = 1, 4, 7 ...)
    tie: { y0: 21, leveys: 6, x0: 1, palakoko: 3, pala: { lib: 'Yvess5_MKart_Rue_Droit_1', tila: 1 }, lahtoX: 28, kisaVali: 72, ovi: { x: 0, y: 25 },   // oviruutu: huoneen lattiamaali näkyy siinä, joten tie piirretään sen päälle
      kaarre: { lib: 'Yvess5_MKart_Rue_Turne_2', tila: 0 }, sisakaarre: { lib: 'Yvess5_MKart_Rue_Turne_1', tila: 0 } },
    // maa 2x2 paloista, joista leikataan ruudut
    maa: { nurmi: { lib: 'country_grass', tila: 0 }, hiekka: { lib: 'dino_c15_floor', tila: 1 }, vesi: { lib: 'bw_water_2', tila: 0 } },
    vauhti: { lib: 'Yvess5_MKart_Speed', tila: 0 },
    hyppyri: { lib: 'Yvess5_MKart_Border', tila: 0 },
    // tämän alueen (x0 <= x < x1) sisällä huoneen omat kalusteet ovat maisema; sinne ei synny mitään
    huone: { x0: 1, y0: 1, x1: 49, y1: 49 },
    // esineet alueittain: osuus ruuduista tien lähellä (3 ruutua tiestä eteenpäin); korkeus px ja leveys ruutuina peittävyyttä varten
    esineet: {
      metsa: [{ lib: 'xmas_c15_alpinetree', tila: 1, osuus: 0.07, korkeus: 210 }, { lib: 'lm_bigrock', tila: 1, osuus: 0.004, korkeus: 66 }],
      jarvi: [{ lib: 'xmas_c15_alpinetree', tila: 1, osuus: 0.03, korkeus: 210 }],
      kallio: [{ lib: 'lm_bigrock', tila: 1, osuus: 0.05, korkeus: 66 }, { lib: 'xmas_c15_alpinetree', tila: 1, osuus: 0.025, korkeus: 210 }],
      pelto: [{ lib: 'horse_hay', tila: 0, osuus: 0.03, korkeus: 30 }, { lib: 'xmas_c15_alpinetree', tila: 1, osuus: 0.006, korkeus: 210 }],
      kyla: [{ lib: 'easter_c17_barn', tila: 0, osuus: 0.02, korkeus: 130, suunta: 2 }, { lib: 'val14_bench', tila: 0, osuus: 0.01, korkeus: 50, suunta: 2 }, { lib: 'circus_c24_flags', tila: 0, osuus: 0.015, korkeus: 80 }, { lib: 'xmas_c15_alpinetree', tila: 1, osuus: 0.01, korkeus: 210 }],
      kaupunki: [{ lib: 'easter_c17_barn', tila: 0, osuus: 0.05, korkeus: 130, suunta: 2 }, { lib: 'benzine_roood', tila: 0, osuus: 0.012, korkeus: 110 }, { lib: 'circus_c24_flags', tila: 0, osuus: 0.015, korkeus: 80 }, { lib: 'summer_c17_burgertruck', tila: 0, osuus: 0.004, korkeus: 100, suunta: 2 }],
    },
    // tiheä reuna (ajoalueen ulkopuolella, piirretään maan kuvaan): osuus ruuduista
    reuna: { puu: { lib: 'xmas_c15_alpinetree', tila: 1, osuus: 0.3 }, kivi: { lib: 'lm_bigrock', tila: 1, osuus: 0.18 } },
  };
  // Rata: suljettu lenkki, mutkat ruutuina (x, y). r = kaarresäde ruutuina soraosuuksilla; l = tien leveys; a = asfaltti (muuten sora).
  // Koordinaatit 6 ruudun ruudukossa: ruutu (cx, cy) alkaa x = 6cx+1, y = 6cy+21; huone on rivillä 0.
  const RK = (cx, cy, o) => ({ x: 6 * cx + 3.5, y: 6 * cy + 23.5, ...o });
  const RATA = [
    RK(-8, 0, { a: 1 }),            // lähtösuora huoneen läpi itään
    RK(16, 0, { r: 16 }),           // laaja kaari etelään, kuusimetsä
    RK(16, 3, { l: 6, r: 10 }), RK(17.6, 4.5, { l: 6, r: 10 }), RK(16, 6, { l: 6, r: 10 }),   // nopea S-mutka
    RK(16, 8, { l: 5, r: 5 }),      // tiukka jarrutus
    RK(23, 8, { l: 6, r: 14 }), RK(23, -6, { l: 7, r: 18 }),   // järven ranta: laajat kaaret
    RK(34, -6, { l: 7, r: 18 }), RK(34, 4, { l: 6, r: 6 }),
    RK(29, 4, { a: 1 }), RK(29, 11, { a: 1 }), RK(34, 11, { a: 1 }),   // kylä ja sikaani
    RK(34, 20, { a: 1 }),           // kaupunki ja katusuora
    RK(22, 20, { a: 1 }),
    RK(22, 15, { l: 5, r: 5 }), RK(20, 15, { l: 5, r: 6 }), RK(20, 22, { l: 5, r: 6 }),   // neula
    RK(6, 22, { l: 8, r: 16 }),     // peltosuora
    RK(6, 12, { l: 6, r: 4 }), RK(0, 12, { l: 5, r: 8 }), RK(0, 18, { l: 5, r: 8 }),       // kalliomutkat
    RK(-10, 18, { l: 6, r: 14 }), RK(-10, 8, { l: 5, r: 4 }), RK(-4, 8, { l: 6, r: 12 }), RK(-4, 3, { l: 6, r: 8 }),
    RK(-16, 3, { l: 7, r: 18 }), RK(-16, -8, { l: 7, r: 18 }), RK(-8, -8, { l: 6, r: 12 }), // järvimetsä
    // viimeinen kaarre takaisin huoneen suoralle
    RK(-8, 0, { l: 6, r: 12 }),
  ];
  // hyppyrit ja vauhtilaatat ruutukoordinaateissa (cx, cy); suunta = ajosuunta kohdassa
  const MERKIT = { hyppy: [[12, 0, 2], [34, 14, 4], [-10, 3, 6], [11, 22, 6], [-12, -8, 2]], vauhti: [[23, 0, 0], [26, 20, 6], [-10, 12, 0]] };
  // alueet ruutukoordinaateissa [x0, y0, x1, y1]; muualla metsää
  const ALUEET = [['jarvi', 24.5, -4.5, 32.5, 2.5], ['jarvi', -14.8, -6.5, -9.5, 1.5], ['kyla', 24, 4.8, 33, 11], ['kaupunki', 26, 12, 39, 22],
    ['kallio', -9, 9, -5, 17], ['kallio', 1, 13, 5, 21], ['pelto', 7, 13, 19, 25]];
  const AUTOT = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => 'hbx_r19_car_' + n);
  // huoneen kalusteet, joilla voi ajaa
  const ISTUTTAVAT = ['bw_van', 'bw_van_g', 'bw_van_p', 'val_c22_punkvan', 'val_c22_beachvan', 'army15_ltdhumvee', 'hween_c25_ambulance', 'hween_c25_retrocar1',
    'ads_ontrackgp_f1car', 'hween_c15_car', ...AUTOT];
  // Törmäyssäde jalanjäljestä (2x2 -> 1, 3x2 -> 1.25). SADE_MAX = suurin auton jalanjälki 2x4.
  const sade = (fx, fy) => (fx + fy) / 4;
  const SADE_MAX = 1.5, PUOLI_MAX = 2;   // PUOLI_MAX = pisimmän auton (4 ruutua) puolikas
  // parkissa olevina törmättävät autot, joilla ei ajeta
  const MUUT_AUTOT = ['mafia_c26_car', 'summer_c17_burgertruck'];
  // autot, joille on oma takakulman kuva (kuvat/1259/<lib>_6.png; suunta 0 on sen peilikuva)
  const TAKAKUVAT = ['bw_van', 'bw_van_g', 'val_c22_punkvan', 'val_c22_beachvan', 'hween_c25_retrocar1', 'army15_ltdhumvee', 'hween_c25_ambulance'];
  // Kuskin paikka suunnissa 2 (etu) ja 6 (taka); 4 ja 0 ovat peilikuvia. Luvut pikseleitä auton jalanjäljen keskipisteestä:
  // x = hahmon keskikohta, y = kuvan yläreuna, ikkuna = alue, jonka sisällä hahmo näkyy (ovi ja kori peittävät muun). Puuttuva = piilossa.
  const OVI = k => [[-60, -140], [60, -140], [60, k + 30], [-60, k - 30]];   // oven tai kyljen yläreunan yläpuoli, kylki laskee oikealle
  const KUSKI = {
    bw_van: { etu: { x: 0, y: -108 }, taka: { x: -30, y: -106, ikkuna: OVI(-20) } },
    bw_van_g: { etu: { x: 0, y: -108 }, taka: { x: -30, y: -106, ikkuna: OVI(-20) } },
    army15_ltdhumvee: { etu: { x: 0, y: -108, ikkuna: OVI(-33) }, taka: { x: 0, y: -108, ikkuna: OVI(-34) } },
    val_c22_punkvan: { etu: { x: 34, y: -92, ikkuna: [[16, -60], [38, -56], [50, -30], [50, -21], [16, -37]] } },
    val_c22_beachvan: { etu: { x: 33, y: -92, ikkuna: [[16, -61], [36, -51], [48, -24], [48, -20], [16, -35]] } },
    hween_c25_retrocar1: { etu: { x: -12, y: -93, ikkuna: [[-25, -59], [-8, -50], [1, -35], [2, -24], [-25, -35]] } },
    hween_c25_ambulance: { etu: { x: 32, y: -90, ikkuna: [[22, -57], [36, -45], [40, -30], [41, -21], [22, -27]] } },
  };
  // -> { x, y, ikkuna } valmiiksi peilattuna suunnalle d, tai null = kuski piilossa. Muilla autoilla hahmo auton päällä.
  function kuskiPaikka(lib, d) {
    const k = KUSKI[lib]; if (k && d % 2) return null;   // vinokuvissa kuski jää umpikorin sisään
    const p = k ? k[d === 2 || d === 4 ? 'etu' : 'taka'] : { x: 0, y: -108 };
    if (!p) return null;
    if (d === 2 || d === 6 || d % 2) return p;
    return { x: -p.x, y: p.y, ikkuna: p.ikkuna && p.ikkuna.map(([x, y]) => [-x, y]) };
  }
  // omat kuvat myös suunnalle 0, kun peilikuva ei kelpaa (teksti väärin päin)
  const OMA_0 = ['val_c22_punkvan'];
  const SUUNNAT = { w: [0, -1], a: [-1, 0], s: [0, 1], d: [1, 0] };   // sama kuin huoneen 1167 kävely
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
  function osuma(auto, muu, sivu) {
    const l = limitys(auto, muu, sivu); if (!l) return null;
    if (auto.kotiX !== undefined && muu.kotiX !== undefined) { const k = limitys(kotona(auto), kotona(muu)); if (k) l.s -= k.s; }
    return l.s > 1e-6 ? l : null;
  }

  // auto = {x, y, vx, vy, d}; napit = Set('w','a','s','d'); maasto = { aine(x,y), este(x,y,sade) }
  function aja(auto, napit, dt, maasto, A = ASETUS) {
    let kx = 0, ky = 0;
    for (const n of napit) if (SUUNNAT[n]) { kx += SUUNNAT[n][0]; ky += SUUNNAT[n][1]; }
    const pit = Math.hypot(kx, ky);
    const rx = Math.round(auto.x), ry = Math.round(auto.y), pinta = maasto.aine(rx, ry), sora = pinta === AINE.SORA;
    const huippu = A.huippu * (pinta === AINE.NURMI ? A.nurmiKerroin : 1);
    const pito = A.pito * (sora ? A.soraPito : 1), veto = A.kiihtyvyys * (sora ? A.soraKiihtyvyys : 1);
    // vauhtilaatta antaa sysäyksen kerran per ylitys, hyppyri nostaa ilmaan
    const merkki = maasto.merkki ? maasto.merkki(rx, ry) : null, v0 = Math.hypot(auto.vx, auto.vy);
    if (merkki && !auto.merkilla && v0 > 1 && !(auto.h > 0)) {
      if (merkki.tyyppi === 'vauhti') { const k = Math.max(1, A.huippu * A.boosti / v0); auto.vx *= k; auto.vy *= k; }
      else auto.vh = v0 * A.hyppy;
    }
    auto.merkilla = !!merkki;
    if (auto.h > 0 || auto.vh > 0) { auto.h = (auto.h || 0) + auto.vh * dt; auto.vh -= A.painovoima * dt; if (auto.h <= 0) { auto.h = 0; auto.vh = 0; } }
    if (pit) {
      // näppäimen suuntaan kiihdytetään (hiipuen), sivuttaisliike vaimenee pidolla, vastasuuntaan jarrutetaan
      const ux = kx / pit, uy = ky / pit;
      let pitkin = auto.vx * ux + auto.vy * uy, sx = auto.vx - pitkin * ux, sy = auto.vy - pitkin * uy;
      const sivu = Math.hypot(sx, sy), jaa = sivu > pito * dt ? 1 - pito * dt / sivu : 0;
      if (pitkin < 0) pitkin += A.jarru * dt;
      else if (pitkin < huippu) pitkin = Math.min(huippu, pitkin + veto * (1 - A.hiipuminen * pitkin / A.huippu) * dt);
      else pitkin = Math.max(huippu, pitkin - 2 * A.kitka * dt);
      auto.vx = ux * pitkin + sx * jaa; auto.vy = uy * pitkin + sy * jaa;
    } else {
      const v = Math.hypot(auto.vx, auto.vy), jaa = v > A.kitka * dt ? 1 - A.kitka * dt / v : 0;
      auto.vx *= jaa; auto.vy *= jaa;
    }
    const ux = auto.x + auto.vx * dt, uy = auto.y + auto.vy * dt;
    // koko auton muoto osuu esteisiin; kääntyessä esteen viereen jäänyt kulma ei jumita autoa, vaan silloin riittää keskikohdan säde
    const sade = Math.min(A.autonSade, auto.lev || A.autonSade);
    const kiinni = maasto.este(auto.x, auto.y, sade, auto), osuu = (x, y) => maasto.este(x, y, sade, kiinni ? null : auto);
    if (!osuu(ux, auto.y)) auto.x = ux; else auto.vx = 0;
    if (!osuu(auto.x, uy)) auto.y = uy; else auto.vy = 0;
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

  // Lähtöruutu numero i (pareittain lähtöviivan takana) ja palvelimen kisan tarkistuspisteet (client ei käytä niitä).
  const PAIKAT = [[28, 22], [28, 25], [18, 22], [23, 25], [8, 22], [13, 25]];
  const paikka = i => { const [x, y] = PAIKAT[i % PAIKAT.length]; return { x: x - 30 * Math.floor(i / PAIKAT.length), y, d: 2 }; };
  function reitti(tie = LISTA.tie) {
    const { kisaVali: v, leveys: l, y0, lahtoX } = tie, x0 = 66;
    const r = (a, b, c, d) => ({ x0: a - 0.5, y0: b - 0.5, x1: c - 0.5, y1: d - 0.5 });
    return [r(x0, y0, x0 + l, y0 + l), r(x0, y0 + v, x0 + l, y0 + v + l), r(x0 - v, y0 + v, x0 - v + l, y0 + v + l), r(x0 - v, y0, x0 - v + l, y0 + l), r(lahtoX, y0, lahtoX + 1, y0 + l)];
  }
  // tila = {seuraava, kierros}; true, kun kisa on ajettu
  function eteneKisassa(tila, x, y, pisteet, A = ASETUS) {
    const p = pisteet[tila.seuraava];
    if (x >= p.x0 && x <= p.x1 && y >= p.y0 && y <= p.y1) {
      tila.seuraava++;
      if (tila.seuraava === pisteet.length) { tila.seuraava = 0; tila.kierros++; }
    }
    return tila.kierros >= A.kierroksia;
  }

  // deterministinen 0..1 ruudulle
  const arpa = (x, y, s) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };

  // radan keskiviiva: asfaltti ruudukkoa pitkin suorin kulmin, sora kaarteissa säteellä r. -> [{x, y, l, a}] noin ruudun välein
  function keskiviiva(rata = RATA) {
    const p = [], n = rata.length - 1;   // viimeinen piste on sama kuin ensimmäinen
    const pituus = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
    const kaaret = rata.slice(0, n).map((q, i) => {
      const ennen = rata[(i + n - 1) % n], jalkeen = rata[(i + 1) % n];
      const u = { x: (ennen.x - q.x) / pituus(ennen, q), y: (ennen.y - q.y) / pituus(ennen, q) }, w = { x: (jalkeen.x - q.x) / pituus(jalkeen, q), y: (jalkeen.y - q.y) / pituus(jalkeen, q) };
      const kulma = Math.acos(Math.max(-1, Math.min(1, u.x * w.x + u.y * w.y)));   // viivojen välinen kulma
      const r = q.a || !q.r || kulma < 0.01 || Math.PI - kulma < 0.01 ? 0 : q.r;
      const t = r ? Math.min(r / Math.tan(kulma / 2), pituus(ennen, q) / 2, pituus(jalkeen, q) / 2) : 0;
      return { q, alku: { x: q.x + u.x * t, y: q.y + u.y * t }, loppu: { x: q.x + w.x * t, y: q.y + w.y * t } };
    });
    for (let i = 0; i < n; i++) {
      const k = kaaret[i], s = kaaret[(i + 1) % n], seur = rata[(i + 1) % n];
      const m = Math.max(1, Math.round(pituus(k.alku, k.loppu) * 1.2));
      // neliöllinen Bézier kulman kautta
      for (let j = 0; j < m && pituus(k.alku, k.loppu) > 0; j++) { const t = j / m, a = (1 - t) ** 2, b = 2 * t * (1 - t), c = t * t; p.push({ x: a * k.alku.x + b * k.q.x + c * k.loppu.x, y: a * k.alku.y + b * k.q.y + c * k.loppu.y, l: k.q.l || 6, a: !!(k.q.a) }); }
      const d = pituus(k.loppu, s.alku), L = Math.max(1, Math.round(d));
      for (let j = 0; j < L && d > 0; j++) { const t = j / L; p.push({ x: k.loppu.x + (s.alku.x - k.loppu.x) * t, y: k.loppu.y + (s.alku.y - k.loppu.y) * t, l: seur.l || 6, a: !!seur.a }); }
    }
    return p;
  }

  function luoMaailma(lista = LISTA, siemen = ASETUS.siemen, N = ASETUS.lohko) {
    const h = lista.huone, maa = lista.maa, T = lista.tie, M = ASETUS.sivuMaasto, KAUAS = M + 14;
    const huoneessa = (x, y) => x >= h.x0 && x < h.x1 && y >= h.y0 && y < h.y1;
    const avain = (x, y) => x * 4096 + y;
    const viiva = keskiviiva();
    // asfaltti: 6 x 6 -ruudut ruudukossa (huoneen palojen tahdissa); sora: ruudut keskiviivan leveydellä
    const asfaltti = new Map(), tie = new Map();   // asfaltti: 'cx,cy' -> Set(yhteydet 'ita','lansi','etela','pohjoinen')
    const merkitse = (cx, cy, s) => { const k = cx + ',' + cy; if (!asfaltti.has(k)) asfaltti.set(k, new Set()); if (s) asfaltti.get(k).add(s); };
    for (let i = 0; i + 1 < RATA.length; i++) {
      const a = RATA[i], b = RATA[i + 1]; if (!b.a && !(i === 0 && a.a)) continue;
      const ca = [Math.round((a.x - 3.5) / 6), Math.round((a.y - 23.5) / 6)], cb = [Math.round((b.x - 3.5) / 6), Math.round((b.y - 23.5) / 6)];
      const dx = Math.sign(cb[0] - ca[0]), dy = Math.sign(cb[1] - ca[1]), eteen = dx > 0 ? 'ita' : dx < 0 ? 'lansi' : dy > 0 ? 'etela' : 'pohjoinen', taakse = { ita: 'lansi', lansi: 'ita', etela: 'pohjoinen', pohjoinen: 'etela' }[eteen];
      for (let x = ca[0], y = ca[1]; ; x += dx, y += dy) {
        const alku = x === ca[0] && y === ca[1], loppu = x === cb[0] && y === cb[1];
        if (!alku) merkitse(x, y, taakse);
        if (!loppu) merkitse(x, y, eteen);
        if (loppu) break;
      }
    }
    // huoneen suora jatkuu lähtösuorana: ruudut -8..16 rivillä 0
    for (let cx = -7; cx <= 15; cx++) { merkitse(cx, 0, 'ita'); merkitse(cx, 0, 'lansi'); }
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
    const alue = (x, y) => { const cx = (x - 1) / 6, cy = (y - 21) / 6; const a = ALUEET.find(q => cx >= q[1] && cx < q[3] && cy >= q[2] && cy < q[4]); return a ? a[0] : 'metsa'; };
    // järvi ei ylety tielle eikä pientareelle
    const vesi = (x, y) => !huoneessa(x, y) && matka(x, y) > 4 && alue(x, y) === 'jarvi';
    const aine = (x, y) => { const t = tienKohta(x, y); if (t !== undefined) return t; if (vesi(x, y)) return AINE.VESI; return matka(x, y) > M && !huoneessa(x, y) ? AINE.METSA : AINE.NURMI; };
    // peittäisikö korkea esine kohdassa (x, y) tietä: tie näytöllä esineen takana
    const peittaa = (x, y, korkeus) => { for (let a = 0; a * 16 < korkeus + 16; a++) for (let b = Math.max(0, a - 3); b <= a + 3 && (a + b) * 16 < korkeus + 16; b++) if ((a || b) && tienKohta(x - a, y - b) !== undefined) return true; return false; };
    const esine = (x, y) => {
      const d = matka(x, y);
      if (huoneessa(x, y) || d < 3 || d > M || vesi(x, y)) return null;
      let a = arpa(x, y, siemen);
      for (const m of lista.esineet[alue(x, y)]) { if (a < m.osuus) return peittaa(x, y, m.korkeus) ? null : m; a -= m.osuus; }
      return null;
    };
    const esineMuisti = new Map();
    const esineKohta = (x, y) => { const k = avain(x, y); let q = esineMuisti.get(k); if (q === undefined) esineMuisti.set(k, q = esine(x, y)); return q; };
    // ajoa estävä ruutu: kartan tiheä reuna, vesi tai esine
    const este = (x, y) => !huoneessa(x, y) && tienKohta(x, y) === undefined && (matka(x, y) > M || vesi(x, y) || !!esineKohta(x, y));
    const merkit = new Map();   // 'x,y' -> { tyyppi, suunta }
    for (const [tyyppi, lista2] of Object.entries(MERKIT)) for (const [cx, cy, d] of lista2) {
      const x = 6 * cx + 3, y = 6 * cy + 23;
      // poikkisuunta ajosuuntaan nähden
      for (let j = -3; j <= 4; j++) { const [mx, my] = d % 4 === 2 ? [x, y + j] : [x + j, y]; if (tienKohta(mx, my) !== undefined && (tyyppi === 'hyppy' || j === -1 || j === 2)) merkit.set(mx + ',' + my, { tyyppi, suunta: d }); }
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
    // aine[x + y*W + z*W*H]; nyt Z = 1, palikkamaailmassa sama taulu jatkuu ylöspäin
    function lohko(cx, cy) {
      const a = new Uint8Array(N * N), esineet = [], ruudut = [], tiepalat = [], reunat = [], litteat = [];
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const x = cx * N + i, y = cy * N + j, t = aine(x, y);
        a[i + j * N] = t;
        if (huoneessa(x, y)) continue;
        const pala = t === AINE.SORA ? maa.hiekka : t === AINE.VESI ? maa.vesi : maa.nurmi;
        if (t !== AINE.TIE) ruudut.push({ lib: pala.lib, tila: pala.tila, x, y });
        if (mod(x - T.x0, 3) === 0 && mod(y - T.y0, 3) === 0 && t === AINE.TIE) { const p = asfalttipala(x, y); if (p) tiepalat.push({ lib: p.lib, tila: p.tila, x, y, suunta: p.suunta, tie: true }); }
        const m = merkit.get(x + ',' + y);
        if (m) { const l = m.tyyppi === 'vauhti' ? lista.vauhti : lista.hyppyri; litteat.push({ lib: l.lib, tila: l.tila, x, y, suunta: m.suunta }); }
        const q = esineKohta(x, y);
        if (q) esineet.push({ lib: q.lib, tila: q.tila || 0, x, y, suunta: q.suunta || 0, este: true });
        // tiheä reuna maan kuvaan
        const d = matka(x, y);
        if (d > M && t !== AINE.VESI) {
          const r = alue(x, y) === 'kallio' ? lista.reuna.kivi : lista.reuna.puu;
          if (arpa(x, y, siemen + 1) < r.osuus) reunat.push({ lib: r.lib, tila: r.tila, x, y });
        }
      }
      return { cx, cy, W: N, H: N, Z: 1, aine: a, ruudut, palat: tiepalat, esineet, reunat, litteat };
    }
    return { aine, lohko, este, merkki: (x, y) => merkit.get(x + ',' + y), viiva, matka };
  }

  const A1259 = { ASETUS, LISTA, RATA, MERKIT, ALUEET, keskiviiva, AUTOT, TAKAKUVAT, OMA_0, KUSKI, kuskiPaikka, ISTUTTAVAT, MUUT_AUTOT, SADE_MAX, PUOLI_MAX, sade, muoto, limitys, osuma, massa, tormaaParkkiin, tormaaAjajaan, heiluri, kimpoa, SUUNNAT, AINE, mod, kuvaSuunta, aja, paikka, reitti, eteneKisassa, luoMaailma };
  juuri.A1259 = A1259;
  if (typeof module !== 'undefined' && module.exports) module.exports = A1259;
})(typeof globalThis !== 'undefined' ? globalThis : this);
