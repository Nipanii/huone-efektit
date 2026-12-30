// Huone 1259 ajopeli, kartan alue "kaupunki": kaupunki ja katusuora. Pelkkää dataa; muoto on kuvattu tiedostossa 1259-kartta/LUE.md.
(g => {
  // tien ruudukko: 6 x 6 ruudun solut. R = solun keskikohta tielle, K = solun vasen yläkulma, M = merkki tien solussa
  const R = (cx, cy, o) => ({ x: 6 * cx + 3.5, y: 6 * cy + 23.5, ...o }), K = (cx, cy) => [6 * cx + 1, 6 * cy + 21], M = (tyyppi, cx, cy, suunta) => ({ tyyppi, x: 6 * cx + 3, y: 6 * cy + 23, suunta });
  (g.A1259Kartta = g.A1259Kartta || {}).kaupunki = {
    nro: 4,
    laatikot: [[...K(25, 12), ...K(46, 30)]],
    tie: [
      R(34, 12, { a: 1 }),
      R(34, 20, { a: 1 }),
    ],
    loppu: R(25, 20, { a: 1 }),
    asfaltti: [],
    maasto: [],
    esineet: [],
    hajonta: [
      { lib: 'easter_c17_barn', tila: 0, osuus: 0.05, korkeus: 130, suunta: 2 },
      { lib: 'benzine_roood', tila: 0, osuus: 0.012, korkeus: 110 },
      { lib: 'circus_c24_flags', tila: 0, osuus: 0.015, korkeus: 80 },
      { lib: 'summer_c17_burgertruck', tila: 0, osuus: 0.004, korkeus: 100, suunta: 2 },
    ],
    reuna: { lib: 'xmas_c15_alpinetree', tila: 1, osuus: 0.3 },
    merkit: [
      M('hyppy', 34, 14, 4),
      M('vauhti', 26, 20, 6),
    ],
  };
})(globalThis);
