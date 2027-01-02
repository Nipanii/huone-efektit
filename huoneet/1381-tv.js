// Huone 1369: big screen TV (live wide/follow + kill cam cuts) and small TV (doll only).
// Big screen renders to master canvas (480x345) and scales smoothly to visible size * DPR.
// Small screen (tv_flat) draws only the doll's current sprite directly, never texts or kill cam.
// Uses pre-rendered 3D room backgrounds (kuvat/1369-tv-a*.webp) and depth maps,
// with real game avatar sprites projected via KAMERAT[n].pv (same approach as huoneet/1161-tv.js).
// Each character uses its own canvas (no shared scratch atlas).
// Lazy-loads images only when a screen is visible; skips drawing when both screens are off-screen or tab is hidden.
// Pure functions are exported for node tests when module.exports exists.
'use strict';

return (function (root) {
  const AS = (typeof window !== 'undefined' && window.squidAsetukset && typeof kupla !== 'undefined' && kupla && kupla.roomId && window.squidAsetukset[Number(kupla.roomId())]) || {}; // huonekohtaiset luvut (esim. 1381-asetukset.js)
  const HUONE = AS.huone || 1369;
  const W = 480;
  const H = 345; // 2.5x big screen (192x138), matches huoneet/1161-tv.js aspect ratio
  const OSUMA_KOHTA = { paa: [0, 16], vartalo: [0, 48], kasi: [12, 50], jalka: [0, 80] }; // veri lähikuvassa: px hahmon keskeltä ja päälaesta
  // Konevartijan osuma ei ole aina samassa pisteessä: veren numero antaa saman siirtymän kaikille katsojille.
  const osumanHaja = (l) => {
    if (l.ampuja !== 'npc' || !Number.isInteger(l.veriId)) return [0, 0];
    const r = l.kohta === 'paa' ? 3 : 8;
    return [(l.veriId * 7) % (2 * r + 1) - r, r - (l.veriId * 5) % (2 * r + 1)];
  };
  const VANA_SK = 2.4; // luodin vanan paksuus uusinnassa: telkkarin ruutu on pieni, ohut viiva ei näkynyt (omistaja 1.1.2027 04:38)
  const VANA_HIDASTUS = 0.5; // ja se näkyy kaksi kertaa niin kauan kuin kiikarissa
  const KIIKARI_SADE = 150; // kiikarin linssin säde TV-kuvassa (px)
  const KIIKARI_PIKSELI = 1 / 32; // hahmon pikseli ruutuina kiikarissa (1369-putki3d.js SPRITE_SCALE)
  const KORKEUS = 110; // standing avatar height in pixels
  const PIKSELI = 1 / 39; // avatar pixel in room tiles (matches 1167-3d-nakyma.js SC)
  const RAKO = 0.1;
  const KAVELY = 4;
  const ASKEL_KUVA_MS = 90; // one walk picture
  const ASKEL_TAUKO_MS = 160; // still walking this long after the last position change
  const ASKEL_TAUKO_MV_MS = 600; // same while the room says walking: a hidden character may move one whole step at a time
  const ELE_KUVA_MS = 120;
  const ELE_KUVIA = 8;
  // Kill cam shot timings (ms)
  const KC_AMPUJA_MS = 700;
  const KC_AMPUJA_REKYYLI_MS = 350;
  const KC_UUSINTA_MAX_MS = 2000;
  const KC_UUSINTA_OSUMA_MS = 1500; // viimeinen osuma jää kiikarikuvaan näin pitkäksi: 0,7 s oli "very short" (omistaja 1.1.2027 04:03)
  const AMPUJAN_SILMA_Z = 10; // muurin kävelytaso 8,5 + silmät 1,5, sama kuin 1369-putki3d.js
  const KC_MAALI_MS = 550;
  const KC_UHRI_MS = 900;
  const KC_UHRI_OSUMA_MS = 350;
  const KC_LIIKE_OSUMA_MS = 900;  // liikkuvan uhrin liike näkyy näin pitkään ennen osumaa
  const KC_LIIKE_UHRI_MS = 1450;
  const LIIKE_TUORE_MS = 400;     // liike lasketaan laukauksen hetken liikkeeksi, jos sitä oli näin lähellä sitä
  const LIIKE_MUISTI_MS = 1600;
  const KC_DOWN_MS = 1700;
  const KC_DOWN_LYHYT_MS = 800;
  const KC_KETJU_UHRI_MS = 600;
  const KC_KETJU_OSUMA_MS = 200;
  const KC_RUUHKA_UHRI_MS = 450;
  const KC_RUUHKA_OSUMA_MS = 150;
  const KC_RUUHKA_DOWN_MS = 450;
  const KC_KATKO_MS = 500; // the screen has not been drawn for this long: it was out of view
  const KC_VANHA_MS = 5000; // older hits are dropped then; the shortest break between two rounds is 10 s
  const KC_RUUHKA_RAJA = 6;
  const REKYYLI_KOURA_MS = 180;
  const LIVE_LAAJA_KESTO_MS = 5500;
  const LIVE_SEURANTA_KESTO_MS = 6500;
  // Straight-on doll shot (composed picture, no 3D camera): pause, and the moment the doll turns.
  const LAHTO_Y = 52; // odottavat ovat riveillä 53-54
  const KOHTI_KAMERA = 'nukke_kohti';
  const KOHTI_KAANTO_MS = 1300; // shown this long after the doll started to turn, in both directions
  const KOHTI_ASKEL_MS = 60; // one head picture of the turn: the furni in the room turns in about 200 ms
  const KOHTI_ASENNOT = ['s-000-kaannetty', 's-135-suora', 's-090-suora', 's-045-suora', 's-000-suora']; // back of the head -> face
  const KOHTI_KAULA = 0.33; // head above, body below: the pictures in between take only the head
  const LIVE_LIIKE_IKKUNA_MS = 6000;
  const LIVE_PAIKALLAAN_MS = 1500;
  const LAAJA_HAHMO_MIN_PX = 62; // smallest standing player in wide shots, canvas px (about 25 px on the wall)
  const HAHMO_PX = 68; // standing avatar height in sprite px
  const ARMO_MS = 500; // server grace period after doll turns
  const NUKKE_SILMAT_KENTTA_Y_MIN = 10; // field starts at y 10 (finish line y 8-9)
  const VILKUILU_MIN_MS = 420; // min glance hold per player
  const VILKUILU_MAX_MS = 620; // max glance hold per player
  const VILKUILU_PX = 200; // target standing height on canvas while glancing
  const VILKUILU_LIIKE_MS = 140; // smoothstep transition between glance targets
  const NUKKE_SILMAT_LUKKO_MS = 1200; // min hold time per moving player
  const TOISTO_HISTORIA_MS = 600; // sample buffer length before detection
  const TOISTO_ENNEN_MS = 300; // clip start offset before detection
  const TOISTO_LOPPU_MS = 200; // stop recording after idle for this long
  const TOISTO_LIIKE_MAX_MS = 1200; // max recording duration for movement
  const TOISTO_PALKKI_MS = 150; // bar and red outline stay this long after the movement has ended
  const TOISTO_PALKKI_LYHYT_MS = 400; // after a turn or a shuffle, which is over at once
  const TOISTO_LIIKE_MIN_MS = 1000; // a shorter movement is replayed in slow motion so that it fills at least this
  const TOISTO_HIDASTUS_MIN = 0.4;
  const KUVIA_PER_HAHMO = 12; // cached pictures and outlines per character
  const TOISTO_EDESSA_ALFA = 0.25; // others in front of the replayed player
  const LAITA_ALA_PX = 120; // background px below the picture in the doll's own view
  const TOISTO_LYHYT_MATKA = 0.5; // a turn or a tiny shuffle: shorter bar
  const TOISTO_HAHMO_PX = 215; // standing height while a movement is replayed
  const RYHMA_HAHMO_PX = 125; // standing height of the nearest player when several are shown together
  const RYHMA_KASVU_MAX = 1.8;
  const TOISTO_JALKAVARA = 14; // canvas px between the feet and the bar
  const TOISTO_KAMERA_TIMEOUT_MS = 500; // start replay even if camera hasn't arrived
  const NUKKE_SILMAT_LIIKE_RAJA = 0.05; // tile distance threshold for movement
  const NUKKE_SILMAT_ZOOM = 1; // sweep zoom: readable + multiple players
  const NUKKE_SILMAT_LUKKO_PX = 235; // target standing height on canvas when locked (the TV is only ~160 px wide on a small screen)
  const NUKKE_SILMAT_PALKKI = 58; // full-width MOTION DETECTED bar at the bottom
  const MAALI_Y_MIN = 9.5; // viivan jo ylittäneet (y 8-9) eivät laukaise maalikameraa (omistaja 1.1.2027 04:35)
  const MAALI_Y_MAX = 14; // finish line y 8-9 + 5 tiles ahead
  const LIVE_SEURANTA_ZOOM = 3; // full body close-up while moving
  const KAATUNUT_ISO_ZOOM = 4.2; // fallen close-up max zoom
  const LAHI_PUOLI_PX = 62; // head + shoulders height in sprite pixels
  const LAHI_YLA = 34;
  const LAHI_ALA = 14;
  const PUOLI_YLA_OSUUS = 0.08; // 8% headroom (within 6-10%)
  const PUOLI_TAYTTO_OSUUS = 0.85; // 85% height fill (within 75-90%)
  const NUKKE_ID = AS.nukkeId || 1031889;
  const NUKKE_PAIKKA = { x: 19, y: 7, z: 0 }; // feet on the sand
  const NUKKE_KAMERAT = ['a1', 'a2', 'maali_sivu'];
  const NUKKE_KUVAKULMAT = [0, 45, 67, 72, 80, 90, 135, 180]; // kuvat/1369/nukke/s-<angle>-<suora|kaannetty>.png
  const NUKKE_KORKEUS_PX = 122;
  const NUKKE_YLA_PX = 70; // doll head + shoulders crop height
  const VARTIJA_YLA_PX = 62; // guard furni head + shoulders crop height
  const ISO_RUUTU_W = 32;
  const ISO_RUUTU_H = 16;
  const VERI_KUVAPOLKU_OLETUS = 'https://nipanii.github.io/huone-efektit/kuvat/1369/';
  const VALMIS_TIIVISTE = '1238:56d94a8c'; // huone, josta valmiit taustakuvat on otettu: samassa huoneessa selain ei kuvaa niitä itse (kuvaus nykäisee yli 0,5 s)
  const TAUSTA_VERSIO = 7; // bump when the background images are rendered again, browsers cache them
  const KUVAT_OLETUS = 'https://nipanii.github.io/huone-efektit/kuvat/1381-tv-';
  const TAUSTA_TARKISTUS_MS = 5000;
  const TAUSTA_VIIVE_MS = 8000;
  const KAYTETYT_KAMERAT = ['a1', 'a2', 'a3', 'a4', 'a5', 'maali_sivu', 'nukke_etu', 'lahto_etu', 'nukke_taka', 'iso'];

  const ISO_TYYPPI = 'cine_screen';
  const ISO_RUUTU = { x: -32, y: -170, w: 192, h: 138, kalle: 0.5 };
  // Same screen on the left wall (direction 90): horizontally flipped sprite, edge rises to the right.
  const ISO_RUUTU_VASEN = { x: -160, y: -74, w: 192, h: 138, kalle: -0.5 };
  const NUKKE_KULMA = { w: 138, h: 150, vara: 10 }; // doll picture-in-picture, top right corner
  const PIENI_ID_OLETUS = AS.tvId || 1034154;
  const PIENI_RUUTU_OLETUS = { x: -15, y: -56, w: 55, h: 40, kalle: 0.5 };

  // Camera matrices rendered from 1369 room export (hidden bc_block_1 at x=0/y=0, z>=7 excluded;
  // SG_Hohenheim_MurBle sky walls rendered as solid axis-aligned planes).
  // pv = column-major projection * view matrix (axes: x+0.5, z, y+0.5).
  // syvyys = [s0, s1] horizontal depth values mapped to depth image greyscale 0..254 (255 = sky/empty).
  const KAMERAT = [
    {
      nimi: 'a1',
      rooli: 'live_wide',
      w: 800,
      h: 580,
      dw: 800,
      dh: 580,
      fov: 50,
      pos: [38, 59, 25],
      look: [18, 28, 0.5],
      syvyys: [-58.5198, -4.22],
      pv: [1.3064659, -0.6431733, -0.4525141, -0.45161, 0, 1.4586275, -0.4526084, -0.451704, -0.8428812, -0.9969186, -0.7013968, -0.6999954, -0.1475042, 47.6131382, 70.0697129, 70.3293139],
    },
    {
      nimi: 'a2',
      rooli: 'live_start',
      w: 800,
      h: 580,
      dw: 800,
      dh: 580,
      fov: 44,
      pos: [36, 62, 13],
      look: [19, 44, 0.5],
      syvyys: [-61.3321, -5.7109],
      pv: [1.30458, -0.7659235, -0.6141632, -0.6129361, 0, 1.8040198, -0.3687221, -0.3679854, -1.2321033, -0.8109778, -0.6502904, -0.6489911, 29.3892884, 55.1900632, 67.4530925, 67.7179215],
    },
    {
      nimi: 'a3',
      rooli: 'kill_back_left',
      w: 1280,
      h: 930,
      dw: 640,
      dh: 465,
      fov: 54,
      pos: [10, 5.5, 11.2],
      look: [20, 32, 0.5],
      syvyys: [17.5072, 65.0432],
      pv: [-1.3341299, 0.2448725, 0.3309371, 0.3302759, 0, 1.4990643, -0.2891237, -0.288546, 0.5034452, 0.648912, 0.8769834, 0.8752312, 10.9876923, -23.2541531, -5.8989556, -5.4875691],
    },
    {
      nimi: 'a4',
      rooli: 'kill_back_right',
      w: 1280,
      h: 930,
      dw: 640,
      dh: 465,
      fov: 54,
      pos: [28, 5.5, 11.2],
      look: [18, 32, 0.5],
      syvyys: [3.738, 50.955],
      pv: [-1.3341299, -0.2448725, -0.3309371, -0.3302759, 0, 1.4990643, -0.2891237, -0.288546, -0.5034452, 0.648912, 0.8769834, 0.8752312, 41.0433728, -13.7041272, 7.0075926, 7.3931918],
    },
    {
      nimi: 'a5',
      rooli: 'kill_left_mid',
      w: 1280,
      h: 930,
      dw: 640,
      dh: 465,
      fov: 58,
      pos: [5.5, 28, 11.2],
      look: [23, 30, 0.5],
      syvyys: [14.3341, 52.2693],
      pv: [-0.1488316, 0.9305771, 0.8508344, 0.8491345, 0, 1.2589159, -0.4247615, -0.4239128, 1.3022764, 0.1063517, 0.0972382, 0.0970439, -36.2218872, -22.7143434, -3.5193674, -3.1127353],
    },
    {
      nimi: 'maali_sivu',
      rooli: 'finish_side',
      w: 1280,
      h: 930,
      dw: 640,
      dh: 465,
      fov: 46,
      pos: [5, 8.5, 1.6],
      look: [21, 8.5, 1.2],
      syvyys: [4.5, 36.5],
      pv: [0, 0.0588779, 1.0004877, 0.9996876, 0, 1.9229446, -0.0204224, -0.020406, 1.711674, 0, 0, 0, -15.4050659, -3.4005398, -5.8701667, -5.4656324],
    },
    {
      nimi: 'nukke_etu',
      rooli: 'doll_front',
      w: 1280,
      h: 930,
      dw: 640,
      dh: 465,
      fov: 48,
      pos: [20, 5, 15.5],
      look: [20, 32, 0.5],
      syvyys: [4.5, 56.5],
      pv: [-1.6318861, 0, 0, 0, 0, 1.6031007, -0.3968431, -0.3965258, 0, 1.0907719, 0.8748569, 0.8741573, 33.4536649, -30.8473066, 0.9391958, 1.3382848],
    },
    {
      nimi: 'lahto_etu',
      rooli: 'start_front',
      w: 1280,
      h: 930,
      dw: 640,
      dh: 465,
      fov: 46,
      pos: [20, 23, 5.5],
      look: [20, 53.5, 1.1],
      syvyys: [28, 63],
      pv: [-1.711674, 0, 0, 0, 0, 1.9038365, -0.1166761, -0.1165828, 0, 0.3363784, 0.990546, 0.9897538, 35.0893167, -18.3759933, -23.0362719, -22.6180102],
    },
    {
      nimi: 'nukke_taka',
      rooli: 'doll_back',
      w: 1280,
      h: 930,
      dw: 640,
      dh: 465,
      fov: 50,
      pos: [19.5, 2.2, 6.2],
      look: [19.5, 28, 0.8],
      syvyys: [4.5, 56.5],
      pv: [-1.5581183, 0, 0, 0, 0, 1.7138453, -0.1674039, -0.1672701, 0, 0.4393305, 0.979574, 0.9787906, 31.1623662, -11.8120332, -2.0071054, -1.6056603],
    },
    {
      nimi: 'juoksija_matala',
      rooli: 'runner_low',
      w: 1280,
      h: 930,
      dw: 640,
      dh: 465,
      fov: 48,
      pos: [20, 14, 2.2],
      look: [20, 34, 1.2],
      syvyys: [4.5, 56.5],
      pv: [-1.6318861, 0, 0, 0, 0, 1.8315933, -0.0408065, -0.0407739, 0, 0.1121617, 0.9995517, 0.9987523, 33.4536649, -5.6558502, -14.8038848, -14.3922063],
    },
    {
      nimi: 'juoksija_sivu',
      rooli: 'runner_side',
      w: 1280,
      h: 930,
      dw: 640,
      dh: 465,
      fov: 46,
      pos: [5, 28, 3.2],
      look: [20, 28, 1.2],
      syvyys: [4.5, 36.5],
      pv: [0, 0.3113582, 0.9920212, 0.9912279, 0, 1.9066719, -0.1079976, -0.1079112, 1.711674, 0, 0, 0, -48.7827086, -7.8138202, -5.5106844, -5.1064375],
    },
  ];

  // Lähikuvan tausta: koko kenttä pelin omassa vinokuvakulmassa, 1 kuvapikseli = 1 pelipikseli.
  // x = (hx - hy) * 32 + X0, y = (hx + hy) * 16 - hz * 32 + Y0. Sama 3D-kenttä kuin muissa kameroissa.
  const ISO_KAMERA = (() => {
    const w = 3008;
    const h = 1840;
    const X0 = 58 * 32;
    const Y0 = 10 * 32 - 4 * 16;
    return {
      nimi: 'iso', rooli: 'close', w, h, dw: w / 2, dh: h / 2, kierto: 0, orto: true, syvyys: [-72, -1],
      // Kamera laskee pisteet ruudun keskeltä (+0,5), pelin ruutupiste on ruudun keskellä: siksi -16 pystyyn.
      pv: [64 / w, -32 / h, -0.006, 0, 0, 64 / h, -0.006, 0, -64 / w, -32 / h, -0.006, 0, X0 * 2 / w - 1, 1 - (Y0 - 16) * 2 / h, 0.5, 1],
    };
  })();

  // Avatar rotation offset (eighths) for one character, from the camera position to that character.
  // Heading 0 = -y, 2 = +x, 4 = +y, 6 = -x. Image direction 3 faces the viewer, 7 faces away.
  const laskeKierto = (k, x, y) => {
    if (k.orto || !k.pos) return k.kierto || 0;
    const h = Math.round(Math.atan2(x - k.pos[0], k.pos[1] - y) / (Math.PI / 4));
    return (((7 - h) % 8) + 8) % 8;
  };

  // Uusinnassa hahmo näkyy samasta kulmasta kuin ampujan kiikarissa: kierto ampujan paikasta, ei taustakuvan kamerasta.
  // katse = uhrin suunta laukauksen hetkellä (makaavan hahmon suunta on jo toinen), nykyKatse = hahmon suunta nyt.
  const laskeUusinnanKierto = (silma, x, y, katse = null, nykyKatse = 0) => {
    const kierto = laskeKierto({ pos: [silma.x, silma.y] }, x, y);
    return katse === null || !Number.isFinite(katse) ? kierto : (((kierto + katse - nykyKatse) % 8) + 8) % 8;
  };
  // Kulkusuunta kahdesta paikasta: 0 = -y, 2 = +x, 4 = +y, 6 = -x.
  const kulkuSuunta = (a, b) => ((Math.round(Math.atan2(b.x - a.x, a.y - b.y) / (Math.PI / 4)) % 8) + 8) % 8;

  const haeKamera = (nimi) => KAMERAT.find((k) => k.nimi === nimi) || KAMERAT[0];

  // Derived projection helpers per camera
  for (const k of [...KAMERAT, ISO_KAMERA]) {
    if (k.orto) {
      k.n = 0;
      k.nx = k.ny = -Math.SQRT1_2;
      k.poltto = 1 / PIKSELI;
      k.p = k.pv[1] * k.nx + k.pv[9] * k.ny;
      continue;
    }
    k.poltto = k.h / 2 / Math.tan(k.fov * Math.PI / 360);
    const m = k.pv;
    k.n = Math.hypot(m[3], m[11]);
    k.nx = m[3] / k.n;
    k.ny = m[11] / k.n;
    k.p = m[1] * k.nx + m[9] * k.ny;
  }

  // ---- Pure math & logic (tested in tyokalut/testi-1369-tv.js) ----

  const kuvaan = (k, x, y, z = 0) => {
    const m = k.pv;
    const a = Number(x) + 0.5;
    const b = Number(y) + 0.5;
    const zz = Number(z) || 0;
    const w = m[3] * a + m[7] * zz + m[11] * b + m[15];
    if (!(w > 1e-5)) return { x: -9999, y: -9999, w, koko: 0, etaisyys: k.nx * a + k.ny * b };
    return {
      x: ((m[0] * a + m[4] * zz + m[8] * b + m[12]) / w + 1) / 2 * k.w,
      y: (1 - (m[1] * a + m[5] * zz + m[9] * b + m[13]) / w) / 2 * k.h,
      w,
      koko: k.poltto / w * PIKSELI,
      etaisyys: k.nx * a + k.ny * b,
    };
  };

  // Regular hotel isometric projection relative to focus tile (fx, fy)
  // Pure: stain image (isometric, zoom 64) -> affine cells on the canvas of camera k.
  const laskeTahranPalat = (k, t, vasen, yla, s, jako = 4) => {
    const w = t.kanvas.width, h = t.kanvas.height;
    const kohta = (px, py) => {
      const qx = t.ox + px, qy = t.oy + py;
      const r = kuvaan(k, t.x + qx / (2 * ISO_RUUTU_W) + qy / (2 * ISO_RUUTU_H), t.y + qy / (2 * ISO_RUUTU_H) - qx / (2 * ISO_RUUTU_W), t.z);
      return r.w > 1e-5 ? { x: (r.x - vasen) * s, y: (r.y - yla) * s } : null;
    };
    const palat = [];
    for (let j = 0; j < jako; j++) {
      for (let i = 0; i < jako; i++) {
        const sx = w * i / jako, sy = h * j / jako, sw = w / jako, sh = h / jako;
        const o = kohta(sx, sy), u = kohta(sx + sw, sy), v = kohta(sx, sy + sh), q = kohta(sx + sw, sy + sh);
        if (!o || !u || !v || !q) continue;
        const xs = [o.x, u.x, v.x, q.x], ys = [o.y, u.y, v.y, q.y];
        if (Math.max(...xs) < 0 || Math.min(...xs) > W || Math.max(...ys) < 0 || Math.min(...ys) > H) continue;
        palat.push({
          sx, sy, sw, sh,
          a: (u.x - o.x) / sw, b: (u.y - o.y) / sw,
          c: (v.x - o.x) / sh, d: (v.y - o.y) / sh,
          e: o.x, f: o.y,
        });
      }
    }
    return palat;
  };
  const isoKuvaan = (x, y, z, fx, fy, zoom, w = W, h = H) => {
    const dx = (Number(x) || 0) - (Number(fx) || 0);
    const dy = (Number(y) || 0) - (Number(fy) || 0);
    const dz = Number(z) || 0;
    return {
      x: w / 2 + (dx - dy) * ISO_RUUTU_W * zoom,
      y: h / 2 + (dx + dy) * ISO_RUUTU_H * zoom - dz * ISO_RUUTU_W * zoom,
      etaisyys: dx + dy,
    };
  };

  // Lähikuvan rajaus hahmon oikeasta kuvasta: rajat = pikseleinä jalkapisteestä (yla ylös, ala alas, vasen, oikea).
  // Koko hahmo hattuineen mahtuu, pään päälle jää LAHI_YLA, jalkojen alle alaVara.
  const KATSE_X = [0.7, 1, 0.7, 0, -0.7, -1, -0.7, 0]; // katsesuunta -> kuvan vaakasuunta
  const sovitaLahikuva = (rajat, maxZoom, katse = 3, alaVara = LAHI_ALA) => {
    const korkeus = Math.max(20, rajat.yla + rajat.ala);
    const leveys = Math.max(20, rajat.vasen + rajat.oikea);
    const tila = H - LAHI_YLA - alaVara;
    const zoom = Math.max(0.5, Math.min(maxZoom, tila / korkeus, (W * 0.7) / leveys));
    const x0 = W / 2 - (KATSE_X[katse] || 0) * W * 0.12;
    const jalkaX = Math.max(12 + rajat.vasen * zoom, Math.min(W - 12 - rajat.oikea * zoom, x0));
    const jalkaY = LAHI_YLA + (tila - korkeus * zoom) / 2 + rajat.yla * zoom;
    return { zoom, jalkaX, jalkaY };
  };
  // Puolikuva (pää ja hartiat, n. 62 px + hattu): täyttää 75-90 % korkeudesta, päätilaa 6-10 %.
  const sovitaPuolikuva = (rajat, opts = {}) => {
    const r = rajat || { yla: 95, ala: 6, vasen: 25, oikea: 25 };
    const yla = Math.max(20, Number(r.yla) || 95);
    const ala = Math.max(0, Number(r.ala) || 0);
    const leveys = Math.max(20, (Number(r.vasen) || 25) + (Number(r.oikea) || 25));
    const osaKorkeus = yla > 95
      ? Math.max(LAHI_PUOLI_PX, yla - 33)
      : Math.min(yla + ala, LAHI_PUOLI_PX);
    const paaYla = H * (opts.ylaVara != null ? opts.ylaVara : PUOLI_YLA_OSUUS);
    const taytto = H * (opts.taytto != null ? opts.taytto : PUOLI_TAYTTO_OSUUS);
    const zoom = Math.max(0.5, Math.min(taytto / Math.max(20, osaKorkeus), (W * 0.96) / leveys));
    const jalkaX = Math.max(
      8 + (Number(r.vasen) || 25) * zoom,
      Math.min(W - 8 - (Number(r.oikea) || 25) * zoom, W / 2)
    );
    const jalkaY = paaYla + yla * zoom;
    return { zoom, jalkaX, jalkaY, osaKorkeus, paaYla };
  };
  // Kuvan keskikohta (fx, fy) niin, että huonepiste (x, y, z) osuu ruudun kohtaan (jalkaX, jalkaY).
  const lahikuvanKeski = (x, y, z, r) => {
    const a = (r.jalkaX - W / 2) / (ISO_RUUTU_W * r.zoom);
    const b = (r.jalkaY - H / 2 + (Number(z) || 0) * ISO_RUUTU_W * r.zoom) / (ISO_RUUTU_H * r.zoom);
    return { fx: x - (a + b) / 2, fy: y - (b - a) / 2 };
  };

  // Screen placement matrix matching huoneet/1161-tv.js (edge slope kalle = 0.5)
  const laskeRuutuMuunnos = (tvLoc, ruutu, rc, geo, r) => {
    if (!tvLoc || !ruutu || !rc || !geo || !r || !r.width || !r.height) {
      return { nakyy: false, matrix: '', x: 0, y: 0, w: 0, h: 0 };
    }
    const kx = r.width / (rc.width / rc.scale);
    const ky = r.height / (rc.height / rc.scale);
    const p = geo.getScreenPoint(tvLoc);
    const s = rc.scale * geo.scale / 64;
    const dx = rc._display ? rc._display.x : (rc._screenOffsetX || 0);
    const dy = rc._display ? rc._display.y : (rc._screenOffsetY || 0);
    const x = (p.x * rc.scale + rc.width / 2 + dx + ruutu.x * s) * kx;
    const y = (p.y * rc.scale + rc.height / 2 + dy + ruutu.y * s) * ky;
    const w = ruutu.w * s * kx;
    const h = ruutu.h * s * ky;
    const kalle = ruutu.kalle != null ? ruutu.kalle : 0.5;
    const nakyy = !(x > r.width || x + w < 0 || y + Math.min(0, w * kalle) > r.height || y + h + Math.max(0, w * kalle) < 0);
    const matrix = 'matrix(' + [w / W, (w * kalle) / W, 0, h / H, x, y].join(',') + ')';
    return { nakyy, matrix, x, y, w, h, kalle };
  };

  const peitonRaja = (k, etaisyys, jalat, j) => {
    const q = k.pv;
    const z = jalat + RAKO;
    const [s0, s1] = k.syvyys;
    const Y = 1 - (j + 0.5) / k.h * 2;
    const taso = (Y * (q[7] * z + q[15]) - q[5] * z - q[13]) / (k.p - Y * k.n);
    const val = Math.min(etaisyys - RAKO / 2, k.n * taso + q[7] * z + q[15] > 0 ? taso : Infinity);
    return (val - s0) / (s1 - s0) * 254;
  };

  const onkoMaalinLahella = (y) => Number.isFinite(Number(y)) && Number(y) >= MAALI_Y_MIN && Number(y) <= MAALI_Y_MAX;

  // Lähin parveke, josta kohde mahtuu kuvan keskelle: vasemman seinän kamera ei näe viereistään eikä alakenttää.
  const kohdeKeskella = (k, kx, ky) => {
    const f = kuvaan(k, kx, ky, 1.45);
    if (!(f.koko > 0)) return false;
    const r = laskeRajaus(k, f.x, f.y, tappokuvanZoom(f.koko, 0));
    return Math.abs((f.x - r.vasen) * r.s - W / 2) < W * 0.15 && Math.abs((f.y - r.yla) * r.s - H / 2) < H * 0.15;
  };
  const valitseKillCamKamera = (ax, ay, kx = null, ky = null) => {
    const kohde = kx !== null && ky !== null && Number.isFinite(Number(kx)) && Number.isFinite(Number(ky));
    const sx = Number.isFinite(Number(ax)) ? Number(ax) : 19;
    const sy = Number.isFinite(Number(ay)) ? Number(ay) : 0.5;
    let paras = KAMERAT[2]; // a3 default
    let parasEt = Infinity;
    for (const k of KAMERAT) {
      if (!k.rooli || !k.rooli.startsWith('kill_')) continue;
      const d = Math.hypot(sx - k.pos[0], sy - k.pos[1]) + (kohde && !kohdeKeskella(k, Number(kx), Number(ky)) ? 1000 : 0);
      if (d < parasEt) {
        parasEt = d;
        paras = k;
      }
    }
    return paras;
  };

  // Otoksen kamera: näyttää mahdollisimman monen kohteen hyvin, sitten lähimpänä ampujaa. Ensimmäinen kohde painaa eniten.
  const valitseOtosKamera = (ax, ay, kohteet) => {
    if (kohteet.length < 2) return valitseKillCamKamera(ax, ay, kohteet[0].x, kohteet[0].y);
    let paras = null;
    let parasArvo = Infinity;
    for (const k of KAMERAT) {
      if (!k.rooli || !k.rooli.startsWith('kill_')) continue;
      const ohi = kohteet.filter((q) => !kohdeKeskella(k, q.x, q.y)).length;
      const arvo = ohi * 1000 + Math.hypot((Number(ax) || 0) - k.pos[0], (Number(ay) || 0) - k.pos[1]);
      if (arvo < parasArvo) { parasArvo = arvo; paras = k; }
    }
    return paras || KAMERAT[2];
  };

  // Returns true if we should skip repeating the shooter cut for consecutive hits.
  const samaAmpuja = (ed, uusi) => {
    if (!ed || !uusi) return false;
    if (uusi.ampuja === 'pelaaja') {
      if (ed.ampuja !== 'pelaaja') return false;
      const a = ed.ampujaId != null ? String(ed.ampujaId) : String(ed.ampujaNimi || '');
      const b = uusi.ampujaId != null ? String(uusi.ampujaId) : String(uusi.ampujaNimi || '');
      return a === b;
    }
    return true;
  };

  // Ampujan vuoro on yksi otos: se alkaa KC_UUSINTA_MAX_MS ennen ensimmäistä tappoa ja jatkuu siitä viimeiseen leikkaamatta
  // (omistaja 1.1.2027 04:02: "maybe not cut at all"). jatkuuT = edellisen tapon hetki, josta tämä pätkä jatkaa.
  const uusinnanAika = (tahtays, jatkuuT = null) => {
    const loppuT = Number(tahtays[tahtays.length - 1].t) || 0;
    if (Number.isFinite(jatkuuT)) {
      const kestoMs = Math.max(0, loppuT - jatkuuT);
      return { alkuT: loppuT - kestoMs, kestoMs };
    }
    const kestoMs = Math.max(0, Math.min(KC_UUSINTA_MAX_MS, loppuT)); // 0 = vuoron alku, sama otoksen pituus kuin palvelimella: huone kaatuu samalla hetkellä
    return { alkuT: loppuT - kestoMs, kestoMs };
  };
  const uusinnanHetki = (uusinta, ms, jatkuuT = null) => {
    const { alkuT, kestoMs } = uusinnanAika(uusinta.tahtays, jatkuuT);
    return alkuT + Math.max(0, Math.min(kestoMs, Number(ms) || 0));
  };

  // Pure timing table for a hit (ms).
  const laskeKillCamAjat = (laukaus, opts = {}) => {
    const jatkoa = Boolean(opts.jatkoa);
    const onSeuraava = Boolean(opts.onSeuraava);
    const jonoPituus = Number(opts.jonoPituus) || 0;
    const ruuhka = jonoPituus > KC_RUUHKA_RAJA;
    const eiKohdetta = !Number(laukaus && laukaus.kohdeId); // testipelaajien numerot ovat negatiivisia, 0 = hahmoa ei ole
    const tahtays = laukaus && laukaus.ampuja === 'pelaaja' && laukaus.uusinta && Array.isArray(laukaus.uusinta.tahtays)
      ? laukaus.uusinta.tahtays
      : null;
    const uusintaMs = tahtays && tahtays.length > 0 ? uusinnanAika(tahtays, laukaus.jatkuuT).kestoMs : 0;

    let shooterMs = 0;
    let ampujaTyyppi = null;
    // Konevartijat ovat samannäköisiä: ampuja näytetään vain, kun hän on nimetty pelaaja.
    // Saman ampujan seuraava osuma näyttää oman tähtäyksensä, mutta ei ampujan lähikuvaa uudestaan.
    if (!ruuhka && laukaus && laukaus.ampuja === 'pelaaja' && laukaus.ampujaNimi) {
      if (uusintaMs > 0 || (opts.ketju && tahtays)) {
        // Peräkkäiset tapot samasta kiikarista ilman muita kuvakulmia välissä (omistaja 1.1.2027 02:20).
        if (opts.ketju) {
          // Ei pysähdystä osumaan: osuma jää näkyviin seuraavan pätkän alkuun (osumat).
          return { ampujaTyyppi: 'replay', shooterMs: uusintaMs, finishMs: 0, victimMs: 0, osumaMs: 0, downMs: 0, kestoMs: uusintaMs, ketju: true };
        }
        shooterMs = uusintaMs + KC_UUSINTA_OSUMA_MS;
        ampujaTyyppi = 'replay';
      } else if (!jatkoa) {
        shooterMs = KC_AMPUJA_MS;
        ampujaTyyppi = 'shooter';
      }
    }

    // Kiikarikuva näytti osuman jo: lähikuva samasta osumasta näytti toiselta laukaukselta (omistaja 1.1.2027 05:45).
    const osumaNahty = ampujaTyyppi === 'replay';
    const finishMs = (!ruuhka && !eiKohdetta && !osumaNahty && onkoMaalinLahella(laukaus && laukaus.ky) && maaliKameranKuvassa({ x: laukaus.kx, y: laukaus.ky })) ? KC_MAALI_MS : 0;

    let victimMs = 0;
    let osumaMs = 0;
    if (!eiKohdetta && !osumaNahty) {
      if (ruuhka) {
        victimMs = KC_RUUHKA_UHRI_MS;
        osumaMs = KC_RUUHKA_OSUMA_MS;
      } else if (laukaus && laukaus.liike) {
        victimMs = KC_LIIKE_UHRI_MS;
        osumaMs = KC_LIIKE_OSUMA_MS;
      } else if (jatkoa) {
        victimMs = KC_KETJU_UHRI_MS;
        osumaMs = KC_KETJU_OSUMA_MS;
      } else {
        victimMs = KC_UHRI_MS;
        osumaMs = KC_UHRI_OSUMA_MS;
      }
    }

    // Ihmisen laukauksesta näytetään vain uusinta, lähikuvat kuuluvat konevartijoille (omistaja 1.1.2027 05:51).
    const downMs = osumaNahty ? 0 : ruuhka ? KC_RUUHKA_DOWN_MS : (onSeuraava ? KC_DOWN_LYHYT_MS : KC_DOWN_MS);
    return {
      ampujaTyyppi,
      shooterMs,
      finishMs,
      victimMs,
      osumaMs,
      downMs,
      kestoMs: shooterMs + finishMs + victimMs + downMs,
    };
  };

  // Determines kill cam phase from elapsed ms and computed timings.
  const killCamVaihe = (ikaMs, ajatOlio) => {
    const ajat = ajatOlio || laskeKillCamAjat({});
    const t = Math.max(0, Number(ikaMs) || 0);
    if (t < ajat.shooterMs) {
      const laukausMs = ajat.ampujaTyyppi === 'replay' ? ajat.shooterMs - (ajat.ketju ? 0 : KC_UUSINTA_OSUMA_MS) : KC_AMPUJA_REKYYLI_MS;
      const osuus = ajat.shooterMs > 0 ? t / ajat.shooterMs : 1;
      return {
        vaihe: ajat.ampujaTyyppi || 'shooter',
        osuus,
        osunut: t >= laukausMs,
        ikaJalkeenMs: Math.max(0, t - laukausMs),
        kestoMs: ajat.kestoMs,
        valmis: false,
      };
    }
    const fMs = Number(ajat.finishMs) || 0;
    const fT = t - ajat.shooterMs;
    if (fT < fMs) {
      return {
        vaihe: 'finish_side',
        osuus: fMs > 0 ? fT / fMs : 1,
        osunut: false,
        ikaJalkeenMs: 0,
        kestoMs: ajat.kestoMs,
        valmis: false,
      };
    }
    const vT = fT - fMs;
    if (vT < ajat.victimMs) {
      const osunut = vT >= ajat.osumaMs;
      return {
        vaihe: 'victim',
        osuus: ajat.victimMs > 0 ? vT / ajat.victimMs : 1,
        osunut,
        ikaJalkeenMs: osunut ? vT - ajat.osumaMs : 0,
        kestoMs: ajat.kestoMs,
        valmis: false,
      };
    }
    const dT = vT - ajat.victimMs;
    return {
      vaihe: 'down',
      osuus: ajat.downMs > 0 ? Math.min(1, dT / ajat.downMs) : 1,
      osunut: true,
      ikaJalkeenMs: (ajat.victimMs > 0 ? Math.max(0, ajat.victimMs - ajat.osumaMs) : 0) + dT,
      kestoMs: ajat.kestoMs,
      valmis: t >= ajat.kestoMs,
    };
  };

  // Switches between live wide camera (a1) and start/lower-field close camera (a2).
  const valitseLiveKamera = (pelaajat) => {
    if (!Array.isArray(pelaajat) || !pelaajat.length) return KAMERAT[0];
    const kentalla = pelaajat.filter((p) => p && p.x >= 4 && p.x <= 36 && p.y >= 7 && p.y <= 55);
    if (!kentalla.length) return KAMERAT[0];
    const edessa = kentalla.some((p) => p.y < 28);
    if (edessa) return KAMERAT[0];
    const keskiY = kentalla.reduce((s, p) => s + p.y, 0) / kentalla.length;
    return keskiY >= 40 ? KAMERAT[1] : KAMERAT[0];
  };

  // Pick a single active player on the field for the live following close-up.
  // Priority: recently moved first, then players not hidden behind a ground guard, then leader (smallest y, closest to doll/finish).
  const onPeitossa = (p, esteet) => esteet.some((v) => {
    const dx = Math.round(v.x) - Math.round(p.x);
    const dy = Math.round(v.y) - Math.round(p.y);
    return dx >= 0 && dy >= 0 && dx <= 1 && dy <= 1 && dx + dy > 0;
  });
  const valitseSeurattava = (hahmot, liikeMuisti, nytMs = 0) => {
    if (!Array.isArray(hahmot) || !hahmot.length) return null;
    const kentalla = hahmot.filter((p) => {
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
      const makaa = p.makaa || (p.vis && p.vis._posture === 'lay');
      if (makaa) return false;
      return p.x >= 4 && p.x <= 36 && p.y >= 7 && p.y <= 55;
    });
    if (!kentalla.length) return null;
    let paras = null;
    let parasAktiivinen = false;
    let parasPeitossa = false;
    let parasY = Infinity;
    for (const p of kentalla) {
      const m = liikeMuisti && typeof liikeMuisti.get === 'function' ? liikeMuisti.get(p.id) : null;
      const aktiivinen = Boolean(
        p.liikkuiÄsken
        || (m && Number.isFinite(m.liikeMs) && (nytMs - m.liikeMs) <= LIVE_LIIKE_IKKUNA_MS)
      );
      const peitossa = Boolean(p.peitossa);
      if (
        !paras
        || (aktiivinen && !parasAktiivinen)
        || (aktiivinen === parasAktiivinen && (peitossa === parasPeitossa ? p.y < parasY : !peitossa))
      ) {
        paras = p;
        parasAktiivinen = aktiivinen;
        parasPeitossa = peitossa;
        parasY = p.y;
      }
    }
    return paras;
  };

  // Smooth dynamic framing for the doll-front camera so both leader and trailer fit.
  const laskeNukkeRajaus = (k, hahmot, nyky = null) => {
    const minZoom = Math.max(W / k.w, H / k.h);
    const maxZoom = minZoom * 4;
    const kentalla = (Array.isArray(hahmot) ? hahmot : []).filter((p) => {
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
      const makaa = p.makaa || (p.vis && p.vis._posture === 'lay');
      if (makaa) return false;
      return p.x >= 4 && p.x <= 36 && p.y >= 7 && p.y <= 55;
    });
    let tavoite;
    if (!kentalla.length) {
      tavoite = { fx: k.w / 2, fy: k.h / 2, zoom: minZoom };
    } else {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const p of kentalla) {
        const j = kuvaan(k, p.x, p.y, Number(p.z) || 0);
        const paa = kuvaan(k, p.x, p.y, (Number(p.z) || 0) + 2.6);
        if (j.w <= 0 || paa.w <= 0) continue;
        const padX = Math.max(24, j.koko * 34);
        minX = Math.min(minX, j.x - padX, paa.x - padX);
        maxX = Math.max(maxX, j.x + padX, paa.x + padX);
        minY = Math.min(minY, paa.y - padX * 0.6);
        maxY = Math.max(maxY, j.y + padX * 0.4);
      }
      if (!Number.isFinite(minX) || !Number.isFinite(maxX)) {
        tavoite = { fx: k.w / 2, fy: k.h / 2, zoom: minZoom };
      } else {
        const spanW = Math.max(120, (maxX - minX) * 1.16);
        const spanH = Math.max(90, (maxY - minY) * 1.18);
        const zoom = Math.max(minZoom, Math.min(maxZoom, Math.min(W / spanW, H / spanH)));
        tavoite = { fx: (minX + maxX) / 2, fy: (minY + maxY) / 2, zoom };
      }
    }
    if (!nyky) return tavoite;
    const alfa = 0.08;
    return {
      fx: nyky.fx + (tavoite.fx - nyky.fx) * alfa,
      fy: nyky.fy + (tavoite.fy - nyky.fy) * alfa,
      zoom: nyky.zoom + (tavoite.zoom - nyky.zoom) * alfa,
    };
  };

  // The side camera stands at the left end of the finish line: a player right at the lens fills the picture, and one
  // beside it is outside the picture. Those are never the subject.
  const MAALI_LAHIN = 4.5;
  const maaliKameranKuvassa = (p) => {
    const k = haeKamera('maali_sivu');
    if (Math.hypot(Number(p.x) - k.pos[0], Number(p.y) - k.pos[1]) < MAALI_LAHIN) return false;
    const r = kuvaan(k, p.x, p.y, 0);
    return r.w > 0 && r.x > 0 && r.x < k.w;
  };

  // Finish-line side camera moves in on the players near the line (owner 1.1.2027 02:28: far runners were tiny).
  // Those still running matter most: one who already stands in the goal next to the lens would keep the picture wide.
  const laskeMaaliRajaus = (k, hahmot, nyky = null) => {
    const lahella = (Array.isArray(hahmot) ? hahmot : []).filter((p) => p && onkoMaalinLahella(p.y) && Number(p.z || 0) < 7
      && maaliKameranKuvassa(p) && !p.makaa && !(p.vis && p.vis._posture === 'lay'));
    if (!lahella.length && nyky) return nyky; // everyone left the line: keep the picture until the next camera
    const juoksijat = lahella.filter((p) => p.y >= 9.5);
    return laskeNukkeRajaus(k, juoksijat.length ? juoksijat : lahella, nyky);
  };

  const pelaajaMaalinLahella = (hahmot) => (Array.isArray(hahmot) ? hahmot : []).some((p) => {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
    const makaa = p.makaa || (p.vis && p.vis._posture === 'lay');
    if (makaa) return false;
    return p.x >= 4 && p.x <= 36 && onkoMaalinLahella(p.y) && maaliKameranKuvassa(p);
  });

  // Standing players on the active field (excludes finish area y < 10, fallen, lounge, balcony guards).
  const onkoNukenKentalla = (p) => {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
    const makaa = p.makaa || (p.vis && p.vis._posture === 'lay');
    if (makaa) return false;
    if (Number(p.z) >= 7) return false;
    return p.x >= 4 && p.x <= 36 && p.y >= NUKKE_SILMAT_KENTTA_Y_MIN && p.y <= 55;
  };

  // Drawn in the doll's own view: nothing behind the finish line or right at the lens (would fill the screen with pixels).
  const nakyykoNukenSilmin = (p, etaisyys) => Boolean(p) && Number(p.y) >= NUKKE_SILMAT_KENTTA_Y_MIN && Number(etaisyys) >= 6;

  // Same line-of-sight rule as the game server: a player standing between the doll and a tile hides that tile.
  const NUKKE_SILMA = { x: 19, y: 5 };
  const peittaako = (este, x, y) => {
    const dx = x - NUKKE_SILMA.x, dy = y - NUKKE_SILMA.y;
    const matka = Math.hypot(dx, dy);
    if (matka < 1) return false;
    const ex = este.x - NUKKE_SILMA.x, ey = este.y - NUKKE_SILMA.y;
    const pitkin = (ex * dx + ey * dy) / matka;
    if (pitkin <= 0 || pitkin > matka - 0.5) return false;
    return Math.abs(ex * dy - ey * dx) / matka <= 0.8; // three tiles straight behind someone counts as hidden (owner 1.1.2027 02:59)
  };
  const onNukeltaSuojassa = (p, kohta, kentalla) => {
    const x = Math.round(kohta.x), y = Math.round(kohta.y);
    return kentalla.some((q) => q !== p && q.id !== p.id && peittaako({ x: Math.round(q.x), y: Math.round(q.y) }, x, y));
  };
  // Body direction 0-7, null when unknown. Turning on the spot counts as moving on the server, a head turn does not.
  const lueVartalonSuunta = (p) => {
    const d = p && p.o && typeof p.o.getDirection === 'function' ? p.o.getDirection() : null;
    const aste = d ? Number(d.x) : NaN;
    return Number.isFinite(aste) ? ((Math.round(aste / 45) % 8) + 8) % 8 : null;
  };
  // Dancing, waving, signs etc. count as moving, exactly like on the server. Expression 5 is the idle pose.
  const onEleKesken = (p) => {
    const vis = p && p.vis;
    if (!vis) return false;
    const ele = Number(vis._expression) || 0;
    return Number(vis._dance) > 0 || (ele > 0 && ele !== 5) || (vis._sign !== null && vis._sign !== undefined && Number(vis._sign) >= 0);
  };

  // Pure doll-eyes motion detector and lock-on queue.
  // Movement is compared against each player's position when the 500 ms grace period ended.
  const lueEleAvain = (p) => {
    const vis = p && p.vis;
    if (!vis) return '0|0|';
    const d = Number(vis._dance) || 0;
    const ex = Number(vis._expression) || 0;
    const sg = vis._sign !== null && vis._sign !== undefined ? String(vis._sign) : '';
    return d + '|' + ex + '|' + sg;
  };
  const EI_PLACEHOLDER = () => false;
  const ON_PLACEHOLDER = () => true;
  const kopioiToiminto = (t) => {
    if (!t || typeof t !== 'object') return t;
    if (t.constructor && t.constructor !== Object) {
      try { return new t.constructor(t.actionType, t.actionParameter, t.startFrame); } catch (err) {}
    }
    return { actionType: t.actionType, actionParameter: t.actionParameter, startFrame: t.startFrame };
  };
  const samatToiminnot = (a, b) => {
    if (a === b) return true;
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      const x = a[i], y = b[i];
      if (!x || !y) { if (x !== y) return false; continue; }
      if (x.actionType !== y.actionType || x.actionParameter !== y.actionParameter || x.startFrame !== y.startFrame || x.constructor !== y.constructor) return false;
    }
    return true;
  };
  // Animation phase of a character from its real movement and the clock. The room's own frame counter is not used:
  // it restarts on every posture change and stands still for characters the room does not draw.
  const askelVaiheet = new WeakMap(); // live vis -> phase, null = standing still
  const lueAskel = (vis) => {
    if (!vis) return null;
    if (vis._askel !== undefined) return vis._askel;
    const v = askelVaiheet.get(vis);
    return v === undefined ? null : v;
  };
  const luoAskelKello = () => {
    const map = new Map();
    const paivita = (p, nytMs = 0) => {
      const nyt = Number(nytMs) || 0;
      const vis = p.vis || {};
      let q = map.get(p.id);
      if (!q) { map.set(p.id, (q = { x: p.x, y: p.y, liikeMs: -Infinity, alkuMs: nyt })); }
      const matka = Math.hypot(p.x - q.x, p.y - q.y);
      if (matka > 1e-3) {
        if (matka < 3) {
          if (nyt - q.liikeMs > ASKEL_TAUKO_MV_MS) q.alkuMs = nyt;
          q.liikeMs = nyt;
        } else q.liikeMs = -Infinity; // teleport
        q.x = p.x;
        q.y = p.y;
      }
      if (vis._posture === 'lay' || vis._posture === 'sit') return null;
      if (nyt - q.liikeMs < (vis._posture === 'mv' ? ASKEL_TAUKO_MV_MS : ASKEL_TAUKO_MS)) return Math.floor((nyt - q.alkuMs) / ASKEL_KUVA_MS) % KAVELY;
      return onEleKesken(p) ? Math.floor(nyt / ELE_KUVA_MS) % ELE_KUVIA : null;
    };
    return { paivita, siivoa: (idt) => { for (const id of [...map.keys()]) if (!idt.has(id)) map.delete(id); }, nollaa: () => map.clear() };
  };
  // Walking = the position really changes, whatever posture the room happens to report.
  const onKavely = (vis) => lueAskel(vis) !== null && !onEleKesken({ vis });

  // Shallow pose snapshot reusing unchanged _actions array (and whole object) for cache hits.
  const kopioiAsento = (vis, edellinen = null) => {
    if (!vis) return null;
    const a = vis._avatarImage;
    const edA = edellinen && edellinen._avatarImage;
    const ph = Boolean(a && a.isPlaceholder && a.isPlaceholder());
    const samaA = (!a && !edA) || (
      a && edA
      && a._mainDirection === edA._mainDirection
      && a._headDirection === edA._headDirection
      && a._frameCounter === edA._frameCounter
      && ph === Boolean(edA.isPlaceholder && edA.isPlaceholder())
      && (Array.isArray(a._actions) ? samatToiminnot(edA._actions, a._actions) : edA._actions === null)
    );
    if (
      samaA && edellinen
      && vis._figure === edellinen._figure
      && vis._gender === edellinen._gender
      && vis._data === edellinen._data
      && vis._posture === edellinen._posture
      && vis._postureOffset === edellinen._postureOffset
      && vis._expression === edellinen._expression
      && vis._dance === edellinen._dance
      && vis._sign === edellinen._sign
      && lueAskel(vis) === edellinen._askel
    ) {
      return edellinen;
    }
    let avatarKorvike = null;
    if (a) {
      const toiminnot = Array.isArray(a._actions)
        ? (edA && samatToiminnot(edA._actions, a._actions) ? edA._actions : a._actions.map(kopioiToiminto))
        : null;
      avatarKorvike = {
        _actions: toiminnot,
        _mainDirection: a._mainDirection,
        _headDirection: a._headDirection,
        _frameCounter: a._frameCounter,
        isPlaceholder: ph ? ON_PLACEHOLDER : EI_PLACEHOLDER,
      };
    }
    return {
      _figure: vis._figure,
      _gender: vis._gender,
      _data: vis._data,
      _posture: vis._posture,
      _postureOffset: vis._postureOffset,
      _expression: vis._expression,
      _dance: vis._dance,
      _sign: vis._sign,
      _askel: lueAskel(vis),
      _avatarImage: avatarKorvike,
    };
  };

  // Rolling sample buffer per player over the last ikkunaMs milliseconds.
  const luoLiikeHistoria = (ikkunaMs = TOISTO_HISTORIA_MS) => {
    const map = new Map();
    const lisaa = (hahmot, nytMs = 0) => {
      const nyt = Number(nytMs) || 0;
      const raja = nyt - ikkunaMs;
      const nakyvat = new Set();
      const lista = Array.isArray(hahmot) ? hahmot : [];
      for (const p of lista) {
        if (!p || p.id == null || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
        nakyvat.add(p.id);
        let arr = map.get(p.id);
        if (!arr) { arr = []; map.set(p.id, arr); }
        const ed = arr.length ? arr[arr.length - 1] : null;
        const asento = kopioiAsento(p.vis, ed ? ed.asento : null);
        const z = Number(p.z) || 0;
        if (ed && ed.t === nyt) {
          ed.x = p.x; ed.y = p.y; ed.z = z; ed.asento = asento;
        } else {
          arr.push({ t: nyt, x: p.x, y: p.y, z, asento });
        }
        // Keep the last sample at or before the cutoff so start interpolation stays valid.
        let poista = 0;
        while (poista + 1 < arr.length && arr[poista + 1].t <= raja) poista++;
        if (poista > 0) arr.splice(0, poista);
      }
      for (const id of [...map.keys()]) {
        if (!nakyvat.has(id)) map.delete(id);
      }
    };
    const hae = (id) => (map.get(id) || []).slice();
    const haeAlkaen = (id, alkaenMs) => {
      const arr = map.get(id);
      if (!arr || !arr.length) return [];
      let idx = 0;
      for (let i = 0; i < arr.length; i++) {
        if (arr[i].t <= alkaenMs) idx = i;
        else break;
      }
      return arr.slice(idx);
    };
    const nollaa = () => { map.clear(); };
    return { lisaa, hae, haeAlkaen, nollaa, koko: () => map.size };
  };

  // Interpolates position linearly between samples; pose comes from the earlier sample.
  // Uhrin liike laukauksen hetkellä: kävely, ele, istuminen tai makaaminen näkyy kill camissa (omistaja 1.1.2027 19:41).
  // Kaatuminen itse voi ehtiä viimeisiin näytteisiin: ne jätetään pois, ellei uhri maannut jo ennestään.
  const uhrinLiike = (naytteet, nytMs) => {
    const lista = (Array.isArray(naytteet) ? naytteet : []).filter((n) => n && n.asento && n.t <= nytMs);
    const makaa = (n) => n.asento._posture === 'lay';
    if (lista.some((n) => !makaa(n))) while (lista.length && makaa(lista[lista.length - 1])) lista.pop();
    if (!lista.length) return null;
    const viim = lista[lista.length - 1];
    const tuoreet = lista.filter((n) => n.t >= viim.t - LIIKE_TUORE_MS);
    const liikkui = tuoreet.some((n) => Math.hypot(n.x - viim.x, n.y - viim.y) > 0.05);
    const matala = makaa(viim) || viim.asento._posture === 'sit';
    if (!liikkui && !matala && !onEleKesken({ vis: viim.asento })) return null;
    return { naytteet: lista, loppuMs: viim.t, kokovartalo: liikkui || matala || Number(viim.asento._dance) > 0 };
  };

  const nayteHetkella = (naytteet, tMs) => {
    if (!Array.isArray(naytteet) || !naytteet.length) return null;
    const t = Number(tMs) || 0;
    const eka = naytteet[0];
    if (naytteet.length === 1 || t <= eka.t) return { x: eka.x, y: eka.y, z: eka.z, asento: eka.asento };
    const viim = naytteet[naytteet.length - 1];
    if (t >= viim.t) return { x: viim.x, y: viim.y, z: viim.z, asento: viim.asento };
    for (let i = 1; i < naytteet.length; i++) {
      const a = naytteet[i - 1], b = naytteet[i];
      if (t <= b.t) {
        const vali = b.t - a.t;
        const u = vali > 0 ? Math.max(0, Math.min(1, (t - a.t) / vali)) : 1;
        return {
          x: a.x + (b.x - a.x) * u,
          y: a.y + (b.y - a.y) * u,
          z: a.z + (b.z - a.z) * u,
          asento: u >= 1 ? b.asento : a.asento,
        };
      }
    }
    return { x: viim.x, y: viim.y, z: viim.z, asento: viim.asento };
  };

  // Pure: fixed camera for a replayed movement. The whole path fits between the top and the bar, feet included,
  // so the player crosses the picture while the camera stands still.
  const laskeToistoKamera = (k, patka, muut = [], kasvu = 1) => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, koko = 0;
    for (const n of patka ? [patka, ...muut].flatMap((c) => c.naytteet) : []) {
      const j = kuvaan(k, n.x, n.y, n.z);
      if (j.w <= 1e-5) continue;
      const h = HAHMO_PX * j.koko * kasvu;
      x0 = Math.min(x0, j.x - h * 0.35);
      x1 = Math.max(x1, j.x + h * 0.35);
      y0 = Math.min(y0, j.y - h * 1.08);
      y1 = Math.max(y1, j.y);
      koko = Math.max(koko, h);
    }
    if (!koko) return null;
    const ala = H - NUKKE_SILMAT_PALKKI - TOISTO_JALKAVARA;
    const zoom = Math.max(W / k.w, H / k.h, Math.min(6, TOISTO_HAHMO_PX / Math.max(24, koko), (ala - 12) / (y1 - y0), (W - 40) / (x1 - x0)));
    // A wide group leaves the players small, whatever the crop: they are drawn larger instead.
    if (muut.length && kasvu === 1 && koko * zoom < RYHMA_HAHMO_PX) return laskeToistoKamera(k, patka, muut, Math.min(RYHMA_KASVU_MAX, RYHMA_HAHMO_PX / (koko * zoom)));
    return {
      tyhja: false,
      lukittu: true,
      fx: Math.max(-k.w, Math.min(2 * k.w, (x0 + x1) / 2)),
      fy: Math.max(0, Math.min(k.h + LAITA_ALA_PX, y1 - (ala - H / 2) / zoom)),
      zoom,
      kasvu,
      kohdeId: patka.id,
    };
  };

  // Pure: whoever stands in front of the replayed player turns see-through, otherwise the bar shows people standing still.
  const himmennaEdesta = (piirrettavat, id, paitsi = null) => {
    const kohde = id === null ? null : piirrettavat.find((p) => p.id === id);
    if (!kohde) return piirrettavat;
    const a = kohde.pala;
    for (const p of piirrettavat) {
      const b = p.pala;
      if (p === kohde || p.etaisyys > kohde.etaisyys || (paitsi && paitsi.has(p.id))) continue;
      if (b.ax < a.ax + a.aw && b.ax + b.aw > a.ax && b.ay < a.ay + a.ah && b.ay + b.ah > a.ay) p.alpha = Math.min(p.alpha, TOISTO_EDESSA_ALFA);
    }
    return piirrettavat;
  };

  // A turn or a shuffle of less than half a tile. A gesture lasts long enough to be seen once.
  const onLyhytLiike = (clip) => {
    const a = clip.naytteet[0];
    return !clip.ele && clip.naytteet.every((n) => Math.hypot(n.x - a.x, n.y - a.y) < TOISTO_LYHYT_MATKA);
  };

  // Slow motion only during the movement: one step takes 0.4 s in the room, too short to read next to the bar.
  const toistoNopeus = (clip, toistoMs) => {
    if (toistoMs < clip.tunnistusMs || toistoMs >= clip.muuttuiMs) return 1;
    const kesto = clip.tallennetaan ? Math.max(500, clip.muuttuiMs - clip.tunnistusMs) : clip.muuttuiMs - clip.tunnistusMs;
    return Math.max(TOISTO_HIDASTUS_MIN, Math.min(1, kesto / TOISTO_LIIKE_MIN_MS));
  };

  // Pure movement clip recorder and replay queue for doll_eyes.
  // Samaan kuvaan mahtuvat ne, joiden reitit ovat vierekkäin korkeintaan taustakuvan levyiset: aivan maalin edessä laidat jäävät ulos.
  const RYHMA_LEVEYS = 1180;
  const RYHMA_LEVEYS_HAHMOINA = 3.5; // wider than this and the players are too small to recognise: the rest get a picture of their own
  const mahtuvatKuvaan = (patkat) => {
    const k = haeKamera('nukke_taka');
    let x0 = Infinity, x1 = -Infinity, koko = 0;
    for (const c of patkat) for (const n of c.naytteet) {
      const j = kuvaan(k, n.x, n.y, 0), h = HAHMO_PX * j.koko * 0.35;
      x0 = Math.min(x0, j.x - h);
      x1 = Math.max(x1, j.x + h);
      koko = Math.max(koko, h / 0.35);
    }
    return x1 - x0 <= Math.min(RYHMA_LEVEYS, RYHMA_LEVEYS_HAHMOINA * koko);
  };
  const luoLiikeToisto = () => {
    const historia = luoLiikeHistoria();
    const patkat = new Map();
    const naytetyt = new Set(); // whose movement has been shown in red since the doll turned
    const merkityt = new Set(); // seen in red at least once: red until shot, never green again
    const jono = [];
    let katsoo = false;
    let kaantoMs = 0;
    let aktiivinenId = null;
    const samaanSkannaukseen = new Set(); // did not fit in the same picture: shown right after it, without green players in between
    const ryhma = new Set(); // the others shown in red together with the active one
    let edellinenId = null;
    let edellinenAlkuMs = 0;
    let toistoMs = null;
    let perilla = false;
    let odotusAlkuMs = 0;
    let pitoAlkuMs = null;
    let viimToistoKutsuMs = null;
    let keskeytyi = false;

    const nollaa = () => {
      historia.nollaa();
      patkat.clear();
      naytetyt.clear();
      merkityt.clear();
      ryhma.clear();
      samaanSkannaukseen.clear();
      jono.length = 0;
      katsoo = false;
      kaantoMs = 0;
      aktiivinenId = null;
      edellinenId = null;
      toistoMs = null;
      perilla = false;
      odotusAlkuMs = 0;
      pitoAlkuMs = null;
      viimToistoKutsuMs = null;
      keskeytyi = false;
    };

    const keskeyta = () => {
      if (aktiivinenId !== null) keskeytyi = true;
      viimToistoKutsuMs = null;
    };

    const aloitaAktiivinen = (id, nyt) => {
      const clip = patkat.get(id);
      ryhma.clear();
      const kuvassa = clip ? [clip] : [];
      samaanSkannaukseen.delete(id);
      for (const q of jono) {
        if (q === id || !patkat.has(q)) continue;
        if (mahtuvatKuvaan([...kuvassa, patkat.get(q)])) { kuvassa.push(patkat.get(q)); ryhma.add(q); samaanSkannaukseen.delete(q); } // they leave the queue when they have been shown
        else samaanSkannaukseen.add(q);
      }
      aktiivinenId = id;
      toistoMs = clip ? clip.alkuMs : null;
      perilla = false;
      odotusAlkuMs = nyt;
      pitoAlkuMs = null;
    };

    const syota = (hahmot, nytMs = 0, nukkeKatsoo = false, liikkujat = []) => {
      const nyt = Number(nytMs) || 0;
      if (!nukkeKatsoo) {
        if (katsoo) nollaa();
        return;
      }
      if (!katsoo) {
        nollaa();
        katsoo = true;
        kaantoMs = nyt;
      }
      historia.lisaa(hahmot, nyt);
      const kentalla = (Array.isArray(hahmot) ? hahmot : []).filter(onkoNukenKentalla);
      const kenttaMap = new Map();
      for (const p of kentalla) if (p.id != null) kenttaMap.set(p.id, p);

      // Start a clip once per detected mover (first movement only).
      for (const id of Array.isArray(liikkujat) ? liikkujat : []) {
        if (patkat.has(id)) continue;
        const p = kenttaMap.get(id);
        let naytteet = historia.haeAlkaen(id, nyt - TOISTO_ENNEN_MS);
        if (!naytteet.length && p) {
          naytteet = [{ t: nyt, x: p.x, y: p.y, z: Number(p.z) || 0, asento: kopioiAsento(p.vis, null) }];
        }
        if (!naytteet.length) continue;
        const viim = naytteet[naytteet.length - 1];
        const clip = {
          id,
          tunnistusMs: nyt,
          alkuMs: naytteet[0].t,
          naytteet,
          muuttuiMs: nyt,
          viimX: p ? p.x : viim.x,
          viimY: p ? p.y : viim.y,
          viimZ: p ? (Number(p.z) || 0) : viim.z,
          viimSuunta: p ? lueVartalonSuunta(p) : null,
          viimEle: p ? lueEleAvain(p) : '0|0|',
          tallennetaan: true,
          liikeLoppuMs: null,
          ele: Boolean(p && onEleKesken(p)),
          elava: null, // what the player does right now, also after the clip has ended
          elavaMuuttuiMs: nyt,
        };
        patkat.set(id, clip);
        jono.push(id);
      }

      // Continue recording active clips until idle or max movement duration.
      for (const clip of patkat.values()) {
        const p = kenttaMap.get(clip.id);
        if (p) {
          const elava = [p.x, p.y, Number(p.z) || 0, lueVartalonSuunta(p), lueEleAvain(p)].join('|');
          if ((clip.elava !== null && elava !== clip.elava) || onEleKesken(p)) clip.elavaMuuttuiMs = nyt;
          clip.elava = elava;
        }
        if (!clip.tallennetaan) continue;
        if (!p) {
          clip.tallennetaan = false;
          clip.liikeLoppuMs = clip.naytteet[clip.naytteet.length - 1].t;
          continue;
        }
        const z = Number(p.z) || 0;
        const suunta = lueVartalonSuunta(p);
        const ele = lueEleAvain(p);
        const muuttui = Math.hypot(p.x - clip.viimX, p.y - clip.viimY) > 1e-4
          || Math.abs(z - clip.viimZ) > 1e-4
          || suunta !== clip.viimSuunta
          || ele !== clip.viimEle
          || onEleKesken(p);
        if (muuttui) {
          clip.viimX = p.x;
          clip.viimY = p.y;
          clip.viimZ = z;
          clip.viimSuunta = suunta;
          clip.viimEle = ele;
          clip.muuttuiMs = nyt;
        }
        const ed = clip.naytteet[clip.naytteet.length - 1];
        const asento = kopioiAsento(p.vis, ed ? ed.asento : null);
        if (ed && ed.t === nyt) {
          ed.x = p.x; ed.y = p.y; ed.z = z; ed.asento = asento;
        } else {
          clip.naytteet.push({ t: nyt, x: p.x, y: p.y, z, asento });
        }
        if (nyt - clip.muuttuiMs >= TOISTO_LOPPU_MS || nyt - clip.tunnistusMs >= TOISTO_LIIKE_MAX_MS) {
          clip.tallennetaan = false;
          clip.liikeLoppuMs = nyt;
        }
      }
    };

    // The others in the picture are shown at the same moment as the replayed player, so everyone who moved then moves.
    const muuHetkella = (id) => {
      if (aktiivinenId === null || id === aktiivinenId || toistoMs === null) return null;
      const clip = patkat.get(id);
      return clip && (ryhma.has(id) || toistoMs <= clip.naytteet[clip.naytteet.length - 1].t) ? clip : null;
    };
    // Everyone in the group starts from the beginning of their own movement at the same moment.
    const omaAika = (clip) => {
      const akt = patkat.get(aktiivinenId);
      return ryhma.has(clip.id) && akt ? clip.alkuMs + (toistoMs - akt.alkuMs) : toistoMs;
    };
    const ryhmaValmis = () => [...ryhma].every((id) => {
      const clip = patkat.get(id);
      return !clip || (!clip.tallennetaan && omaAika(clip) >= clip.muuttuiMs + palkinKesto(clip));
    });
    const palkinKesto = (clip) => (onLyhytLiike(clip) ? TOISTO_PALKKI_LYHYT_MS : TOISTO_PALKKI_MS);
    // Everyone whose movement is visible right now, not only the player the camera follows (owner 1.1.2027 01:09).
    const haePunaiset = (kenttaIds, nyt, aktiivinenPunainen) => {
      const lista = aktiivinenPunainen ? [aktiivinenId] : [];
      for (const clip of patkat.values()) {
        if ((clip.id === aktiivinenId && aktiivinenPunainen) || !kenttaIds.has(clip.id)) continue;
        if (merkityt.has(clip.id)) { lista.push(clip.id); continue; }
        if (clip.id === aktiivinenId || clip.id === edellinenId) continue;
        const toistossa = muuHetkella(clip.id);
        const liikkuu = toistossa
          ? perilla && omaAika(clip) >= clip.tunnistusMs && (omaAika(clip) <= clip.muuttuiMs + palkinKesto(clip) || ryhma.has(clip.id))
          : nyt - clip.elavaMuuttuiMs <= palkinKesto(clip);
        if (liikkuu) lista.push(clip.id);
      }
      for (const id of lista) merkityt.add(id);
      return lista;
    };

    const rakennaHahmot = (hahmot) => {
      const lista = Array.isArray(hahmot) ? hahmot : [];
      if (aktiivinenId === null && edellinenId === null) return lista;
      const aktClip = aktiivinenId !== null ? patkat.get(aktiivinenId) : null;
      const edClip = edellinenId !== null && edellinenId !== aktiivinenId ? patkat.get(edellinenId) : null;
      const aktNayte = aktClip ? nayteHetkella(aktClip.naytteet, toistoMs === null ? aktClip.alkuMs : toistoMs) : null;
      const edViim = edClip && edClip.naytteet.length ? edClip.naytteet[edClip.naytteet.length - 1] : null;
      if (!aktNayte && !edViim) return lista;
      return lista.map((q) => {
        if (!q) return q;
        if (aktNayte && q.id === aktiivinenId) {
          return Object.assign({}, q, { x: aktNayte.x, y: aktNayte.y, z: aktNayte.z, vis: aktNayte.asento || q.vis });
        }
        if (edViim && q.id === edellinenId) {
          return Object.assign({}, q, { x: edViim.x, y: edViim.y, z: edViim.z, vis: edViim.asento || q.vis });
        }
        const muu = onkoNukenKentalla(q) ? muuHetkella(q.id) : null;
        const n = muu ? nayteHetkella(muu.naytteet, omaAika(muu)) : null;
        return n ? Object.assign({}, q, { x: n.x, y: n.y, z: n.z, vis: n.asento || q.vis }) : q;
      });
    };

    // Peek active target and substituted list without advancing replay clock.
    const haeKohde = (hahmot, pida = false) => {
      const kenttaIds = new Set((Array.isArray(hahmot) ? hahmot : []).filter(onkoNukenKentalla).map((p) => p.id));
      let kohdeId = aktiivinenId;
      if (kohdeId !== null && !kenttaIds.has(kohdeId)) kohdeId = null;
      if (kohdeId === null && !pida) {
        kohdeId = jono.find((id) => kenttaIds.has(id)) ?? null;
      }
      if (kohdeId === aktiivinenId) {
        return { aktiivinenId: kohdeId, hahmot: rakennaHahmot(hahmot) };
      }
      if (kohdeId === null) return { aktiivinenId: null, hahmot: Array.isArray(hahmot) ? hahmot : [] };
      const clip = patkat.get(kohdeId);
      const nayte = clip ? nayteHetkella(clip.naytteet, clip.alkuMs) : null;
      if (!nayte) return { aktiivinenId: kohdeId, hahmot: Array.isArray(hahmot) ? hahmot : [] };
      const edClip = edellinenId !== null && edellinenId !== kohdeId ? patkat.get(edellinenId) : null;
      const edViim = edClip && edClip.naytteet.length ? edClip.naytteet[edClip.naytteet.length - 1] : null;
      const lista = (Array.isArray(hahmot) ? hahmot : []).map((q) => {
        if (!q) return q;
        if (q.id === kohdeId) return Object.assign({}, q, { x: nayte.x, y: nayte.y, z: nayte.z, vis: nayte.asento || q.vis });
        if (edViim && q.id === edellinenId) return Object.assign({}, q, { x: edViim.x, y: edViim.y, z: edViim.z, vis: edViim.asento || q.vis });
        return q;
      });
      return { aktiivinenId: kohdeId, hahmot: lista };
    };

    const paivitaToisto = (hahmot, nytMs = 0, kameraPerilla = false, pida = false) => {
      const nyt = Number(nytMs) || 0;
      const dt = viimToistoKutsuMs === null ? 0 : Math.max(0, nyt - viimToistoKutsuMs);
      viimToistoKutsuMs = nyt;
      const kenttaIds = new Set((Array.isArray(hahmot) ? hahmot : []).filter(onkoNukenKentalla).map((p) => p.id));

      if (keskeytyi) {
        keskeytyi = false;
        if (aktiivinenId !== null && kenttaIds.has(aktiivinenId) && patkat.has(aktiivinenId)) {
          aloitaAktiivinen(aktiivinenId, nyt);
        } else {
          aktiivinenId = null;
          toistoMs = null;
          perilla = false;
          pitoAlkuMs = null;
        }
      }

      if (aktiivinenId !== null && !kenttaIds.has(aktiivinenId)) {
        aktiivinenId = null;
        toistoMs = null;
        perilla = false;
        pitoAlkuMs = null;
      }
      for (let i = jono.length - 1; i >= 0; i--) {
        if (!kenttaIds.has(jono[i])) jono.splice(i, 1);
      }

      // The previous target stays in its last pose only while the camera leaves it, never after it is shot.
      if (edellinenId !== null && (!kenttaIds.has(edellinenId) || nyt - edellinenAlkuMs >= (aktiivinenId === null ? VILKUILU_LIIKE_MS : TOISTO_KAMERA_TIMEOUT_MS))) edellinenId = null;

      if (aktiivinenId === null && jono.length && !pida) {
        aloitaAktiivinen(jono.shift(), nyt);
      }

      if (aktiivinenId === null) {
        return {
          aktiivinenId: null,
          toistoMs: null,
    toistoMatka: null,
          alkuMs: null,
          perilla: false,
          naytaPalkki: false,
          punaiset: haePunaiset(kenttaIds, nyt, false),
          jonossa: jono.length,
        };
      }

      const clip = patkat.get(aktiivinenId);
      if (!perilla && (kameraPerilla || nyt - odotusAlkuMs >= TOISTO_KAMERA_TIMEOUT_MS)) {
        perilla = true;
        edellinenId = null;
      }

      const viimT = clip.naytteet[clip.naytteet.length - 1].t;
      if (!perilla) {
        toistoMs = clip.alkuMs;
      } else {
        toistoMs = Math.min(ryhma.size ? Infinity : viimT, (toistoMs === null ? clip.alkuMs : toistoMs) + dt * toistoNopeus(clip, toistoMs === null ? clip.alkuMs : toistoMs));
      }

      const palkkiMs = palkinKesto(clip);
      // Bar and red outline belong to the movement itself, not to the pose after it.
      const punainen = perilla && toistoMs >= clip.tunnistusMs && (ryhma.size > 0 || toistoMs + (pitoAlkuMs === null ? 0 : nyt - pitoAlkuMs) <= clip.muuttuiMs + palkkiMs);

      if (!clip.tallennetaan && perilla && toistoMs >= viimT) {
        if (pitoAlkuMs === null) pitoAlkuMs = nyt;
        const pitoKesto = Math.max(0, palkkiMs - (viimT - clip.muuttuiMs));
        // Once only: a turn shown twice looked like turning back and forth (owner 1.1.2027 02:38).
        if (nyt - pitoAlkuMs >= pitoKesto && ryhmaValmis()) {
          naytetyt.add(aktiivinenId);
          for (const id of ryhma) {
            naytetyt.add(id);
            if (jono.includes(id)) jono.splice(jono.indexOf(id), 1);
          }
          ryhma.clear();
          edellinenId = aktiivinenId;
          edellinenAlkuMs = nyt;
          aktiivinenId = null; // the next one starts after the eye has passed the green players on the way
          toistoMs = null;
          perilla = false;
          pitoAlkuMs = null;
        }
      }

      const aktClip = aktiivinenId !== null ? patkat.get(aktiivinenId) : null;
      return {
        aktiivinenId,
        toistoMs: aktiivinenId !== null ? toistoMs : null,
        alkuMs: aktClip ? aktClip.alkuMs : null,
        perilla: aktiivinenId !== null ? perilla : false,
        naytaPalkki: Boolean(aktClip && perilla && punainen),
        punaiset: haePunaiset(kenttaIds, nyt, Boolean(aktClip && perilla && punainen)),
        jonossa: jono.length,
      };
    };

    // Kenen vuoro on seuraavaksi: null, kun joku on jo kuvassa tai jono on tyhjä.
    const seuraava = (hahmot) => {
      if (aktiivinenId !== null) return null;
      const kentalla = new Set((Array.isArray(hahmot) ? hahmot : []).filter(onkoNukenKentalla).map((p) => p.id));
      return jono.find((id) => kentalla.has(id)) ?? null;
    };
    // Ammuttu, jota ei ole vielä näytetty punaisena: hänen uusintansa odottaa, ja hän on seuraavana vuorossa.
    const odottaaPunaista = (id) => patkat.has(id) && !naytetyt.has(id) && (id === aktiivinenId || jono.includes(id));
    const nosta = (id) => {
      const i = jono.indexOf(id);
      if (i > 0) jono.unshift(jono.splice(i, 1)[0]);
    };
    // Ammuttu makaa jo huoneessa, mutta kuvassa hän on vielä siinä asennossa, jossa jäi kiinni.
    const elavana = (hahmot, idt) => (!idt.length || !Array.isArray(hahmot) ? hahmot : hahmot.map((q) => {
      const clip = q && idt.includes(q.id) ? patkat.get(q.id) : null;
      if (!clip || onkoNukenKentalla(q)) return q;
      const n = clip.naytteet[clip.naytteet.length - 1];
      return Object.assign({}, q, { x: n.x, y: n.y, z: n.z, vis: n.asento || q.vis, makaa: false });
    }));

    const haeTila = () => ({
      katsoo,
      naytetyt: [...naytetyt],
      aktiivinenId,
      edellinenId,
      toistoMs,
      jonossa: jono.slice(),
      patkia: patkat.size,
      historiaKoko: historia.koko(),
    });

    return { syota, seuraava, odottaaPunaista, nosta, elavana, paivitaToisto, rakennaHahmot, haeKohde, keskeyta, nollaa, haeTila, haeHistoria: () => historia, haePatka: (id) => patkat.get(id) || null, suoraan: (id) => samaanSkannaukseen.has(id), haeRyhma: () => [...ryhma].map((id) => patkat.get(id)).filter(Boolean) };
  };

  // The server judges a player by the tile, so the tail of a step that changed tile during the grace period is not
  // movement (owner 1.1.2027 02:31: red on the TV but never shot). Leaving the tile is, from its first moment.
  const vaihtoiPaikkaa = (p, base) => {
    if (Math.hypot(p.x - base.x, p.y - base.y) <= NUKKE_SILMAT_LIIKE_RAJA) return false;
    const rx = Math.round(p.x), ry = Math.round(p.y);
    if (rx !== Math.round(base.x) || ry !== Math.round(base.y)) return true;
    return Math.hypot(p.x - rx, p.y - ry) >= Math.hypot(base.x - rx, base.y - ry);
  };

  const luoNukkeSilmat = () => {
    let katsoo = false;
    let kaantoMs = 0;
    let armoValmis = false;
    const vertailu = new Map();
    const liikkujat = [];
    const liikkujatSet = new Set();
    const naytetytSet = new Set();
    let lukittuId = null;
    let lukkoAlkuMs = 0;

    const nollaa = () => {
      katsoo = false;
      kaantoMs = 0;
      armoValmis = false;
      vertailu.clear();
      liikkujat.length = 0;
      liikkujatSet.clear();
      naytetytSet.clear();
      lukittuId = null;
      lukkoAlkuMs = 0;
    };

    const paivita = (hahmot, nytMs = 0, nukkeKatsoo = false) => {
      const nyt = Number(nytMs) || 0;
      if (!nukkeKatsoo) {
        if (katsoo) nollaa();
        return { aktiivinen: false, armo: false, lukittuId: null, liikkujat: [] };
      }
      if (!katsoo) {
        nollaa();
        katsoo = true;
        kaantoMs = nyt;
      }

      const kentalla = (Array.isArray(hahmot) ? hahmot : []).filter(onkoNukenKentalla);
      const kenttaIds = new Set(kentalla.map((p) => p.id));
      for (const id of [...vertailu.keys()]) {
        if (!kenttaIds.has(id)) vertailu.delete(id);
      }

      if (nyt - kaantoMs < ARMO_MS) {
        return { aktiivinen: true, armo: true, lukittuId: null, liikkujat: [] };
      }

      if (!armoValmis) {
        // Snapshot positions at the end of grace period so pre-turn steps gliding in do not lock.
        vertailu.clear();
        for (const p of kentalla) {
          if (p.id != null) vertailu.set(p.id, { x: p.x, y: p.y, d: lueVartalonSuunta(p) });
        }
        armoValmis = true;
      } else {
        for (const p of kentalla) {
          if (p.id == null || liikkujatSet.has(p.id)) continue;
          const base = vertailu.get(p.id);
          if (!base) {
            vertailu.set(p.id, { x: p.x, y: p.y, d: lueVartalonSuunta(p) });
          } else if (vaihtoiPaikkaa(p, base) || lueVartalonSuunta(p) !== base.d) {
            // Both ends of the step have to be hidden, otherwise the doll sees it.
            const nakyy = !onNukeltaSuojassa(p, p, kentalla) || !onNukeltaSuojassa(p, base, kentalla);
            base.x = p.x;
            base.y = p.y;
            base.d = lueVartalonSuunta(p);
            if (nakyy) {
              liikkujat.push(p.id);
              liikkujatSet.add(p.id);
            }
          } else if (Math.hypot(p.x - base.x, p.y - base.y) > NUKKE_SILMAT_LIIKE_RAJA) {
            base.x = p.x; // arriving at the tile
            base.y = p.y;
          }
        }
      }
      for (const p of kentalla) {
        if (p.id == null || liikkujatSet.has(p.id) || !onEleKesken(p) || onNukeltaSuojassa(p, p, kentalla)) continue;
        liikkujat.push(p.id);
        liikkujatSet.add(p.id);
      }

      if (lukittuId !== null) {
        if (!kenttaIds.has(lukittuId)) {
          lukittuId = null;
        } else if (nyt - lukkoAlkuMs >= NUKKE_SILMAT_LUKKO_MS) {
          naytetytSet.add(lukittuId);
          lukittuId = null;
        }
      }
      if (lukittuId === null) {
        const seuraava = liikkujat.find((id) => kenttaIds.has(id) && !naytetytSet.has(id));
        if (seuraava !== undefined) {
          lukittuId = seuraava;
          lukkoAlkuMs = nyt;
        }
      }

      return {
        aktiivinen: true,
        armo: false,
        lukittuId,
        liikkujat: liikkujat.slice(),
      };
    };

    // The server's verdict: near the end of the grace period its clock and this browser's differ by the network delay.
    const merkitse = (id) => {
      if (!katsoo || id == null || liikkujatSet.has(id)) return false;
      liikkujat.push(id);
      liikkujatSet.add(id);
      return true;
    };

    return {
      paivita,
      merkitse,
      nollaa,
      onLiikkuja: (id) => liikkujatSet.has(id),
      haeTila: () => ({ aktiivinen: katsoo, armo: katsoo && !armoValmis, lukittuId, liikkujat: liikkujat.slice() }),
    };
  };

  const samaJarjestys = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

  // Shuffled bag that avoids repeating the previous target first and avoids identical order (>=3).
  const sekoitaPussi = (idt, viimeId, viimePussi, arpa) => {
    const pussi = idt.slice();
    for (let i = pussi.length - 1; i > 0; i--) {
      const j = Math.floor(arpa() * (i + 1));
      const tmp = pussi[i];
      pussi[i] = pussi[j];
      pussi[j] = tmp;
    }
    if (pussi.length >= 2 && viimeId !== null && pussi[0] === viimeId) {
      const j = 1 + Math.floor(arpa() * (pussi.length - 1));
      const tmp = pussi[0];
      pussi[0] = pussi[j];
      pussi[j] = tmp;
    }
    if (pussi.length >= 3 && viimePussi.length === pussi.length && samaJarjestys(pussi, viimePussi)) {
      const tmp = pussi[1];
      pussi[1] = pussi[2];
      pussi[2] = tmp;
    }
    return pussi;
  };

  // Pure doll glance state machine: picks which standing player the doll looks at next.
  const luoVilkuilu = (arpa = Math.random) => {
    let pussi = [];
    let viimePussi = [];
    let tunnetut = new Set();
    let katseId = null;
    let viimeKatseId = null;
    let alkuMs = 0;
    let kestoMs = 0;
    let edellinenKutsuMs = null;
    let oliLukittu = false;
    let viimeLukittuId = null;

    const arvoKesto = () => VILKUILU_MIN_MS + arpa() * (VILKUILU_MAX_MS - VILKUILU_MIN_MS);

    const nollaa = () => {
      pussi = [];
      viimePussi = [];
      tunnetut.clear();
      katseId = null;
      viimeKatseId = null;
      alkuMs = 0;
      kestoMs = 0;
      edellinenKutsuMs = null;
      oliLukittu = false;
      viimeLukittuId = null;
    };

    const otaSeuraava = (uniikit, valtaId) => {
      if (!uniikit.length) return null;
      if (uniikit.length === 1) {
        pussi = [];
        viimePussi = uniikit.slice();
        return uniikit[0];
      }
      if (valtaId !== null && valtaId !== undefined) {
        const idx = pussi.findIndex((id) => id !== valtaId);
        if (idx >= 0) return pussi.splice(idx, 1)[0];
        pussi = [];
      }
      if (!pussi.length) {
        const esteId = valtaId !== null && valtaId !== undefined ? valtaId : viimeKatseId;
        pussi = sekoitaPussi(uniikit, esteId, viimePussi, arpa);
        viimePussi = pussi.slice();
      }
      return pussi.shift();
    };

    const paivita = (idt, nytMs = 0, lukittuId = null) => {
      const nyt = Number(nytMs) || 0;
      const uniikit = [...new Set((Array.isArray(idt) ? idt : []).filter((id) => id !== null && id !== undefined))];
      const idSet = new Set(uniikit);

      // Update bag for players joining or leaving mid-bag.
      pussi = pussi.filter((id) => idSet.has(id));
      for (const id of uniikit) {
        if (!tunnetut.has(id) && id !== katseId) {
          const pos = Math.floor(arpa() * (pussi.length + 1));
          pussi.splice(pos, 0, id);
        }
      }
      tunnetut = idSet;

      if (lukittuId !== null && lukittuId !== undefined) {
        oliLukittu = true;
        viimeLukittuId = lukittuId;
        edellinenKutsuMs = nyt;
        return { katseId, alkuMs, uusi: false };
      }

      if (!uniikit.length) {
        katseId = null;
        alkuMs = 0;
        kestoMs = 0;
        oliLukittu = false;
        viimeLukittuId = null;
        edellinenKutsuMs = nyt;
        return { katseId: null, alkuMs: 0, uusi: false };
      }

      const pitkaTauko = edellinenKutsuMs !== null && nyt - edellinenKutsuMs > 1000;
      edellinenKutsuMs = nyt;
      const lukkoPaattyi = oliLukittu;
      const valtaId = lukkoPaattyi ? viimeLukittuId : null;
      oliLukittu = false;
      viimeLukittuId = null;

      if (katseId !== null && !idSet.has(katseId)) {
        viimeKatseId = katseId;
        katseId = null;
      }

      if (katseId === null || lukkoPaattyi || pitkaTauko || (uniikit.length > 1 && nyt - alkuMs >= kestoMs)) {
        if (katseId !== null) viimeKatseId = katseId;
        const uusiId = otaSeuraava(uniikit, valtaId);
        katseId = uusiId;
        alkuMs = nyt;
        kestoMs = arvoKesto();
        return { katseId, alkuMs, uusi: true };
      }

      return { katseId, alkuMs, uusi: false };
    };

    return { paivita, nollaa };
  };

  // Ennen punaista katse kulkee 1-3 vihreän kautta (omistaja 2.1.2027 03:53). Vihreät ovat kuvassa edellisen katseen ja punaisen
  // välissä, järjestyksessä kohti punaista; jos välissä ei ole ketään, punaisen lähimmät naapurit.
  const valitseVihreat = (vihreat, lahtoX, kohdeX, maara) => {
    const valissa = vihreat.filter((p) => (p.x - lahtoX) * (kohdeX - p.x) > 0);
    return (valissa.length ? valissa : vihreat)
      .slice()
      .sort((a, b) => Math.abs(a.x - kohdeX) - Math.abs(b.x - kohdeX))
      .slice(0, maara)
      .reverse()
      .map((p) => p.id);
  };
  const luoVihreaReitti = (arpa = Math.random) => {
    let kohdeId = null;
    let kohteenMaara = null;
    let reitti = [];
    let alkuMs = 0;
    let kestoMs = 0;
    const nollaa = () => { kohdeId = null; reitti = []; };
    const aloitaKatse = (nyt) => {
      alkuMs = nyt;
      kestoMs = VILKUILU_LIIKE_MS + VILKUILU_MIN_MS + arpa() * (VILKUILU_MAX_MS - VILKUILU_MIN_MS);
    };
    // vihreat: [{id, x}] kuvan x; palauttaa katseltavan vihreän tai null, kun punainen saa alkaa.
    // maara: palvelimen arpoma; jos se ehtii perille vasta katseen alettua, reitti lasketaan uudestaan.
    const paivita = (id, nyt, vihreat, lahtoX, kohdeX, maara = null) => {
      if (id === null) { nollaa(); return { katseId: null, uusi: false }; }
      let uusi = false;
      if (id !== kohdeId || (maara !== null && maara !== kohteenMaara)) {
        kohdeId = id;
        kohteenMaara = maara;
        reitti = valitseVihreat(vihreat, lahtoX, kohdeX, maara === null ? 1 + Math.floor(arpa() * 3) : maara);
        aloitaKatse(nyt);
        uusi = true;
      }
      const kentalla = new Set(vihreat.map((p) => p.id));
      while (reitti.length && (!kentalla.has(reitti[0]) || nyt - alkuMs >= kestoMs)) {
        reitti.shift();
        aloitaKatse(nyt);
        uusi = true;
      }
      return { katseId: reitti.length ? reitti[0] : null, uusi: uusi && reitti.length > 0 };
    };
    return { paivita, nollaa };
  };

  // True when the locked target is close to the middle of the picture (not still at the edge).
  const onkoKameraPerilla = (kamera, tavoite) => Math.abs(tavoite.fx - kamera.fx) * kamera.zoom < W * 0.12
    && Math.abs(tavoite.fy - kamera.fy) * kamera.zoom < H * 0.12
    && kamera.zoom > tavoite.zoom * 0.85;

  const smoothstep01 = (t) => {
    const u = Math.max(0, Math.min(1, Number(t) || 0));
    return u * u * (3 - 2 * u);
  };

  // Time-based smoothstep eye transition over VILKUILU_LIIKE_MS.
  const laskeSilmanLiike = (lahto, tavoite, kulunutMs) => {
    if (!lahto || kulunutMs >= VILKUILU_LIIKE_MS) {
      return { fx: tavoite.fx, fy: tavoite.fy, zoom: tavoite.zoom };
    }
    const u = smoothstep01(kulunutMs / VILKUILU_LIIKE_MS);
    return {
      fx: lahto.fx + (tavoite.fx - lahto.fx) * u,
      fy: lahto.fy + (tavoite.fy - lahto.fy) * u,
      zoom: lahto.zoom + (tavoite.zoom - lahto.zoom) * u,
    };
  };

  // Pure glance camera target from a given character list (never reads the room itself).
  const laskeKatseKohde = (k, hahmot, katseId) => {
    const minZoom = Math.max(W / k.w, H / k.h);
    if (katseId === null || katseId === undefined) {
      return { tyhja: true, fx: k.w / 2, fy: k.h / 2, zoom: minZoom, kohdeId: null };
    }
    const kohde = (Array.isArray(hahmot) ? hahmot : []).find((p) => p && p.id === katseId);
    if (!kohde || !Number.isFinite(kohde.x) || !Number.isFinite(kohde.y)) {
      return { tyhja: true, fx: k.w / 2, fy: k.h / 2, zoom: minZoom, kohdeId: null };
    }
    const z = Number(kohde.z) || 0;
    const r = kuvaan(k, kohde.x, kohde.y, z + 1.2);
    const j = kuvaan(k, kohde.x, kohde.y, z);
    if (r.w <= 1e-5 || j.w <= 1e-5) {
      return { tyhja: true, fx: k.w / 2, fy: k.h / 2, zoom: minZoom, kohdeId: null };
    }
    const zoom = Math.max(minZoom, Math.min(6, VILKUILU_PX / Math.max(24, HAHMO_PX * j.koko)));
    const paaY = j.y - HAHMO_PX * j.koko;
    let fy = r.y;
    const ylaReuna = fy - H / (2 * zoom);
    const paaVaraPx = (paaY - ylaReuna) * zoom;
    if (paaVaraPx < 20) fy -= (20 - paaVaraPx) / zoom;
    const fx = Math.max(-k.w, Math.min(2 * k.w, r.x));
    fy = Math.max(0, Math.min(k.h, fy));
    const raj = laskeRajaus(k, fx, fy, zoom, true);
    return {
      tyhja: false,
      fx: raj.vasen + raj.vw / 2,
      fy: raj.yla + raj.vh / 2,
      zoom: raj.s,
      kohdeId: kohde.id,
    };
  };

  // Pure doll-eyes lock-on camera target for a moving player.
  const laskeNukkeSilmatLukko = (k, hahmot, lukittuId = null) => {
    const minZoom = Math.max(W / k.w, H / k.h);
    const sweepZoom = Math.max(minZoom, NUKKE_SILMAT_ZOOM);
    if (lukittuId === null || lukittuId === undefined) {
      return { tyhja: true, lukittu: false, fx: k.w / 2, fy: k.h / 2, zoom: minZoom, kohdeId: null };
    }
    const kentalla = (Array.isArray(hahmot) ? hahmot : []).filter(onkoNukenKentalla);
    const lukko = kentalla.find((p) => p.id === lukittuId);
    if (!lukko) {
      return { tyhja: true, lukittu: false, fx: k.w / 2, fy: k.h / 2, zoom: minZoom, kohdeId: null };
    }
    const z = Number(lukko.z) || 0;
    const r = kuvaan(k, lukko.x, lukko.y, z + 1.2);
    const j = kuvaan(k, lukko.x, lukko.y, z);
    if (r.w <= 1e-5 || j.w <= 1e-5) {
      return { tyhja: true, lukittu: false, fx: k.w / 2, fy: k.h / 2, zoom: minZoom, kohdeId: null };
    }
    const lockZoom = Math.max(sweepZoom, Math.min(6, NUKKE_SILMAT_LUKKO_PX / Math.max(24, HAHMO_PX * j.koko)));
    return {
      tyhja: false,
      lukittu: true,
      fx: Math.max(-k.w, Math.min(2 * k.w, r.x)),
      fy: Math.max(0, Math.min(k.h, r.y + NUKKE_SILMAT_PALKKI / 2 / lockZoom)), // above the bar
      zoom: lockZoom,
      kohdeId: lukko.id,
    };
  };

  // Pure phase-based director decision.
  // Rules:
  // - Never cut to the doll before the room's doll furni has actually switched pose (nukkeKatsoo).
  // - Never pick the same camera twice in a row when alternatives exist.
  // - Alternate shot sizes (wide / medium / close) whenever possible.
  // - During singing (vaihe === 2), doll_front ('nukke_etu') is the default shot.
  // Only shots where a player is big enough to read on the wall: cropped overview and close-up.
  const LAULU_VUOROT = [
    { kamera: 'nukke_etu', koko: 'wide', kestoMs: LIVE_LAAJA_KESTO_MS },
    { kamera: 'iso-follow', koko: 'close', kestoMs: LIVE_SEURANTA_KESTO_MS },
  ];
  const TAUKO_VUOROT = [
    { kamera: 'lahto_etu', koko: 'medium', kestoMs: LIVE_LAAJA_KESTO_MS }, // odottavat pelaajat edestä (omistaja 1.1.2027 23:27)
    { kamera: KOHTI_KAMERA, koko: 'wide', kestoMs: LIVE_LAAJA_KESTO_MS },
    { kamera: 'iso-follow', koko: 'close', kestoMs: LIVE_SEURANTA_KESTO_MS },
  ];

  // The corner doll is left out when the big picture is the doll itself, her own view, or the elimination board.
  const naytaKulmaruutu = (vaihe) => vaihe !== 'doll_eyes' && vaihe !== KOHTI_KAMERA && vaihe !== 'eliminointi';

  // Teksti ruudulla: vain numero ("Pelaaja N" / "Vartija" katsojan kielellä), ei koskaan pelaajan nimeä (kp 1.1.2027 09:19).
  const suomeksi = () => Boolean(typeof window !== 'undefined' && window.squid1369Peli && window.squid1369Peli.suomi);
  const pelaajaSana = () => (suomeksi() ? 'Pelaaja' : 'Player');
  const vartijaSana = () => (suomeksi() ? 'Vartija' : 'Guard');
  const naytaPelaajaTeksti = (laukaus, onAmpuja = false) => {
    if (!laukaus) return onAmpuja ? vartijaSana() : pelaajaSana();
    if (onAmpuja) {
      if (laukaus.ampuja === 'pelaaja' && Number.isInteger(laukaus.ampujaNumero)) return pelaajaSana() + ' ' + String(laukaus.ampujaNumero).padStart(3, '0');
      return vartijaSana();
    }
    return Number.isInteger(laukaus.kohdeNumero) ? pelaajaSana() + ' ' + String(laukaus.kohdeNumero).padStart(3, '0') : pelaajaSana();
  };

  // Straight-on shot while the doll turns: null = not now, otherwise the head picture (index in KOHTI_ASENNOT).
  const kohtiKaannos = (kulunutMs, katsoo) => {
    if (!Number.isFinite(kulunutMs) || kulunutMs < 0 || kulunutMs >= KOHTI_KAANTO_MS) return null;
    const viimeinen = KOHTI_ASENNOT.length - 1;
    const i = Math.min(viimeinen, 1 + Math.floor(kulunutMs / KOHTI_ASKEL_MS));
    return katsoo ? i : viimeinen - i;
  };

  // Eliminointiruudun vuoro palvelimen tilasta. Vanha palvelin ei lähetä kenttiä: ruutu näkyy silloin vihreällä.
  const vuoroTauluSaa = (srv, vaihe) => {
    const taulu = (srv && srv.taulu) || 'vihrealla';
    return taulu === 'vihrealla' ? vaihe === 2 : taulu === 'punaisella' && Boolean(srv) && srv.esitys === 'taulu';
  };

  const valitseLiveKameraVaihe = ({
    vaihe = null,
    nukkeKatsoo = false,
    hahmot = [],
    edellinen = null,
    edellinenKoko = null,
    kierrosIdx = 0,
  } = {}) => {
    const idx = Math.max(0, Math.floor(Number(kierrosIdx) || 0));
    const kentalla = (Array.isArray(hahmot) ? hahmot : []).filter((p) => {
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
      const makaa = p.makaa || (p.vis && p.vis._posture === 'lay');
      if (makaa) return false;
      return p.x >= 4 && p.x <= 36 && p.y >= 5 && p.y <= 55;
    });

    const vaihto = (lista, aloitusIdx) => {
      const n = lista.length;
      // First pass: different camera AND different shot size
      for (let i = 0; i < n; i++) {
        const ehd = lista[(aloitusIdx + i) % n];
        if (ehd.kamera !== edellinen && ehd.koko !== edellinenKoko) return ehd;
      }
      // Second pass: different camera
      for (let i = 0; i < n; i++) {
        const ehd = lista[(aloitusIdx + i) % n];
        if (ehd.kamera !== edellinen) return ehd;
      }
      return lista[aloitusIdx % n];
    };

    // 1. Doll turn: doll_eyes replaces doll_back/red_zoom for the whole time the doll watches.
    // Finish-line camera does not interrupt it; empty field falls back to a1.
    if (nukkeKatsoo) {
      const nukkeKentalla = kentalla.filter(onkoNukenKentalla);
      if (nukkeKentalla.length) {
        return { tila: 'doll_eyes', kamera: 'nukke_taka', koko: 'wide', kestoMs: Infinity };
      }
      return { tila: 'wide', kamera: 'a1', koko: 'wide', kestoMs: LIVE_LAAJA_KESTO_MS };
    }

    // 2. Finish-line rush (someone within 5 tiles of finish or just crossed)
    if (pelaajaMaalinLahella(kentalla) && edellinen !== 'maali_sivu') {
      return { tila: 'finish_side', kamera: 'maali_sivu', koko: 'medium', kestoMs: LIVE_SEURANTA_KESTO_MS };
    }

    // 3. Singing / Green light / waiting for doll turn: do not reveal turn before doll furni switches pose.
    if (vaihe === 2 || vaihe === 3 || vaihe === 1) {
      if (!kentalla.length) return { tila: 'wide', kamera: 'a1', koko: 'wide', kestoMs: LIVE_LAAJA_KESTO_MS };
      const val = vaihto(LAULU_VUOROT, idx);
      return {
        tila: val.kamera === 'iso-follow' ? 'follow' : (val.kamera === 'a1' ? 'wide' : val.kamera),
        kamera: val.kamera,
        koko: val.koko,
        kestoMs: val.kestoMs,
      };
    }

    // 5. Pause / lobby (vaihe === 0) or unknown
    if (vaihe === 0) {
      if (!kentalla.length) return { tila: KOHTI_KAMERA, kamera: KOHTI_KAMERA, koko: 'wide', kestoMs: LIVE_LAAJA_KESTO_MS };
      const val = vaihto(kentalla.some((p) => p.y >= LAHTO_Y) ? TAUKO_VUOROT : TAUKO_VUOROT.slice(1), idx);
      return { tila: val.kamera === 'iso-follow' ? 'follow' : val.kamera, kamera: val.kamera, koko: val.koko, kestoMs: val.kestoMs };
    }

    // Fallback when server phase is unknown: alternate wide/follow calmly
    const varalista = [
      { kamera: 'a1', koko: 'wide', kestoMs: LIVE_LAAJA_KESTO_MS },
      { kamera: 'iso-follow', koko: 'close', kestoMs: LIVE_SEURANTA_KESTO_MS },
    ];
    const val = vaihto(varalista, idx);
    return {
      tila: val.kamera === 'iso-follow' ? 'follow' : 'wide',
      kamera: val.kamera,
      koko: val.koko,
      kestoMs: val.kestoMs,
    };
  };

  // Calm live director: tracks phase, doll furni pose, shot alternation & smooth follow lag.
  const luoLiveOhjaaja = () => {
    const liikeMuisti = new Map();
    let tila = 'wide';
    let kamera = 'a1';
    let koko = 'wide';
    let vaihtoMs = 0;
    let kestoMs = LIVE_LAAJA_KESTO_MS;
    let kierrosIdx = 0;
    let edVaihe = undefined;
    let edNukkeKatsoo = false;
    let seurattuId = null;
    let smoothX = null;
    let smoothY = null;

    const paivitaLiike = (hahmot, nytMs) => {
      const nakyvat = new Set();
      for (const p of hahmot || []) {
        if (!p || p.id == null) continue;
        nakyvat.add(p.id);
        const prev = liikeMuisti.get(p.id);
        if (!prev) {
          liikeMuisti.set(p.id, { x: p.x, y: p.y, liikeMs: -Infinity });
        } else {
          if (Math.hypot(p.x - prev.x, p.y - prev.y) > 0.05) {
            prev.x = p.x;
            prev.y = p.y;
            prev.liikeMs = nytMs;
          }
        }
      }
      for (const id of [...liikeMuisti.keys()]) {
        if (!nakyvat.has(id)) liikeMuisti.delete(id);
      }
    };

    const valitse = (hahmot, nytMs = 0, opts = {}) => {
      paivitaLiike(hahmot, nytMs);
      const vaihe = opts && opts.vaihe !== undefined ? opts.vaihe : null;
      const nukkeKatsoo = Boolean(opts && opts.nukkeKatsoo);
      const kohde = valitseSeurattava(hahmot, liikeMuisti, nytMs);

      if (!vaihtoMs) vaihtoMs = nytMs;
      const nukkeVaihtui = nukkeKatsoo !== edNukkeKatsoo;
      const vaiheVaihtui = edVaihe !== undefined && vaihe !== edVaihe;
      const kulunut = nytMs - vaihtoMs;
      const nukkeKenttaTyhja = nukkeKatsoo && !(Array.isArray(hahmot) && hahmot.some(onkoNukenKentalla));
      const nukkeTilaVaihtui = nukkeKatsoo && ((tila === 'doll_eyes') === nukkeKenttaTyhja);

      const tarvitaanUusi =
        (edVaihe === undefined)
        || nukkeVaihtui
        || nukkeTilaVaihtui
        || (vaiheVaihtui && !nukkeKatsoo)
        || (!nukkeKatsoo && kulunut >= kestoMs);

      if (tarvitaanUusi) {
        if (nukkeVaihtui || vaiheVaihtui) kierrosIdx = 0;
        else if (edVaihe !== undefined) kierrosIdx++;
        const p = valitseLiveKameraVaihe({
          vaihe,
          nukkeKatsoo,
          hahmot,
          edellinen: edVaihe === undefined ? null : kamera,
          edellinenKoko: edVaihe === undefined ? null : koko,
          kierrosIdx,
        });
        tila = p.tila;
        kamera = p.kamera;
        koko = p.koko;
        kestoMs = p.kestoMs;
        vaihtoMs = nytMs;
        edVaihe = vaihe;
        edNukkeKatsoo = nukkeKatsoo;
        if (kohde && tila === 'follow') {
          seurattuId = kohde.id;
          smoothX = kohde.x;
          smoothY = kohde.y;
        }
      }

      if (!kohde && tila === 'follow') {
        return { tila: 'wide', kamera: 'a1', koko: 'wide', kohde: null, fx: 0, fy: 0, paikallaanMs: 0 };
      }

      if (tila === 'follow' && kohde) {
        const aktiivinen = (hahmot || []).find((p) => p && p.id === seurattuId && !(p.makaa || (p.vis && p.vis._posture === 'lay')) && p.x >= 4 && p.x <= 36 && p.y >= 5 && p.y <= 55) || kohde;
        if (aktiivinen.id !== seurattuId) {
          seurattuId = aktiivinen.id;
          smoothX = aktiivinen.x;
          smoothY = aktiivinen.y;
        } else if (smoothX === null || smoothY === null) {
          smoothX = aktiivinen.x;
          smoothY = aktiivinen.y;
        } else {
          smoothX += (aktiivinen.x - smoothX) * 0.08;
          smoothY += (aktiivinen.y - smoothY) * 0.08;
        }
        return {
          tila,
          kamera,
          koko,
          kohde: aktiivinen,
          fx: smoothX,
          fy: smoothY,
          paikallaanMs: Math.max(0, nytMs - (liikeMuisti.get(aktiivinen.id)?.liikeMs ?? -Infinity)),
        };
      }
      return { tila, kamera, koko, kohde: kohde || null, fx: 0, fy: 0, paikallaanMs: 0 };
    };

    const nollaa = () => {
      liikeMuisti.clear();
      tila = 'wide';
      kamera = 'a1';
      koko = 'wide';
      vaihtoMs = 0;
      kestoMs = LIVE_LAAJA_KESTO_MS;
      kierrosIdx = 0;
      edVaihe = undefined;
      edNukkeKatsoo = false;
      seurattuId = null;
      smoothX = null;
      smoothY = null;
    };

    return { valitse, nollaa, haeTila: () => tila, haeKamera: () => kamera };
  };

  // Converts a z=0 aim sample (from ruudustaHuoneeksi) and target position into body height h
  // using the hotel's 2D orthographic projection:
  //   h = (pAim - pFeet) / (pUp - pFeet)
  // Zoom-invariant across 0.5x / 1x / 2x because all 3 points scale equally.
  const laskeTahtaysKorkeus = (aim, target, proj2D) => {
    if (!aim || !target || typeof proj2D !== 'function') return { h: 0, sivuttain: 0 };
    const tx = Number(target.x) || 0;
    const ty = Number(target.y) || 0;
    const tz = Number(target.z) || 0;
    const pAim = proj2D(Number(aim.x) || 0, Number(aim.y) || 0, 0);
    const pFeet = proj2D(tx, ty, tz);
    const pUp = proj2D(tx, ty, tz + 1);
    if (!pAim || !pFeet || !pUp) return { h: 0, sivuttain: 0 };
    const vx = pUp.x - pFeet.x;
    const vy = pUp.y - pFeet.y;
    const vv = vx * vx + vy * vy;
    if (!(vv > 1e-6)) return { h: 0, sivuttain: 0 };
    const dx = pAim.x - pFeet.x;
    const dy = pAim.y - pFeet.y;
    const h = (dx * vx + dy * vy) / vv;
    const len = Math.sqrt(vv);
    const sivuttain = (dx * (-vy) + dy * vx) / len;
    return { h, sivuttain, pxPerTileZ: len };
  };

  const interpoloiPolku = (polku, tMs) => {
    if (!Array.isArray(polku) || !polku.length) return null;
    const t = Number(tMs) || 0;
    const z = (a, b, u) => (a.z || b.z ? { z: (Number(a.z) || 0) * (1 - u) + (Number(b.z) || 0) * u } : {}); // vain seinään tähdätyllä
    if (polku.length === 1 || t <= polku[0].t) {
      return { x: Number(polku[0].x) || 0, y: Number(polku[0].y) || 0, ...z(polku[0], polku[0], 0) };
    }
    const viim = polku[polku.length - 1];
    if (t >= viim.t) {
      return { x: Number(viim.x) || 0, y: Number(viim.y) || 0, ...z(viim, viim, 0) };
    }
    for (let i = 1; i < polku.length; i++) {
      const a = polku[i - 1];
      const b = polku[i];
      if (t <= b.t) {
        const vali = b.t - a.t;
        const u = vali > 0 ? Math.max(0, Math.min(1, (t - a.t) / vali)) : 1;
        return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, ...z(a, b, u) };
      }
    }
    return { x: Number(viim.x) || 0, y: Number(viim.y) || 0 };
  };

  // Tallenne on piste, jossa ampujan katselinja osuu maahan. Palauttaa linjan pisteen kohteen etäisyydellä (x, y, z).
  const tahtaysKohteella = (aim, kohde, silma) => {
    if (!aim || !kohde || !silma) return null;
    const nx = kohde.x - silma.x;
    const ny = kohde.y - silma.y;
    const dd = nx * nx + ny * ny;
    const pitkin = (aim.x - silma.x) * nx + (aim.y - silma.y) * ny;
    if (!(dd > 1e-6) || !(pitkin > 1e-6)) return null;
    const s = Math.min(1, dd / pitkin); // maahan ennen kohdetta osuva linja jää maahan
    return { x: silma.x + (aim.x - silma.x) * s, y: silma.y + (aim.y - silma.y) * s, z: silma.z * (1 - s) + (Number(aim.z) || 0) * s };
  };

  // Crop + perspective zoom rectangle inside camera image [0..k.w, 0..k.h] centered on (fx, fy).
  // laidat: the doll's own view may go one picture width past the sides and a little below the bottom,
  // because the field near the doll is wider than the background (piirraTaustaPeilaten fills the rest).
  const laskeRajaus = (k, fx, fy, zoom = 1, laidat = false) => {
    const lx = laidat ? k.w : 0;
    const ly = laidat ? LAITA_ALA_PX : 0;
    const pienin = Math.max(W / k.w, H / k.h);
    const s = Math.max(pienin, zoom);
    const vw = W / s;
    const vh = H / s;
    const vasen = Math.max(-lx, Math.min(k.w - vw + lx, fx - vw / 2));
    const yla = Math.max(0, Math.min(k.h - vh + ly, fy - vh / 2));
    return { s, vasen, yla, vw, vh };
  };

  // Kiikarin uusinta: tähtäin on aina täsmälleen kuvan keskellä (omistaja 1.1.2027 03:14), reunan yli jäävä osa peilataan taustasta.
  const laskeKiikariRajaus = (fx, fy, zoom) => {
    const s = Math.max(0.5, Number(zoom) || 1);
    return { s, vasen: fx - W / (2 * s), yla: fy - H / (2 * s), vw: W / s, vh: H / s };
  };

  // Pure: which doll picture a camera sees. Angle between the doll's front (+y, the field) and the camera; the head
  // faces the field only while the doll watches. Pictures 045-135 look right, seen from the other side they are mirrored.
  const nukkeKuvaKamerasta = (pos, katsoo) => {
    const dx = pos[0] - NUKKE_PAIKKA.x, dy = pos[1] - NUKKE_PAIKKA.y;
    const ast = Math.abs(Math.atan2(dx, dy) * 180 / Math.PI);
    const kulma = NUKKE_KUVAKULMAT.reduce((a, b) => (Math.abs(b - ast) < Math.abs(a - ast) ? b : a));
    return { nimi: `s-${String(kulma).padStart(3, '0')}-${katsoo ? 'suora' : 'kaannetty'}`, peilaus: dx > 0 && kulma > 0 && kulma < 180 };
  };

  // Kiikarin kuvakulma tallenteen hetkellä (asteina), 0 = vanha tallenne ilman zoomia.
  const uusinnanKulma = (tahtays, tMs) => {
    const n = (tahtays || []).filter((q) => q.f > 0);
    if (!n.length) return 0;
    let i = n.findIndex((q) => q.t >= tMs);
    if (i < 0) i = n.length - 1;
    const b = n[i], a = n[Math.max(0, i - 1)];
    const u = b.t > a.t ? Math.max(0, Math.min(1, (tMs - a.t) / (b.t - a.t))) : 1;
    return a.f + (b.f - a.f) * u;
  };
  // Sama suurennos kuin ampujan kiikarissa: kohde täyttää linssistä (halkaisija px) saman osan.
  const kiikarinZoom = (koko, kulma, etaisyys, halkaisija) => (
    (KIIKARI_PIKSELI * halkaisija) / (2 * Math.max(1, etaisyys) * Math.tan((kulma * Math.PI) / 360) * koko)
  );

  // Kill camin zoom: kohde kasvaa 0,55 -> 0,85 kuvan korkeudesta etäisyydestä riippumatta.
  const tappokuvanZoom = (koko, t) => {
    if (!(koko > 0)) return 1;
    const u = Math.max(0, Math.min(1, Number(t) || 0));
    return (0.55 + 0.30 * u * u) * H / (KORKEUS * koko);
  };

  const onTahtaysUusinta = (m) => Boolean(m && m.ampuja === 'pelaaja' && m.ampujaNimi && m.uusinta && Array.isArray(m.uusinta.tahtays) && m.uusinta.tahtays.length);

  // FIFO queue for all hits (player and NPC). Misses are ignored.
  const luoKillCamJono = (odottaa = () => false) => {
    let aktiivinen = null;
    let edellinen = null;
    let aktiivinenJatkoa = false;
    let viimeHakuMs = null;
    const jono = [];

    // Saman pelaajan jonossa olevat uusinnat: ne näytetään peräkkäin ennen muiden osumia.
    const ketju = () => (onTahtaysUusinta(aktiivinen) ? jono.filter((m) => onTahtaysUusinta(m) && samaAmpuja(aktiivinen, m) && !odottaa(m)) : []);

    const otaSeuraava = (nyt) => {
      if (!jono.length) {
        aktiivinen = null;
        edellinen = null;
        aktiivinenJatkoa = false;
        return null;
      }
      const jatko = ketju()[0];
      const i = jatko ? jono.indexOf(jatko) : jono.findIndex((m) => !odottaa(m));
      if (i < 0) { // kaikki odottavat vielä punaista kuvaansa: skannaus jatkuu
        aktiivinen = null;
        edellinen = null;
        aktiivinenJatkoa = false;
        return null;
      }
      const seuraava = jono.splice(i, 1)[0];
      aktiivinenJatkoa = Boolean(edellinen && samaAmpuja(edellinen, seuraava));
      let alku = nyt;
      if (jatko) {
        const jatkuuT = Number(aktiivinen.uusinta.tahtays.at(-1).t) || 0;
        Object.assign(seuraava, { ketjussa: true, jatkuuT, edellinenKamera: aktiivinen.kuvattu || null, osumat: [...(aktiivinen.osumat || []), { t: jatkuuT, laukaus: aktiivinen }] });
        // Otos jatkuu tasan siitä mihin edellinen pätkä päättyi: ruutujen välit eivät kasvata viivettä.
        const loppu = aktiivinen.alku + uusinnanAika(aktiivinen.uusinta.tahtays, aktiivinen.jatkuuT).kestoMs;
        if (nyt - loppu < 100) alku = loppu;
      }
      aktiivinen = seuraava;
      aktiivinen.alku = alku;
      edellinen = seuraava;
      return aktiivinen;
    };

    const lisaa = (m, nyt = Date.now()) => {
      if (!m || m.ohi) return false;
      const item = Object.assign({}, m, { alku: nyt, lisatty: nyt });
      if (!aktiivinen && !jono.length && !odottaa(item)) {
        aktiivinen = item;
        aktiivinenJatkoa = false;
        edellinen = item;
      } else {
        jono.push(item);
      }
      return true;
    };

    const haeAjat = () => {
      if (!aktiivinen) return null;
      return laskeKillCamAjat(aktiivinen, {
        jatkoa: aktiivinenJatkoa,
        onSeuraava: jono.length > 0,
        jonoPituus: jono.length - ketju().length,
        ketju: ketju().length > 0,
      });
    };

    const hae = (nyt = Date.now()) => {
      // The screen was out of view or the tab hidden: old hits must not play in a round where nobody has been shot yet.
      const katko = viimeHakuMs === null || nyt - viimeHakuMs > KC_KATKO_MS;
      viimeHakuMs = nyt;
      if (katko) {
        for (let i = jono.length - 1; i >= 0; i--) if (nyt - jono[i].lisatty > KC_VANHA_MS) jono.splice(i, 1);
        if (aktiivinen && nyt - aktiivinen.lisatty > KC_VANHA_MS) {
          aktiivinen = null;
          edellinen = null;
        }
      }
      if (!aktiivinen) return otaSeuraava(nyt);
      // Kaksi tappoa voi osua samaan ruutuun: pätkät käydään läpi, kunnes löytyy se, jossa otos on nyt.
      while (aktiivinen && nyt - aktiivinen.alku >= haeAjat().kestoMs) otaSeuraava(nyt);
      return aktiivinen;
    };

    // Nukke kääntyi vihreälle: muiden pelaajien vielä alkamattomat otokset jäävät pois.
    const pudotaMuut = () => {
      const pida = new Set(ketju());
      for (let i = jono.length - 1; i >= 0; i--) if (onTahtaysUusinta(jono[i]) && !pida.has(jono[i])) jono.splice(i, 1);
    };

    const tyhjenna = () => {
      aktiivinen = null;
      edellinen = null;
      aktiivinenJatkoa = false;
      jono.length = 0;
    };
    const onAktiivinen = () => Boolean(aktiivinen || jono.length);
    return {
      lisaa,
      hae,
      haeAjat,
      ketju,
      pudotaMuut,
      tyhjenna,
      onAktiivinen,
      koko: () => (aktiivinen ? 1 : 0) + jono.length,
      odottavat: () => jono.map((m) => Number(m.kohdeId)),
    };
  };

  // Pure helper for backing canvas size of the big screen slot.
  const laskeKangasKoko = (w, h, dpr = 1, nykyW = 0, nykyH = 0) => {
    const k = Math.max(1, Number(dpr) || 1);
    const tw = Math.max(32, Math.min(W, Math.round((Number(w) || 0) * k)));
    const th = Math.max(32, Math.min(H, Math.round((Number(h) || 0) * k)));
    if (nykyW > 0 && nykyH > 0 && Math.abs(tw - nykyW) <= 2 && Math.abs(th - nykyH) <= 2) {
      return { w: nykyW, h: nykyH, vaihda: false };
    }
    return { w: tw, h: th, vaihda: true };
  };

  // Pure helper for doll sprite cache key (names, flipH, offsets, visibility).
  const kalusteAvain = (vis) => {
    if (!vis || typeof vis.getSprite !== 'function') return '';
    const n = Number(vis.totalSprites) || 0;
    if (n <= 0) return '';
    const osat = [];
    for (let i = 0; i < n; i++) {
      const sp = vis.getSprite(i);
      if (!sp || sp.visible === false || sp.alpha === 0) continue;
      const nimi = String(sp.name || '');
      if (/shadow|_sd_/.test(nimi)) continue;
      osat.push([nimi, sp.flipH ? 1 : 0, Number(sp.offsetX) || 0, Number(sp.offsetY) || 0].join(','));
    }
    return osat.join('|');
  };

  // Compact English text helper for small/big TV glass
  const lyhytNimi = (s, oletus = 'Player') => {
    const t = String(s || oletus).trim();
    return t.length > 14 ? t.slice(0, 13) + '…' : t;
  };

  // Lightweight digest of floor + wall objects (id, type, x, y, z, dir); ignores states.
  const huoneTiiviste = (lattia = [], seina = []) => {
    const rivit = [];
    const kerro = (kat, lista) => {
      if (!Array.isArray(lista)) return;
      for (const o of lista) {
        if (!o) continue;
        const l = typeof o.getLocation === 'function' ? o.getLocation() : o;
        if (!l) continue;
        const d = typeof o.getDirection === 'function' ? o.getDirection() : null;
        // Muurin vartijafiguuri kääntyy pelin mukana: pelkkä kääntyminen ei ole huoneen muutos.
        const suunta = o.type === 'SG_Yvess5_Figurine1' ? 0 : (d ? (Number(d.x) || 0) : (Number(o.suunta) || 0));
        const r2 = (v) => Math.round((Number(v) || 0) * 100);
        rivit.push([kat, Number(o.id) || 0, String(o.type || o.tyyppi || ''), r2(l.x), r2(l.y), r2(l.z), Math.round(suunta)].join(','));
      }
    };
    kerro(10, lattia);
    kerro(20, seina);
    if (!rivit.length) return '';
    rivit.sort();
    // FNV-1a 32-bit hash for compact digest string
    let h = 2166136261;
    const s = rivit.join(';');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return rivit.length + ':' + (h >>> 0).toString(16);
  };

  const onMobiiliLaite = (nav, win) => {
    if (nav) {
      if (/Mobi|Android|iPhone|iPad|iPod/i.test(String(nav.userAgent || ''))) return true;
      if (Number(nav.maxTouchPoints) > 0) return true;
    }
    if (win && typeof win.matchMedia === 'function') {
      try { if (win.matchMedia('(pointer: coarse)').matches) return true; } catch (err) {}
    }
    return false;
  };

  // Pure scheduler state for background re-capture: 5s check, 8s settle delay on change,
  // waits when blocked, never retries same digest after failure.
  const luoTaustaAjastin = (opt = {}) => {
    const tarkistusMs = opt.tarkistusMs != null ? Number(opt.tarkistusMs) : TAUSTA_TARKISTUS_MS;
    const viiveMs = opt.viiveMs != null ? Number(opt.viiveMs) : TAUSTA_VIIVE_MS;
    let viimeTiiviste = '';
    let muuttuiAt = 0;
    let kuvattuTiiviste = '';
    let epaonnistunutTiiviste = '';
    let viimeTarkistusAt = -Infinity;
    let kaynnissa = false;

    const pitaisiTarkistaa = (nytMs) => (Number(nytMs) - viimeTarkistusAt) >= tarkistusMs;

    const tarkista = ({ nytMs = 0, tiiviste = '', voiKuvata = true } = {}) => {
      const nyt = Number(nytMs) || 0;
      viimeTarkistusAt = nyt;
      if (!tiiviste) return { kuvaa: false, syy: 'tyhja' };
      if (kaynnissa) return { kuvaa: false, syy: 'kaynnissa' };
      if (tiiviste !== viimeTiiviste) {
        viimeTiiviste = tiiviste;
        muuttuiAt = nyt;
      }
      if (tiiviste === kuvattuTiiviste) return { kuvaa: false, syy: 'sama' };
      if (tiiviste === epaonnistunutTiiviste) return { kuvaa: false, syy: 'virhe-jo-kokeiltu' };
      // First capture runs once ready; subsequent room edits settle for viiveMs.
      if (kuvattuTiiviste && (nyt - muuttuiAt) < viiveMs) return { kuvaa: false, syy: 'odottaa-viivetta' };
      if (!voiKuvata) return { kuvaa: false, syy: 'estetty' };
      return { kuvaa: true, syy: kuvattuTiiviste ? 'muuttunut' : 'ensimmainen' };
    };

    const asetaKaynnissa = (v) => { kaynnissa = Boolean(v); };
    const merkitseKuvattu = (t) => { kuvattuTiiviste = t; epaonnistunutTiiviste = ''; kaynnissa = false; };
    const merkitseVirhe = (t) => { epaonnistunutTiiviste = t; kaynnissa = false; };
    const nollaa = () => {
      viimeTiiviste = '';
      muuttuiAt = 0;
      kuvattuTiiviste = '';
      epaonnistunutTiiviste = '';
      viimeTarkistusAt = -Infinity;
      kaynnissa = false;
    };

    return { pitaisiTarkistaa, tarkista, asetaKaynnissa, merkitseKuvattu, merkitseVirhe, nollaa };
  };

  const exportsObj = {
    HUONE,
    W,
    H,
    KORKEUS,
    PIKSELI,
    ISO_TYYPPI,
    ISO_RUUTU,
    PIENI_ID_OLETUS,
    PIENI_RUUTU_OLETUS,
    KC_AMPUJA_MS,
    KC_AMPUJA_REKYYLI_MS,
    KC_UUSINTA_MAX_MS,
    KC_UUSINTA_OSUMA_MS,
    KC_MAALI_MS,
    KC_UHRI_MS,
    KC_UHRI_OSUMA_MS,
    KC_DOWN_MS,
    KC_DOWN_LYHYT_MS,
    KC_KETJU_UHRI_MS,
    KC_KETJU_OSUMA_MS,
    KC_RUUHKA_UHRI_MS,
    KC_RUUHKA_OSUMA_MS,
    KC_RUUHKA_DOWN_MS,
    KC_RUUHKA_RAJA,
    LIVE_LAAJA_KESTO_MS,
    LIVE_SEURANTA_KESTO_MS,
    LIVE_PAIKALLAAN_MS,
    ARMO_MS,
    NUKKE_SILMAT_KENTTA_Y_MIN,
    VILKUILU_MIN_MS,
    VILKUILU_MAX_MS,
    VILKUILU_PX,
    VILKUILU_LIIKE_MS,
    NUKKE_SILMAT_LUKKO_MS,
    TOISTO_HISTORIA_MS,
    TOISTO_ENNEN_MS,
    TOISTO_LOPPU_MS,
    TOISTO_LIIKE_MAX_MS,
    TOISTO_KAMERA_TIMEOUT_MS,
    NUKKE_SILMAT_ZOOM,
    onkoNukenKentalla,
    nakyykoNukenSilmin,
    luoNukkeSilmat,
    luoLiikeHistoria,
    luoLiikeToisto,
    laskeTahranPalat,
    laskeToistoKamera,
    luoAskelKello,
    TOISTO_PALKKI_MS,
    TOISTO_PALKKI_LYHYT_MS,
    TOISTO_LIIKE_MIN_MS,
    TOISTO_HIDASTUS_MIN,
    toistoNopeus,
    himmennaEdesta,
    TOISTO_EDESSA_ALFA,
    TOISTO_JALKAVARA,
    nayteHetkella,
    kopioiAsento,
    luoVilkuilu,
    valitseVihreat,
    mahtuvatKuvaan,
    luoVihreaReitti,
    laskeKatseKohde,
    laskeSilmanLiike,
    laskeNukkeSilmatLukko,
    NUKKE_SILMAT_PALKKI,
    onkoKameraPerilla,
    NUKKE_SILMAT_LUKKO_PX,
    MAALI_Y_MIN,
    MAALI_Y_MAX,
    LIVE_SEURANTA_ZOOM,
    KAATUNUT_ISO_ZOOM,
    LAHI_PUOLI_PX,
    NUKKE_ID,
    NUKKE_YLA_PX,
    nukkeKuvaKamerasta,
    uusinnanKulma,
    laskeKiikariRajaus,
    laskeUusinnanKierto,
    kulkuSuunta,
    kiikarinZoom,
    VARTIJA_YLA_PX,
    tappokuvanZoom,
    KAMERAT,
    ISO_KAMERA,
    haeKamera,
    laskeKierto,
    onkoMaalinLahella,
    pelaajaMaalinLahella,
    laskeNukkeRajaus,
    laskeMaaliRajaus,
    valitseLiveKameraVaihe,
    kuvaan,
    isoKuvaan,
    sovitaLahikuva,
    sovitaPuolikuva,
    lahikuvanKeski,
    LAHI_YLA,
    LAHI_ALA,
    laskeRuutuMuunnos,
    laskeKangasKoko,
    kalusteAvain,
    peitonRaja,
    valitseKillCamKamera,
    samaAmpuja,
    laskeKillCamAjat,
    uhrinLiike,
    uusinnanHetki,
    tahtaysKohteella,
    killCamVaihe,
    valitseLiveKamera,
    valitseSeurattava,
    onPeitossa,
    luoLiveOhjaaja,
    TAUKO_VUOROT,
    kohtiKaannos,
    naytaKulmaruutu,
    KOHTI_KAANTO_MS,
    KOHTI_ASKEL_MS,
    KOHTI_ASENNOT,
    vuoroTauluSaa,
    laskeTahtaysKorkeus,
    interpoloiPolku,
    laskeRajaus,
    luoKillCamJono,
    lyhytNimi,
    TAUSTA_TARKISTUS_MS,
    TAUSTA_VIIVE_MS,
    KAYTETYT_KAMERAT,
    huoneTiiviste,
    onMobiiliLaite,
    luoTaustaAjastin,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exportsObj;
  }

  // ---- Browser runtime ----
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => {};
  const vanhaTv = window.tv1369;
  if (vanhaTv) { const pura = vanhaTv.pura || vanhaTv.pois; if (typeof pura === 'function') pura(); }

  const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
  const kuplaHuone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
  if (!e || kuplaHuone !== HUONE) {
    window.tv1369 = Object.assign({ pois: () => {} }, exportsObj);
    return () => {};
  }

  const KUVAT = String(window.SQUID_TV_KUVAT || KUVAT_OLETUS);
  const VERI_URL = (() => {
    const b = window.SQUID_VERIKUVAT || VERI_KUVAPOLKU_OLETUS;
    return b.endsWith('/') ? b : b + '/';
  })();

  let paalla = true;
  let raf = 0;
  let tvId = PIENI_ID_OLETUS;
  let tvRuutu = Object.assign({}, PIENI_RUUTU_OLETUS);
  let isoIdMuisti = null;
  let nakyy = false;
  let kangasMuisti = null;
  let ala = '';
  let viimePiirtoAvain = '';
  const jono = luoKillCamJono((m) => liikeToisto.odottaaPunaista(Number(m.kohdeId)));
  let viimePeliVaihe = null;
  const liveOhjaaja = luoLiveOhjaaja();
  const nukkeSilmat = luoNukkeSilmat();
  const liikeToisto = luoLiikeToisto();
  const uhriMuisti = luoLiikeHistoria(LIIKE_MUISTI_MS);
  const vilkuilu = luoVilkuilu();
  const vihreaReitti = luoVihreaReitti();
  const katseita = new Map(); // palvelimen arpoma vihreiden määrä: sama kaikilla sivuilla ja mukana palvelimen varaamassa ajassa
  let katseX = null; // mihin nukke katsoi viimeksi, myös uusinnan jälkeen
  const tila = {
    tila: 'live',
    kamera: 'a1',
    vaihe: 'wide',
    kohdeId: null,
    katseId: null,
    lukittuId: null,
    toistoId: null,
    toistoMs: null,
    liikkujat: [],
    ruudut: { pieni: false, iso: false },
    seurattuId: null,
    piirrot: 0,
    odotti: 0, // ruutuja, joilla edellinen kuva pidettiin, koska kameran tausta latautui
    odottiKamera: null,
    nukkePiirrot: 0,
    luettu: 0,
    muistista: 0,
    ohitettuPiilo: 0,
    uusinta: null, // mittaus: uhri x y suunta-huoneessa suunta-kuvassa asento askelkuva
    jonossa: 0,
    virhe: null,
    taustat: { lahde: 'webp', kuvattu: 0, ms: 0, virhe: null },
  };
  const taustaAjastin = luoTaustaAjastin();
  let kuvausAbort = false;

  // Master offscreen canvas for big screen (480x345)
  const kuva = document.createElement('canvas');
  kuva.width = W;
  kuva.height = H;
  const cx = kuva.getContext('2d', { alpha: false });

  // Intermediate half-size canvas for smooth >2x downscaling
  const puoliKangas = document.createElement('canvas');
  puoliKangas.width = Math.round(W / 2);
  puoliKangas.height = Math.round(H / 2);
  const puoliCtx = puoliKangas.getContext('2d', { alpha: false });

  // Overlay layer (matches huoneet/1161-tv.js: above lights z:1, below speech bubbles z:20, pointer-events:none)
  const kerros = document.createElement('div');
  kerros.id = 'tv1369';
  kerros.setAttribute('data-squid1369', 'killcam');
  kerros.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;pointer-events:none;z-index:2;display:none';

  // The same picture once more above the speech bubbles (z 20), half transparent: a bubble on the screen no longer hides
  // the game (owner 1.1.2027 02:46). On the bare screen the two identical pictures look like one.
  const KUPLA_PEITTO = 0.5;
  const kuplaKerros = document.createElement('div');
  kuplaKerros.id = 'tv1369-kuplat';
  kuplaKerros.style.cssText = `position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;pointer-events:none;z-index:21;opacity:${KUPLA_PEITTO};display:none`;
  const paivitaKuplaKuva = (slot) => {
    const { c, c2 } = slot;
    if (c2.style.cssText !== c.style.cssText) c2.style.cssText = c.style.cssText;
    if (!slot.nakyy) return;
    if (c2.width !== c.width || c2.height !== c.height) { c2.width = c.width; c2.height = c.height; }
    slot.ctx2.drawImage(c, 0, 0);
  };

  const teeRuutuSlot = (nimi) => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    c.setAttribute('data-ruutu', nimi);
    c.style.cssText = `position:absolute;left:0;top:0;width:${W}px;height:${H}px;transform-origin:0 0;display:none;pointer-events:none`;
    kerros.appendChild(c);
    const c2 = document.createElement('canvas');
    c2.width = W;
    c2.height = H;
    kuplaKerros.appendChild(c2);
    return { nimi, c, c2, ctx2: c2.getContext('2d', { alpha: false }), ctx: c.getContext('2d', { alpha: false }), nakyy: false, muunnos: '', synced: false };
  };
  // Doll picture-in-picture, composited onto both screens
  const nukkeKangas = document.createElement('canvas');
  nukkeKangas.width = NUKKE_KULMA.w * 2;
  nukkeKangas.height = NUKKE_KULMA.h * 2;
  const nukkeCtx = nukkeKangas.getContext('2d', { alpha: false });
  let nukkePiirretty = false;
  const pieniSlot = teeRuutuSlot('pieni');
  const isoSlot = teeRuutuSlot('iso');
  document.body.appendChild(kerros);
  document.body.appendChild(kuplaKerros);

  // Doll sprite cache for small TV
  let nukkeAvain = '';
  let nukkeKuva = null;
  let nukkePiirrettyAvain = '__init__';
  const vapautaNukkeKuva = () => {
    if (nukkeKuva && nukkeKuva.kanvas) {
      try { nukkeKuva.kanvas.width = 0; nukkeKuva.kanvas.height = 0; } catch (err) {}
    }
    nukkeKuva = null;
  };
  const vapautaKangas = (k) => {
    if (k && k.kanvas) {
      try { k.kanvas.width = 0; k.kanvas.height = 0; } catch (err) {}
    }
  };
  const vapautaKameraKangas = (k) => {
    if (k && k.taustaOmistus && k.taustaValmis) {
      try { k.taustaValmis.width = 0; k.taustaValmis.height = 0; } catch (err) {}
    }
    if (k) {
      k.taustaOmistus = false;
      k.taustaValmis = null;
      k.savy = null;
    }
  };
  const haeKaytetytKamerat = () => [...KAMERAT, ISO_KAMERA].filter((k) => KAYTETYT_KAMERAT.includes(k.nimi));
  const voiKuvataTaustat = () => {
    if (!paalla || kuvausAbort || document.hidden) return false;
    if (jono.onAktiivinen()) return false;
    const apiPeli = window.squid1369Peli;
    if (!apiPeli) return false;
    if (apiPeli.kaukoputki) return false;
    if (typeof apiPeli.vaihe === 'function' && apiPeli.vaihe() !== 0) return false; // vain tauolla: kuvaus vie hetken laitteen tehoa
    if (typeof apiPeli.putki3dOhjain !== 'function' || typeof apiPeli.taustaKuvat !== 'function') return false;
    const ohj = apiPeli.putki3dOhjain();
    if (!ohj || typeof ohj.kuvaaTaustat !== 'function') return false;
    if (typeof ohj.onAuki === 'function' && ohj.onAuki()) return false;
    if (typeof ohj.onValmis === 'function' && !ohj.onValmis()) {
      if (typeof ohj.esikata === 'function') ohj.esikata();
      return false;
    }
    return true;
  };
  const ajaTaustaKuvaus = (tiiviste) => {
    const apiPeli = window.squid1369Peli;
    const ohj = apiPeli && typeof apiPeli.putki3dOhjain === 'function' ? apiPeli.putki3dOhjain() : null;
    if (!ohj || typeof ohj.kuvaaTaustat !== 'function') return;
    taustaAjastin.asetaKaynnissa(true);
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const kamerat = haeKaytetytKamerat();
    const kartta = new Map(kamerat.map((k) => [k.nimi, k]));
    const kuvat = apiPeli.taustaKuvat(tila.taustat.lahde === 'huone');
    if (kuvat && (kuvat.seinat === null || kuvat.kesken)) { taustaAjastin.asetaKaynnissa(false); return; } // huone täyttyy tai kuva latautuu vielä: uusi yritys seuraavalla tarkistuksella
    Promise.resolve(ohj.kuvaaTaustat(kamerat, {
      kuvat,
      peruttu: () => !paalla || kuvausAbort || document.hidden || jono.onAktiivinen() || Boolean(apiPeli.kaukoputki) || (typeof ohj.onAuki === 'function' && ohj.onAuki()),
      onKuva: (tulos) => {
        if (!paalla || kuvausAbort || !tulos) return;
        const k = kartta.get(tulos.nimi);
        if (!k) return;
        if (tulos.kanvas) {
          for (const im of [k.tausta, k.etaisyydet]) {
            if (im) { im.onload = null; im.onerror = null; im.src = ''; }
          }
          k.tausta = null;
          k.etaisyydet = null;
          if (k.taustaOmistus && k.taustaValmis) {
            try { k.taustaValmis.width = 0; k.taustaValmis.height = 0; } catch (err) {}
          }
          k.taustaValmis = tulos.kanvas;
          k.taustaOmistus = true;
          if (tulos.savy) k.savy = tulos.savy;
          tila.taustat.lahde = 'huone';
          tila.taustat.kuvattu++;
          tila.taustat.virhe = null;
          viimePiirtoAvain = '';
        }
      },
    })).then((tulokset) => {
      const ms = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);
      tila.taustat.ms = ms;
      if (Array.isArray(tulokset) && tulokset.length === kamerat.length) {
        taustaAjastin.merkitseKuvattu(tiiviste);
      } else {
        taustaAjastin.asetaKaynnissa(false);
      }
    }).catch((err) => {
      tila.taustat.virhe = String((err && err.message) || err);
      taustaAjastin.merkitseVirhe(tiiviste);
    });
  };
  const tarkistaTaustat = (nyt) => {
    if (!paalla || kuvausAbort || !taustaAjastin.pitaisiTarkistaa(nyt)) return;
    if (onMobiiliLaite(typeof navigator !== 'undefined' ? navigator : null, window)) {
      taustaAjastin.tarkista({ nytMs: nyt, tiiviste: '', voiKuvata: false });
      return;
    }
    const lattia = e.getRoomObjects ? e.getRoomObjects(HUONE, 10) || [] : [];
    const seina = e.getRoomObjects ? e.getRoomObjects(HUONE, 20) || [] : [];
    const tiiviste = huoneTiiviste(lattia, seina);
    if (tiiviste === VALMIS_TIIVISTE && tila.taustat.lahde === 'webp') { taustaAjastin.merkitseKuvattu(tiiviste); return; } // valmiit kuvat ovat tästä huoneesta
    const paatos = taustaAjastin.tarkista({ nytMs: nyt, tiiviste, voiKuvata: voiKuvataTaustat() });
    if (paatos.kuvaa) ajaTaustaKuvaus(tiiviste);
  };
  const haeKalusteKuva = (id) => {
    const apiPeli = window.squid1369Peli;
    if (!apiPeli || typeof apiPeli.kalusteKuva !== 'function') return null;
    try { return apiPeli.kalusteKuva(id) || null; } catch (err) { return null; }
  };

  // Lazy image loader for camera backgrounds & depth maps
  const haeKuva = (k, tyyppi) => {
    const prop = tyyppi === 'bg' ? 'tausta' : 'etaisyydet';
    if (k[prop] || (tyyppi === 'bg' && k.taustaValmis) || (tyyppi === 'syv' && k.savy)) return;
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => {
      if (!paalla) return;
      if (tyyppi === 'bg') {
        k.taustaValmis = im;
      } else {
        const dw = k.dw || k.w;
        const dh = k.dh || k.h;
        const c = document.createElement('canvas');
        c.width = dw;
        c.height = dh;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(im, 0, 0, dw, dh);
        const px = new Uint32Array(g.getImageData(0, 0, dw, dh).data.buffer);
        k.savy = Uint8Array.from(px, (v) => v & 255);
        k.etaisyydet = null;
        c.width = 0; c.height = 0;
      }
      viimePiirtoAvain = '';
    };
    im.onerror = () => {
      if (paalla) k[prop] = null;
    };
    im.src = KUVAT + k.nimi + (tyyppi === 'syv' ? '-syvyys' : '') + '.webp?v=' + TAUSTA_VERSIO;
    k[prop] = im;
  };

  const lataaKamera = (k) => {
    haeKuva(k, 'bg');
    haeKuva(k, 'syv');
  };
  // Taustan latautuessa edellinen kuva jää ruudulle: puolivalmis kamera näytti pelkkää hiekkaa.
  const kameraValmis = (k) => {
    lataaKamera(k);
    if (k.taustaValmis && k.savy) return true;
    tila.odotti++;
    tila.odottiKamera = k.nimi;
    return false;
  };
  // Kaikki kuvat haetaan heti huoneeseen tultaessa, ei vasta kameran ensimmäisellä vuorolla.
  let esiladattu = false;
  const esilataa = () => {
    if (esiladattu) return;
    esiladattu = true;
    for (const k of haeKaytetytKamerat()) lataaKamera(k);
    for (const nimi of ['tausta', ...KOHTI_ASENNOT]) haeKohtiKuva(nimi);
    lataaVerikuvat();
    lataaHiekka();
  };

  // Lazy-load seamless sand tile for crisp isometric close-ups
  let hiekkaKuva = null;
  let hiekkaKuvio = null;
  let hiekkaLadataan = false;
  const lataaHiekka = () => {
    if (hiekkaLadataan) return;
    hiekkaLadataan = true;
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => {
      if (!paalla) return;
      hiekkaKuva = im;
      try { hiekkaKuvio = cx.createPattern(im, 'repeat'); } catch (err) { hiekkaKuvio = null; }
      viimePiirtoAvain = '';
    };
    im.onerror = () => { if (paalla) hiekkaLadataan = false; };
    im.src = KUVAT + 'hiekka.webp';
  };

  // Lazy-load room's own blood images (from 1369-veri.js asset folder)
  let veriLammikko = null;
  let veriRoiske = null;
  let veriLadataan = false;
  const lataaVerikuvat = () => {
    if (veriLadataan) return;
    veriLadataan = true;
    const im1 = new Image();
    im1.crossOrigin = 'anonymous';
    im1.onload = () => { if (paalla) veriLammikko = im1; };
    im1.src = VERI_URL + 'lammikko1.png';
    const im2 = new Image();
    im2.crossOrigin = 'anonymous';
    im2.onload = () => { if (paalla) veriRoiske = im2; };
    im2.src = VERI_URL + 'roiskeet1.png';
  };

  // ---- Avatar extraction & per-character caching (own canvas per character) ----
  const mallit = new Map();
  let piirtaja = null;
  const renderoija = () => {
    if (piirtaja) return piirtaja;
    try {
      const rc = e.getRoomInstanceRenderingCanvas(HUONE, 1);
      const disp = rc && rc._display && rc._display.children;
      const floor = disp && disp.find((q) => /^plane\.floor@/.test(q.tag || ''));
      const ev = floor && floor.texture && floor.texture.source && floor.texture.source._events && floor.texture.source._events.update;
      const hit = [].concat(ev || []).map((l) => l && l.context).find((q) => q && q._renderer);
      piirtaja = hit ? hit._renderer : null;
    } catch (err) {
      piirtaja = null;
    }
    return piirtaja;
  };

  const vapautaMalli = (m) => {
    if (!m) return;
    try { if (m.avatar) m.avatar.dispose(); } catch (err) {}
    try { if (m.makuuAvatar) m.makuuAvatar.dispose(); } catch (err) {}
    m.avatar = null;
    m.makuuAvatar = null;
    if (m.peite) { m.peite.width = 0; m.peite.height = 0; m.peite = null; }
    if (m.omaKangas) { m.omaKangas.width = 0; m.omaKangas.height = 0; m.omaKangas = null; }
    if (m.kuvat) {
      for (const c of m.kuvat.values()) { try { c.width = 0; c.height = 0; } catch (err) {} }
      m.kuvat.clear();
    }
    if (m.aariviivat) {
      for (const entry of m.aariviivat.values()) {
        const cc = entry && entry.c ? entry.c : entry;
        if (cc) { try { cc.width = 0; cc.height = 0; } catch (err) {} }
      }
      m.aariviivat.clear();
    }
  };

  const poistaMalli = (id) => {
    vapautaMalli(mallit.get(id));
    mallit.delete(id);
  };

  // Least recently used pictures go first: every direction, head turn and step has its own canvas.
  const muistaKuva = (kartta, avain, arvo) => {
    kartta.delete(avain);
    kartta.set(avain, arvo);
    while (kartta.size > KUVIA_PER_HAHMO) kartta.delete(kartta.keys().next().value);
  };

  const kuvanAvain = (o, pohja) => {
    const osat = o.collectBodyPartImages('full');
    const pelin = o.getFrameKey(pohja, osat);
    const d = o._avatarSpriteData;
    if (!pelin || (d && (d.colorTransform || d.paletteIsGrayscale))) return pelin;
    let a = pelin.split('|', 1)[0];
    for (const p of osat) {
      if (p.image) {
        const r = p.regPoint;
        const x = Math.floor(r.x);
        const y = Math.floor(r.y);
        for (const q of p.image.children) {
          if (q.texture !== q.texture.constructor.EMPTY) {
            a += '|' + [q.texture.uid, x + q.x, y + q.y, q.scale.x, q.tint].join();
          }
        }
      }
    }
    return a;
  };

  // Uusien hahmokuvien teko yhdessä ruudussa. Kameran vaihtuessa ja kierroksen alussa kaikki tarvitsevat uuden kuvan yhtä aikaa:
  // yli menevät näyttävät edellisen kuvansa vielä muutaman ruudun ajan.
  const MALLI_TYO_MS = 10;
  let malliTyoMs = 0;

  // pakko: true = makaa, 'std' tai 'mv' = seisoo tai kävelee, vaikka hahmo makaisi jo huoneessa
  const mallinKuva = (m, vis, kierto, pakko = false) => {
    const pakotaMakuu = pakko === true;
    const askel = lueAskel(vis);
    // Moving but reported as standing, or the other way round: the picture follows the real movement.
    const korjattu = pakko || vis._posture === 'lay' || vis._posture === 'sit' ? '' : onKavely(vis) ? (vis._posture === 'mv' ? '' : 'mv') : vis._posture === 'mv' ? 'std' : '';
    const pakkoAsento = pakotaMakuu ? 'lay' : (pakko || korjattu);
    const a = vis && vis._avatarImage;
    if (!a || !a._actions || (a.isPlaceholder && a.isPlaceholder())) return null;
    const asu = vis._figure + '|' + vis._gender;
    if (!m.avatar || m.asu !== asu) {
      vapautaMalli(m);
      const uusi = vis._data.createAvatarImage(vis._figure, 64, vis._gender);
      if (!uusi || (uusi.isPlaceholder && uusi.isPlaceholder())) {
        if (uusi) uusi.dispose();
        return null;
      }
      Object.assign(m, { avatar: uusi, asu, toiminnot: null, avain: '', kuvat: new Map(), aariviivat: new Map(), kuva: null, peite: null, omaKangas: null, makuuAvatar: null });
    }
    const o = m.avatar;
    // Makuukuvia on vain suunnissa 2 ja 4, muissa kuva olisi tyhjä.
    const suoraKatse = (a._mainDirection + kierto + 8) % 8;
    // Istumakuvia on vain parillisissa suunnissa, parittomassa peli piirtäisi seisovan.
    const katse = !pakkoAsento && vis._posture === 'sit' ? [0, 2, 2, 2, 4, 4, 6, 6][suoraKatse] : suoraKatse;
    const runko = pakotaMakuu && katse !== 2 && katse !== 4 ? (katse === 3 || katse === 5 || katse === 0 ? 4 : 2) : katse;
    const paa = pakotaMakuu ? runko : (a._headDirection + kierto + 8) % 8;
    const vaihe = pakkoAsento
      ? (pakkoAsento === 'mv' ? (askel !== null ? askel : Math.floor(Date.now() / ASKEL_KUVA_MS) % KAVELY) : 0)
      : (askel !== null ? askel : 0);
    const avain = m.numero + '|' + runko + '|' + paa + '|' + vaihe + '|' + (pakkoAsento ? '!' + pakkoAsento : vis._posture);
    if ((pakkoAsento || m.toiminnot === a._actions) && m.avain === avain && m.kuva) return m.kuva;

    if (pakkoAsento) {
      o.initActionAppends();
      o.appendAction('posture', pakkoAsento);
      o.endActionAppends();
      m.toiminnot = null;
    } else if (m.toiminnot !== a._actions) {
      o._actions = a._actions.map((t) => new t.constructor(t.actionType, t.actionParameter, t.startFrame));
      o._actionsSorted = false;
      o.endActionAppends();
      m.toiminnot = a._actions;
    }

    o.setDirection('full', runko - o._directionOffset);
    if (paa !== runko && !pakotaMakuu) o.setDirection('head', paa - o._directionOffset);
    if (o._frameCounter > vaihe) o.resetAnimationFrameCounter();
    if (o._frameCounter !== vaihe) o.updateAnimationByFrames(vaihe - o._frameCounter);
    m.avain = avain;

    const pohja = o._structure.getCanvas(o._scale, o._mainAction.definition.geometryType);
    const kAvain = kuvanAvain(o, pohja) + (pakotaMakuu ? '|lay' : '');
    let c = kAvain && m.kuvat.get(kAvain);
    const asentoRyhma = (q) => (q === 'mv' ? 'std' : q); // lähdössä kaikki vaihtavat seisomisesta kävelyyn samassa ruudussa
    const edellinen = m.kuva && pakko === false && m.kuva.asento === asentoRyhma(pakkoAsento || vis._posture) ? m.kuva : null; // numerot vaihtuvat lähdössä kaikilta: vanha saa näkyä muutaman ruudun
    if (!c && edellinen && malliTyoMs >= MALLI_TYO_MS) { m.avain = ''; return edellinen; }
    const tyoAlku = performance.now();
    if (!c) {
      const r = renderoija();
      const t = r && o.processAsTexture('full', false);
      if (!t) { m.avain = ''; return null; }
      c = r.texture.generateCanvas(t);
      tila.luettu++;
      if (kAvain) muistaKuva(m.kuvat, kAvain, c);
    } else {
      muistaKuva(m.kuvat, kAvain, c);
      tila.muistista++;
    }
    const [sx = 0, sy = 0] = o.getCanvasOffsets() || [];
    const offset = pakkoAsento ? 0 : (vis._postureOffset || 0);
    let drawC = c;
    let drawScale = 1;
    const numApi = typeof window !== 'undefined' && window.squidNumerot;
    if (numApi && typeof numApi.kuva === 'function') {
      if (Number.isInteger(m.numero)) {
        try {
          const nk = numApi.kuva(
            { figure: vis._figure, sex: vis._gender, numero: m.numero, vartija: false },
            c,
            {
              numero: m.numero,
              suunta: runko,
              asento: pakkoAsento || vis._posture || 'std',
              vaihe,
              sukupuoli: vis._gender || 'M',
              kuvaAvain: (kAvain || '') + '|n' + m.numero,
            },
          );
          if (nk) {
            drawC = nk;
            drawScale = numApi.S || 2;
          }
        } catch (err) {}
      }
    }
    malliTyoMs += performance.now() - tyoAlku;
    return (m.kuva = { asento: asentoRyhma(pakkoAsento || vis._posture), c: drawC, w: c.width, h: c.height, s: drawScale, x: c.width / 2 - sx, y: c.height - 16 - sy - offset, kAvain });
  };

  // Hahmon näkyvät rajat jalkapisteestä. Kävelyn ja kääntymisen kuvat yhdistetään, jotta rajaus ei nyi.
  const kuvanRajat = new WeakMap();
  const lueKuvanRajat = (c) => {
    let r = kuvanRajat.get(c);
    if (r) return r;
    r = { x0: 0, y0: 0, x1: c.width, y1: c.height };
    try {
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
      for (let y = 0; y < c.height; y++) {
        for (let x = 0; x < c.width; x++) {
          if (d[(y * c.width + x) * 4 + 3] < 24) continue;
          if (x < x0) x0 = x;
          if (x >= x1) x1 = x + 1;
          if (y < y0) y0 = y;
          if (y >= y1) y1 = y + 1;
        }
      }
      if (x1 > x0 && y1 > y0) r = { x0, y0, x1, y1 };
    } catch (err) {}
    kuvanRajat.set(c, r);
    return r;
  };
  const hahmonRajat = (q, makaa, h) => {
    if (!q.m.rajat || q.m.rajat.asu !== q.m.asu) q.m.rajat = { asu: q.m.asu };
    const avain = makaa ? 'maku' : 'pysty';
    if (h) {
      const b = lueKuvanRajat(h.c);
      const sc = h.s || 1;
      const u = { yla: h.y - b.y0 / sc, ala: b.y1 / sc - h.y, vasen: h.x - b.x0 / sc, oikea: b.x1 / sc - h.x };
      const v = q.m.rajat[avain];
      q.m.rajat[avain] = v ? {
        yla: Math.max(v.yla, u.yla), ala: Math.max(v.ala, u.ala), vasen: Math.max(v.vasen, u.vasen), oikea: Math.max(v.oikea, u.oikea),
      } : u;
    }
    return q.m.rajat[avain] || null;
  };
  const RAJAT_OLETUS = { yla: 110, ala: 8, vasen: 32, oikea: 32 };

  // Kohteen punaisen merkin laatikko TV-kuvassa: hahmon näkyvät rajat ruudulla.
  const kohdeMerkinPaikka = (r, b, vasen, yla, s, makaako = false) => ({
    x: (r.x - b.vasen * r.koko - vasen) * s,
    y: (r.y - b.yla * r.koko - yla) * s,
    w: (b.vasen + b.oikea) * r.koko * s,
    h: (b.yla + b.ala) * r.koko * s,
    sk: Math.max(1, r.koko * s),
    makaako: Boolean(makaako),
  });

  // Per-character foreground occlusion mask (own canvas, no shared atlas!)
  // Makaavan asennon siirtymä veisi jalat lattian alle, jolloin lattia peittäisi koko hahmon.
  const jalkaZ = (q) => (q.vis._posture === 'lay' ? q.z : q.z - (q.vis._postureOffset || 0) * PIKSELI);

  const leikkaaEdesta = (m, k, c, r, h, vasen, yla, s, jalat, eiPeittoa = false) => {
    const lw = (h && h.w) || c.width;
    const lh = (h && h.h) || c.height;
    const ax = Math.round((r.x - h.x * r.koko - vasen) * s);
    const ay = Math.round((r.y - h.y * r.koko - yla) * s);
    const aw = Math.round(lw * r.koko * s);
    const ah = Math.round(lh * r.koko * s);
    if (ax >= W || ay >= H || ax + aw <= 0 || ay + ah <= 0 || aw <= 0 || ah <= 0) return null;
    if (!k.savy || eiPeittoa) return { c, ax, ay, aw, ah, peitetty: false };

    const dw = k.dw || k.w;
    const dh = k.dh || k.h;
    const sx0 = Math.max(0, Math.floor(r.x - h.x * r.koko));
    const sy0 = Math.max(0, Math.floor(r.y - h.y * r.koko));
    const sx1 = Math.min(k.w, Math.ceil(r.x + (lw - h.x) * r.koko));
    const sy1 = Math.min(k.h, Math.ceil(r.y + (lh - h.y) * r.koko));
    if (sx1 <= sx0 || sy1 <= sy0) return { c, ax, ay, aw, ah, peitetty: false };

    const pw = Math.max(1, sx1 - sx0);
    const ph = Math.max(1, sy1 - sy0);
    const scaleX = dw / k.w;
    const scaleY = dh / k.h;
    let osui = false;
    for (let j = sy0; j < sy1 && !osui; j += 2) {
      const raja = peitonRaja(k, r.etaisyys, jalat, j);
      const dj = Math.min(dh - 1, Math.floor(j * scaleY));
      for (let i = sx0; i < sx1; i += 2) {
        const di = Math.min(dw - 1, Math.floor(i * scaleX));
        if (k.savy[dj * dw + di] < raja) { osui = true; break; }
      }
    }
    if (!osui) return { c, ax, ay, aw, ah, peitetty: false };

    if (!m.omaKangas) m.omaKangas = document.createElement('canvas');
    if (m.omaKangas.width !== aw || m.omaKangas.height !== ah) {
      m.omaKangas.width = aw;
      m.omaKangas.height = ah;
    }
    const g = m.omaKangas.getContext('2d');
    g.clearRect(0, 0, aw, ah);
    g.imageSmoothingEnabled = false;
    g.drawImage(c, 0, 0, aw, ah);

    if (!m.peite) m.peite = document.createElement('canvas');
    if (m.peite.width !== pw || m.peite.height !== ph) {
      m.peite.width = pw;
      m.peite.height = ph;
    }
    const pg = m.peite.getContext('2d');
    const img = pg.createImageData(pw, ph);
    const out = new Uint32Array(img.data.buffer);
    for (let y = 0; y < ph; y++) {
      const j = sy0 + y;
      const raja = peitonRaja(k, r.etaisyys, jalat, j);
      const dj = Math.min(dh - 1, Math.floor(j * scaleY));
      const row = y * pw;
      for (let x = 0; x < pw; x++) {
        const di = Math.min(dw - 1, Math.floor((sx0 + x) * scaleX));
        if (k.savy[dj * dw + di] < raja) out[row + x] = 0xffffffff;
      }
    }
    pg.putImageData(img, 0, 0);

    g.globalCompositeOperation = 'destination-out';
    g.drawImage(m.peite, 0, 0, pw, ph, (sx0 - vasen) * s - ax, (sy0 - yla) * s - ay, pw * s, ph * s);
    g.globalCompositeOperation = 'source-over';
    return { c: m.omaKangas, ax, ay, aw, ah, peitetty: true };
  };

  // Blood pool (drawn under fallen character) and splatter/burst (drawn over character)
  const piirraVeriLammikko = (px, py, koko, ikaJalkeenMs) => {
    const t = Math.max(0, Math.min(1, ikaJalkeenMs / 900));
    const sk = Math.max(0.5, koko);
    if (veriLammikko && veriLammikko.naturalWidth) {
      const lw = 56 * sk * (0.45 + 0.55 * t);
      const lh = 28 * sk * (0.45 + 0.55 * t);
      cx.save();
      cx.globalAlpha = 0.88;
      cx.drawImage(veriLammikko, px - lw / 2, py - lh / 2 + 8 * sk, lw, lh);
      cx.restore();
    } else {
      cx.save();
      cx.globalAlpha = 0.85;
      cx.fillStyle = '#7d0a12';
      cx.beginPath();
      cx.ellipse(px, py + 8 * sk, 28 * sk * (0.45 + 0.55 * t), 14 * sk * (0.45 + 0.55 * t), 0, 0, Math.PI * 2);
      cx.fill();
      cx.restore();
    }
  };
  const piirraVeriRoiske = (px, py, koko, ikaJalkeenMs) => {
    const sk = Math.max(0.5, koko);
    // Sama hiukkasroiske kuin kiikarissa (omistaja 1.1.2027 02:18). Kuva on varalla, jos pelin skripti puuttuu.
    const peli = typeof window !== 'undefined' ? window.squid1369Peli : null;
    if (peli && typeof peli.piirraIskuEfekti === 'function') {
      peli.piirraIskuEfekti(cx, { x1: px - 1, y1: py + 2, x2: px, y2: py, sk }, ikaJalkeenMs);
      return;
    }
    if (veriRoiske && veriRoiske.naturalWidth && ikaJalkeenMs < 550) {
      const rw = 54 * sk * (0.6 + 0.5 * (ikaJalkeenMs / 550));
      const rh = 42 * sk * (0.6 + 0.5 * (ikaJalkeenMs / 550));
      cx.save();
      cx.globalAlpha = Math.max(0, Math.min(1, (550 - ikaJalkeenMs) / 250));
      cx.drawImage(veriRoiske, px - rw / 2, py - rh / 2, rw, rh);
      cx.restore();
    } else if (!veriRoiske && ikaJalkeenMs < 650) {
      const p = ikaJalkeenMs / 650;
      const arpa = (n) => { const q = Math.sin(n * 127.1 + 311.7) * 43758.5453; return q - Math.floor(q); };
      cx.save();
      cx.globalAlpha = Math.min(1, (1 - p) * 2);
      for (let i = 0; i < 24; i++) {
        const vx = (arpa(i) - 0.5) * 60;
        const vy = -(arpa(i + 50) * 42) + 8;
        const bx = px + vx * p * sk;
        const by = py + (vy * p + 40 * p * p) * sk;
        const sz = Math.max(2, Math.round((i % 3 ? 3 : 5) * sk));
        cx.fillStyle = i % 3 ? '#b3121d' : '#6e0a12';
        cx.fillRect(Math.round(bx), Math.round(by), sz, sz);
      }
      cx.restore();
    }
  };

  // Seamless sand floor for crisp close-up shots (fallback when 3D bg missing)
  const piirraHiekkaLattia = (fx, fy, zoom) => {
    lataaHiekka();
    cx.save();
    cx.fillStyle = '#d4c196';
    cx.fillRect(0, 0, W, H);
    if (hiekkaKuvio) {
      const ox = (-(fx - fy) * ISO_RUUTU_W * zoom) % 96;
      const oy = (-(fx + fy) * ISO_RUUTU_H * zoom) % 96;
      cx.translate(Math.round(ox), Math.round(oy));
      cx.fillStyle = hiekkaKuvio;
      cx.fillRect(-192, -192, W + 384, H + 384);
      cx.setTransform(1, 0, 0, 1, 0, 0);
    }
    cx.restore();
  };

  // Room blood stains (1369-veri.js) on the sand, same images and spots as in the room
  const piirraTahrat = (fx, fy, zoom, ohita = null) => {
    const sv = window.squidVeri;
    if (!sv || typeof sv.tahrat !== 'function') return;
    cx.save();
    cx.imageSmoothingEnabled = false;
    for (const t of sv.tahrat()) {
      if (ohita && Math.hypot(t.x - ohita.x, t.y - ohita.y) < 1.2) continue;
      const p = isoKuvaan(t.x, t.y, t.z, fx, fy, zoom);
      cx.drawImage(t.kanvas, p.x + t.ox * zoom, p.y + t.oy * zoom, t.kanvas.width * zoom, t.kanvas.height * zoom);
    }
    cx.restore();
  };

  const tahraAvain = () => {
    const sv = window.squidVeri;
    return sv && typeof sv.maara === 'function' ? sv.maara() : 0;
  };

  // Same stains lying on the sand in a perspective shot: each image cell is mapped through the ground plane.
  const piirraTahratMaahan = (k, vasen, yla, s, ohita = null) => {
    const sv = window.squidVeri;
    if (!sv || typeof sv.tahrat !== 'function') return;
    cx.save();
    cx.imageSmoothingEnabled = true;
    for (const t of sv.tahrat()) {
      if (!t.kanvas || !t.kanvas.width || !t.kanvas.height) continue;
      if (ohita && Math.hypot(t.x - ohita.x, t.y - ohita.y) < 1.2) continue;
      for (const o of laskeTahranPalat(k, t, vasen, yla, s)) {
        cx.save();
        cx.transform(o.a, o.b, o.c, o.d, o.e, o.f);
        cx.drawImage(t.kanvas, o.sx, o.sy, o.sw, o.sh, 0, 0, o.sw, o.sh);
        cx.restore();
      }
    }
    cx.restore();
  };

  // Draws isometric close-up background (3D pre-rendered ISO_KAMERA with coffins, or sand fallback)
  const piirraIsoTausta = (fx, fy, zoom, ohita = null) => {
    const k = ISO_KAMERA;
    lataaKamera(k);
    const keskus = kuvaan(k, fx, fy, 0);
    const vasen = keskus.x - W / 2 / zoom;
    const yla = keskus.y - H / 2 / zoom;
    if (k.taustaValmis) {
      cx.save();
      cx.fillStyle = '#dcc89a';
      cx.fillRect(0, 0, W, H);
      cx.imageSmoothingEnabled = true;
      cx.drawImage(k.taustaValmis, vasen, yla, W / zoom, H / zoom, 0, 0, W, H);
      piirraTahrat(fx, fy, zoom, ohita);
      if (nukkeKuva) {
        const np = isoKuvaan(NUKKE_PAIKKA.x, NUKKE_PAIKKA.y, NUKKE_PAIKKA.z, fx, fy, zoom);
        const kv = nukkeKuva.kanvas;
        cx.imageSmoothingEnabled = false;
        cx.drawImage(kv, np.x - (kv.width / 2) * zoom, np.y - kv.height * zoom, kv.width * zoom, kv.height * zoom);
      }
      cx.restore();
      return { k, vasen, yla, on3d: true };
    }
    piirraHiekkaLattia(fx, fy, zoom);
    piirraTahrat(fx, fy, zoom, ohita);
    return { k, vasen, yla, on3d: false };
  };

  // Draws regular isometric close-up with real game avatars (kierto: 0) and 3D depth occlusion
  const piirraIsoLahi = (hahmot, fx, fy, zoom, opts = {}) => {
    const bg = piirraIsoTausta(fx, fy, zoom);
    const kohdeId = Number(opts.kohdeId) || 0;
    const pakotaMakuuId = Number(opts.pakotaMakuuId) || 0;
    const vainKohde = Boolean(opts.vainKohde);
    const kohdePos = opts.kohdePos || null;

    if (opts.veri && Number.isFinite(opts.veri.x) && Number.isFinite(opts.veri.y)) {
      const vp = isoKuvaan(opts.veri.x, opts.veri.y, 0, fx, fy, zoom);
      piirraVeriLammikko(vp.x, vp.y, zoom * 0.72, opts.veri.ikaMs || 900);
    }

    const piirrettavat = [];
    for (const q of hahmot) {
      const onKohde = kohdeId && q.id === kohdeId;
      if (vainKohde && !onKohde) continue;
      const hx = onKohde && kohdePos ? kohdePos.x : q.x;
      const hy = onKohde && kohdePos ? kohdePos.y : q.y;
      const p = isoKuvaan(hx, hy, q.z, fx, fy, zoom);
      if (p.x < -220 || p.x > W + 220 || p.y < -220 || p.y > H + 260) continue;
      const makaa = (pakotaMakuuId && q.id === pakotaMakuuId) || q.vis._posture === 'lay';
      const h = mallinKuva(q.m, q.vis, 0, makaa);
      if (!h) continue;
      if (bg.on3d) {
        const r = kuvaan(bg.k, hx, hy, q.z);
        const pala = leikkaaEdesta(q.m, bg.k, h.c, r, h, bg.vasen, bg.yla, zoom, makaa ? q.z : jalkaZ(q), vainKohde);
        if (pala) piirrettavat.push(Object.assign({ etaisyys: p.etaisyys }, pala));
      } else {
        piirrettavat.push({
          c: h.c,
          ax: Math.round(p.x - h.x * zoom),
          ay: Math.round(p.y - h.y * zoom),
          aw: Math.round((h.w || h.c.width) * zoom),
          ah: Math.round((h.h || h.c.height) * zoom),
          etaisyys: p.etaisyys,
        });
      }
    }
    piirrettavat.sort((a, b) => a.etaisyys - b.etaisyys);
    cx.imageSmoothingEnabled = false;
    for (const p of piirrettavat) cx.drawImage(p.c, p.ax, p.ay, p.aw, p.ah);
    cx.imageSmoothingEnabled = true;
  };

  // Thin full-canvas crosshair with open center gap (no dark border or circle).
  const piirraTahtainRistikko = (x, y, aukko = 52, osuma = false) => {
    const r = Math.max(18, Number(aukko) || 52);
    cx.save();
    cx.strokeStyle = 'rgba(255,70,70,0.9)';
    cx.lineWidth = 1.5;
    cx.beginPath();
    cx.moveTo(0, y); cx.lineTo(x - r, y);
    cx.moveTo(x + r, y); cx.lineTo(W, y);
    cx.moveTo(x, 0); cx.lineTo(x, y - r);
    cx.moveTo(x, y + r); cx.lineTo(x, H);
    cx.stroke();

    if (osuma) {
      cx.strokeStyle = '#ffffff';
      cx.lineWidth = 2.5;
      cx.beginPath();
      for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        cx.moveTo(x + dx * (r + 4), y + dy * (r + 4));
        cx.lineTo(x + dx * (r + 18), y + dy * (r + 18));
      }
      cx.stroke();
    }
    cx.restore();
  };

  // Text pill for big screen only (shrinks font if needed to fit width).
  const piirraTekstiLaatta = (teksti, x, y, koko, vari = '#fff', align = 'left', maxLeveys = W - 24) => {
    const t = String(teksti || '');
    if (!t) return;
    let f = koko;
    cx.textBaseline = 'middle';
    cx.textAlign = align;
    cx.font = `700 ${f}px Ubuntu,sans-serif`;
    let tw = cx.measureText(t).width;
    while (tw + 16 > maxLeveys && f > 18) {
      f -= 2;
      cx.font = `700 ${f}px Ubuntu,sans-serif`;
      tw = cx.measureText(t).width;
    }
    const bx = align === 'center' ? x - tw / 2 - 8 : align === 'right' ? x - tw - 16 : x;
    cx.fillStyle = 'rgba(0,0,0,0.72)';
    cx.fillRect(Math.round(bx), Math.round(y - f * 0.68), Math.round(tw + 16), Math.round(f * 1.36));
    cx.fillStyle = vari;
    cx.fillText(t, Math.round(align === 'left' ? x + 8 : align === 'right' ? x - 8 : x), Math.round(y));
  };

  // Same seconds as the clock on the wall: round time while playing, countdown before the round.
  const lueAikaS = () => {
    try {
      const api = window.squid1369Peli;
      const t = api && typeof api.tila === 'function' ? api.tila() : null;
      if (!t) return null;
      const ms = t.vaihe === 0 ? (t.laskentaKaynnissa ? Number(t.jaljellaMs) : NaN) : Number(t.aikaMs);
      return Number.isFinite(ms) ? Math.max(0, Math.ceil(ms / 1000)) : null;
    } catch (err) {
      return null;
    }
  };

  const piirraYlarivi = (merkki, vari) => {
    piirraTekstiLaatta(merkki, 12, 28, 34, vari, 'left');
    const aikaS = lueAikaS();
    if (aikaS === null) return;
    const teksti = Math.floor(aikaS / 60) + ':' + String(aikaS % 60).padStart(2, '0');
    piirraTekstiLaatta(teksti, 12, 82, 52, aikaS <= 10 ? '#ff4040' : '#ffffff', 'left');
  };

  const piirraNukkeRuutu = () => {
    const o = e.getRoomObject ? e.getRoomObject(HUONE, NUKKE_ID, 10) : null;
    const avain = o ? kalusteAvain(o.visualization) : '';
    if (avain && avain !== nukkeAvain) {
      const uusi = haeKalusteKuva(NUKKE_ID);
      if (uusi && uusi.kanvas && uusi.kanvas.width > 0 && uusi.kanvas.height > 0) {
        vapautaNukkeKuva();
        nukkeKuva = uusi;
        nukkeAvain = avain;
        nukkePiirrettyAvain = '__new__';
      } else if (uusi) {
        vapautaKangas(uusi);
      }
    }
    const tilaAvain = nukkeKuva ? nukkeAvain : 'tyhja';
    if (tilaAvain === nukkePiirrettyAvain && nukkePiirretty) return false;
    nukkePiirrettyAvain = tilaAvain;
    const g = nukkeCtx;
    const pw = nukkeKangas.width;
    const ph = nukkeKangas.height;
    g.fillStyle = '#a6cdcc'; // same as the room's painted wall
    g.fillRect(0, 0, pw, ph);
    if (nukkeKuva && nukkeKuva.kanvas && nukkeKuva.kanvas.width > 0) {
      const src = nukkeKuva.kanvas;
      const cropH = Math.min(src.height, NUKKE_YLA_PX);
      const scale = Math.min((ph * 0.94) / cropH, (pw * 0.96) / src.width);
      const dw = Math.round(src.width * scale);
      const dh = Math.round(cropH * scale);
      const dx = Math.round((pw - dw) / 2);
      const dy = Math.round(ph * 0.06);
      g.imageSmoothingEnabled = false;
      g.drawImage(src, 0, 0, src.width, cropH, dx, dy, dw, dh);
      g.imageSmoothingEnabled = true;
    }
    nukkePiirretty = true;
    tila.nukkePiirrot++;
    return true;
  };

  const askelKello = luoAskelKello();
  const lueHuoneHahmot = () => {
    const lista = [];
    const nytMs = Date.now();
    const objs = e.getRoomObjects(HUONE, 100) || [];
    const maavartijat = (e.getRoomObjects(HUONE, 10) || [])
      .filter((o) => o && o.type === 'SG_Yvess5_Figurine1' && o.getLocation)
      .map((o) => o.getLocation())
      .filter((l) => l && l.z < 1);
    for (const o of objs) {
      const L = o && o.getLocation && o.getLocation();
      const vis = o && o.visualization;
      if (!L || !vis || !vis._data || !vis._data.createAvatarImage) continue;
      // Miinus-id on 1369-veri.js:n apuhahmo, ellei se ole testipelaaja.
      if (o.id < 0 && !(window.squid1369Testi && window.squid1369Testi.onBotti && window.squid1369Testi.onBotti(o.id))) continue;
      let m = mallit.get(o.id);
      if (!m) mallit.set(o.id, (m = { avatar: null, asu: '', toiminnot: null, avain: '', kuvat: new Map(), aariviivat: new Map(), kuva: null, peite: null, omaKangas: null, numero: null }));
      const numeroHahmot = window.squidNumeroHahmot;
      m.numero = numeroHahmot && typeof numeroHahmot.numero === 'function' ? numeroHahmot.numero(o.id) : null;
      askelVaiheet.set(vis, askelKello.paivita({ id: o.id, x: L.x, y: L.y, vis }, nytMs));
      lista.push({ id: o.id, o, x: L.x, y: L.y, z: L.z, L, vis, m, peitossa: onPeitossa(L, maavartijat) });
    }
    for (const id of [...mallit.keys()]) {
      if (!lista.some((q) => q.id === id)) poistaMalli(id);
    }
    askelKello.siivoa(new Set(lista.map((q) => q.id)));
    return lista;
  };

  const teeProj2D = () => {
    try {
      const geo = e.getRoomInstanceGeometry && e.getRoomInstanceGeometry(HUONE, 1);
      const rc = e.getRoomInstanceRenderingCanvas && e.getRoomInstanceRenderingCanvas(HUONE, 1);
      const o0 = (e.getRoomObjects(HUONE, 100) || [])[0] || (e.getRoomObjects(HUONE, 10) || [])[0];
      const Vec = o0 && o0.getLocation ? o0.getLocation().constructor : null;
      if (!geo || !Vec || typeof geo.getScreenPoint !== 'function') return null;
      const s = (rc && (rc._scale || rc.scale)) || 1;
      return (x, y, z) => {
        const p = geo.getScreenPoint(new Vec(x, y, z));
        return { x: p.x * s, y: p.y * s };
      };
    } catch (err) {
      return null;
    }
  };

  const luePeliVaihe = () => {
    const apiPeli = window.squid1369Peli;
    if (!apiPeli) return null;
    try {
      if (typeof apiPeli.vaihe === 'function') {
        const v = apiPeli.vaihe();
        return v === 0 || v === 1 || v === 2 || v === 3 ? v : null;
      }
      if (typeof apiPeli.tila === 'function') {
        const t = apiPeli.tila();
        const v = t && t.vaihe;
        return v === 0 || v === 1 || v === 2 || v === 3 ? v : null;
      }
    } catch (err) {}
    return null;
  };

  // Reads the doll furni's actual in-room state (0 = green/back, 1 = red/facing field).
  // Never uses server phase so the TV cannot spoil the doll turn early.
  const lueNukkeKatsoo = () => {
    try {
      const o = e.getRoomObject ? e.getRoomObject(HUONE, NUKKE_ID, 10) : null;
      if (!o) return false;
      if (typeof o.getState === 'function') {
        const s = Number(o.getState(0));
        if (Number.isFinite(s)) return s === 1;
      }
      if (o.model && typeof o.model.getValue === 'function') {
        const d = o.model.getValue('furniture_data');
        if (typeof d === 'string' && d.trim() !== '') {
          const n = Number(d);
          if (Number.isFinite(n)) return n === 1;
        }
      }
    } catch (err) {}
    return false;
  };

  // Same doll pictures as in the scope: the furniture picture is drawn for the room's own angle and looks wrong elsewhere.
  const haeNukkeKamerasta = (k) => {
    const q = nukkeKuvaKamerasta(k.pos, lueNukkeKatsoo());
    const im = haeKohtiKuva(q.nimi);
    return im ? { im, peilaus: q.peilaus, nimi: q.nimi } : null;
  };

  // Shared renderer for perspective cameras (falls back to sand floor + projected sprites if bg missing).
  const piirraKameraNakyma = (k, hahmot, rajausOlio = null) => {
    lataaKamera(k);
    const rajaus = rajausOlio || laskeRajaus(k, k.w / 2, k.h / 2, Math.max(W / k.w, H / k.h));
    const { s, vasen, yla, vw, vh } = rajaus;
    if (k.taustaValmis) {
      cx.imageSmoothingEnabled = true;
      cx.drawImage(k.taustaValmis, vasen, yla, vw, vh, 0, 0, W, H);
      piirraTahratMaahan(k, vasen, yla, s);
    } else {
      piirraHiekkaLattia(k.look[0], k.look[1], 1.2);
    }
    // The doll is not baked into the backgrounds: it is drawn in its real current pose.
    const nukkeNyt = k.taustaValmis && NUKKE_KAMERAT.includes(k.nimi) ? haeNukkeKamerasta(k) : null;
    if (nukkeNyt) {
      const r = kuvaan(k, NUKKE_PAIKKA.x, NUKKE_PAIKKA.y, NUKKE_PAIKKA.z);
      if (r.w > 0) {
        const koko = (nukkeKuva ? nukkeKuva.kanvas.height : NUKKE_KORKEUS_PX) * r.koko * s;
        cx.save();
        cx.imageSmoothingEnabled = true;
        cx.translate((r.x - vasen) * s, (r.y - yla) * s);
        if (nukkeNyt.peilaus) cx.scale(-1, 1);
        cx.drawImage(nukkeNyt.im, -koko / 2, -koko, koko, koko);
        cx.restore();
      }
    } else if (k.taustaValmis && nukkeKuva && NUKKE_KAMERAT.includes(k.nimi)) {
      const r = kuvaan(k, NUKKE_PAIKKA.x, NUKKE_PAIKKA.y, NUKKE_PAIKKA.z);
      if (r.w > 0) {
        const m = r.koko * s;
        const kv = nukkeKuva.kanvas;
        cx.imageSmoothingEnabled = m < 1;
        cx.drawImage(kv, (r.x - vasen) * s - (kv.width / 2) * m, (r.y - yla) * s - kv.height * m, kv.width * m, kv.height * m);
      }
    }

    const piirrettavat = [];
    for (const q of hahmot) {
      const r = kuvaan(k, q.x, q.y, q.z);
      if (r.w <= 0) continue;
      if (k.nimi === 'maali_sivu' && Math.hypot(q.x - k.pos[0], q.y - k.pos[1]) < MAALI_LAHIN) continue; // would fill the picture
      const h = mallinKuva(q.m, q.vis, laskeKierto(k, q.x, q.y), q.vis._posture === 'lay');
      if (!h) continue;
      const pala = leikkaaEdesta(q.m, k, h.c, r, h, vasen, yla, s, jalkaZ(q), !k.taustaValmis);
      if (!pala) continue;
      // Far players would be 5-12 px tall on the wall: keep them readable, feet stay on the true spot.
      const kerroin = Math.max(1, LAAJA_HAHMO_MIN_PX / (HAHMO_PX * r.koko * s));
      if (kerroin > 1) {
        const jx = (r.x - vasen) * s;
        const jy = (r.y - yla) * s;
        pala.ax = jx + (pala.ax - jx) * kerroin;
        pala.ay = jy + (pala.ay - jy) * kerroin;
        pala.aw *= kerroin;
        pala.ah *= kerroin;
      }
      piirrettavat.push({ pala, etaisyys: r.etaisyys });
    }
    piirrettavat.sort((a, b) => b.etaisyys - a.etaisyys);
    cx.imageSmoothingEnabled = false;
    for (const p of piirrettavat) cx.drawImage(p.pala.c, p.pala.ax, p.pala.ay, p.pala.aw, p.pala.ah);
    cx.imageSmoothingEnabled = true;
  };

  // Cached silhouette outline + glow + slight inner tint per sprite canvas.
  const haeAariviiva = (m, h, vari) => {
    if (!m || !h || !h.c || !h.c.width || !h.c.height) return h;
    if (!m.aariviivat) m.aariviivat = new Map();
    const key = (h.kAvain || '') + '|' + vari;
    const hit = m.aariviivat.get(key);
    const hsc = h.s || 1;
    const hlw = h.w || h.c.width;
    const hlh = h.h || h.c.height;
    if (hit && hit.src === h.c) {
      muistaKuva(m.aariviivat, key, hit);
      return { c: hit.c, x: h.x + hit.pad / hsc, y: h.y + hit.pad / hsc, w: hlw + (hit.pad * 2) / hsc, h: hlh + (hit.pad * 2) / hsc, s: hsc, pad: hit.pad, kAvain: h.kAvain };
    }
    if (hit && hit.c) {
      try { hit.c.width = 0; hit.c.height = 0; } catch (err) {}
    }
    const pad = 4;
    const sw = h.c.width;
    const sh = h.c.height;
    const oc = document.createElement('canvas');
    oc.width = sw + pad * 2;
    oc.height = sh + pad * 2;
    const og = oc.getContext('2d');

    const sc = document.createElement('canvas');
    sc.width = sw;
    sc.height = sh;
    const sg = sc.getContext('2d');
    const isRed = vari === 'red';
    const reunaVari = isRed ? '#ff3838' : '#4cff7a';
    const savyVari = isRed ? 'rgba(255,60,40,0.22)' : 'rgba(60,255,120,0.16)';

    // Build solid silhouette in outline color.
    sg.drawImage(h.c, 0, 0);
    sg.globalCompositeOperation = 'source-in';
    sg.fillStyle = reunaVari;
    sg.fillRect(0, 0, sw, sh);

    // Outer soft glow halo.
    const keha = [[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [2, -2], [-2, 2], [-2, -2]];
    og.globalAlpha = isRed ? 0.34 : 0.24;
    for (const [dx, dy] of keha) og.drawImage(sc, pad + dx, pad + dy);

    // Crisp outline hugging the character shape.
    const reuna = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    og.globalAlpha = 0.92;
    for (const [dx, dy] of reuna) og.drawImage(sc, pad + dx, pad + dy);

    // Slightly tinted character drawn cleanly on top.
    sg.globalCompositeOperation = 'source-over';
    sg.clearRect(0, 0, sw, sh);
    sg.drawImage(h.c, 0, 0);
    sg.globalCompositeOperation = 'source-atop';
    sg.fillStyle = savyVari;
    sg.fillRect(0, 0, sw, sh);
    sg.globalCompositeOperation = 'source-over';

    og.globalAlpha = 1;
    og.drawImage(sc, pad, pad);
    sc.width = 0;
    sc.height = 0;

    muistaKuva(m.aariviivat, key, { c: oc, pad, src: h.c });
    return { c: oc, x: h.x + pad / hsc, y: h.y + pad / hsc, w: hlw + (pad * 2) / hsc, h: hlh + (pad * 2) / hsc, s: hsc, pad, kAvain: h.kAvain };
  };

  // Static doll-eyes overlay: vignette, very faint scanlines, thin dark ring + crosshair, optional MOTION DETECTED bar.
  const piirraNukkeSilmatEfektit = (lukittu) => {
    // Edge darkening (only in doll_eyes).
    cx.save();
    if (typeof cx.createRadialGradient === 'function') {
      const grad = cx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.22, W / 2, H / 2, Math.hypot(W, H) * 0.56);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.65, 'rgba(18,12,6,0.18)');
      grad.addColorStop(1, 'rgba(8,6,4,0.72)');
      cx.fillStyle = grad;
      cx.fillRect(0, 0, W, H);
    }

    // Static faint horizontal scanlines (no flicker).
    cx.fillStyle = 'rgba(0,0,0,0.07)';
    for (let y = 0; y < H; y += 2) cx.fillRect(0, y, W, 1);

    // Thin dark outer ring and crosshair with open center gap.
    const ox = W / 2;
    const oy = H / 2;
    const rengasR = Math.min(W, H) * 0.41;
    const aukko = 26;
    cx.strokeStyle = 'rgba(20,16,10,0.58)';
    cx.lineWidth = 1.5;
    cx.beginPath();
    cx.arc(ox, oy, rengasR, 0, Math.PI * 2);
    cx.stroke();
    cx.beginPath();
    cx.moveTo(0, oy); cx.lineTo(ox - aukko, oy);
    cx.moveTo(ox + aukko, oy); cx.lineTo(W, oy);
    cx.moveTo(ox, 0); cx.lineTo(ox, oy - aukko);
    cx.moveTo(ox, oy + aukko); cx.lineTo(ox, H);
    cx.stroke();

    if (lukittu) {
      const teksti = 'MOTION DETECTED';
      const py = H - NUKKE_SILMAT_PALKKI;
      cx.fillStyle = '#c8281a';
      cx.fillRect(0, py, W, NUKKE_SILMAT_PALKKI);
      cx.font = '700 48px Ubuntu, system-ui, sans-serif';
      cx.textAlign = 'center';
      cx.textBaseline = 'middle';
      cx.fillStyle = '#ffffff';
      cx.fillText(teksti, W / 2, py + NUKKE_SILMAT_PALKKI / 2 + 2, W - 20);
    }
    cx.restore();
  };

  // The background continues as its own mirror image past the edges.
  const piirraTaustaPeilaten = (k, { s, vasen, yla, vw, vh }) => {
    if (vasen >= 0 && yla >= 0 && vasen + vw <= k.w && yla + vh <= k.h) {
      cx.drawImage(k.taustaValmis, vasen, yla, vw, vh, 0, 0, W, H);
      return;
    }
    for (let j = Math.floor(yla / k.h); j * k.h < yla + vh; j++) {
      for (let i = Math.floor(vasen / k.w); i * k.w < vasen + vw; i++) {
        cx.save();
        cx.translate((i * k.w + (i % 2 ? k.w : 0) - vasen) * s, (j * k.h + (j % 2 ? k.h : 0) - yla) * s);
        cx.scale(i % 2 ? -s : s, j % 2 ? -s : s);
        cx.drawImage(k.taustaValmis, 0, 0, k.w, k.h);
        cx.restore();
      }
    }
  };

  let nukkeSilmatKamera = null;
  let nukkeSilmatPerilla = null; // locked player the camera has already reached: the bar waits for it
  let vilkuiluLahto = null;
  let vilkuiluLiikeAlkuMs = 0;
  const nollaaNukkeSilmatKamera = () => {
    nukkeSilmatKamera = null;
    nukkeSilmatPerilla = null;
    vilkuiluLahto = null;
    vilkuiluLiikeAlkuMs = 0;
    vilkuilu.nollaa();
  };
  const piirraDollEyes = (hahmot, nytMs, silmaTila) => {
    const k = haeKamera('nukke_taka');
    if (!kameraValmis(k)) return false;
    tila.kamera = k.nimi;
    const vuorossa = liikeToisto.seuraava(hahmot);
    const kuvaX = (q) => kuvaan(k, q.x, q.y, q.z).x;
    const punainen = vuorossa === null ? null : hahmot.find((q) => q && q.id === vuorossa);
    const reitti = vihreaReitti.paivita(vuorossa, nytMs,
      punainen ? hahmot.filter((q) => onkoNukenKentalla(q) && !liikeToisto.haePatka(q.id) && !nukkeSilmat.onLiikkuja(q.id)).map((q) => ({ id: q.id, x: kuvaX(q) })) : [],
      katseX === null ? k.w / 2 : katseX, punainen ? kuvaX(punainen) : 0, liikeToisto.suoraan(vuorossa) ? 0 : (katseita.has(vuorossa) ? katseita.get(vuorossa) : null));
    const pida = reitti.katseId !== null;
    const esi = liikeToisto.haeKohde(hahmot, pida);
    const lukkoEsi = (esi.aktiivinenId !== null && laskeToistoKamera(k, liikeToisto.haePatka(esi.aktiivinenId), liikeToisto.haeRyhma())) || laskeNukkeSilmatLukko(k, esi.hahmot, esi.aktiivinenId);
    const kameraPerilla = lukkoEsi.lukittu
      ? (!nukkeSilmatKamera || onkoKameraPerilla(nukkeSilmatKamera, lukkoEsi))
      : (!nukkeSilmatKamera);
    const toistoTila = liikeToisto.paivitaToisto(hahmot, nytMs, kameraPerilla, pida);
    const piirtoHahmot = liikeToisto.rakennaHahmot(hahmot);
    const kenttaIdt = piirtoHahmot.filter(onkoNukenKentalla).map((q) => q.id);
    const arvottu = vilkuilu.paivita(kenttaIdt, nytMs, pida ? reitti.katseId : toistoTila.aktiivinenId);
    const vilk = pida ? reitti : arvottu;
    const patka = toistoTila.aktiivinenId === null ? null : liikeToisto.haePatka(toistoTila.aktiivinenId);
    const lukkoTavoite = (patka && laskeToistoKamera(k, patka, liikeToisto.haeRyhma())) || laskeNukkeSilmatLukko(k, piirtoHahmot, toistoTila.aktiivinenId);
    const tavoite = lukkoTavoite.lukittu ? lukkoTavoite : laskeKatseKohde(k, piirtoHahmot, vilk.katseId);
    tila.katseId = lukkoTavoite.lukittu ? null : vilk.katseId;
    tila.lukittuId = toistoTila.aktiivinenId;
    tila.kohdeId = toistoTila.aktiivinenId;
    tila.toistoId = toistoTila.aktiivinenId;
    tila.toistoMatka = patka ? Math.round(Math.hypot(patka.viimX - patka.naytteet[0].x, patka.viimY - patka.naytteet[0].y) * 100) / 100 : null;
    tila.toistoMs = toistoTila.toistoMs === null || toistoTila.alkuMs === null
      ? null
      : Math.round(toistoTila.toistoMs - toistoTila.alkuMs);
    if (!nukkeSilmatKamera) {
      nukkeSilmatKamera = { fx: tavoite.fx, fy: tavoite.fy, zoom: tavoite.zoom, kasvu: 1 };
      vilkuiluLahto = null;
    } else if (lukkoTavoite.lukittu) {
      vilkuiluLahto = null;
      const alfa = 0.22;
      nukkeSilmatKamera.fx += (tavoite.fx - nukkeSilmatKamera.fx) * alfa;
      nukkeSilmatKamera.fy += (tavoite.fy - nukkeSilmatKamera.fy) * alfa;
      nukkeSilmatKamera.zoom += (tavoite.zoom - nukkeSilmatKamera.zoom) * alfa;
    } else {
      if (vilk.uusi) {
        vilkuiluLahto = { fx: nukkeSilmatKamera.fx, fy: nukkeSilmatKamera.fy, zoom: nukkeSilmatKamera.zoom };
        vilkuiluLiikeAlkuMs = nytMs;
      }
      const seuraava = laskeSilmanLiike(vilkuiluLahto, tavoite, nytMs - vilkuiluLiikeAlkuMs);
      nukkeSilmatKamera.fx = seuraava.fx;
      nukkeSilmatKamera.fy = seuraava.fy;
      nukkeSilmatKamera.zoom = seuraava.zoom;
    }
    nukkeSilmatKamera.kasvu += ((lukkoTavoite.lukittu && lukkoTavoite.kasvu || 1) - nukkeSilmatKamera.kasvu) * 0.22;
    katseX = nukkeSilmatKamera.fx;
    const rajaus = laskeRajaus(k, nukkeSilmatKamera.fx, nukkeSilmatKamera.fy, nukkeSilmatKamera.zoom, true);
    const { s, vasen, yla, vw, vh } = rajaus;
    const punaisetSet = new Set(toistoTila.punaiset || []);
    tila.punaiset = [...punaisetSet];
    nukkeSilmatPerilla = toistoTila.naytaPalkki ? toistoTila.aktiivinenId : null;

    const avain = [
      'doll_eyes', lueAikaS(), nukkeAvain, tahraAvain(), k.taustaValmis ? 1 : 0, k.savy ? 1 : 0,
      Math.round(rajaus.vasen), Math.round(rajaus.yla), Math.round(rajaus.s * 50), Math.round(nukkeSilmatKamera.kasvu * 50),
      toistoTila.aktiivinenId === null ? '' : toistoTila.aktiivinenId, toistoTila.naytaPalkki ? 1 : '',
      tila.katseId === null ? '' : tila.katseId,
      (toistoTila.punaiset || []).join(','),
      ...piirtoHahmot.map((q) => {
        const ai = q.vis && q.vis._avatarImage;
        return [q.id, Math.round(q.x * 100), Math.round(q.y * 100), q.vis._posture, ai && ai._mainDirection, ai && ai._headDirection, lueAskel(q.vis)].join(',');
      }),
    ].join('|');
    if (avain === viimePiirtoAvain) return false;
    viimePiirtoAvain = avain;
    tila.piirrot++;

    if (k.taustaValmis) {
      cx.imageSmoothingEnabled = true;
      piirraTaustaPeilaten(k, rajaus);
      piirraTahratMaahan(k, vasen, yla, s);
    } else {
      piirraHiekkaLattia(k.look[0], k.look[1], 1.2);
    }

    const piirrettavat = [];
    let lukittu = false;
    for (const q of piirtoHahmot) {
      const r = kuvaan(k, q.x, q.y, q.z);
      if (r.w <= 0 || !nakyykoNukenSilmin(q, r.etaisyys)) continue;
      const makaa = q.vis._posture === 'lay';
      const hRaw = mallinKuva(q.m, q.vis, laskeKierto(k, q.x, q.y), makaa);
      if (!hRaw) continue;
      const kentalla = onkoNukenKentalla(q);
      const onPunainen = kentalla && punaisetSet.has(q.id);
      const h = kentalla ? haeAariviiva(q.m, hRaw, onPunainen ? 'red' : 'green') : hRaw;
      const pala = leikkaaEdesta(q.m, k, h.c, r, h, vasen, yla, s, jalkaZ(q), !k.taustaValmis);
      if (!pala) continue;
      const jx = (r.x - vasen) * s;
      const jy = (r.y - yla) * s;
      const kerroin = Math.max(nukkeSilmatKamera.kasvu, LAAJA_HAHMO_MIN_PX / (HAHMO_PX * r.koko * s));
      if (kerroin > 1) {
        pala.ax = jx + (pala.ax - jx) * kerroin;
        pala.ay = jy + (pala.ay - jy) * kerroin;
        pala.aw *= kerroin;
        pala.ah *= kerroin;
      }
      if (toistoTila.naytaPalkki && q.id === toistoTila.aktiivinenId) {
        lukittu = true;
      }
      piirrettavat.push({ id: q.id, pala, etaisyys: r.etaisyys, alpha: makaa ? 0.55 : 1 });
    }
    piirrettavat.sort((a, b) => b.etaisyys - a.etaisyys);
    himmennaEdesta(piirrettavat, toistoTila.aktiivinenId);
    if (toistoTila.aktiivinenId !== null) for (const c of liikeToisto.haeRyhma()) himmennaEdesta(piirrettavat, c.id, punaisetSet);
    cx.imageSmoothingEnabled = false;
    for (const p of piirrettavat) {
      cx.globalAlpha = p.alpha;
      cx.drawImage(p.pala.c, p.pala.ax, p.pala.ay, p.pala.aw, p.pala.ah);
    }
    cx.globalAlpha = 1;
    cx.imageSmoothingEnabled = true;

    piirraNukkeSilmatEfektit(lukittu);
    piirraYlarivi('LIVE', '#5df08a');
    return true;
  };

  // Straight-on doll: painted background + the doll picture of the current pose + a big clock over its head.
  const kohtiKuvat = new Map(); // nimi -> Image, valmis = im.kohtiValmis
  const haeKohtiKuva = (nimi) => {
    let im = kohtiKuvat.get(nimi);
    if (!im) {
      im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = () => { if (!paalla) return; im.kohtiValmis = true; viimePiirtoAvain = ''; };
      im.src = nimi === 'tausta'
        ? KUVAT + KOHTI_KAMERA + '.webp?v=' + TAUSTA_VERSIO
        : KUVAT.replace(/1381-tv-$/, '1369/nukke/') + nimi + '.png';
      kohtiKuvat.set(nimi, im);
    }
    return im.kohtiValmis ? im : null;
  };
  const KOHTI_NUMEROT = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];
  const KOHTI_PALAT = { a: [4, 0, 16, 5], b: [19, 2, 5, 17], c: [19, 21, 5, 17], d: [4, 35, 16, 5], e: [0, 21, 5, 17], f: [0, 2, 5, 17], g: [4, 17, 16, 5] };
  const piirraKohtiKello = (aikaS) => {
    const x0 = W / 2 - 87, y0 = 12;
    cx.fillStyle = '#100e0e';
    cx.fillRect(x0, y0, 174, 70);
    cx.strokeStyle = '#7cc3ee';
    cx.lineWidth = 4;
    cx.strokeRect(x0 + 10, y0 + 10, 154, 50);
    const sek = aikaS === null ? null : Math.min(aikaS, 99 * 60 + 59);
    const merkit = sek === null ? '' : String(Math.floor(sek / 60)).padStart(2, '0') + String(sek % 60).padStart(2, '0');
    [0, 1, 2, 3].forEach((i) => {
      const x = x0 + 25 + i * 30 + (i > 1 ? 10 : 0);
      const lit = merkit ? KOHTI_NUMEROT[Number(merkit[i])] : '';
      for (const pala of Object.keys(KOHTI_PALAT)) {
        const [px, py, pw, ph] = KOHTI_PALAT[pala];
        cx.fillStyle = lit.includes(pala) ? '#f4572f' : '#2a1a17';
        cx.fillRect(x + px, y0 + 15 + py, pw, ph);
      }
    });
    cx.fillStyle = merkit ? '#f4572f' : '#2a1a17';
    cx.fillRect(W / 2 - 3, y0 + 24, 5, 5);
    cx.fillRect(W / 2 - 3, y0 + 40, 5, 5);
  };
  const piirraKohti = (asento) => {
    const tausta = haeKohtiKuva('tausta');
    const asennot = KOHTI_ASENNOT.map(haeKohtiKuva);
    if (!tausta || asennot.includes(null)) return null; // not loaded yet: the caller keeps its normal shot
    tila.kamera = KOHTI_KAMERA;
    const aikaS = lueAikaS();
    const avain = [KOHTI_KAMERA, aikaS, asento].join('|');
    if (avain === viimePiirtoAvain) return false;
    viimePiirtoAvain = avain;
    tila.piirrot++;
    cx.imageSmoothingEnabled = true;
    cx.drawImage(tausta, 0, 0, W, H);
    const nx = W / 2 - 95.5, ny = 108, koko = 200, im = asennot[asento];
    if (asento === 0 || asento === asennot.length - 1) cx.drawImage(im, nx, ny, koko, koko);
    else {
      const vartalo = asennot[asennot.length - 1], kaula = vartalo.height * KOHTI_KAULA;
      cx.drawImage(vartalo, 0, kaula, vartalo.width, vartalo.height - kaula, nx, ny + koko * KOHTI_KAULA, koko, koko * (1 - KOHTI_KAULA));
      cx.drawImage(im, 0, 0, im.width, im.height * KOHTI_KAULA, nx, ny, koko, koko * KOHTI_KAULA);
    }
    tila.nukenAsento = asento;
    piirraKohtiKello(aikaS);
    piirraTekstiLaatta('LIVE', 12, 28, 34, '#5df08a', 'left');
    return true;
  };

  let kohtiKatsoi = null; // ei vielä tiedossa: sivun avaus ei ole kääntyminen
  let kohtiAlkoiMs = -Infinity;
  let seurantaRajaus = null;
  let nukkeRajaus = null;
  let nukkeRajausKamera = null;
  // Returns true if big screen master canvas was redrawn
  const piirraLive = (hahmot, nytMs, nukkeKatsooArg, silmaTilaArg, nukkePaikallaan = false) => {
    const peliVaihe = luePeliVaihe();
    const nukkeKatsoo = nukkeKatsooArg !== undefined ? nukkeKatsooArg : lueNukkeKatsoo();
    const silmaTila = silmaTilaArg || nukkeSilmat.paivita(hahmot, nytMs, nukkeKatsoo);
    const valinta = liveOhjaaja.valitse(hahmot, nytMs, { vaihe: peliVaihe, nukkeKatsoo });
    tila.tila = 'live';
    tila.vaihe = valinta.tila;
    tila.kohdeId = valinta.kohde ? valinta.kohde.id : null;
    tila.seurattuId = valinta.kohde ? valinta.kohde.id : null;

    const kaannos = kohtiKaannos(nytMs - kohtiAlkoiMs, nukkeKatsoo);
    if (kaannos !== null || nukkePaikallaan || valinta.kamera === KOHTI_KAMERA) {
      const piirretty = piirraKohti(kaannos !== null ? kaannos : (nukkeKatsoo ? KOHTI_ASENNOT.length - 1 : 0));
      if (piirretty !== null) {
        liikeToisto.keskeyta();
        nollaaNukkeSilmatKamera();
        tila.vaihe = KOHTI_KAMERA;
        tila.kohdeId = null;
        tila.seurattuId = null;
        tila.katseId = null;
        tila.lukittuId = null;
        tila.toistoId = null;
        tila.toistoMs = null;
        tila.toistoMatka = null;
        tila.liikkujat = [];
        return piirretty;
      }
      tila.odotti++;
      tila.odottiKamera = KOHTI_KAMERA;
      return false;
    }

    if (valinta.tila === 'doll_eyes') {
      tila.liikkujat = silmaTila.liikkujat;
      return piirraDollEyes(hahmot, nytMs, silmaTila);
    }
    nollaaNukkeSilmatKamera();
    tila.katseId = null;
    tila.lukittuId = null;
    tila.toistoId = null;
    tila.toistoMs = null;
    tila.toistoMatka = null;
    tila.liikkujat = [];

    if (valinta.tila === 'follow' && valinta.kohde) {
      tila.kamera = 'iso-follow';
      const kq = valinta.kohde;
      const katse = (kq.vis._avatarImage && kq.vis._avatarImage._mainDirection) || 0;
      const hKuva = mallinKuva(kq.m, kq.vis, 0);
      if (!kameraValmis(ISO_KAMERA)) return false;
      const r = hahmonRajat(kq, false, hKuva) || RAJAT_OLETUS;
      const uusiRajaus = valinta.paikallaanMs > LIVE_PAIKALLAAN_MS
        ? sovitaPuolikuva(r)
        : sovitaLahikuva(r, LIVE_SEURANTA_ZOOM, katse);
      const lerp = 0.08;
      if (!seurantaRajaus || seurantaRajaus.id !== kq.id) {
        seurantaRajaus = Object.assign({ id: kq.id }, uusiRajaus);
      } else {
        for (const n of ['zoom', 'jalkaX', 'jalkaY']) seurantaRajaus[n] += (uusiRajaus[n] - seurantaRajaus[n]) * lerp;
      }
      const keski = lahikuvanKeski(valinta.fx, valinta.fy, kq.z, seurantaRajaus);
      const avain = [
        valinta.tila, lueAikaS(), nukkeAvain,
        ISO_KAMERA.taustaValmis ? 1 : 0,
        hiekkaKuva ? 1 : 0,
        Math.round(keski.fx * 20),
        Math.round(keski.fy * 20),
        Math.round(seurantaRajaus.zoom * 50),
        ...hahmot.map((q) => [q.id, Math.round(q.x * 10), Math.round(q.y * 10), q.vis._posture, q.vis._avatarImage && q.vis._avatarImage._mainDirection, lueAskel(q.vis)].join(',')),
      ].join('|');
      if (avain === viimePiirtoAvain) return false;
      viimePiirtoAvain = avain;
      tila.piirrot++;

      piirraIsoLahi(hahmot, keski.fx, keski.fy, seurantaRajaus.zoom);
      piirraYlarivi('LIVE', '#5df08a');
      return true;
    }

    const k = valinta.kamera ? haeKamera(valinta.kamera) : valitseLiveKamera(hahmot);
    if (!kameraValmis(k)) return false;
    tila.kamera = k.nimi;
    let rajaus = null;
    if (k.nimi === 'nukke_etu' || k.nimi === 'nukke_taka' || k.nimi === 'maali_sivu' || k.nimi === 'lahto_etu') {
      if (nukkeRajausKamera !== k.nimi) nukkeRajaus = null;
      nukkeRajausKamera = k.nimi;
      nukkeRajaus = (k.nimi === 'maali_sivu' ? laskeMaaliRajaus : laskeNukkeRajaus)(k, k.nimi === 'lahto_etu' ? hahmot.filter((p) => p.y >= LAHTO_Y) : hahmot, nukkeRajaus);
      rajaus = laskeRajaus(k, nukkeRajaus.fx, nukkeRajaus.fy, nukkeRajaus.zoom);
    }
    const avain = [
      'live', lueAikaS(), nukkeAvain, k.nimi, k.taustaValmis ? 1 : 0, k.savy ? 1 : 0,
      rajaus ? [Math.round(rajaus.vasen), Math.round(rajaus.yla), Math.round(rajaus.s * 50)].join(',') : '',
      ...hahmot.map((q) => [q.id, Math.round(q.x * 10), Math.round(q.y * 10), q.vis._posture, q.vis._avatarImage && q.vis._avatarImage._mainDirection, lueAskel(q.vis)].join(',')),
    ].join('|');
    if (avain === viimePiirtoAvain) return false;
    viimePiirtoAvain = avain;
    tila.piirrot++;

    piirraKameraNakyma(k, hahmot, rajaus);
    piirraYlarivi('LIVE', '#5df08a');
    return true;
  };

  // Ampujan kiikarin linssi pelin omalla piirtäjällä, kaksi kertaa ruudun kokoisena: ristikon voi siirtää reunalle.
  let kiikariKuva = null;
  const kiikariKehys = () => {
    if (kiikariKuva) return kiikariKuva;
    const peli = window.squid1369Peli;
    if (!peli || typeof peli.piirraKaukoputki !== 'function') return null;
    const c = document.createElement('canvas');
    c.width = 2 * W;
    c.height = 2 * H;
    peli.piirraKaukoputki(c.getContext('2d'), c.width, c.height, 0, '', false, KIIKARI_SADE);
    kiikariKuva = c;
    return c;
  };

  // Uusinta pelin omalla 3D-kiikarilla: kuva on sama, jonka ampuja näki. false = 3D ei ole käytössä, piirretään valmiilla taustakuvilla.
  const piirraKiikariUusinta = (laukaus, info, toistoT, polku, kohdePos, tulevat) => {
    const peli = window.squid1369Peli, tahtays = laukaus.uusinta && laukaus.uusinta.tahtays;
    const fov = tahtays ? uusinnanKulma(tahtays, toistoT) : 0;
    const linssi = kiikariKehys();
    if (!linssi || !(fov > 0) || !peli || typeof peli.piirraUusinta3d !== 'function') return false;
    const silma = { x: Number(laukaus.ax) || 0, y: Number(laukaus.ay) || 0, z: AMPUJAN_SILMA_Z };
    const osumat = laukaus.osumat || [];
    const hahmot = new Map();
    const aseta = (id, p, tila) => { if (id) hahmot.set(Number(id), { x: p.x, y: p.y, z: 0, tila: { istuu: false, kavelee: false, makaako: false, ...tila } }); };
    const pysty = (m, reitti, p) => {
      const ennen = interpoloiPolku(reitti, toistoT - 150);
      const kavelee = Boolean(ennen) && Math.hypot(p.x - ennen.x, p.y - ennen.y) > 0.05;
      const katse = kavelee ? kulkuSuunta(ennen, p) : m.kd;
      return { kavelee, makaako: Boolean(m.makasi), ...(Number.isFinite(katse) ? { suunta: katse } : {}) };
    };
    for (const o of osumat) aseta(o.laukaus.kohdeId, { x: Number(o.laukaus.kx), y: Number(o.laukaus.ky) }, { makaako: true });
    for (const m of tulevat) {
      const reitti = (m.uusinta && m.uusinta.kohdePolku) || [];
      const p = interpoloiPolku(reitti, toistoT) || { x: Number(m.kx), y: Number(m.ky) };
      aseta(m.kohdeId, p, pysty(m, reitti, p));
    }
    aseta(laukaus.kohdeId, kohdePos, info.osunut ? { makaako: true } : pysty(laukaus, polku, kohdePos));
    // Veri tulee maahan vasta osumasta.
    const puhtaat = tulevat.map((m) => ({ x: Number(m.kx), y: Number(m.ky) }));
    if (!info.osunut) puhtaat.push({ x: Number(laukaus.kx), y: Number(laukaus.ky) });
    const kuva3d = peli.piirraUusinta3d({
      ampuja: { x: silma.x, y: silma.y },
      katse: interpoloiPolku(tahtays, toistoT),
      fov,
      leveys: W,
      korkeus: H,
      sade: KIIKARI_SADE,
      hahmot,
      ohitaVeri: puhtaat.length ? (t) => puhtaat.some((p) => Math.hypot(t.x - p.x, t.y - p.y) < 1.2) : null,
    });
    if (!kuva3d || !kuva3d.kanvas) return false;
    tila.kamera = 'kiikari3d';
    tila.uusintaMs = kuva3d.ms;
    const X = W / 2, Y = H / 2;
    cx.fillStyle = '#04040a';
    cx.fillRect(0, 0, W, H);
    cx.drawImage(kuva3d.kanvas, X - KIIKARI_SADE, Y - KIIKARI_SADE, 2 * KIIKARI_SADE, 2 * KIIKARI_SADE);
    const merkityt = new Set([...(info.osunut ? [] : [Number(laukaus.kohdeId)]), ...tulevat.map((m) => Number(m.kohdeId)), ...(laukaus.merkityt || [])]);
    for (const o of osumat) merkityt.delete(Number(o.laukaus.kohdeId));
    for (const b of kuva3d.laatikot) if (merkityt.has(Number(b.objectId)) && (!b.makaako || hahmot.has(Number(b.objectId)))) peli.piirraKohdeMerkki(cx, b);
    cx.drawImage(linssi, X - W, Y - H);

    const juova = (x, y, koko, ika) => peli.piirraLaukausEfekti(cx, { x1: X + KIIKARI_SADE * 0.3, y1: Y + KIIKARI_SADE * 1.15, x2: x, y2: y, sk: Math.max(VANA_SK, koko) }, ika * VANA_HIDASTUS);
    const tahdatty = (q, t, p) => { const a = interpoloiPolku(q, t); return (p && tahtaysKohteella(a, p, silma)) || a; };
    const otosT = toistoT + (info.osunut ? info.ikaJalkeenMs : 0);
    // Hudit ja raajaosumat: luoti menee sinne, missä ristikko oli laukauksen hetkellä (omistaja 1.1.2027 05:32).
    for (const h of laukaus.muut || []) {
      const ika = otosT - h.t;
      if (ika < 0 || ika >= KC_UUSINTA_OSUMA_MS) continue;
      const nauha = [...osumat.map((o) => o.laukaus), laukaus].map((l) => l.uusinta && l.uusinta.tahtays).find((q) => q && h.t <= q[q.length - 1].t) || tahtays;
      const k = kuva3d.kohta(tahdatty(nauha, h.t, h.osuma && Number.isFinite(h.x) ? h : null));
      if (!k) continue;
      juova(k.x, k.y, k.sk, ika);
      if (h.osuma) piirraVeriRoiske(k.x, k.y, Math.max(1.5, k.sk), ika);
      else if (typeof peli.piirraIskuEfekti === 'function') peli.piirraIskuEfekti(cx, { x1: X, y1: Y + KIIKARI_SADE, x2: k.x, y2: k.y, sk: Math.max(1, k.sk) }, ika, { ohi: true });
    }
    const uhrit = [...osumat.map((o) => [o.laukaus, otosT - o.t]), ...(info.osunut ? [[laukaus, info.ikaJalkeenMs]] : [])];
    for (const [l, ika] of uhrit) {
      if (ika < 0 || ika >= KC_UUSINTA_OSUMA_MS) continue;
      const q = l.uusinta.tahtays;
      const k = kuva3d.kohta(tahdatty(q, q[q.length - 1].t, { x: Number(l.kx), y: Number(l.ky) }));
      if (!k) continue;
      juova(k.x, k.y, k.sk, ika);
      if (Math.hypot(k.x - X, k.y - Y) < KIIKARI_SADE) piirraVeriRoiske(k.x, k.y, Math.max(1.5, k.sk), ika);
    }
    return true;
  };

  // Returns true (always animates during active kill cam replay)
  const piirraKillCam = (laukaus, ikaMs, hahmot, ajat, tulevat = []) => {
    const info = killCamVaihe(ikaMs, ajat);
    lataaVerikuvat();
    const vaiheenKamera = ['shooter', 'victim', 'down'].includes(info.vaihe) ? ISO_KAMERA : info.vaihe === 'finish_side' ? haeKamera('maali_sivu') : null;
    if (vaiheenKamera && !kameraValmis(vaiheenKamera)) return false;
    const kohdeId = Number(laukaus.kohdeId) || 0;
    tila.tila = 'killcam';
    tila.vaihe = info.vaihe;
    tila.kohdeId = kohdeId;
    tila.piirrot++;

    const uusinta = laukaus.uusinta && Array.isArray(laukaus.uusinta.tahtays) && laukaus.uusinta.tahtays.length > 0
      ? laukaus.uusinta
      : null;
    const polku = uusinta && Array.isArray(uusinta.kohdePolku) && uusinta.kohdePolku.length > 0
      ? uusinta.kohdePolku
      : [{ t: 0, x: Number(laukaus.kx) || 19, y: Number(laukaus.ky) || 30 }];
    const toistoT = uusinta ? uusinnanHetki(uusinta, ikaMs, laukaus.jatkuuT) : 0;
    const kohdePos = interpoloiPolku(polku, toistoT) || { x: Number(laukaus.kx) || 19, y: Number(laukaus.ky) || 30 };
    // Nauhoitettu liike kulkee osumaan asti, sen jälkeen uhri jää osuman asentoon.
    const liikeNayte = laukaus.liike && ajat
      ? nayteHetkella(laukaus.liike.naytteet, laukaus.liike.loppuMs - Math.max(0, ajat.shooterMs + ajat.finishMs + ajat.osumaMs - ikaMs))
      : null;

    // SHOT: Shooter close-up (NPC guard furni or player guard avatar facing camera)
    if (info.vaihe === 'shooter') {
      tila.kamera = laukaus.ampuja === 'pelaaja' ? 'iso-shooter-player' : 'iso-shooter-npc';
      piirraIsoTausta(Math.max(10, Math.min(28, Number(laukaus.ax) || 0)), Math.max(16, Math.min(46, Number(laukaus.ay) || 0)), 3); // room sand near the shooter
      let rekY = 0;
      if (info.osunut && info.ikaJalkeenMs < REKYYLI_KOURA_MS) {
        rekY = -Math.sin((info.ikaJalkeenMs / REKYYLI_KOURA_MS) * Math.PI) * 10;
      }
      if (laukaus.ampuja === 'pelaaja') {
        const ampId = Number(laukaus.ampujaObjId) || Number(laukaus.ampujaId) || 0;
        const amp = hahmot.find((q) => q.id === ampId);
        if (amp) {
          const nyk = (amp.vis._avatarImage && amp.vis._avatarImage._mainDirection) || 0;
          const kierto = (3 - (nyk % 8) + 8) % 8;
          const h = mallinKuva(amp.m, amp.vis, kierto, 'std');
          if (h) {
            const sr = sovitaPuolikuva(hahmonRajat(amp, false, h) || RAJAT_OLETUS);
            cx.imageSmoothingEnabled = false;
            cx.drawImage(h.c, Math.round(sr.jalkaX - h.x * sr.zoom), Math.round(sr.jalkaY - h.y * sr.zoom + rekY), Math.round((h.w || h.c.width) * sr.zoom), Math.round((h.h || h.c.height) * sr.zoom));
            cx.imageSmoothingEnabled = true;
          }
        }
      } else {
        const snp = Array.isArray(laukaus.sniperit) && laukaus.sniperit.length ? laukaus.sniperit[0] : 0;
        const kuvaObj = snp ? haeKalusteKuva(snp) : null;
        if (kuvaObj && kuvaObj.kanvas && kuvaObj.kanvas.width > 0) {
          const src = kuvaObj.kanvas;
          const cropH = Math.min(src.height, VARTIJA_YLA_PX);
          const zoom = 5;
          const dw = Math.round(src.width * zoom);
          const dh = Math.round(cropH * zoom);
          const dx = Math.round((W - dw) / 2);
          const dy = Math.round(H * 0.08 + rekY);
          cx.imageSmoothingEnabled = false;
          cx.drawImage(src, 0, 0, src.width, cropH, dx, dy, dw, dh);
          cx.imageSmoothingEnabled = true;
          vapautaKangas(kuvaObj);
        }
      }
      piirraYlarivi('KILL CAM', '#ff4040');
      piirraTekstiLaatta(naytaPelaajaTeksti(laukaus, true), W / 2, H - 30, 44, '#ffffff', 'center');
      return true;
    }

    // SHOT: Finish-line side camera (before victim close-up when shot near finish line)
    if (info.vaihe === 'finish_side') {
      const k = haeKamera('maali_sivu');
      tila.kamera = k.nimi;
      // The victim is the subject here: frame him, not everyone at the line.
      const mukana = liikeNayte ? hahmot.map((q) => (q.id === kohdeId ? Object.assign({}, q, { x: liikeNayte.x, y: liikeNayte.y, z: liikeNayte.z, vis: liikeNayte.asento || q.vis }) : q)) : hahmot;
      const uhrit = mukana.filter((q) => q.id === kohdeId);
      const mr = laskeMaaliRajaus(k, uhrit.length ? uhrit : mukana);
      piirraKameraNakyma(k, mukana, laskeRajaus(k, mr.fx, mr.fy, mr.zoom));
      piirraYlarivi('KILL CAM', '#ff4040');
      piirraTekstiLaatta(naytaPelaajaTeksti(laukaus, false), W / 2, H - 30, 44, '#ffffff', 'center');
      return true;
    }

    // SHOT: Victim half-body facing camera, 3D coffins in background on plain sand + chest blood on hit
    if (info.vaihe === 'victim') {
      tila.kamera = 'iso-victim';
      const uhri = hahmot.find((q) => q.id === kohdeId);
      const viimPos = polku[polku.length - 1] || kohdePos;
      let rekY = 0;
      if (info.osunut && info.ikaJalkeenMs < REKYYLI_KOURA_MS) {
        rekY = Math.sin((info.ikaJalkeenMs / REKYYLI_KOURA_MS) * Math.PI) * 8;
      }
      if (uhri) {
        const vis = (liikeNayte && liikeNayte.asento) || uhri.vis;
        const makaa = Boolean(liikeNayte) && vis._posture === 'lay';
        const nyk = (vis._avatarImage && vis._avatarImage._mainDirection) || 0;
        // Nauhoitettu liike näkyy samassa suunnassa kuin huoneessa (omistaja 1.1.2027 20:54); ilman nauhaa uhri seisoo kasvot kameraan.
        const kierto = liikeNayte ? 0 : (3 - (nyk % 8) + 8) % 8;
        const h = mallinKuva(uhri.m, vis, kierto, liikeNayte ? makaa : 'std');
        tila.uusinta = liikeNayte ? [kohdeId, liikeNayte.x, liikeNayte.y, nyk % 8, (nyk + kierto) % 8, vis._posture, lueAskel(vis)].join(' ') : null;
        const ur = (h && hahmonRajat(uhri, makaa, h)) || RAJAT_OLETUS;
        const koko = Boolean(liikeNayte && laukaus.liike.kokovartalo); // jalat ja asento näkyviin
        const sr = koko ? sovitaLahikuva(ur, KAATUNUT_ISO_ZOOM, 3, 52) : sovitaPuolikuva(ur);
        if (koko) sr.paaYla = sr.jalkaY - ur.yla * sr.zoom;
        const paikka = liikeNayte || viimPos;
        const keski = lahikuvanKeski(paikka.x, paikka.y, liikeNayte ? liikeNayte.z : uhri.z, sr);
        piirraIsoTausta(keski.fx, keski.fy, sr.zoom, viimPos); // uhrin oma lammikko vasta kaatumisen jälkeen
        if (h) {
          cx.imageSmoothingEnabled = false;
          cx.drawImage(h.c, Math.round(sr.jalkaX - h.x * sr.zoom), Math.round(sr.jalkaY - h.y * sr.zoom + rekY), Math.round((h.w || h.c.width) * sr.zoom), Math.round((h.h || h.c.height) * sr.zoom));
          cx.imageSmoothingEnabled = true;
        }
        if (info.osunut) {
          const [kx, ky] = OSUMA_KOHTA[laukaus.kohta] || OSUMA_KOHTA.vartalo, [hx, hy] = osumanHaja(laukaus);
          const dx = kx + hx, dy = ky + hy;
          piirraVeriRoiske((koko ? sr.jalkaX : W / 2) + dx * sr.zoom, sr.paaYla + Math.min(makaa ? ur.yla * 0.6 : ur.yla, dy) * sr.zoom + rekY, Math.max(2, sr.zoom * 1.1), info.ikaJalkeenMs);
        }
      } else {
        piirraIsoTausta(viimPos.x, viimPos.y, 3, viimPos);
      }
      piirraYlarivi('KILL CAM', '#ff4040');
      piirraTekstiLaatta(naytaPelaajaTeksti(laukaus, false), W / 2, H - 30, 44, '#ffffff', 'center');
      return true;
    }

    // SHOT: Fallen close-up (only victim, or blood pool if kohdeId === 0)
    if (info.vaihe === 'down') {
      tila.kamera = 'iso-down';
      const viimPos = polku[polku.length - 1] || kohdePos;
      const uhri = kohdeId ? hahmot.find((q) => q.id === kohdeId) : null;
      const r = sovitaLahikuva((uhri && hahmonRajat(uhri, true, mallinKuva(uhri.m, uhri.vis, 0, true))) || { yla: 50, ala: 20, vasen: 50, oikea: 50 }, KAATUNUT_ISO_ZOOM, 3, 52);
      const keski = lahikuvanKeski(viimPos.x, viimPos.y, uhri ? uhri.z : 0, r);
      piirraIsoLahi(hahmot, keski.fx, keski.fy, r.zoom, {
        kohdeId,
        pakotaMakuuId: kohdeId,
        vainKohde: true,
        kohdePos: viimPos,
        veri: { x: viimPos.x, y: viimPos.y, ikaMs: info.ikaJalkeenMs },
      });
      piirraYlarivi('KILL CAM', '#ff4040');
      piirraTekstiLaatta(naytaPelaajaTeksti(laukaus, false), W / 2, H - 30, 44, '#ffffff', 'center');
      return true;
    }

    if (piirraKiikariUusinta(laukaus, info, toistoT, polku, kohdePos, tulevat)) {
      piirraYlarivi('REPLAY', '#ff4040');
      piirraTekstiLaatta(naytaPelaajaTeksti(laukaus, false), W / 2, H - 30, 44, '#ffffff', 'center');
      return true;
    }

    // SHOT: 3D shooter POV replay (for player shots with tahtays)
    const loppuPos = polku[polku.length - 1];
    const edK = laukaus.edellinenKamera;
    // Koko otos samalla kameralla: kameran vaihto näyttäisi leikkaukselta.
    const k = edK || valitseOtosKamera(laukaus.ax, laukaus.ay, [{ x: loppuPos.x, y: loppuPos.y }, ...tulevat.map((m) => ({ x: Number(m.kx), y: Number(m.ky) }))]);
    laukaus.kuvattu = k;
    if (!kameraValmis(k)) return false;
    tila.kamera = k.nimi;

    // Kamera seuraa ampujan tähtäintä: kohde tulee ristikkoon samalla tavalla kuin ampujalle.
    const silma = { x: Number(laukaus.ax) || 0, y: Number(laukaus.ay) || 0, z: AMPUJAN_SILMA_Z };
    // Edellisestä kohteesta seuraavaan syvyys liukuu: heti vaihtuva etäisyys hyppäytti kuvaa jokaisen tapon kohdalla.
    const edOsuma = (laukaus.osumat || []).at(-1);
    const otosLoppuT = uusinta ? Number(uusinta.tahtays[uusinta.tahtays.length - 1].t) || 0 : 0;
    const syvyysKohta = (t) => {
      const kohta = interpoloiPolku(polku, t);
      if (!kohta || !edOsuma || !(otosLoppuT > edOsuma.t)) return kohta;
      const u = Math.max(0, Math.min(1, (t - edOsuma.t) / (otosLoppuT - edOsuma.t)));
      return { x: edOsuma.laukaus.kx + (kohta.x - edOsuma.laukaus.kx) * u, y: edOsuma.laukaus.ky + (kohta.y - edOsuma.laukaus.ky) * u };
    };
    const tahtain = (t) => {
      const kohta = syvyysKohta(t);
      const p = uusinta && kohta ? tahtaysKohteella(interpoloiPolku(uusinta.tahtays, t), kohta, silma) : null;
      return p ? Object.assign({ matka: Math.hypot(p.x - silma.x, p.y - silma.y, silma.z - p.z) }, kuvaan(k, p.x, p.y, p.z)) : null;
    };
    const kohdeKuvassa = kuvaan(k, kohdePos.x, kohdePos.y, 1.45);
    const aimKuvassa = tahtain(toistoT);
    const focus = aimKuvassa && aimKuvassa.w > 0 && aimKuvassa.koko > 0
      ? { x: aimKuvassa.x, y: aimKuvassa.y, koko: kohdeKuvassa.koko }
      : kohdeKuvassa;
    const uhri = hahmot.find((q) => q.id === kohdeId);
    if (uhri && !hahmonRajat(uhri, false)) hahmonRajat(uhri, false, mallinKuva(uhri.m, uhri.vis, laskeKierto(k, kohdePos.x, kohdePos.y), 'std'));
    const ur = (uhri && hahmonRajat(uhri, false)) || RAJAT_OLETUS;
    const loppuKuvassa = uusinta ? tahtain(uusinta.tahtays[uusinta.tahtays.length - 1].t) : null; // zoomi laukauksen hetkestä, ei tähtäimen matkasta
    const loppuKohde = kuvaan(k, loppuPos.x, loppuPos.y, 0);
    const paanYla = (loppuKuvassa && loppuKuvassa.koko > 0 ? loppuKuvassa.y : kuvaan(k, loppuPos.x, loppuPos.y, 1.45).y) - (loppuKohde.y - ur.yla * loppuKohde.koko);
    const paaVara = H * 0.06;
    const kulma = uusinta ? uusinnanKulma(uusinta.tahtays, toistoT) : 0;
    const linssi = kiikariKehys();
    // Suurennos siitä kohdasta, johon tähdätään: kesken siirtymän kohteen oma etäisyys antaisi väärän koon.
    const aimOk = aimKuvassa && aimKuvassa.w > 0 && aimKuvassa.koko > 0;
    const matka = aimOk ? aimKuvassa.matka : Math.hypot(kohdePos.x - silma.x, kohdePos.y - silma.y, silma.z - 1.2);
    const zoom = kulma > 0 ? kiikarinZoom(aimOk ? aimKuvassa.koko : kohdeKuvassa.koko, kulma, matka, linssi ? 2 * KIIKARI_SADE : H) : Math.min(tappokuvanZoom(focus.koko, laukaus.ketjussa ? 1 : info.osuus), (H / 2 - paaVara) / Math.max(1, paanYla));

    const rajaus = laskeKiikariRajaus(focus.x, focus.y, zoom);
    const { s, vasen, yla } = rajaus;
    cx.imageSmoothingEnabled = true;
    piirraTaustaPeilaten(k, rajaus);
    piirraTahratMaahan(k, vasen, yla, s, kohdePos);

    const ennen = interpoloiPolku(polku, toistoT - 150);
    const kohdeLiikkuu = Boolean(ennen) && Math.hypot(kohdePos.x - ennen.x, kohdePos.y - ennen.y) > 0.05;
    const piirrettavat = [];
    const osumat = laukaus.osumat || [];
    for (const q of hahmot) {
      const onKohde = kohdeId && q.id === kohdeId;
      // Otoksen aiemmat uhrit makaavat siinä, mihin heidät ammuttiin.
      const ammuttu = onKohde ? null : osumat.find((o) => Number(o.laukaus.kohdeId) === q.id);
      // Ketjun myöhempi uhri on jo kaatunut huoneessa, mutta tässä kohdassa uusintaa hän on vielä pystyssä.
      const tuleva = onKohde || ammuttu ? null : tulevat.find((m) => Number(m.kohdeId) === q.id);
      const tp = tuleva && (interpoloiPolku(tuleva.uusinta.kohdePolku || [], toistoT) || { x: Number(tuleva.kx), y: Number(tuleva.ky) });
      const paikka = onKohde ? kohdePos : ammuttu ? { x: Number(ammuttu.laukaus.kx), y: Number(ammuttu.laukaus.ky) } : tp || q;
      const pysty = onKohde || Boolean(tp) || Boolean(ammuttu);
      const r = kuvaan(k, paikka.x, paikka.y, pysty ? 0 : q.z);
      if (r.w <= 0) continue;
      const katse = onKohde ? (kohdeLiikkuu ? kulkuSuunta(ennen, kohdePos) : laukaus.kd) : ammuttu ? ammuttu.laukaus.kd : tuleva ? tuleva.kd : null;
      const nykyKatse = (q.vis._avatarImage && q.vis._avatarImage._mainDirection) || 0;
      const h = mallinKuva(q.m, q.vis, laskeUusinnanKierto(silma, paikka.x, paikka.y, Number.isFinite(katse) ? katse : null, nykyKatse), pysty ? (ammuttu || (onKohde && (laukaus.makasi || info.osunut)) ? true : onKohde && kohdeLiikkuu ? 'mv' : 'std') : q.vis._posture === 'lay');
      if (!h) continue;
      const pala = leikkaaEdesta(q.m, k, h.c, r, h, vasen, yla, s, pysty ? 0 : jalkaZ(q), pysty);
      const kohteena = onKohde ? !info.osunut : Boolean(tuleva) || (!ammuttu && q.vis._posture !== 'lay' && (laukaus.merkityt || []).includes(q.id));
      if (pala) piirrettavat.push({ pala, etaisyys: r.etaisyys, merkki: kohteena ? kohdeMerkinPaikka(r, hahmonRajat(q, onKohde && laukaus.makasi, h) || RAJAT_OLETUS, vasen, yla, s, onKohde && laukaus.makasi) : null });
    }
    piirrettavat.sort((a, b) => b.etaisyys - a.etaisyys);
    cx.imageSmoothingEnabled = false;
    for (const p of piirrettavat) cx.drawImage(p.pala.c, p.pala.ax, p.pala.ay, p.pala.aw, p.pala.ah);
    cx.imageSmoothingEnabled = true;
    // Sama punainen merkki kuin ampujan kiikarissa (omistaja 1.1.2027 04:16).
    const merkkiApi = window.squid1369Peli;
    if (merkkiApi && typeof merkkiApi.piirraKohdeMerkki === 'function') {
      for (const p of piirrettavat) if (p.merkki) merkkiApi.piirraKohdeMerkki(cx, p.merkki);
    }

    const ristiX = W / 2;
    const ristiY = H / 2;
    if (linssi) {
      cx.drawImage(linssi, ristiX - W, ristiY - H);
    } else {
      piirraTahtainRistikko(ristiX, ristiY, 54, false);
    }
    const peliApi = window.squid1369Peli;
    if (linssi && info.osunut && peliApi && typeof peliApi.piirraLaukausEfekti === 'function') {
      peliApi.piirraLaukausEfekti(cx, { x1: ristiX + KIIKARI_SADE * 0.3, y1: ristiY + KIIKARI_SADE * 1.15, x2: ristiX, y2: ristiY, sk: Math.max(VANA_SK, kohdeKuvassa.koko * s) }, info.ikaJalkeenMs * VANA_HIDASTUS);
    }
    // Otoksen edellinen osuma: laukaus ja veri näkyvät loppuun, vaikka tähtäin jatkaa jo seuraavaan.
    for (const o of osumat) {
      const ika = toistoT - o.t;
      if (ika < 0 || ika >= KC_UUSINTA_OSUMA_MS) continue;
      const q = kuvaan(k, Number(o.laukaus.kx), Number(o.laukaus.ky), o.laukaus.makasi ? 0.3 : 1.2);
      if (!(q.w > 0)) continue;
      const qx = (q.x - vasen) * s, qy = (q.y - yla) * s;
      if (linssi && peliApi && typeof peliApi.piirraLaukausEfekti === 'function') {
        peliApi.piirraLaukausEfekti(cx, { x1: ristiX + KIIKARI_SADE * 0.3, y1: ristiY + KIIKARI_SADE * 1.15, x2: qx, y2: qy, sk: Math.max(VANA_SK, q.koko * s) }, ika * VANA_HIDASTUS);
      }
      if (Math.hypot(qx - ristiX, qy - ristiY) < KIIKARI_SADE) piirraVeriRoiske(qx, qy, Math.max(1.5, q.koko * s), ika);
    }
    if (info.osunut) {
      const osuma = loppuKuvassa && loppuKuvassa.w > 0 ? loppuKuvassa : kohdeKuvassa;
      piirraVeriRoiske((osuma.x - vasen) * s, (osuma.y - yla) * s, Math.max(1.5, kohdeKuvassa.koko * s), info.ikaJalkeenMs);
    }

    piirraYlarivi('REPLAY', '#ff4040');
    piirraTekstiLaatta(naytaPelaajaTeksti(laukaus, false), W / 2, H - 30, 44, '#ffffff', 'center');
    return true;
  };

  const naytaKerros = (v) => {
    if (v !== nakyy) {
      nakyy = v;
      kerros.style.display = v ? '' : 'none';
      kuplaKerros.style.display = kerros.style.display;
    }
  };

  const asetaSlot = (slot, res) => {
    const nak = Boolean(res && res.nakyy);
    if (nak !== slot.nakyy) {
      slot.nakyy = nak;
      slot.c.style.display = nak ? '' : 'none';
      if (nak) slot.synced = false;
    }
    if (nak && res.matrix !== slot.muunnos) {
      slot.muunnos = res.matrix;
      slot.c.style.transform = res.matrix;
    }
  };

  const haePieniTvObjekti = () => {
    const id = Number(window.S1369_KILL_CAM_TV_ID) || tvId;
    try { return e.getRoomObject(HUONE, id, 10) || null; } catch (err) { return null; }
  };

  // Look up big screen strictly by furniture type ('cine_screen'), never by id
  const haeIsoTvObjekti = () => {
    try {
      if (isoIdMuisti !== null) {
        const o = e.getRoomObject(HUONE, isoIdMuisti, 10);
        if (o && o.type === ISO_TYYPPI) return o;
        isoIdMuisti = null;
      }
      const lista = (e.getRoomObjects && e.getRoomObjects(HUONE, 10)) || [];
      const loydetty = lista.find((q) => q && q.type === ISO_TYYPPI) || null;
      isoIdMuisti = loydetty ? loydetty.id : null;
      return loydetty;
    } catch (err) {
      return null;
    }
  };

  const kanvas = () => {
    if (kangasMuisti && kangasMuisti.isConnected) return kangasMuisti;
    const nodes = document.querySelectorAll('.roomView-background > canvas');
    for (const c of nodes) {
      if (typeof c.onmousedown === 'function') return (kangasMuisti = c);
    }
    return nodes[0] || null;
  };

  const asetaSlotKoko = (slot, res) => {
    if (!res || !res.nakyy) return;
    const dpr = Number(window.devicePixelRatio) || 1;
    const k = laskeKangasKoko(res.w, res.h, dpr, slot.c.width, slot.c.height);
    if (k.vaihda) {
      slot.c.width = k.w;
      slot.c.height = k.h;
      slot.synced = false;
    }
  };

  const kopioiRuutuun = (slot) => {
    const dw = slot.c.width;
    const dh = slot.c.height;
    const g = slot.ctx;
    g.imageSmoothingEnabled = true;
    try { g.imageSmoothingQuality = 'high'; } catch (err) {}
    if (W / dw > 2 || H / dh > 2) {
      puoliCtx.imageSmoothingEnabled = true;
      try { puoliCtx.imageSmoothingQuality = 'high'; } catch (err) {}
      puoliCtx.drawImage(kuva, 0, 0, W, H, 0, 0, puoliKangas.width, puoliKangas.height);
      g.drawImage(puoliKangas, 0, 0, puoliKangas.width, puoliKangas.height, 0, 0, dw, dh);
    } else {
      g.drawImage(kuva, 0, 0, W, H, 0, 0, dw, dh);
    }
    if (nukkeKuva && naytaKulmaruutu(tila.vaihe)) {
      const q = NUKKE_KULMA;
      const sx = dw / W;
      const sy = dh / H;
      const x = (W - q.w - q.vara) * sx;
      const y = q.vara * sy;
      // Frame follows the doll's real pose in the room: red = watching, green = turned away.
      g.fillStyle = lueNukkeKatsoo() ? '#e8303c' : '#3fc46a';
      g.fillRect(x - 6 * sx, y - 6 * sy, (q.w + 12) * sx, (q.h + 12) * sy);
      g.drawImage(nukkeKangas, 0, 0, nukkeKangas.width, nukkeKangas.height, x, y, q.w * sx, q.h * sy);
    }
    slot.synced = true;
  };

  // Ruutujen paikka ja koko huoneen nykyisestä piirrosta. Kutsutaan myös heti pelin piirron jälkeen, muuten kuva irtoaa telkkarista zoomatessa.
  const laskeRuudut = (rc, geo, r) => {
    const pieniTv = haePieniTvObjekti();
    const isoTv = haeIsoTvObjekti();
    const isoSuunta = isoTv && typeof isoTv.getDirection === 'function' ? ((isoTv.getDirection().x % 360) + 360) % 360 : 0;
    const isoMitta = isoSuunta === 0 ? ISO_RUUTU : (isoSuunta === 90 ? ISO_RUUTU_VASEN : null);
    return {
      pieni: pieniTv && typeof pieniTv.getLocation === 'function' ? laskeRuutuMuunnos(pieniTv.getLocation(), tvRuutu, rc, geo, r) : { nakyy: false },
      iso: isoTv && isoMitta && typeof isoTv.getLocation === 'function' ? laskeRuutuMuunnos(isoTv.getLocation(), isoMitta, rc, geo, r) : { nakyy: false },
    };
  };
  let kangasRect = null;
  const sijoitaPiirronJalkeen = () => {
    if (!paalla || !kangasRect || !nakyy || document.hidden || Number(e.activeRoomId) !== HUONE) return;
    const rc = e.getRoomInstanceRenderingCanvas(HUONE, 1);
    const geo = e.getRoomInstanceGeometry(HUONE, 1);
    if (!rc || !geo) return;
    const q = laskeRuudut(rc, geo, kangasRect);
    asetaSlot(pieniSlot, q.pieni);
    asetaSlot(isoSlot, q.iso);
  };
  const piirronJalkeen = window.squidPiirronJalkeen || null;
  const lopetaSijoitus = piirronJalkeen ? piirronJalkeen.lisaa(sijoitaPiirronJalkeen) : null;

  // ---- Eliminointitaulu (huoneet/1381-eliminointi.js): näytetään uusintojen jälkeen, katkeaa uuden kierroksen alkuun ----
  const tauluPelaajat = new Map(); // id -> { id, numero, elossa, naama }
  const tauluEliminoidut = new Set(); // idt, jotka putosivat tällä kierroksella
  // Kesken pelin taulu näkyy aina ammunnan jälkeen, kun joku putosi: siinä harmaantuvat vain sen vuoron pudonneet
  // (omistaja 1.1.2027 08:07: "väläyttää tv:ssä kun on eliminointeja"). Tauolla näkyvät koko pelin pudonneet.
  const vuoronPudonneet = new Set();
  const vuoroNaytetyt = new Set();
  let vuoroTaulu = null; // { alku, idt }
  let tauluAlku = 0;
  let tauluValmis = false;
  let tauluViimMs = 0;
  let tauluMaxMs = 0;

  const teeNaamaKangas = (w, h) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  };
  const paivitaTauluPelaajat = (hahmot) => {
    const el = window.squidEliminointi;
    const peli = window.squid1369Peli;
    const srv = peli && typeof peli.tila === 'function' ? peli.tila() : null;
    if (!el || !srv || !Array.isArray(srv.pelaajat)) return;
    const tauolla = luePeliVaihe() === 0; // tauolla pudonneet nousevat ja numerot vaihtuvat: taulu näyttää päättyneen pelin
    let tehty = false; // yksi naama kerrallaan: kaikkien teko samassa ruudussa nykäisisi
    for (const p of srv.pelaajat) {
      if (!p || p.katsoja || p.vartija || !Number.isInteger(p.numero)) continue;
      let ent = tauluPelaajat.get(p.id);
      if (!ent) {
        if (tauolla) continue;
        ent = { id: p.id, numero: p.numero, elossa: !p.makaa, naama: null };
        tauluPelaajat.set(p.id, ent);
      } else if (!tauolla) {
        ent.numero = p.numero;
        if (ent.elossa && p.makaa && !vuoroNaytetyt.has(p.id)) vuoronPudonneet.add(p.id);
        ent.elossa = !p.makaa;
      }
      if (!tauolla && p.makaa) tauluEliminoidut.add(p.id); // kesken pelin tullut ei nähnyt aiempia laukauksia
      if (tehty || ent.naama || !Array.isArray(hahmot)) continue;
      const h = hahmot.find((q) => q && q.vis && q.m && q.m.numero === p.numero);
      if (!h) continue;
      tehty = true;
      try {
        const av = h.vis._data.createAvatarImage(h.vis._figure, 64, h.vis._gender);
        if (!av || (av.isPlaceholder && av.isPlaceholder())) { if (av && av.dispose) av.dispose(); continue; }
        if (typeof av.initActionAppends === 'function') { av.initActionAppends(); av.appendAction('posture', 'std'); av.endActionAppends(); }
        if (typeof av.setDirection === 'function') av.setDirection('full', 3);
        const r = renderoija();
        const tex = r && typeof av.processAsTexture === 'function' ? av.processAsTexture('full', false) : null;
        if (tex) {
          const c = r.texture.generateCanvas(tex);
          const puku = c && window.squidNumerot && window.squidNumerot.piirraKuva(c, null, 3); // sama takki kuin huoneessa, numero on ruudussa itsessään
          const m = puku ? puku.width / c.width : 1, a = el.HAHMO;
          if (c) ent.naama = el.teeNaama(puku || c, teeNaamaKangas, { x: a.x * m, y: a.y * m, w: a.w * m, h: a.h * m, paaX: a.paaX * m, paaY: a.paaY * m, paaH: a.paaH * m });
        }
        if (av.dispose) av.dispose();
      } catch (err) {}
    }
  };
  // Tauko on 10-20 s ja uusinnat voivat viedä sen kokonaan: taulu alkaa viimeistään niin, että se ehtii loppuun ennen uutta peliä.
  const TAULU_VARA_MS = 600;
  const tauluKiireinen = () => {
    const el = window.squidEliminointi, peli = window.squid1369Peli;
    const srv = peli && typeof peli.tila === 'function' ? peli.tila() : null;
    if (!el || !srv || !srv.laskentaKaynnissa || tauluValmis || tauluAlku || !tauluEliminoidut.size || !tauluPelaajat.size) return false;
    return Number(srv.jaljellaMs) <= el.laskeKesto([...tauluPelaajat.values()], [...tauluEliminoidut]) + TAULU_VARA_MS;
  };
  const piirraEliminointiTaulu = (nyt) => {
    const el = window.squidEliminointi;
    if (!el || !tauluEliminoidut.size || !tauluPelaajat.size) return false;
    if (!tauluAlku) tauluAlku = nyt;
    const peli = window.squid1369Peli, srv = peli && typeof peli.tila === 'function' ? peli.tila() : null;
    const pida = Boolean(srv && srv.laskentaKaynnissa && Number(srv.jaljellaMs) < LIVE_LAAJA_KESTO_MS);
    if (piirraTaulu([...tauluEliminoidut], nyt - tauluAlku, pida)) return true;
    tauluValmis = true;
    return false;
  };
  const nollaaVuoroTaulu = () => { vuoronPudonneet.clear(); vuoroTaulu = null; };
  // Palvelin päättää hetken (vuoroTauluSaa). Jos joku liikkuu kesken ruudun, hänet ammutaan ensin ja ruutu näytetään
  // sen jälkeen kerran kokonaan, kaikki vuoron pudonneet mukana (omistaja 2.1.2027 03:46).
  const merkitseNaytetyksi = (idt) => { for (const id of idt) { vuoroNaytetyt.add(id); vuoronPudonneet.delete(id); } };
  const piirraVuoroTaulu = (nyt, vaihe, srv) => {
    const vihrealla = vaihe === 2;
    if (!vuoroTauluSaa(srv, vaihe)) {
      if (vuoroTaulu && (vihrealla || (srv && srv.esitys === 'nukke'))) merkitseNaytetyksi(vuoroTaulu.idt);
      vuoroTaulu = null;
      return false;
    }
    if (!vuoroTaulu) {
      const idt = [...vuoronPudonneet].filter((id) => tauluPelaajat.has(id));
      if (!idt.length || !window.squidEliminointi) return false;
      if (vihrealla) merkitseNaytetyksi(idt);
      vuoroTaulu = { alku: nyt, idt };
    }
    if (piirraTaulu(vuoroTaulu.idt, nyt - vuoroTaulu.alku, true)) return true;
    vuoroTaulu = null;
    return false;
  };
  // pida: loppukuva jää näkyviin, kun sen jälkeen ei mahtuisi kokonaista otosta (omistaja 1.1.2027 23:32: "cut so short").
  const piirraTaulu = (eliminoidut, alkanutMs, pida = false) => {
    const el = window.squidEliminointi;
    const lista = [...tauluPelaajat.values()];
    const kesto = el.laskeKesto(lista, eliminoidut);
    if (alkanutMs >= kesto && !pida) return false;
    const ms = Math.min(alkanutMs, kesto - 1);
    tila.vaihe = 'eliminointi';
    tila.kamera = 'eliminointi';
    const t0 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    el.piirra(cx, { w: W, h: H, pelaajat: lista, eliminoidut, ms, tausta: 'pinkki' });
    const t1 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    tauluViimMs = t1 - t0;
    if (tauluViimMs > tauluMaxMs) tauluMaxMs = tauluViimMs;
    tila.tauluMs = Math.round(tauluViimMs * 100) / 100;
    tila.tauluMaxMs = Math.round(tauluMaxMs * 100) / 100;
    return true;
  };

  const paivita = () => {
    if (!paalla) return;
    malliTyoMs = 0;
    try {
      if (document.hidden || Number(e.activeRoomId) !== HUONE) {
        tila.ohitettuPiilo++;
        asetaSlot(pieniSlot, null);
        asetaSlot(isoSlot, null);
        tila.ruudut.pieni = false;
        tila.ruudut.iso = false;
        return naytaKerros(false);
      }
      esilataa();
      const pieniTv = haePieniTvObjekti();
      const isoTv = haeIsoTvObjekti();
      const cv = kanvas();
      const rc = e.getRoomInstanceRenderingCanvas && e.getRoomInstanceRenderingCanvas(HUONE, 1);
      const geo = e.getRoomInstanceGeometry && e.getRoomInstanceGeometry(HUONE, 1);
      if (!cv || !rc || !geo || (!pieniTv && !isoTv)) {
        tila.ohitettuPiilo++;
        asetaSlot(pieniSlot, null);
        asetaSlot(isoSlot, null);
        tila.ruudut.pieni = false;
        tila.ruudut.iso = false;
        return naytaKerros(false);
      }

      const r = cv.getBoundingClientRect();
      kangasRect = r;
      if (piirronJalkeen) piirronJalkeen.kaari(rc);
      const { pieni: pieniRes, iso: isoRes } = laskeRuudut(rc, geo, r);

      asetaSlot(pieniSlot, pieniRes);
      asetaSlot(isoSlot, isoRes);
      tila.ruudut.pieni = Boolean(pieniRes.nakyy);
      tila.ruudut.iso = Boolean(isoRes.nakyy);

      // Neither screen visible -> do NOT draw or load anything
      // (paitsi kiikarissa: ampuja näkee nuken silmien kuvan kulmassa)
      if (!pieniRes.nakyy && !isoRes.nakyy && window.hahmoPiilossa !== 'kiikari') {
        tila.ohitettuPiilo++;
        return naytaKerros(false);
      }

      const a = r.left + ',' + r.top + ',' + r.width + ',' + r.height;
      if (a !== ala) {
        ala = a;
        for (const k of [kerros, kuplaKerros]) Object.assign(k.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
      }

      // Both screens show the same picture: master canvas + doll in the corner.
      const slotit = [];
      if (pieniSlot.nakyy) { asetaSlotKoko(pieniSlot, pieniRes); slotit.push(pieniSlot); }
      if (isoSlot.nakyy) { asetaSlotKoko(isoSlot, isoRes); slotit.push(isoSlot); }
      const nukkeMuuttui = piirraNukkeRuutu();
      const hahmot = lueHuoneHahmot();
      const nyt = Date.now();
      tarkistaTaustat(nyt);
      const nukkeKatsoo = lueNukkeKatsoo();
      // Kääntyminen näytetään aina, kumpaankin suuntaan (omistaja 1.1.2027 23:41: "it must always show it happen").
      if (kohtiKatsoi !== null && nukkeKatsoo !== kohtiKatsoi) kohtiAlkoiMs = nyt;
      kohtiKatsoi = nukkeKatsoo;
      const kaantyy = nyt - kohtiAlkoiMs < KOHTI_KAANTO_MS;
      const srv = window.squid1369Peli && typeof window.squid1369Peli.tila === 'function' ? window.squid1369Peli.tila() : null;
      const nukkePaikallaan = Boolean(srv && srv.esitys === 'nukke');
      const ammututOdottavat = jono.odottavat().filter(liikeToisto.odottaaPunaista);
      if (ammututOdottavat.length) liikeToisto.nosta(ammututOdottavat[0]);
      const silmaHahmot = liikeToisto.elavana(hahmot, ammututOdottavat);
      const silmaTila = nukkeSilmat.paivita(silmaHahmot, nyt, nukkeKatsoo);
      liikeToisto.syota(silmaHahmot, nyt, nukkeKatsoo, silmaTila.liikkujat);
      // A new round starts live: kill cams and elimination board left over from the previous round are dropped.
      const vaiheNyt = luePeliVaihe();
      if (vaiheNyt === 2 && (viimePeliVaihe === 0 || viimePeliVaihe === null)) { // uusi peli, ei jokainen vihreä: taulu näyttää koko pelin pudonneet
        tauluAlku = 0;
        tauluValmis = false;
        tauluEliminoidut.clear();
        tauluPelaajat.clear();
        nollaaVuoroTaulu();
        vuoroNaytetyt.clear();
        if (window.squidNumerot && typeof window.squidNumerot.tyhjenna === 'function') window.squidNumerot.tyhjenna();
      }
      if (vaiheNyt === 2 && viimePeliVaihe === 0) jono.tyhjenna();
      if (vaiheNyt === 2 && viimePeliVaihe === 1) jono.pudotaMuut();
      if (vaiheNyt !== null) viimePeliVaihe = vaiheNyt;
      if (vaiheNyt === 1 || vaiheNyt === 3) uhriMuisti.lisaa(hahmot, nyt); else if (vaiheNyt !== null) uhriMuisti.nollaa();
      paivitaTauluPelaajat(hahmot);
      if (!uusinta3dValmis && vaiheNyt === 0 && nyt >= uusinta3dAt) {
        uusinta3dAt = nyt + 2000;
        const peli = window.squid1369Peli;
        uusinta3dValmis = Boolean(peli && typeof peli.uusinta3dValmiiksi === 'function' && peli.uusinta3dValmiiksi({ leveys: W, korkeus: H, sade: KIIKARI_SADE }));
      }
      if (vaiheNyt === 0) nollaaVuoroTaulu();
      if (vaiheNyt === 0 && tauluKiireinen()) jono.tyhjenna();
      if (kaantyy || nukkePaikallaan) jono.tyhjenna(); // palvelin on jo odottanut uusinnat loppuun
      const kc = jono.hae(nyt);
      tila.jonossa = jono.koko();
      if (kc) { liikeToisto.keskeyta(); vuoroTaulu = null; }
      let piirretty = false;
      if (kc) {
        piirretty = piirraKillCam(kc, nyt - kc.alku, hahmot, jono.haeAjat(), jono.ketju());
      } else if (kaantyy) {
        vuoroTaulu = null;
        piirretty = piirraLive(hahmot, nyt, nukkeKatsoo, silmaTila, true);
      } else if (vaiheNyt === 0 && !tauluValmis && tauluEliminoidut.size > 0 && piirraEliminointiTaulu(nyt)) {
        piirretty = true;
      } else if (vaiheNyt && piirraVuoroTaulu(nyt, vaiheNyt, srv)) {
        piirretty = true;
      } else {
        piirretty = piirraLive(silmaHahmot, nyt, nukkeKatsoo, silmaTila, nukkePaikallaan);
      }
      // Kiikari peittää ruudut: kopiointi niihin jää väliin, ja ne päivittyvät heti sen sulkeuduttua.
      if (window.hahmoPiilossa === 'kiikari') { for (const slot of slotit) slot.synced = false; return naytaKerros(true); }
      for (const slot of slotit) if (piirretty || nukkeMuuttui || !slot.synced) { kopioiRuutuun(slot); slot.kuplaVanha = true; }
      for (const slot of [pieniSlot, isoSlot]) {
        if (slot.kuplaVanha || slot.c2.style.cssText !== slot.c.style.cssText) paivitaKuplaKuva(slot);
        slot.kuplaVanha = false;
      }
      naytaKerros(true);
    } catch (err) {
      naytaKerros(false);
      if (!tila.virhe) {
        tila.virhe = String((err && err.stack) || err);
        console.error('tv1369:', err);
      }
    }
  };

  const naytaLaukaus = (m) => {
    if (!paalla) return false;
    if (m && !m.ohi && Number.isInteger(m.kohdePalvId)) {
      tauluEliminoidut.add(m.kohdePalvId);
      if (!vuoroNaytetyt.has(m.kohdePalvId)) vuoronPudonneet.add(m.kohdePalvId);
    }
    if (!haePieniTvObjekti() && !haeIsoTvObjekti()) return false;
    const liike = m && !m.ohi && m.ampuja !== 'pelaaja' && Number(m.kohdeId) ? uhrinLiike(uhriMuisti.hae(Number(m.kohdeId)), Date.now()) : null;
    const ok = jono.lisaa(liike ? Object.assign({}, m, { liike }) : m, Date.now());
    if (ok) {
      const k = valitseKillCamKamera(m.ax, m.ay, m.kx, m.ky);
      lataaKamera(k);
      lataaVerikuvat();
      lataaHiekka();
      viimePiirtoAvain = '';
    }
    return ok;
  };

  const asetaTv = (cfg) => {
    if (!cfg) return;
    if (Number.isFinite(Number(cfg.id))) tvId = Number(cfg.id);
    if (cfg.ruutu) tvRuutu = Object.assign({}, tvRuutu, cfg.ruutu);
  };

  const pois = () => {
    if (!paalla) return;
    paalla = false;
    kuvausAbort = true;
    taustaAjastin.nollaa();
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    jono.tyhjenna();
    liveOhjaaja.nollaa();
    nukkeSilmat.nollaa();
    liikeToisto.nollaa();
    uhriMuisti.nollaa();
    nollaaNukkeSilmatKamera();
    tila.katseId = null;
    tila.lukittuId = null;
    tila.toistoId = null;
    tila.toistoMs = null;
    tila.toistoMatka = null;
    tila.liikkujat = [];
    for (const id of [...mallit.keys()]) poistaMalli(id);
    for (const k of [...KAMERAT, ISO_KAMERA]) {
      for (const im of [k.tausta, k.etaisyydet]) {
        if (im) { im.onload = null; im.onerror = null; im.src = ''; }
      }
      k.tausta = null;
      k.etaisyydet = null;
      vapautaKameraKangas(k);
    }
    for (const im of kohtiKuvat.values()) { im.onload = null; im.src = ''; }
    kohtiKuvat.clear();
    veriLammikko = null;
    veriRoiske = null;
    hiekkaKuva = null;
    hiekkaKuvio = null;
    vapautaNukkeKuva();
    kuva.width = 0;
    kuva.height = 0;
    puoliKangas.width = 0;
    puoliKangas.height = 0;
    pieniSlot.c.width = 0;
    pieniSlot.c.height = 0;
    isoSlot.c.width = 0;
    isoSlot.c.height = 0;
    nukkeKangas.width = 0;
    nukkeKangas.height = 0;
    kerros.remove();
    kuplaKerros.remove();
    if (lopetaSijoitus) lopetaSijoitus();
    if (window.tv1369 === api) delete window.tv1369;
  };

  let uusinta3dValmis = false;
  let uusinta3dAt = 0;
  const HIDAS_RUUTU_MS = 19; // alle n. 53 kuvaa/s
  let ruutuVali = 16, edRuutuAt = 0, ruutuNro = 0, kiikariAt = 0;
  const silmukka = () => {
    if (!paalla) return;
    // Telkkari näkyy kiikarin kulmassa ja muurilla: sama kuvataajuus kuin huoneessa (omistaja 1.1.2027 05:48).
    // Jos kone ei jaksa kiikaria 60 kuvaa sekunnissa, telkkari piirretään joka kolmannella ruudulla, kunnes kiikari
    // suljetaan: tähtäimen sulavuus menee telkkarin edelle (omistaja 1.1.2027 06:02: "scope might be a little laggy").
    const t = performance.now();
    if (window.hahmoPiilossa === 'kiikari') {
      const vali = t - edRuutuAt;
      if (!kiikariAt) kiikariAt = t;
      if (vali < 250 && t - kiikariAt > 1500) ruutuVali += (vali - ruutuVali) * 0.05;
      if (ruutuVali > HIDAS_RUUTU_MS) tila.saasto = true;
    } else {
      ruutuVali = 16;
      kiikariAt = 0; // avaaminen itsessään nykii: mittaus alkaa 1,5 s päästä
      tila.saasto = false;
    }
    edRuutuAt = t;
    ruutuNro++;
    if (!tila.saasto || ruutuNro % 3 === 0) paivita();
    raf = requestAnimationFrame(silmukka);
  };

  const api = window.tv1369 = Object.assign({
    versio: 'huone-1369-tv-15',
    pura: pois,
    // Vanha 1369-peli.js kutsuu tv1369.pois():ta omassa purussaan, ja moottori purkaa sen vasta tämän käynnistyttyä.
    pois: () => {},
    tila,
    naytaLaukaus,
    merkitse: (id, maara) => {
      if (Number.isInteger(maara)) katseita.set(id, maara);
      return nukkeSilmat.merkitse(id);
    },
    asetaTv,
    nukenKuva: () => (tila.piirrot > 0 ? kuva : null), // koko telkkarin kuva kiikarin kulmaan (omistaja 1.1.2027 05:22)
    nukkeKatsoo: () => Boolean(lueNukkeKatsoo()),
    paivita,
  }, exportsObj);

  raf = requestAnimationFrame(silmukka);
  return pois;
})(typeof window !== 'undefined' ? window : globalThis);
