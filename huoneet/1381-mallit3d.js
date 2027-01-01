// Huone 1369: käsin koodatut 3D-kalustemallit kaukoputken näkymään (three.js r160, MeshBasicMaterial).
// Ei valoja: kunkin laatikon sivuille oma väri (ylä vaalein, yksi kylki keski, toinen tummin).
// Koordinaatit: X = hotellin x, Y = korkeus (pohja 0), Z = hotellin y. 1 yksikkö = 1 ruutu.
// Origo = ankkuriruudun keskikohta alapinnassa. Moniruutuinen ulottuu +x/+y-suuntiin nakyma()-kaavan mukaan.
(function (root) {
  'use strict';

  // Jaettu resurssivarasto tyypin mukaan: geometriat ja materiaalit luodaan kerran ja vapautetaan vapauta()-kutsulla.
  const varasto = new Map();

  const haeSäiliö = (T, avain) => {
    let s = varasto.get(avain);
    if (!s || s.T !== T) {
      s = { T, geo: [], mat: [], geoMap: new Map(), matMap: new Map() };
      varasto.set(avain, s);
    }
    return s;
  };

  const geo = (s, avain, luo) => {
    let g = s.geoMap.get(avain);
    if (!g) {
      g = luo();
      s.geoMap.set(avain, g);
      s.geo.push(g);
    }
    return g;
  };

  const mat = (s, avain, vari, lisa) => {
    let m = s.matMap.get(avain);
    if (!m) {
      const opts = lisa ? Object.assign({ color: vari }, lisa) : { color: vari };
      m = new s.T.MeshBasicMaterial(opts);
      s.matMap.set(avain, m);
      s.mat.push(m);
    }
    return m;
  };

  // Kuuden sivun materiaalit BoxGeometrylle järjestyksessä [+x, -x, +y(ylä), -y(ala), +z, -z].
  const laatikkoMat = (s, avain, yla, keski, tumma, ala) => {
    const k = 'b:' + avain;
    let arr = s.matMap.get(k);
    if (!arr) {
      const mTumma = mat(s, avain + ':t', tumma);
      const mTummaB = mat(s, avain + ':tb', tumma);
      const mYla = mat(s, avain + ':y', yla);
      const mAla = mat(s, avain + ':a', ala !== undefined ? ala : tumma);
      const mKeski = mat(s, avain + ':k', keski);
      const mKeskiB = mat(s, avain + ':kb', keski);
      arr = [mTumma, mTummaB, mYla, mAla, mKeski, mKeskiB];
      s.matMap.set(k, arr);
    }
    return arr;
  };

  const teeMesh = (T, g, m, x, y, z, rx, ry, rz) => {
    const mesh = new T.Mesh(g, m);
    if (x || y || z) mesh.position.set(x || 0, y || 0, z || 0);
    if (rx || ry || rz) mesh.rotation.set(rx || 0, ry || 0, rz || 0);
    return mesh;
  };

  const boxGeo = (s, w, h, d) => geo(s, `box:${w}:${h}:${d}`, () => new s.T.BoxGeometry(w, h, d));
  const cylGeo = (s, rt, rb, h, seg) => geo(s, `cyl:${rt}:${rb}:${h}:${seg}`, () => new s.T.CylinderGeometry(rt, rb, h, seg));
  const torusGeo = (s, r, tube, rs, ts, arc) => geo(s, `tor:${r}:${tube}:${rs}:${ts}:${arc}`, () => new s.T.TorusGeometry(r, tube, rs, ts, arc));
  const sphereGeo = (s, r, ws, hs) => geo(s, `sph:${r}:${ws}:${hs}`, () => new s.T.SphereGeometry(r, ws, hs));

  // Sama kaava kuin huoneet/3d-kalusteet.js nakyma(): suunta d*45° kiertää paikallista +x/+y-runkoa
  // ja jalanjäljen keskus siirtyy ankkuriruudusta cx = (sx - 1) / 2, cy = (sy - 1) / 2.
  const nakyma = (suuntaAste, mitat) => {
    const d = ((Math.round((Number(suuntaAste) || 0) / 45) % 8) + 8) % 8;
    const a = (d * Math.PI) / 4;
    const poikki = d === 2 || d === 6;
    const sx = poikki ? mitat.y : mitat.x;
    const sy = poikki ? mitat.x : mitat.y;
    return {
      a,
      sx,
      sy,
      cx: (sx - 1) / 2,
      cy: (sy - 1) / 2,
    };
  };

  // ---- 1) SG_Hohenheim_Cercueil: musta suorakulmainen lahjalaatikko, kansi, pinkki nauha ja 3D-rusetti ----
  const rakennaCercueil = (T, s) => {
    const g = new T.Group();

    const bodyM = laatikkoMat(s, 'body', 0x202024, 0x16161a, 0x0c0c10, 0x08080a);
    const lidM = laatikkoMat(s, 'lid', 0x2e2e33, 0x1e1e22, 0x111115, 0x09090c);
    const seamM = laatikkoMat(s, 'seam', 0x060608, 0x060608, 0x060608, 0x060608);

    const pinkTopM = mat(s, 'pinkTop', 0xf8b8c8);
    const pinkSideM = laatikkoMat(s, 'pinkSide', 0xf8b8c8, 0xe498aa, 0xc27486, 0x884858);
    const pinkLoopM = mat(s, 'pinkLoop', 0xf8c0d0);
    const pinkLoopInnerM = mat(s, 'pinkLoopIn', 0xd08898);
    const pinkKnotM = mat(s, 'pinkKnot', 0xb86c7e);
    const pinkTailM = laatikkoMat(s, 'pinkTail', 0xf8b8c8, 0xe89eb0, 0xc87a8c, 0x884858);

    // Runko: 2.86 x 0.44 x 0.86
    const bW = 2.86, bH = 0.44, bD = 0.86;
    g.add(teeMesh(T, boxGeo(s, bW, bH, bD), bodyM, 0, bH / 2, 0));

    // Kapea varjosauma kannen alla, jotta kannen ylitys erottuu selvästi joka kulmasta.
    g.add(teeMesh(T, boxGeo(s, bW + 0.02, 0.025, bD + 0.02), seamM, 0, bH - 0.012, 0));

    // Kansi: hieman runkoa leveämpi (2.96 x 0.19 x 0.96)
    const lW = 2.96, lH = 0.19, lD = 0.96, lY = bH;
    g.add(teeMesh(T, boxGeo(s, lW, lH, lD), lidM, 0, lY + lH / 2, 0));

    // Pinkki nauha pituussuunnassa (kannen päällä ja kummassakin päädyssä alas asti).
    const rW = 0.22, rT = 0.016, rTopY = lY + lH + rT / 2;
    g.add(teeMesh(T, boxGeo(s, lW + rT * 2, rT, rW), pinkTopM, 0, rTopY, 0));
    g.add(teeMesh(T, boxGeo(s, rT, lH + rT, rW), pinkSideM, lW / 2 + rT / 2, lY + (lH + rT) / 2, 0));
    g.add(teeMesh(T, boxGeo(s, rT, lH + rT, rW), pinkSideM, -lW / 2 - rT / 2, lY + (lH + rT) / 2, 0));
    g.add(teeMesh(T, boxGeo(s, rT, bH, rW), pinkSideM, bW / 2 + rT / 2, bH / 2, 0));
    g.add(teeMesh(T, boxGeo(s, rT, bH, rW), pinkSideM, -bW / 2 - rT / 2, bH / 2, 0));

    // Pinkki nauha poikittain (kannen päällä ja kummallakin pitkällä kyljellä alas asti).
    const cW = 0.22, cTopY = lY + lH + rT / 2 + 0.002;
    g.add(teeMesh(T, boxGeo(s, cW, rT, lD + rT * 2), pinkTopM, 0, cTopY, 0));
    g.add(teeMesh(T, boxGeo(s, cW, lH + rT, rT), pinkSideM, 0, lY + (lH + rT) / 2, lD / 2 + rT / 2));
    g.add(teeMesh(T, boxGeo(s, cW, lH + rT, rT), pinkSideM, 0, lY + (lH + rT) / 2, -lD / 2 - rT / 2));
    g.add(teeMesh(T, boxGeo(s, cW, bH, rT), pinkSideM, 0, bH / 2, bD / 2 + rT / 2));
    g.add(teeMesh(T, boxGeo(s, cW, bH, rT), pinkSideM, 0, bH / 2, -bD / 2 - rT / 2));

    // 3D-rusetti nauhojen risteyksessä: solmu, neljä kaarevaa silmukkaa ja neljä nauhan häntää.
    const bowY = lY + lH + rT;
    const knot = teeMesh(T, sphereGeo(s, 0.09, 8, 6), pinkKnotM, 0, bowY + 0.075, 0);
    knot.scale.set(1.2, 0.85, 1.0);
    g.add(knot);

    const bigLoopG = torusGeo(s, 0.17, 0.052, 6, 12, Math.PI * 1.42);
    const innerLoopG = torusGeo(s, 0.115, 0.036, 5, 10, Math.PI * 1.35);

    // Kaksi isoa pääsilmukkaa (X-suuntaan hieman kallelleen ja viistoon).
    const loopConfigs = [
      { x: 0.19, y: bowY + 0.135, z: 0.04, rx: 0.45, ry: 0.32, rz: -0.35, m: pinkLoopM, g: bigLoopG },
      { x: -0.19, y: bowY + 0.135, z: -0.04, rx: -0.45, ry: 0.32, rz: Math.PI - 0.35, m: pinkLoopM, g: bigLoopG },
      // Kaksi pienempää ylempää silmukkaa (täyttävät rusetin joka suunnasta katsottuna).
      { x: 0.11, y: bowY + 0.15, z: -0.13, rx: -0.65, ry: 1.05, rz: -0.2, m: pinkLoopInnerM, g: innerLoopG },
      { x: -0.11, y: bowY + 0.15, z: 0.13, rx: 0.65, ry: 1.05, rz: Math.PI - 0.2, m: pinkLoopInnerM, g: innerLoopG },
    ];
    for (const lc of loopConfigs) {
      const lm = teeMesh(T, lc.g, lc.m, lc.x, lc.y, lc.z, lc.rx, lc.ry, lc.rz);
      lm.scale.set(1.08, 0.82, 0.72);
      g.add(lm);
    }

    // Neljä nauhan häntää levittäytymässä kannen pinnalle (diagonaalisesti rusetista ulos).
    const tailG = boxGeo(s, 0.34, 0.018, 0.11);
    const tipG = boxGeo(s, 0.09, 0.018, 0.09);
    const tailConfigs = [
      { x: 0.22, z: 0.16, ry: -0.58 },
      { x: -0.22, z: -0.16, ry: Math.PI - 0.58 },
      { x: 0.20, z: -0.15, ry: 0.55 },
      { x: -0.20, z: 0.15, ry: Math.PI + 0.55 },
    ];
    for (const tc of tailConfigs) {
      const tg = new T.Group();
      tg.position.set(tc.x, bowY + 0.028, tc.z);
      tg.rotation.set(0, tc.ry, -0.06);
      tg.add(teeMesh(T, tailG, pinkTailM, 0, 0, 0));
      // pieni viistetty kärkipala
      tg.add(teeMesh(T, tipG, pinkLoopInnerM, 0.17, 0, 0, 0, Math.PI / 4, 0));
      g.add(tg);
    }

    return g;
  };

  // ---- 2) african_stage: 2x2 hiekka-/savikoroke, viistot sivut, oksat ja pienet kivet päällä ----
  const rakennaAfricanStage = (T, s) => {
    const g = new T.Group();

    const skirtM = laatikkoMat(s, 'skirt', 0x6b4520, 0x5c3b1e, 0x452b14, 0x38220f);
    const bodyM = mat(s, 'bodySide', 0xb88040);
    const bodyDarkM = mat(s, 'bodyRim', 0x8e602c);
    const topM = laatikkoMat(s, 'top', 0xd8a058, 0xc28a46, 0xa07036, 0x6e4a22);
    const patchM = mat(s, 'patch', 0xe0b470);
    const pebbleM = mat(s, 'pebble', 0x886028);
    const twigM = mat(s, 'twig', 0x7a5424);
    const twigDarkM = mat(s, 'twigDark', 0x563918);

    const cyl4Geo = (s, rt, rb, h) => geo(s, `cyl4:${rt}:${rb}:${h}`, () => {
      const gg = new s.T.CylinderGeometry(rt, rb, h, 4);
      gg.rotateY(Math.PI / 4);
      return gg;
    });

    // Tumma maa-alusta pohjassa (y = 0..0.14).
    const base = teeMesh(T, cyl4Geo(s, 1.94 / Math.SQRT2, 1.98 / Math.SQRT2, 0.14), skirtM[4], 0, 0.07, 0);
    g.add(base);

    // Pääkoroke: hieman kapeneva 4-sivuinen runko (y = 0.14..0.78).
    const slope = teeMesh(T, cyl4Geo(s, 1.78 / Math.SQRT2, 1.94 / Math.SQRT2, 0.64), bodyM, 0, 0.46, 0);
    g.add(slope);

    // Kaksi vastakkaista kylkipaneelia varjostuseron luomiseksi ilman valoja.
    g.add(teeMesh(T, boxGeo(s, 0.04, 0.58, 1.76), bodyDarkM, 0.90, 0.44, 0, 0, 0, 0.12));
    g.add(teeMesh(T, boxGeo(s, 1.76, 0.58, 0.04), bodyM, 0, 0.44, 0.90, -0.12, 0, 0));

    // Ylälaatta (y = 0.78..0.90, täsmälleen dims[2] = 0.9).
    g.add(teeMesh(T, boxGeo(s, 1.74, 0.12, 1.74), topM, 0, 0.84, 0));

    // Pieniä hiekkaläiskiä ja maakumpareita päällä.
    const patchSpots = [
      [-0.42, 0.908, -0.35, 0.52, 0.016, 0.36],
      [0.36, 0.908, 0.30, 0.48, 0.016, 0.42],
      [0.10, 0.908, -0.45, 0.32, 0.016, 0.28],
    ];
    for (const [x, y, z, w, h, d] of patchSpots) {
      g.add(teeMesh(T, boxGeo(s, w, h, d), patchM, x, y, z));
    }

    // Pieniä kiviä / kokkareita yläpinnalla.
    const rocks = [
      [-0.18, 0.93, 0.22, 0.09, 0.055, 0.08],
      [0.38, 0.925, -0.18, 0.07, 0.045, 0.06],
      [-0.50, 0.925, 0.35, 0.06, 0.04, 0.06],
      [0.15, 0.92, 0.48, 0.055, 0.035, 0.05],
    ];
    for (const [x, y, z, w, h, d] of rocks) {
      const rm = teeMesh(T, sphereGeo(s, 1, 6, 4), pebbleM, x, y, z);
      rm.scale.set(w, h, d);
      g.add(rm);
    }

    // Reunoista ylös sojottavat kuivat oksat (kuten viitekuvassa, pysyvät 2x2-ruutujen sisällä).
    const twigs = [
      { x: -0.68, z: -0.62, h: 0.46, rx: -0.35, rz: 0.38, r: 0.026, m: twigM },
      { x: -0.74, z: 0.42, h: 0.38, rx: 0.22, rz: 0.42, r: 0.022, m: twigDarkM },
      { x: 0.62, z: -0.66, h: 0.50, rx: -0.32, rz: -0.36, r: 0.026, m: twigM },
      { x: 0.72, z: -0.12, h: 0.36, rx: 0.14, rz: -0.45, r: 0.022, m: twigDarkM },
      { x: 0.54, z: 0.64, h: 0.34, rx: 0.42, rz: -0.24, r: 0.021, m: twigM },
      { x: -0.18, z: -0.76, h: 0.30, rx: -0.46, rz: 0.10, r: 0.020, m: twigDarkM },
    ];
    for (const tw of twigs) {
      const tm = teeMesh(T, cylGeo(s, tw.r * 0.45, tw.r, tw.h, 5), tw.m, tw.x, 0.86 + tw.h * 0.36, tw.z, tw.rx, 0, tw.rz);
      g.add(tm);
    }

    // Kaksi makaavaa oksanpätkää pinnalla.
    g.add(teeMesh(T, cylGeo(s, 0.018, 0.024, 0.46, 5), twigDarkM, -0.05, 0.918, -0.12, 0.0, 0.55, Math.PI / 2));
    g.add(teeMesh(T, cylGeo(s, 0.015, 0.020, 0.32, 5), twigM, 0.26, 0.916, 0.14, 0.0, -0.82, Math.PI / 2));

    return g;
  };

  // ---- 3) wf_glassdoor: metallikehys + nouseva läpikuultava syaani lasi ----
  const rakennaGlassdoor = (T, s, tila) => {
    const g = new T.Group();
    const auki = Number(tila) === 1;

    const frameM = laatikkoMat(s, 'frame', 0xd8dce0, 0xaab2b6, 0x80888c, 0x626a6e);
    const slotM = laatikkoMat(s, 'slot', 0x5c686a, 0x505a5c, 0x424c4e, 0x363e40);
    const glassM = mat(s, 'glass', 0x88e4de, { transparent: true, opacity: 0.64 });
    const glassEdgeM = mat(s, 'glassEdge', 0xb2f2ee, { transparent: true, opacity: 0.72 });
    const stripeM = mat(s, 'stripe', 0xd4faf7, { transparent: true, opacity: 0.52 });

    // Matala metallinen alakehys (0.94 x 0.16 x 0.44).
    const fW = 0.94, fH = 0.16, fD = 0.44;
    g.add(teeMesh(T, boxGeo(s, fW, fH, fD), frameM, 0, fH / 2, 0));
    // Tummempi ura lasille kehyksen keskellä.
    g.add(teeMesh(T, boxGeo(s, 0.82, 0.03, 0.30), slotM, 0, fH - 0.005, 0));

    if (auki) {
      // Tila 1: lasi alhaalla, hohtaa tasaisesti kehyksen sisällä.
      g.add(teeMesh(T, boxGeo(s, 0.78, 0.04, 0.26), glassEdgeM, 0, fH + 0.004, 0));
    } else {
      // Tila 0: korkea pystyyn nouseva lasilevy (y = 0.16..2.46).
      const gW = 0.78, gH = 2.30, gD = 0.24;
      g.add(teeMesh(T, boxGeo(s, gW, gH, gD), glassM, 0, fH + gH / 2, 0));
      // Yläreunan kirkas viiste.
      g.add(teeMesh(T, boxGeo(s, gW + 0.01, 0.05, gD + 0.01), glassEdgeM, 0, fH + gH - 0.02, 0));
      // Pystysuorat vaaleat heijastusraidat viitekuvan tapaan.
      const raitoja = [-0.22, 0.02, 0.24];
      for (const rx of raitoja) {
        g.add(teeMesh(T, boxGeo(s, 0.07, gH - 0.08, gD + 0.012), stripeM, rx, fH + gH / 2, 0));
      }
    }

    return g;
  };

  // ---- 4) prison_gate: vankilan metallinen ovi karmilla, ikkunakalterit, suljettu / auki ----
  const rakennaPrisonGate = (T, s, tila) => {
    const g = new T.Group();
    const auki = Number(tila) === 1;

    const frameM = laatikkoMat(s, 'frame', 0xcce0e0, 0xb0d0d0, 0x88a8a8, 0x627c7c);
    const doorM = laatikkoMat(s, 'door', 0xbcd8d8, 0xa2c4c4, 0x7c9c9c, 0x587272);
    const darkM = laatikkoMat(s, 'dark', 0x483c42, 0x383038, 0x2c242a, 0x201a1e);
    const barM = mat(s, 'bar', 0x4a565a);
    const signM = mat(s, 'sign', 0x5a6868);
    const glyphM = mat(s, 'glyph', 0x1e2426);

    // Karmi sijoitetaan hieman takalaitaan (z = -0.30, syvyys 0.26), jolloin auennut ovi mahtuu
    // kokonaan 1x1-ruudun sisälle ([-0.5, +0.5]).
    const kz = -0.30;
    const totalH = 3.40;
    const outerW = 0.92;
    const frameD = 0.26;
    const pillarW = 0.14;
    const headerH = 0.62;
    const threshH = 0.08;
    const innerW = outerW - pillarW * 2; // 0.64
    const innerH = totalH - headerH - threshH; // 2.70

    // Sivupilarit
    g.add(teeMesh(T, boxGeo(s, pillarW, totalH, frameD), frameM, -outerW / 2 + pillarW / 2, totalH / 2, kz));
    g.add(teeMesh(T, boxGeo(s, pillarW, totalH, frameD), frameM, outerW / 2 - pillarW / 2, totalH / 2, kz));
    // Yläpalkki ja kynnys
    g.add(teeMesh(T, boxGeo(s, innerW, headerH, frameD), frameM, 0, totalH - headerH / 2, kz));
    g.add(teeMesh(T, boxGeo(s, innerW, threshH, frameD), frameM, 0, threshH / 2, kz));

    // Pieni kyltti/symboli yläpalkissa kummallakin puolella (ei pelkkiä mustia neliöitä).
    for (const sz of [frameD / 2 + 0.008, -frameD / 2 - 0.008]) {
      g.add(teeMesh(T, boxGeo(s, 0.34, 0.32, 0.02), darkM, 0, totalH - headerH / 2, kz + sz));
      g.add(teeMesh(T, boxGeo(s, 0.26, 0.24, 0.022), signM, 0, totalH - headerH / 2, kz + sz));
      g.add(teeMesh(T, boxGeo(s, 0.04, 0.14, 0.026), glyphM, -0.05, totalH - headerH / 2, kz + sz));
      g.add(teeMesh(T, boxGeo(s, 0.04, 0.14, 0.026), glyphM, 0.05, totalH - headerH / 2, kz + sz));
      g.add(teeMesh(T, boxGeo(s, 0.14, 0.03, 0.026), glyphM, 0, totalH - headerH / 2 + 0.05, kz + sz));
      g.add(teeMesh(T, boxGeo(s, 0.14, 0.03, 0.026), glyphM, 0, totalH - headerH / 2 - 0.05, kz + sz));
    }

    // Ovilehti sarana-akselilla (+X-reuna), jolloin auki-tilassa kääntyy eteen +Z-suuntaan.
    const leafPivot = new T.Group();
    leafPivot.position.set(innerW / 2, threshH, kz + 0.04);
    if (auki) {
      leafPivot.rotation.y = Math.PI / 2;
    }

    const dW = innerW - 0.02; // 0.62
    const dD = 0.12;
    const lx = -innerW / 2;

    // Ovilehden alaosa, sivu- ja yläreunat ikkuna-aukon ympärillä.
    const winBottom = 1.48;
    const winH = 0.62;
    const winTop = winBottom + winH;
    const winW = 0.36;
    const sideW = (dW - winW) / 2;

    leafPivot.add(teeMesh(T, boxGeo(s, dW, winBottom, dD), doorM, lx, winBottom / 2, 0));
    leafPivot.add(teeMesh(T, boxGeo(s, dW, innerH - winTop, dD), doorM, lx, winTop + (innerH - winTop) / 2, 0));
    leafPivot.add(teeMesh(T, boxGeo(s, sideW, winH, dD), doorM, lx - winW / 2 - sideW / 2, winBottom + winH / 2, 0));
    leafPivot.add(teeMesh(T, boxGeo(s, sideW, winH, dD), doorM, lx + winW / 2 + sideW / 2, winBottom + winH / 2, 0));

    // Kalteri-ikkunan pystytangot.
    for (const bx of [-0.12, -0.04, 0.04, 0.12]) {
      leafPivot.add(teeMesh(T, boxGeo(s, 0.028, winH, 0.04), barM, lx + bx, winBottom + winH / 2, 0));
    }

    // Lukkolevy ja luukku ikkunan alla (molemmin puolin ovea).
    for (const oz of [dD / 2 + 0.01, -dD / 2 - 0.01]) {
      leafPivot.add(teeMesh(T, boxGeo(s, 0.32, 0.14, 0.02), darkM, lx, 1.24, oz));
      leafPivot.add(teeMesh(T, boxGeo(s, 0.26, 0.09, 0.024), signM, lx, 1.24, oz));
      leafPivot.add(teeMesh(T, boxGeo(s, 0.28, 0.06, 0.024), darkM, lx, 1.00, oz));
    }

    // Saranapalat oikealla reunalla.
    for (const hy of [0.42, 1.38, 2.28]) {
      leafPivot.add(teeMesh(T, boxGeo(s, 0.05, 0.16, dD + 0.03), darkM, -0.01, hy, 0));
    }

    g.add(leafPivot);
    return g;
  };

  // ---- 5) Yvess5_MKart_Border: matala punainen (tila 0) / valkoinen (tila 1) ratareunus ----
  const rakennaMKartBorder = (T, s, tila) => {
    const g = new T.Group();
    const valkoinen = Number(tila) === 1;

    const topM = valkoinen
      ? laatikkoMat(s, 'white', 0xf0f0f0, 0xc8c8c8, 0x8e8e8e, 0x606060)
      : laatikkoMat(s, 'red', 0xe01010, 0xb00808, 0x6c0000, 0x4a0000);
    const capM = valkoinen
      ? mat(s, 'whiteCap', 0xd8d8d8)
      : mat(s, 'redCap', 0x980808);

    // Matala palkki hieman reunassa (z = 0.24), jolloin kaikki neljä suuntaa erottuvat selvästi.
    const len = 0.92, h = 0.16, d = 0.24, oz = 0.24;
    g.add(teeMesh(T, boxGeo(s, len - 0.10, h, d), topM, 0, h / 2, oz));
    // Pyöristetympi yläpinta.
    g.add(teeMesh(T, boxGeo(s, len - 0.14, 0.04, d - 0.06), valkoinen ? mat(s, 'wHi', 0xfafafa) : mat(s, 'rHi', 0xf22828), 0, h + 0.01, oz));
    // Päätykappaleet hieman kavennettuna.
    g.add(teeMesh(T, boxGeo(s, 0.08, h * 0.92, d * 0.86), capM, -(len - 0.10) / 2 - 0.02, h * 0.46, oz));
    g.add(teeMesh(T, boxGeo(s, 0.08, h * 0.92, d * 0.86), capM, (len - 0.10) / 2 + 0.02, h * 0.46, oz));

    return g;
  };

  // Mallirekisteri: uusi malli lisätään yhtenä alkiona tähän taulukkoon.
  const REKISTERI = {
    SG_Hohenheim_Cercueil: {
      mitat: { x: 3, y: 1 },
      suunnat: [90, 180],
      tilat: [0, 1],
      rakenna: (T, s) => rakennaCercueil(T, s),
    },
    african_stage: {
      mitat: { x: 2, y: 2 },
      suunnat: [0, 90],
      tilat: [0, 1, 2],
      rakenna: (T, s) => rakennaAfricanStage(T, s),
    },
    wf_glassdoor: {
      mitat: { x: 1, y: 1 },
      suunnat: [0, 270],
      tilat: [0, 1],
      rakenna: (T, s, tila) => rakennaGlassdoor(T, s, tila),
    },
    prison_gate: {
      mitat: { x: 1, y: 1 },
      suunnat: [0, 90],
      tilat: [0, 1],
      rakenna: (T, s, tila) => rakennaPrisonGate(T, s, tila),
    },
    Yvess5_MKart_Border: {
      mitat: { x: 1, y: 1 },
      suunnat: [0, 90, 180, 270],
      tilat: [0, 1],
      rakenna: (T, s, tila) => rakennaMKartBorder(T, s, tila),
    },
  };

  const malli = (T, tyyppi, suunta, tila) => {
    const meta = REKISTERI[tyyppi];
    if (!meta || !T) return null;

    const s = haeSäiliö(T, tyyppi);
    const sisus = meta.rakenna(T, s, tila);
    const n = nakyma(suunta, meta.mitat);

    const ulos = new T.Group();
    ulos.name = 'malli3d_' + tyyppi;
    sisus.position.set(n.cx, 0, n.cy);
    sisus.rotation.y = -n.a;
    ulos.add(sisus);
    return ulos;
  };

  const vapauta = () => {
    for (const s of varasto.values()) {
      for (const g of s.geo) {
        if (g && typeof g.dispose === 'function') g.dispose();
      }
      for (const m of s.mat) {
        if (m && typeof m.dispose === 'function') m.dispose();
      }
      s.geo.length = 0;
      s.mat.length = 0;
      s.geoMap.clear();
      s.matMap.clear();
    }
    varasto.clear();
  };

  const api = { malli, vapauta, REKISTERI, nakyma };

  if (typeof window !== 'undefined') {
    window.__squid1369Mallit3d = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
