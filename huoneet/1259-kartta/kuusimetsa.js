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
    pohja: 'metsa',
    vaihtelu: 0.85,
    // sammalikot ja leirin hiekkapiha
    maasto: [
      { maa: 'sammal', kulmat: [[52, 8], [60, 5], [67, 9], [65, 15], [56, 16]] },
      { maa: 'sammal', kulmat: [[104, 58], [112, 55], [118, 61], [116, 70], [107, 69]] },
      { maa: 'sammal', kulmat: [[-30, 8], [-20, 6], [-16, 12], [-22, 17], [-31, 15]] },
      { maa: 'hiekka', kulmat: [[88, 48], [96, 47], [98, 55], [96, 66], [90, 68], [87, 58]] },
      { maa: 'niitty', kulmat: [[79, 34], [84, 31], [90, 35], [88, 44], [79, 46]] },
    ],
    esineet: [
      // lähtösuoran reunat: tapahtumaa noin joka näytöllisellä
      { lib: 'dino_c15_tree7', x: 60, y: 8, suunta: 0, koko: [1, 1] },
      { lib: 'autumn_c20_tree6', x: 56, y: 12, suunta: 0, koko: [1, 1] },
      { lib: 'xmas_c20_smallstump', x: 62, y: 14, suunta: 0, koko: [1, 1] },
      { lib: 'habbox_stark_sakura_tronc2', x: 70, y: 29, suunta: 2, koko: [1, 1] },
      { lib: 'autumn_c20_tree6', x: 84, y: 36, suunta: 2, koko: [1, 1] },
      { lib: 'env_tree4', x: 79, y: 39, suunta: 0, koko: [2, 2] },
      { lib: 'pino_h17_exterior', x: -12, y: 12, suunta: 0, koko: [2, 2] },
      { lib: 'xmas_c20_smallstump', x: -22, y: 12, suunta: 2, koko: [1, 1] },
      { lib: 'autumn_c20_tree6', x: -26, y: 9, suunta: 0, koko: [1, 1] },
      // retkileiri kaaren sisäpuolella
      { lib: 'tent_orange', x: 91, y: 50, suunta: 0, koko: [2, 3] },
      { lib: 'tent_blue', x: 91, y: 57, suunta: 2, koko: [3, 2] },
      { lib: 'xmas11_firewood', x: 95, y: 54, suunta: 0, koko: [1, 1] },
      { lib: 'rainyday_c20_stackoflogs', x: 94, y: 63, suunta: 0, koko: [1, 2] },
      { lib: 'habbox_buches_wean', x: 92, y: 66, suunta: 2, koko: [1, 2] },
      { lib: 'country_log', x: 95, y: 58, suunta: 0, koko: [2, 1] },
      { lib: 'dino_c15_tree2', x: 87, y: 39, suunta: 0, koko: [1, 1] },
      { lib: 'dino_c15_tree2', x: 93, y: 75, suunta: 0, koko: [1, 1] },
      { lib: 'pino_h17_exterior', x: 115, y: 65, suunta: 0, koko: [2, 2] },
      { lib: 'env_tree1', x: 110, y: 62, suunta: 0, koko: [1, 1] },
    ],
    hajonta: [
      { lib: 'AC_city_sapin', tila: 0, suunta: 2, koko: [1, 1], osuus: 0.022, vali: 6, kuva: [-57, -207, 55, 10] },
      { lib: 'pino_h17_exterior', tila: 0, suunta: 0, koko: [2, 2], osuus: 0.006, vali: 7, kuva: [-73, -267, 74, 45] },
      { lib: 'dino_c15_tree2', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.006, vali: 8, kuva: [-88, -384, 103, 26] },
      { lib: 'dino_c15_tree7', tila: 0, suunta: 6, koko: [1, 1], osuus: 0.004, vali: 8, kuva: [-103, -384, 88, 26] },
      { lib: 'easter_c20_foresttree', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.007, vali: 6, kuva: [-51, -405, 50, 9] },
      { lib: 'autumn_c20_tree6', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.003, vali: 7, kuva: [-75, -365, 71, 19] },
      { lib: 'tree_1', tila: 0, suunta: 2, koko: [1, 1], osuus: 0.012, vali: 5, kuva: [-64, -122, 54, 11] },
      { lib: 'env_tree1', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.004, vali: 5, kuva: [-47, -150, 52, 13] },
      { lib: 'easter_c22_tree', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.014, vali: 4, kuva: [-25, -78, 26, 11] },
      { lib: 'lm_bigrock', tila: 0, suunta: 0, koko: [2, 3], osuus: 0.004, vali: 4, kuva: [-73, -66, 39, 55] },
      { lib: 'kasja_g_rock7', tila: 0, suunta: 2, koko: [1, 1], osuus: 0.008, vali: 3, kuva: [-25, -29, 23, 11] },
      { lib: 'xmas_c20_smallstump', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.006, vali: 3, kuva: [-28, -17, 29, 19] },
      { lib: 'easter_c17_floweringbush', tila: 1, suunta: 0, koko: [1, 1], osuus: 0.006, vali: 3, kuva: [-28, -29, 28, 12] },
    ],
    reuna: [{ lib: 'AC_city_sapin', tila: 0, osuus: 0.17 }, { lib: 'tree_1', tila: 0, osuus: 0.08 }, { lib: 'easter_c22_tree', tila: 0, osuus: 0.08 }, { lib: 'dino_c15_tree7', tila: 0, osuus: 0.02 }],
    merkit: [
      M('hyppy', 8.5, 0, 2),
    ],
  };
})(globalThis);
