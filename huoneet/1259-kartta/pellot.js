// Huone 1259 ajopeli, kartan alue "pellot": neulansilmä ja pitkä peltosuora. Pelkkää dataa; muoto on kuvattu tiedostossa 1259-kartta/LUE.md.
(g => {
  // tien ruudukko: 6 x 6 ruudun solut. R = solun keskikohta tielle, K = solun vasen yläkulma, M = merkki tien solussa
  const R = (cx, cy, o) => ({ x: 6 * cx + 3.5, y: 6 * cy + 23.5, ...o }), K = (cx, cy) => [6 * cx + 1, 6 * cy + 21], M = (tyyppi, cx, cy, suunta) => ({ tyyppi, x: 6 * cx + 3, y: 6 * cy + 23, suunta });
  (g.A1259Kartta = g.A1259Kartta || {}).pellot = {
    nro: 5,
    laatikot: [[...K(3, 15), ...K(25, 30)], [...K(13, 14), ...K(25, 15)]],
    tie: [
      R(25, 20, { a: 1 }),
      R(22, 20, { a: 1 }),
      R(22, 15, { l: 5, r: 5 }),
      R(20, 15, { l: 5, r: 6 }),
      R(20, 22, { l: 5, r: 6 }),
      R(6, 22, { l: 8, r: 16 }),
    ],
    loppu: R(6, 15, { l: 6 }),
    asfaltti: [],
    maasto: [],
    esineet: [],
    hajonta: [
      { lib: 'horse_hay', tila: 0, osuus: 0.03, korkeus: 30 },
      { lib: 'xmas_c15_alpinetree', tila: 1, osuus: 0.006, korkeus: 210 },
    ],
    reuna: { lib: 'xmas_c15_alpinetree', tila: 1, osuus: 0.3 },
    merkit: [
      M('hyppy', 11, 22, 6),
    ],
  };
})(globalThis);
