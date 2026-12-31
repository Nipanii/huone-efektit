// Huone 1369: lounge TV (live game feed with calm wide/follow cuts + two-shot kill cam).
// Draws once to a single master canvas and displays the exact same image on every visible screen:
//   - small screen: tv_flat (default id 1034154)
//   - big screen: cine_screen (looked up by furniture type, matching huoneet/1161-tv.js)
// Uses pre-rendered 3D room backgrounds (kuvat/1369-tv-a*.webp) and depth maps,
// with real game avatar sprites projected via KAMERAT[n].pv (same approach as huoneet/1161-tv.js).
// Each character uses its own canvas (no shared scratch atlas).
// Lazy-loads images only when a screen is visible; skips drawing when both screens are off-screen or tab is hidden.
// Pure functions are exported for node tests when module.exports exists.
'use strict';

return (function (root) {
  const HUONE = 1369;
  const W = 480;
  const H = 345; // 2.5x big screen (192x138), matches huoneet/1161-tv.js aspect ratio
  const KORKEUS = 110; // standing avatar height in pixels
  const PIKSELI = 1 / 39; // avatar pixel in room tiles (matches 1167-3d-nakyma.js SC)
  const RAKO = 0.1;
  const KAVELY = 4;
  const KILL_CAM_KESTO_MS = 5800;
  const KILL_CAM_AMPUMIS_OSUUS = 0.44;
  const KILL_CAM_LAUKAUS_OSUUS = 0.44;
  const KILL_CAM_LEIKKAUS_OSUUS = 0.62; // cut from 3D shooter POV to isometric fallen close-up
  const REKYYLI_KOURA_MS = 240;
  const LIVE_LAAJA_KESTO_MS = 5500;
  const LIVE_SEURANTA_KESTO_MS = 6500;
  const LIVE_LIIKE_IKKUNA_MS = 6000;
  const KILL_CAM_VARA = 128; // pikseliä tähtäimen keskeltä: pää ja jalat jäävät renkaan (säde 148) sisään
  const LIVE_SEURANTA_ZOOM = 2.0; // ~2x regular isometric scale
  const KAATUNUT_ISO_ZOOM = 3.2; // victim fills roughly half the canvas height
  const ISO_RUUTU_W = 32;
  const ISO_RUUTU_H = 16;
  const VERI_KUVAPOLKU_OLETUS = 'https://nipanii.github.io/huone-efektit/kuvat/1369/';
  const KUVAT_OLETUS = 'https://nipanii.github.io/huone-efektit/kuvat/1369-tv-';

  const ISO_TYYPPI = 'cine_screen';
  const ISO_RUUTU = { x: -32, y: -170, w: 192, h: 138, kalle: 0.5 };
  const PIENI_ID_OLETUS = 1034154;
  const PIENI_RUUTU_OLETUS = { x: -15, y: -56, w: 55, h: 40, kalle: 0.5 };

  // Camera matrices rendered from 1369 room export (hidden bc_block_1 at x=0/y=0, z>=7 excluded;
  // SG_Hohenheim_MurBle sky walls rendered as solid axis-aligned planes).
  // pv = column-major projection * view matrix (axes: x+0.5, z, y+0.5).
  // kierto = avatar rotation offset in eighths relative to default hotel angle.
  // syvyys = [s0, s1] horizontal depth values mapped to depth image greyscale 0..254 (255 = sky/empty).
  const KAMERAT = [
    {
      nimi: 'a1',
      rooli: 'live_wide',
      w: 800,
      h: 580,
      dw: 800,
      dh: 580,
      kierto: 0,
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
      kierto: 0,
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
      kierto: 3,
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
      kierto: 3,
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
      kierto: -3,
      fov: 58,
      pos: [5.5, 28, 11.2],
      look: [23, 30, 0.5],
      syvyys: [14.3341, 52.2693],
      pv: [-0.1488316, 0.9305771, 0.8508344, 0.8491345, 0, 1.2589159, -0.4247615, -0.4239128, 1.3022764, 0.1063517, 0.0972382, 0.0970439, -36.2218872, -22.7143434, -3.5193674, -3.1127353],
    },
  ];

  // Derived projection helpers per camera
  for (const k of KAMERAT) {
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
  // Koko hahmo hattuineen mahtuu, pään päälle jää LAHI_YLA (tekstit ovat sen yläpuolella), jalkojen alle LAHI_ALA.
  const KATSE_X = [0.7, 1, 0.7, 0, -0.7, -1, -0.7, 0]; // katsesuunta -> kuvan vaakasuunta
  const LAHI_YLA = 62;
  const LAHI_ALA = 30;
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
    const nakyy = !(x > r.width || x + w < 0 || y > r.height || y + h + w * kalle < 0);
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

  const valitseKillCamKamera = (ax, ay) => {
    const sx = Number.isFinite(Number(ax)) ? Number(ax) : 19;
    const sy = Number.isFinite(Number(ay)) ? Number(ay) : 0.5;
    let paras = KAMERAT[2]; // a3 default
    let parasEt = Infinity;
    for (let i = 2; i < KAMERAT.length; i++) {
      const k = KAMERAT[i];
      const d = Math.hypot(sx - k.pos[0], sy - k.pos[1]);
      if (d < parasEt) {
        parasEt = d;
        paras = k;
      }
    }
    return paras;
  };

  // Determines kill cam phase from elapsed ms:
  //   'aim'  -> 3D shooter POV zooming toward target
  //   'shot' -> 3D shooter POV impact, recoil, blood burst
  //   'down' -> regular isometric close-up of the fallen player
  const killCamVaihe = (ikaMs) => {
    const p = Math.max(0, Math.min(1, (Number(ikaMs) || 0) / KILL_CAM_KESTO_MS));
    if (p < KILL_CAM_AMPUMIS_OSUUS) {
      return { vaihe: 'aim', p, osuus: p / KILL_CAM_AMPUMIS_OSUUS, osunut: false, ikaJalkeenMs: 0 };
    }
    if (p < KILL_CAM_LEIKKAUS_OSUUS) {
      return {
        vaihe: 'shot',
        p,
        osuus: (p - KILL_CAM_AMPUMIS_OSUUS) / (KILL_CAM_LEIKKAUS_OSUUS - KILL_CAM_AMPUMIS_OSUUS),
        osunut: true,
        ikaJalkeenMs: (p - KILL_CAM_AMPUMIS_OSUUS) * KILL_CAM_KESTO_MS,
      };
    }
    return {
      vaihe: 'down',
      p,
      osuus: (p - KILL_CAM_LEIKKAUS_OSUUS) / (1 - KILL_CAM_LEIKKAUS_OSUUS),
      osunut: true,
      ikaJalkeenMs: (p - KILL_CAM_AMPUMIS_OSUUS) * KILL_CAM_KESTO_MS,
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
  // Priority: recently moved first, then leader (smallest y, closest to doll/finish).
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
    let parasY = Infinity;
    for (const p of kentalla) {
      const m = liikeMuisti && typeof liikeMuisti.get === 'function' ? liikeMuisti.get(p.id) : null;
      const aktiivinen = Boolean(
        p.liikkuiÄsken
        || (m && Number.isFinite(m.liikeMs) && (nytMs - m.liikeMs) <= LIVE_LIIKE_IKKUNA_MS)
      );
      if (
        !paras
        || (aktiivinen && !parasAktiivinen)
        || (aktiivinen === parasAktiivinen && p.y < parasY)
      ) {
        paras = p;
        parasAktiivinen = aktiivinen;
        parasY = p.y;
      }
    }
    return paras;
  };

  // Calm live director: alternates smoothly between 'wide' and 'follow' with minimum hold times.
  // Stays on 'wide' when nobody is playing. Tracks movement & applies gentle smoothing lag.
  const luoLiveOhjaaja = () => {
    const liikeMuisti = new Map();
    let tila = 'wide';
    let vaihtoMs = 0;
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

    const valitse = (hahmot, nytMs = 0) => {
      paivitaLiike(hahmot, nytMs);
      const kohde = valitseSeurattava(hahmot, liikeMuisti, nytMs);
      if (!kohde) {
        tila = 'wide';
        seurattuId = null;
        smoothX = null;
        smoothY = null;
        vaihtoMs = nytMs;
        return { tila: 'wide', kohde: null, fx: 0, fy: 0 };
      }
      if (!vaihtoMs) vaihtoMs = nytMs;
      const kulunut = nytMs - vaihtoMs;
      if (tila === 'wide' && kulunut >= LIVE_LAAJA_KESTO_MS) {
        tila = 'follow';
        vaihtoMs = nytMs;
        seurattuId = kohde.id;
        smoothX = kohde.x;
        smoothY = kohde.y;
      } else if (tila === 'follow' && kulunut >= LIVE_SEURANTA_KESTO_MS) {
        tila = 'wide';
        vaihtoMs = nytMs;
      }

      if (tila === 'follow') {
        const aktiivinen = (hahmot || []).find((p) => p && p.id === seurattuId && !(p.makaa || (p.vis && p.vis._posture === 'lay')) && p.x >= 4 && p.x <= 36 && p.y >= 7 && p.y <= 55) || kohde;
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
        return { tila: 'follow', kohde: aktiivinen, fx: smoothX, fy: smoothY };
      }
      return { tila: 'wide', kohde: null, fx: 0, fy: 0 };
    };

    const nollaa = () => {
      liikeMuisti.clear();
      tila = 'wide';
      vaihtoMs = 0;
      seurattuId = null;
      smoothX = null;
      smoothY = null;
    };

    return { valitse, nollaa, haeTila: () => tila };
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
    if (polku.length === 1 || t <= polku[0].t) {
      return { x: Number(polku[0].x) || 0, y: Number(polku[0].y) || 0 };
    }
    const viim = polku[polku.length - 1];
    if (t >= viim.t) {
      return { x: Number(viim.x) || 0, y: Number(viim.y) || 0 };
    }
    for (let i = 1; i < polku.length; i++) {
      const a = polku[i - 1];
      const b = polku[i];
      if (t <= b.t) {
        const vali = b.t - a.t;
        const u = vali > 0 ? Math.max(0, Math.min(1, (t - a.t) / vali)) : 1;
        return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
      }
    }
    return { x: Number(viim.x) || 0, y: Number(viim.y) || 0 };
  };

  // Crop + perspective zoom rectangle inside camera image [0..k.w, 0..k.h] centered on (fx, fy).
  const laskeRajaus = (k, fx, fy, zoom = 1) => {
    const pienin = Math.max(W / k.w, H / k.h);
    const s = Math.max(pienin, zoom);
    const vw = W / s;
    const vh = H / s;
    const vasen = Math.max(0, Math.min(k.w - vw, fx - vw / 2));
    const yla = Math.max(0, Math.min(k.h - vh, fy - vh / 2));
    return { s, vasen, yla, vw, vh };
  };

  // Kill camin zoom: kohde kasvaa neljäsosasta puoleen kuvan korkeudesta etäisyydestä riippumatta.
  const tappokuvanZoom = (koko, t) => {
    if (!(koko > 0)) return 1;
    const u = Math.max(0, Math.min(1, Number(t) || 0));
    return (0.26 + 0.24 * u * u) * H / (KORKEUS * koko);
  };

  // Queue / latest-wins controller for consecutive hits. Misses are ignored.
  const luoKillCamJono = () => {
    let aktiivinen = null;
    const jono = [];
    const lisaa = (m, nyt = Date.now()) => {
      if (!m || m.ampuja !== 'pelaaja' || m.ohi) return false;
      const item = Object.assign({}, m, { alku: nyt });
      if (!aktiivinen) {
        aktiivinen = item;
      } else {
        jono.length = 0;
        jono.push(item);
      }
      return true;
    };
    const hae = (nyt = Date.now()) => {
      if (!aktiivinen) {
        if (jono.length) {
          aktiivinen = jono.shift();
          aktiivinen.alku = nyt;
        }
        return aktiivinen;
      }
      if (nyt - aktiivinen.alku >= KILL_CAM_KESTO_MS) {
        if (jono.length) {
          aktiivinen = jono.shift();
          aktiivinen.alku = nyt;
        } else {
          aktiivinen = null;
        }
      }
      return aktiivinen;
    };
    const tyhjenna = () => {
      aktiivinen = null;
      jono.length = 0;
    };
    const onAktiivinen = () => Boolean(aktiivinen || jono.length);
    return { lisaa, hae, tyhjenna, onAktiivinen, koko: () => (aktiivinen ? 1 : 0) + jono.length };
  };

  // Compact English text helper for small/big TV glass
  const lyhytNimi = (s, oletus = 'Player') => {
    const t = String(s || oletus).trim();
    return t.length > 14 ? t.slice(0, 13) + '…' : t;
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
    KILL_CAM_KESTO_MS,
    KILL_CAM_AMPUMIS_OSUUS,
    KILL_CAM_LAUKAUS_OSUUS,
    KILL_CAM_LEIKKAUS_OSUUS,
    LIVE_LAAJA_KESTO_MS,
    LIVE_SEURANTA_KESTO_MS,
    LIVE_SEURANTA_ZOOM,
    KAATUNUT_ISO_ZOOM,
    tappokuvanZoom,
    KAMERAT,
    kuvaan,
    isoKuvaan,
    sovitaLahikuva,
    lahikuvanKeski,
    LAHI_YLA,
    LAHI_ALA,
    laskeRuutuMuunnos,
    peitonRaja,
    valitseKillCamKamera,
    killCamVaihe,
    valitseLiveKamera,
    valitseSeurattava,
    luoLiveOhjaaja,
    laskeTahtaysKorkeus,
    interpoloiPolku,
    laskeRajaus,
    luoKillCamJono,
    lyhytNimi,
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
  const jono = luoKillCamJono();
  const liveOhjaaja = luoLiveOhjaaja();
  const tila = {
    tila: 'live',
    kamera: 'a1',
    vaihe: 'wide',
    ruudut: { pieni: false, iso: false },
    seurattuId: null,
    piirrot: 0,
    luettu: 0,
    muistista: 0,
    ohitettuPiilo: 0,
    jonossa: 0,
    virhe: null,
  };

  // Master offscreen canvas: draw once per update, copy to every visible screen slot
  const kuva = document.createElement('canvas');
  kuva.width = W;
  kuva.height = H;
  const cx = kuva.getContext('2d', { alpha: false });

  // Overlay layer (matches huoneet/1161-tv.js: above lights z:1, below speech bubbles z:20, pointer-events:none)
  const kerros = document.createElement('div');
  kerros.id = 'tv1369';
  kerros.setAttribute('data-squid1369', 'killcam');
  kerros.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;pointer-events:none;z-index:2;display:none';

  const teeRuutuSlot = (nimi) => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    c.setAttribute('data-ruutu', nimi);
    c.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0;display:none;pointer-events:none';
    kerros.appendChild(c);
    return { nimi, c, ctx: c.getContext('2d', { alpha: false }), nakyy: false, muunnos: '', synced: false };
  };
  const pieniSlot = teeRuutuSlot('pieni');
  const isoSlot = teeRuutuSlot('iso');
  document.body.appendChild(kerros);

  // Lazy image loader for camera backgrounds & depth maps
  const haeKuva = (k, tyyppi) => {
    const prop = tyyppi === 'bg' ? 'tausta' : 'etaisyydet';
    if (k[prop] || (tyyppi === 'bg' && k.vari) || (tyyppi === 'syv' && k.savy)) return;
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => {
      if (!paalla) return;
      if (tyyppi === 'bg') {
        k.taustaValmis = im;
        const c = document.createElement('canvas');
        c.width = k.w;
        c.height = k.h;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(im, 0, 0, k.w, k.h);
        k.vari = new Uint32Array(g.getImageData(0, 0, k.w, k.h).data.buffer);
        c.width = 0; c.height = 0;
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
    im.src = KUVAT + k.nimi + (tyyppi === 'syv' ? '-syvyys' : '') + '.webp';
    k[prop] = im;
  };

  const lataaKamera = (k) => {
    haeKuva(k, 'bg');
    haeKuva(k, 'syv');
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
  };

  const poistaMalli = (id) => {
    vapautaMalli(mallit.get(id));
    mallit.delete(id);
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

  // pakko: true = makaa, 'std' tai 'mv' = seisoo tai kävelee, vaikka hahmo makaisi jo huoneessa
  const mallinKuva = (m, vis, kierto, pakko = false) => {
    const pakotaMakuu = pakko === true;
    const pakkoAsento = pakotaMakuu ? 'lay' : (pakko || '');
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
      Object.assign(m, { avatar: uusi, asu, toiminnot: null, avain: '', kuvat: new Map(), kuva: null, peite: null, omaKangas: null, makuuAvatar: null });
    }
    const o = m.avatar;
    // Makuukuvia on vain suunnissa 2 ja 4, muissa kuva olisi tyhjä.
    const katse = (a._mainDirection + kierto + 8) % 8;
    const runko = pakotaMakuu && katse !== 2 && katse !== 4 ? (katse === 3 || katse === 5 || katse === 0 ? 4 : 2) : katse;
    const paa = pakotaMakuu ? runko : (a._headDirection + kierto + 8) % 8;
    const vaihe = pakkoAsento
      ? (pakkoAsento === 'mv' ? Math.floor(Date.now() / 90) % KAVELY : 0)
      : (vis._posture === 'mv' ? a._frameCounter % KAVELY : 0);
    const avain = runko + '|' + paa + '|' + vaihe + '|' + (pakkoAsento ? '!' + pakkoAsento : vis._posture);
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
    if (!c) {
      const r = renderoija();
      const t = r && o.processAsTexture('full', false);
      if (!t) { m.avain = ''; return null; }
      c = r.texture.generateCanvas(t);
      tila.luettu++;
      if (kAvain) m.kuvat.set(kAvain, c);
    } else {
      tila.muistista++;
    }
    const [sx = 0, sy = 0] = o.getCanvasOffsets() || [];
    const offset = pakkoAsento ? 0 : (vis._postureOffset || 0);
    return (m.kuva = { c, x: c.width / 2 - sx, y: c.height - 16 - sy - offset });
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
      const u = { yla: h.y - b.y0, ala: b.y1 - h.y, vasen: h.x - b.x0, oikea: b.x1 - h.x };
      const v = q.m.rajat[avain];
      q.m.rajat[avain] = v ? {
        yla: Math.max(v.yla, u.yla), ala: Math.max(v.ala, u.ala), vasen: Math.max(v.vasen, u.vasen), oikea: Math.max(v.oikea, u.oikea),
      } : u;
    }
    return q.m.rajat[avain] || null;
  };
  const RAJAT_OLETUS = { yla: 110, ala: 8, vasen: 32, oikea: 32 };

  // Per-character foreground occlusion mask (own canvas, no shared atlas!)
  // Makaavan asennon siirtymä veisi jalat lattian alle, jolloin lattia peittäisi koko hahmon.
  const jalkaZ = (q) => (q.vis._posture === 'lay' ? q.z : q.z - (q.vis._postureOffset || 0) * PIKSELI);

  const leikkaaEdesta = (m, k, c, r, h, vasen, yla, s, jalat, eiPeittoa = false) => {
    const ax = Math.round((r.x - h.x * r.koko - vasen) * s);
    const ay = Math.round((r.y - h.y * r.koko - yla) * s);
    const aw = Math.round(c.width * r.koko * s);
    const ah = Math.round(c.height * r.koko * s);
    if (ax >= W || ay >= H || ax + aw <= 0 || ay + ah <= 0 || aw <= 0 || ah <= 0) return null;
    if (!k.savy || eiPeittoa) return { c, ax, ay, aw, ah, peitetty: false };

    const dw = k.dw || k.w;
    const dh = k.dh || k.h;
    const sx0 = Math.max(0, Math.floor(r.x - h.x * r.koko));
    const sy0 = Math.max(0, Math.floor(r.y - h.y * r.koko));
    const sx1 = Math.min(k.w, Math.ceil(r.x + (c.width - h.x) * r.koko));
    const sy1 = Math.min(k.h, Math.ceil(r.y + (c.height - h.y) * r.koko));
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
    if (veriRoiske && veriRoiske.naturalWidth && ikaJalkeenMs < 550) {
      const rw = 54 * sk * (0.6 + 0.5 * (ikaJalkeenMs / 550));
      const rh = 42 * sk * (0.6 + 0.5 * (ikaJalkeenMs / 550));
      cx.save();
      cx.globalAlpha = Math.max(0, 1 - ikaJalkeenMs / 550);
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

  // Seamless sand floor + faint isometric tile grid for crisp close-up shots (no extra room capture!)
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
    // Subtle isometric grid lines so motion reads clearly on the TV
    const minTileX = Math.floor(fx - 10);
    const maxTileX = Math.ceil(fx + 10);
    const minTileY = Math.floor(fy - 10);
    const maxTileY = Math.ceil(fy + 10);
    cx.strokeStyle = 'rgba(110,86,48,0.09)';
    cx.lineWidth = 1;
    cx.beginPath();
    for (let tx = minTileX; tx <= maxTileX; tx++) {
      const a = isoKuvaan(tx, minTileY, 0, fx, fy, zoom);
      const b = isoKuvaan(tx, maxTileY, 0, fx, fy, zoom);
      cx.moveTo(a.x, a.y);
      cx.lineTo(b.x, b.y);
    }
    for (let ty = minTileY; ty <= maxTileY; ty++) {
      const a = isoKuvaan(minTileX, ty, 0, fx, fy, zoom);
      const b = isoKuvaan(maxTileX, ty, 0, fx, fy, zoom);
      cx.moveTo(a.x, a.y);
      cx.lineTo(b.x, b.y);
    }
    cx.stroke();
    cx.restore();
  };

  // Draws regular isometric close-up with real game avatars (kierto: 0)
  const piirraIsoLahi = (hahmot, fx, fy, zoom, opts = {}) => {
    piirraHiekkaLattia(fx, fy, zoom);
    const kohdeId = Number(opts.kohdeId) || 0;
    const pakotaMakuuId = Number(opts.pakotaMakuuId) || 0;
    const kohdePos = opts.kohdePos || null;

    if (opts.veri && Number.isFinite(opts.veri.x) && Number.isFinite(opts.veri.y)) {
      const vp = isoKuvaan(opts.veri.x, opts.veri.y, 0, fx, fy, zoom);
      piirraVeriLammikko(vp.x, vp.y, zoom * 0.72, opts.veri.ikaMs || 900);
    }

    const piirrettavat = [];
    for (const q of hahmot) {
      const onKohde = kohdeId && q.id === kohdeId;
      const hx = onKohde && kohdePos ? kohdePos.x : q.x;
      const hy = onKohde && kohdePos ? kohdePos.y : q.y;
      const p = isoKuvaan(hx, hy, q.z, fx, fy, zoom);
      if (p.x < -180 || p.x > W + 180 || p.y < -180 || p.y > H + 180) continue;
      const makaa = (pakotaMakuuId && q.id === pakotaMakuuId) || q.vis._posture === 'lay';
      const h = mallinKuva(q.m, q.vis, 0, makaa);
      if (!h) continue;
      piirrettavat.push({
        c: h.c,
        ax: Math.round(p.x - h.x * zoom),
        ay: Math.round(p.y - h.y * zoom),
        aw: Math.round(h.c.width * zoom),
        ah: Math.round(h.c.height * zoom),
        etaisyys: p.etaisyys,
      });
    }
    piirrettavat.sort((a, b) => a.etaisyys - b.etaisyys);
    cx.imageSmoothingEnabled = false;
    for (const p of piirrettavat) cx.drawImage(p.c, p.ax, p.ay, p.aw, p.ah);
    cx.imageSmoothingEnabled = true;
  };

  const piirraTahtainRistikko = (x, y, r, osuma = false) => {
    cx.save();
    cx.fillStyle = 'rgba(0,0,0,0.48)';
    cx.beginPath();
    cx.rect(0, 0, W, H);
    cx.arc(x, y, r, 0, Math.PI * 2, true);
    cx.fill('evenodd');

    cx.strokeStyle = 'rgba(224,86,156,0.78)';
    cx.lineWidth = 4;
    cx.beginPath();
    cx.arc(x, y, r, 0, Math.PI * 2);
    cx.stroke();

    cx.strokeStyle = 'rgba(255,60,60,0.92)';
    cx.lineWidth = 2.2;
    cx.beginPath();
    cx.moveTo(x - r + 8, y); cx.lineTo(x - 10, y);
    cx.moveTo(x + 10, y); cx.lineTo(x + r - 8, y);
    cx.moveTo(x, y - r + 8); cx.lineTo(x, y - 10);
    cx.moveTo(x, y + 10); cx.lineTo(x, y + r - 8);
    cx.stroke();

    cx.fillStyle = '#ff3030';
    cx.beginPath();
    cx.arc(x, y, 3.5, 0, Math.PI * 2);
    cx.fill();

    if (osuma) {
      cx.strokeStyle = '#ffffff';
      cx.lineWidth = 3;
      cx.beginPath();
      for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        cx.moveTo(x + dx * 10, y + dy * 10);
        cx.lineTo(x + dx * 22, y + dy * 22);
      }
      cx.stroke();
    }
    cx.restore();
  };

  const piirraTekstiLaatta = (teksti, x, y, koko, vari = '#fff', align = 'left') => {
    cx.font = `700 ${koko}px Ubuntu,sans-serif`;
    cx.textBaseline = 'middle';
    cx.textAlign = align;
    const tw = cx.measureText(teksti).width;
    const bx = align === 'center' ? x - tw / 2 - 8 : align === 'right' ? x - tw - 16 : x;
    cx.fillStyle = 'rgba(0,0,0,0.72)';
    cx.fillRect(Math.round(bx), Math.round(y - koko * 0.72), Math.round(tw + 16), Math.round(koko * 1.44));
    cx.fillStyle = vari;
    cx.fillText(teksti, Math.round(align === 'left' ? x + 8 : align === 'right' ? x - 8 : x), Math.round(y));
  };

  const lueHuoneHahmot = () => {
    const lista = [];
    const objs = e.getRoomObjects(HUONE, 100) || [];
    for (const o of objs) {
      const L = o && o.getLocation && o.getLocation();
      const vis = o && o.visualization;
      if (!L || !vis || !vis._data || !vis._data.createAvatarImage) continue;
      // Miinus-id on 1369-veri.js:n apuhahmo, ellei se ole testipelaaja.
      if (o.id < 0 && !(window.squid1369Testi && window.squid1369Testi.onBotti && window.squid1369Testi.onBotti(o.id))) continue;
      let m = mallit.get(o.id);
      if (!m) mallit.set(o.id, (m = { avatar: null, asu: '', toiminnot: null, avain: '', kuvat: new Map(), kuva: null, peite: null, omaKangas: null }));
      lista.push({ id: o.id, o, x: L.x, y: L.y, z: L.z, L, vis, m });
    }
    for (const id of [...mallit.keys()]) {
      if (!lista.some((q) => q.id === id)) poistaMalli(id);
    }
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

  let seurantaRajaus = null;
  // Returns true if master canvas was redrawn
  const piirraLive = (hahmot, nytMs) => {
    const valinta = liveOhjaaja.valitse(hahmot, nytMs);
    tila.tila = 'live';
    tila.vaihe = valinta.tila;
    tila.seurattuId = valinta.kohde ? valinta.kohde.id : null;

    if (valinta.tila === 'follow' && valinta.kohde) {
      tila.kamera = 'iso-follow';
      const kq = valinta.kohde;
      const katse = (kq.vis._avatarImage && kq.vis._avatarImage._mainDirection) || 0;
      const uusiRajaus = sovitaLahikuva(hahmonRajat(kq, false, mallinKuva(kq.m, kq.vis, 0)) || RAJAT_OLETUS, LIVE_SEURANTA_ZOOM, katse);
      if (!seurantaRajaus || seurantaRajaus.id !== kq.id) {
        seurantaRajaus = Object.assign({ id: kq.id }, uusiRajaus);
      } else {
        for (const n of ['zoom', 'jalkaX', 'jalkaY']) seurantaRajaus[n] += (uusiRajaus[n] - seurantaRajaus[n]) * 0.08;
      }
      const keski = lahikuvanKeski(valinta.fx, valinta.fy, kq.z, seurantaRajaus);
      const avain = [
        'follow',
        hiekkaKuva ? 1 : 0,
        Math.round(keski.fx * 20),
        Math.round(keski.fy * 20),
        Math.round(seurantaRajaus.zoom * 50),
        ...hahmot.map((q) => [q.id, Math.round(q.x * 10), Math.round(q.y * 10), q.vis._posture, q.vis._avatarImage && q.vis._avatarImage._mainDirection].join(',')),
      ].join('|');
      if (avain === viimePiirtoAvain) return false;
      viimePiirtoAvain = avain;
      tila.piirrot++;

      piirraIsoLahi(hahmot, keski.fx, keski.fy, seurantaRajaus.zoom);
      piirraTekstiLaatta('LIVE', 12, 24, 24, '#5df08a', 'left');
      piirraTekstiLaatta('CAM', W - 12, 24, 22, '#ffffff', 'right');
      return true;
    }

    const k = valitseLiveKamera(hahmot);
    lataaKamera(k);
    tila.kamera = k.nimi;
    if (!k.taustaValmis) {
      const avain = 'loading|' + k.nimi;
      if (avain === viimePiirtoAvain) return false;
      viimePiirtoAvain = avain;
      cx.fillStyle = '#0e1116';
      cx.fillRect(0, 0, W, H);
      piirraTekstiLaatta('LIVE', 12, 24, 24, '#5df08a', 'left');
      return true;
    }
    const avain = [
      'live', k.nimi, k.savy ? 1 : 0,
      ...hahmot.map((q) => [q.id, Math.round(q.x * 10), Math.round(q.y * 10), q.vis._posture, q.vis._avatarImage && q.vis._avatarImage._mainDirection].join(',')),
    ].join('|');
    if (avain === viimePiirtoAvain) return false;
    viimePiirtoAvain = avain;
    tila.piirrot++;

    const { s, vasen, yla, vw, vh } = laskeRajaus(k, k.w / 2, k.h / 2, Math.max(W / k.w, H / k.h));
    cx.imageSmoothingEnabled = true;
    cx.drawImage(k.taustaValmis, vasen, yla, vw, vh, 0, 0, W, H);

    const piirrettavat = [];
    for (const q of hahmot) {
      const r = kuvaan(k, q.x, q.y, q.z);
      if (r.w <= 0) continue;
      const h = mallinKuva(q.m, q.vis, k.kierto, q.vis._posture === 'lay');
      if (!h) continue;
      const pala = leikkaaEdesta(q.m, k, h.c, r, h, vasen, yla, s, jalkaZ(q));
      if (pala) piirrettavat.push({ pala, etaisyys: r.etaisyys });
    }
    piirrettavat.sort((a, b) => b.etaisyys - a.etaisyys);
    cx.imageSmoothingEnabled = false;
    for (const p of piirrettavat) cx.drawImage(p.pala.c, p.pala.ax, p.pala.ay, p.pala.aw, p.pala.ah);
    cx.imageSmoothingEnabled = true;

    piirraTekstiLaatta('LIVE', 12, 24, 24, '#5df08a', 'left');
    return true;
  };

  // Returns true (always animates during active kill cam replay)
  const piirraKillCam = (laukaus, ikaMs, hahmot) => {
    const info = killCamVaihe(ikaMs);
    lataaVerikuvat();
    tila.tila = 'killcam';
    tila.vaihe = info.vaihe;
    tila.piirrot++;

    const uusinta = laukaus.uusinta && Array.isArray(laukaus.uusinta.tahtays) && laukaus.uusinta.tahtays.length > 0
      ? laukaus.uusinta
      : null;
    const polku = uusinta && Array.isArray(uusinta.kohdePolku) && uusinta.kohdePolku.length > 0
      ? uusinta.kohdePolku
      : [{ t: 0, x: Number(laukaus.kx) || 19, y: Number(laukaus.ky) || 30 }];
    const alkuT = uusinta ? Number(uusinta.tahtays[0].t) || 0 : 0;
    const loppuT = uusinta ? Number(uusinta.tahtays[uusinta.tahtays.length - 1].t) || alkuT : 0;
    const kestoT = Math.max(1, loppuT - alkuT);
    const toistoT = alkuT + Math.min(1, info.p / KILL_CAM_AMPUMIS_OSUUS) * kestoT;
    const kohdePos = interpoloiPolku(polku, toistoT) || { x: Number(laukaus.kx) || 19, y: Number(laukaus.ky) || 30 };
    const kohdeId = Number(laukaus.kohdeId) || 0;

    // SHOT 2: Cut to regular isometric close-up of the fallen player
    if (info.vaihe === 'down') {
      tila.kamera = 'iso-down';
      const viimPos = polku[polku.length - 1] || kohdePos;
      const uhri = hahmot.find((q) => q.id === kohdeId);
      const r = sovitaLahikuva((uhri && hahmonRajat(uhri, true, mallinKuva(uhri.m, uhri.vis, 0, true))) || { yla: 50, ala: 20, vasen: 50, oikea: 50 }, KAATUNUT_ISO_ZOOM, 3, 52);
      const keski = lahikuvanKeski(viimPos.x, viimPos.y, uhri ? uhri.z : 0, r);
      piirraIsoLahi(hahmot, keski.fx, keski.fy, r.zoom, {
        kohdeId,
        pakotaMakuuId: kohdeId,
        kohdePos: viimPos,
        veri: { x: viimPos.x, y: viimPos.y, ikaMs: info.ikaJalkeenMs },
      });
      piirraTekstiLaatta('DOWN', 12, 24, 24, '#ff4040', 'left');
      piirraTekstiLaatta(lyhytNimi(laukaus.kohdeNimi, 'Player'), W / 2, H - 24, 22, '#ffffff', 'center');
      return true;
    }

    // SHOT 1: 3D shooter POV (aim -> shot + recoil + blood burst)
    const k = valitseKillCamKamera(laukaus.ax, laukaus.ay);
    lataaKamera(k);
    tila.kamera = k.nimi;
    if (!k.taustaValmis) {
      cx.fillStyle = '#0e1116';
      cx.fillRect(0, 0, W, H);
      piirraTekstiLaatta('KILL CAM', 12, 24, 24, '#ff4040', 'left');
      return true;
    }

    const aimPos = uusinta ? (interpoloiPolku(uusinta.tahtays, toistoT) || kohdePos) : kohdePos;
    const proj2D = teeProj2D();
    const body = (proj2D && uusinta)
      ? laskeTahtaysKorkeus(aimPos, { x: kohdePos.x, y: kohdePos.y, z: 0 }, proj2D)
      : { h: 1.45, sivuttain: 0 };
    const focusZ = Math.max(0.2, Math.min(3.2, Number.isFinite(body.h) ? body.h : 1.45));
    const focus = kuvaan(k, kohdePos.x, kohdePos.y, focusZ);
    const zoomT = Math.min(1, info.p / KILL_CAM_AMPUMIS_OSUUS);
    // Koko kohde hattuineen pysyy tähtäinrenkaan sisällä: ampujan tähtäyspiste on renkaan keskellä.
    const uhri = hahmot.find((q) => q.id === kohdeId);
    if (uhri && !hahmonRajat(uhri, false)) hahmonRajat(uhri, false, mallinKuva(uhri.m, uhri.vis, k.kierto, 'std'));
    const ur = (uhri && hahmonRajat(uhri, false)) || RAJAT_OLETUS;
    const jalat = kuvaan(k, kohdePos.x, kohdePos.y, 0);
    const paanYla = focus.y - (jalat.y - ur.yla * jalat.koko);
    const jalanAla = jalat.y + ur.ala * jalat.koko - focus.y;
    const zoom = Math.min(tappokuvanZoom(focus.koko, zoomT), KILL_CAM_VARA / Math.max(1, paanYla), KILL_CAM_VARA / Math.max(1, jalanAla));

    let rekY = 0;
    if (info.osunut && info.ikaJalkeenMs < REKYYLI_KOURA_MS) {
      const rp = info.ikaJalkeenMs / REKYYLI_KOURA_MS;
      rekY = -Math.sin(rp * Math.PI) * 18;
    }

    const { s, vasen, yla, vw, vh } = laskeRajaus(k, focus.x, focus.y + rekY / zoom, zoom);
    cx.imageSmoothingEnabled = true;
    cx.drawImage(k.taustaValmis, vasen, yla, vw, vh, 0, 0, W, H);

    const sx = (focus.x - vasen) * s;
    const sy = (focus.y - yla) * s + rekY;
    if (info.osunut) {
      piirraVeriLammikko(sx, sy, Math.max(0.7, focus.koko * s * 0.7), info.ikaJalkeenMs);
    }

    const ennen = interpoloiPolku(polku, toistoT - 150);
    const kohdeLiikkuu = Boolean(ennen) && Math.hypot(kohdePos.x - ennen.x, kohdePos.y - ennen.y) > 0.05;
    const piirrettavat = [];
    for (const q of hahmot) {
      const onKohde = kohdeId && q.id === kohdeId;
      const r = kuvaan(k, onKohde ? kohdePos.x : q.x, onKohde ? kohdePos.y : q.y, onKohde ? 0 : q.z);
      if (r.w <= 0) continue;
      const h = mallinKuva(q.m, q.vis, k.kierto, onKohde ? (info.osunut || (kohdeLiikkuu ? 'mv' : 'std')) : q.vis._posture === 'lay');
      if (!h) continue;
      const pala = leikkaaEdesta(q.m, k, h.c, r, h, vasen, yla, s, jalkaZ(q), onKohde);
      if (pala) piirrettavat.push({ pala, etaisyys: r.etaisyys });
    }
    piirrettavat.sort((a, b) => b.etaisyys - a.etaisyys);
    cx.imageSmoothingEnabled = false;
    for (const p of piirrettavat) cx.drawImage(p.pala.c, p.pala.ax, p.pala.ay, p.pala.aw, p.pala.ah);
    cx.imageSmoothingEnabled = true;

    if (info.osunut) {
      piirraVeriRoiske(sx, sy, Math.max(0.7, focus.koko * s * 0.7), info.ikaJalkeenMs);
    }

    piirraTahtainRistikko(W / 2, H / 2, Math.min(W, H) * 0.43, info.osunut && info.ikaJalkeenMs < 420);
    piirraTekstiLaatta('KILL CAM', 12, 24, 24, '#ff4040', 'left');
    piirraTekstiLaatta(`${lyhytNimi(laukaus.ampujaNimi, 'Guard')} -> ${lyhytNimi(laukaus.kohdeNimi, 'Player')}`, W / 2, H - 24, 22, '#ffffff', 'center');
    return true;
  };

  const naytaKerros = (v) => {
    if (v !== nakyy) {
      nakyy = v;
      kerros.style.display = v ? '' : 'none';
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

  const paivita = () => {
    if (!paalla) return;
    try {
      if (document.hidden || Number(e.activeRoomId) !== HUONE) {
        tila.ohitettuPiilo++;
        asetaSlot(pieniSlot, null);
        asetaSlot(isoSlot, null);
        tila.ruudut.pieni = false;
        tila.ruudut.iso = false;
        return naytaKerros(false);
      }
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
      const pieniRes = pieniTv && typeof pieniTv.getLocation === 'function'
        ? laskeRuutuMuunnos(pieniTv.getLocation(), tvRuutu, rc, geo, r)
        : { nakyy: false };
      const isoDirOk = isoTv && (typeof isoTv.getDirection !== 'function' || isoTv.getDirection().x % 360 === 0);
      const isoRes = isoTv && isoDirOk && typeof isoTv.getLocation === 'function'
        ? laskeRuutuMuunnos(isoTv.getLocation(), ISO_RUUTU, rc, geo, r)
        : { nakyy: false };

      asetaSlot(pieniSlot, pieniRes);
      asetaSlot(isoSlot, isoRes);
      tila.ruudut.pieni = Boolean(pieniRes.nakyy);
      tila.ruudut.iso = Boolean(isoRes.nakyy);

      // Neither screen visible -> do NOT draw or load anything
      if (!pieniRes.nakyy && !isoRes.nakyy) {
        tila.ohitettuPiilo++;
        return naytaKerros(false);
      }

      const a = r.left + ',' + r.top + ',' + r.width + ',' + r.height;
      if (a !== ala) {
        ala = a;
        Object.assign(kerros.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
      }

      const hahmot = lueHuoneHahmot();
      const nyt = Date.now();
      const kc = jono.hae(nyt);
      tila.jonossa = jono.koko();
      const piirretty = kc
        ? piirraKillCam(kc, nyt - kc.alku, hahmot)
        : piirraLive(hahmot, nyt);

      // Copy single master canvas to every visible screen slot
      if (pieniSlot.nakyy && (piirretty || !pieniSlot.synced)) {
        pieniSlot.ctx.drawImage(kuva, 0, 0);
        pieniSlot.synced = true;
      }
      if (isoSlot.nakyy && (piirretty || !isoSlot.synced)) {
        isoSlot.ctx.drawImage(kuva, 0, 0);
        isoSlot.synced = true;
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
    if (!haePieniTvObjekti() && !haeIsoTvObjekti()) return false;
    const ok = jono.lisaa(m, Date.now());
    if (ok) {
      const k = valitseKillCamKamera(m.ax, m.ay);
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
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    jono.tyhjenna();
    liveOhjaaja.nollaa();
    for (const id of [...mallit.keys()]) poistaMalli(id);
    for (const k of KAMERAT) {
      for (const im of [k.tausta, k.etaisyydet]) {
        if (im) { im.onload = null; im.onerror = null; im.src = ''; }
      }
      k.tausta = null;
      k.etaisyydet = null;
      k.taustaValmis = null;
      k.vari = null;
      k.savy = null;
    }
    veriLammikko = null;
    veriRoiske = null;
    hiekkaKuva = null;
    hiekkaKuvio = null;
    kuva.width = 0;
    kuva.height = 0;
    pieniSlot.c.width = 0;
    pieniSlot.c.height = 0;
    isoSlot.c.width = 0;
    isoSlot.c.height = 0;
    kerros.remove();
    if (window.tv1369 === api) delete window.tv1369;
  };

  const silmukka = () => {
    if (!paalla) return;
    paivita();
    raf = requestAnimationFrame(silmukka);
  };

  const api = window.tv1369 = Object.assign({
    versio: 'huone-1369-tv-3',
    pura: pois,
    // Vanha 1369-peli.js kutsuu tv1369.pois():ta omassa purussaan, ja moottori purkaa sen vasta tämän käynnistyttyä.
    pois: () => {},
    tila,
    naytaLaukaus,
    asetaTv,
    paivita,
  }, exportsObj);

  raf = requestAnimationFrame(silmukka);
  return pois;
})(typeof window !== 'undefined' ? window : globalThis);
