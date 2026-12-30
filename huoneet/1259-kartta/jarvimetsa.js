// Huone 1259 ajopeli, kartan alue "jarvimetsa": järvimetsä ja viimeinen kaarre takaisin huoneen suoralle. Pelkkää dataa; muoto on kuvattu tiedostossa 1259-kartta/LUE.md.
(g => {
  // tien ruudukko: 6 x 6 ruudun solut. R = solun keskikohta tielle, K = solun vasen yläkulma, M = merkki tien solussa
  const R = (cx, cy, o) => ({ x: 6 * cx + 3.5, y: 6 * cy + 23.5, ...o }), K = (cx, cy) => [6 * cx + 1, 6 * cy + 21], M = (tyyppi, cx, cy, suunta) => ({ tyyppi, x: 6 * cx + 3, y: 6 * cy + 23, suunta });
  (g.A1259Kartta = g.A1259Kartta || {}).jarvimetsa = {
    nro: 7,
    laatikot: [[...K(-28, -20), ...K(-7, 6)]],
    tie: [
      R(-7, 3, { l: 7 }),
      R(-16, 3, { l: 7, r: 18 }),
      R(-16, -8, { l: 7, r: 18 }),
      R(-8, -8, { l: 6, r: 12 }),
      R(-8, 0, { l: 6, r: 12 }),
    ],
    loppu: R(-4, 0, {}),
    asfaltti: [],
    maasto: [
      { maa: 'vesi', kulmat: [K(-14.8, -6.5), K(-9.5, -6.5), K(-9.5, 1.5), K(-14.8, 1.5)] },
    ],
    esineet: [],
    hajonta: [
      { lib: 'xmas_c15_alpinetree', tila: 1, osuus: 0.05, korkeus: 210 },
    ],
    reuna: { lib: 'xmas_c15_alpinetree', tila: 1, osuus: 0.3 },
    merkit: [
      M('hyppy', -10, 3, 6),
      M('hyppy', -12, -8, 2),
    ],
  };
})(globalThis);
