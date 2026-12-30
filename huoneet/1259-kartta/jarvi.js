// Huone 1259 ajopeli, kartan alue "jarvi": järven ranta: laajat kaaret veden ympäri. Pelkkää dataa; muoto on kuvattu tiedostossa 1259-kartta/LUE.md.
(g => {
  // tien ruudukko: 6 x 6 ruudun solut. R = solun keskikohta tielle, K = solun vasen yläkulma, M = merkki tien solussa
  const R = (cx, cy, o) => ({ x: 6 * cx + 3.5, y: 6 * cy + 23.5, ...o }), K = (cx, cy) => [6 * cx + 1, 6 * cy + 21], M = (tyyppi, cx, cy, suunta) => ({ tyyppi, x: 6 * cx + 3, y: 6 * cy + 23, suunta });
  (g.A1259Kartta = g.A1259Kartta || {}).jarvi = {
    nro: 2,
    laatikot: [[...K(19.5, -20), ...K(46, 1)], [...K(19.5, 1), ...K(25, 14)]],
    tie: [
      R(19.5, 8, { l: 6 }),
      R(23, 8, { l: 6, r: 14 }),
      R(23, -6, { l: 7, r: 18 }),
      R(34, -6, { l: 7, r: 18 }),
    ],
    loppu: R(34, 1, { l: 6 }),
    asfaltti: [],
    maasto: [
      { maa: 'vesi', kulmat: [K(24.5, -4.5), K(32.5, -4.5), K(32.5, 1), K(24.5, 1)] },
    ],
    esineet: [
      { lib: 'pino_h17_exterior', x: 118, y: 58, suunta: 6, koko: [2, 2] },
      { lib: 'santorini_c17_lighthouse', x: 163, y: 6, suunta: 0, koko: [2, 2] },
      { lib: 'seaside_c26_trawler', x: 150, y: 16, suunta: 2, koko: [4, 2] },
      { lib: 'js_r16_boat', x: 172, y: 14, suunta: 4, koko: [2, 3] },
      { lib: 'summer_c22_rowboat', x: 150, y: 4, suunta: 2, koko: [3, 1] },
      { lib: 'summer_c22_rowboat', x: 190, y: 26, suunta: 6, koko: [3, 1] },
      { lib: 'js_r16_boat', x: 188, y: 2, suunta: 2, koko: [3, 2] },
      { lib: 'easter_c22_rockerydark', x: 167, y: 12, suunta: 0, koko: [2, 2] },
      { lib: 'tent_blue', x: 200, y: 6, suunta: 0, koko: [2, 3] },
      { lib: 'es_bench', x: 201, y: 14, suunta: 4, koko: [2, 1] },
      { lib: 'es_bench', x: 201, y: 22, suunta: 4, koko: [2, 1] },
    ],
    hajonta: [
      { lib: 'easter_c20_foresttree', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.02, kuva: [-51, -405, 50, 9] },
      { lib: 'AC_city_sapin', tila: 0, suunta: 4, koko: [1, 1], osuus: 0.025, kuva: [-55, -207, 57, 10] },
      { lib: 'easter_c22_tree', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.02, kuva: [-25, -78, 26, 11] },
      { lib: 'kasja_g_rock7', tila: 0, suunta: 4, koko: [1, 1], osuus: 0.025, kuva: [-23, -29, 25, 11] },
    ],
    reuna: { lib: 'AC_city_sapin', tila: 0, osuus: 0.3 },
    merkit: [
      M('vauhti', 23, 0, 0),
    ],
  };
})(globalThis);
