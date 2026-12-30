// Huone 1259 ajopeli, kartan alue "kyla": kylä ja sikaani. Pelkkää dataa; muoto on kuvattu tiedostossa 1259-kartta/LUE.md.
(g => {
  // tien ruudukko: 6 x 6 ruudun solut. R = solun keskikohta tielle, K = solun vasen yläkulma, M = merkki tien solussa
  const R = (cx, cy, o) => ({ x: 6 * cx + 3.5, y: 6 * cy + 23.5, ...o }), K = (cx, cy) => [6 * cx + 1, 6 * cy + 21], M = (tyyppi, cx, cy, suunta) => ({ tyyppi, x: 6 * cx + 3, y: 6 * cy + 23, suunta });
  (g.A1259Kartta = g.A1259Kartta || {}).kyla = {
    nro: 3,
    laatikot: [[...K(25, 1), ...K(46, 12)]],
    tie: [
      R(34, 1, { l: 6 }),
      R(34, 4, { l: 6, r: 6 }),
      R(29, 4, { a: 1 }),
      R(29, 11, { a: 1 }),
      R(34, 11, { a: 1 }),
    ],
    loppu: R(34, 12, { a: 1 }),
    asfaltti: [],
    maasto: [],
    esineet: [],
    hajonta: [
      { lib: 'easter_c17_barn', tila: 0, osuus: 0.02, korkeus: 130, suunta: 2 },
      { lib: 'val14_bench', tila: 0, osuus: 0.01, korkeus: 50, suunta: 2 },
      { lib: 'circus_c24_flags', tila: 0, osuus: 0.015, korkeus: 80 },
      { lib: 'xmas_c15_alpinetree', tila: 1, osuus: 0.01, korkeus: 210 },
    ],
    reuna: { lib: 'xmas_c15_alpinetree', tila: 1, osuus: 0.3 },
    merkit: [],
  };
})(globalThis);
