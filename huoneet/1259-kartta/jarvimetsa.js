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
    esineet: [
      { lib: 'santorini_c17_lighthouse', x: -70, y: 8, suunta: 6, koko: [2, 2] },
      { lib: 'summer_c22_rowboat', x: -80, y: 16, suunta: 0, koko: [1, 3] },
      { lib: 'summer_c22_rowboat', x: -64, y: -8, suunta: 2, koko: [3, 1] },
      { lib: 'js_r16_boat', x: -82, y: -6, suunta: 6, koko: [3, 2] },
      { lib: 'seaside_c26_trawler', x: -72, y: 24, suunta: 0, koko: [2, 4] },
      { lib: 'crossing_maison1', x: -53, y: 0, suunta: 4, koko: [1, 1] },
      { lib: 'yang_d32_Medieval_house', x: -53, y: 10, suunta: 4, koko: [1, 1] },
      { lib: 'tent_orange', x: -54, y: 18, suunta: 0, koko: [2, 3] },
      { lib: 'xmas11_firewood', x: -51, y: 5, suunta: 0, koko: [1, 1] },
      { lib: 'dino_c15_tree2', x: -52, y: -9, suunta: 0, koko: [1, 1] },
    ],
    hajonta: [
      { lib: 'easter_c20_foresttree', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.02, kuva: [-51, -405, 50, 9] },
      { lib: 'AC_city_sapin', tila: 0, suunta: 4, koko: [1, 1], osuus: 0.025, kuva: [-55, -207, 57, 10] },
      { lib: 'easter_c22_tree', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.02, kuva: [-25, -78, 26, 11] },
      { lib: 'kasja_g_rock7', tila: 0, suunta: 4, koko: [1, 1], osuus: 0.025, kuva: [-23, -29, 25, 11] },
    ],
    reuna: { lib: 'AC_city_sapin', tila: 0, osuus: 0.3 },
    merkit: [
      M('hyppy', -10, 3, 6),
      M('hyppy', -12, -8, 2),
    ],
  };
})(globalThis);
