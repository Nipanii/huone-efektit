// Huone 1259 ajopeli: säädettävät arvot, ajofysiikka, maailma lohkoina ja kisa. Sama tiedosto ajetaan clientissä (globalThis.A1259)
//   ja pelipalvelimella (node: require). Ei DOMia, ei verkkoa.
// Koordinaatit ovat huoneen ruutuja: pääsuora on y 21-26, ajosuunta +x, ja maailma jatkuu huoneen ulkopuolelle samoilla luvuilla.
'use strict';
(function (juuri) {
  // Koearvot: näitä ei ole vielä päätetty.
  const ASETUS = {
    huippu: 7,          // ruutua sekunnissa tiellä
    nurmiKerroin: 0.45, // huippunopeus tien ulkopuolella
    kiihtyvyys: 9,      // ruutua/s², näppäin pohjassa
    kitka: 7,           // ruutua/s², näppäimet ylhäällä
    autonSade: 0.9,     // esteosuman säde ruutuina
    lahetysMs: 50,      // oman tilan lähetys palvelimelle
    valitysMs: 50,      // palvelin lähettää muiden tilat
    uudelleenMs: 5000,  // katkenneen palvelinyhteyden uusi yritys
    kameraNopeus: 1.5,  // kuinka nopeasti kamera liukuu auton keskittämiseen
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
  const SUUNNAT = { w: [0, -1], a: [-1, 0], s: [0, 1], d: [1, 0] };   // sama kuin huoneen 1167 kävely
  const AINE = { NURMI: 0, TIE: 1, LAHTO: 2 };
  const mod = (a, n) => ((a % n) + n) % n;

  // Auton kuvasuunta (0 = -y, 2 = +x, 4 = +y, 6 = -x). Vinossa edellinen pidetään, kunnes toinen akseli on selvästi suurempi.
  function kuvaSuunta(vx, vy, edellinen) {
    const ax = Math.abs(vx), ay = Math.abs(vy);
    if (ax < 0.05 && ay < 0.05) return edellinen;
    const xEhdokas = vx > 0 ? 2 : 6, yEhdokas = vy > 0 ? 4 : 0;
    if (Math.abs(ax - ay) < 0.15 * Math.max(ax, ay) && (edellinen === xEhdokas || edellinen === yEhdokas)) return edellinen;
    return ax >= ay ? xEhdokas : yEhdokas;
  }

  // auto = {x, y, vx, vy, d}; napit = Set('w','a','s','d'); maasto = { aine(x,y), este(x,y,sade) }
  function aja(auto, napit, dt, maasto, A = ASETUS) {
    let kx = 0, ky = 0;
    for (const n of napit) if (SUUNNAT[n]) { kx += SUUNNAT[n][0]; ky += SUUNNAT[n][1]; }
    const pit = Math.hypot(kx, ky);
    const huippu = A.huippu * (maasto.aine(Math.round(auto.x), Math.round(auto.y)) === AINE.NURMI ? A.nurmiKerroin : 1);
    const tx = pit ? kx / pit * huippu : 0, ty = pit ? ky / pit * huippu : 0;
    const dx = tx - auto.vx, dy = ty - auto.vy, ero = Math.hypot(dx, dy);
    const muutos = (pit ? A.kiihtyvyys : A.kitka) * dt;
    if (ero <= muutos) { auto.vx = tx; auto.vy = ty; } else { auto.vx += dx / ero * muutos; auto.vy += dy / ero * muutos; }
    const ux = auto.x + auto.vx * dt, uy = auto.y + auto.vy * dt;
    if (!maasto.este(ux, auto.y, A.autonSade)) auto.x = ux; else auto.vx = 0;
    if (!maasto.este(auto.x, uy, A.autonSade)) auto.y = uy; else auto.vy = 0;
    auto.d = kuvaSuunta(auto.vx, auto.vy, auto.d);
    return auto;
  }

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

  const A1259 = { ASETUS, LISTA, AUTOT, ISTUTTAVAT, SUUNNAT, AINE, mod, kuvaSuunta, aja, paikka, reitti, eteneKisassa, luoMaailma };
  juuri.A1259 = A1259;
  if (typeof module !== 'undefined' && module.exports) module.exports = A1259;
})(typeof globalThis !== 'undefined' ? globalThis : this);
