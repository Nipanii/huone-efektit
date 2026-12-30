// Huone 1259 ajopeli, kartan alue "kuusimetsa": lähtösuora huoneen läpi, laaja kaari, nopea S-mutka ja tiukka jarrutus kuusimetsässä. Pelkkää dataa; muoto on kuvattu tiedostossa 1259-kartta/LUE.md.
(g => {
  // tien ruudukko: 6 x 6 ruudun solut. R = solun keskikohta tielle, K = solun vasen yläkulma, M = merkki tien solussa
  const R = (cx, cy, o) => ({ x: 6 * cx + 3.5, y: 6 * cy + 23.5, ...o }), K = (cx, cy) => [6 * cx + 1, 6 * cy + 21], M = (tyyppi, cx, cy, suunta) => ({ tyyppi, x: 6 * cx + 3, y: 6 * cy + 23, suunta });
  (g.A1259Kartta = g.A1259Kartta || {}).kuusimetsa = {
    nro: 1,
    laatikot: [[...K(-7, -20), ...K(19.5, 2)], [...K(13, 2), ...K(19.5, 14)]],
    tie: [
      R(-4, 0, {}),
      R(16, 0, { r: 16 }),
      R(16, 3, { l: 6, r: 10 }),
      R(17.6, 4.5, { l: 6, r: 10 }),
      R(16, 6, { l: 6, r: 10 }),
      R(16, 8, { l: 5, r: 5 }),
    ],
    loppu: R(19.5, 8, { l: 6 }),
    asfaltti: [[-7, 0, 15, 0]],
    maasto: [],
    esineet: [],
    hajonta: [
      { lib: 'xmas_c15_alpinetree', tila: 1, osuus: 0.07, korkeus: 210 },
      { lib: 'lm_bigrock', tila: 1, osuus: 0.004, korkeus: 66 },
    ],
    reuna: { lib: 'xmas_c15_alpinetree', tila: 1, osuus: 0.3 },
    merkit: [
      M('hyppy', 12, 0, 2),
    ],
  };
})(globalThis);
