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
  // Vaihdettava lista tien ja reunusten esineistä (lib = classname).
  const LISTA = {
    tie: { vali: 72, leveys: 6, x0: 66, y0: 21, lahtoX: 30, palakoko: 3, pala: 'Yvess5_MKart_Rue_Droit_1', lahtopala: 'Yvess5_MKart_Rue_End', nurmipala: 'Yvess5_MKart_Pelouse' },
    // tämän alueen sisällä huoneen omat kalusteet ovat maisema; sinne ei synny mitään
    huone: { x0: 0, y0: 0, x1: 48, y1: 48 },
    reunat: [
      { lib: 'xmas_c25_tree1a', etaisyys: 2, vali: 7, siirto: 0, suunta: 0, este: true },
      { lib: 'tree3', etaisyys: 2, vali: 7, siirto: 3, suunta: 0, este: true },
    ],
    maasto: [{ lib: 'plant_pineapple', osuus: 0.012, suunta: 0, este: true }],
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
    const { vali: v, leveys: l, x0, y0, lahtoX } = tie;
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
    const { vali: v, leveys: l, x0, y0, lahtoX, palakoko: k, pala, lahtopala } = lista.tie, h = lista.huone;
    const huoneessa = (x, y) => x >= h.x0 && x <= h.x1 && y >= h.y0 && y <= h.y1;
    const aine = (x, y) => {
      const vaaka = mod(y - y0, v) < l;
      if (x === lahtoX && y >= y0 && y < y0 + l) return AINE.LAHTO;
      if (vaaka) return AINE.TIE;
      return !huoneessa(x, y) && mod(x - x0, v) < l ? AINE.TIE : AINE.NURMI;
    };
    // etäisyys ruudusta lähimpään tien reunaan (0 = tiellä)
    const reunaan = t => { const r = mod(t, v); return r < l ? 0 : Math.min(r - l + 1, v - r); };
    const esine = (x, y) => {
      if (huoneessa(x, y) || aine(x, y) !== AINE.NURMI) return null;
      const ex = reunaan(x - x0), ey = reunaan(y - y0);
      for (const r of lista.reunat) {
        if (ey === r.etaisyys && ex > r.etaisyys && mod(x - r.siirto, r.vali) === 0) return r;
        if (ex === r.etaisyys && ey > r.etaisyys && mod(y - r.siirto, r.vali) === 0) return r;
      }
      if (ex < 4 || ey < 4) return null;
      let a = arpa(x, y, siemen);
      for (const m of lista.maasto) { if (a < m.osuus) return m; a -= m.osuus; }
      return null;
    };
    // aine[x + y*W + z*W*H]; nyt Z = 1, palikkamaailmassa sama taulu jatkuu ylöspäin
    function lohko(cx, cy) {
      const a = new Uint8Array(N * N), esineet = [], palat = [];
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const x = cx * N + i, y = cy * N + j;
        a[i + j * N] = aine(x, y);
        const rx = mod(x - x0, v), ry = mod(y - y0, v);
        // tiepalat (k x k) suorille; risteys jää pelkäksi asfaltiksi. suunta 2 = x-akselin suuntaan, 0 = y-akselin
        // Pääsuoran palat tulevat myös huoneen alueelle: huoneen omat kalusteet piirretään niiden päälle.
          if (ry < l && rx >= l && ry % k === 0 && rx % k === 0) palat.push({ lib: x === lahtoX && y >= y0 && y < y0 + l ? lahtopala : pala, x, y, suunta: 2 });
          if (rx < l && ry >= l && rx % k === 0 && ry % k === 0 && !huoneessa(x, y)) palat.push({ lib: pala, x, y, suunta: 0 });
        const e = esine(x, y);
        if (e) esineet.push({ lib: e.lib, x, y, suunta: e.suunta, este: !!e.este });
      }
      return { cx, cy, W: N, H: N, Z: 1, aine: a, palat, esineet };
    }
    return { aine, lohko };
  }

  const A1259 = { ASETUS, LISTA, AUTOT, ISTUTTAVAT, SUUNNAT, AINE, mod, kuvaSuunta, aja, paikka, reitti, eteneKisassa, luoMaailma };
  juuri.A1259 = A1259;
  if (typeof module !== 'undefined' && module.exports) module.exports = A1259;
})(typeof globalThis !== 'undefined' ? globalThis : this);
