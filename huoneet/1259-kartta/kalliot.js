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
    esineet: [
      { lib: 'lm_bigrock', x: -44, y: 80, suunta: 0, koko: [2, 3] },
      { lib: 'thai_c21_waterrock', x: -38, y: 79, suunta: 0, koko: [1, 1] },
      { lib: 'xmas_c15_mntn', x: -43, y: 120, suunta: 0, koko: [12, 1] },
      { lib: 'xmas_c15_mntn', x: -39, y: 119, suunta: 0, koko: [12, 1] },
      { lib: 'picnic_wfall', x: -24, y: 123, suunta: 0, koko: [2, 2] },
      { lib: 'lm_bigrock', x: -30, y: 124, suunta: 0, koko: [2, 3] },
      { lib: 'lm_bigrock', x: -46, y: 125, suunta: 2, koko: [3, 2] },
      { lib: 'tiki_waterfall', x: -50, y: 81, suunta: 0, koko: [3, 2] },
      { lib: 'tiki_waterfall', x: 11, y: 108, suunta: 2, koko: [2, 3] },
      { lib: 'lm_bigrock', x: 11, y: 117, suunta: 2, koko: [3, 2] },
      { lib: 'lm_bigrock', x: 10, y: 126, suunta: 0, koko: [2, 3] },
      { lib: 'easter_c22_rockerydark', x: 12, y: 103, suunta: 0, koko: [2, 2] },
    ],
    hajonta: [
      { lib: 'lm_bigrock', tila: 0, suunta: 2, koko: [3, 2], osuus: 0.04, kuva: [-39, -66, 73, 55] },
      { lib: 'easter_c22_rockerydark', tila: 0, suunta: 0, koko: [2, 2], osuus: 0.025, kuva: [-68, -63, 66, 51] },
      { lib: 'kasja_g_rock7', tila: 0, suunta: 2, koko: [1, 1], osuus: 0.07, kuva: [-25, -29, 23, 11] },
      { lib: 'AC_city_sapin', tila: 0, suunta: 2, koko: [1, 1], osuus: 0.015, kuva: [-57, -207, 55, 10] },
      { lib: 'easter_c22_tree', tila: 0, suunta: 2, koko: [1, 1], osuus: 0.015, kuva: [-26, -78, 25, 11] },
    ],
    reuna: { lib: 'lm_bigrock', tila: 1, osuus: 0.18 },
    merkit: [
      M('vauhti', -10, 12, 0),
    ],
  };
})(globalThis);
