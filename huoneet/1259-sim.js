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
  };
  // Vaihdettava lista tien ja maiseman esineistä (lib = classname, tila = kalusteen state). Samat esineet kuin huoneessa 1259.
  const LISTA = {
    // suora tie x-akselin suuntaan: kaistat y0 .. y0+leveys-1, palat samassa tahdissa kuin huoneen omat (x = 1, 4, 7 ...)
    tie: { y0: 21, leveys: 6, x0: 1, palakoko: 3, pala: { lib: 'Yvess5_MKart_Rue_Droit_1', tila: 1 }, lahtoX: 28, kisaVali: 72, ovi: { x: 0, y: 25 } },   // oviruutu: huoneen lattiamaali näkyy siinä, joten tie piirretään sen päälle
    // maa 2x2 paloina parittomissa ruuduissa kuten huoneessa; hiekka kaistaleena tien kummallakin puolella
    maa: { koko: 2, nurmi: { lib: 'country_grass', tila: 0 }, hiekka: { lib: 'dino_c15_floor', tila: 1 }, hiekkaLeveys: 2 },
    // tämän alueen (x0 <= x < x1) sisällä huoneen omat kalusteet ovat maisema; sinne ei synny mitään
    huone: { x0: 1, y0: 1, x1: 49, y1: 49 },
    // rivit tien vieressä: taakse = tien takana (pienempi y), eteen = katsojan puolella, jossa korkea puu peittäisi auton, joten kauempana
    reunat: [
      { lib: 'xmas_c15_alpinetree', tila: 1, taakse: 3, eteen: 8, vali: 5, siirto: 0, este: true },
      { lib: 'bump_signs', tila: 2, taakse: 2, eteen: 4, vali: 29, siirto: 11, este: true, suunta: 2 },
    ],
    // tiheys huoneen mukaan: 104 kuusta 48 x 48 ruudulla (4,5 %), rivit mukaan lukien
    // satunnaiset: osuus ruuduista, vähintään taakse/eteen ruudun päässä tiestä
    maasto: [
      { lib: 'xmas_c15_alpinetree', tila: 1, osuus: 0.035, taakse: 3, eteen: 8, este: true },
      { lib: 'lm_bigrock', tila: 1, osuus: 0.003, taakse: 4, eteen: 8, este: true },
    ],
  };
  const AUTOT = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => 'hbx_r19_car_' + n);
  // huoneen kalusteet, joilla voi ajaa
  const ISTUTTAVAT = ['bw_van', 'bw_van_g', 'bw_van_p', 'val_c22_punkvan', 'val_c22_beachvan', 'army15_ltdhumvee', 'hween_c25_ambulance', 'hween_c25_retrocar1',
    'ads_ontrackgp_f1car', 'hween_c15_car', ...AUTOT];
  // Törmäyssäde jalanjäljestä (2x2 -> 1, 3x2 -> 1.25). SADE_MAX = suurin auton jalanjälki 2x4.
  const sade = (fx, fy) => (fx + fy) / 4;
  const SADE_MAX = 1.5;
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
    const k = KUSKI[lib];
    if (k && d % 2) return ((A1259.VINOKUSKI || {})[lib] || {})[d] || null;
    const p = k ? k[d === 2 || d === 4 ? 'etu' : 'taka'] : { x: 0, y: -108 };
    if (!p) return null;
    if (d === 2 || d === 6 || d % 2) return p;
    return { x: -p.x, y: p.y, ikkuna: p.ikkuna && p.ikkuna.map(([x, y]) => [-x, y]) };
  }
  // omat kuvat myös suunnalle 0, kun peilikuva ei kelpaa (teksti väärin päin)
  const OMA_0 = ['val_c22_punkvan'];
  const SUUNNAT = { w: [0, -1], a: [-1, 0], s: [0, 1], d: [1, 0] };   // sama kuin huoneen 1167 kävely
  const SUORAT = { w: [-1, -1], a: [-1, 1], s: [1, 1], d: [1, -1] };   // vaihtoehtoinen ohjaus: w = ruudulla suoraan ylös, d = suoraan oikealle
  const AINE = { NURMI: 0, TIE: 1, LAHTO: 2 };
  const mod = (a, n) => ((a % n) + n) % n;

  // Auton kuvasuunta (0 = -y, 2 = +x, 4 = +y, 6 = -x, parittomat vinoon). Edellinen pidetään rajan tuntumassa, ettei kuva väpätä.
  function kuvaSuunta(vx, vy, edellinen) {
    if (Math.hypot(vx, vy) < 0.05) return edellinen;
    const k = Math.atan2(vy, vx) / (Math.PI / 4) + 2, uusi = mod(Math.round(k), 8);
    const ero = Math.abs(mod(k - edellinen + 4, 8) - 4);
    return ero < 0.5 + 6 / 45 ? edellinen : uusi;
  }

  // auto = {x, y, vx, vy, d}; napit = Set('w','a','s','d'); maasto = { aine(x,y), este(x,y,sade) }
  function aja(auto, napit, dt, maasto, A = ASETUS) {
    let kx = 0, ky = 0;
    const S = napit.suora ? SUORAT : SUUNNAT;
    for (const n of napit) if (S[n]) { kx += S[n][0]; ky += S[n][1]; }
    const pit = Math.hypot(kx, ky);
    const huippu = A.huippu * (maasto.aine(Math.round(auto.x), Math.round(auto.y)) === AINE.NURMI ? A.nurmiKerroin : 1);
    if (pit) {
      // näppäimen suuntaan kiihdytetään (hiipuen), sivuttaisliike vaimenee pidolla, vastasuuntaan jarrutetaan
      const ux = kx / pit, uy = ky / pit;
      let pitkin = auto.vx * ux + auto.vy * uy, sx = auto.vx - pitkin * ux, sy = auto.vy - pitkin * uy;
      const sivu = Math.hypot(sx, sy), jaa = sivu > A.pito * dt ? 1 - A.pito * dt / sivu : 0;
      if (pitkin < 0) pitkin += A.jarru * dt;
      else if (pitkin < huippu) pitkin = Math.min(huippu, pitkin + A.kiihtyvyys * (1 - A.hiipuminen * pitkin / A.huippu) * dt);
      else pitkin = Math.max(huippu, pitkin - 2 * A.kitka * dt);
      auto.vx = ux * pitkin + sx * jaa; auto.vy = uy * pitkin + sy * jaa;
    } else {
      const v = Math.hypot(auto.vx, auto.vy), jaa = v > A.kitka * dt ? 1 - A.kitka * dt / v : 0;
      auto.vx *= jaa; auto.vy *= jaa;
    }
    const ux = auto.x + auto.vx * dt, uy = auto.y + auto.vy * dt;
    if (!maasto.este(ux, auto.y, A.autonSade)) auto.x = ux; else auto.vx = 0;
    if (!maasto.este(auto.x, uy, A.autonSade)) auto.y = uy; else auto.vy = 0;
    auto.d = kuvaSuunta(auto.vx, auto.vy, auto.d);
    return auto;
  }

  // Lähin sallittu väli: säteiden summa, mutta omalle lähtöpaikalle pääsee aina, vaikka naapuri olisi vieressä.
  const vali = (auto, r, kx, ky, kr) => Math.min(r + kr, auto.kotiX === undefined ? Infinity : Math.hypot(auto.kotiX - kx, auto.kotiY - ky));
  // Parkissa oleva auto kohde = { koti: {x, y}, r, ox, oy, vx, vy } (ox, oy = tönäisyn siirtymä). Muuttaa ajavaa autoa ja kohdetta;
  // palauttaa törmäysnopeuden (0 = ei osumaa). Poispäin ajavaa ei pidätellä, joten kiinni ei voi jäädä.
  function tormaaParkkiin(auto, r, kohde, A = ASETUS) {
    const x = kohde.koti.x + kohde.ox, y = kohde.koti.y + kohde.oy;
    const dx = auto.x - x, dy = auto.y - y, d = Math.hypot(dx, dy), min = vali(auto, r, kohde.koti.x, kohde.koti.y, kohde.r);
    if (d >= min - 1e-6 || d < 1e-6) return 0;
    const nx = dx / d, ny = dy / d, vn = (auto.vx - kohde.vx) * nx + (auto.vy - kohde.vy) * ny;
    auto.x += nx * (min - d) * 0.5; auto.y += ny * (min - d) * 0.5;
    if (vn >= 0) return 0;
    auto.vx -= (1 + A.kimmo) * vn * nx; auto.vy -= (1 + A.kimmo) * vn * ny;
    kohde.vx += vn * A.tonaisy * nx; kohde.vy += vn * A.tonaisy * ny;
    return -vn;
  }
  // Toisen ajajan auto muu = { x, y, vx, vy, r, kotiX, kotiY } ennakoituna tähän hetkeen. Palvelin ratkaisee törmäyksen, mutta sen
  // vastaus on verkon viiveen verran myöhässä, joten oma auto kimpoaa heti; toisen selain tekee saman omalle autolleen.
  // muu.sivu muistaa, miltä puolelta tultiin, ettei ennakoinnin hyppäys työnnä autoa toisen läpi. Palauttaa törmäysnopeuden.
  function tormaaAjajaan(auto, r, muu, A = ASETUS) {
    let dx = auto.x - muu.x, dy = auto.y - muu.y, d = Math.hypot(dx, dy);
    const min = vali(auto, r, muu.kotiX, muu.kotiY, muu.r);
    if (d >= min - 1e-6 || d < 1e-6) { if (d >= min) muu.sivu = d > 1e-6 ? { x: dx / d, y: dy / d } : null; return 0; }
    let nx = dx / d, ny = dy / d;
    if (muu.sivu && nx * muu.sivu.x + ny * muu.sivu.y < 0) { nx = muu.sivu.x; ny = muu.sivu.y; d = -d; }
    else muu.sivu = { x: nx, y: ny };
    const osa = muu.r * muu.r / (r * r + muu.r * muu.r);
    auto.x += nx * (min - d) * osa; auto.y += ny * (min - d) * osa;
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

  // Lähtöruutu numero i (pareittain lähtöviivan takana) ja kisan tarkistuspisteet: yksi kortteli ympäri.
  // Huoneen lähtöruudukon F1-autot ovat pääsuoralla (x6-9 ja x16-19 y24-25, x11-14 ja x21-24 y22-23): paikat ovat niiden väleissä ja edessä.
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

  function luoMaailma(lista = LISTA, siemen = ASETUS.siemen, N = ASETUS.lohko) {
    const { y0, leveys: l, x0, palakoko: k, pala } = lista.tie, h = lista.huone, maa = lista.maa;
    const huoneessa = (x, y) => x >= h.x0 && x < h.x1 && y >= h.y0 && y < h.y1;
    // etäisyys tien reunaan: negatiivinen = tien takana, positiivinen = katsojan puolella, 0 = tiellä
    const reunaan = y => (y < y0 ? y - y0 : y > y0 + l - 1 ? y - (y0 + l - 1) : 0);
    const aine = (x, y) => (reunaan(y) === 0 ? AINE.TIE : AINE.NURMI);
    const sopii = (r, e) => (e < 0 ? -e >= r.taakse : e >= r.eteen);
    const esine = (x, y) => {
      const e = reunaan(y);
      if (huoneessa(x, y) || !e) return null;
      for (const r of lista.reunat) if ((e === -r.taakse || e === r.eteen) && mod(x - r.siirto, r.vali) === 0) return r;
      let a = arpa(x, y, siemen);
      for (const m of lista.maasto) { if (a < m.osuus) return sopii(m, e) ? m : null; a -= m.osuus; }
      return null;
    };
    // aine[x + y*W + z*W*H]; nyt Z = 1, palikkamaailmassa sama taulu jatkuu ylöspäin
    function lohko(cx, cy) {
      const a = new Uint8Array(N * N), esineet = [], palat = [], tiepalat = [];
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const x = cx * N + i, y = cy * N + j, e = reunaan(y);
        a[i + j * N] = aine(x, y);
        // maapala omistaa ruudut (x, y)...(x+koko-1, y+koko-1); tien viereen hiekka
        if (!huoneessa(x, y) && !e) {
          if (mod(x - x0, k) === 0 && mod(y - y0, k) === 0) tiepalat.push({ lib: pala.lib, tila: pala.tila, x, y, suunta: 2 });
        } else if (!huoneessa(x, y) && mod(x - x0, maa.koko) === 0) {
          const hiekka = Math.abs(e) <= maa.hiekkaLeveys;
          // hiekkakaistale alkaa tien reunasta; nurmi huoneen tahdissa (parittomat rivit)
          const alku = e < 0 ? y === y0 - maa.hiekkaLeveys : y === y0 + l;
          if (hiekka ? alku : mod(y - y0, maa.koko) === 0 && Math.abs(e) > maa.hiekkaLeveys) {
            const p = hiekka ? maa.hiekka : maa.nurmi;
            palat.push({ lib: p.lib, tila: p.tila, x, y, suunta: 0 });
          }
        }
        const q = esine(x, y);
        if (q) esineet.push({ lib: q.lib, tila: q.tila || 0, x, y, suunta: q.suunta || 0, este: !!q.este });
      }
      return { cx, cy, W: N, H: N, Z: 1, aine: a, palat: palat.concat(tiepalat), esineet };
    }
    return { aine, lohko };
  }

  const A1259 = { ASETUS, LISTA, AUTOT, TAKAKUVAT, OMA_0, KUSKI, kuskiPaikka, ISTUTTAVAT, MUUT_AUTOT, SADE_MAX, sade, vali, tormaaParkkiin, tormaaAjajaan, heiluri, kimpoa, SUUNNAT, AINE, mod, kuvaSuunta, aja, paikka, reitti, eteneKisassa, luoMaailma };
  juuri.A1259 = A1259;
  if (typeof module !== 'undefined' && module.exports) module.exports = A1259;
})(typeof globalThis !== 'undefined' ? globalThis : this);
