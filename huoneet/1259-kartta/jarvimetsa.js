// Huone 1259 ajopeli, kartan alue "jarvimetsa": viimeinen osuus ennen maalia, valoisa koivikko ja syysvärinen järven takametsä lampineen. Pelkkää dataa; muoto on kuvattu tiedostossa 1259-kartta/LUE.md.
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
    pohja: 'metsa',
    vaihtelu: 0.85,
    // hiekkaranta, niityt, sammalikot ja kolme pientä lampea (vesi viimeisenä, ettei niitty leikkaa sitä; kaikki yli 4 ruudun päässä tiestä)
    maasto: [
      // hiekkaranta mökin ja laiturin ympärillä kahden lammen välissä
      { maa: 'hiekka', kulmat: [[-84, -4], [-72, -3], [-62, -2], [-56, 2], [-58, 8], [-70, 6], [-83, 6]] },
      // valoisia niittylaikkuja
      { maa: 'niitty', kulmat: [[-114, 14], [-102, 10], [-99, 26], [-108, 34], [-116, 24]] },
      { maa: 'niitty', kulmat: [[-86, 30], [-68, 29], [-55, 31], [-56, 36], [-84, 36]] },
      { maa: 'niitty', kulmat: [[-94, -52], [-72, -55], [-56, -48], [-60, -34], [-88, -33]] },
      { maa: 'niitty', kulmat: [[-122, -16], [-104, -18], [-102, -4], [-118, 0]] },
      // sammalikkoja koivikon ja syyspuiden lomassa
      { maa: 'sammal', kulmat: [[-62, 47], [-49, 46], [-46, 54], [-60, 55]] },
      { maa: 'sammal', kulmat: [[-115, 42], [-102, 40], [-98, 52], [-112, 54]] },
      { maa: 'sammal', kulmat: [[-56, -40], [-44, -42], [-43, -31], [-54, -30]] },
      { maa: 'sammal', kulmat: [[-144, -22], [-130, -24], [-128, -10], [-142, -8]] },
      // eteläinen mökkilampi kaaren sisällä
      { maa: 'vesi', kulmat: [[-81, 8], [-74, 4], [-64, 5], [-59, 10], [-58, 19], [-63, 27], [-75, 28], [-82, 21]] },
      // pohjoinen pikkulampi kaaren sisällä
      { maa: 'vesi', kulmat: [[-79, -13], [-68, -14], [-59, -11], [-58, -5], [-66, -2], [-77, -4], [-82, -8]] },
      // erämaalampi lännessä tien ulkopuolella (näkyy hyvin pohjoiseen ajettaessa)
      { maa: 'vesi', kulmat: [[-116, -24], [-108, -27], [-101, -22], [-101, -11], [-106, -5], [-114, -7], [-118, -15]] },
    ],
    esineet: [
      // 1. sisääntulo (-x suuntaan): halkopinoja, puita ja hirviä tien pohjoispuolella
      { lib: 'rainyday_c20_stackoflogs', tila: 0, suunta: 6, x: -50, y: 31, koko: [2, 1] },
      { lib: 'xmas11_firewood', tila: 0, suunta: 0, x: -53, y: 33, koko: [1, 1] },
      { lib: 'habbox_buches_wean', tila: 0, suunta: 4, x: -56, y: 32, koko: [2, 1] },
      { lib: 'autumn_c20_tree6', tila: 0, suunta: 0, x: -49, y: 30, koko: [1, 1] },
      { lib: 'bsstonino_furni1533', tila: 0, suunta: 4, x: -67, y: 31, koko: [2, 1] },
      { lib: 'easter_c18_fawn', tila: 0, suunta: 0, x: -70, y: 33, koko: [1, 1] },
      { lib: 'easter_c19_woodlandcritters', tila: 0, suunta: 0, x: -75, y: 30, koko: [2, 2] },
      { lib: 'hween_c19_birchtree', tila: 0, suunta: 2, x: -63, y: 30, koko: [1, 1] },
      { lib: 'crossing_panneau', tila: 0, suunta: 2, x: -61, y: 35, koko: [1, 1] },
      { lib: 'bump_signs', tila: 0, suunta: 2, x: -77, y: 36, koko: [1, 1] },
      // eteläpuolen matalat kohteet (eivät peitä autoa)
      { lib: 'xmas_c20_smallstump', tila: 0, suunta: 0, x: -58, y: 49, koko: [1, 1] },
      { lib: 'habbox_shone_lin_tronc_arbre', tila: 0, suunta: 2, x: -52, y: 48, koko: [1, 1] },
      { lib: 'country_log', tila: 0, suunta: 0, x: -66, y: 49, koko: [2, 1] },
      { lib: 'kasja_a_fox', tila: 0, suunta: 2, x: -72, y: 49, koko: [1, 1] },
      { lib: 'easter_c17_floweringbush', tila: 1, suunta: 0, x: -62, y: 47, koko: [1, 1] },
      { lib: 'easter_c17_blkberrybush', tila: 0, suunta: 0, x: -78, y: 50, koko: [1, 1] },

      // 2. länsisuora (-y suuntaan): tien länsipuolella niitty, eläimiä ja halkopinot
      { lib: 'hween_c19_birchtree', tila: 0, suunta: 0, x: -102, y: 24, koko: [1, 1] },
      { lib: 'statue_elk', tila: 0, suunta: 2, x: -105, y: 18, koko: [2, 2] },
      { lib: 'easter_c18_fawn', tila: 0, suunta: 2, x: -103, y: 15, koko: [1, 1] },
      { lib: 'hygge_r18_fox', tila: 0, suunta: 0, x: -106, y: 22, koko: [1, 1] },
      { lib: 'america_r17_raccoon', tila: 0, suunta: 0, x: -101, y: 12, koko: [1, 1] },
      { lib: 'autumn_c20_tree6', tila: 0, suunta: 2, x: -109, y: 12, koko: [1, 1] },
      { lib: 'suncity_c19_tree', tila: 1, suunta: 0, x: -108, y: 27, koko: [1, 1] },
      { lib: 'habbox_stark_sakura_tronc2', tila: 0, suunta: 2, x: -105, y: 4, koko: [1, 1] },
      { lib: 'country_log', tila: 0, suunta: 2, x: -102, y: 1, koko: [1, 2] },
      { lib: 'xmas11_firewood', tila: 0, suunta: 2, x: -104, y: 3, koko: [1, 1] },
      { lib: 'Yvess5_fleche_poteau2', tila: 0, suunta: 2, x: -100, y: 6, koko: [1, 1] },
      { lib: 'hblooza14_arrowsign', tila: 0, suunta: 0, x: -102, y: -3, koko: [1, 1] },

      // 3. mökkikylä kahden lammen välisellä kannaksella (näkyy sekä länsi- että itäsuoralta)
      { lib: 'vikings_house', tila: 0, suunta: 2, x: -75, y: -1, koko: [2, 2] },
      { lib: 'crossing_maison2', tila: 0, suunta: 4, x: -67, y: 0, koko: [1, 1] },
      { lib: 'env_telep', tila: 0, suunta: 2, x: -80, y: 0, koko: [1, 1] },
      { lib: 'fall_c23_campfire', tila: 0, suunta: 0, x: -71, y: 3, koko: [1, 1] },
      { lib: 'xmas11_firewood', tila: 0, suunta: 0, x: -69, y: 3, koko: [1, 1] },
      { lib: 'rainyday_c20_stackoflogs', tila: 0, suunta: 0, x: -78, y: 2, koko: [1, 2] },
      { lib: 'val15_hottub', tila: 0, suunta: 2, x: -63, y: 1, koko: [2, 2] },
      { lib: 'wintercabin_c19_fence', tila: 0, suunta: 0, x: -74, y: -2, koko: [2, 1] },
      { lib: 'qt_sum11_platfrm', tila: 0, suunta: 0, x: -69, y: 5, koko: [2, 2] },
      { lib: 'val15_stage1', tila: 0, suunta: 0, x: -65, y: 5, koko: [2, 1] },
      { lib: 'summer_c22_rowboat', tila: 0, suunta: 0, x: -71, y: 12, koko: [1, 3] },
      { lib: 'summer_c22_rowboat', tila: 0, suunta: 2, x: -71, y: -8, koko: [3, 1] },
      { lib: 'hween_c19_birchtree', tila: 0, suunta: 0, x: -83, y: -1, koko: [1, 1] },
      { lib: 'autumn_c20_tree6', tila: 0, suunta: 0, x: -59, y: 3, koko: [1, 1] },

      // 4. erämaalampi lännessä: ranta, laituri ja syyskoivuja
      { lib: 'qt_sum11_platfrm', tila: 0, suunta: 0, x: -103, y: -11, koko: [2, 2] },
      { lib: 'summer_c22_rowboat', tila: 0, suunta: 6, x: -110, y: -17, koko: [3, 1] },
      { lib: 'bsstonino_furni1533', tila: 0, suunta: 2, x: -100, y: -18, koko: [1, 2] },
      { lib: 'hween_c19_birchtree', tila: 0, suunta: 2, x: -102, y: -26, koko: [1, 1] },
      { lib: 'arbol2_h17_blas', tila: 0, suunta: 0, x: -111, y: -30, koko: [2, 2] },

      // 5. pohjoissuora (+x suuntaan): katsomopaikka ja merkit tien pohjoispuolella
      { lib: 'fball_audbench', tila: 0, suunta: 4, x: -84, y: -34, koko: [4, 1] },
      { lib: 'horse_fin_poster', tila: 0, suunta: 4, x: -79, y: -34, koko: [2, 1] },
      { lib: 'bump_tires', tila: 0, suunta: 0, x: -75, y: -33, koko: [1, 1] },
      { lib: 'ads_ontrackgp_wheelstacks', tila: 1, suunta: 0, x: -73, y: -33, koko: [1, 1] },
      { lib: 'army_c15_groupflag', tila: 0, suunta: 2, x: -67, y: -34, koko: [1, 1] },
      { lib: 'mexico_c24_festiveflags', tila: 0, suunta: 2, x: -64, y: -34, koko: [3, 1] },
      { lib: 'Yvess5_Street_Barriere_Fleche', tila: 0, suunta: 2, x: -58, y: -32, koko: [1, 1] },
      { lib: 'jungle_c16_tre2', tila: 0, suunta: 0, x: -88, y: -38, koko: [2, 2] },
      { lib: 'autumn_c20_tree6', tila: 0, suunta: 0, x: -60, y: -37, koko: [1, 1] },
      { lib: 'hween_c19_birchtree', tila: 0, suunta: 0, x: -70, y: -38, koko: [1, 1] },

      // 6. itäsuora (+y suuntaan): loppukiri ennen maalia — katsomo, maaliliput, rengaspinot ja opasteet tien länsipuolella
      { lib: 'horse_fin_poster2', tila: 0, suunta: 2, x: -53, y: -15, koko: [1, 2] },
      { lib: 'army_c15_groupflag', tila: 0, suunta: 4, x: -54, y: -12, koko: [1, 1] },
      { lib: 'fball_audbench', tila: 0, suunta: 2, x: -53, y: -7, koko: [1, 4] },
      { lib: 'ads_ontrackgp_wheelstacks', tila: 1, suunta: 2, x: -51, y: -2, koko: [1, 1] },
      { lib: 'bump_tires', tila: 0, suunta: 2, x: -51, y: 0, koko: [1, 1] },
      { lib: 'nyc_c23_roaditem2', tila: 1, suunta: 2, x: -51, y: 3, koko: [1, 1] },
      { lib: 'fball_audbench', tila: 0, suunta: 2, x: -53, y: 7, koko: [1, 4] },
      { lib: 'horse_fin_poster2', tila: 0, suunta: 2, x: -53, y: 12, koko: [1, 2] },
      { lib: 'horse_fin_poster', tila: 0, suunta: 2, x: -51, y: 14, koko: [1, 2] },
      { lib: 'lt_c26_flag', tila: 0, suunta: 0, x: -50, y: 16, koko: [1, 1] },
      { lib: 'mexico_c24_festiveflags', tila: 0, suunta: 0, x: -54, y: 17, koko: [1, 3] },
      { lib: 'Yvess5_Street_Panneau_Fleche', tila: 0, suunta: 2, x: -51, y: 20, koko: [1, 1] },
      { lib: 'hblooza14_arrowsign', tila: 0, suunta: 6, x: -54, y: 28, koko: [1, 1] },
    ],
    hajonta: [
      { lib: 'hween_c19_birchtree', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.018, vali: 7, kuva: [-64, -332, 78, 23] },
      { lib: 'autumn_c20_tree6', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.016, vali: 7, kuva: [-75, -365, 71, 19] },
      { lib: 'suncity_c19_tree', tila: 1, suunta: 0, koko: [1, 1], osuus: 0.012, vali: 6, kuva: [-77, -216, 78, 39] },
      { lib: 'arbol2_h17_blas', tila: 0, suunta: 0, koko: [2, 2], osuus: 0.005, vali: 9, kuva: [-138, -499, 134, 51] },
      { lib: 'jungle_c16_tre2', tila: 0, suunta: 0, koko: [2, 2], osuus: 0.004, vali: 9, kuva: [-138, -499, 132, 45] },
      { lib: 'lidotree1', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.004, vali: 9, kuva: [-215, -368, 180, 46] },
      { lib: 'env_tree1', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.012, vali: 5, kuva: [-47, -150, 52, 13] },
      { lib: 'env_tree4', tila: 0, suunta: 0, koko: [2, 2], osuus: 0.006, vali: 5, kuva: [-74, -125, 69, 42] },
      { lib: 'easter_c22_tree', tila: 1, suunta: 0, koko: [1, 1], osuus: 0.01, vali: 5, kuva: [-35, -149, 36, 11] },
      { lib: 'room_info15_tree1', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.008, vali: 4, kuva: [-26, -104, 26, 13] },
      { lib: 'xmas_c20_smallstump', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.008, vali: 3, kuva: [-28, -17, 29, 19] },
      { lib: 'habbox_shone_lin_tronc_arbre', tila: 0, suunta: 2, koko: [1, 1], osuus: 0.006, vali: 3, kuva: [-27, -32, 25, 14] },
      { lib: 'nature18_spar_tronc', tila: 0, suunta: 2, koko: [1, 1], osuus: 0.005, vali: 3, kuva: [-19, -24, 19, 10] },
      { lib: 'kasja_g_rock7', tila: 0, suunta: 2, koko: [1, 1], osuus: 0.008, vali: 3, kuva: [-25, -29, 23, 11] },
      { lib: 'easter_c17_floweringbush', tila: 1, suunta: 0, koko: [1, 1], osuus: 0.008, vali: 3, kuva: [-28, -29, 28, 12] },
      { lib: 'easter_c17_blkberrybush', tila: 0, suunta: 0, koko: [1, 1], osuus: 0.006, vali: 3, kuva: [-28, -29, 28, 12] },
    ],
    reuna: [
      { lib: 'hween_c19_birchtree', tila: 0, osuus: 0.08 },
      { lib: 'autumn_c20_tree6', tila: 0, osuus: 0.09 },
      { lib: 'suncity_c19_tree', tila: 1, osuus: 0.06 },
      { lib: 'env_tree1', tila: 0, osuus: 0.06 },
      { lib: 'easter_c22_tree', tila: 1, osuus: 0.05 },
      { lib: 'arbol2_h17_blas', tila: 0, osuus: 0.03 },
      { lib: 'jungle_c16_tre2', tila: 0, osuus: 0.03 },
    ],
    merkit: [
      M('vauhti', -9, 3, 6),
      M('hyppy', -11, 3, 6),
      M('vauhti', -16, -1, 0),
      M('hyppy', -12, -8, 2),
      M('vauhti', -8, -3, 4),
    ],
  };
})(globalThis);
