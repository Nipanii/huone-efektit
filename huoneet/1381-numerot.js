(() => {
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

  // Mitatut parametrit numero13.py:stä (pohjakuvan leveys 97 px, keskipiste suhteessa vartaloon)
  // suunta: { cx, cy, lk, k, puoli }
  // 0 on peilikuva suunnasta 6, 4 on peilikuva suunnasta 2 (numero14.py / numero12.py)
  const SUUNTA_PARAMS = {
    3: { lk: 0.84, k: 0.0, puoli: 'etu', dx: 5.0, dy: 13.5 },
    2: { lk: 0.84, k: -0.5, puoli: 'etu', dx: 2.0, dy: 13.5 },
    4: { lk: 0.84, k: 0.5, puoli: 'etu', dx: -1.5, dy: 13.5 },
    6: { lk: 0.88, k: -0.5, puoli: 'taka', dx: 2.0, dy: 8.8 },
    7: { lk: 1.0, k: 0.0, puoli: 'taka', dx: 0.0, dy: 9.0 },
    0: { lk: 0.88, k: 0.5, puoli: 'taka', dx: -2.0, dy: 8.8 },
  };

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

  const onkoVihrea = (r, g, b, a) => a > 180 && g > r + 20 && g > b + 6;
  const onkoHarmaa = (r, g, b, a) => {
    if (a <= 180) return false;
    const mn = Math.min(r, g, b);
    const mx = Math.max(r, g, b);
    return (mx - mn) < 28 && mn > 110;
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
  const muunnaPuku = (srcData, w, h, suunta, vartalo) => {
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
        if (nahty[idx] || !isOrigGrey(x, y)) continue;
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
        if (paitaSet.has(y * w + x)) continue;
        if (isOrigGrey(x, y)) setPx(x, y, vihr);
      }
    }

    // 3. Valkoiset raidat hihoihin ja housujen sivuille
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
      for (let dy = 28; dy <= 50; dy++) {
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
      for (let dy = 28; dy <= 50; dy++) {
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
      for (let dy = 28; dy <= 50; dy++) {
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
      for (let dy = 28; dy <= 50; dy++) {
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
      return c;
    }
    return null;
  };

  // Piirtää numeron tiukasti rajattuun alfa-lappuun (numero13.py lappu())
  const teeLappu = (teksti, teeKangas) => {
    const tmp = teeKangas(600, 600);
    if (!tmp) return null;
    const tctx = tmp.getContext('2d');
    if (!tctx) return null;
    tctx.font = FONT;
    tctx.textBaseline = 'alphabetic';
    tctx.fillStyle = '#ffffff';

    const osat = [];
    for (let i = 0; i < teksti.length; i++) {
      const ch = teksti[i];
      tctx.clearRect(0, 0, tmp.width, tmp.height);
      tctx.fillText(ch, 50, 480);
      const id = tctx.getImageData(0, 0, tmp.width, tmp.height);
      const d = id.data;
      let minX = tmp.width, minY = tmp.height, maxX = -1, maxY = -1;
      for (let y = 0; y < tmp.height; y++) {
        for (let x = 0; x < tmp.width; x++) {
          if (d[(y * tmp.width + x) * 4 + 3] > 10) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX < minX) continue;
      const gw = maxX - minX + 1;
      const gh = maxY - minY + 1;
      const g = teeKangas(gw, gh);
      const gctx = g.getContext('2d');
      gctx.drawImage(tmp, minX, minY, gw, gh, 0, 0, gw, gh);
      osat.push({ c: g, w: gw, h: gh });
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

  // Etsii takin vihreän vartaloalueen (seuraa kävelyn pomppua, istumista ja sukupuolta)
  const etsiVartalo = (srcData, w, h) => {
    const yMin = Math.floor(h * 0.42);
    const yMax = Math.floor(h * 0.78);
    let sumX = 0, count = 0;
    let minY = h, maxY = -1;
    let greenSumR = 0, greenSumG = 0, greenSumB = 0;
    const riviLkm = new Int32Array(h);

    for (let y = yMin; y < yMax; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (onkoVihrea(srcData[i], srcData[i + 1], srcData[i + 2], srcData[i + 3])) {
          riviLkm[y]++;
          sumX += x;
          count++;
          greenSumR += srcData[i];
          greenSumG += srcData[i + 1];
          greenSumB += srcData[i + 2];
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (count < 25) return null;
    // Takin hartiaraja: ensimmäinen rivi jossa vähintään 6 vihreää pikseliä
    let yla = minY;
    for (let y = yMin; y < yMax; y++) {
      if (riviLkm[y] >= 6) { yla = y; break; }
    }
    const cx = sumX / count;
    const vihr = [
      Math.round(greenSumR / count),
      Math.round(greenSumG / count),
      Math.round(greenSumB / count),
    ];
    return { cx, yla, ala: maxY, korkeus: maxY - yla + 1, vihr };
  };

  // Piirtää tyylin C puvun + numeron annettuun hahmokuvaan (palauttaa uuden 2x-kankaan)
  const piirraKuvaTyyliC = (srcCanvas, numero, suunta, opts = {}) => {
    const teeKangas = opts.teeKangas || oletusTeeKangas;
    const d = ((Number(suunta) || 0) % 8 + 8) % 8;
    const p = SUUNTA_PARAMS[d];
    const teksti = muotoileNumero(numero);
    if (!srcCanvas) return null;

    const w = srcCanvas.width;
    const h = srcCanvas.height;
    if (w < 16 || h < 16) return null;

    const sctx = srcCanvas.getContext('2d');
    if (!sctx) return null;
    const srcImg = sctx.getImageData(0, 0, w, h);
    const srcData = srcImg.data;

    const vartalo = etsiVartalo(srcData, w, h);
    if (!vartalo) return null;

    // Muunna takki hyväksytyn tyylin C mukaiseksi ennen skaalausta ja numeron piirtoa
    const workData = opts.muunnaPuku === false ? srcData : muunnaPuku(srcData, w, h, d, vartalo);
    const pukuKangas = teeKangas(w, h);
    if (!pukuKangas) return null;
    const pctx = pukuKangas.getContext('2d');
    const pukuImg = pctx.createImageData(w, h);
    pukuImg.data.set(workData);
    pctx.putImageData(pukuImg, 0, 0);

    // Tee 2x pohjakuva terävillä pikseleillä (nearest neighbor)
    const ow = w * S;
    const oh = h * S;
    const out = teeKangas(ow, oh);
    if (!out) return null;
    const octx = out.getContext('2d');
    octx.imageSmoothingEnabled = false;
    octx.drawImage(pukuKangas, 0, 0, w, h, 0, 0, ow, oh);

    // Sivusuunnat (1, 5) ja makuu: vain puvun muunnos, ei numeroa
    if (!p || !teksti || opts.asento === 'lay') return out;

    // Luo tiukasti rajattu numero-lappu ja skaalaa + kallista 2x-tarkkuuteen
    const lappu = teeLappu(teksti, teeKangas);
    if (!lappu) return out;

    const targetW = LEV * p.lk * S;
    const targetH = KORK * S;
    const lis = Math.abs(p.k) * targetW;
    const maskW = Math.ceil(targetW) + 4;
    const maskH = Math.ceil(targetH + lis) + 4;

    // Alipikselikohdistus: etsitään paras (ox, oy) 0..0.75 px välein teräville reunoille
    const testKangas = teeKangas(maskW, maskH);
    const tctx = testKangas.getContext('2d');
    let parasVirhe = Infinity;
    let parasImg = null;
    let parasOx = 0, parasOy = 0;

    for (let ox = 0; ox < 1; ox += 0.25) {
      for (let oy = 0; oy < 1; oy += 0.25) {
        tctx.setTransform(1, 0, 0, 1, 0, 0);
        tctx.clearRect(0, 0, maskW, maskH);
        const yOff = p.k < 0 ? Math.abs(p.k) * targetW : 0;
        tctx.setTransform(1, p.k, 0, 1, 2 + ox, 2 + oy + yOff);
        tctx.imageSmoothingEnabled = true;
        tctx.drawImage(lappu, 0, 0, lappu.width, lappu.height, 0, 0, targetW, targetH);
        const md = tctx.getImageData(0, 0, maskW, maskH).data;
        let virhe = 0;
        for (let i = 3; i < md.length; i += 4) {
          const q = md[i];
          if (q > 8) virhe += Math.min(q, 255 - q);
        }
        if (virhe < parasVirhe) {
          parasVirhe = virhe;
          parasImg = md;
          parasOx = ox;
          parasOy = oy;
        }
      }
    }

    const cx = (vartalo.cx + p.dx) * S;
    const cy = (vartalo.yla + p.dy) * S;
    const x0 = Math.round(cx - maskW / 2 + parasOx);
    const y0 = Math.round(cy - maskH / 2 + parasOy);

    const outImg = octx.getImageData(0, 0, ow, oh);
    const op = outImg.data;

    // Laske numeron todellinen rajalaatikko vetoketjun poistoa varten
    let bbMinX = ow, bbMaxX = -1, bbMinY = oh, bbMaxY = -1;
    for (let my = 0; my < maskH; my++) {
      const oy = y0 + my;
      if (oy < 0 || oy >= oh) continue;
      for (let mx = 0; mx < maskW; mx++) {
        const ox = x0 + mx;
        if (ox < 0 || ox >= ow) continue;
        if (parasImg[(my * maskW + mx) * 4 + 3] > 110) {
          if (ox < bbMinX) bbMinX = ox;
          if (ox > bbMaxX) bbMaxX = ox;
          if (oy < bbMinY) bbMinY = oy;
          if (oy > bbMaxY) bbMaxY = oy;
        }
      }
    }

    if (bbMaxX >= bbMinX) {
      const midX = (bbMinX + bbMaxX) / 2 + 1;
      for (let oy = bbMinY; oy <= bbMaxY; oy++) {
        for (let ox = bbMinX; ox <= bbMaxX; ox++) {
          const sx = Math.min(w - 1, Math.floor(ox / S));
          const sy = Math.min(h - 1, Math.floor(oy / S));
          const si = (sy * w + sx) * 4;
          const sr = workData[si], sg = workData[si + 1], sb = workData[si + 2], sa = workData[si + 3];
          if (sa < 180) continue;
          // Jos käsi tai esine peittää rinnan/selän, numero jää sen alle.
          if (onkoIhoTaiKasivarsi(sr, sg, sb, sa)) continue;

          const oi = (oy * ow + ox) * 4;
          const onVetoketjuAlue = (d === 2 && ox >= midX - 2) || (d === 4 && ox <= midX + 2) || (d === 3 && ox < midX + 2);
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
            const q = parasImg[(my * maskW + mx) * 4 + 3];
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
      octx.putImageData(outImg, 0, 0);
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
      const naytaNum = SUUNTA_PARAMS[suunta] && asento !== 'lay' ? num : 'puku';
      const avain = [naytaNum, suunta, asento, kuvaAvain, sukupuoli].join('|');

      if (valimuisti.has(avain)) {
        osumat++;
        return valimuisti.get(avain);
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
      }
      return tulos;
    };

    return {
      kuva,
      piirraKuva: piirraKuvaTyyliC,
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
    module.exports = { luoNumerot, piirraKuvaTyyliC, muunnaPuku, onkoVerkkari, muotoileNumero, SUUNTA_PARAMS, S };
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
