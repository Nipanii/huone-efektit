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
    esineet: [
      { lib: 'dino_c15_tree2', x: 92, y: 39, suunta: 0, koko: [1, 1] },
      { lib: 'dino_c15_tree7', x: 89, y: 39, suunta: 0, koko: [1, 1] },
      { lib: 'dino_c15_tree2', x: 93, y: 41, suunta: 6, koko: [1, 1] },
      { lib: 'dino_c15_tree7', x: 95, y: 19, suunta: 6, koko: [1, 1] },
      { lib: 'tent_orange', x: 91, y: 50, suunta: 0, koko: [2, 3] },
      { lib: 'tent_blue', x: 91, y: 57, suunta: 2, koko: [3, 2] },
      { lib: 'xmas11_firewood', x: 95, y: 54, suunta: 0, koko: [1, 1] },
      { lib: 'rainyday_c20_stackoflogs', x: 94, y: 63, suunta: 0, koko: [1, 2] },
      { lib: 'habbox_buches_wean', x: 92, y: 66, suunta: 2, koko: [1, 2] },
      { lib: 'country_log', x: 95, y: 58, suunta: 0, koko: [2, 1] },
      { lib: 'dino_c15_tree2', x: 93, y: 75, suunta: 0, koko: [1, 1] },
      { lib: 'pino_h17_exterior', x: 115, y: 65, suunta: 0, koko: [2, 2] },
      { lib: 'pino_h17_exterior', x: 58, y: 13, suunta: 0, koko: [2, 2] },
      { lib: 'pino_h17_exterior', x: 66, y: 12, suunta: 6, koko: [2, 2] },
      { lib: 'pino_h17_exterior', x: -12, y: 13, suunta: 0, koko: [2, 2] },
      { lib: 'pino_h17_exterior', x: -26, y: 14, suunta: 6, koko: [2, 2] },
    ],
    hajonta: [
      { lib: 'AC_city_sapin', tila: 0, suunta: 2, koko: [1, 1], osuus: 0.04, kuva: [-57, -207, 55, 10] },
      { lib: 'tree_1', tila: 0, suunta: 2, koko: [1, 1], osuus: 0.025, kuva: [-64, -122, 54, 11] },
      { lib: 'easter_c22_tree', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.02, kuva: [-25, -78, 26, 11] },
      { lib: 'dino_c15_tree2', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.006, kuva: [-88, -384, 103, 26] },
      { lib: 'pino_h17_exterior', tila: 0, suunta: 0, koko: [2, 2], osuus: 0.008, kuva: [-73, -267, 74, 45] },
      { lib: 'lm_bigrock', tila: 0, suunta: 0, koko: [2, 3], osuus: 0.004, kuva: [-73, -66, 39, 55] },
      { lib: 'kasja_g_rock7', tila: 0, suunta: 2, koko: [1, 1], osuus: 0.006, kuva: [-25, -29, 23, 11] },
    ],
    reuna: { lib: 'AC_city_sapin', tila: 0, osuus: 0.3 },
    merkit: [
      M('hyppy', 12, 0, 2),
    ],
  };
})(globalThis);
