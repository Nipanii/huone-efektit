// Huone 1259 ajopeli, kartan alue "kalliot": kalliomutkat soralla. Pelkkää dataa; muoto on kuvattu tiedostossa 1259-kartta/LUE.md.
(g => {
  // tien ruudukko: 6 x 6 ruudun solut. R = solun keskikohta tielle, K = solun vasen yläkulma, M = merkki tien solussa
  const R = (cx, cy, o) => ({ x: 6 * cx + 3.5, y: 6 * cy + 23.5, ...o }), K = (cx, cy) => [6 * cx + 1, 6 * cy + 21], M = (tyyppi, cx, cy, suunta) => ({ tyyppi, x: 6 * cx + 3, y: 6 * cy + 23, suunta });
  (g.A1259Kartta = g.A1259Kartta || {}).kalliot = {
    nro: 6,
    laatikot: [[...K(-20, 6), ...K(3, 30)], [...K(3, 2), ...K(13, 15)], [...K(-7, 2), ...K(3, 6)]],
    tie: [
      R(6, 15, { l: 6 }),
      R(6, 12, { l: 6, r: 4 }),
      R(0, 12, { l: 5, r: 8 }),
      R(0, 18, { l: 5, r: 8 }),
      R(-10, 18, { l: 6, r: 14 }),
      R(-10, 8, { l: 5, r: 4 }),
      R(-4, 8, { l: 6, r: 12 }),
      R(-4, 3, { l: 6, r: 8 }),
    ],
    loppu: R(-7, 3, { l: 7 }),
    asfaltti: [],
    maasto: [],
    esineet: [],
    hajonta: [
      { lib: 'lm_bigrock', tila: 1, osuus: 0.05, korkeus: 66 },
      { lib: 'xmas_c15_alpinetree', tila: 1, osuus: 0.025, korkeus: 210 },
    ],
    reuna: { lib: 'lm_bigrock', tila: 1, osuus: 0.18 },
    merkit: [
      M('vauhti', -10, 12, 0),
    ],
  };
})(globalThis);
