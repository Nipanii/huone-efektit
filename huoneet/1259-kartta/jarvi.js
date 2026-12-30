// Huone 1259 ajopeli, kartan alue "jarvi": järvi, kannas ja rannat. Tie mutkittelee Eteläjärven, Pohjoisjärven ja Itälahden välistä. Pelkkää dataa; muoto on kuvattu tiedostossa 1259-kartta/LUE.md.
(g => {
  // tien ruudukko: 6 x 6 ruudun solut. R = solun keskikohta tielle, K = solun vasen yläkulma, M = merkki tien solussa
  const R = (cx, cy, o) => ({ x: 6 * cx + 3.5, y: 6 * cy + 23.5, ...o }), K = (cx, cy) => [6 * cx + 1, 6 * cy + 21], M = (tyyppi, cx, cy, suunta) => ({ tyyppi, x: 6 * cx + 3, y: 6 * cy + 23, suunta });
  (g.A1259Kartta = g.A1259Kartta || {}).jarvi = {
    nro: 2,
    laatikot: [[...K(19.5, -20), ...K(46, 1)], [...K(19.5, 1), ...K(25, 14)]],
    tie: [
      R(19.5, 8, { l: 6 }),
      R(22.5, 8, { l: 6, r: 9 }),
      R(22.5, -6, { l: 6, r: 14 }),
      R(26.5, -10, { l: 6, r: 14 }),
      R(31.5, -10, { l: 6, r: 14 }),
      R(36.5, -6, { l: 6, r: 12 }),
      R(34, -2, { l: 6, r: 10 }),
    ],
    loppu: R(34, 1, { l: 6 }),
    asfaltti: [],
    pohja: 'niitty',
    vaihtelu: 0.85,
    // järjestys tärkeä: myöhäisempi maasto peittää aiemman. Ranta ensin, sitten vesi päälle.
    maasto: [
      // nurmilaikut ja niittyaukot rantametsän väliin
      { maa: 'nurmi', kulmat: [[118, 40], [134, 42], [135, 62], [118, 64]] },
      { maa: 'nurmi', kulmat: [[154, -42], [198, -42], [202, -30], [150, -30]] },
      { maa: 'metsa', kulmat: [[118, -32], [131, -30], [131, 20], [118, 22]] },
      { maa: 'metsa', kulmat: [[228, -48], [268, -48], [272, 18], [234, 18]] },
      // Eteläjärven hiekkaranta
      { maa: 'ranta', kulmat: [[149, -10], [163, -27], [176, -28], [192, -26], [206, -15], [204, 1], [197, 19], [178, 21], [156, 19], [149, 13]] },
      // Pohjoisjärven hiekkaranta
      { maa: 'ranta', kulmat: [[132, -50], [145, -75], [182, -85], [223, -79], [242, -56], [226, -44], [196, -45], [158, -45]] },
      // Itälahden hiekkaranta
      { maa: 'ranta', kulmat: [[233, -22], [242, -33], [260, -34], [270, -20], [271, 4], [262, 19], [244, 21], [233, 12]] },
      // Eteläjärvi (yli 4 ruudun päässä tiestä)
      { maa: 'vesi', kulmat: [[152, -7], [165, -22], [177, -23], [190, -21], [201, -13], [200, -1], [194, 15], [178, 17], [158, 15], [152, 10]] },
      // Pohjoisjärvi (yli 4 ruudun päässä kannaksesta)
      { maa: 'vesi', kulmat: [[137, -51], [149, -71], [182, -81], [219, -75], [237, -56], [223, -47], [196, -48], [161, -48]] },
      // Itälahti (yli 4 ruudun päässä itäkaaresta)
      { maa: 'vesi', kulmat: [[237, -20], [244, -29], [258, -30], [266, -18], [267, 2], [259, 15], [245, 16], [237, 9]] },
      // kallioluoto majakalle keskellä Eteläjärveä
      { maa: 'kallio', kulmat: [[172, -6], [177, -7], [179, -2], [174, -1]] },
    ],
    esineet: [
      // 1. sisääntulokaari & länsipuolen lepopaikka (pieni x+y, ei peitä tietä)
      { lib: 'crossing_maison2', x: 126, y: 58, suunta: 2, koko: [1, 1] },
      { lib: 'xmas11_firewood', x: 129, y: 60, suunta: 0, koko: [1, 1] },
      { lib: 'campfire', x: 128, y: 63, suunta: 0, koko: [1, 1] },
      { lib: 'es_bench', x: 131, y: 62, suunta: 2, koko: [1, 2] },
      { lib: 'easter_c19_meadow', x: 123, y: 62, suunta: 0, koko: [2, 2], este: false },
      { lib: 'hween_c19_birchtree', x: 122, y: 52, suunta: 0, koko: [1, 1] },
      { lib: 'dino_c15_tree2', x: 125, y: 44, suunta: 0, koko: [1, 1] },

      // 2. länsirannan suora & uimaranta Eteläjärven länsilaidalla
      { lib: 'xmas14_beachhut', x: 147, y: 2, suunta: 2, koko: [2, 2] },
      { lib: 'xmas14_tele', x: 148, y: 7, suunta: 2, koko: [1, 1] },
      { lib: 'summer_chair', x: 150, y: 1, suunta: 2, koko: [1, 1] },
      { lib: 'summer_chair', x: 150, y: 4, suunta: 2, koko: [1, 1] },
      { lib: 'summer_c17_promenadelamp', x: 147, y: -2, suunta: 0, koko: [1, 1] },
      { lib: 'bw_boat_g', x: 153, y: 2, suunta: 2, koko: [2, 2] },
      { lib: 'easter_c20_kayak', x: 153, y: 9, suunta: 0, koko: [1, 1] },
      { lib: 'garden_mursu4', x: 152, y: 13, suunta: 0, koko: [1, 1] },
      { lib: 'garden_mursu4', x: 152, y: -5, suunta: 2, koko: [1, 1] },
      // uimarannan laituri eteläpäässä (avoin vesi itään)
      { lib: 'val15_stage1', x: 151, y: 11, suunta: 0, koko: [2, 1], este: false },
      { lib: 'qt_sum11_platfrm', x: 153, y: 10, suunta: 0, koko: [2, 2], este: false },
      { lib: 'santorini_c17_pierend', x: 155, y: 10, suunta: 0, koko: [2, 1], este: false },
      // metsämaisemaa länsipuolella (pieni x+y)
      { lib: 'hween_c19_birchtree', x: 127, y: 18, suunta: 2, koko: [1, 1] },
      { lib: 'hween_c19_birchtree', x: 126, y: -4, suunta: 0, koko: [1, 1] },
      { lib: 'dino_c15_tree7', x: 124, y: 6, suunta: 6, koko: [1, 1] },
      { lib: 'easter_c19_meadow', x: 129, y: 24, suunta: 0, koko: [2, 2], este: false },

      // 3. kannas: mökki ja sauna Saunaniemessä (Eteläjärven pohjoisrantaa)
      { lib: 'xmas_r22_sauna', x: 170, y: -27, suunta: 2, koko: [2, 2] },
      { lib: 'vikings_house', x: 176, y: -28, suunta: 2, koko: [2, 2] },
      { lib: 'env_telep', x: 182, y: -27, suunta: 2, koko: [1, 1] },
      { lib: 'xmas11_firewood', x: 173, y: -26, suunta: 0, koko: [1, 1] },
      { lib: 'rainyday_c20_stackoflogs', x: 179, y: -26, suunta: 0, koko: [1, 2] },
      { lib: 'campfire', x: 174, y: -23, suunta: 0, koko: [1, 1] },
      { lib: 'country_log', x: 176, y: -23, suunta: 0, koko: [2, 1] },
      // saunan laituri etelään Eteläjärveen (avointa vettä edessä)
      { lib: 'val15_stage1', x: 174, y: -21, suunta: 2, koko: [1, 2], este: false },
      { lib: 'qt_sum11_platfrm', x: 173, y: -19, suunta: 0, koko: [2, 2], este: false },
      { lib: 'thai_c21_boat1', x: 176, y: -18, suunta: 2, koko: [1, 1] },
      { lib: 'garden_mursu4', x: 168, y: -21, suunta: 0, koko: [1, 1] },

      // 4. Pohjoisjärven kalastuslaituri kannakselta pohjoiseen (vapaa vesi laiturin edessä)
      { lib: 'summer_c17_promenadelamp', x: 175, y: -46, suunta: 0, koko: [1, 1] },
      { lib: 'es_bench', x: 172, y: -46, suunta: 0, koko: [2, 1] },
      { lib: 'val15_stage1', x: 176, y: -48, suunta: 2, koko: [1, 2], este: false },
      { lib: 'val15_stage1', x: 176, y: -50, suunta: 2, koko: [1, 2], este: false },
      { lib: 'qt_sum11_platfrm', x: 176, y: -52, suunta: 0, koko: [2, 2], este: false },
      { lib: 'summer_c22_rowboat', x: 180, y: -52, suunta: 2, koko: [3, 1] },
      { lib: 'garden_mursu4', x: 170, y: -48, suunta: 0, koko: [1, 1] },
      { lib: 'garden_mursu4', x: 183, y: -48, suunta: 2, koko: [1, 1] },
      // veneitä Pohjoisjärven avovedessä
      { lib: 'summer_r17_fishingboat', x: 160, y: -64, suunta: 2, koko: [4, 2] },
      { lib: 'js_r16_boat', x: 196, y: -66, suunta: 6, koko: [3, 2] },
      { lib: 'bw_boat', x: 212, y: -58, suunta: 4, koko: [2, 2] },
      { lib: 'cstm_j21_lilypad', x: 155, y: -54, suunta: 2, koko: [1, 1], este: false },
      { lib: 'cstm_j21_lilypad', x: 216, y: -50, suunta: 4, koko: [1, 1], este: false },

      // 5. Eteläjärven majakkaluoto ja veneet
      { lib: 'santorini_c17_lighthouse', x: 174, y: -5, suunta: 0, koko: [2, 2] },
      { lib: 'easter_c22_rockerydark', x: 172, y: -4, suunta: 0, koko: [2, 2] },
      { lib: 'lm_bigrock', x: 176, y: -4, suunta: 0, koko: [2, 3] },
      { lib: 'seaside_c26_trawler', x: 161, y: 2, suunta: 2, koko: [4, 2] },
      { lib: 'js_r16_boat', x: 186, y: -11, suunta: 4, koko: [2, 3] },
      { lib: 'summer_c22_rowboat', x: 185, y: 8, suunta: 6, koko: [3, 1] },
      { lib: 'summer_c22_rowboat', x: 159, y: -12, suunta: 2, koko: [3, 1] },
      { lib: 'cstm_j21_lilypad', x: 164, y: -16, suunta: 2, koko: [1, 1], este: false },
      { lib: 'cstm_j21_lilypad', x: 194, y: 2, suunta: 4, koko: [1, 1], este: false },

      // 6. Itälahden ranta, leiri ja laituri itäkaaren takana
      { lib: 'tent_blue', x: 233, y: -10, suunta: 0, koko: [2, 3] },
      { lib: 'tent_orange', x: 233, y: -17, suunta: 0, koko: [2, 3] },
      { lib: 'campfire', x: 234, y: -13, suunta: 0, koko: [1, 1] },
      { lib: 'es_bench', x: 234, y: -5, suunta: 2, koko: [1, 2] },
      { lib: 'val15_stage1', x: 236, y: -4, suunta: 0, koko: [2, 1], este: false },
      { lib: 'qt_sum11_platfrm', x: 238, y: -5, suunta: 0, koko: [2, 2], este: false },
      { lib: 'easter_c20_kayak', x: 241, y: -9, suunta: 2, koko: [1, 1] },
      { lib: 'summer_c22_rowboat', x: 246, y: 4, suunta: 6, koko: [3, 1] },
      { lib: 'garden_mursu4', x: 238, y: 12, suunta: 0, koko: [1, 1] },
      { lib: 'garden_mursu4', x: 238, y: -22, suunta: 2, koko: [1, 1] },

      // 7. Etelälaituri & loppusuoran näkymä (kylän lähellä, avoin vesi länteen)
      { lib: 'crossing_maison1', x: 198, y: 17, suunta: 4, koko: [1, 1] },
      { lib: 'es_bench', x: 198, y: 10, suunta: 2, koko: [1, 2] },
      { lib: 'summer_c17_promenadelamp', x: 196, y: 14, suunta: 2, koko: [1, 1] },
      { lib: 'val15_stage1', x: 194, y: 11, suunta: 0, koko: [2, 1], este: false },
      { lib: 'qt_sum11_platfrm', x: 192, y: 10, suunta: 0, koko: [2, 2], este: false },
      { lib: 'santorini_c17_pierend', x: 190, y: 10, suunta: 0, koko: [2, 1], este: false },
    ],
    hajonta: [
      // korkeat havupuut ja männyt kauemmas tiestä
      { lib: 'dino_c15_tree2', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.008, vali: 8, kuva: [-88, -384, 103, 26] },
      { lib: 'dino_c15_tree7', tila: 0, suunta: 6, koko: [1, 1], osuus: 0.006, vali: 8, kuva: [-103, -384, 88, 26] },
      { lib: 'dino_c15_tree6', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.005, vali: 8, kuva: [-88, -384, 103, 26] },
      { lib: 'easter_c20_foresttree', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.008, vali: 7, kuva: [-51, -405, 50, 9] },
      { lib: 'AC_city_sapin', tila: 0, suunta: 4, koko: [1, 1], osuus: 0.012, vali: 6, kuva: [-55, -207, 57, 10] },
      // koivut ja lehtipuut
      { lib: 'hween_c19_birchtree', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.010, vali: 7, kuva: [-64, -332, 78, 23] },
      { lib: 'tree_1', tila: 0, suunta: 2, koko: [1, 1], osuus: 0.010, vali: 5, kuva: [-64, -122, 54, 11] },
      { lib: 'env_tree1', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.006, vali: 5, kuva: [-47, -150, 52, 13] },
      { lib: 'anc_comfy_tree', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.005, vali: 6, kuva: [-71, -242, 60, 11] },
      // matalat pensaat, niittykukat, kivet ja kannot tien lähellekin
      { lib: 'easter_c22_tree', tila: 1, suunta: 0, koko: [1, 1], osuus: 0.010, vali: 4, kuva: [-35, -149, 36, 11] },
      { lib: 'easter_c19_meadow', tila: 0, suunta: 0, koko: [2, 2], osuus: 0.010, vali: 3, kuva: [-61, -21, 62, 46] },
      { lib: 'easter_c17_floweringbush', tila: 1, suunta: 0, koko: [1, 1], osuus: 0.009, vali: 3, kuva: [-28, -29, 28, 12] },
      { lib: 'habbox_zeref_flowers1', tila: 0, suunta: 2, koko: [1, 1], osuus: 0.009, vali: 3, kuva: [-13, -16, 14, 10] },
      { lib: 'garden_jungle', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.008, vali: 3, kuva: [-27, -38, 28, 15] },
      { lib: 'lm_bigrock', tila: 0, suunta: 0, koko: [2, 3], osuus: 0.004, vali: 4, kuva: [-73, -66, 39, 55] },
      { lib: 'kasja_g_rock7', tila: 0, suunta: 4, koko: [1, 1], osuus: 0.008, vali: 3, kuva: [-23, -29, 25, 11] },
      { lib: 'xmas_c20_smallstump', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.005, vali: 3, kuva: [-28, -17, 29, 19] },
    ],
    reuna: [
      { lib: 'AC_city_sapin', tila: 0, osuus: 0.14 },
      { lib: 'tree_1', tila: 0, osuus: 0.10 },
      { lib: 'env_tree1', tila: 0, osuus: 0.06 },
      { lib: 'hween_c19_birchtree', tila: 0, osuus: 0.05 },
      { lib: 'dino_c15_tree2', tila: 0, osuus: 0.03 },
    ],
    merkit: [
      M('vauhti', 22.5, 3.5, 0),
      M('hyppy', 22.5, 2.5, 0),
      M('vauhti', 29, -10, 2),
    ],
  };
})(globalThis);
