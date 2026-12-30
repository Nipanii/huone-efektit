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
    esineet: [
      { lib: 'env_tree4', x: 200, y: 30, suunta: 0, koko: [2, 2] },
      { lib: 'easter_c24_cottage3', x: 164, y: 58, suunta: 2, koko: [6, 6] },
      { lib: 'easter_c17_windmill', x: 171, y: 70, suunta: 2, koko: [1, 1] },
      { lib: 'fantasy_c22_marketstall', x: 172, y: 77, suunta: 2, koko: [2, 1] },
      { lib: 'fantasy_c22_marketstall', x: 172, y: 80, suunta: 2, koko: [2, 1] },
      { lib: 'easter_c22_kioskshop', x: 171, y: 83, suunta: 0, koko: [2, 2] },
      { lib: 'yang_d32_Medieval_house', x: 165, y: 76, suunta: 2, koko: [1, 1] },
      { lib: 'crossing_maison1', x: 171, y: 54, suunta: 2, koko: [1, 1] },
      { lib: 'crossing_maison2', x: 171, y: 66, suunta: 2, koko: [1, 1] },
      { lib: 'env_tree4', x: 170, y: 49, suunta: 0, koko: [2, 2] },
      { lib: 'crossing_maison2', x: 185, y: 57, suunta: 4, koko: [1, 1] },
      { lib: 'crossing_maison1', x: 185, y: 64, suunta: 4, koko: [1, 1] },
      { lib: 'xmas_c15_buildmid2', x: 188, y: 71, suunta: 0, koko: [1, 3] },
      { lib: 'wildwest_store', x: 193, y: 78, suunta: 0, koko: [1, 3] },
      { lib: 'garden_flowerbed', x: 183, y: 54, suunta: 0, koko: [2, 1] },
      { lib: 'garden_flowerbed', x: 183, y: 61, suunta: 0, koko: [2, 1] },
      { lib: 'garden_flowerbed', x: 183, y: 68, suunta: 0, koko: [2, 1] },
      { lib: 'easter_c17_fence', x: 183, y: 72, suunta: 2, koko: [1, 2] },
      { lib: 'easter_c17_fence', x: 183, y: 75, suunta: 2, koko: [1, 2] },
      { lib: 'easter_c17_fence', x: 183, y: 78, suunta: 2, koko: [1, 2] },
      { lib: 'easter_c17_fence', x: 183, y: 81, suunta: 2, koko: [1, 2] },
      { lib: 'easter_c17_fence', x: 183, y: 84, suunta: 2, koko: [1, 2] },
      { lib: 'yang_d32_Medieval_house', x: 198, y: 62, suunta: 4, koko: [1, 1] },
      { lib: 'easter_c17_windmill', x: 199, y: 75, suunta: 2, koko: [1, 1] },
    ],
    hajonta: [
      { lib: 'garden_flowerbed', tila: 0, suunta: 0, koko: [2, 1], osuus: 0.012, kuva: [-35, -45, 67, 33] },
      { lib: 'env_tree4', tila: 0, suunta: 0, koko: [2, 2], osuus: 0.006, kuva: [-74, -125, 69, 42] },
      { lib: 'easter_c22_tree', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.02, kuva: [-25, -78, 26, 11] },
      { lib: 'autumn_c20_tree2', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.006, kuva: [-50, -154, 47, 12] },
      { lib: 'xmas11_firewood', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.006, kuva: [-27, -44, 28, 15] },
    ],
    reuna: { lib: 'AC_city_sapin', tila: 0, osuus: 0.3 },
    merkit: [],
  };
})(globalThis);
