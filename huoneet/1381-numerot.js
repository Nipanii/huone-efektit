return (() => {
  'use strict';

  // Pelaajanumerot verkkarissa — tyyli C (numero14.py / numero-luonnos14-C.png, kp 1.1.2027 08:46).
  // Kaksinkertainen tarkkuus (s = 2), kova raja (q > 115), kallistus suunnan mukaan,
  // väri #eef3ec. Vain pelin verkkareissa oleville hahmoille; ei vartijoille eikä omissa vaatteissa oleville.

  const VARI = [238, 243, 236];
  const KORK = 6.2;
  const LEV = 12.0;
  const S = 2; // tyyli C: kaksinkertainen tarkkuus
  const FONT = 'bold 400px Arial, "Liberation Sans", sans-serif';
  const KYNNYS = 115;

  // Hahmokuvat ovat aina samankokoisia, ja vartalo on niissä joka suunnassa samassa kohdassa: myös kävellessä, istuessa
  // ja vilkuttaessa (mitattu pelin omasta piirrosta 1.1.2027). Siksi paikat ovat vakioita eivätkä riipu siitä,
  // mitä hahmon edessä on.
  const PYSTY = { w: 90, h: 130 };
  const MAKUU = { w: 128, h: 80 };
  // Hyväksytyt numeropaikat (numero13.py P) pelin kuvan pikseleinä: keskikohta cx, cy, leveyskerroin lk, kallistus k.
  const SUUNTA_PARAMS = {
    3: { cx: 50.6, cy: 82.6, lk: 0.84, k: 0.0, puoli: 'etu' },
    2: { cx: 51.3, cy: 82.6, lk: 0.84, k: -0.5, puoli: 'etu' },
    4: { cx: 45.6, cy: 84.0, lk: 0.84, k: 0.5, puoli: 'etu' },
    6: { cx: 52.0, cy: 80.2, lk: 0.88, k: -0.5, puoli: 'taka' },
    7: { cx: 46.5, cy: 80.4, lk: 1.0, k: 0.0, puoli: 'taka' },
    0: { cx: 41.0, cy: 80.2, lk: 0.88, k: 0.5, puoli: 'taka' }, // peilikuva suunnasta 6
  };
  // Vartalon keskilinja ja hartioiden ylin rivi suunnittain
  const VARTALO = {
    0: { cx: 44.8, yla: 69 }, 1: { cx: 44.0, yla: 70 }, 2: { cx: 44.6, yla: 69 }, 3: { cx: 46.0, yla: 67 },
    4: { cx: 47.4, yla: 69 }, 5: { cx: 48.0, yla: 70 }, 6: { cx: 47.2, yla: 69 }, 7: { cx: 46.0, yla: 70 },
  };
  const VIHR = [10, 95, 52];
  const KUVIA_ENINTAAN = 250;

  // Pelin verkkariasujen tunnistus (kupla-squid.js BOTTI_ULKONAOOT + verkkarit-lippu)
  const VERKKARI_OSAT = /cc-351[23]-1430-1408/;
  const VERKKARI_HOUSUT = /lg-3521-1430-1408/;

  const onkoVerkkari = (pelaaja) => {
    if (!pelaaja) return false;
    if (pelaaja.vartija === true) return false;
    if (pelaaja.verkkarit === true) return true;
    const fig = String(pelaaja.figure || (pelaaja.vis && pelaaja.vis._figure) || '');
    if (!fig) return false;
    return VERKKARI_OSAT.test(fig) && VERKKARI_HOUSUT.test(fig);
  };

  // Takin väri on aina sama sävy eri kirkkauksilla: muut vihreät (hiukset, esineet) eivät kelpaa
  const onkoVihrea = (r, g, b, a) => a > 180 && g > 30 && g <= 102 && Math.abs(r - g * 0.101) < 1.6 && Math.abs(b - g * 0.549) < 1.6;
  const onkoHarmaa = (r, g, b, a) => {
    if (a <= 180) return false;
    const mn = Math.min(r, g, b);
    const mx = Math.max(r, g, b);
    return (mx - mn) <= 1 && mn > 110; // takin raidat ovat täysin harmaita, harmaat hiukset eivät
  };
  const onkoTumma = (r, g, b, a) => a > 180 && (r + g + b) < 110;
  const onkoIhoTaiKasivarsi = (r, g, b, a) => {
    if (a < 180) return false;
    // Lämmin ihonsävy (r > g > b) tai vaalea iho -> käsi/esine on numeron edessä
    return r > 150 && r > g + 12 && g > b + 8;
  };

  // Tyyli C:n värit (numero12.py)
  const RAITA_VARI = [236, 240, 234];
  const KAULUS_VAALEA = [16, 118, 72];
  const PAITA_VAALEA = [240, 242, 240];
  const PAITA_TUMMA = [205, 210, 206];

  // Muuntaa verkkariasun hyväksytyn tyylin C mukaiseksi (numero12.py puku()):
  // 1. Vihreä kaulus, valkoinen t-paita kauluksen V-aukossa (suunnat 2, 3, 4).
  // 2. Vaakasuora valkoinen rinta-/selkäraita korvataan vihreällä.
  // 3. Valkoinen raita hihaa pitkin olalta ranteeseen ja housujen sivussa.
  // Kaikki koordinaatit lasketaan suhteessa vartalon rajaan (vartalo.cx, vartalo.yla).
  const muunnaPuku = (srcData, w, h, suunta, vartalo, asento) => {
    const out = new Uint8ClampedArray(srcData);
    const vihr = vartalo.vihr;
    const yla = vartalo.yla;
    const cx = vartalo.cx;
    const d = ((Number(suunta) || 0) % 8 + 8) % 8;

    const setPx = (x, y, rgb) => {
      if (x < 0 || x >= w || y < 0 || y >= h) return;
      const i = (y * w + x) * 4;
      out[i] = rgb[0];
      out[i + 1] = rgb[1];
      out[i + 2] = rgb[2];
      out[i + 3] = 255;
    };
    const isGreen = (x, y) => {
      if (x < 0 || x >= w || y < 0 || y >= h) return false;
      const i = (y * w + x) * 4;
      return onkoVihrea(out[i], out[i + 1], out[i + 2], out[i + 3]);
    };
    const isOrigGrey = (x, y) => {
      if (x < 0 || x >= w || y < 0 || y >= h) return false;
      const i = (y * w + x) * 4;
      return onkoHarmaa(srcData[i], srcData[i + 1], srcData[i + 2], srcData[i + 3]);
    };

    // Hartioiden yläpuolelta alkava harmaa alue on hiuksia tai hattu, ei raitaa
    const hiukset = new Uint8Array(w * h);
    {
      const jono = [];
      for (let y = 0; y < Math.max(0, yla - 8); y++) for (let x = 0; x < w; x++) if (isOrigGrey(x, y)) { hiukset[y * w + x] = 1; jono.push(x, y); }
      while (jono.length) {
        const py = jono.pop(), px = jono.pop();
        for (const [nx, ny] of [[px + 1, py], [px - 1, py], [px, py + 1], [px, py - 1]]) {
          if (ny > yla + 25 || !isOrigGrey(nx, ny) || hiukset[ny * w + nx]) continue;
          hiukset[ny * w + nx] = 1;
          jono.push(nx, ny);
        }
      }
    }

    // 1. Kaulus & t-paita (connected components alueessa yla-6 .. yla+10)
    const cY0 = Math.max(0, yla - 6);
    const cY1 = Math.min(h - 1, yla + 10);
    const cX0 = Math.max(0, Math.floor(cx - 18));
    const cX1 = Math.min(w - 1, Math.ceil(cx + 18));
    const nahty = new Uint8Array(w * h);
    const osat = [];
    for (let y = cY0; y <= cY1; y++) {
      for (let x = cX0; x <= cX1; x++) {
        const idx = y * w + x;
        if (nahty[idx] || hiukset[idx] || !isOrigGrey(x, y)) continue;
        const jono = [x, y];
        nahty[idx] = 1;
        const osa = [];
        let maxY = y;
        let sumX = 0;
        while (jono.length) {
          const py = jono.pop();
          const px = jono.pop();
          osa.push(px, py);
          if (py > maxY) maxY = py;
          sumX += px;
          const nb = [[px + 1, py], [px - 1, py], [px, py + 1], [px, py - 1]];
          for (let k = 0; k < 4; k++) {
            const nx = nb[k][0], ny = nb[k][1];
            if (nx < cX0 || nx > cX1 || ny < cY0 || ny > Math.min(h - 1, yla + 11)) continue;
            const nidx = ny * w + nx;
            if (!nahty[nidx] && isOrigGrey(nx, ny)) {
              nahty[nidx] = 1;
              jono.push(nx, ny);
            }
          }
        }
        const n = osa.length / 2;
        osat.push({ osa, maxDy: maxY - yla, meanX: sumX / n, n });
      }
    }

    // Valitse t-paita: vain edestäpäin (2, 3, 4), lähellä kaulan keskilinjaa (ei naisen rintaraidan reuna)
    let paita = null;
    if (d === 2 || d === 3 || d === 4) {
      let paras = -1;
      for (let i = 0; i < osat.length; i++) {
        const o = osat[i];
        if (o.maxDy <= 9 && Math.abs(o.meanX - cx) <= 8) {
          const pist = o.maxDy * 100 + o.n;
          if (pist > paras) { paras = pist; paita = o; }
        }
      }
    }
    const paitaSet = new Set();
    if (paita) {
      for (let k = 0; k < paita.osa.length; k += 2) {
        paitaSet.add(paita.osa[k + 1] * w + paita.osa[k]);
      }
    }
    for (let i = 0; i < osat.length; i++) {
      const o = osat[i];
      const onPaita = o === paita;
      for (let k = 0; k < o.osa.length; k += 2) {
        const px = o.osa[k], py = o.osa[k + 1];
        const si = (py * w + px) * 4;
        const vaalea = Math.min(srcData[si], srcData[si + 1], srcData[si + 2]) > 190;
        if (onPaita) setPx(px, py, vaalea ? PAITA_VAALEA : PAITA_TUMMA);
        else setPx(px, py, vaalea ? KAULUS_VAALEA : vihr);
      }
    }

    // 2. Vaakasuora valkoinen rinta-/selkäraita pois (säilytä t-paita)
    const sY0 = Math.max(0, yla + 8);
    const sY1 = Math.min(h - 1, yla + 25);
    const sX0 = Math.max(0, Math.floor(cx - 22));
    const sX1 = Math.min(w - 1, Math.ceil(cx + 22));
    for (let y = sY0; y <= sY1; y++) {
      for (let x = sX0; x <= sX1; x++) {
        if (paitaSet.has(y * w + x) || hiukset[y * w + x]) continue;
        if (isOrigGrey(x, y)) setPx(x, y, vihr);
      }
    }

    // 3. Valkoiset raidat hihoihin ja housujen sivuille. Vinottain istuvan jalat ovat koukussa: niissä on pelin oma raita.
    const housutLoppu = asento === 'sit' && d % 2 === 0 ? 0 : 50;
    const rowGreens = (y) => {
      const xs = [];
      for (let x = 0; x < w; x++) if (isGreen(x, y)) xs.push(x);
      return xs;
    };

    if (d === 3 || d === 7) {
      for (let dy = 0; dy <= 21; dy++) {
        const y = yla + dy;
        const vih = rowGreens(y);
        if (vih.length >= 4) {
          const l = vih[0], r = vih[vih.length - 1];
          if (isGreen(l + 1, y)) setPx(l + 1, y, RAITA_VARI);
          if (isGreen(l + 2, y)) setPx(l + 2, y, RAITA_VARI);
          if (isGreen(r - 1, y)) setPx(r - 1, y, RAITA_VARI);
          if (isGreen(r - 2, y)) setPx(r - 2, y, RAITA_VARI);
        }
      }
      for (let dy = 28; dy <= housutLoppu; dy++) {
        const y = yla + dy;
        if (y >= h) break;
        const vih = rowGreens(y);
        if (vih.length > 6) {
          const l = vih[0], r = vih[vih.length - 1];
          if (isGreen(l + 1, y)) setPx(l + 1, y, RAITA_VARI);
          if (isGreen(r - 1, y)) setPx(r - 1, y, RAITA_VARI);
        }
      }
    } else if (d === 2 || d === 6) {
      for (let dy = 1; dy <= 21; dy++) {
        const y = yla + dy;
        const vih = rowGreens(y);
        if (vih.length >= 4) {
          const l = vih[0];
          const off = dy <= 3 ? 1 : 2;
          if (isGreen(l + off, y)) setPx(l + off, y, RAITA_VARI);
          if (isGreen(l + off + 1, y)) setPx(l + off + 1, y, RAITA_VARI);
        }
      }
      for (let dy = 28; dy <= housutLoppu; dy++) {
        const y = yla + dy;
        if (y >= h) break;
        const vih = rowGreens(y);
        if (vih.length > 6 && isGreen(vih[0] + 1, y)) setPx(vih[0] + 1, y, RAITA_VARI);
      }
    } else if (d === 4 || d === 0) {
      for (let dy = 1; dy <= 21; dy++) {
        const y = yla + dy;
        const vih = rowGreens(y);
        if (vih.length >= 4) {
          const r = vih[vih.length - 1];
          const off = dy <= 3 ? 1 : 2;
          if (isGreen(r - off, y)) setPx(r - off, y, RAITA_VARI);
          if (isGreen(r - off - 1, y)) setPx(r - off - 1, y, RAITA_VARI);
        }
      }
      for (let dy = 28; dy <= housutLoppu; dy++) {
        const y = yla + dy;
        if (y >= h) break;
        const vih = rowGreens(y);
        if (vih.length > 6 && isGreen(vih[vih.length - 1] - 1, y)) setPx(vih[vih.length - 1] - 1, y, RAITA_VARI);
      }
    } else if (d === 1 || d === 5) {
      const hihaX = d === 1 ? Math.round(cx + 2) : Math.round(cx - 3);
      for (let dy = 1; dy <= 20; dy++) {
        const y = yla + dy;
        if (isGreen(hihaX, y)) setPx(hihaX, y, RAITA_VARI);
        if (isGreen(hihaX + 1, y)) setPx(hihaX + 1, y, RAITA_VARI);
      }
      const housuX = d === 1 ? Math.round(cx + 1) : Math.round(cx - 1);
      for (let dy = 28; dy <= housutLoppu; dy++) {
        const y = yla + dy;
        if (y >= h) break;
        if (isGreen(housuX, y)) setPx(housuX, y, RAITA_VARI);
      }
    }

    return out;
  };

  // Muotoilee numeron kolminumeroiseksi (001..456)
  const muotoileNumero = (n) => {
    const num = Number(n);
    if (!Number.isFinite(num) || num < 1) return '';
    return String(Math.round(num)).padStart(3, '0');
  };

  // Luo kanvaksen (toimii selaimessa ja node-canvas/mock-ympäristössä)
  const oletusTeeKangas = (w, h) => {
    if (typeof document !== 'undefined' && document.createElement) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      c.getContext('2d', { willReadFrequently: true }); // kuvia luetaan jatkuvasti: ilman tätä jokainen luku odottaa näytönohjainta
      return c;
    }
    return null;
  };

  // Yksi merkki tiukasti rajattuna. Iso kangas luetaan vain kerran per merkki.
  const merkit = new Map();
  const teeMerkki = (ch, teeKangas) => {
    if (merkit.has(ch)) return merkit.get(ch);
    const tmp = teeKangas(600, 600);
    const tctx = tmp && tmp.getContext('2d', { willReadFrequently: true });
    if (!tctx) return null;
    tctx.font = FONT;
    tctx.textBaseline = 'alphabetic';
    tctx.fillStyle = '#ffffff';
    tctx.fillText(ch, 50, 480);
    const W = tmp.width, H = tmp.height, d = tctx.getImageData(0, 0, W, H).data;
    let minX = W, minY = H, maxX = -1, maxY = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (d[(y * W + x) * 4 + 3] <= 10) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    if (maxX < minX) return null;
    const gw = maxX - minX + 1, gh = maxY - minY + 1, g = teeKangas(gw, gh);
    g.getContext('2d').drawImage(tmp, minX, minY, gw, gh, 0, 0, gw, gh);
    const m = { c: g, w: gw, h: gh };
    merkit.set(ch, m);
    return m;
  };

  // Piirtää numeron tiukasti rajattuun alfa-lappuun (numero13.py lappu())
  const teeLappu = (teksti, teeKangas) => {
    const osat = [];
    for (const ch of teksti) {
      const m = teeMerkki(ch, teeKangas);
      if (m) osat.push(m);
    }
    if (!osat.length) return null;
    const maxW = Math.max(...osat.map((o) => o.w));
    const maxH = Math.max(...osat.map((o) => o.h));
    const vali = Math.floor(maxW * 0.16);
    const lw = osat.length * maxW + (osat.length - 1) * vali;
    const L = teeKangas(lw, maxH);
    const lctx = L.getContext('2d');
    for (let i = 0; i < osat.length; i++) {
      const o = osat[i];
      lctx.drawImage(o.c, i * (maxW + vali) + Math.floor((maxW - o.w) / 2), Math.floor((maxH - o.h) / 2));
    }
    return L;
  };

  // Makaava hahmo: rinnan vaakaraita ja vyötärön harmaa pois, raita lähempään hihaan. Suunta 0 on peilikuva muista.
  const muunnaMakuu = (srcData, w, h, peili) => {
    const out = new Uint8ClampedArray(srcData);
    const kohta = (x, y) => (y * w + (peili ? w - 1 - x : x)) * 4;
    const maalaa = (i, rgb) => { out[i] = rgb[0]; out[i + 1] = rgb[1]; out[i + 2] = rgb[2]; out[i + 3] = 255; };
    for (let y = 42; y <= 60; y++) {
      for (let x = 70; x <= 98; x++) {
        if (y <= 45 && x <= 77) continue; // t-paita kauluksessa
        const i = kohta(x, y), v = srcData[i];
        if (srcData[i + 3] < 180 || v < 55 || Math.max(v, srcData[i + 1], srcData[i + 2]) - Math.min(v, srcData[i + 1], srcData[i + 2]) > 1) continue;
        maalaa(i, v > 110 ? VIHR : [7, 71, 39]);
      }
    }
    for (let x = 61; x <= 75; x++) {
      const y = Math.round(50 + (x - 61) * 0.55);
      for (const yy of [y, y + 1]) {
        const i = kohta(x, yy);
        if (onkoVihrea(out[i], out[i + 1], out[i + 2], out[i + 3])) maalaa(i, RAITA_VARI);
      }
    }
    return out;
  };

  // Makaavan rinnassa numero kulkee vartalon poikki ja sen yläreuna on päätä kohti. a, b = lukusuunta; c, d = alaspäin.
  const MAKUU_PARAMS = {
    makuu: { cx: 84.0, cy: 48.6, oikea: [10, -5], alas: [5.4, 2.7], puoli: 'etu' },
    makuuPeili: { cx: 44.0, cy: 48.6, oikea: [10, 5], alas: [-5.4, 2.7], puoli: 'etu' },
  };
  const maskit = new Map(); // numero|suunta -> valmis maski
  const haeMaski = (teksti, d, teeKangas) => {
    const avain = teksti + '|' + d;
    if (maskit.has(avain)) return maskit.get(avain);
    const p = MAKUU_PARAMS[d] || SUUNTA_PARAMS[d];
    const lappu = teeLappu(teksti, teeKangas);
    if (!lappu) return null;
    // Numero piirretään ensin tarkasti (T kertaa), kallistetaan ja vasta sitten muutetaan pikseleiksi (numero14.py).
    const T = 8;
    const ux = p.oikea ? p.oikea[0] : LEV * p.lk, uy = p.oikea ? p.oikea[1] : LEV * p.lk * p.k;
    const vx = p.alas ? p.alas[0] : 0, vy = p.alas ? p.alas[1] : KORK;
    const maskW = 2 * Math.ceil((Math.abs(ux) + Math.abs(vx)) * S / 2 + 2);
    const maskH = 2 * Math.ceil((Math.abs(uy) + Math.abs(vy)) * S / 2 + 2);
    const kx = p.cx * S, ky = p.cy * S; // numeron keskikohta valmiissa kuvassa
    const x0 = Math.floor(kx) - maskW / 2, y0 = Math.floor(ky) - maskH / 2;
    const testKangas = teeKangas(maskW * T, maskH * T);
    const tctx = testKangas.getContext('2d', { willReadFrequently: true });
    const m = S * T;
    tctx.setTransform(ux * m / lappu.width, uy * m / lappu.width, vx * m / lappu.height, vy * m / lappu.height,
      (kx - x0) * T - (ux + vx) * m / 2, (ky - y0) * T - (uy + vy) * m / 2);
    tctx.imageSmoothingEnabled = true;
    tctx.imageSmoothingQuality = 'high';
    tctx.drawImage(lappu, 0, 0);
    const tarkka = tctx.getImageData(0, 0, maskW * T, maskH * T).data;
    // Enintään puolen pisteen siirto niin, että reunat osuvat pikselirajoihin
    let parasVirhe = Infinity, parasImg = null;
    // Kertymäsummat: ruudun T x T summa neljällä luvulla. Suora summa vei noin 4 ms jokaiselta numerolta ja suunnalta.
    const TW = maskW * T, TH = maskH * T, kert = new Uint32Array((TW + 1) * (TH + 1));
    for (let y = 0; y < TH; y++) {
      let rivi = 0;
      for (let x = 0; x < TW; x++) {
        rivi += tarkka[(y * TW + x) * 4 + 3];
        kert[(y + 1) * (TW + 1) + x + 1] = kert[y * (TW + 1) + x + 1] + rivi;
      }
    }
    const rajaa = (v, yla) => (v < 0 ? 0 : v > yla ? yla : v);
    for (let ox = -4; ox < 4; ox += 2) {
      for (let oy = -4; oy < 4; oy += 2) {
        const img = new Uint8Array(maskW * maskH);
        let virhe = 0;
        for (let y = 0; y < maskH; y++) for (let x = 0; x < maskW; x++) {
          const ya = rajaa(y * T - oy, TH) * (TW + 1), yb = rajaa(y * T + T - oy, TH) * (TW + 1);
          const xa = rajaa(x * T - ox, TW), xb = rajaa(x * T + T - ox, TW);
          const q = (kert[yb + xb] - kert[yb + xa] - kert[ya + xb] + kert[ya + xa]) / (T * T);
          img[y * maskW + x] = q;
          if (q > 8) virhe += Math.min(q, 255 - q);
        }
        if (virhe < parasVirhe) { parasVirhe = virhe; parasImg = img; }
      }
    }
    const maski = { maskW, maskH, parasImg, x0, y0 };
    maskit.set(avain, maski);
    return maski;
  };

  // Laskee yhden vielä puuttuvan numeron muodon valmiiksi. Palauttaa false, kun kaikki on tehty.
  const lammita = (numerot, teeKangas = oletusTeeKangas) => {
    for (const n of numerot) {
      const teksti = muotoileNumero(n);
      if (!teksti) continue;
      for (const d of [...Object.keys(SUUNTA_PARAMS), ...Object.keys(MAKUU_PARAMS)]) {
        if (maskit.has(teksti + '|' + d)) continue;
        return Boolean(haeMaski(teksti, d, teeKangas));
      }
    }
    return false;
  };

  // Piirtää tyylin C puvun + numeron annettuun hahmokuvaan (palauttaa uuden 2x-kankaan)
  const piirraKuvaTyyliC = (srcCanvas, numero, suunta, opts = {}) => {
    const teeKangas = opts.teeKangas || oletusTeeKangas;
    const d = ((Number(suunta) || 0) % 8 + 8) % 8;
    const makaa = opts.asento === 'lay';
    const teksti = muotoileNumero(numero);
    if (!srcCanvas) return null;

    const w = srcCanvas.width;
    const h = srcCanvas.height;
    const koko = makaa ? MAKUU : PYSTY;
    if (w !== koko.w || h !== koko.h) return null; // muun kokoisessa kuvassa vartalo olisi eri kohdassa

    const sctx = srcCanvas.getContext('2d');
    if (!sctx) return null;
    const srcImg = sctx.getImageData(0, 0, w, h);
    const srcData = srcImg.data;
    // Makaavan jalat ovat kuvassa oikealla, peilikuvassa vasemmalla
    const peili = makaa && srcData[(62 * w + 17) * 4 + 3] > srcData[(62 * w + 110) * 4 + 3];
    const paikka = makaa ? (peili ? 'makuuPeili' : 'makuu') : d;
    const p = MAKUU_PARAMS[paikka] || SUUNTA_PARAMS[paikka];

    const vartalo = { ...VARTALO[d], vihr: VIHR };

    // Muunna takki hyväksytyn tyylin C mukaiseksi ennen skaalausta ja numeron piirtoa
    const workData = opts.muunnaPuku === false ? srcData : makaa ? muunnaMakuu(srcData, w, h, peili) : muunnaPuku(srcData, w, h, d, vartalo, opts.asento);
    const pukuKangas = teeKangas(w, h);
    if (!pukuKangas) return null;
    const pctx = pukuKangas.getContext('2d', { willReadFrequently: true });
    const pukuImg = pctx.createImageData(w, h);
    pukuImg.data.set(workData);
    pctx.putImageData(pukuImg, 0, 0);

    // Tee 2x pohjakuva terävillä pikseleillä (nearest neighbor)
    const ow = w * S;
    const oh = h * S;
    const out = teeKangas(ow, oh);
    if (!out) return null;
    const octx = out.getContext('2d', { willReadFrequently: true });
    octx.imageSmoothingEnabled = false;
    octx.drawImage(pukuKangas, 0, 0, w, h, 0, 0, ow, oh);

    // Sivusuunnat (1, 5): vain puvun muunnos, ei numeroa
    if (!p || !teksti) return out;

    const maski = haeMaski(teksti, paikka, teeKangas);
    if (!maski) return out;
    const { maskW, maskH, parasImg, x0, y0 } = maski;


    // Laske numeron todellinen rajalaatikko vetoketjun poistoa varten
    let bbMinX = ow, bbMaxX = -1, bbMinY = oh, bbMaxY = -1;
    for (let my = 0; my < maskH; my++) {
      const oy = y0 + my;
      if (oy < 0 || oy >= oh) continue;
      for (let mx = 0; mx < maskW; mx++) {
        const ox = x0 + mx;
        if (ox < 0 || ox >= ow) continue;
        if (parasImg[my * maskW + mx] > 110) {
          if (ox < bbMinX) bbMinX = ox;
          if (ox > bbMaxX) bbMaxX = ox;
          if (oy < bbMinY) bbMinY = oy;
          if (oy > bbMaxY) bbMaxY = oy;
        }
      }
    }

    if (bbMaxX >= bbMinX) {
      const bbW = bbMaxX - bbMinX + 1; // vain numeron alue luetaan ja kirjoitetaan
      const outImg = octx.getImageData(bbMinX, bbMinY, bbW, bbMaxY - bbMinY + 1);
      const op = outImg.data;
      for (let oy = bbMinY; oy <= bbMaxY; oy++) {
        for (let ox = bbMinX; ox <= bbMaxX; ox++) {
          const sx = Math.min(w - 1, Math.floor(ox / S));
          const sy = Math.min(h - 1, Math.floor(oy / S));
          const si = (sy * w + sx) * 4;
          const sr = workData[si], sg = workData[si + 1], sb = workData[si + 2], sa = workData[si + 3];
          if (sa < 180) continue;
          // Jos käsi tai esine peittää rinnan/selän, numero jää sen alle.
          if (onkoIhoTaiKasivarsi(sr, sg, sb, sa)) continue;

          const oi = ((oy - bbMinY) * bbW + ox - bbMinX) * 4;
          const onVetoketjuAlue = p.puoli === 'etu'; // koko numeron alue: vetoketju on joka suunnassa eri numeron kohdalla
          // Rintapuolella vetoketjun tummat pikselit numeron alta korvataan verkkarin vihreällä
          if (p.puoli === 'etu' && onVetoketjuAlue && onkoTumma(op[oi], op[oi + 1], op[oi + 2], op[oi + 3])) {
            op[oi] = vartalo.vihr[0];
            op[oi + 1] = vartalo.vihr[1];
            op[oi + 2] = vartalo.vihr[2];
            op[oi + 3] = 255;
          }

          const mx = ox - x0;
          const my = oy - y0;
          if (mx >= 0 && mx < maskW && my >= 0 && my < maskH) {
            const q = parasImg[my * maskW + mx];
            if (q > KYNNYS) {
              // Maalaa numero vain verkkarin päälle (ei taustan/hiusten/reunan yli)
              if (onkoVihrea(sr, sg, sb, sa) || (p.puoli === 'etu' && onVetoketjuAlue && onkoTumma(sr, sg, sb, sa))) {
                op[oi] = VARI[0];
                op[oi + 1] = VARI[1];
                op[oi + 2] = VARI[2];
                op[oi + 3] = 255;
              }
            }
          }
        }
      }
      octx.putImageData(outImg, bbMinX, bbMinY);
    }

    return out;
  };

  // Välimuisti: avain = (numero, suunta, asento, kuva/vaihe, sukupuoli)
  const luoNumerot = (opts = {}) => {
    const teeKangas = opts.teeKangas || oletusTeeKangas;
    const valimuisti = new Map();
    let luodut = 0;
    let osumat = 0;
    let yhteensaMs = 0;
    let viimeMs = 0;
    let muistiTavua = 0;

    const tilastot = () => ({
      luodut,
      osumat,
      koko: valimuisti.size,
      keskiMs: luodut ? Math.round((yhteensaMs / luodut) * 100) / 100 : 0,
      viimeMs: Math.round(viimeMs * 100) / 100,
      muistiTavua,
      muistiKt: Math.round((muistiTavua / 1024) * 10) / 10,
    });

    const tyhjenna = () => {
      valimuisti.clear();
      luodut = 0;
      osumat = 0;
      yhteensaMs = 0;
      viimeMs = 0;
      muistiTavua = 0;
    };

    // pääfunktio: palauttaa välimuistitetun 2x-kankaan (tai null, jos ei verkkaria)
    const kuva = (pelaaja, srcCanvas, meta = {}) => {
      if (!onkoVerkkari(pelaaja)) return null;
      const num = meta.numero !== undefined ? meta.numero : pelaaja.numero;
      const suunta = ((Number(meta.suunta !== undefined ? meta.suunta : (pelaaja.d || 0)) % 8) + 8) % 8;
      const asento = String(meta.asento || (pelaaja.vis && pelaaja.vis._posture) || 'std');
      const vaihe = Number(meta.vaihe || 0) || 0;
      const sukupuoli = String(meta.sukupuoli || pelaaja.sex || (pelaaja.vis && pelaaja.vis._gender) || 'M');
      const kuvaAvain = String(meta.kuvaAvain || vaihe);
      const naytaNum = SUUNTA_PARAMS[suunta] || asento === 'lay' ? num : 'puku';
      const avain = [naytaNum, suunta, asento, kuvaAvain, sukupuoli].join('|');

      if (valimuisti.has(avain)) {
        osumat++;
        const c = valimuisti.get(avain);
        valimuisti.delete(avain);
        valimuisti.set(avain, c);
        return c;
      }

      if (!srcCanvas) return null;
      const t0 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
      const tulos = piirraKuvaTyyliC(srcCanvas, num, suunta, { asento, teeKangas });
      const t1 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
      viimeMs = t1 - t0;
      yhteensaMs += viimeMs;
      luodut++;
      if (tulos) {
        valimuisti.set(avain, tulos);
        muistiTavua += tulos.width * tulos.height * 4;
        if (valimuisti.size > KUVIA_ENINTAAN) { // jokainen peli tuo uudet numerot: vanhimmat kuvat pois
          const [vanhin, c] = valimuisti.entries().next().value;
          valimuisti.delete(vanhin);
          muistiTavua -= c.width * c.height * 4;
        }
      }
      return tulos;
    };

    return {
      kuva,
      piirraKuva: piirraKuvaTyyliC,
      lammita,
      muunnaPuku,
      onkoVerkkari,
      muotoileNumero,
      SUUNTA_PARAMS,
      S,
      tilastot,
      tyhjenna,
      pois: tyhjenna,
    };
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { haeMaski, KYNNYS, luoNumerot, piirraKuvaTyyliC, muunnaPuku, onkoVerkkari, muotoileNumero, SUUNTA_PARAMS, S };
  }

  if (typeof window !== 'undefined') {
    const api = luoNumerot();
    window.squidNumerot = api;
    return () => {
      if (window.squidNumerot === api) delete window.squidNumerot;
      api.pois();
    };
  }
})();
